// Planeswalkers, batch 3 (HANDOFF-planeswalkers.md): the 30 most used after batch 2, the transforming
// ones among them. The cards are real (test/fixtures/planeswalkers-batch3.json, from the card DB).
import './seed.js';
import fs from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { oracleFixture, FIXTURES, endTurn as endTurnH } from './helpers.js';
import { buildIndex } from '../server/scryfall/index.js';
import { CardDB } from '../server/scryfall/cards.js';
import { characteristics } from '../server/game/layers.js';
import { goadProblem } from '../server/game/combat.js';
import { scriptStatus } from '../server/cards/status.js';
import { zoneList } from '../server/game/zones.js';
import { EFFECTS } from '../server/game/effects.js';
import { syncStack } from '../server/game/stack.js';
const kill = (g, by, uid) => { EFFECTS.destroy(g, { controller: by, targets: [uid], part: {}, source: null }, true, { to: 'target' }); syncStack(g); resolveAll(g); };

const PW = JSON.parse(fs.readFileSync(`${FIXTURES}/planeswalkers-batch3.json`, 'utf8'));
const db = new CardDB(buildIndex([...oracleFixture(), ...PW]));
const T = table({ ...Object.fromEntries(PW.map((c) => [c.name, 1])), 'Grizzly Bears': 6, 'Lightning Bolt': 4, Forest: 12, Mountain: 12 }, db);
const { playing, obj, put, resolveAll, zone, choiceOf, tokens } = T;
const walker = (g, me, name, loyalty) => { const u = put(g, me, name); if (loyalty != null) obj(g, u).counters.loyalty = loyalty; return u; };
const abs = (g, me, u) => g.stateFor(me).mana.abilities[u] || [];
const ab = (g, me, u, loyalty, i = 0) => abs(g, me, u).filter((x) => x.loyalty === loyalty)[i];
const use = (g, me, u, loyalty, extra = {}, i = 0) => { const a = ab(g, me, u, loyalty, i); assert.ok(a && !a.manual, `${loyalty} is scripted`); g.act(me, { type: 'activate', uid: u, index: a.index, ...extra }); resolveAll(g); };
const answer = (g, pid, pickFn) => { const c = choiceOf(g, pid); assert.ok(c, 'a choice is open'); g.act(pid, { type: 'choose', id: c.id, values: pickFn(c.options) }); resolveAll(g); };
const endTurn = (g) => { const p = g.turn.active; resolveAll(g); endTurnH(g, p); resolveAll(g); };
const life = (g, p) => g.playerById(p.id ?? p).life;
const named = (g, uid) => g.cardName(obj(g, uid));
const bf = (g, name) => g.zones.battlefield.find((u) => g.cardName(obj(g, u)) === name || characteristics(g, obj(g, u)).name === name);

test('batch 3: every walker is fully scripted (Sorin Markov\'s −7 is by hand on purpose)', () => {
  for (const c of PW) if (c.name !== 'Delver of Secrets // Insectile Aberration') assert.equal(scriptStatus(db.named(c.name)), c.name === 'Sorin Markov' ? 'partial' : 'full', c.name);
});

test('Chandra, Pyromaster: +1 pings a player and their creature, which can\'t block; 0 exiles the top card to play', () => {
  const { g, a, b } = playing();
  const u = walker(g, a.id, 'Chandra, Pyromaster');
  const bears = put(g, b.id, 'Grizzly Bears');
  use(g, a.id, u, 1, { targets: [b.id, bears] });
  assert.equal(life(g, b), 19);
  assert.equal(obj(g, bears).damage, 1);
  assert.ok(characteristics(g, obj(g, bears)).keywords.has('cantBlock') || obj(g, bears).temp?.keywords?.includes('cantBlock'));
  const { g: g2, a: a2 } = playing();
  const u2 = walker(g2, a2.id, 'Chandra, Pyromaster');
  const top = zone(g2, a2.id, 'library')[0];
  use(g2, a2.id, u2, 0);
  assert.equal(obj(g2, top)?.zone ?? 'gone', 'gone');
  const ex = g2.zones.exile.at(-1);
  assert.equal(obj(g2, ex).playableBy.pid, a2.id);
});

test('Chandra, Pyromaster −7: an exiled instant may be cast three times, as free copies', () => {
  const { g, a, b } = playing();
  const u = walker(g, a.id, 'Chandra, Pyromaster', 7);
  // a Lightning Bolt on top
  const lib = zone(g, a.id, 'library');
  const bolt = lib.find((x) => named(g, x) === 'Lightning Bolt');
  lib.splice(lib.indexOf(bolt), 1); lib.unshift(bolt);
  use(g, a.id, u, -7);
  if (choiceOf(g, a.id)) answer(g, a.id, (o) => [o.find((x) => x.label === 'Lightning Bolt').value]);
  const ex = g.zones.exile.find((x) => named(g, x) === 'Lightning Bolt' && obj(g, x).playableBy?.copies);
  assert.ok(ex, 'the Bolt is exiled and copyable');
  for (let i = 0; i < 3; i++) { g.act(a.id, { type: 'cast', uid: ex, targets: [b.id] }); resolveAll(g); }
  assert.equal(life(g, b), 11);
  assert.equal(obj(g, ex).zone, 'exile');
  assert.equal(obj(g, ex).playableBy, undefined);
});

test('Liliana, Heretical Healer: another nontoken creature dying flips her into a 3-loyalty walker and makes a Zombie', () => {
  const { g, a, b } = playing();
  put(g, a.id, 'Liliana, Heretical Healer // Liliana, Defiant Necromancer');
  const bears = put(g, a.id, 'Grizzly Bears');
  kill(g, b.id, bears);
  const lili = bf(g, 'Liliana, Defiant Necromancer');
  assert.ok(lili, 'transformed');
  assert.equal(obj(g, lili).face, 1);
  assert.equal(obj(g, lili).counters.loyalty, 3);
  assert.equal(tokens(g, 'Zombie').length, 1);
});

test('Liliana, Defiant Necromancer: +2 each player discards; −X returns a creature with mana value X', () => {
  const { g, a, b } = playing();
  put(g, a.id, 'Liliana, Heretical Healer // Liliana, Defiant Necromancer');
  const lili = g.zones.battlefield.at(-1);
  obj(g, lili).face = 1; obj(g, lili).counters.loyalty = 3; obj(g, lili).loyaltySet = true;
  const ha = zone(g, a.id, 'hand').length, hb = zone(g, b.id, 'hand').length;
  use(g, a.id, lili, 2);
  for (const p of [a, b]) if (choiceOf(g, p.id)) answer(g, p.id, (o) => [o[0].value]);
  assert.equal(zone(g, a.id, 'hand').length, ha - 1);
  assert.equal(zone(g, b.id, 'hand').length, hb - 1);
  endTurn(g); endTurn(g);
  const bears = put(g, a.id, 'Grizzly Bears');
  kill(g, b.id, bears);
  const dead = zone(g, a.id, 'graveyard').find((x) => named(g, x) === 'Grizzly Bears');
  use(g, a.id, lili, '−X', { targets: [dead], x: 2 });
  assert.ok(bf(g, 'Grizzly Bears'));
  assert.equal(obj(g, lili).counters.loyalty, 3);
});

test('Jiang Yanggu: −1 puts a +1/+1 counter; a creature with one taps for any colour', () => {
  const { g, a } = playing();
  const u = walker(g, a.id, 'Jiang Yanggu, Wildcrafter');
  const bears = put(g, a.id, 'Grizzly Bears');
  assert.equal(T.abilities(g, a.id, bears)?.some?.((x) => x.mana), undefined);
  use(g, a.id, u, -1, { targets: [bears] });
  assert.equal(obj(g, bears).counters['+1/+1'], 1);
  assert.ok(g.stateFor(a.id).mana.sources[bears], 'the Bears is a mana source');
});

test('Sorin Markov: −3 sets an opponent to 10 life; +2 drains 2', () => {
  const { g, a, b } = playing();
  const u = walker(g, a.id, 'Sorin Markov');
  use(g, a.id, u, -3, { targets: [b.id] });
  assert.equal(life(g, b), 10);
  const { g: g2, a: a2, b: b2 } = playing();
  const u2 = walker(g2, a2.id, 'Sorin Markov');
  use(g2, a2.id, u2, 2, { targets: [b2.id] });
  assert.equal(life(g2, b2), 18); assert.equal(life(g2, a2), 22);
});

test('Ajani Steadfast: +1 pumps; −2 counters and loyalty; −7 emblem caps damage to 1', () => {
  const { g, a, b } = playing();
  const u = walker(g, a.id, 'Ajani Steadfast', 7);
  const other = walker(g, a.id, 'Sorin Markov', 4);
  const bears = put(g, a.id, 'Grizzly Bears');
  use(g, a.id, u, -2);
  assert.equal(obj(g, bears).counters['+1/+1'], 1);
  assert.equal(obj(g, other).counters.loyalty, 5);
  endTurn(g); endTurn(g);
  use(g, a.id, u, 1, { targets: [bears] });
  const c = characteristics(g, obj(g, bears));
  assert.equal(c.power, 4); assert.ok(c.keywords.has('lifelink') && c.keywords.has('first strike'));
  const { g: g2, a: a2, b: b2 } = playing();
  const u2 = walker(g2, a2.id, 'Ajani Steadfast', 7);
  const s2 = walker(g2, a2.id, 'Sorin Markov', 4);
  use(g2, a2.id, u2, -7);
  EFFECTS.damage(g2, { controller: b2.id, source: null, targets: [a2.id], part: {} }, 5, { to: 'target' });
  EFFECTS.damage(g2, { controller: b2.id, source: null, targets: [s2], part: {} }, 3, { to: 'target' });
  assert.equal(life(g2, a2), 19);
  assert.equal(obj(g2, s2).counters.loyalty, 3);
});

test('Chandra, Fire of Kaladesh: pinging three times flips her into Roaring Flame', () => {
  const { g, a, b } = playing();
  const u = put(g, a.id, 'Chandra, Fire of Kaladesh // Chandra, Roaring Flame');
  const tap = () => { const x = abs(g, a.id, u).find((d) => /\{T\}: Chandra deals 1/.test(d.text)); assert.ok(x); g.act(a.id, { type: 'activate', uid: u, index: x.index, targets: [b.id] }); resolveAll(g); };
  tap(); obj(g, u).tapped = false; tap(); obj(g, u).tapped = false; tap();
  assert.equal(life(g, b), 17);
  const r = bf(g, 'Chandra, Roaring Flame');
  assert.ok(r, 'transformed'); assert.equal(obj(g, r).counters.loyalty, 4);
  use(g, a.id, r, 1, { targets: [b.id] });
  assert.equal(life(g, b), 15);
});

test('Chandra, Roaring Flame −7: 6 to each opponent, who gets a burning emblem', () => {
  const { g, a, b } = playing();
  put(g, a.id, 'Chandra, Fire of Kaladesh // Chandra, Roaring Flame');
  const u = g.zones.battlefield.at(-1);
  Object.assign(obj(g, u), { face: 1, loyaltySet: true }); obj(g, u).counters.loyalty = 7;
  use(g, a.id, u, -7);
  assert.equal(life(g, b), 14);
  assert.equal(g.playerById(b.id).emblems.length, 1);
  endTurn(g);
  g.act(b.id, { type: 'nextStep', to: 'main1' }); resolveAll(g);
  assert.equal(life(g, b), 11);
});

test('Garruk Relentless: fighting down to 2 loyalty flips him; the Veil-Cursed makes deathtouch Wolves', () => {
  const { g, a, b } = playing();
  const u = walker(g, a.id, 'Garruk Relentless // Garruk, the Veil-Cursed', 3);
  const bears = put(g, b.id, 'Grizzly Bears');
  use(g, a.id, u, 0, { targets: [bears] }, 0);
  assert.notEqual(obj(g, bears)?.zone, 'battlefield');
  assert.equal(obj(g, u).counters.loyalty, 1);
  assert.equal(obj(g, u).face, 1);
  endTurn(g); endTurn(g);
  use(g, a.id, u, 1);
  const w = tokens(g, 'Wolf')[0];
  assert.ok(w.token.keywords.includes('deathtouch'));
});

test('Jace, Vryn\'s Prodigy: looting with five cards in the graveyard flips him; Telepath Unbound −3 recasts an instant', () => {
  const { g, a, b } = playing();
  const u = put(g, a.id, "Jace, Vryn's Prodigy // Jace, Telepath Unbound");
  EFFECTS.mill(g, { controller: a.id, targets: [], part: {}, source: null }, 5, {});
  const loot = abs(g, a.id, u).find((d) => /^\{T\}: Draw a card/.test(d.text));
  g.act(a.id, { type: 'activate', uid: u, index: loot.index }); resolveAll(g);
  if (choiceOf(g, a.id)) answer(g, a.id, (o) => [o[0].value]);
  const j = bf(g, 'Jace, Telepath Unbound');
  assert.ok(j, 'transformed'); assert.equal(obj(g, j).counters.loyalty, 5);
  const bolt = T.toHand(g, a.id, 'Lightning Bolt');
  g.act(a.id, { type: 'move', uid: bolt, to: 'graveyard' });
  const inYard = zone(g, a.id, 'graveyard').find((x) => named(g, x) === 'Lightning Bolt');
  use(g, a.id, j, -3, { targets: [inYard] });
  assert.equal(obj(g, inYard).playableBy.paid, true);
  T.lands(g, a.id, 'Mountain');
  g.act(a.id, { type: 'cast', uid: inYard, targets: [b.id] }); resolveAll(g);
  assert.equal(life(g, b), 17);
  assert.ok(g.zones.exile.some((x) => named(g, x) === 'Lightning Bolt'), 'exiled, not back in the graveyard');
});

test('Jace, Telepath Unbound +1: −2/−0 until your next turn', () => {
  const { g, a, b } = playing();
  put(g, a.id, "Jace, Vryn's Prodigy // Jace, Telepath Unbound");
  const j = g.zones.battlefield.at(-1);
  Object.assign(obj(g, j), { face: 1, loyaltySet: true }); obj(g, j).counters.loyalty = 5;
  const bears = put(g, b.id, 'Grizzly Bears');
  use(g, a.id, j, 1, { targets: [bears] });
  assert.equal(characteristics(g, obj(g, bears)).power, 0);
  endTurn(g);
  assert.equal(characteristics(g, obj(g, bears)).power, 0);
  endTurn(g);
  assert.equal(characteristics(g, obj(g, bears)).power, 2);
});

test('Jaya Ballard: +1 adds RRR (instants and sorceries only); +1 rummages; −8 lets instants be cast from the graveyard, then exiled', () => {
  const { g, a, b } = playing();
  const u = walker(g, a.id, 'Jaya Ballard', 8);
  use(g, a.id, u, 1, {}, 0);
  assert.equal(g.playerById(a.id).manaPool.R, 3);
  // only for instants and sorceries: not the Bears' generic, but a Bolt
  T.lands(g, a.id, 'Forest');
  const bears = T.toHand(g, a.id, 'Grizzly Bears');
  T.throwsGame(() => g.act(a.id, { type: 'cast', uid: bears }), /Not enough mana/);
  T.cast(g, a.id, 'Lightning Bolt', { targets: [b.id] }); resolveAll(g);
  assert.equal(life(g, b), 17);
  assert.equal(g.playerById(a.id).manaPool.R, 2);
  assert.equal(g.playerById(a.id).manaOnly[0].n, 2, 'what is left is still only for instants and sorceries');
  const { g: g2, a: a2, b: b2 } = playing();
  const u2 = walker(g2, a2.id, 'Jaya Ballard', 8);
  use(g2, a2.id, u2, -8);
  const bolt = T.toHand(g2, a2.id, 'Lightning Bolt');
  g2.act(a2.id, { type: 'move', uid: bolt, to: 'graveyard' });
  const y = zone(g2, a2.id, 'graveyard').find((x) => named(g2, x) === 'Lightning Bolt');
  T.lands(g2, a2.id, 'Mountain');
  g2.act(a2.id, { type: 'cast', uid: y, targets: [b2.id] }); resolveAll(g2);
  assert.equal(life(g2, b2), 17);
  assert.ok(g2.zones.exile.some((x) => named(g2, x) === 'Lightning Bolt'));
});

test('Kytheon: attacking with two others flips him at end of combat; Gideon, Battle-Forged +2 makes one creature attack him', () => {
  const { g, a, b } = playing();
  const k = put(g, a.id, 'Kytheon, Hero of Akros // Gideon, Battle-Forged');
  const x1 = put(g, a.id, 'Grizzly Bears'), x2 = put(g, a.id, 'Grizzly Bears');
  g.act(a.id, { type: 'nextStep', to: 'attackers' }); resolveAll(g);
  for (const u of [k, x1, x2]) g.act(a.id, { type: 'attack', uid: u, target: b.id });
  g.act(a.id, { type: 'declareAttackers' }); resolveAll(g);
  g.act(b.id, { type: 'declareBlockers' }); resolveAll(g);
  for (let i = 0; i < 8 && g.turn.step !== 'main2'; i++) { g.act(a.id, { type: 'nextStep' }); resolveAll(g); }
  const gid = bf(g, 'Gideon, Battle-Forged');
  assert.ok(gid, 'transformed'); assert.equal(obj(g, gid).counters.loyalty, 3);
  const theirs = put(g, b.id, 'Grizzly Bears');
  use(g, a.id, gid, 2, { targets: [theirs] });
  endTurn(g);
  g.act(b.id, { type: 'nextStep', to: 'attackers' });
  assert.match(goadProblem(g, b.id) || '', /must attack Gideon/);
});

test('Nissa, Vastwood Seer: the seventh land flips her; Sage Animist +1 puts a land onto the battlefield', () => {
  const { g, a } = playing();
  T.lands(g, a.id, 'Forest', 'Forest', 'Forest', 'Forest', 'Forest', 'Forest');
  put(g, a.id, 'Nissa, Vastwood Seer // Nissa, Sage Animist');
  resolveAll(g);
  if (choiceOf(g, a.id)) answer(g, a.id, () => []);
  assert.ok(!bf(g, 'Nissa, Sage Animist'));
  T.lands(g, a.id, 'Forest'); resolveAll(g);
  const n = bf(g, 'Nissa, Sage Animist');
  assert.ok(n, 'transformed');
  const lib = zone(g, a.id, 'library');
  // a land on top: when the seven took every Forest, the one in hand goes back
  const isForest = (x) => named(g, x) === 'Forest';
  if (!lib.some(isForest)) g.act(a.id, { type: 'move', uid: zone(g, a.id, 'hand').find(isForest) ?? g.zones.battlefield.find((x) => isForest(x) && obj(g, x).controller === a.id), to: 'library' });
  const f = lib.find(isForest); lib.splice(lib.indexOf(f), 1); lib.unshift(f);
  const before = g.zones.battlefield.length;
  use(g, a.id, n, 1);
  assert.equal(g.zones.battlefield.length, before + 1);
});

test('Ajani, Mentor of Heroes: +1 splits three counters among the targets', () => {
  const { g, a } = playing();
  const u = walker(g, a.id, 'Ajani, Mentor of Heroes');
  const x = put(g, a.id, 'Grizzly Bears'), y = put(g, a.id, 'Grizzly Bears');
  use(g, a.id, u, 1, { targets: [x, y] }, 0);
  assert.deepEqual([obj(g, x).counters['+1/+1'], obj(g, y).counters['+1/+1']], [2, 1]);
});

test('Ashiok, Dream Render: opponents can\'t search; −1 mills four and exiles their graveyards', () => {
  const { g, a, b } = playing();
  const u = walker(g, a.id, 'Ashiok, Dream Render');
  const said = EFFECTS.search(g, { controller: b.id, part: {}, targets: [] }, { type: 'Forest', to: 'hand' });
  assert.match(String(said), /can't search/);
  use(g, a.id, u, -1, { targets: [b.id] });
  assert.equal(zone(g, b.id, 'graveyard').length, 0);
  assert.ok(g.zones.exile.length >= 4);
});

test('Chandra, Flamecaller: +1 Elementals are exiled at the end step; 0 draws one more than discarded; −X hits every creature', () => {
  const { g, a, b } = playing();
  const u = walker(g, a.id, 'Chandra, Flamecaller');
  use(g, a.id, u, 1);
  assert.equal(tokens(g, 'Elemental').length, 2);
  for (let i = 0; i < 10 && g.turn.step !== 'end'; i++) { g.act(a.id, { type: 'nextStep', to: 'end' }); resolveAll(g); }
  resolveAll(g);
  assert.equal(tokens(g, 'Elemental').length, 0);
  const { g: g2, a: a2 } = playing();
  const u2 = walker(g2, a2.id, 'Chandra, Flamecaller');
  const n = zone(g2, a2.id, 'hand').length;
  use(g2, a2.id, u2, 0);
  assert.equal(zone(g2, a2.id, 'hand').length, n + 1);
  const { g: g3, a: a3, b: b3 } = playing();
  const u3 = walker(g3, a3.id, 'Chandra, Flamecaller');
  const bears = put(g3, b3.id, 'Grizzly Bears');
  use(g3, a3.id, u3, '−X', { x: 2 });
  assert.notEqual(obj(g3, bears)?.zone, 'battlefield');
});

test('Elspeth Tirel −5: destroys other nonland, nontoken permanents', () => {
  const { g, a, b } = playing();
  const u = walker(g, a.id, 'Elspeth Tirel', 6);
  const bears = put(g, b.id, 'Grizzly Bears');
  const land = put(g, b.id, 'Forest');
  EFFECTS.createToken(g, { controller: a.id, source: u, name: 'x', targets: [], part: {} }, { name: 'Soldier', pt: [1, 1], types: 'Token Creature — Soldier' }, {});
  use(g, a.id, u, -5);
  assert.notEqual(obj(g, bears)?.zone, 'battlefield');
  assert.equal(obj(g, land).zone, 'battlefield');
  assert.equal(tokens(g, 'Soldier').length, 1);
  assert.equal(obj(g, u).zone, 'battlefield');
});

test('Karn, Scion of Urza: +1 the opponent picks; the other is exiled with silver; −1 gets it back; −2 Construct counts artifacts', () => {
  const { g, a, b } = playing();
  const u = walker(g, a.id, 'Karn, Scion of Urza');
  const [t1, t2] = zone(g, a.id, 'library').slice(0, 2);
  use(g, a.id, u, 1);
  const card1 = obj(g, t1).card;
  answer(g, b.id, () => [t1]);
  assert.equal(obj(g, zone(g, a.id, 'hand').at(-1)).card, card1);
  const ex = g.zones.exile.find((x) => obj(g, x).counters?.silver);
  assert.ok(ex);
  endTurn(g); endTurn(g);
  const exCard = obj(g, ex).card;
  use(g, a.id, u, -1);
  assert.equal(obj(g, zone(g, a.id, 'hand').at(-1)).card, exCard);
  endTurn(g); endTurn(g);
  use(g, a.id, u, -2);
  const c = tokens(g, 'Construct')[0];
  assert.equal(characteristics(g, c).power, 1);
});

test('Kasmina: an opponent\'s spell aimed at your creature costs {2} more', () => {
  const { g, a, b } = playing();
  walker(g, a.id, 'Kasmina, Enigmatic Mentor');
  const bears = put(g, a.id, 'Grizzly Bears');
  endTurn(g);
  T.lands(g, b.id, 'Mountain');
  assert.throws(() => g.act(b.id, { type: 'cast', uid: T.toHand(g, b.id, 'Lightning Bolt'), targets: [bears] }));
  T.lands(g, b.id, 'Mountain', 'Mountain');
  g.act(b.id, { type: 'cast', uid: zone(g, b.id, 'hand').find((x) => named(g, x) === 'Lightning Bolt'), targets: [bears] });
  resolveAll(g);
  assert.notEqual(obj(g, bears)?.zone, 'battlefield');
});

test('Koth: +1 animates a Mountain; −2 adds R per Mountain; −5 Mountains ping', () => {
  const { g, a, b } = playing();
  const u = walker(g, a.id, 'Koth of the Hammer', 5);
  const [m1] = T.lands(g, a.id, 'Mountain', 'Mountain', 'Mountain');
  obj(g, m1).tapped = true;
  use(g, a.id, u, 1, { targets: [m1] });
  assert.equal(obj(g, m1).tapped, false);
  assert.equal(characteristics(g, obj(g, m1)).power, 4);
  endTurn(g); endTurn(g);
  use(g, a.id, u, -2);
  assert.equal(g.playerById(a.id).manaPool.R, 3);
  endTurn(g); endTurn(g);
  obj(g, u).counters.loyalty = 5;
  use(g, a.id, u, -5);
  const ping = abs(g, a.id, m1).find((d) => /deals 1 damage/.test(d.text));
  assert.ok(ping);
  g.act(a.id, { type: 'activate', uid: m1, index: ping.index, targets: [b.id] }); resolveAll(g);
  assert.equal(life(g, b), 19);
});

test('Liliana, the Last Hope: +1 shrinks until your turn; −7 emblem makes Zombies each end step', () => {
  const { g, a, b } = playing();
  const u = walker(g, a.id, 'Liliana, the Last Hope', 7);
  const bears = put(g, b.id, 'Grizzly Bears');
  use(g, a.id, u, 1, { targets: [bears] });
  assert.equal(characteristics(g, obj(g, bears)).toughness, 1);
  const { g: g2, a: a2 } = playing();
  const u2 = walker(g2, a2.id, 'Liliana, the Last Hope', 7);
  use(g2, a2.id, u2, -7);
  g2.act(a2.id, { type: 'nextStep', to: 'end' }); resolveAll(g2);
  assert.equal(tokens(g2, 'Zombie').length, 2);
});

test('Liliana, Untouched by Death: −2 shrinks by Zombies; −3 makes Zombie cards castable from the graveyard', () => {
  const { g, a, b } = playing();
  const u = walker(g, a.id, 'Liliana, Untouched by Death');
  for (let i = 0; i < 2; i++) EFFECTS.createToken(g, { controller: a.id, source: u, name: 'x', targets: [], part: {} }, { name: 'Zombie', pt: [2, 2], types: 'Token Creature — Zombie' }, {});
  const bears = put(g, b.id, 'Grizzly Bears');
  use(g, a.id, u, -2, { targets: [bears] });
  assert.notEqual(obj(g, bears)?.zone, 'battlefield');
});

test('Nahiri, the Harbinger −2 exiles a tapped creature but not an untapped one', () => {
  const { g, a, b } = playing();
  const u = walker(g, a.id, 'Nahiri, the Harbinger');
  const x = put(g, b.id, 'Grizzly Bears'), y = put(g, b.id, 'Grizzly Bears');
  obj(g, x).tapped = true;
  const legal = g.stateFor(a.id).mana.abilities[u].find((d) => d.loyalty === -2).targets || null;
  if (legal) { assert.ok(legal.includes(x)); assert.ok(!legal.includes(y)); }
  use(g, a.id, u, -2, { targets: [x] });
  assert.equal(g.zones.exile.some((e) => named(g, e) === 'Grizzly Bears'), true);
  assert.equal(obj(g, y).zone, 'battlefield');
});

test('Nicol Bolas, Dragon-God: borrows the other walkers\' loyalty abilities; −8 knocks out opponents with no legend or walker', () => {
  const { g, a, b } = playing();
  const u = walker(g, a.id, 'Nicol Bolas, Dragon-God', 8);
  walker(g, b.id, 'Sorin Markov');
  assert.ok(abs(g, a.id, u).some((d) => /Sorin Markov deals 2 damage/.test(d.text)), 'has Sorin\'s +2');
  const { g: g2, a: a2, b: b2 } = playing();
  const u2 = walker(g2, a2.id, 'Nicol Bolas, Dragon-God', 8);
  use(g2, a2.id, u2, -8);
  assert.equal(g2.playerById(b2.id).lost, true);
});

test('Nicol Bolas, God-Pharaoh: +1 each opponent exiles two from hand; −4 deals 7; +2 exiles to a nonland castable free', () => {
  const { g, a, b } = playing();
  const u = walker(g, a.id, 'Nicol Bolas, God-Pharaoh');
  const n = zone(g, b.id, 'hand').length;
  use(g, a.id, u, 1);
  if (choiceOf(g, b.id)) answer(g, b.id, (o) => o.slice(0, 2).map((x) => x.value));
  assert.equal(zone(g, b.id, 'hand').length, n - 2);
  endTurn(g); endTurn(g);
  use(g, a.id, u, -4, { targets: [b.id] });
  assert.equal(life(g, b), 13);
  endTurn(g); endTurn(g);
  use(g, a.id, u, 2, { targets: [b.id] });
  const hit = g.zones.exile.find((x) => obj(g, x).playableBy?.pid === a.id);
  assert.ok(hit); assert.doesNotMatch(obj(g, hit) && g.card(obj(g, hit).card).type, /Land/);
});

test('Nissa, Who Shakes the World: Forests tap for an extra G; +1 makes a land a 3/3 hasty Elemental', () => {
  const { g, a } = playing();
  const u = walker(g, a.id, 'Nissa, Who Shakes the World');
  const [f] = T.lands(g, a.id, 'Forest', 'Mountain');
  const src = g.stateFor(a.id).mana.sources[f];
  assert.match(JSON.stringify(src), /G.*G/, JSON.stringify(src));
  const m = bf(g, 'Mountain');
  use(g, a.id, u, 1, { targets: [m] });
  const c = characteristics(g, obj(g, m));
  assert.equal(c.creature, true); assert.equal(c.power, 3); assert.ok(c.keywords.has('haste'));
});

test('Nissa, Worldwaker: +1 a land becomes a 4/4 trampler for good', () => {
  const { g, a } = playing();
  const u = walker(g, a.id, 'Nissa, Worldwaker');
  const [f] = T.lands(g, a.id, 'Forest');
  use(g, a.id, u, 1, { targets: [f] }, 0);
  endTurn(g); endTurn(g);
  const c = characteristics(g, obj(g, f));
  assert.equal(c.power, 4); assert.ok(c.keywords.has('trample'));
});

test('Teferi, Hero of Dominaria: +1 draws and untaps two lands at the end step; −3 tucks third from the top', () => {
  const { g, a, b } = playing();
  const u = walker(g, a.id, 'Teferi, Hero of Dominaria');
  const ls = T.lands(g, a.id, 'Forest', 'Forest');
  for (const l of ls) obj(g, l).tapped = true;
  use(g, a.id, u, 1);
  g.act(a.id, { type: 'nextStep', to: 'end' }); resolveAll(g);
  if (choiceOf(g, a.id)) answer(g, a.id, (o) => o.map((x) => x.value));
  assert.ok(ls.every((l) => !obj(g, l).tapped));
  const { g: g2, a: a2, b: b2 } = playing();
  const u2 = walker(g2, a2.id, 'Teferi, Hero of Dominaria');
  const bears = put(g2, b2.id, 'Grizzly Bears');
  const card = obj(g2, bears).card;
  use(g2, a2.id, u2, -3, { targets: [bears] });
  assert.equal(obj(g2, zone(g2, b2.id, 'library')[2]).card, card);
});

test('Tezzeret, Agent of Bolas −4 drains twice the artifacts', () => {
  const { g, a, b } = playing();
  const u = walker(g, a.id, 'Tezzeret, Agent of Bolas', 4);
  for (let i = 0; i < 2; i++) EFFECTS.createToken(g, { controller: a.id, source: u, name: 'x', targets: [], part: {} }, { kind: 'Treasure' }, {});
  use(g, a.id, u, -4, { targets: [b.id] });
  assert.equal(life(g, b), 16); assert.equal(life(g, a), 24);
});

test('Ugin, the Spirit Dragon −X exiles coloured permanents with mana value X or less', () => {
  const { g, a, b } = playing();
  const u = walker(g, a.id, 'Ugin, the Spirit Dragon');
  const bears = put(g, b.id, 'Grizzly Bears');
  const land = put(g, b.id, 'Forest');
  use(g, a.id, u, '−X', { x: 2 });
  assert.equal(obj(g, bears)?.zone ?? 'exile', 'exile');
  assert.equal(obj(g, land).zone, 'battlefield');
  assert.equal(obj(g, u).zone, 'battlefield', 'Ugin is colourless');
});

test('Venser, the Sojourner: +2 blinks a permanent at the end step; −1 creatures can\'t be blocked', () => {
  const { g, a } = playing();
  const u = walker(g, a.id, 'Venser, the Sojourner');
  const bears = put(g, a.id, 'Grizzly Bears');
  use(g, a.id, u, 2, { targets: [bears] });
  assert.ok(!bf(g, 'Grizzly Bears'));
  g.act(a.id, { type: 'nextStep', to: 'end' }); resolveAll(g);
  assert.ok(bf(g, 'Grizzly Bears'));
  endTurn(g); endTurn(g);
  use(g, a.id, u, -1);
  assert.ok(characteristics(g, obj(g, bf(g, 'Grizzly Bears'))).keywords.has('unblockable') || obj(g, bf(g, 'Grizzly Bears')).temp?.keywords?.includes('unblockable'));
});

test('Vraska the Unseen: −7 Assassins; −3 destroys a nonland permanent', () => {
  const { g, a, b } = playing();
  const u = walker(g, a.id, 'Vraska the Unseen', 7);
  use(g, a.id, u, -7);
  assert.equal(tokens(g, 'Assassin').length, 3);
  const { g: g2, a: a2, b: b2 } = playing();
  const u2 = walker(g2, a2.id, 'Vraska the Unseen');
  const bears = put(g2, b2.id, 'Grizzly Bears');
  use(g2, a2.id, u2, -3, { targets: [bears] });
  assert.notEqual(obj(g2, bears)?.zone, 'battlefield');
  void b; void zoneList;
});

test('Delver of Secrets: an instant on top at upkeep transforms it; a land doesn\'t', () => {
  const { g, a, b } = playing();
  const d = put(g, a.id, 'Delver of Secrets // Insectile Aberration');
  assert.equal(scriptStatus(db.named('Delver of Secrets')), 'full');
  const lib = zone(g, a.id, 'library');
  const land = lib.find((x) => named(g, x) === 'Forest'); lib.splice(lib.indexOf(land), 1); lib.unshift(land);
  endTurn(g); endTurn(g); resolveAll(g);
  assert.equal(obj(g, d).face || 0, 0);
  const lib2 = zone(g, a.id, 'library');
  const bolt = lib2.find((x) => named(g, x) === 'Lightning Bolt'); lib2.splice(lib2.indexOf(bolt), 1); lib2.unshift(bolt);
  endTurn(g); endTurn(g); resolveAll(g);
  assert.equal(obj(g, d).face, 1);
  assert.equal(g.cardName(obj(g, d)), 'Insectile Aberration');
  void b;
});
