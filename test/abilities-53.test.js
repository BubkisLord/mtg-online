// Activated abilities and static effects, fifty-third round: the Squirreled Away precon's one-off cards. Nested Shambler ("where X
// is this creature's power" as it died), Honored Dreyleader ("other Squirrel and/or Food you control"), Skyfisher Spider ("exile
// this card from your graveyard"), Windgrace's Judgment, Swarmyard Massacre and Cache Grab.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';
import { characteristics } from '../server/game/layers.js';

const EXTRA = [
  ['Nested Shambler', '{B}', 'Creature — Zombie', "When this creature dies, create X tapped 1/1 green Squirrel creature tokens, where X is this creature's power.", '1/1'],
  ['Honored Dreyleader', '{2}{G}', 'Creature — Squirrel Warrior', 'Trample\nWhen this creature enters, put a +1/+1 counter on it for each other Squirrel and/or Food you control.\nWhenever another Squirrel or Food you control enters, put a +1/+1 counter on this creature.', '1/1', ['Trample']],
  ['Skyfisher Spider', '{2}{B}{G}', 'Creature — Spider', 'Reach\nWhen this creature enters, you may sacrifice another creature. When you do, destroy target nonland permanent.\nWhen this creature dies, you may gain 1 life for each creature card in your graveyard. If you do, exile this card from your graveyard.', '3/3', ['Reach']],
  ["Windgrace's Judgment", '{3}{B}{G}', 'Instant', 'For any number of opponents, destroy target nonland permanent that player controls.'],
  ['Swarmyard Massacre', '{3}{B}{B}', 'Sorcery', "Create two 1/1 green Squirrel creature tokens. Then each creature that isn't an Insect, Rat, Spider, or Squirrel gets -1/-1 until end of turn for each creature you control that's an Insect, Rat, Spider, or Squirrel."],
  ['Cache Grab', '{1}{G}', 'Instant', 'Mill four cards. You may put a permanent card from among the cards milled this way into your hand. If you control a Squirrel or returned a Squirrel card to your hand this way, create a Food token.'],
  ['Kill Test', '{B}', 'Instant', 'Destroy target creature.'],
  ['Pump Test', '{G}', 'Instant', 'Target creature gets +2/+0 until end of turn.'],
  ['Squirrel Test', '{G}', 'Creature — Squirrel', '', '1/1'],
  ['Giant Test', '{4}{G}', 'Creature — Giant', '', '5/5'],
  ['Rat Test', '{B}', 'Creature — Rat', '', '1/2'],
];
const db = dbWith(EXTRA);
const T = table(Object.fromEntries([...EXTRA.map((c) => [c[0], 3]), ['Swamp', 14], ['Forest', 14]]), db);
const { playing, obj, lands, put, cast, zone, toHand } = T;
const named = (g, n) => g.zones.battlefield.filter((u) => g.cardName(obj(g, u)).startsWith(n));
const toYard = (g, pid, name) => { const u = toHand(g, pid, name); const h = zone(g, pid, 'hand'); h.splice(h.indexOf(u), 1); zone(g, pid, 'graveyard').push(u); obj(g, u).zone = 'graveyard'; return u; };
function settle(g, pick = null) {
  for (let i = 0; i < 80; i++) {
    const c = g.choices[0];
    if (c) { const o = (pick && c.options.find((x) => pick(x, c))) || null; g.act(c.pid, { type: 'choose', id: c.id, values: o ? [o.value] : c.options.slice(0, Math.max(1, c.min || 0)).map((x) => x.value) }); continue; }
    const pk = g.players.find((p) => g.stateFor(p.id).peek);
    if (pk) { try { g.act(pk.id, { type: 'peekDone', top: (g.stateFor(pk.id).peek.cards || []).map((x) => x.uid ?? x) }); } catch { g.act(pk.id, { type: 'peekDone' }); } continue; }
    if (g.priority) { g.tick(g.priority.endsAt); continue; }
    return;
  }
}
const squirrelTokens = (g) => g.zones.battlefield.filter((u) => obj(g, u).token && /Squirrel/.test(g.cardName(obj(g, u))));

test('statuses', () => {
  for (const n of EXTRA.slice(0, 6).map((c) => c[0])) assert.equal(scriptStatus(db.named(n)), 'full', n);
});

test('Nested Shambler: tapped Squirrels for its power as it died', () => {
  const { g, a } = playing(2);
  const s = put(g, a.id, 'Nested Shambler');
  lands(g, a.id, 'Forest', 'Swamp');
  cast(g, a.id, 'Pump Test', { targets: [s] }); settle(g);
  cast(g, a.id, 'Kill Test', { targets: [s] }); settle(g);
  const sq = squirrelTokens(g);
  assert.equal(sq.length, 3);
  assert.ok(sq.every((u) => obj(g, u).tapped));
});

test('Honored Dreyleader: a counter for each other Squirrel and Food', () => {
  const { g, a } = playing(2);
  put(g, a.id, 'Squirrel Test'); put(g, a.id, 'Squirrel Test'); put(g, a.id, 'Rat Test');
  lands(g, a.id, 'Forest', 'Forest', 'Forest');
  cast(g, a.id, 'Honored Dreyleader'); settle(g);
  const d = named(g, 'Honored Dreyleader')[0];
  assert.equal(obj(g, d).counters['+1/+1'], 2);
});

test('Skyfisher Spider: life for the creature cards, then the Spider is exiled', () => {
  const { g, a } = playing(2);
  toYard(g, a.id, 'Giant Test'); toYard(g, a.id, 'Rat Test');
  const sp = put(g, a.id, 'Skyfisher Spider');
  lands(g, a.id, 'Swamp');
  a.life = 10;
  cast(g, a.id, 'Kill Test', { targets: [sp] }); settle(g, (o) => o.value === true || o.value === 'yes');
  assert.equal(a.life, 13); // the Giant, the Rat and the Spider itself
  assert.ok(g.zones.exile.some((u) => g.cardName(obj(g, u)) === 'Skyfisher Spider'));
});

test("Windgrace's Judgment: one nonland permanent of each opponent", () => {
  const { g, a, b, c } = playing(3);
  const x = put(g, b.id, 'Giant Test'), y = put(g, c.id, 'Rat Test'), y2 = put(g, c.id, 'Rat Test');
  lands(g, a.id, 'Swamp', 'Swamp', 'Swamp', 'Forest', 'Forest');
  assert.throws(() => cast(g, a.id, "Windgrace's Judgment", { targets: [y, y2] }));
  cast(g, a.id, "Windgrace's Judgment", { targets: [x, y] }); settle(g);
  assert.equal(named(g, 'Giant Test').length, 0);
  assert.equal(named(g, 'Rat Test').length, 1);
});

test('Swarmyard Massacre: two Squirrels, then -1/-1 for each Insect, Rat, Spider or Squirrel to everything else', () => {
  const { g, a, b } = playing(2);
  put(g, a.id, 'Rat Test');
  const giant = put(g, b.id, 'Giant Test');
  lands(g, a.id, ...Array(5).fill('Swamp'));
  cast(g, a.id, 'Swarmyard Massacre'); settle(g);
  assert.equal(squirrelTokens(g).length, 2);
  assert.equal(characteristics(g, obj(g, giant)).power, 2);
  assert.equal(named(g, 'Rat Test').length, 1, 'the Rat is spared');
});

test('Cache Grab: a permanent card back, and a Food with a Squirrel around', () => {
  const { g, a } = playing(2);
  put(g, a.id, 'Squirrel Test');
  const lib = zone(g, a.id, 'library');
  const giant = toHand(g, a.id, 'Giant Test'); const h = zone(g, a.id, 'hand'); h.splice(h.indexOf(giant), 1); lib.unshift(giant); obj(g, giant).zone = 'library';
  lands(g, a.id, 'Forest', 'Forest');
  cast(g, a.id, 'Cache Grab'); settle(g, (o) => /Giant Test/.test(o.label || ''));
  assert.ok(zone(g, a.id, 'hand').some((u) => g.cardName(obj(g, u)) === 'Giant Test'));
  assert.ok(g.zones.battlefield.some((u) => /Food/.test(g.cardName(obj(g, u)))));
});
