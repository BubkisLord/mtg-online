// `npm run load-test`: how many tables one server holds. Starts the app on a throwaway folder with a crowd's worth of accounts and
// decks, then fills it in stages: every table is a four-player game of two people (scripted here) and two bots. While they play it
// times what somebody in the tavern waits for, and reads the server's processor and memory use (Linux only).
//   npm run load-test -- --tables 10,25,50 --seconds 12 --decks 2000
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';
import { buildIndex, paths } from '../server/scryfall/index.js';
import { oracleFixture, fixtureDb, deckOf, signUp, freePort } from '../test/helpers.js';

const opt = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? d : process.argv[i + 1]; };
const STAGES = String(opt('tables', '10,25,50')).split(',').map(Number), SECONDS = Number(opt('seconds', 12)), DECKS = Number(opt('decks', 2000));
if (STAGES.some((n) => !(n > 0)) || !(SECONDS > 0) || !(DECKS >= 0)) { console.error('--tables is a list like 10,25,50; --seconds and --decks are numbers'); process.exit(2); }
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'mtg-load-'));
const db = fixtureDb(), sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
fs.mkdirSync(paths(DATA).dir, { recursive: true });
fs.writeFileSync(paths(DATA).index, JSON.stringify(buildIndex(oracleFixture())));
fs.writeFileSync(path.join(DATA, 'config.json'), JSON.stringify({ scryfall: { autoRefresh: false }, backups: false }));
fs.mkdirSync(path.join(DATA, 'decks'));
const list = { Forest: 20, Mountain: 20, 'Grizzly Bears': 4, 'Hill Giant': 4, 'Gray Ogre': 4, 'Lightning Bolt': 4, 'Giant Growth': 4 };
fs.writeFileSync(path.join(DATA, 'decks', 'load.json'), JSON.stringify(deckOf(db, 'load', list)));
for (let i = 0; i < DECKS; i++) fs.writeFileSync(path.join(DATA, 'decks', `d${i}.json`), JSON.stringify({ ...deckOf(db, `d${i}`, list), owner: `someone-${i % 500}` }));

const port = await freePort(), base = `http://127.0.0.1:${port}`;
const server = spawn(process.execPath, [path.join(ROOT, 'server/index.js')], { env: { ...process.env, MTG_DATA: DATA, MTG_CONFIG: path.join(DATA, 'config.json'), PORT: port, HOST: '127.0.0.1', LIBRARY_SYNC: '0', PUBLIC_IP: '0', LOGIN_LIMIT: '100000', SIGNUP_LIMIT: '100000' }, stdio: ['ignore', 'pipe', 'inherit'] });
const ticks = () => { try { const f = fs.readFileSync(`/proc/${server.pid}/stat`, 'utf8').split(') ')[1].split(' '); return (Number(f[11]) + Number(f[12])) * 10; } catch { return NaN; } }; // ms of processor time
const memory = () => { try { return Math.round(Number(/VmRSS:\s+(\d+)/.exec(fs.readFileSync(`/proc/${server.pid}/status`, 'utf8'))[1]) / 1024); } catch { return NaN; } };
const failures = new Map();
let seen = 0, sent = 0;

// Somebody at a table: keeps their hand, passes, and ends their turn.
async function person(cookie, code = null) {
  const ws = new WebSocket(base.replace('http', 'ws'), { headers: { cookie } }), p = { ws, state: null, send: (m) => { sent++; ws.send(JSON.stringify(m)); } };
  let busy = null;
  const act = (a) => { clearTimeout(busy); busy = setTimeout(() => ws.readyState === 1 && p.send({ type: 'action', action: a }), 300 + Math.random() * 500); };
  ws.on('message', (m) => {
    const x = JSON.parse(m);
    if (x.type === 'error') failures.set(x.message, (failures.get(x.message) || 0) + 1);
    if (x.type !== 'state') return;
    seen++;
    const s = p.state = x.state, me = s.players.find((y) => y.id === s.you);
    if (s.phase === 'mulligan') { if (s.choosing === s.you) act({ type: 'chooseFirst', choice: 'play' }); else if (!s.choosing && !me.kept) act({ type: 'keep' }); }
    else if (s.phase === 'ended' && s.players[0].id === s.you) act({ type: 'rematch' });
    else if (s.phase === 'playing' && !me.lost) {
      if (s.discard && s.turn.active === s.you) act({ type: 'discardToHand', uids: s.zones.byPlayer[s.you].hand.slice(0, s.discard) });
      else if (s.priority) act({ type: 'pass' });
      else if (s.turn.active === s.you) act({ type: 'endTurn' });
    }
  });
  await new Promise((ok, no) => { ws.on('open', ok); ws.on('error', no); });
  p.until = async (test) => { for (let i = 0; i < 400; i++) { if (p.state && test(p.state)) return; await sleep(25); } throw new Error('a table did not get going'); };
  p.send(code ? { type: 'join', code } : { type: 'create' });
  await p.until(() => true);
  return p;
}
async function table(i) {
  const a = await person(cookies[2 * i]);
  a.send({ type: 'option', key: 'mode', value: 'ffa' });
  await a.until((s) => s.options.mode === 'ffa');
  const b = await person(cookies[2 * i + 1], a.state.code);
  for (let k = 0; k < 2; k++) a.send({ type: 'addBot' });
  for (const p of [a, b]) p.send({ type: 'deck', id: 'load' });
  await a.until((s) => s.players.length === 4 && s.players.every((p) => p.deck));
  for (const p of [a, b]) p.send({ type: 'action', action: { type: 'ready', ready: true } });
  await a.until((s) => s.players.every((p) => p.ready));
  a.send({ type: 'start' });
  await a.until((s) => s.phase !== 'lobby');
}
const timed = async (url, cookie) => { const t = performance.now(), r = await fetch(base + url, { headers: { cookie } }); await r.arrayBuffer(); if (!r.ok) throw new Error(`${url}: ${r.status}`); return performance.now() - t; };
const at = (list, q) => Math.round([...list].sort((a, b) => a - b)[Math.min(list.length - 1, Math.floor(list.length * q))]);

const cookies = [];
try {
  await new Promise((ok, no) => { server.stdout.on('data', (d) => /listening/.test(d) && ok()); server.on('exit', () => no(new Error('the server did not start'))); });
  const people = Math.max(...STAGES) * 2 + 1;
  let t = performance.now();
  for (let i = 0; i < people; i++) cookies.push(await signUp(base, `p${i}`));
  console.log(`${people} accounts (${Math.round((performance.now() - t) / people)} ms each), ${DECKS} decks, ${memory()} MB\n`);
  console.log('tables  people  processor  memory  messages/s   open tables (median / slowest 1%)   deck library (median / slowest)');
  let open = 0;
  for (const n of STAGES) {
    while (open < n) { const some = []; for (let k = 0; k < 5 && open < n; k++) some.push(table(open++)); await Promise.all(some); }
    await sleep(1000);
    const cpu = ticks(), from = performance.now(), had = seen, tavern = [], library = [], visitor = cookies.at(-1);
    let i = 0;
    while (performance.now() - from < SECONDS * 1000) {
      tavern.push(await timed('/api/games', visitor));
      if (i++ % 40 === 0) library.push(await timed('/api/decks', visitor));
      await sleep(25);
    }
    const ms = performance.now() - from;
    console.log(`${String(n).padStart(6)}  ${String(n * 2).padStart(6)}  ${String(Math.round((ticks() - cpu) / ms * 100)).padStart(8)}%  ${String(memory()).padStart(4)} MB  ${String(Math.round((seen - had) / ms * 1000)).padStart(10)}   ${`${at(tavern, 0.5)} / ${at(tavern, 0.99)} ms`.padEnd(35)}  ${at(library, 0.5)} / ${at(library, 1)} ms`);
  }
  console.log(`\nprocessor: 100% is one core. The games run on one core; compressing messages may use others. ${sent} messages sent${failures.size ? `; refused: ${[...failures].map(([m, c]) => `${m} (${c})`).join(', ')}` : ''}`);
} finally {
  server.removeAllListeners('exit'); server.kill();
  await new Promise((ok) => (server.exitCode != null ? ok() : server.once('exit', ok)));
  fs.rmSync(DATA, { recursive: true, force: true });
}
process.exit();
