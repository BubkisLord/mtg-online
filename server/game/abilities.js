// Engine pieces for the activated abilities and static effects drafter-abilities.js reads (lane C of
// the card work): conditions, statics read by other modules, and a few effects.
//   { ability: { selfIs: qual } }          the source matches a filter word ("as long as ~ is equipped")
//   { ability: { lifeAboveStart: n } }     your life is at least n more than the format's starting life
//   { ability: { castCreature: true } }    you've cast a creature spell this turn
//   { ability: { graveyardTypes: n } }     n or more card types among cards in your graveyard (delirium)
//   { ability: { yourStep: 'upkeep' } }    it's that step of your turn
//   { ability: { inCombat: true } }        it's the combat phase
//   { ability: { notYourTurn: true } }     it's an opponent's turn
//   { ability: { not: cond } }             cond doesn't hold
// Statics: { opponentsEnterTapped: filter }, { untapOthersSteps: 'self' | filter },
// { opponentsNoCastYourTurn: true }. Effects: preventCombatFrom.
import { assassinIf } from './effects-assassins.js';
import { exiledWithSource } from './borrowed.js';
import { matches, manaValueOf, countOf } from './targets-filter.js';
import { allStatics, characteristics, hasKeyword, readOnce } from './layers.js';
import { checkIf, untapOne } from './triggers.js';
import { moveObject, zoneList, setController } from './zones.js';
import { putCounters } from './counters.js';
import { staticsOf } from './statics.js';
import { dealDamage } from './effects.js';
import { drawCards } from './zones.js';
import { copySpellFor } from './demonstrate.js';
import { rand } from './util.js';
import { bendCount, bendIf } from './effects-bend.js';
import { preconCount, preconIf } from './effects-precon.js';
import { widen3If } from './effects-widen3.js';
import { widen4If } from './effects-widen4.js';
import { widen6If } from './effects-widen6.js';
import { widen7If } from './effects-widen7.js';
import { widen8If } from './effects-widen8.js';
import { widen9If } from './effects-widen9.js';
import { widen10If } from './effects-widen10.js';
import { widen11If } from './effects-widen11.js';
import { widen12If } from './effects-widen12.js';
import { widen13If } from './effects-widen13.js';
import { loadedIf } from './effects-loaded.js';
import { widen5If } from './effects-widen5.js';
import { playedIf } from './effects-played.js';
import { parseCost, manaSources, sourcesFor, solve, applyPayment, poolFor } from './mana.js';

const COMBAT = new Set(['combat', 'attackers', 'blockers', 'firstStrike', 'damage', 'endCombat']);
const CARD_TYPES = ['Artifact', 'Battle', 'Creature', 'Enchantment', 'Instant', 'Kindred', 'Land', 'Planeswalker', 'Sorcery'];

export function abilityIf(game, c, ctx) {
  const me = ctx.controller;
  if (c.not) return !checkIf(game, c.not, ctx);
  if (c.opponentCastN) return game.players.some((p) => p.id !== me && (game.turn?.spellsCast?.[p.id] || 0) >= c.opponentCastN); // "If an opponent cast three or more spells this turn" (Mindbreak Trap)
  if (c.onBoard) return game.zones.battlefield.filter((u) => matches(game, c.onBoard.filter, game.objects.get(u), { controller: me, source: ctx.source })).length >= c.onBoard.n; // "if there are thirteen or more creatures on the battlefield"
  { const b = bendIf(game, c, ctx); if (b !== undefined) return b; } // effects-bend.js
  { const b = preconIf(game, c, ctx) ?? widen3If(game, c, ctx) ?? widen4If(game, c, ctx) ?? widen5If(game, c, ctx) ?? widen6If(game, c, ctx) ?? widen7If(game, c, ctx) ?? widen8If(game, c, ctx) ?? widen9If(game, c, ctx) ?? widen10If(game, c, ctx) ?? widen11If(game, c, ctx) ?? widen12If(game, c, ctx) ?? widen13If(game, c, ctx) ?? loadedIf(game, c, ctx) ?? playedIf(game, c, ctx) ?? assassinIf(game, c, ctx); if (b !== undefined) return b; } // effects-precon.js
  if (c.xIn) { const x = game.objects.get(ctx.stackUid)?.x || 0; return x >= c.xIn[0] && x <= c.xIn[1]; } // "If X is 2", "If X is 4 or more" (Multiple Choice)
  // "As long as this creature is enchanted by exactly two Auras" (Timber Paladin): [least, most]
  if (c.equippedIs) { const h = game.objects.get(game.objects.get(ctx.source)?.attachedTo); return !!h && h.zone === 'battlefield' && new RegExp(`\\b${c.equippedIs}\\b`).test(characteristics(game, h).type); } // Blade of the Bloodchief
  if (c.aurasOnSelf) { const n = (game.zones?.battlefield || []).filter((u) => { const x = game.objects.get(u); return x.attachedTo === ctx.source && /\bAura\b/.test(x.token?.types || game.card(x.card)?.type || ''); }).length; return n >= c.aurasOnSelf[0] && n <= c.aurasOnSelf[1]; }
  if (c.firstLifeGain) { const p = game.playerById(me); return !!p && (p.lifeGainedThisTurn || 0) <= (ctx.event?.n || 0); } // "Whenever you gain life for the first time each turn" (Gourmand's Talent)
  if (c.otherAttackers) return game.zones.battlefield.some((u) => u !== ctx.source && game.objects.get(u)?.attacking != null && game.objects.get(u).controller === me); // "Whenever Arthur and at least one other creature attack"
  if (c.selfCountersAtLeast) { const o = game.objects.get(ctx.source); return (o?.counters?.[c.selfCountersAtLeast.kind] || 0) >= c.selfCountersAtLeast.n; } // Graft
  if (c.exiledWithAtLeast != null) return exiledWithSource(game, ctx.source).length >= c.exiledWithAtLeast; // Colfenor's Urn (borrowed.js)
  if (c.selfFlag) { const o = game.objects.get(ctx.source); return !!o && o.zone === 'battlefield' && !!o[c.selfFlag]; } // an ability it gained (Ascendant Spirit: effects-lanec.js)
  if (c.selfIs) { const o = game.objects.get(ctx.source); return !!o && o.zone === 'battlefield' && matches(game, `permanent.${c.selfIs}`, o, { controller: me, source: o.uid }); }
  if (c.yourLifeAtMost != null) return (game.playerById(me)?.life ?? 0) <= c.yourLifeAtMost;
  if (c.lifeAboveStart != null) return (game.playerById(me)?.life ?? 0) >= (game.mode?.life ?? 20) + c.lifeAboveStart;
  if (c.castCreature) return !!game.turn?.creatureCast?.[me];
  if (c.graveyardTypes) {
    const kinds = new Set();
    for (const u of game.zones.byPlayer[me]?.graveyard || []) { const t = game.card(game.objects.get(u)?.card)?.type || ''; for (const k of CARD_TYPES) if (new RegExp(`\\b${k}\\b`).test(t)) kinds.add(k); }
    return kinds.size >= c.graveyardTypes;
  }
  if (c.yourStep) return game.turn?.active === me && game.turn?.step === c.yourStep;
  if (c.inCombat) return COMBAT.has(game.turn?.step);
  if (c.snowSpent) return !!(game.objects.get(ctx.stackUid)?.snowSpent || game.objects.get(ctx.source)?.snowSpent); // "If {S} was spent to cast this spell"
  // "if you've cast three or more instant and sorcery spells this turn" (Arclight Phoenix), "… two or more spells …"
  if (c.castAtLeast) return ((c.instSorc ? game.turn?.instSorcCast?.[me] : game.turn?.spellsCast?.[me]) || 0) >= c.castAtLeast;
  if (c.selfInGraveyard) return game.objects.get(ctx.source)?.zone === 'graveyard'; // "if this card is in your graveyard"
  if (c.colorsPaid) { // "if {W}{W} was spent to cast it": { colorsPaid: 'WW' }
    const paid = game.objects.get(ctx.stackUid)?.colorsPaid || game.objects.get(ctx.source)?.colorsPaid || {}; // the spell, or the permanent it became
    const need = {}; for (const ch of c.colorsPaid) need[ch] = (need[ch] || 0) + 1;
    return Object.entries(need).every(([ch, n]) => (paid[ch] || 0) >= n);
  }
  if (c.rollIn) { const r = game.lastRoll?.result ?? 0; return r >= c.rollIn[0] && r <= c.rollIn[1]; } // a d20 table's row
  if (c.hadPlusAtLeast) return (ctx.event?.counters?.['+1/+1'] || 0) >= c.hadPlusAtLeast; // Ochre Jelly, as it died
  if (c.opponentPoison) return game.players.some((p) => !p.lost && p.id !== me && (p.poison || 0) >= c.opponentPoison); // Corrupted
  if (c.nonlandEntered) return (game.turn?.typesEntered?.[me] || []).filter((t) => !/\bLand\b/.test(t)).length >= c.nonlandEntered; // Celebration
  if (c.maxSpeed) return (game.playerById(me)?.speed || 0) >= 4;
  if (c.eventNotCast) return !game.objects.get(ctx.event?.subject ?? ctx.event?.newUid ?? ctx.event?.uid)?.castFrom; // "if it wasn't cast" (Rapid Augmenter)
  // "a noncreature spell with mana value less than this creature's power" (Pollywog Prodigy)
  if (c.eventSpellMvBelowPower) { const sp = game.objects.get(ctx.event?.uid), me2 = game.objects.get(ctx.source); return !!sp && !!me2 && manaValueOf(game, sp) < (characteristics(game, me2).power || 0); }
  if (c.wasCast) return !!game.objects.get(ctx.source)?.castFrom;
  // Guardian Project: the creature that entered shares its name with none of your other creatures or creature cards in your graveyard
  if (c.eventNewName) {
    const x = game.objects.get(ctx.event?.subject ?? ctx.event?.newUid);
    if (!x) return false;
    const n = game.cardName(x), isCreature = (o) => /\bCreature\b/.test(o.zone === 'battlefield' ? characteristics(game, o).type : game.card(o.card)?.type || '');
    return ![...game.zones.battlefield, ...(game.zones.byPlayer[me]?.graveyard || [])].map((u) => game.objects.get(u)).some((o) => o.uid !== x.uid && (o.zone === 'graveyard' || o.controller === me) && isCreature(o) && game.cardName(o) === n);
  }
  if (c.selfHasType) { const o = game.objects.get(ctx.source); return !!o && new RegExp(`\\b${c.selfHasType}\\b`).test(characteristics(game, o).type); }
  if (c.eventPowerOver) { // "if that creature's power is greater than ~'s power" (Yorvo), "if it had power greater than ~'s power" (Drizzt)
    const s = game.objects.get(ctx.source), x = ctx.event?.snap || game.objects.get(ctx.event?.subject);
    return !!s && !!x && s.zone === 'battlefield' && (characteristics(game, x).power || 0) > (characteristics(game, s).power || 0);
  }
  if (c.typeEntered) return (game.turn?.typesEntered?.[me] || []).some((line) => c.typeEntered.some((w) => new RegExp(`\\b${w}\\b`).test(line))); // Cleaving Reaper
  if (c.altPaid) return !!game.objects.get(ctx.stackUid ?? ctx.source)?.altPaid;
  if (c.additionalPaid) return !!game.objects.get(ctx.stackUid ?? ctx.source)?.additionalPaid; // "If this spell's additional cost was paid" (Voltage Surge)
  if (c.step) return game.turn?.step === c.step; // "Activate only during the end of combat step" (Desert)
  if (c.notYourTurn) return !!game.turn && game.turn.active !== me;
  if (c.graveyardHas) return (game.zones.byPlayer[me]?.graveyard || []).some((u) => new RegExp(`\\b${c.graveyardHas}\\b`).test(game.card(game.objects.get(u)?.card)?.type || ''));
  if (c.drawnAtLeast) return (game.turn?.drawn?.[me] || 0) >= c.drawnAtLeast;
  if (c.opponentLifeAtMost != null) return game.players.some((p) => !p.lost && p.id !== me && p.life <= c.opponentLifeAtMost);
  if (c.sameNameLands) { const n = new Map(); for (const u of game.zones.battlefield) { const o = game.objects.get(u); if (o.controller === me && /\bLand\b/.test(characteristics(game, o).type)) n.set(game.cardName(o), (n.get(game.cardName(o)) || 0) + 1); } return Math.max(0, ...n.values()) >= c.sameNameLands; } // Endless Atlas
  if (c.controlCount) return game.zones.battlefield.filter((u) => matches(game, c.controlCount.filter, game.objects.get(u), { controller: me, source: ctx.source })).length >= c.controlCount.n;
  if (c.attackerSelfOrCommander) { const a = game.objects.get(ctx.event?.uid); return !!a && (a.uid === ctx.source || !!a.isCommander); } // Ironsoul Enforcer: "this creature or a commander you control attacks"
  if (c.defenderMoreLands) { const d = ctx.event?.player ?? ctx.event?.defender; const lands = (pid) => game.zones.battlefield.filter((u) => { const o = game.objects.get(u); return o.controller === pid && /\bLand\b/.test(characteristics(game, o).type); }).length; return !!d && game.playerById(d) && lands(d) > lands(me); } // Aerial Surveyor: "if defending player controls more lands than you"
  if (c.opponentMoreLands) { const lands = (pid) => game.zones.battlefield.filter((u) => { const o = game.objects.get(u); return o.controller === pid && /\bLand\b/.test(characteristics(game, o).type); }).length; return game.players.some((p) => !p.lost && p.id !== me && lands(p.id) > lands(me)); }
  throw new Error(`Unknown ability condition ${JSON.stringify(c)}`);
}

// "Creatures your opponents control enter tapped." (Kinjalli's Sunwing): does `o` enter tapped?
export function opponentsEnterTapped(game, o) {
  return allStatics(game).some((s) => s.opponentsEnterTapped && s.controller !== o.controller && matches(game, s.opponentsEnterTapped, o, { controller: o.controller, source: o.uid }));
}

// "Untap all permanents you control during each other player's untap step." (Seedborn Muse), "Untap ~ …"
// (Endbringer): in `active`'s untap step, each other player untaps what their statics name.
export function untapOthersSteps(game, active) {
  for (const s of allStatics(game)) {
    if (!s.untapOthersSteps || s.controller === active || game.playerById(s.controller)?.lost) continue;
    for (const u of game.zones.battlefield) {
      const o = game.objects.get(u);
      if (!o.tapped || o.controller !== s.controller || hasKeyword(game, o, 'doesntUntap')) continue;
      if (s.untapOthersSteps === 'self' ? o.uid === s.source : matches(game, s.untapOthersSteps, o, { controller: s.controller, source: s.source })) untapOne(game, o);
    }
  }
}

// "Your opponents can't cast spells during your turn." (Dragonlord Dromoka): why `pid` can't cast now, or null.
export function castBlocked(game, pid) {
  const t = game.turn;
  if (!t) return null;
  // "Each player can't cast more than one spell each turn." (Arcane Laboratory, Eidolon of Rhetoric): { spellsPerTurn: 1 }
  const most = allStatics(game).reduce((n, s) => (s.spellsPerTurn ? Math.min(n, s.spellsPerTurn) : n), Infinity);
  if ((t.spellsCast?.[pid] || 0) >= most) return `no more than ${most === 1 ? 'one spell' : `${most} spells`} each turn`;
  if (t.castOnlyOne?.[pid]) return `on a later turn (${t.castOnlyOne[pid]})`;
  if (game.playerById(pid)?.silencedTurn === t.number) return 'on a later turn (Silence)';
  if (game.playerById(pid)?.noCastYet) return 'on your next turn or later'; // Innocuous Researcher
  if (t.active === pid) return null;
  return allStatics(game).some((s) => s.opponentsNoCastYourTurn && s.controller === t.active) ? "only when it isn't the turn of an opponent whose permanent stops it" : null;
}

// Counts countOf hands here ('ability:<name>'): "instant and sorcery cards you own in exile and in your graveyard" (Crackling Drake)
export function abilityCount(game, name, ctx) {
  const me = ctx.controller;
  if (name === 'eventLivePower') { const u = ctx.event?.subject ?? ctx.event?.uid, x = game.objects.get(u); return x?.zone === 'battlefield' ? Math.max(0, characteristics(game, x).power || 0) : Math.max(0, ctx.event?.enteredPower || 0); } // "that creature's power" (Terror of the Peaks)
  if (name === 'spellsExileGrave') return [...game.objects.values()].filter((o) => o.owner === me && !o.token && (o.zone === 'graveyard' || o.zone === 'exile') && /\b(Instant|Sorcery)\b/.test(game.card(o.card)?.type || '')).length;
  // basic land types among your lands; by filter, not characteristics: it is asked while a creature's own size is worked out
  if (name === 'domain') return ['Plains', 'Island', 'Swamp', 'Mountain', 'Forest'].filter((w) => game.zones.battlefield.some((u) => matches(game, `land.you.${w}`, game.objects.get(u), { controller: me, source: ctx.source }))).length;
  if (name === 'graveyardTypes') { const kinds = new Set(); for (const u of game.zones.byPlayer[me]?.graveyard || []) { const t = game.card(game.objects.get(u)?.card)?.type || ''; for (const k of CARD_TYPES) if (new RegExp(`\\b${k}\\b`).test(t)) kinds.add(k); } return kinds.size; } // Deluge of Doom
  { const hs = /^handShort(\d+)$/.exec(name); if (hs) { const t = game.objects.get(ctx.targets?.[0]); return t ? Math.max(0, Number(hs[1]) - zoneList(game, 'hand', t.controller).length) : 0; } } // Flunk
  { const b = bendCount(game, name, ctx); if (b !== undefined) return b; } // effects-bend.js
  { const b = preconCount(game, name, ctx); if (b !== undefined) return b; } // effects-precon.js
  throw new Error(`Unknown ability count ${name}`);
}

// How many tokens are made when `n` would be (createToken): Primal Vigor (anyone's), Adrix and Nev (two or
// more, yours), Xorn (Treasures plus one).
export function tokensMade(game, pid, spec, n) {
  const all = allStatics(game);
  n *= 2 ** all.filter((s) => s.tokensTwiceAll).length;
  if (n >= 2) n *= 2 ** all.filter((s) => s.tokensTwiceMin && s.controller === pid && n >= s.tokensTwiceMin).length;
  if (/\bCreature\b/.test(spec.types || 'Token Creature')) n *= 3 ** all.filter((s) => s.tripleCreatureTokens && s.controller === pid).length; // Ojer Taq
  if (spec.name === 'Treasure' && n > 0) n += all.filter((s) => s.treasurePlusOne && s.controller === pid).length;
  return n;
}
// "for each creature in your party" (Journey to Oblivion): up to one each of Cleric, Rogue, Warrior and Wizard among your creatures
export function partySize(game, pid) {
  const roles = ['Cleric', 'Rogue', 'Warrior', 'Wizard'];
  const fits = game.zones.battlefield.map((u) => game.objects.get(u)).filter((o) => o.controller === pid && characteristics(game, o).creature).map((o) => roles.filter((r) => new RegExp(`\\b${r}\\b`).test(characteristics(game, o).type)));
  let best = 0;
  const go = (i, used, n) => { if (n > best) best = n; if (i >= fits.length || best === 4) return; go(i + 1, used, n); for (const r of fits[i]) if (!used.has(r)) { used.add(r); go(i + 1, used, n + 1); used.delete(r); } };
  go(0, new Set(), 0);
  return best;
}
// Academy Manufactor: a Clue, Food or Treasure made means one of each -> the other kinds to make, or [].
export function oneOfEach(game, pid, spec) {
  if (!['Clue', 'Food', 'Treasure'].includes(spec.name) || spec.oneOfEach) return [];
  const k = allStatics(game).filter((s) => s.clueFoodTreasure && s.controller === pid).length;
  return k ? ['Clue', 'Food', 'Treasure'].filter((x) => x !== spec.name) : [];
}

// "Creature spells you control can't be countered" (Rhythm of the Wild): is this spell on the stack protected?
export function spellUncounterable(game, o) {
  if (game.turn?.safeSpells?.includes(o.controller)) return true; // Veil of Summer
  if (o.cantCounter) return true; // paid for with Cavern of Souls
  const st = allStatics(game).filter((s) => s.uncounterableSpells && (s.uncounterableSpells.anyone || s.controller === o.controller));
  if (!st.length) return false;
  const c = characteristics(game, o);
  return st.some((s) => (s.uncounterableSpells.all ? true : s.uncounterableSpells.color ? (c.colors || []).includes(s.uncounterableSpells.color) : s.uncounterableSpells.types.some((t) => new RegExp(`\\b${t}\\b`).test(c.type || ''))));
}
// "Equipment you control have equip {0}" (Puresteel Paladin): is this player's equip free?
export const equipFree = (game, pid) => allStatics(game).some((s) => s.equipFree && s.controller === pid);
// Platinum Angel: "You can't lose the game"
export const cantLoseGame = (game, pid) => staticsOf(game, pid).some((s) => s.cantLoseGame);

// a function (not a constant) so effects.js can read it while the modules load each other
// Blocking rules from statics: { blockOnlyBy: [filters], filter } ("can't be blocked except by legendary creatures")
// and { blockerCant: filter, filter } (Sidar Kondo): why `blocker` can't block `atk`, or null (combat.js evasion)
export function blockRestriction(game, blocker, atk) {
  { const c = (atk.temp?.noBlockersColor || []).find((x) => (characteristics(game, blocker).colors || []).includes(x)); if (c) return `can't be blocked by ${{ W: 'white', U: 'blue', B: 'black', R: 'red', G: 'green' }[c]} creatures this turn`; } // Skrelv
  if (atk.temp?.hasteBlockersOnly && !hasKeyword(game, blocker, 'haste')) return 'can be blocked only by creatures with haste this turn'; // Agility Bobblehead
  for (const s of allStatics(game)) {
    if (!s.blockOnlyBy && !s.blockerCant) continue;
    const ctx = { controller: s.controller, source: s.source };
    if (!matches(game, s.filter, atk, ctx)) continue;
    if (s.ifDefenderMost) { // Hooded Horror: "as long as defending player controls the most creatures or is tied for the most"
      const n = (pid) => game.zones.battlefield.filter((u) => { const o = game.objects.get(u); return o.controller === pid && characteristics(game, o).creature; }).length;
      const mine = n(blocker.controller);
      if (game.players.some((p) => !p.lost && n(p.id) > mine)) continue;
    }
    // "can't be blocked as long as defending player controls an artifact" (Neurok Spy): the blocker's controller defends
    if (s.ifDefenderControls && !game.zones.battlefield.some((u) => { const x = game.objects.get(u); return x.controller === blocker.controller && matches(game, s.ifDefenderControls, x, { controller: blocker.controller, source: s.source }); })) continue;
    if (s.blockOnlyBy && !s.blockOnlyBy.some((f) => matches(game, f, blocker, ctx))) return s.why;
    if (s.blockerCant && matches(game, s.blockerCant, blocker, ctx)) return s.why;
  }
  return null;
}

// "Nontoken creatures you control have riot." (Rhythm of the Wild): does `o`, entering, get riot's choice? Not when
// it has riot of its own (its own trigger asks).
export function riotGranted(game, o) {
  if (!o || o.riot || (game.card(o.card)?.keywords || []).some((k) => /^riot$/i.test(k))) return false;
  return allStatics(game).some((s) => s.grantRiot && matches(game, s.grantRiot, o, { controller: s.controller, source: s.source }));
}

// "Exile a creature card from your graveyard" as a cost (Ongoing Investigation): the cards that can pay it, the
// oldest first, never the source itself ({ exileGraveCost: { filter, n, label } })
export function graveCostCards(game, pid, def, src) {
  const of = (q) => (game.zones.byPlayer[q]?.graveyard || []).map((u) => game.objects.get(u)).filter((x) => x && x.uid !== src?.uid && matches(game, def.exileGraveCost.filter, x, { controller: pid, source: src?.uid }));
  // "Exile two creature cards from a single graveyard" (Night Soil): yours if it has enough, else the first that does
  if (def.exileGraveCost.anyGraveyard) { const n = Number(def.exileGraveCost.n) || 1; for (const q of [pid, ...(game.players || []).map((x) => x.id).filter((x) => x !== pid)]) { const l = of(q); if (l.length >= n) return l; } return of(pid); }
  return of(pid);
}

var EFFECTS_REF; // (var: set while the modules are still loading) effects.js's table, handed over as it loads (the modules load each other)
export function abilityEffects(effects) { EFFECTS_REF = effects; return {
  // "Prevent all combat damage that would be dealt by target attacking creature this turn." (Kor Haven)
  preventCombatFrom(game, ctx) {
    const out = [];
    for (const t of ctx.targets || []) {
      const o = game.objects.get(t);
      if (o?.zone !== 'battlefield' || !characteristics(game, o).creature) continue;
      o.temp = { ...(o.temp || {}), noCombatDamage: true };
      out.push(game.cardName(o));
    }
    return out.length ? `combat damage by ${out.join(', ')} will be prevented this turn` : null;
  },
  // Scavenging Ooze: "Exile target card from a graveyard. If it was a creature card, put a +1/+1 counter on ~ and you gain 1 life."
  exileGraveCardIfCreature(game, ctx, spec) {
    const o = game.objects.get(ctx.targets?.[0]);
    if (!o || o.zone !== 'graveyard') return null;
    const creature = /\bCreature\b/.test(game.card(o.card)?.type || '');
    const name = game.cardName(o);
    moveObject(game, o, 'exile', { by: null, quiet: true });
    if (!creature) return `exiled ${name}`;
    const me = game.objects.get(ctx.source);
    if (me?.zone === 'battlefield' && spec.counter) putCounters(game, me, '+1/+1', spec.counter, ctx.controller);
    const p = game.playerById(ctx.controller);
    const gain = spec.life ? EFFECTS_REF.gainLife(game, ctx, spec.life, {}) : null;
    return [`exiled ${name}`, me?.zone === 'battlefield' ? `${game.cardName(me)} got a +1/+1 counter` : null, gain].filter(Boolean).join('; ') || (p && null);
  },
  // "Search your library for a card named ~" (Elvish Clancaller): the source's own name
  searchNamedSelf(game, ctx, spec) {
    return EFFECTS_REF.search(game, ctx, { ...spec, named: ctx.name || game.cardName(game.objects.get(ctx.source)) });
  },
  // "It becomes a Vampire in addition to its other types." (Captivating Vampire): for good, on the target
  addTypesTarget(game, ctx, types) {
    const o = game.objects.get(ctx.targets?.[0]);
    if (!o || o.zone !== 'battlefield') return null;
    o.addTypes = [...new Set([...(o.addTypes || []), ...types])];
    return `${game.cardName(o)} is ${/^[AEIOU]/.test(types[0]) ? 'an' : 'a'} ${types.join(' ')} in addition to its other types`;
  },
  // "Return target creature card from your graveyard to the battlefield. You gain life equal to that creature's
  // toughness." (Cleric Class level 3)
  reanimateGainToughness(game, ctx) {
    const o = game.objects.get(ctx.targets?.[0]);
    if (!o || o.zone !== 'graveyard') return null;
    const { obj } = moveObject(game, o, 'battlefield', { by: null, quiet: true, controller: ctx.controller });
    if (!obj) return null;
    const n = Math.max(0, characteristics(game, obj).toughness || 0);
    const gain = n ? EFFECTS_REF.gainLife(game, ctx, n, {}) : null;
    return [`returned ${game.cardName(obj)} to the battlefield`, gain].filter(Boolean).join('; ');
  },
  // "Copy target instant or sorcery spell you control. You may choose new targets for the copy." (Nivix Guildmage)
  copyTargetSpell(game, ctx) {
    const spell = game.objects.get(ctx.targets?.[0]);
    if (!spell || spell.zone !== 'stack') return 'its target is gone';
    copySpellFor(game, spell, game.playerById(ctx.controller));
    return `copied ${game.cardName(spell)}`;
  },
  // "For each token you control, create a token that's a copy of that permanent." (Second Harvest); `ofTarget`:
  // the targeted player's (Clone Legion). The copies are yours.
  copyEach(game, ctx, spec) {
    const whose = spec.ofTarget ? ctx.targets?.[0] : ctx.controller;
    const list = game.zones.battlefield.filter((u) => { const o = game.objects.get(u); return o.controller === whose && matches(game, spec.filter, o, { controller: whose, source: ctx.source }); });
    const out = list.map((u) => EFFECTS_REF.copyToken(game, { ...ctx, targets: [u] }, 1, { to: 'target' })).filter(Boolean);
    return out.join('; ') || null;
  },
  // Boomerang Basics: "Return target nonland permanent to its owner's hand. If you controlled that permanent, draw a card."
  bounceDrawIfMine(game, ctx) {
    const o = game.objects.get(ctx.targets?.[0]);
    if (!o || o.zone !== 'battlefield') return null;
    const mine = o.controller === ctx.controller, name = game.cardName(o);
    moveObject(game, o, 'hand', { by: null, quiet: true });
    if (mine) drawCards(game, ctx.controller, 1);
    return `returned ${name} to its owner's hand${mine ? ' and drew a card' : ''}`;
  },
  // Chandra's Ignition: "Target creature you control deals damage equal to its power to each other creature and each opponent."
  biteAll(game, ctx, spec) {
    const src = game.objects.get(ctx.targets?.[0]);
    if (!src || src.zone !== 'battlefield') return null;
    const n = Math.max(0, characteristics(game, src).power || 0);
    if (!n) return `${game.cardName(src)} has no power`;
    for (const u of [...game.zones.battlefield]) { const o = game.objects.get(u); if (u !== src.uid && characteristics(game, o).creature) dealDamage(game, src, u, n, { controller: src.controller }); }
    if (spec.opponents) for (const p of game.players) if (!p.lost && p.id !== ctx.controller) dealDamage(game, src, p.id, n, { controller: src.controller });
    return `${game.cardName(src)} dealt ${n} damage to each other creature${spec.opponents ? ' and each opponent' : ''}`;
  },
  // "Return all Zombie creature cards from your graveyard to the battlefield tapped" (Zombie Apocalypse)
  reanimateAllTapped(game, ctx, words) {
    const ws = String(words).split(/\s+/);
    const all = zoneList(game, 'graveyard', ctx.controller).map((u) => game.objects.get(u)).filter((o) => o && ws.every((w) => new RegExp(`\\b${w}\\b`).test(game.card(o.card)?.type || '')));
    for (const o of all) { const { obj } = moveObject(game, o, 'battlefield', { by: null, quiet: true, controller: ctx.controller }); if (obj) obj.tapped = true; }
    return all.length ? `returned ${all.length} card${all.length === 1 ? '' : 's'} tapped` : 'nothing to return';
  },
  // Release to Memory: "Exile target opponent's graveyard. For each creature card exiled this way, create a 1/1 … Spirit."
  exileGraveTokens(game, ctx, spec) {
    const pid = ctx.targets?.[0];
    if (!game.playerById(pid)) return null;
    let creatures = 0;
    for (const u of [...zoneList(game, 'graveyard', pid)]) { const o = game.objects.get(u); if (/\bCreature\b/.test(game.card(o.card)?.type || '')) creatures++; moveObject(game, o, 'exile', { by: null, quiet: true }); }
    const made = creatures ? EFFECTS_REF.createToken(game, ctx, { ...spec.token, n: creatures }, {}) : null;
    return [`exiled ${game.playerName(pid)}'s graveyard`, made].filter(Boolean).join('; ');
  },
  // Access Denied: "Counter target spell. Create X 1/1 Thopters with flying, where X is that spell's mana value."
  counterThenTokens(game, ctx, spec) {
    const sp = game.objects.get(ctx.targets?.[0]);
    if (!sp || sp.zone !== 'stack') return null;
    const mv = sp.ability ? 0 : manaValueOf(game, sp);
    const said = EFFECTS_REF.counter(game, ctx, true, {});
    const made = mv ? EFFECTS_REF.createToken(game, ctx, { ...spec.token, n: mv }, {}) : null;
    return [said, made].filter(Boolean).join('; ');
  },
  // Grapple with the Past: "Mill three cards, then you may return a creature or land card from your graveyard to your hand."
  millThenReturn(game, ctx, spec) {
    const pid = ctx.controller;
    if (!ctx.answer) {
      for (const u of zoneList(game, 'library', pid).slice(0, spec.n)) moveObject(game, game.objects.get(u), 'graveyard', { by: null, quiet: true });
      const options = zoneList(game, 'graveyard', pid).map((u) => game.objects.get(u)).filter((o) => spec.types.some((t) => new RegExp(`\\b${t}\\b`).test(game.card(o.card)?.type || ''))).map((o) => ({ value: o.uid, label: game.cardName(o), card: o.card }));
      if (!options.length) return `milled ${spec.n}`;
      const where = spec.to === 'battlefield' ? `the battlefield${spec.tapped ? ' tapped' : ''}` : 'your hand';
      return { wait: { pid, kind: 'resolve', private: false, prompt: `${ctx.name}: return a ${spec.types.join(' or ').toLowerCase()} card from your graveyard to ${where}${spec.must ? '' : '?'}`, options, min: spec.must ? 1 : 0, max: 1 } };
    }
    const o = game.objects.get([].concat(ctx.answer)[0]);
    if (!o || o.zone !== 'graveyard') return 'returned nothing';
    if (spec.to === 'battlefield') { const { obj } = moveObject(game, o, 'battlefield', { by: null, quiet: true, controller: pid }); if (obj && spec.tapped) obj.tapped = true; return `returned ${game.cardName(o)} to the battlefield`; }
    moveObject(game, o, 'hand', { by: null, quiet: true });
    return `returned ${game.cardName(o)} to hand`;
  },
  // Tales of the Ancestors: each player with fewer cards in hand than the most draws up to that many
  drawUpToMost(game) {
    const ps = game.players.filter((p) => !p.lost);
    const most = Math.max(0, ...ps.map((p) => zoneList(game, 'hand', p.id).length));
    const out = [];
    for (const p of ps) { const n = most - zoneList(game, 'hand', p.id).length; if (n > 0) { drawCards(game, p.id, n); out.push(`${p.name} drew ${n}`); } }
    return out.join(', ') || 'nobody drew';
  },
  // Curse of the Swine: each exiled target's controller (as it was targeted) creates the token
  // "return any number of target Aura and/or Equipment cards from your graveyard to the battlefield attached to enchanted
  // creature" (Mantle of the Ancients): each target that is still there comes back on the creature the source is on
  returnAttachedToHost(game, ctx) {
    const src = game.objects.get(ctx.source), host = src && game.objects.get(src.attachedTo);
    if (!host || host.zone !== 'battlefield') return 'it is attached to nothing';
    const out = [];
    for (const u of ctx.targets || []) {
      const o = game.objects.get(u);
      if (!o || o.zone !== 'graveyard') continue;
      const { obj } = moveObject(game, o, 'battlefield', { by: null, quiet: true, controller: ctx.controller });
      if (obj) { obj.attachedTo = host.uid; out.push(game.cardName(obj)); }
    }
    return out.length ? `${out.join(', ')} returned attached to ${game.cardName(host)}` : null;
  },
  // "return two creature cards at random from your graveyard to the battlefield" (Moldgraf Monstrosity): { reanimateRandom: { n, type } }
  reanimateRandom(game, ctx, spec) {
    const yard = zoneList(game, 'graveyard', ctx.controller).filter((u) => new RegExp(`\\b${spec.type || 'Creature'}\\b`).test(game.card(game.objects.get(u)?.card)?.type || ''));
    const out = [];
    for (let i = 0; i < (spec.n || 1) && yard.length; i++) {
      const u = yard.splice(Math.floor(rand() * yard.length), 1)[0];
      const { obj } = moveObject(game, game.objects.get(u), 'battlefield', { by: null, quiet: true, controller: ctx.controller });
      if (obj) out.push(game.cardName(obj));
    }
    return out.length ? `returned ${out.join(' and ')} at random` : 'no creature cards to return';
  },
  // "The player to your right gains control of this artifact." (Bucknard's Everfull Purse): the player before you in turn order
  giveRight(game, ctx) {
    const o = game.objects.get(ctx.source), ps = (game.players || []).filter((p) => !p.lost);
    const i = ps.findIndex((p) => p.id === ctx.controller);
    if (!o || o.zone !== 'battlefield' || i < 0 || ps.length < 2) return null;
    const to = ps[(i - 1 + ps.length) % ps.length];
    setController(game, o, to.id);
    return `${to.name} gains control of ${game.cardName(o)}`;
  },
  // "Until end of turn, you don't lose this mana as steps and phases end." (Savage Ventmaw): the pool as it stands now
  // stays until the turn ends (turns.js emptyPools)
  keepManaEot(game, ctx) {
    const p = game.playerById(ctx.controller);
    if (!p) return null;
    p.turnMana = { turn: game.turn?.number, mana: { ...p.manaPool } };
    return `${p.name} keeps this mana until end of turn`;
  },
  // "{1}{W}: Attach this Aura to target creature you control." (Felidar Umbra), "{B}{B}: Attach this Equipment to …" (Cranial Plating)
  attachSelfTo(game, ctx) {
    const me = game.objects.get(ctx.source), t = game.objects.get(ctx.targets?.[0]);
    if (!me || me.zone !== 'battlefield' || !t || t.zone !== 'battlefield' || !characteristics(game, t).creature || me.attachedTo === t.uid) return null;
    me.attachedTo = t.uid;
    return `${game.cardName(me)} is now attached to ${game.cardName(t)}`;
  },
  // "Target creature deals damage to itself equal to its power." (Justice Strike, Inner Struggle)
  damageSelfPower(game, ctx) {
    const o = game.objects.get(ctx.targets?.[0]);
    if (!o || o.zone !== 'battlefield') return null;
    const n = Math.max(0, characteristics(game, o).power || 0);
    return n ? dealDamage(game, o, o.uid, n, { controller: o.controller }) : `${game.cardName(o)} has no power`;
  },
  // "For each creature destroyed this way, its controller creates …" (March of Souls): game.lastDestroyedBy from destroyAll
  tokenEachDestroyed(game, ctx, spec) {
    const out = (game.lastDestroyedBy || []).map((pid) => EFFECTS_REF.createToken(game, { ...ctx, controller: pid }, { ...spec.token, n: 1 }, {}));
    return out.filter(Boolean).join('; ') || null;
  },
  tokenEachTargetController(game, ctx, spec) {
    const out = [];
    (ctx.targets || []).forEach((u, i) => {
      const pid = ctx.targetControllers?.[i];
      if (!pid || game.zones.battlefield.includes(u)) return; // still there: it wasn't exiled
      out.push(EFFECTS_REF.createToken(game, { ...ctx, controller: pid }, { ...spec.token, n: 1 }, {}));
    });
    return out.filter(Boolean).join('; ') || null;
  },
  // Spectral Deluge: bounce each creature with toughness X or less, X counted on resolution
  bounceAllCounted(game, ctx, spec) {
    const n = countOf(game, spec.count, ctx);
    return EFFECTS_REF.bounceAll(game, ctx, `${spec.filter}.${spec.stat}${n}`, {});
  },
  // "When the permanent you don't control dies this turn, you gain 2 life." (Devouring Tendrils): watched in triggers.js
  watchDies(game, ctx, spec) {
    const u = ctx.targets?.[spec.which ?? 0];
    const o = game.objects.get(u);
    if (!o || o.zone !== 'battlefield' || !game.turn) return null;
    (game.turn.dieWatch ||= []).push({ uid: u, turn: game.turn.number, controller: ctx.controller, card: game.objects.get(ctx.stackUid)?.card ?? null, text: spec.text, do: spec.do, ...(spec.target && { target: spec.target, upTo: spec.upTo }) });
    return null;
  },
  // Fatal Push: "Destroy target creature if it has mana value 2 or less. Revolt — … 4 or less instead if a permanent
  // left the battlefield under your control this turn." (checked as it resolves)
  destroyIfMv(game, ctx, spec) {
    const o = game.objects.get(ctx.targets?.[0]);
    if (!o || o.zone !== 'battlefield') return null;
    const le = spec.revoltLe != null && game.turn?.leftUnder?.[ctx.controller] ? spec.revoltLe : spec.le, mv = manaValueOf(game, o);
    if (mv > le) return `${game.cardName(o)} has mana value ${mv}: not destroyed`;
    return EFFECTS_REF.destroy(game, ctx, true, {});
  },
  // Thunderous Orator: "it gains flying until end of turn if you control a creature with flying. The same is true for first strike, …"
  keywordsIfYouHave(game, ctx, kws) {
    const o = game.objects.get(ctx.source);
    if (!o || o.zone !== 'battlefield') return null;
    const mine = game.zones.battlefield.map((u) => game.objects.get(u)).filter((x) => x.controller === ctx.controller && characteristics(game, x).creature);
    const got = kws.filter((k) => mine.some((x) => hasKeyword(game, x, k)));
    if (got.length) o.temp.keywords = [...new Set([...(o.temp.keywords || []), ...got])];
    return got.length ? `${game.cardName(o)} gains ${got.join(', ')} until end of turn` : null;
  },
  // Rakdos Charm: "Each creature deals 1 damage to its controller."
  creaturesHitControllers(game, ctx, n) {
    const out = [];
    for (const u of [...game.zones.battlefield]) { const o = game.objects.get(u); if (o && characteristics(game, o).creature) out.push(dealDamage(game, o, o.controller, n, { controller: o.controller })); }
    return out.filter(Boolean).length ? `each creature dealt ${n} damage to its controller` : null;
  },
  // Sokenzan Smelter: "you may pay {1} and sacrifice an artifact. If you do, …" (marks `paid` when both were done)
  mayPayAndSacrifice(game, ctx, spec, eff) {
    const p = game.playerById(ctx.controller);
    if (!p) return null;
    const pay = solve(parseCost(spec.cost), { pool: poolFor(game, p), sources: sourcesFor(game, manaSources(game, p.id), null), life: p.life, x: 0 });
    const fodder = game.zones.battlefield.filter((u) => matches(game, spec.filter, game.objects.get(u), { controller: p.id, source: ctx.source }));
    if (!pay || !fodder.length) return `${p.name} can't pay ${spec.cost} and sacrifice ${spec.label}`;
    if (!ctx.answer) return { wait: { pid: p.id, kind: 'resolve', private: false, prompt: `${ctx.name}: pay ${spec.cost} and sacrifice ${spec.label}?`, options: [...fodder.map((u) => ({ value: u, label: `Sacrifice ${game.cardName(game.objects.get(u))}` })), { value: 'no', label: "Don't pay" }], min: 1, max: 1 } };
    const pick = game.objects.get([].concat(ctx.answer)[0]);
    if (!pick || !fodder.includes(pick.uid)) return `${p.name} didn't pay`;
    const again = solve(parseCost(spec.cost), { pool: poolFor(game, p), sources: sourcesFor(game, manaSources(game, p.id).filter((x) => x.uid !== pick.uid), null), life: p.life, x: 0 });
    if (!again) return `${p.name} can't pay ${spec.cost}`;
    applyPayment(game, p, again);
    moveObject(game, pick, 'graveyard', { by: p.id, quiet: true, sacrifice: true });
    const r = game.objects.get(ctx.stackUid)?.resolving;
    if (r && eff?.mark) (r.marks ||= {})[eff.mark] = true;
    return `${p.name} paid ${spec.cost} and sacrificed ${game.cardName(pick)}`;
  },
  // "Exile ~." as a spell's last words: it's exiled instead of put into the graveyard (a permanent's own "Exile ~": exiled)
  exileSelfSpell(game, ctx) {
    const st = game.objects.get(ctx.stackUid);
    if (st && st.zone === 'stack' && !st.ability) { st.exileAfter = true; return null; }
    const o = game.objects.get(ctx.source);
    if (o?.zone === 'battlefield') { moveObject(game, o, 'exile', { by: null, quiet: true }); return `exiled ${game.cardName(o)}`; }
    return null;
  },
  // Necromantic Selection: "Destroy all creatures, then return a creature card put into a graveyard this way to the
  // battlefield under your control. It's a black Zombie in addition to its other colors and types."
  wrathReturnOne(game, ctx) {
    if (!ctx.answer) {
      const before = new Set(game.players.flatMap((p) => zoneList(game, 'graveyard', p.id)));
      const said = EFFECTS_REF.destroyAll(game, ctx, 'Creature', {});
      const options = game.players.flatMap((p) => zoneList(game, 'graveyard', p.id)).filter((u) => !before.has(u)).map((u) => game.objects.get(u)).filter((o) => o && /\bCreature\b/.test(game.card(o.card)?.type || '')).map((o) => ({ value: o.uid, label: `${game.cardName(o)} (${game.playerName(o.owner)}'s)`, card: o.card }));
      if (!options.length) return said;
      return { wait: { pid: ctx.controller, kind: 'resolve', private: false, prompt: `${ctx.name}: return a creature card put into a graveyard this way`, options, min: 1, max: 1 } };
    }
    const o = game.objects.get([].concat(ctx.answer)[0]);
    if (!o || o.zone !== 'graveyard') return 'returned nothing';
    const { obj } = moveObject(game, o, 'battlefield', { by: null, quiet: true, controller: ctx.controller });
    if (obj) { obj.addTypes = [...(obj.addTypes || []), 'Zombie']; obj.addColors = [...(obj.addColors || []), 'B']; }
    return obj ? `returned ${game.cardName(obj)} as a black Zombie` : 'returned nothing';
  },
  // Phthisis: "Destroy target creature. Its controller loses life equal to its power plus its toughness."
  destroyLosePT(game, ctx) {
    const o = game.objects.get(ctx.targets?.[0]);
    if (!o || o.zone !== 'battlefield') return null;
    const c = characteristics(game, o), n = Math.max(0, (c.power || 0) + (c.toughness || 0)), pid = o.controller;
    const said = EFFECTS_REF.destroy(game, ctx, true, { to: 'target' });
    const p = game.playerById(pid);
    if (p && n) p.life -= n;
    return [said, p && n ? `${p.name} lost ${n} life (${p.life})` : null].filter(Boolean).join('; ') || null;
  },
  // Pigment Storm: "~ deals 5 damage to target creature. Excess damage is dealt to that creature's controller instead."
  damageExcess(game, ctx, n, eff) {
    const v = game.objects.get(ctx.targets?.[0]);
    if (!v || v.zone !== 'battlefield') return null;
    const src = game.objects.get(ctx.source);
    const s0 = src?.zone === 'battlefield' ? src : null;
    const left = characteristics(game, v).creature ? Math.max(0, (characteristics(game, v).toughness || 0) - (v.damage || 0)) : n;
    const out = [dealDamage(game, s0, v.uid, Math.min(n, left), ctx)];
    if (n > left && !eff?.gain) out.push(dealDamage(game, s0, v.controller, n - left, ctx));
    if (n > left && eff?.gain) out.push(EFFECTS_REF.gainLife(game, ctx, n - left, {})); // Razor Rings: "You gain life equal to the excess damage dealt this way" 
    return out.filter(Boolean).join(', ') || null;
  },
  // Sold Out: "Exile target creature. If it was dealt damage this turn, create a Clue token." (damage marked on it this turn)
  exileIfDamaged(game, ctx, spec) {
    const v = game.objects.get(ctx.targets?.[0]);
    if (!v || v.zone !== 'battlefield') return null;
    const hurt = (v.damage || 0) > 0, name = game.cardName(v);
    moveObject(game, v, 'exile', { by: null, quiet: true });
    const more = hurt ? spec.then.map((e) => { const [k] = Object.keys(e); return EFFECTS_REF[k]?.(game, ctx, e[k], e); }).filter((x) => typeof x === 'string') : [];
    return [`exiled ${name}`, ...more].join('; ');
  },
  // Maelstrom Pulse: "Destroy target nonland permanent and all other permanents with the same name as that permanent."
  destroySameName(game, ctx) {
    const o = game.objects.get(ctx.targets?.[0]);
    if (!o || o.zone !== 'battlefield') return null;
    const name = game.cardName(o);
    const others = game.zones.battlefield.filter((u) => u !== o.uid && game.cardName(game.objects.get(u)) === name);
    return EFFECTS_REF.destroy(game, { ...ctx, targets: [o.uid, ...others] }, true, { to: 'target' });
  },
  // Syphon Mind: "Each other player discards a card. You draw a card for each card discarded this way."
  syphonMind(game, ctx) {
    const others = game.players.filter((p) => !p.lost && p.id !== ctx.controller);
    if (!ctx.answer) { const n = others.filter((p) => zoneList(game, 'hand', p.id).length).length; if (n) drawCards(game, ctx.controller, n); }
    return EFFECTS_REF.discard(game, ctx, 1, { to: 'eachOpponent' });
  },
  // Time Wipe: "Return a creature you control to its owner's hand, then destroy all creatures."
  bounceOwnThenWipe(game, ctx) {
    const mine = game.zones.battlefield.filter((u) => { const o = game.objects.get(u); return o.controller === ctx.controller && characteristics(game, o).creature; });
    if (mine.length && !ctx.answer) return { wait: { pid: ctx.controller, kind: 'resolve', private: false, prompt: `${ctx.name}: return a creature you control to its owner's hand`, options: mine.map((u) => ({ value: u, label: game.cardName(game.objects.get(u)), card: game.objects.get(u).card })), min: 1, max: 1 } };
    const pick = game.objects.get([].concat(ctx.answer || [])[0]);
    const out = [];
    if (pick?.zone === 'battlefield' && pick.controller === ctx.controller) { out.push(`returned ${game.cardName(pick)} to its owner's hand`); moveObject(game, pick, 'hand', { by: null, quiet: true }); }
    out.push(EFFECTS_REF.destroyAll(game, ctx, 'Creature'));
    return out.filter(Boolean).join('; ');
  },
  // Ram Through: "Target creature you control deals damage equal to its power to target creature you don't
  // control. If the creature you control has trample, excess damage is dealt to that creature's controller instead."
  biteTrample(game, ctx) {
    const src = game.objects.get(ctx.targets?.[0]), v = game.objects.get(ctx.targets?.[1]);
    if (!src || src.zone !== 'battlefield' || !v || v.zone !== 'battlefield') return null;
    const n = Math.max(0, characteristics(game, src).power || 0);
    if (!hasKeyword(game, src, 'trample') || !characteristics(game, v).creature) return dealDamage(game, src, v.uid, n, { controller: src.controller }) || null;
    const left = Math.max(0, (characteristics(game, v).toughness || 0) - (v.damage || 0));
    const out = [dealDamage(game, src, v.uid, Math.min(n, left), { controller: src.controller })];
    if (n > left) out.push(dealDamage(game, src, v.controller, n - left, { controller: src.controller }));
    return out.filter(Boolean).join(', ') || null;
  },
  // Windfall: "Each player discards their hand, then draws cards equal to the greatest number of cards a
  // player discarded this way."
  windfall(game) {
    const ps = game.players.filter((x) => !x.lost);
    let most = 0;
    for (const p of ps) {
      const hand = [...zoneList(game, 'hand', p.id)];
      most = Math.max(most, hand.length);
      for (const u of hand) moveObject(game, game.objects.get(u), 'graveyard', { by: p.id, quiet: true });
      if (hand.length) (game.trig ||= []).push({ type: 'discards', pid: p.id, n: hand.length });
    }
    for (const p of ps) drawCards(game, p.id, most);
    return `each player discarded their hand and drew ${most}`;
  },
  // Skull Raid: "Target opponent discards two cards. If fewer than two cards were discarded this way, you draw
  // cards equal to the difference." The shortfall is known before the discard; drawn once (not again on the answer).
  discardDrawShort(game, ctx, n) {
    const t = ctx.targets?.[0];
    if (!ctx.answer && t && game.playerById(t)) {
      const short = Math.max(0, n - zoneList(game, 'hand', t).length);
      if (short) drawCards(game, ctx.controller, short);
    }
    return EFFECTS_REF.discard(game, ctx, n, { to: 'target' });
  },
  // "Return target creature card from your graveyard to the battlefield. That creature gains haste. At the
  // beginning of the next end step, sacrifice it." (Apprentice Necromancer; Whip of Erebos exiles it, and it's
  // exiled if it would leave): { reanimateUntilEnd: { haste, atEnd: 'sacrifice' | 'exile', exileIfLeaves } }
  reanimateUntilEnd(game, ctx, spec) {
    const o = game.objects.get(ctx.targets?.[0]);
    if (!o || o.zone !== 'graveyard') return null;
    const { obj } = moveObject(game, o, 'battlefield', { by: null, quiet: true, controller: ctx.controller });
    if (!obj) return null;
    if (spec.haste) obj.keywordsKept = [...new Set([...(obj.keywordsKept || []), 'haste'])];
    if (spec.exileIfLeaves) obj.unearthed = true;
    const name = game.cardName(obj);
    (game.delayed ||= []).push({ step: 'end', afterTurn: -1, ...(spec.yourEnd && { turnOf: ctx.controller }), controller: ctx.controller, card: null, do: [spec.atEnd === 'exile' ? { exileUid: obj.uid } : { sacrificeUid: obj.uid }], text: `${ctx.name}: ${spec.atEnd === 'exile' ? 'exile' : 'sacrifice'} ${name}` });
    return `${name} returned to the battlefield with haste until the next end step`;
  },
  // "Exile target creature. Return that card to the battlefield under its owner's control at the beginning of
  // the next end step." (Mistmeadow Witch; Mystifying Maze returns it tapped): { exileUntilEnd: { tapped } }
  exileUntilEnd(game, ctx, spec) {
    const out = [];
    for (const t of ctx.targets || []) {
      const o = game.objects.get(t);
      if (!o || o.zone !== 'battlefield') continue;
      const name = game.cardName(o);
      const { obj } = moveObject(game, o, 'exile', { by: null, quiet: true });
      if (obj && !obj.token) (game.delayed ||= []).push({ step: 'end', afterTurn: -1, controller: ctx.controller, card: null, do: [{ returnExiled: { uid: obj.uid, ...(spec.tapped && { tapped: true }) } }], text: `${ctx.name}: return ${name} to the battlefield` });
      out.push(`exiled ${name} until the next end step`);
    }
    return out.join(', ') || null;
  },
  // the delayed half of exileUntilEnd: back under its owner's control
  returnExiled(game, ctx, v) {
    const o = game.objects.get(v.uid);
    if (!o || o.zone !== 'exile') return null;
    const { obj } = moveObject(game, o, 'battlefield', { by: null, quiet: true, controller: o.owner });
    if (obj && v.tapped) obj.tapped = true;
    return obj ? `${game.cardName(obj)} returned to the battlefield${v.tapped ? ' tapped' : ''}` : null;
  },
}; }

// Speed (rule 702.179): it starts at 1 as you first control something with "Start your engines!", then goes up by one, once on each
// of your turns, when an opponent loses life; 4 is max speed. Read with the state-based checks.
export function trackSpeed(game) {
  // the board is worked out once for all of it: asked after every action, this was more than half the time of a long game
  const starters = readOnce(game, () => new Set(game.players.filter((p) => !p.lost && !p.speed && game.zones.battlefield.some((u) => { const o = game.objects.get(u); return o.controller === p.id && !o.faceDown && characteristics(game, o).keywords.has('start your engines!'); })).map((p) => p.id)));
  for (const p of game.players) {
    if (p.lost) continue;
    if (starters.has(p.id)) {
      p.speed = 1;
      game.emit('note', { text: `${p.name} started their engines: speed 1.` }, { by: null, manual: false });
    } else if (p.speed && p.speed < 4 && game.turn?.active === p.id && p.speedTurn !== game.turn.number && game.players.some((x) => x.id !== p.id && x.lostLifeThisTurn)) {
      p.speed += 1; p.speedTurn = game.turn.number;
      game.emit('note', { text: `${p.name}'s speed is now ${p.speed}${p.speed === 4 ? ' (max speed)' : ''}.` }, { by: null, manual: false });
    }
  }
}
