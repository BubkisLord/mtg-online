// Replays: every finished game, kept whole, to step through on the table (public/replay.js).
// While a game runs, trace() (reports.js) keeps how each turn began and every step since. At each save (index.js
// persist) the turns finished so far go to data/replays/live/<code>.gz, one gzip member each, so a long game takes no
// memory and survives a restart. At game over the cards are added and it becomes data/replays/<when>-<code>.gz, with
// <when>-<code>.json saying who played and where each part starts. A turn is played again only when someone watches it,
// always from its own start: an engine change since then can bend the rest of a turn, never the rest of the game.
// It holds every hand and library, so nothing is served until the game (and its match) is over.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { cardsIn, noTokens, replaySteps } from './reports.js';
import { matchLive } from './game/match.js';
import { DATA_DIR } from './config.js';

export const REPLAY_SCHEMA = 1;
const KEEP_FILES = 200;
const LOG_KEPT = 120; // log lines kept at each turn's start: the table shows the last 100
const ID = /^\d{4}-\d{2}-\d{2}-\d{6}-[A-Z0-9]{1,8}(-\d+)?$/;
const CODE = /^[A-Z0-9]{1,8}$/;
const dir = () => path.join(process.env.MTG_DATA || DATA_DIR, 'replays');
const live = (code, ext) => path.join(dir(), 'live', `${code}.${ext}`);
const kept = (id, ext) => path.join(dir(), `${id}.${ext}`);
const two = (n) => String(n).padStart(2, '0');
const readJson = (file) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; } };
function writeJson(file, data) { fs.writeFileSync(`${file}.tmp`, JSON.stringify(data)); fs.renameSync(`${file}.tmp`, file); }

// The live file's contents list, if it belongs to this very game (a rematch keeps the code).
function liveMeta(game) {
  const m = readJson(live(game.code, 'json'));
  return m?.schema === REPLAY_SCHEMA && m.startedAt === game.startedAt ? m : null;
}
// A part goes at the end the list knows of: whatever a crash left after it is written over.
function append(game, meta, data) {
  const file = live(game.code, 'gz'), part = zlib.gzipSync(JSON.stringify(data)), at = meta.size;
  if (at) fs.truncateSync(file, at);
  fs[at ? 'appendFileSync' : 'writeFileSync'](file, part);
  meta.size = at + part.length;
  return [at, part.length];
}

// Save the turns played since the last time. A turn saved halfway (everyone left) goes on as a second part.
export function saveTurns(entry) {
  const { game } = entry;
  if (game.practice || !CODE.test(game.code)) return;
  const todo = (entry.trace || []).filter((s) => !s.saved && s.steps.length);
  if (!todo.length) return;
  let meta = liveMeta(game);
  if (!meta) { meta = { schema: REPLAY_SCHEMA, startedAt: game.startedAt, size: 0, parts: [] }; fs.mkdirSync(path.join(dir(), 'live'), { recursive: true }); }
  for (const s of todo) {
    const start = noTokens(JSON.parse(s.start));
    start.events = start.events.slice(-LOG_KEPT);
    const where = append(game, meta, { start, steps: s.steps, lead: s.lead });
    meta.parts.push({ turn: start.phase === 'playing' ? start.turn.number : 0, active: start.phase === 'playing' ? start.turn.active : null, where });
    s.saved = true;
  }
  writeJson(live(game.code, 'json'), meta);
}

// The game is over: keep it. Returns the replay's id, or null when there is nothing to show.
export function finishReplay(entry) {
  const { game } = entry;
  if (game.practice || game.phase !== 'ended') return null;
  saveTurns(entry);
  const meta = liveMeta(game);
  if (!meta?.parts.length) return null;
  meta.cards = append(game, meta, cardsIn(game, [readPart(live(game.code, 'gz'), meta.parts[0].where).start]));
  const d = new Date();
  const stamp = `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}${two(d.getSeconds())}-${game.code}`;
  let id = stamp;
  for (let i = 2; fs.existsSync(kept(id, 'json')); i++) id = `${stamp}-${i}`;
  Object.assign(meta, {
    id, code: game.code, at: d.toISOString(), mode: game.options.mode, turns: game.turn?.number || 0, winner: game.winner,
    players: game.players.map((p) => ({ id: p.id, name: p.name, account: p.bot ? null : p.account || null, bot: !!p.bot, deck: p.deckName || null })),
  });
  fs.renameSync(live(game.code, 'gz'), kept(id, 'gz'));
  writeJson(kept(id, 'json'), meta);
  fs.rmSync(live(game.code, 'json'), { force: true });
  for (const old of listReplays().slice(KEEP_FILES)) for (const ext of ['json', 'gz']) fs.rmSync(kept(old, ext), { force: true });
  return id;
}

// A game removed before its end leaves no replay.
export function dropReplay(code) {
  if (CODE.test(code || '')) for (const ext of ['gz', 'json']) fs.rmSync(live(code, ext), { force: true });
}

export function listReplays() { // newest first
  try { return fs.readdirSync(dir()).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)).filter((id) => ID.test(id)).sort().reverse(); } catch { return []; }
}
export const hasReplay = (id) => ID.test(id || '') && fs.existsSync(kept(id, 'json'));
export function readReplay(id) {
  const m = ID.test(id || '') ? readJson(kept(id, 'json')) : null;
  return m?.schema === REPLAY_SCHEMA ? m : null;
}
// Its players may still be in the match it belongs to, where seeing the other hands would tell.
export const replayOpen = (meta, games) => { const g = games.get(meta.code)?.game; return !(g && matchLive(g)); };

// What the page needs before the first turn.
export function replayInfo(meta) {
  const { id, code, at, mode, turns, winner, players, parts } = meta;
  return { id, code, at, mode, turns, winner, players, parts: parts.map(({ turn, active, where }) => ({ turn, active, size: where[1] })) };
}

function readPart(file, [at, length]) {
  const fd = fs.openSync(file, 'r');
  try { const buf = Buffer.alloc(length); fs.readSync(fd, buf, 0, length, at); return JSON.parse(zlib.gunzipSync(buf)); } finally { fs.closeSync(fd); }
}

// One part as a seat saw it: { frames: [{ state, events, seq, hand }], cards, log }. `hand`, in a duel: the cards the other
// player held, for showing both hands. The first frame is how it began; then
// one for each step that said something. What the frames share (card texts, the log) is sent once.
export function replayPart(meta, i, seat) {
  const part = meta.parts[i];
  if (!part || !meta.players.some((p) => p.id === seat)) return null;
  const file = kept(meta.id, 'gz');
  const { start, steps, lead } = readPart(file, part.where);
  const frames = [], cards = {}, log = new Map();
  const across = meta.players.length === 2 ? meta.players.find((p) => p.id !== seat).id : null;
  const handOf = (game) => {
    const v = game.stateFor(across), held = (v.zones.byPlayer[across]?.hand || []).map((u) => v.objects[u]?.card).filter(Boolean);
    for (const c of held) cards[c] = v.cards[c];
    return held;
  };
  let seq = lead ?? start.eventSeq;
  const shoot = (game) => {
    const { cards: used, log: lines, ...state } = watched(game.stateFor(seat), seat);
    Object.assign(cards, used);
    for (const e of lines) log.set(e.seq, e);
    frames.push(structuredClone({ state, events: game.eventsFor(seat, seq), seq: game.eventSeq, ...(across && { hand: handOf(game) }) })); // a view shares its parts with the game, which plays on
    seq = game.eventSeq;
  };
  replaySteps({ start, steps, cards: readPart(file, meta.cards) }, {
    onStart: shoot,
    // the step that ends a turn is the next part's first frame: shown there, with what it said
    onStep: (r, n, game) => { if (!r.error && game.eventSeq > seq && !(n === steps.length - 1 && i < meta.parts.length - 1)) shoot(game); },
  });
  return { frames, cards, log: [...log.values()].sort((a, b) => a.seq - b.seq) };
}

// A seat's view with nothing left to do in it: the table draws it as for someone watching, from that seat.
function watched(s, seat) {
  return {
    ...s, you: null, spectator: true, seat, mana: null, stops: null, undo: null, peek: null, suggestLoss: null, alwaysYes: [], chat: [],
    priority: s.priority && { ...s.priority, mine: false, paused: true },
    clock: null,
    choice: s.choice && { id: s.choice.id, pid: s.choice.pid, kind: s.choice.kind, prompt: s.choice.prompt, mine: false },
    players: s.players.map((p) => ({ ...p, connected: true, away: false })),
  };
}
