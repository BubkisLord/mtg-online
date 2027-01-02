// The stats page: everything a player's record holds (GET /api/profile/<id>, server/stats.js), for you or a friend.
//   initStats(ctx)        ctx: { api, show, getPreview, modeName, ME, getDecks, watch }
//   openStats(id, tab)    the screen (#stats); you, unless told otherwise. tab: 'games', 'achievements' or 'replays'
// This file draws the page and what it says of the games; stats-parts.js fills the parts about cards, counterspells,
// colours, bests and achievements. Charts are plain HTML and SVG: brass is you, blue whoever beat you.
import { esc, icon, avatar } from './settings.js';
import { deckThumb } from './decks.js';
import { ask, canAsk, refreshPeople } from './people.js';
import { rateAxis } from './rate-axis.js';
import { emptyArt, arrive } from './kit.js';
import { achievements } from './achievements.js';

const $ = (id) => document.getElementById(id);
const WEEKS = 26, FEW = 5, ROWS = 4, GAMES = 30, RANGES = [20, 50, Infinity];
const TABS = [['games', 'Games'], ['achievements', 'Achievements'], ['replays', 'Replays']];
let ctx = null, seq = 0, who = null, prof = null, more = {}, tab = 'games', range = RANGES[0], rival = null; // rival: the Replays tab shows only games against them

const num = (n) => Math.round(Number(n) || 0).toLocaleString();
const count = (n, one, many = `${one}s`) => `${num(n)} ${n === 1 ? one : many}`;
const rate = (w, g) => (g ? Math.round((w / g) * 100) : 0);
const dateOf = (at, opts = { day: 'numeric', month: 'short', year: 'numeric' }) => new Date(at).toLocaleDateString(undefined, opts);
const dayKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const span = (ms) => { const m = Math.round(ms / 60000), h = Math.floor(m / 60); return h ? `${num(h)} h${m % 60 && h < 100 ? ` ${m % 60} min` : ''}` : `${m} min`; };
const mine = () => who === ctx.ME?.player?.id;
const you = () => (mine() ? 'You' : prof?.name || 'They');
const your = () => (mine() ? 'Your' : `${prof?.name || 'Their'}’s`);
const outcome = (r) => (r.won ? ['w', 'W', 'Won'] : r.drawn ? ['d', 'D', 'Drew'] : ['l', 'L', 'Lost']);
const byGames = (o) => Object.entries(o || {}).map(([id, x]) => ({ id, ...x })).filter((x) => x.games > 0).sort((a, b) => b.games - a.games || b.wins - a.wins);
const against = (r) => (r.vs?.length ? r.vs.join(', ').replace(/, ([^,]+)$/, ' and $1') : r.players > 1 ? `${r.players - 1} other${r.players === 2 ? '' : 's'}` : '');
// anything drawn carries its words in data-tip (first line in bold), for the mouse, the keyboard and a screen reader
const tip = (...lines) => { const t = lines.filter(Boolean); return `data-tip="${esc(t.join('\n'))}" aria-label="${esc(t.join('. '))}"`; };
const empty = (text) => `<p class="ps-hint">${text}</p>`;
const later = () => empty('Counted from the next finished game.');
const part = (id, title, body, note = '') => `<section class="ps-part ps-p-${id}" aria-labelledby="ps-${id}-h"><header class="h2row"><h2 id="ps-${id}-h">${esc(title)}</h2><span class="spacer"></span>${note}</header><div id="ps-${id}">${body}</div></section>`;
const key = (list) => `<span class="ps-key">${list.map(([c, l]) => `<span><i class="${c}"></i>${esc(l)}</span>`).join('')}</span>`;

export function initStats(c) {
  ctx = c;
  const root = $('stats');
  root.innerHTML = `<div class="page">
    <header class="page-head ps-head"><div class="ps-who" id="psWho"></div><span class="spacer"></span>
      <div class="seg" id="psTabs" role="tablist" aria-label="Stats">${TABS.map(([k, l]) => `<button type="button" role="tab" data-tab="${k}">${l}</button>`).join('')}</div>
      <select id="psPick" class="input" aria-label="Player"></select></header>
    <main class="ps-main" id="psMain"></main></div>
    <div class="ps-tip" id="psTip" role="tooltip" hidden></div>`;
  $('psPick').onchange = () => load($('psPick').value);
  $('psTabs').onclick = (e) => { const b = e.target.closest('[data-tab]'); if (b) go(b.dataset.tab); };
  $('psMain').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const d = b.dataset;
    if (d.more) { more[d.more] = !more[d.more]; if (d.more === 'decks') $('ps-decks').innerHTML = decks(); else draw(); $('psMain').querySelector(`[data-more="${d.more}"]`)?.focus({ preventScroll: true }); }
    else if (d.range) { range = Number(d.range); $('psMain').querySelector('.ps-p-form').outerHTML = form(); $('psMain').querySelector(`[data-range="${d.range}"]`)?.focus({ preventScroll: true }); }
    else if ('retry' in d) load(who);
    else if (d.watch) ctx.watch(d.watch);
    else if (d.befriend) { b.disabled = true; ask(d.befriend).then(() => { if (tab === 'replays') draw(); }); }
    else if (d.go) go(d.go);
    else if ('rival' in d) go('replays', d.rival || null);
  });
  const over = (e) => { const el = e.target.closest?.('[data-tip]'); if (el && !el.closest('.sp')) showTip(el); else hideTip(); }; // .sp: stats-parts.js has its own
  root.addEventListener('mouseover', over);
  root.addEventListener('mouseleave', hideTip);
  root.addEventListener('focusin', over);
  root.addEventListener('focusout', hideTip);
  addEventListener('scroll', hideTip, { passive: true });
  addEventListener('keydown', onKey);
}

// another tab, or the games against one player
function go(to, vs = null) { tab = to; rival = vs; hideTip(); draw(); scrollTo(0, 0); }

function onKey(e) {
  if ($('stats').classList.contains('hidden') || document.querySelector('dialog[open]') || e.defaultPrevented) return;
  // a chart is one tab stop; the arrows walk along its marks
  const el = document.activeElement, box = el?.closest?.('[data-walk]');
  if (!box || !el.dataset.tip) return;
  const step = { ArrowLeft: -Number(box.dataset.walk), ArrowRight: Number(box.dataset.walk), ArrowUp: -1, ArrowDown: 1 }[e.key];
  const marks = [...box.querySelectorAll('[data-tip]')], at = marks.indexOf(el);
  const to = e.key === 'Home' ? marks[0] : e.key === 'End' ? marks.at(-1) : step ? marks[at + step] : null;
  if (!step && !to) return;
  e.preventDefault();
  if (to) { el.tabIndex = -1; to.tabIndex = 0; to.focus(); }
}

function showTip(el) {
  const t = $('psTip'), [head, ...rest] = el.dataset.tip.split('\n');
  t.replaceChildren(Object.assign(document.createElement('b'), { textContent: head }), ...rest.map((x) => Object.assign(document.createElement('span'), { textContent: x })));
  t.hidden = false;
  const r = (el.querySelector('[data-at]') || el).getBoundingClientRect(), b = t.getBoundingClientRect();
  const y = r.top - b.height - 8;
  t.style.left = `${Math.max(8, Math.min(innerWidth - b.width - 8, r.left + r.width / 2 - b.width / 2))}px`;
  t.style.top = `${y < 8 ? r.bottom + 8 : y}px`;
}
function hideTip() { $('psTip').hidden = true; }

export function openStats(id, at = 'games') {
  const players = ctx.ME?.players || [];
  const pick = id || ctx.ME?.player?.id || players[0]?.id;
  $('psPick').innerHTML = players.map((p) => `<option value="${esc(p.id)}">${p.id === ctx.ME?.player?.id ? 'You' : esc(p.name)}</option>`).join('');
  ctx.show('stats');
  tab = at; rival = null;
  if (pick) load(pick);
  else $('psMain').innerHTML = empty('Nobody has an account yet.');
}

async function load(id) {
  const n = ++seq, main = $('psMain');
  who = id;
  $('psPick').value = id;
  hideTip();
  const name = ctx.ME?.players?.find((p) => p.id === id)?.name || 'Player';
  $('psWho').innerHTML = `${avatar(name, { key: id })}<h1>${esc(name)}</h1>`;
  main.classList.add('loading'); // the last player's page stays, dimmed, until this one is in
  main.setAttribute('aria-busy', 'true');
  try {
    const [p] = await Promise.all([ctx.api(`/api/profile/${encodeURIComponent(id)}`), id === ctx.ME?.player?.id && refreshPeople()]); // who can be asked to be friends
    if (n !== seq) return;
    prof = { ...p, name: name === 'Player' ? p.name || name : name, games: p.games || 0, wins: p.wins || 0, recent: p.recent || [] };
    more = {}; rival = null;
    draw(); arrive(main);
  } catch (e) {
    if (n !== seq) return;
    main.innerHTML = `<div class="oops"><b>${icon('alert')}${id === ctx.ME?.player?.id ? 'Your' : 'These'} stats didn’t load</b><span>${esc(e.message)}</span><button type="button" class="btn" data-retry>${icon('refresh')}Try again</button></div>`;
  } finally { if (n === seq) { main.classList.remove('loading'); main.removeAttribute('aria-busy'); } }
}

function draw() {
  const main = $('psMain'), s = prof?.stats;
  for (const b of $('psTabs').children) { const on = b.dataset.tab === tab; b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); }
  if (!prof) return; // still loading: the tab is drawn when it's in
  if (prof.limited) { main.innerHTML = `<div class="empty ps-none"><h3>${count(prof.games, 'game')}, ${prof.wins} won</h3><p>The rest is for ${esc(prof.name)}’s friends.</p></div>`; return; }
  if (tab === 'achievements') { main.innerHTML = '<div id="ps-achievements"></div>'; fill(['achievements']); return; }
  if (!prof.games) {
    main.innerHTML = `<div class="empty ps-none">${emptyArt('Lightning Bolt')}<h3>No finished games yet</h3><p>${mine() ? 'Your stats start with your first game. Finish one and this page fills in.' : `${esc(prof.name)} hasn’t finished a game yet.`}</p></div>`;
    return;
  }
  if (tab === 'replays') { main.innerHTML = replays(); return; }
  const since = s ? `${s.since ? `Detailed stats since ${esc(dateOf(s.since))}.` : 'Detailed stats started partway.'}${s.games < prof.games ? ' Older games only count towards games, win rate, decks and modes.' : ''}`
    : 'Detailed stats start with the next finished game.';
  const totals = s ? [['spell cast', 'spells cast', s.spells], ['land played', 'lands played', s.lands], ['damage dealt', 'damage dealt', s.damage], ['card drawn', 'cards drawn', s.drawn], ['life gained', 'life gained', s.gained], ['mulligan', 'mulligans', s.mulligans]] : [];
  main.innerHTML = `<div class="ps-tiles">${tiles()}</div>
    <div class="ps-row">${form()}${part('rivals', 'Against friends', rivals())}</div>
    <div class="ps-row">${part('decks', `${your()} decks`, decks())}${part('newest', 'Newest achievements', newest(), `<button type="button" class="link-btn" data-go="achievements">All ${achievements(prof).length}</button>`)}</div>
    ${part('cards', `${your()} cards`, '')}
    <div class="ps-row">${part('activity', 'The last half year', calendar())}${part('colours', `Colours ${mine() ? 'you' : 'they'} cast`, '')}</div>
    ${part('bests', 'Personal bests', '')}
    <div class="ps-row even">${part('modes', 'Modes', rates(byGames(prof.byMode).map((m) => ({ ...m, name: ctx.modeName(m.id) }))))}${part('seat', 'Going first or second', seat())}</div>
    <div class="ps-row even">${part('ends', 'How games end', ends())}${part('counters', 'Counterspells', '')}</div>
    <footer class="ps-since">${totals.length ? `<ul>${[...extras(), ...totals.map(([a, b, n]) => [num(n), n === 1 ? a : b])].map(([n, w]) => `<li><b>${n}</b> ${w}</li>`).join('')}</ul>` : ''}<p>${since}</p></footer>`;
  fill(['cards', 'counters', 'colours', 'bests']);
}

// the panels stats-parts.js draws; one that fails says so and leaves the rest alone
async function fill(which) {
  const p = prof, parts = await import('./stats-parts.js').catch((e) => { console.warn('stats-parts.js:', e); return {}; });
  if (p !== prof) return;
  for (const k of which) {
    const box = $(`ps-${k}`);
    if (!box) continue;
    const failed = (e) => { console.warn(`stats: ${k}`, e); if (box.isConnected) box.innerHTML = empty('This part couldn’t be shown.'); };
    try { Promise.resolve(parts[`${k}Panel`](box, p, { api: ctx.api, esc, icon, getPreview: ctx.getPreview, you: mine() })).catch(failed); } catch (e) { failed(e); }
  }
}

// ---------------------------------------------------------------- headline numbers
// The current run. The detailed stats only know their own games: a run that covers all of them may have begun before.
function streak() {
  const s = prof.stats?.streak?.now || 0, all = prof.recent.filter((r) => r.won || !r.drawn);
  let n = 0;
  for (const r of all) { if (!!r.won !== !!all[0].won) break; n++; }
  const run = all[0]?.won ? n : -n;
  return !prof.stats || (Math.abs(s) >= prof.stats.games && Math.sign(run) === Math.sign(s) && Math.abs(run) > Math.abs(s)) ? run : s;
}
// The longest runs, up or down: the detailed stats' own, or a longer one among the recent games (which go back further).
function runs(now) {
  let k = 0, best = Math.max(prof.stats?.streak?.best || 0, now), worst = Math.min(prof.stats?.streak?.worst || 0, now);
  for (const r of prof.recent) if (r.won || !r.drawn) { k = r.won ? Math.max(0, k) + 1 : Math.min(0, k) - 1; best = Math.max(best, k); worst = Math.min(worst, k); }
  return [best, worst];
}
function tiles() {
  const s = prof.stats, [best] = runs(streak()), hm = (ms) => { const m = Math.round(ms / 60000); return m < 60 ? `${m}m` : `${num(Math.floor(m / 60))}h${m % 60 && m < 6000 ? ` ${m % 60}m` : ''}`; };
  const list = [[num(prof.games), prof.games === 1 ? 'game' : 'games'], [num(prof.wins), prof.wins === 1 ? 'win' : 'wins'], [`${rate(prof.wins, prof.games)}%`, 'win rate'],
    [num(best), `${best === 1 ? 'win' : 'wins'} in a row, ${mine() ? 'your' : 'their'} best`], s?.ms ? [hm(s.ms), 'at the table'] : null].filter(Boolean);
  return list.map(([n, l]) => `<div><b>${n}</b><span>${l}</span></div>`).join('');
}
// what else can be said in a number: the run they're on, and how long their games are
function extras() {
  const s = prof.stats, now = streak();
  return [Math.abs(now) > 1 && [num(Math.abs(now)), now > 0 ? 'wins in a row now' : 'losses in a row now'], s?.games && s.turns && [(s.turns / s.games).toFixed(s.turns / s.games < 10 ? 1 : 0), 'turns a game'], s?.games && s.ms && [span(s.ms / s.games), 'a game']].filter(Boolean);
}

// ---------------------------------------------------------------- the win rate over time
function form() {
  const games = [...prof.recent].reverse(), shown = Math.min(range, games.length), pts = [];
  const from = Math.max(FEW - 1, games.length - shown);
  // the win rate of every game so far, as it stood after each one: the last point is the number at the top of the page
  let of = prof.games - games.length, won = prof.wins - games.filter((r) => r.won).length;
  games.forEach((r, i) => { of++; if (r.won) won++; if (i >= from) pts.push({ y: Math.round((won / of) * 1000) / 10, of, r }); });
  const seg = games.length > RANGES[0] ? `<div class="seg" role="group" aria-label="How many games">${RANGES.filter((n, i) => !i || games.length > RANGES[i - 1]).map((n) => `<button type="button" data-range="${n}" class="${n === range ? 'on' : ''}" aria-pressed="${n === range}">${n === Infinity ? 'All' : n}</button>`).join('')}</div>` : '';
  const title = `${mine() ? 'Your' : 'Their'} win rate, last ${shown} games`;
  if (pts.length < 2) return part('form', 'Win rate', empty(`The line starts after ${count(FEW + 1, 'game')}.`));
  const { lo, hi, marks } = rateAxis(pts.map((p) => p.y));
  const X = (i) => (i / (pts.length - 1)) * 100, Y = (v) => 100 - ((v - lo) / (hi - lo)) * 100, end = pts.at(-1), w = Math.min(20, 100 / (pts.length - 1));
  const line = pts.map((p, i) => `${X(i).toFixed(2)},${Y(p.y).toFixed(2)}`).join(' '), day = (at) => (dayKey(new Date(at)) === dayKey(new Date()) ? 'Today' : dateOf(at, { day: 'numeric', month: 'short' }));
  return part('form', title, `<div class="ps-line"><div class="ps-axis" aria-hidden="true">${marks.map((v) => `<span style="top:${Y(v)}%">${v}%</span>`).join('')}</div>
      <div class="ps-plot" data-walk="1" role="group" aria-label="Win rate over time, now ${end.y}%. Arrow keys move along the line.">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path class="grid" d="${marks.map((v) => `M0 ${Y(v)}H100`).join('')}"/><polygon points="0,100 ${line} 100,100"/><polyline points="${line}"/></svg>
        ${pts.map((p, i) => `<div class="ps-hit${i === pts.length - 1 ? ' end' : ''}" style="left:${(X(i) - w / 2).toFixed(2)}%;width:${w.toFixed(2)}%;--f:${Y(p.y) / 100}" role="img" tabindex="${i === pts.length - 1 ? 0 : -1}" ${tip(`${p.y}% of ${p.of} games`, `After ${outcome(p.r)[2] === 'Won' ? 'a win' : p.r.drawn ? 'a draw' : 'a loss'} with ${p.r.deck || 'an unknown deck'}`, [against(p.r) && `Against ${against(p.r)}`, dateOf(p.r.at)].filter(Boolean).join(', '))}><i data-at></i></div>`).join('')}
      </div></div><div class="ps-ends" aria-hidden="true"><span>${esc(day(pts[0].r.at))}</span><span>${esc(day(end.r.at))}</span></div>`, seg);
}

// ---------------------------------------------------------------- activity calendar: a column a week, Monday at the top
function calendar() {
  const days = {};
  for (const [d, x] of Object.entries(prof.stats?.days || {})) days[d] = { games: x.games, wins: x.wins };
  const from = prof.stats?.since ? dayKey(new Date(prof.stats.since)) : '9999';
  for (const r of prof.recent) { const d = dayKey(new Date(r.at)); if (d < from) { const x = (days[d] ||= { games: 0, wins: 0 }); x.games++; if (r.won) x.wins++; } }
  const now = new Date(), start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7) - (WEEKS - 1) * 7);
  const cells = [], months = [];
  let played = 0, nights = 0, top = null;
  const week = Array(7).fill(0);
  for (let i = 0; i < WEEKS * 7; i++) {
    const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
    if (d > now) break;
    if (i % 7 === 0 && (!i || d.getDate() <= 7)) months.push([i / 7 + 1, d.toLocaleDateString(undefined, { month: 'short' })]);
    const x = days[dayKey(d)] || { games: 0, wins: 0 };
    played += x.games; week[i % 7] += x.games; if (x.games) nights++;
    if (x.games > (top?.n || 0)) top = { n: x.games, d };
    cells.push([x, d]);
  }
  if (months[1]?.[0] - months[0][0] < 3) months.shift(); // no room for both names
  const busy = week.indexOf(Math.max(...week)), busyDay = new Date(start.getFullYear(), start.getMonth(), start.getDate() + busy).toLocaleDateString(undefined, { weekday: 'long' });
  const facts = played ? [['Days played', num(nights)], ['Most in a day', `${count(top.n, 'game')}, ${dateOf(top.d, { day: 'numeric', month: 'short' })}`], ['Busiest day', `${busyDay}, ${count(week[busy], 'game')}`]] : [];
  return `<div class="ps-cal"><div class="ps-months" aria-hidden="true">${months.map(([c, m]) => `<span style="grid-column:${c}">${esc(m)}</span>`).join('')}</div>
    <div class="ps-wdays" aria-hidden="true"><span>Mon</span><span></span><span>Wed</span><span></span><span>Fri</span><span></span><span>Sun</span></div>
    <div class="ps-days" data-walk="7" role="group" aria-label="Games a day. Arrow keys move between days.">${cells.map(([x, d], i) => `<i class="n${Math.min(4, x.games)}" role="img" tabindex="${i === cells.length - 1 ? 0 : -1}" ${tip(x.games ? `${count(x.games, 'game')}, ${count(x.wins, 'win')}` : 'No games', dateOf(d, { weekday: 'long', day: 'numeric', month: 'long' }))}></i>`).join('')}</div></div>
    <div class="ps-calfoot"><span>${count(played, 'game')}</span><span class="ps-scale" aria-hidden="true">Games a day ${['0', '1', '2', '3', '4+'].map((l, i) => `<span><i class="n${i}"></i>${l}</span>`).join('')}</span></div>
    <dl class="ps-facts">${facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>`;
}

// ---------------------------------------------------------------- decks and modes: how often each one wins
const winBar = (name, d, lead = '') => `<li>${lead}<b title="${esc(name)}">${esc(name)}</b><div class="ps-bar" tabindex="0" role="img" ${tip(name, d.games ? `Won ${num(d.wins)} of ${count(d.games, 'game')} (${rate(d.wins, d.games)}%)` : 'No games yet')}><i style="width:${rate(d.wins, d.games)}%"></i></div><span>${num(d.wins)} of ${num(d.games)}</span></li>`;
const rates = (list) => (list.length ? `<ul class="ps-rates">${list.map((d) => winBar(d.name || 'Unknown deck', d)).join('')}</ul>` : later());
const moreBtn = (k, n, shown) => (n > shown ? `<button type="button" class="link-btn ps-more" data-more="${k}" aria-expanded="${!!more[k]}">${more[k] ? 'Show fewer' : `Show all ${num(n)}`}</button>` : '');
function decks() {
  const list = byGames(prof.byDeck), lib = ctx.getDecks?.() || [];
  if (!list.length) return later();
  return `<ul class="ps-rates pics">${(more.decks ? list : list.slice(0, ROWS)).map((d) => winBar(d.name || 'Unknown deck', d, deckThumb(lib.find((x) => x.id === d.id || x.name === d.name) || {}, 'ps-thumb'))).join('')}</ul>${moreBtn('decks', list.length, ROWS)}`;
}

// ---------------------------------------------------------------- everyone they've played, and what they earned last
function rivals() {
  const list = byGames(prof.stats?.vs);
  if (!list.length) return later();
  return `<ul class="ps-rows">${list.slice(0, 6).map((v) => {
    const name = v.id === 'bots' ? 'Bots' : ctx.ME?.players?.find((p) => p.id === v.id)?.name || v.name || 'Someone';
    return `<li>${avatar(name, { key: v.id })}<div><b>${esc(name)}</b><span>${you()} won ${num(v.wins)} of ${num(v.games)}</span></div>${v.id === 'bots' ? '' : `<button type="button" class="link-btn" data-rival="${esc(name)}" aria-label="Games against ${esc(name)}">Games</button>`}</li>`;
  }).join('')}</ul>`;
}
const rosette = (tier) => `<svg class="ps-rosette t${tier}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="9" r="6"/><path d="m9.500 9 1.800 1.800 3.200-3.400M8.200 13.800 7 21l5-2.600L17 21l-1.200-7.200"/></svg>`;
function newest() {
  const at = (x) => +new Date(prof.stats?.feats?.[x.id]?.at || 0);
  const list = achievements(prof).filter((x) => x.done).sort((a, b) => at(b) - at(a) || b.tier - a.tier).slice(0, 3);
  return list.length ? `<ul class="ps-rows">${list.map((x) => `<li>${rosette(x.tier)}<div><b>${esc(x.title)}</b><span>${esc(x.text)}</span></div></li>`).join('')}</ul>` : empty('None yet. The first one only takes a win.');
}

// ---------------------------------------------------------------- going first or second
function seat() {
  const s = prof.stats?.seat || {}, list = [['play', 'Going first'], ['draw', 'Going second']].map(([k, name]) => ({ name, games: 0, wins: 0, ...s[k] }));
  if (!list.some((x) => x.games)) return empty('No 1v1 games counted yet.');
  const [a, b] = list, gap = rate(a.wins, a.games) - rate(b.wins, b.games);
  const say = !a.games || !b.games ? '' : a.games + b.games < 10 ? 'Too few games to say which is better.' : Math.abs(gap) < 5 ? 'Hardly any difference.' : `${gap > 0 ? 'Going first' : 'Going second'} wins more often, by ${Math.abs(gap)} points.`;
  return rates(list) + (say ? `<p class="ps-hint">${say}</p>` : '');
}

// ---------------------------------------------------------------- how games end
const ENDS = { life: 'Out of life', poison: 'Poison', commanderDamage: 'Commander damage', emptyLibrary: 'Out of cards', concede: 'Conceded', left: 'Left the table', time: 'Ran out of time' };
function ends() {
  const e = prof.stats?.ends || {}, sides = [['a', 'Won', 'how the last opponent went out', e.won], ['b', 'Lost', `how ${mine() ? 'you' : 'they'} went out`, e.lost]].map(([c, t, sub, o]) => [c, t, sub, Object.entries(o || {}).sort((x, y) => y[1] - x[1])]);
  const max = Math.max(0, ...sides.flatMap(([, , , l]) => l.map(([, n]) => n)));
  if (!max) return later();
  return `<div class="ps-why">${sides.map(([c, t, sub, list]) => `<div><h3>${t}, ${sub}</h3>${list.length ? `<ul class="ps-rates counts">${list.map(([k, n]) => { const l = Object.hasOwn(ENDS, k) ? ENDS[k] : 'A card’s effect'; return `<li><b>${l}</b><div class="ps-bar bare" tabindex="0" role="img" ${tip(`${t}: ${l.toLowerCase()}`, count(n, 'game'))}><i class="${c}" style="width:${(n / max) * 100}%"></i></div><span>${num(n)}</span></li>`; }).join('')}</ul>` : empty('None yet.')}</div>`).join('')}</div>`;
}

// ---------------------------------------------------------------- the Replays tab: recent games, to watch again, and the people in them to befriend
function replays() {
  const lib = ctx.getDecks?.() || [], list = prof.recent.filter((r) => !rival || r.vs?.includes(rival)), shown = more.recent ? list : list.slice(0, GAMES);
  const head = `<div class="h2row"><h2>${rival ? `Games against ${esc(rival)}` : 'Recent games'}</h2><span class="spacer"></span>${rival ? '<button type="button" class="link-btn" data-rival="">Show everyone</button>' : ''}</div>`;
  if (!list.length) return head + empty(rival ? `None of ${mine() ? 'your' : 'their'} recent games.` : 'Nothing yet.');
  const offered = new Set(), fresh = (p) => mine() && canAsk(p.id) && !offered.has(p.id) && offered.add(p.id); // once each, at the newest game with them
  return `${head}<ul class="ps-games">${shown.map((r) => {
    const [c, , w] = outcome(r), name = r.deck || 'an unknown deck';
    return `<li>${deckThumb(lib.find((x) => x.name === r.deck) || {}, 'ps-thumb')}<div><b><span class="${c}">${w}</span> with ${esc(name)}</b><span>${[against(r) && `Against ${esc(against(r))}`, esc(ctx.modeName(r.mode)), r.turns && `${num(r.turns)} turns`].filter(Boolean).join(', ')}</span></div>
      ${(r.with || []).filter(fresh).map((p) => `<button type="button" class="link-btn" data-befriend="${esc(p.id)}">Add ${esc(p.name)} as a friend</button>`).join('')}
      ${r.playtest ? '<span class="tag" title="Played with a deck not everyone had approved">Playtest</span>' : ''}<time>${esc(dateOf(r.at))}</time>${r.replay && ctx.ME?.player ? `<button type="button" class="btn" data-watch="${esc(r.replay)}">${icon('play')}Watch</button>` : '<span class="ps-noreplay">No replay</span>'}</li>`;
  }).join('')}</ul>${moreBtn('recent', list.length, GAMES)}`;
}
