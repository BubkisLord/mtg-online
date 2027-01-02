// Turns and steps: whose turn it is, what each step does by itself (untap, draw, end-of-turn
// cleanup), auto-pass through steps where nobody stops (DESIGN.md "Auto-pass rules"), and players
// leaving the game.
import { newTurn } from './loaded-kit.js';
import { playerCountersAfter } from './counters.js';
import { bestCards, totals } from './tally.js';
import { noteOut, noteBoard, finishFeats } from './feats.js';
import { recordMatchGame } from './match.js';
import { untapOthersSteps } from './abilities.js';
import { GameError } from './errors.js';
import { STEPS, drawCards, clearEndOfTurn, removeObject, moveObject, zoneList } from './zones.js';
import { beginCombat, leaveDamageStep, endCombat, combatNextStep, cantAttack, isCreature, legalBlocks, combatWaitingOn, noBlockers } from './combat.js';
import { castableFor, reboundNow, landsElsewhereFor } from './mana.js';
import { hasTargetsFor } from './effects.js';
import { settle, record, abilitiesFor } from './triggers.js';
import { phaseIn } from './phasing.js';
import { scriptByName } from '../cards/registry.js';
import { scriptStatus } from '../cards/status.js';
import { KEYWORD_LINE, MANA_LINE } from '../cards/drafter.js';
import { allStatics, hasKeyword, readOnce, scriptOf } from './layers.js';
import { ventureNow, takeInitiativeNow } from './dungeons.js';
import { untapAttackers } from './effects-precon.js';
import { askCaverns } from './effects-widen4.js';
import { startDriven } from './effects-widen10.js';

const STEP_NAMES = { untap: 'untap', upkeep: 'upkeep', draw: 'draw step', main1: 'first main phase', beginCombat: 'beginning of combat', attackers: 'declare attackers', blockers: 'declare blockers', damage: 'combat damage', endCombat: 'end of combat', main2: 'second main phase', end: 'end step', cleanup: 'cleanup' };
export const stepName = (s) => STEP_NAMES[s] || s;

export const living = (game) => game.players.filter((p) => !p.lost);
// A player whose connection has been gone this long may be removed by the others (`eliminate`), and
// the others may move their turn along. The server keeps `connected` / `disconnectedAt` up to date.
export const AWAY_MS = 60000;
export const isAway = (p, now = Date.now()) => !p.bot && !p.connected && now - (p.disconnectedAt || 0) >= AWAY_MS;
// Mana empties between steps; firebending's mana (p.combatMana) lasts until end of combat.
const emptyPools = (game, next = null) => {
  const keep = next && COMBAT_STEPS.includes(next);
  const statics = allStatics(game);
  for (const p of game.players) {
    // "You don't lose unspent red mana as steps and phases end" (Leyline Tyrant): { keepMana: 'R' }
    const kept = new Set(statics.filter((s) => s.keepMana && s.controller === p.id).map((s) => s.keepMana));
    // "Until end of turn, you don't lose this mana as steps and phases end" (Savage Ventmaw): p.turnMana for this turn
    const held = p.turnMana?.turn === game.turn?.number ? p.turnMana.mana : null;
    const had = Object.values(p.manaPool).reduce((a, b) => a + b, 0);
    for (const k of Object.keys(p.manaPool)) if (!kept.has(k)) p.manaPool[k] = Math.max(keep ? Math.min(p.manaPool[k], p.combatMana?.[k] || 0) : 0, Math.min(p.manaPool[k], held?.[k] || 0));
    // "If you would lose unspent mana, that mana becomes red instead." (Ozai, the Phoenix King)
    if (statics.some((s) => s.manaTurnsRed && s.controller === p.id)) p.manaPool.R = (p.manaPool.R || 0) + had - Object.values(p.manaPool).reduce((a, b) => a + b, 0);
    if (statics.some((s) => s.manaTurnsColorless && s.controller === p.id)) p.manaPool.C = (p.manaPool.C || 0) + had - Object.values(p.manaPool).reduce((a, b) => a + b, 0); // Omnath, Locus of the Void
    if (held) for (const k of Object.keys(held)) held[k] = Math.min(held[k], p.manaPool[k] || 0);
    if (keep && p.combatMana) for (const k of Object.keys(p.combatMana)) p.combatMana[k] = Math.min(p.combatMana[k], p.manaPool[k] || 0);
    else p.combatMana = {};
    p.manaOnly = held ? (p.manaOnly || []).filter((r) => (p.manaPool[r.c] || 0) > 0).map((r) => ({ ...r, n: Math.min(r.n, p.manaPool[r.c]) })) : []; // kept mana keeps its rider (Klauth: only for spells)
    p.manaRiot = [];
  }
};

// Untap a player's permanents, as their untap step (or the Untap all button) does. A tapped
// permanent with a stun counter stays tapped and loses one stun counter instead (rule 122.1d);
// an untapped one keeps its stun counters. Returns how many permanents untapped.
export function untapPermanents(game, pid, { untapStep = false } = {}) {
  let n = 0;
  const stunned = [];
  // Dovin Baan's emblem: "Your opponents can't untap more than two permanents during their untap steps."
  // Nothing untaps here; the emblem's upkeep trigger has them choose which (effects-pw-duet.js untapOwed).
  const cap = untapStep ? Math.min(Infinity, ...(game.players || []).filter((x) => x.id !== pid && !x.lost).flatMap((x) => (x.emblems || []).flatMap((e) => e.static || [])).map((s) => s.opponentsUntapMax).filter((v) => v != null)) : Infinity;
  // "That player skips their next untap step" (Dovin, Architect of Law −9): nothing untaps this time
  const skipper = untapStep ? game.playerById(pid) : null;
  if (skipper?.skipUntapSteps > 0) {
    skipper.skipUntapSteps -= 1;
    if (!skipper.skipUntapSteps) delete skipper.skipUntapSteps;
    for (const uid of game.zones.battlefield) { const o = game.objects.get(uid); if (o.controller === pid) o.summoningSick = false; }
    game.emit('untapSkipped', { pid, text: `${game.playerName(pid)} skipped their untap step.` }, { by: null, manual: false });
    return 0;
  }
  if (cap !== Infinity) {
    for (const uid of game.zones.battlefield) { const o = game.objects.get(uid); if (o.controller === pid) o.summoningSick = false; }
    const p = game.playerById(pid);
    if (p) p.untapOwed = cap;
    game.emit('untapCapped', { pid, text: `${game.playerName(pid)} can untap only ${cap} permanents this turn (an emblem).` }, { by: null, manual: false });
    return 0;
  }
  for (const uid of game.zones.battlefield) {
    const o = game.objects.get(uid);
    if (o.controller !== pid) continue;
    if (untapStep) o.summoningSick = false; // continuously controlled since the start of this turn
    if (!o.tapped) continue;
    if (untapStep && o.skipNextUntap) { delete o.skipNextUntap; continue; } // "It doesn't untap during its controller's next untap step"
    // Ty Lee: "for as long as you control ~"
    if (o.tapLock) { const by = game.objects.get(o.tapLock.by); if (by?.zone !== 'battlefield' || by.controller !== o.tapLock.pid) delete o.tapLock; else if (untapStep) continue; }
    if (untapStep && hasKeyword(game, o, 'doesntUntap')) continue;
    // "You may choose not to untap this artifact during your untap step." (Immovable Rod): it stays tapped while its lock holds
    if (untapStep && scriptOf(game, o)?.mayStayTapped && game.zones.battlefield.some((u) => { const x = game.objects.get(u); return x.lockTapped && x.lockedBy === o.uid; })) continue;
    if (untapStep && hasKeyword(game, o, 'doesntUntapUnlessMonarch') && game.monarch !== o.controller) continue; // Fall from Favor // "doesn't untap during its controller's untap step"
    if (o.counters.stun > 0) {
      o.counters.stun -= 1;
      if (!o.counters.stun) delete o.counters.stun;
      stunned.push(o);
      continue;
    }
    o.tapped = false;
    record(game, { type: 'untapped', uid: o.uid, controller: o.controller }); // "Whenever this artifact becomes untapped" (Key to the City)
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
  // whoever was to go first left before it began: the next player still here does
  const at = game.players.findIndex((p) => p.id === game.firstPlayer);
  if (game.players[at]?.lost) game.firstPlayer = game.players.map((_, k) => game.players[(at + k) % game.players.length]).find((p) => !p.lost)?.id ?? game.firstPlayer;
  game.phase = 'playing';
  game.turn = { number: 1, active: game.firstPlayer, step: 'main1' };
  { const p = game.playerById(game.firstPlayer); if (p) p.turnsTaken = 1; }
  for (const p of game.players) { p.landsPlayed = 0; p.lastLife = p.life; p.lostLifeThisTurn = false; p.lifeLostThisTurn = 0; }
  noteLife(game);
  game.emit('turn', { number: 1, active: game.firstPlayer, text: `Turn 1: ${game.playerName(game.firstPlayer)}.` });
  // Leylines: "If this card is in your opening hand, you may begin the game with it on the battlefield." (always taken)
  for (const p of game.players) for (const u of [...(game.zones.byPlayer[p.id]?.hand || [])]) {
    const o = game.objects.get(u);
    if (!/^If this card is in your opening hand, you may begin the game with it on the battlefield\.$/m.test(game.card(o?.card)?.text || '')) continue;
    moveObject(game, o, 'battlefield', { by: p.id, quiet: true });
    game.emit('note', { text: `${p.name} begins the game with ${game.card(o.card).name} on the battlefield.` }, { by: null, manual: false });
  }
  // Gemstone Caverns: "If this card is in your opening hand and you're not the starting player, …"
  for (const p of game.players) if (!p.lost && p.id !== game.firstPlayer) { const o = zoneList(game, 'hand', p.id).map((u) => game.objects.get(u)).find((x) => game.card(x?.card)?.name === 'Gemstone Caverns'); if (o) askCaverns(game, p, o); }
  if (game.mode.firstPlayerDraws) drawCards(game, game.firstPlayer, 1, { by: game.firstPlayer });
  // a restarted game (Karn Liberated, restart.js): the cards left in exile enter under Karn's controller's control
  if (game.restartKeep) { const { pid, uids } = game.restartKeep; delete game.restartKeep; for (const u of uids) { const o = game.objects.get(u); if (o?.zone === 'exile') moveObject(game, o, 'battlefield', { by: null, quiet: true, controller: pid }); } }
  game.emit('step', { step: 'main1', active: game.firstPlayer, text: `${game.playerName(game.firstPlayer)}: ${stepName('main1')}.` });
}

function enterStep(game, step) {
  const { turn } = game;
  if (turn.step === 'damage') leaveDamageStep(game);
  emptyPools(game, step);
  turn.step = step;
  if (step === 'end') turn.endSteps = (turn.endSteps || 0) + 1;
  if (step === 'upkeep') turn.upkeeps = (turn.upkeeps || 0) + 1;
  const who = game.playerName(turn.active);
  game.emit('step', { step, active: turn.active, text: `${who}: ${stepName(step)}.` }, { by: turn.active });
  record(game, { type: 'step', step, active: turn.active });
  // As the precombat main phase begins, the active player adds a lore counter to each Saga (714.3b)
  if (step === 'main1') {
    for (const uid of game.zones.battlefield) {
      const o = game.objects.get(uid);
      if (o.controller !== turn.active || !scriptOf(game, o)?.saga) continue;
      const from = o.counters.lore || 0;
      const to = from + playerCountersAfter(game, o.controller, 1);
      o.counters.lore = to;
      game.emit('counters', { uid, text: `${game.cardName(o)} gets ${to - from === 1 ? 'a lore counter' : `${to - from} lore counters`} (${to}).` }, { by: null, manual: false });
      record(game, { type: 'lore', uid, from, to });
    }
  }
  // Suspend: at the beginning of its owner's upkeep, a time counter comes off each suspended card; with the
  // last gone it's cast free this upkeep (mana.js reboundNow), a creature with haste (zones.js)
  if (step === 'upkeep') for (const u of [...(game.zones.exile || [])]) {
    const o = game.objects.get(u);
    if (!o?.suspended || o.owner !== turn.active || !(o.counters?.time > 0)) continue;
    o.counters.time -= 1;
    if (o.counters.time > 0) { game.emit('counter', { uid: o.uid, text: `${game.cardName(o)}: a time counter comes off (${o.counters.time} left).` }, { by: null, manual: false }); continue; }
    delete o.counters.time;
    o.reboundBy = { pid: o.owner, after: turn.number - 1 };
    o.suspendCast = true;
    game.emit('counter', { uid: o.uid, text: `${game.cardName(o)}: the last time counter comes off; ${game.playerName(o.owner)} casts it without paying its mana cost.` }, { by: null, manual: false });
  }
  // The player who has the initiative ventures into Undercity as their upkeep begins.
  if (step === 'upkeep' && game.initiative === turn.active) ventureNow(game, turn.active, 'The initiative', { undercity: true });
  if (step === 'draw') {
    const skip = turn.number === 1 && turn.active === game.firstPlayer && !game.mode.firstPlayerDraws;
    // "Skip your draw step." (Necropotence, Damia): a static's skipDraw
    if (allStatics(game).some((s) => s.skipDraw && s.controller === turn.active)) game.log(`${who} skips their draw step.`);
    else if (!skip) drawCards(game, turn.active, 1, { by: turn.active });
    // Teferi, Who Slows the Sunset's emblem: "You draw a card during each opponent's draw step."
    for (const q of game.players || []) if (q.id !== turn.active && !q.lost && (q.emblems || []).some((e) => (e.static || []).some((s) => s.drawOnOpponentsDraw))) drawCards(game, q.id, 1, { by: q.id });
  }
  if (step === 'beginCombat') beginCombat(game);
  // The monarch draws a card at the beginning of their end step.
  if (step === 'end' && game.monarch === turn.active) {
    game.emit('monarchDraw', { pid: turn.active, text: `${who} draws a card (the monarch).` }, { by: null, manual: false });
    drawCards(game, turn.active, 1, { by: turn.active });
  }
  if (step === 'endCombat') endCombat(game);
  if (step === 'cleanup') {
    clearEndOfTurn(game);
    for (const o of game.zones.battlefield.map((u) => game.objects.get(u)).filter((x) => x.sacAtCleanup)) { // Necromancy cast when a sorcery couldn't be
      moveObject(game, o, 'graveyard', { by: o.controller, quiet: true, sacrifice: true });
      game.emit('sacrifice', { uid: o.uid, text: `${game.playerName(o.controller)} sacrificed ${game.cardName(o)}.` }, { by: null, manual: false });
    }
  }
}

// Werewolves. Day and night (rule 726): it becomes day when a daybound permanent appears; as a turn begins,
// day becomes night if last turn's active player cast no spells, and night becomes day if they cast two or more.
// Daybound permanents show their front at day and their back at night. The older werewolves ("At the
// beginning of each upkeep, if no spells were cast last turn, transform ~" / "if a player cast two or more
// spells last turn, transform ~") are done here too, as the turn begins.
const OLD_WOLF_FRONT = /At the beginning of each upkeep, if no spells were cast last turn, transform/i;
const OLD_WOLF_BACK = /At the beginning of each upkeep, if a player cast two or more spells last turn, transform/i;
const faceText = (game, o, i) => game.card(o.card)?.faces?.[i]?.text || '';
export const isDaybound = (game, o) => !o.token && !!o.card && /\b(Daybound|Nightbound)\b/.test(faceText(game, o, 0) + faceText(game, o, 1));
export function dayNight(game, lastActive, cast) {
  const field = game.zones.battlefield.map((u) => game.objects.get(u)).filter((o) => o && !o.faceDown);
  const total = Object.values(cast).reduce((n, k) => n + k, 0);
  if (game.turn?.number > 1) {
    const flip = (o, to) => { if ((o.face || 0) === to) return; o.face = to; game.emit('transform', { uid: o.uid, face: to, text: `${game.cardName(o)} transformed.` }, { by: null, manual: false }); };
    for (const o of field) {
      if (!o.face && OLD_WOLF_FRONT.test(faceText(game, o, 0)) && total === 0) flip(o, 1);
      else if (o.face === 1 && OLD_WOLF_BACK.test(faceText(game, o, 1)) && Object.values(cast).some((k) => k >= 2)) flip(o, 0);
    }
    if (game.day && lastActive) {
      const n = cast[lastActive] || 0;
      const next = game.day === 'day' && n === 0 ? 'night' : game.day === 'night' && n >= 2 ? 'day' : game.day;
      if (next !== game.day) { game.day = next; game.emit('dayNight', { text: `It became ${next}.` }, { by: null, manual: false }); }
    }
  }
  if (!game.day && field.some((o) => isDaybound(game, o))) { game.day = 'day'; game.emit('dayNight', { text: 'It became day.' }, { by: null, manual: false }); }
  syncDayNight(game);
}
// Daybound permanents match the time of day (also as one enters: zones.js)
export function syncDayNight(game) {
  if (!game.day) return;
  for (const u of game.zones.battlefield) {
    const o = game.objects.get(u);
    if (!o || o.faceDown || !isDaybound(game, o)) continue;
    const want = game.day === 'night' ? 1 : 0;
    if ((o.face || 0) !== want) { o.face = want; game.emit('transform', { uid: o.uid, face: want, text: `${game.cardName(o)} transformed (it's ${game.day}).` }, { by: null, manual: false }); }
  }
}
function beginTurn(game, pid) {
  const { turn } = game;
  turn.number += 1;
  const lastActive = turn.active; // whose turn just ended (day/night)
  if (lastActive) (turn.attackedLast ||= {})[lastActive] = turn.attackedPlayers?.[lastActive] || []; // "if that player attacked you during their last turn" (O-Kagachi)
  turn.active = pid;
  turn.ending = false; turn.byHand = null;
  game.combat = null;
  const me = game.playerById(pid);
  if (me) delete me.timeOut; // Teferi's Protection
  startDriven(game, pid); // Emrakul, the Promised End
  if (me) me.turnsTaken = (me.turnsTaken || 0) + 1; // Starting Town
  if (me) delete me.noCastYet; // Innocuous Researcher: "you can't cast spells until your next turn"
  if (me) me.passUntil = null; // "Pass until…" ends when your turn comes round
  // "Until your next turn, …" kept on the player as a lasting effect (Jace, Architect of Thought's +1)
  // (untilPid: whose next turn ends it, when it sits on another player: Will Kenrith's −2)
  const ends = (q, e) => e.untilYourTurn && (e.untilPid ?? q.id) === pid;
  for (const q of game.players || []) if (q.emblems?.some((e) => ends(q, e))) q.emblems = q.emblems.filter((e) => !ends(q, e));
  // "they can't phase in until the end of your next turn" (Teferi, Timeless Voyager): the hold starts counting now
  for (const u of game.zones.phased || []) { const o = game.objects.get(u); if (o?.phaseHold?.pid === pid && !o.phaseHold.seen) o.phaseHold.seen = turn.number; }
  for (const u of game.zones.battlefield) { const o = game.objects.get(u); if (o.cantBlockUntil?.pid === pid) delete o.cantBlockUntil; if (o.untilTurn?.some((e) => e.pid === pid)) { o.untilTurn = o.untilTurn.filter((e) => e.pid !== pid); if (!o.untilTurn.length) delete o.untilTurn; } } // "until your next turn" (Taunt from the Rampart)
  for (const p of game.players) { p.landsPlayed = 0; p.extraLandsThisTurn = 0; p.drewFromEmpty = false; p.lostLifeThisTurn = false; p.lifeLostThisTurn = 0; p.lifeGainedThisTurn = 0; p.damageThisTurn = 0; p.lastLife = p.life; }
  turn.creatureDied = false; turn.exiled = false; turn.crimes = {}; turn.bends = {}; turn.discarded = {}; turn.landEntered = {}; turn.sacrificed = {}; turn.resolves = {}; turn.creaturesDied = 0; turn.nontokenDied = 0; turn.modesUsed = {}; turn.tokensMade = {}; turn.commanderAttacked = {};
  turn.humanEntered = {}; turn.typesEntered = {}; turn.elfEntered = {}; turn.drawn = {}; turn.blockedWithLegend = {}; turn.tokenMade = {}; turn.playerShield = {}; turn.foodEntered = {}; // "this turn" trackers
  turn.assassinHit = {}; turn.assassinAt = {}; // freerunning: only the turn it hit; Ramses
  turn.permanentsDied = 0; turn.exileCast = {}; turn.investigated = {};
  turn.grantedStatics = []; turn.redirect = {}; turn.elsewhere = {}; turn.castLog = {}; turn.castOnlyOne = {}; // effects-played.js
  turn.preventCombat = false; turn.preventCombatExcept = null; turn.attackedPlayers = {}; turn.nonlandDiscarded = {}; turn.stripHexShroud = [];
  dayNight(game, lastActive, turn.spellsCast || {});
  turn.extraPhases = []; turn.extraEnds = 0; turn.endSteps = 0; turn.extraUpkeeps = 0; turn.upkeeps = 0; turn.comeuppance = []; turn.toYard = {}; turn.inBeginning = false; turn.veils = []; turn.inkshield = {}; turn.safeSpells = []; turn.colorsCast = {}; turn.highTide = 0; turn.muck = 0; turn.noLifeLoss = false; turn.queue = []; turn.resumeTo = null; turn.combats = 0; turn.spellsCast = {}; turn.instSorcCast = {}; turn.damagedBy = {}; turn.attackedWith = 0; turn.dmgBy = {}; turn.combatDmgBy = []; turn.tokenDouble = {}; turn.creaturesUncounterable = {}; turn.noncreatureCast = {}; newTurn(turn); turn.creatureCast = {}; turn.stripHexInd = [];
  emptyPools(game);
  // goad lasts until the goading player's next turn: this is it
  for (const u of game.zones.battlefield) { const o = game.objects.get(u); if (o?.goadedBy?.includes(pid)) { o.goadedBy = o.goadedBy.filter((x) => x !== pid); if (!o.goadedBy.length) delete o.goadedBy; } }
  // "until the end of your next turn": this is that next turn, the last one it may be played in
  for (const u of [...(game.zones.exile || []), ...game.players.flatMap((q) => game.zones.byPlayer[q.id]?.graveyard || [])]) { const pb = game.objects.get(u)?.playableBy; if (pb?.untilNext && pb.pid === pid && pb.last == null && turn.number > pb.turn) pb.last = turn.number; }
  noteLife(game);
  noteBoard(game);
  game.emit('turn', { number: turn.number, active: pid, text: `Turn ${turn.number}: ${game.playerName(pid)}.` }, { by: pid });
  // The untap step has no priority, so it happens and play moves straight on to upkeep.
  untapStep(game, pid);
  enterStep(game, 'upkeep');
}
// The untap step, also that of an additional beginning phase (Sphinx of the Second Sun)
function untapStep(game, pid) {
  game.turn.step = 'untap';
  phaseIn(game, pid); // phasing (phasing.js): before anything untaps
  untapPermanents(game, pid, { untapStep: true });
  // Teferi, Who Slows the Sunset's emblem: "Untap all permanents you control during each opponent's untap step."
  for (const q of game.players || []) if (q.id !== pid && !q.lost && (q.emblems || []).some((e) => (e.static || []).some((s) => s.untapOnOpponentsTurns))) untapPermanents(game, q.id);
  untapOthersSteps(game, pid); // Seedborn Muse, Drumbellower, Endbringer (abilities.js)
}

// Only the active player moves their turn along, unless they have been away a while.
const requireActive = (game, p, what) => {
  if (game.turn.active === p.id) return;
  const active = game.playerById(game.turn.active);
  if (active && isAway(active)) return;
  throw new GameError(`Only the active player can ${what}`);
};

// ---------- phase stops and auto-pass ----------
// Each player's stops: steps of their own turn where the game waits for them (both main phases always
// do), steps of other players' turns where they want a window to respond, and full control (stop
// everywhere). Kept on the player, so they last for the game and its rematches.
export const STOP_STEPS = STEPS.filter((s) => s !== 'untap');
export const ALWAYS_STOP = ['main1', 'main2'];
// skip: step through what has no choice in it for this player (a main phase with nothing to play,
// blocks with nothing that can block, the deal-damage prompt): on by default, off in the phase ladder.
export const defaultStops = () => ({ mine: [], theirs: ['end'], full: false, skip: true });
export const stopsOf = (p) => ({ ...defaultStops(), ...(p.stops || {}) });
const skips = (p) => { const st = stopsOf(p); return st.skip && !st.full; };
// The Tutorial and the lessons walk a learner through a turn, so its main phases wait there even with nothing to do.
const guided = (game) => !!(game.tutorial || game.lesson);
const passing = (p) => !!p.passUntil;
export function setStops(game, p, a) {
  const list = (v, what) => {
    if (v == null) return null;
    if (!Array.isArray(v) || v.length > STOP_STEPS.length || v.some((s) => !STOP_STEPS.includes(s))) throw new GameError(`Bad list of ${what} stops`);
    return [...new Set(v)];
  };
  // "Pass until…" (Space held): no windows for this player until their next turn begins or something
  // goes on the stack (stack.js); a prompt that needs them, such as blocks, still waits for them.
  if (a.passing != null) p.passUntil = a.passing ? { since: game?.turn?.number ?? 0 } : null;
  if (a.may != null) p.askMay = !!a.may; // Settings › Ask about every "you may" (effects.js resolveScripted)
  if (a.order != null) p.askOrder = !!a.order; // Settings › Auto-order triggers, off: ask me (triggers.js)
  const cur = stopsOf(p);
  p.stops = { mine: list(a.mine, 'your-turn') ?? cur.mine, theirs: list(a.theirs, 'their-turn') ?? cur.theirs, full: a.full == null ? cur.full : !!a.full, skip: a.skip == null ? cur.skip : !!a.skip };
}

// Anything to do at instant speed right now (a castable instant or flash card): who an opponent's stop
// opens a window for. No play, no window (DESIGN.md: a player with no legal action passes at once).
const canActNow = (game, pid) => Object.entries(castableFor(game, pid))
  .some(([uid, faces]) => faces.some((f) => f.ok && f.now && !f.land && hasTargetsFor(game, game.objects.get(uid), f.face)));

// Anything at all to do at instant speed: a spell as above, or an activated ability (not a mana one)
// that can be activated now.
const canAct = (game, pid) => canActNow(game, pid)
  || Object.values(abilitiesFor(game, pid)).some((list) => list.some((ab) => ab.ok));

// A permanent the table runs by hand (part or all of it unscripted) with a line that may want its
// controller's main phase: an activated ability, or an "at the beginning of …" trigger.
const HANDS_LINE = /^[^"]*\}?:\s|^At the beginning of\b/i;
function byHandPermanent(game, pid) {
  return game.zones.battlefield.some((uid) => {
    const o = game.objects.get(uid);
    if (o.controller !== pid || o.token || o.faceDown) return false;
    const card = game.card(o.card);
    if (!card || scriptStatus(card) === 'full') return false; // a basic land has no script and needs none
    const s = scriptByName(card.name, card);
    if (s && s.status !== 'partial') return false;
    const lines = s?.manual?.length ? s.manual : String(card.faces?.[o.face || 0]?.text ?? card.text ?? '').split('\n');
    return lines.some((raw) => { const l = String(raw).replace(/^\d+\+ \| /, '').trim(); return l && !KEYWORD_LINE(l) && !MANA_LINE(l) && HANDS_LINE.test(l); });
  });
}

// Anything for the active player to do in their main phase: a land to play, a card to cast (from any
// zone it may be cast from, with something to target if it needs a target), an ability to activate, or a permanent of theirs the table runs by hand.
// With nothing, the main phase goes by (DESIGN.md "Auto-pass rules").
export const mainPhasePlay = (game, pid) => readOnce(game, () => hasMainPhasePlay(game, pid)); // it only reads: the board is worked out once
function hasMainPhasePlay(game, pid) {
  if (Object.entries(castableFor(game, pid)).some(([uid, faces]) => faces.some((f) => f.ok && f.now && (f.land || hasTargetsFor(game, game.objects.get(uid), f.face))))) return true;
  if (Object.values(landsElsewhereFor(game, pid)).some((x) => x.now)) return true;
  if (Object.values(abilitiesFor(game, pid)).some((list) => list.some((ab) => ab.ok))) return true;
  return byHandPermanent(game, pid);
}

// Could the active player attack with anything? If not, combat goes by with no stop.
const anyAttacker = (game, pid) => readOnce(game, () => game.zones.battlefield.some((uid) => {
  const o = game.objects.get(uid);
  return o.controller === pid && isCreature(game, o) && !cantAttack(game, o);
}));

// Cleanup: the active player discards down to their maximum hand size (rule 514.1).
export const MAX_HAND = 7;
// Seven, or no limit with a "You have no maximum hand size" permanent (Reliquary Tower).
// "Your maximum hand size is eight" (Doctor Octopus): { maxHandSize: 8 }, the largest
export const handLimit = (game, pid) => {
  const mine = allStatics(game).filter((st) => st.controller === pid);
  const less = allStatics(game).reduce((n, st) => n + (st.foesHandLess && st.controller !== pid ? st.foesHandLess : 0), 0); // "Each opponent's maximum hand size is reduced by seven." (Jin-Gitaxias, Core Augur)
  return mine.some((st) => st.noMaxHandSize) ? Infinity : Math.max(0, Math.max(MAX_HAND, ...mine.map((st) => st.maxHandSize || 0)) - less);
};
export const toDiscard = (game) => (game.turn?.step === 'cleanup' ? Math.max(0, zoneList(game, 'hand', game.turn.active).length - handLimit(game, game.turn.active)) : 0);

// Why play waits at the current step: 'active' (the active player acts, or has a stop here),
// { window: [pids] } (other players' stops), or null (move on by itself).
function pauseAt(game, { skipOwnStops: past = false } = {}) {
  const { turn } = game;
  const skipOwnStops = past || !!turn.ending; // End turn goes past your own stops
  const step = turn.step;
  settle(game); // triggers from this step (upkeep, attacks) go on the stack first
  if (game.phase !== 'playing') return 'active';
  if (game.choices?.length) return 'active';
  if (game.zones.stack.length) return 'active';
  if (toDiscard(game)) return 'active'; // even past a target: nobody skips the discard
  const active = game.playerById(turn.active);
  // Rebound: the upkeep waits while a card of theirs may be cast from exile
  if (step === 'upkeep' && !skipOwnStops && (game.zones.exile || []).some((u) => reboundNow(game, game.objects.get(u), active.id))) return 'active';
  const c = game.combat;
  const own = stopsOf(active);
  const now = Date.now();
  if (step === 'attackers' && c && !c.declared) return anyAttacker(game, active.id) ? 'active' : 'noAttackers';
  if (step === 'blockers' && c?.declared) {
    // A defender with nothing that can block and nothing to cast doesn't block, without a prompt.
    for (const pid of combatWaitingOn(game)) {
      const d = game.playerById(pid);
      if (skips(d) && !Object.keys(legalBlocks(game, pid) || {}).length && !canAct(game, pid)) noBlockers(game, d);
    }
    if (combatWaitingOn(game).length) return 'active';
    // Blocks are in: damage is dealt at once unless the attacker could still do something first.
    if (skips(active) && !own.mine.includes('blockers') && !canAct(game, active.id)) return 'dealDamage';
    return 'active';
  }
  if (step === 'damage' && c?.declared) {
    // Damage is dealt: a short window for everyone (Adjust damage stays open in it), then on.
    const d = c.damage;
    if (turn.ending) return null;
    if (!d || !skips(active) || own.mine.includes('damage')) return 'active';
    if (d.final || c.damageWindow) return null; // nothing left to adjust, or everyone has had their look
    const dealt = [...Object.values(d.players), ...Object.values(d.creatures)].some((n) => n > 0);
    if (!dealt) return null;
    c.damageWindow = true;
    const all = game.players.filter((x) => !x.lost && !isAway(x, now) && !passing(x)).map((x) => x.id);
    return all.length ? { window: all } : null;
  }
  if (!skipOwnStops && (own.full || own.mine.includes(step))) return 'active';
  if (!skipOwnStops && ALWAYS_STOP.includes(step) && !(skips(active) && !guided(game) && !mainPhasePlay(game, active.id))) return 'active';
  const others = game.players.filter((x) => !x.lost && x.id !== active.id && !isAway(x, now) && !passing(x)).filter((x) => {
    const st = stopsOf(x);
    return st.full || (st.theirs.includes(step) && canAct(game, x.id));
  }).map((x) => x.id);
  return others.length ? { window: others } : null;
}

// Additional phases ("After this phase, there is an additional combat phase", "… followed by an
// additional main phase"): the extraCombat effect queues them on the turn as { after: 'combat' |
// 'main', main } (after the phase it resolved in). Leaving the end of a combat or a main phase, the
// due ones are played first (a combat runs beginCombat..endCombat; an additional main phase shows as
// main2), then the turn goes on where it would have. Returns the step to enter, or null.
const COMBAT_STEPS = ['beginCombat', 'attackers', 'blockers', 'damage', 'endCombat'];
export const phaseKind = (step) => (COMBAT_STEPS.includes(step) ? 'combat' : step === 'main1' || step === 'main2' ? 'main' : 'other');
function extraPhaseNext(game) {
  const t = game.turn;
  const step = t.step;
  if (step === 'endCombat') t.attackOnly = null;
  // "there is an additional end step after this step" (Y'shtola Rhul)
  if (step === 'end' && t.extraEnds > 0) {
    t.extraEnds--; t.freshCombat = true;
    game.emit('extraPhase', { phase: 'end', text: `${game.playerName(t.active)}: an additional end step.` }, { by: null, manual: false });
    return 'end';
  }
  // "that player gets an additional upkeep step after this step" (Paradox Haze)
  if (step === 'upkeep' && t.extraUpkeeps > 0) {
    t.extraUpkeeps--; t.freshCombat = true;
    game.emit('extraPhase', { phase: 'upkeep', text: `${game.playerName(t.active)}: an additional upkeep step.` }, { by: null, manual: false });
    return 'upkeep';
  }
  const beginningOver = step === 'draw' && t.inBeginning;
  if (beginningOver) t.inBeginning = false;
  const kind = step === 'endCombat' ? 'combat' : step === 'main1' || step === 'main2' ? 'main' : null;
  if (!kind && !beginningOver) return null;
  t.queue ||= [];
  const now = (e) => e.after === kind || (e.after === 'main2' && step === 'main2'); // main2: World at War
  const due = (t.extraPhases || []).filter(now);
  if (due.length) {
    t.extraPhases = t.extraPhases.filter((e) => !now(e));
    if (t.resumeTo == null) t.resumeTo = STEPS[STEPS.indexOf(step) + 1];
    t.queue.unshift(...due.flatMap((e) => (e.beginning ? ['beginning'] : e.main ? [e.untap ? 'combat::untap' : 'combat', 'main'] : [e.untapFor ? `combat:::${e.untapFor}` : e.only ? `combat:${e.only}` : 'combat'])));
  }
  if (t.queue.length) {
    const [ph, only = null, untap = null, untapFor = null] = t.queue.shift().split(':'); // 'combat:Land': "Only land creatures can attack during that combat phase"
    if (ph === 'combat') t.attackOnly = only || null;
    if (untap) untapAttackers(game);
    if (untapFor) for (const u of game.zones.battlefield) { const o = game.objects.get(u); if (o.controller === untapFor && isCreature(game, o)) o.tapped = false; } // Moraug
    game.emit('extraPhase', { phase: ph, text: `${game.playerName(t.active)}: an additional ${ph === 'combat' || ph === 'beginning' ? ph : 'main'} phase.` }, { by: null, manual: false });
    t.freshCombat = true; // a "go to main 2" on the way doesn't skip it
    if (ph === 'beginning') { t.inBeginning = true; untapStep(game, t.active); return 'upkeep'; } // Sphinx of the Second Sun: untap, upkeep and draw again
    return ph === 'combat' ? 'beginCombat' : 'main2';
  }
  if (t.resumeTo != null) { const r = t.resumeTo; t.resumeTo = null; return r; }
  return null;
}

// One step on: combat's own move (confirm attackers, deal damage), or the next step, or the next turn.
function stepOnce(game, p) {
  if (combatNextStep(game, p)) return;
  const i = STEPS.indexOf(game.turn.step);
  const extra = extraPhaseNext(game);
  if (extra) { enterStep(game, extra); return; }
  if (i >= STEPS.length - 1) passTurn(game);
  else {
    let to = i + 1;
    while (to < STEPS.length - 1 && SKIPPED[game.turn.skipPart]?.includes(STEPS[to])) to++; // Fatespinner
    enterStep(game, STEPS[to]);
  }
}
const SKIPPED = { draw: ['draw'], main: ['main1', 'main2'], combat: ['beginCombat', 'attackers', 'blockers', 'damage', 'endCombat'] };

// Keep moving through steps where nobody stops. `target`: a step of this turn to go to (passing the
// active player's own stops on the way). A step with other players' stops opens a response window
// (stack.js); when it closes, `resumeAdvance` carries on.
export function advance(game, { target = null, turnNo = game.turn?.number } = {}) {
  for (let guard = 0; guard < 8 * STEPS.length; guard++) {
    if (game.phase !== 'playing') return;
    // Sandbox off: a loss counts at the step it happens in (a draw from an empty library), before the turn passes by itself.
    if (game.options.sandbox === false) {
      const n = game.turn.number;
      if (game.announceLosses() && (game.phase !== 'playing' || game.turn.number !== n || game.priority)) return;
    }
    if (game.turn.freshCombat) { game.turn.freshCombat = false; target = null; }
    let t = target != null && game.turn.number === turnNo ? target : null;
    const noAttack = game.turn.step === 'attackers' && game.combat && !game.combat.declared && !anyAttacker(game, game.turn.active);
    if (t === game.turn.step && !noAttack) return;
    if (t != null && STEPS.indexOf(game.turn.step) > STEPS.indexOf(t)) t = target = null; // jumped past it (no attackers): the usual stops again
    const why = pauseAt(game, { skipOwnStops: t != null });
    if (why === 'active') return;
    if (why?.window) { openStepWindow(game, why.window, { target: t, turnNo }); return; }
    const active = game.playerById(game.turn.active);
    if (why === 'noAttackers' || why === 'dealDamage') { // nothing could attack (combat goes by, said in the log), or damage is dealt
      const prev = game.actor;
      game.actor = active.id;
      try { combatNextStep(game, active); } finally { game.actor = prev; }
      continue;
    }
    stepOnce(game, active);
  }
}

function openStepWindow(game, players, resume) {
  const endsAt = Date.now() + (game.options.responseWindow || 4) * 1000;
  game.priority = { uid: null, step: game.turn.step, players, passed: [], holding: [], endsAt, baseEndsAt: endsAt, resume };
}

// A step window closed with nothing cast: on to the next step, and onwards.
export function resumeAdvance(game, pr) {
  game.priority = null;
  if (game.phase !== 'playing' || game.turn.step !== pr.step) return;
  stepOnce(game, game.playerById(game.turn.active));
  advance(game, pr.resume || {});
}

// The active player moves on: one step (confirming attackers, dealing damage…), then on by itself
// through steps where nobody stops. `to`: a later step of this turn (main 1 straight to declare
// attackers, say), passing your own stops on the way.
export function nextStep(game, p, to = null) {
  requireActive(game, p, 'move to the next step');
  const n = toDiscard(game);
  if (n) throw new GameError(`Discard ${n === 1 ? 'a card' : `${n} cards`} first (down to ${MAX_HAND})`);
  // in an additional phase the steps don't run in their usual order: just move on
  if (to != null && (game.turn.queue?.length || game.turn.resumeTo != null)) to = null;
  if (to != null && !(STEPS.indexOf(to) > STEPS.indexOf(game.turn.step))) throw new GameError('That step is not later in this turn');
  const turnNo = game.turn.number;
  stepOnce(game, p);
  advance(game, { target: to, turnNo });
}

// The last defender has declared blockers: play moves on by itself when nobody else has a choice.
export function afterBlocks(game) {
  const c = game.combat;
  if (game.phase !== 'playing' || game.turn.step !== 'blockers' || !c?.declared || game.priority || game.zones.stack.length || game.choices?.length) return;
  if (combatWaitingOn(game).length) return;
  advance(game);
}

// Straight to a step, leaving out the ones between (no attackers: blockers and damage are skipped).
export function goToStep(game, step) { enterStep(game, step); }
// After Merciful Mandate has resolved: the rest of the stack is exiled and combat is over
export function finishCombatEnd(game) {
  if (game.endingTurn) { // "End the turn." (Time Stop): the stack is exiled, combat is over, and only the cleanup step is left
    delete game.endingTurn;
    for (const u of [...game.zones.stack]) moveObject(game, game.objects.get(u), 'exile', { by: null, quiet: true });
    for (const o of game.zones.battlefield.map((u) => game.objects.get(u))) { delete o.attacking; delete o.attackPerm; delete o.blocking; }
    game.combat = null; game.pendingTriggers = []; game.trig = []; delete game.endingCombat;
    Object.assign(game.turn, { ending: true, extraEnds: 0, extraUpkeeps: 0, inBeginning: false, extraPhases: [], queue: [], resumeTo: null });
    goToStep(game, 'cleanup');
    return true;
  }
  if (!game.endingCombat) return false;
  delete game.endingCombat;
  for (const u of [...game.zones.stack]) moveObject(game, game.objects.get(u), 'exile', { by: null, quiet: true });
  if (game.combat) endCombat(game);
  for (const o of game.zones.battlefield.map((u) => game.objects.get(u))) { delete o.attacking; delete o.attackPerm; delete o.blocking; }
  game.combat = null;
  goToStep(game, 'endCombat');
  return true;
}

export function endTurn(game, p) {
  requireActive(game, p, 'end the turn');
  if (toDiscard(game)) return; // the discard comes first (discard() then passes the turn)
  const { turn } = game;
  if (turn.step === 'damage') leaveDamageStep(game);
  // ending the turn from combat still ends the combat: what happens "at end of combat" does (Cockatrice, myriad's copies)
  if (game.combat && COMBAT_STEPS.includes(game.turn.step) && game.turn.step !== 'endCombat') endCombat(game);
  game.combat = null;
  // Straight to the end step, past everything between, but not past the end step itself: its triggers
  // ("at the beginning of your end step") happen, and an opponent's stop there still opens a window.
  // `turn.ending` carries play on once they are done (carryOn), past the player's own stops.
  turn.ending = true;
  // An additional beginning phase (its untap and its card) is never passed over: on through it, or through the main phase that gives it
  const again = (turn.extraPhases || []).filter((e) => e.beginning), ahead = STEPS.indexOf(turn.step) < STEPS.indexOf('main2') && !turn.inBeginning && turn.resumeTo == null
    && game.zones.battlefield.some((u) => { const o = game.objects.get(u); return o.controller === turn.active && (scriptOf(game, o)?.triggers || []).some((x) => x.on === 'yourPostcombatMain' && (x.do || []).some((d) => d.fx === 'beginAgain')); });
  turn.extraPhases = []; turn.queue = (turn.queue || []).filter((x) => x === 'beginning'); if (!turn.inBeginning) turn.resumeTo = null;
  if (ahead) enterStep(game, 'main2');
  else if (again.length && turn.step === 'main2') { turn.extraPhases = again; stepOnce(game, p); } else if (turn.inBeginning) stepOnce(game, p);
  else if (STEPS.indexOf(turn.step) < STEPS.indexOf('end')) enterStep(game, 'end');
  else stepOnce(game, p);
  advance(game);
}

// ---------- carrying on by itself ----------
// After a play, or once the stack has emptied, play moves on through steps where the active player has nothing
// to do, as Next step would (auto-skip, DESIGN.md "Auto-pass rules"). Not in a step where something was done by
// hand or an unscripted card resolved: its effect may still be waiting to be carried out.
const stepKey = (game) => `${game.turn?.number}:${game.turn?.step}`;
export const noteByHand = (game) => { if (game.turn) game.turn.byHand = stepKey(game); };
export function carryOn(game) {
  const { turn } = game;
  if (game.phase !== 'playing' || game.priority || game.zones.stack.length || game.choices?.length || game.players.some((p) => p.peek)) return;
  const active = game.playerById(turn.active);
  if (!active || active.lost) return;
  if (!turn.ending && (!skips(active) || guided(game) || turn.byHand === stepKey(game))) return;
  advance(game);
}

// The cleanup discard: exactly the cards over seven, chosen by the active player; then the turn ends.
export function discardToHandSize(game, p, uids) {
  const n = toDiscard(game);
  if (!n) throw new GameError('There is nothing to discard now');
  requireActive(game, p, 'discard at cleanup');
  const hand = zoneList(game, 'hand', game.turn.active);
  if (!Array.isArray(uids) || uids.length !== n || new Set(uids).size !== n || uids.some((u) => !hand.includes(u))) {
    throw new GameError(`Choose ${n === 1 ? 'one card' : `${n} cards`} from your hand to discard`);
  }
  const names = [];
  for (const uid of uids) {
    const o = game.objects.get(uid);
    names.push(game.cardName(o));
    moveObject(game, o, 'graveyard', { by: p.id, quiet: true });
  }
  if (uids.length) record(game, { type: 'discards', pid: p.id, n: uids.length });
  game.emit('discard', { pid: game.turn.active, n, text: `${game.playerName(game.turn.active)} discarded ${names.join(', ')} down to ${MAX_HAND} cards.` }, { by: p.id });
  game.combat = null;
  passTurn(game);
  advance(game);
}

// To the next player in seat order who is still in the game.
// An extra turn ("take an extra turn after this one") comes first: game.extraTurns, newest first.
function passTurn(game) {
  // Madness: a card discarded into exile and not cast this turn goes to its owner's graveyard
  for (const u of [...(game.zones.exile || [])]) { const o = game.objects.get(u); if (o?.madness != null) { const { obj } = moveObject(game, o, 'graveyard', { by: null, quiet: true }); if (obj) delete obj.madness; } }
  if (game.extraTurns?.length) game.extraAfter ??= game.turn.active; // the turn order goes on from whose ordinary turn it was (Time Warp on someone else)
  while (game.extraTurns?.length) {
    const next = game.extraTurns.shift(), pid = next.pid ?? next; // { pid, last }: that player loses at its end step (Final Fortune)
    // "If an opponent would begin an extra turn, that player skips that turn instead." (Trouble in Pairs)
    if (allStatics(game).some((s) => s.noOpponentExtraTurns && s.controller !== pid)) { game.emit('turn', { pid, text: `${game.playerName(pid)} skips an extra turn.` }, { by: null, manual: false }); continue; }
    if (!game.playerById(pid)?.lost) { game.emit('turn', { pid, text: `${game.playerName(pid)} takes an extra turn.` }, { by: null, manual: false }); if (next.last) (game.delayed ||= []).push({ step: 'end', afterTurn: -1, controller: pid, card: null, do: [{ loseGame: true, to: 'you' }], text: `${next.last}: ${game.playerName(pid)} loses the game` }); return beginTurn(game, pid); }
  }
  const n = game.players.length;
  const at = game.players.findIndex((x) => x.id === (game.extraAfter ?? game.turn.active));
  delete game.extraAfter;
  for (let k = 1; k <= n; k++) {
    const next = game.players[(at + (game.reversed ? n - k : k)) % n]; // reversed: Aeon Engine
    if (next.lost) continue;
    // "Target opponent skips their next X turns" (Ral Zarek, Guest Lecturer −7)
    if (next.skipTurns > 0 && k < n) { next.skipTurns -= 1; if (!next.skipTurns) delete next.skipTurns; game.emit('turn', { pid: next.id, text: `${game.playerName(next.id)} skips a turn.` }, { by: null, manual: false }); continue; }
    return beginTurn(game, next.id);
  }
}

// A player is out (conceded, or the table says so). In a game that goes on, everything they own
// leaves with them and control of their things returns (rule 800.4a). The last one standing wins.
export function playerLeaves(game, p, reason) {
  p.lost = true;
  p.lossReason ||= reason;
  noteOut(game, p);
  p.peek = null;
  for (const x of game.players) if (x.peek?.of === p.id) x.peek = null; // nothing left to look at (their hand or library)
  if (game.choosing === p.id) game.choosing = null;
  // an open window goes on without them; with everyone else done, it closes at once
  const pr = game.priority;
  if (pr?.players.includes(p.id)) {
    for (const k of ['players', 'passed', 'holding']) pr[k] = pr[k].filter((id) => id !== p.id);
    if (!pr.holding.length) pr.endsAt = pr.baseEndsAt;
    if (pr.players.every((id) => pr.passed.includes(id))) pr.endsAt = pr.baseEndsAt = Date.now();
  }
  (game.trig ||= []).push({ type: 'playerLost', pid: p.id }); // Share the Spoils
  const left = living(game);
  if (left.length <= 1 || game.phase === 'lobby') return gameOver(game, left[0]?.id || null, reason);
  for (const o of [...game.objects.values()]) {
    if (o.owner === p.id && !['library', 'hand', 'graveyard', 'command'].includes(o.zone)) removeObject(game, o);
    else if (o.controller === p.id && o.owner !== p.id) o.controller = o.owner;
    if (o.attacking === p.id) { o.attacking = null; o.attackPerm = null; o.blocked = false; }
    if (o.protector === p.id) o.protector = null; // a battle with no protector is put into the graveyard
  }
  if (game.phase === 'playing' && game.turn.active === p.id) { if (game.priority?.step) game.priority = null; clearEndOfTurn(game); passTurn(game); advance(game); }
  // the initiative passes to the active player (the next one in turn order when that was them)
  if (game.phase === 'playing' && game.initiative === p.id) {
    game.initiative = null;
    const next = game.playerById(game.turn.active);
    if (next && !next.lost) takeInitiativeNow(game, next.id);
  }
}

// Each player's life as every turn starts, for the graph on the results screen.
const noteLife = (game) => { for (const p of game.players) ((game.lifeLog ||= {})[p.id] ||= []).push(p.life); };

export function gameOver(game, winner, reason) {
  noteLife(game);
  finishFeats(game, winner);
  game.phase = 'ended';
  game.winner = winner;
  game.results = {
    life: game.lifeLog, winner, reason, turns: game.turn?.number || 0, startedAt: game.startedAt || null, endedAt: new Date().toISOString(),
    best: bestCards(game), totals: totals(game), first: game.firstPlayer,
    players: game.players.map((p) => ({ id: p.id, name: p.name, deckName: p.deckName, life: p.life, poison: p.poison, lost: !!p.lost, conceded: !!p.conceded, lossReason: p.lossReason || null })),
  };
  game.emit('gameOver', { winner, text: winner ? `${game.playerName(winner)} wins the game.` : 'The game is over.' });
  recordMatchGame(game, winner);
}
