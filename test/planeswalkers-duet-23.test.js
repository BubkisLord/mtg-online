// Planeswalkers, Duet batch 23 (HANDOFF-planeswalkers.md): Professor Dellian Fel, Ral Caller of Storms, Ral Crackling
// Wit, Rowan Fearless Sparkmage, Saheeli the Gifted, Sorin Vampire Lord, Teferi Temporal Archmage, Teferi Timebender.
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
  ["Professor Dellian Fel","{2}{B}{G}","Legendary Planeswalker — Dellian","+2: You gain 3 life.\n0: You draw a card and lose 1 life.\n−3: Destroy target creature.\n−6: You get an emblem with \"Whenever you gain life, target opponent loses that much life.\"","5"],
  ["Ral, Caller of Storms","{4}{U}{R}","Legendary Planeswalker — Ral","+1: Draw a card.\n−2: Ral deals 3 damage divided as you choose among one, two, or three targets.\n−7: Draw seven cards. Ral deals 7 damage to each creature your opponents control.","4"],
  ["Ral, Crackling Wit","{2}{U}{R}","Legendary Planeswalker — Ral","Whenever you cast a noncreature spell, put a loyalty counter on Ral.\n+1: Create a 1/1 blue and red Otter creature token with prowess.\n−3: Draw three cards, then discard two cards.\n−10: Draw three cards. You get an emblem with \"Instant and sorcery spells you cast have storm.\" (Whenever you cast an instant or sorcery spell, copy it for each spell cast before it this turn.)","4"],
  ["Rowan, Fearless Sparkmage","{3}{R}{R}","Legendary Planeswalker — Rowan","+1: Up to one target creature gets +3/+0 and gains first strike until end of turn.\n−2: Rowan deals 1 damage to each of up to two target creatures. Those creatures can't block this turn.\n−9: Gain control of all creatures until end of turn. Untap them. They gain haste until end of turn.","5"],
  ["Saheeli, the Gifted","{2}{U}{R}","Legendary Planeswalker — Saheeli","+1: Create a 1/1 colorless Servo artifact creature token.\n+1: The next spell you cast this turn has affinity for artifacts. (It costs {1} less to cast for each artifact you control as you cast it.)\n−7: For each artifact you control, create a token that's a copy of it. Those tokens gain haste. Exile those tokens at the beginning of the next end step.\nSaheeli, the Gifted can be your commander.","4"],
  ["Sorin, Vampire Lord","{4}{B}{B}","Legendary Planeswalker — Sorin","+1: Up to one target creature gets +2/+0 until end of turn.\n−2: Sorin deals 4 damage to any target. You gain 4 life.\n−8: Until end of turn, each Vampire you control gains \"{T}: Gain control of target creature.\"","4"],
  ["Teferi, Temporal Archmage","{4}{U}{U}","Legendary Planeswalker — Teferi","+1: Look at the top two cards of your library. Put one of them into your hand and the other on the bottom of your library.\n−1: Untap up to four target permanents.\n−10: You get an emblem with \"You may activate loyalty abilities of planeswalkers you control on any player's turn any time you could cast an instant.\"\nTeferi, Temporal Archmage can be your commander.","5"],
  ["Teferi, Timebender","{4}{W}{U}","Legendary Planeswalker — Teferi","+2: Untap up to one target artifact or creature.\n−3: You gain 2 life and draw two cards.\n−9: Take an extra turn after this one.","5"],
];
// a Vampire for Sorin, Vampire Lord's −8
const CHILD = ['Child of Night', '{1}{B}', 'Creature — Vampire', 'Lifelink', '2/1', ['Lifelink']];
const db = new CardDB(buildIndex([...oracleFixture(), ...WALKERS.map(scryCard), scryCard(CHILD, 50)]));
const T = table({ ...Object.fromEntries(WALKERS.map((r) => [r[0], 1])), 'Child of Night': 1, Divination: 2, 'Grizzly Bears': 4, 'Hill Giant': 5, Ornithopter: 2, 'Serra Angel': 4, Shock: 4, Forest: 6, Island: 6, Mountain: 6, Plains: 6, Swamp: 4 }, db);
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

test('Duet batch 23: every loyalty ability is scripted', () => {
  for (const [name] of WALKERS) assert.equal(scriptStatus(db.named(name)), 'full', name);
});

test('Professor Dellian Fel: +2 gains 3, 0 draws and loses 1, −3 destroys, −6 emblem drains when you gain life', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const d = walker(g, a.id, 'Professor Dellian Fel', 20);
  let l = life(g, a);
  use(g, a.id, d, 2);
  assert.equal(life(g, a), l + 3);
  const n = hand(g, a); l = life(g, a);
  use(g, a.id, d, 0);
  assert.equal(hand(g, a), n + 1);
  assert.equal(life(g, a), l - 1);
  const giant = put(g, b.id, 'Hill Giant');
  use(g, a.id, d, -3, { targets: [giant] });
  assert.equal(onField(g, giant), false);
  use(g, a.id, d, -6);
  const lb = life(g, b);
  use(g, a.id, d, 2); settle(g);
  answerAll(g, a.id, (x) => x.value === b.id);
  settle(g);
  assert.equal(life(g, b), lb - 3, 'the emblem drains what I gained');
});

test('Ral, Caller of Storms: +1 draws, −2 splits 3 damage, −7 draws seven and hits only their creatures', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const r = walker(g, a.id, 'Ral, Caller of Storms', 20);
  let n = hand(g, a);
  use(g, a.id, r, 1);
  assert.equal(hand(g, a), n + 1);
  const bear = put(g, b.id, 'Grizzly Bears');
  const lb = life(g, b);
  use(g, a.id, r, -2, { targets: [bear, b.id] });
  answer(g, a.id, pick((x) => x.value === '2'));
  assert.equal(onField(g, bear), false, '2 to the Bears');
  assert.equal(life(g, b), lb - 1, '1 to the player');
  const theirs = put(g, b.id, 'Serra Angel'), mine = put(g, a.id, 'Hill Giant');
  for (const u of zone(g, a.id, 'hand').slice(0)) g.act(a.id, { type: 'move', uid: u, to: 'library' });
  use(g, a.id, r, -7);
  assert.equal(hand(g, a), 7);
  assert.equal(onField(g, theirs), false);
  assert.ok(onField(g, mine));
});

test('Ral, Crackling Wit: noncreature spells add loyalty, +1 Otter, −3 draws three and discards two, −10 gives storm', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const r = walker(g, a.id, 'Ral, Crackling Wit', 20);
  lands(g, a.id, 'Mountain');
  cast(g, a.id, 'Shock', { targets: [b.id] }); settle(g);
  assert.equal(loyalty(g, r), 21, 'a noncreature spell');
  lands(g, a.id, 'Forest', 'Forest');
  cast(g, a.id, 'Grizzly Bears'); settle(g);
  assert.equal(loyalty(g, r), 21, 'not for a creature');
  use(g, a.id, r, 1);
  const [otter] = tokens(g, a.id, 'Otter');
  assert.deepEqual(pt(g, otter), [1, 1]);
  assert.ok(kw(g, otter, 'prowess'));
  const n = hand(g, a);
  use(g, a.id, r, -3);
  answer(g, a.id, (o) => o.slice(0, 2).map((x) => x.value));
  assert.equal(hand(g, a), n + 1);
  const m = hand(g, a);
  use(g, a.id, r, -10);
  assert.equal(hand(g, a), m + 3);
  // a second Shock this turn: two spells were cast before it (the first Shock and the Bears), so two storm copies
  const lb = life(g, b);
  lands(g, a.id, 'Mountain');
  cast(g, a.id, 'Shock', { targets: [b.id] }); settle(g);
  assert.equal(life(g, b), lb - 2 * 3, 'the Shock and two storm copies');
});

test('Rowan, Fearless Sparkmage: +1 +3/+0 and first strike, −2 pings two that can’t block, −9 steals all creatures this turn', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const r = walker(g, a.id, 'Rowan, Fearless Sparkmage', 20);
  const bear = put(g, a.id, 'Grizzly Bears');
  use(g, a.id, r, 1, { targets: [bear] });
  assert.deepEqual(pt(g, bear), [5, 2]);
  assert.ok(kw(g, bear, 'first strike'));
  const giant = put(g, b.id, 'Hill Giant'), angel = put(g, b.id, 'Serra Angel');
  use(g, a.id, r, -2, { targets: [giant, angel] });
  assert.equal(obj(g, giant).damage, 1);
  assert.equal(obj(g, angel).damage, 1);
  assert.ok(kw(g, giant, 'cantblock') || kw(g, giant, 'cantBlock'));
  obj(g, angel).tapped = true;
  use(g, a.id, r, -9);
  assert.equal(obj(g, angel).controller, a.id);
  assert.equal(obj(g, angel).tapped, false);
  assert.ok(kw(g, angel, 'haste'));
  endTurn(g);
  assert.equal(obj(g, angel).controller, b.id, 'back at end of turn');
});

test('Saheeli, the Gifted: +1 Servo, +1 next spell has affinity, −7 copies each artifact with haste until the end step', () => {
  const { g, a } = playing();
  toMain(g, a.id);
  const s = walker(g, a.id, 'Saheeli, the Gifted', 20);
  use(g, a.id, s, 1, {}, 0);
  const [servo] = tokens(g, a.id, 'Servo');
  assert.deepEqual(pt(g, servo), [1, 1]);
  assert.match(characteristics(g, obj(g, servo)).type, /Artifact/);
  put(g, a.id, 'Ornithopter'); put(g, a.id, 'Ornithopter');
  use(g, a.id, s, 1, {}, 1);
  lands(g, a.id, 'Mountain');
  cast(g, a.id, 'Hill Giant'); settle(g); // {3}{R} less three artifacts: {R}
  assert.ok(g.zones.battlefield.some((u) => obj(g, u).card === T.ref('Hill Giant')), 'Hill Giant for one mana');
  lands(g, a.id, 'Island');
  throwsGame(() => cast(g, a.id, 'Divination'), /mana/i); // only the next spell
  const before = tokens(g, a.id).length;
  use(g, a.id, s, -7);
  const copies = tokens(g, a.id).slice(before);
  assert.equal(copies.length, 3, 'a copy of the Servo and both Ornithopters');
  assert.ok(copies.every((u) => kw(g, u, 'haste')));
  endTurn(g);
  assert.ok(copies.every((u) => !onField(g, u)), 'exiled at the end step');
});

test('Sorin, Vampire Lord: +1 +2/+0, −2 four damage and four life, −8 Vampires steal creatures this turn', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const s = walker(g, a.id, 'Sorin, Vampire Lord', 20);
  const bear = put(g, a.id, 'Grizzly Bears');
  use(g, a.id, s, 1, { targets: [bear] });
  assert.deepEqual(pt(g, bear), [4, 2]);
  const [lb, la] = [life(g, b), life(g, a)];
  use(g, a.id, s, -2, { targets: [b.id] });
  assert.equal(life(g, b), lb - 4);
  assert.equal(life(g, a), la + 4);
  const vamp = put(g, a.id, 'Child of Night');
  obj(g, vamp).summoningSick = false;
  const giant = put(g, b.id, 'Hill Giant');
  use(g, a.id, s, -8);
  const steal = (g.stateFor(a.id).mana.abilities[vamp] || []).find((x) => /Gain control/.test(x.text || ''));
  assert.ok(steal, 'the Vampire has the ability');
  assert.equal((g.stateFor(a.id).mana.abilities[bear] || []).some((x) => /Gain control/.test(x.text || '')), false, 'only Vampires');
  g.act(a.id, { type: 'activate', uid: vamp, index: steal.index, targets: [giant] }); resolveAll(g);
  assert.equal(obj(g, giant).controller, a.id);
  endTurn(g);
  assert.equal(obj(g, giant).controller, a.id, 'for good');
  assert.equal((g.stateFor(a.id).mana.abilities[vamp] || []).some((x) => /Gain control/.test(x.text || '')), false, 'the ability lasted the turn');
});

test('Teferi, Temporal Archmage: +1 one of two to hand, −1 untaps four, −10 loyalty abilities on any turn', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const t = walker(g, a.id, 'Teferi, Temporal Archmage', 20);
  const [x, y] = zone(g, a.id, 'library').slice(0, 2);
  const card = obj(g, x).card;
  const n = hand(g, a);
  use(g, a.id, t, 1);
  answer(g, a.id, pick((o) => o.value === x));
  assert.equal(hand(g, a), n + 1);
  assert.equal(obj(g, zone(g, a.id, 'hand').at(-1)).card, card, 'the one I picked');
  assert.equal(zone(g, a.id, 'library').at(-1), y, 'the other on the bottom');
  const ps = [put(g, a.id, 'Forest'), put(g, a.id, 'Forest'), put(g, a.id, 'Grizzly Bears'), put(g, a.id, 'Island'), put(g, a.id, 'Island')];
  for (const u of ps) obj(g, u).tapped = true;
  use(g, a.id, t, -1, { targets: ps.slice(0, 4) });
  assert.deepEqual(ps.map((u) => obj(g, u).tapped), [false, false, false, false, true]);
  // without the emblem: not on their turn
  endTurn(g);
  assert.equal(g.turn.active, b.id);
  delete obj(g, t).loyaltyTurn;
  throwsGame(() => g.act(a.id, { type: 'activate', uid: t, index: ab(g, a.id, t, -1).index, targets: [ps[4]] }));
  endTurn(g);
  toMain(g, a.id);
  use(g, a.id, t, -10);
  endTurn(g);
  assert.equal(g.turn.active, b.id);
  delete obj(g, t).loyaltyTurn;
  g.act(a.id, { type: 'activate', uid: t, index: ab(g, a.id, t, -1).index, targets: [ps[4]] }); resolveAll(g);
  assert.equal(obj(g, ps[4]).tapped, false, 'on their turn, with the emblem');
});

test('Teferi, Timebender: +2 untaps an artifact or creature, −3 two life and two cards, −9 an extra turn', () => {
  const { g, a } = playing();
  toMain(g, a.id);
  const t = walker(g, a.id, 'Teferi, Timebender', 20);
  const thopter = put(g, a.id, 'Ornithopter');
  obj(g, thopter).tapped = true;
  use(g, a.id, t, 2, { targets: [thopter] });
  assert.equal(obj(g, thopter).tapped, false);
  const [l, n] = [life(g, a), hand(g, a)];
  use(g, a.id, t, -3);
  assert.equal(life(g, a), l + 2);
  assert.equal(hand(g, a), n + 2);
  use(g, a.id, t, -9);
  const turn = extraTurn(g, a.id);
  assert.equal(g.turn.number, turn + 1);
  assert.equal(g.turn.active, a.id, 'an extra turn');
});
