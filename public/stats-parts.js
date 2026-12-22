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
  unknown: '<path d="M8.5 9a3.6 3.6 0 1 1 5.6 3c-1.4.9-2.1 1.6-2.1 3.2M12 19v.01"/>',
  dove: '<path d="M4 13c3 .5 4.5-.5 6-3 .8-3.5 3-5.5 6-5.5 0 1 .5 1.700 1.500 2L20.500 8l-2.500 1.500c0 5-3 8-8 8L6 20.500l.5-3.700C5 16 4.200 14.700 4 13ZM10 10c1.500 1.500 3.500 2 5.500 1.500"/>',
  mirror: '<path d="M12 2.800 19 6v6c0 4.300-2.800 7.300-7 9.200-4.200-1.900-7-4.900-7-9.200V6l7-3.200Z"/><path d="M9 12.500 14 7.500M11 15l3.500-3.500"/>',
  grave: '<path d="M6.500 20V10a5.500 5.500 0 0 1 11 0v10M4 20h16M12 8v6M9.500 10.500h5"/>',
  glass: '<path d="M7 3.500h10l-1.200 17H8.200L7 3.500ZM7.600 12c1.500-1 3 1 4.500 0s3-1 4.300 0"/>',
  coin: '<ellipse cx="12" cy="7.500" rx="7" ry="3"/><path d="M5 7.500v4c0 1.700 3.100 3 7 3s7-1.300 7-3v-4M8.500 18.500l-1.500 2M15.500 18.500l1.500 2M12 18.500V21"/>',
  empty: '<path d="M5 6h10l4 4v9H5V6ZM15 6v4h4" stroke-dasharray="2.200 2"/>',
  curtain: '<path d="M3.500 4h17M5 4c0 6-.5 10-1.500 14 3-.5 5-4 5.500-14M19 4c0 6 .5 10 1.500 14-3-.5-5-4-5.500-14M8 20h8"/>',
  prism: '<path d="M12 4 19 17H5L12 4ZM2.500 11.500l6 .5M14.500 10.500l7-2M15.300 12l6.200 0M16.200 13.700l5.300 2"/>',
  fork: '<path d="M7 3v5a2.500 2.500 0 0 0 5 0V3M9.500 3v18M16.500 21V12.500M16.500 12.500c-2 0-2.500-2-2-9.500 3 1 4 4.500 4 9.500h-2Z"/>',
  house: '<path d="m3.500 11.500 8.500-7 8.500 7M6 10v10h12V10M10.500 20v-5.500h3V20"/>',
  blade: '<path d="M12 2.500 14 6v9h-4V6l2-3.500ZM7 15h10M12 15v5M10.500 21h3"/>',
  robot: '<path d="M6 8.500h12v9H6v-9ZM12 8.500V5M12 4.500v.01M9.500 12v1M14.500 12v1M9.500 15.500h5M3.500 11.500v3M20.500 11.500v3M9 20.500h6"/>',
  twin: '<circle cx="8" cy="9" r="4.500"/><circle cx="16" cy="15" r="4.500"/><path d="m6.500 7.500 3 3M9.500 7.500l-3 3M14.500 13.500l3 3M17.500 13.500l-3 3"/>',
  mask: '<path d="M3.500 8c3-1.500 6-1 8.500.5C14.500 7 17.500 6.500 20.500 8c.3 5-2 8-5 8-1.500 0-2.500-1-3.500-2.500C11 15 10 16 8.500 16c-3 0-5.300-3-5-8ZM7 10.500l2.500 1M17 10.500l-2.500 1"/>',
  pawns: '<circle cx="12" cy="6.500" r="2.500"/><path d="M9 18c0-4 1.500-5 1.500-7.500h3c0 2.500 1.500 3.500 1.500 7.500H9ZM7.500 21h9M4.500 18c0-2.500 1-3.500 1.200-5M19.500 18c0-2.500-1-3.500-1.200-5M5.500 10.500v.01M18.500 10.500v.01"/>',
  nope: '<circle cx="12" cy="12" r="8.500"/><path d="M8 14.500V9.500l4 5v-5M15.500 9.500v3M15.500 14.700v.01"/>',
  cloud: '<path d="M7 14.500a4 4 0 0 1 .3-8A5.500 5.500 0 0 1 17.500 8a3.500 3.500 0 0 1-.5 6.500H7ZM9 17l-1 3M13 17l-1 3M17 17l-1 3"/>',
  rocket: '<path d="M12 2.500c3 2.500 4 6 4 9.500l-1.500 4h-5L8 12c0-3.500 1-7 4-9.500ZM12 8.500v.01M8 12l-3 3.500V19l4.500-3M16 12l3 3.500V19l-4.500-3M11 18.500l1 3 1-3"/>',
  wave: '<path d="M3 17c4 0 4.500-11 11-11 3 0 4.500 2 4.500 4-1.500-1.200-4-.8-4 1.500 0 3 3 4 6.500 4M3 20.500h18"/>',
  loop: '<path d="M18.500 8A8 8 0 1 0 20 12.500M18.700 3.500V8h-4.500M12 8v4.500l3 1.800"/>',
  kin: '<circle cx="7" cy="7" r="2.300"/><circle cx="17" cy="7" r="2.300"/><circle cx="12" cy="13" r="1.900"/><path d="M3 18c0-4 1.500-6 4-6 1 0 1.800.4 2.300 1M21 18c0-4-1.500-6-4-6-1 0-1.800.4-2.300 1M8.500 20.500c0-3 1.300-4 3.500-4s3.500 1 3.500 4"/>',
  crowd: '<path d="M4 8v.01M9.300 6v.01M14.700 6v.01M20 8v.01M6.500 12v.01M12 11v.01M17.500 12v.01M4 16.500v.01M9.300 16.500v.01M14.700 16.500v.01M20 16.500v.01" stroke-width="3.200"/>',
  giant: '<circle cx="12" cy="4.500" r="2"/><path d="M12 8c-4 0-6 1.500-7 6l2.500.5L9 12v8.500h2V16h2v4.500h2V12l1.500 2.500L19 14c-1-4.500-3-6-7-6ZM3 21h18"/>',
  star3: '<path d="m12 3 1.300 2.700 2.900.4-2.100 2 .5 2.900-2.600-1.400L9.400 11l.5-2.900-2.100-2 2.900-.4L12 3ZM6 13l1 2 2.200.3-1.600 1.500.4 2.200-2-1-2 1 .4-2.200-1.600-1.500L5 15l1-2ZM18 13l1 2 2.200.3-1.600 1.500.4 2.200-2-1-2 1 .4-2.200-1.600-1.500L17 15l1-2Z"/>',
  sack: '<path d="M9 3.500h6L13.500 7h-3L9 3.500ZM10.500 7C6.500 9 4.500 12.500 4.500 16c0 3 2 4.500 7.500 4.500s7.500-1.500 7.500-4.500c0-3.500-2-7-6-9M12 11v6M14 12.200c-1.200-1-4-.6-4 .6 0 1.500 4 .9 4 2.500 0 1.300-3 1.600-4 .5"/>',
  stack: '<path d="M6 17.500h12v3H6v-3ZM5 13h12v3H5v-3ZM7 8.500h12v3H7v-3ZM6 4h12v3H6V4Z"/>',
  foot: '<path d="M4 15c3 0 5-1 6-4V4.500h5V12c1.500 2 5 1.500 5 4.500V19H4v-4ZM4 21h16"/>',
  leaf: '<path d="M4.500 5h11l4 4v10h-15V5ZM15.500 5v4h4M8 15.500l6-5M12 10.500h2v2"/>',
  skull: '<path d="M5 11a7 7 0 0 1 14 0c0 2.500-1 4-2.500 5v3.500h-9V16C6 15 5 13.500 5 11ZM10.500 19.500V17M13.500 19.500V17M9 11.500v.6M15 11.500v.6M12 13.500l-.7 1.300h1.400L12 13.500Z"/>',
  down: '<path d="M4 20h16M6 17l5-2.500M18 17l-5-2.500M8 5l3 5M16 5l-3 5M12 3.500V10M5.500 11.500 10 13M18.500 11.500 14 13"/>',
  owl: '<path d="M5 4.500c1.500 1.200 3 1.500 7 1.500s5.500-.3 7-1.500c.5 2 .5 4 0 6 .5 6-2 10-7 10s-7.500-4-7-10c-.5-2-.5-4 0-6Z"/><circle cx="9" cy="10.500" r="2"/><circle cx="15" cy="10.500" r="2"/><path d="m11.300 13 .7 1.500.7-1.500"/>',
};
const FACE = { pacifist: 'dove', 'not-a-scratch': 'mirror', 'back-from-the-dead': 'grave', 'glass-half-full': 'glass', shoestring: 'coin', 'nothing-left': 'empty', 'empty-stage': 'curtain', 'full-spectrum': 'prism', 'peasants-revolt': 'fork', 'nobody-home': 'house', highlander: 'blade', 'machine-breaker': 'robot', 'double-kill': 'twin', 'stolen-thunder': 'mask', 'token-gesture': 'pawns', 'no-you': 'nope', 'storm-warning': 'cloud', 'to-the-moon': 'rocket', 'clean-sweep': 'wave', 'groundhog-day': 'loop', 'family-reunion': 'kin', 'the-horde': 'crowd', 'absolute-unit': 'giant', 'war-council': 'star3', 'grand-heist': 'sack', hoarder: 'stack', 'own-goal': 'foot', 'paper-cut': 'leaf', overkill: 'skull', 'everybody-loses': 'down', 'night-shift': 'owl', 'first-blood': 'sword', 'ten-down': 'ten', 'fifty-up': 'laurel', regular: 'mug', veteran: 'helm', 'game-night': 'moon', 'hot-hand': 'flame', unstoppable: 'comet', 'bounce-back': 'spring', 'by-a-thread': 'thread', blitz: 'bolt', marathon: 'hourglass', 'big-swing': 'fist', colossal: 'mountain', 'wrecking-ball': 'ball', 'high-life': 'heart', no: 'hand', 'absolutely-not': 'wall', 'chain-reaction': 'chain', spellslinger: 'spark', 'card-shark': 'fan', 'old-faithful': 'oak', 'clean-up': 'broom', 'all-five': 'five', toxic: 'vial', commanding: 'crown', librarian: 'book', 'old-rivals': 'duel', toolbox: 'tools', 'every-table': 'table' };
const glyph = (k) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${G[k] || G.spark}</svg>`;
// A struck coin: bronze has a plain edge, silver a milled one, gold a sunburst.
const burst = (n, r1, r2) => Array.from({ length: n * 2 }, (_, i) => { const a = (Math.PI * i) / n - Math.PI / 2, r = i % 2 ? r2 : r1; return `${(32 + r * Math.cos(a)).toFixed(1)},${(32 + r * Math.sin(a)).toFixed(1)}`; }).join(' ');
const EDGE = { 1: '<circle cx="32" cy="32" r="28.5"/>', 2: `<polygon points="${burst(28, 30.5, 28)}"/>`, 3: `<polygon points="${burst(16, 31.5, 26)}"/>` };
const medal = (x, quiet = false) => `<svg class="sp-medal" viewBox="0 0 64 64" aria-hidden="true"><g class="e">${EDGE[x.tier]}</g><circle class="f" cx="32" cy="32" r="22.5"/><circle class="r" cx="32" cy="32" r="22.5"/><path class="s" d="M14.5 25a19 19 0 0 1 24-11"/><g class="g" transform="translate(18.5 18.5) scale(1.125)" fill="none" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${G[quiet ? 'unknown' : FACE[x.id]] || G.spark}</g></svg>`;
const TIER = { 1: 'Bronze', 2: 'Silver', 3: 'Gold' };

export function achievementsPanel(box, prof, ctx) {
  start(box);
  const all = achievements(prof), { esc } = ctx;
  const got = all.filter((x) => x.done).sort((a, b) => b.tier - a.tier), left = all.filter((x) => !x.done).sort((a, b) => b.at / b.need - a.at / a.need || !!b.note - !!a.note || a.tier - b.tier);
  const next = left.find((x) => x.need > 1 && x.at);
  const says = !got.length ? (next ? 'The first is on its way.' : 'All still to play for. The first one only takes a win.') : !left.length ? 'Every last one. Nothing left to prove.' : next ? `Next up: ${next.title}, ${nf(next.need - next.at)} to go` : `${left.length} still to find`;
  const under = (x) => (x.done || x.kind !== 'career' ? '' : x.need > 1
    ? `<div class="sp-prog"><span role="progressbar" aria-label="${esc(x.title)}" aria-valuemin="0" aria-valuemax="${x.need}" aria-valuenow="${x.at}"><i style="width:${(x.at / x.need) * 100}%"></i></span><em>${nf(x.at)} of ${nf(x.need)}</em></div>`
    : `<em class="sp-hint">${esc(x.note || 'Not yet')}</em>`);
  const tile = (x) => { // a secret says only its hint until it's earned
    const quiet = x.kind === 'secret' && !x.done, title = quiet ? 'Secret' : x.title;
    return `<li class="sp-ach t${x.tier}${x.done ? ' done' : ''}">${medal(x, quiet)}<div><b>${esc(title)}<span class="sr-only"> (${TIER[x.tier]}, ${x.done ? 'earned' : 'not yet earned'})</span></b><p>${quiet ? `<i>${esc(x.hint)}</i>` : esc(x.text)}</p>${under(x)}</div></li>`;
  };
  const tally = [3, 2, 1].map((t) => { const of = all.filter((x) => x.tier === t); return `<li class="t${t}"><i aria-hidden="true"></i>${TIER[t]} <b>${of.filter((x) => x.done).length}</b> of ${of.length}</li>`; }).join('');
  const group = (h, list) => (list.length ? `<h3 class="sp-h">${h}</h3><ul class="sp-achs">${list.map(tile).join('')}</ul>` : '');
  const kind = (k) => left.filter((x) => x.kind === k);
  box.innerHTML = `<div class="sp-total"><p class="sp-count"><b>${got.length}</b> of ${all.length}</p><div><p>${esc(says)}</p><span class="sp-line"><i style="width:${(got.length / all.length) * 100}%"></i></span></div><ul>${tally}</ul></div>
    ${group('Earned', got)}${group('In a single game', kind('feat'))}${group('Secrets', kind('secret'))}${group('Over time', kind('career'))}`;
}
