// Import preconstructed decks from MTGJSON's AllDeckFiles into the shared deck library.
//   npm run precons                          download AllDeckFiles.tar.gz (once) and import the newest 50
//   npm run precons -- --limit 200 --types commander
//   npm run precons -- --src path/to/AllDeckFiles(.tar.gz|/) --force
//   npm run precons -- --all                 include small decks (Secret Lair drops, welcome decks)
//   npm run precons -- --picks decks/precon-picks.txt   import exactly the decks listed ("SET | Deck name")
import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR } from '../server/config.js';
import { CardDB } from '../server/scryfall/cards.js';
import { importPrecons, downloadAllDeckFiles, parsePicks, ALL_DECK_FILES } from '../server/mtgjson/precons.js';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i >= 0 ? process.argv[i + 1] : d; };
const db = CardDB.load(DATA_DIR);
if (!db.size) { console.error('The card index is empty: run `npm run scryfall` first.'); process.exit(1); }
let src = arg('--src');
if (!src) {
  src = path.join(DATA_DIR, 'mtgjson', 'AllDeckFiles.tar.gz');
  if (!fs.existsSync(src) || process.argv.includes('--redownload')) {
    console.log(`Downloading ${ALL_DECK_FILES} …`);
    await downloadAllDeckFiles(src);
  }
}
const picks = arg('--picks') ? parsePicks(fs.readFileSync(arg('--picks'), 'utf8')) : null;
const report = importPrecons({ src, db, picks, limit: Number(arg('--limit', 50)), force: process.argv.includes('--force'), types: arg('--types')?.split(',').map((s) => s.toLowerCase()), all: process.argv.includes('--all') });
console.log(`Imported ${report.imported.length}, skipped ${report.skipped.length} (already there), passed over ${report.unplayable} too small to play and ${report.duplicates} duplicate lists, failed ${report.failed.length}.`);
for (const m of report.missing) console.log(`  not in the download: ${m}`);
for (const f of report.failed) console.log(`  failed ${f.file}: ${f.error}`);
for (const [id, names] of Object.entries(report.unknown)) console.log(`  ${id}: ${names.length} unknown card(s): ${names.slice(0, 5).join(', ')}${names.length > 5 ? '…' : ''}`);
