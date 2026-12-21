// Activated abilities and static effects, thirty-third round: "Whenever ~ deals combat damage to a player or
// planeswalker" (Dreadhorde Butcher), a legend's "he"/"him" (Zuko, Momo), "Whenever a player casts a noncreature
// spell, they lose 1 life" (Mai), "for each attacking Elf you control" (Dwynen), "deals combat damage to an opponent"
// (Coastal Piracy), "You may cast this card from your graveyard as long as you control a Zombie" (Gravecrawler).
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';

const EXTRA = [
  ['Butcher Test', '{R}{B}', 'Creature — Zombie Warrior', 'Haste\nWhenever Butcher Test deals combat damage to a player or planeswalker, put a +1/+1 counter on Butcher Test.\nWhen Butcher Test dies, it deals damage equal to its power to any target.', '1/1', ['Haste']],
  ['Zuko, Test Honor', '{2}{R}', 'Legendary Creature — Human Noble', 'Whenever Zuko deals combat damage to a player, put a +1/+1 counter on him.', '2/2'],
  ['Momo, Test Rascal', '{2}{W}', 'Legendary Creature — Lemur Bat', 'Flying\nWhen Momo enters, he deals 4 damage to target tapped creature an opponent controls.', '2/2', ['Flying']],
  ['Mai, Test Striker', '{1}{B}', 'Legendary Creature — Human Noble', 'Whenever a player casts a noncreature spell, they lose 1 life.', '2/1'],
  ['Dwynen, Test Daen', '{2}{G}{G}', 'Legendary Creature — Elf Warrior', 'Reach\nOther Elf creatures you control get +1/+1.\nWhenever Dwynen attacks, you gain 1 life for each attacking Elf you control.', '3/4', ['Reach']],
  ['Piracy Test', '{1}{U}{U}', 'Enchantment', 'Whenever a creature you control deals combat damage to an opponent, you may draw a card.'],
  ['Crawler Test', '{B}', 'Creature — Zombie', "This creature can't block.\nYou may cast this card from your graveyard as long as you control a Zombie.", '2/1'],
  ['Elf Test', '{G}', 'Creature — Elf', '', '1/1'],
  ['Zombie Test', '{1}{B}', 'Creature — Zombie', '', '2/2'],
  ['Draw Test', '{1}', 'Sorcery', 'Draw a card.'],
];
const db = dbWith(EXTRA);
const T = table(Object.fromEntries([...EXTRA.map((c) => [c[0], 4]), ['Grizzly Bears', 6], ['Swamp', 14], ['Forest', 10], ['Plains', 6]]), db);
const { playing, obj, lands, put, cast, toHand, zone } = T;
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
function swing(g, a, b, uids) {
  g.act(a.id, { type: 'nextStep', to: 'attackers' });
  for (const u of uids) g.act(a.id, { type: 'attack', uid: u, target: b.id });
  g.act(a.id, { type: 'declareAttackers' });
  settle(g);
  g.act(b.id, { type: 'declareBlockers' });
  settle(g);
  g.act(a.id, { type: 'combatDamage' });
  settle(g, (c) => [c.options.find((o) => o.value !== 'no')?.value ?? c.options[0].value]);
}

test('every card here plays fully', () => {
  for (const [name] of EXTRA.slice(0, 7)) assert.equal(scriptStatus(db.named(name)), 'full', name);
});

test('Dreadhorde Butcher and Zuko grow when they connect', () => {
  const { g, a, b } = playing(2);
  const bu = put(g, a.id, 'Butcher Test'), zu = put(g, a.id, 'Zuko, Test Honor');
  swing(g, a, b, [bu, zu]);
  assert.equal(obj(g, bu).counters['+1/+1'], 1);
  assert.equal(obj(g, zu).counters['+1/+1'], 1);
});

test('Momo deals 4 to a tapped creature an opponent controls', () => {
  const { g, a, b } = playing(2);
  const bear = put(g, b.id, 'Grizzly Bears'); obj(g, bear).tapped = true;
  lands(g, a.id, 'Plains', 'Plains', 'Plains');
  cast(g, a.id, 'Momo, Test Rascal');
  settle(g, (c) => [c.options.find((o) => o.value === bear)?.value ?? c.options[0].value]);
  assert.ok(!named(g, 'Grizzly Bears'));
});

test('Mai makes the caster of a noncreature spell lose 1 life', () => {
  const { g, a, b } = playing(2);
  put(g, b.id, 'Mai, Test Striker');
  lands(g, a.id, 'Swamp', 'Swamp', 'Swamp');
  cast(g, a.id, 'Draw Test'); settle(g);
  assert.equal(a.life, 19);
  lands(g, a.id, 'Forest');
  cast(g, a.id, 'Elf Test'); settle(g);
  assert.equal(a.life, 19, 'a creature spell costs nothing');
});

test('Dwynen gains a life for each attacking Elf, and Coastal Piracy draws', () => {
  const { g, a, b } = playing(2);
  const dw = put(g, a.id, 'Dwynen, Test Daen'), e1 = put(g, a.id, 'Elf Test'), e2 = put(g, a.id, 'Elf Test');
  put(g, a.id, 'Elf Test');
  put(g, a.id, 'Piracy Test');
  const hand = zone(g, a.id, 'hand').length;
  swing(g, a, b, [dw, e1, e2]);
  assert.equal(a.life, 23, 'three attacking Elves');
  assert.equal(zone(g, a.id, 'hand').length, hand + 3, 'a card for each creature that hit');
});

test('Gravecrawler casts from the graveyard only with a Zombie out', () => {
  const { g, a } = playing(2);
  g.act(a.id, { type: 'move', uid: toHand(g, a.id, 'Crawler Test'), to: 'graveyard' });
  const gy = zone(g, a.id, 'graveyard').find((u) => g.cardName(obj(g, u)) === 'Crawler Test');
  lands(g, a.id, 'Swamp');
  assert.throws(() => g.act(a.id, { type: 'cast', uid: gy }));
  put(g, a.id, 'Zombie Test');
  g.act(a.id, { type: 'cast', uid: gy });
  settle(g);
  assert.ok(named(g, 'Crawler Test'));
});
