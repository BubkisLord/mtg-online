// The official deck browser's data module (server/mtgjson/catalog.js): summaries, filters, caching,
// and fetching cards the index lacks.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fixtureDb, tempDir, oracleFixture } from './helpers.js';
import { fakeRemote, makeMtgjson, NEW_CARD } from './official-fixture.js';
import { buildIndex, paths } from '../server/scryfall/index.js';
import { CardDB } from '../server/scryfall/cards.js';

process.env.MTG_DATA = tempDir('official-catalog');
const { DeckCatalog, summarizeDeck, filterCatalog, missingCards, addToDb, formatOfType, saltWord } = await import('../server/mtgjson/catalog.js');

const db = fixtureDb();
const { decks, list } = makeMtgjson(db);
const catalogWith = (fake, dataDir = tempDir('cat')) => new DeckCatalog({ dataDir, fetchFn: fake.fetchFn, mtgjson: fake.mtgjson, scryfall: fake.scryfall });

test('a deck file sums up to its commander, colours, size, salt and popularity', () => {
  const s = summarizeDeck({ data: decks.RatPack_TCM });
  assert.equal(s.format, 'commander');
  assert.deepEqual(s.commanders.map((c) => c.name), ["Atraxa, Praetors' Voice"]);
  assert.equal(s.commanders[0].id, db.named("Atraxa, Praetors' Voice").id);
  assert.deepEqual(s.colours, ['W', 'U', 'B', 'G']);
  assert.equal(s.cards, 100);
  assert.equal(s.popularity, 120, 'the commander’s EDHREC rank');
  assert.equal(s.salt, Math.round(((1.9 + 1.2 + 0.2 + 0.1) / 4) * 100) / 100, 'mean of the saltiest (up to ten) non-land cards');
  assert.deepEqual(s.saltiest, ["Atraxa, Praetors' Voice", 'Counterspell']);
  assert.equal(s.keyCard, db.named("Atraxa, Praetors' Voice").id, 'the commander is the key card');
  const t = summarizeDeck({ data: decks.DragonFire_TTH });
  assert.equal(t.format, 'constructed'); assert.equal(t.cards, 60); assert.equal(t.sideboard, 2);
  assert.equal(t.popularity, null);
  assert.equal(t.keyCard, NEW_CARD.oracle_id, 'the rarest non-land card');
  assert.throws(() => summarizeDeck({ data: { name: 'x' } }), /not an MTGJSON deck/);
});

test('deck kinds map to the two shapes the table plays, and salt has words', () => {
  assert.equal(formatOfType('Commander Deck'), 'commander');
  assert.equal(formatOfType('Historic Brawl Precon Deck'), 'constructed');
  assert.equal(formatOfType('Challenger Deck'), 'constructed');
  assert.deepEqual([0.3, 0.75, 1.2, null].map(saltWord), ['Mild', 'Spicy', 'Salty', null]);
});

test('the catalogue filters by name, commander, set, format, colours and kind, and sorts', () => {
  const entries = list.map((e) => ({ ...e, summary: summarizeDeck({ data: decks[e.fileName] }) }));
  const names = (o) => filterCatalog(entries, o).map((e) => e.name);
  assert.deepEqual(names({}), ['Dragon Fire', 'Rat Pack'], 'newest first; the Secret Lair drop is hidden');
  assert.deepEqual(names({ all: true }), ['Shiny Bolts', 'Dragon Fire', 'Rat Pack']);
  assert.deepEqual(names({ q: 'atraxa' }), ['Rat Pack'], 'search finds commanders');
  assert.deepEqual(names({ q: 'test themes', setNames: { tth: 'Test Themes' } }), ['Dragon Fire'], 'and set names');
  assert.deepEqual(names({ set: 'tcm' }), ['Rat Pack']);
  assert.deepEqual(names({ format: 'constructed' }), ['Dragon Fire']);
  assert.deepEqual(names({ colours: 'UG' }), ['Rat Pack'], 'has every colour asked for');
  assert.deepEqual(names({ colours: 'R' }), ['Dragon Fire']);
  assert.deepEqual(names({ colours: 'C' }), []);
  assert.deepEqual(names({ sort: 'salt' }), ['Dragon Fire', 'Rat Pack']);
  assert.deepEqual(names({ sort: 'popular' }), ['Rat Pack', 'Dragon Fire'], 'decks with no rank go last');
  assert.deepEqual(names({ sort: 'name' }), ['Dragon Fire', 'Rat Pack']);
  // a deck not read yet has no colours: a colour filter leaves it out, other filters don't
  const unread = list.map((e) => ({ ...e }));
  assert.deepEqual(filterCatalog(unread, { colours: 'R' }), []);
  assert.equal(filterCatalog(unread, { format: 'commander' })[0].name, 'Rat Pack', 'format falls back to the deck kind');
});

test('popular ranks decks without a commander by how widely played their cards are', () => {
  const deck = (name, ranks) => ({ name, type: 'Theme Deck', code: 'TTH', releaseDate: '2020-01-01', mainBoard: ranks.map((r, i) => ({ name: `${name} ${i}`, count: 4, types: ['Creature'], edhrecRank: r })) });
  const row = (d, releaseDate) => ({ fileName: d.name, name: d.name, code: 'TTH', type: 'Theme Deck', releaseDate, summary: summarizeDeck({ data: d }) });
  const played = deck('Staples', Array.from({ length: 12 }, (_, i) => 100 + i));
  const obscure = deck('Obscure', Array.from({ length: 12 }, (_, i) => 20000 + i));
  const box = deck('Six Cards', [1, 2, 3, 4, 5, 6]);
  assert.equal(summarizeDeck({ data: played }).cardRank, 106);
  assert.equal(summarizeDeck({ data: box }).cardRank, null, 'too few cards to say');
  const rows = [row(box, '2026-01-01'), row(obscure, '2025-01-01'), row(played, '1999-01-01'), { ...row(played, '2027-01-01'), name: 'Unread', summary: null }];
  assert.deepEqual(filterCatalog(rows, { sort: 'popular' }).map((e) => e.name), ['Staples', 'Obscure', 'Unread', 'Six Cards']);
});

test('cards the index lacks are found by oracle id or name, and can be added to it', () => {
  const local = fixtureDb();
  assert.deepEqual(missingCards({ data: decks.DragonFire_TTH }, local).map((m) => m.name), ['Brand New Dragon']);
  assert.deepEqual(missingCards({ data: decks.RatPack_TCM }, local), []);
  assert.equal(addToDb(local, [{ id: NEW_CARD.oracle_id, name: NEW_CARD.name, type: 'Creature — Dragon' }]), 1);
  assert.equal(local.named('brand new dragon').id, NEW_CARD.oracle_id);
  assert.equal(addToDb(local, [{ id: NEW_CARD.oracle_id, name: NEW_CARD.name }]), 0, 'no duplicates');
});

test('the deck list and deck files are cached on disk; a new MTGJSON build clears old deck files', async () => {
  const fake = fakeRemote(db);
  const dir = tempDir('cat-cache');
  const c = catalogWith(fake, dir);
  assert.equal((await c.deckList()).decks.length, 3);
  await c.deckList();
  assert.equal(fake.hits['/api/v5/DeckList.json'], 1, 'one fetch a day');
  await c.deckFile('RatPack_TCM'); await c.deckFile('RatPack_TCM');
  assert.equal(fake.hits['/api/v5/decks/RatPack_TCM.json'], 1);
  const c2 = catalogWith(fake, dir); // a restart reads the cache
  await c2.deckList(); await c2.deckFile('RatPack_TCM');
  assert.equal(fake.hits['/api/v5/DeckList.json'], 1);
  assert.equal(fake.hits['/api/v5/decks/RatPack_TCM.json'], 1);
  fake.version = 'v2';
  await c2.deckList({ force: true });
  assert.equal(c2.list.version, 'v2');
  await c2.deckFile('RatPack_TCM');
  assert.equal(fake.hits['/api/v5/decks/RatPack_TCM.json'], 2, 'refetched after a new build');
  await assert.rejects(c2.deckFile('../etc/passwd'), /Bad deck file name/);
});

test('when MTGJSON is down, the last deck list is used; with none, the error comes through', async () => {
  const fake = fakeRemote(db);
  const dir = tempDir('cat-down');
  const c = catalogWith(fake, dir);
  await c.deckList();
  fake.down = true;
  assert.equal((await c.deckList({ force: true })).decks.length, 3);
  await assert.rejects(catalogWith(fake).deckList(), /network down/);
  assert.deepEqual(await catalogWith(fake).setNames(), {}, 'set names are optional');
});

test('summaries are kept once read, for a few decks or every deck', async () => {
  const fake = fakeRemote(db);
  const dir = tempDir('cat-sum');
  const c = catalogWith(fake, dir);
  await c.deckList();
  const got = await c.summariesFor(['RatPack_TCM', 'Nope_XXX']);
  assert.equal(got.RatPack_TCM.format, 'commander');
  assert.equal(got.Nope_XXX, null);
  c.flush();
  assert.ok(JSON.parse(fs.readFileSync(path.join(dir, 'mtgjson', 'deck-summaries.json'), 'utf8')).decks.RatPack_TCM);
  c.rateAll();
  while (c.rating) await new Promise((r) => setTimeout(r, 20));
  assert.deepEqual(c.ratingStatus(), { done: 1, total: 1, failed: 0, running: false }, 'only the deck not yet read, and not the Secret Lair drop');
  assert.ok(c.summaries.decks.DragonFire_TTH);
  assert.equal(c.summaries.decks.ShinyBolts_SLD, undefined);
});

test('reading every deck does nothing when all are read, and stops when MTGJSON is out of reach', async () => {
  const fake = fakeRemote(db);
  const c = catalogWith(fake);
  await c.deckList();
  const settle = async () => { while (c.rating) await new Promise((r) => setTimeout(r, 5)); };
  c.rateAll(); await settle();
  const reads = () => Object.entries(fake.hits).filter(([p]) => p.includes('/decks/')).reduce((n, [, x]) => n + x, 0);
  assert.equal(reads(), 2);
  assert.deepEqual(c.coverage(), { rated: 2, of: 2 });
  assert.deepEqual(c.coverage({ all: true }), { rated: 2, of: 3 });
  c.rateAll(); await settle();
  assert.equal(reads(), 2, 'nothing left to read');
  c.rateAll({ all: true }); await settle();
  assert.equal(reads(), 3, 'every kind: the Secret Lair drop too');

  const down = fakeRemote(db);
  const d = catalogWith(down);
  await d.deckList();
  d.list.decks = Array.from({ length: 100 }, (_, i) => ({ code: 'TTH', fileName: `Deck${i}_TTH`, name: `Deck ${i}`, releaseDate: '2026-01-01', type: 'Theme Deck' }));
  down.down = true;
  d.rateAll();
  while (d.rating) await new Promise((r) => setTimeout(r, 5));
  assert.ok(d.ratingStatus().failed < 20, `gave up after ${d.ratingStatus().failed}`);
  d.rateAll();
  assert.equal(d.rating, null, 'and waits before trying again');
});

test('importing fetches the missing cards from Scryfall and saves them to the index', async () => {
  const fake = fakeRemote(db);
  const dir = tempDir('cat-cards');
  fs.mkdirSync(paths(dir).dir, { recursive: true });
  fs.writeFileSync(paths(dir).index, JSON.stringify(buildIndex(oracleFixture())));
  const local = CardDB.load(dir);
  const c = catalogWith(fake, dir);
  const r = await c.importMissing({ data: decks.DragonFire_TTH }, local);
  assert.deepEqual(r, { added: ['Brand New Dragon'], notFound: [] });
  assert.equal(local.get(NEW_CARD.oracle_id).name, 'Brand New Dragon');
  assert.equal(CardDB.load(dir).get(NEW_CARD.oracle_id).mv, 5, 'kept in index.json');
  assert.deepEqual(await c.importMissing({ data: decks.DragonFire_TTH }, local), { added: [], notFound: [] }, 'nothing left to fetch');
  const odd = { data: { ...decks.DragonFire_TTH, mainBoard: [...decks.DragonFire_TTH.mainBoard, { name: 'Imaginary Card', count: 1 }] } };
  assert.deepEqual((await c.importMissing(odd, local)).notFound, ['Imaginary Card']);
  assert.equal(DeckCatalog.libraryId(list[1]), 'precon-tth-dragon-fire', 'the same id `npm run precons` gives it');
});
