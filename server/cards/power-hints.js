// How strong a custom card is next to real ones (DESIGN.md "Power hints"): the cheapest real card that is at least as good,
// for a creature's body and for a spell that does one well-known thing. Hints for the reviewers, never a limit.
//   powerHints(card, db) -> [{ level: 'high' | 'edge' | 'ok', text, cards: [{ id, name, mv }] }]
//     high: no real card does it for this mana or less;  edge: only rares and mythics do;  ok: commons or uncommons do
import { stripReminder } from './drafter.js';

const KEYWORDS = ['flying', 'first strike', 'double strike', 'deathtouch', 'haste', 'hexproof', 'indestructible', 'lifelink', 'menace', 'reach', 'trample', 'vigilance', 'flash', 'shroud', 'infect'];
const BETTER = { 'double strike': ['first strike'], shroud: [], flying: ['reach'] }; // a card with the first is at least as good as one with the others
const NUM = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
const num = (s) => (/^\d+$/.test(s) ? Number(s) : NUM[s.toLowerCase()] ?? null);
const N = '(\\d+|an?|one|two|three|four|five|six|seven|eight|nine|ten)';
// A spell's one effect. `over`: the kinds that do as much and more (any target covers a creature).
const EFFECTS = [
  { id: 'burn', re: new RegExp(`^~ deals ${N} damage to any target$`), say: (n) => `${n} damage to any target`, over: [] },
  { id: 'shoot', re: new RegExp(`^~ deals ${N} damage to target creature(?: or planeswalker)?$`), say: (n) => `${n} damage to a creature`, over: ['burn'] },
  { id: 'face', re: new RegExp(`^~ deals ${N} damage to target (?:player|opponent)(?: or planeswalker)?$`), say: (n) => `${n} damage to a player`, over: ['burn'] },
  { id: 'draw', re: new RegExp(`^draw ${N} cards?$`), say: (n) => `drawing ${n === 1 ? 'a card' : `${n} cards`}`, over: [] },
  { id: 'gain', re: new RegExp(`^you gain ${N} life$`), say: (n) => `gaining ${n} life`, over: [] },
  { id: 'discard', re: new RegExp(`^target (?:player|opponent) discards ${N} cards?$`), say: (n) => `making a player discard ${n === 1 ? 'a card' : `${n} cards`}`, over: [] },
  { id: 'kill', re: /^(?:destroy|exile) target creature$/, say: () => 'killing any creature', over: [] },
  { id: 'wrath', re: /^destroy all creatures$/, say: () => 'destroying all creatures', over: [] },
  { id: 'counter', re: /^counter target spell$/, say: () => 'countering any spell', over: [] },
  { id: 'bounce', re: /^return target creature to its owner's hand$/, say: () => 'returning a creature to its owner’s hand', over: [] },
];
// words that mean a real card pays for its size some other way: it is no yardstick
const DRAWBACK = /\bcan't (?:attack|block)|\bdefender\b|\bsacrifice (?:it|~|this|a|an|two|three|another)|\b(?:enters|enter) (?:the battlefield )?tapped|doesn't untap|\blose|\bdiscard|\bupkeep\b|\bend step\b|\becho\b|\bfading\b|\bvanishing\b|additional cost|-1\/-1 counter|\ban opponent|each (?:other )?(?:player|opponent) (?:draws|may|creates|gains)|gets -|gains control of ~|attacks each|damage to you\b|\bexile (?:it|~|this|a|two)|return (?:it|~|a|two)|\bunless\b|\bonly if\b|\bphase out|skip your/i;

const lines = (c) => stripReminder(String(c.text || '')).replaceAll(c.name, '~').replace(/\bthis (?:creature|spell)\b/gi, '~').split('\n').map((l) => l.trim().replace(/\.$/, '').toLowerCase()).filter(Boolean);
const hasOf = (ls) => new Set(ls.filter((l) => l.split(/,\s*/).every((k) => KEYWORDS.includes(k) || /^(?:ward|protection|toxic|bushido|prowess)\b/.test(k))).flatMap((l) => l.split(/,\s*/)));
const body = (c) => (/\bCreature\b/.test((c.type || '').split(' // ')[0]) && c.pt && c.pt.every((x) => /^\d+$/.test(x)) ? c.pt.map(Number) : null);
function effectOf(c, ls = lines(c)) {
  if (!/^(?:\w+ )*(?:Instant|Sorcery)\b/.test(c.type || '') || ls.length !== 1) return null;
  for (const e of EFFECTS) { const m = e.re.exec(ls[0]); if (m) { const n = m[1] ? num(m[1]) : 1; if (n != null) return { e, n, instant: /\bInstant\b/.test(c.type) }; } }
  return null;
}

// The yardsticks: real cards legal in some format, one face, a plain mana cost. Read once for each card index.
const indexes = new WeakMap();
function yardsticks(db) {
  if (indexes.has(db.real)) return indexes.get(db.real);
  const bodies = [], spells = [];
  for (const c of db.real) {
    if (!c.legal?.length || !c.cost || /\{X\}/.test(c.cost) || c.type.includes('//') || c.faces?.length) continue;
    const pt = body(c), entry = { id: c.id, name: c.name, mv: c.mv, plain: /^(?:un)?common$/.test(c.rarity) };
    if (pt) { if (!DRAWBACK.test(stripReminder(c.text || ''))) bodies.push({ ...entry, pt, has: hasOf(lines(c)) }); continue; }
    const eff = effectOf(c);
    if (eff) spells.push({ ...entry, id2: eff.e.id, n: eff.n, instant: eff.instant });
  }
  const byMana = (a, b) => a.mv - b.mv || b.plain - a.plain;
  const out = { bodies: bodies.sort(byMana), spells: spells.sort(byMana) };
  indexes.set(db.real, out);
  return out;
}

const mana = (n) => `${n} mana`;
const said = (l) => l.map(({ id, name, mv }) => ({ id, name, mv }));
function judge(what, mv, matches, none) {
  const same = matches.filter((c) => c.mv <= mv), plain = same.filter((c) => c.plain), best = matches[0];
  if (plain.length) return { level: 'ok', text: `In line with real cards: ${what} for ${mana(plain[0].mv)} is on ${plain[0].name}.`, cards: said([plain[0]]) };
  if (same.length) return { level: 'edge', text: `Strong: at ${mana(mv)} or less, ${what} is only on rares and mythics, like ${same[0].name}.`, cards: said([same[0]]) };
  if (best) return { level: 'high', text: `Above the real cards: without a drawback, ${what} starts at ${mana(best.mv)}, on ${best.name}. This costs ${mv}.`, cards: said([best]) };
  return { level: 'high', text: none, cards: [] };
}

export function powerHints(card, db) {
  const out = [], ls = lines(card), y = yardsticks(db);
  const pt = body(card);
  if (pt && !/\{X\}/.test(card.cost || '')) {
    const has = [...hasOf(ls)].filter((k) => KEYWORDS.includes(k));
    const covers = (c, k) => c.has.has(k) || Object.entries(BETTER).some(([more, less]) => less.includes(k) && c.has.has(more));
    const matches = y.bodies.filter((c) => c.pt[0] >= pt[0] && c.pt[1] >= pt[1] && has.every((k) => covers(c, k)));
    const what = `a ${pt.join('/')}${has.length ? ` with ${has.length > 1 ? `${has.slice(0, -1).join(', ')} and ${has.at(-1)}` : has[0]}` : ''}`;
    const h = judge(what, card.mv, matches, `No real card is ${what} without a drawback.`);
    // a body no better than usual says nothing about the rest of its text
    const more = ls.filter((l) => ![...l.split(/,\s*/)].every((k) => KEYWORDS.includes(k)));
    if (more.length && h.level !== 'high') h.text += ' That is the body alone: its other text comes on top.';
    if (DRAWBACK.test(stripReminder(card.text || ''))) { h.text += ' Its text may hold it back.'; if (h.level === 'high') h.level = 'edge'; }
    out.push(h);
  }
  const eff = effectOf(card, ls);
  if (eff && !/\{X\}/.test(card.cost || '')) {
    const { e, n, instant } = eff;
    const matches = y.spells.filter((c) => (c.id2 === e.id || e.over.includes(c.id2)) && c.n >= n && (!instant || c.instant));
    out.push(judge(`${e.say(n)}${instant ? ' at instant speed' : ''}`, card.mv, matches, `No real card with only that text is as strong as ${e.say(n)}${instant ? ' at instant speed' : ''}.`));
  }
  return out;
}
