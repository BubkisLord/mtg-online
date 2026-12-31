// The cards players asked to have automated ("Request automation" on a deck), the most wanted first (server/card-requests.js).
//   npm run card-requests            the list (M: played by hand, P: partly)
//   npm run card-requests -- save    write it to CARD-REQUESTS.md, to commit: that is where work on cards starts
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CardDB } from '../server/scryfall/cards.js';
import { DATA_DIR } from '../server/config.js';
import { openRequests, requestsMarkdown } from '../server/card-requests.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const data = process.env.MTG_DATA || DATA_DIR;
let kept = { cards: {} };
try { kept = JSON.parse(fs.readFileSync(path.join(data, 'card-requests.json'), 'utf8')); } catch (e) { if (e.code !== 'ENOENT') throw e; }
const db = CardDB.load(data);
if (!db.size) { console.error('The card index is empty: run `npm run scryfall` first.'); process.exit(1); }
const rows = openRequests(kept, db);
if (process.argv[2] === 'save') {
  fs.writeFileSync(path.join(ROOT, 'CARD-REQUESTS.md'), requestsMarkdown(rows, new Date().toISOString().slice(0, 10)));
  console.log(`Wrote ${rows.length} card${rows.length === 1 ? '' : 's'} to CARD-REQUESTS.md.`);
} else if (!rows.length) console.log('Nothing is waiting: no requests, or every card asked for runs by itself now.');
else for (const r of rows) console.log(`${r.status === 'partial' ? 'P' : 'M'} ${r.card.name}  (${r.people} asked, ${r.decks} deck${r.decks === 1 ? '' : 's'}) :: ${(r.card.text || r.card.faces?.map((f) => f.text).join(' // ') || '').replace(/\n/g, ' / ').slice(0, 110)}`);
