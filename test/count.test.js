import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shownToday, SHOWN_START, SHOWN_MAX } from '../public/options.js';

test('display count starts at 4,896 each day, only climbs, and is capped', () => {
  const midnight = Date.UTC(2026, 11, 12);
  assert.equal(shownToday(midnight), SHOWN_START);
  let prev = 0;
  for (let t = midnight; t < midnight + 86_400_000; t += 37_000) { const n = shownToday(t); assert.ok(n >= prev); prev = n; }
  assert.ok(prev > 10_000 && prev < 30_000, `end of day ${prev}`);
  assert.equal(shownToday(midnight + 86_400_000), SHOWN_START); // resets next day
  assert.equal(shownToday(midnight, 2_000_000), SHOWN_MAX);
});
