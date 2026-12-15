// Card automation, twenty-ninth round: "This spell costs {3} less to cast if it targets a tapped creature"
// (Grounded for Life, Fate of the Sun-Cryst, Ride's End and its "target creature or Vehicle"), Reality
// Shift's manifest, and mana auras: Fertile Ground, Wild Growth and Mirari's Wake.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';
import { characteristics } from '../server/game/layers.js';

const EXTRA = [
  ['Grounded Test', '{3}{W}', 'Instant', 'This spell costs {3} less to cast if it targets a tapped creature.\nDestroy target creature.'],
  ['Fate Test', '{4}{W}', 'Instant', 'This spell costs {2} less to cast if it targets a tapped creature.\nDestroy target nonland permanent.'],
  ['Ride Test', '{4}{W}', 'Instant', "This spell costs {3} less to cast if it targets a tapped permanent.\nExile target creature or Vehicle."],
  ['Cart Test', '{1}', 'Artifact — Vehicle', 'Crew 1', '3/3'],
  ['Rock Test', '{1}', 'Artifact', '{T}: Add {C}.'],
  ['Shift Test', '{1}{U}', 'Instant', 'Exile target creature. Its controller manifests the top card of their library. (That player puts the top card of their library onto the battlefield face down as a 2/2 creature. If it\'s a creature card, it can be turned face up any time for its mana cost.)'],
  ['Fertile Test', '{G}', 'Enchantment — Aura', 'Enchant land\nWhenever enchanted land is tapped for mana, its controller adds an additional one mana of any color.'],
  ['Growth Test', '{G}', 'Enchantment — Aura', 'Enchant land\nWhenever enchanted land is tapped for mana, its controller adds an additional {G}.'],
  ['Wake Test', '{3}{G}{W}', 'Enchantment', 'Creatures you control get +1/+1.\nWhenever you tap a land for mana, add one mana of any type that land produced.'],
  ['Two Test', '{1}{R}', 'Sorcery', 'Two Test deals 2 damage to any target.'],
];
const db = dbWith(EXTRA);
const T = table(Object.fromEntries([...EXTRA.map((c) => [c[0], 2]), ['Grizzly Bears', 4], ['Plains', 10], ['Island', 10], ['Mountain', 10], ['Forest', 10]]), db);
const { playing, obj, lands, put, toHand, zone, throwsGame } = T;
const bf = (g, pid) => g.zones.battlefield.filter((u) => obj(g, u).controller === pid);
function resolve(g) { for (let i = 0; i < 20 && g.zones.stack.length; i++) for (const p of g.players) if (g.zones.stack.length) { try { g.act(p.id, { type: 'pass' }); } catch { /* not theirs */ } } }

test('the drafts: every card here is fully scripted', () => {
  for (const [name] of EXTRA) if (name !== 'Cart Test' && name !== 'Rock Test' && name !== 'Two Test') assert.equal(scriptStatus(db.named(name)), 'full', name);
});

test('Grounded for Life: {W} against a tapped creature, the full {3}{W} against an untapped one', () => {
  const { g, a, b } = playing(2);
  const bears = put(g, b.id, 'Grizzly Bears');
  lands(g, a.id, 'Plains');
  const spell = toHand(g, a.id, 'Grounded Test');
  throwsGame(() => g.act(a.id, { type: 'cast', uid: spell, targets: [bears] }), /mana/i);
  obj(g, bears).tapped = true;
  g.act(a.id, { type: 'cast', uid: spell, targets: [bears] });
  resolve(g);
  assert.equal(obj(g, bears)?.zone === 'battlefield', false, 'destroyed');
});

test('Fate of the Sun-Cryst: a tapped artifact that is no creature gets no discount', () => {
  const { g, a, b } = playing(2);
  const rock = put(g, b.id, 'Rock Test');
  obj(g, rock).tapped = true;
  lands(g, a.id, 'Plains', 'Plains', 'Plains');
  const spell = toHand(g, a.id, 'Fate Test');
  throwsGame(() => g.act(a.id, { type: 'cast', uid: spell, targets: [rock] }), /mana/i);
  const bears = put(g, b.id, 'Grizzly Bears');
  obj(g, bears).tapped = true;
  g.act(a.id, { type: 'cast', uid: spell, targets: [bears] });
  resolve(g);
  assert.equal(bf(g, b.id).includes(bears), false);
});

test("Ride's End: targets a Vehicle, cheaper when it's tapped", () => {
  const { g, a, b } = playing(2);
  const cart = put(g, b.id, 'Cart Test');
  const rock = put(g, b.id, 'Rock Test');
  obj(g, cart).tapped = true;
  lands(g, a.id, 'Plains', 'Plains');
  const spell = toHand(g, a.id, 'Ride Test');
  throwsGame(() => g.act(a.id, { type: 'cast', uid: spell, targets: [rock] }), /target|choose/i);
  g.act(a.id, { type: 'cast', uid: spell, targets: [cart] });
  resolve(g);
  assert.equal(bf(g, b.id).includes(cart), false);
  assert.equal(g.zones.exile.filter((u) => obj(g, u).owner === b.id).length, 1);
});

test('Reality Shift: its controller gets the top card of their library face down as a 2/2', () => {
  const { g, a, b } = playing(2);
  const bears = put(g, b.id, 'Grizzly Bears');
  lands(g, a.id, 'Island', 'Island');
  const top = zone(g, b.id, 'library')[0];
  const lib = zone(g, b.id, 'library').length;
  g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Shift Test'), targets: [bears] });
  resolve(g);
  assert.equal(g.zones.exile.filter((u) => obj(g, u).owner === b.id).length, 1);
  assert.equal(zone(g, b.id, 'library').length, lib - 1);
  const down = bf(g, b.id).map((u) => obj(g, u)).find((o) => o.faceDown);
  assert.ok(down, 'a face-down permanent');
  assert.equal(down.card, obj(g, top)?.card ?? down.card);
  assert.equal(down.controller, b.id);
  const ch = characteristics(g, down);
  assert.deepEqual([ch.power, ch.toughness], [2, 2]);
});

test('Fertile Ground: the enchanted Forest pays {1}{R} alone', () => {
  const { g, a, b } = playing(2);
  const [forest] = lands(g, a.id, 'Forest');
  const aura = put(g, a.id, 'Fertile Test');
  obj(g, aura).attachedTo = forest;
  const life = b.life;
  g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Two Test'), targets: [b.id] });
  resolve(g);
  assert.equal(b.life, life - 2);
  assert.equal(obj(g, forest).tapped, true);
});

test('Wild Growth adds {G} only: the Forest pays {1}{G}-style costs, not {R}', () => {
  const { g, a, b } = playing(2);
  const [forest] = lands(g, a.id, 'Forest');
  const aura = put(g, a.id, 'Growth Test');
  obj(g, aura).attachedTo = forest;
  throwsGame(() => g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Two Test'), targets: [b.id] }), /mana/i);
  g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Rock Test') });
  assert.equal(obj(g, forest).tapped, true);
  assert.equal(g.playerById(a.id).manaPool.G, 1, 'the second {G} floats');
});

test("Mirari's Wake: each Mountain makes {R}{R}", () => {
  const { g, a, b } = playing(2);
  put(g, a.id, 'Wake Test');
  const [m] = lands(g, a.id, 'Mountain');
  const life = b.life;
  g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Two Test'), targets: [b.id] });
  resolve(g);
  assert.equal(b.life, life - 2);
  assert.equal(obj(g, m).tapped, true);
});

test('the bot aims a tapped-target discount spell only at a tapped creature', async () => {
  const { decide } = await import('../server/game/bot.js');
  const { g, a, b } = playing(2);
  for (const u of [...zone(g, a.id, 'hand')]) g.act(a.id, { type: 'move', uid: u, to: 'library' });
  const bears = put(g, b.id, 'Grizzly Bears');
  lands(g, a.id, 'Plains');
  g.playerById(a.id).landsPlayed = 1;
  const spell = toHand(g, a.id, 'Grounded Test');
  let act = decide(g, a.id, () => 0.5);
  assert.notEqual(act.uid, spell, 'not at an untapped creature');
  obj(g, bears).tapped = true;
  act = decide(g, a.id, () => 0.5);
  assert.deepEqual([act.type, act.uid, act.targets], ['cast', spell, [bears]]);
  g.act(a.id, act);
});
