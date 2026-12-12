// Import (or re-import) the built decks:
//   decks/baseline/*.txt -> data/decks/baseline-*.json (the three baselines, tagged baseline)
//   decks/library/*.txt  -> data/decks/library-*.json  (built library decks, e.g. sets with no full precons;
//                           a list with a "Commander" section is saved as a Commander deck)
//   decks/gate/*.txt     -> data/decks/gate-*.json     (the M2 gate decks: vanilla creatures and Counterspell)
// A "// Tags: a, b" comment line in a list adds those tags (e.g. middle-earth puts it on that shelf).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DATA_DIR } from '../server/config.js';
import { CardDB } from '../server/scryfall/cards.js';
import { parseDeckText, resolveDeck } from '../server/decks/text.js';
import { checkDeck } from '../server/decks/format.js';
import { saveDeck, readDeck, deleteDeck } from '../server/decks-store.js';
import { MODES } from '../server/game/engine.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'decks');
const db = CardDB.load(DATA_DIR);
if (!db.size) { console.error('The card index is empty: run `npm run scryfall` first.'); process.exit(1); }
const tagsOf = (text) => (/^\/\/\s*Tags:\s*(.+)$/im.exec(text)?.[1] || '').split(',').map((t) => t.trim().toLowerCase()).filter(Boolean);
let bad = 0;
for (const [sub, prefix, baseTags] of [['baseline', 'baseline', ['baseline']], ['library', 'library', ['library']], ['gate', 'gate', ['gate']]]) {
  const dir = path.join(root, sub);
  if (!fs.existsSync(dir)) continue;
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.txt')).sort()) {
    const id = `${prefix}-${f.replace(/\.txt$/, '')}`;
    const text = fs.readFileSync(path.join(dir, f), 'utf8');
    const parsed = parseDeckText(text);
    const format = parsed.commander.length ? 'commander' : 'constructed';
    const r = resolveDeck(parsed, db, { format });
    if (r.unknown.length) { console.error(`${sub}/${f}: unknown cards: ${r.unknown.join(', ')}`); bad++; continue; }
    const prev = readDeck(id);
    if (prev) deleteDeck(id);
    const deck = saveDeck({ name: parsed.name || id, owner: 'library', format, commander: r.commander, main: r.main, sideboard: r.sideboard, tags: [...new Set([...baseTags, ...tagsOf(text)])], source: 'built', version: (prev?.version || 0) + 1 }, { id, create: true });
    const check = checkDeck(deck, MODES[format === 'commander' ? 'commander' : '1v1'], db);
    const total = deck.main.reduce((s, e) => s + e.qty, 0) + (deck.commander ? 1 : 0);
    console.log(`${id}: ${total} cards${check.ok ? '' : `, NOT LEGAL: ${check.errors.join('; ')}`}${check.warnings.length ? ` (${check.warnings.join('; ')})` : ''}`);
    if (!check.ok) bad++;
  }
}
process.exit(bad ? 1 : 0);
