import { lazy,Suspense,useEffect,useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link,NavLink,Navigate,Route,Routes,useLocation,useNavigate } from 'react-router-dom';
import { Activity,ArchiveRestore,BarChart3,CalendarClock,ChevronRight,FileText,FolderOpen,GalleryVerticalEnd,KeyRound,LayoutDashboard,LogOut,Menu,Paintbrush,Search,Settings2,ShieldCheck,Trash2,X } from 'lucide-react';
import { api,queries,setCsrf } from '../../services/api';
import { GlassSurface } from '../../design/liquid-glass/Glass';
import { Confirm,Mark } from '../../design/components/UI';
import { useSite } from '../../app/Site';
import { Load } from './common';
import '../../styles/admin.css';
const Overview=lazy(()=>import('./Overview')),Pages=lazy(()=>import('./Pages')),Codes=lazy(()=>import('./Codes')),Editor=lazy(()=>import('./Editor')),Media=lazy(()=>import('./Media')),Appearance=lazy(()=>import('./Appearance')),Settings=lazy(()=>import('./Settings')),Backup=lazy(()=>import('./Backup')),Analytics=lazy(()=>import('./Analytics')),Logs=lazy(()=>import('./Logs'));
const links=[
  {name:'Overview',to:'',icon:LayoutDashboard},{name:'Pages',to:'pages',icon:FileText},{name:'Access Codes',to:'codes',icon:KeyRound},
  {name:'Media Library',to:'media',icon:FolderOpen},{name:'Publishing Schedule',to:'schedule',icon:CalendarClock},{name:'Analytics',to:'analytics',icon:BarChart3},
  {name:'Appearance',to:'appearance',icon:Paintbrush},{name:'Website Settings',to:'settings',icon:Settings2},{name:'Recycle Bin',to:'recycle-bin',icon:Trash2},
  {name:'Backup and Restore',to:'backup',icon:ArchiveRestore},{name:'Activity Logs',to:'activity',icon:Activity},
];
export default function Admin(){
  const nav=useNavigate(),loc=useLocation(),{settings}=useSite(),[open,setOpen]=useState(false),[term,setTerm]=useState('');
  const q=useQuery({queryKey:['session'],queryFn:async()=>{const r=await api<{authenticated:boolean;csrf:string}>('/auth/admin/session');setCsrf(r.csrf??'');return r;},staleTime:0,gcTime:0,refetchOnWindowFocus:true});
  useEffect(()=>{const end=()=>{setCsrf('');queries.clear();nav('/',{replace:true});};window.addEventListener('ug:session-ended',end);return()=>window.removeEventListener('ug:session-ended',end);},[nav]);
  useEffect(()=>{setOpen(false);},[loc.pathname]);
  if(q.isPending||q.isError)return <div className="center-screen"><Load pending={q.isPending} error={q.error} retry={q.refetch}>{null}</Load></div>;
  if(!q.data.authenticated)return <Navigate to="/" replace/>;
  const section=links.find(x=>x.to===(loc.pathname.split('/')[2]??''))?.name??'Workspace';
  return <div className="workspace">{open&&<button className="nav-scrim" aria-label="Close navigation" onClick={()=>setOpen(false)}/>}
    <GlassSurface className={`sidebar ${open?'shown':''}`} slotName="navigation" radius={20}><div className="side-brand"><Mark size={31}/><div><b>{settings.name}</b><small>PUBLISHING STUDIO</small></div><button className="icon-btn mobile-only" aria-label="Close navigation" onClick={()=>setOpen(false)}><X size={15}/></button></div>
      <div className="nav-section">WORKSPACE</div><nav>{links.map((l,i)=><div key={l.to}>{i===6&&<div className="nav-section">PREFERENCES</div>}<NavLink end={!l.to} className={({isActive})=>`nav-link ${isActive?'active':''}`} to={`/admin${l.to?`/${l.to}`:''}`}><l.icon size={16}/>{l.name}</NavLink></div>)}</nav>
      <div className="sidebar-foot"><span><ShieldCheck size={14}/> Administrator</span><Confirm title="Sign out?" trigger={<><LogOut size={14}/> Sign Out</>} onConfirm={async()=>{await api('/auth/admin/logout','POST',{});setCsrf('');queries.clear();nav('/',{replace:true});}}>This ends your administrator session on this browser.</Confirm></div>
    </GlassSurface>
    <div className="work-main"><header className="work-top"><div className="crumb"><button className="icon-btn mobile-only" aria-label="Open navigation" onClick={()=>setOpen(true)}><Menu size={16}/></button><GalleryVerticalEnd size={15}/><Link to="/admin">Studio</Link><ChevronRight size={12}/><span>{section}</span></div>
      <form className="global-search" onSubmit={e=>{e.preventDefault();nav(`/admin/pages?q=${encodeURIComponent(term)}`);}}><Search size={14}/><input aria-label="Search pages in workspace" placeholder="Search pages…" value={term} onChange={e=>setTerm(e.target.value)}/></form></header>
      <main className="work-content"><Suspense fallback={<div className="skeleton"/>}><Routes>
        <Route index element={<Overview/>}/><Route path="pages" element={<Pages key="pages" mode="pages"/>}/><Route path="pages/:id" element={<Editor/>}/><Route path="schedule" element={<Pages key="schedule" mode="schedule"/>}/>
        <Route path="recycle-bin" element={<Pages key="bin" mode="recycle-bin"/>}/><Route path="codes" element={<Codes/>}/><Route path="media" element={<Media/>}/>
        <Route path="appearance" element={<Appearance/>}/><Route path="settings" element={<Settings/>}/><Route path="backup" element={<Backup/>}/><Route path="analytics" element={<Analytics/>}/><Route path="activity" element={<Logs/>}/><Route path="*" element={<Navigate to="/admin" replace/>}/>
      </Routes></Suspense></main></div>
  </div>;
}
