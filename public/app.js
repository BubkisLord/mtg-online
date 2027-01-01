// The app shell: login state, the socket, screen switching, the tavern, the waiting room, and
// mounting the game table (table/table.js) when a game starts. Decks live in decks.js, player
// settings and the small shared UI helpers in settings.js.
import { esc, icon, avatar, pips, dialog, openSettings, setHost, getSettings, onSettingsChange } from './settings.js';
import { forgetCustom, initDecks, refreshDecks, getDecks, cardData, deckThumb, groupOf, GROUP_ORDER, hoverCard, hideHover } from './decks.js';
import { initLibrary, openLibrary, drawLibrary, redrawCollection } from './library.js';
import { initDeckPage, openDeck, drawDeckPage } from './deck-page.js';
import { initBuilder, openBuilder, collectionChanged } from './builder.js';
import { initStats, openStats } from './stats.js';
import { initReviews, openReviews, reviewsChanged, approvalTag } from './reviews.js';
import { initEditor, openEditor } from './editor.js';
import { initReplay, openReplay, closeReplay } from './replay.js';
import { installWiki, closeWiki } from './wiki.js';
import { normName } from './names.js';
import { setCustomTerms } from './glossary-data.js';
import { initPeople, refreshPeople, openPlayer, pickPlayer, inviteFriends, invited, onQueued, offQueue, requeue } from './people.js';
import { initHome, barFor, backToTable, enterHome, refreshTables, drawHero, renderLearn, cardStatus, tables } from './home.js';
import { installLongPress } from './long-press.js';

const $ = (id) => document.getElementById(id);
window.$ = $; // gamepad.js (a classic script) uses it
let STATIC = null, ME = null, ws = null, state = null, me = null, serverBuild = null;
let screen = null;
let preview = null; // preview.js, once loaded

// ---------------------------------------------------------------- toasts, confirm, banner
const TOAST_ICON = { error: 'alert', warn: 'alert', ok: 'ok', '': 'info' };
function toast(text, kind = '') {
  const el = document.createElement('div');
  el.className = `toast ${kind}`;
  el.setAttribute('role', kind === 'error' ? 'alert' : 'status');
  el.innerHTML = `${icon(/^(Invite|Table) (link|code) copied/.test(text) ? 'copy' : TOAST_ICON[kind] || 'info')}<span>${esc(text)}</span>`;
  const box = $('toasts');
  box.append(el);
  while (box.children.length > 3) box.firstElementChild.remove();
  setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 260); }, kind === 'error' ? 5200 : kind === 'warn' ? 7000 : 3400);
}
window.toast = toast;

async function askConfirm(message, { title = 'Are you sure?', ok = 'OK', danger = false, cancel = 'Cancel' } = {}) {
  const d = dialog({
    label: title, cls: 'ask-dlg', body: `<h2>${esc(title)}</h2><p>${esc(message)}</p>`,
    foot: `<button class="btn ghost" data-close>${esc(cancel)}</button><button class="btn ${danger ? 'danger' : 'primary'}" data-ok>${esc(ok)}</button>`,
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
  if (r.status === 401) { window.Session?.set(null); location.replace(`/login.html${location.search}`); throw new Error('Logged out'); }
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(data.error || `Error ${r.status}`), { data, status: r.status });
  return data;
}

const TITLES = { lobby: 'MTG Online', learn: 'Learn to play', waiting: 'Waiting room', table: 'In game', decks: 'Decks', deck: 'Deck', builder: 'Deckbuilder', stats: 'Player stats', editor: 'Card editor', reviews: 'Reviews', replay: 'Replay' };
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
  barFor(name);
  if (name === 'lobby') enterHome(); else if (name === 'learn') renderLearn();
  if (!['waiting', 'table', 'replay'].includes(name)) scrollTo(0, 0);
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
      if (inviteNext) { send({ type: 'invite', player: inviteNext }); inviteNext = null; }
      if (msg.notice) toast(msg.notice);
      history.replaceState(null, '', `/?game=${msg.code}`);
    } else if (msg.type === 'state') {
      state = msg.state;
      render(msg.events || []);
      bringDeck();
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
  refreshPeople(); refreshTables();
  try { ME.players = (await api('/api/me')).players; } catch { return; }
  refreshDecks().catch(() => {});
}

function leaveLocal() {
  teardownTable();
  state = null; me = null; wantRoom = false; picking = false;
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
  drawHero(); backToTable();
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
    <div style="display:flex;gap:10px;justify-content:flex-end"><button class="btn ghost" id="fbLeave">${icon('door')}Back to the menu</button><span style="flex:1"></span><button class="btn danger" id="fbConcede">Concede</button><button class="btn primary" id="fbReload">${icon('refresh')}Reload</button></div>
  </div></div>`;
  root.querySelector('#fbReload').onclick = () => location.reload();
  root.querySelector('#fbLeave').onclick = () => leaveTable();
  root.querySelector('#fbConcede').onclick = async () => { if (await askConfirm('You lose the game.', { title: 'Concede this game?', ok: 'Concede', cancel: 'Keep playing', danger: true })) act({ type: 'concede' }); };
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
    if (playing && !(await askConfirm('Your seat stays yours: you can come back from Play while the game is on.', { title: 'Leave the table?', ok: 'Leave', cancel: 'Stay' }))) return;
    send({ type: 'leave' });
    const back = trying === state.code;
    if (state?.phase === 'ended' || back) forgetSeat(state.code);
    leaveLocal();
    if (back) openEditor(); // from "Try it": back to the card
  } finally { leaving = false; }
}
addEventListener('mtg:open-settings', () => openSettings());
$('tableRoot').addEventListener('table:leave', () => leaveTable());

const modeName = (id) => STATIC?.modes[id]?.name || id;
const createTable = () => { wantRoom = true; send({ type: 'create' }); };
// From the Play screen: a friend asked to a table. Mine if one is waiting, or a new one, and the invite goes once I sit at it.
let inviteNext = null;
function inviteTo(id) {
  if (state?.phase === 'lobby' && !state.spectator) { send({ type: 'invite', player: id }); wantRoom = true; render([]); return; }
  inviteNext = id; createTable();
}

// "Play it" on a deck: at the table I'm waiting at, or a new one set up for it.
let bring = null; // the deck to bring to the table that is opening
function playDeck(id) {
  const d = deckById(id), lobby = state?.phase === 'lobby' && !state.spectator;
  if (!d) return toast('That deck isn’t in your list any more', 'error');
  if (state && !lobby && !state.spectator && state.phase !== 'ended' && !state.practice) return toast('Finish or leave your game first', 'error');
  if (lobby) {
    const no = d.legal?.[state.options.mode] ? '' : d.why?.[state.options.mode] || `It isn’t legal for ${state.mode.name}`;
    if (no) return toast(`You’re waiting at a ${state.mode.name} table. ${no}`, 'error');
    send({ type: 'deck', id }); wantRoom = true; return render([]);
  }
  const mode = d.format === 'commander' && d.legal?.commander ? 'commander' : Object.keys(STATIC.modes).find((m) => d.legal?.[m]);
  if (!mode) return toast(Object.values(d.why || {})[0] || 'This deck isn’t legal for any mode yet', 'error');
  bring = { id, mode, byHand: !!d.scripted && d.scripted.full < d.scripted.total };
  createTable();
}
function bringDeck() {
  if (!bring || state?.phase !== 'lobby' || !isHost()) return;
  const b = bring; bring = null;
  if (state.options.mode !== b.mode) send({ type: 'option', key: 'mode', value: b.mode });
  if (b.byHand && !state.options.sandbox) send({ type: 'option', key: 'sandbox', value: true }); // or it couldn't be brought at all
  send({ type: 'deck', id: b.id });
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
  $('waitLeave').innerHTML = icon('back');
  $('waitLeave').onclick = async () => {
    send({ type: 'leave' }); if (state) forgetSeat(state.code); leaveLocal();
  };
  $('copyInvite').innerHTML = `${icon('link')}Copy link`;
  $('copyInvite2').innerHTML = icon('link');
  $('copyInvite').onclick = $('copyInvite2').onclick = () => copyText($('shareLink').textContent, 'Invite link copied');
  // a phone shows the seats as faces in a row; this opens them as the full list
  const more = $('seatsMore'), side = document.querySelector('.wait-side');
  more.onclick = () => { const on = side.classList.toggle('open'); more.setAttribute('aria-expanded', String(on)); renderWaiting(); };
  $('seats').addEventListener('click', (e) => { if (!side.classList.contains('open') && getComputedStyle(more).display !== 'none') { e.stopPropagation(); more.onclick(); } }, true);
  $('inviteFriends').innerHTML = `${icon('users')}Invite friends`;
  $('inviteFriends').onclick = () => inviteFriends();
  for (const b of document.querySelectorAll('[data-rules]')) b.onclick = () => rulesPanel(true);
  for (const b of document.querySelectorAll('[data-rules-done]')) b.onclick = () => rulesPanel(false);
  document.querySelector('.rules-head [data-rules-done]').innerHTML = icon('x');
  $('rulesShade').onclick = () => rulesPanel(false);
  $('rulesPanel').onkeydown = (e) => {
    if (e.key === 'Escape') { e.stopPropagation(); rulesPanel(false); }
    if (e.key !== 'Tab') return; // the focus stays in the panel while it is open
    const all = [...$('rulesPanel').querySelectorAll('button, input, select')].filter((x) => !x.disabled && x.offsetParent), i = all.indexOf(document.activeElement);
    if (e.shiftKey ? i <= 0 : i === all.length - 1) { e.preventDefault(); all.at(e.shiftKey ? -1 : 0)?.focus(); }
  };
  $('changeDeck').onclick = () => { const p = mine(); picking = !picking; if (picking && p?.ready) act({ type: 'ready', ready: false }); renderWaiting(); };
  $('randomDeck').innerHTML = `${icon('dice')}Surprise me`;
  $('randomDeck').onclick = () => {
    const list = legalDecks().filter((d) => d.id !== mine()?.deck);
    if (!list.length) return toast('No other legal deck to pick', 'error');
    const d = list[Math.floor(Math.random() * list.length)];
    send({ type: 'deck', id: d.id });
    toast(`Random deck: ${d.name}`);
  };
  $('deckSearch').oninput = () => renderDeckChoices(true);
  $('readyBtn').onclick = () => { const p = mine(); if (!p) return; if (!p.ready) picking = false; act({ type: 'ready', ready: !p.ready }); };
  $('startBtn').onclick = () => send({ type: 'start' });
}

// House rules slide in over the seats, and out again at Done.
function rulesPanel(open) {
  const el = $('rulesPanel'), was = !el.hidden;
  if (open === was) return;
  $('rulesShade').hidden = !open;
  if (open) { el.hidden = false; void el.offsetWidth; el.classList.add('open'); el.querySelector('.rules-head [data-rules-done]').focus(); return; }
  el.classList.remove('open');
  const gone = () => { if (!el.classList.contains('open')) el.hidden = true; };
  setTimeout(gone, 260);
  $('rulesOpen').focus({ preventScroll: true });
}
let picking = false; // the table is full and I went back to change my deck
const editBot = new Set(); // the bots whose deck and character I am changing, open under their seats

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
const botLine = (p) => `${BOT_LEVELS[p.botLevel || 'medium'][0]} bot`;
function botEditor(p) {
  const sel = (key, table, cur, label) => `<label class="field"><span>${label}</span><select class="input" data-bot="${esc(p.id)}" data-bot-set="${key}">${Object.entries(table).map(([k, [l, b]]) => `<option value="${k}" title="${esc(b)}"${k === cur ? ' selected' : ''}>${l}</option>`).join('')}</select></label>`;
  const decks = legalDecks(), has = decks.some((x) => x.id === p.deck);
  return `<div class="bot-edit">
      <div class="bot-deck"><label class="field"><span>Deck</span><select class="input seat-bot-deck" data-bot-deck="${esc(p.id)}">${(has ? [] : [{ id: '', name: 'No legal deck' }]).concat(decks).map((x) => `<option value="${esc(x.id)}"${x.id === p.deck ? ' selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label><button class="icon-btn die-btn" data-bot-reroll="${esc(p.id)}" title="Another random deck legal in ${esc(state.mode.name)}" aria-label="Another random deck for ${esc(p.name)}">${icon('dice')}</button></div>
      <div class="bot-two">${sel('level', BOT_LEVELS, p.botLevel || 'medium', 'How good')}${sel('style', BOT_STYLES, p.botStyle || 'balanced', 'Character')}</div>
      ${botDeckWarning(p.deck)}
    </div>`;
}
function botDeckWarning(id) {
  const s = id && deckById(id)?.scripted;
  if (!s || s.full >= s.total) return '';
  return `<p class="seat-botwarn" title="Bots only understand the cards the table runs by itself.">${icon('alert')}${s.total - s.full} of this deck’s ${s.total} cards are played by hand: the bot will play them badly or not at all.</p>`;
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
  return `${n} card${n === 1 ? ' is' : 's are'} played by hand: ${isHost() ? 'turn on' : 'the host can turn on'} “Cards by hand”`;
}

function renderWaiting() {
  const m = state.mode, o = state.options, host = isHost();
  const match = liveMatch();
  $('waitCode').textContent = state.code;
  $('shareLink').textContent = `${location.origin}/?game=${state.code}`;
  document.title = `Table ${state.code} · MTG Online`;

  // seats
  // the seats (slots) the host set: + adds one, × on an open seat removes it (server: game.seatCount)
  const n = state.seats ?? Math.max(Math.min(m.maxPlayers, 4), state.players.length);
  const canRemoveSeat = host && n > Math.max(m.minPlayers, state.players.length);
  const hostId = state.host ?? state.players[0]?.id;
  const face = (p, cls = '') => {
    const open = p.account && p.id !== me && ME.player;
    const av = avatar(p.name, { cls, dot: p.connected || p.bot ? 'on' : 'away', key: p.account || p.name });
    return open ? `<button type="button" class="seat-face" data-player="${esc(p.account)}" title="${esc(p.name)}: add, block or report" aria-label="${esc(p.name)}: add, block or report">${av}</button>` : av;
  };
  const doingNow = (p) => (p.deckName ? p.deckName : p.connected || p.bot ? (p.id === me ? 'Pick a deck' : 'Choosing a deck…') : 'Away');
  const rows = [];
  for (let i = 0; i < n; i++) {
    const p = state.players[i];
    if (!p) {
      if (i >= m.maxPlayers) { rows.push(`<div class="seat open unused"><span class="seat-ring">${icon('seat')}</span><div class="two"><b>Spare seat</b><small>Not used in ${esc(m.name)}</small></div></div>`); continue; }
      rows.push(`<div class="seat open"><span class="seat-ring">${icon('seat')}</span><div class="two"><b>Open seat</b><small>Anyone with the invite</small></div>${host && !match ? '<button class="btn" data-add-bot title="Plays lands and spells, aims removal, attacks, blocks and counters">Add a bot</button>' : ''}${canRemoveSeat ? `<button class="icon-btn" data-remove-seat title="Remove this seat" aria-label="Remove this seat">${icon('x')}</button>` : ''}</div>`);
      continue;
    }
    const line = [p.id === hostId && 'Host', p.bot && botLine(p), doingNow(p)].filter(Boolean).join(' · ');
    const canEdit = p.bot && host && !match;
    rows.push(`<div class="seat${p.id === me ? ' you' : ''}${p.ready ? ' ready' : ''}">${face(p)}
      <div class="two"><b>${esc(p.name)}</b><small title="${esc(line)}">${esc(line)}</small></div>
      ${match ? `<span class="tag brass match-wins" title="Games won in this match">${match.wins[p.id] || 0}</span>` : ''}
      ${canEdit ? `<button class="icon-btn${editBot.has(p.id) ? ' on' : ''}" data-edit-bot="${esc(p.id)}" aria-expanded="${editBot.has(p.id)}" title="Change its deck and character" aria-label="Change ${esc(p.name)}">${icon('edit')}</button>` : p.ready ? `<span class="seat-ok" title="Ready">${icon('check')}<span class="lbl">Ready</span></span>` : ''}
      ${host && p.id !== me ? `<button class="icon-btn" data-kick="${esc(p.id)}" title="Remove ${esc(p.name)} from the table" aria-label="Remove ${esc(p.name)}">${icon('x')}</button>` : ''}
      ${canEdit && editBot.has(p.id) ? botEditor(p) : ''}</div>`);
  }
  if (host && !match && n < m.maxPlayers) rows.push(`<button type="button" class="link-btn add-seat" data-add-seat title="Up to ${m.maxPlayers}">${icon('plus')}Add a seat</button>`);
  const seated = state.players.length;
  $('seatCount').textContent = `${seated} of ${n}`;
  $('seatsMore').textContent = document.querySelector('.wait-side').classList.contains('open') ? 'Done' : `${state.players.filter((p) => p.ready).length} of ${seated} ready`;
  const keepSeat = document.activeElement?.closest?.('#seats') && document.activeElement.getAttributeNames().find((a) => a.startsWith('data-')), keepVal = keepSeat && document.activeElement.getAttribute(keepSeat);
  $('seats').innerHTML = rows.join('');
  if (keepSeat) $('seats').querySelector(`[${keepSeat}="${CSS.escape(keepVal)}"]`)?.focus({ preventScroll: true });

  // The table is full and my deck is picked: everyone's decks, large, in place of the picker.
  if (seated < n) picking = false;
  const full = !match && seated >= Math.max(n, m.minPlayers) && (!mine() || (!!mine().deck && !picking));
  document.querySelector('.wait-main').classList.toggle('is-full', full);
  $('roomFull').classList.toggle('hidden', !full);
  $('changeDeck').classList.toggle('hidden', !mine() || match || (!full && !picking));
  $('changeDeck').textContent = picking ? 'Back to the table' : 'Change my deck';
  if (full) {
    $('fullSeats').style.setProperty('--n', String(Math.min(4, seated)));
    $('fullSeats').innerHTML = state.players.map((p) => {
      const d = p.deck && deckById(p.deck), canEdit = p.bot && host;
      return `<section class="full-seat${p.ready ? ' ready' : ''}"><div class="full-art">${d ? deckThumb(d, 'full-pic') : ''}</div>
        ${host && p.id !== me ? `<button class="icon-btn full-x" data-kick="${esc(p.id)}" title="Remove ${esc(p.name)} from the table" aria-label="Remove ${esc(p.name)}">${icon('x')}</button>` : ''}
        <div class="full-body">${face(p, 'big')}<div class="two"><b>${esc(p.name)}</b><span>${esc(doingNow(p))}</span></div>
          <div class="full-foot">${d ? pips(d.identity) : ''}<span class="spacer"></span>${canEdit ? `<button type="button" class="link-btn" data-edit-bot="${esc(p.id)}" aria-expanded="${editBot.has(p.id)}">${botLine(p)}</button>` : ''}${p.ready ? `<span class="seat-ok">${icon('check')}Ready</span>` : `<span class="muted">${p.connected || p.bot ? 'Not ready yet' : 'Away'}</span>`}</div>${canEdit && editBot.has(p.id) ? botEditor(p) : ''}</div></section>`;
    }).join('');
  } else $('fullSeats').innerHTML = '';
  for (const b of $('waiting').querySelectorAll('[data-edit-bot]')) b.onclick = () => { const id = b.dataset.editBot; if (!editBot.delete(id)) editBot.add(id); renderWaiting(); };
  for (const b of $('waiting').querySelectorAll('[data-player]')) b.onclick = () => openPlayer(b.dataset.player, state.players.find((x) => x.account === b.dataset.player)?.name || b.dataset.player, { code: state.code });
  for (const b of $('waiting').querySelectorAll('[data-add-bot]')) b.onclick = () => send({ type: 'addBot' });
  for (const b of $('waiting').querySelectorAll('[data-add-seat]')) b.onclick = () => send({ type: 'option', key: 'seats', value: n + 1 });
  for (const b of $('waiting').querySelectorAll('[data-remove-seat]')) b.onclick = () => send({ type: 'option', key: 'seats', value: n - 1 });
  for (const sel of $('waiting').querySelectorAll('[data-bot-set]')) sel.onchange = () => send({ type: 'botSettings', playerId: sel.dataset.bot, [sel.dataset.botSet]: sel.value });
  for (const sel of $('waiting').querySelectorAll('[data-bot-deck]')) sel.onchange = () => { if (sel.value) setBotDeck(sel.dataset.botDeck, sel.value); };
  for (const b of $('waiting').querySelectorAll('[data-bot-reroll]')) b.onclick = () => {
    b.classList.remove('rolling'); void b.offsetWidth; b.classList.add('rolling');
    rerollBotDeck(b.dataset.botReroll);
  };
  for (const b of $('waiting').querySelectorAll('[data-kick]')) b.onclick = async () => {
    const p = state.players.find((x) => x.id === b.dataset.kick);
    if (p?.bot || await askConfirm(`${p?.name || 'They'} will be removed from this table and can't rejoin it.`, { title: match ? 'Remove player and end the match?' : 'Remove player?', ok: 'Remove', danger: true })) send({ type: 'kick', playerId: b.dataset.kick });
  };

  // mode and house rules (only rebuilt when they change, so a slider isn't reset mid-drag)
  const line = rulesLine(o, m);
  $('rulesLine').textContent = `${line}.`; $('fullRules').textContent = line;
  $('rulesOpen').textContent = host && !match ? 'Change' : 'See them';
  $('hostOnly').textContent = match ? 'They stay as they are until the match ends.' : host ? 'Everyone sees changes at once.' : 'Only the host can change these.';
  const sig = JSON.stringify([o, host, !!match]);
  if ($('houseRules').dataset.sig !== sig) {
    $('houseRules').dataset.sig = sig;
    const can = host && !match, dis = can ? '' : 'disabled';
    $('modeCards').innerHTML = Object.values(STATIC.modes).map((x) => `<button type="button" role="radio" class="${x.id === o.mode ? 'on' : ''}" data-mode="${x.id}" ${can ? '' : 'disabled'} aria-checked="${x.id === o.mode}" title="${esc(`${MODE_BLURB[x.id] || ''} ${playersRange(x)} players.`)}">${esc(x.name)}</button>`).join('');
    const howto = { '1v1': ['tutorial:basics', 'New to Magic? How to play'], ffa: ['tutorial:ffa', 'How free-for-all differs from a duel'], commander: ['tutorial:commander', 'How Commander works'] }[o.mode];
    $('modeHowto').classList.toggle('hidden', !howto);
    if (howto) { $('modeHowto').dataset.wiki = howto[0]; $('modeHowto').textContent = howto[1]; }
    for (const b of $('modeCards').querySelectorAll('[data-mode]')) b.onclick = () => { if (b.dataset.mode !== o.mode) send({ type: 'option', key: 'mode', value: b.dataset.mode }); };
    const rule = (t, d, ctl) => `<div class="rule-row"><div><b>${t}</b><span>${d}</span></div>${ctl}</div>`;
    $('houseRules').innerHTML = [
      rule('Time to respond', 'How long everyone gets to answer a spell.', `<div class="rule-range"><input class="range" type="range" min="2" max="8" step="1" value="${o.responseWindow}" id="rwRange" ${dis} aria-label="Time to respond, in seconds"><span class="num" id="rwVal">${o.responseWindow} s</span></div>`),
      rule('Turn clock', 'For when somebody thinks too long.', `<select class="input" id="tcPick" ${dis} aria-label="Turn clock">${[0, 1, 2, 3, 4, 5].map((x) => `<option value="${x * 60}"${(o.turnClock || 0) === x * 60 ? ' selected' : ''}>${clockText(x * 60)}</option>`).join('')}</select>`),
      m.maxPlayers === 2 && rule('Best of three', 'First to two wins, with a sideboard between games.', sw('bestOf', o.bestOf === 3, dis, 'Best of three')),
      rule('Pause for triggers', 'Give a response window to abilities that trigger.', sw('triggerWindows', o.triggerWindows === 'always', dis, 'Pause for triggers')),
      rule('Cards by hand', 'Let people move cards freely when a card doesn’t run by itself.', sw('sandbox', o.sandbox, dis, 'Cards by hand')),
      rule('Public table', 'Anyone on the server can see it and sit down.', sw('visibility', o.visibility === 'public', dis, 'Public table')),
      rule('Unapproved decks', 'Allow decks whose custom cards friends haven’t approved.', sw('approvedOnly', !o.approvedOnly, dis, 'Unapproved decks')),
    ].filter(Boolean).join('');
    const rw = $('rwRange');
    const fill = () => rw.style.setProperty('--fill', `${((rw.value - 2) / 6) * 100}%`);
    fill();
    rw.oninput = () => { $('rwVal').textContent = `${rw.value} s`; fill(); };
    rw.onchange = () => send({ type: 'option', key: 'responseWindow', value: Number(rw.value) });
    $('tcPick').onchange = (e) => send({ type: 'option', key: 'turnClock', value: Number(e.target.value) });
    const VALUE = { visibility: (on) => (on ? 'public' : 'private'), bestOf: (on) => (on ? 3 : 1), triggerWindows: (on) => (on ? 'always' : 'canRespond'), approvedOnly: (on) => !on };
    for (const c of $('houseRules').querySelectorAll('input[data-opt]')) c.onchange = () => send({ type: 'option', key: c.dataset.opt, value: (VALUE[c.dataset.opt] || ((on) => on))(c.checked) });
  }

  document.querySelector('.deck-pick').classList.toggle('in-match', !!match);
  if (match) renderSideboarding(match); else { $('deckPickTitle').textContent = 'Pick your deck'; side = null; renderDeckChoices(); }
  renderFoot();
}

const clockText = (s) => (s ? `${s / 60} minute${s === 60 ? '' : 's'}` : 'No clock');
const sw = (key, on, dis, label) => `<label class="switch"><input type="checkbox" data-opt="${key}" ${on ? 'checked' : ''} ${dis} aria-label="${label}"><span class="track"></span></label>`;
// The house rules in a line: what most people would ask, then whatever isn't as usual.
function rulesLine(o, m) {
  return [
    `${o.visibility === 'public' ? 'Public' : 'Private'} table`, `${o.responseWindow} seconds to respond`, o.turnClock ? `${clockText(o.turnClock)} a turn` : 'no turn clock',
    m.maxPlayers === 2 && o.bestOf === 3 && 'best of three', o.triggerWindows !== 'always' && 'no pause for triggers', !o.sandbox && 'no cards by hand', !o.approvedOnly && 'unapproved decks allowed',
  ].filter(Boolean).join(', ');
}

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
    $('deckCount').textContent = '';
    $('deckSearch').placeholder = all.length ? `Search ${all.length} decks` : 'Search decks';
    if (!p) {
      box.innerHTML = `<div class="empty">${icon('eye')}<span>You're watching this table.<br>Spectators see the board, never a hand.</span></div>`;
    } else if (!all.length && !waiting.length && !out.size) {
      box.innerHTML = `<div class="empty">${icon('library')}<span>${state.options.sandbox ? `No decks are legal for ${esc(state.mode.name)} yet.` : `No fully automated deck for ${esc(state.mode.name)}. The host can turn on “Cards by hand”.`}</span><button class="btn" id="toLibrary">Open your decks</button></div>`;
      $('toLibrary').onclick = () => openLibrary();
    } else if (!list.length) {
      box.innerHTML = `<div class="empty"><span>No deck matches “${esc(q)}”.</span></div>`;
    } else {
      // Commander decks are legal 60+ constructed decks too (100 singleton cards), but rarely what you
      // want outside Commander: in 1v1 and free-for-all they get their own group, last.
      const CMD = 'Commander decks';
      const groups = {};
      for (const d of list) (groups[d.format === 'commander' && state.options.mode !== 'commander' ? CMD : groupOf(d)] ||= []).push(d);
      const label = (g) => (g === CMD ? `${g} <span class="dp-group-note">100-card singleton, playable as constructed</span>` : esc(g));
      // One grid; the first group needs no heading, since it is what you came for.
      box.innerHTML = [...GROUP_ORDER, CMD].filter((g) => groups[g]).map((g, i) => `${i || g === CMD ? `<h3 class="dp-group">${label(g)}</h3>` : ''}${groups[g].map((d) => `
        <button class="deck-pic-btn${p.deck === d.id ? ' on' : ''}${out.has(d) ? ' out' : ''}" data-deck="${esc(d.id)}" aria-pressed="${p.deck === d.id}"${waiting.includes(d) ? ' disabled title="Everyone has to approve its custom cards first: see Reviews"' : out.has(d) ? ` disabled title="${esc(out.get(d))}"` : ''}>
          <span class="pic">${deckThumb(d, 'pic-art')}${p.deck === d.id ? `<i>${icon('check')}</i>` : ''}</span>
          <span class="nm">${esc(d.name)}</span><span class="sub">${pips(d.identity)}${waiting.includes(d) || (d.approval && d.approval.status !== 'approved') ? approvalTag(d.approval) : ''}</span>${out.has(d) ? `<span class="why">${esc(out.get(d))}</span>` : ''}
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
    box.innerHTML = `<span class="muted">${mine() ? 'Pick a deck to bring to the table.' : 'You’re watching this table.'}</span>`;
    return;
  }
  const auto = d.scripted || { full: 0, total: d.cards }, hand = auto.total - auto.full;
  const facts = [`${d.cards} cards`, !auto.full ? 'played by hand' : hand ? `${hand} played by hand` : 'plays fully by itself'];
  const draw = (lead) => { box.innerHTML = `<div class="two"><b>${esc(d.name)}</b><span>${esc([lead, ...facts].filter(Boolean).join(' · '))}</span></div><button type="button" class="link-btn" id="dpOpen">See all cards</button>`; $('dpOpen').onclick = () => openDeck(d.id); };
  draw('');
  if (d.format === 'commander' && d.keyCard) { const c = await cardData(d.keyCard); if (previewFor === id && c) draw(`Commander: ${c.name}`); }
}

function renderFoot() {
  const m = state.mode, host = isHost(), p = mine();
  const players = state.players;
  const notReady = players.filter((x) => !x.ready);
  const noDeck = players.filter((x) => !x.deck);
  const away = players.filter((x) => !x.bot && x.connected === false);
  const names = (l) => l.map((x) => (x.id === me ? 'you' : x.name)).join(', ').replace(/, ([^,]*)$/, ' and $1');
  const count = (k) => ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven'][k] || k;
  let reason = '';
  const short = m.minPlayers - players.length, spare = (state.options?.seats ?? 0) - players.length;
  if (short > 0) reason = `${count(short)} more player${short === 1 ? '' : 's'} and ${host ? 'you' : 'the host'} can start. ${host ? 'Invite a friend or add a bot.' : 'Waiting for more players.'}`;
  else if (players.length > m.maxPlayers) reason = `${m.name} is for ${playersRange(m)} players, and ${players.length} are seated. ${host ? 'Pick another mode.' : 'The host needs to pick another mode.'}`;
  else if (spare > 0) reason = `${count(spare)} seat${spare === 1 ? ' is' : 's are'} still open. ${host ? 'Invite someone, add a bot, or remove the seat.' : 'Waiting for more players.'}`;
  else if (away.length) reason = `${names(away)} ${away.length === 1 ? 'is' : 'are'} not at the table. ${host ? 'Wait for them, or remove them.' : 'Waiting for them to come back.'}`;
  else if (noDeck.length) reason = noDeck[0].id === me && noDeck.length === 1 ? 'Pick a deck to bring to the table.' : `Waiting for ${names(noDeck)} to choose a deck.`;
  else if (notReady.length) reason = notReady.length === 1 && notReady[0].id === me ? `Everyone is waiting for you. Press “I’m ready”.` : `Waiting for ${names(notReady)}. ${host ? 'You' : 'The host'} can start once everyone is ready.`;
  const unapproved = players.filter((x) => x.unapproved), unsure = unapproved.length ? players.filter((x) => !x.bot && !x.allowUnapproved) : [];
  if (!reason || notReady.length) {
    if (unapproved.length && state.options.approvedOnly) reason = `${unapproved.length === 1 && unapproved[0].id === me ? 'Your deck isn’t' : `${names(unapproved)} brought ${unapproved.length === 1 ? 'a deck that isn’t' : 'decks that aren’t'}`} approved. Pick another, or ${host ? 'turn' : 'ask the host to allow'} “Unapproved decks” in the house rules.`;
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
  $('waitStatus').textContent = ok ? (host ? 'Everyone is ready. Start when you like.' : 'Everyone is ready. Waiting for the host to start.') : reason;
  // One gold button: "I'm ready" until I am, then the host's Start.
  const starts = host && (!p || p.ready);
  $('readyBtn').classList.toggle('hidden', !p);
  if (p) {
    $('readyBtn').className = `btn lg ${p.ready ? 'is-ready' : 'primary'}`;
    $('readyBtn').innerHTML = p.ready ? `${icon('check')}Ready` : 'I’m ready';
    $('readyBtn').disabled = !p.deck || !!sideBad;
    $('readyBtn').title = sideBad || (p.deck ? (p.ready ? 'Press again if you need more time' : 'Tell the table you are ready') : 'Pick a deck first');
    $('readyBtn').setAttribute('aria-pressed', String(!!p.ready));
  }
  $('startBtn').classList.toggle('hidden', !starts);
  $('startBtn').disabled = !ok;
  const r = players.filter((x) => x.ready).length;
  $('startBtn').innerHTML = ok ? 'Start' : `${icon('clock')}<span>Start, ${r} of ${Math.max(players.length, m.minPlayers, state.options?.seats ?? 0)} ready</span>`;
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
  const sit = (code, extra) => { wantRoom = true; if (state?.code === code) render([]); else join(code, extra); };
  for (const b of document.querySelectorAll('[data-open-settings]')) { b.innerHTML = icon('gear'); b.onclick = () => openSettings(); }
  initHome({ openReviews, api, toast, show, ME, modes: () => STATIC.modes, state: () => state, seats, create: createTable, join: sit, rejoin: sit, render: () => { wantRoom = true; render([]); },
    openLibrary, openEditor, openStats: () => openStats(), refreshDecks: () => refreshDecks().catch(() => {}) });
  setupWaiting();
  initPeople({ api, toast, askConfirm, send, join: sit, ME, getDecks, loadDecks: () => refreshDecks().catch(() => {}), modes: () => STATIC.modes, state: () => state, openStats, openLibrary, inviteTo, tables, onPeople: drawHero });
  initDecks({ api, toast, askConfirm, ME, getPreview: () => preview,
    onDecksChanged: () => { if (state?.phase === 'lobby') renderWaiting(); drawLibrary(); },
    onCollectionChanged: async (c) => { if (!c?.counts) redrawCollection(); collectionChanged(); await refreshDecks().catch(() => {}); } });
  const backToTavern = () => show(state && state.phase === 'lobby' ? 'waiting' : 'lobby');
  initLibrary({ api, toast, show, ME, backToTavern, playDeck });
  initDeckPage({ api, toast, show, ME, playDeck, openReviews, copyText, backToTavern });
  initBuilder({ api, toast, askConfirm, show, ME, ai: !!STATIC.ai, playDeck, openReviews, openEditor, copyText, backToTavern });
  initStats({ api, show, ME, modeName, getDecks, getPreview: () => preview, watch: watchReplay });
  initReviews({ api, toast, askConfirm, show, ME, openBuilder, openEditor, refreshDecks });
  initEditor({ api, toast, askConfirm, show, ME, openReviews, openBuilder, getDecks, tryCard: (card) => practise({ card }), onSetsChanged: () => { forgetCustom(); preview?.forgetCustom(); loadSetKeywords(); } });
  initReplay({ api, toast, loadPreview, close: endReplay, me: () => ME.player?.id, settings: { getSettings, onSettingsChange, openSettings } });
  pruneSeats();
  show('lobby');
  refreshDecks().catch(() => {});
  cardStatus().catch(() => {});
  loadPreviewHandlers();
  loadSetKeywords();
  installLongPress();
  installWiki();
  connect();
  const asked = new URLSearchParams(location.search), replay = asked.get('replay'), deck = asked.get('deck');
  if (replay && ME.player) watchReplay(replay);
  else if (deck) { history.replaceState(null, '', '/'); openDeck(deck); } // a shared link (deck-page.js)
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
