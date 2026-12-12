import { useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import * as Tooltip from '@radix-ui/react-tooltip';
import { ArrowLeft, ArrowRight, Check, ChevronDown, Search, X } from 'lucide-react';
import { GlassSurface } from '../liquid-glass/Glass';
export function Mark({ size=30 }: { size?:number }) {
  return <svg width={size} height={size} viewBox="0 0 40 40" fill="none" aria-hidden="true"><path d="M6 9.6 12.4 6v17.7l7.5 4.4 7.6-4.4V14l6.4-3.7v17.1l-14 8-14-8z" fill="currentColor"/><path d="m15.8 8.5 6.4-3.7v13.9l-6.4 3.7z" fill="currentColor" opacity=".79"/><path d="m25.4 6.7 4.3-2.5 5.8 3.4-6.4 3.7-3.7-2.2z" fill="currentColor" opacity=".56"/></svg>;
}
export function Tip({ text,children }: { text:string; children:ReactNode }) { return <Tooltip.Provider delayDuration={300}><Tooltip.Root><Tooltip.Trigger asChild>{children}</Tooltip.Trigger><Tooltip.Portal><Tooltip.Content className="tooltip" sideOffset={6}>{text}</Tooltip.Content></Tooltip.Portal></Tooltip.Root></Tooltip.Provider>; }
export function Button({ children,primary=false,...p }:ButtonHTMLAttributes<HTMLButtonElement>&{primary?:boolean}) {
  return <button {...p} className={`${primary?'btn primary':'btn'} ${p.className ?? ''}`}>{children}</button>;
}
export function GlassButton({ children,...p }:ButtonHTMLAttributes<HTMLButtonElement>) {
  return <GlassSurface slotName="control" className="button-glass" radius={40}><button {...p} className={`unlock-button ${p.className ?? ''}`}>{children}</button></GlassSurface>;
}
export function Modal({ title,children,open,onOpenChange,description }: { title:string; children:ReactNode; open:boolean; onOpenChange:(v:boolean)=>void; description?:string }) {
  return <Dialog.Root open={open} onOpenChange={onOpenChange}><Dialog.Portal><Dialog.Overlay className="modal-scrim"/><Dialog.Content className="modal-position" {...(!description&&{'aria-describedby':undefined})}>
    <GlassSurface slotName="dialog" className="modal-panel"><div className="row between"><Dialog.Title>{title}</Dialog.Title><Dialog.Close asChild><button className="icon-btn" aria-label="Close dialog"><X size={18}/></button></Dialog.Close></div>
      {description && <Dialog.Description>{description}</Dialog.Description>}{children}</GlassSurface>
  </Dialog.Content></Dialog.Portal></Dialog.Root>;
}
export function Confirm({ title,children,onConfirm,trigger }: { title:string; children:ReactNode; onConfirm:()=>Promise<void>; trigger:ReactNode }) {
  const [open,setOpen]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
  return <><button className="btn" onClick={()=>{setError('');setOpen(true);}}>{trigger}</button><Modal title={title} open={open} onOpenChange={v=>!busy && setOpen(v)}>
    <div className="muted">{children}</div>{error && <p role="alert">{error}</p>}<div className="actions"><Button disabled={busy} onClick={()=>setOpen(false)}>Cancel</Button><Button primary disabled={busy} onClick={async()=>{setBusy(true);try{await onConfirm();setOpen(false);}catch(e){setError((e as Error).message);}finally{setBusy(false);}}}>{busy?'Working…':'Confirm'}</Button></div></Modal></>;
}
export function Field({ label,children,hint }: { label:string; children:ReactNode; hint?:string }) { return <label className="field"><span>{label}</span>{children}{hint && <small>{hint}</small>}</label>; }
export function SearchBox({ value,onChange,placeholder='Search…' }: {value:string;onChange:(v:string)=>void;placeholder?:string}) {
  return <GlassSurface slotName="control" radius={12} className="searchbox"><Search size={16}/><input type="search" aria-label={placeholder} placeholder={placeholder} value={value} onChange={e=>onChange(e.target.value)}/></GlassSurface>;
}
export function Switch({ label,value,onChange }: { label:string;value:boolean;onChange:(v:boolean)=>void }) { return <label className="switch-row"><span>{label}</span><input className="switch" type="checkbox" role="switch" checked={value} onChange={e=>onChange(e.target.checked)}/></label>; }
export function Select({ label,value,options,onChange }: { label:string;value:string;options:readonly string[];onChange:(v:string)=>void }) { return <Field label={label}><span className="select-wrap"><select aria-label={label} value={value} onChange={e=>onChange(e.target.value)}>{options.map(x=><option key={x}>{x}</option>)}</select><ChevronDown size={14}/></span></Field>; }
export function Slider({ label,value,min,max,step=1,onChange }: { label:string;value:number;min:number;max:number;step?:number;onChange:(n:number)=>void }) { return <label className="field range"><span>{label}<output>{value}</output></span><input aria-label={label} type="range" min={min} max={max} step={step} value={value} onChange={e=>onChange(+e.target.value)}/></label>; }
export function Tabs({ options,value,onChange,label='View mode' }: {options:readonly string[];value:string;onChange:(s:string)=>void;label?:string}) { return <div className="tabs" role="group" aria-label={label}>{options.map(o=><button aria-pressed={o===value} key={o} onClick={()=>onChange(o)}>{o===value && <Check size={13}/>} {o}</button>)}</div>; }
export function Pager({page,total,limit=25,onChange}:{page:number;total:number;limit?:number;onChange:(n:number)=>void}) { return <div className="pager"><span>{total} items · Page {page} of {Math.max(1,Math.ceil(total/limit))}</span><Button aria-label="Previous page" disabled={page<=1} onClick={()=>onChange(page-1)}><ArrowLeft size={15}/></Button><Button aria-label="Next page" disabled={page*limit>=total} onClick={()=>onChange(page+1)}><ArrowRight size={15}/></Button></div>; }
export function Empty({title='Nothing here yet',children}:{title?:string;children?:ReactNode}) { return <div className="empty"><span className="empty-symbol">◇</span><h3>{title}</h3>{children && <p>{children}</p>}</div>; }
