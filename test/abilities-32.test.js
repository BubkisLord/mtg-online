// Activated abilities and static effects, thirty-second round: extra mana when lands or creatures are tapped for
// mana: "Whenever you tap a Swamp for mana, add an additional {B}" (Crypt Ghast), "Whenever a player taps a land for
// mana, that player adds one mana of any type that land produced" (Mana Flare), "Whenever you tap a creature for mana,
// add an additional {G}" (Badgermole Cub), "two mana in any combination of colors" (Market Festival).
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith, endTurn } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';
import { manaSources } from '../server/game/mana.js';
import { characteristics } from '../server/game/layers.js';

const EXTRA = [
  ['Ghast Test', '{3}{B}', 'Creature — Spirit', 'Whenever you tap a Swamp for mana, add an additional {B}.', '2/2'],
  ['Flare Test', '{2}{R}', 'Enchantment', 'Whenever a player taps a land for mana, that player adds one mana of any type that land produced.'],
  ['Cub Test', '{1}{G}', 'Creature — Badger Mole', 'Whenever you tap a creature for mana, add an additional {G}.', '2/2'],
  ['Festival Test', '{3}{G}', 'Enchantment — Aura', 'Enchant land\nWhenever enchanted land is tapped for mana, its controller adds an additional two mana in any combination of colors.'],
  ['Elf Test', '{G}', 'Creature — Elf Druid', '{T}: Add {G}.', '1/1'],
  ['Evincar Test', '{4}{B}{B}', 'Legendary Creature — Vampire', 'Flying\nNonblack creatures get -1/-1.', '3/3', ['Flying']],
  ['Red Bear Test', '{1}{R}', 'Creature — Bear', '', '2/2'],
  ['Marsh Test', '', 'Land', "This land enters tapped.\n{T}: Add {B} or {R}. This land doesn't untap during your next untap step."],
  ['Scout Test', '{2}{B}', 'Creature — Human Scout', 'When this creature enters, it explores.', '1/1'],
  ['Gauntlet Test', '{4}', 'Artifact', 'Red creatures get +1/+1.\nWhenever a Mountain is tapped for mana, its controller adds an additional {R}.'],
];
const db = dbWith(EXTRA);
const T = table(Object.fromEntries([...EXTRA.map((c) => [c[0], 4]), ['Swamp', 10], ['Mountain', 10], ['Forest', 10]]), db);
const { playing, put } = T;
const units = (g, pid, uid) => manaSources(g, pid).find((s) => s.uid === uid)?.units.length || 0;

test('every card here plays fully', () => {
  for (const [name] of EXTRA.filter((c) => !/^(Elf|Red Bear) Test$/.test(c[0]))) assert.equal(scriptStatus(db.named(name)), 'full', name);
});

test('Crypt Ghast doubles your Swamps, not your Mountains or theirs', () => {
  const { g, a, b } = playing(2);
  put(g, a.id, 'Ghast Test');
  const sw = put(g, a.id, 'Swamp'), mt = put(g, a.id, 'Mountain'), theirs = put(g, b.id, 'Swamp');
  assert.equal(units(g, a.id, sw), 2);
  assert.equal(units(g, a.id, mt), 1);
  assert.equal(units(g, b.id, theirs), 1);
});

test('Mana Flare and Gauntlet of Might help every player', () => {
  const { g, a, b } = playing(2);
  put(g, a.id, 'Flare Test');
  const mine = put(g, a.id, 'Forest'), theirs = put(g, b.id, 'Swamp');
  assert.equal(units(g, a.id, mine), 2);
  assert.equal(units(g, b.id, theirs), 2);
  const { g: g2, a: a2, b: b2 } = playing(2);
  put(g2, a2.id, 'Gauntlet Test');
  assert.equal(units(g2, b2.id, put(g2, b2.id, 'Mountain')), 2);
  assert.equal(units(g2, b2.id, put(g2, b2.id, 'Forest')), 1);
});

test('Badgermole Cub adds to creatures tapped for mana, not lands', () => {
  const { g, a } = playing(2);
  put(g, a.id, 'Cub Test');
  const elf = put(g, a.id, 'Elf Test'); g.objects.get(elf).sick = false; g.objects.get(elf).enteredTurn = -1;
  const fo = put(g, a.id, 'Forest');
  assert.equal(units(g, a.id, elf), 2);
  assert.equal(units(g, a.id, fo), 1);
});

test('Market Festival adds two of any colors', () => {
  const { g, a } = playing(2);
  const fo = put(g, a.id, 'Forest');
  const fest = put(g, a.id, 'Festival Test');
  g.objects.get(fest).attachedTo = fo;
  assert.equal(units(g, a.id, fo), 3);
});

test('colour anthems reach every player\'s creatures of that colour', () => {
  const { g, a, b } = playing(2);
  put(g, a.id, 'Gauntlet Test'); put(g, a.id, 'Evincar Test');
  const mine = put(g, a.id, 'Red Bear Test'), theirs = put(g, b.id, 'Red Bear Test'), ghast = put(g, b.id, 'Ghast Test'), cub = put(g, b.id, 'Cub Test');
  const pt = (u) => { const c = characteristics(g, g.objects.get(u)); return [c.power, c.toughness]; };
  assert.deepEqual(pt(mine), [2, 2], '+1/+1 red, -1/-1 nonblack');
  assert.deepEqual(pt(theirs), [2, 2]);
  assert.deepEqual(pt(ghast), [2, 2], 'black: untouched');
  assert.deepEqual(pt(cub), [1, 1]);
});

test("a land that doesn't untap next time stays tapped through one untap step", () => {
  const { g, a } = playing(2);
  const marsh = put(g, a.id, 'Marsh Test');
  g.objects.get(marsh).tapped = false;
  T.lands(g, a.id, 'Swamp');
  T.cast(g, a.id, 'Red Bear Test');
  assert.ok(g.objects.get(marsh).tapped);
  for (let i = 0; i < 10 && g.priority; i++) g.tick(g.priority.endsAt);
  endTurn(g, a.id); endTurn(g, g.turn.active);
  assert.equal(g.turn.active, a.id);
  assert.ok(g.objects.get(marsh).tapped, 'skipped this untap');
  endTurn(g, a.id); endTurn(g, g.turn.active);
  assert.ok(!g.objects.get(marsh).tapped, 'untaps the time after');
});

test('an explorer explores as it enters', () => {
  const { g, a } = playing(2);
  T.lands(g, a.id, 'Swamp', 'Swamp', 'Swamp');
  const hand = T.zone(g, a.id, 'hand').length;
  T.cast(g, a.id, 'Scout Test');
  for (let i = 0; i < 20 && (g.choices.length || g.zones.stack.length || g.priority); i++) {
    const c = g.choices[0];
    if (c) g.act(c.pid, { type: 'choose', id: c.id, values: [c.options[0].value] });
    else if (g.priority) g.tick(g.priority.endsAt);
  }
  const scout = g.zones.battlefield.find((u) => g.cardName(g.objects.get(u)) === 'Scout Test');
  assert.ok(g.objects.get(scout).counters?.['+1/+1'] === 1 || T.zone(g, a.id, 'hand').length === hand + 1, 'a counter, or a land to hand');
});
