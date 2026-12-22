// Taking back the last action (server/game/undo.js): a misclick, a sandbox action by request, and that neither gives
// away a hidden card or a second try at something random.
import './seed.js';
import { SEED } from './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Game } from '../server/game/engine.js';
import { mulberry } from '../server/game/util.js';
import { decide } from '../server/game/bot.js';
import { table } from './table.js';
import { dbWith, deckOf } from './helpers.js';

const db = dbWith([
  ['Fetch Test', '', 'Land', '{T}, Sacrifice this land: Search your library for a basic land card, put it onto the battlefield, then shuffle.'],
  ['Crown Test', '{W}', 'Creature — Human', 'When this creature enters, you become the monarch.', '1/1'],
]);
const LIST = { 'Grizzly Bears': 10, 'Lightning Bolt': 6, 'Hill Giant': 6, 'Fetch Test': 4, 'Crown Test': 4, Forest: 14, Mountain: 10, Plains: 6 };
const T = table(LIST, db);
const { playing, put, lands, toHand, zone, obj } = T;
const undo = (g, p) => g.act(p.id, { type: 'undo' });
const can = (g, p) => !!g.stateFor(p.id).undo?.mine;
const plain = (g) => { const { events, eventSeq, chat, undo: u, trigRound, ...rest } = JSON.parse(JSON.stringify(g)); if (rest.priority) delete rest.priority; return rest; };
const no = /Nothing to take back/;

test('a wrong cast and a wrong land tap are taken back whole; the log keeps both', () => {
  const { g, a, b } = playing();
  lands(g, a.id, 'Forest', 'Forest');
  const bear = toHand(g, a.id, 'Grizzly Bears');
  const before = plain(g), seq = g.eventSeq;
  g.act(a.id, { type: 'cast', uid: bear });
  assert.ok(can(g, a)); assert.ok(!can(g, b));
  assert.throws(() => undo(g, b), no);
  undo(g, a);
  assert.deepEqual(plain(g), before);
  assert.ok(g.eventSeq > seq + 1, 'events only ever move on, so every screen hears about it');
  assert.match(g.events.at(-1).text, /P\d took that back: “.*Grizzly Bears/);
  assert.throws(() => undo(g, a), no, 'only the last action');
  assert.equal(g.priority, null);
});

test('once another player passes, acts or lets the timer run out it is locked in', () => {
  for (const how of ['pass', 'act', 'timer']) {
    const { g, a, b } = playing();
    lands(g, a.id, 'Forest', 'Forest');
    g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Grizzly Bears') });
    if (how === 'pass') g.act(b.id, { type: 'pass' }); else if (how === 'timer') g.tick(g.priority.endsAt); else g.act(b.id, { type: 'life', pid: b.id, delta: 1 });
    assert.ok(!can(g, a), how); assert.throws(() => undo(g, a), no, how);
  }
});

test('chat, stops and thinking don’t lock it, and aren’t rolled back', () => {
  const { g, a, b } = playing();
  lands(g, a.id, 'Forest', 'Forest');
  g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Grizzly Bears') });
  g.act(b.id, { type: 'chat', text: 'wait' });
  g.act(b.id, { type: 'hold' });
  g.act(b.id, { type: 'stops', full: true });
  b.connected = false;
  undo(g, a);
  assert.equal(g.stateFor(a.id).chat.at(-1).text, 'wait');
  assert.equal(g.playerById(b.id).stops.full, true); assert.equal(g.playerById(b.id).connected, false);
});

test('against a bot, its instant pass doesn’t lock a misclick', () => {
  const { g, a, b } = playing();
  b.bot = true;
  lands(g, a.id, 'Forest', 'Forest');
  g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Grizzly Bears') });
  g.act(b.id, { type: 'pass' });
  assert.equal(g.zones.stack.length, 0);
  undo(g, a);
  assert.equal(g.zones.battlefield.filter((u) => g.cardName(obj(g, u)) === 'Grizzly Bears').length, 0);
});

test('nothing that showed a hidden card can be taken back, alone or by request', () => {
  const acts = {
    draw: (g, a) => g.act(a.id, { type: 'draw', n: 1 }),
    'make them draw': (g, a, b) => g.act(a.id, { type: 'draw', n: 1, pid: b.id }),
    mill: (g, a) => g.act(a.id, { type: 'mill', n: 1 }),
    'look at the top': (g, a) => g.act(a.id, { type: 'peek', n: 2, reason: 'look' }),
    search: (g, a) => g.act(a.id, { type: 'peek', n: 999, reason: 'search' }),
    shuffle: (g, a) => g.act(a.id, { type: 'shuffle' }),
    roll: (g, a) => g.act(a.id, { type: 'roll', sides: 20 }),
    'end the turn': (g, a) => g.act(a.id, { type: 'endTurn' }),
    'crack a fetch': (g, a, b) => { b.bot = true; const u = put(g, a.id, 'Fetch Test'); const ab = T.abilities(g, a.id, u)[0]; g.act(a.id, { type: 'activate', uid: u, index: ab.index }); for (let i = 0; i < 9 && g.priority; i++) g.act(b.id, { type: 'pass' }); assert.ok(g.stateFor(a.id).choice?.mine, 'searching'); },
  };
  for (const [name, go] of Object.entries(acts)) {
    const { g, a, b } = playing();
    go(g, a, b);
    assert.ok(!can(g, a), name); assert.throws(() => undo(g, a), no, name);
    assert.throws(() => g.act(b.id, { type: 'requestUndo' }), /by hand|hidden/, name);
  }
});

test('showing your own card is yours to take back; seeing someone else’s, even later, is not', () => {
  const { g, a, b } = playing();
  b.bot = true;
  lands(g, a.id, 'Forest', 'Forest');
  g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Grizzly Bears') });
  assert.ok(can(g, a));
  const own = playing();
  own.g.act(own.a.id, { type: 'reveal', uid: zone(own.g, own.a.id, 'hand')[0] });
  assert.ok(can(own.g, own.a));
  obj(g, zone(g, b.id, 'hand')[0]).revealedTo.push(a.id); // something on the way to resolving showed it
  g.act(b.id, { type: 'pass' });
  assert.ok(!can(g, a));
});

test('request undo: the one who did it decides', () => {
  const { g, a, b } = playing();
  const life = a.life;
  g.act(a.id, { type: 'life', pid: a.id, delta: -5 });
  assert.equal(g.stateFor(b.id).undo.canAsk, true);
  g.act(b.id, { type: 'requestUndo' });
  assert.deepEqual(g.stateFor(a.id).undo.ask, { by: b.id, mine: true });
  assert.throws(() => g.act(b.id, { type: 'answerUndo', accept: true }), /Nobody is asking you/);
  g.act(a.id, { type: 'answerUndo', accept: false });
  assert.equal(g.playerById(a.id).life, life - 5);
  g.act(b.id, { type: 'requestUndo' });
  g.act(a.id, { type: 'answerUndo', accept: true });
  assert.equal(g.playerById(a.id).life, life);
  assert.match(g.events.at(-1).text, /Taken back at P\d’s request/);
});

test('a scripted action is not undone by request, and a new action drops the question', () => {
  const { g, a, b } = playing();
  lands(g, a.id, 'Forest', 'Forest');
  g.act(a.id, { type: 'life', pid: a.id, delta: -5 });
  g.act(b.id, { type: 'requestUndo' });
  g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Grizzly Bears') });
  assert.equal(g.undoAsk, null);
  assert.throws(() => g.act(b.id, { type: 'requestUndo' }), /by hand/);
});

test('it takes back what the game set aside too (the monarch), and spectators see nothing of it', () => {
  const { g, a, b } = playing();
  b.bot = true;
  lands(g, a.id, 'Plains');
  const uid = toHand(g, a.id, 'Crown Test');
  const before = plain(g);
  g.act(a.id, { type: 'cast', uid });
  for (let i = 0; i < 9 && g.zones.stack.length; i++) g.act(b.id, { type: 'pass' });
  assert.equal(g.monarch, a.id);
  assert.equal(g.stateFor(null, { spectator: true }).undo, null);
  undo(g, a);
  assert.ok(!g.monarch);
  assert.deepEqual(plain(g), before);
});

test('it is never saved', () => {
  const { g, a } = playing();
  g.act(a.id, { type: 'life', pid: a.id, delta: 1 });
  assert.ok(g.undo); assert.doesNotMatch(JSON.stringify(g), /"undo/);
});

test('whole games: whenever an action can be taken back, the game is exactly what it was', () => {
  let state = SEED ^ 0x0d0; const rng = () => { const [v, s] = mulberry(state); state = s; return v; };
  let undone = 0, kept = 0;
  for (let n = 0; n < 3; n++) {
    const g = new Game('UNDO', { db }), by = {};
    for (let i = 0; i < 2; i++) { const p = g.addPlayer(`P${i}`); by[p.id] = deckOf(db, `d${i}`, LIST); g.chooseDeck(p.id, by[p.id]); g.setReady(p.id, true); }
    g.start(by);
    for (let i = 0; i < 900 && g.phase !== 'ended'; i++) {
      let acted = false;
      for (const p of g.players) {
        const act = decide(g, p.id, rng);
        if (!act) continue;
        const was = plain(g);
        g.act(p.id, act); acted = true;
        if (g.undo?.pid === p.id && !g.undo.locked && rng() < 0.5) { undo(g, p); assert.deepEqual(plain(g), was, JSON.stringify(act)); undone++; g.act(p.id, act); } else kept++;
        break;
      }
      if (!acted) { if (!g.priority) break; g.tick(g.priority.endsAt); }
    }
  }
  assert.ok(undone > 20, `${undone} taken back, ${kept} kept`);
});
