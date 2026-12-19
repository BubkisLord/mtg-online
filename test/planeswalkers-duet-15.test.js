// Planeswalkers, Duet batch 15 (HANDOFF-planeswalkers.md): Nicol Bolas the Ravager // the Arisen, Mila Crafty
// Companion // Lukka Wayward Bonder, Valki God of Lies // Tibalt Cosmic Impostor, Davriel Rogue Shadowmage, Elspeth
// Sun's Nemesis, Huatli the Sun's Heart, Jace the Perfected Mind, Jaya Venerated Firemage. The three double-faced
// cards are real (test/fixtures/planeswalkers-duet-15.json, from the card DB); the rest are written out here.
import './seed.js';
import fs from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { oracleFixture, scryCard, FIXTURES } from './helpers.js';
import { buildIndex } from '../server/scryfall/index.js';
import { CardDB } from '../server/scryfall/cards.js';
import { characteristics } from '../server/game/layers.js';
import { EFFECTS } from '../server/game/effects.js';
import { syncStack } from '../server/game/stack.js';
import { moveObject } from '../server/game/zones.js';
import { poolFor } from '../server/game/mana.js';
import { scriptStatus } from '../server/cards/status.js';

const BOLAS = 'Nicol Bolas, the Ravager // Nicol Bolas, the Arisen';
const MILA = 'Mila, Crafty Companion // Lukka, Wayward Bonder';
const VALKI = 'Valki, God of Lies // Tibalt, Cosmic Impostor';
const WALKERS = [
  ["Davriel, Rogue Shadowmage","{2}{B}","Legendary Planeswalker — Davriel","At the beginning of each opponent's upkeep, if that player has one or fewer cards in hand, Davriel deals 2 damage to them.\n−1: Target player discards a card.","3",[]],
  ["Elspeth, Sun's Nemesis","{4}{W}","Legendary Planeswalker — Elspeth","−1: Up to two target creatures you control each get +2/+1 until end of turn.\n−2: Create two 1/1 white Human Soldier creature tokens.\n−3: You gain 5 life.\nEscape—{4}{W}{W}, Exile four other cards from your graveyard. (You may cast this card from your graveyard for its escape cost.)","5",["Escape"]],
  ["Huatli, the Sun's Heart","{2}{G/W}","Legendary Planeswalker — Huatli","Each creature you control assigns combat damage equal to its toughness rather than its power.\n−3: You gain life equal to the greatest toughness among creatures you control.","7",[]],
  ["Jace, the Perfected Mind","{2}{U}{U/P}","Legendary Planeswalker — Jace","Compleated ({U/P} can be paid with {U} or 2 life. If life was paid, this planeswalker enters with two fewer loyalty counters.)\n+1: Until your next turn, up to one target creature gets -3/-0.\n−2: Target player mills three cards. Then if a graveyard has twenty or more cards in it, you draw three cards. Otherwise, you draw a card.\n−X: Target player mills three times X cards.","5",["Compleated"]],
  ["Jaya, Venerated Firemage","{2}{R}","Legendary Planeswalker — Jaya","If another red source you control would deal damage to a permanent or player, it deals that much damage plus 1 to that permanent or player instead.\n−2: Jaya deals 2 damage to any target.","5",[]],
];
const DFC = JSON.parse(fs.readFileSync(`${FIXTURES}/planeswalkers-duet-15.json`, 'utf8'));
const db = new CardDB(buildIndex([...oracleFixture(), ...WALKERS.map(scryCard), ...DFC]));
const T = table({ ...Object.fromEntries(WALKERS.map((r) => [r[0], 2])), [BOLAS]: 1, [MILA]: 1, [VALKI]: 1, 'Grizzly Bears': 4, 'Typhoid Rats': 2, 'Hill Giant': 3, 'Serra Angel': 2, 'Wind Drake': 2, Ornithopter: 2, Divination: 2, Shock: 4, Forest: 8, Island: 8, Mountain: 6, Plains: 8, Swamp: 4 }, db);
const settle = (g) => syncStack(g);
const { playing, obj, put, resolveAll, zone, choiceOf, cast, lands, tokens, sources } = T;
const walker = (g, me, name, loyalty) => { const u = put(g, me, name); obj(g, u).counters.loyalty = loyalty; return u; };
const ab = (g, me, u, loyalty, i = 0) => (g.stateFor(me).mana.abilities[u] || []).filter((x) => x.loyalty === loyalty)[i];
// (loyaltyTurn reset: each test uses a walker more than once in one turn, as if on later turns)
const use = (g, me, u, loyalty, extra = {}, i = 0) => { delete obj(g, u).loyaltyTurn; const a = ab(g, me, u, loyalty, i); assert.ok(a && !a.manual, `${loyalty} is scripted`); g.act(me, { type: 'activate', uid: u, index: a.index, ...extra }); resolveAll(g); };
const answer = (g, pid, pickFn) => { const c = choiceOf(g, pid); assert.ok(c, 'a choice is open'); g.act(pid, { type: 'choose', id: c.id, values: pickFn(c.options) }); resolveAll(g); };
const endTurn = (g) => {
  const p = g.turn.active;
  for (const u of zone(g, p, 'hand').slice(7)) g.act(p, { type: 'move', uid: u, to: 'library' });
  for (let i = 0; i < 20 && g.turn.active === p; i++) {
    if (choiceOf(g, p)) answer(g, p, (o) => [o[0].value]);
    else if (g.turn.step === 'attackers' && g.combat && !g.combat.declared) g.act(p, { type: 'declareAttackers' });
    else g.act(p, { type: 'nextStep' });
    resolveAll(g);
  }
};
const attackWith = (g, me, them, uids) => {
  g.act(me, { type: 'nextStep', to: 'attackers' }); resolveAll(g);
  for (const u of uids) g.act(me, { type: 'attack', uid: u, target: them });
  g.act(me, { type: 'declareAttackers' }); resolveAll(g);
  g.act(them, { type: 'declareBlockers' }); resolveAll(g);
  g.act(me, { type: 'combatDamage' }); resolveAll(g);
};
const onField = (g, u) => obj(g, u)?.zone === 'battlefield';
const hand = (g, p) => zone(g, p.id ?? p, 'hand').length;
const named = (g, pid, z, name) => zone(g, pid, z).filter((v) => obj(g, v).card === T.ref(name));
const toZone = (g, pid, name, z) => { const u = T.toHand(g, pid, name); g.act(pid, { type: 'move', uid: u, to: z }); return (z === 'exile' ? g.zones.exile : zone(g, pid, z)).findLast((v) => obj(g, v).card === T.ref(name)); };
const toTop = (g, pid, name) => { const lib = zone(g, pid, 'library'); const u = lib.find((v) => obj(g, v).card === T.ref(name)) ?? (() => { const h = T.toHand(g, pid, name); g.act(pid, { type: 'move', uid: h, to: 'library' }); return zone(g, pid, 'library').find((v) => obj(g, v).card === T.ref(name)); })(); lib.splice(lib.indexOf(u), 1); lib.unshift(u); return u; };
const loyalty = (g, u) => obj(g, u).counters.loyalty;

const pt = (g, u) => { const c = characteristics(g, obj(g, u)); return [c.power, c.toughness]; };
const kw = (g, u, k) => characteristics(g, obj(g, u)).keywords.has(k);
const life = (g, p) => g.playerById(p.id ?? p).life;
const mine = (g, pid, name) => g.zones.battlefield.filter((u) => obj(g, u).controller === pid && obj(g, u).card === T.ref(name));
// answer every open "you may" choice with nothing
const declineAll = (g, pid) => { for (let i = 0; i < 10 && choiceOf(g, pid); i++) answer(g, pid, () => []); };

const answerAll = (g, pid) => { for (let i = 0; i < 10 && choiceOf(g, pid); i++) answer(g, pid, (o) => o.map((x) => x.value)); };
const toMain2 = (g, me) => { g.act(me, { type: 'nextStep', to: 'main2' }); resolveAll(g); };
const toMain = (g, me) => { if (g.turn.step !== 'main1') { g.act(me, { type: 'nextStep', to: 'main1' }); resolveAll(g); } };

// a copy's "choose new targets": keep the player
const keepTargets = (g, pid, t) => { for (let i = 0; i < 10 && choiceOf(g, pid); i++) answer(g, pid, (o) => [(o.find((x) => x.value === t) || o[0]).value]); resolveAll(g); };
const attach = (g, aura, host) => { obj(g, aura).attachedTo = host; };

const ghost = (g, pid, name) => zone(g, pid, 'hand').find((u) => obj(g, u).card === T.ref(name));

const phased = (g, u) => obj(g, u)?.zone === 'phased';
const toEnd = (g, me) => { g.act(me, { type: 'nextStep', to: 'end' }); resolveAll(g); };

const ability = (g, me, u, re) => (g.stateFor(me).mana.abilities[u] || []).find((x) => re.test(x.text || ''));
const onBattlefield = (g, name) => g.zones.battlefield.find((u) => obj(g, u).card === T.ref(name));
const yes = (o) => [(o.find((x) => /yes|draw/i.test(x.label || '')) || o[0]).value];

test('Duet batch 15: every loyalty ability is scripted', () => {
  for (const [name] of WALKERS) assert.equal(scriptStatus(db.named(name)), 'full', name);
  for (const name of [BOLAS, MILA, VALKI]) assert.equal(scriptStatus(db.named(name)), 'full', name);
});

test('Nicol Bolas, the Ravager: opponents discard as he enters, he flips for {4}{U}{B}{R}; the Arisen draws, burns, reanimates and exiles a library', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const hb = hand(g, b);
  const nb = put(g, a.id, BOLAS);
  resolveAll(g);
  if (choiceOf(g, b.id)) answer(g, b.id, (o) => [o[0].value]);
  assert.equal(hand(g, b), hb - 1, 'b discarded');
  assert.ok(kw(g, nb, 'flying'));
  lands(g, a.id, 'Island', 'Swamp', 'Mountain', 'Forest', 'Forest', 'Plains', 'Plains');
  const flip = ability(g, a.id, nb, /Exile Nicol Bolas/);
  assert.ok(flip && !flip.manual);
  g.act(a.id, { type: 'activate', uid: nb, index: flip.index }); resolveAll(g);
  const u = onBattlefield(g, BOLAS);
  assert.equal(obj(g, u).face, 1, 'transformed');
  assert.equal(loyalty(g, u), 7);
  // +2
  const h = hand(g, a);
  use(g, a.id, u, 2);
  assert.equal(hand(g, a), h + 2);
  // −3
  const angel = put(g, b.id, 'Serra Angel');
  use(g, a.id, u, -3, { targets: [angel] });
  assert.ok(!onField(g, angel));
  // −4: Hill Giant from b's graveyard
  const giant = toZone(g, b.id, 'Hill Giant', 'graveyard');
  use(g, a.id, u, -4, { targets: [giant] });
  assert.equal(mine(g, a.id, 'Hill Giant').length, 1);
  // −12
  obj(g, u).counters.loyalty = 12;
  use(g, a.id, u, -12, { targets: [b.id] });
  assert.equal(zone(g, b.id, 'library').length, 1, 'only the bottom card is left');
});

test('Mila, Crafty Companion: attacking her controller’s planeswalkers adds loyalty; being targeted draws a card', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const mila = put(g, a.id, MILA);
  const dav = walker(g, a.id, 'Davriel, Rogue Shadowmage', 3);
  endTurn(g);
  assert.equal(g.turn.active, b.id);
  toMain(g, b.id);
  const bears = put(g, b.id, 'Grizzly Bears');
  g.act(b.id, { type: 'nextStep', to: 'attackers' }); resolveAll(g);
  g.act(b.id, { type: 'attack', uid: bears, at: dav });
  g.act(b.id, { type: 'declareAttackers' }); resolveAll(g);
  assert.equal(loyalty(g, dav), 4, 'a loyalty counter on Davriel');
  g.act(a.id, { type: 'declareBlockers' }); resolveAll(g);
  g.act(b.id, { type: 'combatDamage' }); resolveAll(g);
  assert.equal(loyalty(g, dav), 2);
  toMain2(g, b.id);
  lands(g, b.id, 'Mountain');
  const h = hand(g, a);
  cast(g, b.id, 'Shock', { targets: [mila] }); resolveAll(g);
  if (choiceOf(g, a.id)) answer(g, a.id, yes); // "you may": a takes the card
  resolveAll(g);
  assert.equal(hand(g, a), h + 1);
});

test('Lukka, Wayward Bonder: +1 loots (a creature draws two), −2 brings a creature back with haste until your next upkeep, −7 emblem', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const lk = put(g, a.id, MILA);
  obj(g, lk).face = 1;
  obj(g, lk).counters.loyalty = 5;
  obj(g, lk).lastLoyalty = 5;
  assert.match(characteristics(g, obj(g, lk)).type, /Planeswalker/);
  const giantInHand = T.toHand(g, a.id, 'Hill Giant');
  let h = hand(g, a);
  use(g, a.id, lk, 1);
  answer(g, a.id, () => [giantInHand]);
  assert.equal(hand(g, a), h + 1, 'discarded a creature: drew two');
  const shock = T.toHand(g, a.id, 'Shock');
  h = hand(g, a);
  use(g, a.id, lk, 1);
  answer(g, a.id, () => [shock]);
  assert.equal(hand(g, a), h, 'drew one');
  h = hand(g, a);
  use(g, a.id, lk, 1);
  answer(g, a.id, (o) => [o.find((x) => x.value === 'none').value]);
  assert.equal(hand(g, a), h, 'skipped');
  // −2
  const bearsCard = toZone(g, a.id, 'Grizzly Bears', 'graveyard');
  use(g, a.id, lk, -2, { targets: [bearsCard] });
  const [bears] = mine(g, a.id, 'Grizzly Bears');
  assert.ok(bears && kw(g, bears, 'haste'));
  endTurn(g); // a's turn
  assert.ok(onField(g, bears), 'still here on b’s turn');
  endTurn(g); // b's turn; a's upkeep exiles it
  resolveAll(g);
  assert.equal(g.turn.active, a.id);
  assert.ok(g.zones.exile.some((u) => obj(g, u).card === T.ref('Grizzly Bears')), 'exiled at a’s upkeep');
  // −7
  toMain(g, a.id);
  obj(g, lk).counters.loyalty = 7;
  obj(g, lk).lastLoyalty = 7;
  use(g, a.id, lk, -7);
  assert.equal(g.playerById(a.id).emblems.length, 1);
  const lb = life(g, b);
  put(g, a.id, 'Hill Giant');
  settle(g);
  if (choiceOf(g, a.id)) answer(g, a.id, (o) => [o.find((x) => x.value === b.id).value]);
  resolveAll(g);
  assert.equal(life(g, b), lb - 3, 'the Hill Giant dealt 3');
});

test('Valki, God of Lies: exiles a creature from each opponent’s hand until he leaves, and {X} copies one', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const giant = T.toHand(g, b.id, 'Hill Giant');
  const v = put(g, a.id, VALKI);
  resolveAll(g);
  const c = choiceOf(g, a.id);
  assert.ok(c, 'a picks from b’s hand');
  answer(g, a.id, () => [giant]);
  const ex = g.zones.exile.find((u) => obj(g, u).card === T.ref('Hill Giant'));
  assert.ok(ex && obj(g, ex).exiledUntil === v);
  lands(g, a.id, 'Swamp', 'Swamp', 'Swamp', 'Swamp');
  const copy = ability(g, a.id, v, /becomes a copy/);
  assert.ok(copy && !copy.manual);
  g.act(a.id, { type: 'activate', uid: v, index: copy.index, x: 4 }); resolveAll(g); // Hill Giant: mana value 4
  assert.equal(characteristics(g, obj(g, v)).name, 'Hill Giant');
  assert.deepEqual(pt(g, v), [3, 3]);
  // Valki leaves: the Hill Giant goes back to b's hand
  EFFECTS.destroy(g, { controller: b.id, targets: [v], part: {}, source: null }, true, { to: 'target' });
  settle(g); resolveAll(g);
  assert.ok(zone(g, b.id, 'hand').some((u) => obj(g, u).card === T.ref('Hill Giant')), 'back in b’s hand');
});

test('Tibalt, Cosmic Impostor: the emblem lets you play what he exiles; +2, −3 and −8 exile', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  lands(g, a.id, 'Swamp', 'Mountain', 'Forest', 'Forest', 'Plains', 'Plains', 'Island');
  cast(g, a.id, VALKI, { face: 1 }); resolveAll(g);
  const t = onBattlefield(g, VALKI);
  assert.ok(t && obj(g, t).face === 1, 'Tibalt is on the battlefield');
  assert.equal(loyalty(g, t), 5);
  assert.equal(g.playerById(a.id).emblems.length, 1, 'the emblem');
  // +2
  const before = g.zones.exile.length;
  use(g, a.id, t, 2);
  const got = g.zones.exile.slice(before);
  assert.equal(got.length, 2, 'one from each library');
  assert.ok(got.every((u) => obj(g, u).playableBy?.pid === a.id && obj(g, u).playableBy.anyMana));
  // −3
  const bears = put(g, b.id, 'Grizzly Bears');
  use(g, a.id, t, -3, { targets: [bears] });
  const exBears = g.zones.exile.find((u) => obj(g, u).card === T.ref('Grizzly Bears'));
  assert.ok(exBears && obj(g, exBears).playableBy?.pid === a.id);
  // the exiled Grizzly Bears can be cast by a, with any mana (a's lands are tapped: give a Swamp and an Island)
  lands(g, a.id, 'Swamp', 'Island');
  g.act(a.id, { type: 'cast', uid: exBears }); resolveAll(g);
  assert.equal(mine(g, a.id, 'Grizzly Bears').length, 1, 'cast with black and blue mana');
  // −8
  toZone(g, b.id, 'Shock', 'graveyard');
  toZone(g, a.id, 'Divination', 'graveyard');
  obj(g, t).counters.loyalty = 8;
  use(g, a.id, t, -8);
  assert.equal(zone(g, a.id, 'graveyard').length, 0);
  assert.equal(zone(g, b.id, 'graveyard').length, 0);
  assert.ok(g.zones.exile.some((u) => obj(g, u).card === T.ref('Shock') && obj(g, u).playableBy?.pid === a.id));
  assert.equal(poolFor(g, g.playerById(a.id)).R, 3, 'RRR');
});

test('Davriel, Rogue Shadowmage: an opponent with one card or fewer takes 2 at upkeep; −1 makes a player discard', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const d = walker(g, a.id, 'Davriel, Rogue Shadowmage', 3);
  const hb = hand(g, b);
  use(g, a.id, d, -1, { targets: [b.id] });
  if (choiceOf(g, b.id)) answer(g, b.id, (o) => [o[0].value]);
  assert.equal(hand(g, b), hb - 1);
  for (const u of zone(g, b.id, 'hand').slice(1)) g.act(b.id, { type: 'move', uid: u, to: 'library' });
  assert.equal(hand(g, b), 1);
  const lb = life(g, b);
  endTurn(g);
  resolveAll(g);
  assert.equal(g.turn.active, b.id);
  assert.equal(life(g, b), lb - 2, 'Davriel dealt 2');
  // next time with a full hand: nothing
  endTurn(g); resolveAll(g);
  const l2 = life(g, b);
  for (let i = 0; i < 3; i++) T.toHand(g, b.id, 'Forest');
  endTurn(g); resolveAll(g);
  assert.equal(g.turn.active, b.id);
  assert.equal(life(g, b), l2, 'more than one card: no damage');
});

test('Elspeth, Sun’s Nemesis: −1 pumps two, −2 two Soldiers, −3 five life, and she escapes', () => {
  const { g, a } = playing();
  toMain(g, a.id);
  const e = walker(g, a.id, "Elspeth, Sun's Nemesis", 6);
  const x = put(g, a.id, 'Grizzly Bears'), y = put(g, a.id, 'Typhoid Rats');
  use(g, a.id, e, -1, { targets: [x, y] });
  assert.deepEqual(pt(g, x), [4, 3]);
  assert.deepEqual(pt(g, y), [3, 2]);
  use(g, a.id, e, -2);
  const soldiers = tokens(g, 'Human Soldier');
  assert.equal(soldiers.length, 2);
  assert.deepEqual(pt(g, soldiers[0].uid), [1, 1]);
  obj(g, e).counters.loyalty = 3;
  const la = life(g, a);
  use(g, a.id, e, -3);
  assert.equal(life(g, a), la + 5);
  settle(g); resolveAll(g);
  // she died (0 loyalty): escape from the graveyard, exiling four others
  const card = zone(g, a.id, 'graveyard').find((u) => obj(g, u).card === T.ref("Elspeth, Sun's Nemesis"));
  assert.ok(card, 'in the graveyard');
  for (const n of ['Shock', 'Shock', 'Divination', 'Hill Giant']) toZone(g, a.id, n, 'graveyard');
  lands(g, a.id, 'Plains', 'Plains', 'Forest', 'Forest', 'Island', 'Island');
  const exBefore = g.zones.exile.length;
  g.act(a.id, { type: 'cast', uid: card }); resolveAll(g);
  assert.ok(onBattlefield(g, "Elspeth, Sun's Nemesis"), 'escaped');
  assert.equal(g.zones.exile.length, exBefore + 4);
});

test('Huatli, the Sun’s Heart: creatures deal combat damage by toughness; −3 gains the greatest toughness', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const h = walker(g, a.id, "Huatli, the Sun's Heart", 7);
  const thopter = put(g, a.id, 'Ornithopter');
  const lb = life(g, b);
  attackWith(g, a.id, b.id, [thopter]);
  assert.equal(life(g, b), lb - 2, 'a 0/2 deals 2');
  toMain2(g, a.id);
  put(g, a.id, 'Serra Angel');
  const la = life(g, a);
  use(g, a.id, h, -3);
  assert.equal(life(g, a), la + 4);
});

test('Jace, the Perfected Mind: +1 −3/−0 until your next turn, −2 mills three and draws one or three, −X mills 3X', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const j = walker(g, a.id, 'Jace, the Perfected Mind', 5);
  const giant = put(g, b.id, 'Hill Giant');
  use(g, a.id, j, 1, { targets: [giant] });
  assert.deepEqual(pt(g, giant), [0, 3]);
  endTurn(g);
  assert.deepEqual(pt(g, giant), [0, 3], 'still on b’s turn');
  endTurn(g);
  assert.deepEqual(pt(g, giant), [3, 3], 'gone at a’s turn');
  toMain(g, a.id);
  let gy = zone(g, b.id, 'graveyard').length, h = hand(g, a);
  use(g, a.id, j, -2, { targets: [b.id] });
  assert.equal(zone(g, b.id, 'graveyard').length, gy + 3);
  assert.equal(hand(g, a), h + 1, 'small graveyards: one card');
  for (const u of zone(g, b.id, 'library').slice(0, 20)) moveObject(g, obj(g, u), 'graveyard', { by: null, quiet: true });
  obj(g, j).counters.loyalty = 5;
  h = hand(g, a);
  use(g, a.id, j, -2, { targets: [b.id] });
  assert.equal(hand(g, a), h + 3, 'a graveyard of twenty: three cards');
  // −X with X = 2
  obj(g, j).counters.loyalty = 5;
  gy = zone(g, b.id, 'graveyard').length;
  const ax = ab(g, a.id, j, '−X');
  delete obj(g, j).loyaltyTurn;
  g.act(a.id, { type: 'activate', uid: j, index: ax.index, x: 2, targets: [b.id] }); resolveAll(g);
  assert.equal(zone(g, b.id, 'graveyard').length, gy + 6);
  assert.equal(loyalty(g, j), 3);
});

test('Jaya, Venerated Firemage: other red sources deal 1 more; her own −2 deals 2', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const j = walker(g, a.id, 'Jaya, Venerated Firemage', 5);
  let lb = life(g, b);
  use(g, a.id, j, -2, { targets: [b.id] });
  assert.equal(life(g, b), lb - 2, 'Jaya herself: no bonus');
  lands(g, a.id, 'Mountain');
  lb = life(g, b);
  cast(g, a.id, 'Shock', { targets: [b.id] }); resolveAll(g);
  assert.equal(life(g, b), lb - 3, 'Shock deals 3');
  const giant = put(g, a.id, 'Hill Giant');
  const bears = put(g, a.id, 'Grizzly Bears');
  lb = life(g, b);
  attackWith(g, a.id, b.id, [giant, bears]);
  assert.equal(life(g, b), lb - 4 - 2, 'red Hill Giant deals 4, green Bears 2');
});
