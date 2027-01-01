// Planeswalkers, Duet batch 17 (HANDOFF-planeswalkers.md): Ashiok Wicked Manipulator, Kaito Dancing Shadow, Nissa of
// Shadowed Boughs, Nissa Revane, Nissa Ascended Animist, Ob Nixilis the Adversary, Oko the Ringleader, Quintorius Kand.
// The walkers (and Nissa's Chosen) are written out here; the other cards come from the card fixture.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { oracleFixture, scryCard } from './helpers.js';
import { buildIndex } from '../server/scryfall/index.js';
import { CardDB } from '../server/scryfall/cards.js';
import { characteristics } from '../server/game/layers.js';
import { manaValueOf } from '../server/game/targets-filter.js';
import { scriptStatus } from '../server/cards/status.js';
import { syncStack } from '../server/game/stack.js';

const CARDS = [
  ["Ashiok, Wicked Manipulator","{3}{B}{B}","Legendary Planeswalker — Ashiok","If you would pay life while your library has at least that many cards in it, exile that many cards from the top of your library instead.\n+1: Look at the top two cards of your library. Exile one of them and put the other into your hand.\n−2: Create two 1/1 black Nightmare creature tokens with \"At the beginning of combat on your turn, if a card was put into exile this turn, put a +1/+1 counter on this token.\"\n−7: Target player exiles the top X cards of their library, where X is the total mana value of cards you own in exile.","5"],
  ["Kaito, Dancing Shadow","{2}{U}{B}","Legendary Planeswalker — Kaito","Whenever one or more creatures you control deal combat damage to a player, you may return one of them to its owner's hand. If you do, you may activate loyalty abilities of Kaito twice this turn rather than only once.\n+1: Up to one target creature can't attack or block until your next turn.\n0: Draw a card.\n−2: Create a 2/2 colorless Drone artifact creature token with deathtouch and \"When this token leaves the battlefield, each opponent loses 2 life and you gain 2 life.\"","3"],
  ["Nissa of Shadowed Boughs","{2}{B}{G}","Legendary Planeswalker — Nissa","Landfall — Whenever a land you control enters, put a loyalty counter on Nissa.\n+1: Untap target land you control. You may have it become a 3/3 Elemental creature with haste and menace until end of turn. It's still a land.\n−5: You may put a creature card with mana value less than or equal to the number of lands you control onto the battlefield from your hand or graveyard with two +1/+1 counters on it.","4"],
  ["Nissa Revane","{2}{G}{G}","Legendary Planeswalker — Nissa","+1: Search your library for a card named Nissa's Chosen, put it onto the battlefield, then shuffle.\n+1: You gain 2 life for each Elf you control.\n−7: Search your library for any number of Elf creature cards, put them onto the battlefield, then shuffle.","2"],
  ["Nissa, Ascended Animist","{3}{G}{G}{G/P}{G/P}","Legendary Planeswalker — Nissa","Compleated ({G/P} can be paid with {G} or 2 life. For each {G/P} paid with life, this planeswalker enters with two fewer loyalty counters.)\n+1: Create an X/X green Phyrexian Horror creature token, where X is Nissa's loyalty.\n−1: Destroy target artifact or enchantment.\n−7: Until end of turn, creatures you control get +1/+1 for each Forest you control and gain trample.","7"],
  ["Ob Nixilis, the Adversary","{1}{B}{R}","Legendary Planeswalker — Nixilis","Casualty X. The copy isn't legendary and has starting loyalty X. (As you cast this spell, you may sacrifice a creature with power X. When you do, copy this spell. The copy becomes a token.)\n+1: Each opponent loses 2 life unless they discard a card. If you control a Demon or Devil, you gain 2 life.\n−2: Create a 1/1 red Devil creature token with \"When this token dies, it deals 1 damage to any target.\"\n−7: Target player draws seven cards and loses 7 life.","3"],
  ["Oko, the Ringleader","{2}{G}{U}","Legendary Planeswalker — Oko","At the beginning of combat on your turn, Oko becomes a copy of up to one target creature you control until end of turn, except he has hexproof.\n+1: Draw two cards. If you've committed a crime this turn, discard a card. Otherwise, discard two cards.\n−1: Create a 3/3 green Elk creature token.\n−5: For each other nonland permanent you control, create a token that's a copy of that permanent.","3"],
  ["Quintorius Kand","{3}{R}{W}","Legendary Planeswalker — Quintorius","Whenever you cast a spell from exile, Quintorius Kand deals 2 damage to each opponent and you gain 2 life.\n+1: Create a 3/2 red and white Spirit creature token.\n−3: Discover 4.\n−6: Exile any number of target cards from your graveyard. Add {R} for each card exiled this way. You may play those cards this turn.","4"],
  ["Nissa's Chosen","{G}{G}","Creature — Elf Warrior","If this creature would die, put it on the bottom of its owner's library instead.","2/3"],
];
const WALKERS = CARDS.slice(0, 8);
const db = new CardDB(buildIndex([...oracleFixture(), ...CARDS.map(scryCard)]));
const T = table({ ...Object.fromEntries(WALKERS.map((r) => [r[0], 1])), "Nissa's Chosen": 2, 'Llanowar Elves': 3, 'Grizzly Bears': 4, 'Hill Giant': 3, Ornithopter: 2, Pacifism: 1, Shock: 3, 'Lightning Bolt': 2, Forest: 8, Island: 4, Mountain: 5, Plains: 3, Swamp: 5 }, db);
const { playing, obj, put, resolveAll, zone, choiceOf, cast, lands, tokens } = T;
const walker = (g, me, name, loyalty) => { const u = put(g, me, name); obj(g, u).counters.loyalty = loyalty; return u; };
const ab = (g, me, u, loyalty, i = 0) => (g.stateFor(me).mana.abilities[u] || []).filter((x) => x.loyalty === loyalty)[i];
// (loyaltyTurn reset: each test uses a walker more than once in one turn, as if on later turns)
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
const onBattlefield = (g, name) => g.zones.battlefield.filter((u) => obj(g, u).card === T.ref(name));
const toZone = (g, pid, name, z) => { const u = T.toHand(g, pid, name); g.act(pid, { type: 'move', uid: u, to: z }); return (z === 'exile' ? g.zones.exile : zone(g, pid, z)).findLast((v) => obj(g, v).card === T.ref(name)); };
const toTop = (g, pid, name) => { const lib = zone(g, pid, 'library'); const u = lib.find((v) => obj(g, v).card === T.ref(name)) ?? (() => { g.act(pid, { type: 'move', uid: T.toHand(g, pid, name), to: 'library' }); return lib.find((v) => obj(g, v).card === T.ref(name)); })(); lib.splice(lib.indexOf(u), 1); lib.unshift(u); return u; };
const pickNamed = (re) => (o) => [(o.find((x) => re.test(x.label || '')) || o[0]).value];
const answerAll = (g, pid) => { for (let i = 0; i < 10 && choiceOf(g, pid); i++) answer(g, pid, (o) => o.map((x) => x.value)); };

test('Duet batch 17: every loyalty ability is scripted', () => {
  for (const [name] of WALKERS) assert.equal(scriptStatus(db.named(name)), 'full', name);
});

test('Ashiok, Wicked Manipulator: life paid becomes cards exiled; +1 keeps one of two; −2 Nightmares grow; −7 exiles by mana value', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const k = walker(g, a.id, 'Ashiok, Wicked Manipulator', 5);
  // compleated Nissa paid with 4 life: four cards exiled instead
  lands(g, a.id, 'Forest', 'Forest', 'Forest', 'Forest', 'Forest');
  const nu = T.toHand(g, a.id, 'Nissa, Ascended Animist');
  const lib = zone(g, a.id, 'library').length, ex = g.zones.exile.length, l0 = life(g, a);
  cast(g, a.id, 'Nissa, Ascended Animist', { uid: nu }); resolveAll(g);
  assert.equal(life(g, a), l0, 'no life paid');
  assert.equal(g.zones.exile.length, ex + 4, 'four cards exiled');
  assert.equal(zone(g, a.id, 'library').length, lib - 4);
  const n = onBattlefield(g, 'Nissa, Ascended Animist')[0];
  assert.equal(loyalty(g, n), 3, 'two fewer loyalty for each {G/P} paid with life');
  // +1: the top two; exile Hill Giant, keep Shock
  const giant = toTop(g, a.id, 'Hill Giant'), shock = toTop(g, a.id, 'Shock');
  const gx = g.zones.exile.length, sh = named(g, a.id, 'hand', 'Shock').length;
  use(g, a.id, k, 1);
  answer(g, a.id, (o) => [giant]);
  assert.equal(g.zones.exile.length, gx + 1);
  assert.equal(obj(g, g.zones.exile.at(-1)).card, T.ref('Hill Giant'), 'Hill Giant exiled');
  assert.equal(named(g, a.id, 'hand', 'Shock').length, sh + 1, 'Shock kept');
  assert.ok(shock);
  // −2: two Nightmares; a card was exiled this turn, so each gets a counter at the beginning of combat
  use(g, a.id, k, -2);
  const nm = tokens(g, 'Nightmare');
  assert.equal(nm.length, 2);
  assert.deepEqual(pt(g, nm[0].uid), [1, 1]);
  toStep(g, a.id, 'beginCombat');
  assert.deepEqual(nm.map((t) => pt(g, t.uid)), [[2, 2], [2, 2]]);
  // −7: b exiles the top X, X the total mana value of a's cards in exile
  toStep(g, a.id, 'main2');
  obj(g, k).counters.loyalty = 7;
  const x = g.zones.exile.map((u) => obj(g, u)).filter((o) => o.owner === a.id).reduce((s, o) => s + manaValueOf(g, o), 0);
  assert.ok(x >= 4);
  const blib = zone(g, b.id, 'library').length;
  use(g, a.id, k, -7, { targets: [b.id] });
  assert.equal(zone(g, b.id, 'library').length, blib - x);
});

test('Ashiok, Wicked Manipulator: no counter for the Nightmares when nothing was exiled this turn', () => {
  const { g, a } = playing();
  toMain(g, a.id);
  const k = walker(g, a.id, 'Ashiok, Wicked Manipulator', 5);
  use(g, a.id, k, -2);
  toStep(g, a.id, 'beginCombat');
  assert.deepEqual(tokens(g, 'Nightmare').map((t) => pt(g, t.uid)), [[1, 1], [1, 1]]);
});

test('Kaito, Dancing Shadow: a hit returns the creature and allows two loyalty abilities; +1 locks a creature; −2 a Drone that drains', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const k = walker(g, a.id, 'Kaito, Dancing Shadow', 3);
  const bear = put(g, a.id, 'Grizzly Bears');
  toStep(g, a.id, 'attackers');
  g.act(a.id, { type: 'attack', uid: bear, target: b.id });
  g.act(a.id, { type: 'declareAttackers' }); resolveAll(g);
  g.act(b.id, { type: 'declareBlockers' }); resolveAll(g);
  g.act(a.id, { type: 'combatDamage' }); resolveAll(g);
  answer(g, a.id, (o) => [bear]);
  assert.ok(named(g, a.id, 'hand', 'Grizzly Bears').length >= 1 && !onField(g, bear), 'the Bears went back to hand');
  toStep(g, a.id, 'main2');
  // twice this turn: 0 then +1, and no third
  const giant = put(g, b.id, 'Hill Giant');
  const h = hand(g, a);
  g.act(a.id, { type: 'activate', uid: k, index: ab(g, a.id, k, 0).index }); resolveAll(g);
  assert.equal(hand(g, a), h + 1);
  g.act(a.id, { type: 'activate', uid: k, index: ab(g, a.id, k, 1).index, targets: [giant] }); resolveAll(g);
  assert.equal(loyalty(g, k), 4);
  assert.ok(obj(g, giant).untilTurn?.some((e) => e.cantAttack), "can't attack");
  assert.ok(kw(g, giant, 'cantBlock'), "can't block");
  assert.throws(() => g.act(a.id, { type: 'activate', uid: k, index: ab(g, a.id, k, -2).index }), /only 2 loyalty abilities/);
  // −2: a 2/2 deathtouch Drone; when it leaves, b loses 2 and a gains 2
  use(g, a.id, k, -2);
  const d = tokens(g, 'Drone');
  assert.equal(d.length, 1);
  assert.ok(kw(g, d[0].uid, 'deathtouch'));
  assert.match(characteristics(g, d[0]).type, /Artifact Creature/);
  const la = life(g, a), lb = life(g, b);
  g.act(a.id, { type: 'move', uid: d[0].uid, to: 'graveyard' }); resolveAll(g);
  assert.equal(life(g, a), la + 2);
  assert.equal(life(g, b), lb - 2);
});

test('Kaito, Dancing Shadow: without a returned creature, one loyalty ability a turn', () => {
  const { g, a } = playing();
  toMain(g, a.id);
  const k = walker(g, a.id, 'Kaito, Dancing Shadow', 3);
  g.act(a.id, { type: 'activate', uid: k, index: ab(g, a.id, k, 0).index }); resolveAll(g);
  assert.throws(() => g.act(a.id, { type: 'activate', uid: k, index: ab(g, a.id, k, 1).index }), /only one loyalty ability/);
});

test('Nissa of Shadowed Boughs: landfall loyalty; +1 untaps a land that may become a 3/3; −5 puts a creature in with two counters', () => {
  const { g, a } = playing();
  toMain(g, a.id);
  const n = walker(g, a.id, 'Nissa of Shadowed Boughs', 4);
  const [f1] = lands(g, a.id, 'Forest'); settle(g);
  assert.equal(loyalty(g, n), 5, 'landfall');
  lands(g, a.id, 'Forest'); settle(g);
  lands(g, a.id, 'Swamp'); settle(g);
  assert.equal(loyalty(g, n), 7);
  obj(g, f1).tapped = true;
  use(g, a.id, n, 1, { targets: [f1] });
  answer(g, a.id, (o) => ['yes']);
  assert.equal(obj(g, f1).tapped, false);
  const c = characteristics(g, obj(g, f1));
  assert.ok(c.creature && /\bLand\b/.test(c.type) && /Elemental/.test(c.type));
  assert.deepEqual(pt(g, f1), [3, 3]);
  assert.ok(kw(g, f1, 'haste') && kw(g, f1, 'menace'));
  // −5: three lands, so a Hill Giant (mana value 4) can't; a Grizzly Bears from the graveyard can
  const giantG = toZone(g, a.id, 'Hill Giant', 'graveyard');
  const bearG = toZone(g, a.id, 'Grizzly Bears', 'graveyard');
  use(g, a.id, n, -5);
  const c2 = choiceOf(g, a.id);
  assert.ok(!c2.options.some((o) => o.value === giantG), 'mana value too high');
  answer(g, a.id, () => [bearG]);
  const bear = onBattlefield(g, 'Grizzly Bears').at(-1);
  assert.deepEqual(pt(g, bear), [4, 4]);
});

test('Nissa Revane: +1 fetches Nissa’s Chosen; +1 life for each Elf; −7 every Elf', () => {
  const { g, a } = playing();
  toMain(g, a.id);
  const n = walker(g, a.id, 'Nissa Revane', 2);
  toTop(g, a.id, "Nissa's Chosen"); // (the seeded opening hand may hold both)
  use(g, a.id, n, 1, {}, 0);
  answer(g, a.id, (o) => [o[0].value]);
  assert.equal(onBattlefield(g, "Nissa's Chosen").length, 1);
  put(g, a.id, 'Llanowar Elves');
  const l = life(g, a);
  use(g, a.id, n, 1, {}, 1);
  assert.equal(life(g, a), l + 4, 'two Elves');
  obj(g, n).counters.loyalty = 7;
  const elves = named(g, a.id, 'library', 'Llanowar Elves').length, chosen = named(g, a.id, 'library', "Nissa's Chosen").length;
  use(g, a.id, n, -7);
  answer(g, a.id, (o) => o.map((x) => x.value));
  assert.equal(onBattlefield(g, 'Llanowar Elves').length, 1 + elves);
  assert.equal(onBattlefield(g, "Nissa's Chosen").length, 1 + chosen);
  assert.equal(named(g, a.id, 'library', 'Llanowar Elves').length, 0);
});

test('Nissa, Ascended Animist: +1 an X/X Horror; −1 destroys an artifact; −7 pumps by Forests with trample', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  lands(g, a.id, 'Forest', 'Forest', 'Forest', 'Forest', 'Forest', 'Forest', 'Forest');
  cast(g, a.id, 'Nissa, Ascended Animist'); resolveAll(g);
  const n = onBattlefield(g, 'Nissa, Ascended Animist')[0];
  assert.equal(loyalty(g, n), 7, 'paid in full');
  use(g, a.id, n, 1);
  const h = tokens(g, 'Phyrexian Horror');
  assert.deepEqual(pt(g, h[0].uid), [8, 8]);
  const orn = put(g, b.id, 'Ornithopter');
  use(g, a.id, n, -1, { targets: [orn] });
  assert.ok(!onField(g, orn));
  const bear = put(g, a.id, 'Grizzly Bears');
  use(g, a.id, n, -7);
  assert.deepEqual(pt(g, bear), [9, 9], 'seven Forests');
  assert.ok(kw(g, bear, 'trample'));
});

test('Ob Nixilis, the Adversary: casualty copies it with loyalty X; +1 drains with a Devil; −7 seven cards and 7 life', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  lands(g, a.id, 'Swamp', 'Mountain', 'Forest');
  const giant = put(g, a.id, 'Hill Giant');
  cast(g, a.id, 'Ob Nixilis, the Adversary'); resolveAll(g);
  answer(g, a.id, () => [giant]);
  assert.ok(!onField(g, giant), 'sacrificed');
  const obs = onBattlefield(g, 'Ob Nixilis, the Adversary');
  assert.equal(obs.length, 2, 'the copy is not legendary');
  const copy = obs.find((u) => obj(g, u).token), orig = obs.find((u) => !obj(g, u).token);
  assert.equal(loyalty(g, copy), 3, 'starting loyalty X = 3');
  assert.equal(loyalty(g, orig), 3);
  assert.doesNotMatch(characteristics(g, obj(g, copy)).type, /Legendary/);
  // −2 on the copy: a Devil
  use(g, a.id, copy, -2);
  assert.equal(tokens(g, 'Devil').length, 1);
  // +1: b declines to discard and loses 2; a controls a Devil and gains 2
  const la = life(g, a), lb = life(g, b);
  use(g, a.id, orig, 1);
  if (choiceOf(g, b.id)) answer(g, b.id, () => []);
  assert.equal(life(g, b), lb - 2);
  assert.equal(life(g, a), la + 2);
  // −7
  obj(g, orig).counters.loyalty = 7;
  const hb = hand(g, b), lb2 = life(g, b);
  use(g, a.id, orig, -7, { targets: [b.id] });
  assert.equal(hand(g, b), hb + 7);
  assert.equal(life(g, b), lb2 - 7);
});

test('Ob Nixilis, the Adversary: no casualty, one Ob Nixilis', () => {
  const { g, a } = playing();
  toMain(g, a.id);
  lands(g, a.id, 'Swamp', 'Mountain', 'Forest');
  put(g, a.id, 'Grizzly Bears');
  cast(g, a.id, 'Ob Nixilis, the Adversary'); resolveAll(g);
  answer(g, a.id, () => ['none']);
  assert.equal(onBattlefield(g, 'Ob Nixilis, the Adversary').length, 1);
  assert.equal(onBattlefield(g, 'Grizzly Bears').length, 1);
});

test('Oko, the Ringleader: a copy of a creature at combat; +1 discards fewer after a crime; −1 Elk; −5 copies the rest', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const o = walker(g, a.id, 'Oko, the Ringleader', 3);
  // +1 with no crime: draw two, discard two
  let h = hand(g, a);
  use(g, a.id, o, 1);
  // (discard what the −5 doesn't need, so a Bears and an Ornithopter are still in the library or hand)
  const spare = (opts) => [...opts.filter((x) => !/Grizzly Bears|Ornithopter/.test(x.label || '')), ...opts.filter((x) => /Grizzly Bears|Ornithopter/.test(x.label || ''))];
  answer(g, a.id, (opts) => spare(opts).slice(0, 2).map((x) => x.value));
  assert.equal(hand(g, a), h);
  // a crime (Shock at b), then +1: draw two, discard one
  lands(g, a.id, 'Mountain');
  cast(g, a.id, 'Shock', { targets: [b.id] }); resolveAll(g);
  h = hand(g, a);
  use(g, a.id, o, 1);
  answer(g, a.id, (opts) => [spare(opts)[0].value]);
  assert.equal(hand(g, a), h + 1);
  // −1: a 3/3 Elk
  use(g, a.id, o, -1);
  const elk = tokens(g, 'Elk');
  assert.deepEqual(pt(g, elk[0].uid), [3, 3]);
  // −5: copies of the Bears, the Ornithopter and the Elk (not the land)
  put(g, a.id, 'Grizzly Bears'); put(g, a.id, 'Ornithopter');
  obj(g, o).counters.loyalty = 6;
  const before = g.zones.battlefield.filter((u) => obj(g, u).token).length;
  use(g, a.id, o, -5);
  assert.equal(g.zones.battlefield.filter((u) => obj(g, u).token).length, before + 3);
  assert.equal(onBattlefield(g, 'Grizzly Bears').length, 2);
  // beginning of combat: Oko becomes a copy of the Bears with hexproof
  const bear = onBattlefield(g, 'Grizzly Bears')[0];
  toStep(g, a.id, 'beginCombat');
  answer(g, a.id, () => [bear]);
  const c = characteristics(g, obj(g, o));
  assert.equal(c.name, 'Grizzly Bears');
  assert.ok(c.creature && c.keywords.has('hexproof'));
});

test('Quintorius Kand: casting from exile drains; +1 Spirit; −3 discovers 4; −6 exiles the graveyard for {R} each', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const q = walker(g, a.id, 'Quintorius Kand', 4);
  use(g, a.id, q, 1);
  assert.deepEqual(pt(g, tokens(g, 'Spirit')[0].uid), [3, 2]);
  // −3: Forest then Lightning Bolt: Bolt is cast free at b, from exile, so Quintorius also drains
  const bolt = toTop(g, a.id, 'Lightning Bolt'); const forest = toTop(g, a.id, 'Forest');
  const la = life(g, a), lb = life(g, b), yard = named(g, a.id, 'graveyard', 'Lightning Bolt').length;
  use(g, a.id, q, -3);
  answer(g, a.id, pickNamed(new RegExp(`at ${b.name}`)));
  resolveAll(g);
  assert.equal(life(g, b), lb - 3 - 2, 'Bolt and the drain');
  assert.equal(life(g, a), la + 2);
  assert.equal(named(g, a.id, 'graveyard', 'Lightning Bolt').length, yard + 1, 'Bolt resolved');
  assert.equal(obj(g, zone(g, a.id, 'library').at(-1)).card, T.ref('Forest'), 'the Forest went to the bottom');
  assert.ok(bolt && forest);
  // discover a creature and decline: it goes into the hand
  toTop(g, a.id, 'Grizzly Bears');
  delete obj(g, q).loyaltyTurn; obj(g, q).counters.loyalty = 6;
  const bh = named(g, a.id, 'hand', 'Grizzly Bears').length;
  use(g, a.id, q, -3);
  answer(g, a.id, () => []);
  assert.equal(named(g, a.id, 'hand', 'Grizzly Bears').length, bh + 1);
  // −6: exile two cards from the graveyard, {R}{R}, and they may be played
  const s = toZone(g, a.id, 'Shock', 'graveyard'), gb = toZone(g, a.id, 'Hill Giant', 'graveyard');
  obj(g, q).counters.loyalty = 6;
  use(g, a.id, q, -6);
  answer(g, a.id, () => [s, gb]);
  const ex = g.zones.exile.filter((u) => [T.ref('Shock'), T.ref('Hill Giant')].includes(obj(g, u).card) && obj(g, u).playableBy?.pid === a.id);
  assert.equal(ex.length, 2);
  assert.equal(g.playerById(a.id).manaPool.R, 2);
});
