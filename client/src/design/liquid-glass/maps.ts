import type { GlassConfig } from '../../../../shared/glass';
import { clamp, encode, perimeter, refraction, specular } from './optics';
export interface Maps { displacement:string; highlight:string; scale:number; width:number; height:number }
const cache = new Map<string,Maps>();
export function glassMaps(width: number,height: number,c: GlassConfig) {
  const key = JSON.stringify([width,height,c.profile,c.refractiveIndex,c.refractionStrength,c.bezelWidth,c.edgeCurvature,c.thickness,
    c.borderRadius,c.highlightWidth,c.highlightIntensity,c.highlightOpacity,c.lightDirection,c.rimSoftness,c.secondaryHighlight]);
  const cached = cache.get(key);
  if (cached) { cache.delete(key); cache.set(key,cached); return cached; }
  const resolution = Math.min(1,768/Math.max(width,height),Math.sqrt(110000/(width*height)));
  const w = Math.max(1,Math.round(width*resolution)), h = Math.max(1,Math.round(height*resolution));
  const make = () => { const canvas = document.createElement('canvas'); canvas.width=w; canvas.height=h; return canvas; };
  const d = make(), l = make(), dc = d.getContext('2d'), lc = l.getContext('2d');
  if (!dc || !lc) throw new Error('Canvas unavailable.');
  const field = dc.createImageData(w,h), rim = lc.createImageData(w,h);
  const samples = Array.from({ length:257 },(_,i) => refraction(i/256,c)), scale = 2*Math.max(.001,...samples.map(Math.abs));
  for (let y=0;y<h;y++) for (let x=0;x<w;x++) {
    const i = (y*w+x)*4, p = perimeter((x+.5)*width/w,(y+.5)*height/h,width,height,c.borderRadius);
    const sample = p.depth >= 0 && p.depth < c.bezelWidth ? samples[Math.round(clamp(p.depth/c.bezelWidth,0,1)*256)] : 0;
    field.data[i]=encode(-p.nx*sample,scale); field.data[i+1]=encode(-p.ny*sample,scale); field.data[i+2]=128; field.data[i+3]=255;
    rim.data[i]=237; rim.data[i+1]=255; rim.data[i+2]=249;
    rim.data[i+3]=p.depth < 0 || p.depth > 3*c.highlightWidth ? 0 : Math.round(255*specular(p.depth,p.nx,p.ny,c));
  }
  dc.putImageData(field,0,0); lc.putImageData(rim,0,0);
  // The map is rasterised at a capped resolution but must be displayed at the
  // surface's CSS size so the lens covers the whole panel in user space.
  const result = { displacement:d.toDataURL(),highlight:l.toDataURL(),width,height,scale };
  cache.set(key,result); if (cache.size>24) cache.delete(cache.keys().next().value!); return result;
}
