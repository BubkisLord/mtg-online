// Scryfall card data: the only code that reads Scryfall's formats. Downloads the Oracle Cards bulk file
// (one entry per card), reduces it to a compact index in data/scryfall/index.json, and caches the mana
// symbol SVGs in data/art/symbols. Card art is fetched on demand and cached in data/art/cards (art.js).
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import zlib from 'node:zlib';
import readline from 'node:readline';

export const API = 'https://api.scryfall.com';
// Scryfall asks every client for a User-Agent and an Accept header.
export const HEADERS = { 'User-Agent': 'MTGOnlineTable/0.1 (private hobby table)', Accept: 'application/json;q=0.9,*/*;q=0.8' };
export const INDEX_SCHEMA = 2; // 2: with each card's rank. An older index is rebuilt at the next start
export const REFRESH_MS = 7 * 864e5; // weekly

const FORMATS = ['standard', 'pioneer', 'modern', 'legacy', 'vintage', 'commander', 'pauper'];
const SKIP_LAYOUTS = new Set(['art_series']);

export const paths = (dataDir) => ({
  dir: path.join(dataDir, 'scryfall'),
  bulk: path.join(dataDir, 'scryfall', 'oracle-cards.json'), // extension follows what Scryfall serves
  index: path.join(dataDir, 'scryfall', 'index.json'),
  symbols: path.join(dataDir, 'scryfall', 'symbols.json'),
  symbolDir: path.join(dataDir, 'art', 'symbols'),
  artDir: path.join(dataDir, 'art', 'cards'),
});

const pt = (o) => (o.power != null || o.toughness != null ? [o.power ?? '', o.toughness ?? ''] : null);
const strip = (o) => { for (const k of Object.keys(o)) if (o[k] == null || (Array.isArray(o[k]) && !o[k].length) || o[k] === '') delete o[k]; return o; };

// One Scryfall card -> our compact card. Pure.
export function compactCard(c) {
  const faces = Array.isArray(c.card_faces) ? c.card_faces.map((f) => strip({
    name: f.name, cost: f.mana_cost, type: f.type_line, text: f.oracle_text, flavor: f.flavor_text,
    pt: pt(f), loyalty: f.loyalty, defense: f.defense, colors: f.colors,
    art: f.image_uris?.art_crop, image: f.image_uris?.normal,
  })) : null;
  const legal = FORMATS.filter((f) => c.legalities?.[f] === 'legal' || c.legalities?.[f] === 'restricted');
  return strip({
    id: c.oracle_id || c.card_faces?.[0]?.oracle_id,
    name: c.name,
    cost: c.mana_cost ?? faces?.[0]?.cost,
    mv: c.cmc ?? 0,
    colors: c.colors ?? [...new Set((faces || []).flatMap((f) => f.colors || []))],
    identity: c.color_identity,
    type: c.type_line ?? faces?.map((f) => f.type).join(' // '),
    text: c.oracle_text,
    flavor: c.flavor_text,
    pt: pt(c), loyalty: c.loyalty, defense: c.defense,
    keywords: c.keywords,
    produces: c.produced_mana,
    layout: c.layout,
    token: c.layout === 'token' || c.layout === 'double_faced_token' || c.layout === 'emblem' || undefined,
    legal,
    rank: c.edhrec_rank, // how often Commander decks run it, 1 = the most: the deck generator's idea of a good card
    restricted: FORMATS.filter((f) => c.legalities?.[f] === 'restricted'),
    set: c.set, setName: c.set_name, rarity: c.rarity, artist: c.artist,
    art: c.image_uris?.art_crop, image: c.image_uris?.normal,
    faces,
    related: (c.all_parts || []).filter((p) => p.oracle_id !== c.oracle_id && p.component !== 'combo_piece')
      .map((p) => ({ name: p.name, component: p.component, scryfallId: p.id })),
  });
}

export function buildIndex(cards, meta = {}) {
  const out = [];
  for (const c of cards) {
    if (SKIP_LAYOUTS.has(c.layout) || !(c.oracle_id || c.card_faces?.[0]?.oracle_id)) continue;
    out.push(compactCard(c));
  }
  out.sort((a, b) => a.name.localeCompare(b.name));
  return { schema: INDEX_SCHEMA, builtAt: new Date().toISOString(), source: meta, count: out.length, cards: out };
}

// "{W/U}" -> "WU", "{T}" -> "T", "{1/2}" -> "1-2": a safe file name for a symbol
export const symbolFile = (sym) => `${sym.replace(/[{}]/g, '').replace(/\//g, '').replace(/[^A-Za-z0-9½∞-]/g, '_') || 'blank'}.svg`;

async function getJson(fetchFn, url) {
  const res = await fetchFn(url, { headers: HEADERS });
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return res.json();
}

async function download(fetchFn, url, file) {
  const res = await fetchFn(url, { headers: { ...HEADERS, Accept: '*/*' } });
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  await pipeline(Readable.fromWeb(res.body), fs.createWriteStream(tmp));
  fs.renameSync(tmp, file);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Download (if newer) and index Oracle Cards, then cache the symbol SVGs.
export async function importScryfall({ dataDir, fetchFn = fetch, log = console.log, force = false } = {}) {
  const P = paths(dataDir);
  fs.mkdirSync(P.dir, { recursive: true });
  const meta = await getJson(fetchFn, `${API}/bulk-data/oracle-cards`);
  let current = null;
  try { current = JSON.parse(fs.readFileSync(P.index, 'utf8')); current = current.schema === INDEX_SCHEMA ? current.source : null; } catch { /* none yet */ }
  if (!force && current?.updatedAt === meta.updated_at && fs.existsSync(P.index)) {
    log(`Scryfall: index already matches ${meta.updated_at}`);
    touch(P.index);
  } else {
    // Scryfall has served this as one JSON array (download_uri) and as gzipped JSON Lines (jsonl_download_uri)
    const uri = meta.jsonl_download_uri || meta.download_uri;
    if (!uri) throw new Error('Scryfall bulk-data response has no download link (the format may have changed)');
    const bulk = P.bulk.replace(/\.json$/, uri.endsWith('.jsonl.gz') ? '.jsonl.gz' : uri.endsWith('.gz') ? '.json.gz' : '.json');
    const size = meta.compressed_size ?? meta.size;
    log(`Scryfall: downloading Oracle Cards (${size ? `${(size / 1048576).toFixed(0)} MB, ` : ''}updated ${meta.updated_at})…`);
    await download(fetchFn, uri, bulk);
    log('Scryfall: building the index…');
    const cards = await readBulk(bulk);
    const index = buildIndex(cards, { updatedAt: meta.updated_at, uri });
    writeJson(P.index, index);
    log(`Scryfall: indexed ${index.count} cards`);
  }
  await importSymbols({ dataDir, fetchFn, log });
}

export async function importSymbols({ dataDir, fetchFn = fetch, log = console.log }) {
  const P = paths(dataDir);
  const list = await getJson(fetchFn, `${API}/symbology`);
  fs.mkdirSync(P.symbolDir, { recursive: true });
  const map = {};
  let fetched = 0, out = false;
  for (const s of list.data || []) {
    if (!s.svg_uri) continue;
    const file = symbolFile(s.symbol);
    map[s.symbol] = { file, english: s.english, colors: s.colors, mv: s.mana_value ?? s.cmc ?? 0, hybrid: !!s.hybrid, phyrexian: !!s.phyrexian };
    const full = path.join(P.symbolDir, file);
    if (fs.existsSync(full)) continue;
    if (out) continue;
    // the pictures come from another host: without it the cards still work (letters in plain discs), and the next run tries again
    try { await download(fetchFn, s.svg_uri, full); } catch (e) { out = !/: HTTP \d+$/.test(e.message); log(`Scryfall: the mana symbol ${s.symbol} could not be fetched (${e.message})${out ? ', nor will the rest be tried now' : ''}`); await sleep(60); continue; }
    fetched++;
    await sleep(60); // stay well under Scryfall's rate limit
  }
  writeJson(P.symbols, { schema: 1, symbols: map });
  log(`Scryfall: ${Object.keys(map).length} symbols, ${fetched} new`);
}

// The bulk file as an array of card objects: a JSON array or JSON Lines, optionally gzipped.
export async function readBulk(file) {
  let input = fs.createReadStream(file);
  if (file.endsWith('.gz')) input = input.pipe(zlib.createGunzip());
  if (/\.jsonl(\.gz)?$/.test(file)) {
    const cards = [];
    for await (const line of readline.createInterface({ input, crlfDelay: Infinity })) if (line.trim()) cards.push(JSON.parse(line));
    return cards;
  }
  const chunks = [];
  for await (const c of input) chunks.push(c);
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

function writeJson(file, obj) {
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(obj));
  fs.renameSync(tmp, file);
}
function touch(file) { const t = new Date(); try { fs.utimesSync(file, t, t); } catch { /* ignore */ } }

// Whether the server should import again: the index is missing, old or in an older format, or mana symbols
// are missing (an import cut short before symbols.json, or their pictures' host out of reach).
export function needsImport(dataDir, schema) {
  if (indexAge(dataDir) >= REFRESH_MS || schema !== INDEX_SCHEMA) return true;
  const P = paths(dataDir);
  try { return Object.values(JSON.parse(fs.readFileSync(P.symbols, 'utf8')).symbols).some((s) => !fs.existsSync(path.join(P.symbolDir, s.file))); } catch { return true; }
}

export function indexAge(dataDir) {
  try { return Date.now() - fs.statSync(paths(dataDir).index).mtimeMs; } catch { return Infinity; }
}
