// The replay viewer: a finished game on the table again, one step at a time (server/replays.js).
//   initReplay(ctx)   ctx: { api, toast, loadPreview, settings }
//   openReplay(id)    fills #replay and plays from the start; closeReplay() clears it
// It is the game's own table with nobody sitting at it, and these controls where the big button would be. Each turn is
// fetched when it is needed (the next one ahead of time) as a list of states; stepping back just shows an earlier one.
import { esc, icon } from './settings.js';

const $ = (id) => document.getElementById(id);
const SPEEDS = [0.5, 1, 2, 4];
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
    const root = $('replay').querySelector('.replay-table');
    root.innerHTML = '';
    r.bar = controls(r);
    r.table = mountTable(root, { me: null, preview, controls: r.bar, onLeave: () => ctx.close(), settings: ctx.settings });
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

// ---------------------------------------------------------------- the controls
function controls(r) {
  const el = document.createElement('div');
  el.className = 'replay-bar';
  const turns = r.info.parts.map((p, i) => ({ ...p, i })).filter((p, i, l) => !i || l[i - 1].turn !== p.turn);
  const name = (id) => r.info.players.find((p) => p.id === id)?.name || '';
  const btn = (act, label, html, cls = '') => `<button type="button" class="replay-btn ${cls}" data-do="${act}" title="${label}" aria-label="${label}">${html}</button>`;
  const chev = icon('chevron'), left = `<span class="flip">${chev}</span>`;
  el.innerHTML = `
    <p class="replay-said" aria-live="polite"></p>
    <input type="range" class="replay-scrub" min="0" value="0" aria-label="Step in this turn">
    <div class="replay-row">
      ${btn('prevTurn', 'Previous turn (Page Up)', left + left, 'two')}${btn('back', 'Step back (←)', left)}
      ${btn('play', 'Play or pause (Space)', '', 'main')}
      ${btn('next', 'Step forward (→)', chev)}${btn('nextTurn', 'Next turn (Page Down)', chev + chev, 'two')}
    </div>
    <label><span>Turn</span><select data-set="turn">${turns.map((p) => `<option value="${p.i}">${p.turn ? `${p.turn} · ${esc(name(p.active))}` : 'Opening hands'}</option>`).join('')}</select></label>
    <label><span>Seat</span><select data-set="seat">${r.info.players.map((p) => `<option value="${esc(p.id)}"${p.id === r.seat ? ' selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label>
    <label><span>Speed</span><select data-set="speed">${SPEEDS.map((s) => `<option value="${s}"${s === r.speed ? ' selected' : ''}>${s}×</option>`).join('')}</select></label>
    <button type="button" class="btn sm" data-close>${icon('back')}Close replay</button>`;
  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-do]');
    if (b) press(b.dataset.do);
    else if (e.target.closest('[data-close]')) ctx.close();
  });
  el.addEventListener('change', (e) => {
    const what = e.target.dataset.set, value = e.target.value; // read first: stopping draws the controls again
    if (!what) return;
    e.target.blur(); // the arrow keys step again
    if (what === 'speed') { r.speed = Number(value); if (r.playing) play(true); return; }
    if (what === 'turn') { play(false); go(Number(value), 0).catch(fail); return; }
    r.seat = value;
    go(r.part, r.at).catch(fail);
  });
  el.querySelector('.replay-scrub').addEventListener('input', (e) => { const at = Number(e.target.value); play(false); go(r.part, at).catch(fail); });
  return el;
}

function drawBar(r) {
  const q = (s) => r.bar.querySelector(s), p = q('[data-do="play"]');
  p.innerHTML = r.playing ? BARS : icon('play');
  p.setAttribute('aria-pressed', String(r.playing));
  if (!r.count) return;
  q('.replay-said').textContent = r.said;
  q('.replay-said').title = r.said;
  const s = q('.replay-scrub');
  s.max = r.count - 1; s.value = r.at; s.disabled = r.count < 2;
  s.style.setProperty('--at', `${(r.at / Math.max(1, r.count - 1)) * 100}%`);
  q('[data-set="turn"]').value = String(r.info.parts.findIndex((x) => x.turn === turnOf(r, r.part)));
  for (const [act, off] of [['back', !r.part && !r.at], ['prevTurn', !r.part && !r.at], ['next', atEnd(r)], ['nextTurn', atEnd(r)]]) q(`[data-do="${act}"]`).disabled = off;
}

const KEYS = { ' ': 'play', ArrowRight: 'next', ArrowLeft: 'back', PageDown: 'nextTurn', PageUp: 'prevTurn' };
function onKey(e) {
  if (!R || e.ctrlKey || e.metaKey || e.altKey || !KEYS[e.key]) return;
  if (e.target.closest?.('select, input, textarea, dialog, [role="dialog"], .tb-scrim')) return;
  e.preventDefault(); e.stopImmediatePropagation();
  if (!e.repeat || e.key !== ' ') press(KEYS[e.key]);
}
