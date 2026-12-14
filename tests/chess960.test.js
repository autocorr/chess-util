// SPDX-License-Identifier: GPL-3.0-or-later
// Run with: node --test tests/*.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const C960 = require('../site/js/chess960.js');

test('position 518 is the classical setup', () => {
  assert.equal(C960.positionFromNumber(518), 'RNBQKBNR');
});

test('known reference positions', () => {
  assert.equal(C960.positionFromNumber(0), 'BBQNNRKR');
  assert.equal(C960.positionFromNumber(959), 'RKRNNQBB');
});

test('all 960 positions are distinct and legal', () => {
  const seen = new Set();
  for (let n = 0; n < 960; n++) {
    const r = C960.positionFromNumber(n);
    assert.equal(r.length, 8);
    assert.equal([...r].sort().join(''), 'BBKNNQRR', `piece set for ${n}`);
    const b = [...r].map((p, i) => (p === 'B' ? i : -1)).filter((i) => i >= 0);
    assert.notEqual(b[0] % 2, b[1] % 2, `bishops on opposite colours for ${n}`);
    const k = r.indexOf('K');
    assert.ok(r.indexOf('R') < k && k < r.lastIndexOf('R'), `king between rooks for ${n}`);
    seen.add(r);
  }
  assert.equal(seen.size, 960);
});

test('rejects out-of-range numbers', () => {
  assert.throws(() => C960.positionFromNumber(960), RangeError);
  assert.throws(() => C960.positionFromNumber(-1), RangeError);
  assert.throws(() => C960.positionFromNumber(1.5), RangeError);
});

test('random numbers are in range', () => {
  for (let i = 0; i < 2000; i++) {
    const n = C960.randomNumber();
    assert.ok(Number.isInteger(n) && n >= 0 && n < 960);
  }
});

test('FEN', () => {
  assert.equal(
    C960.toFen('RNBQKBNR'),
    'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
  );
});
