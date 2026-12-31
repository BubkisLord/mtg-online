// /api/sets: the card editor's side of the server (public/editor.js; the files: sets-store.js). A player sees
// their own sets, their friends' and the library's; only a set's owner changes it (the host, for one written by hand with no owner).
//   GET    /api/sets                    { sets: [{ …set, cards: how many, mine }], problems }
//   POST   /api/sets                    { name, accent } -> the new set
//   GET    /api/sets/<id>               the set, its cards as written and `view`: each as the table draws it
//   PUT    /api/sets/<id>               { name?, accent?, keywords? }      DELETE: the set and its pictures
//   PUT    /api/sets/<id>/icon          { builtIn } or { svg } or {} for none
//   POST   /api/sets/<id>/preview       { card, id? } -> { card, lines: [{ text, auto, read? }], hints (power-hints.js), error }: nothing saved
//   POST   /api/sets/<id>/cards         { card } -> the set, and `saved`: the new card's id
//   PUT    /api/sets/<id>/cards/<card>  { card }                           DELETE: the card
//   PUT    /api/sets/<id>/art/<card>    the picture itself                 DELETE: no art
import { DATA_DIR } from './config.js';
import { rateLimiter } from './auth.js';
import { publicCard, normName } from './scryfall/cards.js';
import { powerHints } from './cards/power-hints.js';
import { KEYWORD_LINE, MANA_LINE, stripReminder } from './cards/drafter.js';
import { listDeckObjects } from './decks-store.js';
import { SetError, MAX_UPLOAD, SET_ID, readSet, cleanCard, compactCustom, readKeywords, knownKeywords, createSet, updateSet, deleteSet, saveCard, deleteCard, saveArt, saveIcon } from './sets-store.js';

const uploads = rateLimiter(30, 60000);
const dataDir = () => process.env.MTG_DATA || DATA_DIR;

// The rules text line by line, and whether the table runs each by itself. auto: true, false, or null where only the card as a whole is known.
export function ruleLines(card, words = [], known = new Map()) {
  const { status, scripting } = publicCard(card);
  const plain = (s) => stripReminder(String(s)).replaceAll(card.name, '~').replace(/\bthis (?:creature|artifact|enchantment|land|spell|card|permanent|vehicle|aura|equipment)\b/gi, '~').replace(/[.\s]+$/, '').toLowerCase();
  const byHand = (scripting.manual || []).map(plain);
  // keywords and mana abilities run on any card, even one whose other lines the table can't read (status 'manual')
  const own = (text) => KEYWORD_LINE(text) || MANA_LINE(text);
  const auto = (text) => { const t = plain(text); return status === 'full' || !t || own(text) ? true : status === 'manual' ? false : !byHand.length ? null : !byHand.some((m) => m.includes(t) || t.includes(m)); };
  return readKeywords(card.printed ?? card.text, words, known, card.type).filter(([text]) => text).map(([text, read]) => {
    const each = read.split('\n').map(auto);
    return { text, auto: each.includes(false) ? false : each.includes(null) ? null : true, ...(read !== text && { read }) };
  });
}

// The decks that use a card, or any card of a set ("my-set/")
const decksUsing = (ref) => listDeckObjects().filter((d) => [d.commander, d.partner, ...d.main.map((e) => e.card), ...d.sideboard.map((e) => e.card)].some((r) => r && (ref.endsWith('/') ? r.startsWith(ref) : r === ref))).map((d) => d.name);

export function readRaw(req, limit, HttpError) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', (c) => { size += c.length; if (size > limit) { reject(new HttpError(413, 'A picture can be 5 MB at most')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

export const MAX_SETS = 20; // per player
export function makeSetsApi({ getDb, reloadSets, sees = () => true, json, readBody, HttpError }) {
  let known = { db: null, map: null };
  const keywords = (db) => { if (known.db !== db) known = { db, map: knownKeywords(db.real) }; return known.map; };
  const canEdit = (set, who) => !!who.player && (set.owner ? set.owner === who.player.id : !!who.host);
  const full = (set, who, extra = {}) => ({ ...set, mine: canEdit(set, who), view: set.cards.map((c) => publicCard(compactCustom(set, c, keywords(getDb())))), problems: getDb().setProblems.filter((p) => p.set === set.id).map((p) => p.text), ...extra });
  const changed = (res, code, set, who, extra) => { reloadSets(); return json(res, code, full(set, who, extra)); };
  // Its name must be its own: scripts, deck lists and search go by name.
  const nameFree = (db, name, ref) => {
    const c = db.byName.get(normName(name));
    if (c && !c.token && c.id !== ref) throw new SetError(c.custom ? `${c.setName} already has a card named ${c.name}` : `${c.name} is a real card: give yours another name`);
  };
  const unused = (ref, what) => {
    const decks = decksUsing(ref);
    if (decks.length) throw new HttpError(409, `${what} is in ${decks.slice(0, 3).join(', ')}${decks.length > 3 ? ` and ${decks.length - 3} more decks` : ''}. Take it out first.`);
  };

  async function handle(req, res, url, who) {
    const db = getDb(), at = { dataDir: dataDir() };
    const [id, part, cardId, more] = url.pathname.slice('/api/sets'.length).replace(/^\//, '').split('/').map(decodeURIComponent);
    const { method } = req;
    if (!id) {
      if (method === 'GET') return json(res, 200, { sets: db.sets.filter((s) => sees(who, s.owner)).map(({ cards, ...s }) => ({ ...s, cards: cards.length, mine: canEdit({ ...s }, who) })), problems: db.setProblems.filter((p) => { const s = db.sets.find((x) => x.id === p.set); return s ? sees(who, s.owner) : who.host; }) });
      if (method !== 'POST') throw new HttpError(405, 'Method not allowed');
      if (!who.player) throw new HttpError(403, 'Log in as a player to make cards');
      if (db.sets.filter((s) => s.owner === who.player.id).length >= MAX_SETS) throw new HttpError(400, `You have ${MAX_SETS} sets, as many as one player can: delete one first`);
      const codes = new Set(db.real.map((c) => c.set));
      return changed(res, 201, createSet((await readBody(req)) || {}, { ...at, owner: who.player.id, realCode: (x) => codes.has(x) }), who);
    }
    const set = SET_ID.test(id) ? readSet(id, at.dataDir)?.set : null;
    if (!set || more !== undefined || !(sees(who, set.owner) || who.host)) throw new HttpError(404, 'No such set');
    if (method === 'GET' && !part) return json(res, 200, full(set, who));
    if (!canEdit(set, who)) throw new HttpError(403, 'Only the set’s owner can change it');
    if (!part) {
      if (method === 'PUT') return changed(res, 200, updateSet(id, (await readBody(req)) || {}, at), who);
      if (method === 'DELETE') { unused(`${id}/`, set.name); deleteSet(id, at); reloadSets(); return json(res, 200, { ok: true }); }
    }
    if (part === 'icon' && method === 'PUT') return changed(res, 200, saveIcon(id, (await readBody(req)) || {}, at), who);
    if (part === 'preview' && method === 'POST') {
      const body = await readBody(req);
      try {
        const was = set.cards.find((c) => c.id === body?.id);
        const card = cleanCard({ ...body?.card, id: was?.id || 'new', art: was?.art });
        const view = compactCustom(set, card, keywords(db));
        let error = null;
        try { nameFree(db, card.name, `${id}/${was?.id}`); } catch (e) { error = e.message; }
        return json(res, 200, { card: publicCard(view), lines: ruleLines(view, set.keywords, keywords(db)), hints: powerHints(view, db), error });
      } catch (e) { if (e instanceof SetError) return json(res, 200, { card: null, lines: [], error: e.message }); throw e; }
    }
    if (part === 'cards') {
      if (cardId && !set.cards.some((c) => c.id === cardId)) throw new HttpError(404, 'No such card');
      if (method === 'DELETE' && cardId) { unused(`${id}/${cardId}`, 'That card'); return changed(res, 200, deleteCard(id, cardId, at), who); }
      if (cardId ? method === 'PUT' : method === 'POST') {
        const raw = (await readBody(req))?.card;
        nameFree(db, raw?.name, `${id}/${cardId}`);
        const r = saveCard(id, raw, { id: cardId || null, ...at });
        return changed(res, cardId ? 200 : 201, r.set, who, { saved: r.card.id });
      }
    }
    if (part === 'art' && cardId && (method === 'PUT' || method === 'DELETE')) {
      if (method === 'PUT' && !uploads.allow(who.player.id)) throw new HttpError(429, 'That’s a lot of pictures: wait a minute');
      const r = await saveArt(id, cardId, method === 'PUT' ? await readRaw(req, MAX_UPLOAD, HttpError) : null, at);
      return changed(res, 200, r.set, who, { saved: cardId });
    }
    throw new HttpError(405, 'Method not allowed');
  }
  return async (req, res, url, who) => {
    try { return await handle(req, res, url, who); } catch (e) { throw e instanceof SetError ? new HttpError(400, e.message) : e; }
  };
}
