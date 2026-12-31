// The lobby's HTTP endpoints: the enriched deck library, live legality for an unsaved deck,
// copying a deck you don't own, and the batch card lookup the deckbuilder uses.
import './seed.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { buildIndex, paths } from '../server/scryfall/index.js';
import { scriptStatus } from '../server/cards/status.js';
import { oracleFixture, tempDir, fixtureDb, signUp, freePort } from './helpers.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = await freePort();
const BASE = `http://127.0.0.1:${PORT}`;
const db = fixtureDb();
const ref = (name) => db.named(name).id;
let proc, ANN, BO;

before(async () => {
  const dataDir = tempDir('lobby');
  fs.mkdirSync(paths(dataDir).dir, { recursive: true });
  fs.writeFileSync(paths(dataDir).index, JSON.stringify(buildIndex(oracleFixture())));
  // a library deck nobody here owns (like the baselines and precons)
  fs.mkdirSync(path.join(dataDir, 'decks'), { recursive: true });
  fs.writeFileSync(path.join(dataDir, 'decks', 'baseline-burn.json'), JSON.stringify({
    schema: 1, name: 'Baseline Burn', owner: 'library', format: 'constructed', version: 3, commander: null,
    main: [{ card: ref('Lightning Bolt'), qty: 4, name: 'Lightning Bolt' }, { card: ref('Mountain'), qty: 56, name: 'Mountain' }],
    sideboard: [], tags: ['baseline', 'red'], source: 'built',
  }));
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

test('the deck list carries colour identity, a key card, legality per mode and the scripted share', async () => {
  const list = await (await call('/api/decks', BO)).json();
  const d = list.find((x) => x.id === 'baseline-burn');
  assert.deepEqual(d.identity, ['R']);
  assert.equal(d.keyCard, ref('Lightning Bolt'));
  assert.deepEqual(d.legal, { '1v1': true, ffa: true, commander: false });
  assert.match(d.why.commander, /exactly 100/);
  assert.deepEqual(d.scripted, { full: 60, total: 60 }, 'Lightning Bolt and Mountains are fully automated (this read 0 before)');
  assert.equal(d.lands, 56);
  assert.equal(d.mine, false);
});

test('an unsaved deck can be checked live, for its own format or a named mode', async () => {
  const deck = { format: 'constructed', main: [{ card: ref('Lightning Bolt'), qty: 5 }, { card: ref('Mountain'), qty: 20 }] };
  const r = await (await call('/api/decks/check', BO, { method: 'POST', body: deck })).json();
  assert.equal(r.ok, false);
  assert.ok(r.errors.some((e) => /at least 60/.test(e)));
  assert.ok(r.errors.some((e) => /Lightning Bolt: 5 copies/.test(e)));
  const cmd = await (await call('/api/decks/check', BO, { method: 'POST', body: { format: 'commander', main: [] } })).json();
  assert.equal(cmd.ok, false);
  assert.match(cmd.errors[0], /commander/i);
  const withCmd = await (await call('/api/decks/check?mode=commander', BO, { method: 'POST', body: { format: 'commander', commander: ref("Atraxa, Praetors' Voice"), main: [{ card: ref('Island'), qty: 99 }] } })).json();
  assert.equal(withCmd.ok, true, withCmd.errors.join('; '));
});

test('a deck you do not own can be copied into your decks, and then saved by you', async () => {
  assert.equal((await call('/api/decks/baseline-burn', BO, { method: 'PUT', body: { name: 'Mine now', main: [] } })).status, 400);
  const r = await call('/api/decks/baseline-burn/clone', BO, { method: 'POST' });
  assert.equal(r.status, 201);
  const copy = await r.json();
  assert.equal(copy.owner, 'bo'); assert.equal(copy.version, 1); assert.equal(copy.name, 'Baseline Burn (copy)');
  assert.deepEqual(copy.tags, ['red']); assert.equal(copy.meta.copiedFrom, 'baseline-burn');
  assert.equal(copy.main.length, 2); assert.equal(copy.mine, true);
  const saved = await call(`/api/decks/${copy.id}`, BO, { method: 'PUT', body: { ...copy, name: 'Bo Burn' } });
  assert.equal(saved.status, 200);
  assert.equal((await saved.json()).version, 2);
  assert.equal((await call('/api/decks/baseline-burn/clone', BO, { method: 'POST', body: { name: 'Named copy' } }).then((x) => x.json())).name, 'Named copy');
  // a library deck isn't a player's to delete; the host may delete anyone's
  assert.equal((await call('/api/decks/baseline-burn', BO, { method: 'DELETE' })).status, 403);
  assert.equal((await call(`/api/decks/${copy.id}`, ANN, { method: 'DELETE' })).status, 200);
});

test('a deck is renamed by its owner alone, and keeps its list, looks and version', async () => {
  const mine = await (await call('/api/decks/baseline-burn/clone', BO, { method: 'POST' })).json();
  await call(`/api/decks/${mine.id}/cosmetics`, BO, { method: 'PUT', body: { sleeve: 'azure' } });
  const name = (who, id, to) => call(`/api/decks/${id}/name`, who, { method: 'PUT', body: { name: to } });
  const r = await name(BO, mine.id, '  Bo’s Bolts ');
  assert.equal(r.status, 200);
  const now = await (await call(`/api/decks/${mine.id}`, BO)).json();
  assert.equal(now.name, 'Bo’s Bolts');
  assert.equal(now.version, mine.version, 'no new version: friends’ approval of a custom deck stands');
  assert.deepEqual(now.main, mine.main); assert.equal(now.cosmetics.sleeve, 'azure'); assert.equal(now.owner, 'bo');
  assert.equal((await name(BO, mine.id, '  ')).status, 400);
  assert.equal((await name(ANN, mine.id, 'Ann was here')).status, 400);
  assert.equal((await name(BO, 'baseline-burn', 'Mine now')).status, 400, 'a library deck keeps its name');
  assert.equal((await (await call(`/api/decks/${mine.id}`, BO)).json()).name, 'Bo’s Bolts');
  assert.equal((await call(`/api/decks/${mine.id}`, BO, { method: 'DELETE' })).status, 200);
  assert.equal((await call(`/api/decks/${mine.id}`, BO)).status, 404);
});

test('cards can be fetched in one batch by id', async () => {
  const ids = [ref('Lightning Bolt'), ref('Mountain'), 'not-a-card'];
  const { cards } = await (await call(`/api/cards?ids=${ids.join(',')}`, BO)).json();
  assert.deepEqual(cards.map((c) => c.name).sort(), ['Lightning Bolt', 'Mountain']);
});

test('a named player with no games has an empty record; an unknown id is 404', async () => {
  const r = await (await call('/api/profile/bo', BO)).json();
  assert.equal(r.games, 0); assert.equal(r.name, 'Bo'); assert.deepEqual(r.recent, []);
  assert.equal((await call('/api/profile/nobody', BO)).status, 404);
});

test('any player who sees a deck can ask for its cards to be automated; one that runs by itself has nothing to ask for', async () => {
  const byHand = db.cards ? [...(db.cards.values?.() || db.cards)].find((c) => scriptStatus(c) !== 'full' && !c.custom) : null;
  assert.ok(byHand, 'the fixture has a card played by hand');
  const made = await (await call('/api/decks', ANN, { method: 'POST', body: { name: 'By hand', format: 'constructed', main: [{ card: byHand.id, qty: 1 }, { card: ref('Mountain'), qty: 59 }] } })).json();
  const row = async () => (await (await call('/api/decks', ANN)).json()).find((d) => d.id === made.id);
  assert.deepEqual([(await row()).byHand, (await row()).requested], [1, false]);
  const r = await call(`/api/decks/${made.id}/automate`, ANN, { method: 'POST' });
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { cards: [byHand.name], added: 1 });
  assert.equal((await row()).requested, true);
  assert.deepEqual((await (await call(`/api/decks/${made.id}`, ANN)).json()).requested, [byHand.id]);
  assert.equal((await call(`/api/decks/${made.id}/automate`, BO, { method: 'POST' })).status, 404, 'not a friend: they can’t see it');
  assert.equal((await call('/api/decks/baseline-burn/automate', BO, { method: 'POST' })).status, 400);
});
