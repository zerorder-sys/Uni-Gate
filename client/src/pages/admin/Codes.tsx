import { useState } from 'react';
import { Copy,Plus } from 'lucide-react';
import type { AccessCode,Page } from '../../../../shared/schema';
import { api,refresh } from '../../services/api';
import { useDate,useSite } from '../../app/Site';
import { Button,Confirm,Empty,Field,Modal,Pager,Switch } from '../../design/components/UI';
import { Heading,ListFoot,ListTools,Load,Status,useAction,useList } from './common';
type Row=AccessCode&{status:string;pageTitle:string};
function CodeForm({row,close}:{row?:Row;close:()=>void}){
  const pages=useList<Page>('pages'),[pageId,setPage]=useState(row?.pageId??''),[code,setCode]=useState(row?.code??''),[label,setLabel]=useState(row?.label??''),[notes,setNotes]=useState(row?.notes??'');
  const [expiry,setExpiry]=useState(row?.expiresAt?new Date(Date.parse(row.expiresAt)-new Date(row.expiresAt).getTimezoneOffset()*60000).toISOString().slice(0,16):''),[max,setMax]=useState(String(row?.maximum??'')),[enabled,setEnabled]=useState(row?.enabled??true);
  const [useDefaults,setDefaults]=useState(!row),act=useAction(),[error,setError]=useState('');
  return <Modal open onOpenChange={v=>!v&&close()} title={row?'Edit access code':'Create an access code'}><form onSubmit={async e=>{
    e.preventDefault();const target=pageId||pages.items[0]?._id;if(!target){setError('Create or select a page first.');return;}
    if(await act.run(()=>api(`/admin/codes${row?`/${row._id}`:''}`,row?'PATCH':'POST',{pageId:target,...(code&&{code}),label,notes,enabled,...(!useDefaults&&{expiresAt:expiry?new Date(expiry).toISOString():null,maximum:max?Number(max):null})}),'Code saved.'))close();
  }}><Field label="Find a page"><input type="search" value={pages.search} onChange={e=>pages.setSearch(e.target.value)} placeholder="Filter page titles"/></Field>
    <Field label="Associated page"><select required value={pageId||pages.items[0]?._id||''} onChange={e=>setPage(e.target.value)}>{pageId&&!pages.items.some(p=>p._id===pageId)&&<option value={pageId}>{row?.pageTitle||'Selected page'}</option>}{pages.items.map(p=><option value={p._id} key={p._id}>{p.draft.title}</option>)}</select></Field>
    {pages.total>25&&<Pager total={pages.total} page={pages.page} onChange={pages.setPage}/>}
    <Field label="Six-character code" hint={row?'Changing the code ends its existing visitor grants.':'Leave blank to generate a random code.'}><input required={!!row} pattern="[A-Z0-9]{6}" maxLength={6} value={code} onChange={e=>setCode(e.target.value.toUpperCase())}/></Field>
    <Field label="Private label"><input maxLength={120} value={label} onChange={e=>setLabel(e.target.value)}/></Field><Field label="Private notes"><textarea maxLength={1000} value={notes} onChange={e=>setNotes(e.target.value)}/></Field>
    {!row&&<Switch label="Use site defaults for limits" value={useDefaults} onChange={setDefaults}/>}
    {!useDefaults&&<div className="two-col"><Field label="Expires at (device time)" hint="Blank means no expiry."><input type="datetime-local" value={expiry} onChange={e=>setExpiry(e.target.value)}/></Field><Field label="Maximum redemptions" hint="Blank means unlimited."><input type="number" min={1} max={100000000} value={max} onChange={e=>setMax(e.target.value)}/></Field></div>}
    <Switch label="Enabled" value={enabled} onChange={setEnabled}/>{error&&<p role="alert">{error}</p>}<Button primary disabled={act.busy}>Save code</Button></form></Modal>;
}
export default function Codes(){
  const l=useList<Row>('codes'),date=useDate(),{notify}=useSite(),[form,setForm]=useState<Row|'new'|null>(null),[op,setOp]=useState('disable');
  return <><Heading kicker="ACCESS CONTROL" title="Access codes" description="Issue, limit and revoke the keys to published content."><Button primary onClick={()=>setForm('new')}><Plus size={15}/> New code</Button></Heading>
    <div className="panel"><ListTools list={l} filters={['Active','Disabled','Expired','Exhausted','Unpublished page']} placeholder="Search codes, labels or pages…"/>
    {l.selected.length>0&&<div className="selection"><b>{l.selected.length} selected</b><select value={op} aria-label="Code action" onChange={e=>setOp(e.target.value)}>{['enable','disable','delete'].map(v=><option key={v}>{v}</option>)}</select><Confirm title={`${op} codes?`} trigger="Apply" onConfirm={async()=>{await api('/admin/codes/bulk','POST',{ids:l.selected,action:op});l.select([]);await refresh();}}>Apply to {l.selected.length} selected code(s).</Confirm></div>}
    <Load pending={l.query.isPending} error={l.query.error}>{l.items.length?<div className="data-scroll"><table className="data"><thead><tr><th><input type="checkbox" aria-label="Select all codes" checked={l.selected.length===l.items.length} onChange={e=>l.select(e.target.checked?l.items.map(c=>c._id):[])}/></th><th>Access code</th><th>Page</th><th>Status</th><th>Visits / limit</th><th>Last used</th><th/></tr></thead><tbody>{l.items.map(c=><tr key={c._id}><td><input aria-label={`Select ${c.code}`} type="checkbox" checked={l.selected.includes(c._id)} onChange={()=>l.toggle(c._id)}/></td><td><div className="row"><b className="mono">{c.code}</b><button className="bare" aria-label={`Copy ${c.code}`} onClick={async()=>{try{await navigator.clipboard.writeText(c.code);notify('Code copied.');}catch{notify('Select the code to copy it.');}}}><Copy size={13}/></button></div><small>{c.label}</small></td><td>{c.pageTitle}</td><td><Status value={c.status}/></td><td>{c.count} / {c.maximum??'∞'}</td><td>{date(c.lastUsedAt)}</td><td><Button onClick={()=>setForm(c)}>Edit</Button></td></tr>)}</tbody></table></div>:<Empty title="No access codes">Create a code and associate it with a page.</Empty>}<ListFoot list={l}/></Load></div>
    {form&&<CodeForm row={form==='new'?undefined:form} close={()=>setForm(null)}/>}</>;
}
