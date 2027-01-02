// The cards you own (GET /api/me/collection, server/collection-store.js): the Collection tab of the Decks page, and the
// dialog that imports them.
//   initCollection(ctx)   ctx: { api, toast, askConfirm, ME, onCollectionChanged }
//   buildCollection(pane, acts), drawCollection(), facts()   the tab (library.js), the buttons at the top of its page, and only its three numbers
//   loadCollection()      fetch it (once; it is kept up to date after that)
//   ownedMap(), ownedCount(), hasCollection(), importCards()
import { withMyArt } from './my-art.js';
import { esc, icon, dialog } from './settings.js';
import { normName } from './names.js';
import { renderCard } from './card-frame.js';
import { getDecks, hideHover, hoverCard, loadCards } from './decks.js';
import { colourPips, lightPips } from './library.js';

let ctx = null, col = { cards: [], total: 0, unique: 0 }, map = {}, loading = null;
export const ownedMap = () => map;
export const ownedCount = () => col.total;
export const hasCollection = () => col.unique > 0;
export function initCollection(c) { ctx = c; }

let loaded = false;
function take(data) {
  col = data; loaded = true;
  map = Object.fromEntries(col.cards.map((c) => [c.card, c.qty]));
}
export function loadCollection() {
  if (!ctx.ME.player) return Promise.resolve();
  return (loading ||= ctx.api('/api/me/collection').then(take, (e) => { loading = null; ctx.toast(e.message, 'error'); }));
}

const num = (n) => n.toLocaleString();
const cardsText = (n) => `${num(n)} card${n === 1 ? '' : 's'}`;
const $ = (id) => document.getElementById(id);

// ---------------------------------------------------------------- the tab
const PAGE = 64;
const SORTS = { new: ['Newest first', (a, b) => b.at - a.at], name: ['By name', () => 0], many: ['Most copies', (a, b) => b.qty - a.qty] }; // the server lists them by name
const view = { q: '', colours: new Set(), sort: 'new', list: [], shown: 0, seq: 0 };
const EDGE = { W: '#d9d4c8', U: '#3f7fb9', B: '#6b6173', R: '#c05a45', G: '#3f8a5a' };

export function buildCollection(pane, acts) {
  acts.innerHTML = `<button type="button" class="btn" id="colClear">Clear it</button><button type="button" class="btn primary" id="colImport">${icon('upload')}Import cards</button>`;
  pane.innerHTML = `<div class="col-facts" id="colFacts"></div>
    <div class="col-tools">
      <div class="search">${icon('search')}<input class="input" id="colFind" placeholder="Search your cards" spellcheck="false" autocomplete="off" aria-label="Search your cards"></div>
      ${colourPips()}<span class="spacer"></span>
      <select class="input" id="colSort" aria-label="Order">${Object.entries(SORTS).map(([k, [l]]) => `<option value="${k}">${l}</option>`).join('')}</select>
    </div>
    <div class="col-grid" id="colGrid"></div><div id="colMore"></div>`;
  $('colImport').onclick = () => importCards();
  $('colClear').onclick = clearAll;
  $('colFind').oninput = () => { view.q = normName($('colFind').value); drawGrid(); };
  $('colSort').onchange = () => { view.sort = $('colSort').value; drawGrid(); };
  for (const b of pane.querySelectorAll('[data-colour]')) b.onclick = () => {
    const c = b.dataset.colour;
    if (!view.colours.delete(c)) { if (c === 'C') view.colours.clear(); else view.colours.delete('C'); view.colours.add(c); }
    drawGrid();
  };
  $('colGrid').onclick = (e) => { const b = e.target.closest('[data-step]'); if (b) step(b.closest('[data-own]'), Number(b.dataset.step)); };
  $('colGrid').addEventListener('mouseover', (e) => { const el = e.target.closest('.mtg-card'); if (el && !el.contains(e.relatedTarget)) hoverCard(el, el.closest('[data-own]').dataset.own); });
  $('colGrid').addEventListener('mouseout', (e) => { const el = e.target.closest('.mtg-card'); if (el && !el.contains(e.relatedTarget)) hideHover(); });
  new IntersectionObserver((es) => { if (es.at(-1).isIntersecting) more(); }, { rootMargin: '0px 0px 700px' }).observe($('colMore'));
}

export function drawCollection() {
  if (!loaded) { $('colGrid').className = 'col-grid'; $('colGrid').innerHTML = '<div class="own-card skel"></div>'.repeat(16); return; }
  const has = hasCollection();
  $('colClear').hidden = !has;
  $('colPane').querySelector('.col-tools').hidden = !has;
  facts();
  if (has) return drawGrid();
  view.list = []; view.seq++;
  $('colGrid').className = '';
  $('colGrid').innerHTML = `<div class="empty lib-empty">${icon('cards')}<h3>Tell the table which cards you own</h3><p>Import the list from your collection app, and your decks show how much of them you have. The deckbuilder can then search only your cards.</p></div>`;
}
export function facts() {
  const whole = getDecks().filter((d) => d.owned && d.owned.total && d.owned.have >= d.owned.total).length;
  const fact = (n, text) => `<div><b class="num">${num(n)}</b>${text}</div>`;
  $('colFacts').innerHTML = hasCollection() ? fact(col.total, col.total === 1 ? 'card' : 'cards') + fact(col.unique, 'different ones') + fact(whole, whole === 1 ? 'deck you can build in full' : 'decks you can build in full') : '';
}
function drawGrid() {
  lightPips($('colPane'), view.colours);
  const inColours = (c) => !view.colours.size || (view.colours.has('C') ? !c.identity.length : [...view.colours].every((x) => c.identity.includes(x)));
  view.list = col.cards.filter((c) => (!view.q || normName(c.name).includes(view.q)) && inColours(c)).sort(SORTS[view.sort][1]);
  view.shown = 0; view.seq++;
  hideHover();
  $('colGrid').className = 'col-grid';
  $('colGrid').innerHTML = view.list.length ? '' : `<div class="empty lib-empty">${icon('search')}<p>You don’t own a card like that.</p></div>`;
  more();
}
let busy = false;
async function more() {
  if (busy || view.shown >= view.list.length || $('colPane').hidden) return;
  busy = true;
  const seq = view.seq, next = view.list.slice(view.shown, view.shown + PAGE);
  view.shown += next.length;
  const cards = await loadCards(next.map((c) => c.card)).catch(() => []);
  busy = false;
  if (seq !== view.seq) return more();
  $('colGrid').append(...next.map((c, i) => ownCard(c, cards[i])));
  requestAnimationFrame(() => { if ($('colMore').getBoundingClientRect().top < innerHeight + 700) more(); });
}
function ownCard(c, card) {
  const el = document.createElement('div');
  el.className = 'own-card';
  el.dataset.own = c.card;
  const edge = c.identity.length === 1 ? EDGE[c.identity[0]] : c.identity.length ? '#c9a04f' : '#8a93a0';
  el.style.setProperty('--edge', edge);
  if (card) el.append(renderCard(withMyArt(card), { size: 'hand' })); else el.innerHTML = `<div class="own-missing">${esc(c.name)}</div>`;
  el.insertAdjacentHTML('beforeend', `<span class="own-n num"></span><span class="own-step"><button type="button" data-step="-1" aria-label="One fewer ${esc(c.name)}">${icon('minus')}</button><b class="num"></b><button type="button" data-step="1" aria-label="One more ${esc(c.name)}">${icon('plus')}</button></span>`);
  count(el, c.qty);
  return el;
}
function count(el, qty) {
  el.classList.toggle('many', qty > 1); el.classList.toggle('none', !qty);
  el.querySelector('.own-n').textContent = qty === 1 ? '' : `×${num(qty)}`;
  el.querySelector('.own-step b').textContent = num(qty);
}
// One change at a time, so quick clicks on + all count. A card taken to 0 keeps its place, so a slip can be put right.
let queue = Promise.resolve();
function step(el, by) {
  const card = el.dataset.own;
  queue = queue.then(async () => {
    const qty = Math.max(0, (map[card] || 0) + by);
    take(await ctx.api('/api/me/collection', { method: 'PUT', body: JSON.stringify({ card, qty }) }));
    count(el, qty); facts();
    changedSoon();
  }).catch((err) => ctx.toast(err.message, 'error'));
}
let timer = null;
const changedSoon = () => { clearTimeout(timer); timer = setTimeout(() => ctx.onCollectionChanged?.({ counts: true }), 800); };
async function clearAll() {
  if (!(await ctx.askConfirm(`All ${cardsText(col.total)} will be removed from your collection. Your decks don’t change.`, { title: 'Clear your collection?', ok: 'Clear', danger: true }))) return;
  try { take(await ctx.api('/api/me/collection', { method: 'DELETE' })); ctx.onCollectionChanged?.(); } catch (e) { ctx.toast(e.message, 'error'); }
}

// ---------------------------------------------------------------- importing
export async function importCards() {
  if (!ctx.ME.player) return ctx.toast('Spectators have no collection', 'error');
  await loadCollection();
  let file = null, mode = 'add'; // file: { name, text } once one is chosen
  const d = dialog({
    title: 'Import cards', cls: 'col-dlg',
    body: `<label class="field"><span>Paste a list, or choose a file</span><textarea id="colText" class="input" rows="9" spellcheck="false" placeholder="4 Lightning Bolt&#10;1 Sol Ring"></textarea></label>
      <div class="col-file" id="colChosen" hidden>${icon('check')}<b id="colFileName"></b><span class="spacer"></span><button type="button" class="link-btn" id="colNoFile">Take it out</button></div>
      <label class="btn file-btn">${icon('upload')}Choose a file<input type="file" id="colFile" accept=".csv,.txt,.tsv,text/csv,text/plain"></label>
      <p class="muted">A CSV from Moxfield, Archidekt, ManaBox, Deckbox or Dragon Shield works. Basic lands always count as owned.</p>
      <div class="seg" role="radiogroup" aria-label="How to import" id="colMode"><button type="button" role="radio" data-mode="add">Add to my cards</button><button type="button" role="radio" data-mode="replace">Replace my cards</button></div>
      <div id="colMsg" aria-live="polite"></div>`,
    foot: '<button type="button" class="btn ghost" data-close>Cancel</button><button type="button" class="btn primary" id="colGo">Import</button>',
  });
  const q = (s) => d.el.querySelector(s);
  const draw = () => {
    for (const b of d.el.querySelectorAll('[data-mode]')) { const on = b.dataset.mode === mode; b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on)); }
    q('#colMode').classList.toggle('hidden', !hasCollection());
    q('#colGo').disabled = !file && !q('#colText').value.trim();
    q('#colText').parentElement.classList.toggle('hidden', !!file);
    q('#colChosen').hidden = !file;
    q('#colFileName').textContent = file?.name || '';
  };
  for (const b of d.el.querySelectorAll('[data-mode]')) b.onclick = () => { mode = b.dataset.mode; draw(); };
  q('#colNoFile').onclick = () => { file = null; q('#colFile').value = ''; q('#colMsg').innerHTML = ''; draw(); };
  q('#colText').oninput = () => { q('#colMsg').innerHTML = ''; draw(); };
  q('#colFile').onchange = async () => {
    const f = q('#colFile').files[0]; if (!f) return;
    const bytes = new Uint8Array(await f.arrayBuffer());
    const wide = bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le' : bytes[0] === 0xfe && bytes[1] === 0xff ? 'utf-16be' : 'utf-8';
    file = { name: f.name, text: new TextDecoder(wide).decode(bytes) };
    q('#colMsg').innerHTML = '';
    draw();
  };
  const go = async (allowUnknown = false) => {
    const btn = q('#colGo'); btn.disabled = true; btn.classList.add('busy');
    try {
      const r = await ctx.api('/api/me/collection', { method: 'POST', body: JSON.stringify({ text: file ? file.text : q('#colText').value, mode, allowUnknown }) });
      take(r);
      ctx.toast(`${cardsText(r.added)} ${mode === 'replace' ? 'imported' : 'added'}`, 'ok');
      d.close(true);
      return ctx.onCollectionChanged?.();
    } catch (e) {
      const un = e.data?.unknown || [];
      q('#colMsg').innerHTML = `<div class="callout"><b>${esc(e.message)}</b>${un.length ? `<div class="unknown-list">${un.map((u) => `<span class="chip">${esc(u)}</span>`).join('')}</div><div><button type="button" class="btn" id="colAnyway">Import the other ${cardsText(e.data.found)}</button></div>` : ''}</div>`;
      const any = q('#colAnyway'); if (any) { any.onclick = () => go(true); any.scrollIntoView({ block: 'nearest' }); }
      btn.disabled = false;
    }
    btn.classList.remove('busy');
  };
  q('#colGo').onclick = () => go(false);
  draw(); q('#colText').focus();
  return d.done;
}
