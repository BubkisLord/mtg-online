// People: the Friends panel in the tavern, a player's own dialog (add, block, report), inviting friends to a
// table, and "Find a game" with its queue. Server: social-api.js (/api/friends) and index.js ('queue', 'invite').
//   initPeople(ctx) ctx = { api, toast, askConfirm, send, join, ME, getDecks, modes, state, openStats }
import { esc, icon, avatar, dialog, openSettings } from './settings.js';
import { REPORT_REASONS } from './report-reasons.js';

const $ = (id) => document.getElementById(id);
let ctx, people = null;

export function initPeople(c) {
  ctx = c;
  $('friendsAdd').innerHTML = `${icon('plus')}Add`;
  $('friendsAdd').onclick = askFriend;
  $('findBtn').innerHTML = `${icon('search')}Find a game`;
  $('findBtn').onclick = findGame;
  if (!ctx.ME.player) { $('findBtn').classList.add('hidden'); $('friendsAdd').classList.add('hidden'); $('friendsBody').innerHTML = `<div class="empty">${icon('users')}<span>Make an account to add friends.</span></div>`; }
}

// ---------------------------------------------------------------- the panel
export async function refreshPeople() {
  if (!ctx?.ME.player) return;
  try { people = await ctx.api('/api/friends'); } catch { if (!people) $('friendsBody').innerHTML = '<div class="empty"><span>Couldn’t load your friends.</span></div>'; return; }
  renderPeople();
}
async function change(body, done) {
  try { const r = await ctx.api('/api/friends', { method: 'POST', body: JSON.stringify(body) }); people = r; renderPeople(); if (done) ctx.toast(typeof done === 'function' ? done(r) : done, 'ok'); return true; } catch (e) { ctx.toast(e.message, 'error'); return false; }
}
const isFriend = (id) => !!people?.friends.some((f) => f.id === id);

function renderPeople() {
  const box = $('friendsBody'), v = people;
  const who = (p, extra, dot = null) => `<div class="friend-row"><button type="button" class="friend-who" data-person="${esc(p.id)}" data-name="${esc(p.name)}" title="${esc(p.name)} (${esc(p.id)})">${avatar(p.name, { cls: 'sm', key: p.id, dot })}<span class="nm">${esc(p.name)}</span></button>${extra}</div>`;
  const group = (title, rows) => (rows.length ? `<h3>${title}</h3>${rows.join('')}` : '');
  const html = [
    group('Wants to be friends', v.incoming.map((p) => who(p, `<button class="btn sm primary" data-act="accept" data-id="${esc(p.id)}">Accept</button><button class="btn sm ghost" data-act="drop" data-id="${esc(p.id)}">Decline</button>`))),
    v.friends.map((p) => who(p, p.table ? `<button class="btn sm primary" data-table="${esc(p.table)}">Go to table</button>` : `<span class="muted small">${p.online ? 'Online' : 'Away'}</span>`, p.online ? 'on' : 'away')).join(''),
    group('Asked', v.outgoing.map((p) => who(p, `<button class="btn sm ghost" data-act="drop" data-id="${esc(p.id)}">Take back</button>`))),
    group('Played with recently', v.recent.map((p) => who(p, `<button class="btn sm ghost" data-act="ask" data-id="${esc(p.id)}">Add</button>`))),
  ].join('');
  box.innerHTML = html || `<div class="empty">${icon('users')}<span>No friends here yet.<br>Add one by their username.</span></div>`;
  for (const b of box.querySelectorAll('[data-act]')) b.onclick = () => change({ [b.dataset.act]: b.dataset.id }, { accept: 'You’re friends now', ask: 'Request sent' }[b.dataset.act]);
  for (const b of box.querySelectorAll('[data-table]')) b.onclick = () => ctx.join(b.dataset.table);
  for (const b of box.querySelectorAll('[data-person]')) b.onclick = () => openPlayer(b.dataset.person, b.dataset.name);
  $('friendsCount').textContent = v.incoming.length || '';
  $('friendsCount').classList.toggle('hidden', !v.incoming.length);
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
  const blocked = people?.blocked.some((p) => p.id === id), asked = people?.outgoing.some((p) => p.id === id), friend = isFriend(id);
  dialog({
    title: name, cls: 'player-dlg',
    body: `<div class="player-top">${avatar(name, { cls: 'lg', key: id })}<div><b>${esc(name)}</b><div class="muted">${esc(id)}${friend ? ' · friend' : blocked ? ' · blocked' : ''}</div></div></div>
      <div class="player-acts">
        ${friend ? `<button class="btn" data-do="stats">${icon('seal')}Stats</button><button class="btn ghost" data-do="drop">Unfriend</button>` : blocked ? '' : `<button class="btn primary" data-do="ask" ${asked ? 'disabled' : ''}>${icon('plus')}${asked ? 'Request sent' : 'Add friend'}</button>`}
        <button class="btn ghost" data-do="${blocked ? 'unblock' : 'block'}">${blocked ? 'Unblock' : 'Block'}</button>
        <button class="btn ghost danger" data-do="report">${icon('alert')}Report</button>
      </div>`,
    onOpen: (el, close) => el.addEventListener('click', async (e) => {
      const act = e.target.closest('[data-do]')?.dataset.do;
      if (!act) return;
      close();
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
    foot: '<button class="btn ghost" data-close>Cancel</button><button class="btn danger solid" type="submit" form="reportForm">Send report</button>',
    onOpen: (el, close) => { el.querySelector('form').onsubmit = async (e) => {
      e.preventDefault();
      try { await ctx.api('/api/players/report', { method: 'POST', body: JSON.stringify({ player: id, reason: el.querySelector('[name=why]:checked').value, note: el.querySelector('#reportNote').value, code }) }); close(); ctx.toast('Report sent. Thank you.', 'ok'); } catch (err) { ctx.toast(err.message, 'error'); }
    }; },
  });
}

// From the table's menu: whom at this table?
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
  el.id = 'inviteBar'; el.className = 'float-bar invite-bar'; el.setAttribute('role', 'alert');
  el.innerHTML = `<span><b>${esc(m.from)}</b> invites you to a ${esc(m.mode)} table</span><button class="btn sm primary" data-go>Join</button><button class="icon-btn" data-no aria-label="Not now">${icon('x')}</button>`;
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
  let mode = modes[last.mode] ? last.mode : '1v1';
  dialog({
    title: 'Find a game', cls: 'find-dlg',
    body: `<div class="seg" role="radiogroup" aria-label="Mode">${Object.values(modes).map((m) => `<button type="button" role="radio" data-mode="${m.id}">${esc(m.name)}</button>`).join('')}</div>
      <label class="field"><span>Your deck</span><select class="input" id="findDeck"></select></label>
      <p class="muted small" id="findNote"></p>`,
    foot: '<button class="btn ghost" data-close>Cancel</button><button class="btn primary" data-go>Find a game</button>',
    onOpen: (el, close) => {
      const draw = () => {
        for (const b of el.querySelectorAll('[data-mode]')) { const on = b.dataset.mode === mode; b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on)); }
        const list = ready(mode), groups = [['Your decks', list.filter((d) => d.mine)], ['Library', list.filter((d) => !d.mine)]].filter(([, l]) => l.length);
        el.querySelector('#findDeck').innerHTML = groups.map(([g, l]) => `<optgroup label="${g}">${l.map((d) => `<option value="${esc(d.id)}"${d.id === last.deck ? ' selected' : ''}>${esc(d.name)}</option>`).join('')}</optgroup>`).join('');
        el.querySelector('[data-go]').disabled = !list.length;
        el.querySelector('#findNote').textContent = !list.length ? `No deck here is ready for ${modes[mode].name} with strangers: it must be legal, fully automated and without custom cards.`
          : modes[mode].maxPlayers === 2 ? 'You play whoever else is waiting. There is a turn clock: 2 minutes for your turn, and 2 in reserve. Decks with custom cards, or cards played by hand, are for tables with friends.' : `Starts with four players, or with ${modes[mode].minPlayers} once you’ve waited a while. There is a turn clock: ${mode === 'commander' ? 3 : 2} minutes for your turn, and as much again in reserve. Decks with custom cards, or cards played by hand, are for tables with friends.`;
      };
      el.addEventListener('click', (e) => { const b = e.target.closest('[data-mode]'); if (b) { mode = b.dataset.mode; draw(); } });
      el.querySelector('[data-go]').onclick = () => {
        last = { mode, deck: el.querySelector('#findDeck').value };
        localStorage.setItem(LAST, JSON.stringify(last));
        ctx.send({ type: 'queue', ...last }); close();
      };
      draw();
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
    el.id = 'queueBar'; el.className = 'float-bar'; el.setAttribute('role', 'status');
    el.innerHTML = `<span class="spin"></span><span data-t></span><button class="btn sm ghost">Cancel</button>`;
    el.querySelector('button').onclick = () => { ctx.send({ type: 'unqueue' }); offQueue(); };
    document.body.append(el);
  }
  const s = Math.max(0, Math.round((Date.now() - queued.since) / 1000));
  el.querySelector('[data-t]').textContent = `Finding a ${ctx.modes()[queued.mode]?.name || ''} game · ${Math.min(queued.waiting, queued.wants)} of ${queued.wants} players · ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

// ---------------------------------------------------------------- a nudge to save a recovery code (once)
export function recoveryNudge() {
  const box = $('recoveryNudge');
  let off = false;
  try { off = !!localStorage.getItem(`mtg.recovery.${ctx.ME.player?.id}`); } catch { /* blocked */ }
  if (!ctx.ME.player || ctx.ME.hasRecovery || off) { box.innerHTML = ''; return; }
  box.innerHTML = `<div class="learn-nudge">${icon('lock')}<span><b>Save a recovery code</b> in case you forget your password.</span><span class="spacer"></span><button class="btn sm" data-get>Get one</button><button class="btn ghost sm" data-later>Not now</button></div>`;
  const done = () => { try { localStorage.setItem(`mtg.recovery.${ctx.ME.player.id}`, '1'); } catch { /* blocked */ } box.innerHTML = ''; };
  box.querySelector('[data-later]').onclick = done;
  box.querySelector('[data-get]').onclick = () => { done(); openSettings({ tab: 'account' }); };
}
