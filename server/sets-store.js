// Custom sets: data/sets/<set-id>/set.json with its art beside it (DESIGN.md "Saved data"). Each card
// becomes a compact card like Scryfall's (scryfall/index.js), with the ref "set-id/card-id", so search,
// decks, the drafter and the table treat it as any other card. A set or card that can't be read is left
// out and named in `problems`; it never stops the server.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DATA_DIR } from './config.js';
import { parseCost } from './game/mana.js';

export const SET_SCHEMA = 1;
export class SetError extends Error {}
export const setsDir = (dataDir = process.env.MTG_DATA || DATA_DIR) => path.join(dataDir, 'sets');

export const SET_ID = /^[a-z0-9][a-z0-9-]{0,39}$/;
export const CARD_ID = /^[a-z0-9][a-z0-9-]{0,47}$/;
const FILE = /^[a-z0-9][a-z0-9_-]{0,63}\.(?:webp|png|jpe?g|svg)$/i;
const WUBRG = ['W', 'U', 'B', 'R', 'G'];
export const RARITIES = ['common', 'uncommon', 'rare', 'mythic'];
const TYPES = /\b(?:Artifact|Battle|Creature|Enchantment|Instant|Land|Planeswalker|Sorcery)\b/;
const BASIC_MANA = { Plains: 'W', Island: 'U', Swamp: 'B', Mountain: 'R', Forest: 'G' };

const line = (v, max) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const lines = (v, max) => String(v ?? '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ').split('\n').map((l) => l.trim()).filter(Boolean).join('\n').slice(0, max);

// "2ww", "{2}{W}{W}" or "{2}{w/u}" -> "{2}{W}{W}". Throws on a symbol the table can't charge for.
export function cleanCost(raw) {
  const s = line(raw, 80).toUpperCase().replace(/\s/g, '');
  if (!s) return '';
  const out = [];
  let left = s;
  while (left) {
    const m = /^(?:\{([^{}]+)\}|(\d+|[WUBRGCSXYZ]))/.exec(left);
    const sym = m && (m[1] ?? m[2]);
    if (!sym || !/^(?:\d{1,2}|[WUBRGCSXYZ]|[WUBRGC]\/[WUBRG]|2\/[WUBRG]|[WUBRG]\/P|[WUBRG]\/[WUBRG]\/P)$/.test(sym)) throw new SetError(`"${line(raw, 30)}" isn't a mana cost`);
    out.push(`{${sym}}`);
    left = left.slice(m[0].length);
  }
  return out.join('');
}
export const manaValue = (cost) => { const c = parseCost(cost); return c.generic + c.pips.reduce((n, p) => n + (p.kind === 'twobrid' ? 2 : 1), 0); };
const coloursIn = (s) => { const found = new Set([...String(s || '').matchAll(/\{([^}]+)\}/g)].flatMap((m) => m[1].split('/'))); return WUBRG.filter((c) => found.has(c)); };

const STAT = /^(?:-?\d{1,3}|\*|\d{1,2}[+-]\*|X)$/;
function cleanPt(raw) {
  if (raw == null || raw === '') return null;
  const pt = (Array.isArray(raw) ? raw : String(raw).split('/')).map((x) => line(x, 6).toUpperCase());
  if (pt.length !== 2 || !pt.every((x) => STAT.test(x))) throw new SetError('Power and toughness look like 3/3');
  return pt;
}
const cleanFile = (f, what) => { if (f == null || f === '') return null; if (!FILE.test(f)) throw new SetError(`${what}: "${line(f, 40)}" isn't an image file beside set.json`); return f; };

// One card entry of a set.json, checked and tidied. Throws SetError.
export function cleanCard(raw) {
  if (!raw || typeof raw !== 'object') throw new SetError('A card must be an object');
  const id = String(raw.id ?? '');
  if (!CARD_ID.test(id)) throw new SetError(`"${line(id, 50)}" isn't a card id (small letters, digits and hyphens)`);
  const name = line(raw.name, 60);
  if (!name) throw new SetError('A card needs a name');
  if (/\/\//.test(name)) throw new SetError('A custom card has one face: its name can\'t hold "//"');
  const type = line(raw.type, 80).replace(/\s+(?:-|–|--)\s+/, ' — ');
  if (!TYPES.test(type)) throw new SetError(`${name} needs a card type, such as "Creature — Jedi"`);
  const creature = /\b(?:Creature|Vehicle)\b/.test(type), walker = /\bPlaneswalker\b/.test(type), battle = /\bBattle\b/.test(type);
  const pt = creature ? cleanPt(raw.pt) : null;
  if (creature && !pt) throw new SetError(`${name} needs a power and toughness`);
  const number = (v, what) => { const s = line(v, 4).toUpperCase(); if (!/^(?:\d{1,3}|X)$/.test(s)) throw new SetError(`${name} needs a starting ${what}`); return s; };
  const colors = Array.isArray(raw.colors) ? WUBRG.filter((c) => raw.colors.includes(c)) : null;
  const version = Number(raw.version ?? 1);
  return {
    id, version: Number.isInteger(version) && version > 0 ? version : 1, name,
    cost: /\bLand\b/.test(type) && !raw.cost ? '' : cleanCost(raw.cost), type,
    text: lines(raw.text, 1500), flavor: lines(raw.flavor, 400),
    ...(pt && { pt }), ...(walker && { loyalty: number(raw.loyalty, 'loyalty') }), ...(battle && { defense: number(raw.defense, 'defense') }),
    ...(colors && { colors }), // only when they aren't the cost's: a colour indicator
    rarity: RARITIES.includes(raw.rarity) ? raw.rarity : 'common', artist: line(raw.artist, 60), art: cleanFile(raw.art, 'Art'),
  };
}

// A whole set.json -> { set, problems }. A card that doesn't pass is left out and named in problems.
export function cleanSet(raw, id = raw?.id) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new SetError('A set must be an object');
  if (raw.schema != null && raw.schema !== SET_SCHEMA) throw new SetError(`it is schema ${line(raw.schema, 10)}; this version reads ${SET_SCHEMA}`);
  if (!SET_ID.test(id || '')) throw new SetError('A set id is small letters, digits and hyphens');
  if (raw.id != null && raw.id !== id) throw new SetError(`its id is "${line(raw.id, 40)}" but its folder is "${id}"`);
  const name = line(raw.name, 40);
  if (!name) throw new SetError('A set needs a name');
  const problems = [], cards = [], ids = new Set(), names = new Set();
  for (const [i, c] of (Array.isArray(raw.cards) ? raw.cards : []).slice(0, 1000).entries()) {
    try {
      const card = cleanCard(c);
      if (ids.has(card.id)) throw new SetError(`two cards have the id "${card.id}"`);
      if (names.has(card.name.toLowerCase())) throw new SetError(`two cards are named ${card.name}`);
      ids.add(card.id); names.add(card.name.toLowerCase());
      cards.push(card);
    } catch (e) { if (!(e instanceof SetError)) throw e; problems.push(`card ${i + 1} (${line(c?.name || c?.id, 60) || 'no name'}): ${e.message}`); }
  }
  const keywords = (Array.isArray(raw.keywords) ? raw.keywords : []).slice(0, 50)
    .map((k) => ({ name: line(k?.name, 30), param: line(k?.param, 10) || null, glossary: lines(k?.glossary, 600), ...(Array.isArray(k?.rules) && { rules: k.rules }) }))
    .filter((k) => /^[A-Za-z][A-Za-z' -]*$/.test(k.name) && k.glossary);
  return { set: { schema: SET_SCHEMA, id, name, owner: line(raw.owner, 24) || null, icon: cleanFile(raw.icon, 'Icon'), accent: /^#[0-9a-f]{6}$/i.test(raw.accent || '') ? raw.accent.toLowerCase() : null, keywords, cards }, problems };
}

// The keywords a card's lines start with ("Flying, ward {2}"), as Scryfall lists them. known: every real keyword, in small letters -> as written.
export function keywordsIn(text, known) {
  const out = new Set();
  for (const l of String(text || '').replace(/\([^)]*\)/g, '').split('\n')) {
    for (const part of l.split(/[,;]\s*/)) {
      const words = part.trim().toLowerCase().split(/[\s—]+/);
      let found = null;
      for (let n = Math.min(3, words.length); n && !found; n--) found = known.get(words.slice(0, n).join(' ').replace(/[^a-z' -]/g, '').trim());
      if (!found) break; // the rest of this line is a sentence, not a list of keywords
      out.add(found);
    }
  }
  return [...out];
}
export function knownKeywords(cards) {
  const known = new Map();
  for (const c of cards) for (const k of c.keywords || []) known.set(k.toLowerCase(), k);
  return known;
}

// A set's card as the rest of the app knows cards.
export function compactCustom(set, c, known = new Map()) {
  const rules = c.text.replace(/\([^)]*\)/g, '');
  const lands = /\bLand\b/.test(c.type) ? Object.keys(BASIC_MANA).filter((t) => new RegExp(`\\b${t}\\b`).test(c.type)).map((t) => BASIC_MANA[t]) : [];
  const adds = [...rules.matchAll(/\bAdd ([^.]+)/g)].map((m) => m[1]).join(' ');
  const made = new Set([...lands, ...(/\bany (?:one )?colou?r\b|combination of colou?rs/.test(adds) ? WUBRG : [...adds.matchAll(/\{([WUBRGC])\}/g)].map((m) => m[1]))]);
  const produces = [...WUBRG, 'C'].filter((x) => made.has(x));
  const colors = c.colors || coloursIn(c.cost);
  const keywords = keywordsIn(c.text, known);
  // changes whenever the card does: a new draft of its rules (cards/registry.js) and a new address for its art
  const rev = crypto.createHash('sha256').update(JSON.stringify(c)).digest('base64url').slice(0, 8);
  return {
    id: `${set.id}/${c.id}`, name: c.name, ...(c.cost && { cost: c.cost }), mv: manaValue(c.cost), colors,
    identity: WUBRG.filter((x) => colors.includes(x) || lands.includes(x) || coloursIn(rules).includes(x)), type: c.type,
    ...(c.text && { text: c.text }), ...(c.flavor && { flavor: c.flavor }), ...(c.pt && { pt: c.pt }), ...(c.loyalty != null && { loyalty: c.loyalty }), ...(c.defense != null && { defense: c.defense }),
    ...(keywords.length && { keywords }), ...(produces.length && { produces }), layout: /\bSaga\b/.test(c.type) ? 'saga' : /\bClass\b/.test(c.type) ? 'class' : 'normal',
    set: set.id, setName: set.name, rarity: c.rarity, ...(c.artist && { artist: c.artist }), ...(c.art && { customArt: `/sets/${set.id}/${c.art}?v=${rev}` }),
    custom: { version: c.version, rev, ...(set.icon && { icon: true }) },
  };
}

export function readSet(id, dataDir) {
  if (!SET_ID.test(id || '')) return null;
  let raw;
  try { raw = fs.readFileSync(path.join(setsDir(dataDir), id, 'set.json'), 'utf8'); } catch { return null; }
  let json;
  try { json = JSON.parse(raw); } catch { throw new SetError('set.json is not valid JSON'); }
  return cleanSet(json, id);
}

// Every set in data/sets, by name -> { sets, problems: [{ set, text }] }
export function loadSets(dataDir) {
  let ids = [];
  try { ids = fs.readdirSync(setsDir(dataDir), { withFileTypes: true }).filter((e) => e.isDirectory() && fs.existsSync(path.join(setsDir(dataDir), e.name, 'set.json'))).map((e) => e.name).sort(); } catch { /* none yet */ }
  const sets = [], problems = [];
  for (const id of ids) {
    try {
      const r = SET_ID.test(id) ? readSet(id, dataDir) : cleanSet({}, id);
      sets.push(r.set);
      for (const text of r.problems) problems.push({ set: id, text });
    } catch (e) { problems.push({ set: id, text: e.message }); }
  }
  return { sets: sets.sort((a, b) => a.name.localeCompare(b.name)), problems };
}

// The compact cards of every set, given the real ones. A real card's name or set code is taken: scripts and deck lists
// look cards up by name, and set icons by code.
export function customCards(sets, real) {
  const cards = [], problems = [], names = new Map(), codes = new Set(), known = knownKeywords(real);
  for (const c of real) { if (!c.token) names.set(c.name.toLowerCase(), 'a real card'); if (c.set) codes.add(c.set.toLowerCase()); }
  for (const set of sets) {
    if (codes.has(set.id)) { problems.push({ set: set.id, text: `"${set.id}" is a real set's code: give the folder and the id another name` }); continue; }
    for (const c of set.cards) {
      const taken = names.get(c.name.toLowerCase());
      if (taken) { problems.push({ set: set.id, text: `${c.name} is also the name of ${taken}: rename it` }); continue; }
      names.set(c.name.toLowerCase(), `a card in ${set.name}`);
      cards.push(compactCustom(set, c, known));
    }
  }
  return { cards, problems };
}

// /sets/<set-id>/<file> -> the file on disk, or null
export function setFile(name, dataDir) {
  const [id, file, more] = String(name).split('/');
  return more === undefined && SET_ID.test(id || '') && FILE.test(file || '') ? path.join(setsDir(dataDir), id, file) : null;
}
