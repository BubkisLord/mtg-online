// Planeswalkers, Duet batch 21 (HANDOFF-planeswalkers.md): Elspeth Storm Slayer, Elspeth Undaunted Hero, Garruk Curse
// Breaker, Garruk Veiled Butcher, Gideon Martial Paragon, Gideon the Oathsworn, Jace Ingenious Mind-Mage, Liliana Death Mage.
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
  ["Elspeth, Storm Slayer","{3}{W}{W}","Legendary Planeswalker — Elspeth","If one or more tokens would be created under your control, twice that many of those tokens are created instead.\n+1: Create a 1/1 white Soldier creature token.\n0: Put a +1/+1 counter on each creature you control. Those creatures gain flying until your next turn.\n−3: Destroy target creature an opponent controls with mana value 3 or greater.","5"],
  ["Elspeth, Undaunted Hero","{2}{W}{W}{W}","Legendary Planeswalker — Elspeth","+2: Put a +1/+1 counter on each of up to two target creatures.\n−2: Search your library and/or graveyard for a card named Sunlit Hoplite and put it onto the battlefield. If you search your library this way, shuffle.\n−8: Until end of turn, creatures you control gain flying and get +X/+X, where X is your devotion to white.","5"],
  ["Garruk, Curse Breaker","{3}{G}{G}","Legendary Planeswalker — Garruk","Whenever a creature you control with power 4 or greater enters, draw a card.\n+2: Untap up to two target lands.\n−3: Create a 4/4 green Beast creature token with trample.\n−4: Until your next turn, whenever one or more creatures attack one of your opponents, those creatures get +2/+2 and gain trample until end of turn.","5"],
  ["Garruk, Veiled Butcher","{3}{B}{B}","Legendary Planeswalker — Garruk","If a creature an opponent controls would die, exile it instead.\n+2: Up to one target creature gets -4/-1 until your next turn.\n−2: Each player sacrifices a creature of their choice. If you sacrificed a creature this way, create a 4/4 green Beast creature token with trample.\n−3: Each opponent discards two cards. For each opponent who didn't discard two nonland cards this way, you draw a card.","5"],
  ["Gideon, Martial Paragon","{4}{W}","Legendary Planeswalker — Gideon","+2: Untap all creatures you control. Those creatures get +1/+1 until end of turn.\n0: Until end of turn, Gideon becomes a 5/5 Human Soldier creature with indestructible that's still a planeswalker. Prevent all damage that would be dealt to him this turn.\n−10: Creatures you control get +2/+2 until end of turn. Tap all creatures your opponents control.","5"],
  ["Gideon, the Oathsworn","{4}{W}{W}","Legendary Planeswalker — Gideon","Whenever you attack with two or more non-Gideon creatures, put a +1/+1 counter on each of those creatures.\n+2: Until end of turn, Gideon becomes a 5/5 white Soldier creature that's still a planeswalker. Prevent all damage that would be dealt to him this turn. (He can't attack if he was cast this turn.)\n−9: Exile Gideon and each creature your opponents control.","4"],
  ["Jace, Ingenious Mind-Mage","{4}{U}{U}","Legendary Planeswalker — Jace","+1: Draw a card.\n+1: Untap all creatures you control.\n−9: Gain control of up to three target creatures.","5"],
  ["Liliana, Death Mage","{4}{B}{B}","Legendary Planeswalker — Liliana","+1: Return up to one target creature card from your graveyard to your hand.\n−3: Destroy target creature. Its controller loses 2 life.\n−7: Target opponent loses 2 life for each creature card in their graveyard.","4"],
];
// the card Elspeth, Undaunted Hero −2 fetches
const HOPLITE = ['Sunlit Hoplite', '{1}{W}', 'Creature — Human Soldier', 'During your turn, this creature has first strike.\nThis creature gets +1/+0 as long as you control an Elspeth planeswalker.', '1/1'];
const db = new CardDB(buildIndex([...oracleFixture(), ...WALKERS.map(scryCard), scryCard(HOPLITE, 50)]));
const T = table({ ...Object.fromEntries(WALKERS.map((r) => [r[0], 1])), 'Sunlit Hoplite': 1, 'Grizzly Bears': 4, 'Hill Giant': 5, Ornithopter: 2, 'Serra Angel': 4, Shock: 4, Forest: 6, Island: 6, Mountain: 6, Plains: 6, Swamp: 4 }, db);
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

test('Duet batch 21: every loyalty ability is scripted', () => {
  for (const [name] of WALKERS) assert.equal(scriptStatus(db.named(name)), 'full', name);
});

test('Elspeth, Storm Slayer: tokens are doubled; 0 counters and flying; −3 kills only mana value 3 or more', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const e = walker(g, a.id, 'Elspeth, Storm Slayer', 10);
  use(g, a.id, e, 1);
  assert.equal(tokens(g, a.id, 'Soldier').length, 2, 'two Soldiers');
  const bear = put(g, a.id, 'Grizzly Bears');
  use(g, a.id, e, 0);
  assert.equal(obj(g, bear).counters['+1/+1'], 1);
  assert.ok(kw(g, bear, 'flying'));
  endTurn(g);
  assert.ok(kw(g, bear, 'flying'), 'still flying on their turn');
  endTurn(g);
  assert.equal(kw(g, bear, 'flying'), false, 'gone on my next turn');
  toMain(g, a.id);
  const small = put(g, b.id, 'Grizzly Bears');
  throwsGame(() => { delete obj(g, e).loyaltyTurn; g.act(a.id, { type: 'activate', uid: e, index: ab(g, a.id, e, -3).index, targets: [small] }); });
  const giant = put(g, b.id, 'Hill Giant');
  use(g, a.id, e, -3, { targets: [giant] });
  assert.equal(onField(g, giant), false);
});

test('Elspeth, Undaunted Hero: +2 counters on two, −2 fetches Sunlit Hoplite, −8 pumps by devotion to white with flying', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const e = walker(g, a.id, 'Elspeth, Undaunted Hero', 20);
  const x = put(g, a.id, 'Grizzly Bears'), y = put(g, b.id, 'Grizzly Bears');
  use(g, a.id, e, 2, { targets: [x, y] });
  assert.equal(obj(g, x).counters['+1/+1'], 1);
  assert.equal(obj(g, y).counters['+1/+1'], 1);
  toTop(g, a.id, 'Sunlit Hoplite');
  use(g, a.id, e, -2);
  let hop = g.zones.battlefield.find((u) => obj(g, u).card === T.ref('Sunlit Hoplite'));
  assert.ok(hop, 'the Hoplite came from the library');
  // and from the graveyard
  g.act(a.id, { type: 'move', uid: hop, to: 'graveyard' });
  assert.equal(named(g, a.id, 'graveyard', 'Sunlit Hoplite').length, 1);
  use(g, a.id, e, -2);
  hop = g.zones.battlefield.find((u) => obj(g, u).card === T.ref('Sunlit Hoplite'));
  assert.ok(hop, 'the Hoplite came back from the graveyard');
  // −8: Elspeth {2}{W}{W}{W}, Serra Angel {3}{W}{W} and the Hoplite {1}{W}: devotion 6
  const angel = put(g, a.id, 'Serra Angel');
  use(g, a.id, e, -8);
  assert.deepEqual(pt(g, x), [9, 9]);
  assert.ok(kw(g, x, 'flying'));
  assert.equal(pt(g, y)[0], 3, 'only yours');
  assert.ok(onField(g, angel));
});

test('Garruk, Curse Breaker: draws on a big creature, +2 untaps lands, −3 Beast, −4 pumps attackers until your next turn', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const gk = walker(g, a.id, 'Garruk, Curse Breaker', 20);
  const n = hand(g, a);
  put(g, a.id, 'Grizzly Bears'); settle(g);
  assert.equal(hand(g, a), n, 'a 2/2 draws nothing');
  put(g, a.id, 'Serra Angel'); settle(g);
  assert.equal(hand(g, a), n + 1, 'a 4/4 draws');
  const f1 = put(g, a.id, 'Forest'), f2 = put(g, a.id, 'Forest');
  obj(g, f1).tapped = obj(g, f2).tapped = true;
  use(g, a.id, gk, 2, { targets: [f1, f2] });
  assert.equal(obj(g, f1).tapped, false);
  assert.equal(obj(g, f2).tapped, false);
  const h = hand(g, a);
  use(g, a.id, gk, -3);
  settle(g);
  const [beast] = tokens(g, a.id, 'Beast');
  assert.deepEqual(pt(g, beast), [4, 4]);
  assert.equal(hand(g, a), h + 1, 'the 4/4 Beast draws too');
  const bear = put(g, a.id, 'Grizzly Bears');
  obj(g, bear).summoningSick = false;
  use(g, a.id, gk, -4);
  attack(g, a.id, b.id, [bear]);
  assert.deepEqual(pt(g, bear), [4, 4]);
  assert.ok(kw(g, bear, 'trample'));
});

test('Garruk, Veiled Butcher: opponents’ creatures are exiled, +2 shrinks, −2 edict with a Beast, −3 discard or draw', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const gk = walker(g, a.id, 'Garruk, Veiled Butcher', 20);
  const giant = put(g, b.id, 'Hill Giant');
  use(g, a.id, gk, 2, { targets: [giant] });
  assert.deepEqual(pt(g, giant), [-1, 2]);
  const bear = put(g, b.id, 'Grizzly Bears');
  const mine = put(g, a.id, 'Grizzly Bears');
  use(g, a.id, gk, -2);
  for (let i = 0; i < 4 && (choiceOf(g, a.id) || choiceOf(g, b.id)); i++) { const p = choiceOf(g, a.id) ? a.id : b.id; answer(g, p, pick((x) => x.value === bear || x.value === mine)); }
  assert.equal(onField(g, mine), false);
  assert.equal(named(g, a.id, 'graveyard', 'Grizzly Bears').length >= 1, true, 'mine dies as usual');
  assert.equal(onField(g, bear), false);
  assert.ok(g.zones.exile.some((u) => obj(g, u).card === T.ref('Grizzly Bears') && obj(g, u).owner === b.id), 'theirs is exiled');
  assert.equal(tokens(g, a.id, 'Beast').length, 1);
  // −3: b discards two lands: a draws one
  for (const u of [...zone(g, b.id, 'hand')]) g.act(b.id, { type: 'move', uid: u, to: 'library' });
  T.toHand(g, b.id, 'Forest'); T.toHand(g, b.id, 'Island');
  const n = hand(g, a);
  use(g, a.id, gk, -3);
  for (let i = 0; i < 3 && choiceOf(g, b.id); i++) answer(g, b.id, (o) => o.map((x) => x.value).slice(0, 2));
  settle(g);
  assert.equal(hand(g, b), 0);
  assert.equal(hand(g, a), n + 1);
  // two nonland cards: no draw
  T.toHand(g, b.id, 'Shock'); T.toHand(g, b.id, 'Hill Giant');
  const m = hand(g, a);
  use(g, a.id, gk, -3);
  for (let i = 0; i < 3 && choiceOf(g, b.id); i++) answer(g, b.id, (o) => o.map((x) => x.value).slice(0, 2));
  settle(g);
  assert.equal(hand(g, a), m);
});

test('Gideon, Martial Paragon: +2 untaps and pumps, 0 becomes a 5/5, −10 pumps yours and taps theirs', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const gd = walker(g, a.id, 'Gideon, Martial Paragon', 20);
  const bear = put(g, a.id, 'Grizzly Bears');
  obj(g, bear).tapped = true;
  use(g, a.id, gd, 2);
  assert.equal(obj(g, bear).tapped, false);
  assert.deepEqual(pt(g, bear), [3, 3]);
  use(g, a.id, gd, 0);
  assert.equal(characteristics(g, obj(g, gd)).creature, true);
  assert.deepEqual(pt(g, gd), [5, 5]);
  assert.ok(kw(g, gd, 'indestructible'));
  const theirs = put(g, b.id, 'Hill Giant');
  use(g, a.id, gd, -10);
  assert.deepEqual(pt(g, bear), [5, 5]);
  assert.equal(obj(g, theirs).tapped, true);
});

test('Gideon, the Oathsworn: two non-Gideon attackers get counters; +2 makes a 5/5; −9 exiles him and their creatures', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const gd = walker(g, a.id, 'Gideon, the Oathsworn', 20);
  const x = put(g, a.id, 'Grizzly Bears'), y = put(g, a.id, 'Hill Giant');
  obj(g, x).summoningSick = obj(g, y).summoningSick = false;
  attack(g, a.id, b.id, [x, y]);
  assert.equal(obj(g, x).counters['+1/+1'], 1);
  assert.equal(obj(g, y).counters['+1/+1'], 1);
  g.act(b.id, { type: 'declareBlockers' }); resolveAll(g);
  endTurn(g); endTurn(g);
  toMain(g, a.id);
  attack(g, a.id, b.id, [x]);
  assert.equal(obj(g, x).counters['+1/+1'], 1, 'one attacker: no counter');
  g.act(b.id, { type: 'declareBlockers' }); resolveAll(g);
  endTurn(g); endTurn(g);
  toMain(g, a.id);
  use(g, a.id, gd, 2);
  assert.deepEqual(pt(g, gd), [5, 5]);
  assert.ok(characteristics(g, obj(g, gd)).colors.includes('W'));
  const theirs = put(g, b.id, 'Serra Angel');
  use(g, a.id, gd, -9);
  assert.equal(onField(g, gd), false);
  assert.equal(onField(g, theirs), false);
  assert.ok(onField(g, x), 'yours stay');
});

test('Jace, Ingenious Mind-Mage: +1 draws, +1 untaps yours, −9 takes up to three creatures', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const j = walker(g, a.id, 'Jace, Ingenious Mind-Mage', 20);
  const n = hand(g, a);
  use(g, a.id, j, 1);
  assert.equal(hand(g, a), n + 1);
  const bear = put(g, a.id, 'Grizzly Bears');
  obj(g, bear).tapped = true;
  use(g, a.id, j, 1, {}, 1);
  assert.equal(obj(g, bear).tapped, false);
  const t = [put(g, b.id, 'Grizzly Bears'), put(g, b.id, 'Hill Giant'), put(g, b.id, 'Serra Angel')];
  use(g, a.id, j, -9, { targets: t });
  for (const u of t) assert.equal(obj(g, u).controller, a.id);
  endTurn(g);
  for (const u of t) assert.equal(obj(g, u).controller, a.id, 'for good');
});

test('Liliana, Death Mage: +1 returns a creature card, −3 destroys and drains 2, −7 drains per creature card', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const l = walker(g, a.id, 'Liliana, Death Mage', 20);
  const dead = put(g, a.id, 'Hill Giant');
  g.act(a.id, { type: 'move', uid: dead, to: 'graveyard' });
  const card = named(g, a.id, 'graveyard', 'Hill Giant')[0];
  const n = hand(g, a);
  use(g, a.id, l, 1, { targets: [card] });
  assert.equal(hand(g, a), n + 1);
  const bear = put(g, b.id, 'Grizzly Bears');
  const lb = life(g, b);
  use(g, a.id, l, -3, { targets: [bear] });
  assert.equal(onField(g, bear), false);
  assert.equal(life(g, b), lb - 2);
  const gy = zone(g, b.id, 'graveyard').filter((u) => /Creature/.test(characteristics(g, obj(g, u)).type)).length;
  assert.ok(gy >= 1);
  use(g, a.id, l, -7, { targets: [b.id] });
  assert.equal(life(g, b), lb - 2 - 2 * gy);
});
