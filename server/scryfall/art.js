// Card art cache: every client fetches art from the host, which fetches it from Scryfall once.
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { paths, HEADERS } from './index.js';

const inflight = new Map();
const ID_RE = /^[0-9a-f-]{36}$/;

// /art/<oracleId>.jpg (front) or /art/<oracleId>-1.jpg (back face),
// or /art/<oracleId>-card.jpg (a dungeon's whole printed card: its map) -> file path on disk, fetching it if needed
export async function cachedArt(dataDir, db, name, fetchFn = fetch) {
  const m = /^([0-9a-f-]{36})(?:-(\d|card))?\.jpg$/.exec(name);
  if (!m || !ID_RE.test(m[1])) return null;
  const card = db.get(m[1]);
  if (!card) return null;
  const whole = m[2] === 'card';
  if (whole && !/^Dungeon\b/.test(card.type || '')) return null;
  const face = m[2] != null && !whole ? Number(m[2]) : null;
  let url = face != null ? card.faces?.[face]?.art : (card.art || card.faces?.[0]?.art);
  if (whole && url) url = url.replace('/art_crop/', '/large/');
  if (!url || !/^https:\/\/cards\.scryfall\.io\//.test(url)) return null;
  const dir = paths(dataDir).artDir;
  const file = path.join(dir, name);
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

// Set icons: /seticons/<set>.svg, fetched once from Scryfall's SVG host and cached in data/art/sets.
export async function cachedSetIcon(dataDir, name, fetchFn = fetch) {
  const m = /^([a-z0-9]{2,6})\.svg$/.exec(name);
  if (!m) return null;
  const dir = path.join(dataDir, 'art', 'sets');
  const file = path.join(dir, name);
  const missing = `${file}.missing`;
  if (fs.existsSync(file)) return file;
  if (fs.existsSync(missing)) return null;
  if (!inflight.has(file)) {
    inflight.set(file, (async () => {
      const res = await fetchFn(`https://svgs.scryfall.io/sets/${m[1]}.svg`, { headers: { ...HEADERS, Accept: 'image/svg+xml' } });
      fs.mkdirSync(dir, { recursive: true });
      if (res.status === 404) { fs.writeFileSync(missing, ''); return; }
      if (!res.ok) throw new Error(`set icon ${m[1]}: HTTP ${res.status}`);
      const svg = await res.text();
      // set icons are drawn as CSS masks, but strip anything active anyway
      fs.writeFileSync(file, svg.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/\son\w+="[^"]*"/gi, ''));
    })().finally(() => inflight.delete(file)));
  }
  await inflight.get(file);
  return fs.existsSync(file) ? file : null;
}
