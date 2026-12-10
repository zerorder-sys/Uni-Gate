import { useRef,useState } from 'react';
import { Copy,File,ImagePlus,Upload } from 'lucide-react';
import type { Media as Asset } from '../../../../shared/schema';
import { api,bytes,refresh,upload } from '../../services/api';
import { Button,Confirm,Empty,Field,Modal,Switch } from '../../design/components/UI';
import { useSite } from '../../app/Site';
import { Heading,ListFoot,ListTools,Load,useAction,useList } from './common';
type Item=Asset&{pageIds:string[];branding:boolean};
export const acceptMedia='.jpeg,.jpg,.png,.webp,.gif,.pdf,.mp3,.ogg,.oga,.opus,.wav,.m4a,.mp4,.webm,.txt,.md,.markdown,.csv';
export function mediaMarkdown(m:Asset,alt=m.alt||m.filename) {
  const label=alt.replace(/[[\]\\]/g,' ');
  if(m.mime.startsWith('image/'))return `![${label}](media:${m._id})`;
  const kind=m.mime.startsWith('audio/')?'audio':m.mime.startsWith('video/')?'video':m.mime==='application/pdf'?'pdf':'file';
  return `\n::${kind}[${m._id}]{label="${label.replace(/["{}]/g,' ')}"}\n`;
}
export function MediaLibrary({pick}:{pick?:(m:Asset)=>void}){
  const l=useList<Item>('media'),file=useRef<HTMLInputElement>(null),act=useAction(),{notify}=useSite();
  const [editing,edit]=useState<Item|null>(null),[alt,setAlt]=useState(''),[branding,setBrand]=useState(false),[drag,setDrag]=useState(false);
  async function add(files:FileList|null){if(!files?.length)return;await act.run(async()=>{for(const f of Array.from(files)){await upload<Asset>('/admin/media',f);await refresh();}},'Upload complete.');}
  return <div className="panel media-library"><div className={`drop-zone ${drag?'dragging':''}`} onDragOver={e=>{e.preventDefault();setDrag(true);}} onDragLeave={()=>setDrag(false)} onDrop={e=>{e.preventDefault();setDrag(false);void add(e.dataTransfer.files);}}>
    <ImagePlus size={23}/><span><b>Drop media here</b><small>Images, PDF, audio, video and text attachments</small></span><Button disabled={act.busy} onClick={()=>file.current?.click()}><Upload size={14}/>{act.busy?'Uploading…':'Upload files'}</Button><input type="file" hidden multiple ref={file} accept={acceptMedia} onChange={e=>{void add(e.target.files);e.target.value='';}}/></div>
    <div className="storage-line"><span>GridFS storage</span><progress max={l.query.data?.budget||1} value={l.query.data?.bytes||0}/><small>{bytes(l.query.data?.bytes??0)} / {bytes(l.query.data?.budget??0)}</small></div>
    <ListTools list={l} filters={['image','audio','video','application','text','unused']} placeholder="Search filenames…"/>
    {l.selected.length>0&&<Confirm title="Delete selected unused files?" trigger={`Delete selected (${l.selected.length})`} onConfirm={async()=>{await api('/admin/media/cleanup','POST',{ids:l.selected});l.select([]);await refresh();}}>References in drafts, publications, schedules and retained history prevent deletion.</Confirm>}
    <Load pending={l.query.isPending} error={l.query.error}>{l.items.length?<div className="media-grid">{l.items.map(m=><article key={m._id} className="media-tile"><div className="media-preview">
      {m.mime.startsWith('image/')?<img src={`/api/v1/admin/media/${m._id}/file?thumb=1`} loading="lazy" alt={m.alt||m.filename}/>:<File size={32}/>}
      {!pick&&<input type="checkbox" aria-label={`Select ${m.filename}`} checked={l.selected.includes(m._id)} onChange={()=>l.toggle(m._id)}/>}</div><b>{m.filename}</b><small>{bytes(m.size)} · {m.pageIds.length} page(s) · {m.visibility}</small>
      <div className="row">{pick?<Button onClick={()=>pick(m)}>Select</Button>:<><a className="btn" href={`/api/v1/admin/media/${m._id}/file`} rel="noreferrer" target="_blank">Open</a><Button onClick={()=>{edit(m);setAlt(m.alt);setBrand(m.visibility==='branding');}}>Edit</Button><button className="icon-btn" aria-label="Copy media reference" onClick={async()=>{try{await navigator.clipboard.writeText(`media:${m._id}`);notify('Reference copied.');}catch{notify(m._id);}}}><Copy size={13}/></button></>}</div></article>)}</div>:<Empty title="No matching media">Upload a file or choose a different filter.</Empty>}<ListFoot list={l}/></Load>
    {editing&&<Modal title="Media metadata" open onOpenChange={v=>!v&&edit(null)}><p>{editing.filename} · {editing.mime}</p><Field label="Alternative text"><input value={alt} maxLength={500} onChange={e=>setAlt(e.target.value)}/></Field>
      {editing.mime.startsWith('image/')&&<Switch label="Public branding image (no code required)" value={branding} onChange={setBrand}/>}<p>Referenced pages: {editing.pageIds.length?editing.pageIds.join(', '):'None'}</p>
      <Button primary disabled={act.busy} onClick={async()=>{if(await act.run(()=>api(`/admin/media/${editing._id}`,'PATCH',{alt,visibility:branding?'branding':'protected'})))edit(null);}}>Save metadata</Button></Modal>}
    </div>;
}
export default function Media(){return <><Heading kicker="ASSET MANAGEMENT" title="Media library" description="Protected files, branding assets and page references."/><MediaLibrary/></>;}
