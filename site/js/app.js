// SPDX-License-Identifier: GPL-3.0-or-later
// Tab routing (#clock, #960, #960/<n>, #random) and the Chess960 view.
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);

  // ---------- Chess960 view ----------

  const NAMES = { K: 'king', Q: 'queen', R: 'rook', B: 'bishop', N: 'knight' };
  const numInput = $('c960-num');
  const backrankEl = $('c960-backrank');
  const noteEl = $('c960-note');
  const fenEl = $('c960-fen');
  let current = null;

  function renderBackRank(backRank) {
    backrankEl.replaceChildren(...[...backRank].map((p) => {
      const span = document.createElement('span');
      span.textContent = p;
      return span;
    }));
    backrankEl.setAttribute('aria-label', 'White back rank, a to h: ' +
      [...backRank].map((p) => NAMES[p]).join(', '));
  }

  function setPosition(n, { updateHash = true } = {}) {
    n = ((n % Chess960.COUNT) + Chess960.COUNT) % Chess960.COUNT;
    current = n;
    const backRank = Chess960.positionFromNumber(n);
    numInput.value = String(n);
    renderBackRank(backRank);
    noteEl.hidden = n !== Chess960.STANDARD;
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

  const views = { clock: $('view-clock'), 960: $('view-960'), random: $('view-random') };
  const tabs = { clock: $('tab-clock'), 960: $('tab-960'), random: $('tab-random') };

  function route() {
    const [name, arg] = location.hash.replace(/^#/, '').split('/');
    const view = Object.hasOwn(views, name) ? name : 'clock';
    for (const key of Object.keys(views)) {
      views[key].hidden = key !== view;
      if (key === view) tabs[key].setAttribute('aria-current', 'page');
      else tabs[key].removeAttribute('aria-current');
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

  // ---------- theme ----------

  // "auto" follows the system (or an embedding viewer's data-theme); "light" and
  // "dark" are the person's own choice, kept in localStorage.
  const THEME_KEY = 'chess-utils.theme';
  const THEMES = ['auto', 'light', 'dark'];
  const THEME_NAMES = { auto: 'Automatic', light: 'Light', dark: 'Dark' };
  const BAR_COLORS = { light: '#ffffff', dark: '#23252b' };
  const themeBtn = $('btn-theme');
  const themeMetas = [...document.querySelectorAll('meta[name="theme-color"]')];

  function applyTheme(theme) {
    const root = document.documentElement;
    if (theme === 'auto') delete root.dataset.appTheme;
    else root.dataset.appTheme = theme;
    try {
      if (theme === 'auto') localStorage.removeItem(THEME_KEY);
      else localStorage.setItem(THEME_KEY, theme);
    } catch { /* storage unavailable */ }
    // Colour the browser's own bar to match: per system scheme, or fixed when chosen.
    for (const meta of themeMetas) {
      const scheme = meta.media.includes('light') ? 'light' : 'dark';
      meta.content = BAR_COLORS[theme === 'auto' ? scheme : theme];
    }
    const next = THEMES[(THEMES.indexOf(theme) + 1) % THEMES.length];
    themeBtn.dataset.theme = theme;
    themeBtn.setAttribute('aria-label', `Theme: ${THEME_NAMES[theme]}. Switch to ${THEME_NAMES[next]}`);
    themeBtn.title = `Theme: ${THEME_NAMES[theme]}`;
  }

  themeBtn.addEventListener('click', () => {
    const current = document.documentElement.dataset.appTheme || 'auto';
    applyTheme(THEMES[(THEMES.indexOf(current) + 1) % THEMES.length]);
  });
  applyTheme(document.documentElement.dataset.appTheme || 'auto');

  // ---------- offline & install ----------

  // The service worker caches the app so it works offline (needs HTTPS or localhost).
  if ('serviceWorker' in navigator && window.isSecureContext) {
    try {
      navigator.serviceWorker.register('sw.js').catch(() => {});
    } catch { /* blocked, e.g. in a sandboxed frame */ }
  }

  // Chromium-based browsers offer an install prompt; Firefox installs from its menu.
  const installBtn = $('btn-install');
  let installPrompt = null;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    installPrompt = e;
    installBtn.hidden = false;
  });
  installBtn.addEventListener('click', async () => {
    if (!installPrompt) return;
    installPrompt.prompt();
    await installPrompt.userChoice.catch(() => null);
    installPrompt = null;
    installBtn.hidden = true;
  });
  window.addEventListener('appinstalled', () => { installBtn.hidden = true; });
})();
