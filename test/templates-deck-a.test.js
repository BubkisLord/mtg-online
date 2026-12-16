// Deck templates, most common first (stored decks): firebending, "enters tapped unless you control a basic
// land", umbra armor, and an Aura that returns to hand when put into a graveyard (Rancor).
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';
import { EFFECTS } from '../server/game/effects.js';
import { syncStack } from '../server/game/stack.js';

const ROWS = [
  ['Azula, On the Hunt', '{3}{R}', 'Legendary Creature — Human Noble', 'Firebending 2 (Whenever this creature attacks, add {R}{R}. This mana lasts until end of combat.)', '4/3', ['Firebending']],
  ['Ba Sing Se', '', 'Land', 'This land enters tapped unless you control a basic land.\n{T}: Add {G}.'],
  ['Snake Umbra Test', '{2}{G}', 'Enchantment — Aura', 'Enchant creature\nEnchanted creature gets +1/+1.\nUmbra armor (If enchanted creature would be destroyed, instead remove all damage from it and destroy this Aura.)', null, ['Enchant', 'Umbra armor']],
  ['Rancor', '{G}', 'Enchantment — Aura', 'Enchant creature\nEnchanted creature gets +2/+0 and has trample.\nWhen this Aura is put into a graveyard from the battlefield, return it to its owner\'s hand.', null, ['Enchant']],
];
const db = dbWith(ROWS);
const T = table({ 'Azula, On the Hunt': 2, 'Ba Sing Se': 2, 'Snake Umbra Test': 2, Rancor: 2, 'Grizzly Bears': 6, 'Lightning Bolt': 4, Forest: 20, Mountain: 10 }, db);
const { playing, obj, put, resolveAll, zone } = T;
const gone = (g, u) => !obj(g, u) || obj(g, u).zone !== 'battlefield';
const kill = (g, by, uid) => { EFFECTS.destroy(g, { controller: by, targets: [uid], part: {}, source: null }, true, { to: 'target' }); syncStack(g); resolveAll(g); };
const attach = (g, aura, to) => { obj(g, aura).attachedTo = to; };

test('the templates read as fully scripted', () => {
  for (const n of ['Azula, On the Hunt', 'Ba Sing Se', 'Snake Umbra Test', 'Rancor']) assert.equal(scriptStatus(db.named(n)), 'full', n);
});

test('firebending 2: attacking adds RR that lasts through combat, then empties', () => {
  const { g, a, b } = playing();
  const az = put(g, a.id, 'Azula, On the Hunt'); obj(g, az).sick = false;
  g.act(a.id, { type: 'nextStep', to: 'attackers' }); resolveAll(g);
  g.act(a.id, { type: 'attack', uid: az, target: b.id });
  g.act(a.id, { type: 'declareAttackers' }); resolveAll(g);
  for (const p of g.players) { try { g.act(p.id, { type: 'pass' }); } catch { /* */ } }
  resolveAll(g);
  assert.equal(g.playerById(a.id).manaPool.R, 2);
  for (let i = 0; i < 3 && g.turn.step === 'attackers'; i++) { try { g.act(a.id, { type: 'nextStep' }); } catch { /* */ } resolveAll(g); }
  for (const p of g.players) { try { g.act(p.id, { type: 'declareBlockers' }); } catch { /* */ } } resolveAll(g);
  assert.ok(['blockers', 'damage', 'endCombat'].includes(g.turn.step), g.turn.step);
  assert.equal(g.playerById(a.id).manaPool.R, 2, 'still there in a later combat step');
  for (let i = 0; i < 8 && g.turn.step !== 'main2'; i++) { try { g.act(b.id, { type: 'declareBlockers' }); } catch { /* */ } try { g.act(a.id, { type: 'nextStep' }); } catch { /* */ } resolveAll(g); }
  assert.equal(g.turn.step, 'main2');
  assert.equal(g.playerById(a.id).manaPool.R, 0, 'gone after combat');
});

test('a land that enters tapped unless you control a basic land', () => {
  const { g, a } = playing();
  const u = put(g, a.id, 'Ba Sing Se');
  assert.equal(obj(g, u).tapped, true, 'no basic yet');
  put(g, a.id, 'Forest');
  const u2 = put(g, a.id, 'Ba Sing Se');
  assert.equal(obj(g, u2).tapped, false);
});

test('umbra armor: the Aura is destroyed instead, and the creature keeps no damage', () => {
  const { g, a, b } = playing();
  const bears = put(g, a.id, 'Grizzly Bears');
  const um = put(g, a.id, 'Snake Umbra Test'); attach(g, um, bears);
  kill(g, b.id, bears);
  assert.ok(!gone(g, bears), 'the creature lives');
  assert.ok(gone(g, um), 'the Umbra went instead');
  const um2 = put(g, a.id, 'Snake Umbra Test'); attach(g, um2, bears);
  obj(g, bears).damage = 5; syncStack(g); resolveAll(g);
  assert.ok(!gone(g, bears)); assert.equal(obj(g, bears).damage, 0);
});

test('Rancor goes back to its owner’s hand when it goes to the graveyard', () => {
  const { g, a, b } = playing();
  const bears = put(g, a.id, 'Grizzly Bears');
  const r = put(g, a.id, 'Rancor'); attach(g, r, bears);
  const card = obj(g, r).card;
  kill(g, b.id, bears);
  syncStack(g); resolveAll(g);
  assert.ok(zone(g, a.id, 'hand').some((u) => obj(g, u).card === card), 'Rancor is back in hand');
});
