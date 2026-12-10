import { useState } from 'react';
import { Download } from 'lucide-react';
import { Heading } from './common';
import { Field,Select } from '../../design/components/UI';
import { Trend } from './Trend';
export default function Analytics(){const [from,setFrom]=useState(''),[to,setTo]=useState(''),[period,setPeriod]=useState('daily');
  const params=new URLSearchParams({period,...(from&&{from}),...(to&&{to})}).toString();
  return <><Heading kicker="MEASUREMENT" title="Analytics" description="Successful redemptions, grouped by UTC date. Refreshes do not count as visits."><a className="btn" href={`/api/v1/admin/analytics?${params}&format=csv`} download><Download size={15}/> Export CSV</a></Heading>
    <div className="panel"><div className="row"><Field label="From"><input type="date" value={from} onChange={e=>setFrom(e.target.value)}/></Field><Field label="Through"><input type="date" value={to} min={from} onChange={e=>setTo(e.target.value)}/></Field><Select label="Group by" value={period} options={['daily','monthly']} onChange={setPeriod}/></div><Trend params={params}/></div></>;}
