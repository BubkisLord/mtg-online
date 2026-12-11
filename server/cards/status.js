// How much of a card the engine runs (DESIGN.md "Script status per card"): 'full', 'partial' or
// 'manual'. A card with a script says so itself; a card without one is full when every line of its
// text is keywords the registry knows (with reminder text) or a plain mana ability, and manual
// otherwise. Basic lands and vanilla creatures are full.
import { SCRIPTS } from './scripts.js';
import { KEYWORDS } from './keywords.js';

const stripReminder = (line) => line.replace(/\s*\([^)]*\)/g, '').trim();
// "Flying, vigilance" or "Ward {2}": every word a keyword the engine runs by itself (not one that
// needs a per-card part, like an alternative cost or equip).
const KEYWORD_LINE = (line) => stripReminder(line).split(/,\s*/).every((w) => { const k = KEYWORDS[w.replace(/\s*(\{[^}]+\})+$/, '').toLowerCase()]; return !!k && !k.alt && !k.activated && k.rules !== 'condition'; });
const MANA_LINE = (line) => /^\{T\}: Add (\{[WUBRGC]\})+( or \{[WUBRGC]\})*\.$/.test(stripReminder(line)) || /^\{T\}: Add (\{[WUBRGC]\}, )*\{[WUBRGC]\},? or \{[WUBRGC]\}\.$/.test(stripReminder(line));

export function scriptStatus(card) {
  if (!card) return 'manual';
  const faces = card.faces?.length > 1 && card.layout !== 'transform' ? card.faces : [card];
  const per = faces.map((f) => {
    const s = SCRIPTS[f.name] || SCRIPTS[card.name];
    if (s) return s.status || 'full';
    const lines = String(f.text ?? card.text ?? '').split('\n').map((l) => l.trim()).filter(Boolean);
    return lines.every((l) => KEYWORD_LINE(l) || MANA_LINE(l) || !stripReminder(l)) ? 'full' : 'manual';
  });
  if (per.every((x) => x === 'full')) return 'full';
  if (per.every((x) => x === 'manual')) return 'manual';
  return 'partial';
}
