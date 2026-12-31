// Custom sets (server/sets-store.js): reading set.json, and its cards in search, decks, the drafter and a game.
import './seed.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';
import { buildIndex, paths } from '../server/scryfall/index.js';
import { CardDB, publicCard } from '../server/scryfall/cards.js';
import { cleanSet, cleanCard, cleanCost, manaValue, SetError } from '../server/sets-store.js';
import { cleanSvg } from '../server/svg-clean.js';
import { SET_ICONS, setIconSvg } from '../public/set-icons.js';
import { checkDeck, cleanDeck } from '../server/decks/format.js';
import { parseDeckText, resolveDeck } from '../server/decks/text.js';
import { scriptStatus } from '../server/cards/status.js';
import { Game, MODES } from '../server/game/engine.js';
import { characteristics } from '../server/game/layers.js';
import { findTerm, setCustomTerms, TERM_PATTERN } from '../public/glossary-data.js';
import { oracleFixture, tempDir, signUp, befriend, freePort } from './helpers.js';

const CARDS = [
  { id: 'padawan', name: 'Eager Padawan', cost: 'w', type: 'Creature - Human Jedi', pt: '2/1', text: 'Vigilance, ward {1}', art: 'padawan.webp', version: 3 },
  { id: 'duel', name: 'Lightsaber Duel', cost: '{1}{R}{W}', type: 'Instant', text: 'Lightsaber Duel deals 3 damage to any target.', rarity: 'uncommon' },
  { id: 'temple', name: 'Jedi Temple', type: 'Land', text: '{T}: Add {U} or {W}.' },
  { id: 'council', name: 'Council Vote', cost: '{2}{U}', type: 'Sorcery', text: 'Each player hums the theme, then votes on who hummed best.' },
];
const SET = { schema: 1, id: 'star-wars', name: 'Star Wars', owner: 'bo', icon: 'icon.svg', accent: '#D4A017', keywords: [{ name: 'Force', param: 'N', glossary: 'This gets +N/+N while you control another Jedi.' }], cards: CARDS };
function dataWith(sets) {
  const dir = tempDir('sets');
  fs.mkdirSync(paths(dir).dir, { recursive: true });
  fs.writeFileSync(paths(dir).index, JSON.stringify(buildIndex(oracleFixture())));
  for (const [id, s] of Object.entries(sets)) { fs.mkdirSync(path.join(dir, 'sets', id), { recursive: true }); fs.writeFileSync(path.join(dir, 'sets', id, 'set.json'), typeof s === 'string' ? s : JSON.stringify(s)); }
  return dir;
}
const load = (sets) => CardDB.load(dataWith(sets));

test('mana costs are tidied, and nonsense is refused', () => {
  assert.equal(cleanCost('2ww'), '{2}{W}{W}');
  assert.equal(cleanCost('{x}{w/u}{g/p}{2/r}'), '{X}{W/U}{G/P}{2/R}');
  assert.equal(cleanCost(''), '');
  assert.equal(manaValue('{X}{2}{W}{W/U}{2/R}'), 6);
  for (const bad of ['{Q}', 'two', '{W', '<b>']) assert.throws(() => cleanCost(bad), SetError, bad);
});

test('a card without what its type needs is left out and named; the rest of the set loads', () => {
  const { set, problems } = cleanSet({ ...SET, cards: [...CARDS, { id: 'x', name: 'No Power', type: 'Creature — Jedi' }, { id: 'Bad Id', name: 'Bad', type: 'Instant' }, { id: 'duel', name: 'Again', type: 'Instant' },
    { id: 'esc', name: 'Escape', type: 'Instant', art: '../../secret.key' }] });
  assert.deepEqual(set.cards.map((c) => c.id), CARDS.map((c) => c.id));
  assert.equal(problems.length, 4);
  assert.match(problems[0], /No Power.*power and toughness/);
  assert.equal(set.cards[0].type, 'Creature — Human Jedi');
  assert.throws(() => cleanCard({ id: 'a', name: 'A', type: 'Jedi' }), /card type/);
});

test('a broken set never stops the others, and says why', () => {
  const db = load({ 'star-wars': SET, broken: '{ nope', other: { ...SET, id: 'not-other' } });
  assert.deepEqual(db.sets.map((s) => s.id), ['star-wars']);
  assert.deepEqual(db.setProblems.map((p) => p.set).sort(), ['broken', 'other']);
});

test("a real card's name and a real set's code are taken", () => {
  const db = load({ 'star-wars': { ...SET, cards: [...CARDS, { id: 'bolt', name: 'Lightning Bolt', cost: 'R', type: 'Instant' }] }, lea: { ...SET, id: 'lea' } });
  const real = db.real.find((c) => c.name === 'Lightning Bolt');
  assert.equal(db.named('Lightning Bolt'), real);
  assert.equal(db.get('star-wars/bolt'), null);
  assert.ok(db.setProblems.some((p) => /Lightning Bolt is also the name of a real card/.test(p.text)));
});

test('custom cards are found by search and carry what the table needs', () => {
  const db = load({ 'star-wars': SET });
  const p = db.get('star-wars/padawan');
  assert.deepEqual([p.cost, p.mv, p.colors, p.identity, p.pt], ['{W}', 1, ['W'], ['W'], ['2', '1']]);
  assert.match(p.customArt, /^\/sets\/star-wars\/padawan\.webp\?v=/);
  assert.deepEqual(db.get('star-wars/temple').produces, ['W', 'U']);
  assert.deepEqual(db.get('star-wars/temple').identity, ['W', 'U']);
  const names = (q) => db.search(q).map((c) => c.name).sort();
  assert.deepEqual(names('is:custom'), CARDS.map((c) => c.name).sort());
  assert.deepEqual(names('set:star-wars t:creature'), ['Eager Padawan']);
  assert.deepEqual(names('set:"star wars" c:r'), ['Lightsaber Duel']);
  assert.ok(names('padawan f:commander').includes('Eager Padawan'));
});

test('a deck list names custom cards, and the copy limits hold for them', () => {
  const db = load({ 'star-wars': SET });
  const r = resolveDeck(parseDeckText('5 Eager Padawan\n55 Plains'), db);
  assert.deepEqual(r.unknown, []);
  assert.equal(r.main[0].card, 'star-wars/padawan');
  const deck = cleanDeck({ name: 'Jedi', main: r.main });
  assert.deepEqual(checkDeck(deck, MODES['1v1'], db).errors, ['Eager Padawan: 5 copies (at most 4)']);
});

test('text the drafter reads runs by itself, the rest is played by hand, and an edit is read afresh', () => {
  const db = load({ 'star-wars': SET });
  assert.equal(scriptStatus(db.get('star-wars/duel')), 'full');
  assert.equal(scriptStatus(db.get('star-wars/padawan')), 'full');
  assert.equal(scriptStatus(db.get('star-wars/council')), 'manual');
  const edited = load({ 'star-wars': { ...SET, cards: CARDS.map((c) => (c.id === 'duel' ? { ...c, text: 'Each player hums.' } : c)) } });
  assert.equal(scriptStatus(edited.get('star-wars/duel')), 'manual');
});

test('a game with custom cards: a land taps for a creature, and the table gets their art', () => {
  const db = load({ 'star-wars': SET });
  const g = new Game('CUST', { db }), byPid = {};
  g.setOption('mode', '1v1');
  const main = [{ card: 'star-wars/temple', qty: 30 }, { card: 'star-wars/padawan', qty: 30 }];
  for (const n of ['Ann', 'Bo']) { const p = g.addPlayer(n, { account: n }); byPid[p.id] = { id: `d${n}`, name: 'Jedi', format: 'constructed', main, sideboard: [] }; g.chooseDeck(p.id, byPid[p.id]); g.setReady(p.id, true); }
  g.start(byPid);
  for (const p of g.players) g.act(p.id, { type: 'keep' });
  const a = g.turn.active;
  const mine = () => [...g.objects.values()].filter((o) => o.owner === a);
  const hand = (card) => { // from the hand, or the library the sandbox way
    const has = mine().find((o) => o.zone === 'hand' && o.card === card);
    if (has) return has.uid;
    const lib = mine().filter((o) => o.zone === 'library');
    g.act(a, { type: 'peek', n: lib.length }); g.act(a, { type: 'peekDone', hand: [lib.find((o) => o.card === card).uid] });
    return mine().find((o) => o.zone === 'hand' && o.card === card).uid;
  };
  g.act(a, { type: 'move', uid: hand('star-wars/temple'), to: 'battlefield' });
  g.act(a, { type: 'cast', uid: hand('star-wars/padawan'), to: 'battlefield' });
  assert.equal(mine().find((o) => o.card === 'star-wars/temple' && o.zone === 'battlefield').tapped, true, 'the Temple paid {W}');
  assert.match(g.stateFor(a).cards['star-wars/padawan'].customArt, /padawan\.webp/);
});

test("a set's keywords open in the glossary, but never replace a real term", () => {
  setCustomTerms([{ id: 'star-wars', name: 'Star Wars', keywords: [...SET.keywords, { name: 'Flying', glossary: 'No.' }] }]);
  assert.equal(findTerm('Force').set, 'star-wars');
  assert.equal(findTerm('flying').set, undefined);
  assert.equal([...'Force 2 and flying'.matchAll(TERM_PATTERN)].length, 2);
  setCustomTerms([]);
  assert.equal(findTerm('Force'), null);
});

test("a set's own keywords play as what they say, and its types count on every card", () => {
  const cards = [
    { id: 'knight', name: 'Temple Knight', cost: 'w', type: 'Creature — Human Jedi', pt: '1/1', text: 'Flying, Force 2 (May it be with you.)' },
    { id: 'twin', name: 'Temple Twin', cost: 'w', type: 'Creature — Human Jedi', pt: '1/1', text: 'Force' },
    { id: 'droid', name: 'Tin Droid', cost: '1', type: 'Artifact Creature — Droid', pt: '1/1', text: 'Salute' },
    { id: 'emp', name: 'Ion Pulse', cost: 'b', type: 'Instant', text: 'Destroy target Droid.' },
    { id: 'bird', name: 'Real Bird', cost: 'u', type: 'Creature — Bird', pt: '1/1', text: 'Flying' },
  ];
  const keywords = [...SET.keywords, { name: 'Salute', glossary: 'Everyone stands up.' }, { name: 'Flying', glossary: 'This creature gets +9/+9.' }];
  const dir = dataWith({ 'star-wars': { ...SET, keywords, cards } }), db = CardDB.load(dir);
  const at = (id) => db.get(`star-wars/${id}`), status = (id) => publicCard(at(id)).status;
  assert.deepEqual(['knight', 'twin', 'droid', 'emp', 'bird'].map(status), ['full', 'manual', 'manual', 'full', 'full'], 'a number left out, or words the table can\'t read, stay by hand');
  assert.equal(at('knight').text, 'Flying\nThis creature gets +2/+2 as long as you control another Jedi.');
  assert.equal(publicCard(at('knight')).text, cards[0].text, 'the card says what was written');
  const g = new Game('KEYW', { db }), byPid = {}, main = ['knight', 'twin'].map((c) => ({ card: `star-wars/${c}`, qty: 30 }));
  g.setOption('mode', '1v1');
  for (const n of ['Ann', 'Bo']) { const p = g.addPlayer(n, { account: n }); byPid[p.id] = { id: `d${n}`, name: 'Jedi', format: 'constructed', main, sideboard: [] }; g.chooseDeck(p.id, byPid[p.id]); g.setReady(p.id, true); }
  g.start(byPid);
  for (const p of g.players) g.act(p.id, { type: 'keep' });
  const a = g.turn.active;
  const put = (card) => { const o = [...g.objects.values()].find((x) => x.owner === a && x.zone === 'library' && x.card === card); g.act(a, { type: 'peek', n: 60 }); g.act(a, { type: 'peekDone', hand: [o.uid] }); const u = [...g.objects.values()].find((x) => x.owner === a && x.zone === 'hand' && x.card === card).uid; g.act(a, { type: 'move', uid: u, to: 'battlefield', free: true }); return [...g.objects.values()].find((x) => x.owner === a && x.zone === 'battlefield' && x.card === card).uid; };
  const size = (u) => { const c = characteristics(g, g.objects.get(u)); return [c.power, c.toughness]; };
  const one = put('star-wars/knight');
  assert.deepEqual(size(one), [1, 1]);
  put('star-wars/twin');
  assert.deepEqual(size(one), [3, 3], 'another Jedi');
  assert.equal(g.stateFor(a).cards['star-wars/knight'].text, cards[0].text);
  const rev = at('knight').custom.rev;
  fs.writeFileSync(path.join(dir, 'sets/star-wars/set.json'), JSON.stringify({ ...SET, keywords: [{ ...SET.keywords[0], glossary: 'This gets +N/+0.' }], cards }));
  assert.notEqual(db.reloadSets(dir).get('star-wars/knight').custom.rev, rev, 'a keyword changed: its cards are read again');
});

// ---------- over HTTP ----------
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
let proc, BASE, DATA, cookie, other;
before(async () => {
  const dir = dataWith({ 'star-wars': SET }), PORT = await freePort();
  fs.writeFileSync(path.join(dir, 'sets/star-wars/padawan.webp'), 'art');
  fs.writeFileSync(path.join(dir, 'sets/star-wars/icon.svg'), '<svg xmlns="http://www.w3.org/2000/svg"/>');
  BASE = `http://127.0.0.1:${PORT}`;
  const cfg = path.join(dir, 'config.json');
  fs.writeFileSync(cfg, JSON.stringify({ hosts: ['bo'], scryfall: { autoRefresh: false } }));
  DATA = dir;
  proc = spawn(process.execPath, [path.join(ROOT, 'server/index.js')], { env: { ...process.env, MTG_CONFIG: cfg, MTG_DATA: dir, LIBRARY_SYNC: '0', PORT: String(PORT), HOST: '127.0.0.1' } });
  await new Promise((resolve, reject) => { proc.stdout.on('data', (d) => { if (String(d).includes('listening')) resolve(); }); proc.on('exit', (c) => reject(new Error(`server exited ${c}`))); });
  cookie = await signUp(BASE, 'bo'); other = await signUp(BASE, 'cy');
  await befriend(BASE, { bo: cookie, cy: other });
});
after(() => proc?.kill());
const get = (p) => fetch(`${BASE}${p}`, { headers: { cookie } });

test('the server lists sets and serves their cards, art and icon, and nothing else in the folder', async () => {
  const { sets, problems } = await (await get('/api/sets')).json();
  assert.deepEqual([sets[0].id, sets[0].cards, sets[0].accent, problems], ['star-wars', 4, '#d4a017', []]);
  const { cards } = await (await get('/api/cards?q=padawan')).json();
  assert.equal(cards[0].id, 'star-wars/padawan');
  assert.equal((await (await get(`/api/cards/${encodeURIComponent('star-wars/padawan')}`)).json()).name, 'Eager Padawan');
  const art = await get(cards[0].customArt);
  assert.equal(await art.text(), 'art');
  assert.match(art.headers.get('content-security-policy'), /sandbox/);
  assert.equal(await (await get(`/art/${encodeURIComponent('star-wars/padawan')}.jpg`)).text(), 'art', 'thumbnails ask here');
  assert.equal((await get(`/art/${encodeURIComponent('star-wars/duel')}.jpg`)).status, 404, 'no art');
  assert.match(await (await get(`/sets/star-wars/${cards[0].custom.icon}`)).text(), /<svg/);
  for (const p of ['/sets/star-wars/set.json', '/sets/star-wars/..%2f..%2fconfig.json', '/sets/star-wars/%2e%2e/%2e%2e/config.json']) assert.notEqual((await get(p)).status, 200, p);
});

test("a custom card's test game: a dropped connection can come back to it, leaving takes the table away", async () => {
  const open = async () => {
    const ws = new WebSocket(BASE.replace('http', 'ws'), { headers: { cookie } });
    await new Promise((r, j) => { ws.on('open', r); ws.on('error', j); });
    const ask = (msg, type) => new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`no ${type}`)), 4000);
      const on = (m) => { const d = JSON.parse(m); if (d.type === type) { clearTimeout(timer); ws.off('message', on); resolve(d); } };
      ws.on('message', on); ws.send(JSON.stringify(msg));
    });
    return { ws, ask };
  };
  const listed = async (code) => (await (await get('/api/games')).json()).some((g) => g.code === code);
  const a = await open();
  const { code, token } = await a.ask({ type: 'practice', card: 'star-wars/padawan' }, 'joined');
  assert.ok(await listed(code));
  a.ws.close(); await new Promise((r) => a.ws.on('close', r));
  const b = await open();
  assert.equal((await b.ask({ type: 'join', code, token }, 'joined')).code, code, 'a refresh keeps the game');
  b.ws.send(JSON.stringify({ type: 'leave' }));
  assert.equal((await b.ask({ type: 'join', code, token }, 'error')).gone, code);
  assert.equal(await listed(code), false);
  assert.ok(!fs.existsSync(path.join(DATA, 'games', `${code}.json`)), 'no save left');
  b.ws.close();
});

// ---------- the card editor ----------
const call = async (method, p, body, as = cookie) => {
  const raw = Buffer.isBuffer(body);
  const r = await fetch(`${BASE}/api/sets${p}`, { method, headers: { cookie: as, ...(!raw && { 'content-type': 'application/json' }) }, body: raw ? body : body && JSON.stringify(body) });
  return { status: r.status, ...(await r.json()) };
};
const FALCON = { name: 'Old Freighter', cost: '3', type: 'Artifact — Vehicle', pt: '4/4', text: 'Flying\nCrew 2\nWhen this vehicle leaves, everyone cheers loudly.' };

test('the editor: make a set, a card and its keyword; only the owner may change them', async () => {
  const set = await call('POST', '', { name: 'Space Junk!', accent: '#336699' });
  assert.deepEqual([set.status, set.id, set.owner, set.mine], [201, 'space-junk', 'bo', true]);
  assert.equal((await call('POST', '', { name: 'Space Junk' })).id, 'space-junk-2', 'a second of the name gets its own id');
  const made = await call('POST', '/space-junk/cards', { card: FALCON });
  assert.deepEqual([made.status, made.saved, made.view[0].cost, made.view[0].id], [201, 'old-freighter', '{3}', 'space-junk/old-freighter']);
  assert.ok((await (await get('/api/cards?q=freighter')).json()).cards.length, 'in search at once');
  const same = await call('PUT', '/space-junk/cards/old-freighter', { card: { ...FALCON, version: 9, id: 'x' } });
  assert.equal(same.cards[0].version, 1, 'nothing changed');
  const renamed = await call('PUT', '/space-junk/cards/old-freighter', { card: { ...FALCON, name: 'Older Freighter' } });
  assert.deepEqual([renamed.cards[0].id, renamed.cards[0].name, renamed.cards[0].version], ['old-freighter', 'Older Freighter', 2]);
  assert.deepEqual((await call('PUT', '/space-junk', { keywords: [{ name: 'Hyperdrive', glossary: 'It may attack the turn it arrives.' }] })).keywords.map((k) => k.name), ['Hyperdrive']);
  assert.equal((await call('PUT', '/space-junk', { keywords: [{ name: 'Empty', glossary: '' }] })).status, 400);
  for (const [m, p, b] of [['PUT', '/space-junk', { name: 'Mine' }], ['DELETE', '/space-junk'], ['POST', '/space-junk/cards', { card: FALCON }], ['PUT', '/space-junk/cards/old-freighter', { card: FALCON }], ['DELETE', '/space-junk/cards/old-freighter'], ['PUT', '/space-junk/icon', { builtIn: 'star' }], ['DELETE', '/space-junk/art/old-freighter']]) assert.equal((await call(m, p, b, other)).status, 403, `${m} ${p}`);
  assert.equal((await call('GET', '/space-junk', null, other)).mine, false);
});

test('the editor: names must be new, and a preview says which lines run', async () => {
  assert.match((await call('POST', '/space-junk/cards', { card: { name: 'Lightning Bolt', cost: 'R', type: 'Instant' } })).error, /real card/);
  assert.match((await call('POST', '/space-junk/cards', { card: { name: 'eager padawan', cost: 'R', type: 'Instant' } })).error, /Star Wars already has/);
  const p = await call('POST', '/space-junk/preview', { card: FALCON });
  assert.deepEqual([p.error, p.card.status, p.lines.map((l) => l.auto)], [null, 'partial', [true, true, false]]);
  // keywords and mana abilities run even where nothing else on the card does, or another line mentions them
  const k = await call('POST', '/space-junk/preview', { card: { name: 'Test Squire', cost: '1W', type: 'Creature — Human Knight', pt: '2/2', text: 'Vigilance\n{T}: Add {W}.\nEveryone with vigilance waves.' } });
  assert.deepEqual([k.card.status, k.lines.map((l) => l.auto)], ['manual', [true, true, false]]);
  assert.match((await call('POST', '/space-junk/preview', { card: { ...FALCON, pt: '' } })).error, /power and toughness/);
  assert.equal((await call('GET', '/space-junk')).cards.length, 1, 'nothing saved');
});

test('the editor: a card or set in a deck can\'t be deleted', async () => {
  const r = await fetch(`${BASE}/api/decks`, { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify({ name: 'Junkers', main: [{ card: 'space-junk/old-freighter', qty: 4 }] }) });
  assert.equal(r.status, 201);
  assert.match((await call('DELETE', '/space-junk/cards/old-freighter')).error, /Junkers/);
  assert.equal((await call('DELETE', '/space-junk')).status, 409);
  assert.equal((await call('DELETE', '/space-junk-2')).ok, true);
  assert.equal(fs.existsSync(path.join(DATA, 'sets/space-junk-2')), false);
});

test('art is drawn again as WebP; anything that is not a picture is refused', async () => {
  const { default: sharp } = await import('sharp');
  const png = await sharp({ create: { width: 2000, height: 1000, channels: 3, background: '#336699' } }).withExif({ IFD0: { Copyright: 'SECRET-PLACE' } }).png().toBuffer();
  assert.ok(png.includes('SECRET-PLACE'));
  const r = await call('PUT', '/space-junk/art/old-freighter', png);
  assert.equal(r.status, 200);
  assert.match(r.cards[0].art, /^old-freighter-[0-9a-f]{8}\.webp$/);
  const kept = Buffer.from(await (await get(r.view[0].customArt)).arrayBuffer()), info = await sharp(kept).metadata();
  assert.deepEqual([info.format, info.width], ['webp', 1400]);
  assert.ok(!kept.includes('SECRET-PLACE'), 'camera data is gone');
  const before = fs.readdirSync(path.join(DATA, 'sets/space-junk')).length;
  for (const bad of ['<svg xmlns="http://www.w3.org/2000/svg"><script>1</script></svg>', 'GIF89a......', '<html>', '']) assert.equal((await call('PUT', '/space-junk/art/old-freighter', Buffer.from(bad))).status, 400, bad);
  assert.equal((await call('PUT', '/space-junk/art/old-freighter', Buffer.concat([png.subarray(0, 60), Buffer.alloc(200)]))).status, 400, 'a broken PNG');
  assert.equal(fs.readdirSync(path.join(DATA, 'sets/space-junk')).length, before);
  assert.equal((await call('DELETE', '/space-junk/art/old-freighter')).cards[0].art, null);
});

test('set icons: built in, or an SVG with only its shapes kept', async () => {
  for (const name of SET_ICONS) assert.equal(cleanSvg(setIconSvg(name)).match(/<path/g).length, 1, name);
  const nasty = `<?xml version="1.0"?><!DOCTYPE svg [<!ENTITY x "y">]><svg width="20" height="10" onload="alert(1)"><script>alert(2)</script><style>@import url(//x)</style>
    <a href="javascript:alert(3)"><circle r="9"/></a><g style="fill:#f00;behavior:url(x)" onclick="x"><path d="M0 0h5" fill="url(#a)" onmouseover="alert(4)"/></g><image href="//x"/><foreignObject><iframe src="//x"/></foreignObject><rect width="4" height="4" x="1&quot;"/></svg>`;
  assert.equal(cleanSvg(nasty), '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 10"><g><g fill="#f00"><path d="M0 0h5"/></g><rect width="4" height="4"/></g></svg>');
  assert.equal(cleanSvg('<svg viewBox="0 0 1 1"><script>x</script></svg>'), null);
  assert.equal(cleanSvg('hello'), null);
  const r = await call('PUT', '/space-junk/icon', { svg: nasty });
  assert.match(await (await get(`/sets/space-junk/${r.icon}`)).text(), /^<svg[^>]*><g><g fill="#f00">/);
  assert.match((await call('PUT', '/space-junk/icon', { builtIn: 'sword' })).icon, /^icon-/);
  assert.equal((await call('PUT', '/space-junk/icon', { builtIn: 'constructor' })).status, 400);
  assert.equal((await call('PUT', '/space-junk/icon', {})).icon, null);
});
