// SPDX-License-Identifier: GPL-3.0-or-later
const test = require('node:test');
const assert = require('node:assert/strict');
const R = require('../site/js/random.js');

test('randomInt stays in range and hits every value', () => {
  const seen = new Set();
  for (let i = 0; i < 5000; i++) {
    const v = R.randomInt(-3, 3);
    assert.ok(Number.isInteger(v) && v >= -3 && v <= 3);
    seen.add(v);
  }
  assert.equal(seen.size, 7);
  assert.equal(R.randomInt(5, 5), 5);
});

test('randomInt handles the widest allowed range', () => {
  for (let i = 0; i < 1000; i++) {
    const v = R.randomInt(-R.LIMIT, R.LIMIT);
    assert.ok(v >= -R.LIMIT && v <= R.LIMIT);
  }
});

test('randomInt rejects bad input', () => {
  assert.throws(() => R.randomInt(5, 1), RangeError);
  assert.throws(() => R.randomInt(0, 1.5), RangeError);
  assert.throws(() => R.randomInt(0, 2e9), RangeError);
});

test('randomInts unique has no repeats, small and large ranges', () => {
  const small = R.randomInts(1, 10, 10, true);
  assert.deepEqual([...small].sort((a, b) => a - b), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  const large = R.randomInts(1, 1e6, 500, true);
  assert.equal(new Set(large).size, 500);
  assert.throws(() => R.randomInts(1, 3, 4, true), RangeError);
});

test('randomInts with repeats returns count values', () => {
  const v = R.randomInts(1, 2, 50);
  assert.equal(v.length, 50);
  assert.ok(v.every((x) => x === 1 || x === 2));
});
