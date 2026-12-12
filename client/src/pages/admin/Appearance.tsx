import { useEffect,useRef,useState,type CSSProperties } from 'react';
import { Copy,Download,FileText,LayoutDashboard,Monitor,Plus,RotateCcw,Save,Smartphone,Trash2,Upload } from 'lucide-react';
import { assignments,assetUrl,defaults,settingsSchema,type Appearance as Look,type Settings } from '../../../../shared/schema';
import { glassRanges,glassSchema,presets,profiles,qualities,type GlassConfig } from '../../../../shared/glass';
import { scopeCss } from '../../../../shared/custom-css';
import { api,download } from '../../services/api';
import { Background,useSite } from '../../app/Site';
import { Button,Confirm,Field,GlassButton,Mark,Modal,SearchBox,Select,Slider,Switch,Tabs } from '../../design/components/UI';
import { GlassProvider,GlassSurface } from '../../design/liquid-glass/Glass';
import { GateCells } from '../public/Portal';
import { Heading,Load,useAction } from './common';
import { BrandField,human,savedConfig,useConfig,type ConfigDoc } from './Settings';
const samples=['Homepage','Code input','Buttons','Administrator sidebar','Dashboard cards','Search field','Toggle switch','Slider','Dialog','Document viewer','Audio player'];
const scenes=['Abstract wallpaper','Checkerboard','Color gradient','Uploaded image','Bright background','Dark background','High-contrast pattern'];
function SampleAudio(){const [url,setUrl]=useState('');useEffect(()=>{
  const n=16000,b=new ArrayBuffer(44+2*n),v=new DataView(b),word=(s:string,o:number)=>[...s].forEach((c,i)=>v.setUint8(o+i,c.charCodeAt(0)));
  word('RIFF',0);v.setUint32(4,36+2*n,true);word('WAVEfmt ',8);v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,16000,true);v.setUint32(28,32000,true);v.setUint16(32,2,true);v.setUint16(34,16,true);word('data',36);v.setUint32(40,2*n,true);
  for(let i=0;i<n;i++)v.setInt16(44+i*2,Math.sin(i*2*Math.PI*330/16000)*1400*Math.sin(Math.PI*i/n)**2,true);
  const u=URL.createObjectURL(new Blob([b],{type:'audio/wav'}));setUrl(u);return()=>URL.revokeObjectURL(u);
},[]);return <audio controls src={url} aria-label="Audio player test tone"/>;}
function Playground({cfg,glass}:{cfg:Settings;glass:GlassConfig}){
  const [scene,setScene]=useState(scenes[0]),[sample,setSample]=useState(samples[0]),[mobile,setMobile]=useState(false),[value,write]=useState(''),[toggle,setToggle]=useState(true),[slide,setSlide]=useState(55),[dialog,setDialog]=useState(false),[pressed,press]=useState(0);
  const a=cfg.appearance;
  return <section className="studio-preview panel"><div className="row between"><div className="kicker">LIVE MATERIAL PREVIEW</div><button className="icon-btn" aria-label="Toggle mobile preview" onClick={()=>setMobile(!mobile)}>{mobile?<Smartphone size={15}/>:<Monitor size={15}/>}</button></div>
    <div className="two-col"><Select label="Component" value={sample} options={samples} onChange={setSample}/><Select label="Test scene" value={scene} options={scenes} onChange={setScene}/></div>
    <GlassProvider appearance={a}><div className={`playground ${mobile?'mobile-preview':''}`} data-scene={scene} data-preview-theme={a.theme} style={{fontSize:a.fontSize,'--logo-size':`${a.logoSize}px`} as CSSProperties}>
      {scene==='Abstract wallpaper'&&<Background a={a}/>} {scene==='Uploaded image'&&(a.wallpaper?<div className="scene" style={{background:`center/cover url("${assetUrl(a.wallpaper)}")`}}/>:<small className="scene-warning">Choose a wallpaper in Background settings.</small>)}
      <GlassSurface config={glass} className="sample-panel"><div className="sample-eyebrow"><span className="online-dot"/> MATERIAL SAMPLE</div>
        {sample==='Homepage'?<><div className="emblem">{cfg.logo?<img src={assetUrl(cfg.logo)} alt=""/>:<Mark size={37}/>}</div><h2>{cfg.name}</h2><p>{cfg.tagline}</p><GateCells value={value} onChange={write}/><GlassButton onClick={()=>press(x=>x+1)}>{pressed?'Preview interaction received':cfg.unlockLabel}</GlassButton></>:
          sample==='Code input'?<GateCells value={value} onChange={write}/>:sample==='Buttons'?<GlassButton onClick={()=>press(x=>x+1)}>Press sample · {pressed}</GlassButton>:
          sample==='Search field'?<SearchBox value={value} onChange={write} placeholder="Search preview…"/>:sample==='Toggle switch'?<Switch label="Sample switch" value={toggle} onChange={setToggle}/>:
          sample==='Slider'?<Slider label="Sample level" min={0} max={100} value={slide} onChange={setSlide}/>:sample==='Dialog'?<Button onClick={()=>setDialog(true)}>Open sample dialog</Button>:
          sample==='Audio player'?<SampleAudio/>:sample==='Administrator sidebar'?<><h3>Publishing studio</h3><div className="nav-link active"><LayoutDashboard size={16}/> Overview</div><div className="nav-link"><FileText size={16}/> Pages</div></>:
          sample==='Dashboard cards'?<><FileText/><h3>Draft workspace</h3><p>Review and publish your next document.</p></>:<article className="reader-body"><h2>Field notes</h2><blockquote>Light bends at a curved boundary.</blockquote><p>A readable document surface with glass controls.</p></article>}
      </GlassSurface></div><Modal title="Sample dialog" open={dialog} onOpenChange={setDialog}><p>Directional highlights follow the curved modal rim.</p><Button onClick={()=>setDialog(false)}>Close preview</Button></Modal></GlassProvider>
    <small>Use Checkerboard to inspect edge displacement. Foreground text stays sharp.</small></section>;
}
function Studio({doc}:{doc:ConfigDoc}){
  const [cfg,setCfg]=useState(doc.value),[rev,setRev]=useState(doc.revision),[tab,setTab]=useState('Material'),[name,setName]=useState(doc.value.appearance.assign.global),[newName,setNew]=useState(''),[naming,setNaming]=useState<'duplicate'|'rename'|null>(null);
  const file=useRef<HTMLInputElement>(null),{notify}=useSite(),act=useAction(),a=cfg.appearance,available={...presets,...a.customPresets},g=available[name]??presets['Crystal Clear'];
  const update=<K extends keyof Look>(k:K,v:Look[K])=>setCfg(s=>({...s,appearance:{...s.appearance,[k]:v}}));
  const changeGlass=<K extends keyof GlassConfig>(key:K,v:GlassConfig[K])=>update('customPresets',{...a.customPresets,[name]:{...g,[key]:v}});
  function removePreset(target:string,replacement='Crystal Clear'){const customs={...a.customPresets};delete customs[target];const assign={...a.assign};for(const k of assignments)if(assign[k]===target)assign[k]=replacement;return {...a,assign,customPresets:customs};}
  return <><Heading kicker="DESIGN LAB" title="Appearance studio" description="Tune the optics, test a surface and apply it across the gateway."><Button primary disabled={act.busy} onClick={()=>act.run(async()=>{
    scopeCss(a.customCss);const checked=settingsSchema.parse(cfg);const r=await api<{revision:number}>('/admin/settings','PATCH',{value:checked,revision:rev});setRev(r.revision);await savedConfig();
  },'Appearance published.')}><Save size={15}/> Save appearance</Button></Heading>
    <div className="studio-layout"><div className="studio-controls panel"><Tabs options={['Material','Assign','Branding','Background','Layout']} value={tab} onChange={setTab}/>
      {tab==='Material'&&<><Select label="Material preset" value={name} options={Object.keys(available)} onChange={setName}/>
        <div className="row"><Button onClick={()=>{setNew(`${name} copy`.slice(0,40));setNaming('duplicate');}}><Copy size={13}/> Duplicate</Button>
          {!Object.hasOwn(presets,name)&&<><Button onClick={()=>{setNew(name);setNaming('rename');}}>Rename</Button><Confirm title="Delete preset?" trigger={<Trash2 size={14}/>} onConfirm={async()=>{setCfg({...cfg,appearance:removePreset(name)});setName('Crystal Clear');}}>Assignments fall back to Crystal Clear.</Confirm></>}
          <Button onClick={()=>download(`${name}.json`,JSON.stringify({name,glass:g},null,2),'application/json')} aria-label="Export preset"><Download size={14}/></Button><Button onClick={()=>file.current?.click()} aria-label="Import preset"><Upload size={14}/></Button></div>
        <Select label="Surface profile" options={profiles} value={g.profile} onChange={v=>changeGlass('profile',v as GlassConfig['profile'])}/>
        <Field label="Glass tint"><input type="color" value={g.tint} onChange={e=>changeGlass('tint',e.target.value)}/></Field>
        {Object.entries(glassRanges).map(([key,[min,max,step]])=><Slider key={key} label={human(key)} min={min} max={max} step={step} value={g[key as keyof typeof glassRanges]} onChange={v=>changeGlass(key as keyof typeof glassRanges,v)}/>)}
        <Switch label="Secondary rim highlight" value={g.secondaryHighlight} onChange={v=>changeGlass('secondaryHighlight',v)}/>
        <Button onClick={()=>{const custom={...a.customPresets};if(Object.hasOwn(presets,name))delete custom[name];else custom[name]={...presets['Crystal Clear']};update('customPresets',custom);}}>Reset this material</Button></>}
      {tab==='Assign'&&<><Select label="Rendering quality" value={a.quality} options={qualities} onChange={v=>update('quality',v as Look['quality'])}/>{assignments.map(slot=><Select key={slot} label={`${human(slot)} material`} value={a.assign[slot]} options={[...(slot==='global'?[]:['Inherit']),...Object.keys(available)]} onChange={v=>update('assign',{...a.assign,[slot]:v})}/>)}</>}
      {tab==='Branding'&&<>{(['name','tagline','welcome','footerText','copyright'] as const).map(k=><Field key={k} label={human(k)}><input value={cfg[k]} onChange={e=>setCfg({...cfg,[k]:e.target.value})}/></Field>)}{(['logo','favicon'] as const).map(k=><BrandField key={k} label={human(k)} value={cfg[k]} onChange={v=>setCfg({...cfg,[k]:v})}/>)}</>}
      {tab==='Background'&&<><Select label="Background type" value={a.background} options={['Aurora','Gradient','Solid','Image']} onChange={v=>update('background',v as Look['background'])}/>
        <BrandField label="Wallpaper" value={a.wallpaper} onChange={v=>update('wallpaper',v)}/>{(['backgroundColor','gradientEnd'] as const).map(k=><Field key={k} label={human(k)}><input type="color" value={a[k]} onChange={e=>update(k,e.target.value)}/></Field>)}
        <Select label="Image position" value={a.position} options={['center','top','bottom']} onChange={v=>update('position',v as Look['position'])}/><Select label="Image sizing" value={a.sizing} options={['cover','contain']} onChange={v=>update('sizing',v as Look['sizing'])}/>
        <Slider label="Dark overlay" min={0} max={.9} step={.01} value={a.overlay} onChange={v=>update('overlay',v)}/><Slider label="Image opacity" min={0} max={1} step={.01} value={a.opacity} onChange={v=>update('opacity',v)}/><Switch label="Subtle animation" value={a.animated} onChange={v=>update('animated',v)}/></>}
      {tab==='Layout'&&<>{([['theme',['dark','light','system']],['font',['System sans','Humanist','Serif','Monospace']],['alignment',['center','left','right']],['spacing',['Compact','Comfortable','Spacious']],['cells',['Rounded','Square','Underline']]] as const).map(([k,opts])=><Select key={k} label={human(k)} value={a[k]} options={opts} onChange={v=>update(k,v as Look[typeof k])}/>)}
        {([['fontSize',14,22,1],['headingScale',.8,1.4,.05],['lineHeight',1.3,2.2,.05],['letterSpacing',-.04,.12,.01],['readingWidth',500,1280,1],['panelWidth',340,680,1],['logoSize',40,96,1]] as const).map(([k,min,max,step])=><Slider key={k} label={human(k)} min={min} max={max} step={step} value={a[k]} onChange={v=>update(k,v)}/>)}
        <Switch label="Show header" value={a.header} onChange={v=>update('header',v)}/><Switch label="Show footer" value={a.footer} onChange={v=>update('footer',v)}/><Field label="Scoped public CSS" hint="Supported selectors and properties are listed in the README."><textarea value={a.customCss} onChange={e=>update('customCss',e.target.value)}/></Field></>}
      <div className="actions"><Button onClick={()=>{setCfg(doc.value);setRev(doc.revision);setName(doc.value.appearance.assign.global);notify('Unsaved appearance changes discarded.');}}>Cancel edits</Button><Confirm title="Reset appearance?" trigger={<RotateCcw size={14}/>} onConfirm={async()=>{setCfg({...cfg,appearance:structuredClone(defaults.appearance)});setName('Crystal Clear');}}>Load built-in appearance defaults for review. Save to publish.</Confirm></div>
    </div><Playground cfg={cfg} glass={g}/></div>
    <input hidden type="file" accept=".json" ref={file} onChange={async e=>{const f=e.target.files?.[0];e.target.value='';if(!f)return;try{if(f.size>10000)throw new Error();const imported=JSON.parse(await f.text());const g=glassSchema.parse(imported.glass);if(!/^[A-Za-z0-9][ A-Za-z0-9_-]{0,39}$/.test(imported.name)||Object.hasOwn(available,imported.name))throw new Error();update('customPresets',{...a.customPresets,[imported.name]:g});setName(imported.name);notify('Preset imported.');}catch{notify('Invalid preset or duplicate name.');}}}/>
    {naming&&<Modal title={naming==='rename'?'Rename preset':'Duplicate preset'} open onOpenChange={v=>!v&&setNaming(null)}><form onSubmit={e=>{e.preventDefault();const v=newName.trim();if(Object.hasOwn(available,v)||['constructor','prototype'].includes(v)){notify('Choose a unique name.');return;}const next=naming==='rename'?removePreset(name,v):a;setCfg({...cfg,appearance:{...next,customPresets:{...next.customPresets,[v]:{...g}}}});setName(v);setNaming(null);}}><Field label="Preset name"><input required pattern="[A-Za-z0-9][ A-Za-z0-9_\-]{0,39}" maxLength={40} value={newName} onChange={e=>setNew(e.target.value)}/></Field><Button primary><Plus size={14}/> Save preset</Button></form></Modal>}</>;
}
export default function Appearance(){const q=useConfig();return <Load pending={q.isPending} error={q.error} retry={q.refetch}>{q.data&&<Studio doc={q.data}/>}</Load>;}
