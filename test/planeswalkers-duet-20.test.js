// Planeswalkers, Duet batch 20 (HANDOFF-planeswalkers.md): Chandra Chill of Compliance, Chandra Legacy of Fire, Chandra
// Pyrogenius, Chandra Spark Hunter, Commodore Guff, Dihada Binder of Wills, Domri City Smasher, Dovin Architect of Law.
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
import { manaAbilitiesOf } from '../server/game/mana.js';

const WALKERS = [
  ["Chandra, Chill of Compliance","{1}{U}{U}","Legendary Planeswalker — Chandra","+1: Surveil 1. If you put a noncreature, nonland card into your graveyard this way, put that card into your hand.\n+1: Add {U}. Spend this mana only to cast a noncreature spell.\n−X: Tap target artifact or creature. Put X stun counters on it.\n−6: You get an emblem with \"Whenever you cast a spell, draw a card.\"","3"],
  ["Chandra, Legacy of Fire","{4}{R}","Legendary Planeswalker — Chandra","At the beginning of your end step, Chandra deals X damage to each opponent, where X is the number of planeswalkers you control.\n+1: Add {R} for each planeswalker you control.\n0: Remove a loyalty counter from each of any number of permanents you control. Exile that many cards from the top of your library. You may play them this turn.","3"],
  ["Chandra, Pyrogenius","{4}{R}{R}","Legendary Planeswalker — Chandra","+2: Chandra deals 2 damage to each opponent.\n−3: Chandra deals 4 damage to target creature.\n−10: Chandra deals 6 damage to target player or planeswalker and each creature that player or that planeswalker's controller controls.","5"],
  ["Chandra, Spark Hunter","{3}{R}","Legendary Planeswalker — Chandra","At the beginning of combat on your turn, choose up to one target Vehicle you control. Until end of turn, it becomes an artifact creature and gains haste.\n+2: You may sacrifice an artifact or discard a card. If you do, draw a card.\n0: Create a 3/2 colorless Vehicle artifact token with crew 1.\n−7: You get an emblem with \"Whenever an artifact you control enters, this emblem deals 3 damage to any target.\"","4"],
  ["Commodore Guff","{1}{U}{R}{W}","Legendary Planeswalker — Guff","At the beginning of your end step, put a loyalty counter on another target planeswalker you control.\n+1: Create a 1/1 red Wizard creature token with \"{T}: Add {R}. Spend this mana only to cast a planeswalker spell.\"\n−3: You draw X cards and Commodore Guff deals X damage to each opponent, where X is the number of planeswalkers you control.\nCommodore Guff can be your commander.","5"],
  ["Dihada, Binder of Wills","{1}{R}{W}{B}","Legendary Planeswalker — Dihada","+2: Up to one target legendary creature gains vigilance, lifelink, and indestructible until your next turn.\n−3: Reveal the top four cards of your library. Put any number of legendary cards from among them into your hand and the rest into your graveyard. Create a Treasure token for each card put into your graveyard this way.\n−11: Gain control of all nonland permanents until end of turn. Untap them. They gain haste until end of turn.\nDihada, Binder of Wills can be your commander.","5"],
  ["Domri, City Smasher","{4}{R}{G}","Legendary Planeswalker — Domri","+2: Creatures you control get +1/+1 and gain haste until end of turn.\n−3: Domri deals 3 damage to any target.\n−8: Put three +1/+1 counters on each creature you control. Those creatures gain trample until end of turn.","4"],
  ["Dovin, Architect of Law","{4}{W}{U}","Legendary Planeswalker — Dovin","+1: You gain 2 life and draw a card.\n−1: Tap target creature. It doesn't untap during its controller's next untap step.\n−9: Tap all permanents target opponent controls. That player skips their next untap step.","5"],
];
const db = new CardDB(buildIndex([...oracleFixture(), ...WALKERS.map(scryCard)]));
const T = table({ ...Object.fromEntries(WALKERS.map((r) => [r[0], 1])), 'Grizzly Bears': 4, 'Hill Giant': 5, Ornithopter: 2, 'Serra Angel': 4, Shock: 4, 'Azusa, Lost but Seeking': 1, 'Rishkar, Peema Renegade': 1, Forest: 6, Island: 6, Mountain: 6, Plains: 6, Swamp: 4 }, db);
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

test('Duet batch 20: every loyalty ability is scripted', () => {
  for (const [name] of WALKERS) assert.equal(scriptStatus(db.named(name)), 'full', name);
});

test('Chandra, Chill of Compliance: +1 surveils and keeps a noncreature spell; +1 adds {U}; −X stuns; −6 emblem draws', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const c = walker(g, a.id, 'Chandra, Chill of Compliance', 10);
  // a Shock surveiled into the graveyard comes to hand
  const shock = toTop(g, a.id, 'Shock');
  const shocks = named(g, a.id, 'hand', 'Shock').length;
  use(g, a.id, c, 1);
  g.act(a.id, { type: 'peekDone', graveyard: [shock] }); resolveAll(g);
  assert.equal(named(g, a.id, 'hand', 'Shock').length, shocks + 1, 'the Shock went to hand');
  // a creature card stays in the graveyard
  const bear = toTop(g, a.id, 'Grizzly Bears');
  const yard = named(g, a.id, 'graveyard', 'Grizzly Bears').length;
  use(g, a.id, c, 1);
  g.act(a.id, { type: 'peekDone', graveyard: [bear] }); resolveAll(g);
  assert.equal(named(g, a.id, 'graveyard', 'Grizzly Bears').length, yard + 1, 'the Bears stay in the graveyard');
  // a Shock kept on top stays there
  const shock2 = toTop(g, a.id, 'Shock');
  use(g, a.id, c, 1);
  g.act(a.id, { type: 'peekDone', top: [shock2] }); resolveAll(g);
  assert.equal(zone(g, a.id, 'library')[0], shock2);
  // +1: {U} only for noncreature spells
  use(g, a.id, c, 1, {}, 1);
  assert.equal(g.playerById(a.id).manaPool.U, 1);
  assert.ok(g.playerById(a.id).manaOnly?.some((r) => r.c === 'U'), 'the {U} carries the rider');
  // −X: tap and stun
  const giant = put(g, b.id, 'Hill Giant');
  use(g, a.id, c, '−X', { x: 2, targets: [giant] });
  assert.equal(obj(g, giant).tapped, true);
  assert.equal(obj(g, giant).counters.stun, 2);
  // −6: emblem draws on every spell
  obj(g, c).counters.loyalty = 6;
  use(g, a.id, c, -6);
  assert.equal(g.playerById(a.id).emblems.length, 1);
  const n = hand(g, a);
  const s = T.toHand(g, a.id, 'Shock');
  g.playerById(a.id).manaPool.R = 1;
  g.act(a.id, { type: 'cast', uid: s, targets: [b.id] }); settle(g);
  assert.equal(hand(g, a), n + 1, 'the Shock left, a card was drawn');
});

test('Chandra, Legacy of Fire: end step burns per planeswalker; +1 adds {R} each; 0 trades loyalty for cards to play', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const c = walker(g, a.id, 'Chandra, Legacy of Fire', 5);
  const d = walker(g, a.id, 'Domri, City Smasher', 4);
  use(g, a.id, c, 1);
  assert.equal(g.playerById(a.id).manaPool.R, 2, 'two planeswalkers');
  g.playerById(a.id).manaPool.R = 0;
  const lib = zone(g, a.id, 'library').length;
  use(g, a.id, c, 0);
  answer(g, a.id, (o) => o.map((x) => x.value));
  assert.equal(loyalty(g, c), 5, 'Chandra: +1, then one removed');
  assert.equal(loyalty(g, d), 3);
  assert.equal(zone(g, a.id, 'library').length, lib - 2);
  const exiled = g.zones.exile.map((u) => obj(g, u)).filter((o) => o.owner === a.id);
  assert.equal(exiled.length, 2);
  assert.ok(exiled.every((o) => o.playableBy?.pid === a.id), 'playable this turn');
  // the end step: 2 damage to b
  const l = life(g, b);
  toStep(g, a.id, 'end');
  for (let i = 0; i < 4 && choiceOf(g, a.id); i++) answer(g, a.id, (o) => [o[0].value]);
  settle(g);
  assert.equal(life(g, b), l - 2);
});

test('Chandra, Pyrogenius: +2 burns each opponent, −3 four to a creature, −10 six to a player and their creatures', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const c = walker(g, a.id, 'Chandra, Pyrogenius', 10);
  const l = life(g, b);
  use(g, a.id, c, 2);
  assert.equal(life(g, b), l - 2);
  const giant = put(g, b.id, 'Hill Giant');
  use(g, a.id, c, -3, { targets: [giant] });
  assert.equal(onField(g, giant), false);
  const angel = put(g, b.id, 'Serra Angel');
  const mine = put(g, a.id, 'Hill Giant');
  obj(g, c).counters.loyalty = 10;
  use(g, a.id, c, -10, { targets: [b.id] });
  assert.equal(life(g, b), l - 8);
  assert.equal(onField(g, angel), false);
  assert.equal(onField(g, mine), true, 'only that player’s creatures');
});

test('Chandra, Spark Hunter: a crew-1 Vehicle token, combat animates it, +2 loots, −7 emblem pings on artifacts', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const c = walker(g, a.id, 'Chandra, Spark Hunter', 10);
  use(g, a.id, c, 0);
  const [v] = tokens(g, a.id, 'Vehicle');
  assert.ok(v);
  assert.equal(characteristics(g, obj(g, v)).creature, false);
  assert.ok((g.stateFor(a.id).mana.abilities[v] || []).some((x) => x.crew === 1 || x.crew?.n === 1 || /Crew 1/.test(x.text || '')), 'crew 1');
  // beginning of combat: it becomes a creature with haste
  toStep(g, a.id, 'beginCombat');
  for (let i = 0; i < 4 && choiceOf(g, a.id); i++) answer(g, a.id, pick((x) => x.value === v));
  settle(g);
  assert.equal(characteristics(g, obj(g, v)).creature, true);
  assert.ok(kw(g, v, 'haste'));
  assert.deepEqual(pt(g, v), [3, 2]);
  toStep(g, a.id, 'main2');
  if (g.turn.step === 'attackers') { g.act(a.id, { type: 'declareAttackers' }); resolveAll(g); toStep(g, a.id, 'main2'); }
  // +2: sacrifice the Vehicle to draw
  const n = hand(g, a);
  use(g, a.id, c, 2);
  answer(g, a.id, pick((x) => x.value === v));
  assert.equal(onField(g, v), false);
  assert.equal(hand(g, a), n + 1);
  // +2: discard a card to draw
  use(g, a.id, c, 2);
  answer(g, a.id, (o) => [o.find((x) => /^Discard/.test(x.label)).value]);
  assert.equal(hand(g, a), n + 1);
  // +2: decline
  use(g, a.id, c, 2);
  answer(g, a.id, () => []);
  assert.equal(hand(g, a), n + 1);
  // −7: whenever an artifact you control enters, 3 damage
  obj(g, c).counters.loyalty = 10;
  use(g, a.id, c, -7);
  assert.equal(g.playerById(a.id).emblems.length, 1);
  const l = life(g, b);
  use(g, a.id, c, 0);
  for (let i = 0; i < 4 && choiceOf(g, a.id); i++) answer(g, a.id, pick((x) => x.value === b.id));
  settle(g);
  assert.equal(life(g, b), l - 3);
});

test('Commodore Guff: +1 Wizard with planeswalker-only mana, −3 draws and burns per planeswalker, end step adds loyalty', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const gu = walker(g, a.id, 'Commodore Guff', 5);
  const d = walker(g, a.id, 'Dovin, Architect of Law', 5);
  use(g, a.id, gu, 1);
  const [w] = tokens(g, a.id, 'Wizard');
  assert.ok(w);
  assert.deepEqual(pt(g, w), [1, 1]);
  assert.match(obj(g, w).token.text, /planeswalker spell/);
  const m = manaAbilitiesOf(g, obj(g, w));
  assert.ok(m.length && m[0].only?.alts?.some((x) => x.includes('Planeswalker')), 'its {R} is only for planeswalker spells');
  const n = hand(g, a), l = life(g, b);
  use(g, a.id, gu, -3);
  assert.equal(hand(g, a), n + 2);
  assert.equal(life(g, b), l - 2);
  toStep(g, a.id, 'end');
  for (let i = 0; i < 4 && choiceOf(g, a.id); i++) answer(g, a.id, pick((x) => x.value === d));
  settle(g);
  assert.equal(loyalty(g, d), 6, 'another planeswalker got a loyalty counter');
});

test('Dihada, Binder of Wills: +2 guards a legend, −3 keeps legends and makes Treasure, −11 takes every nonland permanent', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const dh = walker(g, a.id, 'Dihada, Binder of Wills', 20);
  const azusa = put(g, a.id, 'Azusa, Lost but Seeking');
  use(g, a.id, dh, 2, { targets: [azusa] });
  for (const k of ['vigilance', 'lifelink', 'indestructible']) assert.ok(kw(g, azusa, k), k);
  throwsGame(() => { delete obj(g, dh).loyaltyTurn; g.act(a.id, { type: 'activate', uid: dh, index: ab(g, a.id, dh, 2).index, targets: [put(g, a.id, 'Grizzly Bears')] }); });
  // −3: Rishkar on top with three others
  toTop(g, a.id, 'Grizzly Bears'); toTop(g, a.id, 'Hill Giant'); toTop(g, a.id, 'Shock');
  toTop(g, a.id, 'Rishkar, Peema Renegade');
  const n = hand(g, a);
  use(g, a.id, dh, -3);
  answer(g, a.id, (o) => o.map((x) => x.value));
  assert.equal(named(g, a.id, 'hand', 'Rishkar, Peema Renegade').length, 1);
  assert.equal(hand(g, a), n + 1);
  assert.equal(tokens(g, a.id, 'Treasure').length, 3);
  // −11
  const angel = put(g, b.id, 'Serra Angel');
  obj(g, angel).tapped = true;
  const swamp = put(g, b.id, 'Swamp');
  use(g, a.id, dh, -11);
  assert.equal(obj(g, angel).controller, a.id);
  assert.equal(obj(g, angel).tapped, false);
  assert.ok(kw(g, angel, 'haste'));
  assert.equal(obj(g, swamp).controller, b.id, 'lands stay');
  endTurn(g);
  assert.equal(obj(g, angel).controller, b.id, 'back at end of turn');
});

test('Domri, City Smasher: +2 pumps with haste, −3 three to any target, −8 counters and trample', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const d = walker(g, a.id, 'Domri, City Smasher', 20);
  const bear = put(g, a.id, 'Grizzly Bears');
  use(g, a.id, d, 2);
  assert.deepEqual(pt(g, bear), [3, 3]);
  assert.ok(kw(g, bear, 'haste'));
  const l = life(g, b);
  use(g, a.id, d, -3, { targets: [b.id] });
  assert.equal(life(g, b), l - 3);
  use(g, a.id, d, -8);
  assert.equal(obj(g, bear).counters['+1/+1'], 3);
  assert.ok(kw(g, bear, 'trample'));
});

test('Dovin, Architect of Law: +1 life and a card, −1 locks a creature, −9 taps everything and skips an untap step', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const d = walker(g, a.id, 'Dovin, Architect of Law', 20);
  const n = hand(g, a), l = life(g, a);
  use(g, a.id, d, 1);
  assert.equal(hand(g, a), n + 1);
  assert.equal(life(g, a), l + 2);
  const giant = put(g, b.id, 'Hill Giant');
  use(g, a.id, d, -1, { targets: [giant] });
  assert.equal(obj(g, giant).tapped, true);
  const angel = put(g, b.id, 'Serra Angel');
  const forest = put(g, b.id, 'Forest');
  use(g, a.id, d, -9, { targets: [b.id] });
  assert.equal(obj(g, angel).tapped, true);
  assert.equal(obj(g, forest).tapped, true);
  endTurn(g); // b's untap step is skipped
  assert.equal(g.turn.active, b.id);
  assert.equal(obj(g, angel).tapped, true);
  assert.equal(obj(g, forest).tapped, true);
  assert.equal(obj(g, giant).tapped, true);
  endTurn(g); endTurn(g); // b's next untap step untaps as usual
  assert.equal(g.turn.active, b.id);
  assert.equal(obj(g, angel).tapped, false);
  assert.equal(obj(g, giant).tapped, true, 'the −1 waits for the next untap step that happens');
});
