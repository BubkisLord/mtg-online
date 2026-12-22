// The deck generator (DESIGN.md "Auto-generate"): colours, a play style and themes in, a legal deck out. Pure, given rng.
//
//   generateDeck(options, db, { rng, owned }) -> { name, format, commander, main, notes, theme, colours, style, themes }
//
// How it picks: the style is a list of slots ("8 one-drops, 8 removal"). For each slot, every legal card in the
// colours that can fill it is scored, and the best goes in: how good the card is, how well it suits the style and the
// themes, and how well it goes with the cards already chosen, plus a little luck so no two decks are the same.
// A theme only adds to a card's score, so an Elf deck still takes the best removal, and a great creature over a poor Elf.
import { canCommand } from '../../public/partners.js';
import { alwaysOwned } from '../../public/owned.js';
import { STYLES, THEMES } from '../../public/deck-themes.js';
import { scriptStatus } from '../cards/status.js';
import { DeckError } from './format.js';

export const WUBRG = ['W', 'U', 'B', 'R', 'G'];
const BASIC = { W: 'Plains', U: 'Island', B: 'Swamp', R: 'Mountain', G: 'Forest' };
const COLOUR = { W: 'White', U: 'Blue', B: 'Black', R: 'Red', G: 'Green' };
const LEVELS = ['fewer', 'normal', 'more'];
export const STEERABLE = ['creatures', 'removal', 'draw', 'counter', 'ramp', 'wipe'];
const norm = (s) => String(s ?? '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[’‘]/g, "'").toLowerCase().trim();
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const front = (c) => (c.faces?.length ? { ...c, ...c.faces[0] } : c);
const isLand = (c) => /\bLand\b/.test(front(c).type || '');
const isBasic = (c) => /\bBasic\b/.test(c.type || '');
const count = (l) => l.reduce((s, e) => s + e.qty, 0);

// ---------------------------------------------------------------- what a card is
const ROLES = {
  counter: /\bcounter target (?!.{0,30}counter on)/,
  wipe: /(destroy|exile) (all|each) (?!cards)|all creatures get -|damage to each (other )?creature|return all .{0,40}to their owner/,
  removal: /(destroy|exile) (up to \w+ )?(other |another )?target (?!card|player|opponent|land\b|(artifact|enchantment|noncreature)(?!.{0,30}\bcreature))(?!.{0,30}you control)|deals? .{0,25}damage (divided .{0,40}|to (any target|(up to \w+ )?(another )?target (attacking |blocking |tapped )?(creature|planeswalker)))|target creature.{0,40}gets? -\d|\bfights?\b|(player|opponent) sacrifices a creature|(can't attack or block|gain control of target)/,
  bounce: /return (up to \w+ )?(another )?target .{0,40}to (its|their) owner's hand|\btap (up to \w+ )?target .{0,30}(creature|permanent)|doesn't untap/,
  ramp: /add \{|adds? (one|two|three|an additional) mana|search your library for .{0,60}\blands?\b.{0,60}onto the battlefield|additional land|create .{0,20}treasure/,
  draw: /\bdraws? (a|two|three|four|x|that many|an additional) cards?|exile the top .{0,60}you may (play|cast)|investigate/,
};
const cache = new WeakMap(); // card -> what never changes about it
const needs = new WeakMap(); // card -> the creature types its text talks about (needsOf)
function facts(card) {
  let f = cache.get(card);
  if (f) return f;
  const c = front(card);
  const text = norm([card.text, ...(card.faces || []).map((x) => x.text)].filter(Boolean).join('\n')).replace(/\([^)]*\)/g, '');
  const type = c.type || '';
  const roles = Object.keys(ROLES).filter((r) => ROLES[r].test(text));
  const pips = {};
  for (const [, s] of (c.cost || '').matchAll(/\{([^}]+)\}/g)) if (WUBRG.includes(s)) pips[s] = (pips[s] || 0) + 1;
  f = {
    text, type, roles, pips, land: isLand(card), creature: /\bCreature\b/.test(type), mv: (card.mv || 0) + 2 * ((c.cost || '').match(/\{X\}/g) || []).length, // an X card is played for more than its printed cost
   
    legendary: /\bLegendary\b/.test(type),
    subtypes: /\bCreature\b|\bKindred\b|\bTribal\b/.test(type) ? (type.split('—')[1] || '').trim().split(/\s+/).filter(Boolean) : [],
    tags: Object.keys(THEMES).filter((t) => fits(THEMES[t], card, text, type)),
    status: null,
  };
  cache.set(card, f);
  return f;
}
function fits(theme, card, text, type) {
  return !!(theme.text?.test(text) || theme.type?.test(type) || theme.test?.(front(card)));
}
const statusOf = (card) => { const f = facts(card); return (f.status ??= scriptStatus(card)); };

// Reading 30,000 cards takes a few seconds the first time: do it a little at a time after the card data loads, so the
// first deck is quick and a game under way never waits for it.
export async function warmUp(db) {
  for (let i = 0; i < db.cards.length; i++) {
    if (!db.cards[i].token) statusOf(db.cards[i]);
    if (i % 100 === 99) await new Promise((r) => setTimeout(r, 2).unref());
  }
}

// Every creature type in the card data, lower case -> as printed.
const typesOf = new WeakMap();
function creatureTypes(db) {
  let m = typesOf.get(db);
  if (!m) { m = new Map(); for (const c of db.cards) if (!c.token) for (const t of facts(c).subtypes) m.set(norm(t), t); typesOf.set(db, m); }
  return m;
}
const singulars = (w) => [w, w.replace(/ies$/, 'y'), w.replace(/ves$/, 'f'), w.replace(/ves$/, 'fe'), w.replace(/men$/, 'man'), w.replace(/mice$/, 'mouse'), w.replace(/es$/, ''), w.replace(/s$/, '')];

// "elves", "tokens", "Star Wars" -> { label, score(card) }: 0 for no link, up to 3
export function readTheme(word, db) {
  const w = norm(word);
  if (!w) return null;
  const preset = THEMES[w] ? w : Object.keys(THEMES).find((k) => norm(THEMES[k].name) === w || singulars(w).includes(k) || singulars(k).includes(w));
  if (preset) return { label: THEMES[preset].name, few: !!THEMES[preset].few, score: (c) => (facts(c).tags.includes(preset) ? 2.2 : 0) };
  const types = creatureTypes(db);
  const kind = singulars(w).map((x) => types.get(x)).find(Boolean);
  if (kind) {
    const said = new RegExp(`\\b(${[norm(kind), norm(kind).replace(/fe?$/, 've'), w].map(escapeRe).join('|')})(e?s)?\\b`);
    return { label: kind, kind, score: (c) => { const f = facts(c); return (f.subtypes.includes(kind) ? 2.6 : 0) + (said.test(f.text.replaceAll(norm(front(c).name), '')) ? 1.2 : 0); } };
  }
  const re = new RegExp(`(^|[^a-z])${escapeRe(w)}`);
  return { label: String(word).trim(), score: (c) => { const f = facts(c); return re.test(norm(c.setName)) || re.test(norm(c.name)) ? 2.4 : re.test(norm(f.type)) || re.test(f.text) ? 2.2 : 0; } };
}

// Command Tower and the like do nothing without a commander.
const needsCommander = (c) => /\b(your|a) commander\b|commander's color identity/.test(facts(c).text);

// ---------------------------------------------------------------- the options, checked
const words = (v, max, len = 40) => [...new Set((Array.isArray(v) ? v : String(v ?? '').split(',')).map((x) => String(x ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, len)).filter(Boolean))].slice(0, max);
export function cleanOptions(o = {}) {
  o = o && typeof o === 'object' ? o : {};
  const list = (v) => (Array.isArray(v) ? v : []).filter((e) => typeof e?.card === 'string' && Number.isInteger(e.qty) && e.qty > 0).slice(0, 200).map(({ card, qty }) => ({ card, qty: Math.min(qty, 99) }));
  const lean = {};
  for (const k of STEERABLE) if (LEVELS.includes(o.lean?.[k]) && o.lean[k] !== 'normal') lean[k] = o.lean[k];
  return {
    format: o.format === 'commander' ? 'commander' : 'constructed',
    commander: typeof o.commander === 'string' ? o.commander : null,
    colours: WUBRG.filter((c) => Array.isArray(o.colours) && o.colours.includes(c)),
    style: Object.hasOwn(STYLES, o.style) ? o.style : 'midrange',
    themes: words(o.themes, 4), ownedOnly: !!o.ownedOnly, autoOnly: !!o.autoOnly,
    // the finer steering (generate-ai.js fills it in): phrases to look for or stay away from, cards, and how much of each role
    favour: words(o.favour, 8, 60), avoid: words(o.avoid, 8, 60), wants: words(o.wants, 12, 80), lean,
    keep: list(o.keep), last: (Array.isArray(o.last) ? o.last : []).filter((x) => typeof x === 'string').slice(0, 200),
  };
}

// ---------------------------------------------------------------- the generator
export function generateDeck(raw, db, { rng = Math.random, owned = null } = {}) {
  const o = cleanOptions(raw), commanderDeck = o.format === 'commander', notes = [];
  if (!db.size) throw new DeckError('The card index is empty: run the Scryfall import first');
  const style = STYLES[o.style];
  const legalIn = commanderDeck ? 'commander' : 'legacy'; // legacy: everything but the banned and restricted cards
  const have = (c) => (!o.ownedOnly || alwaysOwned(c) ? 250 : owned?.[c.id] || 0);
  if (o.ownedOnly && !Object.keys(owned || {}).length) throw new DeckError('Your collection is empty: import your cards first, or untick “Only cards I own”');
  const keptIds = new Set(o.keep.map((e) => e.card));
  const usable = db.cards.filter((c) => !c.token && c.legal?.includes(legalIn) && have(c) > 0 && (commanderDeck || !needsCommander(c)) && (keptIds.has(c.id) || !o.autoOnly || statusOf(c) === 'full'));

  const themes = o.themes.map((t) => readTheme(t, db)).filter(Boolean);
  for (const t of themes) if (!usable.some((c) => t.score(c) > 0)) notes.push(`No card you can use fits “${t.label}”, so it made no difference.`);
  const favour = o.favour.map((t) => readTheme(t, db)).filter(Boolean), avoid = o.avoid.map((t) => readTheme(t, db)).filter(Boolean);
  const wants = new Set(o.wants.map((n) => db.named(n)?.id).filter(Boolean));
  const themeOf = (c) => themes.reduce((s, t) => s + t.score(c), 0);

  // what a card is worth here, before the rest of the deck is known
  const worth = (c) => {
    const f = facts(c);
    let s = quality(c, f) + Math.min(4.5, themeOf(c)) + (statusOf(c) === 'full' ? 0.6 : statusOf(c) === 'partial' ? 0.3 : 0);
    s += Math.min(3, favour.reduce((n, t) => n + t.score(c) * 0.8, 0)) - avoid.reduce((n, t) => n + (t.score(c) ? 2.5 : 0), 0);
    if (wants.has(c.id)) s += 2.5;
    return s;
  };

  // ---- commander and colours
  let commander = null, colours = o.colours;
  if (commanderDeck) {
    if (o.commander) {
      commander = db.get(o.commander);
      if (!commander || !canCommand(commander)) throw new DeckError(`${commander?.name || 'That card'} can’t be a commander`);
    } else {
      const within = usable.filter((c) => canCommand(c) && (c.identity || []).length && (!colours.length || (c.identity || []).every((x) => colours.includes(x))));
      const exact = within.filter((c) => c.identity.length === colours.length);
      const most = Math.max(...within.map((c) => c.identity.length));
      const pool = exact.length ? exact : colours.length ? within.filter((c) => c.identity.length === most) : within;
      if (!pool.length) throw new DeckError(o.ownedOnly ? 'You don’t own a legendary creature in those colours' : 'No commander fits those choices');
      commander = best(pool, (c) => worth(c) + rng() * 2.5);
      if (colours.length && !exact.length) notes.push(`No commander has exactly those colours, so ${commander.name} leads with fewer.`);
    }
    colours = WUBRG.filter((x) => (commander.identity || []).includes(x));
  } else if (!colours.length) colours = surpriseColours(usable, themeOf, o, rng, db);
  const inColours = (c) => (c.identity || []).every((x) => colours.includes(x));
  // what the commander cares about counts as half a theme
  const lead = commander ? facts(commander) : null;
  const leadKinds = lead ? [...creatureTypes(db).values()].filter((k) => new RegExp(`\\b${escapeRe(norm(k))}(s|es)?\\b`).test(lead.text.replaceAll(norm(front(commander).name), ''))) : [];
  const leadScore = (f) => (lead ? Math.min(1.6, lead.tags.filter((t) => f.tags.includes(t) && !['legends', 'flying'].includes(t)).length * 0.8 + (leadKinds.some((k) => f.subtypes.includes(k)) ? 1.2 : 0)) : 0);

  // ---- the deck so far: what you kept comes first
  const deck = new Map(), size = commanderDeck ? 99 : 60;
  const put = (c, qty) => { const e = deck.get(c.id) || { card: c.id, qty: 0, name: c.name, c }; e.qty += qty; deck.set(c.id, e); };
  const maxOf = (c) => (isBasic(c) ? 250 : commanderDeck ? 1 : 4);
  for (const e of o.keep) {
    const c = db.get(e.card);
    if (c && c.id !== commander?.id && inColours(c)) put(c, Math.min(e.qty, maxOf(c) - (deck.get(c.id)?.qty || 0)));
  }
  if (count([...deck.values()]) > size) throw new DeckError(`You’ve locked more than ${size} cards`);

  const last = new Set(o.last);
  const base = new Map();
  const pool = usable.filter((c) => inColours(c) && c.id !== commander?.id && !facts(c).land && !deck.has(c.id));
  for (const c of pool) base.set(c, worth(c) + leadScore(facts(c)) + castable(facts(c), colours) + rng() * 1.3 - (last.has(c.id) ? 1.2 : 0));

  // ---- the slots, scaled to the deck and leaning where asked
  const landCount = commanderDeck ? style.cmdLands : style.lands;
  const spells = size - landCount, scale = spells / (60 - style.lands);
  const slots = [];
  const lean = (k) => ({ fewer: 0.5, more: 1.5 })[o.lean[k]] || 1;
  const roles = { ...style.roles };
  if (commanderDeck) { roles.ramp = Math.max(roles.ramp || 0, 9 / scale); roles.draw = Math.max(roles.draw || 0, 8 / scale); roles.wipe = Math.max(roles.wipe || 0, 2 / scale); }
  for (const k of STEERABLE) if (o.lean[k] === 'more' && k !== 'creatures' && !roles[k]) roles[k] = 2;
  const few = themes.some((t) => t.few) ? 0.7 : 1; // an artifact or spell theme needs room for them
  const crowd = commanderDeck ? 0.72 : 1; // ramp and card draw take creatures' room in Commander
  for (const [k, n] of Object.entries(roles)) slots.push({ role: k, n: Math.round(n * scale * lean(k)) });
  for (const [mv, n] of Object.entries(style.creatures)) slots.push({ mv: Number(mv), top: Number(mv) === Math.max(...Object.keys(style.creatures).map(Number)), n: Math.round(n * scale * lean('creatures') * few * crowd) });
  const suits = (slot, f) => (slot.role ? f.roles.includes(slot.role) && (!f.creature || slot.role === 'ramp' || slot.role === 'draw' || f.mv <= 4) : slot.mv ? f.creature : true);
  for (const e of deck.values()) { // a locked card takes a place in the slot it suits
    const f = facts(e.c); if (f.land) continue;
    const slot = slots.find((s) => s.n > 0 && suits(s, f) && (s.role || Math.abs(f.mv - s.mv) <= 1));
    if (slot) slot.n -= e.qty;
  }
  slots.push({ any: true, n: Infinity }); // whatever is left goes to the best cards of any kind

  const left = () => spells - count([...deck.values()].filter((e) => !facts(e.c).land));
  const tagged = {}, kinds = {}; // what the deck has so far, for how well a card goes with it
  const learn = (c, qty) => { const f = facts(c); for (const t of f.tags) tagged[t] = (tagged[t] || 0) + qty; for (const k of f.subtypes) kinds[k] = (kinds[k] || 0) + qty; };
  for (const e of deck.values()) learn(e.c, e.qty);
  if (commander) learn(commander, 1);
  const kindWords = [...creatureTypes(db)].filter(([k]) => k.length > 2 && !['human'].includes(k));
  // the creature types a card's text talks about
  const needsOf = (c) => { if (!needs.has(c)) { const f = facts(c), t = f.text.replaceAll(norm(front(c).name), ''); needs.set(c, /\b(other|each|number of|control|whenever)\b/.test(t) ? kindWords.filter(([k]) => t.includes(k) && new RegExp(`\\b(other|another|each|of|control|a|an) (attacking )?${escapeRe(k)}s?\\b(?! (creature )?tokens?)`).test(t)).map(([, v]) => v) : []); } return needs.get(c); };
  const together = (c) => {
    const f = facts(c), n = Math.max(6, count([...deck.values()]));
    let s = 0;
    for (const t of f.tags) if (!['legends', 'flying', 'big'].includes(t)) s += ((tagged[t] || 0) / n) * 1.6;
    s = Math.min(1.5, s);
    const need = needsOf(c); // "Other Goblins get +1/+1" is only good among Goblins
    if (need.length) s += Math.max(...need.map((k) => Math.min(1.5, (kinds[k] || 0) * 0.25))) - (need.some((k) => themes.some((t) => t.kind === k)) ? 0 : 1);
    return s;
  };

  for (const slot of slots) {
    while (slot.n > 0 && left() > 0) {
      const c = best(pool.filter((x) => !deck.has(x.id) && suits(slot, facts(x))), (x) => {
        const f = facts(x);
        let s = base.get(x) + together(x);
        if (slot.mv) { const off = slot.top && f.mv > slot.mv ? (f.mv - slot.mv) * 0.5 : Math.abs(f.mv - slot.mv) * 1.5; s -= off; }
        else if (slot.role === 'ramp') s -= Math.max(0, f.mv - 3) * 0.7;
        else s -= Math.max(0, f.mv - (o.style === 'aggro' || o.style === 'tempo' ? 2 : 4)) * 0.5;
        if (slot.role && !f.creature) s += 0.5;
        return s;
      });
      if (!c) break;
      const f = facts(c);
      const copies = commanderDeck ? 1 : Math.min(have(c), f.legendary || f.mv >= 5 ? 2 : rng() < 0.7 ? 4 : 3);
      const qty = Math.min(copies, left(), slot.any ? copies : Math.max(slot.n, 2));
      put(c, qty); learn(c, qty); slot.n -= qty;
    }
  }
  const short = left();
  if (short > spells * 0.25) throw new DeckError(`Only ${spells - short} cards fit those choices, and the deck needs about ${spells}. Try more colours${o.ownedOnly ? ', or cards you don’t own' : o.autoOnly ? ', or cards that aren’t fully automated' : ''}.`);
  if (short > 0) notes.push(`Only ${spells - short} spells fit those choices, so ${short} extra land${short === 1 ? '' : 's'} fill the rest.`);

  addLands({ deck, put, size, colours, usable, have, maxOf, inColours, o, db, rng, notes, base: (c) => quality(c, facts(c)) + themeOf(c) * 0.4, commanderDeck });

  const main = [...deck.values()].map(({ card, qty, name }) => ({ card, qty, name }));
  const nonland = [...deck.values()].filter((e) => !facts(e.c).land);
  const label = themes[0] && nonland.some((e) => themes[0].score(e.c)) ? themes[0].label : null;
  return {
    name: (commander ? `${commander.name.split(/,| \/\/ /)[0]}${label ? ` ${label}` : ` ${style.name}`}` : [colours.map((c) => COLOUR[c]).join('-'), label, style.name].filter(Boolean).join(' ')).slice(0, 60),
    format: o.format, commander: commander?.id || null, partner: null, main, sideboard: [], notes, colours, style: o.style,
    theme: themes.length ? { names: themes.map((t) => t.label), fit: count(nonland.filter((e) => themeOf(e.c) > 0)), of: count(nonland) } : null,
  };
}

function best(list, score) {
  let top = null, at = -Infinity;
  for (const c of list) { const s = score(c); if (s > at) { at = s; top = c; } }
  return top;
}

// How good a card is by itself, about 0 to 4. The rank is how often Commander decks run it (1 = the most, EDHREC).
function quality(c, f) {
  let s = c.rank ? 2.6 * (1 - Math.log(c.rank) / Math.log(32000)) : 0.7;
  s += { mythic: 0.35, rare: 0.25, uncommon: 0.1 }[c.rarity] || 0;
  if (f.creature) {
    const p = Number(front(c).pt?.[0]), t = Number(front(c).pt?.[1]);
    if (Number.isFinite(p + t)) s += Math.max(-1, Math.min(0.9, ((p + t) / 2 - f.mv) * 0.4));
    if (!f.text) s -= 0.5;
    if (/\b(flying|haste|deathtouch|double strike|trample|lifelink|first strike|menace|hexproof|vigilance)\b/.test(f.text)) s += 0.3;
    if (/\bdefender\b|can't (attack|block)\b(?! you)/.test(f.text)) s -= 0.6;
  }
  if (/skip your|you lose the game|sacrifice .{1,40} unless|at the beginning of your upkeep, (sacrifice|pay)/.test(f.text)) s -= 0.8;
  if (!f.roles.includes('removal') && /(destroy|exile) target (artifact|enchantment)/.test(f.text)) s -= 0.7; // often has nothing to hit
  return s + Math.min(0.6, f.roles.length * 0.25);
}
// Heavy costs are hard to pay with more colours.
const castable = (f, colours) => (colours.length < 2 ? 0 : -Object.values(f.pips).reduce((s, n) => s + Math.max(0, n - (colours.length > 2 ? 1 : 2)) * 0.7, 0));

// No colours asked for: with a theme, a pair with plenty of it; otherwise any pair.
function surpriseColours(usable, themeOf, o, rng, db) {
  for (const e of o.keep) { const id = db.get(e.card)?.identity; if (id?.length) return WUBRG.filter((c) => id.includes(c)); }
  const themed = usable.map((c) => [c, themeOf(c)]).filter(([c, s]) => s > 0 && !facts(c).land);
  const pairs = WUBRG.flatMap((a, i) => WUBRG.slice(i + 1).map((b) => [a, b]));
  const room = (p) => usable.filter((c) => !facts(c).land && (c.identity || []).every((x) => p.includes(x))).length;
  const roomy = pairs.filter((p) => room(p) >= 30);
  const value = (p) => themed.filter(([c]) => (c.identity || []).length && c.identity.every((x) => p.includes(x))).map(([c, s]) => s + quality(c, facts(c))).sort((a, b) => b - a).slice(0, 30).reduce((s, n) => s + n, 0);
  const values = (roomy.length ? roomy : pairs).map((p) => ({ p, v: value(p) }));
  const top = Math.max(...values.map((x) => x.v)) || 1;
  return best(values, (x) => (x.v / top) * 2 + rng()).p;
}

// The lands: some that make two or more of the colours, then basics split by the coloured mana in the costs.
function addLands({ deck, put, size, colours, usable, have, maxOf, inColours, o, db, rng, notes, base, commanderDeck }) {
  const need = {};
  for (const e of deck.values()) for (const [k, n] of Object.entries(facts(e.c).pips)) need[k] = (need[k] || 0) + n * e.qty;
  let room = size - count([...deck.values()]);
  if (colours.length > 1) {
    let most = Math.min(Math.round(room * (commanderDeck ? 0.2 : 0.17) * colours.length), room - colours.length * 2) - count([...deck.values()].filter((e) => facts(e.c).land && !isBasic(e.c)));
    const makes = (c) => (!commanderDeck && /opponents? controls? could produce/.test(facts(c).text) ? [] : c.produces || []).filter((x) => colours.includes(x)).length;
    const slow = (c) => /enters tapped/.test(facts(c).text.replace(/unless[^.]*|you may pay[^.]*\. if you don't[^.]*/g, '')) && !/enters tapped unless/.test(facts(c).text);
    const duals = usable.filter((c) => facts(c).land && !isBasic(c) && !deck.has(c.id) && inColours(c) && makes(c) > 1)
      .map((c) => [base(c) + makes(c) * 0.6 - (slow(c) ? (o.style === 'aggro' || o.style === 'tempo' ? 1.5 : 0.7) : 0) + rng() * 0.6, c]).sort((a, b) => b[0] - a[0]);
    for (const [, c] of duals) {
      if (most <= 0) break;
      const n = Math.min(most, maxOf(c), have(c));
      put(c, n); most -= n; room -= n;
    }
  }
  if (!colours.length) {
    const wastes = db.named('Wastes');
    if (!wastes) throw new DeckError('A colourless deck needs Wastes, which isn’t in the card data');
    put(wastes, room); return;
  }
  const total = colours.reduce((s, c) => s + (need[c] || 0), 0) || 1;
  const floor = colours.length > 1 ? Math.min(3, Math.floor(room / colours.length)) : 0;
  const share = colours.map((c) => ({ c, n: floor, want: ((need[c] || 0) / total) * room }));
  for (let i = floor * colours.length; i < room; i++) best(share, (x) => x.want - x.n).n++;
  for (const { c, n } of share) {
    const basic = db.named(BASIC[c]);
    if (!basic) throw new DeckError(`${BASIC[c]} isn’t in the card data`);
    if (n > 0) put(basic, n);
  }
}
