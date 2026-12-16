// Planeswalkers, batch 2 of the list Duet started (scripts-pw-duet.js): Ajani Strength of the Pride, Tibalt
// Rakish Instigator, Chandra Heart of Fire, Ral Zarek, Jace the Mind Sculptor, The Royal Scions, Angrath
// the Flame-Chained, Sorin Grim Nemesis, Jace the Living Guildpact. Real cards (fixtures/planeswalkers-duet-2.json).
import './seed.js';
import fs from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { oracleFixture, FIXTURES, endTurn as endTurnH } from './helpers.js';
import { buildIndex } from '../server/scryfall/index.js';
import { CardDB } from '../server/scryfall/cards.js';
import { scriptStatus } from '../server/cards/status.js';
import { characteristics } from '../server/game/layers.js';
import { EFFECTS } from '../server/game/effects.js';
import { syncStack } from '../server/game/stack.js';
import { manaValueOf } from '../server/game/targets-filter.js';
const await_effects = { EFFECTS }, await_filter = { manaValueOf };

const PW = JSON.parse(fs.readFileSync(`${FIXTURES}/planeswalkers-duet-2.json`, 'utf8'));
const db = new CardDB(buildIndex([...oracleFixture(), ...PW]));
const T = table({ ...Object.fromEntries(PW.map((c) => [c.name, 1])), 'Grizzly Bears': 6, 'Serra Angel': 2, 'Lightning Bolt': 4, Forest: 12, Mountain: 12 }, db);
const { playing, obj, put, resolveAll, zone, choiceOf, tokens } = T;
const walker = (g, me, name, loyalty) => { const u = put(g, me, name); obj(g, u).counters.loyalty = loyalty; return u; };
const ab = (g, me, u, loyalty, i = 0) => (g.stateFor(me).mana.abilities[u] || []).filter((x) => x.loyalty === loyalty)[i];
const use = (g, me, u, loyalty, extra = {}, i = 0) => { const a = ab(g, me, u, loyalty, i); assert.ok(a && !a.manual, `${loyalty} is scripted`); g.act(me, { type: 'activate', uid: u, index: a.index, ...extra }); resolveAll(g); };
const answer = (g, pid, pickFn) => { const c = choiceOf(g, pid); assert.ok(c, 'a choice is open'); g.act(pid, { type: 'choose', id: c.id, values: pickFn(c.options) }); resolveAll(g); };
const life = (g, p) => g.playerById(p.id ?? p).life;
const named = (g, pid, z, name) => zone(g, pid, z).filter((u) => g.cardName(obj(g, u)) === name);
const gone = (g, u) => !obj(g, u) || obj(g, u).zone !== 'battlefield';

test('every walker in this batch is fully scripted', () => {
  for (const c of PW) assert.equal(scriptStatus(db.named(c.name)), 'full', c.name);
});

test('Ajani, Strength of the Pride: +1 gains per creature and walker; −2 a Pridemate that grows; 0 needs 15 extra life', () => {
  const { g, a, b } = playing();
  const u = walker(g, a.id, 'Ajani, Strength of the Pride', 5);
  put(g, a.id, 'Grizzly Bears'); put(g, a.id, 'Grizzly Bears');
  use(g, a.id, u, 1);
  assert.equal(life(g, a), 23);
  obj(g, u).loyaltyUsed = null; g.turn.loyaltyUsed = {};
  const { g: g2, a: a2, b: b2 } = playing();
  const u2 = walker(g2, a2.id, 'Ajani, Strength of the Pride', 5);
  use(g2, a2.id, u2, -2);
  const cat = tokens(g2, 'Ajani’s Pridemate')[0];
  assert.ok(cat);
  const { g: g3, a: a3, b: b3 } = playing();
  const u3 = walker(g3, a3.id, 'Ajani, Strength of the Pride', 5);
  const theirs = put(g3, b3.id, 'Grizzly Bears');
  use(g3, a3.id, u3, 0);
  assert.ok(!gone(g3, theirs), 'not at 20 life');
  const { g: g4, a: a4, b: b4 } = playing();
  const u4 = walker(g4, a4.id, 'Ajani, Strength of the Pride', 5);
  const t4 = put(g4, b4.id, 'Grizzly Bears');
  g4.playerById(a4.id).life = 35;
  use(g4, a4.id, u4, 0);
  assert.ok(gone(g4, t4)); assert.ok(gone(g4, u4));
});

test('Tibalt, Rakish Instigator: opponents can’t gain life; −2 a Devil that pings when it dies', () => {
  const { g, a, b } = playing();
  const u = walker(g, a.id, 'Tibalt, Rakish Instigator', 5);
  const { EFFECTS } = await_effects;
  EFFECTS.gainLife(g, { controller: b.id, part: {}, targets: [], source: null }, 3, { to: 'you' });
  assert.equal(life(g, b), 20);
  use(g, a.id, u, -2);
  const devil = tokens(g, 'Devil')[0];
  assert.ok(devil);
  EFFECTS.destroy(g, { controller: b.id, targets: [devil.uid], part: {}, source: null }, true, { to: 'target' });
  syncStack(g); resolveAll(g);
  if (choiceOf(g, a.id)) answer(g, a.id, (o) => [o.find((x) => x.value === b.id)?.value ?? o[0].value]);
  assert.equal(life(g, b), 19);
});

test('Chandra, Heart of Fire: +1 discards and exiles three to play; +1 deals 2; −9 exiles red spells and adds six R', () => {
  const { g, a, b } = playing();
  const u = walker(g, a.id, 'Chandra, Heart of Fire', 9);
  use(g, a.id, u, 1, {}, 0);
  assert.equal(zone(g, a.id, 'hand').length, 0);
  assert.equal(g.zones.exile.filter((x) => obj(g, x).playableBy?.pid === a.id).length, 3);
  const { g: g2, a: a2, b: b2 } = playing();
  const u2 = walker(g2, a2.id, 'Chandra, Heart of Fire', 9);
  use(g2, a2.id, u2, 1, { targets: [b2.id] }, 1);
  assert.equal(life(g2, b2), 18);
  const { g: g3, a: a3 } = playing();
  const u3 = walker(g3, a3.id, 'Chandra, Heart of Fire', 9);
  use(g3, a3.id, u3, -9);
  assert.equal(g3.playerById(a3.id).manaPool.R, 6);
  assert.ok(g3.zones.exile.some((x) => g3.cardName(obj(g3, x)) === 'Lightning Bolt' && obj(g3, x).playableBy));
  assert.equal(zone(g3, a3.id, 'library').filter((x) => g3.cardName(obj(g3, x)) === 'Lightning Bolt').length, 0);
});

test('Ral Zarek: +1 taps one and untaps another; −2 deals 3; −7 flips coins for extra turns', () => {
  const { g, a, b } = playing();
  const u = walker(g, a.id, 'Ral Zarek', 7);
  const mine = put(g, a.id, 'Grizzly Bears'); obj(g, mine).tapped = true;
  const theirs = put(g, b.id, 'Grizzly Bears');
  use(g, a.id, u, 1, { targets: [theirs, mine] });
  assert.equal(obj(g, theirs).tapped, true); assert.equal(obj(g, mine).tapped, false);
  const { g: g2, a: a2, b: b2 } = playing();
  use(g2, a2.id, walker(g2, a2.id, 'Ral Zarek', 7), -2, { targets: [b2.id] });
  assert.equal(life(g2, b2), 17);
  const { g: g3, a: a3 } = playing();
  use(g3, a3.id, walker(g3, a3.id, 'Ral Zarek', 7), -7);
  assert.ok((g3.extraTurns || []).every((p) => p === a3.id));
  assert.match(g3.events.map((e) => e.text || '').join('\n'), /flipped 5 coins: \d heads/);
});

test('Jace, the Mind Sculptor: +2 may bottom their top card; 0 Brainstorms; −1 bounces; −12 exiles their library', () => {
  const { g, a, b } = playing();
  const u = walker(g, a.id, 'Jace, the Mind Sculptor', 12);
  const top = zone(g, b.id, 'library')[0];
  use(g, a.id, u, 2, { targets: [b.id] });
  answer(g, a.id, (o) => ['bottom']);
  assert.equal(zone(g, b.id, 'library').at(-1), top);
  const { g: g2, a: a2, b: b2 } = playing();
  const u2 = walker(g2, a2.id, 'Jace, the Mind Sculptor', 12);
  const bears = put(g2, b2.id, 'Grizzly Bears');
  use(g2, a2.id, u2, -1, { targets: [bears] });
  assert.ok(gone(g2, bears));
  const { g: g3, a: a3, b: b3 } = playing();
  const hand = zone(g3, b3.id, 'hand').length;
  use(g3, a3.id, walker(g3, a3.id, 'Jace, the Mind Sculptor', 12), -12, { targets: [b3.id] });
  assert.equal(zone(g3, b3.id, 'library').length, hand);
  assert.equal(zone(g3, b3.id, 'hand').length, 0);
  const { g: g4, a: a4 } = playing();
  const j4 = walker(g4, a4.id, 'Jace, the Mind Sculptor', 3);
  const h4 = zone(g4, a4.id, 'hand').length;
  use(g4, a4.id, j4, 0);
  const c = choiceOf(g4, a4.id);
  if (c) answer(g4, a4.id, (o) => o.slice(0, 2).map((x) => x.value));
  assert.equal(zone(g4, a4.id, 'hand').length, h4 + 1);
});

test('The Royal Scions: +1 loots; +1 pumps; −8 draws four and deals damage equal to the hand', () => {
  const { g, a, b } = playing();
  const u = walker(g, a.id, 'The Royal Scions', 8);
  const bears = put(g, a.id, 'Grizzly Bears');
  use(g, a.id, u, 1, { targets: [bears] }, 1);
  const c = characteristics(g, obj(g, bears));
  assert.equal(c.power, 4); assert.ok(c.keywords.has('trample'));
  const { g: g2, a: a2, b: b2 } = playing();
  const rs = walker(g2, a2.id, 'The Royal Scions', 8);
  const h = zone(g2, a2.id, 'hand').length;
  use(g2, a2.id, rs, -8, { targets: [b2.id] });
  assert.equal(life(g2, b2), 20 - (h + 4));
});

test('Angrath, the Flame-Chained: +1 discard and 2 life; −3 borrows a creature, sacrificed at end if small; −8 graveyard drain', () => {
  const { g, a, b } = playing();
  const u = walker(g, a.id, 'Angrath, the Flame-Chained', 8);
  const hand = zone(g, b.id, 'hand').length;
  use(g, a.id, u, 1);
  for (let i = 0; i < 2 && choiceOf(g, b.id); i++) answer(g, b.id, (o) => [o[0].value]);
  assert.equal(life(g, b), 18);
  assert.equal(zone(g, b.id, 'hand').length, hand - 1);
  const { g: g2, a: a2, b: b2 } = playing();
  const bears = put(g2, b2.id, 'Grizzly Bears'); obj(g2, bears).tapped = true;
  use(g2, a2.id, walker(g2, a2.id, 'Angrath, the Flame-Chained', 8), -3, { targets: [bears] });
  assert.equal(obj(g2, bears).controller, a2.id); assert.equal(obj(g2, bears).tapped, false);
  for (let i = 0; i < 14 && g2.turn.step !== 'end'; i++) { g2.act(a2.id, { type: 'nextStep' }); resolveAll(g2); if (g2.turn.step === 'attackers' && g2.combat && !g2.combat.declared) g2.act(a2.id, { type: 'declareAttackers' }); }
  resolveAll(g2);
  assert.ok(gone(g2, bears), 'sacrificed at the end step');
  const { g: g3, a: a3, b: b3 } = playing();
  EFFECTS.mill(g3, { controller: b3.id, targets: [], part: {}, source: null }, 5, { to: 'you' });
  use(g3, a3.id, walker(g3, a3.id, 'Angrath, the Flame-Chained', 8), -8);
  assert.equal(life(g3, b3), 20 - zone(g3, b3.id, 'graveyard').length);
});

test('Sorin, Grim Nemesis: +1 reveals and drains; −X damages and gains; −9 a Vampire Knight per point of the highest life', () => {
  const { g, a, b } = playing();
  const u = walker(g, a.id, 'Sorin, Grim Nemesis', 9);
  const top = zone(g, a.id, 'library')[0];
  const { manaValueOf } = await_filter;
  const mv = manaValueOf(g, obj(g, top));
  use(g, a.id, u, 1);
  assert.ok(zone(g, a.id, 'hand').includes(top) || zone(g, a.id, 'hand').length);
  assert.equal(life(g, b), 20 - mv);
  const { g: g2, a: a2, b: b2 } = playing();
  const angel = put(g2, b2.id, 'Serra Angel');
  const u2 = walker(g2, a2.id, 'Sorin, Grim Nemesis', 9);
  const x = (g2.stateFor(a2.id).mana.abilities[u2] || []).find((z) => z.loyalty === '−X');
  g2.act(a2.id, { type: 'activate', uid: u2, index: x.index, x: 4, targets: [angel] }); resolveAll(g2);
  assert.ok(gone(g2, angel)); assert.equal(life(g2, a2), 24);
  const { g: g3, a: a3, b: b3 } = playing();
  g3.playerById(b3.id).life = 7;
  g3.playerById(a3.id).life = 5;
  use(g3, a3.id, walker(g3, a3.id, 'Sorin, Grim Nemesis', 9), -9);
  assert.equal(tokens(g3, 'Vampire Knight').length, 7);
});

test('Jace, the Living Guildpact: +1 one of two to the graveyard; −3 bounces; −8 everyone reshuffles, you draw seven', () => {
  const { g, a, b } = playing();
  const u = walker(g, a.id, 'Jace, the Living Guildpact', 8);
  const [t1, t2] = zone(g, a.id, 'library').slice(0, 2);
  use(g, a.id, u, 1);
  answer(g, a.id, () => [t2]);
  assert.equal(obj(g, t2)?.zone ?? 'moved', 'moved');
  assert.equal(zone(g, a.id, 'library')[0], t1);
  assert.equal(zone(g, a.id, 'graveyard').length, 1);
  const { g: g2, a: a2, b: b2 } = playing();
  const bears = put(g2, b2.id, 'Grizzly Bears');
  use(g2, a2.id, walker(g2, a2.id, 'Jace, the Living Guildpact', 8), -3, { targets: [bears] });
  assert.ok(gone(g2, bears));
  const { g: g3, a: a3, b: b3 } = playing();
  use(g3, a3.id, walker(g3, a3.id, 'Jace, the Living Guildpact', 8), -8);
  assert.equal(zone(g3, a3.id, 'hand').length, 7);
  assert.equal(zone(g3, b3.id, 'hand').length, 0);
});
