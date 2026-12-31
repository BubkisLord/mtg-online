// The real server, end to end: accounts and per-tab logins, deck import over HTTP and a lobby over WebSocket.
import './seed.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';
import { buildIndex, paths } from '../server/scryfall/index.js';
import { oracleFixture, tempDir, signUp, freePort } from './helpers.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = await freePort();
const BASE = `http://127.0.0.1:${PORT}`;
let proc;

before(async () => {
  const dataDir = tempDir('server');
  fs.mkdirSync(paths(dataDir).dir, { recursive: true });
  fs.writeFileSync(paths(dataDir).index, JSON.stringify(buildIndex(oracleFixture())));
  const cfg = path.join(dataDir, 'config.json');
  fs.writeFileSync(cfg, JSON.stringify({ hosts: ['ann'], scryfall: { autoRefresh: false } }));
  proc = spawn(process.execPath, [path.join(ROOT, 'server/index.js')], { env: { ...process.env, LOGIN_LIMIT: '8', MTG_CONFIG: cfg, MTG_DATA: dataDir, LIBRARY_SYNC: '0', PORT: String(PORT), HOST: '127.0.0.1' }, stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((resolve, reject) => {
    proc.stdout.on('data', (d) => { if (String(d).includes('listening')) resolve(); });
    proc.on('exit', (c) => reject(new Error(`server exited ${c}`)));
  });
  BO = await signUp(BASE, 'bo');
});
after(() => proc?.kill());
let BO; // one account for the API tests: logins are limited to 8 a minute per address (LOGIN_LIMIT)

async function login(username, password) {
  const r = await fetch(`${BASE}/api/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username, password }) });
  return { r, cookie: r.headers.get('set-cookie')?.split(';')[0] };
}
const get = (p, cookie) => fetch(`${BASE}${p}`, { headers: cookie ? { cookie } : {}, redirect: 'manual' });

test('pages load without a login (the page sends you to log in); the API does not', async () => {
  assert.equal((await get('/')).status, 200);
  assert.equal((await get('/login.html')).status, 200);
  assert.equal((await get('/app.js')).status, 200);
  assert.equal((await get('/api/decks')).status, 401);
});

test('accounts: no server password, usernames are unique, and a login names the account', async () => {
  const mk = (body) => fetch(`${BASE}/api/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ create: true, ...body }) });
  assert.equal((await mk({ username: 'bo', password: 'whatever1' })).status, 400, 'taken');
  assert.equal((await mk({ username: 'x y', password: 'whatever1' })).status, 400, 'bad username');
  const ann = await mk({ username: 'Ann', name: 'Ann A', password: 'pw-ann-1' });
  assert.equal(ann.status, 200);
  assert.match(ann.headers.get('set-cookie'), /HttpOnly/);
  const { token, player } = await ann.json();
  assert.deepEqual(player, { id: 'ann', name: 'Ann A', host: true });
  const me = await (await fetch(`${BASE}/api/me`, { headers: { authorization: `Bearer ${token}` } })).json();
  assert.equal(me.player.id, 'ann'); assert.equal(me.host, true); assert.equal(me.token, token);
  const { r, cookie } = await login('ann', 'pw-ann-1');
  assert.equal(r.status, 200);
  assert.equal((await (await get('/api/me', cookie)).json()).player.name, 'Ann A');
  assert.equal((await (await get('/api/me', BO)).json()).host, false);
});

test('each tab is its own player: the Authorization header wins over the cookie', async () => {
  const { token } = await (await login('ann', 'pw-ann-1')).r.json();
  const me = await (await fetch(`${BASE}/api/me`, { headers: { cookie: BO, authorization: `Bearer ${token}` } })).json();
  assert.equal(me.player.id, 'ann');
  // and on a WebSocket, the 'auth.<token>' subprotocol
  const w = new WebSocket(`ws://127.0.0.1:${PORT}`, ['mtg', `auth.${token}`], { headers: { cookie: BO } });
  const state = new Promise((resolve) => w.on('message', (m) => { const x = JSON.parse(m); if (x.type === 'state') resolve(x.state); }));
  await new Promise((res) => w.on('open', res));
  assert.equal(w.protocol, 'mtg');
  w.send(JSON.stringify({ type: 'create' }));
  assert.equal((await state).players[0].account, 'ann');
  w.close();
});

test('a deck imports from text, unknown names are reported, and only its owner or the host may delete', async () => {
  const bo = BO;
  const post = (body, cookie) => fetch(`${BASE}/api/decks/import`, { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const bad = await post({ text: '4 Lightning Bolt\n56 Mountain\n2 Made Up Card' }, bo);
  assert.equal(bad.status, 422);
  assert.deepEqual((await bad.json()).unknown, ['Made Up Card']);
  const ok = await post({ name: 'Burn', text: 'Deck\n4 Lightning Bolt\n56 Mountain\n\nSideboard\n2 Fire // Ice' }, bo);
  assert.equal(ok.status, 201);
  const d = await ok.json();
  assert.equal(d.owner, 'bo'); assert.equal(d.check.ok, true); assert.equal(d.sideboard.length, 1);
  assert.match(d.text, /4 Lightning Bolt/);
  const list = await (await get('/api/decks', bo)).json();
  assert.ok(list.some((x) => x.id === d.id && x.cards === 60));
  const del = async (id, cookie) => (await fetch(`${BASE}/api/decks/${id}`, { method: 'DELETE', headers: { cookie } })).status;
  const ann = (await login('ann', 'pw-ann-1')).cookie, hers = await (await post({ name: 'Hers', text: '60 Mountain' }, ann)).json();
  assert.equal(await del(hers.id, bo), 404, 'another player’s deck isn’t even there');
  assert.equal(await del(d.id, bo), 200, 'mine is mine to delete');
  assert.equal((await get(`/api/decks/${d.id}`, bo)).status, 404);
});

test('card search and lookups work over the API', async () => {
  const bo = BO;
  const s = await (await get('/api/cards?q=t:instant%20c:r', bo)).json();
  assert.ok(s.cards.some((c) => c.name === 'Lightning Bolt'));
  assert.equal((await (await get('/api/cards/named?name=lightning%20bolt', bo)).json()).cost, '{R}');
  assert.equal((await get('/api/cards/named?name=nope', bo)).status, 404);
});

test('the WebSocket refuses strangers; a logged-in player can open a table', async () => {
  await assert.rejects(new Promise((resolve, reject) => { const w = new WebSocket(`ws://127.0.0.1:${PORT}`); w.on('open', resolve); w.on('error', reject); }));
  const bo = BO;
  const w = new WebSocket(`ws://127.0.0.1:${PORT}`, { headers: { cookie: bo } });
  const msgs = [];
  const state = new Promise((resolve) => w.on('message', (m) => { const x = JSON.parse(m); msgs.push(x); if (x.type === 'state') resolve(x.state); }));
  await new Promise((r) => w.on('open', r));
  w.send(JSON.stringify({ type: 'create' }));
  const s = await state;
  assert.equal(s.phase, 'lobby'); assert.equal(s.players[0].name, 'Bo'); assert.equal(s.players[0].account, 'bo');
  assert.equal(s.options.responseWindow, 4);
  w.close();
});

test('a wrong password is refused, and logins are rate limited', async () => {
  const codes = [];
  for (let i = 0; i < 4; i++) codes.push((await login('ann', 'wrong')).r.status);
  assert.ok(codes.every((c) => c === 401 || c === 429));
  assert.ok(codes.includes(429), 'nine tries from one address inside a minute: the last ones are refused');
});
