// The Tutorial game (public/guide-data.js, server/practice.js setupTutorial, the 'practice' message with
// tutorial: true): a whole game against the practice bot from a set start, with the coach walking the
// learner through the opening turns one step at a time and pointing at what to click.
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
import { decide } from '../server/game/bot.js';
import { scriptStatus } from '../server/cards/status.js';
import { practiceDecks, setupTutorial } from '../server/practice.js';
import { TUTORIAL, GUIDE_STEPS, guideTip, newProgress, saveProgress } from '../public/guide-data.js';
import { coachTip } from '../public/table/coach-data.js';
import { buildIndex, paths } from '../server/scryfall/index.js';
import { oracleFixture, tempDir, fixtureDb, signUp, freePort } from './helpers.js';

const db = fixtureDb();

function tutorialGame() {
  const { you, bot } = practiceDecks(db);
  const g = new Game('TUTO', { db });
  g.practice = true;
  const me = g.addPlayer('Learner', { account: 'learner' }).id;
  const b = g.addPlayer('Practice bot', { bot: true }).id;
  g.chooseDeck(me, you); g.setReady(me, true);
  g.chooseDeck(b, bot); g.setReady(b, true);
  g.start({}, { db, first: me });
  setupTutorial(g, db, TUTORIAL, { you: me, bot: b });
  return { g, me, bot: b };
}
const names = (g, uids) => uids.map((u) => g.cardName(g.objects.get(u)));

test('the tutorial starts on the learner\'s first main phase, with the set hands and draws', () => {
  const { g, me, bot } = tutorialGame();
  assert.equal(g.phase, 'playing');
  assert.deepEqual(g.turn, { ...g.turn, number: 1, active: me, step: 'main1' });
  for (const [pid, side, deck] of [[me, TUTORIAL.you, practiceDecks(db).you], [bot, TUTORIAL.bot, practiceDecks(db).bot]]) {
    const z = g.zones.byPlayer[pid];
    assert.deepEqual(names(g, z.hand), side.hand);
    assert.deepEqual(names(g, z.library.slice(0, side.top.length)), side.top, 'the next draws, in order');
    assert.equal(z.hand.length + z.library.length, 60, 'the whole practice deck');
    const count = (list) => list.reduce((m, n) => m.set(n, (m.get(n) || 0) + 1), new Map());
    assert.deepEqual(count(names(g, [...z.hand, ...z.library])), new Map(deck.main.map((e) => [e.name, e.qty])), 'the same cards as the deck');
    for (const n of [...side.hand, ...side.top]) assert.equal(scriptStatus(db.named(n)), 'full', n);
  }
  assert.equal(g.zones.battlefield.length, 0);
  assert.deepEqual(g.trig, []);
  const st = g.stateFor(me);
  assert.equal(st.tutorial, true);
  assert.equal(st.practice, true);
  assert.equal(st.lesson, null);
  // the rest of each deck is shuffled: two games differ below the set draws
  const other = tutorialGame();
  assert.notDeepEqual(names(other.g, other.g.zones.byPlayer[other.me].library), names(g, g.zones.byPlayer[me].library));
});

// The learner does what each step says, by the glow: the land or creature it points at, the attacker,
// End turn, "Got it"; anything else (blocks, windows, later turns) as the bot would.
function follow(g, me, tip, prog) {
  const st = g.stateFor(me);
  if (tip?.guide?.ack) { prog.acked.add(tip.guide.step); return true; }
  const t = tip?.target;
  if (t?.uids && st.turn.active === me) {
    const uid = t.uids[0];
    const o = g.objects.get(uid);
    const faces = st.mana.castable[uid];
    if (faces?.some((f) => f.land)) { g.act(me, { type: 'move', uid, to: 'battlefield' }); return true; }
    if (faces?.some((f) => f.permanent && !f.targets)) { g.act(me, { type: 'cast', uid, face: faces[0].face }); return true; }
    if (o?.zone === 'battlefield' && st.turn.step === 'attackers') { g.act(me, { type: 'attack', uid, target: g.players.find((p) => p.id !== me).id }); return true; }
  }
  if (t?.sel === '.tb-endturn' && st.turn.active === me && !st.priority?.mine && !st.zones.stack.length) { g.act(me, { type: 'endTurn' }); return true; }
  if (t?.sel === '[data-act="primary"]' && tip.guide?.step === 'tocombat') { g.act(me, { type: 'nextStep', to: 'attackers' }); return true; }
  if (t?.sel === '[data-act="primary"]' && tip.guide?.step === 'attackers') { g.act(me, { type: 'declareAttackers' }); return true; }
  return false;
}

function run(seed, { check } = {}) {
  let s = seed;
  const rng = () => { const [v, n] = mulberry(s); s = n; return v; };
  const { g, me, bot } = tutorialGame();
  const prog = newProgress();
  const order = [];
  const tips = [];
  for (let i = 0; i < 20000 && g.phase !== 'ended'; i++) {
    const tip = coachTip(g.stateFor(me), me, prog);
    if (tip) {
      tips.push(tip);
      const st = tip.guide?.step;
      if (st && order.at(-1) !== st) order.push(st);
      check?.(tip, g);
    }
    if (follow(g, me, tip, prog)) continue;
    let acted = false;
    for (const pid of [me, bot]) {
      const a = decide(g, pid, rng);
      if (!a) continue;
      g.act(pid, a); acted = true; break;
    }
    if (!acted) g.tick(g.priority?.endsAt ?? Date.now());
  }
  tips.push(coachTip(g.stateFor(me), me, prog));
  return { g, me, prog, order, tips };
}

const SPINE = ['welcome', 'land1', 'end1', 'bot1', 'draw', 'land2', 'cast1', 'sick', 'bot2', 'land3', 'tocombat', 'attackers', 'damage', 'main2', 'end3', 'free'];

test('following the guide walks through every opening step in order, then the game plays out', () => {
  assert.equal(GUIDE_STEPS, SPINE.length);
  const moments = new Set();
  let whole = 0; // games that showed every step
  for (let i = 0; i < 5; i++) {
    const { g, me, order, tips } = run(SEED ^ (0x707 + i), {
      check: (tip) => {
        assert.ok(tip.title && tip.text, JSON.stringify(tip));
        assert.doesNotMatch(tip.text, /undefined|null|NaN|\[object/, tip.text);
        if (tip.guide?.n) assert.equal(tip.guide.of, SPINE.length);
        if (tip.target?.uids) assert.ok(tip.target.uids.length && tip.target.uids.every((u) => typeof u === 'string'));
      },
    });
    const spine = order.filter((s) => SPINE.includes(s)).filter((s, j, a) => s !== a[j - 1]); // a moment may come between
    // Giant Growth in the first fight (the guide's own tip there) spends the mana for the creature after combat: that step goes by
    const grew = order.indexOf('growth') > 0 && order.indexOf('growth') < order.indexOf('end3') && !order.includes('main2');
    if (!grew) whole++;
    assert.deepEqual(spine, SPINE.filter((x) => !grew || x !== 'main2'), `game ${i}: ${order.join(' ')}`);
    if (grew) assert.ok(g.zones.byPlayer[me].graveyard.some((u) => g.cardName(g.objects.get(u)) === 'Giant Growth'), `game ${i}: Giant Growth was cast`);
    for (const s of order) if (!SPINE.includes(s)) moments.add(s);
    assert.equal(g.phase, 'ended', `game ${i} ended`);
    // the learner did what the steps asked: three lands and the Bears by turn 5, and attacked the bot
    assert.ok(g.events.some((e) => /Learner.*(attacks|attacking)/i.test(e.text || '')) || g.players.find((p) => p.id !== me).life < 20);
    const last = tips.at(-1);
    assert.match(last.id, /^guide:end:(won|lost)$/);
  }
  assert.ok(whole >= 1, 'a game with every step');
  for (const m of ['stack', 'attacked']) assert.ok(moments.has(m), `the "${m}" moment came up: ${[...moments].join(', ')}`);
});

test('each opening step points at the right thing', () => {
  const seen = {};
  run(SEED ^ 0x51ab, { check: (tip, g) => { if (tip.guide?.step && !seen[tip.guide.step]) seen[tip.guide.step] = { tip, names: (tip.target?.uids || []).map((u) => g.cardName(g.objects.get(u))) }; } });
  assert.deepEqual(seen.land1.names, ['Forest']);
  assert.deepEqual(seen.land2.names, ['Mountain']);
  assert.deepEqual(seen.cast1.names, ['Grizzly Bears']);
  assert.deepEqual(seen.land3.names, ['Forest']);
  assert.deepEqual(seen.attackers.names, ['Grizzly Bears']);
  assert.deepEqual(seen.end1.tip.target, { sel: '.tb-endturn' });
  assert.deepEqual(seen.tocombat.tip.target, { sel: '[data-act="primary"]' });
  assert.equal(seen.welcome.tip.guide.ack, 'Let’s play');
  assert.equal(seen.welcome.tip.target, null);
  assert.equal(seen.welcome.tip.guide.n, 1);
});

test('a step waits for "Got it", and a step whose turn has gone by is skipped', () => {
  const { g, me } = tutorialGame();
  const prog = newProgress();
  const st = g.stateFor(me);
  assert.equal(guideTip(st, me, prog).guide.step, 'welcome');
  assert.equal(guideTip(st, me, prog).guide.step, 'welcome', 'still there until acknowledged');
  prog.acked.add('welcome');
  assert.equal(guideTip(st, me, prog).guide.step, 'land1');
  // ending the turn without a land: the land step is gone, and the bot's-turn step is up
  g.act(me, { type: 'endTurn' });
  const later = guideTip(g.stateFor(me), me, prog);
  assert.ok(prog.done.has('land1') && prog.done.has('end1'));
  assert.notEqual(later?.guide?.step, 'land1');
  // progress survives a round trip through storage
  const again = newProgress(JSON.parse(JSON.stringify(saveProgress(prog))));
  assert.deepEqual([...again.done].sort(), [...prog.done].sort());
  assert.deepEqual([...again.acked], [...prog.acked]);
});

test('the guide speaks only in the tutorial, and a rematch is a plain practice game', () => {
  const { g, me } = tutorialGame();
  assert.equal(guideTip({ ...g.stateFor(me), tutorial: false }, me, newProgress()), null);
  assert.equal(guideTip(g.stateFor(me), null, newProgress()), null);
  assert.match(coachTip(g.stateFor(me), me).id, /^guide:/, 'the coach hands the tutorial to the guide');
  g.act(me, { type: 'concede' });
  assert.equal(g.phase, 'ended');
  assert.equal(coachTip(g.stateFor(me), me).id, 'guide:end:lost');
  g.act(me, { type: 'rematch' });
  assert.equal(g.tutorial, false);
  assert.equal(g.stateFor(me).tutorial, false);
});

test('practice tips point at what to click', () => {
  const { g, me } = tutorialGame();
  g.tutorial = false; // the plain coach, on the same board
  const tip = coachTip(g.stateFor(me), me);
  assert.equal(tip.id, 'land:1');
  assert.equal(tip.target.uids.length, 1);
  assert.match(g.cardName(g.objects.get(tip.target.uids[0])), /Forest|Mountain/);
});

// ---------- over the server ----------
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = await freePort();
let proc, cookie;

before(async () => {
  const dataDir = tempDir('tutorial');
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
  cookie = await signUp(`http://127.0.0.1:${PORT}`, 'learner');
});
after(() => proc?.kill());

test('the practice message with tutorial: true starts the Tutorial game', async () => {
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
  ws.send(JSON.stringify({ type: 'practice', tutorial: true }));
  const one = await next((m) => m.type === 'joined');
  const { state } = await next((m) => m.type === 'state' && m.state.code === one.code);
  assert.equal(state.phase, 'playing');
  assert.equal(state.tutorial, true);
  assert.equal(state.lesson, null);
  assert.equal(state.turn.active, one.playerId);
  assert.equal(state.turn.step, 'main1');
  assert.deepEqual(state.zones.byPlayer[one.playerId].hand.map((u) => state.cards[state.objects[u].card].name), TUTORIAL.you.hand);
  assert.equal(state.options.responseWindow, 8, 'the longest window, to read what is on the stack');
  ws.close();
});
