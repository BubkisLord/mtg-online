// How many copies of a card a deck may hold. The legality check (server/decks/format.js) and the deckbuilder both use it,
// on card data { name, type, text }.
const WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
export const isBasic = (c) => /\bBasic\b/.test(c?.type || '') && /\bLand\b/.test(c?.type || '');

// usual: the mode's own limit (4, or 1 in Commander). A card's own words win over it, whichever way they go:
// Relentless Rats (any number), Nazgûl (up to nine), Seven Dwarves (up to seven), Vazal (only one).
export function copyLimit(c, usual) {
  const text = c?.text || '';
  if (isBasic(c) || /A deck can have any number of cards named/i.test(text)) return Infinity;
  const upTo = /A deck can have up to (\w+) cards named/i.exec(text)?.[1].toLowerCase();
  const n = upTo ? (WORDS.includes(upTo) ? WORDS.indexOf(upTo) : Number(upTo)) : 0;
  if (n > 0) return n;
  return /deck can have only one (?:copy of this card|card named)/i.test(text) ? 1 : usual;
}
