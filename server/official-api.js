// HTTP routes for the official deck browser (public/official.js). Data from server/mtgjson/catalog.js.
//   GET  /api/official                      the catalogue, filtered and paged (?q&set&format&colours&all&sort&offset&limit)
//   POST /api/official/summaries            { files: [fileName] } -> colours, commander, salt, popularity for each
//   GET  /api/official/deck/<fileName>      one deck in full: cards, what's missing, legality per mode
//   POST /api/official/deck/<fileName>/import  { allowUnknown } -> fetch missing cards, save to the shared library
//   GET  /api/official/rate, POST (host)    read every deck's file once, so filters and sorting cover them all
import fs from 'node:fs';
import path from 'node:path';
import { DeckCatalog, filterCatalog, formatOfType, missingCards, saltWord, homeSet, HIDDEN_TYPES, MIXED } from './mtgjson/catalog.js';
import { saveDeck, readDeck, summary } from './decks-store.js';
import { checkDeck } from './decks/format.js';
import { MODES } from './game/engine.js';

export function makeOfficialApi({ dataDir, getDb, json, readBody, HttpError, fetchFn, log = (m) => console.log(m) }) {
  const catalog = new DeckCatalog({ dataDir, fetchFn, log });
  const deckDir = () => path.join(process.env.MTG_DATA || dataDir, 'decks');
  const libraryIds = () => { try { return new Set(fs.readdirSync(deckDir()).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5))); } catch { return new Set(); } };
  const legality = (deck, db) => Object.fromEntries(Object.entries(MODES).map(([id, mode]) => {
    const r = checkDeck(deck, mode, db);
    return [id, { ok: r.ok, error: r.errors[0] || null, warnings: r.warnings }];
  }));
  // where a deck is filed: { home: set code or null for mixed sets, homeName } (see homeSet in catalog.js)
  const homeOf = (e, info) => {
    const home = homeSet({ ...e, summary: catalog.summaries.decks[e.fileName] || null }, info.types);
    return { home, homeName: home ? info.names[home.toLowerCase()] || home : null };
  };
  const row = (e, info, lib) => {
    const id = DeckCatalog.libraryId(e);
    const s = catalog.summaries.decks[e.fileName] || null;
    // code and setName: the release the deck came out with; home and homeName: where its cards are from
    return { fileName: e.fileName, code: e.code, setName: info.names[e.code.toLowerCase()] || null, ...homeOf(e, info),
      name: e.name, releaseDate: e.releaseDate, type: e.type,
      format: s?.format || formatOfType(e.type), summary: s ? { ...s, saltWord: saltWord(s.salt) } : null, inLibrary: lib.has(id) ? id : null };
  };
  const needPlayer = (who) => { if (!who.player) throw new HttpError(403, 'Spectators can only look'); };
  const unavailable = (e) => new HttpError(502, `Couldn’t reach MTGJSON (${e.message}). Check the host’s internet connection and try again.`);

  return async function officialApi(req, res, url, who) {
    const db = getDb();
    const rest = url.pathname.slice('/api/official'.length).replace(/^\//, '');
    const [what, fileName, sub] = rest.split('/').map(decodeURIComponent);

    if (!what && req.method === 'GET') {
      const list = await catalog.deckList().catch((e) => { throw unavailable(e); });
      const info = await catalog.setInfo();
      const sp = url.searchParams;
      const opts = { q: sp.get('q') || '', set: sp.get('set') || '', format: ['commander', 'constructed'].includes(sp.get('format')) ? sp.get('format') : 'all',
        colours: sp.get('colours') || '', all: sp.get('all') === '1', sort: sp.get('sort') || 'new', setNames: info.names, setTypes: info.types };
      const withSummaries = list.decks.map((e) => ({ ...e, summary: catalog.summaries.decks[e.fileName] || null }));
      const hits = filterCatalog(withSummaries, opts);
      const offset = Math.max(0, Math.floor(Number(sp.get('offset'))) || 0);
      const limit = Math.max(1, Math.min(120, Math.floor(Number(sp.get('limit'))) || 48));
      const lib = libraryIds();
      // the set menu: home sets that have a deck of a shown kind, newest first, then decks of mixed sets
      const sets = new Map();
      for (const e of list.decks) {
        if (!opts.all && HIDDEN_TYPES.has(e.type)) continue;
        const { home, homeName } = homeOf(e, info);
        const key = home || MIXED;
        const s = sets.get(key) || { code: key, name: home ? homeName : 'Mixed sets', date: '', count: 0 };
        s.count++; if (e.releaseDate > s.date) s.date = e.releaseDate;
        sets.set(key, s);
      }
      const mixed = sets.get(MIXED); sets.delete(MIXED);
      const shown = list.decks.filter((e) => opts.all || !HIDDEN_TYPES.has(e.type));
      return json(res, 200, {
        version: list.version, total: hits.length, offset, decks: hits.slice(offset, offset + limit).map((e) => row(e, info, lib)),
        sets: [...[...sets.values()].sort((a, b) => b.date.localeCompare(a.date) || a.name.localeCompare(b.name)), ...(mixed ? [mixed] : [])],
        rated: shown.filter((e) => catalog.summaries.decks[e.fileName]).length, of: shown.length,
        rating: catalog.ratingStatus(), host: !!who.host,
        // colour filters and the popular / salt orders only see decks whose file has been read
        partial: !!(opts.colours || opts.sort === 'popular' || opts.sort === 'salt'),
      });
    }

    if (what === 'summaries' && req.method === 'POST') {
      const body = await readBody(req);
      const files = Array.isArray(body?.files) ? body.files.map(String) : [];
      const got = await catalog.summariesFor(files);
      // a deck's file can move it to another set (an Arena starter deck made of March of the Machine cards)
      const info = await catalog.setInfo();
      const list = catalog.list?.decks || [];
      const homes = {};
      for (const f of Object.keys(got)) { const e = list.find((x) => x.fileName === f); if (e) homes[f] = homeOf(e, info); }
      return json(res, 200, { summaries: Object.fromEntries(Object.entries(got).map(([f, s]) => [f, s && { ...s, saltWord: saltWord(s.salt) }])), homes });
    }

    if (what === 'rate') {
      if (req.method === 'GET') return json(res, 200, { rating: catalog.ratingStatus() });
      if (req.method === 'POST') {
        if (!who.host) throw new HttpError(403, 'Only the host can rate every deck');
        await catalog.deckList().catch((e) => { throw unavailable(e); });
        return json(res, 202, { rating: catalog.rateAll() });
      }
    }

    if (what === 'deck' && fileName) {
      const list = await catalog.deckList().catch((e) => { throw unavailable(e); });
      const entry = list.decks.find((e) => e.fileName === fileName);
      if (!entry) throw new HttpError(404, 'MTGJSON doesn’t list that deck');
      const file = await catalog.deckFile(fileName).catch((e) => { throw unavailable(e); });
      const info = await catalog.setInfo();

      if (!sub && req.method === 'GET') {
        const s = await catalog.summary(fileName);
        const d = file.data ?? file;
        const item = (c) => {
          const oid = c.identifiers?.scryfallOracleId;
          const card = (oid && db.get(oid)) || db.named(c.name) || (c.faceName && db.named(c.faceName));
          return { name: c.name, qty: c.count || 1, id: card?.id || null, type: card?.type || c.type || '', mv: card?.mv ?? c.manaValue ?? 0, rarity: c.rarity || null };
        };
        const { deck } = DeckCatalog.convert(file, db);
        return json(res, 200, {
          ...row(entry, info, libraryIds()), summary: { ...s, saltWord: saltWord(s.salt) },
          // the biggest sets its cards come from, by name
          cardSets: (s.sets || []).map((x) => ({ ...x, name: info.names[x.code.toLowerCase()] || x.code })),
          commanders: (d.commander || []).map(item), main: d.mainBoard.map(item),
          sideboard: deck.format === 'commander' ? [] : (d.sideBoard || []).map(item),
          missing: missingCards(file, db).map((m) => m.name), legal: legality(deck, db),
        });
      }

      if (sub === 'import' && req.method === 'POST') {
        needPlayer(who);
        const body = await readBody(req).catch(() => ({}));
        const id = DeckCatalog.libraryId(entry);
        const had = readDeck(id);
        if (had) return json(res, 200, { deck: summary(had), already: true, added: [], unknown: [], legal: legality(had, db) });
        let added = [];
        try { ({ added } = await catalog.importMissing(file, db)); } catch (e) { log(`Scryfall lookup for ${fileName}: ${e.message}`); }
        const { deck, unknown } = DeckCatalog.convert(file, db);
        if (unknown.length && !body?.allowUnknown) {
          return json(res, 422, { error: `${unknown.length} card${unknown.length === 1 ? '' : 's'} couldn’t be found on Scryfall`, unknown, added });
        }
        if (!deck.main.length) throw new HttpError(422, 'None of this deck’s cards are in the card index');
        deck.meta = { ...(deck.meta || {}), mtgjsonFile: fileName, importedBy: who.player.id, importedAt: new Date().toISOString() };
        const saved = saveDeck(deck, { id, create: true });
        return json(res, 201, { deck: summary(saved), already: false, added, unknown, legal: legality(saved, db) });
      }
    }
    throw new HttpError(404, 'Not found');
  };
}
