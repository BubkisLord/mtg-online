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
  ['Lethal Protection', '{3}{B}', 'Sorcery', 'Destroy target creature. Return up to one target creature card from your graveyard to your hand.'],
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
  const u = x.toHand(g, b.id, 'Mystical Dispute');
  x.cast(g, a.id, 'Blue Bird'); const blue = g.zones.stack.at(-1);
  assert.deepEqual(g.stateFor(b.id).mana.responses.find((r) => r.uid === u)?.targets, [blue]);
  x.cast(g, b.id, 'Bolt', { targets: [a.id] }); assert.equal(g.zones.stack.length, 2);
  assert.deepEqual(g.stateFor(b.id).mana.responses.find((r) => r.uid === u)?.targets, [blue]);
});
