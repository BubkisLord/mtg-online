// Saved decks: one JSON file each in data/decks (or $MTG_DATA/decks). Format in decks/format.js.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DATA_DIR } from './config.js';
import { cleanDeck, cleanCosmetics, DeckError } from './decks/format.js';

export { DeckError };
const dir = () => path.join(process.env.MTG_DATA || DATA_DIR, 'decks');
const ID_RE = /^[a-z0-9-]{1,64}$/;
const file = (id) => path.join(dir(), `${id}.json`);
const count = (l) => l.reduce((s, e) => s + e.qty, 0);

export const slugify = (s, max = 40) => String(s).toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, max) || 'deck';

export const summary = (d) => ({
  id: d.id, name: d.name, owner: d.owner, format: d.format, version: d.version, tags: d.tags, source: d.source,
  commander: d.commander, cards: count(d.main) + (d.commander ? 1 : 0) + (d.partner ? 1 : 0), updatedAt: d.updatedAt || null,
});

export function readDeck(id) {
  if (!ID_RE.test(id || '')) return null;
  try {
    const raw = JSON.parse(fs.readFileSync(file(id), 'utf8'));
    return { ...cleanDeck(raw), id, updatedAt: raw.updatedAt || null };
  } catch (e) {
    if (e.code !== 'ENOENT') console.warn(`deck ${id} could not be read: ${e.message}`);
    return null;
  }
}

export function listDecks() { return listDeckObjects().map(summary); }
export const getDeck = readDeck;

// Every deck in full (for the library's colour identity, key card and legality per mode).
export function listDeckObjects() {
  let ids = [];
  try { ids = fs.readdirSync(dir()).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)).filter((id) => ID_RE.test(id)); } catch { /* none yet */ }
  return ids.map(readDeck).filter(Boolean).sort((a, b) => a.name.localeCompare(b.name));
}

function write(deck) {
  fs.mkdirSync(dir(), { recursive: true });
  const tmp = `${file(deck.id)}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(deck, null, 2));
  fs.renameSync(tmp, file(deck.id));
}

// Create a deck (no id; or a chosen id that must be free) or overwrite one. Editing bumps the version.
export function saveDeck(raw, { id = null, owner = null, create = !id } = {}) {
  const deck = cleanDeck(raw);
  let prev = null;
  if (create) {
    if (id) { if (!ID_RE.test(id)) throw new DeckError('Bad deck id'); if (fs.existsSync(file(id))) throw new DeckError('That deck id is taken'); }
    else { const slug = slugify(deck.name); do id = `${slug}-${crypto.randomBytes(3).toString('hex')}`; while (fs.existsSync(file(id))); }
  } else {
    prev = readDeck(id);
    if (!prev) throw new DeckError('No such deck');
    if (owner && prev.owner && prev.owner !== owner) throw new DeckError('Only its owner can edit this deck');
  }
  const saved = {
    ...(prev?.cosmetics && !raw.cosmetics && { cosmetics: prev.cosmetics }), // an edit that doesn't mention looks keeps them
    ...deck, id,
    owner: prev?.owner ?? owner ?? deck.owner,
    version: prev ? prev.version + 1 : deck.version,
    updatedAt: new Date().toISOString(),
  };
  write(saved);
  return saved;
}

// Change a deck's looks (sleeve, art printings) without a new version: looks don't touch play, so
// other players' approval of the deck stands.
export function saveCosmetics(id, cosmetics, { owner = null } = {}) {
  const prev = readDeck(id);
  if (!prev) throw new DeckError('No such deck');
  if (owner && prev.owner && prev.owner !== owner) throw new DeckError('Only its owner can change this deck');
  const { cosmetics: c } = cleanCosmetics(cosmetics);
  const { cosmetics: _, ...rest } = prev;
  const saved = { ...rest, ...(c && { cosmetics: c }), updatedAt: prev.updatedAt };
  write(saved);
  return saved;
}

// A new name, and nothing else: like looks, no new version, so other players' approval of the deck stands.
export function renameDeck(id, name, { owner = null } = {}) {
  const prev = readDeck(id);
  if (!prev) throw new DeckError('No such deck');
  if (owner && prev.owner !== owner) throw new DeckError('Only its owner can rename this deck');
  const saved = { ...cleanDeck({ ...prev, name }), id, updatedAt: new Date().toISOString() };
  write(saved);
  return saved;
}

export function deleteDeck(id) {
  if (!ID_RE.test(id || '') || !fs.existsSync(file(id))) throw new DeckError('No such deck');
  fs.unlinkSync(file(id));
}
