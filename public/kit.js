// The drawn pieces the menu screens share: the brass emblem and a fan of real cards. (A menu that drops from a button: deck-menu.js.)
import { glideLine } from './glide.js';

// The emblem behind a hero or beside a page's title. Big areas use this and card fans, never a stretched
// card picture: Scryfall's art is about 626 x 457.
const at = (r, a) => `${(200 + r * Math.cos(a)).toFixed(1)} ${(200 + r * Math.sin(a)).toFixed(1)}`;
export const rose = (cls = '') => `<svg class="rose ${cls}" viewBox="0 0 400 400" aria-hidden="true">${[196, 182, 128, 120, 62].map((r, i) => `<circle cx="200" cy="200" r="${r}" stroke-width="${i % 2 ? 1 : 2}"/>`).join('')}${Array.from({ length: 10 }, (_, i) => {
  const a = ((i * 36 - 90) * Math.PI) / 180;
  if (i % 2) return `<path d="M${at(62, a)}L${at(182, a)}"/>`;
  const [x, y] = at(155, a).split(' ');
  return `<path d="M${at(182, a)}L${at(120, a + .22)}L${at(62, a)}L${at(120, a - .22)}z" stroke-width="1.5"/><circle cx="${x}" cy="${y}" r="9" fill="#e8cd8f"/>`;
}).join('')}<path d="M200 152l11 37 37 11-37 11-11 37-11-37-37-11 37-11z" fill="#e8cd8f"/></svg>`;

// The same emblem small, for a heading: bold enough to read at a hundred pixels.
export const crest = () => `<svg viewBox="0 0 64 64" fill="none" stroke="#ecd08a" aria-hidden="true"><circle cx="32" cy="32" r="29" stroke-width="1.6"/><circle cx="32" cy="32" r="21" stroke-width=".8" opacity=".55"/>${[[32, 11], [52, 25.5], [44.3, 49], [19.7, 49], [12, 25.5]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="4.2" fill="#ecd08a" stroke="none"/>`).join('')}<path d="M32 22l2.6 7.4L42 32l-7.4 2.6L32 42l-2.6-7.4L22 32l7.4-2.6Z" fill="#ecd08a" stroke="none"/></svg>`;

// The emblem and a place for a fan, for a .hero: the emblem is cut off at the panel's edge, a raised card may stand out over its top.
export const heroArt = () => `<div class="hero-bg">${rose()}</div><div class="hero-fan"><div class="card-fan" aria-hidden="true"></div></div>`;

// Cards (as /api/cards gives them) fanned in `el`, which has the class card-fan and its sizes (--fw, --step, --tilt).
// They behave like a hand at the table: one under the mouse rises and its neighbours make room; a click, a tap or a right-click
// opens its preview (not with preview: false, for the login page, which has none). still(): whether they are still wanted once their art is here.
export async function fanCards(el, cards, { preview = true, still = () => true } = {}) {
  if (!el || cards.some((c) => !c)) return;
  const { renderCard } = await import('./card-frame.js');
  const els = cards.map((c) => renderCard(c, { size: 'hand', eager: true }));
  // art not yet here is fetched from Scryfall on first view: deal the fan once it has loaded (6 s at most)
  const loaded = (img) => (img.complete ? Promise.resolve() : new Promise((r) => { img.addEventListener('load', r); img.addEventListener('error', r); }));
  await Promise.race([Promise.all(els.flatMap((x) => [...x.querySelectorAll('img')].map(loaded))), new Promise((r) => setTimeout(r, 6000))]);
  if (!el.isConnected || !still()) return;
  els.forEach((x, i) => {
    x.style.setProperty('--k', String(i - (els.length - 1) / 2));
    x.style.setProperty('--i', String(i));
    if (cards[i].id) x.dataset.cardRef = cards[i].id;
  });
  el.replaceChildren(...els);
  raisable(el, els);
  if (!preview) return;
  els.forEach((x, i) => x.addEventListener('click', async () => (await import('./preview.js')).openPreview(cards[i], { anchor: x })));
}

// Where the card under the mouse goes, and how far the others step aside. All in px from the fan's point (its left and top);
// `box` is what the raised card must stay inside. Like the hand at the table (table/hand.js layoutHand).
export function raiseAt({ n, i, fw, step, box, lift = 1.36 }) {
  const h = (fw * 88) / 63, k = i - (n - 1) / 2;
  const scale = Math.max(1.08, Math.min(lift, (box.bottom - box.top) / h)), halfW = (fw * scale) / 2, halfH = (h * scale) / 2;
  const clamp = (v, lo, hi) => (lo > hi ? hi : Math.max(lo, Math.min(hi, v)));
  const x = clamp(k * step, box.left + halfW, box.right - halfW), y = clamp(k * k * fw * 0.035 + h / 2, box.top + halfH, box.bottom - halfH); // its middle
  const room = Math.max(0, (fw * scale - step) / 2 + fw * 0.06);
  const aside = Array.from({ length: n }, (_, j) => (j === i ? 0 : Math.sign(j - i) * room * Math.max(0, 1 - (Math.abs(j - i) - 1) * 0.3)));
  return { scale, x, y, halfW, halfH, dy: y - h / 2, aside };
}

function raisable(el, els) {
  let up = -1, keep = null, timer = 0;
  const lower = () => { clearTimeout(timer); timer = 0; up = -1; keep = null; removeEventListener('pointermove', moved); el.classList.remove('raised'); for (const x of els) { x.classList.remove('up'); x.style.removeProperty('--aside'); } };
  // it stays up while the mouse is on it, or on the little gap round it, so that it never flickers between two cards
  function moved(e) {
    const on = el.isConnected && keep && e.clientX > keep.left && e.clientX < keep.right && e.clientY > keep.top && e.clientY < keep.bottom;
    if (on) { clearTimeout(timer); timer = 0; } else timer ||= setTimeout(lower, 70);
  }
  const raise = (i) => {
    clearTimeout(timer); timer = 0;
    if (up === i) return;
    const css = getComputedStyle(el), fw = parseFloat(css.getPropertyValue('--fw')), step = parseFloat(css.getPropertyValue('--step'));
    const at = el.getBoundingClientRect(), panel = el.closest('.hero, .login-side').getBoundingClientRect(), bar = document.getElementById('topbar')?.getBoundingClientRect().bottom || 0;
    const top = Math.max(bar, 0) + 8, bottom = Math.min(panel.bottom, innerHeight) - 8;
    const to = raiseAt({ n: els.length, i, fw, step, box: { left: panel.left + 8 - at.left, right: panel.right - 8 - at.left, top: top - at.top, bottom: bottom - at.top } });
    const gap = fw * 0.06 + 6, x = at.left + to.x, y = at.top + to.y;
    keep = { left: x - to.halfW - gap, right: x + to.halfW + gap, top: y - to.halfH - gap, bottom: Math.max(y + to.halfH + gap, panel.bottom) };
    up = i;
    el.classList.add('raised');
    els.forEach((c, j) => { c.classList.toggle('up', j === i); c.style.setProperty('--aside', `${to.aside[j].toFixed(1)}px`); });
    for (const [name, v] of [['--ux', `${to.x.toFixed(1)}px`], ['--uy', `${to.dy.toFixed(1)}px`], ['--us', to.scale.toFixed(3)]]) els[i].style.setProperty(name, v);
    addEventListener('pointermove', moved);
  };
  els.forEach((x, i) => x.addEventListener('pointerenter', (e) => { if (e.pointerType !== 'touch') raise(i); }));
  el.addEventListener('pointerleave', () => { if (up >= 0) timer ||= setTimeout(lower, 70); }); // off the window too
}

// A small picture over an empty screen's words: a real card's art (none when the card data hasn't arrived).
export function emptyArt(name) {
  const id = `ea${Math.random().toString(36).slice(2, 8)}`;
  fetch(`/api/cards/named?name=${encodeURIComponent(name)}`).then((r) => (r.ok ? r.json() : null)).then((c) => {
    const el = document.getElementById(id);
    if (el && c?.id) { el.style.backgroundImage = `url("/art/${c.artId || c.id}.jpg")`; el.hidden = false; }
  }).catch(() => {});
  return `<span class="empty-art" id="${id}" hidden aria-hidden="true"></span>`;
}

// The top bar: which of its words is lit (home.js barFor says which screen it is)
export function lightBar(at = document.getElementById('topbar')?.dataset.at) { // the rules wiki lights Learn while it covers a screen (wiki.js), and then the screen's own again
  const words = [...document.querySelectorAll('#topbar [data-nav]')], was = words.find((b) => b.hasAttribute('aria-current'));
  for (const b of words) { if (b.dataset.nav === at) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); }
  glideLine(was, words.find((b) => b.dataset.nav === at));
}

// What is inside `el` rises into place, one thing just after another (style.css .arriving): a page as it opens, or its content once
// that has loaded. The class goes again at once, so drawing the page anew later doesn't play it again.
const arriving = new WeakMap();
export function arrive(el) {
  if (!el) return;
  clearTimeout(arriving.get(el));
  el.classList.remove('arriving'); void el.offsetWidth; el.classList.add('arriving');
  arriving.set(el, setTimeout(() => el.classList.remove('arriving'), 400));
}
