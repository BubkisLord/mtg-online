// Planeswalkers, Duet batch 6 (scripts-pw-duet.js): Chandra Awakened Inferno, Mu Yanling Sky Dancer, Sorin Imperious
// Bloodlord, Liliana Waker of the Dead, Ob Nixilis the Hate-Twisted, Vraska Relic Seeker, Ajani the Greathearted, Tyvar Kell.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { characteristics } from '../server/game/layers.js';
import { scriptStatus } from '../server/cards/status.js';

const WALKERS = [
["Chandra, Awakened Inferno","{4}{R}{R}","Legendary Planeswalker — Chandra","This spell can't be countered.\n+2: Each opponent gets an emblem with \"At the beginning of your upkeep, this emblem deals 1 damage to you.\"\n−3: Chandra deals 3 damage to each non-Elemental creature.\n−X: Chandra deals X damage to target creature or planeswalker. If a permanent dealt damage this way would die this turn, exile it instead.","6",[]],
["Mu Yanling, Sky Dancer","{1}{U}{U}","Legendary Planeswalker — Yanling","+2: Until your next turn, up to one target creature gets -2/-0 and loses flying.\n−3: Create a 4/4 blue Elemental Bird creature token with flying.\n−8: You get an emblem with \"Islands you control have '{T}: Draw a card.'\"","2",[]],
["Sorin, Imperious Bloodlord","{2}{B}","Legendary Planeswalker — Sorin","+1: Target creature you control gains deathtouch and lifelink until end of turn. If it's a Vampire, put a +1/+1 counter on it.\n+1: You may sacrifice a Vampire. When you do, Sorin deals 3 damage to any target and you gain 3 life.\n−3: You may put a Vampire creature card from your hand onto the battlefield.","4",[]],
["Liliana, Waker of the Dead","{2}{B}{B}","Legendary Planeswalker — Liliana","+1: Each player discards a card. Each opponent who can't loses 3 life.\n−3: Target creature gets -X/-X until end of turn, where X is the number of cards in your graveyard.\n−7: You get an emblem with \"At the beginning of combat on your turn, put target creature card from a graveyard onto the battlefield under your control. It gains haste.\"","4",[]],
["Ob Nixilis, the Hate-Twisted","{3}{B}{B}","Legendary Planeswalker — Nixilis","Whenever an opponent draws a card, Ob Nixilis deals 1 damage to that player.\n−2: Destroy target creature. Its controller draws two cards.","5",[]],
["Vraska, Relic Seeker","{4}{B}{G}","Legendary Planeswalker — Vraska","+2: Create a 2/2 black Pirate creature token with menace.\n−3: Destroy target artifact, creature, or enchantment. Create a Treasure token. (It's an artifact with \"{T}, Sacrifice this token: Add one mana of any color.\")\n−10: Target player's life total becomes 1.","6",["Treasure"]],
["Ajani, the Greathearted","{2}{G}{W}","Legendary Planeswalker — Ajani","Creatures you control have vigilance.\n+1: You gain 3 life.\n−2: Put a +1/+1 counter on each creature you control and a loyalty counter on each other planeswalker you control.","5",[]],
["Tyvar Kell","{2}{G}{G}","Legendary Planeswalker — Tyvar","Elves you control have \"{T}: Add {B}.\"\n+1: Put a +1/+1 counter on up to one target Elf. Untap it. It gains deathtouch until end of turn.\n0: Create a 1/1 green Elf Warrior creature token.\n−6: You get an emblem with \"Whenever you cast an Elf spell, it gains haste until end of turn and you draw two cards.\"","3",[]],
];
const db = dbWith(WALKERS);
const T = table({ ...Object.fromEntries(WALKERS.map((r) => [r[0], 1])), 'Grizzly Bears': 4, 'Vampire Nighthawk': 3, 'Llanowar Elves': 2, 'Gladecover Scout': 3, Ornithopter: 2, Shock: 3, Forest: 10, Island: 10, Mountain: 6, Swamp: 8 }, db);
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

const named = (g, pid, z, name) => zone(g, pid, z).filter((v) => obj(g, v).card === T.ref(name));
const takesFromHand = (g, pid, name) => (named(g, pid, 'library', name).length ? 0 : 1);

test('Duet batch 6: every loyalty ability and static is scripted', () => {
  for (const [name] of WALKERS) assert.equal(scriptStatus(db.named(name)), 'full', name);
});

test('Chandra, Awakened Inferno: +2 upkeep emblem on each opponent; −3 non-Elementals; −X exiles what it kills', () => {
  const { g, a, b } = playing();
  const u = walker(g, a.id, 'Chandra, Awakened Inferno', 6);
  use(g, a.id, u, 2);
  assert.equal(g.playerById(b.id).emblems.length, 1);
  assert.ok(!(g.playerById(a.id).emblems || []).length);
  endTurn(g);
  assert.equal(g.turn.active, b.id);
  assert.equal(T.life(g, b), 19, 'their upkeep: 1 damage');
  // −3
  const { g: g2, a: a2, b: b2 } = playing();
  const c2 = walker(g2, a2.id, 'Chandra, Awakened Inferno', 6);
  const bear = put(g2, b2.id, 'Grizzly Bears'), hawk = put(g2, a2.id, 'Vampire Nighthawk');
  T.toHand(g2, a2.id, 'Mu Yanling, Sky Dancer');
  use(g2, a2.id, c2, -3);
  assert.ok(!onField(g2, bear) && !onField(g2, hawk));
  // −X: 3 to a creature, exiled instead of dying
  const { g: g3, a: a3, b: b3 } = playing();
  const c3 = walker(g3, a3.id, 'Chandra, Awakened Inferno', 6);
  const x = put(g3, b3.id, 'Vampire Nighthawk');
  const a3b = ab(g3, a3.id, c3, '−X');
  assert.ok(a3b && !a3b.manual);
  delete obj(g3, c3).loyaltyTurn;
  g3.act(a3.id, { type: 'activate', uid: c3, index: a3b.index, x: 3, targets: [x] }); resolveAll(g3);
  assert.ok(!onField(g3, x));
  assert.equal(named(g3, b3.id, 'graveyard', 'Vampire Nighthawk').length, 0, 'not in the graveyard');
  assert.ok(g3.zones.exile.some((v) => obj(g3, v).card === T.ref('Vampire Nighthawk')));
  assert.equal(obj(g3, c3).counters.loyalty, 3);
});

test('Mu Yanling, Sky Dancer: +2 shrinks and grounds until your turn; −3 Elemental Bird; −8 Islands draw', () => {
  const { g, a, b } = playing();
  const u = walker(g, a.id, 'Mu Yanling, Sky Dancer', 8);
  const hawk = put(g, b.id, 'Vampire Nighthawk');
  use(g, a.id, u, 2, { targets: [hawk] });
  assert.deepEqual(pt(g, hawk), [0, 3]);
  assert.ok(!kw(g, hawk).has('flying'));
  assert.ok(kw(g, hawk).has('lifelink'), 'only flying is lost');
  endTurn(g);
  assert.ok(!kw(g, hawk).has('flying'), 'still grounded on their turn');
  endTurn(g);
  assert.ok(kw(g, hawk).has('flying'), 'back on your next turn');
  use(g, a.id, u, -3);
  const bird = tokens(g, 'Elemental Bird')[0];
  assert.ok(bird); assert.deepEqual(pt(g, bird.uid), [4, 4]); assert.ok(kw(g, bird.uid).has('flying'));
  // −8: an Island taps to draw
  const { g: g2, a: a2 } = playing();
  const m2 = walker(g2, a2.id, 'Mu Yanling, Sky Dancer', 8);
  const isl = put(g2, a2.id, 'Island');
  use(g2, a2.id, m2, -8);
  const draw = (g2.stateFor(a2.id).mana.abilities[isl] || []).find((x) => /Draw a card/.test(x.text));
  assert.ok(draw, 'the Island has the ability');
  const h = hand(g2, a2);
  g2.act(a2.id, { type: 'activate', uid: isl, index: draw.index }); resolveAll(g2);
  assert.equal(hand(g2, a2), h + 1);
  assert.ok(obj(g2, isl).tapped);
});

test('Sorin, Imperious Bloodlord: +1 keywords and a Vampire counter; +1 sacrifice a Vampire for 3; −3 a Vampire from hand', () => {
  const { g, a, b } = playing();
  const u = walker(g, a.id, 'Sorin, Imperious Bloodlord', 6);
  const hawk = put(g, a.id, 'Vampire Nighthawk'), bear = put(g, a.id, 'Grizzly Bears');
  use(g, a.id, u, 1, { targets: [bear] }, 0);
  assert.ok(kw(g, bear).has('deathtouch') && kw(g, bear).has('lifelink'));
  assert.deepEqual(pt(g, bear), [2, 2], 'no counter: not a Vampire');
  use(g, a.id, u, 1, { targets: [hawk] }, 0);
  assert.deepEqual(pt(g, hawk), [3, 4], 'a Vampire gets the counter');
  // second +1: sacrifice the Nighthawk, 3 damage to the opponent, gain 3
  use(g, a.id, u, 1, { targets: [b.id] }, 1);
  if (choiceOf(g, a.id)) answer(g, a.id, (o) => [o.find((x) => /Nighthawk/.test(x.label)).value]);
  assert.ok(!onField(g, hawk));
  assert.equal(T.life(g, b), 17);
  assert.equal(T.life(g, a), 23);
  // with no Vampire: nothing happens
  const { g: g2, a: a2, b: b2 } = playing();
  const s2 = walker(g2, a2.id, 'Sorin, Imperious Bloodlord', 6);
  use(g2, a2.id, s2, 1, { targets: [b2.id] }, 1);
  assert.equal(T.life(g2, b2), 20);
  // −3
  const { g: g3, a: a3 } = playing();
  const s3 = walker(g3, a3.id, 'Sorin, Imperious Bloodlord', 6);
  T.toHand(g3, a3.id, 'Vampire Nighthawk'); T.toHand(g3, a3.id, 'Grizzly Bears');
  use(g3, a3.id, s3, -3);
  const c = choiceOf(g3, a3.id);
  assert.ok(c && c.options.every((o) => /Nighthawk/.test(o.label)), 'only Vampire creature cards');
  answer(g3, a3.id, (o) => [o[0].value]);
  assert.equal(T.onField(g3, 'Vampire Nighthawk').length, 1);
});

test('Liliana, Waker of the Dead: +1 discard or lose 3; −3 shrinks by graveyard size; −7 reanimates with haste', () => {
  const { g, a, b } = playing();
  const u = walker(g, a.id, 'Liliana, Waker of the Dead', 7);
  for (const v of [...zone(g, b.id, 'hand')]) g.act(b.id, { type: 'move', uid: v, to: 'library' });
  const gy = yard(g, a);
  use(g, a.id, u, 1);
  while (choiceOf(g, a.id)) answer(g, a.id, (o) => [o[0].value]);
  assert.equal(yard(g, a), gy + 1, 'you discard');
  assert.equal(T.life(g, b), 17, 'an empty hand loses 3');
  // −3: -X/-X where X is your graveyard
  const { g: g2, a: a2, b: b2 } = playing();
  const l2 = walker(g2, a2.id, 'Liliana, Waker of the Dead', 7);
  const hawk = put(g2, b2.id, 'Vampire Nighthawk');
  for (let i = 0; i < 2; i++) { const v = T.toHand(g2, a2.id, 'Forest'); g2.act(a2.id, { type: 'move', uid: v, to: 'graveyard' }); }
  assert.equal(yard(g2, a2), 2);
  use(g2, a2.id, l2, -3, { targets: [hawk] });
  assert.deepEqual(pt(g2, hawk), [0, 1]);
  // −7: at the beginning of combat, an opponent's creature card comes back under your control, hasty
  const { g: g3, a: a3, b: b3 } = playing();
  const l3 = walker(g3, a3.id, 'Liliana, Waker of the Dead', 7);
  const dead = T.toHand(g3, b3.id, 'Vampire Nighthawk'); g3.act(b3.id, { type: 'move', uid: dead, to: 'graveyard' });
  const card = named(g3, b3.id, 'graveyard', 'Vampire Nighthawk')[0];
  use(g3, a3.id, l3, -7);
  g3.act(a3.id, { type: 'nextStep' }); resolveAll(g3);
  if (choiceOf(g3, a3.id)) answer(g3, a3.id, (o) => [(o.find((x) => x.value === card) || o[0]).value]);
  const back = T.onField(g3, 'Vampire Nighthawk');
  assert.equal(back.length, 1);
  assert.equal(obj(g3, back[0]).controller, a3.id);
  assert.ok(kw(g3, back[0]).has('haste'));
});

test('Ob Nixilis, the Hate-Twisted: opponents take 1 per card drawn; −2 destroys and its controller draws two', () => {
  const { g, a, b } = playing();
  const u = walker(g, a.id, 'Ob Nixilis, the Hate-Twisted', 5);
  const bear = put(g, b.id, 'Grizzly Bears');
  const h = hand(g, b);
  use(g, a.id, u, -2, { targets: [bear] });
  assert.ok(!onField(g, bear));
  assert.equal(hand(g, b), h + 2);
  assert.equal(T.life(g, b), 18, '1 damage for each card drawn');
  const ha = hand(g, a);
  delete obj(g, u).loyaltyTurn;
  put(g, a.id, 'Grizzly Bears');
  use(g, a.id, u, -2, { targets: [T.onField(g, 'Grizzly Bears')[0]] });
  assert.equal(T.life(g, a), 20, 'your own draws hurt nobody');
  assert.equal(hand(g, a), ha - takesFromHand(g, a.id, 'Grizzly Bears') + 2);
});

test('Vraska, Relic Seeker: +2 Pirate; −3 destroy and a Treasure; −10 life total becomes 1', () => {
  const { g, a, b } = playing();
  const u = walker(g, a.id, 'Vraska, Relic Seeker', 10);
  use(g, a.id, u, 2);
  const pir = tokens(g, 'Pirate')[0];
  assert.ok(pir && kw(g, pir.uid).has('menace'));
  const orn = put(g, b.id, 'Ornithopter');
  use(g, a.id, u, -3, { targets: [orn] });
  assert.ok(!onField(g, orn));
  assert.equal(tokens(g, 'Treasure').length, 1);
  assert.equal(tokens(g, 'Treasure')[0].controller, a.id);
  obj(g, u).counters.loyalty = 10;
  use(g, a.id, u, -10, { targets: [b.id] });
  assert.equal(T.life(g, b), 1);
});

test('Ajani, the Greathearted: vigilance; +1 gains 3; −2 counters on creatures and other walkers', () => {
  const { g, a } = playing();
  const u = walker(g, a.id, 'Ajani, the Greathearted', 5);
  const bear = put(g, a.id, 'Grizzly Bears');
  assert.ok(kw(g, bear).has('vigilance'));
  use(g, a.id, u, 1);
  assert.equal(T.life(g, a), 23);
  const mu = walker(g, a.id, 'Mu Yanling, Sky Dancer', 2);
  use(g, a.id, u, -2);
  assert.deepEqual(pt(g, bear), [3, 3]);
  assert.equal(obj(g, mu).counters.loyalty, 3);
  assert.equal(obj(g, u).counters.loyalty, 4, 'not Ajani himself');
});

test('Tyvar Kell: Elves tap for black; +1 counter, untap, deathtouch; 0 Elf Warrior; −6 Elf spells gain haste and draw two', () => {
  const { g, a } = playing();
  const u = walker(g, a.id, 'Tyvar Kell', 6);
  const elf = put(g, a.id, 'Llanowar Elves');
  const src = T.sources(g, a.id)[elf];
  assert.ok(src?.units?.some((x) => x.includes('B')), 'the Elf can add {B}');
  obj(g, elf).tapped = true;
  use(g, a.id, u, 1, { targets: [elf] });
  assert.ok(!obj(g, elf).tapped);
  assert.deepEqual(pt(g, elf), [2, 2]);
  assert.ok(kw(g, elf).has('deathtouch'));
  use(g, a.id, u, 0);
  assert.equal(tokens(g, 'Elf Warrior').length, 1);
  use(g, a.id, u, -6);
  const scout = T.toHand(g, a.id, 'Gladecover Scout');
  lands(g, a.id, 'Forest');
  const h = hand(g, a);
  cast(g, a.id, 'Gladecover Scout', { uid: scout }); resolveAll(g);
  assert.equal(hand(g, a), h - 1 + 2, 'drew two');
  const s = T.onField(g, 'Gladecover Scout')[0];
  assert.ok(s && kw(g, s).has('haste'));
  endTurn(g);
  assert.ok(!kw(g, s).has('haste'), 'only until end of turn');
});
