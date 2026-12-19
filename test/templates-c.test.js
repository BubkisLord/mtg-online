// Card templates, round C (19 Dec 2026): ability-word conditions the drafter reads: Threshold ("seven or more
// cards in your graveyard"), Delirium (card types among them), Hellbent (no cards in hand), Morbid (a creature
// died this turn), Spell mastery. The cards are real (test/fixtures/templates-c.json).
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

const CARDS = JSON.parse(fs.readFileSync(`${FIXTURES}/templates-c.json`, 'utf8'));
const db = new CardDB(buildIndex([...oracleFixture(), ...CARDS]));
const T = table({ ...Object.fromEntries(CARDS.map((c) => [c.name, 2])), 'Grizzly Bears': 8, 'Lightning Bolt': 4, Bonesplitter: 2, Forest: 10, Swamp: 10, Mountain: 10, Plains: 8 }, db);
const { playing, obj, put, resolveAll } = T;
const pass = (g) => { for (let i = 0; i < 20 && g.zones.stack.length; i++) for (const p of g.players) if (g.zones.stack.length) { try { g.act(p.id, { type: 'pass' }); } catch { /* */ } } };
const settle = (g) => { for (let i = 0; i < 4; i++) { resolveAll(g); pass(g); } resolveAll(g); };
const pt = (g, u) => { const c = characteristics(g, obj(g, u)); return [c.power, c.toughness]; };
const toYard = (g, pid, name) => { const u = T.toHand(g, pid, name); g.act(pid, { type: 'move', uid: u, to: 'graveyard' }); };

test('every card in round C is fully scripted', () => {
  for (const c of CARDS) assert.equal(scriptStatus(db.named(c.name)), 'full', c.name);
});

test('Threshold: Anurid Barkripper gets +2/+2 with seven or more cards in your graveyard', () => {
  const { g, a } = playing();
  const ab = put(g, a.id, 'Anurid Barkripper');
  for (let i = 0; i < 6; i++) toYard(g, a.id, 'Forest');
  assert.deepEqual(pt(g, ab), [2, 2], 'six cards');
  toYard(g, a.id, 'Forest');
  assert.deepEqual(pt(g, ab), [4, 4], 'seven');
});

test('Delirium: Backwoods Survivalists counts card types, not cards', () => {
  const { g, a } = playing();
  const bs = put(g, a.id, 'Backwoods Survivalists');
  for (let i = 0; i < 5; i++) toYard(g, a.id, 'Forest');
  toYard(g, a.id, 'Grizzly Bears'); toYard(g, a.id, 'Lightning Bolt');
  assert.deepEqual(pt(g, bs), [4, 3], 'land, creature, instant: three types');
  toYard(g, a.id, 'Bonesplitter');
  assert.deepEqual(pt(g, bs), [5, 4], 'and an artifact: four');
  assert.ok(characteristics(g, obj(g, bs)).keywords.has('trample'));
});

test('Hellbent: Gobhobbler Rats gets +1/+0 with no cards in hand', () => {
  const { g, a } = playing();
  const r = put(g, a.id, 'Gobhobbler Rats');
  assert.deepEqual(pt(g, r), [2, 2], 'a hand of cards');
  for (const u of [...g.zones.byPlayer[a.id].hand]) g.act(a.id, { type: 'move', uid: u, to: 'graveyard' });
  assert.deepEqual(pt(g, r), [3, 2]);
});

test('Morbid: Wakedancer makes a Zombie only if a creature died this turn', () => {
  const { g, a } = playing();
  put(g, a.id, 'Wakedancer'); settle(g);
  assert.equal(T.tokens(g, 'Zombie').length, 0);
  const bear = put(g, a.id, 'Grizzly Bears');
  g.act(a.id, { type: 'move', uid: bear, to: 'graveyard' });
  put(g, a.id, 'Wakedancer'); settle(g);
  assert.equal(T.tokens(g, 'Zombie').length, 1);
});

// ── Buyback (paid like kicker: mana.js kickerOf) ──
test('Buyback: Searing Touch paid with buyback returns to your hand; without it, the graveyard', () => {
  const { g, a, b } = playing();
  for (let i = 0; i < 6; i++) put(g, a.id, 'Mountain');
  const st = T.toHand(g, a.id, 'Searing Touch');
  assert.ok(g.stateFor(a.id).mana.castable[st]?.[0]?.kicker?.buyback, 'offered as buyback');
  const life = g.playerById(b.id).life;
  T.cast(g, a.id, 'Searing Touch', { uid: st, kicked: true, targets: [b.id] });
  settle(g);
  assert.equal(g.playerById(b.id).life, life - 1);
  const back = g.zones.byPlayer[a.id].hand.find((u) => g.cardName(obj(g, u)) === 'Searing Touch');
  assert.ok(back, 'back in hand');
  T.cast(g, a.id, 'Searing Touch', { uid: back, targets: [b.id] });
  settle(g);
  assert.ok(g.zones.byPlayer[a.id].graveyard.some((u) => g.cardName(obj(g, u)) === 'Searing Touch'), 'no buyback: graveyard');
});

// ── Vanishing and Fading ──
const nextOwnTurn = (g, a, b) => { endTurn(g, a.id); endTurn(g, b.id); settle(g); };

test('Fading 3: Blastoderm loses a fade counter each upkeep and is sacrificed when none can come off', () => {
  const { g, a, b } = playing();
  const bd = put(g, a.id, 'Blastoderm');
  assert.equal(obj(g, bd).counters.fade, 3);
  for (const left of [2, 1, 0]) { nextOwnTurn(g, a, b); assert.equal(obj(g, bd).counters.fade || 0, left); }
  nextOwnTurn(g, a, b);
  assert.ok(!g.zones.battlefield.includes(bd), 'sacrificed on the fourth upkeep');
});

test('Vanishing 4: Calciderm is sacrificed as its last time counter comes off', () => {
  const { g, a, b } = playing();
  const cd = put(g, a.id, 'Calciderm');
  assert.equal(obj(g, cd).counters.time, 4);
  for (const left of [3, 2, 1]) { nextOwnTurn(g, a, b); assert.equal(obj(g, cd).counters.time, left); }
  nextOwnTurn(g, a, b);
  assert.ok(!g.zones.battlefield.includes(cd), 'sacrificed with the last one');
});

// ── Protection (protection.js): not targeted, damaged or blocked by what it names ──
test('Protection from red: Lightning Bolt can neither target Disciple of Law nor damage it', () => {
  const { g, a, b } = playing();
  const d = put(g, b.id, 'Disciple of Law');
  const bear = put(g, b.id, 'Grizzly Bears');
  put(g, a.id, 'Mountain');
  const bolt = T.toHand(g, a.id, 'Lightning Bolt');
  const legal = g.stateFor(a.id).mana.castable[bolt]?.[0]?.targets?.legal || [];
  assert.ok(!legal.includes(d), 'not a legal target');
  assert.ok(legal.includes(bear));
  assert.throws(() => T.cast(g, a.id, 'Lightning Bolt', { uid: bolt, targets: [d] }));
});

test('Protection from black: White Knight is not blocked by a black creature, and takes no damage from one', () => {
  const { g, a, b } = playing();
  const wk = put(g, a.id, 'White Knight');
  const rats = put(g, b.id, 'Gobhobbler Rats');
  g.act(a.id, { type: 'nextStep', to: 'attackers' });
  g.act(a.id, { type: 'attack', uid: wk, target: b.id });
  g.act(a.id, { type: 'declareAttackers' });
  settle(g);
  assert.throws(() => g.act(b.id, { type: 'block', uid: rats, attacker: wk }), /protection from black/);
});

test('Protection from black: White Knight blocks a black attacker and takes none of its damage', () => {
  const { g, a, b } = playing();
  endTurn(g, a.id);
  const wk = put(g, a.id, 'White Knight');
  const rats = put(g, b.id, 'Gobhobbler Rats');
  g.act(b.id, { type: 'nextStep', to: 'attackers' });
  g.act(b.id, { type: 'attack', uid: rats, target: a.id });
  g.act(b.id, { type: 'declareAttackers' });
  settle(g);
  g.act(a.id, { type: 'block', uid: wk, attacker: rats });
  g.act(a.id, { type: 'declareBlockers' });
  g.act(b.id, { type: 'combatDamage' });
  settle(g);
  assert.ok(g.zones.battlefield.includes(wk), 'alive');
  assert.ok(!obj(g, wk).damage, 'no damage marked');
});

// ── Evasion keywords the engine already read, now drafted as keywords: shadow, horsemanship, landwalk; Offspring ──
const attackWith = (g, p, u, at) => { g.act(p.id, { type: 'nextStep', to: 'attackers' }); g.act(p.id, { type: 'attack', uid: u, target: at }); g.act(p.id, { type: 'declareAttackers' }); settle(g); };

test('Shadow, horsemanship and swampwalk: blocked only as their rules allow', () => {
  for (const [name, why] of [['Dauthi Marauder', /shadow/], ['Shu Cavalry', /horsemanship/], ['Bog Raiders', /swampwalk/]]) {
    const { g, a, b } = playing();
    const atk = put(g, a.id, name);
    const bear = put(g, b.id, 'Grizzly Bears');
    put(g, b.id, 'Swamp');
    attackWith(g, a, atk, b.id);
    assert.throws(() => g.act(b.id, { type: 'block', uid: bear, attacker: atk }), why, name);
  }
});

test('Offspring: paid, Intrepid Rabbit also makes a 1/1 token copy of itself', () => {
  const { g, a } = playing();
  for (let i = 0; i < 4; i++) put(g, a.id, 'Plains');
  T.cast(g, a.id, 'Intrepid Rabbit', { kicked: true });
  for (let i = 0; i < 6; i++) { settle(g); const c = g.choices?.[0]; if (!c) break; g.act(c.pid, { type: 'choose', id: c.id, values: [c.options[0].value] }); }
  const copies = g.zones.battlefield.filter((u) => g.cardName(obj(g, u)).startsWith('Intrepid Rabbit'));
  assert.equal(copies.length, 2);
  const tok = copies.map((u) => obj(g, u)).find((o) => o.token);
  assert.ok(tok);
  assert.deepEqual(tok.token.pt, [1, 1], 'a 1/1');
});
