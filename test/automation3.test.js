// Card automation, fifth round: "choose a creature type" (as a permanent enters, or as a spell
// resolves) and what the choice does, mana that can only be spent on some spells, and counted
// amounts ("for each creature you control", "where X is the number of …").
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith, endTurn } from './helpers.js';
import { draftScript } from '../server/cards/drafter.js';
import { scriptStatus } from '../server/cards/status.js';
import { characteristics } from '../server/game/layers.js';
import { manaSources, sourcesFor } from '../server/game/mana.js';

const EXTRA = [
  ['Horn Test', '{3}', 'Artifact', "As this artifact enters, choose a creature type.\nCreature spells you cast of the chosen type cost {1} less to cast.\nAt the beginning of your upkeep, look at the top card of your library. If it's a creature card of the chosen type, you may reveal it and put it into your hand."],
  ['Banner Test', '{3}', 'Artifact', 'As this artifact enters, choose a creature type.\nCreatures you control of the chosen type get +1/+1.\nWhenever you cast a creature spell of the chosen type, draw a card.'],
  ['Territory Test', '', 'Land', 'As this land enters, choose a creature type.\n{T}: Add {C}.\n{T}: Add one mana of any color. Spend this mana only to cast a creature spell of the chosen type.'],
  ['Ziggurat Test', '', 'Land', '{T}: Add one mana of any color. Spend this mana only to cast a creature spell.'],
  ['Mimic Test', '{2}', 'Artifact Creature — Shapeshifter', 'As this creature enters, choose a creature type.\nThis creature is the chosen type in addition to its other types.\nEach other creature you control of the chosen type enters with an additional +1/+1 counter on it.', '2/1'],
  ['Dominance Test', '{5}{B}{G}', 'Sorcery', "Choose a creature type. Destroy all creatures that aren't of the chosen type."],
  ['Melody Test', '{3}{U}', 'Sorcery', 'Choose a creature type. Draw a card for each permanent you control of that type.'],
  ['Avenger Test', '{5}{G}{G}', 'Creature — Elemental', 'When this creature enters, create a 0/1 green Plant creature token for each land you control.', '5/5'],
  ['Rally Test', '{1}{G}', 'Instant', 'Target creature gets +X/+X until end of turn, where X is the number of creatures you control.'],
  ['Crowd Test', '{3}{R}', 'Creature — Giant', 'This creature gets +1/+0 for each other creature you control.', '2/2'],
];
const db = dbWith(EXTRA);
const NAMES = [...EXTRA.map((c) => c[0]), 'Grizzly Bears', 'Hill Giant', 'Serra Angel', 'Lightning Bolt'];
const T = table(Object.fromEntries(NAMES.map((n) => [n, 3]).concat([['Plains', 6], ['Island', 8], ['Swamp', 8], ['Mountain', 6], ['Forest', 14]])), db);
const { playing, zone, obj, toHand, lands, cast, resolveAll, choiceOf, choose, onField, tokens } = T;

function settleAll(g) {
  for (let i = 0; i < 40; i++) {
    if (g.choices.length) { const c = g.choices[0]; g.act(c.pid, { type: 'choose', id: c.id, values: c.options.slice(0, c.min || 1).map((o) => o.value) }); continue; }
    if (g.priority) { g.tick(g.priority.endsAt); continue; }
    return;
  }
}
// Put onto the battlefield, choosing a creature type as it enters.
const putAs = (g, pid, name, type) => {
  g.act(pid, { type: 'move', uid: toHand(g, pid, name), to: 'battlefield', free: true, chooseType: type });
  const uid = g.zones.battlefield.findLast((u) => obj(g, u).card === T.ref(name));
  obj(g, uid).summoningSick = false;
  return uid;
};
const pt = (g, uid) => { const c = characteristics(g, obj(g, uid)); return [c.power, c.toughness]; };

test('the drafts', () => {
  const d = (name) => draftScript(db.named(name));
  for (const n of EXTRA.map((c) => c[0])) assert.equal(scriptStatus(db.named(n)), 'full', n);
  assert.deepEqual(d('Horn Test').static, [{ costLess: 1, spells: 'Creature', chosen: true }]);
  assert.deepEqual(d('Horn Test').triggers[0].do, [{ topToHandIf: ['Creature', 'chosenType'] }]);
  assert.deepEqual(d('Banner Test').static, [{ anthem: [1, 1], filter: 'creature.you.chosenType' }]);
  assert.deepEqual(d('Banner Test').triggers[0].spell, ['spell.Creature.chosenType']);
  assert.equal(d('Mimic Test').isChosenType, true);
  assert.deepEqual(d('Dominance Test').spell[0].do, [{ chooseType: true }, { destroyAll: { filter: 'creature.notChosenType' } }]);
  assert.deepEqual(d('Melody Test').spell[0].do[1], { draw: { forEach: 'permanent.chosenType.you', times: 1 } });
  assert.deepEqual(d('Crowd Test').static, [{ anthem: [{ forEach: 'creature.you.other', times: 1 }, { forEach: 'creature.you.other', times: 0 }], filter: 'creature.self' }]);
});

test('a chosen creature type: the anthem, the cheaper spells, the cast trigger and the upkeep look', () => {
  const { g, a } = playing();
  const banner = putAs(g, a.id, 'Banner Test', 'Bear');
  const horn = putAs(g, a.id, 'Horn Test', 'bear');
  assert.equal(obj(g, banner).chosenType, 'Bear');
  assert.equal(obj(g, horn).chosenType, 'Bear', 'capitalised');
  const giant = putAs(g, a.id, 'Hill Giant');
  lands(g, a.id, 'Forest');
  const card = toHand(g, a.id, 'Grizzly Bears');
  const hand = zone(g, a.id, 'hand').length;
  cast(g, a.id, 'Grizzly Bears', { uid: card }); // {1}{G} for one Forest: the Horn takes {1} off
  resolveAll(g);
  settleAll(g);
  const bears = onField(g, 'Grizzly Bears').at(-1);
  assert.deepEqual(pt(g, bears), [3, 3], 'Bears get +1/+1');
  assert.deepEqual(pt(g, giant), [3, 3], 'the Giant is not a Bear');
  assert.equal(zone(g, a.id, 'hand').length, hand, 'drew a card for casting a Bear (which left the hand)');
  // upkeep: a Bear on top goes to the hand, anything else stays
  const lib = zone(g, a.id, 'library');
  const top = lib.find((u) => obj(g, u).card === T.ref('Grizzly Bears'));
  lib.splice(lib.indexOf(top), 1); lib.unshift(top);
  endTurn(g, a.id); settleAll(g);
  endTurn(g, g.turn.active); settleAll(g);
  assert.equal(g.turn.active, a.id);
  assert.ok(zone(g, a.id, 'hand').some((u) => obj(g, u).card === T.ref('Grizzly Bears')), 'the Horn put the Bears into the hand');
});

test('the chosen type with nothing given: the type the deck has most', () => {
  const { g, a } = playing();
  const banner = putAs(g, a.id, 'Banner Test');
  assert.ok(obj(g, banner).chosenType, 'a type was chosen');
  assert.match(obj(g, banner).chosenType, /^[A-Z]/);
});

test('restricted mana: only creature spells (of the chosen type)', () => {
  const { g, a } = playing();
  const zig = lands(g, a.id, 'Ziggurat Test')[0];
  const terr = putAs(g, a.id, 'Territory Test', 'Bear');
  const src = (u) => manaSources(g, a.id).find((s) => s.uid === u);
  assert.deepEqual(sourcesFor(g, [src(zig)], null), [], 'not for abilities');
  assert.deepEqual(sourcesFor(g, [src(terr)], { type: 'Instant', changeling: false })[0].units, [['C']]);
  assert.equal(sourcesFor(g, [src(terr)], { type: 'Creature — Bear', changeling: false })[0].units[0].length, 6);
  const bolt = toHand(g, a.id, 'Lightning Bolt');
  T.throwsGame(() => g.act(a.id, { type: 'cast', uid: bolt, targets: [g.players[1].id] }), /Not enough mana/);
  cast(g, a.id, 'Grizzly Bears');
  resolveAll(g);
  assert.equal(onField(g, 'Grizzly Bears').length, 1, 'Ziggurat and Territory paid {1}{G} for a Bear');
});

test('Mimic: it is the chosen type, and others of that type enter with a counter', () => {
  const { g, a } = playing();
  const mimic = putAs(g, a.id, 'Mimic Test', 'Bear');
  assert.match(characteristics(g, obj(g, mimic)).type, /\bBear\b/);
  const bears = putAs(g, a.id, 'Grizzly Bears');
  const giant = putAs(g, a.id, 'Hill Giant');
  assert.equal(obj(g, bears).counters['+1/+1'], 1);
  assert.ok(!obj(g, giant).counters['+1/+1']);
});

test('spells that choose a type: destroy the rest; draw for each of that type', () => {
  const { g, a, b } = playing();
  putAs(g, a.id, 'Grizzly Bears');
  putAs(g, a.id, 'Grizzly Bears');
  putAs(g, b.id, 'Hill Giant');
  putAs(g, b.id, 'Serra Angel');
  lands(g, a.id, 'Island', 'Island', 'Island', 'Island');
  const melody = toHand(g, a.id, 'Melody Test');
  const hand = zone(g, a.id, 'hand').length;
  cast(g, a.id, 'Melody Test', { uid: melody });
  resolveAll(g);
  const ask = choiceOf(g, a.id);
  assert.ok(ask?.options.some((o) => o.value === 'Bear'), 'the types offered come from the deck');
  choose(g, a.id, ['Bear']);
  resolveAll(g);
  assert.equal(zone(g, a.id, 'hand').length, hand - 1 + 2, 'drew two (two Bears)');
  lands(g, a.id, 'Swamp', 'Forest', 'Swamp', 'Forest', 'Swamp', 'Forest', 'Swamp');
  cast(g, a.id, 'Dominance Test');
  resolveAll(g);
  choose(g, a.id, ['Bear']);
  resolveAll(g);
  assert.equal(onField(g, 'Grizzly Bears').length, 2, 'the Bears stay');
  assert.equal(onField(g, 'Hill Giant').length + onField(g, 'Serra Angel').length, 0, 'the rest are destroyed');
});

test('counted amounts: tokens for each land, +X/+X, and a static that counts', () => {
  const { g, a } = playing();
  lands(g, a.id, 'Forest', 'Forest', 'Forest', 'Forest', 'Forest', 'Forest', 'Forest');
  cast(g, a.id, 'Avenger Test');
  resolveAll(g);
  settleAll(g);
  assert.equal(tokens(g, 'Plant').length, 7, 'a Plant for each of 7 lands');
  const crowd = putAs(g, a.id, 'Crowd Test');
  assert.deepEqual(pt(g, crowd), [2 + 8, 2], '+1/+0 for each other creature (Avenger and 7 Plants)');
  lands(g, a.id, 'Forest', 'Forest');
  const avenger = onField(g, 'Avenger Test')[0];
  cast(g, a.id, 'Rally Test', { targets: [avenger] });
  resolveAll(g);
  assert.deepEqual(pt(g, avenger), [5 + 9, 5 + 9], '+X/+X for 9 creatures');
});
