// The table on a phone: the hand's fan and the card a tap raises (public/table/hand.js), and instructions in a finger's words (public/touch.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { layoutHand } from '../public/table/hand.js';

const hand = Array.from({ length: 7 }, (_, i) => `c${i}`);

for (const [name, W, H, area] of [['upright', 412, 742, { left: 8, right: 404, cw: 92, show: 0.9 }], ['sideways', 810, 320, { left: 145, right: 665, cw: 76, show: 0.57 }]]) {
  test(`a phone held ${name}: a raised card is large and whole on the screen, wherever it is in the hand`, () => {
    for (const hover of hand) {
      const { placements } = layoutHand(hand, { ...area, bottom: H, hover, small: { W, H } });
      const up = placements.find((p) => p.up);
      assert.equal(up.uid, hover);
      assert.equal(placements.length, 7);
      const h = up.cw * 88 / 63;
      assert.ok(up.cw >= 170, `${up.cw}px wide`);
      assert.ok(up.x >= 0 && up.x + up.cw <= W, `x ${up.x} to ${up.x + up.cw}`);
      assert.ok(up.top >= 50 && up.top + h <= H, `y ${up.top} to ${up.top + h}`); // room over it for its buttons
    }
  });
}

test('on a bigger screen a card raised by the mouse still grows in place', () => {
  const { placements } = layoutHand(hand, { left: 300, right: 1500, bottom: 1080, cw: 180, hover: 'c3' });
  assert.equal(placements[3].scale, 1.36);
  assert.equal(placements[3].cw, 180);
});

test('a mouse’s instructions are put in a finger’s words once a finger is in use', async () => {
  let press;
  globalThis.document = { addEventListener: (type, fn) => { if (type === 'pointerdown') press = fn; } };
  const { byTouch, touchWords } = await import('../public/touch.js');
  delete globalThis.document;
  assert.equal(touchWords('Right-click to read a card'), 'Right-click to read a card');
  press({ pointerType: 'touch' });
  assert.ok(byTouch());
  assert.equal(touchWords('Right-click to read a card'), 'Press and hold to read a card');
  assert.equal(touchWords('Bolt: click a target (right-click: Cast anyway)'), 'Bolt: tap a target (press and hold: Cast anyway)');
  press({ pointerType: 'mouse' });
  assert.ok(!byTouch());
});
