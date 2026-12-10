import { QueryClient } from '@tanstack/react-query';
export const queries = new QueryClient({ defaultOptions:{ queries:{ staleTime:15000,retry: false,refetchOnWindowFocus:false,gcTime:60000 } } });
export class ApiError extends Error { constructor(public status:number,message:string) { super(message); } }
let csrf='';
export const setCsrf=(v:string)=>{csrf=v;};
export const grant=()=>sessionStorage.getItem('ug.grant') ?? '';
export const setGrant=(v:string)=>v?sessionStorage.setItem('ug.grant',v):sessionStorage.removeItem('ug.grant');
export async function api<T>(path:string,method='GET',data?:unknown,visitor=false,signal?:AbortSignal):Promise<T> {
  const multipart=data instanceof FormData;
  const response=await fetch(`/api/v1${path}`,{method,signal,cache:'no-store',credentials:'same-origin',
    headers:{ ...(data!==undefined && !multipart && {'Content-Type':'application/json'}),...(csrf && {'X-CSRF-Token':csrf}),...(visitor && {Authorization:`Bearer ${grant()}`}) },
    body:data===undefined?undefined:multipart?data:JSON.stringify(data) });
  if (!response.ok) {
    const text=(await response.json().catch(()=>({}))).error;
    if (response.status===401 && path.startsWith('/admin/')) window.dispatchEvent(new Event('ug:session-ended'));
    throw new ApiError(response.status,text || `Request failed (${response.status}).`);
  }
  return response.status===204?undefined as T:response.json();
}
export const upload=async <T,>(path:string,file:File)=>{const form=new FormData();form.append('file',file);return api<T>(path,'POST',form);};
export function download(name:string,text:string,type='text/plain') { const url=URL.createObjectURL(new Blob([text],{type}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000); }
export const bytes=(n:number)=>n<1024?`${n} B`:n<1048576?`${(n/1024).toFixed(1)} KB`:`${(n/1048576).toFixed(1)} MB`;
export const refresh=()=>queries.invalidateQueries({ predicate:q=>q.queryKey[0]==='admin' });
export interface List<T>{items:T[];total:number}
