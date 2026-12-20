// Activated abilities and static effects, twelfth round: Curse of the Swine (X targets, a token for each controller),
// Spectral Deluge (toughness X or less, X counted on resolution), Army of the Damned (thirteen), Syphon Flesh ("for
// each creature sacrificed this way"), Devouring Tendrils ("When the permanent you don't control dies this turn"),
// a legendary whose first word is its own subtype (Sliver Hivelord: "Sliver creatures you control" stays Slivers),
// Carrion Grub (the greatest power among creature cards in your graveyard), Hooded Horror (unblockable while the
// defender has the most creatures).
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';
import { characteristics, hasKeyword } from '../server/game/layers.js';
import { cantBlock } from '../server/game/combat.js';

const EXTRA = [
  ['Swine Test', '{X}{U}{U}', 'Sorcery', 'Exile X target creatures. For each creature exiled this way, its controller creates a 2/2 green Boar creature token.'],
  ['Deluge Test', '{4}{U}{U}', 'Sorcery', "Return each creature your opponents control with toughness X or less to its owner's hand, where X is the number of Islands you control."],
  ['Army Test', '{5}{B}{B}{B}', 'Sorcery', 'Create thirteen tapped 2/2 black Zombie creature tokens.'],
  ['Syphon Test', '{4}{B}', 'Sorcery', 'Each other player sacrifices a creature of their choice. You create a 2/2 black Zombie creature token for each creature sacrificed this way.'],
  ['Tendrils Test', '{1}{G}', 'Instant', "Target creature you control deals damage equal to its power to target creature or planeswalker you don't control. When the permanent you don't control dies this turn, you gain 2 life."],
  ['Sliver Overlord Test', '{W}{U}{B}{R}{G}', 'Legendary Creature — Sliver', 'Sliver creatures you control have indestructible.', '5/5'],
  ['Grub Test', '{2}{B}', 'Creature — Zombie', 'This creature gets +X/+0, where X is the greatest power among creature cards in your graveyard.', '1/5'],
  ['Horror Test', '{3}{B}{B}', 'Creature — Horror', "This creature can't be blocked as long as defending player controls the most creatures or is tied for the most.", '4/4'],
  ['Sliver Test', '{1}{W}', 'Creature — Sliver', '', '2/2'],
  ['Wall Test', '{1}{U}', 'Creature — Wall', 'Defender', '0/4', ['Defender']],
  ['Giant Test', '{4}{R}', 'Creature — Giant', '', '6/6'],
];
const db = dbWith(EXTRA);
const T = table(Object.fromEntries([...EXTRA.map((c) => [c[0], 2]), ['Grizzly Bears', 6], ['Forest', 10], ['Island', 10], ['Plains', 10], ['Swamp', 12], ['Mountain', 8]]), db);
const { playing, obj, lands, put, toHand, zone, cast, choiceOf, tokens } = T;
function resolve(g) { for (let i = 0; i < 20 && g.zones.stack.length; i++) for (const p of g.players) if (g.zones.stack.length) { try { g.act(p.id, { type: 'pass' }); } catch { /* not theirs */ } } }
const on = (g, u) => g.zones.battlefield.includes(u);
const toGrave = (g, pid, name) => { const u = toHand(g, pid, name); g.act(pid, { type: 'move', uid: u, to: 'graveyard' }); return u; };

test('every card here plays fully', () => {
  for (const [name, , , text] of EXTRA.slice(0, 8)) assert.equal(scriptStatus(db.named(name)), 'full', name);
});

test('Curse of the Swine: X creatures exiled, a Boar for each one\'s controller', () => {
  const { g, a, b } = playing(2);
  const theirs = put(g, b.id, 'Grizzly Bears'), mine = put(g, a.id, 'Grizzly Bears');
  lands(g, a.id, 'Island', 'Island', 'Island', 'Island');
  cast(g, a.id, 'Swine Test', { x: 2, targets: [theirs, mine] });
  resolve(g);
  assert.ok(!on(g, theirs) && !on(g, mine));
  const boars = tokens(g, 'Boar');
  assert.deepEqual(boars.map((o) => o.controller).sort(), [a.id, b.id].sort());
});

test('Spectral Deluge counts Islands when it resolves', () => {
  const { g, a, b } = playing(2);
  const bears = put(g, b.id, 'Grizzly Bears'), wall = put(g, b.id, 'Wall Test'), mine = put(g, a.id, 'Grizzly Bears');
  lands(g, a.id, 'Island', 'Island', 'Island', 'Plains', 'Plains', 'Plains');
  cast(g, a.id, 'Deluge Test');
  resolve(g);
  assert.ok(!on(g, bears) && on(g, wall) && on(g, mine), 'three Islands: toughness 3 or less, opponents only');
});

test('Army of the Damned makes thirteen tapped Zombies; Syphon Flesh a Zombie per creature sacrificed', () => {
  const { g, a, b } = playing(2);
  lands(g, a.id, 'Swamp', 'Swamp', 'Swamp', 'Mountain', 'Mountain', 'Mountain', 'Mountain', 'Mountain');
  cast(g, a.id, 'Army Test');
  resolve(g);
  const z = tokens(g, 'Zombie');
  assert.equal(z.length, 13);
  assert.ok(z.every((o) => o.tapped));
  const bears = put(g, b.id, 'Grizzly Bears');
  lands(g, a.id, 'Swamp', 'Plains', 'Plains', 'Plains', 'Plains');
  cast(g, a.id, 'Syphon Test');
  resolve(g);
  const ch = choiceOf(g, b.id);
  if (ch) { g.act(b.id, { type: 'choose', id: ch.id, values: [ch.options[0].value] }); resolve(g); }
  assert.ok(!on(g, bears));
  assert.equal(tokens(g, 'Zombie').length, 14);
});

test('Devouring Tendrils: the life comes only when the creature it hit dies', () => {
  const { g, a, b } = playing(2);
  const giant = put(g, a.id, 'Giant Test'), bears = put(g, b.id, 'Grizzly Bears');
  lands(g, a.id, 'Forest', 'Forest');
  cast(g, a.id, 'Tendrils Test', { targets: [giant, bears] });
  resolve(g);
  assert.ok(!on(g, bears));
  assert.equal(a.life, 22);
  const bear2 = put(g, a.id, 'Grizzly Bears'), wall = put(g, b.id, 'Wall Test');
  lands(g, a.id, 'Forest', 'Forest');
  cast(g, a.id, 'Tendrils Test', { targets: [bear2, wall] });
  resolve(g);
  assert.ok(on(g, wall));
  assert.equal(a.life, 22, 'the wall lives: no life');
});

test('a legendary named for its own subtype still means Slivers (Sliver Hivelord)', () => {
  const { g, a } = playing(2);
  put(g, a.id, 'Sliver Overlord Test');
  const s = put(g, a.id, 'Sliver Test'), bears = put(g, a.id, 'Grizzly Bears');
  assert.ok(hasKeyword(g, obj(g, s), 'indestructible'));
  assert.ok(!hasKeyword(g, obj(g, bears), 'indestructible'));
});

test('Carrion Grub counts the biggest creature card in your graveyard; Hooded Horror needs the defender ahead', () => {
  const { g, a, b } = playing(2);
  const grub = put(g, a.id, 'Grub Test');
  assert.equal(characteristics(g, obj(g, grub)).power, 1);
  toGrave(g, a.id, 'Giant Test');
  toGrave(g, a.id, 'Grizzly Bears');
  assert.equal(characteristics(g, obj(g, grub)).power, 7);
  const horror = put(g, a.id, 'Horror Test');
  const blocker = put(g, b.id, 'Grizzly Bears');
  // a has grub + horror (2), b has 1: b isn't ahead, so it may block
  assert.ok(!cantBlock(g, obj(g, blocker), obj(g, horror)));
  put(g, b.id, 'Grizzly Bears');
  assert.ok(cantBlock(g, obj(g, blocker), obj(g, horror)), 'tied: it can\'t be blocked');
});
