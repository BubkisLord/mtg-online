// Customise a deck's looks (DESIGN.md "Cosmetics"): its sleeve (the card back everyone sees on your
// hidden cards) and an art printing for each card. Looks never change play and never need the other
// players' approval again, so they save at once, without a new deck version.
//   openCustomise({ api, toast, me, deckId, cards?: [{ ref, data }], focus?: cardRef })
// cards default to the deck's own (fetched); focus opens the Card art tab on that card.
// me: /api/me (its `sleeve` is the player's default, for decks that don't choose one).
import { dialog, esc, icon } from './settings.js';
import { renderCard, renderCardBack } from './card-frame.js';
import { SLEEVES, DEFAULT_SLEEVE } from './sleeves.js';

const STYLE = { borderless: 'Borderless', fullart: 'Full art', showcase: 'Showcase', extended: 'Extended art', etched: 'Etched', retro: 'Retro frame', normal: '' };

export async function openCustomise({ api, toast, me, deckId, cards = null, focus = null }) {
  let deck;
  try { deck = await api(`/api/decks/${encodeURIComponent(deckId)}`); } catch (e) { return toast(e.message, 'error'); }
  if (!cards) {
    const refs = [...new Set([deck.commander, deck.partner, ...deck.main.map((e) => e.card), ...deck.sideboard.map((e) => e.card)].filter(Boolean))];
    const got = await api(`/api/cards?ids=${refs.map(encodeURIComponent).join(',')}`).catch(() => ({ cards: [] }));
    cards = refs.map((ref) => ({ ref, data: got.cards.find((c) => c.id === ref) }));
  }
  const looks = { sleeve: deck.cosmetics?.sleeve || null, art: { ...(deck.cosmetics?.art || {}) } };
  let mySleeve = me.sleeve || null;
  const list = cards.filter((c) => c.data && /^[0-9a-f-]{36}$/.test(c.ref)) // custom cards have no printings
    .sort((a, b) => a.data.name.localeCompare(b.data.name));
  const focused = list.some((c) => c.ref === focus);
  let tab = focused ? 'art' : 'sleeve', picked = focused ? focus : list[0]?.ref || null;
  const prints = new Map();

  const d = dialog({
    title: `Customise · ${deck.name}`, cls: 'wide customise-dlg',
    body: `<div class="cz-tabs seg" role="tablist"><button type="button" role="tab" data-tab="sleeve">${icon('cards')}Sleeve</button><button type="button" role="tab" data-tab="art">${icon('wand')}Card art</button></div><div class="cz-pane"></div>`,
    foot: `<span class="muted small ui">Looks only: changes save at once and don’t need approval again.</span><span class="spacer"></span><button class="btn primary" data-close>Done</button>`,
  });
  const el = d.el, pane = el.querySelector('.cz-pane');

  async function save() {
    try { await api(`/api/decks/${encodeURIComponent(deckId)}/cosmetics`, { method: 'PUT', body: JSON.stringify(looks) }); } catch (e) { toast(e.message, 'error'); }
  }

  function showSleeves() {
    const shown = looks.sleeve || mySleeve || DEFAULT_SLEEVE;
    const tile = (id, label, note, on) => `<button type="button" class="cz-sleeve${on ? ' on' : ''}" data-sleeve="${esc(id)}" aria-pressed="${on}"><span class="cz-back" data-back="${esc(id === 'default' ? mySleeve || DEFAULT_SLEEVE : id)}"></span><b>${esc(label)}</b><span class="muted small">${esc(note)}</span></button>`;
    pane.innerHTML = `<p class="small muted">Everyone sees your sleeve on your library and your hidden cards.</p>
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
    pane.innerHTML = `<div class="cz-art"><nav class="cz-list" aria-label="Cards">${list.map((c) => `<button type="button" data-card="${esc(c.ref)}" class="${c.ref === picked ? 'on' : ''}">${esc(c.data.name)}${looks.art[c.ref] ? `<span class="cz-dot" title="Custom art"></span>` : ''}</button>`).join('')}</nav><div class="cz-prints"><div class="loading"><span class="spin"></span></div></div></div>`;
    const box = pane.querySelector('.cz-prints');
    const card = list.find((c) => c.ref === picked);
    if (!prints.has(picked)) prints.set(picked, api(`/api/cards/${picked}/prints`).then((r) => r.prints, () => null));
    const ps = await prints.get(picked);
    if (tab !== 'art' || card.ref !== picked) return;
    if (!ps) { box.innerHTML = '<p class="muted">Couldn’t reach Scryfall for this card’s printings. Try again later.</p>'; return; }
    const chosen = looks.art[picked] || null;
    const tiles = [{ id: null, label: 'Default art', sub: '' }, ...ps.map((p) => ({ id: p.id, label: p.setName, sub: [STYLE[p.style], p.artist && `Art: ${p.artist}`, p.released?.slice(0, 4)].filter(Boolean).join(' · ') }))];
    box.innerHTML = `<p class="small muted">${ps.length} printing${ps.length === 1 ? '' : 's'} with different art.</p><div class="cz-grid prints">${tiles.map((t) => `<button type="button" class="cz-print${t.id === chosen ? ' on' : ''}" data-print="${esc(t.id || '')}" aria-pressed="${t.id === chosen}"><span class="cz-card"></span><b>${esc(t.label)}</b><span class="muted small">${esc(t.sub)}</span></button>`).join('')}</div>`;
    const btns = box.querySelectorAll('.cz-print');
    tiles.forEach((t, i) => {
      const node = renderCard(t.id ? { ...card.data, artPrint: t.id } : card.data, { size: 'hand' });
      node.style.setProperty('--w', '150px');
      btns[i].querySelector('.cz-card').append(node);
    });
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
    const p = e.target.closest('[data-print]');
    if (p) {
      if (p.dataset.print) looks.art[picked] = p.dataset.print; else delete looks.art[picked];
      for (const b of pane.querySelectorAll('.cz-print')) { const on = b === p; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }
      const dot = pane.querySelector(`[data-card="${CSS.escape(picked)}"]`);
      dot?.querySelector('.cz-dot')?.remove();
      if (looks.art[picked]) dot?.insertAdjacentHTML('beforeend', '<span class="cz-dot" title="Custom art"></span>');
      return save();
    }
  });
  show();
  return d.done;
}
