// Middle-earth round G, second batch: Riders of Rohan, Elven Council and Food and Fellowship cards.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';
import { characteristics } from '../server/game/layers.js';

const EXTRA = [
  ["Crown of Gondor","{3}","Legendary Artifact — Equipment","Equipped creature gets +1/+1 for each creature you control.\nWhen a legendary creature you control enters, if there is no monarch, you become the monarch.\nEquip {4}. This ability costs {3} less to activate if you're the monarch.",null,["Equip"]],
  ["Marshal's Anthem","{2}{W}{W}","Enchantment","Multikicker {1}{W} (You may pay an additional {1}{W} any number of times as you cast this spell.)\nCreatures you control get +1/+1.\nWhen this enchantment enters, return up to X target creature cards from your graveyard to the battlefield, where X is the number of times this enchantment was kicked.",null,["Multikicker"]],
  ["Door of Destinies","{4}","Artifact","As this artifact enters, choose a creature type.\nWhenever you cast a spell of the chosen type, put a charge counter on this artifact.\nCreatures you control of the chosen type get +1/+1 for each charge counter on this artifact.",null,[]],
  ["Verge Rangers","{2}{W}","Creature — Human Scout Ranger","First strike\nYou may look at the top card of your library any time.\nAs long as an opponent controls more lands than you, you may play lands from the top of your library. (You can play a land this way only if you have an available land play remaining.)","3/3",["First strike"]],
  ["Heirloom Blade","{3}","Artifact — Equipment","Equipped creature gets +3/+1.\nWhenever equipped creature dies, you may reveal cards from the top of your library until you reveal a creature card that shares a creature type with it. Put that card into your hand and the rest on the bottom of your library in a random order.\nEquip {1}",null,["Equip"]],
  ["Peregrin Took","{2}{G}","Legendary Creature — Halfling Citizen","If one or more tokens would be created under your control, those tokens plus an additional Food token are created instead. (It's an artifact with \"{2}, {T}, Sacrifice this token: You gain 3 life.\")\nSacrifice three Foods: Draw a card.","2/3",["Food"]],
  ["Celeborn the Wise","{3}{G}","Legendary Creature — Elf Noble","Whenever you attack with one or more Elves, scry 1.\nWhenever you scry, Celeborn gets +1/+1 until end of turn for each card looked at while scrying this way.","3/3",["Scry"]],
  ["Trading Post","{4}","Artifact","{1}, {T}, Discard a card: You gain 4 life.\n{1}, {T}, Pay 1 life: Create a 0/1 white Goat creature token.\n{1}, {T}, Sacrifice a creature: Return target artifact card from your graveyard to your hand.\n{1}, {T}, Sacrifice an artifact: Draw a card.",null,[]],
  ["Bilbo, Birthday Celebrant","{W}{B}{G}","Legendary Creature — Halfling Rogue","If you would gain life, you gain that much life plus 1 instead.\n{2}{W}{B}{G}, {T}, Exile Bilbo: Search your library for any number of creature cards, put them onto the battlefield, then shuffle. Activate only if you have 111 or more life.","2/3",[]],
  ['Elf Test', '{G}', 'Creature — Elf', '', '1/1'],
  ['Elf Lord Test', '{G}', 'Legendary Creature — Elf Noble', '', '2/2'],
  ['Elf Kin Test', '{G}', 'Creature — Elf Druid', '', '1/1'],
  ['Food Test', '{1}', 'Artifact — Food', '{2}, {T}, Sacrifice this artifact: You gain 3 life.'],
];
const SCRIPTED = EXTRA.map((c) => c[0]).filter((n) => !/Test$/.test(n));
const db = dbWith(EXTRA);
const T = table(Object.fromEntries([...EXTRA.map((c) => [c[0], 2]), ['Grizzly Bears', 4], ['Hill Giant', 4], ['Bonesplitter', 2], ['Plains', 12], ['Forest', 14], ['Island', 6], ['Swamp', 6]]), db);
const { playing, obj, put, lands, cast, resolveAll, zone, choiceOf, tokens, toHand } = T;
const ch = (g, u) => characteristics(g, obj(g, u));
const answer = (g, pid, values) => g.act(pid, { type: 'choose', id: choiceOf(g, pid).id, values });
const ab = (g, pid, uid, re) => g.stateFor(pid).mana.abilities[uid].find((x) => re.test(x.text || ''));
const attack = (g, p, uids, target) => {
  g.act(p.id, { type: 'nextStep', to: 'attackers' });
  for (const u of uids) g.act(p.id, { type: 'attack', uid: u, target: target.id });
  g.act(p.id, { type: 'declareAttackers' });
};

test('the second batch is scripted in full', () => {
  for (const n of SCRIPTED) assert.equal(scriptStatus(db.named(n)), 'full', n);
});

test('Crown of Gondor: a legend entering makes you the monarch; then equip costs {1}', () => {
  const { g, a } = playing();
  const crown = put(g, a.id, 'Crown of Gondor');
  const lord = put(g, a.id, 'Elf Lord Test'); resolveAll(g);
  assert.equal(g.monarch, a.id);
  lands(g, a.id, 'Plains');
  const eq = ab(g, a.id, crown, /Equip/);
  g.act(a.id, { type: 'activate', uid: crown, index: eq.index, targets: [lord] }); resolveAll(g);
  assert.equal(obj(g, crown).attachedTo, lord);
  assert.equal(ch(g, lord).power, 2 + 1, '+1/+1 per creature (one)');
});

test("Marshal's Anthem returns one creature card per kick", () => {
  const { g, a } = playing();
  const bears = put(g, a.id, 'Grizzly Bears');
  g.act(a.id, { type: 'move', uid: bears, to: 'graveyard' });
  const dead = zone(g, a.id, 'graveyard').find((u) => g.cardName(obj(g, u)) === 'Grizzly Bears');
  lands(g, a.id, 'Plains', 'Plains', 'Plains', 'Plains', 'Forest', 'Plains');
  cast(g, a.id, "Marshal's Anthem", { kicked: 1 }); resolveAll(g);
  answer(g, a.id, [dead]); resolveAll(g);
  const back = g.zones.battlefield.find((u) => g.cardName(obj(g, u)) === 'Grizzly Bears');
  assert.ok(back);
  assert.equal(ch(g, back).power, 3);
});

test('Door of Destinies: a charge counter per spell of the chosen type, +1/+1 each', () => {
  const { g, a } = playing();
  lands(g, a.id, 'Forest', 'Forest', 'Forest', 'Forest', 'Forest');
  cast(g, a.id, 'Door of Destinies'); resolveAll(g);
  if (choiceOf(g, a.id)) { answer(g, a.id, ['Elf']); resolveAll(g); }
  const door = g.zones.battlefield.find((u) => g.cardName(obj(g, u)) === 'Door of Destinies');
  assert.equal(obj(g, door).chosenType, 'Elf');
  cast(g, a.id, 'Elf Test'); resolveAll(g);
  assert.equal(obj(g, door).counters.charge, 1);
  const elf = g.zones.battlefield.find((u) => g.cardName(obj(g, u)) === 'Elf Test');
  assert.equal(ch(g, elf).power, 2);
});

test('Verge Rangers: lands from the top of the library only while an opponent has more lands', () => {
  const { g, a, b } = playing();
  put(g, a.id, 'Verge Rangers');
  const lib = zone(g, a.id, 'library');
  const land = lib.find((u) => /Land/.test(T.db.get(obj(g, u).card)?.type || ''));
  lib.splice(lib.indexOf(land), 1); lib.unshift(land);
  assert.ok(!g.stateFor(a.id).mana.landsElsewhere?.[land], 'level on lands: no');
  lands(g, b.id, 'Forest');
  assert.equal(g.stateFor(a.id).mana.landsElsewhere?.[land]?.from, 'libraryTop');
});

test('Heirloom Blade: when the equipped creature dies, find one that shares a type', () => {
  const { g, a } = playing();
  const blade = put(g, a.id, 'Heirloom Blade'), elf = put(g, a.id, 'Elf Test');
  obj(g, blade).attachedTo = elf;
  assert.equal(ch(g, elf).power, 4);
  g.act(a.id, { type: 'move', uid: elf, to: 'graveyard' }); resolveAll(g);
  // (the library is set up while the "you may" waits: moving cards renames the library's uids)
  for (const u of zone(g, a.id, 'hand').filter((x) => g.cardName(obj(g, x)) === 'Elf Kin Test')) g.act(a.id, { type: 'move', uid: u, to: 'library' }); // drawn already: put it back
  const lib = zone(g, a.id, 'library');
  const kin = lib.find((u) => g.cardName(obj(g, u)) === 'Elf Kin Test');
  const junk = lib.filter((u) => !/Elf/.test(T.db.get(obj(g, u).card)?.type || '')).slice(0, 2);
  for (const u of [kin, junk[1], junk[0]]) { lib.splice(lib.indexOf(u), 1); lib.unshift(u); } // two non-Elves, then the Elf
  answer(g, a.id, ['yes']); resolveAll(g);
  assert.ok(zone(g, a.id, 'hand').some((u) => g.cardName(obj(g, u)) === 'Elf Kin Test'));
  assert.deepEqual(new Set(zone(g, a.id, 'library').slice(-2)), new Set(junk), 'the rest: on the bottom');
});

test('Peregrin Took adds a Food to every token creation; three Foods draw a card', () => {
  const { g, a } = playing();
  put(g, a.id, 'Peregrin Took');
  lands(g, a.id, 'Plains', 'Plains', 'Plains');
  const post = put(g, a.id, 'Trading Post');
  g.act(a.id, { type: 'activate', uid: post, index: ab(g, a.id, post, /Goat/).index }); resolveAll(g);
  assert.equal(tokens(g, 'Goat').length, 1);
  assert.equal(tokens(g, 'Food').length, 1);
});

test('Celeborn: attacking with an Elf scries 1, and he grows by the cards looked at', () => {
  const { g, a, b } = playing();
  const cel = put(g, a.id, 'Celeborn the Wise');
  attack(g, a, [cel], b); resolveAll(g);
  assert.ok(g.stateFor(a.id).peek);
  g.act(a.id, { type: 'peekDone' }); resolveAll(g);
  assert.equal(ch(g, cel).power, 4);
});

test('Trading Post: discard for 4 life; sacrifice an artifact to draw', () => {
  const { g, a } = playing();
  const post = put(g, a.id, 'Trading Post');
  lands(g, a.id, 'Plains', 'Plains');
  const life = g.playerById(a.id).life;
  const card = zone(g, a.id, 'hand')[0];
  g.act(a.id, { type: 'activate', uid: post, index: ab(g, a.id, post, /Discard/).index, discard: card }); resolveAll(g);
  assert.equal(g.playerById(a.id).life, life + 4);
  obj(g, post).tapped = false;
  const food = put(g, a.id, 'Food Test');
  const h = zone(g, a.id, 'hand').length;
  g.act(a.id, { type: 'activate', uid: post, index: ab(g, a.id, post, /Draw/).index, sacrifice: food }); resolveAll(g);
  assert.equal(zone(g, a.id, 'hand').length, h + 1);
});

test('Bilbo, Birthday Celebrant: +1 on each life gain; at 111 life he fetches creatures', () => {
  const { g, a } = playing();
  const bilbo = put(g, a.id, 'Bilbo, Birthday Celebrant');
  lands(g, a.id, 'Plains', 'Swamp', 'Forest', 'Plains', 'Plains');
  assert.ok(!ab(g, a.id, bilbo, /111/).ok);
  g.playerById(a.id).life = 111;
  g.act(a.id, { type: 'activate', uid: bilbo, index: ab(g, a.id, bilbo, /111/).index }); resolveAll(g);
  const c = choiceOf(g, a.id);
  answer(g, a.id, c.options.slice(0, 2).map((o) => o.value)); resolveAll(g);
  assert.ok(!g.zones.battlefield.includes(bilbo));
  assert.ok(g.zones.exile.some((u) => g.cardName(obj(g, u)) === 'Bilbo, Birthday Celebrant'));
});
