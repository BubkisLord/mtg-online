// The bot pays costs beyond mana for value: life (keeping 8 to spare), counters removed from the
// permanent, a card exiled from its graveyard (embalm), and a spare land cycled when flooded.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { decide } from '../server/game/bot.js';

const db = dbWith([
  ['Blood Pact Test', '{2}', 'Artifact', '{1}, Pay 2 life: Draw a card.'],
  ['Tome Test', '{2}', 'Artifact', 'This artifact enters with two page counters on it.\n{1}, Remove a page counter from this artifact: Draw a card.'],
  ['Mummy Test', '{1}{W}', 'Creature — Zombie', 'Embalm {2}{W}', '2/2', ['Embalm']],
  ['Breather Test', '{1}{R}', 'Creature — Dragon', '{R}: This creature gets +1/+0 until end of turn.', '2/2'],
  ['Pinger Test', '{2}{R}', 'Creature — Wizard', '{T}: This creature deals 1 damage to any target.', '1/1'],
  ['Well Test', '{2}', 'Artifact', '{3}: Draw a card.'],
  ['Cycle Land Test', '', 'Land', '{T}: Add {G}.\nCycling {2}', null, ['Cycling']],
]);
const T = table({ 'Blood Pact Test': 2, 'Tome Test': 2, 'Mummy Test': 2, 'Cycle Land Test': 2, 'Breather Test': 2, 'Pinger Test': 2, 'Well Test': 2, 'Grizzly Bears': 2, 'Plains': 30, 'Forest': 30, 'Mountain': 30 }, db);
const { playing, put, lands, toHand, zone, obj, resolveAll } = T;
const fresh = () => {
  const { g, a, b } = playing();
  for (const u of [...zone(g, a.id, 'hand')]) g.act(a.id, { type: 'move', uid: u, to: 'library' });
  return { g, a, b };
};

test('pays life for a card, but not below 8', () => {
  const { g, a } = fresh();
  const pact = put(g, a.id, 'Blood Pact Test');
  lands(g, a.id, 'Plains');
  g.turn.step = 'main2';
  const act = decide(g, a.id, () => 0.5);
  assert.deepEqual([act.type, act.uid], ['activate', pact]);
  g.act(a.id, act);
  resolveAll(g);
  assert.equal(g.playerById(a.id).life, 18);
  const { g: g2, a: a2 } = fresh();
  put(g2, a2.id, 'Blood Pact Test');
  lands(g2, a2.id, 'Plains');
  g2.turn.step = 'main2';
  g2.playerById(a2.id).life = 9;
  assert.equal(decide(g2, a2.id, () => 0.5).type, 'nextStep');
});

test('removes counters from its permanent for a card', () => {
  const { g, a } = fresh();
  const tome = put(g, a.id, 'Tome Test');
  resolveAll(g);
  obj(g, tome).counters = { page: 2 };
  lands(g, a.id, 'Plains');
  g.turn.step = 'main2';
  const act = decide(g, a.id, () => 0.5);
  assert.deepEqual([act.type, act.uid], ['activate', tome]);
  g.act(a.id, act);
  assert.equal(obj(g, tome).counters.page, 1);
});

test('embalms a creature from its graveyard in the first main phase', () => {
  const { g, a } = fresh();
  const mummy = toHand(g, a.id, 'Mummy Test');
  g.act(a.id, { type: 'move', uid: mummy, to: 'graveyard' });
  lands(g, a.id, 'Plains', 'Plains', 'Plains');
  const act = decide(g, a.id, () => 0.5);
  assert.deepEqual([act.type, act.uid], ['activate', zone(g, a.id, 'graveyard').at(-1)]);
  g.act(a.id, act);
});

test('cycles a spare land once it has six', () => {
  const { g, a } = fresh();
  lands(g, a.id, 'Forest', 'Forest', 'Forest', 'Forest', 'Forest', 'Forest');
  g.playerById(a.id).landsPlayed = 1;
  const land = toHand(g, a.id, 'Cycle Land Test');
  g.turn.step = 'main2';
  const act = decide(g, a.id, () => 0.5);
  assert.deepEqual([act.type, act.uid], ['activate', land]);
  g.act(a.id, act);
});

test('a plain "{3}: draw" ability: used with spare mana in the second main phase', () => {
  const { g, a } = fresh();
  const well = put(g, a.id, 'Well Test');
  lands(g, a.id, 'Plains', 'Plains', 'Plains');
  g.turn.step = 'main2';
  const act = decide(g, a.id, () => 0.5);
  assert.deepEqual([act.type, act.uid], ['activate', well]);
});

test('a pinger kills a 1-toughness creature, else hits face', () => {
  const { g, a, b } = fresh();
  const pinger = put(g, a.id, 'Pinger Test');
  obj(g, pinger).summoningSick = false;
  g.turn.step = 'main2';
  let act = decide(g, a.id, () => 0.5);
  assert.deepEqual([act.type, act.uid, act.targets], ['activate', pinger, [b.id]]);
  const { g: g2, a: a2, b: b2 } = fresh();
  const p2 = put(g2, a2.id, 'Pinger Test');
  obj(g2, p2).summoningSick = false;
  const elf = put(g2, b2.id, 'Pinger Test');
  g2.turn.step = 'main2';
  act = decide(g2, a2.id, () => 0.5);
  assert.deepEqual(act.targets, [elf]);
});

test('firebreathing: pumps an unblocked attacker after blocks', () => {
  const { g, a, b } = fresh();
  const dragon = put(g, a.id, 'Breather Test');
  obj(g, dragon).summoningSick = false;
  lands(g, a.id, 'Mountain', 'Mountain');
  g.act(a.id, { type: 'nextStep', to: 'attackers' });
  g.act(a.id, { type: 'attack', uid: dragon, target: b.id });
  g.act(a.id, { type: 'declareAttackers' });
  for (let i = 0; i < 10 && g.priority; i++) g.tick(g.priority.endsAt);
  g.act(b.id, { type: 'declareBlockers' }); // no blocks
  for (let i = 0; i < 10 && g.priority; i++) g.tick(g.priority.endsAt);
  const act = decide(g, a.id, () => 0.5);
  assert.deepEqual([act.type, act.uid], ['activate', dragon]);
});
