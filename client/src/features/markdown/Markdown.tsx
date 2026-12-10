import { lazy,Suspense,useEffect,useMemo,useRef,useState,type ReactNode } from 'react';
import ReactMarkdown,{type Components, type Options} from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkDirective from 'remark-directive';
import hljs from 'highlight.js/lib/common';
import { useQuery } from '@tanstack/react-query';
import { ArrowUpRight,Check,Copy,Download,FileText,List,ZoomIn } from 'lucide-react';
import { extensions } from './extensions';
import { safeLink,id } from '../../../../shared/schema';
import { useSite } from '../../app/Site';
import { Modal } from '../../design/components/UI';
import { GlassSurface } from '../../design/liquid-glass/Glass';
import { api,grant } from '../../services/api';
import '../../styles/reading.css';
const MathBody=lazy(()=>import('./MathBody')),Diagram=lazy(()=>import('./Diagram'));
export interface MarkdownProps{markdown:string;admin?:boolean;toc?:boolean}
function useMedia(target:string,admin:boolean){
  const internal=id.safeParse(target).success;
  const q=useQuery({queryKey:['ticket',grant(),target],queryFn:()=>api<{url:string;expiresAt:number}>('/media/ticket','POST',{mediaId:target},true),
    enabled:internal&&!admin,staleTime:120000,gcTime:0,refetchInterval:220000,refetchIntervalInBackground:false,refetchOnWindowFocus:true});
  return internal?(admin?`/api/v1/admin/media/${target}/file`:q.data?.url??''):(safeLink(target)?target:'');
}
function ImageAsset({target,alt,title,admin}:{target:string;alt:string;title?:string;admin:boolean}){
  const {settings}=useSite(),[open,setOpen]=useState(false);
  const internal=target.startsWith('media:'),url=useMedia(target.replace(/^media:/,''),admin);
  if(!url || (internal?!settings.media:!settings.externalImages))return <span>{alt||'Image unavailable'}</span>;
  return <span className="image-figure"><button className="image-open" aria-label={`Enlarge ${alt||'image'}`} onClick={()=>setOpen(true)}><img src={url} alt={alt} loading="lazy"/><ZoomIn size={16}/></button>{title&&<span className="caption">{title}</span>}
    <Modal open={open} onOpenChange={setOpen} title={alt||'Image viewer'}><img className="lightbox-image" src={url} alt={alt}/><a className="btn" href={url} target="_blank" rel="noreferrer">Open full size <ArrowUpRight size={14}/></a></Modal></span>;
}
function Player({url,type}:{url:string;type:'audio'|'video'}) {
  const pos=useRef(0),playing=useRef(false);
  const props={src:url,controls:true,preload:'metadata',onTimeUpdate:(e:React.SyntheticEvent<HTMLMediaElement>)=>{pos.current=e.currentTarget.currentTime;},
    onPlay:()=>{playing.current=true;},onEnded:()=>{playing.current=false;pos.current=0;},onPause:()=>{playing.current=false;},
    onLoadedMetadata:(e:React.SyntheticEvent<HTMLMediaElement>)=>{e.currentTarget.currentTime=pos.current;if(playing.current)void e.currentTarget.play().catch(()=>{});}};
  return type==='audio'?<audio {...props}/>:<video {...props}/>;
}
function Resource({kind,target,label,admin}:{kind:string;target:string;label:string;admin:boolean}){
  const {settings}=useSite(),url=useMedia(target,admin);
  if(kind==='linkcard')return <a className="link-card" href={target} target="_blank" rel="noreferrer"><span>{label||new URL(target).hostname}<small>{new URL(target).hostname}</small></span><ArrowUpRight size={16}/></a>;
  if(kind==='youtube')return settings.embeds?<iframe className="youtube-frame" src={`https://www.youtube-nocookie.com/embed/${target}`} title={label||'YouTube video'} loading="lazy" sandbox="allow-scripts allow-same-origin allow-presentation" allowFullScreen/>:<a href={`https://www.youtube.com/watch?v=${target}`} rel="noreferrer">Watch video</a>;
  if(!settings.media||!url)return <span className="muted">Media unavailable</span>;
  if(kind==='pdf')return <details className="pdf"><summary><FileText size={16}/> {label||'View PDF'}</summary><DeferredPdf url={url}/></details>;
  if(kind==='audio'||kind==='video')return <Player url={url} type={kind}/>;
  return <a className="btn attachment" href={url+(id.safeParse(target).success?'?download=1':'')} download rel="noreferrer"><Download size={15}/>{label||'Download attachment'}</a>;
}
function DeferredPdf({url}:{url:string}){const ref=useRef<HTMLSpanElement>(null),[open,setOpen]=useState(false);useEffect(()=>{const parent=ref.current?.closest('details');const f=()=>setOpen(!!parent?.open);parent?.addEventListener('toggle',f);return()=>parent?.removeEventListener('toggle',f);},[]);return <span ref={ref}>{open&&<iframe title="PDF document" src={url} loading="lazy"/>}</span>;}
function Code({language,source}:{language:string;source:string}){
  const [copied,setCopied]=useState(false),{settings,notify}=useSite();
  if(language==='mermaid' && settings.diagrams)return <Suspense fallback={<pre>Loading diagram…</pre>}><Diagram source={source}/></Suspense>;
  return <div className="code-block"><div><span>{language||'text'}</span><button aria-label="Copy code" onClick={async()=>{try{await navigator.clipboard.writeText(source);setCopied(true);}catch{notify('Clipboard unavailable. Select the code to copy it.');}}}>{copied?<Check size={13}/>:<Copy size={13}/>}</button></div><pre><code>{language && hljs.getLanguage(language) && source.length<60000?<span dangerouslySetInnerHTML={{__html:hljs.highlight(source,{language,ignoreIllegals:true}).value}}/>:source}</code></pre></div>;
}
export function MarkdownBody({markdown,admin=false,extraRemark=[],extraRehype=[]}:MarkdownProps&{extraRemark?:Options['remarkPlugins'];extraRehype?:Options['rehypePlugins']}){
  const components=useMemo<Components & Record<'ug-resource',(p:{kind:string;target:string;label:string})=>ReactNode>>(()=>({
    'ug-resource':p=><Resource {...p} admin={admin}/>,
    img:({src,alt,title})=><ImageAsset target={typeof src==='string'?src:''} alt={alt??''} title={title} admin={admin}/>,
    a:({href,children})=><a href={href} target={href?.startsWith('#')?undefined:'_blank'} rel="noreferrer">{children}</a>,
    table:({children})=><div className="table-scroll"><table>{children}</table></div>,
    pre:({node,children})=>{const child=node?.children[0];if(child?.type!=='element')return <pre>{children}</pre>;const lang=String(child.properties.className??'').replace(/^language-/,'');const text=child.children.map(n=>n.type==='text'?n.value:'').join('').replace(/\n$/,'');return <Code source={text} language={lang}/>;},
  }),[admin]);
  return <ReactMarkdown skipHtml remarkPlugins={[remarkGfm,remarkDirective,extensions,...extraRemark??[]]} rehypePlugins={extraRehype}
    urlTransform={s=>safeLink(s)||/^#[\w-]+$/.test(s)||s.startsWith('media:')&&id.safeParse(s.slice(6)).success?s:''} components={components}>{markdown}</ReactMarkdown>;
}
export default function Markdown(props:MarkdownProps){
  const {settings}=useSite(),ref=useRef<HTMLDivElement>(null),[headings,setHeadings]=useState<{id:string;text:string}[]>([]);
  const math=settings.math&&/(?:\$[^$\n]+\$|\$\$)/.test(props.markdown);
  useEffect(()=>{if(!props.toc || !ref.current)return;const root=ref.current;
    const sync=()=>{const next=[...root.querySelectorAll('h1[id],h2[id],h3[id]')].map(e=>({id:e.id,text:e.textContent??''}));
      setHeadings(prev=>prev.length===next.length && prev.every((h,i)=>h.id===next[i].id&&h.text===next[i].text)?prev:next);};
    sync();const ob=new MutationObserver(sync);ob.observe(root,{childList:true,subtree:true});return()=>ob.disconnect();},[props.markdown,props.toc]);
  return <>{props.toc&&headings.length>0&&<GlassSurface className="toc" slotName="navigation" radius={14}><details><summary><List size={15}/> On this page</summary><nav>{headings.map(h=><a href={`#${h.id}`} key={h.id}>{h.text}</a>)}</nav></details></GlassSurface>}
    <div ref={ref} className="reader-body">{math?<Suspense fallback={<p>Typesetting equations…</p>}><MathBody {...props}/></Suspense>:<MarkdownBody {...props}/>}</div></>;
}
