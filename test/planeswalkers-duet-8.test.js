// Planeswalkers, Duet batch 8 (scripts-pw-duet.js): Jace Mirror Mage, The Wanderer, Dovin Grand Arbiter, Kaya Orzhov
// Usurper, Vivien on the Hunt, Teferi Time Raveler, Domri Chaos Bringer.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { characteristics } from '../server/game/layers.js';
import { scriptStatus } from '../server/cards/status.js';

const WALKERS = [
  ["Jace, Mirror Mage","{1}{U}{U}","Legendary Planeswalker — Jace","Kicker {2}\nWhen Jace enters, if Jace was kicked, create a token that's a copy of Jace, except it's not legendary and its starting loyalty is 1.\n+1: Scry 2.\n0: Draw a card and reveal it. Remove a number of loyalty counters equal to that card's mana value from Jace.","4",["Kicker","Scry"]],
  ["The Wanderer","{3}{W}","Legendary Planeswalker","Prevent all noncombat damage that would be dealt to you and other permanents you control.\n−2: Exile target creature with power 4 or greater.","5",[]],
  ["Dovin, Grand Arbiter","{1}{W}{U}","Legendary Planeswalker — Dovin","+1: Until end of turn, whenever a creature you control deals combat damage to a player, put a loyalty counter on Dovin.\n−1: Create a 1/1 colorless Thopter artifact creature token with flying. You gain 1 life.\n−7: Look at the top ten cards of your library. Put three of them into your hand and the rest on the bottom of your library in a random order.","3",[]],
  ["Kaya, Orzhov Usurper","{1}{W}{B}","Legendary Planeswalker — Kaya","+1: Exile up to two target cards from a single graveyard. You gain 2 life if at least one creature card was exiled this way.\n−1: Exile target nonland permanent with mana value 1 or less.\n−5: Kaya deals damage to target player equal to the number of cards that player owns in exile and you gain that much life.","3",[]],
  ["Vivien on the Hunt","{4}{G}{G}","Legendary Planeswalker — Vivien","+2: You may sacrifice a creature. If you do, search your library for a creature card with mana value equal to 1 plus the sacrificed creature's mana value, put it onto the battlefield, then shuffle.\n+1: Mill five cards, then put any number of creature cards milled this way into your hand.\n−1: Create a 4/4 green Rhino Warrior creature token.","4",["Mill"]],
  ["Domri, Chaos Bringer","{2}{R}{G}","Legendary Planeswalker — Domri","+1: Add {R} or {G}. If that mana is spent on a creature spell, it gains riot. (It enters with your choice of a +1/+1 counter or haste.)\n−3: Look at the top four cards of your library. You may reveal up to two creature cards from among them and put them into your hand. Put the rest on the bottom of your library in a random order.\n−8: You get an emblem with \"At the beginning of each end step, create a 4/4 red and green Beast creature token with trample.\"","5",[]],
  ["Teferi, Time Raveler","{1}{W}{U}","Legendary Planeswalker — Teferi","Each opponent can cast spells only any time they could cast a sorcery.\n+1: Until your next turn, you may cast sorcery spells as though they had flash.\n−3: Return up to one target artifact, creature, or enchantment to its owner's hand. Draw a card.","4",[]],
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

test('Duet batch 8: every loyalty ability and static is scripted', () => {
  for (const [name] of WALKERS) assert.equal(scriptStatus(db.named(name)), 'full', name);
});

test('Jace, Mirror Mage: kicked, a loyalty-1 copy that isn’t legendary; +1 scries 2; 0 draws and loses its mana value', () => {
  const { g, a } = playing();
  lands(g, a.id, 'Island', 'Island', 'Island', 'Island', 'Island');
  cast(g, a.id, 'Jace, Mirror Mage', { kicked: true }); resolveAll(g);
  const jaces = g.zones.battlefield.map((u) => obj(g, u)).filter((o) => o.card === T.ref('Jace, Mirror Mage'));
  assert.equal(jaces.length, 2, 'Jace and its copy');
  const copy = jaces.find((o) => o.token);
  assert.equal(copy.counters.loyalty, 1);
  assert.ok(!/Legendary/.test(characteristics(g, copy).type), 'the copy is not legendary');
  assert.equal(jaces.find((o) => !o.token).counters.loyalty, 4);
  // not kicked: no copy
  const { g: g2, a: a2 } = playing();
  lands(g2, a2.id, 'Island', 'Island', 'Island');
  cast(g2, a2.id, 'Jace, Mirror Mage'); resolveAll(g2);
  assert.equal(g2.zones.battlefield.filter((u) => obj(g2, u).card === T.ref('Jace, Mirror Mage')).length, 1);
  // +1: scry 2 (a choice about the top two)
  const u = T.onField(g2, 'Jace, Mirror Mage')[0];
  use(g2, a2.id, u, 1);
  assert.equal(g2.stateFor(a2.id).peek?.reason, 'scry', 'scry looks at the top');
  g2.act(a2.id, { type: 'peekDone', bottom: [zone(g2, a2.id, 'library')[0]] }); resolveAll(g2);
  assert.equal(loyalty(g2, u), 5);
  // 0: Divination (mana value 3) drawn: 5 → 2
  toTop(g2, a2.id, 'Divination');
  const h = hand(g2, a2);
  use(g2, a2.id, u, 0);
  assert.equal(hand(g2, a2), h + 1);
  assert.equal(loyalty(g2, u), 2);
  // a land (mana value 0) takes nothing off
  toTop(g2, a2.id, 'Island');
  use(g2, a2.id, u, 0);
  assert.equal(loyalty(g2, u), 2);
});

test('The Wanderer: noncombat damage to you and your other permanents is prevented, not to her; −2 exiles power 4 or more', () => {
  const { g, a, b } = playing();
  const u = walker(g, a.id, 'The Wanderer', 5);
  const bear = put(g, a.id, 'Grizzly Bears');
  const life = T.life(g, a);
  lands(g, b.id, 'Mountain', 'Mountain', 'Mountain');
  cast(g, b.id, 'Shock', { targets: [a.id] }); resolveAll(g);
  assert.equal(T.life(g, a), life, 'no damage to you');
  cast(g, b.id, 'Shock', { targets: [bear] }); resolveAll(g);
  assert.ok(onField(g, bear) && !obj(g, bear).damage, 'no damage to your creature');
  cast(g, b.id, 'Shock', { targets: [u] }); resolveAll(g);
  assert.equal(loyalty(g, u), 3, 'The Wanderer herself is not protected');
  // −2: the Wurm (6/4) goes, a 2/2 can't be chosen
  const wurm = put(g, b.id, 'Craw Wurm'), small = put(g, b.id, 'Grizzly Bears');
  T.throwsGame(() => { delete obj(g, u).loyaltyTurn; g.act(a.id, { type: 'activate', uid: u, index: ab(g, a.id, u, -2).index, targets: [small] }); });
  use(g, a.id, u, -2, { targets: [wurm] });
  assert.ok(!onField(g, wurm));
  assert.equal(T.onField(g, 'Craw Wurm').length, 0);
});

test('The Wanderer: combat damage still gets through', () => {
  const { g, a, b } = playing();
  walker(g, b.id, 'The Wanderer', 5);
  const bear = put(g, a.id, 'Grizzly Bears');
  const life = T.life(g, b);
  attackWith(g, a.id, b.id, [bear]);
  assert.equal(T.life(g, b), life - 2);
});

test('Dovin, Grand Arbiter: +1 gains loyalty for each creature that hits a player this turn; −1 Thopter and 1 life; −7 three of ten', () => {
  const { g, a, b } = playing();
  const u = walker(g, a.id, 'Dovin, Grand Arbiter', 3);
  const x = put(g, a.id, 'Grizzly Bears'), y = put(g, a.id, 'Grizzly Bears');
  use(g, a.id, u, 1);
  assert.equal(loyalty(g, u), 4);
  attackWith(g, a.id, b.id, [x, y]);
  resolveAll(g);
  assert.equal(loyalty(g, u), 6, 'one counter for each creature that dealt combat damage');
  g.act(a.id, { type: 'nextStep', to: 'main2' }); resolveAll(g);
  // −1
  const life = T.life(g, a);
  use(g, a.id, u, -1);
  const thopter = tokens(g, 'Thopter');
  assert.equal(thopter.length, 1);
  assert.ok(characteristics(g, thopter[0]).keywords.has('flying'));
  assert.equal(T.life(g, a), life + 1);
  // the +1 lasted only that turn: next turn's hits add nothing
  endTurn(g); endTurn(g);
  assert.equal(g.turn.active, a.id);
  const before = loyalty(g, u);
  attackWith(g, a.id, b.id, [x]);
  assert.equal(loyalty(g, u), before);
  // −7: three of the top ten
  const { g: g2, a: a2 } = playing();
  const d = walker(g2, a2.id, 'Dovin, Grand Arbiter', 7);
  const h = hand(g2, a2), lib = zone(g2, a2.id, 'library').length;
  use(g2, a2.id, d, -7);
  const c = choiceOf(g2, a2.id);
  assert.equal(c.min, 3); assert.equal(c.max, 3);
  T.throwsGame(() => g2.act(a2.id, { type: 'choose', id: c.id, values: [c.options[0].value] }));
  answer(g2, a2.id, (o) => o.slice(0, 3).map((x) => x.value));
  assert.equal(hand(g2, a2), h + 3);
  assert.equal(zone(g2, a2.id, 'library').length, lib - 3);
});

test('Kaya, Orzhov Usurper: +1 exiles up to two cards from one graveyard (2 life with a creature); −1 small permanents; −5 drains', () => {
  const { g, a, b } = playing();
  const u = walker(g, a.id, 'Kaya, Orzhov Usurper', 3);
  const bear = toZone(g, b.id, 'Grizzly Bears', 'graveyard'), shock = toZone(g, b.id, 'Shock', 'graveyard');
  const mine = toZone(g, a.id, 'Shock', 'graveyard');
  T.throwsGame(() => { delete obj(g, u).loyaltyTurn; g.act(a.id, { type: 'activate', uid: u, index: ab(g, a.id, u, 1).index, targets: [bear, mine] }); }, /one graveyard/);
  const life = T.life(g, a);
  use(g, a.id, u, 1, { targets: [bear, shock] });
  assert.equal(zone(g, b.id, 'graveyard').length, 0);
  assert.equal(T.life(g, a), life + 2, 'a creature card was exiled');
  use(g, a.id, u, 1, { targets: [mine] });
  assert.equal(T.life(g, a), life + 2, 'no creature this time');
  // −1: Ornithopter (mana value 0) yes, Grizzly Bears (2) no
  const orni = put(g, b.id, 'Ornithopter'), bear2 = put(g, b.id, 'Grizzly Bears');
  T.throwsGame(() => { delete obj(g, u).loyaltyTurn; g.act(a.id, { type: 'activate', uid: u, index: ab(g, a.id, u, -1).index, targets: [bear2] }); });
  use(g, a.id, u, -1, { targets: [orni] });
  assert.equal(T.onField(g, 'Ornithopter').length, 0);
  // −5: b owns Grizzly Bears, Shock and Ornithopter in exile: 3
  obj(g, u).counters.loyalty = 5;
  const la = T.life(g, a), lb = T.life(g, b);
  use(g, a.id, u, -5, { targets: [b.id] });
  assert.equal(T.life(g, b), lb - 3);
  assert.equal(T.life(g, a), la + 3);
});

test('Vivien on the Hunt: +2 trades a creature for one with mana value 1 higher; +1 mills five and keeps the creatures; −1 Rhino', () => {
  const { g, a } = playing();
  const u = walker(g, a.id, 'Vivien on the Hunt', 4);
  put(g, a.id, 'Grizzly Bears');
  for (const d of named(g, a.id, 'hand', 'Wind Drake')) g.act(a.id, { type: 'move', uid: d, to: 'library' });
  use(g, a.id, u, 2);
  answer(g, a.id, (o) => [o.find((x) => /Grizzly/.test(x.label)).value]);
  const c = choiceOf(g, a.id);
  assert.ok(c && c.options.length >= 1, 'a search');
  assert.ok(c.options.every((x) => /Wind Drake/.test(x.label)), 'only mana value 3');
  answer(g, a.id, (o) => [o[0].value]);
  assert.equal(T.onField(g, 'Grizzly Bears').length, 0);
  assert.equal(T.onField(g, 'Wind Drake').length, 1);
  assert.equal(loyalty(g, u), 6);
  // +2 declining the sacrifice: no search
  use(g, a.id, u, 2);
  answer(g, a.id, () => []);
  assert.ok(!choiceOf(g, a.id), 'no search without a sacrifice');
  assert.equal(T.onField(g, 'Wind Drake').length, 1);
  // +1: two creatures among the five milled
  for (const n of ['Island', 'Grizzly Bears', 'Shock', 'Craw Wurm', 'Forest'].reverse()) toTop(g, a.id, n);
  const h = hand(g, a), y = zone(g, a.id, 'graveyard').length;
  use(g, a.id, u, 1);
  const pick = choiceOf(g, a.id);
  assert.equal(pick.options.length, 2);
  answer(g, a.id, (o) => o.map((x) => x.value));
  assert.equal(hand(g, a), h + 2);
  assert.equal(zone(g, a.id, 'graveyard').length, y + 3);
  // −1
  use(g, a.id, u, -1);
  const rhino = tokens(g, 'Rhino Warrior');
  assert.equal(rhino.length, 1);
  const c2 = characteristics(g, rhino[0]);
  assert.deepEqual([c2.power, c2.toughness], [4, 4]);
});

test('Teferi, Time Raveler: opponents cast only at sorcery speed; +1 sorceries with flash; −3 bounces and draws', () => {
  const { g, a, b } = playing();
  const u = walker(g, a.id, 'Teferi, Time Raveler', 4);
  lands(g, b.id, 'Mountain', 'Mountain');
  const bear = put(g, a.id, 'Grizzly Bears');
  T.throwsGame(() => cast(g, b.id, 'Shock', { targets: [bear] }), /turn|main|stack/);
  // Teferi's controller is not held back: an instant on the opponent's turn
  endTurn(g);
  assert.equal(g.turn.active, b.id);
  lands(g, a.id, 'Mountain');
  const bBear = put(g, b.id, 'Grizzly Bears');
  cast(g, a.id, 'Shock', { targets: [bBear] }); resolveAll(g);
  assert.ok(!onField(g, bBear));
  endTurn(g);
  // +1: a sorcery outside the main phase (which it can't be without)
  lands(g, a.id, 'Island', 'Island', 'Island', 'Island', 'Island', 'Island');
  g.act(a.id, { type: 'nextStep', to: 'attackers' }); resolveAll(g);
  T.throwsGame(() => cast(g, a.id, 'Divination'), /main/);
  endTurn(g); endTurn(g);
  use(g, a.id, u, 1);
  g.act(a.id, { type: 'nextStep', to: 'attackers' }); resolveAll(g);
  const div = T.toHand(g, a.id, 'Divination');
  const h = hand(g, a);
  cast(g, a.id, 'Divination', { uid: div }); resolveAll(g);
  assert.equal(hand(g, a), h - 1 + 2, 'Divination resolved');
  // −3: bounce and draw
  g.act(a.id, { type: 'nextStep', to: 'main2' }); resolveAll(g);
  const theirs = put(g, b.id, 'Grizzly Bears');
  const h2 = hand(g, a), hb = hand(g, b);
  use(g, a.id, u, -3, { targets: [theirs] });
  assert.ok(!onField(g, theirs));
  assert.equal(hand(g, b), hb + 1);
  assert.equal(hand(g, a), h2 + 1);
});

test('Domri, Chaos Bringer: +1 mana gives a creature spell riot (not other spells); −3 up to two creatures; −8 a Beast each end step', () => {
  const { g, a, b } = playing();
  const u = walker(g, a.id, 'Domri, Chaos Bringer', 5);
  use(g, a.id, u, 1);
  answer(g, a.id, (o) => [o.find((x) => /\{G\}/.test(x.label)).value]);
  assert.equal(g.playerById(a.id).manaPool.G, 1);
  lands(g, a.id, 'Forest');
  cast(g, a.id, 'Grizzly Bears'); resolveAll(g);
  const c = choiceOf(g, a.id);
  assert.ok(c && c.options.some((x) => /counter/.test(x.label)), 'riot asks');
  answer(g, a.id, (o) => [o.find((x) => /counter/.test(x.label)).value]);
  const bear = T.onField(g, 'Grizzly Bears').at(-1);
  assert.equal(obj(g, bear).counters['+1/+1'], 1);
  // the {R} spent on Shock: the rider is used up, the next creature gets no riot
  use(g, a.id, u, 1);
  answer(g, a.id, (o) => [o.find((x) => /\{R\}/.test(x.label)).value]);
  cast(g, a.id, 'Shock', { targets: [b.id] }); resolveAll(g);
  assert.ok(!g.playerById(a.id).manaRiot?.length);
  lands(g, a.id, 'Forest', 'Forest');
  cast(g, a.id, 'Grizzly Bears'); resolveAll(g);
  assert.ok(!choiceOf(g, a.id), 'no riot');
  // −3: two creatures among the top four
  for (const n of ['Island', 'Grizzly Bears', 'Craw Wurm', 'Wind Drake'].reverse()) toTop(g, a.id, n);
  const h = hand(g, a);
  use(g, a.id, u, -3);
  const pick = choiceOf(g, a.id);
  assert.equal(pick.max, 2);
  assert.equal(pick.options.length, 3);
  answer(g, a.id, (o) => o.slice(0, 2).map((x) => x.value));
  assert.equal(hand(g, a), h + 2);
  // −8: a Beast at each end step, any player's
  const { g: g2, a: a2 } = playing();
  const d = walker(g2, a2.id, 'Domri, Chaos Bringer', 8);
  use(g2, a2.id, d, -8);
  endTurn(g2);
  assert.equal(tokens(g2, 'Beast').length, 1);
  const beast = characteristics(g2, tokens(g2, 'Beast')[0]);
  assert.deepEqual([beast.power, beast.toughness], [4, 4]);
  assert.ok(beast.keywords.has('trample'));
  endTurn(g2);
  assert.equal(tokens(g2, 'Beast').length, 2, "the opponent's end step too");
});
