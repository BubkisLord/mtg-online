// The card back editor: the Customise dialog's Card back tab. A ready-made back, or your own: a design, its colours, a finish and
// a logo (one of ours, a mana or set symbol, or an uploaded picture or SVG). Everything shows at once in the big preview.
//   backEditor(pane, { api, toast, me, cards, sleeve, onChange(sleeve or null) }) -> { stop() }
import { esc, icon } from './settings.js';
import { renderCardBack } from './card-frame.js';
import { emblemSvg, EDITOR_PX, sizedSvg } from './card-back.js';
import { SET_ICONS } from './set-icons.js';
import { SLEEVES, DEFAULT_SLEEVE, DESIGNS, FINISHES, PLATES, PALETTES, MORE_EMBLEMS, MANA, backOf, makeBack, parseBack, sleeveName } from './sleeves.js';

const TABS = [['ready', 'Ready-made'], ['design', 'Design'], ['colours', 'Colours'], ['logo', 'Logo'], ['finish', 'Finish']];
const HEX = /^#?([0-9a-f]{6})$/i;

// ---------- uploads ----------
const canvasOf = (w, h) => Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.round(w)), height: Math.max(1, Math.round(h)) });
const cantRead = () => new Error('That file can’t be read as a picture');
async function drawn(file, side) {
  let src, w, h;
  if (file.type === 'image/svg+xml' || /\.svg$/i.test(file.name || '')) { // drawn by the browser as a picture: nothing in the file can run
    if (file.size > 3e6) throw new Error('An SVG can be 3 MB at most');
    src = new Image();
    await new Promise((ok, no) => { src.onload = ok; src.onerror = () => no(cantRead()); file.text().then((t) => { src.src = `data:image/svg+xml,${encodeURIComponent(sizedSvg(t))}`; }, no); });
    [w, h] = [src.naturalWidth, src.naturalHeight];
  } else {
    if (!/^image\/(png|jpeg|webp|gif|avif|bmp)$/.test(file.type)) throw new Error('It has to be a picture: SVG, PNG, JPEG or WebP');
    src = await createImageBitmap(file).catch(() => { throw cantRead(); });
    [w, h] = [src.width, src.height];
  }
  if (!w || !h) throw cantRead();
  const vector = !!src.src, k = vector ? side / Math.max(w, h) : Math.min(1, side / Math.max(w, h)), c = canvasOf(w * k, h * k);
  c.getContext('2d', { willReadFrequently: true }).drawImage(src, 0, 0, c.width, c.height);
  src.close?.();
  return c;
}
// A flat colour in all four corners is taken for the background and made clear; then the empty edges are trimmed off.
// -> { canvas, flat: had one, single: what is left is about one colour, so it can be inked in the trim's }
export function logoFrom(c, cut = true) {
  const g = c.getContext('2d', { willReadFrequently: true }), { width: w, height: h } = c, img = g.getImageData(0, 0, w, h), d = img.data;
  const at = (x, y) => { const i = (y * w + x) * 4; return [d[i], d[i + 1], d[i + 2], d[i + 3]]; };
  const cs = [at(0, 0), at(w - 1, 0), at(0, h - 1), at(w - 1, h - 1)], flat = cs.every((p) => p[3] > 250 && p.every((v, i) => Math.abs(v - cs[0][i]) < 14));
  if (flat && cut) {
    const [r, gr, b] = cs[0];
    for (let i = 0; i < d.length; i += 4) { // by how far a pixel is from the background, so soft edges stay soft; its colour is taken back out
      const far = Math.max(Math.abs(d[i] - r), Math.abs(d[i + 1] - gr), Math.abs(d[i + 2] - b)), a = Math.max(0, Math.min(1, (far - 10) / 90));
      if (a > 0 && a < 1) { d[i] = r + (d[i] - r) / a; d[i + 1] = gr + (d[i + 1] - gr) / a; d[i + 2] = b + (d[i + 2] - b) / a; }
      d[i + 3] = Math.round(d[i + 3] * a);
    }
    g.putImageData(img, 0, 0);
  }
  let x0 = w, y0 = h, x1 = -1, y1 = -1, n = 0; const sum = [0, 0, 0];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4; if (d[i + 3] < 16) continue; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (d[i + 3] > 200) { n++; for (let k = 0; k < 3; k++) sum[k] += d[i + k]; } }
  if (x1 < 0) return { canvas: null, flat, single: false };
  let off = 0;
  for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 200 && Math.max(...sum.map((s, k) => Math.abs(d[i + k] - s / n))) > 60) off++;
  const out = canvasOf(x1 - x0 + 1, y1 - y0 + 1);
  out.getContext('2d').drawImage(c, x0, y0, out.width, out.height, 0, 0, out.width, out.height);
  return { canvas: out, flat, single: n > 0 && off / n < 0.06 };
}
const blobOf = (c, type) => new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(cantRead())), type, 0.9));

export function backEditor(pane, { api, toast, me, cards = [], sleeve = null, onChange }) {
  let chosen = sleeve, mine = me.sleeve || null, own = me.backPictures || [], tab = parseBack(chosen) ? 'design' : 'ready';
  let coloured = !!parseBack(chosen), stopped = false, last = null, cut = true, hunt = 0;
  const shown = () => chosen || mine || DEFAULT_SLEEVE, cur = () => backOf(shown());

  pane.innerHTML = `<div class="be"><aside class="be-now"><div class="be-card"></div><p class="be-name" role="status"></p>
      <button type="button" class="btn sm" data-default></button><button type="button" class="btn sm ghost" data-mine>Use my default</button></aside>
    <section class="be-side"><div class="seg be-tabs" role="tablist" aria-label="Parts of the card back">${TABS.map(([id, l]) => `<button type="button" role="tab" data-betab="${id}">${l}</button>`).join('')}</div><div class="be-body" role="tabpanel"></div></section></div>`;
  const $ = (s) => pane.querySelector(s), body = $('.be-body');

  // the preview: painting takes a moment, so while one is on its way only the newest wish waits
  let painting = false, wanted = null;
  async function draw() {
    wanted = shown();
    if (painting) return;
    painting = true;
    while (wanted && !stopped) {
      const id = wanted; wanted = null;
      const next = renderCardBack('preview', { sleeve: id, px: EDITOR_PX });
      next.style.removeProperty('--w');
      await next.painted;
      if (!wanted && !stopped) $('.be-card').replaceChildren(next);
    }
    painting = false;
  }
  const KEYS = { design: 'design', plate: 'plate', finish: 'finish', logo: 'logo', ink: 'ink', pic: 'pic' };
  function mark() {
    const s = cur(), pic = s.pic.replace(/@\d+$/, '');
    for (const b of pane.querySelectorAll('[data-betab]')) { const on = b.dataset.betab === tab; b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); }
    const set = (b, on) => { b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); };
    for (const b of body.querySelectorAll('[data-sleeve]')) set(b, b.dataset.sleeve === (chosen || 'default'));
    for (const b of body.querySelectorAll('[data-k]')) set(b, (b.dataset.k === 'pic' ? pic : s[KEYS[b.dataset.k]]) === b.dataset.v);
    for (const b of body.querySelectorAll('[data-palette]')) { const [, x, y, z] = PALETTES[b.dataset.palette]; set(b, x === s.a && y === s.b && z === s.m); }
    for (const i of body.querySelectorAll('input[data-hex]')) if (document.activeElement !== i) i.value = `#${/^[0-9a-f]{6}$/.test(s[i.dataset.hex]) ? s[i.dataset.hex] : s.m}`;
    for (const i of body.querySelectorAll('input[data-num]')) { const v = i.dataset.num === 'pic' ? Number(/@(\d+)$/.exec(s.pic)?.[1] ?? 50) : s[i.dataset.num]; if (document.activeElement !== i) i.value = v; i.style.setProperty('--fill', `${i.value}%`); }
    body.querySelector('[data-logo-more]')?.classList.toggle('hidden', !s.logo);
    body.querySelector('[data-pic-more]')?.classList.toggle('hidden', s.design !== 'picture');
    $('.be-name').innerHTML = `<b>${esc(sleeveName(shown()))}</b><span class="muted small">${chosen ? 'On this deck' : 'Your default'}</span>`;
    const same = shown() === (mine || DEFAULT_SLEEVE), d = $('[data-default]');
    d.disabled = same; d.innerHTML = `${icon('check')}${same ? 'Your default' : 'Make it my default'}`;
    $('[data-mine]').disabled = !chosen;
  }
  function choose(id) { chosen = id; onChange(id); mark(); draw(); }
  const change = (part) => choose(makeBack({ ...cur(), ...part }));

  // ---------- the tabs ----------
  const tile = (attrs, label, note = '') => `<button type="button" class="cz-sleeve" ${attrs}><span class="be-slot"></span><b>${esc(label)}</b>${note ? `<span class="muted small">${esc(note)}</span>` : ''}</button>`;
  function backs(list) { // the small cards in the tiles, in the order they stand
    [...body.querySelectorAll('.be-slot')].forEach((slot, i) => { const c = renderCardBack('stack', { sleeve: list[i] }); c.style.setProperty('--w', '104px'); slot.replaceWith(c); });
  }
  const looks = (d) => makeBack({ design: d.id, a: d.c[0], b: d.c[1], m: d.c[2], finish: 'matte', plate: 'none', logo: '', ink: 'trim', size: 50, y: 50, pic: '' });
  const range = (key, label, ends) => `<label class="be-range"><span>${label}</span><input class="range" type="range" min="0" max="100" data-num="${key}" aria-label="${label}: ${ends}"></label>`;
  const SHOW = {
    ready() {
      const list = [mine || DEFAULT_SLEEVE, ...SLEEVES.map((s) => s.id)];
      body.innerHTML = `<p class="small muted">Take one as it is, or as a start: every part can be changed in the other tabs.</p><div class="cz-grid sleeves">${tile('data-sleeve="default"', 'My default', sleeveName(list[0]))}${SLEEVES.map((s) => tile(`data-sleeve="${s.id}"`, s.name, s.note)).join('')}</div>`;
      backs(list);
    },
    design() {
      const groups = [['Detailed', DESIGNS.filter((d) => !d.quiet)], ['Minimal', DESIGNS.filter((d) => d.quiet)]];
      body.innerHTML = `<div class="be-pic" data-pic-more>${range('pic', 'Which part shows', 'from the top or left to the bottom or right')}
          <form class="search">${icon('search')}<input class="input" type="search" placeholder="Any card’s art, by name" aria-label="Find a card by name" autocomplete="off"></form><label class="btn sm">${icon('upload')}Your own picture<input type="file" data-file="pic" accept="image/png,image/jpeg,image/webp,image/svg+xml,.svg" hidden></label>
          <div class="be-found"></div></div>
        ${groups.map(([name, ds]) => `<h4 class="be-h">${name}</h4><div class="cz-grid sleeves">${ds.map((d) => tile(`data-k="design" data-v="${d.id}"`, d.name, d.note)).join('')}</div>`).join('')}`;
      backs(groups.flatMap(([, ds]) => ds.map(looks)));
      if (cur().design === 'picture') deckArt();
      const input = $('.be-pic input[type=search]'); let timer;
      input.oninput = () => { clearTimeout(timer); timer = setTimeout(() => search(input.value), 250); };
      $('.be-pic form').onsubmit = (e) => { e.preventDefault(); clearTimeout(timer); search(input.value); };
    },
    colours() {
      body.innerHTML = `<div class="be-pickers">${[['a', 'Ground'], ['b', 'Second colour'], ['m', 'Trim']].map(([k, l]) => `<label class="be-colour"><input type="color" data-hex="${k}"><span>${l}</span></label>`).join('')}<button type="button" class="btn sm ghost" data-own-colours>The design’s own</button></div>
        <h4 class="be-h">Sets that go together</h4><div class="be-palettes">${PALETTES.map(([n, ...c], i) => `<button type="button" class="be-palette" data-palette="${i}"><span class="be-swatch">${c.map((x) => `<i style="background:#${x}"></i>`).join('')}</span>${esc(n)}</button>`).join('')}</div>`;
    },
    logo() {
      const sets = [...new Set(cards.map((c) => String(c.data?.set || '').toLowerCase()).filter((s) => /^[a-z0-9]{3,5}$/.test(s)))].slice(0, 14), now = /^s:(.+)$/.exec(cur().logo)?.[1];
      if (now && !sets.includes(now)) sets.unshift(now);
      const b = (v, inner, label, cls = '') => `<button type="button" class="be-logo ${cls}" data-k="logo" data-v="${esc(v)}" title="${esc(label)}" aria-label="${esc(label)}">${inner}</button>`;
      body.innerHTML = `<div class="be-up"><label class="btn primary">${icon('upload')}Upload a logo<input type="file" data-file="logo" accept="image/svg+xml,.svg,image/png,image/jpeg,image/webp" hidden></label><span class="muted small">SVG, PNG, JPEG or WebP, or drop a file anywhere here. Tables with strangers don’t show uploads.</span></div>
        <label class="be-cut small${last?.flat ? '' : ' hidden'}"><input type="checkbox" data-cut ${cut ? 'checked' : ''}> Cut out its background</label>
        <div data-logo-more><div class="be-row"><span class="be-label">Colour</span><div class="seg"><button type="button" data-k="ink" data-v="trim">Trim</button><button type="button" data-k="ink" data-v="own">Its own</button></div><label class="be-colour"><input type="color" data-hex="ink"><span>Pick one</span></label></div>
          <div class="be-row"><span class="be-label">Behind it</span><div class="seg">${PLATES.map((p) => `<button type="button" data-k="plate" data-v="${p.id}">${p.name}</button>`).join('')}</div></div>
          <div class="be-row">${range('size', 'Size', 'small to large')}${range('y', 'Height', 'top to bottom')}</div></div>
        ${own.length ? `<h4 class="be-h">Yours</h4><div class="be-logos">${own.map((n) => b(`u:${n}`, `<img src="/backs/${esc(n)}.webp" alt="">`, 'Your picture', 'pic')).join('')}</div>` : ''}
        <h4 class="be-h">Emblems</h4><div class="be-logos">${b('', icon('x'), 'No logo')}${[...SET_ICONS, ...Object.keys(MORE_EMBLEMS)].map((n) => b(`i:${n}`, emblemSvg(n), n)).join('')}</div>
        <h4 class="be-h">Mana</h4><div class="be-logos">${MANA.map((m) => b(`m:${m}`, `<img src="/symbols/${m}.svg" alt="${m}">`, `{${m}}`, 'pic')).join('')}</div>
        <h4 class="be-h">Set symbols</h4><form class="be-set"><input class="input" maxlength="5" placeholder="Set code, like ACR" aria-label="A set’s code"><button class="btn sm">Use it</button></form><div class="be-logos">${sets.map((s) => b(`s:${s}`, `<img src="/seticons/${s}.svg" alt="${s}">`, s.toUpperCase(), 'set')).join('')}</div>`;
      $('.be-set').onsubmit = (e) => { e.preventDefault(); const v = $('.be-set input').value.trim().toLowerCase(); if (!/^[a-z0-9]{3,5}$/.test(v)) return toast('A set code is three to five letters or numbers', 'error'); change({ logo: `s:${v}` }); show('logo'); };
    },
    finish() {
      const s = cur();
      body.innerHTML = `<p class="small muted">Moving ones keep still for anyone who has motion turned down.</p><div class="cz-grid sleeves">${FINISHES.map((f) => tile(`data-k="finish" data-v="${f.id}"`, f.name)).join('')}</div>`;
      backs(FINISHES.map((f) => makeBack({ ...s, finish: f.id })));
    },
  };
  function show(t) { tab = t; hunt++; SHOW[t](); mark(); }

  // ---------- a picture under the frame ----------
  async function search(q) {
    const found = $('.be-found'), at = ++hunt;
    if (q.trim().length < 2) return;
    try {
      const real = (await api(`/api/cards?limit=10&q=${encodeURIComponent(q.trim())}`)).cards.filter((c) => /^[0-9a-f-]{36}$/.test(c.id)); // custom cards have no printings
      if (at === hunt && found.isConnected) found.innerHTML = real.length ? `<div class="mat-chips">${real.map((c) => `<button type="button" class="chip" data-art="${esc(c.id)}">${esc(c.name)}</button>`).join('')}</div>` : '<p class="muted small">No card with that name.</p>';
    } catch (e) { if (at === hunt && found.isConnected) found.innerHTML = `<p class="muted small">${esc(e.message)}</p>`; }
  }
  function deckArt() { // the deck's own cards to start from, legends first
    const list = cards.filter((c) => c.data && /^[0-9a-f-]{36}$/.test(c.ref) && !/^Basic/.test(c.data.type || '')).sort((x, y) => /Legendary/.test(y.data.type || '') - /Legendary/.test(x.data.type || '')).slice(0, 14);
    if ($('.be-found')) $('.be-found').innerHTML = `<div class="mat-chips">${list.map((c) => `<button type="button" class="chip" data-art="${esc(c.ref)}">${esc(c.data.name.split(',')[0])}</button>`).join('')}</div>`;
  }
  async function prints(card) {
    const found = $('.be-found'), at = ++hunt;
    found.innerHTML = '<div class="loading"><span class="spin"></span></div>';
    const list = await api(`/api/cards/${card}/prints`).then((r) => r.prints, () => null);
    if (at !== hunt || !found.isConnected) return;
    found.innerHTML = list?.length ? `<div class="be-arts">${list.slice(0, 40).map((p) => `<button type="button" class="be-art" data-k="pic" data-v="art:${esc(card)}/${esc(p.id)}" title="${esc([p.artist, p.setName].filter(Boolean).join(' · '))}"><img src="/art/p/${esc(card)}/${esc(p.id)}.jpg" alt="${esc(p.artist || 'Art')}" loading="lazy"></button>`).join('')}</div>` : '<p class="muted small">Couldn’t reach Scryfall for this card’s art. Try again later.</p>';
    mark();
  }

  // ---------- uploads ----------
  async function send(blob) {
    const r = await api('/api/me/back/picture', { method: 'PUT', body: blob });
    me.backPictures = own = r.backPictures;
    return r.name;
  }
  async function upload(file, as) {
    const btn = body.querySelector(`[data-file="${as}"]`)?.closest('label');
    btn?.classList.add('busy');
    try {
      if (as === 'pic') { const name = await send(await blobOf(await drawn(file, 1600), 'image/jpeg')); change({ design: 'picture', pic: `up:${name}` }); return; }
      let { canvas, flat, single } = logoFrom(await drawn(file, 900), cut);
      if (!canvas) throw new Error('There’s nothing to see in that picture');
      last = { file, flat };
      const name = await send(await blobOf(canvas, 'image/png'));
      if (stopped) return;
      change({ logo: `u:${name}`, ink: single && (cut || !flat) ? (cur().ink === 'own' ? 'trim' : cur().ink) : 'own' });
      show('logo');
    } catch (e) { toast(e.message, 'error'); } finally { btn?.classList.remove('busy'); }
  }

  pane.onclick = async (e) => {
    const b = e.target.closest('button');
    if (!b || b.disabled) return;
    const d = b.dataset;
    if (d.betab) return show(d.betab);
    if (d.sleeve) { coloured = false; return choose(d.sleeve === 'default' ? null : d.sleeve); }
    if (d.palette) { const [, a, x, m] = PALETTES[d.palette]; coloured = true; return change({ a, b: x, m }); }
    if (d.art) return prints(d.art);
    if ('ownColours' in d) { const [a, x, m] = DESIGNS.find((y) => y.id === cur().design).c; coloured = false; return change({ a, b: x, m }); }
    if (d.k === 'design') {
      const [a, x, m] = DESIGNS.find((y) => y.id === d.v).c;
      change({ design: d.v, ...(!coloured && { a, b: x, m }) });
      if (d.v === 'picture') { body.scrollTop = 0; if (!$('.be-found').children.length) deckArt(); }
      return;
    }
    if (d.k === 'pic') return change({ pic: d.v });
    if (d.k === 'logo') return change({ logo: d.v });
    if (d.k) return change({ [d.k]: d.v });
    if ('mine' in d) { choose(null); return show(tab); }
    if ('default' in d) {
      try { mine = me.sleeve = (await api('/api/me/sleeve', { method: 'PUT', body: JSON.stringify({ sleeve: shown() }) })).sleeve; toast('Saved as your default card back', 'ok'); } catch (err) { toast(err.message, 'error'); }
      show(tab);
    }
  };
  pane.oninput = (e) => {
    const { hex, num } = e.target.dataset || {};
    if (hex) { const v = HEX.exec(e.target.value)?.[1].toLowerCase(); if (v) { if (hex !== 'ink') coloured = true; change({ [hex]: v }); } }
    if (num === 'pic') { const p = cur().pic.replace(/@\d+$/, ''); if (p) change({ pic: `${p}@${e.target.value}` }); else mark(); } else if (num) change({ [num]: Number(e.target.value) });
    if (num) e.target.style.setProperty('--fill', `${e.target.value}%`);
  };
  pane.onchange = (e) => {
    if (e.target.dataset?.file) { const f = e.target.files[0]; e.target.value = ''; if (f) upload(f, e.target.dataset.file); }
    if ('cut' in (e.target.dataset || {})) { cut = e.target.checked; if (last) upload(last.file, 'logo'); }
  };
  pane.ondragover = (e) => { if ([...e.dataTransfer.types].includes('Files')) { e.preventDefault(); pane.classList.add('dropping'); } };
  pane.ondragleave = (e) => { if (!pane.contains(e.relatedTarget)) pane.classList.remove('dropping'); };
  pane.ondrop = (e) => { e.preventDefault(); pane.classList.remove('dropping'); const f = e.dataTransfer.files[0]; if (f) upload(f, tab === 'design' && cur().design === 'picture' ? 'pic' : 'logo'); };
  show(tab); draw();
  return { stop() { stopped = true; for (const k of ['onclick', 'oninput', 'onchange', 'ondragover', 'ondragleave', 'ondrop']) pane[k] = null; pane.classList.remove('dropping'); } };
}
