// Bots at the real table, over WebSocket: the host seats a bot (it picks a gate deck and is ready at
// once), changes its deck, removes it, and plays a whole game against it. The bot runs on the
// server's own timer (index.js), sped up here with BOT_PACE.
import './seed.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';
import { buildIndex, paths } from '../server/scryfall/index.js';
import { oracleFixture, tempDir, fixtureDb, deckOf, signUp, GATE_DECKS, freePort } from './helpers.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = await freePort();
const BASE = `http://127.0.0.1:${PORT}`;
const dataDir = tempDir('bot-server');
let proc;
const cookies = {};

before(async () => {
  fs.mkdirSync(paths(dataDir).dir, { recursive: true });
  fs.writeFileSync(paths(dataDir).index, JSON.stringify(buildIndex(oracleFixture())));
  fs.writeFileSync(path.join(dataDir, 'config.json'), JSON.stringify({ players: [], scryfall: { autoRefresh: false } }));
  const db = fixtureDb();
  fs.mkdirSync(path.join(dataDir, 'decks'));
  for (const [name, counts] of Object.entries(GATE_DECKS)) {
    const id = `gate-${name.replace(/^Gate: /, '').replace(/ Vanilla$/, '').toLowerCase().replace(/\W+/g, '-')}`;
    fs.writeFileSync(path.join(dataDir, 'decks', `${id}.json`), JSON.stringify({ ...deckOf(db, id, counts), name }));
  }
  // A deck the bot would never pick by itself: only lands.
  fs.writeFileSync(path.join(dataDir, 'decks', 'lands.json'), JSON.stringify(deckOf(db, 'lands', { Island: 60 })));
  proc = spawn(process.execPath, [path.join(ROOT, 'server/index.js')], {
    env: { ...process.env, MTG_CONFIG: path.join(dataDir, 'config.json'), MTG_DATA: dataDir, LIBRARY_SYNC: '0', PORT: String(PORT), HOST: '127.0.0.1', CLOSE_GRACE: '0', BOT_PACE: '0.02' },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  await new Promise((resolve, reject) => {
    proc.stdout.on('data', (d) => { if (String(d).includes('listening')) resolve(); });
    proc.on('exit', (c) => reject(new Error(`server exited ${c}`)));
  });
  for (const who of ['ann', 'bo']) cookies[who] = await signUp(BASE, who);
});
after(() => proc?.kill());

async function connect(who) {
  const ws = new WebSocket(`ws://127.0.0.1:${PORT}`, { headers: { cookie: cookies[who] } });
  const inbox = [];
  const waiters = new Set();
  ws.on('message', (m) => { inbox.push(JSON.parse(m)); for (const w of [...waiters]) w(); });
  await new Promise((r, j) => { ws.on('open', r); ws.on('error', j); });
  const next = (pred, ms = 3000) => new Promise((resolve, reject) => {
    const check = () => {
      const i = inbox.findIndex(pred);
      if (i < 0) return false;
      const [m] = inbox.splice(i, 1);
      waiters.delete(check); clearTimeout(timer); resolve(m);
      return true;
    };
    const timer = setTimeout(() => { waiters.delete(check); reject(new Error('timed out waiting')); }, ms);
    waiters.add(check);
    check();
  });
  const send = (msg) => ws.send(JSON.stringify(msg));
  const state = (pred = () => true, ms) => next((m) => m.type === 'state' && pred(m.state), ms);
  return { ws, next, send, state, inbox, act: (action) => send({ type: 'action', action }) };
}

test('Report a problem: the game is kept on the host with the note, and replays; not from a lobby', async () => {
  const ann = await connect('ann');
  ann.send({ type: 'create' });
  await ann.next((m) => m.type === 'joined');
  ann.send({ type: 'report', note: 'x' });
  assert.match((await ann.next((m) => m.type === 'error')).message, /no game to report/);
  ann.send({ type: 'addBot' });
  const { state } = await ann.next((m) => m.type === 'state' && m.state.players.length === 2);
  ann.send({ type: 'deck', id: state.players[1].deck });
  ann.send({ type: 'action', action: { type: 'ready', ready: true } });
  ann.send({ type: 'start' });
  // the coin flip: whoever wins it chooses (the bot by itself)
  { const { state: s } = await ann.next((m) => m.type === 'state' && m.state.phase === 'mulligan'); if (s.choosing === s.you) ann.act({ type: 'chooseFirst', choice: 'play' }); }
  await ann.next((m) => m.type === 'state' && m.state.phase === 'mulligan' && !m.state.choosing);
  ann.send({ type: 'action', action: { type: 'keep' } });
  await ann.next((m) => m.type === 'state' && m.state.phase === 'playing');
  ann.send({ type: 'action', action: { type: 'roll', sides: 6 } });
  ann.send({ type: 'report', note: 'The bot is odd' });
  await ann.next((m) => m.type === 'reported');
  const files = fs.readdirSync(path.join(dataDir, 'reports'));
  assert.equal(files.length, 1);
  const { readReport, replayReport, comparable } = await import('../server/reports.js');
  const r = readReport(path.join(dataDir, 'reports', files[0]));
  assert.equal(r.note, 'The bot is odd'); assert.equal(r.auto, false);
  assert.deepEqual(comparable(replayReport(r).game), comparable(r.end));
  ann.close?.(); ann.ws?.close();
});

test('the host seats a bot: it takes a gate deck and is ready; only the host can add or change one', async () => {
  const ann = await connect('ann');
  const bo = await connect('bo');
  ann.send({ type: 'create' });
  const { code } = await ann.next((m) => m.type === 'joined');
  bo.send({ type: 'join', code });
  await bo.next((m) => m.type === 'joined');
  bo.send({ type: 'addBot' });
  assert.match((await bo.next((m) => m.type === 'error')).message, /Only the table's host/);
  // 1v1 with two people seated: no room.
  ann.send({ type: 'addBot' });
  assert.match((await ann.next((m) => m.type === 'error')).message, /no open seat/);
  ann.send({ type: 'option', key: 'mode', value: 'ffa' });
  ann.send({ type: 'addBot' });
  let st = (await ann.state((s) => s.players.some((p) => p.bot))).state;
  const bot = st.players.find((p) => p.bot);
  assert.equal(bot.name, 'Bot 1');
  assert.match(bot.deck, /^gate-/);
  assert.equal(bot.ready, true);
  ann.send({ type: 'botDeck', playerId: bot.id, id: 'lands' });
  st = (await ann.state((s) => s.players.find((p) => p.bot)?.deck === 'lands')).state;
  assert.equal(st.players.find((p) => p.bot).ready, true);
  bo.send({ type: 'botDeck', playerId: bot.id, id: 'lands' });
  assert.match((await bo.next((m) => m.type === 'error')).message, /Only the table's host/);
  ann.send({ type: 'kick', playerId: bot.id });
  await ann.state((s) => !s.players.some((p) => p.bot));
  ann.ws.close(); bo.ws.close();
});

test('a whole game against a bot: it keeps, plays lands and creatures, attacks and wins', async () => {
  const ann = await connect('ann');
  ann.send({ type: 'create' });
  await ann.next((m) => m.type === 'joined');
  // her last table was free-for-all, and a new one starts from that: back to a duel
  assert.equal((await ann.state()).state.options.mode, 'ffa', 'the last settings are remembered');
  ann.send({ type: 'option', key: 'mode', value: '1v1' });
  await ann.state((s) => s.options.mode === '1v1');
  ann.send({ type: 'deck', id: 'lands' }); // Ann only plays Islands: the bot has to win by itself
  ann.send({ type: 'addBot' });
  await ann.state((s) => s.players.length === 2 && s.players.find((p) => p.bot)?.ready);
  ann.act({ type: 'ready', ready: true });
  await ann.state((s) => s.players.every((p) => p.ready));
  ann.send({ type: 'start' });

  // Ann answers whatever the table asks of her, in the simplest way; the bot does the rest.
  const botActs = new Set();
  let last = null;
  const deadline = Date.now() + 60000;
  while (Date.now() < deadline) {
    const { state: s, events = [] } = await ann.state((x) => x.phase !== 'lobby', 10000);
    last = s;
    const botId = s.players.find((p) => p.bot).id;
    for (const e of events) if (e.by === botId) botActs.add(e.type);
    if (s.phase === 'ended') break;
    const me = s.players.find((p) => !p.bot);
    if (s.choosing) { if (s.choosing === me.id) ann.act({ type: 'chooseFirst', choice: 'draw' }); continue; }
    if (s.phase === 'mulligan') { if (!me.kept) ann.act({ type: 'keep' }); continue; }
    if (s.suggestLoss?.pid === me.id) { ann.act({ type: 'concede' }); continue; }
    if (s.priority?.mine) { ann.act({ type: 'pass' }); continue; }
    if (s.priority || s.zones.stack.length) continue;
    if (s.combat?.declared && s.combat.defenders.includes(me.id) && !s.combat.blocksDone.includes(me.id)) { ann.act({ type: 'declareBlockers' }); continue; }
    if (s.turn.active === me.id) {
      if (s.discard > 0) ann.act({ type: 'discardToHand', uids: s.zones.byPlayer[me.id].hand.slice(0, s.discard) });
      else ann.act({ type: 'endTurn' });
    }
  }
  assert.equal(last.phase, 'ended', 'the game ended within a minute');
  assert.equal(last.players.find((p) => p.id === last.winner)?.bot, true, 'the bot won');
  for (const t of ['keep', 'cast', 'attack']) assert.ok(botActs.has(t), `the bot did ${t} (did: ${[...botActs].join(', ')})`);
  ann.ws.close();
});
