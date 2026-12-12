// The official deck browser's HTTP routes (server/official-api.js), against a fake MTGJSON and Scryfall:
// browsing, a deck's preview, importing it (fetching a missing card) into the shared library.
import './seed.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { buildIndex, paths } from '../server/scryfall/index.js';
import { oracleFixture, tempDir, fixtureDb, signUp } from './helpers.js';
import { serve, NEW_CARD } from './official-fixture.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 30000 + Math.floor(Math.random() * 20000);
const BASE = `http://127.0.0.1:${PORT}`;
const db = fixtureDb();
let proc, remote, ANN, BO, dataDir;

before(async () => {
  remote = await serve(db);
  dataDir = tempDir('official-api');
  fs.mkdirSync(paths(dataDir).dir, { recursive: true });
  fs.writeFileSync(paths(dataDir).index, JSON.stringify(buildIndex(oracleFixture())));
  const cfg = path.join(dataDir, 'config.json');
  fs.writeFileSync(cfg, JSON.stringify({ players: [{ id: 'ann', name: 'Ann', host: true }, { id: 'bo', name: 'Bo' }], scryfall: { autoRefresh: false } }));
  proc = spawn(process.execPath, [path.join(ROOT, 'server/index.js')], {
    env: { ...process.env, MTG_CONFIG: cfg, MTG_DATA: dataDir, LIBRARY_SYNC: '0', PORT: String(PORT), HOST: '127.0.0.1', MTG_MTGJSON_BASE: `${remote.base}/api/v5`, MTG_SCRYFALL_API: remote.base },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  await new Promise((resolve, reject) => {
    proc.stdout.on('data', (d) => { if (String(d).includes('listening')) resolve(); });
    proc.on('exit', (c) => reject(new Error(`server exited ${c}`)));
  });
  ANN = await signUp(BASE, 'ann');
  BO = await signUp(BASE, 'bo');
});
after(() => { proc?.kill(); remote?.close(); });

const call = (p, cookie, { method = 'GET', body } = {}) => fetch(`${BASE}${p}`, { method, headers: { cookie, 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
const get = async (p, cookie = BO) => { const r = await call(p, cookie); assert.equal(r.status, 200, `${p}: ${r.status}`); return r.json(); };

test('the catalogue lists official decks with set names, newest first, hiding non-decks', async () => {
  const r = await get('/api/official');
  assert.deepEqual(r.decks.map((d) => d.name), ['Dragon Fire', 'Rat Pack']);
  assert.equal(r.total, 2);
  const rat = r.decks.find((d) => d.name === 'Rat Pack');
  assert.equal(rat.setName, 'Test Commander');
  assert.equal(rat.format, 'commander');
  assert.equal(rat.inLibrary, null);
  assert.deepEqual(r.sets.map((s) => s.code), ['TTH', 'TCM']);
  assert.equal(r.host, false);
  assert.equal((await get('/api/official?all=1')).total, 3);
  assert.deepEqual((await get('/api/official?format=commander')).decks.map((d) => d.name), ['Rat Pack']);
  assert.deepEqual((await get('/api/official?q=dragon')).decks.map((d) => d.name), ['Dragon Fire']);
  assert.equal((await get('/api/official?limit=1&offset=1')).decks[0].name, 'Rat Pack');
  assert.equal((await call('/api/official', '')).status, 401, 'players only');
});

test('summaries fill in for tiles on screen, then colour filters and sorting see them', async () => {
  assert.equal((await get('/api/official?colours=R')).total, 0, 'no deck read yet');
  const r = await (await call('/api/official/summaries', BO, { method: 'POST', body: { files: ['RatPack_TCM', 'DragonFire_TTH'] } })).json();
  assert.deepEqual(r.summaries.RatPack_TCM.colours, ['W', 'U', 'B', 'G']);
  assert.equal(r.summaries.DragonFire_TTH.saltWord, 'Mild');
  const red = await get('/api/official?colours=R');
  assert.deepEqual(red.decks.map((d) => d.name), ['Dragon Fire']);
  assert.equal(red.rated, 2); assert.equal(red.of, 2);
  assert.deepEqual((await get('/api/official?sort=popular')).decks.map((d) => d.name), ['Rat Pack', 'Dragon Fire']);
});

test('a deck preview lists its cards, the ones missing from the index and its legality', async () => {
  const d = await get('/api/official/deck/DragonFire_TTH');
  assert.equal(d.name, 'Dragon Fire');
  assert.deepEqual(d.missing, ['Brand New Dragon']);
  assert.equal(d.main.find((e) => e.name === 'Lightning Bolt').id, db.named('Lightning Bolt').id);
  assert.equal(d.main.find((e) => e.name === 'Brand New Dragon').id, null);
  assert.deepEqual(d.sideboard.map((e) => e.name), ['Shock']);
  assert.equal(d.legal['1v1'].ok, false, '58 known cards: short until the missing card is fetched');
  const c = await get('/api/official/deck/RatPack_TCM');
  assert.equal(c.commanders[0].name, "Atraxa, Praetors' Voice");
  assert.equal(c.legal.commander.ok, true);
  assert.equal((await call('/api/official/deck/Nope_XXX', BO)).status, 404);
});

test('importing fetches the missing card, saves the deck to the library, and only once', async () => {
  const r = await call('/api/official/deck/DragonFire_TTH/import', BO, { method: 'POST', body: {} });
  assert.equal(r.status, 201);
  const body = await r.json();
  assert.equal(body.deck.id, 'precon-tth-dragon-fire');
  assert.deepEqual(body.added, ['Brand New Dragon']);
  assert.equal(body.legal['1v1'].ok, true);
  assert.equal(body.deck.cards, 60);
  const saved = JSON.parse(fs.readFileSync(path.join(dataDir, 'decks', 'precon-tth-dragon-fire.json'), 'utf8'));
  assert.equal(saved.owner, 'library');
  assert.ok(saved.tags.includes('precon'));
  assert.equal(saved.meta.mtgjsonFile, 'DragonFire_TTH');
  assert.equal(saved.meta.importedBy, 'bo');
  assert.ok(saved.main.some((e) => e.card === NEW_CARD.oracle_id));
  // the library and the card search see it straight away
  const lib = await get('/api/decks');
  assert.equal(lib.find((d) => d.id === 'precon-tth-dragon-fire').shelf, '60-card precons');
  assert.equal((await get(`/api/cards/${NEW_CARD.oracle_id}`)).name, 'Brand New Dragon');
  assert.equal((await get('/api/official?q=dragon')).decks[0].inLibrary, 'precon-tth-dragon-fire');
  const again = await call('/api/official/deck/DragonFire_TTH/import', ANN, { method: 'POST', body: {} });
  assert.equal(again.status, 200);
  assert.equal((await again.json()).already, true);
});

test('cards Scryfall doesn’t have stop an import until the player says to go on without them', async () => {
  const deckFile = path.join(dataDir, 'mtgjson', 'decks', 'RatPack_TCM.json'); // cached: add a card nobody has
  const json = JSON.parse(fs.readFileSync(deckFile, 'utf8'));
  json.data.mainBoard.push({ name: 'Imaginary Card', count: 1, identifiers: {} });
  fs.writeFileSync(deckFile, JSON.stringify(json));
  const r = await call('/api/official/deck/RatPack_TCM/import', BO, { method: 'POST', body: {} });
  assert.equal(r.status, 422);
  assert.deepEqual((await r.json()).unknown, ['Imaginary Card']);
  const ok = await call('/api/official/deck/RatPack_TCM/import', BO, { method: 'POST', body: { allowUnknown: true } });
  assert.equal(ok.status, 201);
  const d = (await ok.json()).deck;
  assert.equal(d.format, 'commander');
  assert.equal(d.commander, db.named("Atraxa, Praetors' Voice").id);
});

test('rating every deck is for the host', async () => {
  assert.equal((await call('/api/official/rate', BO, { method: 'POST' })).status, 403);
  const r = await call('/api/official/rate', ANN, { method: 'POST' });
  assert.equal(r.status, 202);
  let s;
  for (let i = 0; i < 50; i++) { s = (await get('/api/official/rate', ANN)).rating; if (s && !s.running) break; await new Promise((x) => setTimeout(x, 50)); }
  assert.equal(s.running, false);
  assert.equal((await get('/api/official', ANN)).host, true);
});
