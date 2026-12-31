// The one place scripts are looked up: a hand-written script (cards/scripts.js) wins; otherwise the
// oracle-text drafter (cards/drafter.js) may read a simple templated card into a script. Drafts are
// cached per card and marked `drafted: true`.
import { SCRIPTS } from './scripts.js';
import { draftScript } from './drafter.js';

const drafts = new Map();
// SCRIPTS as a Map: every rules check asks for scripts by name, and most names are not in it (drafted
// cards), which a plain object with hundreds of keys answers slowly (and 'constructor' would find Object's).
const HAND_WRITTEN = new Map(Object.entries(SCRIPTS));
const FACED = new Set(['adventure', 'prepare', 'split', 'transform', 'modal_dfc']);

// The script for a card (or one face of it, by name): hand-written, drafted, or null. Every view of the
// table asks this hundreds of times, so a printed card's answers are kept with the card itself.
const known = new WeakMap(); // card -> Map(name -> script)
export function scriptByName(name, card = null) {
  if (!card || card.custom) return findScript(name, card);
  let names = known.get(card);
  if (!names) known.set(card, names = new Map());
  let s = names.get(name);
  if (s === undefined) names.set(name, s = findScript(name, card));
  return s;
}
// A script marked `plus` holds only what the drafter can't read of its card: the rest is drafted from the card's text (`as`: from
// this text instead, said the way the drafter reads it). Without the card's text to hand (a bare name), what was written stands alone.
function withDraft(own, name, card) {
  const f = (card.faces || []).find((x) => x.name === name) || card, key = `plus|${card.id || card.name}|${name}`;
  if (!drafts.has(key)) {
    const d = draftScript({ ...card, name, cost: f.cost ?? card.cost ?? '', type: f.type || card.type || '', text: own.as ?? (f.text || card.text || ''), pt: f.pt || card.pt || null, layout: 'normal', faces: undefined }) || {};
    const { plus, as, ...mine } = own, { manual, drafted, ...rest } = d;
    drafts.set(key, { ...rest, ...mine, status: 'full', ...Object.fromEntries(['triggers', 'activated', 'static'].filter((k) => rest[k] || mine[k]).map((k) => [k, [...(rest[k] || []), ...(mine[k] || [])]])) });
  }
  return drafts.get(key);
}
function findScript(name, card) {
  const own = HAND_WRITTEN.get(name);
  if (own) return own.plus && card ? withDraft(own, name, card) : own;
  if (!card) return null;
  // one face of a card with several, drafted as a card of its own (a script written for the whole card stands for both)
  if (name !== card.name) {
    if (HAND_WRITTEN.has(card.name)) return null;
    const f = FACED.has(card.layout) && (card.faces || []).find((x) => x.name === name);
    if (!f) return null;
    const key = `${card.id || card.name}|${name}`;
    if (!drafts.has(key)) drafts.set(key, draftScript({ ...card, name: f.name, cost: f.cost || '', type: f.type || '', text: f.text || '', pt: f.pt || null, layout: /\bSaga\b/.test(f.type || '') ? 'saga' : 'normal', faces: undefined }));
    return drafts.get(key);
  }
  const key = card.custom ? `${card.id}@${card.custom.rev}` : card.id || card.name; // a custom card changes as it is edited
  if (!drafts.has(key)) drafts.set(key, draftScript(card));
  return drafts.get(key);
}
