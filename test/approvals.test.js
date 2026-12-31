// Decks with custom cards (server/approvals.js): sent for review, answered, and what a table lets you play.
import './seed.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';
import { buildIndex, paths } from '../server/scryfall/index.js';
import { outcomesOf, applyOutcome } from '../server/profiles-store.js';
import { oracleFixture, tempDir, signUp, befriend, freePort } from './helpers.js';

const PORT = await freePort(), BASE = `http://127.0.0.1:${PORT}`;
const CARD = { name: 'Eager Padawan', cost: 'W', type: 'Creature — Human Jedi', pt: '2/1', text: 'Vigilance' };
const cookies = {};
let proc, deck, plains;
async function api(who, method, url, body) {
  const r = await fetch(`${BASE}/api/${url}`, { method, headers: { cookie: cookies[who], 'content-type': 'application/json' }, ...(body && { body: JSON.stringify(body) }) });
  return { status: r.status, ...await r.json().then((x) => (Array.isArray(x) ? { list: x } : x)) };
}
const review = (who, body) => api(who, 'POST', `reviews/${deck.id}`, body);
const status = async (who = 'bo') => (await api(who, 'GET', `reviews/${deck.id}`)).review;

before(async () => {
  const dir = tempDir('approvals');
  fs.mkdirSync(paths(dir).dir, { recursive: true });
  fs.writeFileSync(paths(dir).index, JSON.stringify(buildIndex(oracleFixture())));
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({ hosts: ['ann'], scryfall: { autoRefresh: false } }));
  proc = spawn(process.execPath, [path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'server/index.js')], { env: { ...process.env, MTG_CONFIG: path.join(dir, 'config.json'), MTG_DATA: dir, LIBRARY_SYNC: '0', SIM_GAMES: '3', PORT: String(PORT), HOST: '127.0.0.1', PUBLIC_IP: '0' }, stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((ok, no) => { proc.stdout.on('data', (d) => /listening/.test(d) && ok()); proc.on('exit', () => no(new Error('no server'))); });
  for (const who of ['ann', 'bo', 'cy']) cookies[who] = await signUp(BASE, who);
  await befriend(BASE, cookies);
  assert.equal((await api('bo', 'POST', 'sets', { name: 'Star Wars' })).status, 201);
  assert.equal((await api('bo', 'POST', 'sets/star-wars/cards', { card: CARD })).saved, 'eager-padawan');
  plains = (await api('bo', 'GET', 'cards/named?name=Plains')).id;
  deck = await api('bo', 'POST', 'decks', { name: 'Jedi', format: 'constructed', main: [{ card: 'star-wars/eager-padawan', qty: 4 }, { card: plains, qty: 56 }] });
  assert.equal(deck.status, 201);
});
after(() => proc?.kill());

// A player at a table; `until` waits for a state that passes.
async function sit(who, code = null) {
  const ws = new WebSocket(`ws://127.0.0.1:${PORT}`, { headers: { cookie: cookies[who] } });
  const p = { who, errors: [], state: null, waits: [], send: (m) => ws.send(JSON.stringify(m)), act: (a) => p.send({ type: 'action', action: a }), close: () => ws.close(),
    me: () => p.state.players.find((x) => x.account === who),
    until: (test, what) => new Promise((ok, no) => { const t = setTimeout(() => no(new Error(`${who} never saw: ${what}; errors ${p.errors}`)), 5000); const w = () => { if (p.state && test(p.state)) { clearTimeout(t); p.waits = p.waits.filter((x) => x !== w); ok(p.state); } }; p.waits.push(w); w(); }),
    error: async (re) => { for (let i = 0; i < 100; i++) { if (p.errors.some((e) => re.test(e))) { p.errors = []; return; } await new Promise((r) => setTimeout(r, 25)); } throw new Error(`no error like ${re}: ${p.errors}`); } };
  ws.on('message', (m) => { const x = JSON.parse(m); if (x.type === 'error') p.errors.push(x.message); if (x.type === 'state') { p.state = x.state; for (const w of [...p.waits]) w(); } });
  await new Promise((r) => ws.on('open', r));
  p.send(code ? { type: 'join', code } : { type: 'create' });
  await p.until(() => true, 'the table');
  return p;
}

test('a draft is its owner’s alone, and only its owner sends it', async () => {
  assert.equal((await status()).status, 'draft');
  assert.equal((await api('ann', 'GET', `reviews/${deck.id}`)).status, 404);
  assert.ok(!(await api('ann', 'GET', 'decks')).list.some((d) => d.id === deck.id), 'not in a friend’s library');
  assert.equal((await api('bo', 'GET', 'decks')).list.find((d) => d.id === deck.id).approval.status, 'draft');
  assert.equal((await review('ann', { submit: true })).status, 404);
  const real = await api('bo', 'POST', 'decks', { name: 'Plains', format: 'constructed', main: [{ card: plains, qty: 60 }] });
  assert.equal((await api('bo', 'POST', `reviews/${real.id}`, { submit: true })).status, 404, 'real cards need no review');
  const sent = await review('bo', { submit: true });
  assert.equal(sent.review.status, 'in-review');
  assert.deepEqual(sent.review.reviewers.map((r) => r.id).sort(), ['ann', 'cy']);
  assert.equal((await api('ann', 'GET', 'reviews')).waiting, 1);
  assert.equal((await api('bo', 'GET', 'reviews')).waiting, 0);
  assert.equal((await review('bo', { submit: true })).status, 400, 'once');
});

test('asking for changes needs a reason; fixing the card sends it round again and shows what changed', async () => {
  const { stamp } = await status('ann');
  assert.match((await review('ann', { verdict: 'changes', stamp })).error, /what you’d change/);
  assert.equal((await review('bo', { verdict: 'approve', stamp })).status, 403, 'not your own');
  assert.equal((await review('ann', { verdict: 'changes', stamp, card: 'star-wars/eager-padawan', text: 'A 2/1 for one with vigilance?' })).review.status, 'changes');
  assert.equal((await review('cy', { verdict: 'approve', stamp })).review.status, 'changes');
  await api('bo', 'PUT', 'sets/star-wars/cards/eager-padawan', { card: { ...CARD, pt: '1/1' } });
  const now = await status('ann');
  assert.equal(now.status, 'in-review');
  assert.ok(now.reviewers.every((r) => !r.verdict), 'cy looks again too');
  assert.deepEqual(now.since.cards, [{ card: 'star-wars/eager-padawan', fields: [{ field: 'pt', from: ['2', '1'], to: ['1', '1'] }] }]);
  assert.equal(now.comments[0].card, 'star-wars/eager-padawan');
  assert.equal((await review('ann', { verdict: 'approve', stamp })).status, 409, 'an answer to what it was');
  for (const who of ['ann', 'cy']) assert.equal((await review(who, { verdict: 'approve', stamp: now.stamp })).status, 200);
  assert.equal((await status()).status, 'approved');
});

test('changing a custom keyword, or the list, needs a new look', async () => {
  await api('bo', 'PUT', 'sets/star-wars', { keywords: [{ name: 'Force', param: 'N', glossary: 'Win the game.' }] });
  const a = await status('ann');
  assert.equal(a.status, 'in-review'); assert.equal(a.since.words[0].to, 'Win the game.');
  const { id, main } = await api('bo', 'GET', `decks/${deck.id}`);
  await api('bo', 'PUT', `decks/${id}`, { name: 'Jedi', format: 'constructed', main: [{ ...main[0], qty: 3 }, { ...main[1], qty: 57 }] });
  assert.equal((await status()).status, 'draft');
  await api('bo', 'PUT', `decks/${id}/cosmetics`, {});
  await review('bo', { submit: true });
  const b = await status('ann');
  assert.deepEqual(b.since.main, [{ card: 'star-wars/eager-padawan', from: 4, to: 3 }, { card: plains, from: 56, to: 57 }]);
});

test('a table takes only approved decks, unless everyone at it agrees; against bots nobody has to', async () => {
  const bo = await sit('bo');
  bo.send({ type: 'deck', id: deck.id });
  await bo.until(() => bo.me().deck === deck.id, 'my own deck, alone at the table');
  assert.ok(!bo.me().unapproved);
  const ann = await sit('ann', bo.state.code);
  await bo.until(() => bo.me().unapproved, 'unapproved once ann sits down');
  bo.send({ type: 'deck', id: deck.id }); await bo.error(/not everyone has approved/);
  const plain = (await api('bo', 'GET', 'decks')).list.find((d) => d.name === 'Plains').id;
  ann.send({ type: 'deck', id: plain });
  await ann.until(() => ann.me().deck, 'ann’s deck');
  for (const p of [bo, ann]) p.act({ type: 'ready', ready: true });
  await bo.until((s) => s.players.every((p) => p.ready), 'both ready');
  bo.send({ type: 'start' }); await bo.error(/isn't legal.*approved/);
  bo.send({ type: 'option', key: 'approvedOnly', value: false });
  await bo.until((s) => s.options.approvedOnly === false, 'the switch off');
  bo.send({ type: 'start' }); await bo.error(/Bo and Ann to allow|Ann and Bo to allow/);
  bo.act({ type: 'allowUnapproved', on: true }); ann.act({ type: 'allowUnapproved', on: true });
  await bo.until((s) => s.players.every((p) => p.allowUnapproved), 'both agreed');
  bo.send({ type: 'start' });
  await ann.until((s) => s.phase !== 'lobby' && s.playtest, 'a playtest game');
  bo.close(); ann.close();
});

test('once approved, any table takes it; taking it back makes it a draft', async () => {
  const { stamp } = await status('ann');
  for (const who of ['ann', 'cy']) await review(who, { verdict: 'approve', stamp });
  const bo = await sit('bo'), ann = await sit('ann', bo.state.code);
  await bo.until((s) => s.players.length === 2, 'two of us');
  bo.send({ type: 'deck', id: deck.id });
  await bo.until(() => bo.me().deck === deck.id && !bo.me().unapproved, 'the approved deck');
  assert.equal((await api('bo', 'DELETE', `reviews/${deck.id}`)).review.status, 'draft');
  await ann.until((s) => s.players.some((p) => p.unapproved), 'no longer approved');
  assert.equal((await status()).comments.length, 1, 'what was said stays');
  bo.close(); ann.close();
});

test('a sim report plays the baselines, and goes when the deck changes', async () => {
  const had = await api('bo', 'GET', `reviews/${deck.id}`);
  assert.equal(had.sim.no, null);
  assert.equal(had.hints['star-wars/eager-padawan'].length, 1, 'and power hints come with each custom card');
  assert.ok((await review('bo', { sim: true })).sim.running);
  let r;
  for (let i = 0; i < 240 && !(r = (await status()).sim); i++) await new Promise((ok) => setTimeout(ok, 250));
  assert.deepEqual(r.against.map((a) => a.id), ['baseline-red-aggro', 'baseline-wu-control', 'baseline-bg-midrange']);
  assert.ok(r.against.every((a) => a.wins + a.losses + a.draws + a.unfinished === 1));
  await review('bo', { submit: true });
  assert.ok((await status()).sim, 'sending it changes nothing in it');
  await api('bo', 'PUT', 'sets/star-wars/cards/eager-padawan', { card: { ...CARD, text: 'Wave your arms.' } });
  const now = await api('bo', 'GET', `reviews/${deck.id}`);
  assert.equal(now.review.sim, undefined);
  assert.match(now.sim.no, /Eager Padawan by hand/);
  assert.equal((await review('bo', { sim: true })).status, 400);
});

test('a playtest game is marked on the record', () => {
  const seat = (id) => ({ id, account: id, name: id, deck: 'd', deckName: 'D', lost: id === 'b' });
  const [o] = outcomesOf({ phase: 'ended', playtest: true, options: { mode: '1v1' }, players: [seat('a'), seat('b')], results: {} });
  assert.equal(o.playtest, true);
  assert.equal(applyOutcome({ games: 0, wins: 0, byDeck: {}, byMode: {}, recent: [] }, o).recent[0].playtest, true);
});
