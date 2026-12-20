// Synthesizes a reel's soundtrack to a 16-bit stereo WAV: a 120 BPM beat, an evolving pad, bass, and
// sound-design cues (whoosh, riser, impact, click, pop, tick, swipe, chime, shimmer). No samples, no licences.
import { writeFileSync } from 'node:fs';

const SR = 44100;
export function synth({ DURATION, CUES, music, BPM }, out, bpm = BPM || 120) {
  const N = Math.ceil(DURATION * SR), L = new Float32Array(N), R = new Float32Array(N);
  const beat = 60 / bpm;
  let seed = 7; const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296) * 2 - 1;
  const add = (i, v, pan = 0) => { if (i >= 0 && i < N) { L[i] += v * (1 - Math.max(0, pan)); R[i] += v * (1 + Math.min(0, pan)); } };

  const kick = (t0, g = 1) => { const s = Math.floor(t0 * SR); let ph = 0;
    for (let j = 0; j < SR * 0.45; j++) { const t = j / SR, f = 45 + 110 * Math.exp(-t * 28); ph += 2 * Math.PI * f / SR; const v = Math.sin(ph) * Math.exp(-t * 7) * 0.55 * g; add(s + j, v); } };
  const hat = (t0, g = 1, pan = 0.2) => { const s = Math.floor(t0 * SR); let prev = 0;
    for (let j = 0; j < SR * 0.06; j++) { const n = rnd(), hp = n - prev; prev = n; add(s + j, hp * Math.exp(-j / SR * 70) * 0.06 * g, pan); } };
  const bassNote = (t0, f, g = 1) => { const s = Math.floor(t0 * SR);
    for (let j = 0; j < SR * beat * 1.8; j++) { const t = j / SR, env = Math.min(1, t * 80) * Math.exp(-t * 2.2); add(s + j, (Math.sin(2 * Math.PI * f * t) + 0.25 * Math.sin(4 * Math.PI * f * t)) * env * 0.16 * g); } };
  if (music.style === 'lofi') lofi(L, R, DURATION, music, rnd, add);
  else {
  // pad: Am – F – C – G, two bars each, soft detuned sines with slow swell
  const CH = [[110, 130.81, 164.81, 220], [87.31, 130.81, 174.61, 220], [130.81, 164.81, 196, 261.63], [98, 146.83, 196, 246.94]];
  for (let i = 0; i < N; i++) {
    const t = i / SR; if (t < music.padFrom) continue;
    const ch = CH[Math.floor(t / (beat * 8)) % 4], swell = 0.6 + 0.4 * Math.sin(t * 0.7);
    let v = 0; for (const f of ch) v += Math.sin(2 * Math.PI * f * t) + 0.5 * Math.sin(2 * Math.PI * f * 1.004 * t + 1);
    const fade = Math.min(1, (t - music.padFrom) / 1.5) * Math.min(1, (DURATION - t) / 1.2);
    const v2 = v * 0.012 * swell * fade; L[i] += v2; R[i] += v2 * 0.96;
  }
  // beat
  for (let b = 0; b * beat < DURATION; b++) {
    const t = b * beat;
    if (t >= music.drumsFrom && t < music.drumsTo) {
      kick(t, b % 4 === 0 ? 1 : 0.85);
      if (b % 2 === 0) bassNote(t, CH[Math.floor(t / (beat * 8)) % 4][0] / 2);
      if (b % 4 === 2) hat(t, 1.6, -0.1); // clap-ish accent on 3
    }
    if (t >= music.hatsFrom && t < music.drumsTo) { hat(t + beat / 2, 1, 0.3); if (t >= music.drumsFrom) hat(t + beat * 0.75, 0.5, -0.3); }
  }
  }
  // cues
  const noiseSweep = (t0, d, f0, f1, g, shape) => { // state-variable band-pass over noise
    const s = Math.floor(t0 * SR), n = Math.floor(d * SR); let lp = 0, bp = 0;
    for (let j = 0; j < n; j++) { const x = j / n, f = f0 * Math.pow(f1 / f0, x), F = 2 * Math.sin(Math.PI * Math.min(f, 8000) / SR);
      const hp = rnd() - lp - 0.5 * bp; bp += F * hp; lp += F * bp; const e = shape(x); add(s + j, bp * e * g, Math.sin(x * Math.PI * 2) * 0.4); } };
  const tone = (t0, d, f0, f1, g, dec, type = 'sine') => { const s = Math.floor(t0 * SR); let ph = 0;
    for (let j = 0; j < d * SR; j++) { const t = j / SR, f = f0 + (f1 - f0) * Math.min(1, t / d); ph += 2 * Math.PI * f / SR;
      const w = type === 'tri' ? (2 / Math.PI) * Math.asin(Math.sin(ph)) : Math.sin(ph); add(s + j, w * Math.min(1, t * 400) * Math.exp(-t * dec) * g); } };
  for (const c of CUES) {
    const v = c.v ?? 0.8, t = c.t;
    if (c.k === 'whoosh') noiseSweep(t - 0.25, 0.6, 400, 5000, 0.5 * v, (x) => Math.sin(Math.PI * x) ** 2);
    if (c.k === 'swipe') noiseSweep(t, 0.22, 1500, 6000, 0.35 * v, (x) => Math.sin(Math.PI * x));
    if (c.k === 'riser') { const d = c.d ?? 2; noiseSweep(t, d, 200, 7000, 0.45, (x) => x ** 2.2); tone(t, d, 110, 440, 0.07, 0, 'tri'); }
    if (c.k === 'impact') { kick(t, 1.3 * v); noiseSweep(t, 0.5, 3000, 300, 0.5 * v, (x) => Math.exp(-x * 6)); tone(t, 1.2, 55, 40, 0.35 * v, 2.5); }
    if (c.k === 'click') { tone(t, 0.04, 2400, 1800, 0.25 * v, 90); noiseSweep(t, 0.02, 4000, 4000, 0.4 * v, (x) => 1 - x); }
    if (c.k === 'pop') tone(t, 0.09, 520, 980, 0.22 * v, 30);
    if (c.k === 'tick') tone(t, 0.03, 1600, 1600, 0.15 * v, 120);
    if (c.k === 'type') noiseSweep(t, 0.015, 3000, 3000, 0.25 * v, (x) => 1 - x);
    if (c.k === 'chime') { tone(t, 1.0, 1318.5, 1318.5, 0.07 * v, 3.5); tone(t + 0.07, 1.0, 1975.5, 1975.5, 0.05 * v, 3.5); }
    if (c.k === 'shimmer') for (let k = 0; k < 6; k++) tone(t + k * 0.06, 0.6, 880 * Math.pow(1.26, k), 880 * Math.pow(1.26, k), 0.03 * v, 5);
  }
  // master: soft clip, normalise to -1 dBFS, short fades
  let peak = 0; for (let i = 0; i < N; i++) { L[i] = Math.tanh(L[i] * 1.4); R[i] = Math.tanh(R[i] * 1.4); peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i])); }
  const g = 0.89 / (peak || 1), buf = Buffer.alloc(44 + N * 4);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + N * 4, 4); buf.write('WAVEfmt ', 8); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(2, 22);
  buf.writeUInt32LE(SR, 24); buf.writeUInt32LE(SR * 4, 28); buf.writeUInt16LE(4, 32); buf.writeUInt16LE(16, 34); buf.write('data', 36); buf.writeUInt32LE(N * 4, 40);
  for (let i = 0; i < N; i++) {
    const f = Math.min(1, i / (SR * 0.01), (N - i) / (SR * 0.6));
    buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, L[i] * g * f)) * 32767), 44 + i * 4);
    buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, R[i] * g * f)) * 32767), 46 + i * 4);
  }
  writeFileSync(out, buf);
}

// Lo-fi bed: swung boom-bap, electric-piano 7th chords (Fmaj7 Em7 Dm7 Cmaj7), round bass, vinyl crackle, all low-passed.
function lofi(L, R, DURATION, music, rnd, add) {
  const N = L.length, beat = 60 / (music.bpm || 84), bar = beat * 4;
  const CH = [[174.61, 220, 261.63, 329.63], [164.81, 196, 246.94, 293.66], [146.83, 174.61, 220, 261.63], [130.81, 164.81, 196, 246.94]];
  const keys = (t0, f, g, pan) => { const s = Math.floor(t0 * SR);
    for (let j = 0; j < SR * bar; j++) { const t = j / SR, env = Math.min(1, t * 60) * Math.exp(-t * 1.1), trem = 1 + 0.12 * Math.sin(2 * Math.PI * 4.5 * t);
      add(s + j, (Math.sin(2 * Math.PI * f * t) + 0.28 * Math.sin(4 * Math.PI * f * t) * Math.exp(-t * 6) + 0.08 * Math.sin(6 * Math.PI * f * t) * Math.exp(-t * 12)) * env * trem * 0.045 * g, pan); } };
  const kick = (t0, g = 1) => { const s = Math.floor(t0 * SR); let ph = 0;
    for (let j = 0; j < SR * 0.4; j++) { const t = j / SR, f = 48 + 80 * Math.exp(-t * 30); ph += 2 * Math.PI * f / SR; add(s + j, Math.sin(ph) * Math.exp(-t * 9) * 0.5 * g); } };
  const snare = (t0, g = 1) => { const s = Math.floor(t0 * SR); let lp = 0;
    for (let j = 0; j < SR * 0.25; j++) { const t = j / SR; lp += 0.35 * (rnd() - lp); add(s + j, (lp * 0.5 + Math.sin(2 * Math.PI * 190 * t) * 0.25 * Math.exp(-t * 30)) * Math.exp(-t * 16) * 0.32 * g, -0.05); } };
  const hat = (t0, g = 1) => { const s = Math.floor(t0 * SR); let prev = 0;
    for (let j = 0; j < SR * 0.05; j++) { const n = rnd(), hp = n - prev; prev = n; add(s + j, hp * Math.exp(-j / SR * 80) * 0.035 * g, 0.25); } };
  const bass = (t0, f, d) => { const s = Math.floor(t0 * SR);
    for (let j = 0; j < SR * d; j++) { const t = j / SR, env = Math.min(1, t * 50) * Math.min(1, (d - t) * 20) * Math.exp(-t * 0.8); add(s + j, Math.sin(2 * Math.PI * f * t) * env * 0.17); } };
  const start = music.padFrom || 0, drums = music.drumsFrom ?? 0, end = music.drumsTo ?? DURATION;
  for (let b = 0; start + b * bar < DURATION; b++) {
    const t0 = start + b * bar, ch = CH[b % 4];
    ch.forEach((f, i) => keys(t0 + i * 0.018, f, 1, (i - 1.5) * 0.15));
    ch.slice(1).forEach((f, i) => keys(t0 + beat * 2.5 + i * 0.015, f * 2, 0.35, 0.2));
    if (t0 >= drums && t0 < end) {
      bass(t0, ch[0] / 2, beat * 1.6); bass(t0 + beat * 2.5, ch[0] / 2, beat * 1.2);
      kick(t0); kick(t0 + beat * 1.5, 0.7); kick(t0 + beat * 2.5, 0.9);
      snare(t0 + beat); snare(t0 + beat * 3);
      for (let k = 0; k < 8; k++) hat(t0 + beat * (Math.floor(k / 2) + (k % 2 ? 0.62 : 0)), k % 2 ? 0.6 : 1);
    }
  }
  for (let i = 0; i < N; i++) { const t = i / SR; // vinyl: hiss + sparse crackle
    const fade = Math.min(1, t / 1.5, (DURATION - t) / 1.2);
    L[i] += rnd() * 0.0035 * fade; R[i] += rnd() * 0.0035 * fade;
    if (rnd() > 0.9993) { add(i, rnd() * 0.05 * fade, rnd()); }
  }
  let l = 0, r = 0; const a = 1 - Math.exp(-2 * Math.PI * 3800 / SR); // warm low-pass
  for (let i = 0; i < N; i++) { l += a * (L[i] - l); r += a * (R[i] - r); L[i] = l; R[i] = r; }
}
