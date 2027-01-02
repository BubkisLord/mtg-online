// The deckbuilder (#builder; DESIGN.md "Deckbuilding"): cards to choose from on the left, the deck on the right.
//   initBuilder(ctx)      ctx: { api, toast, askConfirm, show, ME, ai, playDeck, openReviews, backToTavern, backLabel }
//   openBuilder(id|null)  a deck to edit; null starts a new one
//   generateDialog()      the "Generate a deck" form (generate.js); what it makes opens here, not yet saved
//   collectionChanged()   the cards I own changed
import { withMyArt } from './my-art.js';
import { APPROVAL } from './reviews.js';
import { esc, icon, sym, dialog, COLOUR_NAME } from './settings.js';
import { renderCard, symbolsHTML } from './card-frame.js';
import { alwaysOwned, ownedOf } from './owned.js';
import { loadCollection, importCards, ownedMap, ownedCount, hasCollection } from './collection.js';
import { openGenerate } from './generate.js';
import { canCommand, canPair, pairing, wantsPartner } from './partners.js';
import { copyLimit, isBasic } from './copies.js';
import { openMenu } from './deck-menu.js';
import { cardOf, loadCards, remember, refreshDecks, playerName, groupedCards, isLand, isCreature, frontCost, hoverCard, hideHover, importDialog, exportDialog, deckAct, customiseDeck } from './decks.js';
import { openLibrary } from './library.js';
import { openDeck } from './deck-page.js';
import { closeSampleHand, openSampleHand, sampleKey } from './sample-hand.js';

const $ = (id) => document.getElementById(id);
const WUBRG = ['W', 'U', 'B', 'R', 'G'];
let ctx = null;
const known = { get: (ref) => cardOf(ref), set: (ref, c) => remember(c) };
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
function pipCounts(cost = '') {
  const out = {};
  for (const m of String(cost).matchAll(/\{([^}]+)\}/g)) for (const ch of new Set(m[1].split('/'))) if (WUBRG.includes(ch)) out[ch] = (out[ch] || 0) + 1;
  return out;
}
const isOpen = () => !$('builder').classList.contains('hidden');

export function initBuilder(c) { ctx = c; buildBuilder(); addEventListener('keydown', onKey); }
export function collectionChanged() {
  if (!hasCollection()) B.ownedOnly = false;
  if (isOpen()) { renderDeckList(); search(); }
}

// ================================================================ generate
// The form (generate.js) and what comes back: an unsaved deck in the builder, with a lock on each card and Reroll,
// which keeps the locked cards and picks the rest again.
export async function generateDialog(options = null) {
  if (!ctx.ME.player) return ctx.toast('Spectators can only look', 'error');
  await loadCollection();
  openGenerate(ctx, { options, ai: ctx.ai, owned: ownedCount(), onDeck: async (o) => {
    const inPlace = !!options && isOpen();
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
  return `<div class="gen-bar"><div class="gen-acts"><button type="button" class="btn sm" data-reroll title="Pick every card without a lock again">${icon('refresh')}Reroll</button><button type="button" class="btn sm" data-regen title="Back to the form">Change</button>${g.was ? '<button type="button" class="btn sm ghost" data-genback title="Back to the cards before the last reroll">Undo</button>' : ''}</div>
    <p>Lock ${icon('lock')} the cards you want to keep.${g.theme ? ` ${g.theme.fit} of ${g.theme.of} spells fit the theme (${esc(g.theme.names.join(', '))}).` : ''}</p>${g.notes.map((n) => `<p class="warn">${esc(n)}</p>`).join('')}</div>`;
}

// ================================================================ builder
const B = { id: null, deck: null, mine: true, owner: null, dirty: false, check: null, played: null, q: '', colours: new Set(), type: null, mv: null, cmdOnly: false, ownedOnly: false, pairing: false, results: [], found: 0, gen: null, side: 'cards' };
const blankDeck = () => ({ name: 'Untitled deck', format: 'constructed', commander: null, main: [], sideboard: [], tags: [] });
const TYPES = ['Creature', 'Instant', 'Sorcery', 'Enchantment', 'Land'], MORE_TYPES = ['Artifact', 'Planeswalker', 'Battle'];
const SYNTAX = [['lightning', 'the name has the word'], ['t:elf', 'the type line has it'], ['c:rg', 'at least these colours (c:c for none)'], ['mv<=3', 'mana value (=, <, > work too)'], ['o:"draw a card"', 'the rules text has it'], ['k:flying', 'a keyword'], ['pow>=4', 'power (tou for toughness)'], ['r:mythic', 'rarity'], ['is:custom', 'our own cards'], ['-t:legendary', 'a minus turns any of them round']];

function buildBuilder() {
  const typeChip = (t) => `<button type="button" class="chip" data-t="${t}" aria-pressed="false">${t}</button>`;
  $('builder').innerHTML = `
    <header class="ownbar b-bar">
      <button type="button" class="icon-btn" id="bBack" aria-label="Back" title="Back (Esc)">${icon('back')}</button>
      <label class="deck-name"><span id="bNameIs" aria-hidden="true"></span><input id="bName" maxlength="60" spellcheck="false" autocomplete="off" aria-label="Deck name"></label>
      <button type="button" class="icon-btn" id="bRename" aria-label="Rename the deck" title="Rename">${icon('edit')}</button>
      <select id="bFormat" class="input" aria-label="Format"><option value="constructed">60-card</option><option value="commander">Commander</option></select>
      <span id="bOwner" class="tag brass hidden"></span>
      <button type="button" class="btn sm hidden" id="bReview"></button>
      <span class="spacer"></span>
      <span class="b-saved hidden" id="bSaved" role="status">${icon('check')}Saved</span>
      <button type="button" class="btn" id="bSave"></button>
      <button type="button" class="btn not-phone" id="bSample">Sample hand</button>
      <button type="button" class="btn not-phone" id="bLooks">Customise</button>
      <button type="button" class="icon-btn" id="bMore" aria-label="More" title="More" aria-haspopup="menu" aria-expanded="false">${icon('dots')}</button>
      <button type="button" class="btn primary" id="bPlay">Play it</button>
    </header>
    <div class="b-body">
      <main class="b-search" aria-label="Cards to choose from">
        <div class="b-query">
          <div class="search">${icon('search')}<input id="bq" class="input" placeholder="Search every card" spellcheck="false" autocomplete="off" aria-label="Search cards"></div>
          <div class="b-filters"><button type="button" class="btn" id="bFilters" aria-expanded="false" aria-controls="bMoreFilters">Filters<b class="num"></b></button></div>
        </div>
        <div class="b-chips" id="bChips">
          <div class="colour-pips" role="group" aria-label="Colour identity">${[...WUBRG, 'C'].map((c) => `<button type="button" data-c="${c}" title="${COLOUR_NAME[c]}" aria-pressed="false">${sym(c, COLOUR_NAME[c])}</button>`).join('')}</div>
          <div class="b-types" role="group" aria-label="Card type">${TYPES.map(typeChip).join('')}</div>
          <span class="spacer"></span>
          <button type="button" class="chip" data-owned aria-pressed="false">${icon('check')}Cards I own</button>
          <div class="popover b-more" id="bMoreFilters" hidden>
            <h3>Type</h3><div class="b-row" role="group" aria-label="More card types">${MORE_TYPES.map(typeChip).join('')}</div>
            <h3>Mana value</h3><div class="b-row" role="group" aria-label="Mana value">${['0', '1', '2', '3', '4', '5', '6+'].map((v) => `<button type="button" class="chip" data-mv="${v}" aria-pressed="false">${v}</button>`).join('')}</div>
            <div class="cmd-only"><h3>Commander</h3><div class="b-row"><button type="button" class="chip" data-cmd aria-pressed="false">${icon('crown')}Can lead the deck</button></div></div>
            <h3>Or type it in the search</h3><div class="syntax">${SYNTAX.map(([c, t]) => `<button type="button" data-ex="${esc(c)}">${esc(c)}</button><span>${esc(t)}</span>`).join('')}</div>
            <div class="b-row end"><button type="button" class="link-btn" data-clear>Clear every filter</button></div>
          </div>
        </div>
        <div class="b-note"><span id="bFound"></span><span id="bOrder">Most played first</span></div>
        <div class="b-results" id="bResults"></div>
      </main>
      <button type="button" class="b-sheet" id="bSheet" aria-expanded="false" aria-controls="bSide"></button>
      <aside class="b-side" id="bSide" aria-label="The deck">
        <div class="b-count" id="bCount"></div>
        <div class="b-curve" id="bCurve"></div>
        <div class="b-scroll" id="bList"></div>
        <div class="b-scroll" id="bStats" hidden></div>
        <div class="b-foot"><span id="bFootIcon"></span><p id="bLegal"></p><button type="button" class="link-btn" id="bChecks">Checks</button></div>
      </aside>
    </div>`;
  $('bReview').onclick = () => ctx.openReviews(B.id);
  $('bBack').onclick = () => leaveBuilder(goBack);
  const named = () => { $('bNameIs').textContent = $('bName').value || ' '; };
  $('bName').oninput = () => { B.deck.name = $('bName').value; named(); markDirty(); };
  $('bName').onkeydown = (e) => { if (e.key === 'Enter') $('bName').blur(); };
  $('bRename').onclick = () => { $('bName').focus(); $('bName').select(); };
  $('bFormat').onchange = () => {
    B.deck.format = $('bFormat').value;
    if (B.deck.format !== 'commander' && B.deck.commander) { for (const r of [B.deck.partner, B.deck.commander].filter(Boolean)) B.deck.main.unshift({ card: r, qty: 1, name: known.get(r)?.name }); B.deck.commander = null; B.deck.partner = null; }
    if (B.deck.format !== 'commander') B.cmdOnly = false;
    markDirty(); renderBuilderChrome(); renderDeckList(); search();
  };
  $('bSample').onclick = () => openSampleHand(ctx, B.deck);
  $('bLooks').onclick = looks;
  $('bMore').onclick = () => openMenu($('bMore'), [
    { id: 'sample', label: 'Sample hand', icon: 'cards', phone: true }, { id: 'format', label: B.deck.format === 'commander' ? 'Make it a 60-card deck' : 'Make it a Commander deck', icon: 'swap', phone: true }, B.mine && B.id && { id: 'looks', label: 'Customise', icon: 'wand', phone: true },
    B.id && { id: 'page', label: 'See its page', icon: 'library' },
    { id: 'import', label: 'Import a list', icon: 'upload' }, { id: 'export', label: 'Export', icon: 'download' }, { id: 'new', label: 'Start a new deck', icon: 'plus' },
    B.mine && B.id && { id: 'delete', label: 'Delete', icon: 'trash', danger: true },
  ].filter((x) => x && (!x.phone || getComputedStyle($('bSample')).display === 'none')), { label: 'This deck', icon, onPick: (id) => ({
    sample: () => openSampleHand(ctx, B.deck), looks,
    format: () => { $('bFormat').value = B.deck.format === 'commander' ? 'constructed' : 'commander'; $('bFormat').onchange(); },
    page: () => leaveBuilder(() => openDeck(B.id)),
    import: () => importDialog({ into: { format: B.deck.format, unsaved: () => B.dirty, take: replaceList }, onDeck: imported }),
    export: () => exportDialog(B.deck),
    new: () => leaveBuilder(() => openBuilder(null)),
    delete: async () => { if (await deckAct('delete', { id: B.id, name: B.deck.name })) { B.dirty = false; openLibrary(); } },
  })[id]() });
  $('bSave').onclick = save;
  $('bPlay').onclick = async () => { if ((B.dirty || !B.id) && !(await save())) return; B.dirty = false; ctx.playDeck(B.id); };
  $('bFilters').onclick = (e) => { e.stopPropagation(); moreFilters($('bMoreFilters').hidden); };
  let t;
  $('bq').oninput = () => { clearTimeout(t); t = setTimeout(search, 220); };
  $('bq').onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); clearTimeout(t); search(); } }; // searches now; only a click adds a card
  const on = (attr, fn) => { for (const b of $('bChips').querySelectorAll(`[data-${attr}]`)) b.onclick = () => { fn(b.dataset[attr]); search(); }; };
  on('c', (c) => { if (!B.colours.delete(c)) B.colours.add(c); });
  on('t', (x) => { B.type = B.type === x ? null : x; });
  on('mv', (x) => { B.mv = B.mv === x ? null : x; });
  on('cmd', () => { B.cmdOnly = !B.cmdOnly; });
  on('ex', (x) => { $('bq').value = x; });
  on('clear', clearFilters);
  $('bChips').querySelector('[data-owned]').onclick = () => { if (!hasCollection()) return importCards(); B.ownedOnly = !B.ownedOnly; search(); }; // nothing imported yet: that comes first
  $('bChecks').onclick = () => { B.side = B.side === 'cards' ? 'checks' : 'cards'; showSide(); };
  $('bSheet').onclick = () => sheet(!$('bSide').classList.contains('open'));
}
function clearFilters() { B.colours.clear(); B.type = null; B.mv = null; B.cmdOnly = false; B.ownedOnly = false; $('bq').value = ''; }
const looks = async () => {
  if (B.dirty && !(await ctx.askConfirm('Save your changes first?', { ok: 'Save' }))) return;
  if (B.dirty && !(await save())) return;
  if (B.id && B.mine) customiseDeck(B.id, B.deck);
};
const imported = (deck, whole) => { B.dirty = false; if (whole) openDeck(deck.id); else openBuilder(deck.id); };

function moreFilters(show) {
  const pop = $('bMoreFilters');
  if (pop.hidden === !show) return;
  pop.hidden = !show;
  $('bFilters').setAttribute('aria-expanded', String(show));
  if (show) setTimeout(() => document.addEventListener('click', function off(e) { if (pop.hidden || !pop.contains(e.target)) { document.removeEventListener('click', off); if (!$('bFilters').contains(e.target)) moreFilters(false); } }), 0);
}
// The deck's side shows its cards, or what there is to check about it. On a phone it is a sheet over the search.
function showSide() {
  const checks = B.side === 'checks';
  $('bList').hidden = checks; $('bStats').hidden = !checks;
  $('bChecks').textContent = checks ? 'Cards' : 'Checks';
}
function sheet(open) {
  $('bSide').classList.toggle('open', open);
  $('bSheet').setAttribute('aria-expanded', String(open));
  drawSheet();
}

// Where Back goes: the screen the builder was opened from.
const BACK = { waiting: () => ctx.backToTavern(), lobby: () => ctx.show('lobby'), deck: () => (B.id ? openDeck(B.id) : openLibrary()), decks: () => openLibrary(), reviews: () => ctx.openReviews(B.id), editor: () => ctx.openEditor() };
const goBack = () => BACK[B.from || 'decks']();
// add: a card to put in it once it's open (the card editor's "Add to a deck")
export async function openBuilder(id, { add: extra = null } = {}) {
  hideHover();
  closeSampleHand();
  const from = Object.keys(BACK).find((x) => !$(x).classList.contains('hidden'));
  if (from || !B.from) B.from = from || 'decks';
  Object.assign(B, { id: null, deck: blankDeck(), mine: !!ctx.ME.player, owner: ctx.ME.player?.id || null, dirty: false, check: null, version: null, played: null, gen: null, approval: null, requested: [], side: 'cards', pairing: false });
  ctx.show('builder');
  if (id) {
    try {
      const d = await ctx.api(`/api/decks/${encodeURIComponent(id)}`);
      Object.assign(B, { id: d.id, mine: !!d.mine, owner: d.owner, version: d.version, check: d.check, played: d.played || null, approval: d.approval, requested: d.requested || [] });
      B.deck = { name: d.name, format: d.format, commander: d.commander, partner: d.partner, main: d.main.map((e) => ({ ...e })), sideboard: d.sideboard.map((e) => ({ ...e })), tags: d.tags || [] };
    } catch (e) { ctx.toast(e.message, 'error'); return openLibrary(); }
  }
  renderBuilderChrome(); showSide(); sheet(false);
  $('bList').innerHTML = '<div class="loading"><span class="spin"></span></div>';
  await Promise.all([loadCollection(), loadCards([...B.deck.main.map((e) => e.card), ...B.deck.sideboard.map((e) => e.card), B.deck.commander, B.deck.partner, extra].filter(Boolean))]);
  if (extra && cardOf(extra)) add(cardOf(extra));
  renderDeckList();
  search();
  if (!id && matchMedia('(hover: hover)').matches) setTimeout(() => $('bq').focus(), 50);
}

function renderBuilderChrome() {
  const d = B.deck, theirs = B.id && !B.mine;
  if (document.activeElement !== $('bName')) { $('bName').value = d.name; $('bNameIs').textContent = d.name; }
  $('bFormat').value = d.format;
  $('bOwner').classList.toggle('hidden', !theirs);
  $('bOwner').textContent = theirs ? (B.owner === 'library' || !B.owner ? 'Ready to play' : `${playerName(B.owner)}’s deck`) : '';
  $('bOwner').title = 'You can change it here, then keep your version as a copy in your decks';
  const review = B.mine && B.id && B.approval;
  $('bReview').classList.toggle('hidden', !review);
  if (review) { $('bReview').textContent = B.approval.status === 'draft' ? 'Send for review' : APPROVAL[B.approval.status][0]; $('bReview').title = 'Custom cards need your friends’ approval before a normal game'; $('bReview').disabled = B.dirty; }
  const saved = B.mine && B.id && !B.dirty;
  $('bSaved').classList.toggle('hidden', !saved);
  $('bSave').classList.toggle('hidden', !!saved || !ctx.ME.player);
  $('bSave').textContent = theirs ? 'Copy to my decks' : 'Save';
  $('bPlay').classList.toggle('hidden', !ctx.ME.player);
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
      foot: `<button type="button" class="btn ghost" data-close>Keep editing</button><span class="spacer"></span><button type="button" class="btn danger" data-discard>Discard</button><button type="button" class="btn primary" data-save>${copy ? 'Copy and leave' : 'Save and leave'}</button>`,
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
  press($('bChips').querySelector('[data-cmd]'), B.cmdOnly);
  press($('bChips').querySelector('[data-owned]'), B.ownedOnly);
  const on = B.colours.size + !!B.type + !!B.mv + B.cmdOnly + B.ownedOnly;
  $('bFilters').querySelector('b').textContent = on || '';
  const q = buildQuery() || '-t:basic'; // nothing asked for yet: the cards decks run the most
  const box = $('bResults'), seq = ++searchSeq;
  let res;
  try { res = await ctx.api(`/api/cards?q=${encodeURIComponent(q)}&limit=90&sort=played${B.ownedOnly ? '&owned=1' : ''}`); } catch (e) {
    if (seq !== searchSeq) return;
    B.results = []; $('bFound').textContent = '';
    box.innerHTML = `<div class="oops"><b>${icon('alert')}The search didn’t work</b><span>${esc(e.message)}</span><button type="button" class="btn" data-again>${icon('refresh')}Try again</button></div>`;
    box.querySelector('[data-again]').onclick = search;
    return;
  }
  if (seq !== searchSeq) return;
  B.results = res.cards.map(remember);
  if (pairingUp()) B.results = B.results.filter((c) => canPair(known.get(B.deck.commander), c));
  B.found = pairingUp() ? B.results.length : res.found;
  const touch = !matchMedia('(hover: hover)').matches;
  $('bFound').textContent = B.results.length ? `${B.found === 1 ? '1 card' : `${B.found.toLocaleString()} cards`}${B.found > B.results.length ? `, the first ${B.results.length} here` : ''}. ${touch ? 'Tap to add one, hold to read it.' : 'Click to add one, right-click to read it.'}` : '';
  $('bOrder').hidden = !B.results.length;
  if (!B.results.length) {
    box.innerHTML = !res.count ? `<div class="empty">${icon('cards')}<p>The cards aren’t here yet: the host needs to fetch them first.</p></div>`
      : `<div class="empty">${icon('search')}<p>${B.ownedOnly ? 'You own no card like that.' : 'No card is like that.'}</p><div class="acts"><button type="button" class="btn" data-again>Clear the search</button></div></div>`;
    const b = box.querySelector('[data-again]'); if (b) b.onclick = () => { clearFilters(); search(); };
    return;
  }
  renderResults();
  box.scrollTop = 0;
}

function renderResults() {
  const box = $('bResults');
  if (!B.results.length) return;
  const d = B.deck, counts = new Map(d.main.map((e) => [e.card, e.qty])), side = new Map(d.sideboard.map((e) => [e.card, e.qty]));
  const lead = known.get(d.commander), isCmd = d.format === 'commander';
  const frag = document.createDocumentFragment();
  for (const c of B.results) {
    const wrap = document.createElement('div'), n = counts.get(c.id) || 0, sb = side.get(c.id) || 0, leads = c.id === d.commander || c.id === d.partner;
    wrap.className = `result${n || sb || leads ? ' in' : ''}`;
    wrap.dataset.ref = c.id;
    wrap.append(renderCard(withMyArt(c), { size: 'hand' }));
    const nm = esc(c.name), said = leads ? 'Your commander' : [n && `${n} in deck`, sb && `${sb} in sideboard`].filter(Boolean).join(', ');
    const own = alwaysOwned(c) ? 0 : ownedMap()[c.id];
    const act = (attr, label, text) => `<button type="button" data-${attr} aria-label="${label}" title="${label}">${text}</button>`;
    wrap.insertAdjacentHTML('beforeend', `${said ? `<span class="in-deck">${said}</span>` : ''}${own ? `<span class="own-n num">Own ${own}</span>` : ''}<div class="r-acts">${n ? act('less', `Take one ${nm} out`, icon('minus')) : ''}${act('add', `Add ${nm} to the deck`, icon('plus'))}${
      isCmd ? (lead && !d.partner && canPair(lead, c) ? act('partner', `Make ${nm} the second commander`, `${icon('crown')}Partner`) : canCommand(c) && !leads ? act('cmd', `Make ${nm} the commander`, `${icon('crown')}Commander`) : '') : act('side', `Add ${nm} to the sideboard`, 'Sideboard')}</div>`);
    wrap.onclick = (e) => {
      hideHover();
      const b = e.target.closest('button')?.dataset || {};
      if ('cmd' in b) setCommander(c); else if ('partner' in b) setPartner(c); else if ('side' in b) add(c, 1, 'side'); else if ('less' in b) change(c.id, -1); else add(c);
    };
    wrap.onmouseenter = () => hoverCard(wrap, c.id);
    wrap.onmouseleave = hideHover;
    frag.append(wrap);
  }
  const top = box.scrollTop;
  box.replaceChildren(frag);
  box.scrollTop = top;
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
const sizeOf = (d) => d.main.reduce((s, e) => s + e.qty, 0) + (d.commander ? 1 : 0) + (d.partner ? 1 : 0);
const wholeOf = (d) => (d.format === 'commander' ? 100 : 60);
function renderDeckList(flash = null, flashZone = 'main') {
  const d = B.deck, box = $('bList'), keepScroll = box.scrollTop;
  const total = sizeOf(d), whole = wholeOf(d), cmdFmt = d.format === 'commander';
  const sideN = d.sideboard.reduce((s, e) => s + e.qty, 0);
  const pill = total < whole ? `${whole - total} to go` : cmdFmt && total > whole ? `${total - whole} too many` : '';
  $('bCount').innerHTML = `<b class="num">${total}</b><span>of ${whole} cards</span>${pill ? `<i class="chip on${total > whole ? ' bad' : ''}">${pill}</i>` : ''}`;
  $('bCount').title = cmdFmt ? 'A Commander deck has exactly 100 cards, its commander included' : 'A deck has at least 60 cards';
  drawSheet();
  const short = new Map(hasCollection() ? ownedOf(d, ownedMap(), (r) => known.get(r)).missing.map((m) => [m.card, m.qty]) : []);
  const locks = B.gen?.locks;
  const line = (e, zone) => {
    const c = known.get(e.card), nm = esc(c?.name || e.name || e.card), have = ownedMap()[e.card] || 0;
    return `<div class="card-line" data-line="${esc(e.card)}" data-zone="${zone}">
      <span class="qty"><button type="button" data-dec aria-label="One fewer ${nm}">${icon('minus')}</button><b>${e.qty}</b><button type="button" data-inc aria-label="One more ${nm}">${icon('plus')}</button></span>
      <span class="nm${c ? '' : ' unknown'}" data-card-ref="${esc(e.card)}"${c ? '' : ' title="Not in the card index"'}>${nm}</span>
      ${short.has(e.card) ? `<small class="short" title="This deck needs ${short.get(e.card)} more">own ${have}</small>` : ''}<span class="cost">${c ? symbolsHTML(frontCost(c)) : ''}</span>
      ${locks && zone === 'main' && !isBasic(c) ? `<button type="button" class="swap lock${locks.has(e.card) ? ' on' : ''}" data-lock aria-pressed="${locks.has(e.card)}" title="${locks.has(e.card) ? 'Kept when you reroll' : 'Keep this when you reroll'}" aria-label="Keep ${nm} when you reroll">${icon('lock')}</button>` : ''}
      ${(cmdFmt || locks) && zone === 'main' ? '' : `<button type="button" class="swap" data-swap title="${zone === 'side' ? 'Move one to the deck' : 'Move one to the sideboard'}" aria-label="${zone === 'side' ? `Move one ${nm} to the deck` : `Move one ${nm} to the sideboard`}">${icon('swap')}</button>`}
    </div>`;
  };
  const group = (title, n, body, extra = '') => `<section class="type-group"><h3>${title}${extra}<span class="num">${n}</span></h3>${body}</section>`;
  const leadLine = (ref, attr) => `<div class="cmd-slot" data-card-ref="${esc(ref)}"><span class="thumb" style="background-image:url('/art/${encodeURIComponent(ref)}.jpg')"></span><span class="nm">${esc(known.get(ref)?.name || ref)}</span><button type="button" class="icon-btn" data-${attr} title="Move it back to the deck" aria-label="Move ${esc(known.get(ref)?.name || ref)} back to the deck">${icon('x')}</button></div>`;
  let cmd = '';
  if (cmdFmt) {
    const c = known.get(d.commander);
    cmd = group(d.partner ? 'Commanders' : 'Commander', d.partner ? 2 : d.commander ? 1 : 0, d.commander ? leadLine(d.commander, 'uncmd') + (d.partner ? leadLine(d.partner, 'unpartner') : c && wantsPartner(c) ? `<button type="button" class="link-btn" data-findpair aria-pressed="${B.pairing}">${B.pairing ? 'Showing cards that can join it' : 'Find a second commander'}</button>` : '')
      : `<p class="side-empty">None yet. <button type="button" class="link-btn" data-findlead>Show the cards that can lead a deck</button></p>`);
  }
  const body = groupedCards(d.main).map((g) => group(g.title, g.list.reduce((s, e) => s + e.qty, 0), g.list.map((e) => line(e, 'main')).join(''))).join('');
  const side = sideN ? group('Sideboard', sideN, groupedCards(d.sideboard).flatMap((g) => g.list).map((e) => line(e, 'side')).join(''), sideN > 15 && !cmdFmt ? '<span class="tag err" title="A sideboard holds up to 15 cards">Over 15</span>' : '') : '';
  box.classList.toggle('gen', !!B.gen);
  box.innerHTML = genBar() + cmd + (body ? '' : `<div class="empty">${icon('cards')}<p>Nothing in it yet. ${matchMedia('(hover: hover)').matches ? 'Click' : 'Tap'} a card to put it in.</p></div>`) + body + side;
  box.scrollTop = keepScroll;
  for (const l of box.querySelectorAll('[data-line]')) {
    const ref = l.dataset.line, zone = l.dataset.zone;
    l.querySelector('[data-inc]').onclick = () => change(ref, +1, zone);
    l.querySelector('[data-dec]').onclick = () => change(ref, -1, zone);
    const lk = l.querySelector('[data-lock]'); if (lk) lk.onclick = () => { if (!locks.delete(ref)) locks.add(ref); renderDeckList(); };
    const sw = l.querySelector('[data-swap]'); if (sw) sw.onclick = () => swapZone(ref, zone);
  }
  for (const n of box.querySelectorAll('[data-card-ref]')) { n.onmouseenter = () => hoverCard(n, n.dataset.cardRef, 'left'); n.onmouseleave = hideHover; }
  const on = (attr, fn) => { const b = box.querySelector(`[data-${attr}]`); if (b) b.onclick = fn; };
  const back = (ref) => d.main.push({ card: ref, qty: 1, name: known.get(ref)?.name });
  const moved = () => { markDirty(); renderDeckList(); search(); };
  on('reroll', reroll); on('regen', () => generateDialog(B.gen.options)); on('genback', genBack);
  on('findpair', () => { B.pairing = !B.pairing; renderDeckList(); search(); });
  on('findlead', () => { B.cmdOnly = true; sheet(false); search(); });
  on('unpartner', () => { back(d.partner); d.partner = null; moved(); });
  on('uncmd', () => { back(d.commander); d.commander = d.partner || null; d.partner = null; moved(); }); // the second takes its place
  if (flash) { const el = box.querySelector(`[data-line="${CSS.escape(flash)}"][data-zone="${flashZone}"]`); if (el) { if (!box.hidden) el.scrollIntoView({ block: 'nearest' }); el.animate?.([{ background: 'rgba(200,163,90,.25)' }, { background: 'transparent' }], { duration: 700 }); } }
  renderStats();
}
function drawSheet() {
  const open = $('bSide').classList.contains('open'), n = sizeOf(B.deck), whole = wholeOf(B.deck);
  $('bSheet').innerHTML = open ? 'Back to the cards' : `<b class="num">${n}</b> of ${whole} cards<span>See the deck</span>`;
}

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
  const curve = Array.from({ length: 7 }, () => ({ cre: 0, other: 0 }));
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
    const cre = isCreature(c);
    if (cre) creatures += e.qty; else spells += e.qty;
    const mv = Math.min(6, Math.max(0, Math.round(c.mv || 0)));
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
  for (const e of B.check?.errors || []) notes.push(['err', e.replace(/^1v1 decks/, '60-card decks')]);
  for (const w of B.check?.warnings || []) notes.push(['warn', w]);
  if (total >= (cmd ? 50 : 30) && mvN) {
    const rec = cmd ? Math.min(40, Math.max(33, Math.round(31 + 2 * avg))) : Math.min(27, Math.max(19, Math.round(15.5 + 3.2 * avg)));
    const scaled = Math.round(lands * target / Math.max(total, 1));
    if (scaled < rec - 2) notes.push(['warn', `${lands} lands is light for this curve (about ${rec} suggested for an average mana value of ${avg.toFixed(1)})`]);
    else if (scaled > rec + 3) notes.push(['warn', `${lands} lands is a lot for this curve (about ${rec} suggested)`]);
    for (const col of WUBRG) if (cardsBy[col] && lands >= 5 && !sources[col]) notes.push(['warn', `No ${COLOUR_NAME[col].toLowerCase()} sources for ${cardsBy[col]} ${COLOUR_NAME[col].toLowerCase()} card${cardsBy[col] === 1 ? '' : 's'}`]);
    for (const col of WUBRG) if (cardsBy[col] >= 6 && sources[col] && sources[col] < (cmd ? 12 : 8)) notes.push(['warn', `Only ${sources[col]} ${COLOUR_NAME[col].toLowerCase()} sources for ${cardsBy[col]} ${COLOUR_NAME[col].toLowerCase()} cards`]);
  }
  if (!notes.length && B.check?.ok) notes.push(['ok', `Legal for ${cmd ? 'Commander' : '1v1 and free-for-all'}`]);
  // the curve, over the list: gold bars, one for each mana value from 1 (a nought only when the deck has one)
  const bars = curve.map((x, mv) => ({ mv, n: x.cre + x.other, ...x })).filter((x) => x.mv || x.n);
  $('bCurve').innerHTML = bars.map((x) => `<div title="${plural(x.n, 'card')} at ${x.mv === 6 ? '6 or more' : x.mv} mana${x.n ? `: ${plural(x.cre, 'creature')}, ${x.other} other` : ''}"><b class="num">${x.n || ''}</b><i style="height:${Math.max(x.n ? 4 : 2, Math.round((x.n / max) * 64))}px"${x.n ? '' : ' class="none"'}></i><span>${x.mv === 6 ? '6+' : x.mv}</span></div>`).join('');
  // the foot: does it play by itself, and is it allowed
  const hands = [...byHand.values()].reduce((a, x) => a + x.qty, 0), bad = B.check ? B.check.errors.length : 0;
  $('bFootIcon').innerHTML = icon(bad ? 'alert' : 'check');
  $('bFootIcon').className = bad ? 'bad' : 'ok';
  $('bLegal').innerHTML = !total ? 'The checks start with the first card.' : `${hands ? `${plural(hands, 'card')} ${hands === 1 ? 'is' : 'are'} played by hand.` : 'Every card plays by itself.'} ${!B.check ? 'Checking the rest…' : bad ? (bad === 1 ? esc(notes.find(([k]) => k === 'err')[1]) : `${bad} things to put right.`) : 'Nothing illegal.'}`;

  const colours = WUBRG.filter((c) => cardsBy[c]);
  const sec = (title, body) => `<section class="stats-sec"><h3>${title}</h3>${body}</section>`;
  const checks = sec('Checks', notes.length ? `<ul class="notes">${notes.map(([k, t]) => `<li class="${k}">${icon(k === 'ok' ? 'check' : 'alert')}<span>${esc(t)}</span></li>`).join('')}</ul>` : '<p>Checking…</p>');
  const open = (sel, key) => $('bStats').querySelector(sel)?.addEventListener('toggle', (ev) => { B[key] = ev.target.open; });
  $('bStats').innerHTML = !total ? checks : `${checks}
    ${sec('Cards', fact('Creatures', creatures) + fact('Spells', spells) + fact('Lands', lands) + fact('Average mana value', avg.toFixed(1)))}
    ${colours.length ? sec('Colours', colours.map((c) => `<div class="fact">${sym(c, COLOUR_NAME[c])}<span>${plural(cardsBy[c] || 0, 'card')}</span><b class="num">${plural(sources[c] || 0, 'land')}</b></div>`).join('')) : ''}
    ${sec('Plays by itself', `<p>${hands ? `${total - hands} of ${total} cards do. The rest you play by hand.` : 'Every card does.'}</p>${byHandList(byHand)}`)}
    ${collectionSection()}
    ${playedSection()}`;
  open('.by-hand:not(.missing)', 'byHandOpen'); open('.missing', 'missingOpen');
  const copy = $('bStats').querySelector('[data-copy-missing]');
  if (copy) copy.onclick = () => ctx.copyText(copy.dataset.copyMissing, 'List copied');
  if (!B.check) scheduleCheck();
}
const fact = (label, value) => `<div class="fact"><span>${label}</span><b class="num">${value}</b></div>`;

// How much of the deck you own, and what is missing (nothing until you've imported a collection).
function collectionSection() {
  if (!hasCollection()) return '';
  const o = ownedOf(B.deck, ownedMap(), (r) => known.get(r));
  const n = o.missing.reduce((s, m) => s + m.qty, 0);
  return `<section class="stats-sec"><h3>Your collection</h3>
      <p>You own <b>${o.have} of ${o.total}</b> cards${o.sideTotal ? `, and ${o.sideHave} of ${o.sideTotal} in the sideboard` : ''}.</p>${n ? `<details class="by-hand missing"${B.missingOpen ? ' open' : ''}><summary>${n} missing</summary><ul class="by-hand-list">${o.missing.map((m) => `<li><span class="q num">${m.qty}</span><span class="nm">${esc(m.name)}</span></li>`).join('')}</ul><button type="button" class="btn sm" data-copy-missing="${esc(o.missing.map((m) => `${m.qty} ${m.name}`).join('\n'))}">${icon('copy')}Copy this list</button></details>` : ''}</section>`;
}

// How this deck has done at the table (server/deck-plays-store.js). Bots' games are counted apart. Its page says more.
function playedSection() {
  const p = B.played || {};
  if (!B.id || (!p.plays && !p.botPlays)) return '';
  return `<section class="stats-sec"><h3>At the table</h3><p>${!p.plays ? 'Only bots have played it.' : p.finished ? `Won ${p.wins} of ${plural(p.finished, 'finished game')}.` : `Played ${plural(p.plays, 'time')}, none finished.`}</p></section>`;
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

// ---------------------------------------------------------------- keyboard
function onKey(e) {
  if (!isOpen() || document.querySelector('dialog[open], .menu')) return;
  const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName);
  if (document.querySelector('.sample')) return sampleKey(e);
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); if (B.dirty || !B.id || !B.mine) save(); return; }
  if (e.key === '/' && !typing) { e.preventDefault(); $('bq').focus(); $('bq').select(); return; }
  if (e.key !== 'Escape') return;
  if (!$('bMoreFilters').hidden) return moreFilters(false);
  if (typing) document.activeElement.blur(); else if ($('bSide').classList.contains('open')) sheet(false); else leaveBuilder(goBack);
}
addEventListener('beforeunload', (e) => { if (B.dirty && isOpen()) { e.preventDefault(); e.returnValue = ''; } });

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
