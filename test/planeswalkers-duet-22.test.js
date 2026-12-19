// Planeswalkers, Duet batch 22 (HANDOFF-planeswalkers.md): Jared Carthalion, Liliana the Necromancer, Mu Yanling, Mu
// Yanling Celestial Wind, Nicol Bolas the Deceiver, Nissa Genesis Mage, Nissa Nature's Artisan, Oko the Trickster.
// The walkers are written out here; the other cards come from the card fixture.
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
  ["Jared Carthalion","{W}{U}{B}{R}{G}","Legendary Planeswalker — Jared","+1: Create a 3/3 Kavu creature token with trample that's all colors.\n−3: Choose up to two target creatures. For each of them, put a number of +1/+1 counters on it equal to the number of colors it is.\n−6: Return target multicolored card from your graveyard to your hand. If that card was all colors, draw a card and create two Treasure tokens.\nJared Carthalion can be your commander.","5"],
  ["Liliana, the Necromancer","{3}{B}{B}","Legendary Planeswalker — Liliana","+1: Target player loses 2 life.\n−1: Return target creature card from your graveyard to your hand.\n−7: Destroy up to two target creatures. Put up to two creature cards from graveyards onto the battlefield under your control.","4"],
  ["Mu Yanling","{4}{U}{U}","Legendary Planeswalker — Yanling","+2: Target creature can't be blocked this turn.\n−3: Draw two cards.\n−10: Tap all creatures your opponents control. You take an extra turn after this one.","5"],
  ["Mu Yanling, Celestial Wind","{4}{U}{U}","Legendary Planeswalker — Yanling","+1: Until your next turn, up to one target creature gets -5/-0.\n−3: Return up to two target creatures to their owners' hands.\n−7: Creatures you control with flying get +5/+5 until end of turn.","5"],
  ["Nicol Bolas, the Deceiver","{5}{U}{B}{R}","Legendary Planeswalker — Bolas","+3: Each opponent loses 3 life unless that player sacrifices a nonland permanent of their choice or discards a card.\n−3: Destroy target creature. Draw a card.\n−11: Nicol Bolas deals 7 damage to each opponent. You draw seven cards.","5"],
  ["Nissa, Genesis Mage","{5}{G}{G}","Legendary Planeswalker — Nissa","+2: Untap up to two target creatures and up to two target lands.\n−3: Target creature gets +5/+5 until end of turn.\n−10: Look at the top ten cards of your library. You may put any number of creature and/or land cards from among them onto the battlefield. Put the rest on the bottom of your library in a random order.","5"],
  ["Nissa, Nature's Artisan","{4}{G}{G}","Legendary Planeswalker — Nissa","+3: You gain 3 life.\n−4: Reveal the top two cards of your library. Put all land cards from among them onto the battlefield and the rest into your hand.\n−12: Creatures you control get +5/+5 and gain trample until end of turn.","5"],
  ["Oko, the Trickster","{4}{G}{U}","Legendary Planeswalker — Oko","+1: Put two +1/+1 counters on up to one target creature you control.\n0: Until end of turn, Oko becomes a copy of target creature you control. Prevent all damage that would be dealt to him this turn.\n−7: Until end of turn, each creature you control has base power and toughness 10/10 and gains trample.","4"],
];
// a two-colour and a five-colour creature with no abilities, for Jared Carthalion
const WOLF = ['Watchwolf', '{G}{W}', 'Creature — Wolf', '', '3/3'];
const FUSION = ['Fusion Elemental', '{W}{U}{B}{R}{G}', 'Creature — Elemental', '', '8/8'];
const db = new CardDB(buildIndex([...oracleFixture(), ...WALKERS.map(scryCard), scryCard(WOLF, 50), scryCard(FUSION, 51)]));
const T = table({ ...Object.fromEntries(WALKERS.map((r) => [r[0], 1])), Watchwolf: 1, 'Fusion Elemental': 1, 'Grizzly Bears': 4, 'Hill Giant': 5, Ornithopter: 2, 'Serra Angel': 4, Shock: 4, Forest: 6, Island: 6, Mountain: 6, Plains: 6, Swamp: 4 }, db);
const { playing, obj, put, resolveAll, zone, choiceOf, throwsGame } = T;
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

const grave = (g, pid, name) => { const u = put(g, pid, name); g.act(pid, { type: 'move', uid: u, to: 'graveyard' }); return named(g, pid, 'graveyard', name).at(-1); };

test('Duet batch 22: every loyalty ability is scripted', () => {
  for (const [name] of WALKERS) assert.equal(scriptStatus(db.named(name)), 'full', name);
});

test('Jared Carthalion: +1 all-colour Kavu, −3 counters by colours, −6 returns a multicoloured card (all colours: draw and Treasures)', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const j = walker(g, a.id, 'Jared Carthalion', 20);
  use(g, a.id, j, 1);
  const [kavu] = tokens(g, a.id, 'Kavu');
  assert.deepEqual(pt(g, kavu), [3, 3]);
  assert.ok(kw(g, kavu, 'trample'));
  assert.equal(characteristics(g, obj(g, kavu)).colors.length, 5);
  const wolf = put(g, b.id, 'Watchwolf');
  use(g, a.id, j, -3, { targets: [kavu, wolf] });
  assert.equal(obj(g, kavu).counters['+1/+1'], 5);
  assert.equal(obj(g, wolf).counters['+1/+1'], 2);
  // −6: a mono-coloured card can't be chosen; a two-colour card just returns
  const bear = grave(g, a.id, 'Grizzly Bears');
  throwsGame(() => { delete obj(g, j).loyaltyTurn; g.act(a.id, { type: 'activate', uid: j, index: ab(g, a.id, j, -6).index, targets: [bear] }); });
  const ww = grave(g, a.id, 'Watchwolf');
  let n = hand(g, a);
  use(g, a.id, j, -6, { targets: [ww] });
  assert.equal(hand(g, a), n + 1, 'only the Watchwolf');
  assert.equal(tokens(g, a.id, 'Treasure').length, 0);
  const fe = grave(g, a.id, 'Fusion Elemental');
  n = hand(g, a);
  use(g, a.id, j, -6, { targets: [fe] });
  assert.equal(hand(g, a), n + 2, 'the Elemental and a card');
  assert.equal(tokens(g, a.id, 'Treasure').length, 2);
});

test('Liliana, the Necromancer: +1 drains a player, −1 returns a creature card, −7 destroys two and steals from graveyards', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const l = walker(g, a.id, 'Liliana, the Necromancer', 20);
  const before = life(g, b);
  use(g, a.id, l, 1, { targets: [b.id] });
  assert.equal(life(g, b), before - 2);
  const bear = grave(g, a.id, 'Grizzly Bears');
  use(g, a.id, l, -1, { targets: [bear] });
  assert.equal(named(g, a.id, 'hand', 'Grizzly Bears').length >= 1, true);
  assert.equal(named(g, a.id, 'graveyard', 'Grizzly Bears').length, 0);
  const giant = put(g, b.id, 'Hill Giant'), angel = put(g, b.id, 'Serra Angel');
  use(g, a.id, l, -7, { targets: [giant, angel] });
  assert.equal(onField(g, giant), false);
  assert.equal(onField(g, angel), false);
  answer(g, a.id, (o) => o.filter((x) => /Hill Giant|Serra Angel/.test(x.label)).map((x) => x.value));
  const mine = g.zones.battlefield.filter((u) => obj(g, u).controller === a.id && /Hill Giant|Serra Angel/.test(characteristics(g, obj(g, u)).name));
  assert.equal(mine.length, 2, 'both come back under my control');
});

test('Mu Yanling: +2 unblockable, −3 draws two, −10 taps their creatures and takes an extra turn', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const m = walker(g, a.id, 'Mu Yanling', 20);
  const bear = put(g, a.id, 'Grizzly Bears');
  use(g, a.id, m, 2, { targets: [bear] });
  assert.ok(kw(g, bear, 'unblockable'));
  const n = hand(g, a);
  use(g, a.id, m, -3);
  assert.equal(hand(g, a), n + 2);
  const theirs = put(g, b.id, 'Hill Giant');
  use(g, a.id, m, -10);
  assert.equal(obj(g, theirs).tapped, true);
  const turn = g.turn.number;
  for (let i = 0; i < 20 && g.turn.number === turn; i++) {
    if (choiceOf(g, a.id)) answer(g, a.id, (o) => [o[0].value]);
    else { for (const u of zone(g, a.id, 'hand').slice(7)) g.act(a.id, { type: 'move', uid: u, to: 'library' }); g.act(a.id, { type: 'nextStep' }); }
    resolveAll(g);
  }
  assert.equal(g.turn.number, turn + 1);
  assert.equal(g.turn.active, a.id, 'an extra turn');
});

test('Mu Yanling, Celestial Wind: +1 is -5/-0 until your next turn, −3 bounces two, −7 pumps your fliers', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const m = walker(g, a.id, 'Mu Yanling, Celestial Wind', 20);
  const giant = put(g, b.id, 'Hill Giant');
  use(g, a.id, m, 1, { targets: [giant] });
  assert.deepEqual(pt(g, giant), [-2, 3]);
  endTurn(g);
  assert.deepEqual(pt(g, giant), [-2, 3], 'still on their turn');
  endTurn(g);
  assert.deepEqual(pt(g, giant), [3, 3], 'gone on my next turn');
  toMain(g, a.id);
  const x = put(g, b.id, 'Grizzly Bears');
  use(g, a.id, m, -3, { targets: [giant, x] });
  assert.equal(onField(g, giant), false);
  assert.equal(named(g, b.id, 'hand', 'Hill Giant').length >= 1, true, 'to the owner’s hand');
  const angel = put(g, a.id, 'Serra Angel'), bear = put(g, a.id, 'Grizzly Bears');
  use(g, a.id, m, -7);
  assert.deepEqual(pt(g, angel), [9, 9]);
  assert.deepEqual(pt(g, bear), [2, 2], 'no flying, no pump');
});

test('Nicol Bolas, the Deceiver: +3 sacrifice, discard or lose 3; −3 destroys and draws; −11 seven damage and seven cards', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const nb = walker(g, a.id, 'Nicol Bolas, the Deceiver', 30);
  const bear = put(g, b.id, 'Grizzly Bears');
  use(g, a.id, nb, 3);
  answer(g, b.id, pick((x) => x.value === bear));
  assert.equal(onField(g, bear), false, 'sacrificed');
  const h = hand(g, b);
  use(g, a.id, nb, 3);
  answer(g, b.id, pick((x) => /^Discard/.test(x.label)));
  assert.equal(hand(g, b), h - 1, 'discarded');
  const before = life(g, b);
  use(g, a.id, nb, 3);
  answer(g, b.id, pick((x) => x.value === 'lose'));
  assert.equal(life(g, b), before - 3, 'lost 3');
  const giant = put(g, b.id, 'Hill Giant');
  const n = hand(g, a);
  use(g, a.id, nb, -3, { targets: [giant] });
  assert.equal(onField(g, giant), false);
  assert.equal(hand(g, a), n + 1);
  const l = life(g, b), m = hand(g, a);
  use(g, a.id, nb, -11);
  assert.equal(life(g, b), l - 7);
  assert.equal(hand(g, a), m + 7);
});

test('Nissa, Genesis Mage: +2 untaps two creatures and two lands, −3 +5/+5, −10 puts creatures and lands from the top ten', () => {
  const { g, a } = playing();
  toMain(g, a.id);
  const ns = walker(g, a.id, 'Nissa, Genesis Mage', 20);
  const c1 = put(g, a.id, 'Grizzly Bears'), c2 = put(g, a.id, 'Hill Giant'), c3 = put(g, a.id, 'Serra Angel');
  const l1 = put(g, a.id, 'Forest'), l2 = put(g, a.id, 'Forest');
  for (const u of [c1, c2, c3, l1, l2]) obj(g, u).tapped = true;
  use(g, a.id, ns, 2, { targets: [c1, c2, l1, l2] });
  for (const u of [c1, c2, l1, l2]) assert.equal(obj(g, u).tapped, false);
  assert.equal(obj(g, c3).tapped, true);
  use(g, a.id, ns, -3, { targets: [c1] });
  assert.deepEqual(pt(g, c1), [7, 7]);
  toTop(g, a.id, 'Shock');
  const libN = zone(g, a.id, 'library').length;
  const top = zone(g, a.id, 'library').slice(0, 10);
  const fits = top.filter((u) => /Creature|Land/.test(characteristics(g, obj(g, u)).type));
  assert.ok(fits.length && fits.length < 10, 'a mix on top');
  const field = g.zones.battlefield.length;
  use(g, a.id, ns, -10);
  if (fits.length) answer(g, a.id, (o) => o.map((x) => x.value));
  assert.equal(g.zones.battlefield.length, field + fits.length);
  assert.equal(zone(g, a.id, 'library').length, libN - fits.length);
});

test('Nissa, Nature’s Artisan: +3 life, −4 lands to the battlefield and the rest to hand, −12 +5/+5 and trample', () => {
  const { g, a } = playing();
  toMain(g, a.id);
  const ns = walker(g, a.id, "Nissa, Nature's Artisan", 20);
  const l = life(g, a);
  use(g, a.id, ns, 3);
  assert.equal(life(g, a), l + 3);
  const shock = toTop(g, a.id, 'Shock');
  const forest = toTop(g, a.id, 'Forest');
  assert.deepEqual(zone(g, a.id, 'library').slice(0, 2), [forest, shock]);
  const field = g.zones.battlefield.length, h = hand(g, a);
  use(g, a.id, ns, -4);
  assert.equal(g.zones.battlefield.length, field + 1, 'the Forest');
  assert.equal(hand(g, a), h + 1, 'the Shock');
  const bear = put(g, a.id, 'Grizzly Bears');
  use(g, a.id, ns, -12);
  assert.deepEqual(pt(g, bear), [7, 7]);
  assert.ok(kw(g, bear, 'trample'));
});

test('Oko, the Trickster: +1 two counters, 0 copies your creature, −7 makes yours 10/10 tramplers', () => {
  const { g, a } = playing();
  toMain(g, a.id);
  const o = walker(g, a.id, 'Oko, the Trickster', 20);
  const bear = put(g, a.id, 'Grizzly Bears');
  use(g, a.id, o, 1, { targets: [bear] });
  assert.equal(obj(g, bear).counters['+1/+1'], 2);
  const giant = put(g, a.id, 'Hill Giant');
  use(g, a.id, o, -7);
  assert.deepEqual(pt(g, giant), [10, 10]);
  assert.deepEqual(pt(g, bear), [12, 12], 'counters still count');
  assert.ok(kw(g, giant, 'trample'));
  const angel = put(g, a.id, 'Serra Angel');
  use(g, a.id, o, 0, { targets: [angel] });
  assert.equal(characteristics(g, obj(g, o)).name, 'Serra Angel');
  assert.deepEqual(pt(g, o), [4, 4], 'the −7 only touched the creatures it saw');
  assert.ok(kw(g, o, 'flying'));
});
