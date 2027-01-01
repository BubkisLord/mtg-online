// The official deck browser: every preconstructed deck MTGJSON lists (Commander precons, theme decks,
// Challenger decks, starter kits…), searchable by name, commander, set, format and colours, with a
// preview of each and a one-click import into the shared library (server/official-api.js).
//   buildOfficial(tools, pane, ctx)  the Official tab of the Decks page (library.js): its filters and its list
//                                    ctx: { api, toast, show, ME, openDeck }
//   showOfficial()                   the tab was opened
import { esc, icon, pips, dialog } from './settings.js';
import { renderCard } from './card-frame.js';
import { cardData, hideHover, hoverCard, refreshDecks } from './decks.js';
import { chipRow, colourPips, lightPips, tileHTML } from './library.js';

const $ = (id) => document.getElementById(id);
const PAGE = 96;
let ctx = null;
const st = { q: '', set: '', format: 'all', colours: new Set(), sort: 'new', all: false, next: 0, decks: [], total: 0, sets: [], info: null, loading: false, seq: 0 };
const year = (d) => String(d || '').slice(0, 4);
const fmtNum = (n) => Number(n).toLocaleString();
const SALT_NOTE = 'Salt: how much players dislike facing this deck’s cards, from EDHREC’s saltiness scores (its ten saltiest cards). Mild, Spicy or Salty.';

const isOpen = () => !$('decks').classList.contains('hidden') && !$('offPane').hidden;

export function buildOfficial(tools, pane, c) {
  ctx = c;
  tools.innerHTML = `${colourPips()}
    <select id="offSet" class="input" aria-label="Set"><option value="">Every set</option></select>
    <div class="search">${icon('search')}<input id="offSearch" class="input" placeholder="Search decks" title="A deck, a commander or a set" spellcheck="false" autocomplete="off" aria-label="Search official decks"></div>`;
  const chip = (attr, v, label, title) => `<button type="button" class="chip" data-${attr}="${v}"${title ? ` title="${esc(title)}"` : ''}>${label}</button>`;
  pane.innerHTML = `${chipRow(`${chip('format', 'all', 'All')}${chip('format', 'commander', 'Commander')}${chip('format', 'constructed', '60-card')}${chip('kinds', '', 'Every kind', 'Also show Secret Lair drops, Jumpstart packs, redemption lists and other things sold as decks')}`,
    `${chip('sort', 'new', 'Newest')}${chip('sort', 'popular', 'Popular')}${chip('sort', 'salt', 'Mildest', SALT_NOTE)}`)}
    <div class="off-note" id="offNote" role="status"></div>
    <div class="deck-grid" id="offGrid"></div><div id="offMore" class="off-more"></div>`;
  let t = null;
  $('offSearch').oninput = () => { clearTimeout(t); t = setTimeout(() => { st.q = $('offSearch').value.trim(); reload(); }, 250); };
  $('offSet').onchange = () => { st.set = $('offSet').value; reload(); };
  for (const b of pane.querySelectorAll('[data-format]')) b.onclick = () => { st.format = b.dataset.format; reload(); };
  for (const b of pane.querySelectorAll('[data-sort]')) b.onclick = () => { st.sort = b.dataset.sort; reload(); };
  pane.querySelector('[data-kinds]').onclick = () => { st.all = !st.all; reload(); };
  for (const b of tools.querySelectorAll('[data-colour]')) b.onclick = () => {
    const c = b.dataset.colour;
    if (st.colours.has(c)) st.colours.delete(c);
    else { if (c === 'C') st.colours.clear(); else st.colours.delete('C'); st.colours.add(c); }
    reload();
  };
  new IntersectionObserver((es) => { nearEnd = es.at(-1).isIntersecting; if (nearEnd) loadMore(); }, { rootMargin: '0px 0px 900px' }).observe($('offMore'));
  $('offGrid').onclick = (e) => {
    if (e.target.closest('[data-unfilter]')) { Object.assign(st, { q: '', set: '', format: 'all', all: false }); st.colours.clear(); $('offSearch').value = ''; return reload(); }
    const b = e.target.closest('[data-file]'); if (b) openOfficial(b.dataset.file);
  };
}

export function showOfficial() {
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
  $('offGrid').innerHTML = `${'<div class="deck-tile skel"></div>'.repeat(15)}`;
  $('offMore').innerHTML = '';
  try {
    const r = await ctx.api(query(0));
    if (seq !== st.seq) return;
    st.decks = r.decks; st.next = r.decks.length;
    took(r);
    if (isOpen()) scrollTo(0, 0);
    renderGrid();
    fillSummaries(r.decks);
  } catch (e) {
    if (seq !== st.seq) return;
    st.loading = false;
    $('offGrid').innerHTML = `<div class="oops"><b>${icon('alert')}The decks couldn’t be fetched</b><span>${esc(e.message)}</span><button type="button" class="btn" id="offRetry">${icon('refresh')}Try again</button></div>`;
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
    if (st.decks.length) { $('offGrid').insertAdjacentHTML('beforeend', fresh.map(tile).join('')); watchArt(); }
    else renderGrid();
    fillSummaries(fresh);
    if (r.decks.length) requestAnimationFrame(() => { if (nearEnd) loadMore(); }); // a tall window can need several pages
  } catch (e) {
    if (seq !== st.seq) return;
    st.loading = false;
    $('offMore').innerHTML = `<span class="muted">${esc(e.message)}</span><button class="btn ghost sm" id="offMoreRetry">${icon('refresh')}Try again</button>`;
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
    if (!same || !r.decks.length) { hideHover(); renderGrid(); fillSummaries(r.decks); }
  } catch {
    if (seq !== st.seq) return;
    st.loading = false; // what's on screen still stands
    pollRating();
  }
}

function renderTools() {
  const press = (b, on) => { b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); };
  for (const b of $('offPane').querySelectorAll('[data-format]')) press(b, b.dataset.format === st.format);
  for (const b of $('offPane').querySelectorAll('[data-sort]')) press(b, b.dataset.sort === st.sort);
  press($('offPane').querySelector('[data-kinds]'), st.all);
  lightPips($('offTools'), st.colours);
  const sel = $('offSet');
  const want = `<option value="">Every set</option>${st.sets.map((s) => `<option value="${esc(s.code)}">${esc(s.name)}${s.code === 'mixed' ? ` (${s.count})` : ` (${esc(s.code)}, ${year(s.date)})`}</option>`).join('')}`;
  const key = st.sets.map((s) => `${s.code}:${s.count}`).join();
  if (sel.dataset.key !== key) { sel.innerHTML = want; sel.dataset.key = key; }
  sel.value = st.set;
  const i = st.info;
  $('offSearch').placeholder = i ? `${fmtNum(i.total)} deck${i.total === 1 ? '' : 's'}` : 'Search decks';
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
  $('offMore').innerHTML = stillReading() && st.decks.length ? '<span class="spin"></span><span class="muted">Looking through the other decks for more…</span>' : '';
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
  }, { rootMargin: '300px 0px' });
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

const tile = (d) => {
  const s = d.summary, key = s?.keyCard;
  const line = [s ? `${s.cards} cards` : d.format === 'commander' ? 'Commander' : '60-card', s?.saltWord?.toLowerCase()].filter(Boolean).join(', ');
  const title = [d.name, s?.commanders?.map((c) => c.name).join(' & '), d.type, [homeLabel(d), year(d.releaseDate)].filter(Boolean).join(', '), releasedNote(d)].filter(Boolean).join('. ');
  return tileHTML({ attrs: `data-file="${esc(d.fileName)}"`, art: key, picture: key ? artAttr(`/art/${encodeURIComponent(key)}.jpg`) : ' ', tag: d.inLibrary ? 'Added' : '', name: d.name, colours: s?.colours || [], line, title });
};

function renderGrid() {
  if (!st.decks.length) {
    $('offGrid').innerHTML = `<div class="empty lib-empty">${stillReading() ? '<span class="spin"></span><p>None found yet. Still looking through the other decks…</p>' : `${icon('library')}<p>No official decks match these filters.</p><div class="acts"><button type="button" class="btn" data-unfilter>Show all decks</button></div>`}</div>`;
    return;
  }
  $('offGrid').innerHTML = st.decks.map(tile).join('');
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
      if (el) el.outerHTML = tile(d);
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
    if (!isOpen()) return; // showOfficial() picks it up again
    const seq = st.seq;
    try {
      const r = await ctx.api(`/api/official/rate${st.all ? '?all=1' : ''}`);
      if (seq !== st.seq) return;
      const grew = r.rated > st.info.rated;
      Object.assign(st.info, r);
      renderTools();
      // at the top the list can change freely; further down only its end grows, until every deck is in
      if (!r.rating?.running || (grew && st.info.partial && scrollY < 200)) await refresh();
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

async function openOfficial(fileName) {
  hideHover();
  const row = st.decks.find((d) => d.fileName === fileName);
  const d = dialog({ title: row?.name || 'Deck', cls: 'wide off-dlg', body: `<div class="empty"><span class="spin"></span><span>Fetching the list…</span></div>` });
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
    deck.releaseDate ? esc(new Date(`${deck.releaseDate}T12:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })) : '', esc(deck.type), `${s.cards} cards${s.sideboard ? ` and ${s.sideboard} in the sideboard` : ''}`,
  ].map((f) => `<span>${f}</span>`).join('');
  // a deck filed away from the release it came with says so, and where its cards are from
  const pct = (x) => `${Math.round(x.share * 100)}%`;
  const from = releasedNote(deck) && deck.cardSets?.length
    ? `<p class="off-pop">${esc(releasedNote(deck))}, but its cards come from ${deck.cardSets.slice(0, 3).map((x) => `${esc(x.name)} (${pct(x)})`).join(', ')}${deck.cardSets.length > 3 ? ' and others' : ''}.</p>`
    : '';
  const pop = s.popularity ? `<p class="off-pop">${s.commanders.length > 1 ? 'Its most played commander' : 'Its commander'} ranks <b>#${fmtNum(s.popularity)}</b> among cards on EDHREC (lower is more popular).</p>` : '';
  const salt = s.saltWord ? `<p class="off-pop"><span class="off-salt ${s.saltWord.toLowerCase()}">${s.saltWord}</span> salt (${s.salt})${s.saltiest?.length ? `: the cards people most dislike facing here are ${s.saltiest.map(esc).join(', ')}.` : '. Nothing in it is widely disliked.'}</p>` : '';
  const miss = deck.missing.length
    ? `<div class="callout off-callout"><b>${deck.missing.length} card${deck.missing.length === 1 ? ' isn’t' : 's aren’t'} in the card index yet</b><span>Adding the deck fetches ${deck.missing.length === 1 ? 'it' : 'them'} from Scryfall first: ${deck.missing.slice(0, 8).map(esc).join(', ')}${deck.missing.length > 8 ? '…' : ''}</span></div>` : '';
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
        ${deck.legal && !Object.values(deck.legal).some((r) => r.ok) ? `<p class="muted small ui">Not legal for any mode as it stands${deck.missing.length ? ' (the missing cards are counted once it is added)' : ''}; you can still add it and change it.</p>` : ''}
      </div>
    </div>
    <div class="off-list">${deck.commanders.length ? sectionHTML(deck.commanders.length > 1 ? 'Commanders' : 'Commander', deck.commanders, missing) : ''}${groupHTML(deck.main, missing)}${deck.sideboard.length ? sectionHTML('Sideboard', deck.sideboard, missing) : ''}</div>`;
  const foot = document.createElement('div');
  foot.className = 'dlg-foot';
  foot.innerHTML = `<span class="muted">${matchMedia('(hover: hover)').matches ? 'Right-click' : 'Hold'} a card to read it</span><span class="spacer"></span>${deck.inLibrary ? `<button class="btn primary" id="offOpen">Open the deck</button>` : `<button class="btn primary" id="offImport"${ctx.ME.player ? '' : ' disabled title="Spectators can only look"'}>Add the deck</button>`}`;
  d.el.append(foot);
  const list = d.el.querySelector('.off-list');
  list.addEventListener('mouseover', (e) => { const el = e.target.closest('[data-card-ref]'); if (el && !el.contains(e.relatedTarget)) hoverCard(el, el.dataset.cardRef, 'left'); });
  list.addEventListener('mouseout', (e) => { const el = e.target.closest('[data-card-ref]'); if (el && !el.contains(e.relatedTarget)) hideHover(); });
  list.addEventListener('scroll', () => hideHover());
  d.done.then(() => hideHover());
  const faceId = lead?.id || s.keyCard;
  if (faceId) cardData(faceId).then((c) => {
    const box = d.el.querySelector('#offFace');
    if (!box) return;
    if (!c) { box.innerHTML = ''; return; }
    const el = renderCard(c, { size: 'hover' });
    el.dataset.cardRef = c.id;
    box.replaceChildren(el);
  });
  if ($('offOpen')) $('offOpen').onclick = () => { d.close(); ctx.openDeck(deck.inLibrary); };
  if ($('offImport')) $('offImport').onclick = () => importDeck(deck, d);
}

async function importDeck(deck, d, allowUnknown = false) {
  const b = $('offImport');
  b.disabled = true; b.innerHTML = `<span class="spin"></span>${deck.missing.length && !allowUnknown ? 'Fetching missing cards…' : 'Adding it…'}`;
  try {
    const r = await ctx.api(`/api/official/deck/${encodeURIComponent(deck.fileName)}/import`, { method: 'POST', body: JSON.stringify({ allowUnknown }) });
    const legalIn = Object.entries(r.legal).filter(([, x]) => x.ok).map(([m]) => MODE_NAME[m]);
    ctx.toast(r.already ? `${r.deck.name} was already added` : `Added ${r.deck.name}, under Ready to play${r.added.length ? `, with ${r.added.length} new card${r.added.length === 1 ? '' : 's'}` : ''}. ${legalIn.length ? `Legal for ${legalIn.join(', ')}.` : 'Not legal for any mode yet.'}`);
    const row = st.decks.find((x) => x.fileName === deck.fileName);
    if (row) { row.inLibrary = r.deck.id; const el = $('offGrid').querySelector(`[data-file="${CSS.escape(deck.fileName)}"]`); if (el) el.outerHTML = tile(row); }
    await refreshDecks().catch(() => {});
    b.outerHTML = `<button class="btn primary" id="offOpen">Open the deck</button>`;
    $('offOpen').onclick = () => { d.close(); ctx.openDeck(r.deck.id); };
  } catch (e) {
    if (e.status === 422 && e.data?.unknown?.length && !allowUnknown) {
      const ok = await confirmUnknown(e.data.unknown);
      if (ok) return importDeck(deck, d, true);
    } else ctx.toast(e.message, 'error');
    if (b.isConnected) { b.disabled = false; b.innerHTML = 'Add the deck'; }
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
