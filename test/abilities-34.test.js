// Activated abilities and static effects, thirty-fourth round: energy ("you get {E}{E}", "you may pay {E}{E}. If you
// do, …", "{T}, Pay {E}{E}{E}: Draw a card.", "you get that many {E}") and heroic ("Whenever you cast a spell that
// targets ~").
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';

const EXTRA = [
  ['Herder Test', '{3}', 'Artifact Creature — Construct', 'When this creature enters, you get {E}{E} (two energy counters).\nWhenever this creature attacks, you may pay {E}{E}. If you do, put a +1/+1 counter on it.', '2/2'],
  ['Thief Test', '{1}{U}', 'Creature — Human Rogue', 'When this creature enters, you get {E}{E}{E} (three energy counters).\n{T}, Pay {E}{E}{E}: Draw a card.', '1/1'],
  ['Voyager Test', '{3}{G}', 'Creature — Elemental', 'Whenever this creature deals combat damage to a player, you get that many {E} (energy counters).', '3/3'],
  ['Hero Test', '{1}{W}', 'Creature — Human Soldier', 'Heroic — Whenever you cast a spell that targets this creature, put a +1/+1 counter on this creature.', '2/1'],
  ['Pride Test', '{1}{W}', 'Creature — Human Warrior', 'Whenever you cast a spell that targets this creature, creatures you control get +1/+1 until end of turn.', '2/1'],
  ['Boost Test', '{W}', 'Instant', 'Target creature gets +1/+1 until end of turn.'],
];
const db = dbWith(EXTRA);
const T = table(Object.fromEntries([...EXTRA.map((c) => [c[0], 4]), ['Grizzly Bears', 4], ['Island', 10], ['Plains', 10], ['Mountain', 6]]), db);
const { playing, obj, lands, put, cast, zone, abilities } = T;
function settle(g, pick) {
  for (let i = 0; i < 40; i++) {
    const c = g.choices[0];
    if (c) { g.act(c.pid, { type: 'choose', id: c.id, values: pick ? pick(c) : c.options.slice(0, Math.max(1, c.min || 0)).map((o) => o.value) }); continue; }
    if (g.zones.stack.length) { for (const p of g.players) { try { g.act(p.id, { type: 'pass' }); } catch { /* not theirs */ } } continue; }
    if (g.priority) { g.tick(g.priority.endsAt); continue; }
    return;
  }
}
const named = (g, name) => g.zones.battlefield.find((u) => g.cardName(obj(g, u)) === name);
const pay = (c) => [c.options.find((o) => o.value === 'pay')?.value ?? c.options[0].value];

test('every card here plays fully', () => {
  for (const [name] of EXTRA.slice(0, 5)) assert.equal(scriptStatus(db.named(name)), 'full', name);
});

test('energy comes in on entering and pays for a counter on attack', () => {
  const { g, a, b } = playing(2);
  lands(g, a.id, 'Plains', 'Plains', 'Plains');
  cast(g, a.id, 'Herder Test'); settle(g);
  assert.equal(a.counters.energy, 2);
  const { g: g2, a: a2, b: b2 } = playing(2);
  const h = put(g2, a2.id, 'Herder Test');
  settle(g2);
  assert.equal(a2.counters.energy, 2, 'its own enters trigger');
  check(g2, a2, b2, h);
});
function check(g, a, b, h) {
  g.act(a.id, { type: 'nextStep', to: 'attackers' });
  g.act(a.id, { type: 'attack', uid: h, target: b.id });
  g.act(a.id, { type: 'declareAttackers' });
  settle(g, pay);
  assert.equal(a.counters.energy, 0);
  assert.equal(obj(g, h).counters['+1/+1'], 1);
}

test('an energy cost needs the energy, then spends it', () => {
  const { g, a } = playing(2);
  const th = put(g, a.id, 'Thief Test');
  settle(g);
  const ab = abilities(g, a.id, th).find((x) => /Draw/.test(x.text));
  a.counters.energy = 2;
  assert.throws(() => g.act(a.id, { type: 'activate', uid: th, index: ab.index }), /energy/);
  a.counters.energy = 3;
  const hand = zone(g, a.id, 'hand').length;
  g.act(a.id, { type: 'activate', uid: th, index: ab.index });
  settle(g);
  assert.equal(a.counters.energy, 0);
  assert.equal(zone(g, a.id, 'hand').length, hand + 1);
});

test('combat damage gives that many energy', () => {
  const { g, a, b } = playing(2);
  const v = put(g, a.id, 'Voyager Test');
  g.act(a.id, { type: 'nextStep', to: 'attackers' });
  g.act(a.id, { type: 'attack', uid: v, target: b.id });
  g.act(a.id, { type: 'declareAttackers' }); settle(g);
  g.act(b.id, { type: 'declareBlockers' }); settle(g);
  g.act(a.id, { type: 'combatDamage' }); settle(g);
  assert.equal(a.counters.energy, 3);
});

test('heroic triggers on your own spell targeting it', async () => {
  const { characteristics } = await import('../server/game/layers.js');
  const { g, a } = playing(2);
  const hero = put(g, a.id, 'Hero Test'), pride = put(g, a.id, 'Pride Test'), bear = put(g, a.id, 'Grizzly Bears');
  lands(g, a.id, 'Plains');
  cast(g, a.id, 'Boost Test', { targets: [hero] }); settle(g);
  assert.equal(obj(g, hero).counters['+1/+1'], 1);
  lands(g, a.id, 'Plains');
  cast(g, a.id, 'Boost Test', { targets: [pride] }); settle(g);
  assert.equal(characteristics(g, obj(g, bear)).power, 3, 'Pride pumped the team');
  assert.equal(obj(g, pride).counters?.['+1/+1'] || 0, 0);
});
