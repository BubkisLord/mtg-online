// Token copies by hand, for cards the engine can't run in full: "create a token that's a copy of this
// creature", "… of equipped creature, except the token isn't legendary. That token gains haste.",
// "create a token that's a copy of another target attacking creature and that's tapped and attacking".
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { handActions } from '../server/cards/hand-actions.js';
import { scriptInfo } from '../server/cards/status.js';
import { characteristics } from '../server/game/layers.js';

const EXTRA = [
  ['Adephage Test', '{5}{G}{G}', 'Creature — Insect', 'Trample\nWhenever this creature deals combat damage to a player, create a token that\'s a copy of this creature. Then the moon sings.', '7/7'],
  ['Helm Test', '{4}', 'Legendary Artifact — Equipment', 'At the beginning of combat on your turn, create a token that\'s a copy of equipped creature, except the token isn\'t legendary. That token gains haste. Then the moon sings.\nEquip {5}'],
  ['Rider Test', '{4}{R}', 'Creature — Human Warrior', 'Whenever this creature attacks, create a token that\'s a copy of another target attacking creature and that\'s tapped and attacking. Exile the token at end of combat. Then the moon sings.', '3/3'],
  ['Hero Test', '{1}{W}', 'Legendary Creature — Human Knight', '', '2/2'],
];
const db = dbWith(EXTRA);
const T = table({ 'Adephage Test': 1, 'Helm Test': 1, 'Rider Test': 1, 'Hero Test': 2, Forest: 30 }, db);
const { playing, obj, put, throwsGame } = T;
const acts = (n) => handActions(db.named(n), scriptInfo(db.named(n)));
const copyOf = (n) => acts(n).find((x) => x.kind === 'copy');
const byHand = (g, pid, uid, name, extra = {}) => g.act(pid, { type: 'byHand', uid, i: acts(name).findIndex((x) => x.kind === 'copy'), kind: 'copy', ...extra });
const named = (g, name) => g.zones.battlefield.map((u) => obj(g, u)).filter((o) => g.cardName(o).replace(/ token$/, '') === name);

test('the button reads what to copy and how', () => {
  assert.deepEqual(copyOf('Adephage Test'), { kind: 'copy', on: 'self', what: '~', n: 1, attacking: false, notLegendary: false, haste: false, label: "Create a token that's a copy of ~" });
  assert.deepEqual(copyOf('Helm Test'), { kind: 'copy', on: 'attached', what: 'equipped creature', n: 1, attacking: false, notLegendary: true, haste: true, label: "Create a token that's a copy of equipped creature (not legendary, with haste)" });
  assert.deepEqual(copyOf('Rider Test'), { kind: 'copy', on: 'pick', filter: 'creature.other', what: 'another creature', n: 1, attacking: true, notLegendary: false, haste: false, label: "Create a token that's a copy of another creature (tapped and attacking)…" });
});

test('by hand: a copy of ~, and of the equipped creature without legendary and with haste', () => {
  const { g, a } = playing();
  const eater = put(g, a.id, 'Adephage Test');
  byHand(g, a.id, eater, 'Adephage Test');
  const eaters = named(g, 'Adephage Test');
  assert.equal(eaters.length, 2);
  assert.ok(eaters[1].token);
  assert.deepEqual([characteristics(g, eaters[1]).power, eaters[1].controller], [7, a.id]);

  const helm = put(g, a.id, 'Helm Test');
  throwsGame(() => byHand(g, a.id, helm, 'Helm Test'), /isn't attached/);
  const hero = put(g, a.id, 'Hero Test');
  obj(g, helm).attachedTo = hero;
  byHand(g, a.id, helm, 'Helm Test');
  const copy = named(g, 'Hero Test').find((o) => o.token);
  assert.ok(copy);
  assert.ok(!/Legendary/.test(characteristics(g, copy).type), 'not legendary');
  assert.ok(characteristics(g, copy).keywords.has('haste'));
});

test('by hand: a copy that is tapped and attacking the same player', () => {
  const { g, a, b } = playing();
  const rider = put(g, a.id, 'Rider Test');
  const hero = put(g, a.id, 'Hero Test');
  g.act(a.id, { type: 'nextStep', to: 'attackers' });
  g.act(a.id, { type: 'attack', uid: rider, target: b.id });
  g.act(a.id, { type: 'attack', uid: hero, target: b.id });
  throwsGame(() => byHand(g, a.id, rider, 'Rider Test', { targets: [rider] }), /another creature/);
  byHand(g, a.id, rider, 'Rider Test', { targets: [hero] });
  const copy = named(g, 'Hero Test').find((o) => o.token);
  assert.deepEqual([copy.tapped, copy.attacking], [true, b.id]);
});
