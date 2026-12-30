// The bot's combat tricks and flash creatures (server/game/bot.js trick, ambush, endStepPlay).
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import fs from 'node:fs';
import { dbWith, oracleFixture, FIXTURES } from './helpers.js';
import { buildIndex } from '../server/scryfall/index.js';
import { CardDB } from '../server/scryfall/cards.js';
import { decide } from '../server/game/bot.js';

const db = dbWith([['Breather Test', '{1}{R}', 'Creature — Dragon', '{R}: This creature gets +1/+0 until end of turn.', '2/2'], ['Clear Shot', '{2}{G}', 'Instant', 'Target creature you control gets +1/+1 until end of turn. It deals damage equal to its power to target creature you don\'t control.'], ['Ogre Test', '{2}{R}', 'Creature — Ogre', '', '4/4']]);
const T = table({ 'Grizzly Bears': 8, 'Hill Giant': 6, 'Giant Growth': 6, 'Brineborn Cutthroat': 6, 'Restoration Angel': 4, 'Breather Test': 2, 'Ogre Test': 2, 'Clear Shot': 2, Mountain: 4, Forest: 9, Island: 11, Plains: 4 }, db);
const roll = () => 0.5;
const game = (level = 'medium') => {
  const { g, a, b } = T.playing(2);
  for (const p of [a, b]) { for (const u of [...T.zone(g, p.id, 'hand')]) g.act(p.id, { type: 'move', uid: u, to: 'library' }); Object.assign(g.playerById(p.id), { bot: true, botLevel: level, botStyle: 'balanced' }); }
  return { g, a, b };
};
const hold = (g, pid, name) => { const u = T.put(g, pid, name); g.act(pid, { type: 'move', uid: u, to: 'hand' }); return T.zone(g, pid, 'hand').at(-1); }; // (its id changes on the way)
const blockersFor = (g, a, b, atk) => { // a attacks b with atk, and b is choosing blocks
  g.act(a.id, { type: 'nextStep', to: 'attackers' });
  g.act(a.id, { type: 'attack', uid: atk, target: b.id });
  g.act(a.id, { type: 'nextStep' });
  assert.equal(g.turn.step, 'blockers');
};

test('a pump waits for combat, then wins the fight it is in', () => {
  const { g, a, b } = game();
  T.lands(g, a.id, 'Forest');
  const bear = T.put(g, a.id, 'Grizzly Bears'), giant = T.put(g, b.id, 'Hill Giant'), growth = hold(g, a.id, 'Giant Growth');
  assert.notEqual(decide(g, a.id, roll)?.uid, growth, 'not in the main phase');
  blockersFor(g, a, b, bear);
  g.act(b.id, { type: 'block', uid: giant, attacker: bear });
  assert.equal(decide(g, a.id, roll), null, 'nor before the blocks are confirmed');
  g.act(b.id, { type: 'declareBlockers' });
  const act = decide(g, a.id, roll);
  assert.deepEqual([act.type, act.uid, act.targets], ['cast', growth, [bear]]);
});

test('an easy bot still throws it away before combat', () => {
  const { g, a } = game('easy');
  T.lands(g, a.id, 'Forest'); T.put(g, a.id, 'Grizzly Bears');
  const growth = hold(g, a.id, 'Giant Growth');
  assert.equal(decide(g, a.id, roll).uid, growth);
});

test('a blocker is pumped too; a fight it already wins needs no trick', () => {
  for (const [mine, uses] of [['Grizzly Bears', true], ['Hill Giant', false]]) {
    const { g, a, b } = game();
    T.lands(g, b.id, 'Forest');
    const atk = T.put(g, a.id, uses ? 'Hill Giant' : 'Grizzly Bears'), blk = T.put(g, b.id, mine), growth = hold(g, b.id, 'Giant Growth');
    blockersFor(g, a, b, atk);
    g.act(b.id, { type: 'block', uid: blk, attacker: atk });
    const act = decide(g, b.id, roll);
    if (uses) assert.deepEqual([act.uid, act.targets], [growth, [blk]]); else assert.equal(act.type, 'declareBlockers');
  }
});

test('an unblocked attacker is pumped for the last points of life, and not otherwise', () => {
  for (const life of [5, 6]) {
    const { g, a, b } = game();
    T.lands(g, a.id, 'Forest');
    const bear = T.put(g, a.id, 'Grizzly Bears'), growth = hold(g, a.id, 'Giant Growth');
    T.put(g, b.id, 'Forest');
    blockersFor(g, a, b, bear);
    if (g.combat && !g.combat.blocksDone.includes(b.id)) g.act(b.id, { type: 'declareBlockers' });
    g.playerById(b.id).life = life;
    assert.equal(decide(g, a.id, roll)?.uid === growth, life === 5, `at ${life}`);
  }
});

test('spare mana goes into a blocker’s own pump when that kills the attacker', () => {
  for (const [lands, pumps] of [[2, true], [1, false]]) { // a 2/2 that needs four power: two activations
    const { g, a, b } = game();
    T.lands(g, b.id, ...Array(lands).fill('Mountain'));
    const atk = T.put(g, a.id, 'Ogre Test'), blk = T.put(g, b.id, 'Breather Test');
    blockersFor(g, a, b, atk);
    g.act(b.id, { type: 'block', uid: blk, attacker: atk });
    const act = decide(g, b.id, roll);
    if (pumps) assert.deepEqual([act.type, act.uid], ['activate', blk]); else assert.equal(act.type, 'declareBlockers');
  }
});

test('a creature with flash waits for an opponent’s turn: to eat an attacker, or for their end step', () => {
  const { g, a, b } = game();
  T.lands(g, a.id, 'Island', 'Forest'); T.lands(g, b.id, 'Island', 'Forest');
  const mine = hold(g, a.id, 'Brineborn Cutthroat');
  assert.notEqual(decide(g, a.id, roll)?.uid, mine, 'not in its own main phase');
  const theirs = hold(g, b.id, 'Brineborn Cutthroat');
  for (let i = 0; i < 6 && !g.priority; i++) g.act(a.id, { type: 'nextStep' });
  assert.equal(g.turn.step, 'end');
  assert.ok(g.priority?.players.includes(b.id), 'a window at the end step');
  assert.equal(decide(g, b.id, roll)?.uid, theirs);

  // on their attack it only comes down for a block it wins
  const x = game();
  T.lands(x.g, x.b.id, 'Island', 'Forest');
  const giant = T.put(x.g, x.a.id, 'Hill Giant'), snake = hold(x.g, x.b.id, 'Brineborn Cutthroat');
  blockersFor(x.g, x.a, x.b, giant);
  assert.notEqual(decide(x.g, x.b.id, roll)?.uid, snake, 'a 2/1 does not beat a 3/3: it waits on');
  T.lands(x.g, x.b.id, 'Plains', 'Plains');
  const angel = hold(x.g, x.b.id, 'Restoration Angel');
  assert.equal(decide(x.g, x.b.id, roll)?.uid, angel, 'a 3/4 does');
});

test('a flash creature it can’t afford isn’t cast as its cheaper sorcery half (nightly 20261225, game 58)', () => {
  const O = table({ 'Whirlwing Stormbrood // Dynamic Soar': 4, 'Grizzly Bears': 10, Forest: 26, Island: 20 }, new CardDB(buildIndex([...oracleFixture(), ...JSON.parse(fs.readFileSync(`${FIXTURES}/decks-temur.json`, 'utf8'))])));
  for (const [lands, casts] of [[['Forest', 'Forest', 'Forest'], false], [['Island', 'Forest', 'Forest', 'Forest', 'Forest'], true]]) {
    const { g, a, b } = O.playing(2);
    for (const p of [a, b]) { for (const u of [...O.zone(g, p.id, 'hand')]) g.act(p.id, { type: 'move', uid: u, to: 'library' }); Object.assign(g.playerById(p.id), { bot: true, botLevel: 'medium', botStyle: 'balanced' }); }
    O.lands(g, b.id, ...lands);
    const bear = O.put(g, a.id, 'Grizzly Bears'), dragon = O.toHand(g, b.id, 'Whirlwing Stormbrood // Dynamic Soar');
    blockersFor(g, a, b, bear);
    const act = decide(g, b.id, roll);
    if (casts) assert.deepEqual([act.type, act.uid, act.face || 0], ['cast', dragon, 0]); else assert.notEqual(act?.uid, dragon);
    if (act) g.act(b.id, act); // and the table takes it
  }
});

test('a pump that also needs one of theirs (Clear Shot) is never sent with one target', () => {
  const { g, a, b } = game();
  T.lands(g, a.id, 'Forest'); T.lands(g, a.id, 'Forest'); T.lands(g, a.id, 'Forest');
  const bear = T.put(g, a.id, 'Grizzly Bears'), foe = T.put(g, b.id, 'Hill Giant');
  const shot = hold(g, a.id, 'Clear Shot');
  blockersFor(g, a, b, bear);
  g.act(b.id, { type: 'block', uid: foe, attacker: bear });
  g.act(b.id, { type: 'declareBlockers' });
  const it = decide(g, a.id, roll);
  assert.ok(it?.uid !== shot || it.targets.length === 2, JSON.stringify(it));
});
