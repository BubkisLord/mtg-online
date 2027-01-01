// Looks (DESIGN.md "Cosmetics"). Card art is the player's own: one printing per card, used in every
// deck they play (kept on their profile, /api/me/art). Card backs (back-editor.js) belong to a deck, with a default per
// player. Looks never change play, so they save at once and never need approval again.
//   openCustomise({ api, toast, me, deckId, cards?, focus? })  a deck: Card art and Sleeves
//   openCardArt({ api, toast, card })                          one card's art (the preview's More menu)
//   loadMyArt(api) -> { oracleId: printId }, myArt(), onArtChange(fn(card, print, all))
import { dialog, esc, icon } from './settings.js';
import { renderCard } from './card-frame.js';
import { backEditor } from './back-editor.js';

let mine = null; // my art choices, once loaded
const listeners = new Set();
export const myArt = () => mine || {};
export async function loadMyArt(api) { if (!mine) mine = (await api('/api/me/art').catch(() => ({ art: {} }))).art || {}; return mine; }
export function onArtChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }
async function setArt(api, toast, card, print) {
  try {
    mine = (await api('/api/me/art', { method: 'PUT', body: JSON.stringify({ card, print }) })).art || {};
    for (const fn of listeners) fn(card, print, mine);
  } catch (e) { toast(e.message, 'error'); }
}
const printCache = new Map();
const printsFor = (api, ref) => { if (!printCache.has(ref)) printCache.set(ref, api(`/api/cards/${ref}/prints`).then((r) => r.prints, () => { printCache.delete(ref); return null; })); return printCache.get(ref); };

// The printings of one card as a grid of tiles; clicking one makes it my art for that card.
async function printsGrid(box, { api, toast, card, isLive, onPicked }) {
  box.innerHTML = '<div class="loading"><span class="spin"></span></div>';
  const ps = await printsFor(api, card.id);
  if (!isLive()) return;
  if (!ps) { box.innerHTML = '<div class="empty"><p>This card’s printings couldn’t be fetched. Try again later.</p></div>'; return; }
  const chosen = myArt()[card.id] || null;
  const tiles = [{ id: null, label: 'As it comes' }, ...ps.map((p) => ({ id: p.id, style: p.style, label: [p.setName, STYLE[p.style] || p.released?.slice(0, 4)].filter(Boolean).join(', '), title: p.artist ? `Art by ${p.artist}` : '' }))];
  box.innerHTML = `<div class="h2row"><h2>${esc(card.name)}</h2><span class="spacer"></span><span>${ps.length} printing${ps.length === 1 ? '' : 's'}</span></div><div class="cz-grid prints">${tiles.map((t) => `<button type="button" class="cz-print${t.id === chosen ? ' on' : ''}" aria-pressed="${t.id === chosen}" title="${esc(t.title || '')}"><span class="cz-card"></span><b>${esc(t.label)}</b></button>`).join('')}</div>`;
  const btns = box.querySelectorAll('.cz-print');
  tiles.forEach((t, i) => {
    const node = renderCard({ ...card, artPrint: t.id || undefined, artStyle: t.style || undefined }, { size: 'hand' });
    btns[i].querySelector('.cz-card').append(node);
    btns[i].onclick = async () => {
      for (const b of btns) { const on = b === btns[i]; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }
      await setArt(api, toast, card.id, t.id);
      onPicked?.();
    };
  });
}

export async function openCardArt({ api, toast, card }) {
  await loadMyArt(api);
  const base = { ...card }; delete base.artPrint;
  const d = dialog({ title: 'Card art', cls: 'wide customise-dlg', body: '<div class="cz-prints solo"></div>', foot: FOOT });
  let open = true; d.done.then(() => { open = false; });
  printsGrid(d.el.querySelector('.cz-prints'), { api, toast, card: base, isLive: () => open });
  return d.done;
}

const FOOT = '<span>Saved at once. Looks never need approval.</span><span class="spacer"></span><button type="button" class="btn primary" data-close>Done</button>';
const STYLE = { borderless: 'Borderless', fullart: 'Full art', showcase: 'Showcase', extended: 'Extended art', etched: 'Etched', retro: 'Retro frame', normal: '' };

export async function openCustomise({ api, toast, me, deckId, cards = null, focus = null }) {
  let deck;
  try { deck = await api(`/api/decks/${encodeURIComponent(deckId)}`); } catch (e) { return toast(e.message, 'error'); }
  if (!cards) {
    const refs = [...new Set([deck.commander, deck.partner, ...deck.main.map((e) => e.card), ...deck.sideboard.map((e) => e.card)].filter(Boolean))];
    const got = await api(`/api/cards?ids=${refs.map(encodeURIComponent).join(',')}`).catch(() => ({ cards: [] }));
    cards = refs.map((ref) => ({ ref, data: got.cards.find((c) => c.id === ref) }));
  }
  const looks = { sleeve: deck.cosmetics?.sleeve || null };
  await loadMyArt(api);
  const list = cards.filter((c) => c.data && /^[0-9a-f-]{36}$/.test(c.ref)) // custom cards have no printings
    .sort((a, b) => a.data.name.localeCompare(b.data.name));
  const focused = list.some((c) => c.ref === focus);
  let tab = list.length ? 'art' : 'sleeve', picked = focused ? focus : list[0]?.ref || null;

  const d = dialog({
    title: `Customise ${deck.name}`, cls: 'wide customise-dlg',
    body: '<div class="cz-tabs seg" role="tablist"><button type="button" role="tab" data-tab="art">Card art</button><button type="button" role="tab" data-tab="sleeve">Sleeves</button></div><div class="cz-pane"></div>',
    foot: FOOT,
  });
  const el = d.el, pane = el.querySelector('.cz-pane');

  async function save() {
    try { await api(`/api/decks/${encodeURIComponent(deckId)}/cosmetics`, { method: 'PUT', body: JSON.stringify(looks) }); } catch (e) { toast(e.message, 'error'); }
  }

  // Saved a moment after the last change: a slider makes many
  let timer = null;
  const saveSoon = () => { clearTimeout(timer); timer = setTimeout(() => { timer = null; save(); }, 400); };
  let editor = null;
  function showBack() { editor = backEditor(pane, { api, toast, me, cards, sleeve: looks.sleeve, onChange: (s) => { looks.sleeve = s; saveSoon(); } }); }

  async function showArt() {
    if (!list.length) { pane.innerHTML = '<div class="empty"><p>None of these cards has other art to pick from.</p></div>'; return; }
    const dot = (ref) => (myArt()[ref] ? '<span class="cz-dot" title="Your art"></span>' : '');
    if (!pane.querySelector('.cz-list')) {
      pane.innerHTML = `<div class="cz-art"><nav class="cz-list" aria-label="Cards">${list.map((c) => `<button type="button" data-card="${esc(c.ref)}"><img src="/art/${encodeURIComponent(c.ref)}.jpg" alt="" loading="lazy"><span>${esc(c.data.name)}</span>${dot(c.ref)}</button>`).join('')}</nav><div class="cz-prints"></div></div>`;
      pane.querySelector(`[data-card="${CSS.escape(picked)}"]`)?.scrollIntoView({ block: 'nearest' });
    }
    // another card: the list stays as it is, scrolled where it was; only the printings beside it are new
    for (const b of pane.querySelectorAll('.cz-list [data-card]')) b.classList.toggle('on', b.dataset.card === picked);
    pane.querySelector('.cz-prints').replaceWith(Object.assign(document.createElement('div'), { className: 'cz-prints' }));
    const card = list.find((c) => c.ref === picked);
    const now = picked;
    printsGrid(pane.querySelector('.cz-prints'), { api, toast, card: card.data, isLive: () => tab === 'art' && picked === now && el.open, onPicked: () => {
      const b = pane.querySelector(`[data-card="${CSS.escape(now)}"]`);
      b?.querySelector('.cz-dot')?.remove();
      b?.insertAdjacentHTML('beforeend', dot(now));
    } });
  }

  function show() {
    for (const b of el.querySelectorAll('[data-tab]')) { const on = b.dataset.tab === tab; b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); }
    editor?.stop(); editor = null;
    if (tab === 'sleeve') showBack(); else showArt();
  }

  el.addEventListener('click', async (e) => {
    const t = e.target.closest('[data-tab]'); if (t) { tab = t.dataset.tab; return show(); }
    const c = e.target.closest('[data-card]'); if (c) { picked = c.dataset.card; return showArt(); }
  });
  show();
  return d.done.then((r) => { editor?.stop(); if (timer) { clearTimeout(timer); save(); } return r; });
}
