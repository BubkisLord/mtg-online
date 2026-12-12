// Card automation, sixth round: spells and abilities with two targets — fights ("Target creature you
// control fights target creature you don't control") and bites ("deals damage equal to its power
// to …"), including "Then it fights …" after a targeted sentence and a creature that fights as it
// enters or bites as it dies.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { draftScript } from '../server/cards/drafter.js';
import { scriptStatus } from '../server/cards/status.js';

const EXTRA = [
  ['Fight Test', '{1}{G}', 'Sorcery', "Target creature you control fights target creature you don't control."],
  ['Bite Test', '{G}', 'Instant', "Target creature you control deals damage equal to its power to target creature or planeswalker you don't control."],
  ['Throne Test', '{1}{G}', 'Sorcery', 'Put a +1/+1 counter on target creature you control. Then it fights target creature an opponent controls.'],
  ['Brawler Test', '{3}{G}', 'Creature — Beast', "When this creature enters, it fights up to one target creature you don't control.", '3/3'],
  ['Revue Test', '{B}{R}', 'Creature — Human Shaman', 'When this creature dies, it deals damage equal to its power to any target.', '2/2'],
];
const db = dbWith(EXTRA);
const NAMES = [...EXTRA.map((c) => c[0]), 'Grizzly Bears', 'Hill Giant', 'Serra Angel', 'Lightning Bolt'];
const T = table(Object.fromEntries(NAMES.map((n) => [n, 3]).concat([['Mountain', 10], ['Forest', 14], ['Swamp', 4]])), db);
const { playing, obj, put, lands, cast, resolveAll, choiceOf, choose, onField, life, throwsGame } = T;

test('the drafts', () => {
  const d = (name) => draftScript(db.named(name));
  for (const n of EXTRA.map((c) => c[0])) assert.equal(scriptStatus(db.named(n)), 'full', n);
  assert.deepEqual(d('Fight Test').spell, [{ do: [{ fight: 'targets' }], target: 'creature.you', target2: 'creature.notYou' }]);
  assert.deepEqual(d('Bite Test').spell[0].do, [{ bite: 'targets' }]);
  assert.deepEqual(d('Throne Test').spell[0].do, [{ addCounter: 1, to: 'target1' }, { fight: 'targets' }]);
  assert.equal(d('Brawler Test').triggers[0].do[0].fight, 'self');
  assert.deepEqual(d('Revue Test').triggers[0].do, [{ bite: 'self', to: 'target' }]);
});

test('a fight: each deals damage equal to its power to the other, whichever order the targets come in', () => {
  const { g, a, b } = playing();
  const giant = put(g, a.id, 'Hill Giant');
  const bears = put(g, b.id, 'Grizzly Bears');
  lands(g, a.id, 'Forest', 'Forest');
  cast(g, a.id, 'Fight Test', { targets: [bears, giant] });
  resolveAll(g);
  assert.equal(obj(g, bears), undefined, 'the Bears died');
  assert.equal(obj(g, giant).damage, 2);
});

test('a bite is one-way, and a fight needs a creature on each side', () => {
  const { g, a, b } = playing();
  const giant = put(g, a.id, 'Hill Giant');
  lands(g, a.id, 'Forest', 'Forest', 'Forest');
  throwsGame(() => cast(g, a.id, 'Fight Test'), /needs/);
  const angel = put(g, b.id, 'Serra Angel');
  cast(g, a.id, 'Bite Test', { targets: [giant, angel] });
  resolveAll(g);
  assert.equal(obj(g, angel).damage, 3);
  assert.equal(obj(g, giant).damage || 0, 0);
  throwsGame(() => cast(g, a.id, 'Fight Test', { targets: [giant, giant] }));
});

test('"Then it fights": the counter goes on the first target only, and an illegal target stops the fight', () => {
  const { g, a, b } = playing();
  const giant = put(g, a.id, 'Hill Giant');
  const bears = put(g, b.id, 'Grizzly Bears');
  lands(g, a.id, 'Forest', 'Forest', 'Forest', 'Forest');
  cast(g, a.id, 'Throne Test', { targets: [giant, bears] });
  resolveAll(g);
  assert.equal(obj(g, giant).counters['+1/+1'], 1);
  assert.equal(obj(g, bears), undefined, 'the Bears died');
  assert.equal(obj(g, giant).damage, 2);
  // the other side gone before it resolves: the counter still lands, no fight
  const bears2 = put(g, b.id, 'Grizzly Bears');
  cast(g, a.id, 'Throne Test', { targets: [giant, bears2] });
  g.act(b.id, { type: 'move', uid: bears2, to: 'graveyard' });
  resolveAll(g);
  assert.equal(obj(g, giant).counters['+1/+1'], 2);
  assert.equal(obj(g, giant).damage, 2);
});

test('a creature that fights as it enters, and one that bites as it dies', () => {
  const { g, a, b } = playing();
  const bears = put(g, b.id, 'Grizzly Bears');
  lands(g, a.id, 'Forest', 'Forest', 'Forest', 'Forest');
  cast(g, a.id, 'Brawler Test');
  resolveAll(g);
  choose(g, a.id, [bears]);
  resolveAll(g);
  assert.equal(obj(g, bears), undefined, 'the Bears died');
  assert.equal(obj(g, onField(g, 'Brawler Test')[0]).damage, 2);
  const revue = put(g, a.id, 'Revue Test');
  lands(g, a.id, 'Mountain');
  cast(g, a.id, 'Lightning Bolt', { targets: [revue] });
  resolveAll(g);
  assert.ok(choiceOf(g, a.id), 'chooses a target for the dying creature');
  const before = life(g, b);
  choose(g, a.id, [b.id]);
  resolveAll(g);
  assert.equal(life(g, b), before - 2);
});
