// The rules wiki and tutorials overlay (DESIGN.md "Rules wiki and tutorials").
//
//   installWiki()                     Ctrl+K / Cmd+K anywhere toggles it; call once at startup
//   openWiki({ query, open, tab })    open it; `open` is a key ('term:flying', 'article:ramp', 'tutorial:basics')
//   closeWiki() / toggleWiki() / isWikiOpen()
//
// One floating panel: a search box, a list on the left (search hits, topic lists or the tutorials)
// and a reader on the right. In a game it leaves the right rail uncovered and has no backdrop, so the
// stack, the response timer and its buttons stay usable; the game isn't paused. Keys typed inside it
// never reach the table's shortcuts. Cards open in the usual preview chain (preview.js) above it.

import { raise } from './top-layer.js';
import { renderCard, symbolsHTML } from './card-frame.js';
import { searchWiki, resolveLink, browse, entryByKey, KINDS } from './wiki-data.js';
import { TUTORIALS, GROUPS } from './tutorial-data.js';
import { LESSONS, lessonsDone } from './lesson-data.js';

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const IS_MAC = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent || '');
export const WIKI_KEY = IS_MAC ? '⌘K' : 'Ctrl+K';
const DONE_KEY = 'mtg.learn.done';
const PLACE_KEY = 'mtg.learn.page';
const CATEGORY_ORDER = ['tutorial', 'keyword', 'action', 'game', 'type', 'turn', 'zone', 'effect', 'mode', 'app'];

const SVG = (d, extra = '') => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" ${extra}>${d}</svg>`;
export const BOOK_ICON = SVG('<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5v-15Z"/><path d="M4 20.5A2.5 2.5 0 0 1 6.5 18H20v3H6.5A2.5 2.5 0 0 1 4 20.5Z"/><path d="M9 7.5h7M9 11h5"/>');
const I = {
  search: SVG('<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>'),
  x: SVG('<path d="M6 6l12 12M18 6L6 18"/>'),
  back: SVG('<path d="M15 18l-6-6 6-6"/>'),
  next: SVG('<path d="M9 6l6 6-6 6"/>'),
  check: SVG('<path d="M5 12.5l4.5 4.5L19 7.5"/>'),
  cap: SVG('<path d="M2.5 9 12 4.5 21.5 9 12 13.5 2.5 9Z"/><path d="M6.5 11v5c1.5 1.6 3.4 2.4 5.5 2.4s4-.8 5.5-2.4v-5"/>'),
};

const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* blocked */ } },
};
export const tutorialsDone = () => new Set(store.get(DONE_KEY, []));
function markDone(id) { const s = tutorialsDone(); s.add(id); store.set(DONE_KEY, [...s]); }

let preview = null;
const getPreview = async () => { if (!preview) { try { preview = await import('./preview.js'); } catch { preview = null; } } return preview; };

// ── Rich text ───────────────────────────────────────────────────────────────────────────────
export function richHTML(s) {
  const parts = String(s ?? '').split(/(\[\[[^\]]+\]\]|\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((p) => {
    if (p.startsWith('[[') && p.endsWith(']]')) {
      const [id, shown] = p.slice(2, -2).split('|');
      if (id.startsWith('card:')) { const name = id.slice(5); return `<a href="#" class="wk-link wk-cardlink" data-card="${esc(name)}">${symbolsHTML(shown || name)}</a>`; }
      const hit = resolveLink(id);
      const label = shown || id.replace(/^tutorial:/, '');
      return hit ? `<a href="#" class="wk-link" data-open="${esc(hit.key)}">${symbolsHTML(label)}</a>` : symbolsHTML(label);
    }
    if (p.startsWith('**') && p.endsWith('**')) return `<b>${richHTML(p.slice(2, -2))}</b>`;
    if (p.startsWith('`') && p.endsWith('`') && p.length > 2) return `<kbd>${esc(p.slice(1, -1).replace(/^Ctrl\+K$/, WIKI_KEY))}</kbd>`;
    return symbolsHTML(p);
  }).join('');
}

export function blocksHTML(blocks) {
  return (blocks || []).map((b) => {
    if (typeof b === 'string') return `<p>${richHTML(b)}</p>`;
    if (b.h) return `<h4>${richHTML(b.h)}</h4>`;
    if (b.tip) return `<aside class="wk-tip">${richHTML(b.tip)}</aside>`;
    if (b.list) return `<ul>${b.list.map((x) => `<li>${richHTML(x)}</li>`).join('')}</ul>`;
    if (b.steps) return `<ol class="wk-steps">${b.steps.map((x) => `<li>${richHTML(x)}</li>`).join('')}</ol>`;
    if (b.keys) return `<dl class="wk-keys">${b.keys.map(([k, v]) => `<dt><kbd>${esc(k === 'Ctrl+K' ? WIKI_KEY : k)}</kbd></dt><dd>${richHTML(v)}</dd>`).join('')}</dl>`;
    if (b.table) return `<div class="wk-tablewrap"><table class="wk-table"><thead><tr>${b.table.head.map((x) => `<th>${richHTML(x)}</th>`).join('')}</tr></thead><tbody>${b.table.rows.map((r) => `<tr>${r.map((x, i) => (i ? `<td>${richHTML(x)}</td>` : `<th scope="row">${richHTML(x)}</th>`)).join('')}</tr>`).join('')}</tbody></table></div>`;
    if (b.cards) return `<div class="wk-cards" data-names="${esc(JSON.stringify(b.cards))}">${b.cards.map((n) => `<button type="button" class="wk-cardslot" data-card="${esc(n)}" aria-label="${esc(n)}: read the card"><span class="wk-cardname">${esc(n)}</span></button>`).join('')}</div>`;
    return '';
  }).join('');
}

// Fill each card slot with the real card, once its data arrives.
async function fillCards(root) {
  const pv = await getPreview();
  if (!pv) return;
  for (const slot of root.querySelectorAll('.wk-cardslot:not(.filled)')) {
    slot.classList.add('filled');
    pv.getCardByName(slot.dataset.card).then((card) => {
      if (!card || !slot.isConnected) return;
      try {
        slot.innerHTML = renderCard(card, { size: 'hand' });
        slot._card = card;
        slot.classList.add('has-card');
      } catch { /* leave the name */ }
    }).catch(() => {});
  }
}

// ── State ───────────────────────────────────────────────────────────────────────────────────
let W = null; // { el, scrim, input, list, read, tab, items, sel, category, view, history, restore, cardSeq, cardTimer }

export const isWikiOpen = () => !!W;

function inGame() {
  const t = document.getElementById('table');
  return !!t && !t.classList.contains('hidden') && !!document.querySelector('.tb-rail');
}

function build() {
  const el = document.createElement('div');
  el.className = 'wk';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', 'Rules wiki and tutorials');
  el.innerHTML = `
    <header class="wk-head">
      <label class="wk-search">${I.search}<input class="wk-q" type="search" placeholder="Search keywords, cards, card types, rules…" autocomplete="off" spellcheck="false" aria-label="Search the rules wiki"></label>
      <nav class="wk-tabs" role="tablist">
        <button type="button" role="tab" class="wk-tab" data-tab="search">Search</button>
        <button type="button" role="tab" class="wk-tab" data-tab="learn">${I.cap}Learn</button>
      </nav>
      <button type="button" class="wk-x" aria-label="Close the wiki" title="Close (Esc)">${I.x}</button>
    </header>
    <div class="wk-body">
      <div class="wk-list" role="listbox" aria-label="Results"></div>
      <article class="wk-read" tabindex="-1" aria-live="polite"></article>
    </div>
    <footer class="wk-foot"><span><kbd>↑</kbd><kbd>↓</kbd> move</span><span><kbd>Enter</kbd> open</span><span><kbd>Esc</kbd> close</span><span><kbd>${esc(WIKI_KEY)}</kbd> toggle</span><span class="wk-foot-note"></span></footer>`;
  const scrim = document.createElement('div');
  scrim.className = 'wk-scrim';
  scrim.addEventListener('pointerdown', () => closeWiki());
  return { el, scrim };
}

export function openWiki({ query = null, open = null, tab = null } = {}) {
  if (!W) {
    const { el, scrim } = build();
    W = { el, scrim, input: el.querySelector('.wk-q'), list: el.querySelector('.wk-list'), read: el.querySelector('.wk-read'), tab: 'search', items: [], sel: -1, category: null, view: null, history: [], restore: document.activeElement, cardSeq: 0 };
    wire();
    const game = inGame();
    el.classList.toggle('in-game', game);
    if (!game) document.body.append(scrim);
    document.body.append(el);
    raise(el);
    placeInGame();
    addEventListener('resize', placeInGame);
    if (!reduce()) el.animate([{ opacity: 0, transform: 'translateY(-8px) scale(.985)' }, { opacity: 1, transform: 'none' }], { duration: 160, easing: 'ease-out' });
    W.el.querySelector('.wk-foot-note').textContent = game ? 'The game keeps running while this is open' : '';
  }
  if (tab) setTab(tab);
  else if (!W.view) setTab(open?.startsWith('tutorial:') ? 'learn' : 'search');
  if (query != null) { W.input.value = query; setTab('search'); runSearch(); }
  if (open) show(open);
  else if (!W.view || tab) { if (W.tab === 'learn') learnWelcome(); else if (!W.view) welcome(); }
  if (!open || query != null) W.input.focus({ preventScroll: true });
  return W;
}

export function closeWiki() {
  if (!W) return;
  const { el, scrim, restore } = W;
  removeEventListener('resize', placeInGame);
  clearTimeout(W.cardTimer);
  W = null;
  scrim.remove();
  if (reduce()) el.remove();
  else el.animate([{ opacity: 1 }, { opacity: 0, transform: 'translateY(-6px)' }], { duration: 120, easing: 'ease-in' }).finished.then(() => el.remove(), () => el.remove());
  if (restore?.isConnected && typeof restore.focus === 'function') restore.focus({ preventScroll: true });
}

export function toggleWiki(opts) {
  if (!W) return openWiki(opts);
  if (document.activeElement !== W.input) { W.input.focus(); W.input.select(); return W; }
  closeWiki();
  return null;
}

function reduce() {
  if (document.documentElement.classList.contains('reduce-motion')) return true;
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

// In a game, keep clear of the right rail (stack, timer, Pass) and the hand.
function placeInGame() {
  if (!W) return;
  const rail = document.querySelector('.tb-rail');
  const right = W.el.classList.contains('in-game') && rail ? Math.max(16, innerWidth - rail.getBoundingClientRect().left + 12) : null;
  W.el.style.setProperty('--wk-right', right == null ? '' : `${right}px`);
}

// ── Wiring ──────────────────────────────────────────────────────────────────────────────────
function wire() {
  const { el, input } = W;
  el.addEventListener('keydown', onKey);
  el.addEventListener('keyup', (e) => e.stopPropagation());
  el.addEventListener('pointerdown', (e) => e.stopPropagation()); // the table closes its menus on pointerdown
  input.addEventListener('input', () => { W.category = null; setTab('search'); });
  el.querySelector('.wk-x').onclick = () => closeWiki();
  for (const b of el.querySelectorAll('.wk-tab')) b.onclick = () => { setTab(b.dataset.tab); if (b.dataset.tab === 'learn' && !W.view?.startsWith('tutorial:')) learnWelcome(); };
  el.addEventListener('click', onClick);
  el.addEventListener('contextmenu', (e) => {
    const slot = e.target.closest('.wk-cardslot.has-card, .wk-cardrow');
    if (slot) { e.preventDefault(); e.stopPropagation(); readCard(slot); }
  });
}

function onKey(e) {
  if (!W) return;
  e.stopPropagation(); // never reach the table's shortcuts
  if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'k') return; // the global handler has it
  const inInput = e.target === W.input;
  if (e.key === 'Escape') {
    e.preventDefault();
    if (inInput && W.input.value) { W.input.value = ''; runSearch(); return; }
    closeWiki();
    return;
  }
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    if (!inInput && !e.target.closest('.wk-list')) return;
    e.preventDefault();
    move(e.key === 'ArrowDown' ? 1 : -1);
    return;
  }
  if (e.key === 'Enter' && inInput) {
    e.preventDefault();
    const it = W.items[W.sel >= 0 ? W.sel : 0];
    if (it) activate(it);
    return;
  }
  if (!inInput && W.view?.startsWith('tutorial:') && !e.target.closest('input, textarea, select')) {
    if (e.key === 'ArrowRight') { e.preventDefault(); turnPage(1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); turnPage(-1); }
  }
}

function onClick(e) {
  const a = e.target.closest('[data-open]');
  if (a) { e.preventDefault(); show(a.dataset.open, { push: true }); return; }
  const cl = e.target.closest('.wk-cardlink');
  if (cl) { e.preventDefault(); openCardByName(cl.dataset.card, cl); return; }
  const slot = e.target.closest('.wk-cardslot');
  if (slot) { e.preventDefault(); if (slot._card) readCard(slot); else openCardByName(slot.dataset.card, slot); return; }
  const row = e.target.closest('.wk-row');
  if (row) { e.preventDefault(); const it = W.items[Number(row.dataset.i)]; if (it) { W.sel = Number(row.dataset.i); markSel(); activate(it); } return; }
  const act = e.target.closest('[data-wk]');
  if (act) {
    e.preventDefault();
    const k = act.dataset.wk;
    if (k === 'back') back();
    else if (k === 'prev') turnPage(-1);
    else if (k === 'next') turnPage(1);
    else if (k === 'finish') finishTutorial();
    else if (k === 'page') goPage(Number(act.dataset.page));
    else if (k === 'query') { W.input.value = act.dataset.q; setTab('search'); runSearch(); W.input.focus(); }
    else if (k === 'card') readCard(act);
  }
}

function setTab(tab) {
  W.tab = tab;
  for (const b of W.el.querySelectorAll('.wk-tab')) { const on = b.dataset.tab === tab; b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); }
  W.el.dataset.tab = tab;
  if (tab === 'learn') listTutorials(); else runSearch();
}

// ── The list ────────────────────────────────────────────────────────────────────────────────
function rowHTML(it, i) {
  if (it.head) return `<div class="wk-group" role="presentation">${esc(it.head)}</div>`;
  const done = it.type === 'tutorial' && tutorialsDone().has(it.id);
  const kind = it.type === 'card' ? (it.card.type || 'Card') : it.kindLabel || KINDS[it.kind]?.label || '';
  return `<button type="button" class="wk-row${it.type === 'card' ? ' wk-cardrow' : ''}${it.more ? ' wk-more' : ''}" role="option" data-i="${i}" id="wk-r${i}">
    <span class="wk-rtitle">${done ? `<i class="wk-done" title="Finished">${I.check}</i>` : ''}${it.type === 'card' && it.card.cost ? `<span class="wk-rcost">${symbolsHTML(it.card.cost)}</span>` : ''}<span>${esc(it.title)}</span></span>
    <span class="wk-rkind">${esc(kind)}${it.minutes ? ` · ${it.minutes} min` : ''}${it.count != null ? ` · ${it.count}` : ''}</span>
    ${it.summary ? `<span class="wk-rsum">${esc(it.summary)}</span>` : ''}</button>`;
}

function renderList(items) {
  W.items = items;
  W.list.innerHTML = items.length ? items.map(rowHTML).join('') : '';
  W.sel = items.findIndex((x) => !x.head);
  markSel();
}

function markSel() {
  for (const r of W.list.querySelectorAll('.wk-row')) r.classList.toggle('sel', Number(r.dataset.i) === W.sel);
  const cur = W.list.querySelector('.wk-row.sel');
  if (cur) { W.input.setAttribute('aria-activedescendant', cur.id); cur.scrollIntoView({ block: 'nearest' }); }
  else W.input.removeAttribute('aria-activedescendant');
}

function move(d) {
  const n = W.items.length;
  if (!n) return;
  let i = W.sel;
  for (let k = 0; k < n; k++) { i = (i + d + n) % n; if (!W.items[i].head) break; }
  W.sel = i;
  markSel();
  const row = W.list.querySelector('.wk-row.sel');
  if (document.activeElement !== W.input) row?.focus({ preventScroll: true });
}

function activate(it) {
  if (it.category) { W.category = it.category; runSearch(); return; }
  if (it.up) { W.category = null; runSearch(); return; }
  if (it.type === 'card') { readCard({ _card: it.card }); return; }
  show(it.key, { push: true });
}

const hitItem = (h) => ({ key: h.key, type: h.type, id: h.id, kind: h.kind, title: h.title, summary: h.summary, minutes: h.entry?.minutes });

function runSearch() {
  if (!W || W.tab !== 'search') return;
  const q = W.input.value.trim();
  clearTimeout(W.cardTimer);
  if (!q) {
    if (W.category) {
      renderList([{ up: true, title: 'All topics', kindLabel: 'Back', type: 'up' }, { head: KINDS[W.category].plural }, ...browse(W.category).map(hitItem)]);
      W.sel = 2; markSel();
    } else {
      renderList([{ head: 'Browse' }, ...CATEGORY_ORDER.map((k) => ({ category: k, title: KINDS[k].plural, type: 'category', count: browse(k).length, kindLabel: 'Topic' }))]);
    }
    return;
  }
  const hits = searchWiki(q, { limit: 30 }).map(hitItem);
  const items = hits.length ? [{ head: 'Rules and guides' }, ...hits] : [];
  renderList(items);
  if (!hits.length) W.list.innerHTML = `<p class="wk-none">Nothing in the wiki for “${esc(q)}”.</p>`;
  // cards come from the server, a moment later
  const seq = ++W.cardSeq;
  W.cardTimer = setTimeout(async () => {
    let cards = [];
    try {
      const r = await fetch(`/api/cards?q=${encodeURIComponent(q)}&limit=8`, { credentials: 'same-origin' });
      if (r.ok) cards = (await r.json()).cards || [];
    } catch { /* offline: wiki results only */ }
    if (!W || seq !== W.cardSeq || !cards.length) return;
    const selKey = W.items[W.sel]?.key;
    const cardItems = cards.map((c) => ({ type: 'card', key: `card:${c.id}`, title: c.name, card: c }));
    const all = [...(hits.length ? W.items : []), { head: 'Cards' }, ...cardItems];
    W.items = all;
    W.list.innerHTML = all.map(rowHTML).join('');
    const keep = all.findIndex((x) => x.key && x.key === selKey);
    W.sel = keep >= 0 ? keep : all.findIndex((x) => !x.head);
    markSel();
  }, 180);
}

function listTutorials() {
  const items = [];
  for (const g of GROUPS) {
    items.push({ head: g.title });
    for (const t of TUTORIALS.filter((x) => x.group === g.id)) items.push({ key: `tutorial:${t.id}`, type: 'tutorial', id: t.id, kind: 'tutorial', title: t.title, summary: t.blurb, minutes: t.minutes });
  }
  renderList(items);
  const at = W.view ? items.findIndex((x) => x.key === W.view) : -1;
  if (at >= 0) { W.sel = at; markSel(); }
}

// ── The reader ──────────────────────────────────────────────────────────────────────────────
function setRead(html, view, { push = false } = {}) {
  if (push && W.view && W.view !== view) W.history.push(W.view);
  W.view = view;
  W.read.innerHTML = html;
  W.read.scrollTop = 0;
  fillCards(W.read);
}
const backBtn = () => (W.history.length ? `<button type="button" class="wk-back" data-wk="back">${I.back}Back</button>` : '');

function back() {
  const prev = W.history.pop();
  if (prev) show(prev, { push: false });
}

function show(key, { push = false } = {}) {
  if (!W) return;
  if (key.startsWith('tutorial:')) {
    const t = TUTORIALS.find((x) => `tutorial:${x.id}` === key);
    if (!t) return;
    if (W.tab !== 'learn') setTab('learn');
    const place = store.get(PLACE_KEY, {});
    openTutorial(t, Math.min(place[t.id] || 0, t.pages.length - 1), { push });
    return;
  }
  const e = entryByKey(key);
  if (!e) return;
  const g = e.entry;
  const related = (e.type === 'term'
    ? (g.related || []).map((r) => resolveLink(r)).filter(Boolean)
    : (g.related || []).map((r) => resolveLink(r)).filter(Boolean))
    .filter((r) => r.key !== key);
  const relatedHTML = related.length ? `<div class="wk-related"><div class="wk-label">Related</div><div class="wk-chips">${related.map((r) => `<a href="#" class="wk-chip" data-open="${esc(r.key)}">${esc(r.type === 'term' ? cap(r.entry.term) : r.entry.title)}</a>`).join('')}</div></div>` : '';
  const head = `<header class="wk-rhead">${backBtn()}<div class="wk-kind">${esc(KINDS[e.kind]?.label || '')}</div><h2>${esc(e.title)}</h2></header>`;
  let body;
  if (e.type === 'term') {
    body = `<p class="wk-lede">${richHTML(linkGlossaryWords(g.text, g))}</p>
      <figure class="wk-example"><figcaption>Example</figcaption><p>${richHTML(linkGlossaryWords(g.example, g))}</p></figure>
      ${relatedHTML}
      <footer class="wk-cr">Comprehensive Rules ${esc(g.rule)}${g.aliases.length ? ` · also: ${g.aliases.slice(0, 4).map(esc).join(', ')}` : ''}</footer>`;
  } else {
    body = `<p class="wk-lede">${richHTML(g.summary)}</p>${blocksHTML(g.body)}${relatedHTML}`;
  }
  setRead(head + body, key, { push });
}

// Glossary text is plain: link the other glossary terms in it (not the entry itself).
function linkGlossaryWords(text, self) {
  let out = '';
  let last = 0;
  const re = /\b(flying|reach|trample|deathtouch|first strike|double strike|haste|lifelink|vigilance|menace|hexproof|indestructible|ward|counter|sacrifice|exile|destroy|token|mana value|the stack|priority|graveyard|library|battlefield|summoning sickness|target|attack|block|combat damage|state-based actions|triggered ability|activated ability|static ability|commander|loyalty|life)\b/gi;
  for (const m of String(text).matchAll(re)) {
    const hit = resolveLink(m[1]);
    if (!hit || (hit.type === 'term' && hit.entry === self)) continue;
    out += text.slice(last, m.index).replace(/\[\[|\]\]/g, '') + `[[${m[1]}]]`;
    last = m.index + m[0].length;
  }
  return out + text.slice(last);
}

function welcome() {
  W.history = [];
  setRead(`<header class="wk-rhead"><div class="wk-kind">Rules wiki</div><h2>What do you want to look up?</h2></header>
    <p class="wk-lede">Search keywords, keyword actions, game terms, card types, common effects, game modes, how this table works, and every card.</p>
    <div class="wk-chips wk-suggest">${['Trample', 'The stack', 'Commander', 'Board wipe', 'Ward', 'Give keywords', 'Equipment', 'Response window'].map((q) => `<button type="button" class="wk-chip" data-wk="query" data-q="${esc(q)}">${esc(q)}</button>`).join('')}</div>
    <div class="wk-learnbox"><div>${I.cap}</div><div><b>New to Magic?</b> The Learn tab has short tutorials: the basics, using this table, free-for-all, Commander and deeper dives.<br><a href="#" class="wk-link" data-open="tutorial:basics">Start “How to play Magic”</a></div></div>`, null);
}

function learnWelcome() {
  const done = tutorialsDone();
  const next = TUTORIALS.find((t) => !done.has(t.id));
  W.history = [];
  setRead(`<header class="wk-rhead"><div class="wk-kind">Learn</div><h2>Tutorials</h2></header>
    <p class="wk-lede">Short, skippable guides. Start with the basics if you're new, or jump to whatever you need.</p>
    <p class="wk-progress-line">${done.size} of ${TUTORIALS.length} finished.</p>
    ${next ? `<p><a href="#" class="wk-link wk-big" data-open="tutorial:${esc(next.id)}">${done.size ? 'Next up' : 'Start'}: ${esc(next.title)} ${I.next}</a></p>` : '<p>You\'ve finished them all. Search the wiki any time for the details.</p>'}
    ${practiceBox()}
    ${lessonsBox()}`, null);
}

// Lessons (public/lesson-data.js): one-turn puzzles on a set-up board. app.js starts one from
// data-lesson. Offered out of a game, and in a practice game (it only leaves the practice table).
function lessonsBox() {
  if (inGame() && !document.querySelector('.tb-coach')) return '';
  const done = lessonsDone();
  return `<section class="wk-lessons"><h3>Lessons</h3>
    <p class="wk-rsum">Short puzzles against the bot, each on a board set up to teach one idea. Win in one turn. ${done.size} of ${LESSONS.length} won.</p>
    <ol class="wk-lesson-list">${LESSONS.map((l, i) => `<li><button type="button" class="wk-lesson${done.has(l.id) ? ' done' : ''}" data-lesson="${esc(l.id)}">
      <span class="wk-lesson-n">${done.has(l.id) ? I.check : i + 1}</span>
      <span class="wk-lesson-txt"><b>${esc(l.title)}</b><small>${esc(l.blurb)}</small></span>${I.next}</button></li>`).join('')}</ol></section>`;
}

// A practice game against a bot, with tips on the table (app.js starts it from data-practice).
// Not offered during a game: it would take you away from that table.
function practiceBox() {
  if (inGame()) return '';
  return `<div class="wk-learnbox wk-practice"><div>${I.cap}</div><div><b>Try it for real.</b> Play a practice game against a bot, with a tip at every step. You go first, with a simple red-green deck.<br><button type="button" class="wk-btn primary" data-practice>Play a practice game ${I.next}</button></div></div>`;
}

let curTut = null;
function openTutorial(t, page, { push = false } = {}) {
  curTut = { t, page };
  const place = store.get(PLACE_KEY, {});
  place[t.id] = page;
  store.set(PLACE_KEY, place);
  const p = t.pages[page];
  const last = page === t.pages.length - 1;
  const dots = t.pages.map((pg, i) => `<button type="button" class="wk-dot${i === page ? ' on' : ''}${i < page ? ' past' : ''}" data-wk="page" data-page="${i}" aria-label="Page ${i + 1}: ${esc(pg.title)}" title="${esc(pg.title)}"></button>`).join('');
  setRead(`<header class="wk-rhead">${backBtn()}<div class="wk-kind">${esc(GROUPS.find((g) => g.id === t.group)?.title || 'Tutorial')} · ${esc(t.title)}</div>
      <h2>${esc(p.title)}</h2><div class="wk-dots" role="group" aria-label="Pages">${dots}<span class="wk-pageno">${page + 1} / ${t.pages.length}</span></div></header>
    <div class="wk-page">${blocksHTML(p.body)}</div>
    <footer class="wk-pager">
      <button type="button" class="wk-btn" data-wk="prev" ${page ? '' : 'disabled'}>${I.back}Back</button>
      <span class="wk-pagerhint"><kbd>←</kbd><kbd>→</kbd></span>
      ${last ? `<button type="button" class="wk-btn primary" data-wk="finish">${I.check}Finish</button>` : `<button type="button" class="wk-btn primary" data-wk="next">Next ${I.next}</button>`}
    </footer>`, `tutorial:${t.id}`, { push });
  const at = W.items.findIndex((x) => x.key === `tutorial:${t.id}`);
  if (at >= 0) { W.sel = at; markSel(); }
}
function goPage(i) { if (curTut && W?.view === `tutorial:${curTut.t.id}`) openTutorial(curTut.t, Math.max(0, Math.min(i, curTut.t.pages.length - 1))); }
function turnPage(d) {
  if (!curTut || W?.view !== `tutorial:${curTut.t.id}`) return;
  const i = curTut.page + d;
  if (i >= curTut.t.pages.length) { finishTutorial(); return; }
  if (i >= 0) openTutorial(curTut.t, i);
}
function finishTutorial() {
  if (!curTut) return;
  const { t } = curTut;
  markDone(t.id);
  const place = store.get(PLACE_KEY, {}); delete place[t.id]; store.set(PLACE_KEY, place);
  const done = tutorialsDone();
  const next = TUTORIALS.find((x) => !done.has(x.id) && x.group === t.group) || TUTORIALS.find((x) => !done.has(x.id));
  setRead(`<header class="wk-rhead"><div class="wk-kind">${esc(t.title)}</div><h2>Finished</h2></header>
    <div class="wk-finish">${I.check}</div>
    <p class="wk-lede">That's “${esc(t.title)}” done. ${done.size} of ${TUTORIALS.length} tutorials finished.</p>
    ${next ? `<p><a href="#" class="wk-link wk-big" data-open="tutorial:${esc(next.id)}">Next: ${esc(next.title)} ${I.next}</a></p><p class="wk-rsum">${esc(next.blurb)}</p>` : '<p>That was the last one. Press <kbd>' + esc(WIKI_KEY) + '</kbd> whenever you want to look something up.</p>'}
    <p><a href="#" class="wk-link" data-open="tutorial:${esc(t.id)}">Read it again</a></p>
    ${t.group === 'start' ? practiceBox() + lessonsBox() : ''}`, `done:${t.id}`);
  listTutorials();
}

// ── Cards ───────────────────────────────────────────────────────────────────────────────────
async function openCardByName(name, anchor) {
  const pv = await getPreview();
  const card = await pv?.getCardByName(name).catch(() => null);
  if (!card) { window.toast?.(`“${name}” isn't in the card data on this table yet`, 'error'); return; }
  pv.openPreview(card, { anchor });
}
async function readCard(src) {
  const pv = await getPreview();
  const card = src._card;
  if (pv && card) pv.openPreview(card, { anchor: src instanceof Element ? src : W?.read });
}

// ── Startup ─────────────────────────────────────────────────────────────────────────────────
let installed = false;
export function installWiki() {
  if (installed) return;
  installed = true;
  document.addEventListener('keydown', (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.key.toLowerCase() !== 'k') return;
    e.preventDefault();
    e.stopPropagation();
    toggleWiki();
  }, true);
  // anything marked data-wiki opens it: data-wiki="search" | "learn" | a key like "tutorial:basics"
  document.addEventListener('click', (e) => {
    const b = e.target.closest?.('[data-wiki]');
    if (!b || W?.el.contains(b)) return;
    e.preventDefault();
    const v = b.dataset.wiki;
    if (v === 'learn' || v === 'search') openWiki({ tab: v });
    else openWiki({ open: v });
  });
}
