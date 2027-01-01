// The stack and priority (DESIGN.md "Turn structure, priority and the stack" and "Counterspells and
// response windows"). Whatever is on top of the stack waits through one response window: every
// living player except its controller gets the same timer, whether or not they could respond. The
// window closes when the timer runs out, or early once everyone in it has passed; then the top
// resolves by itself and the next object (if any) gets its own window.
//
// The engine only keeps `game.priority` ({ uid, players, passed, holding, endsAt, baseEndsAt }) and
// timestamps; the server owns the clock and calls `game.tick()` when a window is due. A window with
// `step` instead of a `uid` is a phase-stop window on an empty stack (turns.js): when it closes, play
// moves on to the next step.
import { enterWith } from './effects-loaded.js';
import { GameError } from './errors.js';
import { moveObject, shuffleLibrary } from './zones.js';
import { isAway, resumeAdvance, finishCombatEnd, noteByHand } from './turns.js';
import { scriptStatus } from '../cards/status.js';
import { isPermanentType, castFaces, afterSpell } from './mana.js';
import { scriptFor, resolveScripted, targetedPart } from './effects.js';
import { legalTargets } from './targets.js';
import { settle, ask } from './triggers.js';
import { restartGame } from './restart.js';
import { enchantPlayer } from './triggers-more.js';
import { askLand } from './effects-widen4.js';
import { askMutate, mutateOnto } from './mutate.js';

export const HOLD_MS = 30000;
const MAX_RESOLVES = 100; // a guard: nothing at the table should resolve more than this in one go

const top = (game) => game.zones.stack.at(-1) || null;

// Who gets the window on this object: every living player still here, except its controller.
function windowPlayers(game, o, now) {
  return game.players.filter((p) => !p.lost && p.id !== o.controller && !isAway(p, now)).map((p) => p.id);
}

// A player who has left can't answer what the game was asking them, so nobody waits for them: their own triggers go with
// them, and an effect of someone else's still resolving carries on without them (or, asking again, takes the least it can).
function answerForGone(game) {
  const gone = (pid) => !!game.playerById(pid)?.lost;
  if (game.pendingTriggers?.some((t) => gone(t.controller))) game.pendingTriggers = game.pendingTriggers.filter((t) => !gone(t.controller));
  const asked = new Set();
  for (let i = 0; i < MAX_RESOLVES && game.phase === 'playing'; i++) {
    const c = (game.choices || []).find((x) => gone(x.pid));
    if (!c) return;
    game.choices = game.choices.filter((x) => x !== c);
    const o = c.kind === 'resolve' ? game.objects.get(c.resume?.uid) : null;
    if (o?.zone !== 'stack' || !o.resolving) continue;
    o.resolving.answer = asked.has(o.uid) ? c.options.filter((x) => !x.disabled).slice(0, c.min || 0).map((x) => x.value) : null;
    asked.add(o.uid);
    resolveTop(game, o.uid);
  }
}

// "Always yes for this card" (p.alwaysYes, set by the answer in triggers.js choose): the same "you may" is answered without
// asking, for the rest of the game or until they take it back (the `alwaysYes` action).
function answerAlways(game) {
  for (let i = 0; i < MAX_RESOLVES && game.phase === 'playing'; i++) {
    const c = (game.choices || []).find((x) => x.kind === 'resolve' && x.always && (game.playerById(x.pid)?.alwaysYes || []).includes(x.always));
    const o = c && game.objects.get(c.resume?.uid);
    if (!o || o.zone !== 'stack' || !o.resolving) return;
    game.choices = game.choices.filter((x) => x !== c);
    o.resolving.answer = ['yes'];
    resolveTop(game, o.uid);
  }
}

// Bring `game.priority` in line with the stack: no stack, no window; a new top object, a new window.
// A window nobody is in resolves at once (an opponent who is away holds nothing up).
export function syncStack(game, now = Date.now()) {
  if (game.phase !== 'playing') { game.priority = null; return; }
  for (let i = 0; i < MAX_RESOLVES; i++) {
    answerForGone(game);
    answerAlways(game);
    if (game.restartPending && !resolvingWait(game)) { restartGame(game); return; } // Karn Liberated −14 (restart.js)
    // A spell or ability partway through resolving (waiting on a scry, a choice) finishes first: what
    // triggered meanwhile goes on the stack after it, not on top of it (rule 603.3), which would strand it.
    if (resolvingWait(game)) { if (!game.priority?.step) game.priority = null; return; }
    finishCombatEnd(game); // Merciful Mandate
    settle(game); // state-based actions, and triggers onto the stack
    if (game.phase !== 'playing') { game.priority = null; return; }
    // Someone is choosing (a target for a trigger, a card from a search, a scry): everything waits.
    if (game.choices?.length || resolvingWait(game)) { if (!game.priority?.step) game.priority = null; return; }
    const uid = top(game);
    if (!uid) { if (!game.priority?.step) game.priority = null; return; } // a step window (turns.js) stays open
    if (game.priority?.uid === uid) return;
    const o = game.objects.get(uid);
    const players = windowPlayers(game, o, now);
    if (!players.length) { resolveTop(game); continue; }
    const endsAt = now + (game.options.responseWindow || 4) * 1000;
    game.priority = { uid, players, passed: [], holding: [], endsAt, baseEndsAt: endsAt };
    for (const pid of players) { const x = game.playerById(pid); if (x) x.passUntil = null; } // something to answer: "Pass until…" ends
    return;
  }
  game.priority = null;
}

// Is a spell or ability partway through resolving, waiting for someone's answer? (only looks)
export const midResolution = (game) => {
  const o = game.objects.get(top(game));
  return !!o?.resolving && (!!game.choices?.length || game.players.some((p) => p.peek?.resume === o.uid));
};

// A spell partway through resolving that waits on its controller (a scry look still open).
const resolvingWait = (game) => {
  const o = game.objects.get(top(game));
  if (!o?.resolving) return false;
  if (game.choices?.length || game.players.some((p) => p.peek?.resume === o.uid)) return true;
  resolveTop(game, o.uid); // nobody is answering it any more (a stranded resolution): carry on
  return !!game.objects.get(o.uid)?.resolving;
};

// A card with rules the engine leaves to the table: play doesn't move on by itself in the step it resolves (turns.js carryOn).
const leftToTable = (card) => !!card && scriptStatus(card) !== 'full';

// The top object resolves. A permanent spell enters the battlefield; a scripted instant or sorcery
// runs its effects (effects.js); anything else goes to its owner's graveyard and the log says its
// effect is left to the table.
export function resolveTop(game, uid = top(game)) {
  if (!uid || uid !== top(game)) return;
  const o = game.objects.get(uid);
  if (o.ability) { resolveScripted(game, o, scriptFor(game, o), o.ability.name, { ask }); return; }
  const card = game.card(o.card);
  const face = castFaces(card)[o.face || 0] ?? (o.face ? { name: card?.faces?.[o.face]?.name, type: card?.faces?.[o.face]?.type } : undefined); // a transformed spell: its back face
  const type = face?.type ?? card?.type ?? o.token?.types?.join(' ') ?? '';
  const permanent = o.faceDown || isPermanentType(type);
  if (!o.faceDown && leftToTable(card)) noteByHand(game);
  const name = o.faceDown ? 'A face-down spell' : (face?.name || game.cardName(o));
  const script = !permanent ? scriptFor(game, o) : null;
  if (script && resolveScripted(game, o, script, name, { ask })) return;
  game.priority = null;
  // "If this artifact would enter, you may discard a land card instead." (Mox Diamond): asked first; the answer comes back here
  if (permanent && !o.faceDown && scriptFor(game, o)?.landOrGraveyard && !o.landPaid) {
    if (o.landPaid !== false && askLand(game, o, name)) return;
    const { obj } = moveObject(game, o, 'graveyard', { by: null, quiet: true });
    game.emit('resolve', { uid, newUid: obj?.uid ?? null, to: 'graveyard', text: `No land was discarded for ${name}, so it goes to ${game.playerName(o.owner)}'s graveyard.` }, { by: null, manual: false });
    return;
  }
  // An Aura spell enters attached to what it targeted; with that gone it goes to the graveyard.
  const aura = permanent && !o.faceDown && !o.bestowFizzled ? scriptFor(game, o)?.aura : null;
  if (aura && o.targets?.length) {
    const host = o.targets.find((t) => legalTargets(game, o, targetedPart({ aura }), o.controller).includes(t));
    if (o.mutating) {
      if (!host) { delete o.mutating; o.targets = []; resolveTop(game, uid); return; } // it resolves as a creature
      if (!o.mutateSide) askMutate(game, o, host, name); else mutateOnto(game, o, host, name);
      return;
    }
    if (!host && o.bestowed) { o.bestowFizzled = true; o.targets = []; resolveTop(game, uid); return; } // it resolves as a creature
    if (!host) {
      const { obj } = moveObject(game, o, 'graveyard', { by: null, quiet: true });
      game.emit('resolve', { uid, newUid: obj?.uid ?? null, to: 'graveyard', fizzled: true, text: `${name} has nothing legal to enchant, so it goes to ${game.playerName(o.owner)}'s graveyard.` }, { by: null, manual: false });
      return;
    }
    const { obj } = moveObject(game, o, 'battlefield', { by: null, quiet: true, enter: o.enter || null });
    const onPlayer = !!game.playerById(host); // a Curse: "Enchant player" (triggers-more.js)
    if (obj && scriptFor(game, o)?.raises) obj.raising = host; // Animate Dead: its own ability brings the card back, then attaches
    else if (obj) { if (onPlayer) enchantPlayer(game, obj, host); else obj.attachedTo = host; }
    game.emit('resolve', { uid, newUid: obj?.uid ?? null, to: 'battlefield', scripted: true, text: `${name} resolved onto the battlefield, attached to ${onPlayer ? game.playerName(host) : game.cardName(game.objects.get(host))}.` }, { by: null, manual: false });
    return;
  }
  const after = !permanent ? afterSpell(game, o) : null; // an Adventure: exiled; an Omen: shuffled in
  const { obj } = moveObject(game, o, permanent ? 'battlefield' : after || (o.rebound || o.rodExile ? 'exile' : 'graveyard'), { by: null, quiet: true, faceDown: o.faceDown, enter: o.enter || null });
  if (obj && o.rebound && !permanent) obj.reboundBy = { pid: o.controller, after: game.turn?.number ?? 0 };
  if (obj && o.rodExile && !o.rebound && !permanent && obj.zone === 'exile') obj.exiledWith = o.rodExile; // Rod of Absorption
  if (obj && after === 'exile') obj.adventureBy = o.owner;
  if (obj && after === 'library') shuffleLibrary(game, o.owner);
  if (obj && o.face && !after) obj.face = o.face;
  if (obj && o.evoked) obj.evoked = true;
  if (obj && o.onEnter && permanent) enterWith(game, obj, o.onEnter); // "that creature enters with two additional +1/+1 counters on it" (effects-loaded.js)
  const where = permanent ? 'onto the battlefield' : !obj ? '(a copy: it ceases to exist)' : after === 'hand' ? `back to ${game.playerName(o.owner)}'s hand${o.buyback ? ' (buyback)' : ''}` : after === 'exile' ? 'into exile on an adventure (its creature can be cast from there)' : after === 'library' ? `into ${game.playerName(o.owner)}'s library, shuffled` : `into ${game.playerName(o.owner)}'s graveyard`;
  const effect = !permanent && card ? ' Carry out its effect by hand.' : '';
  game.emit('resolve', { uid, newUid: obj?.uid ?? null, to: permanent ? 'battlefield' : after || 'graveyard', text: `${name} resolved ${where}.${effect}` }, { by: null, manual: false });
}

// The server's clock: resolve the window that has run out. Returns whether anything changed.
export function tickStack(game, now = Date.now()) {
  const pr = game.priority;
  if (!pr || now < pr.endsAt) return false;
  if (pr.step) { resumeAdvance(game, pr); syncStack(game, now); return true; }
  if (top(game) === pr.uid) resolveTop(game);
  syncStack(game, now);
  return true;
}

function inWindow(game, p) {
  const pr = game.priority;
  if (!pr) throw new GameError('Nothing is waiting on the stack');
  if (pr.step && !pr.players.includes(p.id)) throw new GameError('You are not in this window');
  if (!pr.players.includes(p.id)) throw new GameError('You are not responding to this');
  return pr;
}

export const STACK = {
  // Done with this window. Once everyone in it has passed, the top resolves.
  pass(game, p) {
    const pr = inWindow(game, p);
    if (!pr.passed.includes(p.id)) pr.passed.push(p.id);
    pr.holding = pr.holding.filter((id) => id !== p.id);
    if (!pr.holding.length) pr.endsAt = pr.baseEndsAt; // no one is reading any more: the normal timer again
    if (!pr.players.every((id) => pr.passed.includes(id))) return;
    if (pr.step) resumeAdvance(game, pr); else resolveTop(game);
    syncStack(game);
  },
  // Ask me again: takes back an "always yes" (answerAlways). Only its player is told.
  alwaysYes(game, p, a) {
    if (!(p.alwaysYes || []).includes(a.key)) throw new GameError('You are asked about that already');
    p.alwaysYes = p.alwaysYes.filter((k) => k !== a.key);
    game.emit('info', {}, { by: p.id, priv: [{ to: [p.id], fields: { text: `You will be asked again: ${a.key.replace(/\?$/, '')}.` } }] });
  },
  // "Let me read that": the timer stops running out for up to 30 seconds. Everyone sees who is thinking.
  hold(game, p) {
    const pr = inWindow(game, p);
    if (pr.passed.includes(p.id)) throw new GameError('You have already passed');
    if (pr.holding.includes(p.id)) return;
    pr.holding.push(p.id);
    pr.endsAt = Math.max(pr.endsAt, Date.now() + HOLD_MS);
    game.emit('hold', { pid: p.id, text: `${p.name} is thinking.` }, { by: p.id });
  },
};
