// Co-founder equity calculator (cofounder-equity-calculator.html). Runs in the browser; nothing is sent anywhere.
export const WEIGHTS = { time: 40, skills: 25, progress: 15, money: 10, idea: 10 };

// scores: one { time, skills, progress, money, idea } per founder, each 0-5. Returns percentages with one decimal that add up to 100.
export function split(scores) {
  const raw = scores.map((s) => Object.entries(WEIGHTS).reduce((sum, [k, w]) => {
    const total = scores.reduce((t, x) => t + x[k], 0);
    return sum + w * (total ? s[k] / total : 1 / scores.length); // nobody scored on it: share that part equally
  }, 0));
  // Work in tenths of a percent and hand the leftovers to the largest remainders, so rounding never loses 0.1%.
  const tenths = raw.map((r) => Math.floor(r * 10 + 1e-9));
  const order = raw.map((r, i) => [r * 10 - tenths[i], i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (let left = 1000 - tenths.reduce((a, b) => a + b, 0), i = 0; left > 0; left--, i++) tenths[order[i % order.length][1]]++;
  return tenths.map((t) => t / 10);
}

// Percent of a founder's own shares that has vested: four years, monthly, nothing before month 12.
export const vested = (months) => (months < 12 ? 0 : (Math.min(months, 48) / 48) * 100);

const form = globalThis.document?.getElementById('equity');
if (form) {
  const out = document.getElementById('equity-out'), fmt = (n) => +n.toFixed(1) + '%';
  const update = () => {
    const n = +form.elements.count.value, months = +form.elements.months.value;
    form.querySelectorAll('[data-f]').forEach((el) => { el.hidden = +el.dataset.f > n; });
    const scores = Array.from({ length: n }, (_, i) => Object.fromEntries(Object.keys(WEIGHTS).map((k) => [k, +form.elements[k + (i + 1)].value])));
    const shares = split(scores), gap = Math.max(...shares) - Math.min(...shares);
    out.querySelectorAll('[data-f]').forEach((row, i) => {
      row.hidden = i >= n; if (i >= n) return;
      row.querySelector('.eq-share').textContent = fmt(shares[i]);
      row.querySelector('.eq-bar i').style.width = shares[i] + '%';
      row.querySelector('.eq-vest').textContent = `${fmt(shares[i] * vested(months) / 100)} vested after ${months} month${months === 1 ? '' : 's'}`;
    });
    document.getElementById('eq-months').textContent = months;
    document.getElementById('equity-note').textContent = gap <= 10
      ? `These shares are close. An equal split of ${fmt(100 / n)} each is simpler, and it is what YC almost always recommends.`
      : `An equal split would be ${fmt(100 / n)} each. Before you agree to a gap this wide, check that it reflects the next four years and not just the work done so far.`;
  };
  form.addEventListener('input', update);
  form.addEventListener('submit', (e) => e.preventDefault());
  form.addEventListener('reset', () => setTimeout(update));
  update();
}
