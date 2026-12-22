// Switches that once did nothing: Auto-order triggers off (the player orders their own), Auto-pay mana off (`pay` on an
// ability as on a spell, and when the table asks), and the lobby's sandbox rule off (automated decks only).
import './seed.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';
import { table } from './table.js';
import { dbWith, oracleFixture, scryCard, tempDir, deckOf, freePort } from './helpers.js';
import { buildIndex, paths } from '../server/scryfall/index.js';
import { byHandCards, scriptStatus } from '../server/cards/status.js';
import { pickPayment, objectActions, playerActions } from '../public/table/actions.js';

const EXTRA = [
  ['Gain Test', '{1}{W}', 'Creature — Cleric', 'Whenever another creature you control enters, you gain 1 life.', '1/1'],
  ['Draw Test', '{1}{U}', 'Creature — Wizard', 'Whenever another creature you control enters, draw a card.', '1/1'],
  ['Pump Test', '{1}{R}', 'Creature — Goblin', '{R}: This creature gets +1/+0 until end of turn.', '1/1'],
  ['Edict Test', '{1}{B}', 'Sorcery', 'Each opponent sacrifices a creature of their choice.'],
  ['Odd Test', '{1}{R}', 'Creature — Goblin', 'Whenever you sneeze, everyone swaps chairs.', '1/1'],
];
const db = dbWith(EXTRA);
const T = table({ 'Gain Test': 4, 'Draw Test': 4, 'Pump Test': 4, 'Grizzly Bears': 4, 'Edict Test': 4, Swamp: 8, Mountain: 10, Forest: 10, Island: 6, Plains: 6 }, db);
const { playing, put, toHand, zone, resolveAll, choiceOf, obj } = T;

test('Auto-order off: different triggers are put in order by their controller, first to happen resolving first', () => {
  for (const flip of [false, true]) {
    const { g, a } = playing(2);
    g.act(a.id, { type: 'stops', order: true });
    assert.equal(g.stateFor(a.id).stops.order, true);
    put(g, a.id, 'Gain Test');
    put(g, a.id, 'Draw Test'); // one trigger: nothing to order
    resolveAll(g);
    assert.equal(g.choices.length, 0);
    put(g, a.id, 'Grizzly Bears');
    const c = choiceOf(g, a.id);
    assert.equal(c.kind, 'triggerOrder');
    assert.equal(g.zones.stack.length, 0, 'nothing goes on the stack before the answer');
    assert.deepEqual(c.options.map((o) => o.label.split(':')[0]), ['Gain Test', 'Draw Test']);
    g.act(a.id, { type: 'choose', id: c.id, values: flip ? ['1', '0'] : ['0', '1'] });
    assert.equal(g.choices.length, 0);
    const names = g.zones.stack.map((u) => g.stateFor(a.id).objects[u].ability?.name);
    assert.deepEqual(names, flip ? ['Gain Test', 'Draw Test'] : ['Draw Test', 'Gain Test'], 'the last on the stack happens first');
    const life = a.life, hand = zone(g, a.id, 'hand').length;
    g.tick(g.priority.endsAt);
    assert.deepEqual([a.life - life, zone(g, a.id, 'hand').length - hand], flip ? [0, 1] : [1, 0]);
  }
});

test('Auto-order: on by default, and never asked about the same trigger twice over', () => {
  const { g, a } = playing(2);
  put(g, a.id, 'Gain Test'); put(g, a.id, 'Draw Test'); resolveAll(g);
  put(g, a.id, 'Grizzly Bears');
  assert.equal(g.choices.length, 0);
  assert.equal(g.zones.stack.length, 2);
  const two = playing(2);
  two.g.act(two.a.id, { type: 'stops', order: true });
  put(two.g, two.a.id, 'Gain Test'); put(two.g, two.a.id, 'Gain Test'); resolveAll(two.g);
  put(two.g, two.a.id, 'Grizzly Bears');
  assert.equal(two.g.choices.length, 0);
  assert.equal(two.g.zones.stack.length, 2);
});

test('an ability is paid from the sources picked, and only those', () => {
  const { g, a } = playing(2);
  const gob = put(g, a.id, 'Pump Test');
  const [m1, m2] = [put(g, a.id, 'Mountain'), put(g, a.id, 'Mountain')], forest = put(g, a.id, 'Forest');
  assert.throws(() => g.act(a.id, { type: 'activate', uid: gob, index: 0, pay: [forest] }), /from the sources you picked/);
  assert.equal(obj(g, forest).tapped, false);
  g.act(a.id, { type: 'activate', uid: gob, index: 0, pay: [m2] });
  assert.deepEqual([obj(g, m1).tapped, obj(g, m2).tapped], [false, true]);
});

test('Auto-pay off: the table asks what pays whenever there is mana to pay, and not otherwise', async () => {
  const asked = [];
  const ctx = (autoPay) => ({ settings: { autoPay }, state: { mana: { sources: { land: {} } } }, ui: { pickMany: async (title) => { asked.push(title); return ['land']; } } });
  assert.equal(await pickPayment(ctx(true), 'Bears', '{1}{G}'), undefined);
  assert.equal(await pickPayment(ctx(false), 'a tap ability', '{T}'), undefined);
  assert.equal(await pickPayment(ctx(false), 'Ornithopter', '{0}'), undefined);
  assert.equal(asked.length, 0);
  assert.deepEqual(await pickPayment(ctx(false), 'Bears', '{1}{G}'), ['land']);
  assert.deepEqual(await pickPayment(ctx(true), 'Bears', '{1}{G}', { manual: true }), ['land'], 'Shift still asks with it on');
  assert.equal(asked.length, 2);
});

test('byHandCards names what a deck needs played by hand', () => {
  assert.notEqual(scriptStatus(db.named('Odd Test')), 'full');
  assert.deepEqual(byHandCards(deckOf(db, 'x', { Mountain: 59, 'Odd Test': 1 }), db), ['Odd Test']);
  assert.deepEqual(byHandCards(deckOf(db, 'y', { Mountain: 56, 'Pump Test': 4 }), db), []);
});

test('someone who leaves while the game waits on their choice holds nobody up', () => {
  // their own triggers, waiting to be put in order
  const { g, a, b } = playing(3);
  g.act(a.id, { type: 'stops', order: true });
  put(g, a.id, 'Gain Test'); put(g, a.id, 'Draw Test'); resolveAll(g);
  put(g, a.id, 'Grizzly Bears');
  assert.equal(g.choices.length, 1);
  g.act(a.id, { type: 'concede' });
  assert.deepEqual([g.choices.length, g.pendingTriggers.length, g.zones.stack.length], [0, 0, 0]);
  g.act(b.id, { type: 'nextStep' });
  // someone else's spell, asking each of them
  const x = playing(3);
  const spell = x.g.players[0];
  for (let i = 0; i < 4; i++) put(x.g, spell.id, 'Swamp');
  for (const p of x.g.players.slice(1)) { put(x.g, p.id, 'Gain Test'); put(x.g, p.id, 'Grizzly Bears'); }
  resolveAll(x.g);
  x.g.act(spell.id, { type: 'cast', uid: toHand(x.g, spell.id, 'Edict Test') });
  resolveAll(x.g);
  const first = x.g.choices[0];
  assert.ok(first && first.pid !== spell.id);
  x.g.act(first.pid, { type: 'concede' });
  const second = x.g.choices[0];
  assert.ok(second && second.pid !== first.pid, 'the next player is asked');
  x.g.act(second.pid, { type: 'choose', id: second.id, values: [second.options[0].value] });
  resolveAll(x.g);
  assert.equal(x.g.zones.stack.length, 0);
});

// ---- the sandbox off: nothing by hand (server/game/by-hand.js)
const strict = (n = 2) => { const t = playing(n); return { ...t, off: () => { t.g.options.sandbox = false; } }; }; // the board is set up by hand first
test('sandbox off: every by-hand tool is refused, in words that point to Report a problem', () => {
  const { g, a, b, off } = strict();
  const bear = put(g, a.id, 'Grizzly Bears'), land = put(g, a.id, 'Forest'), inHand = toHand(g, a.id, 'Grizzly Bears'), dead = toHand(g, a.id, 'Forest');
  g.act(a.id, { type: 'move', uid: dead, to: 'graveyard' });
  const yard = zone(g, a.id, 'graveyard').at(-1);
  off();
  const by = [
    { type: 'life', pid: b.id, delta: -5 }, { type: 'draw', n: 1 }, { type: 'mill', n: 1 }, { type: 'shuffle' }, { type: 'peek', n: 3 }, { type: 'reveal', uid: inHand },
    { type: 'mana', color: 'G', delta: 1 }, { type: 'counter', uid: bear, kind: '+1/+1', delta: 1 }, { type: 'counter', pid: b.id, kind: 'poison', delta: 1 }, { type: 'pt', uid: bear, pt: [9, 9] },
    { type: 'keywords', uid: bear, keywords: ['flying'] }, { type: 'token', name: 'Soldier', pt: [1, 1], types: 'Creature' }, { type: 'amass', kind: 'Orc', n: 2 }, { type: 'control', uid: bear, to: b.id },
    { type: 'attach', uid: bear, to: land }, { type: 'flip', uid: bear }, { type: 'transform', uid: bear }, { type: 'note', uid: bear, text: 'hi' }, { type: 'untapAll' }, { type: 'cmdDamage', pid: b.id, from: 'x', delta: 1 },
    { type: 'tap', uid: bear }, { type: 'tap', uid: land, mana: false }, { type: 'move', uid: bear, to: 'graveyard' }, { type: 'move', uid: inHand, to: 'battlefield', free: true },
    { type: 'move', uid: inHand, to: 'stack', free: true }, { type: 'move', uid: yard, to: 'hand' }, { type: 'move', uid: yard, to: 'battlefield' }, { type: 'move', uid: yard, to: 'battlefield', play: true, anyway: true },
    { type: 'cast', uid: inHand, anyway: true }, { type: 'cast', uid: inHand, to: 'battlefield' }, { type: 'attack', uid: bear, target: b.id, force: true }, { type: 'combatDamage', assign: {} },
  ];
  for (const x of by) assert.throws(() => g.act(a.id, x), /by hand at this table.*Report a problem/, JSON.stringify(x));
  g.options.sandbox = true;
  g.act(a.id, { type: 'counter', uid: bear, kind: '+1/+1', delta: 1 }); // and with it on they all still work
});

test('sandbox off: playing the game is untouched, and mana spent is not given back by untapping', () => {
  const { g, a, b, off } = strict();
  const lands = [put(g, a.id, 'Forest'), put(g, a.id, 'Forest')], bear = toHand(g, a.id, 'Grizzly Bears'), land = toHand(g, a.id, 'Forest');
  off();
  g.act(a.id, { type: 'tap', uid: lands[0] });
  assert.equal(a.manaPool.G, 1);
  g.act(a.id, { type: 'tap', uid: lands[0] }); // a misclick, taken back
  assert.equal(a.manaPool.G, 0);
  for (const u of lands) g.act(a.id, { type: 'tap', uid: u });
  g.act(a.id, { type: 'cast', uid: bear });
  assert.throws(() => g.act(a.id, { type: 'tap', uid: lands[0] }), /by hand/);
  resolveAll(g);
  g.act(a.id, { type: 'move', uid: land, to: 'battlefield' });
  assert.equal(a.landsPlayed, 1);
  assert.throws(() => g.act(a.id, { type: 'move', uid: toHandNow(g, a), to: 'battlefield' }), /once a turn/, 'the rules still answer for themselves');
  g.act(a.id, { type: 'nextStep', to: 'attackers' });
  g.act(a.id, { type: 'chat', text: 'gg' });
  g.act(a.id, { type: 'roll', sides: 6, die: true });
  g.act(b.id, { type: 'concede' });
  assert.equal(g.phase, 'ended');
});
const toHandNow = (g, p) => zone(g, p.id, 'hand').find((u) => /Land/.test(db.get(obj(g, u).card).type));

test('sandbox off: the table offers no by-hand tool', () => {
  const { g, a, b, off } = strict();
  const bear = put(g, a.id, 'Grizzly Bears'), land = put(g, a.id, 'Forest'), gob = put(g, a.id, 'Pump Test'), inHand = toHand(g, a.id, 'Grizzly Bears');
  put(g, a.id, 'Mountain');
  const labels = (uid) => objectActions({ state: g.stateFor(a.id), me: a.id, send() {}, ui: {}, settings: {} }, uid).map((x) => x.label);
  assert.ok(labels(bear).includes('To graveyard'));
  off();
  assert.deepEqual(labels(bear), []);
  assert.deepEqual(labels(land), ['Tap']);
  assert.equal(labels(gob).length, 1, 'its own ability');
  assert.deepEqual(labels(inHand).map((x) => x.split(' ')[0]), ['Cast', 'Cast,']);
  const player = (pid) => playerActions({ state: g.stateFor(a.id), me: a.id, send() {}, ui: {}, settings: {} }, pid).map((x) => x.label);
  assert.deepEqual(player(b.id), []);
  assert.deepEqual(player(a.id), ['Roll a die…', 'Flip a coin']);
});

// ---- the lobby rule and passwords, on a real server
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = await freePort(), BASE = `http://127.0.0.1:${PORT}`, dir = tempDir('switches');
let proc;
before(async () => {
  fs.mkdirSync(paths(dir).dir, { recursive: true });
  fs.writeFileSync(paths(dir).index, JSON.stringify(buildIndex([...oracleFixture(), ...EXTRA.map(scryCard)])));
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({ scryfall: { autoRefresh: false } }));
  fs.mkdirSync(path.join(dir, 'decks'));
  for (const d of [deckOf(db, 'auto', { Mountain: 56, 'Pump Test': 4 }), deckOf(db, 'odd', { Mountain: 56, 'Odd Test': 4 })]) fs.writeFileSync(path.join(dir, 'decks', `${d.id}.json`), JSON.stringify(d));
  proc = spawn(process.execPath, [path.join(ROOT, 'server/index.js')], { env: { ...process.env, MTG_CONFIG: path.join(dir, 'config.json'), MTG_DATA: dir, LIBRARY_SYNC: '0', PUBLIC_IP: '0', PORT: String(PORT), HOST: '127.0.0.1' }, stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((ok, no) => { proc.stdout.on('data', (d) => /listening/.test(d) && ok()); proc.on('exit', (c) => no(new Error(`server exited ${c}`))); });
});
after(() => proc?.kill());

const post = async (url, body, token) => { const r = await fetch(BASE + url, { method: 'POST', headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) }, body: JSON.stringify(body) }); return { status: r.status, ...(await r.json()) }; };
const me = async (token) => { const r = await fetch(`${BASE}/api/me`, { headers: { authorization: `Bearer ${token}` } }); return { status: r.status, ...(await r.json()) }; };
async function socket(token) {
  const ws = new WebSocket(`ws://127.0.0.1:${PORT}`, ['mtg', `auth.${token}`]);
  const inbox = [], waiting = new Set();
  ws.on('message', (m) => { inbox.push(JSON.parse(m)); for (const w of [...waiting]) w(); });
  const closed = new Promise((ok) => ws.on('close', ok));
  await new Promise((ok, no) => { ws.on('open', ok); ws.on('error', no); });
  const next = (pred) => new Promise((ok, no) => {
    const timer = setTimeout(() => no(new Error(`timed out: ${JSON.stringify(inbox.filter((m) => m.type !== 'state')).slice(0, 300)}`)), 4000);
    const look = () => { const i = inbox.findIndex(pred); if (i < 0) return; clearTimeout(timer); waiting.delete(look); ok(inbox.splice(i, 1)[0]); };
    waiting.add(look); look();
  });
  return { ws, closed, next, send: (m) => ws.send(JSON.stringify(m)), state: (pred) => next((m) => m.type === 'state' && pred(m.state)) };
}
let annToken, bobToken;

test('server: with the sandbox rule off, only fully automated decks sit down, bots included', async () => {
  annToken = (await post('/api/login', { create: true, username: 'ann', password: 'first-pass' })).token;
  bobToken = (await post('/api/login', { create: true, username: 'bob', password: 'bobs-pass' })).token;
  const ann = await socket(annToken);
  ann.send({ type: 'create' });
  await ann.next((m) => m.type === 'joined');
  ann.send({ type: 'deck', id: 'odd' });
  await ann.state((s) => s.players[0].deck === 'odd');
  ann.send({ type: 'option', key: 'sandbox', value: false });
  await ann.state((s) => s.options.sandbox === false && s.players[0].deck === null);
  ann.send({ type: 'deck', id: 'odd' });
  assert.match((await ann.next((m) => m.type === 'error')).message, /automated cards only, and Odd Test is played by hand/);
  for (let i = 0; i < 1; i++) ann.send({ type: 'addBot' });
  await ann.state((s) => s.players.length === 2 && s.players[1].deck === 'auto');
  ann.send({ type: 'deck', id: 'auto' });
  await ann.state((s) => s.players[0].deck === 'auto');
  ann.ws.close();
});

test('server: changing a password signs out the other tabs and keeps this one', async () => {
  const other = (await post('/api/login', { username: 'ann', password: 'first-pass' })).token;
  const tab = await socket(other), bobs = await socket(bobToken);
  assert.equal((await post('/api/me/password', { current: 'wrong', next: 'second-pass' }, annToken)).status, 400);
  assert.equal((await post('/api/me/password', { current: 'first-pass', next: '123' }, annToken)).status, 400);
  assert.equal((await me(other)).status, 200, 'a refused change signs nobody out');
  const r = await post('/api/me/password', { current: 'first-pass', next: 'second-pass' }, annToken);
  assert.equal(r.status, 200);
  assert.equal(await tab.closed, 4001);
  assert.equal((await me(other)).status, 401);
  assert.equal((await me(annToken)).status, 401);
  assert.equal((await me(r.token)).player.id, 'ann');
  assert.equal((await post('/api/login', { username: 'ann', password: 'first-pass' })).status, 401);
  assert.equal(bobs.ws.readyState, WebSocket.OPEN, 'nobody else is touched');
  bobs.ws.close();
  annToken = r.token;
});

test('server: only the host resets a password; the temporary one works until the player picks their own', async () => {
  assert.equal((await post('/api/players/reset-password', { player: 'ann' }, bobToken)).status, 403);
  assert.equal((await post('/api/players/reset-password', { player: '__proto__' }, annToken)).status, 400);
  const { status, password } = await post('/api/players/reset-password', { player: 'bob' }, annToken);
  assert.equal(status, 200);
  assert.match(password, /^[a-z0-9]{4}-[a-z0-9]{4}-[a-z0-9]{4}$/);
  assert.equal((await me(bobToken)).status, 401);
  assert.doesNotMatch(fs.readFileSync(path.join(dir, 'accounts.json'), 'utf8'), new RegExp(password));
  const token = (await post('/api/login', { username: 'bob', password })).token;
  assert.equal((await me(token)).tempPassword, true);
  const own = await post('/api/me/password', { current: password, next: 'bobs-new-pass' }, token);
  assert.equal((await me(own.token)).tempPassword, false);
});

test('server: `npm run password` works while the server runs', async () => {
  const out = await new Promise((ok) => { let s = ''; const p = spawn(process.execPath, [path.join(ROOT, 'scripts/password.mjs'), 'ann'], { env: { ...process.env, MTG_DATA: dir } }); p.stdout.on('data', (d) => { s += d; }); p.on('close', () => ok(s)); });
  const password = /for ann: (\S+)/.exec(out)[1];
  const r = await post('/api/login', { username: 'ann', password });
  assert.equal(r.status, 200);
  assert.equal((await me(annToken)).status, 401);
  assert.equal((await me(r.token)).host, true);
});

test('server: behind a proxy with HTTPS (docs/https.md), login, the secure cookie and the socket all work', async () => {
  // what Caddy does: the public name stays in Host, and it says who asked and how
  const http = await import('node:http'), net = await import('node:net');
  const NAME = 'our-table.example';
  const add = (h) => ({ ...h, 'x-forwarded-for': '203.0.113.7', 'x-forwarded-proto': 'https', 'x-forwarded-host': h.host });
  const proxy = http.createServer((req, res) => { req.pipe(http.request({ port: PORT, host: '127.0.0.1', path: req.url, method: req.method, headers: add(req.headers) }, (r) => { res.writeHead(r.statusCode, r.headers); r.pipe(res); })); });
  proxy.on('upgrade', (req, sock) => {
    const up = net.connect(PORT, '127.0.0.1', () => { up.write(`GET ${req.url} HTTP/1.1\r\n${Object.entries(add(req.headers)).map(([k, v]) => `${k}: ${v}`).join('\r\n')}\r\n\r\n`); up.pipe(sock).pipe(up); });
    up.on('error', () => sock.destroy()); sock.on('error', () => up.destroy());
  });
  await new Promise((ok) => proxy.listen(0, '127.0.0.1', ok));
  const at = proxy.address().port;
  try {
    const { headers, body } = await new Promise((ok, no) => {
      const r = http.request({ port: at, host: '127.0.0.1', path: '/api/login', method: 'POST', headers: { host: NAME, 'content-type': 'application/json' } }, (res) => { let s = ''; res.on('data', (d) => { s += d; }); res.on('end', () => ok({ headers: res.headers, body: JSON.parse(s) })); });
      r.on('error', no); r.end(JSON.stringify({ create: true, username: 'cy', password: 'cys-pass' }));
    });
    assert.match(String(headers['set-cookie']), /; Secure/);
    const open = (origin) => new Promise((ok) => { const ws = new WebSocket(`ws://127.0.0.1:${at}`, ['mtg', `auth.${body.token}`], { headers: { host: NAME, origin } }); ws.on('open', () => { ws.close(); ok(true); }); ws.on('error', () => ok(false)); });
    assert.equal(await open(`https://${NAME}`), true);
    assert.equal(await open('https://elsewhere.example'), false);
  } finally { proxy.closeAllConnections?.(); proxy.close(); }
});
