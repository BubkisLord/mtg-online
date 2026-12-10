// Preconstructed decks from MTGJSON's AllDeckFiles download (one JSON file per deck), converted to our
// deck format and saved to the shared library under data/decks/precon-*.json.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { saveDeck, readDeck, deleteDeck, slugify } from '../decks-store.js';
import { cleanDeck } from '../decks/format.js';

export const ALL_DECK_FILES = 'https://mtgjson.com/api/v5/AllDeckFiles.tar.gz';

// One MTGJSON deck file -> { deck, unknown: [names] }. db: { get(id), named(name) }. Pure.
export function convertMtgjsonDeck(json, db) {
  const d = json?.data ?? json;
  if (!d?.name || !Array.isArray(d.mainBoard)) throw new Error('not an MTGJSON deck file');
  const unknown = new Set();
  const conv = (list = []) => {
    const out = new Map();
    for (const c of list) {
      const card = (c.identifiers?.scryfallOracleId && db.get(c.identifiers.scryfallOracleId)) || db.named(c.name) || (c.faceName && db.named(c.faceName));
      if (!card) { unknown.add(c.name); continue; }
      const e = out.get(card.id) || { card: card.id, qty: 0, name: card.name };
      e.qty += c.count || 1;
      out.set(card.id, e);
    }
    return [...out.values()];
  };
  const commanders = conv(d.commander);
  const isCommander = commanders.length > 0 && /commander/i.test(d.type || 'Commander Deck');
  const main = conv(d.mainBoard);
  const sideboard = isCommander ? [] : conv(d.sideBoard);
  const identity = new Set();
  for (const e of [...commanders, ...main]) for (const x of db.get(e.card)?.identity || []) identity.add(x);
  const deck = cleanDeck({
    name: d.name.slice(0, 60),
    owner: 'library',
    format: isCommander ? 'commander' : 'constructed',
    commander: isCommander ? commanders[0].card : null,
    partner: isCommander ? commanders[1]?.card ?? null : null,
    // a non-Commander precon that lists a "commander" (e.g. a face card): keep it in the main deck
    main: isCommander ? main : [...commanders, ...main],
    sideboard,
    tags: ['precon', slugify(d.type || 'deck'), `set-${String(d.code || '').toLowerCase()}`, ...(identity.size ? [[...'WUBRG'].filter((c) => identity.has(c)).join('').toLowerCase()] : ['colorless'])],
    source: 'imported',
    meta: { set: d.code, releaseDate: d.releaseDate, type: d.type },
  });
  return { deck, unknown: [...unknown] };
}

export const preconId = (d) => `precon-${slugify(d.meta?.set || 'x', 8)}-${slugify(d.name, 48)}`.slice(0, 64).replace(/-$/, '');

export async function downloadAllDeckFiles(dest, fetchFn = fetch) {
  const res = await fetchFn(ALL_DECK_FILES, { headers: { 'User-Agent': 'MTGOnlineTable/0.1 (private hobby table)' } });
  if (!res.ok) throw new Error(`${ALL_DECK_FILES}: HTTP ${res.status}`);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  await pipeline(Readable.fromWeb(res.body), fs.createWriteStream(dest));
  return dest;
}

// List the deck JSON files in a folder (recursively), or in a .tar.gz unpacked to a temp folder.
export function deckFiles(src) {
  let root = src;
  if (/\.tar\.gz$|\.tgz$/.test(src)) {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'mtgjson-decks-'));
    execFileSync('tar', ['-xzf', path.resolve(src), '-C', root]);
  }
  const out = [];
  const walk = (d) => { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, f.name); if (f.isDirectory()) walk(p); else if (f.name.endsWith('.json')) out.push(p); } };
  walk(root);
  return { root, files: out, temp: root !== src };
}

// A deck worth a seat: a full Commander deck, or 60+ cards for the other modes (Secret Lair drops,
// welcome decks and the like are left out unless `all` is set).
const NOT_DECKS = /bundle land pack|dandan deck|redemption/i; // sold as a "deck" but not one you bring to a table

export function isPlayable(deck) {
  if (NOT_DECKS.test(deck.meta?.type || '')) return false;
  const n = deck.main.reduce((s, e) => s + e.qty, 0) + (deck.commander ? 1 : 0) + (deck.partner ? 1 : 0);
  return deck.format === 'commander' ? n >= 99 : n >= 60;
}
// foil / collector's editions repeat a list: compare by the cards themselves
const signature = (d) => [d.commander || '', ...d.main.map((e) => `${e.card}:${e.qty}`).sort()].join('|');

// A pick list: one deck per line as "SET | Deck name" (e.g. "LTC | Riders of Rohan"); # starts a comment.
export function parsePicks(text) {
  return String(text).split('\n').map((l) => l.replace(/#.*/, '').trim()).filter(Boolean).map((l) => {
    const m = /^([A-Za-z0-9]{2,6})\s*\|\s*(.+)$/.exec(l);
    if (!m) throw new Error(`pick list: "${l}" is not "SET | Deck name"`);
    return { set: m[1].toUpperCase(), name: m[2].trim() };
  });
}
const pickKey = (set, name) => `${String(set).toUpperCase()}|${String(name).toLowerCase()}`;

// Import up to `limit` playable decks, newest release first; or, with `picks`, exactly those decks
// (no limit; picks not found are listed in report.missing). Returns a report.
export function importPrecons({ src, db, limit = 50, force = false, types = null, all = false, picks = null, log = console.log }) {
  const wanted = picks && new Set(picks.map((p) => pickKey(p.set, p.name)));
  if (wanted) limit = Infinity;
  const { root, files, temp } = deckFiles(src);
  try {
    const decks = [];
    for (const f of files) {
      try {
        const json = JSON.parse(fs.readFileSync(f, 'utf8'));
        const d = json.data ?? json;
        if (types && !types.some((t) => (d.type || '').toLowerCase().includes(t))) continue;
        if (wanted && !wanted.has(pickKey(d.code, d.name))) continue;
        decks.push({ f, json, date: d.releaseDate || '' });
      } catch (e) { log(`skip ${path.basename(f)}: ${e.message}`); }
    }
    decks.sort((a, b) => b.date.localeCompare(a.date) || a.f.localeCompare(b.f));
    const report = { imported: [], skipped: [], unplayable: 0, duplicates: 0, failed: [], unknown: {}, missing: [] };
    if (wanted) {
      const found = new Set(decks.map(({ json }) => { const d = json.data ?? json; return pickKey(d.code, d.name); }));
      report.missing = picks.filter((p) => !found.has(pickKey(p.set, p.name))).map((p) => `${p.set} | ${p.name}`);
    }
    const seen = new Set();
    for (const { f, json } of decks) {
      if (report.imported.length + report.skipped.length >= limit) break;
      try {
        const { deck, unknown } = convertMtgjsonDeck(json, db);
        if (!all && !isPlayable(deck)) { report.unplayable++; continue; }
        const sig = signature(deck);
        if (seen.has(sig)) { report.duplicates++; continue; }
        seen.add(sig);
        const id = preconId(deck);
        if (readDeck(id) && !force) { report.skipped.push(id); continue; }
        if (readDeck(id)) deleteDeck(id);
        saveDeck(deck, { id, create: true });
        report.imported.push(id);
        if (unknown.length) report.unknown[id] = unknown;
      } catch (e) { report.failed.push({ file: path.basename(f), error: e.message }); }
    }
    return report;
  } finally { if (temp) fs.rmSync(root, { recursive: true, force: true }); }
}
