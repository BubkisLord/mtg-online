// Library sync: the server re-imports the library decks only when the deck lists in git changed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { tempDir } from './helpers.js';
import { librarySignature, syncLibrary, readStamp } from '../server/decks/library-sync.js';

function fakeRepo() {
  const root = tempDir('lib-root');
  fs.mkdirSync(path.join(root, 'decks', 'library'), { recursive: true });
  fs.writeFileSync(path.join(root, 'decks', 'library', 'a.txt'), 'Name A\n');
  fs.writeFileSync(path.join(root, 'decks', 'precon-picks.txt'), 'AFC | Aura of Courage\n');
  return root;
}
const fakeSpawn = (calls, code = 0) => (cmd, args) => {
  calls.push(args.join(' '));
  const child = new EventEmitter(); child.stdout = new EventEmitter(); child.stderr = new EventEmitter();
  setImmediate(() => child.emit('close', code));
  return child;
};

test('the signature changes when a deck list or the pick list changes', () => {
  const root = fakeRepo();
  const a = librarySignature(root);
  assert.equal(librarySignature(root), a);
  fs.writeFileSync(path.join(root, 'decks', 'library', 'b.txt'), 'Name B\n');
  const b = librarySignature(root);
  assert.notEqual(b, a);
  fs.appendFileSync(path.join(root, 'decks', 'precon-picks.txt'), 'AFC | Planar Portal\n');
  assert.notEqual(librarySignature(root), b);
});

test('sync runs both imports once, then not again until the lists change', async () => {
  const root = fakeRepo(), dataDir = tempDir('lib-data');
  fs.mkdirSync(path.join(dataDir, 'mtgjson')); fs.writeFileSync(path.join(dataDir, 'mtgjson', 'AllDeckFiles.tar.gz'), '');
  const calls = [];
  const r1 = await syncLibrary({ dataDir, root, log: () => {}, spawnFn: fakeSpawn(calls) });
  assert.deepEqual(r1, { ran: true, ok: true });
  assert.deepEqual(calls, ['scripts/import-baselines.mjs', 'scripts/import-precons.mjs --picks decks/precon-picks.txt']);
  assert.equal(readStamp(dataDir), librarySignature(root));
  const r2 = await syncLibrary({ dataDir, root, log: () => {}, spawnFn: fakeSpawn(calls) });
  assert.equal(r2.ran, false);
  assert.equal(calls.length, 2);
});

test('a failed import or a missing MTGJSON download leaves the sync to try again next start', async () => {
  const root = fakeRepo(), dataDir = tempDir('lib-data');
  const calls = [];
  const r = await syncLibrary({ dataDir, root, log: () => {}, spawnFn: fakeSpawn(calls) });
  assert.deepEqual(r, { ran: true, ok: false });
  assert.deepEqual(calls, ['scripts/import-baselines.mjs']);
  assert.equal(readStamp(dataDir), null);
  fs.mkdirSync(path.join(dataDir, 'mtgjson')); fs.writeFileSync(path.join(dataDir, 'mtgjson', 'AllDeckFiles.tar.gz'), '');
  const r2 = await syncLibrary({ dataDir, root, log: () => {}, spawnFn: fakeSpawn(calls, 1) });
  assert.equal(r2.ok, false);
  assert.equal(readStamp(dataDir), null);
});
