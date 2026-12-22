// The deck generator (server/decks/generate.js), its optional language model (generate-ai.js), and the routes to both.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { buildIndex, paths, compactCard, importScryfall, INDEX_SCHEMA } from '../server/scryfall/index.js';
import { CardDB } from '../server/scryfall/cards.js';
import { mulberry } from '../server/game/util.js';
import { MODES } from '../server/game/engine.js';
import { checkDeck } from '../server/decks/format.js';
import { scriptStatus } from '../server/cards/status.js';
import { generateDeck, readTheme } from '../server/decks/generate.js';
import { steer, tidy } from '../server/decks/generate-ai.js';
import { STYLES } from '../public/deck-themes.js';
import { FIXTURES, tempDir, signUp, freePort } from './helpers.js';

const real = new Map();
for (const f of fs.readdirSync(FIXTURES).filter((x) => x.endsWith('.json')).sort()) { const l = JSON.parse(fs.readFileSync(path.join(FIXTURES, f), 'utf8')); if (Array.isArray(l)) for (const c of l) if (c.oracle_id && !real.has(c.oracle_id)) real.set(c.oracle_id, c); }
const index = buildIndex([...real.values()]), db = new CardDB(index);
const id = (n) => db.named(n).id;
const rngOf = (seed) => { let s = seed; return () => { const [v, n] = mulberry(s); s = n; return v; }; };
const gen = (o, seed = 1, more = {}) => generateDeck(o, db, { rng: rngOf(seed), ...more });
const total = (l) => l.reduce((s, e) => s + e.qty, 0);
const card = (e) => db.get(e.card);
const qtyOf = (d, test) => total(d.main.filter((e) => test(card(e))));
const legal = (d) => checkDeck(d, MODES[d.format === 'commander' ? 'commander' : '1v1'], db);
const elf = (c) => /—.*\bElf\b/.test(c.type);

test('every style makes a legal deck in both formats, in the colours asked for', () => {
  for (const style of Object.keys(STYLES)) for (const format of ['constructed', 'commander']) {
    const d = gen({ style, format, colours: ['R', 'G'] }, 3), r = legal(d);
    assert.deepEqual([r.ok, r.errors, r.warnings], [true, [], []], `${style} ${format}`);
    assert.equal(total(d.main), format === 'commander' ? 99 : 60);
    assert.ok(d.main.every((e) => (card(e).identity || []).every((x) => ['R', 'G'].includes(x))));
    assert.equal(d.style, style);
    if (format === 'constructed') assert.equal(qtyOf(d, (c) => /\bLand\b/.test(c.type)), STYLES[style].lands, `${style} lands`);
  }
});

test('the styles differ: aggro is cheap creatures, control is answers, ramp makes mana', () => {
  const colours = ['W', 'U'], creatures = (d) => qtyOf(d, (c) => /\bCreature\b/.test(c.type));
  const aggro = gen({ style: 'aggro', colours }), control = gen({ style: 'control', colours });
  assert.ok(creatures(aggro) > creatures(control) + 8);
  assert.ok(qtyOf(control, (c) => /counter target/i.test(c.text || '')) >= 5);
  assert.ok(qtyOf(gen({ style: 'ramp', colours: ['G'] }), (c) => /add \{|search your library for .*land/i.test(c.text || '') && !/\bLand\b/.test(c.type)) >= 6);
});

test('a creature type scores higher but is never forced: plenty of Elves, and good cards that are not', () => {
  const plain = gen({ colours: ['G'], style: 'midrange' }, 5), d = gen({ colours: ['G'], style: 'midrange', themes: ['elves'] }, 5);
  assert.equal(d.theme.names[0], 'Elf');
  assert.ok(qtyOf(d, elf) > qtyOf(plain, elf), `${qtyOf(d, elf)} Elves against ${qtyOf(plain, elf)}`);
  assert.ok(qtyOf(d, (c) => !elf(c) && !/\bLand\b/.test(c.type)) >= 8, 'removal, card draw and the best of the rest are still there');
  assert.ok(qtyOf(d, (c) => /\bCreature\b/.test(c.type) && !elf(c)) > 0, 'some creatures are not Elves');
});

test('themes are read as people write them; one that fits nothing is reported and does no harm', () => {
  for (const [w, label] of [['elves', 'Elf'], ['Elf', 'Elf'], ['goblins', 'Goblin'], ['token', 'Tokens'], ['+1/+1 counters', '+1/+1 counters'], ['zombies', 'Zombie'], ['instants and sorceries', 'Instants and sorceries']]) assert.equal(readTheme(w, db).label, label, w);
  assert.ok(readTheme('gain control of', db).score(db.cards.find((c) => /gain control of/i.test(c.text || ''))) > 0, 'any phrase from the rules text works');
  const d = gen({ colours: ['R'], themes: ['xyzzy'] });
  assert.match(d.notes.join(), /No card you can use fits “xyzzy”/);
  assert.ok(legal(d).ok);
});

test('no colours: the theme picks them; a commander sets them; a surprise commander fits the colours', () => {
  assert.ok(gen({ themes: ['elves'] }).colours.includes('G'));
  const tatyova = db.cards.find((c) => /\bLegendary\b.*\bCreature\b/.test(c.type) && c.identity?.length === 2 && c.legal?.includes('commander'));
  const d = gen({ format: 'commander', commander: tatyova.id, colours: ['W'] });
  assert.equal(d.commander, tatyova.id);
  assert.deepEqual([...d.colours].sort(), [...tatyova.identity].sort());
  assert.ok(legal(d).ok);
  assert.throws(() => gen({ format: 'commander', commander: id('Lightning Bolt') }), /can’t be a commander/);
  assert.deepEqual(gen({ format: 'commander', colours: ['R'] }).colours, ['R']);
});

test('a 60-card deck gets no cards that need a commander', () => {
  for (let s = 0; s < 12; s++) assert.equal(qtyOf(gen({ colours: ['U', 'B'], style: 'control' }, s), (c) => /commander's color identity/.test(c.text || '')), 0);
});

test('reroll: locked cards stay in the same numbers, the rest changes, and it is still legal', () => {
  const first = gen({ colours: ['R'], style: 'aggro' }, 1), keep = first.main.filter((e) => !/\bLand\b/.test(card(e).type)).slice(0, 3).map(({ card: c, qty }) => ({ card: c, qty }));
  const again = gen({ colours: ['R'], style: 'aggro', keep, last: first.main.map((e) => e.card).filter((c) => !keep.some((k) => k.card === c)) }, 2);
  for (const k of keep) assert.equal(again.main.find((e) => e.card === k.card)?.qty, k.qty);
  const was = new Set(first.main.map((e) => e.card));
  assert.ok(again.main.filter((e) => !was.has(e.card)).length >= 4, 'several new cards');
  assert.ok(legal(again).ok);
  assert.throws(() => gen({ colours: ['R'], keep: [{ card: id('Mountain'), qty: 61 }] }), /locked more than 60/);
});

test('only cards I own: never more than they have; an empty or tiny collection says so', () => {
  const owned = Object.fromEntries(db.cards.filter((c) => c.identity?.join() === 'R' || !c.identity).map((c) => [c.id, 2]));
  const d = gen({ colours: ['R'], ownedOnly: true }, 1, { owned });
  assert.ok(d.main.every((e) => card(e).name === 'Mountain' || e.qty <= owned[e.card]));
  assert.ok(legal(d).ok);
  assert.throws(() => gen({ ownedOnly: true }, 1, { owned: {} }), /collection is empty/);
  assert.throws(() => gen({ colours: ['R'], ownedOnly: true }, 1, { owned: { [id('Lightning Bolt')]: 4 } }), /Only 4 cards fit/);
});

test('only automated cards; fine-tuning, favoured phrases, avoided ones and wanted cards all count', () => {
  assert.ok(gen({ colours: ['B', 'G'], autoOnly: true }).main.every((e) => scriptStatus(card(e)) === 'full'));
  const removal = (c) => /destroy target creature|damage to (any target|target creature)|exile target creature/i.test(c.text || '');
  const n = (lean) => qtyOf(gen({ colours: ['R'], lean: { removal: lean } }, 4), removal);
  assert.ok(n('more') > n('fewer'));
  const flies = (o) => qtyOf(gen({ colours: ['U'], ...o }, 4), (c) => /\bflying\b/i.test(c.text || ''));
  assert.ok(flies({ favour: ['flying'] }) > flies({ avoid: ['flying'] }));
  const wish = db.cards.find((c) => /\bCreature\b/.test(c.type) && c.identity?.join() === 'G' && c.mv === 3 && c.legal?.includes('legacy'));
  let hits = 0; for (let s = 0; s < 6; s++) hits += gen({ colours: ['G'], wants: [wish.name] }, s).main.some((e) => e.card === wish.id);
  assert.ok(hits >= 4, `${wish.name}: ${hits} of 6`);
});

test('junk options are ignored, not trusted', () => {
  assert.ok(legal(gen({ style: '__proto__', colours: ['X', 'R'], themes: { a: 1 }, lean: { removal: 'lots', nope: 'more' }, keep: [{ card: 'nope', qty: 4 }, null], wants: ['No Such Card'] })).ok);
  assert.ok(legal(gen(null)).ok);
});

test('card data keeps each card’s rank, a better one is preferred, and an older index is rebuilt', async () => {
  assert.equal(compactCard({ oracle_id: 'x', name: 'X', edhrec_rank: 12 }).rank, 12);
  const good = db.named('Hill Giant'), ranked = new CardDB({ cards: index.cards.map((c) => ({ ...c, rank: c.id === good.id ? 1 : 25000 })) });
  let had = 0; for (let s = 0; s < 6; s++) had += generateDeck({ colours: ['R'] }, ranked, { rng: rngOf(s) }).main.some((e) => e.card === good.id);
  assert.ok(had >= 5, `${had} of 6`);
  const dataDir = tempDir('old-index'), P = paths(dataDir);
  fs.mkdirSync(P.dir, { recursive: true });
  fs.writeFileSync(P.index, JSON.stringify({ schema: 1, source: { updatedAt: 'now' }, cards: [] }));
  const fetchFn = async (url) => (url.includes('bulk-data') ? Response.json({ updated_at: 'now', download_uri: 'https://x/cards.json' }) : url.includes('symbology') ? Response.json({ data: [] }) : Response.json([...real.values()].slice(0, 3)));
  await importScryfall({ dataDir, fetchFn, log: () => {} });
  const now = JSON.parse(fs.readFileSync(P.index, 'utf8'));
  assert.deepEqual([now.schema, now.count], [INDEX_SCHEMA, 3]);
});

// ---------------------------------------------------------------- the language model
const ANSWER = { style: 'tempo', colours: ['U', 'purple'], themes: ['steal', 'xyzzy'], favour: ['gain control of', 'qqqq zzzz'], avoid: ['Defender'], cards: ['Counterspell', 'Mind Thief of Nowhere'], amounts: { creatures: 'fewer', removal: 'normal', draw: 'loads', counter: 'more', ramp: 'normal', wipe: 'normal' }, summary: 'Takes their best\ncreature.' };

test('the model’s answer: real settings are kept, everything made up is dropped, and the deck is still legal', () => {
  const r = tidy(ANSWER, db);
  assert.deepEqual(r.options.colours, ['U']);
  assert.equal(r.options.style, 'tempo');
  assert.deepEqual([r.options.favour, r.options.wants, r.dropped], [['gain control of'], ['Counterspell'], ['Mind Thief of Nowhere']]);
  assert.ok(!r.options.themes.includes('xyzzy'));
  assert.deepEqual(r.options.lean, { creatures: 'fewer', counter: 'more' });
  assert.equal(r.summary, 'Takes their best creature.');
  assert.ok(legal(gen(r.options)).ok);
  for (const junk of [null, 'hello', [], { colours: 'U', amounts: null, themes: [null, 3] }]) assert.equal(tidy(junk, db).options.style, 'midrange');
});

test('asking the model: what is sent, and a plain message for each way it can fail', async () => {
  let sent;
  const ok = async (url, o) => { sent = [url, JSON.parse(o.body)]; return Response.json({ message: { content: JSON.stringify(ANSWER) } }); };
  const ask = (fetchFn, text = 'steal things') => steer(text, db, { url: 'http://127.0.0.1:11434/', model: 'small', fetchFn, format: 'commander' });
  assert.equal((await ask(ok)).options.style, 'tempo');
  assert.equal(sent[0], 'http://127.0.0.1:11434/api/chat');
  assert.deepEqual([sent[1].model, sent[1].stream, sent[1].format.type], ['small', false, 'object']);
  assert.match(sent[1].messages[1].content, /Commander deck\. Description: steal things/);
  assert.equal((await ask(async () => Response.json({ message: { content: `<think>{hmm}</think>\n\`\`\`json\n${JSON.stringify(ANSWER)}\n\`\`\`` } }))).options.style, 'tempo', 'a model that thinks aloud or adds a code fence is still read');
  await assert.rejects(ask(ok, '  '), /Describe the deck/);
  await assert.rejects(ask(async () => { throw new TypeError('fetch failed'); }), /isn’t running/);
  await assert.rejects(ask(async () => { throw Object.assign(new Error(), { name: 'TimeoutError' }); }), /too long/);
  await assert.rejects(ask(async () => new Response('', { status: 404 })), /“small” isn’t installed/);
  await assert.rejects(ask(async () => Response.json({ message: { content: 'Sure! Here is' } })), /made no sense/);
});

// ---------------------------------------------------------------- over HTTP
const PORT = await freePort(), BASE = `http://127.0.0.1:${PORT}`;
let proc, model, release, ANN;
before(async () => {
  const dataDir = tempDir('generate');
  fs.mkdirSync(paths(dataDir).dir, { recursive: true });
  fs.writeFileSync(paths(dataDir).index, JSON.stringify(index));
  model = http.createServer((req, res) => { release = () => res.end(JSON.stringify({ message: { content: JSON.stringify(ANSWER) } })); req.resume(); });
  await new Promise((ok) => model.listen(0, '127.0.0.1', ok));
  const cfg = path.join(dataDir, 'config.json');
  fs.writeFileSync(cfg, JSON.stringify({ scryfall: { autoRefresh: false }, ai: { model: 'small', url: `http://127.0.0.1:${model.address().port}` } }));
  proc = spawn(process.execPath, [path.join(path.dirname(fileURLToPath(import.meta.url)), '../server/index.js')], { env: { ...process.env, MTG_CONFIG: cfg, MTG_DATA: dataDir, LIBRARY_SYNC: '0', PORT: String(PORT), HOST: '127.0.0.1' }, stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((resolve, reject) => { proc.stdout.on('data', (d) => { if (String(d).includes('listening')) resolve(); }); proc.on('exit', (c) => reject(new Error(`server exited ${c}`))); });
  ANN = await signUp(BASE, 'ann');
});
after(() => { proc?.kill(); model?.close(); });
const post = async (p, body) => { const r = await fetch(`${BASE}${p}`, { method: 'POST', headers: { cookie: ANN, 'content-type': 'application/json' }, body: JSON.stringify(body) }); return { status: r.status, data: await r.json() }; };

test('the routes: a deck comes back unsaved, saving it keeps where it came from, and the model takes one request at a time', async () => {
  const d = await post('/api/decks/generate', { colours: ['R'], style: 'aggro' });
  assert.deepEqual([d.status, total(d.data.main)], [200, 60]);
  assert.equal((await (await fetch(`${BASE}/api/decks`, { headers: { cookie: ANN } })).json()).length, 0);
  assert.equal((await post('/api/decks', { ...d.data, source: 'generated' })).data.source, 'generated');
  assert.equal((await post('/api/decks/generate', { ownedOnly: true })).status, 400);
  assert.equal((await (await fetch(`${BASE}/api/static`, { headers: { cookie: ANN } })).json()).ai, true);
  const first = post('/api/decks/steer', { text: 'steal things' });
  while (!release) await new Promise((r) => setTimeout(r, 10));
  assert.equal((await post('/api/decks/steer', { text: 'me too' })).status, 429);
  release();
  assert.equal((await first).data.options.style, 'tempo');
});
