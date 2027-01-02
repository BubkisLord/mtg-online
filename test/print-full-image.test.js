// Borderless / full-art printings: /art/p/<oracle>/<print>-full.jpg fetches Scryfall's whole-card (large) image.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { cachedPrintArt } from '../server/scryfall/prints.js';

test('the -full variant asks Scryfall for the PNG card image, cached apart from the art crop', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pf-'));
  const o = '11111111-1111-1111-1111-111111111111', p = '22222222-2222-2222-2222-222222222222';
  fs.mkdirSync(path.join(dir, 'scryfall', 'prints'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'scryfall', 'prints', `${o}.json`), JSON.stringify({ schema: 1, oracleId: o, prints: [{ id: p, style: 'fullart', art: 'https://cards.scryfall.io/art_crop/front/2/2/x.jpg?1' }] }));
  const asked = [];
  const fetchFn = async (url) => { asked.push(url); return new Response('img'); };
  const full = await cachedPrintArt(dir, `${o}/${p}-full.png`, { fetchFn });
  const crop = await cachedPrintArt(dir, `${o}/${p}.jpg`, { fetchFn });
  assert.deepEqual(asked, ['https://cards.scryfall.io/png/front/2/2/x.png?1', 'https://cards.scryfall.io/art_crop/front/2/2/x.jpg?1']);
  const large = await cachedPrintArt(dir, `${o}/${p}-large.jpg`, { fetchFn });
  assert.equal(asked.at(-1), 'https://cards.scryfall.io/large/front/2/2/x.jpg?1', 'the JPEG of it, for small cards');
  assert.equal(new Set([full, crop, large]).size, 3);
  assert.equal(await cachedPrintArt(dir, `${o}/${p}-full.jpg`, { fetchFn }), null);
});
