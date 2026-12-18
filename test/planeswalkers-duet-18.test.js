// Planeswalkers, Duet batch 18 (HANDOFF-planeswalkers.md): Ral Storm Conduit, Rowan Scholar of Sparks // Will
// Scholar of Frost, Saheeli Filigree Master, Teferi Temporal Pilgrim, Tezzeret Master of the Bridge, Tyvar Jubilant
// Brawler, Vraska Swarm's Eminence, Ajani Resolute. The walkers are written out here (Rowan // Will from its fixture);
// the other cards come from the card fixture.
import './seed.js';
import fs from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { oracleFixture, scryCard, FIXTURES } from './helpers.js';
import { buildIndex } from '../server/scryfall/index.js';
import { CardDB } from '../server/scryfall/cards.js';
import { characteristics } from '../server/game/layers.js';
import { scriptStatus } from '../server/cards/status.js';
import { syncStack } from '../server/game/stack.js';
import { dealDamage } from '../server/game/effects.js';

const ROWAN = 'Rowan, Scholar of Sparks // Will, Scholar of Frost';
const WALKERS = [
  ["Ral, Storm Conduit","{2}{U}{R}","Legendary Planeswalker — Ral","Whenever you cast or copy an instant or sorcery spell, Ral deals 1 damage to target opponent or planeswalker.\n+2: Scry 1.\n−2: When you next cast an instant or sorcery spell this turn, copy that spell. You may choose new targets for the copy.","4"],
  ["Saheeli, Filigree Master","{2}{U}{R}","Legendary Planeswalker — Saheeli","+1: Scry 1. You may tap an untapped artifact you control. If you do, draw a card.\n−2: Create two 1/1 colorless Thopter artifact creature tokens with flying. They gain haste until end of turn.\n−4: You get an emblem with \"Artifact creatures you control get +1/+1\" and \"Artifact spells you cast cost {1} less to cast.\"","3"],
  ["Teferi, Temporal Pilgrim","{3}{U}{U}","Legendary Planeswalker — Teferi","Whenever you draw a card, put a loyalty counter on Teferi.\n0: Draw a card.\n−2: Create a 2/2 blue Spirit creature token with vigilance and \"Whenever you draw a card, put a +1/+1 counter on this token.\"\n−12: Target opponent chooses a permanent they control and returns it to its owner's hand. Then they shuffle each nonland permanent they control into its owner's library.","4"],
  ["Tezzeret, Master of the Bridge","{4}{U}{B}","Legendary Planeswalker — Tezzeret","Creature and planeswalker spells you cast have affinity for artifacts. (They cost {1} less to cast for each artifact you control.)\n+2: Tezzeret deals X damage to each opponent, where X is the number of artifacts you control. You gain X life.\n−3: Return target artifact card from your graveyard to your hand.\n−8: Exile the top ten cards of your library. Put all artifact cards from among them onto the battlefield.","5"],
  ["Tyvar, Jubilant Brawler","{1}{B}{G}","Legendary Planeswalker — Tyvar","You may activate abilities of creatures you control as though those creatures had haste.\n+1: Untap up to one target creature.\n−2: Mill three cards, then you may return a creature card with mana value 2 or less from your graveyard to the battlefield.","3"],
  ["Vraska, Swarm's Eminence","{2}{B/G}{B/G}","Legendary Planeswalker — Vraska","Whenever a creature you control with deathtouch deals damage to a player or planeswalker, put a +1/+1 counter on that creature.\n−2: Create a 1/1 black Assassin creature token with deathtouch and \"Whenever this token deals damage to a planeswalker, destroy that planeswalker.\"","5"],
  ["Ajani Resolute","{1}{W}","Legendary Planeswalker — Ajani","Whenever you gain life, put a loyalty counter on Ajani.\n0: You gain 1 life.\n−4: Create a 2/2 white Cat Soldier creature token named Ajani's Pridemate with \"Whenever you gain life, put a +1/+1 counter on this token.\"\n−10: You get an emblem with \"Creatures you control get +2/+2.\"","2"],
];
const EXTRA = [["Pinger Test","{1}{R}","Creature — Human Wizard","{T}: Pinger Test deals 1 damage to any target.","1/1"]];
const DFC = JSON.parse(fs.readFileSync(`${FIXTURES}/planeswalkers-duet-18.json`, 'utf8'));
const db = new CardDB(buildIndex([...oracleFixture(), ...[...WALKERS, ...EXTRA].map(scryCard), ...DFC]));
const T = table({ ...Object.fromEntries(WALKERS.map((r) => [r[0], 1])), [ROWAN]: 1, 'Pinger Test': 1, 'Grizzly Bears': 4, 'Typhoid Rats': 2, 'Llanowar Elves': 2, 'Hill Giant': 2, Ornithopter: 3, 'Solemn Simulacrum': 1, Divination: 2, Shock: 4, Forest: 6, Island: 8, Mountain: 6, Plains: 4, Swamp: 4 }, db);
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

test('Duet batch 18: every loyalty ability is scripted', () => {
  for (const [name] of WALKERS) assert.equal(scriptStatus(db.named(name)), 'full', name);
  assert.equal(scriptStatus(db.named(ROWAN)), 'full', ROWAN);
});

test('Ral, Storm Conduit: casting and copying an instant ping the opponent; +2 scries; −2 copies the next instant', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const r = walker(g, a.id, 'Ral, Storm Conduit', 4);
  use(g, a.id, r, 2);
  peekDone(g, a.id);
  assert.equal(loyalty(g, r), 6);
  use(g, a.id, r, -2);
  assert.equal(loyalty(g, r), 4);
  lands(g, a.id, 'Mountain');
  const before = life(g, b);
  cast(g, a.id, 'Shock', { targets: [b.id] });
  settle(g);
  answerAll(g, a.id, (x) => x.value === b.id); // the copy's new targets, and each Ral ping: the opponent
  settle(g); answerAll(g, a.id, (x) => x.value === b.id);
  assert.equal(before - life(g, b), 6, 'Shock and its copy (4) and a ping for the cast and the copy (2)');
});

test('Rowan, Scholar of Sparks: instants cost {1} less; +1 deals 1, or 3 after three draws; −4 emblem may pay {2} to copy', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const r = walker(g, a.id, ROWAN, 2);
  lands(g, a.id, 'Island', 'Island');
  cast(g, a.id, 'Divination'); resolveAll(g); // {2}{U} for {1}{U}
  assert.equal(g.zones.stack.length, 0);
  let before = life(g, b);
  use(g, a.id, r, 1);
  assert.equal(before - life(g, b), 1);
  g.turn.drawn = { ...g.turn.drawn, [a.id]: 3 };
  before = life(g, b);
  use(g, a.id, r, 1);
  assert.equal(before - life(g, b), 3, 'three cards drawn this turn');
  obj(g, r).counters.loyalty = 4;
  use(g, a.id, r, -4);
  assert.ok(g.playerById(a.id).emblems.some((e) => /may pay \{2\}/.test(e.text)), 'the emblem');
  lands(g, a.id, 'Mountain', 'Mountain', 'Mountain');
  before = life(g, b);
  cast(g, a.id, 'Shock', { targets: [b.id] });
  settle(g);
  answerAll(g, a.id, (x) => /pay|yes/i.test(x.label || '') || x.value === true || x.value === b.id);
  settle(g); answerAll(g, a.id, (x) => x.value === b.id);
  assert.equal(before - life(g, b), 4, 'Shock and its paid-for copy');
});

test('Will, Scholar of Frost: +1 makes a creature 0/2; −3 draws two; −7 exiles and each controller gets a 4/4', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const w = walker(g, a.id, ROWAN, 7, 1);
  assert.equal(characteristics(g, obj(g, w)).name ?? g.cardName(obj(g, w)), 'Will, Scholar of Frost');
  const bear = put(g, b.id, 'Grizzly Bears');
  use(g, a.id, w, 1, { targets: [bear] });
  assert.deepEqual(pt(g, bear), [0, 2]);
  const h = hand(g, a);
  use(g, a.id, w, -3);
  assert.equal(hand(g, a), h + 2);
  obj(g, w).counters.loyalty = 7;
  const orni = put(g, a.id, 'Ornithopter');
  use(g, a.id, w, -7, { targets: [bear, orni] });
  assert.ok(!onField(g, bear) && !onField(g, orni), 'both exiled');
  const elementals = (pid) => tokens(g, pid).filter((u) => obj(g, u).token.name === 'Elemental');
  assert.equal(elementals(a.id).length, 1);
  assert.equal(elementals(b.id).length, 1);
  assert.deepEqual(pt(g, elementals(b.id)[0]), [4, 4]);
});

test('Saheeli, Filigree Master: +1 scries and taps an artifact to draw; −2 two hasty flying Thopters; −4 emblem', () => {
  const { g, a } = playing();
  toMain(g, a.id);
  const s = walker(g, a.id, 'Saheeli, Filigree Master', 3);
  const orni = put(g, a.id, 'Ornithopter');
  const h = hand(g, a);
  use(g, a.id, s, 1);
  peekDone(g, a.id);
  answer(g, a.id, (o) => [o[0].value]);
  assert.ok(obj(g, orni).tapped);
  assert.equal(hand(g, a), h + 1);
  use(g, a.id, s, -2);
  const th = tokens(g, a.id).filter((u) => obj(g, u).token.name === 'Thopter');
  assert.equal(th.length, 2);
  assert.ok(kw(g, th[0], 'flying') && kw(g, th[0], 'haste'));
  obj(g, s).counters.loyalty = 4;
  use(g, a.id, s, -4);
  assert.deepEqual(pt(g, orni), [1, 3]);
  assert.deepEqual(pt(g, th[0]), [2, 2]);
  lands(g, a.id, 'Island', 'Island', 'Island');
  cast(g, a.id, 'Solemn Simulacrum'); // {4} for {3}
  assert.ok(g.zones.stack.length >= 1);
});

test('Teferi, Temporal Pilgrim: draws add loyalty; −2 Spirit grows on draws; −12 resets an opponent', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const t = walker(g, a.id, 'Teferi, Temporal Pilgrim', 4);
  use(g, a.id, t, 0); settle(g);
  assert.equal(loyalty(g, t), 5, '0 draws a card, and the draw adds one');
  use(g, a.id, t, -2); settle(g);
  const sp = tokens(g, a.id).find((u) => obj(g, u).token.name === 'Spirit');
  assert.ok(sp && kw(g, sp, 'vigilance'));
  use(g, a.id, t, 0); settle(g);
  assert.deepEqual(pt(g, sp), [3, 3]);
  obj(g, t).counters.loyalty = 12;
  const bear = put(g, b.id, 'Grizzly Bears');
  const orni = put(g, b.id, 'Ornithopter');
  lands(g, b.id, 'Forest');
  const lib = zone(g, b.id, 'library').length;
  use(g, a.id, t, -12, { targets: [b.id] });
  answer(g, b.id, (o) => [(o.find((x) => x.value === bear) || o[0]).value]);
  assert.ok(named(g, b.id, 'hand', 'Grizzly Bears').length >= 1, 'the chosen permanent went to hand');
  assert.ok(!onField(g, orni));
  assert.equal(zone(g, b.id, 'library').length, lib + 1, 'the rest shuffled in');
  assert.ok(g.zones.battlefield.some((u) => obj(g, u).controller === b.id && obj(g, u).card === T.ref('Forest')), 'lands stay');
});

test('Tezzeret, Master of the Bridge: affinity for artifacts; +2 drains per artifact; −3 returns an artifact; −8 puts artifacts in', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const t = walker(g, a.id, 'Tezzeret, Master of the Bridge', 5);
  put(g, a.id, 'Ornithopter'); put(g, a.id, 'Ornithopter');
  lands(g, a.id, 'Mountain');
  throwsGame(() => cast(g, a.id, 'Divination'), /mana/i); // not a creature spell: no discount
  lands(g, a.id, 'Mountain');
  cast(g, a.id, 'Hill Giant'); resolveAll(g); // {3}{R} for {1}{R}
  assert.ok(g.zones.battlefield.some((u) => obj(g, u).card === T.ref('Hill Giant')), 'Hill Giant for two mana');
  const [lb, la] = [life(g, b), life(g, a)];
  use(g, a.id, t, 2);
  assert.equal(lb - life(g, b), 2);
  assert.equal(life(g, a) - la, 2);
  const dead = toZone(g, a.id, 'Ornithopter', 'graveyard');
  use(g, a.id, t, -3, { targets: [dead] });
  assert.equal(named(g, a.id, 'hand', 'Ornithopter').length, 1);
  obj(g, t).counters.loyalty = 8;
  toTop(g, a.id, 'Solemn Simulacrum');
  const lib = zone(g, a.id, 'library').length;
  use(g, a.id, t, -8); settle(g); answerAll(g, a.id);
  assert.ok(zone(g, a.id, 'library').length <= lib - 10, 'ten exiled (the Simulacrum may fetch a land too)');
  assert.ok(g.zones.battlefield.some((u) => obj(g, u).card === T.ref('Solemn Simulacrum')), 'the artifact came in');
});

test('Tyvar, Jubilant Brawler: summoning-sick creatures use {T} abilities; +1 untaps; −2 mills and returns a cheap creature', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const t = walker(g, a.id, 'Tyvar, Jubilant Brawler', 3);
  const p = put(g, a.id, 'Pinger Test');
  obj(g, p).summoningSick = true;
  const ping = (g.stateFor(a.id).mana.abilities[p] || []).find((x) => /\{T\}/.test(x.text || x.cost || ''));
  assert.ok(ping, 'the tap ability is offered');
  const before = life(g, b);
  g.act(a.id, { type: 'activate', uid: p, index: ping.index, targets: [b.id] }); resolveAll(g);
  assert.equal(before - life(g, b), 1);
  use(g, a.id, t, 1, { targets: [p] });
  assert.ok(!obj(g, p).tapped);
  for (const n of ['Grizzly Bears', 'Island', 'Island']) toTop(g, a.id, n);
  use(g, a.id, t, -2); settle(g);
  answerAll(g, a.id, (x) => x.value === true || /yes/i.test(x.label || '') || x.card === T.ref('Grizzly Bears'));
  assert.ok(g.zones.battlefield.some((u) => obj(g, u).controller === a.id && obj(g, u).card === T.ref('Grizzly Bears')), 'the Bears came back');
});

test("Vraska, Swarm's Eminence: deathtouch hits grow the creature; −2 Assassin destroys a planeswalker it damages", () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const v = walker(g, a.id, "Vraska, Swarm's Eminence", 5);
  const rats = put(g, a.id, 'Typhoid Rats');
  use(g, a.id, v, -2); settle(g);
  const as = tokens(g, a.id).find((u) => obj(g, u).token.name === 'Assassin');
  assert.ok(as && kw(g, as, 'deathtouch'));
  obj(g, as).summoningSick = false;
  const theirs = walker(g, b.id, 'Ajani Resolute', 5);
  toStep(g, a.id, 'attackers');
  g.act(a.id, { type: 'attack', uid: rats, target: b.id });
  g.act(a.id, { type: 'attack', uid: as, at: theirs });
  g.act(a.id, { type: 'declareAttackers' }); resolveAll(g);
  g.act(b.id, { type: 'declareBlockers' }); resolveAll(g);
  g.act(a.id, { type: 'combatDamage' }); resolveAll(g);
  settle(g); answerAll(g, a.id); settle(g);
  assert.equal(obj(g, rats).counters['+1/+1'], 1, 'the Rats hit a player');
  assert.ok(!onField(g, theirs), 'the planeswalker is gone');
  assert.equal(obj(g, as).counters['+1/+1'], 1, 'the Assassin hit a planeswalker');
});

test('Vraska: noncombat damage by a deathtouch creature counts too (a fight, a bite)', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  walker(g, a.id, "Vraska, Swarm's Eminence", 5);
  const rats = put(g, a.id, 'Typhoid Rats');
  const bear = put(g, a.id, 'Grizzly Bears');
  dealDamage(g, obj(g, bear), b.id, 2, { controller: a.id }); settle(g);
  assert.equal(obj(g, bear).counters['+1/+1'] || 0, 0, 'no deathtouch, no counter');
  dealDamage(g, obj(g, rats), b.id, 1, { controller: a.id }); settle(g);
  assert.equal(obj(g, rats).counters['+1/+1'], 1);
});

test('Ajani Resolute: life gain adds loyalty; −4 Ajani’s Pridemate grows; −10 emblem +2/+2', () => {
  const { g, a } = playing();
  toMain(g, a.id);
  const j = walker(g, a.id, 'Ajani Resolute', 2);
  const l = life(g, a);
  use(g, a.id, j, 0); settle(g);
  assert.equal(life(g, a), l + 1);
  assert.equal(loyalty(g, j), 3);
  obj(g, j).counters.loyalty = 6;
  use(g, a.id, j, -4); settle(g);
  const pm = tokens(g, a.id).find((u) => /Pridemate/.test(obj(g, u).token.name));
  assert.ok(pm);
  delete obj(g, j).loyaltyTurn;
  use(g, a.id, j, 0); settle(g);
  assert.deepEqual(pt(g, pm), [3, 3]);
  obj(g, j).counters.loyalty = 10;
  use(g, a.id, j, -10);
  assert.deepEqual(pt(g, pm), [5, 5]);
});
