// The table's feedback layer (public/table/feedback.js): what it reads from two states in a row
// (life, damage, counters, an opponent's new spell) and which stack item draws target arrows.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { diffState, counterText, stackTargetLinks } from '../public/table/feedback.js';

const base = () => ({
  phase: 'playing',
  players: [{ id: 'me', life: 20 }, { id: 'opp', life: 20 }],
  objects: {
    a: { uid: 'a', controller: 'me', zone: 'battlefield', damage: 0, counters: {} },
    b: { uid: 'b', controller: 'opp', zone: 'battlefield', damage: 0, counters: { loyalty: 3 } },
  },
  cards: { bolt: { id: 'bolt', name: 'Lightning Bolt' } },
  zones: { battlefield: ['a', 'b'], stack: [], exile: [], byPlayer: {} },
});
const ev = [{ type: 'resolve' }];

test('life gained and lost by anything shows; my own life buttons and combat damage do not', () => {
  const prev = base(), next = base();
  next.players[0].life = 17; next.players[1].life = 22;
  assert.deepEqual(diffState(prev, next, { me: 'me', events: ev }).life, [{ pid: 'me', delta: -3 }, { pid: 'opp', delta: 2 }]);
  // my click on my own −/+ buttons already shows its running total
  assert.deepEqual(diffState(prev, next, { me: 'me', events: [{ type: 'life', pid: 'me', by: 'me' }] }).life, [{ pid: 'opp', delta: 2 }]);
  // an opponent changing my life by hand still shows
  assert.equal(diffState(prev, next, { me: 'me', events: [{ type: 'life', pid: 'me', by: 'opp' }] }).life.length, 2);
  // combat damage to a player is drawn by the combat animation; lifelink's gain still shows
  const fight = [{ type: 'combatDamage', damage: { players: { me: 3 }, creatures: {} } }];
  assert.deepEqual(diffState(prev, next, { me: 'me', events: fight }).life, [{ pid: 'opp', delta: 2 }]);
});

test('nothing shows on a resync, outside play or between games', () => {
  const prev = base(), next = base();
  next.players[0].life = 10;
  assert.equal(diffState(prev, next, { me: 'me', events: [] }).life.length, 0);
  assert.equal(diffState(null, next, { me: 'me', events: ev }).life.length, 0);
  assert.equal(diffState({ ...prev, phase: 'mulligan' }, next, { me: 'me', events: ev }).life.length, 0);
});

test('damage and counters on permanents that stayed; not on new arrivals or combat damage', () => {
  const prev = base(), next = base();
  next.objects.a.damage = 3;
  next.objects.a.counters = { '+1/+1': 2 };
  next.objects.b.counters = { loyalty: 1 };
  next.objects.c = { uid: 'c', controller: 'me', zone: 'battlefield', damage: 1, counters: { '+1/+1': 1 } };
  next.zones.battlefield.push('c');
  const d = diffState(prev, next, { me: 'me', events: ev });
  assert.deepEqual(d.damage, [{ uid: 'a', delta: 3 }]);
  assert.deepEqual(d.counters, [{ uid: 'a', kind: '+1/+1', delta: 2 }, { uid: 'b', kind: 'loyalty', delta: -2 }]);
  const fight = [{ type: 'combatDamage', damage: { players: {}, creatures: { a: 3 } } }];
  assert.deepEqual(diffState(prev, next, { me: 'me', events: fight }).damage, []);
  // adjusted combat damage isn't replayed by the combat animation, so it shows here
  assert.deepEqual(diffState(prev, next, { me: 'me', events: [{ ...fight[0], adjusted: true }] }).damage, [{ uid: 'a', delta: 3 }]);
});

test('an opponent’s new spell is spotlit; mine, abilities and face-down spells are not', () => {
  const prev = base(), next = base();
  next.objects.s1 = { uid: 's1', card: 'bolt', controller: 'opp', zone: 'stack' };
  next.objects.s2 = { uid: 's2', card: 'bolt', controller: 'me', zone: 'stack' };
  next.objects.s3 = { uid: 's3', card: 'bolt', controller: 'opp', zone: 'stack', ability: { name: 'x' } };
  next.objects.s4 = { uid: 's4', card: 'bolt', controller: 'opp', zone: 'stack', faceDown: true };
  next.zones.stack = ['s1', 's2', 's3', 's4'];
  assert.deepEqual(diffState(prev, next, { me: 'me', events: ev }).cast, ['s1']);
  // a spectator sees everyone's spells
  assert.deepEqual(diffState(prev, next, { me: null, events: ev }).cast, ['s1', 's2']);
  // already on the stack before: no second spotlight
  assert.deepEqual(diffState(next, next, { me: 'me', events: ev }).cast, []);
});

test('counter changes read plainly', () => {
  assert.equal(counterText('+1/+1', 1), '+1/+1');
  assert.equal(counterText('+1/+1', 3), '+1/+1 ×3');
  assert.equal(counterText('-1/-1', 1), '−1/−1');
  assert.equal(counterText('+1/+1', -1), '−1 +1/+1');
  assert.equal(counterText('loyalty', -2), '−2 loyalty');
  assert.equal(counterText('charge', 1), '+1 charge');
});

test('target arrows come from the top of the stack, or the hovered item', () => {
  const st = base();
  st.objects.s1 = { uid: 's1', controller: 'opp', zone: 'stack', targets: ['a'] };
  st.objects.s2 = { uid: 's2', controller: 'me', zone: 'stack', targets: ['s1', 'opp', 'gone'] };
  st.zones.stack = ['s1', 's2'];
  assert.deepEqual(stackTargetLinks(st), [{ from: 's2', to: 's1', controller: 'me' }, { from: 's2', to: 'opp', controller: 'me' }]);
  assert.deepEqual(stackTargetLinks(st, 's1'), [{ from: 's1', to: 'a', controller: 'opp' }]);
  assert.deepEqual(stackTargetLinks(st, 'not-on-stack').map((l) => l.from), ['s2', 's2']);
  st.players[1].conceded = true;
  assert.deepEqual(stackTargetLinks(st).map((l) => l.to), ['s1']);
  assert.deepEqual(stackTargetLinks({ ...st, zones: { ...st.zones, stack: [] } }), []);
});

test('a player who goes out while the game goes on is reported once, with why', () => {
  const three = () => ({ ...base(), players: [{ id: 'me', life: 20 }, { id: 'opp', life: 20 }, { id: 'third', life: 20 }] });
  const prev = three(), next = three();
  next.players[1] = { id: 'opp', life: 0, lost: true, lossReason: 'life' };
  next.players[2] = { id: 'third', life: 20, conceded: true, lost: true, lossReason: 'concede' };
  assert.deepEqual(diffState(prev, next, { me: 'me', events: ev }).eliminated, [{ pid: 'opp', reason: 'life' }, { pid: 'third', reason: 'concede' }]);
  // already out before: nothing new
  assert.deepEqual(diffState(next, next, { me: 'me', events: ev }).eliminated, []);
  // the game ended: the results screen shows it instead
  assert.deepEqual(diffState(prev, { ...next, phase: 'over' }, { me: 'me', events: ev }).eliminated, []);
  // a resync (no events) shows nothing
  assert.deepEqual(diffState(prev, next, { me: 'me', events: [] }).eliminated, []);
});

test('mana added to a pool flies from the permanent just tapped for it', () => {
  const prev = base(), next = base();
  prev.objects.a.tapped = false; next.objects.a.tapped = true;
  next.players[0].manaPool = { G: 1 };
  next.players[1].manaPool = { R: 2 }; // a ritual: nothing of theirs was tapped
  assert.deepEqual(diffState(prev, next, { me: 'me', events: ev }).mana, [{ pid: 'me', color: 'G', n: 1, from: 'a' }, { pid: 'opp', color: 'R', n: 2, from: null }]);
  // mana spent from a pool shows nothing
  assert.deepEqual(diffState(next, prev, { me: 'me', events: ev }).mana, []);
});

test('a new emblem and abilities gained or lost show; the Ring and a face flip do not', () => {
  const prev = base(), next = base();
  prev.players[1].emblems = [{ from: 'The Ring', text: 'x', ring: true }];
  next.players[1].emblems = [{ from: 'The Ring', text: 'y', ring: true }, { from: "Elspeth, Sun's Champion", text: 'Creatures you control get +2/+2 and have flying.' }];
  prev.objects.a.live = { keywords: ['trample'] };
  next.objects.a.live = { keywords: ['flying', 'cantBlock'] };
  const d = diffState(prev, next, { me: 'me', events: ev });
  assert.deepEqual(d.emblems, [{ pid: 'opp', from: "Elspeth, Sun's Champion", text: 'Creatures you control get +2/+2 and have flying.', lasts: null }]);
  assert.deepEqual(d.keywords, [{ uid: 'a', gained: ['flying', 'cantblock'], lost: ['trample'] }]);
  next.objects.a.face = 1;
  assert.deepEqual(diffState(prev, next, { me: 'me', events: ev }).keywords, []);
});
