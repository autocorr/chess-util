// SPDX-License-Identifier: GPL-3.0-or-later
// Pure time-control rules shared by the clock UI and the unit tests.
//
// A time control `tc` is { mode, base, inc, periods } with base and inc in ms.
// base is either one number for both players or [top, bottom] for handicap games.
// Optional stages [{ at, add }] add `add` ms to a player's clock when they complete
// move number `at` (multi-stage controls such as 90 min for 40 moves, then 30 min).
// Modes:
//   fischer    inc is added after each move
//   delay      the clock waits inc before counting down each turn (US simple delay)
//   bronstein  after each move, the time used is given back, up to inc
//   byoyomi    after the main time, `periods` periods of inc each; finishing a move
//              inside a period keeps it; letting one run out uses it up
//   hourglass  time one player uses is added to the other player's clock
(function (root) {
  'use strict';

  const MODES = ['fischer', 'delay', 'bronstein', 'byoyomi', 'hourglass'];

  /** New per-player state for a time control. */
  function initial(tc) {
    const base = Array.isArray(tc.base) ? tc.base : [tc.base, tc.base];
    return { rem: [base[0], base[1]], periods: [tc.periods, tc.periods], moves: [0, 0] };
  }

  /** The next stage a player who has completed `moves` moves will reach, or null. */
  function nextStage(tc, moves) {
    return (tc.stages || []).find((sg) => sg.at > moves) || null;
  }

  /**
   * What player p's clock shows. `active` is the player whose turn it is (or null)
   * and `e` the ms elapsed in that turn.
   * Returns { ms, periods, byo, out }: ms is the displayed time, byo is true while
   * in byo-yomi, out is true when the player has run out of time.
   */
  function view(tc, st, p, active, e) {
    let rem = st.rem[p];
    let periods = st.periods[p];
    if (active !== p) {
      if (tc.mode === 'hourglass' && active !== null) rem += e;
      if (tc.mode === 'byoyomi' && rem <= 0) return { ms: tc.inc, periods, byo: true, out: periods <= 0 };
      return { ms: rem, periods, byo: false, out: rem <= 0 };
    }
    switch (tc.mode) {
      case 'delay': {
        const ms = rem - Math.max(0, e - tc.inc);
        return { ms, periods, byo: false, out: ms <= 0 };
      }
      case 'byoyomi': {
        if (e < rem) return { ms: rem - e, periods, byo: false, out: false };
        const over = e - rem;
        const used = tc.inc > 0 ? Math.floor(over / tc.inc) : Infinity;
        const left = periods - used;
        if (left <= 0) return { ms: 0, periods: 0, byo: true, out: true };
        return { ms: tc.inc - (over % tc.inc), periods: left, byo: true, out: false };
      }
      default: { // fischer, bronstein, hourglass
        const ms = rem - e;
        return { ms, periods, byo: false, out: ms <= 0 };
      }
    }
  }

  /**
   * End player p's turn after e ms. With moved = true the move was completed
   * (increments and byo-yomi resets apply); with moved = false time ran out.
   * Returns a new state.
   */
  function commit(tc, st, p, e, moved) {
    const rem = st.rem.slice();
    const periods = st.periods.slice();
    const moves = st.moves.slice();
    const q = 1 - p;
    switch (tc.mode) {
      case 'fischer':
        rem[p] = rem[p] - e + (moved ? tc.inc : 0);
        break;
      case 'bronstein':
        rem[p] = rem[p] - e + (moved ? Math.min(e, tc.inc) : 0);
        break;
      case 'delay':
        rem[p] -= Math.max(0, e - tc.inc);
        break;
      case 'hourglass':
        rem[p] -= e;
        rem[q] += e;
        break;
      case 'byoyomi':
        if (e < rem[p]) {
          rem[p] -= e;
        } else {
          const over = e - rem[p];
          rem[p] = 0;
          periods[p] = Math.max(0, periods[p] - (tc.inc > 0 ? Math.floor(over / tc.inc) : periods[p]));
        }
        break;
      default:
        throw new Error(`unknown mode ${tc.mode}`);
    }
    if (moved) {
      moves[p] += 1;
      for (const sg of tc.stages || []) if (sg.at === moves[p]) rem[p] += sg.add;
    } else {
      rem[p] = 0;
      periods[p] = 0;
    }
    return { rem, periods, moves };
  }

  const api = { MODES, initial, view, commit, nextStage };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.TimeControl = api;
})(globalThis);
