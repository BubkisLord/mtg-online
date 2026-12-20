// Effects added by card automation lane B (triggered abilities, Dec 2026). Merged into EFFECTS by effects.js.
import { moveObject, zoneList } from './zones.js';
import { isPermanentType } from './mana.js';
// effects.js merges these in; its own effects are reached through the registry it passes back (setEffects)
let EFFECTS_REF = null;
export const setEffects = (e) => { EFFECTS_REF = e; };

// Does a card's type line fit "a land card", "a Goblin permanent card", "a permanent card with mana value 3
// or less"? spec: { types: ['Land'] | ['Goblin'], permanent?, mvLe? }
function cardFits(game, o, spec) {
  const c = game.card(o.card);
  const line = c?.type || '';
  if (spec.permanent && !isPermanentType(line)) return false;
  if ((spec.types || []).some((t) => !new RegExp(`\\b${t}\\b`, 'i').test(line))) return false;
  if (spec.mvLe != null && (c?.mv ?? c?.cmc ?? 0) > spec.mvLe) return false;
  return true;
}

export const TRIGGER_EFFECTS = {
  // "draw cards equal to the difference" (Kozilek): up to N cards in hand. { drawUpTo: 7 }
  drawUpTo(game, ctx, n) {
    const short = n - zoneList(game, 'hand', ctx.controller).length;
    if (short <= 0) return null;
    return EFFECTS_REF.draw(game, ctx, short, { draw: short });
  },
  // "Reveal the top card of your library. If it's a land card, put it onto the battlefield. Otherwise, put
  // that card into your hand." (Coiling Oracle) and its kin: { revealTop: { reveal, fits, may, yes, no } }
  //   yes: 'battlefield' | 'battlefieldTapped' | 'hand'   where a fitting card goes (asked first with `may`)
  //   no:  'hand' | 'graveyard' | null                     where any other card goes (null: it stays on top)
  revealTop(game, ctx, v) {
    const pid = ctx.controller;
    const top = zoneList(game, 'library', pid)[0]; // the top of a library is its first card
    const o = top && game.objects.get(top);
    if (!o) return `${game.playerName(pid)}'s library is empty`;
    const name = game.cardName(o);
    const shown = v.reveal ? `${game.playerName(pid)} revealed ${name}` : `${game.playerName(pid)} looked at the top card`;
    const fits = cardFits(game, o, v.fits || {});
    if (fits && v.may && !ctx.answer) return { wait: { pid, kind: 'resolve', private: !v.reveal, prompt: `${ctx.name}: put ${name} ${v.yes === 'hand' ? 'into your hand' : 'onto the battlefield'}?`, options: [{ value: 'yes', label: 'Yes', primary: true }, { value: 'no', label: 'No' }], min: 1, max: 1, cards: [o.card] } };
    const go = fits && (!v.may || [].concat(ctx.answer)[0] === 'yes') ? v.yes : v.no;
    if (!go) return `${shown}; it stays on top`;
    const to = go === 'battlefieldTapped' ? 'battlefield' : go;
    const { obj } = moveObject(game, o, to, { by: null, quiet: true, ...(to === 'battlefield' && { controller: pid }) });
    if (obj && go === 'battlefieldTapped') obj.tapped = true;
    return `${shown} and put it ${to === 'battlefield' ? `onto the battlefield${go === 'battlefieldTapped' ? ' tapped' : ''}` : to === 'hand' ? 'into their hand' : 'into their graveyard'}`;
  },
  // "You may …" on a trigger with no target, asked as it resolves: { mayDo: '<what>', mark: 'may' };
  // the effects after it carry ifMarked: 'may' (cards/drafter-triggers.js morePart). The answer 'yes'
  // marks the resolving ability, the same way a paid "If you do" cost does.
  mayDo(game, ctx, v, eff) {
    const pid = ctx.controller;
    if (!ctx.answer) return { wait: { pid, kind: 'resolve', private: false, prompt: `${ctx.name}: ${v}?`, options: [{ value: 'yes', label: 'Yes', primary: true }, { value: 'no', label: 'No' }], min: 1, max: 1 } };
    if ([].concat(ctx.answer)[0] !== 'yes') return `${game.playerName(pid)} chose not to`;
    const r = eff?.mark && game.objects.get(ctx.stackUid)?.resolving;
    if (r) (r.marks ||= {})[eff.mark] = true;
    return null;
  },
};
