// Precon staples: the most common cards across the imported precon library (data/decks/precon-*),
// scripted so precon games need the sandbox less. Mana that follows the commander or an opponent's
// lands, fetch lands, check and battle lands, ramp spells, equipment, removal and card draw.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Game, GameError } from '../server/game/engine.js';
import { fixtureDb, deckOf } from './helpers.js';
import { keywordsOf } from '../server/game/layers.js';
import { scriptStatus } from '../server/cards/status.js';
import { handLimit } from '../server/game/turns.js';

const db = fixtureDb();
const ref = (name) => db.named(name).id;
const NEW = ['Arcane Signet', 'Command Tower', 'Exotic Orchard', 'Fellwar Stone', 'Temple of the False God', 'Path of Ancestry', "Commander's Sphere", 'Mind Stone', 'Reliquary Tower', "Rogue's Passage", 'Evolving Wilds', 'Terramorphic Expanse', 'Fabled Passage', 'Cultivate', 'Farseek', 'Sulfur Falls', 'Clifftop Retreat', 'Isolated Chapel', 'Hinterland Harbor', 'Drowned Catacomb', 'Sunpetal Grove', 'Dragonskull Summit', 'Woodland Cemetery', 'Rootbound Crag', 'Prairie Stream', 'Canopy Vista', 'Smoldering Marsh', 'Sunken Hollow', 'Cinder Glade', 'Seaside Citadel', 'Irrigated Farmland', 'Lightning Greaves', 'Swiftfoot Boots', 'Path to Exile', 'Harmonize', "Night's Whisper", 'Beast Within'];
const DECK = Object.fromEntries([...NEW, "Atraxa, Praetors' Voice", 'Grizzly Bears', 'Serra Angel'].map((n) => [n, 4]).concat([['Plains', 12], ['Island', 12], ['Swamp', 12], ['Mountain', 12], ['Forest', 12]]));

function playing(n = 2) {
  const g = new Game('TEST', { db });
  if (n > 2) g.setOption('mode', 'ffa');
  const byPid = {};
  for (let i = 0; i < n; i++) {
    const p = g.addPlayer(`P${i}`, { account: `p${i}` });
    const d = deckOf(db, `deck-${i}`, DECK);
    g.chooseDeck(p.id, d); g.setReady(p.id, true);
    byPid[p.id] = d;
  }
  g.start(byPid);
  for (const p of g.players) if (!p.kept) g.act(p.id, { type: 'keep' });
  return { g, a: g.players[0], b: g.players[1], c: g.players[2] };
}
const zone = (g, pid, z) => g.zones.byPlayer[pid][z];
const obj = (g, uid) => g.objects.get(uid);
const names = (g, uids) => uids.map((u) => g.cardNameByRef(obj(g, u).card));
const throwsGame = (fn, re) => assert.throws(fn, (e) => e instanceof GameError && (!re || re.test(e.message)));
function toHand(g, pid, name) {
  const lib = zone(g, pid, 'library');
  const uid = lib.find((u) => obj(g, u).card === ref(name));
  assert.ok(uid, `${name} is in the library`);
  g.act(pid, { type: 'peek', n: lib.length });
  g.act(pid, { type: 'peekDone', hand: [uid] });
  return zone(g, pid, 'hand').at(-1);
}
// Onto the battlefield without casting (setting up a board), ready to attack and tap.
function put(g, pid, name) {
  g.act(pid, { type: 'move', uid: toHand(g, pid, name), to: 'battlefield', free: true });
  const uid = g.zones.battlefield.findLast((u) => obj(g, u).card === ref(name));
  obj(g, uid).summoningSick = false;
  return uid;
}
const lands = (g, pid, ...ns) => ns.map((n) => put(g, pid, n));
const cast = (g, pid, name, extra = {}) => { g.act(pid, { type: 'cast', uid: extra.uid || toHand(g, pid, name), ...extra }); return g.zones.stack.at(-1); };
// Let every window run out (nobody responds) until the stack is empty or someone must choose.
function resolveAll(g) {
  for (let i = 0; i < 50 && g.priority && !g.choices.length; i++) g.tick(g.priority.endsAt);
}
const choiceOf = (g, pid) => g.choices.find((c) => c.pid === pid);
const choose = (g, pid, values) => g.act(pid, { type: 'choose', id: choiceOf(g, pid).id, values });
const life = (g, p) => g.playerById(p.id).life;
const onField = (g, name) => g.zones.battlefield.filter((u) => obj(g, u).card === ref(name));

const toAttackers = (g, p) => g.act(p.id, { type: 'nextStep', to: 'attackers' });
const sources = (g, pid) => g.stateFor(pid).mana.sources;
const abilities = (g, pid, uid) => g.stateFor(pid).mana.abilities[uid];

test('the precon staples are scripted (Path of Ancestry and Irrigated Farmland partly)', () => {
  for (const n of NEW) assert.equal(scriptStatus(db.named(n)), /Path of Ancestry|Irrigated Farmland/.test(n) ? 'partial' : 'full', n);
});

test("Command Tower and Arcane Signet tap for the commander's colours, and for nothing without one", () => {
  const { g, a } = playing();
  const tower = put(g, a.id, 'Command Tower');
  const signet = put(g, a.id, 'Arcane Signet');
  assert.equal(sources(g, a.id)[tower], undefined, 'no commander: no mana');
  const atraxa = toHand(g, a.id, "Atraxa, Praetors' Voice");
  obj(g, atraxa).isCommander = true;
  for (const u of [tower, signet]) assert.deepEqual(sources(g, a.id)[u].units, [['W', 'U', 'B', 'G']]);
  g.act(a.id, { type: 'tap', uid: tower, mana: 'B' });
  assert.equal(g.playerById(a.id).manaPool.B, 1);
});

test("Exotic Orchard and Fellwar Stone make what an opponent's lands could", () => {
  const { g, a, b } = playing();
  const orchard = put(g, a.id, 'Exotic Orchard');
  const stone = put(g, a.id, 'Fellwar Stone');
  assert.equal(sources(g, a.id)[orchard], undefined, 'the opponent has no lands');
  put(g, a.id, 'Forest'); // my own lands don't count
  put(g, b.id, 'Mountain'); put(g, b.id, 'Sulfur Falls');
  for (const u of [orchard, stone]) assert.deepEqual(sources(g, a.id)[u].units, [['U', 'R']]);
});

test('Temple of the False God makes {C}{C} only with five or more lands', () => {
  const { g, a } = playing();
  const temple = put(g, a.id, 'Temple of the False God');
  lands(g, a.id, 'Plains', 'Plains', 'Plains');
  assert.equal(sources(g, a.id)[temple], undefined);
  lands(g, a.id, 'Plains');
  assert.deepEqual(sources(g, a.id)[temple].units, [['C'], ['C']]);
});

test('Evolving Wilds and Terramorphic Expanse fetch a basic land tapped; Fabled Passage untaps it with four lands', () => {
  const { g, a } = playing();
  for (const name of ['Evolving Wilds', 'Terramorphic Expanse']) {
    const w = put(g, a.id, name);
    assert.equal(abilities(g, a.id, w)[0].ok, true);
    g.act(a.id, { type: 'activate', uid: w, index: 0 });
    assert.deepEqual(onField(g, name), [], 'sacrificed');
    resolveAll(g);
    const c = choiceOf(g, a.id);
    assert.ok(c.options.every((o) => /^(Plains|Island|Swamp|Mountain|Forest)$/.test(o.label)));
    choose(g, a.id, [c.options.find((o) => o.label === 'Forest').value]);
    resolveAll(g);
    assert.equal(obj(g, onField(g, 'Forest').at(-1)).tapped, true);
  }
  lands(g, a.id, 'Plains');
  const fp = put(g, a.id, 'Fabled Passage');
  g.act(a.id, { type: 'activate', uid: fp, index: 0 });
  resolveAll(g);
  choose(g, a.id, [choiceOf(g, a.id).options.find((o) => o.label === 'Island').value]);
  resolveAll(g);
  assert.equal(obj(g, onField(g, 'Island').at(-1)).tapped, false, 'four lands: untapped');
});

test('Cultivate: up to two basic lands, one onto the battlefield tapped and the other into your hand', () => {
  const { g, a } = playing();
  lands(g, a.id, 'Forest', 'Forest', 'Forest');
  const hand = zone(g, a.id, 'hand').length;
  cast(g, a.id, 'Cultivate');
  resolveAll(g);
  const c = choiceOf(g, a.id);
  assert.equal(c.max, 2);
  const forests = c.options.filter((o) => o.label === 'Forest');
  assert.equal(forests.length, 2, 'two copies of the same land can be taken');
  const island = c.options.find((o) => o.label === 'Island').value;
  choose(g, a.id, [forests[0].value, island]);
  resolveAll(g);
  assert.equal(onField(g, 'Forest').length, 4);
  assert.equal(obj(g, onField(g, 'Forest').at(-1)).tapped, true);
  assert.ok(zone(g, a.id, 'hand').some((u) => obj(g, u).card === ref('Island')));
  assert.equal(zone(g, a.id, 'hand').length, hand + 1, '+1 fetched, -1 cast, +1 Island');
});

test('Farseek finds a Plains, Island, Swamp or Mountain (not a Forest), tapped', () => {
  const { g, a } = playing();
  lands(g, a.id, 'Forest', 'Forest');
  cast(g, a.id, 'Farseek');
  resolveAll(g);
  const c = choiceOf(g, a.id);
  const labels = c.options.map((o) => o.label);
  assert.ok(!labels.includes('Forest') && labels.includes('Plains') && labels.includes('Smoldering Marsh'), 'a nonbasic with the type counts (Swamp Mountain)');
  assert.ok(!labels.includes('Sulfur Falls'), 'a land with no basic land type does not');
  choose(g, a.id, [c.options.find((o) => o.label === 'Swamp').value]);
  resolveAll(g);
  assert.equal(obj(g, onField(g, 'Swamp').at(-1)).tapped, true);
});

test('check lands enter tapped without one of their types; battle lands without two basic lands', () => {
  const { g, a } = playing();
  assert.equal(obj(g, put(g, a.id, 'Sulfur Falls')).tapped, true);
  put(g, a.id, 'Island');
  assert.equal(obj(g, put(g, a.id, 'Sulfur Falls')).tapped, false);
  assert.equal(obj(g, put(g, a.id, 'Prairie Stream')).tapped, true, 'one basic land');
  put(g, a.id, 'Plains');
  assert.equal(obj(g, put(g, a.id, 'Prairie Stream')).tapped, false, 'two basic lands');
  assert.equal(obj(g, put(g, a.id, 'Seaside Citadel')).tapped, true);
  assert.equal(obj(g, put(g, a.id, 'Path of Ancestry')).tapped, true);
});

test("Mind Stone and Commander's Sphere sacrifice to draw a card", () => {
  const { g, a } = playing();
  lands(g, a.id, 'Plains');
  const ms = put(g, a.id, 'Mind Stone');
  const sp = put(g, a.id, "Commander's Sphere");
  const n = zone(g, a.id, 'hand').length;
  g.act(a.id, { type: 'activate', uid: ms, index: 0 });
  resolveAll(g);
  g.act(a.id, { type: 'activate', uid: sp, index: 0 });
  resolveAll(g);
  assert.equal(zone(g, a.id, 'hand').length, n + 2);
  assert.deepEqual([...onField(g, 'Mind Stone'), ...onField(g, "Commander's Sphere")], []);
});

test('Reliquary Tower: no maximum hand size', () => {
  const { g, a, b } = playing();
  assert.equal(handLimit(g, a.id), 7);
  put(g, a.id, 'Reliquary Tower');
  assert.equal(handLimit(g, a.id), Infinity);
  assert.equal(handLimit(g, b.id), 7);
});

test("Rogue's Passage makes a creature unblockable this turn", () => {
  const { g, a, b } = playing();
  lands(g, a.id, 'Plains', 'Plains', 'Plains', 'Plains');
  const rp = put(g, a.id, "Rogue's Passage");
  const bears = put(g, a.id, 'Grizzly Bears');
  const wall = put(g, b.id, 'Serra Angel');
  g.act(a.id, { type: 'activate', uid: rp, index: 0, targets: [bears] });
  resolveAll(g);
  toAttackers(g, a);
  g.act(a.id, { type: 'attack', uid: bears, target: b.id });
  g.act(a.id, { type: 'declareAttackers' });
  resolveAll(g);
  throwsGame(() => g.act(b.id, { type: 'block', uid: wall, attacker: bears }), /can't be blocked/);
});

test('Lightning Greaves gives haste and shroud for equip {0}; Swiftfoot Boots hexproof and haste', () => {
  const { g, a } = playing();
  lands(g, a.id, 'Plains');
  const gr = put(g, a.id, 'Lightning Greaves');
  const bears = put(g, a.id, 'Grizzly Bears');
  assert.equal(abilities(g, a.id, gr)[0].text, 'Equip {0}');
  g.act(a.id, { type: 'activate', uid: gr, index: 0, targets: [bears] });
  resolveAll(g);
  assert.ok(keywordsOf(g, obj(g, bears)).has('haste') && keywordsOf(g, obj(g, bears)).has('shroud'));
  const boots = put(g, a.id, 'Swiftfoot Boots');
  const angel = put(g, a.id, 'Serra Angel');
  g.act(a.id, { type: 'activate', uid: boots, index: 0, targets: [angel] });
  resolveAll(g);
  assert.ok(keywordsOf(g, obj(g, angel)).has('hexproof') && keywordsOf(g, obj(g, angel)).has('haste'));
});

test("Path to Exile exiles a creature; its controller may fetch a basic land, tapped", () => {
  const { g, a, b } = playing();
  lands(g, a.id, 'Plains');
  const angel = put(g, b.id, 'Serra Angel');
  cast(g, a.id, 'Path to Exile', { targets: [angel] });
  resolveAll(g);
  assert.ok(g.zones.exile.some((u) => obj(g, u).card === ref('Serra Angel')));
  const c = choiceOf(g, b.id);
  assert.ok(c, 'the creature\'s controller searches');
  assert.equal(c.min, 0, 'they may');
  choose(g, b.id, [c.options.find((o) => o.label === 'Mountain').value]);
  resolveAll(g);
  const m = onField(g, 'Mountain').at(-1);
  assert.equal(obj(g, m).controller, b.id);
  assert.equal(obj(g, m).tapped, true);
});

test("Harmonize draws three; Night's Whisper draws two and costs 2 life", () => {
  const { g, a } = playing();
  const forests = lands(g, a.id, 'Forest', 'Forest', 'Forest', 'Forest');
  lands(g, a.id, 'Swamp', 'Swamp');
  let n = zone(g, a.id, 'hand').length;
  cast(g, a.id, 'Harmonize', { pay: forests });
  resolveAll(g);
  assert.equal(zone(g, a.id, 'hand').length, n + 3);
  n = zone(g, a.id, 'hand').length;
  cast(g, a.id, "Night's Whisper");
  resolveAll(g);
  assert.equal(zone(g, a.id, 'hand').length, n + 2);
  assert.equal(g.playerById(a.id).life, 18);
});

test('Beast Within destroys a permanent and its controller gets a 3/3 Beast', () => {
  const { g, a, b } = playing();
  lands(g, a.id, 'Forest', 'Forest', 'Forest');
  const tower = put(g, b.id, 'Reliquary Tower');
  cast(g, a.id, 'Beast Within', { targets: [tower] });
  resolveAll(g);
  assert.deepEqual(onField(g, 'Reliquary Tower'), []);
  const beast = g.zones.battlefield.map((u) => obj(g, u)).find((o) => o.token?.name === 'Beast');
  assert.equal(beast.controller, b.id);
  assert.deepEqual(beast.token.pt, [3, 3]);
});
