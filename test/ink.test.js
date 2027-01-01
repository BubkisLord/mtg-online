// A mana symbol in one colour: what lies behind it goes, however its file is built (public/ink.js). Shapes like Scryfall's.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { inkOf } from '../public/ink.js';

const N = 200;
const seen = async (body) => {
  const { data } = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="${N}" height="${N}">${body}</svg>`)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const d = new Uint8ClampedArray(data); inkOf(d, N, N);
  return (x, y) => d[(y * 2 * N + x * 2) * 4 + 3];
};
const DISC = { circle: (c) => `<circle fill="${c}" cx="50" cy="50" r="50"/>`, path: (c) => `<path fill="${c}" d="M100 50c0 27.600-22.400 50-50 50s-50-22.400-50-50 22.400-50 50-50 50 22.400 50 50z"/>` };

for (const [kind, disc] of Object.entries(DISC)) test(`a disc drawn as a ${kind} goes, the symbol stays`, async () => {
  for (const c of ['#F8F6D8', '#CAC5C0', '#A3C095', '#E49977']) { const at = await seen(`${disc(c)}<rect x="35" y="25" width="30" height="50" fill="#0D0F0F"/>`); assert.equal(at(50, 50), 255, c); assert.equal(at(15, 50), 0, c); assert.equal(at(50, 10), 0, c); }
});
test('snow: the white flake, without the black behind it or the disc', async () => {
  const at = await seen(`${DISC.circle('#C9C4BE')}<rect x="20" y="20" width="60" height="60" fill="#0D0F0F"/><rect x="40" y="30" width="20" height="40" fill="#fff"/>`);
  assert.equal(at(50, 50), 255); assert.equal(at(28, 50), 0); assert.equal(at(8, 50), 0); assert.ok(at(20, 50) < 60, 'no ghost of the edge');
});
test('energy: the white bolt and its thin border, without the black shield', async () => {
  const at = await seen('<rect x="5" y="5" width="90" height="90" fill="#000" stroke="#fff"/><rect x="40" y="25" width="20" height="50" fill="#fff"/>');
  assert.equal(at(50, 50), 255); assert.equal(at(20, 50), 0);
});
test('a symbol of one colour stays as it is', async () => { const at = await seen('<circle cx="50" cy="50" r="40" fill="#222"/>'); assert.equal(at(50, 50), 255); assert.equal(at(2, 2), 0); });
