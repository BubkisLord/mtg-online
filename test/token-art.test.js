// Tokens borrow a real token printing's art (public/token-art.js): the table's tokens, the token
// creator and previews all go through it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickTokenPrinting, tokenWithArtNow, withTokenArt, onTokenArt, setTokenArtFetch, lendArt } from '../public/token-art.js';
import { tokenCard, cardOf } from '../public/table/util.js';
import { faceOf } from '../public/card-frame.js';

const ART = 'https://cards.scryfall.io/art_crop/front/x.jpg';
const GOBLIN_11 = { id: 'aaaaaaaa-0000-0000-0000-000000000001', name: 'Goblin', pt: ['1', '1'], colors: ['R'], type: 'Token Creature — Goblin', art: ART, set: 'tm21', artist: 'Someone' };
const GOBLIN_22 = { ...GOBLIN_11, id: 'aaaaaaaa-0000-0000-0000-000000000002', pt: ['2', '2'] };
const ARMY = { id: 'aaaaaaaa-0000-0000-0000-000000000003', name: 'Goblin Army', pt: ['0', '0'], colors: ['R'], type: 'Token Creature — Goblin Army', art: ART };

function fakeFetch(printings) {
  const calls = [];
  const fn = async (url) => {
    calls.push(url);
    const q = decodeURIComponent(/q=([^&]*)/.exec(url)[1]).replace(/^is:token /, '').toLowerCase();
    return { ok: true, json: async () => ({ cards: printings.filter((c) => c.name.toLowerCase().includes(q)) }) };
  };
  fn.calls = calls;
  return fn;
}
const tick = () => new Promise((r) => setTimeout(r, 0));

test('picks the printing with the same name, preferring the same P/T and colours', () => {
  assert.equal(pickTokenPrinting({ name: 'Goblin', pt: ['2', '2'], colors: ['R'] }, [GOBLIN_11, GOBLIN_22]).id, GOBLIN_22.id);
  assert.equal(pickTokenPrinting({ name: 'goblin', pt: ['1', '1'], colors: ['R'] }, [GOBLIN_22, GOBLIN_11]).id, GOBLIN_11.id);
  assert.equal(pickTokenPrinting({ name: 'Elf' }, [GOBLIN_11]), null, 'another name never matches');
  assert.equal(pickTokenPrinting({ name: 'Goblin' }, [{ ...GOBLIN_11, art: undefined }]), null, 'a printing without art is no use');
});

test('a table token shows no art at first, then the printing’s art once the lookup lands', async () => {
  const fetchFn = fakeFetch([GOBLIN_11, GOBLIN_22, ARMY]);
  setTokenArtFetch(fetchFn);
  let heard = 0;
  const off = onTokenArt(() => { heard++; });
  const obj = { uid: 'o7', card: null, token: { name: 'Goblin Army', pt: ['0', '0'], colors: ['R'], types: 'Token Creature — Goblin Army', text: '' } };
  const first = cardOf({ cards: {} }, obj);
  assert.equal(first.art, undefined);
  assert.equal(faceOf(first).artUrl, undefined);
  await tick(); await tick();
  assert.equal(heard, 1, 'the table is told to redraw');
  const now = cardOf({ cards: {} }, obj);
  assert.equal(now.id, 'token:o7', 'the token keeps its own id');
  assert.equal(now.name, 'Goblin Army');
  assert.equal(now.artId, ARMY.id);
  assert.equal(faceOf(now).artUrl, `/art/${ARMY.id}.jpg`);
  cardOf({ cards: {} }, { ...obj, uid: 'o8' });
  await tick();
  assert.equal(fetchFn.calls.length, 1, 'one lookup per kind of token');
  off();
});

test('a token with no printing keeps the placeholder and is not looked up on every redraw', async () => {
  const fetchFn = fakeFetch([GOBLIN_11]);
  setTokenArtFetch(fetchFn);
  const t = tokenCard({ uid: 'o9', token: { name: 'Gerald the Brave', pt: ['3', '3'], types: 'Creature — Human' } });
  assert.equal(t.art, undefined);
  await tick(); await tick();
  const again = tokenCard({ uid: 'o9', token: { name: 'Gerald the Brave', pt: ['3', '3'], types: 'Creature — Human' } });
  assert.equal(again.art, undefined);
  await tick();
  assert.equal(fetchFn.calls.length, 1);
});

test('cards with their own art, and non-tokens, are left alone', async () => {
  const fetchFn = fakeFetch([GOBLIN_11]);
  setTokenArtFetch(fetchFn);
  const real = { id: 'r1', name: 'Goblin', type: 'Creature — Goblin', art: ART };
  assert.equal(tokenWithArtNow(real), real);
  const copy = { ...real, isToken: true };
  assert.equal(tokenWithArtNow(copy), copy, 'a copy token of a real card already has art');
  assert.equal((await withTokenArt({ id: 'r2', name: 'Goblin', type: 'Creature — Goblin' })).art, undefined);
  await tick();
  assert.equal(fetchFn.calls.length, 0);
});

test('lent art keeps the token’s own name, text and P/T', () => {
  const tok = { id: 'token:1', name: 'Goblin', pt: ['5', '5'], text: 'Haste', type: 'Token Creature — Goblin', isToken: true };
  const c = lendArt(tok, GOBLIN_11);
  assert.deepEqual([c.id, c.name, c.pt, c.text], ['token:1', 'Goblin', ['5', '5'], 'Haste']);
  assert.equal(c.art, ART);
  assert.equal(c.artist, 'Someone');
  setTokenArtFetch(null);
});
