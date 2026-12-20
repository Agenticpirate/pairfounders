// Shared helpers for the launch reels: deterministic timing (every frame is a pure function of t),
// easing, the HUD frame, and brand assets pulled straight from the site.
import { face } from '/public/faces.js';
export { face };

export const FPS = 30, BPM = 120, BEAT = 60 / BPM;
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const prog = (t, a, b) => clamp((t - a) / (b - a));
export const lerp = (a, b, x) => a + (b - a) * x;
export const ease = {
  out: (x) => 1 - Math.pow(1 - x, 3),
  out5: (x) => 1 - Math.pow(1 - x, 5),
  inOut: (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2),
  in: (x) => x * x * x,
  back: (x) => { const c1 = 1.9, c3 = c1 + 1; return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2); },
  expo: (x) => (x >= 1 ? 1 : 1 - Math.pow(2, -10 * x)),
};
// 0→1 over [a, a+fi], 1 until b-fo, →0 at b. Zero outside [a, b].
export function env(t, a, b, fi = 0.35, fo = 0.35) {
  if (t < a || t > b) return 0;
  return Math.min(clamp((t - a) / fi), clamp((b - t) / fo));
}
// Entrance with blur/scale ("slam" or "rise"), returns style values for one element.
export function enter(t, a, dur = 0.45, kind = 'rise') {
  const p = prog(t, a, a + dur);
  const e = kind === 'slam' ? ease.out5(p) : ease.out(p);
  if (kind === 'slam') return { o: clamp(p * 3), s: lerp(1.25, 1, e), blur: lerp(14, 0, e), y: 0 };
  if (kind === 'pop') return { o: clamp(p * 4), s: ease.back(p) * 1, blur: 0, y: 0 };
  return { o: clamp(p * 2), s: 1, blur: lerp(10, 0, e), y: lerp(48, 0, e) };
}
export function leave(t, b, dur = 0.35, kind = 'fade') {
  const p = prog(t, b - dur, b), e = ease.in(p);
  if (kind === 'left') return { o: 1 - p, x: lerp(0, -160, e), blur: lerp(0, 16, e) };
  if (kind === 'up') return { o: 1 - p, y: lerp(0, -60, e), blur: lerp(0, 12, e) };
  return { o: 1 - p, s: lerp(1, 0.94, e), blur: lerp(0, 12, e) };
}
// Apply a merged style object: o (opacity), x/y (px), s (scale), r (deg), blur (px).
export function S(el, ...parts) {
  const v = { o: 1, x: 0, y: 0, s: 1, r: 0, blur: 0 };
  for (const p of parts) for (const k in p) {
    if (k === 'o' || k === 's') v[k] *= p[k]; else v[k] += p[k];
  }
  el.style.opacity = v.o.toFixed(4);
  el.style.transform = `translate(${v.x.toFixed(2)}px, ${v.y.toFixed(2)}px) scale(${v.s.toFixed(4)}) rotate(${v.r.toFixed(2)}deg)`;
  el.style.filter = v.blur > 0.05 ? `blur(${v.blur.toFixed(2)}px)` : 'none';
  el.style.visibility = v.o < 0.002 ? 'hidden' : 'visible';
}
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export function h(html) { const d = document.createElement('div'); d.innerHTML = html.trim(); return d.firstElementChild; }

// Brand logo from the site, forced to the light or dark variant.
export async function logo(variant) {
  let svg = await (await fetch('/public/logo.svg')).text();
  svg = svg.replace(/<style>.*?<\/style>/s, `<style>${variant === 'dark' ? '.l{display:none}' : '.d{display:none}'}</style>`);
  return svg;
}
export const faceSvg = (seed, kind) => `<svg viewBox="0 0 64 64">${face(seed, kind)}</svg>`;

// HUD: corner brackets, brand + reel label, section, timecode, fps, bpm + bar counter, progress line.
export function hud(root, { reel, duration, bpm = BPM }) {
  const BT = 60 / bpm;
  const el = h(`<div class="hud">
    <i class="c tl"></i><i class="c tr"></i><i class="c bl"></i><i class="c br"></i>
    <div class="hd tl"><b>PAIRFOUNDERS</b><span>${reel}</span></div>
    <div class="hd tr"><b class="sec"></b></div>
    <div class="hd bl"><b class="tc"></b><span>${FPS} FPS</span></div>
    <div class="hd br"><span>${bpm} BPM</span><span class="bars"><i></i><i></i><i></i><i></i></span><b class="bar"></b></div>
    <div class="prog"><i></i></div>
  </div>`);
  root.append(el);
  const sec = $('.sec', el), tc = $('.tc', el), bar = $('.bar', el), dots = $$('.bars i', el), pb = $('.prog i', el);
  const totalBars = Math.ceil(duration / (BT * 4));
  return (t, label) => {
    const f = Math.floor(t * FPS + 1e-6), ss = Math.floor(f / FPS), ff = f % FPS;
    tc.textContent = `00:00:${String(ss).padStart(2, '0')}:${String(ff).padStart(2, '0')}`;
    const beat = Math.floor(t / BT + 1e-6);
    dots.forEach((d, i) => d.classList.toggle('on', i === beat % 4));
    bar.textContent = `BAR ${Math.min(totalBars, Math.floor(beat / 4) + 1)}/${totalBars}`;
    if (sec.textContent !== label) sec.textContent = label;
    pb.style.transform = `scaleX(${(t / duration).toFixed(4)})`;
    el.style.opacity = String(Math.min(prog(t, 0.1, 0.8), 1 - prog(t, duration - 0.6, duration)));
  };
}
