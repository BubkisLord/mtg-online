// The deck library and the deckbuilder (DESIGN.md "Deckbuilding").
//   initDecks(ctx)        ctx: { api, toast, askConfirm, show, ME, getPreview, onDecksChanged, backToTavern, openOfficial }
//   openLibrary()         the library screen (#decks)
//   openBuilder(id|null)  the editor (#builder); null starts a new deck
//   refreshDecks()        reload the deck list (GET /api/decks: summaries with identity, key card, legality)
//   getDecks(), cardData(ref), deckThumb(deck), groupOf(deck), GROUP_ORDER: shared with the waiting room
import { APPROVAL, approvalTag } from './reviews.js';
import { raise } from './top-layer.js';
import { normName } from './names.js';
import { esc, icon, avatar, pips, sym, dialog, COLOUR_NAME } from './settings.js';
import { renderCard, symbolsHTML } from './card-frame.js';
import { alwaysOwned, ownedOf } from './owned.js';
import { initCollection, loadCollection, openCollection, ownedMap, hasCollection } from './collection.js';
import { openGenerate } from './generate.js';
import { canCommand, canPair, pairing, wantsPartner } from './partners.js';
import { copyLimit, isBasic } from './copies.js';
import { closeMenu, deckActions, openMenu } from './deck-menu.js';

const $ = (id) => document.getElementById(id);
let ctx = null;
let decks = [];
export const getDecks = () => decks;
// Shelves (server/decks/shelves.js picks each deck's shelf; this is the fallback for an older server).
export const GROUP_ORDER = ['Your decks', 'Friends’ decks', 'Baselines', 'Middle-earth', 'Built Commander decks', 'Built 60-card decks', 'Commander precons', '60-card precons', 'Universes Beyond'];
export function groupOf(d) {
  if (d.mine) return 'Your decks';
  if (d.shelf) return d.shelf;
  if (d.tags?.includes('baseline')) return 'Baselines';
  if (d.tags?.includes('precon') || d.owner === 'library' || !d.owner) return d.format === 'commander' ? 'Commander precons' : '60-card precons';
  return 'Friends’ decks';
}
export const deckThumb = (d, cls = 'thumb') => `<span class="${cls}"${d.keyCard ? ` style="background-image:url('/art/${encodeURIComponent(d.keyCard)}.jpg')"` : ''}></span>`;
const playerName = (id) => ctx.ME.players?.find((p) => p.id === id)?.name || id;

export function initDecks(c) {
  ctx = c;
  initCollection({ ...c, onCollectionChanged });
  buildLibrary();
  buildBuilder();
  addEventListener('keydown', onKey);
}

// The collection dialog changed something: redraw whichever screen is open.
function onCollectionChanged() {
  if (!hasCollection()) B.ownedOnly = false;
  refreshDecks().catch(() => {});
  if (!$('builder').classList.contains('hidden')) { renderDeckList(); search(); }
}

export async function refreshDecks() {
  decks = await ctx.api('/api/decks');
  ctx.onDecksChanged?.();
  if (!$('decks').classList.contains('hidden')) renderLibrary();
  return decks;
}

// ---------------------------------------------------------------- card data (cached)
const cache = new Map();
export function cardData(ref) {
  if (!ref) return Promise.resolve(null);
  if (!cache.has(ref)) cache.set(ref, ctx.api(`/api/cards/${encodeURIComponent(ref)}`).catch(() => null));
  return cache.get(ref);
}
const known = new Map(); // ref -> card, once loaded (sync access for rendering)
// After an edit in the card editor: custom cards ("set/card") are fetched again when next needed.
export function forgetCustom() { for (const m of [cache, known]) for (const k of m.keys()) if (k.includes('/')) m.delete(k); }
async function loadCards(refs) {
  const missing = [...new Set(refs)].filter((r) => r && !cache.has(r));
  for (let i = 0; i < missing.length; i += 100) {
    const chunk = missing.slice(i, i + 100);
    const p = ctx.api(`/api/cards?ids=${chunk.map(encodeURIComponent).join(',')}`).then((r) => new Map(r.cards.map((x) => [x.id, x])), () => new Map());
    for (const r of chunk) cache.set(r, p.then((m) => m.get(r) || null));
  }
  const out = await Promise.all(refs.map(cardData));
  refs.forEach((r, i) => { if (out[i]) known.set(r, out[i]); });
  return out;
}
const remember = (c) => { if (c?.id) { known.set(c.id, c); if (!cache.has(c.id)) cache.set(c.id, Promise.resolve(c)); } return c; };

// ---------------------------------------------------------------- card helpers
const TYPE_ORDER = ['Creature', 'Planeswalker', 'Battle', 'Instant', 'Sorcery', 'Artifact', 'Enchantment', 'Land', 'Other'];
const PLURAL = { Creature: 'Creatures', Planeswalker: 'Planeswalkers', Battle: 'Battles', Instant: 'Instants', Sorcery: 'Sorceries', Artifact: 'Artifacts', Enchantment: 'Enchantments', Land: 'Lands', Other: 'Other' };
const frontType = (c) => (c?.type || '').split(' // ')[0];
const typeOf = (c) => TYPE_ORDER.find((t) => frontType(c).split('—')[0].includes(t)) || 'Other';
const isLand = (c) => /\bLand\b/.test(frontType(c));
const WUBRG = ['W', 'U', 'B', 'R', 'G'];
function pipCounts(cost = '') {
  const out = {};
  for (const m of String(cost).matchAll(/\{([^}]+)\}/g)) for (const ch of new Set(m[1].split('/'))) if (WUBRG.includes(ch)) out[ch] = (out[ch] || 0) + 1;
  return out;
}

// ---------------------------------------------------------------- hover large frame + right-click fallback
let hoverEl = null, hoverTimer = null;
export function hoverCard(target, ref, side = 'auto') {
  clearTimeout(hoverTimer);
  hoverTimer = setTimeout(async () => {
    const c = known.get(ref) || await cardData(ref);
    if (!c || !target.isConnected || !target.matches(':hover')) return;
    hideHover();
    const el = renderCard(c, { size: 'preview' });
    const w = Math.min(340, Math.round(innerHeight * 0.62 * 63 / 88));
    el.style.setProperty('--w', `${w}px`);
    hoverEl = document.createElement('div');
    hoverEl.className = 'hover-card';
    hoverEl.append(el);
    raise(hoverEl); // above an open dialog and its blur
    const r = target.getBoundingClientRect(), h = w * 88 / 63;
    const left = side === 'left' || (side === 'auto' && r.left > innerWidth / 2) ? r.left - w - 18 : r.right + 18;
    hoverEl.style.left = `${Math.max(8, Math.min(innerWidth - w - 8, left))}px`;
    hoverEl.style.top = `${Math.max(8, Math.min(innerHeight - h - 8, r.top + r.height / 2 - h / 2))}px`;
  }, 320);
}
export function hideHover() { clearTimeout(hoverTimer); hoverEl?.remove(); hoverEl = null; }
addEventListener('scroll', hideHover, true);
// right-click: preview.js handles .mtg-card[data-card] and [data-card-ref] once installed; this is the fallback
document.addEventListener('contextmenu', async (e) => {
  if (ctx?.getPreview()?.installPreviewHandlers) return;
  const t = e.target.closest('#decks [data-card-ref], #builder [data-card-ref], #builder .mtg-card[data-card], #waiting [data-card-ref]');
  if (!t) return;
  e.preventDefault(); hideHover();
  const c = await cardData(t.dataset.cardRef || t.dataset.card);
  if (!c) return;
  const d = dialog({ cls: 'card-dlg', body: '' });
  d.el.style.cssText = 'width:auto;background:transparent;border:0;box-shadow:none;overflow:visible';
  const el = renderCard(c, { size: 'preview' });
  el.style.setProperty('--w', `${Math.min(488, Math.round((innerHeight - 80) * 63 / 88))}px`);
  d.el.querySelector('.dlg-body').replaceChildren(el);
  d.el.querySelector('.dlg-body').style.padding = '0';
});

// ================================================================ library
// order: 'shelves' (by kind of deck) or 'played' (one list, most played first: people's plays, server/deck-plays-store.js)
const ORDER_KEY = 'mtg.lib.order';
const lib = { q: '', colours: new Set(), format: 'all', all: new Set(), order: (() => { try { return localStorage.getItem(ORDER_KEY) === 'played' ? 'played' : 'shelves'; } catch { return 'shelves'; } })() };
const MOST_PLAYED = 'Most played';
// The order of the "Most played" list, as GET /api/decks/most-played ranks: plays, then wins, then name.
export const byPlays = (a, b) => (b.plays || 0) - (a.plays || 0) || (b.wins || 0) - (a.wins || 0) || a.name.localeCompare(b.name);
const playedText = (n) => (n === 1 ? 'Played once' : `Played ${n} times`);
// Shelves fold away, and remember it. A shelf of more than SHELF_CAP_OVER shows its first SHELF_CAP decks until "Show all".
const SHELF_CAP = 8, SHELF_CAP_OVER = 12;
const SHELF_KEY = 'mtg.lib.closed';
const closedShelves = (() => { try { return new Set(JSON.parse(localStorage.getItem(SHELF_KEY)) || ['Universes Beyond']); } catch { return new Set(['Universes Beyond']); } })();
const saveClosed = () => { try { localStorage.setItem(SHELF_KEY, JSON.stringify([...closedShelves])); } catch { /* private mode */ } };
const SHELF_NOTE = {
  Baselines: 'Fully scripted, for testing the rules engine',
  'Middle-earth': 'The Lord of the Rings and The Hobbit',
  'Built Commander decks': 'Built for this table from cards the game runs, 100-card singleton',
  'Built 60-card decks': 'Built for this table from cards the game runs, for 1v1 and free-for-all',
  'Commander precons': 'Magic’s own worlds, 100-card singleton',
  '60-card precons': 'Magic’s own worlds, for 1v1 and free-for-all',
  'Universes Beyond': 'Crossovers: Final Fantasy, Marvel, Star Trek and more',
  [MOST_PLAYED]: 'Every deck the table has played, the most played first (bots’ games aside)',
};
function buildLibrary() {
  $('decks').innerHTML = `
    <header class="appbar">
      <button class="btn ghost back" id="libBack">${icon('back')}Tavern</button>
      <div class="appbar-title"><h1>Deck library</h1><span class="muted small ui" id="libCount"></span></div>
      <span class="spacer"></span>
      <button class="btn" id="libOfficial" title="Browse every official precon and import one in a click">${icon('library')}<span class="lbl">Official decks</span></button>
      <button class="btn" id="libCollection" title="The cards you own">${icon('cards')}<span class="lbl">My Collection</span></button>
      <button class="btn" id="libImport" title="Import a list">${icon('upload')}<span class="lbl">Import a list</span></button>
      <button class="btn" id="libGenerate" title="Pick colours and a style, and get a legal deck to edit">${icon('wand')}Generate</button>
      <button class="btn primary" id="libNew">${icon('plus')}New deck</button>
      <button class="icon-btn gear" id="libGear" aria-label="Settings" title="Settings">${icon('gear')}</button>
    </header>
    <div class="lib-tools">
      <div class="search">${icon('search')}<input id="libSearch" class="input" placeholder="Search decks by name or tag" spellcheck="false" aria-label="Search decks"></div>
      <div class="colour-filter" role="group" aria-label="Colours">${[...WUBRG, 'C'].map((c) => `<button data-colour="${c}" title="${COLOUR_NAME[c]}" aria-pressed="false">${sym(c, COLOUR_NAME[c])}</button>`).join('')}</div>
      <div class="seg" role="radiogroup" aria-label="Order">${[['shelves', 'Shelves'], ['played', 'Most played']].map(([v, l]) => `<button type="button" role="radio" aria-checked="${v === lib.order}" data-order="${v}" class="${v === lib.order ? 'on' : ''}"${v === 'played' ? ' title="Every deck in one list, the ones the table has played most first"' : ''}>${l}</button>`).join('')}</div>
      <div class="seg" role="radiogroup" aria-label="Format">${[['all', 'All formats'], ['constructed', 'Constructed'], ['commander', 'Commander']].map(([v, l]) => `<button type="button" role="radio" aria-checked="${v === 'all'}" data-format="${v}" class="${v === 'all' ? 'on' : ''}">${l}</button>`).join('')}</div>
      <span class="spacer"></span>
      <button class="btn ghost sm hidden" id="libClear">${icon('x')}Clear filters</button>
    </div>
    <nav class="lib-shelves" id="libShelves" aria-label="Shelves"></nav>
    <div class="lib-body"><div class="lib-inner" id="libGroups"></div></div>`;
  $('libBack').onclick = () => ctx.backToTavern();
  $('libGear').onclick = () => import('./settings.js').then((m) => m.openSettings());
  $('libGenerate').onclick = () => generateDialog();
  $('libNew').onclick = () => openBuilder(null);
  $('libImport').onclick = () => importDialog();
  $('libCollection').onclick = openCollection;
  $('libOfficial').onclick = () => ctx.openOfficial?.();
  $('libSearch').oninput = () => { lib.q = normName($('libSearch').value); renderLibrary(); };
  for (const b of $('decks').querySelectorAll('[data-colour]')) b.onclick = () => {
    const c = b.dataset.colour;
    if (lib.colours.has(c)) lib.colours.delete(c); else lib.colours.add(c);
    renderLibrary();
  };
  for (const b of $('decks').querySelectorAll('[data-format]')) b.onclick = () => { lib.format = b.dataset.format; renderLibrary(); };
  for (const b of $('decks').querySelectorAll('[data-order]')) b.onclick = () => {
    lib.order = b.dataset.order === 'played' ? 'played' : 'shelves';
    try { localStorage.setItem(ORDER_KEY, lib.order); } catch { /* private mode */ }
    renderLibrary();
  };
  $('libClear').onclick = () => { lib.q = ''; lib.colours.clear(); lib.format = 'all'; $('libSearch').value = ''; renderLibrary(); };
  $('libShelves').onclick = (e) => {
    const b = e.target.closest('[data-shelf]'); if (!b) return;
    if (closedShelves.delete(b.dataset.shelf)) { saveClosed(); renderLibrary(); }
    $('libGroups').querySelector(`[data-group="${CSS.escape(b.dataset.shelf)}"]`)?.scrollIntoView({ block: 'start' });
  };
}

export async function openLibrary() {
  ctx.show('decks');
  $('libBack').innerHTML = `${icon('back')}${ctx.backLabel?.() || 'Tavern'}`;
  renderLibrary();
  await refreshDecks().catch((e) => ctx.toast(e.message, 'error'));
}

function libMatch(d) {
  if (lib.q && !(normName(d.name).includes(lib.q) || d.tags?.some((t) => normName(t).includes(lib.q)))) return false;
  if (lib.format !== 'all' && d.format !== lib.format) return false;
  if (lib.colours.size) {
    const id = d.identity || [];
    if (lib.colours.has('C') && id.length) return false;
    for (const c of lib.colours) if (c !== 'C' && !id.includes(c)) return false;
  }
  return true;
}

function renderLibrary() {
  closeMenu();
  for (const b of $('decks').querySelectorAll('[data-colour]')) { const on = lib.colours.has(b.dataset.colour); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); }
  $('decks').querySelector('.colour-filter').classList.toggle('any', lib.colours.size > 0);
  for (const b of $('decks').querySelectorAll('[data-format]')) { const on = b.dataset.format === lib.format; b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on)); }
  for (const b of $('decks').querySelectorAll('[data-order]')) { const on = b.dataset.order === lib.order; b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on)); }
  const played = lib.order === 'played';
  const filtered = !!(lib.q || lib.colours.size || lib.format !== 'all');
  $('libClear').classList.toggle('hidden', !filtered);
  const list = decks.filter(libMatch);
  $('libCount').textContent = filtered ? `${list.length} of ${decks.length} decks` : `${decks.length} decks`;
  const groups = {};
  if (played) { const ds = list.filter((d) => d.plays > 0).sort(byPlays); if (ds.length) groups[MOST_PLAYED] = ds; }
  else {
    for (const d of list) (groups[groupOf(d)] ||= []).push(d);
    if (ctx.ME.player && !filtered) groups['Your decks'] ||= [];
  }
  const tile = (d) => {
    const auto = d.scripted || { full: 0, total: d.cards };
    const pct = auto.total ? Math.round((auto.full / auto.total) * 100) : 0;
    const friend = groupOf(d) === 'Friends’ decks';
    return `<div class="deck-cell"><button class="deck-tile" data-deck="${esc(d.id)}" ${d.keyCard ? `data-card-ref="${esc(d.keyCard)}"` : ''}>
      <span class="art"${d.keyCard ? ` style="background-image:url('/art/${encodeURIComponent(d.keyCard)}.jpg')"` : ''}>
        <span class="tag">${d.format === 'commander' ? 'Commander' : 'Constructed'}</span>${approvalTag(d.approval)}
        ${pips(d.identity)}
        <span class="count num"${d.owned ? ` title="You own ${d.owned.have} of its ${d.owned.total} cards"` : ''}>${d.owned ? `${d.owned.have} of ${d.owned.total} owned` : `${d.cards} cards`}</span>
      </span>
      <span class="info">
        <span class="nm">${esc(d.name)}</span>
        <span class="meta">${friend ? `${avatar(playerName(d.owner), { cls: 'sm', key: d.owner })}<span>${esc(playerName(d.owner))}</span>` : `<span>${d.mine ? `Version ${d.version}` : d.tags?.includes('baseline') ? 'Baseline' : d.source === 'built' ? 'Built deck' : 'Precon'}</span>`}
          ${played && d.plays ? `<span class="plays num" title="${d.wins || 0} win${d.wins === 1 ? '' : 's'}">${playedText(d.plays)}</span>` : ''}
          ${pct ? `<span class="auto" title="${auto.full} of ${auto.total} cards automated; the rest are played by hand"><span class="bar"><i style="width:${pct}%"></i></span>${pct}% automated</span>` : ''}</span>
      </span>
    </button><button type="button" class="deck-dots" data-menu="${esc(d.id)}" aria-label="Manage ${esc(d.name)}" aria-haspopup="menu" aria-expanded="false" title="Manage"><span>${icon('dots')}</span></button></div>`;
  };
  const firstDeck = `<div class="lib-start">
      <span class="lib-start-icon">${icon('hammer')}</span>
      <div class="lib-start-text"><b>You haven’t built a deck yet</b><span>Start from scratch, generate one, paste a list from MTGA or Moxfield, or open any deck below and copy it to your decks.</span></div>
      <button class="btn" data-import>${icon('upload')}Import a list</button>
      <button class="btn" data-generate>${icon('wand')}Generate</button>
      <button class="btn primary" data-new>${icon('plus')}New deck</button>
    </div>`;
  const order = played ? Object.keys(groups) : [...GROUP_ORDER, ...Object.keys(groups).filter((g) => !GROUP_ORDER.includes(g))];
  const shown = order.filter((g) => groups[g]);
  // while searching or filtering, every shelf with a match opens, in full
  const isOpen = (g) => filtered || played || !closedShelves.has(g);
  const section = (g) => {
    const ds = groups[g];
    if (g === 'Your decks' && !ds.length) return `<section class="lib-group" data-group="${esc(g)}"><h2>${esc(g)}</h2>${firstDeck}</section>`;
    const open = isOpen(g);
    const capped = !filtered && !lib.all.has(g) && ds.length > SHELF_CAP_OVER;
    const visible = capped ? ds.slice(0, SHELF_CAP) : ds;
    const note = SHELF_NOTE[g] ? `<span class="lib-note">${esc(SHELF_NOTE[g])}</span>` : '';
    return `<section class="lib-group${open ? '' : ' closed'}" data-group="${esc(g)}">
      <h2><button class="lib-fold" data-fold="${esc(g)}" aria-expanded="${open}">${icon('chevron')}<span>${esc(g)}</span> <span class="badge">${ds.length}</span>${note}</button></h2>
      ${open ? `<div class="deck-grid">
        ${g === 'Your decks' && ctx.ME.player ? `<button class="deck-tile new" data-new>${icon('plus')}New deck<span class="muted small" style="font-family:var(--font-text);font-weight:400;letter-spacing:0">or import a list</span></button>` : ''}
        ${visible.map(tile).join('')}
      </div>${capped ? `<button class="btn ghost sm lib-more" data-more="${esc(g)}">Show all ${ds.length}</button>` : lib.all.has(g) && !filtered && ds.length > SHELF_CAP_OVER ? `<button class="btn ghost sm lib-more" data-less="${esc(g)}">Show fewer</button>` : ''}` : ''}
    </section>`;
  };
  const html = shown.map(section).join('');
  $('libShelves').innerHTML = !played && shown.length > 2 ? shown.map((g) => `<button class="chip" data-shelf="${esc(g)}">${esc(g)}<span class="n num">${groups[g].length}</span></button>`).join('') : '';
  const none = played && !filtered ? 'No deck has been played yet. Each game a deck starts counts as a play.'
    : played ? 'None of the decks that match these filters has been played yet.' : 'No decks match these filters.';
  $('libGroups').innerHTML = html || `<div class="empty" style="padding:80px 0">${icon('library')}<span>${none}</span></div>`;
  for (const b of $('libGroups').querySelectorAll('[data-fold]')) b.onclick = () => {
    if (filtered || played) return;
    const g = b.dataset.fold;
    if (!closedShelves.delete(g)) closedShelves.add(g);
    saveClosed(); renderLibrary();
  };
  for (const b of $('libGroups').querySelectorAll('[data-more]')) b.onclick = () => { lib.all.add(b.dataset.more); renderLibrary(); };
  for (const b of $('libGroups').querySelectorAll('[data-less]')) b.onclick = () => { lib.all.delete(b.dataset.less); renderLibrary(); };
  for (const b of $('libGroups').querySelectorAll('[data-deck]')) b.onclick = () => openBuilder(b.dataset.deck);
  for (const b of $('libGroups').querySelectorAll('[data-menu]')) b.onclick = () => deckMenu(b, decks.find((d) => d.id === b.dataset.menu));
  for (const nb of $('libGroups').querySelectorAll('[data-new]')) nb.onclick = () => openBuilder(null);
  const gb = $('libGroups').querySelector('[data-generate]'); if (gb) gb.onclick = () => generateDialog();
  const ib = $('libGroups').querySelector('[data-import]'); if (ib) ib.onclick = () => importDialog();
}

// ================================================================ import / export
// Import a list. From the builder with a deck open, it can also replace that deck's list in place
// (POST /api/decks/parse: nothing is saved until you press Save).
function importDialog({ fromBuilder = false } = {}) {
  if (!ctx.ME.player) return ctx.toast('Spectators can only look', 'error');
  const canReplace = fromBuilder && !$('builder').classList.contains('hidden');
  let target = canReplace && (B.id || B.deck.main.length) ? 'replace' : 'new';
  const d = dialog({
    title: 'Import a deck list', cls: 'wide import-dlg',
    body: `${canReplace ? `<div class="imp-target seg" role="radiogroup" aria-label="Import into">
        <button type="button" role="radio" data-target="new">${icon('plus')}New deck</button>
        <button type="button" role="radio" data-target="replace">${icon('swap')}Replace this deck’s list</button>
      </div>` : ''}
      <p class="small imp-help">Paste a list, one card per line (<code>4 Lightning Bolt</code>). Exports from MTGA, Moxfield and Archidekt work, including <code>Commander</code>, <code>Deck</code> and <code>Sideboard</code> headers.</p>
      <div class="imp-fields">
        <label class="field imp-name"><span>Name</span><input id="impName" class="input" maxlength="60" placeholder="Taken from the list if it has one"></label>
        <label class="field"><span>Format</span><select id="impFormat" class="input"><option value="">Detect from the list</option><option value="constructed">Constructed (60+)</option><option value="commander">Commander (100)</option></select></label>
      </div>
      <textarea id="impText" class="input" rows="13" spellcheck="false" aria-label="Deck list" placeholder="Commander&#10;1 Atraxa, Praetors' Voice&#10;&#10;Deck&#10;1 Sol Ring&#10;…"></textarea>
      <div id="impMsg" aria-live="polite"></div>`,
    foot: `<span class="muted small ui" id="impCount"></span><span class="spacer"></span><button class="btn ghost" data-close>Cancel</button><button class="btn primary" id="impGo" disabled>${icon('upload')}Import</button>`,
  });
  const el = d.el, q = (s) => el.querySelector(s);
  const setTarget = (t) => {
    target = t;
    for (const b of el.querySelectorAll('[data-target]')) { const on = b.dataset.target === t; b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on)); }
    q('.imp-name').classList.toggle('hidden', t === 'replace');
    q('#impGo').innerHTML = t === 'replace' ? `${icon('swap')}Replace list` : `${icon('upload')}Import`;
    if (t === 'replace') q('#impFormat').value = B.deck.format;
  };
  for (const b of el.querySelectorAll('[data-target]')) b.onclick = () => setTarget(b.dataset.target);
  setTarget(target);
  q('#impText').focus();
  q('#impText').oninput = () => {
    const n = q('#impText').value.split('\n').reduce((s, l) => s + (Number((l.match(/^\s*(\d+)x?\s/) || [])[1]) || 0), 0);
    q('#impCount').textContent = n ? `${n} card${n === 1 ? '' : 's'}` : '';
    q('#impGo').disabled = !q('#impText').value.trim();
    q('#impMsg').innerHTML = '';
  };
  const go = async (allowUnknown = false) => {
    const btn = q('#impGo'); btn.disabled = true;
    btn.classList.add('busy');
    const text = q('#impText').value, format = q('#impFormat').value || undefined;
    try {
      if (target === 'replace') {
        const r = await ctx.api('/api/decks/parse', { method: 'POST', body: JSON.stringify({ text, format, allowUnknown }) });
        d.close(true);
        await replaceList(r);
      } else {
        const run = async () => {
          const deck = await ctx.api('/api/decks/import', { method: 'POST', body: JSON.stringify({ name: q('#impName').value.trim(), text, format, allowUnknown }) });
          d.close(true);
          ctx.toast(`Imported “${deck.name}”`, 'ok');
          await refreshDecks();
          B.dirty = false;
          openBuilder(deck.id);
        };
        if (canReplace && B.dirty && !(await ctx.askConfirm('The imported deck opens in the builder, and your unsaved changes to this one will be lost.', { title: 'Discard changes?', ok: 'Discard and import', danger: true }))) {
          btn.disabled = false; btn.classList.remove('busy'); return;
        }
        await run();
      }
    } catch (e) {
      btn.disabled = false; btn.classList.remove('busy');
      const unknown = e.data?.unknown || [];
      q('#impMsg').innerHTML = `<div class="callout"><b>${esc(e.message)}</b>${unknown.length ? `<span>Check the spelling, or go ahead without ${unknown.length === 1 ? 'it' : 'them'} and add ${unknown.length === 1 ? 'it' : 'them'} later:</span><div class="unknown-list">${unknown.map((u) => `<span class="chip">${esc(u)}</span>`).join('')}</div><div><button class="btn sm" id="impAnyway">${target === 'replace' ? 'Replace' : 'Import'} without ${unknown.length === 1 ? 'it' : 'them'}</button></div>` : ''}</div>`;
      const any = q('#impAnyway'); if (any) any.onclick = () => go(true);
    }
  };
  q('#impGo').onclick = () => go(false);
  q('#impText').onkeydown = (e) => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && !q('#impGo').disabled) go(false); };
}

async function replaceList(r) {
  const d = B.deck;
  d.format = r.format === 'commander' ? 'commander' : 'constructed';
  d.commander = r.commander || null;
  d.partner = r.partner || null;
  d.main = r.main.map((e) => ({ ...e }));
  d.sideboard = (r.sideboard || []).map((e) => ({ ...e }));
  if (/^Untitled deck$/.test(d.name) && r.name) d.name = r.name;
  await loadCards([...d.main, ...d.sideboard].map((e) => e.card).concat([d.commander, d.partner].filter(Boolean)));
  markDirty(); renderBuilderChrome(); renderDeckList(); search();
  ctx.toast(`List replaced: ${d.main.reduce((s, e) => s + e.qty, 0) + (d.commander ? 1 : 0) + (d.partner ? 1 : 0)} cards. Save to keep it.`, 'ok');
}

function deckText(deck) {
  const nm = (e) => known.get(e.card)?.name || e.name || e.card;
  const lines = [];
  if (deck.commander) lines.push('Commander', ...[deck.commander, deck.partner].filter(Boolean).map((card) => `1 ${nm({ card })}`), '');
  lines.push('Deck', ...deck.main.map((e) => `${e.qty} ${nm(e)}`));
  if (deck.sideboard?.length) lines.push('', 'Sideboard', ...deck.sideboard.map((e) => `${e.qty} ${nm(e)}`));
  return lines.join('\n');
}
function exportDialog(deck = B.deck) {
  const text = deckText(deck);
  const d = dialog({
    title: `Export “${deck.name}”`,
    body: `<p class="small">The standard text format: it pastes straight into Moxfield, MTGA or back in here.</p><textarea class="input" rows="14" readonly spellcheck="false">${esc(text)}</textarea>`,
    foot: `<button class="btn ghost" data-close>Close</button><button class="btn primary" id="expCopy">${icon('copy')}Copy to clipboard</button>`,
  });
  const box = d.el.querySelector('textarea');
  box.select();
  d.el.querySelector('#expCopy').onclick = async () => {
    let ok = false;
    try { await navigator.clipboard.writeText(text); ok = true; } catch { box.focus(); box.select(); try { ok = document.execCommand('copy'); } catch { /* not allowed either */ } } // no clipboard on a plain http address
    if (ok) { ctx.toast('Deck list copied', 'ok'); d.close(true); } else ctx.toast('The browser didn’t allow copying: copy the selected list yourself', 'error');
  };
}

// ================================================================ a deck's three-dot menu
const deckURL = (id) => `/api/decks/${encodeURIComponent(id)}`;
const deckRefs = (d) => [...new Set([d.commander, d.partner, ...d.main.map((e) => e.card), ...d.sideboard.map((e) => e.card)].filter(Boolean))];
async function customiseDeck(id, deck) {
  const refs = deckRefs(deck);
  await loadCards(refs);
  const { openCustomise } = await import('./customise.js');
  return openCustomise({ api: ctx.api, toast: ctx.toast, me: ctx.ME, deckId: id, cards: refs.map((ref) => ({ ref, data: known.get(ref) })) });
}
function deckMenu(btn, deck) {
  openMenu(btn, deckActions(deck, ctx.ME), { label: `Manage ${deck.name}`, icon, onPick: async (act) => {
    try { await DECK_ACTS[act](deck); } catch (e) { ctx.toast(e.message, 'error'); }
    // the library may have been drawn again: keep the keyboard's place on this deck
    if (document.activeElement === document.body) $('libGroups').querySelector(`[data-menu="${CSS.escape(deck.id)}"]`)?.focus({ preventScroll: true });
  } });
}
const DECK_ACTS = {
  async rename(deck) {
    const d = dialog({
      title: 'Rename deck',
      body: `<form id="renForm"><input class="input" id="renName" maxlength="60" value="${esc(deck.name)}" autocomplete="off" spellcheck="false" aria-label="Deck name" style="width:100%"></form>`,
      foot: '<button class="btn ghost" data-close>Cancel</button><button class="btn primary" form="renForm" id="renGo">Rename</button>',
      onOpen: (el, close) => {
        const box = el.querySelector('#renName');
        box.oninput = () => { el.querySelector('#renGo').disabled = !box.value.trim(); };
        el.querySelector('#renForm').onsubmit = (e) => { e.preventDefault(); if (box.value.trim()) close(box.value.trim()); };
        box.focus(); box.select();
      },
    });
    const name = await d.done;
    if (!name || name === deck.name) return;
    const saved = await ctx.api(`${deckURL(deck.id)}/name`, { method: 'PUT', body: JSON.stringify({ name }) });
    ctx.toast(`Renamed to “${saved.name}”`, 'ok');
    await refreshDecks();
  },
  async customise(deck) { await customiseDeck(deck.id, await ctx.api(deckURL(deck.id))); },
  async clone(deck) {
    const saved = await ctx.api(`${deckURL(deck.id)}/clone`, { method: 'POST', body: '{}' });
    ctx.toast(`“${saved.name}” is in your decks`, 'ok');
    await refreshDecks();
  },
  async export(deck) {
    const full = await ctx.api(deckURL(deck.id));
    await loadCards(deckRefs(full));
    exportDialog(full);
  },
  // The cards that play by hand, to go on the list of what is automated next (server/card-requests.js)
  async automate(deck) {
    const full = await ctx.api(deckURL(deck.id)), refs = deckRefs(full);
    await loadCards(refs);
    const listed = new Set(full.requested), cards = refs.map((r) => known.get(r)).filter((c) => c && c.status !== 'full').sort((a, b) => a.name.localeCompare(b.name));
    const n = cards.length, d = dialog({
      title: deck.requested ? 'Automation requested' : 'Request automation',
      body: `<p>${n === 1 ? 'This card in' : `These ${n} cards in`} “${esc(deck.name)}” ${n === 1 ? 'is' : 'are'} played by hand, at least in part. ${deck.requested ? `${n === 1 ? 'It is' : 'They are'} on the list of cards to automate next.` : `Ask for ${n === 1 ? 'it' : 'them'} to be automated next?`}</p>
        <ul class="by-hand-list ask-list">${cards.map((c) => `<li data-card-ref="${esc(c.id)}"><span class="nm">${esc(c.name)}</span><span class="tag${listed.has(c.id) ? ' brass' : ''}">${listed.has(c.id) ? 'Next up' : c.status === 'partial' ? 'Partly' : 'By hand'}</span></li>`).join('')}</ul>`,
      foot: deck.requested ? '<button class="btn primary" data-close>Close</button>' : '<button class="btn ghost" data-close>Cancel</button><button class="btn primary" id="askGo">Request</button>',
      onOpen: (el, close) => { const go = el.querySelector('#askGo'); if (go) { go.onclick = () => close(true); go.focus(); } },
    });
    if ((await d.done) !== true) return;
    const r = await ctx.api(`${deckURL(deck.id)}/automate`, { method: 'POST', body: '{}' });
    ctx.toast(`${r.cards.length} card${r.cards.length === 1 ? ' is' : 's are'} on the list to automate next`, 'ok');
    await refreshDecks();
  },
  async delete(deck) {
    if (!(await ctx.askConfirm(`“${deck.name}” will be deleted for everyone. This can't be undone.`, { title: 'Delete this deck?', ok: 'Delete deck', danger: true }))) return;
    await ctx.api(deckURL(deck.id), { method: 'DELETE' });
    ctx.toast(`Deleted “${deck.name}”`, 'ok');
    await refreshDecks();
  },
};

// ================================================================ generate
// The form (generate.js) and what comes back: an unsaved deck in the builder, with a lock on each card and Reroll,
// which keeps the locked cards and picks the rest again.
async function generateDialog(options = null) {
  if (!ctx.ME.player) return ctx.toast('Spectators can only look', 'error');
  await loadCollection();
  openGenerate(ctx, { options, ai: ctx.ai, hasCollection: hasCollection(), onDeck: async (o) => {
    const inPlace = !!options && !$('builder').classList.contains('hidden');
    const r = await askDeck({ ...o, keep: inPlace && o.format === B.deck.format ? lockedCards() : [] });
    if (!inPlace) await openBuilder(null);
    const locks = inPlace && B.gen && o.format === B.deck.format ? B.gen.locks : new Set();
    await takeDeck(r, { options: o, locks });
  } });
}
const askDeck = (o) => ctx.api('/api/decks/generate', { method: 'POST', body: JSON.stringify(o) });
const lockedCards = () => B.deck.main.filter((e) => B.gen?.locks.has(e.card)).map(({ card, qty }) => ({ card, qty }));
async function takeDeck(r, { options, locks, was = null }) {
  const d = B.deck, named = !B.gen ? /^Untitled deck$/.test(d.name) : d.name === B.gen.name;
  await loadCards([...r.main.map((e) => e.card), r.commander].filter(Boolean));
  Object.assign(d, { format: r.format, commander: r.commander, partner: null, main: r.main.map((e) => ({ ...e })), source: 'generated', ...(named && { name: r.name }) });
  B.gen = { options, locks, was, name: d.name, colours: r.colours, theme: r.theme, notes: r.notes };
  markDirty(); renderDeckList(); search();
}
async function reroll() {
  const d = B.deck, g = B.gen, b = $('bList').querySelector('[data-reroll]');
  b.disabled = true; b.classList.add('busy');
  try {
    const was = { main: d.main.map((e) => ({ ...e })), theme: g.theme, notes: g.notes };
    // a surprise commander or colours stay as they came out: Change makes new ones
    const r = await askDeck({ ...g.options, commander: d.commander, colours: g.colours, keep: lockedCards(), last: d.main.filter((e) => !g.locks.has(e.card)).map((e) => e.card) });
    if (B.gen !== g) return; // another deck was opened meanwhile
    await takeDeck(r, { options: g.options, locks: g.locks, was });
  } catch (e) { ctx.toast(e.message, 'error'); b.disabled = false; b.classList.remove('busy'); }
}
function genBack() {
  Object.assign(B.gen, { theme: B.gen.was.theme, notes: B.gen.was.notes });
  B.deck.main = B.gen.was.main; B.gen.was = null;
  markDirty(); renderDeckList(); search();
}
function genBar() {
  const g = B.gen; if (!g) return '';
  return `<div class="gen-bar"><div class="gen-acts"><button class="btn sm primary" data-reroll title="Pick every card without a lock again">${icon('refresh')}Reroll</button><button class="btn sm" data-regen title="Back to the form">Change</button>${g.was ? '<button class="btn sm ghost" data-genback title="Back to the cards before the last reroll">Undo</button>' : ''}</div>
    <p>Lock ${icon('lock')} the cards you want to keep.${g.theme ? ` ${g.theme.fit} of ${g.theme.of} spells fit the theme (${esc(g.theme.names.join(', '))}).` : ''}</p>${g.notes.map((n) => `<p class="warn">${esc(n)}</p>`).join('')}</div>`;
}

// ================================================================ builder
const B = { id: null, deck: null, mine: true, owner: null, dirty: false, check: null, played: null, q: '', colours: new Set(), type: null, mv: null, cmdOnly: false, ownedOnly: false, pairing: false, results: [], gen: null };
const blankDeck = () => ({ name: 'Untitled deck', format: 'constructed', commander: null, main: [], sideboard: [], tags: [] });

function buildBuilder() {
  const typeChips = ['Creature', 'Instant', 'Sorcery', 'Artifact', 'Enchantment', 'Planeswalker', 'Land'];
  $('builder').innerHTML = `
    <header class="appbar">
      <button class="btn ghost back" id="bBack">${icon('back')}Library</button>
      <input id="bName" class="deck-name" maxlength="60" spellcheck="false" aria-label="Deck name">
      <span id="bDirty" class="dirty hidden" role="status"><i class="dirty-dot"></i>Unsaved</span>
      <select id="bFormat" class="input" style="width:auto;height:32px" aria-label="Format"><option value="constructed">Constructed</option><option value="commander">Commander</option></select>
      <span id="bOwner" class="tag"></span>
      <button class="btn sm hidden" id="bReview"></button>
      <span class="spacer"></span>
      <button class="btn ghost" id="bNew" title="Start a new deck">${icon('plus')}<span class="lbl">New</span></button>
      <button class="btn ghost" id="bImport" title="Import a deck list">${icon('upload')}<span class="lbl">Import</span></button>
      <button class="btn ghost" id="bSample" title="Draw a sample opening hand">${icon('cards')}<span class="lbl">Sample hand</span></button>
      <button class="btn ghost" id="bLooks" title="Sleeve and card art (save the deck first)">${icon('wand')}<span class="lbl">Customise</span></button>
      <button class="btn ghost" id="bExport" title="Export as text">${icon('download')}<span class="lbl">Export</span></button>
      <button class="btn primary" id="bSave">${icon('save')}Save</button>
      <button class="icon-btn gear" id="bGear" aria-label="Settings" title="Settings">${icon('gear')}</button>
    </header>
    <div class="b-body">
      <section class="panel b-search" aria-label="Card search">
        <div class="b-search-head">
          <div class="b-query">
            <div class="search">${icon('search')}<input id="bq" class="input" placeholder='Search cards: a name, or t:creature c:g mv<=3 o:"draw a card"' spellcheck="false" autocomplete="off" aria-label="Search cards"></div>
            <button class="chip" data-owned aria-pressed="false" title="Only cards you own">${icon('check')}Owned</button>
            <button class="chip cmd-only" data-cmd aria-pressed="false" title="Only cards that can be your commander">${icon('crown')}Commanders</button>
            <div style="position:relative"><button class="btn" id="bHelp" aria-expanded="false">${icon('help')}Syntax</button></div>
          </div>
          <div class="b-chips" id="bChips">
            <span class="chip-group" role="group" aria-label="Colour identity">${[...WUBRG, 'C'].map((c) => `<button class="chip" data-c="${c}" title="${COLOUR_NAME[c]}" aria-pressed="false">${sym(c, COLOUR_NAME[c])}</button>`).join('')}</span>
            <span class="chip-group" role="group" aria-label="Card type">${typeChips.map((t) => `<button class="chip" data-t="${t}" aria-pressed="false">${t}</button>`).join('')}</span>
            <span class="chip-group" role="group" aria-label="Mana value">${['0', '1', '2', '3', '4', '5', '6+'].map((v) => `<button class="chip num" data-mv="${v}" title="Mana value ${v}" aria-pressed="false">${v}</button>`).join('')}</span>
          </div>
        </div>
        <div class="b-results" id="bResults"></div>
      </section>
      <div class="b-side">
        <section class="panel b-deck" aria-label="Deck list">
          <header class="panel-head"><h2>Deck</h2><span class="spacer"></span><span class="count num" id="bCount"></span></header>
          <div class="b-scroll" id="bList"></div>
        </section>
        <section class="panel b-stats" aria-label="Deck statistics">
          <header class="panel-head"><h2>Stats</h2><span class="spacer"></span><span id="bLegal"></span></header>
          <div class="b-scroll" id="bStats"></div>
        </section>
      </div>
    </div>`;
  $('bReview').onclick = () => ctx.openReviews(B.id);
  $('bBack').onclick = () => leaveBuilder(() => BACK[B.from || 'decks'].go());
  $('bGear').onclick = () => import('./settings.js').then((m) => m.openSettings());
  $('bName').oninput = () => { B.deck.name = $('bName').value; markDirty(); };
  $('bFormat').onchange = () => {
    B.deck.format = $('bFormat').value;
    if (B.deck.format !== 'commander' && B.deck.commander) { for (const r of [B.deck.partner, B.deck.commander].filter(Boolean)) B.deck.main.unshift({ card: r, qty: 1, name: known.get(r)?.name }); B.deck.commander = null; B.deck.partner = null; }
    markDirty(); renderBuilderChrome(); renderDeckList(); search();
  };
  $('bNew').onclick = () => leaveBuilder(() => openBuilder(null));
  $('bImport').onclick = () => importDialog({ fromBuilder: true });
  $('bExport').onclick = () => exportDialog();
  $('bSample').onclick = () => openSampleHand();
  $('bLooks').onclick = async () => {
    if (B.dirty && !(await ctx.askConfirm?.('Save your changes first?', { ok: 'Save' }).catch(() => false))) return;
    if (B.dirty) await save();
    if (!B.id || !B.mine) return;
    customiseDeck(B.id, B.deck);
  };
  $('bSave').onclick = save;
  $('bHelp').onclick = (e) => { e.stopPropagation(); toggleHelp(); };
  let t;
  $('bq').oninput = () => { clearTimeout(t); t = setTimeout(search, 220); };
  $('bq').onkeydown = (e) => { if (e.key === 'Enter' && B.results.length) { add(B.results[0]); e.preventDefault(); } };
  for (const b of $('bChips').querySelectorAll('[data-c]')) b.onclick = () => { const c = b.dataset.c; if (B.colours.has(c)) B.colours.delete(c); else B.colours.add(c); search(); };
  for (const b of $('bChips').querySelectorAll('[data-t]')) b.onclick = () => { B.type = B.type === b.dataset.t ? null : b.dataset.t; search(); };
  for (const b of $('bChips').querySelectorAll('[data-mv]')) b.onclick = () => { B.mv = B.mv === b.dataset.mv ? null : b.dataset.mv; search(); };
  $('builder').querySelector('[data-owned]').onclick = () => { if (!hasCollection()) return openCollection(); B.ownedOnly = !B.ownedOnly; search(); }; // nothing imported yet: that comes first
  $('builder').querySelector('.b-query [data-cmd]').onclick = () => { B.cmdOnly = !B.cmdOnly; search(); };
}

function toggleHelp(force) {
  const host = $('bHelp').parentElement;
  let pop = host.querySelector('.popover');
  if (pop || force === false) { pop?.remove(); $('bHelp').setAttribute('aria-expanded', 'false'); return; }
  pop = document.createElement('div');
  pop.className = 'popover';
  pop.style.cssText = 'right:0;top:46px';
  const rows = [['lightning', 'name contains the words'], ['t:creature', 'type line (t:elf, t:legendary)'], ['c:rg', 'at least these colours (c:c colourless, c:m multicolour)'], ['id<=wu', 'colour identity within W and U'], ['mv<=3', 'mana value (also =, >=, <, >)'], ['o:"draw a card"', 'rules text (o:~ means the card’s own name)'], ['pow>=4 tou<=2', 'power and toughness'], ['k:flying', 'has a keyword'], ['r:mythic', 'rarity'], ['f:commander', 'legal in a format'], ['is:commander', 'can be a commander'], ['-t:land', 'a minus sign excludes']];
  pop.innerHTML = `<h3>Search syntax</h3><div class="syntax">${rows.map(([c, d]) => `<code>${esc(c)}</code><span>${esc(d)}</span>`).join('')}</div><p class="muted small" style="margin-top:12px">Combine terms freely: <code style="color:var(--brass-hi)">t:instant c:u o:counter mv<=2</code>. Press Enter to add the first result.</p>`;
  host.append(pop);
  $('bHelp').setAttribute('aria-expanded', 'true');
  setTimeout(() => document.addEventListener('click', function off(e) { if (!pop.contains(e.target)) { toggleHelp(false); document.removeEventListener('click', off); } }), 0);
}

// Where Back goes: the screen the builder was opened from (the waiting room, the tavern or the library).
const BACK = {
  waiting: { label: () => ctx.backLabel?.() || 'Table', go: () => ctx.backToTavern() },
  lobby: { label: () => 'Tavern', go: () => ctx.show('lobby') },
  decks: { label: () => 'Library', go: () => openLibrary() },
  reviews: { label: () => 'Reviews', go: () => ctx.openReviews(B.id) },
};
export async function openBuilder(id) {
  hideHover();
  closeSampleHand();
  const from = ['waiting', 'lobby', 'decks', 'reviews'].find((x) => !$(x).classList.contains('hidden'));
  if (from || !B.from) B.from = from || 'decks';
  Object.assign(B, { id: null, deck: blankDeck(), mine: !!ctx.ME.player, owner: ctx.ME.player?.id || null, dirty: false, check: null, version: null, played: null, gen: null, approval: null, requested: [] });
  ctx.show('builder');
  $('bBack').innerHTML = `${icon('back')}${esc(BACK[B.from].label())}`;
  if (id) {
    try {
      const d = await ctx.api(`/api/decks/${encodeURIComponent(id)}`);
      Object.assign(B, { id: d.id, mine: !!d.mine, owner: d.owner, version: d.version, check: d.check, played: d.played || null, approval: d.approval, requested: d.requested || [] });
      B.deck = { name: d.name, format: d.format, commander: d.commander, partner: d.partner, main: d.main.map((e) => ({ ...e })), sideboard: d.sideboard.map((e) => ({ ...e })), tags: d.tags || [] };
    } catch (e) { ctx.toast(e.message, 'error'); return openLibrary(); }
  }
  renderBuilderChrome();
  $('bList').innerHTML = `<div class="loading" style="height:200px"><span class="spin"></span></div>`;
  await Promise.all([loadCollection(), loadCards([...B.deck.main.map((e) => e.card), ...B.deck.sideboard.map((e) => e.card), B.deck.commander, B.deck.partner].filter(Boolean))]);
  renderDeckList();
  search();
  if (!id) setTimeout(() => $('bq').focus(), 50);
}

function renderBuilderChrome() {
  const d = B.deck;
  if (document.activeElement !== $('bName')) $('bName').value = d.name;
  $('bFormat').value = d.format;
  $('bDirty').classList.toggle('hidden', !B.dirty);
  const owner = !B.id ? 'New deck' : B.mine ? `Yours · v${B.version}` : B.owner === 'library' || !B.owner ? 'Library deck' : `${playerName(B.owner)}’s deck`;
  $('bOwner').textContent = owner;
  $('bOwner').className = `tag${B.mine ? '' : ' brass'}`;
  $('bOwner').title = B.mine || !B.id ? '' : 'You can change it here, then keep your version as a copy in your decks';
  const review = B.mine && B.id && B.approval;
  $('bReview').classList.toggle('hidden', !review);
  if (review) { $('bReview').innerHTML = `${icon('seal')}${B.approval.status === 'draft' ? 'Send for review' : APPROVAL[B.approval.status][0]}`; $('bReview').title = 'Custom cards need everyone’s approval before a normal game'; $('bReview').disabled = B.dirty; }
  const canSave = !!ctx.ME.player;
  $('bSave').disabled = !canSave || (B.mine && B.id && !B.dirty);
  $('bSave').innerHTML = B.mine || !B.id ? `${icon('save')}${B.id ? 'Save' : 'Save deck'}` : `${icon('copy')}Copy to my decks`;
  $('bLooks').classList.toggle('hidden', !(B.mine && B.id));
  for (const el of $('builder').querySelectorAll('.cmd-only')) el.classList.toggle('hidden', d.format !== 'commander');
}

function markDirty() { B.dirty = true; renderBuilderChrome(); scheduleCheck(); }

// Leaving with unsaved changes: keep editing, throw them away, or save (a copy, for someone else's deck) and go.
async function leaveBuilder(next) {
  hideHover();
  if (B.dirty && ctx.ME.player) {
    const copy = !!B.id && !B.mine;
    const d = dialog({
      title: 'Unsaved changes',
      body: `<p>${copy ? `Your changes to “${esc(B.deck.name)}” aren’t in your decks yet. Copy them there before you go?` : `“${esc(B.deck.name)}” has changes that aren’t saved yet.`}</p>`,
      foot: `<button class="btn ghost" data-close>Keep editing</button><span class="spacer"></span><button class="btn ghost danger" data-discard>Discard</button><button class="btn primary" data-save>${icon(copy ? 'copy' : 'save')}${copy ? 'Copy and leave' : 'Save and leave'}</button>`,
      onOpen: (el, close) => {
        el.querySelector('[data-discard]').onclick = () => close('discard');
        el.querySelector('[data-save]').onclick = () => close('save');
        el.querySelector('[data-save]').focus();
      },
    });
    const choice = await d.done;
    if (!choice) return;
    if (choice === 'save' && !(await save())) return;
  }
  B.dirty = false;
  next();
}

// ---------------------------------------------------------------- search
// "Find a second commander": only cards that may command beside the one chosen, whatever their colours.
const pairingUp = () => B.pairing && B.deck.format === 'commander' && !B.deck.partner && wantsPartner(known.get(B.deck.commander));
function pairQuery(c) {
  const p = pairing(c)[0];
  if (!p) return /\bDoctor\b/.test(c.type) ? 'o:"doctor\'s companion"' : '';
  if (p.kind === 'with') return `"${p.name}"`;
  if (p.kind === 'background') return 't:background';
  if (p.kind === 'doctor') return 't:"time lord doctor"';
  return `is:commander o:"${p.kind === 'partner' ? 'partner' : p.kind.slice(8)}"`;
}
function buildQuery() {
  const parts = [$('bq').value.trim()];
  const cmd = B.deck.format === 'commander' ? known.get(B.deck.commander) : null;
  const identity = [...new Set([...(cmd?.identity || []), ...(known.get(B.deck.partner)?.identity || [])])];
  if (B.colours.size) {
    const cols = [...B.colours].filter((c) => c !== 'C').join('').toLowerCase();
    parts.push(cols ? `id<=${cols}` : 'c:c');
    if (cols && B.colours.has('C')) { /* colourless cards are inside any identity */ }
  }
  if (B.type) parts.push(`t:${B.type.toLowerCase()}`);
  if (B.mv) parts.push(B.mv.endsWith('+') ? `mv>=${parseInt(B.mv, 10)}` : `mv=${B.mv}`);
  if (B.deck.format === 'commander') {
    if (pairingUp()) parts.push(pairQuery(cmd));
    else if (B.cmdOnly) parts.push('is:commander');
    else if (cmd) parts.push(`id<=${identity.join('').toLowerCase() || 'c'}`);
  }
  return parts.filter(Boolean).join(' ');
}

let searchSeq = 0;
async function search() {
  const press = (b, on) => { b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); };
  for (const b of $('bChips').querySelectorAll('[data-c]')) press(b, B.colours.has(b.dataset.c));
  for (const b of $('bChips').querySelectorAll('[data-t]')) press(b, B.type === b.dataset.t);
  for (const b of $('bChips').querySelectorAll('[data-mv]')) press(b, B.mv === b.dataset.mv);
  const cmdChip = $('builder').querySelector('.b-query [data-cmd]');
  cmdChip.classList.toggle('on', B.cmdOnly); cmdChip.setAttribute('aria-pressed', String(B.cmdOnly));
  press($('builder').querySelector('[data-owned]'), B.ownedOnly);
  const q = buildQuery();
  const box = $('bResults');
  const typed = $('bq').value.trim() || B.colours.size || B.type || B.mv || B.cmdOnly || B.ownedOnly || pairingUp();
  if (!typed) {
    const ex = ['t:creature c:g mv<=2', 'o:"draw a card" c:u', 't:instant c:r', B.deck.format === 'commander' ? 'is:commander c:wb' : 'k:flying c:w', 't:land o:"add {"'];
    box.innerHTML = `<div class="hint empty" style="padding:70px 20px">${icon('search')}<span style="font-size:19px;color:var(--text-2)">Search every card</span><span>Type a name, use the chips above, or try one of these:</span><div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:center;font-style:normal">${ex.map((x) => `<button class="chip" data-ex="${esc(x)}"><code>${esc(x)}</code></button>`).join('')}</div></div>`;
    for (const b of box.querySelectorAll('[data-ex]')) b.onclick = () => { $('bq').value = b.dataset.ex; search(); };
    B.results = [];
    return;
  }
  const seq = ++searchSeq;
  let res;
  try { res = await ctx.api(`/api/cards?q=${encodeURIComponent(q)}&limit=90${B.ownedOnly ? '&owned=1' : ''}`); } catch (e) { box.innerHTML = `<div class="hint empty">${esc(e.message)}</div>`; return; }
  if (seq !== searchSeq) return;
  B.more = B.ownedOnly ? res.found - res.cards.length : 0;
  B.results = res.cards.map(remember);
  if (pairingUp()) B.results = B.results.filter((c) => canPair(known.get(B.deck.commander), c));
  if (!res.count) { box.innerHTML = `<div class="hint empty">No card data yet: the host needs to update it from the tavern.</div>`; return; }
  if (!B.results.length) { box.innerHTML = `<div class="hint empty" style="padding:60px 20px">${icon('search')}<span>${B.ownedOnly ? 'You own no cards that match' : 'No cards match'} <code style="color:var(--brass-hi)">${esc(q)}</code></span></div>`; return; }
  renderResults();
}

function renderResults() {
  const box = $('bResults');
  const counts = new Map(B.deck.main.map((e) => [e.card, e.qty]));
  const side = new Map(B.deck.sideboard.map((e) => [e.card, e.qty]));
  for (const r of [B.deck.commander, B.deck.partner]) if (r) counts.set(r, (counts.get(r) || 0) + 1);
  const lead = known.get(B.deck.commander);
  const frag = document.createDocumentFragment();
  const isCmd = B.deck.format === 'commander';
  for (const c of B.results) {
    const wrap = document.createElement('div');
    wrap.className = 'result';
    wrap.dataset.ref = c.id;
    const el = renderCard(c, { size: 'hand' });
    el.style.setProperty('--w', 'var(--res-w)');
    wrap.append(el);
    const n = counts.get(c.id), sb = side.get(c.id);
    if (n || sb) wrap.insertAdjacentHTML('beforeend', `<span class="in-deck${n ? '' : ' side-only'}" title="${[n && `${n} in the deck`, sb && `${sb} in the sideboard`].filter(Boolean).join(', ')}">${c.id === B.deck.commander || c.id === B.deck.partner ? icon('crown') : n || ''}${sb ? `<small>+${sb}</small>` : ''}</span>`);
    const own = alwaysOwned(c) ? 0 : ownedMap()[c.id];
    if (own) wrap.insertAdjacentHTML('beforeend', `<span class="own" title="You own ${own}">Own ${own}</span>`);
    wrap.insertAdjacentHTML('beforeend', `<div class="r-actions"><button class="btn sm primary" data-add aria-label="Add ${esc(c.name)} to the deck">${icon('plus')}Add</button>${isCmd ? (lead && !B.deck.partner && canPair(lead, c) ? `<button class="btn sm" data-partner aria-label="Make ${esc(c.name)} the second commander" title="Commands the deck together with ${esc(lead.name)}">${icon('crown')}Partner</button>` : canCommand(c) ? `<button class="btn sm" data-cmd aria-label="Make ${esc(c.name)} the commander">${icon('crown')}Commander</button>` : '') : `<button class="btn sm" data-side aria-label="Add ${esc(c.name)} to the sideboard" title="Add to the sideboard">${icon('swap')}Side</button>`}</div>`);
    wrap.onclick = (e) => { hideHover(); if (e.target.closest('[data-cmd]')) setCommander(c); else if (e.target.closest('[data-partner]')) setPartner(c); else if (e.target.closest('[data-side]')) add(c, 1, 'side'); else add(c); };
    wrap.onmouseenter = () => hoverCard(wrap, c.id);
    wrap.onmouseleave = hideHover;
    frag.append(wrap);
  }
  box.replaceChildren(frag);
  if (B.more > 0) box.insertAdjacentHTML('beforeend', `<p class="muted small more">${B.more.toLocaleString()} more that you own: narrow the search to see them.</p>`);
}

// ---------------------------------------------------------------- deck edits
// Copy limits count the deck and the sideboard together, as tournament rules do.
const maxCopies = (c) => Math.min(250, copyLimit(c, B.deck.format === 'commander' ? 1 : 4));
const listOf = (zone) => (zone === 'side' ? B.deck.sideboard : B.deck.main);
const copiesOf = (ref) => [...B.deck.main, ...B.deck.sideboard].filter((e) => e.card === ref).reduce((s, e) => s + e.qty, 0) + (B.deck.commander === ref ? 1 : 0) + (B.deck.partner === ref ? 1 : 0);
function limitToast(c, max) {
  ctx.toast(max === 1 ? B.deck.format !== 'commander' ? `A deck can have only one ${c.name}` : `Commander decks are singleton: one ${c.name} at most` : `At most ${max} copies of ${c.name}, counting the sideboard`, 'error');
}
function add(c, n = 1, zone = 'main') {
  if (!B.mine && !ctx.ME.player) return;
  const d = B.deck;
  if (d.commander === c.id || d.partner === c.id) return ctx.toast(`${c.name} is your commander`, 'error');
  const max = maxCopies(c);
  if (copiesOf(c.id) + n > max) return limitToast(c, max);
  const list = listOf(zone);
  const e = list.find((x) => x.card === c.id);
  if (e) e.qty += n; else list.push({ card: c.id, qty: n, name: c.name });
  if (zone === 'main' && !isBasic(c)) B.gen?.locks.add(c.id); // a card you put in yourself stays through a reroll
  known.set(c.id, c);
  markDirty(); renderDeckList(c.id, zone); renderResults();
  if (zone === 'side') ctx.toast(`${c.name} added to the sideboard`);
}
function change(ref, delta, zone = 'main') {
  const list = listOf(zone);
  const e = list.find((x) => x.card === ref);
  if (!e) return;
  const c = known.get(ref);
  if (delta > 0 && c && copiesOf(ref) + delta > maxCopies(c)) return limitToast(c, maxCopies(c));
  e.qty += delta;
  if (e.qty <= 0) list.splice(list.indexOf(e), 1);
  markDirty(); renderDeckList(); renderResults();
}
// Move one copy between the deck and the sideboard.
function swapZone(ref, zone) {
  const from = listOf(zone), to = listOf(zone === 'side' ? 'main' : 'side');
  const e = from.find((x) => x.card === ref);
  if (!e) return;
  e.qty -= 1;
  if (e.qty <= 0) from.splice(from.indexOf(e), 1);
  const t = to.find((x) => x.card === ref);
  if (t) t.qty += 1; else to.push({ card: ref, qty: 1, name: e.name || known.get(ref)?.name });
  markDirty(); renderDeckList(ref, zone === 'side' ? 'main' : 'side'); renderResults();
}
function setCommander(c) {
  const d = B.deck;
  if (d.commander && d.commander !== c.id) ctx.toast(`${known.get(d.commander)?.name || 'The old commander'} moved to the deck`);
  if (d.commander && d.commander !== c.id) d.main.push({ card: d.commander, qty: 1, name: known.get(d.commander)?.name });
  if (d.partner === c.id) d.partner = null;
  // the second commander stays only where it still fits the new one
  if (d.partner && !canPair(c, known.get(d.partner))) { d.main.push({ card: d.partner, qty: 1, name: known.get(d.partner)?.name }); d.partner = null; }
  d.main = d.main.filter((e) => e.card !== c.id);
  d.sideboard = d.sideboard.filter((e) => e.card !== c.id);
  d.commander = c.id;
  known.set(c.id, c);
  if (/^Untitled deck$/.test(d.name)) { d.name = c.name.split(',')[0].split(' // ')[0]; }
  markDirty(); renderDeckList(); search();
}

// A second commander, for a pair that may command together (partners.js).
function setPartner(c) {
  const d = B.deck;
  d.main = d.main.filter((e) => e.card !== c.id);
  d.sideboard = d.sideboard.filter((e) => e.card !== c.id);
  d.partner = c.id;
  B.pairing = false;
  known.set(c.id, c);
  markDirty(); renderDeckList(); search();
}

// ---------------------------------------------------------------- deck list
function renderDeckList(flash = null, flashZone = 'main') {
  const d = B.deck;
  const box = $('bList');
  const keepScroll = box.scrollTop;
  const groups = {};
  for (const e of d.main) (groups[typeOf(known.get(e.card))] ||= []).push(e);
  const total = d.main.reduce((s, e) => s + e.qty, 0) + (d.commander ? 1 : 0) + (d.partner ? 1 : 0);
  const sideN = d.sideboard.reduce((s, e) => s + e.qty, 0);
  const cmdFmt = d.format === 'commander';
  const target = cmdFmt ? 100 : 60;
  $('bCount').innerHTML = `<b class="${cmdFmt ? (total === 100 ? 'ok' : total > 100 ? 'over' : '') : total >= 60 ? 'ok' : ''}">${total}</b> / ${target}${cmdFmt ? '' : '+'}`;
  $('bCount').title = cmdFmt ? 'Commander decks have exactly 100 cards, commanders included' : 'Constructed decks have at least 60 cards';
  const short = new Map(hasCollection() ? ownedOf(d, ownedMap(), (r) => known.get(r)).missing.map((m) => [m.card, m.qty]) : []);
  const locks = B.gen?.locks;
  const line = (e, zone) => {
    const c = known.get(e.card);
    const nm = esc(c?.name || e.name || e.card);
    return `<div class="card-line" data-line="${esc(e.card)}" data-zone="${zone}">
      <span class="qty"><button data-dec aria-label="One fewer ${nm}">−</button><b>${e.qty}</b><button data-inc aria-label="One more ${nm}">+</button></span>
      <span class="nm${c ? '' : ' unknown'}" data-card-ref="${esc(e.card)}" title="${c ? '' : 'Not in the card index'}">${nm}</span>
      <span class="cost">${short.has(e.card) ? `<small class="short" title="You own ${ownedMap()[e.card] || 0}; this deck needs ${short.get(e.card)} more">own ${ownedMap()[e.card] || 0}</small>` : ''}${c ? symbolsHTML(frontCost(c)) : ''}</span>
      ${locks && zone === 'main' && !isBasic(c) ? `<button class="swap lock${locks.has(e.card) ? ' on' : ''}" data-lock aria-pressed="${locks.has(e.card)}" title="${locks.has(e.card) ? 'Kept when you reroll' : 'Keep this when you reroll'}" aria-label="Keep ${nm} when you reroll">${icon('lock')}</button>` : ''}
      ${(cmdFmt || locks) && zone === 'main' ? '' : `<button class="swap" data-swap title="${zone === 'side' ? 'Move one to the deck' : 'Move one to the sideboard'}" aria-label="${zone === 'side' ? `Move one ${nm} to the deck` : `Move one ${nm} to the sideboard`}">${icon('swap')}</button>`}
    </div>`;
  };
  const cmd = cmdFmt ? (() => {
    const c = known.get(d.commander);
    const p2 = known.get(d.partner);
    const second = d.partner ? `<div class="cmd-slot" data-card-ref="${esc(d.partner)}"><span class="thumb" style="background-image:url('/art/${encodeURIComponent(d.partner)}.jpg')"></span><div style="min-width:0;flex:1"><div class="label">Second commander</div><div class="nm">${esc(p2?.name || d.partner)}</div><div style="margin-top:5px">${pips(p2?.identity || [])}</div></div><button class="icon-btn" data-unpartner title="Move back to the deck" aria-label="Move ${esc(p2?.name || 'the second commander')} back to the deck">${icon('x')}</button></div>`
      : c && wantsPartner(c) ? `<button type="button" class="btn sm ghost cmd-find${B.pairing ? ' on' : ''}" data-findpair aria-pressed="${B.pairing}">${icon('crown')}${B.pairing ? 'Showing cards that can join it' : 'Find a second commander'}</button>` : '';
    return c ? `<div class="cmd-slot" data-card-ref="${esc(c.id)}"><span class="thumb" style="background-image:url('/art/${encodeURIComponent(c.id)}.jpg')"></span><div style="min-width:0;flex:1"><div class="label">Commander</div><div class="nm">${esc(c.name)}</div><div style="margin-top:5px">${pips(c.identity)}</div></div><button class="icon-btn" data-uncmd title="Move back to the deck" aria-label="Move ${esc(c.name)} back to the deck">${icon('x')}</button></div>` + second
      : `<div class="cmd-slot empty-slot">${icon('crown')}<span>No commander yet. Find a legendary creature and press <b>Commander</b> on it, or use the <b>Commanders</b> filter.</span></div>`;
  })() : '';
  const sorted = (l) => l.slice().sort((a, b) => (known.get(a.card)?.mv ?? 99) - (known.get(b.card)?.mv ?? 99) || (known.get(a.card)?.name || a.name || '').localeCompare(known.get(b.card)?.name || b.name || ''));
  const body = TYPE_ORDER.filter((t) => groups[t]).map((t) => `<div class="type-group"><h3>${PLURAL[t]}<span class="n">${groups[t].reduce((s, e) => s + e.qty, 0)}</span></h3>${sorted(groups[t]).map((e) => line(e, 'main')).join('')}</div>`).join('');
  const side = sideN || !cmdFmt ? `<div class="type-group side-group"><h3>Sideboard<span class="n">${sideN}</span>${sideN > 15 && !cmdFmt ? '<span class="tag err" title="Sideboards hold up to 15 cards">Over 15</span>' : ''}</h3>${sideN ? sorted(d.sideboard).map((e) => line(e, 'side')).join('') : `<p class="side-empty">Empty. Use ${icon('swap')} on a card, or <b>Side</b> on a search result.</p>`}</div>` : '';
  box.classList.toggle('gen', !!B.gen);
  box.innerHTML = genBar() + cmd + (body ? body + side : `<div class="empty">${icon('cards')}<span>The deck is empty.<br>Click cards on the left to add them.</span></div>${sideN ? side : ''}`);
  box.scrollTop = keepScroll;
  for (const l of box.querySelectorAll('[data-line]')) {
    const ref = l.dataset.line, zone = l.dataset.zone;
    l.querySelector('[data-inc]').onclick = () => change(ref, +1, zone);
    l.querySelector('[data-dec]').onclick = () => change(ref, -1, zone);
    const lk = l.querySelector('[data-lock]'); if (lk) lk.onclick = () => { if (!locks.delete(ref)) locks.add(ref); renderDeckList(); };
    const sw = l.querySelector('[data-swap]'); if (sw) sw.onclick = () => swapZone(ref, zone);
  }
  for (const n of box.querySelectorAll('[data-card-ref]')) { n.onmouseenter = () => hoverCard(n, n.dataset.cardRef, 'left'); n.onmouseleave = hideHover; }
  for (const [k, fn] of [['reroll', reroll], ['regen', () => generateDialog(B.gen.options)], ['genback', genBack]]) { const b = box.querySelector(`[data-${k}]`); if (b) b.onclick = fn; }
  const un = box.querySelector('[data-uncmd]');
  const find = box.querySelector('[data-findpair]');
  if (find) find.onclick = () => { B.pairing = !B.pairing; renderDeckList(); search(); };
  const un2 = box.querySelector('[data-unpartner]');
  if (un2) un2.onclick = () => { d.main.push({ card: d.partner, qty: 1, name: known.get(d.partner)?.name }); d.partner = null; markDirty(); renderDeckList(); search(); };
  // the first commander goes back to the deck: the second takes its place
  if (un) un.onclick = () => { d.main.push({ card: d.commander, qty: 1, name: known.get(d.commander)?.name }); d.commander = d.partner || null; d.partner = null; markDirty(); renderDeckList(); search(); };
  if (flash) { const el = box.querySelector(`[data-line="${CSS.escape(flash)}"][data-zone="${flashZone}"]`); if (el) { el.scrollIntoView({ block: 'nearest' }); el.animate?.([{ background: 'rgba(200,163,90,.25)' }, { background: 'transparent' }], { duration: 700 }); } }
  renderStats();
}
const frontCost = (c) => (c.cost ?? c.faces?.[0]?.cost ?? '').split(' // ')[0];

// ---------------------------------------------------------------- stats
let checkTimer = null;
function scheduleCheck() { clearTimeout(checkTimer); checkTimer = setTimeout(runCheck, 400); }
async function runCheck() {
  const d = B.deck;
  try {
    B.check = await ctx.api(`/api/decks/check?mode=${d.format === 'commander' ? 'commander' : '1v1'}`, { method: 'POST', body: JSON.stringify({ format: d.format, commander: d.commander, partner: d.partner, main: d.main, sideboard: d.sideboard }) });
  } catch (e) { B.check = { ok: false, errors: [e.message], warnings: [] }; }
  renderStats();
}

function renderStats() {
  const d = B.deck;
  const entries = [...d.main, ...[d.commander, d.partner].filter(Boolean).map((card) => ({ card, qty: 1 }))];
  const total = entries.reduce((s, e) => s + e.qty, 0);
  const curve = Array.from({ length: 8 }, () => ({ cre: 0, other: 0 }));
  let lands = 0, creatures = 0, spells = 0, mvSum = 0, mvN = 0, full = 0, partial = 0;
  const byHand = new Map(); // name -> { qty, status, manual }: the cards the table plays by hand (or partly)
  const pipsBy = {}, cardsBy = {}, sources = {};
  for (const e of entries) {
    const c = known.get(e.card);
    if (c?.status === 'full') full += e.qty; else if (c?.status === 'partial') partial += e.qty;
    if (!c) continue;
    if (c.status !== 'full' && !isBasic(c)) { const x = byHand.get(c.name) || { qty: 0, status: c.status, manual: c.scripting?.manual || [], next: !!B.requested?.includes(e.card) }; x.qty += e.qty; byHand.set(c.name, x); }
    if (isLand(c)) {
      lands += e.qty;
      for (const x of c.produces || []) if (WUBRG.includes(x)) sources[x] = (sources[x] || 0) + e.qty;
      continue;
    }
    const cre = /\bCreature\b/.test(frontType(c));
    if (cre) creatures += e.qty; else spells += e.qty;
    const mv = Math.min(7, Math.max(0, Math.round(c.mv || 0)));
    curve[mv][cre ? 'cre' : 'other'] += e.qty;
    mvSum += (c.mv || 0) * e.qty; mvN += e.qty;
    for (const [col, n] of Object.entries(pipCounts(frontCost(c)))) { pipsBy[col] = (pipsBy[col] || 0) + n * e.qty; cardsBy[col] = (cardsBy[col] || 0) + e.qty; }
  }
  const avg = mvN ? mvSum / mvN : 0;
  const max = Math.max(1, ...curve.map((x) => x.cre + x.other));
  const cmd = d.format === 'commander';
  const target = cmd ? 100 : 60;

  // warnings (advice, never errors)
  const notes = [];
  for (const e of B.check?.errors || []) notes.push(['err', e.replace(/^1v1 decks/, 'Constructed decks')]);
  for (const w of B.check?.warnings || []) notes.push(['warn', w]);
  if (total >= (cmd ? 50 : 30) && mvN) {
    const rec = cmd ? Math.min(40, Math.max(33, Math.round(31 + 2 * avg))) : Math.min(27, Math.max(19, Math.round(15.5 + 3.2 * avg)));
    const scaled = Math.round(lands * target / Math.max(total, 1));
    if (scaled < rec - 2) notes.push(['warn', `${lands} lands is light for this curve (about ${rec} suggested for an average mana value of ${avg.toFixed(1)})`]);
    else if (scaled > rec + 3) notes.push(['warn', `${lands} lands is a lot for this curve (about ${rec} suggested)`]);
    for (const col of WUBRG) if (cardsBy[col] && lands >= 5 && !sources[col]) notes.push(['warn', `No ${COLOUR_NAME[col].toLowerCase()} sources for ${cardsBy[col]} ${COLOUR_NAME[col].toLowerCase()} card${cardsBy[col] === 1 ? '' : 's'}`]);
    for (const col of WUBRG) if (cardsBy[col] >= 6 && sources[col] && sources[col] < (cmd ? 12 : 8)) notes.push(['warn', `Only ${sources[col]} ${COLOUR_NAME[col].toLowerCase()} sources for ${cardsBy[col]} ${COLOUR_NAME[col].toLowerCase()} cards`]);
  }
  if (!notes.length && B.check?.ok) notes.push(['ok', `Legal for ${cmd ? 'Commander' : '1v1 and Free-for-all'}`]);
  const legal = B.check ? (B.check.ok ? '<span class="tag ok">Legal</span>' : `<span class="tag err">${B.check.errors.length} issue${B.check.errors.length === 1 ? '' : 's'}</span>`) : '';
  $('bLegal').innerHTML = legal;

  const colours = WUBRG.filter((c) => pipsBy[c] || sources[c]);
  const cmax = Math.max(1, ...colours.map((c) => Math.max(pipsBy[c] || 0, sources[c] || 0)));
  const COL = { W: 'var(--mana-w)', U: 'var(--mana-u)', B: 'var(--mana-b)', R: 'var(--mana-r)', G: 'var(--mana-g)' };
  const checks = `<div class="stats-sec"><h3>Checks</h3>${notes.length ? `<ul class="notes">${notes.map(([k, t]) => `<li class="${k}">${icon(k === 'err' ? 'error' : k === 'warn' ? 'alert' : 'ok')}<span>${esc(t)}</span></li>`).join('')}</ul>` : '<p class="muted small">Checking…</p>'}</div>`;
  if (!total) {
    $('bStats').innerHTML = `<div class="stats-empty">${icon('cards')}<span>The curve, colours and counts fill in as you add cards.</span></div>${checks}`;
    if (!B.check) scheduleCheck();
    return;
  }
  $('bStats').innerHTML = `
    <div class="stats-sec"><h3><span>Mana curve</span><span class="num" style="letter-spacing:0;text-transform:none">avg ${avg.toFixed(2)}</span></h3>
      <div class="curve">${curve.map((x, i) => { const n = x.cre + x.other; const h = (n / max) * 100; return `<div class="col" title="Mana value ${i === 7 ? '7+' : i}: ${x.cre} creature${x.cre === 1 ? '' : 's'}, ${x.other} other"><span class="n">${n || ''}</span><div class="bar2" style="height:calc(${h}% - 26px)"><i style="height:${n ? (x.other / n) * 100 : 0}%"></i></div><span class="mv">${i === 7 ? '7+' : i}</span></div>`; }).join('')}</div>
      <div class="curve-key"><span><i></i>Creatures</span><span><i class="lt"></i>Other spells</span></div>
    </div>
    <div class="stats-sec"><h3>Counts</h3><div class="facts-grid">
      <div class="stat"><b class="num">${creatures}</b><span>Creatures</span></div>
      <div class="stat"><b class="num">${spells}</b><span>Other spells</span></div>
      <div class="stat"><b class="num">${lands}</b><span>Lands</span></div>
      <div class="stat"><b class="num">${avg.toFixed(2)}</b><span>Avg mana value</span></div>
    </div></div>
    <div class="stats-sec"><h3><span>Colours</span><span style="letter-spacing:.08em">pips · land sources</span></h3>
      ${colours.length ? `<div class="colour-rows">${colours.map((c) => `<div class="colour-row" title="${pipsBy[c] || 0} ${COLOUR_NAME[c].toLowerCase()} pips in costs; ${sources[c] || 0} lands make ${COLOUR_NAME[c].toLowerCase()}">${sym(c, COLOUR_NAME[c])}<div class="bars"><span style="width:${((pipsBy[c] || 0) / cmax) * 100}%;background:${COL[c]}"></span><span class="src" style="width:${((sources[c] || 0) / cmax) * 100}%;background:${COL[c]}"></span></div><span class="lbl num">${pipsBy[c] || 0} · ${sources[c] || 0}</span></div>`).join('')}</div>` : '<p class="muted small">No coloured costs yet.</p>'}
    </div>
    <div class="stats-sec"><h3>Automation</h3><div class="auto-meter">
      <span class="bar"><i style="width:${total ? (full / total) * 100 : 0}%"></i></span>
      <p>${full || partial ? `<b>${full} of ${total}</b> cards fully automated${partial ? `, ${partial} partly` : ''}. The rest play in the sandbox, by hand.` : total ? 'No card in this deck is scripted yet: every card plays in the sandbox, by hand.' : 'Scripted cards play themselves; the rest play in the sandbox, by hand.'}</p>
    </div>${byHandList(byHand)}</div>
    ${collectionSection()}
    ${playedSection()}
    ${checks}`;
  $('bStats').querySelector('.by-hand')?.addEventListener('toggle', (ev) => { B.byHandOpen = ev.target.open; });
  const miss = $('bStats').querySelector('.missing');
  miss?.addEventListener('toggle', () => { B.missingOpen = miss.open; });
  const copy = $('bStats').querySelector('[data-copy-missing]');
  if (copy) copy.onclick = () => navigator.clipboard.writeText(copy.dataset.copyMissing).then(() => ctx.toast('List copied', 'ok'), () => ctx.toast('The browser didn’t allow copying', 'error'));
  if (!B.check) scheduleCheck();
}

// How much of the deck you own, and what is missing (nothing until you've imported a collection).
function collectionSection() {
  if (!hasCollection()) return '';
  const o = ownedOf(B.deck, ownedMap(), (r) => known.get(r));
  const n = o.missing.reduce((s, m) => s + m.qty, 0);
  return `<div class="stats-sec"><h3>My Collection</h3><div class="auto-meter">
      <span class="bar"><i style="width:${o.total ? (o.have / o.total) * 100 : 0}%"></i></span>
      <p>You own <b>${o.have} of ${o.total}</b> cards${o.sideTotal ? `, and ${o.sideHave} of ${o.sideTotal} in the sideboard` : ''}.</p>
    </div>${n ? `<details class="by-hand missing"${B.missingOpen ? ' open' : ''}><summary>${n} missing</summary><ul class="by-hand-list">${o.missing.map((m) => `<li><span class="q num">${m.qty}</span><span class="nm">${esc(m.name)}</span></li>`).join('')}</ul><button class="btn sm" data-copy-missing="${esc(o.missing.map((m) => `${m.qty} ${m.name}`).join('\n'))}">${icon('copy')}Copy this list</button></details>` : ''}</div>`;
}

// How this deck has done at the table (server/deck-plays-store.js): games started with it, wins, the
// win rate of its finished games, the last game and the modes. Bots' games are counted apart.
const MODE_LABEL = { '1v1': '1v1', ffa: 'Free-for-all', commander: 'Commander' };
function playedSection() {
  if (!B.id) return '';
  const p = B.played || {};
  const plays = p.plays || 0, wins = p.wins || 0, finished = p.finished || 0, bots = p.botPlays || 0;
  const head = '<h3>At the table</h3>';
  if (!plays && !bots) return `<div class="stats-sec">${head}<p class="muted small">Not played yet. Every game this deck starts counts here.</p></div>`;
  const rate = finished ? `${Math.round((wins / finished) * 100)}%` : '–';
  const days = p.lastPlayedAt ? Math.floor((Date.now() - new Date(p.lastPlayedAt)) / 86400000) : null;
  const last = days === null ? '–' : days < 1 ? 'Today' : days < 2 ? 'Yesterday' : days < 60 ? `${days} days ago` : new Date(p.lastPlayedAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  const modes = Object.entries(p.byMode || {}).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]).map(([m, n]) => `${esc(MODE_LABEL[m] || m)} ${n}`).join(' · ');
  const unfinished = plays - finished;
  return `<div class="stats-sec">${head}<div class="facts-grid">
      <div class="stat"><b class="num">${plays}</b><span>Games played</span></div>
      <div class="stat"><b class="num">${wins}</b><span>Wins</span></div>
      <div class="stat" title="${finished ? `${wins} of ${finished} finished game${finished === 1 ? '' : 's'}` : 'No finished games yet'}${unfinished > 0 ? `; ${unfinished} game${unfinished === 1 ? '' : 's'} not finished` : ''}"><b class="num">${rate}</b><span>Win rate</span></div>
      <div class="stat"><b class="num">${esc(last)}</b><span>Last played</span></div>
    </div>${modes ? `<p class="muted small played-note">${modes}</p>` : ''}${bots ? `<p class="muted small played-note">Bots played it ${bots === 1 ? 'once' : `${bots} times`} too (${p.botWins || 0} win${p.botWins === 1 ? '' : 's'}), not counted above.</p>` : ''}</div>`;
}

// The cards in the deck that play by hand (all of it, or the lines the engine doesn't run), partly
// automated ones after, each with what is left to do by hand.
function byHandList(byHand) {
  if (!byHand.size) return '';
  const rows = [...byHand.entries()].sort((a, b) => (a[1].status === 'partial') - (b[1].status === 'partial') || a[0].localeCompare(b[0]));
  const n = rows.reduce((s, [, x]) => s + x.qty, 0);
  const row = ([name, x]) => `<li class="${x.status === 'partial' ? 'partly' : 'manual'}"><span class="q num">${x.qty}</span><span class="nm">${esc(name)}</span><span class="tag${x.next ? ' brass" title="Someone asked for it to be automated next' : ''}">${x.next ? 'Next up' : x.status === 'partial' ? 'Partly' : 'By hand'}</span>${x.status === 'partial' && x.manual.length ? `<ul class="left">${x.manual.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}</li>`;
  return `<details class="by-hand"${B.byHandOpen ? ' open' : ''}><summary>${n} card${n === 1 ? '' : 's'} to play by hand (${byHand.size} different)</summary><ul class="by-hand-list">${rows.map(row).join('')}</ul></details>`;
}

// ---------------------------------------------------------------- save, copy
async function save() {
  const d = B.deck;
  if (!d.name.trim()) { ctx.toast('Give the deck a name first', 'error'); $('bName').focus(); return false; }
  if (d.format === 'commander' && !d.commander) { ctx.toast('A Commander deck needs a commander before it can be saved', 'error'); return false; }
  const body = { ...(d.source && { source: d.source }), name: d.name.trim(), format: d.format, commander: d.commander, partner: d.partner, main: d.main, sideboard: d.sideboard, tags: (d.tags || []).filter((t) => !['baseline', 'precon'].includes(t)) };
  $('bSave').disabled = true;
  try {
    let saved;
    if (B.id && B.mine) saved = await ctx.api(`/api/decks/${encodeURIComponent(B.id)}`, { method: 'PUT', body: JSON.stringify({ ...body, tags: d.tags }) });
    else if (B.id && !B.dirty) saved = await ctx.api(`/api/decks/${encodeURIComponent(B.id)}/clone`, { method: 'POST', body: '{}' });
    else saved = await ctx.api('/api/decks', { method: 'POST', body: JSON.stringify({ ...body, name: B.id && !B.mine && body.name === B.deck.name ? body.name : body.name }) });
    const copied = B.id && !B.mine;
    Object.assign(B, { id: saved.id, mine: true, owner: saved.owner, version: saved.version, dirty: false, check: saved.check, played: saved.played || null, approval: saved.approval }); // a copy starts its own count
    B.deck.name = saved.name;
    ctx.toast(copied ? `Copied to your decks as “${saved.name}”` : `Saved “${saved.name}”`, 'ok');
    renderBuilderChrome(); renderStats();
    refreshDecks().catch(() => {});
    return true;
  } catch (e) {
    ctx.toast(e.message, 'error');
    renderBuilderChrome();
    return false;
  }
}

// ---------------------------------------------------------------- keyboard
function onKey(e) {
  if (document.querySelector('dialog[open]')) return;
  if (SH.el) { sampleKey(e); return; }
  const inField = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName);
  if (!$('builder').classList.contains('hidden')) {
    if (e.key === '/' && !inField) { e.preventDefault(); $('bq').focus(); }
    else if ((e.ctrlKey || e.metaKey) && e.key === 's') { e.preventDefault(); if (!$('bSave').disabled) save(); }
    else if (e.key === 'Escape') { if ($('builder').querySelector('.popover')) toggleHelp(false); else if (inField) document.activeElement.blur(); else leaveBuilder(() => BACK[B.from || 'decks'].go()); }
  } else if (!$('decks').classList.contains('hidden')) {
    if (e.key === '/' && !inField) { e.preventDefault(); $('libSearch').focus(); }
    else if (e.key === 'Escape') { if (inField) document.activeElement.blur(); else ctx.backToTavern(); }
  }
}
// ================================================================ sample hand
// Goldfish the current list, all in the browser: shuffle, draw 7, London mulligan (Commander: the first
// is free; the commander stays out of the library), draw, scry 1, mill 1, shuffle. Nothing is saved.
const SH = { el: null, library: [], hand: [], graveyard: [], mulls: 0, toBottom: 0, scry: null, drawn: 0 };
const HAND_SIZE = 7;
function shuffled(list) {
  const a = [...list];
  const r = new Uint32Array(a.length);
  crypto.getRandomValues(r);
  for (let i = a.length - 1; i > 0; i--) { const j = r[i] % (i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
const sampleList = () => B.deck.main.flatMap((e) => Array(Math.max(0, e.qty | 0)).fill(e.card)).filter((r) => r !== B.deck.commander && r !== B.deck.partner);

function newSampleHand() {
  Object.assign(SH, { library: shuffled(sampleList()), hand: [], graveyard: [], mulls: 0, toBottom: 0, scry: null, drawn: 0 });
  sampleDraw(HAND_SIZE, true);
}
function sampleDraw(n = 1, opening = false) {
  SH.scry = null;
  const got = SH.library.splice(0, n);
  SH.hand.push(...got);
  if (!opening) SH.drawn += got.length;
  if (got.length < n) ctx.toast('The library is empty', 'error');
}
function sampleMulligan() {
  const free = B.deck.format === 'commander' && SH.mulls === 0 ? 1 : 0;
  if (SH.mulls + 1 - (B.deck.format === 'commander' ? 1 : 0) >= HAND_SIZE) return ctx.toast('No further mulligans: that would be no cards at all', 'error');
  SH.library = shuffled([...SH.library, ...SH.hand, ...SH.graveyard]);
  Object.assign(SH, { hand: [], graveyard: [], scry: null, drawn: 0 });
  SH.mulls += 1;
  SH.toBottom = SH.mulls - (B.deck.format === 'commander' ? 1 : 0);
  sampleDraw(HAND_SIZE, true);
  if (free) ctx.toast('Commander: the first mulligan is free', 'ok');
}

export function openSampleHand() {
  if (!sampleList().length) return ctx.toast('Add some cards to the deck first', 'error');
  hideHover();
  closeSampleHand();
  const el = document.createElement('div');
  el.className = 'sample';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-label', 'Sample hand');
  el.innerHTML = `<div class="sample-scrim" data-sclose></div>
    <section class="sample-panel">
      <header class="sample-head">
        <div class="sample-title"><span class="eyebrow">Sample hand</span><h2>${esc(B.deck.name || 'Untitled deck')}</h2></div>
        <div class="sample-stats ui" id="sStats" aria-live="polite"></div>
        <button class="icon-btn" data-sclose aria-label="Close" title="Close (Esc)">${icon('x')}</button>
      </header>
      <div class="sample-note" id="sNote" hidden></div>
      <div class="sample-hand" id="sHand"></div>
      <div class="sample-lower">
        <div class="sample-zone" id="sScry" hidden></div>
        <div class="sample-zone" id="sGrave" hidden></div>
      </div>
      <footer class="sample-foot">
        <button class="btn primary" data-s="new" title="Shuffle everything and draw 7 (N)">${icon('dice')}New hand</button>
        <button class="btn" data-s="mull" title="London mulligan: shuffle back, draw 7, then put cards on the bottom (M)">${icon('swap')}Mulligan</button>
        <span class="sample-sep" aria-hidden="true"></span>
        <button class="btn" data-s="draw" title="Draw a card (D)">${icon('plus')}Draw</button>
        <button class="btn" data-s="scry" title="Look at the top card: keep it on top or put it on the bottom (S)">${icon('eye')}Scry 1</button>
        <button class="btn" data-s="mill" title="Put the top card into the graveyard">${icon('download')}Mill 1</button>
        <button class="btn ghost" data-s="shuffle" title="Shuffle the library">${icon('refresh')}Shuffle</button>
      </footer>
    </section>`;
  document.body.append(el);
  SH.el = el;
  el.addEventListener('click', (e) => {
    if (e.target.closest('[data-sclose]')) return closeSampleHand();
    const b = e.target.closest('[data-s]');
    if (b) return sampleAction(b.dataset.s);
    const card = e.target.closest('[data-hand-i]');
    if (card && SH.toBottom > 0) { // London mulligan: the clicked card goes to the bottom
      const [ref] = SH.hand.splice(Number(card.dataset.handI), 1);
      SH.library.push(ref);
      SH.toBottom -= 1;
      hideHover();
      renderSample();
    }
  });
  newSampleHand();
  renderSample();
  requestAnimationFrame(() => el.classList.add('open'));
  el.querySelector('[data-s="new"]').focus({ preventScroll: true });
}
function closeSampleHand() { hideHover(); SH.el?.remove(); SH.el = null; }

function sampleAction(kind) {
  if (!SH.el) return;
  if (kind === 'new') newSampleHand();
  else if (kind === 'mull') sampleMulligan();
  else if (SH.toBottom > 0 && kind !== 'shuffle') return ctx.toast(`First put ${SH.toBottom} card${SH.toBottom === 1 ? '' : 's'} on the bottom: click ${SH.toBottom === 1 ? 'it' : 'them'} in your hand`, 'error');
  else if (kind === 'draw') sampleDraw(1);
  else if (kind === 'scry') { if (SH.library.length) SH.scry = SH.library[0]; else ctx.toast('The library is empty', 'error'); }
  else if (kind === 'scryTop') SH.scry = null;
  else if (kind === 'scryBottom') { SH.library.push(SH.library.shift()); SH.scry = null; }
  else if (kind === 'mill') { SH.scry = null; if (SH.library.length) SH.graveyard.push(SH.library.shift()); else ctx.toast('The library is empty', 'error'); }
  else if (kind === 'shuffle') { SH.scry = null; SH.library = shuffled(SH.library); ctx.toast('Library shuffled', 'ok'); }
  hideHover();
  renderSample();
}
function sampleKey(e) {
  if (e.key === 'Escape') { e.preventDefault(); return closeSampleHand(); }
  if (e.ctrlKey || e.metaKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName)) return;
  const k = { n: 'new', m: 'mull', d: 'draw', s: 'scry', t: SH.scry ? 'scryTop' : null, b: SH.scry ? 'scryBottom' : null }[e.key.toLowerCase()];
  if (k) { e.preventDefault(); sampleAction(k); }
}

function sampleCard(ref, size, extra = {}) {
  const c = known.get(ref);
  const wrap = document.createElement('div');
  wrap.className = `sample-card${extra.cls ? ` ${extra.cls}` : ''}`;
  wrap.dataset.cardRef = ref;
  if (extra.i != null) wrap.dataset.handI = extra.i;
  if (c) {
    const el = renderCard(c, { size: 'hand', eager: true });
    el.style.setProperty('--w', size);
    wrap.append(el);
  } else wrap.innerHTML = `<div class="sample-missing" style="--w:${size}">${esc(ref)}</div>`;
  wrap.onmouseenter = () => hoverCard(wrap, ref);
  wrap.onmouseleave = hideHover;
  return wrap;
}

function renderSample() {
  if (!SH.el) return;
  const q = (id) => SH.el.querySelector(`#${id}`);
  const lands = SH.hand.filter((r) => isLand(known.get(r))).length;
  const cmd = B.deck.format === 'commander' && B.deck.commander ? known.get(B.deck.commander) : null;
  q('sStats').innerHTML = [
    ['Hand', SH.hand.length], ['Lands', lands], ['Library', SH.library.length], ['Drawn', SH.drawn],
    SH.mulls ? [SH.mulls === 1 ? 'Mulligan' : 'Mulligans', SH.mulls] : null, SH.graveyard.length ? ['Graveyard', SH.graveyard.length] : null,
  ].filter(Boolean).map(([k, v]) => `<span><b class="num">${v}</b>${k}</span>`).join('') + (cmd ? `<span class="sample-cmd" data-card-ref="${esc(cmd.id)}" title="Your commander waits in the command zone">${icon('crown')}${esc([cmd, known.get(B.deck.partner)].filter(Boolean).map((c) => c.name).join(' and '))}</span>` : '');
  const note = q('sNote');
  note.hidden = !SH.toBottom;
  note.innerHTML = SH.toBottom ? `${icon('swap')}<span>London mulligan: click <b>${SH.toBottom}</b> card${SH.toBottom === 1 ? '' : 's'} to put on the bottom of your library.</span>` : '';
  SH.el.classList.toggle('choosing', SH.toBottom > 0);

  const hand = q('sHand');
  const n = SH.hand.length;
  hand.style.setProperty('--n', n);
  // a gentle fan: each card turns a little about the middle; a big hand overlaps more
  const spread = Math.min(2.6, 18 / Math.max(1, n - 1));
  hand.replaceChildren(...SH.hand.map((ref, i) => {
    const w = sampleCard(ref, 'var(--sample-w)', { i, cls: 'in-hand' });
    const off = i - (n - 1) / 2;
    w.style.setProperty('--rot', `${(off * spread).toFixed(2)}deg`);
    w.style.setProperty('--lift', `${(off * off * 1.1).toFixed(1)}px`);
    w.style.zIndex = i + 1;
    return w;
  }));
  if (!n) hand.innerHTML = '<p class="sample-empty">No cards in hand.</p>';
  // overlap just enough to fit the row (a little always, so it reads as a hand)
  const cw = hand.querySelector('.sample-card')?.offsetWidth || 0;
  // the outermost cards lean out by their rotation about a point below the hand
  const lean = cw * (88 / 63) * 1.2 * Math.sin((((n - 1) / 2) * spread * Math.PI) / 180);
  const room = hand.clientWidth - 32 - 2 * lean;
  const overlap = n > 1 && cw ? Math.max(cw * 0.08, (n * cw - room) / (n - 1)) : 0;
  hand.style.setProperty('--overlap', `${Math.min(cw * 0.72, overlap).toFixed(1)}px`);

  const scry = q('sScry');
  scry.hidden = !SH.scry;
  if (SH.scry) {
    scry.replaceChildren();
    scry.insertAdjacentHTML('beforeend', '<div class="sample-zone-head"><span class="eyebrow">Scry 1 · top of library</span></div>');
    const row = document.createElement('div');
    row.className = 'sample-zone-row';
    row.append(sampleCard(SH.scry, 'var(--sample-sm)'));
    row.insertAdjacentHTML('beforeend', `<div class="sample-scry-btns"><button class="btn sm primary" data-s="scryTop">Keep on top <kbd>T</kbd></button><button class="btn sm" data-s="scryBottom">Bottom <kbd>B</kbd></button></div>`);
    scry.append(row);
  }
  const grave = q('sGrave');
  grave.hidden = !SH.graveyard.length;
  if (SH.graveyard.length) {
    grave.replaceChildren();
    grave.insertAdjacentHTML('beforeend', `<div class="sample-zone-head"><span class="eyebrow">Graveyard · ${SH.graveyard.length}</span></div>`);
    const row = document.createElement('div');
    row.className = 'sample-zone-row grave';
    row.append(...SH.graveyard.map((r) => sampleCard(r, 'var(--sample-xs)')));
    grave.append(row);
  }
  const block = SH.toBottom > 0;
  for (const b of SH.el.querySelectorAll('[data-s="draw"], [data-s="scry"], [data-s="mill"]')) b.disabled = block || !SH.library.length;
}

addEventListener('beforeunload', (e) => { if (B.dirty && !$('builder').classList.contains('hidden')) { e.preventDefault(); e.returnValue = ''; } });
