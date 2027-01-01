// Reviews (DESIGN.md "Custom cards and approval"): decks with custom cards, waiting for everyone's yes. Server: approvals.js.
//   initReviews(ctx)      ctx: { api, toast, askConfirm, show, ME, openBuilder, openEditor, refreshDecks }
//   openReviews(deckId?)  shows #reviews, on one deck
//   reviewsChanged()      something was sent or answered: the count on Workshop, and this screen if it is open
//   reviewsWaiting()      how many decks wait for this player's answer
//   workTabs(at)          the Workshop's two halves, 'editor' and 'reviews', as buttons [data-work]
import { esc, icon, avatar, pips } from './settings.js';
import { renderCard, symbolsHTML } from './card-frame.js';
import { deckThumb } from './decks.js';

const plural = (n, what) => `${n} ${what}${n === 1 ? '' : 's'}`;
const $ = (id) => document.getElementById(id);
export const APPROVAL = { draft: ['Draft', ''], 'in-review': ['In review', 'brass'], changes: ['Changes asked for', 'warn'], approved: ['Approved', 'ok'] };
// a power hint, the real card it names opening on a right-click (server/cards/power-hints.js)
export const hintText = (h) => h.cards.reduce((t, c) => t.replace(esc(c.name), `<span class="hint-card" data-card-ref="${esc(c.id)}">${esc(c.name)}</span>`), esc(h.text));
export const approvalTag = (a) => (a ? `<span class="tag ${APPROVAL[a.status][1]}">${APPROVAL[a.status][0]}${a.status === 'in-review' && a.of ? ` ${a.done}/${a.of}` : ''}</span>` : '');
const FIELD = { name: 'Name', cost: 'Cost', type: 'Type', text: 'Rules', pt: 'Power', loyalty: 'Loyalty', defense: 'Defence', colors: 'Colours' };

let ctx = null, ready = false, count = null, toastFor = false;
const R = { list: [], id: null, data: null, seq: 0, draft: '', card: null }; // card: the custom card being looked at
export function initReviews(c) { ctx = c; reviewsChanged(); }

const realName = (id) => (id === ctx.ME.player?.id ? ctx.ME.player.name : ctx.ME.players?.find((p) => p.id === id)?.name || R.data?.names?.[id] || id);
const nameOf = (id) => (id === ctx.ME.player?.id ? 'You' : realName(id));
export const reviewsWaiting = () => count || 0;
export const workTabs = (at) => `<div class="seg wk-tabs" role="group" aria-label="Workshop">${[['editor', 'Card editor'], ['reviews', 'Reviews']].map(([id, l]) => `<button type="button" data-work="${id}" class="${id === at ? 'on' : ''}"${id === at ? ' aria-current="page"' : ''}>${l}${id === 'reviews' ? `<span class="count${count ? '' : ' hidden'}" data-waiting>${count || ''}</span>` : ''}</button>`).join('')}</div>`;
const isOpen = () => !$('reviews').classList.contains('hidden');
const when = (at) => new Date(at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });

async function loadList() {
  if (!ctx.ME.player) return;
  const r = await ctx.api('/api/reviews');
  R.list = r.decks;
  if (count != null && r.waiting > count && toastFor) ctx.toast('A deck is waiting for your approval');
  count = r.waiting; toastFor = true;
  const b = $('reviewsCount');
  for (const x of [b, ...document.querySelectorAll('[data-waiting]')]) if (x) { x.textContent = count; x.classList.toggle('hidden', !count); x.setAttribute('aria-label', `${count} waiting`); }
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
  for (const x of ['.rv-deck', '.rv-side']) $('reviews').querySelector(x).replaceChildren(); // the last visit's buttons are for the deck as it was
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
  $('reviews').innerHTML = `<aside class="wk-side" aria-label="Decks">${workTabs('reviews')}<div class="rv-list"></div></aside>
    <main class="rv-deck" aria-label="The deck"></main><aside class="rv-side" aria-label="Your answer"></aside>`;
  $('reviews').querySelector('[data-work=editor]').onclick = () => ctx.openEditor();
}

const answers = (a) => (a.status === 'draft' ? 'not sent yet' : a.status === 'approved' ? 'approved' : a.status === 'changes' ? 'changes asked for' : `${a.done} of ${a.of} answered`);
function drawList() {
  const box = $('reviews').querySelector('.rv-list');
  $('reviews').classList.toggle('none', !R.list.length);
  const groups = [['Waiting for you', (d) => d.approval.waiting], ['Yours', (d) => d.mine], ['Answered', (d) => !d.mine && !d.approval.waiting]];
  box.innerHTML = groups.map(([label, test]) => {
    const l = R.list.filter(test);
    return l.length ? `<h2>${label}</h2>${l.map((d) => `<button type="button" class="ed-row rv-row${d.id === R.id ? ' on' : ''}" data-id="${esc(d.id)}"${d.id === R.id ? ' aria-current="true"' : ''}>
      ${deckThumb(d, 'ed-thumb')}<span class="ed-rowtext"><span class="nm">${esc(d.name)}</span><span class="sub">${esc(nameOf(d.owner))}, ${d.mine ? answers(d.approval) : plural(d.custom, 'custom card')}</span></span></button>`).join('')}` : '';
  }).join('');
  for (const b of box.querySelectorAll('.rv-row')) b.onclick = () => openDeck(b.dataset.id);
}

async function openDeck(id, quiet = false) {
  const n = ++R.seq;
  if (R.id !== id) { R.id = id; R.draft = ''; R.card = null; }
  drawList();
  try {
    const data = await ctx.api(`/api/reviews/${encodeURIComponent(id)}`);
    if (n !== R.seq) return;
    R.data = data; drawDeck(quiet);
  } catch (e) { if (n === R.seq) { R.data = null; drawDeck(); if (!quiet) ctx.toast(e.message, 'error'); } }
}

const cardName = (ref) => R.data.cards[ref]?.name || ref;
const verdictSaid = { approve: 'approved it', changes: 'asked for changes' };
// what somebody said: on a card, or about the whole deck
const comment = (c, { card = false } = {}) => `<li>${avatar(realName(c.by), { cls: 'sm', key: c.by })}<div><b>${esc(nameOf(c.by))}${c.verdict ? ` ${verdictSaid[c.verdict]}` : ''}</b>
  <span class="muted">${when(c.at)}${c.version !== R.data.deck.version ? `, version ${c.version}` : ''}</span><p>${card && c.card ? `${esc(cardName(c.card))}: ` : ''}${esc(c.text)}</p></div></li>`;
const show = (f, v) => (v == null || v === '' ? '<i>nothing</i>' : f === 'pt' ? esc(v.join('/')) : f === 'colors' ? esc(v.join(' ') || 'none') : symbolsHTML(String(v)));
// rules text, old and new in one: the words that went struck through, the new ones in green
export function wordDiff(from, to) {
  const a = String(from || '').split(/(\s+)/), b = String(to || '').split(/(\s+)/);
  if (a.length * b.length > 250000) return [['del', from], ['ins', to]];
  const L = Array.from({ length: a.length + 1 }, () => new Uint16Array(b.length + 1));
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) L[i][j] = a[i] === b[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const out = [], put = (k, t) => { const last = out.at(-1); if (last?.[0] === k) last[1] += t; else if (t) out.push([k, t]); };
  let i = 0, j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) { put('same', a[i]); i++; j++; }
    else if (j >= b.length || (i < a.length && L[i + 1][j] >= L[i][j + 1])) put('del', a[i++]);
    else put('ins', b[j++]);
  }
  // a lone space between two changed words belongs to the change: "one two" → "three four" is one swap, not two
  const swaps = [];
  for (let k = 0; k < out.length; k++) {
    const [kind, t] = out[k];
    if (kind === 'same') { swaps.push([kind, t]); continue; }
    let del = '', ins = '';
    for (; k < out.length && (out[k][0] !== 'same' || (/^\s+$/.test(out[k][1]) && k + 1 < out.length)); k++) { if (out[k][0] !== 'ins') del += out[k][1]; if (out[k][0] !== 'del') ins += out[k][1]; }
    k--;
    if (del) swaps.push(['del', del]); if (ins) swaps.push(['ins', ins]);
  }
  return swaps;
}
const textDiff = (from, to) => wordDiff(from, to).map(([k, t]) => (k === 'same' ? symbolsHTML(t) : `<${k}>${symbolsHTML(t)}</${k}>`)).join(' ').replace(/ +/g, ' ');
const diffRow = (f) => `<div class="rv-diff"><span>${FIELD[f.field] || f.field}</span><span>${f.field === 'text' && f.from && f.to ? textDiff(f.from, f.to) : `<del>${show(f.field, f.from)}</del>${icon('right')}<ins>${show(f.field, f.to)}</ins>`}</span></div>`;

const hintsHTML = (l) => (l?.length ? `<ul class="rv-hints">${l.map((h) => `<li class="${h.level}">${hintText(h)}</li>`).join('')}</ul>` : '');
const pct = (x) => `${Math.round(x * 100)}%`;
function simHTML({ no, running, failed }, r) {
  const again = `<button type="button" class="btn" id="rSim">${icon('play')}${failed ? 'Try again' : 'Let the bots play it'}</button>`;
  const head = '<h2>Is it fair?</h2>', bar = (x, cls = '') => `<div class="rv-bar ${cls}"><i style="width:${Math.min(100, x * 100)}%"></i></div>`;
  if (running) return `${head}<div class="rv-sim"><p>Bots are playing it: ${running.done} of ${running.of} games</p>${bar(running.done / running.of, 'busy')}</div>`;
  if (r.sim) {
    const l = r.sim.against, wins = l.reduce((n, a) => n + a.wins, 0), all = l.reduce((n, a) => n + a.wins + a.losses + a.draws, 0), rate = all ? wins / all : 0;
    return `${head}<div class="rv-sim"><div class="rv-rate"><b>${pct(rate)}</b><span>of ${all} games won when bots played it</span></div>${bar(rate, rate > 0.6 ? 'high' : '')}<p class="muted">Around half is fair. Over 60% is worth a talk.</p>
      <ul>${l.map((a) => `<li title="${a.interval ? `Likely between ${pct(a.interval[0])} and ${pct(a.interval[1])}` : ''}${a.unfinished ? `, ${a.unfinished} not finished` : ''}"><span>${esc(a.name)}</span><b>${a.winRate == null ? 'No games' : pct(a.winRate)}</b></li>`).join('')}</ul></div>`;
  }
  return `${head}<div class="rv-sim">${no ? `<p>${esc(no)}</p>` : `<p>${failed ? 'The games couldn’t be played.' : 'Bots can play it 200 times against the three baseline decks. It takes a few minutes.'}</p>${r.mine || r.canReview ? again : ''}`}</div>`;
}

const few = (n) => ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'][n] || String(n);
function drawDeck(keep = false) {
  const box = $('reviews').querySelector('.rv-deck'), side = $('reviews').querySelector('.rv-side'), top = keep ? box.scrollTop : 0;
  if (!R.data) {
    side.replaceChildren();
    box.innerHTML = R.list.length ? '<div class="empty"><h3>Pick a deck</h3></div>' : `<div class="empty rv-none"><h3>Nothing to review</h3><p>A deck with custom cards needs your friends’ approval before a normal game. Put a custom card in a deck and it shows up here, ready to send.</p><div class="acts"><button type="button" class="btn" id="rToEditor">Design a card</button></div></div>`;
    if ($('rToEditor')) $('rToEditor').onclick = () => ctx.openEditor();
    return;
  }
  const { deck: d, review: r, cards } = R.data, focused = document.activeElement?.id === 'rText', s = r.since;
  const all = [...(d.commander ? [{ card: d.commander, qty: 1 }] : []), ...(d.partner ? [{ card: d.partner, qty: 1 }] : []), ...d.main];
  const qty = (ref, l) => l.reduce((n, e) => n + (e.card === ref ? e.qty : 0), 0);
  // what has happened to each custom card since I last answered, the changed ones first
  const moved = s ? [...s.main, ...s.side] : [], isNew = (ref) => moved.some((x) => x.card === ref && !x.from && x.to), edits = (ref) => s?.cards.find((c) => c.card === ref);
  const rank = (ref) => (edits(ref) ? 0 : isNew(ref) ? 1 : 2);
  const custom = [...new Set([...all, ...d.sideboard].map((e) => e.card).filter((x) => x.includes('/')))].sort((a, b) => rank(a) - rank(b));
  if (!custom.includes(R.card)) R.card = custom[0] || null;
  const mv = (e) => (/\bLand\b/.test(cards[e.card]?.type || '') ? 99 : cards[e.card]?.mv ?? 98);
  const list = (l) => l.filter((e) => !e.card.includes('/')).sort((a, b) => mv(a) - mv(b) || cardName(a.card).localeCompare(cardName(b.card))).map((e) => `<li data-card-ref="${esc(e.card)}"><b>${e.qty}</b><span>${esc(cardName(e.card))}</span><span class="cost">${symbolsHTML(cards[e.card]?.cost || '')}</span></li>`).join('');
  const changed = s ? custom.filter((x) => rank(x) < 2).length : 0;
  const words = [s ? (changed ? `${few(changed)} card${changed === 1 ? '' : 's'} changed since you last looked.` : s.main.length || s.side.length || s.words.length ? 'The deck changed since you last looked.' : 'Nothing that plays differently since you last looked.')
    : r.status === 'draft' ? (r.sent ? 'It has changed since you sent it. Send this version when it’s ready.' : 'Only you can see it. Send it when it’s ready.')
      : r.status === 'approved' ? 'Everyone has approved it, so any table takes it.' : r.status === 'changes' && r.mine ? 'Edit the deck or its cards and it goes round again.' : `${d.cards} cards.`].join('');
  const note = (ref) => { const n = r.comments.filter((c) => c.card === ref).length; return n ? `, ${plural(n, 'comment')}` : ''; };
  const label = (ref) => (edits(ref) ? 'Changed' : isNew(ref) ? 'New' : s ? 'Same as before' : [qty(ref, all) && `${qty(ref, all)} in the deck`, qty(ref, d.sideboard) && `${qty(ref, d.sideboard)} in the sideboard`].filter(Boolean).join(', '));
  const moves = moved.length ? `<section class="rv-box rv-moves"><h3>In the deck</h3><ul>${moved.map((x) => `<li>${x.to > x.from ? `<ins>+${x.to - x.from}</ins>` : `<del>−${x.from - x.to}</del>`}<span>${esc(cardName(x.card))}${s.side.includes(x) ? ', sideboard' : ''}</span></li>`).join('')}</ul></section>` : '';
  const wordsBox = s?.words.length ? `<section class="rv-box"><h3>Keywords, what changed</h3>${s.words.map((w) => diffRow({ field: 'text', from: w.from, to: w.to }).replace(FIELD.text, esc(w.word))).join('')}</section>` : '';
  box.innerHTML = `<header class="rv-head"><div><h1>${esc(d.name)}</h1><p>${r.mine ? 'Yours' : `By ${esc(nameOf(d.owner))}`}, version ${d.version}. ${words}</p></div>${approvalTag({ ...r, done: r.reviewers.filter((x) => x.verdict).length, of: r.reviewers.length })}</header>
    <div class="rv-cards">${custom.map((ref) => `<button type="button" class="rv-card${rank(ref) < 2 ? ' new' : ''}" data-ref="${esc(ref)}" aria-pressed="${ref === R.card}"><span class="rv-face"></span><span class="rv-n">${label(ref)}${note(ref)}</span></button>`).join('')}</div>
    <div class="rv-one"></div>${wordsBox}${moves}
    <section class="rv-restbox"><h2>The rest of the deck</h2><ul class="rv-rest">${list(all) || '<li class="muted">Nothing else.</li>'}</ul></section>
    ${list(d.sideboard) ? `<section class="rv-restbox"><h2>Sideboard</h2><ul class="rv-rest">${list(d.sideboard)}</ul></section>` : ''}`;
  for (const el of box.querySelectorAll('.rv-card')) {
    const c = cards[el.dataset.ref];
    el.querySelector('.rv-face').append(c ? renderCard(c, { size: 'preview', status: c.status }) : Object.assign(document.createElement('span'), { className: 'muted', textContent: `${el.dataset.ref} is missing` }));
    el.onclick = () => { R.card = el.dataset.ref; for (const x of box.querySelectorAll('.rv-card')) x.setAttribute('aria-pressed', String(x === el)); drawOne(); };
  }
  const drawOne = () => {
    const at = box.querySelector('.rv-one'), ref = R.card, e = ref && edits(ref), hints = ref ? hintsHTML(R.data.hints[ref]) : '', talk = r.comments.filter((c) => c.card === ref).map((c) => comment(c)).join('');
    at.innerHTML = ref ? `<section class="rv-box"><h3>${esc(cardName(ref))}${e ? ', what changed' : ''}</h3>${e ? e.fields.map(diffRow).join('') : ''}${hints}${talk ? `<ul class="rv-talk">${talk}</ul>` : ''}${r.status === 'draft' ? '' : `<button type="button" class="link-btn" data-say="${esc(ref)}">${icon('edit')}Comment on this card</button>`}</section>` : '';
    const b = at.querySelector('[data-say]');
    if (b) b.onclick = () => sayOn(b);
  };
  drawOne();
  box.scrollTop = top;

  const me = ctx.ME.player.id, mineSaid = r.reviewers.find((x) => x.id === me);
  const general = r.comments.filter((c) => !c.card || !custom.includes(c.card)), newest = (x) => general.filter((c) => c.by === x.id && c.verdict === x.verdict && c.version === d.version).at(-1);
  const taken = new Set(), people = r.reviewers.map((x) => {
    const c = x.verdict && newest(x); if (c) taken.add(c);
    return `<li class="${x.verdict || ''}">${avatar(realName(x.id), { cls: 'sm', key: x.id })}<div><b>${esc(nameOf(x.id))} ${x.verdict ? verdictSaid[x.verdict] : x.before ? (x.id === me ? 'need to look again' : 'needs to look again') : `${x.id === me ? 'haven’t' : 'hasn’t'} answered yet`}</b>${c?.text ? `<p>${esc(c.text)}</p>` : ''}</div></li>`;
  }).join('');
  const talk = general.filter((c) => !taken.has(c)).map((c) => comment(c, { card: true })).join('');
  side.innerHTML = `<div class="rv-scroll">${simHTML(R.data.sim, r)}${people || talk ? `<ul class="rv-talk rv-who">${people}${talk}</ul>` : ''}</div>
    <footer class="rv-foot">${r.status !== 'draft' ? `<div class="field"><span class="rv-saylab"><label for="rText">${r.canReview ? 'Say something (optional)' : 'Say something'}</label><button type="button" class="link-btn" id="rSay">Comment</button></span><textarea class="input" id="rText" rows="3" maxlength="600">${esc(R.draft)}</textarea></div>` : ''}
      ${r.canReview ? `<button class="btn primary" id="rYes"${mineSaid?.verdict === 'approve' ? ' disabled' : ''}>${icon('check')}${mineSaid?.verdict === 'approve' ? 'Approved' : 'Approve'}</button><button class="btn" id="rChanges">Ask for changes</button>` : ''}
      ${r.mine ? `${r.status === 'draft' ? `<button class="btn primary" id="rSend">${icon('seal')}Send for review</button>` : ''}<button class="btn" id="rEdit">Open the deck</button>${r.status === 'draft' ? '' : '<button class="btn ghost" id="rBackOut">Take it back</button>'}` : ''}</footer>`;
  const text = $('rText');
  if (text) { text.oninput = () => { R.draft = text.value; }; if (focused) { text.focus(); text.selectionStart = text.selectionEnd = text.value.length; } }
  const on = (id, fn) => { if ($(id)) $(id).onclick = fn; };
  on('rSay', () => { if (!text.value.trim()) return text.focus(); answer({ text: text.value }); });
  on('rYes', () => answer({ verdict: 'approve', stamp: r.stamp, text: text.value }, `${d.name} approved`));
  on('rChanges', () => { if (!text.value.trim() && !r.comments.some((c) => c.by === me && c.stamp === r.stamp)) { ctx.toast('Say what you’d change first', 'error'); return text.focus(); } answer({ verdict: 'changes', stamp: r.stamp, text: text.value }, 'Sent back with your comments'); });
  on('rSim', () => answer({ sim: true }, null, true));
  on('rEdit', () => ctx.openBuilder(d.id));
  on('rSend', () => answer({ submit: true }, r.reviewers.length || (ctx.ME.players?.length || 0) > 1 ? 'Sent. The others can review it now' : 'Approved: there’s nobody else to ask'));
  on('rBackOut', async () => { if (await ctx.askConfirm('The others can’t see it until you send it again. Their comments stay.', { title: 'Take this deck back?', ok: 'Take it back' })) answer(null); });
}
// a comment on one card, written under it
function sayOn(b) {
  const form = document.createElement('form');
  form.className = 'rv-say';
  form.innerHTML = `<textarea class="input" rows="2" maxlength="600" aria-label="Comment on ${esc(cardName(b.dataset.say))}"></textarea><div><button type="button" class="btn ghost sm">Cancel</button><button class="btn sm">Comment</button></div>`;
  b.replaceWith(form);
  const t = form.querySelector('textarea');
  t.focus();
  t.onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); form.requestSubmit(); } };
  form.querySelector('[type=button]').onclick = () => form.replaceWith(b);
  form.onsubmit = (e) => { e.preventDefault(); if (t.value.trim()) answer({ text: t.value, card: b.dataset.say }, null, true); };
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
