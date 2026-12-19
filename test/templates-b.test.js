// Card templates, round B (19 Dec 2026): combat keywords with triggers (keywords.js): Exalted, Bushido,
// Flanking, Afflict, Afterlife and Toxic, the number after the keyword read from the card (triggers.js
// withKeywordN). The cards are real (test/fixtures/templates-b.json).
import './seed.js';
import fs from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { oracleFixture, FIXTURES } from './helpers.js';
import { buildIndex } from '../server/scryfall/index.js';
import { CardDB } from '../server/scryfall/cards.js';
import { scriptStatus } from '../server/cards/status.js';
import { characteristics } from '../server/game/layers.js';

const CARDS = JSON.parse(fs.readFileSync(`${FIXTURES}/templates-b.json`, 'utf8'));
const db = new CardDB(buildIndex([...oracleFixture(), ...CARDS]));
const T = table({ ...Object.fromEntries(CARDS.map((c) => [c.name, 2])), 'Grizzly Bears': 6, 'Hill Giant': 4, Plains: 10, Swamp: 10 }, db);
const { playing, obj, put, resolveAll } = T;
const pass = (g) => { for (let i = 0; i < 20 && g.zones.stack.length; i++) for (const p of g.players) if (g.zones.stack.length) { try { g.act(p.id, { type: 'pass' }); } catch { /* */ } } };
const settle = (g) => { for (let i = 0; i < 4; i++) { resolveAll(g); pass(g); } resolveAll(g); };
const pt = (g, u) => { const c = characteristics(g, obj(g, u)); return [c.power, c.toughness]; };
const attack = (g, p, uids, at) => {
  g.act(p.id, { type: 'nextStep', to: 'attackers' });
  for (const uid of uids) g.act(p.id, { type: 'attack', uid, target: at });
  g.act(p.id, { type: 'declareAttackers' });
  settle(g);
};
const block = (g, p, pairs) => {
  for (const [uid, attacker] of pairs) g.act(p.id, { type: 'block', uid, attacker });
  g.act(p.id, { type: 'declareBlockers' });
  settle(g);
};

test('every card in round B is fully scripted', () => {
  for (const c of CARDS) assert.equal(scriptStatus(db.named(c.name)), 'full', c.name);
});

test('Exalted: a creature attacking alone gets +1/+1; two attackers get nothing', () => {
  const { g, a, b } = playing();
  put(g, a.id, 'Akrasan Squire');
  const bear = put(g, a.id, 'Grizzly Bears');
  attack(g, a, [bear], b.id);
  assert.deepEqual(pt(g, bear), [3, 3]);
  const { g: g2, a: a2, b: b2 } = playing();
  const sq = put(g2, a2.id, 'Akrasan Squire');
  const bear2 = put(g2, a2.id, 'Grizzly Bears');
  attack(g2, a2, [bear2, sq], b2.id);
  assert.deepEqual(pt(g2, bear2), [2, 2], 'not alone');
});

test('Bushido 1: +1/+1 when it becomes blocked, once however many block it, and when it blocks', () => {
  const { g, a, b } = playing();
  const ks = put(g, a.id, 'Kitsune Blademaster');
  const b1 = put(g, b.id, 'Grizzly Bears'), b2 = put(g, b.id, 'Grizzly Bears');
  attack(g, a, [ks], b.id);
  block(g, b, [[b1, ks], [b2, ks]]);
  assert.deepEqual(pt(g, ks), [3, 3], 'once, not per blocker');
  const { g: g2, a: a2, b: b2p } = playing();
  const ks2 = put(g2, b2p.id, 'Kitsune Blademaster');
  const bear = put(g2, a2.id, 'Grizzly Bears');
  attack(g2, a2, [bear], b2p.id);
  block(g2, b2p, [[ks2, bear]]);
  assert.deepEqual(pt(g2, ks2), [3, 3], 'as it blocks');
});

test('Flanking: a blocker without flanking gets -1/-1', () => {
  const { g, a, b } = playing();
  const cav = put(g, a.id, 'Benalish Cavalry');
  const bear = put(g, b.id, 'Grizzly Bears');
  attack(g, a, [cav], b.id);
  block(g, b, [[bear, cav]]);
  assert.deepEqual(pt(g, bear), [1, 1]);
});

test('Afflict 3: the defending player loses 3 life when it becomes blocked', () => {
  const { g, a, b } = playing();
  const am = put(g, a.id, 'Ammit Eternal');
  const bear = put(g, b.id, 'Grizzly Bears');
  attack(g, a, [am], b.id);
  const life = g.playerById(b.id).life;
  block(g, b, [[bear, am]]);
  assert.equal(g.playerById(b.id).life, life - 3);
});

test('Afterlife 2: two flying Spirits when it dies', () => {
  const { g, a } = playing();
  const m = put(g, a.id, 'Ministrant of Obligation');
  g.act(a.id, { type: 'move', uid: m, to: 'graveyard' });
  settle(g);
  const spirits = T.tokens(g, 'Spirit');
  assert.equal(spirits.length, 2);
  assert.ok(spirits.every((s) => characteristics(g, s).keywords.has?.('flying') ?? characteristics(g, s).keywords.includes('flying')));
});

test('Toxic 1: a poison counter with its combat damage', () => {
  const { g, a, b } = playing();
  const rat = put(g, a.id, 'Blightbelly Rat');
  attack(g, a, [rat], b.id);
  g.act(b.id, { type: 'declareBlockers' });
  g.act(a.id, { type: 'combatDamage' });
  settle(g);
  assert.equal(g.playerById(b.id).poison, 1);
});

test('Ammit Eternal: combat damage to a player removes its -1/-1 counters', () => {
  const { g, a, b } = playing();
  const am = put(g, a.id, 'Ammit Eternal');
  obj(g, am).counters['-1/-1'] = 2;
  attack(g, a, [am], b.id);
  g.act(b.id, { type: 'declareBlockers' });
  g.act(a.id, { type: 'combatDamage' });
  settle(g);
  assert.ok(!obj(g, am).counters['-1/-1']);
});
