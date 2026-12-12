import { useCallback,useDeferredValue,useEffect,useRef,useState } from 'react';
import { useBlocker,useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { EditorState } from '@codemirror/state';
import { EditorView,keymap } from '@codemirror/view';
import { markdown as markdownLanguage } from '@codemirror/lang-markdown';
import { html as htmlLanguage } from '@codemirror/lang-html';
import { oneDark } from '@codemirror/theme-one-dark';
import { basicSetup } from 'codemirror';
import { openSearchPanel } from '@codemirror/search';
import { diffLines } from 'diff';
import { Bold,CalendarClock,CheckSquare,Code,CodeXml,Download,FileCode2,FileDown,FileInput,GalleryHorizontalEnd,Heading2,History,Image,Italic,Link as LinkIcon,List,ListTree,Maximize2,MessageSquare,Minus,Paperclip,Quote,Save,Search,Sigma,Strikethrough,Table2,Undo2,Upload } from 'lucide-react';
import { formatOf,layouts,type ContentFormat,type Draft,type Media,type Page,type Version } from '../../../../shared/schema';
import { api,ApiError,download,refresh,upload } from '../../services/api';
import { Button,Confirm,Field,Modal,Pager,Select,Slider,Switch,Tabs,Tip } from '../../design/components/UI';
import { GlassSurface } from '../../design/liquid-glass/Glass';
import { useDate,useSite } from '../../app/Site';
import HtmlFrame from '../../features/html/HtmlFrame';
import Markdown from '../../features/markdown/Markdown';
import { Heading,Load } from './common';
import { Schedule } from './Pages';
import { acceptMedia,MediaLibrary,mediaMarkdown } from './Media';
import { undo } from '@codemirror/commands';

const tools=[
  [Bold,'Bold','**','**','bold text'],[Italic,'Italic','*','*','emphasis'],[Strikethrough,'Strikethrough','~~','~~','text'],
  [Heading2,'Heading','\n## ','\n','Heading'],[Quote,'Quote','\n> ','\n','Quotation'],[List,'List','\n- ','\n','List item'],
  [CheckSquare,'Checklist','\n- [ ] ','\n','Task'],[LinkIcon,'Link','[','](https://example.com)','Link text'],
  [Image,'External image','![','](https://example.com/image.webp)','Alternative text'],[Table2,'Table','\n| Column | Value |\n| --- | --- |\n| ',' | Value |\n','Item'],
  [Code,'Inline code','`','`','code'],[CodeXml,'Code block','\n```js\n','\n```\n','code'],
  [Sigma,'Math','\n$$\n','\n$$\n','a^2 + b^2 = c^2'],[ListTree,'Diagram','\n```mermaid\n','\n```\n','flowchart LR\n  A --> B'],
  [MessageSquare,'Callout','\n:::note\n','\n:::\n','Note'],[Minus,'Divider','\n\n---\n\n','',''],
] as const;
function contentStats(text:string,kind:ContentFormat){
  const body=kind==='html'?text.replace(/<(script|style)[\s\S]*?<\/\1>/gi,' ').replace(/<[^>]*>/g,' '):text;
  return { words:body.trim()?body.trim().split(/\s+/).length:0, chars:Array.from(text).length };
}
interface Working{draft:Draft;maintenance:boolean}
function Versions({page,close,restored}:{page:Page;close:()=>void;restored:()=>Promise<void>}){
  const [n,setN]=useState(1),[selected,setSelected]=useState<Version|null>(null),date=useDate();
  const q=useQuery({queryKey:['admin','versions',page._id,n],queryFn:()=>api<{items:Version[];total:number}>(`/admin/pages/${page._id}/versions?page=${n}&limit=5`)});
  const versionTicket=useCallback(()=>api<{url:string}>(`/admin/pages/${page._id}/html-ticket`,'POST',{versionId:selected?._id}),[page._id,selected?._id]);
  return <Modal title="Version history" open onOpenChange={v=>!v&&close()}><Load pending={q.isPending} error={q.error}>{q.data?.items.length?q.data.items.map(v=><button className="history-row" key={v._id} onClick={()=>setSelected(v)}><b>Version {v.number}</b><span>{v.summary} · {date(v.createdAt)}</span></button>):<p>No checkpoints yet. Save manually, publish or schedule a snapshot.</p>}
    <Pager page={n} total={q.data?.total??0} limit={5} onChange={setN}/></Load>{selected&&<><h3>{selected.title} · v{selected.number}</h3><details><summary>Preview snapshot</summary>{formatOf(selected)==='html'?<HtmlFrame load={versionTicket} title={`${selected.title} version ${selected.number}`} note="Isolated HTML snapshot"/>:<Markdown markdown={selected.markdown} admin/>}</details>
      <details open><summary>Changes from the current draft</summary><pre className="diff">{diffLines(page.draft.markdown,selected.markdown,{timeout:250})?.map((p,i)=><span key={i} className={p.added?'added':p.removed?'removed':''}>{p.value}</span>)??'Diff too large; use snapshot preview.'}</pre></details>
      <Confirm title="Restore version to draft?" trigger="Restore as draft" onConfirm={async()=>{await api(`/admin/pages/${page._id}/versions/${selected._id}/restore`,'POST',{});await restored();close();}}>Your current draft is checkpointed before restoration. Published content remains unchanged.</Confirm></>}</Modal>;
}
function Composer({initial}:{initial:Page}){
  const [page,setPage]=useState(initial),[work,setWork]=useState<Working>({draft:{...initial.draft,format:formatOf(initial.draft)},maintenance:initial.maintenance});
  const [mode,setMode]=useState(matchMedia('(max-width:760px)').matches?'Editor':'Split'),[split,setSplit]=useState(50),[full,setFull]=useState(false),[status,setStatus]=useState('Saved'),[conflict,setConflict]=useState(false);
  const [dialog,setDialog]=useState(''),[picked,setPicked]=useState<Media|null>(null),[alt,setAlt]=useState(''),[retry,setRetry]=useState(0);
  const {notify,theme}=useSite(),host=useRef<HTMLDivElement>(null),view=useRef<EditorView|null>(null),file=useRef<HTMLInputElement>(null),md=useRef<HTMLInputElement>(null),htmlFile=useRef<HTMLInputElement>(null),rel=useRef<HTMLInputElement>(null);
  const latest=useRef(work),server=useRef(initial),saved=useRef(work),lock=useRef<Promise<Page>>(Promise.resolve(initial)),alive=useRef(true),conflicted=useRef(false);
  const change=useCallback((fn:(current:Working)=>Working)=>{const next=fn(latest.current);latest.current=next;setWork(next);setStatus('Unsaved changes');},[]);
  const dirty=work!==saved.current,contentFormat=formatOf(work.draft);
  const preview=useDeferredValue(work.draft.markdown),stats=contentStats(preview,contentFormat);
  const htmlPreview=useCallback(()=>api<{url:string}>(`/admin/pages/${initial._id}/html-ticket`,'POST',{}),[initial._id]);
  const save=useCallback((checkpoint=false)=>{
    const next=lock.current.catch(()=>server.current).then(async()=>{
      if(conflicted.current)throw new Error('Resolve the revision conflict before saving.');
      const pending=latest.current;
      if(!checkpoint && pending===saved.current)return server.current;
      if(alive.current)setStatus('Saving…');
      try{const p=await api<Page>(`/admin/pages/${initial._id}`,'PATCH',{...pending,revision:server.current.draftRev,checkpoint});
        server.current=p;saved.current=pending;if(alive.current){setPage(p);setStatus(latest.current===pending?'Saved':'Unsaved changes');}return p;
      }catch(e){if(alive.current){setStatus((e as Error).message);if(e instanceof ApiError&&e.status===409){conflicted.current=true;setConflict(true);}}throw e;}
    });lock.current=next;return next;
  },[initial._id]);
  useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
  useEffect(()=>{if(!dirty||conflict)return;const t=setTimeout(()=>{void save().catch(()=>{});},1500);return()=>clearTimeout(t);},[work,dirty,conflict,retry,save]);
  useEffect(()=>{const online=()=>setRetry(v=>v+1),warn=(e:BeforeUnloadEvent)=>{if(latest.current!==saved.current){e.preventDefault();e.returnValue='';}};
    window.addEventListener('online',online);window.addEventListener('beforeunload',warn);return()=>{window.removeEventListener('online',online);window.removeEventListener('beforeunload',warn);};},[]);
  const blocker=useBlocker(dirty);
  function insert(text:string){const v=view.current;if(!v)return;const {from,to}=v.state.selection.main;v.dispatch({changes:{from,to,insert:text},selection:{anchor:from+text.length}});v.focus();}
  const uploadFiles=useCallback(async(files:File[])=>{try{for(const f of files){const asset=await upload<Media>('/admin/media',f);insert(mediaMarkdown(asset));}await refresh();}catch(e){notify((e as Error).message);}},[notify]);
  useEffect(()=>{
    if(!host.current)return;
    const v=new EditorView({parent:host.current,state:EditorState.create({doc:latest.current.draft.markdown,extensions:[
      keymap.of([{key:'Mod-s',run:()=>{void save(true).catch(()=>{});return true;}}]),basicSetup,contentFormat==='html'?htmlLanguage():markdownLanguage(),...(theme==='dark'?[oneDark]:[]),EditorView.lineWrapping,
      EditorView.contentAttributes.of({'aria-label':contentFormat==='html'?'HTML source':'Markdown source',spellcheck:'true'}),
      EditorView.updateListener.of(u=>{if(u.docChanged)change(w=>({...w,draft:{...w.draft,markdown:u.state.doc.toString()}}));}),
      EditorView.domEventHandlers({paste:e=>{if(contentFormat!=='markdown')return false;const images=[...(e.clipboardData?.files??[])].filter(f=>f.type.startsWith('image/'));if(!images.length)return false;e.preventDefault();void uploadFiles(images);return true;},
        dragover:e=>{if(contentFormat==='markdown'&&e.dataTransfer?.types.includes('Files')){e.preventDefault();return true;}return false;},
        drop:e=>{if(contentFormat!=='markdown')return false;const files=[...(e.dataTransfer?.files??[])];if(!files.length)return false;e.preventDefault();void uploadFiles(files);return true;}}),
    ]})});view.current=v;return()=>{v.destroy();view.current=null;};
  },[change,contentFormat,save,theme,uploadFiles]);
  async function reload(keep=false){
    const p=await api<Page>(`/admin/pages/${initial._id}`),draft={...p.draft,format:formatOf(p.draft)};server.current={...p,draft};setPage({...p,draft});conflicted.current=false;setConflict(false);
    if(!keep){const v=view.current;v?.dispatch({changes:{from:0,to:v.state.doc.length,insert:draft.markdown}});
      const w={draft,maintenance:p.maintenance};latest.current=w;saved.current=w;setWork(w);setStatus('Saved');}else{setRetry(n=>n+1);setStatus('Ready to save your changes');}
  }
  async function perform(work:()=>Promise<unknown>,message?:string){try{await work();if(message)notify(message);}catch(e){notify((e as Error).message);}}
  async function importText(f:File,kind:ContentFormat){if(f.size>1048576)throw new Error(`${kind==='html'?'HTML':'Markdown'} exceeds 1 MB.`);const text=new TextDecoder('utf-8',{fatal:true}).decode(await f.arrayBuffer());if(text.includes('\0'))throw new Error('Expected UTF-8 text.');const v=view.current;v?.dispatch({changes:{from:0,to:v.state.doc.length,insert:text}});change(w=>({...w,draft:{...w.draft,markdown:text,format:kind}}));}
  function switchFormat(next:ContentFormat){if(contentFormat!==next)change(w=>({...w,draft:{...w.draft,format:next}}));}
  const setDraft=<K extends keyof Draft>(k:K,v:Draft[K])=>change(w=>({...w,draft:{...w.draft,[k]:v}}));
  function format(before:string,after:string,fallback:string){const v=view.current;if(!v)return;const {from,to}=v.state.selection.main,inside=v.state.sliceDoc(from,to)||fallback;
    v.dispatch({changes:{from,to,insert:before+inside+after},selection:{anchor:from+before.length,head:from+before.length+inside.length}});v.focus();}
  return <div className={`composer ${full?'fullscreen':''}`}><Heading kicker={`${contentFormat==='html'?'HTML':'MARKDOWN'} WORKSPACE`} title={page.draft.title}><div className="row"><Button onClick={()=>perform(()=>save(true),'Draft checkpoint saved.')}><Save size={14}/> Save</Button><Confirm title="Publish this draft?" trigger="Publish" onConfirm={async()=>{const p=await save();await api(`/admin/pages/${p._id}/publish`,'POST',{revision:p.draftRev});await reload();await refresh();notify('Published.');}}>Visitors will see a new immutable snapshot of this draft.</Confirm></div></Heading>
    {conflict&&<div className="banner" role="alert">The server has a newer draft.<Button onClick={()=>download(`conflicted-draft.${contentFormat==='html'?'html':'md'}`,work.draft.markdown,contentFormat==='html'?'text/html':'text/markdown')}>Download mine</Button><Confirm title="Use server draft?" trigger="Load server draft" onConfirm={()=>reload()}>Discard your unsaved local edits.</Confirm><Confirm title="Keep local edits?" trigger="Keep my draft" onConfirm={()=>reload(true)}>Rebase your local draft onto the current server revision and save it.</Confirm></div>}
    <details className="panel metadata"><summary>Page details & publishing</summary><Field label="Title"><input required value={work.draft.title} onChange={e=>setDraft('title',e.target.value)}/></Field>
      <Field label="Description"><textarea value={work.draft.description} onChange={e=>setDraft('description',e.target.value)}/></Field><div className="two-col"><Field label="Tags (comma separated)"><input defaultValue={work.draft.tags.join(', ')} onBlur={e=>setDraft('tags',e.target.value.split(',').map(t=>t.trim()).filter(Boolean))}/></Field>
      <Select label="Reading layout" value={work.draft.layout} options={layouts} onChange={v=>setDraft('layout',v as Draft['layout'])}/></div><Switch label="Page maintenance" value={work.maintenance} onChange={v=>change(w=>({...w,maintenance:v}))}/>
      <div className="actions"><Button onClick={()=>perform(async()=>{await save();setDialog('schedule');})}><CalendarClock size={14}/> Schedule</Button><Button onClick={()=>perform(async()=>{await save();setDialog('history');})}><History size={14}/> History</Button>
        {page.publishedId&&<Confirm title="Unpublish this page?" trigger="Unpublish" onConfirm={async()=>{await save();await api(`/admin/pages/${page._id}/unpublish`,'POST',{});await reload();await refresh();}}>Current visitor access ends.</Confirm>}</div></details>
    <div className="editor-bar"><div className="row"><Tabs label="Document format" options={['Markdown','HTML']} value={contentFormat==='html'?'HTML':'Markdown'} onChange={v=>switchFormat(v==='HTML'?'html':'markdown')}/><Tabs options={['Editor','Split','Preview']} value={mode} onChange={setMode}/></div><div className="row"><span className="save-status" role="status">{status}</span><button className="icon-btn" aria-label="Toggle fullscreen editor" onClick={()=>setFull(!full)}><Maximize2 size={15}/></button></div></div>
    {contentFormat==='html'&&<p className="format-hint">HTML is published as an isolated document. Inline and external CSS/JS run in a sandboxed frame without access to gateway cookies, sessions or administrator APIs. Preview follows the last autosave.</p>}
    {contentFormat==='markdown'&&mode!=='Preview'&&<GlassSurface slotName="navigation" radius={12} className="format-toolbar">{tools.map(([Icon,label,before,after,fallback])=><Tip key={label} text={label}><button aria-label={label} onClick={()=>format(before,after,fallback)}><Icon size={15}/></button></Tip>)}
      {[[Paperclip,'Insert media',()=>setDialog('media')],[Upload,'Upload and insert',()=>file.current?.click()],[Search,'Search and replace',()=>view.current&&openSearchPanel(view.current)],[Undo2,'Undo',()=>view.current&&undo(view.current)]] .map(([I,label,fn])=>{const Icon=I as typeof Save;return <Tip key={String(label)} text={String(label)}><button aria-label={String(label)} onClick={fn as ()=>void}><Icon size={15}/></button></Tip>;})}</GlassSurface>}
    {mode==='Split'&&<div className="split-control"><Slider label="Editor width (%)" min={25} max={75} value={split} onChange={setSplit}/></div>}
    <div className={`editor-panes mode-${mode}`} style={{gridTemplateColumns:mode==='Split'?`${split}% minmax(0,1fr)`:undefined}}>
      <div ref={host} className="cm-host" hidden={mode==='Preview'}/>{mode!=='Editor'&&<div className="preview-pane">{contentFormat==='html'?(formatOf(page.draft)==='html'?<HtmlFrame key={page.draftRev} load={htmlPreview} title={`${page.draft.title} preview`} note="HTML preview · updated after autosave"/>:<p className="muted">Save the HTML draft to load its sandboxed preview.</p>):<Markdown markdown={preview} admin/>}</div>}</div>
    <div className="editor-foot"><span>{stats.words} words · {stats.chars} characters</span><span>Revision {page.draftRev} · UTF-8</span></div>
    <div className="panel"><h3>Import & export</h3><div className="actions"><Button onClick={()=>md.current?.click()}><FileInput size={14}/> Import Markdown</Button><Button onClick={()=>htmlFile.current?.click()}><FileCode2 size={14}/> Import HTML</Button>{contentFormat==='markdown'&&<Button onClick={()=>rel.current?.click()}><GalleryHorizontalEnd size={14}/> Map local images</Button>}
      <Button onClick={()=>download(`${work.draft.title}.${contentFormat==='html'?'html':'md'}`,work.draft.markdown,contentFormat==='html'?'text/html':'text/markdown')}><FileDown size={14}/> {contentFormat==='html'?'HTML':'Markdown'}</Button><Button onClick={()=>perform(async()=>{await save();const a=document.createElement('a');a.href=`/api/v1/admin/pages/${page._id}/bundle`;a.download='unigate-page.zip';a.click();})}><Download size={14}/> Media bundle</Button></div></div>
    <input hidden type="file" ref={file} accept={acceptMedia} multiple onChange={e=>{void uploadFiles([...e.target.files??[]]);e.target.value='';}}/>
    <input hidden type="file" ref={md} accept=".md,.markdown,text/markdown" onChange={e=>{const f=e.target.files?.[0];if(f)void perform(()=>importText(f,'markdown'),'Markdown imported into draft.');e.target.value='';}}/>
    <input hidden type="file" ref={htmlFile} accept=".html,.htm,text/html" onChange={e=>{const f=e.target.files?.[0];if(f)void perform(()=>importText(f,'html'),'HTML imported into draft.');e.target.value='';}}/>
    <input hidden ref={rel} type="file" multiple accept="image/*" onChange={e=>{const files=[...e.target.files??[]];e.target.value='';void perform(async()=>{
      let matched=0;for(const f of files){const urls=[...latest.current.draft.markdown.matchAll(/!\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)].map(m=>m[1]).filter(v=>!v.includes(':') && v.split('/').pop()===f.name);
        if(!urls.length)continue;const asset=await upload<Media>('/admin/media',f);const v=view.current;if(!v)continue;let text=v.state.doc.toString();for(const url of urls)text=text.replaceAll(`](${url}`,`](media:${asset._id}`);v.dispatch({changes:{from:0,to:v.state.doc.length,insert:text}});matched++;}
      notify(`Mapped ${matched} local image(s).`);});}}/>
    {dialog==='media'&&<Modal open onOpenChange={v=>!v&&setDialog('')} title="Insert from media library"><MediaLibrary pick={m=>{setPicked(m);setAlt(m.alt||m.filename);setDialog('insert');}}/></Modal>}
    {dialog==='insert'&&picked&&<Modal title="Insert media" open onOpenChange={v=>!v&&setDialog('')}><Field label="Alternative text or label"><input value={alt} onChange={e=>setAlt(e.target.value)}/></Field><Button primary onClick={()=>{insert(mediaMarkdown(picked,alt));setDialog('');}}>Insert reference</Button></Modal>}
    {dialog==='schedule'&&<Schedule p={page} close={()=>{setDialog('');void perform(()=>reload());}}/>}{dialog==='history'&&<Versions page={page} close={()=>setDialog('')} restored={()=>reload()}/>}
    {blocker.state==='blocked'&&<Modal title="Leave unsaved changes?" open onOpenChange={v=>!v&&blocker.reset()}><p>Your latest changes have not been saved.</p><div className="actions"><Button onClick={blocker.reset}>Keep editing</Button><Button onClick={blocker.proceed}>Leave without saving</Button><Button primary onClick={()=>perform(async()=>{await save();blocker.proceed();})}>Save and leave</Button></div></Modal>}
  </div>;
}
export default function Editor(){const {id}=useParams(),q=useQuery({queryKey:['admin','page',id],queryFn:()=>api<Page>(`/admin/pages/${id}`),staleTime:0,gcTime:0});return <Load pending={q.isPending} error={q.error} retry={q.refetch}>{q.data&&<Composer key={q.data._id} initial={q.data}/>}</Load>;}
