// Power/toughness counters other than +1/+1 and -1/-1 (+2/+1, +1/+0, -0/-1 …): one spelling per kind,
// they change the creature's power and toughness (layer 7c), the view sends the new numbers, the
// client's own fallback agrees, and card text that puts one drafts.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { characteristics } from '../server/game/layers.js';
import { draftScript } from '../server/cards/drafter.js';
import { ptCounter, normCounterKind, counterPT } from '../public/counters.js';
import { effectivePT } from '../public/table/util.js';

const EXTRA = [
  ['Prod Test', '{R}', 'Instant', 'Put a +1/+0 counter on target creature.'],
  ['Wither Test', '{B}', 'Sorcery', 'Put two -0/-1 counters on target creature.'],
];
const db = dbWith(EXTRA);
const T = table({ 'Grizzly Bears': 10, 'Prod Test': 4, 'Wither Test': 4, Mountain: 16, Swamp: 16 }, db);
const { playing, obj, put, lands, cast, resolveAll } = T;
const pt = (g, uid) => { const c = characteristics(g, obj(g, uid)); return [c.power, c.toughness]; };

test('P/T counter kinds: parsing and one spelling', () => {
  assert.deepEqual(ptCounter('+2/+1'), [2, 1]);
  assert.deepEqual(ptCounter('-0/-1'), [0, -1]);
  assert.deepEqual(ptCounter('−1/−1'), [-1, -1], 'a typed minus sign');
  assert.deepEqual(ptCounter('+1/+1'), [1, 1]);
  assert.equal(ptCounter('charge'), null);
  assert.equal(ptCounter('loyalty'), null);
  assert.equal(normCounterKind('+2/+1 counter'), '+2/+1');
  assert.equal(normCounterKind(' +2 / +1 '), '+2/+1');
  assert.equal(normCounterKind('2/1'), '+2/+1', 'no sign means plus');
  assert.equal(normCounterKind('−0/−1'), '-0/-1', 'keeps -0');
  assert.equal(normCounterKind('Charge counters'), 'charge');
  assert.equal(normCounterKind('Poison'), 'poison');
  assert.deepEqual(counterPT({ '+1/+1': 2, '+2/+1': 1, '-0/-1': 3, charge: 4 }), [4, 0]);
  assert.deepEqual(counterPT(undefined), [0, 0]);
});

test('a +2/+1 counter added by hand changes power and toughness, and the view shows it', () => {
  const { g, a, b } = playing();
  const bear = put(g, a.id, 'Grizzly Bears');
  assert.deepEqual(pt(g, bear), [2, 2]);
  g.act(a.id, { type: 'counter', uid: bear, kind: '+2/+1', delta: 1 });
  assert.deepEqual(obj(g, bear).counters, { '+2/+1': 1 });
  assert.deepEqual(pt(g, bear), [4, 3]);
  g.act(a.id, { type: 'counter', uid: bear, kind: '+2/+1 counter', delta: 1 }); // typed another way: same kind
  assert.deepEqual(obj(g, bear).counters, { '+2/+1': 2 });
  assert.deepEqual(pt(g, bear), [6, 4]);
  g.act(a.id, { type: 'counter', uid: bear, kind: '−0/−1', delta: 2 });
  g.act(a.id, { type: 'counter', uid: bear, kind: '+1/+1', delta: 1 });
  assert.deepEqual(pt(g, bear), [7, 3]);
  for (const pid of [a.id, b.id]) {
    const seen = g.stateFor(pid).objects[bear];
    assert.equal(seen.live.power, 7, 'everyone is sent the live power');
    assert.equal(seen.live.toughness, 3);
  }
  g.act(a.id, { type: 'counter', uid: bear, kind: '+2/+1', delta: -2 });
  assert.deepEqual(pt(g, bear), [3, 1]);
  assert.equal(obj(g, bear).counters['+2/+1'], undefined, 'gone at zero');
});

test('the client works the counters out the same way when it has no live figure', () => {
  const card = { pt: ['2', '2'] };
  assert.deepEqual(effectivePT(card, { counters: { '+2/+1': 1 } }), { p: 4, t: 3, changed: true, dir: 1 });
  assert.deepEqual(effectivePT(card, { counters: { '-0/-1': 1 } }), { p: 2, t: 1, changed: true, dir: -1 });
  assert.equal(effectivePT(card, { counters: { charge: 3 } }).changed, false);
});

test('card text that puts other P/T counters drafts and works', () => {
  assert.deepEqual(draftScript(db.named('Prod Test')).spell[0].do, [{ addCounter: { n: 1, kind: '+1/+0' } }]);
  assert.deepEqual(draftScript(db.named('Wither Test')).spell[0].do, [{ addCounter: { n: 2, kind: '-0/-1' } }]);
  const { g, a, b } = playing();
  const bear = put(g, b.id, 'Grizzly Bears');
  lands(g, a.id, 'Mountain', 'Swamp');
  cast(g, a.id, 'Prod Test', { targets: [bear] });
  resolveAll(g);
  assert.deepEqual(obj(g, bear).counters, { '+1/+0': 1 });
  assert.deepEqual(pt(g, bear), [3, 2]);
  cast(g, a.id, 'Wither Test', { targets: [bear] });
  resolveAll(g);
  assert.ok(!g.zones.battlefield.includes(bear), '3/0 after two -0/-1 counters: it dies');
});
