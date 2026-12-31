// Playing on for someone whose time is up (clock.js): their hand is kept, choices answered, nothing blocks, the turn ends.
// One ordinary action at a time, sent through `act`, so a report or a replay has each of them.
import { waitedFor } from './clock.js';
import { decide } from './bot.js';
import { seatOf } from './effects-widen10.js';
import { toDiscard } from './turns.js';
import { zoneList } from './zones.js';

const MAX_STEPS = 60;

// What to try, best first: a choice may turn down an answer that breaks a rule of its own.
function tries(game, pid) {
  const seat = seatOf(game, pid), p = game.playerById(seat), hand = zoneList(game, 'hand', seat);
  if (game.phase === 'mulligan') return [game.choosing ? { type: 'chooseFirst', choice: 'play' } : !p.kept ? { type: 'keep' } : { type: 'bottom', uids: hand.slice(-p.toBottom) }];
  const smart = () => { try { const a = decide(game, pid); return a && a.type !== 'concede' ? [a] : []; } catch { return []; } };
  const c = (game.choices || []).find((x) => x.pid === seat);
  if (c) {
    const open = c.options.filter((o) => !o.disabled).map((o) => o.value), min = c.min ?? 1, answers = [open.slice(0, min), open.slice(-min || open.length), open.slice(0, c.max ?? 1), ...open.map((v) => [v])];
    const no = open.includes('no') ? [['no']] : [];
    return [...no.map((values) => ({ type: 'choose', id: c.id, values })), ...smart().filter((a) => a.type === 'choose'), ...answers.map((values) => ({ type: 'choose', id: c.id, values }))];
  }
  if (p.peek) return [...smart().filter((a) => a.type === 'peekDone'), { type: 'peekDone' }];
  if (game.priority) return [{ type: 'pass' }];
  if (game.turn.active !== seat) return [{ type: 'declareBlockers' }, ...smart()];
  const n = toDiscard(game);
  if (n) return [...smart().filter((a) => a.type === 'discardToHand'), { type: 'discardToHand', uids: hand.slice(0, n) }];
  return [{ type: 'endTurn' }, { type: 'nextStep' }];
}

// act(pid, action) carries one out, and throws if it is refused. Returns whether the game no longer waits for them.
export function playOut(game, pid, act) {
  const turn = game.turn?.number, phase = game.phase;
  for (let i = 0; i < MAX_STEPS; i++) {
    if (game.phase !== phase || game.turn?.number !== turn || !waitedFor(game).includes(pid)) return true;
    const seq = game.eventSeq;
    const done = tries(game, pid).some((a) => { try { act(pid, a); return true; } catch { return false; } });
    if (!done || game.eventSeq === seq) return false;
  }
  return false;
}
