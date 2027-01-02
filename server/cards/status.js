// How much of a card the engine runs (DESIGN.md "Script status per card"): 'full', 'partial' or
// 'manual'. A card with a script says so itself; a card without one is full when every line of its
// text is keywords the registry knows (with reminder text) or a plain mana ability, and manual
// otherwise. Basic lands and vanilla creatures are full.
import { scriptByName } from './registry.js';

import { KEYWORD_LINE, MANA_LINE, OLD_WEREWOLF, stripReminder } from './drafter.js';
import { isFilterLine } from '../game/mana.js';
import { handActions } from './hand-actions.js';

export function scriptStatus(card) {
  if (!card) return 'manual';
  const faces = card.faces?.length > 1 ? card.faces : [card];
  const per = faces.map((f) => {
    // a transforming card: each face's own script (Liliana, Heretical Healer // Liliana, Defiant Necromancer)
    const s = scriptByName(f.name, card) || scriptByName(card.name, card);
    if (s) return s.status || 'full';
    const lines = String(f.text ?? card.text ?? '').split('\n').map((l) => l.trim()).filter(Boolean);
    // one filter mana ability per permanent (mana.js filterAbilityOf reads the first): An-Havva Township's second stays by hand
    return lines.every((l) => KEYWORD_LINE(l) || MANA_LINE(l) || OLD_WEREWOLF.test(l) || !stripReminder(l)) && lines.filter((l) => isFilterLine(stripReminder(l))).length <= 1 ? 'full' : 'manual';
  });
  if (per.every((x) => x === 'full')) return 'full';
  if (per.every((x) => x === 'manual')) return 'manual';
  return 'partial';
}

// The names of a deck's cards that need playing by hand (partial ones too), each once.
export function byHandCards(deck, db, { sideboard = false } = {}) {
  const ids = [...(deck.main || []), ...(sideboard ? deck.sideboard || [] : [])].map((e) => e.card).concat(deck.commander || [], deck.partner || []);
  return [...new Set(ids)].map((id) => db.get(id)).filter((c) => scriptStatus(c) !== 'full').map((c) => c?.name || 'an unknown card');
}

// The same as cards of the index, each once.
export function byHandCardsOf(deck, db, { sideboard = false } = {}) {
  const ids = [...(deck.main || []), ...(sideboard ? deck.sideboard || [] : [])].map((e) => e.card).concat(deck.commander || [], deck.partner || []);
  return [...new Set(ids)].map((id) => db.get(id)).filter((c) => c && scriptStatus(c) !== 'full');
}

// For the card preview: how much runs, whether the drafter read it from the text, and the lines the
// table still does by hand (when the drafter knows them).
export function scriptInfo(card) {
  const status = scriptStatus(card);
  if (!card) return { status };
  const two = !['split', 'adventure', 'prepare'].includes(card.layout) && card.faces?.length > 1; // each face its own script
  const s = scriptByName(card.name, card) || (two ? scriptByName(card.faces[0].name, card) : null);
  const back = two && !scriptByName(card.name, card) ? scriptByName(card.faces[1].name, card) : null;
  // What the player picks as it enters the battlefield (shock lands' life, a Thriving land's colour)
  const enters = { ...(s?.entersTapped?.payLife && { payLife: s.entersTapped.payLife }), ...(s?.chooseColor && { chooseColor: s.chooseColor === true ? {} : s.chooseColor }), ...(s?.chooseType && { chooseType: s.chooseType }), ...(s?.chooseLandType && { chooseLandType: true }), ...(s?.chooseCardType && { chooseCardType: true }), ...(s?.clone?.filter === 'land' && { copyLand: true }), ...(s?.clone?.yardType === 'Land' && { copyLand: 'graveyard' }), ...(s?.readAhead && { readAhead: s.saga?.last || 1 }) };
  const info = { status, ...(s?.drafted && { drafted: true }), ...(s?.manual?.length && { manual: s.manual }), ...(Object.keys(enters).length && { enters }), ...(back?.entersTapped?.payLife && { entersBack: { payLife: back.entersTapped.payLife } }) };
  if (back?.manual?.length) info.manual = [...(info.manual || []), ...back.manual];
  // buttons for what the table does by hand: "Amass Goblins…", "Create a Food token" (hand-actions.js)
  const byHand = handActions(card, info);
  return byHand.length ? { ...info, byHand: byHand.map(({ spec, ...a }) => a) } : info;
}
