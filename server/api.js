// HTTP API (everything under /api/ except login): decks, cards, profiles, card data.
// index.js owns the HTTP server, login gate and WebSockets; this file owns the routes.
import { Game, MODES } from './game/engine.js';
import { readPlays, playsOf, recordOf, mostPlayed } from './deck-plays-store.js';
import { listDeckObjects, summary, getDeck, saveDeck, saveCosmetics, renameDeck, deleteDeck, DeckError } from './decks-store.js';
import { printsOf } from './scryfall/prints.js';
import { readSleeve, saveSleeve, readPlaymat, savePlaymat, readArt, saveArt } from './profiles-store.js';
import { readCollection, saveCollection, addToCollection } from './collection-store.js';
import { parseCollection, resolveCollection } from './decks/collection-text.js';
import { alwaysOwned, ownedOf } from '../public/owned.js';
import { generateDeck } from './decks/generate.js';
import { steer, AiError } from './decks/generate-ai.js';
import { shelfOf } from './decks/shelves.js';
import { parseDeckText, resolveDeck, exportDeckText } from './decks/text.js';
import { nearestCard } from './decks/near.js';
import { checkDeck, cleanDeck } from './decks/format.js';
import { makeSims } from './sims.js';
import { powerHints } from './cards/power-hints.js';
import { publicCard, nameInQuery, normName } from './scryfall/cards.js';
import { makeSetsApi, readRaw } from './sets-api.js';
import { SetError, MAX_UPLOAD } from './sets-store.js';
import { saveMatPicture, matPictures } from './playmat-pictures.js';
import { saveBackPicture, backPictures } from './back-pictures.js';
import { approvalFor, reviewOf, submit, review, withdraw, saveSim, forgetApproval, customRefs, ApprovalError } from './approvals.js';
import { scriptStatus, byHandCards } from './cards/status.js';
import { paths as scryPaths } from './scryfall/index.js';
import { DATA_DIR } from './config.js';
import { standing } from './tables.js';
import { clearCookie, rateLimiter } from './auth.js';
import { publicProfile } from './profiles-store.js';
import { makeOfficialApi } from './official-api.js';
import zlib from 'node:zlib';
import { readReplay, replayInfo, replayPart, replayOpen, hasReplay } from './replays.js';

const simLimit = rateLimiter(10, 3600000); // 200 games each, on the server's processor
const requestLimit = rateLimiter(20, 60000);
const MAX_DECKS = 300; // per player
const matUploads = rateLimiter(30, 60000); // playmat and card back pictures: each is redrawn, which takes the server a moment

export function makeApi({ cardRequests, getDb, auth, games, anyoneHere, sight, social, accounts, socialApi, refreshCards, reloadSets, onReview, onPlaymat, isImporting, ai = null, BUILD, json, readBody, serveFile, HttpError }) {
  let db = getDb();
  // Decks and custom sets are seen by their owner and the owner's friends (tables.js); the host can open any by id.
  const seesDeck = (who, d) => sight.seesOwned(who.player?.id, d.owner);
  const setOwners = () => new Map((db.sets || []).map((s) => [s.id, s.owner]));
  const seesCard = (who) => { const owners = setOwners(), me = who.player?.id; return (c) => !c.custom || sight.seesOwned(me, owners.get(c.id.split('/')[0])); };
  const setsApi = makeSetsApi({ getDb, reloadSets, sees: (who, owner) => sight.seesOwned(who.player?.id, owner), json, readBody, HttpError });
  const officialApi = makeOfficialApi({ dataDir: DATA_DIR, getDb: () => db, json, readBody, HttpError });
function deckForClient(d, who) {
    const nameOf = (ref) => db.get(ref)?.name || ref;
    const mode = d.format === 'commander' ? MODES.commander : MODES['1v1'];
    return { ...d, mine: d.owner === who.player?.id, check: checkDeck(d, mode, db), text: exportDeckText(d, nameOf), played: { ...playsOf(d.id), ...recordOf(d.id) }, requested: cardRequests.inDeck(d, db), approval: approvalFor(d, db, who.player?.id) };
  }
  
  // What the library and the waiting room show for each deck without opening it: colour identity,
  // a key card for the thumbnail, legality per mode, and how much of it is scripted. Cached per version.
  const WUBRG = ['W', 'U', 'B', 'R', 'G'];
  const RARITY = { mythic: 4, rare: 3, special: 3, uncommon: 2, common: 1 };
  const libCache = new Map();
  function librarySummary(d) {
    const key = `${d.id}:${d.version}:${d.updatedAt}:${db.stamp}`;
    const hit = libCache.get(d.id);
    if (hit?.key === key) return hit.value;
    const all = [...d.main, ...(d.commander ? [{ card: d.commander, qty: 1 }] : []), ...(d.partner ? [{ card: d.partner, qty: 1 }] : [])];
    const ident = new Set();
    let full = 0, keyCard = null, keyScore = -1, lands = 0, creatures = 0;
    for (const e of all) {
      const c = db.get(e.card);
      for (const x of c?.identity || []) ident.add(x);
      if (c && scriptStatus(c) === 'full') full += e.qty; // the raw card has no status field: ask the scripts
      const type = c?.type || '';
      if (/\bLand\b/.test(type)) { lands += e.qty; continue; }
      if (/\bCreature\b/.test(type)) creatures += e.qty;
      const score = (RARITY[c?.rarity] || 0) * 100 + (c?.mv || 0) * 10 + Math.min(e.qty, 4) + (c?.art || c?.customArt ? 1000 : 0);
      if (c && score > keyScore) { keyScore = score; keyCard = c.id; }
    }
    const legal = {}, why = {};
    for (const [id, mode] of Object.entries(MODES)) { const r = checkDeck(d, mode, db); legal[id] = r.ok; if (!r.ok) why[id] = r.errors[0]; }
    const value = {
      ...summary(d), identity: WUBRG.filter((x) => ident.has(x)), keyCard: d.commander || keyCard,
      legal, why, scripted: { full, total: all.reduce((s, e) => s + e.qty, 0) }, lands, creatures,
    };
    libCache.set(d.id, { key, value });
    return value;
  }

  // /api/reviews: decks with custom cards (approvals.js; public/reviews.js)
  //   GET            { waiting: how many wait for me, decks: [library rows with `approval` and `mine`] }: mine, and those sent for review
  //   GET    /<deck> { deck, cards: { ref: card }, review }
  //   POST   /<deck> { sim: true }: play the 200 games against the baselines
  //   POST   /<deck> { submit: true } or { verdict?, stamp, text?, card? }     DELETE: back to a draft
  const sims = makeSims({ onProgress: (id) => onReview?.({ deck: id }), onDone: (id, stamp, report, error) => {
    const deck = getDeck(id);
    if (deck && report) saveSim(deck, db, stamp, report);
    if (error) simFailed.set(id, stamp); else simFailed.delete(id);
    onReview?.({ deck: id });
  } });
  const simFailed = new Map(); // deck -> the stamp its games could not be played for
  // Why a deck can't have a sim report, or null
  function noSim(deck) {
    if (deck.format === 'commander') return 'The baseline decks are 60-card decks, so a Commander deck has no sim report.';
    const hand = byHandCards(deck, db);
    if (hand.length) return `Bots can't play ${hand.slice(0, 3).join(', ')}${hand.length > 3 ? ` and ${hand.length - 3} more` : ''} by hand, so there is no sim report.`;
    const check = checkDeck(deck, MODES['1v1'], db);
    return check.ok ? null : `Not legal yet: ${check.errors[0]}.`;
  }
  async function reviewsApi(req, res, url, who) {
    const id = decodeURIComponent(url.pathname.slice('/api/reviews'.length).replace(/^\//, '')), me = who.player?.id;
    if (!me) throw new HttpError(403, 'Log in as a player to review decks');
    if (!id) {
      const decks = listDeckObjects().filter((d) => seesDeck(who, d)).map((d) => ({ d, approval: approvalFor(d, db, me), mine: d.owner === me || (!d.owner && who.host) })).filter((x) => x.approval && (x.mine || x.approval.status !== 'draft'));
      return json(res, 200, { waiting: decks.filter((x) => x.approval.waiting).length, decks: decks.map(({ d, approval, mine }) => ({ ...librarySummary(d), approval, mine, custom: customRefs(d).length })) });
    }
    const deck = getDeck(id), answer = (code = 200) => {
      const r = reviewOf(deck, db, who), refs = [deck.commander, deck.partner, ...deck.main.map((e) => e.card), ...deck.sideboard.map((e) => e.card), ...(r?.since ? [...r.since.main, ...r.since.side].map((x) => x.card) : [])];
      return json(res, code, { hints: Object.fromEntries(customRefs(deck).filter((x) => db.get(x)).map((x) => [x, powerHints(db.get(x), db)])),
        sim: { no: noSim(deck), running: sims.running(id), failed: simFailed.get(id) === r?.stamp && !r?.sim },
        deck: { ...librarySummary(deck), commander: deck.commander, partner: deck.partner || null, main: deck.main, sideboard: deck.sideboard }, review: r, names: Object.fromEntries([deck.owner, ...(r?.reviewers || []).map((x) => x.id), ...(r?.comments || []).map((x) => x.by)].map((x) => [x, auth.players.find((p) => p.id === x)?.name || x])), cards: Object.fromEntries([...new Set(refs)].filter((x) => x && db.get(x)).map((x) => [x, publicCard(db.get(x))])) });
    };
    if (!deck || !customRefs(deck).length || !(seesDeck(who, deck) || who.host)) throw new HttpError(404, 'That deck has nothing to review');
    try {
      const r = reviewOf(deck, db, who);
      if (r.status === 'draft' && !r.mine) throw new HttpError(404, 'That deck isn’t up for review');
      if (req.method === 'GET') return answer();
      if (req.method === 'DELETE') withdraw(deck, who);
      else if (req.method === 'POST') { const body = (await readBody(req)) || {}; if (body.submit) submit(deck, db, who, social.friendsOf(me).map((x) => ({ id: x }))); else if (body.sim) {
        const no = noSim(deck);
        if (no) throw new HttpError(400, no);
        if (!r.mine && !r.canReview) throw new HttpError(403, 'You aren’t reviewing this deck');
        if (!sims.running(id) && !simLimit.allow(me)) throw new HttpError(429, 'That is a lot of sim reports: try again in an hour');
        sims.start(id, r.stamp);
        simFailed.delete(id);
      } else review(deck, db, who, body); }
      else throw new HttpError(405, 'Method not allowed');
    } catch (e) { throw e instanceof ApprovalError ? new HttpError(e.code, e.message) : e; }
    onReview?.();
    return answer();
  }

  const roomForDeck = (me) => { if (listDeckObjects().filter((d) => d.owner === me).length >= MAX_DECKS) throw new HttpError(400, `You have ${MAX_DECKS} decks, as many as one player can: delete one first`); };
  let steering = false; // one description at a time: the model shares the PC with the games
  async function decksApi(req, res, url, who) {
    const rest = url.pathname.slice('/api/decks'.length).replace(/^\//, '');
    const [id, sub] = rest.split('/').map(decodeURIComponent);
    const me = who.player?.id || null;
    if (!me && req.method !== 'GET') throw new HttpError(403, 'Spectators can only look');
    if (req.method === 'GET' && !id) {
      const plays = readPlays(); // people's plays per deck (deck-plays-store.js), so the library can sort by them
      const owned = me ? readCollection(me).cards : {};
      const have = Object.keys(owned).length ? (d) => { const o = ownedOf(d, owned, (ref) => db.get(ref)); return { owned: { have: o.have, total: o.total } }; } : () => ({});
      const shown = listDeckObjects().filter((d) => seesDeck(who, d)).map((d) => ({ d, approval: approvalFor(d, db, me) })).filter(({ d, approval }) => approval?.status !== 'draft' || !me || d.owner === me || (!d.owner && who.host)); // a draft is its owner's alone
      return json(res, 200, shown.map(({ d, approval }) => ({ ...librarySummary(d), ...(approval && { approval }), ...have(d), ...cardRequests.stateOf(d, db, me), mine: !!me && d.owner === me, shelf: shelfOf(d, me), plays: plays.decks[d.id]?.plays || 0, wins: plays.decks[d.id]?.wins || 0, finished: plays.decks[d.id]?.finished || 0, lastPlayedAt: plays.decks[d.id]?.lastPlayedAt || null })));
    }
    if (req.method === 'GET' && id === 'most-played') { // ?limit=20&bots=1&mode=commander: decks ranked by plays
      const q = url.searchParams;
      const seen = (id) => { const d = getDeck(id); return !!d && seesDeck(who, d); }; // somebody else's private deck isn't named
      return json(res, 200, mostPlayed({ limit: 500, bots: q.get('bots') === '1', mode: q.get('mode') || null }).filter((d) => seen(d.id)).slice(0, Math.max(1, Number(q.get('limit')) || 20)));
    }
    if (req.method === 'POST' && id === 'check') { // legality of an unsaved deck (the deckbuilder, live)
      const body = await readBody(req);
      let deck;
      try { deck = cleanDeck({ ...body, name: 'Unsaved', format: body?.format === 'commander' ? 'commander' : 'constructed', commander: body?.commander || null }); } catch (e) {
        if (e instanceof DeckError) return json(res, 200, { ok: false, errors: [e.message], warnings: [] });
        throw e;
      }
      const mode = MODES[url.searchParams.get('mode')] || (deck.format === 'commander' ? MODES.commander : MODES['1v1']);
      return json(res, 200, checkDeck(deck, mode, db));
    }
    if (req.method === 'POST' && id === 'parse') { // { text, format? } -> the resolved lists, saving nothing (the builder's "Replace this deck's list")
      const body = await readBody(req);
      const parsed = parseDeckText(body?.text);
      const r = resolveDeck(parsed, db, { format: body?.format || null });
      if (!r.main.length && !r.commander) throw new DeckError(db.size ? 'No cards found in that list' : 'The card index is empty: run the Scryfall import first');
      if (r.unknown.length && !body?.allowUnknown) return json(res, 422, { error: `${r.unknown.length} card name${r.unknown.length === 1 ? '' : 's'} not found`, unknown: r.unknown, lineErrors: parsed.errors });
      return json(res, 200, { name: parsed.name || null, format: body?.format || (r.commander ? 'commander' : 'constructed'), commander: r.commander || null, partner: r.partner || null, main: r.main, sideboard: r.sideboard, unknown: r.unknown, near: Object.fromEntries(r.unknown.slice(0, 5).map((n) => [n, nearestCard(n, db)]).filter(([, c]) => c).map(([n, c]) => [n, { id: c.id, name: c.name }])) });
    }
    if (req.method === 'POST' && id === 'generate') { // the form's choices -> a deck, saving nothing (decks/generate.js)
      return json(res, 200, generateDeck(await readBody(req), db, { owned: readCollection(me).cards }));
    }
    if (req.method === 'POST' && id === 'steer') { // { text, format }: a description -> the form's choices, by the host's language model
      if (!ai) throw new HttpError(404, 'The host hasn’t set up the AI (docs/ai.md)');
      if (steering) throw new HttpError(429, 'The AI is busy with someone else’s deck. Try again in a moment.');
      const body = await readBody(req);
      steering = true;
      try { return json(res, 200, await steer(body?.text, db, { ...ai, format: body?.format })); } catch (e) { throw e instanceof AiError ? new HttpError(502, e.message) : e; } finally { steering = false; }
    }
    if (req.method === 'POST' && id === 'import') {
      roomForDeck(me); // { name, text, format? }
      const body = await readBody(req);
      const parsed = parseDeckText(body?.text);
      const r = resolveDeck(parsed, db, { format: body?.format || null });
      if (!r.main.length && !r.commander) throw new DeckError(db.size ? 'No cards found in that list' : 'The card index is empty: run the Scryfall import first');
      if (r.unknown.length && !body?.allowUnknown) return json(res, 422, { error: `${r.unknown.length} card name${r.unknown.length === 1 ? '' : 's'} not found`, unknown: r.unknown, lineErrors: parsed.errors });
      const format = body?.format || (r.commander ? 'commander' : 'constructed');
      const saved = saveDeck({ name: body?.name || parsed.name || 'Imported deck', format, commander: r.commander, partner: r.partner, main: r.main, sideboard: r.sideboard, source: 'imported', tags: body?.tags }, { owner: me });
      return json(res, 201, deckForClient(saved, who));
    }
    if (req.method === 'POST' && !id) { roomForDeck(me); const body = await readBody(req); return json(res, 201, deckForClient(saveDeck({ ...body, source: body?.source === 'generated' ? 'generated' : 'built' }, { owner: me }), who)); }
    const deck = getDeck(id);
    if (!deck || !(seesDeck(who, deck) || who.host)) throw new HttpError(404, 'No such deck');
    if (req.method === 'GET' && sub === 'check') {
      const mode = MODES[url.searchParams.get('mode')] || MODES['1v1'];
      return json(res, 200, checkDeck(deck, mode, db));
    }
    if (req.method === 'POST' && sub === 'clone') {
      roomForDeck(me); // copy any deck you can see into your own decks
      const body = await readBody(req).catch(() => null);
      const name = String(body?.name || `${deck.name} (copy)`).slice(0, 60);
      const { id: _id, owner: _o, version: _v, updatedAt: _u, ...rest } = deck;
      const copy = saveDeck({ ...rest, name, version: 1, source: 'built', tags: (deck.tags || []).filter((t) => t !== 'baseline' && t !== 'precon'), meta: { ...(deck.meta || {}), copiedFrom: deck.id } }, { owner: me });
      return json(res, 201, deckForClient(copy, who));
    }
    if (req.method === 'POST' && sub === 'automate') { // "Request automation": its cards played by hand are next (card-requests.js)
      if (!requestLimit.allow(me)) throw new HttpError(429, 'That is a lot of requests: wait a minute');
      const r = cardRequests.add(deck, db, me);
      if (!r.cards.length) throw new HttpError(400, 'Every card in this deck runs by itself already');
      if (r.added) console.log(`Automation requested by ${who.player.name}: ${r.added} new card${r.added === 1 ? '' : 's'} on the list (npm run card-requests)`);
      return json(res, 200, r);
    }
    if (req.method === 'GET') return json(res, 200, deckForClient(deck, who));
    if (req.method === 'PUT' && sub === 'cosmetics') return json(res, 200, deckForClient(saveCosmetics(id, await readBody(req), { owner: me }), who));
    if (req.method === 'PUT' && sub === 'name') return json(res, 200, deckForClient(renameDeck(id, (await readBody(req))?.name, { owner: me }), who));
    if (req.method === 'PUT') return json(res, 200, deckForClient(saveDeck(await readBody(req), { id, owner: me }), who));
    if (req.method === 'DELETE') { // its owner, or the host
      if (!who.host && deck.owner !== me) throw new HttpError(403, 'Only its owner or the host can delete a deck');
      deleteDeck(id); forgetApproval(id);
      return json(res, 200, { ok: true });
    }
    throw new HttpError(405, 'Method not allowed');
  }
  
  // Search results, best first: for a typed name, an exact name, then names starting with it, then a
  // word starting with it, then the rest; cards legal in some format (not Un-sets, tokens, art cards)
  // before the others; then alphabetical (the index order).
  function rankSearch(cards, q) {
    const name = nameInQuery(q);
    const wordStart = name && new RegExp(`(^|[\\s,'/-])${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`);
    const score = (c) => {
      let s = 0;
      if (name) {
        const n = normName(c.name), faces = (c.faces || []).map((f) => normName(f.name));
        s = n === name || faces.includes(name) ? 0 : n.startsWith(name) ? 1 : wordStart.test(n) ? 2 : 3;
      }
      return s * 2 + (c.legal?.length || c.custom ? 0 : 1);
    };
    return cards.map((c, i) => [score(c), i, c]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map((x) => x[2]);
  }

  function cardsApi(req, res, url, who) {
    const rest = url.pathname.slice('/api/cards'.length).replace(/^\//, '');
    if (!rest && url.searchParams.has('ids')) { // a batch of cards by id (the deckbuilder's deck list)
      const ids = url.searchParams.get('ids').split(',').filter(Boolean).slice(0, 300);
      return json(res, 200, { cards: ids.map((i) => publicCard(db.get(i))).filter(Boolean) });
    }
    if (!rest) {
      const q = url.searchParams.get('q') || '';
      const limit = Math.max(1, Math.min(200, Math.floor(Number(url.searchParams.get('limit'))) || 60)); // a negative limit would slice off the end, not cap
      const seen = seesCard(who);
      let only = q.trim() ? seen : null;
      if (url.searchParams.get('owned') === '1') { // the cards this player owns
        const owned = who.player ? readCollection(who.player.id).cards : {};
        only = (c) => seen(c) && (!!owned[c.id] || (!c.token && alwaysOwned(c)));
      }
      const played = url.searchParams.get('sort') === 'played';
      const found = db.search(q, { limit: played || url.searchParams.get('owned') === '1' ? 1e6 : 4000, only });
      if (played) found.sort((a, b) => (a.rank ?? 1e9) - (b.rank ?? 1e9)); // what Commander decks run the most
      return json(res, 200, { count: db.size, found: found.length, cards: rankSearch(found, q).slice(0, limit).map(publicCard) });
    }
    if (rest === 'random') { // one random card matching a search (the tavern's decorative hand)
      const pool = db.search(url.searchParams.get('q') || '', { limit: 1e6, only: seesCard(who) }).filter((c) => !c.faces?.length || c.layout === 'transform' || c.layout === 'modal_dfc');
      return pool.length ? json(res, 200, publicCard(pool[Math.floor(Math.random() * pool.length)])) : json(res, 404, { error: 'No card matches' });
    }
    if (rest === 'named') { const c = db.named(url.searchParams.get('name') || ''); return c ? json(res, 200, publicCard(c)) : json(res, 404, { error: 'No card with that name' }); }
    const pm = /^([0-9a-f-]{36})\/prints$/.exec(rest);
    if (pm) { // art variations: every printing with its own art
      if (!db.get(pm[1])) return json(res, 404, { error: 'No such card' });
      return printsOf(process.env.MTG_DATA || DATA_DIR, pm[1]).then((prints) => json(res, 200, { prints }), (e) => json(res, 502, { error: `Scryfall: ${e.message}` }));
    }
    const c = db.get(decodeURIComponent(rest));
    return c ? json(res, 200, publicCard(c)) : json(res, 404, { error: 'No such card' });
  }
  
  
  // The cards a player owns, by name (at: in the order they came): the Collection tab shows them, the deckbuilder counts them.
  const collectionOut = (c) => {
    const cards = Object.entries(c.cards).map(([card, qty], at) => ({ card, qty, at, name: db.get(card)?.name || card, identity: db.get(card)?.identity || [] })).sort((a, b) => a.name.localeCompare(b.name));
    return { cards, unique: cards.length, total: cards.reduce((s, x) => s + x.qty, 0), updatedAt: c.updatedAt };
  };
  async function collectionApi(req, res, who) {
    const me = who.player?.id;
    if (req.method === 'GET') return json(res, 200, collectionOut(readCollection(me)));
    if (!me) throw new HttpError(403, 'Spectators can only look');
    if (req.method === 'POST') { // { text, mode: 'add' | 'replace', allowUnknown }
      const body = await readBody(req, 12 * 1024 * 1024); // a CSV of a big collection runs to megabytes
      const parsed = parseCollection(body?.text);
      const r = resolveCollection(parsed, db);
      if (!Object.keys(r.cards).length) throw new DeckError(db.size ? 'No cards found in that list' : 'The card index is empty: run the Scryfall import first');
      const skipped = [...r.unknown, ...parsed.errors.map((e) => `Line ${e.line}: ${e.text}`)];
      if (skipped.length && !body?.allowUnknown) return json(res, 422, { error: `${skipped.length} line${skipped.length === 1 ? '' : 's'} not recognised`, unknown: skipped.slice(0, 200), found: Object.values(r.cards).reduce((s, n) => s + n, 0) });
      const added = Object.values(r.cards).reduce((s, n) => s + n, 0);
      return json(res, 200, { ...collectionOut(body?.mode === 'replace' ? saveCollection(me, r.cards) : addToCollection(me, r.cards)), added });
    }
    if (req.method === 'PUT') { // { card, qty }: how many of one card
      const { card, qty } = (await readBody(req)) || {};
      if (!db.get(card) || !Number.isInteger(qty) || qty < 0) throw new HttpError(400, 'Which card, and how many?');
      return json(res, 200, collectionOut(saveCollection(me, { ...readCollection(me).cards, [card]: qty })));
    }
    if (req.method === 'DELETE') return json(res, 200, collectionOut(saveCollection(me, {})));
    throw new HttpError(405, 'Method not allowed');
  }

  // GET /api/replays/<id>: who played, and its turns. /api/replays/<id>/<part>?seat=<player id>: that stretch as the seat
  // saw it. For players, once the game (and its match) is over: every hand can be seen in it.
  function replaysApi(req, res, url, who) {
    if (!who.player) throw new HttpError(403, 'Log in as a player to watch replays');
    const [id, part] = url.pathname.slice('/api/replays/'.length).split('/');
    const meta = readReplay(id);
    if (!meta) throw new HttpError(404, 'That replay is no longer kept');
    // every hand is in it: for the people who played, their friends, and the host
    const played = meta.players.map((p) => p.account).filter(Boolean), me = who.player.id;
    if (!who.host && !played.some((id) => id === me || social.areFriends(id, me))) throw new HttpError(403, 'Only its players and their friends can watch that replay');
    if (!replayOpen(meta, games)) throw new HttpError(403, 'You can watch it once the match is over');
    if (part === undefined) return json(res, 200, replayInfo(meta));
    const seat = url.searchParams.get('seat') || meta.players[0].id;
    const out = /^\d{1,4}$/.test(part) ? replayPart(meta, Number(part), seat) : null;
    if (!out) throw new HttpError(404, 'No such turn');
    if (!/\bgzip\b/.test(req.headers['accept-encoding'] || '')) return json(res, 200, out);
    res.writeHead(200, { 'content-type': 'application/json', 'content-encoding': 'gzip', 'cache-control': 'no-store' });
    return res.end(zlib.gzipSync(JSON.stringify(out)));
  }

return async function api(req, res, url, who, token) {
    db = getDb();
    const p = url.pathname;
    if (p === '/api/logout') return json(res, 200, { ok: true }, { 'set-cookie': clearCookie() });
    if (p === '/api/me/art') { // card art choices, one printing per card, for every deck
      if (!who.player) return json(res, 200, { art: {} });
      if (req.method === 'PUT') { const b = await readBody(req); return json(res, 200, { art: saveArt(who.player.id, b?.card, b?.print || null) }); }
      return json(res, 200, { art: readArt(who.player.id) });
    }
    if (p === '/api/me/collection') return collectionApi(req, res, who);
    if (p === '/api/me/sleeve' && req.method === 'PUT') { // the default sleeve for decks that don't pick one
      if (!who.player) throw new HttpError(403, 'Spectators have no sleeve');
      return json(res, 200, { sleeve: saveSleeve(who.player.id, (await readBody(req))?.sleeve) });
    }
    if (p === '/api/me/playmat' && req.method === 'PUT') { // for every deck they play
      if (!who.player) throw new HttpError(403, 'Spectators have no playmat');
      const playmat = savePlaymat(who.player.id, (await readBody(req))?.playmat);
      onPlaymat?.(who.player.id, playmat);
      return json(res, 200, { playmat });
    }
    if (p === '/api/me/playmat/picture' && req.method === 'PUT') { // a picture of their own: kept, and laid at once
      if (!who.player) throw new HttpError(403, 'Spectators have no playmat');
      if (!matUploads.allow(who.player.id)) throw new HttpError(429, 'That’s a lot of pictures: wait a minute');
      let id;
      try { id = await saveMatPicture(who.player.id, await readRaw(req, MAX_UPLOAD, HttpError)); } catch (e) { if (e instanceof SetError) throw new HttpError(400, e.message); throw e; }
      const playmat = savePlaymat(who.player.id, id);
      onPlaymat?.(who.player.id, playmat);
      return json(res, 200, { playmat, matPictures: matPictures(who.player.id) });
    }
    if (p === '/api/me/back/picture' && req.method === 'PUT') { // a logo or picture for their card backs: kept, and named in the back that shows it
      if (!who.player) throw new HttpError(403, 'Spectators have no card backs');
      if (!matUploads.allow(who.player.id)) throw new HttpError(429, 'That’s a lot of pictures: wait a minute');
      const sleeves = () => [...listDeckObjects().map((d) => d.cosmetics?.sleeve), ...accounts.list().map((a) => readSleeve(a.id))];
      let name;
      try { name = await saveBackPicture(who.player.id, await readRaw(req, MAX_UPLOAD, HttpError), { sleeves }); } catch (e) { if (e instanceof SetError) throw new HttpError(400, e.message); throw e; }
      return json(res, 200, { name, backPictures: backPictures(who.player.id) });
    }
    if (p === '/api/me') return json(res, 200, { player: who.player, sleeve: who.player ? readSleeve(who.player.id) : null, playmat: who.player ? readPlaymat(who.player.id) : null, matPictures: who.player ? matPictures(who.player.id) : [], backPictures: who.player ? backPictures(who.player.id) : [], host: who.host, spectator: who.spectator, tempPassword: !!who.player && auth.isTemp(who.player.id), hasRecovery: !!who.player && accounts.hasRecovery(who.player.id), players: who.player ? [who.player.id, ...social.friendsOf(who.player.id)].map((x) => accounts.get(x)).filter(Boolean).map(({ id, name }) => ({ id, name })) : [], build: BUILD, token });
    if (p === '/api/static') return json(res, 200, { ...Game.staticData(), cards: { count: db.size, ...db.meta }, ai: !!ai });
    if (socialApi.mine(p)) return socialApi.handle(req, res, url, who);
    if (p === '/api/games') { // the tables this player may see (tables.js); 'you' marks one where this account already has a seat (any browser)
      return json(res, 200, [...games.values()].filter((g) => g.game.phase !== 'ended').map((g) => [g, sight.listed(g, who.player?.id)]).filter(([g, why]) => why && (anyoneHere(g) || why === 'mine'))
        .map(([g, why]) => ({ code: g.game.code, phase: g.game.phase, mode: g.game.options.mode, players: g.game.players.map((x) => x.name), seats: g.game.seatCount(), visibility: g.game.options.visibility === 'public' ? 'public' : 'private', why, you: why === 'mine', ...(why === 'mine' && { at: standing(g.game, who.player.id) }) })));
    }
    if (p === '/api/decks' || p.startsWith('/api/decks/')) return decksApi(req, res, url, who);
    if (p === '/api/cards' || p.startsWith('/api/cards/')) return cardsApi(req, res, url, who);
    if (p === '/api/official' || p.startsWith('/api/official/')) return officialApi(req, res, url, who);
    if (p === '/api/reviews' || p.startsWith('/api/reviews/')) return reviewsApi(req, res, url, who);
    if (p === '/api/sets' || p.startsWith('/api/sets/')) return setsApi(req, res, url, who);
    if (p.startsWith('/api/replays/')) return replaysApi(req, res, url, who);
    if (p === '/api/symbols') return serveFile(res, scryPaths(DATA_DIR).symbols);
    if (p.startsWith('/api/profile/')) { // a player with no finished games yet gets an empty record
      const id = decodeURIComponent(p.slice('/api/profile/'.length));
      const me = who.player?.id, prof = publicProfile(id), known = accounts.get(id);
      if (!known && !who.host) throw new HttpError(404, 'No such player');
      if (id !== me && !who.host && !social.areFriends(id, me)) return json(res, 200, { id, name: known.name, games: prof?.games || 0, wins: prof?.wins || 0, byDeck: {}, byMode: {}, recent: [], limited: true }); // the rest is for friends
      if (prof) return json(res, 200, { ...prof, recent: prof.recent.map(({ replay, ...r }) => (hasReplay(replay) ? { ...r, replay } : r)) });
      return known ? json(res, 200, { id, name: known.name, games: 0, wins: 0, byDeck: {}, byMode: {}, recent: [] }) : json(res, 404, { error: 'No such player' });
    }
    if (p === '/api/scryfall') {
      if (req.method === 'GET') return json(res, 200, { count: db.size, ...db.meta, importing: isImporting() });
      if (req.method === 'POST') { // updating card data is host-only
        if (!who.host) throw new HttpError(403, 'Only the host can update card data');
        refreshCards({ force: !!url.searchParams.get('force') }).catch((e) => console.error('Scryfall import failed:', e.message));
        return json(res, 202, { importing: true });
      }
    }
    throw new HttpError(404, 'Not found');
  }
  
  
}
