// Planeswalkers, Duet batch 27: Saheeli Poet's Muse, Huatli Inventor's Inspiration, Inzerva Master of Insights, Jace (token),
// Elminster, Mr. Monopoly On the Go, Tasha Unholy Archmage. The walkers are written out here; the other cards come from the card fixture.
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
  ["Saheeli, Poet's Muse","{1}{U}{R}","Legendary Planeswalker — Saheeli","Dinobots — Saheeli, Poet's Muse can be your commander. If she is, a Huatli card can also be your commander.\n+1: Create a blue Note artifact token with \"When this token leaves the battlefield, put two loyalty counters on a Huatli planeswalker you control.\"\n−1: Sacrifice a Note. If you do, draw two cards.\n−8: Create five 3/3 Dinosaur artifact creature tokens.","3"],
  ["Huatli, Inventor's Inspiration","{2}{R}{G}","Legendary Planeswalker — Huatli","Dinobots — Huatli, Inventor's Inspiration can be your commander. If she is, a Saheeli card can also be your commander.\n+1: Create a green Note artifact token with \"When this token leaves the battlefield, put two loyalty counters on a Saheeli planeswalker you control.\"\n−1: Sacrifice a Note. If you do, search your library for a basic land card, put it onto the battlefield tapped, then shuffle.\n−7: For each token you control, create a token that's a copy of that permanent.","3"],
  ["Inzerva, Master of Insights","{1}{2/U}{2/R}","Legendary Planeswalker — Inzerva","+2: Draw two cards, then discard a card.\n−2: Look at the top two cards of each other player's library, then put any number of them on the bottom of that library and the rest on top in any order. Scry 2.\n−4: You get an emblem with \"Your opponents play with their hands revealed\" and \"Whenever an opponent draws a card, this emblem deals 1 damage to them.\"","4"],
  ["Jace","","Legendary Planeswalker — Jace","−1: Surveil 1. (Look at the top card of your library. You may put that card into your graveyard.)\n−3: Draw a card.","4"], // the token enters with loyalty from Jace Reawakened; here it enters with four
  ["Elminster","{3}{W}{U}","Legendary Planeswalker — Elminster","Whenever you scry, the next instant or sorcery spell you cast this turn costs {X} less to cast, where X is the number of cards looked at while scrying this way.\n+2: Draw a card, then scry 2.\n−3: Exile the top card of your library. Create a number of 1/1 blue Faerie Dragon creature tokens with flying equal to that card's mana value.\nElminster can be your commander.","5"],
  ["Mr. Monopoly, On the Go","{3}{R}","Legendary Planeswalker — Monopoly","0: Roll a six-sided die. Put a number of loyalty counters on Mr. Monopoly equal to the result.\n−2: Heist! — Exile the top two cards of target opponent's library. Until end of turn, you may play those cards, and mana of any type can be spent to cast them.\n−4: Shut Down! — Destroy target artifact.\n−40: Pass Go — Create 200 Treasure tokens.","5"],
  ["Tasha, Unholy Archmage","{2}{U}{B}","Legendary Planeswalker — Tasha","+1: Until your next turn, whenever a creature attacks you or Tasha, put a -1/-1 counter on that creature.\n−2: Target opponent puts a creature card of their choice from their graveyard onto the battlefield under your control. That creature gains ward {2}.\n−6: Target opponent reveals cards from the top of their library until they reveal three creature cards. Put those cards onto the battlefield under your control. That player puts the rest into their graveyard.","4"],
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




const useX = (g, me, u, x, extra = {}) => { delete obj(g, u).loyaltyTurn; const a = (g.stateFor(me).mana.abilities[u] || []).find((y) => y.loyalty === '−X'); assert.ok(a && !a.manual, '−X is scripted'); g.act(me, { type: 'activate', uid: u, index: a.index, x, ...extra }); resolveAll(g); };
const pool = (g, p) => Object.values(g.playerById(p.id ?? p).manaPool).reduce((s, v) => s + (typeof v === 'number' ? v : 0), 0);


test('Duet batch 27: every loyalty ability is scripted', () => {
  for (const [name] of WALKERS) assert.equal(scriptStatus(db.named(name)), 'full', name);
});

test('Saheeli, Poet’s Muse and Huatli, Inventor’s Inspiration: Notes feed each other, −1s cash in a Note, Saheeli −8 Dinosaurs, Huatli −7 copies tokens', () => {
  const { g, a } = playing();
  toMain(g, a.id);
  const s = walker(g, a.id, "Saheeli, Poet's Muse", 20);
  const h = walker(g, a.id, "Huatli, Inventor's Inspiration", 20);
  use(g, a.id, s, 1);
  use(g, a.id, h, 1);
  const notes = tokens(g, a.id, 'Note');
  assert.equal(notes.length, 2);
  const hl = loyalty(g, h), n = hand(g, a);
  use(g, a.id, s, -1);
  answerAll(g, a.id, (x) => x.value === notes[0]);
  settle(g);
  assert.equal(hand(g, a), n + 2, 'drew two');
  assert.equal(loyalty(g, h), hl + 2, 'the blue Note gave Huatli two');
  const sl = loyalty(g, s), lands0 = g.zones.battlefield.filter((u) => obj(g, u).controller === a.id && /Land/.test(characteristics(g, obj(g, u)).type)).length;
  use(g, a.id, h, -1);
  answerAll(g, a.id, (x) => x.value === notes[1] || /Forest/.test(x.label || ''));
  settle(g);
  assert.equal(loyalty(g, s), sl + 2, 'the green Note gave Saheeli two');
  assert.equal(g.zones.battlefield.filter((u) => obj(g, u).controller === a.id && /Land/.test(characteristics(g, obj(g, u)).type)).length, lands0 + 1);
  use(g, a.id, s, -8);
  assert.equal(tokens(g, a.id, 'Dinosaur').length, 5);
  assert.deepEqual(pt(g, tokens(g, a.id, 'Dinosaur')[0]), [3, 3]);
  const before = tokens(g, a.id).length;
  use(g, a.id, h, -7);
  assert.equal(tokens(g, a.id).length, before * 2);
});

test('Inzerva, Master of Insights: +2 loots, −2 sets their top two and scries, −4 emblem shows their hand and pings each draw', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const z = walker(g, a.id, 'Inzerva, Master of Insights', 20);
  const n = hand(g, a);
  use(g, a.id, z, 2);
  answerAll(g, a.id);
  assert.equal(hand(g, a), n + 1);
  const top2 = zone(g, b.id, 'library').slice(0, 2);
  use(g, a.id, z, -2);
  answer(g, a.id, () => [top2[0]]);
  assert.equal(zone(g, b.id, 'library').at(-1), top2[0], 'to the bottom');
  assert.equal(zone(g, b.id, 'library')[0], top2[1], 'the other stays on top');
  const peek = g.playerById(a.id).peek;
  if (peek) { g.act(a.id, { type: 'peekDone', graveyard: [] }); resolveAll(g); }
  assert.equal(g.stateFor(a.id).zones.byPlayer[b.id].hand, null);
  use(g, a.id, z, -4);
  assert.deepEqual(g.stateFor(a.id).zones.byPlayer[b.id].hand, zone(g, b.id, 'hand'), 'their hand is revealed to me');
  assert.equal(g.stateFor(b.id).zones.byPlayer[a.id].hand, null, 'not mine to them');
  const l = life(g, b);
  endTurn(g); settle(g);
  toMain(g, b.id); settle(g);
  assert.equal(life(g, b), l - 1, 'their draw pinged them');
});

test('Jace (token): −1 surveils, −3 draws', () => {
  const { g, a } = playing();
  toMain(g, a.id);
  const j = walker(g, a.id, 'Jace', 4);
  const lib = zone(g, a.id, 'library').length;
  use(g, a.id, j, -1);
  const peek = g.playerById(a.id).peek;
  assert.ok(peek && peek.uids.length === 1);
  g.act(a.id, { type: 'peekDone', graveyard: peek.uids }); resolveAll(g);
  assert.equal(zone(g, a.id, 'library').length, lib - 1);
  obj(g, j).counters.loyalty = 4;
  const n = hand(g, a);
  use(g, a.id, j, -3);
  assert.equal(hand(g, a), n + 1);
});

test('Elminster: scrying discounts the next instant or sorcery, +2 draws and scries, −3 makes Faerie Dragons by mana value', () => {
  const { g, a } = playing();
  toMain(g, a.id);
  const e = walker(g, a.id, 'Elminster', 20);
  const n = hand(g, a);
  use(g, a.id, e, 2);
  const peek = g.playerById(a.id).peek;
  assert.ok(peek && peek.uids.length === 2, 'scry 2');
  g.act(a.id, { type: 'peekDone', bottom: [] }); resolveAll(g); settle(g);
  assert.equal(hand(g, a), n + 1);
  lands(g, a.id, 'Island');
  cast(g, a.id, 'Divination'); settle(g); // {2}{U} less 2
  assert.ok(named(g, a.id, 'graveyard', 'Divination').length >= 1, 'Divination for one mana');
  toTop(g, a.id, 'Hill Giant');
  use(g, a.id, e, -3);
  assert.equal(tokens(g, a.id, 'Faerie Dragon').length, 4);
  assert.ok(kw(g, tokens(g, a.id, 'Faerie Dragon')[0], 'flying'));
});

test('Mr. Monopoly: 0 rolls for loyalty, −2 Heist plays their cards with any mana, −4 destroys an artifact, −40 makes 200 Treasures', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const m = walker(g, a.id, 'Mr. Monopoly, On the Go', 50);
  use(g, a.id, m, 0);
  const rolled = g.lastRoll.result;
  assert.equal(loyalty(g, m), 50 + rolled);
  toTop(g, b.id, 'Grizzly Bears');
  use(g, a.id, m, -2, { targets: [b.id] });
  const bear = g.zones.exile.find((u) => obj(g, u).card === T.ref('Grizzly Bears') && obj(g, u).owner === b.id);
  assert.ok(obj(g, bear).playableBy?.anyMana);
  lands(g, a.id, 'Island', 'Island');
  g.act(a.id, { type: 'cast', uid: bear }); settle(g);
  assert.ok(g.zones.battlefield.some((u) => obj(g, u).card === T.ref('Grizzly Bears') && obj(g, u).controller === a.id), 'cast with blue mana');
  const stone = put(g, b.id, 'Mind Stone');
  use(g, a.id, m, -4, { targets: [stone] });
  assert.equal(onField(g, stone), false);
  obj(g, m).counters.loyalty = 40;
  use(g, a.id, m, -40);
  assert.equal(tokens(g, a.id, 'Treasure').length, 200);
});

test('Tasha, Unholy Archmage: +1 shrinks attackers, −2 takes a creature card they choose with ward, −6 takes three creatures from their library', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const t = walker(g, a.id, 'Tasha, Unholy Archmage', 20);
  use(g, a.id, t, 1);
  const giant = T.toHand(g, b.id, 'Hill Giant');
  g.act(b.id, { type: 'move', uid: giant, to: 'graveyard' });
  use(g, a.id, t, -2, { targets: [b.id] });
  answer(g, b.id, (o) => [o[0].value]);
  const mine = g.zones.battlefield.find((u) => obj(g, u).card === T.ref('Hill Giant') && obj(g, u).controller === a.id);
  assert.ok(mine, 'the Giant is mine');
  assert.ok(characteristics(g, obj(g, mine)).keywords.has('ward {2}'));
  endTurn(g);
  const bear = put(g, b.id, 'Grizzly Bears');
  obj(g, bear).summoningSick = false;
  toMain(g, b.id);
  toStep(g, b.id, 'attackers');
  g.act(b.id, { type: 'attack', uid: bear, target: a.id });
  g.act(b.id, { type: 'declareAttackers' }); resolveAll(g); settle(g);
  answerAll(g, a.id);
  assert.deepEqual(pt(g, bear), [1, 1], 'a -1/-1 counter');
  const { g: g2, a: a2, b: b2 } = playing();
  toMain(g2, a2.id);
  const t2 = walker(g2, a2.id, 'Tasha, Unholy Archmage', 20);
  const before = zone(g2, b2.id, 'library').length;
  use(g2, a2.id, t2, -6, { targets: [b2.id] });
  const took = g2.zones.battlefield.filter((u) => obj(g2, u).controller === a2.id && obj(g2, u).owner === b2.id);
  assert.equal(took.length, 3);
  assert.ok(took.every((u) => characteristics(g2, obj(g2, u)).creature));
  assert.ok(zone(g2, b2.id, 'library').length < before);
});
