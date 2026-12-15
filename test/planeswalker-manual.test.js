// A planeswalker's unscripted loyalty abilities can still be activated: the loyalty cost is paid
// (once a turn, at sorcery speed) and the effect is left to the player.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { abilitiesFor } from '../server/game/triggers.js';

const EXTRA = [['Walker Test', '{2}{R}', 'Legendary Planeswalker — Test', '+1: Something odd happens.\n−3: Something bigger happens.\n−X: X things happen.', '4']];
const db = dbWith(EXTRA);
const T = table({ 'Walker Test': 3, Mountain: 20 }, db);
const { playing, put, obj, resolveAll } = T;

test('unscripted loyalty abilities are offered and pay their cost', () => {
  const { g } = playing(); const me = g.turn.active;
  const u = put(g, me, 'Walker Test');
  const abs = abilitiesFor(g, me)[u];
  assert.deepEqual(abs.map((a) => a.loyalty), [1, -3, '−X']);
  assert.ok(abs.every((a) => a.manual && a.ok));
  g.act(me, { type: 'activate', uid: u, index: 1 });
  assert.equal(obj(g, u).counters.loyalty, 1);
  assert.equal(g.zones.stack.length, 1);
  assert.ok(abilitiesFor(g, me)[u].every((a) => !a.ok)); // one loyalty ability a turn
  resolveAll(g);
  assert.equal(g.zones.stack.length, 0);
  assert.equal(obj(g, u).zone, 'battlefield');
});

test('−X removes the X chosen', () => {
  const { g } = playing(); const me = g.turn.active;
  const u = put(g, me, 'Walker Test');
  g.act(me, { type: 'activate', uid: u, index: 2, x: 3 });
  assert.equal(obj(g, u).counters.loyalty, 1);
});
