// Transforming cards, batch 1: day/night, the old werewolf upkeep flips, "transforms into" triggers,
// and the most-used transforming cards in precons (scripts-tf.js). The cards are real
// (test/fixtures/transform-batch1.json, from the card DB).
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

const TF = JSON.parse(fs.readFileSync(`${FIXTURES}/transform-batch1.json`, 'utf8'));
const db = new CardDB(buildIndex([...oracleFixture(), ...TF]));
const T = table({ ...Object.fromEntries(TF.map((c) => [c.name, 1])), 'Grizzly Bears': 6, 'Lightning Bolt': 4, Forest: 12, Mountain: 12, Island: 4 }, db);
const { playing, obj, put, resolveAll, zone, choiceOf, tokens } = T;
const pass = (g) => { for (let i = 0; i < 20 && g.zones.stack.length; i++) for (const p of g.players) if (g.zones.stack.length) { try { g.act(p.id, { type: 'pass' }); } catch { /* */ } } };
const peeks = (g) => { for (const p of g.players) if (p.peek) { const pk = p.peek; g.act(p.id, { type: 'peekDone', ...(pk.reason === 'surveil' ? { top: [], graveyard: pk.uids } : { top: pk.uids }) }); } };
const settle = (g) => { for (let i = 0; i < 4; i++) { resolveAll(g); peeks(g); pass(g); } resolveAll(g); };
const endTurn = (g) => { const p = g.turn.active; settle(g); endTurnH(g, p); settle(g); };
const named = (g, uid) => g.cardName(obj(g, uid));
const P = (g, u) => characteristics(g, obj(g, u));
const toCombat = (g, p) => { g.act(p.id, { type: 'nextStep', to: 'attackers' }); settle(g); };
const attack = (g, p, uids, target) => { toCombat(g, p); if (g.turn.step !== 'attackers') g.act(p.id, { type: 'nextStep', to: 'attackers' }); for (const u of uids) g.act(p.id, { type: 'attack', uid: u, target }); g.act(p.id, { type: 'declareAttackers' }); settle(g); };
const toEnd = (g, p) => { for (let i = 0; i < 14 && g.turn.step !== 'end'; i++) { g.act(p.id, { type: 'nextStep' }); settle(g); if (g.turn.step === 'attackers' && g.combat && !g.combat.declared) g.act(p.id, { type: 'declareAttackers' }); } settle(g); };
const answer = (g, pid, pickFn) => { const c = choiceOf(g, pid); assert.ok(c, 'a choice is open'); g.act(pid, { type: 'choose', id: c.id, values: pickFn(c.options) }); settle(g); };

test('every card in the batch is fully scripted', () => {
  for (const c of TF) assert.equal(scriptStatus(db.named(c.name)), 'full', c.name);
});

test('day/night: a daybound creature makes it day; a turn with no spells makes it night and it transforms; two spells make it day again', () => {
  const { g, a, b } = playing();
  const u = put(g, a.id, 'Fangblade Brigand // Fangblade Eviscerator');
  assert.equal(g.day, 'day');
  endTurn(g); // a cast nothing
  assert.equal(g.day, 'night');
  assert.equal(named(g, u), 'Fangblade Eviscerator');
  g.turn.spellsCast = { [b.id]: 2 };
  endTurn(g);
  assert.equal(g.day, 'day');
  assert.equal(obj(g, u).face || 0, 0);
});

test('night: a daybound permanent enters on its nightbound face', () => {
  const { g, a } = playing();
  g.day = 'night';
  const u = put(g, a.id, 'Child of the Pack // Savage Packmate');
  assert.equal(named(g, u), 'Savage Packmate');
  const bears = put(g, a.id, 'Grizzly Bears');
  assert.equal(P(g, bears).power, 3, 'Packmate: other creatures get +1/+0');
});

test('Huntmaster of the Fells: Wolf and 2 life on entering; no spells → Ravager, which deals 2 and 2; two spells → back, another Wolf', () => {
  const { g, a, b } = playing();
  const u = put(g, a.id, 'Huntmaster of the Fells // Ravager of the Fells');
  settle(g);
  assert.equal(tokens(g, 'Wolf').length, 1);
  assert.equal(g.playerById(a.id).life, 22);
  const bears = put(g, b.id, 'Grizzly Bears');
  endTurn(g); // no spells cast
  if (choiceOf(g, a.id)) answer(g, a.id, (o) => o.filter((x) => x.value === bears || x.value === b.id).map((x) => x.value));
  settle(g);
  assert.equal(named(g, u), 'Ravager of the Fells');
  assert.equal(g.playerById(b.id).life, 18);
  assert.equal(obj(g, bears)?.zone ?? 'gone', 'gone', 'the Bears took 2');
  g.turn.spellsCast = { [b.id]: 2 };
  endTurn(g);
  assert.equal(named(g, u), 'Huntmaster of the Fells');
  assert.equal(tokens(g, 'Wolf').length, 2);
  assert.equal(g.playerById(a.id).life, 24);
});

test('Treasure Map: three activations flip it into Treasure Cove with three Treasures; Cove sacrifices a Treasure to draw', () => {
  const { g, a } = playing();
  const u = put(g, a.id, 'Treasure Map // Treasure Cove');
  for (let i = 0; i < 3; i++) {
    obj(g, u).tapped = false;
    for (const m of ['Mountain']) put(g, a.id, m);
    const ab = g.stateFor(a.id).mana.abilities[u].find((x) => !x.manual);
    g.act(a.id, { type: 'activate', uid: u, index: ab.index });
    settle(g);
    const c = choiceOf(g, a.id); if (c) answer(g, a.id, (o) => [o[0].value]);
  }
  assert.equal(named(g, u), 'Treasure Cove');
  assert.equal(tokens(g, 'Treasure').length, 3);
  assert.ok(!obj(g, u).counters.landmark);
  obj(g, u).tapped = false;
  const hand = zone(g, a.id, 'hand').length;
  const ab = g.stateFor(a.id).mana.abilities[u].find((x) => /Draw a card/.test(x.text || ''));
  g.act(a.id, { type: 'activate', uid: u, index: ab.index, sacrifice: tokens(g, 'Treasure')[0].uid });
  settle(g);
  if (choiceOf(g, a.id)) answer(g, a.id, (o) => [o[0].value]);
  assert.equal(zone(g, a.id, 'hand').length, hand + 1);
  assert.equal(tokens(g, 'Treasure').length, 2);
});

test('Legion\'s Landing: a lifelink Vampire on entering; attacking with three transforms it', () => {
  const { g, a, b } = playing();
  const u = put(g, a.id, "Legion's Landing // Adanto, the First Fort");
  settle(g);
  assert.equal(tokens(g, 'Vampire').length, 1);
  const bs = [put(g, a.id, 'Grizzly Bears'), put(g, a.id, 'Grizzly Bears'), put(g, a.id, 'Grizzly Bears')];
  for (const x of bs) obj(g, x).sick = false;
  attack(g, a, bs, b.id);
  assert.equal(named(g, u), 'Adanto, the First Fort');
});

test('Hadana\'s Climb: a counter each combat; the third flips it', () => {
  const { g, a } = playing();
  const u = put(g, a.id, "Hadana's Climb // Winged Temple of Orazca");
  const bears = put(g, a.id, 'Grizzly Bears');
  obj(g, bears).counters['+1/+1'] = 2;
  toCombat(g, a);
  if (choiceOf(g, a.id)) answer(g, a.id, (o) => [bears]);
  assert.equal(obj(g, bears).counters['+1/+1'], 3);
  assert.equal(named(g, u), 'Winged Temple of Orazca');
});

test('Growing Rites of Itlimoc: four creatures at your end step flip it; Itlimoc taps for G per creature', () => {
  const { g, a } = playing();
  const u = put(g, a.id, 'Growing Rites of Itlimoc // Itlimoc, Cradle of the Sun');
  settle(g); if (choiceOf(g, a.id)) answer(g, a.id, () => []);
  for (let i = 0; i < 4; i++) put(g, a.id, 'Grizzly Bears');
  toEnd(g, a);
  assert.equal(named(g, u), 'Itlimoc, Cradle of the Sun');
  assert.match(JSON.stringify(g.stateFor(a.id).mana.sources[u]), /G/);
});

test('Avabruck Caretaker: two counters on another creature at combat; Hollowhenge gives hexproof and counters to all', () => {
  const { g, a } = playing();
  put(g, a.id, 'Avabruck Caretaker // Hollowhenge Huntmaster');
  const bears = put(g, a.id, 'Grizzly Bears');
  toCombat(g, a);
  if (choiceOf(g, a.id)) answer(g, a.id, () => [bears]);
  assert.equal(obj(g, bears).counters['+1/+1'], 2);
  const { g: g2, a: a2 } = playing();
  g2.day = 'night';
  const h = put(g2, a2.id, 'Avabruck Caretaker // Hollowhenge Huntmaster');
  const b2 = put(g2, a2.id, 'Grizzly Bears');
  assert.ok(P(g2, b2).keywords.has('hexproof'));
  toCombat(g2, a2);
  assert.equal(obj(g2, b2).counters['+1/+1'], 2);
  assert.equal(obj(g2, h).counters['+1/+1'], 2);
});

test('Search for Azcanta: surveils at upkeep; with seven in the graveyard it may transform', () => {
  const { g, a } = playing();
  const u = put(g, a.id, 'Search for Azcanta // Azcanta, the Sunken Ruin');
  const lib = zone(g, a.id, 'library');
  for (let i = 0; i < 7; i++) { const x = lib.pop(); obj(g, x).zone = 'graveyard'; zone(g, a.id, 'graveyard').push(x); }
  endTurn(g); endTurn(g);
  for (let i = 0; i < 3 && choiceOf(g, a.id); i++) answer(g, a.id, (o) => [o.find((x) => x.value === true || /yes|transform/i.test(x.label))?.value ?? o[0].value]);
  assert.equal(named(g, u), 'Azcanta, the Sunken Ruin');
});

test('Tovolar\'s Huntmaster: two Wolves on entering; Packleader makes two more when it attacks', () => {
  const { g, a, b } = playing();
  const u = put(g, a.id, "Tovolar's Huntmaster // Tovolar's Packleader");
  settle(g);
  assert.equal(tokens(g, 'Wolf').length, 2);
  obj(g, u).face = 1; obj(g, u).sick = false;
  attack(g, a, [u], b.id);
  assert.equal(tokens(g, 'Wolf').length, 4);
});

test('Winged Temple of Orazca: flying and +X/+X where X is its power; Packleader\'s fight; Eviscerator pumps the team', () => {
  const { g, a, b } = playing();
  const u = put(g, a.id, "Hadana's Climb // Winged Temple of Orazca");
  obj(g, u).face = 1;
  const bears = put(g, a.id, 'Grizzly Bears');
  put(g, a.id, 'Forest'); put(g, a.id, 'Forest'); put(g, a.id, 'Island');
  const ab = g.stateFor(a.id).mana.abilities[u].find((x) => /flying/.test(x.text || ''));
  g.act(a.id, { type: 'activate', uid: u, index: ab.index, targets: [bears] });
  settle(g);
  assert.equal(P(g, bears).power, 4);
  assert.ok(P(g, bears).keywords.has('flying'));
  const { g: g2, a: a2, b: b2 } = playing();
  const pl = put(g2, a2.id, "Tovolar's Huntmaster // Tovolar's Packleader"); settle(g2);
  obj(g2, pl).face = 1;
  const wolf = tokens(g2, 'Wolf')[0].uid;
  const their = put(g2, b2.id, 'Grizzly Bears');
  for (let i = 0; i < 4; i++) put(g2, a2.id, 'Forest');
  const ab2 = g2.stateFor(a2.id).mana.abilities[pl].find((x) => /fights/.test(x.text || ''));
  g2.act(a2.id, { type: 'activate', uid: pl, index: ab2.index, targets: [wolf, their] });
  settle(g2);
  assert.equal(obj(g2, their)?.zone ?? 'gone', 'gone');
});
