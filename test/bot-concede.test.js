// Bots concede a game they are almost certain to lose (bot.js hopeless), never a close one or a practice game.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { hopeless } from '../server/game/bot.js';

const T = table({ 'Grizzly Bears': 10, 'Serra Angel': 4, Forest: 20, Plains: 20 });
const { playing, put } = T;
const atMain = (g, pid) => { g.turn.active = pid; g.turn.step = 'main1'; };

test('outnumbered at low life against a big board: concede', () => {
  const { g, a, b } = playing(2);
  for (let i = 0; i < 4; i++) put(g, a.id, 'Serra Angel'); // 16 power
  g.playerById(b.id).life = 6;
  atMain(g, b.id);
  assert.equal(hopeless(g, g.stateFor(b.id), b.id), true);
});

test('a race it can still win, or a practice game: keep playing', () => {
  const { g, a, b } = playing(2);
  for (let i = 0; i < 4; i++) put(g, a.id, 'Serra Angel');
  g.playerById(b.id).life = 6;
  for (let i = 0; i < 3; i++) put(g, b.id, 'Serra Angel');
  atMain(g, b.id);
  assert.equal(hopeless(g, g.stateFor(b.id), b.id), false, 'it has a board');
  const { g: g2, a: a2, b: b2 } = playing(2);
  for (let i = 0; i < 4; i++) put(g2, a2.id, 'Serra Angel');
  g2.playerById(b2.id).life = 20;
  atMain(g2, b2.id);
  assert.equal(hopeless(g2, g2.stateFor(b2.id), b2.id), false, 'plenty of life');
  g2.playerById(b2.id).life = 6; g2.practice = true;
  assert.equal(hopeless(g2, g2.stateFor(b2.id), b2.id), false, 'not in practice');
});
