// Graveyard cards by hand, for the lines the click-a-card button can't read: "return target permanent
// card with mana value 3 or less from your graveyard to the battlefield" (Sun Titan), "return target
// Vampire or Wizard creature card", "up to two target cards … to your hand", "put target creature card
// from your graveyard on top of your library", "return all Zombie creature cards … tapped".
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { handActions } from '../server/cards/hand-actions.js';
import { scriptInfo } from '../server/cards/status.js';

const EXTRA = [
  ['Titan Test', '{4}{W}{W}', 'Creature — Giant', 'Vigilance\nWhenever this creature enters or attacks, you may return target permanent card with mana value 3 or less from your graveyard to the battlefield. Then the moon sings.', '6/6'],
  ['Necro Test', '{4}{B}', 'Creature — Vampire Wizard', 'When this creature enters, you may return target Vampire or Wizard creature card from your graveyard to the battlefield. Then the moon sings.', '2/2'],
  ['Seeds Test', '{4}{G}', 'Sorcery', 'Return up to two target cards from your graveyard to your hand. Then the moon sings.'],
  ['Mire Test', '', 'Land', 'This land enters tapped.\nWhen this land enters, you may put target creature card from your graveyard on top of your library. Then the moon sings.'],
  ['Apocalypse Test', '{2}{B}{B}{B}', 'Enchantment', 'When this enchantment enters, return all Zombie creature cards from your graveyard to the battlefield tapped, then destroy all Humans. Then the moon sings.'],
  ['Cheap Test', '{1}{W}', 'Creature — Vampire', '', '2/2'],
  ['Big Test', '{5}{W}', 'Creature — Wizard', '', '5/5'],
  ['Zombie Test', '{1}{B}', 'Creature — Zombie', '', '2/2'],
  ['Bolt Test', '{R}', 'Instant', 'Then the moon sings.'],
];
const db = dbWith(EXTRA);
const T = table({ 'Titan Test': 1, 'Necro Test': 1, 'Seeds Test': 1, 'Mire Test': 1, 'Apocalypse Test': 1, 'Cheap Test': 2, 'Big Test': 2, 'Zombie Test': 2, 'Bolt Test': 2, Plains: 20 }, db);
const { playing, obj, put, zone, choiceOf, toHand } = T;
const acts = (n) => handActions(db.named(n), scriptInfo(db.named(n)));
const gy = (n) => acts(n).find((x) => x.kind === 'graveyard');
const byHand = (g, pid, uid, name) => g.act(pid, { type: 'byHand', uid, i: acts(name).findIndex((x) => x.kind === 'graveyard'), kind: 'graveyard' });
const bury = (g, pid, ...names) => names.map((n) => { const u = toHand(g, pid, n); g.act(pid, { type: 'move', uid: u, to: 'graveyard' }); return zone(g, pid, 'graveyard').at(-1); });
const labels = (g, pid) => choiceOf(g, pid).options.map((o) => o.label).sort();

test('the button reads which cards and where they go', () => {
  assert.deepEqual(gy('Titan Test'), { kind: 'graveyard', cards: { any: ['artifact', 'creature', 'enchantment', 'land', 'planeswalker', 'battle'], all: [], non: [], mvLe: 3 }, n: 1, all: false, to: 'battlefield', tapped: false, whose: 'you', label: 'Return a permanent card with mana value 3 or less from your graveyard to the battlefield…' });
  assert.deepEqual(gy('Necro Test').cards, { any: ['Vampire', 'Wizard'], all: ['creature'], non: [] });
  assert.deepEqual([gy('Seeds Test').n, gy('Seeds Test').to, gy('Seeds Test').label], [2, 'hand', 'Return up to two cards from your graveyard to your hand…']);
  assert.deepEqual([gy('Mire Test').to, gy('Mire Test').label], ['top', 'Put a creature card from your graveyard on top of your library…']);
  assert.deepEqual([gy('Apocalypse Test').all, gy('Apocalypse Test').tapped, gy('Apocalypse Test').cards], [true, true, { any: ['Zombie'], all: ['creature'], non: [] }]);
});

test('by hand: only the cards that fit are offered, and the pick goes where the card says', () => {
  const { g, a } = playing();
  bury(g, a.id, 'Cheap Test', 'Big Test', 'Bolt Test', 'Zombie Test');
  const titan = put(g, a.id, 'Titan Test');
  byHand(g, a.id, titan, 'Titan Test');
  assert.deepEqual(labels(g, a.id), ['Cheap Test', 'Zombie Test'], 'permanents with mana value 3 or less');
  const cheap = choiceOf(g, a.id).options.find((o) => o.label === 'Cheap Test').value;
  g.act(a.id, { type: 'choose', id: choiceOf(g, a.id).id, values: [cheap] });
  assert.ok(g.zones.battlefield.some((u) => g.cardName(obj(g, u)) === 'Cheap Test'));

  const necro = put(g, a.id, 'Necro Test');
  byHand(g, a.id, necro, 'Necro Test');
  assert.deepEqual(labels(g, a.id), ['Big Test'], 'a Vampire or Wizard creature');
  g.act(a.id, { type: 'choose', id: choiceOf(g, a.id).id, values: [] });

  const mire = put(g, a.id, 'Mire Test');
  byHand(g, a.id, mire, 'Mire Test');
  const big = choiceOf(g, a.id).options.find((o) => o.label === 'Big Test').value;
  g.act(a.id, { type: 'choose', id: choiceOf(g, a.id).id, values: [big] });
  assert.equal(g.cardName(obj(g, zone(g, a.id, 'library')[0])), 'Big Test', 'on top of the library');
});

test('by hand: all Zombies at once, tapped', () => {
  const { g, a } = playing();
  bury(g, a.id, 'Zombie Test', 'Zombie Test', 'Cheap Test');
  assert.equal(gy('Apocalypse Test').label, 'Return all Zombie creature cards from your graveyard to the battlefield tapped');
  const apo = put(g, a.id, 'Apocalypse Test');
  byHand(g, a.id, apo, 'Apocalypse Test');
  const zs = g.zones.battlefield.map((u) => obj(g, u)).filter((o) => g.cardName(o) === 'Zombie Test');
  assert.equal(zs.length, 2);
  assert.ok(zs.every((o) => o.tapped));
  assert.equal(zone(g, a.id, 'graveyard').filter((u) => g.cardName(obj(g, u)) === 'Cheap Test').length, 1);
});
