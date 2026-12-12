import { useEffect,useRef,useState } from 'react';
import { ArrowLeft,LoaderCircle,RefreshCw } from 'lucide-react';
import { Button } from '../../design/components/UI';
const sandbox='allow-scripts allow-forms allow-popups allow-modals allow-downloads';
export default function HtmlStage({load,title,onClose}:{load:()=>Promise<{url:string}>;title:string;onClose:()=>void}){
  const [src,setSrc]=useState(''),[error,setError]=useState(''),[nonce,setNonce]=useState(0);
  const exit=useRef<HTMLButtonElement>(null),close=useRef(onClose);close.current=onClose;
  useEffect(()=>{let active=true;setSrc('');setError('');load().then(r=>{if(active)setSrc(r.url);}).catch(e=>{if(active)setError((e as Error).message);});return()=>{active=false;};},[load,nonce]);
  useEffect(()=>{const previous=document.activeElement as HTMLElement|null,overflow=document.body.style.overflow;document.body.style.overflow='hidden';exit.current?.focus();
    const key=(e:KeyboardEvent)=>{if(e.key==='Escape')close.current();};document.addEventListener('keydown',key);
    return()=>{document.body.style.overflow=overflow;document.removeEventListener('keydown',key);previous?.focus();};},[]);
  return <div className="html-stage" role="dialog" aria-modal="true" aria-label={`${title} · full screen`}>
    {src&&<iframe className="html-stage-frame" src={src} title={title} sandbox={sandbox} referrerPolicy="no-referrer" loading="eager"/>}
    {!src&&<div className="html-stage-placeholder">{error?<><strong>Page could not load</strong><p role="alert">{error}</p><Button primary onClick={()=>setNonce(n=>n+1)}><RefreshCw size={14}/> Retry</Button></>:<><LoaderCircle className="spin"/><p>Preparing full-screen page…</p></>}</div>}
    <div className="html-stage-bar"><button ref={exit} className="html-stage-btn" onClick={onClose}><ArrowLeft size={15}/> Exit page</button><span className="html-stage-name">{title}</span>
      <button className="html-stage-btn html-stage-icon" aria-label="Reload page" onClick={()=>setNonce(n=>n+1)}><RefreshCw size={15}/></button></div>
  </div>;
}
