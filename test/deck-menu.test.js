// The three-dot menu on a deck in the library: what it offers whom, and that it stays on the screen.
// Its clicks and keys are played in a real browser by `npm run smoke`; the server's side is in lobby-api.test.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { deckActions, menuPlace } from '../public/deck-menu.js';

const ids = (deck, me) => deckActions(deck, me).map((x) => x.id);
const bo = { player: { id: 'bo' } };

test('your own deck can be renamed, customised, cloned, exported and deleted', () => {
  assert.deepEqual(ids({ mine: true }, bo), ['rename', 'customise', 'clone', 'export', 'delete']);
  assert.deepEqual(deckActions({ mine: true }, bo).filter((x) => x.danger).map((x) => x.id), ['delete']);
});

test('a deck that isn’t yours can only be cloned or exported; the host can also delete it, and a spectator only export', () => {
  assert.deepEqual(ids({ mine: false }, bo), ['clone', 'export']);
  assert.deepEqual(ids({ mine: false }, { ...bo, host: true }), ['clone', 'export', 'delete']);
  assert.deepEqual(ids({ mine: false }, { player: null }), ['export']);
});

test('a deck with cards played by hand can have them asked for, by any player who sees it', () => {
  const ask = (deck, me) => deckActions(deck, me).find((x) => x.id === 'automate')?.label;
  assert.equal(ask({ mine: true, byHand: 3 }, bo), 'Request automation');
  assert.equal(ask({ mine: false, byHand: 3 }, bo), 'Request automation');
  assert.equal(ask({ mine: true, byHand: 3, requested: true }, bo), 'Automation requested');
  assert.equal(ask({ mine: true, byHand: 0 }, bo), undefined, 'nothing left to automate');
  assert.equal(ask({ byHand: 3 }, { player: null }), undefined, 'a spectator only looks');
});

test('the menu opens under its button, or above it near the bottom, and never leaves the screen', () => {
  const menu = { width: 176, height: 230 }, at = (left, top) => ({ left, right: left + 44, top, bottom: top + 44 });
  assert.deepEqual(menuPlace(at(320, 200), menu, 390, 844), { left: 188, top: 248 }); // right-aligned to the button
  assert.deepEqual(menuPlace(at(20, 200), menu, 390, 844), { left: 8, top: 248 });
  assert.deepEqual(menuPlace(at(320, 780), menu, 390, 844), { left: 188, top: 546 });
  assert.deepEqual(menuPlace(at(600, 120), menu, 640, 300), { left: 456, top: 8 }); // a phone on its side: no room either way
});
