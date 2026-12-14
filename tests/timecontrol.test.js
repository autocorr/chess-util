// SPDX-License-Identifier: GPL-3.0-or-later
const test = require('node:test');
const assert = require('node:assert/strict');
const TC = require('../site/js/timecontrol.js');

const S = 1000;
const tc = (mode, base, inc = 0, periods = 0) => ({ mode, base: base * S, inc: inc * S, periods });

test('fischer adds increment on a move, not on flag', () => {
  const t = tc('fischer', 60, 2);
  let st = TC.initial(t);
  assert.equal(TC.view(t, st, 0, 0, 10 * S).ms, 50 * S);
  st = TC.commit(t, st, 0, 10 * S, true);
  assert.deepEqual(st.rem, [52 * S, 60 * S]);
  assert.equal(TC.view(t, st, 1, 1, 61 * S).out, true);
});

test('simple delay does not count the first inc of a turn', () => {
  const t = tc('delay', 60, 5);
  const st = TC.initial(t);
  assert.equal(TC.view(t, st, 0, 0, 4 * S).ms, 60 * S);
  assert.equal(TC.view(t, st, 0, 0, 7 * S).ms, 58 * S);
  assert.deepEqual(TC.commit(t, st, 0, 3 * S, true).rem, [60 * S, 60 * S]);
  assert.deepEqual(TC.commit(t, st, 0, 8 * S, true).rem, [57 * S, 60 * S]);
});

test('bronstein gives back time used up to the delay', () => {
  const t = tc('bronstein', 60, 5);
  const st = TC.initial(t);
  assert.deepEqual(TC.commit(t, st, 0, 3 * S, true).rem, [60 * S, 60 * S]);
  assert.deepEqual(TC.commit(t, st, 0, 8 * S, true).rem, [57 * S, 60 * S]);
});

test('hourglass moves time used to the opponent', () => {
  const t = tc('hourglass', 60);
  let st = TC.initial(t);
  assert.equal(TC.view(t, st, 0, 0, 10 * S).ms, 50 * S);
  assert.equal(TC.view(t, st, 1, 0, 10 * S).ms, 70 * S, 'opponent gains while waiting');
  st = TC.commit(t, st, 0, 10 * S, true);
  assert.deepEqual(st.rem, [50 * S, 70 * S]);
  assert.equal(st.rem[0] + st.rem[1], 120 * S, 'total time is constant');
  assert.equal(TC.view(t, st, 0, 0, 50 * S).out, true);
});

test('byo-yomi: main time first, then periods', () => {
  const t = tc('byoyomi', 10, 30, 3);
  let st = TC.initial(t);
  assert.deepEqual(TC.view(t, st, 0, 0, 4 * S), { ms: 6 * S, periods: 3, byo: false, out: false });
  // 10 s main + 5 s into the first period
  assert.deepEqual(TC.view(t, st, 0, 0, 15 * S), { ms: 25 * S, periods: 3, byo: true, out: false });
  // 10 + 30 + 12: first period used up, 18 s left in the second
  assert.deepEqual(TC.view(t, st, 0, 0, 52 * S), { ms: 18 * S, periods: 2, byo: true, out: false });
  st = TC.commit(t, st, 0, 52 * S, true);
  assert.deepEqual(st, { rem: [0, 10 * S], periods: [2, 3], moves: [1, 0] });
  // Waiting player in byo-yomi shows a full period.
  assert.deepEqual(TC.view(t, st, 0, 1, 1 * S), { ms: 30 * S, periods: 2, byo: true, out: false });
  // Moving within a period keeps all remaining periods.
  st = TC.commit(t, st, 0, 29 * S, true);
  assert.deepEqual(st.periods, [2, 3]);
  // Running through both remaining periods loses on time.
  assert.equal(TC.view(t, st, 0, 0, 59 * S).out, false);
  assert.equal(TC.view(t, st, 0, 0, 60 * S).out, true);
});

test('byo-yomi with no main time starts in periods', () => {
  const t = tc('byoyomi', 0, 10, 1);
  const st = TC.initial(t);
  assert.deepEqual(TC.view(t, st, 0, null, 0), { ms: 10 * S, periods: 1, byo: true, out: false });
  assert.deepEqual(TC.view(t, st, 0, 0, 4 * S), { ms: 6 * S, periods: 1, byo: true, out: false });
  assert.equal(TC.view(t, st, 0, 0, 10 * S).out, true);
});

test('handicap: each player starts with their own time', () => {
  const t = { mode: 'fischer', base: [300 * S, 120 * S], inc: 2 * S, periods: 0 };
  let st = TC.initial(t);
  assert.deepEqual(st.rem, [300 * S, 120 * S]);
  assert.equal(TC.view(t, st, 1, 1, 20 * S).ms, 100 * S);
  st = TC.commit(t, st, 1, 20 * S, true);
  assert.deepEqual(st.rem, [300 * S, 102 * S]);
});

test('multi-stage: time is added when a player completes the set move', () => {
  // 90 min for 40 moves, then 30 min for the rest, +30 s per move.
  const t = { ...tc('fischer', 90 * 60, 30), stages: [{ at: 40, add: 30 * 60 * S }] };
  let st = TC.initial(t);
  for (let i = 0; i < 39; i++) st = TC.commit(t, st, 0, 60 * S, true);
  assert.equal(st.moves[0], 39);
  assert.equal(st.rem[0], (90 * 60 - 39 * 30) * S);
  assert.deepEqual(TC.nextStage(t, st.moves[0]), { at: 40, add: 30 * 60 * S });
  st = TC.commit(t, st, 0, 60 * S, true); // move 40
  assert.equal(st.rem[0], (90 * 60 - 40 * 30 + 30 * 60) * S);
  assert.equal(TC.nextStage(t, st.moves[0]), null);
  st = TC.commit(t, st, 0, 60 * S, true); // move 41: no more stages
  assert.equal(st.rem[0], (90 * 60 - 41 * 30 + 30 * 60) * S);
  assert.deepEqual(st.moves, [41, 0]);
});

test('multi-stage: several stages, and no stage time on a flag', () => {
  const t = { ...tc('fischer', 10), stages: [{ at: 1, add: 60 * S }, { at: 2, add: 30 * S }] };
  let st = TC.commit(t, TC.initial(t), 0, 2 * S, true);
  assert.equal(st.rem[0], 68 * S);
  st = TC.commit(t, st, 0, 8 * S, true);
  assert.equal(st.rem[0], 90 * S);
  const flagged = TC.commit(t, TC.initial(t), 1, 99 * S, false);
  assert.deepEqual(flagged.moves, [0, 0]);
});

test('flag zeroes the player and keeps the opponent', () => {
  for (const mode of TC.MODES) {
    const t = tc(mode, 5, 1, 1);
    const st = TC.commit(t, TC.initial(t), 1, 99 * S, false);
    assert.equal(st.rem[1], 0, mode);
    assert.equal(st.periods[1], 0, mode);
  }
});
