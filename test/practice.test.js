// Practice games (server/practice.js, the 'practice' message) and the coach's tips
// (public/table/coach-data.js): fixed decks that run on the engine alone, the learner plays first,
// whole games run to the end with a tip at every step, and the server starts one in one message.
import './seed.js';
import { SEED } from './seed.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';
import { Game } from '../server/game/engine.js';
import { mulberry } from '../server/game/util.js';
import { checkDeck } from '../server/decks/format.js';
import { scriptStatus } from '../server/cards/status.js';
import { practiceDecks, practiceDeck, PRACTICE_DECKS } from '../server/practice.js';
import { coachTip } from '../public/table/coach-data.js';
import { entryByKey } from '../public/wiki-data.js';
import { buildIndex, paths } from '../server/scryfall/index.js';
import { oracleFixture, tempDir, fixtureDb, signUp } from './helpers.js';
import { playGame } from './driver.js';

const db = fixtureDb();

test('the practice decks are legal 60-card decks the engine runs alone', () => {
  const { you, bot } = practiceDecks(db);
  for (const d of [you, bot]) {
    const check = checkDeck(d, Game.staticData().modes['1v1'], db);
    assert.ok(check.ok, `${d.name}: ${check.errors.join('; ')}`);
    assert.equal(d.main.reduce((n, e) => n + e.qty, 0), 60, d.name);
    for (const e of d.main) assert.equal(scriptStatus(db.get(e.card)), 'full', `${d.name}: ${e.name}`);
  }
  assert.equal(you.id, PRACTICE_DECKS.you);
  assert.equal(practiceDeck(db, PRACTICE_DECKS.bot), bot);
  assert.equal(practiceDeck(db, 'baseline-red-aggro'), null);
  assert.equal(practiceDecks(db), practiceDecks(db), 'built once per card index');
});

function practiceGame() {
  const { you, bot } = practiceDecks(db);
  const g = new Game('PRAC', { db });
  g.practice = true;
  const me = g.addPlayer('Learner', { account: 'learner' });
  const b = g.addPlayer('Practice bot', { bot: true });
  g.chooseDeck(me.id, you); g.setReady(me.id, true);
  g.chooseDeck(b.id, bot); g.setReady(b.id, true);
  g.start({ [me.id]: you, [b.id]: bot }, { first: me.id });
  return { g, me: me.id };
}

test('the learner plays first, without a coin flip', () => {
  for (let i = 0; i < 5; i++) {
    const { g, me } = practiceGame();
    assert.equal(g.firstPlayer, me);
    assert.equal(g.players[0].id, me);
    assert.ok(g.events.some((e) => /Learner plays first/.test(e.text || '')));
    assert.equal(g.stateFor(me).practice, true);
  }
});

test('whole practice games: a tip at every step, each with a wiki page that exists', () => {
  let s = SEED ^ 0x9ac7;
  const rng = () => { const [v, n] = mulberry(s); s = n; return v; };
  const seen = new Set();
  for (let i = 0; i < 6; i++) {
    const { g, me } = practiceGame();
    let tips = 0;
    const look = () => {
      const tip = coachTip(g.stateFor(me), me);
      if (!tip) return;
      tips++;
      seen.add(tip.id.split(':')[0]);
      assert.ok(tip.title && tip.text, JSON.stringify(tip));
      assert.doesNotMatch(tip.text, /undefined|null|NaN/, tip.text);
      if (tip.wiki) assert.ok(entryByKey(tip.wiki), `no wiki entry ${tip.wiki}`);
    };
    look();
    playGame(g, { rng, onAction: look });
    look();
    assert.equal(g.phase, 'ended');
    assert.ok(tips > 20, `game ${i}: only ${tips} tips`);
  }
  if (process.env.COACH_DEBUG) console.log([...seen].join(' '));
  // the main lessons all came up
  for (const k of ['mulligan', 'land', 'cast', 'attack', 'theirs']) assert.ok(seen.has(k), `no "${k}" tip in ${[...seen].join(', ')}`);
  assert.ok(seen.has('won') || seen.has('lost'));
});

test('the coach says nothing outside a practice game, or to a spectator', () => {
  const { g, me } = practiceGame();
  assert.ok(coachTip(g.stateFor(me), me));
  assert.equal(coachTip(g.stateFor(null, { spectator: true }), null), null);
  g.practice = false;
  assert.equal(coachTip(g.stateFor(me), me), null);
});

test('mulligan advice counts the lands in hand', () => {
  const st = (lands, spells) => {
    const objects = {}, cards = { L: { name: 'Forest', type: 'Basic Land — Forest' }, S: { name: 'Grizzly Bears', type: 'Creature — Bear' } };
    const hand = [];
    for (let i = 0; i < lands + spells; i++) { const uid = `o${i}`; objects[uid] = { uid, card: i < lands ? 'L' : 'S' }; hand.push(uid); }
    return { practice: true, phase: 'mulligan', players: [{ id: 'me', kept: false }, { id: 'bot' }], objects, cards, zones: { byPlayer: { me: { hand } } } };
  };
  assert.match(coachTip(st(3, 4), 'me').text, /good hand/);
  assert.match(coachTip(st(1, 6), 'me').text, /only \*\*1 land\*\*/);
  assert.match(coachTip(st(6, 1), 'me').text, /6 lands/);
});

test('blocking advice when the bot attacks', () => {
  const st = {
    practice: true, phase: 'playing', turn: { number: 4, active: 'bot', step: 'blockers' },
    combat: { declared: true, defenders: ['me'], blocksDone: [], waiting: ['me'] },
    players: [{ id: 'me' }, { id: 'bot' }],
    cards: { B: { name: 'Grizzly Bears', type: 'Creature — Bear' }, W: { name: 'Wind Drake', type: 'Creature — Drake' } },
    objects: { a: { uid: 'a', card: 'W', controller: 'bot', attacking: 'me', tapped: true }, b: { uid: 'b', card: 'B', controller: 'me', tapped: false } },
    zones: { battlefield: ['a', 'b'], stack: [] },
  };
  const tip = coachTip(st, 'me');
  assert.equal(tip.id, 'block:4');
  assert.match(tip.text, /1 creature attacks you/);
  assert.match(tip.text, /click one of your untapped creatures/);
  assert.match(tip.text, /A creature with flying can only be blocked/, 'no keywords on the board: the general reminder');
  // with keywords in the fight, the coach explains those instead (two at most)
  st.objects.a.live = { keywords: ['Flying'] };
  st.objects.b.live = { keywords: [] };
  const kw = coachTip(st, 'me');
  assert.match(kw.text, /\*\*Wind Drake\*\* has flying: only your fliers or reach creatures can block it\./);
  assert.doesNotMatch(kw.text, /A creature with flying can only/);
});

test('attack advice names the keywords that matter, two at most', () => {
  const st = {
    practice: true, phase: 'playing', turn: { number: 5, active: 'me', step: 'attackers' }, combat: { declared: false },
    players: [{ id: 'me' }, { id: 'bot' }],
    cards: { S: { name: 'Serra Angel', type: 'Creature — Angel' }, M: { name: 'Monastery Swiftspear', type: 'Creature — Human Monk' } },
    objects: {
      a: { uid: 'a', card: 'S', controller: 'bot', tapped: false, live: { keywords: ['Flying', 'Vigilance'] } },
      m: { uid: 'm', card: 'M', controller: 'me', tapped: false, live: { keywords: ['Haste', 'Prowess'] } },
    },
    zones: { battlefield: ['a', 'm'], stack: [] },
  };
  const tip = coachTip(st, 'me');
  assert.equal(tip.id, 'attack:5');
  assert.match(tip.text, /\*\*Monastery Swiftspear\*\* has prowess/);
  assert.match(tip.text, /\*\*Serra Angel\*\* has flying/);
  assert.doesNotMatch(tip.text, /vigilance/, 'two notes at most');
});

// ---------- over the server ----------
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 30000 + Math.floor(Math.random() * 20000);
const BASE = `http://127.0.0.1:${PORT}`;
let proc, cookie;

before(async () => {
  const dataDir = tempDir('practice');
  fs.mkdirSync(paths(dataDir).dir, { recursive: true });
  fs.writeFileSync(paths(dataDir).index, JSON.stringify(buildIndex(oracleFixture())));
  fs.writeFileSync(path.join(dataDir, 'config.json'), JSON.stringify({ players: [], scryfall: { autoRefresh: false } }));
  proc = spawn(process.execPath, [path.join(ROOT, 'server/index.js')], {
    env: { ...process.env, MTG_CONFIG: path.join(dataDir, 'config.json'), MTG_DATA: dataDir, LIBRARY_SYNC: '0', PORT: String(PORT), HOST: '127.0.0.1', CLOSE_GRACE: '0', BOT_PACE: '0.02' },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  await new Promise((resolve, reject) => {
    proc.stdout.on('data', (d) => { if (String(d).includes('listening')) resolve(); });
    proc.on('exit', (c) => reject(new Error(`server exited ${c}`)));
  });
  cookie = await signUp(BASE, 'newbie');
});
after(() => proc?.kill());

test('one message starts a practice game: the learner, a bot, the practice decks, the learner first', async () => {
  const ws = new WebSocket(`ws://127.0.0.1:${PORT}`, { headers: { cookie } });
  const inbox = [];
  let wake = () => {};
  ws.on('message', (m) => { inbox.push(JSON.parse(m)); wake(); });
  await new Promise((r, j) => { ws.on('open', r); ws.on('error', j); });
  const next = (pred) => new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timed out')), 4000);
    const check = () => { const i = inbox.findIndex(pred); if (i < 0) return; clearTimeout(timer); resolve(inbox.splice(i, 1)[0]); };
    wake = check; check();
  });
  ws.send(JSON.stringify({ type: 'practice' }));
  const joined = await next((m) => m.type === 'joined');
  const { state } = await next((m) => m.type === 'state' && m.state.phase === 'mulligan');
  assert.equal(state.practice, true);
  assert.equal(state.you, joined.playerId);
  assert.equal(state.firstPlayer, joined.playerId);
  assert.equal(state.options.responseWindow, 6);
  assert.deepEqual(state.players.map((p) => [p.bot, p.deck]), [[false, 'practice-you'], [true, 'practice-bot']]);
  assert.equal(state.zones.byPlayer[joined.playerId].hand.length, 7);
  // keeping starts play: the bot keeps by itself, and the learner's first turn begins
  ws.send(JSON.stringify({ type: 'action', action: { type: 'keep' } }));
  const playing = await next((m) => m.type === 'state' && m.state.phase === 'playing');
  assert.equal(playing.state.turn.active, joined.playerId);
  ws.close();
});
