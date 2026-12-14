// SPDX-License-Identifier: GPL-3.0-or-later
// Two-player chess clock: Fischer increment, simple delay, Bronstein delay,
// byo-yomi and hourglass. The timing rules live in timecontrol.js.
(function () {
  'use strict';

  const TC = window.TimeControl;
  const PRESETS = [
    ...[[1, 0], [2, 1], [3, 0], [3, 2], [5, 0], [5, 3], [10, 0], [10, 5], [15, 10], [30, 0], [30, 20], [90, 30]]
      .map(([min, inc]) => ({ label: `${min} + ${inc}`, base: min * 60, inc, periods: 5, mode: 'fischer' })),
    { label: 'Byo 10 + 5×30s', title: 'Byo-yomi: 10 min, then 5 periods of 30 s', base: 600, inc: 30, periods: 5, mode: 'byoyomi', wide: true },
    { label: 'Byo 30 + 3×60s', title: 'Byo-yomi: 30 min, then 3 periods of 60 s', base: 1800, inc: 60, periods: 3, mode: 'byoyomi', wide: true },
    { label: 'Hourglass 1 min', base: 60, inc: 0, periods: 5, mode: 'hourglass', wide: true },
    { label: 'Hourglass 3 min', base: 180, inc: 0, periods: 5, mode: 'hourglass', wide: true },
    { label: 'Classical 90/40, then 30, + 30s', base: 5400, inc: 30, periods: 5, mode: 'fischer', stages: [{ at: 40, add: 1800 }], full: true },
  ];
  const STAGE_MODES = ['fischer', 'delay', 'bronstein']; // modes that can have extra time controls
  const MAX_STAGES = 5;
  const STORAGE_KEY = 'chess-utils.clock.v1';
  const DEFAULTS = { base: 300, base2: 300, handicap: false, inc: 3, periods: 5, mode: 'fischer', stages: [], sound: true };
  const LOW_TIME_MS = 10000;
  const INC_LABELS = {
    fischer: 'Increment (s)', delay: 'Delay (s)', bronstein: 'Delay (s)', byoyomi: 'Period length (s)', hourglass: '',
  };

  const MODE_HELP = {
    fischer: 'The increment is added to your clock after each move.',
    delay: 'Each turn, your clock waits for the delay before it starts counting down.',
    bronstein: 'After each move you get back the time you used, up to the delay.',
    byoyomi: 'After the main time, each move must be made within one period. A period that runs out is used up; when none are left, you lose on time.',
    hourglass: 'The time you use is added to your opponent\'s clock.',
  };

  const $ = (id) => document.getElementById(id);
  const clockEl = $('clock');
  const panels = [$('player-0'), $('player-1')];
  const timeEls = [$('time-0'), $('time-1')];
  const movesEls = [$('moves-0'), $('moves-1')];
  const infoEls = [$('info-0'), $('info-1')];
  const pauseBtn = $('btn-pause');
  const resetBtn = $('btn-reset');
  const settingsBtn = $('btn-settings');
  const fullscreenBtn = $('btn-fullscreen');
  const formatEl = $('clock-format');
  const dialog = $('settings-dialog');
  const form = $('settings-form');
  const fMin = $('set-min');
  const fSec = $('set-sec');
  const fMin2 = $('set-min2');
  const fSec2 = $('set-sec2');
  const fHandicap = $('set-handicap');
  const fInc = $('set-inc');
  const fIncLabel = $('set-inc-label');
  const fPeriods = $('set-periods');
  const fMode = $('set-mode');
  const fSound = $('set-sound');
  const presetsEl = $('presets');
  const modeHelpEl = $('mode-help');
  const stageList = $('stage-list');
  const stageAddBtn = $('stage-add');

  let settings = loadSettings();

  // Game state. Players: 0 = top, 1 = bottom.
  const s = {
    st: null, // TimeControl state at the start of the turn: main time, byo-yomi periods, moves
    active: null, // whose clock is running (null before the first tap)
    paused: false,
    flagged: null, // player who ran out of time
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
    const mode = TC.MODES.includes(o.mode) ? o.mode : DEFAULTS.mode;
    let inc = int(o.inc, 0, 600, DEFAULTS.inc);
    if (mode === 'byoyomi' && inc === 0) inc = 30;
    const baseOf = (v) => {
      const b = int(v, 0, 36000, DEFAULTS.base);
      return b === 0 && mode !== 'byoyomi' ? 1 : b;
    };
    const base = baseOf(o.base);
    const handicap = o.handicap === true;
    return {
      base,
      base2: handicap ? baseOf(o.base2) : base,
      handicap,
      inc,
      periods: int(o.periods, 1, 99, DEFAULTS.periods),
      mode,
      stages: sanitizeStages(o.stages, int),
      sound: o.sound !== false,
    };
  }

  /** Stages sorted by move, each after the previous one, at most MAX_STAGES. */
  function sanitizeStages(list, int) {
    if (!Array.isArray(list)) return [];
    const out = [];
    for (const sg of list) {
      const at = int(sg && sg.at, 0, 999, 0);
      const add = int(sg && sg.add, 0, 36000, 0);
      if (at >= 1 && add >= 1 && (!out.length || at > out[out.length - 1].at)) out.push({ at, add });
    }
    return out.slice(0, MAX_STAGES);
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

  /** Settings in the ms units TimeControl uses. */
  const toTimeControl = (o) => ({
    mode: o.mode,
    base: [o.base * 1000, o.base2 * 1000],
    inc: o.inc * 1000,
    periods: o.periods,
    stages: STAGE_MODES.includes(o.mode) ? o.stages.map((sg) => ({ at: sg.at, add: sg.add * 1000 })) : [],
  });
  let tc = toTimeControl(settings); // recomputed whenever settings change

  const formatMinutes = (sec) => (sec % 60 === 0 ? String(sec / 60) : `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`);

  /** Short description for the control bar, e.g. "5 + 3" or "90/40, 30 + 30" (FIDE style). */
  function formatControl({ base, base2, handicap, inc, periods, mode, stages }) {
    let b = handicap && base2 !== base ? `${formatMinutes(base)} vs ${formatMinutes(base2)}` : formatMinutes(base);
    switch (mode) {
      case 'byoyomi': return `${b} + ${periods}×${inc}s`;
      case 'hourglass': return `${b} hourglass`;
      default: {
        if (stages.length) {
          const parts = [`${b}/${stages[0].at}`];
          stages.forEach((sg, i) => {
            const next = stages[i + 1];
            parts.push(next ? `${formatMinutes(sg.add)}/${next.at - sg.at}` : formatMinutes(sg.add));
          });
          b = parts.join(', ');
        }
        return inc === 0 ? `${b} + 0` : `${b} ${{ fischer: '+', delay: 'd', bronstein: 'b' }[mode]} ${inc}`;
      }
    }
  }

  // ---------- timing ----------

  const now = () => performance.now();
  const isStarted = () => s.active !== null || s.flagged !== null;
  const isRunning = () => s.active !== null && !s.paused && s.flagged === null;

  function turnElapsedNow() {
    return s.turnElapsed + (isRunning() ? now() - s.segStart : 0);
  }

  const viewOf = (p) => TC.view(tc, s.st, p, s.active, turnElapsedNow());

  function startTurn(p) {
    s.active = p;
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
    if (viewOf(p).out) { flag(p); return; }
    s.st = TC.commit(tc, s.st, p, turnElapsedNow(), true);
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
    s.st = TC.commit(tc, s.st, p, turnElapsedNow(), false);
    s.flagged = p;
    s.active = null;
    beep(880, 0.25, 0.3, 0);
    beep(880, 0.25, 0.3, 0.35);
    beep(880, 0.6, 0.3, 0.7);
    if (navigator.vibrate) navigator.vibrate([200, 100, 200, 100, 400]);
    afterStateChange();
  }

  function reset() {
    s.st = TC.initial(tc);
    s.active = null;
    s.paused = false;
    s.flagged = null;
    afterStateChange();
  }

  function tick() {
    rafId = 0;
    if (!isRunning()) return;
    if (viewOf(s.active).out) { flag(s.active); return; }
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

  function infoText(p, v) {
    if (p === s.flagged) return '';
    if (settings.mode === 'byoyomi') {
      return v.byo ? `Byo-yomi · ${v.periods} left` : `then ${v.periods}×${settings.inc}s`;
    }
    const parts = [];
    if (settings.mode === 'delay' && p === s.active && settings.inc > 0) {
      const left = settings.inc * 1000 - turnElapsedNow();
      if (left > 0) parts.push(`Delay ${(left / 1000).toFixed(1)}`);
    }
    const next = TC.nextStage(tc, s.st.moves[p]);
    if (next) {
      const n = next.at - s.st.moves[p];
      parts.push(`${n} ${n === 1 ? 'move' : 'moves'} to +${formatMinutes(next.add / 1000)} min`);
    }
    return parts.join(' · ');
  }

  function render() {
    const started = isStarted();
    for (const p of [0, 1]) {
      const v = viewOf(p);
      setText(timeEls[p], formatTime(v.ms));
      setText(movesEls[p], `Moves: ${s.st.moves[p]}`);
      setText(infoEls[p], infoText(p, v));
      panels[p].classList.toggle('active', p === s.active);
      panels[p].classList.toggle('flagged', p === s.flagged);
      panels[p].classList.toggle('byo', v.byo && p !== s.flagged);
      panels[p].classList.toggle('low', started && v.ms < LOW_TIME_MS && p !== s.flagged);
    }
    clockEl.classList.toggle('is-paused', s.paused);
    document.body.classList.toggle('clock-running', isRunning());
    pauseBtn.disabled = s.active === null;
    pauseBtn.classList.toggle('show-play', s.paused);
    pauseBtn.setAttribute('aria-label', s.paused ? 'Resume' : 'Pause');
    setText(formatEl, formatControl(settings));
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

  // Keep the screen on for the whole game (running or paused) while the page is visible.
  let wakeLock = null;
  let wakeLockBusy = false;
  const wantWakeLock = () => isStarted() && s.flagged === null && document.visibilityState === 'visible';
  async function updateWakeLock() {
    if (!('wakeLock' in navigator) || wakeLockBusy) return;
    wakeLockBusy = true;
    try {
      // Loop so that a change made while a request was in flight is not lost.
      while (wantWakeLock() !== (wakeLock !== null)) {
        if (wakeLock === null) {
          const lock = await navigator.wakeLock.request('screen');
          lock.addEventListener('release', () => { if (wakeLock === lock) wakeLock = null; });
          wakeLock = lock;
        } else {
          const lock = wakeLock;
          wakeLock = null;
          await lock.release();
        }
      }
    } catch {
      wakeLock = null; // refused (e.g. battery saver or a sandboxed frame)
    } finally {
      wakeLockBusy = false;
    }
  }
  document.addEventListener('visibilitychange', () => {
    updateWakeLock();
    if (isRunning() && !rafId) rafId = requestAnimationFrame(tick);
  });

  // ---------- settings dialog ----------

  function readForm() {
    return {
      base: Number(fMin.value) * 60 + Number(fSec.value),
      base2: Number(fMin2.value) * 60 + Number(fSec2.value),
      handicap: fHandicap.checked,
      inc: Number(fInc.value),
      periods: Number(fPeriods.value),
      stages: [...stageList.children].map((row) => ({
        at: Number(row.querySelector('.stage-at').value),
        add: Number(row.querySelector('.stage-add').value) * 60,
      })),
      mode: fMode.value,
      sound: fSound.checked,
    };
  }

  function fillForm(o) {
    const base2 = o.handicap ? o.base2 : o.base;
    fMin.value = Math.floor(o.base / 60);
    fSec.value = o.base % 60;
    fMin2.value = Math.floor(base2 / 60);
    fSec2.value = base2 % 60;
    fHandicap.checked = o.handicap === true;
    fInc.value = o.inc;
    fPeriods.value = o.periods;
    stageList.replaceChildren();
    stageAddBtn.hidden = false;
    (o.stages || []).forEach((sg) => addStageRow(sg.at, sg.add / 60));
    fMode.value = o.mode;
    fSound.checked = o.sound;
    onFormChange();
  }

  function onFormChange() {
    const f = readForm();
    form.dataset.mode = f.mode;
    form.dataset.handicap = f.handicap ? '1' : '0';
    fIncLabel.textContent = INC_LABELS[f.mode];
    modeHelpEl.textContent = MODE_HELP[f.mode];
    for (const btn of presetsEl.children) {
      const pr = PRESETS[Number(btn.dataset.i)];
      const on = !f.handicap && pr.mode === f.mode && pr.base === f.base &&
        (f.mode === 'hourglass' || pr.inc === f.inc) &&
        (f.mode !== 'byoyomi' || pr.periods === f.periods) &&
        (!STAGE_MODES.includes(f.mode) || JSON.stringify(pr.stages || []) === JSON.stringify(f.stages));
      btn.classList.toggle('selected', on);
    }
  }

  // Up/down arrows for number fields (mobile browsers show none). Hold to repeat.
  function addStepper(input) {
    const name = (input.labels[0] ? input.labels[0].textContent : '').trim().toLowerCase();
    const wrap = document.createElement('span');
    wrap.className = 'stepper';
    input.replaceWith(wrap);
    wrap.append(input);
    const step = (dir) => {
      try {
        if (dir > 0) input.stepUp(); else input.stepDown();
      } catch { return; } // value outside min/max or not a number
      input.dispatchEvent(new Event('input', { bubbles: true }));
    };
    for (const [dir, verb, path] of [[1, 'Increase', 'M6 15l6-6 6 6'], [-1, 'Decrease', 'M6 9l6 6 6-6']]) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.tabIndex = -1; // the field itself takes arrow keys
      btn.className = dir > 0 ? 'step up' : 'step down';
      btn.setAttribute('aria-label', `${verb} ${name}`);
      btn.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>`;
      let timer = 0;
      const stop = () => { clearTimeout(timer); timer = 0; };
      btn.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return;
        e.preventDefault(); // keep the on-screen keyboard closed
        stop();
        step(dir);
        const repeat = (delay) => { timer = setTimeout(() => { step(dir); repeat(70); }, delay); };
        repeat(400);
      });
      for (const type of ['pointerup', 'pointerleave', 'pointercancel']) btn.addEventListener(type, stop);
      btn.addEventListener('click', (e) => { if (e.detail === 0) step(dir); }); // assistive-tech activation
      wrap.append(btn);
    }
  }
  [fMin, fSec, fMin2, fSec2, fInc, fPeriods].forEach(addStepper);

  function addStageRow(at, addMin) {
    const row = document.createElement('div');
    row.className = 'stage-row';
    row.innerHTML = `
      <label>After move <input type="number" class="stage-at" min="1" max="999" step="1" inputmode="numeric"></label>
      <label>Add minutes <input type="number" class="stage-add" min="1" max="600" step="1" inputmode="numeric"></label>
      <button type="button" class="btn square stage-del" aria-label="Remove this time control">×</button>`;
    row.querySelector('.stage-at').value = at;
    row.querySelector('.stage-add').value = addMin;
    row.querySelectorAll('input').forEach(addStepper);
    row.querySelectorAll('input').forEach((el) => el.addEventListener('input', onFormChange));
    row.querySelector('.stage-del').addEventListener('click', () => {
      row.remove();
      stageAddBtn.hidden = false;
      onFormChange();
    });
    stageList.appendChild(row);
    stageAddBtn.hidden = stageList.children.length >= MAX_STAGES;
  }

  stageAddBtn.addEventListener('click', () => {
    const last = stageList.lastElementChild;
    const at = last ? Number(last.querySelector('.stage-at').value) + 20 : 40;
    addStageRow(at, last ? 15 : 30);
    onFormChange();
  });

  PRESETS.forEach((pr, i) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = pr.full ? 'preset full' : pr.wide ? 'preset wide' : 'preset';
    btn.textContent = pr.label;
    if (pr.title) { btn.title = pr.title; btn.setAttribute('aria-label', pr.title); }
    btn.dataset.i = String(i);
    btn.addEventListener('click', () => fillForm({ ...pr, sound: fSound.checked }));
    presetsEl.appendChild(btn);
  });
  [fMin, fSec, fMin2, fSec2, fHandicap, fInc, fPeriods, fMode].forEach((el) => el.addEventListener('input', onFormChange));
  // Turning handicap on starts the bottom player from the top player's time.
  fHandicap.addEventListener('change', () => {
    if (fHandicap.checked) {
      fMin2.value = fMin.value;
      fSec2.value = fSec.value;
    }
    onFormChange();
  });

  function openSettings() {
    pause();
    fillForm(settings);
    dialog.showModal();
  }

  // The form is novalidate (hidden fields must not block it), so the checks are here.
  function invalid(field, message) {
    field.setCustomValidity(message);
    field.reportValidity();
    field.addEventListener('input', () => field.setCustomValidity(''), { once: true });
  }

  form.addEventListener('submit', (e) => {
    if (!e.submitter || e.submitter.value !== 'apply') return;
    e.preventDefault();
    const f = readForm();
    if (!(f.base >= 0) || !(f.base2 >= 0)) return invalid(fMin, 'Enter the time in whole minutes and seconds');
    if (f.mode !== 'hourglass' && !(f.inc >= 0)) return invalid(fInc, 'Enter zero or more seconds');
    if (f.mode === 'byoyomi') {
      if (!(f.inc > 0)) return invalid(fInc, 'Set a period length above zero');
      if (!(f.periods >= 1)) return invalid(fPeriods, 'Set at least one period');
    } else if (!(f.base > 0)) {
      return invalid(fMin, 'Set a starting time above zero');
    } else if (f.handicap && !(f.base2 > 0)) {
      return invalid(fMin2, 'Set a starting time above zero');
    }
    if (STAGE_MODES.includes(f.mode)) {
      const rows = [...stageList.children];
      for (let i = 0; i < f.stages.length; i++) {
        const { at, add } = f.stages[i];
        const atField = rows[i].querySelector('.stage-at');
        if (!(Number.isInteger(at) && at >= 1)) return invalid(atField, 'Enter a move number of 1 or more');
        if (i > 0 && !(at > f.stages[i - 1].at)) return invalid(atField, 'Each time control must come after the previous one');
        if (!(add > 0)) return invalid(rows[i].querySelector('.stage-add'), 'Add at least 1 minute');
      }
    }
    const apply = () => {
      settings = sanitize(f);
      tc = toTimeControl(settings);
      saveSettings();
      reset();
      dialog.close('apply');
    };
    if (isStarted() && s.flagged === null) {
      askConfirm('Apply the new time control and reset the current game?', 'Reset').then((ok) => { if (ok) apply(); });
    } else {
      apply();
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

  // Full screen: the real thing where the browser allows it, and a "focus" layout
  // (no tab bar) either way, so the button also works where full screen is
  // blocked, e.g. in an embedded frame.
  const root = document.documentElement;
  const fsSupported = !!(root.requestFullscreen && document.fullscreenEnabled);
  let realFs = false; // focus mode was entered with real full screen
  function setFocus(on) {
    root.classList.toggle('clock-focus', on);
    fullscreenBtn.setAttribute('aria-label', on ? 'Exit full screen' : 'Full screen');
    fullscreenBtn.title = on ? 'Exit full screen' : 'Full screen';
  }
  onButton(fullscreenBtn, () => {
    if (root.classList.contains('clock-focus')) {
      setFocus(false);
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
      return;
    }
    setFocus(true);
    if (fsSupported) {
      root.requestFullscreen({ navigationUI: 'hide' }).then(() => { realFs = true; }, () => {});
    }
  });
  document.addEventListener('fullscreenchange', () => {
    // Leaving full screen with the back gesture or Esc also leaves focus mode.
    if (!document.fullscreenElement && realFs) { realFs = false; setFocus(false); }
  });
  window.addEventListener('hashchange', () => setFocus(false));

  const clockVisible = () => !$('view-clock').hidden;
  document.addEventListener('keydown', (e) => {
    if (!clockVisible() || anyDialogOpen() || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Escape' && root.classList.contains('clock-focus')) { setFocus(false); return; }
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
