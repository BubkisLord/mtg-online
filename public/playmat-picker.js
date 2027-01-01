// Settings > Playmat: your half of the table (public/playmats.js), kept with the account and changed at once at every table you sit at.
// One of our own designs, any card's art (every printing Scryfall has, like most mats on sale), or a picture of your own.
import { esc, icon } from './settings.js';
import { PLAYMATS, matLook, matPicture, matAt } from './playmats.js';

const LANDS = ['Plains', 'Island', 'Swamp', 'Mountain', 'Forest'];
// Cards whose art has been sold as a playmat, or could be: a place to start looking
const FAMOUS = ['Command Tower', 'Bojuka Bog', 'Reliquary Tower', 'Boseiju, Who Endures', 'Otawara, Soaring City', 'Nykthos, Shrine to Nyx', 'Cavern of Souls', 'Ancient Tomb', 'Rhystic Study', 'Cyclonic Rift', 'Black Lotus', 'The Ur-Dragon', 'Atraxa, Praetors’ Voice', 'Liliana of the Veil'];
const PAGE = 24;

const ask = async (url, opts) => {
  const r = await fetch(url, opts).catch(() => { throw new Error('Can’t reach the server'); });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || `Error ${r.status}`);
  return data;
};
const view = (id, big = false) => { const { cls, style } = matLook(id, { big }); return `<span class="cz-matview"><i class="${cls}" style="${esc(style)}"></i></span>`; };
const base = (id) => String(id || 'none').replace(/@\d+$/, '');

// A picture small enough to send: at most 2000 pixels a side (a phone's photo is several times the upload limit).
async function shrink(file) {
  if (!/^image\/(png|jpeg|webp)$/.test(file.type)) throw new Error('It has to be a PNG, JPEG or WebP picture');
  const bmp = await createImageBitmap(file).catch(() => { throw new Error('That picture can’t be read'); });
  const k = Math.min(1, 2000 / Math.max(bmp.width, bmp.height));
  const c = Object.assign(document.createElement('canvas'), { width: Math.round(bmp.width * k), height: Math.round(bmp.height * k) });
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close();
  return new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('That picture can’t be read'))), 'image/jpeg', 0.9));
}

export async function playmatPane(box) {
  const me = await fetch('/api/me').then((r) => (r.ok ? r.json() : null)).catch(() => null);
  if (!box.isConnected) return;
  if (!me?.player) { box.innerHTML = `<p class="muted">${me ? 'You are watching as a spectator, without a half of the table.' : 'Can’t reach the server.'}</p>`; return; }
  let mine = me.playmat || 'none', own = me.matPictures || [], tab = matPicture(mine)?.own ? 'own' : matPicture(mine) ? 'art' : 'designs', looking = 0;
  box.innerHTML = `<div class="mat-now"></div>
    <div class="mat-bar"><div class="seg mat-tabs" role="tablist" aria-label="Kinds of playmat">${[['designs', 'Our designs'], ['art', 'Card art'], ['own', 'Your picture']].map(([id, l]) => `<button type="button" role="tab" data-mattab="${id}">${l}</button>`).join('')}</div><span class="spacer"></span><span>Everyone at the table sees it</span></div>
    <p class="acct-msg" role="status"></p><div class="mat-pane" role="tabpanel"></div>`;
  const $ = (s) => box.querySelector(s), pane = $('.mat-pane');
  const say = (t = '') => { $('.acct-msg').textContent = t; };
  const mark = () => { for (const b of pane.querySelectorAll('[data-mat]')) { const on = base(b.dataset.mat) === base(mine); b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); } };

  // What lies there now; a picture can be moved up and down
  function drawNow() {
    const p = matPicture(mine);
    const old = $('.mat-now .mat-cards');
    $('.mat-now').innerHTML = `<div class="mat-view">${view(mine, true)}</div>${p ? `<label class="mat-place"><span>Which part shows</span><input class="range" type="range" min="0" max="100" value="${p.y}" aria-label="Which part of the picture shows, from the top to the bottom" style="--fill: ${p.y}%"></label>` : ''}`;
    if (old) $('.mat-view').append(old); else sample($('.mat-view')).catch(() => {});
    const r = $('.mat-place input');
    if (!r) return;
    r.oninput = () => { r.style.setProperty('--fill', `${r.value}%`); $('.mat-now .pm').style.setProperty('--pm-y', `${r.value}%`); };
    r.onchange = () => choose(matAt(mine, Number(r.value)), { redraw: false });
  }
  // a few cards lying on it, as they would at the table
  async function sample(at) {
    const el = Object.assign(document.createElement('div'), { className: 'mat-cards' });
    at.append(el);
    const { renderCard } = await import('./card-frame.js');
    const cards = await Promise.all(['Serra Angel', 'Attended Knight', 'Plains'].map((n) => ask(`/api/cards/named?name=${encodeURIComponent(n)}`).catch(() => null)));
    for (const c of cards.filter(Boolean)) el.append(renderCard(c, { size: 'battlefield' }));
  }
  async function choose(id, { redraw = true } = {}) {
    try { mine = (await ask('/api/me/playmat', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ playmat: id }) })).playmat || 'none'; say(); } catch { return say('That wasn’t saved. Try again.'); }
    if (redraw) drawNow();
    mark();
  }

  const tile = (id, name, note) => `<button type="button" class="cz-mat" data-mat="${esc(id)}" title="${esc(note)}">${view(id)}<b>${esc(name)}</b>${note && !PLAYMATS.some((m) => m.id === id) ? `<span class="muted">${esc(note)}</span>` : ''}</button>`;
  function showDesigns() { pane.innerHTML = `<div class="cz-grid mats">${PLAYMATS.map((m) => tile(m.id, m.name, m.note)).join('')}</div>`; mark(); }

  function showArt() {
    const chip = (n) => `<button type="button" class="chip" data-find="${esc(n)}">${esc(n.split(',')[0])}</button>`;
    pane.innerHTML = `<form class="search mat-search">${icon('search')}<input class="input" type="search" placeholder="Any card, like Island or Nicol Bolas" aria-label="Find a card by name" autocomplete="off"></form>
      <div class="mat-chips">${LANDS.map(chip).join('')}</div><div class="mat-chips">${FAMOUS.map(chip).join('')}</div><div class="mat-found"><p class="muted small">Pick a card to see every version of its art.</p></div>`;
    const input = $('.mat-search input');
    let timer = null;
    input.oninput = () => { clearTimeout(timer); timer = setTimeout(() => search(input.value), 250); };
    $('.mat-search').onsubmit = (e) => { e.preventDefault(); clearTimeout(timer); search(input.value); };
    const now = matPicture(mine)?.art;
    if (now) prints(now.split('/')[0]);
  }
  async function search(q) {
    const found = $('.mat-found'), at = ++looking;
    if (q.trim().length < 2) return;
    try {
      const { cards } = await ask(`/api/cards?limit=12&q=${encodeURIComponent(q.trim())}`);
      if (at !== looking || !found.isConnected) return;
      const real = cards.filter((c) => /^[0-9a-f-]{36}$/.test(c.id)); // custom cards have no printings
      found.innerHTML = real.length ? `<div class="mat-chips">${real.map((c) => `<button type="button" class="chip" data-card="${esc(c.id)}">${esc(c.name)}</button>`).join('')}</div>` : '<p class="muted small">No card with that name.</p>';
    } catch (e) { if (at === looking) found.innerHTML = `<p class="muted small">${esc(e.message)}</p>`; }
  }
  // Every version of one card's art, a page at a time (there are hundreds of Islands)
  async function prints(card, name = null) {
    const found = $('.mat-found'), at = ++looking;
    found.innerHTML = '<div class="loading"><span class="spin"></span></div>';
    try {
      if (!card) card = (await ask(`/api/cards/named?name=${encodeURIComponent(name)}`)).id;
      const list = (await ask(`/api/cards/${card}/prints`)).prints;
      if (at !== looking || !found.isConnected) return;
      const chosen = list.findIndex((p) => matPicture(mine)?.art === `${card}/${p.id}`);
      if (chosen > 0) list.unshift(...list.splice(chosen, 1));
      found.innerHTML = `<p class="muted small">${list.length} version${list.length === 1 ? '' : 's'} of the art, newest first.</p><div class="cz-grid mats"></div><button type="button" class="btn mat-more">Show more</button>`;
      const grid = found.querySelector('.cz-grid'), more = found.querySelector('.mat-more');
      let shown = 0;
      more.onclick = () => {
        grid.insertAdjacentHTML('beforeend', list.slice(shown, shown += PAGE).map((p) => tile(`art:${card}/${p.id}`, p.artist || 'Unknown artist', [p.setName, p.released?.slice(0, 4)].filter(Boolean).join(' · '))).join(''));
        more.classList.toggle('hidden', shown >= list.length);
        mark();
      };
      more.onclick();
    } catch (e) { if (at === looking && found.isConnected) found.innerHTML = `<p class="muted small">${/Scryfall/.test(e.message) ? 'Couldn’t reach Scryfall for this card’s art. Try again later.' : esc(e.message)}</p>`; }
  }

  function showOwn() {
    pane.innerHTML = `<label class="btn mat-file">${icon('upload')}Choose a picture<input type="file" accept="image/png,image/jpeg,image/webp" hidden></label>
      <p class="muted small">A photo of your own mat, or any wide picture: PNG, JPEG or WebP. About twice as wide as it is tall fits best. Your last three are kept.</p>
      <div class="cz-grid mats">${own.map((id, i) => tile(id, i ? 'Earlier picture' : 'Newest picture', '')).join('')}</div>`;
    mark();
    $('.mat-file input').onchange = async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      say('Putting it on the table…');
      try {
        const r = await ask('/api/me/playmat/picture', { method: 'PUT', body: await shrink(file) });
        mine = r.playmat; own = r.matPictures; say(); drawNow();
        if (tab === 'own') showOwn();
      } catch (err) { say(err.message); }
    };
  }

  function show(t) {
    tab = t; looking++;
    for (const b of box.querySelectorAll('[data-mattab]')) { const on = b.dataset.mattab === t; b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); }
    ({ designs: showDesigns, art: showArt, own: showOwn })[t]();
  }
  box.onclick = (e) => {
    const b = e.target.closest('[data-mattab], [data-mat], [data-find], [data-card]');
    if (!b) return;
    if (b.dataset.mattab) return show(b.dataset.mattab);
    if (b.dataset.mat) return choose(base(b.dataset.mat));
    if (b.dataset.find) return prints(null, b.dataset.find);
    prints(b.dataset.card);
  };
  drawNow();
  show(tab);
}
