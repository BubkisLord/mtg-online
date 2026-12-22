// Cards played by hand, ranked by how often their decks are played (server/cards/coverage.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { playedByHand } from '../server/cards/coverage.js';

test('cards done by hand are ranked by the plays of the decks that hold them', () => {
  const card = (id, text) => ({ id, name: id, type: 'Sorcery', text });
  const cards = { hum: card('hum', 'Hum a tune.'), sing: card('sing', 'Sing a song.'), plain: { id: 'plain', name: 'plain', type: 'Creature', pt: ['1', '1'] } };
  const decks = [{ id: 'a', name: 'A', main: [{ card: 'hum', qty: 4 }, { card: 'plain', qty: 4 }] }, { id: 'b', name: 'B', commander: 'sing', main: [{ card: 'hum', qty: 1 }] }, { id: 'c', name: 'C', main: [{ card: 'sing', qty: 1 }] }];
  const rows = playedByHand(decks, { a: 2, b: 3 }, { get: (id) => cards[id] });
  assert.deepEqual(rows.map((r) => [r.card.id, r.plays, r.decks]), [['hum', 5, ['A', 'B']], ['sing', 3, ['B']]], 'four copies count once, unplayed decks not at all');
});
