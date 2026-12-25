// The effect interpreter (DESIGN.md "Card scripting"): targets chosen on cast and checked again on
// resolve, then each effect run in order. Scripts are data (server/cards/scripts.js); a card without
// one stays manual and the stack resolves it with a "carry out its effect by hand" note.
//
// A spell's script: { spell: [part…] }; a triggered or activated ability is one part. A part:
//   { target?: <filter>, upTo?: n, count?: n, may?: true, if?: <condition>, do: [<effect>…] }
// Effects act on the part's targets unless they say otherwise with `to`:
//   'self' (the permanent the ability belongs to) · 'you' (the controller) · 'eventPlayer' (the player
//   in what triggered it: the one attacked, the one who cast) · 'target' (the default)
//
// An effect that needs a choice while resolving (scry, search) pauses resolution: the spell stays
// on the stack, its controller chooses (triggers.js `choose`, or the scry look's peekDone), and
// resolution carries on from that effect.
import { altisaurCap, umbraMystic, extraSquirrels } from './replacements.js';
import { noteDamage, noteHurt, noteCountered, during } from './tally.js';
import { moveObject, zoneList, drawCards, shuffleLibrary, removeObject, newObject, creatureTypesOf, cleanType, searchOptions, searchPut, searchWords, setController, graveyardOptions, graveyardPut, becomeCopy, releaseControl } from './zones.js';
import { afterSpell, castFaces, maxX, costText, parseCost, taxFor, timingProblem, manaSources, sourcesFor, solve, applyPayment, poolFor } from './mana.js';
import { scriptByName } from '../cards/registry.js';
import { protectedFrom } from './protection.js';
import { characteristics, hasKeyword, isCreature, ringBearerOf, pacified, allStatics } from './layers.js';
import { legalTargets, pickTargets, targetName, targetCount, xTargets, slotsStillLegal, canTarget } from './targets.js';
import { checkIf, ask, record, untapOne } from './triggers.js';
import { matches, withAmounts, handCardFits, handCardWords, manaValueOf, countOf, everyTypeFor } from './targets-filter.js';
import { tokenSpec } from '../cards/tokens.js';
import { shuffle, rand } from './util.js';
import { normCounterKind } from '../../public/counters.js';
import { GameError } from './errors.js';
import { putCounters } from './counters.js';
import { lifeGained, staticsOf, redPlus } from './statics.js';
import { venture as ventureStep, takeInitiative } from './dungeons.js';
import { PW_EFFECTS } from './effects-pw.js';
import { PW_DUET_EFFECTS } from './effects-pw-duet.js';
import { ME2_EFFECTS } from './effects-me2.js';
import { abilityEffects, tokensMade, oneOfEach, spellUncounterable } from './abilities.js';
import { DECK_EFFECTS } from './effects-decks.js';
import { DECK2_EFFECTS } from './effects-decks2.js';
import { MORE_EFFECTS } from './effects-more.js';
import { BEND_EFFECTS, noteBend, payWaterbend } from './effects-bend.js';
import { preconEffects, auraHome } from './effects-precon.js';
import { precon2Effects, tokenSwap } from './effects-precon2.js';
import { laneCEffects } from './effects-lanec.js';
import { TRIGGER_EFFECTS, setEffects } from './effects-triggers.js';
import { KEYWORD_EFFECTS } from './effects-keywords.js';

// The script for an object as it would be cast (face: which half), or null when it is manual.
// An ability on the stack is its own one-part script.
export function scriptFor(game, o, face = o?.face || 0) {
  if (o?.ability) return { spell: [o.ability.def], ability: true };
  if (!o || o.faceDown || (o.token && !o.token.spellCopy)) return null; // a storm copy runs the card's script
  const card = game.card(o.card);
  if (!card) return null;
  const name = (card.layout === 'transform' ? card.faces?.[face]?.name : castFaces(card)[face]?.name) || card.name;
  const script = withModes(scriptByName(name, card) || (name !== card.name ? scriptByName(card.name, card) : null), o.modes);
  if (o.bestowed && script) return { ...script, aura: 'creature' }; // cast for its bestow cost: an Aura (rule 702.103)
  return o.overloaded && script?.overload ? { ...script, spell: script.overload } : script; // cast for its overload cost
}

// A modal spell ("Choose one —"): { modes: [part…], choose: n }. Once its modes are chosen (on cast)
// the chosen parts are its spell; before that it has none.
export function withModes(script, modes) {
  if (!script?.modes || !Array.isArray(modes)) return script;
  return { ...script, spell: modes.map((i) => script.modes[i]).filter(Boolean) };
}

// For the cast menu: each mode, what it would target and whether it can be chosen now.
export function modesFor(game, o, face, pid) {
  const script = scriptFor(game, { ...o, modes: null }, face);
  if (!script?.modes) return null;
  return script.modes.map((part, index) => {
    if (!part.target) return { index, text: part.text, ok: true, targets: null };
    const [min, max] = targetCount(part);
    const legal = legalTargets(game, { ...o, controller: pid }, part, pid);
    return { index, text: part.text, ok: canTarget(game, { ...o, controller: pid }, part, pid), targets: { legal, min, max, spell: String(part.target).startsWith('spell'), ...(part.sameOwner && { sameOwner: true }), ...(xTargets(part) && { x: part.count === 'X' ? 'exactly' : 'upTo' }) } };
  });
}

// The one targeted part of a script (v1 scripts have at most one).
// An Aura's "Enchant creature" is its target as it's cast ({ aura: filter }).
export const targetedPart = (script) => script?.spell?.find((part) => part.target) || (script?.aura ? { target: script.aura, do: [] } : null);

// The parts of a script that target (a modal spell with several targeted modes chosen has more than one).
export const targetedParts = (script) => (script?.spell || []).filter((part) => part.target);

// On cast, for a spell with several targeted parts (modes): each part's targets, in the order of its
// parts (null for a part with none). wanted: one list per targeted part, in order.
export function chooseModeTargets(game, o, script, wanted, controller = o.controller) {
  const parts = script.spell || [];
  const aimed = parts.filter((part) => part.target);
  if (wanted != null && (!Array.isArray(wanted) || wanted.length !== aimed.length || wanted.some((w) => w != null && !Array.isArray(w)))) throw new GameError(`Choose the targets for each mode (${aimed.length} lists)`);
  const name = castFaces(game.card(o.card))[o.face || 0]?.name || game.cardName(o);
  let k = 0;
  return parts.map((part) => {
    if (!part.target) return null;
    const w = wanted ? wanted[k++] : null;
    return pickTargets(game, { ...o, controller }, part, w, { name: `${name} (“${part.text || 'mode'}”)`, controller, auto: String(part.target).startsWith('spell') });
  });
}

// On cast: the targets the caster named (checked), or the only possible choice. A part that
// targets spells picks the top one when none is named (the one-click Counter).
export function chooseTargets(game, o, script, wanted, controller = o.controller) {
  const part = targetedPart(script);
  if (!part) return null;
  const name = castFaces(game.card(o.card))[o.face || 0]?.name || game.cardName(o);
  return pickTargets(game, { ...o, controller }, part, wanted, { name, controller, auto: String(part.target).startsWith('spell') });
}

// ---------------- effects ----------------
const pl = (game, pid) => { const p = game.playerById(pid); return p && !p.lost ? p : null; };
const isPlayerId = (game, t) => typeof t === 'string' && !!game.playerById(t);
// "Spells and abilities your opponents control can't cause you to discard cards or sacrifice permanents."
// (Tamiyo, Collector of Tales: a static { noForcedLoss } of the player's own)
const shielded = (game, ctx, pid) => pid !== ctx.controller && allStatics(game).some((s) => s.noForcedLoss && s.controller === pid);
const objOf = (game, t) => (typeof t === 'string' ? game.objects.get(t) : t);

// The objects or players an effect acts on.
// Where an until-end-of-turn effect came from, kept beside it (o.temp.from) so the table can say why a
// creature is bigger or has flying (layers.js explainEffects). Cleared with the rest of o.temp.
function sourceName(game, ctx) {
  const s = ctx?.source && game.objects.get(ctx.source);
  return s ? game.cardName(s) : null;
}
function noteSource(game, o, ctx, entry) {
  const from = sourceName(game, ctx);
  if (from) (o.temp.from ||= []).push({ ...entry, from, ...(ctx?.source && { uid: ctx.source }) });
}
function who(game, ctx, to) {
  if (String(to).startsWith('pids:')) return String(to).slice(5).split(',').filter(Boolean); // a set worked out by the effect (Plaguecrafter)
  // "each opponent dealt combat damage this game by a creature named …" (Gollum, Obsessed Stalker)
  if (String(to).startsWith('hitByName:')) return (game.hitByName?.[String(to).slice(10)] || []).filter((pid) => pid !== ctx.controller && !game.playerById(pid)?.lost);
  switch (to ?? (ctx.part.target ? 'target' : 'you')) {
    case 'self': { const s = game.objects.get(ctx.source); return s && s.zone === 'battlefield' ? [s] : []; }
    case 'you': return [ctx.controller];
    // the defending player when a planeswalker was attacked: its controller
    case 'defendingPlayer': { const d = ctx.event?.defender; const v = d && (game.playerById(d) ? d : game.objects.get(d)?.controller); return v ? [v] : []; }
    case 'monarch': return game.monarch && game.playerById(game.monarch) && !game.playerById(game.monarch).lost ? [game.monarch] : [];
    case 'eventBy': { const v = ctx.event?.by; return v && game.playerById(v) ? [v] : []; } // the player whose spell or ability targeted it
    case 'eventController': { const v = ctx.event?.controller; return v && game.playerById(v) ? [v] : []; }
    case 'eventPlayer': { const v = ctx.event?.player || ctx.event?.subjectController || ctx.event?.snap?.controller; /* "that player" after a creature died: its controller */ if (!v) return []; return [game.playerById(v) ? v : game.objects.get(v)?.controller].filter(Boolean); }
    // "the player or planeswalker it's attacking": the attacked planeswalker or battle (none if it has
    // left the battlefield), else the defending player
    case 'eventDefender': {
      const perm = ctx.event?.defenderPerm;
      if (perm) { const o = game.objects.get(perm); return o && o.zone === 'battlefield' ? [o] : []; }
      const v = ctx.event?.player; return v && game.playerById(v) ? [v] : [];
    }
    // "it": what the trigger is about (the creature that entered, attacked or dealt damage)
    case 'eventObject': { const s = game.objects.get(ctx.event?.subject ?? ctx.event?.uid); return s && s.zone === 'battlefield' ? [s] : []; }
    // what the source is attached to ("equipped creature gets +1/+1 until end of turn")
    case 'eventBlocker': { const s = game.objects.get(ctx.event?.blocker); return s && s.zone === 'battlefield' ? [s] : []; } // Flanking: the creature blocking it
    // "that creature" after "blocks or becomes blocked by a creature": the other creature in the block (Ashmouth Hound)
    case 'eventOpponentCreature': { const u = ctx.event?.blocker && ctx.event.blocker !== ctx.source ? ctx.event.blocker : ctx.event?.attacker; const s = u && game.objects.get(u); return s && s.zone === 'battlefield' && s.uid !== ctx.source ? [s] : []; }
    case 'attached': { const s = game.objects.get(game.objects.get(ctx.source)?.attachedTo); return s && s.zone === 'battlefield' ? [s] : []; }
    case 'target': return ctx.targets.filter((t) => t != null);
    // a two-target part's first or second target
    case 'target1': return [ctx.targets[0]].filter((t) => t != null);
    case 'target2': return [ctx.targets[1]].filter((t) => t != null);
    case 'targetController': return (ctx.targetControllers || []).filter(Boolean);
    case 'ringBearer': { const u = ringBearerOf(game, ctx.controller); return u ? [game.objects.get(u)] : []; }
    // the card a dies trigger is about, now in the graveyard ("put it into its owner's library fifth from the top")
    case 'diedCard': { const o = game.objects.get(ctx.event?.uid); return o && o.zone === 'graveyard' ? [o] : []; }
    case 'voter': return ctx.voter ? [ctx.voter] : [];
    // what the last search put onto the battlefield ("It gains haste.": Nahiri)
    case 'found': return (game.lastFound || []).map((u) => game.objects.get(u)).filter((o) => o?.zone === 'battlefield');
    // "each opponent who voted for a choice you voted for" (ctx.event: the finished vote)
    case 'agreedOpponents': case 'youAndAgreed': {
      const votes = ctx.event?.votes || [];
      const mine = new Set(votes.filter(([p]) => p === ctx.controller).map(([, x]) => x));
      const agreed = [...new Set(votes.filter(([p, x]) => p !== ctx.controller && mine.has(x)).map(([p]) => p))].filter((p) => !game.playerById(p)?.lost);
      return to === 'youAndAgreed' ? [ctx.controller, ...agreed] : agreed;
    }
    case 'activePlayer': return game.turn?.active && !game.playerById(game.turn.active)?.lost ? [game.turn.active] : []; // "that player" in an upkeep trigger (Sorin, Solemn Visitor's emblem)
    case 'eachOpponent': return game.players.filter((p) => !p.lost && p.id !== ctx.controller).map((p) => p.id);
    case 'eachPlayer': return game.players.filter((p) => !p.lost).map((p) => p.id);
    // "the player to your right" (the one before you in turn order)
    case 'rightPlayer': { const seats = game.players.filter((p) => !p.lost); const i = seats.findIndex((p) => p.id === ctx.controller); return i < 0 || seats.length < 2 ? [] : [seats[(i - 1 + seats.length) % seats.length].id]; }
    default:
      // 'all:creature.you': every permanent the filter matches ("creatures you control get +1/+1")
      // 'theirs:creature': the permanents the targeted player controls ("each creature target player controls")
      if (String(to).startsWith('theirs:')) {
        const pids = ctx.targets.filter((t) => typeof t === 'string' && game.playerById(t));
        return game.zones.battlefield.map((u) => game.objects.get(u)).filter((o) => pids.includes(o.controller) && matches(game, `${to.slice(7)}.you`, o, { controller: o.controller, source: ctx.source }));
      }
      if (String(to).startsWith('all:')) return game.zones.battlefield.map((u) => game.objects.get(u)).filter((o) => matches(game, to.slice(4), o, { controller: ctx.controller, source: ctx.source }));
      throw new Error(`Unknown effect target ${to}`);
  }
}

// A shield counter (rule 122.1c): if the permanent would be dealt damage or destroyed, one shield
// counter comes off instead. True when it did.
export function shieldStops(game, o) {
  if (!(o?.counters?.shield > 0)) return false;
  o.counters.shield -= 1;
  if (!o.counters.shield) { delete o.counters.shield; if (o.stolen?.until === 'shield') releaseControl(game, (x) => x === o); } // Shield Broker
  return true;
}

// Regeneration (rule 701.19): "The next time this creature would be destroyed this turn, instead tap it,
// remove all damage from it, and remove it from combat." A shield lasts until end of turn (o.temp).
// A spell or ability that says "can't be regenerated" (Wrath of God) skips it. True when it did.
export function regenStops(game, o, noRegen = false) {
  // Umbra armor (totem armor): "If enchanted creature would be destroyed, instead remove all damage from it
  // and destroy this Aura." Not regeneration, so "can't be regenerated" doesn't stop it.
  const umbra = o && game.zones.battlefield.map((u) => game.objects.get(u)).find((a) => a.attachedTo === o.uid && !a.faceDown && (/\b(Umbra|Totem) armor\b/i.test((a.card ? game.card(a.card)?.text : a.token?.text) || '') || (/\bAura\b/.test(characteristics(game, a).type) && umbraMystic(game, o)))); // a token Aura too (Estrid's Mask)
  if (umbra) {
    o.damage = 0; o.deathtouched = false;
    game.emit('umbra', { uid: o.uid, text: `${game.cardName(umbra)} was destroyed instead of ${game.cardName(o)} (umbra armor).` }, { by: null, manual: false });
    moveObject(game, umbra, 'graveyard', { by: null, quiet: true });
    return true;
  }
  if (noRegen || !(o?.temp?.regen > 0)) return false;
  o.temp.regen -= 1;
  o.tapped = true; o.damage = 0; o.deathtouched = false;
  o.attacking = null; o.attackPerm = null; o.blocking = null; o.blocked = false; o.blockOrder = 0;
  return true;
}
const noRegenFrom = (game, ctx) => /can['’]t be regenerated/i.test(game.card(game.objects.get(ctx.stackUid)?.card ?? game.objects.get(ctx.source)?.card)?.text || '');

// Damage from a source (a permanent, or null for a spell) to a player or a permanent.
const scriptOf0 = (game, o) => (o?.card ? scriptByName(game.card(o.card)?.name, game.card(o.card)) : null);
// Ajani Steadfast's emblem: "If a source would deal damage to you or a planeswalker you control, prevent all but 1 of that damage."
// "Prevent all damage that would be dealt to you this turn" (Selfless Squire): true when it's stopped.
// "Whenever damage that would be dealt to you is prevented, put that many +1/+1 counters on this creature."
// "Prevent the next 3 damage that would be dealt to any target this turn" (Healing Salve, Alabaster Wall): this turn's
// shields by player id or permanent uid. dealDamage uses them up; combat.js reads them and applyDamage uses them up.
export function shieldLeft(game, key) { const s = game.preventShields; return s && s.turn === game.turn?.number ? s.map[key] || 0 : 0; }
export function useShield(game, key, n) {
  const left = shieldLeft(game, key), used = Math.min(left, Math.max(0, n));
  if (used) game.preventShields.map[key] = left - used;
  return used;
}
function addShield(game, key, n) {
  if (game.preventShields?.turn !== game.turn?.number) game.preventShields = { turn: game.turn?.number, map: {} };
  game.preventShields.map[key] = (game.preventShields.map[key] || 0) + n;
}
export function playerShielded(game, pid, n) {
  if (n > 0 && game.playerById(pid)?.timeOut) return true; // Teferi's Protection
  if (n <= 0 || game.turn?.preventAllTo?.[pid] !== game.turn?.number) return false;
  for (const u of game.zones.battlefield) {
    const o = game.objects.get(u);
    if (o.controller === pid && (scriptOf0(game, o)?.static || []).some((s) => s.growOnPrevented)) o.counters['+1/+1'] = (o.counters['+1/+1'] || 0) + n;
  }
  return true;
}
export function cappedDamage(game, pid, n) {
  const cap = (game.playerById(pid)?.emblems || []).flatMap((e) => e.static || []).map((s) => s.damageCap).filter((x) => x != null);
  return cap.length ? Math.min(n, ...cap) : n;
}
// Serra the Benevolent's emblem: "If you control a creature, damage that would reduce your life total to
// less than 1 reduces it to 1 instead." How much of n damage still comes off a life total of `life`.
export function lifeFloored(game, pid, n, life) {
  const on = (game.playerById(pid)?.emblems || []).some((e) => (e.static || []).some((s) => s.lifeFloorWithCreature))
    && game.zones.battlefield.some((u) => { const o = game.objects.get(u); return o.controller === pid && isCreature(game, o); });
  return on ? Math.max(0, Math.min(n, life - 1)) : n;
}
// Ashiok, Dream Render: "Spells and abilities your opponents control can't cause their controller to search their library."
export function searchBlocked(game, pid) {
  return game.zones.battlefield.some((u) => { const o = game.objects.get(u); return o.controller !== pid && (scriptOf0(game, o)?.static || []).some((s) => s.opponentsCantSearch); });
}
// How much damage a permanent has dealt this turn ("If Chandra has dealt 3 or more damage this turn")
function noteDealt(game, src, n) {
  if (!src) return;
  const turn = game.turn?.number ?? 0;
  src.dealt = src.dealt?.turn === turn ? { turn, n: src.dealt.n + n } : { turn, n };
  // noncombat damage, for "whenever that creature deals damage this turn" (Niko Aris +1) and "Whenever this creature deals
  // damage, you gain that much life" (triggers.js dealsDamage)
  if (src.uid) record(game, { type: 'damageDealt', uid: src.uid, controller: src.controller, n });
}
// "Whenever a creature you control with deathtouch deals damage to a player or planeswalker" (Vraska,
// Swarm's Eminence), "Whenever this token deals damage to a planeswalker": noncombat damage by a creature
// (combat.js records combat damage the same way)
function noteHit(game, srcObj, where) {
  if (!srcObj || srcObj.zone !== 'battlefield') return;
  if (!characteristics(game, srcObj).creature) { if (where.player && srcObj.temp?.rebuke) record(game, { type: 'permanentHits', uid: srcObj.uid, ...where }); return; } // Hellish Rebuke
  record(game, { type: 'creatureHits', uid: srcObj.uid, controller: srcObj.controller, deathtouch: hasKeyword(game, srcObj, 'deathtouch'), ...where });
}
// "Lesson spells you control have lifelink" (Lo and Li): the spell that is resolving
function spellLifelink(game, ctx) {
  const sp = game.objects.get(ctx?.stackUid);
  return !!sp && !sp.ability && staticsOf(game, sp.controller).some((s) => s.spellLifelink && new RegExp(`\\b${s.spellLifelink}\\b`).test(game.card(sp.card)?.type || ''));
}
export function dealDamage(game, srcObj, t, n, ctx) {
  const { controller } = ctx || {};
  // Jaya, Venerated Firemage: a red spell or permanent of yours deals 1 more (the spell is its own source)
  const red = srcObj || (ctx?.source && game.objects.get(ctx.source));
  if (red) n = redPlus(game, red, srcObj ? srcObj.controller : controller, n);
  if (n <= 0) return null;
  if (srcObj && pacified(game, srcObj)) return `${game.cardName(srcObj)}'s damage is prevented`;
  { const key = isPlayerId(game, t) ? t : objOf(game, t)?.uid; const used = key ? useShield(game, key, n) : 0; n -= used; if (used && n <= 0) return `${used} damage to ${isPlayerId(game, t) ? pl(game, t)?.name : game.cardName(objOf(game, t))} is prevented`; }
  if (srcObj?.zone === 'battlefield' && characteristics(game, srcObj).creature) n *= 2 ** staticsOf(game, srcObj.controller).filter((s) => s.doubleCreatureDamage || (s.doubleDamageFrom && matches(game, s.doubleDamageFrom, srcObj, { controller: srcObj.controller, source: s.source }))).length; // Gratuitous Violence
  // "Prevent all noncombat damage that would be dealt to you and other permanents you control." (The Wanderer;
  // this path is noncombat damage only: combat.js deals its own)
  const sheltered = (pid, uid) => staticsOf(game, pid).some((s) => s.preventNoncombatToYou && s.source !== uid);
  const lifelink = (srcObj && srcObj.zone === 'battlefield' && hasKeyword(game, srcObj, 'lifelink')) || (!srcObj && spellLifelink(game, ctx));
  const deathtouch = srcObj && srcObj.zone === 'battlefield' && hasKeyword(game, srcObj, 'deathtouch');
  let said;
  if (isPlayerId(game, t)) {
    const p = pl(game, t);
    if (!p) return null;
    if (sheltered(p.id, null)) return `${n} damage to ${p.name} is prevented`;
    if (playerShielded(game, p.id, n)) return `${n} damage to ${p.name} is prevented`;
    n = cappedDamage(game, p.id, n);
    if (srcObj && srcObj.zone === 'battlefield' && hasKeyword(game, srcObj, 'infect')) { // infect: poison counters instead of life loss
      p.poison = (p.poison || 0) + n;
      noteDamage(game, srcObj.controller, p.id, srcObj, n, ctx);
      noteDealt(game, srcObj, n);
      noteHit(game, srcObj, { player: p.id });
      return `${n} damage to ${p.name} as poison counters (infect: ${p.poison})`;
    }
    noteDamage(game, srcObj?.controller ?? controller, p.id, srcObj, n, ctx);
    n = lifeFloored(game, p.id, n, p.life);
    p.life -= n;
    p.damageThisTurn = (p.damageThisTurn || 0) + n;
    noteDealt(game, srcObj, n);
    noteHit(game, srcObj, { player: p.id });
    record(game, { type: 'playerDamaged', by: srcObj?.controller ?? controller, player: p.id, n }); // "Whenever a source you control deals 5 or more damage to a player" (effects-lanec.js)
    said = `${n} damage to ${p.name} (${p.life})`;
  } else {
    const o = objOf(game, t);
    if (!o || o.zone !== 'battlefield') return null;
    if ((scriptOf0(game, o)?.static || []).some((s) => s.preventDamageToSelf === 'yourTurn' && game.turn?.active === o.controller)) return `${game.cardName(o)}'s damage is prevented`;
    if (o.temp?.shield) return `${game.cardName(o)}'s damage is prevented`;
    { const by = srcObj || (ctx?.source && game.objects.get(ctx.source)); const prot = by && protectedFrom(game, o, by); if (prot) return `${game.cardName(o)} has protection from ${prot}: the damage is prevented`; }
    if (sheltered(o.controller, o.uid)) return `damage to ${game.cardName(o)} is prevented`;
    if (o.pacified?.both && pacified(game, o)) return `damage to ${game.cardName(o)} is prevented`; // Dovin, Hand of Control
    if (shieldStops(game, o)) return `a shield counter came off ${game.cardName(o)} instead of ${n} damage`;
    n = altisaurCap(game, o, n); // Temple Altisaur
    // "If damage would be dealt to this creature, prevent that damage. Remove a +1/+1 counter from this creature." (Phantom Centaur)
    if (scriptOf0(game, o)?.phantom) { if (o.counters?.['+1/+1'] > 0) { o.counters['+1/+1'] -= 1; if (!o.counters['+1/+1']) delete o.counters['+1/+1']; } return `damage to ${game.cardName(o)} is prevented, and a +1/+1 counter comes off it`; }
    const c = characteristics(game, o);
    if (/\bPlaneswalker\b/.test(c.type)) n = cappedDamage(game, o.controller, n);
    if (/\bPlaneswalker\b/.test(c.type) && !c.creature) {
      o.counters.loyalty = Math.max(0, (o.counters.loyalty || 0) - n);
      o.loyaltySet = true;
    } else if (/\bBattle\b/.test(c.type) && !c.creature) { // damage to a battle takes off defence counters
      o.counters.defense = Math.max(0, (o.counters.defense || 0) - n);
      o.defenseSet = true;
    } else if (srcObj && srcObj.zone === 'battlefield' && (hasKeyword(game, srcObj, 'wither') || hasKeyword(game, srcObj, 'infect'))) {
      o.counters['-1/-1'] = (o.counters['-1/-1'] || 0) + n; // wither: -1/-1 counters instead of damage
      if (deathtouch) o.deathtouched = true;
    } else {
      o.damage = (o.damage || 0) + n;
      if (deathtouch) o.deathtouched = true;
    }
    if (game.turn) { const rec = ((game.turn.dmgBy ||= {})[o.uid] ||= {}); const k = srcObj?.controller ?? controller; if (k) rec[k] = (rec[k] || 0) + n; } // Grothama: damage dealt to it this turn, by whose sources
    if (n > 0 && c.creature) record(game, { type: 'dealtDamage', uid: o.uid, n, source: srcObj?.uid ?? null }); // Enrage (triggers-more.js)
    if (n > 0 && c.creature && srcObj && game.turn) { const l = ((game.turn.damagedBy ||= {})[o.uid] ||= []); if (!l.includes(srcObj.uid)) l.push(srcObj.uid); } // Sengir Vampire
    said = `${n} damage to ${game.cardName(o)}`;
    if (n > 0) noteHurt(game, o, srcObj, controller);
    noteDealt(game, srcObj, n);
    if (/\bPlaneswalker\b/.test(c.type)) noteHit(game, srcObj, { perm: o.uid });
    // "Whenever this creature deals damage to a Goblin or Orc, destroy that creature." (East-Mark Cavalier)
    const dd = srcObj && (scriptOf0(game, srcObj)?.static || []).find((s) => s.damageDestroys);
    if (dd && new RegExp(`\\b(?:${dd.damageDestroys})\\b`).test(c.type)) o.deathtouched = true;
  }
  if (lifelink) { const me = pl(game, controller); if (me) { me.life += lifeGained(game, me.id, n); said += `, ${me.name} gains ${n} (lifelink)`; } }
  return said;
}

// Scry / surveil: a look at the top N that the resolving spell waits on.
function look(game, ctx, n, reason, opts = {}) {
  const p = pl(game, ctx.controller);
  if (!p) return null;
  const past = reason === 'scry' ? 'scried' : reason === 'arrange' ? 'put the top cards back' : 'surveilled';
  if (ctx.answer) { if (reason === 'scry') record(game, { type: 'scry', pid: p.id, n }); return `${p.name} ${past} ${n}`; } // "Whenever you scry" (Celeborn)
  const uids = zoneList(game, 'library', p.id).slice(0, n);
  if (!uids.length) return null;
  p.peek = { uids, from: 'library', of: p.id, reason, resume: ctx.stackUid, ...(opts.mayShuffle && { mayShuffle: true }) };
  game.emit('peek', { pid: p.id, of: p.id, from: 'library', n: uids.length, text: `${p.name} ${reason === 'scry' ? 'scries' : reason === 'arrange' ? 'looks at the top' : 'surveils'} ${uids.length}.` }, { by: null, manual: false });
  return { waitPeek: true };
}

// Players in turn pick N of their own things (discard, sacrifice): one ask at a time, the rest
// carried on the resolving object. A player with N or fewer picks nothing: all of them go.
// "You may sacrifice a land. If you do, …": the cost was paid, so the effects marked ifMarked run
function markPaid(game, ctx, eff) {
  const r = eff?.mark && game.objects.get(ctx.stackUid)?.resolving;
  if (r) (r.marks ||= {})[eff.mark] = true;
}
function eachPlayerPicks(game, ctx, pids, n, { options, prompt, apply, optional = false }) {
  const r = game.objects.get(ctx.stackUid)?.resolving;
  const key = r ? `${r.part}:${r.eff}` : '-';
  const st = r ? ((r.each ||= {})[key] ||= { done: [], said: [] }) : { done: [], said: [] };
  // kept by player, not by place in the list: someone may leave the game while another is choosing
  if (ctx.answer && pids.includes(st.asked)) {
    const opts = options(st.asked);
    st.said.push(apply(st.asked, [].concat(ctx.answer).filter((u) => opts.includes(u)).slice(0, n), false));
    st.done.push(st.asked);
  }
  st.asked = null;
  for (const pid of pids) {
    if (st.done.includes(pid)) continue;
    st.done.push(pid);
    if (!pl(game, pid)) continue;
    const opts = options(pid);
    const k = Math.min(n, opts.length);
    if (!k) continue;
    if (opts.length <= k && !optional) { st.said.push(apply(pid, [...opts], true)); continue; }
    // optional: "You may sacrifice a land. If you do, …" (choosing none pays nothing)
    st.done.pop(); st.asked = pid;
    return { wait: { pid, kind: 'resolve', prompt: prompt(k) + (optional ? ' (or choose none)' : ''), options: opts.map((u) => ({ value: u, label: game.cardName(game.objects.get(u)), card: game.objects.get(u).card })), min: optional ? 0 : k, max: k } };
  }
  if (r?.each) delete r.each[key];
  return st.said.filter(Boolean).join(', ') || null;
}

// "You gain N life for each …": returns ', X gained N life (L)' for the log, or ''.
function gainLifeFor(game, pid, n) {
  const p = pl(game, pid);
  if (!p || n <= 0) return '';
  n = lifeGained(game, pid, n);
  p.life += n;
  return `, ${p.name} gained ${n} life (${p.life})`;
}

const RING_TEXT = [
  'Your Ring-bearer is legendary and can\'t be blocked by creatures with greater power.',
  'Whenever your Ring-bearer attacks, draw a card, then discard a card.',
  "Whenever your Ring-bearer becomes blocked by a creature, that creature's controller sacrifices it at end of combat.",
  'Whenever your Ring-bearer deals combat damage to a player, each opponent loses 3 life.',
];

const restrict = (p, c, only) => { const r = (p.manaOnly ||= []).find((x) => x.c === c && x.only.join() === only.join()); if (r) r.n += 1; else p.manaOnly.push({ c, n: 1, only }); };
export const EFFECTS = {
  // "Target opponent reveals their hand. You choose a nonland card from it. That player discards that
  // card." { handPick: { cards, min?, max?, look?, then? }, to }: each player's hand is shown (revealed
  // to the table, or with `look` only to the controller), the controller picks from the cards that fit
  // (the rest of the hand shows greyed), and those are discarded (`then: 'exile'`: exiled).
  handPick(game, ctx, spec, eff) {
    const pids = who(game, ctx, eff.to || 'target').filter((t) => isPlayerId(game, t));
    const r = game.objects.get(ctx.stackUid)?.resolving;
    const key = r ? `${r.part}:${r.eff}` : '-';
    const st = r ? ((r.each ||= {})[key] ||= { i: 0, said: [] }) : { i: 0, said: [] };
    const words = handCardWords(spec.cards);
    const fits = (pid) => zoneList(game, 'hand', pid).filter((u) => handCardFits(game, game.objects.get(u), spec.cards));
    const exile = spec.then === 'exile' || spec.then === 'exileUntil';
    const src = game.objects.get(ctx.source);
    const until = spec.then === 'exileUntil';
    const apply = (pid, picked) => {
      // "until this creature leaves the battlefield": if it already has, nothing is exiled
      if (until && src?.zone !== 'battlefield') return `${game.cardName(src) || ctx.name} has left the battlefield: nothing is exiled`;
      const names = picked.map((u) => game.cardName(game.objects.get(u)) || 'a card');
      for (const u of picked) {
        const { obj } = moveObject(game, game.objects.get(u), exile ? 'exile' : 'graveyard', { by: exile ? null : pid, quiet: true });
        if (until && obj) Object.assign(obj, { exiledUntil: src.uid, exiledReturn: 'hand' });
      }
      if (picked.length && !exile) (game.trig ||= []).push({ type: 'discards', pid, n: picked.length });
      return picked.length ? `${game.playerName(pid)} ${exile ? 'had' : 'discarded'} ${names.join(', ')}${exile ? ` exiled${until ? ` until ${game.cardName(src)} leaves the battlefield` : ''}` : ''}` : `${game.playerName(ctx.controller)} chose nothing from ${game.playerName(pid)}'s hand`;
    };
    if (ctx.answer && st.i < pids.length) {
      const ok = fits(pids[st.i]);
      st.said.push(apply(pids[st.i], [].concat(ctx.answer).filter((u) => ok.includes(u)).slice(0, spec.max ?? 1)));
      st.i++;
    }
    const me = pl(game, ctx.controller);
    for (; st.i < pids.length; st.i++) {
      const pid = pids[st.i];
      const t = pl(game, pid);
      if (!t) continue;
      const hand = zoneList(game, 'hand', pid);
      // Revealed: everyone else gets the look at it (the table's own look-at-a-hand panel); looked
      // at: only the controller, whose pick shows the whole hand anyway.
      const lookers = spec.look ? [] : game.players.filter((x) => x.id !== pid && x.id !== ctx.controller && !x.lost);
      for (const x of lookers) if (hand.length) x.peek = { uids: [...hand], from: 'hand', of: pid, reason: ctx.name };
      const names = hand.map((u) => game.cardName(game.objects.get(u)));
      if (spec.look) game.emit('peek', { pid: ctx.controller, of: pid, from: 'hand', text: `${game.playerName(ctx.controller)} looks at ${t.name}'s hand (${ctx.name}).` }, { by: null, manual: false });
      else game.emit('revealHand', { pid, cards: hand.map((u) => game.objects.get(u).card), text: hand.length ? `${t.name} revealed their hand (${ctx.name}): ${names.join(', ')}.` : `${t.name} revealed an empty hand (${ctx.name}).` }, { by: null, manual: false });
      const ok = fits(pid);
      const max = Math.min(spec.max ?? 1, ok.length);
      if (!max || !me) { st.said.push(`${t.name} had no ${words} to choose`); continue; }
      const min = Math.min(spec.min ?? 1, max);
      return { wait: { pid: ctx.controller, kind: 'resolve',
        prompt: `${ctx.name}: choose ${max === 1 ? `a ${words}` : `${min < max ? `up to ${max}` : max} ${words}s`} from ${t.name}'s hand${exile ? ' to exile' : ' for them to discard'}`,
        options: hand.map((u) => { const o = game.objects.get(u); return { value: u, label: game.cardName(o), card: o.card, ...(!ok.includes(u) && { disabled: true }) }; }), min, max } };
    }
    if (r?.each) delete r.each[key];
    return st.said.filter(Boolean).join(', ') || null;
  },
  // Counter target spell: it leaves the stack for its owner's graveyard (a copy ceases to exist; a
  // flashback spell is exiled). A spell that can't be countered stays. An ability just goes.
  counter(game, ctx, _v, eff) {
    const out = [];
    // `to: 'eventSpell'`: the spell a cast trigger is about (Jace, Unraveler of Secrets' emblem)
    for (const uid of eff?.to === 'eventSpell' ? [ctx.event?.uid].filter(Boolean) : _v === 'target1' || _v === 'target2' ? who(game, ctx, _v) : ctx.targets) { // target1/2: a two-target part (Sokka's Haiku)
      const t = game.objects.get(uid);
      if (!t || t.zone !== 'stack') continue;
      const name = t.faceDown ? 'a face-down spell' : game.cardName(t);
      if (!t.ability && (scriptFor(game, t)?.uncounterable || spellUncounterable(game, t))) { out.push(`${name} can't be countered`); continue; } // spellUncounterable: Rhythm of the Wild (abilities.js)
      if (!t.ability && game.turn?.creaturesUncounterable?.[t.controller] && characteristics(game, t).creature) { out.push(`${name} can't be countered this turn`); continue; } // Domri, Anarch of Bolas
      if (t.ability) { removeObject(game, t); out.push(`countered ${name}'s ability`); continue; }
      noteCountered(game, ctx, t, scriptFor(game, t));
      record(game, { type: 'spellCountered', pid: ctx.controller, uid: t.uid });
      const { obj } = moveObject(game, t, t.flashback || eff?.exile ? 'exile' : 'graveyard', { by: null, quiet: true });
      game.emit('countered', { uid: t.uid, newUid: obj?.uid ?? null, card: t.faceDown ? undefined : t.card, by: ctx.controller,
        text: `${game.playerName(t.controller)}'s ${name} was countered by ${ctx.name}${obj ? ` and went to ${t.flashback || eff?.exile ? 'exile' : `${game.playerName(t.owner)}'s graveyard`}` : ' (a copy: it ceases to exist)'}.` }, { by: null, manual: false });
      out.push(`countered ${name}`);
    }
    return out.join(', ') || null;
  },
  damage(game, ctx, n, eff) {
    const src = game.objects.get(ctx.source);
    return who(game, ctx, eff.to).map((t) => dealDamage(game, src?.zone === 'battlefield' ? src : null, t, n, ctx)).filter(Boolean).join(', ') || null;
  },
  // "Each Dragon you control deals damage equal to its power to target player" (Sarkhan the Mad), "each
  // Dragon you control deals 1 damage to that creature" (Sarkhan the Masterless): every permanent the
  // filter matches is a source of its own. { eachDeals: { filter, n? (else its power) }, to }
  eachDeals(game, ctx, spec, eff) {
    const srcs = game.zones.battlefield.map((u) => game.objects.get(u)).filter((o) => isCreature(game, o) && matches(game, spec.filter, o, { controller: ctx.controller, source: ctx.source }));
    if (!srcs.length) return 'nothing to deal the damage';
    const out = [];
    for (const t of who(game, ctx, eff.to)) for (const o of srcs) {
      const n = spec.n ?? Math.max(0, characteristics(game, o).power || 0);
      if (n > 0) out.push(dealDamage(game, o, t, n, ctx));
    }
    return out.filter(Boolean).join(', ') || null;
  },
  // "you may return it to your hand": the card a cardToYourGraveyard trigger is about { eventCardToHand: true }
  eventCardToHand(game, ctx) {
    const o = game.objects.get(ctx.event?.newUid ?? ctx.event?.uid);
    if (!o || o.zone !== 'graveyard') return null;
    const name = game.cardName(o);
    moveObject(game, o, 'hand', { by: ctx.controller, quiet: true });
    return `${name} returned to ${game.playerName(o.owner)}'s hand`;
  },
  // "Prevent all damage that would be dealt to him this turn" (Gideon): { shieldSelf: true } (to: 'self')
  shieldSelf(game, ctx, _v, eff) {
    const o = objOf(game, who(game, ctx, eff.to || 'self')[0]);
    if (!o || o.zone !== 'battlefield') return null;
    o.temp = { ...o.temp, shield: true };
    return `all damage that would be dealt to ${game.cardName(o)} this turn will be prevented`;
  },
  // "Until your next turn, prevent all damage target permanent would deal" (Gideon of the Trials): { pacify: true }
  pacify(game, ctx, _v, eff) {
    const out = [];
    for (const t of who(game, ctx, eff.to || 'target')) {
      const o = objOf(game, t);
      if (!o || o.zone !== 'battlefield') continue;
      o.pacified = { pid: ctx.controller, after: game.turn?.number ?? 0 };
      out.push(`${game.cardName(o)} deals no damage until ${game.playerName(ctx.controller)}'s next turn`);
    }
    return out.join('; ') || null;
  },
  // "It doesn't untap during its controller's next untap step" (Tamiyo): { skipNextUntap: true }
  skipNextUntap(game, ctx, _v, eff) {
    const out = [];
    for (const t of who(game, ctx, eff.to || 'target')) { const o = objOf(game, t); if (o?.zone === 'battlefield') { o.skipNextUntap = true; out.push(`${game.cardName(o)} won't untap next time`); } }
    return out.join('; ') || null;
  },
  // "During target opponent's next turn, creatures that player controls attack ~ if able" (Gideon Jura): { lure: true }
  lure(game, ctx, _v, eff) {
    const out = [];
    for (const t of who(game, ctx, eff.to || 'target')) {
      // a creature: "Up to one target creature an opponent controls attacks Gideon during its controller's next turn if able"
      const c = !isPlayerId(game, t) ? objOf(game, t) : null;
      if (c) { if (c.zone !== 'battlefield') continue; const q = pl(game, c.controller); if (!q) continue; q.lure = { uid: ctx.source, after: game.turn?.number ?? 0, only: [c.uid] }; out.push(`${game.cardName(c)} must attack ${ctx.name} during its controller's next turn`); continue; }
      const p = pl(game, t);
      if (!p) continue;
      p.lure = { uid: ctx.source, after: game.turn?.number ?? 0 };
      out.push(`${p.name}'s creatures must attack ${ctx.name} during their next turn`);
    }
    return out.join('; ') || null;
  },
  // "Look at the top card of your library. If it's a land card or a creature card with mana value less
  // than or equal to the number of loyalty counters on ~, you may put that card onto the battlefield."
  // (Nissa, Steward of Elements): { topMayPut: { land: true, creatureMvLeLoyalty: true } }
  topMayPut(game, ctx, spec) {
    const p = pl(game, ctx.controller);
    const top = p && zoneList(game, 'library', p.id)[0];
    if (!top) return 'the library is empty';
    const o = game.objects.get(top);
    const type = game.card(o.card)?.type || '';
    const loyalty = game.objects.get(ctx.source)?.counters?.loyalty ?? 0;
    const ok = (spec.land && /\bLand\b/.test(type)) || (spec.creatureMvLeLoyalty && /\bCreature\b/.test(type) && manaValueOf(game, o) <= loyalty);
    if (!ok) return `${p.name} looked at the top card of their library and left it there`;
    if (!ctx.answer) return { wait: { pid: p.id, kind: 'resolve', private: true, prompt: `${ctx.name}: put ${game.cardName(o)} onto the battlefield?`, options: [{ value: 'yes', label: `Put ${game.cardName(o)} onto the battlefield` }, { value: 'no', label: 'Leave it on top' }], min: 1, max: 1, cards: [o.card] } };
    if (String([].concat(ctx.answer)[0]) !== 'yes') return `${p.name} left the top card of their library there`;
    const name = game.cardName(o);
    moveObject(game, o, 'battlefield', { by: p.id, quiet: true });
    return `${p.name} put ${name} onto the battlefield`;
  },
  // "Target creature's controller sacrifices it" (Sarkhan the Mad): { sacrificeIt: true, to: 'target' }
  sacrificeIt(game, ctx, _v, eff) {
    const out = [];
    for (const t of who(game, ctx, eff.to || 'target')) {
      const o = objOf(game, t);
      if (!o || o.zone !== 'battlefield') continue;
      moveObject(game, o, 'graveyard', { by: o.controller, quiet: true, sacrifice: true });
      out.push(`${game.playerName(o.controller)} sacrificed ${game.cardName(o)}`);
    }
    return out.join('; ') || null;
  },
  // Sarkhan the Mad's 0: "Reveal the top card of your library and put it into your hand. ~ deals damage to
  // himself equal to that card's mana value." { topToHandSelfDamage: true }
  topToHandSelfDamage(game, ctx) {
    const p = pl(game, ctx.controller);
    const top = p && zoneList(game, 'library', p.id)[0];
    if (!top) return 'the library is empty';
    const card = game.objects.get(top);
    const mv = manaValueOf(game, card);
    const name = game.cardName(card);
    moveObject(game, card, 'hand', { by: p.id, quiet: true });
    const src = game.objects.get(ctx.source);
    const hit = src?.zone === 'battlefield' && mv > 0 ? dealDamage(game, src, src.uid, mv, ctx) : null;
    return `${p.name} revealed ${name} (mana value ${mv}) and put it into their hand${hit ? `; ${hit}` : ''}`;
  },
  // "deals 3 damage divided as you choose among one, two, or three targets" (Inferno Titan): split evenly,
  // the rest to the targets chosen first (3 among two: 2 to the first, 1 to the second)
  damageDivided(game, ctx, n) {
    const src = game.objects.get(ctx.source);
    const ts = (ctx.targets || []).filter((t) => t != null);
    const base = Math.floor(n / Math.max(1, ts.length)), extra = n - base * ts.length;
    return ts.map((t, i) => dealDamage(game, src?.zone === 'battlefield' ? src : null, t, base + (i < extra ? 1 : 0), ctx)).filter(Boolean).join(', ') || null;
  },
  // Steel Hellkite: "Destroy each nonland permanent with mana value X whose controller was dealt combat
  // damage by this creature this turn"
  destroyHitBy(game, ctx, n) {
    const src = game.objects.get(ctx.source);
    const hit = src && src.hitTurn === game.turn?.number ? src.hitPlayers || [] : [];
    const list = game.zones.battlefield.map((u) => game.objects.get(u)).filter((o) => hit.includes(o.controller) && !/\bLand\b/.test(characteristics(game, o).type) && manaValueOf(game, o) === n).map((o) => o.uid);
    if (!hit.length) return `${ctx.name}: it dealt no combat damage to a player this turn`;
    return EFFECTS.destroy(game, { ...ctx, targets: list }, null, { to: 'target' }) || `nothing with mana value ${n} to destroy`;
  },
  // "Double the number of each kind of counter on each …" (Ultimate Spider-Man): { doubleCounters: '<filter>' }
  // With `to` (and `doubleCounters: true`): on those permanents ("double the number of +1/+1 counters on
  // target creature", Primordial Hydra on itself). `kind` keeps it to one kind of counter.
  doubleCounters(game, ctx, filter, eff = {}) {
    let n = 0;
    const aimed = eff.to || (filter === true && 'target');
    const only = aimed ? new Set(who(game, ctx, aimed).map((t) => objOf(game, t)?.uid).filter(Boolean)) : null;
    for (const u of game.zones.battlefield) {
      const o = game.objects.get(u);
      if (!o.counters || (only ? !only.has(u) : !matches(game, filter, o, { controller: ctx.controller, source: ctx.source }))) continue;
      for (const k of Object.keys(o.counters)) if (o.counters[k] > 0 && (!eff.kind || eff.kind === k)) { o.counters[k] *= 2; n++; }
    }
    return n ? `doubled the counters on ${n === 1 ? 'one permanent' : 'its permanents'}` : 'no counters to double';
  },
  // "Double target creature's power and toughness until end of turn" (rule 701.10e: it gets +X/+X, X its
  // power and toughness; a negative power gets −X): { doublePT: { toughness: bool, times: n } }, `to`.
  doublePT(game, ctx, spec, eff) {
    const sp = spec && typeof spec === 'object' ? spec : {};
    const list = who(game, ctx, eff.to).map((t) => objOf(game, t)).filter((o) => o?.zone === 'battlefield' && isCreature(game, o));
    for (const o of list) for (let i = 0; i < (sp.times || 1); i++) {
      const c = characteristics(game, o);
      (o.temp.pump ||= []).push([c.power || 0, sp.toughness ? c.toughness || 0 : 0]);
    }
    const what = sp.toughness ? 'power and toughness' : 'power';
    return list.length ? `${list.map((o) => game.cardName(o)).join(', ')} ${list.length === 1 ? 'has its' : 'have their'} ${what} doubled${sp.times > 1 ? ` ${sp.times} times` : ''} until end of turn` : null;
  },
  // "Transform ~" (a double-faced card's activated ability): it turns to its other face, staying the same object
  // "Roll a d20": everyone sees the roll (the table animates it); the next effects read it as
  // { forEach: 'lastRoll' } ("a number of Treasure tokens equal to the result").
  rollDie(game, ctx, sides) {
    const n = Math.max(2, Number(sides) || 20);
    let result = 1 + Math.floor(rand() * n);
    // Barbarian Class: "If you would roll one or more dice, instead roll that many dice plus one and ignore the lowest roll."
    if (staticsOf(game, ctx.controller).some((s) => s.rollExtraDie)) result = Math.max(result, 1 + Math.floor(rand() * n));
    game.lastRoll = { pid: ctx.controller, result };
    const who = game.playerName(ctx.controller);
    game.emit('roll', { pid: ctx.controller, sides: n, results: [result], add: 0, text: `${who} rolled a d${n} for ${ctx.name}: ${result}.` }, { by: null, manual: false });
    record(game, { type: 'dieRolled', pid: ctx.controller, sides: n, natural: result, first: true }); // "Whenever you roll a die's highest natural result", "Whenever you roll one or more dice" (effects-lanec.js)
    return `rolled ${result}`;
  },
  transformSelf(game, ctx) {
    const o = game.objects.get(ctx.source);
    if (!o || o.zone !== 'battlefield' || (game.card(o.card)?.faces?.length || 0) < 2) return null;
    o.face = o.face ? 0 : 1;
    game.emit('transform', { uid: o.uid, face: o.face, text: `${ctx.name} transformed into ${game.cardName(o)}.` }, { by: null, manual: false });
    return `transformed into ${game.cardName(o)}`;
  },
  // Destroy: to the graveyard, unless indestructible.
  // "If that creature would die this turn, exile it instead" (zones.js moveObject reads the mark)
  // Hideaway's second half: "You may play the exiled card without paying its mana cost if …": the card
  // turns face up for its owner and may be played free this turn (the condition is checked as it resolves).
  playHidden(game, ctx, v) {
    const src = game.objects.get(ctx.source);
    const o = src?.hideaway && game.objects.get(src.hideaway);
    if (!o || o.zone !== 'exile') return `${ctx.name}: no exiled card`;
    if (v?.if && !checkIf(game, v.if, ctx)) return `${ctx.name}: the condition isn't met`;
    o.playableBy = { pid: ctx.controller, turn: game.turn?.number, free: true };
    return `${game.playerName(ctx.controller)} may play ${game.cardName(o)} free this turn`;
  },
  // "You get an emblem with …": a static ability for the rest of the game, kept on the player
  // (or a triggered one: { triggers }); "Target opponent gets an emblem with …" (to: 'target')
  emblem(game, ctx, v, eff) {
    const so = game.objects.get(ctx.source);
    const from = ctx.name || (so ? game.cardName(so) : 'an ability');
    for (const pid of eff?.to ? who(game, ctx, eff.to) : [ctx.controller]) {
      const p = pl(game, pid);
      if (!p) continue;
      // `untilYourTurn`: not an emblem but an effect that lasts until your next turn (shown with the emblems)
      (p.emblems ||= []).push({ from, text: v.text, ...(so?.card && { src: so.card }), ...(v.untilYourTurn && { untilYourTurn: true, untilPid: ctx.controller }), ...(v.untilEot && { untilEot: true }), ...(v.tag && { tag: v.tag }), ...(v.static && { static: v.static }), ...(v.triggers && { triggers: v.triggers, card: so?.card ?? ctx.card ?? null }) });
      game.emit('emblem', { pid: p.id, text: v.untilYourTurn ? `${from}: ${v.text}` : `${p.name} gets an emblem from ${from}: "${v.text}"` }, { by: null, manual: false });
    }
  },
  // a defeated Siege's trigger: exile it from the graveyard, then its controller may cast its back face free
  // Plaguecrafter: "Each player who can't discards a card." (those who sacrificed nothing just before)
  // Venture into the dungeon (dungeons.js): a dungeon or a next room to choose, then the room's ability triggers.
  venture(game, ctx) { return ventureStep(game, ctx.controller, ctx.answer, ctx.name); },
  // "You take the initiative": you have it, and you venture into Undercity (a room asked: the resume
  // carries the answer, and the initiative isn't taken twice)
  initiative(game, ctx) {
    if (ctx.answer == null && !takeInitiative(game, ctx.controller)) return null;
    const r = ventureStep(game, ctx.controller, ctx.answer, ctx.name, { undercity: true });
    return r?.wait ? r : `${game.playerName(ctx.controller)} took the initiative${r ? ` (${r.replace(`${game.playerName(ctx.controller)} `, '')})` : ''}`;
  },
  // "Until your next turn, target creature can't attack" / "gets -4/-0": kept on the creature, cleared as
  // your next turn begins (turns.js) and read by combat.js and layers.js.
  untilYourTurn(game, ctx, spec, eff) {
    const list = who(game, ctx, eff.to).map((t) => objOf(game, t)).filter((o) => o?.zone === 'battlefield');
    const from = sourceName(game, ctx);
    for (const o of list) (o.untilTurn ||= []).push({ pid: ctx.controller, ...spec, ...(from && { from, fromUid: ctx.source }) });
    const what = spec.cantAttack ? "can't attack" : spec.tripleToOpponents ? 'deals triple combat damage to opponents' : spec.pump ? `gets ${spec.pump[0] >= 0 ? '+' : ''}${spec.pump[0]}/${spec.pump[1] >= 0 ? '+' : ''}${spec.pump[1]}` : 'is affected';
    return list.length ? `${list.map((o) => game.cardName(o)).join(', ')} ${what} until ${game.playerName(ctx.controller)}'s next turn` : null;
  },
  // "This artifact becomes a copy of target artifact, creature, enchantment, or land until end of turn"
  // (Mirage Mirror): { becomeCopy: { until: 'eot' | 'yourTurn' | null, keywords, notLegendary, pt }, to
  // (what changes, 'self' by default), of (what it copies, 'target' by default; 'target2' for a second target) }.
  becomeCopy(game, ctx, spec, eff) {
    const src = objOf(game, who(game, ctx, eff.of || 'target').find((t) => !isPlayerId(game, t)));
    if (!src || !['battlefield', 'graveyard', 'exile'].includes(src.zone)) return null;
    const out = who(game, ctx, eff.to || 'self').map((t) => objOf(game, t)).filter((o) => o?.zone === 'battlefield' && o.uid !== src.uid)
      .map((o) => becomeCopy(game, o, src, spec && typeof spec === 'object' ? spec : {}, ctx.controller));
    return out.join(', ') || null;
  },
  // Mad Wizard's Lair: "Draw three cards and reveal them. You may cast one of them without paying its mana cost."
  drawCastOneFree(game, ctx, n) {
    const p = pl(game, ctx.controller);
    if (!p) return null;
    const before = new Set(zoneList(game, 'hand', p.id));
    drawCards(game, p.id, n, { by: null });
    const got = zoneList(game, 'hand', p.id).filter((u) => !before.has(u)); // a card in a new zone is a new object
    if (got.length) game.emit('reveal', { pid: p.id, text: `${p.name} revealed ${got.map((u) => game.cardName(game.objects.get(u))).join(', ')}.` }, { by: null, manual: false });
    const free = got.length ? EFFECTS.castFromHandFree(game, ctx, { only: got }) : null;
    return `${p.name} drew ${n === 1 ? 'a card' : `${n} cards`}${free ? ` and ${free.replace(`${p.name} `, '')}` : ''}`;
  },
  // Sandfall Cell: "Each player loses N life unless they sacrifice …": the ones who didn't, after a sacrificeEach.
  loseIfNoSacrifice(game, ctx, n) {
    const by = game.objects.get(ctx.stackUid)?.sacrificedBy || [];
    const pids = game.players.filter((x) => !x.lost && !by.includes(x.id)).map((x) => x.id);
    for (const pid of pids) { const q = pl(game, pid); q.life -= n; q.lostLifeThisTurn = true; }
    return pids.length ? `${pids.map((pid) => game.playerName(pid)).join(', ')} lost ${n} life` : null;
  },
  discardIfNoSacrifice(game, ctx, n, eff) {
    const by = game.objects.get(ctx.stackUid)?.sacrificedBy || [];
    const pids = game.players.filter((x) => !x.lost && !by.includes(x.id)).map((x) => x.id);
    if (!pids.length) return null;
    return EFFECTS.discard(game, ctx, n, { ...eff, discard: n, to: `pids:${pids.join(',')}` });
  },
  // Rishkar's Expertise: "You may cast a spell with mana value 5 or less from your hand without paying
  // its mana cost." Asked as the spell finishes (a choice of card, and target when it has one); cast free.
  castFromHandFree(game, ctx, spec) {
    const p = pl(game, ctx.controller);
    if (!p) return null;
    const options = [], faces = {};
    // `fromTarget`: the targeted card in a graveyard instead (Goblin Dark-Dwellers), exiled after if `exileAfter`
    // `only`: just these cards in hand (Mad Wizard's Lair: one of the three just drawn)
    // `zones` + `legendary`: "a legendary spell from your hand, from your graveyard, or from among cards you own in exile" (Kaya the Inexorable's emblem)
    // `opponents`: from among face-up cards your opponents own in exile (Ashiok, Nightmare Muse −7)
    // `colors`/`kinds`: "red instant and/or sorcery cards" (Chandra Ablaze −7); `count`: how many in all (asked again after each)
    const ownerOk = (x) => (spec.anyOwner ? true : spec.opponents ? x.owner !== p.id : x.owner === p.id); // anyOwner: Rod of Absorption
    const pool = spec.fromTarget ? (ctx.targets || []).filter((u) => game.objects.get(u)?.zone === 'graveyard')
      : spec.zones ? spec.zones.flatMap((z) => (z === 'exile' ? (game.zones.exile || []).filter((u) => { const x = game.objects.get(u); return x && ownerOk(x) && !x.faceDown && x.card; }) : zoneList(game, z, p.id)))
        : zoneList(game, 'hand', p.id).filter((u) => !spec.only || spec.only.includes(u));
    if (spec.only && spec.zones) pool.splice(0, pool.length, ...pool.filter((u) => spec.only.includes(u))); // discover: just the card it found
    for (const uid of pool) {
      const o = game.objects.get(uid);
      if (spec.colors && !(game.card(o.card)?.colors || []).some((c) => spec.colors.includes(c))) continue;
      const f = castFaces(game.card(o.card)).find((x) => !/\bLand\b/.test(x.type || '') && (!spec.kinds || spec.kinds.some((k) => new RegExp(`\\b${k}\\b`).test(x.type || ''))) && (!spec.legendary || /\bLegendary\b/.test(x.type || '')) && (spec.mvLe == null || manaValueOf(game, { ...o, face: x.face }) <= spec.mvLe));
      if (!f) continue;
      faces[uid] = f.face;
      const script = scriptFor(game, o, f.face);
      if (script?.modes) continue; // modes: cast by hand
      const parts = targetedParts(script);
      if (parts.length > 1 || parts[0]?.target2) continue;
      const where = spec.zones && o.zone !== 'hand' ? ` from ${o.zone === 'graveyard' ? 'your graveyard' : 'exile'}` : '';
      if (!parts.length) { options.push({ value: uid, label: `Cast ${f.name}${where} free`, card: o.card }); continue; }
      const [min, max] = targetCount(parts[0]);
      if (min !== 1 || max !== 1) continue;
      for (const t of legalTargets(game, { ...o, zone: 'stack', face: f.face, controller: p.id }, parts[0], p.id)) options.push({ value: `${uid}|${t}`, label: `Cast ${f.name}${where} at ${targetName(game, t)}`, card: o.card });
    }
    if (!options.length && spec.orHand) return orHand(game, p, spec.orHand); // discover: "If you don't cast it, put that card into your hand"
    if (!options.length) return `${p.name} has nothing to cast free`;
    ask(game, { pid: p.id, kind: 'castFree', private: false, prompt: spec.prompt ? `${ctx.name}: ${spec.prompt}` : spec.fromTarget ? `${ctx.name}: cast it from your graveyard without paying its mana cost?` : spec.only ? `${ctx.name}: cast one of them without paying its mana cost?` : `${ctx.name}: cast a spell with mana value ${spec.mvLe} or less from your hand free?`, options, min: 0, max: 1, resume: { faces, ...(spec.fromTarget && { fromGraveyard: true, exileAfter: !!spec.exileAfter, anyOwner: true }), ...(spec.zones && { zones: spec.zones }), ...(spec.orHand && { orHand: spec.orHand }), ...(spec.opponents && { opponents: true }), ...(spec.anyOwner && { anyOwner: true }), ...(spec.count > 1 && { again: { name: ctx.name, spec: { ...spec, count: spec.count - 1 } } }) } });
    return `${p.name} may cast a spell free`;
  },
  castTransformed(game, ctx) {
    const o = game.objects.get(ctx.event?.uid);
    if (!o || o.zone !== 'graveyard') return `${ctx.name}: the card has left the graveyard`;
    const front = game.cardName(o);
    const { obj } = moveObject(game, o, 'exile', { by: null, quiet: true });
    const back = game.card(obj?.card)?.faces?.[1];
    if (!obj || !back) return `${front} is exiled`;
    obj.castTransformedBy = ctx.controller;
    ask(game, { pid: ctx.controller, kind: 'castTransformed', private: false, prompt: `Cast ${back.name}, ${front}'s back face, without paying its mana cost?`, options: [{ value: 'cast', label: `Cast ${back.name} free`, card: obj.card }, { value: 'no', label: 'Don\u2019t cast it (it stays in exile)' }], min: 1, max: 1, resume: { uid: obj.uid } });
    return `${front} is exiled; ${game.playerName(ctx.controller)} may cast ${back.name} free`;
  },
  exileIfDies(game, ctx, _v, eff) {
    for (const t of who(game, ctx, eff.to)) { const o = objOf(game, t); if (o?.zone === 'battlefield') { o.temp ||= {}; o.temp.exileIfDies = true; } }
    return null;
  },
  destroy(game, ctx, v, eff) {
    const out = [];
    const xMax = v?.firstX ? (game.objects.get(ctx.stackUid)?.x || 0) : Infinity, gone = [], byWhom = [];
    for (const t of who(game, ctx, eff.to).slice(0, xMax)) {
      const o = objOf(game, t);
      if (!o || o.zone !== 'battlefield') continue;
      if (hasKeyword(game, o, 'indestructible')) { out.push(`${game.cardName(o)} is indestructible`); continue; }
      if (shieldStops(game, o)) { out.push(`a shield counter came off ${game.cardName(o)} instead`); continue; }
      if (regenStops(game, o, noRegenFrom(game, ctx))) { out.push(`${game.cardName(o)} regenerated`); continue; }
      gone.push(o.uid); byWhom.push(o.controller);
      if (game.turn && o.controller !== ctx.controller && !characteristics(game, o).creature) (game.turn.oppDestroyedNoncreature ||= {})[o.controller] = true; // Cobra Trap
      moveObject(game, o, 'graveyard', { by: null, quiet: true });
      out.push(`destroyed ${game.cardName(o)}`);
    }
    game.lastDestroyed = gone; game.lastDestroyedBy = byWhom; // "for each creature destroyed this way"
    return out.join(', ') || null;
  },
  // Damage to each creature (or each matching permanent): { damageAll: 13 } or { damageAll: 'creatureCount' }
  // (Chain Reaction), with an optional `filter` (default 'creature').
  damageAll(game, ctx, n, eff) {
    const src = game.objects.get(ctx.source);
    // `whose: 'targetController'`: only the creatures of the targeted player, or of the targeted planeswalker's controller (Chandra Nalaar)
    const owner = eff.whose === 'targetController' ? (ctx.targetControllers?.[0] ?? ctx.targets?.[0]) : null;
    const all = game.zones.battlefield.map((u) => game.objects.get(u)).filter((o) => (!owner || o.controller === owner) && matches(game, eff.filter || 'creature', o, { controller: ctx.controller, source: ctx.source }));
    const amount = n === 'creatureCount' ? game.zones.battlefield.filter((u) => characteristics(game, game.objects.get(u)).creature).length : n;
    for (const o of all) dealDamage(game, src?.zone === 'battlefield' ? src : null, o.uid, amount, ctx);
    return `${amount} damage to ${all.length === 1 ? 'one creature' : `each of ${all.length} creatures`}`;
  },
  // "Gain control of target creature": { gainControl: true } for good, 'eot' until end of turn, 'source'
  // for as long as you control the source (nothing happens if you no longer do).
  gainControl(game, ctx, v, eff) {
    const src = game.objects.get(ctx.source);
    if (v === 'source' && !(src?.zone === 'battlefield' && src.controller === ctx.controller)) return null;
    const out = [];
    for (const t of who(game, ctx, eff.to)) {
      const o = objOf(game, t);
      if (!o || o.zone !== 'battlefield') continue;
      if (!setController(game, o, ctx.controller, { until: v === 'eot' ? 'eot' : v === 'nextTurn' ? { pid: ctx.controller, after: game.turn?.number ?? 0 } : null, link: v === 'source' ? src.uid : null })) continue;
      out.push(`gained control of ${game.cardName(o)}${v === 'nextTurn' ? ' until the end of their next turn' : v === 'eot' ? ' until end of turn' : v === 'source' ? ` while they control ${game.cardName(src)}` : ''}`);
    }
    return out.join(', ') || null;
  },
  // Tap or untap the target: { tap: true } / { tap: false }.
  // Monstrosity N (rule 701.37): if ~ isn't monstrous, put N +1/+1 counters on it and it becomes
  // monstrous ("When ~ becomes monstrous" triggers). 'X': the X paid for the ability.
  monstrosity(game, ctx, v) {
    const o = game.objects.get(ctx.source);
    if (!o || o.zone !== 'battlefield') return null;
    if (o.monstrous) return `${game.cardName(o)} is already monstrous`;
    const n = v === 'X' ? (game.objects.get(ctx.stackUid)?.x ?? ctx.x ?? 0) : v === 'lastRoll' ? game.lastRoll?.result ?? 0 : Number(v) || 0; // 'lastRoll': Clay Golem
    const put = putCounters(game, o, '+1/+1', n, ctx.controller);
    o.monstrous = true;
    record(game, { type: 'monstrous', uid: o.uid, controller: o.controller });
    return `${game.cardName(o)} became monstrous${put ? ` with ${put} +1/+1 counter${put === 1 ? '' : 's'}` : ''}`;
  },
  // "Regenerate target creature" / "Regenerate ~": a regeneration shield until end of turn (regenStops)
  regenerate(game, ctx, _v, eff) {
    const out = [];
    for (const t of who(game, ctx, eff.to)) {
      const o = objOf(game, t);
      if (!o || o.zone !== 'battlefield') continue;
      o.temp ||= {};
      o.temp.regen = (o.temp.regen || 0) + 1;
      out.push(`${game.cardName(o)} will regenerate the next time it would be destroyed this turn`);
    }
    return out.join(', ') || null;
  },
  tap(game, ctx, v, eff) {
    const out = [];
    for (const t of who(game, ctx, eff.to)) {
      const o = objOf(game, t);
      if (!o || o.zone !== 'battlefield') continue;
      if (v === false && o.tapped) record(game, { type: 'untapped', uid: o.uid, controller: o.controller }); // Key to the City
      o.tapped = v !== false;
      out.push(`${v === false ? 'untapped' : 'tapped'} ${game.cardName(o)}`);
    }
    return out.join(', ') || null;
  },
  // Exile a player's graveyard (Bojuka Bog).
  // { exileGraveyard: true } or { exileGraveyard: { filter: 'creature', gainEach: 3 } } (Crypt Incursion)
  exileGraveyard(game, ctx, v, eff) {
    const out = [];
    let n = 0, counted = 0;
    for (const t of who(game, ctx, eff.to)) {
      const p = pl(game, t);
      if (!p) continue;
      const yard = zoneList(game, 'graveyard', p.id).filter((u) => !v?.filter || matches(game, v.filter, game.objects.get(u), { controller: ctx.controller }));
      counted += v?.countFilter ? yard.filter((u) => /\bCreature\b/.test(game.card(game.objects.get(u).card)?.type || '')).length : yard.length;
      for (const u of yard) moveObject(game, game.objects.get(u), 'exile', { by: null, quiet: true });
      n += yard.length;
      out.push(`exiled ${v?.filter ? `${yard.length} card${yard.length === 1 ? '' : 's'} from ${p.name}'s graveyard` : `${p.name}'s graveyard (${yard.length} card${yard.length === 1 ? '' : 's'})`}`);
    }
    if (v?.gainEach) out.push(gainLifeFor(game, ctx.controller, n * v.gainEach).replace(/^, /, ''));
    if (v?.countersEach) { const s = game.objects.get(ctx.source); if (s?.zone === 'battlefield' && counted) out.push(`${putCounters(game, s, '+1/+1', counted * v.countersEach, ctx.controller)} +1/+1 counters on ${game.cardName(s)}`); }
    return out.filter(Boolean).join(', ') || null;
  },
  // Chaos Warp: the owner shuffles the target into their library, then reveals the top card; a
  // permanent card goes onto the battlefield.
  chaosWarp(game, ctx) {
    const out = [];
    for (const t of ctx.targets) {
      const o = objOf(game, t);
      if (!o || o.zone !== 'battlefield') continue;
      const owner = o.owner;
      const name = game.cardName(o);
      moveObject(game, o, 'library', { by: null, quiet: true });
      shuffleLibrary(game, owner);
      const top = game.objects.get(zoneList(game, 'library', owner)[0]);
      const card = top && game.card(top.card);
      let said = `${name} was shuffled into ${game.playerName(owner)}'s library`;
      if (card) {
        said += `; they revealed ${card.name}`;
        if (/\b(Artifact|Creature|Enchantment|Land|Planeswalker|Battle)\b/.test(card.type || '')) { moveObject(game, top, 'battlefield', { by: null, quiet: true, controller: owner }); said += ' and put it onto the battlefield'; }
      }
      out.push(said);
    }
    return out.join(', ') || null;
  },
  // Destroy every permanent of a type ("Destroy all creatures").
  // { destroyAll: 'Creature' } (a type word) or { destroyAll: { filter } } ("creatures with mana value 3 or less")
  destroyAll(game, ctx, type) {
    // a spell's "all other creatures": other than the tokens it just made (Martial Coup)
    const made = typeof type === 'object' && /\bother\b/.test(type.filter) ? game.objects.get(ctx.stackUid)?.createdAll || [] : [];
    const all = game.zones.battlefield.map((u) => game.objects.get(u)).filter((o) => !made.includes(o.uid) && (typeof type === 'object' ? matches(game, type.filter, o, { controller: ctx.controller, source: ctx.source }) : new RegExp(`\\b${type}\\b`, 'i').test(characteristics(game, o).type)));
    // "with power greater than target creature's power" (Fell the Mighty): { filter, powerAbove: 'target' }
    const above = typeof type === 'object' && type.powerAbove === 'target' ? (() => { const t = game.objects.get(ctx.targets?.[0]); return t?.zone === 'battlefield' ? (characteristics(game, t).power || 0) : null; })() : undefined;
    if (above === null) return 'its target is gone: nothing is destroyed';
    const noRegen = noRegenFrom(game, ctx), regen = [];
    const gone = all.filter((o) => (above === undefined || (characteristics(game, o).power || 0) > above) && !hasKeyword(game, o, 'indestructible') && !shieldStops(game, o) && !(regenStops(game, o, noRegen) && regen.push(o)));
    game.lastDestroyedBy = gone.map((o) => o.controller); // "its controller creates …" (abilities.js tokenEachDestroyed)
    for (const o of gone) moveObject(game, o, 'graveyard', { by: null, quiet: true });
    game.lastDestroyed = gone.map((o) => o.uid); // "for each permanent destroyed this way" (targets-filter.js countOf)
    // "You gain 1 life for each creature destroyed this way" (Fumigate): { filter, gainEach: 1 }
    const gain = typeof type === 'object' && type.gainEach ? gainLifeFor(game, ctx.controller, gone.length * type.gainEach) : '';
    // "Draw a card for each creature destroyed this way" (Decree of Pain): { filter, drawEach: 1 }
    if (typeof type === 'object' && type.drawEach && gone.length) drawCards(game, ctx.controller, gone.length * type.drawEach);
    return (gone.length ? `destroyed ${gone.map((o) => game.cardName(o)).join(', ')}` : 'nothing to destroy') + (regen.length ? `, ${regen.map((o) => game.cardName(o)).join(', ')} regenerated` : '') + gain;
  },
  // "Exile all artifacts": { exileAll: { filter } }
  exileAll(game, ctx, { filter }) {
    const all = game.zones.battlefield.map((u) => game.objects.get(u)).filter((o) => matches(game, filter, o, { controller: ctx.controller, source: ctx.source }));
    for (const o of all) moveObject(game, o, 'exile', { by: null, quiet: true });
    if (all.length) record(game, { type: 'exiledPermanents', pid: ctx.controller, n: all.length }); // Hero of Bretagard
    return all.length ? `exiled ${all.map((o) => game.cardName(o)).join(', ')}` : 'nothing to exile';
  },
  // "Discard N cards" (you, or `to`: target player / each opponent): each chooses from their hand.
  // Discard N: you, or `to` (target player, each opponent, the player dealt damage). Each player picks
  // their own; a hand no bigger than N is discarded whole.
  // "Put two cards from your hand on top of your library in any order." (Brainstorm): the first picked ends on top
  putBack(game, ctx, n, eff) {
    const pids = who(game, ctx, eff.to || 'you').filter((t) => isPlayerId(game, t));
    if (n === 'hand') { // "Discard your hand": all of it, no choice
      const out = [];
      for (const pid of pids) {
        const hand = [...zoneList(game, 'hand', pid)];
        for (const u of hand) moveObject(game, game.objects.get(u), 'graveyard', { by: pid, quiet: true });
        if (hand.length) (game.trig ||= []).push({ type: 'discards', pid, n: hand.length });
        out.push(`${game.playerName(pid)} discarded their hand (${hand.length})`);
      }
      return out.join(', ') || null;
    }
    return eachPlayerPicks(game, ctx, pids, n, {
      options: (pid) => zoneList(game, 'hand', pid),
      prompt: (k) => eff.bottom ? `${ctx.name}: put ${k === 1 ? 'a card' : `${k} cards`} from your hand on the bottom of your library` : `${ctx.name}: put ${k === 1 ? 'a card' : `${k} cards`} from your hand on top of your library (the first you pick ends on top)`,
      apply: (pid, picked) => {
        // `bottom`: "put a card from your hand on the bottom of your library" (Mordenkainen +2)
        if (eff.bottom) for (const u of picked) moveObject(game, game.objects.get(u), 'library', { index: -1, by: pid, quiet: true });
        else for (const u of [...picked].reverse()) moveObject(game, game.objects.get(u), 'library', { index: 0, by: pid, quiet: true });
        return `${game.playerName(pid)} put ${picked.length === 1 ? 'a card' : `${picked.length} cards`} from their hand on ${eff.bottom ? 'the bottom' : 'top'} of their library`;
      },
    });
  },
  discard(game, ctx, n, eff) {
    const pids = who(game, ctx, eff.to || 'you').filter((t) => isPlayerId(game, t) && !shielded(game, ctx, t));
    if (n === 'hand') { // "Discard your hand": all of it, no choice
      const out = [];
      for (const pid of pids) {
        const hand = [...zoneList(game, 'hand', pid)];
        for (const u of hand) moveObject(game, game.objects.get(u), 'graveyard', { by: pid, quiet: true });
        if (hand.length) (game.trig ||= []).push({ type: 'discards', pid, n: hand.length });
        out.push(`${game.playerName(pid)} discarded their hand (${hand.length})`);
      }
      return out.join(', ') || null;
    }
    // "Then discard two cards unless you discard an artifact card" (Thirst for Knowledge): first asked
    // for one card of that type (they may skip it), else the usual discard of n
    if (eff.unless && pids.length === 1) {
      const pid = pids[0];
      const r = game.objects.get(ctx.stackUid)?.resolving;
      const st = r ? ((r.each ||= {})[`${r.part}:${r.eff}:unless`] ||= {}) : {};
      const fits = zoneList(game, 'hand', pid).filter((u) => characteristics(game, game.objects.get(u)).type.includes(eff.unless));
      if (!st.done) {
        if (st.asked && ctx.answer) {
          const u = [].concat(ctx.answer).find((x) => fits.includes(x));
          st.done = true;
          ctx = { ...ctx, answer: undefined };
          if (u) {
            const name = game.cardName(game.objects.get(u));
            moveObject(game, game.objects.get(u), 'graveyard', { by: pid, quiet: true });
            (game.trig ||= []).push({ type: 'discards', pid, n: 1 });
            if (r?.each) delete r.each[`${r.part}:${r.eff}:unless`];
            return `${game.playerName(pid)} discarded ${name}`;
          }
        } else if (fits.length && pl(game, pid)) {
          st.asked = true;
          return { wait: { pid, kind: 'resolve', prompt: `${ctx.name}: discard ${/^[AEIOU]/.test(eff.unless) ? 'an' : 'a'} ${eff.unless.toLowerCase()} card, or skip to discard ${n === 1 ? 'a card' : `${n} cards`}`, options: fits.map((u) => ({ value: u, label: game.cardName(game.objects.get(u)), card: game.objects.get(u).card })), min: 0, max: 1 } };
        } else st.done = true;
      }
    }
    return eachPlayerPicks(game, ctx, pids, n, {
      options: (pid) => zoneList(game, 'hand', pid),
      optional: !!eff.mark && !eff.must,
      prompt: (k) => `${ctx.name}: discard ${k === 1 ? 'a card' : `${k} cards`}`,
      apply: (pid, picked, all) => {
        const names = picked.map((u) => game.cardName(game.objects.get(u)) || 'a card');
        const st0 = game.objects.get(ctx.stackUid)?.resolving;
        const nonland = picked.some((u) => !/\bLand\b/.test(characteristics(game, game.objects.get(u)).type));
        for (const u of picked) moveObject(game, game.objects.get(u), 'graveyard', { by: pid, quiet: true });
        if (picked.length) (game.trig ||= []).push({ type: 'discards', pid, n: picked.length });
        if (nonland && st0) (st0.marks ||= {}).nonland = true; // "When you discard a nonland card this way"
        if (picked.length) markPaid(game, ctx, eff);
        // connive: a nonland card discarded puts a +1/+1 counter on the creature that connived
        const src = eff.connive && game.objects.get(ctx.source);
        if (src?.zone === 'battlefield' && nonland) { putCounters(game, src, '+1/+1', 1, ctx.controller); return `${game.playerName(pid)} discarded ${names.join(', ')} and ${game.cardName(src)} got a +1/+1 counter`; }
        return all && picked.length > 1 ? `${game.playerName(pid)} discarded their hand (${picked.length})` : `${game.playerName(pid)} discarded ${names.join(', ') || 'nothing'}`;
      },
    });
  },
  // "Each opponent sacrifices a creature" (an edict): { sacrificeEach: { filter, n } } with `to`
  // eachOpponent / eachPlayer / target. Each player picks from what they control.
  sacrificeEach(game, ctx, spec, eff) {
    const pids = who(game, ctx, eff.to || 'eachOpponent').filter((t) => isPlayerId(game, t) && !shielded(game, ctx, t));
    return eachPlayerPicks(game, ctx, pids, spec.n || 1, {
      options: (pid) => game.zones.battlefield.filter((u) => { const o = game.objects.get(u); return o.controller === pid && matches(game, spec.filter, o, { controller: pid, source: ctx.source }); }),
      optional: !!eff.mark && !eff.must,
      prompt: (k) => `${ctx.name}: sacrifice ${k === 1 ? `a ${spec.label || 'permanent'}` : `${k} ${spec.label || 'permanent'}s`}`,
      apply: (pid, picked) => {
        const names = picked.map((u) => game.cardName(game.objects.get(u)));
        if (picked.length) { const so0 = ctx.stackUid && game.objects.get(ctx.stackUid); if (so0) (so0.sacrificedBy ||= []).push(pid); }
        // what was sacrificed, as it last was ("You gain life equal to that creature's toughness")
        const so = ctx.stackUid && game.objects.get(ctx.stackUid);
        if (so) so.sacrificed = [...(so.sacrificed || []), ...picked.map((u) => { const c = characteristics(game, game.objects.get(u)); return { power: c.power || 0, toughness: c.toughness || 0, mv: manaValueOf(game, game.objects.get(u)) }; })];
        for (const u of picked) moveObject(game, game.objects.get(u), 'graveyard', { by: pid, quiet: true, sacrifice: true });
        if (picked.length) markPaid(game, ctx, eff);
        return `${game.playerName(pid)} sacrificed ${names.join(', ')}`;
      },
    });
  },
  // Exile; { exile: 'untilSourceLeaves' } (Oblivion Ring) returns it when the source leaves the
  // battlefield, and does nothing if the source already has.
  exile(game, ctx, v, eff) {
    const out = [];
    const until = v === 'untilSourceLeaves' || v === 'untilTarget2Leaves';
    const anchor = v === 'untilTarget2Leaves' ? ctx.targets?.[1] : ctx.source; // "until target enchantment you control leaves the battlefield" (Calix)
    if (until && game.objects.get(anchor)?.zone !== 'battlefield') return `${v === 'untilTarget2Leaves' ? 'the other target' : 'its source'} is gone: nothing is exiled`;
    let fromField = 0;
    for (const t of who(game, ctx, eff.to)) {
      const o = objOf(game, t);
      if (!o || isPlayerId(game, t)) continue;
      if (o.zone === 'battlefield') fromField += 1;
      const { obj } = moveObject(game, o, 'exile', { by: null, quiet: true });
      if (until && obj && !o.token) obj.exiledUntil = anchor;
      if (obj && ctx.source && !o.token) obj.exiledWith = ctx.source; // "cards exiled with it" (borrowed.js)
      if (eff.castable && obj && !o.token) obj.playableBy = { pid: ctx.controller, turn: game.turn?.number, whileExiled: true, anyMana: true }; // Hostage Taker
      out.push(`exiled ${game.cardName(o)}${until ? ` until ${game.cardName(game.objects.get(anchor))} leaves the battlefield` : ''}`);
    }
    if (fromField) record(game, { type: 'exiledPermanents', pid: ctx.controller, n: fromField }); // Hero of Bretagard
    return out.join(', ') || null;
  },
  // You gain N life; { amount: 'targetPower', who: 'targetController' } (Swords to Plowshares).
  gainLife(game, ctx, v, eff = {}) {
    const spec = typeof v === 'object' ? { ...v } : { amount: v };
    // Consuming Vapors: the toughness (or power) of what the edict before it sacrificed
    if (spec.amount === 'sacrificedToughness' || spec.amount === 'sacrificedPower') {
      const k = spec.amount === 'sacrificedPower' ? 'power' : 'toughness';
      spec.amount = Math.max(0, (game.objects.get(ctx.stackUid)?.sacrificed || []).reduce((n, x) => n + x[k], 0));
    }
    const out = [];
    const gain = (pid, n) => {
      const p = pl(game, pid);
      if (!p || n <= 0) return;
      n = lifeGained(game, pid, n);
      p.life += n;
      out.push(`${p.name} gained ${n} life`);
      game.emit('life', { pid: p.id, delta: n, life: p.life, text: `${p.name} gains ${n} life (${p.life}).` }, { by: null, manual: false });
    };
    if (spec.who === 'targetController') {
      for (const t of ctx.targets) {
        const o = objOf(game, t);
        if (o && !isPlayerId(game, t)) gain(o.controller, spec.amount === 'targetPower' ? Math.max(0, characteristics(game, o).power || 0) : spec.amount);
      }
    } else if (eff.to && eff.to !== 'you') {
      for (const t of who(game, ctx, eff.to)) if (isPlayerId(game, t)) gain(t, spec.amount);
    } else gain(ctx.controller, spec.amount);
    return out.join(', ') || null;
  },
  // Draw: you by default; `to: 'target'` (Deep Analysis: "Target player draws two cards"),
  // 'eventPlayer', 'eachPlayer' or 'eachOpponent'.
  draw(game, ctx, n, eff) {
    const pids = eff.to && eff.to !== 'you' ? who(game, ctx, eff.to).filter((t) => isPlayerId(game, t)) : [ctx.controller];
    const out = [];
    for (const pid of pids) {
      const p = pl(game, pid);
      if (!p) continue;
      drawCards(game, p.id, n, { by: null, source: ctx });
      out.push(`${p.name} drew ${n === 1 ? 'a card' : `${n} cards`}`);
    }
    return out.join(', ') || null;
  },
  // You may play N additional lands this turn (Explore).
  extraLand(game, ctx, n) {
    const p = pl(game, ctx.controller);
    if (!p) return null;
    p.extraLandsThisTurn = (p.extraLandsThisTurn || 0) + n;
    return `${p.name} may play ${n === 1 ? 'an additional land' : `${n} additional lands`} this turn`;
  },
  // Scry N: the controller looks at the top N and puts any of them on the bottom. Resolution waits
  // for them (the table's own top-or-bottom look, finished with peekDone).
  scry(game, ctx, n) { return look(game, ctx, n, 'scry'); },
  // "Look at the top three cards of your library, then put them back in any order. You may shuffle."
  // (Ponder, Index): { arrange: 3, mayShuffle: true }
  arrange(game, ctx, n, eff) { return look(game, ctx, n, 'arrange', { mayShuffle: !!eff.mayShuffle }); },
  // Surveil N: the same look, but cards go to the graveyard instead of the bottom.
  surveil(game, ctx, n) { return look(game, ctx, n, 'surveil'); },
  // A prepare card becomes prepared: its controller may cast a copy of its spell half (sandbox.js cast).
  prepare(game, ctx, _v, eff) {
    const out = [];
    for (const t of who(game, ctx, eff.to || 'self')) {
      const o = objOf(game, t);
      if (!o || o.zone !== 'battlefield' || game.card(o.card)?.layout !== 'prepare') continue;
      o.prepared = true;
      out.push(`${game.cardName(o)} becomes prepared`);
    }
    return out.join(', ') || null;
  },
  // Counters: { addCounter: n } or { addCounter: { n, kind, morbid: n } } (morbid: that many instead
  // if a creature died this turn).
  addCounter(game, ctx, v, eff) {
    const spec = typeof v === 'object' ? v : { n: v };
    const kind = normCounterKind(spec.kind || '+1/+1');
    const n0 = spec.morbid != null && game.turn?.creatureDied ? spec.morbid : spec.n;
    const n = n0 && typeof n0 === 'object' ? withAmounts(game, n0, ctx) : n0; // { forEach }: "where X is the mana value of that spell" (Ride the Avalanche)
    const out = [];
    for (const t of who(game, ctx, eff.to)) {
      const o = objOf(game, t);
      if (!o || o.zone !== 'battlefield') continue;
      const put = putCounters(game, o, kind, n, ctx.controller);
      if (put && kind === '-1/-1') noteHurt(game, o);
      out.push(`${put} ${kind} counter${put === 1 ? '' : 's'} on ${game.cardName(o)}`);
    }
    return out.join(', ') || null;
  },
  // +X/+Y until end of turn.
  pump(game, ctx, [dp, dt], eff) {
    const out = [];
    for (const t of who(game, ctx, eff.to)) {
      const o = objOf(game, t);
      if (!o || o.zone !== 'battlefield') continue;
      (o.temp.pump ||= []).push([dp, dt]);
      if (dt < 0) noteHurt(game, o);
      noteSource(game, o, ctx, { pump: [dp, dt] });
      out.push(`${game.cardName(o)} gets ${dp >= 0 ? '+' : ''}${dp}/${dt >= 0 ? '+' : ''}${dt} until end of turn`);
    }
    return out.join(', ') || null;
  },
  // Return target card from a graveyard to its owner's hand.
  toHand(game, ctx, _v, eff) {
    const out = [], sp = eff.to === 'self' && game.objects.get(ctx.stackUid);
    if (sp?.zone === 'stack' && !sp.ability) { sp.backToHand = true; return null; } // "return ~ to its owner's hand": as it finishes resolving (Pulse of the Fields)
    for (const t of who(game, ctx, eff.to)) {
      const o = objOf(game, t);
      if (!o || isPlayerId(game, t)) continue;
      moveObject(game, o, 'hand', { by: null, quiet: true });
      out.push(`${game.cardName(o)} returned to ${game.playerName(o.owner)}'s hand`);
    }
    return out.join(', ') || null;
  },
  // Exile target permanent, then return it to the battlefield under your control (Restoration Angel).
  blink(game, ctx) {
    const out = [];
    for (const t of ctx.targets) {
      const o = objOf(game, t);
      if (!o || o.zone !== 'battlefield') continue;
      const { obj } = moveObject(game, o, 'exile', { by: null, quiet: true });
      if (obj) moveObject(game, obj, 'battlefield', { by: null, quiet: true, controller: ctx.controller });
      out.push(`${game.cardName(o)} was exiled and returned`);
    }
    return out.join(', ') || null;
  },
  // Search your library for a card with these type words and put it somewhere, then shuffle.
  // { search: { type: 'Basic Land', to: 'battlefield', tapped: true } }
  //   type: words its type line must all have · anyOf: ['Plains', 'Island'] (any one of them)
  //   n: up to N cards · to: a zone, or one zone per card found (Cultivate: ['battlefield', 'hand'])
  //   who: 'targetController' (Path to Exile) · untapIfLands: N (Fabled Passage)
  search(game, ctx, spec) {
    const pid = spec.who === 'targetController' ? (ctx.targetControllers?.[0] ?? null) : ctx.controller;
    const p = pl(game, pid);
    if (!p) return null;
    if (searchBlocked(game, p.id)) return `${p.name} can't search their library (an opponent's Ashiok)`;
    const n = spec.n ?? 1;
    if (!ctx.answer) {
      record(game, { type: 'searchedLibrary', pid: p.id }); // "Whenever an opponent searches their library"
      const options = searchOptions(game, p.id, spec);
      const where = Array.isArray(spec.to) ? ` (the first onto the battlefield${spec.tapped ? ' tapped' : ''}, the next into your hand)` : '';
      return { wait: { pid: p.id, kind: 'resolve', private: true, prompt: `Search your library for ${searchWords(spec)}${where}`, options, min: 0, max: Math.min(n, options.length) } };
    }
    return searchPut(game, p.id, spec, ctx.answer);
  },
  // "Look at the top four cards of your library. You may reveal an artifact or Pirate card from among
  // them and put it into your hand. Put the rest on the bottom of your library in a random order."
  // { dig: { n, kinds: [['Artifact'], ['Pirate']], to: 'hand' | 'battlefield', tapped?, rest: 'bottom' | 'graveyard' } }
  // kinds: alternatives, each a list of type-line words it must all have ('Permanent': not an instant
  // or sorcery; [] any card).
  dig(game, ctx, spec) {
    const p = pl(game, ctx.controller);
    if (!p) return null;
    const lib = zoneList(game, 'library', p.id);
    const top = lib.slice(0, withAmounts(game, spec.n, ctx));
    if (!top.length) return null;
    const what = (spec.kinds || []).map((ws) => ws.join(' ').replace(/!/g, 'non').toLowerCase()).join(' or ') || 'any';
    const fits = (u) => {
      const card = game.card(game.objects.get(u).card), line = card?.type || '';
      // '!Creature': must not have that word ("a noncreature, nonland card")
      if (spec.powerLe != null && !(Number(game.card(game.objects.get(u).card)?.pt?.[0]) <= spec.powerLe)) return false; // "with power 3 or less"
      if (spec.mvLe != null && manaValueOf(game, game.objects.get(u)) > spec.mvLe) return false; // "with mana value 3 or less" (Elspeth Resplendent)
      // 'chosenType': "a creature card of the chosen type" (Icon of Ancestry, For the Ancestors), a changeling too
      const chosen = game.objects.get(ctx.stackUid)?.chosenType || game.objects.get(ctx.source)?.chosenType;
      const typeOk = (w) => !!chosen && /\bCreature\b/.test(line) && (new RegExp(`\\b${chosen}\\b`).test(line) || (card?.keywords || []).some((k) => /^changeling$/i.test(k)) || everyTypeFor(game, game.objects.get(u)));
      return !spec.kinds?.length || spec.kinds.some((ws) => ws.every((w) => w === 'chosenType' ? typeOk(w) : (COLOR_WORDS[w] ? (card?.colors || []).includes(COLOR_WORDS[w]) : w === 'Permanent' ? !/\b(Instant|Sorcery)\b/.test(line) : w.startsWith('!') ? !new RegExp(`\\b${w.slice(1)}\\b`, 'i').test(line) : new RegExp(`\\b${w}\\b`, 'i').test(line))));
    };
    const hide = spec.to === 'hideaway'; // Hideaway: one of them exiled face down, kept for the source
    const where = spec.to === 'battlefield' ? `onto the battlefield${spec.tapped ? ' tapped' : ''}` : 'into your hand';
    // all that fit go (Mulch: "put all land cards revealed this way into your hand"); `must`: one of
    // them is taken (Sea Gate Oracle); `max`: up to that many (You Meet in a Tavern: any number)
    const most = spec.all ? 99 : spec.max || 1;
    if (!ctx.answer && !spec.all) {
      const options = top.filter(fits).map((u) => ({ value: u, label: game.cardName(game.objects.get(u)), card: game.objects.get(u).card }));
      if (options.length) {
        const seen = top.map((u) => game.cardName(game.objects.get(u))).join(', ');
        const words = spec.oneEach ? `You may put ${spec.kinds.map((ws) => `a ${ws.join(' ').toLowerCase()} card`).join(' and/or ')} from among them ${where}` : spec.min ? `Put ${spec.min} of them ${where}` : spec.must ? `Put one of them ${where}` : most > 1 ? `You may put ${most >= 99 ? 'any number of' : `up to ${most}`} ${what === 'any' ? '' : `${what} `}cards from among them ${where}` : `You may put a ${what} card from among them ${where}`;
        return { wait: { pid: p.id, kind: 'resolve', private: true, ...(spec.must && { must: true }), prompt: hide ? `${ctx.name}: the top ${top.length} cards are ${seen}. Exile one face down (you may play it later); the rest go to the bottom.` : `${ctx.name}: the top ${top.length} cards are ${seen}. ${words}.`, options, min: spec.min ? Math.min(spec.min, options.length) : hide || spec.must ? 1 : 0, max: Math.min(most, options.length) } };
      }
    }
    const picks = spec.all ? top.filter(fits) : [...new Set((ctx.answer || []).filter((u) => top.includes(u) && fits(u)))].slice(0, most);
    // `oneEach`: "a creature card and/or a land card" (Kiora, Master of the Depths): at most one card for each kind
    if (spec.oneEach && picks.length > 1) {
      const left = [...spec.kinds], kept = [];
      for (const u of picks) { const i = left.findIndex((ws) => dig1Fits(game, u, ws)); if (i >= 0) { left.splice(i, 1); kept.push(u); } }
      picks.splice(0, picks.length, ...kept);
    }
    if (!picks.length && (hide || spec.must) && top.some(fits)) picks.push(top.find(fits));
    // `min`: "Put three of them into your hand" (Dovin, Grand Arbiter): short answers are filled from the top
    if (spec.min) for (const u of top) if (picks.length < Math.min(spec.min, most) && !picks.includes(u) && fits(u)) picks.push(u);
    if (picks.length > 1) {
      const names = [];
      for (const u of picks) {
        const o = game.objects.get(u);
        const { obj } = moveObject(game, o, spec.to === 'battlefield' ? 'battlefield' : 'hand', { by: null, quiet: true, controller: p.id });
        if (obj && spec.to === 'battlefield' && spec.tapped) obj.tapped = true;
        names.push(game.cardName(o));
      }
      const rest = top.filter((u) => !picks.includes(u) && game.objects.get(u)?.zone === 'library');
      if (spec.rest === 'graveyard' || spec.rest === 'exile') for (const u of rest) moveObject(game, game.objects.get(u), spec.rest, { by: null, quiet: true }); // 'exile': "Exile the top seven …" (Xenagos)
      else { for (const u of rest) lib.splice(lib.indexOf(u), 1); lib.push(...(spec.order === 'any' ? rest : shuffle([...rest]))); }
      return `${p.name} looked at the top ${top.length}: ${names.join(', ')} ${spec.to === 'battlefield' ? 'onto the battlefield' : 'into their hand'}, the rest ${spec.rest === 'graveyard' ? 'into their graveyard' : 'on the bottom'}`;
    }
    const pick = picks[0];
    let got = '';
    if (pick && hide) {
      const { obj } = moveObject(game, game.objects.get(pick), 'exile', { by: null, quiet: true, faceDown: true });
      const src = game.objects.get(ctx.source);
      if (obj) { obj.hiddenBy = ctx.source; if (src) { src.hideaway = obj.uid; (src.hidden ||= []).push(obj.uid); } }
      got = 'one card exiled face down';
    } else if (pick) {
      const o = game.objects.get(pick);
      const { obj } = moveObject(game, o, spec.to === 'battlefield' ? 'battlefield' : 'hand', { by: null, quiet: true, controller: p.id });
      if (obj && spec.to === 'battlefield' && spec.tapped) obj.tapped = true;
      // Throne of the Dead Three: "with three +1/+1 counters on it. It gains hexproof until your next turn."
      if (obj && spec.to === 'battlefield' && spec.counters) putCounters(game, obj, spec.counterKind || '+1/+1', spec.counters, p.id); // counterKind: "with a shield counter on it"
      if (obj && spec.to === 'battlefield' && spec.hexproofUntilTurn) (obj.untilTurn ||= []).push({ pid: p.id, keyword: 'hexproof' });
      got = `${game.cardName(o)} ${spec.to === 'battlefield' ? `onto the battlefield${spec.counters ? ` with ${spec.counters} +1/+1 counters` : ''}${spec.hexproofUntilTurn ? ' (hexproof until their next turn)' : ''}` : 'into their hand'}`;
    }
    const rest = top.filter((u) => u !== pick && game.objects.get(u)?.zone === 'library');
    if (spec.shuffle) { shuffleLibrary(game, p.id); return `${p.name} revealed the top ${top.length}: ${got || 'took nothing'}, then shuffled`; }
    if (spec.rest === 'graveyard' || spec.rest === 'exile') for (const u of rest) moveObject(game, game.objects.get(u), spec.rest, { by: null, quiet: true });
    else {
      for (const u of rest) lib.splice(lib.indexOf(u), 1);
      lib.push(...(spec.order === 'any' ? rest : shuffle([...rest])));
    }
    return `${p.name} looked at the top ${top.length}: ${got || 'took nothing'}, the rest ${spec.rest === 'graveyard' ? 'into their graveyard' : 'on the bottom'}`;
  },
  // Expressive Iteration: "Look at the top three cards of your library. Put one of them into your hand, put
  // one of them on the bottom of your library, and exile one of them. You may play the exiled card this turn."
  // Two choices: the card for the hand, then (of the other two) the one to exile.
  lookHandBottomExile(game, ctx) {
    const p = pl(game, ctx.controller);
    if (!p) return null;
    const st = game.objects.get(ctx.stackUid)?.resolving || {};
    const lib = zoneList(game, 'library', p.id);
    const opts = (us) => us.map((u) => ({ value: u, label: game.cardName(game.objects.get(u)), card: game.objects.get(u).card }));
    if (!st.ei) {
      const top = lib.slice(0, 3);
      if (!top.length) return `${p.name}'s library is empty`;
      st.ei = { top, said: [] };
      return { wait: { pid: p.id, kind: 'resolve', private: true, must: true, prompt: `${ctx.name}: put one of these into your hand.`, options: opts(top), min: 1, max: 1 } };
    }
    const left = st.ei.top.filter((u) => game.objects.get(u)?.zone === 'library');
    if (!st.ei.handDone) {
      st.ei.handDone = true;
      const pick = left.includes(ctx.answer?.[0]) ? ctx.answer[0] : left[0];
      if (pick) { moveObject(game, game.objects.get(pick), 'hand', { by: null, quiet: true }); st.ei.said.push('one card into their hand'); }
      const rest = left.filter((u) => u !== pick);
      if (rest.length >= 2) return { wait: { pid: p.id, kind: 'resolve', private: true, must: true, prompt: `${ctx.name}: exile one (you may play it this turn); the other goes to the bottom.`, options: opts(rest), min: 1, max: 1 } };
      ctx = { ...ctx, answer: null };
    }
    const now = st.ei.top.filter((u) => game.objects.get(u)?.zone === 'library');
    const ex = now.length >= 2 ? (now.includes(ctx.answer?.[0]) ? ctx.answer[0] : now[0]) : null;
    if (ex) {
      const { obj } = moveObject(game, game.objects.get(ex), 'exile', { by: null, quiet: true });
      if (obj) { obj.playableBy = { pid: p.id, turn: game.turn?.number }; st.ei.said.push(`exiled ${game.cardName(obj)} (playable this turn)`); }
    }
    for (const u of now.filter((x) => x !== ex)) { lib.splice(lib.indexOf(u), 1); lib.push(u); st.ei.said.push('one on the bottom'); }
    const said = st.ei.said;
    delete st.ei;
    return `${p.name} looked at the top three: ${said.join(', ')}`;
  },
  // You lose N life (Night's Whisper).
  loseLife(game, ctx, n, eff) {
    const out = [];
    for (const t of who(game, ctx, eff.to)) {
      const p = pl(game, t);
      if (!p) continue;
      p.life -= n;
      out.push(`${p.name} lost ${n} life (${p.life})`);
    }
    return out.join(', ') || null;
  },
  // "Discard all the cards in your hand, then draw that many cards."
  wheelHand(game, ctx) {
    const pid = ctx.controller;
    const hand = [...zoneList(game, 'hand', pid)];
    for (const u of hand) moveObject(game, game.objects.get(u), 'graveyard', { by: pid, quiet: true });
    if (!hand.length) return null;
    (game.trig ||= []).push({ type: 'discards', pid, n: hand.length });
    drawCards(game, pid, hand.length);
    return `${game.playerName(pid)} discarded their hand and drew ${hand.length}`;
  },
  // "put its counters on target creature you control": each kind the dead creature had (ctx.event.snap)
  countersFromEvent(game, ctx) {
    const had = ctx.event?.snap?.counters || {};
    const t = game.objects.get(ctx.targets?.[0]);
    if (!t || t.zone !== 'battlefield') return;
    const put = Object.entries(had).filter(([, n]) => n > 0).map(([k, n]) => `${putCounters(game, t, k, n, ctx.controller)} ${k}`);
    if (put.length) return `${game.cardName(t)} got ${put.join(', ')} counters`;
  },
  // Manifest: the top card of a library onto the battlefield face down, a 2/2 creature
  // ('targetController': the controller of what was targeted, Reality Shift). It's turned face up by hand.
  manifest(game, ctx, v) {
    const pid = v === 'targetController' ? ctx.targetControllers?.[0] : ctx.controller;
    if (!pid) return;
    const top = zoneList(game, 'library', pid)[0];
    if (!top) return;
    moveObject(game, game.objects.get(top), 'battlefield', { by: null, faceDown: true, controller: pid, quiet: true });
    game.emit('move', { text: `${game.playerName(pid)} manifested the top card of their library.` }, { by: null, manual: false });
  },
  // Create a token: { createToken: { name, pt, types, colors, text }, to: 'targetController' | 'you' }.
  // { createToken: { kind: 'Treasure', n, tapped } } for a predefined token (cards/tokens.js); a token
  // may carry its own `script` (an Equipment token's static, a creature token's trigger).
  createToken(game, ctx, raw, eff) {
    let spec = tokenSpec(raw);
    const pid = eff.to === 'targetController' ? ctx.targetControllers?.[0] : eff.to === 'target' ? ctx.targets?.find((t) => isPlayerId(game, t)) : ctx.controller;
    const p = pl(game, pid);
    if (!p) return null;
    // "Until end of turn, if one or more tokens would be created under your control, twice that many …" (Kaya, Geist Hunter)
    // and "If one or more tokens would be created under your control, twice that many …" as a static (Elspeth, Storm Slayer)
    const n = tokensMade(game, p.id, spec, (spec.n ?? 1) * (game.turn?.tokenDouble?.[p.id] ? 2 ** game.turn.tokenDouble[p.id] : 1) * 2 ** staticsOf(game, p.id).filter((s) => s.doubleTokens).length); // tokensMade: Primal Vigor, Xorn (abilities.js)
    if (!(n > 0)) return `${p.name} created no ${spec.name} tokens`; // "create X tokens" with X = 0
    // Divine Visitation: "If one or more creature tokens would be created under your control, that many 4/4 white Angel creature tokens with flying and vigilance are created instead."
    if (/\bCreature\b/.test(spec.types || 'Token Creature') && staticsOf(game, p.id).some((s) => s.tokensAreAngels)) {
      const keep = Object.fromEntries(['n', 'tapped', 'attacking', 'attackingPlayer', 'sacrificeAtEnd', 'sacrificeAtEndCombat', 'exileAtEnd', 'tempKeywords'].filter((k) => k in spec).map((k) => [k, spec[k]]));
      spec = { name: 'Angel', pt: [4, 4], colors: ['W'], types: 'Token Creature — Angel', keywords: ['flying', 'vigilance'], text: 'Flying, vigilance', ...keep };
    }
    for (let i = 0; i < n; i++) {
      const o = newObject(game, { card: null, owner: p.id, controller: p.id, zone: 'battlefield', token: { name: spec.name, pt: spec.pt || null, colors: spec.colors || [], types: spec.types || 'Token Creature', text: spec.text || '', keywords: spec.keywords || [], ...(spec.script && { script: spec.script }) } });
      game.zones.battlefield.push(o.uid);
      o.summoningSick = true; o.enteredTurn = game.turn?.number ?? 0;
      if (spec.tapped) o.tapped = true;
      // "tapped and attacking": the player the attack is going to (the trigger's, else the first defender)
      if (spec.attacking && game.combat) { o.tapped = !spec.notTapped; // notTapped: "that are attacking", not "tapped and attacking" (Parhelion II)
        o.attacking = spec.attackingPlayer ?? (ctx.event?.player && game.playerById(ctx.event.player) ? ctx.event.player : game.combat.defenders?.[0] ?? null); }
      if (spec.tempKeywords) o.temp.keywords = [...new Set([...(o.temp.keywords || []), ...spec.tempKeywords])]; // "That token gains haste until end of turn"
      if (spec.sacrificeAtEnd) (game.delayed ||= []).push({ step: 'end', afterTurn: -1, controller: p.id, card: null, do: [{ sacrificeUid: o.uid }], text: `${ctx.name}: sacrifice the ${spec.name} token` }); // mobilize: "Sacrifice it at the beginning of the next end step"
      if (spec.sacrificeAtEndCombat) o.sacrificeAtEndCombat = game.turn?.number ?? 0;
      if (spec.exileAtEnd) (game.delayed ||= []).push({ step: 'end', afterTurn: -1, controller: p.id, card: null, do: [{ exileUid: o.uid }], text: `${ctx.name}: exile the ${spec.name} token` }); // "Exile them at the beginning of the next end step"
      (game.trig ||= []).push({ type: 'move', from: null, to: 'battlefield', oldUid: null, newUid: o.uid, card: null, face: 0, controller: p.id, owner: p.id, token: true, creature: /\bCreature\b/.test(o.token.types), land: false, keywords: spec.keywords || [], counters: {} });
      if (ctx.stackUid) { const st = game.objects.get(ctx.stackUid); if (st) { st.created = o.uid; (st.createdAll ||= []).push(o.uid); } } // "…, then attach this Equipment to it"; "destroy all other creatures"
    }
    // "If one or more tokens would be created under your control, those tokens plus an additional Food token are created instead." (Peregrin Took)
    for (const k of oneOfEach(game, p.id, spec)) EFFECTS.createToken(game, { ...ctx, controller: p.id }, { kind: k, n: spec.n ?? 1, oneOfEach: true }, { noExtraFood: true }); // Academy Manufactor (abilities.js)
    const extra = eff?.noExtraFood ? 0 : staticsOf(game, p.id).filter((s) => s.extraFood).length;
    const food = extra ? EFFECTS.createToken(game, { ...ctx, controller: p.id }, { kind: 'Food', n: extra }, { noExtraFood: true }) : null;
    const sq = eff?.noExtraFood ? 0 : extraSquirrels(game, p.id); // Chatterfang
    if (sq) EFFECTS.createToken(game, { ...ctx, controller: p.id }, { name: 'Squirrel', pt: [1, 1], colors: ['G'], types: 'Token Creature — Squirrel', keywords: [], text: '', n: n * sq }, { noExtraFood: true });
    return `${p.name} created ${n === 1 ? 'a' : n}${spec.tapped ? ' tapped' : ''} ${spec.pt ? `${spec.pt.join('/')} ` : ''}${spec.name} token${n === 1 ? '' : 's'}${food ? ` (and ${extra === 1 ? 'a' : extra} Food)` : ''}`;
  },
  // Amass Zombies N: put N +1/+1 counters on an Army you control; with none, first create a 0/0 black
  // Zombie Army token. { amass: { type: 'Zombie', n } }
  amass(game, ctx, v) {
    // "Its controller amasses Goblins X" (Azog): { amass: { …, who: 'targetController' } }
    const p = pl(game, v.who === 'targetController' ? objOf(game, ctx.targets?.[0])?.controller ?? ctx.controller : ctx.controller);
    if (!p) return null;
    const n = withAmounts(game, v.n, ctx);
    let army = game.zones.battlefield.map((u) => game.objects.get(u)).find((o) => o.controller === p.id && /\bArmy\b/.test(characteristics(game, o).type) && isCreature(game, o));
    let made = '';
    if (!army) {
      army = newObject(game, { card: null, owner: p.id, controller: p.id, zone: 'battlefield', token: { name: `${v.type} Army`, pt: ['0', '0'], colors: ['B'], types: `Token Creature — ${v.type} Army`, text: '', keywords: [] } });
      game.zones.battlefield.push(army.uid);
      army.summoningSick = true; army.enteredTurn = game.turn?.number ?? 0;
      made = ` (a new ${v.type} Army token)`;
    }
    else if (!new RegExp(`\\b${v.type}\\b`).test(characteristics(game, army).type)) army.addTypes = [...(army.addTypes || []), v.type]; // "It's also a Zombie"
    putCounters(game, army, '+1/+1', n, p.id);
    if (made) (game.trig ||= []).push({ type: 'move', from: null, to: 'battlefield', oldUid: null, newUid: army.uid, card: null, face: 0, controller: p.id, owner: p.id, token: true, creature: true, land: false, keywords: [], counters: { ...army.counters } });
    if (ctx.stackUid) { const s = game.objects.get(ctx.stackUid); if (s) s.amassed = army.uid; }
    return `${p.name} amassed ${v.type}s ${n}${made}`;
  },
  // Goad (701.15): until your next turn, it attacks each combat if able, and attacks a player other
  // than you if able (combat.js goadProblem; turns.js ends it).
  goad(game, ctx, _v, eff) {
    const out = [];
    for (const t of who(game, ctx, eff.to)) {
      const o = objOf(game, t);
      if (!o || o.zone !== 'battlefield' || !characteristics(game, o).creature) continue;
      o.goadedBy = [...new Set([...(o.goadedBy || []), ctx.controller])];
      out.push(`goaded ${game.cardName(o)}`);
    }
    return out.join(', ') || null;
  },
  // Until end of turn, the target has a keyword: { grantKeyword: 'unblockable' } (Rogue's Passage).
  grantKeyword(game, ctx, k, eff) {
    const out = [];
    for (const t of who(game, ctx, eff.to)) {
      const o = objOf(game, t);
      if (!o || o.zone !== 'battlefield') continue;
      o.temp.keywords = [...new Set([...(o.temp.keywords || []), k])];
      noteSource(game, o, ctx, { keyword: k });
      out.push(k === 'unblockable' ? `${game.cardName(o)} can't be blocked this turn` : `${game.cardName(o)} gains ${k} until end of turn`);
    }
    return out.join(', ') || null;
  },
  // "After this phase, there is an additional combat phase."
  // { extraCombat: 1 } or { extraCombat: { n, main: true } } ("… followed by an additional main
  // phase"): queued after the phase this resolves in (turns.js plays them).
  extraCombat(game, ctx, v) {
    if (!game.turn) return null;
    const { n = 1, main = false, only = null } = typeof v === 'object' ? v : { n: v || 1 };
    const after = ['beginCombat', 'attackers', 'blockers', 'damage', 'endCombat'].includes(game.turn.step) ? 'combat' : 'main';
    for (let i = 0; i < n; i++) (game.turn.extraPhases ||= []).push({ after, main, ...(only && { only }) });
    return `${game.playerName(game.turn.active)} gets an additional combat phase${main ? ' and main phase' : ''}`;
  },
  // "Untap all creatures you control" ({ untapAll: 'creature.you' }); with `to`, those (target, it).
  untapAll(game, ctx, filter, eff) {
    const list = eff.to ? who(game, ctx, eff.to).map((t) => objOf(game, t)) : game.zones.battlefield.map((u) => game.objects.get(u)).filter((o) => matches(game, filter, o, { controller: ctx.controller, source: ctx.source }));
    let n = 0;
    for (const o of list) if (o?.tapped) { untapOne(game, o); n++; }
    return n ? `untapped ${n === 1 ? game.cardName(list.find((o) => !o.tapped)) : `${n} permanents`}` : null;
  },
  // "You become the monarch": you draw at the beginning of your end step; combat damage to you passes it on.
  monarch(game, ctx, _v, eff = {}) {
    const p = pl(game, eff.to ? who(game, ctx, eff.to).find((t) => isPlayerId(game, t)) : ctx.controller);
    if (!p) return null;
    if (game.monarch === p.id) return `${p.name} stays the monarch`;
    game.monarch = p.id;
    monarchChanged(game);
    return `${p.name} becomes the monarch`;
  },
  // "Mill N cards" (you, or `to`: target player / each opponent)
  mill(game, ctx, n, eff) {
    const out = [];
    for (const pid of who(game, ctx, eff.to || 'you')) {
      const p = pl(game, pid);
      if (!p) continue;
      const lib = zoneList(game, 'library', p.id);
      const uids = lib.slice(0, n);
      for (const u of uids) moveObject(game, game.objects.get(u), 'graveyard', { by: null, quiet: true });
      out.push(`${p.name} milled ${uids.length}`);
    }
    return out.join(', ') || null;
  },
  // Sacrifice the permanent this ability belongs to.
  // Vanishing and Fading (keywords.js): a counter off each upkeep; out of them, it's sacrificed
  counterTimer(game, ctx, how) {
    const o = game.objects.get(ctx.source);
    if (!o || o.zone !== 'battlefield') return null;
    const kind = how === 'fading' ? 'fade' : 'time';
    const n = o.counters?.[kind] || 0;
    if (n > 0) { o.counters[kind] = n - 1; if (!o.counters[kind]) delete o.counters[kind]; }
    if ((how === 'fading' && n === 0) || (how === 'vanishing' && n === 1)) { moveObject(game, o, 'graveyard', { by: null, quiet: true, sacrifice: true }); return `${game.cardName(o)} was sacrificed (${how})`; }
    return n > 0 ? `${game.cardName(o)}: a ${kind} counter came off (${n - 1} left)` : null;
  },
  sacrifice(game, ctx) {
    const o = game.objects.get(ctx.source);
    if (!o || o.zone !== 'battlefield' || o.controller !== ctx.controller) return null;
    moveObject(game, o, 'graveyard', { by: null, quiet: true, sacrifice: true });
    return `${game.cardName(o)} was sacrificed`;
  },
  // The defending player reveals the top card of their library; a land goes to their hand (Goblin Guide).
  revealTopLandToHand(game, ctx) {
    const p = pl(game, ctx.event?.player);
    if (!p) return null;
    const top = zoneList(game, 'library', p.id)[0];
    if (!top) return `${p.name} has no library to reveal`;
    const o = game.objects.get(top);
    const name = game.cardName(o);
    const land = /\bLand\b/.test(game.card(o.card)?.type || '');
    game.emit('reveal', { pid: p.id, card: o.card, text: `${p.name} revealed ${name} from the top of their library.` }, { by: null, manual: false });
    if (land) moveObject(game, o, 'hand', { by: null, quiet: true });
    return `${p.name} revealed ${name}${land ? ' and put it into their hand' : ''}`;
  },
  // Attach the source (an Equipment) to the target.
  attach(game, ctx) {
    const eq = game.objects.get(ctx.source);
    const t = objOf(game, ctx.targets[0]);
    if (!eq || eq.zone !== 'battlefield' || !t || t.zone !== 'battlefield') return null;
    eq.attachedTo = t.uid;
    return `${game.cardName(eq)} is now attached to ${game.cardName(t)}`;
  },
  // "Attach target Aura or Equipment you control to target creature you control." (Codsworth)
  attachTargets(game, ctx) {
    const [eq, t] = [ctx.targets[0], ctx.targets[1]].map((x) => objOf(game, x));
    if (!eq || eq.zone !== 'battlefield' || !t || t.zone !== 'battlefield' || !isCreature(game, t) || eq.uid === t.uid) return null;
    eq.attachedTo = t.uid;
    return `${game.cardName(eq)} is now attached to ${game.cardName(t)}`;
  },
  // "Create a 1/1 Ninja token, then attach this Equipment to it", living weapon, "amass Goblins 1,
  // then attach this Equipment to the amassed Army": { attachSelf: 'created' | 'amassed' }
  attachSelf(game, ctx, which) {
    const eq = game.objects.get(ctx.source);
    const st = ctx.stackUid && game.objects.get(ctx.stackUid);
    const t = st && game.objects.get(st[which]);
    if (!eq || eq.zone !== 'battlefield' || !t || t.zone !== 'battlefield' || !isCreature(game, t)) return null;
    eq.attachedTo = t.uid;
    return `${game.cardName(eq)} is now attached to ${game.cardName(t)}`;
  },
  // Ward: counter the spell or ability that targeted this, unless its controller pays the ward cost
  // (paid automatically when they can; the log says so).
  ward(game, ctx, v) {
    const src = game.objects.get(ctx.source);
    // "Ward {2}", "Ward—Pay 3 life.", "Ward—{2}, Pay 2 life."
    // a granted ward carries its cost in the keyword ("ward {2}", Sheltered by Ghosts; Thorin grants
    // "ward {1}" to a creature with its own Ward {3}: each trigger pays its own)
    const granted = typeof v === 'string' ? v : src && [...characteristics(game, src).keywords].find((k) => /^ward \{/.test(k));
    // "Ward—Waterbend {4}": artifacts and creatures can help
    const wb = !granted && /^Ward—Waterbend (\{\d+\})/m.exec(src ? characteristics(game, src).text : '');
    if (wb && ctx.event?.spell && game.objects.get(ctx.event.spell)?.zone === 'stack') {
      const who = game.playerById(game.objects.get(ctx.event.spell).controller);
      if (who && payWaterbend(game, who, wb[1])) return `${who.name} waterbent ${wb[1]} for ward`;
    }
    const m = /Ward(?:—|\s+)((?:\{[^}]+\})*)(?:,? ?Pay (\d+) life)?/i.exec(granted || (src ? characteristics(game, src).text : ''));
    const spell = ctx.event?.spell && game.objects.get(ctx.event.spell);
    if (!spell || spell.zone !== 'stack') return null;
    const p = game.playerById(spell.controller);
    // "Ward—Discard a card." (Westgate Regent), "Ward—Sacrifice a creature." …: that player chooses what to give up, or lets it be countered
    const other = p && !granted && /^Ward—(?:(Discard) (a|two|three) cards?|Sacrifice (a|an|two|three) (creature|permanent|artifact|land|enchantment)s?)\.?(?: \(|$)/m.exec(characteristics(game, src || {}).text || '');
    if (other) {
      const n = { a: 1, an: 1, two: 2, three: 3 }[other[2] || other[3]];
      const pool = other[1] ? [...zoneList(game, 'hand', p.id)] : game.zones.battlefield.filter((u) => { const o = game.objects.get(u); return o.controller === p.id && matches(game, other[4], o, { controller: p.id }); });
      const what = other[1] ? `discard ${n === 1 ? 'a card' : `${n} cards`}` : `sacrifice ${n === 1 ? `${other[3]} ${other[4]}` : `${n} ${other[4]}s`}`;
      if (pool.length >= n) {
        const r = game.objects.get(ctx.stackUid)?.resolving || {};
        if (!r.wardAsked) {
          if (!ctx.answer) return { wait: { pid: p.id, kind: 'resolve', private: false, prompt: `${ctx.name}'s ward: ${what}, or ${game.cardName(spell)} is countered`, options: [{ value: 'pay', label: what[0].toUpperCase() + what.slice(1), primary: true }, { value: 'no', label: 'Let it be countered' }], min: 1, max: 1 } };
          if ([].concat(ctx.answer)[0] === 'pay') { r.wardAsked = true; ctx = { ...ctx, answer: null }; }
        }
        if (r.wardAsked) {
          if (!ctx.answer) return { wait: { pid: p.id, kind: 'resolve', private: !!other[1], prompt: `${ctx.name}'s ward: ${what}`, options: pool.map((u) => ({ value: u, label: game.cardName(game.objects.get(u)), card: game.objects.get(u).card })), min: n, max: n } };
          const picked = [].concat(ctx.answer).filter((u) => pool.includes(u)).slice(0, n), names = picked.map((u) => game.cardName(game.objects.get(u)));
          for (const u of picked) moveObject(game, game.objects.get(u), 'graveyard', { by: p.id, quiet: true, ...(!other[1] && { sacrifice: true }) });
          if (other[1] && picked.length) record(game, { type: 'discards', pid: p.id, n: picked.length });
          return `${p.name} ${other[1] ? 'discarded' : 'sacrificed'} ${names.join(', ')} for ward`;
        }
      }
    }
    if (m && p && (m[1] || m[2])) {
      const life = Number(m[2] || 0);
      const pay = m[1] ? solve(parseCost(m[1]), { pool: poolFor(game, p), sources: sourcesFor(game, manaSources(game, p.id), null), life: p.life, x: 0 }) : {};
      if (pay && p.life >= life) {
        if (m[1]) applyPayment(game, p, pay);
        if (life) p.life -= life;
        return `${p.name} paid ${[m[1], life && `${life} life`].filter(Boolean).join(' and ')} for ward`;
      }
    }
    return EFFECTS.counter(game, { ...ctx, targets: [spell.uid] });
  },
  // "Target creature has base power and toughness 5/5 until end of turn" (layer 7b, cleared at cleanup)
  basePt(game, ctx, pt, eff) {
    const out = [];
    for (const t of who(game, ctx, eff.to)) {
      const o = objOf(game, t);
      if (!o || o.zone !== 'battlefield') continue;
      o.temp = { ...o.temp, pt: [...pt] };
      out.push(`${game.cardName(o)} has base power and toughness ${pt[0]}/${pt[1]} until end of turn`);
    }
    return out.join(', ') || null;
  },
  // "Counter target spell unless its controller pays {2}" (Mana Leak style), and ward: when they can
  // pay, the spell's controller is asked whether to (the log says what they chose). { counterUnless: '{2}' }
  counterUnless(game, ctx, cost, eff) {
    const out = [];
    for (const uid of ctx.targets) {
      const spell = game.objects.get(uid);
      if (!spell || spell.zone !== 'stack') continue;
      const p = game.playerById(spell.controller);
      if (typeof cost === 'number') cost = `{${Math.max(0, cost)}}`; // {X}, "{1} for each …" (withAmounts)
      const pay = p && solve(parseCost(cost), { pool: poolFor(game, p), sources: sourcesFor(game, manaSources(game, p.id), null), life: p.life, x: 0 });
      // one spell: its controller chooses whether to pay (they may keep their mana); several: paid when they can
      if (pay && ctx.targets.length === 1 && !ctx.answer) {
        const nm = game.cardName(spell);
        return { wait: { pid: p.id, kind: 'resolve', private: false, prompt: `${ctx.name}: pay ${cost} so ${nm} isn't countered?`, options: [{ value: 'pay', label: `Pay ${cost}`, primary: true }, { value: 'no', label: `Don't pay (${nm} is countered)` }], min: 1, max: 1 } };
      }
      if (pay && (ctx.targets.length > 1 || [].concat(ctx.answer)[0] === 'pay')) { applyPayment(game, p, pay); out.push(`${p.name} paid ${cost} so ${game.cardName(spell)} isn't countered`); continue; }
      if (pay) out.push(`${p.name} chose not to pay ${cost}`);
      out.push(EFFECTS.counter(game, { ...ctx, targets: [uid] }, true, { exile: eff?.exile })); // "exile it instead" (Reject)
    }
    return out.filter(Boolean).join(', ') || null;
  },
  // "You get {E}{E} (two energy counters)": counters on the player ({ getEnergy: n })
  getEnergy(game, ctx, n) {
    const p = pl(game, ctx.controller);
    n = Math.max(0, Number(n) || 0);
    if (!p || !n) return null;
    p.counters ||= {};
    p.counters.energy = (p.counters.energy || 0) + n;
    return `${p.name} got ${'{E}'.repeat(Math.min(n, 10))}${n > 10 ? ` (${n})` : ''} (${p.counters.energy} energy)`;
  },
  // "You may pay {2}. If you do, …" ({ mayPay: '{2}', mark }) and "you may pay {X}, where X is less than or
  // equal to the amount of life you gained. If you do, draw X cards." ({ mayPay: { xUpTo: <amount> }, mark }:
  // the X paid is 'paidX'). Asked only when the controller can pay.
  mayPay(game, ctx, v, eff) {
    const p = pl(game, ctx.controller);
    if (!p) return null;
    // energy: "you may pay {E}{E}. If you do, …" (player energy counters)
    if (typeof v === 'string' && /^(?:\{E\})+$/.test(v)) {
      const n = v.length / 3;
      if ((p.counters?.energy || 0) < n) return `${p.name} has too little energy to pay ${v}`;
      if (!ctx.answer) return { wait: { pid: p.id, kind: 'resolve', private: false, prompt: `${ctx.name}: pay ${v}? (you have ${p.counters.energy})`, options: [{ value: 'pay', label: `Pay ${v}`, primary: true }, { value: 'no', label: "Don't pay" }], min: 1, max: 1 } };
      if ([].concat(ctx.answer)[0] !== 'pay') return `${p.name} didn't pay ${v}`;
      p.counters.energy -= n;
      markPaid(game, ctx, eff);
      return `${p.name} paid ${v}`;
    }
    const r = game.objects.get(ctx.stackUid)?.resolving;
    const sources = sourcesFor(game, manaSources(game, p.id), null);
    const can = (cost) => solve(parseCost(cost), { pool: poolFor(game, p), sources, life: p.life, x: 0 });
    if (typeof v === 'object' && v) { // {X}: the most it can pay, up to the cap
      // `color`: "pay any amount of {R}" (Leyline Tyrant): X of that colour, up to what can be paid
      const cost = (x) => (v.color ? `{${v.color}}`.repeat(x) : `{${x}}`);
      const cap = Math.max(0, v.color ? Math.min(30, Number(v.xUpTo) || 30) : Number(v.xUpTo) || 0);
      const xs = []; for (let x = cap; x >= 1; x--) if (can(cost(x))) xs.push(x);
      if (!xs.length) return `${p.name} can't pay`;
      if (!ctx.answer) return { wait: { pid: p.id, kind: 'resolve', private: false, prompt: v.color ? `${ctx.name}: pay any amount of {${v.color}}?` : `${ctx.name}: pay {X} (up to ${cap})?`, options: [...xs.map((x, i) => ({ value: String(x), label: `Pay ${cost(x)}`, primary: i === 0 })), { value: 'no', label: "Don't pay" }], min: 1, max: 1 } };
      const x = Number([].concat(ctx.answer)[0]) || 0;
      const pay = x && xs.includes(x) && can(cost(x));
      if (!pay) return `${p.name} didn't pay`;
      applyPayment(game, p, pay);
      if (r) r.paidX = x;
      markPaid(game, ctx, eff);
      return `${p.name} paid ${cost(x)}`;
    }
    const pay = can(v);
    if (!pay) return `${p.name} can't pay ${v}`;
    if (!ctx.answer) return { wait: { pid: p.id, kind: 'resolve', private: false, prompt: `${ctx.name}: pay ${v}?`, options: [{ value: 'pay', label: `Pay ${v}`, primary: true }, { value: 'no', label: "Don't pay" }], min: 1, max: 1 } };
    if ([].concat(ctx.answer)[0] !== 'pay') return `${p.name} didn't pay ${v}`;
    applyPayment(game, p, pay);
    markPaid(game, ctx, eff);
    return `${p.name} paid ${v}`;
  },
  // "Put that many ribbon counters on this creature. Then if there are three or more ribbon counters on
  // this creature, remove those counters and untap it." ({ counterThreshold: { kind, n, untap } }, Prize Pig)
  counterThreshold(game, ctx, spec) {
    const o = game.objects.get(ctx.source);
    if (!o || o.zone !== 'battlefield' || (o.counters?.[spec.kind] || 0) < spec.n) return null;
    delete o.counters[spec.kind];
    if (spec.untap) untapOne(game, o);
    return `${game.cardName(o)}: ${spec.kind} counters removed${spec.untap ? ', untapped' : ''}`;
  },
  // "The player to your right gains control of this artifact." (Hithlain Rope) { passControl: 'rightPlayer' }
  passControl(game, ctx, to) {
    const o = game.objects.get(ctx.source);
    const pid = who(game, ctx, to)[0];
    if (!o || o.zone !== 'battlefield' || !pid || pid === o.controller) return null;
    setController(game, o, pid);
    return `${game.playerName(pid)} gained control of ${game.cardName(o)}`;
  },
  // Devour: "As this enters, you may sacrifice any number of Foods. It enters with three times that many
  // +1/+1 counters on it." ({ devour: { filter, n, label } }: as it enters, by its trigger)
  devour(game, ctx, spec) {
    const src = game.objects.get(ctx.source);
    return eachPlayerPicks(game, ctx, [ctx.controller], 99, {
      optional: true,
      options: (pid) => game.zones.battlefield.filter((u) => { const o = game.objects.get(u); return u !== ctx.source && o.controller === pid && matches(game, spec.filter, o, { controller: pid, source: ctx.source }); }),
      prompt: () => `${ctx.name}: devour — sacrifice any number of ${spec.label || 'creatures'}`,
      apply: (pid, picked) => {
        for (const u of picked) moveObject(game, game.objects.get(u), 'graveyard', { by: pid, quiet: true, sacrifice: true });
        if (picked.length && src?.zone === 'battlefield') putCounters(game, src, '+1/+1', picked.length * (spec.n || 1), pid);
        return `${game.playerName(pid)} devoured ${picked.length}`;
      },
    });
  },
  // "sacrifice it unless you discard a card (at random)" (Masticore, Balduvian Horde): { mayDiscard: { random? }, mark }
  mayDiscard(game, ctx, v, eff) {
    const p = pl(game, ctx.controller);
    const hand = p ? zoneList(game, 'hand', p.id) : [];
    if (!p || !hand.length) return `${p?.name || 'They'} had no card to discard`;
    const random = !!(v && v.random);
    if (!ctx.answer) return { wait: { pid: p.id, kind: 'resolve', private: !random, prompt: `${ctx.name}: discard a card${random ? ' at random' : ''}? If you don't, it's sacrificed.`, options: random ? [{ value: 'yes', label: 'Discard a card at random', primary: true }, { value: 'no', label: "Don't (sacrifice it)" }] : [...hand.map((u) => ({ value: u, label: game.cardName(game.objects.get(u)), card: game.objects.get(u).card })), { value: 'no', label: "Don't (sacrifice it)" }], min: 1, max: 1 } };
    const ans = [].concat(ctx.answer)[0];
    const u = random ? (ans === 'yes' ? hand[Math.floor(rand() * hand.length)] : null) : hand.includes(ans) ? ans : null;
    if (!u) return `${p.name} didn't discard`;
    const name = game.cardName(game.objects.get(u));
    moveObject(game, game.objects.get(u), 'graveyard', { by: p.id, quiet: true });
    (game.trig ||= []).push({ type: 'discards', pid: p.id, n: 1 });
    markPaid(game, ctx, eff);
    return `${p.name} discarded ${name}`;
  },
  // Dark Confidant: "reveal the top card of your library and put that card into your hand. You lose life equal to its mana value."
  revealTopLoseMv(game, ctx) {
    const p = pl(game, ctx.controller);
    const top = p && zoneList(game, 'library', p.id)[0];
    if (!top) return null;
    const o = game.objects.get(top);
    const name = game.cardName(o), mv = manaValueOf(game, o);
    game.emit('reveal', { pid: p.id, cards: [o.card], text: `${p.name} revealed ${name} (${ctx.name}).` }, { by: null, manual: false });
    moveObject(game, o, 'hand', { by: p.id, quiet: true });
    if (mv > 0) { p.life -= mv; p.lostLifeThisTurn = true; }
    return `${p.name} put ${name} into their hand and lost ${mv} life`;
  },
  // "Untap up to five lands." (Peregrine Drake): the controller's tapped lands, up to N of them
  untapLands(game, ctx, n) {
    const lands = game.zones.battlefield.map((u) => game.objects.get(u)).filter((o) => o.tapped && o.controller === ctx.controller && /\bLand\b/.test(characteristics(game, o).type)).slice(0, Number(n) || 0);
    for (const o of lands) untapOne(game, o);
    return lands.length ? `untapped ${lands.length} land${lands.length === 1 ? '' : 's'}` : null;
  },
  // "Look at target opponent's hand." (Telepathic Spies): the controller gets the table's look-at-a-hand panel
  lookAtHand(game, ctx, _v, eff) {
    const me = pl(game, ctx.controller);
    const out = [];
    for (const pid of who(game, ctx, eff.to || 'target').filter((t) => isPlayerId(game, t))) {
      const hand = zoneList(game, 'hand', pid);
      if (me && hand.length) me.peek = { uids: [...hand], from: 'hand', of: pid, reason: ctx.name };
      game.emit('peek', { pid: ctx.controller, of: pid, from: 'hand', text: `${game.playerName(ctx.controller)} looks at ${game.playerName(pid)}'s hand (${ctx.name}).` }, { by: null, manual: false });
      out.push(`${game.playerName(ctx.controller)} looked at ${game.playerName(pid)}'s hand`);
    }
    return out.join(', ') || null;
  },
  // "Bolster N": N +1/+1 counters on the creature you control with the least toughness (you choose among ties)
  bolster(game, ctx, n) {
    n = Number(n) || 0;
    const mine = game.zones.battlefield.map((u) => game.objects.get(u)).filter((o) => o.controller === ctx.controller && characteristics(game, o).creature);
    if (!n || !mine.length) return null;
    const least = Math.min(...mine.map((o) => characteristics(game, o).toughness || 0));
    const tied = mine.filter((o) => (characteristics(game, o).toughness || 0) === least);
    let pick = tied[0];
    if (tied.length > 1) {
      const ans = [].concat(ctx.answer ?? [])[0];
      if (!ans) return { wait: { pid: ctx.controller, kind: 'resolve', private: false, prompt: `${ctx.name}: bolster ${n} — which creature with the least toughness?`, options: tied.map((o) => ({ value: o.uid, label: game.cardName(o), card: o.card })), min: 1, max: 1 } };
      pick = tied.find((o) => o.uid === ans) || tied[0];
    }
    putCounters(game, pick, '+1/+1', n, ctx.controller);
    return `${game.cardName(pick)} got ${n} +1/+1 counter${n === 1 ? '' : 's'} (bolster ${n})`;
  },
  // Explore (a Map token): reveal the top card; a land goes to hand, otherwise a +1/+1 counter on the
  // creature and its controller may put the revealed card into their graveyard.
  explore(game, ctx, _v, eff) {
    const o = objOf(game, who(game, ctx, eff.to ?? (ctx.part.target ? 'target' : 'self'))[0]);
    if (!o || o.zone !== 'battlefield') return null;
    const p = pl(game, o.controller);
    if (!p) return null;
    const top = game.objects.get(zoneList(game, 'library', p.id)[0]);
    const name = game.cardName(o);
    if (ctx.answer) {
      putCounters(game, o, '+1/+1', 1, o.controller);
      const toYard = ctx.answer[0] === 'graveyard' && top;
      if (toYard) moveObject(game, top, 'graveyard', { by: null, quiet: true });
      return `${name} explored: a +1/+1 counter${toYard ? `, and ${game.cardName(top)} went to the graveyard` : ', the card stays on top'}`;
    }
    if (!top) { putCounters(game, o, '+1/+1', 1, o.controller); return `${name} explored (empty library): a +1/+1 counter`; }
    const card = game.card(top.card);
    game.emit('reveal', { pid: p.id, card: top.card, text: `${p.name} revealed ${card?.name || 'a card'} (explore).` }, { by: null, manual: false });
    if (/\bLand\b/.test(card?.type || '')) { moveObject(game, top, 'hand', { by: null, quiet: true }); return `${name} explored: ${card.name} went to ${p.name}'s hand`; }
    return { wait: { pid: p.id, kind: 'resolve', prompt: `${name} explores: ${card?.name || 'the revealed card'} — keep it on top, or put it into your graveyard?`, options: [{ value: 'top', label: 'Keep it on top' }, { value: 'graveyard', label: 'Into the graveyard', card: top.card }], min: 1, max: 1 } };
  },
  // "~ becomes an artifact creature until end of turn" (crew): { becomeCreature: 'self' }
  becomeCreature(game, ctx, to) {
    const os = who(game, ctx, to === true ? 'self' : to).map((x) => objOf(game, x)).filter((o) => o && o.zone === 'battlefield');
    for (const o of os) o.temp = { ...o.temp, creature: true };
    if (to === 'self' || to === true) for (const o of os) record(game, { type: 'crewed', uid: o.uid, controller: o.controller }); // "Whenever this Vehicle becomes crewed" (Mobilizer Mech)
    return os.length ? `${os.map((o) => game.cardName(o)).join(', ')} became an artifact creature until end of turn` : null;
  },
  // "Until end of turn, this land becomes a 3/3 red and green Elemental creature with hexproof. It's
  // still a land." { animate: { pt: [3, 3], types: ['Elemental'], colors: ['R', 'G'], keywords: ['hexproof'], artifact? }, to? }
  animate(game, ctx, spec, eff) {
    const out = [];
    for (const t of who(game, ctx, eff.to)) {
      const o = objOf(game, t);
      if (!o || o.zone !== 'battlefield') continue;
      const { lasting, ...anim } = spec;
      const pt = spec.pt.map((v) => (v === 'lastRoll' ? game.lastRoll?.result ?? 0 : v)); // "an X/X …, where X is the result" (Ebony Fly)
      if (lasting) o.animated = { ...anim, pt };
      else o.temp = { ...o.temp, animate: { ...anim, pt } };
      out.push(`${game.cardName(o)} became a ${pt.join('/')} creature${lasting ? '' : ' until end of turn'}`);
    }
    return out.join('; ') || null;
  },
  // Earthbend N: "Target land you control becomes a 0/0 creature with haste that's still a land. Put N
  // +1/+1 counters on it. When it dies or is exiled, return it to the battlefield tapped." { earthbend: n }
  earthbend(game, ctx, n, eff) {
    const out = [];
    for (const t of who(game, ctx, eff.to)) {
      const o = objOf(game, t);
      if (!o || o.zone !== 'battlefield' || !(n >= 0)) continue;
      o.animated = { pt: [0, 0], keywords: ['haste'] };
      o.earthbent = true;
      putCounters(game, o, '+1/+1', n, ctx.controller);
      out.push(`${game.cardName(o)} was earthbent: a creature with haste and ${n} +1/+1 counter${n === 1 ? '' : 's'}`);
    }
    if (out.length) noteBend(game, ctx.controller, 'earth');
    return out.join('; ') || null;
  },
  // "Prevent the next 2 damage that would be dealt to any target this turn": { preventNext: 2, to: 'target' | 'self' | 'you' }
  preventNext(game, ctx, v, eff) {
    const n = typeof v === 'object' ? countOf(game, v.forEach, ctx) * (v.times ?? 1) : v;
    const out = [];
    for (const t of who(game, ctx, eff.to)) {
      const key = isPlayerId(game, t) ? t : objOf(game, t)?.uid;
      if (!key || n <= 0) continue;
      addShield(game, key, n);
      out.push(`the next ${n} damage to ${isPlayerId(game, t) ? pl(game, t)?.name : game.cardName(objOf(game, t))} this turn will be prevented`);
    }
    return out.join('; ') || null;
  },
  // Fight: two creatures each deal damage equal to their power to the other. { fight: 'targets' } (the
  // part's two targets), 'self' or 'eventObject' (that creature fights the target). Nothing happens
  // unless both are still creatures on the battlefield.
  fight(game, ctx, from) {
    const [a, b] = from === 'targets' ? [ctx.targets[0], ctx.targets[1]].map((t) => objOf(game, t)) : [who(game, ctx, from)[0], objOf(game, who(game, ctx, 'target')[0])].map((x) => (typeof x === 'string' ? objOf(game, x) : x));
    const live = (x) => x && x.zone === 'battlefield' && characteristics(game, x).creature;
    if (!live(a) || !live(b) || a.uid === b.uid) return null;
    const pa = Math.max(0, characteristics(game, a).power || 0), pb = Math.max(0, characteristics(game, b).power || 0);
    dealDamage(game, a, b.uid, pa, { controller: a.controller });
    dealDamage(game, b, a.uid, pb, { controller: b.controller });
    return `${game.cardName(a)} fought ${game.cardName(b)}`;
  },
  // "deals damage equal to its power": { bite: 'targets' } (the first target to the second), or
  // 'self' / 'eventObject' / 'target1' (that creature to `to`, the target by default).
  bite(game, ctx, from, eff) {
    let src = from === 'targets' ? objOf(game, ctx.targets[0]) : (() => { const x = who(game, ctx, from)[0]; return typeof x === 'string' ? objOf(game, x) : x; })();
    // it left the battlefield ("When Juri dies, it deals damage equal to its power"): as it last was
    if (!src && from !== 'targets' && ctx.event?.snap && [ctx.source, ctx.event.subject].includes(ctx.event.snap.uid)) src = ctx.event.snap;
    if (!src || src.zone !== 'battlefield') return null;
    const n = Math.max(0, characteristics(game, src).power || 0);
    const victims = from === 'targets' ? [ctx.targets[1]].filter((t) => t != null) : who(game, ctx, eff.to);
    // "Create a 1/1 Elf Warrior for each 1 of excess damage" (Windswift Slice): { excessToken: spec }
    if (eff.excessToken) {
      const v = objOf(game, victims[0]);
      const left = v?.zone === 'battlefield' && isCreature(game, v) ? Math.max(0, (characteristics(game, v).toughness || 0) - (v.damage || 0)) : 0;
      const said = dealDamage(game, src, v?.uid ?? victims[0], n, { controller: src.controller });
      const excess = v && said ? Math.max(0, n - left) : 0;
      const made = excess ? EFFECTS.createToken(game, ctx, { ...eff.excessToken, n: excess }, {}) : null;
      return [said, made].filter(Boolean).join('; ') || null;
    }
    return victims.map((t) => dealDamage(game, src, typeof t === "string" ? t : t.uid, n, { controller: src.controller })).filter(Boolean).join(', ') || null;
  },
  // "Choose a creature type." (Kindred Dominance, Distant Melody): the controller picks; the spell (or
  // ability) keeps it for its later effects ("of the chosen type", "that aren't of the chosen type").
  chooseType(game, ctx) {
    const o = game.objects.get(ctx.stackUid);
    if (!o) return null;
    if (ctx.answer) {
      o.chosenType = cleanType([].concat(ctx.answer)[0]) || creatureTypesOf(game, ctx.controller)[0] || 'Human';
      return `${game.playerName(ctx.controller)} chose ${o.chosenType}`;
    }
    const types = creatureTypesOf(game, ctx.controller).slice(0, 12);
    if (types.length <= 1) { o.chosenType = types[0] || 'Human'; return `${game.playerName(ctx.controller)} chose ${o.chosenType}`; }
    return { wait: { pid: ctx.controller, kind: 'resolve', prompt: `${ctx.name}: choose a creature type`, options: types.map((t) => ({ value: t, label: t })), min: 1, max: 1 } };
  },
  // "Return a creature card from your graveyard to the battlefield" (chosen as it resolves, not targeted):
  // { fromGraveyard: { cards: { any: ['Creature'] }, to: 'battlefield' | 'hand', whose: 'you' | 'any', n } }
  fromGraveyard(game, ctx, spec) {
    const p = pl(game, ctx.controller);
    if (!p) return null;
    const options = graveyardOptions(game, p.id, spec.cards || {}, spec.whose || 'you');
    if (!options.length) return 'no card to return';
    if (!ctx.answer) return { wait: { pid: p.id, kind: 'resolve', prompt: `${ctx.name}: choose ${spec.n > 1 ? `up to ${spec.n} cards` : 'a card'} from ${spec.whose === 'any' ? 'a graveyard' : 'your graveyard'} to put ${spec.to === 'hand' ? 'into your hand' : 'onto the battlefield'}`, options, min: 1, max: Math.min(spec.n || 1, options.length) } };
    return graveyardPut(game, p.id, { cards: spec.cards || {}, whose: spec.whose || 'you', to: spec.to || 'battlefield', n: spec.n || 1, tapped: spec.tapped }, [].concat(ctx.answer));
  },
  // Put a card into its owner's library: { tuck: 'bottom' | 'top', to: 'self' | 'target' } ("put The Balrog on
  // the bottom of its owner's library"; "put target instant or sorcery card from your graveyard on top of your library").
  tuck(game, ctx, where, eff) {
    const out = [];
    for (const t of who(game, ctx, eff.to || 'self')) {
      const o = objOf(game, t);
      if (!o || isPlayerId(game, t) || o.zone === 'library') continue;
      const at = where === 'lastRoll' ? game.lastRoll?.result ?? 0 : { top: 0, second: 1, third: 2, fourth: 3, fifth: 4 }[where] ?? -1; // 'lastRoll': "just beneath the top X cards" (Underdark Rift)
      moveObject(game, o, 'library', { by: null, quiet: true, index: at });
      out.push(`put ${game.cardName(o)} ${at < 0 ? 'on the bottom of' : at === 0 ? 'on top of' : `${where} from the top of`} its owner's library`);
    }
    return out.join(', ') || null;
  },
  // "Destroy all Equipment attached to that creature" (Fires of Mount Doom): { destroyAttached: 'Equipment' }
  destroyAttached(game, ctx, kind, eff) {
    const out = [];
    for (const t of who(game, ctx, eff.to)) {
      for (const o of game.zones.battlefield.map((u) => game.objects.get(u)).filter((x) => x.attachedTo === t && new RegExp(`\\b${kind}\\b`).test(characteristics(game, x).type))) {
        if (hasKeyword(game, o, 'indestructible')) continue;
        moveObject(game, o, 'graveyard', { by: null, quiet: true });
        out.push(`destroyed ${game.cardName(o)}`);
      }
    }
    return out.join(', ') || null;
  },
  // "Each player searches their library for a basic land card, puts it onto the battlefield, then shuffles."
  searchEach(game, ctx, spec) {
    const pids = game.players.filter((p) => !p.lost).map((p) => p.id);
    return eachPlayerPicks(game, ctx, pids, 1, {
      optional: true,
      options: (pid) => searchOptions(game, pid, { type: spec.type || 'Basic Land' }).map((x) => x.value),
      prompt: () => `${ctx.name}: search your library for ${/^[AEIOU]/i.test(spec.type || 'Basic Land') ? 'an' : 'a'} ${(spec.type || 'basic land').toLowerCase()} card`,
      apply: (pid, picked) => {
        const names = picked.map((u) => game.cardName(game.objects.get(u)));
        for (const u of picked) { const { obj } = moveObject(game, game.objects.get(u), 'battlefield', { by: pid, quiet: true }); if (obj && spec.tapped) obj.tapped = true; }
        shuffleLibrary(game, pid);
        return picked.length ? `${game.playerName(pid)} put ${names.join(', ')} onto the battlefield` : `${game.playerName(pid)} found nothing`;
      },
    });
  },
  // "Until your next turn, those creatures can't block": { cantBlockUntilYourTurn: true, to }
  cantBlockUntilYourTurn(game, ctx, _v, eff) {
    const list = who(game, ctx, eff.to).map((t) => objOf(game, t)).filter((o) => o?.zone === 'battlefield');
    for (const o of list) o.cantBlockUntil = { pid: ctx.controller, after: game.turn?.number ?? 0 };
    return list.length ? `${list.length} creature${list.length === 1 ? '' : 's'} can't block until ${game.playerName(ctx.controller)}'s next turn` : null;
  },
  // "Whenever one or more creatures you control deal combat damage to one or more players this turn, you
  // become the monarch" (Forth Eorlingas!): combat.js reads game.turn.monarchOnDamage
  monarchOnDamageThisTurn(game, ctx) {
    if (!game.turn) return null;
    (game.turn.monarchOnDamage ||= {})[ctx.controller] = true;
    return `this turn, ${game.playerName(ctx.controller)} becomes the monarch when their creatures deal combat damage to a player`;
  },
  // Living Death: each player exiles the creature cards from their graveyard, sacrifices their creatures,
  // then puts the exiled cards onto the battlefield.
  livingDeath(game) {
    const back = [];
    for (const p of game.players.filter((x) => !x.lost)) for (const u of zoneList(game, 'graveyard', p.id).filter((u) => /\bCreature\b/.test(game.card(game.objects.get(u).card)?.type || ''))) {
      const { obj } = moveObject(game, game.objects.get(u), 'exile', { by: null, quiet: true });
      if (obj) back.push([obj, p.id]);
    }
    const dead = game.zones.battlefield.map((u) => game.objects.get(u)).filter((o) => isCreature(game, o));
    for (const o of dead) moveObject(game, o, 'graveyard', { by: o.controller, quiet: true, sacrifice: true });
    for (const [o, pid] of back) moveObject(game, o, 'battlefield', { by: null, quiet: true, controller: pid });
    return `${dead.length} creature${dead.length === 1 ? '' : 's'} sacrificed, ${back.length} returned from exile`;
  },
  // "The Ring tempts you": choose a creature you control as your Ring-bearer (it may be the same one); the
  // Ring gains its next ability (RING_TEXT; the abilities: layers.js, combat.js, triggers.js RING_TRIGGERS).
  ringTempts(game, ctx) {
    const p = pl(game, ctx.controller);
    if (!p) return null;
    const mine = game.zones.battlefield.filter((u) => { const o = game.objects.get(u); return o.controller === p.id && isCreature(game, o); });
    if (!ctx.answer && mine.length > 1) {
      const cur = ringBearerOf(game, p.id);
      return { wait: { pid: p.id, kind: 'resolve', prompt: `${ctx.name}: the Ring tempts you. Choose your Ring-bearer`, options: mine.map((u) => ({ value: u, label: `${game.cardName(game.objects.get(u))}${u === cur ? ' (your Ring-bearer now)' : ''}`, card: game.objects.get(u).card })), min: 1, max: 1 } };
    }
    const pick = ctx.answer ? [].concat(ctx.answer)[0] : mine[0];
    const bearer = mine.includes(pick) ? pick : null;
    p.ring = { level: Math.min(4, (p.ring?.level || 0) + 1), times: (p.ring?.times || 0) + 1, bearer };
    const text = RING_TEXT.slice(0, p.ring.level).join(' ');
    p.emblems = [...(p.emblems || []).filter((e) => !e.ring), { from: 'The Ring', text, ring: true }];
    (game.trig ||= []).push({ type: 'ringTempts', pid: p.id, bearer });
    return `the Ring tempts ${p.name}${bearer ? `: ${game.cardName(game.objects.get(bearer))} is their Ring-bearer` : ' (no creature to bear it)'}${p.ring.times > 1 ? ` (${p.ring.times} times this game)` : ''}`;
  },
  // the Ring's third ability: the creature that blocked the Ring-bearer is sacrificed at end of combat
  sacrificeAtEndCombat(game, ctx, v) {
    const o = game.objects.get(v === 'self' ? ctx.source : ctx.event?.blocker); // 'self': "When ~ attacks or blocks, sacrifice it at end of combat" (Mardu Blazebringer)
    if (!o || o.zone !== 'battlefield') return null;
    o.sacrificeAtEndCombat = game.turn?.number ?? 0;
    return `${game.cardName(o)} will be sacrificed at end of combat`;
  },
  // "You gain hexproof until end of turn" (The Needs of the Many): targets.js targetable
  playerShield(game, ctx, v) {
    if (!game.turn) return null;
    (game.turn.playerShield ||= {})[ctx.controller] = game.turn.playerShield?.[ctx.controller] === 'shroud' ? 'shroud' : v;
    return `${game.playerName(ctx.controller)} has ${v} until end of turn`;
  },
  // "destroy that creature at end of combat" (Cockatrice): combat.js endCombat
  destroyAtEndCombat(game, ctx, v, eff) {
    const list = who(game, ctx, eff.to).map((t) => objOf(game, t)).filter((o) => o?.zone === 'battlefield');
    for (const o of list) o.destroyAtEndCombat = { turn: game.turn?.number ?? 0, by: ctx.source, controller: ctx.controller };
    return list.length ? `${list.map((o) => game.cardName(o)).join(', ')} will be destroyed at end of combat` : null;
  },
  // Proliferate: choose any number of permanents and players with counters; each gets another
  // counter of each kind already there. { proliferate: n } (n times; default once)
  proliferate(game, ctx, n) {
    const objs = game.zones.battlefield.filter((u) => Object.values(game.objects.get(u).counters || {}).some((k) => k > 0));
    const pls = game.players.filter((p) => !p.lost && (p.poison > 0 || Object.values(p.counters || {}).some((k) => k > 0))).map((p) => p.id);
    const opts = [...objs, ...pls];
    if (!opts.length) return 'nothing to proliferate';
    if (!ctx.answer) {
      return { wait: { pid: ctx.controller, kind: 'resolve', prompt: `${ctx.name}: proliferate${Number(n) > 1 ? ` (${n} times)` : ''}: choose permanents and players to get another counter of each kind`, options: opts.map((u) => ({ value: u, label: targetName(game, u), card: game.objects.get(u)?.card })), min: 0, max: opts.length } };
    }
    const times = Math.max(1, Number(n) || 1);
    const chosen = [].concat(ctx.answer).filter((u) => opts.includes(u));
    for (let i = 0; i < times; i++) {
      for (const u of chosen) {
        const p = game.playerById(u);
        if (p) { if (p.poison > 0) p.poison += 1; for (const k of Object.keys(p.counters || {})) if (p.counters[k] > 0) p.counters[k] += 1; continue; }
        const o = game.objects.get(u);
        if (o?.zone === 'battlefield') for (const k of Object.keys(o.counters)) if (o.counters[k] > 0) putCounters(game, o, k, 1, ctx.controller);
      }
    }
    return chosen.length ? `proliferated ${chosen.map((u) => targetName(game, u)).join(', ')}${times > 1 ? ` ${times} times` : ''}` : 'proliferated nothing';
  },
  // "Return all creatures that aren't of the chosen type to their owners' hands": { bounceAll: filter }
  bounceAll(game, ctx, filter) {
    const all = game.zones.battlefield.map((u) => game.objects.get(u)).filter((o) => matches(game, filter, o, ctx));
    for (const o of all) moveObject(game, o, 'hand', { by: null, quiet: true });
    return all.length ? `returned ${all.map((o) => game.cardName(o)).join(', ')} to their owners' hands` : 'nothing to return';
  },
  // "Look at the top card of your library. If it's a creature card of the chosen type, you may reveal
  // it and put it into your hand." (Herald's Horn): { topToHandIf: filter-words } — the card's type
  // line has every word (chosenType: the source's chosen type); taken when it does.
  topToHandIf(game, ctx, words) {
    const p = pl(game, ctx.controller);
    const top = p && game.objects.get(zoneList(game, 'library', p.id)[0]);
    if (!top) return null;
    const card = game.card(top.card);
    const type = String(card?.faces?.[0]?.type ?? card?.type ?? '');
    const changeling = (card?.keywords || []).some((k) => /^changeling$/i.test(k)) && /\bCreature\b/.test(type);
    const chosen = game.objects.get(ctx.source)?.chosenType;
    const ok = [].concat(words).every((w) => (w === 'chosenType' ? !!chosen && (new RegExp(`\\b${chosen}\\b`).test(type) || changeling) : new RegExp(`\\b${w}\\b`).test(type)));
    if (!ok) return `${p.name} looked at the top card of their library and left it there`;
    game.emit('reveal', { pid: p.id, card: top.card, text: `${p.name} revealed ${card?.name || 'a card'} and put it into their hand.` }, { by: null, manual: false });
    moveObject(game, top, 'hand', { by: null, quiet: true });
    return `${p.name} put ${card?.name || 'a card'} into their hand`;
  },
  // Exile the top N cards of your library; you may play them this turn (Junk token, impulse draw),
  // or until the end of your next turn: { impulse: n, untilNext: true }.
  impulse(game, ctx, n, eff) {
    const p = pl(game, ctx.controller);
    if (!p) return null;
    // "until your next end step": this turn on your own turn, else through your next turn
    if (eff?.untilEndStep) eff = { ...eff, untilNext: game.turn?.active !== p.id };
    const names = [];
    // `each`: the top of each player's library (Lidless Gaze); `anyMana`: mana of any type can be spent on them
    const tops = eff?.each ? game.players.filter((x) => !x.lost).flatMap((x) => zoneList(game, 'library', x.id).slice(0, n)) : zoneList(game, 'library', p.id).slice(0, n);
    for (const u of tops) {
      const { obj } = moveObject(game, game.objects.get(u), 'exile', { by: null, quiet: true });
      if (obj) { obj.playableBy = { pid: p.id, turn: game.turn?.number, ...(eff?.free && { free: true }), ...(eff?.untilNext && { untilNext: true }), ...(eff?.whileExiled && { whileExiled: true }), ...(eff?.anyMana && { anyMana: true }), ...(eff?.onPlayDamageEach && { onPlay: { damageEach: eff.onPlayDamageEach, name: ctx.name } }) }; names.push(game.cardName(obj)); }
    }
    return names.length ? `${p.name} exiled ${names.join(', ')} and may play ${names.length === 1 ? 'it' : 'them'} ${eff?.whileExiled ? 'for as long as they stay exiled' : eff?.untilNext ? 'until the end of their next turn' : 'this turn'}` : null;
  },
  // A token that's a copy of the target (or of the source): { copyToken: n } or { copyToken: n, to: 'self' }.
  // Melee: +1/+1 for each opponent you attacked with a creature this combat (a planeswalker's or battle's
  // attack doesn't count the player)
  melee(game, ctx) {
    const src = game.objects.get(ctx.source);
    if (!src || src.zone !== 'battlefield') return null;
    const opps = new Set(game.zones.battlefield.map((u) => game.objects.get(u)).filter((o) => o.controller === ctx.controller && o.attacking && !o.attackPerm && o.attacking !== ctx.controller).map((o) => o.attacking));
    if (!opps.size) return null;
    return EFFECTS.pump(game, ctx, [opps.size, opps.size], { to: 'self' });
  },
  // Myriad: for each opponent other than the defending player, a token copy tapped and attacking them,
  // exiled at end of combat (combat.js endCombat)
  myriad(game, ctx) {
    const src = game.objects.get(ctx.source);
    if (!src || src.zone !== 'battlefield' || !game.combat) return null;
    const out = [];
    for (const opp of game.players.filter((x) => x.id !== ctx.controller && !x.lost && x.id !== src.attacking)) {
      if (!EFFECTS.copyToken(game, ctx, 1, { to: 'self' })) break;
      const t = game.objects.get(game.zones.battlefield.at(-1));
      t.tapped = true; t.attacking = opp.id; t.exileAtEndCombat = game.turn?.number ?? 0;
      out.push(opp.name);
    }
    return out.length ? `${game.cardName(src)}: a token copy attacks ${out.join(', ')}` : null;
  },
  copyToken(game, ctx, asked, eff) {
    let n = asked;
    const out = [];
    // forPid: who creates them ("its controller creates two tokens", Saw in Half)
    const p = pl(game, eff.forPid ?? ctx.controller);
    if (!p) return null;
    for (const t of who(game, ctx, eff.to)) {
      const src = objOf(game, t);
      // fromGraveyard: "artifact card in a graveyard" (Daretti); fromExile: "a copy of the exiled card" (Phantom Steed)
      if (!src || !(src.zone === 'battlefield' || (eff.fromGraveyard && src.zone === 'graveyard') || (eff.fromExile && src.zone === 'exile')) || isPlayerId(game, t)) continue;
      const c = characteristics(game, src);
      const card = src.card ? game.card(src.card) : null;
      const script = src.token ? src.token.script : card ? scriptByName(c.name, card) : null;
      const token = src.token && !src.card ? { ...src.token } : { name: c.name, pt: card?.pt ? null : src.token?.pt || null, colors: [...(c.colors || [])], types: `Token ${c.type}`, text: c.text || '', keywords: [...(card?.keywords || src.token?.keywords || [])], copy: true, ...(script && { script }) };
      if (eff.notLegendary) { token.types = String(token.types).replace(/\bLegendary\s+/, ''); token.notLegendary = true; } // "except it isn't legendary"
      if (eff.pt) token.pt = [...eff.pt]; // offspring: "a 1/1 token copy of it"
      n = tokensMade(game, p.id, token, (asked || 1) * (game.turn?.tokenDouble?.[p.id] ? 2 ** game.turn.tokenDouble[p.id] : 1) * 2 ** staticsOf(game, p.id).filter((s) => s.doubleTokens).length); // twice that many (Adrix and Nev)
      for (let i = 0; i < (n || 1); i++) {
        const o = newObject(game, { card: src.card || null, owner: p.id, controller: p.id, zone: 'battlefield', token: structuredClone(token) });
        game.zones.battlefield.push(o.uid);
        o.summoningSick = true; o.enteredTurn = game.turn?.number ?? 0;
        if (eff.addArtifact) o.addTypes = ['Artifact']; // "except it's an artifact in addition to its other types" (Saheeli Rai)
        if (eff.addSub) o.addTypes = [...(o.addTypes || []), eff.addSub]; // "an Illusion in addition to its other types" (Phantom Steed)
        if (eff.haste) o.keywordsKept = ['haste']; // "That token gains haste"
        // "The token enters tapped and attacking that player" (Echoing Assault, Phantom Steed): what the copied creature attacks, else the event's player
        if (eff.tappedAttacking && game.combat) { o.tapped = true; o.attacking = src.attacking || (ctx.event?.player && game.playerById(ctx.event.player) ? ctx.event.player : game.combat.defenders?.[0] ?? null); }
        (game.trig ||= []).push({ type: 'move', from: null, to: 'battlefield', oldUid: null, newUid: o.uid, card: o.card, face: 0, controller: p.id, owner: p.id, token: true, creature: c.creature, land: /\bLand\b/.test(c.type), keywords: [...c.keywords], counters: {} });
        if (eff.exileAtEnd) (game.delayed ||= []).push({ step: 'end', afterTurn: -1, controller: p.id, card: null, do: [{ exileUid: o.uid }], text: `${ctx.name}: exile the ${c.name} token` });
        if (eff.sacAtEnd) (game.delayed ||= []).push({ step: 'end', afterTurn: -1, controller: p.id, card: null, do: [{ sacrificeUid: o.uid }], text: `${ctx.name}: sacrifice the ${c.name} token` }); // Chandra, Flameshaper +1
        if (eff.sacEndCombat) (game.delayed ||= []).push({ step: 'endCombat', afterTurn: -1, controller: p.id, card: null, do: [{ sacrificeUid: o.uid }], text: `${ctx.name}: sacrifice the ${c.name} token` }); // Phantom Steed
        if (eff.mark) ((game.objects.get(ctx.source) || {}).madeTokens ||= []).push(o.uid); // "tokens created with it" (Arcane Artisan) // "Exile it at the beginning of the next end step"
      }
      out.push(`${p.name} created ${n > 1 ? `${n} tokens that are copies` : 'a token that is a copy'} of ${c.name}`);
    }
    return out.join(', ') || null;
  },
  // Encore: for each opponent, a token copy of the exiled card that attacks that player this turn if
  // able, with haste; each is sacrificed at the beginning of the next end step. { encore: true }
  encore(game, ctx) {
    const p = pl(game, ctx.controller);
    const st = ctx.stackUid && game.objects.get(ctx.stackUid);
    const card = st && game.card(st.card);
    if (!p || !card) return null;
    const script = scriptByName(card.name, card);
    const sac = { on: 'eachEndStep', do: [{ sacrifice: 'self' }], text: 'Encore: sacrifice it at the beginning of the end step.' };
    const out = [];
    for (const opp of game.players.filter((x) => x.id !== p.id && !x.lost)) {
      const o = newObject(game, { card: card.id, owner: p.id, controller: p.id, zone: 'battlefield', token: { name: card.name, pt: null, colors: [...(card.colors || [])], types: `Token ${card.type}`, text: card.text || '', keywords: [...(card.keywords || [])], copy: true, script: { ...(script || {}), triggers: [...(script?.triggers || []), sac] } } });
      game.zones.battlefield.push(o.uid);
      o.summoningSick = true; o.enteredTurn = game.turn?.number ?? 0;
      o.temp.keywords = ['haste'];
      o.attacks = opp.id; // it attacks that player this turn if able (the table enforces it by hand)
      (game.trig ||= []).push({ type: 'move', from: null, to: 'battlefield', oldUid: null, newUid: o.uid, card: card.id, face: 0, controller: p.id, owner: p.id, token: true, creature: /\bCreature\b/.test(card.type), land: false, keywords: [...(card.keywords || [])], counters: {} });
      out.push(opp.name);
    }
    return out.length ? `${p.name} encored ${card.name}: a token copy with haste attacks ${out.join(', ')} this turn` : null;
  },
  // A delayed trigger: { delayed: { step: 'upkeep' | 'end', nextTurn, do }, to } — the players `to`
  // names do `do` at the beginning of that step (the next turn's, with nextTurn). triggers.js collects it.
  delayed(game, ctx, spec, eff) {
    const pids = who(game, ctx, eff.to || 'you').filter((x) => typeof x === 'string' && game.playerById(x));
    for (const pid of pids) (game.delayed ||= []).push({ step: spec.step, afterTurn: spec.nextTurn ? game.turn?.number ?? 0 : -1, controller: pid, card: game.objects.get(ctx.stackUid)?.card ?? null, do: structuredClone(spec.do), text: `${ctx.name || 'A delayed ability'}: at the beginning of the ${spec.nextTurn ? "next turn's upkeep" : 'next end step'}` });
    return pids.length ? `${pids.map((x) => game.playerName(x)).join(' and ')} will ${spec.do.map((d) => (d.draw ? `draw ${d.draw}` : 'act')).join(', ')} at the beginning of the ${spec.nextTurn ? "next turn's upkeep" : 'next end step'}` : null;
  },
  // Embalm / eternalize: a token copy of the exiled card, with its colours and P/T changed and Zombie
  // added to its types, and no mana cost. { graveyardCopy: { colors, pt?, addType } }
  graveyardCopy(game, ctx, spec) {
    const p = pl(game, ctx.controller);
    const st = ctx.stackUid && game.objects.get(ctx.stackUid);
    const card = st && game.card(st.card);
    if (!p || !card) return null;
    const script = scriptByName(card.name, card);
    const o = newObject(game, { card: card.id, owner: p.id, controller: p.id, zone: 'battlefield', token: { name: card.name, pt: spec.pt || null, colors: [...spec.colors], types: `Token ${card.type}`, text: card.text || '', keywords: [...(card.keywords || [])], copy: true, noCost: true, ...(script && { script }) } });
    if (spec.addType && !new RegExp(`\\b${spec.addType}\\b`).test(card.type)) o.addTypes = [spec.addType];
    game.zones.battlefield.push(o.uid);
    o.summoningSick = true; o.enteredTurn = game.turn?.number ?? 0;
    (game.trig ||= []).push({ type: 'move', from: null, to: 'battlefield', oldUid: null, newUid: o.uid, card: card.id, face: 0, controller: p.id, owner: p.id, token: true, creature: /\bCreature\b/.test(card.type), land: false, keywords: [...(card.keywords || [])], counters: {} });
    return `${p.name} created a token copy of ${card.name} (a Zombie)`;
  },
  // Station: charge counters on this equal to the tapped creature's power (triggers.js records it).
  station(game, ctx) {
    const st = ctx.stackUid && game.objects.get(ctx.stackUid);
    const o = game.objects.get(ctx.source);
    const n = st?.stationPower || 0;
    if (!o || o.zone !== 'battlefield') return null;
    if (n > 0) o.counters.charge = (o.counters.charge || 0) + n;
    return `${game.cardName(o)} got ${n} charge counter${n === 1 ? '' : 's'} (${o.counters.charge || 0} in all)`;
  },
  // A triggered ability that adds mana ("At the beginning of your first main phase, add {G}{G}")
  addMana(game, ctx, cost, eff) {
    const p = pl(game, ctx.controller);
    if (!p) return null;
    const times = eff?.times ?? 1; // "for each tapped land your opponents control": counted as it resolves
    for (let i = 0; i < times; i++) for (const [, c] of String(cost).matchAll(/\{([WUBRGC])\}/g)) { p.manaPool[c] = (p.manaPool[c] || 0) + 1; if (eff?.only) restrict(p, c, eff.only); }
    return times === 1 ? `${p.name} added ${cost}` : `${p.name} added ${cost} ×${times}`;
  },
  // "Add two mana in any combination of colors" (Sarkhan, Fireblood): { addManaCombo: { n: 2, note, only } },
  // one choice among the combinations. `only` (here and on addMana): the spells it can be spent on (mana.js poolFor).
  addManaCombo(game, ctx, spec) {
    const p = pl(game, ctx.controller);
    if (!p) return null;
    const n = spec?.n ?? 2;
    const combos = [];
    const go = (from, acc) => { if (acc.length === n) { combos.push(acc); return; } for (let i = from; i < 5; i++) if (!spec?.among || spec.among.includes('WUBRG'[i])) go(i, acc + 'WUBRG'[i]); }; // among: 'WBG', only those colours
    go(0, '');
    const label = (c) => [...c].map((x) => `{${x}}`).join('');
    if (!ctx.answer) return { wait: { pid: p.id, kind: 'resolve', prompt: `${ctx.name}: add which mana?`, options: combos.map((c) => ({ value: c, label: `Add ${label(c)}` })), min: 1, max: 1, mana: { n, note: spec?.note || null } } };
    const pick = String([].concat(ctx.answer)[0]);
    if (!combos.includes(pick)) return null;
    for (const c of pick) { p.manaPool[c] = (p.manaPool[c] || 0) + 1; if (spec?.only) restrict(p, c, spec.only); }
    return `${p.name} added ${label(pick)}${spec?.note ? ` (${spec.note})` : ''}`;
  },
  // Prevent all combat damage that would be dealt this turn (Fog).
  preventCombatDamage(game) {
    if (game.turn) game.turn.preventCombat = true;
    return 'all combat damage this turn will be prevented';
  },
  // "When ~ dies, return it to its owner's hand" / "… to the battlefield": { returnDied: 'hand' |
  // 'battlefield' | 'battlefieldTapped' }; nothing if the card has left the graveyard.
  // "return this card to its owner's hand" from a trigger about something else (Angelic Destiny):
  // the source card, now in a graveyard.
  returnSource(game, ctx) {
    const card = game.objects.get(ctx.stackUid)?.card;
    const src = game.objects.get(ctx.source);
    const o = src?.zone === 'graveyard' ? src : game.players.flatMap((p) => zoneList(game, 'graveyard', p.id)).map((u) => game.objects.get(u)).filter((x) => x?.card === card).at(-1);
    if (!o || o.zone !== 'graveyard') return null;
    moveObject(game, o, 'hand', { by: null, quiet: true });
    return `${game.cardName(o)} returned to ${game.playerName(o.owner)}'s hand`;
  },
  // Command Beacon: your commander from the command zone into your hand (with partners, the one you choose)
  commanderToHand(game, ctx) {
    const p = pl(game, ctx.controller);
    if (!p) return null;
    const here = zoneList(game, 'command', p.id).map((u) => game.objects.get(u)).filter((o) => o?.isCommander);
    if (!here.length) return 'your commander is not in the command zone';
    if (here.length > 1 && !ctx.answer) return { wait: { pid: p.id, kind: 'resolve', prompt: `${ctx.name}: choose a commander to put into your hand`, options: here.map((o) => ({ value: o.uid, label: game.cardName(o) })), min: 1, max: 1 } };
    const o = here.length > 1 ? game.objects.get([].concat(ctx.answer)[0]) : here[0];
    if (!o || o.zone !== 'command') return null;
    moveObject(game, o, 'hand', { by: null, quiet: true });
    return `${p.name} put ${game.cardName(o)} into their hand from the command zone`;
  },
  // "{1}{B}: Return this card from your graveyard to the battlefield (tapped)": { selfFromGraveyard: 'tapped' | true }
  // Ninjutsu: the unblocked attacker goes back to its owner's hand, and the Ninja (in hand) enters tapped and
  // attacking the same player, planeswalker or battle
  ninjutsu(game, ctx) {
    const ninja = game.objects.get(ctx.source);
    const t = objOf(game, ctx.targets?.[0]);
    if (!ninja || ninja.zone !== 'hand' || !t || t.zone !== 'battlefield' || !t.attacking || t.blocked) return null;
    const defender = t.attacking, perm = t.attackPerm ?? null;
    const was = game.cardName(t);
    moveObject(game, t, 'hand', { by: null, quiet: true });
    const { obj } = moveObject(game, ninja, 'battlefield', { by: null, quiet: true, controller: ninja.owner });
    if (!obj) return null;
    obj.tapped = true; obj.attacking = defender; obj.attackPerm = perm; obj.blocked = false;
    return `${was} returned to hand; ${game.cardName(obj)} enters tapped and attacking`;
  },
  // Unearth: "Return this card from your graveyard to the battlefield. It gains haste. Exile it at the beginning
  // of the next end step or if it would leave the battlefield." (zones.js moveObject sends it to exile)
  unearth(game, ctx) {
    const o = game.objects.get(ctx.source);
    if (!o || o.zone !== 'graveyard') return null;
    const { obj } = moveObject(game, o, 'battlefield', { by: null, quiet: true, controller: o.owner });
    if (!obj) return null;
    obj.unearthed = true;
    obj.keywordsKept = [...new Set([...(obj.keywordsKept || []), 'haste'])];
    (game.delayed ||= []).push({ step: 'end', afterTurn: -1, controller: ctx.controller, card: null, do: [{ exileUid: obj.uid }], text: `Unearth: exile ${game.cardName(obj)}` });
    return `${game.cardName(obj)} was unearthed: it has haste, and it's exiled at the next end step`;
  },
  selfFromGraveyard(game, ctx, v) {
    const o = game.objects.get(ctx.source);
    if (!o || o.zone !== 'graveyard') return null;
    if (v === 'hand') { moveObject(game, o, 'hand', { by: null, quiet: true }); return `${game.cardName(o)} returned to ${game.playerName(o.owner)}'s hand`; }
    if (['top', 'second', 'third', 'fourth'].includes(v)) { const i = ['top', 'second', 'third', 'fourth'].indexOf(v); moveObject(game, o, 'library', { by: null, quiet: true, index: i }); return `${game.cardName(o)} went ${i ? `${v} from the top of` : 'on top of'} ${game.playerName(o.owner)}'s library`; } // Moss-Pit Skeleton, Bookwurm
    const { obj } = moveObject(game, o, 'battlefield', { by: null, quiet: true, controller: o.owner });
    if (obj && v === 'tapped') obj.tapped = true;
    return `${game.cardName(o)} returned to the battlefield`;
  },
  returnDied(game, ctx, where) {
    const o = game.objects.get(ctx.event?.uid);
    if (!o || o.zone !== 'graveyard') return null;
    if (where === 'exile') { moveObject(game, o, 'exile', { by: null, quiet: true }); return `${game.cardName(o)} was exiled`; } // "When ~ dies, exile it" (Moldgraf Monstrosity)
    const to = where === 'hand' ? 'hand' : 'battlefield';
    const { obj } = moveObject(game, o, to, { by: null, quiet: true, ...(to === 'battlefield' && { controller: o.owner }) });
    if (obj && where === 'battlefieldTapped') obj.tapped = true;
    return `${game.cardName(o)} returned to ${to === 'hand' ? `${game.playerName(o.owner)}'s hand` : 'the battlefield'}`;
  },
  // "Return target creature card from your graveyard to the battlefield" (under your control):
  // { reanimate: true } or { reanimate: 'tapped' }.
  reanimate(game, ctx, v, eff) {
    const out = [];
    for (const t of who(game, ctx, eff.to)) {
      const o = objOf(game, t);
      if (!o || o.zone !== 'graveyard') continue;
      const { obj } = moveObject(game, o, 'battlefield', { by: null, quiet: true, controller: ctx.controller });
      if (obj && (v === 'tapped' || v?.tapped)) obj.tapped = true;
      if (obj && v?.counter) putCounters(game, obj, '+1/+1', v.counter, ctx.controller);
      if (obj && v?.finality) putCounters(game, obj, 'finality', 1, ctx.controller); // "with a finality counter on it" (From the Rubble) // "Put a +1/+1 counter on each of those creatures" (Smile at Death)
      if (obj && v?.haste) obj.temp = { ...obj.temp, keywords: [...(obj.temp?.keywords || []), 'haste'] }; // "It gains haste" (Liliana, Waker of the Dead's emblem)
      // "That creature is a black Zombie in addition to its other colors and types" (Liliana, Death's Majesty)
      if (obj) auraHome(game, obj, ctx.name); // an Aura: its controller chooses what it enchants (effects-precon.js)
      if (obj && v?.addTypes) obj.addTypes = [...(obj.addTypes || []), ...v.addTypes];
      if (obj && v?.addColors) obj.addColors = [...(obj.addColors || []), ...v.addColors];
      out.push(`returned ${game.cardName(o)} to the battlefield`);
      // "That creature deals damage equal to its power to each other creature" (Too Greedily, Too Deep)
      if (obj && v?.damageOthers) {
        const n = Math.max(0, characteristics(game, obj).power || 0);
        const others = game.zones.battlefield.map((u) => game.objects.get(u)).filter((x) => x.uid !== obj.uid && isCreature(game, x));
        for (const x of others) dealDamage(game, obj, x.uid, n, ctx);
        if (n && others.length) out.push(`it dealt ${n} damage to each other creature`);
      }
      if (obj && v?.loseMv) { const p = pl(game, ctx.controller); const mv = manaValueOf(game, obj); if (p && mv) { p.life -= mv; out.push(`${p.name} lost ${mv} life (${p.life})`); } } // Reanimate
    }
    return out.join(', ') || null;
  },
  // Undying / persist: the card that died returns to the battlefield with a counter.
  returnFromGraveyard(game, ctx, kind) {
    const uid = ctx.event?.uid;
    const o = uid && game.objects.get(uid);
    if (!o || o.zone !== 'graveyard') return null;
    const { obj } = moveObject(game, o, 'battlefield', { by: null, quiet: true, controller: o.owner });
    if (obj) obj.counters[kind] = 1;
    return `${game.cardName(o)} returned with a ${kind} counter`;
  },
  // Voting (Will of the council, Council's dilemma, Secret council). Starting with the controller, each
  // player votes in turn order; a secret vote is revealed only once everyone has voted.
  //   for: ['time', 'knowledge'] (labels: { time: 'Time' }) · 'player' · a permanent filter read from the
  //        spell's controller ('creature.notYou')
  //   most: { <choice>: [effects] }, tie: <choice>     "If time gets more votes, …; if … or the vote is tied, …"
  //   each: { <choice>: [effects] }                     "For each Redhorn Pass vote, …" (`voter`: who cast it)
  //   perVoted: [effects]                               for each player or permanent with votes: it is the
  //                                                     target, `votes` how many ("that many stun counters")
  //   unvoted: [effects]                                for each player with no votes, as its controller
  // Then "Whenever players finish voting" (Erestor, Model of Unity) sees who voted for what.
  vote(game, ctx, spec) {
    const st = game.objects.get(ctx.stackUid);
    const r = st?.resolving;
    if (!r) return null;
    const v = r.vote ||= { order: seatsFrom(game, ctx.controller), i: 0, votes: [], ran: false };
    const label = (val) => (game.playerById(val) ? game.playerName(val) : game.objects.get(val) ? game.cardName(game.objects.get(val)) : spec.labels?.[val] ?? val);
    let answer = ctx.answer;
    if (!v.ran) {
      if (answer && v.i < v.order.length) {
        const pid = v.order[v.i], val = answer[0];
        v.votes.push([pid, val]);
        if (!spec.secret) game.emit('vote', { pid, text: `${game.playerName(pid)} voted for ${label(val)} (${ctx.name}).` }, { by: null, manual: false });
        v.i++;
      }
      for (; v.i < v.order.length; v.i++) {
        const pid = v.order[v.i];
        const options = voteOptions(game, ctx, spec).map((val) => ({ value: val, label: label(val), ...(game.objects.get(val)?.card && { card: game.objects.get(val).card }) }));
        if (!options.length) continue;
        const so = v.votes.length && !spec.secret ? ` (so far: ${v.votes.map(([p2, x]) => `${game.playerName(p2)} ${label(x)}`).join(', ')})` : '';
        return { wait: { pid, kind: 'resolve', private: !!spec.secret, prompt: `${ctx.name}: ${spec.secret ? 'secretly ' : ''}vote${so}`, options, min: 1, max: 1 } };
      }
      v.ran = true;
      answer = null;
      const tally = tallyOf(v.votes);
      game.emit('vote', { text: `${ctx.name}: the votes${spec.secret ? ' are revealed' : ''}: ${v.votes.map(([pid, x]) => `${game.playerName(pid)} ${label(x)}`).join(', ') || 'none'}${tally.size ? ` (${[...tally].map(([x, n]) => `${label(x)} ${n}`).join(', ')})` : ''}.` }, { by: null, manual: false });
      (game.trig ||= []).push({ type: 'voted', pid: ctx.controller, votes: v.votes.map(([pid, x]) => [pid, x]) });
    }
    const said = runSteps(game, { ...ctx, answer }, 'voteOut', () => voteSteps(game, ctx, spec, v.votes));
    if (said && typeof said === 'object') return said;
    delete r.vote;
    return said || `${ctx.name}: voted`;
  },
  // Runs effects for each player in a set, as that player ("you and each opponent who voted with you
  // may scry 2"): { forEachPlayer: { to: <who>, do: [effects] } }.
  forEachPlayer(game, ctx, spec) {
    const said = runSteps(game, ctx, `each:${spec.to}`, () => who(game, ctx, spec.to).filter((t) => isPlayerId(game, t)).flatMap((pid) => spec.do.map((eff) => ({ eff, extra: { controller: pid } }))));
    return said;
  },
  // "You may put a <kind> card from your hand onto the battlefield" (Elvish Piper, Growth Spiral):
  // { putFromHand: { cards: <handCardFits spec>, tapped? } }, chosen by the controller (optional).
  putFromHand(game, ctx, spec) {
    const p = pl(game, ctx.controller);
    if (!p) return null;
    // "with mana value less than or equal to that damage" (Broodcaller Scourge): { mvLe: 'eventN' }
    if (spec.cards?.mvLe === 'eventN') spec = { ...spec, cards: { ...spec.cards, mvLe: Number(ctx.event?.n) || 0 } };
    if (spec.cards?.mvLe === 'eventPower') spec = { ...spec, cards: { ...spec.cards, mvLe: countOf(game, 'eventPower', ctx) } }; // Minn, Wily Illusionist
    const fits = zoneList(game, 'hand', p.id).filter((u) => handCardFits(game, game.objects.get(u), spec.cards));
    if (ctx.answer) {
      // `any`: "Put any number of land cards from your hand onto the battlefield tapped" (Wrenn and Seven)
      const picks = ctx.answer.filter((x) => fits.includes(x)).slice(0, spec.any ? 99 : 1);
      if (!picks.length) return `${p.name} put nothing onto the battlefield`;
      const names = [];
      for (const u of picks) {
        names.push(game.cardName(game.objects.get(u)));
        const { obj } = moveObject(game, game.objects.get(u), 'battlefield', { by: p.id, quiet: true, controller: p.id });
        if (obj && spec.tapped) obj.tapped = true;
      }
      return `${p.name} put ${names.join(', ')} onto the battlefield${spec.tapped ? ' tapped' : ''}`;
    }
    if (!fits.length) return null;
    return { wait: { pid: p.id, kind: 'resolve', private: true, prompt: `${ctx.name}: put ${/^[aeiou]/i.test(handCardWords(spec.cards)) ? 'an' : 'a'} ${handCardWords(spec.cards)} from your hand onto the battlefield? (or choose none)`, options: fits.map((u) => ({ value: u, label: game.cardName(game.objects.get(u)), card: game.objects.get(u).card })), min: 0, max: spec.any ? fits.length : 1 } };
  },
  // "For each fellowship vote, the voter chooses a creature they control. You gain control of each
  // creature chosen this way, and they gain 'This creature can't attack its owner.'" (Elrond): { voterGives: true }
  voterGives(game, ctx) {
    const pid = ctx.voter;
    const mine = game.zones.battlefield.filter((u) => { const o = game.objects.get(u); return o.controller === pid && isCreature(game, o); });
    if (ctx.answer) {
      const o = game.objects.get(ctx.answer.find((u) => mine.includes(u)));
      if (!o) return null;
      if (pid !== ctx.controller) setController(game, o, ctx.controller);
      o.cantAttackOwner = true;
      return `${game.playerName(ctx.controller)} gained control of ${game.cardName(o)}`;
    }
    if (!mine.length || !pid) return null;
    return { wait: { pid, kind: 'resolve', prompt: `${ctx.name}: choose a creature you control for ${game.playerName(ctx.controller)} to gain control of`, options: mine.map((u) => ({ value: u, label: game.cardName(game.objects.get(u)), card: game.objects.get(u).card })), min: 1, max: 1 } };
  },
  // "You may …": { may: { prompt, do: [effects] } }, asked of the controller as it happens.
  may(game, ctx, spec) {
    const st = game.objects.get(ctx.stackUid)?.resolving || {};
    const key = `may:${spec.prompt}:${ctx.controller}`;
    if (!st[key]) {
      if (!ctx.answer) return { wait: { pid: ctx.controller, kind: 'resolve', prompt: `${ctx.name}: ${spec.prompt}`, always: `${ctx.name}: ${spec.prompt}`, options: [{ value: 'yes', label: 'Yes', primary: true }, { value: 'no', label: 'No' }], min: 1, max: 1 } };
      if (ctx.answer[0] !== 'yes') return `${game.playerName(ctx.controller)} declined`;
      st[key] = true;
      ctx = { ...ctx, answer: null };
    }
    const said = runSteps(game, ctx, `${key}:do`, () => spec.do.map((eff) => ({ eff, extra: {} })));
    if (said && typeof said === 'object') return said;
    delete st[key];
    return said;
  },
  // The resolving spell is exiled instead of going to the graveyard ("Exile Travel Through Caradhras").
  exileSpell(game, ctx) {
    const st = game.objects.get(ctx.stackUid);
    if (st && !st.ability) st.exileAfter = true;
    return null;
  },
  // "Target player shuffles their graveyard into their library" (Learn from the Past): { shuffleGraveyardIn: true }
  shuffleGraveyardIn(game, ctx, _v, eff) {
    const out = [];
    for (const pid of who(game, ctx, eff.to || 'target').filter((t) => isPlayerId(game, t))) {
      const yard = [...zoneList(game, 'graveyard', pid)];
      for (const u of yard) moveObject(game, game.objects.get(u), 'library', { by: null, quiet: true });
      shuffleLibrary(game, pid);
      out.push(`${game.playerName(pid)} shuffled ${yard.length} card${yard.length === 1 ? '' : 's'} from their graveyard into their library`);
    }
    return out.join(', ') || null;
  },
  // Palace Jailer: { exileUntilMonarch: true } exiles the target until an opponent becomes the monarch.
  exileUntilMonarch(game, ctx) {
    const out = [];
    for (const t of who(game, ctx, 'target')) {
      const o = objOf(game, t);
      if (!o || o.zone !== 'battlefield') continue;
      const name = game.cardName(o);
      const { obj } = moveObject(game, o, 'exile', { by: null, quiet: true });
      if (obj) obj.untilMonarchOpp = { pid: ctx.controller };
      out.push(`${name} exiled until an opponent becomes the monarch`);
    }
    return out.join(', ') || null;
  },
  // A choice between outcomes, made as it resolves: { oneOf: { prompt, options: [{ label, do: [effects] }] } }
  // ("Target creature gets +X/+X or -X/-X until end of turn": Liliana of the Dark Realms).
  oneOf(game, ctx, spec) {
    const st = game.objects.get(ctx.stackUid)?.resolving || {};
    const key = `oneOf:${spec.prompt}`;
    if (st[key] == null) {
      if (!ctx.answer) return { wait: { pid: ctx.controller, kind: 'resolve', prompt: `${ctx.name}: ${spec.prompt}`, options: spec.options.map((o, i) => ({ value: String(i), label: o.label, ...(i === 0 && { primary: true }) })), min: 1, max: 1 } };
      st[key] = Math.max(0, Math.min(spec.options.length - 1, Number(ctx.answer[0]) || 0));
      ctx = { ...ctx, answer: null };
    }
    const opt = spec.options[st[key]];
    const said = runSteps(game, ctx, `${key}:do`, () => opt.do.map((eff) => ({ eff, extra: {} })));
    if (said && typeof said === 'object') return said;
    delete st[key];
    return [`chose ${opt.label}`, said].filter(Boolean).join(': ');
  },
  // "That player loses the game" (Vraska, Golgari Queen's emblem): { loseGame: true, to }
  loseGame(game, ctx, _v, eff) {
    const out = [];
    for (const pid of who(game, ctx, eff.to || 'target')) {
      const p = pl(game, pid);
      if (!p || p.lost) continue;
      out.push(`${p.name} loses the game`);
      game.eliminate(p.id, 'effect');
    }
    return out.join(', ') || null;
  },
  // "Exile the top card of your library. You may cast that card. If you don't, ~ deals 2 damage to each
  // opponent." (Chandra, Torch of Defiance): { exileTopMayCast: { elseDamage: 2 } }. The card may be cast
  // from exile this turn (cast it once this resolves); a land, or saying no, deals the damage instead.
  exileTopMayCast(game, ctx, spec) {
    const p = pl(game, ctx.controller);
    if (!p) return null;
    const st = game.objects.get(ctx.stackUid)?.resolving || {};
    let uid = st.exiledTop;
    if (!uid) {
      const top = zoneList(game, 'library', p.id)[0];
      if (!top) return `${p.name}'s library is empty`;
      const { obj } = moveObject(game, game.objects.get(top), 'exile', { by: null, quiet: true });
      if (!obj) return null;
      uid = st.exiledTop = obj.uid;
    }
    const o = game.objects.get(uid);
    const name = o ? game.cardName(o) : 'the card';
    const land = !o || /\bLand\b/.test(game.card(o.card)?.type || '');
    if (!land && !ctx.answer) return { wait: { pid: p.id, kind: 'resolve', prompt: `${ctx.name}: you exiled ${name}. Cast it this turn? If you don't, ${spec.elseDamage} damage to each opponent.`, options: [{ value: 'cast', label: `I'll cast ${name}`, primary: true, card: o.card }, { value: 'no', label: `Don't cast it (${spec.elseDamage} damage to each opponent)` }], min: 1, max: 1 } };
    delete st.exiledTop;
    if (!land && ctx.answer[0] === 'cast') {
      o.playableBy = { pid: p.id, turn: game.turn?.number, castOnly: true };
      return `${p.name} exiled ${name} and may cast it this turn`;
    }
    const src = game.objects.get(ctx.source);
    const hit = game.players.filter((x) => !x.lost && x.id !== p.id).map((x) => dealDamage(game, src?.zone === 'battlefield' ? src : null, x.id, spec.elseDamage, ctx)).filter(Boolean);
    return `${p.name} exiled ${name}${land ? ' (a land: it can\u2019t be cast)' : ' and didn\u2019t cast it'}; ${hit.join(', ')}`;
  },
  // "Put all creature cards from all graveyards onto the battlefield under your control" (Liliana Vess):
  // { reanimateAll: { filter: 'Creature', whose: 'all' | 'you', non?, mvLe? } }
  reanimateAll(game, ctx, spec) {
    const words = String(spec.filter || 'Creature').split(/\s+/);
    const pids = spec.whose === 'you' ? [ctx.controller] : game.players.filter((p) => !p.lost).map((p) => p.id);
    // 'Permanent': not an instant or sorcery; non: none of these words; mvLe: "with mana value 3 or less" (Archangel Elspeth)
    const has = (o, w) => (w === 'Permanent' ? !/\b(Instant|Sorcery)\b/.test(game.card(o.card)?.type || '') : new RegExp(`\\b${w}\\b`).test(game.card(o.card)?.type || ''));
    const all = pids.flatMap((pid) => zoneList(game, 'graveyard', pid)).map((u) => game.objects.get(u)).filter((o) => o && words.every((w) => has(o, w)) && !(spec.non || []).some((w) => has(o, w)) && (spec.mvLe == null || manaValueOf(game, o) <= spec.mvLe));
    for (const o of all) moveObject(game, o, 'battlefield', { by: null, quiet: true, controller: ctx.controller });
    return all.length ? `${all.length} card${all.length === 1 ? '' : 's'} put onto the battlefield under ${game.playerName(ctx.controller)}'s control` : 'nothing to return';
  },
  // "Exile all cards from all graveyards, then create a 1/1 white Spirit creature token with flying for each
  // card exiled this way." (Kaya, Geist Hunter): { exileAllGraveyards: { spirits: true } }
  exileAllGraveyards(game, ctx, spec) {
    let n = 0;
    for (const p of game.players) for (const u of [...zoneList(game, 'graveyard', p.id)]) { moveObject(game, game.objects.get(u), 'exile', { by: null, quiet: true }); n++; }
    const said = [`exiled ${n} card${n === 1 ? '' : 's'} from graveyards`];
    if (spec?.spirits && n) said.push(EFFECTS.createToken(game, ctx, { name: 'Spirit', pt: [1, 1], colors: ['W'], types: 'Token Creature — Spirit', keywords: ['flying'], text: 'Flying', n }, {}));
    return said.filter(Boolean).join(', ');
  },
  // Domri, Anarch of Bolas: "Creature spells you cast this turn can't be countered."
  creaturesUncounterable(game, ctx) {
    if (game.turn) game.turn.creaturesUncounterable = { ...(game.turn.creaturesUncounterable || {}), [ctx.controller]: true };
    return `${game.playerName(ctx.controller)}'s creature spells can't be countered this turn`;
  },
  // "Reveal the top four cards of your library. Put all land cards revealed this way into your hand and the
  // rest into your graveyard." { revealSplit: { n, kinds: ['Land'], hit: 'hand', miss: 'graveyard' | 'bottom' } }
  revealSplit(game, ctx, spec) {
    const p = pl(game, ctx.controller);
    if (!p) return null;
    const top = zoneList(game, 'library', p.id).slice(0, spec.n).map((u) => game.objects.get(u));
    // kinds: any of these type words ('Permanent': not an instant or sorcery); non: none of these ("nonland permanent cards")
    const has = (o, w) => (w === 'Permanent' ? !/\b(Instant|Sorcery)\b/.test(game.card(o.card)?.type || '') : new RegExp(`\\b${w}\\b`).test(game.card(o.card)?.type || ''));
    const fit = (o) => spec.kinds.some((w) => has(o, w)) && !(spec.non || []).some((w) => has(o, w));
    const hit = top.filter(fit), miss = top.filter((o) => !fit(o));
    for (const o of hit) moveObject(game, o, spec.hit || 'hand', { by: null, quiet: true });
    if (spec.miss === 'bottom') { const lib = zoneList(game, 'library', p.id); for (const o of miss) { lib.splice(lib.indexOf(o.uid), 1); lib.push(o.uid); } }
    else for (const o of miss) moveObject(game, o, spec.miss || 'graveyard', { by: null, quiet: true });
    game.emit('reveal', { pid: p.id, text: `${p.name} revealed ${top.map((o) => game.cardName(o)).join(', ') || 'nothing'}.` }, { by: null, manual: false });
    return `${hit.length} into ${spec.hit === 'hand' || !spec.hit ? 'their hand' : spec.hit}, ${miss.length} ${spec.miss === 'bottom' ? 'on the bottom' : 'into their graveyard'}`;
  },
  // Grist, the Hunger Tide +1: "Create a 1/1 black and green Insect creature token, then mill a card. If an
  // Insect card was milled this way, put a loyalty counter on Grist and repeat this process."
  gristLoop(game, ctx) {
    const p = pl(game, ctx.controller);
    if (!p) return null;
    let tokens = 0, extra = 0;
    for (let i = 0; i < 200; i++) {
      EFFECTS.createToken(game, ctx, { name: 'Insect', pt: [1, 1], colors: ['B', 'G'], types: 'Token Creature — Insect', keywords: [], text: '' }, {});
      tokens++;
      const top = zoneList(game, 'library', p.id)[0];
      if (!top) break;
      const o = game.objects.get(top);
      const insect = /\bInsect\b/.test(game.card(o.card)?.type || '') || /\bInsect\b/.test(game.card(o.card)?.text || '') && /\bGrist\b/.test(game.card(o.card)?.name || '');
      moveObject(game, o, 'graveyard', { by: null, quiet: true });
      if (!insect) break;
      const src = game.objects.get(ctx.source);
      if (src?.zone === 'battlefield') { src.counters.loyalty = (src.counters.loyalty || 0) + 1; extra++; }
    }
    return `${tokens} Insect token${tokens === 1 ? '' : 's'}${extra ? `, ${extra} loyalty counter${extra === 1 ? '' : 's'} added` : ''}`;
  },
  // Professor Onyx −8: "Each opponent may discard a card. If they don't, they lose 3 life. Repeat this
  // process six more times." { discardOrLose: { times: 7, life: 3 } }: each round, each opponent in turn.
  discardOrLose(game, ctx, spec) {
    const r = game.objects.get(ctx.stackUid)?.resolving || {};
    const st = (r.onyx ||= { round: 0, i: 0, said: [] });
    // `all`: each player, you too, in turn order from you (Veils of Fear)
    const opps = spec.all ? [...game.players.slice(game.players.findIndex((x) => x.id === ctx.controller)), ...game.players.slice(0, game.players.findIndex((x) => x.id === ctx.controller))].filter((x) => !x.lost).map((x) => x.id)
      : game.players.filter((x) => !x.lost && x.id !== ctx.controller).map((x) => x.id);
    if (ctx.answer && st.round < spec.times) {
      const pid = opps[st.i];
      const card = ctx.answer.find((u) => zoneList(game, 'hand', pid).includes(u));
      if (card) { moveObject(game, game.objects.get(card), 'graveyard', { by: pid, quiet: true }); record(game, { type: 'discard', pid, card: game.objects.get(card)?.card }); }
      else { pl(game, pid).life -= spec.life; pl(game, pid).lostLifeThisTurn = true; st.said.push(`${game.playerName(pid)} lost ${spec.life}`); }
      st.i++;
    }
    for (; st.round < spec.times; st.round++, st.i = 0) {
      for (; st.i < opps.length; st.i++) {
        const pid = opps[st.i];
        const hand = zoneList(game, 'hand', pid);
        if (!hand.length) { pl(game, pid).life -= spec.life; pl(game, pid).lostLifeThisTurn = true; st.said.push(`${game.playerName(pid)} lost ${spec.life}`); continue; }
        return { wait: { pid, kind: 'resolve', private: true, prompt: `${ctx.name} (${st.round + 1} of ${spec.times}): discard a card, or choose none and lose ${spec.life} life`, options: hand.map((u) => ({ value: u, label: game.cardName(game.objects.get(u)), card: game.objects.get(u).card })), min: 0, max: 1 } };
      }
    }
    delete r.onyx;
    return st.said.length ? st.said.join(', ') : spec.all ? 'each player discarded' : 'each opponent discarded';
  },
  // "Discard up to two cards, then draw that many cards." (Daretti, Jaya Ballard) { discardThenDraw: 2 }
  discardThenDraw(game, ctx, n) {
    const p = pl(game, ctx.controller);
    if (!p) return null;
    const hand = zoneList(game, 'hand', p.id);
    if (!ctx.answer) {
      if (!hand.length) return `${p.name} has no cards to discard`;
      return { wait: { pid: p.id, kind: 'resolve', private: true, prompt: `${ctx.name}: discard up to ${n} cards, then draw that many`, options: hand.map((u) => ({ value: u, label: game.cardName(game.objects.get(u)), card: game.objects.get(u).card })), min: 0, max: Math.min(n, hand.length) } };
    }
    const picks = ctx.answer.filter((u) => hand.includes(u)).slice(0, n);
    for (const u of picks) { const c = game.objects.get(u).card; moveObject(game, game.objects.get(u), 'graveyard', { by: p.id, quiet: true }); record(game, { type: 'discard', pid: p.id, card: c }); }
    if (picks.length) record(game, { type: 'discards', pid: p.id, n: picks.length });
    drawCards(game, p.id, picks.length, { quiet: true });
    return `${p.name} discarded ${picks.length} and drew ${picks.length}`;
  },
  // "Return that card to the battlefield at the beginning of the next end step" (Daretti's emblem): the
  // card the trigger is about, remembered by uid. { returnAtEndStep: true }
  // { returnAtEndStep: 'hand' }: to its owner's hand instead (The Scarab God)
  returnAtEndStep(game, ctx, how) {
    const uid = ctx.event?.newUid ?? ctx.event?.uid;
    const o = uid && game.objects.get(uid);
    if (!o || o.zone !== 'graveyard') return null;
    const hand = how === 'hand';
    (game.delayed ||= []).push({ step: 'end', afterTurn: -1, controller: ctx.controller, card: o.card, do: [{ returnUid: hand ? { uid, to: 'hand' } : uid }], text: `${ctx.name}: return ${game.cardName(o)} to ${hand ? "its owner's hand" : 'the battlefield'}` });
    return `${game.cardName(o)} returns at the beginning of the next end step`;
  },
  returnUid(game, ctx, v) {
    const uid = v?.uid ?? v;
    const o = game.objects.get(uid);
    if (!o || o.zone !== 'graveyard') return 'it has left the graveyard';
    if (v?.to === 'hand') { moveObject(game, o, 'hand', { by: null, quiet: true }); return `${game.cardName(o)} returned to its owner's hand`; }
    moveObject(game, o, 'battlefield', { by: null, quiet: true, controller: o.owner });
    return `${game.cardName(o)} returned to the battlefield`;
  },
  // "Target artifact becomes an artifact creature. If it isn't a Vehicle, it has base power and toughness
  // 4/4." (Tezzeret, Betrayer of Flesh): for good. { becomeArtifactCreature: [4, 4] }
  becomeArtifactCreature(game, ctx, pt, eff) {
    const out = [];
    for (const o of who(game, ctx, eff.to)) {
      const x = objOf(game, o);
      if (!x || x.zone !== 'battlefield') continue;
      const vehicle = /\bVehicle\b/.test(characteristics(game, x).type);
      x.animated = { artifact: true, ...(!vehicle && { pt: [...pt] }) };
      out.push(`${game.cardName(x)} is an artifact creature${vehicle ? '' : ` with base power and toughness ${pt.join('/')}`}`);
    }
    return out.join(', ') || null;
  },
  // Ugin, the Ineffable +1: "Exile the top card of your library face down and look at it. Create a 2/2
  // colorless Spirit creature token. When that token leaves the battlefield, put the exiled card into your hand."
  uginSpirit(game, ctx) {
    const p = pl(game, ctx.controller);
    if (!p) return null;
    const top = zoneList(game, 'library', p.id)[0];
    let ex = null;
    if (top) ({ obj: ex } = moveObject(game, game.objects.get(top), 'exile', { by: null, quiet: true, faceDown: true }));
    if (ex) ex.revealedTo = [p.id];
    EFFECTS.createToken(game, ctx, { name: 'Spirit', pt: [2, 2], colors: [], types: 'Token Creature — Spirit', keywords: [], text: 'When this token leaves the battlefield, put the exiled card into your hand.',
      ...(ex && { script: { triggers: [{ on: 'leaves', text: 'Put the exiled card into your hand.', do: [{ exiledToHand: ex.uid }] }] } }) }, {});
    return `${p.name} exiled the top card of their library face down and created a 2/2 Spirit`;
  },
  exiledToHand(game, ctx, uid) {
    const o = game.objects.get(uid);
    if (!o || o.zone !== 'exile') return 'the exiled card is gone';
    const { obj } = moveObject(game, o, 'hand', { by: null, quiet: true });
    return obj ? `${game.playerName(obj.owner)} put the exiled card into their hand` : null;
  },
  // Jace, Architect of Thought −2: "Reveal the top three cards of your library. An opponent separates those
  // cards into two piles. Put one pile into your hand and the other on the bottom of your library in any order."
  piles(game, ctx, n, eff) {
    const p = pl(game, ctx.controller);
    if (!p) return null;
    const r = game.objects.get(ctx.stackUid)?.resolving || {};
    const st = (r.piles ||= { top: zoneList(game, 'library', p.id).slice(0, n), split: null });
    const label = (u) => game.cardName(game.objects.get(u));
    const opp = game.players.find((x) => !x.lost && x.id !== p.id);
    if (!st.split) {
      if (!ctx.answer && opp && st.top.length) {
        game.emit('reveal', { pid: p.id, text: `${p.name} revealed ${st.top.map(label).join(', ')}.` }, { by: null, manual: false });
        return { wait: { pid: opp.id, kind: 'resolve', prompt: `${ctx.name}: separate ${p.name}'s cards into two piles — choose the cards for pile 1 (the rest are pile 2)`, options: st.top.map((u) => ({ value: u, label: label(u), card: game.objects.get(u).card })), min: 0, max: st.top.length } };
      }
      const one = (ctx.answer || []).filter((u) => st.top.includes(u));
      st.split = [one, st.top.filter((u) => !one.includes(u))];
      ctx = { ...ctx, answer: null };
    }
    if (!ctx.answer) {
      const name = (pile) => (pile.length ? pile.map(label).join(', ') : 'nothing');
      return { wait: { pid: p.id, kind: 'resolve', prompt: `${ctx.name}: put which pile into your hand? (the other goes ${eff?.rest === 'graveyard' ? 'into your graveyard' : 'on the bottom'})`, options: [{ value: '0', label: `Pile 1: ${name(st.split[0])}`, primary: true }, { value: '1', label: `Pile 2: ${name(st.split[1])}` }], min: 1, max: 1 } };
    }
    const k = ctx.answer[0] === '1' ? 1 : 0;
    const [take, rest] = [st.split[k], st.split[1 - k]];
    for (const u of take) moveObject(game, game.objects.get(u), 'hand', { by: null, quiet: true });
    delete r.piles;
    if (eff?.rest === 'graveyard') { for (const u of rest) moveObject(game, game.objects.get(u), 'graveyard', { by: null, quiet: true }); return `${p.name} put ${take.length} into their hand and ${rest.length} into their graveyard`; }
    const lib = zoneList(game, 'library', p.id);
    for (const u of rest) { lib.splice(lib.indexOf(u), 1); lib.push(u); }
    return `${p.name} put ${take.length} into their hand and ${rest.length} on the bottom`;
  },
  // "Until end of turn, target creature becomes an artifact in addition to its other types": { addTypeEot: 'Artifact' }
  addTypeEot(game, ctx, type, eff) {
    const os = who(game, ctx, eff.to).map((x) => objOf(game, x)).filter((o) => o && o.zone === 'battlefield');
    for (const o of os) o.temp = { ...o.temp, types: [...(o.temp?.types || []), type] };
    return os.length ? `${os.map((o) => game.cardName(o)).join(', ')} became ${/^[AEIOU]/.test(type) ? 'an' : 'a'} ${type.toLowerCase()} until end of turn` : null;
  },
  // "Prevent all combat damage that would be dealt this turn by non-Elf creatures": { preventCombatExcept: 'Elf' }
  preventCombatExcept(game, _ctx, type) {
    if (game.turn) game.turn.preventCombatExcept = type;
    return `combat damage by non-${type} creatures will be prevented this turn`;
  },
  // "attach target Equipment you control to Frodo": the target attaches to the source
  attachToSelf(game, ctx) {
    const eq = objOf(game, ctx.targets?.[0]), me = game.objects.get(ctx.source);
    if (!eq || eq.zone !== 'battlefield' || !me || me.zone !== 'battlefield' || !isCreature(game, me)) return null;
    eq.attachedTo = me.uid;
    return `${game.cardName(eq)} is now attached to ${game.cardName(me)}`;
  },
  // "If it's a Dwarf, you may attach an Equipment you control to it" (Vow to Erebor): { mayAttach: 'Dwarf' }
  mayAttach(game, ctx, type) {
    const t = objOf(game, ctx.targets?.[0]);
    if (!t || t.zone !== 'battlefield' || !new RegExp(`\\b${type}\\b`).test(characteristics(game, t).type)) return null;
    const eqs = game.zones.battlefield.map((u) => game.objects.get(u)).filter((o) => o.controller === ctx.controller && /\bEquipment\b/.test(characteristics(game, o).type) && o.attachedTo !== t.uid);
    if (!eqs.length) return null;
    if (!ctx.answer) return { wait: { pid: ctx.controller, kind: 'resolve', prompt: `${ctx.name}: attach an Equipment to ${game.cardName(t)}? (or choose none)`, options: eqs.map((o) => ({ value: o.uid, label: game.cardName(o), card: o.card })), min: 0, max: 1 } };
    const eq = eqs.find((o) => o.uid === ctx.answer[0]);
    if (!eq) return null;
    eq.attachedTo = t.uid;
    return `${game.cardName(eq)} is now attached to ${game.cardName(t)}`;
  },
  // "reveal cards from the top of your library until you reveal a creature card that shares a creature type
  // with it. Put that card into your hand and the rest on the bottom of your library in a random order." (Heirloom Blade)
  revealUntilShares(game, ctx) {
    const p = pl(game, ctx.controller);
    const snap = ctx.event?.snap;
    if (!p || !snap) return null;
    const subs = (line) => (String(line).split(/\s+[—-]\s+/)[1] || '').split(/\s+/).filter(Boolean);
    const want = subs(characteristics(game, snap).type);
    if (!want.length) return null;
    const lib = zoneList(game, 'library', p.id);
    const seen = [];
    let hit = null;
    for (const u of [...lib]) {
      const o = game.objects.get(u);
      const line = game.card(o.card)?.type || '';
      if (/\bCreature\b/.test(line) && (subs(line).some((t) => want.includes(t)) || /changeling/i.test((game.card(o.card)?.keywords || []).join(' ')))) { hit = o; break; }
      seen.push(u);
    }
    const names = [...seen.map((u) => game.cardName(game.objects.get(u))), ...(hit ? [game.cardName(hit)] : [])];
    if (names.length) game.emit('reveal', { pid: p.id, text: `${p.name} revealed ${names.join(', ')}.` }, { by: null, manual: false });
    if (hit) moveObject(game, hit, 'hand', { by: null, quiet: true });
    for (const u of shuffle(seen)) { lib.splice(lib.indexOf(u), 1); lib.push(u); }
    return hit ? `${p.name} put ${game.cardName(hit)} into their hand` : `${p.name} revealed no creature card sharing a type`;
  },
  // Jace, Architect of Thought −8: "For each player, search that player's library for a nonland card and
  // exile it, then that player shuffles. You may cast those cards without paying their mana costs."
  // The cards stay castable free this turn ({ searchEachExileFree: true }).
  searchEachExileFree(game, ctx) {
    const r = game.objects.get(ctx.stackUid)?.resolving || {};
    const st = (r.jace8 ||= { i: 0, said: [] });
    const pids = game.players.filter((x) => !x.lost).map((x) => x.id);
    const opts = (pid) => zoneList(game, 'library', pid).filter((u) => !/\bLand\b/.test(game.card(game.objects.get(u).card)?.type || ''));
    if (ctx.answer && st.i < pids.length) {
      const pid = pids[st.i];
      const u = ctx.answer.find((x) => opts(pid).includes(x));
      if (u) { const { obj } = moveObject(game, game.objects.get(u), 'exile', { by: null, quiet: true }); if (obj) { obj.playableBy = { pid: ctx.controller, turn: game.turn?.number, free: true, castOnly: true }; st.said.push(game.cardName(obj)); } }
      shuffleLibrary(game, pid);
      st.i++;
    }
    for (; st.i < pids.length; st.i++) {
      const pid = pids[st.i];
      const o = opts(pid);
      if (!o.length) { shuffleLibrary(game, pid); continue; }
      return { wait: { pid: ctx.controller, kind: 'resolve', private: true, prompt: `${ctx.name}: search ${game.playerName(pid)}'s library for a nonland card to exile`, options: o.map((u) => ({ value: u, label: game.cardName(game.objects.get(u)), card: game.objects.get(u).card })), min: 0, max: 1 } };
    }
    delete r.jace8;
    return st.said.length ? `exiled ${st.said.join(', ')}; ${game.playerName(ctx.controller)} may cast them free this turn` : 'nothing exiled';
  },
  // "Return all permanent cards from your graveyard to your hand" (Wrenn and Seven)
  graveyardToHandAll(game, ctx, spec) {
    const yard = zoneList(game, 'graveyard', ctx.controller).filter((u) => { const line = game.card(game.objects.get(u).card)?.type || ''; return spec === 'permanent' ? !/\b(Instant|Sorcery)\b/.test(line) : true; });
    for (const u of [...yard]) moveObject(game, game.objects.get(u), 'hand', { by: null, quiet: true });
    return `${yard.length} card${yard.length === 1 ? '' : 's'} returned to ${game.playerName(ctx.controller)}'s hand`;
  },
  // Kaya, Geist Hunter: tokens you create this turn are doubled (twice, if done twice). { doubleTokensThisTurn: true }
  doubleTokensThisTurn(game, ctx) {
    if (!game.turn) return null;
    game.turn.tokenDouble = { ...(game.turn.tokenDouble || {}), [ctx.controller]: (game.turn.tokenDouble?.[ctx.controller] || 0) + 1 };
    return `tokens ${game.playerName(ctx.controller)} creates this turn are doubled`;
  },
  // Take an extra turn after this one.
  extraTurn(game, ctx) {
    (game.extraTurns ||= []).unshift(ctx.controller);
    return `${game.playerName(ctx.controller)} will take an extra turn`;
  },
};

// "Exile target creature an opponent controls until an opponent becomes the monarch" (Palace Jailer):
// exiled cards marked untilMonarchOpp: { pid } come back once someone other than pid is the monarch.
export function monarchChanged(game) {
  // Fealty to the Realm: "The monarch controls enchanted creature."
  for (const u of game.zones.battlefield) {
    const aura = game.objects.get(u);
    if (!aura?.attachedTo || !(scriptOf0(game, aura)?.static || []).some((s) => s.monarchControls)) continue;
    const c = game.objects.get(aura.attachedTo);
    if (c && game.monarch && c.controller !== game.monarch) { c.fealtyFrom ??= c.controller; c.controller = game.monarch; c.summoningSick = true; }
  }
  for (const u of [...(game.zones.exile || [])]) {
    const o = game.objects.get(u);
    const w = o?.untilMonarchOpp;
    if (!w || !game.monarch || game.monarch === w.pid) continue;
    delete o.untilMonarchOpp;
    moveObject(game, o, 'battlefield', { by: null, quiet: true, controller: o.owner });
    game.emit('move', { text: `${game.cardName(o)} returned from exile: an opponent of ${game.playerName(w.pid)} became the monarch.` }, { by: null, manual: false });
  }
}
// Players from `pid` on in turn order, still in the game ("starting with you, each player …").
function seatsFrom(game, pid) {
  const seats = game.players.filter((p) => !p.lost);
  const i = Math.max(0, seats.findIndex((p) => p.id === pid));
  return [...seats.slice(i), ...seats.slice(0, i)].map((p) => p.id);
}
function voteOptions(game, ctx, spec) {
  if (Array.isArray(spec.for)) return spec.for;
  if (spec.for === 'player') return game.players.filter((p) => !p.lost).map((p) => p.id);
  return game.zones.battlefield.filter((u) => matches(game, spec.for, game.objects.get(u), { controller: ctx.controller, source: ctx.source }));
}
const tallyOf = (votes) => { const m = new Map(); for (const [, x] of votes) m.set(x, (m.get(x) || 0) + 1); return m; };
// A vote's outcome as a list of steps (an effect, and what it runs with).
function voteSteps(game, ctx, spec, votes) {
  const steps = [];
  const tally = tallyOf(votes);
  const run = (list, extra = {}) => { for (const eff of list || []) steps.push({ eff, extra }); };
  if (spec.most) {
    const best = Math.max(0, ...tally.values());
    const top = [...tally].filter(([, n]) => n === best).map(([x]) => x);
    run(spec.most[top.length === 1 && best > 0 ? top[0] : spec.tie]);
  }
  if (spec.each) for (const [opt, list] of Object.entries(spec.each)) for (const [pid, x] of votes) if (x === opt) run(list, { voter: pid });
  if (spec.perVoted) for (const [x, n] of tally) run(spec.perVoted, { targets: [x], targetControllers: [game.playerById(x) ? x : game.objects.get(x)?.controller ?? null], votes: n });
  if (spec.unvoted) for (const p of game.players) if (!p.lost && !tally.has(p.id)) run(spec.unvoted, { controller: p.id, targets: [p.id], targetControllers: [p.id] });
  return steps;
}
// Effects run from inside another effect (a vote's outcome, "each player …"), pausing for choices as
// the spell itself does: where it has got to is kept on the resolving stack object under `key`.
function runSteps(game, ctx, key, build) {
  const r = game.objects.get(ctx.stackUid)?.resolving || {};
  const st = r[key] ||= { steps: build(), i: 0, done: [] };
  let answer = ctx.answer;
  for (; st.i < st.steps.length; st.i++) {
    const { eff, extra } = st.steps[st.i];
    if (eff.onlyIf && !checkIf(game, eff.onlyIf, { ...ctx, ...extra })) continue;
    if (eff.ifMarked && !r.marks?.[eff.ifMarked]) continue; // "If you do" inside a step list (a Curse's "that attacking player may …")
    if (eff.ifNotMarked && r.marks?.[eff.ifNotMarked]) continue; // "sacrifice it unless you pay": only when it wasn't paid
    const kind = Object.keys(eff).find((k) => !['to', 'mark', 'ifMarked', 'ifNotMarked', 'onlyIf'].includes(k));
    if (!EFFECTS[kind]) throw new Error(`Unknown effect ${kind} in ${ctx.name}`);
    const ectx = { ...ctx, ...extra, answer };
    const e = withAmounts(game, eff, ectx);
    const said = tokenSwap(game, ectx, kind, e) ?? during(game, ectx, kind, () => EFFECTS[kind](game, ectx, e[kind], e)); // tokenSwap: Esix
    answer = null;
    if (said && typeof said === 'object') return said;
    if (said) st.done.push(said);
  }
  delete r[key];
  return st.done.join(', ') || null;
}
Object.assign(EFFECTS, PW_EFFECTS); // planeswalker effects (effects-pw.js)
Object.assign(EFFECTS, PW_DUET_EFFECTS); // planeswalker effects added by Duet (effects-pw-duet.js)
Object.assign(EFFECTS, ME2_EFFECTS); // the last Middle-earth cards (effects-me2.js)
Object.assign(EFFECTS, DECK_EFFECTS); // cards that finish the library decks (effects-decks.js)
Object.assign(EFFECTS, KEYWORD_EFFECTS); // cumulative upkeep, enlist, backup … (effects-keywords.js)
Object.assign(EFFECTS, MORE_EFFECTS); // the words of cards/drafter-more.js
Object.assign(EFFECTS, BEND_EFFECTS); // bending, and the cards around it (effects-bend.js)
Object.assign(EFFECTS, preconEffects()); // Scrappy Survivors, Eldrazi Unbound, Klingon Fury (effects-precon.js)
Object.assign(EFFECTS, precon2Effects()); // Planar Portal, Deep Clue Sea, Draconic Domination (effects-precon2.js)
Object.assign(EFFECTS, laneCEffects()); // one-off deck cards (effects-lanec.js)
Object.assign(EFFECTS, DECK2_EFFECTS); // … and the ready-made decks (effects-decks2.js)
Object.assign(EFFECTS, TRIGGER_EFFECTS); setEffects(EFFECTS); // triggered abilities, lane B (effects-triggers.js)
Object.assign(EFFECTS, abilityEffects(EFFECTS)); // lane C effects (abilities.js)
export const EFFECT_KINDS = Object.keys(EFFECTS);

// One effect run outside a spell: a player carrying out by hand what an unscripted card says
// (sandbox.js byHand). ctx: { controller, source, name, targets? }. Returns what happened, or null.
export function runEffect(game, eff, ctx) {
  const kind = Object.keys(eff).find((k) => k !== 'to');
  if (!EFFECTS[kind]) throw new Error(`Unknown effect ${kind}`);
  const ectx = { targets: [], targetControllers: [], part: {}, event: null, ...ctx };
  const said = during(game, ectx, kind, () => EFFECTS[kind](game, ectx, eff[kind], eff));
  return typeof said === 'string' ? said : null;
}

// ---------------- resolving ----------------
// Resolve a scripted spell or ability on top of the stack: check its targets again, run its effects
// (pausing for choices), then a spell goes to its owner's graveyard (exile for flashback) and an
// ability ceases to exist. Returns false when the script can't run (cast for free with no targets):
// the stack then leaves it to the table. Returns 'wait' while a choice is open.
export function resolveScripted(game, o, script, spellName, { ask }) {
  const parts = script.spell || [];
  const part = targetedPart(script);
  if (!o.resolving) {
    if (part && !o.targets?.length && targetCount(part, o.x ?? 0)[0] > 0) {
      if (!o.ability) return false;
      removeObject(game, o);
      game.emit('resolve', { uid: o.uid, newUid: null, text: `${spellName}'s ability has no targets and does nothing.` }, { by: null, manual: false });
      return true;
    }
    // several targeted modes: each part's targets checked against that part
    if (o.modeTargets) {
      const per = o.modeTargets.map((ts, i) => (!ts || !parts[i] ? null : parts[i].target2 ? slotsStillLegal(game, o, parts[i], ts, o.controller) : ts.filter((t) => legalTargets(game, o, parts[i], o.controller).includes(t))));
      const had = o.modeTargets.some((ts) => ts?.length);
      const fizzled = had && !per.some((ts) => ts?.some((t) => t != null));
      const ctl = (ts) => (ts || []).map((t) => (t == null ? null : game.objects.get(t)?.controller ?? (game.playerById(t) ? t : null)));
      o.resolving = { part: 0, eff: 0, targets: [], per, perControllers: per.map(ctl), fizzled, done: [], answer: null };
    }
  }
  if (!o.resolving) {
    // two targets: each slot keeps its place (null once illegal)
    const legal = !part ? [] : part.target2 ? slotsStillLegal(game, o, part, o.targets || [], o.controller) : (o.targets || []).filter((t) => legalTargets(game, o, part, o.controller).includes(t));
    const fizzled = !!part && (o.targets || []).length > 0 && !legal.some((t) => t != null);
    // who controlled each target as it resolves starts (still known once it has been exiled)
    const targetControllers = legal.map((t) => (t == null ? null : game.objects.get(t)?.controller ?? (game.playerById(t) ? t : null)));
    o.resolving = { part: 0, eff: 0, targets: legal, targetControllers, fizzled, done: [], answer: null };
  }
  const r = o.resolving;
  game.priority = null;
  if (!r.fizzled) {
    const ab = o.ability;
    // last-known mana values of the targets ("that permanent's mana value" after it's destroyed)
    r.targetMvs ??= (r.targets || []).map((t) => { const x = game.objects.get(t); return x ? manaValueOf(game, x) : 0; });
    const ctx = { stackUid: o.uid, source: ab ? ab.source : o.uid, controller: o.controller, event: ab?.event || null, name: spellName, targetMvs: r.targetMvs };
    // "You may draw a card", with nothing to choose, just happens, unless its controller asked to be asked (Settings › Ask
    // about every "you may": p.askMay). One whose effects ask for themselves (mayDo, may) isn't asked twice.
    const me = ab?.def.may && !ab.def.target && !r.mayAsked ? game.playerById(o.controller) : null;
    if (me?.askMay && !me.bot && checkIf(game, ab.def.if, ctx) && !(ab.def.do || []).some((e) => 'mayDo' in e || 'may' in e)) {
      if (!r.answer) {
        const q = `${spellName}: ${(ab.def.text || 'use its ability').replace(/^You may (.)/, (_, c) => c.toLowerCase()).replace(/\.$/, '')}`;
        ask(game, { pid: me.id, kind: 'resolve', prompt: `${q}?`, always: q, options: [{ value: 'yes', label: 'Yes', primary: true }, { value: 'no', label: 'No' }], min: 1, max: 1, resume: { uid: o.uid } });
        return 'wait';
      }
      const yes = [].concat(r.answer)[0] === 'yes';
      r.mayAsked = true; r.answer = null;
      if (!yes) { r.part = parts.length; r.done.push(`${me.name} chose not to`); }
    }
    for (; r.part < parts.length; r.part++, r.eff = 0) {
      const p = parts[r.part];
      if (r.eff === 0 && !checkIf(game, p.if, ctx)) continue;
      for (; r.eff < (p.do || []).length; r.eff++) {
        const eff = p.do[r.eff];
        if (eff.ifMarked && !r.marks?.[eff.ifMarked]) continue; // "If you do, …": only when it was paid
        if (eff.ifNotMarked && r.marks?.[eff.ifNotMarked]) continue; // "sacrifice it unless you pay {1}": only when it wasn't
        if (eff.onlyIf && !checkIf(game, eff.onlyIf, ctx)) continue; // "Then if …": checked as it happens
        const kind = Object.keys(eff).find((k) => !['to', 'mark', 'ifMarked', 'ifNotMarked', 'onlyIf'].includes(k));
        if (!EFFECTS[kind]) throw new Error(`Unknown effect ${kind} in the script for ${spellName}`);
        // counts ("for each creature you control") are read as the effect happens
        const ts = !p.target ? [] : r.per ? r.per[r.part] || [] : r.targets;
        const tcs = r.per ? r.perControllers[r.part] || [] : r.targetControllers || [];
        const ectx = { ...ctx, part: p, targets: ts, targetControllers: tcs, answer: r.answer };
        const e = withAmounts(game, eff, ectx);
        const said = tokenSwap(game, ectx, kind, e) ?? during(game, ectx, kind, () => EFFECTS[kind](game, ectx, e[kind], e)); // tokenSwap: Esix
        r.answer = null;
        if (said && typeof said === 'object') {
          if (said.wait) ask(game, { ...said.wait, resume: { uid: o.uid } });
          return 'wait';
        }
        if (said) r.done.push(said);
      }
    }
  }
  const done = r.done;
  delete o.resolving;
  if (o.ability) {
    removeObject(game, o);
    game.emit('resolve', { uid: o.uid, newUid: null, scripted: true, text: `${spellName}'s ability resolved${done.length ? ` (${done.join(', ')})` : ''}.` }, { by: null, manual: false });
    return true;
  }
  const after = !o.flashback && !r.fizzled ? afterSpell(game, o) : null; // an Adventure: exiled; an Omen: shuffled in
  const to = o.flashback || o.rebound || o.exileAfter || (o.rodExile && !after) ? 'exile' : after || 'graveyard'; // rodExile: Rod of Absorption
  const { obj } = moveObject(game, o, to, { by: null, quiet: true });
  if (obj && o.rebound && !o.flashback) obj.reboundBy = { pid: o.controller, after: game.turn?.number ?? 0 };
  if (obj && o.rodExile && obj.zone === 'exile' && !o.flashback && !o.rebound) obj.exiledWith = o.rodExile;
  if (obj && after === 'exile') obj.adventureBy = o.owner;
  if (obj && after === 'library') shuffleLibrary(game, o.owner);
  const where = obj ? (after === 'hand' ? `back to ${game.playerName(o.owner)}'s hand${o.buyback ? ' (buyback)' : ''}` : after === 'exile' ? 'into exile on an adventure (its creature can be cast from there)' : after === 'library' ? `into ${game.playerName(o.owner)}'s library, shuffled` : to === 'exile' ? `into exile${o.flashback ? ' (flashback)' : o.rebound ? ' (rebound: castable free in the next upkeep)' : ''}` : `into ${game.playerName(o.owner)}'s graveyard`) : '(a copy: it ceases to exist)';
  const text = r.fizzled ? `${spellName} has no legal target left, so it does nothing and goes ${where}.`
    : `${spellName} resolved${done.length ? ` (${done.join(', ')})` : ''} and went ${where}.`;
  game.emit('resolve', { uid: o.uid, newUid: obj?.uid ?? null, to, scripted: true, fizzled: r.fizzled, text }, { by: null, manual: false });
  return true;
}

// Could this face be cast for its targets right now? (An untargeted or manual spell: yes; a scripted
// targeted one only with enough legal targets. Counterspell on an empty stack can't be cast.)
export function hasTargetsFor(game, o, face = 0, pid = o.controller ?? o.owner) {
  const modes = modesFor(game, o, face, pid);
  if (modes) { const sc = scriptFor(game, o, face); return modes.filter((m) => m.ok).length >= (sc?.chooseMin ?? sc?.choose ?? 1); }
  const part = targetedPart(scriptFor(game, o, face));
  return !part || canTarget(game, { ...o, controller: pid }, part, pid);
}

// For a cast menu: the legal targets of a scripted face (null when it takes none).
export function castTargetsFor(game, o, face, pid) {
  const part = targetedPart(scriptFor(game, o, face));
  if (!part) return null;
  const [min, max] = targetCount(part);
  return { legal: legalTargets(game, { ...o, controller: pid }, part, pid), min, max, spell: String(part.target).startsWith('spell'), ...(part.sameOwner && { sameOwner: true }), ...(part.typeSlots && { typeSlots: part.typeSlots }), ...(xTargets(part) && { x: part.count === 'X' ? 'exactly' : 'upTo' }) };
}

// For the response window, sent only to this player: the scripted counters in hand or the command
// zone they can cast right now with a legal target, one per card name (two Counterspells are one
// choice). [{ uid, face, name, cost, counter, targets: [uid…] }]
export function responsesFor(game, pid) {
  const p = game.playerById(pid);
  const z = game.zones.byPlayer[pid];
  if (!p || !z || p.lost || game.phase !== 'playing' || !game.zones.stack.length) return [];
  const out = [];
  const seen = new Set();
  for (const uid of [...z.hand, ...z.command]) {
    const o = game.objects.get(uid);
    castFaces(game.card(o.card)).forEach((f) => {
      const key = `${f.name}|${taxFor(game, o)}`;
      if (seen.has(key)) return;
      const part = targetedPart(scriptFor(game, o, f.face));
      if (!part || !String(part.target).startsWith('spell')) return;
      const targets = legalTargets(game, { ...o, controller: pid }, part, pid);
      if (!targets.length || timingProblem(game, pid, game.card(o.card), f) || maxX(game, p, o, f.face) < 0) return;
      seen.add(key);
      out.push({ uid, face: f.face, name: f.name, cost: costText(parseCost(f.cost), 0, taxFor(game, o)), counter: part.do.some((e) => 'counter' in e || 'counterUnless' in e), targets });
    });
  }
  return out;
}

// one kind of a dig's `kinds` (a list of type-line words, '!Word' for "non-")
const COLOR_WORDS = { White: 'W', Blue: 'U', Black: 'B', Red: 'R', Green: 'G' };
function dig1Fits(game, u, ws) {
  const card = game.card(game.objects.get(u).card), line = card?.type || '';
  return ws.every((w) => (COLOR_WORDS[w] ? (card?.colors || []).includes(COLOR_WORDS[w]) : w === 'Permanent' ? !/\b(Instant|Sorcery)\b/.test(line) : w.startsWith('!') ? !new RegExp(`\\b${w.slice(1)}\\b`, 'i').test(line) : new RegExp(`\\b${w}\\b`, 'i').test(line)));
}
export { targetName, who, objOf, pl, isPlayerId };


// Discover: a card found and not cast goes to its owner's hand.
export function orHand(game, p, spec) {
  const uid = typeof spec === 'object' ? spec.uid : spec;
  const o = game.objects.get(uid);
  if (o?.zone !== 'exile') return null;
  delete o.playableBy;
  // { uid, bottom: true }: "If you don't cast it, put it on the bottom of your library" (Descendants' Path)
  if (spec?.bottom) { const { obj } = moveObject(game, o, 'library', { by: p.id, quiet: true }); const lib = zoneList(game, 'library', o.owner); if (obj && lib[0] === obj.uid) { lib.shift(); lib.push(obj.uid); } return `${game.cardName(o)} went to the bottom of ${p.name}'s library`; }
  moveObject(game, o, 'hand', { by: p.id, quiet: true });
  return `${p.name} put ${game.cardName(o)} into their hand`;
}
