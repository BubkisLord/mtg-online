// Card automation, twenty-first round: "counter target spell unless its controller pays {N}" (paid for
// them when they can), base power and toughness (until end of turn from a spell; from an Equipment while
// attached), and restricted equip ("Equip Hero {3}", "Equip legendary creature {3}").
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith, endTurn } from './helpers.js';
import { characteristics } from '../server/game/layers.js';
import { draftScript } from '../server/cards/drafter.js';
import { scriptStatus } from '../server/cards/status.js';

const EXTRA = [
  ['Tax Test', '{1}{U}', 'Instant', 'Counter target spell unless its controller pays {3}.'],
  ['Shrink Test', '{U}', 'Instant', 'Target creature has base power and toughness 1/1 until end of turn.'],
  ['Armor Test', '{4}', 'Artifact — Equipment', 'Equipped creature has base power and toughness 9/9 and has flying.\nEquip Hero {3}\nEquip {6}', null, ['Equip']],
  ['Arm Test', '{2}', 'Artifact — Equipment', 'Equipped creature gets +1/+0.\nEquip legendary creature {1}\nEquip {4}', null, ['Equip']],
  ['Hero Test', '{1}{W}', 'Creature — Human Hero', '', '1/2'],
  ['Legend Test', '{1}{G}', 'Legendary Creature — Elf', '', '2/2'],
  ['Bolt Test', '{R}', 'Instant', 'Bolt Test deals 3 damage to any target.'],
];
const db = dbWith(EXTRA);
const T = table(Object.fromEntries([...EXTRA.map((c) => [c[0], 2]), ['Grizzly Bears', 4], ['Hill Giant', 2], ['Plains', 10], ['Island', 10], ['Mountain', 10], ['Forest', 6]]), db);
const { playing, obj, lands, put, toHand } = T;
const ch = (g, u) => characteristics(g, obj(g, u));
function resolve(g) { for (let i = 0; i < 20 && g.zones.stack.length; i++) for (const p of g.players) if (g.zones.stack.length) { try { g.act(p.id, { type: 'pass' }); } catch { /* not theirs */ } } }
const card = (name) => db.named(name);

test('the drafts: every card here is fully scripted', () => {
  for (const [name] of EXTRA) assert.equal(scriptStatus(card(name)), 'full', name);
  assert.deepEqual(draftScript(card('Armor Test')).static.map((s) => Object.keys(s)[0]), ['basePt', 'grant']);
});

test('counter unless pays: countered when they can\'t pay, paid for them when they can', () => {
  const { g, a, b } = playing(2);
  lands(g, a.id, 'Mountain');
  lands(g, b.id, 'Island', 'Island');
  g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Bolt Test'), targets: [b.id] });
  g.act(b.id, { type: 'cast', uid: toHand(g, b.id, 'Tax Test'), targets: [g.zones.stack.at(-1)] });
  resolve(g);
  assert.equal(b.life, 20, 'no mana left to pay: countered');

  const s = playing(2);
  lands(s.g, s.a.id, 'Mountain', 'Mountain', 'Mountain', 'Mountain');
  lands(s.g, s.b.id, 'Island', 'Island');
  s.g.act(s.a.id, { type: 'cast', uid: toHand(s.g, s.a.id, 'Bolt Test'), targets: [s.b.id] });
  s.g.act(s.b.id, { type: 'cast', uid: toHand(s.g, s.b.id, 'Tax Test'), targets: [s.g.zones.stack.at(-1)] });
  resolve(s.g);
  assert.equal(s.b.life, 17, 'paid {3}, so it resolves');
});

test('base power and toughness until end of turn, counters still apply', () => {
  const { g, a, b } = playing(2);
  const giant = put(g, b.id, 'Hill Giant');
  obj(g, giant).counters['+1/+1'] = 1;
  lands(g, a.id, 'Island');
  g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Shrink Test'), targets: [giant] });
  resolve(g);
  assert.deepEqual([ch(g, giant).power, ch(g, giant).toughness], [2, 2]);
  endTurn(g, a.id);
  assert.deepEqual([ch(g, giant).power, ch(g, giant).toughness], [4, 4]);
});

test('restricted equip: Equip Hero only onto a Hero; the general equip onto anything; base 9/9 flying', () => {
  const { g, a } = playing(2);
  const armor = put(g, a.id, 'Armor Test');
  const hero = put(g, a.id, 'Hero Test');
  const bears = put(g, a.id, 'Grizzly Bears');
  lands(g, a.id, 'Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains');
  T.throwsGame(() => g.act(a.id, { type: 'activate', uid: armor, index: 0, targets: [bears] }));
  g.act(a.id, { type: 'activate', uid: armor, index: 0, targets: [hero] });
  resolve(g);
  assert.equal(obj(g, armor).attachedTo, hero);
  assert.deepEqual([ch(g, hero).power, ch(g, hero).toughness], [9, 9]);
  assert.ok(ch(g, hero).keywords.has('flying'));
  g.act(a.id, { type: 'activate', uid: armor, index: 1, targets: [bears] });
  resolve(g);
  assert.equal(obj(g, armor).attachedTo, bears);
  assert.deepEqual([ch(g, hero).power, ch(g, hero).toughness], [1, 2]);
});

test('Equip legendary creature only onto a legendary one', () => {
  const { g, a } = playing(2);
  const arm = put(g, a.id, 'Arm Test');
  const legend = put(g, a.id, 'Legend Test');
  const bears = put(g, a.id, 'Grizzly Bears');
  lands(g, a.id, 'Forest');
  T.throwsGame(() => g.act(a.id, { type: 'activate', uid: arm, index: 0, targets: [bears] }));
  g.act(a.id, { type: 'activate', uid: arm, index: 0, targets: [legend] });
  resolve(g);
  assert.deepEqual([ch(g, legend).power, ch(g, legend).toughness], [3, 2]);
});
