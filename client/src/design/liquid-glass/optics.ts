import { glassRanges, presets, type GlassConfig } from '../../../../shared/glass';
export const clamp = (n: number, a: number, b: number) => Math.max(a,Math.min(b,n));
export function bounded(input: GlassConfig): GlassConfig {
  const c = { ...input };
  for (const [k,range] of Object.entries(glassRanges)) {
    const key = k as keyof typeof glassRanges;
    c[key] = clamp(Number.isFinite(c[key]) ? c[key] : presets['Crystal Clear'][key],range[0],range[1]);
  } return c;
}
export function surface(t: number, profile: GlassConfig['profile']) {
  const x = clamp(t,0,1);
  const circle = Math.sqrt(Math.max(0,1-(1-x)**2));
  if (profile === 'convex-circle') return circle;
  if (profile === 'concave') return -circle;
  const squircle = Math.max(0,1-(1-x)**4)**.25;
  return profile === 'lip' ? squircle - .56*Math.sin(Math.PI*x)**2 : squircle;
}
export function refraction(t: number, c: GlassConfig) {
  const e = .001, a = clamp(t-e,0,1), b = clamp(t+e,0,1);
  const height = (x: number) => surface(x**c.edgeCurvature,c.profile);
  const slope = (height(b)-height(a)) / Math.max(.0001,b-a) * c.thickness/c.bezelWidth;
  const incident = Math.atan(slope), transmitted = Math.asin(clamp(Math.sin(incident)/c.refractiveIndex,-1,1));
  return clamp(Math.tan(incident-transmitted)*(c.thickness*(.55+.45*Math.abs(height(t))))*c.refractionStrength,-48,48);
}
export function perimeter(x: number,y: number,w: number,h: number,radius: number) {
  const r = Math.min(radius,w/2,h/2), dx = x-w/2, dy = y-h/2;
  const qx = Math.abs(dx)-(w/2-r), qy = Math.abs(dy)-(h/2-r);
  const ox = Math.max(qx,0), oy = Math.max(qy,0), length = Math.hypot(ox,oy);
  return { depth:r-length-Math.min(Math.max(qx,qy),0),
    nx: Math.sign(dx)*(length ? ox/length : +(qx >= qy)), ny: Math.sign(dy)*(length ? oy/length : +(qy > qx)) };
}
export function specular(depth: number,nx: number,ny: number,c: GlassConfig) {
  const angle = c.lightDirection*Math.PI/180, facing = nx*Math.cos(angle)+ny*Math.sin(angle);
  const rim = Math.exp(-((depth-.65)**2)/(c.highlightWidth**2*c.rimSoftness));
  return clamp(rim*(Math.max(0,facing)**2+(c.secondaryHighlight ? .36*Math.max(0,-facing)**4 : 0))*c.highlightIntensity*c.highlightOpacity,0,1);
}
export const encode = (pixels: number,scale: number) => Math.round(255*clamp(.5+pixels/Math.max(.001,scale),0,1));
