// Playing with strangers: friends, private and public tables, matchmaking, invites, bans, recovery codes and deleted
// accounts, on a real server; and the rules under them (social-store.js, matchmaking.js, accounts-store.js).
import './seed.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';
import { buildIndex, paths } from '../server/scryfall/index.js';
import { makeAccounts } from '../server/accounts-store.js';
import { makeSocial } from '../server/social-store.js';
import { makeInvites } from '../server/invites-store.js';
import { makeQueue } from '../server/matchmaking.js';
import { oracleFixture, fixtureDb, tempDir, deckOf, signUp, befriend, freePort } from './helpers.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const db = fixtureDb();

// ---------- the rules ----------
const people = (dir, ...ids) => { const a = makeAccounts({ file: path.join(dir, 'accounts.json') }); for (const id of ids) a.create({ username: id, password: 'secret-1' }); return a; };

test('friends: a request, its answer, crossing requests, and a block that isn’t told', () => {
  const dir = tempDir('social'), file = path.join(dir, 'social.json');
  const s = makeSocial({ file, accounts: makeAccounts({ file: path.join(dir, 'none.json') }) }); // an empty server: nobody to seed
  assert.throws(() => s.ask('a', 'nobody'), /No player/);
  const accounts = people(dir, 'ann', 'bo', 'cy'), t = makeSocial({ file, accounts });
  assert.equal(t.ask('ann', 'Bo '), 'asked');
  assert.deepEqual(t.view('bo').incoming, [{ id: 'ann', name: 'ann' }]);
  assert.throws(() => t.accept('ann', 'bo'), /gone/, 'nobody accepts for somebody else');
  assert.equal(t.areFriends('ann', 'bo'), false);
  t.accept('bo', 'ann');
  assert.ok(t.areFriends('ann', 'bo') && t.areFriends('bo', 'ann'));
  assert.equal(t.ask('cy', 'ann'), 'asked'); assert.equal(t.ask('ann', 'cy'), 'friends', 'both asked');
  t.block('bo', 'ann');
  assert.ok(!t.areFriends('ann', 'bo') && t.blockedBetween('ann', 'bo'));
  assert.equal(t.ask('ann', 'bo'), 'asked');
  assert.deepEqual([t.view('bo').incoming, t.view('ann').outgoing], [[], []]);
  assert.deepEqual(makeSocial({ file, accounts }).view('ann').friends, [{ id: 'cy', name: 'cy' }], 'kept on disk');
  t.forget('cy');
  assert.deepEqual(t.view('ann').friends, []);
});

test('a server from before friends existed: its players start as friends, private tables unshown', () => {
  const dir = tempDir('social'), s = makeSocial({ file: path.join(dir, 'social.json'), accounts: people(dir, 'ann', 'bo', 'cy') });
  assert.deepEqual(s.friendsOf('bo').sort(), ['ann', 'cy']);
  assert.equal(s.showsPrivate('bo'), false);
});

test('the queue: pairs by mode in order of waiting, never two who blocked each other, and settles for fewer after a while', () => {
  const q = makeQueue({ blocked: (a, b) => [a, b].sort().join() === 'a,b', patience: 1000 });
  const add = (account, mode, at) => q.add({ account, mode, at });
  const names = (now) => q.take(now).map((g) => g.map((e) => e.account));
  add('a', '1v1', 0); add('b', '1v1', 1); add('x', 'ffa', 2);
  assert.deepEqual(names(10), []);
  add('c', '1v1', 3);
  assert.deepEqual(names(10), [['a', 'c']]);
  assert.equal(q.count('1v1'), 1);
  add('y', 'ffa', 4);
  assert.deepEqual(names(5000), [], 'free-for-all needs three');
  add('z', 'ffa', 5);
  assert.deepEqual(names(500), [], 'waits for a fourth…');
  assert.deepEqual(names(1100), [['x', 'y', 'z']], '…but not for ever');
  for (const [i, id] of ['m', 'n', 'o', 'p', 'r'].entries()) add(id, 'commander', i);
  assert.deepEqual(names(10), [['m', 'n', 'o', 'p']]);
});

test('recovery codes work once, bans run out, a deleted username stays gone', async () => {
  const dir = tempDir('accounts'), a = people(dir, 'ann', 'bo', 'cy');
  assert.throws(() => a.makeRecovery('bo', 'wrong'), /current password/);
  const code = a.makeRecovery('bo', 'secret-1');
  assert.ok(!fs.readFileSync(path.join(dir, 'accounts.json'), 'utf8').includes(code), 'only its hash is kept');
  assert.throws(() => a.recover('bo', 'aaaa-bbbb', 'secret-2'), /go together/);
  assert.throws(() => a.recover('nobody', code, 'secret-2'), /go together/);
  const rev = a.rev('bo');
  a.recover('bo', code.toUpperCase().replaceAll('-', ' '), 'secret-2');
  assert.ok(a.check('bo', 'secret-2') && !a.check('bo', 'secret-1') && a.rev('bo') > rev);
  assert.throws(() => a.recover('bo', code, 'secret-3'), /go together/);
  a.ban('bo', { days: 1, reason: 'x' });
  assert.ok(a.banOf('BO'));
  a.ban('bo', { days: 1e-9 });
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(a.banOf('bo'), null, 'it ran out');
  assert.throws(() => a.ban('ann'), /host/);
  a.remove('cy', 'secret-1');
  assert.throws(() => a.create({ username: 'cy', password: 'secret-1' }), /taken/);
  assert.throws(() => a.create({ username: 'library', password: 'secret-1' }), /taken/, 'the library’s own name');
  assert.throws(() => a.remove('ann', 'secret-1'), /host/);
});

test('invites: each player has a few, each code works once', () => {
  const v = makeInvites({ file: path.join(tempDir('invites'), 'i.json'), each: 1 }), bo = { player: { id: 'bo' }, host: false };
  const code = v.create(bo);
  assert.throws(() => v.create(bo), /all 1/);
  assert.ok(v.open(code.toLowerCase().replace('-', '')) && !v.open('AAAAA-AAAAA') && !v.open(null) && !v.open('constructor'));
  v.use(code, 'cy');
  assert.equal(v.open(code), false);
  assert.equal(v.view(bo).codes[0].usedBy, 'cy');
});

// ---------- the server ----------
const servers = [], cookies = {};
async function serve(config = {}, env = {}) {
  const dir = tempDir('social-server'), port = await freePort(), base = `http://127.0.0.1:${port}`;
  fs.mkdirSync(paths(dir).dir, { recursive: true });
  fs.writeFileSync(paths(dir).index, JSON.stringify(buildIndex(oracleFixture())));
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({ scryfall: { autoRefresh: false }, ...config }));
  fs.mkdirSync(path.join(dir, 'decks'));
  for (const d of [deckOf(db, 'red', { Mountain: 56, 'Lightning Bolt': 4 }), deckOf(db, 'blue', { Island: 56, Counterspell: 4 })]) fs.writeFileSync(path.join(dir, 'decks', `${d.id}.json`), JSON.stringify(d));
  const proc = spawn(process.execPath, [path.join(ROOT, 'server/index.js')], { env: { ...process.env, MTG_CONFIG: path.join(dir, 'config.json'), MTG_DATA: dir, LIBRARY_SYNC: '0', PUBLIC_IP: '0', PORT: String(port), HOST: '127.0.0.1', CLOSE_GRACE: '0', LOGIN_LIMIT: '60', QUEUE_TICK: '100', ...env }, stdio: ['ignore', 'pipe', 'inherit'] });
  servers.push(proc);
  const s = { dir, port, base, out: '' };
  await new Promise((ok, no) => { proc.stdout.on('data', (d) => { s.out += d; if (/listening/.test(s.out)) ok(); }); proc.on('exit', () => no(new Error('no server'))); });
  return s;
}
let S;
before(async () => {
  S = await serve();
  for (const who of ['ann', 'bo', 'cy', 'dee']) cookies[who] = await signUp(S.base, who); // ann is the host
  await befriend(S.base, { ann: cookies.ann, bo: cookies.bo });
});
after(() => { for (const p of servers) p.kill(); });

const api = async (who, method, p, body) => { const r = await fetch(`${S.base}/api/${p}`, { method, headers: { ...(who && { cookie: cookies[who] }), 'content-type': 'application/json' }, body: body && JSON.stringify(body) }); return { status: r.status, body: await r.json() }; };
const get = async (who, p) => (await api(who, 'GET', p)).body;
const listed = async (who, code) => (await get(who, 'games')).find((g) => g.code === code)?.why || null;
async function connect(who) {
  const ws = new WebSocket(S.base.replace('http', 'ws'), { headers: { cookie: cookies[who] } }), inbox = [], waits = new Set();
  ws.on('message', (m) => { inbox.push(JSON.parse(m)); for (const w of [...waits]) w(); });
  const closed = new Promise((ok) => ws.on('close', ok));
  await new Promise((ok, no) => { ws.on('open', ok); ws.on('error', no); });
  const next = (test) => new Promise((ok, no) => {
    const timer = setTimeout(() => { waits.delete(look); no(new Error(`timed out: ${JSON.stringify(inbox.filter((m) => m.type !== 'state')).slice(0, 400)}`)); }, 4000);
    const look = () => { const i = inbox.findIndex(test); if (i < 0) return; clearTimeout(timer); waits.delete(look); ok(inbox.splice(i, 1)[0]); };
    waits.add(look); look();
  });
  return { ws, closed, next, inbox, type: (t) => next((m) => m.type === t), state: (test) => next((m) => m.type === 'state' && test(m.state)).then((m) => m.state), send: (m) => ws.send(JSON.stringify(m)) };
}

test('a private table is listed for its players; friends see it only if the host lets them; anyone sees a public one', async () => {
  const bo = await connect('bo');
  bo.send({ type: 'create' });
  const { code } = await bo.type('joined');
  assert.deepEqual([await listed('bo', code), await listed('ann', code), await listed('cy', code)], ['mine', null, null]);
  await api('bo', 'POST', 'friends', { showPrivate: true });
  assert.deepEqual([await listed('ann', code), await listed('cy', code)], ['friend', null]);
  assert.equal((await get('ann', 'friends')).friends[0].table, code);
  await api('bo', 'POST', 'friends', { showPrivate: false });
  assert.equal(await listed('ann', code), null);
  assert.equal((await get('ann', 'friends')).friends[0].table, undefined);
  // an invitation puts it on one friend's list; strangers can't be sent one
  const ann = await connect('ann');
  bo.send({ type: 'invite', player: 'cy' });
  assert.match((await bo.type('error')).message, /only invite friends/);
  bo.send({ type: 'invite', player: 'ann' });
  assert.deepEqual(await ann.type('invited'), { type: 'invited', code, from: 'Bo', fromId: 'bo', mode: '1v1', seated: 1, seats: 2 });
  assert.equal(await listed('ann', code), 'invited');
  bo.send({ type: 'option', key: 'visibility', value: 'public' });
  await bo.state((s) => s.options.visibility === 'public');
  assert.equal(await listed('cy', code), 'public');
  // the code alone still seats a stranger, but not one the host blocked
  await api('bo', 'POST', 'friends', { block: 'dee' });
  assert.equal(await listed('dee', code), null);
  const dee = await connect('dee');
  dee.send({ type: 'join', code });
  assert.match((await dee.type('error')).message, /No game with code/);
  await api('bo', 'POST', 'friends', { unblock: 'dee' });
  dee.send({ type: 'join', code });
  assert.equal((await dee.type('joined')).code, code);
  for (const c of [ann, bo, dee]) c.ws.close();
});

test('table codes can’t be guessed: wrong ones are counted', async () => {
  const cy = await connect('cy');
  for (let i = 0; i < 21; i++) cy.send({ type: 'join', code: `ZZ${i}` });
  await cy.next((m) => m.type === 'error' && /Too many wrong codes/.test(m.message));
  cy.ws.close();
});

test('decks and records are for friends', async () => {
  const mine = (await api('bo', 'POST', 'decks/import', { name: 'Bo’s Secret', text: '60 Mountain' })).body;
  const has = async (who) => (await get(who, 'decks')).some((d) => d.id === mine.id);
  assert.deepEqual([await has('bo'), await has('ann'), await has('cy')], [true, true, false]);
  assert.equal((await api('cy', 'GET', `decks/${mine.id}`)).status, 404);
  assert.equal((await api('cy', 'POST', `decks/${mine.id}/clone`, {})).status, 404);
  const cy = await connect('cy');
  cy.send({ type: 'create' }); await cy.type('joined');
  cy.send({ type: 'deck', id: mine.id });
  assert.match((await cy.type('error')).message, /No such deck/);
  cy.ws.close();
  assert.equal((await get('cy', 'profile/bo')).limited, true);
  assert.equal((await get('bo', 'profile/ann')).limited, undefined);
  assert.deepEqual((await get('cy', 'me')).players.map((p) => p.id), ['cy'], 'nobody is handed the list of accounts');
  await api('bo', 'POST', 'sets', { name: 'Bo Set' });
  await api('bo', 'POST', 'sets/bo-set/cards', { card: { name: 'Hidden Bear', cost: 'G', type: 'Creature — Bear', pt: '2/2' } });
  const finds = async (who) => (await get(who, 'cards?q=hidden%20bear')).cards.length;
  assert.deepEqual([await finds('bo'), await finds('ann'), await finds('cy')], [1, 1, 0]);
  assert.equal((await api('cy', 'GET', 'sets/bo-set')).status, 404);
  assert.deepEqual((await get('cy', 'sets')).sets, []);
});

test('Find a game: two strangers with ready decks are seated and dealt in; decks for friends are refused', async () => {
  const cy = await connect('cy'), dee = await connect('dee');
  cy.send({ type: 'queue', mode: '1v1', deck: 'nope' });
  assert.match((await cy.type('error')).message, /Pick a deck/);
  cy.send({ type: 'queue', mode: 'commander', deck: 'red' });
  assert.match((await cy.type('error')).message, /isn't legal/);
  cy.send({ type: 'queue', mode: '1v1', deck: 'red' });
  assert.deepEqual((({ waiting, wants }) => [waiting, wants])(await cy.type('queued')), [1, 2]);
  cy.send({ type: 'unqueue' }); await cy.type('unqueued');
  dee.send({ type: 'queue', mode: '1v1', deck: 'blue' });
  assert.equal((await dee.type('queued')).waiting, 1, 'cy had left');
  cy.send({ type: 'queue', mode: '1v1', deck: 'red' });
  const [a, b] = await Promise.all([cy, dee].map((c) => c.state((s) => s.phase === 'mulligan')));
  assert.equal(a.code, b.code);
  assert.deepEqual([a.matched, a.options.sandbox, a.options.visibility], [true, false, 'private']);
  assert.equal(await listed('ann', a.code), null);
  cy.send({ type: 'action', action: { type: 'chat', text: 'something awful' } });
  await dee.next((m) => m.type === 'state' && m.events.some((e) => e.type === 'chat'));
  dee.send({ type: 'queue', mode: '1v1', deck: 'blue' });
  assert.match((await dee.type('error')).message, /in a game/);
  // reported from the table: the host sees the chat
  assert.equal((await api('dee', 'POST', 'players/report', { player: 'cy', reason: 'behaviour', note: 'rude', code: a.code })).status, 201);
  assert.equal((await api('dee', 'POST', 'players/report', { player: 'cy', reason: 'toString' })).status, 400);
  assert.equal((await api('dee', 'GET', 'mod/reports')).status, 403);
  const [r] = (await get('ann', 'mod/reports')).reports;
  assert.deepEqual([r.player, r.by, r.about, r.chat[0].text], ['cy', 'dee', 'Abuse in chat', 'something awful']);
  await api('ann', 'POST', `mod/reports/${r.id}`);
  assert.equal((await get('ann', 'mod/reports')).reports.length, 0);
  dee.send({ type: 'action', action: { type: 'concede' } });
  await cy.state((s) => s.phase === 'ended');
  assert.deepEqual((await get('dee', 'friends')).recent, [{ id: 'cy', name: 'Cy' }], 'people you met');
  await api('dee', 'POST', 'friends', { ask: 'cy' });
  for (const id of ['dee', 'cy']) assert.deepEqual((await get(id, 'friends')).recent, [], 'not offered again once asked');
  for (const c of [cy, dee]) c.ws.close();
});

test('Find a game has a turn clock: someone who does nothing is played on for, then loses on time', async () => {
  const was = S;
  S = await serve({}, { FIND_CLOCK: '1' });
  try {
    for (const who of ['eve', 'fay']) cookies[who] = await signUp(S.base, who);
    const eve = await connect('eve'), fay = await connect('fay');
    for (const c of [eve, fay]) c.send({ type: 'queue', mode: '1v1', deck: c === eve ? 'red' : 'blue' });
    const st = await eve.state((s) => s.phase === 'mulligan' && s.clock?.waiting.length);
    assert.ok(st.clock.on); assert.equal(st.options.turnClock, 1);
    await eve.next((m) => m.type === 'state' && m.events.some((e) => e.type === 'timeout'));
    let end = null;
    for (let i = 0; i < 5 && !end; i++) end = await eve.state((s) => s.phase === 'ended').catch(() => null);
    assert.ok(end, 'the game ends by itself');
    const loser = end.players.find((p) => p.id !== end.winner);
    assert.equal(loser.lossReason, 'time');
    for (const c of [eve, fay]) c.ws.close();
  } finally { S = was; }
});

test('a ban signs them out and keeps them out until it is lifted', async () => {
  const cy = await connect('cy');
  assert.equal((await api('bo', 'POST', 'mod/ban', { player: 'cy' })).status, 403);
  assert.equal((await api('ann', 'POST', 'mod/ban', { player: 'ann' })).status, 400);
  assert.equal((await api('ann', 'POST', 'mod/ban', { player: 'cy', reason: 'Rude', days: 7 })).status, 200);
  assert.equal(await cy.closed, 4001);
  assert.equal((await api('cy', 'GET', 'me')).status, 401);
  const again = () => api(null, 'POST', 'login', { username: 'cy', password: 'pw-cy-1' });
  assert.match((await again()).body.error, /banned until .*Rude/);
  assert.equal((await get('ann', 'mod/players?q=:banned')).players[0].id, 'cy');
  await api('ann', 'POST', 'mod/unban', { player: 'cy' });
  assert.equal((await again()).status, 200);
});

test('a recovery code sets a new password from the login page', async () => {
  const { body: { code } } = await api('dee', 'POST', 'me/recovery', { password: 'pw-dee-1' });
  assert.equal((await get('dee', 'me')).hasRecovery, true);
  assert.equal((await api(null, 'POST', 'recover', { username: 'dee', code: 'wrong', next: 'pw-dee-2' })).status, 400);
  assert.equal((await api(null, 'POST', 'recover', { username: 'dee', code, next: 'pw-dee-2' })).status, 200);
  assert.equal((await api('dee', 'GET', 'me')).status, 401, 'signed out everywhere');
  assert.equal((await api(null, 'POST', 'login', { username: 'dee', password: 'pw-dee-2' })).status, 200);
});

test('deleting an account takes its decks, sets, record and friendships; a set in somebody’s deck still plays', async () => {
  const deck = (await api('ann', 'POST', 'decks', { name: 'Bears', main: [{ card: 'bo-set/hidden-bear', qty: 4 }] })).body;
  await api('bo', 'POST', 'sets', { name: 'Unused' });
  assert.equal((await api('bo', 'POST', 'me/delete', { password: 'wrong' })).status, 400);
  assert.equal((await api('ann', 'POST', 'me/delete', { password: 'pw-ann-1' })).status, 400, 'the host stays');
  const bo = await connect('bo');
  assert.equal((await api('bo', 'POST', 'me/delete', { password: 'pw-bo-1' })).status, 200);
  await bo.closed;
  assert.equal((await api('bo', 'GET', 'me')).status, 401);
  assert.deepEqual((await get('ann', 'friends')).friends, []);
  assert.ok(!(await get('ann', 'decks')).some((d) => d.owner === 'bo'));
  assert.equal(fs.existsSync(path.join(S.dir, 'sets', 'unused')), false);
  assert.equal((await get('ann', `cards/${encodeURIComponent('bo-set/hidden-bear')}`)).name, 'Hidden Bear');
  assert.equal((await get('ann', `decks/${deck.id}`)).main.length, 1);
  assert.equal((await get('cy', 'cards?q=hidden%20bear')).cards?.length ?? 0, 0);
  assert.equal((await api(null, 'POST', 'login', { create: true, username: 'bo', password: 'pw-bo-1' })).status, 400);
});

test('an invite-only server: the first code is printed, and every account needs one', async () => {
  const s = await serve({ signup: 'invite', invitesEach: 1 });
  const first = /invite code: ([A-Z0-9-]+)/.exec(s.out)?.[1] || await new Promise((ok) => setTimeout(() => ok(/invite code: ([A-Z0-9-]+)/.exec(s.out)?.[1]), 300));
  const call = async (p, body, cookie) => { const r = await fetch(`${s.base}/api/${p}`, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', ...(cookie && { cookie }) }, body: body && JSON.stringify(body) }); return { status: r.status, cookie: r.headers.get('set-cookie')?.split(';')[0], ...(await r.json()) }; };
  assert.equal((await call('signup')).signup, 'invite');
  assert.equal((await call('login', { create: true, username: 'eve', password: 'secret-1' })).status, 403);
  const eve = await call('login', { create: true, username: 'eve', password: 'secret-1', invite: first });
  assert.equal(eve.player.host, true);
  assert.equal((await call('login', { create: true, username: 'fay', password: 'secret-1', invite: first })).status, 403, 'used');
  const { code } = await call('invites', {}, eve.cookie);
  assert.equal((await call('login', { create: true, username: 'f', password: 'secret-1', invite: code })).status, 400);
  const fay = await call('login', { create: true, username: 'fay', password: 'secret-1', invite: code });
  assert.equal(fay.status, 200, 'a refused name didn’t spend the code');
  assert.equal((await call('invites', null, fay.cookie)).left, 1);
});
