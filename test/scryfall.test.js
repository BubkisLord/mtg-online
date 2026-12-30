// Scryfall import: the compact index, lookups, search and the download flow (with a fake fetch).
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { INDEX_SCHEMA, compactCard, buildIndex, importScryfall, needsImport, symbolFile, paths } from '../server/scryfall/index.js';
import { CardDB, parseQuery, normName } from '../server/scryfall/cards.js';
import { cachedArt } from '../server/scryfall/art.js';
import { oracleFixture, fixtureDb, tempDir } from './helpers.js';

test('a card is reduced to the compact shape the frame and rules need', () => {
  const bolt = compactCard(oracleFixture().find((c) => c.name === 'Lightning Bolt'));
  assert.equal(bolt.cost, '{R}'); assert.equal(bolt.mv, 1); assert.deepEqual(bolt.colors, ['R']);
  assert.equal(bolt.type, 'Instant'); assert.match(bolt.text, /3 damage/); assert.equal(bolt.flavor, 'The sparkmage shrieked.');
  assert.ok(bolt.art.startsWith('https://cards.scryfall.io/'));
  assert.ok(bolt.legal.includes('modern')); assert.ok(!bolt.legal.includes('standard'));
  assert.equal(bolt.pt, undefined);
  const elf = compactCard(oracleFixture().find((c) => c.name === 'Llanowar Elves'));
  assert.deepEqual(elf.pt, ['1', '1']); assert.deepEqual(elf.produces, ['G']);
});

test('double-faced cards keep both faces with their own art; split cards keep both halves', () => {
  const db = fixtureDb();
  const delver = db.named('Delver of Secrets');
  assert.equal(delver.faces.length, 2);
  assert.equal(delver.cost, '{U}', 'front face cost used when the card has none');
  assert.ok(delver.faces[1].art.includes('insectile'));
  assert.deepEqual(delver.faces[1].pt, ['3', '2']);
  assert.equal(db.named('Insectile Aberration'), delver);
  const fi = db.named('Fire // Ice');
  assert.equal(db.named('Fire'), fi); assert.equal(db.named('ice'), fi);
});

test('the index skips art cards, marks tokens, and a real card wins a name clash with a token', () => {
  const idx = buildIndex(oracleFixture());
  assert.ok(!idx.cards.some((c) => c.layout === 'art_series'));
  assert.equal(idx.cards.find((c) => c.name === 'Soldier').token, true);
  assert.equal(idx.schema, INDEX_SCHEMA);
});

test('name lookups ignore case, accents and curly quotes', () => {
  const db = fixtureDb();
  assert.equal(db.named('LIGHTNING BOLT').name, 'Lightning Bolt');
  assert.equal(db.named("Lim-Dul's Vault").name, "Lim-Dûl's Vault");
  assert.equal(db.named('atraxa, praetors’ voice').name, "Atraxa, Praetors' Voice");
  assert.equal(db.named('Nonexistent'), null);
  assert.equal(db.named('Lightning Bolt').cost, '{R}', 'a full card name wins over another card\'s face with that name');
  assert.equal(db.named('Practice Swing').name, 'Practice Swing // Lightning Bolt');
  assert.equal(normName('  Fire   //  Ice '), 'fire // ice');
});

test('search understands c:, t:, mv, o:, quotes, negation and free text', () => {
  const db = fixtureDb();
  const names = (q) => db.search(q).map((c) => c.name).sort();
  // c: means at least these colours (multicoloured Atraxa counts); c= means exactly (it doesn't)
  const atLeast = names('t:creature c:g'), exactly = names('t:creature c=g');
  assert.ok(atLeast.includes("Atraxa, Praetors' Voice") && atLeast.includes('Llanowar Elves'), 'c: means at least these colours');
  assert.ok(exactly.includes('Llanowar Elves') && !exactly.includes("Atraxa, Praetors' Voice"));
  const multi = atLeast.filter((n) => !exactly.includes(n));
  assert.ok(multi.includes("Atraxa, Praetors' Voice") && multi.every((n) => db.named(n).colors.length > 1), 'only multicoloured cards differ');
  assert.ok(!exactly.includes('Coral Eel') && !exactly.includes('Lightning Bolt'), 'only green creatures');
  // The fixture grows with every scripted card: check what must and must not match, not whole lists.
  const has = (q, yes, no = []) => {
    const got = names(q);
    for (const n of yes) assert.ok(got.includes(n), `${q} finds ${n}`);
    for (const n of no) assert.ok(!got.includes(n), `${q} skips ${n}`);
  };
  has('mv<=1 t:instant', ['Lightning Bolt', 'Opt'], ['Counterspell', 'Negate']);
  has('o:"counter target spell"', ['Absorb', 'Counterspell', 'Dissolve'], ['Negate', 'Essence Scatter']);
  assert.ok(names('c:u').includes('Fire // Ice'));
  assert.ok(!names('c:u -t:creature').includes('Delver of Secrets // Insectile Aberration'));
  assert.deepEqual(names('bolt'), ['Lightning Bolt', 'Practice Swing // Lightning Bolt']);
  has('c=r t:instant -t:creature', ['Lightning Bolt', 'Shock'], ['Counterspell', 'Fire // Ice']);
  has('id<=ub t:instant', ['Counterspell', 'Dissolve', 'Essence Scatter', "Lim-Dûl's Vault", 'Negate'], ['Lightning Bolt', 'Absorb']);
  has('k:flying t:legendary', ["Atraxa, Praetors' Voice"], ['Serra Angel', 'Llanowar Elves']);
  assert.deepEqual(names('soldier'), [], 'tokens are hidden unless asked for');
  assert.deepEqual(names('is:token'), ['Soldier']);
  assert.deepEqual(parseQuery('-t:"basic land"'), [{ neg: true, key: 't', op: ':', value: 'basic land' }]);
});

test('symbol file names are safe', () => {
  assert.equal(symbolFile('{W/U}'), 'WU.svg');
  assert.equal(symbolFile('{T}'), 'T.svg');
  assert.equal(symbolFile('{2/W}'), '2W.svg');
  assert.equal(symbolFile('{W/P}'), 'WP.svg');
});

// A fake Scryfall: bulk-data metadata, the bulk file, the symbology list and the SVGs.
function fakeFetch(calls, { jsonl = false } = {}) {
  const body = (s) => new Response(s);
  return async (url) => {
    calls.push(url);
    if (url.endsWith('/bulk-data/oracle-cards')) return Response.json(jsonl
      ? { updated_at: '2026-12-02T10:00:00Z', compressed_size: 1234, jsonl_download_uri: 'https://data.scryfall.io/oracle-cards/x.jsonl.gz' }
      : { updated_at: '2026-12-01T10:00:00Z', size: 1234, download_uri: 'https://data.scryfall.io/oracle-cards/x.json' });
    if (url.endsWith('.jsonl.gz')) return body(zlib.gzipSync(oracleFixture().map((c) => JSON.stringify(c)).join('\n') + '\n'));
    if (url.startsWith('https://data.scryfall.io/')) return body(JSON.stringify(oracleFixture()));
    if (url.endsWith('/symbology')) return Response.json({ data: [{ symbol: '{R}', svg_uri: 'https://svgs.scryfall.io/card-symbols/R.svg', english: 'one red mana', colors: ['R'], mana_value: 1 }, { symbol: '{T}', svg_uri: 'https://svgs.scryfall.io/card-symbols/T.svg', english: 'tap this permanent', colors: [] }] });
    if (url.startsWith('https://svgs.scryfall.io/')) return body('<svg xmlns="http://www.w3.org/2000/svg"/>');
    if (url.startsWith('https://cards.scryfall.io/')) return body('JPEGDATA');
    return new Response('nope', { status: 404 });
  };
}

test('import downloads, indexes and caches symbols, then skips an unchanged download', async () => {
  const dataDir = tempDir('scry');
  const calls = [];
  await importScryfall({ dataDir, fetchFn: fakeFetch(calls), log: () => {} });
  const P = paths(dataDir);
  const idx = JSON.parse(fs.readFileSync(P.index, 'utf8'));
  assert.equal(idx.source.updatedAt, '2026-12-01T10:00:00Z');
  assert.ok(idx.count >= 14);
  assert.ok(fs.existsSync(path.join(P.symbolDir, 'R.svg')));
  assert.equal(JSON.parse(fs.readFileSync(P.symbols, 'utf8')).symbols['{T}'].file, 'T.svg');
  assert.equal(CardDB.load(dataDir).named('Counterspell').cost, '{U}{U}');
  const again = [];
  await importScryfall({ dataDir, fetchFn: fakeFetch(again), log: () => {} });
  assert.ok(!again.some((u) => u.startsWith('https://data.scryfall.io/')), 'same updated_at: no re-download');
  assert.ok(!again.some((u) => u.startsWith('https://svgs.scryfall.io/')), 'symbols already cached');
});

test('the mana symbols out of reach: the import still finishes, and the next one fetches them', async () => {
  const dataDir = tempDir('scry-nosym');
  const good = fakeFetch([]), asked = [], said = [];
  const noSymbols = async (url) => { if (url.startsWith('https://svgs.')) { asked.push(url); throw new Error('no route'); } return good(url); };
  await importScryfall({ dataDir, fetchFn: noSymbols, log: (m) => said.push(m) });
  assert.equal(asked.length, 1, 'one failure is enough to stop asking');
  assert.ok(said.some((m) => /mana symbol .* could not be fetched/.test(m)));
  const P = paths(dataDir);
  assert.equal(JSON.parse(fs.readFileSync(P.symbols, 'utf8')).symbols['{T}'].file, 'T.svg');
  assert.ok(!fs.existsSync(path.join(P.symbolDir, 'R.svg')));
  assert.equal(needsImport(dataDir, INDEX_SCHEMA), true, 'the server tries again by itself');
  await importScryfall({ dataDir, fetchFn: good, log: () => {} });
  assert.ok(fs.existsSync(path.join(P.symbolDir, 'R.svg')));
  assert.equal(needsImport(dataDir, INDEX_SCHEMA), false);
});

test('one mana symbol refused does not keep the others away', async () => {
  const dataDir = tempDir('scry-one');
  const good = fakeFetch([]);
  await importScryfall({ dataDir, fetchFn: async (url) => (url.endsWith('/R.svg') ? new Response('gone', { status: 404 }) : good(url)), log: () => {} });
  const dir = paths(dataDir).symbolDir;
  assert.ok(!fs.existsSync(path.join(dir, 'R.svg')) && fs.existsSync(path.join(dir, 'T.svg')));
});

test('an import cut short before the mana symbols is run again, without downloading the cards twice', async () => {
  const dataDir = tempDir('scry-cut');
  const good = fakeFetch([]);
  const cut = async (url) => (url.endsWith('/symbology') ? new Response('busy', { status: 503 }) : good(url));
  assert.equal(needsImport(dataDir, undefined), true, 'nothing yet');
  await assert.rejects(importScryfall({ dataDir, fetchFn: cut, log: () => {} }), /503/);
  assert.equal(needsImport(dataDir, INDEX_SCHEMA), true, 'cards indexed, symbols missing');
  const calls = [];
  await importScryfall({ dataDir, fetchFn: fakeFetch(calls), log: () => {} });
  assert.ok(!calls.some((u) => u.startsWith('https://data.scryfall.io/')), 'the card file is not downloaded again');
  assert.ok(fs.existsSync(path.join(paths(dataDir).symbolDir, 'R.svg')));
  assert.equal(needsImport(dataDir, INDEX_SCHEMA), false);
  assert.equal(needsImport(dataDir, INDEX_SCHEMA - 1), true, 'an older index format');
});

test('import also reads the gzipped JSON Lines bulk format Scryfall serves now', async () => {
  const dataDir = tempDir('scry-jsonl');
  await importScryfall({ dataDir, fetchFn: fakeFetch([], { jsonl: true }), log: () => {} });
  const db = CardDB.load(dataDir);
  assert.equal(db.meta.source.updatedAt, '2026-12-02T10:00:00Z');
  assert.equal(db.named('Fire').name, 'Fire // Ice');
});

test('art is fetched once from Scryfall and then served from the cache; bad names are refused', async () => {
  const dataDir = tempDir('art');
  const db = fixtureDb();
  const bolt = db.named('Lightning Bolt');
  const calls = [];
  const f = await cachedArt(dataDir, db, `${bolt.id}.jpg`, fakeFetch(calls));
  assert.equal(fs.readFileSync(f, 'utf8'), 'JPEGDATA');
  await cachedArt(dataDir, db, `${bolt.id}.jpg`, fakeFetch(calls));
  assert.equal(calls.length, 1);
  const delver = db.named('Delver of Secrets');
  assert.ok(await cachedArt(dataDir, db, `${delver.id}-1.jpg`, fakeFetch(calls)));
  assert.equal(await cachedArt(dataDir, db, '../../etc/passwd', fakeFetch(calls)), null);
  assert.equal(await cachedArt(dataDir, db, '00000000-0000-4000-8000-999999999999.jpg', fakeFetch(calls)), null);
});
