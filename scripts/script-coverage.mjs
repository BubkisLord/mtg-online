// How much of the deck library the engine runs by itself, and which unscripted cards to script next.
//   npm run coverage                 precon decks, the 40 most common unscripted cards
//   npm run coverage -- 100 all      every deck in data/decks, the top 100
//   npm run coverage -- played       the cards you play by hand most often: by how often their decks are played (deck-plays.json)
import fs from 'node:fs';
import path from 'node:path';
import { CardDB } from '../server/scryfall/cards.js';
import { scriptStatus } from '../server/cards/status.js';
import { playedByHand } from '../server/cards/coverage.js';
import { listDeckObjects } from '../server/decks-store.js';
import { readPlays } from '../server/deck-plays-store.js';

const DATA = process.env.MTG_DATA || 'data';
const played = process.argv.includes('played');
const top = Number(process.argv.slice(2).find((a) => /^\d+$/.test(a)) || 40);
const all = process.argv.includes('all');
const db = CardDB.load(DATA);
if (played) {
  const plays = Object.fromEntries(Object.entries(readPlays().decks).map(([id, e]) => [id, e.plays]));
  const rows = playedByHand(listDeckObjects(), plays, db);
  console.log(rows.length ? `${rows.length} cards in decks you have played are done by hand, at least in part (M: all of it, P: some)` : 'Nothing: no deck you have played has a card done by hand.');
  for (const { card, status, plays: n, decks } of rows.slice(0, top)) console.log(`${String(n).padStart(4)}× ${status === 'partial' ? 'P' : 'M'} ${card.name} (${decks.slice(0, 2).join(', ')}${decks.length > 2 ? ` and ${decks.length - 2} more` : ''}) :: ${(card.text || '').replace(/\n/g, ' / ').slice(0, 110)}`);
  process.exit(0);
}
const dir = path.join(DATA, 'decks');
const files = fs.readdirSync(dir).filter((f) => f.endsWith('.json') && (all || f.startsWith('precon-')));
const count = new Map();
let slots = 0, full = 0, partial = 0;
for (const f of files) {
  const d = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
  for (const e of [...(d.main || [])]) {
    const c = db.get(e.card) || db.named(e.name);
    const s = scriptStatus(c);
    slots += e.qty; if (s === 'full') full += e.qty; if (s === 'partial') partial += e.qty;
    if (!count.has(c?.name)) count.set(c?.name, { s, decks: new Set(), text: c?.text || '' });
    count.get(c?.name).decks.add(f);
  }
}
const uniq = [...count.values()];
console.log(`${files.length} decks · ${slots} card slots · full ${(100 * full / slots).toFixed(1)}% · partial ${(100 * partial / slots).toFixed(1)}%`);
console.log(`${count.size} unique cards · full ${uniq.filter((v) => v.s === 'full').length} · partial ${uniq.filter((v) => v.s === 'partial').length} · manual ${uniq.filter((v) => v.s === 'manual').length}`);
for (const [n, v] of [...count].filter(([, v]) => v.s !== 'full').sort((a, b) => b[1].decks.size - a[1].decks.size).slice(0, top)) {
  console.log(`${String(v.decks.size).padStart(3)} ${v.s === 'partial' ? 'P' : 'M'} ${n} :: ${v.text.replace(/\n/g, ' / ').slice(0, 150)}`);
}
