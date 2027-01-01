// The card a misspelt name most likely meant ("Lightening Helix" -> Lightning Helix), or null: at most a third of its
// letters may differ. Importing a list offers it. Of two as near, the one decks run more.
import { normName } from '../../public/names.js';

// Letters to add, drop or change to get from a to b; stops counting past `max`.
export function distance(a, b, max = Infinity) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    let low = i;
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (row[j] < low) low = row[j];
    }
    if (low > max) return max + 1;
    prev = row;
  }
  return prev[b.length];
}

export function nearestCard(name, db) {
  const want = normName(name);
  if (want.length < 3) return null;
  let best = null, off = Math.floor(want.length / 3);
  for (const c of db.cards) {
    if (c.token || c.custom) continue; // a custom card may be somebody's secret
    for (const n of new Set([c.name, ...(c.faces || []).map((f) => f.name)])) {
      const d = distance(want, normName(n), off);
      if (d < off || (d === off && (!best || (c.rank ?? 1e9) < (best.rank ?? 1e9)))) { best = c; off = d; }
    }
  }
  return best;
}
