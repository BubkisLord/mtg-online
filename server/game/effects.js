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
import { altisaurCap, umbraMystic } from './replacements.js';
import { noteDamage, noteHurt, during } from './tally.js';
import { moveObject, zoneList, shuffleLibrary, removeObject, releaseControl, drawCards } from './zones.js';
import { afterSpell, castFaces, maxX, paymentFor, altCostsFor, costText, parseCost, taxFor, timingProblem } from './mana.js';
import { scriptByName } from '../cards/registry.js';
import { protectedFrom, playerProtectedFrom } from './protection.js';
import { characteristics, hasKeyword, isCreature, ringBearerOf, pacified, allStatics } from './layers.js';
import { withSlots } from './target-slots.js';
import { legalTargets, pickTargets, targetName, targetCount, xTargets, slotsStillLegal, canTarget } from './targets.js';
import { checkIf, record } from './triggers.js';
import { matches, withAmounts, manaValueOf } from './targets-filter.js';
import { GameError } from './errors.js';
import { lifeGained, staticsOf, redPlus } from './statics.js';
import { PW_EFFECTS } from './effects-pw.js';
import { PW_DUET_EFFECTS } from './effects-pw-duet.js';
import { pwDuetEffects2 } from './effects-pw-duet-2.js';
import { pwDuetEffects3 } from './effects-pw-duet-3.js';
import { pwDuetEffects4 } from './effects-pw-duet-4.js';
import { ME2_EFFECTS } from './effects-me2.js';
import { abilityEffects } from './abilities.js';
import { DECK_EFFECTS } from './effects-decks.js';
import { DECK2_EFFECTS } from './effects-decks2.js';
import { MORE_EFFECTS } from './effects-more.js';
import { BEND_EFFECTS } from './effects-bend.js';
import { preconEffects } from './effects-precon.js';
import { stapleEffects } from './effects-staples.js';
import { avengerEffects } from './effects-avengers.js';
import { widenEffects } from './effects-widen.js';
import { widen2Effects } from './effects-widen2.js';
import { widen3Effects } from './effects-widen3.js';
import { widen4Effects } from './effects-widen4.js';
import { widen5Effects, palmed } from './effects-widen5.js';
import { widen6Effects, vigorOver } from './effects-widen6.js';
import { widen7Effects, attackersSafe, hazed } from './effects-widen7.js';
import { widen8Effects, hostSafe, noteRed } from './effects-widen8.js';
import { widen9Effects } from './effects-widen9.js';
import { widen10Effects } from './effects-widen10.js';
import { widen11Effects, barricaded, graced } from './effects-widen11.js';
import { widen12Effects } from './effects-widen12.js';
import { widen13Effects, damageMills, skinned } from './effects-widen13.js';
import { loadedEffects, noteExcess } from './effects-loaded.js';
import './effects-loaded3.js';
import './effects-loaded4.js';
import './effects-loaded5.js';
import './effects-loaded6.js';
import './effects-loaded7.js';
import './effects-loaded8.js';
import './effects-loaded9.js';
import './effects-loaded10.js';
import './effects-loaded11.js';
import './effects-batch-a.js';
import './effects-batch-b.js';
import './effects-batch-c.js';
import { comeuppance, comeuppanceFor, lengAfter, lengBefore } from './effects-batch-e.js';
import { loaded2Effects } from './effects-loaded2.js';
import { FX, late } from './loaded-kit.js';
import { assassinEffects } from './effects-assassins.js';
import { playedEffects, unpreventable, redirectTo, pariahOf } from './effects-played.js';
import { putCounters, playerCountersAfter } from './counters.js';
import { precon2Effects, tokenSwap } from './effects-precon2.js';
import { laneCEffects } from './effects-lanec.js';
import { laneCEffects2 } from './effects-lanec-2.js';
import { laneCEffects3 } from './effects-lanec-3.js';
import { laneCEffects4 } from './effects-lanec-4.js';
import { TRIGGER_EFFECTS, setEffects } from './effects-triggers.js';
import { KEYWORD_EFFECTS } from './effects-keywords.js';
import { combatEffects } from './effects-combat.js';
import { removalEffects } from './effects-removal.js';
import { libraryEffects } from './effects-library.js';
import { graveyardEffects } from './effects-graveyard.js';
import { permanentEffects } from './effects-permanents.js';
import { gameEffects } from './effects-game.js';

// A split card cast with fuse: both halves' effects, the left one's first (rule 702.102d); null when a half isn't scripted
export function fusedScript(card) {
  const halves = (card?.faces || []).map((f) => scriptByName(f.name, card));
  return halves.length === 2 && halves.every((h) => h?.spell) ? { ...halves[0], spell: halves.flatMap((h) => h.spell) } : null;
}
// The script for an object as it would be cast (face: which half), or null when it is manual.
// An ability on the stack is its own one-part script.
export const MUTATES_ONTO = 'creature.nonHuman.youOwn'; // "target non-Human creature you own"
export function scriptFor(game, o, face = o?.face || 0) {
  if (o?.ability) return { spell: [o.ability.def], ability: true };
  if (!o || o.faceDown || (o.token && !o.token.spellCopy)) return null; // a storm copy runs the card's script
  const card = game.card(o.card);
  if (!card) return null;
  if (o.fused) return fusedScript(card);
  const name = (card.layout === 'transform' ? card.faces?.[face]?.name : castFaces(card)[face]?.name) || card.name;
  const script = withModes(scriptByName(name, card) || (name !== card.name ? scriptByName(card.name, card) : null), o.modes);
  if (o.mutating) return { ...(script || {}), aura: MUTATES_ONTO }; // cast for its mutate cost: it needs a creature to go onto (mutate.js)
  if (o.bestowed && script) return { ...script, aura: 'creature' }; // cast for its bestow cost: an Aura (rule 702.103)
  if (o.kicked && script?.kickedSpell) return { ...script, spell: script.kickedSpell }; // "If the gift was promised, instead destroy two target …" (Wear Down)
  if (o.cleaved && script?.cleaved) return { ...script, spell: script.cleaved }; // cast for its cleave cost (Wash Away)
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
    const cost = { ...(part.cost && { cost: part.cost }), ...(part.paw && { paw: part.paw }) }; // spree, tiered: what this mode adds to the cost; paw: Season of Gathering's {P}
    if (!part.target) return { index, text: part.text, ...cost, ok: true, targets: null };
    const [min, max] = targetCount(part);
    const legal = legalTargets(game, { ...o, controller: pid }, part, pid);
    return { index, text: part.text, ...cost, ok: canTarget(game, { ...o, controller: pid }, part, pid), targets: { legal, min, max, ...withSlots(game, { ...o, controller: pid }, part, pid), spell: String(part.target).startsWith('spell'), ...(part.sameOwner && { sameOwner: true }), ...(part.differentNames && { differentNames: true }), ...(xTargets(part) && { x: part.count === 'X' ? 'exactly' : 'upTo' }) } };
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
export function playerShielded(game, pid, n) {
  if (n > 0 && game.playerById(pid)?.timeOut) return true; // Teferi's Protection
  if (n <= 0 || (game.turn?.preventAllTo?.[pid] !== game.turn?.number && !allStatics(game).some((s) => s.preventToYou && s.controller === pid))) return false; // preventToYou: Glacial Chasm
  for (const u of game.zones.battlefield) {
    const o = game.objects.get(u);
    if (o.controller === pid && (scriptOf0(game, o)?.static || []).some((s) => s.growOnPrevented)) o.counters['+1/+1'] = (o.counters['+1/+1'] || 0) + n;
  }
  return true;
}
export function cappedDamage(game, pid, n, by = null) {
  if (by && by !== pid) n = Math.max(0, n - allStatics(game).filter((s) => s.preventOneFromFoes && s.controller === pid).length); // Heart-Shaped Herb: "prevent 1 of that damage"
  const cap = (game.playerById(pid)?.emblems || []).flatMap((e) => e.static || []).map((s) => s.damageCap).filter((x) => x != null);
  return cap.length ? Math.min(n, ...cap) : n;
}
// Serra the Benevolent's emblem: "If you control a creature, damage that would reduce your life total to
// less than 1 reduces it to 1 instead." How much of n damage still comes off a life total of `life`.
export function lifeFloored(game, pid, n, life) {
  const on = (game.playerById(pid)?.emblems || []).some((e) => (e.static || []).some((s) => s.lifeFloorWithCreature))
    && game.zones.battlefield.some((u) => { const o = game.objects.get(u); return o.controller === pid && isCreature(game, o); });
  return on || graced(game, pid) ? Math.max(0, Math.min(n, life - 1)) : n; // graced: Angel's Grace
}
// Ashiok, Dream Render: "Spells and abilities your opponents control can't cause their controller to search their library."
export function searchBlocked(game, pid) {
  return game.zones.battlefield.some((u) => { const o = game.objects.get(u); return o.controller !== pid && (scriptOf0(game, o)?.static || []).some((s) => s.opponentsCantSearch); });
}
// How much damage a permanent has dealt this turn ("If Chandra has dealt 3 or more damage this turn")
function noteDealt(game, src, n) {
  if (!src) return;
  const turn = game.turn?.number ?? 0;
  if (n > 0) src.everDealt = true; // "as long as ~ hasn't dealt damage yet"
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
  // (one that is gone, sacrificed for the ability say, is told by the ability on the stack: its card is the source's)
  const red = srcObj || (ctx?.source && game.objects.get(ctx.source)) || game.objects.get(ctx?.stackUid);
  if (red) n = redPlus(game, red, srcObj ? srcObj.controller : controller, n, t);
  if (n <= 0) return null;
  // "all damage that would be dealt to you and creatures you control is dealt to it instead" (Heroic Sacrifice)
  { const r = redirectTo(game, isPlayerId(game, t) ? t : objOf(game, t)?.zone === 'battlefield' && isCreature(game, objOf(game, t)) ? objOf(game, t).controller : null) || (isPlayerId(game, t) && pariahOf(game, t)); if (r) t = r.uid; }
  const free = unpreventable(game); // "Damage can't be prevented." (Spider-Punk)
  { const by = srcObj?.controller ?? red?.controller ?? controller, held = !free && comeuppanceFor(game, isPlayerId(game, t) ? t : objOf(game, t)?.zone === 'battlefield' ? objOf(game, t) : null, by); if (held) { comeuppance(game, held, red, by, n); return `${n} damage is prevented`; } }
  if (!free && !isPlayerId(game, t) && hostSafe(game, objOf(game, t))) return `damage to ${game.cardName(objOf(game, t))} is prevented`; // Caduceus
  if (!free && isPlayerId(game, t) && palmed(game, t, red?.uid, n)) return `${n} damage to ${pl(game, t)?.name} is prevented`; // Deflecting Palm
  if (!free && (hazed(game, srcObj) || (!isPlayerId(game, t) && attackersSafe(game, objOf(game, t))))) return `${n} damage is prevented`; // Obscuring Haze, Iroas
  if (!free && srcObj && pacified(game, srcObj)) return `${game.cardName(srcObj)}'s damage is prevented`;
  { const key = isPlayerId(game, t) ? t : objOf(game, t)?.uid; const used = key && !free ? useShield(game, key, n) : 0; n -= used; if (used && n <= 0) return `${used} damage to ${isPlayerId(game, t) ? pl(game, t)?.name : game.cardName(objOf(game, t))} is prevented`; }
  if (srcObj?.zone === 'battlefield' && characteristics(game, srcObj).creature) n *= 2 ** staticsOf(game, srcObj.controller).filter((s) => s.doubleCreatureDamage || (s.doubleDamageFrom && matches(game, s.doubleDamageFrom, srcObj, { controller: srcObj.controller, source: s.source }))).length; // Gratuitous Violence
  // "Prevent all noncombat damage that would be dealt to you and other permanents you control." (The Wanderer;
  // this path is noncombat damage only: combat.js deals its own)
  const sheltered = (pid, uid) => !free && staticsOf(game, pid).some((s) => s.preventNoncombatToYou && s.source !== uid);
  const lifelink = (srcObj && srcObj.zone === 'battlefield' && hasKeyword(game, srcObj, 'lifelink')) || (!srcObj && spellLifelink(game, ctx));
  const deathtouch = srcObj && srcObj.zone === 'battlefield' && hasKeyword(game, srcObj, 'deathtouch');
  let said;
  if (isPlayerId(game, t)) {
    const p = pl(game, t);
    if (!p) return null;
    if (sheltered(p.id, null)) return `${n} damage to ${p.name} is prevented`;
    if (!free && playerProtectedFrom(game, p.id, srcObj || (ctx?.source && game.objects.get(ctx.source)))) return `${n} damage to ${p.name} is prevented`;
    if (!free && playerShielded(game, p.id, n)) return `${n} damage to ${p.name} is prevented`;
    n = cappedDamage(game, p.id, n, (srcObj || game.objects.get(ctx?.source))?.controller ?? ctx?.controller);
    if (n <= 0) return `damage to ${p.name} is prevented`;
    if (!free && damageMills(game, srcObj?.controller ?? controller, p.id)) return skinned(game, srcObj?.controller ?? controller, n); // The Mindskinner
    if (srcObj && srcObj.zone === 'battlefield' && hasKeyword(game, srcObj, 'infect')) { // infect: poison counters instead of life loss
      p.poison = (p.poison || 0) + playerCountersAfter(game, srcObj.controller, n, p.id);
      noteDamage(game, srcObj.controller, p.id, srcObj, n, ctx);
      noteDealt(game, srcObj, n);
      noteHit(game, srcObj, { player: p.id });
      record(game, { type: 'playerDamaged', by: srcObj.controller, player: p.id, n });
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
    if (!free && (scriptOf0(game, o)?.static || []).some((s) => s.preventDamageToSelf === 'yourTurn' && game.turn?.active === o.controller)) return `${game.cardName(o)}'s damage is prevented`;
    if (!free && o.temp?.shield) return `${game.cardName(o)}'s damage is prevented`;
    { const by = srcObj || (ctx?.source && game.objects.get(ctx.source)); const prot = by && !free && protectedFrom(game, o, by); if (prot) return `${game.cardName(o)} has protection from ${prot}: the damage is prevented`; }
    if (sheltered(o.controller, o.uid) || (!free && barricaded(game, o))) return `damage to ${game.cardName(o)} is prevented`;
    if (!free && o.pacified?.both && pacified(game, o)) return `damage to ${game.cardName(o)} is prevented`; // Dovin, Hand of Control
    if (!free && shieldStops(game, o)) return `a shield counter came off ${game.cardName(o)} instead of ${n} damage`;
    if (!free) n = altisaurCap(game, o, n); // Temple Altisaur
    if (!free && (o.temp?.damageAsCounters || scriptOf0(game, o)?.damageAsCounters || vigorOver(game, o))) { putCounters(game, o, '+1/+1', n, o.controller); return `${n} damage to ${game.cardName(o)} is prevented, and it gets that many +1/+1 counters`; } // Anti-Venom
    // "If damage would be dealt to this creature, prevent that damage. Remove a +1/+1 counter from this creature." (Phantom Centaur)
    if (!free && scriptOf0(game, o)?.phantom) { if (o.counters?.['+1/+1'] > 0) { o.counters['+1/+1'] -= 1; if (!o.counters['+1/+1']) delete o.counters['+1/+1']; } return `damage to ${game.cardName(o)} is prevented, and a +1/+1 counter comes off it`; }
    const c = characteristics(game, o);
    if (/\bPlaneswalker\b/.test(c.type)) n = cappedDamage(game, o.controller, n);
    noteExcess(game, o, n, srcObj ? [srcObj.uid] : [], { deathtouch, ctx }); // effects-loaded.js
    if (/\bPlaneswalker\b/.test(c.type) && !c.creature) {
      o.counters.loyalty = Math.max(0, (o.counters.loyalty || 0) - n);
      o.loyaltySet = true;
    } else if (/\bBattle\b/.test(c.type) && !c.creature) { // damage to a battle takes off defence counters
      o.counters.defense = Math.max(0, (o.counters.defense || 0) - n);
      o.defenseSet = true;
    } else if (srcObj && srcObj.zone === 'battlefield' && (hasKeyword(game, srcObj, 'wither') || hasKeyword(game, srcObj, 'infect')) || allStatics(game).some((s) => s.allWither)) { // allWither: Everlasting Torment
      o.counters['-1/-1'] = (o.counters['-1/-1'] || 0) + n; // wither: -1/-1 counters instead of damage
      if (deathtouch) o.deathtouched = true;
    } else {
      o.damage = (o.damage || 0) + n;
      if (deathtouch) o.deathtouched = true;
    }
    if (game.turn) { const rec = ((game.turn.dmgBy ||= {})[o.uid] ||= {}); const k = srcObj?.controller ?? controller; if (k) rec[k] = (rec[k] || 0) + n; } // Grothama: damage dealt to it this turn, by whose sources
    if (n > 0 && c.creature) record(game, { type: 'dealtDamage', uid: o.uid, n, source: srcObj?.uid ?? null }); // Enrage (triggers-more.js)
    if (n > 0 && (srcObj?.controller ?? controller)) record(game, { type: 'hurtBy', uid: o.uid, pid: srcObj?.controller ?? controller, n }); // Phyrexian Obliterator
    if (n > 0 && c.creature && srcObj && game.turn) { const l = ((game.turn.damagedBy ||= {})[o.uid] ||= []); if (!l.includes(srcObj.uid)) l.push(srcObj.uid); } // Sengir Vampire
    said = `${n} damage to ${game.cardName(o)}`;
    if (n > 0) noteHurt(game, o, srcObj, controller);
    noteDealt(game, srcObj, n);
    if (/\bPlaneswalker\b/.test(c.type)) noteHit(game, srcObj, { perm: o.uid });
    // "Whenever this creature deals damage to a Goblin or Orc, destroy that creature." (East-Mark Cavalier)
    const dd = srcObj && (scriptOf0(game, srcObj)?.static || []).find((s) => s.damageDestroys);
    if (dd && new RegExp(`\\b(?:${dd.damageDestroys})\\b`).test(c.type)) o.deathtouched = true;
  }
  noteRed(game, red, srcObj?.controller ?? controller, n); // Temple of Power
  if (lifelink) { const me = pl(game, controller); if (me) { me.life += lifeGained(game, me.id, n); said += `, ${me.name} gains ${n} (lifelink)`; } }
  return said;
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
// The effects themselves, one file per kind (effects-combat.js … effects-game.js; they import their helpers
// from here). Functions rather than objects, so the files load in any order. Later ones, and the
// Object.assign calls further down, win when two use the same name.
export const EFFECTS = {};
Object.assign(EFFECTS, combatEffects(), removalEffects(), libraryEffects(), graveyardEffects(), permanentEffects(), gameEffects());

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
Object.assign(EFFECTS, PW_EFFECTS); // planeswalker effects (effects-pw.js)
Object.assign(EFFECTS, PW_DUET_EFFECTS, pwDuetEffects2(), pwDuetEffects3(), pwDuetEffects4()); // planeswalker effects added by Duet (effects-pw-duet*.js)
Object.assign(EFFECTS, ME2_EFFECTS); // the last Middle-earth cards (effects-me2.js)
Object.assign(EFFECTS, DECK_EFFECTS); // cards that finish the library decks (effects-decks.js)
Object.assign(EFFECTS, KEYWORD_EFFECTS); // cumulative upkeep, enlist, backup … (effects-keywords.js)
Object.assign(EFFECTS, MORE_EFFECTS); // the words of cards/drafter-more.js
Object.assign(EFFECTS, BEND_EFFECTS); // bending, and the cards around it (effects-bend.js)
Object.assign(EFFECTS, avengerEffects()); // Avengers Assemble (effects-avengers.js)
Object.assign(EFFECTS, widen2Effects());
Object.assign(EFFECTS, widen3Effects());
Object.assign(EFFECTS, widen4Effects());
Object.assign(EFFECTS, widen5Effects());
Object.assign(EFFECTS, widen6Effects());
Object.assign(EFFECTS, widen7Effects());
Object.assign(EFFECTS, widen8Effects());
Object.assign(EFFECTS, widen9Effects());
Object.assign(EFFECTS, widen10Effects());
Object.assign(EFFECTS, widen11Effects());
Object.assign(EFFECTS, widen12Effects());
Object.assign(EFFECTS, widen13Effects());
Object.assign(EFFECTS, loadedEffects(), loaded2Effects()); late.createToken = (game, ctx, spec) => EFFECTS.createToken(game, ctx, spec, {}); // the newest precons (effects-loaded*.js)
Object.assign(EFFECTS, playedEffects()); // cards from decks that have been played (effects-played.js)
Object.assign(EFFECTS, assassinEffects()); // Ezio's Brotherhood (effects-assassins.js)
Object.assign(EFFECTS, widenEffects()); // cards that finish library decks (effects-widen.js)
Object.assign(EFFECTS, stapleEffects()); // the most-played Commander cards (effects-staples.js)
Object.assign(EFFECTS, preconEffects()); // Scrappy Survivors, Eldrazi Unbound, Klingon Fury (effects-precon.js)
Object.assign(EFFECTS, precon2Effects()); // Planar Portal, Deep Clue Sea, Draconic Domination (effects-precon2.js)
Object.assign(EFFECTS, laneCEffects(), laneCEffects2(), laneCEffects3(), laneCEffects4()); // one-off deck cards (effects-lanec*.js)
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
  // spliced onto it: those cards' effects after its own (Desperate Ritual)
  const parts = [...(script.spell || []), ...(o.spliced || []).flatMap((s) => scriptByName(s.name, game.card(s.card))?.spell || [])];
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
      if (r.eff === 0 && !r.answer && !checkIf(game, p.if, ctx)) continue; // not again for an answer: what was asked may have changed it (Winter exiles the cards it counts)
      for (; r.eff < (p.do || []).length; r.eff++) {
        const eff = p.do[r.eff];
        if (eff.ifMarked && !r.marks?.[eff.ifMarked]) continue; // "If you do, …": only when it was paid
        if (eff.ifNotMarked && r.marks?.[eff.ifNotMarked]) continue; // "sacrifice it unless you pay {1}": only when it wasn't
        if (eff.onlyIf && !checkIf(game, eff.onlyIf, ctx)) continue; // "Then if …": checked as it happens
        const kind = Object.keys(eff).find((k) => !['to', 'mark', 'ifMarked', 'ifNotMarked', 'onlyIf'].includes(k));
        if (!EFFECTS[kind]) throw new Error(`Unknown effect ${kind} in the script for ${spellName}`);
        if (r.leng?.after) { const more = lengAfter(game, r); if (more) { ask(game, { ...more, resume: { uid: o.uid } }); return 'wait'; } continue; } // Library of Leng
        { const first = lengBefore(game, r, kind); if (first) { ask(game, { ...first, resume: { uid: o.uid } }); return 'wait'; } }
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
        if (game.lengMoved?.length) { const more = lengAfter(game, r); if (more) { ask(game, { ...more, resume: { uid: o.uid } }); return 'wait'; } }
        delete r.leng;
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
  const { obj } = o.seventhAfter && to === 'graveyard' ? moveObject(game, o, 'library', { by: null, quiet: true, index: 6 }) : moveObject(game, o, to, { by: null, quiet: true }); // Approach of the Second Sun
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
  return { legal: legalTargets(game, { ...o, controller: pid }, part, pid), min, max, ...withSlots(game, { ...o, controller: pid }, part, pid, { text: part.text || game.card(o.card)?.faces?.[face || 0]?.text || game.card(o.card)?.text }), spell: String(part.target).startsWith('spell'), ...(part.sameOwner && { sameOwner: true }), ...(part.differentNames && { differentNames: true }), ...(part.typeSlots && { typeSlots: part.typeSlots }), ...(part.differentMv && { differentMv: true }), ...(part.xMv && { xMv: true }), ...(xTargets(part) && { x: part.count === 'X' ? 'exactly' : 'upTo' }) };
}

// For the response window, sent only to this player: the scripted counters in hand or the command
// zone they can cast right now with a legal target, one per card name (two Counterspells are one
// choice). [{ uid, face, name, cost, alt?, counter, targets: [uid…], second?: { legal: [uid…], upTo } }]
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
      // "Counter target spell. Return target permanent to its owner's hand." (Lost in the Mist): the spells here, the other target in `second`
      const aim2 = (target) => legalTargets(game, { ...o, controller: pid }, { target }, pid);
      let targets = part.target2 ? aim2(part.target) : legalTargets(game, { ...o, controller: pid }, part, pid);
      const second = part.target2 ? { legal: aim2(part.target2), upTo: !!part.upTo2 } : null;
      if (second && !second.legal.length && !second.upTo) return;
      if (!targets.length || timingProblem(game, pid, game.card(o.card), f)) return;
      // without the mana, a way to cast it that can be paid: Force of Will's blue card, Fierce Guardianship with your commander out
      const alt = maxX(game, p, o, f.face) >= 0 ? null : altCostsFor(game, pid, game.card(o.card), o).find((a) => a.from === 'hand' && o.zone === 'hand' && a.ok && !a.face && maxX(game, p, o, f.face, a.cost) >= 0);
      if (!alt && maxX(game, p, o, f.face) < 0) return;
      // "costs {2} less to cast if it targets a blue spell" (Mystical Dispute): only the spells it can pay for
      if (!alt && scriptFor(game, o, f.face)?.costLessTarget) targets = targets.filter((u) => paymentFor(game, p, o, { face: f.face, targets: [u] }).payment);
      if (!targets.length) return;
      seen.add(key);
      out.push({ uid, face: f.face, name: f.name, ...(alt && { alt: alt.alt, ...(alt.exileFromHand && { exileFromHand: alt.exileFromHand }) }), cost: alt ? (alt.cost === '{0}' ? alt.alt : `${alt.alt} ${alt.cost}`) : costText(parseCost(f.cost), 0, taxFor(game, o)), counter: part.do.some((e) => 'counter' in e || 'counterUnless' in e), targets, ...(second?.legal.length && { second }) });
    });
  }
  return out;
}
export { targetName, who, objOf, pl, isPlayerId };


// Discover: a card found and not cast goes to its owner's hand.
export function orHand(game, p, spec) {
  if (spec?.then) return FX[spec.then.fx](game, { controller: p.id, name: spec.then.name, targets: [] }, null, null, spec.then.arg); // "If they don't, …" (Cmdr. Troi)
  if (spec?.make) return late.orMake(game, p, spec.make); // "If you don't, create …" (Baral and Kari Zev)
  const uid = typeof spec === 'object' ? spec.uid : spec;
  const o = game.objects.get(uid);
  if (o?.zone !== 'exile') return null;
  delete o.playableBy;
  if (spec?.shuffleIn) { moveObject(game, o, 'library', { by: p.id, quiet: true }); shuffleLibrary(game, p.id); return `${game.cardName(o)} went back into ${p.name}'s library`; } // Sunforger
  if (spec?.draw) { moveObject(game, o, 'library', { index: 0, by: p.id, quiet: true }); drawCards(game, p.id, 1, { by: p.id }); return `${p.name} didn't cast it and drew a card`; } // Yennett, Cryptic Sovereign
  if (spec?.top) { moveObject(game, o, 'library', { index: 0, by: p.id, quiet: true }); return `${game.cardName(o)} stays on top of ${p.name}'s library`; } // Powerbalance
  // { uid, bottom: true }: "If you don't cast it, put it on the bottom of your library" (Descendants' Path)
  if (spec?.bottom) { const { obj } = moveObject(game, o, 'library', { by: p.id, quiet: true }); const lib = zoneList(game, 'library', o.owner); if (obj && lib[0] === obj.uid) { lib.shift(); lib.push(obj.uid); } return `${game.cardName(o)} went to the bottom of ${p.name}'s library`; }
  moveObject(game, o, 'hand', { by: p.id, quiet: true });
  return `${p.name} put ${game.cardName(o)} into their hand`;
}
// used by the effects-*.js files that hold the effects themselves
export { eachPlayerPicks, gainLifeFor, markPaid, shielded, sourceName };
