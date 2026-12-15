// Planeswalkers stand in their own column at the right of a seat's field, apart from the creatures.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { layoutSeat, buildRows } from '../public/table/field.js';

const card = (id, type) => ({ id, name: id, type, cost: '' });
const state = {
  cards: { b: card('b', 'Creature — Bear'), w: card('w', 'Legendary Planeswalker — Test'), w2: card('w2', 'Legendary Planeswalker — Other'), m: card('m', 'Basic Land — Mountain') },
  objects: {}, zones: { battlefield: [] },
};
for (const [uid, c] of [['u1', 'b'], ['u2', 'w'], ['u3', 'm'], ['u4', 'w2']]) { state.objects[uid] = { uid, card: c, face: 0, counters: {} }; state.zones.battlefield.push(uid); }

test('planeswalkers get their own row and sit at the right edge', () => {
  const { rows } = buildRows(state, state.zones.battlefield);
  assert.deepEqual(rows.walkers.map((g) => g.uids[0]), ['u2', 'u4']);
  assert.deepEqual(rows.front.map((g) => g.uids[0]), ['u1']);
  const rect = { x: 0, y: 0, w: 1000, h: 400 };
  const { placements, cw } = layoutSeat(state, rect, state.zones.battlefield, { cw: 120 });
  const at = (u) => placements.find((p) => p.uid === u);
  for (const u of ['u2', 'u4']) assert.ok(at(u).x + cw <= rect.w && at(u).x > rect.w - cw * 1.6, `${u} at the right`);
  assert.ok(at('u1').x + cw < at('u2').x, 'creatures stay left of the walkers');
  assert.ok(at('u4').y > at('u2').y, 'stacked top to bottom');
});
