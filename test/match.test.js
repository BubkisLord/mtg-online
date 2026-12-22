// Best of three (server/game/match.js): the score, sideboarding between games, who plays first, and
// that a match is saved, private and tidy when it ends early.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Game } from '../server/game/engine.js';
import { fixtureDb, deckOf, tempDir } from './helpers.js';

const db = fixtureDb();
const id = (n) => db.named(n).id;
function lobby(bestOf = 3) {
  const g = new Game('BEST', { db });
  const a = g.addPlayer('Ann', { account: 'ann' }), b = g.addPlayer('Bob', { account: 'bob' });
  g.setOption('bestOf', bestOf);
  const mk = (pid) => ({ ...deckOf(db, `d-${pid}`, { Mountain: 40, 'Grizzly Bears': 20 }), sideboard: [{ card: id('Lightning Bolt'), qty: 4, name: 'Lightning Bolt' }, { card: id('Giant Growth'), qty: 3, name: 'Giant Growth' }] });
  const decks = { [a.id]: mk(a.id), [b.id]: mk(b.id) };
  for (const p of [a, b]) { g.chooseDeck(p.id, decks[p.id]); g.setReady(p.id, true); }
  return { g, a, b, decks };
}
const lose = (g, p) => g.act(p.id, { type: 'concede' });
const next = (g, first = g.players[0]) => { g.act(first.id, { type: 'rematch' }); for (const p of g.players) g.act(p.id, { type: 'ready', ready: true }); };
const deckNames = (g, pid) => [...g.objects.values()].filter((o) => o.owner === pid).reduce((m, o) => { const n = g.cardName(o); m[n] = (m[n] || 0) + 1; return m; }, {});

test('first to two wins; the loser plays first by default; a rematch after it starts afresh', () => {
  const { g, a, b, decks } = lobby();
  g.start(decks);
  lose(g, a);
  assert.deepEqual(g.match.wins, { [a.id]: 0, [b.id]: 1 });
  assert.ok(!g.match.over);
  next(g);
  g.start({});
  assert.equal(g.firstPlayer, a.id, 'the loser is on the play');
  assert.deepEqual(deckNames(g, a.id), { Mountain: 40, 'Grizzly Bears': 20 });
  lose(g, b);
  assert.equal(g.match.chooser, b.id);
  next(g);
  g.start({});
  lose(g, a);
  assert.equal(g.match.over, true); assert.equal(g.match.winner, b.id);
  assert.match(g.events.at(-1).text, /Bob wins the match 2–1/);
  g.act(a.id, { type: 'rematch' });
  assert.equal(g.match, null);
  assert.ok(g.players.every((p) => p.ready), 'a plain rematch keeps both ready, as before');
  g.start(decks);
  assert.deepEqual(g.match.wins, { [a.id]: 0, [b.id]: 0 });
});

test('the loser may choose to draw; the winner may not choose', () => {
  const { g, a, b, decks } = lobby();
  g.start(decks);
  lose(g, a);
  g.act(a.id, { type: 'rematch' });
  assert.throws(() => g.act(b.id, { type: 'chooseFirst', choice: 'play' }), /Ann chooses/);
  g.act(a.id, { type: 'chooseFirst', choice: 'draw' });
  for (const p of g.players) g.act(p.id, { type: 'ready', ready: true });
  g.start({});
  assert.equal(g.firstPlayer, b.id);
});

test('a drawn game counts for nobody and the same player chooses again', () => {
  const { g, a, b, decks } = lobby();
  g.start(decks);
  const first = g.firstPlayer;
  a.lost = true; lose(g, b);
  assert.equal(g.winner, null);
  assert.deepEqual(Object.values(g.match.wins), [0, 0]);
  assert.equal(g.match.chooser, first);
  assert.equal(g.match.over, false);
});

test('sideboarding: swaps are used in the next game, and only registered cards count', () => {
  const { g, a, b, decks } = lobby();
  g.start(decks);
  assert.throws(() => g.act(a.id, { type: 'sideboard', main: [] }), /Finish mulligans first/);
  lose(g, a);
  g.act(b.id, { type: 'rematch' });
  assert.ok(g.players.every((p) => !p.ready), 'time to sideboard');
  const M = id('Mountain'), G = id('Grizzly Bears'), L = id('Lightning Bolt');
  const side = (main) => g.act(a.id, { type: 'sideboard', main });
  assert.throws(() => side([{ card: M, qty: 40 }, { card: G, qty: 19 }]), /at least 60/);
  assert.throws(() => side([{ card: M, qty: 40 }, { card: G, qty: 16 }, { card: L, qty: 5 }]), /cards you brought/);
  assert.throws(() => side([{ card: M, qty: 41 }, { card: G, qty: 20 }]), /cards you brought/);
  assert.throws(() => side([{ card: id('Hill Giant'), qty: 60 }]), /cards you brought/);
  assert.throws(() => side([{ card: M, qty: 40 }, { card: M, qty: 20 }]), /cards you brought/);
  g.act(a.id, { type: 'ready', ready: true });
  side([{ card: M, qty: 40 }, { card: G, qty: 16 }, { card: L, qty: 4 }]);
  assert.equal(a.ready, false, 'a changed deck has to ready up again');
  for (const p of g.players) g.act(p.id, { type: 'ready', ready: true });
  g.start({});
  assert.deepEqual(deckNames(g, a.id), { Mountain: 40, 'Grizzly Bears': 16, 'Lightning Bolt': 4 });
  assert.deepEqual(deckNames(g, b.id), { Mountain: 40, 'Grizzly Bears': 20 });
  assert.equal(decks[a.id].main.find((e) => e.card === G).qty, 20, 'the library’s own deck is untouched');
});

test('nobody sees another player’s sideboarding', () => {
  const { g, a, b, decks } = lobby();
  g.start(decks);
  assert.equal(g.stateFor(a.id).match.main, undefined, 'no lists while playing');
  lose(g, a);
  g.act(a.id, { type: 'rematch' });
  g.act(a.id, { type: 'sideboard', main: [{ card: id('Mountain'), qty: 40 }, { card: id('Grizzly Bears'), qty: 16 }, { card: id('Lightning Bolt'), qty: 4 }] });
  assert.equal(g.stateFor(a.id).match.main.length, 3);
  assert.equal(g.stateFor(b.id).match.main.length, 2, 'their own');
  const watcher = g.stateFor(null, { spectator: true }).match;
  assert.equal(watcher.main, undefined); assert.equal(watcher.registered, undefined);
  assert.deepEqual(watcher.wins, { [a.id]: 0, [b.id]: 1 });
});

test('mid-match the seats, decks and settings are fixed; ending it or a player leaving frees them', () => {
  const { g, a, b, decks } = lobby();
  g.start(decks);
  lose(g, a);
  g.act(a.id, { type: 'rematch' });
  assert.throws(() => g.chooseDeck(a.id, decks[a.id]), /until the match is over/);
  assert.throws(() => g.setOption('mode', 'ffa'), /until the match is over/);
  assert.throws(() => g.addPlayer('Cat'), /already started/);
  g.act(b.id, { type: 'endMatch' });
  assert.equal(g.match, null);
  g.setOption('mode', 'commander');
  assert.equal(g.options.bestOf, 1, 'best of three is for 1v1');
  assert.throws(() => g.setOption('bestOf', 3), /1v1/);

  const two = lobby();
  two.g.start(two.decks); lose(two.g, two.a); two.g.act(two.a.id, { type: 'rematch' });
  two.g.removePlayer(two.b.id);
  assert.equal(two.g.match, null);
});

test('a match is saved between games and picked up after a restart', async () => {
  const dir = tempDir('match');
  process.env.MTG_DATA = dir;
  const { saveGame, loadGame, inProgress } = await import('../server/games-store.js');
  const { g, a, b, decks } = lobby();
  g.start(decks);
  lose(g, a);
  assert.ok(inProgress(g), 'the results screen of game 1');
  g.act(a.id, { type: 'rematch' });
  g.act(a.id, { type: 'chooseFirst', choice: 'draw' });
  assert.ok(inProgress(g));
  saveGame(g);
  const back = loadGame('BEST', { db });
  for (const p of back.players) { p.connected = true; back.act(p.id, { type: 'ready', ready: true }); }
  back.start({});
  assert.equal(back.firstPlayer, b.id);
  assert.equal(back.match.wins[b.id], 1);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('a single game is just as it was: no match, and a rematch keeps everyone ready', () => {
  const { g, a, decks } = lobby(1);
  g.start(decks);
  lose(g, a);
  assert.equal(g.match, null);
  assert.equal(g.stateFor(a.id).match, null);
  g.act(a.id, { type: 'rematch' });
  assert.ok(g.players.every((p) => p.ready));
});

test('the results carry each player’s life turn by turn, for the graph', () => {
  const { g, a, b, decks } = lobby(1);
  g.start(decks);
  for (const p of g.players) g.act(p.id, { type: 'keep' });
  g.act(a.id, { type: 'life', pid: a.id, delta: -4 });
  g.act(g.turn.active, { type: 'endTurn' });
  for (let i = 0; i < 9 && g.turn.number === 1; i++) g.tick(g.priority.endsAt);
  g.act(b.id, { type: 'life', pid: b.id, delta: 3 });
  lose(g, a);
  assert.deepEqual(g.results.life, { [a.id]: [20, 16, 16], [b.id]: [20, 20, 23] });
  g.act(a.id, { type: 'rematch' });
  assert.deepEqual(g.lifeLog, {});
});
