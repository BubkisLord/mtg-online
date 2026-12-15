// Phase stops follow the player: set in one game, they're on the profile, and the next game the same
// account sits down in starts with them. "Pass until…" doesn't carry over.
import './seed.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';
import { readStops } from '../server/profiles-store.js';
import { buildIndex, paths } from '../server/scryfall/index.js';
import { tempDir, oracleFixture, signUp } from './helpers.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 30000 + Math.floor(Math.random() * 20000);
const BASE = `http://127.0.0.1:${PORT}`;
const dataDir = tempDir('stops-saved');
process.env.MTG_DATA = dataDir; // readStops here reads the server's profiles
let proc;
let out = '';
after(() => proc?.kill());

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function start() {
  fs.mkdirSync(paths(dataDir).dir, { recursive: true });
  fs.writeFileSync(paths(dataDir).index, JSON.stringify(buildIndex(oracleFixture())));
  fs.writeFileSync(path.join(dataDir, 'config.json'), JSON.stringify({ scryfall: { autoRefresh: false } }));
  proc = spawn(process.execPath, [path.join(ROOT, 'server/index.js')], {
    env: { ...process.env, MTG_CONFIG: path.join(dataDir, 'config.json'), MTG_DATA: dataDir, LIBRARY_SYNC: '0', PORT: String(PORT), HOST: '127.0.0.1', CLOSE_GRACE: '0' },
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
  const wait = async (pred, ms = 3000) => { for (let t = 0; t < ms; t += 25) { const m = inbox.findLast(pred); if (m) return m; await sleep(25); } throw new Error('timed out'); };
  return { ws, inbox, wait, send: (msg) => ws.send(JSON.stringify(msg)), act: (action) => ws.send(JSON.stringify({ type: 'action', action })) };
}

test('stops set in one game are kept on the account and start the next game', async () => {
  await start();
  const cookie = await signUp(BASE, 'ann');
  const ann = await connect(cookie);
  ann.send({ type: 'create', name: 'Ann' });
  await ann.wait((m) => m.type === 'joined');
  ann.act({ type: 'stops', theirs: ['upkeep', 'end'], skip: false });
  ann.act({ type: 'stops', passing: true });
  await ann.wait((m) => m.type === 'state' && m.state.stops?.passing === true);
  const saved = readStops('ann');
  assert.deepEqual(saved, { mine: [], theirs: ['upkeep', 'end'], full: false, skip: false });
  ann.send({ type: 'leave' });
  ann.inbox.length = 0;
  ann.send({ type: 'create', name: 'Ann' });
  const { code } = await ann.wait((m) => m.type === 'joined');
  const st = (await ann.wait((m) => m.type === 'state' && m.state.code === code)).state;
  assert.deepEqual(st.stops, { mine: [], theirs: ['upkeep', 'end'], full: false, skip: false, passing: false });
  // a friend joining keeps their own defaults
  const bo = await connect(await signUp(BASE, 'bo'));
  bo.send({ type: 'join', code });
  await bo.wait((m) => m.type === 'joined');
  const bst = (await bo.wait((m) => m.type === 'state' && m.state.stops)).state;
  assert.deepEqual(bst.stops, { mine: [], theirs: ['end'], full: false, skip: true, passing: false });
});
