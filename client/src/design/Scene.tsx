import type { Appearance } from '../../../shared/schema';
import { assetUrl } from '../../../shared/schema';
export function Background({a}:{a:Appearance}) {
  const image=a.background==='Aurora'?'url("/viridian-field.webp")':a.background==='Image'&&a.wallpaper?`url("${assetUrl(a.wallpaper).replaceAll('"','%22')}")`:a.background==='Gradient'?`linear-gradient(135deg,${a.backgroundColor},${a.gradientEnd})`:'none';
  return <div className={`scene ${a.animated?'animated':''}`} aria-hidden="true" style={{backgroundColor:a.backgroundColor}}>
    <div className="scene-art" style={{backgroundImage:image,backgroundSize:a.sizing,backgroundPosition:a.position,opacity:a.opacity}}/>
    <div className="scene-overlay" style={{opacity:a.overlay}}/><div className="scene-grain"/>
  </div>;
}
