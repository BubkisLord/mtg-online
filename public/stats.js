// The stats page: everything a player's record holds (GET /api/profile/<id>, server/stats.js), for you or a friend.
//   initStats(ctx)   ctx: { api, show, getPreview, modeName, ME }
//   openStats(id)    the screen (#stats); you, unless told otherwise
// This file draws the page and its results half (form, activity, decks, rivals…); stats-parts.js fills the panels about
// cards, counterspells, colours, bests and achievements. Charts are plain HTML and SVG: brass is you, blue whoever beat you.
import { esc, icon, avatar } from './settings.js';

const $ = (id) => document.getElementById(id);
const WEEKS = 26, WINDOW = 10, FEW = 5, ROWS = 8, GAMES = 12;
let ctx = null, seq = 0, who = null, prof = null, more = {};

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
const against = (r) => (r.vs?.length ? r.vs.join(', ') : r.players > 1 ? `${r.players - 1} other${r.players === 2 ? '' : 's'}` : '');
// anything drawn carries its words in data-tip (first line in bold), for the mouse, the keyboard and a screen reader
const tip = (...lines) => { const t = lines.filter(Boolean); return `data-tip="${esc(t.join('\n'))}" aria-label="${esc(t.join('. '))}"`; };
const empty = (text, ic = 'seal') => `<div class="empty">${icon(ic)}<span>${text}</span></div>`;
const later = () => empty('Counted from the next finished game.');
const panel = (id, title, body, note = '') => `<section class="panel ps-panel ps-p-${id}" aria-labelledby="ps-${id}-h"><header class="panel-head"><h2 id="ps-${id}-h">${esc(title)}</h2><span class="spacer"></span>${note ? `<span class="ps-note">${note}</span>` : ''}</header><div class="panel-body" id="ps-${id}">${body}</div></section>`;
const key = (list) => `<span class="ps-key">${list.map(([c, l]) => `<span><i class="${c}"></i>${esc(l)}</span>`).join('')}</span>`;

export function initStats(c) {
  ctx = c;
  const root = $('stats');
  root.innerHTML = `
    <header class="appbar">
      <button class="btn ghost back" id="psBack">${icon('back')}Tavern</button>
      <div class="ps-who" id="psWho"></div>
      <span class="spacer"></span>
      <label class="ps-pick"><span>Player</span><select id="psPick" class="input"></select></label>
      <button class="icon-btn gear" id="psGear" aria-label="Settings" title="Settings">${icon('gear')}</button>
    </header>
    <div class="ps-scroll" id="psScroll"><main class="ps-main" id="psMain"></main></div>
    <div class="ps-tip" id="psTip" role="tooltip" hidden></div>`;
  $('psBack').onclick = back;
  $('psGear').onclick = () => import('./settings.js').then((m) => m.openSettings());
  $('psPick').onchange = () => load($('psPick').value);
  $('psMain').addEventListener('click', (e) => {
    const b = e.target.closest('[data-more]');
    if (b) { const k = b.dataset.more; more[k] = !more[k]; $(`ps-${k}`).innerHTML = k === 'decks' ? decks() : recent(); $('psMain').querySelector(`[data-more="${k}"]`)?.focus({ preventScroll: true }); }
    if (e.target.closest('[data-retry]')) load(who);
    const w = e.target.closest('[data-watch]');
    if (w) ctx.watch(w.dataset.watch);
  });
  const over = (e) => { const el = e.target.closest?.('[data-tip]'); if (el && !el.closest('.sp')) showTip(el); else hideTip(); }; // .sp: stats-parts.js has its own
  root.addEventListener('mouseover', over);
  root.addEventListener('mouseleave', hideTip);
  root.addEventListener('focusin', over);
  root.addEventListener('focusout', hideTip);
  $('psScroll').addEventListener('scroll', hideTip, { passive: true });
  addEventListener('keydown', onKey);
}

const back = () => { hideTip(); ctx.show('lobby'); };

function onKey(e) {
  if ($('stats').classList.contains('hidden') || document.querySelector('dialog[open]') || e.defaultPrevented) return;
  if (e.key === 'Escape') { if (document.activeElement?.tagName === 'SELECT') document.activeElement.blur(); else back(); return; }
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

export function openStats(id) {
  const players = ctx.ME?.players || [];
  const pick = id || ctx.ME?.player?.id || players[0]?.id;
  $('psPick').innerHTML = players.map((p) => `<option value="${esc(p.id)}">${esc(p.name)}${p.id === ctx.ME?.player?.id ? ' (you)' : ''}</option>`).join('');
  ctx.show('stats');
  $('psScroll').scrollTop = 0;
  if (pick) load(pick);
  else $('psMain').innerHTML = empty('Nobody has an account yet.', 'users');
}

async function load(id) {
  const n = ++seq, main = $('psMain');
  who = id;
  $('psPick').value = id;
  hideTip();
  const name = ctx.ME?.players?.find((p) => p.id === id)?.name || 'Player';
  $('psWho').innerHTML = `${avatar(name, { key: id })}<h1>${esc(name)}</h1><span class="tag brass">Stats</span>`;
  main.classList.add('loading'); // the last player's page stays, dimmed, until this one is in
  main.setAttribute('aria-busy', 'true');
  try {
    const p = await ctx.api(`/api/profile/${encodeURIComponent(id)}`);
    if (n !== seq) return;
    prof = { ...p, name: name === 'Player' ? p.name || name : name, games: p.games || 0, wins: p.wins || 0, recent: p.recent || [] };
    more = {};
    render();
  } catch (e) {
    if (n !== seq) return;
    main.innerHTML = `<div class="empty">${icon('error')}<span>Couldn’t load these stats.<br>${esc(e.message)}</span><button class="btn sm" data-retry>Try again</button></div>`;
  } finally { if (n === seq) { main.classList.remove('loading'); main.removeAttribute('aria-busy'); } }
}

function render() {
  const s = prof.stats, main = $('psMain');
  if (prof.limited) { main.innerHTML = `<section class="panel ps-none">${icon('seal')}<h2>${prof.games} game${prof.games === 1 ? '' : 's'}, ${prof.wins} won</h2><p>The rest is for ${esc(prof.name)}’s friends.</p></section>`; return; }
  if (!prof.games) {
    main.innerHTML = `<section class="panel ps-none">${icon('seal')}<h2>No finished games yet</h2><p>${mine() ? 'Your stats start with your first game. Finish one and this page fills in.' : `${esc(prof.name)} hasn’t finished a game yet.`}</p></section>${panel('achievements', 'Achievements', '')}`;
    fill();
    return;
  }
  const since = s ? `<b>${s.since ? `Detailed stats since ${esc(dateOf(s.since))}.` : 'Detailed stats started partway.'}</b>${s.games < prof.games ? ' Other games only count towards games, win rate, decks, modes and recent games.' : ''}`
    : '<b>Detailed stats start with the next finished game.</b> Older games only have the basics.';
  const totals = s ? [['spell cast', 'spells cast', s.spells], ['land played', 'lands played', s.lands], ['damage dealt', 'damage dealt', s.damage], ['card drawn', 'cards drawn', s.drawn], ['life gained', 'life gained', s.gained], ['mulligan', 'mulligans', s.mulligans]] : [];
  main.innerHTML = `
    <div class="ps-tiles">${tiles()}</div>
    <div class="ps-since"><p>${since}</p>${s ? `<ul>${totals.map(([a, b, n]) => `<li><b>${num(n)}</b> ${n === 1 ? a : b}</li>`).join('')}</ul>` : ''}</div>
    <div class="ps-grid">
      ${panel('form', 'Form', form())}
      ${panel('activity', 'Activity', calendar(), 'Last 26 weeks')}
      ${panel('decks', 'Decks', decks())}
      ${panel('rivals', 'Rivals', rivals(), s ? key([['a', you()], ['b', 'Them']]) : '')}
      ${panel('cards', `${your()} cards`, '')}
      ${panel('colours', `Colours ${mine() ? 'you' : 'they'} cast`, '')}
      ${panel('counters', 'Counterspells', '')}
      ${panel('bests', 'Personal bests', '')}
      ${panel('modes', 'Modes', rates(byGames(prof.byMode).map((m) => ({ ...m, name: ctx.modeName(m.id) })), 'Mode'))}
      ${panel('seat', 'First or second', seat(), '1v1 games')}
      ${panel('ends', 'How games end', ends())}
      ${panel('achievements', 'Achievements', '')}
      ${panel('recent', 'Recent games', recent())}
    </div>`;
  fill();
}

// the panels stats-parts.js draws; one that fails says so and leaves the rest alone
async function fill() {
  const p = prof, parts = await import('./stats-parts.js').catch((e) => { console.warn('stats-parts.js:', e); return {}; });
  if (p !== prof) return;
  for (const k of ['cards', 'counters', 'colours', 'bests', 'achievements']) {
    const box = $(`ps-${k}`);
    if (!box) continue;
    const failed = (e) => { console.warn(`stats: ${k}`, e); if (box.isConnected) box.innerHTML = empty('Couldn’t show this part.', 'error'); };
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
  const s = prof.stats, now = streak(), [best, worst] = runs(now);
  const timed = s?.games ? s : null, withTurns = prof.recent.filter((r) => r.turns);
  const turns = timed ? timed.turns / timed.games : withTurns.length ? withTurns.reduce((n, r) => n + r.turns, 0) / withTurns.length : 0;
  const list = [
    [num(prof.games), 'Games', count(prof.wins, 'win')],
    [`${rate(prof.wins, prof.games)}%`, 'Win rate', `${num(prof.wins)} of ${num(prof.games)}`],
    [now ? count(Math.abs(now), now > 0 ? 'win' : 'loss', now > 0 ? 'wins' : 'losses') : '–', 'Current streak', now > 0 && now === best ? 'The best yet' : 'In a row'],
    [best ? count(best, 'win') : '–', 'Best streak', worst ? `Worst: ${count(-worst, 'loss', 'losses')}` : 'In a row'],
    [timed?.ms ? span(timed.ms) : '–', 'Time at the table', timed?.ms ? `${span(timed.ms / timed.games)} a game` : 'From the next game'],
    [turns ? turns.toFixed(turns < 10 ? 1 : 0) : '–', 'Average turns', turns ? 'A game, everyone’s turns' : 'From the next game'],
  ];
  return list.map(([n, l, sub]) => `<div class="stat"><span>${l}</span><b>${n}</b><small>${sub}</small></div>`).join('');
}

// ---------------------------------------------------------------- form: the last results, and the rolling win rate
function form() {
  const games = [...prof.recent].reverse(), last = games.slice(-20);
  if (!last.length) return later();
  const strip = last.map((r, i) => { const [c, l, w] = outcome(r); return `<span class="ps-wl ${c}" role="img" tabindex="${i === last.length - 1 ? 0 : -1}" ${tip(`${w} with ${r.deck || 'an unknown deck'}`, against(r) && `Against ${against(r)}`, `${ctx.modeName(r.mode)}, ${dateOf(r.at)}`)}>${l}</span>`; }).join('');
  const pts = [];
  for (let i = FEW - 1; i < games.length; i++) { const w = games.slice(Math.max(0, i - WINDOW + 1), i + 1); pts.push({ y: rate(w.filter((r) => r.won).length, w.length), of: w.length, r: games[i] }); }
  let line = `<p class="ps-hint">The win-rate line starts after ${count(FEW + 1, 'game')}.</p>`;
  if (pts.length > 1) {
    const x = (i) => (i / (pts.length - 1)) * 100, end = pts.at(-1), w = 100 / (pts.length - 1);
    line = `<h3>Win rate over the last ${WINDOW} games, as it went</h3>
      <div class="ps-line"><div class="ps-axis" aria-hidden="true"><span style="top:0">100%</span><span style="top:50%">50%</span><span style="top:100%">0%</span></div>
        <div class="ps-plot" data-walk="1" role="group" aria-label="Win rate over time, now ${end.y}%. Arrow keys move along the line.">
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path class="grid" d="M0 0H100M0 50H100M0 100H100"/><polyline points="${pts.map((p, i) => `${x(i).toFixed(2)},${100 - p.y}`).join(' ')}"/></svg>
          ${pts.map((p, i) => `<div class="ps-hit${i === pts.length - 1 ? ' end' : ''}" style="left:${(x(i) - w / 2).toFixed(2)}%;width:${w.toFixed(2)}%;--f:${(100 - p.y) / 100}" role="img" tabindex="${i === pts.length - 1 ? 0 : -1}" ${tip(`${p.y}% of ${p.of} games`, `After ${p.r.won ? 'a win' : p.r.drawn ? 'a draw' : 'a loss'} on ${dateOf(p.r.at)}`)}><i data-at></i></div>`).join('')}
        </div><b class="ps-end" style="top:${100 - end.y}%" aria-hidden="true">${end.y}%</b></div>
      <div class="ps-ends" aria-hidden="true"><span>${esc(dateOf(pts[0].r.at, { day: 'numeric', month: 'short' }))}</span><span>${esc(dateOf(end.r.at, { day: 'numeric', month: 'short' }))}</span></div>`;
  }
  return `<h3>Last ${last.length === 1 ? 'game' : `${last.length} games`}, newest on the right</h3><div class="ps-strip" data-walk="1" role="group" aria-label="Last results, oldest first. Arrow keys move along them.">${strip}</div>${line}`;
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
function rates(list, head) {
  if (!list.length) return later();
  return `<table class="ps-rates"><thead><tr><th scope="col">${head}</th><th scope="col">Win rate</th><th scope="col"><span class="sr-only">Percent</span></th><th scope="col">Won</th></tr></thead><tbody>${list.map((d) => {
    const r = rate(d.wins, d.games), name = d.name || 'Unknown deck';
    return `<tr><th scope="row" title="${esc(name)}">${esc(name)}</th><td><div class="ps-bar" tabindex="0" role="img" ${tip(name, d.games ? `Won ${num(d.wins)} of ${count(d.games, 'game')} (${r}%)` : 'No games yet')}><i style="width:${r}%"></i></div></td><td class="n">${d.games ? `${r}%` : '–'}</td><td class="of">${num(d.wins)} of ${num(d.games)}</td></tr>`; }).join('')}</tbody></table>`;
}
const moreBtn = (k, n, shown) => (n > shown ? `<button class="btn ghost sm ps-more" data-more="${k}" aria-expanded="${!!more[k]}">${more[k] ? 'Show fewer' : `Show all ${num(n)}`}</button>` : '');
function decks() {
  const list = byGames(prof.byDeck);
  return rates(more.decks ? list : list.slice(0, ROWS), 'Deck') + moreBtn('decks', list.length, ROWS);
}

// ---------------------------------------------------------------- rivals: your wins against theirs
function rivals() {
  const list = byGames(prof.stats?.vs);
  if (!list.length) return later();
  return `<ul class="ps-rivals">${list.map((v) => {
    const name = v.id === 'bots' ? 'Bots' : ctx.ME?.players?.find((p) => p.id === v.id)?.name || v.name || 'Someone', other = Math.max(0, v.games - v.wins - v.losses), w = v.wins, l = v.losses;
    return `<li><div class="ps-vs">${avatar(name, { cls: 'sm', key: v.id })}<b>${esc(name)}</b><span class="ps-note">${count(v.games, 'game')}${other ? `, ${num(other)} won by neither` : ''}</span></div>
      <div class="ps-duel"><span>${num(w)}</span><div class="ps-split" tabindex="0" role="img" ${tip(`${you()} ${num(w)}, ${name} ${num(l)}`, `${count(v.games, 'game')} together`, other ? `${num(other)} won by neither` : '')}>${w ? `<i class="a" style="flex:${w}"></i>` : ''}${l ? `<i class="b" style="flex:${l}"></i>` : ''}</div><span>${num(l)}</span></div></li>`; }).join('')}</ul>`;
}

// ---------------------------------------------------------------- going first or second
function seat() {
  const s = prof.stats?.seat || {}, list = [['play', 'Going first'], ['draw', 'Going second']].map(([k, name]) => ({ name, games: 0, wins: 0, ...s[k] }));
  if (!list.some((x) => x.games)) return empty('No 1v1 games counted yet.');
  const [a, b] = list, gap = rate(a.wins, a.games) - rate(b.wins, b.games);
  const say = !a.games || !b.games ? '' : a.games + b.games < 10 ? 'Too few games to say which is better.' : Math.abs(gap) < 5 ? 'Hardly any difference.' : `${gap > 0 ? 'Going first' : 'Going second'} wins more often, by ${Math.abs(gap)} points.`;
  return rates(list, 'Turn order') + (say ? `<p class="ps-hint">${say}</p>` : '');
}

// ---------------------------------------------------------------- how games end
const ENDS = { life: 'Out of life', poison: 'Poison', commanderDamage: 'Commander damage', emptyLibrary: 'Out of cards', concede: 'Conceded', left: 'Left the table', time: 'Ran out of time' };
function ends() {
  const e = prof.stats?.ends || {}, sides = [['a', 'Won', 'how the last opponent went out', e.won], ['b', 'Lost', `how ${mine() ? 'you' : 'they'} went out`, e.lost]].map(([c, t, sub, o]) => [c, t, sub, Object.entries(o || {}).sort((x, y) => y[1] - x[1])]);
  const max = Math.max(0, ...sides.flatMap(([, , , l]) => l.map(([, n]) => n)));
  if (!max) return later();
  return `<div class="ps-why">${sides.map(([c, t, sub, list]) => `<div><h3>${t}: ${sub}</h3>${list.length ? `<table class="ps-rates counts"><tbody>${list.map(([k, n]) => { const l = Object.hasOwn(ENDS, k) ? ENDS[k] : 'A card’s effect'; return `<tr><th scope="row">${l}</th><td><div class="ps-bar bare" tabindex="0" role="img" ${tip(`${t}: ${l.toLowerCase()}`, count(n, 'game'))}><i class="${c}" style="width:${(n / max) * 100}%"></i></div></td><td class="n">${num(n)}</td></tr>`; }).join('')}</tbody></table>` : `<p class="ps-hint">None yet.</p>`}</div>`).join('')}</div>`;
}

// ---------------------------------------------------------------- recent games
function recent() {
  const list = prof.recent, replays = !!ctx.ME?.player && list.some((r) => r.replay);
  if (!list.length) return later();
  return `<div class="ps-scrollx"><table class="ps-games"><thead><tr><th scope="col">Result</th><th scope="col">Deck</th><th scope="col">Against</th><th scope="col">Mode</th><th scope="col" class="n">Turns</th><th scope="col" class="n">When</th>${replays ? '<th scope="col"><span class="sr-only">Replay</span></th>' : ''}</tr></thead><tbody>${(more.recent ? list : list.slice(0, GAMES)).map((r) => {
    const [c, l, w] = outcome(r);
    return `<tr><td><span class="ps-res"><span class="ps-wl ${c}" aria-hidden="true">${l}</span>${w}</span></td><td>${esc(r.deck || 'Unknown deck')}</td><td>${esc(against(r) || '–')}</td><td>${esc(ctx.modeName(r.mode))}${r.playtest ? ' <span class="tag" title="Played with a deck not everyone had approved">Playtest</span>' : ''}</td><td class="n">${r.turns ? num(r.turns) : '–'}</td><td class="n" title="${esc(new Date(r.at).toLocaleString())}">${esc(dateOf(r.at))}</td>${replays ? `<td class="ps-watch">${r.replay ? `<button type="button" class="btn ghost sm" data-watch="${esc(r.replay)}">${icon('play')}Watch</button>` : ''}</td>` : ''}</tr>`; }).join('')}</tbody></table></div>${moreBtn('recent', list.length, GAMES)}`;
}
