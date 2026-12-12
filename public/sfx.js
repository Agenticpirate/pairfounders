// Tiny UI sounds made in the browser with Web Audio: no audio files, nothing to download or license.
// Quiet by design; muted with the speaker button (saved per browser); browsers only allow sound after a tap or key press.
let ctx = null;
const on = () => localStorage.getItem('pf:sound') !== 'off';
export const soundOn = on;
export function setSound(v) { localStorage.setItem('pf:sound', v ? 'on' : 'off'); }

// Each sound: list of [startSec, freqFrom, freqTo, durSec, gain, wave]
const SOUNDS = {
  pop:   [[0, 620, 980, 0.09, 0.16, 'sine']],                                   // message received
  send:  [[0, 480, 720, 0.07, 0.10, 'sine']],                                   // message sent
  tap:   [[0, 1250, 1150, 0.04, 0.07, 'triangle']],                             // reaction, toggles
  chime: [[0, 784, 784, 0.22, 0.12, 'triangle'], [0.09, 1175, 1175, 0.3, 0.1, 'triangle']], // matched
  leave: [[0, 520, 340, 0.12, 0.08, 'sine']],                                   // next founder
};

export function sfx(name) {
  if (!on() || !SOUNDS[name]) return;
  try {
    ctx ||= new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === 'suspended') ctx.resume();
    const t0 = ctx.currentTime + 0.005;
    for (const [at, f1, f2, dur, gain, type] of SOUNDS[name]) {
      const o = ctx.createOscillator(), g = ctx.createGain(), t = t0 + at;
      o.type = type;
      o.frequency.setValueAtTime(f1, t);
      o.frequency.exponentialRampToValueAtTime(f2, t + dur);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(gain, t + 0.008);   // soft attack, no click
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g).connect(ctx.destination);
      o.start(t); o.stop(t + dur + 0.02);
    }
  } catch { /* no audio available: stay silent */ }
}
