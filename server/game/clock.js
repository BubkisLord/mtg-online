// The turn clock (DESIGN.md "The turn clock"): the house rule `turnClock` (seconds; 0 is off), always on in "Find a game".
// Only the time the game spends waiting for a player counts, never anyone else's response window. Each turn a player has
// `turnClock` seconds if it is theirs and half that if it isn't (blocks, choices, holding a window open), then a reserve
// of `turnClock` seconds for the whole game. Once both are gone the table plays on for them (clock-play.js); the second
// time in a row, or the third in all, they lose.
//
//   game.clock = { pids, since, on }     who is waited for, from when; on: false while nobody is at the table
//   p.clock = { key, left, reserve, outs, out, idle, tries }   key: the turn `left` is for; out: the turn they last ran out in;
//                                        idle: nothing done by themselves since
// The engine keeps timestamps only: the server calls game.tick() when time is due (index.js armClock).
import { combatWaitingOn } from './combat.js';
import { driverOf } from './effects-widen10.js';
import { playerLeaves } from './turns.js';
import { maybeBeginPlay } from './mulligan.js';

export const CLOCK_MAX = 300;     // seconds
export const GRACE_MS = 5000;     // for each further decision in a turn they ran out in
const MAX_OUTS = 3;
const MAX_TRIES = 3;              // times the table may fail to play on for them, before they are out

const total = (game) => (game.trial ? 0 : (game.options.turnClock || 0) * 1000);
const keyOf = (game) => (game.phase === 'mulligan' ? 'mulligan' : `t${game.turn?.number}`);
const live = (game) => game.phase === 'mulligan' || game.phase === 'playing';
const present = (game) => game.players.some((p) => !p.bot && !p.lost && p.connected);

// The seats the game is waiting on now. Response windows have their own timer, so in one only those holding it open count.
function seatsWaitedFor(game) {
  if (game.phase === 'mulligan') return game.choosing ? [game.choosing] : game.players.filter((p) => !p.kept || p.toBottom > 0).map((p) => p.id);
  if (game.choices?.length) return game.choices.map((c) => c.pid);
  const looking = game.players.filter((p) => p.peek?.resume).map((p) => p.id);
  if (looking.length) return looking;
  const pr = game.priority;
  if (pr) return pr.holding.filter((pid) => !pr.passed.includes(pid));
  if (game.turn.step === 'blockers' && game.combat?.declared) { const w = combatWaitingOn(game); if (w.length) return w; }
  return [game.turn.active];
}
// …and the people who sit in them (a turn someone else controls is on that player's time). Bots have no clock.
export function waitedFor(game) {
  if (!live(game)) return [];
  const d = game.phase === 'playing' ? driverOf(game) : null;
  const pids = seatsWaitedFor(game).map((pid) => (d?.pid === pid ? d.by : pid));
  return [...new Set(pids)].filter((pid) => { const p = game.playerById(pid); return p && !p.bot && !p.lost; });
}

const elapsed = (game, pid, now) => (game.clock?.on && game.clock.pids.includes(pid) ? Math.max(0, now - game.clock.since) : 0);
const timeLeft = (game, p, now) => p.clock.left + p.clock.reserve - elapsed(game, p.id, now);

// Charge the time gone by to those waited for, then look again at who that is. Called after every step.
export function syncClock(game, now = Date.now()) {
  const T = total(game);
  if (!T || !live(game)) { if (game.clock) game.clock = null; return; }
  const was = game.clock?.on ? game.clock.pids : [];
  for (const pid of was) {
    const c = game.playerById(pid)?.clock, gone = elapsed(game, pid, now);
    if (!c) continue;
    const over = Math.max(0, gone - c.left);
    c.left -= gone - over;
    c.reserve = Math.max(0, c.reserve - over);
  }
  const key = keyOf(game), pids = waitedFor(game), d = game.phase === 'playing' ? driverOf(game) : null;
  for (const pid of pids) {
    const p = game.playerById(pid), own = game.phase === 'playing' && (d ? d.by : game.turn.active) === pid;
    const c = p.clock ||= { key: null, left: 0, reserve: T, outs: 0, out: null, idle: false, tries: 0 };
    if (c.key !== key) { c.key = key; c.left = own ? T : T / 2; } else if (c.out === key && !was.includes(pid)) c.left = Math.max(c.left, GRACE_MS);
  }
  game.clock = { pids, since: now, on: present(game) };
}
// Has somebody come back to an empty table, or the last one left it? (The server then syncs, so nobody's time runs meanwhile.)
export const clockStale = (game) => live(game) && total(game) > 0 && !!game.clock?.on !== present(game);

// A player did something themselves, or (auto) the table did it for them.
export function noteClock(game, pid, auto) {
  const c = game.playerById(pid)?.clock;
  if (c) { c.tries = 0; if (!auto) c.idle = false; }
}

// Who is out of time now, and when the next one will be (null: no clock is running).
export const overdue = (game, now = Date.now()) => (game.clock?.on ? game.clock.pids.find((pid) => { const p = game.playerById(pid); return p?.clock && !p.lost && timeLeft(game, p, now) <= 0; }) || null : null);
export function clockDue(game) {
  if (!game.clock?.on || !live(game)) return null;
  const ends = game.clock.pids.map((pid) => game.playerById(pid)).filter((p) => p?.clock && !p.lost).map((p) => game.clock.since + p.clock.left + p.clock.reserve);
  return ends.length ? Math.min(...ends) : null;
}

// Time is up for someone: said in the log, and at last they are out. Returns whether anything changed.
export function tickClock(game, now = Date.now()) {
  const pid = overdue(game, now);
  if (!pid) return false;
  syncClock(game, now);
  const p = game.playerById(pid), c = p.clock;
  if (c.out === c.key) { if (++c.tries > MAX_TRIES) lose(game, p); return true; }
  c.outs += 1;
  if (c.idle || c.outs >= MAX_OUTS) { lose(game, p); return true; }
  c.out = c.key; c.idle = true; c.tries = 0;
  game.emit('timeout', { pid, text: `${p.name} ran out of time: the table plays on for them. ${c.outs === MAX_OUTS - 1 ? 'Once more' : 'Twice in a row'} and they lose the game.` }, { by: null, manual: false });
  return true;
}
function lose(game, p) {
  p.lossReason = 'time';
  game.emit('eliminated', { pid: p.id, reason: 'time', text: `${p.name} ran out of time and loses the game.` }, { by: null, manual: false });
  playerLeaves(game, p, 'time');
  maybeBeginPlay(game);
}

// What everyone sees: whose time runs, and what is left of it (times left, as clocks differ between machines).
export function clockView(game) {
  if (!total(game) || !game.clock || !live(game)) return null;
  const now = Date.now();
  return {
    on: game.clock.on,
    waiting: game.clock.pids.map((pid) => game.playerById(pid)).filter((p) => p?.clock && !p.lost).map((p) => {
      const t = timeLeft(game, p, now);
      return { pid: p.id, left: Math.max(0, t - p.clock.reserve), reserve: Math.max(0, Math.min(p.clock.reserve, t)) };
    }),
  };
}
