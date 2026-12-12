// Targets (DESIGN.md "Card scripting": checked on cast and again on resolve). A script part names
// what it targets with a filter (targets-filter.js) and how many: one by default, `upTo: n`, or
// `count: n`. Players are targeted by player id, everything else by object uid.
//
// Who can be targeted also depends on keywords: shroud (nobody) and hexproof (not by an opponent).
import { GameError } from './errors.js';
import { matches } from './targets-filter.js';
import { hasKeyword } from './layers.js';

// Words for "needs a … to target" messages.
const WORD = {
  any: 'target (a creature, player or planeswalker)', player: 'player', opponent: 'opponent', creature: 'creature',
  permanent: 'permanent', planeswalker: 'planeswalker', land: 'land', artifact: 'artifact', enchantment: 'enchantment', spell: 'spell', card: 'card',
};
export function targetWord(filter) {
  const [kind, ...q] = String(filter).split('.');
  if (kind === 'spell' && q.includes('creature')) return 'creature spell';
  if (kind === 'spell' && q.includes('noncreature')) return 'noncreature spell';
  if (kind === 'card' && q.includes('creature')) return 'creature card in your graveyard';
  if (kind.includes('|')) return kind.split('|').map((k) => WORD[k] || k).join(' or ');
  return WORD[kind] || kind;
}

// Can this target be chosen by `ctrl` (keywords that stop targeting)?
function targetable(game, t, ctrl) {
  if (typeof t === 'string') return true;
  if (t.zone !== 'battlefield') return true;
  if (hasKeyword(game, t, 'shroud')) return false;
  if (hasKeyword(game, t, 'hexproof') && t.controller !== ctrl) return false;
  return true;
}

// Every legal target for this part. src: the spell or ability doing the targeting (never itself).
// The order is the suggestion order: spells top of the stack first; players opponents first; then
// permanents, the opponents' first.
export function legalTargets(game, src, part, controller = src.controller) {
  const filter = part.target;
  if (!filter) return [];
  const ctx = { source: src.sourceUid || src.ability?.source || src.uid, controller };
  const kind = String(filter).split('.')[0];
  const out = [];
  const ok = (t) => matches(game, filter, t, ctx) && targetable(game, t, controller);
  if (kind === 'spell') {
    for (const uid of [...game.zones.stack].reverse()) if (uid !== src.uid && ok(game.objects.get(uid))) out.push(uid);
    return out;
  }
  if (kind === 'card') {
    for (const p of game.players) for (const uid of game.zones.byPlayer[p.id]?.graveyard || []) if (ok(game.objects.get(uid))) out.push(uid);
    return out;
  }
  if (['any', 'player', 'opponent'].includes(kind)) {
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
export const targetCount = (part) => (part.upTo != null ? [0, part.upTo] : [part.count || 1, part.count || 1]);

// Targets named by a player for this part: checked, or the only legal choice when there is exactly
// one way to choose. Throws when the choice is missing or wrong. `auto`: pick the first legal ones
// when nothing was named (counters: the top spell; the table's old one-click Counter).
export function pickTargets(game, src, part, wanted, { name = 'It', controller = src.controller, auto = false } = {}) {
  const legal = legalTargets(game, src, part, controller);
  const [min, max] = targetCount(part);
  if (wanted == null) {
    if (legal.length < min) throw new GameError(`${name} needs a ${targetWord(part.target)} to target`);
    if (auto || (legal.length === min && min > 0) || max === 0) return legal.slice(0, min || (auto ? Math.min(1, max) : 0));
    throw new GameError(`Choose ${max > 1 ? `up to ${max} targets` : 'a target'} for ${name}`);
  }
  if (!Array.isArray(wanted) || wanted.some((t) => typeof t !== 'string')) throw new GameError('Bad target');
  if (new Set(wanted).size !== wanted.length) throw new GameError('Each target can be chosen only once');
  if (wanted.length < min || wanted.length > max) throw new GameError(`${name} takes ${min === max ? min : `${min} to ${max}`} target${max === 1 ? '' : 's'}`);
  for (const t of wanted) if (!legal.includes(t)) throw new GameError(`${name} can't target that`);
  return [...wanted];
}

// A name for a target in the log.
export function targetName(game, t) {
  if (typeof t === 'string' && game.playerById(t)) return game.playerName(t);
  const o = game.objects.get(t);
  if (!o) return 'something';
  return o.faceDown ? (o.zone === 'stack' ? 'a face-down spell' : 'a face-down card') : game.cardName(o);
}
