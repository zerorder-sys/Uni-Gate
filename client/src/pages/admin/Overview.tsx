import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { ArrowUpRight,Database,FileText,KeyRound,Layers3,Users } from 'lucide-react';
import { api,bytes } from '../../services/api';
import type { Activity } from '../../../../shared/schema';
import { useDate } from '../../app/Site';
import { Empty } from '../../design/components/UI';
import { GlassSurface } from '../../design/liquid-glass/Glass';
import { Heading,Load } from './common';
import { Trend } from './Trend';
interface Dashboard{pages:number;published:number;drafts:number;scheduled:number;active:number;expired:number;visits:number;today:number;bytes:number;budget:number;recent:Activity[]}
export default function Overview(){
  const date=useDate(),q=useQuery({queryKey:['admin','dashboard'],queryFn:()=>api<Dashboard>('/admin/dashboard')}),d=q.data;
  return <><Heading kicker="PUBLISHING STUDIO" title="Workspace overview" description="Your content, access and activity at a glance."/><Load pending={q.isPending} error={q.error} retry={q.refetch}>{d&&<>
    <div className="overview-hero"><div className="kicker"><Layers3 size={13}/> CONTENT WORKSPACE</div><h2>Publishing desk</h2><p>Shape a draft, publish a snapshot and open it with a code.</p><Link className="btn primary" to="/admin/pages">Manage pages <ArrowUpRight size={14}/></Link></div>
    <div className="stats">{[[FileText,'Pages',d.pages,`${d.published} published · ${d.drafts} draft · ${d.scheduled} scheduled`],[KeyRound,'Active codes',d.active,`${d.expired} expired`],[Users,'Redemptions',d.visits,`${d.today} today (UTC)`],[Database,'Media storage',bytes(d.bytes),`of ${bytes(d.budget)} allocated`]].map(([I,label,value,note])=>{const Icon=I as typeof FileText;return <GlassSurface key={String(label)} className="stat" optical={false}><Icon size={17}/><span>{String(label)}</span><strong>{String(value)}</strong><small>{String(note)}</small></GlassSurface>;})}</div>
    <div className="panel"><h2>Redemption activity</h2><Trend compact/></div><div className="panel"><div className="row between"><h2>Recent activity</h2><Link to="/admin/activity" className="text-button">View all <ArrowUpRight size={13}/></Link></div>
      {d.recent.length?d.recent.map(l=><div className="activity-line" key={l._id}><span className="activity-dot"/><b>{l.action}</b><small>{date(l.at)}</small></div>):<Empty title="No activity yet"/>}</div></>}</Load></>;
}
