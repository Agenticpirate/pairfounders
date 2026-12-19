// Cookie and analytics consent. The site sets no cookies of its own; browser storage it uses is strictly
// necessary for features you ask for (theme, match settings, blocks, past chats). The only optional part
// is CrispStats analytics, which loads only when allowed:
//  - US visitors: on by default with an opt-out (CCPA/CPRA); a Global Privacy Control signal counts as opting out.
//  - Everyone else (EU/EEA, UK, Switzerland, India, Brazil, Canada and the rest): off until you accept (GDPR, ePrivacy, DPDP, LGPD).
// The Worker sets <html data-cc> to the visitor's country (src/index.js page()); a missing country counts as opt-in.
const KEY = 'pf:consent';
const VERSION = 1;
const MAX_AGE = 365 * 24 * 3600 * 1000; // ask again after a year

const read = () => {
  try {
    const c = JSON.parse(localStorage.getItem(KEY));
    return c && c.v === VERSION && Date.now() - c.at < MAX_AGE ? c : null;
  } catch { return null; }
};
const gpc = navigator.globalPrivacyControl === true;
const optOutRegion = document.documentElement.dataset.cc === 'US';
let loaded = false;

function loadAnalytics() {
  if (loaded) return;
  loaded = true;
  const s = document.createElement('script');
  s.defer = true;
  s.dataset.site = 'cs_pk_515ddfcbd8a1436280d40040';
  s.dataset.domains = 'pairfounders.com';
  s.dataset.api = '/ds2jvn';
  s.src = '/ds2jvn/d.js';
  document.head.append(s);
}

function save(analytics) {
  localStorage.setItem(KEY, JSON.stringify({ v: VERSION, analytics, at: Date.now() }));
  banner?.remove(); banner = null;
  if (analytics) loadAnalytics();
  else if (loaded) location.reload(); // withdrawing consent: reload so the analytics script stops
}

let banner = null;
function show(details = false) {
  banner?.remove();
  const on = read()?.analytics ?? (!gpc && optOutRegion);
  banner = document.createElement('div');
  banner.className = details ? 'consent consent-full' : 'consent';
  banner.setAttribute('role', 'dialog');
  banner.setAttribute('aria-label', 'Cookie and privacy choices');
  const shield = '<svg class="consent-ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3 4 6v6c0 4.5 3.4 8.3 8 9 4.6-.7 8-4.5 8-9V6zM9 12l2 2 4-4"/></svg>';
  banner.innerHTML = details ? `
    <p class="consent-title">${shield}Privacy choices</p>
    <p class="consent-text">No advertising or tracking cookies, and we never sell your data. <a href="/privacy#cookies">Privacy &amp; cookies</a></p>
    <div class="consent-details">
      <label class="consent-row"><input type="checkbox" checked disabled> <span><b>Strictly necessary</b> Always on. Keeps the chat, your settings and blocks working. Stored only in your browser.</span></label>
      <label class="consent-row"><input type="checkbox" id="consent-analytics" ${on ? 'checked' : ''}> <span><b>Analytics</b> CrispStats counts page views, referrers and approximate location. No cookies, no cross-site tracking, no chat content.</span></label>
    </div>
    <div class="consent-actions">
      <button type="button" class="btn btn-secondary" data-c="reject">Reject all</button>
      <button type="button" class="btn btn-primary" data-c="save">Save choices</button>
    </div>` : `
    ${shield}<p class="consent-text">We use cookieless, privacy-friendly analytics to count visits. No ads, no tracking. <a href="/privacy#cookies">Learn more</a></p>
    <div class="consent-actions">
      <button type="button" class="consent-link" data-c="more">Settings</button>
      <button type="button" class="btn btn-secondary" data-c="reject">Reject</button>
      <button type="button" class="btn btn-primary" data-c="accept">Accept</button>
    </div>`;
  banner.addEventListener('click', (e) => {
    const c = e.target.closest('[data-c]')?.dataset.c;
    if (c === 'accept') save(true);
    else if (c === 'reject') save(false);
    else if (c === 'save') save(banner.querySelector('#consent-analytics').checked);
    else if (c === 'more') show(true);
  });
  document.body.append(banner);
  if (details) banner.querySelector('#consent-analytics').focus();
}

// Any "Cookie settings" link or button on the page reopens the choices.
document.addEventListener('click', (e) => {
  if (!e.target.closest('[data-consent]')) return;
  e.preventDefault();
  show(true);
});

const choice = read();
if (choice ? choice.analytics : (!gpc && optOutRegion)) loadAnalytics();
// GPC is a complete answer for the opt-out regions; everyone else without a saved choice is asked.
if (!choice && !(gpc && optOutRegion)) {
  if (document.body) show(); else addEventListener('DOMContentLoaded', () => show());
}
