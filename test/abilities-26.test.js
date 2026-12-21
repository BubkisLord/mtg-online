// Activated abilities and static effects, twenty-sixth round: "Each player can't cast more than one spell each turn"
// (Arcane Laboratory), "Whenever you cast a multicolored spell, you may return this card from your graveyard to your
// hand" (the Eidolons: a trigger that works from the graveyard), and color words in "Whenever you cast a white spell".
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';

const EXTRA = [
  ['Lab Test', '{2}{U}', 'Enchantment', "Each player can't cast more than one spell each turn."],
  ['Eidolon Test', '{3}{W}', 'Enchantment Creature — Spirit', 'Whenever you cast a multicolored spell, you may return this card from your graveyard to your hand.', '2/2'],
  ['Gold Test', '{W}{U}', 'Instant', 'You gain 2 life.'],
  ['White Test', '{W}', 'Instant', 'You gain 1 life.'],
  ['Shrine Test', '{1}{W}', 'Enchantment', 'Whenever you cast a white spell, you gain 1 life.'],
  ['Ghast Test', '{1}{B}', 'Creature — Vampire Spirit', "This creature can't block.\nLandfall — Whenever a land you control enters, you may return this card from your graveyard to the battlefield.", '2/1'],
  ['Traitor Test', '{B}{B}', 'Creature — Spirit', 'Haste\nWhenever another creature is put into your graveyard from the battlefield, you may pay {B}. If you do, return this card from your graveyard to the battlefield.', '1/1', ['Haste']],
  ['Bear Test', '{1}{G}', 'Creature — Bear', '', '2/2'],
];
const db = dbWith(EXTRA);
const T = table(Object.fromEntries([...EXTRA.map((c) => [c[0], 3]), ['Plains', 12], ['Island', 12], ['Swamp', 12]]), db);
const { playing, obj, lands, put, cast, zone, toHand } = T;
function settle(g) {
  for (let i = 0; i < 40; i++) {
    const c = g.choices[0];
    if (c) { g.act(c.pid, { type: 'choose', id: c.id, values: c.options.slice(0, c.min || 1).map((o) => o.value) }); continue; }
    if (g.zones.stack.length) { for (const p of g.players) { try { g.act(p.id, { type: 'pass' }); } catch { /* not theirs */ } } continue; }
    if (g.priority) { g.tick(g.priority.endsAt); continue; }
    return;
  }
}

test('every card here plays fully', () => {
  for (const name of ['Lab Test', 'Eidolon Test', 'Shrine Test', 'Ghast Test', 'Traitor Test']) assert.equal(scriptStatus(db.named(name)), 'full', name);
});

test('Arcane Laboratory allows one spell a turn', () => {
  const { g, a } = playing(2);
  put(g, a.id, 'Lab Test');
  lands(g, a.id, 'Plains', 'Plains');
  cast(g, a.id, 'White Test');
  settle(g);
  assert.throws(() => cast(g, a.id, 'White Test'), /one spell/);
});

test('an Eidolon comes back from the graveyard when a multicolored spell is cast; a white spell feeds the Shrine', () => {
  const { g, a } = playing(2);
  const eid = toHand(g, a.id, 'Eidolon Test');
  g.act(a.id, { type: 'move', uid: eid, to: 'graveyard' });
  assert.ok(zone(g, a.id, 'graveyard').some((u) => g.cardName(obj(g, u)) === 'Eidolon Test'));
  put(g, a.id, 'Shrine Test');
  lands(g, a.id, 'Plains', 'Island', 'Plains');
  cast(g, a.id, 'White Test');
  settle(g);
  assert.ok(zone(g, a.id, 'graveyard').some((u) => g.cardName(obj(g, u)) === 'Eidolon Test'), 'a white spell is not multicolored');
  assert.equal(a.life, 22, 'one from the spell, one from the Shrine');
  cast(g, a.id, 'Gold Test');
  settle(g);
  assert.ok(zone(g, a.id, 'hand').some((u) => g.cardName(obj(g, u)) === 'Eidolon Test'), 'back in hand');
  assert.equal(a.life, 25, 'two from the spell, one from the Shrine (it is white too)');
});

test('Bloodghast returns on landfall; Nether Traitor when another creature dies, not when it does', () => {
  const { g, a } = playing(2);
  g.act(a.id, { type: 'move', uid: toHand(g, a.id, 'Ghast Test'), to: 'graveyard' });
  put(g, a.id, 'Swamp');
  settle(g);
  assert.ok(g.zones.battlefield.some((u) => g.cardName(obj(g, u)) === 'Ghast Test'), 'back on landfall');
  const { g: g2, a: a2 } = playing(2);
  lands(g2, a2.id, 'Swamp');
  const traitor = put(g2, a2.id, 'Traitor Test');
  g2.act(a2.id, { type: 'move', uid: traitor, to: 'graveyard' });
  settle(g2);
  assert.ok(!g2.zones.battlefield.some((u) => g2.cardName(obj(g2, u)) === 'Traitor Test'), 'not from its own death');
  const bear = put(g2, a2.id, 'Bear Test');
  g2.act(a2.id, { type: 'move', uid: bear, to: 'graveyard' });
  settle(g2);
  assert.ok(g2.zones.battlefield.some((u) => g2.cardName(obj(g2, u)) === 'Traitor Test'), 'paid {B}: back');
});
