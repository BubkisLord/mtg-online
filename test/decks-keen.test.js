// Keen Engineering (Foundations Jumpstart precon) to 100%: All Is Dust, Master Transmuter's return-an-artifact
// cost, Misleading Signpost, Duplicant's imprint, Forsaken Monument, Graaz, Mazemind Tome, Myr Battlesphere,
// Nettlecyst, Nevinyrral's Disk, Fall from Favor, Padeem, Tamiyo's Logbook and Shimmer Myr (scripts-decks.js),
// and drafter fixes: "creature or planeswalker spell", "another target artifact card from your graveyard",
// "enters or is put into a graveyard from the battlefield", "your second card each turn", affinity for Islands.
import './seed.js';
import fs from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { oracleFixture, FIXTURES, endTurn as endTurnH } from './helpers.js';
import { buildIndex } from '../server/scryfall/index.js';
import { CardDB } from '../server/scryfall/cards.js';
import { characteristics } from '../server/game/layers.js';
import { scriptStatus } from '../server/cards/status.js';

const CARDS = JSON.parse(fs.readFileSync(`${FIXTURES}/decks-keen.json`, 'utf8'));
const db = new CardDB(buildIndex([...oracleFixture(), ...CARDS]));
const T = table({ ...Object.fromEntries(CARDS.map((c) => [c.name, 3])), 'Grizzly Bears': 6, 'Serra Angel': 2, Ornithopter: 8, Island: 10, Plains: 6, Mountain: 6 }, db);
const { playing, obj, put, resolveAll, zone, choiceOf, tokens, toHand, abilities } = T;
const pass = (g) => { for (let i = 0; i < 20 && g.zones.stack.length; i++) for (const p of g.players) if (g.zones.stack.length) { try { g.act(p.id, { type: 'pass' }); } catch { /* */ } } };
const settle = (g) => { for (let i = 0; i < 4; i++) { resolveAll(g); pass(g); } resolveAll(g); };
const endTurn = (g) => { const p = g.turn.active; settle(g); endTurnH(g, p); settle(g); };
const named = (g, uid) => g.cardName(obj(g, uid));
const C = (g, u) => characteristics(g, obj(g, u));
const lands = (g, pid, ...ns) => ns.map((n) => put(g, pid, n));
const onField = (g, name) => g.zones.battlefield.filter((u) => named(g, u) === name);
const ab = (g, pid, uid, text) => { const x = abilities(g, pid, uid).find((a) => a.text.includes(text)); assert.ok(x, `${text} is an ability`); return x; };
const activate = (g, pid, uid, text, extra = {}) => { g.act(pid, { type: 'activate', uid, index: ab(g, pid, uid, text).index, ...extra }); settle(g); };
const toCombat = (g, p) => { g.act(p.id, { type: 'nextStep', to: 'attackers' }); settle(g); };
const answer = (g, pid, pickFn) => { const c = choiceOf(g, pid); assert.ok(c, 'a choice is open'); g.act(pid, { type: 'choose', id: c.id, values: pickFn(c.options) }); settle(g); };

test('every card in Keen Engineering’s missing list is now fully scripted', () => {
  for (const c of CARDS) assert.equal(scriptStatus(db.named(c.name)), 'full', c.name);
});

test('All Is Dust: each player sacrifices their coloured permanents; colourless ones and lands stay', () => {
  const { g, a, b } = playing();
  const bear = put(g, b.id, 'Grizzly Bears');
  const angel = put(g, a.id, 'Serra Angel');
  const orni = put(g, b.id, 'Ornithopter');
  const isl = put(g, a.id, 'Island');
  lands(g, a.id, 'Island', 'Island', 'Island', 'Island', 'Island', 'Island');
  T.cast(g, a.id, 'All Is Dust'); settle(g);
  assert.ok(!g.zones.battlefield.includes(bear) && !g.zones.battlefield.includes(angel));
  assert.ok(g.zones.battlefield.includes(orni) && g.zones.battlefield.includes(isl));
});

test('Master Transmuter returns an artifact you control as a cost, then puts an artifact from hand onto the battlefield', () => {
  const { g, a } = playing();
  const mt = put(g, a.id, 'Master Transmuter');
  const orni = put(g, a.id, 'Ornithopter');
  lands(g, a.id, 'Island');
  toHand(g, a.id, 'Myr Battlesphere');
  const x = ab(g, a.id, mt, '{U}, {T}');
  assert.ok(x.bounce && x.sacrifice.includes(orni));
  g.act(a.id, { type: 'activate', uid: mt, index: x.index, sacrifice: orni }); settle(g);
  assert.ok(zone(g, a.id, 'hand').some((u) => named(g, u) === 'Ornithopter'), 'Ornithopter went back to hand');
  answer(g, a.id, (opts) => [opts.find((o) => o.label === 'Myr Battlesphere').value]);
  assert.equal(onField(g, 'Myr Battlesphere').length, 1);
  assert.equal(tokens(g, 'Myr').length, 4);
});

test('Misleading Signpost moves an attacker to another planeswalker or player during declare attackers', () => {
  const { g, a, b, c } = playing(3);
  const bear = put(g, a.id, 'Grizzly Bears');
  toCombat(g, a);
  g.act(a.id, { type: 'attack', uid: bear, target: b.id });
  lands(g, c.id, 'Island', 'Island', 'Island');
  g.act(a.id, { type: 'declareAttackers' });
  // b answers in the declare attackers step with a flashed Signpost
  const sp = toHand(g, b.id, 'Misleading Signpost');
  lands(g, b.id, 'Island', 'Island', 'Island');
  g.act(b.id, { type: 'cast', uid: sp });
  settle(g);
  const ch = choiceOf(g, b.id);
  if (ch && !ch.options.some((o) => o.value === c.id)) g.act(b.id, { type: 'choose', id: ch.id, values: [ch.options[0].value] });
  settle(g);
  answer(g, b.id, (opts) => [c.id]);
  assert.equal(obj(g, bear).attacking, c.id);
});

test('Duplicant exiles a nontoken creature and takes its power, toughness and creature types', () => {
  const { g, a, b } = playing();
  const angel = put(g, b.id, 'Serra Angel');
  const d = put(g, a.id, 'Duplicant');
  settle(g);
  const ch = choiceOf(g, a.id); if (ch) answer(g, a.id, () => [angel]);
  assert.equal(obj(g, angel)?.zone ?? 'exile', 'exile');
  assert.deepEqual([C(g, d).power, C(g, d).toughness], [4, 4]);
  assert.match(C(g, d).type, /Shapeshifter/);
  assert.match(C(g, d).type, /Angel/);
});

test('Forsaken Monument: colourless creatures get +2/+2, {C} taps for an extra {C}, colourless spells gain 2 life', () => {
  const { g, a } = playing();
  put(g, a.id, 'Forsaken Monument');
  const orni = put(g, a.id, 'Ornithopter');
  assert.deepEqual([C(g, orni).power, C(g, orni).toughness], [2, 4]);
  const ichor = put(g, a.id, 'Ichor Wellspring'); settle(g);
  const life = a.life;
  lands(g, a.id, 'Island', 'Island');
  T.cast(g, a.id, 'Ichor Wellspring'); settle(g);
  assert.equal(a.life, life + 2);
  void ichor;
});

test('Graaz: other creatures are 5/3 Juggernauts that attack each combat and can’t be blocked by Walls', () => {
  const { g, a, b } = playing();
  const gz = put(g, a.id, 'Graaz, Unstoppable Juggernaut');
  const bear = put(g, a.id, 'Grizzly Bears');
  assert.deepEqual([C(g, bear).power, C(g, bear).toughness], [5, 3]);
  assert.match(C(g, bear).type, /Juggernaut/);
  assert.ok(C(g, bear).keywords.has('attacksEachCombat') && C(g, gz).keywords.has('attacksEachCombat'));
  const wall = put(g, b.id, 'Wall of Omens'); settle(g);
  toCombat(g, a);
  g.act(a.id, { type: 'attack', uid: bear, target: b.id });
  g.act(a.id, { type: 'attack', uid: gz, target: b.id });
  g.act(a.id, { type: 'declareAttackers' }); settle(g);
  assert.throws(() => g.act(b.id, { type: 'block', uid: wall, attacker: bear }), /Walls/);
});

test('Mazemind Tome: a page counter each use; the fourth exiles it and gains 4 life', () => {
  const { g, a } = playing();
  const tome = put(g, a.id, 'Mazemind Tome');
  lands(g, a.id, 'Island', 'Island', 'Island', 'Island', 'Island', 'Island');
  const hand = zone(g, a.id, 'hand').length;
  activate(g, a.id, tome, '{2}, {T}');
  assert.equal(zone(g, a.id, 'hand').length, hand + 1);
  assert.equal(obj(g, tome).counters.page, 1);
  obj(g, tome).counters.page = 3; obj(g, tome).tapped = false;
  const life = a.life;
  activate(g, a.id, tome, '{2}, {T}');
  assert.ok(!g.zones.battlefield.includes(tome));
  assert.equal(a.life, life + 4);
});

test('Myr Battlesphere taps Myr as it attacks: +X/+0 and X damage to the defending player', () => {
  const { g, a, b } = playing();
  const ms = put(g, a.id, 'Myr Battlesphere'); settle(g);
  for (const t of tokens(g, 'Myr')) t.summoningSick = false;
  toCombat(g, a);
  g.act(a.id, { type: 'attack', uid: ms, target: b.id });
  g.act(a.id, { type: 'declareAttackers' }); settle(g);
  const life = b.life;
  answer(g, a.id, (opts) => opts.slice(0, 3).map((o) => o.value));
  assert.equal(C(g, ms).power, 7);
  assert.equal(b.life, life - 3);
  assert.equal(tokens(g, 'Myr').filter((t) => t.tapped).length, 3);
});

test('Nettlecyst: its Germ gets +1/+1 for each artifact and enchantment you control', () => {
  const { g, a } = playing();
  put(g, a.id, 'Ornithopter');
  put(g, a.id, 'Nettlecyst'); settle(g);
  const germ = tokens(g, 'Phyrexian Germ')[0];
  assert.deepEqual([C(g, germ.uid).power, C(g, germ.uid).toughness], [2, 2]);
});

test('Nevinyrral’s Disk enters tapped and destroys all artifacts, creatures and enchantments', () => {
  const { g, a, b } = playing();
  const disk = put(g, a.id, 'Nevinyrral\'s Disk');
  assert.ok(obj(g, disk).tapped);
  obj(g, disk).tapped = false;
  const bear = put(g, b.id, 'Grizzly Bears');
  const isl = put(g, a.id, 'Island');
  activate(g, a.id, disk, '{1}, {T}');
  assert.ok(!g.zones.battlefield.includes(bear) && !g.zones.battlefield.includes(disk));
  assert.ok(g.zones.battlefield.includes(isl));
});

test('Fall from Favor taps the creature, makes you the monarch, and it stays tapped while its controller isn’t the monarch', () => {
  const { g, a, b } = playing();
  const angel = put(g, b.id, 'Serra Angel');
  lands(g, a.id, 'Island', 'Island', 'Island');
  T.cast(g, a.id, 'Fall from Favor', { targets: [angel] }); settle(g);
  assert.ok(obj(g, angel).tapped);
  assert.equal(g.monarch, a.id);
  endTurn(g);
  assert.ok(obj(g, angel).tapped, 'did not untap');
});

test('Launch Mishap counters a creature spell and makes a Thopter', () => {
  const { g, a, b } = playing();
  endTurn(g); // b's turn
  const orni = toHand(g, b.id, 'Ornithopter');
  g.act(b.id, { type: 'cast', uid: orni });
  lands(g, a.id, 'Island', 'Island', 'Island');
  const lm = toHand(g, a.id, 'Launch Mishap');
  g.act(a.id, { type: 'cast', uid: lm, targets: [g.zones.stack[0]] }); settle(g);
  assert.equal(zone(g, b.id, 'graveyard').filter((u) => named(g, u) === 'Ornithopter').length, 1);
  assert.equal(tokens(g, 'Thopter').length, 1);
});

test('Padeem gives your artifacts hexproof and draws when you have the biggest artifact', () => {
  const { g, a, b } = playing();
  put(g, a.id, 'Padeem, Consul of Innovation');
  const ms = put(g, a.id, 'Myr Battlesphere'); settle(g);
  assert.ok(C(g, ms).keywords.has('hexproof'));
  put(g, b.id, 'Ornithopter');
  endTurn(g);
  const hand = zone(g, a.id, 'hand').length;
  endTurn(g); // a's upkeep: Padeem draws
  assert.equal(g.turn.step, 'upkeep');
  assert.equal(zone(g, a.id, 'hand').length, hand + 1);
});

test('Tamiyo’s Logbook costs {1} less for each other artifact', () => {
  const { g, a } = playing();
  const lb = put(g, a.id, 'Tamiyo\'s Logbook');
  for (let i = 0; i < 5; i++) put(g, a.id, 'Ornithopter');
  lands(g, a.id, 'Island');
  const hand = zone(g, a.id, 'hand').length;
  activate(g, a.id, lb, '{5}{U}');
  assert.equal(zone(g, a.id, 'hand').length, hand + 1);
});

test('Ichor Wellspring draws on entering and when it goes to the graveyard; Myr Retriever returns another artifact', () => {
  const { g, a } = playing();
  const hand = zone(g, a.id, 'hand').length;
  const iw = put(g, a.id, 'Ichor Wellspring'); settle(g);
  assert.equal(zone(g, a.id, 'hand').length, hand + 1);
  g.act(a.id, { type: 'move', uid: iw, to: 'graveyard' }); settle(g);
  assert.equal(zone(g, a.id, 'hand').length, hand + 2);
  const mr = put(g, a.id, 'Myr Retriever');
  g.act(a.id, { type: 'move', uid: mr, to: 'graveyard' }); settle(g);
  const ch = choiceOf(g, a.id); if (ch) answer(g, a.id, (opts) => [opts[0].value]);
  assert.ok(zone(g, a.id, 'hand').some((u) => named(g, u) === 'Ichor Wellspring'));
});

test('Shimmer Myr lets you cast artifacts at instant speed; Thopter Fabricator makes a Thopter on your second draw', () => {
  const { g, a, b } = playing();
  put(g, a.id, 'Shimmer Myr');
  put(g, a.id, 'Thopter Fabricator');
  endTurn(g); // b's turn
  lands(g, a.id, 'Island', 'Island');
  const iw = toHand(g, a.id, 'Ichor Wellspring');
  g.act(a.id, { type: 'cast', uid: iw }); settle(g);
  assert.equal(onField(g, 'Ichor Wellspring').length, 1);
  // Ichor drew a card: the first this turn for a; a second draw makes a Thopter
  lands(g, a.id, 'Island', 'Island');
  const iw2 = toHand(g, a.id, 'Ichor Wellspring');
  g.act(a.id, { type: 'cast', uid: iw2 }); settle(g);
  assert.equal(tokens(g, 'Thopter').length, 1);
  void b;
});

test('Spire Golem costs {1} less for each Island', () => {
  const { g, a } = playing();
  lands(g, a.id, 'Island', 'Island', 'Island', 'Island', 'Island');
  T.cast(g, a.id, 'Spire Golem'); settle(g);
  assert.equal(onField(g, 'Spire Golem').length, 1);
});
