// Activated abilities and static effects, twenty-ninth round: "return up to one creature card with mana value 3 or less
// from your graveyard to the battlefield if you've completed a dungeon" (Barrowin of Clan Undurr) and "When this creature
// dies, exile it, then return two creature cards at random from your graveyard to the battlefield" (Moldgraf Monstrosity).
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';

const EXTRA = [
  ['Barrowin Test', '{2}{R}{W}', 'Legendary Creature — Dwarf Warrior', 'Whenever this creature attacks, return up to one creature card with mana value 3 or less from your graveyard to the battlefield if you\'ve completed a dungeon.', '3/3'],
  ['Moldgraf Test', '{4}{G}{G}', 'Creature — Insect', 'Trample\nWhen this creature dies, exile it, then return two creature cards at random from your graveyard to the battlefield.', '8/8', ['Trample']],
  ['Murder Test', '{1}{B}{B}', 'Instant', 'Destroy target creature.'],
];
const db = dbWith(EXTRA);
const T = table(Object.fromEntries([...EXTRA.map((c) => [c[0], 3]), ['Grizzly Bears', 8], ['Swamp', 12], ['Mountain', 12]]), db);
const { playing, obj, lands, put, cast, toHand, zone } = T;
function settle(g, pick) {
  for (let i = 0; i < 40; i++) {
    const c = g.choices[0];
    if (c) { g.act(c.pid, { type: 'choose', id: c.id, values: pick ? pick(c) : c.options.slice(0, Math.max(1, c.min || 0)).map((o) => o.value) }); continue; }
    if (g.zones.stack.length) { for (const p of g.players) { try { g.act(p.id, { type: 'pass' }); } catch { /* not theirs */ } } continue; }
    if (g.priority) { g.tick(g.priority.endsAt); continue; }
    return;
  }
}
const bears = (g, pid) => g.zones.battlefield.filter((u) => g.cardName(obj(g, u)) === 'Grizzly Bears' && obj(g, u).controller === pid).length;

test('every card here plays fully', () => {
  for (const [name] of EXTRA.slice(0, 2)) assert.equal(scriptStatus(db.named(name)), 'full', name);
});

test('Barrowin brings back a small creature only once a dungeon is done', () => {
  for (const done of [false, true]) {
    const { g, a, b } = playing(2);
    if (done) a.dungeonsDone = ['Tomb of Annihilation'];
    g.act(a.id, { type: 'move', uid: toHand(g, a.id, 'Grizzly Bears'), to: 'graveyard' });
    const bw = put(g, a.id, 'Barrowin Test');
    g.act(a.id, { type: 'nextStep', to: 'attackers' });
    g.act(a.id, { type: 'attack', uid: bw, target: b.id });
    g.act(a.id, { type: 'declareAttackers' });
    settle(g, (c) => [c.options[0].value]);
    assert.equal(bears(g, a.id), done ? 1 : 0, done ? 'completed: back' : 'not yet');
  }
});

test('Moldgraf Monstrosity is exiled and brings back two creatures', () => {
  const { g, a, b } = playing(2);
  g.act(a.id, { type: 'move', uid: toHand(g, a.id, 'Grizzly Bears'), to: 'graveyard' });
  g.act(a.id, { type: 'move', uid: toHand(g, a.id, 'Grizzly Bears'), to: 'graveyard' });
  const mg = put(g, a.id, 'Moldgraf Test');
  lands(g, b.id, 'Swamp', 'Swamp', 'Swamp');
  g.turn.active = b.id;
  cast(g, b.id, 'Murder Test', { targets: [mg] });
  settle(g);
  assert.equal(bears(g, a.id), 2);
  assert.ok(!zone(g, a.id, 'graveyard').some((u) => g.cardName(obj(g, u)) === 'Moldgraf Test'), 'exiled, not in the graveyard');
});
