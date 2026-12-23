import { INTENTS, INDUSTRIES, STAGES, REPORT_REASONS, CARD_FIELDS, SOCIALS, ICONS, REACTIONS , UNLOCK, VOICE, LINK } from './options.js';
import { face } from './faces.js';
import { sfx, soundOn, setSound } from './sfx.js';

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
// Topic pages (/feedback, /find-a-cofounder…) link to /?goal=<intent> to start a chat with that goal picked.
const goal = new URLSearchParams(location.search).get('goal');
// Dating is 18+: ask once per browser before it can be picked (self-declared, like the rest of the site).
const adultOk = () => store.get('adult') || (confirm('Meet a founder to date is for adults only.\n\nAre you 18 or older?') && (store.set('adult', true), true));
const goalOk = Object.hasOwn(INTENTS, goal ?? '') && (goal !== 'dating' || adultOk());
if (goalOk) { prefs.intent = goal; store.set('prefs', prefs); }
const wsUrl = (path) => `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}${path}`;

// ---------- views ----------
// Each screen has its own address; the worker serves index.html for these paths (src/index.js APP_ROUTES).
const PATHS = { home: '/', search: '/searching', chat: '/chat', history: '/past-chats' };
const TITLES = {
  home: 'Anonymous 1:1 Chat with Startup Founders · PairFounders',
  search: 'Finding a founder… · PairFounders', chat: 'Chat with a founder · PairFounders', history: 'Past chats · PairFounders',
};
const viewFor = (path) => Object.keys(PATHS).find((k) => PATHS[k] === (path.replace(/\/+$/, '') || '/')) || 'home';
// how: 'push' adds a history entry, 'replace' swaps the current one (e.g. searching → chat), 'none' leaves the URL.
function show(name, how = 'push') {
  if (how !== 'none' && location.pathname !== PATHS[name]) history[how === 'replace' ? 'replaceState' : 'pushState'](null, '', PATHS[name]);
  document.title = TITLES[name];
  // Searching is the chat window in a waiting state, not a screen of its own: one tap lands you in the chat.
  const id = name === 'search' ? 'chat' : name;
  for (const v of document.querySelectorAll('.view')) v.hidden = v.id !== 'v-' + id;
  $('v-chat').classList.toggle('searching', name === 'search');
  $('input').disabled = name === 'search';
  if (name === 'search') {
    $('ended').hidden = true; $('composer').hidden = false; $('reply-to').hidden = true; $('typing').hidden = true;
    $('peer-name').textContent = 'New chat'; $('peer-meta').textContent = 'Anonymous · founders only'; $('peer-flag').hidden = true;
    setStatus('wait', 'Searching');
  }
  if (name !== 'search') stopSearch();
  if (name === 'home') loadPresence();
  if (name === 'history') renderHistory();
  window.scrollTo(0, 0);
}
document.addEventListener('click', (e) => {
  const pick = e.target.closest('[data-intent]');
  if (pick) { // one-tap start from the home page
    prefs.intent = pick.dataset.intent;
    store.set('prefs', prefs);
    for (const c of document.querySelectorAll('.chips[data-field="intent"] .chip')) c.setAttribute('aria-checked', String(c.dataset.value === prefs.intent));
    return startSearch();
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
  const start = e.target.closest('[data-start]');
  if (start) { if (chat) leaveRoom(); return startSearch(); }
  const go = e.target.closest('[data-go]');
  if (!go) return;
  e.preventDefault(); // footer links carry a real href for no-JS, but switch views in place
  if (chat) leaveRoom();
  show(go.dataset.go);
});
// Theme switch: the new theme grows as a circle out of the button (View Transitions, circle reveal).
// Sound toggle (nav): remembered per browser.
const soundBtn = $('sound');
const paintSound = () => soundBtn.setAttribute('aria-pressed', String(soundOn()));
paintSound();
soundBtn.onclick = () => { setSound(!soundOn()); paintSound(); sfx('tap'); };
// Hero faces: tap or hover one and it jiggles with a soft pop.
document.addEventListener('pointerdown', (e) => {
  const tk = e.target.closest('.crowd .tk-in');
  if (!tk) return;
  tk.classList.remove('jiggle'); void tk.offsetWidth; tk.classList.add('jiggle'); sfx('pop');
});
// phone header menu: close on a pick, a tap outside or Esc; its toggles drive the real nav buttons
const navMenu = document.querySelector('.nav-menu');
const syncSheet = () => {
  for (const b of navMenu.querySelectorAll('[data-proxy]')) b.setAttribute('aria-pressed', b.dataset.proxy === 'theme' ? document.documentElement.dataset.theme === 'dark' : $('sound').getAttribute('aria-pressed'));
};
navMenu.addEventListener('toggle', syncSheet);
navMenu.addEventListener('click', (e) => {
  const p = e.target.closest('[data-proxy]');
  if (p) { $(p.dataset.proxy).click(); setTimeout(syncSheet, 50); return; }
  if (e.target.closest('a, [data-go]')) navMenu.open = false;
});
document.addEventListener('click', (e) => { if (e.isTrusted && navMenu.open && !navMenu.contains(e.target)) navMenu.open = false; }); // isTrusted: the sheet's own proxied clicks don't count as outside
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && navMenu.open) { navMenu.open = false; navMenu.querySelector('summary').focus(); } });
$('theme').onclick = (e) => {
  sfx('tap');
  const t = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  const apply = () => { document.documentElement.dataset.theme = t; localStorage.setItem('pf:theme', t); };
  if (!document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) return apply();
  const r = e.currentTarget.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
  const end = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  document.startViewTransition(apply).ready.then(() => document.documentElement.animate(
    { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${end}px at ${x}px ${y}px)`] },
    { duration: 700, easing: 'cubic-bezier(.65, 0, .35, 1)', pseudoElement: '::view-transition-new(root)' },
  ));
};

// Chat colours, chosen from the palette button in the chat header (styles.css [data-chat]). Kept on this device; only you see it.
const chatCard = document.querySelector('.chat-card'), themePick = document.querySelector('.theme-pick');
chatCard.dataset.chat = store.get('chat-theme', 'lime');
const savedTheme = themePick.querySelector(`[value="${CSS.escape(chatCard.dataset.chat)}"]`);
if (savedTheme) savedTheme.checked = true;
themePick.onchange = (e) => { sfx('tap'); chatCard.dataset.chat = e.target.value; store.set('chat-theme', e.target.value); };
themePick.onkeydown = (e) => { if (e.key === 'Escape') { themePick.open = false; themePick.querySelector('summary').focus(); } };

function toast(text) {
  const el = $('toast');
  el.textContent = text; el.hidden = false;
  clearTimeout(toast.t); toast.t = setTimeout(() => { el.hidden = true; }, 3200);
}

// ---------- presence: real all-time totals from the server (countries, conversations, messages) ----------
const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });
async function loadPresence() {
  const el = $('presence'), label = el.lastElementChild;
  let s = {};
  try { s = await (await fetch('/api/presence')).json(); } catch {}
  const part = (n, one, many) => (n > 0 ? `${compact.format(n)} ${n === 1 ? one : many}` : '');
  const text = [part(s.countries, 'country', 'countries'), part(s.conversations, 'conversation', 'conversations'), part(s.messages, 'message', 'messages')]
    .filter(Boolean).join(' · ');
  // Real totals only once they're impressive; until then a true value line (no usage claims).
  label.textContent = s.countries >= 10 && s.conversations >= 100 ? text : 'Now live · Early founders shape what’s next';
  el.classList.remove('quiet'); // green: the site is live
}

// ---------- setup ----------
// Line icons for the setup chips, keyed "field.value" (24×24, stroked).
const CHIP_IC = {
  'intent.any': 'M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z',
  'intent.brainstorm': 'M9 18h6M10 21h4M12 3a6 6 0 0 0-4 10.5c.7.7 1 1.5 1 2.5h6c0-1 .3-1.8 1-2.5A6 6 0 0 0 12 3z',
  'intent.cofounder': 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21a7 7 0 0 1 14 0M16 3.5a4 4 0 0 1 0 7M22 21a7 7 0 0 0-4-6.3',
  'intent.feedback': 'M4 4h16v12H8l-4 4zM8 9h8M8 12h5',
  'intent.growth': 'm3 17 6-6 4 4 8-8M15 7h6v6',
  'intent.collab': 'M10 14a4 4 0 0 0 6 .5l3-3a4 4 0 0 0-5.7-5.7l-1.2 1.2M14 10a4 4 0 0 0-6-.5l-3 3a4 4 0 0 0 5.7 5.7l1.2-1.2',
  'intent.fundraising': 'M12 3c4.4 0 8 1.3 8 3s-3.6 3-8 3-8-1.3-8-3 3.6-3 8-3zM4 6v6c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6',
  'intent.struggles': 'M12 20s-8-4.6-8-10.5A4.5 4.5 0 0 1 12 7a4.5 4.5 0 0 1 8 2.5C20 15.4 12 20 12 20z',
  'intent.tech': 'm8 7-5 5 5 5M16 7l5 5-5 5M14 4l-4 16',
  'intent.dating': 'M11 20s-7-4.2-7-9.5A4 4 0 0 1 11 8a4 4 0 0 1 7 2.5c0 1.2-.4 2.4-1 3.4M19 2.5v4M17 4.5h4',
  'intent.customers': 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 12h.01',
  'industry.saas': 'M12 3 3 8l9 5 9-5zM3 8v8l9 5 9-5V8M12 13v8',
  'industry.ai': 'M10 3 8.5 8.5 3 10l5.5 1.5L10 17l1.5-5.5L17 10l-5.5-1.5zM18 14l-.8 2.2L15 17l2.2.8L18 20l.8-2.2L21 17l-2.2-.8z',
  'industry.mobile': 'M7 2h10a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1zM11 18h2',
  'industry.devtool': 'm8 7-5 5 5 5M16 7l5 5-5 5M14 4l-4 16',
  'industry.ecom': 'M3 4h2l2.4 11h10.2L20 7H6.2M9 20h.01M17 20h.01',
  'industry.marketplace': 'M12 3 2 8l10 5 10-5zM2 13l10 5 10-5',
  'industry.agency': 'M3 7h18v13H3zM9 7V4h6v3M3 12h18',
  'industry.content': 'M3 5h18v14H3zM10 9l5 3-5 3z',
  'industry.consumer': 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21a7 7 0 0 1 14 0M17 11l2 2 4-4',
  'industry.oss': 'M12 2a10 10 0 0 0-3.2 19.5c.5 0 .7-.2.7-.5v-2c-2.8.6-3.4-1.2-3.4-1.2-.4-1.2-1.1-1.5-1.1-1.5-.9-.6.1-.6.1-.6 1 .1 1.5 1 1.5 1 .9 1.5 2.3 1.1 2.9.8 0-.6.3-1.1.6-1.3-2.2-.3-4.6-1.1-4.6-5 0-1.1.4-2 1-2.7-.1-.3-.4-1.3.1-2.7 0 0 .8-.3 2.8 1a9.6 9.6 0 0 1 5 0c1.9-1.3 2.7-1 2.7-1 .6 1.4.2 2.4.1 2.7.7.7 1 1.6 1 2.7 0 3.9-2.3 4.7-4.6 5 .4.3.7.9.7 1.9v2.8c0 .3.2.6.7.5A10 10 0 0 0 12 2z',
  'industry.exploring': 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM16 8l-2.5 5.5L8 16l2.5-5.5z',
  'industry.other': 'M5 12h.01M12 12h.01M19 12h.01',
  'stage.idea': 'M12 21v-9M12 12C12 7 8 5 4 5c0 4 3 7 8 7zM12 14c0-4 3-6 7-6 0 3.5-2.5 6-7 6z',
  'stage.mvp': 'M13 2 4 14h7l-1 8 9-12h-7z',
  'stage.prelaunch': 'M5 15c-1.5 1.3-2 5-2 5s3.7-.5 5-2M12 15l-3-3a22 22 0 0 1 2-4A13 13 0 0 1 22 2c0 2.7-.8 7.5-6 11a22 22 0 0 1-4 2zM9 12H4s.6-3 2-4c1.6-1 5 0 5 0M12 15v5s3-.6 4-2c1-1.6 0-5 0-5',
  'stage.launched': 'M12 2 3 7v10l9 5 9-5V7zM3 7l9 5 9-5M12 12v10',
  'stage.customers': 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21a7 7 0 0 1 14 0M16 3.5a4 4 0 0 1 0 7M22 21a7 7 0 0 0-4-6.3',
  'stage.revenue': 'M4 20V10M10 20V4M16 20v-7M3 20h18',
  'stage.scaling': 'm3 17 6-6 4 4 8-8M15 7h6v6',
  'stage.experienced': 'M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5z',
};
function chips(field, options) {
  const box = document.querySelector(`.chips[data-field="${field}"]`);
  let more = null;
  for (const [value, label] of Object.entries(options)) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'chip'; b.dataset.value = value;
    const ic = CHIP_IC[`${field}.${value}`];
    if (ic) b.insertAdjacentHTML('afterbegin', `<svg class="ic ic-line" viewBox="0 0 24 24" aria-hidden="true"><path d="${ic}"/></svg>`); // static paths
    b.append(label);
    b.setAttribute('role', 'radio');
    b.setAttribute('aria-checked', String(prefs[field] === value));
    b.onclick = () => {
      if (field === 'intent' && value === 'dating' && prefs.intent !== 'dating' && !adultOk()) return;
      const on = prefs[field] !== value || field === 'intent';
      prefs[field] = on ? value : (field === 'intent' ? 'any' : '');
      for (const c of box.querySelectorAll('[role="radio"]')) c.setAttribute('aria-checked', 'false');
      if (on) b.setAttribute('aria-checked', 'true');
      store.set('prefs', prefs);
      more?.update();
    };
    box.append(b);
  }
  // Show the first few; the rest sit behind a "+N more" chip (a picked hidden option stays visible).
  const extra = [...box.children].slice(CHIP_LIMIT[field]);
  if (!extra.length) return;
  for (const c of extra) c.classList.add('extra');
  more = document.createElement('button');
  more.type = 'button'; more.className = 'chip chip-more'; more.setAttribute('aria-expanded', 'false');
  more.update = () => {
    const open = box.classList.contains('open');
    const n = extra.filter((c) => c.getAttribute('aria-checked') !== 'true').length;
    more.textContent = open ? 'Show less' : `+${n} more`;
    more.setAttribute('aria-expanded', String(open));
  };
  more.onclick = () => { box.classList.toggle('open'); more.update(); };
  more.update();
  box.append(more);
}
const CHIP_LIMIT = matchMedia('(max-width: 640px)').matches ? { intent: 4, industry: 2, stage: 2 } : { intent: 6, industry: 5, stage: 4 };
chips('intent', INTENTS); chips('industry', INDUSTRIES); chips('stage', STAGES);
// Socials entered here are only kept on this device; they prefill the in-chat share.
buildCardFields($('setup-socials'), ['name', ...SOCIALS]);
$('setup-socials').addEventListener('input', () => saveCardFrom($('setup-socials')));
// Phones show just Name and X up front (the rest behind "+3 more") so the form still fits one screen.
{
  const phone = matchMedia('(max-width: 640px)'), card = savedCard();
  if (phone.matches && !['linkedin', 'github', 'website'].some((f) => card[f])) {
    const box = $('setup-socials'), more = document.createElement('button');
    more.type = 'button'; more.className = 'chip chip-more socials-more'; more.textContent = '+3 more';
    box.classList.add('few'); box.append(more);
    more.onclick = () => { box.classList.remove('few'); more.remove(); box.querySelector('[name=linkedin]').focus(); };
  }
}
// Match settings live in a dialog opened from the chat header; they apply to the next match.
$('prefs-btn').onclick = () => { $('d-prefs').returnValue = ''; $('d-prefs').showModal(); };
$('d-prefs').onclose = () => {
  saveCardFrom($('setup-socials'));
  const v = $('d-prefs').returnValue; // while searching, any save re-queues with the new settings
  if (v === 'next' || (v === 'save' && searching())) { leaveRoom(); startSearch(); }
};

// ---------- search ----------
let lobby = null, searchStart = 0, searchTimer = 0;
const searching = () => !$('v-chat').hidden && $('v-chat').classList.contains('searching');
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
  if (!searching()) return; // cancelled while loading
  hideCheck(); $('ts').hidden = false;
  tsWidget = window.turnstile.render('#ts', {
    sitekey,
    theme: document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light',
    action: 'match',
    callback: async (token) => {
      const res = await fetch('/api/verify', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token, anon }) }).catch(() => null);
      const out = await res?.json().catch(() => null);
      if (!out?.ok) { window.turnstile.reset(tsWidget); return err('That check didn\'t go through. Please try again.'); }
      store.set('pass', { v: out.pass, exp: out.exp }); store.set('adult', true);
      hideCheck();
      then();
    },
    'error-callback': () => err('The check failed to load. Refresh the page and try again.'),
    'expired-callback': () => window.turnstile.reset(tsWidget),
  });
}

function startSearch(attempt = 0) {
  show('search');
  if (!passValid()) return humanCheck(() => startSearch());
  hideCheck(); $('ts-error').hidden = true;
  $('search-title').textContent = 'Finding a founder…';
  searchStart ||= Date.now();
  searchPanel();
  const q = new URLSearchParams({ anon, pass: store.get('pass').v, intent: prefs.intent, industry: prefs.industry, stage: prefs.stage, avoid: avoidList().join(','), ...introOf(savedCard()) });
  const ws = lobby = new WebSocket(wsUrl('/api/lobby?' + q));
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.t === 'waiting') {
      // Small real counts read as "nobody's here" and make people leave, so only show the number once it's meaningful.
      const others = m.searching - 1;
      $('search-status').textContent = others >= 5
        ? `${others} other founders searching. Looking for a good fit…`
        : 'Looking for a founder who fits your goal…';
    } else if (m.t === 'matched') {
      lobby = null; searchStart = 0;
      openRoom({ room: m.room, key: m.key, since: 0 });
      announceMatch(); sfx('chime'); $('v-chat').classList.add('just-matched'); setTimeout(() => $('v-chat').classList.remove('just-matched'), 1600);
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
}
// What we're matching on (the user's own picks), a live wait timer and a rotating tip.
const TIPS = [
  'Have a one-line pitch ready: what you build and for whom.',
  'Ask one specific question. Specific questions get useful answers.',
  'Use “Next founder” any time if it isn\'t a fit. No hard feelings.',
  'Share your socials only if the conversation clicks.',
];
// ---------- while searching: an alert when matched in another tab ----------
const canNotify = 'Notification' in window;
function showNotify() {
  const b = $('notify');
  b.hidden = !canNotify || Notification.permission === 'denied';
  const on = canNotify && Notification.permission === 'granted';
  b.disabled = on; b.lastElementChild.textContent = on ? 'We’ll notify you when matched' : 'Notify me when matched';
}
$('notify').onclick = async () => { await Notification.requestPermission(); showNotify(); };
function announceMatch() {
  if (!document.hidden) return;
  document.title = '👋 Founder found! · PairFounders';
  document.addEventListener('visibilitychange', () => { document.title = TITLES.chat; }, { once: true });
  if (canNotify && Notification.permission === 'granted') {
    const n = new Notification('Founder found', { body: 'Your chat is ready on PairFounders.', icon: '/icon-192.png', tag: 'pf-match' });
    n.onclick = () => { window.focus(); n.close(); };
  }
}

function searchPanel() {
  showNotify();
  const chip = (k, v) => {
    const li = document.createElement('li'); const b = document.createElement('b'); const s = document.createElement('span');
    li.dataset.k = k; b.textContent = k; s.textContent = v; s.classList.toggle('any', v === 'Any'); li.append(b, s); return li;
  };
  $('search-chips').replaceChildren(
    chip('Goal', prefs.intent !== 'any' ? INTENTS[prefs.intent] : 'Any'),
    chip('Building', INDUSTRIES[prefs.industry] || 'Any'),
    chip('Stage', STAGES[prefs.stage] || 'Any'));
  $('search-panel').hidden = false; $('search-timer').hidden = false;
  let tip = Math.floor(Math.random() * TIPS.length);
  const tick = () => {
    const s = Math.floor((Date.now() - searchStart) / 1000);
    $('search-elapsed').textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    const quiet = s >= 30; // shown in the tip slot so nothing on the screen shifts
    const el = $('search-tip');
    if (quiet ? el.dataset.quiet !== '1' : s % 6 === 0 || !el.textContent) {
      el.dataset.quiet = quiet ? '1' : '';
      $('search-tip').textContent = quiet ? 'Quiet right now. Keep this tab open and we\'ll pair you as soon as someone joins.' : TIPS[tip++ % TIPS.length];
      $('search-tip').animate([{ opacity: 0, transform: 'translateY(4px)' }, { opacity: 1, transform: 'none' }], { duration: 400, easing: 'ease-out' });
    }
  };
  clearInterval(searchPanel.t); tick(); searchPanel.t = setInterval(tick, 1000);
}
// Drawn faces (not real people) that blip around the radar while it scans.
$('seek-faces').innerHTML = [5, 12, 23, 31, 44, 57].map((n) => `<i><svg viewBox="0 0 64 64">${face(n * 3 + 1)}</svg></i>`).join(''); // generated markup
function stopSearch() {
  clearInterval(searchPanel.t); $('search-panel').hidden = true; $('search-timer').hidden = true;
  hideCheck();
  clearTimeout(searchTimer);
  const ws = lobby; lobby = null; searchStart = 0;
  ws?.close(1000);
}
$('cancel').onclick = () => show('home'); // leaving the search view stops the search
$('change-match').onclick = () => $('prefs-btn').click();

// ---------- chat ----------
let chat = null; // { room, key, since, ws, peerTag, ended, pending: Map, attempt }
let replyTo = null; // the message being answered, while the reply bar shows

function openRoom(session) {
  chat = { ...session, pending: new Map(), attempt: 0, ended: false };
  sessionStorage.setItem('pf:room', JSON.stringify({ room: chat.room, key: chat.key }));
  show('chat', 'replace'); // back from a chat skips the finished search
  $('typing').hidden = true; $('log').replaceChildren(starterEl(), $('typing'));
  $('ended').hidden = true; $('composer').hidden = false; $('actions').hidden = false;
  $('peer-meta').textContent = '';
  $('peer-name').textContent = 'Anonymous founder';
  cancelReply();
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
      $('peer-name').textContent = p.name || 'Anonymous founder';
      $('peer-meta').textContent = [p.brand && `Founder · ${p.brand}`, INDUSTRIES[p.industry], STAGES[p.stage], p.intent !== 'any' && INTENTS[p.intent]].filter(Boolean).join(' · ') || 'Founder';
      if (p.intent === prefs.intent && p.intent !== 'any') sys(`You both chose “${INTENTS[p.intent]}”.`);
      for (const h of m.history) addMsg(h, false);
      peerOnline(m.peerOnline);
      const place = countryLabel(p.country);
      c.place = place; $('peer-flag').textContent = place; revealPlace(); // stays hidden until you've both talked
      remember(c.room, { meta: $('peer-meta').textContent, country: p.country || '', name: p.name || '' });
      if (m.exchange.card) showCard(m.exchange.card);
      else if (m.shared) showCard(m.shared, true);
      if (!m.exchange.card && m.exchange.theirs && !m.exchange.mine) offerReceived();
      else if (!m.exchange.card && !m.exchange.mine && !m.gave && !c.nudged) socialsNudge(c);
      for (const p of c.pending.values()) send(p.kind === 'voice' ? voiceFrame(p) : { t: 'msg', id: p.id, text: p.text, re: p.re?.seq }); // resend unacked after reconnect
      break;
    }
    case 'msg': c.since = Math.max(c.since, m.seq); if (!m.mine) { $('typing').hidden = true; if (!document.querySelector(`.msg[data-seq="${Number(m.seq)}"]`)) sfx('pop'); } addMsg(m); break;
    case 'peer': peerOnline(m.online); break;
    case 'react': { const el = document.querySelector(`.msg[data-seq="${Number(m.seq)}"]`); if (el) { if (m.r.peer && m.r.peer !== el.dataset.peer) sfx('tap'); el.dataset.peer = m.r.peer || ''; setReacts(el, m.r); } break; }
    case 'typing': { const log = $('log'), stick = log.scrollHeight - log.scrollTop - log.clientHeight < 80; $('typing').hidden = !m.on; if (stick) log.scrollTop = log.scrollHeight; } clearTimeout(c.typingT); if (m.on) c.typingT = setTimeout(() => { $('typing').hidden = true; }, 6000); break;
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
    case 'voicedata': gotVoice(m); break;
    case 'error':
      if (m.code === 'voice_locked') { toast('Voice messages unlock once you\'ve both sent a few messages.'); if (m.id) failMsg(m.id); break; }
      if (m.code === 'no_links') { toast('Links aren\'t allowed in chat.'); if (m.id) failMsg(m.id); break; }
      if (m.code === 'bad_voice') { toast('That voice message couldn\'t be sent.'); if (m.id) failMsg(m.id); break; }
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

function addMsg(m, fresh = true) { // fresh: arrived just now (springs in), not replayed history
  const existing = document.querySelector(`.msg[data-id="${CSS.escape(m.id)}"]`);
  if (existing) { // ack for our own optimistic bubble, or a duplicate after resync
    existing.classList.remove('pending', 'failed');
    if (m.seq) existing.dataset.seq = m.seq;
    chat.pending.delete(m.id);
    return;
  }
  const ts = m.ts || Date.now();
  const from = m.mine ? 'me' : 'peer';
  const prev = [...$('log').querySelectorAll('.msg')].pop();
  const el = document.createElement('div');
  el.className = 'msg' + (m.mine ? ' mine' : '') + (m.seq ? '' : ' pending') + (fresh ? ' fresh' : '');
  el.dataset.id = m.id; el.dataset.from = from; el.dataset.ts = ts;
  if (m.seq) el.dataset.seq = m.seq;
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
  const txt = document.createElement('span'); txt.className = 'txt';
  txt.textContent = m.kind === 'voice' ? `🎤 Voice message (${Math.round(m.dur)}s)` : m.text; // plain text only: never HTML
  if (m.kind === 'voice') { el.classList.add('is-voice'); txt.classList.add('sr'); bubble.append(voiceEl(m)); }
  const tm = document.createElement('time'); tm.className = 't'; tm.setAttribute('aria-hidden', 'true');
  tm.textContent = new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  bubble.append(txt, tm);
  const row = document.createElement('div'); row.className = 'brow';
  const wrap = document.createElement('div'); wrap.className = 'bwrap';
  // iMessage-style reply: the quoted message sits above the bubble as a faded mini-bubble, joined by a curved line.
  if (m.re) { wrap.classList.add('has-q'); wrap.append(quoteEl(m.re)); }
  wrap.append(bubble); row.append(wrap);
  {
    const rb = document.createElement('button');
    rb.type = 'button'; rb.className = 'react-btn'; rb.setAttribute('aria-label', 'React to this message');
    rb.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="13" r="8"/><path d="M8 15a4 4 0 0 0 6 0M8.5 11h.01M13.5 11h.01M19 2v5M16.5 4.5h5"/></svg>'; // static markup
    row.append(rb);
  }
  el.append(row);
  if (m.r) setReacts(el, m.r);
  appendLog(el);
  revealPlace(); updateMic();
}
// Country shows only after a real back-and-forth (UNLOCK: 8 messages, at least 3 from each side), so nobody skips founders by region.
function revealPlace() {
  const flag = $('peer-flag');
  if (!chat?.place || !flag.hidden) return;
  const n = (from) => $('log').querySelectorAll(`.msg[data-from="${from}"]`).length;
  const me = n('me'), peer = n('peer');
  if (me < UNLOCK.each || peer < UNLOCK.each || me + peer < UNLOCK.total) return;
  flag.hidden = false;
  sys(`This founder is joining from ${chat.place}.`);
}
function failMsg(id) {
  document.querySelector(`.msg[data-id="${CSS.escape(id)}"]`)?.classList.add('failed');
  chat?.pending.delete(id);
}

const input = $('input');
input.addEventListener('input', () => {
  input.style.height = 'auto'; input.style.height = input.scrollHeight + 'px';
  const now = Date.now();
  if (!input.value.trim()) { if (input.lastTyping) { input.lastTyping = 0; send({ t: 'typing', on: false }); } }
  else if (now - (input.lastTyping || 0) > 2500) { input.lastTyping = now; send({ t: 'typing', on: true }); }
});
input.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); $('composer').requestSubmit(); }
});
$('composer').onsubmit = (e) => {
  e.preventDefault();
  const text = input.value.trim();
  if (!text || !chat || chat.ended) return;
  if (LINK.test(text)) return toast('Links aren\'t allowed in chat. Use Share socials to swap profiles.');
  const m = { id: crypto.randomUUID(), text, mine: true, re: replyTo };
  chat.pending.set(m.id, m);
  addMsg(m);
  send({ t: 'msg', id: m.id, text, re: replyTo?.seq }); sfx('send');
  cancelReply();
  send({ t: 'typing', on: false }); input.lastTyping = 0;
  input.value = ''; input.style.height = 'auto';
};

function endedUI(text) {
  stopRec(false);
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
  stopRec(false); stopPlaying();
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
    `With: ${$('peer-name').textContent}${meta ? ` (${meta})` : ''}${flag.hidden ? '' : ` · ${flag.textContent.trim()}`}`,
    '',
  ];
  for (const m of $('log').querySelectorAll('.msg')) {
    const ts = new Date(Number(m.dataset.ts));
    const who = m.dataset.from === 'me' ? 'You' : 'Founder';
    lines.push(`[${ts.toLocaleString([], { dateStyle: 'short', timeStyle: 'short' })}] ${who}: ${m.querySelector('.bubble .txt')?.textContent ?? ''}`);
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
  // Same colours as the page: read the brand tokens for the current theme.
  const css = getComputedStyle(document.querySelector('.chat-card')), v = (n) => css.getPropertyValue(n).trim();
  const C = { bg: v('--bg'), card: v('--surface'), line: v('--line'), ink: v('--ink'), muted: v('--muted'), peer: v('--sunken'), lime: v('--lime'), limeInk: v('--on-lime') };
  const W = 640, P = 28, S = 2, bodyFont = '15px system-ui, -apple-system, "Segoe UI", sans-serif';
  const all = [...$('log').querySelectorAll('.msg')];
  const msgs = all.slice(-40).map((m) => ({ mine: m.dataset.from === 'me', ts: Number(m.dataset.ts), text: m.querySelector('.bubble .txt')?.textContent ?? '' }));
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
  ctx.fillText(`${$('peer-name').textContent}${flag.hidden ? '' : '  ' + flag.textContent.trim()}`, P + 4, headH + 28);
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
  for (const menu of document.querySelectorAll('details.more[open]')) if (!menu.contains(e.target) || e.target.closest('.more-menu button')) menu.open = false;
});
$('end').onclick = () => send({ t: 'leave' }) || endedUI('You ended the conversation.');
$('next').onclick = () => { sfx('leave'); leaveRoom(); startSearch(); };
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
    const who = document.createElement('b'); who.textContent = h.card?.name || h.name || 'Anonymous founder';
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
// The founders banner can be closed; it stays closed on this device.
{
  const banner = document.querySelector('.purpose');
  if (localStorage.getItem('pf:banner') === 'closed') banner.hidden = true;
  $('purpose-x').onclick = () => {
    localStorage.setItem('pf:banner', 'closed');
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { banner.hidden = true; return; }
    const h = banner.offsetHeight;
    banner.style.overflow = 'hidden';
    banner.animate([{ height: `${h}px`, opacity: 1 }, { height: '0px', opacity: 0, paddingBottom: '0px', transform: 'scale(.97)' }],
      { duration: 420, easing: 'cubic-bezier(.4, 0, .2, 1)' }).onfinish = () => { banner.hidden = true; };
  };
}

// Dotted world map shared by the hero globe and the final call to action. Coarse land grid in 6° cells:
// lon -180..180 → cols 0..59, lat 78..-48 → rows; drawn on a 600 × 220 viewBox (10 units per cell).
const WORLD_DOTS = (() => {
  const LAND = [
    [[18, 23], [44, 56]], [[3, 6], [13, 23], [40, 58]], [[2, 19], [19, 22], [32, 59]], [[3, 20], [31, 58]],
    [[6, 19], [29, 30], [30, 56]], [[6, 18], [29, 53]], [[7, 17], [28, 30], [31, 52], [53, 53]], [[8, 16], [28, 50], [52, 53]],
    [[9, 14], [27, 50]], [[10, 13], [27, 40], [41, 50]], [[12, 14], [27, 37], [42, 43], [46, 48]], [[13, 15], [17, 20], [27, 38], [46, 47]],
    [[16, 22], [28, 37], [46, 52]], [[16, 24], [31, 37], [46, 53]], [[16, 25], [32, 37], [48, 55]], [[17, 25], [32, 37], [52, 54]],
    [[18, 24], [32, 38], [50, 55]], [[19, 23], [32, 36], [49, 55]], [[19, 22], [33, 35], [49, 55]], [[19, 21], [52, 54]], [[19, 21], [58, 58]], [[19, 20]],
  ];
  let dots = '';
  LAND.forEach((row, j) => row.forEach(([a, b]) => {
    for (let i = a * 2; i <= b * 2 + 1; i++) for (let k = 0; k < 2; k++) if ((i + k) % 2 === 0) dots += `<circle cx="${i * 5 + 2.5}" cy="${(j * 2 + k) * 5 + 2.5}" r="1.7"/>`; // checkerboard keeps the map airy
  }));
  return dots;
})();

// Final call to action: example routes between founder hubs (illustration, not live data), drawn as arcs over the map.
{
  const at = (lon, lat) => [(lon + 180) * 5 / 3, (78 - lat) * 5 / 3]; // same projection as WORLD_DOTS
  const CITY = { sf: [-122, 37.8], ny: [-74, 40.7], sp: [-46.6, -23.5], ld: [-0.1, 51.5], be: [13.4, 52.5], la: [3.4, 6.5],
    nb: [36.8, -1.3], db: [55.3, 25.2], bl: [77.6, 13], sg: [103.8, 1.4], tk: [139.7, 35.7], sy: [151.2, -33.9] };
  const LINKS = [['sf', 'ld'], ['bl', 'tk'], ['sp', 'be'], ['db', 'sg'], ['ny', 'la'], ['ld', 'bl'], ['sg', 'sy'], ['nb', 'be'], ['sf', 'tk'], ['ny', 'sp']];
  let arcs = '', pins = '';
  for (const [a, b] of LINKS) {
    const [x1, y1] = at(...CITY[a]), [x2, y2] = at(...CITY[b]);
    const lift = Math.min(Math.hypot(x2 - x1, y2 - y1) * 0.3, 48);
    const d = `M${x1.toFixed(1)} ${y1.toFixed(1)}Q${((x1 + x2) / 2).toFixed(1)} ${(Math.min(y1, y2) - lift).toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)}`;
    arcs += `<path class="arc" pathLength="1" d="${d}"/><path class="arc-comet" pathLength="1" d="${d}"/>`;
  }
  for (const [lon, lat] of Object.values(CITY)) { const [x, y] = at(lon, lat); pins += `<circle class="pin-ping" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="2.4"/><circle class="pin" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="2.4"/>`; }
  const world = $('world');
  world.innerHTML = `<svg viewBox="0 0 600 220"><g class="land">${WORLD_DOTS}</g>${arcs}${pins}</svg>`; // generated markup
  world.querySelectorAll('.arc, .arc-comet').forEach((p, i) => { p.style.animationDelay = `${Math.floor(i / 2) * 0.7}s`; });
  world.querySelectorAll('.pin-ping').forEach((p, i) => { p.style.animationDelay = `${(i * 0.37) % 2.4}s`; });
}

// Hero crowd: illustrated faces (drawn in faces.js, not real people) on two orbit rings.
{
  const crowd = $('crowd'), hero = crowd.closest('.hero');
  let seed = 11; const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  // Faces sit on two orbit rings, mirrored left and right of the text. Keep in sync with .orbits in styles.css:
  // [x radius (% of hero width), y radius (% of hero height), angles on the right side (0 = level, negative = up), face size, scroll parallax]
  const ORBITS = [[44, 40, [-38, 0, 38], 62, 0.4], [33, 28, [-20, 20], 48, 0.22]]; // 10 faces: 3 + 2 per side
  const FLAGS = ['🇮🇳', '🇺🇸', '🇧🇷', '🇩🇪', '🇯🇵', '🇬🇧', '🇳🇬', '🇫🇷', '🇨🇦', '🇸🇬']; // one per face, no repeats
  let n = 0;
  ORBITS.forEach(([rx, ry, right, size, pf], ring) => {
    for (const deg of [...right, ...right.map((d) => 180 - d)]) {
      const a = deg * Math.PI / 180, cx = Math.cos(a) * rx, cy = Math.sin(a) * ry;
      const tk = document.createElement('span');
      tk.className = `tk ring${ring}`;
      const inner = document.createElement('span');
      inner.className = 'tk-in';
      inner.innerHTML = `<svg viewBox="0 0 64 64">${face(n * 7 + 3)}</svg>`; // generated markup, no user data
      const f = document.createElement('span'); f.className = 'tk-flag'; f.textContent = FLAGS[n % FLAGS.length];
      inner.append(f, Object.assign(document.createElement('i'), { className: 'on-dot' })); // every face: flag bottom-right, online dot top-right
      const set = (k, v) => tk.style.setProperty(k, v);
      set('--x', `${(50 + cx).toFixed(2)}%`); set('--y', `${(46 + cy).toFixed(2)}%`); set('--s', `${size}px`); set('--pf', pf);
      set('--sx', cx * 1.6); set('--tt', `${0.5 + rnd() * 0.7}s`); set('--in', `${0.15 + rnd() * 1.1}s`); set('--rot', `${(rnd() - 0.5) * 40}deg`);
      inner.style.setProperty('--fx', '0px'); inner.style.setProperty('--fy', `${rnd() < 0.5 ? -4 : 4}px`); // gentle bob, centre stays on the ring
      inner.style.setProperty('--dur', `${6 + rnd() * 5}s`); inner.style.setProperty('--del', `${-rnd() * 10}s`);
      tk.append(inner); crowd.append(tk); n++;
    }
  });

  // Globe horizon: the shared dotted world map, three copies wide so it can turn without a gap.
  const map = `<svg viewBox="0 0 600 220">${WORLD_DOTS}</svg>`; // generated markup, no user data
  $('globe-map').innerHTML = map + map + map;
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
  // Hover: only faces near the cursor react, each pushed away and lifted by its own distance.
  if (matchMedia('(pointer: fine)').matches) {
    const faces = [...crowd.children];
    let pt = null, praf = 0;
    const nudge = () => {
      praf = 0;
      for (const tk of faces) {
        const r = tk.getBoundingClientRect(), dx = r.left + r.width / 2 - (pt?.x ?? -1e4), dy = r.top + r.height / 2 - (pt?.y ?? -1e4);
        const dist = Math.hypot(dx, dy), k = Math.max(0, 1 - dist / 180);
        const push = k * 28 / Math.max(dist, 1);
        tk.style.setProperty('--hx', (dx * push).toFixed(1)); tk.style.setProperty('--hy', (dy * push).toFixed(1));
        tk.style.setProperty('--hs', (1 + k * 0.18).toFixed(3));
      }
    };
    hero.addEventListener('pointermove', (e) => { if (still.matches) return; pt = { x: e.clientX, y: e.clientY }; praf ||= requestAnimationFrame(nudge); });
    hero.addEventListener('pointerleave', () => { pt = null; praf ||= requestAnimationFrame(nudge); });
  }
}

// How it works, step 2: drawn faces (not real people) in the matching mock.
for (const el of document.querySelectorAll('.mp-face')) el.insertAdjacentHTML('afterbegin', `<svg viewBox="0 0 64 64">${face(+el.dataset.seed, el.dataset.kind)}</svg>`); // generated markup

// How it works, step 3: plays example chats (written for the demo, not real users), one message at a time.
{
  const chat = document.querySelector('.mk-chat');
  const log = chat.querySelector('.mk-log'), input = chat.querySelector('.mock-input span'), topic = chat.querySelector('.mk-chat-id small');
  const CONVOS = [
    ['Growth & marketing', [
      ['p', 'cold DMs flopped for us tbh 😅'],
      ['p', 'what actually worked: 3 niche directories. 40 signups in a week'],
      ['m', 'wait which ones?? we\'re stuck at like 12 users'],
      ['p', 'SaaSHub, Uneed and an ops Slack group. I\'ll send the list'],
      ['m', 'legend. I\'ll share our onboarding teardown in return 🙏'],
    ]],
    ['Fundraising', [
      ['p', 'how many investor calls before your first yes?'],
      ['m', 'honestly ~38. the first 20 were brutal'],
      ['p', 'ok that helps lol. I\'m at 14 and doubting everything'],
      ['m', 'what flipped it for us: lead with retention, not TAM'],
      ['p', 'huh. our retention is actually our best number'],
    ]],
    ['Co-founder', [
      ['p', 'how did you split equity with your cofounder?'],
      ['m', '50/50, 4yr vesting, 1yr cliff. scary but no regrets'],
      ['p', 'we\'re stuck between 50/50 and 60/40 since I started 6 months earlier'],
      ['m', 'fair either way. just get the cliff in writing, it saved us once'],
    ]],
    ['Pricing', [
      ['p', 'be honest: is $49/mo too much for a solo tool?'],
      ['m', 'depends. if it saves them 2h a week, no way'],
      ['p', 'mostly freelancers 🤔'],
      ['m', 'then try $29 + an annual plan. worked really well for us'],
      ['p', 'trying it tonight. thanks, genuinely'],
    ]],
  ];
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const live = () => chat.closest('.cell').classList.contains('in') && !document.hidden && !$('v-home').hidden;
  const add = (cls, text) => { const el = document.createElement('p'); el.className = cls; el.textContent = text; log.append(el); return el; };
  async function play() {
    for (let c = 0; ; c = (c + 1) % CONVOS.length) {
      while (!live()) await wait(500);
      const [t, msgs] = CONVOS[c];
      log.classList.add('out'); await wait(400);
      log.replaceChildren(); log.classList.remove('out'); topic.textContent = t;
      for (const [who, text] of msgs) {
        if (who === 'p') {
          const dots = add('bub peer typing-bub', ''); dots.innerHTML = '<i></i><i></i><i></i>'; // static markup
          await wait(900 + text.length * 16); dots.remove(); add('bub peer', text);
        } else {
          input.classList.add('on');
          for (let i = 1; i <= text.length; i++) { input.textContent = text.slice(Math.max(0, i - 34), i); await wait(22 + Math.random() * 30); } // tail only, so the field stays one line
          await wait(300); input.classList.remove('on'); input.textContent = 'Message…';
          log.querySelector('.seen')?.remove(); add('bub me', text);
          await wait(700); add('seen', 'Seen ✓✓');
        }
        await wait(800);
      }
      await wait(3000);
    }
  }
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) play();
}

const reveal = new IntersectionObserver((entries) => {
  for (const e of entries) if (e.isIntersecting) { e.target.classList.add('in'); reveal.unobserve(e.target); }
}, { rootMargin: '0px 0px -8% 0px' });
for (const el of document.querySelectorAll('.reveal')) reveal.observe(el);


// ---------- boot ----------
document.addEventListener('visibilitychange', () => { // mobile tabs get suspended: reconnect on resume
  if (document.visibilityState === 'visible' && chat && !chat.ended && chat.ws?.readyState !== WebSocket.OPEN) {
    clearTimeout(chat.retry); chat.attempt = 0; connectRoom();
  }
});
setInterval(() => send({ t: 'ping' }), 25000); // keeps idle connections through proxies

// ---------- voice messages: tap the mic, talk (up to a minute), send; clips play inline with a waveform ----------
// Unlocks after a real back-and-forth (UNLOCK, enforced by the server too). Audio stays in the room and is wiped with it.
const VOICE_MIME = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus'].find((t) => window.MediaRecorder?.isTypeSupported?.(t));
const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
let rec = null; // the recording in progress
function voiceUnlocked() {
  const n = (from) => $('log').querySelectorAll(`.msg[data-from="${from}"]`).length;
  const me = n('me'), peer = n('peer');
  return me >= UNLOCK.each && peer >= UNLOCK.each && me + peer >= UNLOCK.total;
}
function updateMic() {
  const on = voiceUnlocked();
  $('mic').classList.toggle('locked', !on);
  $('mic').title = on ? 'Record a voice message' : 'Voice messages unlock after a few messages each';
}
// WhatsApp-style: hold the mic and talk, release to send; slide left to cancel, slide up to lock (hands-free).
// A mouse click starts hands-free right away, like WhatsApp Web.
const micBtn = $('mic');
let hold = null; // the finger on the mic: { x, y, t }
function lockedHint() { if (!chat.micHint) { chat.micHint = true; sys('Voice messages unlock once you\'ve both sent a few messages.'); } }
micBtn.addEventListener('pointerdown', (e) => {
  if (e.button > 0 || !chat || chat.ended || rec) return;
  e.preventDefault();
  if (!voiceUnlocked()) return lockedHint();
  if (e.pointerType === 'mouse') return startRec(true);
  try { micBtn.setPointerCapture(e.pointerId); } catch {} // keeps moves coming while the finger slides off the button
  hold = { x: e.clientX, y: e.clientY, t: performance.now() };
  startRec(false);
});
micBtn.addEventListener('pointermove', (e) => {
  if (!hold || !rec || rec.locked) return;
  const dx = Math.max(-140, Math.min(0, e.clientX - hold.x)), dy = Math.max(-90, Math.min(0, e.clientY - hold.y));
  const slideX = Math.abs(dx) > Math.abs(dy); // one direction at a time
  micBtn.style.setProperty('--dx', `${slideX ? dx : 0}px`); micBtn.style.setProperty('--dy', `${slideX ? 0 : dy}px`);
  $('rec').style.setProperty('--slide', (slideX ? -dx / 110 : 0).toFixed(2));
  $('composer').style.setProperty('--lift', (slideX ? 0 : -dy / 70).toFixed(2));
  if (slideX && dx <= -110) { resetHold(); stopRec(false); sfx('leave'); navigator.vibrate?.(20); }
  else if (!slideX && dy <= -70) { resetHold(); lockRec(); }
});
function resetHold() {
  hold = null;
  for (const [el, k] of [[micBtn, '--dx'], [micBtn, '--dy'], [$('rec'), '--slide'], [$('composer'), '--lift']]) el.style.removeProperty(k);
}
const endHold = (e) => {
  if (!hold) return;
  const quick = performance.now() - hold.t < 350;
  resetHold();
  if (!rec || rec.locked) return; // still waiting for the mic (handled in startRec), or locked hands-free
  if (quick || e.type === 'pointercancel') { stopRec(false); if (quick) toast('Hold to record, release to send'); return; }
  stopRec(true);
};
micBtn.addEventListener('pointerup', endHold);
micBtn.addEventListener('pointercancel', endHold);
micBtn.addEventListener('contextmenu', (e) => e.preventDefault()); // long-press shouldn't open the phone's menu
function lockRec() {
  if (!rec) return;
  rec.locked = true;
  $('rec').classList.remove('hold'); $('composer').classList.add('rec-locked');
  sfx('tap'); navigator.vibrate?.(10);
}
async function startRec(locked) {
  if (!VOICE_MIME || !navigator.mediaDevices?.getUserMedia) { hold = null; return toast('Voice messages aren\'t supported in this browser.'); }
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); }
  catch { hold = null; return toast('Microphone access is blocked. Allow it in your browser to send voice messages.'); }
  if ((!locked && !hold) || !chat || chat.ended || rec) { // finger lifted while the browser asked for the mic
    stream.getTracks().forEach((t) => t.stop());
    if (!locked) toast('Hold to record, release to send');
    return;
  }
  let mr, ac;
  try {
    mr = new MediaRecorder(stream, { mimeType: VOICE_MIME, audioBitsPerSecond: 24000 });
    mr.start(250);
    ac = new AudioContext();
  } catch { // a failed start must not leave the mic stuck
    stream.getTracks().forEach((t) => t.stop()); ac?.close(); hold = null; resetHold();
    return toast('Couldn\'t start recording. Try again.');
  }
  const an = ac.createAnalyser(), buf = new Uint8Array(256);
  an.fftSize = 256; ac.createMediaStreamSource(stream).connect(an);
  rec = { mr, stream, ac, chunks: [], levels: [], start: performance.now(), send: false, locked };
  mr.ondataavailable = (e) => { if (e.data.size) rec?.chunks.push(e.data); };
  mr.onstop = finishRec;
  sfx('tap'); navigator.vibrate?.(15);
  $('composer').classList.add('recording'); $('composer').classList.toggle('rec-locked', locked);
  $('rec').hidden = false; $('rec').classList.toggle('hold', !locked); $('rec-time').textContent = '0:00';
  const bars = $('rec-wave'), N = 60; bars.replaceChildren(...Array.from({ length: N }, () => document.createElement('i'))); // empty bars draw as dots
  $('rec').classList.remove('paused');
  const first = !localStorage.getItem('pf:voice-note');
  $('rec-note').textContent = first ? 'Heads-up: your voice may identify you.' : '';
  if (first) { localStorage.setItem('pf:voice-note', '1'); toast('Heads-up: your voice may identify you.'); }
  rec.tick = setInterval(() => {
    if (rec.pausedAt) return; // paused: time and waveform hold still
    an.getByteTimeDomainData(buf);
    let peak = 0; for (const v of buf) peak = Math.max(peak, Math.abs(v - 128) / 128);
    rec.levels.push(peak);
    const recent = rec.levels.slice(-N), pad = N - recent.length; // newest on the right, like WhatsApp
    for (let i = 0; i < N; i++) bars.children[i].style.setProperty('--h', i < pad ? 0 : Math.min(1, recent[i - pad] * 2.2).toFixed(2));
    const s = recElapsed();
    $('rec-time').textContent = s >= VOICE.maxSec - 10 ? `0:${String(Math.max(0, Math.ceil(VOICE.maxSec - s))).padStart(2, '0')} left` : fmt(s);
    $('rec').classList.toggle('ending', s >= VOICE.maxSec - 10);
    if (s >= VOICE.maxSec) { resetHold(); stopRec(true); } // the limit sends it, nothing is lost
  }, 100);
}
function stopRec(send) {
  if (!rec || rec.stopping) return;
  rec.stopping = true; rec.send = send; rec.dur = recElapsed();
  clearInterval(rec.tick);
  if (rec.mr.state !== 'inactive') rec.mr.stop(); else finishRec();
}
$('rec-x').onclick = () => stopRec(false);
$('rec-send').onclick = () => stopRec(true);
const recElapsed = () => ((rec.pausedAt || performance.now()) - rec.start) / 1000;
$('rec-pause').onclick = () => {
  if (!rec || rec.stopping) return;
  if (rec.pausedAt) { rec.start += performance.now() - rec.pausedAt; rec.pausedAt = 0; rec.mr.resume(); }
  else { rec.pausedAt = performance.now(); rec.mr.pause(); }
  const p = !!rec.pausedAt;
  $('rec').classList.toggle('paused', p);
  $('rec-pause').setAttribute('aria-label', p ? 'Resume recording' : 'Pause recording');
  sfx('tap');
};
async function finishRec() {
  const r = rec; rec = null;
  if (!r) return;
  r.stream.getTracks().forEach((t) => t.stop()); r.ac.close();
  $('composer').classList.remove('recording', 'rec-locked'); $('rec').hidden = true; $('rec').classList.remove('ending', 'hold');
  if (!r.send || r.dur < 0.7 || !chat || chat.ended) return;
  const blob = new Blob(r.chunks, { type: r.mr.mimeType || VOICE_MIME });
  const audio = await new Promise((ok) => { const fr = new FileReader(); fr.onload = () => ok(String(fr.result).split(',')[1] || ''); fr.readAsDataURL(blob); });
  if (audio.length > VOICE.maxB64) return toast('That voice message is too long to send.');
  // 32 bars, 0–9, scaled to the loudest moment so quiet speakers still get a visible shape.
  const max = Math.max(0.01, ...r.levels), per = Math.max(1, r.levels.length / VOICE.bars);
  const peaks = Array.from({ length: VOICE.bars }, (_, i) => {
    const part = r.levels.slice(Math.floor(i * per), Math.floor((i + 1) * per));
    return Math.round(9 * Math.max(0, ...part) / max);
  });
  const m = { id: crypto.randomUUID(), kind: 'voice', audio, mime: (r.mr.mimeType || VOICE_MIME).replace(/\s+/g, ''), dur: Math.min(VOICE.maxSec, r.dur), peaks, mine: true, re: replyTo };
  chat.pending.set(m.id, m);
  addMsg(m);
  send(voiceFrame(m)); sfx('send');
  cancelReply();
}
const voiceFrame = (m) => ({ t: 'voice', id: m.id, audio: m.audio, mime: m.mime, dur: m.dur, peaks: m.peaks, re: m.re?.seq });

// Playback: one shared player; history clips are fetched from the room the first time they're played.
const player = new Audio();
let playing = null; // the .voice element now playing
function voiceEl(m) {
  const v = document.createElement('div'); v.className = 'voice';
  if (m.audio) v.dataset.src = `data:${m.mime};base64,${m.audio}`;
  v.dataset.dur = m.dur;
  const play = document.createElement('button'); play.type = 'button'; play.className = 'v-play'; play.setAttribute('aria-label', 'Play voice message');
  play.innerHTML = '<svg class="i-play" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5z"/></svg><svg class="i-pause" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5h3v14H8zM13 5h3v14h-3z"/></svg>'; // static markup
  const wave = document.createElement('span'); wave.className = 'v-wave'; wave.setAttribute('aria-hidden', 'true');
  for (const p of m.peaks || []) { const i = document.createElement('i'); i.style.setProperty('--h', (0.18 + 0.82 * p / 9).toFixed(2)); wave.append(i); }
  const dur = document.createElement('span'); dur.className = 'v-dur'; dur.textContent = fmt(m.dur);
  const meta = document.createElement('span'); meta.className = 'v-meta'; meta.append(dur);
  const track = document.createElement('span'); track.className = 'v-track'; track.append(wave, meta);
  v.append(play, track);
  return v;
}
function stopPlaying() {
  if (!playing) return;
  player.pause(); playing.classList.remove('playing');
  playing.querySelector('.v-dur').textContent = fmt(Number(playing.dataset.dur));
  for (const i of playing.querySelectorAll('.v-wave i')) i.classList.remove('on');
  playing.style.setProperty('--p', 0); playing.classList.remove('started');
  playing = null;
}
function playVoice(v) {
  if (playing === v) return stopPlaying();
  stopPlaying();
  if (!v.dataset.src) { // history clip: ask the room for the audio, then play
    v.classList.add('loading');
    send({ t: 'getvoice', seq: Number(v.closest('.msg').dataset.seq) });
    return;
  }
  playing = v; v.classList.add('playing', 'started');
  player.src = v.dataset.src;
  const seek = Number(v.dataset.seek || 0); delete v.dataset.seek;
  if (seek) player.addEventListener('loadedmetadata', () => { player.currentTime = seek * (Number(v.dataset.dur) || player.duration); }, { once: true });
  player.play().catch(() => { toast('This voice message can\'t play in this browser.'); stopPlaying(); });
}
player.ontimeupdate = () => {
  if (!playing) return;
  const total = Number(playing.dataset.dur) || player.duration || 1, at = player.currentTime;
  playing.querySelector('.v-dur').textContent = fmt(Math.max(0, total - at));
  const bars = playing.querySelectorAll('.v-wave i'), upTo = Math.round(bars.length * Math.min(1, at / total));
  bars.forEach((b, i) => b.classList.toggle('on', i < upTo));
  playing.style.setProperty('--p', Math.min(1, at / total).toFixed(3));
};
player.onended = stopPlaying;
function gotVoice(m) {
  const v = document.querySelector(`.msg[data-seq="${Number(m.seq)}"] .voice`);
  if (!v) return;
  v.dataset.src = `data:${m.mime};base64,${m.audio}`; v.classList.remove('loading');
  playVoice(v);
}
$('log').addEventListener('click', (e) => {
  const v = e.target.closest('.voice');
  if (!v) return;
  e.stopImmediatePropagation(); // voice controls don't open the message menu
  const wave = e.target.closest('.v-wave');
  if (wave) { // tap the waveform to jump there, like WhatsApp
    const r = wave.getBoundingClientRect(), f = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
    if (playing === v) player.currentTime = f * (Number(v.dataset.dur) || player.duration);
    else { v.dataset.seek = f; playVoice(v); }
  } else if (e.target.closest('.v-play')) playVoice(v);
}, true);

const saved = JSON.parse(sessionStorage.getItem('pf:room') || 'null');
if (saved) openRoom({ ...saved, since: 0 }); // refresh restores the conversation within the reconnect window
else {
  // A search or chat can't be resumed from a bare URL, so those land on home.
  const v = viewFor(location.pathname);
  show(v === 'search' || v === 'chat' ? 'home' : v, 'replace');
  if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
  if (goal !== null) history.replaceState(null, '', location.pathname + location.hash);
  if (goalOk && v === 'home') startSearch();
}
// Back / forward buttons move between screens; leaving the chat screen this way ends the chat, like any other nav.
addEventListener('popstate', () => {
  const v = viewFor(location.pathname);
  if (chat && v !== 'chat') leaveRoom();
  if (v === 'chat' && chat) return show('chat', 'none');
  show(v === 'search' || v === 'chat' ? 'home' : v, 'replace');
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

// Keep the chat inside the visible viewport: iOS pans the page when the keyboard opens instead of resizing it.
if (window.visualViewport) {
  const vv = window.visualViewport, root = document.documentElement;
  const fit = () => {
    const log = $('log'), stick = log && log.scrollHeight - log.scrollTop - log.clientHeight < 80;
    root.style.setProperty('--vvh', `${vv.height}px`);
    root.style.setProperty('--vvt', `${vv.offsetTop}px`);
    if (stick) log.scrollTop = log.scrollHeight;
  };
  vv.addEventListener('resize', fit); vv.addEventListener('scroll', fit); fit();
}

// Name and startup the founder chose to show on match: startup name, else the website's domain.
function introOf(card) {
  let brand = card.startup || '';
  if (!brand && card.website) try { brand = new URL(/^https?:\/\//i.test(card.website) ? card.website : 'https://' + card.website).hostname.replace(/^www\./, ''); } catch {}
  return { name: card.name || '', brand };
}

// ---------- message menu (iMessage-style): tapbacks, Reply, Copy ----------
// One emoji per founder per message; picking the same one again removes it.
const menu = document.createElement('div');
menu.className = 'msg-menu'; menu.hidden = true;
const reactBar = document.createElement('div');
reactBar.className = 'react-bar'; reactBar.setAttribute('role', 'group'); reactBar.setAttribute('aria-label', 'Reactions');
for (const e of REACTIONS) {
  const b = document.createElement('button');
  b.type = 'button'; b.textContent = e; b.setAttribute('aria-label', `React ${e}`);
  b.onclick = (ev) => { ev.stopPropagation(); sendReact(e); };
  reactBar.append(b);
}
const acts = document.createElement('div'); acts.className = 'menu-acts';
for (const [label, fn] of [['Reply', () => startReply(menu.target)], ['Copy', () => navigator.clipboard?.writeText(menu.target.querySelector('.txt').textContent)]]) {
  const b = document.createElement('button');
  b.type = 'button'; b.textContent = label; b.dataset.act = label;
  b.onclick = (ev) => { ev.stopPropagation(); const t = menu.target; closeMenu(); if (t) fn(); };
  acts.append(b);
}
menu.append(reactBar, acts);
function openMenu(msgEl) {
  if (!msgEl?.dataset.seq || chat?.ended) return;
  closeMenu();
  menu.target = msgEl;
  msgEl.classList.add('menu-target'); $('log').classList.add('menu-open');
  msgEl.querySelector('.bwrap').append(menu);
  for (const b of reactBar.children) b.classList.toggle('on', b.textContent === msgEl.dataset.me);
  acts.querySelector('[data-act="Copy"]').hidden = msgEl.classList.contains('is-voice');
  menu.classList.toggle('below', msgEl.offsetTop - $('log').scrollTop < 80); // no room above: open downwards
  menu.hidden = false;
  reactBar.firstElementChild.focus({ preventScroll: true });
}
function closeMenu() {
  if (menu.hidden) return;
  menu.hidden = true;
  menu.target?.classList.remove('menu-target'); $('log').classList.remove('menu-open');
}
function sendReact(e) {
  const el = menu.target; closeMenu();
  if (el) { sfx('tap'); send({ t: 'react', seq: Number(el.dataset.seq), emoji: el.dataset.me === e ? '' : e }); }
}
function setReacts(el, r) {
  el.dataset.me = r.me || '';
  el.querySelector('.reacts')?.remove();
  el.classList.toggle('has-r', !!(r.me || r.peer));
  if (!r.me && !r.peer) return;
  const b = document.createElement('span');
  b.className = 'reacts';
  for (const [e, who] of r.me && r.me === r.peer ? [[r.me, 'both']] : [[r.peer, 'peer'], [r.me, 'me']]) {
    if (!e) continue;
    const i = document.createElement('i'); i.textContent = e; i.className = who; b.append(i);
  }
  b.setAttribute('aria-label', [r.peer && `Founder reacted ${r.peer}`, r.me && `You reacted ${r.me}`].filter(Boolean).join(', '));
  el.querySelector('.bwrap').append(b);
}

// Replies: the composer shows what you're answering; the message carries its number, the server adds the quote.
function startReply(msgEl) {
  if (!msgEl?.dataset.seq || chat?.ended) return;
  replyTo = { seq: Number(msgEl.dataset.seq), mine: msgEl.dataset.from === 'me', text: msgEl.querySelector('.txt').textContent.slice(0, 140) };
  $('reply-who').textContent = replyTo.mine ? 'Replying to yourself' : `Replying to ${$('peer-name').textContent}`;
  $('reply-text').textContent = replyTo.text;
  $('reply-to').hidden = false;
  input.focus();
}
function cancelReply() { replyTo = null; $('reply-to').hidden = true; }
$('reply-x').onclick = () => { cancelReply(); input.focus(); };
function quoteEl(re) {
  const q = document.createElement('button');
  q.type = 'button'; q.className = 'quote'; q.dataset.re = re.seq;
  const who = document.createElement('b'); who.textContent = re.mine ? 'You' : $('peer-name').textContent;
  const t = document.createElement('span'); t.textContent = re.text; // plain text only
  q.append(who, t);
  q.setAttribute('aria-label', `Reply to: ${re.text}`);
  return q;
}
function jumpTo(seq) {
  const el = document.querySelector(`.msg[data-seq="${Number(seq)}"]`);
  if (!el) return;
  el.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash');
}

$('log').addEventListener('click', (e) => {
  const q = e.target.closest('.quote');
  if (q) { e.stopPropagation(); return jumpTo(q.dataset.re); }
  if (e.target.closest('.msg-menu')) return;
  const hit = e.target.closest('.react-btn, .msg .bubble');
  if (!hit || swipe.moved) return;
  e.stopPropagation();
  const msgEl = hit.closest('.msg');
  if (!menu.hidden && menu.target === msgEl) closeMenu(); else openMenu(msgEl);
});
document.addEventListener('click', (e) => { if (!menu.hidden && !menu.contains(e.target)) closeMenu(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { closeMenu(); if (replyTo && document.activeElement === input) cancelReply(); } });

// Swipe a bubble right to reply (touch), like iMessage/WhatsApp.
const swipe = { el: null, x: 0, y: 0, dx: 0, moved: false };
$('log').addEventListener('pointerdown', (e) => {
  const b = e.target.closest('.msg .bubble');
  if (!b || e.pointerType === 'mouse') return;
  Object.assign(swipe, { el: b, x: e.clientX, y: e.clientY, dx: 0, moved: false });
});
$('log').addEventListener('pointermove', (e) => {
  if (!swipe.el) return;
  const dx = e.clientX - swipe.x, dy = e.clientY - swipe.y;
  if (!swipe.moved && Math.abs(dy) > Math.abs(dx)) { swipe.el = null; return; } // vertical: let the log scroll
  if (dx < 4) return;
  swipe.moved = true; swipe.dx = Math.min(dx, 80);
  swipe.el.style.setProperty('--sx', `${swipe.dx}px`);
  swipe.el.classList.toggle('swipe-ready', swipe.dx > 56);
});
const endSwipe = () => {
  if (!swipe.el) return;
  const b = swipe.el; swipe.el = null;
  b.style.removeProperty('--sx'); b.classList.remove('swipe-ready');
  if (swipe.dx > 56) startReply(b.closest('.msg'));
  setTimeout(() => { swipe.moved = false; }, 0); // swallow the click that follows a swipe
};
$('log').addEventListener('pointerup', endSwipe);
$('log').addEventListener('pointercancel', endSwipe);

// FAQ: a click anywhere outside the list closes the open answer (opening another closes it via <details name>).
document.addEventListener('click', (e) => {
  if (!e.target.closest('.faq')) document.querySelector('.faq details[open]')?.removeAttribute('open');
});
