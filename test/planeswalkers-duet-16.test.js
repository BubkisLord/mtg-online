// Planeswalkers, Duet batch 16 (HANDOFF-planeswalkers.md): Liliana Dreadhorde General, Lukka Bound to Ruin, Nahiri
// Heir of the Ancients, Nahiri Storm of Stone, Nahiri the Unforgiving, Oko Thief of Crowns, Kaya Spirits' Justice,
// Kaya Intangible Slayer. The walkers are written out here; the other cards come from the card fixture.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { oracleFixture, scryCard } from './helpers.js';
import { buildIndex } from '../server/scryfall/index.js';
import { CardDB } from '../server/scryfall/cards.js';
import { characteristics } from '../server/game/layers.js';
import { syncStack } from '../server/game/stack.js';
import { moveObject } from '../server/game/zones.js';
import { scriptStatus } from '../server/cards/status.js';

const WALKERS = [
  ["Liliana, Dreadhorde General","{4}{B}{B}","Legendary Planeswalker — Liliana","Whenever a creature you control dies, draw a card.\n+1: Create a 2/2 black Zombie creature token.\n−4: Each player sacrifices two creatures of their choice.\n−9: Each opponent chooses a permanent they control of each permanent type and sacrifices the rest.","6",[]],
  ["Lukka, Bound to Ruin","{2}{R}{R/G/P}{G}","Legendary Planeswalker — Lukka","Compleated ({R/G/P} can be paid with {R}, {G}, or 2 life. If life was paid, this planeswalker enters with two fewer loyalty counters.)\n+1: Add {R}{G}. Spend this mana only to cast creature spells or activate abilities of creatures.\n−1: Create a 3/3 green Phyrexian Beast creature token with toxic 1.\n−4: Lukka deals X damage divided as you choose among any number of target creatures and/or planeswalkers, where X is the greatest power among creatures you control as you activate this ability.","5",["Compleated"]],
  ["Nahiri, Heir of the Ancients","{2}{R}{W}","Legendary Planeswalker — Nahiri","+1: Create a 1/1 white Kor Warrior creature token. You may attach an Equipment you control to it.\n−2: Look at the top six cards of your library. You may reveal a Warrior or Equipment card from among them and put it into your hand. Put the rest on the bottom of your library in a random order.\n−3: Nahiri deals damage to target creature or planeswalker equal to twice the number of Equipment you control.","4",[]],
  ["Nahiri, Storm of Stone","{4}{R}{W}","Legendary Planeswalker — Nahiri","During your turn, creatures you control have first strike and equip abilities you activate cost {1} less to activate.\n−X: Nahiri deals X damage to target tapped creature.","6",[]],
  ["Nahiri, the Unforgiving","{1}{R}{R/W/P}{W}","Legendary Planeswalker — Nahiri","Compleated ({R/W/P} can be paid with {R}, {W}, or 2 life. If life was paid, this planeswalker enters with two fewer loyalty counters.)\n+1: Until your next turn, up to one target creature attacks a player each combat if able.\n+1: Discard a card, then draw a card.\n0: Exile target creature or Equipment card with mana value less than Nahiri's loyalty from your graveyard. Create a token that's a copy of it. That token gains haste. Exile it at the beginning of the next end step.","5",["Compleated"]],
  ["Oko, Thief of Crowns","{1}{G}{U}","Legendary Planeswalker — Oko","+2: Create a Food token. (It's an artifact with \"{2}, {T}, Sacrifice this token: You gain 3 life.\")\n+1: Target artifact or creature loses all abilities and becomes a green Elk creature with base power and toughness 3/3.\n−5: Exchange control of target artifact or creature you control and target creature an opponent controls with power 3 or less.","4",[]],
  ["Kaya, Spirits' Justice","{2}{W}{B}","Legendary Planeswalker — Kaya","Whenever one or more creatures you control and/or creature cards in your graveyard are put into exile, you may choose a creature card from among them. Until end of turn, target token you control becomes a copy of it, except it has flying.\n+2: Surveil 2, then exile a card from a graveyard.\n+1: Create a 1/1 white and black Spirit creature token with flying.\n−2: Exile target creature you control. For each other player, exile up to one target creature that player controls.","3",[]],
  ["Kaya, Intangible Slayer","{3}{W}{W}{B}{B}","Legendary Planeswalker — Kaya","Hexproof\n+2: Each opponent loses 3 life and you gain 3 life.\n0: You draw two cards. Then each opponent may scry 1.\n−3: Exile target creature or enchantment. If it wasn't an Aura, create a token that's a copy of it, except it's a 1/1 white Spirit creature with flying in addition to its other types.","6",["Hexproof"]],
];
const db = new CardDB(buildIndex([...oracleFixture(), ...WALKERS.map(scryCard)]));
const T = table({ ...Object.fromEntries(WALKERS.map((r) => [r[0], 1])), 'Grizzly Bears': 4, 'Hill Giant': 3, 'Serra Angel': 2, 'Ash Zealot': 2, Ornithopter: 2, Bonesplitter: 2, 'Lightning Greaves': 1, Pacifism: 1, Shock: 4, Forest: 8, Island: 6, Mountain: 6, Plains: 6, Swamp: 6 }, db);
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

const pickNamed = (re) => (o) => [(o.find((x) => re.test(x.label || '')) || o[0]).value];
const perms = (g, pid) => g.zones.battlefield.filter((u) => obj(g, u).controller === pid);
const typeOf = (g, u) => characteristics(g, obj(g, u)).type;

test('Duet batch 16: every loyalty ability is scripted', () => {
  for (const [name] of WALKERS) assert.equal(scriptStatus(db.named(name)), 'full', name);
});

test('Liliana, Dreadhorde General: a card when your creature dies; +1 Zombie; −4 two creatures each; −9 one permanent of each type', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const l = walker(g, a.id, 'Liliana, Dreadhorde General', 6);
  use(g, a.id, l, 1);
  const z = tokens(g, 'Zombie');
  assert.equal(z.length, 1);
  assert.deepEqual(pt(g, z[0].uid), [2, 2]);
  const bears = [put(g, a.id, 'Grizzly Bears'), put(g, a.id, 'Grizzly Bears')];
  const theirs = [put(g, b.id, 'Grizzly Bears'), put(g, b.id, 'Hill Giant')];
  let h = hand(g, a);
  use(g, a.id, l, -4);
  // a has three creatures, so chooses; b has exactly two
  answer(g, a.id, (o) => o.filter((x) => bears.includes(x.value)).map((x) => x.value));
  if (choiceOf(g, b.id)) answer(g, b.id, (o) => o.map((x) => x.value));
  declineAll(g, a.id);
  assert.ok(bears.every((u) => !onField(g, u)) && theirs.every((u) => !onField(g, u)), 'two creatures each');
  assert.ok(onField(g, z[0].uid), 'the Zombie stays');
  assert.equal(hand(g, a), h + 2, 'a card for each of a’s creatures');
  // a creature of the opponent dying draws a nothing
  const bb = put(g, b.id, 'Grizzly Bears');
  h = hand(g, a);
  g.act(b.id, { type: 'move', uid: bb, to: 'graveyard' }); resolveAll(g); declineAll(g, a.id);
  assert.equal(hand(g, a), h);
  // −9: b keeps Ornithopter as both its artifact and its creature, and one land
  const orn = put(g, b.id, 'Ornithopter');
  put(g, b.id, 'Bonesplitter'); put(g, b.id, 'Grizzly Bears'); put(g, b.id, 'Forest'); put(g, b.id, 'Forest');
  obj(g, l).counters.loyalty = 9;
  use(g, a.id, l, -9);
  for (let i = 0; i < 6 && choiceOf(g, b.id); i++) answer(g, b.id, pickNamed(/Ornithopter|Forest/));
  const left = perms(g, b.id);
  assert.ok(left.includes(orn), 'Ornithopter kept');
  assert.equal(left.filter((u) => /\bLand\b/.test(typeOf(g, u))).length, 1, 'one land');
  assert.equal(left.length, 2, 'everything else sacrificed');
  assert.ok(onField(g, z[0].uid), 'a keeps everything');
});

test('Lukka, Bound to Ruin: +1 {R}{G} for creatures; −1 a toxic Beast; −4 divides the greatest power', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const k = walker(g, a.id, 'Lukka, Bound to Ruin', 5);
  use(g, a.id, k, 1);
  const p = g.playerById(a.id);
  assert.equal(p.manaPool.R, 1); assert.equal(p.manaPool.G, 1);
  assert.ok(p.manaOnly.some((r) => r.c === 'R') && p.manaOnly.some((r) => r.c === 'G'), 'the mana is only for creatures');
  use(g, a.id, k, -1);
  const beast = tokens(g, 'Phyrexian Beast')[0];
  assert.deepEqual(pt(g, beast.uid), [3, 3]);
  beast.summoningSick = false;
  const lb = life(g, b);
  attackWith(g, a.id, b.id, [beast.uid]);
  assert.equal(life(g, b), lb - 3);
  assert.equal(g.playerById(b.id).poison, 1, 'toxic 1');
  toMain2(g, a.id);
  // X = 3 (Beast and Hill Giant): 1 to Serra Angel, 2 to Grizzly Bears
  put(g, a.id, 'Hill Giant');
  const angel = put(g, b.id, 'Serra Angel'), bear = put(g, b.id, 'Grizzly Bears');
  obj(g, k).counters.loyalty = 5;
  use(g, a.id, k, -4, { targets: [angel, bear] });
  answer(g, a.id, (o) => [o.find((x) => x.value === '1').value]);
  assert.equal(obj(g, angel).damage, 1);
  assert.ok(!onField(g, bear), 'two to the Bears');
});

test('Nahiri, Heir of the Ancients: +1 Kor Warrior wearing an Equipment; −2 finds a Warrior; −3 twice the Equipment', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const n = walker(g, a.id, 'Nahiri, Heir of the Ancients', 4);
  const blade = put(g, a.id, 'Bonesplitter');
  use(g, a.id, n, 1);
  answer(g, a.id, (o) => [blade]);
  const kor = tokens(g, 'Kor Warrior')[0];
  assert.equal(obj(g, blade).attachedTo, kor.uid);
  assert.deepEqual(pt(g, kor.uid), [3, 1]);
  // without saying yes, nothing is attached
  use(g, a.id, n, 1);
  answer(g, a.id, (o) => ['none']);
  assert.equal(obj(g, blade).attachedTo, kor.uid);
  toTop(g, a.id, 'Ash Zealot');
  const h = hand(g, a);
  use(g, a.id, n, -2);
  answer(g, a.id, pickNamed(/Ash Zealot/));
  assert.equal(hand(g, a), h + 1);
  assert.equal(named(g, a.id, 'hand', 'Ash Zealot').length >= 1, true);
  put(g, a.id, 'Lightning Greaves');
  const angel = put(g, b.id, 'Serra Angel');
  obj(g, n).counters.loyalty = 4;
  use(g, a.id, n, -3, { targets: [angel] });
  assert.ok(!onField(g, angel), 'four damage from two Equipment');
});

test('Nahiri, Storm of Stone: first strike and cheaper equip on your turn; −X hits a tapped creature', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const n = walker(g, a.id, 'Nahiri, Storm of Stone', 6);
  const mine1 = put(g, a.id, 'Grizzly Bears'), theirs = put(g, b.id, 'Grizzly Bears');
  assert.ok(kw(g, mine1, 'first strike'));
  assert.ok(!kw(g, theirs, 'first strike'));
  // Bonesplitter's equip {1} is free, with every land tapped
  for (const u of perms(g, a.id)) if (/\bLand\b/.test(typeOf(g, u))) obj(g, u).tapped = true;
  const blade = put(g, a.id, 'Bonesplitter');
  const eq = ability(g, a.id, blade, /Equip/);
  assert.ok(eq, 'equip can be activated');
  g.act(a.id, { type: 'activate', uid: blade, index: eq.index, targets: [mine1] }); resolveAll(g);
  assert.equal(obj(g, blade).attachedTo, mine1);
  obj(g, theirs).tapped = true;
  const ax = ab(g, a.id, n, '−X');
  g.act(a.id, { type: 'activate', uid: n, index: ax.index, x: 2, targets: [theirs] }); resolveAll(g);
  assert.ok(!onField(g, theirs));
  assert.equal(loyalty(g, n), 4);
  // an untapped creature can't be targeted
  const other = put(g, b.id, 'Grizzly Bears');
  delete obj(g, n).loyaltyTurn;
  assert.throws(() => g.act(a.id, { type: 'activate', uid: n, index: ax.index, x: 2, targets: [other] }));
  endTurn(g);
  assert.ok(!kw(g, mine1, 'first strike'), 'not on the opponent’s turn');
});

test('Nahiri, the Unforgiving: makes a creature attack; loots; copies a cheap creature card with haste until the end step', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const n = walker(g, a.id, 'Nahiri, the Unforgiving', 5);
  const theirs = put(g, b.id, 'Grizzly Bears');
  use(g, a.id, n, 1, { targets: [theirs] }, 0);
  assert.ok(kw(g, theirs, 'attacksEachCombat'));
  // loot
  const h = hand(g, a), gy = zone(g, a.id, 'graveyard').length;
  use(g, a.id, n, 1, {}, 1);
  if (choiceOf(g, a.id)) answer(g, a.id, (o) => [o[0].value]);
  assert.equal(hand(g, a), h);
  assert.equal(zone(g, a.id, 'graveyard').length, gy + 1);
  for (const u of [...zone(g, a.id, 'graveyard')]) moveObject(g, obj(g, u), 'exile', { by: null, quiet: true });
  // 0: Hill Giant (4) fits under loyalty 5, Serra Angel (5) doesn't
  const giant = toZone(g, a.id, 'Hill Giant', 'graveyard');
  toZone(g, a.id, 'Serra Angel', 'graveyard');
  obj(g, n).counters.loyalty = 5;
  use(g, a.id, n, 0);
  const copy = tokens(g, 'Hill Giant')[0];
  assert.ok(copy, 'a token copy');
  assert.ok(kw(g, copy.uid, 'haste'));
  assert.equal(obj(g, giant)?.zone !== 'graveyard', true, 'the card is exiled');
  assert.equal(named(g, a.id, 'graveyard', 'Serra Angel').length, 1);
  obj(g, copy.uid).summoningSick = true; // (so a's turn can pass without it attacking)
  endTurn(g);
  assert.equal(tokens(g, 'Hill Giant').length, 0, 'exiled at the end step');
  // b's turn: the Bears must attack
  assert.ok(kw(g, theirs, 'attacksEachCombat'));
  g.act(b.id, { type: 'nextStep', to: 'attackers' }); resolveAll(g);
  assert.throws(() => g.act(b.id, { type: 'declareAttackers' }), /attacks each combat/);
  g.act(b.id, { type: 'attack', uid: theirs, target: a.id });
  g.act(b.id, { type: 'declareAttackers' }); resolveAll(g);
  g.act(a.id, { type: 'declareBlockers' }); resolveAll(g);
  g.act(b.id, { type: 'combatDamage' }); resolveAll(g);
  endTurn(g);
  assert.ok(!kw(g, theirs, 'attacksEachCombat'), 'over once a’s next turn starts');
});

test('Oko, Thief of Crowns: +2 Food; +1 makes an Elk with no abilities; −5 swaps a Food for a small creature', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const o = walker(g, a.id, 'Oko, Thief of Crowns', 4);
  use(g, a.id, o, 2);
  const food = tokens(g, 'Food')[0];
  assert.ok(food);
  const angel = put(g, b.id, 'Serra Angel');
  use(g, a.id, o, 1, { targets: [angel] });
  assert.deepEqual(pt(g, angel), [3, 3]);
  assert.ok(!kw(g, angel, 'flying') && !kw(g, angel, 'vigilance'), 'loses all abilities');
  assert.match(typeOf(g, angel), /Creature — Elk/);
  assert.deepEqual(characteristics(g, obj(g, angel)).colors, ['G']);
  // an artifact becomes an Elk creature too, and stops being an Equipment
  const blade = put(g, b.id, 'Bonesplitter');
  use(g, a.id, o, 1, { targets: [blade] });
  assert.equal(typeOf(g, blade), 'Creature — Elk');
  assert.deepEqual(pt(g, blade), [3, 3]);
  // −5: power 3 or less only
  const bear = put(g, b.id, 'Grizzly Bears'), big = put(g, b.id, 'Serra Angel');
  obj(g, o).counters.loyalty = 5;
  delete obj(g, o).loyaltyTurn;
  const swap = ab(g, a.id, o, -5);
  assert.throws(() => g.act(a.id, { type: 'activate', uid: o, index: swap.index, targets: [food.uid, big] }), /needs/);
  g.act(a.id, { type: 'activate', uid: o, index: swap.index, targets: [food.uid, bear] }); resolveAll(g);
  assert.equal(obj(g, bear).controller, a.id);
  assert.equal(obj(g, food.uid).controller, b.id);
  assert.equal(obj(g, big).controller, b.id);
});

test('Kaya, Spirits’ Justice: Spirits; exiling your creatures turns a token into a flying copy; +2 surveils and exiles', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const k = walker(g, a.id, "Kaya, Spirits' Justice", 3);
  use(g, a.id, k, 1);
  const spirit = tokens(g, 'Spirit')[0];
  assert.ok(kw(g, spirit.uid, 'flying'));
  assert.deepEqual(pt(g, spirit.uid), [1, 1]);
  const mine1 = put(g, a.id, 'Hill Giant'), theirs = put(g, b.id, 'Grizzly Bears'), keep = put(g, b.id, 'Serra Angel');
  obj(g, k).counters.loyalty = 4;
  use(g, a.id, k, -2, { targets: [mine1, theirs] });
  for (let i = 0; i < 4 && choiceOf(g, a.id); i++) answer(g, a.id, pickNamed(/Hill Giant|Spirit/));
  assert.ok(!onField(g, mine1) && !onField(g, theirs) && onField(g, keep));
  let c = characteristics(g, obj(g, spirit.uid));
  assert.equal(c.name, 'Hill Giant');
  assert.deepEqual([c.power, c.toughness], [3, 3]);
  assert.ok(c.keywords.has('flying'), 'with flying');
  // the opponent's creature alone doesn't trigger; nor one of the opponent's targets taken without one of yours
  const lone = put(g, b.id, 'Grizzly Bears');
  delete obj(g, k).loyaltyTurn; obj(g, k).counters.loyalty = 4;
  g.act(a.id, { type: 'activate', uid: k, index: ab(g, a.id, k, -2).index, targets: [lone] }); resolveAll(g);
  assert.ok(onField(g, lone), 'no creature of yours: nothing exiled');
  endTurn(g); endTurn(g);
  toMain(g, a.id);
  c = characteristics(g, obj(g, spirit.uid));
  assert.equal(c.name, 'Spirit', 'until end of turn');
  // +2: surveil 2 into the graveyard, then exile Ash Zealot from it: the Spirit becomes an Ash Zealot
  toTop(g, a.id, 'Ash Zealot');
  obj(g, k).counters.loyalty = 3;
  delete obj(g, k).loyaltyTurn;
  g.act(a.id, { type: 'activate', uid: k, index: ab(g, a.id, k, 2).index }); resolveAll(g);
  const peek = g.playerById(a.id).peek;
  assert.ok(peek && peek.uids.length === 2, 'surveil 2');
  g.act(a.id, { type: 'peekDone', graveyard: peek.uids }); resolveAll(g);
  answer(g, a.id, pickNamed(/Ash Zealot/));
  for (let i = 0; i < 4 && choiceOf(g, a.id); i++) answer(g, a.id, pickNamed(/Ash Zealot|Spirit/));
  assert.equal(named(g, a.id, 'graveyard', 'Ash Zealot').length, 0, 'exiled');
  assert.equal(characteristics(g, obj(g, spirit.uid)).name, 'Ash Zealot');
});

test('Kaya, Intangible Slayer: drains three; draws two while opponents scry; exiles and leaves a 1/1 Spirit copy', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const k = walker(g, a.id, 'Kaya, Intangible Slayer', 6);
  assert.ok(kw(g, k, 'hexproof'));
  const la = life(g, a), lb = life(g, b);
  use(g, a.id, k, 2);
  assert.equal(life(g, a), la + 3); assert.equal(life(g, b), lb - 3);
  const h = hand(g, a), top = zone(g, b.id, 'library')[0];
  use(g, a.id, k, 0);
  assert.equal(hand(g, a), h + 2);
  answer(g, b.id, (o) => ['bottom']);
  assert.equal(zone(g, b.id, 'library').at(-1), top, 'b put its top card on the bottom');
  const angel = put(g, b.id, 'Serra Angel');
  use(g, a.id, k, -3, { targets: [angel] });
  assert.ok(!onField(g, angel));
  const sp = g.zones.battlefield.map((u) => obj(g, u)).find((x) => x.controller === a.id && x.token?.name === 'Serra Angel');
  assert.ok(sp, 'a token copy');
  const c = characteristics(g, sp);
  assert.deepEqual([c.power, c.toughness], [1, 1]);
  assert.deepEqual(c.colors, ['W']);
  assert.match(c.type, /Creature — Angel Spirit/);
  assert.ok(c.keywords.has('flying') && c.keywords.has('vigilance'));
  // an Aura: exiled, no token
  const bear = put(g, b.id, 'Grizzly Bears'), aura = put(g, a.id, 'Pacifism');
  attach(g, aura, bear);
  obj(g, k).counters.loyalty = 6;
  const before = g.zones.battlefield.length;
  use(g, a.id, k, -3, { targets: [aura] });
  assert.ok(!onField(g, aura));
  assert.equal(g.zones.battlefield.length, before - 1);
});
