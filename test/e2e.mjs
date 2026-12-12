// Two-founder end-to-end check against a running server: `npm run dev`, then `node test/e2e.mjs [baseUrl]`.
// Needs the Turnstile TEST secret (.dev.vars), which accepts any token; against production the verify step fails by design.
// Covers: human-check gate, origin check, pairing, seat auth, ordered delivery + ack, duplicate suppression, reconnect resync,
// mutual exchange and one-way share with URL sanitising, report, presence.
import assert from 'node:assert/strict';

const base = process.argv[2] || 'http://127.0.0.1:8787';
const wsBase = base.replace(/^http/, 'ws');

function open(path, headers = { Origin: base }) {
  const sock = new WebSocket(wsBase + path, { headers });
  const inbox = [], waiters = [];
  sock.addEventListener('message', (e) => {
    const m = JSON.parse(e.data);
    const i = waiters.findIndex((w) => w.pred(m));
    if (i >= 0) waiters.splice(i, 1)[0].resolve(m); else inbox.push(m);
  });
  sock.next = (pred, ms = 8000) => {
    const i = inbox.findIndex(pred);
    if (i >= 0) return Promise.resolve(inbox.splice(i, 1)[0]);
    return new Promise((resolve, reject) => {
      waiters.push({ pred, resolve });
      setTimeout(() => reject(new Error('timeout waiting on ' + path)), ms);
    });
  };
  sock.ready = new Promise((res, rej) => { sock.onopen = res; sock.onerror = rej; });
  sock.json = (o) => sock.send(JSON.stringify(o));
  return sock;
}
const is = (t) => (m) => m.t === t;

const evil = open(`/api/lobby?anon=${crypto.randomUUID()}`, { Origin: 'https://evil.example' });
await assert.rejects(evil.ready);
console.log('✓ foreign origin refused');

const closeCode = (sock) => new Promise((res) => sock.addEventListener('close', (e) => res(e.code)));
const noPass = open(`/api/lobby?anon=${crypto.randomUUID()}`);
assert.equal(await closeCode(noPass), 4401);
console.log('✓ lobby refuses a founder who skipped the human check');

async function passFor(anon) {
  const res = await fetch(base + '/api/verify', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: 'XXXX.DUMMY.TOKEN.XXXX', anon }) });
  const out = await res.json();
  assert.ok(out.ok, 'verify failed: ' + JSON.stringify(out));
  return out.pass;
}
const anonA = crypto.randomUUID(), anonB = crypto.randomUUID();
const [passA, passB] = await Promise.all([passFor(anonA), passFor(anonB)]);
const stolen = open(`/api/lobby?anon=${crypto.randomUUID()}&pass=${passA}`);
assert.equal(await closeCode(stolen), 4401);
console.log('✓ a pass only works for the browser it was issued to');
const la = open(`/api/lobby?anon=${anonA}&pass=${passA}&intent=growth&industry=saas`);
const lb = open(`/api/lobby?anon=${anonB}&pass=${passB}&intent=growth&stage=mvp&name=${encodeURIComponent(' Ada\u202e  Lovelace ')}&brand=Acme`);
const [ma, mb] = await Promise.all([la.next(is('matched')), lb.next(is('matched'))]);
assert.equal(ma.room, mb.room);
assert.notEqual(ma.key, mb.key);
console.log('✓ paired into one room');

const a = open(`/api/room/${ma.room}?key=${ma.key}`);
const b = open(`/api/room/${mb.room}?key=${mb.key}`);
const ra = await a.next(is('ready'));
await b.next(is('ready'));
assert.equal(ra.peer.intent, 'growth');
assert.equal(ra.peer.stage, 'mvp');
assert.equal(ra.peer.name, 'Ada Lovelace'); assert.equal(ra.peer.brand, 'Acme');
console.log('✓ name and startup reach the matched founder, cleaned');
assert.ok(!JSON.stringify(ra).includes(anonB), 'peer anon id must not leak');
console.log('✓ both connected, no identifiers leaked');

const intruder = open(`/api/room/${ma.room}?key=${crypto.randomUUID()}`);
await assert.rejects(intruder.ready);
console.log('✓ unknown seat key rejected');

a.json({ t: 'msg', id: 'm1', text: 'Getting the first 100 customers?' });
const echo = await a.next((m) => m.t === 'msg' && m.id === 'm1');
const got = await b.next((m) => m.t === 'msg' && m.id === 'm1');
assert.equal(echo.mine, true); assert.equal(got.mine, false); assert.equal(got.seq, 1);
a.json({ t: 'msg', id: 'm1', text: 'Getting the first 100 customers?' }); // client retry of the same id
assert.equal((await a.next((m) => m.t === 'msg' && m.id === 'm1')).seq, 1);
b.json({ t: 'msg', id: 'mL', text: 'check spam.com' });
await b.next((m) => m.t === 'error' && m.code === 'no_links' && m.id === 'mL');
console.log('✓ links in chat refused');
b.json({ t: 'msg', id: 'm2', text: 'Same here!' });
assert.equal((await b.next((m) => m.id === 'm2')).seq, 2);
console.log('✓ ordered delivery, ack, duplicate suppressed');

b.json({ t: 'react', seq: 1, emoji: '🔥' });
const [ra1, rb1] = await Promise.all([a.next(is('react')), b.next(is('react'))]);
assert.deepEqual(ra1, { t: 'react', seq: 1, r: { me: '', peer: '🔥' } });
assert.deepEqual(rb1.r, { me: '🔥', peer: '' });
b.json({ t: 'react', seq: 1, emoji: '💩' });
assert.equal((await b.next(is('error'))).code, 'bad_reaction');
b.json({ t: 'react', seq: 1, emoji: '' });
assert.deepEqual((await a.next(is('react'))).r, { me: '', peer: '' });
b.json({ t: 'react', seq: 1, emoji: '👍' }); await a.next(is('react')); await b.next(is('react')); await b.next(is('react'));
console.log('✓ reactions relayed, cleared, and only from the allowed set');

a.json({ t: 'msg', id: 'r1', text: 'Pre-seed, mostly', re: 2 });
const rep = await b.next((m) => m.t === 'msg' && m.id === 'r1');
assert.deepEqual(rep.re, { seq: 2, mine: true, text: 'Same here!' });
a.json({ t: 'msg', id: 'r2', text: 'bad ref', re: 999 });
assert.equal((await b.next((m) => m.t === 'msg' && m.id === 'r2')).re, null);
await a.next((m) => m.id === 'r1'); await a.next((m) => m.id === 'r2');
console.log('✓ replies carry a quote of the original; unknown originals ignored');

a.json({ t: 'msg', id: 'big', text: 'x'.repeat(2001) });
assert.equal((await a.next(is('error'))).code, 'bad_message');
console.log('✓ oversized message rejected');

b.close();
await a.next((m) => m.t === 'peer' && m.online === false);
const b2 = open(`/api/room/${mb.room}?key=${mb.key}&since=1`);
const rb2 = await b2.next(is('ready'));
assert.deepEqual(rb2.history.map((m) => m.seq), [2, 3, 4]); // everything after the last seen seq
await a.next((m) => m.t === 'peer' && m.online === true);
console.log('✓ reconnect resyncs from sequence');

a.json({ t: 'offer', card: { name: 'Ana', website: 'ana.dev', github: 'javascript:alert(1)' } });
await b2.next(is('offer_received'));
b2.json({ t: 'offer', card: { x: 'x.com/bo' } });
const [revA, revB] = await Promise.all([a.next(is('reveal')), b2.next(is('reveal'))]);
assert.deepEqual(revB.card, { name: 'Ana', website: 'https://ana.dev/' });
assert.deepEqual(revA.card, { x: 'https://x.com/bo' });
console.log('✓ mutual profile exchange, unsafe URL dropped');

b2.json({ t: 'share', card: { linkedin: 'linkedin.com/in/bo', website: 'javascript:alert(1)' } });
const [gift] = await Promise.all([a.next(is('shared')), b2.next(is('share_sent'))]);
assert.deepEqual(gift.card, { linkedin: 'https://linkedin.com/in/bo' });
console.log('✓ one-way share delivered at once, unsafe URL dropped');

const clip = { t: 'voice', mime: 'audio/webm;codecs=opus', audio: Buffer.from('fake opus bytes').toString('base64'), dur: 3.2, peaks: [1, 5, 9, 4] };
a.json({ ...clip, id: 'v0' });
assert.equal((await a.next(is('error'))).code, 'voice_locked'); // b has sent only 1 message so far
for (const id of ['b3', 'b4']) { b2.json({ t: 'msg', id, text: id }); await a.next((m) => m.id === id); await b2.next((m) => m.id === id); }
for (const id of ['a5', 'a6']) { a.json({ t: 'msg', id, text: id }); await a.next((m) => m.id === id); await b2.next((m) => m.id === id); }
a.json({ ...clip, id: 'v1' });
const [va, vb] = await Promise.all([a.next((m) => m.id === 'v1'), b2.next((m) => m.id === 'v1')]);
assert.equal(vb.kind, 'voice'); assert.equal(vb.audio, clip.audio); assert.deepEqual(vb.peaks, clip.peaks); assert.equal(va.mine, true);
b2.json({ t: 'getvoice', seq: vb.seq });
assert.equal((await b2.next(is('voicedata'))).audio, clip.audio);
a.json({ ...clip, id: 'v2', mime: 'text/html' });
assert.equal((await a.next(is('error'))).code, 'bad_voice');
a.json({ ...clip, id: 'v3', audio: 'not base64!' });
assert.equal((await a.next(is('error'))).code, 'bad_voice');
console.log('✓ voice: locked until a back-and-forth, then relayed with audio, fetchable later, bad clips refused');

b2.json({ t: 'report', reason: 'spam', includeExcerpt: true });
await b2.next(is('reported'));
assert.equal((await a.next(is('ended'))).by, 'peer');
console.log('✓ report stored and room ended');

const presence = await (await fetch(base + '/api/presence')).json();
assert.equal(typeof presence.today, 'number');
console.log('✓ presence', presence);

for (const s of [la, lb, a, b2]) try { s.close(); } catch {}
console.log('all e2e checks passed');
process.exit(0);
