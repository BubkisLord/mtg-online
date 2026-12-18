// Planeswalkers, Duet batch 19 (HANDOFF-planeswalkers.md): Ajani Unrelenting, Ajani Outland Chaperone, Ajani Valiant
// Protector, Ajani Wise Counselor, Angrath Minotaur Pirate, Ashiok Sculptor of Fears, Basri Devoted Paladin, Chandra Bold
// Pyromancer. The walkers are written out here; the other cards come from the card fixture.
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
  ["Ajani Unrelenting","{4}{R}{R}","Legendary Planeswalker — Ajani","Whenever you activate a loyalty ability, create a 2/2 colorless Wizard Soldier creature token named Cadet.\n+1: Creatures you control get +1/+0 and gain haste until end of turn.\n−2: Discard your hand, then draw a card for each creature you control.\n−3: Ajani deals 4 damage to each creature except for tokens you control.","5"],
  ["Ajani, Outland Chaperone","{1}{W}{W}","Legendary Planeswalker — Ajani","+1: Create a 1/1 green and white Kithkin creature token.\n−2: Ajani deals 4 damage to target tapped creature.\n−8: Look at the top X cards of your library, where X is your life total. You may put any number of nonland permanent cards with mana value 3 or less from among them onto the battlefield. Then shuffle.","3"],
  ["Ajani, Valiant Protector","{4}{G}{W}","Legendary Planeswalker — Ajani","+2: Put two +1/+1 counters on up to one target creature.\n+1: Reveal cards from the top of your library until you reveal a creature card. Put that card into your hand and the rest on the bottom of your library in a random order.\n−11: Put X +1/+1 counters on target creature, where X is your life total. That creature gains trample until end of turn.","4"],
  ["Ajani, Wise Counselor","{3}{W}{W}","Legendary Planeswalker — Ajani","+2: You gain 1 life for each creature you control.\n−3: Creatures you control get +2/+2 until end of turn.\n−9: Put X +1/+1 counters on target creature, where X is your life total.","5"],
  ["Angrath, Minotaur Pirate","{4}{B}{R}","Legendary Planeswalker — Angrath","+2: Angrath deals 1 damage to target opponent or planeswalker and each creature that player or that planeswalker's controller controls.\n−3: Return target Pirate card from your graveyard to the battlefield.\n−11: Destroy all creatures target opponent controls. Angrath deals damage to that player equal to their total power.","5"],
  ["Ashiok, Sculptor of Fears","{4}{U}{B}","Legendary Planeswalker — Ashiok","+2: Draw a card. Each player mills two cards.\n−5: Put target creature card from a graveyard onto the battlefield under your control.\n−11: Gain control of all creatures target opponent controls.","4"],
  ["Basri, Devoted Paladin","{4}{W}{W}","Legendary Planeswalker — Basri","+1: Put a +1/+1 counter on up to one target creature. It gains vigilance until end of turn.\n−1: Whenever a creature attacks this turn, put a +1/+1 counter on it.\n−6: Creatures you control get +2/+2 and gain flying until end of turn.","4"],
  ["Chandra, Bold Pyromancer","{4}{R}{R}","Legendary Planeswalker — Chandra","+1: Add {R}{R}. Chandra deals 2 damage to target player.\n−3: Chandra deals 3 damage to target creature or planeswalker.\n−7: Chandra deals 10 damage to target player and each creature and planeswalker they control.","5"],
];
const db = new CardDB(buildIndex([...oracleFixture(), ...WALKERS.map(scryCard)]));
const T = table({ ...Object.fromEntries(WALKERS.map((r) => [r[0], 1])), 'Grizzly Bears': 4, 'Llanowar Elves': 2, 'Hill Giant': 5, Ornithopter: 2, 'Brineborn Cutthroat': 1, 'Serra Angel': 4, Shock: 2, Forest: 6, Island: 6, Mountain: 6, Plains: 6, Swamp: 4 }, db);
const { playing, obj, put, resolveAll, zone, choiceOf, cast, lands, throwsGame } = T;
// this player's tokens with that name (uids)
const tokens = (g, pid, name) => g.zones.battlefield.filter((u) => obj(g, u).controller === pid && obj(g, u).token && (!name || new RegExp(name).test(obj(g, u).token.name)));
const walker = (g, me, name, loyalty, face = 0) => { const u = put(g, me, name); obj(g, u).face = face; obj(g, u).counters.loyalty = loyalty; return u; };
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
const toZone = (g, pid, name, z) => { const u = T.toHand(g, pid, name); g.act(pid, { type: 'move', uid: u, to: z }); return zone(g, pid, z).findLast((v) => obj(g, v).card === T.ref(name)); };
const toTop = (g, pid, name) => { const lib = zone(g, pid, 'library'); const u = lib.find((v) => obj(g, v).card === T.ref(name)) ?? (() => { g.act(pid, { type: 'move', uid: T.toHand(g, pid, name), to: 'library' }); return lib.find((v) => obj(g, v).card === T.ref(name)); })(); lib.splice(lib.indexOf(u), 1); lib.unshift(u); return u; };
const peekDone = (g, pid) => { const pk = g.playerById(pid).peek; assert.ok(pk, 'a look is open'); g.act(pid, { type: 'peekDone', top: pk.uids }); resolveAll(g); };
// a trigger or effect that asks: the first option matching the picker, else the first
const pick = (fn) => (o) => [(o.find(fn) || o[0]).value];
const answerAll = (g, pid, fn = () => true) => { for (let i = 0; i < 8 && choiceOf(g, pid); i++) answer(g, pid, pick(fn)); };

const onBattlefield = (g, pid, name) => g.zones.battlefield.filter((u) => obj(g, u).controller === pid && obj(g, u).card === T.ref(name));

test('Duet batch 19: every loyalty ability is scripted', () => {
  for (const [name] of WALKERS) assert.equal(scriptStatus(db.named(name)), 'full', name);
});

test('Ajani Unrelenting: each loyalty ability makes a Cadet; +1 pumps with haste; −2 wheels by creatures; −3 spares your tokens', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const j = walker(g, a.id, 'Ajani Unrelenting', 5);
  const bear = put(g, a.id, 'Grizzly Bears');
  use(g, a.id, j, 1); settle(g);
  const cadets = () => tokens(g, a.id, 'Cadet');
  assert.equal(cadets().length, 1, 'a Cadet');
  assert.deepEqual(pt(g, bear), [3, 2]);
  assert.ok(kw(g, bear, 'haste'));
  const creatures = g.zones.battlefield.filter((u) => obj(g, u).controller === a.id && characteristics(g, obj(g, u)).creature).length;
  use(g, a.id, j, -2); settle(g);
  assert.equal(cadets().length, 2);
  assert.equal(hand(g, a), creatures + 1, 'the hand went, then a card per creature (the new Cadet counts)');
  obj(g, j).counters.loyalty = 5;
  const giant = put(g, b.id, 'Hill Giant');
  use(g, a.id, j, -3); settle(g);
  assert.ok(!onField(g, giant) && !onField(g, bear), 'nontoken creatures took 4');
  assert.equal(cadets().length, 3, 'tokens you control are spared (and a third Cadet came first)');
});

test('Ajani, Outland Chaperone: +1 Kithkin; −2 burns a tapped creature; −8 puts cheap permanents in from the top X', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const j = walker(g, a.id, 'Ajani, Outland Chaperone', 3);
  use(g, a.id, j, 1);
  assert.equal(tokens(g, a.id, 'Kithkin').length, 1);
  const giant = put(g, b.id, 'Hill Giant');
  obj(g, giant).tapped = true;
  use(g, a.id, j, -2, { targets: [giant] });
  assert.ok(!onField(g, giant));
  obj(g, j).counters.loyalty = 8;
  g.playerById(a.id).life = 4;
  for (const n of ['Hill Giant', 'Island', 'Grizzly Bears', 'Ornithopter']) toTop(g, a.id, n);
  use(g, a.id, j, -8);
  const c = choiceOf(g, a.id);
  assert.ok(c, 'the pick');
  assert.deepEqual(c.options.map((o) => o.card).sort(), [T.ref('Ornithopter'), T.ref('Grizzly Bears')].sort(), 'nonland permanents with mana value 3 or less only');
  answer(g, a.id, (o) => o.map((x) => x.value));
  assert.equal(onBattlefield(g, a.id, 'Ornithopter').length, 1);
  assert.equal(onBattlefield(g, a.id, 'Grizzly Bears').length, 1);
});

test('Ajani, Valiant Protector: +2 two counters; +1 reveals to a creature; −11 counters by life and trample', () => {
  const { g, a } = playing();
  toMain(g, a.id);
  const j = walker(g, a.id, 'Ajani, Valiant Protector', 4);
  const bear = put(g, a.id, 'Grizzly Bears');
  use(g, a.id, j, 2, { targets: [bear] });
  assert.equal(obj(g, bear).counters['+1/+1'], 2);
  toTop(g, a.id, 'Hill Giant'); toTop(g, a.id, 'Island');
  const lib = zone(g, a.id, 'library').length;
  use(g, a.id, j, 1);
  assert.equal(named(g, a.id, 'hand', 'Hill Giant').length >= 1, true);
  assert.equal(zone(g, a.id, 'library').length, lib - 1);
  assert.equal(obj(g, zone(g, a.id, 'library').at(-1)).card, T.ref('Island'), 'the Island went to the bottom');
  obj(g, j).counters.loyalty = 11;
  g.playerById(a.id).life = 7;
  use(g, a.id, j, -11, { targets: [bear] });
  assert.equal(obj(g, bear).counters['+1/+1'], 9);
  assert.ok(kw(g, bear, 'trample'));
});

test('Ajani, Wise Counselor: +2 gains per creature; −3 +2/+2; −9 counters by life', () => {
  const { g, a } = playing();
  toMain(g, a.id);
  const j = walker(g, a.id, 'Ajani, Wise Counselor', 5);
  const bear = put(g, a.id, 'Grizzly Bears'); put(g, a.id, 'Llanowar Elves');
  const l = life(g, a);
  use(g, a.id, j, 2);
  assert.equal(life(g, a), l + 2);
  use(g, a.id, j, -3);
  assert.deepEqual(pt(g, bear), [4, 4]);
  obj(g, j).counters.loyalty = 9;
  g.playerById(a.id).life = 6;
  use(g, a.id, j, -9, { targets: [bear] });
  assert.equal(obj(g, bear).counters['+1/+1'], 6);
});

test('Angrath, Minotaur Pirate: +2 pings a player or walker and their creatures; −3 returns a Pirate; −11 wipes and burns', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const r = walker(g, a.id, 'Angrath, Minotaur Pirate', 5);
  const elves = put(g, b.id, 'Llanowar Elves');
  const mine = put(g, a.id, 'Llanowar Elves');
  const l = life(g, b);
  use(g, a.id, r, 2, { targets: [b.id] });
  assert.equal(life(g, b), l - 1);
  assert.ok(!onField(g, elves) && onField(g, mine), 'only that player’s creatures');
  const theirs = walker(g, b.id, 'Ajani, Wise Counselor', 5);
  const bear = put(g, b.id, 'Grizzly Bears');
  use(g, a.id, r, 2, { targets: [theirs] });
  assert.equal(loyalty(g, theirs), 4);
  assert.equal(obj(g, bear).damage, 1);
  assert.equal(life(g, b), l - 1, 'the walker, not the player');
  const pirate = toZone(g, a.id, 'Brineborn Cutthroat', 'graveyard');
  use(g, a.id, r, -3, { targets: [pirate] });
  assert.equal(onBattlefield(g, a.id, 'Brineborn Cutthroat').length, 1);
  obj(g, r).counters.loyalty = 11;
  put(g, b.id, 'Hill Giant');
  const lb = life(g, b);
  use(g, a.id, r, -11, { targets: [b.id] });
  assert.equal(g.zones.battlefield.filter((u) => obj(g, u).controller === b.id && characteristics(g, obj(g, u)).creature).length, 0);
  assert.equal(lb - life(g, b), 5, 'the Bears and the Giant: 2 + 3 power');
});

test('Ashiok, Sculptor of Fears: +2 draws and everyone mills two; −5 takes a creature from any graveyard; −11 steals them all', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const k = walker(g, a.id, 'Ashiok, Sculptor of Fears', 4);
  const [ha, ya, yb] = [hand(g, a), zone(g, a.id, 'graveyard').length, zone(g, b.id, 'graveyard').length];
  use(g, a.id, k, 2);
  assert.equal(hand(g, a), ha + 1);
  assert.equal(zone(g, a.id, 'graveyard').length, ya + 2);
  assert.equal(zone(g, b.id, 'graveyard').length, yb + 2);
  const dead = toZone(g, b.id, 'Hill Giant', 'graveyard');
  obj(g, k).counters.loyalty = 6;
  use(g, a.id, k, -5, { targets: [dead] });
  assert.equal(onBattlefield(g, a.id, 'Hill Giant').length, 1, 'under your control');
  obj(g, k).counters.loyalty = 11;
  put(g, b.id, 'Grizzly Bears'); put(g, b.id, 'Serra Angel');
  use(g, a.id, k, -11, { targets: [b.id] });
  assert.equal(onBattlefield(g, a.id, 'Grizzly Bears').length, 1);
  assert.equal(onBattlefield(g, a.id, 'Serra Angel').length, 1);
});

test('Basri, Devoted Paladin: +1 counter and vigilance; −1 attackers this turn get counters; −6 +2/+2 and flying', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const s = walker(g, a.id, 'Basri, Devoted Paladin', 6);
  const bear = put(g, a.id, 'Grizzly Bears');
  use(g, a.id, s, 1, { targets: [bear] });
  assert.equal(obj(g, bear).counters['+1/+1'], 1);
  assert.ok(kw(g, bear, 'vigilance'));
  use(g, a.id, s, -6);
  assert.deepEqual(pt(g, bear), [5, 5]);
  assert.ok(kw(g, bear, 'flying'));
  obj(g, s).counters.loyalty = 4;
  use(g, a.id, s, -1);
  toStep(g, a.id, 'attackers');
  g.act(a.id, { type: 'attack', uid: bear, target: b.id });
  g.act(a.id, { type: 'declareAttackers' }); resolveAll(g); settle(g);
  assert.equal(obj(g, bear).counters['+1/+1'], 2, 'it attacked this turn');
});

test('Chandra, Bold Pyromancer: +1 adds {R}{R} and burns a player; −3 three to a creature; −7 ten to a player and all theirs', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const c = walker(g, a.id, 'Chandra, Bold Pyromancer', 7);
  const l = life(g, b);
  use(g, a.id, c, 1, { targets: [b.id] });
  assert.equal(life(g, b), l - 2);
  assert.equal(g.playerById(a.id).manaPool.R, 2);
  const giant = put(g, b.id, 'Hill Giant');
  use(g, a.id, c, -3, { targets: [giant] });
  assert.ok(!onField(g, giant));
  obj(g, c).counters.loyalty = 7;
  const angel = put(g, b.id, 'Serra Angel');
  const w = walker(g, b.id, 'Ajani, Wise Counselor', 5);
  const mine = put(g, a.id, 'Grizzly Bears');
  const lb = life(g, b);
  use(g, a.id, c, -7, { targets: [b.id] });
  assert.equal(lb - life(g, b), 10);
  assert.ok(!onField(g, angel) && !onField(g, w), 'their creature and planeswalker');
  assert.ok(onField(g, mine), 'not yours');
});
