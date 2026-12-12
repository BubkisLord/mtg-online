// How much of a card the engine runs (DESIGN.md "Script status per card"): 'full', 'partial' or
// 'manual'. A card with a script says so itself; a card without one is full when every line of its
// text is keywords the registry knows (with reminder text) or a plain mana ability, and manual
// otherwise. Basic lands and vanilla creatures are full.
import { scriptByName } from './registry.js';

import { KEYWORD_LINE, MANA_LINE, stripReminder } from './drafter.js';

export function scriptStatus(card) {
  if (!card) return 'manual';
  const faces = card.faces?.length > 1 && card.layout !== 'transform' ? card.faces : [card];
  const per = faces.map((f) => {
    const s = scriptByName(f.name, card) || scriptByName(card.name, card);
    if (s) return s.status || 'full';
    const lines = String(f.text ?? card.text ?? '').split('\n').map((l) => l.trim()).filter(Boolean);
    return lines.every((l) => KEYWORD_LINE(l) || MANA_LINE(l) || !stripReminder(l)) ? 'full' : 'manual';
  });
  if (per.every((x) => x === 'full')) return 'full';
  if (per.every((x) => x === 'manual')) return 'manual';
  return 'partial';
}
