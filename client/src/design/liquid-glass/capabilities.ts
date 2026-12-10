import type { Quality } from '../../../../shared/glass';
// Scene-composited refraction relies on a CSS SVG filter with a displacement
// map. It is enabled on Chromium, where that path is covered by the browser
// pixel test; other engines deliberately use the balanced fallback.
let tested: Promise<boolean> | undefined;
export function opticalSupport() {
  return tested ??= (async () => {
    if (!globalThis.ResizeObserver || !/Chrom(?:e|ium)\/\d+/.test(navigator.userAgent) || !globalThis.CSS?.supports('filter','url(#test)')) return false;
    try {
      const c = document.createElement('canvas'); c.width=16; c.height=4;
      const ctx = c.getContext('2d',{ willReadFrequently:true }); if (!ctx) return false;
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="4"><filter id="d" x="-50%" width="200%" color-interpolation-filters="sRGB"><feFlood flood-color="rgb(255,128,0)" result="field"/><feDisplacementMap in="SourceGraphic" in2="field" scale="8" xChannelSelector="R" yChannelSelector="G"/></filter><g filter="url(#d)"><path d="M0 0h8v4H0z" fill="red"/><path d="M8 0h8v4H8z" fill="blue"/></g></svg>`;
      const image = new Image(); image.src=`data:image/svg+xml,${encodeURIComponent(svg)}`; await image.decode(); ctx.drawImage(image,0,0);
      const p=ctx.getImageData(5,2,1,1).data; return p[2]>210 && p[0]<45;
    } catch { return false; }
  })();
}
export function renderMode(q: Quality,supported: boolean) {
  if (q === 'Disabled') return 'solid';
  const nav = navigator as Navigator & { deviceMemory?:number; connection?:{ saveData:boolean } };
  if (q === 'Lightweight' || (q === 'Automatic' && (nav.connection?.saveData || (nav.deviceMemory ?? 8)<4 || navigator.hardwareConcurrency<=2))) return 'lightweight';
  return supported && q !== 'Balanced' ? 'optical' : 'balanced';
}
