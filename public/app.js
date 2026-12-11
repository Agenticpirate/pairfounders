import { INTENTS, INDUSTRIES, STAGES, REPORT_REASONS, CARD_FIELDS, SOCIALS, ICONS } from './options.js';
import { face } from './faces.js';

const $ = (id) => document.getElementById(id);
const store = {
  get: (k, d) => { try { return JSON.parse(localStorage.getItem('pf:' + k)) ?? d; } catch { return d; } },
  set: (k, v) => localStorage.setItem('pf:' + k, JSON.stringify(v)),
};
const STARTERS = [
  'What are you building right now?',
  "What's the biggest challenge you're facing this month?",
  'How did you get your first paying customer?',
  'What would you do differently if you started again?',
  'Are you bootstrapping or raising?',
  "What's your current growth channel?",
  'What do you wish you knew before launching?',
];

// Random per-browser id. Never shown to anyone; the server only shares a hash of it so blocks work.
let anon = store.get('anon');
if (!anon) { anon = crypto.randomUUID(); store.set('anon', anon); }
const prefs = store.get('prefs', { intent: 'any', industry: '', stage: '' });
const wsUrl = (path) => `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}${path}`;

// ---------- views ----------
// Each screen has its own address; the worker serves index.html for these paths (src/index.js APP_ROUTES).
const PATHS = { home: '/', setup: '/start', search: '/searching', chat: '/chat', history: '/past-chats' };
const TITLES = {
  home: 'PairFounders: Meet founders. Not strangers.', setup: 'Set up your match · PairFounders',
  search: 'Finding a founder… · PairFounders', chat: 'Chat with a founder · PairFounders', history: 'Past chats · PairFounders',
};
const viewFor = (path) => Object.keys(PATHS).find((k) => PATHS[k] === (path.replace(/\/+$/, '') || '/')) || 'home';
// how: 'push' adds a history entry, 'replace' swaps the current one (e.g. searching → chat), 'none' leaves the URL.
function show(name, how = 'push') {
  if (how !== 'none' && location.pathname !== PATHS[name]) history[how === 'replace' ? 'replaceState' : 'pushState'](null, '', PATHS[name]);
  document.title = TITLES[name];
  for (const v of document.querySelectorAll('.view')) v.hidden = v.id !== 'v-' + name;
  if (name !== 'search') stopSearch();
  if (name === 'home') loadPresence();
  if (name === 'history') renderHistory();
  window.scrollTo(0, 0);
}
document.addEventListener('click', (e) => {
  const pick = e.target.closest('[data-intent]');
  if (pick) { // one-tap start from the home page: returning founders skip setup entirely
    prefs.intent = pick.dataset.intent;
    store.set('prefs', prefs);
    for (const c of document.querySelectorAll('.chips[data-field="intent"] .chip')) c.setAttribute('aria-checked', String(c.dataset.value === prefs.intent));
    return store.get('adult') ? startSearch() : show('setup');
  }
  const hashLink = e.target.closest('a[href^="/#"]:not([data-go])');
  if (hashLink && $('v-home').hidden && !e.metaKey && !e.ctrlKey) { // nav links to a home section from another screen
    e.preventDefault();
    if (chat) leaveRoom();
    show('home');
    history.replaceState(null, '', hashLink.getAttribute('href'));
    document.getElementById(hashLink.hash.slice(1))?.scrollIntoView();
    return;
  }
  const go = e.target.closest('[data-go]');
  if (!go) return;
  e.preventDefault(); // footer links carry a real href for no-JS, but switch views in place
  if (chat) leaveRoom();
  show(go.dataset.go);
});
$('theme').onclick = () => {
  const t = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = t;
  localStorage.setItem('pf:theme', t);
};

function toast(text) {
  const el = $('toast');
  el.textContent = text; el.hidden = false;
  clearTimeout(toast.t); toast.t = setTimeout(() => { el.hidden = true; }, 3200);
}

// ---------- presence (real numbers only) ----------
async function loadPresence() {
  const el = $('presence'), label = el.lastElementChild;
  try {
    const { searching, today } = await (await fetch('/api/presence')).json();
    el.classList.toggle('quiet', !searching);
    label.textContent = searching ? `${searching} founder${searching === 1 ? '' : 's'} searching right now`
      : today ? `${today} conversation${today === 1 ? '' : 's'} started today`
      : 'Be the first founder online today';
  } catch { label.textContent = 'Founders online now'; el.classList.add('quiet'); }
}

// ---------- setup ----------
function chips(field, options) {
  const box = document.querySelector(`.chips[data-field="${field}"]`);
  for (const [value, label] of Object.entries(options)) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'chip'; b.textContent = label; b.dataset.value = value;
    b.setAttribute('role', 'radio');
    b.setAttribute('aria-checked', String(prefs[field] === value));
    b.onclick = () => {
      const on = prefs[field] !== value || field === 'intent';
      prefs[field] = on ? value : (field === 'intent' ? 'any' : '');
      for (const c of box.children) c.setAttribute('aria-checked', 'false');
      if (on) b.setAttribute('aria-checked', 'true');
      store.set('prefs', prefs);
    };
    box.append(b);
  }
}
chips('intent', INTENTS); chips('industry', INDUSTRIES); chips('stage', STAGES);
$('age').checked = !!store.get('adult');
// Socials entered here are only kept on this device; they prefill the in-chat share.
buildCardFields($('setup-socials'), ['name', ...SOCIALS]);
$('setup-socials').addEventListener('input', () => saveCardFrom($('setup-socials')));
$('setup').onsubmit = (e) => {
  e.preventDefault();
  saveCardFrom($('setup-socials'));
  store.set('adult', true);
  startSearch();
};

// ---------- search ----------
let lobby = null, searchStart = 0, searchTimer = 0;
const avoidList = () => [...new Set([...store.get('blocked', []), ...store.get('recent', [])])].slice(-100);

// ---------- human check (Cloudflare Turnstile) ----------
// One check per browser every few hours. The server signs a pass for this anon id; the lobby refuses sockets without it.
const passValid = () => (store.get('pass')?.exp || 0) > Date.now() + 60000;
let tsScript = null, tsWidget = null, rejected = 0;
const loadTurnstile = () => tsScript ||= new Promise((ok, fail) => {
  const el = document.createElement('script');
  el.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
  el.async = true; el.onload = ok; el.onerror = () => { tsScript = null; fail(); };
  document.head.append(el);
});
function hideCheck() {
  if (tsWidget !== null) window.turnstile?.remove(tsWidget);
  tsWidget = null; $('ts').hidden = true;
}
async function humanCheck(then) {
  clearInterval(searchPanel.t); $('search-panel').hidden = true; $('search-timer').hidden = true;
  $('search-title').textContent = 'Quick check';
  $('search-status').textContent = 'Confirming you are a person keeps bots out of the founder pool.';
  const err = (t) => { $('ts-error').textContent = t; $('ts-error').hidden = false; };
  $('ts-error').hidden = true;
  let sitekey;
  try {
    ({ sitekey } = await (await fetch('/api/verify')).json());
    if (!sitekey) return err('Verification is not set up on this server yet.');
    await loadTurnstile();
  } catch { return err('Could not load the check. Check your connection and try again.'); }
  if ($('v-search').hidden) return; // cancelled while loading
  hideCheck(); $('ts').hidden = false;
  tsWidget = window.turnstile.render('#ts', {
    sitekey,
    theme: document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light',
    action: 'match',
    callback: async (token) => {
      const res = await fetch('/api/verify', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token, anon }) }).catch(() => null);
      const out = await res?.json().catch(() => null);
      if (!out?.ok) { window.turnstile.reset(tsWidget); return err('That check didn\'t go through. Please try again.'); }
      store.set('pass', { v: out.pass, exp: out.exp });
      hideCheck();
      then();
    },
    'error-callback': () => err('The check failed to load. Refresh the page and try again.'),
    'expired-callback': () => window.turnstile.reset(tsWidget),
  });
}

function startSearch(attempt = 0) {
  show('search');
  $('search-hint').hidden = true;
  if (!passValid()) return humanCheck(() => startSearch());
  hideCheck(); $('ts-error').hidden = true;
  $('search-title').textContent = 'Finding a founder…';
  searchStart ||= Date.now();
  searchPanel();
  const q = new URLSearchParams({ anon, pass: store.get('pass').v, intent: prefs.intent, industry: prefs.industry, stage: prefs.stage, avoid: avoidList().join(',') });
  const ws = lobby = new WebSocket(wsUrl('/api/lobby?' + q));
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.t === 'waiting') {
      const others = m.searching - 1;
      $('search-status').textContent = others > 0
        ? `${others} other founder${others === 1 ? '' : 's'} searching. Looking for a good fit…`
        : 'You\'re the only founder searching right now.';
    } else if (m.t === 'matched') {
      lobby = null; searchStart = 0;
      openRoom({ room: m.room, key: m.key, since: 0 });
    }
  };
  ws.onclose = (e) => {
    if (lobby !== ws) return; // cancelled or matched
    if (e.code === 4401) { // pass missing, expired or signed with an old key: check again (twice at most, never in a loop)
      lobby = null; localStorage.removeItem('pf:pass');
      if (++rejected > 2) { $('search-title').textContent = 'Something went wrong'; $('search-status').textContent = 'We couldn\'t confirm your check. Refresh the page and try again.'; return; }
      return startSearch();
    }
    rejected = 0;
    // Bounded retry with jitter so a lobby restart doesn't cause a thundering herd.
    $('search-status').textContent = 'Reconnecting…';
    const delay = Math.min(15000, 500 * 2 ** attempt) * (0.5 + Math.random());
    searchTimer = setTimeout(() => startSearch(attempt + 1), delay);
  };
  clearInterval(startSearch.hint);
  startSearch.hint = setInterval(() => { if (Date.now() - searchStart > 30000) $('search-hint').hidden = false; }, 1000);
}
// What we're matching on (the user's own picks), a live wait timer and a rotating tip.
const TIPS = [
  'Have a one-line pitch ready: what you build and for whom.',
  'Ask one specific question. Specific questions get useful answers.',
  'Use “Next founder” any time if it isn\'t a fit. No hard feelings.',
  'Share your socials only if the conversation clicks.',
];
function searchPanel() {
  const chip = (k, v) => { const li = document.createElement('li'); const b = document.createElement('b'); b.textContent = k; li.append(b, ' ', v); return li; };
  $('search-chips').replaceChildren(
    chip('Goal', prefs.intent !== 'any' ? INTENTS[prefs.intent] : 'Any'),
    chip('Building', INDUSTRIES[prefs.industry] || 'Any'),
    chip('Stage', STAGES[prefs.stage] || 'Any'));
  $('search-panel').hidden = false; $('search-timer').hidden = false;
  let tip = Math.floor(Math.random() * TIPS.length);
  const tick = () => {
    const s = Math.floor((Date.now() - searchStart) / 1000);
    $('search-elapsed').textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    if (s % 6 === 0 || !$('search-tip').textContent) $('search-tip').textContent = TIPS[tip++ % TIPS.length];
  };
  clearInterval(searchPanel.t); tick(); searchPanel.t = setInterval(tick, 1000);
}
function stopSearch() {
  clearInterval(searchPanel.t); $('search-panel').hidden = true; $('search-timer').hidden = true;
  hideCheck();
  clearTimeout(searchTimer); clearInterval(startSearch.hint);
  const ws = lobby; lobby = null; searchStart = 0;
  ws?.close(1000);
}
$('cancel').onclick = () => show('home');

// ---------- chat ----------
let chat = null; // { room, key, since, ws, peerTag, ended, pending: Map, attempt }

function openRoom(session) {
  chat = { ...session, pending: new Map(), attempt: 0, ended: false };
  sessionStorage.setItem('pf:room', JSON.stringify({ room: chat.room, key: chat.key }));
  show('chat', 'replace'); // back from a chat goes to setup, not to the finished search
  $('log').replaceChildren(starterEl());
  $('ended').hidden = true; $('composer').hidden = false; $('actions').hidden = false;
  $('peer-meta').textContent = '';
  $('peer-flag').hidden = true;
  $('exchange').textContent = '⇄ Share socials';
  setStatus('wait', 'Connecting');
  connectRoom();
  $('input').focus();
}

function connectRoom() {
  const c = chat;
  const ws = c.ws = new WebSocket(wsUrl(`/api/room/${c.room}?key=${c.key}&since=${c.since}`));
  ws.onopen = () => { c.attempt = 0; };
  ws.onmessage = (e) => onRoomEvent(c, JSON.parse(e.data));
  ws.onclose = () => {
    if (chat !== c || c.ended) return;
    if (c.attempt > 8) return endedUI('Lost connection to this conversation.');
    setStatus('wait', 'Reconnecting');
    const delay = Math.min(10000, 400 * 2 ** c.attempt++) * (0.5 + Math.random());
    c.retry = setTimeout(connectRoom, delay);
  };
}

function onRoomEvent(c, m) {
  if (chat !== c) return;
  switch (m.t) {
    case 'ready': {
      c.peerTag = m.peerTag;
      const recent = store.get('recent', []).filter((t) => t !== m.peerTag);
      store.set('recent', [...recent, m.peerTag].slice(-20)); // don't re-pair with the same founder right away
      const p = m.peer;
      $('peer-meta').textContent = [INDUSTRIES[p.industry], STAGES[p.stage], p.intent !== 'any' && INTENTS[p.intent]].filter(Boolean).join(' · ') || 'Founder';
      if (p.intent === prefs.intent && p.intent !== 'any') sys(`You both chose “${INTENTS[p.intent]}”.`);
      for (const h of m.history) addMsg(h);
      peerOnline(m.peerOnline);
      const place = countryLabel(p.country);
      $('peer-flag').textContent = place; $('peer-flag').hidden = !place;
      remember(c.room, { meta: $('peer-meta').textContent, country: p.country || '' });
      if (m.exchange.card) showCard(m.exchange.card);
      else if (m.shared) showCard(m.shared, true);
      if (!m.exchange.card && m.exchange.theirs && !m.exchange.mine) offerReceived();
      else if (!m.exchange.card && !m.exchange.mine && !m.gave && !c.nudged) socialsNudge(c);
      for (const p of c.pending.values()) send({ t: 'msg', id: p.id, text: p.text }); // resend unacked after reconnect
      break;
    }
    case 'msg': c.since = Math.max(c.since, m.seq); if (!m.mine) $('typing').hidden = true; addMsg(m); break;
    case 'peer': peerOnline(m.online); break;
    case 'typing': $('typing').hidden = !m.on; clearTimeout(c.typingT); if (m.on) c.typingT = setTimeout(() => { $('typing').hidden = true; }, 6000); break;
    case 'offer_sent': clearPrompts('.nudge-bar'); sys('Profile offer sent. It will be revealed only if they share too.'); break;
    case 'offer_received': offerReceived(); break;
    case 'shared': showCard(m.card, true); break;
    case 'share_sent': clearPrompts('.nudge-bar'); sys('You shared your socials. They can reconnect with you any time.'); break;
    case 'offer_withdrawn': sys('The founder withdrew their profile offer.'); document.querySelector('.card.offer')?.remove(); break;
    case 'offer_declined': sys('The founder declined to exchange profiles.'); break;
    case 'offer_cleared': break;
    case 'reveal': clearPrompts(); showCard(m.card); break;
    case 'reported': toast('Report sent. Thank you.'); break;
    case 'ended':
      endedUI(m.by === 'you' ? 'You ended the conversation.'
        : m.reason === 'timeout' ? 'The founder disconnected.' : 'The founder left the conversation.');
      break;
    case 'error':
      if (m.code === 'rate_limited' && m.id) { toast('Slow down a little.'); failMsg(m.id); }
      else if (m.code === 'too_many_offers') toast('You can offer a profile exchange 3 times per conversation.');
      else if (m.code === 'ended') endedUI('This conversation has ended.');
      break;
  }
}

function send(obj) {
  if (chat?.ws?.readyState === WebSocket.OPEN) { chat.ws.send(JSON.stringify(obj)); return true; }
  return false;
}

function setStatus(s, text) {
  const el = $('peer-status');
  el.dataset.s = s; el.lastElementChild.textContent = text;
}
function peerOnline(on) { setStatus(on ? 'on' : 'off', on ? 'Connected' : 'Founder disconnected'); }

function starterEl() {
  const box = document.createElement('div');
  box.className = 'starter';
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = STARTERS[Math.floor(Math.random() * STARTERS.length)];
  b.onclick = () => { $('input').value = b.textContent; $('input').focus(); };
  const mark = document.createElement('span'); mark.className = 'starter-mark'; mark.textContent = '👋';
  mark.setAttribute('aria-hidden', 'true');
  const h = document.createElement('p'); h.className = 'starter-title'; h.textContent = 'You’re connected';
  const sub = document.createElement('p'); sub.className = 'starter-sub'; sub.textContent = 'Need an opener?';
  box.append(mark, h, sub, b);
  return box;
}

function sys(text) {
  const p = document.createElement('p');
  p.className = 'sys'; p.textContent = text;
  appendLog(p);
}

function appendLog(el) {
  const log = $('log');
  const atBottom = log.scrollHeight - log.scrollTop - log.clientHeight < 80;
  log.append(el);
  if (atBottom || el.classList.contains('mine')) log.scrollTop = log.scrollHeight;
  while (log.children.length > 400) log.children[1].remove(); // bound DOM growth on long chats
}

function founderAvatar() {
  const span = document.createElement('span');
  span.className = 'av av-founder';
  span.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><use href="#founder"/></svg>'; // static markup, no user data
  return span;
}

function addMsg(m) {
  const existing = document.querySelector(`.msg[data-id="${CSS.escape(m.id)}"]`);
  if (existing) { // ack for our own optimistic bubble, or a duplicate after resync
    existing.classList.remove('pending', 'failed');
    chat.pending.delete(m.id);
    return;
  }
  const ts = m.ts || Date.now();
  const from = m.mine ? 'me' : 'peer';
  const prev = [...$('log').querySelectorAll('.msg')].pop();
  const el = document.createElement('div');
  el.className = 'msg' + (m.mine ? ' mine' : '') + (m.seq ? '' : ' pending');
  el.dataset.id = m.id; el.dataset.from = from; el.dataset.ts = ts;
  // Group consecutive messages from the same person within 2 minutes under one name/time row.
  if (prev?.dataset.from === from && ts - Number(prev.dataset.ts) < 120000 && prev.nextElementSibling === null) {
    el.classList.add('cont');
  } else {
    const by = document.createElement('p');
    by.className = 'by';
    if (!m.mine) by.append(founderAvatar());
    const t = document.createElement('time');
    t.textContent = new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    by.append(m.mine ? 'You' : 'Founder', t);
    el.append(by);
  }
  const bubble = document.createElement('div');
  bubble.className = 'bubble';
  bubble.textContent = m.text; // plain text only: never HTML
  el.append(bubble);
  appendLog(el);
}
function failMsg(id) {
  document.querySelector(`.msg[data-id="${CSS.escape(id)}"]`)?.classList.add('failed');
  chat?.pending.delete(id);
}

const input = $('input');
input.addEventListener('input', () => {
  input.style.height = 'auto'; input.style.height = input.scrollHeight + 'px';
  const now = Date.now();
  if (now - (input.lastTyping || 0) > 2500) { input.lastTyping = now; send({ t: 'typing', on: true }); }
});
input.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); $('composer').requestSubmit(); }
});
$('composer').onsubmit = (e) => {
  e.preventDefault();
  const text = input.value.trim();
  if (!text || !chat || chat.ended) return;
  const m = { id: crypto.randomUUID(), text, mine: true };
  chat.pending.set(m.id, m);
  addMsg(m);
  send({ t: 'msg', id: m.id, text });
  send({ t: 'typing', on: false }); input.lastTyping = 0;
  input.value = ''; input.style.height = 'auto';
};

function endedUI(text) {
  if (!chat) return;
  chat.ended = true;
  clearTimeout(chat.retry);
  sessionStorage.removeItem('pf:room');
  $('ended-text').textContent = text;
  $('ended').hidden = false; $('composer').hidden = true; $('actions').hidden = true; $('typing').hidden = true;
  clearPrompts(); // sharing is no longer possible
  setStatus('off', 'Ended');
  $('again').focus();
}

function leaveRoom() {
  if (!chat) return;
  if (!chat.ended) send({ t: 'leave' });
  clearTimeout(chat.retry);
  chat.ended = true;
  chat.ws?.close(1000);
  sessionStorage.removeItem('pf:room');
  chat = null;
}

// Emoji picker: a short, founder-friendly set; inserts at the cursor.
const EMOJI = ['👋','😀','😂','🙂','😅','🤔','🙌','👏','👍','👎','🙏','💪','🔥','🚀','💡','🎯','✅','❌','⚡','📈','📉','💰','💸','🧠','🛠️','💻','📱','🤝','🎉','❤️','👀','😬','😴','☕','🌍','⭐'];
{
  const pop = $('emoji-pop'), btn = $('emoji-btn'), input = $('input');
  pop.append(...EMOJI.map((e) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = e; b.setAttribute('aria-label', e); return b; }));
  const toggle = (open) => { pop.hidden = !open; btn.setAttribute('aria-expanded', String(open)); };
  btn.onclick = () => toggle(pop.hidden);
  pop.onclick = (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (input.value.length + b.textContent.length > input.maxLength) return;
    input.setRangeText(b.textContent, input.selectionStart, input.selectionEnd, 'end');
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.focus();
  };
  document.addEventListener('click', (e) => { if (!pop.hidden && !e.target.closest('.emoji')) toggle(false); });
  $('composer').addEventListener('submit', () => toggle(false));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !pop.hidden) { toggle(false); btn.focus(); } });
}
const stamp = (d = new Date()) => [d.getFullYear(), d.getMonth() + 1, d.getDate(), d.getHours(), d.getMinutes()].map((n) => String(n).padStart(2, '0')).join('-'); // local time
// Export: builds a plain-text transcript from what is on screen, entirely in the browser.
function exportChat() {
  const meta = $('peer-meta').textContent, flag = $('peer-flag');
  const lines = [
    'PairFounders conversation',
    `Exported ${new Date().toLocaleString()}`,
    `With: Anonymous founder${meta ? ` (${meta})` : ''}${flag.hidden ? '' : ` · ${flag.textContent.trim()}`}`,
    '',
  ];
  for (const m of $('log').querySelectorAll('.msg')) {
    const ts = new Date(Number(m.dataset.ts));
    const who = m.dataset.from === 'me' ? 'You' : 'Founder';
    lines.push(`[${ts.toLocaleString([], { dateStyle: 'short', timeStyle: 'short' })}] ${who}: ${m.querySelector('.bubble')?.textContent ?? ''}`);
  }
  if (lines.length === 4) lines.push('(No messages yet.)');
  const url = URL.createObjectURL(new Blob([lines.join('\n') + '\n'], { type: 'text/plain;charset=utf-8' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: `pairfounders-chat-${stamp()}.txt` });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
$('export').onclick = exportChat;

// Branded screenshot of the conversation, drawn on a canvas (no DOM capture library needed).
// shortcut: draws only the last 40 messages so the canvas stays under browser size limits; add paging if users need longer chats.
async function chatImage() {
  const dark = document.documentElement.dataset.theme === 'dark';
  const C = dark
    ? { bg: '#171A15', card: '#20231B', line: '#2E3329', ink: '#F7F7EF', muted: '#9CA092', peer: '#262A22', lime: '#D0F35A', limeInk: '#171A15' }
    : { bg: '#F7F7EF', card: '#FFFFFF', line: '#E3E5DA', ink: '#20231B', muted: '#686C60', peer: '#F1F2EA', lime: '#D0F35A', limeInk: '#171A15' };
  const W = 640, P = 28, S = 2, bodyFont = '15px system-ui, -apple-system, "Segoe UI", sans-serif';
  const all = [...$('log').querySelectorAll('.msg')];
  const msgs = all.slice(-40).map((m) => ({ mine: m.dataset.from === 'me', ts: Number(m.dataset.ts), text: m.querySelector('.bubble')?.textContent ?? '' }));
  const logo = new Image(); logo.src = dark ? '/icon-dark.svg' : '/icon-light.svg';
  await logo.decode().catch(() => {});
  await document.fonts?.ready;

  const cv = document.createElement('canvas'), ctx = cv.getContext('2d');
  const wrap = (text, max) => {
    ctx.font = bodyFont;
    const out = [];
    for (const para of text.split('\n')) {
      let line = '';
      for (const word of para.split(/(\s+)/)) {
        if (ctx.measureText(line + word).width <= max) { line += word; continue; }
        if (line.trim()) out.push(line.trimEnd());
        line = word.trimStart();
        while (ctx.measureText(line).width > max) { // very long word or link: break by character
          let i = line.length; while (i > 1 && ctx.measureText(line.slice(0, i)).width > max) i--;
          out.push(line.slice(0, i)); line = line.slice(i);
        }
      }
      out.push(line);
    }
    return out;
  };
  const maxBubble = Math.round((W - P * 2) * 0.78), LH = 21;
  const laid = msgs.map((m) => {
    const lines = wrap(m.text, maxBubble - 26);
    ctx.font = bodyFont;
    const w = Math.min(maxBubble, Math.max(...lines.map((l) => ctx.measureText(l).width)) + 26);
    return { ...m, lines, w, h: lines.length * LH + 18 };
  });
  const headH = 96, metaH = 44, footH = 54;
  const listH = laid.reduce((s, m) => s + m.h + 26, 0) + (all.length > msgs.length ? 26 : 0) + 12;
  const H = headH + metaH + Math.max(listH, 60) + footH;
  cv.width = W * S; cv.height = H * S; ctx.scale(S, S);

  const rr = (x, y, w, h, r) => { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); };
  ctx.fillStyle = C.bg; ctx.fillRect(0, 0, W, H);
  rr(12, 12, W - 24, H - 24, 20); ctx.fillStyle = C.card; ctx.fill(); ctx.strokeStyle = C.line; ctx.lineWidth = 1; ctx.stroke();
  // brand header
  if (logo.naturalWidth) ctx.drawImage(logo, P + 4, 30, 44, 44);
  ctx.fillStyle = C.ink; ctx.font = '700 21px "Plus Jakarta Sans", system-ui, sans-serif'; ctx.textBaseline = 'alphabetic';
  ctx.fillText('PairFounders', P + 60, 50);
  ctx.fillStyle = C.muted; ctx.font = '13px system-ui, sans-serif';
  ctx.fillText('Meet founders. Not strangers.', P + 60, 69);
  ctx.textAlign = 'right';
  ctx.fillText(new Date().toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' }), W - P - 4, 50);
  ctx.textAlign = 'left';
  ctx.fillStyle = C.line; ctx.fillRect(P, headH, W - P * 2, 1);
  // who
  const flag = $('peer-flag'), meta = $('peer-meta').textContent;
  ctx.fillStyle = C.ink; ctx.font = '600 14px system-ui, sans-serif';
  ctx.fillText(`Anonymous founder${flag.hidden ? '' : '  ' + flag.textContent.trim()}`, P + 4, headH + 28);
  if (meta) { ctx.fillStyle = C.muted; ctx.font = '13px system-ui, sans-serif'; ctx.textAlign = 'right'; ctx.fillText(meta, W - P - 4, headH + 28); ctx.textAlign = 'left'; }
  // messages
  let y = headH + metaH + 8;
  if (all.length > msgs.length) { ctx.fillStyle = C.muted; ctx.font = '12px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.fillText(`${all.length - msgs.length} earlier messages not shown`, W / 2, y + 12); ctx.textAlign = 'left'; y += 26; }
  if (!laid.length) { ctx.fillStyle = C.muted; ctx.font = '14px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.fillText('No messages yet', W / 2, y + 30); ctx.textAlign = 'left'; }
  for (const m of laid) {
    const x = m.mine ? W - P - 4 - m.w : P + 4;
    ctx.fillStyle = C.muted; ctx.font = '600 11.5px system-ui, sans-serif';
    ctx.textAlign = m.mine ? 'right' : 'left';
    ctx.fillText(`${m.mine ? 'You' : 'Founder'} · ${new Date(m.ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`, m.mine ? W - P - 4 : P + 4, y + 13);
    ctx.textAlign = 'left';
    y += 22;
    rr(x, y, m.w, m.h, 12); ctx.fillStyle = m.mine ? C.lime : C.peer; ctx.fill();
    if (!m.mine) { ctx.strokeStyle = C.line; ctx.stroke(); }
    ctx.fillStyle = m.mine ? C.limeInk : C.ink; ctx.font = bodyFont;
    m.lines.forEach((l, i) => ctx.fillText(l, x + 13, y + 9 + 15 + i * LH));
    y += m.h + 4;
  }
  // footer
  ctx.fillStyle = C.line; ctx.fillRect(P, H - footH - 4, W - P * 2, 1);
  ctx.fillStyle = C.muted; ctx.font = '12px system-ui, sans-serif'; ctx.textAlign = 'center';
  ctx.fillText(`Anonymous founder chat on ${location.host}`, W / 2, H - footH / 2 - 2);
  return new Promise((res, rej) => cv.toBlob((b) => (b ? res(b) : rej(new Error('render failed'))), 'image/png'));
}
function saveBlob(blob) {
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: `pairfounders-chat-${stamp()}.png` });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
$('snap').onclick = async () => {
  const png = chatImage();
  try {
    // Pass the promise straight in: Safari only allows clipboard writes started inside the click.
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]);
    toast('Screenshot copied. Paste it anywhere.');
  } catch {
    saveBlob(await png); toast('Your browser blocked copying, so the screenshot was downloaded.');
  }
};
$('snap-dl').onclick = async () => { saveBlob(await chatImage()); toast('Screenshot saved.'); };
$('export-ended').onclick = exportChat;

// "More" menu: close it after picking an action or tapping elsewhere.
document.addEventListener('click', (e) => {
  const menu = document.querySelector('details.more[open]');
  if (menu && (!menu.contains(e.target) || e.target.closest('.more-menu button'))) menu.open = false;
});
$('end').onclick = () => send({ t: 'leave' }) || endedUI('You ended the conversation.');
$('next').onclick = () => { leaveRoom(); startSearch(); };
$('again').onclick = () => { leaveRoom(); startSearch(); };
$('block').onclick = () => {
  if (!chat?.peerTag || !confirm('Block this founder? The conversation ends and you won\'t be paired again on this browser.')) return;
  store.set('blocked', [...store.get('blocked', []), chat.peerTag].slice(-100));
  send({ t: 'leave' });
  toast('Blocked.');
};

// ---------- report ----------
for (const [v, l] of Object.entries(REPORT_REASONS)) $('reason').add(new Option(l, v));
$('report').onclick = () => openDialog('d-report');
$('d-report').onclose = () => {
  if ($('d-report').returnValue !== 'report' || !chat) return;
  if (chat.peerTag) store.set('blocked', [...store.get('blocked', []), chat.peerTag].slice(-100));
  if (!send({ t: 'report', reason: $('reason').value, includeExcerpt: $('excerpt').checked })) toast('Not connected. Try again in a moment.');
};

// ---------- profile exchange ----------
function savedCard() { return store.get('card', {}); }
function icon(f) {
  const [kind, d] = ICONS[f] || ICONS.website;
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', `ic ic-${kind} brand-${f}`);
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path'); path.setAttribute('d', d);
  svg.append(path);
  return svg;
}

function buildCardFields(box, fields = Object.keys(CARD_FIELDS)) {
  const card = savedCard();
  for (const f of fields) {
    const lab = document.createElement('label');
    lab.className = 'field field-ic';
    lab.append(icon(f));
    const i = document.createElement('input');
    i.setAttribute('aria-label', CARD_FIELDS[f]);
    i.name = f; i.maxLength = 200; i.autocomplete = 'off';
    i.type = f === 'email' ? 'email' : 'text';
    i.placeholder = { name: 'Your name', website: 'yourstartup.com', x: 'x.com/you', linkedin: 'linkedin.com/in/you', github: 'github.com/you' }[f] || '';
    i.value = card[f] || '';
    lab.append(i);
    box.append(lab);
  }
}
// Merge the inputs of one form into the saved card; an emptied field is removed.
function saveCardFrom(box) {
  const card = savedCard();
  for (const i of box.querySelectorAll('input')) { const v = i.value.trim(); if (v) card[i.name] = v; else delete card[i.name]; }
  store.set('card', card);
}
buildCardFields($('card-fields'));
$('exchange').onclick = () => {
  const shown = document.querySelector('.card.revealed');
  if (shown) return shown.scrollIntoView({ behavior: 'smooth', block: 'center' });
  openDialog('d-exchange');
};
function openDialog(id) {
  if (id === 'd-exchange') for (const i of $('card-fields').querySelectorAll('input')) i.value = savedCard()[i.name] || '';
  $(id).returnValue = ''; $(id).showModal();
} // Escape keeps the old returnValue otherwise
$('d-exchange').onclose = () => {
  const how = $('d-exchange').returnValue;
  if (!['share', 'direct'].includes(how) || !chat) return;
  const card = Object.fromEntries([...$('card-form').querySelectorAll('input')].map((i) => [i.name, i.value.trim()]).filter(([, v]) => v));
  if (!Object.keys(card).length) return toast('Add at least one field to share.');
  saveCardFrom($('card-fields')); // remembered on this device only, to prefill next time
  if (!send({ t: how === 'direct' ? 'share' : 'offer', card })) toast('Not connected. Try again in a moment.');
};
// One-way: the founder chose to hand over their own links now. The other side's links stay private.
function shareDirect() {
  const card = savedCard();
  if (!Object.keys(card).length) return openDialog('d-exchange');
  if (!send({ t: 'share', card })) toast('Not connected. Try again in a moment.');
}
// One tap when socials are already saved; the server still reveals nothing until both have offered.
function shareSaved() {
  const card = savedCard();
  if (!Object.keys(card).length) return openDialog('d-exchange');
  if (!send({ t: 'offer', card })) toast('Not connected. Try again in a moment.');
}
function hasSaved() { return Object.keys(savedCard()).length > 0; }

function socialsNudge(c) {
  c.nudged = true;
  const el = document.createElement('div');
  el.className = 'nudge-bar';
  el.innerHTML = '<span class="nudge-ics" aria-hidden="true"></span><p><b>Share socials to reconnect later</b><span>Optional · links stay in Past chats</span></p><div class="nudge-acts"><button class="btn btn-primary btn-sm" type="button"></button><button class="btn btn-secondary btn-sm" type="button">If they share too</button><button class="nudge-x" type="button" aria-label="Not now">×</button></div>';
  el.querySelector('.nudge-ics').append(...['x', 'linkedin-in', 'github'].map(icon));
  const [now, mutual, no] = el.querySelectorAll('button');
  now.textContent = hasSaved() ? 'Share now' : 'Add & share';
  now.onclick = shareDirect;
  mutual.onclick = shareSaved;
  no.onclick = () => el.remove();
  appendLog(el);
}

const clearPrompts = (sel = '.card.offer, .nudge-bar') => document.querySelectorAll(sel).forEach((el) => el.remove());
function offerReceived() {
  clearPrompts(); // their offer replaces our own nudge
  const el = document.createElement('div');
  el.className = 'card offer';
  el.innerHTML = '<h3>The founder wants to swap socials</h3><p class="muted small">Nothing is revealed until you share yours too.</p><div class="row"><button class="cta" type="button"></button><button class="ghost" type="button">Decline</button></div>';
  const [ok, no] = el.querySelectorAll('button');
  ok.textContent = hasSaved() ? 'Share mine back' : 'Choose what to share';
  ok.onclick = shareSaved;
  no.onclick = () => { send({ t: 'decline' }); el.remove(); };
  appendLog(el);
}

function cardList(card) {
  const dl = document.createElement('dl');
  for (const [f, v] of Object.entries(card)) {
    if (!CARD_FIELDS[f]) continue;
    const dt = document.createElement('dt'); dt.title = CARD_FIELDS[f];
    const sr = document.createElement('span'); sr.className = 'sr'; sr.textContent = CARD_FIELDS[f];
    dt.append(icon(f), sr);
    const dd = document.createElement('dd');
    if (/^https?:\/\//.test(v)) {
      const a = document.createElement('a');
      a.href = v; a.textContent = v.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');
      a.target = '_blank'; a.rel = 'noopener noreferrer nofollow ugc';
      dd.append(a);
    } else dd.textContent = v;
    dl.append(dt, dd);
  }
  return dl;
}

function showCard(card, oneWay = false) {
  document.querySelector('.card.revealed')?.remove();
  const el = document.createElement('div');
  el.className = 'card revealed';
  const h = document.createElement('h3'); h.textContent = oneWay ? 'They shared their socials with you. Saved to Past chats.' : 'Socials exchanged. Saved to Past chats.';
  el.append(h, cardList(card));
  appendLog(el);
  $('exchange').textContent = '⇄ Their socials';
  if (chat) remember(chat.room, { card });
}

// "IN" -> "🇮🇳 India". Flags are emoji: Windows shows the two letters instead of a flag.
const regionNames = new Intl.DisplayNames(undefined, { type: 'region' });
function countryLabel(cc) {
  if (!/^[A-Z]{2}$/.test(cc || '')) return '';
  let name = cc; try { name = regionNames.of(cc); } catch {}
  return String.fromCodePoint(...[...cc].map((ch) => 0x1F1A5 + ch.charCodeAt(0))) + ' ' + name;
}

// ---------- past chats (this browser only) ----------
const HISTORY_MAX = 50;
function remember(room, patch) {
  const list = store.get('history', []);
  const i = list.findIndex((h) => h.room === room);
  const entry = { ...(i >= 0 ? list[i] : { room, at: Date.now(), intent: prefs.intent, card: null }), ...patch };
  if (i >= 0) list[i] = entry; else list.unshift(entry);
  store.set('history', list.slice(0, HISTORY_MAX));
}
function renderHistory() {
  const list = store.get('history', []);
  $('history-empty').hidden = list.length > 0;
  $('history-clear').hidden = !list.length;
  $('history-list').replaceChildren(...list.map((h) => {
    const li = document.createElement('li');
    li.className = 'past' + (h.card ? ' has-card' : '');
    const top = document.createElement('div'); top.className = 'past-top';
    const who = document.createElement('b'); who.textContent = h.card?.name || 'Anonymous founder';
    const when = document.createElement('time'); when.dateTime = new Date(h.at).toISOString();
    when.textContent = new Date(h.at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
    const place = countryLabel(h.country);
    if (place) { const f = document.createElement('span'); f.className = 'flag'; f.textContent = place; who.append(' ', f); }
    top.append(who, when);
    const meta = document.createElement('p'); meta.className = 'muted small'; meta.textContent = h.meta || 'Founder';
    li.append(top, meta);
    if (h.card) li.append(cardList(h.card));
    else { const n = document.createElement('p'); n.className = 'muted small past-none'; n.textContent = 'Socials weren\'t exchanged in this chat.'; li.append(n); }
    return li;
  }));
}
$('history-clear').onclick = () => {
  if (!confirm('Clear all past chats from this browser? This can\'t be undone.')) return;
  store.set('history', []);
  renderHistory();
};

// ---------- home motion ----------
// Topic ribbon on the home page: wrap the list with a hidden copy so the CSS loop has no gap.
{
  const list = document.querySelector('.purpose-topics'), track = document.createElement('div');
  const copy = list.cloneNode(true); copy.setAttribute('aria-hidden', 'true'); copy.removeAttribute('aria-label');
  track.className = 'purpose-track'; list.replaceWith(track); track.append(list, copy);
}

// Hero crowd: illustrated faces (drawn in faces.js, not real people) floating at three depths.
{
  const crowd = $('crowd'), hero = crowd.closest('.hero');
  let seed = 11; const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  const DEPTHS = [ // [count, min size, max size, scroll parallax]
    [3, 72, 90, 0.55], [14, 42, 58, 0.28], [11, 24, 34, 0.12],
  ];
  const FLAGS = ['🇮🇳', '🇺🇸', '🇧🇷', '🇩🇪', '🇯🇵', '🇬🇧', '🇳🇬', '🇫🇷'];
  const placed = [];
  const spot = (size) => { // left and right bands only, clear of the text column; keep faces apart
    for (let t = 0; t < 300; t++) {
      const x = rnd() < 0.5 ? 1.5 + rnd() * 18 : 80.5 + rnd() * 18, y = 4 + rnd() * 90;
      if (placed.every((q) => Math.hypot((q.x - x) * 11.6, (q.y - y) * 8.6) > (q.size + size) * 0.62)) return { x, y };
    }
    return null;
  };
  let n = 0;
  DEPTHS.forEach(([count, lo, hi, pf], d) => {
    for (let i = 0; i < count; i++) {
      const size = Math.round(lo + rnd() * (hi - lo)), at = spot(size);
      if (!at) continue;
      placed.push({ ...at, size });
      const tk = document.createElement('span');
      tk.className = `tk d${d}${at.y < 15 || at.y > 93 ? ' edge' : ''}`;
      const inner = document.createElement('span');
      inner.className = 'tk-in';
      inner.innerHTML = `<svg viewBox="0 0 64 64">${face(n * 7 + 3)}</svg>`; // generated markup, no user data
      if (d === 1 && rnd() < 0.35) { const f = document.createElement('span'); f.className = 'tk-flag'; f.textContent = FLAGS[n % FLAGS.length]; inner.append(f); }
      const set = (k, v) => tk.style.setProperty(k, v);
      set('--x', `${at.x}%`); set('--y', `${at.y}%`); set('--s', `${size}px`); set('--pf', pf); set('--d', (3 - d) * 6);
      set('--sx', (at.x - 50) * 1.6); set('--in', `${0.15 + rnd() * 1.1}s`); set('--rot', `${(rnd() - 0.5) * 40}deg`);
      inner.style.setProperty('--fx', `${(rnd() - 0.5) * 16}px`); inner.style.setProperty('--fy', `${(rnd() - 0.5) * 22}px`);
      inner.style.setProperty('--dur', `${6 + rnd() * 5}s`); inner.style.setProperty('--del', `${-rnd() * 10}s`);
      tk.append(inner); crowd.append(tk); n++;
    }
  });
  const still = matchMedia('(prefers-reduced-motion: reduce)');

  // The pair above the headline: example pairings (drawn faces, not real matches), same-country and cross-border.
  const PAIRS = [
    ['🇺🇸', 'f', '🇺🇸', 'm'], ['🇮🇳', 'm', '🇩🇪', 'f'], ['🇬🇧', 'f', '🇳🇬', 'm'], ['🇧🇷', 'm', '🇵🇹', 'm'],
    ['🇯🇵', 'f', '🇺🇸', 'f'], ['🇮🇳', 'f', '🇮🇳', 'm'], ['🇫🇷', 'm', '🇨🇦', 'f'], ['🇸🇬', 'm', '🇦🇺', 'f'],
    ['🇲🇽', 'f', '🇪🇸', 'm'], ['🇰🇪', 'm', '🇺🇸', 'm'], ['🇩🇪', 'f', '🇸🇪', 'f'], ['🇦🇪', 'm', '🇬🇧', 'm'],
  ];
  const duo = $('duo'), sides = [duo.querySelector('.duo-a'), duo.querySelector('.duo-b')];
  let pi = 0;
  const setPair = (i) => {
    const [fa, ka, fb, kb] = PAIRS[i];
    [[fa, ka], [fb, kb]].forEach(([flag, kind], s) => {
      sides[s].querySelector('svg')?.remove();
      sides[s].insertAdjacentHTML('afterbegin', `<svg viewBox="0 0 64 64">${face(i * 13 + s * 5 + 2, kind)}</svg>`); // generated markup
      sides[s].querySelector('.tk-flag').textContent = flag;
    });
  };
  setPair(0);
  setInterval(() => {
    if (still.matches || document.hidden || $('v-home').hidden) return;
    duo.classList.add('swap'); // faces part and blur out, then the next pair slides back in
    setTimeout(() => { pi = (pi + 1) % PAIRS.length; setPair(pi); duo.classList.remove('swap'); }, 420);
  }, 3400);
  // Rotating line under the headline: one phrase at a time, blurred in and out.
  const lines = [...$('rotator').children];
  let li = 0;
  setInterval(() => {
    if (still.matches || document.hidden || $('v-home').hidden) return;
    lines[li].classList.remove('on'); li = (li + 1) % lines.length; lines[li].classList.add('on');
  }, 2600);

  let raf = 0;
  const onScroll = () => {
    raf = 0;
    if (still.matches || $('v-home').hidden) return;
    const r = hero.getBoundingClientRect(), y = Math.max(0, -r.top);
    hero.style.setProperty('--scroll', Math.min(y, r.height).toFixed(0));
    hero.style.setProperty('--p', Math.min(1, y / (r.height * 0.7)).toFixed(3));
  };
  addEventListener('scroll', () => { raf ||= requestAnimationFrame(onScroll); }, { passive: true });
  onScroll();
  if (matchMedia('(pointer: fine)').matches) hero.addEventListener('pointermove', (e) => {
    if (still.matches) return;
    const r = hero.getBoundingClientRect();
    hero.style.setProperty('--mx', (((e.clientX - r.left) / r.width) * 2 - 1).toFixed(3));
    hero.style.setProperty('--my', (((e.clientY - r.top) / r.height) * 2 - 1).toFixed(3));
  });
}

const reveal = new IntersectionObserver((entries) => {
  for (const e of entries) if (e.isIntersecting) { e.target.classList.add('in'); reveal.unobserve(e.target); }
}, { rootMargin: '0px 0px -8% 0px' });
for (const el of document.querySelectorAll('.reveal')) reveal.observe(el);

// The floating dock names the section in the middle of the screen.
const dockSpy = new IntersectionObserver((entries) => {
  for (const e of entries) if (e.isIntersecting) $('dock-label').textContent = e.target.dataset.dock;
}, { rootMargin: '-45% 0px -50% 0px' });
for (const el of document.querySelectorAll('[data-dock]')) dockSpy.observe(el);

// ---------- boot ----------
document.addEventListener('visibilitychange', () => { // mobile tabs get suspended: reconnect on resume
  if (document.visibilityState === 'visible' && chat && !chat.ended && chat.ws?.readyState !== WebSocket.OPEN) {
    clearTimeout(chat.retry); chat.attempt = 0; connectRoom();
  }
});
setInterval(() => send({ t: 'ping' }), 25000); // keeps idle connections through proxies

const saved = JSON.parse(sessionStorage.getItem('pf:room') || 'null');
if (saved) openRoom({ ...saved, since: 0 }); // refresh restores the conversation within the reconnect window
else {
  // A search or chat can't be resumed from a bare URL, so those land on setup / home.
  const v = viewFor(location.pathname);
  show(v === 'search' ? 'setup' : v === 'chat' ? 'home' : v, 'replace');
  if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
}
// Back / forward buttons move between screens; leaving the chat screen this way ends the chat, like any other nav.
addEventListener('popstate', () => {
  const v = viewFor(location.pathname);
  if (chat && v !== 'chat') leaveRoom();
  if (v === 'chat' && chat) return show('chat', 'none');
  show(v === 'search' ? 'setup' : v === 'chat' ? 'home' : v, 'replace');
  if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
});

// Spotlight that follows the cursor across the fact and industry cards (CSS reads --mx/--my).
for (const card of document.querySelectorAll('.fact, .tile')) {
  card.addEventListener('pointermove', (e) => {
    const r = card.getBoundingClientRect();
    card.style.setProperty('--mx', `${e.clientX - r.left}px`);
    card.style.setProperty('--my', `${e.clientY - r.top}px`);
  });
}
