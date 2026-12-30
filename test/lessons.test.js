// Lessons (public/lesson-data.js, server/practice.js setupLesson, the 'practice' message with a lesson):
// a set-up board for one idea, won this turn by the right play. Each lesson's winning line is played on
// the engine here, the coach follows it, and a wrong line ends in "Try again".
import './seed.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';
import { Game } from '../server/game/engine.js';
import { decide } from '../server/game/bot.js';
import { scriptStatus } from '../server/cards/status.js';
import { practiceDecks, setupLesson, lessonFirst } from '../server/practice.js';
import { LESSONS, lessonById, nextLesson, lessonResult } from '../public/lesson-data.js';
import { coachTip } from '../public/table/coach-data.js';
import { entryByKey } from '../public/wiki-data.js';
import { buildIndex, paths } from '../server/scryfall/index.js';
import { oracleFixture, tempDir, fixtureDb, signUp, freePort } from './helpers.js';

const db = fixtureDb();

function lessonGame(id) {
  const { you, bot } = practiceDecks(db);
  const g = new Game('LESS', { db });
  g.practice = true;
  const me = g.addPlayer('Learner', { account: 'learner' });
  const b = g.addPlayer('Practice bot', { bot: true });
  g.chooseDeck(me.id, you); g.setReady(me.id, true);
  g.chooseDeck(b.id, bot); g.setReady(b.id, true);
  g.start({}, { db, first: lessonFirst(lessonById(id), { you: me.id, bot: b.id }) });
  setupLesson(g, db, lessonById(id), { you: me.id, bot: b.id });
  const named = (pid, name, zone = 'battlefield') => {
    const list = zone === 'battlefield' ? g.zones.battlefield : g.zones.byPlayer[pid][zone];
    return list.filter((u) => g.objects.get(u).controller === pid || zone !== 'battlefield').filter((u) => g.cardName(g.objects.get(u)) === name);
  };
  return { g, me: me.id, bot: b.id, named };
}

// Play on from here as the bot would answer, the learner only letting windows run out and moving to
// the next step, until the lesson is decided. Every coach tip on the way is checked.
function finish(g, me, bot, look = () => {}) {
  for (let i = 0; i < 200 && lessonResult(g.stateFor(me), me) === 'playing'; i++) {
    look();
    const a = decide(g, bot, () => 0.5);
    if (a) { g.act(bot, a); continue; }
    if (g.priority) g.tick(g.priority.endsAt);
    else g.act(me, { type: 'nextStep' });
  }
  look();
  return lessonResult(g.stateFor(me), me);
}
const attackWith = (g, me, bot, uids) => {
  g.act(me, { type: 'nextStep', to: 'attackers' });
  for (const uid of uids) g.act(me, { type: 'attack', uid, target: bot });
  g.act(me, { type: 'declareAttackers' });
};
const resolveStack = (g) => { for (let i = 0; i < 20 && g.zones.stack.length; i++) g.tick(g.priority.endsAt); };

const LINES = {
  'first-attack': ({ g, me, bot, named }) => attackWith(g, me, bot, named(me, 'Grizzly Bears')),
  haste: ({ g, me, bot, named }) => {
    g.act(me, { type: 'cast', uid: named(me, 'Monastery Swiftspear', 'hand')[0] });
    resolveStack(g);
    attackWith(g, me, bot, named(me, 'Monastery Swiftspear'));
  },
  flying: ({ g, me, bot, named }) => attackWith(g, me, bot, named(me, 'Wind Drake')),
  menace: ({ g, me, bot, named }) => {
    attackWith(g, me, bot, named(me, 'Boggart Brute'));
    // the Turtle alone can't block it (tried on a copy of the board)
    const t = lessonGame('menace');
    t.g.act(t.bot, { type: 'stops', skip: false }); // ask it anyway: with nothing that can block, blocks go by
    attackWith(t.g, t.me, t.bot, t.named(t.me, 'Boggart Brute'));
    assert.throws(() => { t.g.act(t.bot, { type: 'block', uid: t.named(t.bot, 'Horned Turtle')[0], attacker: t.named(t.me, 'Boggart Brute')[0] }); t.g.act(t.bot, { type: 'declareBlockers' }); }, /menace/);
  },
  trample: ({ g, me, bot, named }) => {
    attackWith(g, me, bot, named(me, 'Rampaging Baloths'));
    g.act(bot, { type: 'block', uid: named(bot, 'Horned Turtle')[0], attacker: named(me, 'Rampaging Baloths')[0] }); // the bot's best try: a chump block
    g.act(bot, { type: 'declareBlockers' });
  },
  aura: ({ g, me, bot, named }) => {
    const [angel] = named(bot, 'Serra Angel');
    g.act(me, { type: 'cast', uid: named(me, 'Pacifism', 'hand')[0], targets: [angel] });
    resolveStack(g);
    assert.equal(g.objects.get(named(me, 'Pacifism')[0]).attachedTo, angel);
    attackWith(g, me, bot, [...named(me, 'Grizzly Bears'), ...named(me, 'Gray Ogre')]);
    assert.throws(() => g.act(bot, { type: 'block', uid: angel, attacker: named(me, 'Gray Ogre')[0] }), undefined, 'the Angel can\'t block');
  },
  blocking: ({ g, me, bot, named }) => {
    const [turtle] = named(me, 'Horned Turtle'), [bears] = named(me, 'Grizzly Bears');
    assert.throws(() => g.act(me, { type: 'block', uid: turtle, attacker: named(bot, 'Wind Drake')[0] }), /flying/i, 'no blocking the flier');
    g.act(me, { type: 'block', uid: turtle, attacker: named(bot, 'Gray Ogre')[0] });
    g.act(me, { type: 'block', uid: bears, attacker: named(bot, 'Grizzly Bears')[0] });
    g.act(me, { type: 'declareBlockers' });
  },
  'first-strike': ({ g, me, bot, named }) => {
    g.act(me, { type: 'block', uid: named(me, 'Ash Zealot')[0], attacker: named(bot, 'Grizzly Bears')[0] });
    g.act(me, { type: 'declareBlockers' });
  },
  deathtouch: ({ g, me, bot, named }) => {
    g.act(me, { type: 'block', uid: named(me, 'Typhoid Rats')[0], attacker: named(bot, 'Craw Wurm')[0] });
    g.act(me, { type: 'declareBlockers' });
  },
  'the-stack': ({ g, me, bot, named }) => {
    const bolt = g.zones.stack.at(-1);
    assert.equal(g.cardName(g.objects.get(bolt)), 'Lightning Bolt');
    assert.ok(g.priority.endsAt - Date.now() > 60000, 'the window waits for the learner');
    g.act(me, { type: 'cast', uid: named(me, 'Counterspell', 'hand')[0], targets: [bolt] });
  },
  burn: ({ g, me, bot, named }) => g.act(me, { type: 'cast', uid: named(me, 'Lightning Bolt', 'hand')[0], targets: [bot] }),
  equipment: ({ g, me, bot, named }) => {
    const [eq] = named(me, 'Bonesplitter'), [bears] = named(me, 'Grizzly Bears');
    const ab = g.stateFor(me).mana.abilities[eq].find((a) => /equip/i.test(a.text));
    assert.ok(ab?.ok, 'Equip can be paid');
    g.act(me, { type: 'activate', uid: eq, index: ab.index, targets: [bears] });
    resolveStack(g);
    assert.equal(g.objects.get(eq).attachedTo, bears);
    attackWith(g, me, bot, [bears]);
  },
  'pump-timing': ({ g, me, bot, named }) => {
    const mine = [...named(me, 'Grizzly Bears'), ...named(me, 'Gray Ogre')];
    attackWith(g, me, bot, mine);
    const castNow = () => g.stateFor(me).mana.castable[named(me, 'Giant Growth', 'hand')[0]]?.some((f) => f.ok && f.now);
    assert.ok(!castNow(), 'no trick until the bot has blocked (rule 509.1)');
    for (let i = 0; i < 5 && g.stateFor(me).combat.waiting.length; i++) g.act(bot, decide(g, bot, () => 0.5));
    assert.ok(castNow(), 'blocks are in: now the trick');
    const free = mine.find((u) => !g.objects.get(u).blocked);
    assert.ok(free, 'the Turtle blocks one attacker at most');
    g.act(me, { type: 'cast', uid: named(me, 'Giant Growth', 'hand')[0], targets: [free] });
  },
};

test('the lessons: unique ids, a winning line each, real wiki pages, cards the engine runs', () => {
  assert.equal(new Set(LESSONS.map((l) => l.id)).size, LESSONS.length);
  assert.deepEqual(Object.keys(LINES).sort(), LESSONS.map((l) => l.id).sort(), 'a test line for every lesson');
  for (const l of LESSONS) {
    for (const k of ['title', 'blurb', 'brief', 'goal', 'hint', 'takeaway']) assert.ok(l[k], `${l.id}: ${k}`);
    assert.ok(entryByKey(l.wiki), `${l.id}: no wiki entry ${l.wiki}`);
    for (const side of [l.you, l.bot]) {
      for (const name of [...side.battlefield, ...side.hand]) {
        const c = db.named(name);
        assert.ok(c, `${l.id}: ${name} is in the card index`);
        assert.equal(scriptStatus(c), 'full', `${l.id}: ${name} runs by itself`);
      }
    }
  }
  assert.equal(nextLesson(LESSONS[0].id), LESSONS[1]);
  assert.equal(nextLesson(LESSONS.at(-1).id), null);
  assert.equal(lessonById('nope'), null);
});

test('a lesson starts on its board: turn 1 under way, no mulligans, nothing summoning sick', () => {
  for (const l of LESSONS) {
    const { g, me, bot } = lessonGame(l.id);
    const st = g.stateFor(me);
    assert.equal(st.phase, 'playing');
    assert.equal(st.lesson, l.id);
    if (l.bot.cast) { // the bot's turn 1, its spell on the stack, the learner's window open
      assert.deepEqual([st.turn.number, st.turn.active, st.turn.step], [1, bot, 'main1']);
      assert.equal(g.zones.stack.length, 1);
      assert.equal(st.priority.mine, true);
    } else if (l.defend) { // the bot's turn 1, its attackers declared, waiting for the learner's blocks
      assert.deepEqual([st.turn.number, st.turn.active, st.turn.step], [1, bot, 'blockers']);
      assert.deepEqual(st.combat.waiting, [me]);
      assert.equal(g.zones.battlefield.filter((u) => g.objects.get(u).attacking === me).length, l.bot.attack.length);
    } else assert.deepEqual([st.turn.number, st.turn.active, st.turn.step], [1, me, 'main1']);
    assert.deepEqual([me, bot].map((id) => st.players.find((p) => p.id === id).life), [l.you.life, l.bot.life]);
    for (const [pid, side] of [[me, l.you], [bot, l.bot]]) {
      const field = g.zones.battlefield.map((u) => g.objects.get(u)).filter((o) => o.controller === pid);
      assert.deepEqual(field.map((o) => g.cardName(o)).sort(), [...side.battlefield].sort(), `${l.id}: battlefield`);
      assert.ok(field.every((o) => !o.summoningSick && (!o.tapped || o.attacking || (pid === bot && l.bot.cast))), `${l.id}: ready to go`); // (the bot paid for its spell)
      const cast = pid === bot && l.bot.cast ? [l.bot.cast.name] : [];
      assert.deepEqual(g.zones.byPlayer[pid].hand.map((u) => g.cardName(g.objects.get(u))).sort(), side.hand.filter((n) => !cast.includes(n)).sort(), `${l.id}: hand`);
      assert.equal(g.zones.byPlayer[pid].library.length, 10, 'basic lands to draw');
    }
    assert.equal(lessonResult(st, me), 'playing');
    assert.ok(g.events.some((e) => (e.text || '').startsWith(`Lesson: ${l.title}`)));
  }
});

test('each lesson is won by its line, with the coach on the lesson all the way', () => {
  for (const l of LESSONS) {
    const run = lessonGame(l.id);
    const { g, me, bot } = run;
    const ids = [];
    const look = () => {
      const tip = coachTip(g.stateFor(me), me);
      assert.ok(tip, `${l.id}: a tip`);
      assert.doesNotMatch(`${tip.text} ${tip.step || ''}`, /undefined|null|NaN/);
      if (tip.wiki) assert.ok(entryByKey(tip.wiki), `no wiki entry ${tip.wiki}`);
      assert.equal(tip.lesson.id, l.id);
      ids.push(tip.id);
    };
    look();
    const first = coachTip(g.stateFor(me), me);
    assert.equal(first.title, l.title);
    assert.equal(first.lesson.state, 'playing');
    assert.equal(first.lesson.goal, l.goal);
    LINES[l.id](run);
    assert.equal(finish(g, me, bot, look), 'won', `${l.id}: ${g.events.slice(-25).map((e) => e.text).join(' / ')}`);
    assert.equal(g.turn.number, l.defend ? 2 : 1, `${l.id}: won on turn ${l.defend ? 2 : 1}`);
    const end = coachTip(g.stateFor(me), me);
    assert.equal(end.id, `lesson-won:${l.id}`);
    assert.equal(end.text, l.takeaway);
    assert.deepEqual(end.lesson.next, nextLesson(l.id) && { id: nextLesson(l.id).id, title: nextLesson(l.id).title });
    assert.ok(ids.some((id) => id.startsWith(`lesson:${l.id}:`)));
  }
});

test('ending the turn without winning fails the lesson, and the coach offers it again', () => {
  const { g, me, bot, named } = lessonGame('first-attack');
  attackWith(g, me, bot, named(me, 'Grizzly Bears').slice(0, 1)); // one Bears: 2 damage, the bot lives
  assert.equal(finish(g, me, bot), 'failed');
  assert.equal(g.phase, 'playing', 'the game itself goes on');
  assert.equal(g.playerById(bot).life, 2);
  const tip = coachTip(g.stateFor(me), me);
  assert.equal(tip.id, 'lesson-failed:first-attack');
  assert.equal(tip.lesson.state, 'failed');
  assert.match(tip.text, /Try again/);
  // Blocking: no blocks, and 6 damage at 3 life loses
  const d = lessonGame('blocking');
  d.g.act(d.me, { type: 'declareBlockers' });
  assert.equal(finish(d.g, d.me, d.bot), 'failed');
  assert.equal(coachTip(d.g.stateFor(d.me), d.me).id, 'lesson-failed:blocking');
  assert.match(coachTip(d.g.stateFor(d.me), d.me).text, /^Too much damage got through/);
  // First strike: blocking with the other Bears trades them, which misses the goal
  const f = lessonGame('first-strike');
  f.g.act(f.me, { type: 'block', uid: f.named(f.me, 'Grizzly Bears')[0], attacker: f.named(f.bot, 'Grizzly Bears')[0] });
  f.g.act(f.me, { type: 'declareBlockers' });
  assert.equal(finish(f.g, f.me, f.bot), 'failed');
  assert.ok(f.g.playerById(f.me).life > 0, 'alive, but a Bears short');
  // The stack: passing lets the Bolt resolve
  const k = lessonGame('the-stack');
  assert.equal(finish(k.g, k.me, k.bot), 'failed');
  assert.equal(coachTip(k.g.stateFor(k.me), k.me).id, 'lesson-failed:the-stack');
  // Haste: the Bears can't attack the turn they arrive
  const h = lessonGame('haste');
  h.g.act(h.me, { type: 'cast', uid: h.named(h.me, 'Grizzly Bears', 'hand')[0] });
  resolveStack(h.g);
  const bears = h.named(h.me, 'Grizzly Bears')[0];
  assert.equal(h.g.objects.get(bears).summoningSick, true);
  h.g.act(h.me, { type: 'nextStep', to: 'attackers' });
  assert.throws(() => h.g.act(h.me, { type: 'attack', uid: bears, target: h.bot }));
});

test('a rematch of a lesson is a whole practice game', () => {
  const { g, me } = lessonGame('burn');
  g.act(me, { type: 'concede' });
  assert.equal(g.phase, 'ended');
  g.act(me, { type: 'rematch' });
  assert.equal(g.lesson, null);
  assert.equal(g.stateFor(me).lesson, null);
});

// ---------- over the server ----------
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = await freePort();
let proc, cookie;

before(async () => {
  const dataDir = tempDir('lessons');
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

test('the practice message with a lesson starts it, and the next lesson replaces the old game', async () => {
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
  ws.send(JSON.stringify({ type: 'practice', lesson: 'nope' }));
  assert.match((await next((m) => m.type === 'error')).message, /No such lesson/);

  ws.send(JSON.stringify({ type: 'practice', lesson: 'first-attack' }));
  const one = await next((m) => m.type === 'joined');
  const { state } = await next((m) => m.type === 'state' && m.state.code === one.code);
  assert.equal(state.phase, 'playing');
  assert.equal(state.lesson, 'first-attack');
  assert.equal(state.practice, true);
  assert.equal(state.turn.active, one.playerId);
  assert.deepEqual(state.players.map((p) => p.life), [20, 4]);

  ws.send(JSON.stringify({ type: 'practice', lesson: 'haste' }));
  const two = await next((m) => m.type === 'joined');
  assert.notEqual(two.code, one.code);
  const s2 = await next((m) => m.type === 'state' && m.state.code === two.code);
  assert.equal(s2.state.lesson, 'haste');
  // the first lesson's game is gone, not left waiting to be cleaned up
  ws.send(JSON.stringify({ type: 'join', code: one.code }));
  assert.match((await next((m) => m.type === 'error')).message, new RegExp(`No game with code ${one.code}`));

  // a defending lesson: the bot's turn, its attack declared, waiting for the learner's blocks
  ws.send(JSON.stringify({ type: 'practice', lesson: 'blocking' }));
  const three = await next((m) => m.type === 'joined');
  const s3 = await next((m) => m.type === 'state' && m.state.code === three.code);
  assert.equal(s3.state.lesson, 'blocking');
  assert.notEqual(s3.state.turn.active, three.playerId);
  assert.equal(s3.state.turn.step, 'blockers');
  assert.deepEqual(s3.state.combat.waiting, [three.playerId]);
  ws.close();
});
