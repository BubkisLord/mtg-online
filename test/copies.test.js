// How many copies of a card a deck may hold (public/copies.js), and the legality check that uses it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { copyLimit } from '../public/copies.js';
import { checkDeck } from '../server/decks/format.js';
import { MODES } from '../server/game/engine.js';
import { dbWith, deckOf } from './helpers.js';

const db = dbWith([
  ['Nazgûl', '{2}{B}', 'Creature — Wraith Knight', 'Deathtouch\nWhen this creature enters, the Ring tempts you.\nWhenever the Ring tempts you, put a +1/+1 counter on each Wraith you control.\nA deck can have up to nine cards named Nazgûl.', '1/2', ['Deathtouch']],
  ['Seven Dwarves', '{2}{R}', 'Creature — Dwarf', 'Seven Dwarves gets +1/+1 for each other creature named Seven Dwarves you control.\nA deck can have up to seven cards named Seven Dwarves.', '2/2'],
  ['Only Me', '{B}', 'Creature — Phyrexian', 'Megalegendary (Your deck can have only one copy of this card.)', '1/1'],
  ['Copy Captain', '{B}', 'Legendary Creature — Human', '', '2/2'],
]);
const errors = (mode, list, opts) => checkDeck(deckOf(db, 'd', list, opts), MODES[mode], db).errors;

test("a card's own limit replaces the mode's", () => {
  const limit = (name, usual) => copyLimit(db.named(name), usual);
  assert.equal(limit('Nazgûl', 1), 9); assert.equal(limit('Nazgûl', 4), 9);
  assert.equal(limit('Seven Dwarves', 1), 7);
  assert.equal(limit('Only Me', 4), 1);
  assert.equal(limit('Relentless Rats', 1), Infinity); assert.equal(limit('Swamp', 1), Infinity);
  assert.equal(limit('Grizzly Bears', 1), 1); assert.equal(limit('Grizzly Bears', 4), 4);
  assert.equal(copyLimit(null, 4), 4);
});

test('nine Nazgûl are legal in Commander and in 60-card decks, ten are not', () => {
  const cmd = { commander: 'Copy Captain' };
  assert.deepEqual(errors('commander', { Swamp: 90, 'Nazgûl': 9 }, cmd), []);
  assert.deepEqual(errors('commander', { Swamp: 89, 'Nazgûl': 10 }, cmd), ['Nazgûl: 10 copies (at most 9)']);
  assert.deepEqual(errors('1v1', { Swamp: 51, 'Nazgûl': 9 }), []);
  assert.deepEqual(errors('1v1', { Swamp: 58, 'Only Me': 2 }), ['Only Me: 2 copies (at most 1)']);
});
