// The card-centred panels of the stats page (stats.js makes each frame and title, and passes the empty body element):
//   cardsPanel, countersPanel, coloursPanel, bestsPanel, achievementsPanel (box, prof, ctx)
// ctx = { api, esc, icon, getPreview, you } (you: false on somebody else's page). `prof` is GET /api/profile/<id>; server/stats.js documents prof.stats, which may be missing.
// Also colourVerdict and rankCards, pure, for the tests.
import { achievements, isBasic } from './achievements.js';

const nf = (n) => Math.round(n || 0).toLocaleString();
const pc = (a, b) => (b ? Math.round((a / b) * 100) : 0);
const many = (n, one, more = `${one}s`) => `${nf(n)} ${n === 1 ? one : more}`;
const dateOf = (at) => { const d = new Date(at || NaN); return Number.isNaN(+d) ? '' : d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }); };

function start(box) {
  if (!document.querySelector('link[data-stats-parts]')) {
    const l = document.createElement('link');
    l.rel = 'stylesheet'; l.href = new URL('./stats-parts.css', import.meta.url).href; l.dataset.statsParts = '';
    document.head.append(l);
    addEventListener('scroll', hide, { passive: true, capture: true });
  }
  box.classList.add('sp');
}
const empty = (box, icon, title, text) => { box.innerHTML = `<div class="sp-empty">${icon}<b>${title}</b><p>${text}</p></div>`; };

// ---------- tooltip: one for all panels; [data-tip] is "value|what it is", one per line ----------
let tip = null;
const hide = () => { if (tip) tip.hidden = true; };
function tips(box) {
  if (box.dataset.spTips) return;
  box.dataset.spTips = '1';
  const show = (el, x, y) => {
    if (!tip?.isConnected) { tip = document.createElement('div'); tip.className = 'sp-tip'; tip.setAttribute('role', 'presentation'); document.body.append(tip); }
    tip.replaceChildren(...el.dataset.tip.split('\n').map((l) => {
      const [v, ...k] = l.split('|'), row = document.createElement('div'), b = document.createElement('b'), s = document.createElement('span');
      b.textContent = v; s.textContent = k.join('|'); row.append(b, s); return row;
    }));
    tip.hidden = false;
    const w = tip.offsetWidth, h = tip.offsetHeight;
    tip.style.left = `${Math.max(8, Math.min(innerWidth - w - 8, x + 14))}px`;
    tip.style.top = `${y + 18 + h > innerHeight - 8 ? Math.max(8, y - h - 12) : y + 18}px`;
  };
  const at = (e) => e.target.closest?.('[data-tip]');
  box.addEventListener('pointermove', (e) => { const el = e.pointerType !== 'touch' && at(e); if (el) show(el, e.clientX, e.clientY); else hide(); });
  box.addEventListener('pointerleave', hide);
  box.addEventListener('focusin', (e) => { const el = at(e); if (el?.matches(':focus-visible')) { const r = el.getBoundingClientRect(); show(el, r.left, r.bottom - 10); } });
  box.addEventListener('focusout', hide);
  box.addEventListener('click', hide);
}

// ---------- card art ----------
// The initial sits behind the picture, so a card without art (or offline) still looks finished.
const hue = (name) => [...name].reduce((h, c) => (h * 31 + c.codePointAt(0)) % 360, 7);
const artHTML = (ctx, name, id) => `<span class="sp-art" style="--h:${hue(name || '?')}" aria-hidden="true"><i>${ctx.esc([...(name || '?')][0].toUpperCase())}</i>${id && !String(id).startsWith('token:') ? `<img src="/art/${encodeURIComponent(id)}.jpg" alt="" loading="lazy" decoding="async">` : ''}</span>`;
function wireArt(box) {
  for (const img of box.querySelectorAll('.sp-art img, .sp-pip img')) {
    const bad = () => img.remove(), good = () => img.classList.add('in');
    if (img.complete && img.src) (img.naturalWidth ? good : bad)();
    else { img.addEventListener('load', good, { once: true }); img.addEventListener('error', bad, { once: true }); }
  }
}
// [data-open="card name"] opens that card's preview
function wireOpen(box, ctx) {
  if (box.dataset.spOpen) return;
  box.dataset.spOpen = '1';
  box.addEventListener('click', async (e) => {
    const el = e.target.closest('[data-open]');
    if (!el) return;
    const name = el.dataset.open;
    try {
      const pv = await ctx.getPreview?.();
      if (!pv) return;
      const id = el.dataset.cardRef;
      const card = (id && !String(id).startsWith('token:') && await pv.getCardData?.(id)) || await pv.getCardByName(name);
      if (card) pv.openPreview(card, { anchor: el });
    } catch (err) { console.warn(`could not open ${name}: ${err.message}`); }
  });
}

// ---------- 1. cards ----------
const SORTS = [
  ['played', 'Most played', (x) => x.played, (x) => [nf(x.played), x.played === 1 ? 'time' : 'times']],
  ['damage', 'Most damage', (x) => x.damage, (x) => [nf(x.damage), 'damage']],
  ['drawn', 'Most drawn', (x) => x.drawn, (x) => [nf(x.drawn), x.drawn === 1 ? 'card drawn' : 'cards drawn']],
  ['removed', 'Most removed', (x) => x.removed, (x) => [nf(x.removed), 'removed']],
  ['rate', 'Best win rate', (x) => (x.games >= 5 ? x.wins / x.games : 0), (x) => [`${pc(x.wins, x.games)}%`, 'won']],
];
const WHY = { played: 'Play a few cards and they turn up here.', damage: 'Cards that hit a player turn up here.', drawn: 'Cards that draw more cards turn up here.', removed: 'Cards that get rid of opponents’ permanents turn up here.', rate: 'A card needs 5 games before its win rate counts.' };
export function rankCards(cards, by = 'played', basics = false) {
  const val = SORTS.find(([k]) => k === by)[2];
  return Object.entries(cards || {}).filter(([n, c]) => c && (basics || !isBasic(n))).map(([name, c]) => ({ name, card: c.card, ...Object.fromEntries(['played', 'games', 'wins', 'damage', 'drawn', 'removed', 'countered'].map((k) => [k, c[k] || 0])) }))
    .filter((x) => (by === 'rate' ? x.games >= 5 : val(x) > 0)).sort((a, b) => val(b) - val(a) || b.games - a.games || b.played - a.played || a.name.localeCompare(b.name));
}
export function cardsPanel(box, prof, ctx) {
  start(box);
  const all = prof?.stats?.cards || {}, { esc } = ctx;
  if (!Object.keys(all).length) return empty(box, ctx.icon('cards'), 'No cards yet', 'Finish a game and the favourites gather here, with what each one did.');
  const view = { by: 'played', basics: false, more: false };
  box.innerHTML = `<div class="sp-bar">
      <div class="seg sp-seg" role="group" aria-label="Rank cards by">${SORTS.map(([k, label]) => `<button type="button" data-by="${k}">${label}</button>`).join('')}</div>
      <button type="button" class="sp-switch" data-basics aria-pressed="false"><i aria-hidden="true"></i>Basic lands</button>
    </div><div data-list></div>`;
  const list = box.querySelector('[data-list]');
  const draw = () => {
    for (const b of box.querySelectorAll('[data-by]')) { const on = b.dataset.by === view.by; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); }
    box.querySelector('[data-basics]').setAttribute('aria-pressed', view.basics);
    const [, , val, say] = SORTS.find(([k]) => k === view.by), ranked = rankCards(all, view.by, view.basics), top = ranked.length ? val(ranked[0]) : 0;
    if (!ranked.length) return empty(list, ctx.icon('cards'), 'Nothing here yet', WHY[view.by]);
    list.innerHTML = `<ol class="sp-cards${view.more ? ' all' : ''}">${ranked.slice(0, view.more ? 60 : 12).map((x, i) => {
      const [n, unit] = say(x), rate = `${pc(x.wins, x.games)}% won`, side = view.by === 'rate' ? many(x.games, 'game') : rate;
      const facts = [[x.played, 'played'], [x.damage, 'damage to players'], [x.drawn, 'cards drawn'], [x.removed, 'permanents removed'], [x.countered, 'spells countered']].filter(([v]) => v > 0).map(([v, k]) => `${nf(v)}|${k}`);
      return `<li><button type="button" class="sp-card" data-open="${esc(x.name)}"${x.card ? ` data-card-ref="${esc(x.card)}"` : ''} data-tip="${esc([`${pc(x.wins, x.games)}%|won, of ${many(x.games, 'game')} with it`, ...facts].join('\n'))}" aria-label="${esc(`${i + 1}. ${x.name}: ${n} ${unit}, ${side}. Open the card`)}">
        ${artHTML(ctx, x.name, x.card)}<span class="sp-rank">${i + 1}</span>
        <span class="sp-cap"><span class="sp-name">${esc(x.name)}</span><span class="sp-nums"><b>${n}</b> ${unit}<em>${side}</em></span><span class="sp-line"><i style="width:${Math.max(2, (val(x) / (top || 1)) * 100)}%"></i></span></span>
      </button></li>`;
    }).join('')}</ol>${ranked.length > 9 ? `<button type="button" class="btn sm ghost sp-more" data-n="${ranked.length}" data-more aria-expanded="${view.more}">${view.more ? 'Show fewer' : ranked.length > 60 ? 'Show the top 60' : `Show all ${ranked.length}`}</button>` : ''}`;
    wireArt(list);
  };
  box.onclick = (e) => {
    const by = e.target.closest('[data-by]');
    if (by) view.by = by.dataset.by;
    else if (e.target.closest('[data-basics]')) view.basics = !view.basics;
    else if (e.target.closest('[data-more]')) { view.more = !view.more; draw(); return box.querySelector('[data-more]')?.focus({ preventScroll: view.more }); }
    else return;
    draw();
  };
  tips(box); wireOpen(box, ctx);
  draw();
}

// ---------- 2. counterspells ----------
export function countersPanel(box, prof, ctx) {
  start(box);
  const mine = ctx.you !== false, s = prof?.stats || {}, { esc } = ctx, tried = s.countersTried || 0, won = s.countersWon || 0, lost = s.countersLost || 0;
  if (!tried && !won && !lost) return empty(box, ctx.icon('wand'), 'Nobody has said no yet', 'Every spell countered, on either side, is kept count of here.');
  // a permanent's ability can counter too, so there may be more hits than counterspells cast
  const hit = Math.min(won, tried), share = tried ? hit / tried : 0, R = 52, C = 2 * Math.PI * R;
  const fav = Object.entries(s.cards || {}).filter(([, c]) => c?.countered > 0).sort((a, b) => b[1].countered - a[1].countered || b[1].played - a[1].played)[0];
  const row = (cls, n, label) => `<li class="${cls}"><i aria-hidden="true"></i><b>${nf(n)}</b><span>${label}</span></li>`;
  box.innerHTML = `<div class="sp-counters">
    <div class="sp-ring" tabindex="0" role="img" aria-label="${tried ? `${pc(hit, tried)}% of ${mine ? 'your' : 'their'} counterspells countered something: ${hit} of ${tried}` : 'No counterspells cast'}" data-tip="${tried ? `${nf(hit)}|countered something\n${nf(tried - hit)}|didn’t` : '0|counterspells cast'}">
      <svg viewBox="0 0 120 120" aria-hidden="true"><circle class="t" cx="60" cy="60" r="${R}"/>${share ? `<circle class="v" cx="60" cy="60" r="${R}" style="--c:${C.toFixed(1)}" stroke-dasharray="${(C * share).toFixed(1)} ${C.toFixed(1)}"/>` : ''}</svg>
      <span><b>${tried ? `${pc(hit, tried)}%` : '–'}</b><small>${tried ? 'landed' : 'none cast'}</small></span>
    </div>
    <ul class="sp-key">${row('cast', tried, tried === 1 ? 'counterspell cast' : 'counterspells cast')}${row('won', won, `${won === 1 ? 'spell' : 'spells'} ${mine ? 'you' : 'they'} countered`)}${row('lost', lost, `${lost === 1 ? 'spell' : 'spells'} of ${mine ? 'yours' : 'theirs'} countered`)}</ul>
  </div>${won > tried ? '<p class="sp-note">Abilities that counter spells are in the count too.</p>' : ''}
  ${fav ? `<button type="button" class="sp-fav" data-open="${esc(fav[0])}"${fav[1].card ? ` data-card-ref="${esc(fav[1].card)}"` : ''}>${artHTML(ctx, fav[0], fav[1].card)}<span><small>${mine ? 'Your' : 'Their'} favourite “no”</small><b>${esc(fav[0])}</b><em>${many(fav[1].countered, 'spell')} countered</em></span></button>` : ''}`;
  wireArt(box); tips(box); wireOpen(box, ctx);
}

// ---------- 3. colours ----------
const COLOURS = [['W', 'White'], ['U', 'Blue'], ['B', 'Black'], ['R', 'Red'], ['G', 'Green'], ['C', 'Colourless']];
const PAIRS = ['WU', 'UB', 'BR', 'RG', 'GW', 'WB', 'UR', 'BG', 'RW', 'GU'];
export function colourVerdict(colours) {
  const n = (c) => Math.max(0, colours?.[c] || 0), word = (c) => COLOURS.find(([k]) => k === c)[1].toLowerCase();
  const sorted = ['W', 'U', 'B', 'R', 'G'].map((c) => [c, n(c)]).sort((a, b) => b[1] - a[1]), sum = sorted.reduce((t, x) => t + x[1], 0);
  if (!sum && !n('C')) return null;
  if (n('C') > sum) return sum ? 'Mostly colourless' : 'All colourless';
  const share = (i) => sorted[i][1] / sum, [a, b, c] = sorted.map((x) => x[0]);
  if (share(0) === 1) return `All ${word(a)}`;
  if (share(0) >= .85) return `Almost all ${word(a)}`;
  if (share(0) + share(1) >= .7 && share(1) >= .2) return `${share(0) + share(1) === 1 ? 'All' : 'Mostly'} ${[...PAIRS.find((p) => p.includes(a) && p.includes(b))].map(word).join('-')}`;
  if (share(0) >= .5) return `Mostly ${word(a)}, with some ${word(b)}`;
  if (share(4) >= .1) return 'A bit of everything';
  if (share(0) + share(1) + share(2) >= .8) return `Mostly ${word(a)}, ${word(b)} and ${word(c)}`;
  return `A mix, leaning ${word(a)}`;
}
export function coloursPanel(box, prof, ctx) {
  start(box);
  const c = prof?.stats?.colours || {}, verdict = colourVerdict(c);
  if (!verdict) return empty(box, ctx.icon('wand'), 'No colours yet', 'The first spells cast will show which colours come out on top.');
  const top = Math.max(...COLOURS.map(([k]) => c[k] || 0)), sum = COLOURS.reduce((t, [k]) => t + (c[k] || 0), 0);
  box.innerHTML = `<p class="sp-verdict">${verdict}</p><ul class="sp-colours">${COLOURS.map(([k, name]) => {
    const n = c[k] || 0;
    return `<li tabindex="0" data-tip="${nf(n)}|${name.toLowerCase()} ${n === 1 ? 'spell' : 'spells'}\n${pc(n, sum)}%|of the colours cast" aria-label="${name}: ${many(n, 'spell')}, ${pc(n, sum)}%">
      <span class="sp-pip"><img src="/symbols/${k}.svg" alt="" width="20" height="20"></span><span class="sp-letter">${k}</span><span class="sp-cname">${name}</span>
      <span class="sp-track"><i class="${n ? '' : 'none'}" style="--w:${n / top};--mc:var(--mana-${k.toLowerCase()})"></i><b>${nf(n)}</b></span></li>`;
  }).join('')}</ul><p class="sp-note">A spell of two colours counts once for each.</p>`;
  wireArt(box); tips(box);
}

// ---------- 4. personal bests ----------
const BESTS = [
  ['hit', 'Biggest hit', 'damage', 'fist'], ['damage', 'Most damage in a game', 'damage', 'flame'], ['spells', 'Most spells in a game', 'spells', 'spark'], ['drawn', 'Most cards in a game', 'cards', 'fan'],
  ['life', 'Highest life', 'life', 'heart'], ['quick', 'Fastest win', 'turn', 'bolt'], ['close', 'Closest win', 'life left', 'thread'], ['long', 'Longest game', 'turns', 'hourglass'],
];
export function bestsPanel(box, prof, ctx) {
  start(box);
  const best = prof?.stats?.best || {}, { esc } = ctx, have = BESTS.filter(([k]) => best[k]?.n != null);
  if (!have.length) return empty(box, ctx.icon('seal'), 'No records to beat', 'The first finished game starts the records.');
  box.innerHTML = `<ul class="sp-bests">${have.map(([k, label, unit, g]) => {
    const b = best[k], what = b.name || b.deck, date = dateOf(b.at), tag = b.name ? 'button' : 'div';
    return `<li><${tag} class="sp-best"${b.name ? ` type="button" data-open="${esc(b.name)}"${b.card ? ` data-card-ref="${esc(b.card)}"` : ''}` : ''}>
      ${b.name ? artHTML(ctx, b.name, b.card) : ''}<span class="sp-bl">${glyph(g)}${label}</span>
      <span class="sp-bn">${k === 'quick' ? `<small>turn</small> <b>${nf(b.n)}</b>` : `<b>${nf(b.n)}</b> <small>${b.n === 1 ? unit.replace(/s$/, '') : unit}</small>`}</span>
      <span class="sp-bw">${what ? esc(what) : '&nbsp;'}</span><span class="sp-bd">${b.name && b.deck ? `${esc(b.deck)} · ` : ''}${date}</span></${tag}></li>`;
  }).join('')}</ul>`;
  wireArt(box); tips(box); wireOpen(box, ctx);
}

// ---------- 5. achievements ----------
// Our own line drawings, on a 24 box
const G = {
  sword: '<path d="M18.5 3.5 9 13M18.5 3.5l.3 3.6-7.6 7.6M18.5 3.5l-3.6-.3L7.3 10.8M6 11.5l6.5 6.5M8.6 15.4 4.5 19.5"/>',
  ten: '<path d="M5 5v14M9 5v14M13 5v14M17 5v14M3 16 19.5 8"/>',
  laurel: '<path d="M12 20c-5 0-8-4-7.5-10M12 20c5 0 8-4 7.5-10M4.5 10c2 .4 2.8 1.8 2.5 3.5M19.5 10c-2 .4-2.8 1.8-2.5 3.5M5.5 15c2-.4 3.3.5 3.8 2.3M18.5 15c-2-.4-3.3.5-3.8 2.3"/><path d="m12 4 1.3 2.7 2.9.4-2.1 2 .5 2.9L12 10.6 9.4 12l.5-2.9-2.1-2 2.9-.4Z"/>',
  mug: '<path d="M5 8h11v10a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V8ZM16 10.5h2a2 2 0 0 1 2 2v2a2 2 0 0 1-2 2h-2M8.5 11.5v5M12.5 11.5v5M5 8c0-2 1.5-3 3-2.5C9 3.5 12 3.5 13 5.5c1.8-.3 3 .7 3 2.5"/>',
  helm: '<path d="M5 20V11a7 7 0 0 1 14 0v9l-5-1.5V13h-4v5.5L5 20ZM12 4V2.5M10 13l-3-1M14 13l3-1"/>',
  moon: '<path d="M19 14.5A8 8 0 1 1 10 4a6.5 6.5 0 0 0 9 10.5Z"/><path d="M17 4v4M15 6h4"/>',
  flame: '<path d="M12 21c-4 0-6.5-2.7-6.5-6.2C5.5 10.5 10 8.5 10.5 3c4 2 4.5 5.5 4 8 1.2-.4 1.8-1.3 2-2.5 1.3 1.7 2 3.7 2 6.3 0 3.5-2.5 6.2-6.5 6.2Z"/><path d="M12 21c-1.7 0-2.7-1.2-2.7-2.8 0-1.7 1.7-2.5 2.7-4.2 1 1.7 2.7 2.5 2.7 4.2 0 1.6-1 2.8-2.7 2.8Z"/>',
  comet: '<circle cx="16" cy="8" r="4"/><path d="M12.5 10 3.5 15M14 11.5 7 20M11.8 7.5 4 9.5"/>',
  spring: '<path d="M4 6l5 12 4-9 3 6 4-10M16.5 5.5 20 5l.7 3.5"/>',
  thread: '<path d="M12 2.5v5M12 7.5c-3 0-3.5 2-3 3.5"/><path d="M12 20.5c-4-2.8-6-4.8-6-7.3A3 3 0 0 1 12 12a3 3 0 0 1 6 1.2c0 2.5-2 4.5-6 7.3Z"/>',
  bolt: '<path d="M13.5 2.5 5 13.5h6l-1 8 8.5-11.5h-6l1-7.5Z"/>',
  hourglass: '<path d="M6 3h12M6 21h12M7.5 3v3.5c0 2.5 4.5 4 4.5 5.5s-4.5 3-4.5 5.5V21M16.5 3v3.5c0 2.5-4.5 4-4.5 5.5s4.5 3 4.5 5.5V21M10 18.5h4"/>',
  fist: '<path d="m12 2.5 1.8 5 4.7-2.4-2.4 4.7 5 2.2-5 1.8 2.4 4.7-4.7-2.4-1.8 5-1.8-5-4.7 2.4 2.4-4.7-5-1.8 5-2.2-2.4-4.7 4.7 2.4Z"/>',
  mountain: '<path d="M2.5 19.5 9.5 6l4 7.5 2-3.5 6 9.5h-19ZM7.5 10l2 1.5 2-1.7"/>',
  ball: '<circle cx="8.5" cy="15.5" r="5"/><path d="M12 12l3-3M14 7.5l2.5 2.5M16 8.5c1-2.5 2.5-3 4.5-2M19 2.5v1.3M21.5 9.5l-1-.8"/>',
  heart: '<path d="M12 20c-5.5-3.8-8.5-6.8-8.5-10.5A4.5 4.5 0 0 1 12 7.5a4.5 4.5 0 0 1 8.5 2c0 3.7-3 6.7-8.5 10.5ZM12 11v5M9.5 13.5h5"/>',
  hand: '<path d="M7 12.5V6.3a1.3 1.3 0 0 1 2.6 0V11M9.6 11V4.3a1.3 1.3 0 0 1 2.6 0V11M12.2 11V5.3a1.3 1.3 0 0 1 2.6 0V12M14.8 12V8.3a1.3 1.3 0 0 1 2.6 0V15c0 3.5-2 6-5.4 6-2.8 0-4.2-1.3-5.5-3.5L4.3 13.6c-.6-1.2.9-2.2 1.8-1.2L7 13.5"/>',
  wall: '<path d="M12 2.8 19.5 5.5v5.7c0 4.7-3 8-7.5 10-4.5-2-7.5-5.3-7.5-10V5.5L12 2.8Z"/><path d="m9 9 6 6M15 9l-6 6"/>',
  chain: '<path d="M10 14a3.5 3.5 0 0 0 5 0l3.5-3.5a3.5 3.5 0 0 0-5-5L12.5 6.5M14 10a3.5 3.5 0 0 0-5 0l-3.5 3.5a3.5 3.5 0 0 0 5 5l1-1"/>',
  spark: '<path d="M12 3c.6 5.5 3.5 8.4 9 9-5.5.6-8.4 3.5-9 9-.6-5.5-3.5-8.4-9-9 5.5-.6 8.4-3.5 9-9Z"/><path d="M19 3v3M17.5 4.5h3"/>',
  fan: '<path d="m3.5 9.5 5-2.8 6 10.5-3.5 2a1.5 1.5 0 0 1-2-.6L3.5 9.5Z"/><path d="m8.5 6.7 1.5-2.7 6 1.5-2.3 10.3M16 6l4.5 2-4.5 10.5-3.5.2"/>',
  oak: '<path d="M12 21v-8M12 16l-3-2.5M12 15l3-2"/><path d="M8 14.5a4 4 0 0 1-2.5-7A4.5 4.5 0 0 1 12 4a4.5 4.5 0 0 1 6.5 3.5 4 4 0 0 1-2.5 7H8ZM8.5 21h7"/>',
  broom: '<path d="M19.5 3.5 12 11M9 10.5l4.5 4.5-1 1.5C11 19 8 20.5 3.5 20.5 3.5 16 5 13 7.5 11.5l1.5-1ZM7 20l2.5-3.5M4.5 17.5 7.5 15"/>',
  five: '<circle cx="12" cy="5" r="2.2"/><circle cx="18.7" cy="9.9" r="2.2"/><circle cx="16.1" cy="17.7" r="2.2"/><circle cx="7.9" cy="17.7" r="2.2"/><circle cx="5.3" cy="9.9" r="2.2"/>',
  vial: '<path d="M9 3h6M10 3v6l-4.5 8.5A2.3 2.3 0 0 0 7.5 21h9a2.3 2.3 0 0 0 2-3.5L14 9V3M7.3 14.5h9.4"/><path d="M10.5 17.5h.01M13.5 18.2h.01"/>',
  crown: '<path d="m3.5 8 4.3 4L12 5l4.2 7 4.3-4-2 10.5h-13L3.5 8ZM6 21h12"/>',
  book: '<path d="M12 6.5C10 5 7 4.5 3.5 5v13.5c3.5-.5 6.5 0 8.5 1.5 2-1.5 5-2 8.5-1.5V5C17 4.5 14 5 12 6.5ZM12 6.5V20M6.5 9c1 0 2 .2 3 .6M6.5 12.5c1 0 2 .2 3 .6"/>',
  duel: '<path d="M4 4l12.5 12.5M20 4 7.5 16.5M14 18.5l4.5-4.5M10 18.5 5.5 14M17 17l3 3M7 17l-3 3"/>',
  tools: '<path d="M3.5 9.5h17V19a1 1 0 0 1-1 1h-15a1 1 0 0 1-1-1V9.5ZM8.5 9.5V6a1.5 1.5 0 0 1 1.5-1.5h4A1.5 1.5 0 0 1 15.5 6v3.5M3.5 14h6.5M14 14h6.5M10 12.5h4v3h-4z"/>',
  table: '<ellipse cx="12" cy="11" rx="6" ry="3.5"/><path d="M12 14.5V20M8.5 20h7"/><circle cx="12" cy="4" r="1.5"/><circle cx="3.5" cy="12" r="1.5"/><circle cx="20.5" cy="12" r="1.5"/>',
};
const FACE = { 'first-blood': 'sword', 'ten-down': 'ten', 'fifty-up': 'laurel', regular: 'mug', veteran: 'helm', 'game-night': 'moon', 'hot-hand': 'flame', unstoppable: 'comet', 'bounce-back': 'spring', 'by-a-thread': 'thread', blitz: 'bolt', marathon: 'hourglass', 'big-swing': 'fist', colossal: 'mountain', 'wrecking-ball': 'ball', 'high-life': 'heart', no: 'hand', 'absolutely-not': 'wall', 'chain-reaction': 'chain', spellslinger: 'spark', 'card-shark': 'fan', 'old-faithful': 'oak', 'clean-up': 'broom', 'all-five': 'five', toxic: 'vial', commanding: 'crown', librarian: 'book', 'old-rivals': 'duel', toolbox: 'tools', 'every-table': 'table' };
const glyph = (k) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${G[k] || G.spark}</svg>`;
// A struck coin: bronze has a plain edge, silver a milled one, gold a sunburst.
const burst = (n, r1, r2) => Array.from({ length: n * 2 }, (_, i) => { const a = (Math.PI * i) / n - Math.PI / 2, r = i % 2 ? r2 : r1; return `${(32 + r * Math.cos(a)).toFixed(1)},${(32 + r * Math.sin(a)).toFixed(1)}`; }).join(' ');
const EDGE = { 1: '<circle cx="32" cy="32" r="28.5"/>', 2: `<polygon points="${burst(28, 30.5, 28)}"/>`, 3: `<polygon points="${burst(16, 31.5, 26)}"/>` };
const medal = (x) => `<svg class="sp-medal" viewBox="0 0 64 64" aria-hidden="true"><g class="e">${EDGE[x.tier]}</g><circle class="f" cx="32" cy="32" r="22.5"/><circle class="r" cx="32" cy="32" r="22.5"/><path class="s" d="M14.5 25a19 19 0 0 1 24-11"/><g class="g" transform="translate(18.5 18.5) scale(1.125)" fill="none" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${G[FACE[x.id]] || G.spark}</g></svg>`;
const TIER = { 1: 'Bronze', 2: 'Silver', 3: 'Gold' };

export function achievementsPanel(box, prof, ctx) {
  start(box);
  const all = achievements(prof), { esc } = ctx;
  const got = all.filter((x) => x.done).sort((a, b) => b.tier - a.tier), left = all.filter((x) => !x.done).sort((a, b) => b.at / b.need - a.at / a.need || !!b.note - !!a.note || a.tier - b.tier);
  const next = left.find((x) => x.need > 1 && x.at);
  const says = !got.length ? (next ? 'The first is on its way.' : 'All still to play for. The first one only takes a win.') : !left.length ? 'Every last one. Nothing left to prove.' : next ? `Next up: ${next.title}, ${nf(next.need - next.at)} to go` : `${left.length} still to find`;
  const tile = (x) => `<li class="sp-ach t${x.tier}${x.done ? ' done' : ''}">${medal(x)}<div><b>${esc(x.title)}<span class="sr-only"> (${TIER[x.tier]}, ${x.done ? 'earned' : 'not yet earned'})</span></b><p>${esc(x.text)}</p>${x.done ? '' : x.need > 1
    ? `<div class="sp-prog"><span role="progressbar" aria-label="${esc(x.title)}" aria-valuemin="0" aria-valuemax="${x.need}" aria-valuenow="${x.at}"><i style="width:${(x.at / x.need) * 100}%"></i></span><em>${nf(x.at)} of ${nf(x.need)}</em></div>`
    : `<em class="sp-hint">${esc(x.note || 'Not yet')}</em>`}</div></li>`;
  const tally = [3, 2, 1].map((t) => { const of = all.filter((x) => x.tier === t); return `<li class="t${t}"><i aria-hidden="true"></i>${TIER[t]} <b>${of.filter((x) => x.done).length}</b> of ${of.length}</li>`; }).join('');
  box.innerHTML = `<div class="sp-total"><p class="sp-count"><b>${got.length}</b> of ${all.length}</p><div><p>${esc(says)}</p><span class="sp-line"><i style="width:${(got.length / all.length) * 100}%"></i></span></div><ul>${tally}</ul></div>
    ${got.length ? `<h3 class="sp-h">Earned</h3><ul class="sp-achs">${got.map(tile).join('')}</ul>` : ''}${left.length ? `<h3 class="sp-h">Still to earn</h3><ul class="sp-achs">${left.map(tile).join('')}</ul>` : ''}`;
}
