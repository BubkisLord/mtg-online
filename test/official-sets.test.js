// Which set the official deck browser files a deck under. MTGJSON gives a deck the set code of the
// release it came out with, so Arena starter decks given away with The Lord of the Rings (cards from
// March of the Machine, The Brothers' War, ...) were listed as Lord of the Rings decks.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tempDir } from './helpers.js';

process.env.MTG_DATA = tempDir('official-sets');
const { summarizeDeck, homeSet, filterCatalog, DeckCatalog, MIXED } = await import('../server/mtgjson/catalog.js');
const { makeOfficialApi } = await import('../server/official-api.js');

// A deck file with `n` cards from each set: { MOM: 23, BRO: 14 }, plus basic lands (which don't count).
const card = (name, setCode, count = 1, extra = {}) => ({ name, setCode, count, types: ['Creature'], colorIdentity: ['B'], rarity: 'common', identifiers: {}, ...extra });
function deckFile(code, name, type, bySet) {
  const mainBoard = Object.entries(bySet).map(([set, n], i) => card(`${set} card ${i}`, set, n));
  mainBoard.push(card('Swamp', 'LTR', 24, { supertypes: ['Basic'], types: ['Land'] }));
  return { data: { code, name, type, releaseDate: '2023-06-20', mainBoard, sideBoard: [] } };
}
const TYPES = { ltr: 'draft_innovation', mom: 'expansion', bro: 'expansion', dmu: 'expansion', q07: 'box', s00: 'starter', '6ed': 'core' };
const NAMES = { ltr: 'The Lord of the Rings: Tales of Middle-earth', mom: 'March of the Machine', bro: "The Brothers' War", dmu: 'Dominaria United', q07: 'Challenger Decks 2022', s00: 'Starter 2000', '6ed': 'Classic Sixth Edition' };

const scrapyard = deckFile('LTR', 'Scrapyard Sacrifice', 'Arena Starter Deck', { MOM: 14, BRO: 8, DMU: 6, NEO: 8 });
const valor = deckFile('LTR', 'High-Flying Valor', 'Arena Starter Deck', { BRO: 23, DMU: 6, MOM: 7 });
const sylvan = deckFile('LTR', 'Sylvan Wisdom', 'Arena Starter Deck', { LTR: 20, DMU: 8, MOM: 8 });
const gondor = deckFile('LTR', 'Gondor', 'Starter Kit', { LTR: 32, LTC: 4 });
const challenger = deckFile('Q07', 'Gruul Stompy', 'Challenger Deck', { KHM: 11, MID: 9, VOW: 8, AFR: 8 });
const advanced = deckFile('S00', "Player B's advanced pack", 'Advanced Pack', { '6ED': 30 });
const entry = (f, summary = summarizeDeck(f)) => ({ code: f.data.code, name: f.data.name, type: f.data.type, fileName: f.data.name.replace(/\W/g, ''), releaseDate: f.data.releaseDate, summary });

test('a summary says which sets its cards come from, basic lands aside', () => {
  const s = summarizeDeck(scrapyard);
  assert.deepEqual(s.sets.map((x) => x.code), ['MOM', 'BRO', 'NEO', 'DMU']);
  assert.equal(s.sets[0].share, 0.39);
  assert.ok(!s.sets.some((x) => x.code === 'LTR'), 'the basic Swamps are from LTR but do not count');
});

test('a deck is filed under the set its cards come from, not the release it came with', () => {
  assert.equal(homeSet(entry(scrapyard), TYPES), null, 'no set has half its cards: mixed');
  assert.equal(homeSet(entry(valor), TYPES), 'BRO', '64% Brothers’ War');
  assert.equal(homeSet(entry(sylvan), TYPES), 'LTR', 'mostly Lord of the Rings cards: stays');
  assert.equal(homeSet(entry(gondor), TYPES), 'LTR');
  assert.equal(homeSet(entry(challenger), TYPES), 'Q07', 'a product of its own (Challenger Decks 2022) keeps its name');
  assert.equal(homeSet(entry(advanced), TYPES), 'S00', 'so does Starter 2000');
  // before a deck's file has been read, an Arena-only product released with a card set counts as mixed
  assert.equal(homeSet(entry(scrapyard, null), TYPES), null);
  assert.equal(homeSet(entry(gondor, null), TYPES), 'LTR', 'paper products keep their set until read');
  assert.equal(homeSet({ code: 'ANB', type: 'Arena Starter Deck' }, { anb: 'starter' }), 'ANB', 'the Arena Beginner Set is its own product');
  assert.equal(homeSet(entry(valor), {}), 'LTR', 'with no set kinds known (Scryfall unreachable), nothing moves');
});

test('the set filter uses home sets, and "mixed" finds decks from many sets', () => {
  const entries = [scrapyard, valor, sylvan, gondor].map((f) => entry(f));
  const names = (set) => filterCatalog(entries, { set, setTypes: TYPES, setNames: NAMES }).map((e) => e.name).sort();
  assert.deepEqual(names('LTR'), ['Gondor', 'Sylvan Wisdom']);
  assert.deepEqual(names('bro'), ['High-Flying Valor']);
  assert.deepEqual(names(MIXED), ['Scrapyard Sacrifice']);
  const q = (text) => filterCatalog(entries, { q: text, setTypes: TYPES, setNames: NAMES }).map((e) => e.name);
  assert.deepEqual(q("brothers war"), ['High-Flying Valor'], 'search finds the home set by name');
});

test('the browser’s rows, set menu and deck view carry the home set', async () => {
  const files = { ScrapyardSacrifice_LTR: scrapyard, HighFlyingValor_LTR: valor, Gondor_LTR: gondor };
  const list = Object.entries(files).map(([fileName, f]) => ({ code: 'LTR', fileName, name: f.data.name, releaseDate: f.data.releaseDate, type: f.data.type }));
  const reply = (status, body) => ({ ok: status < 400, status, json: async () => body });
  const fetchFn = async (url) => {
    const u = new URL(url);
    if (u.pathname.endsWith('/DeckList.json')) return reply(200, { meta: { version: 'v1' }, data: list });
    if (u.pathname.endsWith('/sets')) return reply(200, { data: Object.keys(TYPES).map((c) => ({ code: c, name: NAMES[c], set_type: TYPES[c] })) });
    const m = /\/decks\/([^/]+)\.json$/.exec(u.pathname);
    return m && files[m[1]] ? reply(200, files[m[1]]) : reply(404, {});
  };
  class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }
  const api = makeOfficialApi({ dataDir: tempDir('official-sets-api'), getDb: () => ({ get: () => null, named: () => null }), json: (res, status, body) => Object.assign(res, { status, body }),
    readBody: async (req) => req.body, HttpError, fetchFn, log: () => {} });
  const call = async (p, { method = 'GET', body } = {}) => {
    const res = {};
    await api({ method, body }, res, new URL(`http://x${p}`), { player: { id: 'bo' }, host: false });
    assert.equal(res.status, 200, `${p}: ${JSON.stringify(res.body)}`);
    return res.body;
  };

  let r = await call('/api/official');
  const byName = (rows) => Object.fromEntries(rows.map((d) => [d.name, d]));
  assert.equal(byName(r.decks)['Scrapyard Sacrifice'].home, null, 'Arena starter decks are not filed under LTR before they are read');
  assert.equal(byName(r.decks)['Scrapyard Sacrifice'].setName, NAMES.ltr, 'but still say what they came out with');
  assert.equal(byName(r.decks).Gondor.homeName, NAMES.ltr);
  assert.deepEqual(r.sets.map((s) => [s.code, s.count]), [['LTR', 1], [MIXED, 2]], 'mixed sets go last in the menu');

  const s = await call('/api/official/summaries', { method: 'POST', body: { files: ['HighFlyingValor_LTR', 'ScrapyardSacrifice_LTR'] } });
  assert.deepEqual(s.homes.HighFlyingValor_LTR, { home: 'BRO', homeName: NAMES.bro }, 'read: mostly Brothers’ War');
  assert.deepEqual(s.homes.ScrapyardSacrifice_LTR, { home: null, homeName: null });
  r = await call('/api/official?set=BRO');
  assert.deepEqual(r.decks.map((d) => d.name), ['High-Flying Valor']);
  assert.deepEqual((await call('/api/official?set=LTR')).decks.map((d) => d.name), ['Gondor']);
  assert.deepEqual((await call('/api/official?set=mixed')).decks.map((d) => d.name), ['Scrapyard Sacrifice']);

  const d = await call('/api/official/deck/ScrapyardSacrifice_LTR');
  assert.equal(d.home, null);
  assert.deepEqual(d.cardSets.slice(0, 3).map((x) => [x.name, x.share]), [[NAMES.mom, 0.39], [NAMES.bro, 0.22], ['NEO', 0.22]], 'names where known, codes otherwise');
});

test('set kinds are cached with the names; an older cache without them is fetched again', async () => {
  let calls = 0;
  const fetchFn = async () => { calls++; return { ok: true, status: 200, json: async () => ({ data: [{ code: 'ltr', name: NAMES.ltr, set_type: 'draft_innovation' }] }) }; };
  const dir = tempDir('official-sets-cache');
  const fs = await import('node:fs'), path = await import('node:path');
  fs.mkdirSync(path.join(dir, 'mtgjson'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'mtgjson', 'sets.json'), JSON.stringify({ fetchedAt: Date.now(), names: { ltr: 'old' } }));
  const c = new DeckCatalog({ dataDir: dir, fetchFn });
  assert.deepEqual(await c.setInfo(), { names: { ltr: NAMES.ltr }, types: { ltr: 'draft_innovation' } });
  assert.equal(calls, 1);
  assert.equal((await new DeckCatalog({ dataDir: dir, fetchFn }).setNames()).ltr, NAMES.ltr);
  assert.equal(calls, 1, 'read from disk the second time');
});
