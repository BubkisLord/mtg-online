// The replay viewer: a finished game on the table again, one step at a time (server/replays.js).
//   initReplay(ctx)   ctx: { api, toast, loadPreview, settings }
//   openReplay(id)    fills #replay and plays from the start; closeReplay() clears it
// It is the game's own table with nobody sitting at it, between a bar that says which game this is and the controls: a strip
// of its turns in their players' colours, and the buttons to step and play. Each turn is fetched when it is needed (the next one ahead of time) as a list of states; stepping back just shows an earlier one.
import { esc, icon } from './settings.js';
import { renderCard } from './card-frame.js';
import { playerColour } from './table/util.js';

const $ = (id) => document.getElementById(id);
const SPEEDS = [[0.5, 'Slow'], [1, 'Normal'], [3, 'Fast']];
const PHASE = { untap: 'start', upkeep: 'start', draw: 'start', main1: 'main 1', beginCombat: 'combat', attackers: 'combat', blockers: 'combat', damage: 'combat', endCombat: 'combat', main2: 'main 2', end: 'end', cleanup: 'end' };
const day = (at) => new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
const names = (l) => (l.length === 2 ? l.join(' against ') : `${l.slice(0, -1).join(', ')} and ${l.at(-1)}`);
const STEP_MS = 1300, TURN_MS = 1900;
const BARS = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14M16 5v14" stroke="currentColor" stroke-width="3" stroke-linecap="round"/></svg>';
let ctx = null, R = null; // R: the replay on screen

export function initReplay(c) {
  ctx = c;
  addEventListener('keydown', onKey, true); // before the table's own keys
}

export async function openReplay(id) {
  closeReplay();
  const r = R = { id, part: 0, at: 0, playing: false, speed: 1, cache: new Map(), timer: null, moves: 0 };
  $('replay').innerHTML = '<div class="replay-table"><div class="loading"><span class="spin"></span>Finding the replay…</div></div>';
  try {
    r.info = await ctx.api(`/api/replays/${encodeURIComponent(id)}`);
    const me = r.info.players.find((p) => p.account && p.account === ctx.me());
    r.seat = (me || r.info.players.find((p) => !p.bot) || r.info.players[0]).id;
    const [{ mountTable }, preview] = await Promise.all([import('./table/table.js'), ctx.loadPreview()]);
    if (R !== r) return;
    r.head = heading(r); r.bar = controls(r);
    const root = document.createElement('div');
    root.className = 'replay-table';
    r.theirs = document.createElement('div');
    r.theirs.className = 'replay-hand';
    $('replay').replaceChildren(r.head, root, r.bar);
    r.table = mountTable(root, { me: null, preview, replay: true, onLeave: () => ctx.close(), settings: ctx.settings });
    root.append(r.theirs);
    await go(0, 0);
    if (R === r) play(true);
  } catch (e) {
    if (R !== r) return;
    closeReplay();
    ctx.close();
    ctx.toast(e.message, 'error');
  }
}

export function closeReplay() {
  if (!R) return;
  clearTimeout(R.timer);
  R.table?.destroy();
  R = null;
  $('replay').innerHTML = '';
}

// ---------------------------------------------------------------- moving about
function load(r, part) {
  const key = `${part}:${r.seat}`;
  if (!r.cache.has(key)) {
    const got = ctx.api(`/api/replays/${encodeURIComponent(r.id)}/${part}?seat=${encodeURIComponent(r.seat)}`);
    got.catch(() => r.cache.delete(key));
    r.cache.set(key, got);
    if (r.cache.size > 8) r.cache.delete(r.cache.keys().next().value); // a turn is a few MB of states
  }
  return r.cache.get(key);
}

// Show frame `at` of a part ('last': its end). forward: play what happened, with its motion and sound; else just show it.
async function go(part, at, { forward = false } = {}) {
  const r = R, move = ++r.moves;
  r.want = part; // where the next press of Next turn counts from, while this one loads
  const data = await load(r, part);
  if (R !== r || move !== r.moves) return; // another click came first
  const n = at === 'last' ? data.frames.length - 1 : Math.max(0, Math.min(at, data.frames.length - 1));
  const f = data.frames[n];
  Object.assign(r, { part, at: n, count: data.frames.length, want: null });
  const log = data.log.filter((e) => e.seq <= f.seq).slice(-100);
  r.table.update({ ...f.state, cards: data.cards, log }, forward ? f.events : []);
  r.turn = f.state.turn; r.phase = f.state.phase;
  drawTheirs(r, f, data.cards);
  r.said = f.events.filter((e) => e.text).at(-1)?.text || '';
  drawBar(r);
  if (part + 1 < r.info.parts.length) load(r, part + 1).catch(() => {}); // the next turn is ready by the time it comes
}
const atEnd = (r) => r.part === r.info.parts.length - 1 && r.at >= r.count - 1;
const turnOf = (r, i) => r.info.parts[i].turn;
async function forward() {
  const r = R;
  if (atEnd(r)) return play(false);
  return r.at < r.count - 1 ? go(r.part, r.at + 1, { forward: true }) : go(r.part + 1, 0, { forward: true });
}
const back = () => (R.at > 0 ? go(R.part, R.at - 1) : R.part > 0 ? go(R.part - 1, 'last') : undefined);
function turn(by) { // a turn can be in two parts, where everyone left halfway
  const r = R, from = r.want ?? r.part, now = turnOf(r, from);
  let i = from;
  if (by > 0) { while (i < r.info.parts.length && turnOf(r, i) === now) i++; if (i === r.info.parts.length) return go(i - 1, 'last'); return go(i, 0); }
  const first = r.info.parts.findIndex((p) => p.turn === now);
  if (from !== first || (r.want == null && r.at > 0)) return go(first, 0);
  return first > 0 ? go(r.info.parts.findIndex((p) => p.turn === turnOf(r, first - 1)), 0) : undefined;
}
function play(on) {
  const r = R;
  clearTimeout(r.timer);
  r.playing = on;
  drawBar(r);
  if (!on) return;
  r.timer = setTimeout(async () => {
    try { await forward(); } catch (e) { if (R === r) { play(false); ctx.toast(e.message, 'error'); } return; }
    if (R === r && r.playing) play(!atEnd(r));
  }, (r.at === 0 ? TURN_MS : STEP_MS) / r.speed);
}
// A click on a control: stops the playing, except for play itself.
function press(what) {
  const r = R;
  if (!r?.table || !r.count) return;
  if (what === 'play') { if (!r.playing && atEnd(r)) go(0, 0).then(() => { if (R === r) play(true); }, fail); else play(!r.playing); return; }
  play(false);
  Promise.resolve({ next: forward, back, nextTurn: () => turn(1), prevTurn: () => turn(-1) }[what]()).catch(fail);
}
const fail = (e) => ctx.toast(e.message, 'error');

// ---------------------------------------------------------------- the bar above
function heading(r) {
  const el = document.createElement('header'), duel = r.info.players.length === 2;
  el.className = 'replay-head';
  el.innerHTML = `
    <button type="button" class="btn replay-leave" data-close aria-label="Leave the replay">${icon('back')}<span>Leave</span></button>
    <h1>${esc(names([...r.info.players].sort((a, b) => (b.id === r.seat) - (a.id === r.seat)).map((p) => p.name)))}, ${day(r.info.at)}</h1>
    <label class="replay-seat"><span>Seen from</span><select class="input" data-set="seat" aria-label="Seen from">${r.info.players.map((p) => `<option value="${esc(p.id)}"${p.id === r.seat ? ' selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label>
    ${ctx.pickPlayer && r.info.players.some((p) => p.account && p.account !== ctx.me()) ? `<button type="button" class="btn replay-people" data-people aria-label="The players: add a friend, or report">${icon('users')}<span>Players</span></button>` : ''}
    <button type="button" class="btn replay-log" data-log aria-pressed="false" aria-label="The log">${icon('book')}<span>Log</span></button>
    ${duel ? `<button type="button" class="btn replay-hands" data-hands aria-pressed="true" aria-label="Show both hands">${icon('eye')}<span>Both hands shown</span></button>` : ''}`;
  el.addEventListener('click', (e) => {
    if (e.target.closest('[data-close]')) return ctx.close();
    if (e.target.closest('[data-people]')) return ctx.pickPlayer(r.info);
    if (e.target.closest('[data-log]')) return e.target.closest('[data-log]').setAttribute('aria-pressed', String(r.table.toggleLog()));
    const b = e.target.closest('[data-hands]');
    if (!b) return undefined;
    r.oneHand = !r.oneHand;
    b.setAttribute('aria-pressed', String(!r.oneHand));
    b.querySelector('span').textContent = r.oneHand ? 'One hand shown' : 'Both hands shown';
    return go(r.part, r.at).catch(fail);
  });
  el.querySelector('select').addEventListener('change', (e) => { r.seat = e.target.value; e.target.blur(); go(r.part, r.at).catch(fail); });
  return el;
}
// The hand across the table, face up beside its player's panel (a duel's: in a larger game, change the seat).
function drawTheirs(r, f, cards) {
  const list = r.oneHand ? [] : f.hand || [], key = list.join('|');
  r.theirs.hidden = !list.length;
  if (r.theirs._key === key) return;
  r.theirs._key = key;
  r.theirs.replaceChildren(...list.map((id) => { const c = renderCard(cards[id], { size: 'hand' }); c.dataset.cardRef = id; return c; }));
}

// ---------------------------------------------------------------- the controls
function controls(r) {
  const el = document.createElement('section');
  el.className = 'replay-bar';
  const name = (id) => r.info.players.find((p) => p.id === id)?.name || '';
  // a turn is as wide as it was busy
  const turns = r.info.parts.map((p, i) => ({ ...p, i })).filter((p, i, l) => !i || l[i - 1].turn !== p.turn);
  for (const t of turns) t.size = Math.sqrt(r.info.parts.filter((p) => p.turn === t.turn).reduce((n, p) => n + (p.size || 1), 0));
  const most = Math.max(...turns.map((t) => t.size));
  const btn = (act, label, html, cls = '') => `<button type="button" class="replay-btn ${cls}" data-do="${act}" title="${label}" aria-label="${label}">${html}</button>`;
  const chev = icon('chevron');
  el.innerHTML = `
    <div class="replay-turns" role="group" aria-label="Turns">${turns.map((t) => `<div class="replay-turn" style="flex-grow:${(1 + 3 * t.size / most).toFixed(2)};--seat:${t.active ? playerColour(r.info, t.active) : '#8d8371'}"><button type="button" data-turn="${t.i}" title="${t.turn ? `Turn ${t.turn}, ${esc(name(t.active))}` : 'Opening hands'}">${t.turn || 'Start'}</button></div>`).join('')}</div>
    <input type="range" class="replay-scrub" min="0" value="0" aria-label="Step in this turn">
    <div class="replay-row">
      ${btn('back', 'Step back (←)', `<span class="flip">${chev}</span>`)}
      ${btn('play', 'Play or pause (Space)', '', 'main')}
      ${btn('next', 'Step forward (→)', chev)}
      <p class="replay-said" aria-live="polite"><b></b> <span></span></p>
      <div class="seg replay-speed" role="radiogroup" aria-label="Speed">${SPEEDS.map(([s, l]) => `<button type="button" role="radio" data-speed="${s}" aria-checked="${s === r.speed}"${s === r.speed ? ' class="on"' : ''}>${l}</button>`).join('')}</div>
    </div>`;
  el.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.do) return press(b.dataset.do);
    if (b.dataset.turn) { play(false); return go(Number(b.dataset.turn), 0).catch(fail); }
    r.speed = Number(b.dataset.speed);
    for (const x of el.querySelectorAll('[data-speed]')) { x.setAttribute('aria-checked', String(x === b)); x.classList.toggle('on', x === b); }
    if (r.playing) play(true);
  });
  el.querySelector('.replay-scrub').addEventListener('input', (e) => { const at = Number(e.target.value); play(false); go(r.part, at).catch(fail); });
  return el;
}

function drawBar(r) {
  const q = (s) => r.bar.querySelector(s), p = q('[data-do="play"]');
  p.innerHTML = r.playing ? BARS : icon('play');
  p.setAttribute('aria-pressed', String(r.playing));
  if (!r.count) return;
  const t = r.turn, who = r.info.players.find((x) => x.id === t?.active)?.name;
  q('.replay-said b').textContent = r.phase === 'ended' ? 'The game is over.' : r.phase === 'playing' && who ? `Turn ${t.number}, ${who}, ${PHASE[t.step] || 'start'}.` : 'Opening hands.';
  q('.replay-said span').textContent = r.said;
  const s = q('.replay-scrub'), now = turnOf(r, r.part);
  s.max = r.count - 1; s.value = r.at; s.disabled = r.count < 2;
  for (const b of r.bar.querySelectorAll('[data-turn]')) {
    const n = turnOf(r, Number(b.dataset.turn)), on = n === now, was = b.hasAttribute('aria-current');
    b.parentNode.classList.toggle('done', n < now);
    if (!on) { b.removeAttribute('aria-current'); continue; }
    b.setAttribute('aria-current', 'step');
    b.parentNode.style.setProperty('--at', `${(r.at / Math.max(1, r.count - 1)) * 100}%`);
    b.parentNode.append(s); // the steps of this turn are dragged along inside it
    if (!was) { const box = q('.replay-turns'); box.scrollTo({ left: b.parentNode.offsetLeft - box.clientWidth / 2 }); }
  }
  q('[data-do="back"]').disabled = !r.part && !r.at;
  q('[data-do="next"]').disabled = atEnd(r);
}

const KEYS = { ' ': 'play', ArrowRight: 'next', ArrowLeft: 'back', PageDown: 'nextTurn', PageUp: 'prevTurn' };
function onKey(e) {
  if (!R || e.ctrlKey || e.metaKey || e.altKey || !KEYS[e.key]) return;
  if (e.target.closest?.('select, input, textarea, dialog, [role="dialog"], .tb-scrim')) return;
  e.preventDefault(); e.stopImmediatePropagation();
  if (!e.repeat || e.key !== ' ') press(KEYS[e.key]);
}
