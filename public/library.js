// The Decks page (DESIGN.md "Deckbuilding"): your decks, the ones ready to play, every official deck (official.js),
// your friends' decks and the cards you own (collection.js), one tab each.
//   initLibrary(ctx)              ctx: { api, toast, show, ME, backToTavern, playDeck }
//   openLibrary({ tab, owner })   the page (#decks); owner: one friend's decks
//   drawLibrary()                 draw it again, if it is open (the decks or the collection changed)
//   redrawCollection()            the same for the cards you own, after an import
//   tileHTML(tile)                one deck as a tile, for every list of decks
import { esc, icon, pips, sym, COLOUR_NAME } from './settings.js';
import { rose, fanCards } from './kit.js';
import { normName } from './names.js';
import { closeMenu, openMenu } from './deck-menu.js';
import { loadCollection, buildCollection, drawCollection, facts } from './collection.js';
import { buildOfficial, showOfficial } from './official.js';
import { getDecks, refreshDecks, groupOf, GROUP_ORDER, FRIENDS, playerName, deckMenu, importDialog, loadCards, hideHover } from './decks.js';
import { generateDialog, openBuilder } from './builder.js';
import { openDeck } from './deck-page.js';

const $ = (id) => document.getElementById(id);
const COLOURS = ['W', 'U', 'B', 'R', 'G', 'C'];
const MINE = 'Your decks';
const store = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch { /* private mode */ } return null; };
const TABS = [['yours', 'Yours'], ['ready', 'Ready to play'], ['official', 'Official'], ['friends', 'Friends’'], ['collection', 'Collection']];
const SHELF_NOTE = {
  Baselines: 'Every card plays by itself',
  'Middle-earth': 'The Lord of the Rings and The Hobbit',
  'Built Commander decks': 'Made for this table, 100 cards, one of each',
  'Built 60-card decks': 'Made for this table, for 1v1 and free-for-all',
  'Commander precons': 'Magic’s own worlds, 100 cards, one of each',
  '60-card precons': 'Magic’s own worlds, for 1v1 and free-for-all',
  'Universes Beyond': 'Final Fantasy, Marvel, Star Trek and more',
};
const SHELF_FIRST = 10; // a shelf shows two rows, then "See all"

let ctx = null;
const lib = { tab: 'yours', q: '', colours: new Set(), format: 'all', pick: '', sort: store('mtg.lib.order') === 'played' ? 'played' : 'shelves' };

// ---------------------------------------------------------------- shared pieces
export const colourPips = () => `<div class="colour-pips" role="group" aria-label="Colours">${COLOURS.map((c) => `<button type="button" data-colour="${c}" title="${COLOUR_NAME[c]}" aria-pressed="false">${sym(c, COLOUR_NAME[c])}</button>`).join('')}</div>`;
export function lightPips(box, set) {
  for (const b of box.querySelectorAll('.colour-pips [data-colour]')) { const on = set.has(b.dataset.colour); b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }
}
// { attrs, art, lazy, tag, tagCls, have, name, colours, line, title }: art is a card's ref; lazy leaves the picture to the caller
export const tileHTML = (t) => `<button type="button" class="deck-tile" ${t.attrs}${t.art ? ` data-card-ref="${esc(t.art)}"` : ''}${t.title ? ` title="${esc(t.title)}"` : ''}>
    <span class="art"${t.picture || (t.art ? ` style="background-image:url('/art/${encodeURIComponent(t.art)}.jpg')"` : '')}>${t.tag ? `<span class="on-art${t.tagCls ? ` ${t.tagCls}` : ''}">${esc(t.tag)}</span>` : ''}${t.have ? `<span class="on-art low">${esc(t.have)}</span>` : ''}</span>
    <span class="info"><span class="nm">${esc(t.name)}</span><span class="line">${t.colours ? pips(t.colours) : ''}<small>${esc(t.line)}</small></span></span>
  </button>`;
export const byPlays = (a, b) => (b.plays || 0) - (a.plays || 0) || (b.wins || 0) - (a.wins || 0) || a.name.localeCompare(b.name);
export const wonText = (d) => (d.finished ? `Won ${d.wins || 0} of ${d.finished}` : d.plays ? `Played ${d.plays === 1 ? 'once' : `${d.plays} times`}` : '');
const fullSize = (d) => (d.format === 'commander' ? 100 : 60);
export function sinceText(at) {
  const day = (x) => { const d = new Date(x); return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5; };
  const n = day(Date.now()) - day(at);
  return n <= 0 ? 'today' : n === 1 ? 'yesterday' : n < 30 ? `${n} days ago` : `on ${new Date(at).toLocaleDateString(undefined, { day: 'numeric', month: 'long' })}`;
}
// What stands on a deck's picture: where its approval is, or that it isn't a whole deck yet.
export function deckTag(d) {
  const a = d.approval;
  if (a?.status === 'in-review') { const n = (a.of || 0) - (a.done || 0); return [d.mine && n ? `Waiting for ${n} friend${n === 1 ? '' : 's'}` : a.waiting ? 'Waiting for you' : 'In review', '']; }
  if (a?.status === 'changes') return ['Changes asked for', 'warn'];
  if (a?.status === 'draft' || (d.mine && d.cards < fullSize(d))) return ['Draft', ''];
  return ['', ''];
}
function deckLine(d) {
  if (d.mine && d.cards < fullSize(d)) return `${d.cards} of ${fullSize(d)} cards`;
  if (groupOf(d) === FRIENDS) return [playerName(d.owner), wonText(d).replace(/^W/, 'w').replace(/^P/, 'p')].filter(Boolean).join(', ');
  if (d.mine && d.approval?.status === 'in-review') return 'In review';
  return wonText(d) || (d.format === 'commander' ? 'Commander' : d.mine ? 'Not played yet' : `${d.cards} cards`);
}
function deckTile(d) {
  const [tag, tagCls] = deckTag(d), s = d.scripted, hand = s ? s.total - s.full : 0;
  const title = [d.name, hand > 0 ? `${hand} of its ${s.total} cards are played by hand` : 'Every card plays by itself', d.owned && `You own ${d.owned.have} of its ${d.owned.total} cards`].filter(Boolean).join('. ');
  return `<div class="deck-cell">${tileHTML({ attrs: `data-deck="${esc(d.id)}"`, art: d.keyCard, tag, tagCls, have: d.owned ? `${d.owned.have} of ${d.owned.total} owned` : '', name: d.name, colours: d.identity, line: deckLine(d), title })}
    <button type="button" class="deck-dots" data-menu="${esc(d.id)}" aria-label="Manage ${esc(d.name)}" aria-haspopup="menu" aria-expanded="false" title="Manage"><span>${icon('dots')}</span></button></div>`;
}

// ---------------------------------------------------------------- the page
export function initLibrary(c) {
  ctx = c;
  $('decks').innerHTML = `<main class="page lib-page">
    <header class="page-head"><h1>Decks</h1><span class="spacer"></span>
      <div class="lib-acts" id="libActs">
        <button type="button" class="btn not-phone" id="libImport">${icon('upload')}Import a list</button>
        <button type="button" class="btn not-phone" id="libGenerate">${icon('wand')}Generate</button>
        <button type="button" class="btn primary" id="libNew">${icon('plus')}<span class="not-phone">New deck</span><span class="phone-only">New</span></button>
      </div>
      <div class="lib-acts" id="colActs" hidden></div>
    </header>
    <div class="lib-bar">
      <div class="seg lib-tabs" role="tablist" aria-label="Decks">${TABS.map(([id, label]) => `<button type="button" role="tab" id="libTab-${id}" data-tab="${id}" aria-controls="libPane">${label}</button>`).join('')}</div>
      <div class="lib-tools" id="libTools">${colourPips()}
        <select class="input" id="libFormat" aria-label="Format"><option value="all">All formats</option><option value="constructed">60-card</option><option value="commander">Commander</option></select>
        <div class="search">${icon('search')}<input id="libSearch" class="input" placeholder="Search decks" spellcheck="false" autocomplete="off" aria-label="Search decks"></div>
      </div>
      <div class="lib-tools" id="offTools" hidden></div>
    </div>
    <div id="libPane" role="tabpanel"><div id="libGroups" class="lib-pane"></div><div id="offPane" class="lib-pane" hidden></div><div id="colPane" class="lib-pane" hidden></div></div>
  </main>`;
  const box = $('decks');
  for (const b of box.querySelectorAll('[data-tab]')) b.onclick = () => openTab(b.dataset.tab);
  box.querySelector('.lib-tabs').onkeydown = (e) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (!step) return;
    e.preventDefault();
    const all = [...box.querySelectorAll('[data-tab]')].filter((b) => !b.hidden), to = all[(all.indexOf(document.activeElement) + step + all.length) % all.length];
    to.click(); to.focus();
  };
  $('libImport').onclick = () => importNew();
  $('libGenerate').onclick = () => generateDialog();
  $('libNew').onclick = () => { // a phone has no room for three buttons
    if (getComputedStyle($('libImport')).display !== 'none') return openBuilder(null);
    openMenu($('libNew'), [{ id: 'new', label: 'Start from nothing', icon: 'plus' }, { id: 'import', label: 'Import a list', icon: 'upload' }, { id: 'generate', label: 'Generate', icon: 'wand' }], { label: 'New deck', icon,
      onPick: (id) => ({ new: () => openBuilder(null), import: () => importNew(), generate: () => generateDialog() })[id]() });
  };
  $('libSearch').oninput = () => { lib.q = normName($('libSearch').value); draw(); };
  $('libFormat').onchange = () => { lib.format = $('libFormat').value; draw(); };
  for (const b of $('libTools').querySelectorAll('[data-colour]')) b.onclick = () => { if (!lib.colours.delete(b.dataset.colour)) lib.colours.add(b.dataset.colour); draw(); };
  $('libGroups').onclick = onClick;
  buildOfficial($('offTools'), $('offPane'), { ...ctx, openDeck });
  buildCollection($('colPane'), $('colActs'));
  addEventListener('keydown', onKey);
}

const importNew = () => importDialog({ onDeck: (deck, whole) => (whole ? openDeck(deck.id) : openBuilder(deck.id)) });
const open = () => !$('decks').classList.contains('hidden');
export const drawLibrary = () => { if (!open()) return; if (lib.tab === 'collection') facts(); else draw(); };

export const redrawCollection = () => { if (open() && lib.tab === 'collection') drawCollection(); };

export async function openLibrary({ tab = null, owner = '' } = {}) {
  ctx.show('decks');
  if (!ctx.ME.player) lib.tab = lib.tab === 'official' ? 'official' : 'ready'; // somebody only looking has nothing of their own
  for (const id of ['yours', 'friends', 'collection']) $(`libTab-${id}`).hidden = !ctx.ME.player;
  openTab(tab || lib.tab, owner);
  await refreshDecks().catch((e) => ctx.toast(e.message, 'error'));
}
function openTab(tab, pick = '') {
  if (lib.tab !== tab || pick) lib.pick = pick;
  lib.tab = tab;
  hideHover();
  draw();
  const b = $(`libTab-${tab}`);
  b.parentElement.scrollLeft = b.offsetLeft - 60; // a phone's tabs run off the side
  if (tab === 'official') showOfficial();
  if (tab === 'collection') loadCollection().then(() => { if (lib.tab === 'collection') drawCollection(); });
}

const plain = { W: 'white', U: 'blue', B: 'black', R: 'red', G: 'green' };
function matches(d) {
  const words = () => normName([d.name, ...(d.tags || []), d.format === 'commander' ? 'commander' : '60-card', ...(d.identity || []).map((c) => plain[c]), groupOf(d) === FRIENDS ? playerName(d.owner) : ''].join(' '));
  if (lib.q && !lib.q.split(' ').every((w) => words().includes(w))) return false;
  if (lib.format !== 'all' && d.format !== lib.format) return false;
  const id = d.identity || [];
  if (lib.colours.has('C') && id.length) return false;
  return [...lib.colours].every((c) => c === 'C' || id.includes(c));
}
const filtered = () => !!(lib.q || lib.colours.size || lib.format !== 'all');

function draw() {
  closeMenu();
  for (const b of $('decks').querySelectorAll('[data-tab]')) { const on = b.dataset.tab === lib.tab; b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; }
  const own = ['yours', 'ready', 'friends'].includes(lib.tab);
  $('libTools').hidden = !own; $('libGroups').hidden = !own;
  $('offTools').hidden = $('offPane').hidden = lib.tab !== 'official';
  $('colPane').hidden = $('colActs').hidden = lib.tab !== 'collection';
  $('libActs').hidden = lib.tab === 'collection' || !ctx.ME.player;
  $('libPane').setAttribute('aria-labelledby', `libTab-${lib.tab}`);
  lightPips($('libTools'), lib.colours);
  $('libFormat').value = lib.format;
  if (lib.tab === 'collection') return drawCollection();
  if (own) ({ yours: drawYours, ready: drawReady, friends: drawFriends })[lib.tab]();
}

const grid = (list) => `<div class="deck-grid">${list.map(deckTile).join('')}</div>`;
const nothing = (text, acts = '') => `<div class="empty lib-empty">${icon('library')}<p>${text}</p>${acts || (filtered() ? '<div class="acts"><button type="button" class="btn" data-unfilter>Show all decks</button></div>' : '')}</div>`;
const NO_MATCH = 'No decks match these filters.';
// The list stays where it was scrolled; a hero already on screen keeps its cards.
function put(html) {
  const box = $('libGroups');
  if (box.dataset.html === html) return;
  box.dataset.html = html; box.innerHTML = html;
}

// ---------------------------------------------------------------- Yours
function drawYours() {
  const all = getDecks().filter((d) => groupOf(d) === MINE), list = all.filter(matches);
  if (!all.length) {
    return put(`<div class="empty lib-empty">${icon('cards')}<h3>You haven’t built a deck yet</h3><p>Start from nothing, paste a list from MTGA or Moxfield, or let the table make one for you. Any deck under Ready to play can be copied, too.</p>
      <div class="acts"><button type="button" class="btn" data-do="import">${icon('upload')}Import a list</button><button type="button" class="btn" data-do="generate">${icon('wand')}Generate</button><button type="button" class="btn" data-do="ready">See the decks ready to play</button></div></div>`);
  }
  const last = filtered() ? null : all.filter((d) => d.plays && d.lastPlayedAt).sort((a, b) => b.lastPlayedAt.localeCompare(a.lastPlayedAt))[0];
  const rest = list.filter((d) => d !== last).sort((a, b) => (b.lastPlayedAt || '').localeCompare(a.lastPlayedAt || '') || (b.updatedAt || '').localeCompare(a.updatedAt || ''));
  put(`${last ? heroHTML(last) : ''}${rest.length ? grid(rest) : last ? '' : nothing(NO_MATCH)}`);
  if (last) heroFan(last);
}
const heroHTML = (d) => `<section class="hero lib-hero" data-hero="${esc(d.id)}-${d.version}">
    <div class="lib-hero-art">${rose()}<div class="card-fan" aria-hidden="true"></div></div>
    <div class="lib-hero-text"><span class="brassy">Last played ${esc(sinceText(d.lastPlayedAt))}</span><h2><button type="button" data-deck="${esc(d.id)}">${esc(d.name)}</button></h2>
      <p class="line">${pips(d.identity)}<span>${esc([`${d.cards} cards`, wonText(d).replace(/^W/, 'w').replace(/^P/, 'p')].filter(Boolean).join(', '))}</span></p>
      <div class="acts"><button type="button" class="btn primary" data-play="${esc(d.id)}">Play it</button><button type="button" class="btn" data-edit="${esc(d.id)}">Edit</button></div></div></section>`;
// Five of its cards: the key card in the middle, the others the biggest it has, no two alike.
const fans = new Map();
async function heroFan(d) {
  const key = `${d.id}-${d.version}`, el = $('libGroups').querySelector('.lib-hero .card-fan');
  if (!fans.has(key)) fans.set(key, ctx.api(`/api/decks/${encodeURIComponent(d.id)}`).then(async (deck) => {
    const cards = (await loadCards([...new Set([deck.commander, deck.partner, ...deck.main.map((e) => e.card)].filter(Boolean))])).filter(Boolean);
    const key1 = cards.find((c) => c.id === d.keyCard) || cards[0];
    const rest = cards.filter((c) => c !== key1).sort((a, b) => /\bBasic\b/.test(a.type) - /\bBasic\b/.test(b.type) || /\bLand\b/.test(a.type) - /\bLand\b/.test(b.type) || (b.mv || 0) - (a.mv || 0));
    const four = rest.slice(0, 4);
    return [four[2], four[0], key1, four[1], four[3]].filter(Boolean);
  }).catch(() => []));
  const cards = await fans.get(key);
  if (el?.isConnected && !el.childElementCount && cards.length) fanCards(el, cards);
}

// ---------------------------------------------------------------- Ready to play
const chip = (attr, value, label, on) => `<button type="button" class="chip${on ? ' on' : ''}" data-${attr}="${esc(value)}" aria-pressed="${on}">${esc(label)}</button>`;
export const chipRow = (left, right) => `<div class="lib-chips"><div>${left}</div>${right ? `<div><span>Sort by</span>${right}</div>` : ''}</div>`;
function drawReady() {
  const list = getDecks().filter((d) => ![MINE, FRIENDS].includes(groupOf(d))).filter(matches);
  const groups = {};
  for (const d of list) (groups[groupOf(d)] ||= []).push(d);
  const names = [...GROUP_ORDER, ...Object.keys(groups).filter((g) => !GROUP_ORDER.includes(g))].filter((g) => groups[g]);
  if (lib.pick && !groups[lib.pick]) lib.pick = '';
  const head = chipRow([['', 'All'], ...names.map((g) => [g, g])].map(([v, l]) => chip('pick', v, l, lib.pick === v)).join(''), chip('sort', 'shelves', 'Kind', lib.sort === 'shelves') + chip('sort', 'played', 'Most played', lib.sort === 'played'));
  if (!list.length) return put(head + nothing(NO_MATCH));
  if (lib.pick || lib.sort === 'played') return put(head + grid((lib.pick ? groups[lib.pick] : list).slice().sort(lib.sort === 'played' ? byPlays : () => 0)));
  const section = (g) => {
    const ds = groups[g], cut = !filtered() && ds.length > SHELF_FIRST + 2;
    return `<section class="lib-group" data-group="${esc(g)}"><div class="h2row"><h2>${esc(g)}</h2><span class="soft">${esc(SHELF_NOTE[g] || '')}</span><span class="spacer"></span>${cut ? `<button type="button" class="link-btn" data-pick="${esc(g)}">See all ${ds.length}</button>` : ''}</div>${grid(cut ? ds.slice(0, SHELF_FIRST) : ds)}</section>`;
  };
  put(head + names.map(section).join(''));
}

// ---------------------------------------------------------------- Friends'
function drawFriends() {
  const all = getDecks().filter((d) => groupOf(d) === FRIENDS);
  if (!all.length) return put(nothing('No decks here yet. Your friends’ decks appear as they make them, to read, play or copy.'));
  const owners = [...new Set(all.map((d) => d.owner))].sort((a, b) => playerName(a).localeCompare(playerName(b)));
  if (lib.pick && !owners.includes(lib.pick)) lib.pick = '';
  const list = all.filter((d) => (!lib.pick || d.owner === lib.pick) && matches(d)).sort((a, b) => playerName(a.owner).localeCompare(playerName(b.owner)) || byPlays(a, b));
  const head = owners.length > 1 ? chipRow([['', 'Everyone'], ...owners.map((o) => [o, playerName(o)])].map(([v, l]) => chip('pick', v, l, lib.pick === v)).join('')) : '';
  put(head + (list.length ? grid(list) : nothing(NO_MATCH)));
}

// ---------------------------------------------------------------- clicks and keys
function onClick(e) {
  const b = e.target.closest('button'); if (!b) return;
  const { deck, menu, play, edit, pick, sort } = b.dataset;
  if (menu) return deckMenu(b, getDecks().find((d) => d.id === menu), () => $('libGroups').querySelector(`[data-menu="${CSS.escape(menu)}"]`)?.focus({ preventScroll: true }));
  if (play) return ctx.playDeck(play);
  if (edit) return openBuilder(edit);
  if (deck) return openDeck(deck);
  if (pick !== undefined) { lib.pick = pick; draw(); return scrollTo(0, 0); }
  if (sort) { lib.sort = sort; store('mtg.lib.order', sort); return draw(); }
  if ('unfilter' in b.dataset) { lib.q = ''; lib.colours.clear(); lib.format = 'all'; $('libSearch').value = ''; return draw(); }
  ({ import: () => importNew(), generate: () => generateDialog(), ready: () => openTab('ready') })[b.dataset.do]?.();
}
function onKey(e) {
  if (!open() || document.querySelector('dialog[open]')) return;
  const inField = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName);
  if (e.key === '/' && !inField) { const box = $('decks').querySelector(':is(.lib-tools, .col-tools):not([hidden]) .search input'); if (box?.offsetParent) { e.preventDefault(); box.focus(); } }
  else if (e.key === 'Escape') { if (inField) document.activeElement.blur(); else ctx.backToTavern(); }
}
