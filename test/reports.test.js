// Problem reports (server/reports.js): a game played with real randomness is replayed from its report exactly.
// (No seed.js here: the point is that the unseeded, unguessable shuffles are recorded and played back.)
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { spawnSync } from 'node:child_process';
import { Game } from '../server/game/engine.js';
import { decide } from '../server/game/bot.js';
import { fixtureDb, deckOf, tempDir } from './helpers.js';

const dir = tempDir('reports');
process.env.MTG_DATA = dir;
after(() => fs.rmSync(dir, { recursive: true, force: true }));
const { trace, saveReport, readReport, replayReport, listReports, comparable } = await import('../server/reports.js');
const db = fixtureDb();
const DECK = { 'Grizzly Bears': 8, 'Lightning Bolt': 8, 'Hill Giant': 6, 'Giant Growth': 4, 'Llanowar Elves': 4, Forest: 16, Mountain: 14 };

function begin() {
  const game = new Game('REPT', { db }), by = {};
  for (let i = 0; i < 2; i++) { const p = game.addPlayer(`P${i}`, { account: `p${i}` }); by[p.id] = deckOf(db, `d${i}`, DECK); game.chooseDeck(p.id, by[p.id]); game.setReady(p.id, true); }
  game.start(by);
  return { game };
}
const act = (entry, pid, action) => trace(entry, { pid, action }, () => entry.game.act(pid, action));
function play(entry, turns) {
  const { game } = entry;
  for (let i = 0; i < 3000 && game.phase !== 'ended' && (game.turn?.number || 0) < turns; i++) {
    let done = false;
    for (const p of game.players) { const a = decide(game, p.id); if (a) { act(entry, p.id, a); done = true; break; } }
    if (!done) { const now = game.priority.endsAt; trace(entry, { tick: now }, () => game.tick(now)); }
  }
}

test('a report replays to exactly the game it was made from: shuffles, draws, a die, a refusal and an undo', () => {
  const entry = begin(), { game } = entry;
  play(entry, 9);
  const p = game.players.find((x) => x.id === game.turn.active);
  act(entry, p.id, { type: 'shuffle' });
  act(entry, p.id, { type: 'roll', sides: 20 });
  act(entry, p.id, { type: 'draw', n: 2 });
  act(entry, p.id, { type: 'token', name: 'Goblin', pt: '1/1', types: 'Creature' });
  assert.throws(() => act(entry, p.id, { type: 'cast', uid: 'nope' }));
  act(entry, p.id, { type: 'life', pid: p.id, delta: -3 });
  act(entry, p.id, { type: 'undo' });
  const r = readReport(saveReport(entry, { by: 'Ann', note: 'The bolt\u0007 did nothing', version: 'abc' }));
  assert.equal(r.note, 'The bolt  did nothing'); assert.equal(r.by, 'Ann');
  assert.ok(r.steps.length > 20, `${r.steps.length} steps`);
  const { game: again, results } = replayReport(r);
  assert.deepEqual(comparable(again), comparable(r.end));
  assert.deepEqual(comparable(again), comparable(game));
  assert.equal(results.filter((x) => x.error).length, 1);
  assert.equal(results.find((x) => x.error).error.message, r.steps.find((s) => s.error).error);
});

test('it carries its own cards, no seat tokens, and only the last turns', () => {
  const entry = begin(), { game } = entry;
  play(entry, 30);
  const name = saveReport(entry);
  const text = zlib.gunzipSync(fs.readFileSync(path.join(dir, 'reports', name))).toString();
  for (const p of game.players) assert.ok(!text.includes(p.token));
  const r = readReport(name);
  assert.ok(r.cards.some((c) => c.name === 'Hill Giant') && r.cards.length < 20);
  assert.ok(r.steps.length > 20 && r.steps.length < 200, `${r.steps.length} steps`);
  assert.deepEqual(comparable(replayReport(r).game), comparable(r.end));
});

test('a step that takes a while still replays exactly: a window opened late in it ends when it did', () => {
  const entry = begin(), { game } = entry;
  const slowly = (pid, action) => trace(entry, { pid, action }, () => { const t = performance.now(); while (performance.now() - t < 5); return game.act(pid, action); });
  for (let i = 0; i < 1000 && !game.priority; i++) for (const p of game.players) { const a = decide(game, p.id); if (a) { slowly(p.id, a); break; } }
  assert.ok(game.priority, 'a response window is open');
  const file = saveReport(entry), r = readReport(file);
  fs.rmSync(path.join(dir, 'reports', file)); // not the "last" report the test of npm run report looks at
  assert.deepEqual(comparable(replayReport(r).game), comparable(game));
});

test('someone away then is away in the replay', () => {
  const entry = begin(), { game } = entry;
  play(entry, 2);
  const other = game.players.find((p) => p.id !== game.turn.active);
  other.connected = false; other.disconnectedAt = Date.now() - 120000;
  play(entry, 4);
  assert.deepEqual(comparable(replayReport(readReport(saveReport(entry))).game), comparable(game));
});

test('npm run report: list, show, replay, and a test made from one', () => {
  const run = (...a) => spawnSync(process.execPath, ['scripts/report.mjs', ...a], { encoding: 'utf8', env: { ...process.env, MTG_DATA: dir } });
  assert.match(run().stdout, new RegExp(`${listReports()[0]}[\\s\\S]*by Ann: The bolt`));
  assert.match(run('show', 'last').stdout, /draw step/);
  assert.match(run('replay', 'last').stdout, /ends exactly as it did then/);
  const made = ['test/reports/zz-made-here.json.gz', 'test/report-zz-made-here.test.js'];
  try {
    assert.match(run('test', 'last', 'zz made here').stdout, /Wrote test/);
    const { NODE_TEST_CONTEXT: inTest, ...env } = process.env;
    const r = spawnSync(process.execPath, ['--test', made[1]], { encoding: 'utf8', env });
    assert.match(r.stdout, /Say what should be true here/, 'it replays, then asks what should be true');
  } finally { for (const f of made) fs.rmSync(f, { force: true }); }
});
