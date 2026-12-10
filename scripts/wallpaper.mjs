// Render the original Viridian Field flowing filament study once, at asset build time.
import sharp from 'sharp';
const w=1920,h=1200;
const svg=[`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><defs>
<radialGradient id="sky"><stop stop-color="#21483f"/><stop offset=".53" stop-color="#112b2a"/><stop offset="1" stop-color="#080f15"/></radialGradient>
<linearGradient id="front" x1="0" y1="0" x2="1" y2=".45" gradientUnits="objectBoundingBox"><stop stop-color="#336c61"/><stop offset=".22" stop-color="#214d45"/><stop offset=".52" stop-color="#0b1c23"/><stop offset=".82" stop-color="#142b2d"/><stop offset="1" stop-color="#25544b"/></linearGradient>
<linearGradient id="back"><stop stop-color="#112c30"/><stop offset=".42" stop-color="#142c2c"/><stop offset=".72" stop-color="#295a4f"/><stop offset="1" stop-color="#548273"/></linearGradient>
<linearGradient id="silk"><stop stop-color="#83b8a7"/><stop offset=".25" stop-color="#417b72"/><stop offset=".46" stop-color="#285352"/><stop offset=".72" stop-color="#83b6a0"/><stop offset="1" stop-color="#b4d3ad"/></linearGradient>
<linearGradient id="line"><stop stop-color="#75c7ad"/><stop offset=".28" stop-color="#468d80"/><stop offset=".53" stop-color="#265052"/><stop offset=".76" stop-color="#60ae97"/><stop offset="1" stop-color="#a2d7b4"/></linearGradient>
<radialGradient id="v" cx=".50" cy=".42" r=".74"><stop offset=".32" stop-color="#060b10" stop-opacity="0"/><stop offset="1" stop-color="#050b12" stop-opacity=".78"/></radialGradient></defs>
<rect width="1920" height="1200" fill="url(#sky)"/>`];
function ribbon(y,fill,layers,phase) {
  const curve=(t)=>{const a=[];for(let i=0;i<=190;i++){const x=-.08+1.16*i/190;a.push(`${(x*w).toFixed(1)} ${(y(x,t)*h).toFixed(1)}`);}return 'M'+a.join(' L');};
  svg.push(`<path d="${curve(0)} L2100 1350H-200Z" fill="url(#${fill})"/>`);
  // Shading follows each bent filament instead of a flat screen-space gradient.
  for(let j=0;j<150;j++){
    const t=j/150,light=.42*Math.exp(-((t-.13)**2)/.009)+.25*Math.exp(-t*32)+.22*Math.exp(-((t-.84)**2)/.015);
    const folded=(x)=>t*(1+.33*Math.sin(6*x+phase))+.065*Math.sin(7*x+phase)*Math.sin(Math.PI*t);
    const pts=[];
    for(let i=0;i<=110;i++){const x=-.08+1.16*i/110;pts.push(`${(x*w).toFixed(1)},${(y(x,folded(x))*h).toFixed(1)}`);}
    for(let i=110;i>=0;i--){const x=-.08+1.16*i/110;pts.push(`${(x*w).toFixed(1)},${(y(x,folded(x)+.008)*h+.8).toFixed(1)}`);}
    svg.push(`<polygon points="${pts.join(' ')}" fill="url(#silk)" opacity="${light.toFixed(3)}"/>`);
  }
  for(let j=0;j<=layers;j++){
    const t=j/layers;
    const opacity=(.1+.55*Math.exp(-t*4))*(.58+.42*Math.cos(j*.44+phase)**2);
    svg.push(`<path d="${curve(t)}" fill="none" stroke="url(#line)" stroke-width="${j===0?2.2:1.05}" opacity="${opacity.toFixed(3)}"/>`);
  }
}
ribbon((x,t)=>.39+.16*Math.sin(x*6.6-.35)-.12*Math.exp(-((x-.88)**2)/.017)+t*(.40+.15*Math.cos(5*x+3*t))+.024*Math.sin(11*x+5*t),'back',132,.8);
ribbon((x,t)=>.55-.20*Math.cos(6.3*x+.45)+.075*Math.sin(10*x)+t*(.48+.12*Math.sin(6*x-3*t))+.11*Math.sin(6*x+3*t)*t,'front',152,0);
svg.push('<rect width="1920" height="1200" fill="url(#v)"/></svg>');
await sharp(Buffer.from(svg.join(''))).webp({quality:90}).toFile('client/public/viridian-field.webp');
