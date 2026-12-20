// Triggered abilities, lane B round 5: "each opponent loses X life … You gain life equal to the life lost this
// way" (Gray Merchant of Asphodel by devotion, Malakir Bloodwitch by a count), added up over every opponent.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';

const EXTRA = [
  ['Merchant Test', '{3}{B}{B}', 'Creature — Zombie', 'When this creature enters, each opponent loses X life, where X is your devotion to black. You gain life equal to the life lost this way.', '2/4'],
  ['Bloodwitch Test', '{3}{B}{B}', 'Creature — Vampire Shaman', 'Flying\nWhen this creature enters, each opponent loses life equal to the number of Vampires you control. You gain life equal to the life lost this way.', '4/2', ['Flying']],
  ['Vamp Test', '{1}{B}', 'Creature — Vampire', '', '2/2'],
];
const db = dbWith(EXTRA);
const T = table(Object.fromEntries([...EXTRA.map((c) => [c[0], 2]), ['Swamp', 20], ['Grizzly Bears', 4]]), db);
const { playing, put, toHand, resolveAll, life } = T;
const resolve = (g) => { for (let i = 0; i < 30 && g.zones.stack.length && !g.choices.length; i++) resolveAll(g); };
const enter = (g, pid, name) => { g.act(pid, { type: 'move', uid: toHand(g, pid, name), to: 'battlefield', free: true }); resolve(g); };

test('the drafts: fully scripted', () => {
  for (const [name] of EXTRA.slice(0, 2)) assert.equal(scriptStatus(db.named(name)), 'full', name);
});

test('Gray Merchant: each opponent loses your devotion to black, and you gain all of it', () => {
  const { g, a, b, c } = playing(3);
  put(g, a.id, 'Vamp Test'); // {1}{B}: one more devotion
  const [la, lb, lc] = [life(g, a), life(g, b), life(g, c)];
  enter(g, a.id, 'Merchant Test');
  assert.equal(life(g, b), lb - 3);
  assert.equal(life(g, c), lc - 3);
  assert.equal(life(g, a), la + 6);
});

test('Malakir Bloodwitch: the number of Vampires you control, itself included', () => {
  const { g, a, b } = playing(2);
  put(g, a.id, 'Vamp Test');
  const [la, lb] = [life(g, a), life(g, b)];
  enter(g, a.id, 'Bloodwitch Test');
  assert.equal(life(g, b), lb - 2);
  assert.equal(life(g, a), la + 2);
});

test('Elvish Harbinger: an Elf searched out goes on top of the library', async () => {
  const { draftScript } = await import('../server/cards/drafter.js');
  const s = draftScript({ name: 'Harbinger Test', layout: 'normal', type: 'Creature — Elf Druid', cost: '{2}{G}', text: 'When this creature enters, you may search your library for an Elf card, reveal it, then shuffle and put that card on top.\n{T}: Add one mana of any color.' });
  assert.equal(s.status, 'full');
  assert.deepEqual(s.triggers[0].do, [{ search: { type: 'Elf', to: 'top' } }]);
});
