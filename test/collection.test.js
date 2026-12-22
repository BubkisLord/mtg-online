// The cards a player owns: reading CSVs and lists, saving them, and what the library, search and deckbuilder make of them.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { buildIndex, paths } from '../server/scryfall/index.js';
import { parseCollection, resolveCollection } from '../server/decks/collection-text.js';
import { readCollection } from '../server/collection-store.js';
import { ownedOf } from '../public/owned.js';
import { oracleFixture, tempDir, fixtureDb, signUp, freePort } from './helpers.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const db = fixtureDb();
const ref = (name) => db.named(name).id;
const read = (text) => {
  const p = parseCollection(text), r = resolveCollection(p, db);
  return { ...p, unknown: r.unknown, cards: Object.fromEntries(Object.entries(r.cards).map(([id, n]) => [db.get(id).name, n])) };
};

test('a plain list: counts add up, set codes and headers are ignored, more than 250 of a card is fine', () => {
  const r = read('4 Lightning Bolt (M10) 146\n2x Lightning Bolt\n\nGrizzly Bears\n600 Mountain\n');
  assert.deepEqual(r.cards, { 'Lightning Bolt': 6, 'Grizzly Bears': 1, Mountain: 600 });
  assert.equal(r.csv, false);
});

test('CSVs with the column names the collection apps use', () => {
  const want = { 'Lightning Bolt': 3, 'Grizzly Bears': 1 };
  for (const [app, text] of Object.entries({
    quoted: '"Count","Tradelist Count","Name","Edition"\n"3","0","Lightning Bolt","m10"\n"1","1","Grizzly Bears","10e"\n',
    nameFirst: 'Name,Set code,Set name,Foil,Quantity,Scryfall ID\r\nLightning Bolt,M10,"Magic, 2010",normal,2,x\r\nLightning Bolt,M11,Magic 2011,foil,1,x\r\nGrizzly Bears,10E,Tenth,normal,1,x\r\n',
    excelHint: '"sep=,"\nFolder Name,Quantity,Trade Quantity,Card Name\nRed,3,0,Lightning Bolt\nGreen,1,0,Grizzly Bears\n',
    semicolons: 'Qty;Name\n3;Lightning Bolt\n1;Grizzly Bears\n',
    tabs: 'QuantityX\tName\n3x\tLightning Bolt\n1x\tGrizzly Bears\n',
    foilsApart: 'Card,Reg Qty,Foil Qty\nLightning Bolt,2,1\nGrizzly Bears,0,1\n',
    versions: 'Quantity,Name,Simple Name\n3,Lightning Bolt (Borderless) (0410),Lightning Bolt\n1,Grizzly Bears (Foil Etched),\n',
    oneEach: 'Name,Set\nLightning Bolt,M10\nLightning Bolt,M10\nLightning Bolt,M11\nGrizzly Bears,10E\n',
    bom: '\uFEFFName,Quantity\nLightning Bolt,3\nGrizzly Bears,1\n',
  })) {
    const r = read(text);
    assert.deepEqual(r.cards, want, app);
    assert.deepEqual([r.csv, r.unknown, r.errors], [true, [], []], app);
  }
});

test('an oracle id wins over the name; zero counts are skipped; unknown names and broken rows are reported', () => {
  const r = read(`Name,Quantity,Scryfall Oracle ID\nBlitzschlag,2,${ref('Lightning Bolt')}\nGrizzly Bears,0,\nNo Such Card,1,\n,4,\nHill Giant,lots,\n`);
  assert.deepEqual(r.cards, { 'Lightning Bolt': 2 });
  assert.deepEqual(r.unknown, ['No Such Card']);
  assert.deepEqual(r.errors.map((e) => e.line), [5, 6]);
});

test('ownedOf: basics are always owned, the deck is filled before the sideboard, missing cards merge', () => {
  const deck = { commander: null, main: [{ card: 'bolt', qty: 4 }, { card: 'mtn', qty: 20 }], sideboard: [{ card: 'bolt', qty: 1 }, { card: 'bear', qty: 2 }] };
  const names = { bolt: 'Lightning Bolt', mtn: 'Mountain', bear: 'Grizzly Bears' };
  const o = ownedOf(deck, { bolt: 3, bear: 1 }, (x) => ({ name: names[x] }));
  assert.deepEqual([o.have, o.total, o.sideHave, o.sideTotal], [23, 24, 1, 3]);
  assert.deepEqual(o.missing.map((m) => [m.name, m.qty]), [['Grizzly Bears', 1], ['Lightning Bolt', 2]]);
  assert.equal(ownedOf({ commander: 'bear', main: [{ card: 'bear', qty: 1 }], sideboard: [] }, { bear: 1 }, (x) => ({ name: names[x] })).have, 1, 'one copy is not counted twice');
});

// ---------------------------------------------------------------- over HTTP
const PORT = await freePort(), BASE = `http://127.0.0.1:${PORT}`;
let proc, dataDir, ANN, BO;
before(async () => {
  dataDir = tempDir('collection');
  fs.mkdirSync(paths(dataDir).dir, { recursive: true });
  fs.writeFileSync(paths(dataDir).index, JSON.stringify(buildIndex(oracleFixture())));
  fs.mkdirSync(path.join(dataDir, 'decks'), { recursive: true });
  fs.writeFileSync(path.join(dataDir, 'decks', 'baseline-burn.json'), JSON.stringify({ schema: 1, name: 'Baseline Burn', owner: 'library', format: 'constructed', version: 1, commander: null,
    main: [{ card: ref('Lightning Bolt'), qty: 4 }, { card: ref('Mountain'), qty: 56 }], sideboard: [], tags: ['baseline'], source: 'built' }));
  const cfg = path.join(dataDir, 'config.json');
  fs.writeFileSync(cfg, JSON.stringify({ scryfall: { autoRefresh: false } }));
  proc = spawn(process.execPath, [path.join(ROOT, 'server/index.js')], { env: { ...process.env, MTG_CONFIG: cfg, MTG_DATA: dataDir, LIBRARY_SYNC: '0', PORT: String(PORT), HOST: '127.0.0.1' }, stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((resolve, reject) => { proc.stdout.on('data', (d) => { if (String(d).includes('listening')) resolve(); }); proc.on('exit', (c) => reject(new Error(`server exited ${c}`))); });
  ANN = await login('ann'); BO = await login('bo');
});
after(() => proc?.kill());
const login = (player) => signUp(BASE, player);
const call = async (p, cookie, { method = 'GET', body } = {}) => {
  const r = await fetch(`${BASE}${p}`, { method, headers: { cookie, 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, data: await r.json() };
};
const COL = '/api/me/collection';
const mine = async (who) => Object.fromEntries((await call(COL, who)).data.cards.map((c) => [c.name, c.qty]));

test('importing adds or replaces, asks before leaving names out, and each player has their own', async () => {
  const first = await call(COL, ANN, { method: 'POST', body: { text: '2 Lightning Bolt\n1 No Such Card' } });
  assert.equal(first.status, 422);
  assert.deepEqual([first.data.unknown, first.data.found], [['No Such Card'], 2]);
  assert.deepEqual(await mine(ANN), {}, 'nothing is saved until they say so');
  const saved = await call(COL, ANN, { method: 'POST', body: { text: '2 Lightning Bolt\n1 No Such Card', allowUnknown: true } });
  assert.deepEqual([saved.status, saved.data.added, saved.data.total, saved.data.unique], [200, 2, 2, 1]);
  await call(COL, ANN, { method: 'POST', body: { text: 'Name,Count\nLightning Bolt,1\nGrizzly Bears,3', mode: 'add' } });
  assert.deepEqual(await mine(ANN), { 'Grizzly Bears': 3, 'Lightning Bolt': 3 });
  assert.deepEqual(await mine(BO), {});
  assert.equal((await call(COL, ANN, { method: 'POST', body: { text: 'nothing here', mode: 'replace', allowUnknown: true } })).status, 400);
  assert.deepEqual(await mine(ANN), { 'Grizzly Bears': 3, 'Lightning Bolt': 3 }, 'a list with no cards in it wipes nothing');
  await call(COL, ANN, { method: 'POST', body: { text: '3 Lightning Bolt', mode: 'replace' } });
  assert.deepEqual(await mine(ANN), { 'Lightning Bolt': 3 });
});

test('one card can be set by hand; bad counts and cards are refused', async () => {
  const put = (body) => call(COL, ANN, { method: 'PUT', body });
  assert.equal((await put({ card: ref('Hill Giant'), qty: 2 })).data.total, 5);
  assert.equal((await put({ card: ref('Hill Giant'), qty: 0 })).data.unique, 1);
  for (const bad of [{ card: 'nope', qty: 1 }, { card: ref('Hill Giant'), qty: -1 }, { card: ref('Hill Giant'), qty: 1.5 }, null]) assert.equal((await put(bad)).status, 400);
});

test('search can keep to owned cards (basic lands count), and the library says how much of each deck they own', async () => {
  const names = async (q, who) => (await call(`/api/cards?owned=1&q=${encodeURIComponent(q)}`, who)).data.cards.map((c) => c.name);
  assert.deepEqual(await names('t:instant', ANN), ['Lightning Bolt']);
  assert.deepEqual(await names('t:instant', BO), []);
  assert.ok((await names('', ANN)).includes('Lightning Bolt'), 'an empty search lists them all');
  assert.ok((await names('t:basic', BO)).includes('Mountain'));
  assert.ok((await call('/api/cards?q=t:instant', ANN)).data.cards.length > 1, 'an ordinary search is not limited');
  const deck = async (who) => (await call('/api/decks', who)).data.find((d) => d.id === 'baseline-burn').owned;
  assert.deepEqual(await deck(ANN), { have: 59, total: 60 });
  assert.equal(await deck(BO), undefined, 'nothing shows for a player with no collection');
});

test('a big CSV goes through, and clearing empties it', async () => {
  const text = `Name,Quantity,Notes\n${Array.from({ length: 12000 }, () => 'Lightning Bolt,1,"a note, long enough to pass the usual limit"').join('\n')}`;
  assert.ok(text.length > 256 * 1024);
  const big = await call(COL, BO, { method: 'POST', body: { text } });
  assert.deepEqual([big.status, big.data.added, big.data.total], [200, 9999, 9999], 'counts stop at 9,999');
  assert.equal((await call(COL, BO, { method: 'DELETE' })).data.total, 0);
  assert.deepEqual(await mine(BO), {});
});

test('a damaged file is kept beside a fresh start', () => {
  const was = process.env.MTG_DATA;
  process.env.MTG_DATA = tempDir('collection-bad');
  try {
    const f = path.join(process.env.MTG_DATA, 'collections', 'ann.json');
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, '{"cards":');
    assert.deepEqual(readCollection('ann').cards, {});
    assert.ok(fs.existsSync(`${f}.bad`));
  } finally { if (was === undefined) delete process.env.MTG_DATA; else process.env.MTG_DATA = was; }
});
