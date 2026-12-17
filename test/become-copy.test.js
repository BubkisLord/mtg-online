// "This artifact becomes a copy of target creature until end of turn" (Mirage Mirror), "… until your next
// turn" (Shapesharer) and for good (Mirrorform): the permanent shows what it copies (name, type, P/T,
// abilities) and goes back to itself when the effect ends.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith, endTurn } from './helpers.js';
import { runEffect } from '../server/game/effects.js';
import { characteristics } from '../server/game/layers.js';

const db = dbWith([
  ['Mirror Test', '{2}', 'Artifact', ''],
  ['Giant Test', '{3}{G}', 'Creature — Giant', 'Trample', '5/5'],
]);
const { playing, put } = table({ 'Mirror Test': 2, 'Giant Test': 2, Forest: 30 }, db);
const copy = (g, pid, self, of, spec) => runEffect(g, { becomeCopy: spec, to: 'self', of: 'target' }, { controller: pid, source: self, targets: [of] });
const obj = (g, uid) => g.objects.get(uid);

test('becomes a copy until end of turn: it is the creature this turn, then itself again', () => {
  const { g, a, b } = playing();
  const mirror = put(g, a.id, 'Mirror Test');
  const giant = put(g, b.id, 'Giant Test');
  assert.match(copy(g, a.id, mirror, giant, { until: 'eot' }), /became a copy of Giant Test until end of turn/);
  const c = characteristics(g, obj(g, mirror));
  assert.equal(c.name, 'Giant Test');
  assert.ok(c.creature);
  assert.deepEqual([c.power, c.toughness], [5, 5]);
  assert.deepEqual([...c.keywords], [...characteristics(g, obj(g, giant)).keywords], 'its abilities too');
  assert.equal(obj(g, mirror).controller, a.id, 'it stays yours');
  endTurn(g, g.turn.active);
  const after = characteristics(g, obj(g, mirror));
  assert.equal(after.name, 'Mirror Test');
  assert.ok(!after.creature);
});

test('until your next turn, and for good; the exceptions (P/T, keywords) apply', () => {
  const { g, a, b } = playing();
  const m1 = put(g, a.id, 'Mirror Test');
  const m2 = put(g, a.id, 'Mirror Test');
  const giant = put(g, b.id, 'Giant Test');
  copy(g, a.id, m1, giant, { until: 'yourTurn', pt: [4, 3], keywords: ['flying'] });
  copy(g, a.id, m2, giant, null);
  const c = characteristics(g, obj(g, m1));
  assert.deepEqual([c.name, c.power, c.toughness], ['Giant Test', 4, 3]);
  assert.ok(c.keywords.has('flying'));
  for (let i = 0; i < 2 && g.turn.active !== a.id; i++) endTurn(g, g.turn.active);
  if (g.turn.active === a.id) { endTurn(g, a.id); for (let i = 0; i < 3 && g.turn.active !== a.id; i++) endTurn(g, g.turn.active); }
  assert.equal(characteristics(g, obj(g, m1)).name, 'Mirror Test', 'back to itself on its controller\'s next turn');
  assert.equal(characteristics(g, obj(g, m2)).name, 'Giant Test', 'a lasting copy stays');
});
