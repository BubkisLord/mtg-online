// The card database the server uses: the compact Scryfall index, looked up by oracle id or name,
// and searched with a small subset of Scryfall's syntax.
import fs from 'node:fs';
import { paths } from './index.js';
import { scriptStatus, scriptInfo } from '../cards/status.js';
import { loadSets, customCards } from '../sets-store.js';
import { normName, straighten } from '../../public/names.js';

export { normName };

// a real card wins over a token of the same name
function add(map, name, card) {
  const k = normName(name);
  const had = map.get(k);
  if (!had || (had.token && !card.token)) map.set(k, card);
}

let made = 0;
export class CardDB {
  // custom: loadSets' answer, the players' own sets (sets-store.js), listed before the real cards
  constructor(index = { cards: [] }, custom = null) {
    this.meta = { builtAt: index.builtAt || null, source: index.source || null, schema: index.schema || 0 };
    this.real = index.cards || [];
    const own = custom ? customCards(custom.sets, this.real) : { cards: [], problems: [] };
    this.index = index;
    this.sets = custom?.sets || [];
    this.setProblems = [...(custom?.problems || []), ...own.problems];
    this.cards = own.cards.length ? [...own.cards, ...this.real] : this.real;
    this.stamp = ++made; // tells one version of the cards from the next (cached deck summaries)
    this.byId = new Map();
    this.byName = new Map();   // full card names
    this.byFace = new Map();   // face and half names ("Fire", "Insectile Aberration"): only when no card has that full name
    for (const c of this.cards) {
      if (/^This land is every nonbasic land type\./m.test(c.text || '') && !/—/.test(c.type)) c.type = `${c.type} — Cave Desert Gate Lair Locus Mine Power-Plant Sphere Tower Urza's`; // Planar Nexus
      this.byId.set(c.id, c);
      add(this.byName, c.name, c);
      const parts = new Set([...(c.name.includes(' // ') ? c.name.split(' // ') : []), ...(c.faces || []).map((f) => f.name)]);
      for (const part of parts) if (part !== c.name) add(this.byFace, part, c);
    }
  }

  static load(dataDir) {
    let index;
    try { index = JSON.parse(fs.readFileSync(paths(dataDir).index, 'utf8')); } catch { /* not downloaded yet */ }
    return new CardDB(index, loadSets(dataDir));
  }
  // The same cards with the custom sets as they are now. A new CardDB: a game under way keeps the cards it began with.
  reloadSets(dataDir) { return new CardDB(this.index, loadSets(dataDir)); }

  get size() { return this.cards.length; }
  get(id) { return this.byId.get(id) || null; }
  named(name) { const k = normName(name); return this.byName.get(k) || this.byFace.get(k) || null; }

  // only: a test each card must also pass (the cards a player owns); with it, an empty search lists them all
  search(q, { limit = 60, only = null } = {}) {
    const terms = parseQuery(q);
    if (!terms.length && !only) return [];
    const out = [];
    for (const c of this.cards) {
      if (only && !only(c)) continue;
      if (c.token && !terms.some((t) => t.key === 'is' && t.value === 'token')) continue;
      if (terms.every((t) => t.neg !== matches(c, t))) { out.push(c); if (out.length >= limit) break; }
    }
    return out;
  }
}

// 'c:ug t:creature mv<=3 o:"draw a card" -t:legendary elf' -> terms
export function parseQuery(q) {
  const terms = [];
  const re = /(-?)(?:(\w+)(:|<=|>=|!=|=|<|>))?(?:"([^"]*)"|(\S+))/g;
  let m;
  const text = straighten(q); // a phone types o:“draw a card”
  while ((m = re.exec(text)) !== null) {
    const [, neg, key, op, quoted, bare] = m;
    const value = (quoted ?? bare ?? '').toLowerCase();
    if (!value && !key) continue;
    terms.push({ neg: !!neg, key: key ? key.toLowerCase() : 'name', op: op || ':', value });
  }
  return terms;
}

// The words of a search that are part of a name: "Circle of Protection: Red", "Ratonhnhaké:ton", but not "t:elf", "mv<3" or "-goblin".
const KEYS = new Set('t type o oracle mv cmc c color id identity ci r rarity f format legal s set e edition k keyword is pow power tou toughness'.split(' '));
export const nameInQuery = (q) => normName(parseQuery(q).filter((t) => !t.neg && !KEYS.has(t.key)).map((t) => (t.key === 'name' ? t.value : `${t.key}${t.op}${t.value}`)).join(' '));

const COLOR_WORDS = { white: 'w', blue: 'u', black: 'b', red: 'r', green: 'g', colorless: 'c', multicolor: 'm' };
const cmp = (a, op, b) => ({ ':': a === b, '=': a === b, '!=': a !== b, '<': a < b, '>': a > b, '<=': a <= b, '>=': a >= b }[op]);
const allText = (c, key) => [c[key], ...(c.faces || []).map((f) => f[key])].filter(Boolean).join('\n').toLowerCase();

function matches(c, { key, op, value }) {
  switch (key) {
    case 'name': return normName(c.name).includes(normName(value));
    case 't': case 'type': return straighten(allText(c, 'type')).includes(value);
    case 'o': case 'oracle': return straighten(allText(c, 'text')).includes(value.replace(/~/g, straighten(c.name).toLowerCase()));
    case 'mv': case 'cmc': { const n = Number(value); return !Number.isNaN(n) && cmp(c.mv, op, n); }
    case 'c': case 'color': case 'id': case 'identity': case 'ci': {
      const have = new Set(((key.startsWith('c') && key !== 'ci' ? c.colors : c.identity) || []).map((x) => x.toLowerCase()));
      const v = COLOR_WORDS[value] || value;
      if (v === 'c') return have.size === 0;
      if (v === 'm') return have.size > 1;
      const want = new Set(v.split('').filter((x) => 'wubrg'.includes(x)));
      if (key === 'id' || key === 'identity' || key === 'ci') { // identity: within the given colours
        if (op === ':' || op === '<=') return [...have].every((x) => want.has(x));
      }
      const sub = [...want].every((x) => have.has(x));
      if (op === '=') return sub && have.size === want.size;
      if (op === '<=') return [...have].every((x) => want.has(x));
      return sub; // ':' and '>=': at least these colours
    }
    case 'r': case 'rarity': return (c.rarity || '').startsWith(value);
    case 'f': case 'format': case 'legal': return !!c.custom || (c.legal || []).includes(value);
    case 's': case 'set': case 'e': case 'edition': return c.set === value || normName(c.setName) === normName(value);
    case 'k': case 'keyword': return (c.keywords || []).some((k) => k.toLowerCase() === value);
    case 'is': return value === 'token' ? !!c.token : value === 'custom' ? !!c.custom : value === 'commander' ? /legendary/i.test(c.type || '') && /creature|planeswalker/i.test(c.type || '') : false;
    case 'pow': case 'power': { const n = Number(c.pt?.[0]); return !Number.isNaN(n) && cmp(n, op, Number(value)); }
    case 'tou': case 'toughness': { const n = Number(c.pt?.[1]); return !Number.isNaN(n) && cmp(n, op, Number(value)); }
    default: return normName(c.name).includes(normName(`${key}${op}${value}`));
  }
}

// What the client needs to draw a card frame (drops legality and set lists).
export function publicCard(c) {
  if (!c) return null;
  const { restricted, related, printed, ...rest } = c;
  return { ...rest, ...(printed && { text: printed }), related, // a set's own keywords as written (sets-store.js readKeywords)
    status: scriptStatus(c), scripting: scriptInfo(c) }; // the frame's F / P / M badge
}
