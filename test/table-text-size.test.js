// Table text stays readable on small screens: every font size on the table has a px floor and
// follows the text unit (--ut), and the Text size setting is read as a clamped factor.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { readSettings } from '../public/table/util.js';

test('every table font size follows the text unit with a px floor', () => {
  const css = fs.readFileSync(new URL('../public/table.css', import.meta.url), 'utf8');
  const fonts = css.match(/font(?:-size)?:[^;}]*/g) || [];
  const scaled = fonts.filter((f) => /var\(--u\)/.test(f.split('/')[0]));
  assert.deepEqual(scaled, [], 'font sizes in --u shrink with the layout; use max(Npx, calc(var(--ut) * N))');
  for (const f of fonts.filter((x) => x.includes('--ut'))) assert.match(f, /max\(.*\b\d+(?:\.\d+)?px/, f);
});

test('Text size setting: a percentage read as a factor between 0.9 and 1.5', () => {
  assert.equal(readSettings({}).textScale, 1);
  assert.equal(readSettings({ textScale: 120 }).textScale, 1.2);
  assert.equal(readSettings({ textScale: 400 }).textScale, 1.5);
  assert.equal(readSettings({ textScale: 50 }).textScale, 0.9);
});
