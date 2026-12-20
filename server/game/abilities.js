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
import { matches } from './targets-filter.js';
import { allStatics, characteristics, hasKeyword } from './layers.js';
import { checkIf } from './triggers.js';
import { moveObject, zoneList } from './zones.js';
import { putCounters } from './counters.js';
import { staticsOf } from './statics.js';

const COMBAT = new Set(['combat', 'attackers', 'blockers', 'firstStrike', 'damage', 'endCombat']);
const CARD_TYPES = ['Artifact', 'Battle', 'Creature', 'Enchantment', 'Instant', 'Kindred', 'Land', 'Planeswalker', 'Sorcery'];

export function abilityIf(game, c, ctx) {
  const me = ctx.controller;
  if (c.not) return !checkIf(game, c.not, ctx);
  if (c.selfIs) { const o = game.objects.get(ctx.source); return !!o && o.zone === 'battlefield' && matches(game, `permanent.${c.selfIs}`, o, { controller: me, source: o.uid }); }
  if (c.lifeAboveStart != null) return (game.playerById(me)?.life ?? 0) >= (game.mode?.life ?? 20) + c.lifeAboveStart;
  if (c.castCreature) return !!game.turn?.creatureCast?.[me];
  if (c.graveyardTypes) {
    const kinds = new Set();
    for (const u of game.zones.byPlayer[me]?.graveyard || []) { const t = game.card(game.objects.get(u)?.card)?.type || ''; for (const k of CARD_TYPES) if (new RegExp(`\\b${k}\\b`).test(t)) kinds.add(k); }
    return kinds.size >= c.graveyardTypes;
  }
  if (c.yourStep) return game.turn?.active === me && game.turn?.step === c.yourStep;
  if (c.inCombat) return COMBAT.has(game.turn?.step);
  if (c.notYourTurn) return !!game.turn && game.turn.active !== me;
  if (c.graveyardHas) return (game.zones.byPlayer[me]?.graveyard || []).some((u) => new RegExp(`\\b${c.graveyardHas}\\b`).test(game.card(game.objects.get(u)?.card)?.type || ''));
  if (c.drawnAtLeast) return (game.turn?.drawn?.[me] || 0) >= c.drawnAtLeast;
  if (c.opponentLifeAtMost != null) return game.players.some((p) => !p.lost && p.id !== me && p.life <= c.opponentLifeAtMost);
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
      if (s.untapOthersSteps === 'self' ? o.uid === s.source : matches(game, s.untapOthersSteps, o, { controller: s.controller, source: s.source })) o.tapped = false;
    }
  }
}

// "Your opponents can't cast spells during your turn." (Dragonlord Dromoka): why `pid` can't cast now, or null.
export function castBlocked(game, pid) {
  const t = game.turn;
  if (!t || t.active === pid) return null;
  return allStatics(game).some((s) => s.opponentsNoCastYourTurn && s.controller === t.active) ? "only when it isn't the turn of an opponent whose permanent stops it" : null;
}

// Counts countOf hands here ('ability:<name>'): "instant and sorcery cards you own in exile and in your graveyard" (Crackling Drake)
export function abilityCount(game, name, ctx) {
  const me = ctx.controller;
  if (name === 'spellsExileGrave') return [...game.objects.values()].filter((o) => o.owner === me && !o.token && (o.zone === 'graveyard' || o.zone === 'exile') && /\b(Instant|Sorcery)\b/.test(game.card(o.card)?.type || '')).length;
  throw new Error(`Unknown ability count ${name}`);
}

// How many tokens are made when `n` would be (createToken): Primal Vigor (anyone's), Adrix and Nev (two or
// more, yours), Xorn (Treasures plus one).
export function tokensMade(game, pid, spec, n) {
  const all = allStatics(game);
  n *= 2 ** all.filter((s) => s.tokensTwiceAll).length;
  if (n >= 2) n *= 2 ** all.filter((s) => s.tokensTwiceMin && s.controller === pid && n >= s.tokensTwiceMin).length;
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
  const st = allStatics(game).filter((s) => s.uncounterableSpells && s.controller === o.controller);
  if (!st.length) return false;
  const c = characteristics(game, o);
  return st.some((s) => (s.uncounterableSpells.color ? (c.colors || []).includes(s.uncounterableSpells.color) : s.uncounterableSpells.types.some((t) => new RegExp(`\\b${t}\\b`).test(c.type || ''))));
}
// "Equipment you control have equip {0}" (Puresteel Paladin): is this player's equip free?
export const equipFree = (game, pid) => allStatics(game).some((s) => s.equipFree && s.controller === pid);
// Platinum Angel: "You can't lose the game"
export const cantLoseGame = (game, pid) => staticsOf(game, pid).some((s) => s.cantLoseGame);

// a function (not a constant) so effects.js can read it while the modules load each other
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
}; }
