// The card a misspelt name most likely meant (server/decks/near.js), offered when a list is imported.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { distance, nearestCard } from '../server/decks/near.js';

const card = (name, extra = {}) => ({ id: name.toLowerCase(), name, ...extra });
const db = { cards: [card('Lightning Helix'), card('Lightning Bolt'), card('Fire // Ice', { faces: [{ name: 'Fire' }, { name: 'Ice' }] }), card('Shocker', { rank: 900 }), card('Shocked', { rank: 20 }), card('Secret Shock', { custom: true }), card('Goblin', { token: true })] };
const near = (n) => nearestCard(n, db)?.name ?? null;

test('the letters to change between two names, up to a limit', () => {
  assert.equal(distance('bolt', 'bolt'), 0);
  assert.equal(distance('blot', 'bolt'), 2);
  assert.equal(distance('lightening', 'lightning'), 1);
  assert.equal(distance('a', 'abcdef', 2), 3, 'past the limit it only says so');
});

test('a misspelt name finds its card; a name like nothing finds none', () => {
  assert.equal(near('Lightening Helix'), 'Lightning Helix');
  assert.equal(near('lightnig bolt'), 'Lightning Bolt');
  assert.equal(near('Fier'), null, 'half of four letters is too much to guess');
  assert.equal(near('Firee'), 'Fire // Ice', 'by a face’s name');
  assert.equal(near('Shockes'), 'Shocked', 'of two as near, the one decks run more');
  assert.equal(near('Completely Different Thing'), null);
});

test('a custom card and a token are never offered', () => {
  assert.equal(near('Secret Shok'), null);
  assert.equal(near('Goblim'), null);
});
