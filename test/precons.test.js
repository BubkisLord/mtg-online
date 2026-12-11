// MTGJSON precon import: converting deck files and saving them to the library.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fixtureDb, tempDir, FIXTURES } from './helpers.js';

process.env.MTG_DATA = tempDir('precons');
const { convertMtgjsonDeck, importPrecons, preconId } = await import('../server/mtgjson/precons.js');
const { readDeck, listDecks } = await import('../server/decks-store.js');
const db = fixtureDb();
const read = (f) => JSON.parse(fs.readFileSync(path.join(FIXTURES, 'mtgjson', f), 'utf8'));

test('a Commander precon keeps its commander, matches by oracle id or name and reports unknown cards', () => {
  const { deck, unknown } = convertMtgjsonDeck(read('Atraxa_TST.json'), db);
  assert.equal(deck.format, 'commander');
  assert.equal(deck.commander, db.named("Atraxa, Praetors' Voice").id);
  assert.equal(deck.main.find((e) => e.name === 'Forest').qty, 30, 'matched by name when the oracle id is missing');
  assert.deepEqual(unknown, ['Mystery Card']);
  assert.ok(deck.tags.includes('precon')); assert.ok(deck.tags.includes('commander-deck')); assert.ok(deck.tags.includes('wubg'));
  assert.equal(deck.source, 'imported'); assert.equal(deck.owner, 'library');
  assert.equal(deck.meta.set, 'TST');
});

test('a constructed precon keeps its sideboard', () => {
  const { deck } = convertMtgjsonDeck(read('RedDeck_OLD.json'), db);
  assert.equal(deck.format, 'constructed'); assert.equal(deck.commander, null);
  assert.equal(deck.main.reduce((s, e) => s + e.qty, 0), 60);
  assert.deepEqual(deck.sideboard.map((e) => e.name), ['Fire // Ice']);
  assert.equal(preconId(deck), 'precon-old-red-starter');
});

test('import takes the newest decks first up to the limit, and is idempotent', () => {
  const src = path.join(FIXTURES, 'mtgjson');
  const r1 = importPrecons({ src, db, limit: 1, log: () => {} });
  assert.deepEqual(r1.imported, ['precon-tst-atraxa-precon']);
  assert.deepEqual(r1.unknown['precon-tst-atraxa-precon'], ['Mystery Card']);
  const r2 = importPrecons({ src, db, limit: 50, log: () => {} });
  assert.deepEqual(r2.imported, ['precon-old-red-starter']);
  assert.deepEqual(r2.skipped, ['precon-tst-atraxa-precon']);
  assert.equal(listDecks().length, 2);
  assert.equal(readDeck('precon-old-red-starter').main.length, 2);
  const r3 = importPrecons({ src, db, limit: 50, force: true, log: () => {} });
  assert.equal(r3.imported.length, 2);
});

test('small decks and repeated lists (foil editions) are passed over unless asked for', () => {
  const dir = tempDir('small');
  const red = read('RedDeck_OLD.json');
  fs.writeFileSync(path.join(dir, 'a.json'), JSON.stringify(red));
  fs.writeFileSync(path.join(dir, 'b.json'), JSON.stringify({ data: { ...red.data, name: 'Red Starter Foil Edition' } }));
  fs.writeFileSync(path.join(dir, 'c.json'), JSON.stringify({ data: { ...red.data, name: 'Tiny Drop', type: 'Secret Lair Drop', mainBoard: red.data.mainBoard.slice(0, 1) } }));
  process.env.MTG_DATA = tempDir('precons-small');
  const r = importPrecons({ src: dir, db, limit: 50, log: () => {} });
  assert.equal(r.imported.length, 1); assert.equal(r.duplicates, 1); assert.equal(r.unplayable, 1);
  process.env.MTG_DATA = tempDir('precons-all');
  assert.equal(importPrecons({ src: dir, db, limit: 50, all: true, log: () => {} }).imported.length, 2);
});

test('import reads a .tar.gz as well as a folder', () => {
  const tgz = path.join(tempDir('tgz'), 'AllDeckFiles.tar.gz');
  execFileSync('tar', ['-czf', tgz, '-C', path.join(FIXTURES, 'mtgjson'), '.']);
  process.env.MTG_DATA = tempDir('precons2');
  const r = importPrecons({ src: tgz, db, limit: 50, log: () => {} });
  assert.equal(r.imported.length, 2);
});

test('a pick list imports exactly the decks named, and reports the ones not found', async () => {
  const { parsePicks } = await import('../server/mtgjson/precons.js');
  const picks = parsePicks('# comment\nOLD | Red Starter\ntst | nope\n');
  assert.deepEqual(picks, [{ set: 'OLD', name: 'Red Starter' }, { set: 'TST', name: 'nope' }]);
  assert.throws(() => parsePicks('just a name'));
  process.env.MTG_DATA = tempDir('precons-picks');
  const r = importPrecons({ src: path.join(FIXTURES, 'mtgjson'), db, picks, limit: 0, log: () => {} });
  assert.deepEqual(r.imported, ['precon-old-red-starter']);
  assert.deepEqual(r.missing, ['TST | nope']);
});
