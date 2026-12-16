// The lobby: seats, modes, house rules and what each player is sent.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Game, GameError, MODES } from '../server/game/engine.js';

function table(n, mode = '1v1') {
  const g = new Game('TEST');
  g.setOption('mode', mode);
  const ps = Array.from({ length: n }, (_, i) => g.addPlayer(`P${i}`, { account: `p${i}` }));
  return { g, ps };
}

test('modes carry the settings from the design table', () => {
  assert.equal(MODES['1v1'].life, 20); assert.equal(MODES['1v1'].firstPlayerDraws, false);
  assert.equal(MODES.commander.life, 40); assert.equal(MODES.commander.deckExact, 100); assert.equal(MODES.commander.maxCopies, 1);
  assert.equal(MODES.commander.commanderDamage, 21);
  assert.deepEqual([MODES.ffa.minPlayers, MODES.ffa.maxPlayers], [3, 8]);
});

test('house rules are validated; the response window is 2-8 s and defaults to 4', () => {
  const { g } = table(2);
  assert.equal(g.options.responseWindow, 4);
  g.setOption('responseWindow', 7); assert.equal(g.options.responseWindow, 7);
  assert.throws(() => g.setOption('responseWindow', 9), GameError);
  assert.throws(() => g.setOption('responseWindow', 1), GameError);
  assert.equal(g.options.triggerWindows, 'always');
  assert.throws(() => g.setOption('mode', 'draft'), GameError);
  assert.throws(() => g.setOption('nonsense', 1), GameError);
});

test('the game starts only with the right number of ready players, in a random seat order', () => {
  const { g, ps } = table(3, '1v1');
  assert.throws(() => g.start(), /1v1 needs 2 players/);
  g.setOption('mode', 'ffa');
  assert.throws(() => g.start(), /ready/);
  assert.throws(() => g.setReady(ps[0].id, true), /Pick a deck/);
  for (const p of ps) { g.chooseDeck(p.id, { id: 'd', name: 'Deck' }); g.setReady(p.id, true); }
  g.start();
  assert.equal(g.phase, 'playing');
  assert.equal(g.players.length, 3);
  assert.throws(() => g.addPlayer('Late'), GameError);
});

test('changing the mode un-readies everyone', () => {
  const { g, ps } = table(2);
  g.chooseDeck(ps[0].id, { id: 'd', name: 'D' }); g.setReady(ps[0].id, true);
  g.setOption('mode', 'commander');
  assert.equal(ps[0].ready, false);
});

test('stateFor never sends seat tokens', () => {
  const { g, ps } = table(2);
  const s = JSON.stringify(g.stateFor(ps[0].id));
  for (const p of ps) assert.ok(!s.includes(p.token));
});

test('a table holds at most eight players and names are cleaned', () => {
  const g = new Game('X');
  const p = g.addPlayer('<b>Al</b>\u0000ice with a very long name indeed');
  assert.ok(!/[<>\u0000]/.test(p.name)); assert.ok(p.name.length <= 20);
  for (let i = 0; i < 7; i++) g.addPlayer(`P${i}`);
  assert.throws(() => g.addPlayer('Ninth'), /full/);
});

test('up to eight players: a free-for-all of eight starts and passes turns round all of them', async () => {
  const { table } = await import('./table.js');
  const { endTurn } = await import('./helpers.js');
  const T = table({ Forest: 40, 'Grizzly Bears': 20 });
  const { g } = T.playing(8);
  assert.equal(g.players.length, 8);
  const seen = new Set();
  for (let i = 0; i < 8; i++) { seen.add(g.turn.active); endTurn(g, g.turn.active); }
  assert.equal(seen.size, 8);
  assert.equal(MODES.commander.maxPlayers, 8);
});

test('seat slots: the host sets 2-8 seats within the mode; start waits for every set seat; no fewer seats than players', () => {
  const g = new Game('SLOTS');
  g.setOption('mode', 'ffa');
  assert.equal(g.seatCount(), 4, 'four by default');
  g.setOption('seats', 6);
  assert.equal(g.seatCount(), 6);
  assert.throws(() => g.setOption('seats', 9), /3 to 8/);
  assert.throws(() => g.setOption('seats', 2), /3 to 8/);
  for (let i = 0; i < 5; i++) g.addPlayer(`P${i}`);
  assert.throws(() => g.setOption('seats', 4), /remove a player/);
  for (const p of g.players) g.players.find((x) => x === p).ready = true;
  assert.throws(() => g.start(), /1 seat is still open/);
  g.setOption('seats', 5);
  g.setOption('mode', '1v1');
  assert.equal(g.options.seats, 2, '1v1 seats two (the lobby asks for another mode)');
  g.setOption('mode', 'commander');
  assert.equal(g.seatCount(), 5);
});
