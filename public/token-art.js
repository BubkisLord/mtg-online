// Art for tokens. A token made by a card's script or the sandbox token tool usually has no card ref,
// so no art of its own: we look up a real token printing in the card index by exact name (preferring
// the same P/T, colours and type) and lend it that printing's art. The table draws synchronously, so
// lookups are cached here and a listener hears when one lands (the table then redraws).
//
//   findTokenCard(card)      -> Promise<printing | null>
//   withTokenArt(card)       -> Promise<card>   art lent, for previews (async)
//   tokenWithArtNow(card)    -> card            art lent if already known; else starts a lookup
//   onTokenArt(fn)           -> unsubscribe     fn() after a lookup finds art
//   setTokenArtFetch(fn)     tests: the fetch used for /api/cards

export const isTokenCard = (c) => !!(c && (c.token || c.isToken || c.layout === 'token' || /\bToken\b/.test(c.type || c.types || '')));
export const hasArt = (c) => !!(c && (c.art || c.customArt || c.faces?.some((f) => f.art)));

const RETRY_MS = 60000;                    // a miss (or a failed fetch) is tried again after this
const found = new Map();                   // key -> printing | null
const pending = new Map();                 // key -> Promise<printing | null>
const listeners = new Set();
let fetchFn = typeof location !== 'undefined' && typeof fetch === 'function' ? (url) => fetch(url, { credentials: 'same-origin' }) : null;

export function setTokenArtFetch(fn) { fetchFn = fn; found.clear(); pending.clear(); }
export function onTokenArt(fn) { listeners.add(fn); return () => listeners.delete(fn); }

const sameSet = (a = [], b = []) => a.length === b.length && a.every((x) => b.includes(x));
const bareType = (t) => String(t || '').replace(/\bToken\s*/g, '').trim().toLowerCase();
function keyOf(card) {
  const name = String(card?.name || '').trim();
  if (!name || name.length > 60) return null;
  const pt = card.pt ? card.pt.map(String).join('/') : '';
  return `${name.toLowerCase()}|${pt}|${(card.colors || []).join('')}|${bareType(card.type || card.types)}`;
}

// The best printing in a search result for this token, or null.
export function pickTokenPrinting(card, results) {
  const want = String(card.name || '').trim().toLowerCase();
  const pt = card.pt ? card.pt.map(String).join('/') : '';
  const colors = card.colors || [];
  const type = bareType(card.type || card.types);
  let best = null, bestScore = -1;
  for (const c of results || []) {
    if (String(c?.name).toLowerCase() !== want || !(c.art || c.faces?.[0]?.art)) continue;
    const score = (pt && c.pt?.join('/') === pt ? 4 : 0) + (sameSet(c.colors || [], colors) ? 3 : 0) + (type && bareType(c.type) === type ? 2 : 0);
    if (score > bestScore) { best = c; bestScore = score; }
  }
  return best;
}

export function findTokenCard(card) {
  const key = keyOf(card);
  if (!key || !fetchFn) return Promise.resolve(null);
  if (found.has(key)) return Promise.resolve(found.get(key));
  if (!pending.has(key)) {
    const q = `is:token ${String(card.name).trim().replace(/[^\p{L}\p{N}' ]+/gu, ' ')}`;
    pending.set(key, Promise.resolve()
      .then(() => fetchFn(`/api/cards?q=${encodeURIComponent(q)}&limit=80`))
      .then((r) => (r?.ok ? r.json() : null)).catch(() => null)
      .then((res) => {
        const best = pickTokenPrinting(card, res?.cards);
        found.set(key, best);
        pending.delete(key);
        if (!best) setTimeout(() => { if (found.get(key) === null) found.delete(key); }, RETRY_MS).unref?.();
        else for (const fn of [...listeners]) { try { fn(best); } catch (e) { console.error(e); } }
        return best;
      }));
  }
  return pending.get(key);
}

// The token with the printing's art lent to it. Its own id, name, text and P/T stay: only the picture
// (artId), and the set and artist when it has none, come from the printing.
export function lendArt(card, t) {
  if (!t) return card;
  const art = t.art || t.faces?.[0]?.art;
  return { ...card, art, artId: t.id, set: card.set || t.set, setName: card.setName || t.setName, rarity: card.rarity || t.rarity, artist: card.artist || t.artist, token: true };
}

export function tokenWithArtNow(card) {
  if (!isTokenCard(card) || hasArt(card)) return card;
  const key = keyOf(card);
  if (!key) return card;
  if (found.has(key)) return lendArt(card, found.get(key));
  findTokenCard(card);
  return card;
}

export async function withTokenArt(card) {
  if (!isTokenCard(card) || hasArt(card)) return card;
  return lendArt(card, await findTokenCard(card));
}
