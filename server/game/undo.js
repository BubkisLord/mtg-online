// Taking back the last action (DESIGN.md "Misclick takeback" and "Trust and undo").
//   undo          your own last action, until anyone else acts or passes
//   requestUndo   the last sandbox action, by anyone else at the table; whoever did it accepts or declines (answerUndo)
// game.undo = { pid, snap, text, manual, locked, ok, … } keeps the game as it was before that one action. It is never
// saved or sent. `ok` turns false for good once taking it back would leave someone knowing a card they shouldn't, or
// give a second try at something random: a card left a library or a hand its actor couldn't see, a hidden card was
// shown to anyone, something was shuffled, rolled or chosen at random, or the turn passed.
import { GameError } from './errors.js';
import { canSee, isHiddenZone } from './zones.js';
import { randomUses } from './util.js';

// These change nothing worth taking back, so they leave the last action as it is.
const SOCIAL = new Set(['chat', 'emote', 'stops', 'hold', 'undo', 'requestUndo', 'answerUndo', 'alwaysYes']);
const SANDBOX_TYPES = new Set(['move', 'tap', 'untapAll', 'flip', 'transform', 'attach', 'control', 'counter', 'life', 'cmdDamage', 'token', 'amass', 'byHand', 'draw', 'mill', 'shuffle', 'peek', 'peekDone', 'reveal', 'mana', 'pt', 'keywords', 'prepare', 'note']);

// Done by hand rather than by the rules? (turns.js: play then doesn't carry on by itself in that step.) Tapping for mana, answering a look
// the game asked for and playing a land are ordinary plays. `land`: this move played one.
export const isByHand = (a, { land = false } = {}) => !!a.force || (SANDBOX_TYPES.has(a.type) && !['tap', 'peekDone', 'note'].includes(a.type) && !(a.type === 'move' && (a.play || land)));

const seers = (game, o) => [null, ...game.players.map((p) => p.id)].filter((v) => canSee(game, o, v)).join();
// Every card the actor can't see before acting: where it is and who can see it.
function hiddenFrom(game, pid) {
  const out = new Map();
  for (const o of game.objects.values()) if ((isHiddenZone(o.zone) || o.faceDown) && !canSee(game, o, pid)) out.set(o.uid, `${o.zone}|${seers(game, o)}`);
  return out;
}

// Called before an action; the result goes to noteAction once it has gone through.
export function beforeAction(game, pid, type) {
  if (game.phase !== 'playing' || game.trial || SOCIAL.has(type) || type === 'pass') return null; // trial: a bot's copy (bot-try.js)
  return { hidden: hiddenFrom(game, pid), random: randomUses(), seq: game.eventSeq, turn: game.turn?.number, active: game.turn?.active, out: game.players.filter((p) => p.lost).length };
}

function stillFair(game, u) {
  if (game.phase !== 'playing' || game.turn?.number !== u.turn || game.turn?.active !== u.active) return false;
  if (randomUses() !== u.random || game.players.filter((p) => p.lost).length !== u.out) return false;
  for (const [uid, was] of u.hidden) { const o = game.objects.get(uid); if (!o || `${o.zone}|${seers(game, o)}` !== was) return false; }
  // a choice that shows hidden cards (a library search) has shown them already
  for (const c of game.choices || []) for (const o of c.options || []) if (u.hidden.has(o.value) || (o.card && !game.objects.has(o.value) && !game.playerById(o.value))) return false;
  return true;
}

export function noteAction(game, p, action, snap, before) {
  const type = action.type;
  if (SOCIAL.has(type)) return;
  if (type === 'pass') { settleUndo(game, !p.bot); return; }
  game.undoAsk = null;
  if (!before || game.phase !== 'playing') { game.undo = null; return; }
  const ev = game.events.find((e) => e.seq > before.seq && e.by === p.id && e.text);
  const u = { pid: p.id, snap, ...before, manual: SANDBOX_TYPES.has(type) && !(type === 'move' && action.play), locked: false, text: ev?.text || '' };
  u.ok = !!ev && stillFair(game, u);
  game.undo = u.ok ? u : null;
}

// Someone passed or a window ran out. `seen`: a person let it go by, so its owner can't take it back alone any more
// (a bot passing at once doesn't count, or nobody could take back a misclick against one).
export function settleUndo(game, seen) {
  const u = game.undo;
  if (!u) return;
  if (seen) u.locked = true;
  if (!stillFair(game, u) || (u.locked && !u.manual)) { game.undo = null; game.undoAsk = null; }
}

// Settings and connections as they are now, not as they were.
const KEEP = ['connected', 'disconnectedAt', 'stops', 'askOrder', 'askMay', 'art', 'sleeve', 'playmat', 'clock'];
function takeBack(game, by) {
  const u = game.undo;
  const kept = new Map(game.players.map((p) => [p.id, Object.fromEntries(KEEP.map((k) => [k, p[k]]))]));
  const yes = new Map(game.players.map((p) => [p.id, p.alwaysYes || []]));
  const { clock } = game; // time spent stays spent
  game.restoreState(u.snap.state);
  game.clock = clock;
  for (const p of game.players) p.alwaysYes = (p.alwaysYes || []).filter((k) => yes.get(p.id).includes(k)); // an "ask me again" since then stands
  for (const p of game.players) for (const [k, v] of Object.entries(kept.get(p.id))) if (v === undefined) delete p[k]; else p[k] = v;
  game.undo = null; game.undoAsk = null;
  // a window that was open then gets its full time again
  if (game.priority) { const now = Date.now(); game.priority.endsAt = game.priority.baseEndsAt = now + (game.options.responseWindow || 4) * 1000; game.priority.holding = []; }
  const who = game.playerName(u.pid);
  game.emit('undo', { pid: u.pid, asked: by !== u.pid ? by : null, text: by === u.pid ? `${who} took that back: “${u.text}”` : `Taken back at ${game.playerName(by)}’s request: “${u.text}”` }, { by: u.pid });
}

export const UNDO = {
  undo(game, p) {
    const u = game.undo;
    if (!u || u.pid !== p.id || u.locked) throw new GameError('Nothing to take back: it can only be your own last action, before anyone else acts, and not once hidden cards were seen');
    takeBack(game, p.id);
  },
  requestUndo(game, p) {
    const u = game.undo;
    if (!u || !u.manual) throw new GameError('Only the last thing done by hand can be taken back, and not once hidden cards were seen');
    if (u.pid === p.id) return UNDO.undo(game, p);
    if (game.undoAsk) throw new GameError('Someone has asked already');
    game.undoAsk = { by: p.id, pid: u.pid };
    game.emit('undoAsk', { pid: u.pid, text: `${p.name} asks ${game.playerName(u.pid)} to take back: “${u.text}”` }, { by: p.id });
  },
  answerUndo(game, p, a) {
    const ask = game.undoAsk;
    if (!ask || ask.pid !== p.id || !game.undo) throw new GameError('Nobody is asking you to take anything back');
    if (a.accept === true) return takeBack(game, ask.by);
    game.undoAsk = null;
    game.emit('undoAsk', { pid: p.id, text: `${p.name} keeps it as it is.` }, { by: p.id });
  },
};

export function undoView(game, me) {
  const u = game.undo, ask = game.undoAsk;
  if (!u || !me || game.playerById(me)?.lost) return null;
  return { text: u.text, mine: u.pid === me && !u.locked, canAsk: u.manual && u.pid !== me && !ask && !game.playerById(u.pid)?.bot, ask: ask ? { by: ask.by, mine: ask.pid === me } : null };
}
