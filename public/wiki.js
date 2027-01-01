// The rules wiki and tutorials overlay (DESIGN.md "Rules wiki and tutorials").
//
//   installWiki()                     Ctrl+K / Cmd+K anywhere toggles it; call once at startup
//   openWiki({ query, open, tab })    open it; `open` is a key ('term:flying', 'article:ramp', 'tutorial:basics', 'kind:keyword');
//                                     tab 'learn' opens the guides
//   closeWiki() / toggleWiki() / isWikiOpen()
//
// A page under the top bar: a search box and the topics on the left, then a reader with a lesson to try and what the
// page goes with beside it. In a game it's a floating panel instead, which leaves the right rail uncovered and has no
// backdrop, so the stack, the response timer and its buttons stay usable; the game isn't paused. Keys typed inside it
// never reach the table's shortcuts. Cards open in the usual preview (preview.js) above it.

import { raise } from './top-layer.js';
import { renderCard, symbolsHTML } from './card-frame.js';
import { searchWiki, resolveLink, browse, entryByKey, KINDS } from './wiki-data.js';
import { TUTORIALS, GROUPS } from './tutorial-data.js';
import { LESSONS } from './lesson-data.js';

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const IS_MAC = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent || '');
export const WIKI_KEY = IS_MAC ? '⌘K' : 'Ctrl+K';
const DONE_KEY = 'mtg.learn.done';
const PLACE_KEY = 'mtg.learn.page';
const CATEGORY_ORDER = ['keyword', 'action', 'game', 'type', 'turn', 'zone', 'effect', 'mode', 'app', 'tutorial'];

const SVG = (d, extra = '') => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" ${extra}>${d}</svg>`;
const I = {
  search: SVG('<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>'),
  x: SVG('<path d="M6 6l12 12M18 6L6 18"/>'),
  back: SVG('<path d="M15 18l-6-6 6-6"/>'),
  next: SVG('<path d="M9 6l6 6-6 6"/>'),
  check: SVG('<path d="M5 12.5l4.5 4.5L19 7.5"/>'),
  arrow: SVG('<path d="M4 12h15M13 6l6 6-6 6"/>'),
  player: SVG('<circle cx="12" cy="8.500" r="3.800"/><path d="M4.800 20c.8-4 3.700-6 7.200-6s6.400 2 7.200 6"/>'),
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
        slot.replaceChildren(renderCard(card, { size: 'hand' }));
        slot._card = card;
        slot.classList.add('has-card');
      } catch { /* leave the name */ }
    }).catch(() => {});
  }
}

// ── State ───────────────────────────────────────────────────────────────────────────────────
let W = null; // { el, input, list, read, items, sel, view, history, restore, nav, cardSeq, cardTimer }

export const isWikiOpen = () => !!W;

function inGame() {
  const t = document.getElementById('table');
  return !!t && !t.classList.contains('hidden') && !!document.querySelector('.tb-rail');
}

function build() {
  const el = document.createElement('div');
  el.className = 'wk';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', 'Rules wiki and guides');
  el.innerHTML = `
    <div class="wk-left">
      <div class="wk-find"><label class="search">${I.search}<input class="wk-q input" type="search" placeholder="Search the rules" autocomplete="off" spellcheck="false" aria-label="Search the rules wiki"></label>
        <button type="button" class="icon-btn wk-x" aria-label="Close the rules wiki" title="Close (Esc)">${I.x}</button></div>
      <div class="wk-list" role="listbox" aria-label="Topics"></div>
      <p class="wk-running">The game keeps running while this is open.</p>
    </div>
    <article class="wk-read" tabindex="-1" aria-live="polite"></article>`;
  return el;
}

// `topics`: { title, items: [{ key, title }] } lists one card's pages (a card preview's rules button).
export function openWiki({ query = null, open = null, tab = null, topics = null } = {}) {
  if (!W) {
    const el = build(), game = inGame();
    W = { el, input: el.querySelector('.wk-q'), list: el.querySelector('.wk-list'), read: el.querySelector('.wk-read'), items: [], sel: -1, view: null, history: [], restore: document.activeElement, cardSeq: 0 };
    wire();
    el.classList.toggle('in-game', game);
    document.body.append(el);
    raise(el);
    place();
    addEventListener('resize', place);
    if (!game) { // a page of its own: Learn is where you are until it closes
      document.documentElement.classList.add('wk-open');
      W.nav = document.querySelector('#topbar [data-nav][aria-current]');
      el.classList.toggle('covers', W.nav?.dataset.nav !== 'learn'); // opened over another screen: a cross goes back to it
      W.nav?.removeAttribute('aria-current');
      document.querySelector('#topbar [data-nav=learn]')?.setAttribute('aria-current', 'page');
    }
    if (!reduce()) el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 140, easing: 'ease-out' });
  }
  if (query != null) { W.input.value = query; runSearch(); }
  if (topics?.items?.length) {
    W.input.value = '';
    renderList([{ up: true, title: 'All topics' }, { head: topics.title }, ...topics.items.map((l) => { const e = entryByKey(l.key); return { key: l.key, type: e?.type, kind: e?.kind, title: l.title }; })]);
    open = topics.items[0].key;
  } else if (query == null && (open || tab || !W.items.length)) { W.input.value = ''; runSearch(); }
  if (open) show(open);
  else if (tab === 'learn') show('kind:tutorial');
  else if (!W.view || tab) welcome();
  if (!matchMedia('(pointer: coarse)').matches && (!open || query != null)) W.input.focus({ preventScroll: true });
  return W;
}

export function closeWiki() {
  if (!W) return;
  const { el, restore, nav } = W;
  removeEventListener('resize', place);
  clearTimeout(W.cardTimer);
  W = null;
  document.documentElement.classList.remove('wk-open');
  if (nav) { document.querySelector('#topbar [aria-current]')?.removeAttribute('aria-current'); nav.setAttribute('aria-current', 'page'); }
  if (reduce()) el.remove();
  else el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 110, easing: 'ease-in' }).finished.then(() => el.remove(), () => el.remove());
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

// Under the top bar; in a game, clear of the right rail (stack, timer, Pass) and the hand.
function place() {
  if (!W) return;
  const rail = W.el.classList.contains('in-game') && document.querySelector('.tb-rail'), bar = document.getElementById('topbar');
  W.el.style.setProperty('--wk-right', rail ? `${Math.max(16, innerWidth - rail.getBoundingClientRect().left + 12)}px` : '');
  W.el.style.setProperty('--wk-top', `${bar && !bar.classList.contains('hidden') ? Math.round(bar.getBoundingClientRect().height) : 0}px`);
}

// ── Wiring ──────────────────────────────────────────────────────────────────────────────────
function wire() {
  const { el, input } = W;
  el.addEventListener('keydown', onKey);
  el.addEventListener('keyup', (e) => e.stopPropagation());
  el.addEventListener('pointerdown', (e) => e.stopPropagation()); // the table closes its menus on pointerdown
  input.addEventListener('input', () => { runSearch(); el.classList.toggle('finding', !!input.value.trim()); });
  el.querySelector('.wk-x').onclick = () => closeWiki();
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
    else if (k === 'query') { W.input.value = act.dataset.q; runSearch(); const it = W.items.find((x) => !x.head); if (it) activate(it); }
    else if (k === 'card') readCard(act);
  }
}

// ── The list ────────────────────────────────────────────────────────────────────────────────
function rowHTML(it, i) {
  if (it.head) return `<div class="wk-group" role="presentation">${esc(it.head)}</div>`;
  if (it.category) return `<button type="button" class="wk-row wk-cat" role="option" data-i="${i}" id="wk-r${i}"><span>${esc(it.title)}</span><small>${it.count}</small></button>`;
  if (it.up) return `<button type="button" class="wk-row wk-cat" role="option" data-i="${i}" id="wk-r${i}">${I.back}<span>${esc(it.title)}</span></button>`;
  const kind = it.type === 'card' ? (it.card.type || 'Card') : it.kindLabel || KINDS[it.kind]?.label || '';
  return `<button type="button" class="wk-row${it.type === 'card' ? ' wk-cardrow' : ''}" role="option" data-i="${i}" id="wk-r${i}">
    <span class="wk-rtitle"><span>${esc(it.title)}</span>${it.type === 'card' && it.card.cost ? `<span class="wk-rcost">${symbolsHTML(it.card.cost)}</span>` : ''}</span><small>${esc(kind)}</small></button>`;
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
  if (it.category) { show(`kind:${it.category}`, { push: true }); return; }
  if (it.up) { runSearch(); markView(); return; }
  if (it.type === 'card') { readCard({ _card: it.card }); return; }
  show(it.key, { push: true });
}

const hitItem = (h) => ({ key: h.key, type: h.type, id: h.id, kind: h.kind, title: h.title, summary: h.summary });
const PLURAL = (k) => KINDS[k].plural;
// the row of what is being read: its topic, or the search hit itself
function markView() {
  const kind = W.view?.startsWith('kind:') ? W.view.slice(5) : W.view && entryByKey(W.view.replace(/^done:/, 'tutorial:'))?.kind;
  const at = W.items.findIndex((x) => (x.category ? x.category === kind : x.key && x.key === W.view));
  if (at >= 0 || W.items[0]?.category) { W.sel = at; markSel(); }
}

function runSearch() {
  if (!W) return;
  const q = W.input.value.trim();
  clearTimeout(W.cardTimer);
  if (!q) {
    renderList(CATEGORY_ORDER.map((k) => ({ category: k, title: PLURAL(k), count: browse(k).length })));
    markView();
    return;
  }
  const hits = searchWiki(q, { limit: 30 }).map(hitItem);
  const items = hits.length ? [{ head: 'Rules and guides' }, ...hits] : [];
  renderList(items);
  if (!hits.length) W.list.innerHTML = `<p class="wk-none">Nothing in the rules for “${esc(q)}”.</p>`;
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

// ── The reader ──────────────────────────────────────────────────────────────────────────────
function setRead(html, view, { push = false, aside = '' } = {}) {
  if (push && W.view !== view) W.history.push(W.view || 'home');
  W.view = view;
  W.el.classList.toggle('reading', !!view); W.el.classList.remove('finding'); // a phone shows the list or the page
  const from = W.history.at(-1);
  W.read.innerHTML = `${from && view ? `<button type="button" class="link-btn wk-back${/^(home|kind:)/.test(from) ? ' plain' : ''}" data-wk="back">${I.back}Back</button>` : ''}<div class="wk-main">${html}</div>${aside ? `<aside class="wk-aside">${aside}</aside>` : ''}`;
  W.read.scrollTop = 0;
  markView();
  fillCards(W.read);
}
const headHTML = (kind, title) => `${kind ? `<button type="button" class="wk-kind" data-open="kind:${kind}">${esc(PLURAL(kind))}</button>` : ''}<h1>${title}</h1>`;

function back() {
  const prev = W.history.pop();
  if (prev === 'home') welcome();
  else if (prev) show(prev);
}

// Everything of one kind, A to Z; short lists say what each one is, and the guides go by group.
function index(kind, { push }) {
  const list = browse(kind), done = tutorialsDone();
  const row = (e, sub = '') => `<li><button type="button" data-open="${esc(e.key)}"><span class="two"><b>${esc(e.title)}</b>${sub ? `<small>${symbolsHTML(sub)}</small>` : ''}</span></button></li>`;
  let body;
  if (kind === 'tutorial') {
    body = GROUPS.map((g) => `<h2>${esc(g.title)}</h2><ul class="wk-index guides">${TUTORIALS.filter((t) => t.group === g.id).map((t) => `<li><button type="button" data-open="tutorial:${esc(t.id)}"><span class="two"><b>${esc(t.title)}</b><small>${esc(t.blurb)}</small></span><span class="wk-mins">${done.has(t.id) ? `<i class="wk-done">${I.check}</i>Read` : `${t.minutes} min`}</span></button></li>`).join('')}</ul>`).join('');
  } else if (list.length <= 60) body = `<ul class="wk-index said">${list.map((e) => row(e, e.summary)).join('')}</ul>`;
  else {
    const by = new Map();
    for (const e of list) { const l = /[a-z]/i.test(e.title[0]) ? e.title[0].toUpperCase() : '#'; by.set(l, [...(by.get(l) || []), e]); }
    body = [...by].map(([l, es]) => `<section class="wk-az"><h2>${l}</h2><ul class="wk-index">${es.map((e) => row(e)).join('')}</ul></section>`).join('');
  }
  setRead(`<div class="wk-wide"><h1>${esc(PLURAL(kind))}</h1>${body}</div>`, `kind:${kind}`, { push });
}

// What happens in combat, drawn with real cards: each step is a card, damage on its way, or the player.
const FIGS = {
  trample: [['Colossal Dreadmaw'], [2, 'to the blocker'], ['Grizzly Bears'], [4, 'to the player', true], 0],
  deathtouch: [['Typhoid Rats'], [1, 'is enough'], ['Colossal Dreadmaw']],
  'first strike': [['White Knight'], [2, 'first'], ['Grizzly Bears']],
};
const figHTML = (term) => (FIGS[term] ? `<div class="wk-fig">${FIGS[term].map((x) => (!x ? `<span class="wk-player">${I.player}</span>` : x.length > 1 ? `<span class="wk-hit${x[2] ? ' hot' : ''}"><b>${x[0]}</b>${I.arrow}<small>${esc(x[1])}</small></span>` : `<button type="button" class="wk-cardslot" data-card="${esc(x[0])}" aria-label="${esc(x[0])}: read the card"><span class="wk-cardname">${esc(x[0])}</span></button>`)).join('')}</div>` : '');

// Beside a page: the lesson that teaches it, and what it goes with.
function asideHTML(e, key) {
  const lesson = LESSONS.find((l) => l.wiki === key), links = (e.entry.related || []).map((r) => resolveLink(r)).filter((r) => r && r.key !== key);
  const title = (r) => (r.type === 'term' ? cap(r.entry.term) : r.entry.title);
  return `${lesson ? `<h2>Try it</h2><button type="button" class="wk-try" data-lesson="${esc(lesson.id)}"><span class="wk-tryart"></span><b>Play the lesson: ${esc(lesson.title)}</b></button>` : ''}
    ${links.length ? `<h2>Goes with</h2><ul class="wk-with">${[...new Map(links.map((r) => [r.key, r])).values()].map((r) => `<li><button type="button" data-open="${esc(r.key)}"><span>${esc(title(r))}</span>${I.next}</button></li>`).join('')}</ul>` : ''}`.trim();
}
// the lesson's picture: the first card of yours in it
async function tryArt(key) {
  const l = LESSONS.find((x) => x.wiki === key), box = W?.read.querySelector('.wk-tryart');
  const name = l && [...(l.you?.hand || []), ...(l.you?.battlefield || [])].map((c) => c.name || c).find((x) => !/^(Plains|Island|Swamp|Mountain|Forest)$/.test(x));
  const c = box && name && await (await getPreview())?.getCardByName(name).catch(() => null);
  if (c?.id && box.isConnected) box.style.backgroundImage = `url("/art/${c.artId || c.id}.jpg")`;
}

function show(key, { push = false } = {}) {
  if (!W) return;
  if (key.startsWith('kind:')) { index(key.slice(5), { push }); return; }
  if (key.startsWith('done:')) key = `tutorial:${key.slice(5)}`;
  if (key.startsWith('tutorial:')) {
    const t = TUTORIALS.find((x) => `tutorial:${x.id}` === key);
    if (t) openTutorial(t, Math.min(store.get(PLACE_KEY, {})[t.id] || 0, t.pages.length - 1), { push });
    return;
  }
  const e = entryByKey(key);
  if (!e) return;
  const g = e.entry;
  const body = e.type === 'term'
    ? `<p class="wk-lede">${richHTML(linkGlossaryWords(g.text, g))}</p>${figHTML(g.term)}<p>${richHTML(linkGlossaryWords(g.example, g))}</p>
      <p class="wk-cr">${g.aliases.length ? `Also: ${g.aliases.slice(0, 4).map(esc).join(', ')}. ` : ''}Comprehensive Rules ${esc(g.rule)}.</p>`
    : `<p class="wk-lede">${richHTML(g.summary)}</p>${blocksHTML(g.body)}`;
  setRead(headHTML(e.kind, esc(e.title)) + body, key, { push, aside: asideHTML(e, key) });
  tryArt(key);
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
  setRead(`<h1 class="wk-ask">What do you want to look up?</h1>
    <p class="wk-lede">Every keyword, rule and game term, how this table works, and every card.</p>
    <div class="wk-chips">${['Trample', 'The stack', 'Commander', 'Board wipe', 'Ward', 'Equipment', 'Response window'].map((q) => `<button type="button" class="chip" data-wk="query" data-q="${esc(q)}">${esc(q)}</button>`).join('')}</div>`, null);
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
  setRead(`<button type="button" class="wk-kind" data-open="kind:tutorial">${esc(t.title)}</button><h1>${esc(p.title)}</h1>
    <div class="wk-dots" role="group" aria-label="Pages">${dots}<span class="wk-pageno">${page + 1} of ${t.pages.length}</span></div>
    <div class="wk-page">${blocksHTML(p.body)}</div>
    <footer class="wk-pager">
      <button type="button" class="btn" data-wk="prev" ${page ? '' : 'disabled'}>${I.back}Back</button>
      ${last ? `<button type="button" class="btn primary" data-wk="finish">${I.check}Finish</button>` : `<button type="button" class="btn primary" data-wk="next">Next${I.next}</button>`}
    </footer>`, `tutorial:${t.id}`, { push });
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
  setRead(`<button type="button" class="wk-kind" data-open="kind:tutorial">Guides</button><h1>${esc(t.title)}</h1>
    <p class="wk-lede">That’s the end of this guide. You’ve read ${done.size} of ${TUTORIALS.length}.</p>
    <div class="wk-pager still"><button type="button" class="btn" data-open="tutorial:${esc(t.id)}">Read it again</button>${next ? `<button type="button" class="btn primary" data-open="tutorial:${esc(next.id)}">Next: ${esc(next.title)}${I.next}</button>` : ''}</div>`, `done:${t.id}`);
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
    if (W && e.target.closest?.('#topbar [data-nav]')) closeWiki(); // the top bar goes somewhere else
    const b = e.target.closest?.('[data-wiki]');
    if (!b || W?.el.contains(b)) return;
    e.preventDefault();
    const v = b.dataset.wiki;
    if (v === 'learn' || v === 'search') openWiki({ tab: v });
    else openWiki({ open: v });
  });
}
