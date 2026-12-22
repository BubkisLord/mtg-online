// Custom sets (server/sets-store.js): reading set.json, and its cards in search, decks, the drafter and a game.
import './seed.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { buildIndex, paths } from '../server/scryfall/index.js';
import { CardDB } from '../server/scryfall/cards.js';
import { cleanSet, cleanCard, cleanCost, manaValue, SetError } from '../server/sets-store.js';
import { checkDeck, cleanDeck } from '../server/decks/format.js';
import { parseDeckText, resolveDeck } from '../server/decks/text.js';
import { scriptStatus } from '../server/cards/status.js';
import { Game, MODES } from '../server/game/engine.js';
import { findTerm, setCustomTerms, TERM_PATTERN } from '../public/glossary-data.js';
import { oracleFixture, tempDir, signUp, freePort } from './helpers.js';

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

// ---------- over HTTP ----------
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
let proc, BASE, cookie;
before(async () => {
  const dir = dataWith({ 'star-wars': SET }), PORT = await freePort();
  fs.writeFileSync(path.join(dir, 'sets/star-wars/padawan.webp'), 'art');
  fs.writeFileSync(path.join(dir, 'sets/star-wars/icon.svg'), '<svg xmlns="http://www.w3.org/2000/svg"/>');
  BASE = `http://127.0.0.1:${PORT}`;
  const cfg = path.join(dir, 'config.json');
  fs.writeFileSync(cfg, JSON.stringify({ hosts: ['bo'], scryfall: { autoRefresh: false } }));
  proc = spawn(process.execPath, [path.join(ROOT, 'server/index.js')], { env: { ...process.env, MTG_CONFIG: cfg, MTG_DATA: dir, LIBRARY_SYNC: '0', PORT: String(PORT), HOST: '127.0.0.1' } });
  await new Promise((resolve, reject) => { proc.stdout.on('data', (d) => { if (String(d).includes('listening')) resolve(); }); proc.on('exit', (c) => reject(new Error(`server exited ${c}`))); });
  cookie = await signUp(BASE, 'bo');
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
  assert.match(await (await get('/seticons/star-wars.svg')).text(), /<svg/);
  for (const p of ['/sets/star-wars/set.json', '/sets/star-wars/..%2f..%2fconfig.json', '/sets/star-wars/%2e%2e/%2e%2e/config.json']) assert.notEqual((await get(p)).status, 200, p);
});
