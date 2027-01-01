// Shared helpers for the table: DOM building, settings, card lookup, icons.
import * as frame from '../card-frame.js';
import { counterPT } from '../counters.js';
import { tokenWithArtNow } from '../token-art.js';

const frameBack = typeof frame.renderCardBack === 'function' ? frame.renderCardBack : null;

export const STEPS = ['untap', 'upkeep', 'draw', 'main1', 'beginCombat', 'attackers', 'blockers', 'damage', 'endCombat', 'main2', 'end', 'cleanup'];
export const STEP_LABEL = {
  untap: 'Untap', upkeep: 'Upkeep', draw: 'Draw', main1: 'Main 1', beginCombat: 'Combat', attackers: 'Attackers',
  blockers: 'Blockers', damage: 'Damage', endCombat: 'End combat', main2: 'Main 2', end: 'End step', cleanup: 'Cleanup',
};
export const COLORS = ['W', 'U', 'B', 'R', 'G', 'C'];
export const COLOR_NAME = { W: 'White', U: 'Blue', B: 'Black', R: 'Red', G: 'Green', C: 'Colourless' };
// seat colours: muted, distinguishable, warm-table friendly
export const SEAT_HUES = ['#c98a3c', '#4f9a95', '#8b6cc0', '#a9584a', '#5f8f4a', '#4a72a8', '#b8667f', '#9a8f3e']; // up to eight seats

export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

// Text for the table: "{4}", "{T}" and the like are shown as their symbols. In one span, so a flex or grid button keeps it as one piece.
export const textHTML = (v) => (frame.hasSymbols(v) ? `<span class="tb-sy">${frame.symbolsHTML(v)}</span>` : esc(v));
export function setText(el, v) { if (frame.hasSymbols(v)) el.innerHTML = textHTML(v); else el.textContent = v; }

// h('div.a.b', { attrs, on: {click} , style }, children...)
export function h(sel, props = {}, ...kids) {
  const [tag, ...cls] = sel.split('.');
  const el = document.createElement(tag || 'div');
  if (cls.length) el.className = cls.join(' ');
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'on') for (const [ev, fn] of Object.entries(v)) el.addEventListener(ev, fn);
    else if (k === 'style' && typeof v === 'object') for (const [sk, sv] of Object.entries(v)) { if (sk.startsWith('--')) el.style.setProperty(sk, sv); else el.style[sk] = sv; }
    else if (k === 'html') el.innerHTML = v;
    else if (k === 'text') setText(el, v);
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k === 'class') el.className += ` ${v}`;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  return el;
}

export const initials = (name = '?') => {
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  return (parts.length > 1 ? parts[0][0] + parts[parts.length - 1][0] : parts[0].slice(0, 2)).toUpperCase();
};

// ---- settings (settings.js owns the UI and the store; we only read) ----
export const KEY_DEFAULTS = { nextStep: 'Space', endTurn: 'E', draw: 'D', mill: 'M', scry: 'Y', shuffle: 'H', untapAll: 'U', undo: 'Z', tapHovered: 'T', hold: 'R', counter: 'C', fullControl: 'F', close: 'Escape' };
const DEFAULT_SETTINGS = { animation: 'normal', cardScale: 100, textScale: 100, colourBlind: false, reduceMotion: null, autoPay: true, autoConfirm: true, autoOrder: true, askMay: false };
// src: a settings object (from settings.js getSettings()) or nothing (read localStorage)
export function readSettings(src) {
  let s = src;
  if (!s) { try { s = JSON.parse(localStorage.getItem('mtg.settings') || '{}') || {}; } catch { s = {}; } }
  const out = { ...DEFAULT_SETTINGS, ...s };
  // stored as a percentage (80-130); accept an old 0.8-1.3 factor too
  let k = Number(out.cardScale) || 100;
  if (k <= 3) k *= 100;
  out.cardScale = Math.min(1.3, Math.max(0.8, k / 100));
  out.textScale = Math.min(1.5, Math.max(0.9, (Number(out.textScale) || 100) / 100));
  const sysReduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  out.reduce = out.reduceMotion == null ? sysReduce : !!out.reduceMotion;
  if (out.animation === 'off') out.reduce = true;
  out.duration = out.animation === 'off' ? 0 : out.animation === 'fast' ? 140 : 230;
  out.keybinds = { ...KEY_DEFAULTS, ...(s.keybinds || {}) };
  return out;
}

// 'Space', 'E', 'Shift+D', 'Escape' from a keydown (same names as settings.js)
export function keyName(e) {
  const k = e.key === ' ' ? 'Space' : e.key.length === 1 ? e.key.toUpperCase() : e.key;
  if (['Shift', 'Control', 'Alt', 'Meta'].includes(k)) return null;
  return `${e.ctrlKey ? 'Ctrl+' : ''}${e.altKey ? 'Alt+' : ''}${e.shiftKey && k.length > 1 ? 'Shift+' : ''}${k}`;
}
export const keyLabel = (k) => ({ Escape: 'Esc', ' ': 'Space', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→' }[k] || k || '');

export const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* full or blocked */ } },
};

// ---- cards ----
export function tokenCard(obj) {
  const t = obj.token || {};
  const types = t.types || 'Creature';
  // tokenWithArtNow: a real token printing's art once the lookup has found one (the table redraws then)
  return tokenWithArtNow({
    id: `token:${obj.uid}`, name: t.name || 'Token', cost: '', colors: t.colors || [], type: /token/i.test(types) ? types : `Token ${types}`,
    text: t.text || '', pt: t.pt ? t.pt.map(String) : undefined, keywords: [], layout: 'token', status: t.status || 'manual', isToken: true,
  });
}

// the card data for an object, or null when it is hidden (face-down and not ours)
export function cardOf(state, obj) {
  if (!obj) return null;
  if (obj.token && !obj.card) return tokenCard(obj);
  if (!obj.card) return null;
  const c = state.cards?.[obj.card];
  if (c) return obj.token ? tokenWithArtNow({ ...c, isToken: true }) : obj.art ? { ...c, artPrint: obj.art, ...(obj.artStyle && { artStyle: obj.artStyle }) } : c;
  if (obj.token) return tokenCard(obj);
  return { id: String(obj.card), name: String(obj.card), type: '', text: '', status: 'manual' };
}

export const typeOf = (card, face = 0) => (card?.faces?.[face]?.type && card.layout !== 'split' ? card.faces[face].type : card?.type) || '';
export const isLand = (card) => /\bLand\b/.test(typeOf(card)) && !/\bCreature\b/.test(typeOf(card));
export const isCreature = (card, face) => /\bCreature\b/.test(typeOf(card, face));
// What a permanent is right now (the server's live type: a planeswalker that became a creature, an
// animated land), else what its card says.
export const objType = (card, obj) => obj?.live?.type || typeOf(card, obj?.face || 0);
export const isCreatureObj = (card, obj) => (obj?.live ? !!obj.live.creature : isCreature(card, obj?.face));
export const isPermanentCard = (card) => /\b(Creature|Artifact|Enchantment|Planeswalker|Land|Battle)\b/.test(typeOf(card));
export const isInstantSpeed = (card) => /\bInstant\b/.test(typeOf(card)) || (card?.keywords || []).some((k) => /^flash$/i.test(k));
export const cardName = (card, face = 0) => (card?.faces?.[face]?.name && card.layout !== 'split' ? card.faces[face].name : card?.name) || 'Card';

export function printedPT(card, face = 0) {
  const pt = card?.faces?.[face]?.pt || card?.pt;
  if (!pt) return null;
  return pt.map((x) => (/^-?\d+$/.test(String(x)) ? Number(x) : String(x)));
}

// Keywords in effect: the card's (or token's text), plus until-end-of-turn ones. Lower case.
const KW = ['flying', 'reach', 'haste', 'vigilance', 'trample', 'deathtouch', 'lifelink', 'first strike', 'double strike', 'menace', 'defender'];
export function keywordsOf(card, obj) {
  // the server's live set (layers.js) when it sent one: animations, auras and anthems included
  if (obj?.live?.keywords) return new Set(obj.live.keywords.map((k) => String(k).toLowerCase()));
  const set = new Set([...(card?.keywords || []), ...(obj?.temp?.keywords || [])].map((k) => String(k).toLowerCase()));
  const text = card?.isToken ? card.text || '' : '';
  for (const k of KW) if (new RegExp(`(^|[\\s,.])${k}([\\s,.]|$)`, 'i').test(text)) set.add(k);
  return set;
}
// Summoning sick in a way that matters: a creature without haste.
export const isSick = (card, obj) => !!obj?.summoningSick && isCreatureObj(card, obj) && !keywordsOf(card, obj).has('haste');
// Why this creature can't attack (null: it can). The server checks the same things.
export function cantAttackReason(card, obj) {
  if (!isCreatureObj(card, obj)) return 'it is not a creature';
  if (obj.tapped) return 'it is tapped';
  if (keywordsOf(card, obj).has('defender')) return 'it has defender';
  if (isSick(card, obj)) return 'it has summoning sickness';
  return null;
}

// Who or what this creature attacks, where that needs saying: with three or more players at the table, or when it attacks a planeswalker or
// battle. -> { key (the player or permanent), label, colour (the defending player's) }, or null.
export function whoAttacks(st, o, me) {
  if (!o?.attacking) return null;
  const perm = o.attackPerm && st.objects[o.attackPerm];
  if (!perm && st.players.length < 3) return null;
  const who = st.players.find((p) => p.id === o.attacking);
  if (!who) return null;
  const label = perm ? cardName(cardOf(st, perm), perm.face) : who.id === me ? 'You' : who.name;
  return { key: perm ? o.attackPerm : who.id, label, colour: playerColour(st, who.id) };
}

// effective P/T from printed + counters + temp
export function effectivePT(card, obj) {
  const base = printedPT(card, obj.face || 0);
  // the server's figure for a permanent: counters, pumps, anthems (layers.js)
  if (obj.live && obj.live.power != null && (base || obj.temp?.pt)) {
    const [bp, bt] = base || [];
    const p = obj.live.power, t = obj.live.toughness;
    const changed = p !== bp || t !== bt;
    const dir = !changed || typeof bp !== 'number' ? (changed ? 1 : 0) : (p + t < bp + (bt || 0) ? -1 : 1);
    return { p, t, changed, dir };
  }
  if (!base && !obj.temp?.pt) return null;
  let [p, t] = obj.temp?.pt ? obj.temp.pt.slice() : base;
  const [dp, dt] = counterPT(obj.counters);
  if (typeof p === 'number') p += dp;
  if (typeof t === 'number') t += dt;
  const changed = !!obj.temp?.pt || dp !== 0 || dt !== 0;
  const dir = !changed ? 0 : (typeof p === 'number' && typeof base?.[0] === 'number' && (p + (t || 0)) < (base[0] + (base[1] || 0))) ? -1 : 1;
  return { p, t, changed, dir };
}

export function playerColour(state, pid) {
  const i = state.players.findIndex((p) => p.id === pid);
  return SEAT_HUES[(i < 0 ? 0 : i) % SEAT_HUES.length];
}

export const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// ---- icons (inline SVG, our own) ----
const I = (d, vb = '0 0 24 24') => `<svg viewBox="${vb}" aria-hidden="true" class="tb-ico">${d}</svg>`;
export const ICON = {
  heart: I('<path d="M12 20.5s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.6a4.3 4.3 0 0 1 7.5 2.7c0 5.6-7.5 10.2-7.5 10.2z" fill="currentColor"/>'),
  library: I('<rect x="5" y="3" width="13" height="17" rx="2" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M8 21h11a1 1 0 0 0 1-1V6" fill="none" stroke="currentColor" stroke-width="1.6"/>'),
  grave: I('<path d="M6 21V10a6 6 0 0 1 12 0v11z" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M12 8v6M9.5 10.5h5M4 21h16" stroke="currentColor" stroke-width="1.6" fill="none"/>'),
  exile: I('<path d="M12 3a9 9 0 1 0 9 9" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M12 7a5 5 0 1 0 5 5" fill="none" stroke="currentColor" stroke-width="1.6"/><circle cx="12" cy="12" r="1.6" fill="currentColor"/>'),
  crown: I('<path d="M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>'),
  poison: I('<path d="M12 3s6 7 6 11a6 6 0 0 1-12 0c0-4 6-11 6-11z" fill="currentColor"/>'),
  sword: I('<path d="M14.5 3H21v6.5L10 20.5 3.5 14z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M6 15l3 3M3 21l3-3" stroke="currentColor" stroke-width="1.6"/>'),
  heart: I('<path d="M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.5-7 10-7 10z" fill="currentColor"/>'),
  chat: I('<path d="M5 4.5h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-7.5L7 20.5v-4H5a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M7.5 9h9M7.5 12.2h5.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>'),
  log: I('<path d="M5 6h14M5 12h14M5 18h9" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="round"/>'),
  token: I('<circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M12 8v8M8 12h8" stroke="currentColor" stroke-width="1.8"/>'),
  untap: I('<path d="M4 12a8 8 0 1 0 2.5-5.8" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><path d="M4 4v4h4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>'),
  menu: I('<path d="M4 7h16M4 12h16M4 17h16" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>'),
  eye: I('<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z" fill="none" stroke="currentColor" stroke-width="1.6"/><circle cx="12" cy="12" r="3" fill="currentColor"/>'),
  note: I('<path d="M5 4h10l4 4v12H5z" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M8 11h8M8 15h6" stroke="currentColor" stroke-width="1.6"/>'),
  close: I('<path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>'),
  hand: I('<rect x="4" y="6" width="9" height="13" rx="1.5" transform="rotate(-10 8 12)" fill="none" stroke="currentColor" stroke-width="1.5"/><rect x="11" y="5" width="9" height="13" rx="1.5" transform="rotate(8 15 11)" fill="none" stroke="currentColor" stroke-width="1.5"/>'),
  bolt: I('<path d="M13 2L5 14h6l-1 8 8-12h-6z" fill="currentColor"/>'),
  send: I('<path d="M4 12l16-8-6 16-2-6z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>'),
  gear: I('<path d="M18.83 10.47 L21.12 10.81 L21.12 13.19 L18.83 13.53 L17.91 15.75 L19.29 17.61 L17.61 19.29 L15.75 17.91 L13.53 18.83 L13.19 21.12 L10.81 21.12 L10.47 18.83 L8.25 17.91 L6.39 19.29 L4.71 17.61 L6.09 15.75 L5.17 13.53 L2.88 13.19 L2.88 10.81 L5.17 10.47 L6.09 8.25 L4.71 6.39 L6.39 4.71 L8.25 6.09 L10.47 5.17 L10.81 2.88 L13.19 2.88 L13.53 5.17 L15.75 6.09 L17.61 4.71 L19.29 6.39 L17.91 8.25Z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><circle cx="12" cy="12" r="2.8" fill="none" stroke="currentColor" stroke-width="1.5"/>'),
  door: I('<path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><path d="M10 16.5L14.5 12 10 7.5M14.5 12H3.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>'),
  flag: I('<path d="M5 21V4M5 4h11l-2 4 2 4H5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"/>'),
  book: I('<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5v-15Z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M4 20.5A2.5 2.5 0 0 1 6.5 18H20v3H6.5A2.5 2.5 0 0 1 4 20.5Z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M9 7.5h7M9 11h5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>'),
  keys: I('<rect x="2.5" y="6" width="19" height="12" rx="2" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M6 10h.01M9.5 10h.01M13 10h.01M16.5 10h.01M7 14h10" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>'),
  more: I('<circle cx="12" cy="5" r="1.7" fill="currentColor"/><circle cx="12" cy="12" r="1.7" fill="currentColor"/><circle cx="12" cy="19" r="1.7" fill="currentColor"/>'),
  back: I('<path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>'),
  help: I('<circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M9.6 9.4a2.5 2.5 0 1 1 3.6 2.3c-.8.4-1.2.9-1.2 1.8M12 16.6v.1" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>'),
  people: I('<circle cx="9" cy="8.5" r="3.5" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M2.8 20c.4-3.6 2.9-5.6 6.2-5.6s5.800 2 6.200 5.600M15.500 5.300a3.500 3.500 0 0 1 0 6.400M17.400 14.900c2.100.7 3.500 2.400 3.800 5.100" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>'),
  full: I('<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>'),
  arrow: I('<path d="M4 12h15M13 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>'),
  medal: I('<circle cx="12" cy="9" r="5.500" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M8.500 13.500L7 21l5-2.800L17 21l-1.500-7.500" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>'),
  dots: I('<circle cx="5" cy="12" r="1.7" fill="currentColor"/><circle cx="12" cy="12" r="1.7" fill="currentColor"/><circle cx="19" cy="12" r="1.7" fill="currentColor"/>'),
  chevron: I('<path d="M8 10l4 4 4-4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>'),
};

export function manaPipHTML(c) {
  return `<img class="tb-pip" src="/symbols/${c}.svg" alt="${c}" draggable="false" onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:'tb-pip tb-pip-fb fb-${c}',textContent:'${c}'}))">`;
}

// a card back of our own design (no WotC assets)
// The owner's sleeve (public/sleeves.js) for a hidden card of theirs.
export const sleeveOf = (state, pid) => state?.players?.find((p) => p.id === pid)?.sleeve || null;
export function cardBack(extra = '', sleeve = null) {
  if (frameBack) {
    const el = frameBack('hand', { extraClass: `tb-back${extra ? ` ${extra}` : ''}`, sleeve });
    el.style.removeProperty('--w');
    return el;
  }
  return h(`div.tb-back${extra ? `.${extra}` : ''}`, { html: '<div class="tb-back-in"><svg viewBox="0 0 100 140" class="tb-back-art" aria-hidden="true"><defs><radialGradient id="tbbg" cx="50%" cy="45%" r="60%"><stop offset="0" stop-color="#5a2a1c"/><stop offset="1" stop-color="#1c0f0b"/></radialGradient></defs><rect width="100" height="140" rx="4" fill="url(#tbbg)"/><ellipse cx="50" cy="70" rx="30" ry="44" fill="none" stroke="#c9a45a" stroke-width="1.6" opacity=".85"/><ellipse cx="50" cy="70" rx="24" ry="37" fill="none" stroke="#c9a45a" stroke-width=".6" opacity=".55"/><path d="M50 40 L57 70 L50 100 L43 70 Z" fill="#c9a45a" opacity=".9"/><path d="M28 70 L50 64 L72 70 L50 76 Z" fill="#c9a45a" opacity=".55"/><circle cx="50" cy="70" r="4" fill="#1c0f0b" stroke="#e8cc85" stroke-width="1"/></svg></div>' });
}

export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };

// ---- effects on a permanent: shared with the card preview (public/effects-text.js) ----
export { effectTone, effectLine, boardEffects, gainedKeywords } from '../effects-text.js';
