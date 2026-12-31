// QA and hardening of the sandbox table: every action refused cleanly (and all or nothing), suggested
// losses, the 'peekDone' a table sends to close a look at a hand, a seeded random walk that checks hidden
// information and consistency after every action, view speed, and the server's handling of bad input,
// seat tokens, oversized frames and unreadable saves.
import './seed.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';
import { Game, GameError } from '../server/game/engine.js';
import { SANDBOX } from '../server/game/sandbox.js';
import { canSee, isHiddenZone } from '../server/game/zones.js';
import { buildIndex, paths } from '../server/scryfall/index.js';
import { fixtureDb, deckOf, tempDir, oracleFixture, signUp, endTurn, freePort } from './helpers.js';
import { rand } from './seed.js';

const db = fixtureDb();
const RED = { Mountain: 30, 'Lightning Bolt': 10, 'Llanowar Elves': 10, 'Serra Angel': 10 };
const BLUE = { Island: 40, Counterspell: 10, 'Delver of Secrets': 10 };
const BIG = { Forest: 99 };

function newGame({ mode = '1v1', decks = [RED, BLUE], commander = null } = {}) {
  const g = new Game('QA', { db });
  g.setOption('mode', mode);
  const byPid = {};
  decks.forEach((counts, i) => {
    const p = g.addPlayer(`P${i}`, { account: `p${i}` });
    const d = deckOf(db, `deck-${i}`, counts, { commander });
    g.chooseDeck(p.id, d); g.setReady(p.id, true);
    byPid[p.id] = d;
  });
  g.start(byPid);
  return g;
}
const playing = (opts) => { const g = newGame(opts); for (const p of g.players) g.act(p.id, { type: 'keep' }); return g; };
const zone = (g, pid, z) => g.zones.byPlayer[pid][z];
const named = (g, name) => g.players.find((p) => p.name === name);
const snap = (g) => JSON.stringify(g);

// ---------------- all or nothing ----------------

test('an action that fails half way (a bug) leaves the game exactly as it was', () => {
  const g = playing();
  const [a] = g.players;
  const before = snap(g);
  SANDBOX.qaBoom = (game, p) => {
    p.life = 1;
    game.zones.battlefield.push(zone(game, p.id, 'hand').shift());
    game.emit('info', { text: 'half done' });
    throw new TypeError('a bug');
  };
  try {
    assert.throws(() => g.act(a.id, { type: 'qaBoom' }), TypeError);
  } finally { delete SANDBOX.qaBoom; }
  assert.equal(snap(g), before);
  assert.equal(g.players[0], a, 'player objects keep their identity');
  assert.equal(a.life, 20);
  g.act(a.id, { type: 'draw' }); // and the game goes on
});

test('every malformed or out-of-range action is refused with a GameError and changes nothing', () => {
  const g = playing({ mode: 'commander', decks: [BIG, BIG], commander: "Atraxa, Praetors' Voice" });
  const a = g.playerById(g.turn.active);
  const b = g.players.find((p) => p !== a);
  const myHand = zone(g, a.id, 'hand')[0];
  const theirHand = zone(g, b.id, 'hand')[0];
  g.act(a.id, { type: 'move', uid: myHand, to: 'battlefield', free: true });
  const mine = g.zones.battlefield.at(-1);
  const cmd = zone(g, a.id, 'command')[0];
  const bad = [
    null, [], 'draw', 5, { type: 5 }, { type: 'x'.repeat(40) }, { type: '__proto__' }, { type: 'constructor' }, { type: 'toString' }, { type: 'hasOwnProperty' },
    { type: 'move' }, { type: 'move', uid: mine }, { type: 'move', uid: mine, to: 'sideboard' }, { type: 'move', uid: { x: 1 }, to: 'hand' },
    { type: 'move', uid: [mine], to: 'hand' }, { type: 'move', uid: theirHand, to: 'graveyard' }, { type: 'move', uid: mine, to: 'library', index: 'top' },
    { type: 'move', uid: mine, to: 'library', index: 1e6 }, { type: 'move', uid: mine, to: 'battlefield', controller: 'nobody' }, { type: 'move', uid: mine, to: 'command' },
    { type: 'tap', uid: 7 }, { type: 'tap', uid: theirHand }, { type: 'tap', uid: cmd },
    { type: 'life', pid: b.id, delta: 1e9 }, { type: 'life', pid: b.id, delta: '5e1' }, { type: 'life', pid: b.id, delta: true }, { type: 'life', pid: b.id, delta: 1.5 },
    { type: 'life', pid: b.id, delta: [3] }, { type: 'life', pid: b.id }, { type: 'life', delta: 1 }, { type: 'life', pid: { id: b.id }, delta: 1 },
    { type: 'counter', uid: mine, delta: 1 }, { type: 'counter', uid: mine, kind: '__proto__', delta: 1 }, { type: 'counter', uid: mine, kind: 'x', delta: 1000 },
    { type: 'counter', uid: theirHand, kind: 'x', delta: 1 }, { type: 'counter', pid: 'nobody', kind: 'x', delta: 1 },
    { type: 'token', count: 0 }, { type: 'token', count: 21 }, { type: 'token', count: 'many' }, { type: 'token', count: -1 },
    { type: 'draw', n: 0 }, { type: 'draw', n: 100 }, { type: 'draw', n: -1 }, { type: 'draw', n: [1] }, { type: 'draw', n: '1; drop' },
    { type: 'mill', n: 101 }, { type: 'peek', n: 0 }, { type: 'peek', n: 1e9 }, { type: 'peek', of: 'nobody' },
    { type: 'peekDone', top: [theirHand] },
    { type: 'mana', color: 'X', delta: 1 }, { type: 'mana', color: { c: 'R' }, delta: 1 }, { type: 'mana', color: 'R', delta: NaN }, { type: 'mana', color: 'R', delta: 100 },
    { type: 'pt', uid: mine, pt: [1] }, { type: 'pt', uid: mine, pt: ['a', 'b'] }, { type: 'pt', uid: mine, pt: [1, 2], keywords: 'flying' }, { type: 'pt', uid: mine, pt: 'x' },
    { type: 'attack', uid: mine, target: a.id }, { type: 'attack', uid: mine, target: 'nobody' },
    { type: 'attach', uid: mine, to: mine }, { type: 'attach', uid: mine, to: theirHand },
    { type: 'control', uid: mine, to: a.id }, { type: 'control', uid: mine, to: 'nobody' }, { type: 'control', uid: cmd, to: b.id },
    { type: 'cmdDamage', pid: b.id, from: mine, delta: 1 }, { type: 'cmdDamage', pid: b.id, from: cmd, delta: 100 }, { type: 'cmdDamage', pid: b.id, from: { x: 1 }, delta: 1 },
    { type: 'flip', uid: myHand }, { type: 'flip', uid: cmd }, { type: 'reveal', uid: theirHand }, { type: 'reveal', uid: zone(g, a.id, 'library')[0] },
    { type: 'note', uid: theirHand, text: 'x' }, { type: 'emote', kind: 'toString' }, { type: 'emote', kind: { k: 1 } },
    { type: 'chat', text: '' }, { type: 'chat', text: '   ' }, { type: 'chat', text: { t: 'hi' } }, { type: 'chat' },
    { type: 'eliminate', pid: a.id }, { type: 'eliminate', pid: b.id }, { type: 'eliminate' },
    { type: 'keep' }, { type: 'mulligan' }, { type: 'bottom', uids: [myHand] }, { type: 'rematch' }, { type: 'ready', ready: true },
  ];
  for (const action of bad) {
    const before = snap(g);
    assert.throws(() => g.act(a.id, action), GameError, `refused: ${JSON.stringify(action)}`);
    assert.equal(snap(g), before, `nothing changed: ${JSON.stringify(action)}`);
  }
  // only the active player moves the turn on, and a second end-turn in a row is not theirs any more
  assert.throws(() => g.act(b.id, { type: 'nextStep' }), GameError);
  endTurn(g, a.id);
  assert.throws(() => g.act(a.id, { type: 'endTurn' }), /active player/);
});

test('huge but legal numbers are capped: life, counters, mana and commander damage stay bounded', () => {
  const g = playing({ mode: 'commander', decks: [BIG, BIG], commander: "Atraxa, Praetors' Voice" });
  const [a, b] = g.players;
  for (let i = 0; i < 1200; i++) g.act(a.id, { type: 'life', pid: b.id, delta: 999 });
  assert.ok(b.life <= 999999);
  for (let i = 0; i < 200; i++) g.act(a.id, { type: 'counter', pid: b.id, kind: 'energy', delta: 99 });
  assert.ok(b.counters.energy <= 9999);
  for (let i = 0; i < 20; i++) g.act(a.id, { type: 'mana', color: 'G', delta: 99 });
  assert.ok(a.manaPool.G <= 999);
  for (let k = 1; k < 30; k++) g.act(a.id, { type: 'counter', pid: b.id, kind: `kind${k}`, delta: 1 }); // 30 kinds with energy
  assert.throws(() => g.act(a.id, { type: 'counter', pid: b.id, kind: 'one-too-many', delta: 1 }), /Too many kinds/);
  while (g.objects.size + 20 <= 2000) g.act(a.id, { type: 'token', name: 'Saproling', count: 20 });
  assert.throws(() => g.act(a.id, { type: 'token', name: 'Saproling', count: 20 }), /too many objects/);
  assert.ok(g.objects.size <= 2000);
});

test('transform works only on cards in view (a hand card\'s uid would reach the log)', () => {
  const g = playing({ decks: [BLUE, BLUE] });
  const a = g.playerById(g.turn.active);
  const lib = zone(g, a.id, 'library');
  g.act(a.id, { type: 'peek', n: lib.length });
  const delver = lib.find((u) => g.objects.get(u).card === db.named('Delver of Secrets').id);
  g.act(a.id, { type: 'peekDone', hand: [delver] });
  const inHand = zone(g, a.id, 'hand').at(-1);
  const before = snap(g);
  assert.throws(() => g.act(a.id, { type: 'transform', uid: inHand }), /in view/);
  assert.equal(snap(g), before);
  g.act(a.id, { type: 'move', uid: inHand, to: 'battlefield', free: true });
  const onField = g.zones.battlefield.at(-1);
  g.act(a.id, { type: 'transform', uid: onField });
  assert.equal(g.objects.get(onField).face, 1);
});

// ---------------- looks, losses, leaving ----------------

test('peekDone with empty lists closes a look at a hand (and is harmless when nothing is open)', () => {
  const g = playing();
  const [a, b] = g.players;
  g.act(a.id, { type: 'peek', of: b.id });
  assert.equal(g.stateFor(a.id).peek.from, 'hand');
  assert.equal(g.stateFor(a.id).peek.uids.length, zone(g, b.id, 'hand').length);
  const hand = [...zone(g, b.id, 'hand')];
  g.act(a.id, { type: 'peekDone', top: [], bottom: [], graveyard: [] });
  assert.equal(g.stateFor(a.id).peek, null);
  assert.deepEqual(zone(g, b.id, 'hand'), hand, 'nothing moved');
  for (const u of hand) assert.equal(g.stateFor(a.id).objects[u], undefined, 'the hand is hidden again');
  g.act(a.id, { type: 'peekDone', top: [], bottom: [], graveyard: [], hand: [], exile: [] }); // a stale close
  g.act(a.id, { type: 'peekDone' });
  assert.throws(() => g.act(a.id, { type: 'peekDone', top: [hand[0]] }), /not looking/);
  // lists naming the other player's hand cards while looking at it are ignored, not obeyed
  g.act(a.id, { type: 'peek', of: b.id });
  g.act(a.id, { type: 'peekDone', graveyard: [hand[0]] });
  assert.deepEqual(zone(g, b.id, 'hand'), hand);
});

test('suggestLoss: 0 life, 10 poison and 21 commander damage are logged once and offered, never forced', () => {
  const g = playing({ mode: 'commander', decks: [BIG, BIG, BIG], commander: "Atraxa, Praetors' Voice" });
  const [a, b, c] = g.players;
  assert.equal(g.stateFor(a.id).suggestLoss, null);
  g.act(a.id, { type: 'life', pid: b.id, delta: -40 });
  const hint = g.events.findLast((e) => e.type === 'lossHint');
  assert.equal(hint.pid, b.id);
  assert.equal(hint.reason, 'life');
  assert.match(hint.text, /lose/);
  assert.equal(g.phase, 'playing');
  assert.equal(b.lost, false, 'not forced');
  assert.deepEqual({ ...g.stateFor(b.id).suggestLoss, text: undefined }, { pid: b.id, reason: 'life', text: undefined });
  assert.equal(g.stateFor(c.id).suggestLoss.pid, b.id, 'others see it too');
  assert.equal(g.stateFor(null, { spectator: true }).suggestLoss.pid, b.id);
  assert.equal(g.stateFor(c.id).players.find((p) => p.id === b.id).lossHint, 'life');
  const hints = () => g.events.filter((e) => e.type === 'lossHint').length;
  const n = hints();
  g.act(a.id, { type: 'life', pid: b.id, delta: -1 });
  assert.equal(hints(), n, 'logged once, not on every action');
  g.act(a.id, { type: 'life', pid: b.id, delta: 41 });
  assert.equal(g.stateFor(b.id).suggestLoss, null, 'gone once it no longer holds');
  // poison: the receiver's own loss comes first
  g.act(a.id, { type: 'counter', pid: c.id, kind: 'poison', delta: 10 });
  g.act(a.id, { type: 'life', pid: b.id, delta: -50 });
  assert.equal(g.stateFor(c.id).suggestLoss.reason, 'poison');
  assert.equal(g.stateFor(b.id).suggestLoss.reason, 'life');
  g.act(a.id, { type: 'life', pid: b.id, delta: 50 });
  g.act(a.id, { type: 'counter', pid: c.id, kind: 'poison', delta: -10 });
  // 21 combat damage from one commander, across zone changes
  const cmd = zone(g, a.id, 'command')[0];
  g.act(a.id, { type: 'move', uid: cmd, to: 'battlefield', free: true });
  const onField = g.zones.battlefield.at(-1);
  g.act(a.id, { type: 'cmdDamage', pid: c.id, from: onField, delta: 20 });
  assert.equal(g.stateFor(c.id).suggestLoss, null);
  g.act(a.id, { type: 'cmdDamage', pid: c.id, from: onField, delta: 1 });
  assert.equal(g.stateFor(c.id).suggestLoss.reason, 'commanderDamage');
  assert.equal(g.events.findLast((e) => e.type === 'lossHint').reason, 'commanderDamage');
  // the player takes the offer: the game goes on for the other two
  g.act(c.id, { type: 'concede' });
  assert.equal(g.phase, 'playing');
  assert.equal(g.stateFor(a.id).suggestLoss, null, 'a player who is out is not offered anything');
});

test('eliminate: only a player who has been away a while can be removed; the free-for-all goes on', () => {
  const g = playing({ mode: 'ffa', decks: [RED, BLUE, RED] });
  const [a, b, c] = g.players;
  assert.throws(() => g.act(a.id, { type: 'eliminate', pid: b.id }), /still here/);
  b.connected = false; b.disconnectedAt = Date.now() - 1000;
  assert.throws(() => g.act(a.id, { type: 'eliminate', pid: b.id }), /still here/);
  b.disconnectedAt = Date.now() - 61000;
  assert.equal(g.stateFor(a.id).players.find((p) => p.id === b.id).away, true);
  g.act(c.id, { type: 'eliminate', pid: b.id });
  assert.equal(b.lost, true);
  assert.equal(b.lossReason, 'left');
  assert.equal(g.phase, 'playing');
  assert.equal(g.events.findLast((e) => e.type === 'eliminated')?.pid, b.id);
  assert.throws(() => g.act(a.id, { type: 'eliminate', pid: b.id }), /No such player/);
  g.act(a.id, { type: 'concede' });
  assert.equal(g.phase, 'ended');
  assert.equal(g.winner, c.id);
  assert.equal(g.results.players.find((p) => p.id === b.id).lossReason, 'left');
});

// ---------------- a seeded random walk ----------------

// The strings in `needles` that occur anywhere in `text` (the same answer as text.includes(n) for each),
// in one pass over the text instead of one per needle: hundreds of hidden uids are checked after every step.
function substringsIn(text, needles) {
  const found = new Set();
  if (!needles.length) return found;
  const want = new Set(needles);
  const byFirst = new Map(); // first character -> the needle lengths that start with it
  for (const n of want) { const l = byFirst.get(n[0]) || new Set(); l.add(n.length); byFirst.set(n[0], l); }
  for (const [c, lens] of byFirst) {
    for (let i = text.indexOf(c); i !== -1; i = text.indexOf(c, i + 1)) {
      for (const len of lens) { const s = text.slice(i, i + len); if (want.has(s)) found.add(s); }
    }
  }
  return found;
}

// The card refs (uuids) in `refs` that occur anywhere in `text`. Every uuid has a '-' 8 characters in, so
// only the places with a '-' are looked at: the same answer as text.includes(r) for each, much faster.
const IS_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
function uuidsIn(text, refs) {
  const found = new Set();
  if (!refs.size) return found;
  for (let i = text.indexOf('-', 8); i !== -1; i = text.indexOf('-', i + 1)) {
    const s = text.slice(i - 8, i + 28);
    if (refs.has(s)) found.add(s);
  }
  return found;
}

// Random actions, valid and not, from every seat. After each: a refusal changed nothing, nothing but a
// GameError escaped, the game still holds together (the save check), and no receiver was sent a hidden
// card's uid, a face-down identity, a seat token, or the ref of a card they have never been able to see.
test('random walk: refusals are clean, the game stays consistent, hidden information stays hidden', (t) => {
  // a revealed card shows for 3 s of wall-clock time: a clock that moves only between steps, so a reveal can't run out between
  // reading a state and checking it (a slow machine could see it shown in one and hidden in the other)
  const realNow = Date.now;
  let clock = realNow();
  Date.now = () => clock;
  t.after(() => { Date.now = realNow; });
  const pick = (arr) => arr[Math.floor(rand() * arr.length)];
  const junk = () => pick([null, undefined, 0, -1, 1e9, NaN, '', 'x', [], {}, true, '__proto__', 'toString', '7', 1.5]);
  const TYPES = ['move', 'move', 'move', 'tap', 'untapAll', 'flip', 'transform', 'attach', 'control', 'counter', 'life', 'cmdDamage', 'token', 'draw', 'mill', 'shuffle', 'peek', 'peekDone', 'peekDone', 'reveal', 'mana', 'pt', 'attack', 'attack', 'declareAttackers', 'block', 'declareBlockers', 'combatDamage', 'pass', 'pass', 'hold', 'note', 'nextStep', 'nextStep', 'endTurn', 'chat', 'emote', 'bogus'];
  let refused = 0, done = 0;
  for (const opts of [{}, { mode: 'ffa', decks: [RED, BLUE, BLUE] }, { mode: 'commander', decks: [BIG, BIG, BIG, BIG], commander: "Atraxa, Praetors' Voice" }]) {
    const g = newGame(opts);
    const viewers = [...g.players.map((p) => p.id), null];
    const ever = new Map(viewers.map((v) => [v, new Set()]));
    const revealed = new Set(); // a revealed hand card's uid stays in the log: everyone saw it
    const learn = () => { for (const v of viewers) for (const o of g.objects.values()) if (o.card && canSee(g, o, v)) ever.get(v).add(o.card); };
    learn();
    for (let i = 0; i < 400 && g.phase !== 'ended'; i++) {
      clock += 250;
      const p = rand() < 0.6 && g.turn ? g.playerById(g.turn.active) : pick(g.players);
      const uids = [...g.objects.keys()];
      const uid = rand() < 0.05 ? junk() : rand() < 0.6 ? pick(uids.filter((u) => g.objects.get(u).owner === p.id)) : pick(uids);
      const other = rand() < 0.05 ? junk() : pick(g.players).id;
      const num = () => (rand() < 0.1 ? junk() : Math.floor(rand() * 8) - 2);
      let a;
      if (g.phase === 'mulligan') a = p.kept ? { type: 'bottom', uids: zone(g, p.id, 'hand').slice(0, p.toBottom) } : { type: rand() < 0.8 ? 'keep' : 'mulligan' };
      else {
        a = { type: pick(TYPES), uid, pid: other, to: pick(['hand', 'library', 'graveyard', 'exile', 'battlefield', 'stack', 'command', other]), index: rand() < 0.5 ? undefined : num(),
          faceDown: rand() < 0.2, n: num(), delta: num(), kind: pick(['+1/+1', 'poison', 'loyalty', junk()]), color: pick(['R', 'G', 'X']), target: other, of: rand() < 0.5 ? other : undefined,
          from: pick(uids), attacker: pick(uids), force: rand() < 0.3, assign: rand() < 0.5 ? undefined : { players: { [other]: num() }, creatures: { [uid]: num() } }, name: 'Goblin', pt: rand() < 0.8 ? [num(), num()] : junk(), count: num(), text: 'note', tapped: rand() < 0.5 ? undefined : junk() };
        if (a.type === 'move' && rand() < 0.5) a.uid = pick(zone(g, p.id, 'hand')) || a.uid;
        if (a.type === 'peekDone' && p.peek) { const l = [...p.peek.uids]; Object.assign(a, { top: l.slice(0, 1), bottom: l.slice(1, 2), graveyard: l.slice(2, 3), hand: l.slice(3, 4), exile: l.slice(4) }); }
      }
      const before = snap(g);
      let after;
      try { g.act(p.id, a); done++; if (a.type === 'reveal') revealed.add(a.uid); after = snap(g); } catch (e) {
        refused++;
        assert.ok(e instanceof GameError, `only GameErrors escape (${JSON.stringify(a)}): ${e.stack}`);
        after = snap(g);
        assert.equal(after, before, `a refusal changes nothing: ${JSON.stringify(a)} (${e.message})`);
      }
      learn();
      Game.fromJSON(JSON.parse(after), { db }); // throws if zones and objects disagree
      const allRefs = new Set([...g.objects.values()].map((o) => o.card).filter((r) => IS_UUID.test(r || '')));
      for (const v of viewers) {
        const st = v ? g.stateFor(v) : g.stateFor(null, { spectator: true });
        const text = JSON.stringify({ st, events: g.eventsFor(v, g.eventSeq - 20) });
        for (const x of g.players) assert.ok(!text.includes(x.token), 'no seat tokens in states or events');
        const hidden = [];
        for (const o of g.objects.values()) {
          if (canSee(g, o, v)) continue;
          if (isHiddenZone(o.zone)) { if (!revealed.has(o.uid)) hidden.push(o); }
          else if (st.objects[o.uid]?.card != null) assert.equal(st.objects[o.uid]?.card, null, `face-down identity hidden from ${v}: ${JSON.stringify(o)} after ${JSON.stringify(a)}`);
        }
        const leaked = substringsIn(text, hidden.map((o) => o.uid));
        // (messages are built only on failure: these checks run millions of times)
        for (const o of hidden) if (leaked.has(o.uid)) assert.fail(`${o.zone} uid hidden from ${v} after ${JSON.stringify(a)}`);
        const unseen = new Set([...allRefs].filter((r) => !ever.get(v).has(r)));
        for (const r of uuidsIn(text, unseen)) assert.fail(`card ${db.get(r)?.name} never seen by ${v} after ${JSON.stringify(a)}`);
      }
    }
  }
  assert.ok(done > 300 && refused > 50, `a real mix (${done} done, ${refused} refused)`);
});

// ---------------- speed ----------------

test('stateFor in a 4-player Commander game with 60+ permanents takes well under 5 ms', () => {
  const g = playing({ mode: 'commander', decks: [BIG, BIG, BIG, BIG], commander: "Atraxa, Praetors' Voice" });
  for (const p of g.players) {
    g.act(p.id, { type: 'draw', n: 20 });
    for (const u of [...zone(g, p.id, 'hand')].slice(0, 18)) g.act(p.id, { type: 'move', uid: u, to: 'battlefield', free: true });
    g.act(p.id, { type: 'token', name: 'Soldier', pt: [1, 1], count: 3 });
  }
  for (let i = 0; i < 200; i++) g.act(g.players[i % 4].id, { type: 'counter', uid: g.zones.battlefield[i % 60], kind: '+1/+1', delta: 1 });
  assert.ok(g.zones.battlefield.length >= 80);
  for (let i = 0; i < 20; i++) g.stateFor(g.players[0].id); // warm up
  // this program's own working time, not the clock's: other test files running at once made the clock read 5-8 ms on GitHub
  // and the best of five batches: a busy moment there still read 5.0-5.3 ms (1 ms on a PC), while slower code slows them all
  let each = Infinity;
  for (let batch = 0; batch < 5; batch++) {
    const t = process.cpuUsage(), N = 10;
    for (let i = 0; i < N; i++) for (const p of g.players) g.stateFor(p.id);
    const c = process.cpuUsage(t);
    each = Math.min(each, (c.user + c.system) / 1000 / (N * 4));
  }
  assert.ok(each < 5, `stateFor took ${each.toFixed(2)} ms`);
  // card data only for what the receiver may see
  const s = g.stateFor(g.players[0].id);
  const visibleRefs = new Set(Object.values(s.objects).map((o) => o.card).filter(Boolean));
  for (const e of s.log) { if (e.card) visibleRefs.add(e.card); for (const r of e.cards || []) visibleRefs.add(r); }
  assert.deepEqual(new Set(Object.keys(s.cards)), visibleRefs);
});

// ---------------- the server ----------------

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = await freePort();
const BASE = `http://127.0.0.1:${PORT}`;
const dataDir = tempDir('table-qa');
const gamesDir = path.join(dataDir, 'games');
let proc;
let stderr = '';
const cookies = {};

async function startServer() {
  proc = spawn(process.execPath, [path.join(ROOT, 'server/index.js')], {
    env: { ...process.env, MTG_CONFIG: path.join(dataDir, 'config.json'), MTG_DATA: dataDir, LIBRARY_SYNC: '0', PORT: String(PORT), HOST: '127.0.0.1', CLOSE_GRACE: '0' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  proc.stderr.on('data', (d) => { stderr += d; });
  await new Promise((resolve, reject) => {
    proc.stdout.on('data', (d) => { if (String(d).includes('listening')) resolve(); });
    proc.on('exit', (c) => reject(new Error(`server exited ${c}: ${stderr}`)));
  });
}
async function stopServer() {
  const p = proc; proc = null;
  await new Promise((r) => { p.once('exit', r); p.kill('SIGTERM'); });
}

let started = null;
const ensureServer = () => (started ||= setUpServer());
async function setUpServer() {
  fs.mkdirSync(paths(dataDir).dir, { recursive: true });
  fs.writeFileSync(paths(dataDir).index, JSON.stringify(buildIndex(oracleFixture())));
  fs.writeFileSync(path.join(dataDir, 'config.json'), JSON.stringify({ players: [{ id: 'ann', name: 'Ann', host: true }, { id: 'bo', name: 'Bo' }, { id: 'cy', name: 'Cy' }], scryfall: { autoRefresh: false } }));
  fs.mkdirSync(path.join(dataDir, 'decks'));
  for (const d of [deckOf(db, 'red', { Mountain: 52, 'Lightning Bolt': 4, 'Llanowar Elves': 4 }), deckOf(db, 'blue', { Island: 52, Counterspell: 4, 'Delver of Secrets': 4 })]) fs.writeFileSync(path.join(dataDir, 'decks', `${d.id}.json`), JSON.stringify(d));
  // saves the server must cope with at start-up: garbage, a save that doesn't hold together, a finished game
  fs.mkdirSync(gamesDir);
  fs.writeFileSync(path.join(gamesDir, 'JUNK.json'), '{ not json');
  const broken = playing(); broken.code = 'BRKN';
  const raw = JSON.parse(JSON.stringify(broken));
  raw.zones.battlefield.push('o-missing');
  fs.writeFileSync(path.join(gamesDir, 'BRKN.json'), JSON.stringify({ schema: 1, gen: 2, savedAt: new Date().toISOString(), game: raw }));
  const done = playing(); done.code = 'DONE';
  done.act(done.players[0].id, { type: 'concede' });
  fs.writeFileSync(path.join(gamesDir, 'DONE.json'), JSON.stringify({ schema: 1, gen: 2, savedAt: new Date().toISOString(), game: done }));
  const fine = playing(); fine.code = 'FINE'; fine.options.visibility = 'public';
  fs.writeFileSync(path.join(gamesDir, 'FINE.json'), JSON.stringify({ schema: 1, gen: 2, savedAt: new Date().toISOString(), game: fine }));
  await startServer();
  for (const who of ['ann', 'bo', 'cy']) {
    cookies[who] = await signUp(BASE, who);
  }
}
after(() => proc?.kill());

async function connect(who) {
  await ensureServer();
  const ws = new WebSocket(`ws://127.0.0.1:${PORT}`, { headers: { cookie: cookies[who] } });
  const inbox = [];
  const waiters = new Set();
  ws.on('message', (m) => { inbox.push(JSON.parse(m)); for (const w of [...waiters]) w(); });
  ws.on('error', () => {});
  const closed = new Promise((r) => ws.on('close', r));
  await new Promise((r, j) => { ws.on('open', r); ws.on('error', j); });
  const next = (pred, ms = 3000) => new Promise((resolve, reject) => {
    const check = () => {
      const i = inbox.findIndex(pred);
      if (i < 0) return;
      const [m] = inbox.splice(i, 1);
      waiters.delete(check); clearTimeout(timer); resolve(m);
    };
    const timer = setTimeout(() => { waiters.delete(check); reject(new Error(`timed out (unread: ${JSON.stringify(inbox.filter((x) => x.type !== 'state')).slice(0, 300)})`)); }, ms);
    waiters.add(check); check();
  });
  const send = (msg) => ws.send(typeof msg === 'string' ? msg : JSON.stringify(msg));
  return { ws, next, send, closed, act: (action) => send({ type: 'action', action }), state: (pred = () => true) => next((m) => m.type === 'state' && pred(m.state, m)) };
}

test('server start-up: unreadable saves are set aside with a warning, finished ones removed, good ones resumed', async () => {
  await ensureServer();
  const files = fs.readdirSync(gamesDir).sort();
  assert.ok(files.includes('JUNK.json.corrupt') && files.includes('BRKN.json.corrupt'), files.join());
  assert.ok(!files.includes('JUNK.json') && !files.includes('BRKN.json') && !files.includes('DONE.json'));
  assert.ok(files.includes('FINE.json'));
  assert.match(stderr, /JUNK is unreadable/);
  assert.match(stderr, /BRKN is unreadable/);
  const games = await (await fetch(`${BASE}/api/games`, { headers: { cookie: cookies.ann } })).json();
  assert.deepEqual(games.map((g) => g.code), ['FINE']);
});

test('server: bad messages get an error (or nothing), an oversized frame closes only that socket', async () => {
  const ann = await connect('ann');
  await ann.next((m) => m.type === 'build');
  for (const raw of ['not json', '[]', 'null', '{"type":5}', JSON.stringify({ type: 'action', action: 'x' }), JSON.stringify({ type: 'leave' })]) ann.send(raw);
  ann.send({ type: 'join', code: { a: 1 } });
  assert.match((await ann.next((m) => m.type === 'error')).message, /Not in a game|No game/);
  assert.match((await ann.next((m) => m.type === 'error')).message, /^No game with code $/);
  ann.send('x'.repeat(70 * 1024));
  await ann.closed;
  const bo = await connect('bo');
  bo.send({ type: 'create' });
  assert.equal((await bo.next((m) => m.type === 'joined')).code.length, 4, 'the server is still up');
  bo.ws.close();
  assert.doesNotMatch(stderr, /Unhandled 'error' event/);
});

test("server: a seat token rejoins only from the account that sat there; spectators can't act; rematch re-checks decks", async () => {
  const ann = await connect('ann');
  ann.send({ type: 'create' });
  const annSeat = await ann.next((m) => m.type === 'joined');
  const bo = await connect('bo');
  bo.send({ type: 'join', code: annSeat.code, token: annSeat.token }); // Bo holding Ann's token
  const boSeat = await bo.next((m) => m.type === 'joined');
  assert.notEqual(boSeat.playerId, annSeat.playerId, "Bo gets a seat of his own, not Ann's");
  assert.equal(boSeat.token === annSeat.token, false);
  ann.send({ type: 'deck', id: 'red' }); bo.send({ type: 'deck', id: 'blue' });
  await ann.state((s) => s.players.length === 2 && s.players.every((p) => p.deck));
  ann.act({ type: 'ready', ready: true }); bo.act({ type: 'ready', ready: true });
  await ann.state((s) => s.players.every((p) => p.ready));
  ann.send({ type: 'start' });
  const flip = (await ann.state((s) => s.phase === 'mulligan')).state.choosing; // the coin flip's winner chooses before the hands are dealt
  (flip === annSeat.playerId ? ann : bo).act({ type: 'chooseFirst', choice: 'play' });
  await ann.state((s) => s.phase === 'mulligan' && !s.choosing);
  ann.act({ type: 'keep' }); bo.act({ type: 'keep' });
  const { state } = await ann.state((s) => s.phase === 'playing');
  // Cy watches; with Ann's token he is still only a spectator
  const cy = await connect('cy');
  cy.send({ type: 'join', code: annSeat.code, token: annSeat.token });
  const cySeat = await cy.next((m) => m.type === 'joined');
  assert.equal(cySeat.spectator, true);
  const watched = await cy.state();
  assert.ok(Object.values(watched.state.zones.byPlayer).every((z) => z.hand === null));
  assert.ok(!JSON.stringify(watched).includes(annSeat.token) && !JSON.stringify(watched).includes(boSeat.token));
  cy.act({ type: 'draw' });
  assert.match((await cy.next((m) => m.type === 'error')).message, /watching/);
  // the deck file changes between games: the rematch can't start with an illegal deck
  const active = state.turn.active === annSeat.playerId ? ann : bo;
  active.act({ type: 'concede' });
  await ann.state((s) => s.phase === 'ended');
  bo.act({ type: 'rematch' });
  await ann.state((s) => s.phase === 'lobby' && s.players.every((p) => p.ready));
  const file = path.join(dataDir, 'decks', 'red.json');
  const red = fs.readFileSync(file, 'utf8');
  fs.writeFileSync(file, JSON.stringify({ ...JSON.parse(red), main: [{ card: db.named('Mountain').id, qty: 10 }] }));
  try {
    ann.send({ type: 'start' });
    assert.match((await ann.next((m) => m.type === 'error')).message, /isn't legal/);
  } finally { fs.writeFileSync(file, red); }
  ann.send({ type: 'start' });
  await ann.state((s) => s.phase === 'mulligan');
  for (const c of [ann, bo, cy]) c.ws.close();
});

test('commander: only a cast (command zone to stack) raises the tax; commander damage is also life loss', () => {
  const g = playing({ mode: 'commander', decks: [BIG, BIG], commander: "Atraxa, Praetors' Voice" });
  const [a, b] = g.players;
  g.act(a.id, { type: 'move', uid: zone(g, a.id, 'command')[0], to: 'battlefield', free: true });
  assert.equal(a.commanderCasts, 0, 'straight onto the battlefield is not a cast');
  assert.ok(!g.events.some((e) => e.type === 'commanderCast'));
  const onField = g.zones.battlefield.at(-1);
  g.act(a.id, { type: 'move', uid: onField, to: 'command' });
  g.act(a.id, { type: 'move', uid: zone(g, a.id, 'command')[0], to: 'stack', free: true });
  assert.equal(a.commanderCasts, 1);
  g.act(a.id, { type: 'move', uid: g.zones.stack.at(-1), to: 'battlefield', free: true });
  const cmd = g.zones.battlefield.at(-1);
  const n = g.events.length;
  g.act(a.id, { type: 'cmdDamage', pid: b.id, from: cmd, delta: 7 });
  assert.equal(b.life, 33);
  assert.equal(b.commanderDamage[g.objects.get(cmd).commanderId], 7);
  assert.equal(g.events.length, n + 1, 'one log line');
  const ev = g.events.at(-1);
  assert.equal(ev.lifeDelta, -7); assert.equal(ev.life, 33);
  g.act(a.id, { type: 'cmdDamage', pid: b.id, from: cmd, delta: -3 });
  assert.equal(b.life, 36, 'an undo gives the life back');
  g.act(a.id, { type: 'cmdDamage', pid: b.id, from: cmd, delta: -10 });
  assert.equal(b.life, 40, 'only what was taken comes back (the counter stops at 0)');
  assert.deepEqual(b.commanderDamage, {});
});

test('server: pages and fonts load before logging in, the API does not, and paths stay inside public/', async () => {
  await ensureServer();
  const css = await fetch(`${BASE}/fonts.css`, { redirect: 'manual' });
  assert.equal(css.status, 200);
  const font = fs.readdirSync(path.join(ROOT, 'public', 'fonts')).find((f) => f.endsWith('.woff2'));
  assert.equal((await fetch(`${BASE}/fonts/${font}`, { redirect: 'manual' })).status, 200);
  assert.equal((await fetch(`${BASE}/app.js`)).status, 200);
  assert.equal((await fetch(`${BASE}/api/games`)).status, 401);
  for (const p of ['/fonts/..%2F..%2Fconfig.json', '/..%2Fconfig.json', '/../config.json', '/../data/accounts.json']) {
    const r = await fetch(`${BASE}${p}`, { redirect: 'manual' });
    assert.notEqual(r.status, 200, p);
  }
  const bad = await fetch(`${BASE}/seticons/..%2Fx.svg`, { headers: { cookie: cookies.ann } });
  assert.equal(bad.status, 404);
});
