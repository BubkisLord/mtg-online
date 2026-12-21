// Activated abilities and static effects, thirty-seventh round: spell taxes ("Noncreature spells cost {1} more to
// cast." Thalia; "Spells your opponents cast that target this creature cost {2} more to cast." Icefall Regent),
// "Whenever you attack with two or more creatures" (Chivalric Alliance), "each player discards a card", "When ~ dies,
// you gain life equal to its power", "can't be blocked by Walls", "can't block creatures with power 2 or greater",
// "deals 2 damage to any target and 3 damage to you", "blocks or becomes blocked by a creature, ~ deals 1 damage to
// that creature" (Ashmouth Hound).
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';

const EXTRA = [
  ['Thalia Test', '{1}{W}', 'Legendary Creature — Human Soldier', 'First strike\nNoncreature spells cost {1} more to cast.', '2/1', ['First strike']],
  ['Regent Test', '{3}{U}{U}', 'Creature — Dragon', 'Flying\nSpells your opponents cast that target this creature cost {2} more to cast.', '4/3', ['Flying']],
  ['Alliance Test', '{1}{W}', 'Enchantment', 'Whenever you attack with two or more creatures, draw a card.'],
  ['Rats Test', '{2}{B}', 'Creature — Rat', 'When this creature enters, each player discards a card.', '2/1'],
  ['Golems Test', '{4}', 'Artifact Creature — Golem', 'Trample\nWhen this creature dies, you gain life equal to its power.', '3/3', ['Trample']],
  ['Juggernaut Test', '{4}', 'Artifact Creature — Juggernaut', 'This creature attacks each combat if able.\nThis creature can\'t be blocked by Walls.', '5/3'],
  ['Wall Test', '{1}{W}', 'Creature — Wall', 'Defender', '0/5', ['Defender']],
  ['Orcs Test', '{2}{R}', 'Creature — Orc', "This creature can't block creatures with power 2 or greater.", '4/3'],
  ['Artillery Test', '{1}{R}{R}', 'Creature — Goblin', '{T}: This creature deals 2 damage to any target and 3 damage to you.', '1/1'],
  ['Hound Test', '{1}{R}', 'Creature — Elemental Dog', 'Whenever this creature blocks or becomes blocked by a creature, this creature deals 1 damage to that creature.', '2/1'],
  ['Shock Test', '{R}', 'Instant', 'Shock Test deals 2 damage to any target.'],
];
const db = dbWith(EXTRA);
const T = table(Object.fromEntries([...EXTRA.map((c) => [c[0], 4]), ['Grizzly Bears', 6], ['Mountain', 14], ['Plains', 6], ['Swamp', 6]]), db);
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

test('every card here plays fully', () => {
  for (const [name] of EXTRA.filter((c) => !/^(Wall|Shock) Test$/.test(c[0]))) assert.equal(scriptStatus(db.named(name)), 'full', name);
});

test('Thalia taxes noncreature spells; Icefall Regent taxes spells aimed at it', () => {
  const { g, a, b } = playing(2);
  put(g, b.id, 'Thalia Test');
  lands(g, a.id, 'Mountain');
  assert.throws(() => cast(g, a.id, 'Shock Test', { targets: [b.id] }));
  lands(g, a.id, 'Mountain');
  cast(g, a.id, 'Shock Test', { targets: [b.id] });
  const { g: g2, a: a2, b: b2 } = playing(2);
  const re = put(g2, b2.id, 'Regent Test');
  lands(g2, a2.id, 'Mountain', 'Mountain');
  assert.throws(() => cast(g2, a2.id, 'Shock Test', { targets: [re] }));
  cast(g2, a2.id, 'Shock Test', { targets: [b2.id] });
});

test('Chivalric Alliance draws for two attackers, not one', () => {
  const { g, a, b } = playing(2);
  put(g, a.id, 'Alliance Test');
  const x = put(g, a.id, 'Grizzly Bears'), y = put(g, a.id, 'Grizzly Bears');
  const hand = zone(g, a.id, 'hand').length;
  g.act(a.id, { type: 'nextStep', to: 'attackers' });
  g.act(a.id, { type: 'attack', uid: x, target: b.id });
  g.act(a.id, { type: 'attack', uid: y, target: b.id });
  g.act(a.id, { type: 'declareAttackers' }); settle(g);
  assert.equal(zone(g, a.id, 'hand').length, hand + 1);
});

test('each player discards; Bottle Golems gains its power as it dies', () => {
  const { g, a, b } = playing(2);
  const ha = zone(g, a.id, 'hand').length, hb = zone(g, b.id, 'hand').length;
  lands(g, a.id, 'Swamp', 'Swamp', 'Swamp');
  cast(g, a.id, 'Rats Test'); settle(g);
  assert.equal(zone(g, a.id, 'hand').length, ha - 1 + 1 - 1, 'drew the Rats, cast them, discarded one');
  assert.equal(zone(g, b.id, 'hand').length, hb - 1);
  const go = put(g, b.id, 'Golems Test');
  lands(g, a.id, 'Mountain', 'Mountain');
  cast(g, a.id, 'Shock Test', { targets: [go] }); settle(g);
  cast(g, a.id, 'Shock Test', { targets: [go] }); settle(g);
  assert.ok(!named(g, 'Golems Test'));
  assert.equal(b.life, 23);
});

test("blocking limits: Walls can't block Juggernaut, Brassclaw Orcs can't block power 2", () => {
  const { g, a, b } = playing(2);
  const jg = put(g, a.id, 'Juggernaut Test'), bear = put(g, a.id, 'Grizzly Bears');
  const wall = put(g, b.id, 'Wall Test'), orcs = put(g, b.id, 'Orcs Test');
  g.act(a.id, { type: 'nextStep', to: 'attackers' });
  g.act(a.id, { type: 'attack', uid: jg, target: b.id });
  g.act(a.id, { type: 'attack', uid: bear, target: b.id });
  g.act(a.id, { type: 'declareAttackers' }); settle(g);
  assert.throws(() => g.act(b.id, { type: 'block', uid: wall, attacker: jg }), /Walls/);
  assert.throws(() => g.act(b.id, { type: 'block', uid: orcs, attacker: bear }), /power 2/);
  g.act(b.id, { type: 'block', uid: wall, attacker: bear });
});

test('Goblin Artillery hits a target and its controller', () => {
  const { g, a, b } = playing(2);
  const ga = put(g, a.id, 'Artillery Test');
  g.act(a.id, { type: 'activate', uid: ga, index: abilities(g, a.id, ga)[0].index, targets: [b.id] });
  settle(g);
  assert.equal(b.life, 18); assert.equal(a.life, 17);
});

test('Ashmouth Hound deals 1 to what blocks it', () => {
  const { g, a, b } = playing(2);
  const hd = put(g, a.id, 'Hound Test'), bear = put(g, b.id, 'Grizzly Bears');
  g.act(a.id, { type: 'nextStep', to: 'attackers' });
  g.act(a.id, { type: 'attack', uid: hd, target: b.id });
  g.act(a.id, { type: 'declareAttackers' }); settle(g);
  g.act(b.id, { type: 'block', uid: bear, attacker: hd });
  g.act(b.id, { type: 'declareBlockers' }); settle(g);
  assert.equal(obj(g, bear).damage, 1);
});
