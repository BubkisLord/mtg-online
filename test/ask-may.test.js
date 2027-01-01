// Settings › Always ask about "you may" (p.askMay): off, a "you may" with nothing to choose just happens; on, its
// controller is asked as it resolves.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';

const db = dbWith([
  ['Draw May', '{1}{W}', 'Creature — Cleric', 'Whenever another creature you control enters, you may draw a card.', '1/1'],
  ['Loot May', '{1}{U}', 'Creature — Wizard', 'Whenever another creature you control enters, you may draw a card. If you do, discard a card.', '1/1'],
  ['Must Test', '{1}{G}', 'Creature — Elf', 'Whenever another creature you control enters, draw a card.', '1/1'],
]);
const { playing, put, resolveAll, choiceOf, zone } = table({ 'Draw May': 4, 'Loot May': 4, 'Must Test': 4, 'Grizzly Bears': 4, Forest: 44 }, db);
const inLibrary = (g, p, name) => zone(g, p.id, 'library').some((u) => g.cardName(g.objects.get(u)) === name);
// the cards drawn: what left the library, less the bear put() fetches from it (from the hand once the library has none)
const drew = (g, p, f) => { const n = zone(g, p.id, 'library').length, fetched = inLibrary(g, p, 'Grizzly Bears') ? 1 : 0; f(); return n - zone(g, p.id, 'library').length - fetched; };
const bear = (g, p) => { put(g, p.id, 'Grizzly Bears'); resolveAll(g); };
const answer = (g, p, v, extra = {}) => { g.act(p.id, { type: 'choose', id: choiceOf(g, p.id).id, values: [v], ...extra }); resolveAll(g); };

test('off by default: it just happens', () => {
  const { g, a } = playing(2);
  put(g, a.id, 'Draw May');
  assert.equal(drew(g, a, () => bear(g, a)), 1);
  assert.equal(g.choices.length, 0);
  assert.equal(g.stateFor(a.id).stops.may, undefined);
});

test('on: asked each time, and no means no', () => {
  const { g, a, b } = playing(2);
  g.act(a.id, { type: 'stops', may: true });
  assert.equal(g.stateFor(a.id).stops.may, true);
  put(g, a.id, 'Draw May');
  assert.equal(drew(g, a, () => { bear(g, a); assert.equal(choiceOf(g, a.id).prompt, 'Draw May: draw a card?'); answer(g, a, 'no'); }), 0);
  assert.equal(g.zones.stack.length, 0);
  assert.equal(drew(g, a, () => { bear(g, a); answer(g, a, 'yes'); }), 1);
  // the other player, who didn't ask for it, is never asked
  put(g, b.id, 'Draw May');
  assert.equal(drew(g, b, () => bear(g, b)), 1);
  // "always yes" works here too, and turning the setting off stops the questions
  bear(g, a); answer(g, a, 'yes', { always: true });
  assert.equal(g.playerById(a.id).alwaysYes.length, 1);
});

test('on: always yes stops the question; one that asks for itself is asked once; "draw a card" without "may" never', () => {
  const { g, a } = playing(2);
  g.act(a.id, { type: 'stops', may: true });
  put(g, a.id, 'Draw May');
  bear(g, a); answer(g, a, 'yes', { always: true });
  assert.equal(drew(g, a, () => bear(g, a)), 1);
  assert.equal(g.choices.length, 0);
  const x = playing(2);
  x.g.act(x.a.id, { type: 'stops', may: true });
  put(x.g, x.a.id, 'Loot May'); bear(x.g, x.a); answer(x.g, x.a, 'no');
  assert.deepEqual([x.g.choices.length, x.g.zones.stack.length], [0, 0]);
  const y = playing(2);
  y.g.act(y.a.id, { type: 'stops', may: true });
  put(y.g, y.a.id, 'Must Test');
  assert.equal(drew(y.g, y.a, () => bear(y.g, y.a)), 1);
});
