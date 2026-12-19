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

// a function (not a constant) so effects.js can read it while the modules load each other
export function abilityEffects() { return {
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
}; }
