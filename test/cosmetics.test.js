// Cosmetics: art variations (Scryfall printings, cached) and sleeves. Looks are kept on the deck
// without a new version, carried into the game, and shown only on cards a viewer can see.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fixtureDb, tempDir } from './helpers.js';
import sharp from 'sharp';
import { table } from './table.js';
import { matPicture, matAt, matLook } from '../public/playmats.js';
import { SLEEVES, DESIGNS, PALETTES, MORE_EMBLEMS, backOf, makeBack, parseBack, sleeveOk, uploadsIn, withoutUploads } from '../public/sleeves.js';
import { backSvg, emblemSvg } from '../public/card-back.js';
import { cleanSvg } from '../server/svg-clean.js';

const data = tempDir('cosmetics');
process.env.MTG_DATA = data;
const { cleanDeck } = await import('../server/decks/format.js');
const { saveDeck, saveCosmetics, readDeck } = await import('../server/decks-store.js');
const { printsOf, cachedPrintArt, compactPrint, frameStyleOf } = await import('../server/scryfall/prints.js');
const { readSleeve, saveSleeve, readPlaymat, savePlaymat, readArt, saveArt } = await import('../server/profiles-store.js');
const { saveMatPicture, matPictures, matFile } = await import('../server/playmat-pictures.js');
const { saveBackPicture, backPictures, backFile, dropBackPictures, BACKS_KEPT } = await import('../server/back-pictures.js');
const { matArt } = await import('../server/sharp-art.js');
const db = fixtureDb();
const bolt = db.named('Lightning Bolt').id;
const P1 = '11111111-1111-1111-1111-111111111111', P2 = '22222222-2222-2222-2222-222222222222';

test('a deck keeps a known sleeve and art map of ids; anything else is dropped', () => {
  const d = cleanDeck({ name: 'x', main: [], cosmetics: { sleeve: 'azure', art: { [bolt]: P1, junk: P2, [P2]: 'nope' } } });
  assert.deepEqual(d.cosmetics, { sleeve: 'azure', art: { [bolt]: P1 } });
  assert.equal(cleanDeck({ name: 'x', main: [], cosmetics: { sleeve: 'hotdog' } }).cosmetics, undefined);
});

test('changing looks keeps the version (approval stands); editing the list keeps the looks', () => {
  const d = saveDeck({ name: 'Burn', main: [{ card: bolt, qty: 4 }] }, { owner: 'ann' });
  const looked = saveCosmetics(d.id, { sleeve: 'ember', art: { [bolt]: P1 } }, { owner: 'ann' });
  assert.equal(looked.version, d.version);
  assert.throws(() => saveCosmetics(d.id, { sleeve: 'rose' }, { owner: 'bob' }), /owner/);
  const edited = saveDeck({ name: 'Burn', main: [{ card: bolt, qty: 3 }] }, { id: d.id, owner: 'ann' });
  assert.equal(edited.version, d.version + 1);
  assert.deepEqual(readDeck(d.id).cosmetics, { sleeve: 'ember', art: { [bolt]: P1 } });
});

test('a default sleeve per player', () => {
  assert.equal(readSleeve('ann'), null);
  assert.equal(saveSleeve('ann', 'royal'), 'royal');
  assert.equal(readSleeve('ann'), 'royal');
  assert.equal(saveSleeve('ann', 'bogus'), null);
});

const MADE = { design: 'waves', a: '102030', b: 'ffeedd', m: 'c0a060', finish: 'foil', plate: 'disc', logo: 'i:star', ink: 'trim', size: 40, y: 55, pic: '' };
test('a back of your own is one string: what it says comes back, and a deck keeps it', () => {
  const id = makeBack(MADE);
  assert.deepEqual(parseBack(id), MADE);
  assert.equal(cleanDeck({ name: 'x', main: [], cosmetics: { sleeve: id } }).cosmetics.sleeve, id);
  assert.equal(saveSleeve('ann', id), id);
  assert.equal(readSleeve('ann'), id);
  saveSleeve('ann', null);
  const good = [{ logo: 'm:W' }, { logo: 's:acr' }, { logo: 'u:ann-0123456789ab', ink: 'own' }, { ink: 'ff0000' }, { logo: '' }, { design: 'picture', pic: `art:${bolt}/${P1}@30` }, { design: 'picture', pic: 'up:ann-0123456789ab' }];
  for (const x of good) assert.ok(sleeveOk(makeBack({ ...MADE, ...x })), JSON.stringify(x));
  const bad = [{ design: 'nope' }, { a: 'red' }, { b: '#ffffff' }, { m: '"><b>' }, { finish: 'x' }, { plate: 'x' }, { logo: 'u:../../etc' }, { logo: 'i:<b>' }, { ink: 'x' }, { size: 101 }, { y: -1 }, { size: 'NaN' }, { pic: 'https://x' }, { pic: `art:${bolt}/${P1}@101` }, { pic: `art:${bolt}/${P1}\n` }];
  for (const x of bad) assert.equal(sleeveOk(makeBack({ ...MADE, ...x })), false, JSON.stringify(x));
  for (const x of [`${id}~`, id.slice(0, -4), `back~${'a'.repeat(300)}`, 7, null, { design: 'waves' }]) assert.equal(sleeveOk(x), false);
});

test('every ready-made back, design, palette and emblem draws', () => {
  assert.equal(new Set(SLEEVES.map((s) => s.id)).size, SLEEVES.length);
  // decks name these by id: none may go
  for (const id of ['oxblood', 'azure', 'verdant', 'obsidian', 'ivory', 'ember', 'aether', 'royal', 'storm', 'rose', 'prism', 'gilded', 'starfall', 'molten']) assert.ok(sleeveOk(id), id);
  assert.deepEqual(backOf('gone'), SLEEVES[0].back);
  for (const s of SLEEVES) assert.ok(parseBack(makeBack(s.back)), s.id);
  for (const d of DESIGNS) for (const [, a, b, m] of [[0, ...d.c], ...PALETTES]) {
    const svg = backSvg({ ...MADE, design: d.id, a, b, m });
    assert.doesNotMatch(svg, /NaN|undefined|Infinity/, d.id);
    assert.equal((svg.match(/<g\b/g) || []).length, (svg.match(/<\/g>/g) || []).length, d.id);
    const ids = [...svg.matchAll(/ id="([^"]+)"/g)].map((x) => x[1]);
    for (const [, ref] of svg.matchAll(/url\(#([^)]+)\)/g)) assert.ok(ids.includes(ref), `${d.id} uses #${ref}`);
  }
  for (const s of SLEEVES) if (s.back.logo) assert.ok(emblemSvg(s.back.logo.slice(2)), s.id);
  for (const n of Object.keys(MORE_EMBLEMS)) assert.ok(cleanSvg(emblemSvg(n)), n);
});

test('uploaded logos: the last few are kept, and any a back still shows; strangers never see one', async () => {
  const png = (r) => sharp({ create: { width: 40, height: 40, channels: 4, background: { r, g: 9, b: 9, alpha: 0.5 } } }).png().toBuffer();
  const first = await saveBackPicture('ann', await png(1), { dataDir: data });
  assert.ok((await sharp(backFile(`${first}.webp`, data)).metadata()).hasAlpha, 'see-through stays see-through');
  const second = await saveBackPicture('ann', await png(5), { dataDir: data });
  for (const [i, n] of [first, second].entries()) fs.utimesSync(backFile(`${n}.webp`, data), i + 1, i + 1);
  const id = makeBack({ ...MADE, logo: `u:${first}`, design: 'picture', pic: `up:${first}@20` });
  for (let i = 1; i <= BACKS_KEPT; i++) await saveBackPicture('ann', await png(5 + i * 15), { dataDir: data, sleeves: () => [undefined, null, 'azure', id] });
  assert.ok(backPictures('ann', { dataDir: data }).includes(first), 'in use');
  assert.equal(backFile(`${second}.webp`, data), null, 'old, and on no back');
  assert.equal(backFile('../accounts.json', data), null);
  await assert.rejects(saveBackPicture('ann', Buffer.from('<svg onload=x>'), { dataDir: data }), /PNG, JPEG or WebP/);
  assert.deepEqual(uploadsIn(id), [first, first]);
  const plain = withoutUploads(id);
  assert.deepEqual(uploadsIn(plain), []);
  assert.deepEqual(parseBack(plain), { ...MADE, design: 'plain', logo: '', pic: '' });
  for (const same of ['azure', makeBack(MADE), undefined]) assert.equal(withoutUploads(same), same);
  dropBackPictures('ann', { dataDir: data });
  assert.deepEqual(backPictures('ann', { dataDir: data }), []);
});

test('card art is per player, for every deck: set, change, clear', () => {
  assert.deepEqual(readArt('cat'), {});
  assert.deepEqual(saveArt('cat', bolt, P1), { [bolt]: P1 });
  assert.deepEqual(saveArt('cat', bolt, P2), { [bolt]: P2 });
  assert.deepEqual(saveArt('cat', bolt, null), {});
  assert.equal(saveArt('cat', 'not-a-card', P1), null);
});

test('printings: compacted, cached, and only listed art is fetched', async () => {
  assert.equal(frameStyleOf({ border_color: 'borderless' }), 'borderless');
  assert.equal(frameStyleOf({ frame_effects: ['showcase'], border_color: 'black' }), 'showcase');
  const page = { data: [
    { id: P1, set: 'sld', set_name: 'Secret Lair', collector_number: '1', released_at: '2024-01-01', artist: 'A', border_color: 'borderless', image_uris: { art_crop: `https://cards.scryfall.io/art_crop/${P1}.jpg` } },
    { id: P2, set: 'lea', set_name: 'Alpha', collector_number: '2', released_at: '1993-08-05', artist: 'B', frame: '1993', border_color: 'black', image_uris: { art_crop: `https://cards.scryfall.io/art_crop/${P2}.jpg` } },
    { id: 'x', layout: 'art_series', image_uris: { art_crop: 'https://cards.scryfall.io/x.jpg' } },
  ], has_more: false };
  let calls = 0;
  const fetchFn = async (url) => {
    calls++;
    if (url.includes('/cards/search')) return { ok: true, status: 200, json: async () => page };
    return new Response('jpegbytes', { status: 200 });
  };
  const ps = await printsOf(data, bolt, { fetchFn });
  assert.deepEqual(ps.map((p) => [p.id, p.style]), [[P1, 'borderless'], [P2, 'retro']]);
  await printsOf(data, bolt, { fetchFn });
  assert.equal(calls, 1, 'cached');
  const file = await cachedPrintArt(data, `${bolt}/${P1}.jpg`, { fetchFn });
  assert.equal(fs.readFileSync(file, 'utf8'), 'jpegbytes');
  assert.equal(await cachedPrintArt(data, `${bolt}/33333333-3333-3333-3333-333333333333.jpg`, { fetchFn }), null, 'not a listed printing');
  assert.equal(await cachedPrintArt(data, '../etc/passwd', { fetchFn }), null);
  assert.equal(compactPrint({ id: P1 }), null, 'no art, no entry');
});

test('a playmat per player; the bare table is no choice', () => {
  assert.equal(savePlaymat('ann', 'tide'), 'tide');
  assert.equal(readPlaymat('ann'), 'tide');
  assert.equal(savePlaymat('ann', 'none'), null);
  assert.equal(savePlaymat('ann', '"><b>'), null);
});

test('a playmat can be a card’s art or your own picture, never someone else’s or a made-up address', async () => {
  const art = `art:${bolt}/${P1}`;
  assert.equal(savePlaymat('ann', art), art);
  assert.equal(savePlaymat('ann', `${art}@30`), `${art}@30`);
  assert.deepEqual(matPicture(`${art}@30`), { url: `/art/p/${bolt}/${P1}.jpg`, big: `/art/m/${bolt}/${P1}.webp`, y: 30, art: `${bolt}/${P1}`, own: null });
  assert.equal(matPicture(art).y, 50, 'the middle unless it says');
  assert.equal(matAt(`${art}@30`, 140), `${art}@100`);
  for (const bad of [`${art}@101`, 'art:x/y', `art:${bolt}/${P1}"); x`, 'pic:../../etc', `${art}\n`]) assert.equal(savePlaymat('ann', bad), null, bad);
  const png = (r) => sharp({ create: { width: 2600, height: 900, channels: 3, background: { r, g: 90, b: 60 } } }).png().toBuffer();
  const mine = await saveMatPicture('ann', await png(10), { dataDir: data });
  assert.equal(savePlaymat('ann', mine), mine);
  assert.equal(savePlaymat('bob', mine), null, 'it is ann’s');
  assert.equal((await sharp(matFile(`${mine.slice(4)}.webp`, data)).metadata()).width, 2000);
  assert.equal(matFile('../accounts.json', data), null);
  for (const r of [60, 110, 160]) await saveMatPicture('ann', await png(r), { dataDir: data });
  assert.equal(matPictures('ann', { dataDir: data }).length, 3, 'the last three are kept');
  assert.deepEqual(matPictures('an', { dataDir: data }), []);
  await assert.rejects(saveMatPicture('ann', Buffer.from('<svg onload=x>'), { dataDir: data }), /PNG, JPEG or WebP/);
});

test('card art on a playmat is redrawn big, once; without the upscaler it is Scryfall’s own', async () => {
  const dir = tempDir('sharp-art'), Q = ['a', 'b', 'c'].map((x) => P1.slice(0, -1) + x), at = (id) => `${bolt}/${id}.webp`;
  const put = (f, body) => { fs.mkdirSync(`${dir}/${f}`.replace(/\/[^/]*$/, ''), { recursive: true }); fs.writeFileSync(`${dir}/${f}`, body); };
  put(`scryfall/prints/${bolt}.json`, JSON.stringify({ prints: Q.map((id) => ({ id, art: 'https://cards.scryfall.io/art_crop/x.jpg' })) }));
  for (const id of Q) put(`art/prints/${id}.jpg`, await sharp({ create: { width: 626, height: 457, channels: 3, background: '#357' } }).jpeg().toBuffer());
  let runs = 0, now = 0, most = 0;
  const upscale = async (from, to) => { runs++; most = Math.max(most, ++now); await sharp(from).resize({ width: 2504 }).png().toFile(to); now--; };
  const [a, again, b] = await Promise.all([matArt(dir, at(Q[0]), { upscale }), matArt(dir, at(Q[0]), { upscale }), matArt(dir, at(Q[1]), { upscale })]);
  assert.ok(a.sharp && again.sharp && b.sharp);
  assert.equal((await sharp(a.file).metadata()).width, 2400);
  await matArt(dir, at(Q[0]), { upscale });
  assert.deepEqual([runs, most], [2, 1], 'once a picture, one at a time');
  const failed = await matArt(dir, at(Q[2]), { upscale: async () => { throw new Error('no graphics card'); } });
  assert.deepEqual(failed, { file: `${dir}/art/prints/${Q[2]}.jpg`, sharp: false });
  assert.ok((await matArt(dir, at(Q[2]), { upscale })).sharp, 'and it is tried again');
  assert.equal(fs.readdirSync(`${dir}/art/mats`).length, 3, 'nothing half-made is left');
  for (const bad of [at(P2), '../../accounts.json', `${bolt}/${Q[0]}.jpg`]) assert.equal(await matArt(dir, bad, { upscale }), null, bad);
  const look = `art:${bolt}/${Q[0]}`;
  assert.match(matLook(look, { big: true }).style, /--pm-pic: url\("\/art\/p\/.*--pm-big: url\("\/art\/m\//);
  assert.doesNotMatch(matLook(look).style, /pm-big/, 'the picker’s many tiles never ask for it');
});

test('in game: the sleeve shows for everyone, chosen art only on cards the viewer can see', () => {
  const T = table({ 'Lightning Bolt': 20 });
  const { g, a, b } = T.playing();
  g.playerById(a.id).sleeve = 'azure';
  g.playerById(a.id).playmat = 'forge';
  g.playerById(a.id).art = { [T.db.named('Lightning Bolt').id]: P1 };
  const hand = T.zone(g, a.id, 'hand')[0];
  assert.equal(g.stateFor(a.id).objects[hand].art, P1, 'mine: I see my art');
  assert.equal(g.stateFor(b.id).objects[hand]?.art, undefined, 'theirs: a hidden card says nothing');
  assert.equal(g.stateFor(b.id).players.find((p) => p.id === a.id).sleeve, 'azure');
  assert.equal(g.stateFor(b.id).players.find((p) => p.id === a.id).playmat, 'forge');
});
