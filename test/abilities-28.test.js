// Activated abilities and static effects, twenty-eighth round: "Whenever one or more cards are put into exile during
// your turn, … This ability triggers only once each turn." (Stonebinder's Familiar), and Mantle of the Ancients (Auras
// and Equipment back from the graveyard onto the enchanted creature).
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';
import { characteristics } from '../server/game/layers.js';

const EXTRA = [
  ['Familiar Test', '{W}', 'Creature — Spirit Dog', "Whenever one or more cards are put into exile during your turn, put a +1/+1 counter on this creature. This ability triggers only once each turn.", '1/1'],
  ['Banish Test', '{W}', 'Instant', 'Exile target creature.'],
  ['Mantle of the Ancients', '{3}{W}{W}', 'Enchantment — Aura', 'Enchant creature you control\nWhen this Aura enters, return any number of target Aura and/or Equipment cards from your graveyard to the battlefield attached to enchanted creature.\nEnchanted creature gets +1/+1 for each Aura and Equipment attached to it.'],
  ['Blade Test', '{1}', 'Artifact — Equipment', 'Equipped creature gets +1/+0.\nEquip {1}'],
];
const db = dbWith(EXTRA);
const T = table(Object.fromEntries([...EXTRA.map((c) => [c[0], 3]), ['Grizzly Bears', 6], ['Plains', 14]]), db);
const { playing, obj, lands, put, cast, toHand, zone } = T;
function settle(g, pick) {
  for (let i = 0; i < 40; i++) {
    const c = g.choices[0];
    if (c) { g.act(c.pid, { type: 'choose', id: c.id, values: pick ? pick(c) : c.options.slice(0, c.min || 1).map((o) => o.value) }); continue; }
    if (g.zones.stack.length) { for (const p of g.players) { try { g.act(p.id, { type: 'pass' }); } catch { /* not theirs */ } } continue; }
    if (g.priority) { g.tick(g.priority.endsAt); continue; }
    return;
  }
}

test('every card here plays fully', () => {
  for (const name of ['Familiar Test', 'Mantle of the Ancients']) assert.equal(scriptStatus(db.named(name)), 'full', name);
});

test("Stonebinder's Familiar grows once a turn from exile", () => {
  const { g, a, b } = playing(2);
  const fam = put(g, a.id, 'Familiar Test');
  const x = put(g, b.id, 'Grizzly Bears'), y = put(g, b.id, 'Grizzly Bears');
  lands(g, a.id, 'Plains', 'Plains');
  cast(g, a.id, 'Banish Test', { targets: [x] });
  settle(g);
  assert.equal(obj(g, fam).counters['+1/+1'], 1);
  cast(g, a.id, 'Banish Test', { targets: [y] });
  settle(g);
  assert.equal(obj(g, fam).counters['+1/+1'], 1, 'only once each turn');
});

test('Mantle of the Ancients brings the Equipment back onto the creature', () => {
  const { g, a } = playing(2);
  const bears = put(g, a.id, 'Grizzly Bears');
  g.act(a.id, { type: 'move', uid: toHand(g, a.id, 'Blade Test'), to: 'graveyard' });
  const blade = zone(g, a.id, 'graveyard').find((u) => g.cardName(obj(g, u)) === 'Blade Test');
  lands(g, a.id, 'Plains', 'Plains', 'Plains', 'Plains', 'Plains');
  cast(g, a.id, 'Mantle of the Ancients', { targets: [bears] });
  settle(g, (c) => (c.options.some((o) => o.value === blade) ? [blade] : c.options.slice(0, c.min || 1).map((o) => o.value)));
  const back = g.zones.battlefield.find((u) => g.cardName(obj(g, u)) === 'Blade Test');
  assert.ok(back, 'the Equipment is back');
  assert.equal(obj(g, back).attachedTo, bears);
  assert.equal(characteristics(g, obj(g, bears)).power, 2 + 1 + 2, 'its +1/+0 and +1/+1 for each of Mantle and the Blade');
});
