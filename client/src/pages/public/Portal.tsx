import { useEffect,useRef,useState,type FormEvent,type ReactNode } from 'react';
import { useNavigate,Navigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft,ArrowRight,Check,ChevronDown,Command,KeyRound,Layers3,LoaderCircle,LockKeyhole,Moon,ShieldCheck,SlidersHorizontal,Sun } from 'lucide-react';
import { MotionConfig,motion } from 'motion/react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { assetUrl } from '../../../../shared/schema';
import { qualities,type Quality } from '../../../../shared/glass';
import { useSite,Background } from '../../app/Site';
import { GlassSurface } from '../../design/liquid-glass/Glass';
import { Button,GlassButton,Mark,Modal,Select,Tip } from '../../design/components/UI';
import { api,grant,setGrant,setCsrf } from '../../services/api';

export function GateCells({value,onChange,disabled=false,invalid=false}:{value:string;onChange:(v:string)=>void;disabled?:boolean;invalid?:boolean}) {
  const ref=useRef<HTMLInputElement>(null),[pos,setPos]=useState(0),[focused,focus]=useState(false);
  const {settings}=useSite(),sync=()=>setPos(ref.current?.selectionStart??0);
  return <div className={`code-field ${invalid?'invalid':''}`} data-cell-style={settings.appearance.cells}>
    <input id="access-code" ref={ref} type="text" aria-label="Six-character access code" aria-invalid={invalid} aria-describedby="code-hint" value={value} disabled={disabled}
      autoComplete="off" autoCorrect="off" autoCapitalize="characters" spellCheck={false} inputMode="text"
      onChange={e=>{const el=e.currentTarget,raw=el.value;const clean=raw.replace(/[^a-zA-Z0-9]/g,'').toUpperCase().slice(0,6);
        const next=Math.min(6,raw.slice(0,el.selectionStart??0).replace(/[^a-zA-Z0-9]/g,'').length);onChange(clean);setPos(next);requestAnimationFrame(()=>el.setSelectionRange(next,next));}}
      onFocus={()=>focus(true)} onBlur={()=>focus(false)} onSelect={sync} onKeyUp={sync}
      onPointerUp={e=>{const bounds=e.currentTarget.getBoundingClientRect(),i=Math.min(value.length,Math.max(0,Math.floor((e.clientX-bounds.left)/bounds.width*6)));ref.current?.setSelectionRange(i,i);sync();}}/>
    <div className="cell-strip" aria-hidden="true">{Array.from({length:6},(_,i)=><span key={i} className={`code-cell ${focused && i===Math.min(pos,5)?'current':''} ${value[i]?'filled':''}`}>{value[i]||<i/>}</span>)}</div>
  </div>;
}
export function PortalShell({children,publicStyle=true}:{children:ReactNode;publicStyle?:boolean}) {
  const {settings:s,theme,toggleTheme,quality,setQuality,ready,offline}=useSite(),a=s.appearance;
  const [prefs,setPrefs]=useState(false);
  return <div className={`portal-shell ${publicStyle?'public-presentation':''}`}><Background a={a}/>
    {a.header && <header className="portal-header"><div className="wordmark">{s.logo?<img src={assetUrl(s.logo)} alt=""/>:<Mark size={29}/>}<b>{s.name}</b><i/><span>Access Portal</span></div>
      <div className="header-tools"><span className="system-status"><i className={ready?'online-dot':'pending-dot'}/>{ready?'System online':offline?'Gateway offline':'Connecting'}</span>
        {s.themeSwitch && <Tip text={`Switch to ${theme==='dark'?'light':'dark'} theme`}><button className="round-tool" aria-label="Switch theme" onClick={toggleTheme}>{theme==='dark'?<Sun size={17}/>:<Moon size={17}/>}</button></Tip>}</div></header>}
    <main className={`portal-stage align-${a.alignment}`}><span className="registration top-left" aria-hidden="true"/><span className="registration top-right" aria-hidden="true"/>{children}</main>
    {a.footer && <footer className="public-footer"><div className="footer-brand"><span className="micro-mark"><Mark size={18}/></span><span>{s.footerText}{s.copyright && ` · ${s.copyright}`}</span></div>
      <button className="display-button" onClick={()=>setPrefs(true)}><SlidersHorizontal size={14}/><span>Display settings</span><ChevronDown size={13}/></button></footer>}
    {!a.footer && <button className="fixed-display round-tool" onClick={()=>setPrefs(true)} aria-label="Display settings"><SlidersHorizontal size={16}/></button>}
    <Modal title="Display settings" open={prefs} onOpenChange={setPrefs} description="Choose how glass is rendered on this device."><Select label="Rendering quality" value={quality} options={qualities} onChange={v=>setQuality(v as Quality)}/>{s.themeSwitch && <Button onClick={toggleTheme}>Switch to {theme==='dark'?'light':'dark'} theme</Button>}</Modal>
  </div>;
}
export function PortalEmblem(){const {settings}=useSite();return <div className="emblem">{settings.logo?<img src={assetUrl(settings.logo)} alt=""/>:<Mark size={39}/>}</div>;}
export default function Portal(){
  const {settings:s,offline}=useSite(),navigate=useNavigate();
  const [code,setCode]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false),[ok,setOk]=useState(false);
  const retry=useRef({code:'',id:''}),flight=useRef(false);
  useEffect(()=>{if(grant())navigate('/view',{replace:true});},[navigate]);
  async function submit(e:FormEvent){e.preventDefault();if(flight.current)return;
    if(code.length!==6){setError('Enter all six characters of your access code.');document.getElementById('access-code')?.focus();return;}
    flight.current=true;setBusy(true);setError('');
    try{if(retry.current.code!==code)retry.current={code,id:crypto.randomUUID()};
      const r=await api<{kind:'challenge'|'content';grant?:string}>('/access/redeem','POST',{code,requestId:retry.current.id});
      setOk(true);if(r.grant)setGrant(r.grant);navigate(r.kind==='challenge'?'/entry':'/view',{replace:true});
    }catch(e){setError((e as Error).message);}finally{setBusy(false);flight.current=false;}
  }
  return <PortalShell><MotionConfig reducedMotion="user"><motion.div className="gate-stack" initial={{opacity:0,y:8}} animate={{opacity:1,y:0}} transition={{duration:.42}}>
    <GlassSurface slotName="homepage" className="gate-panel" refractScene><div className="gate-id"><span className="status-light"/><span>ACCESS GATEWAY</span></div>
      <PortalEmblem/><h1 className="portal-title">{s.name}</h1><p className="tagline">{s.tagline}</p>
      {(s.welcome||s.announcement||s.maintenance||offline) && <p className="welcome">{offline?'Gateway unavailable. Please try again shortly.':s.maintenance?s.maintenanceMessage:[s.announcement,s.welcome].filter(Boolean).join(' · ')}</p>}
      <div className="gate-divider"><span/><KeyRound size={14}/><span/></div>
      <form onSubmit={submit}><div className="code-heading"><label htmlFor="access-code">Access code</label><span>6 CHARACTERS</span></div>
        <GateCells value={code} onChange={v=>{setCode(v);setError('');}} invalid={!!error} disabled={busy}/>
        <p id="code-hint" className={`code-hint ${error?'error':''}`} role={error?'alert':undefined}>{error||'Enter the code shared with you to continue.'}</p>
        <GlassButton type="submit" disabled={busy||ok||offline}>{busy?<LoaderCircle size={17} className="spin"/>:ok?<Check size={17}/>:<LockKeyhole size={16}/>}<span>{busy?'Verifying…':s.unlockLabel}</span><ArrowRight size={16} className="unlock-arrow"/></GlassButton>
      </form><div className="session-note"><ShieldCheck size={14}/><span>Private, session-based access</span></div>
    </GlassSurface><div className="scene-caption" aria-hidden="true"><span/> <Layers3 size={12}/> {s.appearance.background==='Aurora'?'FIELD 01  /  VIRIDIAN':`FIELD  /  ${s.appearance.background.toUpperCase()}`} <span/></div>
  </motion.div></MotionConfig></PortalShell>;
}
const loginSchema=z.object({password:z.string().min(1,'Enter your password.').max(512)});
export function Login(){
  const navigate=useNavigate(),[error,setError]=useState(''),{register,handleSubmit,formState:{errors,isSubmitting}}=useForm({resolver:zodResolver(loginSchema)});
  const q=useQuery({queryKey:['challenge'],queryFn:()=>api<{challenge:boolean;authenticated:boolean}>('/auth/admin/session'),staleTime:0,gcTime:0});
  if(q.isPending)return <PortalShell><div className="skeleton"/></PortalShell>;
  if(q.data?.authenticated)return <Navigate to="/admin" replace/>;
  if(!q.data?.challenge)return <Navigate to="/" replace/>;
  return <PortalShell publicStyle={false}><GlassSurface slotName="dialog" className="gate-panel login-card"><div className="gate-id"><Command size={13}/> ADMINISTRATOR</div><PortalEmblem/><h1>Welcome back.</h1><p className="tagline">Sign in to your publishing workspace.</p>
    <form onSubmit={handleSubmit(async ({password})=>{try{const r=await api<{csrf:string}>('/auth/admin/login','POST',{password});setCsrf(r.csrf);navigate('/admin',{replace:true});}catch(e){setError((e as Error).message);}})}>
      <label className="field"><span>Administrator password</span><input type="password" autoFocus autoComplete="current-password" {...register('password')}/></label>
      {(error||errors.password) && <p role="alert">{error||errors.password?.message}</p>}<GlassButton disabled={isSubmitting}>{isSubmitting?'Signing in…':'Sign in'}<ArrowRight size={16}/></GlassButton></form>
    <button className="text-button" onClick={()=>navigate('/',{replace:true})}><ArrowLeft size={14}/> Return to portal</button>
  </GlassSurface></PortalShell>;
}
