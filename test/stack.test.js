// The stack and priority: a response window on the top object, Pass and Hold, resolving by itself
// (permanents onto the battlefield, the rest to the graveyard), and the game waiting for the stack.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Game, GameError } from '../server/game/engine.js';
import { HOLD_MS } from '../server/game/stack.js';
import { AWAY_MS } from '../server/game/turns.js';
import { fixtureDb, deckOf } from './helpers.js';

const db = fixtureDb();
const ref = (name) => db.named(name).id;
const DECK = { Mountain: 10, Forest: 10, Island: 10, 'Lightning Bolt': 10, 'Llanowar Elves': 10, Counterspell: 5, 'Fire // Ice': 5 };

function playing(n = 2) {
  const g = new Game('TEST', { db });
  if (n > 2) g.setOption('mode', 'ffa');
  const byPid = {};
  for (let i = 0; i < n; i++) {
    const p = g.addPlayer(`P${i}`, { account: `p${i}` });
    const d = deckOf(db, `deck-${i}`, DECK);
    g.chooseDeck(p.id, d); g.setReady(p.id, true);
    byPid[p.id] = d;
  }
  g.start(byPid);
  for (const p of g.players) if (!p.kept) g.act(p.id, { type: 'keep' });
  return { g, a: g.players[0], b: g.players[1], c: g.players[2] };
}
const zone = (g, pid, z) => g.zones.byPlayer[pid][z];
const obj = (g, uid) => g.objects.get(uid);
const throwsGame = (fn, re) => assert.throws(fn, (e) => e instanceof GameError && (!re || re.test(e.message)));
function toHand(g, pid, name) {
  const has = zone(g, pid, 'hand').find((u) => obj(g, u).card === ref(name));
  if (has) return has;
  const lib = zone(g, pid, 'library');
  g.act(pid, { type: 'peek', n: lib.length });
  g.act(pid, { type: 'peekDone', hand: [lib.find((u) => obj(g, u).card === ref(name))] });
  return zone(g, pid, 'hand').at(-1);
}
const lands = (g, pid, ...names) => names.map((nm) => { g.act(pid, { type: 'move', uid: toHand(g, pid, nm), to: 'battlefield', free: true }); return g.zones.battlefield.at(-1); });
// Lightning Bolt aims at the other player unless told otherwise (it needs a target now).
const cast = (g, pid, name, extra = {}) => { g.act(pid, { type: 'cast', uid: toHand(g, pid, name), ...(name === 'Lightning Bolt' && { targets: [g.players.find((x) => x.id !== pid).id] }), ...extra }); return g.zones.stack.at(-1); };
const names = (g, uids) => uids.map((u) => g.cardNameByRef(obj(g, u).card));

test('casting opens a response window for everyone but the caster; the timer resolves it', () => {
  const { g, a, b } = playing();
  lands(g, a.id, 'Forest');
  const uid = cast(g, a.id, 'Llanowar Elves');
  const pr = g.priority;
  assert.equal(pr.uid, uid);
  assert.deepEqual(pr.players, [b.id]);
  assert.equal(pr.endsAt - Date.now() <= 4000, true);
  const view = g.stateFor(b.id).priority;
  assert.equal(view.mine, true);
  assert.equal(g.stateFor(a.id).priority.mine, false);
  assert.equal(g.tick(pr.endsAt - 1), false); // not yet
  assert.equal(g.zones.stack.length, 1);
  assert.equal(g.tick(pr.endsAt), true);
  assert.equal(g.zones.stack.length, 0);
  assert.equal(g.priority, null);
  assert.deepEqual(names(g, g.zones.battlefield.filter((u) => obj(g, u).controller === a.id)), ['Forest', 'Llanowar Elves']);
  assert.match(g.events.at(-1).text, /Llanowar Elves resolved onto the battlefield/);
});

test('a window closes early only once everyone in it has passed; instants go to the graveyard', () => {
  const { g, a, b, c } = playing(3);
  lands(g, a.id, 'Mountain');
  cast(g, a.id, 'Lightning Bolt');
  throwsGame(() => g.act(a.id, { type: 'pass' }), /not responding/); // the caster is not in the window
  g.act(b.id, { type: 'pass' });
  assert.equal(g.zones.stack.length, 1);
  assert.deepEqual(g.priority.passed, [b.id]);
  g.act(c.id, { type: 'pass' });
  assert.equal(g.zones.stack.length, 0);
  assert.deepEqual(names(g, zone(g, a.id, 'graveyard')), ['Lightning Bolt']);
  assert.match(g.events.at(-1).text, /Lightning Bolt resolved \(3 damage to P\d \(17\)\)/); // scripted now (M3)
  throwsGame(() => g.act(b.id, { type: 'pass' }), /Nothing is waiting/);
});

test('a response gets its own window, the stack resolves from the top, each layer in turn', () => {
  const { g, a, b } = playing();
  lands(g, a.id, 'Mountain');
  lands(g, b.id, 'Island', 'Island');
  const bolt = cast(g, a.id, 'Lightning Bolt');
  const counter = cast(g, b.id, 'Counterspell'); // in response: now the caster of the bolt gets the window
  assert.equal(g.priority.uid, counter);
  assert.deepEqual(g.priority.players, [a.id]);
  assert.deepEqual(obj(g, counter).targets, [bolt]);
  g.act(a.id, { type: 'pass' });
  // Counterspell is scripted: it counters the bolt by itself, and the stack is empty again
  assert.deepEqual(names(g, zone(g, b.id, 'graveyard')), ['Counterspell']);
  assert.deepEqual(names(g, zone(g, a.id, 'graveyard')), ['Lightning Bolt']);
  assert.equal(g.zones.stack.length, 0);
  assert.equal(g.priority, null);
});

test('an unscripted response gets its own window and the next layer down waits its turn', () => {
  const { g, a, b } = playing();
  lands(g, a.id, 'Forest');
  lands(g, b.id, 'Mountain');
  const elves = cast(g, a.id, 'Llanowar Elves');
  cast(g, b.id, 'Lightning Bolt');
  g.act(a.id, { type: 'pass' });
  assert.deepEqual(names(g, zone(g, b.id, 'graveyard')), ['Lightning Bolt']);
  assert.equal(g.priority.uid, elves);
  assert.deepEqual(g.priority.players, [b.id]);
});

test('Hold stops the timer running out for up to 30 seconds; passing lets it go again', () => {
  const { g, a, b } = playing();
  lands(g, a.id, 'Forest');
  cast(g, a.id, 'Llanowar Elves');
  const base = g.priority.endsAt;
  g.act(b.id, { type: 'hold' });
  assert.deepEqual(g.priority.holding, [b.id]);
  assert.equal(g.priority.endsAt >= Date.now() + HOLD_MS - 100, true);
  assert.equal(g.tick(base + 1), false);
  assert.match(g.events.at(-1).text, /is thinking/);
  g.act(b.id, { type: 'pass' });
  assert.equal(g.zones.stack.length, 0);
  throwsGame(() => g.act(a.id, { type: 'hold' }), /Nothing is waiting/);
});

test('nobody to respond: it resolves at once (an away opponent holds nothing up)', () => {
  const { g, a, b } = playing();
  Object.assign(b, { connected: false, disconnectedAt: Date.now() - AWAY_MS - 1 });
  lands(g, a.id, 'Forest');
  cast(g, a.id, 'Llanowar Elves');
  assert.equal(g.zones.stack.length, 0);
  assert.equal(g.priority, null);
});

test('the game moves on only once the stack is empty; a refused action leaves the window alone', () => {
  const { g, a } = playing();
  lands(g, a.id, 'Forest');
  cast(g, a.id, 'Llanowar Elves');
  const before = structuredClone(g.priority);
  throwsGame(() => g.act(a.id, { type: 'nextStep' }), /stack/);
  throwsGame(() => g.act(a.id, { type: 'endTurn' }), /stack/);
  assert.deepEqual(g.priority, before);
  g.tick(g.priority.endsAt);
  g.act(a.id, { type: 'nextStep' });
});

test('the window survives a save and reload', () => {
  const { g, a, b } = playing();
  lands(g, a.id, 'Forest');
  cast(g, a.id, 'Llanowar Elves');
  const g2 = Game.fromJSON(JSON.parse(JSON.stringify(g)), { db });
  assert.deepEqual(g2.priority, g.priority);
  g2.players.find((p) => p.id === b.id).connected = true;
  g2.act(b.id, { type: 'pass' });
  assert.equal(g2.zones.stack.length, 0);
});
