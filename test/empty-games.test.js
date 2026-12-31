// Empty games go (game night, 14 Dec 2026): a game nobody has been in for ten minutes is removed, its
// save too, and saves from before the clear-out are dropped at start-up. The server runs here with a
// short waits (EMPTY_GAME_MS, and EMPTY_PLAYING_MS for a game under way, a day in real life).
import './seed.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';
import { Game } from '../server/game/engine.js';
import { GAMES_GEN } from '../server/games-store.js';
import { buildIndex, paths } from '../server/scryfall/index.js';
import { fixtureDb, deckOf, tempDir, oracleFixture, signUp, freePort } from './helpers.js';

const db = fixtureDb();
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = await freePort();
const BASE = `http://127.0.0.1:${PORT}`;
const dataDir = tempDir('empty-games');
const gamesDir = path.join(dataDir, 'games');
const EMPTY_MS = 1000, PLAYING_MS = 4000; // a lobby; a game under way
let proc;
let out = '';
after(() => proc?.kill());

function playing(code) {
  const g = new Game(code, { db });
  const byPid = {};
  for (let i = 0; i < 2; i++) {
    const p = g.addPlayer(`P${i}`, { account: `p${i}` });
    const d = deckOf(db, `deck-${i}`, { Mountain: 40, 'Llanowar Elves': 20 });
    g.chooseDeck(p.id, d); g.setReady(p.id, true);
    byPid[p.id] = d;
  }
  g.setOption('visibility', 'public'); // so that someone who isn't in it sees it listed
  g.start(byPid);
  for (const p of g.players) g.act(p.id, { type: 'keep' });
  return g;
}
const save = (g, extra) => fs.writeFileSync(path.join(gamesDir, `${g.code}.json`), JSON.stringify({ schema: 1, savedAt: new Date().toISOString(), ...extra, game: g }));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function start() {
  fs.mkdirSync(paths(dataDir).dir, { recursive: true });
  fs.writeFileSync(paths(dataDir).index, JSON.stringify(buildIndex(oracleFixture())));
  fs.writeFileSync(path.join(dataDir, 'config.json'), JSON.stringify({ scryfall: { autoRefresh: false } }));
  fs.mkdirSync(gamesDir, { recursive: true });
  save(playing('OLD1')); // from before the clear-out: no generation mark
  save(playing('NEW1'), { gen: GAMES_GEN });
  proc = spawn(process.execPath, [path.join(ROOT, 'server/index.js')], {
    env: { ...process.env, MTG_CONFIG: path.join(dataDir, 'config.json'), MTG_DATA: dataDir, LIBRARY_SYNC: '0', PORT: String(PORT), HOST: '127.0.0.1', CLOSE_GRACE: '0', EMPTY_GAME_MS: String(EMPTY_MS), EMPTY_PLAYING_MS: String(PLAYING_MS) },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  proc.stdout.on('data', (d) => { out += d; });
  proc.stderr.on('data', (d) => { out += d; });
  await new Promise((resolve, reject) => {
    proc.stdout.on('data', (d) => { if (String(d).includes('listening')) resolve(); });
    proc.on('exit', (c) => reject(new Error(`server exited ${c}: ${out}`)));
  });
}

async function connect(cookie) {
  const ws = new WebSocket(`ws://127.0.0.1:${PORT}`, { headers: { cookie } });
  const inbox = [];
  ws.on('message', (m) => inbox.push(JSON.parse(m)));
  await new Promise((r, j) => { ws.on('open', r); ws.on('error', j); });
  const wait = async (pred, ms = 3000) => { for (let t = 0; t < ms; t += 25) { const m = inbox.find(pred); if (m) return m; await sleep(25); } throw new Error('timed out'); };
  return { ws, wait, send: (msg) => ws.send(JSON.stringify(msg)) };
}

test('saves from before the clear-out are dropped; a game nobody is in goes after the wait; one with a person stays', async () => {
  await start();
  const files = () => fs.readdirSync(gamesDir).filter((f) => f.endsWith('.json'));
  assert.deepEqual(files(), ['NEW1.json'], 'the old save is gone at start-up');
  const cookie = await signUp(BASE, 'ann');
  const list = async () => (await (await fetch(`${BASE}/api/games`, { headers: { cookie } })).json()).map((g) => g.code);
  assert.deepEqual(await list(), ['NEW1']);
  // a table with someone at it stays, however long; the game under way outlasts the wait for an empty lobby
  const ann = await connect(cookie);
  ann.send({ type: 'create', name: 'Ann' });
  const { code } = await ann.wait((m) => m.type === 'joined');
  await sleep(EMPTY_MS * 2);
  assert.deepEqual((await list()).sort(), ['NEW1', code].sort(), 'a game under way is kept for longer');
  assert.deepEqual(files(), ['NEW1.json']);
  await sleep(PLAYING_MS);
  assert.deepEqual(await list(), [code], 'the empty saved game went; the one Ann sits at stayed');
  assert.deepEqual(files(), [], 'its save went with it');
  assert.match(out, /Removed game NEW1: nobody has been in it/);
  // Ann leaves: her table goes too once the wait is up
  ann.ws.close();
  await sleep(EMPTY_MS * 2);
  assert.deepEqual(await list(), []);
});
