// The bot keeps to what a card allows: who a creature may attack, how many it takes to block one, and a target that costs
// more than it can pay. Each of these was a refused move in a game with random decks (npm run bot-games -- --all).
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { decide } from '../server/game/bot.js';

const db = dbWith([
  ['Serpent Lim', '{4}{U}', 'Creature — Serpent', "This creature can't attack unless defending player controls an Island.", '6/6'],
  ['Ceratops Lim', '{4}{R}', 'Creature — Dinosaur', "This creature can't be blocked except by three or more creatures.", '6/6'],
  ['Regent Lim', '{3}{U}', 'Creature — Dragon', 'Spells your opponents cast that target this creature cost {2} more to cast.', '4/4'],
  ['Doom Lim', '{1}{W}', 'Instant', 'Destroy target creature.'],
]);
const T = table({ 'Serpent Lim': 2, 'Ceratops Lim': 2, 'Regent Lim': 2, 'Doom Lim': 2, 'Grizzly Bears': 6, Island: 10, Plains: 10, Forest: 10 }, db);
const { playing, put, lands, toHand, zone, obj } = T;
const empty = (g, p) => { for (const u of [...zone(g, p.id, 'hand')]) g.act(p.id, { type: 'move', uid: u, to: 'library' }); };

test('a Serpent attacks the player with the Island, though the other is the one to finish', () => {
  const { g, a, b, c } = playing(3);
  for (const p of g.players) empty(g, p);
  const s = put(g, a.id, 'Serpent Lim');
  lands(g, c.id, 'Island');
  b.life = 3;
  g.act(a.id, { type: 'nextStep', to: 'attackers' });
  assert.deepEqual(g.stateFor(a.id).objects[s].live.attackOnly, [c.id]);
  const act = decide(g, a.id, () => 0.5);
  assert.deepEqual([act.type, act.uid, act.target], ['attack', s, c.id]);
  g.act(a.id, act);
});

test("doesn't put one blocker in front of a creature that takes three", () => {
  const { g, a, b } = playing(2);
  const c = put(g, a.id, 'Ceratops Lim');
  for (let i = 0; i < 2; i++) put(g, b.id, 'Grizzly Bears');
  b.life = 5; // it would be lethal: a chump block is tempting
  g.act(a.id, { type: 'nextStep', to: 'attackers' });
  g.act(a.id, { type: 'attack', uid: c, target: b.id });
  g.act(a.id, { type: 'declareAttackers' });
  const act = decide(g, b.id, () => 0.5);
  assert.equal(act.type, 'declareBlockers');
  g.act(b.id, act);
});

test('aims at the creature it can pay for', () => {
  const { g, a, b } = playing(2);
  for (const p of g.players) empty(g, p);
  const regent = put(g, b.id, 'Regent Lim'), bears = put(g, b.id, 'Grizzly Bears');
  const doom = toHand(g, a.id, 'Doom Lim');
  lands(g, a.id, 'Plains', 'Plains');
  g.turn.step = 'main2';
  const f = () => g.stateFor(a.id).mana.castable[doom][0];
  assert.deepEqual(f().dear, [regent]);
  assert.ok(f().targets.legal.includes(regent), 'still offered to a player, who is told the price');
  const act = decide(g, a.id, () => 0.5);
  assert.deepEqual([act.type, act.targets], ['cast', [bears]]);
  g.act(a.id, act);
  lands(g, a.id, 'Plains', 'Plains');
  assert.equal(obj(g, regent).zone, 'battlefield');
});
