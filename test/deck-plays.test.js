// Deck play counts (server/deck-plays-store.js): one play per seat each time a game starts (a rematch
// is a new play), people's seats and bots' counted apart, a win for the winner's deck, practice games
// left out; the library list carries each deck's plays and /api/decks/most-played ranks them.
import './seed.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';
import { buildIndex, paths } from '../server/scryfall/index.js';
import { oracleFixture, tempDir, fixtureDb, deckOf, signUp, freePort } from './helpers.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const unitDir = tempDir('deck-plays-unit');
process.env.MTG_DATA = unitDir;
const { applyStart, applyEnd, mostPlayed, playsOf, recordOf, readPlays, recordStart, recordEnd } = await import('../server/deck-plays-store.js');

const seat = (id, deck, extra = {}) => ({ id, deck, deckName: deck && `${deck} deck`, lost: false, ...extra });
const gameOf = (players, extra = {}) => ({ players, options: { mode: '1v1' }, phase: 'playing', ...extra });

test('a start counts one play per seat; bots apart; practice games and seats with no library deck not at all', () => {
  const data = { schema: 1, decks: {} };
  applyStart(data, gameOf([seat('a', 'red'), seat('b', 'blue', { bot: true })]), '2026-12-16T00:00:00Z');
  applyStart(data, gameOf([seat('a', 'red'), seat('b', 'red')], { options: { mode: 'ffa' } }), '2026-12-16T01:00:00Z');
  applyStart(data, gameOf([seat('a', 'practice-you'), seat('b', 'practice-bot', { bot: true })], { practice: true }));
  applyStart(data, gameOf([seat('a', null)]));
  assert.deepEqual(Object.keys(data.decks).sort(), ['blue', 'red']);
  assert.deepEqual(playsOf('red', data), { plays: 3, finished: 0, wins: 0, botPlays: 0, botFinished: 0, botWins: 0, byMode: { '1v1': 1, ffa: 2 }, lastPlayedAt: '2026-12-16T01:00:00Z' });
  assert.equal(playsOf('blue', data).plays, 0);
  assert.equal(playsOf('blue', data).botPlays, 1);
  assert.deepEqual(playsOf('never-played', data), { plays: 0, finished: 0, wins: 0, botPlays: 0, botFinished: 0, botWins: 0, byMode: {}, lastPlayedAt: null });
});

test("an end counts a win for the last deck standing, a bot's apart, and nothing for a draw", () => {
  const data = { schema: 1, decks: {} };
  applyEnd(data, gameOf([seat('a', 'red'), seat('b', 'blue', { lost: true })], { phase: 'ended' }));
  applyEnd(data, gameOf([seat('a', 'red', { lost: true }), seat('b', 'blue', { bot: true })], { phase: 'ended' }));
  applyEnd(data, gameOf([seat('a', 'red', { lost: true }), seat('b', 'blue', { lost: true })], { phase: 'ended' }));
  applyEnd(data, gameOf([seat('a', 'practice-you'), seat('b', 'practice-bot', { lost: true })], { phase: 'ended', practice: true }));
  assert.equal(playsOf('red', data).wins, 1);
  assert.equal(playsOf('red', data).finished, 3, 'a win, a loss and a draw: three finished games');
  assert.equal(playsOf('blue', data).wins, 0);
  assert.equal(playsOf('blue', data).finished, 2);
  assert.equal(playsOf('blue', data).botFinished, 1);
  assert.equal(playsOf('blue', data).botWins, 1);
  assert.equal(data.decks['practice-you'], undefined);
});

test('a deck’s record: the turn it wins on and its most damaging card, from people’s games only', () => {
  const data = { schema: 1, decks: {} };
  const tally = (n) => ({ a: { cards: { 'Shared Animosity': { card: 'sa', damage: n }, Mountain: { card: 'mt', damage: 0 } } }, b: { cards: { Shock: { card: 'sh', damage: 9 } } } });
  const end = (turn, n, lost = false) => applyEnd(data, gameOf([seat('a', 'red', { lost }), seat('b', 'blue', { bot: true, lost: !lost })], { phase: 'ended', turn: { number: turn }, tally: tally(n) }));
  assert.deepEqual(recordOf('red', data), { winTurn: null, quickWin: null, best: null });
  end(6, 30); end(11, 12); end(3, 5, true); end(1, 0); // lost on turn 3, and won by a concession on turn 1: neither is a win's turn
  assert.deepEqual(recordOf('red', data), { winTurn: 9, quickWin: 6, best: { name: 'Shared Animosity', card: 'sa', damage: 47 } });
  assert.equal(data.decks.red.damage.Mountain, undefined);
  assert.deepEqual(recordOf('blue', data), { winTurn: null, quickWin: null, best: null }, 'a bot’s seat isn’t counted');
});

test('most played: by people\'s plays, then wins, then the latest play; with bots, or one mode', () => {
  const data = { schema: 1, decks: {
    a: { name: 'Alpha', plays: 2, wins: 0, botPlays: 9, botWins: 0, byMode: { commander: 2 }, lastPlayedAt: '2026-12-01' },
    b: { name: 'Beta', plays: 2, wins: 1, botPlays: 0, botWins: 0, byMode: { '1v1': 2 }, lastPlayedAt: '2026-11-01' },
    c: { name: 'Gamma', plays: 5, wins: 0, botPlays: 0, botWins: 0, byMode: { '1v1': 5 }, lastPlayedAt: '2026-10-01' },
    d: { name: 'Delta', plays: 0, wins: 0, botPlays: 1, botWins: 0, byMode: {}, lastPlayedAt: '2026-12-02' },
  } };
  assert.deepEqual(mostPlayed({ data }).map((d) => d.id), ['c', 'b', 'a'], 'a deck only bots played is left out');
  assert.deepEqual(mostPlayed({ data, bots: true }).map((d) => d.id), ['a', 'c', 'b', 'd']);
  assert.deepEqual(mostPlayed({ data, mode: 'commander' }).map((d) => d.id), ['a']);
  assert.deepEqual(mostPlayed({ data, limit: 1 }).map((d) => [d.id, d.name, d.count]), [['c', 'Gamma', 5]]);
});

test('the counts are saved in deck-plays.json and survive a rename; a bad file starts again', () => {
  recordStart(gameOf([seat('a', 'red'), seat('b', 'blue')]));
  recordStart(gameOf([seat('a', 'red', { deckName: 'Red renamed' }), seat('b', 'blue')]));
  recordEnd(gameOf([seat('a', 'red'), seat('b', 'blue', { lost: true })], { phase: 'ended' }));
  recordEnd(gameOf([seat('a', 'red'), seat('b', 'blue', { lost: true })])); // not over: no win
  const saved = JSON.parse(fs.readFileSync(path.join(unitDir, 'deck-plays.json'), 'utf8'));
  assert.equal(saved.schema, 1);
  assert.equal(saved.decks.red.plays, 2);
  assert.equal(saved.decks.red.wins, 1);
  assert.equal(saved.decks.red.name, 'Red renamed');
  fs.writeFileSync(path.join(unitDir, 'deck-plays.json'), '{"schema":99}');
  assert.deepEqual(readPlays(), { schema: 1, decks: {} });
});

// ---------- through the server: a real game start, a rematch, and the API ----------
const PORT = await freePort();
const BASE = `http://127.0.0.1:${PORT}`;
const dataDir = tempDir('deck-plays-server');
const db = fixtureDb();
const cookies = {};
let proc;

before(async () => {
  fs.mkdirSync(paths(dataDir).dir, { recursive: true });
  fs.writeFileSync(paths(dataDir).index, JSON.stringify(buildIndex(oracleFixture())));
  fs.writeFileSync(path.join(dataDir, 'config.json'), JSON.stringify({ players: [{ id: 'ann', name: 'Ann' }, { id: 'bo', name: 'Bo' }], scryfall: { autoRefresh: false } }));
  fs.mkdirSync(path.join(dataDir, 'decks'));
  for (const d of [deckOf(db, 'red', { Mountain: 52, 'Lightning Bolt': 4, 'Llanowar Elves': 4 }), deckOf(db, 'blue', { Island: 52, Counterspell: 4, 'Delver of Secrets': 4 })]) {
    fs.writeFileSync(path.join(dataDir, 'decks', `${d.id}.json`), JSON.stringify(d));
  }
  proc = spawn(process.execPath, [path.join(ROOT, 'server/index.js')], {
    env: { ...process.env, MTG_CONFIG: path.join(dataDir, 'config.json'), MTG_DATA: dataDir, LIBRARY_SYNC: '0', PORT: String(PORT), HOST: '127.0.0.1', CLOSE_GRACE: '0' },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  await new Promise((resolve, reject) => {
    proc.stdout.on('data', (d) => { if (String(d).includes('listening')) resolve(); });
    proc.on('exit', (c) => reject(new Error(`server exited ${c}`)));
  });
  for (const who of ['ann', 'bo']) cookies[who] = await signUp(BASE, who);
});
after(() => proc?.kill());

async function connect(who) {
  const ws = new WebSocket(`ws://127.0.0.1:${PORT}`, { headers: { cookie: cookies[who] } });
  const inbox = [];
  const waiters = new Set();
  ws.on('message', (m) => { inbox.push(JSON.parse(m)); for (const w of [...waiters]) w(); });
  await new Promise((r, j) => { ws.on('open', r); ws.on('error', j); });
  const next = (pred, ms = 3000) => new Promise((resolve, reject) => {
    const check = () => {
      const i = inbox.findIndex(pred);
      if (i < 0) return;
      const [m] = inbox.splice(i, 1);
      waiters.delete(check); clearTimeout(timer); resolve(m);
    };
    const timer = setTimeout(() => { waiters.delete(check); reject(new Error('timed out')); }, ms);
    waiters.add(check); check();
  });
  const send = (msg) => ws.send(JSON.stringify(msg));
  return { ws, next, send, act: (action) => send({ type: 'action', action }), state: (pred = () => true) => next((m) => m.type === 'state' && pred(m.state, m)) };
}
const api = async (p) => (await fetch(`${BASE}${p}`, { headers: { cookie: cookies.ann } })).json();

test('server: starting a game counts a play for each deck, the winner gets a win, a rematch is a new play', async () => {
  const ann = await connect('ann');
  ann.send({ type: 'create' });
  const { code } = await ann.next((m) => m.type === 'joined');
  const bo = await connect('bo');
  bo.send({ type: 'join', code });
  await bo.next((m) => m.type === 'joined');
  ann.send({ type: 'deck', id: 'red' }); bo.send({ type: 'deck', id: 'blue' });
  await ann.state((s) => s.players.length === 2 && s.players.every((p) => p.deck));
  ann.act({ type: 'ready', ready: true }); bo.act({ type: 'ready', ready: true });
  await ann.state((s) => s.players.every((p) => p.ready));
  assert.deepEqual(await api('/api/decks/most-played'), [], 'nothing played yet');
  ann.send({ type: 'start' });
  await ann.state((s) => s.phase === 'mulligan');
  let list = await api('/api/decks');
  assert.equal(list.find((d) => d.id === 'red').plays, 1);
  assert.equal(list.find((d) => d.id === 'blue').plays, 1);
  bo.act({ type: 'concede' });
  await ann.state((s) => s.phase === 'ended');
  ann.act({ type: 'rematch' });
  await ann.state((s) => s.phase === 'lobby');
  bo.act({ type: 'ready', ready: true }); ann.act({ type: 'ready', ready: true });
  await ann.state((s) => s.phase === 'lobby' && s.players.every((p) => p.ready));
  ann.send({ type: 'start' });
  await ann.state((s) => s.phase === 'mulligan');
  const red = await api('/api/decks/red');
  assert.equal(red.played.plays, 2);
  assert.equal(red.played.wins, 1, "Bo conceded: Ann's red deck won");
  assert.equal(red.played.finished, 1, 'the second game is still going');
  assert.deepEqual(red.played.byMode, { '1v1': 2 });
  assert.equal((await api('/api/decks/blue')).played.wins, 0);
  list = await api('/api/decks');
  assert.deepEqual(['red', 'blue'].map((id) => { const d = list.find((x) => x.id === id); return [d.plays, d.wins]; }), [[2, 1], [2, 0]], "the library's Most played order has plays and wins");
  list = await api('/api/decks/most-played?limit=5');
  assert.deepEqual(list.map((d) => [d.id, d.count]), [['red', 2], ['blue', 2]], 'tied on plays: the deck with a win first');
  ann.ws.close(); bo.ws.close();
});
