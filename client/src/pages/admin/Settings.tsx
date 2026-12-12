import { useRef,useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download,RotateCcw,Save,Upload } from 'lucide-react';
import { settingsSchema,layouts,type Settings,type Media } from '../../../../shared/schema';
import { api,download,queries,refresh } from '../../services/api';
import { Button,Confirm,Field,Modal,Select,Switch } from '../../design/components/UI';
import { useSite } from '../../app/Site';
import { Heading,Load,useAction } from './common';
import { MediaLibrary } from './Media';
export interface ConfigDoc{value:Settings;revision:number}
export const useConfig=()=>useQuery({queryKey:['admin','settings'],queryFn:()=>api<ConfigDoc>('/admin/settings'),staleTime:0});
export const savedConfig=async()=>{await Promise.all([refresh(),queries.invalidateQueries({queryKey:['site']})]);};
export function BrandField({label,value,onChange}:{label:string;value:string;onChange:(s:string)=>void}){
  const [open,setOpen]=useState(false),[chosen,setChosen]=useState<Media|null>(null),act=useAction();
  return <div><Field label={label} hint="HTTPS image URL or explicitly public branding asset ID."><input value={value} onChange={e=>onChange(e.target.value)}/></Field><Button onClick={()=>setOpen(true)}>Choose image</Button>
    <Modal title={`Choose ${label.toLowerCase()}`} open={open} onOpenChange={setOpen}><MediaLibrary pick={m=>{if(m.mime.startsWith('image/')){setOpen(false);if(m.visibility==='branding')onChange(m._id);else setChosen(m);}else void act.run(async()=>{throw new Error('Select an image.');});}}/></Modal>
    {chosen&&<Modal title="Make this image public?" open onOpenChange={v=>!v&&setChosen(null)}><p>Branding images can be requested without a code. Continue with {chosen.filename}?</p><Button primary onClick={async()=>{if(await act.run(()=>api(`/admin/media/${chosen._id}`,'PATCH',{alt:chosen.alt,visibility:'branding'}))){onChange(chosen._id);setChosen(null);}}}>Make public & select</Button></Modal>}</div>;
}
type ScalarKey=Exclude<keyof Settings,'appearance'>;
const groups:{title:string;keys:ScalarKey[]}[]=[
  {title:'Branding & public portal',keys:['name','tagline','welcome','announcement','unlockLabel','footerText','copyright','logo','favicon','themeSwitch']},
  {title:'Locale & availability',keys:['language','timezone','maintenance','maintenanceMessage','errorMessage']},
  {title:'Access defaults',keys:['visitorMinutes','defaultExpiryDays','defaultMaximum']},
  {title:'Reading & documents',keys:['defaultLayout','math','diagrams','embeds','externalImages','media','updatedTimestamp','progress']},
  {title:'Storage & processing',keys:['storageMB','markdownBytes','imageBytes','attachmentBytes','pdfBytes','audioBytes','videoBytes','imageQuality']},
  {title:'Retention policies',keys:['versionRetention','recycleDays','analyticsDays','logDays']},
];
export const human=(s:string)=>s.replace(/([a-z])([A-Z])/g,'$1 $2').replace(/^./,c=>c.toUpperCase());
const labels:Partial<Record<ScalarKey,string>>={visitorMinutes:'Visitor session duration (minutes, 1-480)',defaultExpiryDays:'Default expiry in days (0 = none)',defaultMaximum:'Default redemption limit (0 = unlimited)',storageMB:'Total media budget (MB)',markdownBytes:'Document content limit (bytes, Markdown or HTML)',versionRetention:'Versions retained per page',recycleDays:'Recycle-bin retention (days)',analyticsDays:'Analytics retention (days)',logDays:'Activity log retention (days)',language:'Language / locale',name:'Application name',updatedTimestamp:'Show last-updated timestamps',progress:'Show reading progress',themeSwitch:'Show theme switcher'};
function SettingsForm({doc}:{doc:ConfigDoc}){
  const [cfg,setCfg]=useState(doc.value),[rev,setRev]=useState(doc.revision),act=useAction(),{notify}=useSite(),file=useRef<HTMLInputElement>(null);
  const set=(k:ScalarKey,v:Settings[ScalarKey])=>setCfg(s=>({...s,[k]:v}));
  return <><Heading kicker="CONFIGURATION" title="Website settings" description="Changes take effect without redeploying the service."><Button primary disabled={act.busy} onClick={()=>act.run(async()=>{
    const checked=settingsSchema.safeParse(cfg);if(!checked.success)throw new Error(`Check ${checked.error.issues[0].path.join('.')}: ${checked.error.issues[0].message}`);
    const r=await api<{revision:number}>('/admin/settings','PATCH',{value:checked.data,revision:rev});setRev(r.revision);await savedConfig();
  })}><Save size={14}/> Save settings</Button></Heading>
    {groups.map((g,i)=><details key={g.title} className="panel settings-group" open={i===0||undefined}><summary>{g.title}</summary><div className="settings-grid">{g.keys.map(k=>{
      const label=labels[k]??human(k),value=cfg[k];
      if(k==='logo'||k==='favicon')return <BrandField key={k} label={label} value={String(value)} onChange={v=>set(k,v)}/>;
      if(k==='defaultLayout')return <Select key={k} label={label} value={String(value)} options={layouts} onChange={v=>set(k,v)}/>;
      if(typeof value==='boolean')return <Switch key={k} label={label} value={value} onChange={v=>set(k,v)}/>;
      return <Field key={k} label={label}><input type={typeof value==='number'?'number':'text'} value={value} onChange={e=>set(k,typeof value==='number'?Number(e.target.value):e.target.value)}/></Field>;
    })}</div></details>)}
    <div className="panel"><h2>Configuration tools</h2><div className="actions"><Button onClick={()=>download('unigate-settings.json',JSON.stringify(cfg,null,2),'application/json')}><Download size={14}/> Export settings</Button>
      <Button onClick={()=>file.current?.click()}><Upload size={14}/> Import settings</Button><Button onClick={()=>{setCfg(doc.value);setRev(doc.revision);notify('Unsaved changes discarded.');}}>Discard changes</Button>
      <Confirm title="Reset site configuration?" trigger={<><RotateCcw size={14}/> Factory configuration reset</>} onConfirm={async()=>{await api('/admin/settings/reset','POST',{});const d=await api<ConfigDoc>('/admin/settings');setCfg(d.value);setRev(d.revision);await savedConfig();}}>Restore environment defaults. Content, files, access codes and administrator credentials are retained.</Confirm></div>
      <input hidden type="file" accept=".json" ref={file} onChange={async e=>{const f=e.target.files?.[0];e.target.value='';if(!f)return;try{if(f.size>200000)throw new Error('Configuration file too large.');setCfg(settingsSchema.parse(JSON.parse(await f.text())));notify('Configuration imported for review. Save to apply.');}catch{notify('Invalid settings file.');}}}/></div></>;
}
export default function WebsiteSettings(){const q=useConfig();return <Load pending={q.isPending} error={q.error} retry={q.refetch}>{q.data&&<SettingsForm doc={q.data}/>}</Load>;}
