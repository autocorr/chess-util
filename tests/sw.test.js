// SPDX-License-Identifier: GPL-3.0-or-later
// The service worker must precache every file of the site, or that file
// will be missing when the app is used offline.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const SITE = path.join(__dirname, '..', 'site');

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const full = path.join(dir, d.name);
    return d.isDirectory() ? walk(full) : [path.relative(SITE, full).split(path.sep).join('/')];
  });
}

test('sw.js precaches every site file', () => {
  const src = fs.readFileSync(path.join(SITE, 'sw.js'), 'utf8');
  const list = src.match(/const FILES = \[([\s\S]*?)\];/)[1];
  const cached = [...list.matchAll(/'([^']+)'/g)].map((m) => m[1]).filter((f) => f !== './');
  const files = walk(SITE).filter((f) => f !== 'sw.js');
  assert.deepEqual([...cached].sort(), [...files].sort());
});
