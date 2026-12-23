import { INTENTS, INDUSTRIES, STAGES } from '../public/options.js';

import { label } from './match.js';
export { Lobby } from './lobby.js';
export { Room } from './room.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const TAG = /^[0-9a-f]{16}$/;
const PRESENCE_TTL = 15;
const REPORT_RETENTION_MS = 90 * 864e5;
const PASS_TTL_MS = 6 * 3600e3; // how long one human check lets a browser keep matching

const APP_ROUTES = new Set(['/x', '/searching', '/chat', '/past-chats']);

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith('/api/') && !url.pathname.startsWith('/ds2jvn/')) reportAiCrawler(request, url, ctx);
    // One canonical host: www and any other alias redirect to the apex domain (keeps search signals in one place).
    if (url.hostname === 'www.pairfounders.com') { url.hostname = 'pairfounders.com'; return Response.redirect(url.toString(), 301); }
    const shards = Math.max(1, parseInt(env.LOBBY_SHARDS, 10) || 1);
    if (url.pathname.startsWith('/ds2jvn/')) return crispstats(request, env, url);

    if (url.pathname === '/api/presence') return presence(request, env, ctx, shards);
    if (url.pathname === '/api/verify') return verify(request, env);

    if (url.pathname === '/api/lobby' || url.pathname.startsWith('/api/room/')) {
      if (request.headers.get('Upgrade') !== 'websocket') return text('Expected WebSocket', 426);
      // Cross-site WebSocket hijacking guard: only our own pages may open sockets.
      const origin = request.headers.get('Origin');
      let originHost = '';
      try { originHost = new URL(origin).host; } catch {} // 'null' or garbage origins are rejected, not a crash
      if (originHost !== url.host) return text('Forbidden origin', 403);
      const p = url.searchParams;

      if (url.pathname === '/api/lobby') {
        const anon = p.get('anon');
        if (!UUID.test(anon || '')) return text('Bad anon id', 400);
        if (!(await passOk(env, anon, p.get('pass')))) return closeWith(4401, 'verify');
        const fwd = new URL('https://lobby/join');
        fwd.searchParams.set('tag', await tagOf(anon));
        fwd.searchParams.set('avoid', (p.get('avoid') || '').split(',').filter((t) => TAG.test(t)).slice(0, 100).join(','));
        fwd.searchParams.set('intent', Object.hasOwn(INTENTS, p.get('intent')) ? p.get('intent') : 'any');
        fwd.searchParams.set('industry', Object.hasOwn(INDUSTRIES, p.get('industry')) ? p.get('industry') : '');
        fwd.searchParams.set('stage', Object.hasOwn(STAGES, p.get('stage')) ? p.get('stage') : '');
        fwd.searchParams.set('name', label(p.get('name'), 40));
        fwd.searchParams.set('brand', label(p.get('brand'), 60));
        // Country only (from Cloudflare's edge), shown to the matched founder as a flag. XX = unknown, T1 = Tor.
        const cc = request.cf?.country || '';
        fwd.searchParams.set('country', /^[A-Z]{2}$/.test(cc) && cc !== 'XX' && cc !== 'T1' ? cc : '');
        // shortcut: random shard split the pool; at high volume route by region (request.cf.continent) with cross-shard fallback.
        const shard = Math.floor(Math.random() * shards);
        return env.LOBBY.get(env.LOBBY.idFromName('lobby-' + shard)).fetch(new Request(fwd, request));
      }

      const room = url.pathname.slice('/api/room/'.length);
      const key = p.get('key') || '';
      if (!UUID.test(room) || !UUID.test(key)) return text('Bad room', 400);
      const fwd = new URL('https://room/connect');
      fwd.searchParams.set('key', key);
      fwd.searchParams.set('since', p.get('since') || '0');
      return env.ROOM.get(env.ROOM.idFromName(room)).fetch(new Request(fwd, request));
    }

    if (url.pathname.startsWith('/api/')) return text('Not found', 404);
    // App screens are one page: serve index.html at their own addresses (public/app.js PATHS). Anything else stays a real 404.
    if (url.pathname === '/start') return Response.redirect(new URL('/', url), 301); // the setup page moved into the chat
    if (url.pathname === '/guides/' || url.pathname === '/guides/index.html') return Response.redirect(new URL('/guides', url), 301); // one address for the guides index
    if (['/og.jpg', '/og.png', '/share-v2.jpg'].includes(url.pathname)) return Response.redirect(new URL('/share-v3.jpg', url), 301); // old share banners still referenced by earlier posts
    if (url.pathname.startsWith('/v/')) return versioned(request, env, url);
    if (APP_ROUTES.has(url.pathname)) {
      const res = await page(request, env, new URL('/', url), url.pathname === '/past-chats' ? 'history' : '');
      res.headers.set('X-Robots-Tag', 'noindex'); // live app screens are not pages to index
      return res;
    }
    return page(request, env, url);
  },

  async scheduled(_event, env) {
    await env.DB.prepare('DELETE FROM reports WHERE created_at < ?').bind(Date.now() - REPORT_RETENTION_MS).run();
  },
};

// Real counts from the lobby shards, cached at the edge so page views don't fan out to every shard.
async function presence(request, env, ctx, shards) {
  const cacheKey = new Request(new URL('/api/presence', request.url));
  const cached = await caches.default.match(cacheKey);
  if (cached) return cached;
  const stats = await Promise.all(Array.from({ length: shards }, (_, i) =>
    env.LOBBY.get(env.LOBBY.idFromName('lobby-' + i)).fetch('https://lobby/stats').then((r) => r.json())));
  const sum = (k) => stats.reduce((n, s) => n + (s[k] || 0), 0);
  const body = { searching: sum('searching'), today: sum('today'), conversations: sum('conversations'), messages: sum('messages'),
    countries: new Set(stats.flatMap((s) => s.countries || [])).size };
  const res = Response.json(body, { headers: { 'Cache-Control': `public, max-age=${PRESENCE_TTL}` } });
  ctx.waitUntil(caches.default.put(cacheKey, res.clone()));
  return res;
}

// AI crawlers don't run JavaScript, so their visits are reported from here.
// Fast repeat visits: pages point their CSS/JS at /v/<deploy id>/..., which is cached for a year,
// so a returning phone only downloads the small HTML. A new deploy changes the id, so nothing goes stale.
const ASSET_FILE = /^\/v\/([\w-]{1,64})(\/[\w-]+\.(?:js|css))$/;
const deployId = (env) => env.CF_VERSION_METADATA?.id || 'dev';

async function versioned(request, env, url) {
  const m = ASSET_FILE.exec(url.pathname);
  if (!m) return text('Not found', 404);
  const asset = await env.ASSETS.fetch(new Request(new URL(m[2], url), request));
  const res = new Response(asset.body, asset);
  // An old id (a page loaded before a deploy) still gets the file, just not cached for long.
  // Local dev (npm run dev sets DEV) keeps one deploy id across edits, so only cache for a year on the real site.
  if (asset.ok && m[1] === deployId(env) && !env.DEV) res.headers.set('Cache-Control', 'public, max-age=31536000, immutable');
  return res;
}

async function page(request, env, url, view = '') {
  const h = new Headers(request.headers);
  h.delete('if-none-match'); h.delete('if-modified-since'); // the page must carry the current deploy id, never a 304 of an older one
  const asset = await env.ASSETS.fetch(new Request(url, { method: request.method, headers: h }));
  if (!(asset.headers.get('content-type') || '').startsWith('text/html')) return new Response(asset.body, asset);
  const v = '/v/' + deployId(env);
  const local = (a) => ({ element(el) { const u = el.getAttribute(a); if (/^\/[\w-]+\.(?:js|css)$/.test(u)) el.setAttribute(a, v + u); } });
  const cc = request.cf?.country || ''; // read by public/consent.js: decides opt-in vs opt-out analytics by region
  const out = new Response(new HTMLRewriter().on('html', { element(el) { el.setAttribute('data-cc', cc); } })
    .on('link[href]', local('href')).on('script[src]', local('src'))
    // Paint the right screen first (app.js would switch it after load and shift the layout).
    .on('#v-home', { element(el) { if (view) el.setAttribute('hidden', ''); } })
    .on('#v-' + (view || 'none'), { element(el) { el.removeAttribute('hidden'); } })
    .transform(asset).body, asset);
  out.headers.delete('etag');
  return out;
}

const AI_CRAWLERS = /GPTBot|OAI-SearchBot|ChatGPT-User|ClaudeBot|Claude-SearchBot|Claude-User|PerplexityBot|Perplexity-User|Google-Extended|GoogleOther|Applebot-Extended|Amazonbot|Bytespider|CCBot|meta-externalagent|meta-externalfetcher|MistralAI-User|DuckAssistBot|cohere-ai|YouBot/i;
function reportAiCrawler(request, url, ctx) {
  const ua = request.headers.get('user-agent') || '';
  if (!AI_CRAWLERS.test(ua)) return;
  // Sends only the User-Agent and the path: no address, no query string, no cookies.
  ctx.waitUntil(fetch('https://in.crispstats.com/bot', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ k: 'cs_pk_515ddfcbd8a1436280d40040', ua, path: url.pathname }),
  }).then(() => undefined, () => undefined));
}

// CrispStats analytics proxy: /ds2jvn/* -> in.crispstats.com/p/*. Only an allow-list of headers goes out
// (never cookies or authorization), and only an allow-list comes back.
const CS_IN = ['content-type', 'user-agent', 'accept-language', 'referer', 'origin', 'if-none-match'];
const CS_OUT = ['content-type', 'cache-control', 'etag', 'access-control-allow-origin'];
async function crispstats(request, env, url) {
  const target = 'https://in.crispstats.com/p/' + url.pathname.slice('/ds2jvn/'.length) + url.search;
  const headers = new Headers();
  for (const h of CS_IN) { const v = request.headers.get(h); if (v) headers.set(h, v); }
  headers.set('x-forwarded-for', request.headers.get('cf-connecting-ip') || '');
  const cf = request.cf || {};
  if (cf.country && cf.country !== 'XX' && cf.country !== 'T1') headers.set('x-crispstats-country', cf.country);
  if (cf.regionCode) headers.set('x-crispstats-region', cf.regionCode);
  if (cf.city) headers.set('x-crispstats-city', encodeURIComponent(cf.city));
  if (env.CRISPSTATS_PROXY_SECRET) headers.set('x-crispstats-proxy-secret', env.CRISPSTATS_PROXY_SECRET);
  const isScript = request.method === 'GET' && url.pathname.endsWith('.js');
  const res = await fetch(target, {
    method: request.method, headers,
    body: request.method === 'POST' ? request.body : undefined,
    ...(isScript ? { cf: { cacheEverything: true, cacheTtl: 86400 } } : {}),
  });
  const out = new Headers();
  for (const h of CS_OUT) { const v = res.headers.get(h); if (v) out.set(h, v); }
  return new Response(res.body, { status: res.status, headers: out });
}

// Hash of the browser's random id: lets founders block each other without anyone learning the id.
async function tagOf(anon) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('pf:' + anon));
  return [...new Uint8Array(buf).slice(0, 8)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

// Turnstile: the browser solves the widget, we confirm the token with Cloudflare, then hand back a
// short-lived pass signed for this anon id. The lobby only admits sockets carrying a valid pass.
async function verify(request, env) {
  if (request.method === 'GET') return Response.json({ sitekey: env.TURNSTILE_SITEKEY || null });
  if (request.method !== 'POST') return text('Method not allowed', 405);
  if (!env.TURNSTILE_SECRET) return text('Verification not configured', 503);
  let body;
  try { body = await request.json(); } catch { return text('Bad body', 400); }
  const { token, anon } = body || {};
  if (typeof token !== 'string' || token.length > 4096 || !UUID.test(anon || '')) return text('Bad request', 400);
  const form = new FormData();
  form.append('secret', env.TURNSTILE_SECRET);
  form.append('response', token);
  const ip = request.headers.get('CF-Connecting-IP');
  if (ip) form.append('remoteip', ip);
  const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: form });
  const out = await res.json().catch(() => ({}));
  if (!out.success) return Response.json({ ok: false, errors: out['error-codes'] || [] }, { status: 403 });
  const exp = Date.now() + PASS_TTL_MS;
  return Response.json({ ok: true, pass: `${exp}.${await sign(env, anon, exp)}`, exp });
}

async function passOk(env, anon, pass) {
  if (!env.TURNSTILE_SECRET || typeof pass !== 'string') return false;
  const [exp, sig] = pass.split('.');
  if (!(Number(exp) > Date.now()) || !sig) return false;
  const want = await sign(env, anon, exp);
  // Constant-time compare so the signature can't be guessed byte by byte from timing.
  if (want.length !== sig.length) return false;
  let diff = 0;
  for (let i = 0; i < want.length; i++) diff |= want.charCodeAt(i) ^ sig.charCodeAt(i);
  return diff === 0;
}

async function sign(env, anon, exp) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode('pf-pass:' + env.TURNSTILE_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${anon}.${exp}`));
  return [...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

// Accept then close with an app code, so the browser learns *why* (a plain 403 shows up only as 1006).
function closeWith(code, reason) {
  const [client, server] = Object.values(new WebSocketPair());
  server.accept();
  server.close(code, reason);
  return new Response(null, { status: 101, webSocket: client });
}

function text(body, status) {
  return new Response(body, { status });
}

