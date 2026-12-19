// Planeswalkers, Duet batch 26: Arzakon, Deb Thomas, Greensleeves, Worzel the Protector, Thomil the Destroyer, Sifa Grent,
// Dyfed the Guiding Hand, Feroz Ulgrotha's Warden. The walkers are written out here; the other cards come from the card fixture.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { oracleFixture, scryCard } from './helpers.js';
import { buildIndex } from '../server/scryfall/index.js';
import { CardDB } from '../server/scryfall/cards.js';
import { characteristics } from '../server/game/layers.js';
import { scriptStatus } from '../server/cards/status.js';
import { syncStack } from '../server/game/stack.js';

const WALKERS = [
  ["Arzakon","{W}{U}{B}{R}{G}","Legendary Planeswalker — Arzakon","+2: Arzakon deals 3 damage to any other target.\n−3: Create a Black Lotus token. (It's a {0} artifact with \"{T}, Sacrifice this token: Add three mana of any one color.\")\n−7: Each player shuffles their hand and graveyard into their library, then draws seven cards.\nArzakon can be your commander.","4"],
  ["Deb Thomas","{3}{R}","Legendary Planeswalker — Deb","Whenever an Employee enters under your control, put a loyalty counter on Deb Thomas.\n+1: Create a 1/1 red Employee creature token.\n−X: Employees and Dogs you control get +X/+0 until end of turn.","3"],
  ["Greensleeves","{4}{G}{G}","Legendary Planeswalker — Greensleeves","+2: Create a Giant Badger token. (It's a {1}{G}{G} 2/2 Badger creature with \"Whenever this token blocks, it gets +2/+2 until end of turn.\")\n−3: Mill three cards. Put all permanent cards from among them into your hand.\n−8: Until end of turn, creatures you control have base power and toughness 8/8 and gain trample.\nGreensleeves can be your commander.","5"],
  ["Worzel, the Protector","{1}{W}{W}{W}","Legendary Planeswalker — Worzel","0: Create a 1/1 white Cat creature token with \"{T}: Put a loyalty counter on each planeswalker you control.\"\n−1: Look at the top six cards of your library. You may reveal a planeswalker or basic Plains card from among them and put it into your hand. Put the rest on the bottom of your library in a random order.\n−8: Create ten Scryb Sprites tokens. (They're {G} 1/1 Faerie creatures with flying.)\nWorzel, the Protector can be your commander.","4"],
  ["Thomil, the Destroyer","{3}{B}{B}","Legendary Planeswalker — Thomil","+2: Create a 2/2 black Zombie creature token.\n0: You may sacrifice a creature. If you do, add {B}{B}{B}.\n−5: Create a Lord of the Pit token. (It's a {4}{B}{B}{B} 7/7 Demon creature with flying, trample, and \"At the beginning of your upkeep, sacrifice another creature. If you can't, this token deals 7 damage to you.\")\nThomil, the Destroyer can be your commander.","4"],
  ["Sifa Grent","{3}{B}{R}","Legendary Planeswalker — Sifa","Whenever a creature dies, target opponent loses 1 life and you gain 1 life.\n+1: Goad up to two target creatures.\n−6: Each opponent exiles the top two cards of their library. Until end of turn, you may play those cards without paying their mana costs.\nSifa Grent can be your commander.","4"],
  ["Dyfed, the Guiding Hand","{3}{U}{U}","Legendary Planeswalker — Dyfed","+1: Create two tapped Powerstone tokens. (They're artifacts with \"{T}: Add {C}. This mana can't be spent to cast a nonartifact spell.\")\n−X: Untap X target artifacts.\n−6: Search your library for an artifact card, put it onto the battlefield, then shuffle.\nDyfed, the Guiding Hand can be your commander.","4"],
  ["Feroz, Ulgrotha's Warden","{3}{G}{W}{U}","Legendary Planeswalker — Feroz","+2: Create two 1/1 blue Bird creature tokens with flying.\n0: Draw a card. You may put a permanent card with mana value 4 or less from your hand onto the battlefield.\n−7: Create a Feroz's Ban token. (It's a {6} artifact with \"Creature spells cost {2} more to cast.\")\nFeroz, Ulgrotha's Warden can be your commander.","5"],
];
const db = new CardDB(buildIndex([...oracleFixture(), ...WALKERS.map(scryCard)]));
const T = table({ ...Object.fromEntries(WALKERS.map((r) => [r[0], 1])), Divination: 2, 'Grizzly Bears': 4, 'Hill Giant': 5, 'Mind Stone': 2, Ornithopter: 2, 'Serra Angel': 4, Shock: 4, Forest: 8, Island: 6, Mountain: 6, Plains: 6, Swamp: 4 }, db);
const { playing, obj, put, resolveAll, zone, choiceOf, cast, lands, throwsGame } = T;
const tokens = (g, pid, name) => g.zones.battlefield.filter((u) => obj(g, u).controller === pid && obj(g, u).token && (!name || new RegExp(name).test(obj(g, u).token.name)));
const walker = (g, me, name, loyalty) => { const u = put(g, me, name); obj(g, u).counters.loyalty = loyalty; return u; };
const ab = (g, me, u, loyalty, i = 0) => (g.stateFor(me).mana.abilities[u] || []).filter((x) => x.loyalty === loyalty)[i];
const use = (g, me, u, loyalty, extra = {}, i = 0) => { delete obj(g, u).loyaltyTurn; const a = ab(g, me, u, loyalty, i); assert.ok(a && !a.manual, `${loyalty} is scripted`); g.act(me, { type: 'activate', uid: u, index: a.index, ...extra }); resolveAll(g); };
const answer = (g, pid, pickFn) => { const c = choiceOf(g, pid); assert.ok(c, 'a choice is open'); g.act(pid, { type: 'choose', id: c.id, values: pickFn(c.options) }); resolveAll(g); };
const settle = (g) => { syncStack(g); resolveAll(g); };
const toMain = (g, me) => { if (g.turn.step !== 'main1') { g.act(me, { type: 'nextStep', to: 'main1' }); resolveAll(g); } };
const toStep = (g, me, step) => { g.act(me, { type: 'nextStep', to: step }); resolveAll(g); };
const onField = (g, u) => obj(g, u)?.zone === 'battlefield';
const hand = (g, p) => zone(g, p.id ?? p, 'hand').length;
const life = (g, p) => g.playerById(p.id ?? p).life;
const loyalty = (g, u) => obj(g, u).counters.loyalty;
const pt = (g, u) => { const c = characteristics(g, obj(g, u)); return [c.power, c.toughness]; };
const kw = (g, u, k) => characteristics(g, obj(g, u)).keywords.has(k);
const named = (g, pid, z, name) => zone(g, pid, z).filter((v) => obj(g, v).card === T.ref(name));
const toTop = (g, pid, name) => { const lib = zone(g, pid, 'library'); const u = lib.find((v) => obj(g, v).card === T.ref(name)) ?? (() => { g.act(pid, { type: 'move', uid: T.toHand(g, pid, name), to: 'library' }); return lib.find((v) => obj(g, v).card === T.ref(name)); })(); lib.splice(lib.indexOf(u), 1); lib.unshift(u); return u; };
const pick = (fn) => (o) => [(o.find(fn) || o[0]).value];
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
const attack = (g, me, them, uids) => {
  toStep(g, me, 'attackers');
  for (const u of uids) g.act(me, { type: 'attack', uid: u, target: them });
  g.act(me, { type: 'declareAttackers' }); resolveAll(g); settle(g);
};

const answerAll = (g, pid, fn = () => true) => { for (let i = 0; i < 8 && choiceOf(g, pid); i++) answer(g, pid, pick(fn)); };
const extraTurn = (g, me) => {
  const turn = g.turn.number;
  for (let i = 0; i < 20 && g.turn.number === turn; i++) {
    if (choiceOf(g, me)) answer(g, me, (o) => [o[0].value]);
    else { for (const u of zone(g, me, 'hand').slice(7)) g.act(me, { type: 'move', uid: u, to: 'library' }); g.act(me, { type: 'nextStep' }); }
    resolveAll(g);
  }
  return turn;
};




const useX = (g, me, u, x, extra = {}) => { delete obj(g, u).loyaltyTurn; const a = (g.stateFor(me).mana.abilities[u] || []).find((y) => y.loyalty === '−X'); assert.ok(a && !a.manual, '−X is scripted'); g.act(me, { type: 'activate', uid: u, index: a.index, x, ...extra }); resolveAll(g); };
const pool = (g, p) => Object.values(g.playerById(p.id ?? p).manaPool).reduce((s, v) => s + (typeof v === 'number' ? v : 0), 0);

test('Duet batch 26: every loyalty ability is scripted', () => {
  for (const [name] of WALKERS) assert.equal(scriptStatus(db.named(name)), 'full', name);
});

test('Arzakon: +2 three damage to another target, −3 Black Lotus for three of one color, −7 everyone reshuffles and draws seven', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const z = walker(g, a.id, 'Arzakon', 20);
  throwsGame(() => use(g, a.id, z, 2, { targets: [z] }), /target/i);
  const l = life(g, b);
  use(g, a.id, z, 2, { targets: [b.id] });
  assert.equal(life(g, b), l - 3);
  use(g, a.id, z, -3);
  const [lotus] = tokens(g, a.id, 'Black Lotus');
  assert.ok(lotus);
  const m = g.stateFor(a.id).mana;
  assert.ok(JSON.stringify(m).includes(lotus), 'the Lotus is a mana source');
  T.toHand(g, a.id, 'Shock');
  g.act(a.id, { type: 'move', uid: T.toHand(g, a.id, 'Shock'), to: 'graveyard' });
  use(g, a.id, z, -7);
  assert.equal(hand(g, a), 7);
  assert.equal(hand(g, b), 7);
  assert.equal(zone(g, a.id, 'graveyard').length, 0);
});

test('Deb Thomas: +1 Employee adds loyalty, −X pumps Employees', () => {
  const { g, a } = playing();
  toMain(g, a.id);
  const d = walker(g, a.id, 'Deb Thomas', 10);
  use(g, a.id, d, 1); settle(g);
  assert.equal(loyalty(g, d), 12, '+1 and the Employee trigger');
  const [emp] = tokens(g, a.id, 'Employee');
  const bear = put(g, a.id, 'Grizzly Bears');
  useX(g, a.id, d, 3);
  assert.deepEqual(pt(g, emp), [4, 1]);
  assert.deepEqual(pt(g, bear), [2, 2], 'not a Bear');
});

test('Greensleeves: +2 Giant Badger grows when it blocks, −3 mills three and keeps the permanents, −8 makes everything 8/8 trample', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const s = walker(g, a.id, 'Greensleeves', 20);
  use(g, a.id, s, 2);
  const [badger] = tokens(g, a.id, 'Giant Badger');
  assert.deepEqual(pt(g, badger), [2, 2]);
  toTop(g, a.id, 'Grizzly Bears'); toTop(g, a.id, 'Shock'); toTop(g, a.id, 'Forest');
  const bears = named(g, a.id, 'hand', 'Grizzly Bears').length, forests = named(g, a.id, 'hand', 'Forest').length;
  use(g, a.id, s, -3);
  assert.equal(named(g, a.id, 'hand', 'Grizzly Bears').length, bears + 1);
  assert.equal(named(g, a.id, 'hand', 'Forest').length, forests + 1);
  assert.ok(named(g, a.id, 'graveyard', 'Shock').length >= 1, 'the Shock stays milled');
  use(g, a.id, s, -8);
  assert.deepEqual(pt(g, badger), [8, 8]);
  assert.ok(kw(g, badger, 'trample'));
  endTurn(g);
  const giant = put(g, b.id, 'Hill Giant');
  toMain(g, b.id);
  toStep(g, b.id, 'attackers');
  g.act(b.id, { type: 'attack', uid: giant, target: a.id });
  g.act(b.id, { type: 'declareAttackers' }); resolveAll(g); settle(g);
  g.act(a.id, { type: 'block', uid: badger, attacker: giant });
  g.act(a.id, { type: 'declareBlockers' }); resolveAll(g); settle(g);
  assert.deepEqual(pt(g, badger), [4, 4], 'blocking gives +2/+2');
});

test('Worzel, the Protector: 0 Cat that adds loyalty, −1 digs for a walker or Plains, −8 ten Scryb Sprites', () => {
  const { g, a } = playing();
  toMain(g, a.id);
  const w = walker(g, a.id, 'Worzel, the Protector', 20);
  const other = walker(g, a.id, 'Arzakon', 3);
  use(g, a.id, w, 0);
  const [cat] = tokens(g, a.id, 'Cat');
  obj(g, cat).summoningSick = false;
  const cab = (g.stateFor(a.id).mana.abilities[cat] || [])[0];
  assert.ok(cab, 'the Cat has its ability');
  g.act(a.id, { type: 'activate', uid: cat, index: cab.index }); resolveAll(g);
  assert.equal(loyalty(g, other), 4);
  assert.equal(loyalty(g, w), 21);
  toTop(g, a.id, 'Plains'); toTop(g, a.id, 'Shock');
  const n = named(g, a.id, 'hand', 'Plains').length;
  use(g, a.id, w, -1);
  answer(g, a.id, pick((x) => /Plains/.test(x.label || '')));
  assert.equal(named(g, a.id, 'hand', 'Plains').length, n + 1);
  use(g, a.id, w, -8);
  const sprites = tokens(g, a.id, 'Scryb Sprites');
  assert.equal(sprites.length, 10);
  assert.ok(kw(g, sprites[0], 'flying'));
});

test('Thomil, the Destroyer: +2 Zombie, 0 sacrifices for BBB, −5 Lord of the Pit eats a creature each upkeep', () => {
  const { g, a } = playing();
  toMain(g, a.id);
  const t = walker(g, a.id, 'Thomil, the Destroyer', 20);
  use(g, a.id, t, 2);
  const [zombie] = tokens(g, a.id, 'Zombie');
  assert.deepEqual(pt(g, zombie), [2, 2]);
  use(g, a.id, t, 0);
  answerAll(g, a.id, (x) => x.value === zombie);
  assert.equal(onField(g, zombie), false);
  assert.equal(g.playerById(a.id).manaPool.B, 3);
  use(g, a.id, t, -5);
  const [lord] = tokens(g, a.id, 'Lord of the Pit');
  assert.deepEqual(pt(g, lord), [7, 7]);
  const bear = put(g, a.id, 'Grizzly Bears');
  endTurn(g); endTurn(g); settle(g);
  answerAll(g, a.id, (x) => x.value === bear);
  assert.equal(onField(g, bear), false, 'the Bear was eaten');
  toMain(g, a.id);
  const l = life(g, a);
  endTurn(g); endTurn(g); settle(g);
  answerAll(g, a.id);
  assert.equal(life(g, a), l - 7, 'nothing else to eat');
});

test('Sifa Grent: drains when a creature dies, +1 goads two, −6 plays their top two free', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const s = walker(g, a.id, 'Sifa Grent', 20);
  const x = put(g, b.id, 'Grizzly Bears'), y = put(g, b.id, 'Hill Giant');
  use(g, a.id, s, 1, { targets: [x, y] });
  assert.ok(obj(g, x).goadedBy?.includes(a.id) && obj(g, y).goadedBy?.includes(a.id));
  const la = life(g, a), lb = life(g, b);
  lands(g, a.id, 'Mountain');
  cast(g, a.id, 'Shock', { targets: [x] }); settle(g);
  answerAll(g, a.id, (v) => v.value === b.id);
  settle(g);
  assert.equal(life(g, b), lb - 1);
  assert.equal(life(g, a), la + 1);
  toTop(g, b.id, 'Serra Angel');
  use(g, a.id, s, -6);
  const ex = g.zones.exile.filter((u) => obj(g, u).owner === b.id);
  assert.equal(ex.length, 2);
  const angel = ex.find((u) => obj(g, u).card === T.ref('Serra Angel'));
  assert.ok(obj(g, angel).playableBy?.free && obj(g, angel).playableBy.pid === a.id);
  g.act(a.id, { type: 'cast', uid: angel }); settle(g);
  assert.ok(g.zones.battlefield.some((u) => obj(g, u).card === T.ref('Serra Angel') && obj(g, u).controller === a.id), 'cast free');
});

test('Dyfed, the Guiding Hand: +1 two tapped Powerstones, −X untaps X artifacts, −6 finds an artifact onto the battlefield', () => {
  const { g, a } = playing();
  toMain(g, a.id);
  const d = walker(g, a.id, 'Dyfed, the Guiding Hand', 20);
  use(g, a.id, d, 1);
  const ps = tokens(g, a.id, 'Powerstone');
  assert.equal(ps.length, 2);
  assert.ok(ps.every((u) => obj(g, u).tapped));
  useX(g, a.id, d, 2, { targets: ps });
  assert.ok(ps.every((u) => !obj(g, u).tapped));
  for (const u of named(g, a.id, 'hand', 'Mind Stone')) g.act(a.id, { type: 'move', uid: u, to: 'library' });
  use(g, a.id, d, -6);
  answer(g, a.id, pick((x) => /Mind Stone/.test(x.label || '')));
  assert.ok(g.zones.battlefield.some((u) => obj(g, u).card === T.ref('Mind Stone')));
});

test('Feroz, Ulgrotha’s Warden: +2 two Birds, 0 draws and puts a cheap permanent, −7 Ban taxes creature spells', () => {
  const { g, a } = playing();
  toMain(g, a.id);
  const f = walker(g, a.id, "Feroz, Ulgrotha's Warden", 20);
  use(g, a.id, f, 2);
  const birds = tokens(g, a.id, 'Bird');
  assert.equal(birds.length, 2);
  assert.ok(kw(g, birds[0], 'flying'));
  T.toHand(g, a.id, 'Grizzly Bears');
  const h = hand(g, a);
  use(g, a.id, f, 0);
  answer(g, a.id, pick((x) => /Grizzly Bears/.test(x.label || '')));
  assert.equal(hand(g, a), h, 'drew one, put one');
  assert.ok(g.zones.battlefield.some((u) => obj(g, u).card === T.ref('Grizzly Bears') && obj(g, u).controller === a.id));
  use(g, a.id, f, -7);
  assert.equal(tokens(g, a.id, 'Ban').length, 1);
  lands(g, a.id, 'Forest', 'Forest');
  throwsGame(() => cast(g, a.id, 'Grizzly Bears'), /mana/i);
  lands(g, a.id, 'Forest', 'Forest');
  cast(g, a.id, 'Grizzly Bears'); settle(g);
});
