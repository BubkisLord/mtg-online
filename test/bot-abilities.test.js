// The bot with newer card abilities: it aims a fight at something its creature kills, pays kicker
// when it can, lets a Clone copy the biggest creature, and blocks only where the rules let it (fear,
// intimidate, "can't be blocked").
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { decide } from '../server/game/bot.js';

const EXTRA = [
  ['Fight Test', '{1}{G}', 'Sorcery', "Target creature you control fights target creature you don't control."],
  ['Zap Test', '{R}', 'Instant', 'Kicker {4}\nThis spell deals 2 damage to any target. If this spell was kicked, it deals 4 damage instead.'],
  ['Wolf Test', '{1}{G}', 'Creature — Wolf', 'Kicker {2}\nIf this creature was kicked, it enters with two +1/+1 counters on it.', '2/2'],
  ['Fear Test', '{1}{B}', 'Creature — Zombie', 'Fear (This creature can\'t be blocked except by artifact creatures and/or black creatures.)', '2/2', ['Fear']],
  ['Bully Test', '{1}{R}', 'Creature — Goblin', 'Intimidate (This creature can\'t be blocked except by artifact creatures and/or creatures that share a color with it.)', '2/2', ['Intimidate']],
  ['Wall Test', '{1}{W}', 'Creature — Wall', 'Defender', '0/5', ['Defender']],
  ['Knight Test', '{W}{W}', 'Creature — Human Knight', 'Protection from white', '2/2', ['Protection']],
  ['Skulk Test', '{1}{B}', 'Creature — Spirit', 'Skulk (This creature can\'t be blocked by creatures with greater power.)', '1/1', ['Skulk']],
  ['Hound Test', '{2}{R}', 'Creature — Dog', 'As an additional cost to cast this spell, discard a card.', '4/4'],
  ['Walker Test', '{1}{U}', 'Creature — Merfolk', 'Islandwalk (This creature can\'t be blocked as long as defending player controls an Island.)', '2/2', ['Landwalk', 'Islandwalk']],
];
const db = dbWith(EXTRA);
const T = table({ 'Hound Test': 3, 'Knight Test': 3, 'Skulk Test': 3, 'Walker Test': 3, 'Island': 6, 'Fight Test': 3, 'Zap Test': 3, 'Wolf Test': 3, 'Fear Test': 3, 'Bully Test': 3, 'Wall Test': 3, 'Hill Giant': 3, 'Grizzly Bears': 3, 'Mountain': 15, 'Forest': 15, 'Plains': 6, 'Swamp': 6 }, db);
const { playing, put, lands, toHand, zone } = T;
const emptyHand = (g, pid) => { for (const u of [...zone(g, pid, 'hand')]) g.act(pid, { type: 'move', uid: u, to: 'library' }); };

test('the bot fights with its biggest creature at something it kills', () => {
  const { g, a, b } = playing();
  emptyHand(g, a.id);
  const giant = put(g, a.id, 'Hill Giant');
  const bears = put(g, b.id, 'Grizzly Bears');
  lands(g, a.id, 'Forest', 'Forest');
  toHand(g, a.id, 'Fight Test');
  const act = decide(g, a.id, () => 0.5);
  assert.equal(act.type, 'cast');
  assert.deepEqual(act.targets, [giant, bears]);
  g.act(a.id, act);
});

test('the bot pays kicker when it can, and counts the kicked damage when it aims burn', () => {
  const { g, a, b } = playing();
  emptyHand(g, a.id);
  const wolf = toHand(g, a.id, 'Wolf Test');
  lands(g, a.id, 'Forest', 'Forest', 'Forest', 'Forest');
  const act = decide(g, a.id, () => 0.5);
  assert.deepEqual([act.type, act.uid, act.kicked], ['cast', wolf, true]);
  g.act(a.id, act);
  // a 3-toughness creature: kicked Zap (4) kills it
  const { g: g2, a: a2, b: b2 } = playing();
  emptyHand(g2, a2.id);
  const giant = put(g2, b2.id, 'Hill Giant');
  toHand(g2, a2.id, 'Zap Test');
  lands(g2, a2.id, 'Mountain', 'Mountain', 'Mountain', 'Mountain', 'Mountain');
  const zap = decide(g2, a2.id, () => 0.5);
  assert.deepEqual([zap.type, zap.targets, zap.kicked], ['cast', [giant], true]);
  g2.act(a2.id, zap);
});

function attackWith(g, a, uid, b) {
  g.act(a.id, { type: 'nextStep', to: 'attackers' });
  g.act(a.id, { type: 'attack', uid, target: b.id });
  g.act(a.id, { type: 'declareAttackers' });
  for (let i = 0; i < 10 && g.turn.step !== 'blockers'; i++) { if (g.priority) g.tick(g.priority.endsAt); else g.act(a.id, { type: 'nextStep' }); }
}

test('the bot does not block a fear or intimidate attacker with a creature that may not', () => {
  for (const name of ['Fear Test', 'Bully Test']) {
    const { g, a, b } = playing();
    const atk = put(g, a.id, name);
    put(g, b.id, 'Wall Test'); // white: blocks neither
    attackWith(g, a, atk, b);
    g.playerById(b.id).life = 2; // lethal: it would chump if it could
    const act = decide(g, b.id, () => 0.5);
    assert.equal(act.type, 'declareBlockers', name);
    g.act(b.id, act);
  }
  // a black creature may block the fear attacker
  const { g, a, b } = playing();
  const atk = put(g, a.id, 'Fear Test');
  const z = put(g, b.id, 'Fear Test');
  attackWith(g, a, atk, b);
  g.playerById(b.id).life = 2;
  const act = decide(g, b.id, () => 0.5);
  assert.deepEqual([act.type, act.uid], ['block', z]);
  g.act(b.id, act);
});

test('blocks the rules forbid: protection, skulk, landwalk; the bot keeps to the legal ones', () => {
  for (const [name, setup] of [['Knight Test', () => {}], ['Skulk Test', () => {}], ['Walker Test', (g, b) => lands(g, b.id, 'Island')]]) {
    const { g, a, b } = playing();
    const atk = put(g, a.id, name);
    const wall = put(g, b.id, 'Wall Test'); // white, power 0 (skulk: Hill Giant below)
    const giant = put(g, b.id, 'Hill Giant');
    setup(g, b);
    attackWith(g, a, atk, b);
    const bad = name === 'Skulk Test' ? giant : name === 'Knight Test' ? wall : giant;
    assert.throws(() => g.act(b.id, { type: 'block', uid: bad, attacker: atk }), new RegExp(name === 'Skulk Test' ? 'skulk' : name === 'Knight Test' ? 'protection' : 'islandwalk'), name);
    g.playerById(b.id).life = 1;
    const act = decide(g, b.id, () => 0.5);
    if (act.type === 'block') assert.notEqual(act.uid, bad, name);
    g.act(b.id, act);
  }
});

test('the bot pays an additional cost to discard with its cheapest card, and skips it with nothing to discard', () => {
  const { g, a } = playing();
  emptyHand(g, a.id);
  lands(g, a.id, 'Mountain', 'Mountain', 'Mountain');
  const hound = toHand(g, a.id, 'Hound Test');
  let act = decide(g, a.id, () => 0.5);
  assert.notEqual(act.uid, hound, 'no other card in hand: it does not cast the Hound');
  toHand(g, a.id, 'Hill Giant');
  const zap = toHand(g, a.id, 'Zap Test');
  act = decide(g, a.id, () => 0.5);
  assert.deepEqual([act.type, act.uid, act.discard], ['cast', hound, zap]);
  g.act(a.id, act);
});
