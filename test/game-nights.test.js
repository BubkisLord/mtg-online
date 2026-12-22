// Game nights, looked at hard: automatic losses, the coin flip's choice, "always yes", swapped decks, records and the
// lobby's memory where they meet undo, saves, matches, reports, restarts and people who leave. (The plain cases: results.test.js.)
import './seed.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { table } from './table.js';
import { dbWith, deckOf, tempDir } from './helpers.js';
import { Game } from '../server/game/engine.js';
import { decide } from '../server/game/bot.js';

const dir = tempDir('nights');
process.env.MTG_DATA = dir;
after(() => fs.rmSync(dir, { recursive: true, force: true }));
const { outcomesOf, applyOutcome, recordGame, readProfile, readLobby, saveLobby, publicProfile } = await import('../server/profiles-store.js');
const { trace, saveReport, readReport, replayReport, comparable } = await import('../server/reports.js');

const db = dbWith([
  ['May Test', '{1}{W}', 'Creature — Cleric', 'Whenever another creature you control enters, you may draw a card. If you do, discard a card.', '1/1'],
  ['Brink Test', '{B}', 'Sorcery', 'You lose 3 life. Scry 1. You gain 5 life.'],
  ['Angel Test', '{1}{W}', 'Creature — Angel', "You can't lose the game and your opponents can't win the game.", '4/4'],
]);
const LIST = { 'May Test': 4, 'Brink Test': 4, 'Angel Test': 4, 'Lightning Bolt': 8, 'Grizzly Bears': 8, Mountain: 12, Swamp: 10, Plains: 10 };
const T = table(LIST, db);
const { playing, put, toHand, resolveAll, zone, choiceOf } = T;
const auto = (n, opts) => { const x = playing(n, opts); x.off = () => { x.g.options.sandbox = false; }; return x; };
const reload = (g) => Game.fromJSON(JSON.parse(JSON.stringify(g)), { db });
const gone = (p, ms = 120000) => { p.connected = false; p.disconnectedAt = Date.now() - ms; };

const lobby = (n = 2, { mode = '1v1', bestOf = 1, sandbox = true } = {}) => {
  const g = new Game('NITE', { db }); g.setOption('mode', mode); if (bestOf > 1) g.setOption('bestOf', bestOf); g.setOption('sandbox', sandbox);
  const decks = {};
  for (let i = 0; i < n; i++) { const p = g.addPlayer(`P${i}`, { account: `p${i}` }); decks[p.id] = deckOf(db, `deck-${i}`, LIST); g.chooseDeck(p.id, decks[p.id]); g.setReady(p.id, true); }
  return { g, decks };
};
const flipped = (opts) => { const x = lobby(2, opts); x.g.start(x.decks, { choose: true }); const [won, other] = x.g.players; return { ...x, won, other }; };
const keepAll = (g) => { for (const p of [...g.players]) if (!p.lost && !p.kept) g.act(p.id, { type: 'keep' }); };
// bots play on for some turns: nothing is stuck
function playOn(g, turns = 3) {
  const until = (g.turn?.number || 0) + turns;
  for (let i = 0; i < 2000 && g.phase !== 'ended' && (g.turn?.number || 0) < until; i++) {
    let done = false;
    for (const p of g.players) { const a = !p.lost && decide(g, p.id); if (a) { g.act(p.id, a); done = true; break; } }
    if (!done) { assert.ok(g.priority, `stuck at turn ${g.turn?.number}, ${g.turn?.step}`); g.tick(g.priority.endsAt); }
  }
  assert.ok(g.phase === 'ended' || g.turn.number >= until);
  if (g.phase === 'playing') assert.ok(!g.playerById(g.turn.active).lost);
}

// ---------- automatic losses ----------
test('drawing from an empty library loses even when the turn then passes by itself', () => {
  const { g, a, b, off } = auto(2, { skip: true }); off();
  for (const z of ['library', 'hand']) { for (const u of zone(g, b.id, z)) g.objects.delete(u); zone(g, b.id, z).length = 0; }
  g.act(a.id, { type: 'endTurn' });
  if (g.turn.active === a.id && g.turn.step === 'cleanup') g.act(a.id, { type: 'discardToHand', uids: zone(g, a.id, 'hand').slice(7) });
  resolveAll(g);
  assert.deepEqual([g.phase, g.winner, b.lossReason], ['ended', a.id, 'emptyLibrary']);
});

test('nobody loses halfway through a spell that still saves them', () => {
  const { g, a, off } = auto(2);
  put(g, a.id, 'Swamp'); const u = toHand(g, a.id, 'Brink Test'); a.life = 3; off();
  g.act(a.id, { type: 'cast', uid: u }); resolveAll(g);
  assert.deepEqual([a.life, a.lost, g.phase], [0, false, 'playing'], 'the scry is still open');
  assert.equal(g.stateFor(a.id).suggestLoss, null, 'and nobody is asked to concede');
  g.act(a.id, { type: 'peekDone', top: a.peek?.uids || [] }); resolveAll(g);
  assert.deepEqual([a.life, a.lost, g.phase], [5, false, 'playing']);
});

test("can't lose: 0 life and an empty library do nothing, and the draw isn't held against them later", () => {
  const { g, a, b, off } = auto(2);
  const angel = put(g, b.id, 'Angel Test'); off();
  b.life = 0; b.drewFromEmpty = true;
  g.act(a.id, { type: 'nextStep' });
  assert.equal(b.lost, false);
  g.eliminate(b.id, 'effect');
  assert.equal(b.lost, false, 'an opponent can’t win with a card either');
  b.life = 5; g.options.sandbox = true; g.act(b.id, { type: 'move', uid: angel, to: 'graveyard' }); off();
  g.act(a.id, { type: 'chat', text: 'hm' });
  assert.equal(b.lost, false, 'only draws since the last look count');
  b.life = 0; g.act(a.id, { type: 'chat', text: 'now' });
  assert.deepEqual([b.lost, g.winner], [true, a.id]);
});

test('three players: a loss with a window, combat, a choice or extra turns open, and the game goes on', () => {
  const setups = {
    'the active player, in a step window': ({ g, a, c }) => { g.act(c.id, { type: 'stops', full: true }); g.act(a.id, { type: 'nextStep' }); assert.ok(g.priority?.step); a.life = 0; },
    'the active player, with extra turns waiting': ({ g, a }) => { g.extraTurns = [a.id, a.id]; a.life = 0; },
    'the active player, in combat': ({ g, a, b }) => { const x = put(g, a.id, 'Grizzly Bears'); g.act(a.id, { type: 'nextStep', to: 'attackers' }); g.act(a.id, { type: 'attack', uid: x, target: b.id }); g.act(a.id, { type: 'declareAttackers' }); a.poison = 10; },
    'the defender, in combat': ({ g, a, b }) => { const x = put(g, a.id, 'Grizzly Bears'); g.act(a.id, { type: 'nextStep', to: 'attackers' }); g.act(a.id, { type: 'attack', uid: x, target: b.id }); g.act(a.id, { type: 'declareAttackers' }); b.life = -1; },
    'someone in the window on a spell': ({ g, a, b, c }) => { put(g, a.id, 'Mountain'); g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Lightning Bolt'), targets: [c.id] }); assert.ok(g.priority.players.includes(b.id)); b.life = 0; },
    'the active player and the next one together': ({ a, b }) => { a.life = 0; b.life = 0; },
  };
  for (const [what, set] of Object.entries(setups)) {
    const x = auto(3); set(x); x.off();
    const { g, a, b, c } = x, before = [a, b].filter((p) => p.life <= 0 || p.poison >= 10);
    g.act(c.id, { type: 'chat', text: 'go' });
    for (const p of before) assert.ok(p.lost, what);
    if (before.length === 2) { assert.deepEqual([g.phase, g.winner], ['ended', c.id]); continue; }
    assert.equal(g.phase, 'playing', what);
    assert.ok(!g.playerById(g.turn.active).lost, what);
    assert.ok(!g.priority || !g.priority.players.some((id) => g.playerById(id).lost), `${what}: the window waits for nobody who is out`);
    assert.ok(!(g.choices || []).some((q) => g.playerById(q.pid).lost), what);
    playOn(g);
  }
  const { g, a, b, c, off } = auto(3); // a "you may" of the player who loses, still open
  put(g, b.id, 'May Test'); resolveAll(g); put(g, b.id, 'Grizzly Bears'); resolveAll(g);
  assert.ok(choiceOf(g, b.id)); off();
  g.act(b.id, { type: 'concede' });
  assert.equal(g.choices.length, 0); playOn(g); void [a, c];
});

test('undo: an automatic loss stays; an "always yes" answer comes back as a question', () => {
  const { g, a, c, off } = auto(3); off();
  a.life = 0; g.act(c.id, { type: 'chat', text: '.' });
  assert.equal(g.undo, null);
  const x = playing(2), p = x.a;
  put(x.g, p.id, 'May Test'); resolveAll(x.g); put(x.g, p.id, 'Grizzly Bears'); resolveAll(x.g);
  const q = choiceOf(x.g, p.id);
  x.g.act(p.id, { type: 'choose', id: q.id, values: ['yes'], always: true });
  assert.deepEqual(p.alwaysYes, [q.always]);
  assert.equal(x.g.undo, null, 'a card was drawn: that can’t be taken back');
  // "ask me again" is a setting: it isn't an action to undo, and undoing something else doesn't bring the yes back
  x.g.act(p.id, { type: 'choose', id: choiceOf(x.g, p.id).id, values: [zone(x.g, p.id, 'hand')[0]] }); resolveAll(x.g);
  x.g.act(p.id, { type: 'life', pid: p.id, delta: -1 });
  x.g.act(p.id, { type: 'alwaysYes', key: q.always });
  x.g.act(p.id, { type: 'undo' });
  assert.deepEqual([p.life, p.alwaysYes], [20, []]);
  assert.throws(() => x.g.act(p.id, { type: 'alwaysYes', key: 'nope' }), /asked about that/);
});

// ---------- always yes ----------
test('always yes: its owner alone is told, a reload keeps it, a rematch and a restart forget it', () => {
  const { g, a, b } = playing(2);
  put(g, a.id, 'May Test'); resolveAll(g); put(g, a.id, 'Grizzly Bears'); resolveAll(g);
  const key = choiceOf(g, a.id).always;
  assert.equal(g.stateFor(b.id).choice.always, undefined);
  const seq = g.eventSeq;
  g.act(a.id, { type: 'choose', id: choiceOf(g, a.id).id, values: ['yes'], always: true });
  assert.ok(g.eventsFor(a.id, seq).some((e) => /every time/.test(e.text)));
  for (const pid of [b.id, null]) assert.ok(!/every time|alwaysYes":\["/.test(JSON.stringify([g.eventsFor(pid, seq), g.stateFor(pid)])));
  assert.ok(g.eventsFor(b.id, seq).every((e) => e.text || e.type !== 'info'), 'no empty line either');
  assert.deepEqual(reload(g).playerById(a.id).alwaysYes, [key]);
  g.act(a.id, { type: 'choose', id: choiceOf(g, a.id).id, values: [zone(g, a.id, 'hand')[0]] }); resolveAll(g);
  g.restartPending = { pid: b.id, keep: [] };
  g.act(a.id, { type: 'life', pid: a.id, delta: -1 });
  assert.deepEqual([g.phase, a.alwaysYes, a.life], ['mulligan', [], 20], 'Karn');
  a.alwaysYes = [key]; a.skipTurns = 2; keepAll(g);
  assert.equal(g.turn.active, b.id);
  g.act(b.id, { type: 'concede' }); g.act(a.id, { type: 'rematch' });
  assert.deepEqual([a.alwaysYes, a.skipTurns], [[], 0]);
});

test('always yes with nothing to do it with, and answered for someone else’s action, gets nobody stuck', () => {
  const { g, a, b } = playing(2);
  put(g, a.id, 'May Test'); resolveAll(g); put(g, a.id, 'Grizzly Bears'); resolveAll(g);
  a.alwaysYes = [choiceOf(g, a.id).always];
  for (const z of ['library', 'hand']) { for (const u of zone(g, a.id, z)) g.objects.delete(u); zone(g, a.id, z).length = 0; }
  g.act(b.id, { type: 'chat', text: 'hi' }); resolveAll(g);
  assert.deepEqual([g.choices.length, g.zones.stack.length, g.phase], [0, 0, 'playing']);
});

// ---------- play or draw ----------
test('choosing: it survives a save, a concession ends it, and someone away can be taken out', () => {
  let x = flipped(), g = reload(x.g);
  assert.equal(g.choosing, x.won.id);
  g.act(x.won.id, { type: 'chooseFirst', choice: 'draw' }); keepAll(g);
  assert.equal(g.turn.active, x.other.id);
  for (const who of ['won', 'other']) {
    x = flipped(); g = x.g;
    g.act(x[who].id, { type: 'concede' });
    assert.deepEqual([g.phase, g.winner, g.stateFor(x.won.id).choosing], ['ended', (who === 'won' ? x.other : x.won).id, null]);
    assert.ok(outcomesOf(g).every((o) => o.first === null && o.turns === 0), 'nobody was on the play');
    g.act(x.won.id, { type: 'rematch' }); assert.equal(g.choosing, null);
  }
  x = flipped(); g = x.g;
  assert.throws(() => g.act(x.other.id, { type: 'eliminate', pid: x.won.id }), /still here/);
  gone(x.won);
  g.act(x.other.id, { type: 'eliminate', pid: x.won.id });
  assert.deepEqual([g.phase, g.winner, x.won.lossReason], ['ended', x.other.id, 'left']);
});

test('mulligans: someone away can be taken out, and if they were to go first the next player does', () => {
  const { g, decks } = lobby(3, { mode: 'ffa' }); g.start(decks, { choose: true });
  const [first, second, third] = g.players;
  g.act(second.id, { type: 'keep' }); g.act(third.id, { type: 'keep' });
  gone(first);
  g.act(second.id, { type: 'eliminate', pid: first.id });
  assert.deepEqual([g.phase, g.turn.active, g.firstPlayer], ['playing', second.id, second.id]);
  playOn(g, 2);
});

test('best of three: the flip decides game one, its winner chooses again after a draw, then losers choose', () => {
  const { g, decks, won, other } = flipped({ bestOf: 3 });
  g.act(won.id, { type: 'chooseFirst', choice: 'draw' }); keepAll(g);
  assert.equal(g.firstPlayer, other.id);
  g.options.sandbox = false; won.life = other.life = 0; g.act(won.id, { type: 'chat', text: '.' });
  assert.deepEqual([g.phase, g.winner, g.match.chooser], ['ended', null, won.id]);
  g.act(won.id, { type: 'rematch' }); g.options.sandbox = true;
  for (const p of g.players) g.setReady(p.id, true);
  g.act(won.id, { type: 'chooseFirst', choice: 'play' });
  g.start(decks, { choose: true });
  assert.deepEqual([g.choosing, g.firstPlayer], [null, won.id], 'chosen between the games, not again');
  keepAll(g); g.act(won.id, { type: 'concede' });
  assert.equal(g.match.chooser, won.id);
});

test('a player put first is never asked (practice, lessons and the Tutorial)', () => {
  const { g, decks } = lobby();
  g.start(decks, { first: g.players[1].id, choose: true });
  assert.deepEqual([g.choosing, g.flipWinner, zone(g, g.players[0].id, 'hand').length], [null, null, 7]);
});

test('a report of a game with a choice to draw, "always yes" and an automatic loss replays exactly', () => {
  const { g, won, other } = flipped(), entry = { game: g };
  const act = (pid, action) => trace(entry, { pid, action }, () => g.act(pid, action));
  const tick = () => { while (g.priority && !g.choices.length) { const now = g.priority.endsAt; trace(entry, { tick: now }, () => g.tick(now)); } };
  act(won.id, { type: 'chooseFirst', choice: 'draw' });
  act(won.id, { type: 'keep' }); act(other.id, { type: 'keep' });
  const field = (name) => { const lib = zone(g, other.id, 'library'), uid = [...lib, ...zone(g, other.id, 'hand')].find((u) => g.objects.get(u).card === db.named(name).id); if (lib.includes(uid)) { act(other.id, { type: 'peek', n: lib.length }); act(other.id, { type: 'peekDone', hand: [uid] }); } act(other.id, { type: 'move', uid: lib.includes(uid) ? uid : zone(g, other.id, 'hand').findLast((u) => g.objects.get(u).card === db.named(name).id), to: 'battlefield', free: true }); tick(); };
  field('May Test'); field('Grizzly Bears');
  act(other.id, { type: 'choose', id: choiceOf(g, other.id).id, values: ['yes'], always: true });
  act(other.id, { type: 'choose', id: choiceOf(g, other.id).id, values: [zone(g, other.id, 'hand')[0]] }); tick();
  act(won.id, { type: 'life', pid: won.id, delta: -25 });
  act(won.id, { type: 'concede' });
  recordGame(g); // the server's own bookkeeping isn't part of the game
  const r = readReport(saveReport(entry)), again = replayReport(r);
  assert.ok(again.results.every((x) => !x.error));
  assert.deepEqual(comparable(again.game), comparable(r.end));
  // and an automatic loss
  const y = lobby(2, { sandbox: false }); y.g.start(y.decks, { choose: true });
  const e2 = { game: y.g }, [w] = y.g.players;
  trace(e2, { pid: w.id, action: { type: 'chooseFirst', choice: 'play' } }, () => y.g.act(w.id, { type: 'chooseFirst', choice: 'play' }));
  for (const p of y.g.players) trace(e2, { pid: p.id, action: { type: 'keep' } }, () => y.g.act(p.id, { type: 'keep' }));
  w.life = 0; e2.trace = []; // (set by hand: the report starts from here)
  trace(e2, { pid: w.id, action: { type: 'nextStep' } }, () => y.g.act(w.id, { type: 'nextStep' }));
  assert.equal(y.g.phase, 'ended');
  assert.deepEqual(comparable(replayReport(readReport(saveReport(e2))).game), comparable(y.g));
});

// ---------- swap, records, the lobby's memory ----------
test('swap decks: whoever ends up without a deck isn’t ready; bots play what they are handed', () => {
  const { g, decks } = lobby(); g.start(decks); keepAll(g);
  const [a, b] = g.players; a.deck = null; a.deckName = null; b.bot = true;
  g.act(a.id, { type: 'concede' }); g.act(a.id, { type: 'rematch', swap: true });
  assert.deepEqual([a.ready, b.deck, b.ready], [true, null, false]);
  assert.throws(() => g.start(decks), /ready/);
  g.practice = true; g.phase = 'ended';
  assert.throws(() => g.act(a.id, { type: 'rematch', swap: true }), /practice/);
});

test('records: one player in two seats, odd clocks, and a game with no turns', () => {
  const { g, a, b } = playing(2);
  a.account = b.account = 'twin'; // both seats are theirs
  g.act(b.id, { type: 'concede' });
  g.results.startedAt = '2026-12-20T10:00:00.000Z'; g.results.endedAt = '2026-12-22T10:00:00.000Z';
  assert.equal(outcomesOf(g)[0].ms, 0, 'left for two days: not two days of play');
  g.results.endedAt = '2026-12-20T09:00:00.000Z'; assert.equal(outcomesOf(g)[0].ms, 0, 'the clock went back');
  g.results.startedAt = null; assert.equal(outcomesOf(g)[0].ms, 0);
  g.results.startedAt = '2026-12-20T08:30:00.000Z'; assert.equal(outcomesOf(g)[0].ms, 1800000);
  recordGame(g); recordGame(g);
  const p = readProfile(a.account);
  assert.deepEqual([p.games, p.wins, p.stats.games, p.stats.vs], [2, 1, 2, {}], 'counted once a seat, and no rival of their own');
  assert.ok(g.results.earned[a.id].some((x) => x.id === 'first-blood'), 'shown to the seat that won');
  assert.ok(!g.results.earned[b.id]?.some((x) => x.id === 'first-blood'));
});

test('records: two games ending together both count; old, odd and broken profile files still work', () => {
  const end = (id) => { const { g, a, b } = playing(2); a.account = id; b.account = 'other'; g.act(b.id, { type: 'concede' }); return g; };
  const one = end('dee'), two = end('dee'); recordGame(one); recordGame(two);
  assert.equal(readProfile('dee').stats.games, 2);
  const file = (id) => path.join(dir, 'profiles', `${id}.json`);
  fs.writeFileSync(file('old'), JSON.stringify({ schema: 1, id: 'old', games: 7, wins: 3, byDeck: { d: { name: 'D', games: 7, wins: 3 } }, byMode: {}, recent: [] }));
  recordGame(end('old'));
  assert.deepEqual([readProfile('old').games, readProfile('old').stats.games], [8, 1]);
  fs.writeFileSync(file('odd'), JSON.stringify({ games: 'x', recent: {}, byDeck: null, stats: { games: 4, cards: [], streak: { now: 2 }, best: { hit: null }, ends: { won: 3 }, ms: null } }));
  recordGame(end('odd'));
  const odd = readProfile('odd');
  assert.deepEqual([odd.games, odd.stats.games, odd.stats.streak.now, odd.stats.streak.worst, odd.recent.length], [1, 5, 3, 0, 1]);
  fs.writeFileSync(file('bad'), '{"games": 90, "wi');
  recordGame(end('bad'));
  assert.equal(readProfile('bad').games, 1);
  assert.match(fs.readFileSync(`${file('bad')}.bad`, 'utf8'), /"games": 90/, 'the broken file is kept beside it');
  assert.doesNotThrow(() => applyOutcome({ byDeck: {}, byMode: {}, recent: [], games: 0, wins: 0 }, { name: 'P', won: false, drawn: true, others: [], turns: undefined, life: undefined }, '2026-12-22T10:00:00.000Z'));
});

test('lobby memory: kept to its owner, and what no longer fits is left at its default', () => {
  const apply = (id) => { const g = new Game('MEMO', { db }); g.addPlayer('H', { account: id }); for (const [k, v] of Object.entries(readLobby(id))) { try { g.setOption(k, v); } catch { /* as index.js */ } } return g; };
  const g = new Game('MEMO', { db });
  g.setOption('mode', 'ffa'); g.setOption('seats', 5); g.setOption('sandbox', false); g.setOption('responseWindow', 6);
  saveLobby('hal', g.options);
  assert.deepEqual(apply('hal').options, g.options);
  assert.equal(publicProfile('hal').lobby, undefined);
  saveLobby('hal', { mode: '1v1', bestOf: 3, responseWindow: 99, triggerWindows: 'never', sandbox: true, seats: 6 });
  const h = apply('hal'), d = new Game('X').options;
  assert.deepEqual(h.options, { ...d, bestOf: 3 });
  saveLobby('hal', { mode: 'planechase', bestOf: 3 });
  assert.deepEqual(apply('hal').options, { ...d, bestOf: 3 });
  assert.deepEqual(readLobby('nobody'), {});
});

test('"you win the game" does nothing while an opponent can’t lose, even to the others', () => {
  const { g, a, b, c } = playing(3);
  const angel = put(g, c.id, 'Angel Test');
  assert.equal(g.winFor(a.id), false);
  assert.ok(!b.lost && !c.lost && g.phase === 'playing');
  g.act(c.id, { type: 'move', uid: angel, to: 'graveyard' });
  assert.equal(g.winFor(a.id), true);
  assert.deepEqual([g.phase, g.winner], ['ended', a.id]);
});
