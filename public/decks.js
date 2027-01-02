// What every screen with decks in it shares: the deck list, card data, the big card under the pointer, importing and
// exporting a list, and what can be done with a deck. The screens: library.js (Decks), deck-page.js (one deck), builder.js.
//   initDecks(ctx)        ctx: { api, toast, askConfirm, ME, getPreview, onDecksChanged, onCollectionChanged }
//   refreshDecks()        reload the deck list (GET /api/decks: summaries with identity, key card, legality)
//   getDecks(), cardData(ref), loadCards(refs), cardOf(ref), deckThumb(deck), groupOf(deck), GROUP_ORDER, groupedCards(list, of), sortedCards(list, of, { sort, q })
//   importDialog({ into, onDeck }), exportDialog(deck), deckMenu(button, deck), deckAct(act, deck), customiseDeck(id, deck)
import { withMyArt, myPrint, onArtChange } from './my-art.js';
import { raise } from './top-layer.js';
import { esc, icon, dialog } from './settings.js';
import { renderCard } from './card-frame.js';
import { initCollection } from './collection.js';
import { deckActions, openMenu } from './deck-menu.js';
import { normName } from './names.js';

let ctx = null;
let decks = [];
export const getDecks = () => decks;
// Shelves (server/decks/shelves.js picks each deck's shelf; this is the fallback for an older server).
export const FRIENDS = 'Friends’ decks';
export const GROUP_ORDER = ['Your decks', FRIENDS, 'Baselines', 'Middle-earth', 'Built Commander decks', 'Built 60-card decks', 'Commander precons', '60-card precons', 'Universes Beyond'];
export function groupOf(d) {
  if (d.mine) return 'Your decks';
  if (d.shelf) return d.shelf;
  if (d.tags?.includes('baseline')) return 'Baselines';
  if (d.tags?.includes('precon') || d.owner === 'library' || !d.owner) return d.format === 'commander' ? 'Commander precons' : '60-card precons';
  return FRIENDS;
}
const thumbArt = (d) => { const mine = d.owner && d.owner === ctx?.ME.player?.id && myPrint(d.keyCard); return mine ? `/art/p/${d.keyCard}/${mine}.jpg` : `/art/${encodeURIComponent(d.keyCard)}.jpg`; };
export const deckThumb = (d, cls = 'thumb') => `<span class="${cls}"${d.keyCard ? ` style="background-image:url('${thumbArt(d)}')"` : ''}></span>`;
export const playerName = (id) => ctx.ME.players?.find((p) => p.id === id)?.name || id;

export function initDecks(c) {
  ctx = c;
  initCollection(c);
  // new art for a card: wherever it lies on these screens, without drawing them again
  onArtChange(async (id) => {
    const card = withMyArt(await cardData(id));
    if (!card) return;
    for (const was of document.querySelectorAll(`:is(.deck-pic, .deck-lead, .own-card, .result) > .mtg-card[data-card="${CSS.escape(id)}"]`)) {
      const now = renderCard(card, { size: was.dataset.size, eager: true });
      if (was.dataset.cardRef) now.dataset.cardRef = was.dataset.cardRef;
      was.replaceWith(now);
    }
    ctx.onDecksChanged?.(); // the decks' pictures
  });
}

export async function refreshDecks() {
  decks = await ctx.api('/api/decks');
  ctx.onDecksChanged?.();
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
export const cardOf = (ref) => known.get(ref);
// After an edit in the card editor: custom cards ("set/card") are fetched again when next needed.
export function forgetCustom() { for (const m of [cache, known]) for (const k of m.keys()) if (k.includes('/')) m.delete(k); }
export async function loadCards(refs) {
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
export const remember = (c) => { if (c?.id) { known.set(c.id, c); if (!cache.has(c.id)) cache.set(c.id, Promise.resolve(c)); } return c; };

// ---------------------------------------------------------------- a list in groups: creatures, spells, lands
const frontType = (c) => (c?.type || '').split(' // ')[0];
export const isLand = (c) => /\bLand\b/.test(frontType(c));
export const isCreature = (c) => !isLand(c) && /\bCreature\b/.test(frontType(c));
export const frontCost = (c) => (c.cost ?? c.faces?.[0]?.cost ?? '').split(' // ')[0];
// -> [{ title, list }], the empty ones left out, each by mana value and then name. of(ref) -> the card.
export function groupedCards(list, of = cardOf) {
  const kind = (e) => { const c = of(e.card); return isLand(c) ? 'Lands' : isCreature(c) ? 'Creatures' : 'Spells'; };
  const name = (e) => of(e.card)?.name || e.name || e.card;
  const sorted = list.slice().sort((a, b) => (of(a.card)?.mv ?? 99) - (of(b.card)?.mv ?? 99) || name(a).localeCompare(name(b)));
  return ['Creatures', 'Spells', 'Lands'].map((title) => ({ title, list: sorted.filter((e) => kind(e) === title) })).filter((g) => g.list.length);
}

// A deck's cards on its page: the same, sorted by `sort` and with only what `q` finds (its words in the name, the type or the rules text).
export const CARD_SORTS = { type: 'By type', cost: 'By mana cost', colour: 'By colour', name: 'By name' };
const TYPES = [['Creature', 'Creatures'], ['Planeswalker', 'Planeswalkers'], ['Instant', 'Instants'], ['Sorcery', 'Sorceries'], ['Artifact', 'Artifacts'], ['Enchantment', 'Enchantments'], ['Battle', 'Battles']];
const COLOUR_NAMES = { W: 'White', U: 'Blue', B: 'Black', R: 'Red', G: 'Green' };
const PARTS = {
  type: [(c) => (isLand(c) ? 'Lands' : TYPES.find(([t]) => frontType(c).includes(t))?.[1] || 'Others'), () => [...TYPES.map(([, t]) => t), 'Others', 'Lands']],
  cost: [(c) => (isLand(c) ? 'Lands' : `${c?.mv ?? 0} mana`), (have) => [...have.filter((t) => t !== 'Lands').sort((a, b) => parseFloat(a) - parseFloat(b)), 'Lands']],
  colour: [(c) => { const k = c?.colors || []; return isLand(c) ? 'Lands' : k.length > 1 ? 'More than one colour' : COLOUR_NAMES[k[0]] || 'Colourless'; }, () => [...Object.values(COLOUR_NAMES), 'More than one colour', 'Colourless', 'Lands']],
  name: [() => '', () => ['']],
};
// -> [{ title, list }]; by name it is one list without a title
export function sortedCards(list, of = cardOf, { sort = 'type', q = '' } = {}) {
  const words = normName(q).split(' ').filter(Boolean), name = (e) => of(e.card)?.name || e.name || e.card;
  const text = (e) => { const c = of(e.card); return normName([name(e), c?.type, c?.text, ...(c?.faces || []).flatMap((f) => [f.name, f.type, f.text])].filter(Boolean).join(' ')); };
  const found = list.filter((e) => { if (!words.length) return true; const t = text(e); return words.every((w) => t.includes(w)); });
  found.sort((a, b) => (sort === 'name' ? 0 : (of(a.card)?.mv ?? 99) - (of(b.card)?.mv ?? 99)) || name(a).localeCompare(name(b)));
  const [partOf, order] = PARTS[sort] || PARTS.type, title = new Map(found.map((e) => [e, partOf(of(e.card))]));
  return order([...new Set(title.values())]).map((t) => ({ title: t, list: found.filter((e) => title.get(e) === t) })).filter((g) => g.list.length);
}

// ---------------------------------------------------------------- hover large frame + right-click fallback
let hoverEl = null, hoverTimer = null;
export function hoverCard(target, ref, side = 'auto') {
  clearTimeout(hoverTimer);
  if (!matchMedia('(hover: hover)').matches) return; // a tap isn't a pointer resting on it: hold a card to read it
  hoverTimer = setTimeout(async () => {
    const c = known.get(ref) || await cardData(ref);
    if (!c || !target.isConnected || !target.matches(':hover')) return;
    hideHover();
    const el = renderCard(withMyArt(c), { size: 'preview' });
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
  const t = e.target.closest('#decks [data-card-ref], #deck [data-card-ref], #builder [data-card-ref], .screen .mtg-card[data-card], #waiting [data-card-ref]');
  if (!t) return;
  e.preventDefault(); hideHover();
  const c = await cardData(t.dataset.cardRef || t.dataset.card);
  if (!c) return;
  const d = dialog({ cls: 'card-dlg', body: '' });
  d.el.style.cssText = 'width:auto;background:transparent;border:0;box-shadow:none;overflow:visible';
  const el = renderCard(withMyArt(c), { size: 'preview' });
  el.style.setProperty('--w', `${Math.min(488, Math.round((innerHeight - 80) * 63 / 88))}px`);
  d.el.querySelector('.dlg-body').replaceChildren(el);
  d.el.querySelector('.dlg-body').style.padding = '0';
});

// ================================================================ import / export
const COLOUR_WORD = { W: 'white', U: 'blue', B: 'black', R: 'red', G: 'green' };
export function colourWords(id) {
  const w = ['W', 'U', 'B', 'R', 'G'].filter((c) => id.includes(c)).map((c) => COLOUR_WORD[c]);
  const s = !w.length ? 'colourless' : w.length === 1 ? `mono-${w[0]}` : w.length === 5 ? 'all five colours' : w.join('-');
  return s[0].toUpperCase() + s.slice(1);
}
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const number = (n) => ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'][n] || n;
// Import a list: what is in it shows beside it as you paste. into: the deck open in the builder ({ format, unsaved, take(list) }),
// whose list it can replace in place; nothing is saved then until you press Save. onDeck(deck, whole): a new deck was made.
export function importDialog({ into = null, onDeck } = {}) {
  if (!ctx.ME.player) return ctx.toast('Spectators can only look', 'error');
  let target = into ? 'replace' : 'new', found = null, seq = 0, timer = null;
  const d = dialog({
    title: 'Import a list', cls: 'import-dlg',
    body: `${into ? `<div class="seg" role="radiogroup" aria-label="Import into"><button type="button" role="radio" data-target="replace">Replace this deck’s list</button><button type="button" role="radio" data-target="new">Make a new deck</button></div>` : ''}
      <div class="imp-cols"><div class="imp-in"><label class="field"><span>Paste from MTGA, Moxfield or Archidekt</span><textarea id="impText" class="input" spellcheck="false" placeholder="4 Lightning Bolt&#10;4 Goblin Guide&#10;20 Mountain"></textarea></label>
          <label class="btn file-btn">${icon('upload')}Choose a file<input type="file" id="impFile" accept=".txt,.dek,.dec,.csv,text/plain"></label></div>
        <section aria-live="polite"><div class="h2row"><h2>What we found</h2></div><div id="impFound"></div></section></div>`,
    foot: '<button type="button" class="btn ghost" data-close>Cancel</button><button type="button" class="btn primary" id="impGo" disabled></button>',
  });
  const el = d.el, q = (s) => el.querySelector(s), text = () => q('#impText').value;
  const setTarget = (t) => {
    target = t;
    for (const b of el.querySelectorAll('[data-target]')) { const on = b.dataset.target === t; b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on)); }
    q('#impGo').textContent = t === 'replace' ? 'Replace the list' : 'Add to my decks';
  };
  for (const b of el.querySelectorAll('[data-target]')) b.onclick = () => { setTarget(b.dataset.target); look(); };
  const row = (ico, title, small = '', cls = '') => `<div class="imp-row ${cls}">${icon(ico)}<div class="two"><b>${title}</b>${small ? `<small>${small}</small>` : ''}</div></div>`;
  const wait = () => { q('#impFound').innerHTML = `<p class="imp-wait">${text().trim() ? 'Reading the list…' : 'One card on each line, with how many: 4 Lightning Bolt. Commander, Deck and Sideboard headings work too.'}</p>`; };
  async function look() {
    const n = ++seq;
    found = null; q('#impGo').disabled = true;
    if (!text().trim()) return wait();
    let r;
    try { r = await ctx.api('/api/decks/parse', { method: 'POST', body: JSON.stringify({ text: text(), allowUnknown: true, ...(target === 'replace' && { format: into.format }) }) }); } catch (e) {
      if (n === seq) q('#impFound').innerHTML = row('alert', esc(e.message), 'One card on each line, with how many: 4 Lightning Bolt', 'bad');
      return;
    }
    const refs = [r.commander, r.partner, ...r.main.map((e) => e.card)].filter(Boolean), cards = (await loadCards(refs)).filter(Boolean);
    if (n !== seq || !el.open) return;
    const qty = (l) => l.reduce((s, e) => s + e.qty, 0), count = qty(r.main) + (r.commander ? 1 : 0) + (r.partner ? 1 : 0), side = qty(r.sideboard);
    const lands = r.main.reduce((s, e) => s + (isLand(known.get(e.card)) ? e.qty : 0), 0), whole = r.format === 'commander' ? 100 : 60;
    const lead = known.get(r.commander), id = lead ? [...new Set([...lead.identity, ...(known.get(r.partner)?.identity || [])])] : [...new Set(cards.flatMap((c) => c.identity || []))];
    found = { ...r, count, whole, name: r.name || (lead ? lead.name.split(',')[0].split(' // ')[0] : `${colourWords(id)} deck`) };
    q('#impFound').innerHTML = row('check', `${plural(count, 'card')} matched`, `${colourWords(id)}, ${plural(lands, 'land')}${side ? `, and ${side} in the sideboard` : ''}${lead ? `. Led by ${esc(lead.name)}` : ''}`, 'good')
      + (r.unknown.length ? row('alert', r.unknown.length === 1 ? 'One name isn’t a card' : `${number(r.unknown.length)} names aren’t cards`, r.unknown.slice(0, 12).map(esc).join(', ') + (r.unknown.length > 12 ? ', and more' : ''), 'odd') : '')
      + Object.entries(r.near).map(([was, c]) => `<div class="imp-near" data-near="${esc(was)}"><span class="imp-card" data-card-ref="${esc(c.id)}"></span><div class="two"><b>${esc(c.name)}?</b><small>${r.unknown.length > 1 ? `For “${esc(was)}”` : 'Closest match'}</small></div><button type="button" class="btn" data-use="${esc(c.name)}">Use it</button></div>`).join('')
      + (count < whole ? row('info', `${plural(whole - count, 'card')} short of ${whole}`, r.unknown.length ? 'Leave the unknown names out, and add the rest in the builder' : 'You can add the rest in the builder') : count > whole && r.format === 'commander' ? row('alert', `${plural(count - whole, 'card')} over ${whole}`, 'Take some out in the builder', 'odd') : '');
    for (const b of q('#impFound').querySelectorAll('[data-use]')) b.onclick = () => {
      const was = b.closest('[data-near]').dataset.near;
      q('#impText').value = text().split('\n').map((l) => { const at = l.toLowerCase().indexOf(was.toLowerCase()); return at < 0 ? l : l.slice(0, at) + b.dataset.use + l.slice(at + was.length); }).join('\n');
      look();
    };
    for (const box of q('#impFound').querySelectorAll('.imp-card')) cardData(box.dataset.cardRef).then((c) => { if (c && box.isConnected) { const f = renderCard(c, { size: 'hand', eager: true }); f.style.setProperty('--w', '46px'); box.append(f); } });
    q('#impGo').disabled = false;
  }
  q('#impText').oninput = () => { q('#impGo').disabled = true; if (!found) wait(); clearTimeout(timer); timer = setTimeout(look, 350); };
  q('#impFile').onchange = async () => { const f = q('#impFile').files[0]; if (!f) return; q('#impText').value = (await f.text()).trim(); q('#impFile').value = ''; look(); };
  const go = async () => {
    if (!found || q('#impGo').disabled) return;
    const btn = q('#impGo'), r = found; btn.disabled = true; btn.classList.add('busy');
    try {
      if (target === 'replace') { d.close(true); return await into.take(r); }
      if (into?.unsaved() && !(await ctx.askConfirm('The new deck opens, and your unsaved changes to this one will be lost.', { title: 'Discard changes?', ok: 'Discard and import', danger: true }))) return;
      const deck = await ctx.api('/api/decks/import', { method: 'POST', body: JSON.stringify({ name: r.name, text: text(), allowUnknown: true }) });
      d.close(true);
      ctx.toast(`“${deck.name}” is in your decks`, 'ok');
      await refreshDecks();
      onDeck?.(deck, r.count >= r.whole);
    } catch (e) { ctx.toast(e.message, 'error'); } finally { btn.disabled = false; btn.classList.remove('busy'); }
  };
  q('#impGo').onclick = go;
  q('#impText').onkeydown = (e) => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') go(); };
  setTarget(target); wait(); q('#impText').focus();
}

function deckText(deck) {
  const nm = (e) => known.get(e.card)?.name || e.name || e.card;
  const lines = [];
  if (deck.commander) lines.push('Commander', ...[deck.commander, deck.partner].filter(Boolean).map((card) => `1 ${nm({ card })}`), '');
  lines.push('Deck', ...deck.main.map((e) => `${e.qty} ${nm(e)}`));
  if (deck.sideboard?.length) lines.push('', 'Sideboard', ...deck.sideboard.map((e) => `${e.qty} ${nm(e)}`));
  return lines.join('\n');
}
export function exportDialog(deck) {
  const text = deckText(deck);
  const d = dialog({
    title: `Export “${deck.name}”`,
    body: `<p>It pastes straight into Moxfield, MTGA, or back in here.</p><textarea class="input" rows="14" readonly spellcheck="false">${esc(text)}</textarea>`,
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
export async function customiseDeck(id, deck) {
  const refs = deckRefs(deck);
  await loadCards(refs);
  const { openCustomise } = await import('./customise.js');
  return openCustomise({ api: ctx.api, toast: ctx.toast, me: ctx.ME, deckId: id, cards: refs.map((ref) => ({ ref, data: known.get(ref) })) });
}
// after(): the list may have been drawn again, so the caller puts the keyboard back on this deck
export function deckMenu(btn, deck, after) {
  openMenu(btn, deckActions(deck, ctx.ME), { label: `Manage ${deck.name}`, icon, onPick: async (act) => { await deckAct(act, deck); if (document.activeElement === document.body) after?.(); } });
}
// deck: { id, name, mine, byHand, requested }. -> what came of it: the deck as saved, true, or nothing when it was called off.
export async function deckAct(act, deck) {
  try { return await DECK_ACTS[act](deck); } catch (e) { ctx.toast(e.message, 'error'); return null; }
}
const DECK_ACTS = {
  async rename(deck) {
    const d = dialog({
      title: 'Rename deck',
      body: `<form id="renForm"><input class="input" id="renName" maxlength="60" value="${esc(deck.name)}" autocomplete="off" spellcheck="false" aria-label="Deck name"></form>`,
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
    return saved;
  },
  async customise(deck) { await customiseDeck(deck.id, await ctx.api(deckURL(deck.id))); },
  async clone(deck) {
    const saved = await ctx.api(`${deckURL(deck.id)}/clone`, { method: 'POST', body: '{}' });
    ctx.toast(`“${saved.name}” is in your decks`, 'ok');
    await refreshDecks();
    return saved;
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
    if (!(await ctx.askConfirm('The deck goes for good. Its games stay in your stats.', { title: `Delete ${deck.name}?`, ok: 'Delete', cancel: 'Keep it', danger: true }))) return;
    await ctx.api(deckURL(deck.id), { method: 'DELETE' });
    ctx.toast(`Deleted “${deck.name}”`, 'ok');
    await refreshDecks();
    return true;
  },
};
