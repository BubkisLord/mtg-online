// Faults the bot games with the most-played cards turned up (30 Dec 2026).
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { widenTable } from './widen-table.js';
import { decide } from '../server/game/bot.js';
import { cantBlock } from '../server/game/combat.js';

const { start } = widenTable([
  ['Bothersome Quasit', '{2}{R}', 'Creature — Demon', "Menace\nGoaded creatures your opponents control can't block.\nWhenever you cast a noncreature spell, goad target creature an opponent controls.", '3/2', ['Menace', 'Goad']],
  ['Out of the Way', '{3}{U}', 'Instant', "This spell costs {2} less to cast if it targets a green permanent.\nReturn target nonland permanent an opponent controls to its owner's hand. Draw a card."],
  ['Mystical Dispute', '{2}{U}', 'Instant', 'This spell costs {2} less to cast if it targets a blue spell.\nCounter target spell unless its controller pays {3}.'],
  ['Lost in the Mist', '{2}{U}{U}', 'Instant', "Counter target spell. Return target permanent to its owner's hand."],
  ['Essence Capture', '{U}{U}', 'Instant', 'Counter target creature spell. Put a +1/+1 counter on up to one target creature you control.'],
  ['Lethal Protection', '{3}{B}', 'Sorcery', 'Destroy target creature. Return up to one target creature card from your graveyard to your hand.'],
  ['Must Goblin', '{R}', 'Creature — Goblin', 'This creature attacks each combat if able.', '1/1'],
  ['Toll Test', '{2}{W}', 'Enchantment', "Creatures can't attack you unless their controller pays {2} for each creature they control that's attacking you."],
]);

test('Bothersome Quasit: only goaded creatures can’t block, and asking doesn’t go round for ever', () => {
  const x = start(['Bothersome Quasit', 'Study']), { a, b } = x, q = x.on(a, 'Bothersome Quasit'), c = x.on(b, 'Bear'), d = x.on(b, 'Bear');
  assert.ok(!cantBlock(x.g, x.o(c), x.o(q))); x.play(a, 'Study'); if (x.g.choices.length) x.say(c);
  assert.ok(cantBlock(x.g, x.o(c), x.o(q))); assert.ok(!cantBlock(x.g, x.o(d), x.o(q)));
});
test('the bot casts Lethal Protection at one creature when its two picks don’t fit the two targets, never its own', () => {
  const x = start(['Lethal Protection']), { a, b } = x;
  for (const u of [...x.mine(a, 'hand')]) x.g.act(a.id, { type: 'move', uid: u, to: 'library' });
  x.on(a, 'Bear'); x.on(b, 'Bear'); const u = x.toHand(x.g, a.id, 'Lethal Protection'); a.landsPlayed = 1;
  let act; for (let i = 0; i < 6 && act?.type !== 'cast'; i++) { act = decide(x.g, a.id, () => 0.5); if (act?.type !== 'cast') { x.g.act(a.id, { type: 'nextStep' }); x.s(); } }
  assert.equal(act?.uid, u); assert.equal(act.targets.length, 1); assert.equal(x.o(act.targets[0]).controller, b.id); x.g.act(a.id, act); x.s(); assert.equal(x.mine(b, 'graveyard').length, 1);
});
test('Out of the Way with two lands: the bot aims at the green creature it can pay for, not the bigger red one', () => {
  const x = start(['Out of the Way', 'Giant', 'Elf Mite'], { lands: 2 }), { a, b } = x;
  for (const u of [...x.mine(a, 'hand')]) x.g.act(a.id, { type: 'move', uid: u, to: 'library' });
  x.on(b, 'Giant'); const elf = x.on(b, 'Elf Mite'), u = x.toHand(x.g, a.id, 'Out of the Way'); a.landsPlayed = 1;
  const act = decide(x.g, a.id, () => 0.5);
  assert.deepEqual([act.type, act.uid, act.targets], ['cast', u, [elf]]); x.g.act(a.id, act); x.s(); assert.ok(!x.g.zones.battlefield.includes(elf));
});
test('Mystical Dispute with one land left can answer only the blue spell', () => {
  const x = start(['Mystical Dispute', 'Blue Bird'], { lands: 2 }), { g, a, b } = x;
  x.toHand(g, b.id, 'Mystical Dispute');
  x.cast(g, a.id, 'Blue Bird'); const blue = g.zones.stack.at(-1);
  assert.deepEqual(g.stateFor(b.id).mana.responses.find((r) => r.name === 'Mystical Dispute')?.targets, [blue]);
  x.cast(g, b.id, 'Bolt', { targets: [a.id] }); assert.equal(g.zones.stack.length, 2);
  assert.deepEqual(g.stateFor(b.id).mana.responses.find((r) => r.name === 'Mystical Dispute')?.targets, [blue]);
});
test('Lost in the Mist, Essence Capture: the Counter button gets the spells and the other target apart, and the bot names both', () => {
  for (const [name, board, aimed] of [['Lost in the Mist', (x) => [x.on(x.a, 'Giant'), x.on(x.b, 'Bear')], 0], ['Essence Capture', (x) => [x.on(x.a, 'Giant'), x.on(x.b, 'Bear')], 1]]) {
    const x = start([name, 'Blue Bird', 'Giant']), { g, a, b } = x, both = board(x); x.toHand(g, b.id, name);
    x.cast(g, a.id, 'Blue Bird'); const bird = g.zones.stack.at(-1), r = g.stateFor(b.id).mana.responses.find((q) => q.name === name); // one entry for all copies in hand
    assert.deepEqual(r.targets, [bird], name); assert.ok(r.second.legal.includes(both[aimed])); assert.equal(r.second.upTo, !!aimed);
    const act = decide(g, b.id, () => 0.5); assert.deepEqual([act.uid, act.targets?.[0]], [r.uid, bird], name);
    if (aimed) assert.equal(act.targets[1], both[1]); else assert.equal(x.o(act.targets[1]).controller, a.id);
    g.act(b.id, act); x.s(); assert.ok(!g.zones.battlefield.includes(bird)); if (aimed) assert.equal(x.plus(both[1]), 1);
  }
});
// Goblin Rabblemaster against Ghostly Prison (the nightly games of 1 and 2 Jan 2027)
test('creatures that must attack: taken back from a player whose toll the bot can’t pay, they go at one who asks none', () => {
  const x = start(['Must Goblin', 'Toll Test'], { lands: 0, n: 3 }), { g, a, b, c } = x;
  const goblins = [x.on(a, 'Must Goblin'), x.on(a, 'Must Goblin')]; x.on(b, 'Toll Test');
  b.life = 40; c.life = 20; // b is the one it goes for first
  for (let i = 0; i < 6 && g.turn.step !== 'attackers'; i++) { g.act(a.id, { type: 'nextStep', to: 'attackers' }); x.s(); }
  const sent = [];
  for (let i = 0; i < 20 && g.turn.step === 'attackers' && !g.combat.declared; i++) { const m = decide(g, a.id, () => 0.5); if (m.type === 'attack') sent.push(m.target); g.act(a.id, m); }
  assert.equal(sent[0], b.id); assert.deepEqual(goblins.map((u) => x.o(u).attacking), [c.id, c.id]);
});
