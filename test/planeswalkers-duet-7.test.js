// Planeswalkers, Duet batch 7 (scripts-pw-duet.js): Calix Destiny's Hand, Xenagos the Reveler, Domri Rade, Ral Izzet
// Viceroy, Daretti Ingenious Iconoclast, Sorin Vengeful Bloodlord, The Wandering Emperor.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { characteristics } from '../server/game/layers.js';
import { scriptStatus } from '../server/cards/status.js';

const WALKERS = [
["Calix, Destiny's Hand","{2}{G}{W}","Legendary Planeswalker — Calix","+1: Look at the top four cards of your library. You may reveal an enchantment card from among them and put that card into your hand. Put the rest on the bottom of your library in a random order.\n−3: Exile target creature or enchantment you don't control until target enchantment you control leaves the battlefield.\n−7: Return all enchantment cards from your graveyard to the battlefield.","4",[]],
["Xenagos, the Reveler","{2}{R}{G}","Legendary Planeswalker — Xenagos","+1: Add X mana in any combination of {R} and/or {G}, where X is the number of creatures you control.\n0: Create a 2/2 red and green Satyr creature token with haste.\n−6: Exile the top seven cards of your library. You may put any number of creature and/or land cards from among them onto the battlefield.","3",[]],
["Domri Rade","{1}{R}{G}","Legendary Planeswalker — Domri","+1: Look at the top card of your library. If it's a creature card, you may reveal it and put it into your hand.\n−2: Target creature you control fights another target creature.\n−7: You get an emblem with \"Creatures you control have double strike, trample, hexproof, and haste.\"","3",["Fight"]],
["Ral, Izzet Viceroy","{3}{U}{R}","Legendary Planeswalker — Ral","+1: Look at the top two cards of your library. Put one of them into your hand and the other into your graveyard.\n−3: Ral deals damage to target creature equal to the total number of instant and sorcery cards you own in exile and in your graveyard.\n−8: You get an emblem with \"Whenever you cast an instant or sorcery spell, this emblem deals 4 damage to any target and you draw two cards.\"","5",[]],
["Daretti, Ingenious Iconoclast","{1}{B}{R}","Legendary Planeswalker — Daretti","+1: Create a 1/1 colorless Construct artifact creature token with defender.\n−1: You may sacrifice an artifact. If you do, destroy target artifact or creature.\n−6: Choose target artifact card in a graveyard or artifact on the battlefield. Create three tokens that are copies of it.","3",[]],
["Sorin, Vengeful Bloodlord","{2}{W}{B}","Legendary Planeswalker — Sorin","During your turn, creatures and planeswalkers you control have lifelink.\n+2: Sorin deals 1 damage to target player or planeswalker.\n−X: Return target creature card with mana value X from your graveyard to the battlefield. That creature is a Vampire in addition to its other types.","4",[]],
["The Wandering Emperor","{2}{W}{W}","Legendary Planeswalker","Flash\nAs long as The Wandering Emperor entered this turn, you may activate her loyalty abilities any time you could cast an instant.\n+1: Put a +1/+1 counter on up to one target creature. It gains first strike until end of turn.\n−1: Create a 2/2 white Samurai creature token with vigilance.\n−2: Exile target tapped creature. You gain 2 life.","3",["Flash"]],
];
const db = dbWith(WALKERS);
const T = table({ ...Object.fromEntries(WALKERS.map((r) => [r[0], 1])), 'Grizzly Bears': 4, 'Vampire Nighthawk': 2, Ornithopter: 2, 'Mind Stone': 2, Exploration: 2, Propaganda: 2, Shock: 4, Forest: 10, Island: 8, Mountain: 8, Plains: 6 }, db);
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

const toTop = (g, pid, name) => { const lib = zone(g, pid, 'library'); const u = lib.find((v) => obj(g, v).card === T.ref(name)) ?? (() => { const h = T.toHand(g, pid, name); g.act(pid, { type: 'move', uid: h, to: 'library' }); return zone(g, pid, 'library').find((v) => obj(g, v).card === T.ref(name)); })(); lib.splice(lib.indexOf(u), 1); lib.unshift(u); return u; };
const toZone = (g, pid, name, z) => { const u = T.toHand(g, pid, name); g.act(pid, { type: 'move', uid: u, to: z }); return (z === 'exile' ? g.zones.exile : zone(g, pid, z)).findLast((v) => obj(g, v).card === T.ref(name)); };
const type = (g, u) => characteristics(g, obj(g, u)).type;

test('Duet batch 7: every loyalty ability and static is scripted', () => {
  for (const [name] of WALKERS) assert.equal(scriptStatus(db.named(name)), 'full', name);
});

test("Calix, Destiny's Hand: +1 finds an enchantment; −3 exiles until your enchantment leaves; −7 returns enchantments", () => {
  const { g, a, b } = playing();
  const u = walker(g, a.id, "Calix, Destiny's Hand", 7);
  toTop(g, a.id, 'Exploration');
  const h = hand(g, a);
  use(g, a.id, u, 1);
  answer(g, a.id, (o) => [o.find((x) => /Exploration/.test(x.label)).value]);
  assert.equal(hand(g, a), h + 1);
  assert.ok(named(g, a.id, 'hand', 'Exploration').length >= 1);
  // −3
  const ench = put(g, a.id, 'Propaganda'), bear = put(g, b.id, 'Grizzly Bears');
  use(g, a.id, u, -3, { targets: [bear, ench] });
  assert.ok(!onField(g, bear));
  assert.equal(T.onField(g, 'Grizzly Bears').length, 0);
  g.act(a.id, { type: 'move', uid: ench, to: 'graveyard' }); resolveAll(g);
  const back = T.onField(g, 'Grizzly Bears');
  assert.equal(back.length, 1, 'back when the enchantment leaves');
  assert.equal(obj(g, back[0]).controller, b.id);
  // −7
  const { g: g2, a: a2 } = playing();
  const c2 = walker(g2, a2.id, "Calix, Destiny's Hand", 7);
  toZone(g2, a2.id, 'Exploration', 'graveyard'); toZone(g2, a2.id, 'Propaganda', 'graveyard'); toZone(g2, a2.id, 'Grizzly Bears', 'graveyard');
  use(g2, a2.id, c2, -7);
  assert.equal(T.onField(g2, 'Exploration').length + T.onField(g2, 'Propaganda').length, 2);
  assert.equal(T.onField(g2, 'Grizzly Bears').length, 0, 'enchantments only');
});

test('Xenagos, the Reveler: +1 red and green per creature; 0 Satyr; −6 creatures and lands from the top seven', () => {
  const { g, a } = playing();
  const u = walker(g, a.id, 'Xenagos, the Reveler', 6);
  put(g, a.id, 'Grizzly Bears'); put(g, a.id, 'Ornithopter');
  use(g, a.id, u, 1);
  const c = choiceOf(g, a.id);
  assert.equal(c.options.length, 3, 'RR, RG or GG');
  answer(g, a.id, (o) => [o.find((x) => x.label === 'Add {R}{G}').value]);
  const pool = g.playerById(a.id).manaPool;
  assert.equal(pool.R, 1); assert.equal(pool.G, 1);
  use(g, a.id, u, 0);
  const sat = tokens(g, 'Satyr')[0];
  assert.ok(sat && kw(g, sat.uid).has('haste'));
  // −6
  const { g: g2, a: a2 } = playing();
  const x2 = walker(g2, a2.id, 'Xenagos, the Reveler', 6);
  toTop(g2, a2.id, 'Shock'); toTop(g2, a2.id, 'Forest'); toTop(g2, a2.id, 'Grizzly Bears');
  const lib = zone(g2, a2.id, 'library').length, field = g2.zones.battlefield.length;
  use(g2, a2.id, x2, -6);
  const opts = choiceOf(g2, a2.id).options;
  assert.ok(!opts.some((o) => /Shock/.test(o.label)), 'creatures and lands only');
  answer(g2, a2.id, (o) => o.map((x) => x.value));
  assert.equal(g2.zones.battlefield.length, field - 1 + opts.length, 'Xenagos is gone (0 loyalty), the picks are in');
  assert.equal(zone(g2, a2.id, 'library').length, lib - 7);
  assert.equal(g2.zones.exile.length, 7 - opts.length, 'the rest stay exiled');
});

test('Domri Rade: +1 takes a creature; −2 fight; −7 emblem keywords', () => {
  const { g, a, b } = playing();
  const u = walker(g, a.id, 'Domri Rade', 7);
  toTop(g, a.id, 'Grizzly Bears');
  const h = hand(g, a);
  use(g, a.id, u, 1);
  if (choiceOf(g, a.id)) answer(g, a.id, (o) => [o[0].value]);
  assert.equal(hand(g, a), h + 1);
  const bear = put(g, a.id, 'Grizzly Bears'), orn = put(g, b.id, 'Ornithopter');
  use(g, a.id, u, -2, { targets: [bear, orn] });
  assert.ok(!onField(g, orn)); assert.ok(onField(g, bear));
  obj(g, u).counters.loyalty = 7;
  use(g, a.id, u, -7);
  for (const k of ['double strike', 'trample', 'hexproof', 'haste']) assert.ok(kw(g, bear).has(k), k);
  assert.ok(!kw(g, put(g, b.id, 'Grizzly Bears')).has('double strike'), 'only your creatures');
});

test('Ral, Izzet Viceroy: +1 one to hand, one to graveyard; −3 counts instants and sorceries; −8 emblem', () => {
  const { g, a, b } = playing();
  const u = walker(g, a.id, 'Ral, Izzet Viceroy', 8);
  const h = hand(g, a), gy = yard(g, a);
  use(g, a.id, u, 1);
  answer(g, a.id, (o) => [o[0].value]);
  assert.equal(hand(g, a), h + 1); assert.equal(yard(g, a), gy + 1);
  // −3: two Shocks in the graveyard, one in exile: 3 damage kills a 2/3
  const { g: g2, a: a2, b: b2 } = playing();
  const r2 = walker(g2, a2.id, 'Ral, Izzet Viceroy', 8);
  toZone(g2, a2.id, 'Shock', 'graveyard'); toZone(g2, a2.id, 'Shock', 'graveyard'); toZone(g2, a2.id, 'Shock', 'exile');
  const hawk = put(g2, b2.id, 'Vampire Nighthawk');
  use(g2, a2.id, r2, -3, { targets: [hawk] });
  assert.ok(!onField(g2, hawk));
  // −8: Shock the opponent, the emblem adds 4 to them and two cards
  obj(g, u).counters.loyalty = 8;
  use(g, a.id, u, -8);
  lands(g, a.id, 'Mountain');
  const shock = T.toHand(g, a.id, 'Shock');
  const before = hand(g, a);
  cast(g, a.id, 'Shock', { uid: shock, targets: [b.id] });
  for (let i = 0; i < 5 && choiceOf(g, a.id); i++) answer(g, a.id, (o) => [(o.find((x) => x.value === b.id) || o[0]).value]);
  resolveAll(g);
  assert.equal(T.life(g, b), 20 - 2 - 4);
  assert.equal(hand(g, a), before - 1 + 2);
});

test('Daretti, Ingenious Iconoclast: +1 Construct; −1 sacrifice an artifact to destroy; −6 three copies from a graveyard', () => {
  const { g, a, b } = playing();
  const u = walker(g, a.id, 'Daretti, Ingenious Iconoclast', 6);
  use(g, a.id, u, 1);
  const con = tokens(g, 'Construct')[0];
  assert.ok(con && kw(g, con.uid).has('defender'));
  const orn = put(g, a.id, 'Ornithopter'), bear = put(g, b.id, 'Grizzly Bears');
  use(g, a.id, u, -1, { targets: [bear] });
  if (choiceOf(g, a.id)) answer(g, a.id, (o) => [o.find((x) => /Ornithopter/.test(x.label)).value]);
  assert.ok(!onField(g, orn)); assert.ok(!onField(g, bear));
  // −6 on a Mind Stone in the graveyard
  obj(g, u).counters.loyalty = 6;
  const ms = toZone(g, a.id, 'Mind Stone', 'graveyard');
  use(g, a.id, u, -6, { targets: [ms] });
  const copies = g.zones.battlefield.map((v) => obj(g, v)).filter((o) => o.token && o.card === T.ref('Mind Stone'));
  assert.equal(copies.length, 3);
  assert.ok(/Artifact/.test(type(g, copies[0].uid)));
});

test('Sorin, Vengeful Bloodlord: lifelink on your turn; +2 pings; −X returns a creature as a Vampire', () => {
  const { g, a, b } = playing();
  const u = walker(g, a.id, 'Sorin, Vengeful Bloodlord', 4);
  const bear = put(g, a.id, 'Grizzly Bears');
  assert.ok(kw(g, bear).has('lifelink'));
  use(g, a.id, u, 2, { targets: [b.id] });
  assert.equal(T.life(g, b), 19);
  endTurn(g);
  assert.ok(!kw(g, bear).has('lifelink'), 'not on their turn');
  endTurn(g);
  // −X with X = 2
  const dead = toZone(g, a.id, 'Grizzly Bears', 'graveyard');
  const x = ab(g, a.id, u, '−X');
  g.act(a.id, { type: 'activate', uid: u, index: x.index, x: 2, targets: [dead] }); resolveAll(g);
  const back = T.onField(g, 'Grizzly Bears').filter((v) => v !== bear);
  assert.equal(back.length, 1);
  assert.ok(/Vampire/.test(type(g, back[0])));
  assert.equal(obj(g, u).counters.loyalty, 4);
});

test('The Wandering Emperor: loyalty at instant speed the turn she enters; +1, −1 Samurai, −2 exiles a tapped creature', () => {
  const { g, a, b } = playing();
  const u = walker(g, a.id, 'The Wandering Emperor', 6);
  const bear = put(g, a.id, 'Grizzly Bears');
  g.act(a.id, { type: 'nextStep' }); resolveAll(g);
  assert.notEqual(g.turn.step, 'main1');
  use(g, a.id, u, 1, { targets: [bear] });
  assert.deepEqual(pt(g, bear), [3, 3]);
  assert.ok(kw(g, bear).has('first strike'));
  endTurn(g); endTurn(g);
  g.act(a.id, { type: 'nextStep' }); resolveAll(g);
  delete obj(g, u).loyaltyTurn;
  const a1 = ab(g, a.id, u, -1);
  T.throwsGame(() => g.act(a.id, { type: 'activate', uid: u, index: a1.index }), /sorcery/);
  // in a main phase as usual
  const { g: g2, a: a2, b: b2 } = playing();
  const e2 = walker(g2, a2.id, 'The Wandering Emperor', 6);
  use(g2, a2.id, e2, -1);
  const sam = tokens(g2, 'Samurai')[0];
  assert.ok(sam && kw(g2, sam.uid).has('vigilance'));
  const hawk = put(g2, b2.id, 'Vampire Nighthawk');
  obj(g2, hawk).tapped = true;
  use(g2, a2.id, e2, -2, { targets: [hawk] });
  assert.ok(!onField(g2, hawk));
  assert.ok(g2.zones.exile.some((v) => obj(g2, v).card === T.ref('Vampire Nighthawk')));
  assert.equal(T.life(g2, a2), 22);
});
