// Protection (rule 702.16): "Protection from red", "protection from creatures", "protection from everything",
// "protection from Dragons", "protection from black and from white". What it stops here: being targeted by,
// dealt damage by, and blocked by (combat.js evasion) what it names. (Enchanting and equipping are left to
// the table.)
import { characteristics } from './layers.js';

const COLOUR = { white: 'W', blue: 'U', black: 'B', red: 'R', green: 'G' };
const TYPES = { creatures: 'Creature', artifacts: 'Artifact', enchantments: 'Enchantment', instants: 'Instant', sorceries: 'Sorcery', planeswalkers: 'Planeswalker', lands: 'Land' };
const SINGULAR = (w) => ({ Elves: 'Elf', Dwarves: 'Dwarf', Wolves: 'Wolf', Werewolves: 'Werewolf', Fungi: 'Fungus', Allies: 'Ally' }[w] || w.replace(/s$/, ''));

// The words a permanent's protection names ("red", "creatures", "Dragons"…), from its text and granted keywords
export function protectionWords(game, o) {
  const c = characteristics(game, o);
  const out = [];
  const read = (list) => { for (const w of list.split(/,\s*(?:and\s+)?(?:from\s+)?|\s+and\s+from\s+|\s+and\s+/).map((x) => x.trim()).filter(Boolean)) out.push(w); };
  for (const [, list] of (c.text || '').matchAll(/\b[Pp]rotection from ((?:the )?[A-Za-z, ]+?(?:and from [A-Za-z]+)?)(?=[.\n(;]|$)/g)) read(list);
  for (const k of c.keywords || []) { const m = /^protection from (.+)$/.exec(String(k)); if (m) read(m[1]); }
  return out;
}

// Does o have protection from src (a spell, a permanent or an ability's source)? The word it is protected by, or null.
export function protectedFrom(game, o, src) {
  if (!o || !src || o === src || o.zone !== 'battlefield') return null;
  const words = protectionWords(game, o);
  if (!words.length) return null;
  const c = characteristics(game, src);
  const colors = c.colors || [];
  for (const w0 of words) {
    const w = w0.replace(/^the /, '');
    if (w === 'everything') return w0;
    if (COLOUR[w.toLowerCase()] && colors.includes(COLOUR[w.toLowerCase()])) return w0;
    if (w === 'all colors' && colors.length) return w0;
    if (w === 'multicolored' && colors.length > 1) return w0;
    if (w === 'monocolored' && colors.length === 1) return w0;
    if (w === 'colorless' && !colors.length) return w0;
    if (TYPES[w] && new RegExp(`\\b${TYPES[w]}\\b`).test(c.type || '')) return w0;
    if (/^[A-Z][a-z]+$/.test(w) && new RegExp(`\\b${SINGULAR(w)}\\b`).test(c.type || '')) return w0;
  }
  return null;
}
