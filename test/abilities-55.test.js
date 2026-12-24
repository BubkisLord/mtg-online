// Activated abilities and static effects, fifty-fifth round: the Sliver Swarm and Family Matters precons. Synapse and Brood Sliver
// ("its controller may …"), Hibernation Sliver (a granted "Pay 2 life" ability on every Sliver), Spiteful Sliver (a granted damage
// trigger), Harsh Mercy, Luminous Broodmoth, Storm of Souls and Stolen by the Fae.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';
import { characteristics, hasKeyword } from '../server/game/layers.js';

const EXTRA = [
  ['Synapse Sliver', '{4}{U}', 'Creature — Sliver', 'Whenever a Sliver deals combat damage to a player, its controller may draw a card.', '3/3'],
  ['Brood Sliver', '{4}{G}', 'Creature — Sliver', 'Whenever a Sliver deals combat damage to a player, its controller may create a 1/1 colorless Sliver creature token.', '3/3'],
  ['Hibernation Sliver', '{U}{B}', 'Creature — Sliver', 'All Slivers have "Pay 2 life: Return this permanent to its owner\'s hand."', '2/2'],
  ['Spiteful Sliver', '{2}{R}', 'Creature — Sliver', 'Sliver creatures you control have "Whenever this creature is dealt damage, it deals that much damage to target player or planeswalker."', '2/2'],
  ['Harsh Mercy', '{2}{W}', 'Sorcery', "Each player chooses a creature type. Destroy all creatures that aren't of a type chosen this way. They can't be regenerated."],
  ['Luminous Broodmoth', '{2}{W}{W}', 'Creature — Insect', "Flying\nWhenever a creature you control without flying dies, return it to the battlefield under its owner's control with a flying counter on it.", '3/4', ['Flying']],
  ['Storm of Souls', '{4}{W}{W}', 'Sorcery', 'Return all creature cards from your graveyard to the battlefield. Each of them is a 1/1 Spirit with flying in addition to its other types. Exile Storm of Souls.'],
  ['Stolen by the Fae', '{X}{U}{U}', 'Sorcery', "Return target creature with mana value X to its owner's hand. You create X 1/1 blue Faerie creature tokens with flying."],
  ['Kill Test', '{B}', 'Instant', 'Destroy target creature.'],
  ['Bolt Test', '{R}', 'Instant', 'Bolt Test deals 1 damage to any target.'],
  ['Bear Test', '{1}{G}', 'Creature — Bear', '', '2/2'],
  ['Giant Test', '{4}{G}', 'Creature — Giant', '', '5/5'],
  ['Sliver Test', '{1}', 'Creature — Sliver', '', '1/1'],
];
const db = dbWith(EXTRA);
const T = table(Object.fromEntries([...EXTRA.map((c) => [c[0], 3]), ['Plains', 10], ['Island', 10], ['Swamp', 6], ['Mountain', 6]]), db);
const { playing, obj, lands, put, cast, zone, toHand } = T;
const named = (g, n) => g.zones.battlefield.filter((u) => g.cardName(obj(g, u)).startsWith(n));
const toYard = (g, pid, name) => { const u = toHand(g, pid, name); const h = zone(g, pid, 'hand'); h.splice(h.indexOf(u), 1); zone(g, pid, 'graveyard').push(u); obj(g, u).zone = 'graveyard'; return u; };
function settle(g, pick = null) {
  for (let i = 0; i < 80; i++) {
    const c = g.choices[0];
    if (c) { const o = (pick && c.options.find((x) => pick(x, c))) || null; g.act(c.pid, { type: 'choose', id: c.id, values: o ? [o.value] : c.options.slice(0, Math.max(1, c.min || 0)).map((x) => x.value) }); continue; }
    const pk = g.players.find((p) => g.stateFor(p.id).peek);
    if (pk) { try { g.act(pk.id, { type: 'peekDone', top: (g.stateFor(pk.id).peek.cards || []).map((x) => x.uid ?? x) }); } catch { g.act(pk.id, { type: 'peekDone' }); } continue; }
    if (g.priority) { g.tick(g.priority.endsAt); continue; }
    return;
  }
}
const attackThrough = (g, a, b, uid, pick) => {
  for (let i = 0; i < 12 && g.turn.step !== 'attackers'; i++) { try { g.act(a.id, { type: 'nextStep' }); } catch { /* */ } settle(g); }
  g.act(a.id, { type: 'attack', uid, target: b.id }); g.act(a.id, { type: 'declareAttackers' }); settle(g, pick);
  try { g.act(b.id, { type: 'declareBlockers' }); } catch { /* */ } settle(g, pick);
  for (let i = 0; i < 6 && !['end', 'main2'].includes(g.turn.step); i++) { try { g.act(a.id, { type: 'nextStep' }); } catch { /* */ } settle(g, pick); }
};

test('statuses', () => {
  for (const n of EXTRA.slice(0, 8).map((c) => c[0])) assert.equal(scriptStatus(db.named(n)), 'full', n);
});

test("Synapse and Brood Sliver: a Sliver's damage brings a card and a token", () => {
  const { g, a, b } = playing(2);
  put(g, a.id, 'Synapse Sliver'); put(g, a.id, 'Brood Sliver');
  const s = put(g, a.id, 'Sliver Test');
  obj(g, s).summoningSick = false;
  const h = zone(g, a.id, 'hand').length;
  attackThrough(g, a, b, s, (o) => o.value === 'yes');
  assert.equal(b.life, 19);
  assert.equal(zone(g, a.id, 'hand').length, h + 1);
  assert.equal(g.zones.battlefield.filter((u) => obj(g, u).token && /Sliver/.test(g.cardName(obj(g, u)))).length, 1);
});

test("Hibernation Sliver: every Sliver can go home for 2 life, an opponent's too", () => {
  const { g, a, b } = playing(2);
  put(g, a.id, 'Hibernation Sliver');
  const theirs = put(g, b.id, 'Sliver Test');
  const idx = g.stateFor(b.id).mana.abilities[theirs].find((v) => /Pay 2 life/.test(v.text)).index;
  g.act(b.id, { type: 'activate', uid: theirs, index: idx }); settle(g);
  assert.equal(b.life, 18);
  assert.ok(zone(g, b.id, 'hand').some((u) => g.cardName(obj(g, u)) === 'Sliver Test'));
});

test('Spiteful Sliver: a damaged Sliver hits back', () => {
  const { g, a, b } = playing(2);
  put(g, a.id, 'Spiteful Sliver');
  const s = put(g, a.id, 'Sliver Test');
  lands(g, b.id, 'Mountain');
  g.turn.active = b.id;
  cast(g, b.id, 'Bolt Test', { targets: [s] }); settle(g, (o) => o.value === b.id);
  assert.equal(b.life, 19);
});

test('Harsh Mercy: only the chosen types survive', () => {
  const { g, a, b } = playing(2);
  put(g, a.id, 'Bear Test');
  put(g, b.id, 'Giant Test'); put(g, b.id, 'Sliver Test');
  lands(g, a.id, 'Plains', 'Plains', 'Plains');
  cast(g, a.id, 'Harsh Mercy'); settle(g, (o, c) => (c.pid === a.id ? o.value === 'Bear' : o.value === 'Giant'));
  assert.equal(named(g, 'Bear Test').length, 1);
  assert.equal(named(g, 'Giant Test').length, 1);
  assert.equal(named(g, 'Sliver Test').length, 0);
});

test('Luminous Broodmoth: a creature without flying returns with a flying counter', () => {
  const { g, a } = playing(2);
  put(g, a.id, 'Luminous Broodmoth');
  const bear = put(g, a.id, 'Bear Test');
  lands(g, a.id, 'Swamp');
  cast(g, a.id, 'Kill Test', { targets: [bear] }); settle(g);
  const back = named(g, 'Bear Test')[0];
  assert.ok(back);
  assert.ok(hasKeyword(g, obj(g, back), 'flying'));
});

test('Storm of Souls: the creature cards come back as 1/1 Spirits with flying', () => {
  const { g, a } = playing(2);
  toYard(g, a.id, 'Giant Test'); toYard(g, a.id, 'Bear Test');
  lands(g, a.id, ...Array(6).fill('Plains'));
  cast(g, a.id, 'Storm of Souls'); settle(g);
  const giant = named(g, 'Giant Test')[0];
  const c = characteristics(g, obj(g, giant));
  assert.equal(c.power, 1); assert.match(c.type, /Giant.*Spirit|Spirit.*Giant/);
  assert.ok(hasKeyword(g, obj(g, giant), 'flying'));
  assert.ok(g.zones.exile.some((u) => g.cardName(obj(g, u)) === 'Storm of Souls'));
});

test('Stolen by the Fae: bounce at mana value X and X Faeries', () => {
  const { g, a, b } = playing(2);
  const bear = put(g, b.id, 'Bear Test');
  lands(g, a.id, 'Island', 'Island', 'Island', 'Island');
  cast(g, a.id, 'Stolen by the Fae', { x: 2, targets: [bear] }); settle(g);
  assert.equal(named(g, 'Bear Test').length, 0);
  assert.equal(g.zones.battlefield.filter((u) => obj(g, u).token && /Faerie/.test(g.cardName(obj(g, u)))).length, 2);
});

const EXTRA2 = [
  ['Deathgorge Scavenger', '{2}{G}', 'Creature — Dinosaur', 'Whenever this creature enters or attacks, you may exile target card from a graveyard. If a creature card is exiled this way, you gain 2 life. If a noncreature card is exiled this way, this creature gets +1/+1 until end of turn.', '3/2'],
  ['Marauding Raptor', '{1}{R}', 'Creature — Dinosaur', 'Creature spells you cast cost {1} less to cast.\nWhenever another creature you control enters, this creature deals 2 damage to it. If a Dinosaur is dealt damage this way, this creature gets +2/+0 until end of turn.', '2/3'],
  ['Dino Test', '{3}{G}', 'Creature — Dinosaur', '', '4/4'],
  ['Bear Test', '{1}{G}', 'Creature — Bear', '', '2/2'],
  ['Shock Test', '{R}', 'Instant', 'Shock Test deals 2 damage to any target.'],
];
const db2 = dbWith(EXTRA2);
const T2 = table(Object.fromEntries([...EXTRA2.map((c) => [c[0], 3]), ['Forest', 14], ['Mountain', 14]]), db2);

test('Deathgorge Scavenger: life for a creature card, a pump for anything else', () => {
  const { g, a } = T2.playing(2);
  const u = T2.toHand(g, a.id, 'Shock Test'); const h = T2.zone(g, a.id, 'hand'); h.splice(h.indexOf(u), 1); T2.zone(g, a.id, 'graveyard').push(u); T2.obj(g, u).zone = 'graveyard';
  T2.lands(g, a.id, 'Forest', 'Forest', 'Forest');
  T2.cast(g, a.id, 'Deathgorge Scavenger'); settle(g, (o) => o.value === u || o.value === true || o.value === 'yes');
  const d = g.zones.battlefield.find((x) => g.cardName(T2.obj(g, x)) === 'Deathgorge Scavenger');
  assert.equal(characteristics(g, T2.obj(g, d)).power, 4);
  assert.ok(g.zones.exile.some((x) => g.cardName(T2.obj(g, x)) === 'Shock Test'));
});

test('Marauding Raptor: 2 damage to each creature that enters; a Dinosaur makes it bigger', () => {
  const { g, a } = T2.playing(2);
  const r = T2.put(g, a.id, 'Marauding Raptor');
  T2.lands(g, a.id, 'Forest', 'Forest', 'Forest');
  T2.cast(g, a.id, 'Dino Test'); settle(g);
  const d = g.zones.battlefield.find((x) => g.cardName(T2.obj(g, x)) === 'Dino Test');
  assert.equal(T2.obj(g, d).damage, 2);
  assert.equal(characteristics(g, T2.obj(g, r)).power, 4);
  T2.lands(g, a.id, 'Forest');
  T2.cast(g, a.id, 'Bear Test'); settle(g);
  assert.equal(g.zones.battlefield.filter((x) => g.cardName(T2.obj(g, x)) === 'Bear Test').length, 0, 'the Bear dies to it');
});
