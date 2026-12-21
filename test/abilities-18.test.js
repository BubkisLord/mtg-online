// Activated abilities and static effects, eighteenth round: "discard a card or pay {5}" as an additional cost
// (Lightning Axe), "Each creature deals 1 damage to its controller" (Rakdos Charm), an Aura on a Forest adding a mana of
// the chosen color (Utopia Sprawl: "Enchant Forest", "As this Aura enters, choose a color"), and "where X is the number
// of creature cards in target player's graveyard" (Corpse Augur).
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';
import { manaSources } from '../server/game/mana.js';
import { runEffect } from '../server/game/effects.js';
import { countOf } from '../server/game/targets-filter.js';

const EXTRA = [
  ['Axe Test', '{R}', 'Instant', 'As an additional cost to cast this spell, discard a card or pay {5}.\nAxe Test deals 5 damage to target creature.'],
  ['Charm Test', '{B}{R}', 'Instant', "Choose one —\n• Exile target player's graveyard.\n• Destroy target artifact.\n• Each creature deals 1 damage to its controller."],
  ['Sprawl Test', '{G}', 'Enchantment — Aura', 'Enchant Forest\nAs this Aura enters, choose a color.\nWhenever enchanted Forest is tapped for mana, its controller adds an additional one mana of the chosen color.'],
  ['Augur Test', '{3}{B}', 'Creature — Zombie Wizard', "When this creature dies, you draw X cards and you lose X life, where X is the number of creature cards in target player's graveyard.", '4/2'],
  ['Ogre Test', '{4}{R}', 'Creature — Ogre', '', '5/5'],
];
const db = dbWith(EXTRA);
const T = table(Object.fromEntries([...EXTRA.map((c) => [c[0], 2]), ['Grizzly Bears', 6], ['Forest', 10], ['Mountain', 14], ['Swamp', 8]]), db);
const { playing, obj, lands, put, toHand, zone, cast } = T;
function resolve(g) { for (let i = 0; i < 20 && g.zones.stack.length; i++) for (const p of g.players) if (g.zones.stack.length) { try { g.act(p.id, { type: 'pass' }); } catch { /* not theirs */ } } }
const on = (g, u) => g.zones.battlefield.includes(u);

test('every card here plays fully', () => {
  for (const [name] of EXTRA.slice(0, 4)) assert.equal(scriptStatus(db.named(name)), 'full', name);
});

test('Lightning Axe: a card discarded, or {5} more', () => {
  const { g, a, b } = playing(2);
  const one = put(g, b.id, 'Ogre Test'), two = put(g, b.id, 'Ogre Test');
  lands(g, a.id, 'Mountain');
  const card = toHand(g, a.id, 'Grizzly Bears');
  cast(g, a.id, 'Axe Test', { targets: [one], discard: card });
  resolve(g);
  assert.ok(!on(g, one));
  assert.ok(zone(g, a.id, 'graveyard').some((u) => g.cardName(obj(g, u)) === 'Grizzly Bears'));
  lands(g, a.id, 'Mountain');
  assert.throws(() => cast(g, a.id, 'Axe Test', { targets: [two] }), /mana|pay/i, 'one Mountain is not {R}{5}');
  lands(g, a.id, 'Mountain', 'Mountain', 'Mountain', 'Mountain', 'Mountain');
  const h = zone(g, a.id, 'hand').length;
  cast(g, a.id, 'Axe Test', { targets: [two] });
  resolve(g);
  assert.ok(!on(g, two));
  assert.ok(zone(g, a.id, 'hand').length <= h, 'nothing else discarded');
});

test('Rakdos Charm: each creature hits its controller', () => {
  const { g, a, b } = playing(2);
  put(g, a.id, 'Grizzly Bears');
  put(g, b.id, 'Grizzly Bears'); put(g, b.id, 'Ogre Test');
  const [la, lb] = [a.life, b.life];
  runEffect(g, { creaturesHitControllers: 1 }, { controller: a.id, source: null, targets: [] });
  assert.equal(a.life, la - 1);
  assert.equal(b.life, lb - 2);
});

test('Utopia Sprawl adds a mana of the chosen color', () => {
  const { g, a } = playing(2);
  lands(g, a.id, 'Forest');
  const forest = g.zones.battlefield.find((u) => obj(g, u).controller === a.id && g.cardName(obj(g, u)) === 'Forest');
  const aura = put(g, a.id, 'Sprawl Test');
  obj(g, aura).attachedTo = forest;
  obj(g, aura).chosenColor = 'U';
  const src = manaSources(g, a.id).find((x) => x.uid === forest);
  assert.deepEqual(src.units, [['G'], ['U']]);
});

test('Corpse Augur counts creature cards in the target player\'s graveyard', () => {
  const { g, a, b } = playing(2);
  for (const n of ['Grizzly Bears', 'Ogre Test', 'Forest']) { const u = toHand(g, b.id, n); g.act(b.id, { type: 'move', uid: u, to: 'graveyard' }); }
  assert.equal(countOf(g, 'targetGrave:creature', { controller: a.id, targets: [b.id] }), 2);
  assert.equal(countOf(g, 'targetGrave:', { controller: a.id, targets: [b.id] }), 3);
});
