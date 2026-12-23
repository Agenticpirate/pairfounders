import { test } from 'node:test';
import assert from 'node:assert/strict';
import { split, vested } from '../public/equity.js';

const f = (time, skills, progress, money, idea) => ({ time, skills, progress, money, idea });
const sum = (a) => Math.round(a.reduce((x, y) => x + y, 0) * 10) / 10;

test('equal scores give equal shares, and all zeros do not divide by zero', () => {
  assert.deepEqual(split([f(3, 3, 3, 3, 3), f(3, 3, 3, 3, 3)]), [50, 50]);
  assert.deepEqual(split([f(0, 0, 0, 0, 0), f(0, 0, 0, 0, 0)]), [50, 50]);
});

test('shares always add up to 100, including thirds', () => {
  assert.deepEqual(split([f(1, 1, 1, 1, 1), f(1, 1, 1, 1, 1), f(1, 1, 1, 1, 1)]), [33.4, 33.3, 33.3]);
  for (let i = 0; i < 500; i++) {
    const team = Array.from({ length: 2 + (i % 3) }, () => f(...Array.from({ length: 5 }, () => Math.floor(Math.random() * 6))));
    assert.equal(sum(split(team)), 100);
  }
});

test('weights apply: only one founder full time takes the whole time weight', () => {
  assert.deepEqual(split([f(5, 1, 1, 1, 1), f(0, 1, 1, 1, 1)]), [70, 30]);
});

test('vesting: one-year cliff, then monthly to four years', () => {
  assert.deepEqual([0, 11, 12, 30, 48, 60].map(vested), [0, 0, 25, 62.5, 100, 100]);
});
