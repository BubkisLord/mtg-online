// The game table (Milestone 1: the sandbox). See docs/table-spec.md for the contract.
//
//   const table = mountTable(rootEl, { me, send, preview, onLeave });
//   table.update(state, events);  table.destroy();
//
// Rendering is keyed: every visible object has one node per uid (ctx.nodes) that is moved, not
// rebuilt; plates, piles and panels re-render only the parts whose content changed.
import { installClock } from './clock.js';
import { renderCard } from '../card-frame.js';
import { h, readSettings, cardOf, isLand, isPermanentCard, isCreatureObj, objType, cardName, playerColour, ICON, clamp, printedPT, gainedKeywords } from './util.js';
// An emblem's chip: a small medallion, and the card it came from in a word or two ("Elspeth", not "Elspeth, Sun's Champion")
const EMBLEM_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true" class="tb-ico tb-emblem-ico"><path d="M12 1.5l8.5 4.9v9.8L12 21.1l-8.5-4.9V6.4z" fill="currentColor" fill-opacity=".18" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><path d="M12 6.2l1.7 3.6 3.9.5-2.9 2.7.7 3.9L12 15l-3.4 1.9.7-3.9-2.9-2.7 3.9-.5z" fill="currentColor"/></svg>';
const shortSource = (from) => { const s = String(from || 'Emblem').replace(/ \(.*\)$/, ''); const head = s.split(',')[0].trim(); return head.length > 22 ? `${head.slice(0, 20)}…` : head; };
import { makeObjNode, fillObjNode } from './cards.js';
import { onTokenArt } from '../token-art.js';
import { syncDungeons } from './dungeon.js';
import { makeUI } from './ui.js';
import { makeDrag } from './drag.js';
import { saveHandOrder, gapIndex } from './hand.js';
import { byTouch } from '../touch.js';
import { noHands, sayNoHands } from './actions.js';
import { objectActions, playerActions, moveObj, tapObj, needsCast, canCast, backLand, whyNotCast, landNow, playFromHand, resolveStackObj, tokenActions } from './actions.js';
import { snapshot, playEvents, finishAll } from './anim.js';
import { showRolls } from './dice.js';
import { renderOverlays, whyFirst } from './overlays.js';
import { diffState, playFeedback, dismissSpotlight } from './feedback.js';
import { mountCoach } from './coach.js';
import { installCombat } from './table-combat.js';
import { installSeats } from './table-seats.js';
import { installLayout } from './table-layout.js';
import { installPanels } from './table-panels.js';
import { matLook } from '../playmats.js';
import { installFx } from './table-fx.js';
import { installInput } from './table-input.js';

// A player's playmat (public/playmats.js) under their half of the table
function layMat(field, id) {
  if ((field.dataset.mat || '') === (id || '')) return;
  field.querySelector(':scope > .pm')?.remove();
  if (id) { const { cls, style } = matLook(id, { big: true }), mat = h('i.pm', { class: cls, 'aria-hidden': 'true' }); mat.style.cssText = style; field.dataset.mat = id; field.prepend(mat); } else delete field.dataset.mat;
}

export function mountTable(host, { me, send, preview, onLeave, onReport, onPlayers, onReplay, replay = false, settings: settingsApi } = {}) {
  // replay: nobody plays here; replay.js has the controls and the bar above, outside the table
  const root = h('div.tb-root', { tabindex: '-1' });
  host.append(root);
  const ctx = {
    root, me, preview: preview || null, state: null, nodes: new Map(), settingsApi: settingsApi || null, settings: readSettings(settingsApi?.getSettings?.()),
    hoverUid: null, hoverPile: null, handHover: null, handGap: null, zoomPid: null, lifePending: new Map(),
    logOpen: false, logTab: 'log', byHand: null, seen: { coin: false, lastPhase: null }, dismissed: {},
    onReplay: onReplay || null,
    onLeave: onLeave || (() => root.dispatchEvent(new CustomEvent('table:leave', { bubbles: true }))),
  };
  ctx.send = (action) => { try { send?.(action); } catch (e) { console.error(e); } };
  // a token previewed from a card ("Token: Orc Army") can be created, or amassed, from its preview
  const relatedActions = (r) => (r.component === 'token' && ctx.state ? tokenActions(ctx, r) : []);
  ctx.preview?.setRelatedActions?.(relatedActions);
  if (!ctx.preview) import('../preview.js').then((m) => { if (m?.openPreview) { ctx.preview = m; m.primeCards?.(ctx.cardCache || {}); if (!destroyed) m.setRelatedActions?.(relatedActions); } }).catch(() => { /* not built yet: built-in fallback */ });

  // ---------- skeleton ----------
  const el = {
    felt: h('div.tb-felt'),
    opps: h('div.tb-opps'),
    mid: h('div.tb-mid', {}, h('div.tb-midline'), h('button.tb-turnchip', { type: 'button', dataset: { act: 'turn-panel' }, title: 'The turn, and where it stops for you' })),
    myField: h('div.tb-myfield', { dataset: { drop: 'battlefield' } }),
    bf: h('div.tb-bflayer'),
    ladder: h('div.tb-ladder'),
    rail: h('div.tb-rail'),
    plate: h('div.tb-myplate'),
    command: h('div.tb-mycommand'), // my commander waits over my plate
    handZone: h('div.tb-handzone', { dataset: { drop: 'hand' } }),
    flashback: h('div.tb-flashback'),
    hand: h('div.tb-handlayer'),
    handBar: h('div.tb-handbar', { hidden: true }, h('button.tb-btn.primary', { type: 'button', dataset: { act: 'hand-play' } }), h('button.tb-btn', { type: 'button', dataset: { act: 'hand-read' }, text: 'Details' })),
    over: h('div.tb-overlays'),
  };
  // ---------- the sidebar ----------
  // From the top: the table's code and its buttons; what is going on (recent events, the stack, an attack, a card to do
  // by hand, or the whole log); your piles; and at the bottom right, always, the buttons that move your turn on.
  const logTab = (id, label) => h('button.tb-logtab', { type: 'button', role: 'tab', dataset: { act: 'log-tab', tab: id }, text: label });
  el.log = h('section.tb-logbox', {},
    h('div.tb-logtabs', { role: 'tablist', 'aria-label': 'Log and chat' }, logTab('log', 'Log'), logTab('chat', 'Chat')),
    h('div.tb-loglist', { tabindex: '-1' }),
    h('form.tb-chat', {}, h('input.tb-chatin', { placeholder: 'Say something…', maxlength: '200', 'aria-label': 'Chat' }), h('button.tb-chatsend', { type: 'submit', html: ICON.send, 'aria-label': 'Send' })),
    h('div.tb-emotes', {}, ...[['nice', 'Nice'], ['thinking', 'Thinking'], ['oops', 'Oops'], ['gg', 'Good game']].map(([k, l]) => h('button.tb-emote', { type: 'button', dataset: { act: 'emote', kind: k }, text: l }))));
  el.recent = h('section.tb-recent', {}, h('div.tb-recentlist'), h('button.tb-fulllog', { type: 'button', dataset: { act: 'full-log' }, text: 'Full log and chat' }));
  el.fight = h('section.tb-fight', { hidden: true });
  el.byHand = h('section.tb-byhand', { hidden: true });
  el.choice = h('section.tb-choice', { hidden: true }, h('p.tb-ctext'), h('button.tb-btn.primary.tb-cbtn', { type: 'button', text: 'Choose…', dataset: { act: 'choose' } }));
  el.stack = h('section.tb-stack', { dataset: { drop: 'stack' } }, h('div.tb-stacklist'), h('div.tb-stackdrop', { text: 'Drop to cast' }));
  el.side = h('div.tb-side', {}, el.choice, el.stack, el.fight, el.byHand, el.recent, el.log);
  el.piles = h('section.tb-mypiles');
  const label = (main, sub = '') => [h('span.tb-act-label', {}, h('span.tb-act-main', { text: main }), h('span.tb-act-sub', { text: sub })), h('kbd')];
  el.action = h('section.tb-actions', {},
    h('div.tb-quiet', { hidden: true }, h('b'), h('span')),
    h('button.tb-tool.tb-adjdmg', { type: 'button', dataset: { act: 'adjust-damage' }, hidden: true, title: 'Change how much damage each creature and player took, until combat moves on', text: 'Adjust damage' }),
    h('button.tb-tool.tb-endturn', { type: 'button', dataset: { act: 'endTurn' } }, h('span', { text: 'End turn' }), h('kbd')),
    h('button.tb-tool.tb-second', { type: 'button', hidden: true }, h('span'), h('kbd')),
    h('button.tb-actbtn', { type: 'button', dataset: { act: 'primary' } }, ...label('')));
  // The answer bar, over the hand: only there while something waits for your answer
  el.answer = h('div.tb-window.tb-answer', { hidden: true, role: 'group', 'aria-label': 'Your answer' },
    h('div.tb-wring', { role: 'timer', html: '<svg viewBox="0 0 44 44" aria-hidden="true"><circle class="track" cx="22" cy="22" r="19"/><circle class="left" cx="22" cy="22" r="19" pathLength="100"/></svg><b></b>' }),
    h('span.tb-wtext', { hidden: true }),
    h('button.tb-wcounter', { type: 'button', dataset: { act: 'counter' }, hidden: true }, h('span.tb-wlabel', { text: 'Counter it' }), h('span.tb-wcost'), h('kbd')),
    h('button.tb-whold', { type: 'button', dataset: { act: 'hold' } }, h('span', { text: 'Hold' }), h('kbd')),
    h('button.tb-wpass', { type: 'button', dataset: { act: 'pass' } }, h('span', { text: 'Pass' }), h('kbd')));
  el.railhead = h('header.tb-railhead', {},
    h('div.tb-tablename', {}, h('span.tb-tn-code'), h('span.tb-tn-k')),
    h('button.tb-iconbtn.tb-logbtn', { type: 'button', dataset: { act: 'toggle-log' }, title: 'Chat and log', 'aria-label': 'Chat and log', 'aria-expanded': 'false', html: ICON.chat }),
    h('button.tb-iconbtn.tb-wikibtn', { type: 'button', dataset: { wiki: 'search' }, title: `Rules wiki (${/Mac|iPhone|iPad/.test(navigator.platform || '') ? '⌘K' : 'Ctrl+K'})`, 'aria-label': 'Rules wiki', html: ICON.book }),
    h('button.tb-iconbtn.tb-setbtn', { type: 'button', dataset: { act: 'settings' }, title: 'Settings', 'aria-label': 'Settings', html: ICON.gear }),
    h('button.tb-iconbtn.tb-menubtn', { type: 'button', dataset: { act: 'table-menu' }, title: 'Menu', 'aria-label': 'Table menu', html: ICON.more }));
  el.rail.append(el.railhead, el.side, el.piles, el.action);
  root.append(el.felt, el.opps, el.mid, el.myField, el.bf, el.ladder, el.plate, el.command, el.handZone, el.hand, el.handBar, el.flashback, el.answer, el.rail, el.over);
  if (replay) { root.classList.add('replay'); ctx.replay = true; }
  const coach = mountCoach(root); // a practice game's tips (coach-data.js)
  ctx.el = el;

  const ui = makeUI(ctx);
  ctx.ui = ui;

  // ---------- the table's parts (table-*.js) ----------
  // Each installs its functions on tp; what they share with this function goes through tp too.
  const tp = {};
  installCombat(tp, { ctx, el, root, ui });
  installSeats(tp, { ctx, openCardMenu });
  installLayout(tp, { ctx, el, root });
  installPanels(tp, { ctx, el, ensureNode, root });
  installFx(tp, { ctx, el, root, ui });
  installInput(tp, { ctx, el, onReport, root, ui });
  const { SVGNS, allAttack, applyScale, attackOptions, buildPlate, bumpLife, clickPile, counterNow, damagePanel, discardDown, drawAim, drawCombatLines, drawTargets, eventEffects, handUids, isCommander, layout, layoutHandNodes, makePile, makeSounds, markCombat, markStackSource, onBlurSel, onFxOver, onKey, onKeyUp, onShiftUp, openEmblem, openSettings, opponents, outSweep, pileBump, pileRect, plateFor, primary, renderAction, renderLadder, renderLog, renderStack, reportProblem, selectAttacker, selfId, selfPlayer, setHandHover, setPileHover, shortcutsHelp, staggerUntap, takeBack, toggleAttack, toggleFull, toggleSkip, toggleStop, updatePile, updatePlate } = tp;
  ctx.closeTransient = () => { ui.closeMenu(); tp.tapHand?.(null); ctx.preview?.closePreviews?.(); hideFallbackPreview(); };

  // ---------- drag and drop ----------
  const drag = makeDrag(ctx, {
    accepts(payload, t) {
      const zone = t.dataset.drop;
      if (!ctx.me) return false;
      if (t.dataset.owner && t.dataset.owner !== ctx.me) return false;
      if (zone === payload.from && zone !== 'hand' && zone !== 'peek') return false;
      if (zone === 'peek') return payload.from === 'peek';
      if (zone === 'command') return !!ctx.state.objects[payload.uid]?.isCommander;
      // a card on the battlefield is a target only for equipment dragged onto a creature it can equip
      if (zone === 'card') return !!equipFor(payload, t.dataset.uid);
      return true;
    },
    onOver(payload, t, e) {
      if (payload.from === 'hand') {
        const gap = t?.dataset.drop === 'hand' ? gapIndex(e.clientX, ctx.handGeom || {}, handUids().length - 1) : null;
        if (gap !== ctx.handGap) { ctx.handGap = gap; layoutHandNodes(); }
      }
      if (payload.from === 'peek') ctx.overlays?.peekOver?.(payload, t, e);
    },
    onEnd() { if (ctx.handGap != null) { ctx.handGap = null; layoutHandNodes(); } },
    onDrop(payload, t, info, e) {
      const zone = t.dataset.drop;
      const { uid } = payload;
      if (zone === 'hand' && payload.from === 'hand') {
        const order = handUids().filter((u) => u !== uid);
        const i = gapIndex(e.clientX, ctx.handGeom || {}, order.length);
        order.splice(i, 0, uid);
        saveHandOrder(ctx, order);
        ctx.handGap = null;
        layoutHandNodes();
        return true;
      }
      if (zone === 'card') {
        const ab = equipFor(payload, t.dataset.uid);
        if (!ab) return false;
        if (!ab.ok) { ctx.ui.toast(`Can't equip now: ${ab.why || `not enough mana for ${ab.cost}`}`, { kind: 'error' }); return false; }
        ctx.send({ type: 'activate', uid, index: ab.index, targets: [t.dataset.uid] });
        return true;
      }
      if (zone === 'peek') return ctx.overlays?.peekDrop?.(payload, t, e);
      if (payload.from === 'peek') ctx.overlays?.peekForget?.(uid);
      if (zone === 'library') { moveObj(ctx, uid, 'library', { index: info.index ?? 0 }); return true; }
      // an instant or sorcery dropped on the battlefield is cast: it goes on the stack
      let to = zone;
      if (zone === 'battlefield' && payload.from !== 'battlefield') {
        const c = cardOf(ctx.state, ctx.state.objects[uid]);
        if (c && !ctx.state.objects[uid]?.token && !isPermanentCard(c) && !c.isToken) to = 'stack';
      }
      // a land you can't play now goes back to your hand (Shift-drag: put it there by an effect)
      if (to === 'battlefield' && payload.from === 'hand' && isLand(cardOf(ctx.state, ctx.state.objects[uid]))) {
        if (e.shiftKey && !noHands(ctx)) { moveObj(ctx, uid, 'battlefield', { free: true }); return true; }
        const l = landNow(ctx, uid);
        if (!l.ok) { ctx.ui.toast(`Lands are played ${l.why}${noHands(ctx) ? '' : ' (right-click: Play anyway; Shift-drag: put it there by an effect)'}`, { kind: 'error' }); return false; }
      }
      // a spell you can't pay for goes back to your hand
      if (needsCast(ctx, uid, to) && !canCast(ctx, uid) && !(to === 'battlefield' && backLand(ctx, uid)?.now)) {
        const name = cardName(cardOf(ctx.state, ctx.state.objects[uid]));
        const why = whyNotCast(ctx, uid);
        ctx.ui.toast(why?.timing ? `${name} can be cast ${why.text}${noHands(ctx) ? '' : ' (right-click: Cast anyway)'}` : `Not enough mana for ${name}`, { kind: 'error' });
        return false;
      }
      moveObj(ctx, uid, to, { manual: e.shiftKey });
      return true;
    },
  }); tp.drag = drag;
  ctx.drag = drag;
  // The Equip ability of a dragged permanent that can target this creature (or null).
  function equipFor(payload, target) {
    if (payload.from !== 'battlefield' || !target || target === payload.uid) return null;
    const abs = ctx.state.mana?.abilities?.[payload.uid] || [];
    return abs.find((ab) => /^Equip\b/.test(ab.text) && ab.targets?.includes(target)) || null;
  }

  // ---------- previews ----------
  let fbPrev = null, fbTimer = null;
  function hideFallbackPreview() { clearTimeout(fbTimer); fbPrev?.remove(); fbPrev = null; }
  function upgradeHover(node) {
    if (!node._pv && node._getCard && ctx.preview?.attachHoverPreview) { node._pv = true; ctx.preview.attachHoverPreview(node, node._getCard, { extra: () => liveInfo(node.dataset.uid) }); }
  }
  // what a permanent is now, for its previews: live P/T and abilities, and every effect on it
  function liveInfo(uid) {
    const obj = ctx.state?.objects?.[uid];
    const card = obj && cardOf(ctx.state, obj);
    if (!card || (obj.faceDown && obj.controller !== ctx.me)) return { keywords: false };
    const onBf = ctx.state.zones?.battlefield?.includes(uid) && !obj.faceDown;
    if (!onBf || !obj.live) return {};
    return { effects: obj.effects || [], now: { power: obj.live.power, toughness: obj.live.toughness, printed: printedPT(card, obj.face || 0), keywords: obj.live.keywords || [], gained: gainedKeywords(card, obj) } };
  }
  ctx.liveInfo = liveInfo;
  function hoverPreview(node, getCard) {
    node._getCard = getCard;
    upgradeHover(node);
    node.addEventListener('pointerenter', () => {
      if (node._pv || drag.active || root.classList.contains('pv-hover-off')) return;
      clearTimeout(fbTimer);
      fbTimer = setTimeout(() => {
        if (drag.active || ui.menuOpen) return;
        const c = getCard(); if (!c) return;
        hideFallbackPreview();
        const r = node.getBoundingClientRect();
        fbPrev = h('div.tb-hoverprev');
        const card = renderCard(c, { size: 'hover', face: ctx.state.objects[node.dataset.uid]?.face || 0 });
        fbPrev.append(card);
        root.append(fbPrev);
        const w = card.getBoundingClientRect();
        const x = r.right + 12 + w.width < innerWidth ? r.right + 12 : r.left - w.width - 12;
        fbPrev.style.left = `${x}px`; fbPrev.style.top = `${clamp(r.top + r.height / 2 - w.height / 2, 8, innerHeight - w.height - 8)}px`;
      }, 300);
    });
    node.addEventListener('pointerleave', hideFallbackPreview);
    node.addEventListener('pointerdown', hideFallbackPreview);
  }

  function openCardMenu(uid, anchor) {
    const obj = ctx.state.objects[uid];
    const card = cardOf(ctx.state, obj);
    let actions = objectActions(ctx, uid);
    // a planeswalker's loyalty abilities replace the loose "Draw 2 (from its text)" helpers
    if (actions.some((a) => a.loyalty != null)) actions = actions.filter((a) => a.group !== 'card');
    hideFallbackPreview();
    const shown = card && !(obj.faceDown && obj.controller !== ctx.me && obj.owner !== ctx.me) ? card : null;
    if (shown && ctx.preview?.openPreview) {
      // a permanent's preview shows its loyalty now, in the shield
      const live = shown && obj.counters?.loyalty != null && ctx.state.zones?.battlefield?.includes(uid) ? { ...shown, loyalty: obj.counters.loyalty } : shown;
      // and what it is now: live P/T and abilities, and every effect on it with where it came from
      const info = liveInfo(uid);
      ctx.preview.openPreview(live, { anchor, face: obj.face || 0, actions, effects: info.effects || null, now: info.now || null });
      return;
    }
    if (!actions.length && !shown) return;
    const prev = shown ? renderCard(shown, { size: 'hover', face: obj.face || 0 }) : null;
    ui.openMenu(actions, anchor, { title: shown ? cardName(shown, obj.face || 0) : 'Face-down card', card: prev });
  }
  ctx.openCardMenu = openCardMenu;

  // ---------- keyed nodes ----------
  function ensureNode(uid, zone) {
    let n = ctx.nodes.get(uid);
    if (!n) {
      n = makeObjNode(ctx, uid);
      n.dataset.zone = zone;
      ctx.nodes.set(uid, n);
      n.addEventListener('pointerenter', (e) => { if (e.pointerType === 'touch') return; ctx.hoverUid = uid; if (n.dataset.zone === 'hand') setHandHover(uid); else if (n._group) setPileHover(n._group); });
      n.addEventListener('pointerleave', (e) => { if (e.pointerType === 'touch') return; if (ctx.hoverUid === uid) ctx.hoverUid = null; if (n.dataset.zone === 'hand') setHandHover(null, uid); else if (n._group) setPileHover(null, n._group); });
      n.addEventListener('click', (e) => { if (e.button === 0) clickNode(uid, n, e); });
      n.addEventListener('dblclick', (e) => { if (n.dataset.zone === 'hand' && ctx.me) { tp.tapHand(null); playFromHand(ctx, uid, { manual: e.shiftKey }); } });
      n.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        // right-click a keyword icon on the card: what that keyword means (the glossary), not the card menu
        const kw = e.target.closest?.('.kwi[data-kw], .kwi[data-kw-more]');
        if (kw && ctx.preview?.openGlossary) { e.stopPropagation(); ctx.preview.openGlossary(kw.dataset.kw || kw.dataset.kwMore.split('|')[0], { anchor: kw }); return; }
        openCardMenu(uid, n.querySelector('.tb-face') || n);
      });
      drag.bind(n, () => {
        const o = ctx.state.objects[uid];
        if (!o || !ctx.me) return null;
        const z = n.dataset.zone;
        if (z === 'hand') return { uid, from: 'hand' };
        if ((z === 'battlefield' || z === 'stack') && (o.controller === ctx.me)) return { uid, from: z };
        return null;
      });
      if (zone === 'battlefield' || zone === 'stack') hoverPreview(n, () => { const o = ctx.state.objects[uid]; return o && !(o.faceDown && o.controller !== ctx.me) ? cardOf(ctx.state, o) : null; });
    }
    n.dataset.zone = zone;
    return n;
  }

  function clickNode(uid, n, e) {
    const st = ctx.state;
    const o = st.objects[uid];
    const touch = byTouch();
    // a finger can't hover: a tap raises a card in hand, and one on the stack opens it
    if (touch && o && n.dataset.zone === 'hand') { if (ctx.handTapped !== uid) tp.tapHand(uid); return; }
    if (touch && o && n.dataset.zone === 'stack') { openCardMenu(uid, n); return; }
    if (!o || !ctx.me || n.dataset.zone !== 'battlefield') return;
    const c = st.combat, step = st.turn?.step;
    const creature = isCreatureObj(cardOf(st, o), o);
    // declare attackers: click your creatures to toggle them
    // (Shift-click: pick several, then let go of Shift to send them all at one target)
    if (c && step === 'attackers' && !c.declared && st.turn.active === ctx.me && o.controller === ctx.me && creature) return e?.shiftKey ? selectAttacker(uid) : toggleAttack(uid);
    // declare blockers: click one of your creatures, then the attacker it blocks
    if (c && step === 'blockers' && c.declared && c.defenders?.includes(ctx.me) && !c.blocksDone?.includes(ctx.me)) {
      if (tp.clickBlock(uid)) return;
    }
    // a planeswalker isn't tapped: clicking it opens it, its loyalty abilities ready to click
    if (/\bPlaneswalker\b/.test(objType(cardOf(st, o), o)) && !creature && !o.faceDown) { openCardMenu(uid, n); return; }
    // a finger on anything a tap wouldn't use: read it (theirs, or yours that makes no mana)
    if (touch && (o.controller !== ctx.me || !isLand(cardOf(st, o)) && (!st.mana?.sources?.[uid] || st.mana.sources[uid].creature))) { openCardMenu(uid, n); return; }
    // otherwise: tap or untap your own (a pile taps its top untapped member)
    if (o.controller === ctx.me) tapObj(ctx, uid);
  }
  ctx.attackOptions = attackOptions;
  ctx.toggleAttack = toggleAttack;

  // Shift-click: gather attackers, then on letting go of Shift choose one target for all of them.
  ctx.attackSel = new Set();
  document.addEventListener('keyup', onShiftUp);
  window.addEventListener('blur', onBlurSel);
  el.lines = document.createElementNS(SVGNS, 'svg');
  el.lines.classList.add('tb-combatlines');
  el.lines.innerHTML = '<g class="tb-arrows"></g><g class="tb-aimlayer"></g>';
  const [arrowLayer, aimLayer] = el.lines.children; tp.arrowLayer = arrowLayer; tp.aimLayer = aimLayer;
  el.bf.append(el.lines);
  // Target arrows: from the top spell or ability on the stack (or the one hovered in the stack panel)
  // to each permanent, spell or player it targets, in its controller's colour, with a crosshair on
  // the stack end. Drawn above the rail so they leave the stack panel cleanly.
  el.targetLines = document.createElementNS(SVGNS, 'svg');
  el.targetLines.classList.add('tb-targetlines');
  root.insertBefore(el.targetLines, el.over);
  ctx.stackHover = null;
  // Choosing targets on the table: an arrow from the card doing the choosing to the pointer, snapped
  // to the option under it (the glowing cards and plates), so it reads which card is aiming at what.
  tp.aimAt = null; // { x, y, el } in root coordinates; el: the option under the pointer
  ctx.drawAim = () => {
    if (!ctx.aimSource) tp.aimAt = null;
    for (const x of root.querySelectorAll('.tb-obj.tb-aimsrc')) if (x.dataset.uid !== ctx.aimSource) x.classList.remove('tb-aimsrc');
    ctx.nodes.get(ctx.aimSource)?.classList.add('tb-aimsrc');
    drawTargets();
  };
  root.addEventListener('pointermove', (e) => {
    if (!ctx.aimSource) { if (tp.aimAt) { tp.aimAt = null; drawTargets(); } return; }
    const rr = root.getBoundingClientRect();
    const over = e.target.closest?.('.tb-obj.tb-pickable, .tb-plate.tb-pickable') || null;
    tp.aimAt = { x: e.clientX - rr.left, y: e.clientY - rr.top, el: over };
    drawTargets();
  });
  el.stack.addEventListener('pointerover', (e) => {
    const u = e.target.closest?.('.tb-stackitem')?.querySelector('.tb-obj[data-uid]')?.dataset.uid || null;
    if (u !== ctx.stackHover) { ctx.stackHover = u; drawTargets(); markStackSource(); }
  });
  el.stack.addEventListener('pointerleave', () => { if (ctx.stackHover) { ctx.stackHover = null; drawTargets(); markStackSource(); } });

  tp.aim = null;
  root.addEventListener('pointermove', (e) => {
    if (!ctx.blockPick) { if (tp.aim) { tp.aim = null; drawAim(); } return; }
    const r = el.bf.getBoundingClientRect();
    const node = e.target.closest?.('.tb-obj.block-target');
    tp.aim = { x: e.clientX - r.left, y: e.clientY - r.top, target: node?.dataset.uid || null };
    drawAim();
  });

  tp.handHoverTimer = null;
  tp.pileTimer = null;

  // ---------- seats ----------
  const seatEls = new Map(); tp.seatEls = seatEls; // opponent pid -> { seat, bar, field, plate parts }

  // ---------- render ----------
  function render(events) {
    const { state } = ctx;
    const before = events?.length ? snapshot(ctx) : null;
    if (before && events.some((e) => e.type === 'turn')) staggerUntap(state);
    root.dataset.phase = state.phase;
    el.railhead.querySelector('.tb-tn-code').textContent = state.code || '';
    // in a best-of-three match the game and the score (mine first) stand where "Table" does
    const mt = state.match, tk = el.railhead.querySelector('.tb-tn-k');
    const byMe = mt ? [...state.players].sort((x, y) => (y.id === ctx.me) - (x.id === ctx.me)) : [];
    tk.textContent = mt ? `Game ${mt.games.length + (state.phase === 'ended' ? 0 : 1)}, ${byMe.map((p) => mt.wins[p.id] || 0).join('–')}` : '';
    tk.title = mt ? `Best of ${mt.bestOf}, game ${mt.games.length + (state.phase === 'ended' ? 0 : 1)}: ${byMe.map((p) => `${p.name} ${mt.wins[p.id] || 0}`).join(', ')}` : '';
    root.classList.toggle('spectator', !ctx.me);
    root.classList.toggle('no-hands', noHands(ctx));

    // opponent seats
    const opps = opponents();
    for (const [pid, s] of seatEls) if (!opps.some((p) => p.id === pid)) { ro.unobserve(s.field); s.seat.remove(); seatEls.delete(pid); if (ctx.zoomPid === pid) ctx.zoomPid = null; }
    opps.forEach((p, i) => {
      let s = seatEls.get(p.id);
      if (!s) {
        const parts = buildPlate(p.id, false);
        const field = h('div.tb-field', { dataset: { pid: p.id } });
        const seat = h('section.tb-seat', { dataset: { pid: p.id } }, parts.plate, field, parts.foot, h('button.tb-zoom', { type: 'button', dataset: { act: 'zoom', pid: p.id }, title: 'Zoom (Esc to return)', html: '<svg viewBox="0 0 24 24" class="tb-ico"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>' }));
        s = { seat, field, parts };
        seatEls.set(p.id, s);
        ro.observe(field); // strips resize (zoom, players leaving) without the window changing
      }
      if (el.opps.children[i] !== s.seat) el.opps.insertBefore(s.seat, el.opps.children[i] || null);
      s.seat.style.setProperty('--seat', playerColour(state, p.id));
      s.seat.classList.toggle('active', state.turn?.active === p.id);
      layMat(s.field, p.playmat);
      const home = opps.length > 1 ? s.parts.foot : s.parts.plate; // their piles: in the plate, or with several opponents at the foot of the panel
      if (s.parts.minipiles.parentNode !== home) home.append(s.parts.minipiles);
      const corner = opps.length > 1 ? s.seat : s.parts.plate;
      if (s.parts.badge.parentNode !== corner) corner.append(s.parts.badge);
      updatePlate(s.parts, p);
    });

    // my plate + piles
    const selfP = state.players.find((p) => p.id === selfId());
    layMat(el.myField, selfP?.playmat);
    if (selfP) {
      if (!ctx.myParts || ctx.myParts.pid !== selfP.id) {
        ctx.myParts = { ...buildPlate(selfP.id, true), pid: selfP.id };
        el.plate.replaceChildren(ctx.myParts.plate);
        el.piles.replaceChildren(...['library', 'graveyard', 'exile'].map((z) => makePile(selfP.id, z, false)));
        el.command.replaceChildren(makePile(selfP.id, 'command', false));
      }
      updatePlate(ctx.myParts, selfP);
      for (const pile of el.piles.children) updatePile(pile, selfP.id, pile.dataset.pile);
      const cmd = el.command.firstChild;
      updatePile(cmd, selfP.id, 'command');
      tp.sayCommander(cmd, selfP);
    }

    // permanents
    const live = new Set();
    for (const uid of state.zones.battlefield) {
      const o = state.objects[uid];
      if (!o) continue;
      const n = ensureNode(uid, 'battlefield');
      fillObjNode(ctx, n, o, 'battlefield');
      n.style.setProperty('--seat', playerColour(state, o.controller));
      upgradeHover(n);
      if (n.parentNode !== el.bf) el.bf.append(n);
      live.add(uid);
    }
    syncDungeons(ctx, el.bf, hoverPreview);
    // hand
    for (const uid of handUids()) {
      const o = state.objects[uid];
      if (!o) continue;
      const n = ensureNode(uid, 'hand');
      fillObjNode(ctx, n, o, 'hand');
      n.classList.toggle('revealed', !!o.revealedTo?.length);
      if (n.parentNode !== el.hand) el.hand.append(n);
      live.add(uid);
    }
    // stack
    renderStack(live);
    // drop nodes that left
    // a card that leaves while hovered takes its hover preview with it (a removed node gets no mouseleave)
    for (const [uid, n] of ctx.nodes) if (!live.has(uid)) {
      if (ctx.hoverUid === uid) { ctx.hoverUid = null; hideFallbackPreview(); n.dispatchEvent(new MouseEvent('mouseleave')); }
      n.remove(); ctx.nodes.delete(uid);
    }
    if (ctx.handHover && !live.has(ctx.handHover)) ctx.handHover = null;
    if (ctx.handTapped && (!live.has(ctx.handTapped) || ctx.nodes.get(ctx.handTapped)?.dataset.zone !== 'hand')) { ctx.handTapped = null; ctx.handHover = null; }

    tp.showAhead();
    markCombat();
    renderLadder();
    tp.renderSide(events); // first: it notices a card to do by hand, which changes the buttons
    renderAction();
    renderLog();
    layout();
    renderOverlays(ctx);
    ui.refreshPick(); // nodes made or moved this update keep their glow while a choice is open
    if (before) playEvents(ctx, before, events, { pileRect, pileBump, playerRect: (pid) => plateFor(pid)?.getBoundingClientRect() || null });
    if (before) {
      const fought = events.some((e) => e.type === 'combatDamage' && !e.adjusted);
      const diff = diffState(ctx.shownState, state, { me: ctx.me, events });
      playFeedback(ctx, diff, { plateFor, delay: fought ? 420 : 0 });
      outSweep(diff.eliminated); // before eventEffects, so the next turn's band waits for it
    }
    makeSounds(ctx.shownState, state, events || []);
    ctx.shownState = state;
    if (events?.length) eventEffects(events);
    if (before && events?.length) showRolls(ctx, events);
  }

  tp.pressedAt = -Infinity; tp.heldUntil = 0; // the big button: when you last pressed it (the change that follows is your own doing), and until when it takes no press
  const EMOTE_TEXT = { nice: 'Nice!', thinking: 'Thinking…', oops: 'Oops', gg: 'Good game' }; tp.EMOTE_TEXT = EMOTE_TEXT;

  el.log.querySelector('.tb-chat').addEventListener('submit', (e) => {
    e.preventDefault();
    const inp = el.log.querySelector('.tb-chatin');
    const text = inp.value.trim().slice(0, 200);
    if (text) ctx.send({ type: 'chat', text });
    inp.value = '';
  });
  // right-click a log line with a card: preview it
  el.log.querySelector('.tb-loglist').addEventListener('contextmenu', (e) => {
    const line = e.target.closest('[data-card]');
    if (!line) return;
    e.preventDefault();
    const c = ctx.state.cards[line.dataset.card];
    if (c && ctx.preview?.openPreview) ctx.preview.openPreview(c, { anchor: line });
    else if (c) ui.openMenu([], line, { title: cardName(c), card: renderCard(c, { size: 'hover' }) });
  });
  // a player hit by combat damage: their plate shakes and a red number floats up
  ctx.hitPlayer = (pid, n, delay) => {
    const p = plateFor(pid);
    if (!p) return;
    p.animate([{ translate: '0 0' }, { translate: '-6px 0', filter: 'brightness(1.5)', offset: 0.2 }, { translate: '5px 0', offset: 0.45 }, { translate: '-2px 0', offset: 0.7 }, { translate: '0 0' }], { duration: 380, delay }); // translate, not transform: a duel plate is centred with one
    const r = p.getBoundingClientRect();
    const f = h('div.tb-dmgfloat', { text: `−${n}` });
    f.style.left = `${r.left + r.width / 2}px`; f.style.top = `${r.top + r.height / 2}px`;
    root.append(f);
    f.animate([{ opacity: 0, transform: 'translate(-50%, -50%) scale(.6)' }, { opacity: 1, transform: 'translate(-50%, -90%) scale(1.25)', offset: 0.25 }, { opacity: 0, transform: 'translate(-50%, -220%) scale(1)' }], { duration: 1100, delay, easing: 'ease-out', fill: 'both' }).onfinish = () => f.remove();
  };
  ctx.pileRect = pileRect;
  document.addEventListener('pointerover', onFxOver);

  function showLog(open, tab = ctx.logTab) {
    ctx.logOpen = open; ctx.logTab = tab;
    renderLog();
    const l = el.log.querySelector('.tb-loglist'); l.scrollTop = l.scrollHeight;
    if (open && tab === 'chat' && !byTouch() && ctx.me) el.log.querySelector('.tb-chatin').focus({ preventScroll: true });
  }

  // ---------- clicks (delegated) ----------
  root.addEventListener('click', (e) => {
    const t = e.target.closest('[data-act]');
    if (!t || !root.contains(t)) return;
    const act = t.dataset.act;
    const st = ctx.state;
    switch (act) {
      case 'life': return bumpLife(t.dataset.pid, Number(t.dataset.d) * (e.shiftKey ? 5 : 1));
      case 'cmd': return ctx.me && ctx.send({ type: 'cmdDamage', pid: t.dataset.pid, from: t.dataset.from, delta: 1 });
      case 'mana': return ctx.me && ctx.send({ type: 'mana', color: t.dataset.c, delta: 1 });
      case 'poison': return ctx.me && ctx.send({ type: 'counter', pid: t.dataset.pid, kind: 'poison', delta: 1 });
      case 'emblem': return openEmblem(t.dataset.pid, Number(t.dataset.i), t);
      case 'player-menu': if (ctx.me && !playerActions(ctx, t.dataset.pid).length) return sayNoHands(ctx); return ctx.me && ui.openMenu(playerActions(ctx, t.dataset.pid), t, { title: st.players.find((p) => p.id === t.dataset.pid)?.name });
      case 'pile': return clickPile(t);
      case 'toggle-log': return showLog(!(ctx.logOpen && ctx.logTab === 'chat'), 'chat');
      case 'full-log': return showLog(true, 'log');
      case 'log-tab': return showLog(true, t.dataset.tab);
      case 'choose': return tp.openChoice();
      case 'emote': return ctx.send({ type: 'emote', kind: t.dataset.kind });
      case 'undo': return takeBack();
      case 'endTurn': return ctx.send({ type: 'endTurn' });
      case 'primary': return primary();
      case 'second': return tp.second();
      case 'byhand': return tp.byHandDo(t.dataset.do, t);
      case 'allAttack': return allAttack();
      case 'adjust-damage': if (st.priority?.mine && st.priority.step) ctx.send({ type: 'hold' }); return damagePanel(st.combat?.damage); // the window waits while you adjust
      case 'resolve': return resolveStackObj(ctx, t.dataset.uid);
      case 'pass': return ctx.send({ type: 'pass' });
      case 'discard': return discardDown();
      case 'hold': return ctx.send({ type: 'hold' });
      case 'counter': return counterNow(e?.shiftKey);
      case 'stop': return toggleStop(t.dataset.step);
      case 'turn-panel': return el.ladder.classList.toggle('shown'); // a phone: the whole turn, over the table
      case 'phase': return tp.openPhase(t.dataset.phase);
      case 'fullControl': return toggleFull();
      case 'autoSkip': return toggleSkip();
      case 'stopPassing': return ctx.send({ type: 'stops', passing: false });
      case 'hand-play': { const uid = ctx.handTapped; tp.tapHand(null); return uid && playFromHand(ctx, uid); }
      case 'hand-read': { const uid = ctx.handTapped; return uid && openCardMenu(uid, ctx.nodes.get(uid)); }
      case 'zoom': ctx.zoomPid = ctx.zoomPid === t.dataset.pid ? null : t.dataset.pid; ctx.userZoom = ctx.zoomPid; layout(); return;
      case 'settings': return openSettings();
      case 'table-menu': return ui.openMenu([
        ...(ctx.me && st.phase === 'playing' ? [{ label: st.undo?.canAsk && !st.undo.mine && !ctx.lifePending.size ? 'Ask to take back' : 'Take back last action', icon: ICON.back, key: tp.kb('undo'), disabled: !(ctx.lifePending.size || st.undo?.mine || st.undo?.canAsk), run: () => takeBack() }] : []),
        { label: 'Settings', icon: ICON.gear, run: () => openSettings() },
        { label: 'Keyboard shortcuts', icon: ICON.keys, run: () => shortcutsHelp() },
        { label: 'Rules wiki', icon: ICON.book, run: () => import('../wiki.js').then((m) => m.openWiki({ tab: 'search' })) },
        ...(onPlayers && st.players.some((p) => p.account && p.id !== ctx.me) ? [{ label: 'Players and friends', icon: ICON.people, run: () => onPlayers() }] : []),
        ...(document.fullscreenEnabled ? [{ label: document.fullscreenElement ? 'Leave full screen' : 'Full screen', icon: ICON.full, run: () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => {})) }] : []),
        ...(ctx.me && onReport ? [{ label: 'Report a problem', icon: ICON.help, group: 'end', run: () => reportProblem() }] : []),
        { label: st.phase === 'playing' && ctx.me ? 'Leave table' : 'Back to lobby', icon: ICON.door, group: 'end', run: () => ctx.onLeave() },
        ...(ctx.me && st.phase === 'playing' && !selfPlayer()?.lost && !selfPlayer()?.conceded ? [{ label: 'Concede', icon: ICON.close, danger: true, group: 'end', run: async () => { if (await ui.confirm('Concede this game?', 'Concede', { danger: true, sub: st.players.length > 2 ? 'The others play on; you can stay and watch.' : `${st.players.find((p) => p.id !== ctx.me)?.name || 'Your opponent'} wins.` })) ctx.send({ type: 'concede' }); } }] : []),
      ], t, { align: 'end', cls: 'tb-tablemenu' });
      default: return undefined;
    }
  });
  root.addEventListener('contextmenu', (e) => {
    const t = e.target.closest('[data-act]');
    if (!t || !ctx.me) return;
    if (t.dataset.act === 'cmd') { e.preventDefault(); ctx.send({ type: 'cmdDamage', pid: t.dataset.pid, from: t.dataset.from, delta: -1 }); }
    if (t.dataset.act === 'mana') { e.preventDefault(); ctx.send({ type: 'mana', color: t.dataset.c, delta: -1 }); }
    if (t.dataset.act === 'poison') { e.preventDefault(); ctx.send({ type: 'counter', pid: t.dataset.pid, kind: 'poison', delta: -1 }); }
    if (t.dataset.act === 'life') { e.preventDefault(); bumpLife(t.dataset.pid, -Number(t.dataset.d)); }
    if (t.dataset.act === 'player-menu') { e.preventDefault(); const items = playerActions(ctx, t.dataset.pid); if (ctx.me) { if (items.length) ui.openMenu(items, t); else sayNoHands(ctx); } }
  });
  // click on an opponent strip's empty field zooms it (free-for-all)
  el.opps.addEventListener('click', (e) => {
    if (seatEls.size < 2 || e.target.closest('[data-act], .tb-obj')) return;
    const seat = e.target.closest('.tb-seat');
    if (seat && (e.target.closest('.tb-field') || seat.classList.contains('collapsed'))) { ctx.zoomPid = ctx.zoomPid === seat.dataset.pid ? null : seat.dataset.pid; ctx.userZoom = ctx.zoomPid; layout(); }
  });
  // the bf layer sits above the fields: route clicks on empty felt through
  el.bf.addEventListener('click', (e) => { if (e.target === el.bf) { /* nothing */ } });
  document.addEventListener('keydown', onKey);
  document.addEventListener('keyup', onKeyUp);
  // a tap beside a raised card only puts it down: what lies under the finger isn't pressed too (a button is)
  let puttingDown = false;
  root.addEventListener('pointerdown', (e) => {
    puttingDown = !!ctx.handTapped && !e.target.closest('.tb-handbar, .tb-handlayer .tb-obj');
    if (!puttingDown) return;
    tp.tapHand(null);
    if (e.target.closest('button:not(.tb-turnchip)') || root.classList.contains('tb-picking')) puttingDown = false;
  }, true);
  root.addEventListener('click', (e) => { if (puttingDown) { puttingDown = false; e.stopPropagation(); e.preventDefault(); } }, true);
  root.addEventListener('pointerdown', (e) => { if (!e.target.closest('.tb-ladder, .tb-turnchip')) el.ladder.classList.remove('shown'); if (!e.target.closest('.tb-menu')) ui.closeMenu(); finishAll(); }, true);

  // ---------- settings & resize ----------
  const onSettings = (fresh) => {
    ctx.settings = readSettings(fresh && typeof fresh === 'object' && !(fresh instanceof Event) ? fresh : ctx.settingsApi?.getSettings?.());
    if (ctx.state) { layout(); renderAction(); tellAsks(); }
  };
  window.addEventListener('storage', onSettings);
  window.addEventListener('mtg:settings', onSettings);
  let unsubSettings = null;
  if (ctx.settingsApi?.onSettingsChange) unsubSettings = ctx.settingsApi.onSettingsChange(onSettings);
  else import('../settings.js').then((m) => { if (!destroyed && m?.onSettingsChange) { ctx.settingsApi = { ...m, ...ctx.settingsApi }; unsubSettings = m.onSettingsChange(onSettings); } }).catch(() => { /* standalone */ });
  let destroyed = false;
  let roFrame = 0;
  // a token's art lookup landed: redraw so tokens on the board swap the placeholder for the art
  let artFrame = 0;
  const unsubTokenArt = onTokenArt(() => { if (destroyed || !ctx.state || artFrame) return; artFrame = requestAnimationFrame(() => { artFrame = 0; if (!destroyed && ctx.state) render(); }); });
  const ro = new ResizeObserver(() => { if (!ctx.state || roFrame) return; roFrame = requestAnimationFrame(() => { roFrame = 0; layout(); }); });
  ro.observe(root);
  // the table never scrolls: a focus or scroll-into-view can still shift an overflow-hidden box
  root.addEventListener('scroll', () => { if (root.scrollTop || root.scrollLeft) root.scrollTo(0, 0); });

  // The server orders my triggers and answers a plain "you may" for me, so it is told when Settings says otherwise (once per change).
  let toldAsks = null;
  function tellAsks() {
    const st = ctx.state, order = ctx.settings.autoOrder === false, may = ctx.settings.askMay === true, want = `${order}|${may}`;
    if (!ctx.me || !st?.stops || st.phase !== 'playing' || (!!st.stops.order === order && !!st.stops.may === may)) { toldAsks = null; return; }
    if (toldAsks === want) return;
    toldAsks = want;
    ctx.send({ type: 'stops', order, may });
  }

  const clock = installClock(ctx, root, ui); // the turn clock

  // ---------- public API ----------
  function update(state, events = []) {
    const prevPhase = ctx.state?.phase;
    // the state says who we are: a spectator has no seat even if the socket gave us an id
    if (state.spectator) ctx.me = null;
    else if (state.you) {
      if (ctx.me && state.driver?.mine && ctx.me !== state.you) { const it = state.driver.pid === state.you && state.players.find((p) => p.id === state.you); ui.toast(it ? `You play ${it.name}’s turn: this is their seat` : 'Back in your own seat for a moment', { ms: 2600, kind: 'turn' }); } // Emrakul, the Promised End
      ctx.me = state.you;
    }
    ctx.cardCache = Object.assign(ctx.cardCache || {}, state.cards || {});
    ctx.state = normalise(state);
    ctx.state.cards = ctx.cardCache;
    try { ctx.preview?.primeCards?.(state.cards || {}); } catch { /* optional */ }
    ctx.settings = readSettings(ctx.settingsApi?.getSettings?.());
    applyScale();
    render(events);
    clock.update();
    tellAsks();
    try { coach.update(ctx.state, ctx.me); } catch (e) { console.error(e); }
    // coin flip announcement at the start
    const st = ctx.state;
    if (st.choosing) ctx.seen.toss = st.choosing;
    if (!ctx.seen.coin && !st.choosing && (st.phase === 'mulligan' || (st.phase === 'playing' && st.turn?.number === 1 && prevPhase === 'mulligan'))) {
      ctx.seen.coin = true;
      const fp = st.players.find((p) => p.id === st.firstPlayer);
      const why = fp && whyFirst(ctx, fp).replace(/^you/, 'You') || 'The coin has spoken';
      if (fp && !root.querySelector('.tb-mull-kicker')) ui.banner(fp.id === ctx.me ? 'You go first' : `${fp.name} goes first`, st.practice ? 'Practice game: tips appear on the right' : why, { coin: !st.practice, ms: 2300 });
    }
    // the discard prompt opens by itself once per cleanup that needs it
    const dkey = st.discard > 0 && st.turn?.active === ctx.me ? `${st.turn.number}` : null;
    if (dkey && ctx.seen.discard !== dkey) { ctx.seen.discard = dkey; discardDown(); }
    if (prevPhase && prevPhase !== 'playing' && st.phase === 'playing' && !ctx.settings.duration) ui.toast(st.turn?.active === ctx.me ? 'Your turn — good luck' : 'The game begins', { ms: 1800, kind: 'turn' });
  }

  function destroy() {
    coach.destroy();
    clock.destroy();
    ctx.preview?.setRelatedActions?.(null);
    document.removeEventListener('keydown', onKey);
    document.removeEventListener('pointerover', onFxOver);
    document.removeEventListener('keyup', onKeyUp);
    document.removeEventListener('keyup', onShiftUp);
    window.removeEventListener('blur', onBlurSel);
    window.removeEventListener('storage', onSettings);
    window.removeEventListener('mtg:settings', onSettings);
    destroyed = true;
    unsubSettings?.();
    ro.disconnect();
    cancelAnimationFrame(roFrame);
    cancelAnimationFrame(artFrame); unsubTokenArt();
    clearTimeout(tp.handHoverTimer); clearTimeout(tp.pileTimer); hideFallbackPreview();
    ui.cancelPick(); ui.closeMenu(); dismissSpotlight();
    ctx.preview?.closePreviews?.();
    for (const v of ctx.lifePending.values()) clearTimeout(v.timer);
    root.remove();
  }

  const toggleLog = () => { showLog(!ctx.logOpen); return !!ctx.logOpen; };
  return { update, destroy, toggleLog, get ctx() { return ctx; } };
}

// fill in anything optional so the renderer can assume the shape
function normalise(s) {
  const st = { ...s };
  st.objects = s.objects || {};
  st.cards = s.cards || {};
  st.players = s.players || [];
  const z = s.zones || {};
  st.zones = { battlefield: z.battlefield || [], stack: z.stack || [], exile: z.exile || [], byPlayer: z.byPlayer || {} };
  st.turn = s.turn || { number: 0, active: null, step: null };
  for (const [uid, o] of Object.entries(st.objects)) if (o && !o.uid) o.uid = uid;
  return st;
}

// used by the table's parts (table-*.js)
export { EMBLEM_ICON, shortSource };
