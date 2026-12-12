// The built lists in decks/library parse cleanly; the Commander ones are 100 cards, singleton
// (basics aside), with one commander. Card names and colour identity are checked against the real
// card index by `npm run baselines`, which imports them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseDeckText } from '../server/decks/text.js';

const DIR = 'decks/library';
const BASICS = new Set(['Plains', 'Island', 'Swamp', 'Mountain', 'Forest', 'Wastes']);
const lists = fs.readdirSync(DIR).filter((f) => f.endsWith('.txt')).sort();

for (const f of lists) {
  test(`library deck ${f} is well formed`, () => {
    const d = parseDeckText(fs.readFileSync(`${DIR}/${f}`, 'utf8'));
    assert.deepEqual(d.errors, []);
    assert.ok(d.name, 'has a name in its About section');
    const total = d.main.reduce((s, e) => s + e.qty, 0);
    if (!d.commander.length) { assert.ok(total >= 60, `${total} cards`); return; }
    assert.equal(d.commander.length, 1, 'one commander');
    assert.equal(d.commander[0].qty, 1);
    assert.equal(total + 1, 100, 'exactly 100 cards with the commander');
    const seen = new Set([d.commander[0].name]);
    for (const e of d.main) {
      if (BASICS.has(e.name)) continue;
      assert.equal(e.qty, 1, `${e.name}: singleton`);
      assert.ok(!seen.has(e.name), `${e.name}: listed twice`);
      seen.add(e.name);
    }
  });
}
