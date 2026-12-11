// Illustrated founder faces for decoration only (hero crowd). Not real people, never shown as online users.
// face(seed, kind) returns the inner SVG markup for a 64×64 viewBox; the same seed always draws the same face.
// kind: 'f' (longer hair or bun, no beard), 'm' (short, curly, buzz or side part), or omitted for any.

const SKIN = ['#F6D3B3', '#EBB88F', '#D9A06F', '#B97B4D', '#8D5734', '#5E3A22', '#F1C7A0', '#C98C5A'];
const HAIR = ['#1E1B18', '#3A2A1F', '#6B4429', '#A8662F', '#D8B26E', '#7F7F7F', '#2B1D3A', '#B0442C'];
const SHIRT = ['#20231B', '#C6F432', '#5B7CFA', '#F26B5B', '#2F9E8F', '#F2B544', '#9A7BF0', '#E7E5DC', '#3D4A6B'];
const BG = ['#E9F7B5', '#F8DCC6', '#D3E6F7', '#E6DBFA', '#F8D2DA', '#D3F0DB', '#F8ECC0', '#E3E6DC'];

function rng(seed) { // mulberry32: small, deterministic
  let a = (seed * 2654435761) >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export function face(seed, kind) {
  const r = rng(seed + 1), pick = (a) => a[Math.floor(r() * a.length)];
  const skin = pick(SKIN), hair = pick(HAIR), shirt = pick(SHIRT), bg = BG[seed % BG.length];
  const styles = kind === 'f' ? [1, 2, 1, 3] : kind === 'm' ? [0, 3, 4, 5] : [0, 1, 2, 3, 4, 5]; // 0 short, 1 long, 2 bun, 3 curly, 4 buzz, 5 side part
  const style = pick(styles);
  const glasses = r() < 0.28, beard = kind !== 'f' && style !== 1 && style !== 2 && r() < 0.3, smile = r() < 0.75;
  const back = style === 1 ? `<path d="M18 28c0-11 6-17 14-17s14 6 14 17v22H18z" fill="${hair}"/>` : '';
  const top = [
    `<path d="M19.5 29c-1-11 5-17 12.5-17s13.5 6 12.5 17c-2-6-6-9-12.5-9s-10.5 3-12.5 9z" fill="${hair}"/>`,
    `<path d="M19 30c-1.5-11 5-18 13-18s14.5 7 13 18c-3-7-7-10-13-10s-10 3-13 10z" fill="${hair}"/>`,
    `<circle cx="32" cy="10" r="6" fill="${hair}"/><path d="M19.5 29c-1-11 5-16 12.5-16s13.5 5 12.5 16c-2-6-6-8.5-12.5-8.5S21.5 23 19.5 29z" fill="${hair}"/>`,
    [[22, 19], [27, 14.5], [33, 13], [39, 15], [43, 20], [20, 25], [44, 26]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="5.4" fill="${hair}"/>`).join(''),
    `<path d="M20.5 26c0-8 5-12.5 11.5-12.5S43.5 18 43.5 26c-3-4-7-5.5-11.5-5.5S23.5 22 20.5 26z" fill="${hair}" opacity=".85"/>`,
    `<path d="M19.5 30c-1-12 5.5-18 13-18 7 0 13 5 12 15-4-5-9-7-15-6.5-4 .4-7.5 3.5-10 9.5z" fill="${hair}"/>`,
  ][style];
  return `<circle cx="32" cy="32" r="32" fill="${bg}"/>${back}`
    + `<path d="M10 64c1.5-11 10-16.5 22-16.5S52.5 53 54 64z" fill="${shirt}"/>`
    + `<path d="M27.5 40h9v8.5c-1.4 1.6-2.9 2.4-4.5 2.4s-3.1-.8-4.5-2.4z" fill="${skin}"/><path d="M27.5 40h9v8.5c-1.4 1.6-2.9 2.4-4.5 2.4s-3.1-.8-4.5-2.4z" fill="#000" opacity=".12"/>`
    + `<ellipse cx="32" cy="29.5" rx="12" ry="13.5" fill="${skin}"/>`
    + `<ellipse cx="20.3" cy="31" rx="1.8" ry="2.6" fill="${skin}"/><ellipse cx="43.7" cy="31" rx="1.8" ry="2.6" fill="${skin}"/>`
    + (beard ? `<path d="M20.5 31c.5 8.5 5 13 11.5 13s11-4.5 11.5-13c-1.5 3.5-3.5 5-6 5.5-1.6-1.3-3.4-2-5.5-2s-3.9.7-5.5 2c-2.5-.5-4.5-2-6-5.5z" fill="${hair}"/>` : '')
    + top
    + `<circle cx="27.4" cy="30" r="1.5" fill="#1B1A17"/><circle cx="36.6" cy="30" r="1.5" fill="#1B1A17"/>`
    + (glasses ? '<g fill="none" stroke="#1B1A17" stroke-width="1.3"><circle cx="27.4" cy="30" r="3.7"/><circle cx="36.6" cy="30" r="3.7"/><path d="M31.1 30h1.8"/></g>' : '')
    + `<path d="${smile ? 'M28.5 36c2 1.9 5 1.9 7 0' : 'M29 36.4h6'}" fill="none" stroke="#1B1A17" stroke-width="1.4" stroke-linecap="round" opacity=".75"/>`;
}
