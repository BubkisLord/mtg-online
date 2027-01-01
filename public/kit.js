// The drawn pieces the menu screens share: the brass emblem and a fan of real cards. (A menu that drops from a button: deck-menu.js.)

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

// Cards (as /api/cards gives them) fanned in `el`, which has the class card-fan and its sizes (--fw, --step, --tilt).
export async function fanCards(el, cards) {
  if (!el || cards.some((c) => !c)) return;
  const { renderCard } = await import('./card-frame.js');
  const els = cards.map((c) => renderCard(c, { size: 'hand', eager: true }));
  // art not yet here is fetched from Scryfall on first view: deal the fan once it has loaded (6 s at most)
  const loaded = (img) => (img.complete ? Promise.resolve() : new Promise((r) => { img.addEventListener('load', r); img.addEventListener('error', r); }));
  await Promise.race([Promise.all(els.flatMap((x) => [...x.querySelectorAll('img')].map(loaded))), new Promise((r) => setTimeout(r, 6000))]);
  if (!el.isConnected) return;
  els.forEach((x, i) => {
    x.style.setProperty('--k', String(i - (els.length - 1) / 2));
    x.style.setProperty('--i', String(i));
    if (cards[i].id) x.dataset.cardRef = cards[i].id;
  });
  el.replaceChildren(...els);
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
  for (const b of document.querySelectorAll('#topbar [data-nav]')) { if (b.dataset.nav === at) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); }
}
