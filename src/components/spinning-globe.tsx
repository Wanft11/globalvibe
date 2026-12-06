'use client';
import { translate } from './common';
import { useEffect, useId, useRef, useState } from 'react';
import { languageCodes, languages, type Language } from '@/lib/languages';
import coastlines from '@/lib/globe-land.json';
// Natural Earth 1:110m land coastlines, public domain. Bundled locally.
// Source: naturalearthdata.com/about/terms-of-use/
const radians = Math.PI / 180;
const spherePoint = ([lon, lat]: number[]) => {
  const a = lon * radians, b = lat * radians;
  return [Math.cos(b) * Math.sin(a), Math.sin(b), Math.cos(b) * Math.cos(a)];
};
const land = coastlines.map(ring => ring.map(spherePoint));
const grid = [
  ...[-60, -30, 0, 30, 60].map(lat => Array.from({ length: 181 }, (_, i) => spherePoint([-180 + i * 2, lat]))),
  ...Array.from({ length: 12 }, (_, i) => Array.from({ length: 91 }, (_, j) => spherePoint([-180 + i * 30, -90 + j * 2]))),
];
export function SpinningGlobe({ locale }: { locale: Language }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const orientation = useRef({ longitude: -110 * radians, tilt: .18 });
  const gesture = useRef({ pointer: -1, x: 0, y: 0, vx: 0, vy: 0, last: 0, released: 0 });
  const [paused, setPaused] = useState(false);
  const helpId = useId();
  const t = translate(locale);
  useEffect(() => {
    const element = canvas.current;
    const ctx = element?.getContext('2d');
    if (!element || !ctx) return;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    element.width = element.height = 240 * dpr;
    ctx.scale(dpr, dpr);
    let frame = 0, last = 0;
    const draw = (now: number) => {
      const dt = last ? Math.min(now - last, 64) : 0;
      last = now;
      const g = gesture.current, o = orientation.current;
      if (g.pointer === -1 && !motion.matches && !document.hidden && !paused) {
        if (now - g.released < 1400) {
          o.longitude += g.vx * dt;
          o.tilt = Math.max(-1.3, Math.min(1.3, o.tilt + g.vy * dt));
          g.vx *= Math.exp(-dt / 220); g.vy *= Math.exp(-dt / 220);
        } else o.longitude += dt * .00010;
      }
      const dark = document.documentElement.dataset.colorMode === 'dark';
      const sin = Math.sin(o.longitude), cos = Math.cos(o.longitude);
      const st = Math.sin(o.tilt), ct = Math.cos(o.tilt);
      const project = ([x, y, z]: number[]) => {
        const rx = x * cos + z * sin, rz = z * cos - x * sin;
        return [120 + 99 * rx, 120 - 99 * (y * ct - rz * st), y * st + rz * ct];
      };
      const stroke = (lines: number[][][], color: string, width: number) => {
        ctx.beginPath();
        for (const line of lines) {
          let previous: number[] | undefined;
          for (const point of line) {
            const p = project(point);
            if (previous && (previous[2] >= 0 || p[2] >= 0)) {
              const a = [...previous], b = [...p];
              // Clip at the visible hemisphere; never connect across its back.
              if (a[2] < 0 || b[2] < 0) {
                const t = a[2] / (a[2] - b[2]);
                const edge = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
                if (a[2] < 0) { a[0] = edge[0]; a[1] = edge[1]; }
                else { b[0] = edge[0]; b[1] = edge[1]; }
              }
              ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]);
            }
            previous = p;
          }
        }
        ctx.strokeStyle = color; ctx.lineWidth = width; ctx.stroke();
      };
      ctx.clearRect(0, 0, 240, 240);
      const glow = ctx.createRadialGradient(92, 77, 5, 120, 120, 99);
      glow.addColorStop(0, dark ? '#16263b' : '#f5f9ff');
      glow.addColorStop(1, dark ? '#070e1b' : '#e6effc');
      ctx.beginPath(); ctx.arc(120, 120, 99, 0, Math.PI * 2); ctx.fillStyle = glow; ctx.fill();
      stroke(grid, dark ? '#29415b' : '#ccdbee', .45);
      stroke(land, dark ? '#92aac3' : '#6b89a9', .85);
      ctx.beginPath(); ctx.arc(120, 120, 99, 0, Math.PI * 2);
      ctx.strokeStyle = dark ? '#35506f' : '#bdcfe4'; ctx.lineWidth = .8; ctx.stroke();
      frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [paused]);
  const release = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const g = gesture.current;
    if (g.pointer !== event.pointerId) return;
    if (performance.now() - g.last > 80) { g.vx = 0; g.vy = 0; }
    g.pointer = -1; g.released = performance.now();
    event.currentTarget.removeAttribute('data-dragging');
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  };
  return <figure className="global-globe">
    <canvas ref={canvas} tabIndex={0} role="group" aria-label={t("Interactive globe: drag to rotate, or use the arrow keys", "互动地球：拖动旋转，或使用方向键")} aria-describedby={helpId}
      onPointerDown={event => {
        if (!event.isPrimary || event.button !== 0 || gesture.current.pointer !== -1) return;
        gesture.current = { pointer: event.pointerId, x: event.clientX, y: event.clientY, vx: 0, vy: 0, last: performance.now(), released: 0 };
        event.currentTarget.setPointerCapture(event.pointerId);
        event.currentTarget.setAttribute('data-dragging', 'true');
        event.currentTarget.focus({ preventScroll: true });
      }}
      onPointerMove={event => {
        const g = gesture.current;
        if (g.pointer !== event.pointerId) return;
        const scale = 2.8 / event.currentTarget.getBoundingClientRect().width;
        const dx = (event.clientX - g.x) * scale, dy = (event.clientY - g.y) * scale;
        const now = performance.now(), dt = Math.max(8, now - g.last);
        orientation.current.longitude += dx;
        orientation.current.tilt = Math.max(-1.3, Math.min(1.3, orientation.current.tilt + dy));
        g.vx = Math.max(-.008, Math.min(.008, dx / dt)); g.vy = Math.max(-.005, Math.min(.005, dy / dt));
        g.x = event.clientX; g.y = event.clientY; g.last = now;
      }}
      onPointerUp={release} onPointerCancel={release} onLostPointerCapture={release}
      onKeyDown={event => {
        if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
        event.preventDefault();
        if (event.key === 'ArrowLeft') orientation.current.longitude -= .15;
        if (event.key === 'ArrowRight') orientation.current.longitude += .15;
        if (event.key === 'ArrowUp') orientation.current.tilt = Math.max(-1.3, orientation.current.tilt - .15);
        if (event.key === 'ArrowDown') orientation.current.tilt = Math.min(1.3, orientation.current.tilt + .15);
        gesture.current.released = performance.now(); gesture.current.vx = gesture.current.vy = 0;
      }} />
    <figcaption>
      <div className="globe-caption"><span>{t("10 languages. A world of connections.", "10 种语言，连接世界")}</span><button type="button" onClick={() => setPaused(value => !value)} aria-pressed={paused} aria-label={paused ? (t("Resume globe rotation", "继续旋转")) : (t("Pause globe rotation", "暂停旋转"))}>{paused ? '▶' : 'Ⅱ'}</button></div>
      <p id={helpId} className="globe-hint">{t("Drag the globe to explore", "拖动地球，探索世界")}</p>
      <div className="globe-languages">{languageCodes.map(code => <span key={code} lang={languages[code].html}>{languages[code].native}</span>)}</div>
    </figcaption>
    <style jsx>{`
      .global-globe { width: min(100%, 330px); margin: -24px 0 26px; }
      canvas { display: block; width: 220px; height: 220px; margin-left: -10px; cursor: grab; touch-action: none; user-select: none; border-radius: 50%; }
      canvas[data-dragging] { cursor: grabbing; }
      canvas:focus-visible { outline: 2px solid var(--link); outline-offset: -8px; }
      figcaption { margin-top: 0; }
      .globe-caption { display: flex; align-items: center; gap: 12px; font-size: .6875rem; font-weight: 550; color: var(--muted); letter-spacing: .015em; }
      .globe-caption button { border: 1px solid var(--line); border-radius: 50%; width: 24px; height: 24px; background: transparent; color: var(--muted); font: inherit; cursor: pointer; }
      .globe-hint { margin: 6px 0 0; font-size: .6875rem; color: var(--muted); }
      .globe-languages { display: flex; flex-wrap: wrap; gap: 5px 11px; margin-top: 10px; max-width: 330px; }
      .globe-languages span { font-size: .625rem; color: var(--muted); line-height: 1.7; }
      @media(max-width:760px) { .global-globe { margin-top: -12px; } canvas { width: 200px; height: 200px; } }
      @media(prefers-reduced-motion:reduce) { .globe-caption button { display: none; } }
    `}</style>
  </figure>;
}
