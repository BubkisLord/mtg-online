// Card templates, round B (19 Dec 2026): combat keywords with triggers (keywords.js): Exalted, Bushido,
// Flanking, Afflict, Afterlife and Toxic, the number after the keyword read from the card (triggers.js
// withKeywordN). The cards are real (test/fixtures/templates-b.json).
import './seed.js';
import fs from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { oracleFixture, FIXTURES, endTurn } from './helpers.js';
import { buildIndex } from '../server/scryfall/index.js';
import { CardDB } from '../server/scryfall/cards.js';
import { scriptStatus } from '../server/cards/status.js';
import { characteristics } from '../server/game/layers.js';

const CARDS = JSON.parse(fs.readFileSync(`${FIXTURES}/templates-b.json`, 'utf8'));
const db = new CardDB(buildIndex([...oracleFixture(), ...CARDS]));
const T = table({ ...Object.fromEntries(CARDS.map((c) => [c.name, 2])), 'Grizzly Bears': 6, 'Hill Giant': 4, Plains: 12, Swamp: 10, Island: 12, Mountain: 10, Forest: 6, Bonesplitter: 2 }, db);
const { playing, obj, put, resolveAll } = T;
const pass = (g) => { for (let i = 0; i < 20 && g.zones.stack.length; i++) for (const p of g.players) if (g.zones.stack.length) { try { g.act(p.id, { type: 'pass' }); } catch { /* */ } } };
const settle = (g) => { for (let i = 0; i < 4; i++) { resolveAll(g); pass(g); } resolveAll(g); };
const pt = (g, u) => { const c = characteristics(g, obj(g, u)); return [c.power, c.toughness]; };
const attack = (g, p, uids, at) => {
  g.act(p.id, { type: 'nextStep', to: 'attackers' });
  for (const uid of uids) g.act(p.id, { type: 'attack', uid, target: at });
  g.act(p.id, { type: 'declareAttackers' });
  settle(g);
};
const block = (g, p, pairs) => {
  for (const [uid, attacker] of pairs) g.act(p.id, { type: 'block', uid, attacker });
  g.act(p.id, { type: 'declareBlockers' });
  settle(g);
};

test('every card in round B is fully scripted', () => {
  for (const c of CARDS) assert.equal(scriptStatus(db.named(c.name)), 'full', c.name);
});

test('Exalted: a creature attacking alone gets +1/+1; two attackers get nothing', () => {
  const { g, a, b } = playing();
  put(g, a.id, 'Akrasan Squire');
  const bear = put(g, a.id, 'Grizzly Bears');
  attack(g, a, [bear], b.id);
  assert.deepEqual(pt(g, bear), [3, 3]);
  const { g: g2, a: a2, b: b2 } = playing();
  const sq = put(g2, a2.id, 'Akrasan Squire');
  const bear2 = put(g2, a2.id, 'Grizzly Bears');
  attack(g2, a2, [bear2, sq], b2.id);
  assert.deepEqual(pt(g2, bear2), [2, 2], 'not alone');
});

test('Bushido 1: +1/+1 when it becomes blocked, once however many block it, and when it blocks', () => {
  const { g, a, b } = playing();
  const ks = put(g, a.id, 'Kitsune Blademaster');
  const b1 = put(g, b.id, 'Grizzly Bears'), b2 = put(g, b.id, 'Grizzly Bears');
  attack(g, a, [ks], b.id);
  block(g, b, [[b1, ks], [b2, ks]]);
  assert.deepEqual(pt(g, ks), [3, 3], 'once, not per blocker');
  const { g: g2, a: a2, b: b2p } = playing();
  const ks2 = put(g2, b2p.id, 'Kitsune Blademaster');
  const bear = put(g2, a2.id, 'Grizzly Bears');
  attack(g2, a2, [bear], b2p.id);
  block(g2, b2p, [[ks2, bear]]);
  assert.deepEqual(pt(g2, ks2), [3, 3], 'as it blocks');
});

test('Flanking: a blocker without flanking gets -1/-1', () => {
  const { g, a, b } = playing();
  const cav = put(g, a.id, 'Benalish Cavalry');
  const bear = put(g, b.id, 'Grizzly Bears');
  attack(g, a, [cav], b.id);
  block(g, b, [[bear, cav]]);
  assert.deepEqual(pt(g, bear), [1, 1]);
});

test('Afflict 3: the defending player loses 3 life when it becomes blocked', () => {
  const { g, a, b } = playing();
  const am = put(g, a.id, 'Ammit Eternal');
  const bear = put(g, b.id, 'Grizzly Bears');
  attack(g, a, [am], b.id);
  const life = g.playerById(b.id).life;
  block(g, b, [[bear, am]]);
  assert.equal(g.playerById(b.id).life, life - 3);
});

test('Afterlife 2: two flying Spirits when it dies', () => {
  const { g, a } = playing();
  const m = put(g, a.id, 'Ministrant of Obligation');
  g.act(a.id, { type: 'move', uid: m, to: 'graveyard' });
  settle(g);
  const spirits = T.tokens(g, 'Spirit');
  assert.equal(spirits.length, 2);
  assert.ok(spirits.every((s) => characteristics(g, s).keywords.has?.('flying') ?? characteristics(g, s).keywords.includes('flying')));
});

test('Toxic 1: a poison counter with its combat damage', () => {
  const { g, a, b } = playing();
  const rat = put(g, a.id, 'Blightbelly Rat');
  attack(g, a, [rat], b.id);
  g.act(b.id, { type: 'declareBlockers' });
  g.act(a.id, { type: 'combatDamage' });
  settle(g);
  assert.equal(g.playerById(b.id).poison, 1);
});

test('Ammit Eternal: combat damage to a player removes its -1/-1 counters', () => {
  const { g, a, b } = playing();
  const am = put(g, a.id, 'Ammit Eternal');
  obj(g, am).counters['-1/-1'] = 2;
  attack(g, a, [am], b.id);
  g.act(b.id, { type: 'declareBlockers' });
  g.act(a.id, { type: 'combatDamage' });
  settle(g);
  assert.ok(!obj(g, am).counters['-1/-1']);
});

// ── Kicker: "If this creature was kicked, it enters with …", "If this spell was kicked, (instead) …" ──
const lands = (g, pid, name, n) => { for (let i = 0; i < n; i++) put(g, pid, name); };
const cast = (g, pid, name, extra = {}) => { T.cast(g, pid, name, extra); settle(g); return g.zones.battlefield.findLast((u) => g.cardName(obj(g, u)) === name); };

test('Academy Drake: two +1/+1 counters only when kicked', () => {
  const { g, a } = playing();
  lands(g, a.id, 'Island', 10);
  const plain = cast(g, a.id, 'Academy Drake');
  assert.ok(!obj(g, plain).counters['+1/+1']);
  const kicked = cast(g, a.id, 'Academy Drake', { kicked: true });
  assert.equal(obj(g, kicked).counters['+1/+1'], 2);
});

test('Benalish Lancer: kicked, it enters with two counters and first strike', () => {
  const { g, a } = playing();
  lands(g, a.id, 'Plains', 6);
  const u = cast(g, a.id, 'Benalish Lancer', { kicked: true });
  assert.equal(obj(g, u).counters['+1/+1'], 2);
  assert.ok(characteristics(g, obj(g, u)).keywords.has('first strike'));
});

test('Bold Defense: +1/+1, or kicked instead +2/+2 and first strike', () => {
  const { g, a } = playing();
  const bear = put(g, a.id, 'Grizzly Bears');
  lands(g, a.id, 'Plains', 3);
  cast(g, a.id, 'Bold Defense');
  assert.deepEqual(pt(g, bear), [3, 3], 'unkicked');
  const { g: g2, a: a2 } = playing();
  const bear2 = put(g2, a2.id, 'Grizzly Bears');
  lands(g2, a2.id, 'Plains', 7);
  cast(g2, a2.id, 'Bold Defense', { kicked: true });
  assert.deepEqual(pt(g2, bear2), [4, 4], 'kicked: instead, not as well');
  assert.ok(characteristics(g2, obj(g2, bear2)).keywords.has('first strike'));
});

test('Colossal Growth: kicked, the same target gets +4/+4, trample and haste instead', () => {
  const { g, a } = playing();
  const bear = put(g, a.id, 'Grizzly Bears');
  lands(g, a.id, 'Forest', 2); lands(g, a.id, 'Mountain', 1);
  cast(g, a.id, 'Colossal Growth', { kicked: true, targets: [bear] });
  assert.deepEqual(pt(g, bear), [6, 6]);
  assert.ok(characteristics(g, obj(g, bear)).keywords.has('trample'));
});

test('Dismantling Blow: destroys an artifact, and kicked it also draws two', () => {
  const { g, a, b } = playing();
  lands(g, a.id, 'Plains', 3); lands(g, a.id, 'Island', 3);
  const bs = put(g, b.id, 'Bonesplitter');
  const blow = T.toHand(g, a.id, 'Dismantling Blow');
  const before = g.zones.byPlayer[a.id].hand.length;
  cast(g, a.id, 'Dismantling Blow', { uid: blow, kicked: true, targets: [bs] });
  assert.ok(!g.zones.battlefield.includes(bs), 'destroyed');
  assert.equal(g.zones.byPlayer[a.id].hand.length, before - 1 + 2, 'cast it, drew two');
});

test('Cinderclasm: 1 damage to each creature, or 2 instead when kicked', () => {
  const { g, a, b } = playing();
  const bear = put(g, b.id, 'Grizzly Bears');
  lands(g, a.id, 'Mountain', 3);
  cast(g, a.id, 'Cinderclasm');
  assert.ok(g.zones.battlefield.includes(bear), 'a 2/2 lives through 1 damage');
  const { g: g2, a: a2, b: b2 } = playing();
  const bear2 = put(g2, b2.id, 'Grizzly Bears');
  lands(g2, a2.id, 'Mountain', 3);
  cast(g2, a2.id, 'Cinderclasm', { kicked: true });
  assert.ok(!g2.zones.battlefield.includes(bear2), '2 damage kills it');
});

// ── Unearth ──
test('Unearth: Dregscape Zombie returns with haste and is exiled at the end step', () => {
  const { g, a } = playing();
  put(g, a.id, 'Swamp');
  const z = T.toHand(g, a.id, 'Dregscape Zombie');
  g.act(a.id, { type: 'move', uid: z, to: 'graveyard' });
  const inYard = g.zones.byPlayer[a.id].graveyard.find((u) => g.cardName(obj(g, u)) === 'Dregscape Zombie');
  const i = T.abilities(g, a.id, inYard).findIndex((x) => /^Unearth/.test(x.text));
  assert.ok(i >= 0, 'offered from the graveyard');
  g.act(a.id, { type: 'activate', uid: inYard, index: i });
  settle(g);
  const back = g.zones.battlefield.find((u) => g.cardName(obj(g, u)) === 'Dregscape Zombie');
  assert.ok(back, 'on the battlefield');
  assert.ok(characteristics(g, obj(g, back)).keywords.has('haste'));
  g.act(a.id, { type: 'nextStep', to: 'end' });
  for (let k = 0; k < 12 && g.zones.battlefield.includes(back); k++) { if (g.priority) g.tick(g.priority.endsAt); else if (g.combat && !g.combat.declared) g.act(a.id, { type: 'declareAttackers' }); else g.act(a.id, { type: 'nextStep' }); }
  assert.ok(g.zones.exile.some((u) => g.cardName(obj(g, u)) === 'Dregscape Zombie'), 'exiled at the end step');
});

test('Unearth: a creature that would die is exiled instead', () => {
  const { g, a } = playing();
  put(g, a.id, 'Swamp');
  const z = T.toHand(g, a.id, 'Dregscape Zombie');
  g.act(a.id, { type: 'move', uid: z, to: 'graveyard' });
  const inYard = g.zones.byPlayer[a.id].graveyard.find((u) => g.cardName(obj(g, u)) === 'Dregscape Zombie');
  g.act(a.id, { type: 'activate', uid: inYard, index: T.abilities(g, a.id, inYard).findIndex((x) => /^Unearth/.test(x.text)) });
  settle(g);
  const back = g.zones.battlefield.find((u) => g.cardName(obj(g, u)) === 'Dregscape Zombie');
  g.act(a.id, { type: 'move', uid: back, to: 'graveyard' });
  assert.ok(!g.zones.byPlayer[a.id].graveyard.some((u) => g.cardName(obj(g, u)) === 'Dregscape Zombie'), 'not in the graveyard');
  assert.ok(g.zones.exile.some((u) => g.cardName(obj(g, u)) === 'Dregscape Zombie'), 'exiled');
});

// ── Madness ──
const discard = (g, pid, name) => { const u = T.toHand(g, pid, name); g.act(pid, { type: 'move', uid: u, to: 'graveyard' }); return g.zones.exile.find((x) => g.cardName(obj(g, x)) === name); };

test('Madness: a discarded Fiery Temper goes to exile and casts for {R}', () => {
  const { g, a, b } = playing();
  put(g, a.id, 'Mountain');
  const ft = discard(g, a.id, 'Fiery Temper');
  assert.ok(ft, 'discarded into exile');
  const face = g.stateFor(a.id).mana.castable[ft]?.[0];
  assert.equal(face?.alt, 'madness');
  assert.equal(face.cost, '{R}');
  const life = g.playerById(b.id).life;
  T.cast(g, a.id, 'Fiery Temper', { uid: ft, targets: [b.id] });
  settle(g);
  assert.equal(g.playerById(b.id).life, life - 3);
});

test('Madness: a creature casts at any time, even outside your main phase', () => {
  const { g, a } = playing();
  put(g, a.id, 'Forest'); put(g, a.id, 'Forest'); put(g, a.id, 'Forest');
  g.act(a.id, { type: 'nextStep', to: 'attackers' });
  const w = discard(g, a.id, 'Arrogant Wurm');
  T.cast(g, a.id, 'Arrogant Wurm', { uid: w });
  settle(g);
  assert.ok(g.zones.battlefield.some((u) => g.cardName(obj(g, u)) === 'Arrogant Wurm'));
});

test('Madness: not cast this turn, it goes to the graveyard', () => {
  const { g, a } = playing();
  discard(g, a.id, 'Fiery Temper');
  endTurn(g, a.id);
  assert.ok(g.zones.byPlayer[a.id].graveyard.some((u) => g.cardName(obj(g, u)) === 'Fiery Temper'));
  assert.ok(!g.zones.exile.some((u) => g.cardName(obj(g, u)) === 'Fiery Temper'));
});

// ── Suspend ──
const suspend = (g, pid, name) => {
  const u = T.toHand(g, pid, name);
  const i = T.abilities(g, pid, u).findIndex((x) => /^Suspend/.test(x.text));
  assert.ok(i >= 0, 'offered from the hand');
  g.act(pid, { type: 'activate', uid: u, index: i });
  return g.zones.exile.find((x) => g.cardName(obj(g, x)) === name);
};
const toUpkeep = (g, a, b, held = true) => { endTurn(g, a.id); endTurn(g, b.id); if (held) assert.equal(g.turn.step, 'upkeep', 'the upkeep waits for the suspended card'); };

test('Suspend 1: Rift Bolt exiled for {R}, then cast free in your next upkeep', () => {
  const { g, a, b } = playing();
  put(g, a.id, 'Mountain');
  const rb = suspend(g, a.id, 'Rift Bolt');
  assert.ok(rb, 'exiled');
  assert.equal(obj(g, rb).counters.time, 1);
  toUpkeep(g, a, b);
  assert.ok(!obj(g, rb).counters.time, 'the last counter came off');
  const life = g.playerById(b.id).life;
  T.cast(g, a.id, 'Rift Bolt', { uid: rb, targets: [b.id] });
  settle(g);
  assert.equal(g.playerById(b.id).life, life - 3, 'cast without paying');
});

test('Suspend 5: Durkwood Baloth loses a counter each of your upkeeps, then enters with haste', () => {
  const { g, a, b } = playing();
  put(g, a.id, 'Forest');
  const db0 = suspend(g, a.id, 'Durkwood Baloth');
  for (let i = 4; i >= 1; i--) { toUpkeep(g, a, b, false); assert.equal(obj(g, db0).counters.time, i); }
  toUpkeep(g, a, b);
  T.cast(g, a.id, 'Durkwood Baloth', { uid: db0 });
  settle(g);
  const baloth = g.zones.battlefield.find((u) => g.cardName(obj(g, u)) === 'Durkwood Baloth');
  assert.ok(baloth);
  assert.ok(characteristics(g, obj(g, baloth)).keywords.has('haste'));
});

test("Suspend waits for a sorcery's timing", () => {
  const { g, a, b } = playing();
  put(g, a.id, 'Mountain');
  const u = T.toHand(g, a.id, 'Rift Bolt');
  endTurn(g, a.id);
  const i = T.abilities(g, a.id, u).findIndex((x) => /^Suspend/.test(x.text));
  assert.throws(() => g.act(a.id, { type: 'activate', uid: u, index: i }));
  void b;
});

// ── Infect ──
test('Infect: Glistener Elf gives poison counters, not damage, and -1/-1 counters to creatures', () => {
  const { g, a, b } = playing();
  const elf = put(g, a.id, 'Glistener Elf');
  const life = g.playerById(b.id).life;
  attack(g, a, [elf], b.id);
  g.act(b.id, { type: 'declareBlockers' });
  g.act(a.id, { type: 'combatDamage' });
  settle(g);
  assert.equal(g.playerById(b.id).poison, 1);
  assert.equal(g.playerById(b.id).life, life, 'no life lost');
  const { g: g2, a: a2, b: b2 } = playing();
  const elf2 = put(g2, a2.id, 'Glistener Elf');
  const bear = put(g2, b2.id, 'Grizzly Bears');
  attack(g2, a2, [elf2], b2.id);
  block(g2, b2, [[bear, elf2]]);
  g2.act(a2.id, { type: 'combatDamage' });
  settle(g2);
  assert.equal(obj(g2, bear).counters['-1/-1'], 1, 'a -1/-1 counter, not damage');
  assert.ok(!obj(g2, bear).damage);
});

// ── Ninjutsu ──
test('Ninjutsu: an unblocked attacker goes back to hand and the Ninja attacks in its place', () => {
  const { g, a, b } = playing();
  const bear = put(g, a.id, 'Grizzly Bears');
  put(g, a.id, 'Island'); put(g, a.id, 'Island');
  const ninja = T.toHand(g, a.id, 'Ninja of the Deep Hours');
  attack(g, a, [bear], b.id);
  const i = T.abilities(g, a.id, ninja).findIndex((x) => /^Ninjutsu/.test(x.text));
  assert.ok(i >= 0);
  assert.throws(() => g.act(a.id, { type: 'activate', uid: ninja, index: i, targets: [bear] }), undefined, 'not before blockers are declared');
  g.act(b.id, { type: 'declareBlockers' });
  g.act(a.id, { type: 'activate', uid: ninja, index: i, targets: [bear] });
  settle(g);
  const n = g.zones.battlefield.find((u) => g.cardName(obj(g, u)) === 'Ninja of the Deep Hours');
  assert.ok(n, 'on the battlefield');
  assert.equal(obj(g, n).attacking, b.id);
  assert.ok(obj(g, n).tapped);
  assert.ok(g.zones.byPlayer[a.id].hand.some((u) => g.cardName(obj(g, u)) === 'Grizzly Bears'), 'the Bears back in hand');
  const hand = g.zones.byPlayer[a.id].hand.length;
  g.act(a.id, { type: 'combatDamage' });
  settle(g);
  assert.equal(g.zones.byPlayer[a.id].hand.length, hand + 1, 'its combat damage draws a card');
});
