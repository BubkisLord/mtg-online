// Which sounds a change at the table makes (public/table/sounds.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { soundsFor } from '../public/table/sounds.js';

const base = (set = () => {}) => {
  const s = { code: 'A', phase: 'playing', winner: null, turn: { number: 3, active: 'opp', step: 'main1' }, priority: null, choice: null, choosing: null, mana: { castable: {}, responses: [] },
    players: [{ id: 'me', life: 20 }, { id: 'opp', life: 20 }], cards: { bear: { type: 'Creature — Bear' }, isle: { type: 'Basic Land — Island' } },
    objects: { a: { uid: 'a', controller: 'me', card: 'bear', counters: {} } }, zones: { battlefield: ['a'], stack: [] } };
  set(s); return s;
};
const go = (set, events = [{ type: 'x' }], from) => soundsFor(base(from), base(set), { me: 'me', events });
const play = (...a) => go(...a).play;

test('cards: cast, land, permanent, ability, countered, drawn, died', () => {
  assert.deepEqual(play((s) => { s.zones.stack = ['b']; s.objects.b = { uid: 'b', card: 'bear' }; }), ['cast']);
  assert.deepEqual(play((s) => { s.zones.stack = ['b']; s.objects.b = { uid: 'b', ability: {} }; }), ['trigger']);
  assert.deepEqual(play((s) => { s.zones.battlefield.push('b'); s.objects.b = { uid: 'b', card: 'isle' }; }), ['land']);
  assert.deepEqual(play((s) => { s.zones.battlefield.push('b'); s.objects.b = { uid: 'b', card: 'bear' }; }), ['arrive']);
  assert.deepEqual(play(() => {}, [{ type: 'countered' }, { type: 'draw' }, { type: 'draw' }]), ['counter', 'draw']);
  assert.deepEqual(play(() => {}, [{ type: 'dies' }]), ['dies']);
});
test('life and combat: mine stings, theirs is a hit, a gain is a chord', () => {
  assert.deepEqual(play((s) => { s.players[0].life = 17; }), ['hurt']);
  assert.deepEqual(play((s) => { s.players[1].life = 17; }), ['hit']);
  assert.deepEqual(play((s) => { s.players[1].life = 23; }), ['heal']);
  assert.deepEqual(play(() => {}, [{ type: 'declareAttackers', uids: ['a'] }]), ['attack']);
  assert.deepEqual(play(() => {}, [{ type: 'declareAttackers', uids: [] }]), []);
  assert.deepEqual(play((s) => { s.objects.a.damage = 1; }), ['hit']);
  assert.deepEqual(play((s) => { s.objects.a.counters = { '+1/+1': 1 }; }), ['plus']);
  assert.deepEqual(play((s) => { s.objects.a.counters = { '-1/-1': 1 }; }), []);
});
test('the end: a win, a loss, and nothing else over it', () => {
  const end = (winner) => play((s) => { s.phase = 'ended'; s.winner = winner; s.players[0].life = 0; }, [{ type: 'gameOver' }, { type: 'dies' }]);
  assert.deepEqual([end('me'), end('opp'), end(null)], [['win'], ['lose'], ['lose']]);
});
test('alerts: my turn once, a choice once, a response window only when I can use it', () => {
  const alert = (set, from) => go(set, [], from).alert, mine = (s) => { s.turn.active = 'me'; s.turn.number = 4; };
  assert.equal(alert(mine), 'turn'); assert.equal(alert(mine, mine), null);
  const pick = (s) => { s.choice = { id: 1, mine: true }; };
  assert.equal(alert(pick), 'choose'); assert.equal(alert(pick, pick), null); assert.equal(alert((s) => { s.choice = { id: 1, mine: false }; }), null);
  const open = (s) => { s.zones.stack = ['b']; s.objects.b = { uid: 'b', controller: 'opp', card: 'bear' }; s.priority = { uid: 'b', mine: true }; }, able = (s) => { open(s); s.mana.castable = { z: [{ ok: true, now: true }] }; };
  assert.equal(alert(open), null); assert.equal(alert(able), 'respond'); assert.equal(alert(able, able), null);
  assert.equal(alert((s) => { able(s); s.objects.b.controller = 'me'; }), null, 'my own spell');
  assert.equal(alert((s) => { open(s); s.mana.castable = { z: [{ ok: true, now: false }, { land: true, ok: true, now: true }] }; }), null);
});
test('sitting down, reconnecting and spectating are quiet; a busy moment is capped', () => {
  const none = { play: [], alert: null };
  assert.deepEqual(soundsFor(null, base(), { me: 'me', events: [{ type: 'draw' }] }), none);
  assert.deepEqual(soundsFor({ ...base(), code: 'B' }, base(), { me: 'me', events: [{ type: 'draw' }] }), none);
  assert.deepEqual(play((s) => { s.players[0].life = 3; s.zones.battlefield.push('b'); s.objects.b = { uid: 'b', card: 'bear' }; }, []), []);
  assert.equal(soundsFor(base(), base((s) => { s.turn.active = 'me'; }), { me: null, events: [] }).alert, null);
  assert.ok(play((s) => { s.players[0].life = 3; s.zones.battlefield.push('b'); s.objects.b = { uid: 'b', card: 'bear' }; s.objects.a.counters = { loyalty: 2 }; }, ['countered', 'dies', 'discard', 'shuffle', 'draw', 'emblem'].map((type) => ({ type }))).length <= 5);
});
test('every sound asked for exists', () => {
  const src = fs.readFileSync(new URL('../public/table/sounds.js', import.meta.url), 'utf8'), made = fs.readFileSync(new URL('../public/sound.js', import.meta.url), 'utf8');
  const asked = [...src.matchAll(/(?:add\(|return |\? )'([a-z]+)'/g)].map((m) => m[1]);
  assert.ok(asked.length > 15);
  for (const k of [...asked, 'lose', 'cast', 'turn', 'respond']) assert.match(made, new RegExp(`\\n    ${k}: \\(`), k);
});
