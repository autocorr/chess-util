// SPDX-License-Identifier: GPL-3.0-or-later
// Tab routing (#clock, #960, #960/<n>) and the Chess960 view.
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);

  // ---------- Chess960 view ----------

  const GLYPHS = { K: '♚', Q: '♛', R: '♜', B: '♝', N: '♞', P: '♟' };
  const NAMES = { K: 'king', Q: 'queen', R: 'rook', B: 'bishop', N: 'knight' };
  const FILES = 'abcdefgh';
  const boardEl = $('c960-board');
  const numInput = $('c960-num');
  const backrankEl = $('c960-backrank');
  const fenEl = $('c960-fen');
  let current = null;

  function pieceSpan(letter) {
    const span = document.createElement('span');
    const white = letter === letter.toUpperCase();
    span.className = `pc ${white ? 'w' : 'b'}`;
    span.textContent = GLYPHS[letter.toUpperCase()] + '︎'; // force text (not emoji) glyphs
    return span;
  }

  function renderBoard(backRank) {
    const ranks = {
      8: backRank.toLowerCase(), 7: 'pppppppp', 2: 'PPPPPPPP', 1: backRank,
    };
    const frag = document.createDocumentFragment();
    for (let r = 8; r >= 1; r--) {
      for (let f = 0; f < 8; f++) {
        const sq = document.createElement('div');
        sq.className = `sq ${(f + r) % 2 === 1 ? 'dark' : 'light'}`;
        if (ranks[r]) sq.appendChild(pieceSpan(ranks[r][f]));
        if (r === 1) {
          const c = document.createElement('span');
          c.className = 'coord file';
          c.textContent = FILES[f];
          sq.appendChild(c);
        }
        if (f === 0) {
          const c = document.createElement('span');
          c.className = 'coord rank';
          c.textContent = String(r);
          sq.appendChild(c);
        }
        frag.appendChild(sq);
      }
    }
    boardEl.replaceChildren(frag);
    boardEl.setAttribute('aria-label', 'White back rank: ' +
      [...backRank].map((p, i) => `${NAMES[p]} on ${FILES[i]}1`).join(', '));
  }

  function setPosition(n, { updateHash = true } = {}) {
    n = ((n % Chess960.COUNT) + Chess960.COUNT) % Chess960.COUNT;
    current = n;
    const backRank = Chess960.positionFromNumber(n);
    numInput.value = String(n);
    renderBoard(backRank);
    backrankEl.textContent = [...backRank].join(' ');
    if (n === Chess960.STANDARD) {
      const note = document.createElement('small');
      note.textContent = 'classical setup';
      backrankEl.append(note);
    }
    fenEl.textContent = Chess960.toFen(backRank);
    if (updateHash) history.replaceState(null, '', `#960/${n}`);
  }

  async function copyText(text, btn) {
    let ok = false;
    try {
      await navigator.clipboard.writeText(text);
      ok = true;
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try { ok = document.execCommand('copy'); } catch { ok = false; }
      ta.remove();
    }
    const label = btn.dataset.label || btn.textContent;
    btn.dataset.label = label;
    btn.textContent = ok ? 'Copied!' : 'Copy failed';
    clearTimeout(btn._t);
    btn._t = setTimeout(() => { btn.textContent = label; }, 1500);
  }

  $('c960-random').addEventListener('click', () => setPosition(Chess960.randomNumber()));
  $('c960-prev').addEventListener('click', () => setPosition(current - 1));
  $('c960-next').addEventListener('click', () => setPosition(current + 1));
  numInput.addEventListener('change', () => {
    const n = Number(numInput.value);
    if (Number.isInteger(n) && n >= 0 && n < Chess960.COUNT) setPosition(n);
    else numInput.value = String(current);
  });
  $('c960-copy').addEventListener('click', (e) => copyText(fenEl.textContent, e.currentTarget));
  $('c960-share').addEventListener('click', (e) => {
    const url = new URL(location.href);
    url.hash = `960/${current}`;
    copyText(url.toString(), e.currentTarget);
  });

  // ---------- routing ----------

  const views = { clock: $('view-clock'), 960: $('view-960') };
  const tabs = { clock: $('tab-clock'), 960: $('tab-960') };

  function route() {
    const [name, arg] = location.hash.replace(/^#/, '').split('/');
    const view = name === '960' ? '960' : 'clock';
    for (const key of Object.keys(views)) {
      views[key].hidden = key !== view;
      tabs[key].setAttribute('aria-selected', String(key === view));
    }
    document.body.dataset.view = view;
    if (view !== 'clock') window.ChessClock.pause();
    if (view === '960') {
      const n = arg !== undefined && /^\d+$/.test(arg) ? Number(arg) : NaN;
      if (n >= 0 && n < Chess960.COUNT) setPosition(n, { updateHash: false });
      else setPosition(current ?? Chess960.randomNumber());
    }
  }

  window.addEventListener('hashchange', route);
  route();
})();
