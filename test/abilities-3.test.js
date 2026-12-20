// Activated abilities and static effects, third round (drafter-abilities.js, game/abilities.js): "tap another
// untapped creature you control" as a cost; Kenrith's Transformation; conditions read from a Lesson in the
// graveyard, cards drawn this turn, the city's blessing and two at once; Chitterspitter-style "<Type>s you
// control"; "power or toughness 1 or less"; cost cuts per attacking creature and per party member; spells that
// can't be countered; "X. If …, Y instead." abilities; putting a land from your hand; "each other player".
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';
import { characteristics, hasKeyword } from '../server/game/layers.js';
import { paymentFor } from '../server/game/mana.js';
import { runEffect } from '../server/game/effects.js';

const EXTRA = [
  ['Hawk Test', '{W}', 'Creature — Bird', 'Flying\n{1}{W}, {T}, Tap another untapped creature you control: You gain 3 life. Activate only as a sorcery.', '1/1', ['Flying']],
  ['Elk Test', '{3}{G}', 'Enchantment — Aura', 'Enchant creature\nEnchanted creature loses all abilities and is a green Elk creature with base power and toughness 3/3.'],
  ['Flyer Test', '{1}{U}', 'Creature — Bird', "Flying\nThis creature gets +1/+1 as long as there's a Lesson card in your graveyard.", '1/2', ['Flying']],
  ['Lesson Test', '{1}{U}', 'Sorcery — Lesson', 'Draw a card.'],
  ['June Test', '{1}{B}', 'Creature — Human Rogue', "This creature can't be blocked as long as you've drawn two or more cards this turn.", '2/2'],
  ['Baron Test', '{B}{B}{B}', 'Creature — Vampire', 'As long as you have 30 or more life and an opponent has 10 or less life, this creature gets +6/+6 and has flying.', '4/4'],
  ['Squirrel Lord Test', '{2}{B}', 'Artifact', 'Squirrels you control get +1/+1 for each acorn counter on this artifact.'],
  ['Squirrel Test', '{G}', 'Creature — Squirrel', '', '1/1'],
  ['Tetsuko Test', '{1}{U}', 'Legendary Creature — Human Ninja', "Creatures you control with power or toughness 1 or less can't be blocked.", '1/3'],
  ['Cleave Test', '{4}{R}{R}', 'Artifact — Equipment', 'This spell costs {1} less to cast for each attacking creature you control.\nEquipped creature gets +1/+1.\nEquip {3}', null, ['Equip']],
  ['Journey Test', '{4}{W}', 'Enchantment', 'This spell costs {1} less to cast for each creature in your party.'],
  ['Cleric Test', '{W}', 'Creature — Human Cleric', '', '1/1'],
  ['Wizard Test', '{U}', 'Creature — Human Wizard', '', '1/1'],
  ['Rhythm Test', '{1}{R}{G}', 'Enchantment', "Creature spells you control can't be countered."],
  ['Cancel Test', '{1}{U}{U}', 'Instant', 'Counter target spell.'],
  ['Zimone Test', '{G}{U}', 'Legendary Creature — Human Druid Wizard', '{1}, {T}: You may put a land card from your hand onto the battlefield tapped.\n{4}, {T}: Draw a card. If you control eight or more lands, draw two cards instead.', '1/1'],
  ['Shattergang Test', '{1}{B}{R}{G}', 'Legendary Creature — Goblin Artificer', '{2}{B}, Sacrifice a creature: Each other player sacrifices a creature.', '3/3'],
  ['Arch Test', '', 'Land', 'Ascend\n{T}: Add {C}.\n{5}, {T}: Draw a card. Activate only if you have the city\'s blessing.', null, ['Ascend']],
];
const db = dbWith(EXTRA);
const T = table(Object.fromEntries([...EXTRA.map((c) => [c[0], 2]), ['Grizzly Bears', 6], ['Forest', 12], ['Island', 12], ['Plains', 8], ['Swamp', 8]]), db);
const { playing, obj, lands, put, toHand, zone, throwsGame, abilities, life } = T;
function resolve(g) { for (let i = 0; i < 20 && g.zones.stack.length; i++) for (const p of g.players) if (g.zones.stack.length) { try { g.act(p.id, { type: 'pass' }); } catch { /* not theirs */ } } }
const pt = (g, u) => { const c = characteristics(g, obj(g, u)); return [c.power, c.toughness]; };
const ab = (g, pid, uid, re) => abilities(g, pid, uid).find((x) => re.test(x.text));
const activate = (g, pid, uid, re, extra = {}) => g.act(pid, { type: 'activate', uid, index: ab(g, pid, uid, re).index, ...extra });

test('every card here plays fully', () => {
  for (const [name] of EXTRA) assert.equal(scriptStatus(db.named(name)), 'full', name);
});

test('Ranger\'s Hawk: tapping another untapped creature is part of the cost', () => {
  const { g, a } = playing(2);
  const hk = put(g, a.id, 'Hawk Test');
  lands(g, a.id, 'Plains', 'Plains');
  assert.equal(ab(g, a.id, hk, /gain 3/).ok, false, 'no other creature');
  const bears = put(g, a.id, 'Grizzly Bears');
  const before = life(g, a);
  activate(g, a.id, hk, /gain 3/);
  assert.ok(obj(g, bears).tapped && obj(g, hk).tapped);
  resolve(g);
  assert.equal(life(g, a), before + 3);
});

test('Kenrith\'s Transformation: a vanilla green 3/3 Elk', () => {
  const { g, a, b } = playing(2);
  const hk = put(g, b.id, 'Hawk Test');
  const elk = put(g, a.id, 'Elk Test');
  obj(g, elk).attachedTo = hk;
  const c = characteristics(g, obj(g, hk));
  assert.deepEqual([c.power, c.toughness], [3, 3]);
  assert.ok(/\bElk\b/.test(c.type));
  assert.deepEqual(c.colors, ['G']);
  assert.equal(hasKeyword(g, obj(g, hk), 'flying'), false, 'lost flying');
});

test('conditions: a Lesson in the graveyard, two cards drawn this turn, 30 life and an opponent at 10', () => {
  const { g, a, b } = playing(2);
  const fl = put(g, a.id, 'Flyer Test');
  assert.deepEqual(pt(g, fl), [1, 2]);
  const les = toHand(g, a.id, 'Lesson Test'); g.act(a.id, { type: 'move', uid: les, to: 'graveyard' });
  assert.deepEqual(pt(g, fl), [2, 3]);
  const jn = put(g, a.id, 'June Test');
  assert.ok(!hasKeyword(g, obj(g, jn), 'unblockable'));
  runEffect(g, { draw: 2 }, { controller: a.id });
  assert.ok(hasKeyword(g, obj(g, jn), 'unblockable'));
  const bn = put(g, a.id, 'Baron Test');
  g.playerById(a.id).life = 30;
  assert.deepEqual(pt(g, bn), [4, 4]);
  g.playerById(b.id).life = 10;
  assert.deepEqual(pt(g, bn), [10, 10]);
  assert.ok(hasKeyword(g, obj(g, bn), 'flying'));
});

test('Squirrels per acorn counter; power or toughness 1 or less can\'t be blocked', () => {
  const { g, a } = playing(2);
  const lord = put(g, a.id, 'Squirrel Lord Test');
  const sq = put(g, a.id, 'Squirrel Test');
  obj(g, lord).counters.acorn = 2;
  assert.deepEqual(pt(g, sq), [1, 1].map((x) => x + 2));
  put(g, a.id, 'Tetsuko Test');
  const bears = put(g, a.id, 'Grizzly Bears');
  const tiny = put(g, a.id, 'Hawk Test');
  assert.ok(hasKeyword(g, obj(g, tiny), 'unblockable'));
  assert.ok(!hasKeyword(g, obj(g, bears), 'unblockable'));
});

test('cost cuts: per attacking creature you control, per party member', () => {
  const { g, a } = playing(2);
  const cl = toHand(g, a.id, 'Cleave Test');
  const b1 = put(g, a.id, 'Grizzly Bears'), b2 = put(g, a.id, 'Grizzly Bears');
  const me = g.playerById(a.id);
  const less = (u) => paymentFor(g, me, obj(g, u)).cost.less || 0; // the cut, taken off the generic part as it's paid
  assert.equal(less(cl), 0);
  obj(g, b1).attacking = 'x'; obj(g, b2).attacking = 'x';
  assert.equal(less(cl), 2);
  const jr = toHand(g, a.id, 'Journey Test');
  put(g, a.id, 'Cleric Test'); put(g, a.id, 'Wizard Test'); put(g, a.id, 'Wizard Test');
  assert.equal(less(jr), 2, 'a Cleric and one Wizard');
});

test('Rhythm of the Wild: creature spells can\'t be countered', () => {
  const { g, a, b } = playing(2);
  put(g, a.id, 'Rhythm Test');
  lands(g, a.id, 'Forest', 'Forest');
  lands(g, b.id, 'Island', 'Island', 'Island');
  const bears = toHand(g, a.id, 'Grizzly Bears');
  g.act(a.id, { type: 'cast', uid: bears });
  const sp = g.zones.stack.at(-1);
  g.act(b.id, { type: 'cast', uid: toHand(g, b.id, 'Cancel Test'), targets: [sp] });
  resolve(g);
  assert.ok(g.zones.battlefield.some((u) => obj(g, u).card === T.ref('Grizzly Bears') && obj(g, u).controller === a.id));
});

test('Zimone: a land from your hand tapped; one card, or two with eight lands', () => {
  const { g, a } = playing(2);
  const z = put(g, a.id, 'Zimone Test');
  lands(g, a.id, 'Forest', 'Forest', 'Forest', 'Forest', 'Forest');
  const isl = toHand(g, a.id, 'Island');
  activate(g, a.id, z, /land card/);
  resolve(g);
  const c = g.choices.find((x) => x.pid === a.id);
  if (c && c.kind !== 'may') g.act(a.id, { type: 'choose', id: c.id, values: [isl] });
  else if (c) { g.act(a.id, { type: 'choose', id: c.id, values: [c.options[0].value] }); const c2 = g.choices.find((x) => x.pid === a.id); g.act(a.id, { type: 'choose', id: c2.id, values: [isl] }); }
  assert.ok(g.zones.battlefield.includes(isl) || g.zones.battlefield.some((u) => obj(g, u).card === T.ref('Island') && obj(g, u).tapped));
  obj(g, z).tapped = false;
  const hand = zone(g, a.id, 'hand').length;
  activate(g, a.id, z, /Draw a card/);
  resolve(g);
  assert.equal(zone(g, a.id, 'hand').length, hand + 1, 'six lands: one card');
  obj(g, z).tapped = false;
  lands(g, a.id, 'Forest', 'Forest', 'Forest');
  for (const u of g.zones.battlefield) if (obj(g, u).controller === a.id && obj(g, u).card === T.ref('Forest')) obj(g, u).tapped = false;
  const hand2 = zone(g, a.id, 'hand').length;
  activate(g, a.id, z, /Draw a card/);
  resolve(g);
  assert.equal(zone(g, a.id, 'hand').length, hand2 + 2, 'nine lands: two cards');
});

test('Shattergang: each other player sacrifices; Arch of Orazca needs the city\'s blessing', () => {
  const { g, a, b } = playing(2);
  const sh = put(g, a.id, 'Shattergang Test');
  const fodder = put(g, a.id, 'Grizzly Bears');
  const theirs = put(g, b.id, 'Grizzly Bears');
  lands(g, a.id, 'Swamp', 'Swamp', 'Swamp');
  activate(g, a.id, sh, /Each other player/, { sacrifice: fodder });
  resolve(g);
  for (let i = 0; i < 3 && g.choices.length; i++) { const c = g.choices[0]; g.act(c.pid, { type: 'choose', id: c.id, values: [c.options[0].value] }); }
  assert.ok(!g.zones.battlefield.includes(theirs));
  const arch = put(g, a.id, 'Arch Test');
  assert.equal(ab(g, a.id, arch, /Draw/)?.ok ?? false, false);
  void throwsGame;
});
