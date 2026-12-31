// Custom sets: data/sets/<set-id>/set.json with its art beside it (DESIGN.md "Saved data"). Each card
// becomes a compact card like Scryfall's (scryfall/index.js), with the ref "set-id/card-id", so search,
// decks, the drafter and the table treat it as any other card. A set or card that can't be read is left
// out and named in `problems`; it never stops the server.
import { TYPE_WORDS } from './cards/subtypes.js';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DATA_DIR } from './config.js';
import { parseCost } from './game/mana.js';
import { cleanSvg } from './svg-clean.js';
import { setIconSvg } from '../public/set-icons.js';
import { normName } from '../public/names.js';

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
  if (!TYPES.test(type)) throw new SetError(`${name} needs a card type, such as "Creature — Knight"`);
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
      if (names.has(normName(card.name))) throw new SetError(`two cards are named ${card.name}`);
      ids.add(card.id); names.add(normName(card.name));
      cards.push(card);
    } catch (e) { if (!(e instanceof SetError)) throw e; problems.push(`card ${i + 1} (${line(c?.name || c?.id, 60) || 'no name'}): ${e.message}`); }
  }
  const keywords = (Array.isArray(raw.keywords) ? raw.keywords : []).slice(0, 50)
    .map((k) => ({ name: line(k?.name, 30), param: line(k?.param, 10) || null, glossary: lines(k?.glossary, 600), ...(Array.isArray(k?.rules) && { rules: k.rules }) }))
    .filter((k) => /^[A-Za-z][A-Za-z' -]*$/.test(k.name) && k.glossary);
  return { set: { schema: SET_SCHEMA, id, name, owner: line(raw.owner, 24) || null, icon: cleanFile(raw.icon, 'Icon'), accent: /^#[0-9a-f]{6}$/i.test(raw.accent || '') ? raw.accent.toLowerCase() : null, keywords, cards }, problems };
}

// A set's own keyword plays as what its explanation says: "Flying, Fellowship 2" -> "Flying" and "This creature gets +2/+2 as long as
// you control another Knight." -> [[the line as printed, what the table reads]]. Nothing for a real keyword's name, or a number left out.
export function readKeywords(text, words = [], known = new Map(), type = '') {
  const own = words.filter((k) => !known.has(k.name.toLowerCase()));
  const me = /\bCreature\b/.test(type) ? 'creature' : /\b(Artifact|Enchantment|Land)\b/.exec(type)?.[1].toLowerCase() || 'permanent';
  return String(text || '').split('\n').map((printed) => {
    const plain = [], said = [];
    for (const part of printed.replace(/\([^)]*\)/g, '').trim().split(/,\s*/)) {
      const k = own.find((w) => part.toLowerCase() === w.name.toLowerCase() || part.toLowerCase().startsWith(`${w.name.toLowerCase()} `));
      const n = k && part.slice(k.name.length).trim();
      if (!k || !!k.param !== !!n || !/^(?:\d+|X|(?:\{[^}]+\})+)?$/i.test(n)) { plain.push(part); continue; }
      said.push((k.param ? k.glossary.replace(new RegExp(`(?<![A-Za-z])${k.param.replace(/[^A-Za-z0-9]/g, '\\$&')}(?![A-Za-z])`, 'g'), () => n) : k.glossary)
        .replace(/\bthis(?= (?:gets|has|gains|enters|attacks|dies|deals|can't|leaves)\b)/gi, (w) => `${w} ${me}`).replace(/ while (?=you|it's|it is)/g, ' as long as ').replace(/1 (card|counter|creature|token)\b/g, 'a $1'));
    }
    return [printed, said.length ? [...(plain.length ? [plain.join(', ')] : []), ...said].join('\n') : printed];
  });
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
const kindsIn = (set) => new Set(set.cards.flatMap((c) => (c.type.split('—')[1] || '').split(/\s+/)).filter((w) => /^[A-Z]/.test(w)));
export function compactCustom(set, c, known = new Map()) {
  const read = readKeywords(c.text, set.keywords, known, c.type).map((x) => x[1]).join('\n'); // what the rules go by
  const rules = read.replace(/\([^)]*\)/g, '');
  const lands = /\bLand\b/.test(c.type) ? Object.keys(BASIC_MANA).filter((t) => new RegExp(`\\b${t}\\b`).test(c.type)).map((t) => BASIC_MANA[t]) : [];
  const adds = [...rules.matchAll(/\bAdd ([^.]+)/g)].map((m) => m[1]).join(' ');
  const made = new Set([...lands, ...(/\bany (?:one )?colou?r\b|combination of colou?rs/.test(adds) ? WUBRG : [...adds.matchAll(/\{([WUBRGC])\}/g)].map((m) => m[1]))]);
  const produces = [...WUBRG, 'C'].filter((x) => made.has(x));
  const colors = c.colors || coloursIn(c.cost);
  const keywords = keywordsIn(read, known);
  // changes whenever the card does, or its set's keywords or creature types that it names: a new draft of its rules (cards/registry.js) and a new address for its art
  const rev = crypto.createHash('sha256').update(JSON.stringify([c, read, [...kindsIn(set)].filter((w) => read.includes(w)).sort()])).digest('base64url').slice(0, 8);
  return {
    id: `${set.id}/${c.id}`, name: c.name, ...(c.cost && { cost: c.cost }), mv: manaValue(c.cost), colors,
    identity: WUBRG.filter((x) => colors.includes(x) || lands.includes(x) || coloursIn(rules).includes(x)), type: c.type,
    ...(read && { text: read }), ...(read !== c.text && { printed: c.text }), ...(c.flavor && { flavor: c.flavor }), ...(c.pt && { pt: c.pt }), ...(c.loyalty != null && { loyalty: c.loyalty }), ...(c.defense != null && { defense: c.defense }),
    ...(keywords.length && { keywords }), ...(produces.length && { produces }), layout: /\bSaga\b/.test(c.type) ? 'saga' : /\bClass\b/.test(c.type) ? 'class' : 'normal',
    set: set.id, setName: set.name, rarity: c.rarity, ...(c.artist && { artist: c.artist }), ...(c.art && { customArt: `/sets/${set.id}/${c.art}?v=${rev}` }),
    custom: { version: c.version, rev, ...(set.icon && { icon: set.icon }) }, // icon: the file, in /sets/<set-id>/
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
  for (const c of real) { if (!c.token) names.set(normName(c.name), 'a real card'); if (c.set) codes.add(c.set.toLowerCase()); }
  // their creature types count as real ones on every card: "Destroy target Golem."
  for (const set of sets) for (const w of kindsIn(set)) TYPE_WORDS.add(w);
  for (const set of sets) {
    if (codes.has(set.id)) { problems.push({ set: set.id, text: `"${set.id}" is a real set's code: give the folder and the id another name` }); continue; }
    for (const c of set.cards) {
      const taken = names.get(normName(c.name));
      if (taken) { problems.push({ set: set.id, text: `${c.name} is also the name of ${taken}: rename it` }); continue; }
      names.set(normName(c.name), `a card in ${set.name}`);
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

// ---------- writing (the card editor: sets-api.js) ----------
const slug = (s, max, other) => String(s).toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f'’]/g, '').replace(/[^a-z0-9]+/g, '-').slice(0, max).replace(/^-+|-+$/g, '') || other;
const freeId = (base, taken) => { let id = base; for (let n = 2; taken(id); n++) id = `${base.slice(0, 36)}-${n}`; return id; };

function write(set, dataDir) {
  const { set: clean, problems } = cleanSet(set); // the file must read back whole
  if (problems.length) throw new SetError(problems[0].replace(/^card \d+ \([^)]*\): /, ''));
  const file = path.join(setsDir(dataDir), clean.id, 'set.json');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(clean, null, 2));
  fs.renameSync(tmp, file);
  return clean;
}
function mustRead(id, dataDir) {
  const r = readSet(id, dataDir);
  if (!r) throw new SetError('No such set');
  // the editor writes the whole file, and would lose what it couldn't read
  if (r.problems.length) throw new SetError(`set.json has a card the editor can't read, so it won't change the file: ${r.problems[0]}`);
  return r.set;
}
const pick = (o, keys) => Object.fromEntries(keys.filter((k) => o?.[k] !== undefined).map((k) => [k, o[k]]));

// realCode(id): is it a real set's code?
export function createSet({ name, accent = null }, { owner, realCode = () => false, dataDir } = {}) {
  if (!line(name, 40)) throw new SetError('A set needs a name');
  const id = freeId(slug(name, 40, 'set'), (x) => realCode(x) || fs.existsSync(path.join(setsDir(dataDir), x)));
  return write({ schema: SET_SCHEMA, id, name, owner, accent, icon: null, keywords: [], cards: [] }, dataDir);
}
export function updateSet(id, change, { dataDir } = {}) {
  const set = mustRead(id, dataDir);
  for (const k of Array.isArray(change?.keywords) ? change.keywords : []) {
    if (!/^[A-Za-z][A-Za-z' -]*$/.test(line(k?.name, 30))) throw new SetError('A keyword is a word or two, letters only');
    if (!lines(k?.glossary, 600)) throw new SetError(`${line(k.name, 30)} needs a line saying what it does`);
  }
  const keywords = change?.keywords?.map?.((k) => ({ ...pick(set.keywords.find((x) => x.name.toLowerCase() === line(k.name, 30).toLowerCase()), ['rules']), ...pick(k, ['name', 'param', 'glossary']) }));
  return write({ ...set, ...pick(change, ['name', 'accent']), ...(keywords && { keywords }) }, dataDir);
}
// Its cards still work in the decks that hold them, but nobody finds or edits it (`deleted` can't be a username).
export function disownSet(id, { dataDir } = {}) { const set = mustRead(id, dataDir); return write({ ...set, owner: 'deleted' }, dataDir); }
export function deleteSet(id, { dataDir } = {}) {
  if (!SET_ID.test(id || '') || !fs.existsSync(path.join(setsDir(dataDir), id, 'set.json'))) throw new SetError('No such set');
  fs.rmSync(path.join(setsDir(dataDir), id), { recursive: true });
}

const PRINTED = ['name', 'cost', 'type', 'text', 'flavor', 'pt', 'loyalty', 'defense', 'colors', 'rarity', 'artist'];
// A new card (no id), or a change to one: its version goes up when anything on it changes.
export function saveCard(setId, raw, { id = null, dataDir } = {}) {
  const set = mustRead(setId, dataDir);
  const i = id ? set.cards.findIndex((c) => c.id === id) : set.cards.length;
  if (i < 0) throw new SetError('No such card');
  const was = set.cards[i];
  if (!was && set.cards.length >= 1000) throw new SetError('A set holds at most 1,000 cards');
  const card = cleanCard({ ...pick(raw, PRINTED), id: id || freeId(slug(raw?.name, 48, 'card'), (x) => set.cards.some((c) => c.id === x)), art: was?.art || null, version: was?.version || 1 });
  if (was && JSON.stringify(was) === JSON.stringify(card)) return { set, card: was };
  if (was) card.version += 1;
  set.cards[i] = card;
  return { set: write(set, dataDir), card };
}
export function deleteCard(setId, id, { dataDir } = {}) {
  const set = mustRead(setId, dataDir), card = set.cards.find((c) => c.id === id);
  if (!card) throw new SetError('No such card');
  return write({ ...set, cards: set.cards.filter((c) => c !== card) }, dataDir);
}

// ---------- pictures ----------
// A picture that is replaced stays in the folder, under its own name: games under way and replays still show it.
export const MAX_UPLOAD = 5 * 1024 * 1024;
const kindOf = (b) => (b.length > 12 && b.readUInt32BE(0) === 0x89504e47 ? 'png' : b[0] === 0xff && b[1] === 0xd8 ? 'jpeg' : b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP' ? 'webp' : null);
// A PNG, JPEG or WebP drawn again as WebP, so nothing hidden in the file survives (its location and camera data included).
export async function cleanPicture(bytes, { side = 1400 } = {}) {
  if (bytes.length > MAX_UPLOAD) throw new SetError('A picture can be 5 MB at most');
  const kind = kindOf(bytes);
  if (!kind) throw new SetError('It has to be a PNG, JPEG or WebP picture');
  let sharp;
  try { ({ default: sharp } = await import('sharp')); } catch { throw new SetError('The host needs to run `npm install` before art can be uploaded'); }
  try {
    return await sharp(bytes, { limitInputPixels: 60e6, failOn: 'error' }).rotate().resize({ width: side, height: side, fit: 'inside', withoutEnlargement: true }).webp({ quality: 86 }).toBuffer();
  } catch { throw new SetError('That picture can’t be read'); }
}
const named = (base, bytes, ext) => `${base}-${crypto.createHash('sha256').update(bytes).digest('hex').slice(0, 8)}.${ext}`;

// bytes null: take the art away
export async function saveArt(setId, id, bytes, { dataDir } = {}) {
  const picture = bytes && await cleanPicture(bytes);
  const set = mustRead(setId, dataDir), card = set.cards.find((c) => c.id === id); // read after the wait: it may have changed
  if (!card) throw new SetError('No such card');
  const was = card.art;
  card.art = picture ? named(id, picture, 'webp') : null;
  if (card.art === was) return { set, card };
  if (picture) fs.writeFileSync(path.join(setsDir(dataDir), setId, card.art), picture);
  card.version += 1;
  return { set: write(set, dataDir), card };
}
// builtIn: a name from public/set-icons.js; svg: an uploaded file's text; neither: no icon
export function saveIcon(setId, { builtIn = null, svg = null }, { dataDir } = {}) {
  const set = mustRead(setId, dataDir);
  if (svg && svg.length > 200000) throw new SetError('An icon can be 200 KB at most');
  const clean = builtIn ? setIconSvg(builtIn) : svg ? cleanSvg(svg) : null;
  if (!clean && (builtIn || svg)) throw new SetError(builtIn ? 'No such icon' : 'That SVG has no plain shapes to use as an icon');
  const was = set.icon, icon = clean ? named('icon', clean, 'svg') : null;
  if (icon === was) return set;
  if (icon) fs.writeFileSync(path.join(setsDir(dataDir), setId, icon), clean);
  return write({ ...set, icon }, dataDir);
}
