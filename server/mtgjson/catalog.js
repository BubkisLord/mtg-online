// The official deck browser's data: MTGJSON's list of every preconstructed deck Wizards has sold, each
// deck's own file on demand, and Scryfall for any card the local index doesn't have yet.
//
//   MTGJSON  https://mtgjson.com/api/v5/DeckList.json      every deck: set code, name, type, release date
//            https://mtgjson.com/api/v5/decks/<file>.json  one deck in full (cards with oracle ids,
//                                                          EDHREC rank and saltiness)
//   Scryfall https://api.scryfall.com/sets                 set names and kinds
//            POST https://api.scryfall.com/cards/collection  cards the index is missing (75 per call)
//
// Everything fetched is cached under data/mtgjson/: the list for a day, set names for a week, deck files
// until the list's version changes. A deck's summary (commander, colours, salt, popularity) is kept in
// data/mtgjson/deck-summaries.json once its file has been read. Opening the browser reads every deck
// not read yet in the background (rateAll()), so filters and sorting come to cover them all.
import fs from 'node:fs';
import path from 'node:path';
import { HEADERS, compactCard, paths as scryPaths } from '../scryfall/index.js';
import { convertMtgjsonDeck, preconId } from './precons.js';
import { normName } from '../scryfall/cards.js';

export const MTGJSON_BASE = process.env.MTG_MTGJSON_BASE || 'https://mtgjson.com/api/v5';
export const SCRYFALL_BASE = process.env.MTG_SCRYFALL_API || 'https://api.scryfall.com';
const SUMMARY_SCHEMA = 3; // 2: adds sets (where the cards come from); 3: adds cardRank
const READERS = 6;             // deck files read at once in the background
const GIVE_UP = 12;            // failures in a row that mean MTGJSON is out of reach
const RETRY_AFTER = 5 * 60e3;  // before a deck (or an unreachable MTGJSON) is tried again
const LIST_TTL = 24 * 3600e3;
const SETS_TTL = 7 * 864e5;
const FILE_RE = /^[\p{L}\p{N}_.-]{1,120}$/u; // MTGJSON file names keep accents (JakubŠlemr…)
const cacheName = (f) => `${encodeURIComponent(f)}.json`;
const WUBRG = ['W', 'U', 'B', 'R', 'G'];

// Kinds of "deck" that aren't a deck you'd bring to a table: hidden unless asked for.
export const HIDDEN_TYPES = new Set([
  'Secret Lair Drop', 'Jumpstart', 'MTGO Redemption', 'Bundle Land Pack', 'Booster Battle Pack Packet', 'Welcome Booster',
  'Halfdeck', 'San Diego Comic Con Promos', 'Arena Promotional Deck', "Deck Builder's Toolkit", 'Demo Deck', 'Shandalar Enemy Deck',
]);

// A deck's "set" in MTGJSON is the release it came out with, not always where its cards are from: the
// Arena starter decks given away with The Lord of the Rings are March of the Machine and Brothers' War
// cards, Historic Brawl precons are cards from everywhere. So the browser files a deck under its home set:
//   - the set it came out with, when at least HOME_OWN of its cards (basic lands aside) are from it, or when
//     that "set" is a product of its own (Challenger Decks 2022, Game Night: Scryfall's box, starter, ...);
//   - otherwise the set most of its cards come from, when that's at least HOME_TOP of them;
//   - otherwise none: "Mixed sets".
// Until a deck's file has been read, Arena-only products released with a card set count as mixed.
const HOME_OWN = 0.3, HOME_TOP = 0.5;
export const CARD_SET_TYPES = new Set(['expansion', 'core', 'draft_innovation', 'masters', 'alchemy', 'eternal', 'funny']);
export const ARENA_TYPES = new Set(['Arena Starter Deck', 'Arena Starter Kit', 'Historic Brawl Precon Deck']);
export const MIXED = 'mixed';
export function homeSet(entry, setTypes = {}) {
  const code = entry.code;
  const own = String(code || '').toLowerCase();
  const cardSet = CARD_SET_TYPES.has(setTypes[own]);
  const sets = entry.summary?.sets;
  if (!Array.isArray(sets)) return cardSet && ARENA_TYPES.has(entry.type) ? null : code;
  if (!sets.length || !cardSet) return code;
  const share = (c) => sets.find((x) => x.code.toLowerCase() === c)?.share || 0;
  if (share(own) >= HOME_OWN) return code;
  return sets[0].share >= HOME_TOP ? sets[0].code : null;
}

// The two shapes the table plays: Commander (100 cards) or a 60-card deck (1v1 and free-for-all).
export const formatOfType = (type) => (/commander/i.test(type || '') && !/brawl/i.test(type || '') ? 'commander' : 'constructed');

// One MTGJSON deck file -> what the browser shows without opening it. Pure.
export function summarizeDeck(json) {
  const d = json?.data ?? json;
  if (!d?.name || !Array.isArray(d.mainBoard)) throw new Error('not an MTGJSON deck file');
  const commanders = (d.commander || []).map((c) => ({ name: c.name, id: c.identifiers?.scryfallOracleId || null }));
  const format = commanders.length && formatOfType(d.type || 'Commander Deck') === 'commander' ? 'commander' : 'constructed';
  const cards = [...(d.commander || []), ...d.mainBoard];
  const identity = new Set();
  for (const c of cards) for (const x of c.colorIdentity || []) identity.add(x);
  const nonland = cards.filter((c) => !(c.types || []).includes('Land') && !/\bLand\b/.test(c.type || ''));
  // Salt: the mean EDHREC saltiness of the deck's ten saltiest cards (a whole-deck mean drowns a few
  // miserable cards in vanilla ones; every Commander precon shares Sol Ring at about 1.6).
  const salty = nonland.filter((c) => typeof c.edhrecSaltiness === 'number').sort((a, b) => b.edhrecSaltiness - a.edhrecSaltiness);
  const top = salty.slice(0, 10);
  const salt = top.length ? Math.round((top.reduce((s, c) => s + c.edhrecSaltiness, 0) / top.length) * 100) / 100 : null;
  // Popularity: how many EDHREC decks play the commander (as a rank: 1 is the most played card).
  const ranks = (d.commander || []).map((c) => c.edhrecRank).filter((x) => typeof x === 'number');
  // Without a commander: how widely played its cards are, as the median EDHREC rank of its different nonland
  // cards. Only for a real deck's worth of cards, so a box of six staples doesn't top the list.
  const played = [...new Map(nonland.map((c) => [c.name, c.edhrecRank])).values()].filter((x) => typeof x === 'number').sort((a, b) => a - b);
  const cardRank = !ranks.length && played.length >= 10 ? played[Math.floor(played.length / 2)] : null;
  const RARITY = { mythic: 4, rare: 3, special: 3, uncommon: 2, common: 1 };
  let key = null, best = -1;
  for (const c of nonland) {
    const score = (RARITY[c.rarity] || 0) * 1e6 - (c.edhrecRank ?? 1e6 - 1);
    if (score > best) { best = score; key = c; }
  }
  const keyCard = commanders[0]?.id || key?.identifiers?.scryfallOracleId || null;
  // the cards that give the deck its flavour: the most played rares and mythics (EDHREC rank)
  const highlights = nonland.filter((c) => ['rare', 'mythic'].includes(c.rarity) && !(d.commander || []).includes(c))
    .sort((a, b) => (a.edhrecRank ?? 1e9) - (b.edhrecRank ?? 1e9)).slice(0, 4)
    .map((c) => ({ name: c.name, id: c.identifiers?.scryfallOracleId || null }));
  // where the cards come from: the four biggest sets by share of the deck, basic lands aside
  const bySet = new Map();
  let counted = 0;
  for (const c of cards) {
    if (!c.setCode || (c.supertypes || []).includes('Basic')) continue;
    const n = c.count || 1;
    bySet.set(c.setCode, (bySet.get(c.setCode) || 0) + n);
    counted += n;
  }
  const sets = [...bySet].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 4)
    .map(([code, n]) => ({ code, share: Math.round((n / counted) * 100) / 100 }));
  return {
    schema: SUMMARY_SCHEMA, format, commanders, sets,
    colours: WUBRG.filter((x) => identity.has(x)),
    cards: cards.reduce((s, c) => s + (c.count || 1), 0),
    sideboard: (d.sideBoard || []).reduce((s, c) => s + (c.count || 1), 0),
    // Sol Ring is in nearly every Commander precon: it counts towards salt but isn't news
    salt, saltiest: salty.filter((c) => c.edhrecSaltiness >= 1 && c.name !== 'Sol Ring').slice(0, 4).map((c) => c.name),
    popularity: ranks.length ? Math.min(...ranks) : null, cardRank, keyCard, highlights,
  };
}

// Salt (EDHREC's "how much do people hate playing against this", 0-4 per card) in words.
// Thresholds from a sample of 52 precons: starter and theme decks score 0.1-0.5; Commander precons 0.6-1.2,
// split here into rough thirds (Sliver Swarm 1.16 is Salty, Adaptive Enchantment 0.63 is Mild).
export const saltWord = (s) => (s == null ? null : s < 0.72 ? 'Mild' : s < 0.88 ? 'Spicy' : 'Salty');

// Filter and sort the catalogue. entries: DeckList rows with { summary?, inLibrary? }. Pure.
//   q (name, commander or set), set (code), format ('commander'|'constructed'|'all'), colours ('WU': the deck
//   has every one of these; 'C': colourless), all (show every kind), sort ('new'|'popular'|'salt'|'name')
//   set is a home set code (see homeSet) or 'mixed'.
export function filterCatalog(entries, { q = '', set = '', format = 'all', colours = '', all = false, sort = 'new', setNames = {}, setTypes = {} } = {}) {
  const needle = normName(q);
  const want = String(colours || '').toUpperCase().split('').filter((c) => [...WUBRG, 'C'].includes(c));
  const out = entries.filter((e) => {
    if (!all && HIDDEN_TYPES.has(e.type)) return false;
    if (set) {
      const home = homeSet(e, setTypes);
      if (String(set).toLowerCase() === MIXED ? home !== null : home?.toUpperCase() !== String(set).toUpperCase()) return false;
    }
    const fmt = e.summary?.format || formatOfType(e.type);
    if (format !== 'all' && fmt !== format) return false;
    if (want.length) {
      if (!e.summary) return false;
      const id = e.summary.colours;
      if (want.includes('C') ? id.length : !want.every((c) => id.includes(c))) return false;
    }
    if (needle) {
      const home = homeSet(e, setTypes);
      const hay = [e.name, e.code, setNames[e.code.toLowerCase()] || '', home || '', (home && setNames[home.toLowerCase()]) || '',
        ...(e.summary?.commanders || []).map((c) => c.name)].map(normName).join('\n');
      if (!needle.split(' ').every((w) => hay.includes(w))) return false;
    }
    return true;
  });
  const byDate = (a, b) => (b.releaseDate || '').localeCompare(a.releaseDate || '') || a.name.localeCompare(b.name);
  const nullLast = (x) => (x == null ? Infinity : x);
  const up = (x, y) => (nullLast(x) === nullLast(y) ? 0 : nullLast(x) - nullLast(y)); // Infinity - Infinity is NaN
  const sorters = {
    new: byDate,
    name: (a, b) => a.name.localeCompare(b.name),
    // decks with a commander first, by its rank; then the rest by how widely played their cards are
    popular: (a, b) => up(a.summary?.popularity, b.summary?.popularity) || up(a.summary?.cardRank, b.summary?.cardRank) || byDate(a, b),
    salt: (a, b) => up(a.summary?.salt, b.summary?.salt) || byDate(a, b),
  };
  return out.sort(sorters[sort] || byDate);
}

// Which cards of a deck file the card index doesn't know (by oracle id, then by name).
export function missingCards(json, db) {
  const d = json?.data ?? json;
  const out = new Map();
  for (const c of [...(d.commander || []), ...(d.mainBoard || []), ...(d.sideBoard || [])]) {
    const oid = c.identifiers?.scryfallOracleId;
    if ((oid && db.get(oid)) || db.named(c.name) || (c.faceName && db.named(c.faceName))) continue;
    out.set(oid || normName(c.name), { name: c.name, oracleId: oid || null });
  }
  return [...out.values()];
}

// Add compact cards to a CardDB in memory (the same maps its constructor fills).
export function addToDb(db, cards) {
  let added = 0;
  for (const c of cards) {
    if (!c?.id || db.get(c.id)) continue;
    db.cards.push(c);
    db.byId.set(c.id, c);
    const k = normName(c.name);
    if (!db.byName.has(k) || (db.byName.get(k).token && !c.token)) db.byName.set(k, c);
    for (const f of c.faces || []) { const fk = normName(f.name); if (f.name !== c.name && !db.byName.has(fk) && !db.byFace.has(fk)) db.byFace.set(fk, c); }
    added++;
  }
  return added;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export class DeckCatalog {
  constructor({ dataDir, fetchFn = (...a) => fetch(...a), mtgjson = MTGJSON_BASE, scryfall = SCRYFALL_BASE, log = () => {} }) {
    Object.assign(this, { dataDir, fetchFn, mtgjson, scryfall, log });
    this.dir = path.join(dataDir, 'mtgjson');
    this.deckDir = path.join(this.dir, 'decks');
    this.list = null;          // { version, fetchedAt, decks: [...] }
    this.sets = null;          // { fetchedAt, names: { code: name }, types: { code: Scryfall set_type } }
    this.summaries = this.#readJson('deck-summaries.json')?.schema === SUMMARY_SCHEMA ? this.#readJson('deck-summaries.json') : { schema: SUMMARY_SCHEMA, decks: {} };
    this.inflight = new Map();
    this.rating = null;        // { done, total, failed } while rateAll runs
    this.failedAt = new Map(); // fileName -> when its file last couldn't be read
    this.downUntil = 0;
    this.saveTimer = null;
  }

  #readJson(name) { try { return JSON.parse(fs.readFileSync(path.join(this.dir, name), 'utf8')); } catch { return null; } }
  #writeJson(file, obj) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(obj));
    fs.renameSync(tmp, file);
  }
  #saveSummaries() { // batched: rating every deck writes once a second, not once a deck
    if (this.saveTimer) return;
    this.saveTimer = setTimeout(() => { this.saveTimer = null; this.#writeJson(path.join(this.dir, 'deck-summaries.json'), this.summaries); }, 1000);
    this.saveTimer.unref?.();
  }
  flush() { if (this.saveTimer) { clearTimeout(this.saveTimer); this.saveTimer = null; this.#writeJson(path.join(this.dir, 'deck-summaries.json'), this.summaries); } }

  async #getJson(url, opts = {}) {
    const res = await this.fetchFn(url, { ...opts, headers: { ...HEADERS, ...(opts.headers || {}) } });
    if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
    return res.json();
  }
  // one request per URL at a time, however many players ask
  #once(key, fn) {
    if (!this.inflight.has(key)) this.inflight.set(key, fn().finally(() => this.inflight.delete(key)));
    return this.inflight.get(key);
  }

  // Every deck MTGJSON lists, refreshed once a day (a stale copy is used if MTGJSON can't be reached).
  async deckList({ force = false } = {}) {
    const file = path.join(this.dir, 'DeckList.json');
    if (!this.list) this.list = this.#readJson('DeckList.json');
    if (this.list && !force && Date.now() - (this.list.fetchedAt || 0) < LIST_TTL) return this.list;
    return this.#once('list', async () => {
      try {
        const json = await this.#getJson(`${this.mtgjson}/DeckList.json`);
        const decks = (json.data || []).filter((e) => e?.fileName && e.name && e.code && FILE_RE.test(e.fileName))
          .map(({ code, fileName, name, releaseDate, type }) => ({ code, fileName, name, releaseDate: releaseDate || '', type: type || 'Deck' }));
        const version = json.meta?.version || json.meta?.date || null;
        if (this.list?.version && version !== this.list.version) { // a new MTGJSON build: deck files may have changed
          fs.rmSync(this.deckDir, { recursive: true, force: true });
        }
        this.list = { version, fetchedAt: Date.now(), decks };
        this.#writeJson(file, this.list);
      } catch (e) {
        if (!this.list) throw e;
        this.log(`MTGJSON deck list: ${e.message}; using the copy from ${new Date(this.list.fetchedAt).toISOString()}`);
      }
      return this.list;
    });
  }

  // Set code (lower case) -> name, from Scryfall, refreshed weekly. Never fails: names are a nicety.
  async setNames() { return (await this.setInfo()).names; }
  // { names, types }: types are Scryfall's set_type (expansion, core, box, starter, ...), for homeSet().
  async setInfo() {
    if (!this.sets) this.sets = this.#readJson('sets.json');
    if (this.sets?.types && Date.now() - (this.sets.fetchedAt || 0) < SETS_TTL) return { names: this.sets.names, types: this.sets.types };
    return this.#once('sets', async () => {
      try {
        const json = await this.#getJson(`${this.scryfall}/sets`);
        const names = {}, types = {};
        for (const s of json.data || []) {
          if (!s.code) continue;
          if (s.name) names[s.code.toLowerCase()] = s.name;
          if (s.set_type) types[s.code.toLowerCase()] = s.set_type;
        }
        this.sets = { fetchedAt: Date.now(), names, types };
        this.#writeJson(path.join(this.dir, 'sets.json'), this.sets);
      } catch (e) { this.log(`Scryfall sets: ${e.message}`); }
      return { names: this.sets?.names || {}, types: this.sets?.types || {} };
    });
  }

  entry(fileName) { return this.list?.decks.find((e) => e.fileName === fileName) || null; }

  // One deck's MTGJSON file, cached on disk.
  async deckFile(fileName) {
    if (!FILE_RE.test(fileName || '')) throw new Error('Bad deck file name');
    const file = path.join(this.deckDir, cacheName(fileName));
    try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { /* not cached */ }
    return this.#once(`deck:${fileName}`, async () => {
      const json = await this.#getJson(`${this.mtgjson}/decks/${encodeURIComponent(fileName)}.json`);
      if (!Array.isArray((json.data ?? json)?.mainBoard)) throw new Error(`${fileName}: not a deck file`);
      this.#writeJson(file, json);
      return json;
    });
  }

  async summary(fileName) {
    const hit = this.summaries.decks[fileName];
    if (hit) return hit;
    const s = summarizeDeck(await this.deckFile(fileName));
    this.summaries.decks[fileName] = s;
    this.#saveSummaries();
    return s;
  }
  // Summaries for a handful of decks (the tiles on screen), a few requests at a time.
  async summariesFor(fileNames, { concurrency = 3 } = {}) {
    const out = {};
    const queue = [...new Set(fileNames)].filter((f) => FILE_RE.test(f)).slice(0, 60);
    const work = async () => {
      for (let f = queue.shift(); f; f = queue.shift()) {
        try { out[f] = await this.summary(f); } catch (e) { this.log(`summary ${f}: ${e.message}`); out[f] = null; }
      }
    };
    await Promise.all(Array.from({ length: concurrency }, work));
    return out;
  }

  // Decks of the kinds shown, newest first.
  #shown(all) {
    return (this.list?.decks || []).filter((e) => all || !HIDDEN_TYPES.has(e.type)).sort((a, b) => (b.releaseDate || '').localeCompare(a.releaseDate || ''));
  }
  // How many of the decks shown have been read: { rated, of }.
  coverage({ all = false } = {}) {
    const shown = this.#shown(all);
    return { rated: shown.filter((e) => this.summaries.decks[e.fileName]).length, of: shown.length };
  }

  // Read the file of every deck shown that hasn't been read, newest first, to fill in colours, salt and
  // popularity, keeping only the summaries. Runs in the background and does nothing when there's nothing
  // to read, so it can be called on every visit. Needs the deck list. A deck that fails is left for a
  // later call; so is everything when MTGJSON can't be reached.
  rateAll({ all = false } = {}) {
    const now = Date.now();
    if (this.rating || now < this.downUntil) return this.ratingStatus();
    const queue = this.#shown(all).map((e) => e.fileName)
      .filter((f) => !this.summaries.decks[f] && now - (this.failedAt.get(f) ?? -Infinity) >= RETRY_AFTER);
    if (!queue.length) return this.ratingStatus();
    const rating = this.rating = { done: 0, total: queue.length, failed: 0, running: true };
    let inARow = 0;
    const work = async () => {
      for (let f = queue.shift(); f; f = queue.shift()) {
        try {
          if (!this.summaries.decks[f]) { // a tile on screen may have read it meanwhile
            const file = path.join(this.deckDir, cacheName(f));
            const cached = fs.existsSync(file);
            const json = cached ? JSON.parse(fs.readFileSync(file, 'utf8')) : await this.#getJson(`${this.mtgjson}/decks/${encodeURIComponent(f)}.json`);
            this.summaries.decks[f] = summarizeDeck(json);
            this.#saveSummaries();
            if (!cached) await sleep(50); // be gentle with MTGJSON's servers
          }
          inARow = 0;
        } catch (e) {
          rating.failed++;
          this.failedAt.set(f, Date.now());
          this.log(`rate ${f}: ${e.message}`);
          if (++inARow >= GIVE_UP) { queue.length = 0; this.downUntil = Date.now() + RETRY_AFTER; }
        }
        rating.done++;
      }
    };
    Promise.all(Array.from({ length: READERS }, work)).then(() => this.flush()).catch((e) => this.log(`rating decks: ${e.message}`))
      .finally(() => { this.lastRating = { ...rating, running: false }; this.rating = null; });
    return rating;
  }
  ratingStatus() { return this.rating || this.lastRating || null; }

  // Cards a deck needs that the local index lacks, fetched from Scryfall and added to the index
  // (in memory and in data/scryfall/index.json, so a restart keeps them until the next weekly refresh).
  async importMissing(json, db) {
    const missing = missingCards(json, db);
    if (!missing.length) return { added: [], notFound: [] };
    const found = [];
    const notFound = [];
    for (let i = 0; i < missing.length; i += 75) {
      const chunk = missing.slice(i, i + 75);
      const identifiers = chunk.map((m) => (m.oracleId ? { oracle_id: m.oracleId } : { name: m.name }));
      const res = await this.#getJson(`${this.scryfall}/cards/collection`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ identifiers }) });
      for (const c of res.data || []) { try { const cc = compactCard(c); if (cc.id) found.push(cc); } catch { /* skip odd card */ } }
      if (i + 75 < missing.length) await sleep(100); // Scryfall asks for 50-100 ms between requests
    }
    const have = new Set(found.map((c) => c.id));
    for (const m of missing) if (!(m.oracleId ? have.has(m.oracleId) : found.some((c) => normName(c.name) === normName(m.name)))) notFound.push(m.name);
    const fresh = found.filter((c) => !db.get(c.id));
    addToDb(db, fresh);
    if (fresh.length) this.#persistCards(fresh);
    return { added: fresh.map((c) => c.name), notFound };
  }
  #persistCards(cards) {
    const file = scryPaths(this.dataDir).index;
    try {
      const index = JSON.parse(fs.readFileSync(file, 'utf8'));
      const ids = new Set(index.cards.map((c) => c.id));
      for (const c of cards) if (!ids.has(c.id)) index.cards.push(c);
      index.cards.sort((a, b) => a.name.localeCompare(b.name));
      index.count = index.cards.length;
      this.#writeJson(file, index);
    } catch (e) { this.log(`could not save new cards to the index: ${e.message}`); }
  }

  // The library deck id an MTGJSON deck gets when imported (by the browser or `npm run precons`).
  static libraryId(entry) { return preconId({ meta: { set: entry.code }, name: String(entry.name).slice(0, 60) }); }

  // Convert a deck file for the library (cards matched against db). Returns { deck, unknown }.
  static convert(json, db) { return convertMtgjsonDeck(json, db); }
}
