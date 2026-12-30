// The official deck browser: every preconstructed deck MTGJSON lists (Commander precons, theme decks,
// Challenger decks, starter kits…), searchable by name, commander, set, format and colours, with a
// preview of each and a one-click import into the shared library (server/official-api.js).
//   initOfficial(ctx)  ctx: { api, toast, show, ME, openLibrary, openBuilder, refreshDecks, cardData, hoverCard, hideHover }
//   openOfficial()     the screen (#official)
import { esc, icon, pips, sym, dialog, COLOUR_NAME } from './settings.js';
import { renderCard } from './card-frame.js';

const $ = (id) => document.getElementById(id);
const WUBRG = ['W', 'U', 'B', 'R', 'G'];
const PAGE = 96;
let ctx = null;
const st = { q: '', set: '', format: 'all', colours: new Set(), sort: 'new', all: false, next: 0, decks: [], total: 0, sets: [], info: null, loading: false, seq: 0 };
const year = (d) => String(d || '').slice(0, 4);
const fmtNum = (n) => Number(n).toLocaleString();
const SALT_NOTE = 'Salt: how much players dislike facing this deck’s cards, from EDHREC’s saltiness scores (its ten saltiest cards). Mild, Spicy or Salty.';

export function initOfficial(c) {
  ctx = c;
  build();
  addEventListener('keydown', onKey);
}

function build() {
  $('official').innerHTML = `
    <header class="appbar">
      <button class="btn ghost back" id="offBack">${icon('back')}Deck library</button>
      <div class="appbar-title"><h1>Official decks</h1><span class="muted small ui" id="offCount"></span></div>
      <span class="spacer"></span>
      <button class="icon-btn gear" id="offGear" aria-label="Settings" title="Settings">${icon('gear')}</button>
    </header>
    <div class="lib-tools">
      <div class="search">${icon('search')}<input id="offSearch" class="input" placeholder="Search by deck, commander or set" spellcheck="false" aria-label="Search official decks"></div>
      <select id="offSet" class="input off-set" aria-label="Set"><option value="">Every set</option></select>
      <div class="seg" role="radiogroup" aria-label="Format">${[['all', 'All'], ['commander', 'Commander'], ['constructed', '60-card']].map(([v, l]) => `<button type="button" role="radio" data-format="${v}">${l}</button>`).join('')}</div>
      <div class="colour-filter" role="group" aria-label="Colours">${[...WUBRG, 'C'].map((c) => `<button data-colour="${c}" title="${COLOUR_NAME[c]}" aria-pressed="false">${sym(c, COLOUR_NAME[c])}</button>`).join('')}</div>
      <div class="seg" role="radiogroup" aria-label="Order">${[['new', 'Newest'], ['popular', 'Popular'], ['salt', 'Least salty'], ['name', 'A–Z']].map(([v, l]) => `<button type="button" role="radio" data-sort="${v}"${v === 'salt' ? ` title="${esc(SALT_NOTE)}"` : v === 'popular' ? ' title="Commander decks by how much their commander is played on EDHREC; 60-card decks by how much their cards are"' : ''}>${l}</button>`).join('')}</div>
      <button class="chip" id="offAll" aria-pressed="false" title="Also show Secret Lair drops, Jumpstart packs, redemption lists and other things sold as decks">Every kind</button>
      <span class="spacer"></span>
      <button class="btn ghost sm hidden" id="offClear">${icon('x')}Clear filters</button>
    </div>
    <div class="off-note" id="offNote" role="status"></div>
    <div class="lib-body" id="offBody"><div class="lib-inner"><div class="deck-grid" id="offGrid"></div><div id="offMore" class="off-more"></div></div></div>`;
  $('offBack').onclick = () => ctx.openLibrary();
  $('offGear').onclick = () => import('./settings.js').then((m) => m.openSettings());
  let t = null;
  $('offSearch').oninput = () => { clearTimeout(t); t = setTimeout(() => { st.q = $('offSearch').value.trim(); reload(); }, 250); };
  $('offSet').onchange = () => { st.set = $('offSet').value; reload(); };
  for (const b of $('official').querySelectorAll('[data-format]')) b.onclick = () => { st.format = b.dataset.format; reload(); };
  for (const b of $('official').querySelectorAll('[data-sort]')) b.onclick = () => { st.sort = b.dataset.sort; reload(); };
  for (const b of $('official').querySelectorAll('[data-colour]')) b.onclick = () => {
    const c = b.dataset.colour;
    if (st.colours.has(c)) st.colours.delete(c);
    else { if (c === 'C') st.colours.clear(); else st.colours.delete('C'); st.colours.add(c); }
    reload();
  };
  $('offAll').onclick = () => { st.all = !st.all; reload(); };
  $('offClear').onclick = () => { Object.assign(st, { q: '', set: '', format: 'all', sort: 'new', all: false }); st.colours.clear(); $('offSearch').value = ''; reload(); };
  new IntersectionObserver((es) => { nearEnd = es.at(-1).isIntersecting; if (nearEnd) loadMore(); }, { root: $('offBody'), rootMargin: '0px 0px 900px' }).observe($('offMore'));
  $('offGrid').onclick = (e) => { const b = e.target.closest('[data-file]'); if (b) openDeck(b.dataset.file); };
  $('offGrid').addEventListener('mouseover', (e) => { const el = e.target.closest('[data-card-ref]'); if (el && !el.contains(e.relatedTarget)) ctx.hoverCard?.(el, el.dataset.cardRef); });
  $('offGrid').addEventListener('mouseout', (e) => { const el = e.target.closest('[data-card-ref]'); if (el && !el.contains(e.relatedTarget)) ctx.hideHover?.(); });
}

export function openOfficial() {
  ctx.show('official');
  if (!st.decks.length) reload();
  else { renderTools(); refresh(); }
}

function query(offset, limit = PAGE) {
  const p = new URLSearchParams({ sort: st.sort, offset: String(offset), limit: String(limit) });
  if (st.q) p.set('q', st.q);
  if (st.set) p.set('set', st.set);
  if (st.format !== 'all') p.set('format', st.format);
  if (st.colours.size) p.set('colours', [...st.colours].join(''));
  if (st.all) p.set('all', '1');
  return `/api/official?${p}`;
}

// Start the list afresh (a filter or the order changed).
async function reload() {
  const seq = ++st.seq;
  st.loading = true;
  clearTimeout(pollTimer);
  renderTools();
  $('offGrid').innerHTML = `<div class="empty" style="grid-column:1/-1;padding:80px 0"><span class="spin"></span><span>Fetching the deck list…</span></div>`;
  $('offMore').innerHTML = '';
  try {
    const r = await ctx.api(query(0));
    if (seq !== st.seq) return;
    st.decks = r.decks; st.next = r.decks.length;
    took(r);
    $('offBody').scrollTop = 0;
    renderGrid();
    fillSummaries(r.decks);
  } catch (e) {
    if (seq !== st.seq) return;
    st.loading = false;
    $('offGrid').innerHTML = `<div class="empty" style="grid-column:1/-1;padding:80px 0">${icon('alert')}<span>${esc(e.message)}</span><button class="btn sm" id="offRetry">Try again</button></div>`;
    $('offRetry').onclick = () => reload();
  }
}
function took(r) {
  st.total = r.total; st.info = r;
  if (r.sets?.length) st.sets = r.sets;
  st.loading = false;
  renderTools();
  pollRating();
}

// The next page, as the end of the list comes near. `grown`: the server may have more than it last said.
let nearEnd = false;
async function loadMore({ grown = false } = {}) {
  if (st.loading || !st.info || (!grown && st.next >= st.total)) return;
  const seq = st.seq;
  st.loading = true;
  if (st.next < st.total || $('offMoreRetry')) $('offMore').innerHTML = '<span class="spin"></span>';
  try {
    const r = await ctx.api(query(st.next));
    if (seq !== st.seq) return;
    // decks can move between pages while files are still being read: never show one twice
    const have = new Set(st.decks.map((d) => d.fileName));
    const fresh = r.decks.filter((d) => !have.has(d.fileName));
    if (!st.decks.length) $('offGrid').innerHTML = '';
    st.decks.push(...fresh); st.next += r.decks.length;
    took(r);
    if (st.decks.length) { $('offGrid').insertAdjacentHTML('beforeend', fresh.map(tileHTML).join('')); watchArt(); }
    else renderGrid();
    fillSummaries(fresh);
    if (r.decks.length) requestAnimationFrame(() => { if (nearEnd) loadMore(); }); // a tall window can need several pages
  } catch (e) {
    if (seq !== st.seq) return;
    st.loading = false;
    $('offMore').innerHTML = `<span class="muted small ui">${esc(e.message)}</span><button class="btn ghost sm" id="offMoreRetry">Try again</button>`;
    $('offMoreRetry').onclick = () => loadMore({ grown: true });
  }
}

// Fetch what's already listed again, in place, once more decks have been read: some may belong in between.
async function refresh() {
  if (st.loading) return;
  const seq = st.seq;
  st.loading = true;
  try {
    const r = await ctx.api(query(0, Math.max(PAGE, st.next)));
    if (seq !== st.seq) return;
    const key = (list) => list.map((d) => `${d.fileName}${d.summary ? 1 : 0}${d.inLibrary || ''}`).join();
    const same = key(r.decks) === key(st.decks);
    st.decks = r.decks; st.next = r.decks.length;
    took(r);
    if (!same || !r.decks.length) { ctx.hideHover?.(); renderGrid(); fillSummaries(r.decks); }
  } catch {
    if (seq !== st.seq) return;
    st.loading = false; // what's on screen still stands
    pollRating();
  }
}

function renderTools() {
  for (const b of $('official').querySelectorAll('[data-format]')) { const on = b.dataset.format === st.format; b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on)); }
  for (const b of $('official').querySelectorAll('[data-sort]')) { const on = b.dataset.sort === st.sort; b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on)); }
  for (const b of $('official').querySelectorAll('[data-colour]')) { const on = st.colours.has(b.dataset.colour); b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }
  $('official').querySelector('.colour-filter').classList.toggle('any', st.colours.size > 0);
  $('offAll').classList.toggle('on', st.all); $('offAll').setAttribute('aria-pressed', String(st.all));
  const sel = $('offSet');
  const want = `<option value="">Every set</option>${st.sets.map((s) => `<option value="${esc(s.code)}">${esc(s.name)}${s.code === 'mixed' ? ` (${s.count})` : ` (${esc(s.code)}, ${year(s.date)})`}</option>`).join('')}`;
  const key = st.sets.map((s) => `${s.code}:${s.count}`).join();
  if (sel.dataset.key !== key) { sel.innerHTML = want; sel.dataset.key = key; }
  sel.value = st.set;
  const filtered = !!(st.q || st.set || st.format !== 'all' || st.colours.size || st.sort !== 'new' || st.all);
  $('offClear').classList.toggle('hidden', !filtered);
  const i = st.info;
  $('offCount').textContent = i ? `${fmtNum(i.total)} deck${i.total === 1 ? '' : 's'}` : '';
  // colours, commanders, popularity and salt come from each deck's own file: say so while the server is still reading them
  const left = i && i.partial ? i.of - i.rated : 0;
  const note = left <= 0 ? ''
    : i.rating?.running ? `<span class="spin"></span><span>Reading every deck’s cards, just this once: ${fmtNum(i.rated)} of ${fmtNum(i.of)}. More decks appear here as they’re read.</span>`
      : `${icon('info')}<span>${left === 1 ? '1 deck' : `${fmtNum(left)} decks`} couldn’t be read from MTGJSON, so ${left === 1 ? 'it' : 'they'} may be missing here. The next visit after a few minutes tries again.</span>`;
  $('offNote').innerHTML = note;
  if (!st.loading) renderEnd();
}

// Under the list: whether more decks may still turn up.
const stillReading = () => !!(st.info?.partial && st.info.rating?.running && st.info.rated < st.info.of);
function renderEnd() {
  if ($('offMoreRetry')) return;
  $('offMore').innerHTML = stillReading() && st.decks.length ? '<span class="spin"></span><span class="muted small ui">Looking through the other decks for more…</span>' : '';
}

// Where a deck is filed: the set most of its cards are from (the server's home), or "Mixed sets".
const setIcon = (code) => (code
  ? `<img class="off-seticon" src="/seticons/${encodeURIComponent(code.toLowerCase())}.svg" alt="" loading="lazy" draggable="false">`
  : `<span class="off-seticon off-mixed" aria-hidden="true">${icon('cards')}</span>`);
const homeLabel = (d) => (d.home ? d.homeName || d.home : 'Mixed sets');
const releasedNote = (d) => (d.home && d.home.toUpperCase() === d.code.toUpperCase() ? '' : `Released with ${d.setName || d.code}`);

// Tile art, only near the view and a few at a time: a browser keeps six connections to the server, and art it
// hasn't cached takes a second or more each, so a grid full of it would hold up the next page of decks.
const ART_AT_ONCE = 3;
const artDone = new Set(), artQueue = new Set(); // urls loaded; elements waiting
let artBusy = 0, artSeen = null;
const artAttr = (url) => (artDone.has(url) ? ` style="background-image:url('${url}')"` : ` data-art="${url}"`);
function watchArt() {
  artSeen ||= new IntersectionObserver((es) => {
    for (const e of es) { if (e.isIntersecting) artQueue.add(e.target); else artQueue.delete(e.target); }
    nextArt();
  }, { root: $('offBody'), rootMargin: '300px 0px' });
  for (const el of $('offGrid').querySelectorAll('[data-art]')) artSeen.observe(el); // watching twice does nothing
}
function nextArt() {
  for (const el of artQueue) {
    if (artBusy >= ART_AT_ONCE) return;
    artQueue.delete(el); artSeen.unobserve(el);
    if (!el.isConnected) continue;
    const url = el.dataset.art;
    const img = new Image();
    artBusy++;
    const end = (ok) => { artBusy--; if (ok) { artDone.add(url); el.style.backgroundImage = `url('${url}')`; } nextArt(); };
    img.onload = () => end(true); img.onerror = () => end(false);
    img.src = url;
  }
}

const tileHTML = (d) => {
  const s = d.summary;
  const key = s?.keyCard;
  const cmd = s?.commanders?.map((c) => c.name).join(' & ');
  return `<button class="deck-tile off-tile" data-file="${esc(d.fileName)}"${key ? ` data-card-ref="${esc(key)}"` : ''}>
    <span class="art"${key ? artAttr(`/art/${encodeURIComponent(key)}.jpg`) : ''}>
      <span class="tag">${d.format === 'commander' ? 'Commander' : '60-card'}</span>
      ${d.inLibrary ? `<span class="tag ok off-have" title="Already in the deck library">${icon('check')}In library</span>` : ''}
      ${s ? pips(s.colours) : '<span class="pips off-pending"><span class="spin"></span></span>'}
      ${s ? `<span class="count num">${s.cards} cards</span>` : ''}
    </span>
    <span class="info">
      <span class="nm">${esc(d.name)}</span>
      ${cmd ? `<span class="off-cmd">${esc(cmd)}</span>` : ''}
      <span class="meta">${setIcon(d.home)}<span title="${esc([homeLabel(d), releasedNote(d)].filter(Boolean).join('. '))}">${esc(homeLabel(d))} · ${year(d.releaseDate)}</span>
        ${s?.saltWord ? `<span class="off-salt ${s.saltWord.toLowerCase()}" title="${esc(SALT_NOTE)} (${s.salt})">${s.saltWord}</span>` : ''}</span>
      <span class="off-type">${esc(d.type)}</span>
    </span>
  </button>`;
};

function renderGrid() {
  if (!st.decks.length) {
    $('offGrid').innerHTML = `<div class="empty" style="grid-column:1/-1;padding:80px 0">${stillReading() ? '<span class="spin"></span><span>None found yet. Still looking through the other decks…</span>' : `${icon('library')}<span>No official decks match these filters.</span>`}</div>`;
    return;
  }
  $('offGrid').innerHTML = st.decks.map(tileHTML).join('');
  watchArt();
}

// Fill in colours, commander and salt for tiles whose deck file hasn't been read yet, a dozen at a time.
async function fillSummaries(list) {
  const seq = st.seq;
  const need = list.filter((d) => !d.summary).map((d) => d.fileName);
  for (let i = 0; i < need.length; i += 12) {
    let r;
    try { r = await ctx.api('/api/official/summaries', { method: 'POST', body: JSON.stringify({ files: need.slice(i, i + 12) }) }); } catch { return; }
    if (seq !== st.seq) return;
    for (const [f, s] of Object.entries(r.summaries)) {
      const d = st.decks.find((x) => x.fileName === f);
      if (!d) continue;
      d.summary = s || { colours: [], cards: '?', commanders: [], failed: true };
      if (s) d.format = s.format;
      if (r.homes?.[f]) Object.assign(d, r.homes[f]);
      const el = $('offGrid').querySelector(`[data-file="${CSS.escape(f)}"]`);
      if (el) el.outerHTML = tileHTML(d);
    }
    watchArt();
  }
}

// ---------------------------------------------------------------- while the server reads every deck
let pollTimer = null;
function pollRating() {
  clearTimeout(pollTimer);
  if (!st.info?.rating?.running) return;
  pollTimer = setTimeout(async () => {
    if ($('official').classList.contains('hidden')) return; // openOfficial() picks it up again
    const seq = st.seq;
    try {
      const r = await ctx.api(`/api/official/rate${st.all ? '?all=1' : ''}`);
      if (seq !== st.seq) return;
      const grew = r.rated > st.info.rated;
      Object.assign(st.info, r);
      renderTools();
      // at the top the list can change freely; further down only its end grows, until every deck is in
      if (!r.rating?.running || (grew && st.info.partial && $('offBody').scrollTop < 200)) await refresh();
      else if (grew && st.info.partial && nearEnd) await loadMore({ grown: true });
    } catch { /* try again next tick */ }
    if (seq === st.seq) pollRating();
  }, 2000);
}

// ---------------------------------------------------------------- one deck
const TYPE_ORDER = ['Creature', 'Planeswalker', 'Battle', 'Instant', 'Sorcery', 'Artifact', 'Enchantment', 'Land', 'Other'];
const PLURAL = { Creature: 'Creatures', Planeswalker: 'Planeswalkers', Battle: 'Battles', Instant: 'Instants', Sorcery: 'Sorceries', Artifact: 'Artifacts', Enchantment: 'Enchantments', Land: 'Lands', Other: 'Other' };
const typeOf = (t) => TYPE_ORDER.find((x) => String(t || '').split(' // ')[0].split('—')[0].includes(x)) || 'Other';
const MODE_NAME = { '1v1': '1v1', ffa: 'Free-for-all', commander: 'Commander' };

const lineHTML = (e, missing) => `<div class="off-line${missing.has(e.name) ? ' missing' : ''}"${e.id ? ` data-card-ref="${esc(e.id)}"` : ''}${missing.has(e.name) ? ' title="Not in the card index yet: fetched from Scryfall on import"' : ''}><span class="q num">${e.qty}</span><span class="n">${esc(e.name)}</span></div>`;
const sectionHTML = (title, es, missing) => `<section class="off-group"><h4>${esc(title)} <span class="num muted">${es.reduce((s, e) => s + e.qty, 0)}</span></h4>${es.map((e) => lineHTML(e, missing)).join('')}</section>`;
function groupHTML(list, missing) {
  const groups = {};
  for (const e of list) (groups[typeOf(e.type)] ||= []).push(e);
  return TYPE_ORDER.filter((t) => groups[t]).map((t) => sectionHTML(PLURAL[t], groups[t].sort((a, b) => (a.mv - b.mv) || a.name.localeCompare(b.name)), missing)).join('');
}

async function openDeck(fileName) {
  ctx.hideHover?.();
  const row = st.decks.find((d) => d.fileName === fileName);
  const d = dialog({ title: row?.name || 'Deck', cls: 'wide off-dlg', body: `<div class="empty" style="padding:60px 0"><span class="spin"></span><span>Fetching the list from MTGJSON…</span></div>` });
  let deck;
  try { deck = await ctx.api(`/api/official/deck/${encodeURIComponent(fileName)}`); } catch (e) {
    d.el.querySelector('.dlg-body').innerHTML = `<div class="callout"><b>Couldn’t open this deck</b><span>${esc(e.message)}</span></div>`;
    return;
  }
  if (!d.el.open) return;
  if (row) { row.summary = deck.summary; row.inLibrary = deck.inLibrary; row.home = deck.home; row.homeName = deck.homeName; }
  const s = deck.summary;
  const missing = new Set(deck.missing);
  const legal = Object.entries(deck.legal).map(([m, r]) => `<span class="tag ${r.ok ? 'ok' : 'err'}" title="${esc(r.ok ? `Legal for ${MODE_NAME[m]}` : r.error || '')}">${r.ok ? icon('check') : icon('x')}${MODE_NAME[m]}</span>`).join('');
  const facts = [
    `${setIcon(deck.home)}${esc(homeLabel(deck))}`,
    esc(deck.releaseDate || ''), esc(deck.type), `${s.cards} cards${s.sideboard ? ` + ${s.sideboard} sideboard` : ''}`,
  ].map((f) => `<span>${f}</span>`).join('');
  // a deck filed away from the release it came with says so, and where its cards are from
  const pct = (x) => `${Math.round(x.share * 100)}%`;
  const from = releasedNote(deck) && deck.cardSets?.length
    ? `<p class="off-pop">${esc(releasedNote(deck))}, but its cards come from ${deck.cardSets.slice(0, 3).map((x) => `${esc(x.name)} (${pct(x)})`).join(', ')}${deck.cardSets.length > 3 ? ' and others' : ''}.</p>`
    : '';
  const pop = s.popularity ? `<p class="off-pop">${s.commanders.length > 1 ? 'Its most played commander' : 'Its commander'} ranks <b>#${fmtNum(s.popularity)}</b> among cards on EDHREC (lower is more popular).</p>` : '';
  const salt = s.saltWord ? `<p class="off-pop"><span class="off-salt ${s.saltWord.toLowerCase()}">${s.saltWord}</span> salt (${s.salt})${s.saltiest?.length ? `: the cards people most dislike facing here are ${s.saltiest.map(esc).join(', ')}.` : '. Nothing in it is widely disliked.'}</p>` : '';
  const miss = deck.missing.length
    ? `<div class="callout off-callout"><b>${deck.missing.length} card${deck.missing.length === 1 ? ' isn’t' : 's aren’t'} in the card index yet</b><span>Importing fetches ${deck.missing.length === 1 ? 'it' : 'them'} from Scryfall first: ${deck.missing.slice(0, 8).map(esc).join(', ')}${deck.missing.length > 8 ? '…' : ''}</span></div>` : '';
  const lead = deck.commanders[0] || null;
  d.el.querySelector('.dlg-body').innerHTML = `
    <div class="off-detail">
      <div class="off-face" id="offFace">${lead?.id || s.keyCard ? '<span class="spin"></span>' : ''}</div>
      <div class="off-side">
        <div class="off-facts">${pips(s.colours)}${facts}</div>
        ${deck.commanders.length ? `<p class="off-pop">Commander${deck.commanders.length > 1 ? 's' : ''}: ${deck.commanders.map((c) => `<b${c.id ? ` data-card-ref="${esc(c.id)}"` : ''}>${esc(c.name)}</b>`).join(' & ')}</p>` : ''}
        ${from}${pop}${salt}
        <div class="off-legal">${legal}</div>
        ${miss}
        ${deck.legal && !Object.values(deck.legal).some((r) => r.ok) ? `<p class="muted small ui">Not legal for any mode as it stands${deck.missing.length ? ' (the missing cards are counted once imported)' : ''}; it can still be imported and edited.</p>` : ''}
      </div>
    </div>
    <div class="off-list">${deck.commanders.length ? sectionHTML(deck.commanders.length > 1 ? 'Commanders' : 'Commander', deck.commanders, missing) : ''}${groupHTML(deck.main, missing)}${deck.sideboard.length ? sectionHTML('Sideboard', deck.sideboard, missing) : ''}</div>`;
  const foot = document.createElement('div');
  foot.className = 'dlg-foot';
  foot.innerHTML = `<span class="muted small ui">From MTGJSON · right-click a card to read it</span><span class="spacer"></span><button class="btn" data-close>Close</button>
    ${deck.inLibrary ? `<button class="btn primary" id="offOpen">${icon('library')}Open in the library</button>` : `<button class="btn primary" id="offImport"${ctx.ME.player ? '' : ' disabled title="Spectators can only look"'}>${icon('download')}Import to library</button>`}`;
  d.el.append(foot);
  const list = d.el.querySelector('.off-list');
  list.addEventListener('mouseover', (e) => { const el = e.target.closest('[data-card-ref]'); if (el && !el.contains(e.relatedTarget)) ctx.hoverCard?.(el, el.dataset.cardRef, 'left'); });
  list.addEventListener('mouseout', (e) => { const el = e.target.closest('[data-card-ref]'); if (el && !el.contains(e.relatedTarget)) ctx.hideHover?.(); });
  list.addEventListener('scroll', () => ctx.hideHover?.());
  d.done.then(() => ctx.hideHover?.());
  const faceId = lead?.id || s.keyCard;
  if (faceId) ctx.cardData(faceId).then((c) => {
    const box = d.el.querySelector('#offFace');
    if (!box) return;
    if (!c) { box.innerHTML = ''; return; }
    const el = renderCard(c, { size: 'hover' });
    el.dataset.cardRef = c.id;
    box.replaceChildren(el);
  });
  if ($('offOpen')) $('offOpen').onclick = () => { d.close(); ctx.openBuilder(deck.inLibrary); };
  if ($('offImport')) $('offImport').onclick = () => importDeck(deck, d);
}

async function importDeck(deck, d, allowUnknown = false) {
  const b = $('offImport');
  b.disabled = true; b.innerHTML = `<span class="spin"></span>${deck.missing.length && !allowUnknown ? 'Fetching missing cards…' : 'Importing…'}`;
  try {
    const r = await ctx.api(`/api/official/deck/${encodeURIComponent(deck.fileName)}/import`, { method: 'POST', body: JSON.stringify({ allowUnknown }) });
    const legalIn = Object.entries(r.legal).filter(([, x]) => x.ok).map(([m]) => MODE_NAME[m]);
    ctx.toast(r.already ? `${r.deck.name} is already in the library` : `Added ${r.deck.name} to the library${r.added.length ? `, with ${r.added.length} new card${r.added.length === 1 ? '' : 's'}` : ''}. ${legalIn.length ? `Legal for ${legalIn.join(', ')}.` : 'Not legal for any mode yet.'}`);
    const row = st.decks.find((x) => x.fileName === deck.fileName);
    if (row) { row.inLibrary = r.deck.id; const el = $('offGrid').querySelector(`[data-file="${CSS.escape(deck.fileName)}"]`); if (el) el.outerHTML = tileHTML(row); }
    await ctx.refreshDecks?.().catch(() => {});
    b.outerHTML = `<button class="btn primary" id="offOpen">${icon('library')}Open in the library</button>`;
    $('offOpen').onclick = () => { d.close(); ctx.openBuilder(r.deck.id); };
  } catch (e) {
    if (e.status === 422 && e.data?.unknown?.length && !allowUnknown) {
      const ok = await confirmUnknown(e.data.unknown);
      if (ok) return importDeck(deck, d, true);
    } else ctx.toast(e.message, 'error');
    if (b.isConnected) { b.disabled = false; b.innerHTML = `${icon('download')}Import to library`; }
  }
}

function confirmUnknown(names) {
  const c = dialog({
    title: 'Some cards weren’t found',
    body: `<p>Scryfall doesn’t have ${names.length === 1 ? 'this card' : 'these cards'} (yet). Import the deck without ${names.length === 1 ? 'it' : 'them'}? It will be short, and you can add replacements in the deckbuilder.</p><div class="unknown-list">${names.map((n) => `<span class="chip">${esc(n)}</span>`).join('')}</div>`,
    foot: '<button class="btn" data-close>Cancel</button><button class="btn primary" data-ok>Import without them</button>',
    onOpen: (el, close) => { el.querySelector('[data-ok]').onclick = () => close(true); },
  });
  return c.done;
}

function onKey(e) {
  if ($('official').classList.contains('hidden') || document.querySelector('dialog[open]')) return;
  const inField = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName);
  if (e.key === '/' && !inField) { e.preventDefault(); $('offSearch').focus(); }
  else if (e.key === 'Escape') { if (inField) document.activeElement.blur(); else ctx.openLibrary(); }
}
