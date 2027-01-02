// The card frame: draws any card (real or custom) as an HTML/CSS card at the real 63:88 ratio, in the
// style of a modern (2015+) printed card. Everything is our own drawing (CSS gradients, shared SVG data
// URIs); the only images per card are the art and the mana/set symbols.
//
//   renderCard(card, { size: 'hand' | 'hover' | 'battlefield' | 'stack' | 'preview', face: 0, status, extraClass })
//   renderCardBack(size)
//
// `card` is the compact card from /api/cards (see server/scryfall/index.js). Text is always inserted as
// text (escaped), never as HTML from the card. Everything inside a card is positioned in container units
// (1cqw = 1% of the card's width), so one component serves every size in DESIGN.md.

import { isDungeon, roomBox } from './dungeon-map.js';
import { backOf } from './sleeves.js';
import { backImage } from './card-back.js';

export const SIZES = {
  hand: [180, 251], hover: [244, 340], battlefield: [120, 168], stack: [100, 140], preview: [488, 680],
};
// sizes too small to read rules text: show name, art, P/T or loyalty and keyword glyphs instead
const COMPACT = new Set(['battlefield', 'stack']);
// minimum rules-text size in px where text is meant to be read
const TEXT_FLOOR = { hover: 9.5, preview: 12 };

// Keywords underlined as right-clickable (the glossary itself arrives in M1).
export const GLOSSARY_TERMS = ['flying', 'reach', 'first strike', 'double strike', 'deathtouch', 'lifelink', 'trample', 'vigilance', 'haste',
  'menace', 'defender', 'hexproof', 'indestructible', 'flash', 'ward', 'prowess', 'scry', 'surveil', 'mill', 'fight', 'proliferate',
  'sacrifice', 'exile', 'counter', 'token', 'equip', 'enchant', 'convoke', 'kicker', 'flashback', 'cycling', 'landfall', 'protection',
  'shroud', 'mana value', 'transform', 'investigate', 'treasure', 'food', 'clue'];

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const cssUrl = (u) => `url("${String(u).replace(/["\\\n]/g, (c) => `\\${c === '\n' ? 'a ' : c}`)}")`;

// "{W/U}" -> "WU.svg" (same rule as the server's symbolFile)
export const symbolFile = (sym) => `${sym.replace(/[{}]/g, '').replace(/\//g, '').replace(/[^A-Za-z0-9½∞-]/g, '_') || 'blank'}.svg`;

const SYM_RE = /\{([A-Za-z0-9/½∞-]{1,8})\}/g;
export const hasSymbols = (text) => typeof text === 'string' && text.search(SYM_RE) >= 0;
// For a tooltip, which can only hold plain text: "ward {4}" -> "ward 4", "{T}: Add {C}{C}" -> "Tap: Add CC".
export const symbolWords = (text) => String(text ?? '').replace(SYM_RE, (m, s) => (s === 'T' ? 'Tap' : s === 'Q' ? 'Untap' : s));

// Mana/tap symbols as icons; a styled text pip if the SVG isn't cached yet.
export function symbolsHTML(text) {
  return esc(text).replace(SYM_RE, (m, inner) => {
    const sym = `{${inner}}`;
    return `<img class="ms" src="/symbols/${encodeURIComponent(symbolFile(sym))}" alt="${esc(sym)}" title="${esc(sym)}" draggable="false" onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:'ms ms-fallback',textContent:'${esc(inner).replace(/'/g, '')}'}))">`;
  });
}

const TERM_RE = new RegExp(`\\b(${GLOSSARY_TERMS.map((t) => t.replace(/ /g, '\\s')).join('|')})\\b`, 'gi');

// One line of rules text -> HTML: symbols, italic reminder text, underlined glossary terms.
function lineHTML(para, kw) {
  return para.split(/(\([^)]*\))/g).map((chunk) => {
    const isReminder = /^\(.*\)$/.test(chunk);
    let html = symbolsHTML(chunk);
    html = html.replace(/(<img[^>]*>)|([^<]+)/g, (m, img, txt) => img || txt.replace(TERM_RE, (t) => `<span class="kw${kw.has(t.toLowerCase()) ? ' kw-own' : ''}" data-term="${esc(t.toLowerCase())}">${t}</span>`));
    return isReminder ? `<i class="reminder">${html}</i>` : html;
  }).join('');
}

// Rules text -> HTML: paragraphs, symbols, italic reminder text, underlined glossary terms.
export function rulesHTML(text, { keywords = [] } = {}) {
  if (!text) return '';
  const kw = new Set(keywords.map((k) => k.toLowerCase()));
  return text.split('\n').map((para) => `<p>${lineHTML(para, kw)}</p>`).join('');
}

// Flavor text is italic; Scryfall marks words set upright inside it (*Bounty*) with asterisks.
const flavorHTML = (flavor) => (flavor ? `<p class="flavor">${esc(flavor).replace(/\*([^*\n]+)\*/g, '<span class="fl-up">$1</span>').replace(/\n/g, '<br>')}</p>` : '');

/* ---------- colour schemes ---------- */

const WUBRG = 'WUBRG';
// the printed left/right order of a colour pair (allied, then enemy pairs)
const PAIRS = ['WU', 'UB', 'BR', 'RG', 'GW', 'WB', 'UR', 'BG', 'RW', 'GU'];
function pairOrder(a, b) {
  return PAIRS.includes(a + b) ? [a, b] : PAIRS.includes(b + a) ? [b, a] : [a, b];
}
const coloursIn = (cost) => [...new Set((String(cost || '').match(/\{[^}]+\}/g) || []).flatMap((s) => [...s].filter((ch) => WUBRG.includes(ch))))];

const v = (k, part) => `var(--cf-${k}-${part})`;
const mix = (a, b, pct) => `color-mix(in srgb, ${a} ${pct}%, ${b})`;
const PARTS = ['frame', 'plate', 'box', 'pin'];

// Frame colours as CSS variables (--frame/--frame2, --plate/--plate2, --box/--box2, --pin/--pin2; the
// "2" is the right-hand side of split frames) plus classes for the frame's material.
export function frameScheme(face, card) {
  const type = face.type || '';
  const cost = face.cost ?? '';
  const cls = [];
  const s = {};
  const set = (part, left, right = left) => { s[part] = [left, right]; };
  const all = (k, k2 = k) => PARTS.forEach((p) => set(p, v(k, p), v(k2, p)));
  let colours = (face.colors ?? card.colors ?? []).filter((c) => WUBRG.includes(c));
  const fromCost = coloursIn(cost);
  if (colours.length === 2) colours = pairOrder(...colours);
  else if (fromCost.length === colours.length) colours = fromCost.length === 2 ? pairOrder(...fromCost) : fromCost;
  const lower = colours.map((c) => c.toLowerCase());
  if (/\bLand\b/.test(type) && !colours.length) {
    cls.push('fc-land');
    const made = WUBRG.split('').filter((c) => (card.produces || []).includes(c));
    const m = made.length === 2 ? pairOrder(...made).map((c) => c.toLowerCase()) : made.map((c) => c.toLowerCase());
    if (!m.length || m.length > 2) {
      all('l');
      if (m.length > 2) { set('plate', v('gold', 'plate')); set('pin', v('gold', 'pin')); set('box', mix(v('gold', 'box'), v('l', 'box'), 55)); }
    } else {
      const [a, b = a] = m;
      // the colour of the mana leads; the land's earthy brown only tempers it, so the two halves of a
      // dual land read clearly as two colours
      set('frame', mix(v(a, 'frame'), v('l', 'frame'), 84), mix(v(b, 'frame'), v('l', 'frame'), 84));
      // plates take a little of the frame colour too, so each half's identity carries into the plates
      if (m.length === 2) set('plate', mix(v(a, 'plate'), v(a, 'frame'), 78), mix(v(b, 'plate'), v(b, 'frame'), 78));
      else set('plate', v(a, 'plate'), v(b, 'plate'));
      set('box', mix(v(a, 'box'), v('l', 'box'), 82), mix(v(b, 'box'), v('l', 'box'), 82));
      set('pin', v(a, 'pin'), v(b, 'pin'));
      if (m.length === 2) cls.push('fc-split');
    }
    return { cls, s, colours: m };
  }
  const hybrid = colours.length === 2 && /\{[WUBRG]\/[WUBRG]\}/.test(cost) && !fromCost.some((c) => new RegExp(`\\{${c}\\}`).test(cost));
  if (hybrid) {
    const h = /\{([WUBRG])\/([WUBRG])\}/.exec(cost);
    const [a, b] = [h[1].toLowerCase(), h[2].toLowerCase()];
    all(a, b);
    cls.push('fc-split', 'fc-hybrid');
  } else if (colours.length > 2) {
    all('gold');
    cls.push('fc-gold');
  } else if (colours.length === 2) {
    all('gold');
    set('pin', v(lower[0], 'pin'), v(lower[1], 'pin'));
    cls.push('fc-gold', 'fc-split');
  } else if (colours.length === 1) {
    all(lower[0]);
  } else if (/\bArtifact\b/.test(type) || /\bVehicle\b/.test(type)) {
    all('a');
  } else {
    all('c');
    cls.push('fc-colorless');
  }
  // coloured artifacts keep the coloured plates and text box, in a metal frame
  if (colours.length && /\bArtifact\b/.test(type)) { set('frame', v('a', 'frame')); cls.push('fc-artifact'); }
  if (!colours.length && /\bArtifact\b/.test(type)) cls.push('fc-artifact');
  return { cls, s, colours };
}
const schemeStyle = (s) => Object.entries(s).map(([k, [a, b]]) => `--${k}: ${a}; --${k}2: ${b};`).join(' ');

// Kept for callers that only want the colour class.
export function frameColour(face, card) {
  const { cls, s } = frameScheme(face, card);
  return { cls: cls.join(' '), style: schemeStyle(s) };
}

/* ---------- faces ---------- */

// Which face to draw: transform/modal cards have per-face data; split, flip and adventure cards draw as one card.
export function faceOf(card, i = 0) {
  const f = card.faces?.[i];
  const base = artBase(card);
  const cardArt = card.art || card.faces?.[0]?.art ? `${base}.jpg` : card.customArt;
  if (f && i && card.layout === 'flip') return { ...f, artUrl: cardArt, face: null, colors: f.colors ?? card.colors }; // flipped: its other half
  if (!f || card.layout === 'split' || card.layout === 'flip' || card.layout === 'adventure') {
    const main = card.layout === 'adventure' ? card.faces?.[0] : null;
    return {
      name: main?.name ?? card.name, cost: main?.cost ?? card.cost, type: main?.type ?? card.type,
      text: main ? main.text : card.text ?? card.faces?.map((x) => `${x.name}: ${x.text}`).join('\n'),
      flavor: main?.flavor ?? card.flavor, pt: main?.pt ?? card.pt, loyalty: card.loyalty, defense: card.defense,
      colors: card.colors, artUrl: cardArt, face: null,
    };
  }
  return { ...f, artUrl: f.art ? `${base}-${i}.jpg` : (card.art ? `${base}.jpg` : card.customArt), face: i, colors: f.colors ?? card.colors };
}
// Where a card's art lives: a chosen printing (artPrint, the deck's art variation) or the default one.
export const artBase = (card) => (card.artPrint && !card.artId ? `/art/p/${card.id}/${card.artPrint}` : `/art/${card.artId || card.id}`);
// The picture a card shows first, to load ahead of drawing it.
export const frontArt = (card) => faceOf(card, 0).artUrl;

/* ---------- shared SVG artwork (our own drawings) ---------- */

const svgUri = (svg) => `data:image/svg+xml,${encodeURIComponent(svg)}`;

// The sigil in empty art boxes: an eight-pointed compass rose in rings.
function sigilSVG(stroke, fill, opacity = 1) {
  const pts = (n, r1, r2, rot = 0) => Array.from({ length: n * 2 }, (_, i) => {
    const a = (Math.PI / n) * i + rot - Math.PI / 2;
    const r = i % 2 ? r2 : r1;
    return `${(50 + r * Math.cos(a)).toFixed(2)},${(50 + r * Math.sin(a)).toFixed(2)}`;
  }).join(' ');
  const ticks = Array.from({ length: 48 }, (_, i) => {
    const a = (Math.PI * 2 * i) / 48;
    const r1 = 40.5, r2 = i % 4 ? 42.2 : 43.6;
    return `M${(50 + r1 * Math.cos(a)).toFixed(2)} ${(50 + r1 * Math.sin(a)).toFixed(2)}L${(50 + r2 * Math.cos(a)).toFixed(2)} ${(50 + r2 * Math.sin(a)).toFixed(2)}`;
  }).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" opacity="${opacity}">
<g fill="none" stroke="${stroke}" stroke-width=".7"><circle cx="50" cy="50" r="46"/><circle cx="50" cy="50" r="44.6" stroke-width=".35"/><circle cx="50" cy="50" r="40"/><path d="${ticks}" stroke-width=".5"/><circle cx="50" cy="50" r="27" stroke-width=".45"/><circle cx="50" cy="50" r="11"/></g>
<polygon points="${pts(8, 38, 13, Math.PI / 8)}" fill="${fill}" fill-opacity=".45" stroke="${stroke}" stroke-width=".5"/>
<polygon points="${pts(4, 46, 9)}" fill="${fill}" stroke="${stroke}" stroke-width=".6"/>
<polygon points="${pts(4, 30, 7, Math.PI / 4)}" fill="${fill}" fill-opacity=".8" stroke="${stroke}" stroke-width=".5"/>
<path d="M50 4L50 96M4 50L96 50" stroke="${stroke}" stroke-width=".3" opacity=".7"/>
<circle cx="50" cy="50" r="5.2" fill="${stroke}"/><circle cx="50" cy="50" r="2.4" fill="${fill}"/>
</svg>`;
}
const SIGIL_ART = svgUri(sigilSVG('#ffffff', '#ffffff', 0.9));

// Small white glyphs for evergreen keywords, shown on compact (battlefield / stack) cards.
const KW_ICONS = {
  flying: 'M3 21c1-7 6-14 18-18-1 6-5 11-10 13l5-4-9 6 6-5-8 6z',
  'first strike': 'M19 2h3v3L11 16l2 2-2 2-2-2-4 4-2-2 4-4-2-2 2-2 2 2z',
  'double strike': 'M19 2h3v3L11 16l2 2-2 2-2-2-4 4-2-2 4-4-2-2 2-2 2 2zM5 2H2v3l5 5 2-2z',
  deathtouch: 'M12 2a8.5 8.5 0 0 0-8.5 8.5c0 3 1.5 5.4 3.8 6.6V21h9.4v-3.9c2.3-1.2 3.8-3.6 3.8-6.6A8.5 8.5 0 0 0 12 2zM6.6 11.2a2.2 2.2 0 1 0 4.4 0 2.2 2.2 0 1 0-4.4 0zm6.4 0a2.2 2.2 0 1 0 4.4 0 2.2 2.2 0 1 0-4.4 0z',
  lifelink: 'M12 21C5 15.5 2 11.8 2 8a4.8 4.8 0 0 1 10-1.6A4.8 4.8 0 0 1 22 8c0 3.8-3 7.5-10 13z',
  vigilance: 'M1 12c3-5.6 6.8-8 11-8s8 2.4 11 8c-3 5.6-6.8 8-11 8S4 17.6 1 12zm7.6 0a3.4 3.4 0 1 0 6.8 0 3.4 3.4 0 1 0-6.8 0z',
  haste: 'M14 1 4 14h7l-2 9 11-13h-7z',
  trample: 'M2 4l9 8-9 8v-5l4-3-4-3zm10 0 9 8-9 8v-5l4-3-4-3z',
  reach: 'M3 21C3 9 9 4 19 4l-2-2h6v6l-2-2C12 6 6 11 6 21z',
  menace: 'M1 3c3 8 6.5 11 11 11s8-3 11-11c-3 5-6.5 7-11 7S4 8 1 3zm6 14h10v4H7z',
  hexproof: 'M12 1l10 4v6c0 6-4.3 10.3-10 12C6.3 21.3 2 17 2 11V5zm0 6-4 2.3v4.6l4 2.3 4-2.3V9.3z',
  ward: 'M12 1l10 4v6c0 6-4.3 10.3-10 12C6.3 21.3 2 17 2 11V5zm0 4L5 7.8V11c0 4.2 2.8 7.4 7 8.8z',
  indestructible: 'M12 1l10 8-10 14L2 9zm0 4.2L6.4 9.4 12 17.3l5.6-7.9z',
  defender: 'M2 4h20v5H2zm0 6h9v5H2zm11 0h9v5h-9zM2 16h20v5H2z',
  flash: 'M12 1l2.6 7.4H22l-6 4.6 2.3 7.6L12 16l-6.3 4.6L8 13 2 8.4h7.4z',
  protection: 'M12 1l10 4v6c0 6-4.3 10.3-10 12C6.3 21.3 2 17 2 11V5zM10.6 6.5v4.1H6.5v2.8h4.1v4.1h2.8v-4.1h4.1v-2.8h-4.1V6.5z',
  shroud: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm0 3a7 7 0 0 1 5.6 11.2L7.8 6.4A7 7 0 0 1 12 5zM6.4 7.8l9.8 9.8A7 7 0 0 1 6.4 7.8z',
  prowess: 'M12 1.5l2.2 5.6 5.8-1.6-3.3 5 4.8 3.4-6 .5.6 6-4.1-4.4-4.1 4.4.6-6-6-.5 4.8-3.4-3.3-5 5.8 1.6z',
  infect: 'M12 2s7 8 7 13a7 7 0 0 1-14 0c0-5 7-13 7-13zm-3 12.5a1.6 1.6 0 1 0 3.2 0 1.6 1.6 0 1 0-3.2 0zm3.6-3.2a1.1 1.1 0 1 0 2.2 0 1.1 1.1 0 1 0-2.2 0z',
  toxic: 'M12 2s7 8 7 13a7 7 0 0 1-14 0c0-5 7-13 7-13zm-3 12.5a1.6 1.6 0 1 0 3.2 0 1.6 1.6 0 1 0-3.2 0z',
  landwalk: 'M7 2.5c2 0 3 2 3 4.5S9 11.5 7 11.5 4 9.5 4 7s1-4.5 3-4.5zM5 13h4.5v2.5a2.2 2.2 0 0 1-4.5 0zm12-5.5c2 0 3 2 3 4.5s-1 4.5-3 4.5-3-2-3-4.5 1-4.5 3-4.5zM14.8 18h4.5v2.5a2.2 2.2 0 0 1-4.5 0z',
};
const KW_ORDER = ['flying', 'first strike', 'double strike', 'deathtouch', 'lifelink', 'trample', 'vigilance', 'haste', 'menace', 'reach', 'hexproof', 'shroud', 'ward', 'protection', 'indestructible', 'infect', 'toxic', 'prowess', 'landwalk', 'defender', 'flash'];
// which icon a keyword wears ("Swampwalk" walks like any landwalk; "protection from red" is protection)
export const kwIconSVG = (k) => { const d = KW_ICONS[kwIconKey(k)]; return d ? `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}" fill-rule="evenodd"/></svg>` : ''; };
export const kwIconKey = (k) => { const s = String(k).toLowerCase(); return /walk$/.test(s) ? 'landwalk' : /^protection\b/.test(s) ? 'protection' : /^toxic\b/.test(s) ? 'toxic' : /^ward\b/.test(s) ? 'ward' : s; };
function kwRowHTML(card, f) {
  // keyword (as the card words it) by icon: "Swampwalk" under landwalk
  const byIcon = new Map();
  for (const k of card.keywords || []) { const key = kwIconKey(k); if (KW_ICONS[key] && !byIcon.has(key)) byIcon.set(key, String(k).toLowerCase()); }
  // the face's own text decides on double-faced cards
  const text = (f.text || '').toLowerCase();
  // keywords it gained on the battlefield (card.grantedKeywords, from the table) come first and glow
  const gained = new Set((card.grantedKeywords || []).map((k) => kwIconKey(k)));
  const all = KW_ORDER.filter((k) => byIcon.has(k) && (f.face == null || card.liveKeywords || new RegExp(`\\b${byIcon.get(k)}\\b`).test(text)))
    .filter((k) => !(k === 'first strike' && byIcon.has('double strike')))
    .sort((x, y) => gained.has(y) - gained.has(x));
  if (!all.length) return '';
  // room for 3 beside a P/T box (4 without); past that, a "+N" that names the rest
  const room = f.pt || f.loyalty != null || f.defense != null ? 3 : 4;
  const list = all.length > room ? all.slice(0, room - 1) : all;
  const rest = all.slice(list.length);
  const name = (k) => { const w = byIcon.get(k); return w[0].toUpperCase() + w.slice(1); };
  return `<div class="cf-kwrow">${list.map((k) => `<span class="kwi${gained.has(k) ? ' gained' : ''}" data-kw="${esc(byIcon.get(k))}" title="${esc(symbolWords(name(k)))}${gained.has(k) ? ' (gained)' : ''}"><svg viewBox="0 0 24 24"><path d="${KW_ICONS[k]}" fill-rule="evenodd"/></svg></span>`).join('')}${rest.length ? `<span class="kwi kwi-more${rest.some((k) => gained.has(k)) ? ' gained' : ''}" data-kw-more="${esc(rest.map((k) => byIcon.get(k)).join('|'))}" title="${esc(`Also: ${rest.map(name).join(', ')}`)}">+${rest.length}</span>` : ''}</div>`;
}

// Double-faced indicator in the title bar: sun on the front, moon on the back.
const DFC_ICON = [
  '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4.6"/><path d="M12 1.5v4M12 18.5v4M1.5 12h4M18.5 12h4M4.6 4.6l2.8 2.8M16.6 16.6l2.8 2.8M4.6 19.4l2.8-2.8M16.6 7.4l2.8-2.8" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></svg>',
  '<svg viewBox="0 0 24 24"><path d="M15.5 2.5a9.6 9.6 0 1 0 6 16.6A8 8 0 0 1 15.5 2.5z"/></svg>',
];

/* ---------- pieces ---------- */

const STATUS_LABEL = { full: 'Fully scripted', partial: 'Partly scripted', manual: 'Manual (sandbox)' };
const RARITY_LETTER = { common: 'C', uncommon: 'U', rare: 'R', mythic: 'M', special: 'S', bonus: 'B' };

// Token sets ("tmkm") rarely have their own symbol: use the parent set's ("mkm"). A set whose icon
// can't be loaded is remembered and its icons removed, so the type line never shows an empty box.
const missingSets = new Set();
const probedSets = new Set();
function iconSet(card) {
  const set = String(card.set || '').toLowerCase();
  if (!/^[a-z0-9]{2,6}$/.test(set)) return '';
  return card.token && /^t[a-z0-9]{3,5}$/.test(set) ? set.slice(1) : set;
}
// a custom set's icon is a file beside it (server/sets-store.js)
function iconUrl(card) {
  if (card.custom) return /^[a-z0-9-]+$/.test(card.set || '') && /^[a-z0-9_-]+\.(?:svg|webp|png)$/i.test(card.custom.icon || '') ? `/sets/${card.set}/${card.custom.icon}` : '';
  const set = iconSet(card);
  return set && `/seticons/${set}.svg`;
}
function probeSet(url) {
  if (probedSets.has(url) || typeof Image === 'undefined') return;
  probedSets.add(url);
  const img = new Image();
  img.onerror = () => {
    missingSets.add(url);
    for (const el of document.querySelectorAll(`.set-icon[data-icon="${url}"]`)) el.remove();
  };
  img.src = url;
}
function setIconHTML(card) {
  const url = iconUrl(card);
  if (!url || missingSets.has(url)) return '';
  probeSet(url);
  return `<span class="set-icon rarity-${esc(card.rarity || 'common')}" data-icon="${url}" style="--icon: url('${url}')" title="${esc(card.setName || card.set)}${card.rarity ? ` · ${esc(card.rarity)}` : ''}"></span>`;
}

function titleHTML(f, card, { dfc = null, cost = true } = {}) {
  const ind = dfc != null ? `<span class="cf-dfc dfc-${dfc ? 'back' : 'front'}" title="Double-faced: ${dfc ? 'back' : 'front'} face">${DFC_ICON[dfc ? 1 : 0]}</span>` : '';
  return `<div class="cf-title">${ind}<span class="cf-name">${esc(f.name)}</span>${cost && f.cost ? `<span class="cf-cost">${symbolsHTML(f.cost)}</span>` : ''}</div>`;
}

let artLoading = 'lazy';
function artHTML(f, extra = '', card = null) {
  // tokens keep their emblem under the image, shown if the art is missing or fails to load
  const emblem = card?.token ? tokenEmblemHTML(f, card) : '';
  const fail = `this.parentNode.classList.add('cf-noart'${emblem ? ",'cf-emblem'" : ''});this.remove()`;
  return `<div class="cf-art${f.artUrl ? '' : ` cf-noart${emblem ? ' cf-emblem' : ''}`}${extra}">${f.artUrl ? `<img src="${esc(f.artUrl)}" alt="" loading="${artLoading}" draggable="false" onerror="${fail}">` : ''}${emblem}</div>`;
}

// Tokens made in the sandbox have no art: draw an engraved medallion with an emblem for the token's
// kind (treasure, clue, food, blood, creature…) and its subtype lettered underneath, so the art box
// looks intentional rather than empty. The SVGs are shared data URIs (one image per kind, cached).
const EMBLEM_PATHS = {
  // faceted gem
  treasure: '<path d="M32 30h36l10 13-28 31-28-31z"/><path d="M22 43h56M41 30l-6 13 15 31 15-31-6-13M35 43l15-13 15 13" stroke-width="1.1"/>',
  // magnifying glass
  clue: '<circle cx="44" cy="44" r="16"/><circle cx="44" cy="44" r="11" stroke-width="1"/><path d="M56 56l16 16" stroke-width="5" stroke-linecap="round"/><path d="M38 37a9 9 0 0 1 9-4" stroke-width="1"/>',
  // apple
  food: '<path d="M50 34c-8-6-24-4-24 13 0 15 11 27 18 27 3 0 4-2 6-2s3 2 6 2c7 0 18-12 18-27 0-17-16-19-24-13z"/><path d="M50 34c0-6 2-10 6-13M51 30c4-6 11-7 15-5-3 5-9 7-15 5z" stroke-width="1.2"/>',
  // drop
  blood: '<path d="M50 22c9 14 18 24 18 35a18 18 0 0 1-36 0c0-11 9-21 18-35z"/><path d="M41 58a9 9 0 0 0 8 9" stroke-width="1.1"/>',
  // crossed swords on a shield
  creature: '<path d="M50 20l24 8v18c0 16-10 26-24 32-14-6-24-16-24-32V28z"/><path d="M50 26l18 6v14c0 12-7 20-18 25-11-5-18-13-18-25V32z" stroke-width="1"/><path d="M38 36l24 26M62 36L38 62M35 58l8 8M65 58l-8 8" stroke-width="1.6" stroke-linecap="round"/>',
  // eight-pointed star
  other: '<path d="M50 20l6 22 22 8-22 8-6 22-6-22-22-8 22-8z"/><path d="M50 34l4 12 12 4-12 4-4 12-4-12-12-4 12-4z" stroke-width="1"/>',
};
const emblemCache = new Map();
function emblemUri(kind) {
  if (!emblemCache.has(kind)) {
    const ticks = Array.from({ length: 60 }, (_, i) => {
      const a = (Math.PI * 2 * i) / 60, r1 = 44, r2 = i % 5 ? 45.6 : 47;
      return `M${(50 + r1 * Math.cos(a)).toFixed(2)} ${(50 + r1 * Math.sin(a)).toFixed(2)}L${(50 + r2 * Math.cos(a)).toFixed(2)} ${(50 + r2 * Math.sin(a)).toFixed(2)}`;
    }).join('');
    emblemCache.set(kind, svgUri(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><g fill="none" stroke="#f3e6c8" stroke-linejoin="round">
<circle cx="50" cy="50" r="48.4" stroke-width=".8" stroke-opacity=".75"/><path d="${ticks}" stroke-width=".5" stroke-opacity=".6"/><circle cx="50" cy="50" r="42.6" stroke-width=".5" stroke-opacity=".55"/>
<circle cx="50" cy="50" r="38" stroke-width="1.1" fill="#000" fill-opacity=".16"/>
<g stroke-width="1.8" fill="#f3e6c8" fill-opacity=".1">${EMBLEM_PATHS[kind]}</g></g></svg>`));
  }
  return emblemCache.get(kind);
}
function tokenEmblemHTML(f, card) {
  const type = f.type || card.type || '';
  const name = String(f.name || card.name || '');
  const kind = /\bTreasure\b/i.test(`${type} ${name}`) ? 'treasure' : /\bClue\b/i.test(`${type} ${name}`) ? 'clue' : /\bFood\b/i.test(`${type} ${name}`) ? 'food'
    : /\bBlood\b/i.test(`${type} ${name}`) ? 'blood' : /\bCreature\b/.test(type) || f.pt ? 'creature' : 'other';
  const sub = (type.split(/\s+[—-]\s+/)[1] || type.replace(/\bToken\b/, '').trim() || name).trim();
  return `<span class="cf-emblem-mark" style="background-image: url('${emblemUri(kind)}')"></span><span class="cf-emblem-label">${esc(sub)}</span>`;
}

const typeHTML = (f, card) => `<div class="cf-type"><span class="cf-typeline">${esc(f.type || '')}</span>${setIconHTML(card)}</div>`;

function statsHTML(f, type) {
  if (f.pt) return `<div class="cf-pt${/\bVehicle\b/.test(type) ? ' cf-vehicle' : ''}"><span>${esc(f.pt[0])}/${esc(f.pt[1])}</span></div>`;
  if (f.loyalty != null) return `<div class="cf-loyalty"><span>${esc(f.loyalty)}</span></div>`;
  if (f.defense != null) return `<div class="cf-defense"><span>${esc(f.defense)}</span></div>`;
  return '';
}

function footHTML(card, status) {
  const r = RARITY_LETTER[card.rarity] || '';
  const set = card.custom ? String(card.setName || card.set).toUpperCase() : card.set ? String(card.set).toUpperCase() : card.token ? 'TOKEN' : 'CUSTOM';
  return `<div class="cf-foot"><div class="cf-info"><span>${r ? `${r} · ` : ''}${esc(set)}${card.token ? '' : ' · EN'}</span><span class="cf-artist">${card.artist ? `Illus. ${esc(card.artist)}` : '&nbsp;'}</span></div>${statusHTML(status)}</div>`;
}
const statusHTML = (status) => `<span class="status status-${esc(status)}" title="${esc(STATUS_LABEL[status] || status)}">${esc(String(status)[0]?.toUpperCase() || '?')}</span>`;

/* ---------- card kinds ---------- */

function kindOf(card, f) {
  const t = f.type || '';
  if (card.layout === 'split' && card.faces?.length === 2) return 'split';
  if (card.layout === 'adventure' && card.faces?.length === 2) return 'adventure';
  if (/\bPlaneswalker\b/.test(t)) return 'planeswalker';
  if (/\bSaga\b/.test(t) && card.layout === 'saga') return 'saga';
  if (/\bBasic\b/.test(t) && /\bLand\b/.test(t)) return 'basic';
  return 'normal';
}

function rulesBox(f, card, extra = '') {
  return `<div class="cf-text${extra}"><div class="cf-rules">${rulesHTML(f.text, { keywords: card.keywords })}${flavorHTML(f.flavor)}</div></div>`;
}

// Planeswalker text: one row per ability, with the loyalty cost in a badge on the left.
function pwTextHTML(f, card) {
  const kw = new Set((card.keywords || []).map((k) => k.toLowerCase()));
  const rows = String(f.text || '').split('\n').filter(Boolean).map((line) => {
    const m = /^([+−-]?(?:\d+|X)):\s*(.*)$/.exec(line);
    if (!m) return `<div class="pw-row pw-static"><p>${lineHTML(line, kw)}</p></div>`;
    const cost = m[1].replace('-', '−');
    const dir = cost.startsWith('+') ? 'up' : cost.startsWith('−') ? 'down' : 'zero';
    return `<div class="pw-row"><span class="pw-cost pw-${dir}"><b>${esc(cost)}</b></span><p>${lineHTML(m[2], kw)}</p></div>`;
  });
  return `<div class="cf-text cf-pwtext" data-floor=".82"><div class="cf-rules">${rows.join('')}</div></div>`;
}

// Saga text: reminder first, then each chapter with its roman numerals in hexagons on the left.
function sagaTextHTML(f, card) {
  const kw = new Set((card.keywords || []).map((k) => k.toLowerCase()));
  const rows = String(f.text || '').split('\n').filter(Boolean).map((line) => {
    const m = /^((?:[IVX]+)(?:,\s*[IVX]+)*)\s+—\s+(.*)$/.exec(line);
    if (!m) return `<div class="saga-row saga-reminder"><p>${lineHTML(line, kw)}</p></div>`;
    const nums = m[1].split(/,\s*/).map((n) => `<span class="saga-num">${esc(n)}</span>`).join('');
    return `<div class="saga-row"><span class="saga-nums">${nums}</span><p>${lineHTML(m[2], kw)}</p></div>`;
  });
  return `<div class="cf-text cf-sagatext" data-floor=".75"><div class="cf-rules">${rows.join('')}${flavorHTML(f.flavor)}</div></div>`;
}

function basicTextHTML(card) {
  const made = (card.produces || []).filter((c) => WUBRG.includes(c) || c === 'C');
  const sym = made.length === 1 ? made[0] : 'C';
  return `<div class="cf-text cf-basictext"><img class="ms cf-basic-sym" src="/symbols/${sym}.svg" alt="{${sym}}" draggable="false"></div>`;
}

/* ---------- rendering ---------- */

export function renderCard(card, { size = 'hand', face = 0, status = card.status || 'manual', extraClass = '', eager = false } = {}) {
  // game objects (e.g. tokens made in the sandbox) may carry `types` instead of `type`
  if (!card.type && card.types) card = { ...card, type: card.types };
  if (!card.token && /\bToken\b/.test(card.type || '')) card = { ...card, token: true };
  const f = faceOf(card, face);
  const [w] = SIZES[size] || SIZES.hand;
  // battlefield, stack and preview cards are always on screen: don't let lazy loading leave them blank
  artLoading = eager || COMPACT.has(size) || size === 'preview' ? 'eager' : 'lazy';
  const kind = kindOf(card, f);
  const compact = COMPACT.has(size);
  const type = f.type || '';
  const { cls, s, colours: cbColours = [] } = kind === 'split' ? { cls: [], s: {}, colours: coloursIn(card.cost) } : frameScheme(f, card);
  const dfc = card.faces?.length > 1 && f.face != null ? f.face : null;
  const legendary = /\bLegendary\b/.test(type);
  const classes = ['mtg-card', `size-${size}`, `k-${kind}`, ...cls];
  if (legendary) classes.push('legendary');
  if (compact) classes.push('compact');
  if (card.token) classes.push('token');
  if (/\bEnchantment\b/.test(type) && /\bCreature\b/.test(type)) classes.push('nyx');
  if (/\bVehicle\b/.test(type)) classes.push('vehicle');
  if (dfc) classes.push('dfc-back');
  if (f.pt || f.loyalty != null || f.defense != null) classes.push('has-stats');
  if (extraClass) classes.push(extraClass);
  // a chosen printing's own frame (server/game/view.js artStyle): borderless and full-art printings have
  // the art across the whole card; extended art reaches the frame's sides
  // (battlefield and stack cards too, where the name and power/toughness plates stay solid over the art)
  if (f.artUrl && kind !== 'split') {
    if (card.artStyle === 'borderless' || card.artStyle === 'fullart') classes.push('full-art');
    if (card.artStyle === 'fullart') classes.push('fa-bordered'); // full art keeps its black border; the text box goes
    else if (card.artStyle === 'extended' && !compact) classes.push('ext-art');
  }

  const el = document.createElement('div');
  el.className = classes.join(' ');
  let style = `--w: ${w}px; ${schemeStyle(s)}`;
  if (cls.includes('fc-colorless') && f.artUrl) style += ` --art: ${cssUrl(f.artUrl)};`;
  el.style.cssText = style;
  el.dataset.card = card.id || '';
  el.dataset.size = size;
  if (dfc != null) el.dataset.faces = card.faces.length;
  // colour-blind mode (html.colour-blind) shows these letters in a badge on readable sizes
  el.dataset.cb = cbColours.map((c) => c.toUpperCase()).join('') || 'C';

  const frame = '<div class="cf-frame"></div>';
  const crown = legendary ? '<div class="cf-crown"></div>' : '';
  if (compact) {
    el.innerHTML = `${frame}${crown}${titleHTML(f, card, { dfc, cost: false })}${artHTML(f, '', card)}${kwRowHTML(card, f)}${statsHTML(f, type)}<span class="cf-dot status-${esc(status)}" title="${esc(STATUS_LABEL[status] || status)}"></span>`;
  } else if (kind === 'split') {
    el.innerHTML = `${frame}${card.faces.map((h, i) => splitHalfHTML(card, h, i)).join('')}${footHTML(card, status)}`;
  } else {
    let body;
    if (kind === 'planeswalker') body = `${artHTML(f, '', card)}${typeHTML(f, card)}${pwTextHTML(f, card)}`;
    else if (kind === 'saga') body = `${artHTML(f, '', card)}${typeHTML(f, card)}${sagaTextHTML(f, card)}`;
    else if (kind === 'basic') body = `${artHTML(f, '', card)}${typeHTML(f, card)}${basicTextHTML(card)}`;
    else if (kind === 'adventure') body = `${artHTML(f, '', card)}${typeHTML(f, card)}${adventureHTML(card)}${rulesBox(f, card, ' cf-advmain')}`;
    else {
      const empty = !f.text && !f.flavor;
      if (empty) el.classList.add('no-text');
      body = `${artHTML(f, '', card)}${typeHTML(f, card)}${empty ? '' : rulesBox(f, card)}`;
      // transform fronts show the back face's power/toughness in grey, as printed
      // (small, in the reserved strip at the foot of the text box, left of the front's own stat box)
      const back = dfc === 0 && card.faces?.[1]?.pt;
      if (back && !compact) {
        el.classList.add('has-backpt');
        body += `<span class="cf-backpt" title="Back face: ${esc(back[0])}/${esc(back[1])}">${esc(back[0])}/${esc(back[1])}</span>`;
      }
    }
    el.innerHTML = `${frame}${crown}${titleHTML(f, card, { dfc })}${body}${statsHTML(f, type)}${footHTML(card, status)}`;
    // borderless and full-art printings: the real printed card on top (sharp and framed as printed);
    // our own frame stays underneath until it is here, and in case it can't be had. Only a preview is big enough for the PNG,
    // which is slow to come: the JPEG shows until then
    if (/^\/art\/p\/.*\.jpg$/.test(f.artUrl || '') && (card.artStyle === 'borderless' || card.artStyle === 'fullart')) {
      el.classList.add('real-image');
      el.insertAdjacentHTML('beforeend', `${['-large.jpg', ...(size === 'preview' ? ['-full.png'] : [])].map((end) => `<img class="cf-real" src="${esc(f.artUrl.replace(/\.jpg$/, end))}" alt="" loading="${artLoading}" draggable="false" onload="this.classList.add('here')" onerror="const c=this.parentNode;this.remove();if(!c.querySelector('.cf-real'))c.classList.remove('real-image')">`).join('')}`);
    }
    // a dungeon is a map: the printed card, with the room its player is in lit up (dungeonRoom, table/dungeon.js)
    if (isDungeon(type) && /^[0-9a-f-]{36}$/.test(card.id || '')) {
      const box = card.dungeonRoom != null && roomBox(f.name, card.dungeonRoom);
      el.classList.add('real-image');
      el.insertAdjacentHTML('beforeend', `<img class="cf-real" src="/art/${esc(card.id)}-card.jpg" alt="" loading="${artLoading}" draggable="false" onload="this.classList.add('here');this.parentNode.classList.add('map-shown')" onerror="this.parentNode.classList.remove('real-image');this.parentNode.querySelector('.cf-room')?.remove();this.remove()">`
        + (box ? `<span class="cf-room" style="left: ${box.left}; top: ${box.top}; width: ${box.width}; height: ${box.height}"></span>` : ''));
    }
  }
  fitWhenAttached(el);
  return el;
}

// One half of a split card (Fire // Ice): a complete small frame in the half's own colours.
function splitHalfHTML(card, h, i) {
  const hf = { ...h, colors: h.colors ?? coloursIn(h.cost), artUrl: null };
  const { cls, s } = frameScheme(hf, card);
  const art = card.art || card.faces?.[0]?.art ? `${artBase(card)}.jpg` : card.customArt;
  return `<div class="cf-half cf-half-${i} ${cls.join(' ')}" style="${schemeStyle(s)}">
    <div class="cf-frame"></div>${titleHTML(h, card)}
    <div class="cf-art${art ? '' : ' cf-noart'}">${art ? `<img src="${esc(art)}" alt="" loading="lazy" draggable="false" onerror="this.parentNode.classList.add('cf-noart');this.remove()">` : ''}</div>
    ${typeHTML(h, card)}${rulesBox(h, card, '" data-floor=".8')}</div>`;
}

// The adventure half of an adventure card, in the left of the text box.
function adventureHTML(card) {
  const a = card.faces[1];
  const { s } = frameScheme({ ...a, colors: coloursIn(a.cost) }, card);
  return `<div class="cf-text cf-adv" style="${schemeStyle(s)}" data-floor=".8">
    <div class="adv-head"><span class="adv-name">${esc(a.name)}</span><span class="adv-cost">${symbolsHTML(a.cost || '')}</span></div>
    <div class="adv-type">${esc(a.type || '')}</div>
    <div class="cf-rules">${rulesHTML(a.text, { keywords: card.keywords })}</div></div>`;
}

// The back of a card, for hands, libraries and face-down cards: its owner's (sleeves.js), painted by card-back.js. The finish
// (foil, stars and so on) is a layer over it in card-frame.css. px: how finely it is painted.
export function renderCardBack(size = 'hand', { extraClass = '', sleeve = null, px = undefined } = {}) {
  const [w] = SIZES[size] || SIZES.hand;
  const el = document.createElement('div');
  el.className = `mtg-card card-back size-${size}${extraClass ? ` ${extraClass}` : ''}`;
  const { a, finish } = backOf(sleeve);
  el.style.cssText = `--w: ${w}px;`;
  el.innerHTML = `<div class="cb-pic" style="background-color: #${a}"></div>${finish === 'matte' ? '' : `<div class="cb-fx fx-${finish}"></div>`}`;
  const pic = el.firstChild, image = backImage(sleeve, px), show = (url) => { if (url) pic.style.backgroundImage = `url("${url}")`; };
  if (image.url) show(image.url); else image.ready.then(show);
  el.painted = image.url ? null : image.ready;
  return el;
}

/* ---------- text fitting ---------- */

// Printed cards set rules text at one size and only shrink a crowded box, a little at a time. We do the
// same: every box starts at its CSS base size (a fixed share of the card's width, so neighbouring cards
// match), then, in order: one small step down keeping the flavor text; drop the flavor; tighten the
// paragraph spacing; then shrink in small fixed steps (so cards land on a few shared sizes, not on
// arbitrary pixel values), never below the readable floor for the size. If it still doesn't fit, the
// box scrolls. Names and type lines shrink before they are cut off.
const TEXT_STEPS = [1, 0.96, 0.92, 0.88, 0.85, 0.82, 0.79, 0.76, 0.73, 0.7, 0.66, 0.62, 0.58, 0.55, 0.52, 0.5];
export function fitText(el, size = el.dataset.size) {
  const compact = el.classList.contains('compact');
  for (const line of el.querySelectorAll('.cf-name, .cf-typeline, .adv-name')) fitLine(line, compact ? 0.76 : 0.55);
  if (compact) return;
  const width = el.getBoundingClientRect().width || SIZES[size]?.[0] || 180;
  for (const box of el.querySelectorAll('.cf-text')) {
    const rules = box.querySelector('.cf-rules');
    if (!rules) continue;
    const k = Number(box.dataset.floor || 1);
    const floor = (TEXT_FLOOR[size] ?? 0) * k;
    rules.style.fontSize = '';
    rules.classList.remove('no-flavor', 'tight');
    box.classList.remove('overflow');
    const base = parseFloat(getComputedStyle(rules).fontSize) || width * 0.044;
    const cs = getComputedStyle(box);
    const room = box.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom) + 1;
    const fits = () => rules.scrollHeight <= room;
    const setStep = (s) => { rules.style.fontSize = `${Math.max(floor, base * s).toFixed(2)}px`; };
    if (fits()) continue;
    const hasFlavor = !!rules.querySelector('.flavor');
    if (hasFlavor) {
      setStep(TEXT_STEPS[1]);
      if (fits()) continue;
      setStep(TEXT_STEPS[2]);
      if (fits()) continue;
      rules.style.fontSize = '';
      rules.classList.add('no-flavor');
      if (fits()) continue;
    }
    rules.classList.add('tight');
    if (fits()) continue;
    let ok = false;
    for (const s of TEXT_STEPS.slice(1)) {
      setStep(s);
      if (fits()) { ok = true; break; }
      if (base * s <= floor) break;
    }
    if (!ok) box.classList.add('overflow');
  }
}

// Long names and type lines shrink (to 55%, or 66% on compact cards) before they are cut off with an ellipsis.
function fitLine(line, limit) {
  line.style.fontSize = '';
  const base = parseFloat(getComputedStyle(line).fontSize);
  let px = base;
  while (line.scrollWidth > line.clientWidth + 0.5 && px > base * limit) { px -= 0.25; line.style.fontSize = `${px}px`; }
}

let observer = null;
function fitWhenAttached(el) {
  if (typeof ResizeObserver === 'undefined') return;
  observer ||= new ResizeObserver((entries) => { for (const e of entries) if (e.target.isConnected && e.contentRect.width) fitText(e.target); });
  observer.observe(el);
}
// the display fonts may arrive after the first fit, and they are wider than the fallbacks
if (typeof document !== 'undefined' && document.fonts) {
  const refitAll = () => { for (const el of document.querySelectorAll('.mtg-card[data-size]')) fitText(el); };
  document.fonts.addEventListener?.('loadingdone', refitAll);
  document.fonts.ready.then(refitAll);
}
