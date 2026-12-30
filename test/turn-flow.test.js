// End turn runs the end step; play carries on by itself through steps with nothing to do; and why a creature can't block.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';

const db = dbWith([
  ['Ender', '{W}', 'Enchantment', 'At the beginning of your end step, you gain 3 life.'],
  ['Morning Test', '{W}', 'Enchantment', 'At the beginning of your upkeep, you gain 1 life.'],
  ['Bear', '{W}', 'Creature — Bear', '', '2/2'],
  ['Bird', '{W}', 'Creature — Bird', 'Flying', '1/1', ['Flying']],
  ['Sneak', '{W}', 'Creature — Goblin', 'Menace', '2/1', ['Menace']],
  ['Zap', '{W}', 'Instant', 'Zap deals 3 damage to any target.'],
  ['Odd', '{W}', 'Creature — Weird', 'When Odd enters, sing a song about the third card from the left.', '1/1'],
]);
const { playing, put, toHand, zone, obj, throwsGame } = table({ Plains: 30, Ender: 5, 'Morning Test': 5, Bear: 5, Bird: 5, Sneak: 5, Zap: 5, Odd: 5 }, db);
// a table with auto-skip on and empty hands; the others stop at their upkeep, so their turns don't go by as well
function start(n = 2, opts = { skip: true }) {
  const x = playing(n, opts);
  for (const p of x.g.players) for (const u of [...zone(x.g, p.id, 'hand')]) x.g.act(p.id, { type: 'move', uid: u, to: 'library', index: -1 });
  for (const p of x.g.players.slice(1)) x.g.act(p.id, { type: 'stops', mine: ['upkeep'] });
  return x;
}
const fresh = (g) => { g.turn.byHand = null; };
const pass = (g) => { for (let i = 0; i < 20 && g.priority; i++) g.tick(g.priority.endsAt); };

test('End turn runs the end step: "at the beginning of your end step" happens, then the turn passes', () => {
  for (const skip of [true, false]) {
    const { g, a, b } = start(2, { skip });
    put(g, a.id, 'Ender');
    g.act(a.id, { type: 'endTurn' });
    assert.deepEqual([g.turn.active, g.turn.step, g.zones.stack.length], [a.id, 'end', 1]);
    pass(g);
    assert.equal(a.life, 23);
    assert.equal(g.turn.active, b.id, `and on to the next turn by itself (auto-skip ${skip ? 'on' : 'off'})`);
  }
});

test("End turn gives an opponent's end-step stop its window, and goes past your own stops", () => {
  const { g, a, b } = start();
  put(g, b.id, 'Plains'); toHand(g, b.id, 'Zap');
  g.act(a.id, { type: 'stops', mine: ['main2', 'end'] });
  g.act(a.id, { type: 'endTurn' });
  assert.deepEqual([g.turn.step, g.priority?.step, g.priority?.players], ['end', 'end', [b.id]]);
  g.act(b.id, { type: 'pass' });
  assert.equal(g.turn.active, b.id);
});

test('End turn with too many cards waits for the discard, after the end step', () => {
  const { g, a, b } = start();
  put(g, a.id, 'Ender');
  for (let i = 0; i < 9; i++) toHand(g, a.id, 'Plains');
  g.act(a.id, { type: 'endTurn' }); pass(g);
  assert.deepEqual([g.turn.step, g.stateFor(a.id).discard, a.life], ['cleanup', 2, 23]);
  g.act(a.id, { type: 'endTurn' });
  assert.equal(g.turn.active, a.id, 'still discarding');
  g.act(a.id, { type: 'discardToHand', uids: zone(g, a.id, 'hand').slice(0, 2) });
  assert.equal(g.turn.active, b.id);
});

test('your last play: the turn moves on by itself, to attackers when something can attack', () => {
  const { g, a, b } = start();
  const land = toHand(g, a.id, 'Plains'); fresh(g);
  g.act(a.id, { type: 'move', uid: land, to: 'battlefield' });
  assert.equal(g.turn.active, b.id, 'nothing left to do: the turn went by');
  const y = start();
  put(y.g, y.a.id, 'Bear'); const l2 = toHand(y.g, y.a.id, 'Plains'); fresh(y.g);
  y.g.act(y.a.id, { type: 'move', uid: l2, to: 'battlefield' });
  assert.deepEqual([y.g.turn.active, y.g.turn.step], [y.a.id, 'attackers']);
});

test('with something still to play, with auto-skip off, or on full control, play waits', () => {
  for (const [stops, more] of [[null, 'Bear'], [{ skip: false }, null], [{ full: true }, null]]) {
    const { g, a } = start();
    const land = toHand(g, a.id, 'Plains');
    if (more) toHand(g, a.id, more);
    if (stops) g.act(a.id, { type: 'stops', ...stops });
    fresh(g);
    g.act(a.id, { type: 'move', uid: land, to: 'battlefield' });
    assert.deepEqual([g.turn.active, g.turn.step], [a.id, 'main1']);
  }
});

test('an upkeep trigger resolves and the turn goes on to the main phase', () => {
  const { g, a, b } = start();
  g.act(b.id, { type: 'stops', mine: [] });
  put(g, b.id, 'Morning Test'); put(g, b.id, 'Plains'); toHand(g, b.id, 'Bear');
  g.act(a.id, { type: 'endTurn' });
  assert.deepEqual([g.turn.active, g.turn.step], [b.id, 'upkeep']);
  pass(g);
  assert.deepEqual([b.life, g.turn.active, g.turn.step], [21, b.id, 'main1']);
});

test('by hand: play stays where it is, and after a card the table has to carry out itself', () => {
  const { g, a } = start();
  put(g, a.id, 'Plains'); const odd = toHand(g, a.id, 'Odd'); fresh(g);
  g.act(a.id, { type: 'cast', uid: odd }); pass(g);
  assert.deepEqual([g.turn.active, g.turn.step], [a.id, 'main1'], 'its text is still to be done by hand');
  g.act(a.id, { type: 'life', pid: a.id, delta: 1 });
  assert.equal(g.turn.step, 'main1');
});

// a attacks b (and c) with the named creatures, blocks still to come
function attack(x, list) {
  const { g, a } = x;
  const uids = list.map(([name, d]) => [put(g, a.id, name), d]);
  g.act(a.id, { type: 'nextStep', to: 'attackers' });
  for (const [u, d] of uids) g.act(a.id, { type: 'attack', uid: u, target: d.id });
  g.act(a.id, { type: 'declareAttackers' });
  return uids.map(([u]) => u);
}

test('why a creature can\'t block: by attacker, or altogether; only the defender is told', () => {
  const x = start(2, { skip: false }), { g, a, b } = x;
  const bear = put(g, b.id, 'Bear'), bird = put(g, b.id, 'Bird'), tired = put(g, b.id, 'Bear');
  g.act(b.id, { type: 'tap', uid: tired, tapped: true });
  const [flyer, ground] = attack(x, [['Bird', b], ['Bear', b]]);
  const m = g.stateFor(b.id).mana;
  assert.deepEqual(m.blocks, { [bear]: [ground], [bird]: [flyer, ground] });
  assert.deepEqual(m.blockWhy[bear], { by: { [flyer]: 'Bird has flying' } });
  assert.equal(m.blockWhy[bird], undefined);
  assert.equal(m.blockWhy[tired].why, 'it is tapped');
  assert.equal(g.stateFor(a.id).mana.blockWhy, null);
  throwsGame(() => g.act(b.id, { type: 'block', uid: bear, attacker: flyer }), /Bird has flying/);
  g.act(b.id, { type: 'declareBlockers' });
  assert.equal(g.stateFor(b.id).mana.blockWhy, null);
});

test('menace with one creature to block it: it says it takes two; with two it can be blocked', () => {
  for (const n of [1, 2]) {
    const x = start(2, { skip: false }), { g, b } = x;
    const mine = Array.from({ length: n }, () => put(g, b.id, 'Bear'));
    const [sneak] = attack(x, [['Sneak', b]]);
    const m = g.stateFor(b.id).mana;
    if (n === 1) { assert.deepEqual(m.blocks, {}); assert.match(m.blockWhy[mine[0]].why, /Sneak can only be blocked by two or more/); } else { assert.deepEqual(m.blocks, { [mine[0]]: [sneak], [mine[1]]: [sneak] }); assert.deepEqual(m.blockWhy, {}); }
  }
});

test('three players: you can block only what attacks you, and a defender with nothing that can is not asked', () => {
  const x = start(3), { g, b, c } = x;
  const bear = put(g, b.id, 'Bear'), cs = put(g, c.id, 'Bear');
  for (const p of g.players) g.act(p.id, { type: 'stops', skip: true });
  const [atB, atC] = attack(x, [['Bird', b], ['Bear', c]]);
  assert.ok(g.combat.blocksDone.includes(b.id), 'only the flyer attacks b, and the Bear can\'t block it');
  assert.deepEqual(g.combat.waiting ?? g.stateFor(c.id).combat.waiting, [c.id]);
  assert.deepEqual(g.stateFor(c.id).mana.blocks, { [cs]: [atC] });
  assert.equal(obj(g, bear).blocking ?? null, null); assert.ok(atB);
});
