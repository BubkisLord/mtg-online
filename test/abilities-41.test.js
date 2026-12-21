// Activated abilities and static effects, forty-first round: "Players can't gain life.", "A deck can have any number of
// cards named ~.", the old wording "~ enters the battlefield tapped.", "If ~ would be put into a graveyard from anywhere,
// reveal ~ and shuffle it into its owner's library instead." (Darksteel Colossus).
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';

const EXTRA = [
  ['Torment Test', '{2}{B/R}{B/R}', 'Enchantment', "Players can't gain life.\nDamage can't be prevented."],
  ['Rats Test', '{1}{B}{B}', 'Creature — Rat', 'Deathtouch\nA deck can have any number of cards named Rats Test.', '1/1', ['Deathtouch']],
  ['Madlands Test', '', 'Land', 'Madlands Test enters the battlefield tapped.\n{T}: Add {C}.'],
  ['Colossus Test', '{11}', 'Artifact Creature — Golem', "Trample, indestructible\nIf Colossus Test would be put into a graveyard from anywhere, reveal Colossus Test and shuffle it into its owner's library instead.", '11/11', ['Trample', 'Indestructible']],
  ['Lifegain Test', '{W}', 'Instant', 'You gain 4 life.'],
];
const db = dbWith(EXTRA);
const T = table(Object.fromEntries([...EXTRA.map((c) => [c[0], 4]), ['Plains', 12]]), db);
const { playing, obj, lands, put, cast, zone, toHand } = T;
function settle(g) {
  for (let i = 0; i < 40; i++) {
    const c = g.choices[0];
    if (c) { g.act(c.pid, { type: 'choose', id: c.id, values: c.options.slice(0, Math.max(1, c.min || 0)).map((o) => o.value) }); continue; }
    if (g.zones.stack.length) { for (const p of g.players) { try { g.act(p.id, { type: 'pass' }); } catch { /* not theirs */ } } continue; }
    if (g.priority) { g.tick(g.priority.endsAt); continue; }
    return;
  }
}

test('statuses', () => {
  for (const n of ['Rats Test', 'Madlands Test', 'Colossus Test']) assert.equal(scriptStatus(db.named(n)), 'full', n);
});

test("nobody gains life under the Torment", () => {
  const { g, a, b } = playing(2);
  put(g, b.id, 'Torment Test');
  lands(g, a.id, 'Plains');
  cast(g, a.id, 'Lifegain Test'); settle(g);
  assert.equal(a.life, 20);
});

test('the old "enters the battlefield tapped" wording enters tapped', () => {
  const { g, a } = playing(2);
  g.act(a.id, { type: 'move', uid: toHand(g, a.id, 'Madlands Test'), to: 'battlefield' });
  const m = g.zones.battlefield.find((x) => g.cardName(obj(g, x)) === 'Madlands Test');
  assert.ok(obj(g, m).tapped);
});

test('Darksteel Colossus goes back into the library instead of the graveyard', () => {
  const { g, a } = playing(2);
  const u = toHand(g, a.id, 'Colossus Test');
  const lib = zone(g, a.id, 'library').length;
  g.act(a.id, { type: 'move', uid: u, to: 'graveyard' });
  assert.ok(!zone(g, a.id, 'graveyard').some((x) => g.cardName(obj(g, x)) === 'Colossus Test'));
  assert.equal(zone(g, a.id, 'library').length, lib + 1);
});

test('a Leyline in the opening hand begins the game on the battlefield', () => {
  const ley = [['Leyline Test', '{1}{W}{W}', 'Enchantment', 'If this card is in your opening hand, you may begin the game with it on the battlefield.\nYou have hexproof.']];
  const db2 = dbWith(ley);
  const T2 = table({ 'Leyline Test': 50, Plains: 10 }, db2);
  const { g, a } = T2.playing(2);
  assert.ok(g.zones.battlefield.some((u) => g.cardName(g.objects.get(u)) === 'Leyline Test' && g.objects.get(u).controller === a.id));
  assert.ok(!g.zones.byPlayer[a.id].hand.some((u) => g.cardName(g.objects.get(u)) === 'Leyline Test'));
});
