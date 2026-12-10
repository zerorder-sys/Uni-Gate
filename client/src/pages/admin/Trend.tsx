import { useQuery } from '@tanstack/react-query';
import { api } from '../../services/api';
import { Empty } from '../../design/components/UI';
import { Load } from './common';
export interface Point{_id:string;count:number;label?:string}
export interface Report{series:Point[];pages:Point[];codes:Point[]}
export function Trend({compact=false,params=''}:{compact?:boolean;params?:string}){
  const range=compact?`from=${new Date(Date.now()-29*86400000).toISOString().slice(0,10)}`:params;
  const q=useQuery({queryKey:['admin','analytics',range],queryFn:()=>api<Report>(`/admin/analytics?${range}`)});
  const max=Math.max(1,...(q.data?.series??[]).map(p=>p.count));
  return <Load pending={q.isPending} error={q.error} retry={q.refetch}>{q.data?.series.length?<><div className="chart" aria-label="Redemptions by date">{q.data.series.map(p=><div key={p._id} title={`${p._id}: ${p.count} redemptions`} style={{height:`${Math.max(2,p.count/max*100)}%`}}/>)}</div><div className="row between"><small>{q.data.series[0]._id}</small><small>{q.data.series.at(-1)?._id}</small></div></>:<Empty title="No redemptions in this period">Visits appear after a visitor successfully enters an access code.</Empty>}
    {!compact && q.data && <div className="two-col">{(['pages','codes'] as const).map(k=><section key={k}><h3>Most accessed {k}</h3>{q.data[k].map(p=><div className="activity-line" key={p._id}><span>{p.label}</span><b>{p.count}</b></div>)}</section>)}</div>}</Load>;
}
