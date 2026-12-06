'use client';
import { useEffect, useRef, useState } from 'react';
import { languageCodes, languages, type Language } from '@/lib/languages';
// Representative language locations, rather than exclusive language boundaries.
const locations: Record<Language, [number, number]> = {
  zh: [23.13, 113.26], en: [51.51, -0.13], de: [52.52, 13.4],
  fr: [48.86, 2.35], es: [40.42, -3.7], it: [41.9, 12.5],
  da: [55.68, 12.57], pt: [38.72, -9.14], ja: [35.68, 139.69], ko: [37.57, 126.98],
};
// Low-detail continental silhouettes keep the vector-like globe lightweight.
const land = [
  [[-168,70],[-145,69],[-130,55],[-124,48],[-124,39],[-115,30],[-105,23],[-98,17],[-89,15],[-83,9],[-78,9],[-82,22],[-80,26],[-81,31],[-75,36],[-66,44],[-58,48],[-62,58],[-80,63],[-95,73],[-130,72],[-168,70]],
  [[-81,12],[-70,11],[-61,7],[-50,1],[-35,-6],[-40,-20],[-50,-29],[-57,-40],[-68,-55],[-74,-47],[-73,-30],[-80,-6],[-81,12]],
  [[-53,60],[-42,62],[-22,75],[-30,83],[-48,83],[-62,76],[-53,60]],
  [[-17,36],[-5,36],[11,37],[26,32],[34,31],[43,12],[51,11],[42,-2],[40,-15],[31,-29],[19,-35],[12,-24],[10,-7],[0,5],[-16,13],[-17,36]],
  [[-10,36],[-9,43],[-1,49],[7,54],[6,59],[20,71],[32,70],[28,58],[42,50],[53,56],[65,68],[100,77],[140,72],[180,65],[165,55],[148,47],[138,35],[121,23],[110,19],[103,2],[98,8],[99,22],[89,22],[80,7],[73,20],[66,25],[56,25],[51,13],[43,13],[35,31],[28,40],[22,37],[15,38],[12,45],[4,43],[-10,36]],
  [[112,-22],[114,-34],[130,-32],[138,-38],[150,-37],[153,-27],[143,-11],[130,-12],[120,-17],[112,-22]],
  [[130,31],[135,34],[141,41],[145,44],[141,35],[130,31]],
  [[-8,50],[-5,58],[0,59],[1,52],[-8,50]],
  [[47,-13],[50,-17],[47,-26],[44,-23],[47,-13]],
];
export function SpinningGlobe({ locale }: { locale: Language }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const active = useRef<Language | null>(null);
  const rotation = useRef(-110 * Math.PI / 180);
  const [paused, setPaused] = useState(false);
  const zh = locale === 'zh';
  useEffect(() => {
    const element = canvas.current;
    const ctx = element?.getContext('2d');
    if (!element || !ctx) return;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let frame = 0;
    let last = 0;
    const size = 240;
    const radius = 99;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    element.width = size * dpr;
    element.height = size * dpr;
    ctx.scale(dpr, dpr);
    const project = (lon: number, lat: number) => {
      const a = lon * Math.PI / 180 + rotation.current;
      const b = lat * Math.PI / 180;
      const x = Math.cos(b) * Math.sin(a);
      const y = Math.sin(b);
      const z = Math.cos(b) * Math.cos(a);
      const tilt = .18;
      return [120 + radius * x, 120 - radius * (y * Math.cos(tilt) - z * Math.sin(tilt)), y * Math.sin(tilt) + z * Math.cos(tilt)];
    };
    const stroke = (points: number[][], color: string, width: number) => {
      ctx.beginPath();
      let visible = false;
      for (let i = 0; i < points.length; i++) {
        const [x, y, z] = project(points[i][0], points[i][1]);
        if (z < 0) { visible = false; continue; }
        if (!visible) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        visible = true;
      }
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.stroke();
    };
    const draw = (now: number) => {
      const elapsed = last ? Math.min(now - last, 80) : 0;
      last = now;
      if (!paused && !motion.matches && !document.hidden && !active.current) rotation.current += elapsed * .00013;
      const dark = document.documentElement.dataset.colorMode === 'dark';
      ctx.clearRect(0, 0, size, size);
      const glow = ctx.createRadialGradient(92, 77, 5, 120, 120, radius);
      glow.addColorStop(0, dark ? '#16263b' : '#f5f9ff');
      glow.addColorStop(1, dark ? '#070e1b' : '#e6effc');
      ctx.beginPath(); ctx.arc(120,120,radius,0,Math.PI*2); ctx.fillStyle=glow; ctx.fill();
      for (let lat = -60; lat <= 60; lat += 30) stroke(Array.from({length:121},(_,i)=>[-180+i*3,lat]), dark ? '#29415b' : '#c9d9ed', .55);
      for (let lon = -180; lon < 180; lon += 30) stroke(Array.from({length:61},(_,i)=>[lon,-90+i*3]), dark ? '#29415b' : '#c9d9ed', .55);
      for (const outline of land) {
        const points: number[][] = [];
        for (let i=1;i<outline.length;i++) {
          const a=outline[i-1],b=outline[i];
          const steps=Math.ceil(Math.max(Math.abs(b[0]-a[0]),Math.abs(b[1]-a[1]))/2);
          for(let j=0;j<=steps;j++) points.push([a[0]+(b[0]-a[0])*j/steps,a[1]+(b[1]-a[1])*j/steps]);
        }
        stroke(points,dark ? '#708daa' : '#7e9bb8',.85);
      }
      for (const code of languageCodes) {
        const [lat,lon]=locations[code]; const [x,y,z]=project(lon,lat);
        if(z<=0) continue;
        const selected=active.current===code;
        ctx.globalAlpha=active.current && !selected ? .3 : Math.min(1,z*3);
        ctx.beginPath();ctx.arc(x,y,selected ? 8 : 5,0,Math.PI*2);ctx.fillStyle=dark ? '#83b8ff30' : '#0066dd18';ctx.fill();
        ctx.beginPath();ctx.arc(x,y,selected ? 3.4 : 2.1,0,Math.PI*2);ctx.fillStyle=dark ? '#89bdff' : '#1469d8';ctx.fill();
        ctx.globalAlpha=1;
      }
      ctx.beginPath();ctx.arc(120,120,radius,0,Math.PI*2);ctx.strokeStyle=dark ? '#35506f' : '#bdcfe4';ctx.lineWidth=.8;ctx.stroke();
      frame=requestAnimationFrame(draw);
    };
    frame=requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [paused]);
  return <figure className="global-globe">
    <canvas ref={canvas} role="img" aria-label={zh ? '旋转地球，标记十种支持语言的代表地点' : 'Rotating globe with representative locations for ten supported languages'} />
    <figcaption>
      <div className="globe-caption"><span>{zh ? '10 种语言，连接世界' : '10 languages. A world of connections.'}</span><button type="button" onClick={() => setPaused(value => !value)} aria-pressed={paused} aria-label={paused ? (zh ? '继续旋转' : 'Resume globe rotation') : (zh ? '暂停旋转' : 'Pause globe rotation')}>{paused ? '▶' : 'Ⅱ'}</button></div>
      <div className="globe-languages">{languageCodes.map(code => <span key={code} lang={languages[code].html} onMouseEnter={() => { active.current=code; }} onMouseLeave={() => { active.current=null; }}>{languages[code].native}</span>)}</div>
    </figcaption>
    <style jsx>{`
      .global-globe { width: min(100%, 330px); margin: -24px 0 26px; }
      canvas { display: block; width: 220px; height: 220px; margin-left: -10px; }
      figcaption { margin-top: 0; }
      .globe-caption { display: flex; align-items: center; gap: 12px; font-size: .6875rem; font-weight: 550; color: var(--muted); letter-spacing: .015em; }
      .globe-caption button { border: 1px solid var(--line); border-radius: 50%; width: 24px; height: 24px; background: transparent; color: var(--muted); font: inherit; cursor: pointer; }
      .globe-languages { display: flex; flex-wrap: wrap; gap: 5px 11px; margin-top: 10px; max-width: 330px; }
      .globe-languages span { font-size: .625rem; color: var(--muted); line-height: 1.7; cursor: default; }
      .globe-languages span:hover { color: var(--link); }
      @media(max-width:760px) { .global-globe { margin-top: -12px; } canvas { width: 200px; height: 200px; } }
      @media(prefers-reduced-motion:reduce) { .globe-caption button { display: none; } }
    `}</style>
  </figure>;
}
