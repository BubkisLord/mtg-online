// Activated abilities and static effects, twenty-seventh round: "if this card is in your graveyard, you may put this
// card on top of your library" (Moss-Pit Skeleton: asked, and only from the graveyard), and "Add {R}{R}{R}{G}{G}{G}. Until end
// of turn, you don't lose this mana as steps and phases end." (Savage Ventmaw).
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';

const EXTRA = [
  ['Skeleton Test', '{1}{B}{G}', 'Creature — Skeleton', 'Whenever one or more +1/+1 counters are put on a creature you control, if this card is in your graveyard, you may put this card on top of your library.', '3/3'],
  ['Ventmaw Test', '{4}{R}{R}{G}{G}', 'Creature — Dragon', "Flying\nWhenever this creature attacks, add {R}{R}{R}{G}{G}{G}. Until end of turn, you don't lose this mana as steps and phases end.", '4/4', ['Flying']],
  ['Grow Test', '{G}', 'Instant', 'Put a +1/+1 counter on target creature.'],
];
const db = dbWith(EXTRA);
const T = table(Object.fromEntries([...EXTRA.map((c) => [c[0], 3]), ['Grizzly Bears', 6], ['Forest', 12], ['Swamp', 12]]), db);
const { playing, obj, put, zone, toHand } = T;
function settle(g, yes = true) {
  for (let i = 0; i < 40; i++) {
    const c = g.choices[0];
    if (c) { g.act(c.pid, { type: 'choose', id: c.id, values: [c.options.find((o) => o.value === (yes ? 'yes' : 'no'))?.value ?? c.options[0].value] }); continue; }
    if (g.zones.stack.length) { for (const p of g.players) { try { g.act(p.id, { type: 'pass' }); } catch { /* not theirs */ } } continue; }
    if (g.priority) { g.tick(g.priority.endsAt); continue; }
    return;
  }
}

test('every card here plays fully', () => {
  for (const [name] of EXTRA.slice(0, 2)) assert.equal(scriptStatus(db.named(name)), 'full', name);
});

test('Moss-Pit Skeleton goes on top of the library when a creature of yours gets a counter', () => {
  const { g, a } = playing(2);
  g.act(a.id, { type: 'move', uid: toHand(g, a.id, 'Skeleton Test'), to: 'graveyard' });
  const bears = put(g, a.id, 'Grizzly Bears');
  T.lands(g, a.id, 'Forest');
  T.cast(g, a.id, 'Grow Test', { targets: [bears] });
  settle(g);
  assert.equal(g.cardName(obj(g, zone(g, a.id, 'library')[0])), 'Skeleton Test');
  const { g: g2, a: a2 } = playing(2);
  const sk = put(g2, a2.id, 'Skeleton Test');
  const b2 = put(g2, a2.id, 'Grizzly Bears');
  T.lands(g2, a2.id, 'Forest');
  T.cast(g2, a2.id, 'Grow Test', { targets: [b2] });
  settle(g2);
  assert.ok(g2.zones.battlefield.includes(sk), 'on the battlefield it does nothing');
});

test("Savage Ventmaw's mana lasts until end of turn", () => {
  const { g, a, b } = playing(2);
  const vm = put(g, a.id, 'Ventmaw Test');
  g.act(a.id, { type: 'nextStep', to: 'attackers' });
  g.act(a.id, { type: 'attack', uid: vm, target: b.id });
  g.act(a.id, { type: 'declareAttackers' });
  settle(g);
  assert.equal(a.manaPool.R, 3);
  g.act(b.id, { type: 'declareBlockers' });
  settle(g);
  for (let i = 0; i < 10 && g.turn.step !== 'main2'; i++) { try { g.act(a.id, { type: 'nextStep' }); } catch { /* */ } settle(g); }
  assert.equal(g.turn.step, 'main2');
  assert.equal(a.manaPool.R, 3, 'still there after combat');
  assert.equal(a.manaPool.G, 3);
});
