// Doubling (rule 701.10): "double target creature's power and toughness until end of turn" gives it
// +X/+X (X its power and toughness; a negative power gets −X), "double the number of +1/+1 counters on …"
// doubles those counters. The drafter runs the plain sentences; other cards get a Double button.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith, endTurn } from './helpers.js';
import { runEffect } from '../server/game/effects.js';
import { characteristics } from '../server/game/layers.js';
import { handActions } from '../server/cards/hand-actions.js';
import { scriptInfo } from '../server/cards/status.js';
import { scriptByName } from '../server/cards/registry.js';

const db = dbWith([
  ['Fury Test', '{R}', 'Instant', "Double target creature's power and toughness until end of turn."],
  ['Hydra Test', '{2}{G}', 'Creature — Hydra', 'At the beginning of your upkeep, double the number of +1/+1 counters on this creature.', '1/1'],
  ['Rhonas Test', '{4}{G}', 'Creature — God', 'When this creature enters, double the power of each other creature you control until end of turn.', '5/5'],
  ['Vat Test', '{1}', 'Artifact', '{2}: Put a +1/+1 counter on target creature, then double the number of +1/+1 counters on that creature. Then the moon sings.'],
  ['Kiss Test', '{1}{B}', 'Enchantment', 'Whenever a creature an opponent controls attacks one of your opponents, double its power until end of turn.'],
  ['Ogre Test', '{2}{R}', 'Creature — Ogre', '', '3/2'],
]);
const T = table({ 'Fury Test': 1, 'Hydra Test': 1, 'Rhonas Test': 1, 'Vat Test': 1, 'Kiss Test': 1, 'Ogre Test': 3, Mountain: 20, Forest: 20 }, db);
const { playing, put, obj, resolveAll, cast, lands } = T;
const named = (n) => db.named(n);
const acts = (n) => handActions(named(n), scriptInfo(named(n)));
const pt = (g, u) => { const c = characteristics(g, obj(g, u)); return [c.power, c.toughness]; };

test('the drafter reads "double target creature\'s power and toughness", "double the power of each …" and "double the number of +1/+1 counters on this creature"', () => {
  assert.deepEqual(scriptByName('Fury Test', named('Fury Test')).spell[0].do, [{ doublePT: { toughness: true } }]);
  assert.deepEqual(scriptByName('Hydra Test', named('Hydra Test')).triggers[0].do, [{ doubleCounters: true, kind: '+1/+1', to: 'self' }]);
  assert.deepEqual(scriptByName('Rhonas Test', named('Rhonas Test')).triggers[0].do, [{ doublePT: {}, to: 'all:creature.you.other' }]);
});

test('doubling power and toughness until end of turn; a negative power gets more negative', () => {
  const { g, a, b } = playing();
  const ogre = put(g, b.id, 'Ogre Test');
  lands(g, a.id, 'Mountain');
  cast(g, a.id, 'Fury Test', { targets: [ogre] });
  resolveAll(g);
  assert.deepEqual(pt(g, ogre), [6, 4]);
  obj(g, ogre).temp.pump.push([-8, 0]); // now −2/4
  runEffect(g, { doublePT: {}, to: 'target' }, { controller: a.id, source: ogre, targets: [ogre] });
  assert.deepEqual(pt(g, ogre), [-4, 4]);
  endTurn(g, g.turn.active);
  assert.deepEqual(pt(g, ogre), [3, 2]);
});

test('Rhonas: each other creature you control; the Hydra doubles its own counters on your upkeep', () => {
  const { g, a } = playing();
  const ogre = put(g, a.id, 'Ogre Test');
  const rhonas = put(g, a.id, 'Rhonas Test');
  resolveAll(g);
  assert.deepEqual([pt(g, ogre), pt(g, rhonas)], [[6, 2], [5, 5]]);
  const hydra = put(g, a.id, 'Hydra Test');
  obj(g, hydra).counters['+1/+1'] = 3;
  runEffect(g, { doubleCounters: true, kind: '+1/+1', to: 'self' }, { controller: a.id, source: hydra });
  assert.equal(obj(g, hydra).counters['+1/+1'], 6);
});

test('by hand: a Double button for "… on that creature" and "double its power"', () => {
  const vat = acts('Vat Test').find((x) => x.kind === 'double');
  assert.deepEqual([vat.what2, vat.counter, vat.on, vat.filter], ['counters', '+1/+1', 'pick', 'creature']);
  const kiss = acts('Kiss Test').find((x) => x.kind === 'double');
  assert.deepEqual([kiss.what2, kiss.toughness, kiss.on], ['pt', false, 'pick']);

  const { g, a, b } = playing();
  const v = put(g, a.id, 'Vat Test');
  const k = put(g, a.id, 'Kiss Test');
  const ogre = put(g, b.id, 'Ogre Test');
  obj(g, ogre).counters['+1/+1'] = 2;
  g.act(a.id, { type: 'byHand', uid: v, i: acts('Vat Test').findIndex((x) => x.kind === 'double'), kind: 'double', targets: [ogre] });
  assert.equal(obj(g, ogre).counters['+1/+1'], 4);
  g.act(a.id, { type: 'byHand', uid: k, i: acts('Kiss Test').findIndex((x) => x.kind === 'double'), kind: 'double', targets: [ogre] });
  assert.deepEqual(pt(g, ogre), [14, 6]);
});
