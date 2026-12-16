// Card automation, thirty-second round: ability words read past (Ferocious), "N life for each …"
// (Shamanic Revelation), "Tap two untapped artifacts you control" as a cost (Whirler Rogue), a second
// target only in your main phase (Return to Dust), 3 damage divided among up to three targets
// (Inferno Titan), and destroying by mana value whatever the creature hit this turn controls (Steel Hellkite).
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';
import { runEffect } from '../server/game/effects.js';

const EXTRA = [
  ['Revelation Test', '{3}{G}{G}', 'Sorcery', 'Draw a card for each creature you control.\nFerocious — You gain 4 life for each creature you control with power 4 or greater.'],
  ['Rogue Test', '{2}{U}{U}', 'Creature — Human Rogue Artificer', 'When this creature enters, create two 1/1 colorless Thopter artifact creature tokens with flying.\nTap two untapped artifacts you control: Target creature can\'t be blocked this turn.', '2/2'],
  ['Titan Test', '{4}{R}{R}', 'Creature — Giant', '{R}: This creature gets +1/+0 until end of turn.\nWhenever this creature enters or attacks, it deals 3 damage divided as you choose among one, two, or three targets.', '6/6'],
  ['Giant Test', '{3}{G}', 'Creature — Giant', '', '4/4'],
  ['Relic Test', '{1}', 'Artifact', ''],
  ['Charm Test', '{2}', 'Enchantment', ''],
  ['Return to Dust', '{2}{W}{W}', 'Instant', 'Exile target artifact or enchantment. If you cast this spell during your main phase, you may exile up to one other target artifact or enchantment.'],
  ['Steel Hellkite', '{6}', 'Artifact Creature — Dragon', 'Flying\n{2}: This creature gets +1/+0 until end of turn.\n{X}: Destroy each nonland permanent with mana value X whose controller was dealt combat damage by this creature this turn. Activate only once each turn.', '5/5', ['Flying']],
];
const db = dbWith(EXTRA);
const T = table(Object.fromEntries([...EXTRA.map((c) => [c[0], 2]), ['Grizzly Bears', 4], ['Plains', 10], ['Mountain', 10], ['Forest', 10], ['Island', 10]]), db);
const { playing, obj, lands, put, toHand, zone, throwsGame, tokens, abilities, life } = T;
function resolve(g) { for (let i = 0; i < 20 && g.zones.stack.length; i++) for (const p of g.players) if (g.zones.stack.length) { try { g.act(p.id, { type: 'pass' }); } catch { /* not theirs */ } } }
const ready = (g, pid, name) => { const u = put(g, pid, name); obj(g, u).summoningSick = false; return u; };

test('the drafts: every card here is fully scripted', () => {
  for (const name of ['Revelation Test', 'Rogue Test', 'Titan Test', 'Return to Dust', 'Steel Hellkite']) assert.equal(scriptStatus(db.named(name)), 'full', name);
});

test('Shamanic Revelation: a card per creature, 4 life per creature with power 4 or more', () => {
  const { g, a } = playing(2);
  put(g, a.id, 'Grizzly Bears'); put(g, a.id, 'Giant Test'); put(g, a.id, 'Giant Test');
  lands(g, a.id, 'Forest', 'Forest', 'Forest', 'Forest', 'Forest');
  const rev = toHand(g, a.id, 'Revelation Test');
  const hand = zone(g, a.id, 'hand').length - 1; // the Revelation leaves as it's cast
  const before = life(g, a);
  g.act(a.id, { type: 'cast', uid: rev });
  resolve(g);
  assert.equal(zone(g, a.id, 'hand').length, hand + 3);
  assert.equal(life(g, a), before + 8);
});

test('Whirler Rogue: tapping two untapped artifacts makes a creature unblockable', () => {
  const { g, a } = playing(2);
  const rogue = ready(g, a.id, 'Rogue Test');
  resolve(g); // two Thopters
  const bears = ready(g, a.id, 'Grizzly Bears');
  const thopters = tokens(g, 'Thopter').map((o) => o.uid);
  assert.equal(thopters.length, 2);
  const ab = () => abilities(g, a.id, rogue).find((x) => /Tap two/.test(x.text));
  assert.equal(ab().ok, true);
  g.act(a.id, { type: 'activate', uid: rogue, index: ab().index, targets: [bears] });
  assert.ok(thopters.every((u) => obj(g, u).tapped), 'both Thopters tapped');
  assert.equal(obj(g, rogue).tapped, false);
  resolve(g);
  assert.equal(ab().ok, false, 'none left untapped');
  throwsGame(() => g.act(a.id, { type: 'activate', uid: rogue, index: ab().index, targets: [bears] }));
  // a noncreature artifact goes before the creatures
  obj(g, thopters[0]).tapped = false;
  const relic = put(g, a.id, 'Relic Test');
  g.act(a.id, { type: 'activate', uid: rogue, index: ab().index, targets: [bears] });
  assert.ok(obj(g, relic).tapped && obj(g, thopters[0]).tapped);
});

test('Return to Dust: two targets in your main phase, only one otherwise', () => {
  const { g, a, b } = playing(2);
  const x = put(g, b.id, 'Relic Test'), y = put(g, b.id, 'Charm Test');
  lands(g, a.id, 'Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains');
  g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Return to Dust'), targets: [x, y] });
  resolve(g);
  assert.ok(!g.zones.battlefield.includes(x) && !g.zones.battlefield.includes(y));
  // on the opponent's turn (a's main phase, not b's): one target only
  const { g: g2, a: a2, b: b2 } = playing(2);
  const p = put(g2, a2.id, 'Relic Test'), q = put(g2, a2.id, 'Charm Test');
  lands(g2, b2.id, 'Plains', 'Plains', 'Plains', 'Plains');
  const dust = toHand(g2, b2.id, 'Return to Dust');
  throwsGame(() => g2.act(b2.id, { type: 'cast', uid: dust, targets: [p, q] }), /main phase/);
  g2.act(b2.id, { type: 'cast', uid: dust, targets: [p] });
  resolve(g2);
  assert.ok(!g2.zones.battlefield.includes(p));
  assert.ok(g2.zones.battlefield.includes(q));
});

test('Inferno Titan: 3 damage split by the order of the targets', () => {
  const { g, a, b } = playing(2);
  const titan = put(g, a.id, 'Titan Test');
  const x = put(g, b.id, 'Grizzly Bears'), y = put(g, b.id, 'Giant Test');
  runEffect(g, { damageDivided: 3 }, { controller: a.id, source: titan, targets: [x, y] });
  assert.equal(obj(g, x).damage, 2);
  assert.equal(obj(g, y).damage, 1);
  const before = life(g, b);
  runEffect(g, { damageDivided: 3 }, { controller: a.id, source: titan, targets: [b.id] });
  assert.equal(life(g, b), before - 3);
  const z = put(g, b.id, 'Grizzly Bears');
  runEffect(g, { damageDivided: 3 }, { controller: a.id, source: titan, targets: [z, y, b.id] });
  assert.equal(obj(g, z).damage, 1); assert.equal(life(g, b), before - 4);
});

test('Steel Hellkite: destroys mana value X of the player it hit this turn, nothing otherwise', () => {
  const { g, a, b } = playing(2);
  const kite = ready(g, a.id, 'Steel Hellkite');
  const relic = put(g, b.id, 'Relic Test'), bears = put(g, b.id, 'Grizzly Bears'), mine = put(g, a.id, 'Relic Test');
  lands(g, a.id, 'Mountain', 'Mountain', 'Mountain', 'Mountain');
  const ab = () => abilities(g, a.id, kite).find((x) => /Destroy each/.test(x.text));
  g.act(a.id, { type: 'activate', uid: kite, index: ab().index, x: 1 });
  resolve(g);
  assert.ok(g.zones.battlefield.includes(relic), 'no combat damage yet');
  // it hits b in combat
  const k = obj(g, kite); k.hitTurn = g.turn.number; k.hitPlayers = [b.id];
  k.activatedTurn = null;
  g.act(a.id, { type: 'activate', uid: kite, index: ab().index, x: 1 });
  resolve(g);
  assert.ok(!g.zones.battlefield.includes(relic));
  assert.ok(g.zones.battlefield.includes(bears), 'mana value 2 stays');
  assert.ok(g.zones.battlefield.includes(mine), 'its own controller was not hit');
});

test('combat damage to a player is remembered on the creature for the turn', () => {
  const { g, a, b } = playing(2);
  const kite = ready(g, a.id, 'Steel Hellkite');
  g.act(a.id, { type: 'nextStep', to: 'attackers' });
  g.act(a.id, { type: 'attack', uid: kite, target: b.id });
  g.act(a.id, { type: 'declareAttackers' });
  for (let i = 0; i < 12 && obj(g, kite).hitTurn == null; i++) for (const p of [b, a]) { try { g.act(p.id, { type: 'declareBlockers' }); } catch { /* */ } try { g.act(p.id, { type: 'pass' }); } catch { /* */ } try { g.act(p.id, { type: 'nextStep' }); } catch { /* */ } }
  assert.equal(obj(g, kite).hitTurn, g.turn.number);
  assert.deepEqual(obj(g, kite).hitPlayers, [b.id]);
});

// ---------------- thirty-third round ----------------
const EXTRA2 = [
  ['Expressive Iteration', '{U}{R}', 'Sorcery', 'Look at the top three cards of your library. Put one of them into your hand, put one of them on the bottom of your library, and exile one of them. You may play the exiled card this turn.'],
  ['Cut a Deal', '{2}{W}', 'Sorcery', 'Each opponent draws a card, then you draw a card for each opponent who drew a card this way.'],
  ['Mirage Mirror', '{3}', 'Artifact', '{2}: This artifact becomes a copy of target artifact, creature, enchantment, or land until end of turn.'],
  ['Haven of the Spirit Dragon', '', 'Land', '{T}: Add {C}.\n{T}: Add one mana of any color. Spend this mana only to cast a Dragon creature spell.\n{2}, {T}, Sacrifice this land: Return target Dragon creature card or Ugin planeswalker card from your graveyard to your hand.'],
  ['Dragon Test', '{4}{R}', 'Creature — Dragon', 'Flying', '4/4', ['Flying']],
];
const db2 = dbWith([...EXTRA, ...EXTRA2]);
const T2 = table(Object.fromEntries([...EXTRA2.map((c) => [c[0], 2]), ['Grizzly Bears', 4], ['Island', 10], ['Mountain', 10], ['Plains', 10]]), db2);

test('round 33: these are fully scripted', () => {
  for (const [name] of EXTRA2) if (name !== 'Dragon Test') assert.equal(scriptStatus(db2.named(name)), 'full', name);
});

test('Expressive Iteration: one to hand, one exiled and playable, one on the bottom', () => {
  const { g, a } = T2.playing(2);
  T2.lands(g, a.id, 'Island', 'Mountain');
  const spell = T2.toHand(g, a.id, 'Expressive Iteration');
  const [x, y, z] = T2.zone(g, a.id, 'library').slice(0, 3);
  const zc = T2.obj(g, z).card;
  const hand = T2.zone(g, a.id, 'hand').length - 1;
  g.act(a.id, { type: 'cast', uid: spell });
  resolve(g);
  T2.choose(g, a.id, [y]);
  T2.choose(g, a.id, [z]);
  resolve(g);
  assert.equal(T2.zone(g, a.id, 'hand').length, hand + 1);
  assert.equal(T2.zone(g, a.id, 'library').at(-1), x, 'the other on the bottom');
  assert.equal(T2.zone(g, a.id, 'library').includes(y) || T2.zone(g, a.id, 'library').includes(z), false);
  assert.ok([...g.objects.values()].some((o) => o.zone === 'exile' && o.card === zc && o.playableBy?.pid === a.id), 'exiled and playable');
});

test('Cut a Deal: each opponent draws one, you draw one per opponent', () => {
  const { g, a, b, c } = T2.playing(3);
  T2.lands(g, a.id, 'Plains', 'Plains', 'Plains');
  const deal = T2.toHand(g, a.id, 'Cut a Deal'); // counted after: the seeded hand may hold it already
  const [ha, hb, hc] = [a, b, c].map((p) => T2.zone(g, p.id, 'hand').length);
  g.act(a.id, { type: 'cast', uid: deal });
  resolve(g);
  assert.equal(T2.zone(g, b.id, 'hand').length, hb + 1);
  assert.equal(T2.zone(g, c.id, 'hand').length, hc + 1);
  assert.equal(T2.zone(g, a.id, 'hand').length, ha - 1 + 2, 'the spell left the hand; two cards came in');
});

test('Mirage Mirror: a copy of the target until end of turn', () => {
  const { g, a, b } = T2.playing(2);
  const mirror = T2.put(g, a.id, 'Mirage Mirror');
  const bears = T2.put(g, b.id, 'Grizzly Bears');
  T2.lands(g, a.id, 'Island', 'Island');
  const ab = T2.abilities(g, a.id, mirror)[0];
  g.act(a.id, { type: 'activate', uid: mirror, index: ab.index, targets: [bears] });
  resolve(g);
  assert.match(g.cardName(T2.obj(g, mirror)), /^Grizzly Bears/);
});

test('Haven of the Spirit Dragon: returns a Dragon card, not a Bear', () => {
  const { g, a } = T2.playing(2);
  const haven = T2.put(g, a.id, 'Haven of the Spirit Dragon');
  T2.lands(g, a.id, 'Mountain', 'Mountain');
  const yard = T2.zone(g, a.id, 'graveyard');
  const dragon = T2.toHand(g, a.id, 'Dragon Test'), bear = T2.toHand(g, a.id, 'Grizzly Bears');
  for (const u of [dragon, bear]) { const h = T2.zone(g, a.id, 'hand'); h.splice(h.indexOf(u), 1); yard.push(u); T2.obj(g, u).zone = 'graveyard'; }
  const ab = T2.abilities(g, a.id, haven).find((x) => /Return target/.test(x.text));
  assert.deepEqual(ab.targets, [dragon]);
  g.act(a.id, { type: 'activate', uid: haven, index: ab.index, targets: [dragon] });
  resolve(g);
  assert.ok(T2.zone(g, a.id, 'hand').some((u) => g.cardName(T2.obj(g, u)) === 'Dragon Test'));
});
