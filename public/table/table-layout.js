// Laying out the table: scale, each battlefield, the hand, cards castable from other zones, and the seat order.
// A part of the game table: mountTable (table.js) installs it and shares its state through `tp`. Split out of table.js on 27 Dec 2026.
import { h, esc, cardOf, isLand, manaPipHTML } from './util.js';
import { cardEl } from './cards.js';
import { layoutSeat, fitWidth, fitBeside } from './field.js';
import { placeDungeon } from './dungeon.js';
import { orderedHand, layoutHand } from './hand.js';
import { castCard } from './actions.js';

const HAND = 168; // a card in hand, in card units

export function installLayout(tp, { ctx, el, root }) {
  // ---------- layout (positions only) ----------
  function scaleUnit() {
    const r = root.getBoundingClientRect();
    const W = r.width, H = r.height;
    // phone sized: a layout of its own (table.css, .tb-small; upright also .tb-tall), with everything larger for its screen
    const small = (ctx.replay ? innerHeight : H) < 560 || W < 760, tall = small && H > W; // a replay's bars take some of the height
    const u = tall ? Math.min(W / 800, H / 1250) : small ? Math.min(W / 1500, H / 760) : Math.min(W / 1920, H / (ctx.replay ? 850 : 1080));
    return { u, W, H, small, tall };
  }
  function applyScale() {
    const { u, W, H, small, tall } = scaleUnit();
    ctx.u = u;
    // chrome (text, buttons, panels) keeps a readable floor on small screens; cards follow u exactly
    const uc = small ? u : Math.max(u, Math.min(0.8, W / 1600, H / 900));
    root.classList.toggle('tb-small', small);
    root.classList.toggle('tb-tall', tall);
    ctx.uc = uc;
    root.style.setProperty('--u', `${uc}px`);
    // text has its own unit: it shrinks less than the layout on a laptop (at most to 92% of the
    // 1080p size, before each rule's own floor in px) and follows the Text size setting
    const ut = Math.max(uc, small ? 0.6 : 0.92) * (ctx.settings.textScale || 1);
    ctx.ut = ut;
    root.style.setProperty('--ut', `${ut}px`);
    root.style.setProperty('--tb-card', `${u * ctx.settings.cardScale}px`);
    // the resting hand shows ~60% of each card; my battlefield ends above it, with room between for the answer bar
    const handCh = HAND * u * ctx.settings.cardScale * 88 / 63;
    ctx.small = small; ctx.tall = tall;
    const rest = tall ? 0.9 : small ? 0.76 : 0.6;
    // while the bar asks for an answer the hand sinks a little, so the two don't crowd each other
    ctx.handShow = tall || !root.classList.contains('tb-answering') ? rest : rest - (small ? 0.08 : 0.125);
    let myb = Math.round(handCh * rest + (small ? (tall || tp.seatEls.size > 1 ? 6 * u : 30) : 52 / 0.75 * u)); // sideways the bar and the raised corners need the room
    if (small) {
      root.style.setProperty('--handh', `${myb}px`);
      // upright: my plate, piles and buttons lie across the screen between the hand and my battlefield
      if (tall) myb = Math.round(H - Math.min(el.plate.offsetTop, el.piles.offsetTop) + 6);
    }
    root.style.setProperty('--myb', `${myb}px`);
    // the midline sits where both battlefields get the same height
    let oppTop = 95 * uc;
    // boards start under the tallest plate (commander damage and the like can add a row to one)
    const open = [...tp.seatEls.values()].filter((s) => s.parts.plate.isConnected && !s.seat.classList.contains('collapsed'));
    if (open.length) {
      const deep = Math.max(...open.map((s) => { const pr = s.parts.plate.getBoundingClientRect(); return pr.height ? pr.bottom - s.seat.getBoundingClientRect().top : 0; }));
      if (small && !tall && tp.seatEls.size === 1) oppTop = 54; // sideways the opponent's plate is in the left column
      else if (deep) oppTop = Math.min(...open.map((s) => s.seat.getBoundingClientRect().top)) - root.getBoundingClientRect().top + deep + 6 * uc;
    }
    root.style.setProperty('--opptop', `${oppTop}px`);
    root.style.setProperty('--mid', `${Math.round(oppTop + (H - myb - oppTop) * (small ? 0.5 : 0.526))}px`);
    root.classList.toggle('tb-narrow', W / H < 1.6);
    root.classList.toggle('tb-cb', !!ctx.settings.colourBlind);
    root.classList.toggle('tb-reduce', !!ctx.settings.reduce || ctx.settings.animation === 'off');
    root.style.setProperty('--tb-dur', `${ctx.settings.reduce ? 0 : ctx.settings.duration}ms`);
  }
  // While I attack a player, their lands stand to the side, so the lines and the arrowheads at their panel are in the clear
  const clearFor = (pid) => { const st = ctx.state; return st.phase === 'playing' && !!st.combat && st.turn?.active !== pid && ['attackers', 'blockers'].includes(st.turn?.step); };
  function layoutField() {
    if (!ctx.state) return;
    const rootR = root.getBoundingClientRect();
    const rel = (r) => ({ x: r.left - rootR.left, y: r.top - rootR.top, w: r.width, h: r.height });
    const k = ctx.settings.cardScale;
    const maxW = (ctx.small ? 130 : 134) * ctx.u * k, minW = (ctx.tall && tp.seatEls.size > 3 ? 28 : 44) * ctx.u;
    const bf = ctx.state.zones.battlefield;
    // attachments that sit on someone else's permanent are laid out with their host
    const foreign = new Map();
    for (const uid of bf) {
      const o = ctx.state.objects[uid];
      const host = o?.attachedTo && ctx.state.objects[o.attachedTo];
      if (host && bf.includes(host.uid) && host.controller !== o.controller) {
        if (!foreign.has(host.uid)) foreign.set(host.uid, []);
        foreign.get(host.uid).push(uid);
      }
    }
    const foreignSet = new Set([...foreign.values()].flat());
    const seats = [{ pid: tp.selfId(), field: el.myField, mirror: false }];
    for (const [pid, s] of tp.seatEls) seats.push({ pid, field: s.field, mirror: true, hidden: s.seat.classList.contains('collapsed') });
    for (const seat of seats) seat.rect = rel(seat.field.getBoundingClientRect());
    // a dungeon stands at the left of its player's battlefield; their permanents take the rest
    const plateTop = el.plate.getBoundingClientRect().top - rootR.top;
    for (const seat of seats) seat.rect = placeDungeon(ctx, seat.pid, seat.rect, { hidden: seat.hidden, maxW: 250 * ctx.u * k, floor: seat.mirror ? Infinity : Math.max(plateTop - 4 * ctx.u, seat.rect.y + seat.rect.h * 0.4), clear: 0 });
    // a duel shares one card size between both halves so the table reads as balanced
    const duel = seats.length === 2;
    const beside = ctx.small && !ctx.tall && duel;
    const shared = duel ? Math.min(...seats.map((x) => (beside ? fitBeside : fitWidth)(x.rect.h))) : null;
    const seatUids = (pid) => bf.filter((u) => ctx.state.objects[u]?.controller === pid && !foreignSet.has(u));
    // side-by-side opponent strips share one card size (the most crowded strip sets it), so the top
    // half reads as one even row of boards rather than a patchwork of scales
    let stripW = null;
    const strips = seats.filter((x) => x.mirror && !x.hidden && x.rect.h >= 20);
    if (strips.length > 1) {
      stripW = Math.min(...strips.map((x) => layoutSeat(ctx.state, x.rect, seatUids(x.pid), { cw: Math.min(maxW, fitWidth(x.rect.h)), minW, mirror: true, foreignAttachments: foreign }).cw));
    }
    el.myField.classList.toggle('is-empty', !!ctx.me && ctx.state.phase === 'playing' && !seatUids(tp.selfId()).length && !ctx.dungeons?.has(tp.selfId()));
    for (const seat of seats) {
      const uids = seatUids(seat.pid);
      const rect = seat.rect;
      if (seat.hidden || rect.h < 20) {
        // collapsed strip: park its cards at the bar, invisible
        for (const uid of uids) { const n = ctx.nodes.get(uid); if (n) n.classList.add('parked'); }
        continue;
      }
      const want = Math.min(maxW, seat.mirror && stripW ? stripW : (shared ?? fitWidth(rect.h)));
      const { placements, cw } = layoutSeat(ctx.state, rect, uids, { cw: want, minW, mirror: seat.mirror, hoverKey: ctx.hoverPile, foreignAttachments: foreign, beside, aside: duel && seat.mirror && clearFor(seat.pid) });
      seat.field.style.setProperty('--fcw', `${cw}px`);
      for (const pl of placements) {
        const n = ctx.nodes.get(pl.uid);
        if (!n) continue;
        n.classList.remove('parked');
        n.style.setProperty('--cw', `${pl.cw.toFixed(1)}px`);
        n.style.transform = `translate(${pl.x.toFixed(1)}px, ${pl.y.toFixed(1)}px)`;
        n.style.zIndex = pl.z;
        n._group = pl.group && ctx.state.objects[pl.uid] ? pl.group : null;
        n.classList.toggle('mirror', seat.mirror);
        n.classList.toggle('attachment', !!pl.attachment);
        n.classList.toggle('small', pl.cw < 92 * ctx.u);
        if (pl.pile) n.dataset.pile = pl.pile; else delete n.dataset.pile;
      }
    }
  }
  function handUids() {
    const mine = ctx.me && ctx.state.zones.byPlayer?.[ctx.me]?.hand;
    if (!ctx.me && ctx.state.seat) return ctx.state.zones.byPlayer?.[ctx.state.seat]?.hand || []; // a replay
    return mine ? orderedHand(ctx, mine) : [];
  }
  function layoutHandNodes() {
    if (!ctx.state) return;
    const rootR = root.getBoundingClientRect();
    const u = ctx.u, cw = HAND * u * ctx.settings.cardScale;
    const left = ctx.tall ? 8 : el.plate.getBoundingClientRect().right - rootR.left + (ctx.small ? (tp.seatEls.size > 1 ? 14 : 48) : 12 * ctx.uc);
    let right = ctx.tall ? rootR.width - 8 : el.rail.getBoundingClientRect().left - rootR.left - 12 * ctx.uc;
    right = layoutFlashback(right, rootR, cw);
    const uids = handUids();
    const dragging = tp.drag.payload?.from === 'hand' ? tp.drag.payload.uid : null;
    const list = dragging && ctx.handGap != null ? uids.filter((x) => x !== dragging) : uids;
    const geom = layoutHand(list, { left, right, bottom: rootR.height, cw, small: ctx.small && { W: rootR.width, H: rootR.height }, show: ctx.handShow || 0.6, hover: ctx.handHover, gapAt: ctx.handGap, dragging: !!dragging });
    ctx.handGeom = geom;
    const playable = playableSet();
    for (const pl of geom.placements) {
      const n = ctx.nodes.get(pl.uid);
      if (!n) continue;
      n.style.setProperty('--cw', `${pl.cw}px`);
      n.style.transform = `translate(${pl.x.toFixed(1)}px, ${pl.y.toFixed(1)}px) rotate(${pl.rot.toFixed(2)}deg) scale(${pl.scale})`;
      n.style.zIndex = pl.z;
      n.classList.toggle('lifted', pl.scale > 1 || !!pl.up);
      n.classList.toggle('playable', playable.has(pl.uid));
    }
    placeHandBar(geom, playable);
    // the drop zone covers the resting hand
    const zr = { left, right, top: rootR.height - geom.ch * (ctx.handShow || 0.6) - 10 * u };
    Object.assign(el.handZone.style, { left: `${zr.left}px`, width: `${Math.max(0, zr.right - zr.left)}px`, top: `${zr.top}px` });
  }
  // A card tapped with a finger stands up large, with what you can do with it over it (a second tap on it plays it too).
  function placeHandBar(geom, playable) {
    const up = ctx.handTapped && ctx.handTapped === ctx.handHover && geom.placements.find((p) => p.uid === ctx.handTapped);
    el.handBar.hidden = !up;
    if (!up) return;
    const card = cardOf(ctx.state, ctx.state.objects[up.uid]);
    const play = el.handBar.querySelector('[data-act="hand-play"]');
    play.textContent = card && isLand(card) ? 'Play' : 'Cast';
    play.classList.toggle('dim', !playable.has(up.uid));
    play.hidden = !ctx.me || ctx.state.phase !== 'playing';
    const W = root.getBoundingClientRect().width, w = el.handBar.offsetWidth;
    el.handBar.style.left = `${Math.max(6, Math.min(W - w - 6, up.x + up.cw * up.scale / 2 - w / 2))}px`;
    el.handBar.style.top = `${Math.max(4, up.top - el.handBar.offsetHeight - 6)}px`;
  }
  // Cards I can cast from my graveyard (flashback and the like) or from exile (foretold, plotted, on an adventure, "you may
  // cast it this turn"): a smoky strip just right of the hand,
  // apart from it, each showing its cost, so they aren't forgotten. Click to cast. Returns the hand's new right edge.
  const costPips = (cost) => String(cost).replace(/\{([^}]+)\}/g, (m, c) => manaPipHTML(c.replace('/', ''))) ;
  function layoutFlashback(right, rootR, cw) {
    const st = ctx.state, cast = st.mana?.castable || {};
    const gy = (ctx.me && st.zones.byPlayer?.[ctx.me]?.graveyard) || [];
    const items = [...gy.filter((u) => cast[u]?.some((f) => f.from === 'graveyard')), ...(st.zones.exile || []).filter((u) => st.objects[u] && cast[u]?.some((f) => f.from === 'exile'))];
    const key = items.map((u) => { const f = cast[u][0]; return `${u}:${f.cost}:${f.ok && f.now !== false}`; }).join('|');
    const fw = ctx.small ? cw * 0.8 : cw; // hand size
    if (el.flashback._key !== key) {
      el.flashback._key = key;
      el.flashback.replaceChildren();
      for (const uid of items) {
        const f = cast[uid][0], a = f.alts?.[0], how = a?.alt || f.via || 'cast';
        const ok = !!(a?.ok ?? f.ok) && f.now !== false;
        const c = cardEl(ctx, st.objects[uid], 'hand');
        c.style.setProperty('--cw', `${fw}px`);
        const item = h('div.tb-fb-item', { title: `${how[0].toUpperCase()}${how.slice(1)} from ${f.from === 'exile' ? 'exile' : 'your graveyard'}: ${a?.cost || f.cost}${ok ? '' : ` (${f.late || 'not enough mana'})`}` }, c,
          h('div.tb-fb-cost', { html: `<span>${esc(how)}</span> ${costPips(a?.cost || f.cost || '')}` }));
        item.classList.toggle('ok', ok);
        item.addEventListener('click', (e) => { e.stopPropagation(); castCard(ctx, uid, { alt: a?.alt || null }); });
        item.addEventListener('contextmenu', (e) => { e.preventDefault(); e.stopPropagation(); const card = cardOf(st, st.objects[uid]); if (card && ctx.preview?.openPreview) ctx.preview.openPreview(card, { anchor: c }); });
        el.flashback.append(item);
      }
    }
    if (!items.length) { el.flashback.style.display = 'none'; return right; }
    el.flashback.style.display = '';
    const real = el.flashback.firstChild?.firstChild?.offsetWidth || fw; // the card's rendered width
    const step = real * 1.02, ch = real * 88 / 63, w = real + step * (items.length - 1);
    Object.assign(el.flashback.style, { left: `${right - w}px`, top: `${rootR.height - ch * (ctx.handShow || 0.6)}px`, width: `${w}px`, height: `${ch}px` });
    [...el.flashback.children].forEach((n, i) => { n.style.left = `${i * step}px`; });
    return right - w - real * (ctx.small ? 0.2 : 1.5); // a card and a half of gap keeps it apart from the hand
  }
  function playableSet() {
    const s = new Set();
    const st = ctx.state, mine = ctx.me;
    if (!mine || st.phase !== 'playing') return s;
    const p = st.players.find((x) => x.id === mine);
    if (!p || p.lost || p.conceded) return s;
    // the server's castable list knows the rules: timing, flash, instant halves, one land a turn
    for (const uid of st.zones.byPlayer?.[mine]?.hand || []) {
      const c = cardOf(st, st.objects[uid]);
      if (!c) continue;
      if (isLand(c)) { if (st.mana?.castable?.[uid]?.some((f) => f.land && f.now !== false)) s.add(uid); }
      else if (st.mana?.castable?.[uid]?.some((f) => f.ok && f.now !== false)) s.add(uid); // a land on the back counts too
    }
    return s;
  }
  // The answer bar stands over the middle of the hand, clear of my plate and the sidebar.
  function placeAnswer() {
    if (el.answer.hidden) return;
    const rootR = root.getBoundingClientRect(), g = ctx.handGeom;
    const left = ctx.tall ? 0 : el.plate.getBoundingClientRect().right - rootR.left, right = ctx.tall ? rootR.width : el.rail.getBoundingClientRect().left - rootR.left;
    const w = el.answer.offsetWidth, h = el.answer.offsetHeight, top = rootR.height - (g?.ch || 0) * ctx.handShow;
    el.answer.style.left = `${Math.round(Math.max(8, Math.min((left + right - w) / 2, rootR.width - w - 8)))}px`;
    // upright it takes the place of the turn buttons, which have nothing to say while an answer is asked for
    const a = ctx.tall ? el.action.getBoundingClientRect() : null;
    el.answer.style.top = `${Math.round(Math.max(8, a ? a.top - rootR.top + a.height / 2 - h / 2 : top - h * (ctx.small ? 0.95 : 0.98)))}px`;
  }
  // The sidebar's last events: as many whole ones as its height holds, the newest always.
  function fitRecent() {
    const list = el.recent.firstChild, rows = [...list.children];
    for (const r of rows) r.hidden = false;
    if (el.recent.hidden) return;
    for (let i = 0; i < rows.length - 1 && list.scrollHeight > list.clientHeight + 1; i++) rows[i].hidden = true;
  }
  function layout() {
    if (!ctx.state) return;
    applyScale();
    layoutSeatsCss();
    layoutField();
    layoutHandNodes();
    placeAnswer();
    fitRecent();
    tp.drawCombatLines();
    tp.drawTargets();
  }
  // Settings › Maximise the active player: an opponent's turn maximises their board; your own turn goes
  // back to the board you chose (none by default). Checked as the turn changes, so a click mid-turn sticks.
  function followActive() {
    const st = ctx.state, active = st?.turn?.active;
    if (!ctx.settings.followActive || tp.seatEls.size < 2 || !active || st.phase !== 'playing') { ctx.followedTurn = null; return; }
    const key = `${st.turn.number}:${active}`;
    if (ctx.followedTurn === key) return;
    ctx.followedTurn = key;
    ctx.zoomPid = active !== tp.selfId() && tp.seatEls.has(active) ? active : (ctx.userZoom && tp.seatEls.has(ctx.userZoom) ? ctx.userZoom : null);
  }
  function layoutSeatsCss() {
    followActive();
    const n = tp.seatEls.size;
    root.classList.toggle('ffa', n > 1);
    root.classList.toggle('duel', n <= 1);
    root.classList.toggle('crowd', n >= 4); // five or more players: plates give their chips a row of their own
    el.opps.dataset.n = n;
    el.opps.style.setProperty('--n', Math.min(4, Math.max(1, n - 1)));
    el.opps.classList.toggle('has-zoom', !!ctx.zoomPid);
    for (const [pid, s] of tp.seatEls) {
      s.seat.classList.toggle('zoomed', ctx.zoomPid === pid);
      s.seat.classList.toggle('collapsed', !!ctx.zoomPid && ctx.zoomPid !== pid);
    }
  }
  // The untap step: the active player's permanents straighten one after another, not all at once.
  // The delay goes on before the class changes, so the transition picks it up.
  function staggerUntap(state) {
    if (!ctx.settings.duration || ctx.settings.reduce) return;
    const was = ctx.shownState?.objects || {};
    let i = 0;
    for (const uid of state.zones?.battlefield || []) {
      if (!was[uid]?.tapped || state.objects[uid]?.tapped) continue;
      const tilt = ctx.nodes.get(uid)?.querySelector('.tb-tilt');
      if (!tilt) continue;
      tilt.style.transitionDelay = `${Math.min(i++, 12) * 45}ms`;
      setTimeout(() => { tilt.style.transitionDelay = ''; }, 1200);
    }
  }

  Object.assign(tp, { applyScale, layoutField, handUids, layoutHandNodes, layout, staggerUntap });
}
