// Endpoints the tavern and the deckbuilder lean on: open tables flag the seat you already hold
// (so "Continue your game" works from any browser), and a list can be parsed without saving a deck
// (the builder's "Replace this deck's list").
import './seed.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';
import { buildIndex, paths } from '../server/scryfall/index.js';
import { oracleFixture, tempDir, fixtureDb, signUp, freePort } from './helpers.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = await freePort();
const BASE = `http://127.0.0.1:${PORT}`;
const db = fixtureDb();
const ref = (name) => db.named(name).id;
let proc, ANN, BO, dataDir;

before(async () => {
  dataDir = tempDir('lobbyui');
  fs.mkdirSync(paths(dataDir).dir, { recursive: true });
  fs.writeFileSync(paths(dataDir).index, JSON.stringify(buildIndex(oracleFixture())));
  fs.mkdirSync(path.join(dataDir, 'decks'), { recursive: true });
  const cfg = path.join(dataDir, 'config.json');
  fs.writeFileSync(cfg, JSON.stringify({ players: [{ id: 'ann', name: 'Ann', host: true }, { id: 'bo', name: 'Bo' }], scryfall: { autoRefresh: false } }));
  proc = spawn(process.execPath, [path.join(ROOT, 'server/index.js')], { env: { ...process.env, MTG_CONFIG: cfg, MTG_DATA: dataDir, LIBRARY_SYNC: '0', PORT: String(PORT), HOST: '127.0.0.1' }, stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((resolve, reject) => {
    proc.stdout.on('data', (d) => { if (String(d).includes('listening')) resolve(); });
    proc.on('exit', (c) => reject(new Error(`server exited ${c}`)));
  });
  ANN = await login('ann');
  BO = await login('bo');
});
after(() => proc?.kill());

async function login(player) {
  return signUp(BASE, player);
}
const call = (p, cookie, { method = 'GET', body } = {}) => fetch(`${BASE}${p}`, { method, headers: { cookie, 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });

test('a list can be parsed into card references without saving a deck', async () => {
  const before = fs.readdirSync(path.join(dataDir, 'decks')).length;
  const r = await call('/api/decks/parse', BO, { method: 'POST', body: { text: 'Deck\n4 Lightning Bolt\n20 Mountain\n\nSideboard\n2 Lightning Bolt' } });
  assert.equal(r.status, 200);
  const d = await r.json();
  assert.equal(d.format, 'constructed');
  assert.deepEqual(d.main.map((e) => [e.card, e.qty]).sort(), [[ref('Lightning Bolt'), 4], [ref('Mountain'), 20]].sort());
  assert.deepEqual(d.sideboard.map((e) => [e.card, e.qty]), [[ref('Lightning Bolt'), 2]]);
  assert.equal(d.commander, null);
  assert.equal(fs.readdirSync(path.join(dataDir, 'decks')).length, before, 'nothing was saved');

  const bad = await call('/api/decks/parse', BO, { method: 'POST', body: { text: '4 Lightning Bolt\n1 Not A Real Card' } });
  assert.equal(bad.status, 422);
  assert.deepEqual((await bad.json()).unknown, ['Not A Real Card']);
  const anyway = await (await call('/api/decks/parse', BO, { method: 'POST', body: { text: '4 Lightning Bolt\n1 Not A Real Card', allowUnknown: true } })).json();
  assert.equal(anyway.main.length, 1);

  const cmd = await (await call('/api/decks/parse', BO, { method: 'POST', body: { text: "Commander\n1 Atraxa, Praetors' Voice\n\nDeck\n99 Island" } })).json();
  assert.equal(cmd.format, 'commander');
  assert.equal(cmd.commander, ref("Atraxa, Praetors' Voice"));
  assert.equal((await call('/api/decks/parse', BO, { method: 'POST', body: { text: '' } })).status, 400);
});

test('open tables mark the one where you already have a seat', async () => {
  const ws = new WebSocket(`ws://127.0.0.1:${PORT}`, { headers: { cookie: ANN } });
  const states = [];
  ws.on('message', (m) => { const msg = JSON.parse(m); if (msg.type === 'state') states.push(msg.state); });
  await new Promise((r) => ws.on('open', r));
  ws.send(JSON.stringify({ type: 'create', visibility: 'public' }));
  for (let i = 0; i < 50 && !states.length; i++) await new Promise((r) => setTimeout(r, 40));
  const code = states[0].code;
  const forAnn = (await (await call('/api/games', ANN)).json()).find((g) => g.code === code);
  const forBo = (await (await call('/api/games', BO)).json()).find((g) => g.code === code);
  assert.equal(forAnn.you, true);
  assert.equal(forBo.you, false);
  assert.deepEqual(forBo.players, ['Ann']);
  ws.close();
});

test('card search ranks a typed name: exact, then starts-with, then word-start, then the rest', async () => {
  const names = async (q) => (await (await call(`/api/cards?q=${encodeURIComponent(q)}&limit=100`, BO)).json()).cards.map((c) => c.name);
  // "Elvish …" names start with "el"; "Llanowar Elves" has a word starting with it; "Delver of
  // Secrets // …" only contains it (and comes first alphabetically)
  const el = await names('el');
  assert.ok(el[0].startsWith('Elvish'), 'a name starting with it comes first');
  const llanowar = el.indexOf('Llanowar Elves'), delver = el.indexOf('Delver of Secrets // Insectile Aberration');
  assert.ok(llanowar > 0 && (delver < 0 || delver > llanowar), 'a word start beats a plain contains');
  assert.ok(el.indexOf('Serra Angel') > 0);
  assert.equal((await names('lightning bolt'))[0], 'Lightning Bolt');
  assert.equal((await names('ice'))[0], 'Fire // Ice', 'a face name counts as exact');
  // non-name terms still filter and keep index order
  assert.deepEqual(await names('t:basic t:land'), ['Forest', 'Island', 'Mountain', 'Plains', 'Swamp']);
});

test('random card endpoint returns a card matching the search, or 404', async () => {
  const r = await call(`/api/cards/random?q=${encodeURIComponent('t:creature')}`, BO);
  assert.equal(r.status, 200);
  assert.match((await r.json()).type, /Creature/);
  assert.equal((await call(`/api/cards/random?q=${encodeURIComponent('t:nosuchtype')}`, BO)).status, 404);
});

test('a 100-card singleton Commander deck is also a legal 60+ constructed deck', async () => {
  const main = [['Island', 60], ['Counterspell', 1], ['Serra Angel', 1], ['Llanowar Elves', 1], ['Forest', 36]].map(([n, qty]) => ({ card: ref(n), qty, name: n }));
  const cmdr = { format: 'commander', commander: ref("Atraxa, Praetors' Voice"), main, sideboard: [] };
  const asCmd = await (await call('/api/decks/check?mode=commander', BO, { method: 'POST', body: cmdr })).json();
  const as1v1 = await (await call('/api/decks/check?mode=1v1', BO, { method: 'POST', body: cmdr })).json();
  assert.equal(asCmd.ok, true, asCmd.errors.join('; '));
  assert.equal(as1v1.ok, true, as1v1.errors.join('; '));
});
