// A small fake of MTGJSON and Scryfall for the official deck browser's tests: a deck list, three deck
// files built from cards in the Scryfall fixture (plus one card the index doesn't have), and the
// Scryfall endpoints the browser calls (/sets, /cards/collection). `fetchFn` serves it in-process;
// `serve()` serves it over HTTP for a spawned server.
import http from 'node:http';

export const NEW_CARD = { oracle_id: '11111111-2222-4333-8444-555555555555', name: 'Brand New Dragon', mana_cost: '{3}{R}{R}', cmc: 5, type_line: 'Creature — Dragon', oracle_text: 'Flying', colors: ['R'], color_identity: ['R'], power: '5', toughness: '5', layout: 'normal', legalities: { commander: 'legal', standard: 'legal' }, set: 'tst', set_name: 'Test Set', rarity: 'rare', image_uris: { art_crop: 'https://cards.scryfall.io/art_crop/front/1/1/x.jpg' } };

// db: a CardDB built from the fixture. Card entries: [name, count, { salt, rank, rarity }].
function card(db, name, count, extra = {}) {
  const c = db.named(name);
  const id = c?.id || (name === NEW_CARD.name ? NEW_CARD.oracle_id : null);
  return {
    name, count, rarity: extra.rarity || c?.rarity || 'common', type: c?.type || 'Creature — Dragon', types: (c?.type || 'Creature').split(' — ')[0].split(' ').filter((t) => !['Legendary', 'Basic', 'Snow'].includes(t)),
    colorIdentity: c?.identity || ['R'], manaValue: c?.mv ?? 5,
    ...(extra.salt != null ? { edhrecSaltiness: extra.salt } : {}), ...(extra.rank != null ? { edhrecRank: extra.rank } : {}),
    identifiers: id ? { scryfallOracleId: id } : {},
  };
}

export function makeMtgjson(db) {
  const commanderDeck = {
    code: 'TCM', name: 'Rat Pack', releaseDate: '2025-06-01', type: 'Commander Deck',
    commander: [card(db, "Atraxa, Praetors' Voice", 1, { rank: 120, salt: 1.9, rarity: 'mythic' })],
    mainBoard: [card(db, 'Relentless Rats', 30, { salt: 0.2 }), card(db, 'Counterspell', 1, { salt: 1.2, rank: 40 }), card(db, 'Serra Angel', 1, { rarity: 'uncommon', salt: 0.1 }),
      card(db, 'Island', 33), card(db, 'Forest', 34)],
    sideBoard: [],
  };
  const themeDeck = {
    code: 'TTH', name: 'Dragon Fire', releaseDate: '2026-02-01', type: 'Theme Deck',
    mainBoard: [card(db, 'Lightning Bolt', 4, { salt: 0.3 }), card(db, 'Brand New Dragon', 2, { rarity: 'rare' }), card(db, 'Mountain', 54)],
    sideBoard: [card(db, 'Shock', 2)],
  };
  const drop = {
    code: 'SLD', name: 'Shiny Bolts', releaseDate: '2026-03-01', type: 'Secret Lair Drop',
    mainBoard: [card(db, 'Lightning Bolt', 5)], sideBoard: [],
  };
  const decks = { RatPack_TCM: commanderDeck, DragonFire_TTH: themeDeck, ShinyBolts_SLD: drop };
  const list = Object.entries(decks).map(([fileName, d]) => ({ code: d.code, fileName, name: d.name, releaseDate: d.releaseDate, type: d.type }));
  return { decks, list };
}

// A fetch() that answers the MTGJSON and Scryfall URLs; counts requests per path in `hits`.
export function fakeRemote(db, { mtgjson = 'https://mtgjson.test/api/v5', scryfall = 'https://scryfall.test', version = 'v1', down = false } = {}) {
  const { decks, list } = makeMtgjson(db);
  const hits = {};
  const reply = (status, body) => ({ ok: status < 400, status, json: async () => body });
  async function handle(url, opts = {}) {
    const u = new URL(url);
    hits[u.pathname] = (hits[u.pathname] || 0) + 1;
    if (down) throw new Error('network down');
    if (u.pathname.endsWith('/DeckList.json')) return reply(200, { meta: { version: fake.version }, data: list });
    const m = /\/decks\/([^/]+)\.json$/.exec(decodeURIComponent(u.pathname));
    if (m) return decks[m[1]] ? reply(200, { meta: { version: fake.version }, data: decks[m[1]] }) : reply(404, {});
    if (u.pathname.endsWith('/sets')) return reply(200, { data: [{ code: 'tcm', name: 'Test Commander' }, { code: 'tth', name: 'Test Themes' }] });
    if (u.pathname.endsWith('/cards/collection')) {
      const ids = JSON.parse(opts.body).identifiers;
      const data = ids.filter((i) => i.oracle_id === NEW_CARD.oracle_id || i.name === NEW_CARD.name).map(() => NEW_CARD);
      return reply(200, { data, not_found: ids.filter((i) => i.oracle_id !== NEW_CARD.oracle_id && i.name !== NEW_CARD.name) });
    }
    return reply(404, {});
  }
  const fake = { version, decks, list, hits, mtgjson, scryfall, fetchFn: (url, opts) => handle(String(url), opts), set down(v) { down = v; } };
  return fake;
}

// The same over HTTP (for a spawned game server): resolves to { base, close, hits, fake }.
export function serve(db) {
  const fake = fakeRemote(db);
  const srv = http.createServer(async (req, res) => {
    let body = '';
    for await (const chunk of req) body += chunk;
    const r = await fake.fetchFn(`http://x${req.url}`, { method: req.method, body });
    res.writeHead(r.status, { 'content-type': 'application/json' });
    res.end(JSON.stringify(await r.json()));
  });
  return new Promise((resolve) => srv.listen(0, '127.0.0.1', () => {
    const base = `http://127.0.0.1:${srv.address().port}`;
    resolve({ base, hits: fake.hits, fake, close: () => srv.close() });
  }));
}
