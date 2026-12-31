// Full-screen and panel overlays driven by state: mulligan, peek (scry / look / search / a hand),
// pile viewer, token creator, results. renderOverlays(ctx) is called after every update.
import { renderCard } from '../card-frame.js';
import { withTokenArt } from '../token-art.js';
import { h, esc, cardOf, cardName, playerColour, initials, plural, ICON, tokenCard, clamp } from './util.js';
import { cardEl } from './cards.js';
import { touchWords } from '../touch.js';
import { moveObj, noHands } from './actions.js';
import { nextLesson } from '../lesson-data.js';

const COMMON_TOKENS = [
  { name: 'Soldier', pt: [1, 1], colors: ['W'], types: 'Creature — Soldier', text: '' },
  { name: 'Spirit', pt: [1, 1], colors: ['W'], types: 'Creature — Spirit', text: 'Flying' },
  { name: 'Goblin', pt: [1, 1], colors: ['R'], types: 'Creature — Goblin', text: '' },
  { name: 'Zombie', pt: [2, 2], colors: ['B'], types: 'Creature — Zombie', text: '' },
  { name: 'Beast', pt: [3, 3], colors: ['G'], types: 'Creature — Beast', text: '' },
  { name: 'Saproling', pt: [1, 1], colors: ['G'], types: 'Creature — Saproling', text: '' },
  { name: 'Thopter', pt: [1, 1], colors: [], types: 'Artifact Creature — Thopter', text: 'Flying' },
  { name: 'Treasure', colors: [], types: 'Artifact — Treasure', text: '{T}, Sacrifice this artifact: Add one mana of any color.' },
  { name: 'Food', colors: [], types: 'Artifact — Food', text: '{2}, {T}, Sacrifice this artifact: You gain 3 life.' },
  { name: 'Clue', colors: [], types: 'Artifact — Clue', text: '{2}, Sacrifice this artifact: Draw a card.' },
];

// Who chose, after a coin flip: "bob chose to draw"
export const whyFirst = (ctx, fp) => { const t = ctx.state.players.find((p) => p.id === ctx.seen.toss); return t ? `${t.id === ctx.me ? 'you' : t.name} chose to ${t === fp ? 'play' : 'draw'}` : ''; };
export function renderOverlays(ctx) {
  if (!ctx.overlays) ctx.overlays = makeOverlays(ctx);
  ctx.overlays.render();
}

function makeOverlays(ctx) {
  const host = ctx.el.over;
  let pile = null; // { pid, zone, el }
  let peek = null; // { key, rows, el, mode }
  let mull = null; // { el, sig, selected: [] }
  let results = null;
  let tokenOpen = null;

  const U = (n) => n * ctx.u;

  // ---------- pile viewer ----------
  function openPile(pid, zone) {
    closePile();
    const el = h('div.tb-sheet.tb-pileview', { role: 'dialog' });
    el.addEventListener('pointerdown', (e) => { if (e.target === el) closePile(); });
    host.append(el);
    pile = { pid, zone, el, sig: '' };
    renderPile();
    if (ctx.settings.duration) el.querySelector('.tb-sheet-panel')?.animate([{ opacity: 0, transform: 'translateY(16px)' }, { opacity: 1, transform: 'none' }], { duration: 200, easing: 'ease-out' });
  }
  function closePile() { pile?.el.remove(); pile = null; }
  function pileList(pid, zone) {
    const z = ctx.state.zones;
    if (zone === 'exile') return z.exile.filter((u) => ctx.state.objects[u]?.owner === pid);
    const l = z.byPlayer?.[pid]?.[zone] || [];
    return zone === 'graveyard' ? [...l].reverse() : l; // newest first
  }
  function renderPile() {
    if (!pile) return;
    const { pid, zone, el } = pile;
    const uids = pileList(pid, zone);
    const owner = ctx.state.players.find((p) => p.id === pid);
    const sig = `${uids.join(',')}|${ctx.u}`;
    if (sig === pile.sig) return;
    pile.sig = sig;
    const label = { graveyard: 'Graveyard', exile: 'Exile', command: 'Command zone' }[zone] || zone;
    const panel = h('div.tb-sheet-panel', {},
      h('header.tb-sheet-head', {}, h('h3', {}, h('span.tb-seatdot', { style: { '--seat': playerColour(ctx.state, pid) } }), `${label}`, h('span.tb-sheet-sub', { text: ` · ${owner?.id === ctx.me ? 'yours' : owner?.name || ''} · ${plural(uids.length, 'card')}` })),
        h('span.tb-sheet-hint', { text: touchWords(pid === ctx.me && ctx.state.options?.sandbox !== false ? 'Drag a card out to move it · right-click for tools' : zone === 'graveyard' || zone === 'exile' ? 'Right-click to read a card, or play it' : 'Right-click to read a card') }),
        h('button.tb-iconbtn', { type: 'button', html: ICON.close, 'aria-label': 'Close', on: { click: closePile } })));
    const grid = h('div.tb-sheet-grid');
    if (!uids.length) grid.append(h('div.tb-empty', { text: 'Empty' }));
    for (const uid of uids) {
      const o = ctx.state.objects[uid];
      if (!o) continue;
      const c = cardEl(ctx, o, 'hand');
      c.style.setProperty('--cw', `${U(150) * ctx.settings.cardScale}px`);
      c.addEventListener('contextmenu', (e) => { e.preventDefault(); ctx.openCardMenu(uid, c); });
      if (pid === ctx.me) {
        ctx.drag.bind(c, () => ({ uid, from: zone }));
        if (ctx.state.options?.sandbox !== false) c.addEventListener('dblclick', () => moveObj(ctx, uid, 'hand'));
      }
      grid.append(c);
    }
    panel.append(grid);
    el.replaceChildren(panel);
  }

  // ---------- peek (scry / look at top N / search / look at a hand) ----------
  function renderPeek() {
    const pk = ctx.state.peek;
    if (!pk || !pk.uids?.length || !ctx.me) { peek?.el.remove(); peek = null; return; }
    const key = pk.uids.join(',');
    const fromHand = pk.from === 'hand';
    const theirs = !fromHand && pk.of && pk.of !== ctx.me; // the top of another player's library
    const search = !fromHand && !theirs && (pk.reason === 'search' || pk.uids.length > 12);
    if (!peek) {
      peek = { key: '', rows: { top: [], bottom: [], graveyard: [] }, el: h('div.tb-sheet.tb-peek', { role: 'dialog' }) };
      host.append(peek.el);
    }
    if (peek.key !== key) {
      const set = new Set(pk.uids);
      for (const r of Object.keys(peek.rows)) peek.rows[r] = peek.rows[r].filter((u) => set.has(u));
      const known = new Set(Object.values(peek.rows).flat());
      for (const u of pk.uids) if (!known.has(u)) peek.rows.top.push(u);
      peek.key = key;
    }
    // scry: top or bottom; surveil: top or graveyard; look (and theirs): any of the three
    peek.mode = fromHand ? 'hand' : search ? 'search' : theirs ? 'look' : pk.reason === 'scry' || pk.reason === 'surveil' || (pk.reason === 'arrange' && pk.resume) ? pk.reason : 'look';
    drawPeek();
  }
  function drawPeek() {
    const pk = ctx.state.peek;
    const of = ctx.state.players.find((p) => p.id === pk.of);
    const theirs = pk.of && pk.of !== ctx.me;
    const n = pk.uids.length;
    const m = peek.mode;
    const whose = theirs ? `${of?.name || 'their'}’s library` : 'your library';
    const title = m === 'hand' ? `${of?.name || 'Their'}’s hand` : m === 'search' ? 'Your library'
      : m === 'scry' ? `Scry ${n}` : m === 'surveil' ? `Surveil ${n}` : m === 'arrange' ? `Put the top ${plural(n, 'card')} back in any order` : `Top ${plural(n, 'card')} of ${whose}`;
    const other = m === 'scry' ? 'bottom' : m === 'surveil' ? 'graveyard' : null; // where a click sends a card
    const hint = m === 'hand' ? 'Only you can see this.'
      : m === 'search' ? 'Drag a card to your hand or the battlefield. Right-click for more.'
        : m === 'scry' ? 'Click a card to send it to the bottom (or back). Drag to reorder: the left of “Top” is the top.'
          : m === 'surveil' ? 'Click a card to put it into your graveyard (or back). Drag to reorder: the left of “Top” is the top.'
            : m === 'arrange' ? 'Drag to reorder: the left is the top of your library.'
            : `Only you can see these. Drag cards between the rows: the left of “Top” is the top of ${whose}.`;
    const panel = h(`div.tb-sheet-panel.wide.tb-peek-${m}`, {}, h('header.tb-sheet-head', {}, h('h3', { text: title }), h('span.tb-sheet-hint', { text: touchWords(hint) })));
    const cw = U(m === 'search' ? 132 : 168) * ctx.settings.cardScale;
    const row = (name, label, uids, cls = '') => {
      const r = h(`div.tb-peekrow${cls}`, { dataset: { drop: 'peek', row: name } }, h('div.tb-peekrow-label', {}, h('b', { text: label }), h('span', { text: uids.length ? '' : 'drop here' })));
      const cards = h('div.tb-peekcards');
      uids.forEach((uid, i) => {
        const o = ctx.state.objects[uid];
        if (!o) return;
        const c = cardEl(ctx, o, 'hand');
        c.style.setProperty('--cw', `${cw}px`);
        c.dataset.peekIndex = i;
        c.addEventListener('contextmenu', (e) => { e.preventDefault(); ctx.openCardMenu(uid, c); });
        if (m !== 'hand') ctx.drag.bind(c, () => ({ uid, from: 'peek' }));
        if (other) {
          c.title = name === 'top' ? `Click: to the ${other}` : 'Click: back on top';
          c.addEventListener('click', () => {
            peekForget(uid);
            peek.rows[name === 'top' ? other : 'top'].push(uid);
            drawPeek();
          });
        }
        if (name === 'top' && m !== 'hand' && m !== 'search' && i === 0) c.classList.add('tb-topmost');
        cards.append(c);
      });
      r.append(cards);
      return r;
    };
    if (m === 'hand') panel.append(row('top', '', pk.uids));
    else if (m === 'search') panel.append(row('top', 'Library', peek.rows.top), h('div.tb-peek-split', {}, row('bottom', 'Bottom', peek.rows.bottom), row('graveyard', 'Graveyard', peek.rows.graveyard)));
    else if (m === 'scry') panel.append(row('top', 'Top', peek.rows.top), row('bottom', 'Bottom', peek.rows.bottom, '.tb-peek-dest'));
    else if (m === 'arrange') panel.append(row('top', 'Top', peek.rows.top));
    else if (m === 'surveil') panel.append(row('top', 'Top', peek.rows.top), row('graveyard', 'Graveyard', peek.rows.graveyard, '.tb-peek-dest'));
    else panel.append(row('top', 'Top', peek.rows.top), h('div.tb-peek-split', {}, row('bottom', 'Bottom', peek.rows.bottom), row('graveyard', 'Graveyard', peek.rows.graveyard)));
    const btns = h('div.tb-sheet-foot');
    if (m === 'search') btns.append(h('button.tb-btn', { type: 'button', text: 'Done', on: { click: () => peekDone(false) } }), h('button.tb-btn.primary', { type: 'button', text: 'Shuffle and close', on: { click: () => peekDone(true) } }));
    else {
      if (other) {
        const all = peek.rows.top.length > 0;
        btns.append(h('button.tb-btn', { type: 'button', text: all ? `All to the ${other}` : 'All on top', on: { click: () => {
          const uids = [...peek.rows.top, ...peek.rows[other]];
          peek.rows.top = all ? [] : uids; peek.rows[other] = all ? uids : [];
          drawPeek();
        } } }));
      }
      if (m === 'arrange' && pk.mayShuffle) btns.append(h('button.tb-btn', { type: 'button', text: 'Shuffle your library', on: { click: () => peekDone(false, true) } }));
      btns.append(h('button.tb-btn.primary', { type: 'button', on: { click: () => peekDone(false) } }, m === 'hand' ? 'Close' : 'Done', h('kbd', { text: 'Space' })));
    }
    panel.append(btns);
    peek.el.replaceChildren(panel);
  }
  function peekDone(shuffle, mayShuffle = false) {
    if (!peek) return;
    const rows = peek.mode === 'hand' ? { top: [], bottom: [], graveyard: [] } : peek.rows;
    ctx.send({ type: 'peekDone', top: rows.top, bottom: rows.bottom, graveyard: rows.graveyard, ...(mayShuffle && { shuffle: true }) });
    if (shuffle) ctx.send({ type: 'shuffle' });
    peek?.el.remove(); peek = null;
  }
  function peekDrop(payload, t, e) {
    if (!peek) return false;
    const { uid } = payload;
    for (const r of Object.keys(peek.rows)) peek.rows[r] = peek.rows[r].filter((u) => u !== uid);
    const rowName = t.dataset.row;
    const cards = [...t.querySelectorAll('.tb-obj')].filter((c) => c.dataset.uid !== uid);
    let idx = cards.length;
    for (let i = 0; i < cards.length; i++) { const r = cards[i].getBoundingClientRect(); if (e.clientX < r.left + r.width / 2) { idx = i; break; } }
    const list = peek.rows[rowName];
    const before = cards[idx]?.dataset.uid;
    const at = before ? list.indexOf(before) : list.length;
    list.splice(at < 0 ? list.length : at, 0, uid);
    drawPeek();
    return true;
  }
  function peekForget(uid) { if (peek) for (const r of Object.keys(peek.rows)) peek.rows[r] = peek.rows[r].filter((u) => u !== uid); }

  // ---------- mulligan ----------
  function renderMulligan() {
    const st = ctx.state;
    if (st.phase !== 'mulligan' || !ctx.me) { mull?.el.remove(); mull = null; return; }
    const me = st.players.find((p) => p.id === ctx.me);
    if (!me) return;
    const hand = st.zones.byPlayer?.[ctx.me]?.hand || [];
    if (!mull) {
      mull = { el: h('div.tb-mulligan'), sig: '', selected: [] };
      host.append(mull.el);
      if (ctx.settings.duration) mull.el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300, easing: 'ease-out' });
    }
    mull.selected = mull.selected.filter((u) => hand.includes(u));
    if (st.choosing) return renderFlip(st);
    const free = !!(st.mode?.freeMulligan || st.mode?.commander);
    const stage = !me.kept ? 'decide' : me.toBottom > 0 ? 'bottom' : 'wait';
    const sig = `${stage}|${hand.join(',')}|${me.mulligans}|${me.toBottom}|${mull.selected.join(',')}|${ctx.u}`;
    if (sig === mull.sig) { drawOthers(st, free); return; } // someone else decided: my cards and buttons stay put, under the pointer
    mull.sig = sig;
    const n = me.mulligans || 0;
    const bottomCount = free ? Math.max(0, n - 1) : n;
    const fp = st.players.find((p) => p.id === st.firstPlayer);
    const head = h('div.tb-mull-head',
      {}, h('div.tb-mull-kicker', {}, fp && !n && stage === 'decide' && h('i.tb-mull-coin'), h('span', { text: fp ? [fp.id === ctx.me ? 'You go first' : `${fp.name} goes first`, whyFirst(ctx, fp)].filter(Boolean).join(' · ') : 'Opening hand' })),
      h('h2.tb-mull-title', { text: stage === 'decide' ? (n ? `Mulligan ${n}` : 'Your opening hand') : stage === 'bottom' ? `Put ${plural(me.toBottom, 'card')} on the bottom` : 'Hand kept' }),
      h('p.tb-mull-sub', { text: stage === 'decide' ? (n ? `Keeping means putting ${plural(bottomCount, 'card')} on the bottom.${free && n === 1 ? ' Your first mulligan is free.' : ''}` : free ? 'Commander: your first mulligan is free.' : 'Keep these seven, or shuffle and draw a new seven.') : stage === 'bottom' ? `Click ${me.toBottom === 1 ? 'the card' : 'cards'} to send to the bottom, in order.` : 'Waiting for the others to decide…' }));
    // a phone held upright: four to a row; sideways: as many as fit, no taller than the space between the title and the buttons
    const cw = ctx.tall ? Math.min(150, (innerWidth - 24) / 4 - 8) : ctx.small ? Math.min((innerWidth - 24) / Math.max(7, hand.length) - 8, (innerHeight - 150) * 63 / 88)
      : clamp((innerWidth - U(240)) / Math.max(7, hand.length) - U(14), U(120), U(224)) * ctx.settings.cardScale;
    const row = h('div.tb-mull-cards');
    hand.forEach((uid, i) => {
      const o = st.objects[uid];
      if (!o) return;
      const c = cardEl(ctx, o, 'hover');
      c.style.setProperty('--cw', `${cw}px`);
      c.style.setProperty('--i', i);
      const sel = mull.selected.indexOf(uid);
      if (sel >= 0) { c.classList.add('chosen'); c.dataset.order = me.toBottom > 1 ? sel + 1 : ''; }
      c.addEventListener('contextmenu', (e) => { e.preventDefault(); const card = cardOf(st, o); if (card && ctx.preview?.openPreview) ctx.preview.openPreview(card, { anchor: c }); });
      if (stage === 'bottom') c.addEventListener('click', () => {
        const k = mull.selected.indexOf(uid);
        if (k >= 0) mull.selected.splice(k, 1); else if (mull.selected.length < me.toBottom) mull.selected.push(uid);
        mull.sig = ''; renderMulligan();
      });
      row.append(c);
    });
    row.classList.toggle('picking', stage === 'bottom');
    const foot = h('div.tb-mull-foot');
    if (stage === 'decide') {
      foot.append(
        h('button.tb-btn.big', { type: 'button', on: { click: () => ctx.send({ type: 'mulligan' }) } }, 'Mulligan', h('small', { text: ` to ${Math.max(0, 7 - (free ? n : n + 1))}` })),
        h('button.tb-btn.big.primary', { type: 'button', on: { click: () => ctx.send({ type: 'keep' }) } }, `Keep ${7 - bottomCount}`, h('kbd', { text: 'Space' })));
    } else if (stage === 'bottom') {
      foot.append(h('button.tb-btn.big.primary', { type: 'button', disabled: mull.selected.length !== me.toBottom, on: { click: () => ctx.send({ type: 'bottom', uids: mull.selected.slice() }) } }, `Put ${mull.selected.length}/${me.toBottom} on the bottom`));
    }
    mull.el.replaceChildren(h('div.tb-mull-inner', {}, head, row, foot, h('div.tb-mull-players')));
    mull.others = '';
    drawOthers(st, free);
    if (ctx.settings.duration && stage === 'decide' && !mull.dealt?.includes(hand.join(','))) {
      mull.dealt = (mull.dealt || '') + hand.join(',') + ';';
      [...row.children].forEach((c, i) => c.animate([{ opacity: 0, transform: 'translateY(40px) scale(.94)' }, { opacity: 1, transform: 'none' }], { duration: 320, delay: i * 55, easing: 'cubic-bezier(.2,.7,.3,1)', fill: 'backwards' }));
    }
  }

  // How far everyone is with their hands
  function drawOthers(st, free) {
    const sig = st.players.map((p) => `${p.id}:${p.kept}:${p.mulligans}:${p.toBottom}`).join(';');
    if (sig === mull.others) return;
    mull.others = sig;
    mull.el.querySelector('.tb-mull-players').replaceChildren(...st.players.map((p) => h('div.tb-mull-p', { style: { '--seat': playerColour(st, p.id) }, class: p.kept ? 'kept' : '' },
      h('span.tb-mono-s', { text: initials(p.name) }), h('span', { text: p.id === ctx.me ? 'You' : p.name }),
      h('span.tb-clock', { 'data-clock': p.id }),
      h('em', { text: p.kept ? (p.toBottom ? 'choosing bottom…' : `kept ${7 - (free ? Math.max(0, (p.mulligans || 0) - 1) : (p.mulligans || 0))}`) : p.mulligans ? `mulligan ${p.mulligans}…` : 'deciding…' }))));
  }

  // The coin flip in a two-player game: its winner plays or draws before the hands are dealt.
  function renderFlip(st) {
    const mine = st.choosing === ctx.me, sig = `flip|${st.choosing}`;
    if (sig === mull.sig) return;
    mull.sig = sig;
    const who = st.players.find((p) => p.id === st.choosing)?.name || 'Someone';
    mull.el.replaceChildren(h('div.tb-mull-inner.tb-flip', {},
      h('div.tb-mull-head', {}, h('div.tb-mull-kicker', { text: 'Coin flip' }),
        h('h2.tb-mull-title', { text: mine ? 'You won the toss' : `${who} won the toss` }),
        h('p.tb-mull-sub', { text: mine ? 'Go first, or let them and draw an extra card.' : `${who} is choosing who plays first.` })),
      mine ? h('div.tb-flip-opts', {},
        h('button.tb-flipopt', { type: 'button', on: { click: () => pickFirst('play') } }, h('b', { text: 'Play' }), h('span', { text: 'You go first, and skip your first draw' }), h('kbd', { text: 'P' })),
        h('button.tb-flipopt', { type: 'button', on: { click: () => pickFirst('draw') } }, h('b', { text: 'Draw' }), h('span', { text: 'They go first; you draw on your first turn' }), h('kbd', { text: 'D' }))) : h('div.tb-coin.tb-flip-coin', { 'aria-hidden': 'true' }, h('div.tb-coin-face'))));
  }
  // sent once: a second press before the answer comes back would only be refused
  let pickedAt = 0;
  function pickFirst(choice) {
    if (Date.now() - pickedAt < 1500) return;
    pickedAt = Date.now();
    ctx.send({ type: 'chooseFirst', choice });
  }
  // P or D while choosing (table.js onKey)
  const flipKey = (k) => { if (ctx.state?.choosing !== ctx.me || !ctx.me || !/^[pd]$/i.test(k)) return false; pickFirst(/p/i.test(k) ? 'play' : 'draw'); return true; };

  // ---------- results ----------
  function renderResults() {
    const st = ctx.state;
    if (st.phase !== 'ended' || ctx.dismissed.results) { results?.el.remove(); results = null; return; }
    const sig = `${st.winner}|${Object.keys(st.results?.earned || {}).length}|${st.players.map((p) => `${p.life}${p.lost}${p.conceded}`).join()}`;
    if (results?.sig === sig) return;
    const again = !!results; // the same results with more to say (what you earned): no second entrance
    results?.el.remove();
    const win = st.winner && st.winner === ctx.me;
    const winner = st.players.find((p) => p.id === st.winner);
    const title = !st.winner ? 'Draw' : ctx.me ? (win ? 'Victory' : 'Defeat') : `${winner?.name} wins`;
    const modeName = { '1v1': 'Duel', ffa: 'Free-for-all', commander: 'Commander' }[st.options?.mode || st.mode?.id] || st.mode?.name || '';
    const sub = st.winner ? `${ctx.me && !win ? `${winner?.name} wins · ` : ''}Turn ${st.turn?.number ?? '?'}${modeName ? ` · ${modeName}` : ''}` : 'No one is left standing';
    const lifeHist = st.results?.life || st.results?.lifeHistory || null;
    const lost = ctx.me && st.winner && !win;
    // a best-of-three match: the score, and the way on to its next game
    const mt = st.match, score = mt ? st.players.map((p) => `${p.id === ctx.me ? 'You' : p.name} ${mt.wins[p.id] || 0}`).join(' · ') : '';
    const matchLine = !mt ? null : mt.over ? `${mt.winner === ctx.me ? 'You win' : `${st.players.find((p) => p.id === mt.winner)?.name} wins`} the match · ${score}` : `Game ${mt.games.length} of the match · ${score}`;
    const el = h(`div.tb-results${win ? '.win' : ''}${lost ? '.loss' : ''}${st.players.length > 3 ? '.many' : ''}${st.players.length > 4 ? '.crowd' : ''}`, {},
      h('div.tb-res-inner', {},
        h('div.tb-res-crestwrap', {}, win && !ctx.settings.reduce ? h('div.tb-res-rays') : null, h('div.tb-res-crest', { html: win ? ICON.crown : ICON.sword })),
        h('h2.tb-res-title', { text: title }),
        h('p.tb-res-sub', { text: sub }),
        matchLine ? h('p.tb-res-match', { text: matchLine }) : null,
        h('div.tb-res-players', {}, ...[...st.players].sort((a, b) => (b.id === st.winner) - (a.id === st.winner)).map((p) => h(`div.tb-res-p${p.id === st.winner ? '.winner' : ''}`, { style: { '--seat': playerColour(st, p.id) } },
          h('span.tb-res-mono', { text: initials(p.name) }),
          h('div.tb-res-who', {}, h('b', { text: p.id === ctx.me ? `${p.name} (you)` : p.name }), h('span', { text: p.deckName || '' })),
          lifeHist?.[p.id] ? sparkline(lifeHist[p.id]) : h('span'),
          h('div.tb-res-life', {}, h('b', { text: p.life }), h('span', { text: p.id === st.winner ? 'winner' : p.lossReason === 'left' ? 'left' : p.lossReason === 'time' ? 'out of time' : p.poison >= 10 ? 'poisoned' : p.conceded && p.life > 0 ? 'conceded' : 'life' })),
        ))),
        h('div.tb-res-foot', {},
          h('button.tb-btn', { type: 'button', text: 'Back to lobby', on: { click: () => ctx.onLeave() } }),
          ...(ctx.me && st.lesson ? lessonButtons(st, win) // a lesson: on to the next one, or the same board again (app.js, data-lesson)
            : ctx.me && st.tutorial ? [h('button.tb-btn.primary.big', { type: 'button', 'data-tutorial': '', text: 'Play the tutorial again' })] // app.js, data-tutorial
            : [ctx.me ? h('button.tb-btn.primary.big', { type: 'button', text: !mt ? 'Rematch' : mt.over ? 'New match' : 'Next game', on: { click: () => ctx.send({ type: 'rematch' }) } }) : null])),
        // everything else is a quiet line of links (Mitchell, 22 Dec 2026: the win screen stays uncluttered)
        h('div.tb-res-links', {},
          h('button', { type: 'button', text: 'View board', on: { click: () => { ctx.dismissed.results = true; renderResults(); } } }),
          ctx.me && !st.practice && (!mt || mt.over) && st.players.length > 1 ? h('button', { type: 'button', text: 'Swap decks', title: st.players.length === 2 ? 'A rematch, each with the other’s deck' : 'A rematch, with every deck passed to the left', on: { click: () => ctx.send({ type: 'rematch', swap: true }) } }) : null,
          ctx.me && ctx.onReplay && st.results?.replay && (!mt || mt.over) ? h('button', { type: 'button', text: 'Watch replay', on: { click: () => ctx.onReplay(st.results.replay) } }) : null,
          hasDetails(st) ? h('button', { type: 'button', text: 'Details', title: 'Best cards, everyone’s numbers and what you earned', on: { click: () => openDetails(st) } }) : null)));
    host.append(el);
    results = { el, sig };
    if (ctx.settings.duration && !again) resultsEntrance(el, { win, lost, reduce: ctx.settings.reduce });
  }
  const hasDetails = (st) => !st.lesson && !!(st.results?.best?.length || st.results?.earned?.[ctx.me]?.length || Object.values(st.results?.totals || {}).some((t) => t.spells || t.damage));
  function openDetails(st) {
    ctx.ui.modal('tb-resdetails', (box, done) => {
      box.append(h('h3.tb-dlg-title', { text: 'Game details' }));
      for (const part of [bestRow(st), numbersRow(st), earnedRow(st)]) if (part) box.append(part);
      box.append(h('div.tb-dlg-row', {}, h('button.tb-btn.primary', { type: 'button', text: 'Close', on: { click: () => done() } })));
    });
  }
  // The game's best cards (server/game/tally.js), each for the thing it did most of.
  const BEST = { damage: ['Most damage', (n) => `${n} damage`], drawn: ['Most cards drawn', (n) => `${n} cards`], removed: ['Most removed', (n) => `${n} permanent${n === 1 ? '' : 's'}`], countered: ['Most countered', (n) => `${n} spell${n === 1 ? '' : 's'}`] };
  function bestRow(st) {
    const best = (st.results?.best || []).filter((b) => BEST[b.kind]).slice(0, 4);
    if (!best.length || st.lesson) return null;
    return h(`div.tb-res-best.n${best.length}`, {}, ...best.map((b) => {
      const by = st.players.find((p) => p.id === b.pid);
      const el = h('button.tb-res-card', { type: 'button', style: { '--seat': playerColour(st, b.pid) }, title: `Read ${b.name}` },
        h('span.tb-res-art', b.card ? { style: { '--art': `url('/art/${encodeURIComponent(b.card)}.jpg')` } } : {}),
        h('span.tb-res-cardtext', {}, h('em', { text: BEST[b.kind][0] }), h('b', { text: b.name }), h('span', { text: `${BEST[b.kind][1](b.n)} · ${b.pid === ctx.me ? 'you' : by?.name || ''}` })));
      el.addEventListener('click', async () => { const c = st.cards?.[b.card] || await ctx.preview?.getCardByName?.(b.name).catch(() => null); if (c) ctx.preview?.openPreview?.(c, { anchor: el }); });
      return el;
    }));
  }
  // Everyone's numbers side by side
  function numbersRow(st) {
    const t = st.results?.totals;
    if (!t || st.lesson || !st.players.some((p) => t[p.id]?.spells || t[p.id]?.damage)) return null;
    const r = st.results, mins = r.startedAt && r.endedAt ? Math.round((Date.parse(r.endedAt) - Date.parse(r.startedAt)) / 60000) : 0;
    const cols = [['spells', 'Spells cast'], ['damage', 'Damage dealt'], ['drawn', 'Cards drawn'], ['gained', 'Life gained'], ['countersWon', 'Countered']].filter(([k]) => st.players.some((p) => t[p.id]?.[k]));
    return h('div.tb-res-more', {}, mins ? h('p', { text: `${st.turn?.number || '?'} turns in ${mins} min` }) : null,
      h('table', {}, h('thead', {}, h('tr', {}, h('th', { text: '' }), ...cols.map(([, l]) => h('th', { scope: 'col', text: l })))),
        h('tbody', {}, ...st.players.map((p) => h('tr', {}, h('th', { scope: 'row', text: p.id === ctx.me ? 'You' : p.name }), ...cols.map(([k]) => h('td', { text: t[p.id]?.[k] || 0 })))))));
  }
  function earnedRow(st) {
    const mine = st.results?.earned?.[ctx.me];
    return mine?.length ? h('div.tb-res-earned', {}, ...mine.map((a) => h('span', { title: a.text }, h('b', { text: a.title }), ` ${a.text}`))) : null;
  }
  // The results arrive in a few beats: the table dims (and greys, on a defeat), the crest drops in, the
  // title lands, then the players' rows slide in one by one with their life counting up.
  function resultsEntrance(el, { win, lost, reduce }) {
    const q = (s) => el.querySelector(s);
    const ease = 'cubic-bezier(.2,.7,.3,1)';
    el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 500, easing: 'ease-out' });
    if (reduce) { q('.tb-res-inner').animate([{ opacity: 0 }, { opacity: 1 }], { duration: 400, delay: 150, fill: 'backwards' }); return; }
    q('.tb-res-crest').animate(win
      ? [{ opacity: 0, transform: 'translateY(-90px) scale(.5) rotate(-12deg)' }, { opacity: 1, transform: 'translateY(6px) scale(1.18) rotate(3deg)', offset: 0.6 }, { transform: 'translateY(-2px) scale(.96)', offset: 0.8 }, { opacity: 1, transform: 'none' }]
      : [{ opacity: 0, transform: 'translateY(-40px) rotate(-30deg)' }, { opacity: 1, transform: 'translateY(4px) rotate(6deg)', offset: 0.7 }, { opacity: 1, transform: 'none' }],
    { duration: win ? 700 : 800, delay: 200, easing: ease, fill: 'backwards' });
    q('.tb-res-rays')?.animate([{ opacity: 0, transform: 'scale(.3)' }, { opacity: 1, transform: 'scale(1)' }], { duration: 900, delay: 450, easing: 'ease-out', fill: 'backwards' });
    q('.tb-res-title').animate(lost
      ? [{ opacity: 0, transform: 'translateY(-18px)', letterSpacing: '.02em', filter: 'blur(3px)' }, { opacity: 1, transform: 'none', letterSpacing: '.08em', filter: 'none' }]
      : [{ opacity: 0, transform: 'scale(1.5)', letterSpacing: '.3em', filter: 'blur(6px)' }, { opacity: 1, transform: 'scale(.97)', letterSpacing: '.07em', filter: 'none', offset: 0.75 }, { opacity: 1, transform: 'none', letterSpacing: '.08em' }],
    { duration: lost ? 900 : 650, delay: 520, easing: ease, fill: 'backwards' });
    q('.tb-res-sub').animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 400, delay: 900, easing: ease, fill: 'backwards' });
    const rows = [...el.querySelectorAll('.tb-res-p')];
    rows.forEach((row, i) => {
      const at = 1050 + i * 130;
      row.animate([{ opacity: 0, transform: 'translateX(-40px)' }, { opacity: 1, transform: 'none' }], { duration: 420, delay: at, easing: ease, fill: 'backwards' });
      if (row.classList.contains('winner')) row.animate([{ boxShadow: '0 0 0 0 rgba(236,208,138,0)' }, { boxShadow: '0 0 0 2px rgba(236,208,138,.7), 0 0 30px rgba(236,208,138,.45)', offset: 0.4 }, { boxShadow: '0 0 0 0 rgba(236,208,138,0)' }], { duration: 1200, delay: at + 300, easing: 'ease-out' });
      const life = row.querySelector('.tb-res-life b');
      const end = Number(life?.textContent);
      if (life && Number.isFinite(end) && end > 0) countUp(life, end, at + 120, 600);
      const line = row.querySelector('.tb-spark polyline');
      if (line) line.animate([{ strokeDasharray: '400', strokeDashoffset: '400' }, { strokeDasharray: '400', strokeDashoffset: '0' }], { duration: 700, delay: at + 150, easing: 'ease-out', fill: 'backwards' });
    });
    // then the best cards one by one, the numbers and what you earned; the buttons come with them, not after
    const after = 1150 + rows.length * 130, rise = [{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }];
    el.querySelectorAll('.tb-res-card').forEach((c, i) => c.animate(rise, { duration: 380, delay: after + i * 90, easing: ease, fill: 'backwards' }));
    q('.tb-res-more')?.animate(rise, { duration: 380, delay: after + 200, easing: ease, fill: 'backwards' });
    el.querySelectorAll('.tb-res-earned span').forEach((c, i) => c.animate([{ opacity: 0, transform: 'scale(.8)' }, { opacity: 1, transform: 'scale(1.05)', offset: 0.6 }, { opacity: 1, transform: 'none' }], { duration: 420, delay: after + 420 + i * 120, easing: ease, fill: 'backwards' }));
    q('.tb-res-foot').animate(rise, { duration: 400, delay: after, easing: ease, fill: 'backwards' });
  }
  function countUp(node, end, delay, ms) {
    node.textContent = '0';
    const start = performance.now() + delay;
    const step = (now) => {
      if (!node.isConnected) return;
      const k = Math.min(1, Math.max(0, (now - start) / ms));
      node.textContent = String(Math.round(end * (1 - (1 - k) ** 3)));
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
  function lessonButtons(st, win) {
    const next = win && nextLesson(st.lesson);
    return [
      h('button.tb-btn', { type: 'button', 'data-lesson': st.lesson, text: win ? 'Play it again' : 'Try again' }),
      next ? h('button.tb-btn.primary.big', { type: 'button', 'data-lesson': next.id, text: `Next: ${next.title}` }) : null,
    ];
  }
  function sparkline(vals) {
    const w = 120, hgt = 30, max = Math.max(...vals, 1), min = Math.min(...vals, 0);
    const pts = vals.map((v, i) => `${(i / Math.max(1, vals.length - 1)) * w},${hgt - ((v - min) / Math.max(1, max - min)) * hgt}`).join(' ');
    return h('span.tb-spark', { html: `<svg viewBox="0 0 ${w} ${hgt}" preserveAspectRatio="none"><polyline points="${pts}" fill="none" stroke="currentColor" stroke-width="2"/></svg>` });
  }

  // ---------- token creator ----------
  function tokenDialog() {
    if (tokenOpen) return;
    let count = 1;
    tokenOpen = ctx.ui.modal('tb-tokens', (box, done) => {
      box.classList.add('wide');
      const countEl = h('b.tb-count-n', { text: '1' });
      const setCount = (d) => { count = clamp(count + d, 1, 20); countEl.textContent = count; };
      box.append(h('header.tb-dlg-head', {}, h('h3.tb-dlg-title', { text: 'Create tokens' }),
        h('div.tb-counter', {}, h('span', { text: 'How many' }), h('button.tb-step-btn', { type: 'button', text: '−', on: { click: () => setCount(-1) } }), countEl, h('button.tb-step-btn', { type: 'button', text: '+', on: { click: () => setCount(1) } }))));
      const grid = h('div.tb-tokgrid');
      for (const t of COMMON_TOKENS) {
        const card = tokenCard({ uid: `preview-${t.name}`, token: t });
        const node = renderCard(card, { size: 'stack' });
        node.style.setProperty('--w', `${U(104)}px`);
        if (!card.art) withTokenArt(card).then((c) => { // swap in the printing's art once it is found
          if (!c.art || !node.isConnected) return;
          const n2 = renderCard(c, { size: 'stack' });
          n2.style.setProperty('--w', `${U(104)}px`);
          node.replaceWith(n2);
        });
        grid.append(h('button.tb-tok', { type: 'button', title: `${t.name}${t.pt ? ` ${t.pt.join('/')}` : ''}`, on: { click: () => { ctx.send({ type: 'token', ...t, count }); done(true); } } }, node, h('span', { text: `${t.pt ? `${t.pt.join('/')} ` : ''}${t.name}` })));
      }
      box.append(grid);
      const colours = new Set();
      const f = h('form.tb-tokform');
      const name = h('input.tb-input', { name: 'name', placeholder: 'Name', required: true, autocomplete: 'off' });
      const p = h('input.tb-input.num', { name: 'p', type: 'number', value: '1', 'aria-label': 'Power' });
      const tt = h('input.tb-input.num', { name: 't', type: 'number', value: '1', 'aria-label': 'Toughness' });
      const types = h('input.tb-input', { name: 'types', placeholder: 'Creature — Elf Warrior', autocomplete: 'off' });
      const text = h('input.tb-input', { name: 'text', placeholder: 'Rules text (optional)', autocomplete: 'off' });
      const cbtns = h('div.tb-colourpick', {}, ...['W', 'U', 'B', 'R', 'G'].map((c) => h('button.tb-cpick', { type: 'button', dataset: { c }, title: c, on: { click: (e) => { colours.has(c) ? colours.delete(c) : colours.add(c); e.currentTarget.classList.toggle('on', colours.has(c)); } } }, h('img', { src: `/symbols/${c}.svg`, alt: c, draggable: 'false' }))));
      f.append(h('div.tb-tokform-title', { text: 'Custom token' }), h('div.tb-tokform-row', {}, name, p, h('span.tb-slash', { text: '/' }), tt, cbtns), h('div.tb-tokform-row', {}, types, text, h('button.tb-btn.primary', { type: 'submit', text: 'Create' })));
      f.addEventListener('submit', (e) => {
        e.preventDefault();
        const nm = name.value.trim();
        if (!nm) return;
        const ty = types.value.trim() || `Creature — ${nm}`;
        const isCre = /creature/i.test(ty);
        ctx.send({ type: 'token', name: nm, pt: isCre ? [Number(p.value) || 0, Number(tt.value) || 0] : undefined, colors: [...colours], types: ty, text: text.value.trim(), count });
        done(true);
      });
      box.append(f);
    }).then(() => { tokenOpen = null; });
  }

  // ---------- "Concede?" when the engine sees you have lost (life, poison, commander damage, decking) ----------
  let loss = null;
  const LOSS_TITLE = { life: 'You are out of life', poison: 'Ten poison counters', commanderDamage: '21 commander damage', emptyLibrary: 'Your library is empty' };
  const LOSS_SUB = { life: 'At 0 or less life you lose the game.', poison: 'With 10 or more poison counters you lose the game.', commanderDamage: 'You have taken 21 or more combat damage from one commander.', emptyLibrary: 'You tried to draw from an empty library.' };
  function renderLoss() {
    const sl = ctx.state.suggestLoss;
    const mine = sl && ctx.me && sl.pid === ctx.me && ctx.state.phase === 'playing' && !noHands(ctx); // with nothing by hand, the server ends it itself
    if (!sl) ctx.dismissed.loss = null; // offer again if it happens again
    const key = mine ? `${sl.reason}` : null;
    if (!mine || ctx.dismissed.loss === key) { loss?.el.remove(); loss = null; return; }
    if (loss?.key === key) return;
    loss?.el.remove();
    const el = h('div.tb-losscard', { role: 'alertdialog', 'aria-label': 'Concede?' },
      h('div.tb-loss-crest', { html: ICON.flag }),
      h('div.tb-loss-text', {}, h('b', { text: LOSS_TITLE[sl.reason] || 'You have lost' }), h('span', { text: `${LOSS_SUB[sl.reason] || sl.text || ''} Concede, or keep playing if something will save you.` })),
      h('div.tb-loss-btns', {},
        h('button.tb-btn', { type: 'button', text: 'Keep playing', on: { click: () => { ctx.dismissed.loss = key; renderLoss(); } } }),
        h('button.tb-btn.danger', { type: 'button', text: 'Concede', on: { click: () => { ctx.dismissed.loss = key; ctx.send({ type: 'concede' }); renderLoss(); } } })));
    host.append(el);
    loss = { el, key };
    if (ctx.settings.duration) el.animate([{ opacity: 0, transform: 'translate(-50%, 16px)' }, { opacity: 1, transform: 'translate(-50%, 0)' }], { duration: 260, easing: 'cubic-bezier(.2,.7,.3,1)' });
  }

  // ---------- "Take it back?": someone asked to undo what you did last by hand ----------
  let ask = null;
  function renderUndoAsk() {
    const u = ctx.state.undo, mine = u?.ask?.mine && ctx.state.phase === 'playing';
    if (!mine) { ask?.remove(); ask = null; return; }
    if (ask) return;
    const by = ctx.state.players.find((p) => p.id === u.ask.by)?.name || 'Someone';
    const answer = (accept) => ctx.send({ type: 'answerUndo', accept });
    ask = h('div.tb-losscard.tb-undoask', { role: 'alertdialog', 'aria-label': 'Take it back?' },
      h('div.tb-loss-text', {}, h('b', { text: `${by} asks you to take that back` }), h('span', { text: u.text })),
      h('div.tb-loss-btns', {},
        h('button.tb-btn', { type: 'button', text: 'Keep it', on: { click: () => answer(false) } }),
        h('button.tb-btn.primary', { type: 'button', text: 'Take it back', on: { click: () => answer(true) } })));
    host.append(ask);
  }

  function render() {
    renderUndoAsk();
    renderLoss();
    renderMulligan();
    renderPeek();
    renderPile();
    renderResults();
    ctx.root.classList.toggle('tb-has-sheet', !!(pile || peek));
  }

  return {
    render, openPile, tokenDialog, peekDrop, peekForget,
    peekOver() { /* rows highlight via drop-hot */ },
    escape() {
      if (pile) { closePile(); return true; }
      if (results) { ctx.dismissed.results = true; renderResults(); return true; }
      return false;
    },
    flipKey,
    confirm() {
      const st = ctx.state;
      if (peek) { peekDone(false); return true; }
      if (st.phase === 'mulligan' && ctx.me) {
        if (st.choosing) return true;
        const me = st.players.find((p) => p.id === ctx.me);
        if (me && !me.kept) { ctx.send({ type: 'keep' }); return true; }
        if (me?.toBottom && mull?.selected.length === me.toBottom) { ctx.send({ type: 'bottom', uids: mull.selected.slice() }); return true; }
        return true;
      }
      return false;
    },
  };
}
