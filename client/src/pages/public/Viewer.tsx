import { useCallback,useEffect,useRef,useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft,LockKeyhole,Play,RefreshCw } from 'lucide-react';
import { formatOf,type Version } from '../../../../shared/schema';
import { api,ApiError,grant,setGrant,queries } from '../../services/api';
import { useSite,useDate } from '../../app/Site';
import HtmlStage from '../../features/html/HtmlStage';
import Markdown from '../../features/markdown/Markdown';
import { Button,Mark } from '../../design/components/UI';
import { GlassSurface } from '../../design/liquid-glass/Glass';
export default function Viewer(){
  const nav=useNavigate(),{settings}=useSite(),date=useDate(),[doc,setDoc]=useState<Version|null>(null),[error,setError]=useState(''),[ended,setEnded]=useState(false),[updated,flag]=useState(false),[progress,setProgress]=useState(0),[stage,setStage]=useState(false);
  const current=useRef(''),mounted=useRef(true);
  const end=useCallback(()=>{setGrant('');queries.removeQueries({queryKey:['ticket']});setDoc(null);setEnded(true);},[]);
  const load=useCallback(async(full:boolean)=>{
    if(!grant()){end();return;}
    try{const r=full?await api<Version>('/content','GET',undefined,true):await api<{versionId:string}>('/content/version','GET',undefined,true);if(!mounted.current||!grant())return;
      if('_id' in r){current.current=r._id;setDoc(r);flag(false);}else flag(current.current!==r.versionId);setError('');
    }catch(e){if(!mounted.current)return;if(e instanceof ApiError&&[401,403,404].includes(e.status))end();else setError('Connection interrupted. Retry to verify access.');}
  },[end]);
  const htmlTicket=useCallback(()=>api<{url:string}>('/access/html-ticket','POST',{},true),[]);
  useEffect(()=>{mounted.current=true;void load(true);const check=()=>{if(!document.hidden && grant())void load(!current.current);};
    const timer=setInterval(check,60000);document.addEventListener('visibilitychange',check);window.addEventListener('pageshow',check);
    const scroll=()=>setProgress(Math.min(1,window.scrollY/Math.max(1,document.documentElement.scrollHeight-innerHeight)));window.addEventListener('scroll',scroll,{passive:true});
    return()=>{mounted.current=false;clearInterval(timer);document.removeEventListener('visibilitychange',check);window.removeEventListener('pageshow',check);window.removeEventListener('scroll',scroll);};},[load]);
  if(ended)return <div className="center-screen"><LockKeyhole/><h1>Access ended</h1><p>Enter a code to open a new session.</p><Button primary onClick={()=>nav('/',{replace:true})}>Return to portal</Button></div>;
  return <div className="viewer public-presentation"><GlassSurface className="reader-nav" slotName="navigation" radius={18}><div className="row between"><div className="wordmark"><Mark/><b>{settings.name}</b></div>
    <Button onClick={async()=>{try{await api('/access/revoke','POST',{},true);end();nav('/',{replace:true});}catch{setError('Could not confirm lock. Retry when connected.');}}}><ArrowLeft size={14}/> Lock & return</Button></div></GlassSurface>
    {settings.progress&&formatOf(doc)!=='html'&&<div className="reading-progress" style={{transform:`scaleX(${progress})`}}/>}
    {error&&<div className="banner" role="alert">{error}<Button onClick={()=>load(!doc)}>Retry</Button></div>}
    {updated&&<div className="banner">A newer version is available.<Button onClick={()=>load(true)}><RefreshCw size={14}/> Update</Button></div>}
    {doc?<article className="document" data-layout={doc.layout}><div className="kicker">PRIVATE DOCUMENT · V{doc.number}</div><h1>{doc.title}</h1><p className="lede">{doc.description}</p>
      {settings.updatedTimestamp&&<small>Updated {date(doc.createdAt)}</small>}{formatOf(doc)==='html'
        ?<div className="html-launch"><div><b>Full HTML page</b><p>Opens full screen in an isolated sandbox. Styles and scripts run as authored.</p></div><Button primary onClick={()=>setStage(true)}><Play size={15}/> Load page</Button></div>
        :<Markdown markdown={doc.markdown} toc/>}</article>:<div className="skeleton"/>}
    {stage&&doc&&formatOf(doc)==='html'&&<HtmlStage key={doc._id} load={htmlTicket} title={doc.title} onClose={()=>setStage(false)}/>}</div>;
}
