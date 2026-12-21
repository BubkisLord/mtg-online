// Activated abilities and static effects, twenty-second round: "Prevent the next N damage that would be dealt to any
// target this turn" (shields used up by spells and by combat), "can block only creatures with flying", "can't be blocked
// by more than one creature", "can't attack unless defending player controls an Island", "Attacking creatures you
// control get +1/+0", "Return this Aura to its owner's hand", horror lands, and "target artifact creature".
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';
import { characteristics } from '../server/game/layers.js';
import { autoDamage } from '../server/game/combat.js';
import { targetPhrase } from '../server/cards/drafter.js';

const EXTRA = [
  ['Salve Test', '{W}', 'Instant', 'Prevent the next 3 damage that would be dealt to any target this turn.'],
  ['Wall Test', '{2}{W}', 'Creature — Wall', 'Defender\n{T}: Prevent the next 1 damage that would be dealt to any target this turn.', '0/4', ['Defender']],
  ['Aven Test', '{1}{W}', 'Creature — Bird Soldier', 'Flying\nThis creature can block only creatures with flying.', '2/2', ['Flying']],
  ['Rhino Test', '{3}{G}{G}', 'Creature — Rhino', "Trample\nThis creature can't be blocked by more than one creature.", '4/4', ['Trample']],
  ['Serpent Test', '{U}{U}', 'Creature — Fish', "This creature can't attack unless defending player controls an Island.", '4/1'],
  ['Oriflamme Test', '{3}{R}', 'Enchantment', 'Attacking creatures you control get +1/+0.'],
  ['Phobia Test', '{1}{U}', 'Enchantment — Aura', 'Enchant creature\nEnchanted creature gets -5/-0.\n{2}{U}: Return this Aura to its owner\'s hand.'],
  ['Campground Test', '', 'Land', 'This land enters tapped unless a player has 13 or less life.\n{T}: Add {G} or {W}.'],
  ['Spike Test', '{R}', 'Instant', 'Spike Test deals 2 damage to any target.'],
  ['Ornithopter Test', '{0}', 'Artifact Creature — Thopter', 'Flying', '0/2', ['Flying']],
];
const db = dbWith(EXTRA);
const T = table(Object.fromEntries([...EXTRA.map((c) => [c[0], 3]), ['Grizzly Bears', 6], ['Plains', 10], ['Island', 10], ['Forest', 10], ['Mountain', 10]]), db);
const { playing, obj, lands, put, cast, abilities, zone, throwsGame } = T;
function resolve(g) { for (let i = 0; i < 20 && g.zones.stack.length; i++) for (const p of g.players) if (g.zones.stack.length) { try { g.act(p.id, { type: 'pass' }); } catch { /* not theirs */ } } }
const activate = (g, pid, uid, re, extra = {}) => g.act(pid, { type: 'activate', uid, index: abilities(g, pid, uid).find((x) => re.test(x.text)).index, ...extra });
function toBlockers(g, a, attackers) {
  g.act(a.id, { type: 'nextStep', to: 'attackers' });
  for (const [uid, target] of attackers) g.act(a.id, { type: 'attack', uid, target });
  g.act(a.id, { type: 'declareAttackers' });
}

test('every card here plays fully', () => {
  for (const [name] of EXTRA.slice(0, 8)) assert.equal(scriptStatus(db.named(name)), 'full', name);
  assert.equal(targetPhrase('target artifact creature').filter, 'creature.artifact');
});

test('a prevention shield takes damage from a spell, and the rest gets through', () => {
  const { g, a, b } = playing(2);
  lands(g, a.id, 'Plains', 'Mountain', 'Mountain');
  cast(g, a.id, 'Salve Test', { targets: [a.id] });
  resolve(g);
  cast(g, a.id, 'Spike Test', { targets: [a.id] });
  resolve(g);
  assert.equal(a.life, 20, 'two of the three prevented');
  cast(g, a.id, 'Spike Test', { targets: [a.id] });
  resolve(g);
  assert.equal(a.life, 19, 'one left, then one through');
  assert.equal(b.life, 20);
});

test('a Wall shields a blocker in combat, used up once damage is dealt', () => {
  const { g, a, b } = playing(2);
  const bears = put(g, a.id, 'Grizzly Bears');
  const theirs = put(g, b.id, 'Grizzly Bears');
  const wall = put(g, b.id, 'Wall Test');
  toBlockers(g, a, [[bears, b.id]]);
  activate(g, b.id, wall, /Prevent/, { targets: [theirs] });
  resolve(g);
  g.act(b.id, { type: 'block', uid: theirs, attacker: bears });
  g.act(b.id, { type: 'declareBlockers' });
  assert.equal(autoDamage(g).creatures[theirs], 1, 'two less one');
  assert.equal(autoDamage(g).creatures[bears], 2);
});

test('Ascending Aven blocks only flyers; a Rhino takes one blocker at most', () => {
  const { g, a, b } = playing(2);
  const bears = put(g, a.id, 'Grizzly Bears');
  const thopter = put(g, a.id, 'Ornithopter Test');
  const aven = put(g, b.id, 'Aven Test');
  toBlockers(g, a, [[bears, b.id], [thopter, b.id]]);
  throwsGame(() => g.act(b.id, { type: 'block', uid: aven, attacker: bears }), /only creatures with flying/);
  g.act(b.id, { type: 'block', uid: aven, attacker: thopter });
  const { g: g2, a: a2, b: b2 } = playing(2);
  const rhino = put(g2, a2.id, 'Rhino Test');
  const x = put(g2, b2.id, 'Grizzly Bears'), y = put(g2, b2.id, 'Grizzly Bears');
  toBlockers(g2, a2, [[rhino, b2.id]]);
  g2.act(b2.id, { type: 'block', uid: x, attacker: rhino });
  g2.act(b2.id, { type: 'block', uid: y, attacker: rhino });
  throwsGame(() => g2.act(b2.id, { type: 'declareBlockers' }), /more than one creature/);
});

test('the Serpent attacks only a player with an Island; Oriflamme pumps attackers only', () => {
  const { g, a, b } = playing(2);
  const serpent = put(g, a.id, 'Serpent Test');
  const bears = put(g, a.id, 'Grizzly Bears');
  put(g, a.id, 'Oriflamme Test');
  g.act(a.id, { type: 'nextStep', to: 'attackers' });
  throwsGame(() => g.act(a.id, { type: 'attack', uid: serpent, target: b.id }), /Island/);
  put(g, b.id, 'Island');
  g.act(a.id, { type: 'attack', uid: serpent, target: b.id });
  assert.equal(characteristics(g, obj(g, serpent)).power, 5);
  assert.equal(characteristics(g, obj(g, bears)).power, 2, 'not attacking');
});

test('an Aura returns to hand; a horror land enters tapped until someone is at 13 life', () => {
  const { g, a } = playing(2);
  const bears = put(g, a.id, 'Grizzly Bears');
  const phobia = put(g, a.id, 'Phobia Test');
  obj(g, phobia).attachedTo = bears;
  lands(g, a.id, 'Island', 'Island', 'Island');
  activate(g, a.id, phobia, /Return/);
  resolve(g);
  assert.ok(zone(g, a.id, 'hand').includes(phobia) || zone(g, a.id, 'hand').some((u) => g.cardName(obj(g, u)) === 'Phobia Test'));
  const { g: g2, a: a2, b: b2 } = playing(2);
  g2.act(a2.id, { type: 'move', uid: T.toHand(g2, a2.id, 'Campground Test'), to: 'battlefield', play: true });
  const camp = g2.zones.battlefield.find((u) => g2.cardName(obj(g2, u)) === 'Campground Test');
  assert.equal(obj(g2, camp).tapped, true);
  assert.equal(b2.life, 20);
  const { g: g3, a: a3, b: b3 } = playing(2);
  b3.life = 13;
  g3.act(a3.id, { type: 'move', uid: T.toHand(g3, a3.id, 'Campground Test'), to: 'battlefield', play: true });
  assert.equal(obj(g3, g3.zones.battlefield.find((u) => g3.cardName(obj(g3, u)) === 'Campground Test')).tapped, false);
});
