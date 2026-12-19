// Planeswalkers, Duet batch 10 (scripts-pw-duet.js): Zariel, Sorin Solemn Visitor, Archangel Elspeth, Huatli
// Warrior Poet, Lord Windgrace, Sorin the Mirthless, Narset of the Ancient Way, Kiora Master of the Depths.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { characteristics } from '../server/game/layers.js';
import { dealDamage } from '../server/game/effects.js';
import { poolFor } from '../server/game/mana.js';
import { settle } from '../server/game/triggers.js';
import { scriptStatus } from '../server/cards/status.js';

const WALKERS = [
  ["Zariel, Archduke of Avernus","{2}{R}{R}","Legendary Planeswalker — Zariel","+1: Creatures you control get +1/+0 and gain haste until end of turn.\n0: Create a 1/1 red Devil creature token with \"When this token dies, it deals 1 damage to any target.\"\n−6: You get an emblem with \"At the end of the first combat phase on your turn, untap target creature you control. After this phase, there is an additional combat phase.\"","4",[]],
  ["Sorin, Solemn Visitor","{2}{W}{B}","Legendary Planeswalker — Sorin","+1: Until your next turn, creatures you control get +1/+0 and gain lifelink.\n−2: Create a 2/2 black Vampire creature token with flying.\n−6: You get an emblem with \"At the beginning of each opponent's upkeep, that player sacrifices a creature of their choice.\"","4",[]],
  ["Archangel Elspeth","{2}{W}{W}","Legendary Planeswalker — Elspeth","+1: Create a 1/1 white Soldier creature token with lifelink.\n−2: Put two +1/+1 counters on target creature. It becomes an Angel in addition to its other types and gains flying.\n−6: Return all nonland permanent cards with mana value 3 or less from your graveyard to the battlefield.","4",[]],
  ["Huatli, Warrior Poet","{3}{R}{W}","Legendary Planeswalker — Huatli","+2: You gain life equal to the greatest power among creatures you control.\n0: Create a 3/3 green Dinosaur creature token with trample.\n−X: Huatli deals X damage divided as you choose among any number of target creatures. Creatures dealt damage this way can't block this turn.","3",[]],
  ["Lord Windgrace","{2}{B}{R}{G}","Legendary Planeswalker — Windgrace","+2: Discard a card, then draw a card. If a land card is discarded this way, draw an additional card.\n−3: Return up to two target land cards from your graveyard to the battlefield.\n−11: Destroy up to six target nonland permanents, then create six 2/2 green Cat Warrior creature tokens with forestwalk.\nLord Windgrace can be your commander.","5",[]],
  ["Sorin the Mirthless","{2}{B}{B}","Legendary Planeswalker — Sorin","+1: Look at the top card of your library. You may reveal that card and put it into your hand. If you do, you lose life equal to its mana value.\n−2: Create a 2/3 black Vampire creature token with flying and lifelink.\n−7: Sorin deals 13 damage to any target. You gain 13 life.","4",[]],
  ["Narset of the Ancient Way","{1}{U}{R}{W}","Legendary Planeswalker — Narset","+1: You gain 2 life. Add {U}, {R}, or {W}. Spend this mana only to cast a noncreature spell.\n−2: Draw a card, then you may discard a card. When you discard a nonland card this way, Narset deals damage equal to that card's mana value to target creature or planeswalker.\n−6: You get an emblem with \"Whenever you cast a noncreature spell, this emblem deals 2 damage to any target.\"","4",[]],
  ["Kiora, Master of the Depths","{2}{G}{U}","Legendary Planeswalker — Kiora","+1: Untap up to one target creature and up to one target land.\n−2: Reveal the top four cards of your library. You may put a creature card and/or a land card from among them into your hand. Put the rest into your graveyard.\n−8: You get an emblem with \"Whenever a creature you control enters, you may have it fight target creature.\" Then create three 8/8 blue Octopus creature tokens.","4",["Fight"]]
];
const db = dbWith(WALKERS);
const T = table({ ...Object.fromEntries(WALKERS.map((r) => [r[0], 2])), 'Grizzly Bears': 4, 'Wind Drake': 2, 'Craw Wurm': 2, Ornithopter: 2, Divination: 3, Shock: 4, Forest: 10, Island: 10, Mountain: 6, Plains: 6 }, db);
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

test('Duet batch 10: every loyalty ability is scripted', () => {
  for (const [name] of WALKERS) assert.equal(scriptStatus(db.named(name)), 'full', name);
});

test('Zariel: +1 pumps and hastes your creatures, 0 makes a Devil that pings as it dies, −6 untaps and adds a combat', () => {
  const { g, a, b } = playing();
  const z = walker(g, a.id, 'Zariel, Archduke of Avernus', 12);
  const bears = put(g, a.id, 'Grizzly Bears');
  obj(g, bears).summoningSick = true;
  use(g, a.id, z, 1);
  assert.deepEqual(pt(g, bears), [3, 2]);
  assert.ok(kw(g, bears, 'haste'));
  use(g, a.id, z, 0);
  const [devil] = tokens(g, 'Devil');
  assert.ok(devil);
  const before = life(g, b);
  dealDamage(g, null, devil.uid, 1, { controller: b.id }); settle(g); resolveAll(g);
  answer(g, a.id, (o) => [o.find((x) => x.value === b.id).value]);
  assert.equal(life(g, b), before - 1);
  use(g, a.id, z, -6);
  assert.equal(g.playerById(a.id).emblems.length, 1);
  attackWith(g, a.id, b.id, [bears]);
  assert.ok(obj(g, bears).tapped);
  for (let i = 0; i < 5 && g.turn.step !== 'endCombat' && !choiceOf(g, a.id); i++) { g.act(a.id, { type: 'nextStep' }); resolveAll(g); }
  if (choiceOf(g, a.id)) answer(g, a.id, (o) => [o.find((x) => x.value === bears).value]);
  resolveAll(g);
  assert.ok(!obj(g, bears).tapped, 'the emblem untapped it');
  for (let i = 0; i < 6 && (g.turn.combats || 0) < 2 && g.turn.active === a.id; i++) { g.act(a.id, { type: 'nextStep' }); resolveAll(g); }
  assert.equal(g.turn.combats, 2, 'an additional combat phase');
  assert.equal(g.turn.active, a.id);
  assert.equal(g.turn.step, 'attackers');
  g.act(a.id, { type: 'attack', uid: bears, target: b.id }); g.act(a.id, { type: 'declareAttackers' }); resolveAll(g);
  g.act(b.id, { type: 'declareBlockers' }); resolveAll(g); g.act(a.id, { type: 'combatDamage' }); resolveAll(g);
  for (let i = 0; i < 6 && g.turn.step !== 'main2' && g.turn.active === a.id; i++) { if (choiceOf(g, a.id)) answer(g, a.id, (o) => [o[0].value]); g.act(a.id, { type: 'nextStep' }); resolveAll(g); }
  assert.ok(obj(g, bears).tapped, 'the second combat doesn’t trigger the emblem');
  assert.equal(g.turn.step, 'main2');
});

test('Sorin, Solemn Visitor: +1 lasts until your next turn, −2 makes a flier, −6 makes each opponent sacrifice in their upkeep', () => {
  const { g, a, b } = playing();
  const s = walker(g, a.id, 'Sorin, Solemn Visitor', 12);
  const bears = put(g, a.id, 'Grizzly Bears');
  use(g, a.id, s, 1);
  assert.deepEqual(pt(g, bears), [3, 2]);
  assert.ok(kw(g, bears, 'lifelink'));
  use(g, a.id, s, -2);
  const [vamp] = tokens(g, 'Vampire');
  assert.ok(vamp && kw(g, vamp.uid, 'flying'));
  assert.deepEqual(pt(g, vamp.uid), [2, 2], 'made after the +1: not pumped');
  use(g, a.id, s, -6);
  const bb = put(g, b.id, 'Grizzly Bears'), drake = put(g, b.id, 'Wind Drake');
  for (const u of zone(g, a.id, 'hand')) g.act(a.id, { type: 'move', uid: u, to: 'library' });
  endTurn(g);
  assert.equal(g.turn.active, b.id);
  assert.deepEqual(pt(g, bears), [3, 2], 'still pumped on the opponent’s turn');
  for (let i = 0; i < 5 && !choiceOf(g, b.id) && g.turn.step === 'upkeep'; i++) resolveAll(g);
  if (choiceOf(g, b.id)) answer(g, b.id, (o) => [o.find((x) => x.value === drake).value]);
  assert.equal([bb, drake].filter((u) => onField(g, u)).length, 1, 'one creature sacrificed');
  assert.ok(!onField(g, drake));
});

test('Archangel Elspeth: +1 lifelink Soldier, −2 makes an Angel, −6 returns nonland permanents with mana value 3 or less', () => {
  const { g, a } = playing();
  const e = walker(g, a.id, 'Archangel Elspeth', 12);
  use(g, a.id, e, 1);
  const [soldier] = tokens(g, 'Soldier');
  assert.ok(soldier && kw(g, soldier.uid, 'lifelink'));
  const bears = put(g, a.id, 'Grizzly Bears');
  use(g, a.id, e, -2, { targets: [bears] });
  assert.deepEqual(pt(g, bears), [4, 4]);
  assert.ok(kw(g, bears, 'flying'));
  assert.match(characteristics(g, obj(g, bears)).type, /Creature — Bear Angel/);
  for (const n of ['Grizzly Bears', 'Ornithopter', 'Craw Wurm', 'Forest', 'Shock']) toZone(g, a.id, n, 'graveyard');
  use(g, a.id, e, -6);
  assert.equal(named(g, a.id, 'graveyard', 'Grizzly Bears').length, 0);
  assert.equal(named(g, a.id, 'graveyard', 'Ornithopter').length, 0);
  for (const n of ['Craw Wurm', 'Forest', 'Shock']) assert.equal(named(g, a.id, 'graveyard', n).length, 1, `${n} stays`);
});

test('Huatli, Warrior Poet: +2 gains the greatest power, 0 makes a Dinosaur, −X splits damage and those can’t block', () => {
  const { g, a, b } = playing();
  const h = walker(g, a.id, 'Huatli, Warrior Poet', 12);
  put(g, a.id, 'Grizzly Bears'); put(g, a.id, 'Craw Wurm');
  const before = life(g, a);
  use(g, a.id, h, 2);
  assert.equal(life(g, a), before + 6);
  use(g, a.id, h, 0);
  const [dino] = tokens(g, 'Dinosaur');
  assert.ok(dino && kw(g, dino.uid, 'trample'));
  assert.deepEqual(pt(g, dino.uid), [3, 3]);
  const wurm = put(g, b.id, 'Craw Wurm'), drake = put(g, b.id, 'Wind Drake'), bb = put(g, b.id, 'Grizzly Bears');
  use(g, a.id, h, '−X', { x: 3, targets: [wurm, drake] });
  answer(g, a.id, (o) => [o.find((x) => x.value === '1').value]);
  assert.equal(obj(g, wurm).damage, 1);
  assert.ok(!onField(g, drake), 'the drake took 2');
  assert.ok(kw(g, wurm, 'cantblock') || kw(g, wurm, 'cantBlock'));
  assert.ok(!kw(g, bb, 'cantblock') && !kw(g, bb, 'cantBlock'));
  assert.equal(loyalty(g, h), 11);
});

test('Lord Windgrace: +2 draws two after a land, one after a nonland; −3 returns two lands; −11 destroys and makes six Cat Warriors', () => {
  const { g, a, b } = playing();
  const w = walker(g, a.id, 'Lord Windgrace', 20);
  const forest = T.toHand(g, a.id, 'Forest');
  let n = hand(g, a);
  use(g, a.id, w, 2);
  answer(g, a.id, (o) => [o.find((x) => x.value === forest).value]);
  assert.equal(hand(g, a), n + 1, 'discarded a land: drew two');
  assert.equal(named(g, a.id, 'graveyard', 'Forest').length, 1);
  const shock = T.toHand(g, a.id, 'Shock');
  n = hand(g, a);
  use(g, a.id, w, 2);
  answer(g, a.id, (o) => [o.find((x) => x.value === shock).value]);
  assert.equal(hand(g, a), n, 'discarded a nonland: drew one');
  const f2 = toZone(g, a.id, 'Forest', 'graveyard'), isl = toZone(g, a.id, 'Island', 'graveyard');
  const lands = g.zones.battlefield.length;
  use(g, a.id, w, -3, { targets: [named(g, a.id, 'graveyard', 'Forest')[0], isl] });
  assert.equal(g.zones.battlefield.length, lands + 2);
  assert.equal(named(g, a.id, 'graveyard', 'Island').length, 0);
  assert.ok(f2);
  const wurm = put(g, b.id, 'Craw Wurm'), orni = put(g, b.id, 'Ornithopter'), mtn = put(g, b.id, 'Mountain');
  T.throwsGame(() => { delete obj(g, w).loyaltyTurn; g.act(a.id, { type: 'activate', uid: w, index: ab(g, a.id, w, -11).index, targets: [mtn] }); }); // a land: not a legal target
  use(g, a.id, w, -11, { targets: [wurm, orni] });
  assert.ok(!onField(g, wurm) && !onField(g, orni) && onField(g, mtn));
  const cats = tokens(g, 'Cat Warrior');
  assert.equal(cats.length, 6);
  assert.ok(kw(g, cats[0].uid, 'forestwalk'));
  assert.deepEqual(pt(g, cats[0].uid), [2, 2]);
});

test('Sorin the Mirthless: +1 takes the top card for its mana value in life or leaves it, −2 makes a 2/3, −7 deals 13 and gains 13', () => {
  const { g, a, b } = playing();
  const s = walker(g, a.id, 'Sorin the Mirthless', 12);
  const wurm = toTop(g, a.id, 'Craw Wurm');
  const lifeBefore = life(g, a), n = hand(g, a);
  use(g, a.id, s, 1);
  answer(g, a.id, (o) => [o.find((x) => x.value === 'take').value]);
  assert.equal(hand(g, a), n + 1);
  assert.equal(named(g, a.id, 'hand', 'Craw Wurm').length >= 1, true);
  assert.equal(life(g, a), lifeBefore - 6);
  const shock = toTop(g, a.id, 'Shock');
  use(g, a.id, s, 1);
  answer(g, a.id, (o) => [o.find((x) => x.value === 'leave').value]);
  assert.equal(zone(g, a.id, 'library')[0], shock);
  assert.equal(life(g, a), lifeBefore - 6);
  assert.ok(wurm);
  use(g, a.id, s, -2);
  const [vamp] = tokens(g, 'Vampire');
  assert.deepEqual(pt(g, vamp.uid), [2, 3]);
  assert.ok(kw(g, vamp.uid, 'flying') && kw(g, vamp.uid, 'lifelink'));
  const mine1 = life(g, a);
  use(g, a.id, s, -7, { targets: [b.id] });
  assert.equal(life(g, b), 7);
  assert.equal(life(g, a), mine1 + 13);
});

test('Narset of the Ancient Way: +1 adds mana only for noncreature spells, −2 discards into damage, −6 emblem pings on noncreature spells', () => {
  const { g, a, b } = playing();
  const n = walker(g, a.id, 'Narset of the Ancient Way', 12);
  const before = life(g, a);
  use(g, a.id, n, 1);
  answer(g, a.id, (o) => [o.find((x) => /R/.test(x.label)).value]);
  assert.equal(life(g, a), before + 2);
  const p = g.playerById(a.id);
  assert.equal(p.manaPool.R, 1);
  const bearsCard = obj(g, T.toHand(g, a.id, 'Grizzly Bears')), shockCard = obj(g, T.toHand(g, a.id, 'Shock'));
  assert.equal(poolFor(g, p, bearsCard).R || 0, 0, 'not for a creature spell');
  assert.equal(poolFor(g, p, shockCard).R, 1, 'fine for a noncreature spell');
  cast(g, a.id, 'Shock', { uid: shockCard.uid, targets: [b.id] }); resolveAll(g);
  assert.equal(life(g, b), 18);
  // −2: draw, discard a nonland card: its mana value to the target
  const wurm = put(g, b.id, 'Craw Wurm');
  const big = T.toHand(g, a.id, 'Craw Wurm');
  use(g, a.id, n, -2, { targets: [wurm] });
  answer(g, a.id, (o) => [o.find((x) => x.value === big).value]);
  assert.ok(!onField(g, wurm), '6 damage to the Wurm');
  const bears = put(g, b.id, 'Grizzly Bears');
  const forest = T.toHand(g, a.id, 'Forest');
  use(g, a.id, n, -2, { targets: [bears] });
  answer(g, a.id, (o) => [o.find((x) => x.value === forest).value]);
  assert.ok(onField(g, bears) && !obj(g, bears).damage, 'a land deals nothing');
  use(g, a.id, n, -6);
  lands(g, a.id, 'Island', 'Island', 'Island');
  cast(g, a.id, 'Divination'); resolveAll(g);
  if (choiceOf(g, a.id)) answer(g, a.id, (o) => [o.find((x) => x.value === b.id).value]);
  resolveAll(g);
  assert.equal(life(g, b), 16, 'the emblem dealt 2');
});

test('Kiora, Master of the Depths: +1 untaps a creature and a land, −2 takes a creature and a land, −8 Octopuses and a fight emblem', () => {
  const { g, a, b } = playing();
  const k = walker(g, a.id, 'Kiora, Master of the Depths', 12);
  const bears = put(g, a.id, 'Grizzly Bears'), drake = put(g, a.id, 'Wind Drake'), forest = put(g, a.id, 'Forest');
  for (const u of [bears, drake, forest]) obj(g, u).tapped = true;
  use(g, a.id, k, 1, { targets: [bears, forest] });
  assert.ok(!obj(g, bears).tapped && !obj(g, forest).tapped);
  obj(g, bears).tapped = true;
  use(g, a.id, k, 1, { targets: [bears, drake] });
  assert.equal([bears, drake].filter((u) => !obj(g, u).tapped).length, 1, 'only one creature untaps');
  // −2: two lands are one too many: only the first is taken
  const lib = () => zone(g, a.id, 'library');
  for (const nm of ['Divination', 'Island', 'Forest', 'Grizzly Bears']) toTop(g, a.id, nm);
  let [t0, t1, t2] = lib().slice(0, 4);
  let n = hand(g, a), gy = zone(g, a.id, 'graveyard').length;
  use(g, a.id, k, -2);
  answer(g, a.id, () => [t1, t2]); // Forest and Island
  assert.equal(hand(g, a), n + 1, 'one land');
  assert.equal(zone(g, a.id, 'graveyard').length, gy + 3);
  assert.ok(![t0, t1, t2].some((u) => lib().includes(u)));
  for (const nm of ['Divination', 'Island', 'Forest', 'Grizzly Bears']) toTop(g, a.id, nm);
  [t0, t1] = lib().slice(0, 4);
  n = hand(g, a); gy = zone(g, a.id, 'graveyard').length;
  use(g, a.id, k, -2);
  answer(g, a.id, () => [t0, t1]); // Grizzly Bears and Forest
  assert.equal(hand(g, a), n + 2, 'a creature and a land');
  assert.equal(zone(g, a.id, 'graveyard').length, gy + 2);
  // −8
  use(g, a.id, k, -8);
  declineAll(g, a.id);
  assert.equal(tokens(g, 'Octopus').length, 3);
  assert.deepEqual(pt(g, tokens(g, 'Octopus')[0].uid), [8, 8]);
  const theirBears = put(g, b.id, 'Grizzly Bears');
  const wurm = put(g, a.id, 'Craw Wurm'); resolveAll(g);
  answer(g, a.id, (o) => [o.find((x) => x.value === theirBears).value]);
  assert.ok(!onField(g, theirBears), 'the Wurm fought it');
  assert.equal(obj(g, wurm).damage, 2);
});
