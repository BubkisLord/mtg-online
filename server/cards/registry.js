// The one place scripts are looked up: a hand-written script (cards/scripts.js) wins; otherwise the
// oracle-text drafter (cards/drafter.js) may read a simple templated card into a script. Drafts are
// cached per card and marked `drafted: true`.
import { SCRIPTS } from './scripts.js';
import { draftScript } from './drafter.js';

const drafts = new Map();
const FACED = new Set(['adventure', 'prepare', 'split']);

// The script for a card (or one face of it, by name): hand-written, drafted, or null.
export function scriptByName(name, card = null) {
  if (SCRIPTS[name]) return SCRIPTS[name];
  if (!card) return null;
  // one face of an adventure, prepare or split card, drafted as a card of its own
  if (name !== card.name) {
    const f = FACED.has(card.layout) && (card.faces || []).find((x) => x.name === name);
    if (!f) return null;
    const key = `${card.id || card.name}|${name}`;
    if (!drafts.has(key)) drafts.set(key, draftScript({ ...card, name: f.name, cost: f.cost || '', type: f.type || '', text: f.text || '', pt: f.pt || null, layout: 'normal', faces: undefined }));
    return drafts.get(key);
  }
  const key = card.id || card.name;
  if (!drafts.has(key)) drafts.set(key, draftScript(card));
  return drafts.get(key);
}
