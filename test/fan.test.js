// The cards fanned on Play (server/fan.js): made ahead with their art, never waited for.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeFan } from '../server/fan.js';

const TYPES = ['Creature — Elf', 'Legendary Planeswalker — Jace', 'Instant', 'Legendary Creature — Human'];
const cards = Array.from({ length: 80 }, (_, i) => ({ id: `c${i}`, kind: i % 4, type: TYPES[i % 4] }));
// one pool per kind, in the order the fan asks for them
const dbOf = (index) => { let n = 0; return { index, search: (q, { only }) => { const k = n++ % 4; return cards.filter((c) => c.kind === k && only(c)); } }; };

test('a hand made ahead has its art already, one card of each kind, and is not dealt twice', async () => {
  const here = new Set(), db = dbOf(1);
  const fan = makeFan({ getDb: () => db, fetchArt: async (c) => { here.add(c.id); return true; } });
  await fan.warm();
  const before = new Set(here), one = fan.deal(), two = fan.deal();
  assert.deepEqual(one.map((c) => c.kind), [0, 1, 2, 3]);
  for (const c of [...one, ...two]) assert.ok(before.has(c.id), 'its art was here before it was dealt');
  assert.notDeepEqual(one, two);
});

test('more visits than hands get the last one again; the store then fills up by itself', async () => {
  const db = dbOf(1);
  const fan = makeFan({ getDb: () => db, fetchArt: async () => true });
  await fan.warm();
  const hands = Array.from({ length: 6 }, () => fan.deal());
  assert.deepEqual(hands[5], hands[3]);
  await fan.warm();
  assert.notDeepEqual(fan.deal(), hands[3]);
});

test('without art to fetch it still deals at once, and stops trying until the next visit', async () => {
  let asked = 0; const db = dbOf(1);
  const fan = makeFan({ getDb: () => db, fetchArt: async () => { asked++; throw new Error('offline'); } });
  await fan.warm();
  assert.equal(asked, 12);
  assert.equal(fan.deal().length, 4);
});

test('new card data: hands made from the old are thrown away', async () => {
  let db = dbOf(1);
  const fan = makeFan({ getDb: () => db, fetchArt: async () => true });
  await fan.warm();
  db = { index: 2, search: () => [{ id: 'new' }] };
  assert.deepEqual(fan.deal().map((c) => c.id), ['new', 'new', 'new', 'new']);
});
