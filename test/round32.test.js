// Drafter round 32: Spell Snare's "mana value 2", three-kind targets (Bedevil), "all <Type>" (Lord of
// the Accursed), life gain plus N, tucking a graveyard card (Academy Ruins), "Untap ~" (Retrofitter
// Foundry), discard and "tap N untapped <Type>" costs (Cryptbreaker), The Scarab God's return to hand.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { draftScript } from '../server/cards/drafter.js';
import { matches } from '../server/game/targets-filter.js';

const EXTRA = [
  ['Snare Test', '{U}', 'Instant', 'Counter target spell with mana value 2.'],
  ['Bedevil Test', '{B}{B}{R}', 'Instant', 'Destroy target artifact, creature, or planeswalker.'],
  ['Lord Test', '{2}{B}', 'Creature — Zombie', 'When this creature enters, all Zombies gain menace until end of turn.', '2/3'],
  ['Faith Test', '{2}{W}', 'Enchantment', 'If you would gain life, you gain that much life plus 1 instead.'],
  ['Healer Test', '{1}{W}', 'Creature — Cleric', 'When this creature enters, gain 3 life.', '1/1'],
  ['Ruins Test', '', 'Land', '{1}{U}, {T}: Put target artifact card from your graveyard on top of your library.'],
  ['Foundry Test', '{1}', 'Artifact', '{3}: Untap this artifact.\n{T}: You gain 1 life.'],
  ['Crypt Test', '{B}', 'Creature — Zombie', '{1}{B}, {T}, Discard a card: Create a 2/2 black Zombie creature token.\nTap three untapped Zombies you control: You draw a card and you lose 1 life.', '1/1'],
  ['Scarab Test', '{3}{U}{B}', 'Creature — Zombie God', "When Scarab Test dies, return it to its owner's hand at the beginning of the next end step.", '5/5'],
];
const db = dbWith(EXTRA);
const T = table({ ...Object.fromEntries(EXTRA.map(([n]) => [n, 2])), 'Lord Test': 12, 'Grizzly Bears': 4, 'Mind Stone': 2, 'Lightning Bolt': 2, Island: 10, Swamp: 10, Plains: 10, Mountain: 10 }, db);
const { playing, put, lands, toHand, cast, resolveAll, obj, zone } = T;
const abilities = (g, pid, uid) => g.stateFor(pid).mana.abilities[uid];

test('every round-32 card drafts in full', () => {
  for (const [name, , type, text] of EXTRA) assert.equal(draftScript({ name, type, text, layout: 'normal' })?.status, 'full', name);
});

test('Spell Snare matches a spell of mana value exactly 2', () => {
  const { g, a } = playing();
  lands(g, a.id, 'Plains', 'Plains', 'Mountain', 'Mountain');
  const bears = cast(g, a.id, 'Healer Test'); // mana value 2
  const bolt = cast(g, a.id, 'Lightning Bolt', { targets: [a.id] });
  const f = draftScript({ name: 'Snare Test', type: 'Instant', text: 'Counter target spell with mana value 2.', layout: 'normal' }).spell[0].target;
  assert.equal(matches(g, f, obj(g, bears), { controller: a.id }), true);
  assert.equal(matches(g, f, obj(g, bolt), { controller: a.id }), false);
});

test('Bedevil destroys an artifact or a creature', () => {
  const { g, a, b } = playing();
  lands(g, a.id, 'Swamp', 'Swamp', 'Mountain');
  const stone = put(g, b.id, 'Mind Stone');
  cast(g, a.id, 'Bedevil Test', { targets: [stone] });
  resolveAll(g);
  assert.ok(zone(g, b.id, 'graveyard').some((u) => obj(g, u).card === db.named('Mind Stone').id));
});

test('life gain plus 1: a 3-life gain becomes 4', () => {
  const { g, a } = playing();
  put(g, a.id, 'Faith Test');
  lands(g, a.id, 'Plains', 'Plains');
  const before = g.playerById(a.id).life;
  cast(g, a.id, 'Healer Test');
  resolveAll(g);
  assert.equal(g.playerById(a.id).life, before + 4);
});

test('Untap ~: the Foundry taps for life, then untaps for {3}', () => {
  const { g, a } = playing();
  const f = put(g, a.id, 'Foundry Test');
  lands(g, a.id, 'Plains', 'Plains', 'Plains');
  const gain = abilities(g, a.id, f).find((x) => /gain 1 life/.test(x.text));
  g.act(a.id, { type: 'activate', uid: f, index: gain.index }); resolveAll(g);
  assert.equal(obj(g, f).tapped, true);
  const untap = abilities(g, a.id, f).find((x) => /Untap/.test(x.text));
  g.act(a.id, { type: 'activate', uid: f, index: untap.index }); resolveAll(g);
  assert.equal(obj(g, f).tapped, false);
});

test('Cryptbreaker: discard a card for a Zombie; tap three Zombies to draw', () => {
  const { g, a } = playing();
  const crypt = put(g, a.id, 'Crypt Test');
  obj(g, crypt).summoningSick = false;
  lands(g, a.id, 'Swamp', 'Swamp');
  const make = abilities(g, a.id, crypt).find((x) => /Create/.test(x.text));
  assert.ok(make.discard?.length);
  const card = obj(g, make.discard[0]).card, yard = zone(g, a.id, 'graveyard').length;
  g.act(a.id, { type: 'activate', uid: crypt, index: make.index, discard: make.discard[0] }); resolveAll(g);
  assert.equal(zone(g, a.id, 'graveyard').length, yard + 1);
  assert.equal(obj(g, zone(g, a.id, 'graveyard').at(-1)).card, card);
  const z = zone(g, a.id, 'hand').length;
  const draw = abilities(g, a.id, crypt).find((x) => /draw a card/.test(x.text));
  assert.equal(draw.ok, false); // the crypt is tapped: two untapped Zombies is not enough
  put(g, a.id, 'Lord Test'); put(g, a.id, 'Lord Test');
  const draw2 = abilities(g, a.id, crypt).find((x) => /draw a card/.test(x.text));
  assert.equal(draw2.tapWith.n, 3);
  assert.throws(() => g.act(a.id, { type: 'activate', uid: crypt, index: draw2.index, tapWith: draw2.tapWith.options.slice(0, 2) }));
  g.act(a.id, { type: 'activate', uid: crypt, index: draw2.index, tapWith: draw2.tapWith.options.slice(0, 3) }); resolveAll(g);
  assert.equal(zone(g, a.id, 'hand').length, z + 1);
  for (const u of draw2.tapWith.options.slice(0, 3)) assert.equal(obj(g, u).tapped, true);
});

test('Academy Ruins puts an artifact card from your graveyard on top of your library', () => {
  const { g, a } = playing();
  const ruins = put(g, a.id, 'Ruins Test');
  lands(g, a.id, 'Island', 'Island');
  const stone = put(g, a.id, 'Mind Stone');
  g.act(a.id, { type: 'move', uid: stone, to: 'graveyard' });
  const inYard = zone(g, a.id, 'graveyard').find((u) => obj(g, u).card === obj(g, zone(g, a.id, 'graveyard').at(-1)).card);
  const ab = abilities(g, a.id, ruins)[0];
  g.act(a.id, { type: 'activate', uid: ruins, index: ab.index, targets: [inYard] }); resolveAll(g);
  assert.equal(obj(g, zone(g, a.id, 'library')[0]).card, db.named('Mind Stone').id);
});

test('Lord of the Accursed: every Zombie, anyone\'s, gains menace', () => {
  const { g, a, b } = playing();
  const theirs = put(g, b.id, 'Crypt Test');
  lands(g, a.id, 'Swamp', 'Swamp', 'Swamp');
  cast(g, a.id, 'Lord Test'); resolveAll(g);
  assert.ok(g.stateFor(a.id).objects[theirs].live.keywords.map((k) => k.toLowerCase()).includes('menace'));
});

test('The Scarab God returns to its owner\'s hand at the next end step', () => {
  const { g, a, b } = playing();
  const god = put(g, a.id, 'Scarab Test');
  g.act(a.id, { type: 'move', uid: god, to: 'graveyard' });
  const card = db.named('Scarab Test').id;
  const dead = zone(g, a.id, 'graveyard').find((u) => obj(g, u).card === card);
  assert.ok(dead);
  resolveAll(g);
  g.act(a.id, { type: 'nextStep', to: 'end' }); resolveAll(g);
  assert.ok(zone(g, a.id, 'hand').some((u) => obj(g, u).card === card));
  assert.ok(b);
});
