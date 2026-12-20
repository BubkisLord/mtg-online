// Activated abilities and static effects, tenth round: Auras that turn a permanent into something else (Minimus
// Containment: a Treasure that sacrifices for mana; Imprisoned in the Moon: a colorless land for {C}), Kalain's
// counters for Treasure mana spent, and "cost {1} less for each +1/+1 counter on ~" (Herald of War).
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';
import { characteristics } from '../server/game/layers.js';
import { manaAbilitiesOf, paymentFor } from '../server/game/mana.js';
import { runEffect } from '../server/game/effects.js';

const EXTRA = [
  ['Minimus Test', '{2}{W}', 'Enchantment — Aura', 'Enchant nonland permanent\nEnchanted permanent is a Treasure artifact with "{T}, Sacrifice this artifact: Add one mana of any color," and it loses all other abilities. (If it was a creature, it\'s no longer a creature.)'],
  ['Moon Test', '{2}{U}', 'Enchantment — Aura', 'Enchant creature, land, or planeswalker\nEnchanted permanent is a colorless land with "{T}: Add {C}" and loses all other card types and abilities.'],
  ['Kalain Test', '{1}{B}{R}', 'Legendary Creature — Human Shaman', 'When Kalain Test enters, create a Treasure token.\nOther creatures you control enter with an additional +1/+1 counter on them for each mana from a Treasure spent to cast them.', '2/2'],
  ['Herald Test', '{3}{W}{W}', 'Creature — Angel', 'Flying\nAngel spells and Human spells you cast cost {1} less to cast for each +1/+1 counter on this creature.', '3/3', ['Flying']],
  ['Angel Test', '{3}{W}', 'Creature — Angel', 'Flying', '2/2', ['Flying']],
  ['Rock Test', '{1}', 'Artifact', '{T}: Add {C}{C}.'],
];
const db = dbWith(EXTRA);
const T = table(Object.fromEntries([...EXTRA.map((c) => [c[0], 2]), ['Grizzly Bears', 6], ['Forest', 10], ['Plains', 10], ['Swamp', 8], ['Mountain', 8]]), db);
const { playing, obj, lands, put, toHand, tokens } = T;
function resolve(g) { for (let i = 0; i < 20 && g.zones.stack.length; i++) for (const p of g.players) if (g.zones.stack.length) { try { g.act(p.id, { type: 'pass' }); } catch { /* not theirs */ } } }

test('every card here plays fully', () => {
  for (const [name] of EXTRA.slice(0, 4)) assert.equal(scriptStatus(db.named(name)), 'full', name);
});

test('Minimus Containment: no longer a creature, a Treasure that sacrifices for any colour', () => {
  const { g, a, b } = playing(2);
  const bears = put(g, b.id, 'Grizzly Bears');
  const aura = put(g, a.id, 'Minimus Test');
  obj(g, aura).attachedTo = bears;
  const c = characteristics(g, obj(g, bears));
  assert.ok(!c.creature);
  assert.match(c.type, /Artifact — Treasure/);
  const ab = manaAbilitiesOf(g, obj(g, bears));
  assert.equal(ab.length, 1);
  assert.ok(ab[0].sacrifice && ab[0].choices.length === 5);
  const rock = put(g, b.id, 'Rock Test');
  const aura2 = put(g, a.id, 'Minimus Test');
  obj(g, aura2).attachedTo = rock;
  assert.deepEqual(manaAbilitiesOf(g, obj(g, rock)).map((x) => x.choices.length), [5], 'its own {C}{C} is gone');
});

test('Imprisoned in the Moon: a colorless land that taps for {C}', () => {
  const { g, a, b } = playing(2);
  const bears = put(g, b.id, 'Grizzly Bears');
  const aura = put(g, a.id, 'Moon Test');
  obj(g, aura).attachedTo = bears;
  const c = characteristics(g, obj(g, bears));
  assert.ok(!c.creature && /\bLand\b/.test(c.type));
  assert.deepEqual(c.colors, []);
  assert.deepEqual(manaAbilitiesOf(g, obj(g, bears)).map((x) => x.choices), [[['C']]]);
});

test('Kalain: a counter for each Treasure mana spent on a creature', () => {
  const { g, a } = playing(2);
  put(g, a.id, 'Kalain Test');
  resolve(g);
  runEffect(g, { createToken: { kind: 'Treasure', n: 2 } }, { controller: a.id, source: null, name: 'Test' });
  lands(g, a.id, 'Forest');
  const before = tokens(g, 'Treasure').length;
  const u = toHand(g, a.id, 'Grizzly Bears');
  g.act(a.id, { type: 'cast', uid: u });
  resolve(g);
  const bears = g.zones.battlefield.find((x) => g.cardName(obj(g, x)) === 'Grizzly Bears');
  const spentTreasures = before - tokens(g, 'Treasure').length;
  assert.ok(spentTreasures >= 1, 'a Treasure paid');
  assert.equal(obj(g, bears).counters?.['+1/+1'] || 0, spentTreasures);
});

test('Herald of War: Angel spells cost {1} less for each +1/+1 counter on it', () => {
  const { g, a } = playing(2);
  const h = put(g, a.id, 'Herald Test');
  const angel = toHand(g, a.id, 'Angel Test');
  const bears = toHand(g, a.id, 'Grizzly Bears');
  const me = g.playerById(a.id);
  assert.equal(paymentFor(g, me, obj(g, angel)).cost.less || 0, 0);
  obj(g, h).counters = { '+1/+1': 2 };
  assert.equal(paymentFor(g, me, obj(g, angel)).cost.less, 2);
  assert.equal(paymentFor(g, me, obj(g, bears)).cost.less || 0, 0, 'not a Bear');
});
