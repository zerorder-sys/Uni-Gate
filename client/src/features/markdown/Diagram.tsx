import { useEffect,useId,useState } from 'react';
import mermaidScript from 'mermaid/dist/mermaid.min.js?url';
import type mermaid from 'mermaid';
type Mermaid=typeof mermaid;
let library:Promise<Mermaid>|undefined;
function load(){return library??=new Promise<Mermaid>((resolve,reject)=>{
  const script=document.createElement('script');script.src=mermaidScript;script.onload=()=>{
    const m=(window as unknown as {mermaid:Mermaid}).mermaid;
    m.initialize({startOnLoad:false,securityLevel:'strict',maxTextSize:15000,maxEdges:250,theme:'neutral',suppressErrorRendering:true,flowchart:{htmlLabels:false}});
    resolve(m);
  };script.onerror=()=>{library=undefined;reject(new Error('Diagram library unavailable.'));};document.head.append(script);
});}
export default function Diagram({source}:{source:string}) {
  const key=useId().replace(/\W/g,''),[url,setUrl]=useState(''),[error,setError]=useState(false);
  useEffect(()=>{let cancelled=false,object='';
    void(async()=>{try{
      if(source.length>15000 || /%%\s*\{|^\s*---|^\s*click\s/im.test(source))throw new Error('Unsupported diagram directives.');
      const m=await load();if(cancelled)return;
      const {svg}=await m.render(`diagram-${key}-${crypto.randomUUID()}`,source);
      if(!cancelled){object=URL.createObjectURL(new Blob([svg],{type:'image/svg+xml'}));setUrl(object);setError(false);}
    }catch{if(!cancelled)setError(true);}})();
    return()=>{cancelled=true;if(object)URL.revokeObjectURL(object);};
  },[key,source]);
  return error?<pre><code>{source}</code></pre>:url?<img className="diagram-image" src={url} alt="Rendered Mermaid diagram"/>:<p>Rendering diagram…</p>;
}
