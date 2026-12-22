// Which cards still played by hand matter most: ranked by how often the decks holding them are really played
// (data/deck-plays.json, people's seats only). `npm run coverage -- played` prints it.
import { scriptStatus } from './status.js';

// decks: deck objects; plays: { [deckId]: times }. -> [{ card, status, plays, decks: [name] }], most played first
export function playedByHand(decks, plays, db) {
  const out = new Map();
  for (const d of decks) {
    const n = plays[d.id] || 0;
    if (!n) continue;
    for (const ref of new Set([d.commander, d.partner, ...(d.main || []).map((e) => e.card)])) {
      const card = ref && db.get(ref);
      const status = card && scriptStatus(card);
      if (!card || status === 'full') continue;
      const row = out.get(ref) || { card, status, plays: 0, decks: [] };
      row.plays += n; row.decks.push(d.name);
      out.set(ref, row);
    }
  }
  return [...out.values()].sort((a, b) => b.plays - a.plays || (a.status === 'manual' ? 0 : 1) - (b.status === 'manual' ? 0 : 1) || a.card.name.localeCompare(b.card.name));
}
