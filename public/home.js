// The top bar with the account menu, the Play screen (your game or a greeting, ways to play, friends, tables)
// and the Learn screen. app.js owns the socket and the screens; people.js draws the friends.
//   initHome(ctx)     ctx = { api, toast, show, send, join, ME, modes, state, seats, render, openReviews, openLibrary, openEditor, openStats }
//   barFor(screen)    shows the bar with the right name lit, or hides it
//   enterHome(), refreshTables(), drawHero(), renderLearn()
import { withMyArt } from './my-art.js';
import { esc, icon, SIGIL, avatar, openSettings } from './settings.js';
import { heroArt, fanCards, lightBar, arrive } from './kit.js';
import { frontArt } from './card-frame.js';
import { openMenu } from './deck-menu.js';
import { WIKI_KEY } from './wiki.js';
import { reviewsWaiting } from './reviews.js';
import { LESSONS, lessonsDone } from './lesson-data.js';
import { tutorialGameDone } from './guide-data.js';
import { refreshPeople, friendsOnline } from './people.js';
import { cardData } from './decks.js';
import { openBuilder } from './builder.js';

const $ = (id) => document.getElementById(id);
let ctx;

const nameList = (l) => l.join(', ').replace(/, ([^,]*)$/, ' and $1');
const words = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten'];
const stored = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const store = (k) => { try { localStorage.setItem(k, '1'); } catch { /* blocked */ } };

// ---------------------------------------------------------------- the top bar
const BAR = { lobby: 'lobby', decks: 'decks', deck: 'decks', editor: 'workshop', reviews: 'workshop', learn: 'learn', stats: 'stats' };
export function barFor(name) {
  const at = BAR[name];
  $('topbar').classList.toggle('hidden', !at);
  $('topbar').dataset.at = at || '';
  lightBar();
  backToTable();
}
// Looking at decks while your table waits: the way back to it.
export function backToTable() {
  const s = ctx.state(), b = $('backToTable');
  b.classList.toggle('hidden', !s);
  if (s) b.innerHTML = `${icon('table')}<span>Table ${esc(s.code)}</span>`;
}

const noCode = () => !!ctx.ME.player && !ctx.ME.hasRecovery;
function accountMenu() {
  const { ME } = ctx;
  const logout = async () => { await fetch('/api/logout', { method: 'POST' }); window.Session?.set(null); location.replace('/login.html'); };
  const items = ME.player ? [
    noCode() && { id: 'recovery', label: 'Save a recovery code', icon: 'lock', dot: !stored(`mtg.recovery.${ME.player.id}`) },
    { id: 'settings', label: 'Settings', icon: 'gear' },
    { id: 'looks', label: 'Playmat and sleeves', icon: 'cards' },
    null,
    { id: 'switch', label: 'Switch player in this tab', icon: 'swap' },
    { id: 'logout', label: 'Log out', icon: 'door' },
  ].filter((x) => x !== false) : [{ id: 'logout', label: 'Log in to play', icon: 'user' }, { id: 'settings', label: 'Settings', icon: 'gear' }];
  openMenu($('whoami'), items, { label: 'Your account', icon, onPick: (id) => ({
    recovery: () => { store(`mtg.recovery.${ME.player.id}`); drawWho(); openSettings({ tab: 'account' }); },
    settings: () => openSettings(),
    looks: () => openSettings({ tab: 'playmat' }),
    switch: () => location.assign('/login.html?switch=1'), // another player in this tab only: other tabs keep who they are
    logout,
  })[id]() });
}
export function drawWho() {
  const { ME } = ctx, name = ME.player?.name || 'Spectator';
  const dot = noCode() && !stored(`mtg.recovery.${ME.player.id}`);
  $('whoami').innerHTML = `<span class="who-face">${avatar(name, { key: ME.player?.id || 'spectator' })}${dot ? '<i class="nudge" title="You have no recovery code yet"></i>' : ''}</span><span class="who-name">${esc(name)}</span>${icon('down')}`;
  $('whoami').title = `${name}: settings, playmat and sleeves, log out`;
}

export function initHome(c) {
  ctx = c;
  const { ME } = ctx;
  $('brandSigil').outerHTML = SIGIL;
  $('brand').onclick = (e) => { e.preventDefault(); ctx.show('lobby'); };
  drawWho();
  $('whoami').onclick = accountMenu;
  $('wikiBtn').innerHTML = icon('help');
  $('wikiBtn').title = `Rules wiki (${WIKI_KEY})`;
  $('wikiBtn').setAttribute('aria-label', 'Rules wiki');
  $('playBtn').onclick = () => ctx.show('lobby');
  $('decksBtn').onclick = () => ctx.openLibrary();
  $('editorBtn').onclick = () => (reviewsWaiting() && $('editor').classList.contains('hidden') ? ctx.openReviews() : ctx.openEditor()); // the count on it is for the reviews
  $('learnBtn').onclick = () => ctx.show('learn');
  $('statsBtn').onclick = () => ctx.openStats();
  $('backToTable').onclick = () => ctx.render();
  // a phone has these five in a bar along the bottom, with a picture each
  for (const [id, ic] of [['playBtn', 'play'], ['decksBtn', 'cards'], ['editorBtn', 'quill'], ['learnBtn', 'book'], ['statsBtn', 'chart']]) $(id).insertAdjacentHTML('afterbegin', icon(ic));

  $('wayTableIcon').innerHTML = `${icon('users')}Play with friends`;
  $('wayFindIcon').innerHTML = `${icon('search')}Find a game`;
  $('wayCodeIcon').innerHTML = `${icon('keyboard')}Join with a code`;
  const create = () => ctx.create();
  document.querySelector('#wayTable [data-create]').onclick = create;
  if (!ME.player) $('codeHint').textContent = 'Type a table’s code to watch it.';
  const code = $('code');
  // codes use letters and the digits 2-9 (server/game/util.js); the fourth joins
  const go = () => { const v = code.value; if (v.length !== 4) { code.focus(); return; } code.value = ''; code.blur(); ctx.join(v); };
  code.oninput = () => { code.value = code.value.replace(/[^a-z0-9]/gi, '').toUpperCase().slice(0, 4); if (code.value.length === 4) go(); };
  code.onkeydown = (e) => { if (e.key === 'Escape') { code.value = ''; code.blur(); } };
  if (matchMedia('(max-width: 700px)').matches) code.placeholder = 'Table code';
  $('codeForm').onsubmit = (e) => { e.preventDefault(); go(); };
  $('allTables').onclick = () => { allTables = true; drawTables(); };
  $('allLessons').onclick = () => ctx.show('learn');
  $('refreshCards').innerHTML = 'Update card data';
  $('refreshCards').classList.toggle('hidden', !ME.host);
  $('refreshCards').onclick = async () => {
    try { await ctx.api('/api/scryfall', { method: 'POST' }); ctx.toast('Downloading the latest card data in the background…'); pollCards(); } catch (e) { ctx.toast(e.message, 'error'); }
  };
  addEventListener('keydown', (e) => { if (e.key === '/' && !$('lobby').classList.contains('hidden') && document.activeElement === document.body) { e.preventDefault(); code.focus(); } });
  setInterval(refreshTables, 4000);
  document.addEventListener('visibilitychange', refreshTables);
}
export function enterHome() { refreshPeople(); refreshTables(); drawHero(); drawNudge(); drawLessonRows(); }

// ---------------------------------------------------------------- the hero: your game, or a greeting
let games = null, pick = 0; // pick: which of my running games it shows
export const tables = () => games || [];
const seatedAt = (g) => !!(g.you || ctx.seats()[g.code]);
const mineNow = () => {
  const s = ctx.state(), list = (games || []).filter(seatedAt);
  if (s && !s.spectator && !list.some((g) => g.code === s.code)) list.unshift({ code: s.code, phase: s.phase, mode: s.options?.mode, players: s.players.map((p) => p.name), you: true });
  // games in play before tables still gathering
  return list.sort((a, b) => (a.phase === 'lobby') - (b.phase === 'lobby'));
};
const modeName = (id) => ctx.modes()[id]?.name || id;
let heroSig = null;
export function drawHero() {
  if (!ctx || !games || $('lobby').classList.contains('hidden')) return; // not before the tables are known: it would greet you, then change to your game
  const { ME } = ctx, mine = mineNow(), g = mine.length ? mine[pick % mine.length] : null;
  const n = friendsOnline();
  const sig = JSON.stringify([g, mine.length, n]);
  if (sig === heroSig) return;
  const first = heroSig === null, fanFor = g ? `game:${g.code}` : 'home';
  heroSig = sig;
  const hero = document.querySelector('.home-hero');
  hero.classList.toggle('playing', !!g);
  if (!hero.querySelector('.rose')) hero.insertAdjacentHTML('afterbegin', heroArt());
  $('wayTable').classList.toggle('hidden', !g || !ME.player);
  $('ways').classList.toggle('three', !!g && !!ME.player);
  $('wayFind').classList.toggle('hidden', !ME.player);
  const box = $('heroCopy');
  if (g) {
    const others = g.players.filter((x) => x !== ME.player?.name);
    const at = g.at, waits = g.phase === 'lobby';
    const kicker = waits ? 'Your table is waiting' : at?.turn ? `${at.yours ? 'Your' : `${at.active}’s`} turn · turn ${at.turn}` : 'The cards are dealt';
    const title = waits ? `Table ${g.code}` : others.length === 1 ? `Your game with ${others[0]}` : `Your ${modeName(g.mode)} game`;
    const lives = at?.lives || [], same = lives.length && lives.every((l) => l.life === lives[0].life);
    const bits = [modeName(g.mode)];
    if (others.length === 1 && at?.decks?.length === 2) bits.push(`${at.decks[0]} against ${at.decks[1]}`); else if (others.length && (waits || others.length > 1)) bits.push(`with ${nameList(others)}`);
    if (!waits && lives.length) bits.push(same ? `${lives[0].life} life each` : lives.map((l) => `${l.you ? 'you' : l.name} on ${l.life}`).join(', '));
    box.innerHTML = `<p class="eyebrow">${esc(kicker)}</p><h1>${esc(title)}</h1><p class="hero-sub">${esc(bits.join(' · '))}</p>
      <div class="hero-acts"><button class="btn primary lg" id="rejoinBtn">${waits ? 'Back to your table' : 'Return to the table'}${icon('arrow')}</button>${mine.length > 1 ? `<button type="button" class="link-btn" id="otherGame">${mine.length - 1} other game${mine.length === 2 ? '' : 's'} ${mine.length === 2 && mine.find((x) => x !== g).phase === 'lobby' ? 'waiting' : 'in play'}</button>` : ''}</div>`;
    $('rejoinBtn').onclick = () => ctx.rejoin(g.code);
    if ($('otherGame')) $('otherGame').onclick = () => { pick++; drawHero(); };
  } else {
    pick = 0;
    const hour = new Date().getHours();
    const hello = hour < 5 ? 'Good evening' : hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
    const sub = !ME.player ? 'You’re watching as a guest. Log in to sit down and play.' : n === null ? '' : n.friends === 0 ? 'Create a table, or find a game with whoever is waiting.' : n.online ? `${words[n.online] || n.online} friend${n.online === 1 ? ' is' : 's are'} online.` : 'None of your friends are online right now.';
    box.innerHTML = `<h1>${ME.player ? `${hello}, ${esc(ME.player.name)}` : 'Welcome'}</h1><p class="hero-sub">${sub}&nbsp;</p>
      <div class="hero-acts">${ME.player ? `<button class="btn primary lg" id="createBtn">Create a table</button><button class="btn lg dark" id="buildBtn">${icon('plus')}Build a deck</button>` : '<button class="btn primary lg" id="heroLogin">Log in</button>'}</div>`;
    if ($('createBtn')) { $('createBtn').onclick = () => ctx.create(); $('buildBtn').onclick = () => openBuilder(null); }
    if ($('heroLogin')) $('heroLogin').onclick = () => location.assign('/login.html');
  }
  if (first) arrive(box);
  const fan = hero.querySelector('.card-fan');
  if (fan.dataset.for !== fanFor) { fan.dataset.for = fanFor; heroFan(fan, g, () => fan.dataset.for === fanFor).catch(() => {}); }
}

// Four real cards, a fresh hand on every visit; beside a game of yours, any three from the deck you play in it. (still: it hasn't
// become another game's fan meanwhile.) Asked for as the app starts, art and all, so that they are here by the time Play is drawn.
let dealt = null;
export function dealFan() {
  dealt = fetch('/api/cards/fan').then((r) => (r.ok ? r.json() : null)).then((r) => { for (const url of (r?.cards || []).map(frontArt)) if (url) new Image().src = url; return r?.cards || []; }).catch(() => []);
}
async function heroFan(el, g, still) {
  let cards = null;
  if (g?.at?.deck && !g.at.deck.startsWith('practice-')) { // a practice game's deck isn't in anybody's library
    const d = await ctx.api(`/api/decks/${encodeURIComponent(g.at.deck)}`).catch(() => null);
    const refs = [...new Set([d?.commander, d?.partner, ...(d?.main || []).map((c) => c.card)])].filter(Boolean);
    for (let i = refs.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [refs[i], refs[j]] = [refs[j], refs[i]]; }
    const some = (await Promise.all(refs.slice(0, 30).map((r) => cardData(r).catch(() => null)))).filter((c) => c && !/\bLand\b/.test(c.type || ''));
    if (some.length > 2) cards = some.slice(0, 3).map(withMyArt);
  }
  if (!cards) { if (!dealt) dealFan(); cards = (await dealt).slice(0, g ? 3 : 4); dealt = null; }
  await fanCards(el, cards, { still });
}

// ---------------------------------------------------------------- tables
let allTables = false;
const SHOWN = 4;
export async function refreshTables() {
  if ($('lobby').classList.contains('hidden') || document.hidden) return;
  try { games = await ctx.api('/api/games'); } catch { if (games === null) $('openGames').innerHTML = '<p class="row-note">Couldn’t load the tables. Trying again…</p>'; return; }
  drawTables(); drawHero(); drawColumns();
}
function drawTables() {
  const box = $('openGames');
  // tables you sit at first, then ones gathering players, then games in play
  const rank = (g) => (seatedAt(g) ? 0 : g.phase === 'lobby' ? 1 : 2);
  const list = tables().slice().sort((x, y) => rank(x) - rank(y)), shown = allTables ? list : list.slice(0, SHOWN);
  $('allTables').classList.toggle('hidden', shown.length === list.length);
  $('allTables').textContent = `See all ${list.length}`;
  if (!list.length) { box.innerHTML = '<p class="row-note">No public tables right now. Create one, or find a game.</p>'; return; }
  box.innerHTML = shown.map((g) => {
    const mine = seatedAt(g), lobby = g.phase === 'lobby', seats = g.seats || ctx.modes()[g.mode]?.maxPlayers || 4;
    const label = mine ? 'Return' : lobby && g.players.length < seats && ctx.ME.player ? 'Sit down' : 'Watch';
    const where = lobby ? `${g.players.length} of ${seats} seated` : 'in play';
    const note = [mine && 'your seat is kept', g.why === 'invited' && 'you’re invited', g.visibility === 'private' && !mine && 'private'].filter(Boolean);
    return `<div class="table-row line-row" title="${esc(`Table ${g.code}: ${nameList(g.players)}`)}">
      <div class="two"><b>${g.players[0] ? `${esc(g.players[0])}’s table` : `Table ${esc(g.code)}`}</b><span>${esc([`${modeName(g.mode)}, ${where}`, ...note].join(' · '))}</span></div>
      <button class="btn row-btn" data-join="${esc(g.code)}" data-watch="${label === 'Watch' ? 1 : ''}" aria-label="${esc(`${label === 'Return' ? 'Return to' : label === 'Watch' ? 'Watch' : 'Sit down at'} table ${g.code}`)}">${label}</button>
    </div>`;
  }).join('');
  for (const b of box.querySelectorAll('[data-join]')) b.onclick = () => ctx.join(b.dataset.join, b.dataset.watch ? { spectate: true } : {});
}
// With a game of yours on and no other table to sit at, the lessons take the tables' place.
function drawColumns() {
  const lessons = mineNow().length > 0 && !tables().some((g) => !seatedAt(g)) && LESSONS.some((l) => !lessonsDone().has(l.id)) && !!ctx.ME.player;
  $('tablesCol').classList.toggle('hidden', lessons);
  $('lessonsCol').classList.toggle('hidden', !lessons);
}

// ---------------------------------------------------------------- learning
function drawLessonRows() {
  const done = lessonsDone(), next = LESSONS.filter((l) => !done.has(l.id)).slice(0, 3);
  $('allLessons').textContent = `See all ${LESSONS.length}`;
  $('homeLessonList').innerHTML = next.map((l) => `<div class="line-row"><i class="lesson-dot" aria-hidden="true"></i><div class="two"><b>${esc(l.title)}</b></div><button type="button" class="link-btn" data-lesson="${esc(l.id)}">Start</button></div>`).join('');
}
// First visits: one plain line offers the tutorial until it's started or dismissed.
function drawNudge() {
  const box = $('learnNudge');
  if (stored('mtg.learn.nudged') || tutorialGameDone() || lessonsDone().size || !ctx.ME.player) { box.innerHTML = ''; return; }
  box.innerHTML = `<div class="learn-nudge">${icon('help')}<span>New to Magic? <button type="button" class="link-btn" data-tutorial>Play the tutorial</button>, a whole game against a bot.</span><button type="button" class="icon-btn" data-nudge-off aria-label="Don’t show this again" title="Don’t show this again">${icon('x')}</button></div>`;
  const off = () => { store('mtg.learn.nudged'); box.innerHTML = ''; };
  box.querySelector('[data-nudge-off]').onclick = off;
  box.querySelector('[data-tutorial]').addEventListener('click', off);
}

// Learn: the Tutorial game (a whole game, guided step by step: public/guide-data.js) and the short lessons, one
// idea each (public/lesson-data.js), ticked when won. app.js starts them from data-tutorial / data-lesson.
const LESSON_ART = {}; // lesson id -> a card's art
async function lessonArt(l) {
  const names = [...(l.you?.hand || []), ...(l.you?.battlefield || [])].map((c) => c.name || c).filter((x) => !/^(Plains|Island|Swamp|Mountain|Forest)$/.test(x));
  const r = names[0] && await fetch(`/api/cards/named?name=${encodeURIComponent(names[0])}`).catch(() => null);
  const c = r?.ok ? await r.json() : null;
  if (c?.id) LESSON_ART[l.id] = `/art/${c.artId || c.id}.jpg`;
}
export function renderLearn() {
  const box = $('learnBody'), done = lessonsDone(), played = tutorialGameDone();
  const next = LESSONS.find((l) => !done.has(l.id)), n = LESSONS.filter((l) => done.has(l.id)).length;
  const mins = (l) => `${l.minutes || 2} minute${(l.minutes || 2) === 1 ? '' : 's'}`;
  const first = !box.childElementCount;
  box.innerHTML = `<div class="page-head"><h1>Learn to play</h1><span class="spacer"></span><button type="button" class="btn" data-wiki="search">${icon('book')}Rules wiki <kbd>${esc(WIKI_KEY.replace('+', ' '))}</kbd></button></div>
    <section class="hero learn-hero${played ? ' done' : ''}">${heroArt()}
      <div class="hero-copy"><h2>Your first game</h2><p class="hero-sub">A whole game against a bot, one step at a time. About 15 minutes, and you can stop whenever you like.</p>
        <button type="button" class="btn primary lg" data-tutorial>${played ? 'Play it again' : 'Start the tutorial'}</button></div></section>
    <div class="h2row"><h2>Short lessons</h2><span class="spacer"></span><span class="soft">${n} of ${LESSONS.length} done</span></div>
    <section class="learn-list">${LESSONS.map((l) => `<button type="button" class="learn-item${done.has(l.id) ? ' done' : l === next ? ' next' : ''}" data-lesson="${esc(l.id)}" title="${esc(l.blurb)}">
      <span class="learn-art" data-art="${esc(l.id)}"></span><span class="two"><b>${esc(l.title)}</b><small>${done.has(l.id) ? 'Done' : l === next ? `Next up, ${mins(l)}` : mins(l)}</small></span>${icon(done.has(l.id) ? 'check' : 'chevron')}</button>`).join('')}</section>`;
  const paint = () => { for (const e of box.querySelectorAll('[data-art]')) if (LESSON_ART[e.dataset.art]) e.style.backgroundImage = `url("${LESSON_ART[e.dataset.art]}")`; };
  paint();
  if (first) Promise.all(LESSONS.map(lessonArt)).then(paint);
  const fan = box.querySelector('.card-fan');
  Promise.all(['Forest', 'Llanowar Elves', 'Elvish Archdruid'].map(async (x) => { const r = await fetch(`/api/cards/named?name=${encodeURIComponent(x)}`).catch(() => null); return r?.ok ? r.json() : null; })).then((c) => fanCards(fan, c)).catch(() => {});
}

// ---------------------------------------------------------------- the card data's age, and updating it (the host)
export async function cardStatus() {
  const s = await ctx.api('/api/scryfall');
  const when = s.source?.updatedAt || s.builtAt;
  $('cardStatus').innerHTML = s.importing ? '<span class="spin"></span> Updating card data from Scryfall…'
    : s.count ? `${s.count.toLocaleString()} cards, from Scryfall on ${esc(new Date(when).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' }))}.`
      : 'No card data yet: the host needs to update it.';
  $('refreshCards').disabled = !!s.importing;
  return s;
}
async function pollCards() { const s = await cardStatus().catch(() => null); if (s?.importing) setTimeout(pollCards, 3000); else if (s) ctx.refreshDecks(); }
