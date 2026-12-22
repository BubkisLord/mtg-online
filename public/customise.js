// Looks (DESIGN.md "Cosmetics"). Card art is the player's own: one printing per card, used in every
// deck they play (kept on their profile, /api/me/art). Sleeves belong to a deck, with a default per
// player. Looks never change play, so they save at once and never need approval again.
//   openCustomise({ api, toast, me, deckId, cards?, focus? })  a deck: Sleeve and Card art tabs
//   openCardArt({ api, toast, card })                          one card's art (the preview's Customise)
//   loadMyArt(api) -> { oracleId: printId }, myArt(), onArtChange(fn(card, print, all))
import { dialog, esc, icon } from './settings.js';
import { renderCard, renderCardBack } from './card-frame.js';
import { SLEEVES, DEFAULT_SLEEVE } from './sleeves.js';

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
  if (!ps) { box.innerHTML = '<p class="muted">Couldn’t reach Scryfall for this card’s printings. Try again later.</p>'; return; }
  const chosen = myArt()[card.id] || null;
  const tiles = [{ id: null, label: 'Default art', sub: '' }, ...ps.map((p) => ({ id: p.id, style: p.style, label: p.setName, sub: [STYLE[p.style], p.artist && `Art: ${p.artist}`, p.released?.slice(0, 4)].filter(Boolean).join(' · ') }))];
  box.innerHTML = `<p class="small muted">${ps.length} printing${ps.length === 1 ? '' : 's'} with different art. Your choice is used in every deck you play.</p><div class="cz-grid prints">${tiles.map((t) => `<button type="button" class="cz-print${t.id === chosen ? ' on' : ''}" data-print="${esc(t.id || '')}" aria-pressed="${t.id === chosen}"><span class="cz-card"></span><b>${esc(t.label)}</b><span class="muted small">${esc(t.sub)}</span></button>`).join('')}</div>`;
  const btns = box.querySelectorAll('.cz-print');
  tiles.forEach((t, i) => {
    const node = renderCard({ ...card, artPrint: t.id || undefined, artStyle: t.style || undefined }, { size: 'hand' });
    node.style.setProperty('--w', '150px');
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
  const d = dialog({ title: `Card art · ${card.name}`, cls: 'wide customise-dlg', body: '<div class="cz-prints solo"></div>', foot: `<span class="muted small ui">Saved at once. In a game, your copies change straight away.</span><span class="spacer"></span><button class="btn primary" data-close>Done</button>` });
  let open = true; d.done.then(() => { open = false; });
  printsGrid(d.el.querySelector('.cz-prints'), { api, toast, card: base, isLive: () => open });
  return d.done;
}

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
  let mySleeve = me.sleeve || null;
  const list = cards.filter((c) => c.data && /^[0-9a-f-]{36}$/.test(c.ref)) // custom cards have no printings
    .sort((a, b) => a.data.name.localeCompare(b.data.name));
  const focused = list.some((c) => c.ref === focus);
  let tab = focused ? 'art' : 'sleeve', picked = focused ? focus : list[0]?.ref || null;

  const d = dialog({
    title: `Customise · ${deck.name}`, cls: 'wide customise-dlg',
    body: `<div class="cz-tabs seg" role="tablist"><button type="button" role="tab" data-tab="sleeve">${icon('cards')}Sleeve</button><button type="button" role="tab" data-tab="art">${icon('wand')}Card art</button></div><div class="cz-pane"></div>`,
    foot: `<span class="muted small ui">Looks only: they save at once and don’t need approval again. Card art is yours, in every deck.</span><span class="spacer"></span><button class="btn primary" data-close>Done</button>`,
  });
  const el = d.el, pane = el.querySelector('.cz-pane');

  async function save() {
    try { await api(`/api/decks/${encodeURIComponent(deckId)}/cosmetics`, { method: 'PUT', body: JSON.stringify(looks) }); } catch (e) { toast(e.message, 'error'); }
  }

  function showSleeves() {
    const shown = looks.sleeve || mySleeve || DEFAULT_SLEEVE;
    const tile = (id, label, note, on) => `<button type="button" class="cz-sleeve${on ? ' on' : ''}" data-sleeve="${esc(id)}" aria-pressed="${on}"><span class="cz-back" data-back="${esc(id === 'default' ? mySleeve || DEFAULT_SLEEVE : id)}"></span><b>${esc(label)}</b><span class="muted small">${esc(note)}</span></button>`;
    pane.innerHTML = `<p class="small muted">Everyone sees your sleeve on your library and your hidden cards. Your playmat is in Settings.</p>
      <div class="cz-grid sleeves">${tile('default', 'My default', SLEEVES.find((s) => s.id === (mySleeve || DEFAULT_SLEEVE))?.name || '', !looks.sleeve)}${SLEEVES.map((s) => tile(s.id, s.name, s.note, looks.sleeve === s.id)).join('')}</div>
      <div class="cz-row"><button class="btn" data-default ${looks.sleeve && looks.sleeve !== mySleeve ? '' : 'disabled'}>${icon('check')}Make ${esc(SLEEVES.find((s) => s.id === shown)?.name || '')} my default for every deck</button></div>`;
    for (const b of pane.querySelectorAll('[data-back]')) {
      const back = renderCardBack('stack', { sleeve: b.dataset.back });
      back.style.setProperty('--w', '96px');
      b.replaceWith(back);
    }
  }

  async function showArt() {
    if (!list.length) { pane.innerHTML = '<p class="muted">This deck has no cards with art variations.</p>'; return; }
    const dot = (ref) => (myArt()[ref] ? '<span class="cz-dot" title="Your art"></span>' : '');
    pane.innerHTML = `<div class="cz-art"><nav class="cz-list" aria-label="Cards">${list.map((c) => `<button type="button" data-card="${esc(c.ref)}" class="${c.ref === picked ? 'on' : ''}">${esc(c.data.name)}${dot(c.ref)}</button>`).join('')}</nav><div class="cz-prints"></div></div>`;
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
    if (tab === 'sleeve') showSleeves(); else showArt();
  }

  el.addEventListener('click', async (e) => {
    const t = e.target.closest('[data-tab]'); if (t) { tab = t.dataset.tab; return show(); }
    const s = e.target.closest('[data-sleeve]');
    if (s) { looks.sleeve = s.dataset.sleeve === 'default' ? null : s.dataset.sleeve; showSleeves(); return save(); }
    if (e.target.closest('[data-default]')) {
      try { mySleeve = (await api('/api/me/sleeve', { method: 'PUT', body: JSON.stringify({ sleeve: looks.sleeve }) })).sleeve; me.sleeve = mySleeve; toast('Default sleeve saved', 'ok'); } catch (err) { toast(err.message, 'error'); }
      return showSleeves();
    }
    const c = e.target.closest('[data-card]'); if (c) { picked = c.dataset.card; return showArt(); }
  });
  show();
  return d.done;
}
