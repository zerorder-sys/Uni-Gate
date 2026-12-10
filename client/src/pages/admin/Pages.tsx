import { useState,type FormEvent } from 'react';
import { Link,useNavigate } from 'react-router-dom';
import { CalendarClock,FilePenLine,Plus } from 'lucide-react';
import { pageState,type Page,type Settings } from '../../../../shared/schema';
import { api,refresh } from '../../services/api';
import { useDate } from '../../app/Site';
import { Button,Confirm,Empty,Field,Modal } from '../../design/components/UI';
import { Heading,ListFoot,ListTools,Load,Status,useAction,useList } from './common';
export function Schedule({p,close}:{p:Page;close:()=>void}){
  const local=(s:string|null)=>s?new Date(Date.parse(s)-new Date(s).getTimezoneOffset()*60000).toISOString().slice(0,16):'';
  const [start,setStart]=useState(local(p.publishAt)),[end,setEnd]=useState(local(p.unpublishAt)),act=useAction();
  return <Modal title="Publishing schedule" open onOpenChange={v=>!v&&close()} description="A scheduled publication uses the current saved draft. Times in this form use your device timezone.">
    <form onSubmit={async e=>{e.preventDefault();if(await act.run(()=>api(`/admin/pages/${p._id}/schedule`,'POST',{publishAt:start?new Date(start).toISOString():null,unpublishAt:end?new Date(end).toISOString():null,revision:p.draftRev}),'Schedule saved.'))close();}}>
      <Field label="Publish at"><input type="datetime-local" value={start} onChange={e=>setStart(e.target.value)}/></Field><Field label="Unpublish at"><input type="datetime-local" value={end} onChange={e=>setEnd(e.target.value)}/></Field>
      <Button primary disabled={act.busy||(!start&&!end)}>Save schedule</Button></form></Modal>;
}
export default function Pages({mode}:{mode:'pages'|'schedule'|'recycle-bin'}){
  const l=useList<Page>(mode),date=useDate(),nav=useNavigate(),a=useAction();
  const [creating,setCreating]=useState(false),[title,setTitle]=useState(''),[schedule,setSchedule]=useState<Page|null>(null),[op,setOp]=useState(mode==='recycle-bin'?'restore':mode==='schedule'?'cancel-schedule':'publish');
  async function create(e:FormEvent){e.preventDefault();await a.run(async()=>{const cfg=await api<{value:Settings}>('/admin/settings');const p=await api<Page>('/admin/pages','POST',{title,description:'',markdown:'',tags:[],layout:cfg.value.defaultLayout});nav(`/admin/pages/${p._id}`);},'Page created.');}
  const options=mode==='recycle-bin'?['restore','purge']:mode==='schedule'?['cancel-schedule']:['publish','unpublish','duplicate','archive','trash'];
  return <><Heading kicker="CONTENT WORKSPACE" title={mode==='pages'?'Pages':mode==='schedule'?'Publishing schedule':'Recycle bin'} description={mode==='pages'?'Manage working drafts, published pages and retained versions.':mode==='schedule'?'Pending changes reconcile automatically when the service is awake.':'Restore pages as private drafts or permanently delete them.'}>
    {mode==='pages'&&<Button primary onClick={()=>setCreating(true)}><Plus size={16}/> New page</Button>}</Heading>
    <div className="panel"><ListTools list={l} filters={mode==='pages'?['Draft','Published','Scheduled','Archived']:[]} placeholder="Search titles or tags…"/>
      {l.selected.length>0&&<div className="selection"><b>{l.selected.length} selected</b><select aria-label="Page action" value={op} onChange={e=>setOp(e.target.value)}>{options.map(o=><option key={o}>{o}</option>)}</select><Confirm title={`${op} selected pages?`} trigger="Apply" onConfirm={async()=>{await api('/admin/pages/bulk','POST',{ids:l.selected,action:op});l.select([]);await refresh();}}>This affects {l.selected.length} selected page(s). {op==='purge'?'Permanent deletion cannot be undone.':''}</Confirm></div>}
      <Load pending={l.query.isPending} error={l.query.error} retry={l.query.refetch}>{l.items.length?<div className="data-scroll"><table className="data"><thead><tr><th><input type="checkbox" aria-label="Select all displayed pages" checked={l.selected.length===l.items.length} onChange={e=>l.select(e.target.checked?l.items.map(p=>p._id):[])}/></th><th>Page</th><th>Status</th><th>{mode==='schedule'?'Scheduled (publish / unpublish)':'Updated'}</th><th>Actions</th></tr></thead><tbody>{l.items.map(p=><tr key={p._id}><td><input type="checkbox" aria-label={`Select ${p.draft.title}`} checked={l.selected.includes(p._id)} onChange={()=>l.toggle(p._id)}/></td><td><b>{p.draft.title}</b><small>{p.draft.tags.join(' · ')||p.draft.description}</small></td><td><Status value={pageState(p)}/></td><td>{mode==='schedule'?`${date(p.publishAt)} / ${date(p.unpublishAt)}`:date(p.updatedAt)}</td><td>{mode!=='recycle-bin'?<div className="row"><Link className="icon-btn" aria-label={`Edit ${p.draft.title}`} to={`/admin/pages/${p._id}`}><FilePenLine size={15}/></Link><button className="icon-btn" aria-label={`Schedule ${p.draft.title}`} onClick={()=>setSchedule(p)}><CalendarClock size={15}/></button></div>:<Button onClick={()=>a.run(()=>api(`/admin/pages/${p._id}/restore`,'POST',{}),'Restored as draft.')}>Restore</Button>}</td></tr>)}</tbody></table></div>:<Empty title={mode==='pages'?'No matching pages':mode==='schedule'?'No pending schedules':'Recycle bin is empty'}>{mode==='pages'?'Create a page to start publishing.':''}</Empty>}<ListFoot list={l}/></Load></div>
    <Modal open={creating} onOpenChange={setCreating} title="Create a page"><form onSubmit={create}><Field label="Page title"><input autoFocus required maxLength={180} value={title} onChange={e=>setTitle(e.target.value)}/></Field><Button primary disabled={a.busy}>Create draft</Button></form></Modal>
    {schedule&&<Schedule p={schedule} close={()=>setSchedule(null)}/>}</>;
}
