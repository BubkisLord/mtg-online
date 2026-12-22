// The cards each player owns: one JSON file per account in data/collections (or $MTG_DATA/collections).
// { schema: 1, id, updatedAt, cards: { cardId: copies } }
import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR } from './config.js';

const dir = () => path.join(process.env.MTG_DATA || DATA_DIR, 'collections');
const ID_RE = /^[a-z0-9-]{1,24}$/;
const MAX_QTY = 9999;
const file = (id) => path.join(dir(), `${id}.json`);
const clean = (cards) => Object.fromEntries(Object.entries(cards && typeof cards === 'object' ? cards : {})
  .map(([k, n]) => [k, Math.min(MAX_QTY, Math.floor(Number(n)))]).filter(([, n]) => n > 0));

// -> { cards, updatedAt }; an empty one for a player who hasn't imported anything
export function readCollection(id) {
  if (!ID_RE.test(id || '')) return { cards: {}, updatedAt: null };
  try {
    const raw = JSON.parse(fs.readFileSync(file(id), 'utf8'));
    return { cards: clean(raw?.cards), updatedAt: raw?.updatedAt || null };
  } catch (e) {
    if (e.code !== 'ENOENT') {
      console.warn(`collection ${id} could not be read: ${e.message}`);
      // the next save starts a new file: keep this one beside it, so it can still be rescued
      if (e instanceof SyntaxError) try { fs.renameSync(file(id), `${file(id)}.bad`); } catch { /* it stays where it is */ }
    }
    return { cards: {}, updatedAt: null };
  }
}

export function saveCollection(id, cards) {
  if (!ID_RE.test(id || '')) throw new Error('No such player');
  const saved = { schema: 1, id, updatedAt: new Date().toISOString(), cards: clean(cards) };
  fs.mkdirSync(dir(), { recursive: true });
  const tmp = `${file(id)}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(saved));
  fs.renameSync(tmp, file(id));
  return { cards: saved.cards, updatedAt: saved.updatedAt };
}

export function addToCollection(id, more) {
  const cards = { ...readCollection(id).cards };
  for (const [k, n] of Object.entries(clean(more))) cards[k] = (cards[k] || 0) + n;
  return saveCollection(id, cards);
}
