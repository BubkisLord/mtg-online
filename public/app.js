// The app shell: login state, the socket, screen switching, the tavern, the waiting room, and
// mounting the game table (table/table.js) when a game starts. Decks live in decks.js, player
// settings and the small shared UI helpers in settings.js.
import { esc, icon, SIGIL, avatar, pips, dialog, openSettings, setHost, getSettings, onSettingsChange } from './settings.js';
import { forgetCustom, initDecks, openLibrary, openBuilder, refreshDecks, getDecks, cardData, deckThumb, groupOf, GROUP_ORDER, hoverCard, hideHover } from './decks.js';
import { initOfficial, openOfficial } from './official.js';
import { initStats, openStats } from './stats.js';
import { initReviews, openReviews, reviewsChanged, approvalTag } from './reviews.js';
import { initEditor, openEditor } from './editor.js';
import { initReplay, openReplay, closeReplay } from './replay.js';
import { installWiki, WIKI_KEY, closeWiki } from './wiki.js';
import { LESSONS, lessonsDone } from './lesson-data.js';
import { normName } from './names.js';
import { tutorialGameDone } from './guide-data.js';
import { setCustomTerms } from './glossary-data.js';
import { initPeople, refreshPeople, openPlayer, pickPlayer, inviteFriends, invited, onQueued, offQueue, requeue, recoveryNudge } from './people.js';
import { installLongPress } from './long-press.js';

const $ = (id) => document.getElementById(id);
window.$ = $; // gamepad.js (a classic script) uses it
let STATIC = null, ME = null, ws = null, state = null, me = null, serverBuild = null;
let screen = null;
let preview = null; // preview.js, once loaded

// ---------------------------------------------------------------- toasts, confirm, banner
const TOAST_ICON = { error: 'error', ok: 'ok', '': 'info' };
function toast(text, kind = '') {
  const el = document.createElement('div');
  el.className = `toast ${kind}`;
  el.setAttribute('role', kind === 'error' ? 'alert' : 'status');
  el.innerHTML = `${icon(TOAST_ICON[kind] || 'info')}<span>${esc(text)}</span>`;
  const box = $('toasts');
  box.append(el);
  while (box.children.length > 3) box.firstElementChild.remove();
  setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 260); }, kind === 'error' ? 5200 : kind === 'warn' ? 7000 : 3400);
}
window.toast = toast;

async function askConfirm(message, { title = 'Are you sure?', ok = 'OK', danger = false, cancel = 'Cancel' } = {}) {
  const d = dialog({
    title, body: `<p>${esc(message)}</p>`,
    foot: `<button class="btn ghost" data-close>${esc(cancel)}</button><button class="btn ${danger ? 'danger solid' : 'primary'}" data-ok>${esc(ok)}</button>`,
    onOpen: (el, close) => { el.querySelector('[data-ok]').onclick = () => close(true); el.querySelector('[data-ok]').focus(); },
  });
  return !!(await d.done);
}

function banner(text) {
  const b = $('banner');
  if (!text) { b.classList.add('hidden'); return; }
  b.innerHTML = `<span class="spin"></span>${esc(text)}`;
  b.classList.remove('hidden');
}

async function api(path, opts = {}) {
  const r = await fetch(path, { ...opts, headers: { 'content-type': 'application/json', ...(opts.headers || {}) } });
  if (r.status === 401) { window.Session?.set(null); location.replace('/login.html'); throw new Error('Logged out'); }
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(data.error || `Error ${r.status}`), { data, status: r.status });
  return data;
}

const TITLES = { lobby: 'MTG Online', waiting: 'Waiting room', table: 'In game', decks: 'Deck library', builder: 'Deckbuilder', official: 'Official decks', stats: 'Player stats', editor: 'Card editor', reviews: 'Reviews', replay: 'Replay' };
function show(name) {
  if (screen === name) return;
  $('boot')?.remove();
  if (screen === 'replay') closeReplay();
  screen = name;
  for (const s of Object.keys(TITLES)) {
    const el = $(s);
    const on = s === name;
    el.classList.toggle('hidden', !on);
    if (on) { el.classList.remove('enter'); void el.offsetWidth; el.classList.add('enter'); }
  }
  document.title = name === 'waiting' && state ? `Table ${state.code} · MTG Online` : name === 'lobby' ? 'MTG Online' : `${TITLES[name]} · MTG Online`;
  if (name === 'lobby') { refreshPeople(); refreshOpenGames(); loadRecord(); renderLearn(); }
}

// ---------------------------------------------------------------- seats remembered per game (reconnects)
const SEAT_TTL = 24 * 3600 * 1000;
const seats = () => { try { return JSON.parse(localStorage.getItem('mtg.seats') || '{}'); } catch { return {}; } };
const saveSeat = (code, token) => { const s = seats(); s[code] = { token, at: Date.now() }; localStorage.setItem('mtg.seats', JSON.stringify(s)); };
const forgetSeat = (code) => { const s = seats(); delete s[code]; localStorage.setItem('mtg.seats', JSON.stringify(s)); };
function pruneSeats() { const s = seats(); for (const [c, v] of Object.entries(s)) if (Date.now() - v.at > SEAT_TTL) delete s[c]; localStorage.setItem('mtg.seats', JSON.stringify(s)); }

// ---------------------------------------------------------------- socket
let retry = 0, everConnected = false, wantRoom = false;
function connect() {
  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  ws = new WebSocket(`${proto}://${location.host}`, window.Session?.protocols());
  ws.onopen = () => {
    if (everConnected && retry > 0) toast('Reconnected', 'ok');
    everConnected = true; retry = 0;
    banner(null); window.Sound?.setOnline?.(true);
    const code = new URLSearchParams(location.search).get('game') || sessionStorage.getItem('mtg.game');
    if (code) { wantRoom = true; send({ type: 'join', code, token: seats()[code]?.token }); } else requeue();
  };
  ws.onclose = () => {
    window.Sound?.setOnline?.(false);
    if (everConnected) banner('Connection lost. Reconnecting…');
    const wait = Math.min(8000, 700 * 2 ** retry++);
    setTimeout(async () => {
      // Logged out: api() went to the login page. A network error (the server is restarting) keeps retrying.
      await window.Session?.changing; // a new password: this tab's new login is on its way
      try { await api('/api/me'); } catch (e) { if (e.message === 'Logged out') return; }
      connect();
    }, wait);
  };
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.type === 'build') { if (serverBuild && serverBuild !== msg.id) location.reload(); serverBuild = msg.id; return; }
    if (msg.type === 'joined') {
      if (me !== msg.playerId) teardownTable();
      me = msg.playerId;
      wantRoom = true;
      if (trying) trying = msg.code === trying || trying === true ? msg.code : null;
      sessionStorage.setItem('mtg.game', msg.code);
      if (msg.token) saveSeat(msg.code, msg.token);
      if (msg.notice) toast(msg.notice);
      history.replaceState(null, '', `/?game=${msg.code}`);
    } else if (msg.type === 'state') {
      state = msg.state;
      render(msg.events || []);
    } else if (msg.type === 'kicked' || msg.type === 'closed') {
      forgetSeat(msg.code); leaveLocal();
      toast(msg.type === 'kicked' ? 'The host removed you from that table' : 'That table has closed');
    } else if (msg.type === 'reviews') { // a deck was sent for review or answered, or a custom card changed
      reviewsChanged(msg.deck); if (!msg.deck) refreshDecks().catch(() => {});
    } else if (msg.type === 'friends') { // a request, an answer, or a friend's setting changed
      friendsChanged();
    } else if (msg.type === 'queued') { onQueued(msg);
    } else if (msg.type === 'unqueued') { offQueue();
    } else if (msg.type === 'matched') {
      offQueue(); toast('Found a game!', 'ok'); window.Sound?.alert?.('turn');
      for (const d of document.querySelectorAll('dialog[open]')) d.close();
    } else if (msg.type === 'invited') { invited(msg);
    } else if (msg.type === 'inviteSent') {
      toast(msg.online ? 'Invited' : 'They’re offline: the table is on their list if they log in', 'ok');
    } else if (msg.type === 'reported') {
      toast('Report saved on the host’s PC. Thanks!', 'ok');
    } else if (msg.type === 'error') {
      if (msg.gone) { forgetSeat(msg.gone); if (state?.code === msg.gone || !state) leaveLocal(); }
      toast(msg.message, 'error');
    }
  };
}
function send(m) { if (ws?.readyState === 1) ws.send(JSON.stringify(m)); else toast('Not connected to the server yet', 'error'); }
const act = (action) => send({ type: 'action', action });
const join = (code, extra = {}) => send({ type: 'join', code, token: seats()[code]?.token, ...extra });

async function friendsChanged() {
  refreshPeople(); refreshOpenGames();
  try { ME.players = (await api('/api/me')).players; } catch { return; }
  refreshDecks().catch(() => {});
}

function leaveLocal() {
  teardownTable();
  state = null; me = null; wantRoom = false;
  sessionStorage.removeItem('mtg.game');
  history.replaceState(null, '', '/');
  show('lobby');
}

function render(events) {
  if (!state) return;
  if (screen === 'replay' && replayFrom === 'table' && state.phase !== 'ended') { toast('Your table is starting the next game'); endReplay(); return; }
  const inRoom = ['lobby', 'waiting', 'table'].includes(screen) || wantRoom;
  if (state.phase === 'lobby') {
    teardownTable();
    if (inRoom) { show('waiting'); wantRoom = false; import('./table/table.js').catch(() => {}); } // the table's code comes while everyone gets ready
    renderWaiting();
  } else {
    if (inRoom) { show('table'); wantRoom = false; }
    if (screen === 'table') updateTable(events);
  }
  renderRejoin();
}

// ---------------------------------------------------------------- the game table
let table = null, tableFor = null, tableLoading = null;
async function loadPreview() {
  if (preview) return preview;
  try { preview = await import('./preview.js'); } catch (e) { console.warn('preview.js is not available yet:', e.message); preview = null; }
  // Customise in any card's preview: my art for that card, in every deck I play (a game in progress
  // shows it on my copies at once). Custom cards and tokens have no printings to choose from.
  import('./customise.js').then((cz) => {
    cz.loadMyArt(api);
    preview?.setArtChoices?.((card) => cz.myArt()[card.id] || null);
    preview?.setCustomiser?.((card) => (ME?.player && /^[0-9a-f-]{36}$/.test(card?.id || '') && !card.isToken && !card.token ? () => cz.openCardArt({ api, toast, card }) : null));
    cz.onArtChange((card, print) => { if (state && state.phase !== 'lobby' && ws?.readyState === 1) send({ type: 'looks', card, print }); });
  });
  return preview;
}
function ensureTable() {
  const key = `${state.code}:${me}`;
  if (table && tableFor === key) return Promise.resolve(table);
  if (tableLoading && tableFor === key) return tableLoading;
  teardownTable();
  tableFor = key;
  const root = $('tableRoot');
  root.innerHTML = `<div class="loading"><span class="spin"></span>Setting the table…</div>`;
  tableLoading = (async () => {
    const pv = await loadPreview();
    let t;
    try {
      const mod = await import('./table/table.js');
      if (tableFor !== key) return null;
      root.innerHTML = '';
      t = mod.mountTable(root, { me, send: (action) => send({ type: 'action', action }), preview: pv, onLeave: leaveTable, onReport: (note) => send({ type: 'report', note }), onPlayers: ME.player ? () => pickPlayer(state) : null, onReplay: watchReplay, settings: { getSettings, onSettingsChange, openSettings } });
    } catch (e) {
      console.warn('The table could not be loaded:', e);
      t = fallbackTable(root, e);
    }
    if (tableFor !== key) { t?.destroy?.(); return null; }
    table = t;
    return t;
  })();
  return tableLoading;
}
let pendingEvents = [];
async function updateTable(events) {
  pendingEvents.push(...events);
  const t = await ensureTable();
  if (!t || !state || state.phase === 'lobby') return;
  const ev = pendingEvents; pendingEvents = [];
  try { t.update(state, ev); } catch (e) { console.error('table.update failed:', e); }
}
function teardownTable() {
  if (table) { try { table.destroy?.(); } catch (e) { console.error(e); } }
  table = null; tableFor = null; tableLoading = null; pendingEvents = [];
  const root = $('tableRoot'); if (root) root.innerHTML = '';
}
// Shown only if table/table.js is missing or fails: who is playing, the log, and a way out.
function fallbackTable(root, err) {
  root.innerHTML = `<div class="table-fallback"><div class="panel">
    <p class="eyebrow">Table <span id="fbCode"></span></p>
    <h2>The table couldn't be drawn</h2>
    <p class="muted">The game is running on the server, but this page couldn't load the table${err?.message ? ` (${esc(err.message)})` : ''}. Reloading usually fixes it.</p>
    <div id="fbPlayers" class="row" style="display:flex;gap:10px;flex-wrap:wrap"></div>
    <ol id="fbLog"></ol>
    <div style="display:flex;gap:10px;justify-content:flex-end"><button class="btn ghost" id="fbLeave">${icon('door')}Back to the tavern</button><span style="flex:1"></span><button class="btn danger" id="fbConcede">Concede</button><button class="btn primary" id="fbReload">${icon('refresh')}Reload</button></div>
  </div></div>`;
  root.querySelector('#fbReload').onclick = () => location.reload();
  root.querySelector('#fbLeave').onclick = () => leaveTable();
  root.querySelector('#fbConcede').onclick = async () => { if (await askConfirm('Concede this game?', { ok: 'Concede', danger: true })) act({ type: 'concede' }); };
  return {
    update(s) {
      root.querySelector('#fbCode').textContent = s.code;
      root.querySelector('#fbPlayers').innerHTML = s.players.map((p) => `<span class="chip">${avatar(p.name, { cls: 'sm' })}${esc(p.name)}${p.lost ? ' (out)' : ''}</span>`).join('');
      root.querySelector('#fbLog').innerHTML = (s.log || s.chronicle || []).slice(-30).map((l) => `<li>${esc(l.text)}</li>`).join('');
      root.querySelector('#fbConcede').classList.toggle('hidden', !!s.spectator || s.phase !== 'playing');
    },
    destroy() { root.innerHTML = ''; },
  };
}
// The table draws its own menu (settings, leave, concede) and reaches the app only through events:
//   window 'mtg:open-settings'  -> open the settings dialog
//   onLeave() / 'table:leave'   -> leave the table (a confirm first while the game is on)
//   window 'mtg:settings'       <- dispatched by settings.js on every change, so the table applies it live
// ---------------------------------------------------------------- replays (replay.js)
let replayFrom = 'lobby'; // the screen it was opened from, to go back to
function watchReplay(id) {
  if (screen !== 'replay') replayFrom = screen || 'lobby';
  if (screen === 'table') teardownTable(); // its keys would still play; it is drawn again on the way back
  show('replay');
  if (!state) history.replaceState(null, '', `/?replay=${encodeURIComponent(id)}`);
  openReplay(id);
}
function endReplay() {
  if (screen !== 'replay') return;
  if (!state) history.replaceState(null, '', '/');
  if (replayFrom === 'table' && state) { wantRoom = true; render([]); } else show(replayFrom === 'table' ? 'lobby' : replayFrom);
}

let leaving = false, trying = null; // trying: the code of the table a custom card is being tried at (true until it opens)
async function leaveTable() {
  if (leaving || !state) return;
  leaving = true;
  try {
    const playing = state.phase === 'playing' && !state.spectator && !state.practice; // a practice game needs no warning
    if (playing && !(await askConfirm('Your seat stays yours: you can come back from the tavern while the game is on.', { title: 'Leave the table?', ok: 'Leave', cancel: 'Stay' }))) return;
    send({ type: 'leave' });
    const back = trying === state.code;
    if (state?.phase === 'ended' || back) forgetSeat(state.code);
    leaveLocal();
    if (back) openEditor(); // from "Try it": back to the card
  } finally { leaving = false; }
}
addEventListener('mtg:open-settings', () => openSettings());
$('tableRoot').addEventListener('table:leave', () => leaveTable());

// ---------------------------------------------------------------- tavern
const modeName = (id) => STATIC?.modes[id]?.name || id;
const PHASE_LABEL = { lobby: 'Gathering', playing: 'In play', mulligan: 'Dealing', ended: 'Finished' };
const phaseLabel = (p) => PHASE_LABEL[p] || 'In play';
const nameList = (l) => l.join(', ').replace(/, ([^,]*)$/, ' and $1');
let lastGames = null;
const seatedAt = (g) => !!(g.you || seats()[g.code]);
async function refreshOpenGames() {
  if (screen !== 'lobby' || document.hidden) return;
  try { lastGames = await api('/api/games'); } catch { if (lastGames === null) $('openGames').innerHTML = `<div class="empty">${icon('wifiOff')}<span>Couldn’t load the tables.<br>Retrying in a moment…</span></div>`; return; }
  const box = $('openGames');
  // tables you sit at first, then ones gathering players, then games in play
  const rank = (g) => (seatedAt(g) ? 0 : g.phase === 'lobby' ? 1 : 2);
  const list = lastGames.slice().sort((x, y) => rank(x) - rank(y));
  if (!list.length) {
    box.innerHTML = `<div class="empty">${icon('table')}<span>No open tables right now.<br>Create one, or find a game.</span></div>`;
  } else {
    box.innerHTML = list.map((g) => {
      const mine = seatedAt(g);
      const lobby = g.phase === 'lobby';
      const full = g.players.length >= (g.seats || STATIC?.modes[g.mode]?.maxPlayers || 4);
      const why = { friend: 'Friend', invited: 'Invited' }[g.why];
      const canJoin = lobby && !full && ME.player;
      const label = mine ? 'Return' : canJoin ? 'Join' : 'Watch';
      const what = `${label} table ${g.code}`;
      return `<div class="table-row${mine ? ' mine' : ''}">
        <span class="table-code">${esc(g.code)}</span>
        <div class="table-meta">
          <div class="line1"><span class="tag ${lobby ? 'ok' : 'brass'}">${phaseLabel(g.phase)}</span><span class="mode">${esc(modeName(g.mode))}</span>${mine ? '<span class="you-dot" title="You have a seat here"><i class="dot"></i><span>Your seat</span></span>' : ''}${why ? `<span class="tag brass">${why}</span>` : ''}${g.visibility === 'private' ? `<span class="tbl-lock" title="Private table">${icon('lock')}</span>` : ''}${!mine && full && lobby ? '<span class="muted">· Full</span>' : ''}</div>
          <div class="line2"><span class="stack-av">${g.players.map((n) => avatar(n, { cls: 'sm' })).join('')}</span><span class="names">${esc(nameList(g.players))}</span></div>
        </div>
        <button class="btn ${label === 'Watch' ? '' : 'primary'} sm" data-join="${esc(g.code)}" data-watch="${label === 'Watch' ? 1 : ''}" aria-label="${esc(what)}">${label === 'Watch' ? icon('eye') : ''}${label}</button>
      </div>`;
    }).join('');
    for (const b of box.querySelectorAll('[data-join]')) b.onclick = () => { wantRoom = true; join(b.dataset.join, b.dataset.watch ? { spectate: true } : {}); };
  }
  moreBelow(box);
  renderRejoin();
}
// A soft fade at the bottom of a scrolling list while there is more below.
function moreBelow(el) {
  const check = () => el.classList.toggle('more', el.scrollHeight - el.scrollTop - el.clientHeight > 4);
  if (!el.dataset.more) { el.dataset.more = '1'; el.addEventListener('scroll', check, { passive: true }); addEventListener('resize', check); }
  check();
}
setInterval(refreshOpenGames, 4000);
document.addEventListener('visibilitychange', refreshOpenGames);

// "Continue your game": a seat you hold (this browser, or your account on the server) gets the hero's
// primary action; Create game steps down to a secondary button while it shows.
function renderRejoin() {
  const box = $('rejoin');
  let g = null;
  if (state && !state.spectator) g = { code: state.code, phase: state.phase, mode: state.options?.mode, players: state.players.map((p) => p.name) };
  else g = (lastGames || []).find(seatedAt) || null;
  const show = !!g && screen === 'lobby';
  $('createBtn').classList.toggle('primary', !show);
  if (!show) { box.innerHTML = ''; return; }
  const others = g.players.filter((n) => n !== ME.player?.name);
  const sig = JSON.stringify(g);
  if (box.dataset.sig === sig && box.childElementCount) return;
  box.dataset.sig = sig;
  box.innerHTML = `<div class="rejoin" role="group" aria-label="Your table">
    <span class="rejoin-code">${esc(g.code)}</span>
    <div class="rejoin-meta">
      <div class="eyebrow">Continue your game</div>
      <div class="rejoin-line">${esc(modeName(g.mode))} · ${phaseLabel(g.phase).toLowerCase()}${others.length ? ` · with ${esc(nameList(others))}` : ''}</div>
    </div>
    <button class="btn primary" id="rejoinBtn">${icon('play')}Return to the table</button>
  </div>`;
  $('rejoinBtn').onclick = () => { wantRoom = true; if (state && state.code === g.code) render([]); else join(g.code); };
}

// Five real cards fanned beside the hero, a fresh random hand on every visit: a planeswalker, a
// non-legendary card, a legendary creature, another creature and another legendary creature.
const FAN_SLOTS = [
  't:planeswalker f:commander',
  '-t:legendary -t:land -t:creature f:commander',
  't:legendary t:creature f:commander',
  't:creature -t:legendary f:commander',
  't:legendary t:creature f:commander',
];
async function renderHeroFan() {
  const fan = $('heroFan');
  if (fan.childElementCount) return;
  const draw = async (q) => { try { const r = await fetch('/api/cards/random?q=' + encodeURIComponent(q)); return r.ok ? r.json() : null; } catch { return null; } };
  const cards = await Promise.all(FAN_SLOTS.map(draw));
  if (cards.some((c) => !c) || fan.childElementCount) return;
  const { renderCard } = await import('./card-frame.js');
  const order = cards; // left to right, in slot order
  const mid = (order.length - 1) / 2;
  const els = order.map((c) => renderCard(c, { size: 'hand', eager: true }));
  // art not yet cached is fetched from Scryfall on first view: deal the hand once it has loaded (6 s at most)
  const loaded = (img) => (img.complete ? Promise.resolve() : new Promise((r) => { img.onload = r; img.addEventListener('error', r); }));
  await Promise.race([Promise.all(els.flatMap((el) => [...el.querySelectorAll('img')].map(loaded))), new Promise((r) => setTimeout(r, 6000))]);
  if (fan.childElementCount) return;
  order.forEach((c, i) => {
    const el = els[i];
    const k = i - mid;
    el.classList.add('fan-card');
    el.style.setProperty('--k', String(k));
    el.style.setProperty('--k2', String(k * k));
    el.style.setProperty('--d', `${i * 70}ms`);
    el.style.setProperty('--w', 'var(--fan-w)');
    el.dataset.cardRef = c.id;
    fan.append(el);
  });
}

function setupTavern() {
  $('brandSigil').outerHTML = SIGIL;
  $('heroSigil').outerHTML = SIGIL;
  $('settingsBtn').innerHTML = icon('gear');
  for (const b of document.querySelectorAll('[data-open-settings]')) { b.innerHTML = icon('gear'); b.onclick = () => openSettings(); }
  $('settingsBtn').onclick = () => openSettings();
  $('logout').innerHTML = `${icon('door')}<span class="lbl">Log out</span>`;
  $('logout').onclick = async () => { await fetch('/api/logout', { method: 'POST' }); window.Session?.set(null); location.replace('/login.html'); };
  // Another player in this tab only: other tabs keep who they are.
  $('switchUser').innerHTML = `${icon('refresh')}<span class="lbl">Switch player</span>`;
  $('switchUser').ariaLabel = 'Switch player'; $('logout').ariaLabel = 'Log out'; // phones show only the icons
  $('switchUser').onclick = () => location.assign('/login.html?switch=1');
  const name = ME.player?.name || 'Spectator';
  $('whoami').innerHTML = `${avatar(name, { key: ME.player?.id || 'spectator' })}<div><div class="who-name">${esc(name)}</div><div class="who-role">${ME.host ? 'Host' : ME.player ? 'Player' : 'Spectator'}</div></div>`;
  const hour = new Date().getHours();
  $('greeting').textContent = ME.player ? `${hour < 5 ? 'Good evening' : hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'}, ${name}` : 'Welcome, spectator';
  $('createBtn').innerHTML = `${icon('plus')}Create game`;
  $('createBtn').classList.toggle('hidden', !ME.player); // spectators watch; they can't open tables
  if (!ME.player) $('codeHint').textContent = 'Type a table’s code to watch it';
  $('createBtn').onclick = () => { wantRoom = true; send({ type: 'create' }); };
  // codes use letters and the digits 2-9 (server/game/util.js)
  $('code').oninput = () => {
    const c = $('code').value.replace(/[^a-z0-9]/gi, '').toUpperCase().slice(0, 4);
    $('code').value = c;
    if (c.length === 4) { wantRoom = true; join(c); $('code').value = ''; $('code').blur(); }
  };
  $('code').onkeydown = (e) => { if (e.key === 'Escape') { $('code').value = ''; $('code').blur(); } };
  const tile = (id, ic, title, desc, extra = '') => { $(id).innerHTML = `<span class="tile-icon">${icon(ic)}</span><span class="tile-text"><span class="tile-title">${title}</span><span class="tile-desc">${desc}</span></span>${extra || `<span class="tile-go">${icon('chevron')}</span>`}`; };
  tile('decksBtn', 'library', 'Deck library', 'Your decks, friends’ decks and precons');
  tile('builderBtn', 'hammer', 'Deckbuilder', 'Search every card; build, tune and check');
  tile('editorBtn', 'quill', 'Card editor', 'Design custom cards and sets');
  tile('reviewsBtn', 'seal', 'Reviews', 'Decks waiting for your approval', `<span class="tile-count hidden" id="reviewsCount"></span><span class="tile-go">${icon('chevron')}</span>`);
  $('reviewsBtn').onclick = () => openReviews();
  $('wikiBtn').innerHTML = icon('help');
  $('wikiBtn').title = `Rules wiki (${WIKI_KEY})`;
  $('wikiBtn').setAttribute('aria-label', 'Rules wiki');
  renderLearn();
  renderLearnNudge();
  $('decksBtn').onclick = () => openLibrary();
  $('builderBtn').onclick = () => openBuilder(null);
  $('editorBtn').onclick = () => openEditor();
  $('refreshCards').innerHTML = `${icon('refresh')}Update card data`;
  $('refreshCards').classList.toggle('hidden', !ME.host);
  $('refreshCards').onclick = async () => {
    try { await api('/api/scryfall', { method: 'POST' }); toast('Downloading the latest card data in the background…'); pollCards(); } catch (e) { toast(e.message, 'error'); }
  };
}

// "Learn to play" on the main screen: the Tutorial game (a whole game, guided step by step:
// public/guide-data.js) and the short tutorials, one idea each (public/lesson-data.js), ticked when won.
// app.js starts them from data-tutorial / data-lesson. Drawn again each time the main screen shows.
function renderLearn() {
  const box = $('learnBody');
  if (!box) return;
  const done = lessonsDone();
  const played = tutorialGameDone();
  const n = LESSONS.filter((l) => done.has(l.id)).length;
  box.innerHTML = `
    <button type="button" class="learn-hero${played ? ' done' : ''}" data-tutorial>
      <span class="learn-kicker">Tutorial${played ? ' · finished' : ''}</span>
      <span class="learn-title">Your first game</span>
      <span class="learn-desc">A whole game against a bot, one step at a time: lands, spells, attacking and blocking.</span>
      <span class="btn primary sm learn-go">${played ? 'Play it again' : 'Start the tutorial'}${icon('chevron')}</span>
    </button>
    <div class="learn-side">
      <div class="learn-sub"><span>Short tutorials</span><span class="learn-n">${n ? `${n} of ${LESSONS.length} done` : 'a minute or two each'}</span></div>
      <div class="learn-list">${LESSONS.map((l) => `<button type="button" class="learn-item${done.has(l.id) ? ' done' : ''}" data-lesson="${esc(l.id)}" title="${esc(l.blurb)}"><span class="learn-tick">${done.has(l.id) ? icon('check') : ''}</span><span class="learn-name">${esc(l.title)}</span></button>`).join('')}</div>
    </div>`;
}

// First visit: offer the Tutorial game until it's started or dismissed.
function renderLearnNudge() {
  const box = $('learnNudge');
  let dismissed = false;
  try { dismissed = !!localStorage.getItem('mtg.learn.nudged'); } catch { /* blocked */ }
  if (dismissed || tutorialGameDone() || lessonsDone().size || !ME.player) { box.innerHTML = ''; return; }
  box.innerHTML = `<div class="learn-nudge">${icon('help')}<span><b>New to Magic?</b> The tutorial walks you through a whole game against a bot.</span><span class="spacer"></span><button class="btn sm primary" data-tutorial>Start the tutorial</button><button class="btn ghost sm" data-nudge-off>Not now</button></div>`;
  const off = () => { try { localStorage.setItem('mtg.learn.nudged', '1'); } catch { /* blocked */ } box.innerHTML = ''; };
  box.querySelector('[data-nudge-off]').onclick = off;
  box.querySelector('[data-tutorial]').addEventListener('click', off);
}

async function cardStatus() {
  const s = await api('/api/scryfall');
  const when = s.source?.updatedAt || s.builtAt;
  $('cardStatus').innerHTML = s.importing ? '<span class="spin"></span> Updating card data from Scryfall…'
    : s.count ? `${s.count.toLocaleString()} cards indexed <span class="sep" style="display:inline-block;vertical-align:middle;margin:0 8px"></span> Scryfall data from ${esc(new Date(when).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' }))}`
      : 'No card data yet: the host needs to update it.';
  $('refreshCards').disabled = !!s.importing;
  return s;
}
async function pollCards() { const s = await cardStatus().catch(() => null); if (s?.importing) setTimeout(pollCards, 3000); else if (s) refreshDecks().catch(() => {}); }

async function loadRecord() {
  const box = $('record');
  if (!ME.player) { box.innerHTML = `<div class="empty">${icon('eye')}<span>Spectators don’t keep a record.<br>Log in as a player to track your games.</span></div>`; return; }
  let p = null;
  try { p = await api(`/api/profile/${encodeURIComponent(ME.player.id)}`); } catch (e) { if (e.status !== 404) { box.innerHTML = `<div class="empty">${icon('error')}<span>Couldn’t load your record.<br>${esc(e.message)}</span></div>`; return; } }
  const games = p?.games || 0, wins = p?.wins || 0;
  const rate = games ? Math.round((wins / games) * 100) : 0;
  // Your most played decks (your finished games), and the table's (every game started, server/deck-plays-store.js).
  const decks = Object.entries(p?.byDeck || {}).map(([id, d]) => ({ id, ...d })).sort((a, b) => b.games - a.games || b.wins - a.wins).slice(0, 3);
  const table = await api('/api/decks/most-played?limit=3').catch(() => []);
  const timesText = (n) => (n === 1 ? 'once' : `${n}×`);
  const tableList = table.length ? `<div><h3>The table’s most played</h3><ul class="mini-list">${table.map((d) => `<li><span class="nm">${esc(d.name || 'Unknown deck')}</span><span class="num" title="Played ${d.plays} time${d.plays === 1 ? '' : 's'}, ${d.wins} win${d.wins === 1 ? '' : 's'}">${timesText(d.plays)}</span></li>`).join('')}</ul></div>` : '';
  const recent = (p?.recent || []).slice(0, 4);
  const ago = (at) => { const m = (Date.now() - new Date(at)) / 60000; return m < 60 ? `${Math.max(1, Math.round(m))} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`; };
  box.innerHTML = `
    <div class="record-stats">
      <div class="stat"><b class="num">${games}</b><span>Games</span></div>
      <div class="stat"><b class="num">${wins}</b><span>Wins</span></div>
      <div class="stat"><b class="num">${games ? `${rate}%` : '–'}</b><span>Win rate</span></div>
    </div>
    ${games ? `<div class="record-cols">
      <div><h3>Recent</h3><ul class="mini-list">${recent.map((r) => `<li><span class="wl ${r.won ? 'w' : 'l'}" title="${r.won ? 'Won' : 'Lost'}">${r.won ? 'W' : 'L'}</span><span class="nm">${esc(r.deck || 'Unknown deck')} <span class="muted small">· ${esc(modeName(r.mode))}</span></span><span class="num">${ago(r.at)}</span></li>`).join('')}</ul></div>
      <div><h3>Your most played</h3><ul class="mini-list">${decks.map((d) => `<li><span class="nm">${esc(d.name || 'Unknown deck')}</span><span class="bar" title="${d.games} game${d.games === 1 ? '' : 's'}, ${Math.round((d.wins / d.games) * 100)}% wins"><i style="width:${Math.round((d.wins / d.games) * 100)}%"></i></span><span class="num">${d.wins}–${d.games - d.wins}</span></li>`).join('')}</ul></div>
      ${tableList}
    </div>` : `<p class="record-empty">${icon('seal')}<span>No finished games yet. Your record starts with your first game.</span></p>${tableList ? `<div class="record-cols">${tableList}</div>` : ''}`}`;
  moreBelow(box);
}

// ---------------------------------------------------------------- waiting room
// The server names the host (it moves on if they leave; seat 0 is the first player after a game).
const isHost = () => !!me && (state?.host ?? state?.players[0]?.id) === me;
const mine = () => state?.players.find((p) => p.id === me);
const MODE_BLURB = {
  '1v1': 'Head to head. 20 life, 60-card decks; the first player skips their first draw.',
  ffa: 'Everyone for themselves. Attack anyone; losers leave the game.',
  commander: '40 life, 100-card singleton, command zone, tax and 21 commander damage.',
};
const playersRange = (m) => (m.minPlayers === m.maxPlayers ? `${m.minPlayers}` : `${m.minPlayers}–${m.maxPlayers}`);

function setupWaiting() {
  $('allowUnapproved').onchange = (e) => act({ type: 'allowUnapproved', on: e.target.checked });
  $('waitLeave').innerHTML = `${icon('back')}Tavern`;
  $('waitLeave').onclick = async () => {
    send({ type: 'leave' }); if (state) forgetSeat(state.code); leaveLocal();
  };
  $('copyInvite').innerHTML = `${icon('copy')}Copy invite`;
  $('copyInvite').onclick = () => copyText($('shareLink').textContent, 'Invite link copied');
  $('inviteFriends').innerHTML = `${icon('users')}<span class="lbl">Invite friends</span>`;
  $('inviteFriends').ariaLabel = 'Invite friends';
  $('inviteFriends').onclick = () => inviteFriends();
  $('randomDeck').innerHTML = `${icon('dice')}Random`;
  $('randomDeck').onclick = () => {
    const list = legalDecks().filter((d) => d.id !== mine()?.deck);
    if (!list.length) return toast('No other legal deck to pick', 'error');
    const d = list[Math.floor(Math.random() * list.length)];
    send({ type: 'deck', id: d.id });
    toast(`Random deck: ${d.name}`);
  };
  $('deckSearch').oninput = () => renderDeckChoices(true);
  $('readyBtn').onclick = () => { const p = mine(); if (p) act({ type: 'ready', ready: !p.ready }); };
  $('startBtn').onclick = () => send({ type: 'start' });
}

async function copyText(text, done) {
  try { await navigator.clipboard.writeText(text); toast(done, 'ok'); } catch {
    const t = document.createElement('textarea'); t.value = text; document.body.append(t); t.select();
    try { document.execCommand('copy'); toast(done, 'ok'); } catch { toast('Copy failed: select the text and copy it yourself', 'error'); } t.remove();
  }
}

const deckById = (id) => getDecks().find((d) => d.id === id);
// A bot's deck that isn't fully automated: a warning under its seat (the bot can't use those cards well).
// A bot's difficulty and personality: selects for the host, tags for everyone else.
const BOT_LEVELS = { easy: ['Easy', 'Misjudges threats, forgets attacks, never trades.'], medium: ['Medium', 'Goes for whoever is ahead, finishes players off, aims removal well.'], hard: ['Hard', 'Mulligans, double-blocks, saves counters, burns you out.'] };
const BOT_STYLES = { balanced: ['Balanced', 'Plays the board as it finds it.'], aggro: ['Aggressive', 'Attacks every turn and trades happily.'], control: ['Controlling', 'Holds back and saves removal for real threats.'], vengeful: ['Vengeful', 'Never forgets who hit it.'], opportunist: ['Opportunist', 'Picks on whoever is weakest.'], chaotic: ['Chaotic', 'Random targets, wild attacks.'] };
function botPersona(p, host) {
  const lv = p.botLevel || 'medium', st = p.botStyle || 'balanced';
  if (!host) return `<div class="seat-bot-persona"><span class="tag" title="${esc(BOT_LEVELS[lv][1])}">${BOT_LEVELS[lv][0]}</span><span class="tag" title="${esc(BOT_STYLES[st][1])}">${BOT_STYLES[st][0]}</span></div>`;
  const sel = (key, table, cur, label) => `<select data-bot="${esc(p.id)}" data-bot-set="${key}" aria-label="${esc(p.name)}'s ${label}">${Object.entries(table).map(([k, [l, b]]) => `<option value="${k}" title="${esc(b)}"${k === cur ? ' selected' : ''}>${l}</option>`).join('')}</select>`;
  return `<div class="seat-bot-persona">${sel('level', BOT_LEVELS, lv, 'difficulty')}${sel('style', BOT_STYLES, st, 'personality')}</div>`;
}
function botDeckWarning(id) {
  const s = id && deckById(id)?.scripted;
  if (!s || s.full >= s.total) return '';
  const pct = Math.round((100 * s.full) / Math.max(1, s.total));
  return `<div class="seat-botwarn" title="Bots only understand the cards the table runs by itself. ${s.total - s.full} of this deck's ${s.total} cards need playing by hand, so the bot will play them badly or not at all, and won't use the deck as well as it otherwise could.">⚠ ${pct}% automated: the bot will play it less well</div>`;
}

// The host gives a bot a deck (only decks legal in this mode are offered; the server checks again).
// A deck that isn't fully automated gets a popup saying what that means, with a reroll.
let botWarnOpen = null;
function setBotDeck(pid, id) {
  send({ type: 'botDeck', playerId: pid, id });
  const d = deckById(id), s = d?.scripted;
  if (s && s.full < s.total) botDeckPopup(pid, d);
  else botWarnOpen?.close(null);
}
function rerollBotDeck(pid) {
  const cur = state?.players.find((x) => x.id === pid)?.deck;
  const list = legalDecks().filter((d) => d.id !== cur);
  if (!list.length) return toast(`No other deck is legal in ${state.mode.name}`, 'error');
  const d = list[Math.floor(Math.random() * list.length)];
  toast(`Rerolled: ${d.name}`);
  setBotDeck(pid, d.id);
}
function botDeckPopup(pid, d) {
  botWarnOpen?.close(null);
  const s = d.scripted, hand = s.total - s.full, pct = Math.round((100 * s.full) / Math.max(1, s.total));
  const bot = state.players.find((x) => x.id === pid);
  const fullOnes = legalDecks().filter((x) => x.scripted && x.scripted.full >= x.scripted.total && x.id !== d.id);
  const dlg = dialog({
    cls: 'botwarn-dlg',
    title: 'Not fully automated',
    body: `<div class="botwarn-hero">${icon('alert')}<div><b>${esc(d.name)}</b><span>for ${esc(bot?.name || 'the bot')}</span></div></div>
      <div class="botwarn-meter" role="meter" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100" aria-label="Automated"><i style="width:${pct}%"></i></div>
      <div class="botwarn-nums"><span><b>${s.full}</b> automated</span><span><b>${hand}</b> by hand</span><span><b>${pct}%</b></span></div>
      <p>Bots only understand the cards the table runs by itself. The bot plays the other ${hand} card${hand === 1 ? '' : 's'} as best it can, often not at all, so it won't use this deck as well as it could.</p>
      ${fullOnes.length ? `<p class="muted">${fullOnes.length} fully automated deck${fullOnes.length === 1 ? ' is' : 's are'} legal in ${esc(state.mode.name)}.</p>` : ''}`,
    foot: `${fullOnes.length ? '<button class="btn ghost" data-full>Pick a fully automated one</button>' : ''}<button class="btn ghost" data-reroll>${icon('dice')}Reroll</button><button class="btn primary" data-close>Keep it</button>`,
    onOpen: (el, close) => {
      el.querySelector('[data-reroll]').onclick = () => { close(null); rerollBotDeck(pid); };
      const f = el.querySelector('[data-full]');
      if (f) f.onclick = () => { close(null); const x = fullOnes[Math.floor(Math.random() * fullOnes.length)]; toast(`${bot?.name || 'The bot'} plays ${x.name}`); setBotDeck(pid, x.id); };
      el.querySelector('.btn.primary').focus();
    },
  });
  botWarnOpen = dlg;
  dlg.done.then(() => { if (botWarnOpen === dlg) botWarnOpen = null; });
}

function legalDecks() {
  if (!state) return [];
  return allLegal().filter((d) => !needsYes(d));
}
// Custom cards need everyone's approval (server/approvals.js), except where one person plays alone or against bots.
const withOthers = () => state.players.filter((p) => !p.bot).length > 1;
const needsYes = (d) => state.options.approvedOnly && withOthers() && d.approval && d.approval.status !== 'approved';
function allLegal() {
  return getDecks().filter((d) => d.legal?.[state.options.mode] && (state.options.sandbox || (d.scripted && d.scripted.full >= d.scripted.total)));
}

// My own decks this table rules out: shown greyed, with the reason, so they don't seem to have gone missing.
function ruledOut() {
  const ok = new Set(allLegal());
  return getDecks().filter((d) => d.mine && !ok.has(d)).sort((a, b) => !!b.legal?.[state.options.mode] - !!a.legal?.[state.options.mode]); // the ones the sandbox would let in first
}
function whyOut(d) {
  if (!d.legal?.[state.options.mode]) return d.why?.[state.options.mode] || `Not legal for ${state.mode.name}`;
  const n = d.scripted ? d.scripted.total - d.scripted.full : d.cards;
  return `${n} card${n === 1 ? ' is' : 's are'} played by hand: ${isHost() ? 'turn on' : 'the host can turn on'} “Sandbox for unscripted cards”`;
}

function renderWaiting() {
  const m = state.mode, o = state.options, host = isHost();
  const match = liveMatch();
  $('waitCode').textContent = state.code;
  $('waitMode').textContent = m.name;
  $('shareLink').textContent = `${location.origin}/?game=${state.code}`;
  document.title = `Table ${state.code} · MTG Online`;

  // seats
  // the seats (slots) the host set: + adds one, × on an open seat removes it (server: game.seatCount)
  const n = state.seats ?? Math.max(Math.min(m.maxPlayers, 4), state.players.length);
  const canRemoveSeat = host && n > Math.max(m.minPlayers, state.players.length);
  const seatsHtml = [];
  for (let i = 0; i < n; i++) {
    const p = state.players[i];
    if (!p) { seatsHtml.push(i >= m.maxPlayers ? `<div class="seat open unused">${icon('seat')}<span class="seat-open-t">Not used in ${esc(m.name)}</span></div>` : `<div class="seat open">${canRemoveSeat ? `<button class="icon-btn kick" data-remove-seat title="Remove this seat" aria-label="Remove this seat">${icon('x')}</button>` : ''}${icon('seat')}<span class="seat-open-t">Open seat</span><button class="link-btn small" data-copy-invite>Copy the invite</button>${host ? '<button class="link-btn small" data-add-bot title="A bot: plays lands and spells, aims removal, attacks, blocks and counters. Set its difficulty (easy, medium, hard) and personality on its seat. Plays a baseline deck unless you pick another.">Add a bot</button>' : ''}</div>`); continue; }
    const d = p.deck && deckById(p.deck);
    seatsHtml.push(`<div class="seat${p.id === me ? ' you' : ''}${p.ready ? ' ready' : ''}">
      ${p.id === me ? '<span class="tag brass you-tag">You</span>' : ''}
      ${match ? `<span class="tag brass match-wins" title="Games won in this match">${match.wins[p.id] || 0}</span>` : ''}
      ${host && p.id !== me ? `<button class="icon-btn kick" data-kick="${esc(p.id)}" title="Remove ${esc(p.name)} from the table" aria-label="Remove ${esc(p.name)}">${icon('x')}</button>` : ''}
      ${p.account && p.id !== me && ME.player ? `<button type="button" class="seat-face" data-player="${esc(p.account)}" title="Add, block or report ${esc(p.name)}" aria-label="${esc(p.name)}: add, block or report">` : ''}${avatar(p.name, { cls: 'lg', dot: p.connected ? 'on' : 'away', key: p.account || p.name })}${p.account && p.id !== me && ME.player ? '</button>' : ''}
      <div class="seat-name">${p.id === (state.host ?? state.players[0]?.id) ? `<span title="Host">${icon('crown')}</span>` : ''}<span>${esc(p.name)}</span></div>
      ${p.bot ? '<span class="tag bot-tag" title="Played by the server: lands, creatures, attacks, blocks and counters">Bot</span>' : ''}
      ${p.bot && host && !match
    ? `<div class="seat-bot-pick"><select class="seat-bot-deck" data-bot-deck="${esc(p.id)}" aria-label="${esc(p.name)}'s deck">${(legalDecks().some((x) => x.id === p.deck) ? [] : [{ id: '', name: 'No legal deck' }]).concat(legalDecks()).map((x) => `<option value="${esc(x.id)}"${x.id === p.deck ? ' selected' : ''}>${esc(x.name)}</option>`).join('')}</select><button class="icon-btn die-btn" data-bot-reroll="${esc(p.id)}" title="Reroll: another random deck legal in ${esc(m.name)}" aria-label="Reroll ${esc(p.name)}'s deck">${icon('dice')}</button></div>`
    : `<div class="seat-deck${p.deckName ? '' : ' none'}">${p.deckName ? esc(p.deckName) : p.connected ? (p.id === me ? 'Pick a deck below' : 'Choosing a deck…') : 'Away'}</div>`}
      ${p.bot ? botPersona(p, host && !match) : ''}
      ${p.bot ? botDeckWarning(p.deck) : ''}
      ${d ? pips(d.identity) : '<span class="pips-gap"></span>'}
      <div class="seat-state">${p.ready ? `<span class="tag ok">${icon('check').replace('<svg', '<svg style="width:12px;height:12px;margin-right:4px"')}Ready</span>` : `<span class="tag">${p.connected ? 'Not ready' : 'Disconnected'}</span>`}</div>
    </div>`);
  }
  // the + tile is a narrow column on the right, spanning every row, so it never wraps out of sight
  const seatTiles = seatsHtml.length, cols = Math.min(4, seatTiles), rows = Math.ceil(seatTiles / cols);
  const canAdd = host && !match && n < m.maxPlayers;
  if (canAdd) seatsHtml.push(`<button class="seat add-seat" style="grid-column: ${cols + 1}; grid-row: 1 / span ${rows}" data-add-seat title="Add a seat (up to ${m.maxPlayers})">${icon('plus')}<span class="seat-open-t">Add a seat</span><span class="muted small">${n} of ${m.maxPlayers}</span></button>`);
  $('seats').style.gridTemplateColumns = `repeat(${cols}, minmax(0, 1fr))${canAdd ? ' 88px' : ''}`;
  $('seats').innerHTML = seatsHtml.join('');
  for (const b of $('seats').querySelectorAll('[data-copy-invite]')) b.onclick = () => copyText($('shareLink').textContent, 'Invite link copied');
  for (const b of $('seats').querySelectorAll('[data-player]')) b.onclick = () => openPlayer(b.dataset.player, state.players.find((x) => x.account === b.dataset.player)?.name || b.dataset.player, { code: state.code });
  for (const b of $('seats').querySelectorAll('[data-add-bot]')) b.onclick = () => send({ type: 'addBot' });
  for (const b of $('seats').querySelectorAll('[data-add-seat]')) b.onclick = () => send({ type: 'option', key: 'seats', value: n + 1 });
  for (const b of $('seats').querySelectorAll('[data-remove-seat]')) b.onclick = () => send({ type: 'option', key: 'seats', value: n - 1 });
  for (const sel of $('seats').querySelectorAll('[data-bot-set]')) sel.onchange = () => send({ type: 'botSettings', playerId: sel.dataset.bot, [sel.dataset.botSet]: sel.value });
  for (const sel of $('seats').querySelectorAll('[data-bot-deck]')) sel.onchange = () => { if (sel.value) setBotDeck(sel.dataset.botDeck, sel.value); };
  for (const b of $('seats').querySelectorAll('[data-bot-reroll]')) b.onclick = () => {
    b.classList.remove('rolling'); void b.offsetWidth; b.classList.add('rolling');
    rerollBotDeck(b.dataset.botReroll);
  };
  for (const b of $('seats').querySelectorAll('[data-kick]')) b.onclick = async () => {
    const p = state.players.find((x) => x.id === b.dataset.kick);
    if (p?.bot || await askConfirm(`${p?.name || 'They'} will be removed from this table and can't rejoin it.`, { title: match ? 'Remove player and end the match?' : 'Remove player?', ok: 'Remove', danger: true })) send({ type: 'kick', playerId: b.dataset.kick });
  };

  // mode and house rules (only rebuilt when they change, so a slider isn't reset mid-drag)
  $('hostOnly').classList.toggle('hidden', host);
  const sig = JSON.stringify([o, host, !!match]);
  if ($('houseRules').dataset.sig !== sig) {
    $('houseRules').dataset.sig = sig;
    $('modeCards').innerHTML = Object.values(STATIC.modes).map((x) => `<button class="mode-card${x.id === o.mode ? ' on' : ''}" data-mode="${x.id}" ${host && !match ? '' : 'disabled'} aria-pressed="${x.id === o.mode}"><b class="mode-name">${esc(x.name)}</b><span class="players">${playersRange(x)} players</span><span>${esc(MODE_BLURB[x.id] || '')}</span></button>`).join('');
    const howto = { '1v1': ['tutorial:basics', 'New to Magic? How to play'], ffa: ['tutorial:ffa', 'How free-for-all differs from a duel'], commander: ['tutorial:commander', 'How Commander works'] }[o.mode];
    $('modeHowto').classList.toggle('hidden', !howto);
    if (howto) { $('modeHowto').dataset.wiki = howto[0]; $('modeHowto').textContent = howto[1]; }
    for (const b of $('modeCards').querySelectorAll('[data-mode]')) b.onclick = () => { if (b.dataset.mode !== o.mode) send({ type: 'option', key: 'mode', value: b.dataset.mode }); };
    const dis = host && !match ? '' : 'disabled';
    $('houseRules').innerHTML = `
      <div class="rule-row"><span class="t">Public table</span>${sw('visibility', o.visibility === 'public', dis)}<span class="d">On: everyone sees it under Open tables and can join. Off: only people with the code or link, and friends you invite${host ? '' : ' (or the host lets in)'}.</span></div>
      ${m.maxPlayers === 2 ? `
      <div class="rule-row"><span class="t">Best of three</span>${sw('bestOf', o.bestOf === 3, dis)}<span class="d">First to two wins. Sideboard between games; the loser chooses who plays first.</span></div>` : ''}
      <div class="rule-row"><span class="t">Response window</span><span class="val num" id="rwVal">${o.responseWindow} s</span>
        <input class="range" type="range" min="2" max="8" step="1" value="${o.responseWindow}" id="rwRange" ${dis} aria-label="Response window in seconds">
        <span class="d">How long everyone else gets to respond to a spell. Closes early when all pass.</span></div>
      <div class="rule-row"><span class="t">Turn clock</span><span class="val num" id="tcVal">${clockText(o.turnClock)}</span>
        <input class="range" type="range" min="0" max="5" step="1" value="${(o.turnClock || 0) / 60}" id="tcRange" ${dis} aria-label="Turn clock in minutes" aria-valuetext="${clockText(o.turnClock)}">
        <span class="d">Time for your own turn, half of it in anyone else’s, and as much again in reserve for the whole game. Out of time, the table plays on for you; twice in a row, or three times, and you lose.</span></div>
      <div class="rule-row"><span class="t">Windows for triggers</span>${sw('triggerWindows', o.triggerWindows === 'always', dis)}<span class="d">Triggered abilities open a window too. Off is faster, but hints at who can respond.</span></div>
      <div class="rule-row"><span class="t">Sandbox for unscripted cards</span>${sw('sandbox', o.sandbox, dis)}<span class="d">Cards the table can’t run are played by hand. Off: only fully automated decks, and nothing is done by hand.</span></div>
      <div class="rule-row"><span class="t">Approved decks only</span>${sw('approvedOnly', o.approvedOnly, dis)}<span class="d">Decks with custom cards need everyone’s approval first (Reviews). Off: they can be played once everyone at the table allows it.</span></div>
      `;
    const rw = $('rwRange');
    const fill = () => rw.style.setProperty('--fill', `${((rw.value - 2) / 6) * 100}%`);
    fill();
    rw.oninput = () => { $('rwVal').textContent = `${rw.value} s`; fill(); };
    rw.onchange = () => send({ type: 'option', key: 'responseWindow', value: Number(rw.value) });
    const tc = $('tcRange');
    const tcFill = () => { const text = clockText(tc.value * 60); tc.style.setProperty('--fill', `${(tc.value / 5) * 100}%`); $('tcVal').textContent = text; tc.setAttribute('aria-valuetext', text); };
    tcFill();
    tc.oninput = tcFill;
    tc.onchange = () => send({ type: 'option', key: 'turnClock', value: tc.value * 60 });
    for (const c of $('houseRules').querySelectorAll('input[data-opt]')) c.onchange = () => send({ type: 'option', key: c.dataset.opt, value: c.dataset.opt === 'visibility' ? (c.checked ? 'public' : 'private') : c.dataset.opt === 'bestOf' ? (c.checked ? 3 : 1) : c.dataset.opt === 'triggerWindows' ? (c.checked ? 'always' : 'canRespond') : c.checked });
  }

  document.querySelector('.deck-pick').classList.toggle('in-match', !!match);
  if (match) renderSideboarding(match); else { $('deckPickTitle').textContent = 'Your deck'; side = null; renderDeckChoices(); }
  renderFoot();
}

const clockText = (s) => (s ? `${s / 60} min` : 'Off');
const sw = (key, on, dis) => `<label class="switch"><input type="checkbox" data-opt="${key}" ${on ? 'checked' : ''} ${dis}><span class="track"></span></label>`;

// ---------------------------------------------------------------- between the games of a match (server/game/match.js)
const liveMatch = () => (state?.match && !state.match.over && state.phase === 'lobby' ? state.match : null);
let side = null; // my unsent list, while it is short of a legal deck: { key, main: Map(card -> qty) }
const sumQty = (l) => l.reduce((n, e) => n + e.qty, 0);

async function renderSideboarding(match) {
  const game = match.games.length + 1, p = mine();
  const nameOf = (id) => (id === me ? 'You' : state.players.find((x) => x.id === id)?.name || 'They');
  const score = state.players.map((x) => match.wins[x.id] || 0).join('–');
  $('deckPickTitle').textContent = `Game ${game} of the match`;
  $('deckCount').textContent = `Best of ${match.bestOf} · ${score}`;
  const box = $('deckChoices'), info = $('deckPreview');
  delete box.dataset.sig; previewFor = undefined;

  // who plays first
  const first = match.choice === 'draw' ? state.players.find((x) => x.id !== match.chooser)?.id : match.chooser;
  const choose = match.chooser === me;
  info.innerHTML = `<div class="match-first"><h3>Who plays first</h3>
      ${choose ? `<p>You lost the last game, so you choose.</p><div class="seg" role="radiogroup" aria-label="Play or draw">${[['play', 'Play first'], ['draw', 'Draw first']].map(([v, l]) => `<button type="button" role="radio" aria-checked="${match.choice === v}" class="${match.choice === v ? 'on' : ''}" data-first="${v}">${l}</button>`).join('')}</div>`
    : `<p>${esc(nameOf(match.chooser))} lost the last game and chooses.</p>`}
      <p class="muted small">${first === me ? 'You play first and skip your first draw.' : `${esc(nameOf(first))} plays first and skips the first draw.`}</p>
      ${p ? '<button class="btn sm ghost" id="endMatch">End the match</button>' : ''}</div>`;
  for (const b of info.querySelectorAll('[data-first]')) b.onclick = () => { if (b.dataset.first !== match.choice) act({ type: 'chooseFirst', choice: b.dataset.first }); };
  if (match.games.at(-1)?.winner == null && choose) info.querySelector('p').textContent = 'The last game was a draw, so you choose again.';
  else if (match.games.at(-1)?.winner == null) info.querySelector('p').textContent = `The last game was a draw: ${nameOf(match.chooser)} chooses again.`;
  const end = info.querySelector('#endMatch');
  if (end) end.onclick = async () => { if (await askConfirm(`The score is ${score}. Nobody wins the match, and you can both change decks.`, { title: 'End the match?', ok: 'End match', danger: true })) act({ type: 'endMatch' }); };

  if (!match.main) { box.innerHTML = `<div class="empty">${icon('eye')}<span>The players are sideboarding for game ${game}.</span></div>`; return; }
  const pool = new Map();
  for (const e of [...match.registered.main, ...match.registered.sideboard]) { const x = pool.get(e.card); if (x) x.qty += e.qty; else pool.set(e.card, { ...e }); }
  const key = `${state.code}:${game}`;
  const server = new Map(match.main.map((e) => [e.card, e.qty]));
  if (side?.key !== key) side = null; // a new game: start from what the server has
  const list = side?.main || server;
  const cards = new Map(await Promise.all([...pool.keys()].map(async (ref) => [ref, await cardData(ref)])));
  if (liveMatch() !== match) return; // a newer state came in meanwhile, and draws itself
  const inMain = (ref) => list.get(ref) || 0;
  const order = [...pool.values()].sort((x, y) => (cards.get(x.card)?.mv ?? 99) - (cards.get(y.card)?.mv ?? 99) || (cards.get(x.card)?.name || x.name || '').localeCompare(cards.get(y.card)?.name || y.name || ''));
  const mainN = [...list.values()].reduce((a, b) => a + b, 0), sideN = sumQty(order) - mainN;
  const min = state.mode.deckMin, bad = mainN < min ? `${min - mainN} more card${min - mainN === 1 ? '' : 's'} needed` : sideN > match.sideMax ? `Sideboard over ${match.sideMax}` : '';
  const row = (e, zone) => {
    const n = zone === 'main' ? inMain(e.card) : e.qty - inMain(e.card), nm = esc(cards.get(e.card)?.name || e.name || e.card);
    return n ? `<button type="button" class="side-row" data-move="${esc(e.card)}" data-zone="${zone}" title="${zone === 'main' ? 'Move one to the sideboard' : 'Move one into the deck'}" aria-label="${n} ${nm}: ${zone === 'main' ? 'move one to the sideboard' : 'move one into the deck'}"><b>${n}</b><span data-card-ref="${esc(e.card)}">${nm}</span>${icon('swap')}</button>` : '';
  };
  const keep = [...box.querySelectorAll('.side-list')].map((x) => x.scrollTop);
  const isLand = (e) => /\bLand\b/.test(cards.get(e.card)?.type || '');
  const changed = order.some((e) => inMain(e.card) !== (match.registered.main.find((x) => x.card === e.card)?.qty || 0));
  box.innerHTML = `<div class="side-cols">
      <section><h3>Deck <span class="${mainN < min ? 'bad' : ''}">${mainN}</span></h3><div class="side-list">${[...order.filter((e) => !isLand(e)), ...order.filter(isLand)].map((e) => row(e, 'main')).join('')}</div></section>
      <section><h3>Sideboard <span class="${sideN > match.sideMax ? 'bad' : ''}">${sideN}</span></h3><div class="side-list">${order.map((e) => row(e, 'side')).join('') || '<p class="muted small">This deck has no sideboard. Add one in the deckbuilder for your next match.</p>'}</div></section>
    </div><div class="side-foot"><span class="${bad ? 'bad' : 'muted'}" role="status">${bad || 'Click a card to move one across.'}</span><button type="button" class="btn sm ghost" id="sideReset"${changed ? '' : ' disabled'}>Reset to the original deck</button></div>`;
  box.querySelectorAll('.side-list').forEach((x, i) => { x.scrollTop = keep[i] || 0; });
  const submit = (next) => {
    const n = [...next.values()].reduce((a, b) => a + b, 0);
    side = { key, main: next };
    if (n >= min && sumQty(order) - n <= match.sideMax) act({ type: 'sideboard', main: [...next].map(([card, qty]) => ({ card, qty })) });
    else if (p.ready) act({ type: 'ready', ready: false });
    renderSideboarding(match); renderFoot();
  };
  for (const b of box.querySelectorAll('[data-move]')) b.onclick = () => {
    const next = new Map(list), n = (next.get(b.dataset.move) || 0) + (b.dataset.zone === 'main' ? -1 : 1);
    if (n > 0) next.set(b.dataset.move, n); else next.delete(b.dataset.move);
    const again = `[data-move="${CSS.escape(b.dataset.move)}"][data-zone="${b.dataset.zone}"]`;
    submit(next);
    setTimeout(() => box.querySelector(again)?.focus(), 0);
  };
  box.querySelector('#sideReset').onclick = () => submit(new Map(match.registered.main.map((e) => [e.card, e.qty])));
}
// A list that isn't legal yet can't be readied: the server still has the last legal one.
function sideboardProblem() {
  const m = liveMatch();
  if (!m?.main || !side) return '';
  const n = [...side.main.values()].reduce((a, b) => a + b, 0), all = sumQty(m.registered.main) + sumQty(m.registered.sideboard);
  return n < state.mode.deckMin ? `Your deck needs ${state.mode.deckMin} cards (it has ${n}).` : all - n > m.sideMax ? `Your sideboard holds ${m.sideMax} cards at most (it has ${all - n}).` : '';
}

function renderDeckChoices(force = false) {
  if (!state || liveMatch()) return;
  const p = mine();
  const q = normName($('deckSearch').value);
  const all = legalDecks(), waiting = allLegal().filter((d) => d.mine && needsYes(d)); // mine, shown but not to be picked yet
  const out = new Map(ruledOut().map((d) => [d, whyOut(d)]));
  const list = [...all, ...waiting, ...out.keys()].filter((d) => !q || normName(d.name).includes(q) || d.tags?.some((t) => normName(t).includes(q)));
  const sig = JSON.stringify([state.options.mode, state.options.sandbox, p?.deck, q, getDecks().length, !!state.spectator, state.options.approvedOnly && withOthers(), getDecks().map((d) => d.approval?.status || '').join(''), [...out].map(([d, why]) => [d.id, why])]);
  const box = $('deckChoices');
  $('randomDeck').disabled = !p || !all.length;
  $('deckSearch').disabled = !p;
  if (box.dataset.sig !== sig || force) {
    box.dataset.sig = sig;
    $('deckCount').textContent = p ? `${all.length} ${state.options.sandbox ? 'legal' : 'automated'} for ${state.mode.name}` : '';
    if (!p) {
      box.innerHTML = `<div class="empty">${icon('eye')}<span>You're watching this table.<br>Spectators see the board, never a hand.</span></div>`;
    } else if (!all.length && !waiting.length && !out.size) {
      box.innerHTML = `<div class="empty">${icon('library')}<span>${state.options.sandbox ? `No decks are legal for ${esc(state.mode.name)} yet.` : `No fully automated deck for ${esc(state.mode.name)}. The host can turn on “Sandbox for unscripted cards”.`}</span><button class="btn sm" id="toLibrary">Open the deck library</button></div>`;
      $('toLibrary').onclick = () => openLibrary();
    } else if (!list.length) {
      box.innerHTML = `<div class="empty">No deck matches “${esc(q)}”.</div>`;
    } else {
      // Commander decks are legal 60+ constructed decks too (100 singleton cards), but rarely what you
      // want outside Commander: in 1v1 and free-for-all they get their own group, last.
      const CMD = 'Commander decks';
      const groups = {};
      for (const d of list) (groups[d.format === 'commander' && state.options.mode !== 'commander' ? CMD : groupOf(d)] ||= []).push(d);
      const label = (g) => (g === CMD ? `${g} <span class="dp-group-note">100-card singleton, playable as constructed</span>` : esc(g));
      box.innerHTML = [...GROUP_ORDER, CMD].filter((g) => groups[g]).map((g) => `<div class="dp-group">${label(g)}</div>${groups[g].map((d) => `
        <button class="deck-row${p.deck === d.id ? ' on' : ''}${out.has(d) ? ' out' : ''}" data-deck="${esc(d.id)}" aria-pressed="${p.deck === d.id}"${waiting.includes(d) ? ' disabled title="Everyone has to approve its custom cards first: see Reviews"' : out.has(d) ? ' disabled' : ''}>
          ${deckThumb(d)}
          <span style="min-width:0"><div class="nm">${esc(d.name)}</div><div class="sub">${pips(d.identity)}<span>${d.cards} cards</span></div>${out.has(d) ? `<div class="why">${esc(out.get(d))}</div>` : ''}</span>
          ${p.deck === d.id ? `<span class="tag brass">${icon('check').replace('<svg', '<svg style="width:12px;height:12px;margin-right:4px"')}Chosen</span>` : waiting.includes(d) || (d.approval && d.approval.status !== 'approved') ? approvalTag(d.approval) : ''}
        </button>`).join('')}`).join('');
      for (const b of box.querySelectorAll('[data-deck]')) {
        b.onclick = () => { if (b.dataset.deck !== mine()?.deck) send({ type: 'deck', id: b.dataset.deck }); };
        b.onmouseenter = () => renderDeckPreview(b.dataset.deck);
        b.onfocus = () => renderDeckPreview(b.dataset.deck);
      }
      box.onmouseleave = () => renderDeckPreview(mine()?.deck);
    }
  }
  renderDeckPreview(p?.deck || null);
}

let previewFor = null;
async function renderDeckPreview(id) {
  if (liveMatch()) return;
  const box = $('deckPreview');
  if (previewFor === id && box.childElementCount) return;
  previewFor = id;
  const d = id && deckById(id);
  if (!d) {
    box.innerHTML = `<div class="empty" style="height:100%">${icon('cards')}<span>${mine() ? 'Pick a deck to bring to the table.<br>Hover one to preview it here.' : 'No deck: you’re watching.'}</span></div>`;
    return;
  }
  const auto = d.scripted || { full: 0, total: d.cards };
  box.innerHTML = `<div id="dpCard"></div>
    <h3>${esc(d.name)}</h3>
    <div class="facts">${pips(d.identity)}<span>${d.cards} cards</span><span>·</span><span>${d.format === 'commander' ? 'Commander' : 'Constructed'}</span></div>
    <div class="facts"><span>${auto.full ? `${auto.full} of ${auto.total} cards automated` : 'Played by hand, in the sandbox'}</span></div>
    <button class="btn sm ghost" id="dpOpen">${icon('cards')}See the full list</button>`;
  const open = box.querySelector('#dpOpen'); if (open) open.onclick = () => openBuilder(d.id);
  if (d.keyCard) {
    const c = await cardData(d.keyCard);
    if (previewFor !== id || !c) return;
    const { renderCard } = await import('./card-frame.js');
    const el = renderCard(c, { size: 'hover' });
    el.dataset.cardRef = d.keyCard;
    box.querySelector('#dpCard')?.replaceChildren(el);
  }
}

function renderFoot() {
  const m = state.mode, host = isHost(), p = mine();
  const players = state.players;
  const notReady = players.filter((x) => !x.ready);
  const noDeck = players.filter((x) => !x.deck);
  const away = players.filter((x) => !x.bot && x.connected === false);
  const names = (l) => l.map((x) => (x.id === me ? 'you' : x.name)).join(', ').replace(/, ([^,]*)$/, ' and $1');
  let reason = '';
  if (players.length < m.minPlayers) reason = `${m.name} needs ${m.minPlayers === m.maxPlayers ? '' : 'at least '}${m.minPlayers} players. Waiting for ${m.minPlayers - players.length} more: share the invite.`;
  else if (players.length > m.maxPlayers) reason = `${m.name} is for ${playersRange(m)} players, and ${players.length} are seated. ${host ? 'Pick another mode.' : 'The host needs to pick another mode.'}`;
  else if (state.options?.seats != null && players.length < state.options.seats) reason = `${state.options.seats - players.length} seat${state.options.seats - players.length === 1 ? ' is' : 's are'} still open. ${host ? 'Share the invite, add a bot, or remove the seat.' : 'Waiting for more players.'}`;
  else if (away.length) reason = `${names(away)} ${away.length === 1 ? 'is' : 'are'} not at the table. ${host ? 'Wait for them, or remove them.' : 'Waiting for them to come back.'}`;
  else if (noDeck.length) reason = `Waiting for ${names(noDeck)} to choose a deck.`;
  else if (notReady.length) reason = `Waiting for ${names(notReady)} to be ready.`;
  const unapproved = players.filter((x) => x.unapproved), unsure = unapproved.length ? players.filter((x) => !x.bot && !x.allowUnapproved) : [];
  if (!reason || notReady.length) {
    if (unapproved.length && state.options.approvedOnly) reason = `${unapproved.length === 1 && unapproved[0].id === me ? 'Your deck isn’t' : `${names(unapproved)} brought ${unapproved.length === 1 ? 'a deck that isn’t' : 'decks that aren’t'}`} approved. Pick another, or ${host ? 'turn' : 'ask the host to turn'} off “Approved decks only”.`;
    else if (!reason && unsure.length) reason = `Waiting for ${names(unsure)} to allow unapproved decks.`;
  }
  const ask = !!p && !!unapproved.length && !state.options.approvedOnly;
  $('allowBox').classList.toggle('hidden', !ask);
  $('allowBox').title = ask ? `${names(unapproved)}: a deck not everyone has approved. The game is marked as a playtest.` : '';
  $('allowUnapproved').checked = !!p?.allowUnapproved;
  const sideBad = sideboardProblem();
  if (sideBad) reason = sideBad;
  const ok = !reason;
  $('waitStatus').className = `wait-status${ok ? ' ok' : ''}`;
  $('waitStatus').innerHTML = `${icon(ok ? 'ok' : 'info')}<span>${esc(ok ? (host ? 'Everyone is ready. Start when you like.' : 'Everyone is ready. Waiting for the host to start.') : reason)}</span>`;
  $('readyBtn').classList.toggle('hidden', !p);
  if (p) {
    $('readyBtn').classList.toggle('on', !!p.ready);
    $('readyBtn').innerHTML = `<span class="box">${icon('check')}</span>${p.ready ? 'Ready' : 'Ready?'}`;
    $('readyBtn').disabled = !p.deck || !!sideBad;
    $('readyBtn').title = sideBad || (p.deck ? (p.ready ? 'Click to stand down' : 'Tell the table you are ready') : 'Pick a deck first');
    $('readyBtn').setAttribute('aria-pressed', String(!!p.ready));
  }
  $('startBtn').classList.toggle('hidden', !host);
  $('startBtn').disabled = !ok;
  $('startBtn').title = ok ? 'Shuffle up and deal' : reason;
}

// ---------------------------------------------------------------- start
// The custom sets' own keywords, for the glossary (public/glossary-data.js).
async function loadSetKeywords() { try { setCustomTerms((await api('/api/sets')).sets); } catch (e) { console.warn('custom sets:', e.message); } }
async function loadPreviewHandlers() {
  const pv = await loadPreview();
  try { pv?.installPreviewHandlers?.(); } catch (e) { console.warn('preview handlers failed:', e); }
}

(async () => {
  try {
    ME = await api('/api/me');
    STATIC = await api('/api/static');
    setHost(ME.host);
  } catch (e) {
    if (e.message !== 'Logged out') { document.body.insertAdjacentHTML('beforeend', `<div class="banner">${esc(e.message)}</div>`); }
    return;
  }
  setupTavern();
  setupWaiting();
  initPeople({ api, toast, askConfirm, send, join: (code) => { wantRoom = true; join(code); }, ME, getDecks, modes: () => STATIC.modes, state: () => state, openStats });
  recoveryNudge();
  initDecks({ openReviews, ai: !!STATIC.ai, api, toast, askConfirm, show, ME, getPreview: () => preview, onDecksChanged: () => { if (state?.phase === 'lobby') renderWaiting(); }, backToTavern: () => show(state && state.phase === 'lobby' ? 'waiting' : 'lobby'), backLabel: () => (state && state.phase === 'lobby' ? `Table ${state.code}` : 'Tavern'), openOfficial: () => openOfficial() });
  initOfficial({ api, toast, show, ME, openLibrary, openBuilder, refreshDecks, cardData, hoverCard, hideHover });
  initStats({ api, show, ME, modeName, getPreview: () => preview, watch: watchReplay });
  initReviews({ api, toast, askConfirm, show, ME, openBuilder, refreshDecks });
  initEditor({ api, toast, askConfirm, show, ME, tryCard: (card) => practise({ card }), onSetsChanged: () => { forgetCustom(); preview?.forgetCustom(); loadSetKeywords(); } });
  initReplay({ api, toast, loadPreview, close: endReplay, me: () => ME.player?.id, settings: { getSettings, onSettingsChange, openSettings } });
  $('statsBtn').onclick = () => openStats();
  if (!ME.player) $('statsBtn').textContent = 'Player stats';
  pruneSeats();
  show('lobby');
  refreshDecks().catch(() => {});
  renderHeroFan();
  cardStatus().catch(() => {});
  loadPreviewHandlers();
  loadSetKeywords();
  installLongPress();
  installWiki();
  connect();
  const replay = new URLSearchParams(location.search).get('replay');
  if (replay && ME.player) watchReplay(replay);
  if (ME.tempPassword) openSettings({ tab: 'account' }); // the host reset it: choose your own
})();

// A practice game (server 'practice'): me against a bot, with the coach's tips. data-tutorial starts
// the Tutorial game (public/guide-data.js), data-lesson="<id>" a short tutorial (public/lesson-data.js)
// and data-practice a plain one; never out of a real game in play, but out of a practice game is fine.
document.addEventListener('click', (e) => {
  const b = e.target.closest?.('[data-practice], [data-lesson], [data-tutorial]');
  if (!b) return;
  e.preventDefault();
  practise(b.dataset.lesson ? { lesson: b.dataset.lesson } : b.hasAttribute('data-tutorial') ? { tutorial: true } : {});
});
// what: { lesson }, { tutorial: true }, { card } (the card editor's "Try it") or nothing for a plain game
function practise(what) {
  if (!ME?.player) { toast('Log in as a player to play a practice game', 'error'); return; }
  if (state && me && (state.phase === 'playing' || state.phase === 'mulligan') && !state.spectator && !state.practice) { toast('Finish or leave this game first', 'error'); return; }
  closeWiki();
  wantRoom = true;
  trying = !!what.card;
  send({ type: 'practice', ...what });
}

// keyboard: Esc from the deck screens goes back
addEventListener('keydown', (e) => {
  if (e.key === '/' && screen === 'lobby' && document.activeElement === document.body) { e.preventDefault(); $('code').focus(); }
});
