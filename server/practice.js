// Practice games (DESIGN.md "Rules wiki and tutorials"): a new player against a bot, with fixed decks
// from decks/practice/ and the coach's tips on the table (public/table/coach-data.js). The decks are
// built from the card index each time it changes; they never go into the deck library.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseDeckText, resolveDeck } from './decks/text.js';
import { GameError } from './game/engine.js';

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'decks', 'practice');
export const PRACTICE_DECKS = { you: 'practice-you', bot: 'practice-bot' };
export const isPracticeDeck = (id) => Object.values(PRACTICE_DECKS).includes(id);

let cache = { db: null, decks: null };

// { you, bot }: deck objects as decks/format.js has them (id, name, main…). Throws a GameError when
// the card index lacks one of the cards.
export function practiceDecks(db) {
  if (cache.db === db && cache.decks) return cache.decks;
  const decks = {};
  for (const [who, id] of Object.entries(PRACTICE_DECKS)) {
    const text = fs.readFileSync(path.join(DIR, `${who}.txt`), 'utf8');
    const parsed = parseDeckText(text);
    const r = resolveDeck(parsed, db, { format: 'constructed' });
    if (r.unknown.length) throw new GameError(`Practice games need the card index to have ${r.unknown.slice(0, 3).join(', ')}: run \`npm run scryfall\` on the host`);
    decks[who] = { schema: 1, id, name: parsed.name || id, owner: 'library', format: 'constructed', version: 1, commander: null, partner: null, main: r.main, sideboard: [], tags: ['practice'], source: 'built' };
  }
  cache = { db, decks };
  return decks;
}

// A practice deck by id, or null (for the lobby's deck lookups: a rematch keeps the same decks).
export function practiceDeck(db, id) {
  if (!isPracticeDeck(id)) return null;
  const d = practiceDecks(db);
  return id === PRACTICE_DECKS.you ? d.you : d.bot;
}
