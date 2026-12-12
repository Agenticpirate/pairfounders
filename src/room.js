import { DurableObject } from 'cloudflare:workers';
import { REPORT_REASONS, CARD_FIELDS, REACTIONS, UNLOCK, VOICE, LINK } from '../public/options.js';

const RECONNECT_WINDOW_MS = 60_000; // a seat offline longer than this ends the room
const CHECK_MS = 15_000;
const HISTORY = 200;               // messages kept for reconnect resync, then wiped with the room
const MAX_TEXT = 2000;
const MAX_FRAME = 8192;
const RATE = { n: 8, perMs: 10_000 };
const MAX_OFFERS = 3;
const MAX_VOICE_FRAME = VOICE.maxB64 + 4096;
const VOICE_MIME = /^audio\/(webm|mp4|ogg)(;\s*codecs=[\w.\-"]+)?$/;
const B64 = /^[A-Za-z0-9+/]+={0,2}$/;

const pad = (n) => String(n).padStart(10, '0');

// One conversation. Authoritative for seats, message order (seq), profile-exchange consent and lifetime.
// All state is ephemeral: deleteAll() runs when the room ends or both founders are gone.
export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('{"t":"ping"}', '{"t":"pong"}')); // keepalives don't wake the object
    this.sent = new Map(); // seat -> recent send timestamps (in-memory rate limit; resets only if the room hibernates idle)
    this.voiced = new Map(); // seat -> recent voice clip timestamps
  }

  async fetch(request) {
    const url = new URL(request.url);
    const st = this.ctx.storage;

    if (url.pathname === '/init') {
      if (await st.get('seats')) return new Response('exists', { status: 409 });
      const { seats } = await request.json();
      const now = Date.now();
      await st.put({ seats, seq: 0, closed: false, offline: Object.fromEntries(Object.keys(seats).map((k) => [k, now])) });
      await st.setAlarm(now + CHECK_MS);
      return new Response('ok');
    }

    const key = url.searchParams.get('key');
    const seats = await st.get('seats');
    if (!seats || !seats[key]) return new Response('Conversation not found', { status: 404 });
    if (await st.get('closed')) return new Response('Conversation ended', { status: 410 });

    for (const old of this.ctx.getWebSockets(key)) { try { old.close(4001, 'replaced'); } catch {} }
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server, [key]);

    const peerKey = Object.keys(seats).find((k) => k !== key);
    const offline = await st.get('offline');
    delete offline[key];
    await st.put('offline', offline);

    const since = Math.max(0, parseInt(url.searchParams.get('since') || '0', 10) || 0);
    const history = [...(await st.list({ prefix: 'm:', start: 'm:' + pad(since + 1) })).values()];
    const ex = (await st.get('ex')) || {};
    const revealed = await st.get('revealed');
    const gifts = (await st.get('gifts')) || {};
    server.send(JSON.stringify({
      t: 'ready',
      peer: seats[peerKey].profile,
      peerTag: seats[peerKey].tag,
      peerOnline: !(peerKey in offline),
      history: history.map((m) => view(m, key)),
      exchange: {
        mine: !!ex[key], theirs: !!ex[peerKey],
        card: revealed ? ex[peerKey] : null,
      },
      shared: gifts[peerKey] || null, // their one-way share, replayed on reconnect
      gave: !!gifts[key],
    }));
    this.toSeat(peerKey, { t: 'peer', online: true });
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws, raw) {
    const key = this.ctx.getTags(ws)[0];
    // Voice frames carry a base64 clip, so they get a bigger (still capped) size; everything else stays small.
    if (typeof raw !== 'string' || raw.length > (raw.startsWith('{"t":"voice"') ? MAX_VOICE_FRAME : MAX_FRAME)) return this.err(ws, 'too_large');
    let msg;
    try { msg = JSON.parse(raw); } catch { return this.err(ws, 'bad_json'); }
    if (!msg || typeof msg.t !== 'string') return this.err(ws, 'bad_event');
    const st = this.ctx.storage;
    if (await st.get('closed')) return this.err(ws, 'ended');
    const seats = await st.get('seats');
    const peerKey = Object.keys(seats).find((k) => k !== key);

    switch (msg.t) {
      case 'ping': return ws.send('{"t":"pong"}');

      case 'msg': {
        const text = typeof msg.text === 'string' ? msg.text.trim() : '';
        const id = typeof msg.id === 'string' && msg.id.length <= 64 ? msg.id : null;
        if (!id || !text || text.length > MAX_TEXT) return this.err(ws, 'bad_message', id);
        if (LINK.test(text)) return this.err(ws, 'no_links', id);
        const dup = await st.get(`id:${key}:${id}`);
        if (dup) { // retry after reconnect: re-ack, don't re-deliver
          const m = await st.get('m:' + pad(dup));
          if (m) ws.send(JSON.stringify(view(m, key)));
          return;
        }
        if (!this.allow(key)) return this.err(ws, 'rate_limited', id);
        const seq = (await st.get('seq')) + 1;
        const m = { seq, id, from: key, text, ts: Date.now() };
        if (Number.isInteger(msg.re) && msg.re > 0 && msg.re < seq) { // a reply: keep a short quote so it survives the original being trimmed
          const o = await st.get('m:' + pad(msg.re));
          if (o) m.re = { seq: o.seq, from: o.from, text: label(o).slice(0, 140) };
        }
        await st.put({ seq, ['m:' + pad(seq)]: m, [`id:${key}:${id}`]: seq, ['n:' + key]: ((await st.get('n:' + key)) || 0) + 1 });
        if (seq > HISTORY) await st.delete('m:' + pad(seq - HISTORY));
        for (const k of Object.keys(seats)) this.toSeat(k, view(m, k));
        return;
      }

      case 'voice': { // a recorded clip; same ordering, dedupe and reply rules as text
        const id = typeof msg.id === 'string' && msg.id.length <= 64 ? msg.id : null;
        const dur = Number(msg.dur), peaks = msg.peaks;
        const ok = id && typeof msg.audio === 'string' && msg.audio.length <= VOICE.maxB64 && B64.test(msg.audio)
          && typeof msg.mime === 'string' && VOICE_MIME.test(msg.mime) && dur >= 0.5 && dur <= VOICE.maxSec + 1
          && Array.isArray(peaks) && peaks.length <= 64 && peaks.every((p) => Number.isInteger(p) && p >= 0 && p <= 9);
        if (!ok) return this.err(ws, 'bad_voice', id);
        const dup = await st.get(`id:${key}:${id}`);
        if (dup) { const m = await st.get('m:' + pad(dup)); if (m) ws.send(JSON.stringify(view(m, key))); return; }
        const mine = (await st.get('n:' + key)) || 0, theirs = (await st.get('n:' + peerKey)) || 0; // messages sent per founder
        if (mine < UNLOCK.each || theirs < UNLOCK.each || mine + theirs < UNLOCK.total) return this.err(ws, 'voice_locked', id);
        const now = Date.now(), recent = (this.voiced.get(key) || []).filter((t) => now - t < 60_000);
        if (recent.length >= VOICE.perMin || !this.allow(key)) return this.err(ws, 'rate_limited', id);
        this.voiced.set(key, [...recent, now]);
        const seq = (await st.get('seq')) + 1;
        const m = { seq, id, from: key, kind: 'voice', audio: msg.audio, mime: msg.mime, dur: Math.round(dur * 10) / 10, peaks, ts: now };
        if (Number.isInteger(msg.re) && msg.re > 0 && msg.re < seq) {
          const o = await st.get('m:' + pad(msg.re));
          if (o) m.re = { seq: o.seq, from: o.from, text: label(o).slice(0, 140) };
        }
        await st.put({ seq, ['m:' + pad(seq)]: m, [`id:${key}:${id}`]: seq, ['n:' + key]: mine + 1 });
        if (seq > HISTORY) await st.delete('m:' + pad(seq - HISTORY));
        for (const k of Object.keys(seats)) this.toSeat(k, view(m, k, true));
        return;
      }

      case 'getvoice': { // history arrives without audio (keeps the resync frame small); fetched when played
        const seq = Number.isInteger(msg.seq) ? msg.seq : 0;
        const m = seq > 0 && await st.get('m:' + pad(seq));
        if (!m || m.kind !== 'voice') return this.err(ws, 'bad_voice');
        return ws.send(JSON.stringify({ t: 'voicedata', seq, audio: m.audio, mime: m.mime }));
      }

      case 'react': { // one emoji per founder per message; '' clears it
        const seq = Number.isInteger(msg.seq) ? msg.seq : 0;
        const emoji = msg.emoji === '' || REACTIONS.includes(msg.emoji) ? msg.emoji : null;
        if (emoji === null || seq < 1) return this.err(ws, 'bad_reaction');
        if (!this.allow(key)) return this.err(ws, 'rate_limited');
        const k = 'm:' + pad(seq), m = await st.get(k);
        if (!m) return this.err(ws, 'bad_reaction');
        m.r = { ...m.r };
        if (emoji) m.r[key] = emoji; else delete m.r[key];
        await st.put(k, m);
        for (const s of Object.keys(seats)) this.toSeat(s, { t: 'react', seq, r: reacts(m, s) });
        return;
      }

      case 'typing':
        return this.toSeat(peerKey, { t: 'typing', on: !!msg.on });

      case 'offer': { // consent to share exactly these fields, once the other founder consents too
        if (await st.get('revealed')) return this.err(ws, 'already_exchanged');
        const offers = (await st.get('offers:' + key)) || 0;
        if (offers >= MAX_OFFERS) return this.err(ws, 'too_many_offers');
        const card = cleanCard(msg.card);
        if (!card) return this.err(ws, 'bad_card');
        const ex = (await st.get('ex')) || {};
        ex[key] = card;
        await st.put({ ex, ['offers:' + key]: offers + 1 });
        if (ex[peerKey]) {
          await st.put('revealed', true);
          this.toSeat(key, { t: 'reveal', card: ex[peerKey] });
          this.toSeat(peerKey, { t: 'reveal', card });
        } else {
          this.toSeat(key, { t: 'offer_sent' });
          this.toSeat(peerKey, { t: 'offer_received' });
        }
        return;
      }

      case 'share': { // one-way: the sender chose to give these links now, no consent from the other side needed
        const offers = (await st.get('offers:' + key)) || 0;
        if (offers >= MAX_OFFERS) return this.err(ws, 'too_many_offers');
        const card = cleanCard(msg.card);
        if (!card) return this.err(ws, 'bad_card');
        const gifts = (await st.get('gifts')) || {};
        gifts[key] = card;
        await st.put({ gifts, ['offers:' + key]: offers + 1 });
        this.toSeat(key, { t: 'share_sent' });
        this.toSeat(peerKey, { t: 'shared', card });
        return;
      }

      case 'withdraw':
      case 'decline': {
        if (await st.get('revealed')) return;
        const ex = (await st.get('ex')) || {};
        delete ex[msg.t === 'withdraw' ? key : peerKey];
        await st.put('ex', ex);
        this.toSeat(peerKey, { t: msg.t === 'withdraw' ? 'offer_withdrawn' : 'offer_declined' });
        this.toSeat(key, { t: 'offer_cleared' });
        return;
      }

      case 'report': {
        if (!Object.hasOwn(REPORT_REASONS, msg.reason)) return this.err(ws, 'bad_reason');
        let excerpt = null;
        if (msg.includeExcerpt === true) { // taken from the server's copy, so reporters can't fabricate it
          const last = [...(await st.list({ prefix: 'm:', reverse: true, limit: 30 })).values()].reverse();
          // The reported founder's last 3 voice clips are kept with the report so audio abuse can be reviewed.
          const keep = new Set(last.filter((m) => m.kind === 'voice' && m.from === peerKey).slice(-3).map((m) => m.seq));
          excerpt = JSON.stringify(last.map((m) => ({ who: m.from === key ? 'reporter' : 'reported', text: label(m), ts: m.ts,
            ...(keep.has(m.seq) ? { voice: { mime: m.mime, audio: m.audio } } : {}) })));
        }
        await this.env.DB.prepare(
          'INSERT INTO reports (created_at, room, reporter_tag, reported_tag, reason, excerpt) VALUES (?, ?, ?, ?, ?, ?)'
        ).bind(Date.now(), this.ctx.id.toString(), seats[key].tag, seats[peerKey].tag, msg.reason, excerpt).run();
        ws.send('{"t":"reported"}');
        return this.end(key, 'reported');
      }

      case 'leave':
        return this.end(key, 'left');

      default:
        return this.err(ws, 'bad_event');
    }
  }

  async webSocketClose(ws, code) {
    try { ws.close(code === 1005 ? 1000 : code, 'bye'); } catch {}
    const key = this.ctx.getTags(ws)[0];
    if (this.ctx.getWebSockets(key).some((s) => s !== ws && s.readyState === WebSocket.OPEN)) return; // replaced by a newer tab
    const st = this.ctx.storage;
    const offline = await st.get('offline');
    if (!offline) return;
    offline[key] = Date.now();
    await st.put('offline', offline);
    const seats = await st.get('seats');
    this.toSeat(Object.keys(seats).find((k) => k !== key), { t: 'peer', online: false });
  }

  async alarm() {
    const st = this.ctx.storage;
    const offline = await st.get('offline');
    if (!offline || (await st.get('closed'))) return this.wipe();
    const now = Date.now();
    const gone = Object.entries(offline).find(([, since]) => now - since > RECONNECT_WINDOW_MS);
    if (gone) return this.end(gone[0], 'timeout');
    await st.setAlarm(now + CHECK_MS);
  }

  async end(byKey, reason) {
    await this.ctx.storage.put('closed', true);
    for (const ws of this.ctx.getWebSockets()) {
      const mine = this.ctx.getTags(ws)[0] === byKey;
      try {
        ws.send(JSON.stringify({ t: 'ended', by: mine ? 'you' : 'peer', reason }));
        ws.close(1000, 'ended');
      } catch {}
    }
    await this.ctx.storage.setAlarm(Date.now() + 5000);
  }

  async wipe() {
    const sent = await this.ctx.storage.get('seq'); // only the count leaves the room, never content
    if (sent > 0) {
      try { await this.env.LOBBY.get(this.env.LOBBY.idFromName('lobby-0')).fetch('https://lobby/tally', { method: 'POST', body: String(sent) }); }
      catch (err) { console.error('tally failed', String(err)); }
    }
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
  }

  allow(key) {
    const now = Date.now();
    const recent = (this.sent.get(key) || []).filter((t) => now - t < RATE.perMs);
    if (recent.length >= RATE.n) return false;
    recent.push(now);
    this.sent.set(key, recent);
    return true;
  }

  toSeat(key, msg) {
    const data = JSON.stringify(msg);
    for (const ws of this.ctx.getWebSockets(key)) { try { ws.send(data); } catch {} }
  }

  err(ws, code, id) {
    try { ws.send(JSON.stringify({ t: 'error', code, id })); } catch {}
  }
}

// withAudio: live delivery carries the clip; history and re-acks leave it out (fetched with getvoice when played).
function view(m, seat, withAudio = false) {
  const v = { t: 'msg', seq: m.seq, id: m.id, mine: m.from === seat, text: m.text, ts: m.ts, r: reacts(m, seat),
    re: m.re ? { seq: m.re.seq, mine: m.re.from === seat, text: m.re.text } : null };
  if (m.kind === 'voice') Object.assign(v, { kind: 'voice', mime: m.mime, dur: m.dur, peaks: m.peaks, audio: withAudio ? m.audio : null });
  return v;
}
const label = (m) => m.kind === 'voice' ? `🎤 Voice message (${Math.round(m.dur)}s)` : m.text;

function reacts(m, seat) {
  const r = m.r || {};
  return { me: r[seat] || '', peer: Object.entries(r).find(([k]) => k !== seat)?.[1] || '' };
}

export function cleanCard(card) {
  if (!card || typeof card !== 'object') return null;
  const out = {};
  for (const f of Object.keys(CARD_FIELDS)) {
    let v = typeof card[f] === 'string' ? card[f].trim().slice(0, 200) : '';
    if (!v) continue;
    if (['website', 'x', 'linkedin', 'github'].includes(f)) {
      try {
        const u = new URL(/^https?:\/\//i.test(v) ? v : 'https://' + v);
        if (!['http:', 'https:'].includes(u.protocol)) continue;
        v = u.href;
      } catch { continue; }
    }
    if (f === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) continue;
    out[f] = v;
  }
  return Object.keys(out).length ? out : null;
}
