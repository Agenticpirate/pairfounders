import { DurableObject } from 'cloudflare:workers';
import { pairUp } from './match.js';

const TICK_MS = 2000;

// One matchmaking shard. Holds only waiting founders (hibernatable WebSockets); conversations live in Room objects.
// Ticket state: waiting -> reserved -> matched (socket closed). A failed room init returns both to waiting.
export class Lobby extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('{"t":"ping"}', '{"t":"pong"}'));
  }

  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === '/stats') {
      const t = (await this.ctx.storage.get('totals')) || {};
      return Response.json({ searching: this.tickets('waiting').length, today: await this.today(),
        conversations: t.conversations || 0, messages: t.messages || 0, countries: t.countries || [] });
    }
    if (url.pathname === '/tally') { // a room reports its message count once, as it is deleted
      const n = Number(await request.text());
      if (Number.isInteger(n) && n > 0 && n <= 100_000) await this.addTotals({ messages: n });
      return new Response(null, { status: 204 });
    }
    const p = url.searchParams;
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({
      tag: p.get('tag'),
      avoid: p.get('avoid') ? p.get('avoid').split(',') : [],
      intent: p.get('intent'), industry: p.get('industry'), stage: p.get('stage'), country: p.get('country') || '',
      name: p.get('name') || '', brand: p.get('brand') || '',
      joinedAt: Date.now(), status: 'waiting',
    });
    await this.ctx.storage.setAlarm(Date.now()); // match on the next turn, after the socket is returned
    return new Response(null, { status: 101, webSocket: client });
  }

  tickets(status) {
    return this.ctx.getWebSockets()
      .map((ws) => ({ ws, ...ws.deserializeAttachment() }))
      .filter((t) => t.status === status && t.ws.readyState === WebSocket.OPEN);
  }

  async alarm() {
    const now = Date.now();
    const waiting = this.tickets('waiting');
    const pairs = pairUp(waiting, now);
    const paired = new Set(pairs.flat());
    const left = waiting.filter((t) => !paired.has(t));
    for (const t of left) safeSend(t.ws, { t: 'waiting', searching: waiting.length, waitedMs: now - t.joinedAt });
    if (left.length) await this.ctx.storage.setAlarm(now + TICK_MS);
    await Promise.all(pairs.map(([a, b]) => this.connect(a, b)));
  }

  async connect(a, b) {
    // Reserve both synchronously so no concurrent pass can hand them to a second room.
    setStatus(a, 'reserved'); setStatus(b, 'reserved');
    const room = crypto.randomUUID();
    const keyA = crypto.randomUUID(), keyB = crypto.randomUUID();
    const profile = (t) => ({ intent: t.intent, industry: t.industry, stage: t.stage, country: t.country || '', name: t.name || '', brand: t.brand || '' });
    try {
      const res = await this.env.ROOM.get(this.env.ROOM.idFromName(room)).fetch('https://room/init', {
        method: 'POST',
        body: JSON.stringify({ seats: { [keyA]: { tag: a.tag, profile: profile(a) }, [keyB]: { tag: b.tag, profile: profile(b) } } }),
      });
      if (!res.ok) throw new Error(`room init ${res.status}`);
    } catch (err) {
      console.error('room init failed', String(err));
      setStatus(a, 'waiting'); setStatus(b, 'waiting');
      await this.ctx.storage.setAlarm(Date.now() + TICK_MS);
      return;
    }
    for (const [t, key] of [[a, keyA], [b, keyB]]) {
      setStatus(t, 'matched');
      safeSend(t.ws, { t: 'matched', room, key });
      try { t.ws.close(1000, 'matched'); } catch {}
    }
    await this.bumpToday();
    await this.addTotals({ conversations: 1, countries: [a.country, b.country] });
  }

  // All-time real totals: conversations, messages and the countries founders joined from (codes only).
  async addTotals({ conversations = 0, messages = 0, countries = [] }) {
    const t = (await this.ctx.storage.get('totals')) || { conversations: 0, messages: 0, countries: [] };
    t.conversations += conversations; t.messages += messages;
    for (const c of countries) if (/^[A-Z]{2}$/.test(c || '') && !t.countries.includes(c)) t.countries.push(c);
    await this.ctx.storage.put('totals', t);
  }

  async today() {
    const d = await this.ctx.storage.get('day');
    return d?.date === new Date().toISOString().slice(0, 10) ? d.n : 0;
  }

  async bumpToday() {
    const date = new Date().toISOString().slice(0, 10);
    const d = await this.ctx.storage.get('day');
    await this.ctx.storage.put('day', { date, n: d?.date === date ? d.n + 1 : 1 });
  }

  webSocketMessage() {} // clients only listen here; anything sent is ignored

  webSocketClose(ws, code) {
    try { ws.close(code === 1005 ? 1000 : code, 'bye'); } catch {}
  }
}

function setStatus(t, status) {
  t.status = status;
  const { ws, ...rest } = t;
  try { ws.serializeAttachment(rest); } catch {}
}

function safeSend(ws, msg) {
  try { ws.send(JSON.stringify(msg)); } catch {}
}
