// Lobby guards: a rematch doesn't deal in someone who left, a full table offers a seat in the stands,
// spectator sockets are capped per account, a kicked account can't sit again from a fresh tab, a
// socket from another origin is refused, and "Search library" (peek 999) looks at the whole library.
import './seed.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';
import { Game } from '../server/game/engine.js';
import { buildIndex, paths } from '../server/scryfall/index.js';
import { oracleFixture, tempDir, fixtureDb, deckOf, signUp } from './helpers.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 30000 + Math.floor(Math.random() * 20000);
const BASE = `http://127.0.0.1:${PORT}`;
const dataDir = tempDir('lobby-guards');
const db = fixtureDb();
const PEOPLE = ['ann', 'bo', 'cy', 'dee', 'eve', 'fay', 'gus', 'hal', 'ivy'];
let proc;
const cookies = {};

before(async () => {
  fs.mkdirSync(paths(dataDir).dir, { recursive: true });
  fs.writeFileSync(paths(dataDir).index, JSON.stringify(buildIndex(oracleFixture())));
  fs.writeFileSync(path.join(dataDir, 'config.json'), JSON.stringify({ players: PEOPLE.map((id) => ({ id, name: id[0].toUpperCase() + id.slice(1) })), scryfall: { autoRefresh: false } }));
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
  for (const who of PEOPLE) {
    cookies[who] = await signUp(BASE, who);
  }
});
after(() => proc?.kill());

async function connect(who, headers = {}) {
  const ws = new WebSocket(`ws://127.0.0.1:${PORT}`, { headers: { cookie: cookies[who], ...headers } });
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
    const timer = setTimeout(() => { waiters.delete(check); reject(new Error(`timed out (unread: ${JSON.stringify(inbox.filter((x) => x.type !== 'state')).slice(0, 300)})`)); }, ms);
    waiters.add(check); check();
  });
  const send = (msg) => ws.send(JSON.stringify(msg));
  return { ws, next, send, act: (action) => send({ type: 'action', action }), state: (pred = () => true) => next((m) => m.type === 'state' && pred(m.state, m)) };
}
const closeAll = (...cs) => { for (const c of cs) c.ws.close(); };

test('engine: a rematch keeps only the players still at the table ready', () => {
  const g = new Game('RM', { db });
  const [a, b] = ['A', 'B'].map((n, i) => { const p = g.addPlayer(n, { account: n }); g.chooseDeck(p.id, deckOf(db, `d${i}`, { Mountain: 60 })); g.setReady(p.id, true); return p; });
  g.start({ [a.id]: deckOf(db, 'd0', { Mountain: 60 }), [b.id]: deckOf(db, 'd1', { Mountain: 60 }) });
  for (const p of g.players) g.act(p.id, { type: 'keep' });
  b.connected = false;
  g.act(a.id, { type: 'concede' });
  g.act(a.id, { type: 'rematch' });
  assert.equal(a.ready, true);
  assert.equal(b.ready, false, 'B left: not ready until they come back');
  assert.throws(() => g.start({}), /ready/);
});

test('server: after a rematch the host cannot start while a player is away', async () => {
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
  ann.send({ type: 'start' });
  await ann.state((s) => s.phase === 'mulligan');
  ann.act({ type: 'concede' });
  await ann.state((s) => s.phase === 'ended');
  bo.ws.close();
  await ann.state((s) => s.players.some((p) => !p.connected));
  ann.act({ type: 'rematch' });
  const lobby = await ann.state((s, m) => s.phase === 'lobby' && m.events.some((e) => e.type === 'rematch'));
  assert.equal(lobby.state.players.find((p) => p.account === 'bo').ready, false);
  ann.send({ type: 'start' });
  assert.match((await ann.next((m) => m.type === 'error')).message, /Bo is not at the table|ready/);
  // Bo comes back, readies up, and the game can start
  const bo2 = await connect('bo');
  bo2.send({ type: 'join', code });
  await bo2.next((m) => m.type === 'joined' && !m.spectator);
  bo2.act({ type: 'ready', ready: true });
  await ann.state((s) => s.phase === 'lobby' && s.players.length === 2 && s.players.every((p) => p.ready && p.connected));
  ann.send({ type: 'start' });
  await bo2.state((s) => s.phase === 'mulligan');
  closeAll(ann, bo2);
});

test('server: a full table (eight) seats the ninth person in the stands, with a notice', async () => {
  const cs = [];
  for (const who of ['ann', 'bo', 'cy', 'dee', 'eve', 'fay', 'gus', 'hal']) cs.push(await connect(who));
  cs[0].send({ type: 'create' });
  const { code } = await cs[0].next((m) => m.type === 'joined');
  for (const c of cs.slice(1)) { c.send({ type: 'join', code }); await c.next((m) => m.type === 'joined'); }
  const ivy = await connect('ivy');
  ivy.send({ type: 'join', code });
  const j = await ivy.next((m) => m.type === 'joined');
  assert.equal(j.spectator, true);
  assert.match(j.notice, /full/);
  const { state } = await ivy.state();
  assert.equal(state.players.length, 8);
  closeAll(...cs, ivy);
});

test('server: spectator sockets are capped per account', async () => {
  const ann = await connect('ann');
  ann.send({ type: 'create' });
  const { code } = await ann.next((m) => m.type === 'joined');
  const tabs = [];
  for (let i = 0; i < 3; i++) {
    const c = await connect('eve');
    c.send({ type: 'join', code, spectate: true });
    assert.equal((await c.next((m) => m.type === 'joined')).spectator, true);
    tabs.push(c);
  }
  const fourth = await connect('eve');
  fourth.send({ type: 'join', code, spectate: true });
  assert.match((await fourth.next((m) => m.type === 'error')).message, /already watching/);
  tabs[0].ws.close();
  await new Promise((r) => setTimeout(r, 100));
  fourth.send({ type: 'join', code, spectate: true });
  assert.equal((await fourth.next((m) => m.type === 'joined')).spectator, true, 'a closed tab frees its place');
  closeAll(ann, ...tabs.slice(1), fourth);
});

test('server: a kicked account cannot sit again without the token, but may watch', async () => {
  const ann = await connect('ann');
  ann.send({ type: 'create' });
  const { code } = await ann.next((m) => m.type === 'joined');
  const cy = await connect('cy');
  cy.send({ type: 'join', code });
  const seat = await cy.next((m) => m.type === 'joined');
  ann.send({ type: 'kick', playerId: seat.playerId });
  await cy.next((m) => m.type === 'kicked');
  const cy2 = await connect('cy');
  cy2.send({ type: 'join', code }); // a fresh tab with no seat token
  assert.match((await cy2.next((m) => m.type === 'error')).message, /removed/);
  cy2.send({ type: 'join', code, spectate: true });
  assert.equal((await cy2.next((m) => m.type === 'joined')).spectator, true);
  const { state } = await ann.state((s) => s.players.length === 1);
  assert.equal(state.players.length, 1);
  closeAll(ann, cy, cy2);
});

test('server: a socket opened from another origin is refused', async () => {
  await assert.rejects(connect('ann', { origin: 'http://evil.example' }));
  const ok = await connect('ann', { origin: `http://127.0.0.1:${PORT}` });
  ok.ws.close();
});

test('engine: "Search library" (peek 999) looks at the whole library', () => {
  const g = new Game('PK', { db });
  const ps = ['A', 'B'].map((n, i) => { const p = g.addPlayer(n, { account: n }); g.chooseDeck(p.id, deckOf(db, `d${i}`, { Forest: 120 })); g.setReady(p.id, true); return p; });
  g.start(Object.fromEntries(ps.map((p, i) => [p.id, deckOf(db, `d${i}`, { Forest: 120 })])));
  for (const p of g.players) g.act(p.id, { type: 'keep' });
  const a = g.players[0];
  g.act(a.id, { type: 'peek', n: 999 });
  assert.equal(a.peek.uids.length, g.zones.byPlayer[a.id].library.length);
  g.act(a.id, { type: 'draw', n: 40 });
  assert.equal(g.zones.byPlayer[a.id].hand.length, 47);
});
