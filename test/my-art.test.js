// My chosen art on the screens outside a game (public/my-art.js).
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadMyArt, withMyArt, setMyArt, onArtChange, myPrint } from '../public/my-art.js';

test('a card is drawn in my printing and its frame; one that brings its own printing, and a token, are left alone', async () => {
  await loadMyArt(async () => ({ art: { ring: 'p1' }, styles: { p1: 'borderless' } }));
  assert.deepEqual(withMyArt({ id: 'ring' }), { id: 'ring', artPrint: 'p1', artStyle: 'borderless' });
  for (const c of [{ id: 'bolt' }, { id: 'ring', artPrint: 'theirs' }, { id: 'ring', isToken: true }, null]) assert.equal(withMyArt(c), c);
});

test('a new choice is used from then on, and everyone listening hears of it', async () => {
  const heard = []; onArtChange((card, print) => heard.push([card, print, myPrint(card)]));
  await setMyArt(async (url, o) => ({ art: { bolt: JSON.parse(o.body).print }, styles: {} }), 'bolt', 'p2');
  assert.deepEqual(heard, [['bolt', 'p2', 'p2']]);
  await loadMyArt(async () => { throw new Error('offline'); });
  assert.equal(myPrint('bolt'), 'p2');
});
