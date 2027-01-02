// People: the Friends panel in the tavern, a player's own dialog (add, block, report), inviting friends to a
// table, and "Find a game" with its queue. Server: social-api.js (/api/friends) and index.js ('queue', 'invite').
//   initPeople(ctx) ctx = { api, toast, askConfirm, send, join, ME, getDecks, modes, state, openStats, openLibrary, inviteTo, tables, onPeople }
import { esc, icon, avatar, dialog, pips, SIGIL } from './settings.js';
import { deckThumb } from './decks.js';
import { normName } from './names.js';
import { REPORT_REASONS } from './report-reasons.js';

const $ = (id) => document.getElementById(id);
let ctx, people = null;

export function initPeople(c) {
  ctx = c;
  $('friendsAdd').innerHTML = `${icon('plus')}Add a friend`;
  $('friendsAdd').onclick = askFriend;
  $('findBtn').onclick = findGame;
  if (!ctx.ME.player) { $('friendsAdd').classList.add('hidden'); $('friendsBody').innerHTML = '<p class="row-note">Make an account to add friends.</p>'; }
}

// ---------------------------------------------------------------- the panel
export async function refreshPeople() {
  if (!ctx?.ME.player) return;
  try { people = await ctx.api('/api/friends'); } catch { if (!people) $('friendsBody').innerHTML = '<p class="row-note">Couldn’t load your friends. Trying again when you come back here.</p>'; return; }
  renderPeople();
}
async function change(body, done) {
  try { const r = await ctx.api('/api/friends', { method: 'POST', body: JSON.stringify(body) }); people = r; renderPeople(); if (done) ctx.toast(typeof done === 'function' ? done(r) : done, 'ok'); return true; } catch (e) { ctx.toast(e.message, 'error'); return false; }
}
const isFriend = (id) => !!people?.friends.some((f) => f.id === id);

// { friends, online }: how many I have and how many are here now; null before the list has come
export const friendsOnline = () => (people ? { friends: people.friends.length, online: people.friends.filter((f) => f.online).length } : null);
// Somebody I played with lately and could ask to be friends (not one already, nor asked); asking them
export const canAsk = (id) => !!people?.recent.some((p) => p.id === id);
export const ask = (id) => change({ ask: id }, 'Request sent');
// What a friend is doing, in a line
function doing(p) {
  if (!p.table) return p.online ? 'Online' : 'Away';
  const g = ctx.tables().find((x) => x.code === p.table), name = ctx.modes()[g?.mode]?.name;
  const sitting = g?.you || ctx.state()?.code === p.table;
  if (g?.phase === 'lobby') return sitting ? `Waiting for you at ${p.table}` : `Waiting at table ${p.table}`;
  return `${sitting ? 'In your' : 'In a'} ${name ? `${name} ` : ''}game, ${p.table}`;
}

function renderPeople() {
  const box = $('friendsBody'), v = people;
  const who = (p, line, extra, dot = null) => `<div class="friend-row line-row"><button type="button" class="friend-who" data-person="${esc(p.id)}" data-name="${esc(p.name)}" title="${esc(p.name)} (${esc(p.id)})">${avatar(p.name, { key: p.id, dot })}<span class="two"><span class="nm">${esc(p.name)}</span><small>${esc(line)}</small></span></button>${extra}</div>`;
  const html = [
    v.incoming.map((p) => who(p, 'Wants to be friends', `<button class="btn row-btn" data-act="accept" data-id="${esc(p.id)}">Accept</button><button class="icon-btn" data-act="drop" data-id="${esc(p.id)}" aria-label="Decline ${esc(p.name)}" title="Decline">${icon('x')}</button>`)),
    v.friends.map((p) => who(p, doing(p), p.table ? `<button class="btn row-btn" data-table="${esc(p.table)}">Go to table</button>` : p.online ? `<button class="btn row-btn" data-ask-to="${esc(p.id)}">Invite</button>` : '', p.online ? 'on' : 'away')),
    v.outgoing.map((p) => who(p, 'You asked to be friends', `<button class="btn row-btn" data-act="drop" data-id="${esc(p.id)}">Take back</button>`)),
  ].flat().join('');
  box.innerHTML = html || '<p class="row-note">No friends here yet. Add one by their username.</p>';
  for (const b of box.querySelectorAll('[data-act]')) b.onclick = () => change({ [b.dataset.act]: b.dataset.id }, b.dataset.act === 'accept' && 'You’re friends now');
  for (const b of box.querySelectorAll('[data-table]')) b.onclick = () => ctx.join(b.dataset.table);
  for (const b of box.querySelectorAll('[data-ask-to]')) b.onclick = () => ctx.inviteTo(b.dataset.askTo);
  for (const b of box.querySelectorAll('[data-person]')) b.onclick = () => openPlayer(b.dataset.person, b.dataset.name);
  $('friendsCount').textContent = v.incoming.length || '';
  $('friendsCount').classList.toggle('hidden', !v.incoming.length);
  ctx.onPeople?.();
}

function askFriend() {
  dialog({
    title: 'Add a friend', body: `<form id="askForm" class="people-form"><label class="field"><span>Their username</span><input class="input" id="askName" maxlength="24" autocomplete="off" autocapitalize="none" spellcheck="false" required></label>
      <p class="muted small">Yours is <b>${esc(ctx.ME.player.id)}</b>. Friends see each other’s decks, custom sets and stats, and can be invited to tables.</p></form>`,
    foot: '<button class="btn ghost" data-close>Cancel</button><button class="btn primary" type="submit" form="askForm">Send request</button>',
    onOpen: (el, close) => { el.querySelector('#askName').focus(); el.querySelector('form').onsubmit = async (e) => { e.preventDefault(); if (await change({ ask: el.querySelector('#askName').value }, (r) => (r.result === 'friends' ? 'You’re friends now' : 'Request sent'))) close(); }; },
  });
}

// ---------------------------------------------------------------- one player
export async function openPlayer(id, name, { code = null } = {}) {
  if (!ctx.ME.player || id === ctx.ME.player.id) return;
  if (!people) await refreshPeople();
  const blocked = people?.blocked.some((p) => p.id === id), asked = people?.outgoing.some((p) => p.id === id), friend = isFriend(id), f = people?.friends.find((p) => p.id === id);
  dialog({
    cls: 'player-dlg',
    body: `<div class="player-top">${avatar(name, { cls: 'lg', key: id, dot: f ? (f.online ? 'on' : 'away') : null })}<div><h2>${esc(name)}</h2><span class="muted">${esc(f ? doing(f) : blocked ? `${id}, blocked` : id)}</span></div><button class="icon-btn" data-close aria-label="Close">${icon('x')}</button></div>
      ${friend ? `${code ? '' : `<button class="btn primary" data-do="invite">Invite to a table</button>`}
      <div class="player-two"><button class="btn" data-do="decks">Their decks</button><button class="btn" data-do="stats">Their stats</button></div>` : blocked ? '' : `<button class="btn primary" data-do="ask" ${asked ? 'disabled' : ''}>${asked ? 'Request sent' : 'Add as a friend'}</button>`}
      <div class="player-acts">
        ${friend ? '<button class="btn ghost" data-do="drop">Unfriend</button>' : ''}
        <button class="btn ghost" data-do="${blocked ? 'unblock' : 'block'}">${blocked ? 'Unblock' : 'Block'}</button>
        <button class="btn ghost" data-do="report">Report</button>
      </div>`,
    onOpen: (el, close) => el.addEventListener('click', async (e) => {
      const act = e.target.closest('[data-do]')?.dataset.do;
      if (!act) return;
      close();
      if (act === 'invite') return ctx.inviteTo(id);
      if (act === 'decks') return ctx.openLibrary({ tab: 'friends', owner: id });
      if (act === 'stats') return ctx.openStats(id);
      if (act === 'report') return reportPlayer(id, name, code);
      if (act === 'block' && !(await ctx.askConfirm('You won’t be matched together, see each other’s tables or get requests from them. They aren’t told.', { title: `Block ${name}?`, ok: 'Block', danger: true }))) return;
      if (act === 'drop' && !(await ctx.askConfirm('You’ll stop seeing each other’s decks, sets and stats.', { title: `Unfriend ${name}?`, ok: 'Unfriend', danger: true }))) return;
      change({ [act]: id }, { ask: (r) => (r.result === 'friends' ? 'You’re friends now' : 'Request sent'), block: `${name} is blocked`, unblock: `${name} is unblocked`, drop: `${name} is no longer a friend` }[act]);
    }),
  });
}

export function reportPlayer(id, name, code = null) {
  dialog({
    title: `Report ${name}`,
    body: `<form id="reportForm" class="people-form"><fieldset class="report-why"><legend>What is it about?</legend>${Object.entries(REPORT_REASONS).map(([k, l]) => `<label><input type="radio" name="why" value="${k}" required> ${l}</label>`).join('')}</fieldset>
      <label class="field"><span>What happened (optional)</span><textarea class="input" id="reportNote" rows="3" maxlength="600"></textarea></label>
      <p class="muted small">The host reads it${code ? ', with the table’s last chat messages' : ''}. ${esc(name)} isn’t told who sent it.</p></form>`,
    foot: '<button class="btn ghost" data-close>Cancel</button><button class="btn danger" type="submit" form="reportForm">Send report</button>',
    onOpen: (el, close) => { el.querySelector('form').onsubmit = async (e) => {
      e.preventDefault();
      try { await ctx.api('/api/players/report', { method: 'POST', body: JSON.stringify({ player: id, reason: el.querySelector('[name=why]:checked').value, note: el.querySelector('#reportNote').value, code }) }); close(); ctx.toast('Report sent. Thank you.', 'ok'); } catch (err) { ctx.toast(err.message, 'error'); }
    }; },
  });
}

// From the table's menu, or a replay's bar: whom at this table?
export function pickPlayer(state) {
  const others = state.players.filter((p) => p.account && p.account !== ctx.ME.player?.id);
  if (others.length === 1) return openPlayer(others[0].account, others[0].name, { code: state.code });
  dialog({ title: 'Players', body: `<div class="player-acts">${others.map((p) => `<button class="btn" data-pick="${esc(p.account)}">${avatar(p.name, { cls: 'sm', key: p.account })}${esc(p.name)}</button>`).join('')}</div>`,
    onOpen: (el, close) => { for (const b of el.querySelectorAll('[data-pick]')) b.onclick = () => { close(); openPlayer(b.dataset.pick, others.find((p) => p.account === b.dataset.pick).name, { code: state.code }); }; } });
}

// ---------------------------------------------------------------- inviting friends to my table
export async function inviteFriends() {
  await refreshPeople();
  const list = people?.friends || [];
  dialog({
    title: 'Invite friends', body: list.length ? `<div class="invite-list">${list.map((p) => `<div class="friend-row"><span class="friend-who">${avatar(p.name, { cls: 'sm', key: p.id, dot: p.online ? 'on' : 'away' })}<span class="nm">${esc(p.name)}</span></span><button class="btn sm ${p.online ? 'primary' : ''}" data-invite="${esc(p.id)}">Invite</button></div>`).join('')}</div>` : '<p>You have no friends here yet. Copy the invite link and send it instead: anyone with it can join.</p>',
    foot: '<button class="btn primary" data-close>Done</button>',
    onOpen: (el) => { for (const b of el.querySelectorAll('[data-invite]')) b.onclick = () => { ctx.send({ type: 'invite', player: b.dataset.invite }); b.disabled = true; b.textContent = 'Invited'; }; },
  });
}
export function invited(m) {
  $('inviteBar')?.remove();
  const el = document.createElement('div');
  el.id = 'inviteBar'; el.className = 'invite-card'; el.setAttribute('role', 'alert');
  el.innerHTML = `<div>${avatar(m.from, { cls: 'big', key: m.fromId || m.from, dot: 'on' })}<span class="two"><b>${esc(m.from)} wants to play</b><small>${esc([m.mode, m.seated && `${m.seated} of ${m.seats} seated`].filter(Boolean).join(', '))}</small></span></div>
    <div><button class="btn primary" data-go>Sit down</button><button class="btn" data-no>Not now</button></div>`;
  el.querySelector('[data-go]').onclick = () => { el.remove(); ctx.join(m.code); };
  el.querySelector('[data-no]').onclick = () => el.remove();
  document.body.append(el);
  window.Sound?.alert?.('turn');
  setTimeout(() => el.remove(), 60000);
}

// ---------------------------------------------------------------- Find a game
const LAST = 'mtg.find';
let queued = null, ticking = null; // { mode, deck, since, waiting, wants }
// Decks a stranger can be met with: legal, run by the table alone, no custom cards.
const ready = (mode) => ctx.getDecks().filter((d) => d.legal?.[mode] && d.scripted && d.scripted.full >= d.scripted.total && !d.approval);
function findGame() {
  const s = ctx.state();
  if (s && !s.spectator && !s.practice && ['playing', 'mulligan'].includes(s.phase)) return ctx.toast('Finish your game first', 'error');
  let last = {};
  try { last = JSON.parse(localStorage.getItem(LAST) || '{}') || {}; } catch { /* first time */ }
  const modes = ctx.modes();
  let mode = modes[last.mode] ? last.mode : '1v1', deck = last.deck;
  dialog({
    title: 'Find a game', cls: 'find-dlg',
    body: `<div class="seg" role="radiogroup" aria-label="Mode">${Object.values(modes).map((m) => `<button type="button" role="radio" data-mode="${m.id}">${esc(m.name)}</button>`).join('')}</div>
      <div class="h2row"><h2>Your deck</h2><span class="spacer"></span><div class="search">${icon('search')}<input class="input" id="findSearch" placeholder="Search decks" aria-label="Search decks" spellcheck="false"></div></div>
      <div class="find-decks" id="findDeck" role="radiogroup" aria-label="Your deck"></div>
      <p id="findNote"></p>`,
    foot: '<button class="btn ghost" data-close>Cancel</button><button class="btn primary" data-go>Start looking</button>',
    onOpen: (el, close) => {
      const box = el.querySelector('#findDeck'), clock = { commander: ['three', 'three'] }, search = el.querySelector('#findSearch');
      const draw = () => {
        for (const b of el.querySelectorAll('[data-mode]')) { const on = b.dataset.mode === mode; b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on)); }
        const q = normName(search.value), all = ready(mode).sort((a, b) => !!b.mine - !!a.mine || (b.plays || 0) - (a.plays || 0));
        if (!all.some((d) => d.id === deck)) deck = all[0]?.id;
        const list = all.filter((d) => !q || normName(d.name).includes(q)).sort((a, b) => (b.id === last.deck) - (a.id === last.deck));
        const sub = (d) => (d.plays ? `Won ${d.wins || 0} of ${d.plays}` : `${d.cards} cards`);
        box.innerHTML = list.map((d) => `<button type="button" role="radio" class="find-deck${d.id === deck ? ' on' : ''}" aria-checked="${d.id === deck}" data-deck="${esc(d.id)}">${deckThumb(d)}<span class="two"><b>${esc(d.name)}</b><small>${pips(d.identity)}${sub(d)}</small></span>${d.id === deck ? icon('check') : ''}</button>`).join('') || `<p class="row-note">${q && all.length ? 'No deck has that name.' : ''}</p>`;
        el.querySelector('[data-go]').disabled = !deck;
        const [turn, more] = clock[mode] || ['two', 'two'];
        el.querySelector('#findNote').textContent = !ctx.getDecks().length ? 'Getting your decks…' : !all.length ? `No deck here is ready for ${modes[mode].name} with strangers: it must be legal, play fully by itself and have no custom cards.`
          : `${modes[mode].maxPlayers === 2 ? '' : `Starts with four players, or with ${modes[mode].minPlayers} once you’ve waited a while. `}You get ${turn} minutes a turn, and ${more} in reserve. Decks with custom cards, or cards you play by hand, are for tables with friends.`;
      };
      search.oninput = draw;
      el.addEventListener('click', (e) => {
        const b = e.target.closest('[data-mode]'), d = e.target.closest('[data-deck]');
        if (b) { mode = b.dataset.mode; box.scrollTop = 0; draw(); }
        if (d) { deck = d.dataset.deck; const at = box.scrollTop; draw(); box.scrollTop = at; box.querySelector('.on')?.focus(); }
      });
      el.querySelector('[data-go]').onclick = () => {
        last = { mode, deck };
        localStorage.setItem(LAST, JSON.stringify(last));
        ctx.send({ type: 'queue', ...last }); close();
      };
      draw();
      if (!ctx.getDecks().length) ctx.loadDecks().then(draw);
    },
  });
}
export function onQueued(m) { queued = { ...m, since: Date.now() - m.for }; drawQueue(); ticking ||= setInterval(drawQueue, 1000); }
export function offQueue() { queued = null; clearInterval(ticking); ticking = null; $('queueBar')?.remove(); }
export const requeue = () => { if (queued) ctx.send({ type: 'queue', mode: queued.mode, deck: queued.deck }); }; // the connection dropped: back in line
function drawQueue() {
  let el = $('queueBar');
  if (!el) {
    el = document.createElement('div');
    el.id = 'queueBar'; el.className = 'queue-bar'; el.setAttribute('role', 'status');
    el.innerHTML = `${SIGIL}<div class="two"><b></b><small></small></div><span class="num" aria-hidden="true"></span><button class="btn">Stop</button>`;
    el.querySelector('button').onclick = () => { ctx.send({ type: 'unqueue' }); offQueue(); };
    document.body.append(el);
  }
  const s = Math.max(0, Math.round((Date.now() - queued.since) / 1000)), deck = ctx.getDecks().find((d) => d.id === queued.deck)?.name, two = queued.wants === 2;
  const put = (sel, text) => { const e = el.querySelector(sel); if (e.textContent !== text) e.textContent = text; };
  put('b', two ? 'Looking for an opponent' : `Looking for players, ${Math.min(queued.waiting, queued.wants)} of ${queued.wants}`);
  put('small', `${ctx.modes()[queued.mode]?.name || ''}${deck ? ` with ${deck}` : ''}. Browse decks while you wait.`);
  put('.num', `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`);
}
