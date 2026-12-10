import { createContext,useContext,useEffect,useState,type CSSProperties,type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { assetUrl,defaults,publicSettings,type PublicSettings } from '../../../shared/schema';
import { qualities,type Quality } from '../../../shared/glass';
import { scopeCss } from '../../../shared/custom-css';
import { api } from '../services/api';
import { GlassProvider } from '../design/liquid-glass/Glass';
const fallback=publicSettings(defaults);
const Site=createContext({settings:fallback,ready:false,offline:false,theme:'dark',toggleTheme:()=>{},quality:'Automatic' as Quality,setQuality:(_v:Quality)=>{},notify:(_v:string)=>{}});
export const useSite=()=>useContext(Site);
export { Background } from '../design/Scene';
export function SiteProvider({children}:{children:ReactNode}) {
  const q=useQuery({queryKey:['site'],queryFn:()=>api<PublicSettings>('/public/settings'),staleTime:30000,retry:2});
  const settings=q.data??fallback,a=settings.appearance;
  const [themeChoice,setTheme]=useState(()=>localStorage.getItem('ug.theme')??'');
  const [sys,setSys]=useState(()=>matchMedia('(prefers-color-scheme: light)').matches);
  const [override,setOverride]=useState(()=>localStorage.getItem('ug.quality') as Quality|null);
  const [notice,notify]=useState('');
  const raw=themeChoice||a.theme,theme=raw==='system'?(sys?'light':'dark'):raw;
  const quality=override && qualities.includes(override)?override:a.quality;
  useEffect(()=>{const mq=matchMedia('(prefers-color-scheme: light)'),changed=()=>setSys(mq.matches);mq.addEventListener('change',changed);return()=>mq.removeEventListener('change',changed);},[]);
  useEffect(()=>{document.documentElement.dataset.theme=theme;document.documentElement.lang=settings.language;document.title=`${settings.name} — Private content gateway`;
    document.querySelector<HTMLLinkElement>('link[rel=icon]')!.href=assetUrl(settings.favicon)||'/mark.svg';
    document.querySelector('meta[name=description]')?.setAttribute('content',settings.tagline);
  },[theme,settings]);
  useEffect(()=>{const f=()=>document.documentElement.classList.toggle('page-hidden',document.hidden);document.addEventListener('visibilitychange',f);return()=>document.removeEventListener('visibilitychange',f);},[]);
  useEffect(()=>{if(notice){const id=setTimeout(()=>notify(''),4500);return()=>clearTimeout(id);}},[notice]);
  const vars={'--app-font':({'System sans':'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',Humanist:'Candara, Optima, sans-serif',Serif:'Georgia, serif',Monospace:'ui-monospace, monospace'})[a.font],
    '--base-size':`${a.fontSize}px`,'--heading-scale':a.headingScale,'--leading':a.lineHeight,'--tracking':`${a.letterSpacing}em`,'--reader-width':`${a.readingWidth}px`,
    '--panel-width':`${a.panelWidth}px`,'--logo-size':`${a.logoSize}px`,'--panel-pad':a.spacing==='Compact'?'26px':a.spacing==='Spacious'?'46px':'38px'} as CSSProperties;
  return <Site.Provider value={{settings,ready:q.isSuccess,offline:q.isError,theme,quality,
    toggleTheme:()=>{const v=theme==='dark'?'light':'dark';setTheme(v);localStorage.setItem('ug.theme',v);},
    setQuality:v=>{setOverride(v);localStorage.setItem('ug.quality',v);},notify}}>
    <GlassProvider appearance={a} quality={quality}><div className="site" style={vars}><style>{scopeCss(a.customCss)}</style>{children}<div className={`toast ${notice?'visible':''}`} role="status">{notice}</div></div></GlassProvider></Site.Provider>;
}
export function useDate() { const {settings}=useSite();return (value:string|null)=>value?new Intl.DateTimeFormat(settings.language,{dateStyle:'medium',timeStyle:'short',timeZone:settings.timezone}).format(new Date(value)):'—'; }
