// Replays (server/replays.js): a whole game is kept as it is played, and each turn can be shown again from any seat.
// (No seed.js here: the game's real, unguessable shuffles have to come back.)
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { Game } from '../server/game/engine.js';
import { decide } from '../server/game/bot.js';
import { fixtureDb, deckOf, tempDir } from './helpers.js';

const dir = tempDir('replays');
process.env.MTG_DATA = dir;
after(() => fs.rmSync(dir, { recursive: true, force: true }));
const { trace } = await import('../server/reports.js');
const { saveTurns, finishReplay, dropReplay, listReplays, readReplay, replayInfo, replayPart, replayOpen } = await import('../server/replays.js');
const { saveGame, loadGame } = await import('../server/games-store.js');
const db = fixtureDb();
const DECK = { 'Grizzly Bears': 8, 'Lightning Bolt': 8, 'Hill Giant': 6, 'Giant Growth': 4, 'Llanowar Elves': 4, Forest: 16, Mountain: 14 };

function begin(code = 'RPLY') {
  const game = new Game(code, { db }), by = {};
  for (let i = 0; i < 2; i++) { const p = game.addPlayer(`P${i}`, { account: `p${i}` }); by[p.id] = deckOf(db, `d${i}`, DECK); game.chooseDeck(p.id, by[p.id]); game.setReady(p.id, true); }
  game.start(by);
  return { game };
}
// As the server plays it: saved at every turn. What each seat was sent after every step is noted, to compare.
function play(entry, turns = Infinity, seen = null) {
  const { game } = entry, been = (entry.been ||= new Set([0])); // the turns play stopped in: one with nothing to do in it goes by within a step, and has no part of its own
  for (let i = 0; i < 6000 && game.phase !== 'ended' && (game.turn?.number || 0) < turns; i++) {
    const before = `${game.phase}:${game.turn?.number}`;
    let a = null, p = null;
    for (p of game.players) if ((a = decide(game, p.id))) break;
    if (a) trace(entry, { pid: p.id, action: a }, () => game.act(p.id, a));
    else { const now = game.priority.endsAt; trace(entry, { tick: now }, () => game.tick(now)); }
    seen?.push({ seq: game.eventSeq, view: board(game.stateFor(game.players[0].id)) });
    been.add(game.turn?.number || 0);
    if (`${game.phase}:${game.turn?.number}` !== before) saveTurns(entry);
  }
}
const board = (s) => JSON.stringify([s.phase, s.turn, s.zones, s.players.map((p) => [p.id, p.life, p.counts]), Object.values(s.objects).map((o) => [o.uid, o.card, o.tapped, o.damage, o.counters, o.live])]);

test('a finished game can be stepped through, each step as its seat saw it', () => {
  const entry = begin(), seen = [];
  play(entry, Infinity, seen);
  const { game } = entry;
  assert.equal(game.phase, 'ended');
  const id = finishReplay(entry);
  assert.deepEqual(listReplays(), [id]);
  assert.deepEqual(fs.readdirSync(path.join(dir, 'replays', 'live')), [], 'nothing is left of the game under way');
  const meta = readReplay(id), info = replayInfo(meta);
  assert.equal(info.winner, game.winner);
  assert.deepEqual(info.players.map((p) => p.name), game.players.map((p) => p.name));
  assert.deepEqual(info.parts.map((p) => p.turn), [...entry.been], 'opening hands, then every turn');
  const me = game.players[0].id, views = new Map(seen.map((s) => [s.seq, s.view]));
  let frames = 0, told = [], last = null;
  for (let i = 0; i < info.parts.length; i++) {
    const part = replayPart(meta, i, me);
    for (const [k, f] of part.frames.entries()) {
      if (i || k) assert.equal(board(f.state), views.get(f.seq), `part ${i}, frame ${k}`);
      assert.equal(f.state.you, null); assert.equal(f.state.spectator, true); assert.equal(f.state.mana, null);
      for (const u of Object.values(f.state.objects)) if (u.card) assert.ok(part.cards[u.card], 'its card comes with it');
      frames++; told.push(...f.events.filter((e) => e.text).map((e) => e.seq));
      last = f.state;
    }
  }
  assert.ok(frames > 40, `${frames} frames`);
  assert.deepEqual(told, [...new Set(told)].sort((a, b) => a - b), 'each log line is told once, in order');
  assert.deepEqual(told.slice(-20), game.events.filter((e) => e.text).map((e) => e.seq).slice(-20));
  assert.equal(last.phase, 'ended');
});

test('a seat sees its own hand, never the other’s, and no seat tokens', () => {
  const entry = begin();
  play(entry);
  const meta = readReplay(finishReplay(entry)), [a, b] = meta.players;
  for (const [me, other] of [[a, b], [b, a]]) {
    const { frames, cards } = replayPart(meta, 3, me.id);
    assert.ok(frames.every((f) => f.state.zones.byPlayer[me.id].hand && f.state.zones.byPlayer[other.id].hand === null));
    assert.ok(!JSON.stringify(frames).includes('"token":"removed"'));
    // in a duel the hand across the table comes beside the state, for showing both hands
    const theirs = replayPart(meta, 3, other.id), sees = (f) => f.state.zones.byPlayer[other.id].hand.map((u) => f.state.objects[u].card);
    assert.deepEqual(frames.map((f) => f.hand), theirs.frames.map(sees));
    assert.ok(frames.every((f) => f.hand.every((c) => cards[c])), 'and its cards');
  }
  assert.equal(replayPart(meta, 3, 'nobody'), null);
  assert.equal(replayPart(meta, 999, a.id), null);
});

test('a game goes on after a restart in the middle of a turn, and is still kept whole', () => {
  let entry = begin();
  play(entry, 6);
  const { game } = entry;
  const p = game.players.find((x) => x.id === game.turn.active);
  trace(entry, { pid: p.id, action: { type: 'life', pid: p.id, delta: -1 } }, () => game.act(p.id, { type: 'life', pid: p.id, delta: -1 }));
  saveGame(game); saveTurns(entry); // the server stops
  const stopped = game.turn.number;
  entry = { game: loadGame('RPLY', { db }), been: entry.been };
  play(entry);
  const meta = readReplay(finishReplay(entry)), turns = replayInfo(meta).parts.map((x) => x.turn);
  assert.equal(turns.filter((t) => t === stopped).length, 2, 'the turn it stopped in comes in two parts');
  assert.deepEqual([...new Set(turns)], [...entry.been]);
  for (let i = 0; i < turns.length; i++) assert.ok(replayPart(meta, i, p.id).frames.length);
});

test('a rematch at the same table starts its own replay; a removed or practice game leaves none', () => {
  const entry = begin('SAME');
  play(entry, 4); // …and dropped without a word
  const fresh = begin('SAME');
  fresh.game.startedAt = '2026-12-22T00:00:00.000Z';
  play(fresh);
  const [hands] = replayInfo(readReplay(finishReplay(fresh))).parts;
  assert.deepEqual([hands.turn, hands.active, hands.size > 0], [0, null, true]);
  const gone = begin('GONE');
  play(gone, 4);
  dropReplay('GONE');
  assert.deepEqual(fs.readdirSync(path.join(dir, 'replays', 'live')), []);
  const practice = begin('PRAC');
  practice.game.practice = true;
  play(practice);
  assert.equal(finishReplay(practice), null);
});

test('no replay is opened while its match goes on', () => {
  const meta = { code: 'BEST' };
  assert.equal(replayOpen(meta, new Map([['BEST', { game: { match: { over: false } } }]])), false);
  assert.equal(replayOpen(meta, new Map([['BEST', { game: { match: { over: true } } }]])), true);
  assert.equal(replayOpen(meta, new Map()), true);
  assert.equal(readReplay('../../accounts'), null);
});
