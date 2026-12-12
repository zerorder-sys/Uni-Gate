import { useEffect,useState } from 'react';
import { RefreshCw } from 'lucide-react';
const sandbox='allow-scripts allow-forms allow-popups allow-modals allow-downloads';
export default function HtmlFrame({load,title,note}:{load:()=>Promise<{url:string}>;title:string;note?:string}){
  const [src,setSrc]=useState(''),[error,setError]=useState(''),[nonce,setNonce]=useState(0),[busy,setBusy]=useState(true);
  useEffect(()=>{let active=true;setBusy(true);load().then(r=>{if(active){setSrc(r.url);setError('');}}).catch(e=>{if(active)setError((e as Error).message);}).finally(()=>{if(active)setBusy(false);});return()=>{active=false;};},[load,nonce]);
  return <div className="html-frame-wrap">
    <div className="html-frame-status"><span>{error?<span role="alert">{error}</span>:busy&&!src?'Preparing sandboxed HTML…':note||'Isolated HTML document · scripts and styles enabled'}</span>
      <button className="icon-btn" aria-label="Reload HTML" onClick={()=>setNonce(n=>n+1)}><RefreshCw size={14}/></button></div>
    {src?<iframe className="html-frame" src={src} title={title} sandbox={sandbox} referrerPolicy="no-referrer" loading="eager"/>:busy?<div className="skeleton html-frame-skeleton"/>:null}
  </div>;
}
