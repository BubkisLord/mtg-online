// Permanents that become creatures: manlands and Keyrunes ("Until end of turn, this land becomes a 3/3
// … creature with hexproof. It's still a land."), earthbend (a land you control becomes a lasting 0/0
// creature with haste and +1/+1 counters, and comes back tapped when it dies or is exiled), and the
// by-hand button for the ones the engine can't run in full.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { handActions } from '../server/cards/hand-actions.js';
import { scriptInfo, scriptStatus } from '../server/cards/status.js';
import { scriptByName } from '../server/cards/registry.js';
import { characteristics } from '../server/game/layers.js';
import { clearEndOfTurn } from '../server/game/zones.js';
import { runEffect } from '../server/game/effects.js';

const EXTRA = [
  ['Falls Test', '', 'Land', "{2}{G}{U}: Until end of turn, this land becomes a 3/3 green and blue Elemental creature with hexproof. It's still a land."],
  ['Factory Test', '', 'Land', "{1}: This land becomes a 2/2 Assembly-Worker artifact creature until end of turn. It's still a land."],
  ['Bend Test', '{1}{G}', 'Creature — Badger Mole', 'When this creature enters, earthbend 2. (Target land you control becomes a 0/0 creature with haste that\'s still a land. Put two +1/+1 counters on it. When it dies or is exiled, return it to the battlefield tapped.)', '2/2'],
  ['Ravine Test', '', 'Land', '{2}{R}{G}: Until end of turn, this land becomes a 3/3 red and green Elemental creature with "Whenever this creature attacks, put a +1/+1 counter on it." It\'s still a land.'],
  ['Spinner Test', '{1}{G}', 'Enchantment Creature — Human', "{3}{G}: Target land you control becomes an X/X Elemental creature with trample and haste until end of turn, where X is the number of enchantments you control. It's still a land.", '2/3'],
  ['Rock Test', '{2}{G}', 'Sorcery', 'Earthbend X, where X is the number of games you have won today. (Target land you control becomes a 0/0 creature with haste that\'s still a land.)'],
  ['Sword Test', '{3}', 'Artifact — Equipment', 'When equipped creature dies, you may have this Equipment become a 2/1 Construct artifact creature with flying and ward {1}. If you do, it isn\'t an Equipment.\nEquip {2}'],
];
const db = dbWith(EXTRA);
const T = table({ 'Falls Test': 1, 'Factory Test': 1, 'Bend Test': 2, 'Ravine Test': 1, 'Spinner Test': 1, 'Sword Test': 1, 'Rock Test': 1, Forest: 20, Island: 20, Mountain: 13 }, db);
const { playing, obj, zone, put, lands, cast, choiceOf, resolveAll, throwsGame } = T;
const ch = (g, uid) => characteristics(g, obj(g, uid));
const acts = (name) => handActions(db.named(name), scriptInfo(db.named(name)));

test('the drafter reads manlands, Keyrunes and earthbend', () => {
  for (const n of ['Falls Test', 'Factory Test', 'Bend Test']) assert.equal(scriptStatus(db.named(n)), 'full', n);
  assert.deepEqual(scriptByName('Falls Test', db.named('Falls Test')).activated[0].do, [{ animate: { pt: [3, 3], types: ['Elemental'], colors: ['G', 'U'], keywords: ['hexproof'] }, to: 'self' }]);
  assert.deepEqual(scriptByName('Factory Test', db.named('Factory Test')).activated[0].do, [{ animate: { pt: [2, 2], types: ['Assembly-Worker'], artifact: true }, to: 'self' }]);
  const bend = scriptByName('Bend Test', db.named('Bend Test')).triggers[0];
  assert.deepEqual([bend.target, bend.do], ['land.you', [{ earthbend: 2 }]]);
  for (const n of ['Ravine Test', 'Spinner Test']) assert.notEqual(scriptStatus(db.named(n)), 'full', n);
});

test('a manland becomes a creature until end of turn and is still a land', () => {
  const { g, a } = playing();
  const falls = put(g, a.id, 'Falls Test');
  lands(g, a.id, 'Forest', 'Island', 'Forest', 'Island');
  assert.equal(ch(g, falls).creature, false);
  const ab = T.abilities(g, a.id, falls)[0];
  g.act(a.id, { type: 'activate', uid: falls, index: ab.index });
  resolveAll(g);
  const c = ch(g, falls);
  assert.deepEqual([c.creature, c.type, c.power, c.toughness, c.colors], [true, 'Land Creature — Elemental', 3, 3, ['G', 'U']]);
  assert.ok(c.keywords.has('hexproof'));
  assert.equal(g.stateFor(a.id).objects[falls].power ?? ch(g, falls).power, 3);
  clearEndOfTurn(g);
  assert.deepEqual([ch(g, falls).creature, ch(g, falls).type, ch(g, falls).power], [false, 'Land', null], 'back to a land at end of turn');
});

test('an artifact manland is an artifact creature with its creature type', () => {
  const { g, a } = playing();
  const factory = put(g, a.id, 'Factory Test');
  lands(g, a.id, 'Forest');
  g.act(a.id, { type: 'activate', uid: factory, index: T.abilities(g, a.id, factory)[0].index });
  resolveAll(g);
  const c = ch(g, factory);
  assert.deepEqual([c.creature, c.type, c.power, c.toughness], [true, 'Artifact Land Creature — Assembly-Worker', 2, 2]);
});

test('earthbend: a land becomes a 0/0 haste creature with counters, and comes back tapped when it dies', () => {
  const { g, a } = playing();
  const [forest] = lands(g, a.id, 'Forest', 'Forest');
  const island = put(g, a.id, 'Island');
  cast(g, a.id, 'Bend Test');
  resolveAll(g);
  if (choiceOf(g, a.id)) g.act(a.id, { type: 'choose', id: choiceOf(g, a.id).id, values: [island] });
  resolveAll(g);
  const c = ch(g, island);
  assert.deepEqual([c.creature, c.power, c.toughness, obj(g, island).counters['+1/+1']], [true, 2, 2, 2], `earthbent ${forest}`);
  assert.ok(c.keywords.has('haste'));
  clearEndOfTurn(g);
  assert.equal(ch(g, island).creature, true, 'earthbend lasts');
  g.act(a.id, { type: 'move', uid: island, to: 'graveyard' });
  const back = g.zones.battlefield.map((u) => obj(g, u)).find((o) => g.cardName(o) === 'Island' && o.uid !== island);
  assert.ok(back, 'the land returned to the battlefield');
  assert.equal(back.tapped, true, 'tapped');
  assert.equal(characteristics(g, back).creature, false, 'as a plain land again');
  assert.ok(!zone(g, a.id, 'graveyard').some((u) => obj(g, u).uid === back.uid));
});

test('by hand: a manland with a granted ability, an X/X animation and a lasting one', () => {
  assert.deepEqual(acts('Ravine Test').find((x) => x.kind === 'animate'), { kind: 'animate', on: 'self', what: '~', pt: [3, 3], types: ['Elemental'], colors: ['R', 'G'], label: 'Make ~ a 3/3 Elemental creature until end of turn' });
  const spin = acts('Spinner Test').find((x) => x.kind === 'animate');
  assert.deepEqual([spin.on, spin.filter, spin.pt, spin.n, spin.keywords], ['pick', 'land.you', ['X', 'X'], null, ['trample', 'haste']]);
  const sword = acts('Sword Test').find((x) => x.kind === 'animate');
  assert.deepEqual([sword.pt, sword.artifact, sword.lasting, sword.keywords], [[2, 1], true, true, ['flying']]);
  assert.equal(acts('Bend Test').length, 0, 'earthbend runs by itself: no button');

  const { g, a, b } = playing();
  const ravine = put(g, a.id, 'Ravine Test');
  const i = acts('Ravine Test').findIndex((x) => x.kind === 'animate');
  g.act(a.id, { type: 'byHand', uid: ravine, i, kind: 'animate' });
  assert.deepEqual([ch(g, ravine).creature, ch(g, ravine).power, ch(g, ravine).colors], [true, 3, ['R', 'G']]);

  const spinner = put(g, a.id, 'Spinner Test');
  const forest = put(g, a.id, 'Forest');
  const theirs = put(g, b.id, 'Forest');
  const si = acts('Spinner Test').findIndex((x) => x.kind === 'animate');
  throwsGame(() => g.act(a.id, { type: 'byHand', uid: spinner, i: si, kind: 'animate', targets: [theirs], n: 4 }), /land you control/);
  g.act(a.id, { type: 'byHand', uid: spinner, i: si, kind: 'animate', targets: [forest], n: 4 });
  assert.deepEqual([ch(g, forest).power, ch(g, forest).toughness, [...ch(g, forest).keywords].sort()], [4, 4, ['haste', 'trample']]);
  clearEndOfTurn(g);
  assert.equal(ch(g, forest).creature, false);

  const blade = put(g, a.id, 'Sword Test');
  g.act(a.id, { type: 'byHand', uid: blade, i: acts('Sword Test').findIndex((x) => x.kind === 'animate'), kind: 'animate' });
  clearEndOfTurn(g);
  assert.deepEqual([ch(g, blade).creature, ch(g, blade).power, ch(g, blade).type], [true, 2, 'Artifact Creature — Equipment Construct'], 'a lasting animation stays');
});

test('earthbend by hand, with X asked, on a land you control', () => {
  const rock = acts('Rock Test');
  assert.deepEqual(rock.map((x) => [x.kind, x.n, x.filter]), [['earthbend', null, 'land.you']]);
  const { g, a, b } = playing();
  const card = T.toHand(g, a.id, 'Rock Test');
  const forest = put(g, a.id, 'Forest');
  const theirs = put(g, b.id, 'Forest');
  g.act(a.id, { type: 'move', uid: card, to: 'stack', free: true });
  const onStack = g.zones.stack.at(-1);
  throwsGame(() => g.act(a.id, { type: 'byHand', uid: onStack, i: 0, kind: 'earthbend', targets: [theirs], n: 3 }), /land you control/);
  g.act(a.id, { type: 'byHand', uid: onStack, i: 0, kind: 'earthbend', targets: [forest], n: 3 });
  assert.deepEqual([ch(g, forest).creature, ch(g, forest).power, ch(g, forest).toughness, obj(g, forest).earthbent], [true, 3, 3, true]);
  runEffect(g, { earthbend: 1, to: 'target' }, { controller: a.id, targets: [forest] });
  assert.equal(ch(g, forest).power, 4, 'a second earthbend adds its counters');
});
