import { useEffect,useState,type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { RefreshCw } from 'lucide-react';
import { api,refresh,type List } from '../../services/api';
import { useSite } from '../../app/Site';
import { Button,Pager,SearchBox } from '../../design/components/UI';
export function Heading({kicker,title,description,children}:{kicker:string;title:string;description?:string;children?:ReactNode}){return <div className="section-heading"><div><div className="kicker">{kicker}</div><h1>{title}</h1>{description&&<p>{description}</p>}</div>{children}</div>;}
export function useAction(){
  const {notify}=useSite(),[busy,setBusy]=useState(false);
  return {busy,run:async(work:()=>Promise<unknown>,message='Changes saved.')=>{setBusy(true);try{await work();await refresh();notify(message);return true;}catch(e){notify((e as Error).message);return false;}finally{setBusy(false);}}};
}
export function useList<T>(path:string){
  const [params]=useSearchParams(),initial=params.get('q')??'';
  const [search,setSearch]=useState(initial),[q,setQ]=useState(initial),[filter,setFilter]=useState(''),[sort,setSort]=useState('recent'),[page,setPage]=useState(1);
  const [selected,select]=useState<string[]>([]);
  useEffect(()=>{setSearch(initial);},[initial]);
  useEffect(()=>{const timer=setTimeout(()=>{setQ(search);setPage(1);},160);return()=>clearTimeout(timer);},[search]);
  useEffect(()=>{setPage(1);select([]);},[filter,sort,path]);
  useEffect(()=>{select([]);},[q,page]);
  const query=useQuery({queryKey:['admin',path,q,filter,sort,page],queryFn:({signal})=>api<List<T>&{bytes?:number;budget?:number}>(`/admin/${path}?${new URLSearchParams({q,filter,sort,page:String(page)})}`,'GET',undefined,false,signal)});
  useEffect(()=>{if(query.data&&page>1&&!query.data.items.length)setPage(page-1);},[query.data,page]);
  return {search,setSearch,filter,setFilter,sort,setSort,page,setPage,selected,select,query,items:query.data?.items??[],total:query.data?.total??0,
    toggle:(key:string)=>select(list=>list.includes(key)?list.filter(x=>x!==key):[...list,key])};
}
export function ListTools<T>({list,filters=[],placeholder='Search records',children}:{list:ReturnType<typeof useList<T>>;filters?:string[];placeholder?:string;children?:ReactNode}){
  return <div className="list-tools"><SearchBox value={list.search} onChange={list.setSearch} placeholder={placeholder}/>{filters.length>0&&<select aria-label="Filter records" value={list.filter} onChange={e=>list.setFilter(e.target.value)}><option value="">All statuses</option>{filters.map(x=><option key={x}>{x}</option>)}</select>}
    <select aria-label="Sort records" value={list.sort} onChange={e=>list.setSort(e.target.value)}><option value="recent">Most recent</option><option value="oldest">Oldest first</option><option value="name">Name A–Z</option></select>{children}</div>;
}
export function ListFoot<T>({list}:{list:ReturnType<typeof useList<T>>}){return <Pager page={list.page} total={list.total} onChange={list.setPage}/>;}
export function Status({value}:{value:string}){return <span className={`badge ${['Published','Active','success'].includes(value)?'good':''}`}>{value}</span>;}
export function Load({pending,error,retry,children}:{pending:boolean;error:Error|null;retry?:()=>unknown;children:ReactNode}){
  return pending?<div className="skeleton" aria-label="Loading"/>:error?<div className="banner" role="alert">{error.message}{retry&&<Button onClick={retry}><RefreshCw size={14}/> Retry</Button>}</div>:children;
}
