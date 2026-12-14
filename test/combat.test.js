// Combat: declaring attackers and blockers with the rules checked, combat damage worked out by the
// engine or assigned by hand, adjusting it until the damage step ends, and deaths and losses after.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Game, GameError } from '../server/game/engine.js';
import { autoDamage } from '../server/game/combat.js';
import { fixtureDb, deckOf, endTurn } from './helpers.js';

const db = fixtureDb();
const DECK = { Mountain: 30, 'Llanowar Elves': 10, 'Serra Angel': 20 };

function playing({ mode = '1v1', n = mode === '1v1' ? 2 : 3 } = {}) {
  const g = new Game('TEST', { db });
  g.setOption('mode', mode);
  const byPid = {};
  for (let i = 0; i < n; i++) {
    const p = g.addPlayer(`P${i}`, { account: `p${i}` });
    const d = deckOf(db, `deck-${i}`, DECK);
    g.chooseDeck(p.id, d); g.setReady(p.id, true);
    byPid[p.id] = d;
  }
  g.start(byPid);
  for (const p of g.players) g.act(p.id, { type: 'keep' });
  for (const p of g.players) g.act(p.id, { type: 'stops', skip: false }); // one prompt at a time here
  return { g, a: g.players[0], b: g.players[1], c: g.players[2] };
}
const obj = (g, uid) => g.objects.get(uid);
const throwsGame = (fn, re) => assert.throws(fn, (e) => e instanceof GameError && (!re || re.test(e.message)));
// A creature token: not summoning sick unless asked, with until-end-of-turn keywords.
function creature(g, pid, [p, t], { keywords = [], sick = false, name = `C${p}${t}` } = {}) {
  g.act(pid, { type: 'token', name, pt: [String(p), String(t)] });
  const uid = g.zones.battlefield.at(-1);
  obj(g, uid).summoningSick = sick;
  if (keywords.length) g.act(pid, { type: 'pt', uid, pt: [p, t], keywords });
  return uid;
}
const toAttackers = (g, a) => g.act(a.id, { type: 'nextStep', to: 'attackers' });
const attack = (g, a, uid, t) => g.act(a.id, { type: 'attack', uid, target: t.id });
const declare = (g, a) => g.act(a.id, { type: 'declareAttackers' });

test('attackers: summoning sickness, haste, tapped creatures and defender are checked; force skips the checks', () => {
  const { g, a, b } = playing();
  const sick = creature(g, a.id, [2, 2], { sick: true });
  const hasty = creature(g, a.id, [2, 2], { sick: true, keywords: ['Haste'] });
  const wall = creature(g, a.id, [0, 4], { keywords: ['Defender'] });
  throwsGame(() => attack(g, a, hasty, b), /declare attackers step/);
  toAttackers(g, a);
  assert.equal(g.turn.step, 'attackers');
  assert.ok(g.combat && !g.combat.declared);
  throwsGame(() => attack(g, a, sick, b), /summoning sickness/);
  throwsGame(() => attack(g, a, wall, b), /defender/);
  throwsGame(() => g.act(a.id, { type: 'attack', uid: hasty, target: a.id }), /controller/);
  throwsGame(() => g.act(b.id, { type: 'attack', uid: hasty, target: b.id }), /own creatures/);
  attack(g, a, hasty, b);
  assert.equal(obj(g, hasty).attacking, b.id);
  g.act(a.id, { type: 'attack', uid: sick, target: b.id, force: true });
  assert.match(g.events.at(-1).text, /ignoring the rules/);
  g.act(a.id, { type: 'attack', uid: sick, target: null });
  assert.equal(obj(g, sick).attacking, null);
});

test('declaring attackers taps them (not with vigilance) and moves to blockers; no attackers skips to end of combat', () => {
  const { g, a, b } = playing();
  const x = creature(g, a.id, [2, 2]);
  const v = creature(g, a.id, [2, 2], { keywords: ['Vigilance'] });
  toAttackers(g, a);
  attack(g, a, x, b); attack(g, a, v, b);
  declare(g, a);
  assert.equal(g.turn.step, 'blockers');
  assert.equal(obj(g, x).tapped, true);
  assert.equal(obj(g, v).tapped, false);
  assert.deepEqual(g.combat.defenders, [b.id]);
  throwsGame(() => attack(g, a, x, b), /already been declared|declare attackers step/);

  const { g: g2, a: a2 } = playing();
  creature(g2, a2.id, [2, 2]);
  toAttackers(g2, a2);
  const steps = g2.events.length;
  declare(g2, a2);
  assert.equal(g2.turn.step, 'endCombat', 'rule 508.8: blockers and damage are skipped');
  assert.ok(!g2.events.slice(steps).some((e) => e.type === 'step' && ['blockers', 'damage'].includes(e.step)));
  assert.equal(g2.combat, null);
});

test('Next step does what combat is waiting for: declares attackers, then deals damage once blocks are in', () => {
  const { g, a, b } = playing();
  const x = creature(g, a.id, [3, 3]);
  toAttackers(g, a);
  attack(g, a, x, b);
  g.act(a.id, { type: 'nextStep' });
  assert.equal(g.turn.step, 'blockers');
  throwsGame(() => g.act(a.id, { type: 'nextStep' }), new RegExp(`Waiting for ${b.name}`));
  throwsGame(() => g.act(a.id, { type: 'combatDamage' }), new RegExp(`Waiting for ${b.name}`));
  g.act(b.id, { type: 'declareBlockers' });
  g.act(a.id, { type: 'nextStep' });
  assert.equal(g.turn.step, 'damage');
  assert.equal(b.life, 17);
  assert.equal(g.combat.damage.mode, 'auto');
});

test('blocks: only defenders, only their untapped creatures; flying needs flying or reach; menace needs two', () => {
  const { g, a, b } = playing();
  const flier = creature(g, a.id, [2, 2], { keywords: ['Flying'] });
  const brute = creature(g, a.id, [3, 3], { keywords: ['Menace'] });
  const ground = creature(g, b.id, [2, 2]);
  const reach = creature(g, b.id, [1, 3], { keywords: ['Reach'] });
  const tapped = creature(g, b.id, [5, 5]);
  obj(g, tapped).tapped = true;
  toAttackers(g, a);
  attack(g, a, flier, b); attack(g, a, brute, b);
  throwsGame(() => g.act(b.id, { type: 'block', uid: ground, attacker: brute }), /declare blockers step/);
  declare(g, a);
  throwsGame(() => g.act(a.id, { type: 'block', uid: flier, attacker: brute }), /own creatures|Nothing is attacking/);
  throwsGame(() => g.act(b.id, { type: 'block', uid: ground, attacker: flier }), /flying/);
  throwsGame(() => g.act(b.id, { type: 'block', uid: tapped, attacker: brute }), /tapped/);
  g.act(b.id, { type: 'block', uid: reach, attacker: flier });
  g.act(b.id, { type: 'block', uid: ground, attacker: brute });
  throwsGame(() => g.act(b.id, { type: 'declareBlockers' }), /menace/);
  g.act(b.id, { type: 'block', uid: ground, attacker: null });
  g.act(b.id, { type: 'declareBlockers' });
  assert.equal(obj(g, flier).blocked, true);
  assert.equal(obj(g, brute).blocked, false);
  throwsGame(() => g.act(b.id, { type: 'block', uid: ground, attacker: brute }), /already declared/);
  g.act(a.id, { type: 'combatDamage' });
  assert.equal(b.life, 17, 'the unblocked menace creature hits');
  assert.equal(obj(g, reach).damage, 2);
  assert.equal(obj(g, flier).damage, 1);
});

test('damage: first strike kills first, trample carries over, deathtouch makes 1 lethal, lifelink gains', () => {
  const { g, a, b } = playing();
  const fs = creature(g, a.id, [2, 2], { keywords: ['First strike'] });
  const tr = creature(g, a.id, [5, 5], { keywords: ['Trample', 'Lifelink'] });
  const dt = creature(g, a.id, [1, 1], { keywords: ['Deathtouch'] });
  const b1 = creature(g, b.id, [2, 2]);
  const b2 = creature(g, b.id, [2, 2]);
  const b3 = creature(g, b.id, [6, 6]);
  toAttackers(g, a);
  for (const x of [fs, tr, dt]) attack(g, a, x, b);
  declare(g, a);
  g.act(b.id, { type: 'block', uid: b1, attacker: fs });
  g.act(b.id, { type: 'block', uid: b2, attacker: tr });
  g.act(b.id, { type: 'block', uid: b3, attacker: dt });
  g.act(b.id, { type: 'declareBlockers' });
  const d = autoDamage(g);
  assert.equal(d.creatures[b1], 2);
  assert.equal(d.creatures[fs], undefined, 'the blocker died to first strike before dealing damage');
  assert.equal(d.creatures[b2], 2);
  assert.equal(d.players[b.id], 3, 'trample: lethal to the blocker, the rest to the player');
  assert.equal(d.creatures[b3], 1);
  assert.deepEqual(d.deathtouch, [b3]);
  g.act(a.id, { type: 'combatDamage' });
  assert.equal(b.life, 17);
  assert.equal(a.life, 25, 'lifelink: 2 to the blocker and 3 to the player');
  g.act(a.id, { type: 'nextStep' });
  for (const uid of [b1, b2, b3, dt]) assert.equal(g.objects.has(uid), false, 'lethal damage (or deathtouch) kills when the step ends');
  assert.ok(g.objects.has(fs) && g.objects.has(tr));
  assert.equal(g.turn.step, 'main2', 'end of combat passes by itself (no stop there)');
  assert.equal(g.combat, null);
});

test('adjusting: anyone may change the damage until the step ends; life and damage move by the difference', () => {
  const { g, a, b } = playing();
  const x = creature(g, a.id, [3, 3]);
  const y = creature(g, b.id, [2, 2]);
  const z = creature(g, a.id, [4, 4]);
  toAttackers(g, a);
  attack(g, a, x, b); attack(g, a, z, b);
  declare(g, a);
  g.act(b.id, { type: 'block', uid: y, attacker: x });
  g.act(b.id, { type: 'declareBlockers' });
  g.act(a.id, { type: 'combatDamage' });
  assert.equal(b.life, 16);
  assert.equal(obj(g, y).damage, 3);
  g.act(b.id, { type: 'combatDamage', assign: { players: { [b.id]: 2 }, creatures: { [y]: 1, [x]: 2 } } });
  assert.equal(b.life, 18);
  assert.equal(obj(g, y).damage, 1);
  throwsGame(() => g.act(b.id, { type: 'combatDamage', assign: { players: { [b.id]: -1 } } }), /whole number/);
  throwsGame(() => g.act(b.id, { type: 'combatDamage', assign: { creatures: { nope: 1 } } }), /creatures on the battlefield/);
  throwsGame(() => g.act(b.id, { type: 'combatDamage' }), /Give the damage/);
  g.act(a.id, { type: 'nextStep' });
  assert.ok(g.objects.has(y), 'the adjustment saved it');
  assert.equal(g.turn.step, 'main2');
  throwsGame(() => g.act(b.id, { type: 'combatDamage', assign: { players: { [b.id]: 0 } } }), /no combat damage/);
});

test('combat damage is always worked out automatically; numbers sent with it adjust it afterwards', () => {
  const { g, a, b } = playing();
  const x = creature(g, a.id, [3, 3], { keywords: ['Lifelink'] });
  toAttackers(g, a);
  attack(g, a, x, b);
  declare(g, a);
  g.act(b.id, { type: 'declareBlockers' });
  throwsGame(() => g.act(b.id, { type: 'combatDamage', assign: { players: { [b.id]: 1 } } }), /attacking player/);
  throwsGame(() => g.act(a.id, { type: 'combatDamage', assign: { players: { [b.id]: -1 } } }), /whole number/);
  assert.equal(g.turn.step, 'blockers', 'a bad assignment deals nothing');
  g.act(a.id, { type: 'combatDamage', assign: { players: { [b.id]: 1 } } });
  assert.equal(b.life, 19, 'adjusted from the automatic 3 down to 1');
  assert.equal(a.life, 23, 'lifelink from the automatic numbers');
  assert.equal(g.combat.damage.mode, 'auto');
});

test('combat damage to 0 life ends the game at once, and the damage is final', () => {
  const { g, a, b } = playing();
  b.life = 3;
  const x = creature(g, a.id, [3, 3]);
  toAttackers(g, a);
  attack(g, a, x, b);
  declare(g, a);
  g.act(b.id, { type: 'declareBlockers' });
  g.act(a.id, { type: 'combatDamage' });
  assert.equal(g.phase, 'ended');
  assert.equal(g.winner, a.id);
  assert.equal(b.lossReason, 'life');
});

test('free-for-all: each attacked player blocks; a player out of the game drops out of the wait', () => {
  const { g, a, b, c } = playing({ mode: 'ffa' });
  const x = creature(g, a.id, [2, 2]);
  const y = creature(g, a.id, [2, 2]);
  c.life = 1;
  toAttackers(g, a);
  attack(g, a, x, b); attack(g, a, y, c);
  declare(g, a);
  assert.deepEqual(new Set(g.combat.defenders), new Set([b.id, c.id]));
  g.act(b.id, { type: 'declareBlockers' });
  throwsGame(() => g.act(a.id, { type: 'combatDamage' }), new RegExp(`Waiting for ${c.name} to`));
  g.act(c.id, { type: 'declareBlockers' });
  g.act(a.id, { type: 'combatDamage' });
  assert.equal(b.life, 18);
  assert.equal(c.lost, true, 'c is out; the game goes on');
  assert.equal(g.phase, 'playing');
  throwsGame(() => g.act(b.id, { type: 'combatDamage', assign: { players: { [b.id]: 0 } } }), /final/);
});

test('ending the turn in the damage step still kills creatures with lethal damage; a new turn has no combat', () => {
  const { g, a, b } = playing();
  const x = creature(g, a.id, [2, 2]);
  const y = creature(g, b.id, [2, 2]);
  toAttackers(g, a);
  attack(g, a, x, b);
  declare(g, a);
  g.act(b.id, { type: 'block', uid: y, attacker: x });
  g.act(b.id, { type: 'declareBlockers' });
  g.act(a.id, { type: 'combatDamage' });
  endTurn(g, a.id);
  assert.equal(g.objects.has(x), false);
  assert.equal(g.objects.has(y), false);
  assert.equal(g.combat, null);
  assert.equal(g.turn.active, b.id);
});

test('the state sent to clients carries the combat, and a save with a combat in it loads', () => {
  const { g, a, b } = playing();
  const x = creature(g, a.id, [2, 2]);
  toAttackers(g, a);
  attack(g, a, x, b);
  declare(g, a);
  assert.equal(g.stateFor(b.id).combat.declared, true);
  const back = Game.fromJSON(JSON.parse(JSON.stringify(g)), { db });
  assert.deepEqual(back.combat, g.combat);
});
