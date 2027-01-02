// Venture into the dungeon (rule 701.49, 309): a player picks a dungeon (or the next room, where a room
// leads to two), and each room's ability triggers and goes on the stack. A player on the last room
// completes the dungeon once that ability has resolved; "whenever you complete a dungeon" triggers and
// "as long as you've completed a dungeon" holds from then on. Cards the engine can't run get a by-hand
// Venture button.
import './seed.js';
import { test } from 'node:test';
import { moveObject } from '../server/game/zones.js';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith, endTurn, tempDir } from './helpers.js';
import { DUNGEONS } from '../server/game/dungeons.js';
import { DUNGEON_ROOMS, roomBox } from '../public/dungeon-map.js';
import { cachedArt } from '../server/scryfall/art.js';
import { playerLeaves } from '../server/game/turns.js';
import { handActions } from '../server/cards/hand-actions.js';
import { scriptInfo } from '../server/cards/status.js';
import { scriptByName } from '../server/cards/registry.js';
import { cantAttack } from '../server/game/combat.js';
import { characteristics } from '../server/game/layers.js';

const EXTRA = [
  ['Dungeoneer Test', '{2}{W}', 'Creature — Human Warrior', 'When this creature enters, venture into the dungeon. (Enter the first room or advance to the next room.)', '3/2'],
  ['Map Test', '{2}', 'Artifact', '{T}: Venture into the dungeon.'],
  ['Ranger Test', '{1}{G}', 'Creature — Elf Ranger', 'Whenever you complete a dungeon, create a 2/2 green Wolf creature token.', '1/1'],
  ['Gargoyle Test', '{2}{W}', 'Artifact Creature — Gargoyle', "As long as you've completed a dungeon, this creature gets +3/+0 and has flying.", '0/4'],
  ['Seeker Test', '{1}{U}', 'Creature — Human Rogue', 'Whenever this creature is dealt damage, venture into the dungeon. Then the moon sings.', '2/2'],
  ['Bear Test', '{1}{G}', 'Creature — Bear', '', '2/2'],
  ['Rock Test', '{1}', 'Artifact', ''],
  ['Paladin Test', '{3}{W}', 'Creature — Giant Knight', 'When this creature enters, you take the initiative.', '4/4'],
  ['Feywild Test', '{3}{U}', 'Creature — Faerie', 'At the beginning of your end step, if you have the initiative, create a 1/1 blue Faerie Dragon creature token with flying.', '2/2'],
  ['Lost Mine of Phandelver', '', 'Dungeon', 'Cave Entrance — Scry 1. (Leads to: Goblin Lair, Mine Tunnels)'],
];
const db = dbWith(EXTRA);
const T = table({ 'Dungeoneer Test': 1, 'Map Test': 1, 'Ranger Test': 1, 'Gargoyle Test': 1, 'Seeker Test': 1, 'Bear Test': 4, 'Rock Test': 2, 'Paladin Test': 1, 'Feywild Test': 1, Plains: 30 }, db);
const { playing, put, resolveAll, choiceOf, choose, zone } = T;
const LOST = 'Lost Mine of Phandelver', MAD = 'Dungeon of the Mad Mage', TOMB = 'Tomb of Annihilation';
const life = (g, p) => g.playerById(p.id).life;
const tap = (g, pid, uid) => g.act(pid, { type: 'activate', uid, index: T.abilities(g, pid, uid)[0].index });
const at = (g, p) => g.playerById(p.id).dungeon;
// resolve the stack, answering the venture prompts with `picks` in order
function run(g, ...picks) {
  for (let i = 0; i < 40; i++) {
    const c = g.choices[0];
    if (c) { assert.ok(picks.length, `an unexpected prompt: ${c.prompt}`); g.act(c.pid, { type: 'choose', id: c.id, values: [].concat(picks.shift()) }); continue; }
    if (!g.priority) break;
    g.tick(g.priority.endsAt);
  }
  assert.equal(picks.length, 0, 'every pick was used');
}

test('the drafter reads venture, "whenever you complete a dungeon" and "if you\'ve completed a dungeon"', () => {
  assert.deepEqual(scriptByName('Dungeoneer Test', db.named('Dungeoneer Test')).triggers[0].do, [{ venture: true }]);
  assert.deepEqual(scriptByName('Map Test', db.named('Map Test')).activated[0].do, [{ venture: true }]);
  assert.equal(scriptByName('Ranger Test', db.named('Ranger Test')).triggers[0].on, 'youCompleteDungeon');
  assert.equal(scriptInfo(db.named('Gargoyle Test')).status, 'full');
});

test('entering a dungeon: its first room triggers (Trapped Entry: each player loses 1 life)', () => {
  const { g, a, b } = playing();
  const [la, lb] = [life(g, a), life(g, b)];
  put(g, a.id, 'Dungeoneer Test');
  const c = choiceOf(g, a.id) || (resolveAll(g), choiceOf(g, a.id));
  assert.match(c.prompt, /choose a dungeon/);
  assert.deepEqual(c.options.map((o) => o.value), [LOST, MAD, TOMB]);
  run(g, TOMB);
  assert.deepEqual(at(g, a), { name: TOMB, room: 0 });
  assert.deepEqual([life(g, a), life(g, b)], [la - 1, lb - 1]);
});

test('a room that leads to two asks which; the last room completes the dungeon, which triggers', () => {
  const { g, a, b } = playing();
  const map = put(g, a.id, 'Map Test');
  put(g, a.id, 'Ranger Test');
  const garg = put(g, a.id, 'Gargoyle Test');
  g.playerById(a.id).dungeon = { name: LOST, room: 1 }; // in the Goblin Lair
  const [la, lb] = [life(g, a), life(g, b)];
  tap(g, a.id, map);
  run(g, 'room:4'); // Dark Pool, not the Storeroom
  assert.deepEqual(at(g, a), { name: LOST, room: 4 });
  assert.deepEqual([life(g, a), life(g, b)], [la + 1, lb - 1]);
  assert.equal(characteristics(g, g.objects.get(garg)).power, 0);
  // untap the map and go on: the Temple of Dumathoin, a card, and the dungeon is done
  g.objects.get(map).tapped = false;
  const hand = zone(g, a.id, 'hand').length;
  tap(g, a.id, map);
  run(g);
  assert.equal(zone(g, a.id, 'hand').length, hand + 1);
  assert.equal(at(g, a), null);
  assert.deepEqual(g.playerById(a.id).dungeonsDone, [LOST]);
  assert.equal(T.tokens(g, 'Wolf').length, 1, 'whenever you complete a dungeon');
  const c = characteristics(g, g.objects.get(garg));
  assert.equal(c.power, 3);
  assert.ok(c.keywords.has('flying'));
});

test("Twisted Caverns and Fungi Cavern last until the venturer's next turn", () => {
  const { g, a, b } = playing();
  const map = put(g, a.id, 'Map Test');
  const bear = put(g, b.id, 'Bear Test');
  g.playerById(a.id).dungeon = { name: MAD, room: 1 };
  tap(g, a.id, map);
  run(g, 'room:3'); // Twisted Caverns: the Bear, the only creature, is its target
  assert.equal(cantAttack(g, g.objects.get(bear)), `it can't attack until ${a.name}'s next turn`);
  g.playerById(a.id).dungeon = { name: LOST, room: 2 };
  g.objects.get(map).tapped = false;
  tap(g, a.id, map);
  run(g, 'room:5'); // Fungi Cavern: -4/-0 on the Bear
  assert.equal(characteristics(g, g.objects.get(bear)).power, -2);
  endTurn(g, a.id); // b's turn: still on
  assert.equal(characteristics(g, g.objects.get(bear)).power, -2);
  assert.ok(cantAttack(g, g.objects.get(bear)));
  endTurn(g, b.id); // a's next turn: gone
  assert.equal(characteristics(g, g.objects.get(bear)).power, 2);
  assert.equal(g.objects.get(bear).untilTurn, undefined);
});

test('Tomb of Annihilation: Sandfall Cell, each player loses 2 unless they sacrifice; the Atropal', () => {
  const { g, a, b } = playing();
  const map = put(g, a.id, 'Map Test');
  const rock = put(g, b.id, 'Rock Test');
  g.playerById(a.id).dungeon = { name: TOMB, room: 1 };
  const [la, lb] = [life(g, a), life(g, b)];
  tap(g, a.id, map);
  // a sacrifices nothing (choosing none: the Map is theirs, but they keep it); b sacrifices the rock
  run(g, [], rock);
  assert.deepEqual(at(g, a), { name: TOMB, room: 3 });
  assert.deepEqual([life(g, a), life(g, b)], [la - 2, lb]);
  assert.equal(g.zones.battlefield.includes(rock), false);
  g.objects.get(map).tapped = false;
  tap(g, a.id, map);
  run(g);
  const atropal = T.tokens(g, 'The Atropal')[0];
  assert.ok(atropal && atropal.controller === a.id);
  assert.ok(characteristics(g, atropal).keywords.has('deathtouch'));
  assert.deepEqual(g.playerById(a.id).dungeonsDone, [TOMB]);
});

test('by hand: a Venture button asks for the dungeon, then the room ability goes on the stack', () => {
  const { g, a } = playing();
  const acts = handActions(db.named('Seeker Test'), scriptInfo(db.named('Seeker Test')));
  const i = acts.findIndex((x) => x.kind === 'venture');
  assert.ok(i >= 0);
  const seeker = put(g, a.id, 'Seeker Test');
  const before = life(g, a);
  g.act(a.id, { type: 'byHand', uid: seeker, i, kind: 'venture' });
  assert.equal(choiceOf(g, a.id).kind, 'byHand');
  choose(g, a.id, [MAD]);
  assert.ok(g.zones.stack.some((u) => g.objects.get(u).ability?.def?.room), 'Yawning Portal is on the stack');
  resolveAll(g);
  assert.equal(life(g, a), before + 1);
  // again: Dungeon Level (scry 1) leads on; the next time it asks which room
  g.playerById(a.id).dungeon = { name: MAD, room: 1 };
  g.act(a.id, { type: 'byHand', uid: seeker, i, kind: 'venture' });
  assert.deepEqual(choiceOf(g, a.id).options.map((o) => o.value), ['room:2', 'room:3']);
  choose(g, a.id, ['room:2']);
  resolveAll(g);
  assert.equal(T.tokens(g, 'Treasure').length, 1);
});

test("Veils of Fear asks every player, you too; Mad Wizard's Lair offers one of the three drawn cards free", () => {
  const { g, a, b } = playing();
  const map = put(g, a.id, 'Map Test');
  g.playerById(a.id).dungeon = { name: TOMB, room: 0 };
  const [la, lb] = [life(g, a), life(g, b)];
  tap(g, a.id, map);
  const handB = zone(g, b.id, 'hand')[0];
  run(g, 'room:1', [], handB); // a keeps their hand and loses 2; b discards
  assert.deepEqual([life(g, a), life(g, b)], [la - 2, lb]);
  assert.equal(g.objects.get(handB)?.zone ?? 'graveyard', 'graveyard');

  // the Lair: the top three are drawn; only those are offered
  g.playerById(a.id).dungeon = { name: MAD, room: 7 };
  const isBear = (u) => g.objects.get(u).card === T.ref('Bear Test');
  if (!zone(g, a.id, 'library').some(isBear)) moveObject(g, g.objects.get(zone(g, a.id, 'hand').find(isBear)), 'library'); // the shuffle dealt every Bear
  const lib = zone(g, a.id, 'library');
  const bears = lib.filter((u) => g.objects.get(u).card === T.ref('Bear Test'));
  for (const u of bears.slice(0, 2)) { lib.splice(lib.indexOf(u), 1); lib.unshift(u); }
  const top = lib.slice(0, 3).map((u) => g.objects.get(u).card);
  g.objects.get(map).tapped = false;
  tap(g, a.id, map);
  for (let i = 0; i < 20 && !g.choices.length && g.priority; i++) g.tick(g.priority.endsAt);
  const c = choiceOf(g, a.id);
  assert.equal(c.kind, 'castFree');
  assert.ok(c.options.length >= 1 && c.options.every((o) => top.includes(o.card)));
  g.act(a.id, { type: 'choose', id: c.id, values: [c.options.find((o) => o.card === T.ref('Bear Test')).value] });
  run(g);
  assert.ok(g.zones.battlefield.some((u) => g.objects.get(u).card === T.ref('Bear Test')), 'the Bear was cast free');
  assert.deepEqual(g.playerById(a.id).dungeonsDone, [MAD]);
});

test('the initiative: taking it ventures into Undercity; combat damage to its holder passes it; their upkeep ventures', () => {
  const { g, a, b } = playing();
  assert.deepEqual(scriptByName('Paladin Test', db.named('Paladin Test')).triggers[0].do, [{ initiative: true }]);
  assert.deepEqual(scriptByName('Feywild Test', db.named('Feywild Test')).triggers[0].if, { haveInitiative: true });
  const bear = put(g, a.id, 'Bear Test');
  put(g, b.id, 'Paladin Test');
  run(g, []); // Secret Entrance: b searches and takes nothing
  assert.equal(g.initiative, b.id);
  assert.deepEqual(at(g, b), { name: 'Undercity', room: 0 });
  assert.equal(g.stateFor(a.id).initiative, b.id);
  // a hits b: a takes the initiative and ventures into Undercity too
  g.act(a.id, { type: 'nextStep', to: 'attackers' });
  g.act(a.id, { type: 'attack', uid: bear, target: b.id });
  g.act(a.id, { type: 'declareAttackers' });
  run(g);
  g.act(b.id, { type: 'declareBlockers' });
  run(g);
  g.act(a.id, { type: 'combatDamage' });
  run(g, []);
  assert.equal(g.initiative, a.id);
  assert.deepEqual(at(g, a), { name: 'Undercity', room: 0 });
  assert.deepEqual(at(g, b), { name: 'Undercity', room: 0 }, 'b stays where they were');
  // a's next upkeep: the Forge or the Lost Well
  endTurn(g, a.id);
  endTurn(g, b.id);
  const c = choiceOf(g, a.id);
  assert.deepEqual(c.options.map((o) => o.value), ['room:1', 'room:2']);
  choose(g, a.id, ['room:1']); // the Forge: two counters on the Bear
  run(g, bear);
  assert.equal(g.objects.get(bear).counters['+1/+1'], 2);
});

test("Throne of the Dead Three: a creature from the top ten with three counters and hexproof until your next turn; a leaving holder passes the initiative", () => {
  const { g, a, b } = playing();
  const map = put(g, a.id, 'Map Test');
  g.playerById(a.id).dungeon = { name: 'Undercity', room: 6 };
  const lib = zone(g, a.id, 'library');
  const bear = lib.find((u) => g.objects.get(u).card === T.ref('Bear Test'));
  lib.splice(lib.indexOf(bear), 1); lib.unshift(bear);
  tap(g, a.id, map);
  for (let i = 0; i < 20 && !g.choices.length && g.priority; i++) g.tick(g.priority.endsAt);
  const c = choiceOf(g, a.id);
  const pick = c.options.find((o) => o.card === T.ref('Bear Test')).value;
  run(g, pick);
  const got = g.zones.battlefield.map((u) => g.objects.get(u)).find((o) => o.card === T.ref('Bear Test') && o.controller === a.id);
  assert.equal(got.counters['+1/+1'], 3);
  assert.ok(characteristics(g, got).keywords.has('hexproof'));
  assert.deepEqual(g.playerById(a.id).dungeonsDone, ['Undercity']);

  const { g: g3, a: x, b: y, c: z } = playing(3);
  g3.initiative = z.id;
  playerLeaves(g3, g3.playerById(z.id), 'conceded');
  assert.equal(g3.initiative, g3.turn.active);
  assert.deepEqual(g3.playerById(g3.turn.active).dungeon, { name: 'Undercity', room: 0 });
  assert.ok([x.id, y.id].includes(g3.initiative));
});

test('the table is told which card the dungeon is, and where each room is on it', () => {
  const { g, a, b } = playing();
  g.playerById(a.id).dungeon = { name: LOST, room: 2 };
  for (const me of [a.id, b.id]) { // everyone at the table sees it
    const st = g.stateFor(me), d = st.players.find((p) => p.id === a.id).dungeon;
    assert.deepEqual([d.name, d.room, d.card], [LOST, 2, db.named(LOST).id]);
    assert.equal(st.cards[d.card].name, LOST);
  }
  g.playerById(a.id).dungeon = { name: TOMB, room: 0 }; // a card the index lacks: the rooms' words are drawn instead
  assert.equal(g.stateFor(a.id).players.find((p) => p.id === a.id).dungeon.card, null);

  assert.deepEqual(Object.keys(DUNGEON_ROOMS), Object.keys(DUNGEONS));
  for (const [name, rooms] of Object.entries(DUNGEONS)) {
    assert.deepEqual(DUNGEON_ROOMS[name].map(([n]) => n), rooms.map((r) => r.name), name);
    const boxes = DUNGEON_ROOMS[name].map(([, x]) => x);
    boxes.forEach(([l, t, r, btm], i) => {
      assert.ok(l > 0 && t > 0 && l < r && t < btm && r < 488 && btm < 680, `${name} room ${i}`);
      boxes.slice(i + 1).forEach((o) => assert.ok(o[0] >= r || o[2] <= l || o[1] >= btm || o[3] <= t, `${name}: room ${i} overlaps another`));
    });
  }
  assert.equal(roomBox('Nowhere', 0), null);
});

test('a dungeon\'s whole printed card is served; other cards only their art', async () => {
  const id = '5c446a7f-0301-4343-b0df-146cf2db605b', other = '6bbd0bf6-cb22-431f-be1b-e76febf68cfc', art = 'https://cards.scryfall.io/art_crop/front/5/9/x.jpg?1';
  const cards = { [id]: { type: 'Dungeon', art }, [other]: { type: 'Instant', art } }, asked = [];
  const fetchFn = async (url) => { asked.push(url); return new Response('map'); };
  const dir = tempDir('dungeon-art');
  assert.ok(await cachedArt(dir, { get: (x) => cards[x] }, `${id}-card.jpg`, fetchFn));
  assert.deepEqual(asked, ['https://cards.scryfall.io/large/front/5/9/x.jpg?1']);
  assert.equal(await cachedArt(dir, { get: (x) => cards[x] }, `${other}-card.jpg`, fetchFn), null);
});

test('a rematch starts afresh: no dungeon, completed dungeons, initiative, or anything else a card left on a player', () => {
  const { g, a, b } = playing();
  const p = g.playerById(a.id);
  p.dungeon = { name: TOMB, room: 2 }; p.dungeonsDone = [LOST];
  p.speed = 4; p.sunsCast = 1; g.playerById(b.id).silencedTurn = 1;
  g.initiative = a.id; g.monarch = b.id; g.day = 'night';
  const g2 = g.constructor.fromJSON(JSON.parse(JSON.stringify(g)), { db }); // …also after the server restarted
  for (const game of [g, g2]) {
    for (const q of game.players) q.connected = true;
    game.act(b.id, { type: 'concede' });
    game.act(a.id, { type: 'rematch' });
    const me = game.playerById(a.id);
    assert.equal(me.dungeon, null);
    assert.deepEqual(me.dungeonsDone, []);
    assert.deepEqual([me.speed, me.sunsCast, game.playerById(b.id).silencedTurn, game.initiative, game.monarch, game.day], Array(6).fill(undefined));
    assert.ok(me.deck && me.token && me.stops && me.name, 'who sits there, with which deck, stays');
    assert.equal(game.stateFor(b.id).players.find((x) => x.id === a.id).dungeon, null);
  }
});

test('the dungeons to choose from come as cards', () => {
  const { g, a } = playing();
  const map = put(g, a.id, 'Map Test');
  tap(g, a.id, map);
  for (let i = 0; i < 20 && !g.choices.length && g.priority; i++) g.tick(g.priority.endsAt);
  const st = g.stateFor(a.id), o = st.choice.options.find((x) => x.value === LOST);
  assert.equal(st.cards[o.card].name, LOST);
});
