// The card-text library shortcuts (public/table/cardtext.js): real oracle texts from the local card
// index when it is there, plus a few fixed strings so the test runs without it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseCardText } from '../public/table/cardtext.js';
import { CardDB } from '../server/scryfall/cards.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const db = CardDB.load(path.join(ROOT, 'data'));
const textsOf = (c) => [c.text, ...(c.faces || []).map((f) => f.text)].filter(Boolean);
const labels = (t) => parseCardText(t).map((r) => r.label);

const REAL = {
  Opt: ['Scry 1', 'Draw 1'],
  Preordain: ['Scry 2', 'Draw 1'],
  Brainstorm: ['Draw 3'],
  'Thought Scour': ['Target player mills 2', 'Draw 1'],
  Consider: ['Surveil 1', 'Draw 1'],
  Divination: ['Draw 2'],
  'Evolving Wilds': ['Search library', 'Shuffle'],
  Ponder: ['Look at top 3', 'Shuffle', 'Draw 1'],
  'Mind Sculpt': ['Target opponent mills 7'],
  'Glimpse the Unthinkable': ['Target player mills 10'],
  'Notion Thief': ['Draw 1'], // "would draw" is not a draw; "you draw a card" is
  'Kiora\'s Follower': [],
};

test('real oracle texts give the shortcuts the card describes', { skip: db.size ? false : 'no local card index' }, () => {
  for (const [name, want] of Object.entries(REAL)) {
    const c = db.named(name);
    assert.ok(c, `${name} is in the index`);
    assert.deepEqual(labels(textsOf(c)), want, name);
  }
  // both faces count (the back of Search for Azcanta looks at the top four)
  assert.deepEqual(labels(textsOf(db.named('Search for Azcanta'))), ['Surveil 1', 'Look at top 4']);
});

test('fixed strings: number words, reminder text, each opponent, duplicates, text order', () => {
  assert.deepEqual(parseCardText('Scry 2. (To scry 2, look at the top two cards of your library…)'), [{ kind: 'scry', n: 2, label: 'Scry 2' }]);
  assert.deepEqual(labels('Each opponent mills three cards. You mill a card.'), ['Each opponent mills 3', 'Mill 1']);
  assert.deepEqual(labels('Mill four cards. Then draw two cards. Draw two cards.'), ['Mill 4', 'Draw 2']);
  assert.deepEqual(labels(['Surveil 2.', 'Target player draws a card.']), ['Surveil 2', 'Target player draws 1']);
  assert.deepEqual(labels('Mill X cards. Scry X.'), [], 'X has no number to click');
  assert.deepEqual(labels(null), []);
});
