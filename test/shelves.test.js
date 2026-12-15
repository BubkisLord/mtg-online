// Library shelves: which group a deck is shown in.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shelfOf } from '../server/decks/shelves.js';

const precon = (set, format = 'commander', name = 'Deck') => ({ name, owner: 'library', format, tags: ['precon', `set-${set}`], meta: { set: set.toUpperCase() } });

test('own, friends’ and baseline decks come first', () => {
  assert.equal(shelfOf({ owner: 'ann', tags: [] }, 'ann'), 'Your decks');
  assert.equal(shelfOf({ owner: 'bob', tags: [] }, 'ann'), 'Friends’ decks');
  assert.equal(shelfOf({ owner: 'library', tags: ['baseline'] }, 'ann'), 'Baselines');
});

test('Middle-earth sets and tagged built decks share a shelf', () => {
  assert.equal(shelfOf(precon('ltc')), 'Middle-earth');
  assert.equal(shelfOf(precon('ltr', 'constructed')), 'Middle-earth');
  assert.equal(shelfOf({ name: 'Hobbit', owner: 'library', format: 'constructed', tags: ['library', 'middle-earth'] }), 'Middle-earth');
});

test('crossovers go to Universes Beyond; Magic’s own precons split by format', () => {
  assert.equal(shelfOf(precon('msc')), 'Universes Beyond');
  assert.equal(shelfOf(precon('sld', 'commander', 'Hatsune Miku')), 'Universes Beyond');
  assert.equal(shelfOf(precon('sld', 'commander', 'Goblin Storm')), 'Commander precons');
  assert.equal(shelfOf(precon('cmm')), 'Commander precons');
  assert.equal(shelfOf(precon('q07', 'constructed')), '60-card precons');
});

test('decks built for the library get shelves of their own, by format', () => {
  assert.equal(shelfOf({ name: 'Krenko', owner: 'library', format: 'commander', tags: ['library', 'commander-built'] }), 'Built Commander decks');
  assert.equal(shelfOf({ name: 'Boros', owner: 'library', format: 'constructed', tags: ['library'] }), 'Built 60-card decks');
  assert.equal(shelfOf({ name: 'Avatar', owner: 'library', format: 'commander', tags: ['library', 'universes-beyond'] }), 'Universes Beyond');
});
