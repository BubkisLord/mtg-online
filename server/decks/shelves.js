// Which shelf a library deck sits on, so a growing library stays browsable. Pure: works from a deck's
// owner, tags and (for precons) the set it came from. The client groups and orders by these names.
export const SHELVES = ['Your decks', 'Friends’ decks', 'Baselines', 'Middle-earth', 'Built Commander decks', 'Built 60-card decks', 'Commander precons', '60-card precons', 'Universes Beyond'];

// The Lord of the Rings and The Hobbit (their sets, plus decks built from them and tagged middle-earth).
const MIDDLE_EARTH = new Set(['ltr', 'ltc', 'hob', 'hoc']);
// Other crossover ("Universes Beyond") sets, kept apart from Magic's own worlds.
const UNIVERSES_BEYOND = new Set(['fin', 'fic', 'fca', 'msc', 'msh', 'spm', 'spe', 'tmt', 'tmc', 'trc', 'pip', 'who', '40k', 'acr', 'bot', 'rex', 'ugin']);
// Secret Lair drops are mostly Magic's own; these are crossovers.
const UB_SECRET_LAIR = /hatsune|miku|walking dead|stranger things|street fighter|fortnite|godzilla|transformers|sonic|tomb raider|marvel|spongebob/i;

const setOf = (d) => String(d.meta?.set || d.tags?.find((t) => t.startsWith('set-'))?.slice(4) || '').toLowerCase();

// me: the asking player's id (decks they own are "Your decks"); null for spectators.
export function shelfOf(d, me = null) {
  if (me && d.owner === me) return 'Your decks';
  const tags = d.tags || [];
  if (tags.includes('baseline')) return 'Baselines';
  const library = tags.includes('precon') || tags.includes('library') || d.owner === 'library' || !d.owner;
  if (!library) return 'Friends’ decks';
  const set = setOf(d);
  if (tags.includes('middle-earth') || MIDDLE_EARTH.has(set)) return 'Middle-earth';
  if (tags.includes('universes-beyond') || UNIVERSES_BEYOND.has(set) || (set === 'sld' && UB_SECRET_LAIR.test(d.name))) return 'Universes Beyond';
  // lists built for the library (decks/library/*.txt), as opposed to imported precons
  if (tags.includes('library') && !tags.includes('precon')) return d.format === 'commander' ? 'Built Commander decks' : 'Built 60-card decks';
  return d.format === 'commander' ? 'Commander precons' : '60-card precons';
}
