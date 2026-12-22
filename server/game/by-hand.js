// The lobby's "Sandbox for unscripted cards" off: every deck runs by itself (index.js deckCheck), so nothing is done by hand
// (decided 22 Dec 2026). What is left is playing: lands, casting, abilities, mana, combat, answers to what the game asks.
// A card that doesn't do what it should is a bug, for "Report a problem".
import { castableFor, manaSources, isLandType, landFaceOf } from './mana.js';
import { typeLineOf } from './layers.js';

const PLAY = new Set(['cast', 'activate', 'move', 'tap', 'attack', 'declareAttackers', 'block', 'declareBlockers', 'combatDamage',
  'nextStep', 'endTurn', 'discardToHand', 'peekDone', 'pass', 'hold', 'choose', 'concede', 'eliminate', 'undo', 'requestUndo', 'answerUndo', 'alwaysYes']);
export const NO_HANDS = 'Nothing is done by hand at this table. If a card isn’t doing what it should, use Report a problem in the table menu';

// Why this action is by hand (null: it is an ordinary play, for the rules to check as always).
export function byHandProblem(game, p, a) {
  if (game.options.sandbox !== false) return null;
  return isPlay(game, p, a) ? null : NO_HANDS;
}

function isPlay(game, p, a) {
  if (!PLAY.has(a.type) || a.force || a.anyway || a.free) return false;
  const o = typeof a.uid === 'string' ? game.objects.get(a.uid) : null;
  switch (a.type) {
    // only what the engine offers: a hand, the command zone, or where a card lets you cast from
    case 'cast': return (a.to ?? 'stack') === 'stack' && !a.transformed && (castableFor(game, p.id)[a.uid] || []).some((f) => !f.land && f.face === (a.face ?? 0));
    // the one move left is playing a land
    case 'move': return !!o && a.to === 'battlefield' && !a.faceDown && o.owner === p.id && [null, p.id].includes(a.controller ?? a.owner ?? null)
      && !o.token && (a.face != null || a.play || isLandType(game.card(o.card)?.type)) && landFaceOf(game.card(o.card), a.face ?? null) != null && (o.zone === 'hand' || (!!a.play && o.zone !== 'battlefield'));
    case 'tap': return !o || forMana(game, p, o, a);
    case 'combatDamage': return a.assign == null; // the engine's numbers stand
    case 'peekDone': return !!p.peek?.resume || !['top', 'bottom', 'graveyard', 'hand', 'exile'].some((k) => a[k]?.length);
    default: return true;
  }
}

// Tapping your own source for mana, or taking that back while the mana is still there to give back.
function forMana(game, p, o, a) {
  if (o.zone !== 'battlefield' || o.controller !== p.id) return false;
  if (o.tapped) {
    const m = o.madeMana;
    if (a.tapped === true || m?.at !== `${game.turn?.number}:${game.turn?.step}`) return false;
    const need = {};
    for (const c of m.colors) need[c] = (need[c] || 0) + 1;
    return Object.entries(need).every(([c, n]) => (p.manaPool[c] || 0) >= n);
  }
  if (a.tapped === false || a.mana === false) return false;
  const src = manaSources(game, p.id).find((s) => s.uid === o.uid);
  if (!src) return false;
  return !!src.filter || (src.units.length > 0 && (isLandType(typeLineOf(game, o)) || !!o.token?.types?.includes('Land') || !!a.mana));
}
