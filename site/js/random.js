// SPDX-License-Identifier: GPL-3.0-or-later
// Unbiased random integers from the platform CSPRNG.
(function (root) {
  'use strict';

  const LIMIT = 1e9; // |min|, |max| ≤ 1e9 keeps every range size below 2^32

  function uint32() {
    const buf = new Uint32Array(1);
    root.crypto.getRandomValues(buf);
    return buf[0];
  }

  /** Uniform integer in [min, max], inclusive. */
  function randomInt(min, max) {
    if (!Number.isInteger(min) || !Number.isInteger(max) || min > max ||
        Math.abs(min) > LIMIT || Math.abs(max) > LIMIT) {
      throw new RangeError(`need integers with min ≤ max, both within ±${LIMIT}`);
    }
    const size = max - min + 1;
    const cutoff = 2 ** 32 - (2 ** 32 % size); // rejection sampling avoids modulo bias
    let x;
    do { x = uint32(); } while (x >= cutoff);
    return min + (x % size);
  }

  /**
   * `count` integers in [min, max]. With unique = true no value repeats; this
   * throws if the range holds fewer than `count` values.
   */
  function randomInts(min, max, count, unique = false) {
    if (!Number.isInteger(count) || count < 1) throw new RangeError('count must be a positive integer');
    const size = max - min + 1;
    if (!unique) return Array.from({ length: count }, () => randomInt(min, max));
    if (count > size) throw new RangeError(`only ${size} different values between ${min} and ${max}`);
    if (size <= 10000) { // partial Fisher–Yates shuffle
      const pool = Array.from({ length: size }, (_, i) => min + i);
      for (let i = 0; i < count; i++) {
        const j = randomInt(i, size - 1);
        [pool[i], pool[j]] = [pool[j], pool[i]];
      }
      return pool.slice(0, count);
    }
    const seen = new Set();
    const out = [];
    while (out.length < count) {
      const v = randomInt(min, max);
      if (!seen.has(v)) { seen.add(v); out.push(v); }
    }
    return out;
  }

  const api = { LIMIT, randomInt, randomInts };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.RandomGen = api;
})(globalThis);
