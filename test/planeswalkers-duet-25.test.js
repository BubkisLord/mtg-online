// Planeswalkers, Duet batch 25: Wrenn and Six, Garruk the Slayer, Chandra Pride of Avishkar, Nissa Pride of Zendikar,
// Ugin Eye of the Storms, Tezzeret Cruel Machinist, Minsc & Boo Timeless Heroes, Dakkon Shadow Slayer.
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
  ["Wrenn and Six","{R}{G}","Legendary Planeswalker — Wrenn","+1: Return up to one target land card from your graveyard to your hand.\n−1: Wrenn and Six deals 1 damage to any target.\n−7: You get an emblem with \"Instant and sorcery cards in your graveyard have retrace.\" (You may cast instant and sorcery cards from your graveyard by discarding a land card in addition to paying their other costs.)","3"],
  ["Garruk the Slayer","{2}{G}{G}","Legendary Planeswalker — Garruk","0: Put a 2/2 green Wolf creature token onto the battlefield.\n+4: Target Wolf creature gets +1/+0 and gains deathtouch until end of turn.\n−10: Destroy target creature. Put loyalty counters on Garruk the Slayer equal to that creature's toughness.\n−25: Destroy all creatures Garruk the Slayer doesn't control.","20"],
  ["Chandra, Pride of Avishkar","{3}{R}{R}","Legendary Planeswalker — Chandra","Gruulfriends — Chandra, Pride of Avishkar can be your commander. If she is, a Nissa card can also be your commander.\n+1: Create a 3/1 red Elemental creature token, then Elementals you control gain haste until end of turn.\n−2: Chandra deals 3 damage to target creature or planeswalker.\n−7: You get an emblem with \"Once during each of your turns, you may cast a spell without paying its mana cost.\"","4"],
  ["Nissa, Pride of Zendikar","{1}{G}{G}","Legendary Planeswalker — Nissa","Gruulfriends — Nissa, Pride of Zendikar can be your commander. If she is, a Chandra card can also be your commander.\n+1: Add one mana of any color.\n−1: Create a 2/2 green Elemental creature token.\n−X: Put X +1/+1 counters on each Elemental you control and X loyalty counters on each Chandra planeswalker you control.","3"],
  ["Ugin, Eye of the Storms","{7}","Legendary Planeswalker — Ugin","When you cast this spell, exile up to one target permanent that's one or more colors.\nWhenever you cast a colorless spell, exile up to one target permanent that's one or more colors.\n+2: You gain 3 life and draw a card.\n0: Add {C}{C}{C}.\n−11: Search your library for any number of colorless nonland cards, exile them, then shuffle. Until end of turn, you may cast those cards without paying their mana costs.","7"],
  ["Tezzeret, Cruel Machinist","{4}{U}{U}","Legendary Planeswalker — Tezzeret","+1: Draw a card.\n0: Until your next turn, target artifact you control becomes a 5/5 creature in addition to its other types.\n−7: Put any number of cards from your hand onto the battlefield face down. They're 5/5 artifact creatures.","4"],
  ["Minsc & Boo, Timeless Heroes","{2}{R}{G}","Legendary Planeswalker — Minsc","When Minsc & Boo enters and at the beginning of your upkeep, you may create Boo, a legendary 1/1 red Hamster creature token with trample and haste.\n+1: Put three +1/+1 counters on up to one target creature with trample or haste.\n−2: Sacrifice a creature. When you do, Minsc & Boo deals X damage to any target, where X is that creature's power. If the sacrificed creature was a Hamster, draw X cards.\nMinsc & Boo, Timeless Heroes can be your commander.","3"],
  ["Dakkon, Shadow Slayer","{W}{U}{B}","Legendary Planeswalker — Dakkon","Dakkon enters with a number of loyalty counters on him equal to the number of lands you control.\n+1: Surveil 2.\n−3: Exile target creature.\n−6: You may put an artifact card from your hand or graveyard onto the battlefield.","0"],
];
const db = new CardDB(buildIndex([...oracleFixture(), ...WALKERS.map(scryCard)]));
const T = table({ ...Object.fromEntries(WALKERS.map((r) => [r[0], 1])), Divination: 2, 'Grizzly Bears': 4, 'Hill Giant': 5, 'Mind Stone': 2, Ornithopter: 2, 'Serra Angel': 4, Shock: 4, Forest: 8, Island: 6, Mountain: 6, Plains: 6, Swamp: 4 }, db);
const { playing, obj, put, resolveAll, zone, choiceOf, cast, lands, throwsGame } = T;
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

const answerAll = (g, pid, fn = () => true) => { for (let i = 0; i < 8 && choiceOf(g, pid); i++) answer(g, pid, pick(fn)); };
const extraTurn = (g, me) => {
  const turn = g.turn.number;
  for (let i = 0; i < 20 && g.turn.number === turn; i++) {
    if (choiceOf(g, me)) answer(g, me, (o) => [o[0].value]);
    else { for (const u of zone(g, me, 'hand').slice(7)) g.act(me, { type: 'move', uid: u, to: 'library' }); g.act(me, { type: 'nextStep' }); }
    resolveAll(g);
  }
  return turn;
};



test('Duet batch 25: every loyalty ability is scripted', () => {
  for (const [name] of WALKERS) assert.equal(scriptStatus(db.named(name)), 'full', name);
});

test('Wrenn and Six: +1 returns a land card, −1 pings, −7 emblem gives instants and sorceries in my graveyard retrace', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const w = walker(g, a.id, 'Wrenn and Six', 20);
  const f = T.toHand(g, a.id, 'Forest');
  g.act(a.id, { type: 'move', uid: f, to: 'graveyard' });
  const inYard = named(g, a.id, 'graveyard', 'Forest')[0];
  const n = named(g, a.id, 'hand', 'Forest').length;
  use(g, a.id, w, 1, { targets: [inYard] });
  assert.equal(named(g, a.id, 'hand', 'Forest').length, n + 1);
  const l = life(g, b);
  use(g, a.id, w, -1, { targets: [b.id] });
  assert.equal(life(g, b), l - 1);
  const sh = T.toHand(g, a.id, 'Shock');
  g.act(a.id, { type: 'move', uid: sh, to: 'graveyard' });
  const shock = named(g, a.id, 'graveyard', 'Shock')[0];
  assert.ok(!g.stateFor(a.id).mana.castable[shock]?.[0]?.alts?.some((x) => x.alt === 'retrace'), 'no retrace before the emblem');
  use(g, a.id, w, -7);
  lands(g, a.id, 'Mountain');
  const land = named(g, a.id, 'hand', 'Forest')[0];
  g.act(a.id, { type: 'cast', uid: shock, alt: 'retrace', discard: land, targets: [b.id] }); settle(g);
  assert.equal(life(g, b), l - 3, 'Shock cast from the graveyard');
  assert.ok(named(g, a.id, 'graveyard', 'Shock').length >= 1, 'back in the graveyard');
});

test('Garruk the Slayer: 0 Wolf, +4 Wolf gets deathtouch, −10 destroys and adds its toughness, −25 destroys theirs', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const gk = walker(g, a.id, 'Garruk the Slayer', 40);
  use(g, a.id, gk, 0);
  const [wolf] = tokens(g, a.id, 'Wolf');
  assert.deepEqual(pt(g, wolf), [2, 2]);
  use(g, a.id, gk, 4, { targets: [wolf] });
  assert.deepEqual(pt(g, wolf), [3, 2]);
  assert.ok(kw(g, wolf, 'deathtouch'));
  const angel = put(g, b.id, 'Serra Angel');
  const before = loyalty(g, gk);
  use(g, a.id, gk, -10, { targets: [angel] });
  assert.equal(onField(g, angel), false);
  assert.equal(loyalty(g, gk), before - 10 + 4);
  const giant = put(g, b.id, 'Hill Giant');
  obj(g, gk).counters.loyalty = 30;
  use(g, a.id, gk, -25);
  assert.equal(onField(g, giant), false);
  assert.equal(onField(g, wolf), true, 'mine stay');
});

test('Chandra, Pride of Avishkar: +1 hasty Elemental, −2 three damage, −7 one free spell each of my turns', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const c = walker(g, a.id, 'Chandra, Pride of Avishkar', 20);
  use(g, a.id, c, 1);
  const [el] = tokens(g, a.id, 'Elemental');
  assert.deepEqual(pt(g, el), [3, 1]);
  assert.ok(kw(g, el, 'haste'));
  const bear = put(g, b.id, 'Grizzly Bears');
  use(g, a.id, c, -2, { targets: [bear] });
  assert.equal(onField(g, bear), false);
  use(g, a.id, c, -7);
  cast(g, a.id, 'Hill Giant', { alt: 'free' }); settle(g);
  assert.ok(g.zones.battlefield.some((u) => obj(g, u).card === T.ref('Hill Giant')), 'free once');
  throwsGame(() => cast(g, a.id, 'Grizzly Bears', { alt: 'free' }), /cost|free/i);
});

test('Nissa, Pride of Zendikar: +1 adds a mana, −1 Elemental, −X grows Elementals and Chandras', () => {
  const { g, a } = playing();
  toMain(g, a.id);
  const n = walker(g, a.id, 'Nissa, Pride of Zendikar', 20);
  use(g, a.id, n, 1);
  answerAll(g, a.id, (x) => x.value === 'G' || /G/.test(String(x.value)));
  assert.equal(Object.values(g.playerById(a.id).manaPool).reduce((s, v) => s + (typeof v === 'number' ? v : 0), 0), 1, 'one mana added');
  use(g, a.id, n, -1);
  const [el] = tokens(g, a.id, 'Elemental');
  assert.deepEqual(pt(g, el), [2, 2]);
  const ch = walker(g, a.id, 'Chandra, Pride of Avishkar', 4);
  delete obj(g, n).loyaltyTurn;
  const a2 = (g.stateFor(a.id).mana.abilities[n] || []).find((x) => x.loyalty === '−X');
  assert.ok(a2 && !a2.manual);
  g.act(a.id, { type: 'activate', uid: n, index: a2.index, x: 3 }); resolveAll(g);
  assert.deepEqual(pt(g, el), [5, 5]);
  assert.equal(loyalty(g, ch), 7);
});

test('Ugin, Eye of the Storms: casting it and colorless spells exile colored permanents, +2, 0 adds CCC, −11 casts colorless cards free', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const bear = put(g, b.id, 'Grizzly Bears'), angel = put(g, b.id, 'Serra Angel');
  lands(g, a.id, 'Island', 'Island', 'Island', 'Island', 'Mountain', 'Mountain', 'Mountain');
  cast(g, a.id, 'Ugin, Eye of the Storms'); syncStack(g);
  answerAll(g, a.id, (x) => x.value === bear);
  settle(g);
  assert.equal(onField(g, bear), false);
  assert.ok(g.zones.exile.some((v) => obj(g, v).card === T.ref('Grizzly Bears')));
  const u = g.zones.battlefield.find((v) => obj(g, v).card === T.ref('Ugin, Eye of the Storms'));
  assert.ok(u);
  cast(g, a.id, 'Ornithopter', { targets: [] }); syncStack(g);
  answerAll(g, a.id, (x) => x.value === angel);
  settle(g);
  assert.equal(onField(g, angel), false, 'a colorless spell exiles too');
  obj(g, u).counters.loyalty = 20;
  const l = life(g, a), h = hand(g, a);
  use(g, a.id, u, 2);
  assert.equal(life(g, a), l + 3);
  assert.equal(hand(g, a), h + 1);
  use(g, a.id, u, 0);
  assert.equal(g.playerById(a.id).manaPool.C, 3);
  for (const v of named(g, a.id, 'hand', 'Mind Stone')) g.act(a.id, { type: 'move', uid: v, to: 'library' });
  use(g, a.id, u, -11);
  answer(g, a.id, (o) => o.filter((x) => x.label === 'Mind Stone').map((x) => x.value));
  const ex = g.zones.exile.filter((v) => obj(g, v).card === T.ref('Mind Stone'));
  assert.equal(ex.length, 2);
  assert.ok(ex.every((v) => obj(g, v).playableBy?.free));
});

test('Tezzeret, Cruel Machinist: +1 draws, 0 makes an artifact a 5/5 until my next turn, −7 puts cards face down as 5/5 artifact creatures', () => {
  const { g, a } = playing();
  toMain(g, a.id);
  const t = walker(g, a.id, 'Tezzeret, Cruel Machinist', 20);
  const h = hand(g, a);
  use(g, a.id, t, 1);
  assert.equal(hand(g, a), h + 1);
  const stone = put(g, a.id, 'Mind Stone');
  use(g, a.id, t, 0, { targets: [stone] });
  assert.deepEqual(pt(g, stone), [5, 5]);
  endTurn(g);
  assert.deepEqual(pt(g, stone), [5, 5], 'through their turn');
  endTurn(g);
  assert.equal(characteristics(g, obj(g, stone)).creature, false, 'back to an artifact');
  toMain(g, a.id);
  const two = zone(g, a.id, 'hand').slice(0, 2);
  use(g, a.id, t, -7);
  answer(g, a.id, (o) => o.filter((x) => two.includes(x.value)).map((x) => x.value));
  const down = g.zones.battlefield.filter((v) => obj(g, v).faceDown && obj(g, v).controller === a.id);
  assert.equal(down.length, 2);
  for (const v of down) { const c = characteristics(g, obj(g, v)); assert.deepEqual([c.power, c.toughness], [5, 5]); assert.match(c.type, /Artifact/); }
});

test('Minsc & Boo: Boo on entering and each upkeep, +1 grows a trampler or haster, −2 flings a creature (and draws for a Hamster)', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  lands(g, a.id, 'Mountain', 'Forest', 'Forest', 'Forest');
  cast(g, a.id, 'Minsc & Boo, Timeless Heroes'); settle(g);
  answerAll(g, a.id, (x) => /yes|create|Boo/i.test(String(x.label ?? x.value)));
  settle(g);
  const [boo] = tokens(g, a.id, 'Boo');
  assert.ok(boo, 'Boo');
  assert.ok(kw(g, boo, 'trample') && kw(g, boo, 'haste'));
  const m = g.zones.battlefield.find((v) => obj(g, v).card === T.ref('Minsc & Boo, Timeless Heroes'));
  obj(g, m).counters.loyalty = 20;
  const bear = put(g, a.id, 'Grizzly Bears');
  assert.equal(ab(g, a.id, m, 1) && true, true);
  use(g, a.id, m, 1, { targets: [boo] });
  assert.deepEqual(pt(g, boo), [4, 4]);
  const l = life(g, b), h = hand(g, a);
  use(g, a.id, m, -2, { targets: [b.id] });
  answer(g, a.id, (o) => [o.find((x) => x.value === boo).value]);
  assert.equal(life(g, b), l - 4);
  assert.equal(hand(g, a), h + 4, 'Boo is a Hamster: draw four');
  const h2 = hand(g, a), l2 = life(g, b);
  use(g, a.id, m, -2, { targets: [b.id] });
  answer(g, a.id, (o) => [o.find((x) => x.value === bear).value]);
  assert.equal(life(g, b), l2 - 2);
  assert.equal(hand(g, a), h2, 'no draw for a Bear');
  for (const v of zone(g, a.id, 'hand').slice(5)) g.act(a.id, { type: 'move', uid: v, to: 'library' });
  endTurn(g); endTurn(g);
  answerAll(g, a.id, (x) => /yes|create|Boo/i.test(String(x.label ?? x.value)));
  settle(g);
  assert.equal(tokens(g, a.id, 'Boo').length, 1, 'a new Boo at my upkeep');
});

test('Dakkon, Shadow Slayer: enters with loyalty per land, +1 surveils, −3 exiles, −6 puts an artifact from hand or graveyard', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  for (const n of ['Plains', 'Island', 'Swamp', 'Plains']) put(g, a.id, n);
  lands(g, a.id, 'Plains', 'Island', 'Swamp');
  cast(g, a.id, 'Dakkon, Shadow Slayer'); settle(g);
  const d = g.zones.battlefield.find((v) => obj(g, v).card === T.ref('Dakkon, Shadow Slayer'));
  assert.ok(d, 'Dakkon survives');
  assert.equal(loyalty(g, d), 7, 'seven lands');
  obj(g, d).counters.loyalty = 20;
  const ms = T.toHand(g, a.id, 'Mind Stone');
  const lib = zone(g, a.id, 'library').length;
  use(g, a.id, d, 1);
  const peek = g.playerById(a.id).peek;
  assert.ok(peek && peek.uids.length === 2, 'surveil 2');
  g.act(a.id, { type: 'peekDone', graveyard: peek.uids }); resolveAll(g);
  assert.equal(zone(g, a.id, 'library').length, lib - 2);
  const angel = put(g, b.id, 'Serra Angel');
  use(g, a.id, d, -3, { targets: [angel] });
  assert.equal(onField(g, angel), false);
  g.act(a.id, { type: 'move', uid: ms, to: 'graveyard' });
  use(g, a.id, d, -6);
  answer(g, a.id, (o) => [o.find((x) => /Mind Stone \(graveyard\)/.test(x.label)).value]);
  assert.ok(g.zones.battlefield.some((v) => obj(g, v).card === T.ref('Mind Stone') && obj(g, v).controller === a.id));
});
