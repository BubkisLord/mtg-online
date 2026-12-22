// The table over WebSocket, end to end: two players start a game with real deck files, each gets
// their own filtered state and events, the game is saved per turn, and it survives a server restart.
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
const PORT = await freePort();
const BASE = `http://127.0.0.1:${PORT}`;
const dataDir = tempDir('table-server');
let proc;
const cookies = {};

async function startServer() {
  proc = spawn(process.execPath, [path.join(ROOT, 'server/index.js')], {
    env: { ...process.env, MTG_CONFIG: path.join(dataDir, 'config.json'), MTG_DATA: dataDir, LIBRARY_SYNC: '0', PORT: String(PORT), HOST: '127.0.0.1', CLOSE_GRACE: '0' },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  await new Promise((resolve, reject) => {
    proc.stdout.on('data', (d) => { if (String(d).includes('listening')) resolve(); });
    proc.on('exit', (c) => reject(new Error(`server exited ${c}`)));
  });
}
async function stopServer() {
  const p = proc; proc = null;
  await new Promise((r) => { p.once('exit', r); p.kill('SIGTERM'); });
}

before(async () => {
  fs.mkdirSync(paths(dataDir).dir, { recursive: true });
  fs.writeFileSync(paths(dataDir).index, JSON.stringify(buildIndex(oracleFixture())));
  fs.writeFileSync(path.join(dataDir, 'config.json'), JSON.stringify({ players: [{ id: 'ann', name: 'Ann', host: true }, { id: 'bo', name: 'Bo' }], scryfall: { autoRefresh: false } }));
  const db = fixtureDb();
  fs.mkdirSync(path.join(dataDir, 'decks'));
  for (const d of [deckOf(db, 'red', { Mountain: 52, 'Lightning Bolt': 4, 'Llanowar Elves': 4 }), deckOf(db, 'blue', { Island: 52, Counterspell: 4, 'Delver of Secrets': 4 })]) {
    fs.writeFileSync(path.join(dataDir, 'decks', `${d.id}.json`), JSON.stringify(d));
  }
  await startServer();
  for (const who of ['ann', 'bo']) {
    cookies[who] = await signUp(BASE, who);
  }
});
after(() => proc?.kill());

// A socket with an inbox: next(pred) resolves with the first unread message matching pred.
async function connect(who) {
  const ws = new WebSocket(`ws://127.0.0.1:${PORT}`, { headers: { cookie: cookies[who] } });
  const inbox = [];
  const waiters = [];
  ws.on('message', (m) => {
    inbox.push(JSON.parse(m));
    for (const w of [...waiters]) w();
  });
  await new Promise((r, j) => { ws.on('open', r); ws.on('error', j); });
  const next = (pred, ms = 3000) => new Promise((resolve, reject) => {
    const check = () => {
      const i = inbox.findIndex(pred);
      if (i < 0) return false;
      const [m] = inbox.splice(i, 1);
      waiters.splice(waiters.indexOf(check), 1);
      clearTimeout(timer);
      resolve(m);
      return true;
    };
    const timer = setTimeout(() => { waiters.splice(waiters.indexOf(check), 1); reject(new Error(`timed out waiting (unread: ${JSON.stringify(inbox.filter((x) => x.type !== 'state'))})`)); }, ms);
    waiters.push(check);
    check();
  });
  const send = (msg) => ws.send(JSON.stringify(msg));
  const act = (action) => send({ type: 'action', action });
  const state = (pred = () => true) => next((m) => m.type === 'state' && pred(m.state, m));
  return { ws, next, send, act, state, inbox };
}

let code, annSeat, boSeat;

test('two players start a game over WebSocket and each sees only their own hand', async () => {
  const ann = await connect('ann');
  ann.send({ type: 'create' });
  const joined = await ann.next((m) => m.type === 'joined');
  code = joined.code; annSeat = joined;
  const bo = await connect('bo');
  bo.send({ type: 'join', code });
  boSeat = await bo.next((m) => m.type === 'joined');
  ann.send({ type: 'deck', id: 'red' });
  bo.send({ type: 'deck', id: 'blue' });
  await ann.state((s) => s.players.length === 2 && s.players.every((p) => p.deck));
  ann.act({ type: 'ready', ready: true });
  bo.act({ type: 'ready', ready: true });
  await ann.state((s) => s.players.every((p) => p.ready));
  ann.send({ type: 'start' });
  const flip = await ann.state((s) => s.phase === 'mulligan');
  assert.ok(flip.events.some((e) => /Coin flip/.test(e.text)), 'the new events come with the state');
  assert.equal(flip.state.zones.byPlayer[annSeat.playerId].hand.length, 0, 'no hand before the choice');
  (flip.state.choosing === annSeat.playerId ? ann : bo).act({ type: 'chooseFirst', choice: 'play' });
  const a = await ann.state((s) => s.phase === 'mulligan' && !s.choosing);
  const b = (await bo.state((s) => s.phase === 'mulligan' && !s.choosing));
  assert.equal(a.state.zones.byPlayer[annSeat.playerId].hand.length, 7);
  assert.equal(a.state.zones.byPlayer[boSeat.playerId].hand, null);
  const annHand = a.state.zones.byPlayer[annSeat.playerId].hand;
  const seenByBo = JSON.stringify(b);
  for (const u of annHand) assert.ok(!seenByBo.includes(u));
  for (const name of ['Lightning Bolt', 'Mountain']) assert.ok(!seenByBo.includes(fixtureDb().named(name).id), `Ann's ${name} is not in Bo's message`);
  assert.ok(fs.existsSync(path.join(dataDir, 'games', `${code}.json`)), 'saved at the start');

  ann.act({ type: 'keep' });
  bo.act({ type: 'keep' });
  const play = await ann.state((s) => s.phase === 'playing');
  const active = play.state.turn.active;
  const [me, them] = active === annSeat.playerId ? [ann, bo] : [bo, ann];
  me.act({ type: 'draw', n: 1 });
  const theirView = await them.state((s, m) => m.events.some((e) => e.type === 'draw'));
  const ev = theirView.events.find((e) => e.type === 'draw');
  assert.equal(ev.uids, undefined, "the other player isn't told which card was drawn");
  assert.equal(ev.n, 1);
  const mine = (await me.state((s, m) => m.events.some((e) => e.type === 'draw'))).events.find((e) => e.type === 'draw');
  assert.equal(mine.uids.length, 1);

  them.act({ type: 'nextStep' });
  const err = await them.next((m) => m.type === 'error');
  assert.match(err.message, /active player/);

  // eight cards: End turn stops at cleanup for the discard, then the turn passes
  me.act({ type: 'endTurn' });
  const cleanup = await me.state((s) => s.turn?.step === 'cleanup' && s.discard === 1);
  me.act({ type: 'discardToHand', uids: [cleanup.state.zones.byPlayer[cleanup.state.you].hand[0]] });
  await them.state((s) => s.turn?.number === 2);
  const saved = JSON.parse(fs.readFileSync(path.join(dataDir, 'games', `${code}.json`), 'utf8'));
  assert.equal(saved.schema, 1);
  assert.equal(saved.game.turn.number, 2, 'saved after the turn changed');
  ann.ws.close(); bo.ws.close();
});

test('after a restart the game is still there, and a player rejoins their seat with its token', async () => {
  await stopServer();
  await startServer();
  const games = await (await fetch(`${BASE}/api/games`, { headers: { cookie: cookies.ann } })).json();
  assert.ok(games.some((g) => g.code === code), 'listed while it waits for its players');
  const ann = await connect('ann');
  ann.send({ type: 'join', code, token: annSeat.token });
  const j = await ann.next((m) => m.type === 'joined');
  assert.equal(j.playerId, annSeat.playerId);
  const { state } = await ann.state();
  assert.equal(state.phase, 'playing');
  assert.equal(state.turn.number, 2);
  assert.equal(state.you, annSeat.playerId);
  assert.equal(state.zones.byPlayer[annSeat.playerId].hand.length >= 7, true);

  ann.act({ type: 'concede' });
  const end = await ann.state((s) => s.phase === 'ended');
  assert.equal(end.state.winner, boSeat.playerId);
  ann.ws.close();
  // everyone has left a finished game: it closes and its save is deleted
  const file = path.join(dataDir, 'games', `${code}.json`);
  for (let i = 0; i < 50 && fs.existsSync(file); i++) await new Promise((r) => setTimeout(r, 20));
  assert.ok(!fs.existsSync(file));
});
