import { STAGES } from '../public/options.js';

const STAGE_ORDER = Object.keys(STAGES);
const FULL_WAIT_MS = 30_000;

// Initial hypothesis weights (spec §7); language/region are not collected yet.
export const WEIGHTS = { intent: 35, wait: 25, industry: 15, stage: 10 };

export function canPair(a, b) {
  // Dating is opt-in on both sides: never relaxed by waiting, never matched with 'any'.
  if ((a.intent === 'dating') !== (b.intent === 'dating')) return false;
  return a.tag !== b.tag && !a.avoid.includes(b.tag) && !b.avoid.includes(a.tag);
}

export function score(a, b, now) {
  const intent = a.intent === b.intent || a.intent === 'any' || b.intent === 'any';
  const wait = Math.min(1, (now - Math.min(a.joinedAt, b.joinedAt)) / FULL_WAIT_MS);
  const industry = a.industry && a.industry === b.industry;
  const ia = STAGE_ORDER.indexOf(a.stage), ib = STAGE_ORDER.indexOf(b.stage);
  const stage = ia < 0 || ib < 0 ? 0 : Math.max(0, 1 - Math.abs(ia - ib) / 2);
  return (intent ? WEIGHTS.intent : 0) + WEIGHTS.wait * wait + (industry ? WEIGHTS.industry : 0) + WEIGHTS.stage * stage;
}

// Progressive relaxation: demand an intent-level match at first, accept anyone after ~7s.
export function threshold(waitMs) {
  return Math.max(0, WEIGHTS.intent - (waitMs / 1000) * 5);
}

// Greedy pass, oldest ticket picks first (fairness). Returns disjoint pairs.
// shortcut: O(n²) over waiting tickets per shard; fine to a few thousand waiting, raise LOBBY_SHARDS past that.
export function pairUp(waiting, now) {
  const sorted = [...waiting].sort((x, y) => x.joinedAt - y.joinedAt);
  const used = new Set();
  const pairs = [];
  for (const a of sorted) {
    if (used.has(a)) continue;
    let best = null, bestScore = -1;
    for (const b of sorted) {
      if (b === a || used.has(b) || !canPair(a, b)) continue;
      const s = score(a, b, now);
      if (s > bestScore) { best = b; bestScore = s; }
    }
    if (best && bestScore >= threshold(now - a.joinedAt)) {
      used.add(a); used.add(best);
      pairs.push([a, best]);
    }
  }
  return pairs;
}

// Free text shown to the matched founder: no control or bidi characters, collapsed spaces, capped length.
export function label(v, max) {
  return String(v || '').replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, '').replace(/\s+/g, ' ').trim().slice(0, max);
}
