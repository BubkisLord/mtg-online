// Card automation, thirtieth round: Eerie (the enchantment half), "You may play lands from your graveyard",
// "untap up to one other target creature", "As long as you've lost life this turn", "When ~ dies, put its
// counters on target creature you control", player hexproof (Shalai), and Giada's Angel counters.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';
import { hasKeyword } from '../server/game/layers.js';

const EXTRA = [
  ['Tracker Test', '{2}{U}', 'Creature — Human Detective', 'Flash\nEerie — Whenever an enchantment you control enters and whenever you fully unlock a Room, draw a card.', '2/3'],
  ['Charm Test', '{W}', 'Enchantment', 'When this enchantment enters, you gain 1 life.'],
  ['Warden Test', '{3}{G}', 'Creature — Elemental', 'You may play lands from your graveyard.', '2/2'],
  ['Regenta Test', '{2}{G}', 'Creature — Dinosaur', 'Vigilance\nWhenever this creature attacks, untap up to one other target creature.', '3/3'],
  ['Channeler Test', '{1}{W}', 'Creature — Bat Cleric', "As long as you've lost life this turn, this creature has flying and vigilance.\nWhenever you gain life, put a +1/+1 counter on this creature.\nWhen this creature dies, put its counters on target creature you control.", '2/1'],
  ['Shalai Test', '{3}{G}', 'Legendary Creature — Angel', 'Flying\nYou, planeswalkers you control, and other creatures you control have hexproof.', '3/4'],
  ['Giada Test', '{1}{W}', 'Legendary Creature — Angel', 'Flying, vigilance\nEach other Angel you control enters with an additional +1/+1 counter on it for each Angel you already control.', '2/2'],
  ['Angel Test', '{3}{W}', 'Creature — Angel', 'Flying', '3/3'],
  ['Bolt Test', '{R}', 'Instant', 'Bolt Test deals 3 damage to any target.'],
  ['Kill Test', '{B}', 'Instant', 'Destroy target creature.'],
];
const db = dbWith(EXTRA);
const T = table(Object.fromEntries([...EXTRA.map((c) => [c[0], 2]), ['Grizzly Bears', 4], ['Plains', 10], ['Swamp', 10], ['Mountain', 10], ['Forest', 10]]), db);
const { playing, obj, lands, put, toHand, zone, throwsGame } = T;
function resolve(g) { for (let i = 0; i < 20 && g.zones.stack.length; i++) for (const p of g.players) if (g.zones.stack.length) { try { g.act(p.id, { type: 'pass' }); } catch { /* not theirs */ } } }

test('the drafts: every card here is fully scripted', () => {
  for (const [name] of EXTRA) assert.equal(scriptStatus(db.named(name)), 'full', name);
});

test('Eerie: an enchantment entering under your control draws a card', () => {
  const { g, a } = playing(2);
  put(g, a.id, 'Tracker Test');
  lands(g, a.id, 'Plains');
  const charm = toHand(g, a.id, 'Charm Test'); // before counting: it may already be in the opening hand
  const hand = zone(g, a.id, 'hand').length;
  g.act(a.id, { type: 'cast', uid: charm });
  resolve(g);
  assert.equal(zone(g, a.id, 'hand').length, hand, 'the Charm came and went; one card drawn');
});

test('You may play lands from your graveyard', () => {
  const { g, a } = playing(2);
  g.act(a.id, { type: 'move', uid: toHand(g, a.id, 'Forest'), to: 'graveyard' });
  const yardForest = zone(g, a.id, 'graveyard').at(-1);
  throwsGame(() => g.act(a.id, { type: 'move', uid: yardForest, to: 'battlefield', play: true }), /graveyard/);
  put(g, a.id, 'Warden Test');
  g.act(a.id, { type: 'move', uid: yardForest, to: 'battlefield', play: true });
  assert.equal(a.landsPlayed, 1);
});

test('Triceraton Regenta: attacking untaps another creature', () => {
  const { g, a, b } = playing(2);
  const r = put(g, a.id, 'Regenta Test');
  obj(g, r).summoningSick = false;
  const bears = put(g, a.id, 'Grizzly Bears');
  obj(g, bears).tapped = true;
  g.act(a.id, { type: 'nextStep', to: 'attackers' });
  g.act(a.id, { type: 'attack', uid: r, target: b.id });
  g.act(a.id, { type: 'declareAttackers' });
  const c = g.choices.find((q) => q.pid === a.id);
  if (c) g.act(a.id, { type: 'choose', id: c.id, values: [bears] });
  resolve(g);
  assert.equal(obj(g, bears).tapped, false);
});

test('Essence Channeler: flying once you lost life this turn; its counters move when it dies', () => {
  const { g, a, b } = playing(2);
  const c = put(g, a.id, 'Channeler Test');
  const bears = put(g, a.id, 'Grizzly Bears');
  assert.equal(hasKeyword(g, obj(g, c), 'flying'), false);
  lands(g, b.id, 'Mountain', 'Swamp');
  g.act(b.id, { type: 'cast', uid: toHand(g, b.id, 'Bolt Test'), targets: [a.id] });
  resolve(g);
  assert.equal(hasKeyword(g, obj(g, c), 'flying'), true);
  obj(g, c).counters['+1/+1'] = 2;
  g.act(b.id, { type: 'cast', uid: toHand(g, b.id, 'Kill Test'), targets: [c] });
  resolve(g);
  assert.equal(obj(g, bears).counters['+1/+1'], 2);
});

test('Shalai: opponents can\'t target you or your other creatures; Shalai itself can be', () => {
  const { g, a, b } = playing(2);
  const s = put(g, a.id, 'Shalai Test');
  const bears = put(g, a.id, 'Grizzly Bears');
  lands(g, b.id, 'Mountain', 'Mountain', 'Mountain');
  throwsGame(() => g.act(b.id, { type: 'cast', uid: toHand(g, b.id, 'Bolt Test'), targets: [a.id] }));
  throwsGame(() => g.act(b.id, { type: 'cast', uid: toHand(g, b.id, 'Bolt Test'), targets: [bears] }));
  g.act(b.id, { type: 'cast', uid: toHand(g, b.id, 'Bolt Test'), targets: [s] });
  resolve(g);
  lands(g, a.id, 'Mountain');
  const life = a.life;
  g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Bolt Test'), targets: [a.id] });
  resolve(g);
  assert.equal(a.life, life - 3, 'its controller can still target themself');
});

test('Giada: each other Angel enters with a counter for each Angel already there', () => {
  const { g, a } = playing(2);
  put(g, a.id, 'Giada Test');
  const one = put(g, a.id, 'Angel Test');
  assert.equal(obj(g, one).counters['+1/+1'], 1);
  const two = put(g, a.id, 'Angel Test');
  assert.equal(obj(g, two).counters['+1/+1'], 2);
});
