// The sample hand: goldfish a deck list, all in the browser. Shuffle, draw 7, London mulligan (Commander: the first is free;
// the commander stays out of the library), draw, scry 1, mill 1, shuffle. Nothing is saved.
//   openSampleHand(ctx, deck), closeSampleHand(), sampleKey(event)
import { withMyArt } from './my-art.js';
import { esc, icon } from './settings.js';
import { renderCard } from './card-frame.js';
import { cardOf, isLand, hoverCard, hideHover } from './decks.js';

const plural = (n, one) => `${n} ${n === 1 ? one : `${one}s`}`;
let ctx = null, deck = null;
const SH = { el: null, library: [], hand: [], graveyard: [], mulls: 0, toBottom: 0, scry: null, drawn: 0 };
const HAND_SIZE = 7;
function shuffled(list) {
  const a = [...list];
  const r = new Uint32Array(a.length);
  crypto.getRandomValues(r);
  for (let i = a.length - 1; i > 0; i--) { const j = r[i] % (i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
const sampleList = () => deck.main.flatMap((e) => Array(Math.max(0, e.qty | 0)).fill(e.card)).filter((r) => r !== deck.commander && r !== deck.partner);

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
  const free = deck.format === 'commander' && SH.mulls === 0 ? 1 : 0;
  if (SH.mulls + 1 - (deck.format === 'commander' ? 1 : 0) >= HAND_SIZE) return ctx.toast('No further mulligans: that would be no cards at all', 'error');
  SH.library = shuffled([...SH.library, ...SH.hand, ...SH.graveyard]);
  Object.assign(SH, { hand: [], graveyard: [], scry: null, drawn: 0 });
  SH.mulls += 1;
  SH.toBottom = SH.mulls - (deck.format === 'commander' ? 1 : 0);
  sampleDraw(HAND_SIZE, true);
  if (free) ctx.toast('Commander: the first mulligan is free', 'ok');
}

export function openSampleHand(c, d) {
  ctx = c; deck = d;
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
      <header class="dlg-head"><h2>Sample hand</h2><button type="button" class="icon-btn" data-sclose aria-label="Close">${icon('x')}</button></header>
      <p class="sample-stats" id="sStats" aria-live="polite"></p>
      <div class="sample-hand" id="sHand"></div>
      <div class="sample-lower"><div class="sample-zone" id="sScry" hidden></div><div class="sample-zone" id="sGrave" hidden></div></div>
      <footer class="sample-foot">
        <button type="button" class="btn" data-s="draw">Draw<kbd>D</kbd></button>
        <button type="button" class="btn" data-s="scry">Scry 1<kbd>S</kbd></button>
        <button type="button" class="btn" data-s="mill">Mill 1</button>
        <button type="button" class="btn" data-s="shuffle">Shuffle</button>
        <span class="spacer"></span>
        <button type="button" class="btn" data-s="mull">Mulligan<kbd>M</kbd></button>
        <button type="button" class="btn primary" data-s="new">New hand<kbd>N</kbd></button>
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
export function closeSampleHand() { hideHover(); SH.el?.remove(); SH.el = null; }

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
export function sampleKey(e) {
  if (e.key === 'Escape') { e.preventDefault(); return closeSampleHand(); }
  if (e.ctrlKey || e.metaKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName)) return;
  const k = { n: 'new', m: 'mull', d: 'draw', s: 'scry', t: SH.scry ? 'scryTop' : null, b: SH.scry ? 'scryBottom' : null }[e.key.toLowerCase()];
  if (k) { e.preventDefault(); sampleAction(k); }
}

function sampleCard(ref, size, extra = {}) {
  const c = cardOf(ref);
  const wrap = document.createElement('div');
  wrap.className = `sample-card${extra.cls ? ` ${extra.cls}` : ''}`;
  wrap.dataset.cardRef = ref;
  if (extra.i != null) wrap.dataset.handI = extra.i;
  if (c) {
    const el = renderCard(withMyArt(c), { size: 'hand', eager: true });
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
  const lands = SH.hand.filter((r) => isLand(cardOf(r))).length;
  const cmd = deck.format === 'commander' && deck.commander ? cardOf(deck.commander) : null;
  const n0 = SH.toBottom;
  q('sStats').innerHTML = n0 ? `Click <b>${plural(n0, 'card')}</b> to put on the bottom of your library.`
    : `${plural(SH.hand.length, 'card')}, ${plural(lands, 'land')}. ${SH.library.length} left in the library.${SH.drawn ? ` Drawn since: ${SH.drawn}.` : ''}${SH.mulls ? ` Mulligans: ${SH.mulls}.` : ''}${cmd ? ` ${esc([cmd, cardOf(deck.partner)].filter(Boolean).map((c) => c.name).join(' and '))} ${deck.partner ? 'wait' : 'waits'} in the command zone.` : ''}`;
  SH.el.classList.toggle('choosing', n0 > 0);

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
    scry.insertAdjacentHTML('beforeend', '<div class="sample-zone-head"><b>On top of your library</b></div>');
    const row = document.createElement('div');
    row.className = 'sample-zone-row';
    row.append(sampleCard(SH.scry, 'var(--sample-sm)'));
    row.insertAdjacentHTML('beforeend', `<div class="sample-scry-btns"><button type="button" class="btn" data-s="scryTop">Keep it on top<kbd>T</kbd></button><button type="button" class="btn" data-s="scryBottom">Put it on the bottom<kbd>B</kbd></button></div>`);
    scry.append(row);
  }
  const grave = q('sGrave');
  grave.hidden = !SH.graveyard.length;
  if (SH.graveyard.length) {
    grave.replaceChildren();
    grave.insertAdjacentHTML('beforeend', `<div class="sample-zone-head"><b>Graveyard</b> ${SH.graveyard.length}</div>`);
    const row = document.createElement('div');
    row.className = 'sample-zone-row grave';
    row.append(...SH.graveyard.map((r) => sampleCard(r, 'var(--sample-xs)')));
    grave.append(row);
  }
  const block = SH.toBottom > 0;
  for (const b of SH.el.querySelectorAll('[data-s="draw"], [data-s="scry"], [data-s="mill"]')) b.disabled = block || !SH.library.length;
}
