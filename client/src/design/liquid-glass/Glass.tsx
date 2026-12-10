import { createContext, useContext, useEffect, useId, useMemo, useRef, useState, type CSSProperties, type HTMLAttributes, type ReactNode } from 'react';
import { defaults, type Appearance, type assignments } from '../../../../shared/schema';
import { presets, type GlassConfig, type Quality } from '../../../../shared/glass';
import { bounded } from './optics';
import { glassMaps, type Maps } from './maps';
import { opticalSupport,renderMode } from './capabilities';
import { Background } from '../Scene';
type Slot = typeof assignments[number];
const GlassContext = createContext({ appearance:defaults.appearance,mode:'balanced' });
export function GlassProvider({ appearance,quality,children }: { appearance:Appearance; quality?:Quality; children:ReactNode }) {
  const [supported,setSupported]=useState(false);
  useEffect(() => { void opticalSupport().then(setSupported); },[]);
  return <GlassContext.Provider value={{ appearance,mode:renderMode(quality ?? appearance.quality,supported) }}>{children}</GlassContext.Provider>;
}
// Chromium applies colour and blur primitives in backdrop-filter but ignores
// geometric ones such as feDisplacementMap. Refraction is therefore applied to
// a scene-aligned copy with a regular CSS filter, then clipped to the surface.
function SceneFilter({ name,m,blur }: { name:string; m:Maps; blur:number }) {
  const pad = Math.ceil(m.scale/2+blur*3+2);
  return <svg width="0" height="0" className="filter-defs" aria-hidden="true"><defs>
    <filter id={name} filterUnits="userSpaceOnUse" primitiveUnits="userSpaceOnUse" x={-pad} y={-pad} width={m.width+2*pad} height={m.height+2*pad} colorInterpolationFilters="sRGB">
      <feGaussianBlur in="SourceGraphic" stdDeviation={blur} result="base"/>
      <feImage href={m.displacement} x="0" y="0" width={m.width} height={m.height} preserveAspectRatio="none" result="field"/>
      <feDisplacementMap in="base" in2="field" scale={m.scale} xChannelSelector="R" yChannelSelector="G" result="refracted"/>
      <feImage href={m.highlight} x="0" y="0" width={m.width} height={m.height} preserveAspectRatio="none" result="rim"/>
      <feBlend in="rim" in2="refracted" mode="screen"/>
    </filter></defs></svg>;
}
interface Box { left:number; top:number; width:number; height:number; scrollX:number; scrollY:number; vw:number; vh:number }
interface Props extends HTMLAttributes<HTMLDivElement> { slotName?:Slot; config?:GlassConfig; radius?:number; optical?:boolean; refractScene?:boolean }
export function GlassSurface({ slotName='card',config,radius,optical=true,refractScene=false,className='',children,style,...rest }:Props) {
  const { appearance,mode }=useContext(GlassContext);
  const name=appearance.assign[slotName]==='Inherit'?appearance.assign.global:appearance.assign[slotName];
  const raw=config ?? appearance.customPresets[name] ?? presets[name] ?? presets['Crystal Clear'];
  const c=useMemo(() => bounded({ ...raw,borderRadius:radius ?? raw.borderRadius }),[raw,radius]);
  const ref=useRef<HTMLDivElement>(null), filterId=`ug-${useId().replace(/[^a-zA-Z0-9_-]/g,'')}`;
  const [maps,setMaps]=useState<Maps|null>(null),[box,setBox]=useState<Box|null>(null);
  const full=optical && refractScene && mode==='optical' && c.refractionStrength>0 && c.transparency>0;
  useEffect(() => {
    const element=ref.current; if (!element || !full) return;
    let timer:ReturnType<typeof setTimeout>;
    const bounds=():Omit<Box,'vw'|'vh'|'scrollX'|'scrollY'> => { const r=element.getBoundingClientRect(); return {left:r.left,top:r.top,width:r.width,height:r.height}; };
    const same=(prev:Box|null,next:Box) => prev && Math.abs(prev.left-next.left)<.5 && Math.abs(prev.top-next.top)<.5 && Math.abs(prev.width-next.width)<.5 && Math.abs(prev.height-next.height)<.5 && prev.scrollX===next.scrollX && prev.scrollY===next.scrollY && prev.vw===next.vw && prev.vh===next.vh;
    const update=(next:Box) => setBox(prev=>same(prev,next)?prev:next);
    const measure=() => {
      const b=bounds(),next={...b,scrollX:window.scrollX,scrollY:window.scrollY,vw:window.innerWidth,vh:window.innerHeight};update(next);
      if (b.width && b.height) { try { setMaps(glassMaps(b.width,b.height,c)); } catch { setMaps(null); } }
    };
    const scroll=() => update({...bounds(),scrollX:window.scrollX,scrollY:window.scrollY,vw:window.innerWidth,vh:window.innerHeight});
    const schedule=() => { clearTimeout(timer); timer=setTimeout(measure,90); };
    const ob=new ResizeObserver(schedule); ob.observe(element);
    window.addEventListener('resize',schedule); window.addEventListener('scroll',scroll,{passive:true});
    measure();
    return () => { ob.disconnect(); clearTimeout(timer); window.removeEventListener('resize',schedule); window.removeEventListener('scroll',scroll); };
  },[full,c]);
  const useMap=full && !!maps && !!box;
  const vars={ '--radius':`${c.borderRadius}px`,'--glass-color':c.tint,'--glass-alpha':1-c.transparency,
    '--glass-blur':`${mode==='lightweight'||mode==='solid'?0:c.blur+3}px`,'--rim-alpha':c.borderOpacity,
    '--glass-shadow':c.shadowIntensity,'--highlight-angle':`${c.lightDirection+90}deg`,'--highlight-alpha':c.highlightOpacity,
    '--saturation':c.saturation,'--motion-time':`${c.animationIntensity*.3}s`,...style } as CSSProperties;
  return <div {...rest} className={`glass ${className}`} ref={ref} style={vars} data-glass={useMap?'optical':mode==='optical'?'balanced':mode}>
    {useMap && <>
      <SceneFilter name={filterId} m={maps} blur={c.blur}/>
      <div className="glass-refraction" aria-hidden="true" style={{position:'fixed',left:box.left,top:box.top,width:box.width,height:box.height,overflow:'hidden',borderRadius:c.borderRadius,pointerEvents:'none'}}>
        <div style={{position:'absolute',inset:0,filter:`url("#${filterId}")`}}>
          <div style={{position:'absolute',left:-box.left-box.scrollX,top:-box.top-box.scrollY,width:box.vw,height:box.vh}}>
            <Background a={appearance}/>
          </div>
        </div>
      </div>
    </>}
    <div className="glass-optics" aria-hidden="true" style={useMap?{backdropFilter:'none',WebkitBackdropFilter:'none'}:undefined}/>
    <div className="glass-content">{children}</div>
  </div>;
}
