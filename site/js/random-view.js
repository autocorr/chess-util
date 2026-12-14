// SPDX-License-Identifier: GPL-3.0-or-later
// The Random tab: integers in a range, coin flips and dice.
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const STORAGE_KEY = 'chess-utils.random.v1';
  const HISTORY_MAX = 20;
  const QUICK = [
    { label: 'Coin flip', coin: true },
    { label: 'd6', min: 1, max: 6 },
    { label: 'd20', min: 1, max: 20 },
    { label: '1–100', min: 1, max: 100 },
  ];

  const resultEl = $('rng-result');
  const subEl = $('rng-sub');
  const errorEl = $('rng-error');
  const historyEl = $('rng-history');
  const fMin = $('rng-min');
  const fMax = $('rng-max');
  const fCount = $('rng-count');
  const fUnique = $('rng-unique');
  const history = [];

  function load() {
    let o = {};
    try { o = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}'); } catch { /* unavailable */ }
    fMin.value = Number.isInteger(o.min) ? o.min : 1;
    fMax.value = Number.isInteger(o.max) ? o.max : 100;
    fCount.value = Number.isInteger(o.count) ? o.count : 1;
    fUnique.checked = o.unique === true;
  }

  function save(o) {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(o)); } catch { /* unavailable */ }
  }

  function show(text, sub, many = false) {
    resultEl.textContent = text;
    resultEl.classList.toggle('many', many);
    subEl.textContent = sub;
    errorEl.textContent = '';
    // Restart the pop animation so repeated results are visibly new.
    resultEl.classList.remove('pop');
    void resultEl.offsetWidth;
    resultEl.classList.add('pop');
    history.unshift(`${sub}: ${text}`);
    history.length = Math.min(history.length, HISTORY_MAX);
    historyEl.replaceChildren(...history.map((h) => {
      const li = document.createElement('li');
      li.textContent = h;
      return li;
    }));
    $('rng-history-wrap').hidden = history.length === 0;
  }

  function generate() {
    const min = Number(fMin.value);
    const max = Number(fMax.value);
    const count = Number(fCount.value);
    const unique = fUnique.checked;
    if (!Number.isInteger(min) || !Number.isInteger(max) || fMin.value === '' || fMax.value === '') {
      errorEl.textContent = 'Enter whole numbers for From and To.';
      return;
    }
    if (min > max) { errorEl.textContent = 'From must not be larger than To.'; return; }
    if (Math.abs(min) > RandomGen.LIMIT || Math.abs(max) > RandomGen.LIMIT) {
      errorEl.textContent = 'Use numbers between −1,000,000,000 and 1,000,000,000.';
      return;
    }
    if (!Number.isInteger(count) || count < 1 || count > 100) {
      errorEl.textContent = 'How many must be between 1 and 100.';
      return;
    }
    let values;
    try {
      values = RandomGen.randomInts(min, max, count, unique);
    } catch (err) {
      errorEl.textContent = `There are only ${max - min + 1} different numbers from ${min} to ${max}.`;
      return;
    }
    save({ min, max, count, unique });
    const range = `${min} to ${max}`;
    show(values.join(', '), count > 1 ? `${count} from ${range}${unique ? ', no repeats' : ''}` : range, count > 1);
  }

  QUICK.forEach((q) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn';
    btn.textContent = q.label;
    btn.addEventListener('click', () => {
      if (q.coin) {
        show(RandomGen.randomInt(0, 1) ? 'Heads' : 'Tails', 'Coin flip');
        return;
      }
      fMin.value = q.min;
      fMax.value = q.max;
      fCount.value = 1;
      generate();
    });
    $('rng-quick').appendChild(btn);
  });

  $('rng-go').addEventListener('click', generate);
  $('rng-form').addEventListener('submit', (e) => { e.preventDefault(); generate(); });
  $('rng-clear').addEventListener('click', () => {
    history.length = 0;
    historyEl.replaceChildren();
    $('rng-history-wrap').hidden = true;
  });

  load();
})();
