// Nightly backups (server/backup.js): what goes in, when one is due, pruning, and a restore that brings everything back.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { makeBackup, restoreBackup, listBackups, backupDue } from '../server/backup.js';
import { makeZip, readZip } from '../server/zip.js';
import { tempDir } from './helpers.js';

function data() {
  const d = tempDir('backup'), put = (f, t) => { fs.mkdirSync(path.dirname(path.join(d, f)), { recursive: true }); fs.writeFileSync(path.join(d, f), t); };
  put('accounts.json', '{"ann":1}'); put('decks/déjà vu.json', '{"name":"Déjà vu ⚡"}'); put('profiles/ann.json', '{}'); put('games/ABCD.json', '{}');
  put('scryfall/index.json', 'big'); put('art/cards/x.jpg', 'big'); put('secret.key', 'shh'); put('games/ABCD.json.1.tmp', 'half');
  return { d, put, dir: path.join(d, 'backups'), read: (f) => fs.readFileSync(path.join(d, f), 'utf8') };
}

test('a backup holds what the players made, not downloads or the login key', () => {
  const { d, dir } = data();
  const file = makeBackup({ dataDir: d, dir });
  assert.deepEqual(readZip(fs.readFileSync(file)).map((f) => f.name).sort(), ['accounts.json', 'decks/déjà vu.json', 'games/ABCD.json', 'profiles/ann.json']);
});

test('the zip opens with an ordinary zip tool', (t) => {
  const { d, dir } = data();
  const r = spawnSync('python3', ['-m', 'zipfile', '-t', makeBackup({ dataDir: d, dir })], { encoding: 'utf8' });
  if (r.error) return t.skip('no python3 here');
  assert.equal(r.status, 0, r.stderr); assert.doesNotMatch(r.stdout, /corrupt|bad/i);
});

test('restore brings back lost and changed files, drops newer ones, and keeps what was there', () => {
  const { d, dir, put, read } = data();
  const file = makeBackup({ dataDir: d, dir });
  put('accounts.json', 'broken'); fs.rmSync(path.join(d, 'decks'), { recursive: true }); put('decks/new.json', 'new'); put('secret.key', 'now');
  const r = restoreBackup({ dataDir: d, dir, file });
  assert.equal(r.restored, 4);
  assert.equal(read('accounts.json'), '{"ann":1}');
  assert.equal(read('decks/déjà vu.json'), '{"name":"Déjà vu ⚡"}');
  assert.ok(!fs.existsSync(path.join(d, 'decks/new.json')));
  assert.equal(read('scryfall/index.json'), 'big'); assert.equal(read('secret.key'), 'now');
  assert.equal(readZip(fs.readFileSync(r.before)).find((f) => f.name === 'decks/new.json').data.toString(), 'new');
  // and onto an empty disk
  const fresh = path.join(tempDir('fresh'), 'data');
  assert.equal(restoreBackup({ dataDir: fresh, dir: path.join(fresh, 'backups'), file }).before, null);
  assert.equal(fs.readFileSync(path.join(fresh, 'accounts.json'), 'utf8'), '{"ann":1}');
});

test('a damaged or foreign zip changes nothing', () => {
  const { d, dir, read } = data();
  const bytes = fs.readFileSync(makeBackup({ dataDir: d, dir }));
  const bad = path.join(d, 'bad.zip'), go = () => restoreBackup({ dataDir: d, dir, file: bad });
  fs.writeFileSync(bad, bytes.subarray(0, bytes.length - 40)); assert.throws(go);
  const flip = Buffer.from(bytes); flip[46] ^= 255; fs.writeFileSync(bad, flip); assert.throws(go);
  fs.writeFileSync(bad, makeZip([{ name: 'accounts.json', data: Buffer.from('x') }, { name: '../out.txt', data: Buffer.from('x') }])); assert.throws(go, /belong/);
  fs.writeFileSync(bad, makeZip([{ name: 'holiday.txt', data: Buffer.from('x') }])); assert.throws(go, /no accounts/);
  assert.equal(read('accounts.json'), '{"ann":1}');
});

test('one a night, 14 kept, and a wiped data folder makes none', () => {
  const { d, dir } = data();
  const at = (day, h) => new Date(2026, 11, day, h, 0, 0);
  assert.ok(backupDue(dir, at(1, 20)));
  makeBackup({ dataDir: d, dir, now: at(1, 20) });
  assert.ok(!backupDue(dir, at(1, 23))); assert.ok(!backupDue(dir, at(2, 3)));
  assert.ok(backupDue(dir, at(2, 4))); assert.ok(backupDue(dir, at(5, 1)), 'the PC was off: made at the next start');
  for (let i = 2; i <= 20; i++) makeBackup({ dataDir: d, dir, now: at(i, 4) });
  const left = listBackups(dir).map((f) => path.basename(f));
  assert.equal(left.length, 14); assert.match(left[0], /12-20/); assert.match(left.at(-1), /12-07/);
  fs.rmSync(path.join(d, 'accounts.json'));
  assert.equal(makeBackup({ dataDir: d, dir, now: at(21, 4) }), null);
  assert.equal(listBackups(dir).length, 14);
});
