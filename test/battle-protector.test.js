// A battle's protector (rule 310.11a): its controller picks the opponent who protects it, as it's cast
// or put onto the battlefield; with no pick (or a pick that isn't a living opponent), the next one in turn order.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';

const db = dbWith([
  ['Siege Test', '{2}{R}', 'Battle — Siege', '(As a Siege enters, choose an opponent to protect it. You and others can attack it. When it\'s defeated, exile it, then cast it transformed.)', '5'],
]);
const T = table({ 'Siege Test': 4, Mountain: 56 }, db);
const { playing, obj, put, toHand, resolveAll } = T;
const field = (g, name) => g.zones.battlefield.filter((u) => obj(g, u).card === T.ref(name));

test('put onto the battlefield, a battle is protected by the opponent its controller picked', () => {
  const { g, a, c } = playing(3);
  g.act(a.id, { type: 'move', uid: toHand(g, a.id, 'Siege Test'), to: 'battlefield', free: true, protector: c.id });
  assert.equal(obj(g, field(g, 'Siege Test')[0]).protector, c.id);
  assert.equal(g.events.findLast((e) => e.type === 'protector').text, `${c.name} protects Siege Test.`);
});

test('a pick that isn\'t a living opponent falls back to the next opponent in turn order', () => {
  const { g, a, b, c } = playing(3);
  g.act(a.id, { type: 'move', uid: toHand(g, a.id, 'Siege Test'), to: 'battlefield', free: true, protector: a.id });
  assert.equal(obj(g, field(g, 'Siege Test')[0]).protector, b.id);
  g.act(b.id, { type: 'concede' });
  g.act(a.id, { type: 'move', uid: toHand(g, a.id, 'Siege Test'), to: 'battlefield', free: true, protector: b.id });
  assert.equal(obj(g, field(g, 'Siege Test').at(-1)).protector, c.id);
});

test('cast, a battle keeps the protector picked as it was cast', () => {
  const { g, a, c } = playing(3);
  for (let i = 0; i < 3; i++) put(g, a.id, 'Mountain');
  const siege = toHand(g, a.id, 'Siege Test');
  g.act(a.id, { type: 'cast', uid: siege, protector: c.id });
  resolveAll(g);
  assert.equal(obj(g, field(g, 'Siege Test')[0]).protector, c.id);
});
