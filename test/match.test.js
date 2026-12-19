import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pairUp, score, threshold, canPair } from '../src/match.js';

const t = (tag, o = {}) => ({ tag, avoid: [], intent: 'any', industry: '', stage: '', joinedAt: 0, ...o });

test('pairs two founders and never puts anyone in two pairs', () => {
  const pool = Array.from({ length: 101 }, (_, i) => t('t' + i, { joinedAt: i }));
  const pairs = pairUp(pool, 1000);
  assert.equal(pairs.length, 50);
  const seen = new Set(pairs.flat());
  assert.equal(seen.size, 100);
});

test('never self-matches (same browser in two tabs)', () => {
  assert.deepEqual(pairUp([t('a'), t('a')], 60_000), []);
});

test('blocked founders are never paired, even after long waits', () => {
  const a = t('a', { avoid: ['b'] }), b = t('b');
  assert.equal(canPair(a, b), false);
  assert.deepEqual(pairUp([a, b], 10 * 60_000), []);
  assert.deepEqual(pairUp([b, a], 10 * 60_000), []); // block is symmetric
});

test('prefers same intent over a mismatch', () => {
  const a = t('a', { intent: 'growth', joinedAt: 0 });
  const other = t('x', { intent: 'fundraising', joinedAt: 1 });
  const same = t('y', { intent: 'growth', joinedAt: 2 });
  const [[p, q]] = pairUp([a, other, same], 100);
  assert.equal(p, a);
  assert.equal(q, same);
});

test('mismatched intents wait at first, then relax', () => {
  const a = t('a', { intent: 'growth' }), b = t('b', { intent: 'fundraising' });
  assert.deepEqual(pairUp([a, b], 1000), []);
  assert.equal(pairUp([a, b], 10_000).length, 1);
  assert.equal(threshold(60_000), 0);
});

test('dating only ever pairs with dating, even after long waits', () => {
  const d = t('d', { intent: 'dating' });
  for (const o of [t('a'), t('g', { intent: 'growth' })]) assert.deepEqual(pairUp([d, o], 10 * 60_000), []);
  assert.equal(pairUp([d, t('e', { intent: 'dating' })], 0).length, 1);
});

test('industry and stage add to the score', () => {
  const base = score(t('a'), t('b'), 0);
  assert.ok(score(t('a', { industry: 'saas' }), t('b', { industry: 'saas' }), 0) > base);
  assert.ok(score(t('a', { stage: 'mvp' }), t('b', { stage: 'prelaunch' }), 0) > score(t('a', { stage: 'mvp' }), t('b', { stage: 'scaling' }), 0));
});

test('label strips control and bidi characters, collapses spaces, caps length', async () => {
  const { label } = await import('../src/match.js');
  assert.equal(label('  Ravi‮  Teja\n ', 40), 'Ravi Teja');
  assert.equal(label('x'.repeat(80), 40).length, 40);
  assert.equal(label(null, 40), '');
});

test('chat link filter catches links, not ordinary text', async () => {
  const { LINK } = await import('../public/options.js');
  for (const s of ['see https://x.co/a', 'www.spam.biz', 'go to mysite.com now', 'DM me on t.me/foo', 'Buy.AI']) assert.ok(LINK.test(s), s);
  for (const s of ['e.g. this', 'version 3.5 shipped', 'Hi. How are you?', 'end of sentence.Next', 'i.e. no']) assert.ok(!LINK.test(s), s);
});
