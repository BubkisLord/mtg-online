// Card automation, nineteenth round: wither (damage to creatures as -1/-1 counters, in combat and out),
// "{T}, Pay 1 life: Add one mana of any color. Activate only if you control an artifact." (Spire of
// Industry), "{1}, {T}: Add one mana of any color." (a filter), "Activate only if you control a creature
// with power 4 or greater." on an activated ability, delayed draws at the next turn's upkeep (Arcane
// Denial), and "put a -1/-1 counter on each nonblack creature".
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith, endTurn } from './helpers.js';
import { characteristics } from '../server/game/layers.js';
import { draftScript } from '../server/cards/drafter.js';
import { scriptStatus } from '../server/cards/status.js';
import { manaSources } from '../server/game/mana.js';

const EXTRA = [
  ['Wither Test', '{2}{B}', 'Creature — Elemental', 'Wither (This deals damage to creatures in the form of -1/-1 counters.)', '2/2', ['Wither']],
  ['Wither Ping', '{1}{B}', 'Creature — Goblin', 'Wither\n{T}: This creature deals 1 damage to any target.', '1/1', ['Wither']],
  ['Spire Test', '', 'Land', '{T}: Add {C}.\n{T}, Pay 1 life: Add one mana of any color. Activate only if you control an artifact.'],
  ['Gate Test', '', 'Land — Gate', '{T}: Add {C}.\n{1}, {T}: Add one mana of any color.'],
  ['Enclave Test', '', 'Land', '{T}: Add {C}.\n{3}, {T}: Draw a card. Activate only if you control a creature with power 4 or greater.'],
  ['Denial Test', '{1}{U}{U}', 'Instant', "Counter target spell. Its controller may draw up to two cards at the beginning of the next turn's upkeep.\nYou draw a card at the beginning of the next turn's upkeep."],
  ['Banshee Test', '{3}{B}{B}{B}', 'Creature — Spirit', 'Wither\nAt the beginning of your upkeep, put a -1/-1 counter on each nonblack creature.', '5/5', ['Wither']],
  ['Rock Test', '{1}', 'Artifact', ''],
  ['Giant Test', '{4}{G}', 'Creature — Giant', '', '4/4'],
  ['Hills Test', '', 'Land', '{T}: Add {R}.\n{2}{R}, {T}, Sacrifice this land: Put two +1/+1 counters on target Goblin or Orc you control. Activate only as a sorcery.'],
  ['Orc Test', '{1}{R}', 'Creature — Orc Warrior', '', '2/2'],
  ['Swap Test', '{2}{W}', 'Tribal Instant — Shapeshifter', 'Changeling\nExile target creature. Its controller creates a 1/1 colorless Shapeshifter creature token with changeling.', null, ['Changeling']],
  ['Etherium Test', '{2}{U}', 'Artifact Creature — Vedalken Wizard', "Etherium Test's power and toughness are each equal to the number of artifacts you control.\nOther artifact creatures you control get +1/+1.", '*/*'],
  ['Djinn Test', '{1}{U}{U}', 'Creature — Djinn', "Flying\nDjinn Test's power is equal to the number of instant and sorcery cards in your graveyard.", '*/4', ['Flying']],
  ['Bolt Test', '{R}', 'Instant', 'Bolt Test deals 3 damage to any target.'],
];
const db = dbWith(EXTRA);
const T = table(Object.fromEntries([...EXTRA.map((c) => [c[0], 2]), ['Grizzly Bears', 4], ['Hill Giant', 2], ['Plains', 10], ['Island', 10], ['Swamp', 10], ['Mountain', 10], ['Forest', 6]]), db);
const { playing, obj, lands, put, toHand, zone } = T;
const ch = (g, u) => characteristics(g, obj(g, u));
function resolve(g) { for (let i = 0; i < 20 && g.zones.stack.length; i++) for (const p of g.players) if (g.zones.stack.length) { try { g.act(p.id, { type: 'pass' }); } catch { /* not theirs */ } } }
const card = (name) => db.named(name);

test('the drafts: every card here is fully scripted', () => {
  for (const [name] of EXTRA) assert.equal(scriptStatus(card(name)), 'full', name);
  assert.deepEqual(draftScript(card('Enclave Test')).activated[0].if, { control: 'creature.you.power4' });
  assert.deepEqual(draftScript(card('Banshee Test')).triggers[0].do, [{ addCounter: { n: 1, kind: '-1/-1' }, to: 'all:creature.nonblack' }]);
});

test('wither in combat: the blocker gets -1/-1 counters, not damage, and they stay', () => {
  const { g, a, b } = playing(2);
  const w = put(g, a.id, 'Wither Test');
  const giant = put(g, b.id, 'Hill Giant');
  g.act(a.id, { type: 'nextStep', to: 'attackers' });
  g.act(a.id, { type: 'attack', uid: w, target: b.id });
  g.act(a.id, { type: 'declareAttackers' });
  resolve(g);
  g.act(b.id, { type: 'block', uid: giant, attacker: w });
  g.act(b.id, { type: 'declareBlockers' });
  g.act(a.id, { type: 'combatDamage' });
  assert.equal(obj(g, giant).counters['-1/-1'], 2);
  assert.equal(obj(g, giant).damage || 0, 0);
  assert.deepEqual([ch(g, giant).power, ch(g, giant).toughness], [1, 1]);
  endTurn(g, a.id); endTurn(g, b.id);
  assert.deepEqual([ch(g, giant).power, ch(g, giant).toughness], [1, 1], 'counters stay after the turn');
});

test('wither outside combat: a ping kills a 1/1 by a counter', () => {
  const { g, a, b } = playing(2);
  const p = put(g, a.id, 'Wither Ping');
  obj(g, p).summoningSick = false;
  const bears = put(g, b.id, 'Grizzly Bears');
  g.act(a.id, { type: 'activate', uid: p, index: 0, targets: [bears] });
  resolve(g);
  assert.equal(obj(g, bears).counters['-1/-1'], 1);
  assert.deepEqual([ch(g, bears).power, ch(g, bears).toughness], [1, 1]);
});

test('Spire: any colour for 1 life only with an artifact; the filter land makes any colour for {1}', () => {
  const { g, a } = playing(2);
  const spire = put(g, a.id, 'Spire Test');
  const units = () => manaSources(g, a.id).find((s) => s.uid === spire)?.units[0] || [];
  assert.deepEqual(units(), ['C']);
  put(g, a.id, 'Rock Test');
  assert.deepEqual([...units()].sort(), ['B', 'C', 'G', 'R', 'U', 'W']);
  const life = a.life;
  g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Bolt Test'), targets: [g.players[1].id] });
  resolve(g);
  assert.equal(a.life, life - 1, 'paid 1 life for the red');
  const gate = put(g, a.id, 'Gate Test');
  const src = manaSources(g, a.id).find((s) => s.uid === gate);
  assert.ok(src.filter, 'a filter ability');
  assert.deepEqual(src.filter.units, [['W', 'U', 'B', 'R', 'G']]);
});

test("Bonders' Enclave: draws only with a creature of power 4 or greater", () => {
  const { g, a } = playing(2);
  const enc = put(g, a.id, 'Enclave Test');
  lands(g, a.id, 'Forest', 'Forest', 'Forest');
  T.throwsGame(() => g.act(a.id, { type: 'activate', uid: enc, index: 0 }), /condition/);
  put(g, a.id, 'Giant Test');
  const hand = zone(g, a.id, 'hand').length;
  g.act(a.id, { type: 'activate', uid: enc, index: 0 });
  resolve(g);
  assert.equal(zone(g, a.id, 'hand').length, hand + 1);
});

test("Arcane Denial: counter it; at the next turn's upkeep its controller draws two and you draw one", () => {
  const { g, a, b } = playing(2);
  lands(g, a.id, 'Mountain');
  lands(g, b.id, 'Island', 'Island', 'Island');
  g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Bolt Test'), targets: [b.id] });
  const bolt = g.zones.stack.at(-1);
  g.act(b.id, { type: 'cast', uid: toHand(g, b.id, 'Denial Test'), targets: [bolt] });
  resolve(g);
  assert.equal(b.life, 20, 'countered');
  const ha = zone(g, a.id, 'hand').length, hb = zone(g, b.id, 'hand').length;
  endTurn(g, a.id);
  for (let i = 0; i < 10 && g.zones.stack.length; i++) resolve(g);
  // b's turn: b draws one at upkeep (Denial) plus the draw step; a draws two
  assert.equal(zone(g, a.id, 'hand').length, ha + 2);
  assert.ok(zone(g, b.id, 'hand').length >= hb + 1);
  assert.equal((g.delayed || []).length, 0);
});

test('Midnight Banshee: a -1/-1 counter on each nonblack creature at upkeep', () => {
  const { g, a, b } = playing(2);
  put(g, a.id, 'Banshee Test');
  const bears = put(g, b.id, 'Grizzly Bears');
  const w = put(g, b.id, 'Wither Test');
  endTurn(g, a.id); resolve(g); endTurn(g, b.id); resolve(g);
  assert.equal(obj(g, bears).counters['-1/-1'], 1);
  assert.ok(!obj(g, w).counters['-1/-1'], 'the black one has none');
});

test('a subtype target: "target Goblin or Orc you control" from a land', () => {
  const { g, a } = playing(2);
  const hills = put(g, a.id, 'Hills Test');
  lands(g, a.id, 'Mountain', 'Mountain', 'Mountain');
  const bears = put(g, a.id, 'Grizzly Bears');
  const orc = put(g, a.id, 'Orc Test');
  T.throwsGame(() => g.act(a.id, { type: 'activate', uid: hills, index: 0, targets: [bears] }));
  g.act(a.id, { type: 'activate', uid: hills, index: 0, targets: [orc] });
  resolve(g);
  assert.equal(obj(g, orc).counters['+1/+1'], 2);
  assert.ok(!g.zones.battlefield.includes(hills), 'sacrificed');
});

test('Crib Swap: its controller gets a 1/1 changeling', () => {
  const { g, a, b } = playing(2);
  lands(g, a.id, 'Plains', 'Plains', 'Plains');
  const giant = put(g, b.id, 'Hill Giant');
  g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Swap Test'), targets: [giant] });
  resolve(g);
  const tok = g.zones.battlefield.map((u) => obj(g, u)).find((o) => o.token?.name === 'Shapeshifter');
  assert.ok(tok && tok.controller === b.id);
  assert.ok(tok.token.keywords.includes('changeling'));
});

test('P/T equal to a count: artifacts you control; power equal to instants and sorceries in the graveyard', () => {
  const { g, a } = playing(2);
  const e = put(g, a.id, 'Etherium Test');
  assert.deepEqual([ch(g, e).power, ch(g, e).toughness], [1, 1], 'counts itself');
  put(g, a.id, 'Rock Test');
  assert.deepEqual([ch(g, e).power, ch(g, e).toughness], [2, 2]);
  const d = put(g, a.id, 'Djinn Test');
  assert.deepEqual([ch(g, d).power, ch(g, d).toughness], [0, 4]);
  lands(g, a.id, 'Mountain');
  g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Bolt Test'), targets: [g.players[1].id] });
  resolve(g);
  assert.deepEqual([ch(g, d).power, ch(g, d).toughness], [1, 4]);
});
