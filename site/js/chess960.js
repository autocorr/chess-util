// SPDX-License-Identifier: GPL-3.0-or-later
// Chess960 (Fischer Random) starting positions, numbered 0–959 using the
// standard Scharnagl scheme (position 518 is the classical setup RNBQKBNR).
(function (root) {
  'use strict';

  // Knight placements among the five squares left after bishops and queen.
  const KNIGHTS = [
    [0, 1], [0, 2], [0, 3], [0, 4], [1, 2],
    [1, 3], [1, 4], [2, 3], [2, 4], [3, 4],
  ];

  const COUNT = 960;
  const STANDARD = 518;

  function emptySquares(rank) {
    const out = [];
    for (let i = 0; i < 8; i++) if (rank[i] === null) out.push(i);
    return out;
  }

  /** Returns the white back rank for position n, e.g. "RNBQKBNR" for 518. */
  function positionFromNumber(n) {
    if (!Number.isInteger(n) || n < 0 || n >= COUNT) {
      throw new RangeError('Chess960 position number must be an integer 0–959');
    }
    const rank = new Array(8).fill(null);
    let q = n;
    rank[(q % 4) * 2 + 1] = 'B'; // light-squared bishop: b, d, f, h
    q = Math.floor(q / 4);
    rank[(q % 4) * 2] = 'B'; // dark-squared bishop: a, c, e, g
    q = Math.floor(q / 4);
    rank[emptySquares(rank)[q % 6]] = 'Q';
    q = Math.floor(q / 6);
    const free = emptySquares(rank);
    const [k1, k2] = KNIGHTS[q];
    rank[free[k1]] = 'N';
    rank[free[k2]] = 'N';
    const [a, b, c] = emptySquares(rank); // king always sits between the rooks
    rank[a] = 'R';
    rank[b] = 'K';
    rank[c] = 'R';
    return rank.join('');
  }

  /** Uniformly random position number using the platform CSPRNG. */
  function randomNumber() {
    const limit = 65536 - (65536 % COUNT); // rejection sampling avoids modulo bias
    const buf = new Uint16Array(1);
    do {
      root.crypto.getRandomValues(buf);
    } while (buf[0] >= limit);
    return buf[0] % COUNT;
  }

  /** X-FEN for the starting position (KQkq is unambiguous at the start). */
  function toFen(backRank) {
    return `${backRank.toLowerCase()}/pppppppp/8/8/8/8/PPPPPPPP/${backRank} w KQkq - 0 1`;
  }

  const api = { COUNT, STANDARD, positionFromNumber, randomNumber, toFen };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Chess960 = api;
})(globalThis);
