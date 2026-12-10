// Turns and steps in the sandbox: whose turn it is, what each step does by itself (untap, draw,
// end-of-turn cleanup), and players leaving the game. Everything else at the table is manual.
import { GameError } from './errors.js';
import { STEPS, drawCards, clearEndOfTurn, removeObject } from './zones.js';
import { beginCombat, leaveDamageStep, endCombat, combatNextStep } from './combat.js';

const STEP_NAMES = { untap: 'untap', upkeep: 'upkeep', draw: 'draw step', main1: 'first main phase', beginCombat: 'beginning of combat', attackers: 'declare attackers', blockers: 'declare blockers', damage: 'combat damage', endCombat: 'end of combat', main2: 'second main phase', end: 'end step', cleanup: 'cleanup' };
export const stepName = (s) => STEP_NAMES[s] || s;

export const living = (game) => game.players.filter((p) => !p.lost);
// A player whose connection has been gone this long may be removed by the others (`eliminate`), and
// the others may move their turn along. The server keeps `connected` / `disconnectedAt` up to date.
export const AWAY_MS = 60000;
export const isAway = (p, now = Date.now()) => !p.bot && !p.connected && now - (p.disconnectedAt || 0) >= AWAY_MS;
const emptyPools = (game) => { for (const p of game.players) for (const k of Object.keys(p.manaPool)) p.manaPool[k] = 0; };

// Untap a player's permanents, as their untap step (or the Untap all button) does. A tapped
// permanent with a stun counter stays tapped and loses one stun counter instead (rule 122.1d);
// an untapped one keeps its stun counters. Returns how many permanents untapped.
export function untapPermanents(game, pid, { untapStep = false } = {}) {
  let n = 0;
  const stunned = [];
  for (const uid of game.zones.battlefield) {
    const o = game.objects.get(uid);
    if (o.controller !== pid) continue;
    if (untapStep) o.summoningSick = false; // continuously controlled since the start of this turn
    if (!o.tapped) continue;
    if (o.counters.stun > 0) {
      o.counters.stun -= 1;
      if (!o.counters.stun) delete o.counters.stun;
      stunned.push(o);
      continue;
    }
    o.tapped = false;
    n += 1;
  }
  if (stunned.length) {
    const names = stunned.map((o) => (o.faceDown ? 'a face-down permanent' : game.cardName(o)));
    game.emit('stun', { pid, uids: stunned.map((o) => o.uid), text: `${names.join(', ')} stayed tapped and lost a stun counter.` }, { by: pid });
  }
  return n;
}

// Mulligans are done: turn 1 starts in the first main phase. Only multiplayer modes let the first
// player draw on turn 1 (the 1v1 first player skips it, rule 103.8a).
export function beginPlay(game) {
  game.phase = 'playing';
  game.turn = { number: 1, active: game.firstPlayer, step: 'main1' };
  for (const p of game.players) p.landsPlayed = 0;
  game.emit('turn', { number: 1, active: game.firstPlayer, text: `Turn 1: ${game.playerName(game.firstPlayer)}.` });
  if (game.mode.firstPlayerDraws) drawCards(game, game.firstPlayer, 1, { by: game.firstPlayer });
  game.emit('step', { step: 'main1', active: game.firstPlayer, text: `${game.playerName(game.firstPlayer)}: ${stepName('main1')}.` });
}

function enterStep(game, step) {
  const { turn } = game;
  if (turn.step === 'damage') leaveDamageStep(game);
  emptyPools(game);
  turn.step = step;
  const who = game.playerName(turn.active);
  game.emit('step', { step, active: turn.active, text: `${who}: ${stepName(step)}.` }, { by: turn.active });
  if (step === 'draw') {
    const skip = turn.number === 1 && turn.active === game.firstPlayer && !game.mode.firstPlayerDraws;
    if (!skip) drawCards(game, turn.active, 1, { by: turn.active });
  }
  if (step === 'beginCombat') beginCombat(game);
  if (step === 'endCombat') endCombat(game);
  if (step === 'cleanup') clearEndOfTurn(game);
}

function beginTurn(game, pid) {
  const { turn } = game;
  turn.number += 1;
  turn.active = pid;
  game.combat = null;
  for (const p of game.players) { p.landsPlayed = 0; p.drewFromEmpty = false; }
  emptyPools(game);
  game.emit('turn', { number: turn.number, active: pid, text: `Turn ${turn.number}: ${game.playerName(pid)}.` }, { by: pid });
  // The untap step has no priority, so it happens and play moves straight on to upkeep.
  turn.step = 'untap';
  untapPermanents(game, pid, { untapStep: true });
  enterStep(game, 'upkeep');
}

// Only the active player moves their turn along, unless they have been away a while.
const requireActive = (game, p, what) => {
  if (game.turn.active === p.id) return;
  const active = game.playerById(game.turn.active);
  if (active && isAway(active)) return;
  throw new GameError(`Only the active player can ${what}`);
};

// `to`: keep going, step by step, until that later step of this turn (main 1 straight to declare
// attackers, say). A combat step waiting on something (attackers to confirm, blocks, damage) stops there.
export function nextStep(game, p, to = null) {
  requireActive(game, p, 'move to the next step');
  const target = to == null ? null : STEPS.indexOf(to);
  if (to != null && !(target > STEPS.indexOf(game.turn.step))) throw new GameError('That step is not later in this turn');
  for (let guard = 0; guard < STEPS.length; guard++) {
    if (!combatNextStep(game, p)) {
      const i = STEPS.indexOf(game.turn.step);
      if (i >= STEPS.length - 1) return passTurn(game);
      enterStep(game, STEPS[i + 1]);
    }
    if (target == null || STEPS.indexOf(game.turn.step) >= target || game.phase !== 'playing') return;
    if (['attackers', 'blockers'].includes(game.turn.step)) return;
  }
}

// Straight to a step, leaving out the ones between (no attackers: blockers and damage are skipped).
export function goToStep(game, step) { enterStep(game, step); }

export function endTurn(game, p) {
  requireActive(game, p, 'end the turn');
  if (game.turn.step === 'damage') leaveDamageStep(game);
  if (game.turn.step !== 'cleanup') clearEndOfTurn(game);
  game.combat = null;
  passTurn(game);
}

// To the next player in seat order who is still in the game.
function passTurn(game) {
  const n = game.players.length;
  const at = game.players.findIndex((x) => x.id === game.turn.active);
  for (let k = 1; k <= n; k++) {
    const next = game.players[(at + k) % n];
    if (!next.lost) return beginTurn(game, next.id);
  }
}

// A player is out (conceded, or the table says so). In a game that goes on, everything they own
// leaves with them and control of their things returns (rule 800.4a). The last one standing wins.
export function playerLeaves(game, p, reason) {
  p.lost = true;
  p.lossReason ||= reason;
  p.peek = null;
  for (const x of game.players) if (x.peek?.of === p.id) x.peek = null; // nothing left to look at (their hand or library)
  const left = living(game);
  if (left.length <= 1 || game.phase === 'lobby') return gameOver(game, left[0]?.id || null, reason);
  for (const o of [...game.objects.values()]) {
    if (o.owner === p.id && !['library', 'hand', 'graveyard', 'command'].includes(o.zone)) removeObject(game, o);
    else if (o.controller === p.id && o.owner !== p.id) o.controller = o.owner;
    if (o.attacking === p.id) { o.attacking = null; o.blocked = false; }
  }
  if (game.phase === 'playing' && game.turn.active === p.id) { clearEndOfTurn(game); passTurn(game); }
}

export function gameOver(game, winner, reason) {
  game.phase = 'ended';
  game.winner = winner;
  game.results = {
    winner, reason, turns: game.turn?.number || 0, endedAt: new Date().toISOString(),
    players: game.players.map((p) => ({ id: p.id, name: p.name, deckName: p.deckName, life: p.life, poison: p.poison, lost: !!p.lost, conceded: !!p.conceded, lossReason: p.lossReason || null })),
  };
  game.emit('gameOver', { winner, text: winner ? `${game.playerName(winner)} wins the game.` : 'The game is over.' });
}
