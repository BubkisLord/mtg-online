// Keywords that put counters on creatures and their neighbours: renown, bloodthirst, modular, training, outlast, soulshift,
// reinforce, scavenge, ingest, rampage and adapt; and dash, morph and the like on a card with nothing else to read.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';
import { characteristics } from '../server/game/layers.js';
import { runEffect } from '../server/game/effects.js';
import { moveObject } from '../server/game/zones.js';
import { activatedOf } from '../server/game/triggers.js';

const EXTRA = [
  ['Renown Kw', '{W}', 'Creature — Human', 'Renown 2', '1/1', ['Renown']],
  ['Blood Kw', '{R}', 'Creature — Ogre', 'Bloodthirst 2', '1/1', ['Bloodthirst']],
  ['Modular Kw', '{2}', 'Artifact Creature — Construct', 'Modular 2', '0/0', ['Modular']],
  ['Training Kw', '{W}', 'Creature — Human', 'Training', '1/1', ['Training']],
  ['Outlast Kw', '{W}', 'Creature — Human', 'Outlast {W}', '1/1', ['Outlast']],
  ['Soul Kw', '{W}', 'Creature — Spirit', 'Soulshift 1', '1/1', ['Soulshift']],
  ['Reinforce Kw', '{W}', 'Creature — Human', 'Reinforce 2—{W}', '1/1', ['Reinforce']],
  ['Scavenge Kw', '{G}', 'Creature — Ooze', 'Scavenge {G}', '3/2', ['Scavenge']],
  ['Ingest Kw', '{B}', 'Creature — Eldrazi', 'Ingest', '1/1', ['Ingest']],
  ['Rampage Kw', '{G}', 'Creature — Beast', 'Rampage 2', '4/4', ['Rampage']],
  ['Adapt Kw', '{G}', 'Creature — Crab', '{G}: Adapt 2.', '1/1', ['Adapt']],
  ['Dash Kw', '{3}{R}', 'Creature — Orc', 'Dash {R}', '3/1', ['Dash']],
  ['Morph Kw', '{3}{R}', 'Creature — Orc', 'Morph {R}', '3/1', ['Morph']],
];
const db = dbWith(EXTRA);
const T = table(Object.fromEntries([...EXTRA.map((c) => [c[0], 3]), ['Grizzly Bears', 4], ['Forest', 6], ['Plains', 6], ['Mountain', 6]]), db);
const { playing, obj, put, toHand, lands, zone, resolveAll, choiceOf } = T;
const counters = (g, u) => obj(g, u).counters?.['+1/+1'] || 0;
const size = (g, u) => { const c = characteristics(g, obj(g, u)); return [c.power, c.toughness]; };
const kill = (g, u) => g.act(obj(g, u).controller, { type: 'move', uid: u, to: 'graveyard', free: true });
const use = (g, p, u, extra = {}) => { g.act(p.id, { type: 'activate', uid: u, index: activatedOf(g, obj(g, u))[0].index, ...extra }); resolveAll(g); };
const settle = (g) => { for (let i = 0; i < 4; i++) { resolveAll(g); for (const p of g.players) if (g.zones.stack.length) { try { g.act(p.id, { type: 'pass' }); } catch { /* not theirs */ } } } };
const attack = (g, a, b, ups) => { g.act(a.id, { type: 'nextStep', to: 'attackers' }); for (const uid of ups) g.act(a.id, { type: 'attack', uid, target: b.id }); g.act(a.id, { type: 'declareAttackers' }); settle(g); };
const block = (g, b, pairs) => { for (const [uid, attacker] of pairs) g.act(b.id, { type: 'block', uid, attacker }); g.act(b.id, { type: 'declareBlockers' }); settle(g); };

test('every card here plays fully', () => {
  for (const [name] of EXTRA) assert.equal(scriptStatus(db.named(name)), 'full', name);
});

test('renown, ingest and training, in combat', () => {
  const { g, a, b } = playing(2);
  const r = put(g, a.id, 'Renown Kw'), i = put(g, a.id, 'Ingest Kw'), t = put(g, a.id, 'Training Kw'), alone = put(g, a.id, 'Training Kw'), big = put(g, a.id, 'Grizzly Bears');
  const lib = zone(g, b.id, 'library').length;
  attack(g, a, b, [r, i, t, big]);
  assert.deepEqual([counters(g, t), counters(g, alone)], [1, 0], 'a 2/2 attacked with it');
  block(g, b, []);
  g.act(a.id, { type: 'combatDamage' }); settle(g);
  assert.equal(counters(g, r), 2);
  assert.equal(obj(g, r).renowned, true);
  assert.equal(zone(g, b.id, 'library').length, lib - 1);
  assert.equal(g.zones.exile.filter((u) => obj(g, u).owner === b.id).length, 1);
  assert.equal(runEffect(g, { renown: 2 }, { source: r, controller: a.id }), null, 'only once');
});

test('training: a creature of the same size is no teacher', () => {
  const { g, a, b } = playing(2);
  const t = put(g, a.id, 'Training Kw'), u = put(g, a.id, 'Training Kw');
  attack(g, a, b, [t, u]);
  assert.deepEqual([counters(g, t), counters(g, u)], [0, 0]);
});

test('rampage: nothing for the first blocker, +N/+N for each after it', () => {
  const { g, a, b } = playing(2);
  const r = put(g, a.id, 'Rampage Kw'), bears = [1, 2, 3].map(() => put(g, b.id, 'Grizzly Bears'));
  attack(g, a, b, [r]);
  block(g, b, bears.map((u) => [u, r]));
  assert.deepEqual(size(g, r), [8, 8]);
  const { g: h, a: c, b: d } = playing(2);
  const q = put(h, c.id, 'Rampage Kw');
  attack(h, c, d, [q]); block(h, d, [[put(h, d.id, 'Grizzly Bears'), q]]);
  assert.deepEqual(size(h, q), [4, 4]);
});

test('modular moves its counters, soulshift brings a small Spirit back, both if you like', () => {
  const { g, a } = playing(2);
  const m = put(g, a.id, 'Modular Kw'), n = put(g, a.id, 'Modular Kw');
  assert.deepEqual([size(g, m), size(g, n)], [[2, 2], [2, 2]]);
  kill(g, m);
  let c = choiceOf(g, a.id);
  assert.match(c.prompt, /Modular/);
  assert.deepEqual(c.options.map((o) => o.value), [n]);
  g.act(a.id, { type: 'choose', id: c.id, values: [n] }); settle(g);
  assert.equal(counters(g, n), 4);
  const s1 = put(g, a.id, 'Soul Kw'), s2 = put(g, a.id, 'Soul Kw');
  kill(g, s1);
  c = choiceOf(g, a.id); if (c) { g.act(a.id, { type: 'choose', id: c.id, values: [] }); settle(g); }
  const hand = zone(g, a.id, 'hand').length;
  kill(g, s2);
  c = choiceOf(g, a.id);
  assert.ok(c.options.length >= 1 && c.options.every((o) => g.cardName(obj(g, o.value)) === 'Soul Kw'));
  g.act(a.id, { type: 'choose', id: c.id, values: [c.options[0].value] }); settle(g);
  assert.equal(zone(g, a.id, 'hand').length, hand + 1);
});

test('bloodthirst only after an opponent was dealt damage', () => {
  const { g, a, b } = playing(2);
  assert.equal(counters(g, put(g, a.id, 'Blood Kw')), 0);
  a.damageThisTurn = 1;
  assert.equal(counters(g, put(g, a.id, 'Blood Kw')), 0, 'your own damage is no help');
  b.damageThisTurn = 1;
  assert.equal(counters(g, put(g, a.id, 'Blood Kw')), 2);
});

test('outlast, adapt, reinforce and scavenge', () => {
  const { g, a } = playing(2);
  lands(g, a.id, 'Plains', 'Plains', 'Forest', 'Forest', 'Forest');
  const o = put(g, a.id, 'Outlast Kw'), d = put(g, a.id, 'Adapt Kw');
  use(g, a, o); assert.deepEqual([counters(g, o), obj(g, o).tapped], [1, true]);
  use(g, a, d); assert.equal(counters(g, d), 2);
  use(g, a, d); assert.equal(counters(g, d), 2, 'it has counters, so it can\'t adapt again');
  use(g, a, toHand(g, a.id, 'Reinforce Kw'), { targets: [d] }); assert.equal(counters(g, d), 4);
  const s = put(g, a.id, 'Scavenge Kw'); kill(g, s);
  use(g, a, zone(g, a.id, 'graveyard').find((u) => g.cardName(obj(g, u)) === 'Scavenge Kw'), { targets: [d] });
  assert.equal(counters(g, d), 7, 'three for its power');
});
