// Card automation, thirty-first round: "target attacking or blocking creature", "~ deals 1 damage to you
// and you draw a card" (Midnight Reaper), "During your turn, ~ has first strike", "costs {1} less to cast
// if you control a creature with a +1/+1 counter on it", skulk, and a wheel of your own hand.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';
import { hasKeyword } from '../server/game/layers.js';
import { legalBlocks } from '../server/game/combat.js';
import { runEffect } from '../server/game/effects.js';

const EXTRA = [
  ['Ninpo Test', '{1}{R}', 'Instant', 'Ninpo Test deals 4 damage to target attacking or blocking creature.'],
  ['Reaper Test', '{2}{B}', 'Creature — Zombie Knight', 'Whenever a nontoken creature you control dies, this creature deals 1 damage to you and you draw a card.', '3/2'],
  ['Assets Test', '{1}{R}', 'Creature — Human Ninja', 'During your turn, this creature has first strike.', '2/2'],
  ['Turtle Test', '{2}{G}', 'Creature — Turtle', 'This spell costs {1} less to cast if you control a creature with a +1/+1 counter on it.\nVigilance', '3/4'],
  ['Skulk Test', '{1}{U}', 'Creature — Spirit', 'Skulk (This creature can\'t be blocked by creatures with greater power.)', '2/1', ['Skulk']],
  ['Wheel Test', '{3}{U}', 'Creature — Horror', 'At the beginning of your upkeep, you may discard all the cards in your hand. If you do, draw that many cards.', '3/3'],
  ['Kill Test', '{B}', 'Instant', 'Destroy target creature.'],
  ['Giant Test', '{3}{G}', 'Creature — Giant', '', '4/4'],
];
const db = dbWith(EXTRA);
const T = table(Object.fromEntries([...EXTRA.map((c) => [c[0], 2]), ['Grizzly Bears', 4], ['Swamp', 10], ['Mountain', 10], ['Forest', 10], ['Island', 10]]), db);
const { playing, obj, lands, put, toHand, zone, throwsGame } = T;
function resolve(g) { for (let i = 0; i < 20 && g.zones.stack.length; i++) for (const p of g.players) if (g.zones.stack.length) { try { g.act(p.id, { type: 'pass' }); } catch { /* not theirs */ } } }
const ready = (g, pid, name) => { const u = put(g, pid, name); obj(g, u).summoningSick = false; return u; };

test('the drafts: every card here is fully scripted', () => {
  for (const [name] of EXTRA) if (name !== 'Giant Test') assert.equal(scriptStatus(db.named(name)), 'full', name);
});

test('Hamato Ninpo: only an attacking or blocking creature can be the target', () => {
  const { g, a, b } = playing(2);
  const x = ready(g, a.id, 'Grizzly Bears');
  lands(g, b.id, 'Mountain', 'Mountain');
  const spell = toHand(g, b.id, 'Ninpo Test');
  throwsGame(() => g.act(b.id, { type: 'cast', uid: spell, targets: [x] }));
  obj(g, x).attacking = true;
  g.act(b.id, { type: 'cast', uid: spell, targets: [x] });
  resolve(g);
  assert.equal(g.zones.battlefield.includes(x), false);
});

test('Midnight Reaper: a nontoken creature of yours dying costs 1 life and draws a card', () => {
  const { g, a, b } = playing(2);
  put(g, a.id, 'Reaper Test');
  const bears = put(g, a.id, 'Grizzly Bears');
  lands(g, b.id, 'Swamp');
  const life = a.life, hand = zone(g, a.id, 'hand').length;
  g.act(b.id, { type: 'cast', uid: toHand(g, b.id, 'Kill Test'), targets: [bears] });
  resolve(g);
  assert.equal(a.life, life - 1);
  assert.equal(zone(g, a.id, 'hand').length, hand + 1);
});

test('first strike during your turn only', () => {
  const { g, a, b } = playing(2);
  const x = put(g, a.id, 'Assets Test');
  const y = put(g, b.id, 'Assets Test');
  assert.equal(hasKeyword(g, obj(g, x), 'first strike'), g.turn.active === a.id);
  assert.equal(hasKeyword(g, obj(g, y), 'first strike'), g.turn.active === b.id);
});

test('Turtlesaurus costs {1} less with a +1/+1 counter on a creature you control', () => {
  const { g, a } = playing(2);
  lands(g, a.id, 'Forest', 'Forest');
  const t = toHand(g, a.id, 'Turtle Test');
  throwsGame(() => g.act(a.id, { type: 'cast', uid: t }), /mana/i);
  const bears = put(g, a.id, 'Grizzly Bears');
  runEffect(g, { addCounter: 1, to: 'target' }, { controller: a.id, targets: [bears], part: {} });
  assert.equal(obj(g, bears).counters['+1/+1'], 1);
  g.act(a.id, { type: 'cast', uid: t });
  resolve(g);
  assert.ok(g.zones.battlefield.some((u) => g.cardName(obj(g, u)) === 'Turtle Test'));
});

test('Skulk: a creature with greater power can\'t block it', () => {
  const { g, a, b } = playing(2);
  const s = ready(g, a.id, 'Skulk Test');
  const small = put(g, b.id, 'Grizzly Bears');
  const big = put(g, b.id, 'Giant Test');
  g.act(a.id, { type: 'nextStep', to: 'attackers' });
  g.act(a.id, { type: 'attack', uid: s, target: b.id });
  g.act(a.id, { type: 'declareAttackers' });
  const blocks = legalBlocks(g, b.id);
  assert.deepEqual(blocks[small], [s]);
  assert.equal(blocks[big], undefined);
  throwsGame(() => g.act(b.id, { type: 'block', uid: big, attacker: s }), /skulk/);
});

test('a wheel of your own hand: discard it all, draw as many', () => {
  const { g, a } = playing(2);
  const before = [...zone(g, a.id, 'hand')];
  const yard = zone(g, a.id, 'graveyard').length;
  runEffect(g, { wheelHand: true }, { controller: a.id, part: {} });
  assert.equal(zone(g, a.id, 'hand').length, before.length);
  assert.ok(before.every((u) => !zone(g, a.id, 'hand').includes(u)));
  assert.equal(zone(g, a.id, 'graveyard').length, yard + before.length);
});
