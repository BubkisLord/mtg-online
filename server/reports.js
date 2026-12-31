// "Report a problem": a game as it happened, kept so it can be played again exactly.
// While a game runs, trace() keeps how each turn began and every step since (a player's or bot's action, or the
// clock), with the time and the random numbers it used. A report is the last turns of that (at least KEEP_STEPS
// steps), the game as it is now, the cards in it and the player's note: data/reports/<when>-<code>.json.gz.
// It holds every hidden card, so it is never sent to a player; seat tokens are taken out. `npm run report` reads them.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { Game } from './game/engine.js';
import { CardDB } from './scryfall/cards.js';
import { DUNGEONS } from './game/dungeons.js';
import { syncClock } from './game/clock.js';
import { tapRandom } from './game/util.js';
import { DATA_DIR } from './config.js';

export const REPORT_SCHEMA = 1;
const KEEP_STEPS = 50;     // turns are dropped from the front while this many steps are left without them
const KEEP_FILES = 100;
const MAX_NOTE = 1000;
const dir = () => path.join(process.env.MTG_DATA || DATA_DIR, 'reports');
const two = (n) => String(n).padStart(2, '0');
const running = (game) => game.phase === 'mulligan' || game.phase === 'playing';

// Run one step of a game (fn does it) and remember it. A step that throws is kept too: a refusal is often the bug.
//   step: { pid, action, auto? } (auto: the table played for someone out of time), { tick: now } or { clock: now } (clock.js syncClock)
export function trace(entry, step, fn) {
  const { game } = entry;
  if (!running(game)) return fn();
  const segs = entry.trace ||= [];
  const key = `${game.phase}:${game.turn?.number}`;
  // A new turn, or one already saved for the replay (replays.js). lead: the log as the last step before it found it.
  if (segs.at(-1)?.key !== key || segs.at(-1).saved) segs.push({ key, start: JSON.stringify(game), steps: [], lead: segs.at(-1)?.seq ?? null });
  segs.at(-1).seq = game.eventSeq;
  while (segs.length > 2 && segs.slice(1).reduce((n, s) => n + s.steps.length, 0) >= KEEP_STEPS) segs.shift();
  const gone = game.players.filter((p) => !p.connected && !p.bot).map((p) => [p.id, p.disconnectedAt]);
  const used = [];
  const at = Date.now(), clock = Date.now;
  const s = { at, ...JSON.parse(JSON.stringify(step)), ...(gone.length && { gone }) };
  const off = tapRandom((draw) => { const v = draw(); used.push(v); return v; });
  Date.now = () => at; // the step sees one moment, the one a replay gives it (a slow step would set its timers later)
  try { return fn(); } catch (e) { s.error = e.message; throw e; } finally { Date.now = clock; off(); if (used.length) s.random = used; segs.at(-1).steps.push(s); }
}

export const noTokens = (g) => { for (const p of g.players) p.token = 'removed'; return g; };

// The cards the game holds, so a report plays anywhere, with or without the card index it came from.
export function cardsIn(game, extra) {
  const db = game.db, out = new Map();
  const add = (c) => { if (c && !out.has(c.id)) { out.set(c.id, c); for (const r of c.related || []) add(db.get(r.id || r)); } };
  for (const g of [game, ...extra]) {
    for (const [, o] of g.objects instanceof Map ? g.objects : new Map(g.objects)) { add(db.get(o.card)); add(db.get(o.copied?.card)); }
    for (const p of g.players) for (const ref of p.sideboard || []) add(db.get(ref));
  }
  for (const name of Object.keys(DUNGEONS)) add(db.named(name));
  return [...out.values()];
}

// Returns the file's name.
export function saveReport(entry, { by = null, note = '', auto = false, version = null } = {}) {
  const { game } = entry;
  const segs = entry.trace || [];
  const starts = segs.map((s) => JSON.parse(s.start));
  const at = new Date();
  const report = {
    schema: REPORT_SCHEMA, at: at.toISOString(), by, auto, version, code: game.code, mode: game.options.mode, turn: game.turn?.number || 0,
    note: String(note ?? '').replace(/[\u0000-\u0009\u000b-\u001f]/g, ' ').trim().slice(0, MAX_NOTE),
    start: starts.length ? noTokens(starts[0]) : null,
    steps: segs.flatMap((s) => s.steps),
    end: noTokens(JSON.parse(JSON.stringify(game))),
    cards: cardsIn(game, starts.slice(0, 1)),
  };
  fs.mkdirSync(dir(), { recursive: true });
  const stamp = `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())}-${two(at.getHours())}${two(at.getMinutes())}${two(at.getSeconds())}`;
  let name = `${stamp}-${game.code}.json.gz`;
  for (let i = 2; fs.existsSync(path.join(dir(), name)); i++) name = `${stamp}-${game.code}-${i}.json.gz`;
  const file = path.join(dir(), name);
  fs.writeFileSync(`${file}.tmp`, zlib.gzipSync(JSON.stringify(report)));
  fs.renameSync(`${file}.tmp`, file);
  for (const old of listReports().slice(KEEP_FILES)) fs.rmSync(path.join(dir(), old), { force: true });
  return name;
}

export function listReports() { // newest first
  try { return fs.readdirSync(dir()).filter((f) => f.endsWith('.json.gz')).sort().reverse(); } catch { return []; }
}
export function readReport(file) {
  const full = fs.existsSync(file) ? file : path.join(dir(), file);
  const r = JSON.parse(zlib.gunzipSync(fs.readFileSync(full)));
  if (r.schema !== REPORT_SCHEMA) throw new Error(`a report of schema ${r.schema}: this version reads ${REPORT_SCHEMA}`);
  return r;
}

// Play a report again from its start. -> { game, results: [{ step, error }] }: each step's outcome this time. `until`: stop
// before that step. The clock and the random numbers are the recorded ones; where the code now asks for more, or fewer,
// the rest of that step's come from Math.random (the game has gone another way, as it does once the bug is fixed).
export function replayReport(report, opts) {
  if (!report.start) throw new Error('this report has no steps to play: it was made before the game had begun');
  return replaySteps(report, opts);
}
// onStart(game) and onStep(result, index, game) see the clock of that moment.
export function replaySteps(report, { until = Infinity, onStart = null, onStep = null } = {}) {
  const db = new CardDB({ cards: report.cards });
  const game = Game.fromJSON(JSON.parse(JSON.stringify(report.start)), { db });
  const results = [], now = Date.now;
  try {
    if (onStart && report.steps.length) { Date.now = () => report.steps[0].at; onStart(game); }
    for (const [i, s] of report.steps.entries()) {
      if (i >= until) break;
      Date.now = () => s.at;
      const gone = new Map(s.gone || []);
      for (const p of game.players) { p.connected = p.bot || !gone.has(p.id); if (gone.has(p.id)) p.disconnectedAt = gone.get(p.id); }
      const left = [...(s.random || [])];
      const off = tapRandom((draw) => (left.length ? left.shift() : draw()));
      let error = null;
      try { if ('tick' in s) game.tick(s.tick); else if ('clock' in s) syncClock(game, s.clock); else if (s.log) game.log(s.log); else game.act(s.pid, JSON.parse(JSON.stringify(s.action)), { auto: !!s.auto }); } catch (e) { error = e; } finally { off(); }
      const r = { step: s, error };
      results.push(r);
      onStep?.(r, i, game);
    }
  } finally { Date.now = now; }
  return { game, results };
}

// What a replay should match: everything but who is connected and the log's clock times.
export function comparable(g) {
  const { events, chat, code, actor, ...rest } = JSON.parse(JSON.stringify(g));
  for (const p of rest.players) { delete p.connected; delete p.disconnectedAt; delete p.token; delete p.art; }
  delete rest.statsRecorded; // the records are kept by the server, after the game (profiles-store.js)
  if (rest.results) { delete rest.results.endedAt; delete rest.results.earned; }
  return { ...rest, log: events.filter((e) => e.text).map((e) => e.text) };
}
