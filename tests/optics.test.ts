import { describe,expect,it } from 'vitest';
import { bounded,encode,perimeter,refraction,specular,surface } from '../client/src/design/liquid-glass/optics';
import { presets,profiles } from '../shared/glass';
import { scopeCss } from '../shared/custom-css';
import { appearanceSchema,defaults,references } from '../shared/schema';
const c=presets['Crystal Clear'];
describe('glass optics',()=>{
  it.each(profiles)('%s is finite through both boundaries',profile=>{for(let i=0;i<=100;i++){expect(Number.isFinite(surface(i/100,profile))).toBe(true);expect(Number.isFinite(refraction(i/100,{...c,profile}))).toBe(true);}});
  it('has a flat neutral interior, inward convex sampling and an inverted concave profile',()=>{expect(refraction(.01,c)).toBeGreaterThan(0);expect(refraction(.01,{...c,profile:'concave'})).toBeLessThan(0);expect(refraction(1,c)).toBeCloseTo(0,2);expect(surface(.5,'convex-squircle')).toBeGreaterThan(surface(.5,'convex-circle'));expect(refraction(.3,{...c,profile:'lip'})).toBeLessThan(0);});
  it('encodes signed pixel offsets according to the SVG scale formula',()=>{for(const px of [-12,-4,0,4,12])expect(Math.abs(24*(encode(px,24)/255-.5)-px)).toBeLessThan(.05);});
  it('produces accurate side, corner and capsule normals',()=>{expect(perimeter(99,20,100,40,20)).toMatchObject({nx:1,ny:0,depth:1});const n=perimeter(95,35,100,40,20);expect(Math.hypot(n.nx,n.ny)).toBeCloseTo(1);expect(n.nx).toBeCloseTo(n.ny);});
  it('moves the specular peak with the light',()=>{expect(specular(1,1,0,{...c,lightDirection:0})).toBeGreaterThan(specular(1,-1,0,{...c,lightDirection:0}));});
  it('clamps non-finite and excessive runtime parameters',()=>{expect(bounded({...c,blur:Infinity,thickness:10000})).toMatchObject({blur:c.blur,thickness:40});});
});
describe('public styling and content validation',()=>{
  it('scopes public CSS and rejects outside selectors and external resources',()=>{expect(scopeCss('.tagline {color:#abc;}')).toBe('.public-presentation .tagline{color:#abc}');for(const rule of ['body{color:red}','.tagline{background:url(example)}','@import "other.css";'])expect(()=>scopeCss(rule)).toThrow();});
  it('validates assignments and extracts deduplicated media references',()=>{expect(appearanceSchema.safeParse({...defaults.appearance,assign:{...defaults.appearance.assign,global:'Missing'}}).success).toBe(false);const id=crypto.randomUUID();expect(references(`![Photo](media:${id})\n::pdf[${id}]`)).toEqual([id]);});
});
