// The cards you own (GET /api/me/collection, server/collection-store.js), and the dialog that imports and edits them.
//   initCollection(ctx)   ctx: { api, toast, askConfirm, ME, onCollectionChanged }
//   loadCollection()      fetch it (once; it is kept up to date after that)
//   ownedMap(), hasCollection(), openCollection()
import { esc, icon, dialog } from './settings.js';
import { normName } from './names.js';

let ctx = null, col = { cards: [], total: 0, unique: 0 }, map = {}, loading = null;
export const ownedMap = () => map;
export const hasCollection = () => col.unique > 0;
export function initCollection(c) { ctx = c; }

function take(data) {
  col = data;
  map = Object.fromEntries(col.cards.map((c) => [c.card, c.qty]));
}
export function loadCollection() {
  if (!ctx.ME.player) return Promise.resolve();
  return (loading ||= ctx.api('/api/me/collection').then(take, (e) => { loading = null; ctx.toast(e.message, 'error'); }));
}

const ROWS = 200; // enough to scroll through; the filter finds the rest
const num = (n) => n.toLocaleString();
const cardsText = (n) => `${num(n)} card${n === 1 ? '' : 's'}`;

export async function openCollection() {
  if (!ctx.ME.player) return ctx.toast('Spectators have no collection', 'error');
  await loadCollection();
  let changed = false, file = null; // file: { name, text } once one is chosen
  const d = dialog({
    title: 'Your collection', cls: 'wide col-dlg',
    body: `<div class="seg" role="tablist"><button type="button" role="tab" data-tab="cards"></button><button type="button" role="tab" data-tab="import">Import</button></div>
      <div data-pane="cards">
        <div class="search">${icon('search')}<input class="input" id="colFind" placeholder="Find a card you own" spellcheck="false" autocomplete="off" aria-label="Find a card you own"></div>
        <div class="col-list" id="colList"></div>
      </div>
      <div data-pane="import">
        <p class="small">Choose a CSV exported from your collection app (Moxfield, Archidekt, ManaBox, Deckbox, Dragon Shield…), or paste a list like <code>4 Lightning Bolt</code>. Basic lands always count as owned.</p>
        <div class="col-file"><label class="btn">${icon('upload')}Choose a file<input type="file" id="colFile" accept=".csv,.txt,.tsv,text/csv,text/plain"></label><span class="small" id="colFileName"></span></div>
        <textarea id="colText" class="input" rows="9" spellcheck="false" aria-label="Cards you own" placeholder="4 Lightning Bolt&#10;1 Sol Ring&#10;…"></textarea>
        <div class="seg" role="radiogroup" aria-label="How to import" id="colMode"><button type="button" role="radio" data-mode="add">Add to my cards</button><button type="button" role="radio" data-mode="replace">Replace my cards</button></div>
        <div id="colMsg" aria-live="polite"></div>
      </div>`,
    foot: `<button class="btn ghost danger" id="colClear">${icon('trash')}Clear</button><span class="spacer"></span><button class="btn ghost" data-close>Close</button><button class="btn primary" id="colGo">${icon('upload')}Import</button>`,
  });
  const q = (s) => d.el.querySelector(s);
  let mode = 'add', tab = 'cards';

  const list = () => {
    const f = normName(q('#colFind').value);
    const hits = col.cards.filter((c) => normName(c.name).includes(f));
    q('#colList').innerHTML = hits.slice(0, ROWS).map((c) => `<div class="col-row" data-card="${esc(c.card)}"><span class="nm" data-card-ref="${esc(c.card)}">${esc(c.name)}</span><button class="icon-btn" data-step="-1" aria-label="One fewer ${esc(c.name)}">−</button><b class="num">${num(c.qty)}</b><button class="icon-btn" data-step="1" aria-label="One more ${esc(c.name)}">+</button></div>`).join('')
      + (hits.length > ROWS ? `<p class="muted small">${num(hits.length - ROWS)} more: type a name to find them.</p>` : '')
      || `<p class="muted small">${f ? 'You don’t own a card with that name.' : 'No cards yet.'}</p>`;
  };
  const draw = () => {
    for (const b of d.el.querySelectorAll('[data-tab]')) { const on = b.dataset.tab === tab; b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); }
    for (const p of d.el.querySelectorAll('[data-pane]')) p.classList.toggle('hidden', p.dataset.pane !== tab);
    for (const b of d.el.querySelectorAll('[data-mode]')) { const on = b.dataset.mode === mode; b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on)); }
    q('[data-tab=cards]').textContent = `Your cards (${num(col.total)})`;
    q('[data-tab=cards]').disabled = !hasCollection();
    q('#colMode').classList.toggle('hidden', !hasCollection());
    q('#colClear').classList.toggle('hidden', tab !== 'cards');
    q('#colGo').classList.toggle('hidden', tab !== 'import');
    q('#colGo').disabled = !file && !q('#colText').value.trim();
    q('#colText').classList.toggle('hidden', !!file);
    q('#colFileName').innerHTML = file ? `<b>${esc(file.name)}</b> <button class="btn ghost sm" id="colNoFile">Remove</button>` : 'or paste a list below';
    if (file) q('#colNoFile').onclick = () => { file = null; q('#colFile').value = ''; q('#colMsg').innerHTML = ''; draw(); };
  };
  const show = (t) => { tab = t; draw(); if (t === 'cards') list(); };
  for (const b of d.el.querySelectorAll('[data-tab]')) b.onclick = () => show(b.dataset.tab);
  for (const b of d.el.querySelectorAll('[data-mode]')) b.onclick = () => { mode = b.dataset.mode; draw(); };
  q('#colFind').oninput = list;
  q('#colText').oninput = () => { q('#colMsg').innerHTML = ''; draw(); };
  q('#colFile').onchange = async () => {
    const f = q('#colFile').files[0]; if (!f) return;
    const bytes = new Uint8Array(await f.arrayBuffer());
    const wide = bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le' : bytes[0] === 0xfe && bytes[1] === 0xff ? 'utf-16be' : 'utf-8';
    file = { name: f.name, text: new TextDecoder(wide).decode(bytes) };
    q('#colMsg').innerHTML = '';
    draw();
  };

  // one change at a time, so quick clicks on + all count
  let queue = Promise.resolve();
  q('#colList').onclick = (e) => {
    const b = e.target.closest('[data-step]'); if (!b) return;
    const row = b.closest('[data-card]'), n = row.querySelector('b');
    queue = queue.then(async () => {
      const qty = Math.max(0, (map[row.dataset.card] || 0) + Number(b.dataset.step));
      take(await ctx.api('/api/me/collection', { method: 'PUT', body: JSON.stringify({ card: row.dataset.card, qty }) }));
      changed = true;
      n.textContent = num(qty); // a card taken to 0 keeps its row, so a slip can be put right
      row.classList.toggle('none', !qty);
      q('[data-tab=cards]').textContent = `Your cards (${num(col.total)})`;
    }).catch((err) => ctx.toast(err.message, 'error'));
  };
  q('#colClear').onclick = async () => {
    if (!(await ctx.askConfirm(`All ${cardsText(col.total)} will be removed from your collection. Your decks don’t change.`, { title: 'Clear your collection?', ok: 'Clear', danger: true }))) return;
    try { take(await ctx.api('/api/me/collection', { method: 'DELETE' })); changed = true; show('import'); } catch (e) { ctx.toast(e.message, 'error'); }
  };
  const go = async (allowUnknown = false) => {
    const btn = q('#colGo'); btn.disabled = true; btn.classList.add('busy');
    try {
      const r = await ctx.api('/api/me/collection', { method: 'POST', body: JSON.stringify({ text: file ? file.text : q('#colText').value, mode, allowUnknown }) });
      take(r); changed = true;
      ctx.toast(`${cardsText(r.added)} ${mode === 'replace' ? 'imported' : 'added'}`, 'ok');
      file = null; q('#colFile').value = ''; q('#colText').value = ''; q('#colMsg').innerHTML = ''; mode = 'add';
      show('cards');
    } catch (e) {
      const un = e.data?.unknown || [];
      q('#colMsg').innerHTML = `<div class="callout"><b>${esc(e.message)}</b>${un.length ? `<div class="unknown-list">${un.map((u) => `<span class="chip">${esc(u)}</span>`).join('')}</div><div><button class="btn sm" id="colAnyway">Import the other ${cardsText(e.data.found)}</button></div>` : ''}</div>`;
      const any = q('#colAnyway'); if (any) any.onclick = () => go(true);
      btn.disabled = false;
    }
    btn.classList.remove('busy');
  };
  q('#colGo').onclick = () => go(false);
  show(hasCollection() ? 'cards' : 'import');
  await d.done;
  await queue;
  if (changed) ctx.onCollectionChanged?.();
}
