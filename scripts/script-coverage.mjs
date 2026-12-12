// How much of the deck library the engine runs by itself, and which unscripted cards to script next.
//   npm run coverage                 precon decks, the 40 most common unscripted cards
//   npm run coverage -- 100 all      every deck in data/decks, the top 100
import fs from 'node:fs';
import path from 'node:path';
import { CardDB } from '../server/scryfall/cards.js';
import { scriptStatus } from '../server/cards/status.js';

const DATA = process.env.MTG_DATA || 'data';
const top = Number(process.argv[2] || 40);
const all = process.argv[3] === 'all';
const db = CardDB.load(DATA);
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
