// The bar shown while choosing on the table (public/table/pick-bar.js): its words, its button, and where it sits.
import test from 'node:test';
import assert from 'node:assert/strict';
import { promptParts, rangeHint, confirmLabel, clearSpot } from '../public/table/pick-bar.js';

test('a prompt splits into who asks, what to do and a detail', () => {
  assert.deepEqual(promptParts('Fling: click the permanent to sacrifice'), { who: 'Fling', text: 'Click the permanent to sacrifice', hint: '' });
  assert.deepEqual(promptParts('Convoke Hour of Reckoning: click creatures to tap (each pays {1})'), { who: 'Convoke Hour of Reckoning', text: 'Click creatures to tap', hint: 'Each pays {1}' });
  // a cost in brackets belongs to the sentence, and a later colon doesn't make a name
  assert.deepEqual(promptParts('Click the lands that pay for Serra Angel ({3}{W}{W})'), { who: '', text: 'Click the lands that pay for Serra Angel ({3}{W}{W})', hint: '' });
  assert.deepEqual(promptParts('Splice onto Glacial Ray? Click cards in your hand (Dampen Thought: +{1}{U})'), { who: '', text: 'Splice onto Glacial Ray? Click cards in your hand', hint: 'Dampen Thought: +{1}{U}' });
  assert.deepEqual(promptParts(''), { who: '', text: '', hint: '' });
});

test('how many may be chosen is said once', () => {
  assert.equal(rangeHint('Choose', { min: 2, max: 2, of: 5 }), '');
  assert.equal(rangeHint('Choose', { min: 0, max: 3, of: 5 }), 'Up to 3');
  assert.equal(rangeHint('Choose', { min: 1, max: 3, of: 5 }), '1 to 3');
  assert.equal(rangeHint('Choose', { min: 0, max: 5, of: 5 }), 'Any number');
  assert.equal(rangeHint('Choose', { min: 1, max: 5, of: 5 }), '1 or more');
  assert.equal(rangeHint('Choose up to 3 targets', { min: 0, max: 3, of: 5 }), '');
});

test('the button says what is missing, and can be pressed only when nothing is', () => {
  assert.deepEqual(confirmLabel(0, { min: 2, max: 2 }), { text: 'Choose 2', badge: '', ready: false });
  assert.deepEqual(confirmLabel(1, { min: 2, max: 2 }), { text: 'Choose 1 more', badge: '', ready: false });
  assert.deepEqual(confirmLabel(2, { min: 2, max: 2, okLabel: 'Discard' }), { text: 'Discard', badge: '2', ready: true });
  assert.deepEqual(confirmLabel(3, { min: 2, max: 2 }), { text: 'Done', badge: '3', ready: false });
  assert.deepEqual(confirmLabel(0, { max: 3 }), { text: 'Choose none', badge: '', ready: true });
  assert.deepEqual(confirmLabel(0, { okLabel: 'Cast' }), { text: 'Cast', badge: '', ready: true });
  assert.deepEqual(confirmLabel(1, { min: 0, max: 1 }), { text: 'Done', badge: '', ready: true });
});

test('the bar takes the first spot that hides nothing to choose, or the one hiding least', () => {
  const box = (left, top, right, bottom) => ({ left, top, right, bottom });
  const spots = [{ left: 0, top: 0 }, { left: 0, top: 100 }, { left: 0, top: 200 }], size = { w: 50, h: 20 };
  assert.equal(clearSpot(spots, size, []), spots[0]);
  assert.equal(clearSpot(spots, size, [box(10, 10, 90, 60)]), spots[1]);
  assert.equal(clearSpot(spots, size, [box(0, 0, 50, 20), box(0, 110, 50, 130), box(0, 200, 50, 215)]), spots[1]);
  // what there is to choose from counts for more than any other card
  assert.equal(clearSpot(spots, size, [box(0, 0, 5, 5)], [box(0, 100, 50, 120), box(0, 200, 50, 210)]), spots[2]);
  // a spot away from the middle isn't worth it for a sliver of another card, but is for one to choose
  const away = [{ left: 0, top: 0, far: 0 }, { left: 0, top: 100, far: .3 }];
  assert.equal(clearSpot(away, size, [], [box(0, 0, 50, 4)]), away[0]);
  assert.equal(clearSpot(away, size, [box(0, 0, 50, 4)]), away[1]);
});
