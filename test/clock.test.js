// The turn clock (server/game/clock.js): whose time runs, the reserve, the table playing on for someone, and losing by time.
import './seed.js';
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { Game } from '../server/game/engine.js';
import { syncClock, clockDue, overdue, clockStale, waitedFor } from '../server/game/clock.js';
import { playOut } from '../server/game/clock-play.js';
import { trace, replaySteps, comparable, cardsIn } from '../server/reports.js';
import { clockFace } from '../public/table/clock.js';
import { table } from './table.js';
import { dbWith, deckOf } from './helpers.js';

const db = dbWith([]);
const LIST = { 'Grizzly Bears': 14, 'Lightning Bolt': 6, Forest: 24, Mountain: 16 };
const T = table(LIST, db);
const real = Date.now;
let now = 1e12;
const at = (ms) => { now += ms; };
afterEach(() => { Date.now = real; });

function clocked({ n = 2, secs = 120, mulligans = false } = {}) {
  Date.now = () => now;
  let g;
  if (mulligans) {
    g = new Game('TEST', { db });
    const decks = {};
    for (let i = 0; i < n; i++) { const p = g.addPlayer(`P${i}`, { account: `p${i}` }); decks[p.id] = deckOf(db, `d${i}`, LIST); g.chooseDeck(p.id, decks[p.id]); g.setReady(p.id, true); }
    g.setOption('turnClock', secs);
    g.start(decks);
  } else { g = T.playing(n).g; g.options.turnClock = secs; }
  syncClock(g);
  return { g, a: g.players[0], b: g.players[1], c: g.players[2] };
}
// What the server does when time is due (index.js armClock and playLate)
const entry = (g) => ({ game: g, trace: [] });
function due(g, e = null) {
  const step = (s, fn) => (e ? trace(e, s, fn) : fn());
  now = Math.max(now, Math.min(g.priority?.endsAt ?? Infinity, clockDue(g) ?? Infinity));
  const late = overdue(g, now);
  assert.ok(step({ tick: now }, () => g.tick(now)));
  if (late) assert.ok(playOut(g, late, (pid, action) => step({ pid, action, auto: true }, () => g.act(pid, action, { auto: true }))));
  return late;
}
const mine = (g, p) => g.stateFor(p.id).clock.waiting.find((w) => w.pid === p.id);
const toMain = (g) => { for (let i = 0; i < 20 && g.turn.step !== 'main1'; i++) g.priority ? g.tick(now = g.priority.endsAt) : g.act(g.turn.active, { type: 'nextStep' }); };

test('off by default; the option takes one to five minutes', () => {
  const g = new Game('TEST', { db });
  assert.equal(g.options.turnClock, 0);
  for (const bad of [30, 301, -60, 'x']) assert.throws(() => g.setOption('turnClock', bad), /turn clock/);
  g.setOption('turnClock', 180); assert.equal(g.options.turnClock, 180);
  g.setOption('turnClock', 0);
  const { g: off } = T.playing();
  assert.equal(off.stateFor(off.players[0].id).clock, null); assert.equal(clockDue(off), null);
});

test('only the player waited for pays, the turn first and then the reserve; a response window costs nobody', () => {
  const { g, a, b } = clocked();
  toMain(g); syncClock(g);
  const start = mine(g, a);
  assert.equal(start.reserve, 120000); assert.equal(mine(g, b), undefined);
  at(50000);
  assert.equal(mine(g, a).left, start.left - 50000);
  T.lands(g, a.id, 'Mountain');
  g.act(a.id, { type: 'cast', uid: T.toHand(g, a.id, 'Lightning Bolt'), targets: [b.id] });
  assert.ok(g.priority); assert.deepEqual(waitedFor(g), []);
  g.act(b.id, { type: 'hold' }); assert.deepEqual(waitedFor(g), [b.id], 'thinking is on their time');
  at(3000); g.act(b.id, { type: 'pass' });
  assert.equal(b.clock.left, 57000, 'half as long in another player’s turn');
  assert.equal(mine(g, a).left, start.left - 50000);
  at(100000);
  assert.deepEqual([mine(g, a).left, mine(g, a).reserve], [0, 120000 - (100000 - (start.left - 50000))]);
});

test('taking an action back does not give the time back', () => {
  const { g, a } = clocked();
  toMain(g); T.lands(g, a.id, 'Forest'); T.lands(g, a.id, 'Forest');
  at(20000);
  g.act(a.id, { type: 'cast', uid: T.toHand(g, a.id, 'Grizzly Bears') });
  const { left } = a.clock;
  g.act(a.id, { type: 'undo' });
  assert.equal(mine(g, a).left, left);
  at(10000); assert.equal(mine(g, a).left, left - 10000);
});

test('out of time: the turn ends, cards over seven are discarded, and the next turn begins', () => {
  const { g, a, b } = clocked();
  toMain(g);
  for (let i = 0; i < 3; i++) g.act(a.id, { type: 'draw', n: 1 });
  assert.equal(due(g), a.id);
  assert.ok(g.events.some((e) => e.type === 'timeout' && e.pid === a.id));
  for (let i = 0; i < 5 && g.turn.active === a.id; i++) due(g);
  assert.equal(g.turn.active, b.id);
  assert.equal(T.zone(g, a.id, 'hand').length, 7);
  assert.equal(a.clock.outs, 1); assert.ok(!a.lost);
});

test('twice in a row loses; something done in between makes it three', () => {
  for (const acts of [false, true]) {
    const { g, a, b } = clocked();
    let outs = 0;
    for (let i = 0; i < 60 && g.phase === 'playing'; i++) {
      if (g.turn.active === b.id && !g.priority) { playOut(g, b.id, (pid, action) => g.act(pid, action)); continue; }
      if (acts && g.turn.active === a.id && a.clock?.out !== a.clock?.key) g.act(a.id, { type: 'life', pid: a.id, delta: 1 });
      if (due(g) === a.id) outs++;
    }
    assert.equal(g.phase, 'ended'); assert.equal(g.winner, b.id);
    assert.equal(a.lossReason, 'time'); assert.equal(a.clock.outs, acts ? 3 : 2); assert.ok(outs >= 2);
  }
});

test('an opponent who never blocks: no blocks for them, and the attack goes through', () => {
  const { g, a, b } = clocked();
  toMain(g);
  const bear = T.put(g, a.id, 'Grizzly Bears'), wall = T.put(g, b.id, 'Grizzly Bears');
  g.objects.get(bear).sick = false; assert.ok(wall);
  g.act(a.id, { type: 'nextStep', to: 'attackers' });
  for (let i = 0; i < 5 && g.turn.step !== 'attackers'; i++) due(g);
  g.act(a.id, { type: 'attack', uid: bear, target: b.id });
  g.act(a.id, { type: 'declareAttackers' });
  for (let i = 0; i < 5 && g.priority; i++) g.tick(now = g.priority.endsAt);
  assert.deepEqual(waitedFor(g), [b.id]);
  const before = now;
  assert.equal(due(g), b.id);
  assert.equal(now - before, 60000 + 120000);
  assert.ok(!waitedFor(g).includes(b.id)); assert.equal(b.clock.outs, 1);
});

test('opening hands are kept for someone who doesn’t choose; everyone deciding pays at once', () => {
  const { g } = clocked({ mulligans: true });
  assert.equal(waitedFor(g).length, 2);
  g.act(g.players[1].id, { type: 'mulligan' });
  due(g);
  if (g.phase === 'mulligan') due(g);
  assert.equal(g.phase, 'playing');
  assert.deepEqual(g.players.map((p) => T.zone(g, p.id, 'hand').length >= 6), [true, true]);
});

test('a free-for-all goes on without them', () => {
  const { g, a } = clocked({ n: 3 });
  a.clock.idle = true;
  due(g);
  assert.ok(a.lost); assert.equal(g.phase, 'playing'); assert.notEqual(g.turn.active, a.id);
  assert.ok(clockDue(g) > now);
});

test('nobody at the table: the clock stands still until someone is back', () => {
  const { g, a, b } = clocked();
  const { left } = mine(g, a);
  a.connected = b.connected = false;
  assert.ok(clockStale(g)); syncClock(g); assert.equal(clockDue(g), null);
  at(3600000);
  b.connected = true;
  assert.ok(clockStale(g)); syncClock(g); assert.ok(!clockStale(g));
  assert.equal(mine(g, a).left, left);
});

test('a refused move costs only the time it took', () => {
  const { g, a, b } = clocked();
  at(5000); const { left } = mine(g, a);
  assert.throws(() => g.act(b.id, { type: 'endTurn' }));
  assert.equal(mine(g, a).left, left);
});

test('a game lost on time plays again exactly from its report', () => {
  const { g } = clocked();
  const e = entry(g), start = JSON.parse(JSON.stringify(g));
  for (let i = 0; i < 40 && g.phase === 'playing'; i++) due(g, e);
  assert.equal(g.phase, 'ended');
  const steps = e.trace.flatMap((s) => s.steps);
  assert.ok(steps.some((s) => s.auto));
  const again = replaySteps({ start, steps: JSON.parse(JSON.stringify(steps)), cards: cardsIn(g, []) });
  assert.deepEqual(again.results.filter((r) => r.error && !r.step.error), []);
  assert.deepEqual(comparable(again.game), comparable(g));
});

test('on screen: the turn’s time, then the reserve, red in the last half minute', () => {
  const w = { left: 61000, reserve: 120000 };
  assert.deepEqual(clockFace(w), { text: '1:01', low: false, reserve: false, total: 181000 });
  assert.equal(clockFace(w, 60500).text, '0:01');
  assert.equal(clockFace(w, 61000).text, '2:00 reserve');
  assert.ok(clockFace(w, 155000).low); assert.equal(clockFace(w, 999999).text, '0:00 reserve');
});
