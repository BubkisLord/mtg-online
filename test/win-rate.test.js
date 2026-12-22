// Win-rate reports (server/decks/win-rate.js): finding the decks, fair and repeatable games, and the sums.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fixtureDb, deckOf, tempDir } from './helpers.js';

process.env.MTG_DATA = tempDir('win-rate'); // no saved decks: only the lists in git
const { findDeck, winRate, summarise, interval } = await import('../server/decks/win-rate.js');
const { saveDeck } = await import('../server/decks-store.js');
const db = fixtureDb();
const red = findDeck('red-aggro', db), blue = findDeck('baseline-wu-control', db);

test('a deck is found by id, name, part of either, or its list', () => {
  assert.equal(red.id, 'baseline-red-aggro');
  assert.equal(findDeck('MONO-RED aggro', db).id, 'baseline-red-aggro');
  assert.equal(findDeck('decks/baseline/red-aggro.txt', db).id, 'baseline-red-aggro');
  assert.throws(() => findDeck('baseline-', db), /could be .*\(baseline-bg-midrange\).*Use the id/);
  assert.throws(() => findDeck('red dragons', db), /No deck is called "red dragons"\. Did you mean .*baseline-red-aggro/);
  assert.throws(() => findDeck('../README.txt', db), /no deck list/);
  saveDeck({ ...red, name: 'Fast Fire' }, { id: 'fast-fire', create: true });
  assert.equal(findDeck('fast', db).id, 'fast-fire');
});

test('the same seed plays the same games on any number of threads, and the decks take turns to start', async () => {
  const run = (workers) => winRate({ db, decks: [red, blue], games: 3, seed: 5, workers });
  const one = await run(1), two = await run(2);
  assert.deepEqual(one, two);
  assert.deepEqual(one.results.map((r) => [r.game, r.first]), [[1, 0], [2, 1], [3, 0]]);
  assert.equal(one.mode, '1v1');
  assert.equal(one.wins[0] + one.wins[1] + one.draws + one.unfinished, 3);
  assert.deepEqual(one.results.flatMap((r) => [r.problem, ...r.refused]).filter(Boolean), []);
  const replay = async (seed) => (await winRate({ db, decks: [red, blue], seed, only: 3 })).results[0];
  const { log, ...g } = await replay(5), other = await replay(6);
  assert.notDeepEqual(log, other.log);
  assert.deepEqual(g, one.results[2]);
  assert.match(log.join('\n'), /Mono-Red Aggro plays first/);
});

test('an illegal deck is refused with the reason; cards played by hand are listed', async () => {
  await assert.rejects(winRate({ db, decks: [red, blue], mode: 'commander' }), /Mono-Red Aggro isn't legal for Commander: .*exactly 100 cards/);
  await assert.rejects(winRate({ db, decks: [red, blue], mode: 'ffa' }), /1v1 or commander/);
  const { scriptStatus } = await import('../server/cards/status.js');
  const hand = db.cards.find((c) => !c.token && scriptStatus(c) === 'manual');
  const r = await winRate({ db, decks: [deckOf(db, 'odd', { [hand.name]: 4, Mountain: 56 }), red], games: 1 });
  assert.deepEqual(r.decks.map((d) => d.byHand), [[hand.name], []]);
});

test('a game that hangs is counted and the rest go on', async () => {
  const r = await winRate({ db, decks: [red, blue], games: 3, workers: 2, silentMs: 1 });
  assert.equal(r.unfinished, 3);
  assert.deepEqual(r.results.map((x) => [x.game, x.problem.kind]), [[1, 'stalled'], [2, 'stalled'], [3, 'stalled']]);
  assert.deepEqual([r.wins, r.winRate, r.turns], [[0, 0], [null, null], null]);
});

test('the sums: draws and unfinished games are shown, and left out of the win rate', () => {
  const g = (first, winner, o = {}) => ({ first, winner, draw: false, turns: 10, reason: 'life', problem: null, ...o });
  const s = summarise([g(0, 0), g(1, 0), g(0, 1), g(1, 0), g(0, null, { draw: true }), g(1, null, { turns: 99, problem: { kind: 'crash' } })]);
  assert.deepEqual([s.wins, s.winRate, s.draws, s.unfinished, s.turns], [[3, 1], [0.75, 0.25], 1, 1, 10]);
  assert.deepEqual(s.goingFirst, { wins: 1, games: 4 });
  assert.deepEqual(s.byStart[0], { first: { wins: 1, games: 2 }, second: { wins: 2, games: 2 } });
  assert.deepEqual(s.ends, { life: 4 });
  assert.deepEqual(interval(100, 200).map((x) => x.toFixed(3)), ['0.431', '0.569']);
});

test('the command explains itself without a card index', () => {
  const run = (...args) => spawnSync(process.execPath, ['scripts/win-rate.mjs', ...args], { encoding: 'utf8' });
  assert.match(run().stderr, /baseline-red-aggro {2}Mono-Red Aggro/);
  const r = run('red-aggro', 'wu-control');
  assert.equal(r.status, 2);
  assert.match(r.stderr, /card index is empty/);
});
