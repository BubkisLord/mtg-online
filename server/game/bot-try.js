// The bot tries a spell before it casts it: on a copy of the game, with what it can't see shuffled (so it can't peek),
// it casts the spell at each target that makes sense, lets everything resolve, and compares what each player then has.
// It casts what leaves it better off. So any card that runs by itself is one a bot can use, with nothing written for it:
// a mana rock, a token maker, a team pump, a board wipe, a card back from the graveyard, an Aura (bot.js calls this for
// what its own rules leave in hand).
//
//   tryOut(game, pid, st, { worth, threats, act, step }) -> a cast action, or null
//
// A spell for this turn only ("until end of turn", an extra combat) is played on to the end of the turn, combat included,
// and compared with the same turn without it.
import { GameError } from './errors.js';
import { cloneState } from './clone.js';
import { mulberry, tapRandom } from './util.js';
import { canSee } from './zones.js';

const MOST = 24; // tries for one decision
// …and the work they may be, in permanents looked at (a step on a full table costs more): a big game still answers at once. Not
// a time, or a game played again from its seed could go another way on a slower computer.
const WORK = 2500;
const THIS_TURN = /until end of turn|this turn|additional combat/i;
const STEPS = 40, TURN_STEPS = 80; // a copy that goes on for longer than this isn't worth following

// ---- the copy ----------------------------------------------------------------------------------
// Everything random in it (a shuffle, a coin, a new uid) comes from its own dice: the real game's are never touched, or a
// game wouldn't replay from its seed or its report.
export function copyOf(game, pid) {
  const g = Object.create(Object.getPrototypeOf(game));
  Object.assign(g, cloneState(game.changeable()), {
    db: game.db, code: game.code, options: { ...game.options }, cardNames: game.cardNames,
    events: [...game.events], eventSeq: game.eventSeq, chat: [], actor: null, undo: null, undoAsk: null,
  });
  let n = 0;
  const own = (name, value) => Object.defineProperty(g, name, { value, enumerable: false });
  own('newUid', () => `o-try${(n += 1).toString(36)}`);
  own('trial', true);
  own('snapshot', () => null); // a copy that goes wrong is thrown away, not put back
  own('restore', () => {});
  let state = (game.turn?.number || 0) * 7919 + game.eventSeq;
  const roll = () => { const [v, s] = mulberry(state); state = s; return v; };
  g.rngState = Math.floor(roll() * 2 ** 31);
  hideUnseen(g, pid, roll);
  return { g, roll };
}
// The cards it can't see change places: each library among itself, an opponent's hand with their library
function hideUnseen(g, pid, roll) {
  for (const p of g.players) {
    const z = g.zones.byPlayer[p.id];
    if (!z) continue;
    const unseen = [...z.library, ...(p.id === pid ? [] : z.hand)].map((u) => g.objects.get(u)).filter((o) => o && !canSee(g, o, pid));
    for (let i = unseen.length - 1; i > 0; i--) { const j = Math.floor(roll() * (i + 1)); [unseen[i].card, unseen[j].card] = [unseen[j].card, unseen[i].card]; }
  }
}

// ---- what a position is worth --------------------------------------------------------------------
const typeNow = (st, o) => o.live?.type || st.cards[o.card]?.faces?.[o.face || 0]?.type || st.cards[o.card]?.type || o.token?.types || '';
const textNow = (st, o) => st.cards[o.card]?.faces?.[o.face || 0]?.text || st.cards[o.card]?.text || o.token?.text || '';
const lifeWorth = (n) => (n <= 0 ? -200 : Math.min(n, 5) * 2 + Math.min(Math.max(n - 5, 0), 10) + Math.max(n - 15, 0) * 0.35);
function holds(st, p, worth) {
  if (p.lost) return -200;
  let v = lifeWorth(p.life) - (p.poison || p.counters?.poison || 0) * 3 + (p.emblems?.length || 0) * 6;
  let mana = 0;
  for (const u of st.zones.battlefield) {
    const o = st.objects[u];
    if (!o || o.controller !== p.id) continue;
    const type = typeNow(st, o), creature = /\bCreature\b/.test(type);
    if (/\bLand\b/.test(type) && !creature) { mana += 1; continue; }
    if (creature || /\bPlaneswalker\b/.test(type)) {
      const kws = (o.live?.keywords || []).map((k) => String(k).toLowerCase());
      const shut = [kws.includes('cantattack') || o.live?.attackBlocked, kws.includes('cantblock')].filter(Boolean).length;
      v += worth(st, o) * (1 - 0.35 * shut);
    } else v += o.token ? 1.5 : 3 + 0.6 * (st.cards[o.card]?.mv ?? 0);
    if (/\{T\}[^:.]*: Add /.test(textNow(st, o))) mana += o.token ? 0.3 : 0.8;
  }
  v += Math.min(mana, 7) * 3.6 + Math.max(mana - 7, 0);
  const hand = p.counts?.hand ?? 0, library = p.counts?.library ?? 60;
  return v + Math.min(hand, 7) * 2.5 + Math.max(hand - 7, 0) * 0.5 - Math.max(0, 8 - library) * 3;
}
// Its own position against the others': half of it the average opponent, half whoever it is going for.
function standing(st, pid, { worth, threats }) {
  if (st.phase === 'ended') return st.winner === pid ? 1000 : -1000;
  const opps = st.players.filter((p) => p.id !== pid && threats[p.id] != null);
  const total = opps.reduce((n, p) => n + threats[p.id], 0) || 1;
  const mine = holds(st, st.players.find((p) => p.id === pid), worth);
  return mine - opps.reduce((n, p) => n + holds(st, p, worth) * (0.5 / opps.length + 0.5 * threats[p.id] / total), 0);
}

// ---- playing it out ------------------------------------------------------------------------------
// Everything on the stack resolves; nobody answers it, and each choice is made as that bot would. `toEnd`: on to the end of the turn.
function settle({ g, roll }, step, toEnd, spend) {
  const turn = g.turn?.number;
  for (let i = 0; i < (toEnd ? TURN_STEPS : STEPS); i++) {
    if (g.phase !== 'playing' || g.turn?.number !== turn) return true;
    spend(g.zones.battlefield.length + 10);
    const busy = g.zones.stack.length || g.choices?.length || g.priority || g.players.some((p) => p.peek?.resume);
    if (!busy && !toEnd) return true;
    let moved = false;
    if (g.priority && !g.choices?.length) { moved = g.tick(g.priority.endsAt); if (moved) continue; }
    for (const p of g.players) {
      if (p.lost) continue;
      const a = step(g, p.id, roll);
      if (!a) continue;
      g.act(p.id, a); moved = true; break;
    }
    if (!moved) return false;
  }
  return false;
}
// Runs something on a copy: what it gives, or null when it can't be done or goes wrong there.
function onCopy(game, pid, run) {
  const copy = copyOf(game, pid), untap = tapRandom(copy.roll);
  try { return run(copy); } catch (e) {
    if (!(e instanceof GameError) && process.env.BOT_TRY_LOUD) throw e;
    return null;
  } finally { untap(); }
}

// ---- what to try ---------------------------------------------------------------------------------
const uniq = (lists) => { const seen = new Set(); return lists.filter((l) => { const k = JSON.stringify(l); return !seen.has(k) && seen.add(k); }); };
// The targets worth trying: the best of an opponent's and of its own of each kind, a player each way, the best card in each graveyard
function aims(st, pid, t, { worth, threats }, x) {
  const least = t.x ? (t.x === 'exactly' ? x : 0) : t.min ?? 1, most = t.x ? x : t.max ?? 1;
  const on = t.legal.map((u) => st.objects[u]).filter(Boolean);
  const by = (list) => [...list].sort((a, b) => worth(st, b) * (threats[b.controller] ?? 1) - worth(st, a) * (threats[a.controller] ?? 1)).map((o) => o.uid);
  const field = on.filter((o) => o.zone === 'battlefield'), creature = (o) => /\bCreature\b/.test(typeNow(st, o));
  const theirs = by(field.filter((o) => o.controller !== pid)), mine = by(field.filter((o) => o.controller === pid));
  const cards = by(on.filter((o) => o.zone === 'graveyard'));
  const players = st.players.filter((p) => t.legal.includes(p.id) && p.id !== pid).sort((a, b) => (threats[b.id] ?? 0) - (threats[a.id] ?? 0)).map((p) => p.id);
  const self = t.legal.includes(pid) ? [pid] : [];
  const out = [];
  if (least === 0) out.push([]);
  if (most <= 1) {
    const first = (list, ok) => list.find((u) => ok(st.objects[u]));
    out.push(...[first(theirs, creature), first(theirs, (o) => !creature(o)), first(mine, creature), first(mine, (o) => !creature(o)), theirs[1], cards[0], cards[1], self[0], players[0]].filter(Boolean).map((u) => [u]));
  } else {
    // one of its own and one of theirs first (a fight, a bite), then the best few of one side
    if (most === 2 || least === 2) for (const [a, b] of [[mine[0], theirs[0]], [mine[0], theirs[1]], [theirs[0], mine[0]], [theirs[0], players[0]], [mine[0], players[0]], [self[0], mine[0]], [cards[0], mine[0]], [mine[0], cards[0]], [cards[0], theirs[0]]]) if (a && b) out.push([a, b]);
    const pools = [theirs, mine, cards, [...players, ...self], [...theirs, ...players], [...mine, ...self]];
    for (const pool of pools) { const n = Math.min(most, pool.length); if (n && n >= least) out.push(pool.slice(0, n)); if (n > least && least > 0) out.push(pool.slice(0, least)); }
  }
  return uniq(out);
}
// The ways to cast one face: modes, and targets for them
function* ways(st, pid, f, help, x) {
  if (!f.modes) {
    if (!f.targets) yield {};
    else if (!f.targets.spell) for (const targets of aims(st, pid, f.targets, help, x)) yield { targets };
    return;
  }
  const ok = f.modes.filter((m) => m.ok && !m.targets?.spell), least = f.chooseMin ?? f.choose ?? 1, most = f.choose || 1;
  const sets = [];
  if (least <= 1) for (const m of ok) sets.push([m]);
  if (least <= 2 && most >= 2) for (let i = 0; i < ok.length; i++) for (let j = i + 1; j < ok.length; j++) sets.push([ok[i], ok[j]]);
  if (least <= 3 && most >= 3 && ok.length >= 3) sets.push(ok.slice(0, 3));
  for (const set of sets) {
    const modes = set.map((m) => m.index), aimed = set.filter((m) => m.targets);
    if (!aimed.length) yield { modes };
    else if (aimed.length === 1) for (const targets of aims(st, pid, aimed[0].targets, help, x)) yield { modes, targets };
    else {
      const each = aimed.map((m) => aims(st, pid, m.targets, help, x).slice(0, 3));
      if (each.every((l) => l.length)) for (let i = 0; i < 3; i++) yield { modes, targets: each.map((l) => l[Math.min(i, l.length - 1)]) };
    }
  }
}

// `spells`: [{ o, f, text, extra }], the card, the face, its text and what its costs need. Cast for a gain of at least `least`.
export function tryOut(game, pid, st, { spells, least = 1, step, view, ...help }) {
  if (!spells.length) return null;
  const now = standing(st, pid, help);
  let tries = 0, work = 0, best = null, turn; // turn: this turn played out without any of them
  const spend = (n) => { work += n; };
  const after = (action, toEnd) => onCopy(game, pid, (copy) => {
    spend(3 * (game.zones.battlefield.length + 10)); // the copy, and looking at how it ended
    if (action) copy.g.act(pid, action);
    return settle(copy, step, toEnd, spend) ? standing(view(copy.g, pid), pid, help) : null;
  });
  const share = Math.max(3, Math.floor(MOST / spells.length)); // each spell gets its turn, however many targets the first has
  for (const { o, f, text, extra } of spells) {
    const toEnd = THIS_TURN.test(text) && !f.permanent && st.turn.step === 'main1';
    if (toEnd && turn === undefined) turn = after(null, true);
    const from = toEnd ? turn : now;
    if (from == null) continue;
    let mine = 0;
    for (const way of ways(st, pid, f, help, extra.x || 0)) {
      if (tries >= MOST || work >= WORK || mine >= share) break;
      tries += 1; mine += 1;
      const action = { type: 'cast', uid: o.uid, face: f.face, ...way, ...extra };
      const v = after(action, toEnd);
      if (v == null) mine -= 0.5; // refused: not the way to aim it
      if (v != null && v - from >= least && (!best || v - from > best.gain)) best = { gain: v - from, action };
    }
  }
  return best;
}
