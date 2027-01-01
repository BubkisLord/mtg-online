// Right-click previews and the keyword glossary chain (DESIGN.md "Previews and the keyword glossary").
//
//   openPreview(card | ref, { anchor, face, actions, from })  the card large, the board dimmed
//   openGlossary(term, { from, anchor })                        a keyword's popup, stacked beside the card `from` is on
//   attachHoverPreview(element, () => card | ref | Promise)     300 ms hover: quick, unpinned; returns detach()
//   closePreviews()                                             close everything (and the hover)
//   installPreviewHandlers(root = document)                     delegated right-click for [data-card-ref],
//                                                               .mtg-card[data-card] and .kw[data-term]; returns uninstall()
//   getCardData(ref) / getCardByName(name) / primeCards(map)    cached card lookups (/api/cards)
//   findTokenCard(card) / withTokenArt(card)                    a real token printing for an art-less token
//   setRelatedActions(fn)                                      actions for a related card's preview (the table's tokens)
//   setCustomiser(fn)                                          fn(card) -> a function that opens its looks, or null (no button)
//   setArtChoices(fn)                                          fn(card) -> my chosen printing id, shown in the preview
//   isPreviewOpen()
//
// The first panel is what was opened from the board: usually a card. Everything opened from it stands in one stack
// beside it: the newest on top, the ones before it showing their titles above. Opening something *from* a panel
// (`from` = an element inside it) drops what was opened from that panel before; opening without `from` starts again.
// A term or card already in the stack flashes instead of opening twice, so loops can't happen. A title goes back to
// its popup, a cross closes a popup and what was opened from it, Esc closes the newest, a click on the dimmed board all.

import { raise } from './top-layer.js';
import { renderCard, symbolsHTML, faceOf, rulesHTML } from './card-frame.js';
import { byTouch } from './touch.js';
import { findTerm, TERM_PATTERN } from './glossary-data.js';
import { wikiLinksForCard } from './wiki-data.js';

const MARGIN = 16, GAP = 14, STACK_GAP = 34, TITLE_H = 50, TERM_W = 330, HOVER_W = 300, HOVER_DELAY = 300;
const RELATED_LABEL = { token: 'Token', meld_part: 'Melds with', meld_result: 'Melds into' };
// Game words too common to underline inside card text (they are still linked inside glossary panels).
const CARD_TEXT_SKIP = new Set(['spell', 'permanent', 'target', 'library', 'graveyard', 'battlefield', 'hand', 'life', 'draw', 'cast',
  'activate', 'attack', 'block', 'owner', 'enters', 'dies', 'tap', 'copy', 'reveal', 'search', 'shuffle', 'mana', 'mana cost',
  'instant', 'sorcery', 'counters', 'upkeep', 'end step', 'cleanup', 'combat damage', 'triggered ability', 'activated ability',
  'static ability', 'untap step', 'the stack', 'priority', 'commander', 'attach', 'create']);

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

export function reducedMotion() {
  if (document.documentElement.classList.contains('reduce-motion')) return true;
  try {
    const s = JSON.parse(localStorage.getItem('mtg.settings') || '{}') || {};
    if (s.reduceMotion != null) return !!s.reduceMotion;
    if (s.animation === 'off') return true;
  } catch { /* no settings */ }
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

// ── Card data (in-memory cache of /api/cards lookups) ─────────────────────────────────────────
const cardCache = new Map();
// A custom card ("set/card") changes in the card editor: fetched again when next needed.
export function forgetCustom() { for (const k of cardCache.keys()) if (k.startsWith('name:') || k.includes('/')) cardCache.delete(k); }
function cachedFetch(key, url) {
  if (!cardCache.has(key)) {
    cardCache.set(key, fetch(url, { credentials: 'same-origin' })
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null)
      .then((c) => { if (!c) cardCache.delete(key); else if (c.id) cardCache.set(`ref:${c.id}`, Promise.resolve(c)); return c; }));
  }
  return cardCache.get(key);
}
export function getCardData(ref) {
  if (ref && typeof ref === 'object') return Promise.resolve(ref);
  if (!ref || String(ref).startsWith('token:')) return Promise.resolve(null);
  return cachedFetch(`ref:${ref}`, `/api/cards/${encodeURIComponent(ref)}`);
}
export function getCardByName(name) {
  return cachedFetch(`name:${String(name).toLowerCase()}`, `/api/cards/named?name=${encodeURIComponent(name)}`);
}
// Tokens without art borrow a real token printing's (token-art.js, shared with the table).
export { findTokenCard, withTokenArt } from './token-art.js';
import { findTokenCard, withTokenArt } from './token-art.js';
import { effectTone } from './effects-text.js';

// Seed the cache with cards the caller already has (e.g. state.cards from the server): { ref: card }.
export function primeCards(cards) {
  for (const [ref, c] of Object.entries(cards || {})) if (c) cardCache.set(`ref:${ref}`, Promise.resolve(c));
}

// ── Text with glossary links ──────────────────────────────────────────────────────────────────
const kwSpan = (entry, shown) => `<span class="kw" data-term="${esc(entry.term)}" role="button" tabindex="0" aria-label="${esc(shown)}: open glossary">${esc(shown)}</span>`;

// Plain text -> HTML with mana symbols and every glossary term as a clickable span (except `self`).
export function linkTerms(text, self = null) {
  let out = '', last = 0;
  for (const m of String(text ?? '').matchAll(TERM_PATTERN)) {
    out += symbolsHTML(text.slice(last, m.index));
    const e = findTerm(m[1]);
    out += e && e !== self && (!e.set || e.set === self?.set) ? kwSpan(e, m[1]) : esc(m[1]);
    last = m.index + m[0].length;
  }
  return out + symbolsHTML(text.slice(last));
}

// Inside a rendered card: make the frame's own .kw spans focusable, and link further glossary terms
// the frame doesn't know about (keyword actions and less common keywords).
function enhanceCardText(cardEl) {
  for (const kw of cardEl.querySelectorAll('.kw[data-term]')) {
    // the frame links every "counter"; on cards it is usually a marker, not countering a spell
    if (kw.dataset.term === 'counter') {
      const before = kw.previousSibling?.nodeType === 3 ? kw.previousSibling.nodeValue : '';
      const after = kw.nextSibling?.nodeType === 3 ? kw.nextSibling.nodeValue : '';
      if (/[+-]\d+\/[+-]\d+\s*$/.test(before)) kw.dataset.term = '+1/+1 counter';
      else if (/^s?\s+(on|of|from)\b/.test(after) || /\b(a|an|another|each|that|no)\s+$/i.test(before) && !/^\s+target/.test(after)) kw.dataset.term = 'counters';
    }
    kw.setAttribute('role', 'button'); kw.tabIndex = 0;
    kw.setAttribute('aria-label', `${kw.textContent}: open glossary`);
  }
  const nodes = [];
  for (const box of cardEl.querySelectorAll('.cf-text, .pv-read-text')) {
    const walker = document.createTreeWalker(box, NodeFilter.SHOW_TEXT, {
      acceptNode: (n) => (n.parentElement.closest('.kw, .flavor, .adv-head, .adv-type, .pw-cost, .saga-nums') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
    });
    while (walker.nextNode()) nodes.push(walker.currentNode);
  }
  for (const node of nodes) {
    const text = node.nodeValue;
    let html = '', last = 0, changed = false;
    for (const m of text.matchAll(TERM_PATTERN)) {
      const e = findTerm(m[1]);
      if (!e || CARD_TEXT_SKIP.has(e.term) || (e.set && !String(cardEl.dataset.card).startsWith(`${e.set}/`))) continue;
      html += esc(text.slice(last, m.index)) + kwSpan(e, m[1]);
      last = m.index + m[0].length; changed = true;
    }
    if (!changed) continue;
    const tpl = document.createElement('template');
    tpl.innerHTML = html + esc(text.slice(last));
    node.replaceWith(tpl.content);
  }
}

// ── The pinned panels ──────────────────────────────────────────────────────────────────────────
let layer = null; // { el, backdrop, chain, live, panels: [{ key, kind, el, width, title, actions }], anchor, restore }

export const isPreviewOpen = () => !!layer?.panels.length;

function ensureLayer() {
  if (layer) return layer;
  const el = document.createElement('div');
  el.className = 'pv-layer';
  if (reducedMotion()) el.classList.add('pv-still');
  el.innerHTML = '<div class="pv-backdrop" aria-hidden="true"></div><div class="pv-chain"></div><div class="pv-live" aria-live="polite"></div>';
  raise(el);
  layer = { el, backdrop: el.firstElementChild, chain: el.children[1], live: el.children[2], panels: [], anchor: null, restore: document.activeElement };
  layer.backdrop.addEventListener('click', () => closePreviews());
  layer.backdrop.addEventListener('contextmenu', (e) => { e.preventDefault(); closePreviews(); });
  el.addEventListener('click', onLayerClick);
  el.addEventListener('contextmenu', onLayerContext);
  document.addEventListener('keydown', onKey, true);
  addEventListener('resize', onResize);
  requestAnimationFrame(() => el.classList.add('pv-open'));
  return layer;
}

function onResize() { closeMore(); if (layer) { for (const p of layer.panels) if (p.kind === 'card') sizeCardPanel(p); layout(); } }

function panelIndexOf(node) {
  if (!layer || !node || !node.nodeType) return -1;
  const el = node.closest?.('.pv-panel');
  return el ? layer.panels.findIndex((p) => p.el === el) : -1;
}

function truncate(n) { // keep the first n panels
  if (!layer) return;
  if (moreMenu && layer.panels.slice(n).some((p) => p.el.contains(moreMenu.btn))) closeMore();
  for (const p of layer.panels.splice(n)) removePanel(p.el);
}
function removePanel(el) {
  if (reducedMotion()) return el.remove();
  el.classList.add('pv-leaving');
  setTimeout(() => el.remove(), 180);
}

function flash(i) {
  const el = layer.panels[i].el;
  el.classList.remove('pv-flash');
  void el.offsetWidth; // restart the animation
  el.classList.add('pv-flash');
  setTimeout(() => el.classList.remove('pv-flash'), 1000);
  if (!el.classList.contains('pv-covered')) el.focus({ preventScroll: true });
}

function anchorRect(anchor) {
  if (!anchor) return null;
  if (anchor.getBoundingClientRect) return anchor.getBoundingClientRect();
  if (typeof anchor.x === 'number') return { left: anchor.x, right: anchor.x, top: anchor.y, bottom: anchor.y, width: 0, height: 0 };
  return null;
}

// Start a new chain or extend the existing one after the panel containing `from`.
// Returns false when the key is already open (it flashed instead).
function placeInChain(key, from, anchor) {
  const fromIdx = panelIndexOf(from);
  if (fromIdx < 0 || !layer) {
    const restore = layer ? layer.restore : document.activeElement;
    if (layer) { truncate(0); } // a fresh chain
    ensureLayer();
    layer.restore = restore;
    layer.anchor = anchorRect(anchor) || anchorRect(from?.nodeType && from.isConnected && !from.closest('.pv-layer') ? from : null);
    return true;
  }
  const existing = layer.panels.findIndex((p) => p.key === key);
  if (existing >= 0 && existing <= fromIdx) { flash(existing); return false; }
  if (existing > fromIdx && existing === fromIdx + 1) { truncate(existing + 1); flash(existing); layout(); return false; }
  truncate(fromIdx + 1);
  return true;
}

function addPanel(p) {
  hideHover();
  raise(layer.el); // a dialog may have opened (or closed) since the chain began
  layer.panels.push(p);
  layer.chain.append(p.el);
  if (p.kind === 'card') sizeCardPanel(p);
  else p.el.style.width = `${Math.min(p.width, innerWidth - 2 * MARGIN)}px`;
  layout();
  layer.live.textContent = `${p.title} opened`;
  requestAnimationFrame(() => { p.el.classList.add('pv-in'); p.el.focus({ preventScroll: true }); });
  return p.el;
}

function panelShell(kind, title, label) {
  const el = document.createElement('section');
  el.className = `pv-panel pv-${kind}`;
  el.tabIndex = -1;
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', label);
  // shown only while another popup lies over this one: its title, and its own cross
  const tab = document.createElement('button');
  tab.type = 'button';
  tab.className = 'pv-tab';
  tab.title = `Back to ${title}`;
  tab.setAttribute('aria-label', `Back to ${title}`);
  tab.innerHTML = `<span>${symbolsHTML(title)}</span>`;
  el.append(tab);
  el.insertAdjacentHTML('beforeend', closeButton(`Close ${title}`).replace('pv-close', 'pv-close pv-tabclose'));
  return el;
}

const CROSS = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
function closeButton(label) {
  return `<button type="button" class="pv-close" aria-label="${esc(label)}" title="Close (Esc)">${CROSS}</button>`;
}

// ── Card panel ────────────────────────────────────────────────────────────────────────────────
const hasFaces = (card) => card.faces?.length > 1 && !['split', 'flip', 'adventure'].includes(card.layout);

const SCRIPTING = {
  partial: ['Partly automatic', 'Some of this card runs by itself; the rest you do by hand.'],
  manual: ['By hand', 'The table doesn’t run this card: carry out what it says yourself.'],
};
function scriptingNote(card) {
  const info = card.scripting || (card.status && { status: card.status });
  if (!info?.status || card.isEmblem || info.status === 'full') return null; // one that runs by itself needs no note
  const [label, sub] = SCRIPTING[info.status] || SCRIPTING.manual;
  const el = document.createElement('div');
  el.className = `pv-scripting pv-sc-${info.status}`;
  const lines = (info.manual || []).map((l) => `<li>${symbolsHTML(l)}</li>`).join('');
  el.innerHTML = `<div class="pv-sc-head"><span class="pv-sc-dot"></span><b>${esc(label)}</b>${info.drafted ? '<span class="pv-sc-tag" title="Read from the card’s text by the drafter: check it does what the card says">read from its text</span>' : ''}</div>`
    + `<div class="pv-sc-sub">${esc(sub)}</div>${lines ? `<div class="pv-sc-sub">By hand:</div><ul class="pv-sc-lines">${lines}</ul>` : ''}`;
  return el;
}

// What each keyword on a card means, beside its hover preview (the reminder boxes a card game shows
// on hover): its glossary line, gained ones marked. Rarer and set keywords come from the glossary too.
function keywordNotes(keywords, gained = []) {
  const seen = new Set(), rows = [];
  for (const k of keywords || []) {
    const e = findTerm(String(k));
    if (!e || seen.has(e.term)) continue;
    seen.add(e.term);
    const g = gained.includes(String(k).toLowerCase());
    rows.push(`<div class="pv-kwnote${g ? ' gained' : ''}"><b>${symbolsHTML(String(k)[0].toUpperCase() + String(k).slice(1))}</b>${g ? '<i class="pv-fx-gained">gained</i>' : ''}<span>${symbolsHTML(e.text)}</span></div>`);
    if (rows.length >= 6) break;
  }
  if (!rows.length) return null;
  const el = document.createElement('div');
  el.className = 'pv-kwnotes';
  el.innerHTML = rows.join('');
  return el;
}

// "Now 5/5, flying (gained)" and one row per effect on the permanent: what it does (keywords open the
// glossary), which card it came from (opens that card) and how long it lasts.
const FX_KIND = { pump: 'P/T', anthem: 'P/T', counter: 'Counters', keyword: 'Ability', lose: 'Lost', control: 'Control', copy: 'Copy', pt: 'P/T', type: 'Type', shield: 'Shield', goad: 'Goad' };
function effectsBlock(effects, now, { still = false } = {}) {
  const list = effects || [];
  const gained = now?.gained || [];
  const ptNow = now && now.power != null ? `${now.power}/${now.toughness}` : '';
  const ptWas = now?.printed ? `${now.printed[0]}/${now.printed[1]}` : '';
  if (!list.length && !gained.length && !(ptNow && ptWas && ptNow !== ptWas)) return null;
  const el = document.createElement('div');
  el.className = 'pv-effects';
  const kws = (now?.keywords || []).map((k) => `${linkTerms(k)}${gained.includes(String(k).toLowerCase()) ? '<i class="pv-fx-gained" title="Gained on the battlefield">gained</i>' : ''}`);
  const head = [ptNow && `<b class="pv-fx-pt${ptWas && ptNow !== ptWas ? (now.power + now.toughness >= now.printed[0] + now.printed[1] ? ' up' : ' down') : ''}"${ptWas && ptNow !== ptWas ? ` title="Printed ${esc(ptWas)}"` : ''}>${esc(ptNow)}</b>`, kws.length && `<span>${kws.join(', ')}</span>`].filter(Boolean).join(' ');
  el.innerHTML = `<div class="pv-fx-head"><span>Now</span>${head || '<i>as printed</i>'}</div>`
    + (list.length ? `<ul class="pv-fx-list">${list.map((e, i) => `<li class="pv-fx ${effectTone(e) || 'flat'}"${e.src ? ` data-fx-src="${esc(e.src)}"` : ''}><span class="pv-fx-kind">${esc(FX_KIND[e.kind] || 'Effect')}</span><span class="pv-fx-text">${e.kind === 'keyword' ? linkTerms(e.text[0].toUpperCase() + e.text.slice(1)) : symbolsHTML(e.text)}${e.times > 1 ? ` <b>×${e.times}</b>` : ''}</span>${e.from || e.until ? `<span class="pv-fx-meta">${e.from ? `from ${still || /emblem|counter$/.test(e.from) ? esc(e.from) : `<button type="button" class="pv-fx-src" data-i="${i}" title="Preview ${esc(e.from)}">${esc(e.from)}</button>`}` : ''}${e.from && e.until ? ', ' : ''}${e.until ? `until ${esc(e.until)}` : ''}</span>` : ''}</li>`).join('')}</ul>` : '');
  for (const b of el.querySelectorAll('.pv-fx-src')) {
    b.addEventListener('click', async () => {
      const name = list[Number(b.dataset.i)]?.from?.replace(/ \(.*\)$/, '').replace(/ token$/, '');
      b.classList.add('pv-busy');
      const c = await getCardByName(name) || await findTokenCard({ name });
      b.classList.remove('pv-busy');
      if (c) openPreview(c, { from: b }); else { b.disabled = true; b.title = `${name} is not in the card index`; }
    });
  }
  return el;
}

// What a related card's preview can do at the table (a token: "Create", "Amass Orcs 2"). The table
// sets this while it is mounted: fn({ card, parent, component, name }) -> actions.
let relatedActions = null;
export function setRelatedActions(fn) { relatedActions = fn || null; }
// Who can change this card's looks (the deckbuilder for your own deck; the table for your deck in play).
let customiser = null;
export function setCustomiser(fn) { customiser = fn || null; }
// My art choice for a card (customise.js), drawn in previews that don't already carry one.
let artFor = null;
export function setArtChoices(fn) { artFor = fn || null; }

export async function openPreview(card, { anchor, face = 0, actions = [], from, effects = null, now = null } = {}) {
  if (typeof card === 'string') card = await getCardData(card);
  if (!card) return null;
  const key = `card:${card.id || card.name}`;
  card = await withTokenArt(card);
  if (!card.artPrint && !card.isToken && artFor?.(card)) card = { ...card, artPrint: artFor(card) };
  if (!placeInChain(key, from, anchor)) return null;
  const title = (hasFaces(card) ? card.faces[face]?.name : null) || card.name || 'Card';
  const el = panelShell('card', title, `Card preview: ${title}`);
  const p = { key, kind: 'card', el, title, card, face, actions: actions || [] };
  const body = document.createElement('div');
  body.className = 'pv-body';
  body.innerHTML = `${closeButton(`Close ${title}`)}<div class="pv-cardholder"></div><div class="pv-under"></div>`;
  el.append(body);
  const under = body.querySelector('.pv-under');

  // tools row: flip + related parts
  const tools = document.createElement('div');
  tools.className = 'pv-tools';
  if (hasFaces(card)) {
    const flip = document.createElement('button');
    flip.type = 'button'; flip.className = 'pv-flip';
    flip.innerHTML = '<span aria-hidden="true">⟲</span> <span class="pv-flip-label"></span>';
    flip.addEventListener('click', () => { p.face = (p.face + 1) % card.faces.length; drawCard(p); });
    tools.append(flip);
    p.flipBtn = flip;
  }
  const seen = new Set();
  for (const r of card.related || []) {
    if (!RELATED_LABEL[r.component] || seen.has(r.name) || r.name === card.name) continue;
    seen.add(r.name);
    const a = document.createElement('button');
    a.type = 'button'; a.className = 'pv-related';
    a.innerHTML = `<span class="pv-related-kind">${esc(RELATED_LABEL[r.component])}</span> ${esc(r.name)}`;
    a.title = `Preview ${r.name}`;
    a.addEventListener('click', async () => {
      a.classList.add('pv-busy');
      const c = (r.component === 'token' && await findTokenCard({ name: r.name })) || await getCardByName(r.name);
      a.classList.remove('pv-busy');
      if (c) openPreview(c, { from: a, actions: relatedActions?.({ card: c, parent: card, component: r.component, name: r.name }) || [] });
      else { a.classList.add('pv-missing'); a.title = `${r.name} is not in the card index`; }
    });
    tools.append(a);
  }
  // the card's look and its rules pages are a line each in the More menu at the table, not buttons on the card
  const custom = !card.isEmblem && customiser?.(card), links = wikiLinksForCard(card);
  if (p.actions.length) p.actions = [...p.actions,
    ...(custom ? [{ label: 'Choose its art and sleeve', group: 'about', run: custom }] : []),
    ...(links.length ? [{ label: 'Its rules in the wiki', group: 'about', run: () => { import('./wiki.js').then((w) => w.openWiki({ topics: { title, items: links } })); } }] : [])];
  if (tools.childElementCount) under.append(tools);

  // how much of it the table runs (kept off the cards themselves, so the board stays clean)
  const sc = scriptingNote(card);
  if (sc) under.prepend(sc);
  // a permanent on the table: what it is now and every effect changing it, with where each came from
  const fx = effectsBlock(effects, now);
  if (fx) under.prepend(fx);
  // action strip (sandbox tools from the table)
  if (p.actions.length) under.append(actionStrip(p, title));
  p.tools = under.childElementCount > 0;
  // on a phone held sideways the whole card is too small to read, so its words stand beside it (sizeCardPanel, .pv-phone)
  const read = document.createElement('div');
  read.className = 'pv-read';
  under.prepend(read);
  drawCard(p);
  return addPanel(p);
}

function runAction(act) {
  closeMore();
  let r;
  try { r = act.run?.(); } catch (e) { console.warn('preview action failed', e); }
  if (r !== false) closePreviews();
}

// ── Action strip ──────────────────────────────────────────────────────────────────────────────
// Actions carry a `group`: none or 'primary' -> buttons on the first row (at most PRIMARY_MAX, the rest
// spill into "More…"); 'move' -> one compact segmented row ("Move to: Hand · Graveyard · Exile · Top ·
// Bottom"); anything else ('counters', 'tools', 'other', …) -> the "More…" popover, under a heading per
// group. Keyboard shortcuts (`key`) work wherever the action is shown, and are hinted with <kbd>.
const PRIMARY_MAX = 4;
const GROUP_LABEL = { primary: 'Actions', card: 'From the card', counters: 'Counters', tools: 'Tools', other: 'Other', move: 'Move', create: 'Create more', amass: 'Amass', about: 'This card' };
// 'card' (what the card's own text says: "Scry 2 (from Opt)") rides on the first row after the primary actions
const isPrimary = (a) => !a.group || a.group === 'primary' || a.group === 'card';

// "To graveyard" -> "Graveyard", "Library top" -> "Top", "Countered (to graveyard)" -> "Countered"
function shortMove(label) {
  const l = String(label);
  if (/^library top$/i.test(l)) return 'Top';
  if (/^library bottom$/i.test(l)) return 'Bottom';
  if (/^face down to battlefield$/i.test(l)) return 'Face down';
  if (/^to command zone$/i.test(l)) return 'Command';
  if (/^to (stack|battlefield) without paying$/i.test(l)) return `${/stack/i.test(l) ? 'Stack' : 'Field'}, free`;
  return cap(l.replace(/\s*\([^)]*\)\s*$/, '').replace(/^to (the )?/i, ''));
}

const kbdHTML = (act) => (act.key ? `<kbd>${esc(act.key)}</kbd>` : '');
function actionButton(act, cls, label = act.label) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = `${cls}${act.danger ? ' pv-danger' : ''}`;
  b.innerHTML = `${act.icon ? `<span class="pv-icon" aria-hidden="true">${esc(act.icon)}</span>` : ''}<span class="pv-txt">${symbolsHTML(label)}</span>${kbdHTML(act)}`;
  if (label !== act.label) { b.title = act.label; b.setAttribute('aria-label', act.label); }
  if (act.key) b.setAttribute('aria-keyshortcuts', act.key);
  if (act.disabled) b.disabled = true;
  b.addEventListener('click', () => runAction(act));
  return b;
}

// A planeswalker on the battlefield: each loyalty row of the card is a button for that ability
// (actions carrying `loyalty`: 1, -3, '−X'). Hand-run abilities still pay their loyalty.
const norm = (t) => String(t).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const loyKey = (v) => String(v).replace(/[−-]/g, '-').replace(/^\+/, '');
function wireLoyaltyRows(p, cardEl) {
  const acts = p.actions.filter((a) => a.loyalty != null);
  if (!acts.length) return;
  // rows and abilities both run in printed order: two rows with the same cost (Sarkhan, Fireblood's
  // two +1s) each take the next unused ability with that cost, not the first one
  const used = new Set();
  const rows = [...cardEl.querySelectorAll('.pw-row:not(.pw-static)')];
  const texts = rows.map((r) => norm(r.querySelector('p')?.textContent || '').slice(0, 40)).filter(Boolean);
  const matchesAnyRow = (a) => texts.some((t) => norm(a.label).includes(t));
  for (const row of rows) {
    const cost = row.querySelector('.pw-cost b')?.textContent;
    const said = norm(row.querySelector('p')?.textContent || '');
    const same = cost != null ? acts.filter((a) => !used.has(a) && loyKey(a.loyalty) === loyKey(cost)) : [];
    // the ability whose text this row shows; else one whose text no row shows (a reworded script)
    const act = same.find((a) => said && norm(a.label).includes(said.slice(0, 40))) || same.find((a) => !matchesAnyRow(a));
    if (act) used.add(act);
    if (!act) continue;
    row.classList.add('pv-pw-act');
    row.tabIndex = act.disabled ? -1 : 0;
    row.setAttribute('role', 'button');
    row.setAttribute('aria-label', act.label);
    row.title = act.label;
    if (act.disabled) { row.classList.add('pv-pw-off'); row.setAttribute('aria-disabled', 'true'); continue; }
    const go = (e) => { e.preventDefault(); e.stopPropagation(); runAction(act); };
    row.addEventListener('click', go);
    row.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') go(e); });
  }
}

function actionStrip(p, title) {
  const strip = document.createElement('div');
  strip.className = 'pv-actions';
  strip.setAttribute('role', 'toolbar');
  strip.setAttribute('aria-label', `Actions for ${title}`);
  const primary = p.actions.filter(isPrimary);
  const moves = p.actions.filter((a) => a.group === 'move');
  const more = [...primary.slice(PRIMARY_MAX).map((a) => ({ ...a, group: a.group || 'primary' })), ...p.actions.filter((a) => !isPrimary(a) && a.group !== 'move')];

  const row = document.createElement('div');
  row.className = 'pv-primary';
  for (const act of primary.slice(0, PRIMARY_MAX)) row.append(actionButton(act, 'pv-action'));
  if (more.length) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'pv-action pv-more';
    btn.setAttribute('aria-haspopup', 'menu');
    btn.setAttribute('aria-expanded', 'false');
    btn.innerHTML = `<span class="pv-txt">More</span><span class="pv-more-count">${more.length}</span><svg class="pv-chev" viewBox="0 0 12 12" aria-hidden="true"><path d="M3 4.5 6 7.5 9 4.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
    btn.addEventListener('click', (e) => { e.stopPropagation(); if (moreMenu?.btn === btn) closeMore(); else openMore(btn, more); });
    row.append(btn);
  }
  if (row.childElementCount) strip.append(row);

  if (moves.length) {
    const seg = document.createElement('div');
    seg.className = 'pv-move';
    seg.setAttribute('role', 'group');
    seg.setAttribute('aria-label', 'Move to');
    seg.innerHTML = '<span class="pv-move-label" aria-hidden="true">Move it to</span><div class="pv-segs"></div>';
    const segs = seg.lastElementChild;
    const cols = moves.length <= 3 ? moves.length : moves.length === 4 ? 2 : 3; // more would cut the names off
    segs.style.setProperty('--cols', cols);
    // the last segment fills out a short last row, so the control stays a clean rectangle
    segs.style.setProperty('--last-span', cols * Math.ceil(moves.length / cols) - moves.length + 1);
    for (const act of moves) segs.append(actionButton(act, 'pv-seg', shortMove(act.label)));
    strip.append(seg);
  }
  return strip;
}

// The "More…" popover: fixed to the viewport, beside its button, scrolling if the screen is short.
let moreMenu = null; // { el, btn }
function openMore(btn, acts) {
  closeMore();
  const el = document.createElement('div');
  el.className = 'pv-menu';
  el.setAttribute('role', 'menu');
  let group;
  for (const act of acts) {
    if (act.group !== group) {
      group = act.group;
      el.append(Object.assign(document.createElement('div'), { className: 'pv-menu-head', textContent: GROUP_LABEL[group] || cap(String(group || 'Other')) }));
    }
    const b = actionButton(act, 'pv-menu-item');
    b.setAttribute('role', 'menuitem');
    el.append(b);
  }
  el.addEventListener('keydown', (e) => {
    const items = [...el.querySelectorAll('.pv-menu-item:not(:disabled)')];
    const i = items.indexOf(document.activeElement);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault(); e.stopPropagation();
      items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus();
    } else if (e.key === 'Tab') closeMore();
  });
  (layer?.el || document.body).append(el);
  moreMenu = { el, btn };
  btn.setAttribute('aria-expanded', 'true');
  btn.classList.add('pv-on');
  // place: above the button if there is room, else below; right-aligned to it; never off screen
  const r = btn.getBoundingClientRect();
  const w = Math.max(220, Math.min(300, innerWidth - 2 * MARGIN));
  el.style.width = `${w}px`;
  const above = r.top - MARGIN - 6, below = innerHeight - r.bottom - MARGIN - 6;
  const up = above >= Math.min(el.scrollHeight, 360) || above > below;
  el.style.maxHeight = `${Math.max(120, up ? above : below)}px`;
  const h = Math.min(el.scrollHeight, parseFloat(el.style.maxHeight));
  el.style.left = `${Math.round(Math.max(MARGIN, Math.min(r.right - w, innerWidth - MARGIN - w)))}px`;
  el.style.top = `${Math.round(up ? r.top - 6 - h : r.bottom + 6)}px`;
  el.classList.toggle('pv-menu-up', up);
  requestAnimationFrame(() => { el.classList.add('pv-in'); el.querySelector('.pv-menu-item:not(:disabled)')?.focus({ preventScroll: true }); });
}
function closeMore(refocus = false) {
  if (!moreMenu) return false;
  const { el, btn } = moreMenu;
  moreMenu = null;
  el.remove();
  btn.setAttribute('aria-expanded', 'false');
  btn.classList.remove('pv-on');
  if (refocus && btn.isConnected) btn.focus({ preventScroll: true });
  return true;
}

function drawCard(p) {
  const holder = p.el.querySelector('.pv-cardholder');
  const cardEl = renderCard(p.card, { size: 'preview', face: p.face });
  if (p.cardW) cardEl.style.setProperty('--w', `${p.cardW}px`);
  holder.replaceChildren(cardEl);
  enhanceCardText(cardEl);
  wireLoyaltyRows(p, cardEl);
  const read = p.el.querySelector('.pv-read'), f = faceOf(p.card, p.face);
  if (read) {
    read.innerHTML = `<h3>${esc(f.name || '')}${f.cost ? ` <span class="pv-read-cost">${symbolsHTML(f.cost)}</span>` : ''}</h3><div class="pv-read-type">${esc(f.type || '')}${f.pt ? `, ${esc([].concat(f.pt).join('/'))}` : ''}</div><div class="pv-read-text">${rulesHTML(f.text || '')}</div>`;
    enhanceCardText(read);
  }
  if (p.flipBtn) {
    const other = p.card.faces[(p.face + 1) % p.card.faces.length]?.name || 'other face';
    p.flipBtn.querySelector('.pv-flip-label').textContent = `See ${other}`;
    p.flipBtn.setAttribute('aria-label', `Show the other face: ${other}`);
    p.title = p.card.faces[p.face]?.name || p.title;
    p.el.setAttribute('aria-label', `Card preview: ${p.title}`);
    p.el.querySelector('.pv-tab span').textContent = p.title;
  }
}

// The card stands two thirds of the screen high (488 px wide at most), less if its tool rows need the room.
// The tool rows are as wide as the card, so a narrower card can make them wrap taller: settle in a few passes.
// When the tools under it would squeeze the card below a readable size, they move beside it instead
// (a scrolling column the card's height), so the card keeps the screen's full height.
const SIDE_W = 300, READABLE = 330;
const wantW = () => Math.round(Math.min(488, Math.max(innerHeight * 0.65, Math.min(525, innerHeight - 2 * MARGIN)) * 63 / 88));
// A phone: the preview takes the screen. Upright the card fills the width and the panel scrolls; sideways the whole card
// stands beside its words and tools, which scroll. (The table's own idea of a phone: table-layout.js.)
const PHONE_M = 10;
const onPhone = () => innerHeight < 560 || innerWidth < 760;
function sizeCardPanel(p) {
  const under = p.el.querySelector('.pv-under');
  p.el.classList.remove('pv-side', 'pv-sheet');
  if (under) under.hidden = !p.tools;
  if (onPhone()) {
    const wide = innerWidth > innerHeight, room = innerHeight - 2 * PHONE_M;
    // upright, a strip of what is under the card stays in view, so it is plain that there is more
    const w = wide ? Math.floor(Math.min(room * 63 / 88, innerWidth * 0.45)) : Math.floor(Math.min(innerWidth - 2 * PHONE_M, 488, (room - 46 - (p.tools ? 90 : 0)) * 63 / 88));
    const side = wide ? Math.min(380, innerWidth - 2 * PHONE_M - w - 10) : 0;
    if (wide) under.hidden = false;
    p.el.classList.add(wide ? 'pv-side' : 'pv-sheet');
    p.el.style.setProperty('--pv-side-w', `${side}px`);
    return setCardWidth(p, w, wide ? w + side + 10 : w);
  }
  p.el.style.removeProperty('--pv-side-w');
  const want = wantW();
  let w = want;
  for (let i = 0; i < 3; i++) {
    p.el.style.setProperty('--pv-card-w', `${w}px`);
    const extra = p.tools ? under.offsetHeight + 10 : 0;
    const byH = Math.floor((innerHeight - 2 * MARGIN - extra) * 63 / 88);
    const next = Math.max(240, Math.min(want, byH, innerWidth - 2 * MARGIN));
    if (next === w) break;
    w = next;
  }
  let total = w;
  if (p.tools && w < READABLE) {
    const tall = Math.max(240, Math.min(want, Math.floor((innerHeight - 2 * MARGIN) * 63 / 88), innerWidth - 2 * MARGIN - SIDE_W - 10));
    if (tall > w + 24) {
      w = tall; total = w + SIDE_W + 10;
      p.el.classList.add('pv-side');
      p.el.style.setProperty('--pv-side-w', `${SIDE_W}px`);
    }
  }
  setCardWidth(p, w, total);
}
function setCardWidth(p, w, total) {
  p.cardW = w;
  p.width = total;
  p.el.style.setProperty('--pv-card-w', `${w}px`);
  p.el.querySelector('.mtg-card')?.style.setProperty('--w', `${w}px`);
}

// ── Glossary panel ────────────────────────────────────────────────────────────────────────────
export function openGlossary(term, { from, anchor } = {}) {
  const entry = findTerm(term);
  const name = entry ? entry.term : String(term || '').trim().toLowerCase();
  if (!name) return null;
  const key = `term:${name}`;
  if (!placeInChain(key, from, anchor)) return null;
  const title = cap(name);
  const el = panelShell('term', title, `Glossary: ${title}`);
  const headId = `pv-h-${Math.random().toString(36).slice(2, 8)}`;
  el.removeAttribute('aria-label');
  el.setAttribute('aria-labelledby', headId);
  const body = document.createElement('div');
  body.className = 'pv-body';
  body.innerHTML = `<h2 id="${headId}" class="pv-title">${esc(title)}${entry?.param ? ` ${symbolsHTML(entry.param)}` : ''}</h2>${closeButton(`Close ${title}`)}
    ${entry ? `<p class="pv-text">${linkTerms(entry.text, entry)}</p>
    ${entry.example ? `<p class="pv-example">${linkTerms(entry.example, entry)}</p>` : ''}
    ${entry.set ? `<span class="pv-from">From the set ${esc(entry.setName)}</span>` : `<a href="#" class="pv-wikilink" data-wiki="term:${esc(entry.term)}">Open in the rules wiki</a>`}`
    : '<p class="pv-text pv-none">There is no glossary entry for this term yet.</p>'}`;
  el.append(body);
  return addPanel({ key, kind: 'term', el, title, width: TERM_W });
}

// Where a stack of `n` popups stands, the newest `h` tall: { top, peeks (how many earlier titles show), max (the newest's height at most) }.
// Every title that shows is TITLE_H tall; a stack too tall for the screen moves up, then hides its oldest titles.
export function stackAt({ n, h, top, vh, margin = MARGIN, keep = 200 }) {
  const room = vh - 2 * margin, peeks = Math.max(0, Math.min(n - 1, Math.floor((room - Math.min(h, keep)) / TITLE_H)));
  const max = room - peeks * TITLE_H;
  return { peeks, max, top: Math.round(Math.max(margin, Math.min(top, vh - margin - peeks * TITLE_H - Math.min(h, max)))) };
}

// ── Layout: what was opened from the board, and one stack beside it ─────────────────────────────
function layout() {
  if (!layer?.panels.length) return;
  const { panels } = layer, vw = innerWidth, vh = innerHeight, phone = onPhone(), edge = phone ? PHONE_M : MARGIN;
  layer.el.classList.toggle('pv-phone', phone);
  const card = panels[0].kind === 'card' ? panels[0] : null, stack = card ? panels.slice(1) : panels;
  const put = (el, x, y, w, max) => Object.assign(el.style, { left: `${Math.round(x)}px`, top: `${Math.round(y)}px`, width: `${Math.round(w)}px`, maxHeight: `${Math.round(max)}px` });
  const avail = vw - 2 * edge, wide = (p) => Math.min(p.kind === 'card' ? p.width : TERM_W, avail), stackW = Math.max(TERM_W, ...stack.map(wide));
  const a = layer.anchor, mid = a ? (a.top + a.bottom) / 2 : vh / 2;
  // room is kept for a stack from the start, so a card doesn't move when a keyword in it is opened
  const baseW = card ? wide(card) : 0, whole = card ? baseW + STACK_GAP + stackW : Math.min(stackW, avail);
  let x = (vw - (whole <= avail ? whole : baseW)) / 2, top = edge;
  if (!phone && a) for (const w of card ? [whole, baseW] : [whole]) {
    if (a.right + GAP + w <= vw - edge) { x = a.right + GAP; break; }
    if (a.left - GAP - w >= edge) { x = a.left - GAP - w; break; }
  }
  if (card) {
    card.el.classList.add('pv-base');
    const h = Math.min(card.el.querySelector('.pv-body').scrollHeight || 560, vh - 2 * edge);
    if (phone) x = (vw - baseW) / 2;
    x = Math.max(edge, Math.min(x, vw - edge - baseW));
    top = Math.max(edge, Math.min((phone ? vh / 2 : mid) - h / 2, vh - edge - h));
    put(card.el, x, top, baseW, vh - top - edge);
  }
  if (!stack.length) return;
  const last = stack.at(-1), sheet = phone && last.kind === 'card'; // on a phone a card takes the screen
  stack.forEach((p) => { p.el.classList.toggle('pv-covered', p !== last); });
  last.el.classList.remove('pv-gone');
  last.el.style.width = `${wide(last)}px`;
  const h = last.el.querySelector('.pv-body').scrollHeight + 2;
  const at = stackAt({ n: sheet ? 1 : stack.length, h, top: phone ? (vw > vh ? edge : (vh - h - (stack.length - 1) * TITLE_H) / 2) : card ? top : mid - h / 2, vh, margin: edge });
  const sx = phone ? (vw > vh && !sheet ? vw - edge - wide(last) : (vw - wide(last)) / 2) : card ? Math.min(x + baseW + STACK_GAP, vw - edge - Math.min(stackW, avail)) : Math.max(edge, Math.min(x, vw - edge - Math.min(stackW, avail)));
  stack.forEach((p, i) => {
    const up = stack.length - 1 - i; // how many lie over it
    p.el.classList.toggle('pv-gone', up > at.peeks);
    p.el.classList.toggle('pv-second', up === 1);
    p.el.style.zIndex = i + 1;
    put(p.el, sx, at.top + (at.peeks - Math.min(up, at.peeks)) * TITLE_H, up ? Math.min(stackW, wide(last)) : wide(last), up ? 80 : at.max);
  });
}

// ── Events inside the layer ───────────────────────────────────────────────────────────────────
function termFromEvent(e) {
  const kw = e.target.closest?.('.kw[data-term]');
  return kw && layer?.el.contains(kw) ? kw : null;
}

function onLayerClick(e) {
  if (moreMenu && !moreMenu.el.contains(e.target) && !moreMenu.btn.contains(e.target)) closeMore();
  const tab = e.target.closest('.pv-tab');
  if (tab) {
    const i = panelIndexOf(tab);
    if (i >= 0) { truncate(i + 1); layout(); layer.panels[i].el.focus({ preventScroll: true }); }
    return;
  }
  if (e.target.closest('.pv-close')) {
    const i = panelIndexOf(e.target);
    if (i <= 0) closePreviews(); else { truncate(i); layout(); layer.panels[i - 1].el.focus({ preventScroll: true }); }
    return;
  }
  // a link into the rules wiki: the previews close, and wiki.js opens the page (data-wiki)
  if (e.target.closest('[data-wiki]')) { closePreviews(); return; }
  const kw = termFromEvent(e);
  if (kw) { e.preventDefault(); openGlossary(kw.dataset.term, { from: kw }); }
}

function onLayerContext(e) {
  e.preventDefault(); // no browser menu over previews
  const kw = termFromEvent(e);
  if (kw) openGlossary(kw.dataset.term, { from: kw });
}

function onKey(e) {
  if (layer && !layer.el.isConnected) { closePreviews(); return; } // its dialog closed underneath it
  if (!layer?.panels.length) { if (e.key === 'Escape' && hover.el?.classList.contains('pv-show')) hideHover(); return; }
  if (e.key === 'Escape') {
    e.preventDefault(); e.stopPropagation();
    if (closeMore(true)) return;
    closeNewest();
    return;
  }
  const kw = (e.key === 'Enter' || e.key === ' ') ? termFromEvent(e) : null;
  if (kw) { e.preventDefault(); e.stopPropagation(); openGlossary(kw.dataset.term, { from: kw }); return; }
  if (e.ctrlKey || e.metaKey || e.altKey || e.key.length !== 1 || e.target.closest?.('input, textarea, select, [contenteditable]')) return;
  const acts = layer.panels.find((p) => p.kind === 'card' && p.actions.length)?.actions || [];
  const act = acts.find((a) => a.key && !a.disabled && a.key.toLowerCase() === e.key.toLowerCase());
  if (act) { e.preventDefault(); e.stopPropagation(); runAction(act); }
}

function closeNewest() {
  if (!layer) return;
  if (layer.panels.length <= 1) return closePreviews();
  truncate(layer.panels.length - 1);
  layout();
  layer.panels.at(-1).el.focus({ preventScroll: true });
}

export function closePreviews() {
  closeMore();
  hideHover();
  if (!layer) return;
  const { el, restore } = layer;
  document.removeEventListener('keydown', onKey, true);
  removeEventListener('resize', onResize);
  layer = null;
  el.classList.remove('pv-open');
  el.classList.add('pv-closing');
  setTimeout(() => el.remove(), reducedMotion() ? 0 : 200);
  if (restore?.isConnected && typeof restore.focus === 'function') restore.focus({ preventScroll: true });
}

// ── Hover quick preview ───────────────────────────────────────────────────────────────────────
const hover = { el: null, timer: 0, owner: null, pos: { x: 0, y: 0 } };

function hideHover() {
  clearTimeout(hover.timer);
  hover.owner = null;
  if (hover.el) hover.el.classList.remove('pv-show');
}

function placeHover() {
  const el = hover.el; if (!el) return;
  // beside the hovered element (so it never covers it), level with the cursor
  const w = el.offsetWidth, h = el.offsetHeight, { y } = hover.pos;
  const r = hover.owner?.getBoundingClientRect?.() || { left: hover.pos.x, right: hover.pos.x };
  let left = r.right + GAP;
  if (left + w > innerWidth - MARGIN) left = r.left - GAP - w;
  if (left < MARGIN) left = Math.min(innerWidth - MARGIN - w, hover.pos.x + 28);
  left = Math.max(MARGIN, left);
  const top = Math.max(MARGIN, Math.min(y - h / 2, innerHeight - MARGIN - h));
  el.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
}

async function showHover(owner, getCard, face, extra) {
  let card = getCard();
  card = await (typeof card === 'string' ? getCardData(card) : card);
  if (card) card = await withTokenArt(card);
  if (!card || hover.owner !== owner || !owner.isConnected || isPreviewOpen()) return;
  if (!hover.el) {
    hover.el = document.createElement('div');
    hover.el.className = 'pv-hover';
    hover.el.setAttribute('aria-hidden', 'true');
  }
  raise(hover.el); // above an open dialog and its blur
  const cardEl = renderCard(card, { size: 'hover', face });
  cardEl.style.setProperty('--w', `${HOVER_W}px`);
  // beside it: what is changing it now, and what its keywords mean (extra(): { effects, now } from the table)
  const more = extra?.() || null;
  const side = document.createElement('div');
  side.className = 'pv-hoverside';
  const fx = more ? effectsBlock(more.effects, more.now, { still: true }) : null;
  const notes = more?.keywords !== false ? keywordNotes(more?.now?.keywords || card.keywords, more?.now?.gained || []) : null;
  if (fx) side.append(fx);
  if (notes) side.append(notes);
  hover.el.replaceChildren(cardEl, ...(side.childElementCount ? [side] : []));
  hover.el.classList.toggle('pv-still', reducedMotion());
  placeHover();
  hover.el.classList.add('pv-show');
}

export function attachHoverPreview(element, getCard, { delay = HOVER_DELAY, face, extra = null } = {}) {
  const enter = (e) => {
    if (byTouch()) return; // a tap sends a mouse's events after it: nothing is hovering
    // a page can hold hover previews back for a while (the table does, while aiming a blocker)
    if (isPreviewOpen() || e.buttons || element.closest('.pv-hover-off')) return;
    clearTimeout(hover.timer);
    hover.owner = element;
    hover.pos = { x: e.clientX, y: e.clientY };
    const f = face ?? (Number(element.dataset.face) || 0);
    hover.timer = setTimeout(() => showHover(element, getCard, f, extra), delay);
  };
  const move = (e) => {
    if (hover.owner !== element) return;
    hover.pos = { x: e.clientX, y: e.clientY };
    if (hover.el?.classList.contains('pv-show')) placeHover();
  };
  const leave = () => { if (hover.owner === element) hideHover(); };
  element.addEventListener('mouseenter', enter);
  element.addEventListener('mousemove', move);
  element.addEventListener('mouseleave', leave);
  element.addEventListener('mousedown', leave);
  element.addEventListener('contextmenu', leave);
  element.addEventListener('dragstart', leave);
  return () => {
    leave();
    element.removeEventListener('mouseenter', enter);
    element.removeEventListener('mousemove', move);
    element.removeEventListener('mouseleave', leave);
    element.removeEventListener('mousedown', leave);
    element.removeEventListener('contextmenu', leave);
    element.removeEventListener('dragstart', leave);
  };
}

// ── Delegated handlers for any screen ─────────────────────────────────────────────────────────
// Right-click [data-card-ref] (optional data-face) or .mtg-card[data-card] -> pinned preview.
// Right-click (or click, outside a card) a .kw[data-term] -> glossary panel.
// Elements inside the preview layer are handled by the layer itself.
export function installPreviewHandlers(root = document) {
  const cardTarget = (t) => t.closest?.('[data-card-ref], .mtg-card[data-card]');
  const onContext = (e) => {
    if (e.defaultPrevented || layer?.el.contains(e.target) || hover.el?.contains(e.target)) return;
    const cardEl = cardTarget(e.target);
    const kw = e.target.closest?.('.kw[data-term]');
    if (kw && !cardEl) { e.preventDefault(); openGlossary(kw.dataset.term, { from: kw }); return; }
    if (!cardEl) return;
    const ref = cardEl.dataset.cardRef || cardEl.dataset.card;
    if (!ref) return;
    e.preventDefault();
    hideHover();
    getCardData(ref).then((c) => { if (c) openPreview(c, { anchor: cardEl, face: Number(cardEl.dataset.face) || 0 }); });
  };
  const onClick = (e) => {
    if (e.defaultPrevented || e.button !== 0 || layer?.el.contains(e.target)) return;
    const kw = e.target.closest?.('.kw[data-term]');
    if (!kw || cardTarget(kw)) return; // on a card, left click belongs to the card
    e.preventDefault();
    openGlossary(kw.dataset.term, { from: kw });
  };
  root.addEventListener('contextmenu', onContext);
  root.addEventListener('click', onClick);
  return () => { root.removeEventListener('contextmenu', onContext); root.removeEventListener('click', onClick); };
}
