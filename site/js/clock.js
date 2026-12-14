// SPDX-License-Identifier: GPL-3.0-or-later
// Two-player chess clock with Fischer increment, simple delay and Bronstein delay.
(function () {
  'use strict';

  const PRESETS = [ // [minutes, increment seconds]
    [1, 0], [2, 1], [3, 0], [3, 2],
    [5, 0], [5, 3], [10, 0], [10, 5],
    [15, 10], [30, 0], [30, 20], [90, 30],
  ];
  const MODES = ['fischer', 'delay', 'bronstein'];
  const STORAGE_KEY = 'chess-utils.clock.v1';
  const DEFAULTS = { base: 300, inc: 3, mode: 'fischer', sound: true };
  const LOW_TIME_MS = 10000;

  const $ = (id) => document.getElementById(id);
  const clockEl = $('clock');
  const panels = [$('player-0'), $('player-1')];
  const timeEls = [$('time-0'), $('time-1')];
  const movesEls = [$('moves-0'), $('moves-1')];
  const delayEls = [$('delay-0'), $('delay-1')];
  const pauseBtn = $('btn-pause');
  const resetBtn = $('btn-reset');
  const settingsBtn = $('btn-settings');
  const fullscreenBtn = $('btn-fullscreen');
  const formatEl = $('clock-format');
  const dialog = $('settings-dialog');
  const form = $('settings-form');
  const fMin = $('set-min');
  const fSec = $('set-sec');
  const fInc = $('set-inc');
  const fMode = $('set-mode');
  const fSound = $('set-sound');
  const presetsEl = $('presets');

  let settings = loadSettings();

  // Game state. Players: 0 = top, 1 = bottom.
  const s = {
    remaining: [0, 0], // ms, valid for the non-active player (and active at turn start)
    moves: [0, 0],
    active: null, // whose clock is running (null before the first tap)
    paused: false,
    flagged: null, // player who ran out of time
    turnStartRemaining: 0,
    turnElapsed: 0, // ms accumulated in previous running segments of this turn
    segStart: 0, // performance.now() when the current segment started
  };
  let rafId = 0;

  // ---------- settings ----------

  function sanitize(o) {
    const int = (v, lo, hi, d) => {
      const n = Math.round(Number(v));
      return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d;
    };
    return {
      base: int(o.base, 1, 36000, DEFAULTS.base),
      inc: int(o.inc, 0, 600, DEFAULTS.inc),
      mode: MODES.includes(o.mode) ? o.mode : DEFAULTS.mode,
      sound: o.sound !== false,
    };
  }

  function loadSettings() {
    try {
      return sanitize({ ...DEFAULTS, ...JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}') });
    } catch {
      return { ...DEFAULTS };
    }
  }

  function saveSettings() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(settings)); } catch { /* private mode */ }
  }

  function formatControl(base, inc, mode) {
    const b = base % 60 === 0 ? String(base / 60) : `${Math.floor(base / 60)}:${String(base % 60).padStart(2, '0')}`;
    if (inc === 0) return `${b} + 0`;
    return `${b} ${{ fischer: '+', delay: 'd', bronstein: 'b' }[mode]} ${inc}`;
  }

  // ---------- timing ----------

  const now = () => performance.now();
  const isStarted = () => s.active !== null || s.flagged !== null;
  const isRunning = () => s.active !== null && !s.paused && s.flagged === null;

  function turnElapsedNow() {
    return s.turnElapsed + (isRunning() ? now() - s.segStart : 0);
  }

  function remainingOf(p) {
    if (p !== s.active || s.flagged !== null) return s.remaining[p];
    const e = turnElapsedNow();
    const used = settings.mode === 'delay' ? Math.max(0, e - settings.inc * 1000) : e;
    return s.turnStartRemaining - used;
  }

  function startTurn(p) {
    s.active = p;
    s.turnStartRemaining = s.remaining[p];
    s.turnElapsed = 0;
    s.segStart = now();
    s.paused = false;
  }

  function press(p) {
    if (s.flagged !== null || anyDialogOpen()) return;
    if (s.active === null) { // first tap: tapping your side starts your opponent's clock
      startTurn(1 - p);
      beep(660, 0.05, 0.12);
      afterStateChange();
      return;
    }
    if (s.paused || p !== s.active) return;
    const elapsed = turnElapsedNow();
    let r = remainingOf(p);
    if (r <= 0) { flag(p); return; }
    const incMs = settings.inc * 1000;
    if (settings.mode === 'fischer') r += incMs;
    else if (settings.mode === 'bronstein') r += Math.min(elapsed, incMs);
    s.remaining[p] = r;
    s.moves[p] += 1;
    startTurn(1 - p);
    beep(660, 0.05, 0.12);
    afterStateChange();
  }

  function pause() {
    if (!isRunning()) return;
    s.turnElapsed += now() - s.segStart;
    s.paused = true;
    afterStateChange();
  }

  function resume() {
    if (s.active === null || !s.paused || s.flagged !== null) return;
    s.segStart = now();
    s.paused = false;
    afterStateChange();
  }

  function flag(p) {
    s.remaining[p] = 0;
    s.flagged = p;
    s.active = null;
    beep(880, 0.25, 0.3, 0);
    beep(880, 0.25, 0.3, 0.35);
    beep(880, 0.6, 0.3, 0.7);
    if (navigator.vibrate) navigator.vibrate([200, 100, 200, 100, 400]);
    afterStateChange();
  }

  function reset() {
    const ms = settings.base * 1000;
    s.remaining = [ms, ms];
    s.moves = [0, 0];
    s.active = null;
    s.paused = false;
    s.flagged = null;
    afterStateChange();
  }

  function tick() {
    rafId = 0;
    if (!isRunning()) return;
    if (remainingOf(s.active) <= 0) { flag(s.active); return; }
    render();
    rafId = requestAnimationFrame(tick);
  }

  function afterStateChange() {
    render();
    if (isRunning() && !rafId) rafId = requestAnimationFrame(tick);
    updateWakeLock();
  }

  // ---------- rendering ----------

  function formatTime(ms) {
    ms = Math.max(0, ms);
    if (ms < LOW_TIME_MS) {
      const tenths = Math.floor(ms / 100);
      return `${Math.floor(tenths / 10)}.${tenths % 10}`;
    }
    const total = Math.floor(ms / 1000);
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const sec = String(total % 60).padStart(2, '0');
    return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
  }

  function setText(el, text) {
    if (el.textContent !== text) el.textContent = text;
  }

  function render() {
    const started = isStarted();
    for (const p of [0, 1]) {
      const ms = remainingOf(p);
      setText(timeEls[p], formatTime(ms));
      setText(movesEls[p], `Moves: ${s.moves[p]}`);
      let delayText = '';
      if (p === s.active && settings.mode === 'delay' && settings.inc > 0) {
        const left = settings.inc * 1000 - turnElapsedNow();
        if (left > 0) delayText = `Delay ${(left / 1000).toFixed(1)}`;
      }
      setText(delayEls[p], delayText);
      panels[p].classList.toggle('active', p === s.active);
      panels[p].classList.toggle('flagged', p === s.flagged);
      panels[p].classList.toggle('low', started && ms < LOW_TIME_MS && p !== s.flagged);
    }
    clockEl.classList.toggle('is-paused', s.paused);
    document.body.classList.toggle('clock-running', isRunning());
    pauseBtn.disabled = s.active === null;
    pauseBtn.classList.toggle('show-play', s.paused);
    pauseBtn.setAttribute('aria-label', s.paused ? 'Resume' : 'Pause');
    setText(formatEl, formatControl(settings.base, settings.inc, settings.mode));
  }

  // ---------- sound & screen ----------

  let audioCtx = null;
  function beep(freq, dur, vol, delay = 0) {
    if (!settings.sound) return;
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      const t = audioCtx.currentTime + delay;
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(vol, t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      osc.connect(gain).connect(audioCtx.destination);
      osc.start(t);
      osc.stop(t + dur + 0.02);
    } catch { /* audio unavailable */ }
  }

  let wakeLock = null;
  let wakeLockPending = false;
  async function updateWakeLock() {
    if (!('wakeLock' in navigator) || wakeLockPending) return;
    // Keep the screen on for the whole game, not only while running.
    const want = isStarted() && s.flagged === null && document.visibilityState === 'visible';
    wakeLockPending = true;
    try {
      if (want && !wakeLock) {
        wakeLock = await navigator.wakeLock.request('screen');
        wakeLock.addEventListener('release', () => { wakeLock = null; });
      } else if (!want && wakeLock) {
        const lock = wakeLock;
        wakeLock = null;
        await lock.release();
      }
    } catch {
      wakeLock = null;
    } finally {
      wakeLockPending = false;
    }
  }
  document.addEventListener('visibilitychange', () => {
    updateWakeLock();
    if (isRunning() && !rafId) rafId = requestAnimationFrame(tick);
  });

  // ---------- settings dialog ----------

  function fillForm(base, inc, mode, sound) {
    fMin.value = Math.floor(base / 60);
    fSec.value = base % 60;
    fInc.value = inc;
    fMode.value = mode;
    fSound.checked = sound;
    highlightPreset();
  }

  function highlightPreset() {
    const base = Number(fMin.value) * 60 + Number(fSec.value);
    for (const btn of presetsEl.children) {
      const on = Number(btn.dataset.base) === base && Number(btn.dataset.inc) === Number(fInc.value) &&
        (fMode.value === 'fischer' || Number(fInc.value) === 0);
      btn.classList.toggle('selected', on);
    }
  }

  for (const [min, inc] of PRESETS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'preset';
    btn.textContent = `${min} + ${inc}`;
    btn.dataset.base = String(min * 60);
    btn.dataset.inc = String(inc);
    btn.addEventListener('click', () => {
      fillForm(min * 60, inc, 'fischer', fSound.checked);
    });
    presetsEl.appendChild(btn);
  }
  [fMin, fSec, fInc, fMode].forEach((el) => el.addEventListener('input', highlightPreset));

  function openSettings() {
    pause();
    fillForm(settings.base, settings.inc, settings.mode, settings.sound);
    dialog.showModal();
  }

  form.addEventListener('submit', (e) => {
    if (e.submitter && e.submitter.value === 'apply') {
      const base = Number(fMin.value) * 60 + Number(fSec.value);
      if (!(base > 0)) {
        e.preventDefault();
        fMin.setCustomValidity('Set a starting time above zero');
        fMin.reportValidity();
        fMin.setCustomValidity('');
        return;
      }
      e.preventDefault();
      const apply = () => {
        settings = sanitize({ base, inc: fInc.value, mode: fMode.value, sound: fSound.checked });
        saveSettings();
        reset();
        dialog.close('apply');
      };
      if (isStarted() && s.flagged === null) {
        askConfirm('Apply the new time control and reset the current game?', 'Reset').then((ok) => { if (ok) apply(); });
      } else {
        apply();
      }
    }
  });

  // In-page confirmation (window.confirm is blocked in sandboxed frames).
  const confirmDialog = $('confirm-dialog');
  function askConfirm(message, okLabel = 'OK') {
    $('confirm-msg').textContent = message;
    $('confirm-ok').textContent = okLabel;
    confirmDialog.returnValue = '';
    confirmDialog.showModal();
    return new Promise((resolve) => {
      confirmDialog.addEventListener('close', () => resolve(confirmDialog.returnValue === 'ok'), { once: true });
    });
  }
  const anyDialogOpen = () => dialog.open || confirmDialog.open;

  // ---------- input ----------

  panels.forEach((panel, p) => {
    panel.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      press(p);
    });
    panel.addEventListener('contextmenu', (e) => e.preventDefault());
  });

  function onButton(btn, fn) {
    btn.addEventListener('click', () => { btn.blur(); fn(); });
  }
  onButton(pauseBtn, () => (s.paused ? resume() : pause()));
  onButton(resetBtn, confirmReset);
  onButton(settingsBtn, openSettings);

  function confirmReset() {
    if (isStarted() && s.flagged === null) {
      pause();
      askConfirm('Reset the clock?', 'Reset').then((ok) => { if (ok) reset(); });
      return;
    }
    reset();
  }

  const fsSupported = !!(document.documentElement.requestFullscreen && document.fullscreenEnabled);
  if (!fsSupported) fullscreenBtn.hidden = true;
  onButton(fullscreenBtn, () => {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => {});
  });

  const clockVisible = () => !$('view-clock').hidden;
  document.addEventListener('keydown', (e) => {
    if (!clockVisible() || anyDialogOpen() || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.target.closest('input, select, textarea, .controls button')) return;
    if (e.code === 'Space' || e.code === 'Enter') {
      e.preventDefault();
      if (s.flagged !== null) return;
      if (s.active === null) press(0); // as if the top player tapped: bottom player's clock starts
      else if (s.paused) resume();
      else press(s.active);
    } else if (e.key === 'p' || e.key === 'P') {
      if (s.paused) resume(); else pause();
    } else if (e.key === 'r' || e.key === 'R') {
      confirmReset();
    }
  });

  reset();

  window.ChessClock = { pause, isRunning };
})();
