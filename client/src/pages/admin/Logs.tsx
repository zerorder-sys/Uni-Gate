import type { Activity } from '../../../../shared/schema';
import { useDate } from '../../app/Site';
import { Empty } from '../../design/components/UI';
import { Heading,ListFoot,ListTools,Load,Status,useList } from './common';
export default function Logs(){const l=useList<Activity>('activity'),date=useDate();return <><Heading kicker="AUDIT TRAIL" title="Activity logs" description="Administrative changes and access decisions."/><div className="panel"><ListTools list={l}/><Load pending={l.query.isPending} error={l.query.error}>{!l.items.length?<Empty title="No matching events"/>:<div className="data-scroll"><table className="data"><thead><tr><th>Event</th><th>Resource</th><th>Outcome</th><th>Timestamp</th></tr></thead><tbody>{l.items.map(a=><tr key={a._id}><td><b>{a.action}</b><small>{a.summary}</small></td><td className="mono">{a.resource}</td><td><Status value={a.outcome}/></td><td>{date(a.at)}</td></tr>)}</tbody></table></div>}<ListFoot list={l}/></Load></div></>;}
