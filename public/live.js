// Live activity under the "start a chat" buttons on topic and guide pages. Real counts only, and only once
// they mean something; otherwise the line stays hidden (an empty "0 online" makes people leave).
const lines = document.querySelectorAll('[data-live]');
if (lines.length) fetch('/api/presence').then((r) => r.json()).then((s) => {
  const n = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });
  const text = s.searching >= 2 ? `● ${s.searching} founders looking for a chat right now`
    : s.conversations >= 100 && s.countries >= 10 ? `${n.format(s.conversations)} founder conversations so far, in ${s.countries} countries`
    : '';
  if (text) for (const el of lines) { el.textContent = text; el.hidden = false; }
}).catch(() => {});
