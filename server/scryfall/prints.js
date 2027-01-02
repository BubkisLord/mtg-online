// Card art variations: every printing of a card with its own art (Scryfall's unique=art search), cached
// for a month in data/scryfall/prints/<oracleId>.json, and each printing's art cached on disk the first
// time a client asks for it (/art/p/<oracleId>/<printId>.jpg, or -<face>.jpg for a back face).
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { API, HEADERS } from './index.js';

const ID_RE = /^[0-9a-f-]{36}$/;
const MAX_AGE = 30 * 864e5;
const MAX_PAGES = 4; // 175 a page: plenty for any card
const inflight = new Map();
const dirOf = (dataDir) => path.join(dataDir, 'scryfall', 'prints');
const artDirOf = (dataDir) => path.join(dataDir, 'art', 'prints');

// The frame a printing uses, for the art picker's label and the table's full-art frame.
export function frameStyleOf(c) {
  const fx = c.frame_effects || [];
  if (c.border_color === 'borderless') return 'borderless';
  if (c.full_art) return 'fullart';
  if (fx.includes('showcase')) return 'showcase';
  if (fx.includes('extendedart')) return 'extended';
  if (fx.includes('etched')) return 'etched';
  if (c.frame === '1993' || c.frame === '1997') return 'retro';
  return 'normal';
}

// One Scryfall printing -> what the picker needs. Pure.
export function compactPrint(c) {
  const faces = Array.isArray(c.card_faces) && c.card_faces.every((f) => f.image_uris) ? c.card_faces.map((f) => f.image_uris.art_crop || null) : null;
  const art = c.image_uris?.art_crop || faces?.[0] || null;
  if (!art) return null;
  return {
    id: c.id, set: c.set, setName: c.set_name, number: c.collector_number, released: c.released_at, artist: c.artist || null,
    style: frameStyleOf(c), ...(c.promo && { promo: true }), ...(c.digital && { digital: true }),
    art, ...(faces && { faces }), image: c.image_uris?.small || c.card_faces?.[0]?.image_uris?.small || null,
  };
}

// Every printing with distinct art, newest first. Custom cards (not on Scryfall) have none.
export async function printsOf(dataDir, oracleId, { fetchFn = fetch, now = Date.now() } = {}) {
  if (!ID_RE.test(oracleId || '')) return [];
  const file = path.join(dirOf(dataDir), `${oracleId}.json`);
  try {
    if (now - fs.statSync(file).mtimeMs < MAX_AGE) return JSON.parse(fs.readFileSync(file, 'utf8')).prints;
  } catch { /* not cached yet */ }
  if (!inflight.has(file)) {
    inflight.set(file, (async () => {
      const out = [];
      let url = `${API}/cards/search?q=${encodeURIComponent(`oracleid:${oracleId} include:extras`)}&unique=art&order=released&dir=desc`;
      for (let page = 0; url && page < MAX_PAGES; page++) {
        const res = await fetchFn(url, { headers: HEADERS });
        if (res.status === 404) break; // nothing printed (a custom card)
        if (!res.ok) throw new Error(`prints ${oracleId}: HTTP ${res.status}`);
        const body = await res.json();
        for (const c of body.data || []) { if (c.layout === 'art_series') continue; const p = compactPrint(c); if (p) out.push(p); }
        url = body.has_more ? body.next_page : null;
      }
      fs.mkdirSync(dirOf(dataDir), { recursive: true });
      fs.writeFileSync(file, JSON.stringify({ schema: 1, oracleId, prints: out }));
      return out;
    })().finally(() => inflight.delete(file)));
  }
  return inflight.get(file);
}

// The frame style of a chosen printing, from the cached list only (never fetches): for the table, which
// draws borderless and full-art printings with the art across the whole card. Memoised per card.
const styles = new Map();
export function cachedPrintStyle(dataDir, oracleId, printId) {
  if (!ID_RE.test(oracleId || '') || !ID_RE.test(printId || '')) return null;
  let m = styles.get(oracleId);
  if (!m) {
    try { m = new Map(JSON.parse(fs.readFileSync(path.join(dirOf(dataDir), `${oracleId}.json`), 'utf8')).prints.map((p) => [p.id, p.style])); }
    catch { return null; } // not cached yet: the normal frame until it is
    styles.set(oracleId, m);
  }
  return m.get(printId) || null;
}

// /art/p/<oracleId>/<printId>[-face].jpg -> file on disk, fetched once. Only printings in the card's own
// cached list are served, so the URL can't be turned into a fetch of anything else.
export async function cachedPrintArt(dataDir, name, { fetchFn = fetch } = {}) {
  const m = /^([0-9a-f-]{36})\/([0-9a-f-]{36})(?:-(\d))?(?:(-full)\.png|(-large)?\.jpg)$/.exec(name);
  if (!m) return null;
  const [, oracleId, printId, face, full, large] = m;
  const print = (await printsOf(dataDir, oracleId, { fetchFn })).find((p) => p.id === printId);
  let url = face != null ? print?.faces?.[Number(face)] : print?.art;
  // -full.png: the whole printed card (Scryfall's PNG, 745×1040, the sharpest it has), for borderless and full-art printings
  if (full && url) url = url.replace('/art_crop/', '/png/').replace(/\.jpg(\?|$)/, '.png$1');
  if (large && url) url = url.replace('/art_crop/', '/large/'); // the same as a JPEG (672×936), a tenth of the size: for anything smaller than a preview
  if (!url || !/^https:\/\/cards\.scryfall\.io\//.test(url)) return null;
  const dir = artDirOf(dataDir);
  const file = path.join(dir, `${printId}${face != null ? `-${face}` : ''}${full ? '-full.png' : large ? '-large.jpg' : '.jpg'}`);
  if (fs.existsSync(file)) return file;
  if (!inflight.has(file)) {
    inflight.set(file, (async () => {
      const res = await fetchFn(url, { headers: { ...HEADERS, Accept: 'image/*' } });
      if (!res.ok) throw new Error(`art ${url}: HTTP ${res.status}`);
      fs.mkdirSync(dir, { recursive: true });
      const tmp = `${file}.${process.pid}.tmp`;
      await pipeline(Readable.fromWeb(res.body), fs.createWriteStream(tmp));
      fs.renameSync(tmp, file);
    })().finally(() => inflight.delete(file)));
  }
  await inflight.get(file);
  return file;
}
