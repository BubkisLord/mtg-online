// One deck's page (#deck): what is in it, how it has done, and everything you can do with it. The deckbuilder is behind Edit.
//   initDeckPage(ctx)   ctx: { api, toast, show, ME, playDeck, openReviews, copyText, backToTavern }
//   openDeck(id)        the page; drawDeckPage() fetches it again, if it is open
import { withMyArt } from './my-art.js';
import { esc, icon, pips, avatar } from './settings.js';
import { rose, arrive } from './kit.js';
import { renderCard, symbolsHTML } from './card-frame.js';
import { isBasic } from './copies.js';
import { CARD_SORTS, deckAct, getDecks, hideHover, hoverCard, loadCards, playerName, sortedCards } from './decks.js';
import { openBuilder } from './builder.js';
import { deckTag, openLibrary, sinceText, wonText } from './library.js';
import { deckActions } from './deck-menu.js';

const $ = (id) => document.getElementById(id);
const VIEW = 'mtg.deck.view', SORT = 'mtg.deck.sort';
let ctx = null, deck = null, seq = 0, cards = new Map(), fromTable = false; // opened from the waiting room: back goes there
const back = () => (fromTable ? ctx.backToTavern() : openLibrary());
const BACK = () => (fromTable ? 'Back to the table' : 'All decks');
let view = (() => { try { return localStorage.getItem(VIEW) === 'list' ? 'list' : 'pictures'; } catch { return 'pictures'; } })();
let sort = (() => { try { const s = localStorage.getItem(SORT); return CARD_SORTS[s] ? s : 'type'; } catch { return 'type'; } })(), find = '';
const pics = new Map();

export function initDeckPage(c) {
  ctx = c;
  addEventListener('keydown', (e) => { if (e.key !== 'Escape' || !open() || document.querySelector('dialog[open], .menu')) return; if (e.target.id === 'deckFind' && find) { find = e.target.value = ''; drawCards(); } else back(); });
  const box = $('deck');
  box.onclick = onClick;
  box.addEventListener('input', (e) => { if (e.target.id === 'deckFind') { find = e.target.value; drawCards(); } });
  box.addEventListener('change', (e) => { if (e.target.id !== 'deckSort') return; sort = e.target.value; try { localStorage.setItem(SORT, sort); } catch { /* private mode */ } drawCards(); });
  const ref = (e) => e.target.closest('.mtg-card, .deck-row[data-card-ref]');
  box.addEventListener('mouseover', (e) => { const el = ref(e); if (el && !el.closest('.deck-lead') && !el.contains(e.relatedTarget)) hoverCard(el, el.dataset.cardRef || el.dataset.card); });
  box.addEventListener('mouseout', (e) => { const el = ref(e); if (el && !el.contains(e.relatedTarget)) hideHover(); });
}
const open = () => !$('deck').classList.contains('hidden');
export const drawDeckPage = () => { if (open() && deck) load(deck.id); };

export async function openDeck(id) {
  hideHover();
  if (!open()) fromTable = !$('waiting').classList.contains('hidden') || (fromTable && !$('builder').classList.contains('hidden'));
  if (deck?.id !== id) { deck = null; find = ''; $('deck').innerHTML = '<main class="page"><div class="skel deck-skel"></div><div class="skel deck-skel tall"></div></main>'; }
  ctx.show('deck');
  await load(id);
}
async function load(id) {
  const n = ++seq;
  try {
    const d = await ctx.api(`/api/decks/${encodeURIComponent(id)}`);
    const refs = [...new Set([d.commander, d.partner, ...d.main.map((e) => e.card), ...d.sideboard.map((e) => e.card)].filter(Boolean))];
    const got = await loadCards(refs);
    if (n !== seq) return;
    const first = !deck;
    deck = d; pics.clear(); cards = new Map(refs.map((r, i) => [r, got[i]]));
    draw();
    if (first) arrive($('deck').querySelector('.page'));
  } catch (e) {
    if (n !== seq) return;
    deck = null;
    $('deck').innerHTML = `<main class="page"><button type="button" class="link-btn" data-do="back">${BACK()}</button><div class="oops"><b>${icon('alert')}This deck couldn’t be opened</b><span>${esc(e.status === 404 ? 'It was deleted, or its owner isn’t a friend of yours.' : e.message)}</span><button type="button" class="btn" data-do="back">${BACK()}</button></div></main>`;
  }
}

// The colour of the light behind the name: the deck's own, or gold for more than two.
const LIGHT = { W: '176, 146, 88', U: '44, 92, 146', B: '92, 70, 108', R: '160, 62, 38', G: '52, 110, 62' };
const light = (id) => (id.length === 1 ? LIGHT[id[0]] : id.length ? '150, 104, 44' : '112, 112, 118');
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function identity() {
  const all = new Set([...cards.values()].flatMap((c) => c?.identity || []));
  return ['W', 'U', 'B', 'R', 'G'].filter((c) => all.has(c));
}
const size = () => deck.main.reduce((s, e) => s + e.qty, 0) + (deck.commander ? 1 : 0) + (deck.partner ? 1 : 0);
const byHand = () => [...new Set([deck.commander, deck.partner, ...deck.main.map((e) => e.card), ...deck.sideboard.map((e) => e.card)].filter(Boolean))].map((r) => cards.get(r)).filter((c) => c && c.status !== 'full' && !isBasic(c));
// What the menus and the actions know a deck by (the library's own summary of it).
const summary = () => ({ id: deck.id, name: deck.name, mine: deck.mine, byHand: byHand().length, requested: byHand().length > 0 && byHand().every((c) => deck.requested?.includes(c.id)) });

function draw() {
  const d = deck, id = identity(), n = size(), hand = byHand().length, me = ctx.ME.player, acts = new Set(deckActions(summary(), ctx.ME).map((a) => a.id));
  const [tag, cls] = deckTag({ ...d, cards: n });
  const plays = !hand ? 'Every card plays by itself.' : `${plural(hand, 'card')} ${hand === 1 ? 'is' : 'are'} played by hand.`;
  const link = (act, label, c = '') => (acts.has(act) ? `<button type="button" class="link-btn${c}" data-act="${act}">${label}</button>` : '');
  $('deck').innerHTML = `<div class="deck-light" style="--light:${light(id)}">${rose()}</div>
    <main class="page deck-page">
      <header class="deck-head"><div><button type="button" class="link-btn" data-do="back">${BACK()}</button><h1>${esc(d.name)}</h1>
          <div class="line">${pips(id)}<span>${d.format === 'commander' ? 'Commander' : '60-card'}, ${plural(n, 'card')}. ${plays}</span>${d.mine || !d.owner || d.owner === 'library' ? '' : `<span class="by">${avatar(playerName(d.owner), { cls: 'sm', key: d.owner })}${esc(playerName(d.owner))}</span>`}${tag ? `<span class="tag ${cls || 'brass'}">${esc(tag)}</span>` : ''}</div></div>
        <div class="acts">${me ? `<button type="button" class="btn dark lg" data-do="share">Share</button>${d.mine ? '<button type="button" class="btn dark lg" data-do="edit">Edit</button>' : '<button type="button" class="btn dark lg" data-do="copy">Copy it to yours</button>'}<button type="button" class="btn primary lg" data-do="play">Play it</button>` : '<button type="button" class="btn dark lg" data-do="edit">Open in the deckbuilder</button>'}</div>
      </header>
      <div class="deck-cols">
        <div class="deck-lead"></div>
        <section class="deck-cards"><div class="h2row"><h2>Cards</h2><span class="spacer"></span>
          <div class="search">${icon('search')}<input class="input" id="deckFind" value="${esc(find)}" placeholder="Search this deck" spellcheck="false" autocomplete="off" aria-label="Search this deck"></div>
          <select class="input" id="deckSort" aria-label="Order">${Object.entries(CARD_SORTS).map(([v, l]) => `<option value="${v}"${v === sort ? ' selected' : ''}>${l}</option>`).join('')}</select>
          <div class="seg" role="radiogroup" aria-label="Show the cards as">${[['list', 'List'], ['pictures', 'Pictures']].map(([v, l]) => `<button type="button" role="radio" data-view="${v}" aria-checked="${v === view}" class="${v === view ? 'on' : ''}">${l}</button>`).join('')}</div></div><div id="deckCards"></div></section>
        <aside class="deck-does"><div class="h2row"><h2>How it does</h2></div>${factsHTML(n)}
          <div class="deck-links">${link('rename', 'Rename')}${d.mine ? link('clone', 'Copy') : ''}${link('export', 'Export')}${link('customise', 'Customise')}${link('automate', summary().requested ? 'Automation requested' : 'Ask for automation')}${link('delete', 'Delete', ' danger')}</div></aside>
      </div>
    </main>`;
  drawLead(); drawCards();
}

function drawLead() {
  const box = $('deck').querySelector('.deck-lead'), d = deck;
  const nonland = d.main.map((e) => cards.get(e.card)).filter((c) => c && !/\bLand\b/.test(c.type));
  const RARITY = { mythic: 4, rare: 3, special: 3, uncommon: 2 };
  const leads = d.commander ? [d.commander, d.partner].map((r) => cards.get(r)).filter(Boolean) : nonland.sort((a, b) => (RARITY[b.rarity] || 1) * 10 + (b.mv || 0) - (RARITY[a.rarity] || 1) * 10 - (a.mv || 0)).slice(0, 1);
  box.append(...leads.map((c) => { const el = renderCard(withMyArt(c), { size: 'hover', eager: true }); el.dataset.cardRef = c.id; return el; }));
  if (d.commander) box.insertAdjacentHTML('beforeend', `<span>${d.mine ? 'Your' : 'Its'} commander${leads.length > 1 ? 's' : ''}</span>`);
}

function factsHTML(n) {
  const p = deck.played || {}, row = (b, small) => `<div class="deck-fact"><b>${b}</b><small>${small}</small></div>`;
  const rows = [];
  if (p.finished) rows.push(row(wonText(p), `${Math.round((p.wins / p.finished) * 100)}% of its games, last played ${esc(sinceText(p.lastPlayedAt))}`));
  else rows.push(row(p.plays ? wonText(p) : 'Not played yet', p.plays ? 'No game with it has been finished' : 'Its games count here'));
  if (p.winTurn) rows.push(row(`Average win, turn ${p.winTurn}`, `Fastest was turn ${p.quickWin}`));
  if (p.best) rows.push(row(`Best card: ${esc(p.best.name)}`, `${p.best.damage} damage in all`));
  if (p.botFinished) rows.push(row(`Bots won ${p.botWins} of ${p.botFinished}`, 'Not counted above'));
  const o = getDecks().find((d) => d.id === deck.id)?.owned;
  if (o) rows.push(row(`You own ${o.have} of ${o.total}`, o.have >= o.total ? 'The whole deck' : `${plural(o.total - o.have, 'card')} to go. The deckbuilder lists them`));
  return rows.join('');
}

function drawCards() {
  const box = $('deckCards'), of = (r) => cards.get(r), groups = sortedCards(deck.main, of, { sort, q: find });
  const side = sortedCards(deck.sideboard, of, { sort, q: find }).flatMap((g) => g.list), total = (list) => list.reduce((s, e) => s + e.qty, 0);
  hideHover();
  if (!groups.length && !side.length) { box.className = ''; box.innerHTML = `<div class="empty"><p>${find.trim() && deck.main.length ? 'No card in this deck matches that.' : 'There is nothing in this deck yet.'}</p></div>`; return; }
  if (view === 'list') {
    const row = (e) => { const c = cards.get(e.card); return `<div class="deck-row" data-card-ref="${esc(e.card)}"><b class="num">${e.qty}</b><span>${esc(c?.name || e.name || e.card)}</span>${c ? symbolsHTML((c.cost ?? c.faces?.[0]?.cost ?? '').split(' // ')[0]) : ''}</div>`; };
    const group = (title, list) => `<section>${title ? `<h3>${esc(title)}<span class="num">${total(list)}</span></h3>` : ''}${list.map(row).join('')}</section>`;
    box.className = 'deck-list';
    box.innerHTML = groups.map((g) => group(g.title, g.list)).join('') + (side.length ? group('Sideboard', side) : '');
    return;
  }
  const pic = (e) => { // kept between searches and orders, so its art doesn't load again
    const key = `${side.includes(e) ? 's' : 'm'}${e.card}`; if (pics.has(key)) return pics.get(key);
    const c = cards.get(e.card), el = document.createElement('div');
    el.className = 'deck-pic';
    if (c) el.append(renderCard(withMyArt(c), { size: 'hand' })); else el.innerHTML = `<div class="own-missing">${esc(e.name || e.card)}</div>`;
    if (e.qty > 1) el.insertAdjacentHTML('beforeend', `<span class="own-n num">×${e.qty}</span>`);
    pics.set(key, el);
    return el;
  };
  box.className = 'deck-pics';
  box.replaceChildren();
  for (const g of [...groups, ...(side.length ? [{ title: 'Sideboard', list: side }] : [])]) {
    if (g.title) box.insertAdjacentHTML('beforeend', `<h3>${esc(g.title)}<span class="num">${total(g.list)}</span></h3>`);
    box.append(...g.list.map(pic));
  }
}

async function onClick(e) {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.view) {
    view = b.dataset.view;
    try { localStorage.setItem(VIEW, view); } catch { /* private mode */ }
    for (const x of $('deck').querySelectorAll('[data-view]')) { const on = x.dataset.view === view; x.classList.toggle('on', on); x.setAttribute('aria-checked', String(on)); }
    return drawCards();
  }
  if (b.dataset.act) {
    const gone = await deckAct(b.dataset.act, summary());
    if (b.dataset.act === 'delete' && gone) { deck = null; return openLibrary(); }
    if (b.dataset.act === 'clone' && gone) return openDeck(gone.id);
    return drawDeckPage();
  }
  ({ back, edit: () => openBuilder(deck.id), play: () => ctx.playDeck(deck.id), share,
    copy: async () => { const made = await deckAct('clone', summary()); if (made) openDeck(made.id); } })[b.dataset.do]?.();
}
async function share() {
  ctx.copyText(`${location.origin}/?deck=${encodeURIComponent(deck.id)}`, deck.mine ? 'Link copied. It opens for your friends.' : 'Link copied. It opens for the friends of whoever made it.');
}
