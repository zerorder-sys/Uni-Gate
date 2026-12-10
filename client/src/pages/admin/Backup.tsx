import { useRef,useState } from 'react';
import { Download,Upload } from 'lucide-react';
import { api,upload } from '../../services/api';
import { Button,Confirm,Select,Switch } from '../../design/components/UI';
import { Heading,useAction } from './common';
import { savedConfig } from './Settings';
interface Stage{stageId:string;expiresAt:string;settingsName:string;summary:Record<string,{records:number;conflicts:number}>}
export default function Backup(){
  const [analytics,setAnalytics]=useState(true),[logs,setLogs]=useState(true),[stage,setStage]=useState<Stage|null>(null),[policy,setPolicy]=useState('abort'),input=useRef<HTMLInputElement>(null),act=useAction();
  return <><Heading kicker="WORKSPACE RECOVERY" title="Backup and restore" description="Portable, versioned archives of UniGate content and configuration."/><div className="banner">Backups contain protected documents, uploaded files and access codes. Store them privately.</div>
    <div className="two-col"><section className="panel"><h2>Export application backup</h2><p>Includes pages, history, codes, settings and original media. Credentials and active sessions are excluded.</p>
      <Switch label="Include redemption analytics" value={analytics} onChange={setAnalytics}/><Switch label="Include activity logs" value={logs} onChange={setLogs}/><a className="btn" href={`/api/v1/admin/backup?analytics=${+analytics}&logs=${+logs}`} download><Download size={15}/> Export backup</a></section>
      <section className="panel"><h2>Validate a backup</h2><p>Upload a UniGate ZIP to check its schema, files, checksums and conflicts before applying changes.</p><Button disabled={act.busy||!!stage} onClick={()=>input.current?.click()}><Upload size={15}/>{act.busy?'Validating…':'Choose backup'}</Button><input ref={input} type="file" accept=".zip" hidden onChange={e=>{const f=e.target.files?.[0];if(f)void act.run(async()=>setStage(await upload<Stage>('/admin/restore',f)),'Dry-run validation complete.');e.target.value='';}}/></section></div>
    {stage&&<section className="panel"><h2>Restore preview · {stage.settingsName}</h2><p>Preview expires {new Date(stage.expiresAt).toLocaleString()}. Configuration is replaced on apply.</p><table className="data"><thead><tr><th>Collection</th><th>Records</th><th>Overlapping IDs</th></tr></thead><tbody>{Object.entries(stage.summary).map(([k,v])=><tr key={k}><td>{k}</td><td>{v.records}</td><td>{v.conflicts}</td></tr>)}</tbody></table>
      <Select label="Conflict policy" value={policy} options={['abort','replace']} onChange={setPolicy}/><div className="actions"><Button onClick={()=>act.run(async()=>{await api(`/admin/restore/${stage.stageId}`,'DELETE');setStage(null);},'Preview discarded.')}>Discard preview</Button>
        <Confirm title="Apply this backup?" trigger="Restore backup" onConfirm={async()=>{await api(`/admin/restore/${stage.stageId}`,'POST',{policy});setStage(null);await savedConfig();}}>Changes commit together. Existing visitor grants for affected content will be revoked.</Confirm></div></section>}</>;
}
