// Renders a launch reel to MP4: serves the repo locally, drives headless Chrome frame by frame over CDP
// (render(t) is deterministic, so every frame is exact), synthesizes the soundtrack, and encodes with ffmpeg.
// Usage: node launch/render.mjs identity            -> launch/out/identity.mp4
//        node launch/render.mjs identity --stills 1,8.5  -> launch/out/stills/identity-8.5.jpg ...
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile, rm } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { join, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { synth } from './audio.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'launch', 'out');
const name = process.argv[2];
const stillsArg = process.argv.indexOf('--stills');
const stills = stillsArg > 0 ? process.argv[stillsArg + 1].split(',').map(Number) : null;
if (!name) { console.error('usage: node launch/render.mjs <reel> [--stills t1,t2]'); process.exit(1); }
const CHROME = process.env.CHROME || join(homedir(), 'Library/Caches/ms-playwright/chromium-1255/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing');
const FFMPEG = process.env.FFMPEG || 'ffmpeg';

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg' };
const server = createServer(async (req, res) => {
  const p = join(ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (!p.startsWith(ROOT)) { res.writeHead(403).end(); return; }
  let body; try { body = await readFile(p); } catch { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'content-type': MIME[extname(p)] || 'application/octet-stream' }).end(body);
}).listen(0, '127.0.0.1');
await new Promise((r) => server.once('listening', r));
const base = `http://127.0.0.1:${server.address().port}`;

const prof = join(tmpdir(), `reel-${process.pid}`);
const port = 9400 + (process.pid % 300);
const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${prof}`, '--hide-scrollbars', '--force-color-profile=srgb', '--window-size=1920,1080', 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let list; for (let i = 0; i < 60 && !list; i++) { try { list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); } catch { await sleep(200); } }
const ws = new WebSocket(list.find((t) => t.type === 'page').webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let id = 0; const pend = new Map();
ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } };
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (expr) => { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 500)); return r.result?.result?.value; };
const done = async (code = 0) => { try { ws.close(); } catch {} chrome.kill(); server.close(); await rm(prof, { recursive: true, force: true }).catch(() => {}); process.exit(code); };

try {
  await send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: `${base}/launch/${name}.html` });
  for (let i = 0; i < 100 && !(await ev('window.ready === true').catch(() => false)); i++) await sleep(100);
  await ev('document.fonts.ready.then(() => 1)'); await sleep(300);
  const meta = await ev('({ DURATION: REEL.DURATION, FPS: REEL.FPS, CUES: REEL.CUES, music: REEL.music, BPM: REEL.BPM, vo: REEL.vo || [] })');
  await mkdir(join(OUT, 'stills'), { recursive: true });
  const shot = async (fmt) => Buffer.from((await send('Page.captureScreenshot', { format: fmt, quality: fmt === 'jpeg' ? 88 : undefined, optimizeForSpeed: true })).result.data, 'base64');

  if (stills) {
    for (const t of stills) { await ev(`REEL.render(${t}); 1`); await writeFile(join(OUT, 'stills', `${name}-${t}.jpg`), await shot('jpeg')); }
    console.log(`stills -> ${join(OUT, 'stills')}`); await done();
  }
  const wav = join(OUT, `${name}.wav`); synth(meta, wav);
  const mp4 = join(OUT, `${name}.mp4`);
  // voiceover: each line placed at its time; the music ducks under it
  const vo = meta.vo.filter((v) => existsSync(join(OUT, v.file)));
  if (vo.length < meta.vo.length) console.warn(`voiceover: ${meta.vo.length - vo.length} line(s) missing, rendering without them`);
  const voArgs = vo.flatMap((v) => ['-i', join(OUT, v.file)]);
  if (vo.length) voArgs.push('-filter_complex',
    vo.map((v, i) => `[${i + 2}:a]aformat=sample_rates=44100:channel_layouts=stereo,adelay=${Math.round(v.t * 1000)}:all=1,volume=${v.gain ?? 1}[v${i}]`).join(';') +
    `;${vo.map((_, i) => `[v${i}]`).join('')}amix=inputs=${vo.length}:normalize=0,apad=whole_dur=${meta.DURATION}[vo];[vo]asplit[sc][vox];[1:a][sc]sidechaincompress=threshold=0.02:ratio=8:attack=15:release=350[duck];` +
    `[duck]volume=0.45[bed];[bed][vox]amix=inputs=2:normalize=0,alimiter=limit=0.95[aout]`, '-map', '0:v', '-map', '[aout]');
  const ff = spawn(FFMPEG, ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(meta.FPS), '-c:v', 'png', '-i', '-', '-i', wav, ...voArgs,
    '-c:v', 'libx264', '-preset', 'slow', '-crf', '16', '-pix_fmt', 'yuv420p', '-profile:v', 'high', '-c:a', 'aac', '-b:a', '256k', '-shortest', '-movflags', '+faststart', mp4], { stdio: ['pipe', 'inherit', 'inherit'] });
  const frames = Math.round(meta.DURATION * meta.FPS);
  for (let f = 0; f < frames; f++) {
    await ev(`REEL.render(${(f / meta.FPS).toFixed(5)}); 1`);
    const png = await shot('png');
    if (!ff.stdin.write(png)) await new Promise((r) => ff.stdin.once('drain', r));
    if (f % 90 === 0) process.stdout.write(`\r${name}: frame ${f}/${frames}`);
  }
  ff.stdin.end(); await new Promise((r) => ff.on('close', r));
  console.log(`\n${name} -> ${mp4}`); await done();
} catch (e) { console.error(e); await done(1); }
