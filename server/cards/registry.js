// The one place scripts are looked up: a hand-written script (cards/scripts.js) wins; otherwise the
// oracle-text drafter (cards/drafter.js) may read a simple templated card into a script. Drafts are
// cached per card and marked `drafted: true`.
import { SCRIPTS } from './scripts.js';
import { draftScript } from './drafter.js';

const drafts = new Map();

// The script for a card (or one face of it, by name): hand-written, drafted, or null.
export function scriptByName(name, card = null) {
  if (SCRIPTS[name]) return SCRIPTS[name];
  if (!card || name !== card.name) return null;
  const key = card.id || card.name;
  if (!drafts.has(key)) drafts.set(key, draftScript(card));
  return drafts.get(key);
}
