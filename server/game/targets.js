// Targets (DESIGN.md "Card scripting": checked on cast and again on resolve). A script part names
// what it targets with a filter (targets-filter.js) and how many: one by default, `upTo: n`, or
// `count: n`. Players are targeted by player id, everything else by object uid.
//
// Who can be targeted also depends on keywords: shroud (nobody) and hexproof (not by an opponent).
import { veiled } from './effects-widen3.js';
import { hexproofFrom } from './effects-widen5.js';
import { shareCreatureType } from './effects-widen6.js';
import { weldOk } from './effects-widen8.js';
import { printedPower } from './effects-widen12.js';
import { hexproofOf } from './effects-widen13.js';
import { GameError } from './errors.js';
import { matches, manaValueOf } from './targets-filter.js';
import { hasKeyword, allStatics, characteristics } from './layers.js';
import { protectedFrom, playerProtectedFrom } from './protection.js';

// Words for "needs a … to target" messages.
const WORD = {
  any: 'target (a creature, player or planeswalker)', player: 'player', opponent: 'opponent', creature: 'creature',
  permanent: 'permanent', planeswalker: 'planeswalker', land: 'land', artifact: 'artifact', enchantment: 'enchantment', spell: 'spell', card: 'card',
};
const KEYWORD_LIKE = /^(flying|reach|trample|deathtouch|lifelink|vigilance|haste|menace|defender)$/;
export function targetWord(filter) {
  if (String(filter).includes(' or ')) return String(filter).split(' or ').map((f) => { const [k, ...q] = f.trim().split('.'); return [...q.filter((w) => /^(tapped|untapped|token)$/.test(w)), targetWord(k), ...(q.some((w) => KEYWORD_LIKE.test(w)) ? [`with ${q.find((w) => KEYWORD_LIKE.test(w))}`] : [])].join(' '); }).join(' or ');
  const [kind, ...q] = String(filter).split('.');
  if (kind === 'spell' && q.includes('creature')) return 'creature spell';
  if (kind === 'spell' && q.includes('noncreature')) return 'noncreature spell';
  if (kind === 'card' && q.includes('creature')) return 'creature card in your graveyard';
  if (kind.includes('|')) return kind.split('|').map((k) => WORD[k] || k).join(' or ');
  return WORD[kind] || kind;
}

// Can this target be chosen by `ctrl` (keywords that stop targeting)?
function targetable(game, t, ctrl, srcObj = null, ability = false) {
  // "Your opponents and permanents your opponents control with hexproof can be the targets of spells and
  // abilities you control as though they didn't have hexproof" (Kaya, Bane of the Dead): { ignoreHexproof: true }
  const ignore = ctrl != null && allStatics(game).some((st) => (st.ignoreHexproof && st.controller === ctrl) || (st.exposeFoes && typeof t !== 'string' && t.zone === 'battlefield' && t.controller !== st.controller && /\bCreature\b/.test(characteristics(game, t).type))); // exposeFoes: Nowhere to Run
  // "You have hexproof.": not by an opponent
  // "You have shroud" (Ivory Mask, True Believer), "You gain shroud until end of turn": not even by yourself
  if (typeof t === 'string' && (game.turn?.playerShield?.[t] === 'shroud' || allStatics(game).some((st) => st.playerShroud && st.controller === t))) return false;
  if (typeof t === 'string' && t !== ctrl && !ignore && game.turn?.playerShield?.[t]) return false; // "You gain hexproof until end of turn"
  if (typeof t === 'string' && game.playerById(t)?.timeOut) return false; // Teferi's Protection: protection from everything
  if (typeof t === 'string' && srcObj && playerProtectedFrom(game, t, srcObj)) return false; // Serra's Emissary
  if (!ignore && veiled(game, t, ctrl, srcObj)) return false; // Veil of Summer
  if (typeof t === 'string') return t === ctrl || ignore || !allStatics(game).some((st) => st.playerHexproof && st.controller === t);
  if (t.zone !== 'battlefield') return true;
  if (hasKeyword(game, t, 'shroud')) return false;
  if (hasKeyword(game, t, 'hexproof') && t.controller !== ctrl && !ignore) return false;
  if (!ignore && t.controller !== ctrl && (hexproofFrom(game, t, srcObj) || hexproofOf(game, t, srcObj, ability))) return false; // "hexproof from red" (Skrelv)
  if (srcObj && protectedFrom(game, t, srcObj, !ability)) return false; // protection: not the target of what it names
  return true;
}

// Every legal target for this part. src: the spell or ability doing the targeting (never itself).
// The order is the suggestion order: spells top of the stack first; players opponents first; then
// permanents, the opponents' first.
// A part with two targets ({ target, target2 }: "Target creature you control fights target creature
// you don't control"): each slot has its own filter; the legal targets are either slot's.
const slot = (part, i) => ({ target: i ? part.target2 : part.target });
export function legalTargets(game, src, part, controller = src.controller) {
  if (part.target2) return [...new Set([...legalTargets(game, src, slot(part, 0), controller), ...legalTargets(game, src, slot(part, 1), controller)])];
  const filter = part.kickedTarget && (src.kicked || src.kickedNow) ? part.kickedTarget : part.target; // "If this spell was kicked, exile target nonland permanent instead" (Tear Asunder)
  if (!filter) return [];
  // alternatives of different kinds ("other target creatures from the battlefield and/or creature cards from graveyards", Angel of
  // Serenity): each looked for where it lives
  if (part.xMv && src.x != null) return legalTargets(game, src, { ...part, xMv: undefined }, controller).filter((u) => manaValueOf(game, game.objects.get(u)) <= src.x); // "with … mana value X or less" (Agadeem's Awakening)
  if (part.xPower && src.x != null) return legalTargets(game, src, { ...part, xPower: undefined }, controller).filter((u) => printedPower(game, game.objects.get(u)) <= src.x); // "with power X or less" (Ruthless Technomancer)
  { const alts = String(filter).split(' or '); if (alts.length > 1 && new Set(alts.map((x) => { const k = x.split('.')[0]; return k === 'card' || k === 'spell' ? k : 'field'; })).size > 1) return [...new Set(alts.flatMap((x) => legalTargets(game, src, { ...part, target: x, kickedTarget: undefined }, controller)))]; }
  const ctx = { source: src.sourceUid || src.ability?.source || src.uid, controller, event: src.event || src.ability?.event };
  const kind = String(filter).split('.')[0];
  const out = [];
  const srcObj = game.objects.get(ctx.source) || null;
  const ok = (t) => matches(game, filter, t, ctx) && targetable(game, t, controller, srcObj, !!(src.sourceUid || src.ability));
  if (kind === 'spell') {
    for (const uid of [...game.zones.stack].reverse()) if (uid !== src.uid && ok(game.objects.get(uid))) out.push(uid);
    return out;
  }
  if (kind === 'card') {
    for (const p of game.players) for (const uid of game.zones.byPlayer[p.id]?.graveyard || []) if (ok(game.objects.get(uid))) out.push(uid);
    return out;
  }
  if (kind === 'exiled') { // "target creature card in exile with a memory counter on it" (The Animus)
    for (const uid of game.zones.exile || []) if (matches(game, filter, game.objects.get(uid), ctx)) out.push(uid);
    return out;
  }
  if (['any', 'player', 'opponent'].includes(kind) || kind.split('|').some((k) => k === 'player' || k === 'opponent')) { // 'player|planeswalker'
    const players = [...game.players].sort((a, b) => (a.id === controller) - (b.id === controller));
    for (const p of players) if (ok(p.id)) out.push(p.id);
  }
  if (kind !== 'player' && kind !== 'opponent') {
    const mine = (uid) => game.objects.get(uid).controller === controller;
    const field = [...game.zones.battlefield].sort((a, b) => mine(a) - mine(b));
    for (const uid of field) if (ok(game.objects.get(uid))) out.push(uid);
  }
  return out;
}

export const isLegalTarget = (game, src, part, t, controller = src.controller) => legalTargets(game, src, part, controller).includes(t);

// How many targets a part takes: [min, max].
// [min, max] targets. "X target creatures" / "up to X": X as chosen (x), or 0 to any number before it is.
const ANY = 99;
export const targetCount = (part, x = null) => {
  if (part.target2) return [part.upTo2 ? 1 : 2, 2];
  if (part.atLeast && typeof part.upTo === 'number') return [part.atLeast, part.upTo]; // "any target and … up to two other targets" (Drakuseth)
  if (part.upTo != null) return [0, part.upTo === 'X' || part.upTo === 'kicked' ? x ?? ANY : part.upTo];
  if (part.count === 'X') return x == null ? [0, ANY] : [x, x];
  return [part.count || 1, part.count || 1];
};
// "… from a single graveyard"
// onePerController: "for each opponent, … up to one target permanent that player controls"
// onePerZone: "up to one target nonland permanent and up to one target nonland permanent card from a graveyard" (The Spot); differentNames
export const oneEach = (game, part, uids) => (!part.onePerZone || new Set(uids.map((u) => game.objects.get(u)?.zone)).size === uids.length) && (!part.differentNames || new Set(uids.map((u) => game.cardName(game.objects.get(u)))).size === uids.length) && oneForEach(game, part, uids);
const oneForEach = (game, part, uids) => !part.onePerController || new Set(uids.map((u) => game.objects.get(u)?.controller)).size === uids.length;
export const oneYard = (game, part, uids) => !part.sameOwner || new Set(uids.map((u) => game.objects.get(u)?.owner)).size < 2;
export const xTargets = (part) => part?.count === 'X' || part?.upTo === 'X';

// Two-target parts: the chosen targets put in their slots, in either order -> [first, second?] or null.
export function slotTargets(game, src, part, ts, controller = src.controller) {
  const l1 = legalTargets(game, src, slot(part, 0), controller), l2 = legalTargets(game, src, slot(part, 1), controller);
  const [x, y] = ts;
  if (ts.length === 1) return part.upTo2 && l1.includes(x) ? [x] : null;
  if (ts.length !== 2 || x === y) return null;
  const ok = (a, b) => l1.includes(a) && l2.includes(b) && (!part.weld || weldOk(game, a, b)); // weld: Goblin Welder
  if (ok(x, y)) return [x, y];
  if (ok(y, x)) return [y, x];
  return null;
}
// Whether a part has enough targets to be cast or put on the stack.
export function canTarget(game, src, part, controller = src.controller) {
  if (!part.target2) { const all = legalTargets(game, src, part, controller), min = targetCount(part)[0]; return (part.onePerController ? new Set(all.map((u) => game.objects.get(u)?.controller)).size : all.length) >= min; }
  const l1 = legalTargets(game, src, slot(part, 0), controller), l2 = legalTargets(game, src, slot(part, 1), controller);
  return part.upTo2 ? l1.length > 0 : l1.some((x) => l2.some((y) => y !== x));
}
// Two-target parts as they resolve: each slot's target if still legal, else null.
export function slotsStillLegal(game, src, part, ts, controller = src.controller) {
  return ts.map((t, i) => (t != null && legalTargets(game, src, slot(part, i), controller).includes(t) ? t : null));
}

// Targets named by a player for this part: checked, or the only legal choice when there is exactly
// one way to choose. Throws when the choice is missing or wrong. `auto`: pick the first legal ones
// when nothing was named (counters: the top spell; the table's old one-click Counter).
// Whether the chosen targets can be matched one to one with the types listed (an artifact creature fills either slot).
function fillsSlots(game, uids, slots) {
  if (uids.length > slots.length) return false; // fewer: "up to one target artifact, up to one target creature, …" (Convert to Slime)
  const types = uids.map((u) => { const o = game.objects.get(u); return o ? characteristics(game, o).type : ''; });
  const used = new Array(slots.length).fill(-1);
  const tryFill = (i, seen) => {
    for (let k = 0; k < slots.length; k++) {
      if (seen[k] || !new RegExp(`\\b${slots[k]}\\b`).test(types[i])) continue;
      seen[k] = true;
      if (used[k] < 0 || tryFill(used[k], seen)) { used[k] = i; return true; }
    }
    return false;
  };
  return uids.every((_, i) => tryFill(i, new Array(slots.length).fill(false)));
}
export function pickTargets(game, src, part, wanted, { name = 'It', controller = src.controller, auto = false } = {}) {
  // "If you cast this spell during your main phase, you may exile up to one other target …" (Return to
  // Dust): outside your main phase the second target isn't there to choose
  if (part.target2 && part.target2MainPhase && !(game.turn?.active === controller && ['main1', 'main2'].includes(game.turn?.step))) {
    part = { ...part, target2: undefined, upTo2: undefined };
    if (Array.isArray(wanted) && wanted.length > 1) throw new GameError(`${name}: the second target needs it cast in your main phase`);
  }
  const legal = legalTargets(game, src, part, controller);
  const [min, max] = targetCount(part, src.x ?? null);
  if (part.target2) {
    if (wanted == null) {
      const l1 = legalTargets(game, src, slot(part, 0), controller), l2 = legalTargets(game, src, slot(part, 1), controller).filter((t) => t !== l1[0]);
      if (!l1.length || (!l2.length && !part.upTo2)) throw new GameError(`${name} needs ${!l1.length ? `a ${targetWord(part.target)}` : `a ${targetWord(part.target2)}`} to target`);
      if (l1.length === 1 && l2.length <= 1) return l2.length ? [l1[0], l2[0]] : [l1[0]];
      throw new GameError(`Choose the targets for ${name}`);
    }
    if (!Array.isArray(wanted) || wanted.some((t) => typeof t !== 'string')) throw new GameError('Bad target');
    const ordered = slotTargets(game, src, part, wanted, controller);
    if (!ordered) throw new GameError(`${name} needs a ${targetWord(part.target)} and a ${targetWord(part.target2)}${part.upTo2 ? ' (or just the first)' : ''}`);
    return ordered;
  }
  if (wanted == null) {
    if (legal.length < min) throw new GameError(`${name} needs a ${targetWord(part.target)} to target`);
    if (auto || (legal.length === min && min > 0 && oneEach(game, part, legal)) || max === 0) return legal.slice(0, min || (auto ? Math.min(1, max) : 0));
    throw new GameError(`Choose ${max > 1 ? `up to ${max} targets` : 'a target'} for ${name}`);
  }
  if (!Array.isArray(wanted) || wanted.some((t) => typeof t !== 'string')) throw new GameError('Bad target');
  if (new Set(wanted).size !== wanted.length) throw new GameError('Each target can be chosen only once');
  if (part.shareType && !shareCreatureType(game, wanted)) throw new GameError(`${name}: choose creatures that share a creature type`); // Secret Tunnel
  if (wanted.length < min || wanted.length > max) throw new GameError(`${name} takes ${min === max ? min : `${min} to ${max}`} target${max === 1 ? '' : 's'}`);
  for (const t of wanted) if (!legal.includes(t)) throw new GameError(`${name} can't target that`);
  // "up to two target cards from a single graveyard" (Kaya, Orzhov Usurper)
  if (!oneEach(game, part, wanted)) throw new GameError(part.differentNames ? `${name}: choose cards with different names` : `${name}: choose at most one for each opponent`);
  if (!oneYard(game, part, wanted)) throw new GameError(`${name}'s targets must all come from one graveyard`);
  if (part.differentMv && new Set(wanted.map((u) => manaValueOf(game, game.objects.get(u)))).size !== wanted.length) throw new GameError(`${name}: each target needs a different mana value`);
  // "target artifact, target creature, target enchantment, and target land" (Decimate): one target for each type
  if (part.typeSlots && !fillsSlots(game, wanted, part.typeSlots)) throw new GameError(`${name} needs one target for each of: ${part.typeSlots.join(', ').toLowerCase()}`);
  return [...wanted];
}

// A name for a target in the log.
export function targetName(game, t) {
  if (typeof t === 'string' && game.playerById(t)) return game.playerName(t);
  const o = game.objects.get(t);
  if (!o) return 'something';
  return o.faceDown ? (o.zone === 'stack' ? 'a face-down spell' : 'a face-down card') : game.cardName(o);
}
