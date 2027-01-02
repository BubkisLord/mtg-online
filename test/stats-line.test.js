// The axis of the win-rate line (public/rate-axis.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rateAxis } from '../public/rate-axis.js';

test('the axis fits a line that moves a little, and one that moves a lot, and stays within 0 to 100', () => {
  assert.deepEqual(rateAxis([61.5, 63.6, 60.9]), { lo: 60, hi: 66, marks: [60, 62, 64, 66] });
  for (const ys of [[50, 50], [100, 100], [0, 0], [20, 80], [0, 100], [66.7, 71.4, 58.3]]) {
    const { lo, hi, marks } = rateAxis(ys);
    assert.ok(lo >= 0 && hi <= 100 && lo <= Math.min(...ys) && hi >= Math.max(...ys), `${ys}: ${lo} to ${hi}`);
    assert.ok(marks.length >= 4 && marks.length <= 7 && marks.at(-1) === hi, `${ys}: ${marks}`);
  }
});
