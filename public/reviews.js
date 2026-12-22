// Reviews (DESIGN.md "Custom cards and approval"): decks with custom cards, waiting for everyone's yes. Server: approvals.js.
//   initReviews(ctx)      ctx: { api, toast, askConfirm, show, ME, openBuilder, refreshDecks }
//   openReviews(deckId?)  shows #reviews, on one deck
//   reviewsChanged()      something was sent or answered: the main screen's count, and this screen if it is open
import { esc, icon, avatar, pips } from './settings.js';
import { renderCard, symbolsHTML } from './card-frame.js';

const plural = (n, what) => `${n} ${what}${n === 1 ? '' : 's'}`;
const $ = (id) => document.getElementById(id);
export const APPROVAL = { draft: ['Draft', ''], 'in-review': ['In review', 'brass'], changes: ['Changes asked for', 'warn'], approved: ['Approved', 'ok'] };
// a power hint, the real card it names opening on a right-click (server/cards/power-hints.js)
export const hintText = (h) => h.cards.reduce((t, c) => t.replace(esc(c.name), `<span class="hint-card" data-card-ref="${esc(c.id)}">${esc(c.name)}</span>`), esc(h.text));
export const approvalTag = (a) => (a ? `<span class="tag ${APPROVAL[a.status][1]}">${APPROVAL[a.status][0]}${a.status === 'in-review' && a.of ? ` ${a.done}/${a.of}` : ''}</span>` : '');
const FIELD = { name: 'Name', cost: 'Cost', type: 'Type', text: 'Text', pt: 'Power / toughness', loyalty: 'Loyalty', defense: 'Defence', colors: 'Colours' };

let ctx = null, ready = false, count = null, toastFor = false;
const R = { list: [], id: null, data: null, seq: 0, draft: '' };
export function initReviews(c) { ctx = c; reviewsChanged(); }

const realName = (id) => (id === ctx.ME.player?.id ? ctx.ME.player.name : ctx.ME.players?.find((p) => p.id === id)?.name || id);
const nameOf = (id) => (id === ctx.ME.player?.id ? 'You' : realName(id));
const isOpen = () => !$('reviews').classList.contains('hidden');
const when = (at) => new Date(at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });

async function loadList() {
  if (!ctx.ME.player) return;
  const r = await ctx.api('/api/reviews');
  R.list = r.decks;
  if (count != null && r.waiting > count && toastFor) ctx.toast('A deck is waiting for your approval');
  count = r.waiting; toastFor = true;
  const b = $('reviewsCount');
  if (b) { b.textContent = count; b.classList.toggle('hidden', !count); b.setAttribute('aria-label', `${count} waiting`); }
}
let later = null;
export function reviewsChanged(only = null) {
  if (only) { if (isOpen() && R.id === only) openDeck(only, true); return; } // its sim report moved on // several answers in a row are one look
  clearTimeout(later);
  later = setTimeout(async () => {
    try { await loadList(); if (isOpen()) { drawList(); if (R.id) await openDeck(R.id, true); } } catch (e) { console.warn('reviews:', e.message); }
  }, 150);
}

export async function openReviews(id = null) {
  if (!ctx.ME.player) return ctx.toast('Log in as a player to review decks', 'error');
  if (!ready) build();
  R.data = null; R.seq++;
  $('reviews').querySelector('.rv-deck').replaceChildren(); // the last visit's buttons are for the deck as it was
  ctx.show('reviews');
  try {
    await loadList();
    const pick = id || (R.list.some((d) => d.id === R.id) ? R.id : null) || (R.list.find((d) => d.approval.waiting) || R.list[0])?.id || null;
    if (R.id !== pick) R.id = null;
    drawList();
    if (pick) await openDeck(pick); else drawDeck();
  } catch (e) { ctx.toast(e.message, 'error'); }
}

function build() {
  ready = true;
  $('reviews').innerHTML = `<header class="appbar"><button class="btn ghost back" id="rBack">${icon('back')}Tavern</button><div class="appbar-title"><h1>Reviews</h1></div></header>
    <div class="rv-body"><aside class="panel rv-list" aria-label="Decks"></aside><main class="panel rv-deck" aria-label="The deck"></main></div>`;
  $('rBack').onclick = () => ctx.show('lobby');
}

function drawList() {
  const box = $('reviews').querySelector('.rv-list');
  $('reviews').querySelector('.rv-body').classList.toggle('none', !R.list.length);
  const groups = [['Waiting for you', (d) => d.approval.waiting], ['Your decks', (d) => d.mine], ['Other decks', (d) => !d.mine && !d.approval.waiting]];
  box.innerHTML = groups.map(([label, test]) => {
    const l = R.list.filter(test);
    return l.length ? `<h2>${label}</h2>${l.map((d) => `<button type="button" class="rv-row${d.id === R.id ? ' on' : ''}" data-id="${esc(d.id)}"${d.id === R.id ? ' aria-current="true"' : ''}>
      <span class="nm">${esc(d.name)}</span>${approvalTag(d.approval)}<span class="sub">${d.mine ? '' : `${esc(nameOf(d.owner))} · `}${plural(d.custom, 'custom card')}</span></button>`).join('')}` : '';
  }).join('');
  for (const b of box.querySelectorAll('.rv-row')) b.onclick = () => openDeck(b.dataset.id);
}

async function openDeck(id, quiet = false) {
  const n = ++R.seq;
  if (R.id !== id) { R.id = id; R.draft = ''; }
  drawList();
  try {
    const data = await ctx.api(`/api/reviews/${encodeURIComponent(id)}`);
    if (n !== R.seq) return;
    R.data = data; drawDeck(quiet);
  } catch (e) { if (n === R.seq) { R.data = null; drawDeck(); if (!quiet) ctx.toast(e.message, 'error'); } }
}

const cardName = (ref) => R.data.cards[ref]?.name || ref;
const comment = (c, { card = false } = {}) => `<li>${avatar(realName(c.by), { cls: 'sm', key: c.by })}<div><b>${esc(nameOf(c.by))}</b>${c.verdict ? `<span class="rv-said ${c.verdict}">${c.verdict === 'approve' ? 'approved' : 'asked for changes'}</span>` : ''}
  <span class="muted small">${when(c.at)}${c.version !== R.data.deck.version ? ` · version ${c.version}` : ''}</span><p>${card && c.card ? `<b>${esc(cardName(c.card))}:</b> ` : ''}${esc(c.text)}</p></div></li>`;
const show = (f, v) => (v == null || v === '' ? '<i>nothing</i>' : f === 'pt' ? esc(v.join('/')) : f === 'colors' ? esc(v.join(' ') || 'none') : symbolsHTML(String(v)));

const hintsHTML = (l) => (l?.length ? `<ul class="rv-hints">${l.map((h) => `<li class="${h.level}">${hintText(h)}</li>`).join('')}</ul>` : '');
const pct = (x) => `${Math.round(x * 100)}%`;
function simHTML({ no, running, failed }, r) {
  const again = `<button type="button" class="btn sm" id="rSim">${icon('play')}${failed ? 'Try again' : 'Play the games'}</button>`;
  const body = running ? `<p>Playing: ${running.done} of ${running.of} games…</p><div class="rv-bar"><i style="width:${(running.done / running.of) * 100}%"></i></div>`
    : r.sim ? `<table><tbody>${r.sim.against.map((a) => `<tr><th scope="row">${esc(a.name)}</th><td class="rv-bar"><i style="width:${(a.winRate || 0) * 100}%"></i></td><td class="num">${a.winRate == null ? '–' : `<b>${pct(a.winRate)}</b>`}</td><td class="muted">${a.interval ? `likely ${pct(a.interval[0])} to ${pct(a.interval[1])}` : ''}${a.unfinished ? ` · ${a.unfinished} not finished` : ''}</td></tr>`).join('')}</tbody></table><p class="muted small">How often it won, over ${r.sim.games} games between bots.</p>`
      : no ? `<p class="muted">${esc(no)}</p>` : `<p class="muted">${failed ? 'The games couldn’t be played.' : 'Bots play it 200 times against the three baseline decks. It takes a few minutes.'}</p>${r.mine || r.canReview ? again : ''}`;
  return `<h3>Sim report</h3><section class="rv-sim">${body}</section>`;
}

function sinceHTML(s) {
  if (!s) return '';
  const moved = (l, where) => l.map((x) => `<li>${x.to > x.from ? `<b class="up">+${x.to - x.from}</b>` : `<b class="down">−${x.from - x.to}</b>`} ${esc(cardName(x.card))}${where}</li>`).join('');
  const body = `${s.cards.map((c) => `<li><b>${esc(cardName(c.card))}</b>${c.fields.map((f) => `<div class="rv-diff"><span class="muted">${FIELD[f.field]}</span><del>${show(f.field, f.from)}</del><ins>${show(f.field, f.to)}</ins></div>`).join('')}</li>`).join('')}
    ${s.words.map((w) => `<li><b>${esc(w.word)}</b><div class="rv-diff"><span class="muted">Keyword</span><del>${show('text', w.from)}</del><ins>${show('text', w.to)}</ins></div></li>`).join('')}${moved(s.main, '')}${moved(s.side, ' (sideboard)')}`;
  return `<section class="rv-since"><h3>Changed since you ${s.verdict === 'approve' ? 'approved it' : 'asked for changes'}</h3>${body.trim() ? `<ul>${body}</ul>` : '<p class="muted">Only looks or notes: nothing that plays differently.</p>'}</section>`;
}

function drawDeck(keep = false) {
  const box = $('reviews').querySelector('.rv-deck'), top = keep ? box.querySelector('.rv-scroll')?.scrollTop : 0;
  if (!R.data) {
    box.innerHTML = R.list.length ? '<div class="empty"><p>Pick a deck.</p></div>' : `<div class="empty rv-none">${icon('seal')}<h2>Nothing to review</h2><p>A deck with custom cards needs everyone’s approval before a normal game. Put custom cards in a deck and it shows up here, ready to send.</p></div>`;
    return;
  }
  const { deck: d, review: r, cards } = R.data, said = document.activeElement?.id === 'rText';
  const all = [...(d.commander ? [{ card: d.commander, qty: 1 }] : []), ...(d.partner ? [{ card: d.partner, qty: 1 }] : []), ...d.main];
  const custom = [...new Set([...all, ...d.sideboard].map((e) => e.card).filter((x) => x.includes('/')))];
  const qty = (ref, l) => l.reduce((n, e) => n + (e.card === ref ? e.qty : 0), 0);
  const mv = (e) => (/\bLand\b/.test(cards[e.card]?.type || '') ? 99 : cards[e.card]?.mv ?? 98);
  const list = (l) => l.filter((e) => !e.card.includes('/')).sort((a, b) => mv(a) - mv(b) || cardName(a.card).localeCompare(cardName(b.card))).map((e) => `<li data-card-ref="${esc(e.card)}"><b class="num">${e.qty}</b><span>${esc(cardName(e.card))}</span><span class="cost">${symbolsHTML(cards[e.card]?.cost || '')}</span></li>`).join('');
  const general = r.comments.filter((c) => !c.card || !custom.includes(c.card)), mineSaid = r.reviewers.find((x) => x.id === ctx.ME.player.id);
  const state = r.status === 'draft' ? (r.sent ? 'It has changed since you sent it. Send this version when it’s ready.' : 'Only you can see it. Send it when it’s ready.')
    : r.status === 'approved' ? 'Everyone has approved it: any table takes it.' : r.status === 'changes' ? (r.mine ? 'Edit the deck or its cards: it goes round again.' : '') : '';
  box.innerHTML = `<div class="rv-scroll">
    <header class="rv-head"><div><h2>${esc(d.name)}</h2><div class="facts">${pips(d.identity)}<span>${r.mine ? 'Yours' : esc(nameOf(d.owner))}</span><span>·</span><span>Version ${d.version}</span><span>·</span><span>${d.cards} cards</span></div></div>
      <span class="spacer"></span>${approvalTag({ ...r, done: r.reviewers.filter((x) => x.verdict).length, of: r.reviewers.length })}</header>
    ${r.reviewers.length ? `<ul class="rv-who">${r.reviewers.map((x) => `<li>${avatar(realName(x.id), { cls: 'sm', key: x.id })}<span>${esc(nameOf(x.id))}</span><span class="rv-said ${x.verdict || ''}">${x.verdict === 'approve' ? `${icon('check')}approved` : x.verdict === 'changes' ? 'asked for changes' : x.before ? 'to look again' : 'hasn’t answered'}</span></li>`).join('')}</ul>` : ''}
    ${state ? `<p class="rv-state">${state}</p>` : ''}
    ${sinceHTML(r.since)}
    <h3>Custom cards</h3>
    <div class="rv-cards">${custom.map((ref) => `<div class="rv-card" data-ref="${esc(ref)}"><div class="rv-face"></div><div class="rv-n">${[qty(ref, all) && `${qty(ref, all)} in the deck`, qty(ref, d.sideboard) && `${qty(ref, d.sideboard)} in the sideboard`].filter(Boolean).join(', ')}</div>${hintsHTML(R.data.hints[ref])}
      <ul class="rv-talk">${r.comments.filter((c) => c.card === ref).map((c) => comment(c)).join('')}</ul>${r.status === 'draft' ? '' : `<button type="button" class="btn ghost sm" data-say="${esc(ref)}">${icon('edit')}Comment</button>`}</div>`).join('')}</div>
    ${simHTML(R.data.sim, r)}
    <h3>The rest</h3><ul class="rv-rest">${list(all) || '<li class="muted">Nothing else.</li>'}</ul>
    ${list(d.sideboard) ? `<h3>Sideboard</h3><ul class="rv-rest">${list(d.sideboard)}</ul>` : ''}
    ${general.length ? `<h3>Comments</h3><ul class="rv-talk">${general.map((c) => comment(c, { card: true })).join('')}</ul>` : ''}
    </div>
    <footer class="rv-foot">${r.status !== 'draft' ? `<textarea class="input" id="rText" rows="1" maxlength="600" placeholder="${r.canReview ? 'What would you change? (needed only to ask for changes)' : 'Say something about this deck'}" aria-label="Comment">${esc(R.draft)}</textarea>
        <button class="btn ghost" id="rSay">Comment</button>` : '<span class="spacer"></span>'}
      ${r.canReview ? `<button class="btn" id="rChanges">Ask for changes</button><button class="btn primary" id="rYes"${mineSaid?.verdict === 'approve' ? ' disabled' : ''}>${icon('check')}${mineSaid?.verdict === 'approve' ? 'Approved' : 'Approve'}</button>` : ''}
      ${r.mine ? `<button class="btn" id="rEdit">${icon('hammer')}Open the deck</button>${r.status === 'draft' ? `<button class="btn primary" id="rSend">${icon('seal')}Send for review</button>` : '<button class="btn ghost" id="rBackOut">Take it back</button>'}` : ''}</footer>`;
  for (const el of box.querySelectorAll('.rv-card')) { const c = cards[el.dataset.ref]; el.querySelector('.rv-face').append(c ? renderCard(c, { size: 'preview', status: c.status }) : Object.assign(document.createElement('div'), { className: 'empty', textContent: `${el.dataset.ref} is missing` })); }
  if (top) box.querySelector('.rv-scroll').scrollTop = top;
  const text = $('rText');
  if (text) { text.oninput = () => { R.draft = text.value; }; if (said) { text.focus(); text.selectionStart = text.selectionEnd = text.value.length; } }
  const on = (id, fn) => { if ($(id)) $(id).onclick = fn; };
  on('rSay', () => { if (!text.value.trim()) return text.focus(); answer({ text: text.value }); });
  on('rYes', () => answer({ verdict: 'approve', stamp: r.stamp, text: text.value }, `${d.name} approved`));
  on('rChanges', () => { if (!text.value.trim() && !r.comments.some((c) => c.by === ctx.ME.player.id && c.stamp === r.stamp)) { ctx.toast('Say what you’d change first', 'error'); return text.focus(); } answer({ verdict: 'changes', stamp: r.stamp, text: text.value }, 'Sent back with your comments'); });
  on('rSim', () => answer({ sim: true }, null, true));
  on('rEdit', () => ctx.openBuilder(d.id));
  on('rSend', () => answer({ submit: true }, r.reviewers.length || (ctx.ME.players?.length || 0) > 1 ? 'Sent: the others can review it now' : 'Approved: there’s nobody else to ask'));
  on('rBackOut', async () => { if (await ctx.askConfirm('The others can’t see it until you send it again. Their comments stay.', { title: 'Take this deck back?', ok: 'Take it back' })) answer(null); });
  for (const b of box.querySelectorAll('[data-say]')) b.onclick = () => sayOn(b);
}
// a comment on one card, written under it
function sayOn(b) {
  const at = b.parentElement, form = document.createElement('form');
  form.className = 'rv-say';
  form.innerHTML = `<textarea class="input" rows="2" maxlength="600" aria-label="Comment on ${esc(cardName(b.dataset.say))}"></textarea><div><button type="button" class="btn ghost sm">Cancel</button><button class="btn sm">Add</button></div>`;
  b.replaceWith(form);
  const t = form.querySelector('textarea');
  t.focus();
  t.onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); form.requestSubmit(); } };
  form.querySelector('[type=button]').onclick = () => form.replaceWith(b);
  form.onsubmit = (e) => { e.preventDefault(); if (t.value.trim()) answer({ text: t.value, card: at.dataset.ref }, null, true); };
}
async function answer(body, done = null, keepDraft = false) {
  const n = ++R.seq, id = R.id;
  try {
    const data = await ctx.api(`/api/reviews/${encodeURIComponent(id)}`, body ? { method: 'POST', body: JSON.stringify(body) } : { method: 'DELETE' });
    if (done) ctx.toast(done);
    ctx.refreshDecks?.();
    if (n !== R.seq) return;
    if (!keepDraft) R.draft = '';
    R.data = data; await loadList(); drawList(); drawDeck(true);
  } catch (e) { ctx.toast(e.message, 'error'); if (/changed while/.test(e.message)) openDeck(id, true); }
}
