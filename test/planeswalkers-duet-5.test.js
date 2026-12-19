// Planeswalkers, Duet batch 5 (scripts-pw-duet.js): Elspeth Resplendent, Tibalt the Fiend-Blooded, Basri Ket, Kiora
// the Crashing Wave, Chandra Acolyte of Flame, Chandra Flame's Catalyst, Tezzeret Artifice Master.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { characteristics } from '../server/game/layers.js';
import { castableFor } from '../server/game/mana.js';
import { scriptStatus } from '../server/cards/status.js';

const WALKERS = [
["Elspeth Resplendent","{3}{W}{W}","Legendary Planeswalker — Elspeth","+1: Choose up to one target creature. Put a +1/+1 counter and a counter from among flying, first strike, lifelink, or vigilance on it.\n−3: Look at the top seven cards of your library. You may put a permanent card with mana value 3 or less from among them onto the battlefield with a shield counter on it. Put the rest on the bottom of your library in a random order.\n−7: Create five 3/3 white Angel creature tokens with flying.","5",[]],
["Tibalt, the Fiend-Blooded","{R}{R}","Legendary Planeswalker — Tibalt","+1: Draw a card, then discard a card at random.\n−4: Tibalt deals damage equal to the number of cards in target player's hand to that player.\n−6: Gain control of all creatures until end of turn. Untap them. They gain haste until end of turn.","2",[]],
["Basri Ket","{1}{W}{W}","Legendary Planeswalker — Basri","+1: Put a +1/+1 counter on up to one target creature. It gains indestructible until end of turn.\n−2: Whenever one or more nontoken creatures attack this turn, create that many 1/1 white Soldier creature tokens that are tapped and attacking.\n−6: You get an emblem with \"At the beginning of combat on your turn, create a 1/1 white Soldier creature token, then put a +1/+1 counter on each creature you control.\"","3",[]],
["Kiora, the Crashing Wave","{2}{G}{U}","Legendary Planeswalker — Kiora","+1: Until your next turn, prevent all damage that would be dealt to and dealt by target permanent an opponent controls.\n−1: Draw a card. You may play an additional land this turn.\n−5: You get an emblem with \"At the beginning of your end step, create a 9/9 blue Kraken creature token.\"","2",[]],
["Chandra, Acolyte of Flame","{1}{R}{R}","Legendary Planeswalker — Chandra","0: Put a loyalty counter on each red planeswalker you control.\n0: Create two 1/1 red Elemental creature tokens. They gain haste. Sacrifice them at the beginning of the next end step.\n−2: You may cast target instant or sorcery card with mana value 3 or less from your graveyard. If that spell would be put into your graveyard, exile it instead.","4",[]],
["Chandra, Flame's Catalyst","{4}{R}{R}","Legendary Planeswalker — Chandra","+1: Chandra deals 3 damage to each opponent.\n−2: You may cast target red instant or sorcery card from your graveyard. If that spell would be put into your graveyard, exile it instead.\n−8: Discard your hand, then draw seven cards. Until end of turn, you may cast spells from your hand without paying their mana costs.","5",[]],
["Tezzeret, Artifice Master","{3}{U}{U}","Legendary Planeswalker — Tezzeret","+1: Create a 1/1 colorless Thopter artifact creature token with flying.\n0: Draw a card. If you control three or more artifacts, draw two cards instead.\n−9: You get an emblem with \"At the beginning of your end step, search your library for a permanent card, put it onto the battlefield, then shuffle.\"","5",[]],
];
const db = dbWith(WALKERS);
const T = table({ ...Object.fromEntries(WALKERS.map((r) => [r[0], 1])), 'Grizzly Bears': 4, Ornithopter: 4, Shock: 4, Divination: 2, Forest: 10, Island: 10, Mountain: 10, Plains: 8 }, db);
const { playing, obj, put, resolveAll, zone, choiceOf, cast, lands, tokens } = T;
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
const onField = (g, u) => obj(g, u)?.zone === 'battlefield';
const hand = (g, p) => zone(g, p.id ?? p, 'hand').length;
const yard = (g, p) => zone(g, p.id ?? p, 'graveyard').length;
const inExile = (g, pid, name) => g.zones.exile.some((v) => obj(g, v).card === T.ref(name) && obj(g, v).owner === pid) && !zone(g, pid, 'graveyard').some((v) => obj(g, v).card === T.ref(name));
const kw = (g, u) => characteristics(g, obj(g, u)).keywords;
const pt = (g, u) => { const c = characteristics(g, obj(g, u)); return [c.power, c.toughness]; };
// a card of this name into the graveyard (from the library, else the hand)
const toYard = (g, pid, name) => { const u = T.toHand(g, pid, name); g.act(pid, { type: 'move', uid: u, to: 'graveyard' }); return zone(g, pid, 'graveyard').findLast((v) => obj(g, v).card === T.ref(name)); };

test('Duet batch 5: every loyalty ability is scripted', () => {
  for (const [name] of WALKERS) assert.equal(scriptStatus(db.named(name)), 'full', name);
});

test('Elspeth Resplendent: +1 a counter and a keyword counter; −3 a small permanent with a shield counter; −7 five Angels', () => {
  const { g, a } = playing();
  const u = walker(g, a.id, 'Elspeth Resplendent', 5);
  const bear = put(g, a.id, 'Grizzly Bears');
  use(g, a.id, u, 1, { targets: [bear] });
  answer(g, a.id, (o) => [o.find((x) => /flying/.test(x.label)).value]);
  assert.deepEqual(pt(g, bear), [3, 3]);
  assert.ok(kw(g, bear).has('flying'));
  // −3: a Grizzly Bears on top of the library comes in with a shield counter, the rest go to the bottom
  const { g: g2, a: a2 } = playing();
  const e2 = walker(g2, a2.id, 'Elspeth Resplendent', 5);
  const lib = zone(g2, a2.id, 'library');
  // (with some shuffles every Grizzly Bears is in the opening hand: put one back)
  const top = lib.find((v) => obj(g2, v).card === T.ref('Grizzly Bears')) ?? (() => { const h = T.toHand(g2, a2.id, 'Grizzly Bears'); g2.act(a2.id, { type: 'move', uid: h, to: 'library' }); return lib.find((v) => obj(g2, v).card === T.ref('Grizzly Bears')); })();
  lib.splice(lib.indexOf(top), 1); lib.unshift(top);
  const size = lib.length;
  use(g2, a2.id, e2, -3);
  const c = choiceOf(g2, a2.id);
  assert.ok(c, 'a choice is open');
  assert.ok(!c.options.some((o) => /Divination|Shock/.test(o.label)), 'only permanents with mana value 3 or less');
  answer(g2, a2.id, (o) => [o.find((x) => /Grizzly/.test(x.label)).value]);
  const came = T.onField(g2, 'Grizzly Bears');
  assert.equal(came.length, 1);
  assert.equal(obj(g2, came[0]).counters.shield, 1);
  assert.equal(zone(g2, a2.id, 'library').length, size - 1);
  // −7: five 3/3 flying Angels
  const { g: g3, a: a3 } = playing();
  const e3 = walker(g3, a3.id, 'Elspeth Resplendent', 7);
  use(g3, a3.id, e3, -7);
  const angels = tokens(g3, 'Angel');
  assert.equal(angels.length, 5);
  assert.deepEqual(pt(g3, angels[0].uid), [3, 3]);
  assert.ok(kw(g3, angels[0].uid).has('flying'));
});

test('Tibalt, the Fiend-Blooded: +1 draws then discards at random; −4 damage equal to hand size; −6 takes every creature', () => {
  const { g, a, b } = playing();
  const u = walker(g, a.id, 'Tibalt, the Fiend-Blooded', 6);
  const h = hand(g, a), gy = yard(g, a);
  use(g, a.id, u, 1);
  assert.equal(choiceOf(g, a.id), undefined, 'no choice: it is random');
  assert.equal(hand(g, a), h); assert.equal(yard(g, a), gy + 1);
  const n = hand(g, b);
  assert.ok(n > 0);
  use(g, a.id, u, -4, { targets: [b.id] });
  assert.equal(T.life(g, b), 20 - n);
  // −6
  const { g: g2, a: a2, b: b2 } = playing();
  const t2 = walker(g2, a2.id, 'Tibalt, the Fiend-Blooded', 6);
  const theirs = put(g2, b2.id, 'Grizzly Bears');
  obj(g2, theirs).tapped = true; obj(g2, theirs).summoningSick = true;
  use(g2, a2.id, t2, -6);
  assert.equal(obj(g2, theirs).controller, a2.id);
  assert.ok(!obj(g2, theirs).tapped, 'untapped');
  assert.ok(kw(g2, theirs).has('haste'));
  endTurn(g2);
  assert.equal(obj(g2, theirs).controller, b2.id, 'back at end of turn');
});

test('Basri Ket: +1 counter and indestructible; −2 Soldiers for each nontoken attacker; −6 emblem at combat', () => {
  const { g, a, b } = playing();
  const u = walker(g, a.id, 'Basri Ket', 6);
  const x = put(g, a.id, 'Grizzly Bears'), y = put(g, a.id, 'Grizzly Bears');
  use(g, a.id, u, 1, { targets: [x] });
  assert.deepEqual(pt(g, x), [3, 3]);
  assert.ok(kw(g, x).has('indestructible'));
  use(g, a.id, u, -2);
  g.act(a.id, { type: 'nextStep', to: 'attackers' }); resolveAll(g);
  for (const c of [x, y]) g.act(a.id, { type: 'attack', uid: c, target: b.id });
  g.act(a.id, { type: 'declareAttackers' }); resolveAll(g);
  const soldiers = tokens(g, 'Soldier');
  assert.equal(soldiers.length, 2, 'one per nontoken attacker');
  for (const s of soldiers) { assert.ok(s.tapped); assert.equal(s.attacking, b.id); }
  g.act(b.id, { type: 'declareBlockers' }); resolveAll(g);
  g.act(a.id, { type: 'combatDamage' }); resolveAll(g);
  assert.equal(T.life(g, b), 20 - 3 - 2 - 1 - 1);
  // −6: at the beginning of combat on your turn, a Soldier, then a counter on each creature
  const { g: g2, a: a2 } = playing();
  const b6 = walker(g2, a2.id, 'Basri Ket', 6);
  const bear = put(g2, a2.id, 'Grizzly Bears');
  use(g2, a2.id, b6, -6);
  assert.equal(g2.playerById(a2.id).emblems.length, 1);
  g2.act(a2.id, { type: 'nextStep' }); resolveAll(g2);
  assert.equal(g2.turn.step, 'beginCombat');
  const s = tokens(g2, 'Soldier');
  assert.equal(s.length, 1);
  assert.deepEqual(pt(g2, s[0].uid), [2, 2]);
  assert.deepEqual(pt(g2, bear), [3, 3]);
});

test('Kiora, the Crashing Wave: +1 prevents damage to and by; −1 draw and an extra land; −5 Kraken emblem', () => {
  const { g, a, b } = playing();
  const u = walker(g, a.id, 'Kiora, the Crashing Wave', 5);
  const theirs = put(g, b.id, 'Grizzly Bears');
  use(g, a.id, u, 1, { targets: [theirs] });
  lands(g, a.id, 'Mountain');
  cast(g, a.id, 'Shock', { targets: [theirs] }); resolveAll(g);
  assert.ok(onField(g, theirs), 'no damage to it');
  assert.equal(obj(g, theirs).damage || 0, 0);
  const h = hand(g, a);
  use(g, a.id, u, -1);
  assert.equal(hand(g, a), h + 1);
  assert.equal(g.playerById(a.id).extraLandsThisTurn, 1);
  // −5
  const { g: g2, a: a2 } = playing();
  const k2 = walker(g2, a2.id, 'Kiora, the Crashing Wave', 5);
  use(g2, a2.id, k2, -5);
  endTurn(g2);
  const kr = tokens(g2, 'Kraken');
  assert.equal(kr.length, 1);
  assert.deepEqual(pt(g2, kr[0].uid), [9, 9]);
});

test('Chandra, Acolyte of Flame: 0 loyalty on red walkers; 0 two Elementals sacrificed at end; −2 recasts a cheap spell', () => {
  const { g, a } = playing();
  const u = walker(g, a.id, 'Chandra, Acolyte of Flame', 4);
  const tib = walker(g, a.id, 'Tibalt, the Fiend-Blooded', 2), kio = walker(g, a.id, 'Kiora, the Crashing Wave', 2);
  use(g, a.id, u, 0, {}, 0);
  assert.equal(obj(g, u).counters.loyalty, 5);
  assert.equal(obj(g, tib).counters.loyalty, 3);
  assert.equal(obj(g, kio).counters.loyalty, 2, 'not red');
  // 0: two hasty Elementals, gone at the end step
  const { g: g2, a: a2 } = playing();
  const c2 = walker(g2, a2.id, 'Chandra, Acolyte of Flame', 4);
  use(g2, a2.id, c2, 0, {}, 1);
  const els = tokens(g2, 'Elemental');
  assert.equal(els.length, 2);
  assert.ok(kw(g2, els[0].uid).has('haste'));
  endTurn(g2);
  assert.equal(tokens(g2, 'Elemental').length, 0);
  // −2: Shock from the graveyard, then exiled
  const { g: g3, a: a3, b: b3 } = playing();
  const c3 = walker(g3, a3.id, 'Chandra, Acolyte of Flame', 4);
  const shock = toYard(g3, a3.id, 'Shock');
  toYard(g3, a3.id, 'Divination');
  use(g3, a3.id, c3, -2, { targets: [shock] });
  lands(g3, a3.id, 'Mountain');
  cast(g3, a3.id, 'Shock', { uid: shock, targets: [b3.id] }); resolveAll(g3);
  assert.equal(T.life(g3, b3), 18);
  assert.ok(inExile(g3, a3.id, 'Shock'), 'exiled, not back in the graveyard');
});

test('Chandra, Flame’s Catalyst: +1 3 to each opponent; −2 a red spell from the graveyard; −8 new hand of free spells', () => {
  const { g, a, b } = playing();
  const u = walker(g, a.id, "Chandra, Flame's Catalyst", 8);
  use(g, a.id, u, 1);
  assert.equal(T.life(g, b), 17);
  const shock = toYard(g, a.id, 'Shock');
  use(g, a.id, u, -2, { targets: [shock] });
  lands(g, a.id, 'Mountain');
  cast(g, a.id, 'Shock', { uid: shock, targets: [b.id] }); resolveAll(g);
  assert.equal(T.life(g, b), 15);
  assert.ok(inExile(g, a.id, 'Shock'), 'exiled, not back in the graveyard');
  // −8
  const { g: g2, a: a2 } = playing();
  const c2 = walker(g2, a2.id, "Chandra, Flame's Catalyst", 8);
  T.toHand(g2, a2.id, 'Divination');
  const old = hand(g2, a2), gy2 = yard(g2, a2);
  use(g2, a2.id, c2, -8);
  assert.equal(yard(g2, a2), gy2 + old + 1, 'the old hand is discarded (and Chandra, at 0 loyalty)');
  assert.ok(zone(g2, a2.id, 'graveyard').some((v) => obj(g2, v).card === T.ref('Divination')));
  assert.equal(hand(g2, a2), 7);
  const card = zone(g2, a2.id, 'hand').find((v) => obj(g2, v).card !== T.ref('Forest') && obj(g2, v).card !== T.ref('Island') && obj(g2, v).card !== T.ref('Mountain') && obj(g2, v).card !== T.ref('Plains'));
  if (card) assert.ok(castableFor(g2, a2.id)[card][0].alts.some((x) => x.alt === 'free' && x.ok), 'free this turn');
  endTurn(g2); endTurn(g2);
  const later = zone(g2, a2.id, 'hand').find((v) => obj(g2, v).card === T.ref('Shock') || obj(g2, v).card === T.ref('Grizzly Bears'));
  if (later) assert.ok(!castableFor(g2, a2.id)[later]?.[0]?.alts?.some((x) => x.alt === 'free'), 'only that turn');
});

test('Tezzeret, Artifice Master: +1 Thopter; 0 draws two with three artifacts; −9 a permanent each end step', () => {
  const { g, a } = playing();
  const u = walker(g, a.id, 'Tezzeret, Artifice Master', 9);
  use(g, a.id, u, 1);
  const th = tokens(g, 'Thopter');
  assert.equal(th.length, 1);
  assert.ok(kw(g, th[0].uid).has('flying'));
  let h = hand(g, a);
  use(g, a.id, u, 0);
  assert.equal(hand(g, a), h + 1, 'one artifact: one card');
  put(g, a.id, 'Ornithopter'); put(g, a.id, 'Ornithopter');
  endTurn(g); endTurn(g);
  h = hand(g, a);
  use(g, a.id, u, 0);
  assert.equal(hand(g, a), h + 2, 'three artifacts: two cards');
  // −9
  const { g: g2, a: a2 } = playing();
  const t2 = walker(g2, a2.id, 'Tezzeret, Artifice Master', 9);
  use(g2, a2.id, t2, -9);
  const n = g2.zones.battlefield.length, lib = zone(g2, a2.id, 'library').length;
  let p = g2.turn.active;
  for (let i = 0; i < 20 && g2.turn.step !== 'end'; i++) { g2.act(p, { type: 'nextStep' }); resolveAll(g2); if (g2.turn.step === 'attackers' && g2.combat && !g2.combat.declared) { g2.act(p, { type: 'declareAttackers' }); resolveAll(g2); } }
  const c = choiceOf(g2, a2.id);
  if (c) answer(g2, a2.id, (o) => [(o.find((x) => /Grizzly/.test(x.label)) || o[0]).value]);
  assert.equal(g2.zones.battlefield.length, n + 1, 'a permanent card came in');
  assert.equal(zone(g2, a2.id, 'library').length, lib - 1);
});
