// The deck JSON format (data/decks/<id>.json) and the per-mode legality checks.
//   { schema: 1, id, name, owner, format: 'constructed'|'commander', version,
//     commander: null | card ref, partner?: card ref (a second commander: public/partners.js),
//     main: [{ card, qty, name }], sideboard: [...], tags: [], source: 'built'|'generated'|'imported',
//     cosmetics?: { sleeve, art: { oracleId: printId } }, updatedAt }
// A card ref is a Scryfall oracle id, or "set-id/card-id" for a custom card. `name` is kept beside
// each ref so the file stays readable and diffable.

import { sleeveOk } from '../../public/sleeves.js';
import { canCommand, canPair } from '../../public/partners.js';

export const DECK_SCHEMA = 1;
export class DeckError extends Error {}

const ORACLE_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const CUSTOM_RE = /^[a-z0-9-]{1,40}\/[a-z0-9-]{1,48}$/;
export const isCardRef = (r) => typeof r === 'string' && (ORACLE_RE.test(r) || CUSTOM_RE.test(r));
export const isCustomRef = (r) => typeof r === 'string' && CUSTOM_RE.test(r);

const FORMATS = ['constructed', 'commander'];
const SOURCES = ['built', 'generated', 'imported'];
const text = (v, max) => String(v ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max);

function cleanList(list, what) {
  if (list == null) return [];
  if (!Array.isArray(list)) throw new DeckError(`${what} must be a list`);
  if (list.length > 300) throw new DeckError(`${what} has too many entries`);
  const merged = new Map();
  for (const e of list) {
    if (!isCardRef(e?.card)) throw new DeckError(`${what}: "${text(e?.card, 60)}" is not a card reference`);
    const qty = Number(e.qty);
    if (!Number.isInteger(qty) || qty < 1 || qty > 250) throw new DeckError(`${what}: bad count for ${e.name || e.card}`);
    const had = merged.get(e.card);
    if (had) had.qty += qty; else merged.set(e.card, { card: e.card, qty, ...(e.name ? { name: text(e.name, 150) } : {}) });
  }
  return [...merged.values()];
}

// Validate and normalise a deck object (from disk or a client). Throws DeckError.
export function cleanDeck(raw) {
  if (!raw || typeof raw !== 'object') throw new DeckError('A deck must be an object');
  const name = text(raw.name, 60);
  if (!name) throw new DeckError('A deck needs a name');
  const format = raw.format ?? 'constructed';
  if (!FORMATS.includes(format)) throw new DeckError(`Format must be ${FORMATS.join(' or ')}`);
  const commander = raw.commander ?? null;
  if (commander !== null && !isCardRef(commander)) throw new DeckError('The commander is not a card reference');
  const partner = raw.partner ?? null;
  if (partner !== null && !isCardRef(partner)) throw new DeckError('The partner is not a card reference');
  if (format === 'commander' && !commander) throw new DeckError('A Commander deck needs a commander');
  const version = Number(raw.version ?? 1);
  return {
    schema: DECK_SCHEMA,
    name,
    owner: text(raw.owner, 24) || null,
    format,
    version: Number.isInteger(version) && version > 0 ? version : 1,
    commander, ...(partner ? { partner } : {}),
    main: cleanList(raw.main, 'Main deck'),
    sideboard: cleanList(raw.sideboard, 'Sideboard'),
    tags: Array.isArray(raw.tags) ? [...new Set(raw.tags.map((t) => text(t, 30).toLowerCase()).filter(Boolean))].slice(0, 20) : [],
    source: SOURCES.includes(raw.source) ? raw.source : 'built',
    ...(raw.meta && typeof raw.meta === 'object' ? { meta: JSON.parse(JSON.stringify(raw.meta)) } : {}),
    ...cleanCosmetics(raw.cosmetics),
  };
}

// Looks only (no effect on play or on approval): the deck's sleeve and the art printing chosen for
// each card ({ oracleId: scryfallPrintId }).
const UUID = /^[0-9a-f-]{36}$/;
export function cleanCosmetics(c) {
  if (!c || typeof c !== 'object') return {};
  const out = {};
  if (sleeveOk(c.sleeve)) out.sleeve = c.sleeve;
  if (c.art && typeof c.art === 'object') {
    const art = Object.fromEntries(Object.entries(c.art).filter(([k, v]) => UUID.test(k) && UUID.test(v)).slice(0, 300));
    if (Object.keys(art).length) out.art = art;
  }
  return Object.keys(out).length ? { cosmetics: out } : {};
}

const count = (list) => list.reduce((s, e) => s + e.qty, 0);
const isBasic = (c) => /\bBasic\b/.test(c?.type || '') && /\bLand\b/.test(c?.type || '');
const anyNumber = (c) => /A deck can have any number of cards named/i.test(c?.text || '');
// Legality for a mode (from game/engine.js MODES). db: { get(ref) }. Returns { ok, errors, warnings }.
export function checkDeck(deck, mode, db) {
  const errors = [], warnings = [];
  const cards = [...deck.main];
  if (deck.commander) cards.push({ card: deck.commander, qty: 1 });
  if (deck.partner) cards.push({ card: deck.partner, qty: 1 });
  const total = count(cards);
  if (mode.deckExact && total !== mode.deckExact) errors.push(`${mode.name} decks are exactly ${mode.deckExact} cards (this one has ${total})`);
  else if (!mode.deckExact && total < mode.deckMin) errors.push(`${mode.name} decks need at least ${mode.deckMin} cards (this one has ${total})`);
  const copies = new Map();
  for (const e of [...cards, ...(mode.commander ? [] : deck.sideboard)]) copies.set(e.card, (copies.get(e.card) || 0) + e.qty);
  for (const [ref, n] of copies) {
    const c = db.get(ref);
    if (n > mode.maxCopies && !isBasic(c) && !anyNumber(c)) errors.push(`${c?.name || ref}: ${n} copies (at most ${mode.maxCopies})`);
  }
  if (mode.commander) {
    const cmd = db.get(deck.commander);
    if (!deck.commander) errors.push('Pick a commander');
    const second = deck.partner && db.get(deck.partner);
    // A Background only commands beside a "Choose a Background" creature, in either place.
    const pair = cmd && second && canPair(cmd, second);
    if (deck.commander && cmd && !canCommand(cmd) && !pair) errors.push(`${cmd.name} can't be a commander`);
    if (cmd && second && !pair) errors.push(`${cmd.name} and ${second.name} can't be commanders together: each needs a partner ability that fits the other`);
    const identity = new Set([...(cmd?.identity || []), ...(db.get(deck.partner)?.identity || [])]);
    for (const e of deck.main) {
      const c = db.get(e.card);
      if (c && (c.identity || []).some((x) => !identity.has(x))) errors.push(`${c.name} is outside the commander's colour identity`);
    }
    for (const e of cards) { const c = db.get(e.card); if (c && c.legal && !c.legal.includes('commander') && !isCustomRef(e.card)) warnings.push(`${c.name} is banned in Commander`); }
  }
  const unknown = cards.filter((e) => !isCustomRef(e.card) && !db.get(e.card));
  if (unknown.length) warnings.push(`${unknown.length} card${unknown.length === 1 ? '' : 's'} not in the card index (refresh Scryfall data?)`);
  return { ok: !errors.length, errors, warnings };
}
