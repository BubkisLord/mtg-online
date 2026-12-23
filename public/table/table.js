// The game table (Milestone 1: the sandbox). See docs/table-spec.md for the contract.
//
//   const table = mountTable(rootEl, { me, send, preview, onLeave });
//   table.update(state, events);  table.destroy();
//
// Rendering is keyed: every visible object has one node per uid (ctx.nodes) that is moved, not
// rebuilt; plates, piles and panels re-render only the parts whose content changed.
import { renderCard } from '../card-frame.js';
import { h, esc, readSettings, keyName, keyLabel, store, cardOf, isLand, isPermanentCard, isCreature, isCreatureObj, objType, typeOf, cantAttackReason, effectivePT, cardName, playerColour, initials, ICON, manaPipHTML, cardBack, STEPS, STEP_LABEL, COLORS, COLOR_NAME, plural, clamp, printedPT, gainedKeywords } from './util.js';
// An emblem's chip: a small medallion, and the card it came from in a word or two ("Elspeth", not "Elspeth, Sun's Champion")
const EMBLEM_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true" class="tb-ico tb-emblem-ico"><path d="M12 1.5l8.5 4.9v9.8L12 21.1l-8.5-4.9V6.4z" fill="currentColor" fill-opacity=".18" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><path d="M12 6.2l1.7 3.6 3.9.5-2.9 2.7.7 3.9L12 15l-3.4 1.9.7-3.9-2.9-2.7 3.9-.5z" fill="currentColor"/></svg>';
const shortSource = (from) => { const s = String(from || 'Emblem').replace(/ \(.*\)$/, ''); const head = s.split(',')[0].trim(); return head.length > 22 ? `${head.slice(0, 20)}…` : head; };
import { makeObjNode, fillObjNode, cardEl } from './cards.js';
import { onTokenArt } from '../token-art.js';
import { makeUI } from './ui.js';
import { makeDrag } from './drag.js';
import { layoutSeat, fitWidth } from './field.js';
import { orderedHand, saveHandOrder, layoutHand, gapIndex } from './hand.js';
import { castCard, pickPayment, noHands, sayNoHands } from './actions.js';
import { objectActions, libraryActions, opponentLibraryActions, playerActions, moveObj, tapObj, needsCast, canCast, backLand, whyNotCast, landNow, playFromHand, resolveStackObj, zoneOf, targetLabel, tokenActions } from './actions.js';
import { snapshot, playEvents, finishAll } from './anim.js';
import { showRolls } from './dice.js';
import { renderOverlays, whyFirst } from './overlays.js';
import { soundsFor } from './sounds.js';
import { diffState, playFeedback, stackTargetLinks, dismissSpotlight } from './feedback.js';
import { mountCoach } from './coach.js';

// A player's playmat (public/playmats.js) under their half of the table
function layMat(field, id) {
  if ((field.dataset.mat || '') === (id || '')) return;
  field.querySelector(':scope > .pm')?.remove();
  if (id) { field.dataset.mat = id; field.prepend(h('i.pm', { class: `pm mat-${id}`, 'aria-hidden': 'true' })); } else delete field.dataset.mat;
}

export function mountTable(host, { me, send, preview, onLeave, onReport, onReplay, controls, settings: settingsApi } = {}) {
  // controls: a replay's own buttons (replay.js), in place of the big one
  const root = h('div.tb-root', { tabindex: '-1' });
  host.append(root);
  const ctx = {
    root, me, preview: preview || null, state: null, nodes: new Map(), settingsApi: settingsApi || null, settings: readSettings(settingsApi?.getSettings?.()),
    hoverUid: null, hoverPile: null, handHover: null, handGap: null, zoomPid: null, lifePending: new Map(),
    logOpen: store.get('mtg.table.logShown', false), seen: { coin: false, lastPhase: null }, dismissed: {},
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
    mid: h('div.tb-mid', {}, h('div.tb-midline'), h('div.tb-turnchip')),
    myField: h('div.tb-myfield', { dataset: { drop: 'battlefield' } }),
    bf: h('div.tb-bflayer'),
    ladder: h('div.tb-ladder'),
    rail: h('div.tb-rail'),
    plate: h('div.tb-myplate'),
    handZone: h('div.tb-handzone', { dataset: { drop: 'hand' } }),
    flashback: h('div.tb-flashback'),
    hand: h('div.tb-handlayer'),
    over: h('div.tb-overlays'),
  };
  el.log = h('section.tb-logbox', {},
    h('div.tb-loghead', {}, h('span.tb-logtitle', { text: 'Log and chat' }), h('button.tb-logclose', { type: 'button', dataset: { act: 'toggle-log' }, title: 'Hide the log', 'aria-label': 'Hide the log', html: ICON.close })),
    h('div.tb-logbody', {}, h('div.tb-loglist'),
      h('div.tb-emotes', {}, ...[['nice', 'Nice'], ['thinking', 'Thinking'], ['oops', 'Oops'], ['gg', 'Good game']].map(([k, l]) => h('button.tb-emote', { type: 'button', dataset: { act: 'emote', kind: k }, text: l }))),
      h('form.tb-chat', {}, h('input.tb-chatin', { placeholder: 'Say something…', maxlength: '200', 'aria-label': 'Chat' }), h('button.tb-chatsend', { type: 'submit', html: ICON.send, 'aria-label': 'Send' }))));
  el.stack = h('section.tb-stack', { dataset: { drop: 'stack' } }, h('div.tb-stackhead', {}, h('span', { text: 'Stack' }), h('span.tb-stackn')), h('div.tb-window', { hidden: true }, h('div.tb-wbar', {}, h('i')), h('div.tb-wrow', {}, h('span.tb-wtext'), h('button.tb-btn.small.tb-wcounter', { type: 'button', dataset: { act: 'counter' }, text: 'Counter', hidden: true }), h('button.tb-btn.small.tb-whold', { type: 'button', dataset: { act: 'hold' }, text: 'Hold' }), h('button.tb-btn.small.primary.tb-wpass', { type: 'button', dataset: { act: 'pass' }, text: 'Pass' }))), h('div.tb-stacklist'), h('div.tb-stackdrop', { text: 'Cast — drop here' }));
  el.piles = h('section.tb-mypiles');
  el.action = h('section.tb-actions', {},
    h('div.tb-tools', {},
      h('button.tb-tool.tb-undo', { type: 'button', dataset: { act: 'undo' }, hidden: true, html: '<span>Undo</span><kbd></kbd>' }),
      h('button.tb-tool.tb-endturn', { type: 'button', dataset: { act: 'endTurn' }, title: 'End turn', html: '<span>End turn</span><kbd></kbd>' })),
    h('button.tb-btn.small.tb-adjdmg', { type: 'button', dataset: { act: 'adjust-damage' }, hidden: true, 'aria-label': 'Adjust damage', title: 'Change how much damage each creature and player took, until combat moves on', text: 'Adjust damage' }),
    h('div.tb-actrow', {},
      h('button.tb-actbtn.tb-allattack', { type: 'button', dataset: { act: 'allAttack', mode: 'attack' }, hidden: true }, h('span.tb-act-main', { text: 'All attack' }), h('span.tb-act-sub')),
      h('button.tb-actbtn', { type: 'button', dataset: { act: 'primary' } }, h('span.tb-act-main'), h('span.tb-act-sub'))));
  el.railhead = h('header.tb-railhead', {},
    h('div.tb-tablename', {}, h('span.tb-tn-k', { text: 'Table' }), h('span.tb-tn-code')),
    h('button.tb-iconbtn.tb-logbtn', { type: 'button', dataset: { act: 'toggle-log' }, title: 'Log and chat', 'aria-label': 'Log and chat', 'aria-expanded': 'false', html: ICON.chat }),
    h('button.tb-iconbtn.tb-wikibtn', { type: 'button', dataset: { wiki: 'search' }, title: `Rules wiki (${/Mac|iPhone|iPad/.test(navigator.platform || '') ? '⌘K' : 'Ctrl+K'})`, 'aria-label': 'Rules wiki', html: ICON.book }),
    h('button.tb-iconbtn', { type: 'button', dataset: { act: 'settings' }, title: 'Settings', 'aria-label': 'Settings', html: ICON.gear }),
    h('button.tb-iconbtn', { type: 'button', dataset: { act: 'table-menu' }, title: 'Menu', 'aria-label': 'Table menu', html: ICON.dots }));
  el.rail.append(el.railhead, el.log, el.stack, el.piles, el.action);
  root.append(el.felt, el.opps, el.mid, el.myField, el.bf, el.ladder, el.plate, el.handZone, el.hand, el.flashback, el.rail, el.over);
  if (controls) { el.action.replaceWith(controls); root.classList.add('replay'); } // el.action is still drawn, unseen
  const coach = mountCoach(root); // a practice game's tips (coach-data.js)
  ctx.el = el;

  const ui = makeUI(ctx);
  ctx.ui = ui;
  ctx.closeTransient = () => { ui.closeMenu(); ctx.preview?.closePreviews?.(); hideFallbackPreview(); };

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
  });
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
      n.addEventListener('pointerenter', () => { ctx.hoverUid = uid; if (n.dataset.zone === 'hand') setHandHover(uid); else if (n._group) setPileHover(n._group); });
      n.addEventListener('pointerleave', () => { if (ctx.hoverUid === uid) ctx.hoverUid = null; if (n.dataset.zone === 'hand') setHandHover(null, uid); else if (n._group) setPileHover(null, n._group); });
      n.addEventListener('click', (e) => { if (e.button === 0) clickNode(uid, n, e); });
      n.addEventListener('dblclick', (e) => { if (n.dataset.zone === 'hand' && ctx.me) playFromHand(ctx, uid, { manual: e.shiftKey }); });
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
    if (!o || !ctx.me || n.dataset.zone !== 'battlefield') return;
    const c = st.combat, step = st.turn?.step;
    const creature = isCreatureObj(cardOf(st, o), o);
    // declare attackers: click your creatures to toggle them
    // (Shift-click: pick several, then let go of Shift to send them all at one target)
    if (c && step === 'attackers' && !c.declared && st.turn.active === ctx.me && o.controller === ctx.me && creature) return e?.shiftKey ? selectAttacker(uid) : toggleAttack(uid);
    // declare blockers: click one of your creatures, then the attacker it blocks
    if (c && step === 'blockers' && c.declared && c.defenders?.includes(ctx.me) && !c.blocksDone?.includes(ctx.me)) {
      if (o.controller === ctx.me && creature) {
        if (o.blocking) { ctx.blockPick = null; ctx.send({ type: 'block', uid, attacker: null }); return; }
        if (o.tapped) { ui.toast('A tapped creature can’t block', { kind: 'error' }); return; }
        ctx.blockPick = ctx.blockPick === uid ? null : uid;
        markCombat();
        drawCombatLines();
        return;
      }
      if (o.attacking === ctx.me) {
        if (!ctx.blockPick) { ui.toast('Click one of your creatures first, then the attacker it blocks'); return; }
        const blocker = ctx.blockPick;
        ctx.blockPick = null;
        ctx.send({ type: 'block', uid: blocker, attacker: uid });
        return;
      }
    }
    // a planeswalker isn't tapped: clicking it opens it, its loyalty abilities ready to click
    if (/\bPlaneswalker\b/.test(objType(cardOf(st, o), o)) && !creature && !o.faceDown) { openCardMenu(uid, n); return; }
    // otherwise: tap or untap your own (a pile taps its top untapped member)
    if (o.controller === ctx.me) tapObj(ctx, uid);
  }

  // ---------- combat ----------
  const livingOpps = () => ctx.state.players.filter((p) => p.id !== ctx.me && !p.lost && !p.conceded);
  // a goaded creature goes at someone who didn't goad it, where there is someone
  const goadTarget = (o, target) => {
    if (!o.goadedBy?.includes(target)) return target;
    return livingOpps().find((p) => !o.goadedBy.includes(p.id))?.id || target;
  };
  // What a creature may attack (o null: any creature): every opponent, or (goaded) those who didn't goad
  // it, where there are any; then, unless it is goaded, opponents' planeswalkers and the battles it
  // doesn't protect. Each choice: { key, label, sub?, target (the defending player), at? (the permanent) }.
  function attackOptions(o) {
    const st = ctx.state, opps = livingOpps();
    const goaded = !!o?.goadedBy?.length;
    const others = opps.filter((p) => !o?.goadedBy?.includes(p.id));
    const out = (goaded && others.length ? others : opps).map((p) => ({ key: p.id, label: p.name, target: p.id }));
    if (goaded) return out; // a goaded creature has to attack a player if it can
    for (const uid of st.zones.battlefield) {
      const x = st.objects[uid];
      if (!x || x.faceDown) continue;
      const type = typeOf(cardOf(st, x), x.face);
      const pw = /\bPlaneswalker\b/.test(type), battle = !pw && /\bBattle\b/.test(type);
      const d = pw ? x.controller : battle ? x.protector : null;
      const who = d && d !== ctx.me && opps.find((p) => p.id === d);
      if (!who) continue;
      out.push({ key: uid, label: cardName(cardOf(st, x), x.face), sub: pw ? `${who.name}’s planeswalker, ${x.counters?.loyalty ?? 0} loyalty` : `battle, ${x.counters?.defense ?? 0} defence, ${who.name} protects it`, target: d, at: uid });
    }
    return out;
  }
  ctx.attackOptions = attackOptions;
  const attackMsg = (uid, t, extra = {}) => ({ type: 'attack', uid, target: t.target, ...(t.at ? { at: t.at } : {}), ...extra });
  // a goaded creature sent with a group goes at a player who didn't goad it instead, where it must
  const goadChoice = (o, t) => (o.goadedBy?.length && (t.at || o.goadedBy.includes(t.target)) ? { target: goadTarget(o, t.target) } : t);
  // Ask what to attack when there is more than one choice, every time: on the table, like a spell's
  // target (click a player's plate, or a planeswalker or battle), with an arrow from the attacker.
  async function askAttackTarget(opts, title, sub, source = null) {
    if (opts.length === 1) return opts[0];
    const picked = await ui.pickOnTable(title, opts.map((t) => ({ value: t.key, label: t.sub ? `${t.label} (${t.sub})` : t.label })), { sub, source });
    const key = picked?.[0];
    if (key) ctx.attackTarget = key;
    return opts.find((t) => t.key === key) || null;
  }
  const showAttack = (uid, target, at = null) => { const o = ctx.state.objects[uid]; if (!o) return; o.attacking = target; o.attackPerm = target ? at : null; ctx.nodes.get(uid)?.classList.toggle('attacking', !!target); };
  const redrawCombat = () => { markCombat(); renderAction(); layoutField(); drawCombatLines(); };
  async function toggleAttack(uid, { force = false } = {}) {
    const st = ctx.state, o = st.objects[uid];
    // shown at once (the server's state follows), so a quick second click toggles it back
    const show = (target, at) => { showAttack(uid, target, at); redrawCombat(); };
    if (o.attacking) { show(null); return ctx.send({ type: 'attack', uid, target: null }); }
    const why = cantAttackReason(cardOf(st, o), o);
    if (why && !force) { ui.toast(`${cardName(cardOf(st, o), o.face)} can’t attack: ${why}.${noHands(ctx) ? '' : ' Right-click it to attack anyway.'}`, { kind: 'error', ms: 3600 }); return undefined; }
    const t = await askAttackTarget(attackOptions(force ? null : o), `${cardName(cardOf(st, o), o.face)}: click what to attack`, 'Hold Shift and click several creatures to send them at one target together.', uid);
    if (!t || ctx.state.combat?.declared) return undefined;
    show(t.target, t.at);
    return ctx.send(attackMsg(uid, t, force ? { force: true } : {}));
  }
  ctx.toggleAttack = toggleAttack;

  // Shift-click: gather attackers, then on letting go of Shift choose one target for all of them.
  ctx.attackSel = new Set();
  const markSel = () => { for (const [u, node] of ctx.nodes) node.classList.toggle('attack-sel', ctx.attackSel.has(u)); };
  function selectAttacker(uid) {
    const st = ctx.state, o = st.objects[uid];
    if (o.attacking) return toggleAttack(uid);
    const why = cantAttackReason(cardOf(st, o), o);
    if (why) { ui.toast(`${cardName(cardOf(st, o), o.face)} can’t attack: ${why}.`, { kind: 'error', ms: 3000 }); return undefined; }
    if (attackOptions(null).length === 1) return toggleAttack(uid);
    if (ctx.attackSel.has(uid)) ctx.attackSel.delete(uid); else ctx.attackSel.add(uid);
    if (ctx.attackSel.size === 1 && !ctx.attackSelHinted) { ctx.attackSelHinted = true; ui.toast('Let go of Shift to choose what they attack'); }
    markSel();
    return undefined;
  }
  async function sendAttackGroup() {
    const st = ctx.state, c = st.combat;
    const uids = [...ctx.attackSel].filter((u) => { const o = st.objects[u]; return o && !o.attacking && o.controller === ctx.me; });
    ctx.attackSel.clear(); markSel();
    if (!uids.length || !c || c.declared || st.turn?.step !== 'attackers') return;
    const pick = await askAttackTarget(attackOptions(null), `${plural(uids.length, 'creature')}: click what they attack`, 'They all attack this (a goaded one goes at another player if it must).');
    if (!pick || ctx.state.combat?.declared) return;
    for (const uid of uids) { const o = ctx.state.objects[uid]; if (!o) continue; const t = goadChoice(o, pick); showAttack(uid, t.target, t.at); ctx.send(attackMsg(uid, t)); }
    redrawCombat();
  }
  const onShiftUp = (e) => { if (e.key === 'Shift' && ctx.attackSel.size) sendAttackGroup(); };
  document.addEventListener('keyup', onShiftUp);
  const onBlurSel = () => { if (ctx.attackSel.size) { ctx.attackSel.clear(); markSel(); } };
  window.addEventListener('blur', onBlurSel);

  // my creatures that could attack and aren't yet
  function readyAttackers() {
    const st = ctx.state;
    return st.zones.battlefield.filter((u) => {
      const o = st.objects[u];
      return o && o.controller === ctx.me && !o.attacking && !cantAttackReason(cardOf(st, o), o);
    });
  }
  // "All attack": every creature that can attack goes at one opponent, and attackers are declared
  async function allAttack() {
    const st = ctx.state, uids = readyAttackers();
    if (!uids.length) return;
    const pick = await askAttackTarget(attackOptions(null), 'All attack: click what they attack', `All ${plural(uids.length, 'creature')} attack this.`);
    if (!pick || ctx.state !== st) return;
    for (const uid of uids) { const t = goadChoice(st.objects[uid], pick); showAttack(uid, t.target, t.at); ctx.send(attackMsg(uid, t)); }
    ctx.send({ type: 'declareAttackers' });
  }

  // Highlights for the combat step in progress: who can attack, the blocker picked, what can be blocked.
  function markCombat() {
    const st = ctx.state, c = st.combat, step = st.turn?.step;
    const choosingAttackers = !!(c && step === 'attackers' && !c.declared && st.turn.active === ctx.me);
    const blocking = !!(c && step === 'blockers' && c.declared && c.defenders?.includes(ctx.me) && !c.blocksDone?.includes(ctx.me));
    if (ctx.blockPick && (!blocking || !st.objects[ctx.blockPick])) ctx.blockPick = null;
    root.classList.toggle('tb-choose-attackers', choosingAttackers);
    root.classList.toggle('tb-choose-blockers', blocking);
    root.classList.toggle('tb-block-armed', blocking && !!ctx.blockPick);
    root.classList.toggle('pv-hover-off', blocking && !!ctx.blockPick);
    // planeswalkers and battles under attack glow red, with how many creatures attack each
    const underAttack = new Map();
    for (const u of st.zones.battlefield) { const x = st.objects[u]; if (x?.attacking && x.attackPerm) underAttack.set(x.attackPerm, (underAttack.get(x.attackPerm) || 0) + 1); }
    for (const uid of st.zones.battlefield) {
      const n = ctx.nodes.get(uid), o = st.objects[uid];
      if (!n || !o) continue;
      n.classList.toggle('under-attack', underAttack.has(uid));
      if (underAttack.has(uid)) n.dataset.attackers = underAttack.get(uid); else delete n.dataset.attackers;
      const card = cardOf(st, o);
      const mineCreature = o.controller === ctx.me && !o.faceDown && isCreatureObj(card, o);
      const why = choosingAttackers && mineCreature && !o.attacking ? cantAttackReason(card, o) : null;
      n.classList.toggle('can-attack', choosingAttackers && mineCreature && !o.attacking && !why);
      n.classList.toggle('cant-attack', !!why);
      if (why) n.title = `Can’t attack: ${why}`; else if (n.title.startsWith('Can’t attack')) n.title = '';
      n.classList.toggle('block-pick', ctx.blockPick === uid);
      n.classList.toggle('can-block', blocking && mineCreature && !o.tapped && !o.blocking && !ctx.blockPick);
      n.classList.toggle('block-target', blocking && !!ctx.blockPick && o.attacking === ctx.me);
    }
  }

  // Block arrows: a curved arrow from each blocker to the attacker it blocks, in the blocker's seat
  // colour fading to brass, with a shield on the blocker. While a blocker is picked, a live arrow
  // follows the pointer (and snaps to an attacker it could block). Drawn where the cards are headed.
  const SVGNS = 'http://www.w3.org/2000/svg';
  el.lines = document.createElementNS(SVGNS, 'svg');
  el.lines.classList.add('tb-combatlines');
  el.lines.innerHTML = '<g class="tb-arrows"></g><g class="tb-aimlayer"></g>';
  const [arrowLayer, aimLayer] = el.lines.children;
  el.bf.append(el.lines);
  const RATIO = 88 / 63;
  // a card's footprint now: centre and half sizes (a tapped card lies sideways; an attacker is slid forward)
  function footprint(n) {
    const m = /translate\(([-\d.]+)px, ([-\d.]+)px\)/.exec(n.style.transform || '');
    if (!m) return null;
    const cw = parseFloat(n.style.getPropertyValue('--cw')) || 0;
    const ch = cw * RATIO;
    const lift = n.classList.contains('attacking') ? (n.classList.contains('mirror') ? 0.26 : -0.26) * cw : 0;
    const tapped = n.classList.contains('tapped');
    return { x: Number(m[1]) + cw / 2, y: Number(m[2]) + ch / 2 + lift, hw: (tapped ? ch : cw) / 2, hh: (tapped ? cw : ch) / 2 };
  }
  // where the line from a footprint's centre towards (tx, ty) leaves its edge, plus a gap
  function edgeToward(f, tx, ty, gap) {
    const dx = tx - f.x, dy = ty - f.y;
    const len = Math.hypot(dx, dy) || 1;
    const t = Math.min(dx ? f.hw / Math.abs(dx) : Infinity, dy ? f.hh / Math.abs(dy) : Infinity);
    const k = Math.min(t, 1);
    return { x: f.x + dx * k + (dx / len) * gap, y: f.y + dy * k + (dy / len) * gap };
  }
  const fx = (v) => v.toFixed(1);
  // one arrow from a to b, bowed by `bow` (a fraction of its length; sign picks the side)
  function arrowSvg(id, a, b, colour, bow, { ghost = false, badge = 'shield', cls = '' } = {}) {
    const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy);
    if (len < 24) return '';
    const nx = -dy / len, ny = dx / len;
    const c = { x: (a.x + b.x) / 2 + nx * len * bow, y: (a.y + b.y) / 2 + ny * len * bow };
    // the head sits on the curve's end tangent; the shaft stops inside it
    const tx = b.x - c.x, ty = b.y - c.y, tl = Math.hypot(tx, ty) || 1;
    const ux = tx / tl, uy = ty / tl, px = -uy, py = ux;
    const L = 17, W = 10, notch = 0.55;
    const base = { x: b.x - ux * L * notch, y: b.y - uy * L * notch };
    const head = [[b.x, b.y], [b.x - ux * L + px * W, b.y - uy * L + py * W], [base.x, base.y], [b.x - ux * L - px * W, b.y - uy * L - py * W]].map(([x, y]) => `${fx(x)},${fx(y)}`).join(' ');
    const d = `M${fx(a.x)} ${fx(a.y)} Q${fx(c.x)} ${fx(c.y)} ${fx(base.x)} ${fx(base.y)}`;
    const mark = badge === 'aim'
      ? '<circle r="10.5"/><circle class="ring" r="5.2"/><path d="M0 -8 V-3 M0 3 V8 M-8 0 H-3 M3 0 H8"/>'
      : '<circle r="10.5"/><path d="M0 -5.6 L4.6 -3.9 V0.4 C4.6 3.4 2.3 5.3 0 6.1 C-2.3 5.3 -4.6 3.4 -4.6 0.4 V-3.9 Z"/>';
    return `<g class="tb-arrow${ghost ? ' ghost' : ''}${cls ? ` ${cls}` : ''}" style="--seat:${colour}">`
      + `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${fx(a.x)}" y1="${fx(a.y)}" x2="${fx(b.x)}" y2="${fx(b.y)}"><stop offset="0" stop-color="${colour}"/><stop offset=".55" stop-color="${colour}"/><stop offset="1" stop-color="#ecd08a"/></linearGradient>`
      + `<path class="glow" d="${d}"/><path class="case" d="${d}"/><path class="body" d="${d}" stroke="url(#${id})"/><path class="flow" d="${d}"/>`
      + `<polygon class="headcase" points="${head}"/><polygon class="head" points="${head}"/>`
      + `<g class="badge" transform="translate(${fx(a.x)} ${fx(a.y)})">${mark}</g>`
      + '</g>';
  }
  function drawCombatLines() {
    const st = ctx.state;
    const byAttacker = new Map();
    for (const uid of st.zones.battlefield) {
      const o = st.objects[uid];
      if (!o?.blocking) continue;
      if (!byAttacker.has(o.blocking)) byAttacker.set(o.blocking, []);
      byAttacker.get(o.blocking).push(o);
    }
    let svg = '';
    let i = 0;
    for (const [auid, blockers] of byAttacker) {
      const an = ctx.nodes.get(auid);
      const af = an && !an.classList.contains('parked') && footprint(an);
      if (!af) continue;
      blockers.sort((x, y) => (x.blockOrder || 0) - (y.blockOrder || 0));
      blockers.forEach((o, k) => {
        const bn = ctx.nodes.get(o.uid);
        const bf = bn && !bn.classList.contains('parked') && footprint(bn);
        if (!bf) return;
        // several blockers on one attacker fan out; one alone bows gently
        const spread = blockers.length > 1 ? (k - (blockers.length - 1) / 2) * 0.16 : 0.1;
        const a = edgeToward(bf, af.x, af.y, 4);
        const b = edgeToward(af, bf.x, bf.y, 3);
        svg += arrowSvg(`tbArrow${i++}`, a, b, playerColour(st, o.controller), spread);
      });
    }
    el.lines.classList.toggle('still', !ctx.settings.duration);
    if (arrowLayer._h !== svg) { arrowLayer.innerHTML = svg; arrowLayer._h = svg; }
    drawAim();
  }
  // aiming: the picked blocker to the pointer, or snapped to the attacker under it
  function drawAim() {
    const st = ctx.state;
    let svg = '';
    const pick = ctx.blockPick && ctx.nodes.get(ctx.blockPick);
    const pf = pick && aim && footprint(pick);
    if (pf) {
      const over = aim.target && ctx.nodes.get(aim.target);
      const of = over && footprint(over);
      const end = of ? edgeToward(of, pf.x, pf.y, 3) : { x: aim.x, y: aim.y };
      const a = edgeToward(pf, end.x, end.y, 4);
      svg += arrowSvg('tbArrowAim', a, end, playerColour(st, ctx.me), 0.1, { ghost: !of });
    }
    aimLayer.classList.toggle('snapped', svg !== '' && !svg.includes(' ghost'));
    if (aimLayer._h !== svg) { aimLayer.innerHTML = svg; aimLayer._h = svg; }
  }
  // Target arrows: from the top spell or ability on the stack (or the one hovered in the stack panel)
  // to each permanent, spell or player it targets, in its controller's colour, with a crosshair on
  // the stack end. Drawn above the rail so they leave the stack panel cleanly.
  el.targetLines = document.createElementNS(SVGNS, 'svg');
  el.targetLines.classList.add('tb-targetlines');
  root.insertBefore(el.targetLines, el.over);
  ctx.stackHover = null;
  function relRect(node) {
    const r = node.getBoundingClientRect(), rr = root.getBoundingClientRect();
    return { x: r.left - rr.left + r.width / 2, y: r.top - rr.top + r.height / 2, hw: r.width / 2, hh: r.height / 2 };
  }
  function targetFoot(t) {
    const n = ctx.nodes.get(t);
    if (n?.isConnected) {
      if (n.dataset.zone === 'battlefield') return n.classList.contains('parked') ? null : footprint(n);
      return n.getClientRects().length ? relRect(n) : null;
    }
    const p = plateFor(t);
    return p?.isConnected && p.getClientRects().length ? relRect(p) : null;
  }
  function drawTargets() {
    const st = ctx.state;
    let svg = '';
    if (st?.phase === 'playing') {
      stackTargetLinks(st, ctx.stackHover).forEach((l, i) => {
        const src = ctx.nodes.get(l.from);
        if (!src?.isConnected || !src.getClientRects().length) return;
        const f = relRect(src);
        const to = targetFoot(l.to);
        if (!to) return;
        const a = { x: f.x - f.hw - 2, y: f.y };
        const b = edgeToward(to, a.x, a.y, 4);
        svg += arrowSvg(`tbTarget${i}`, a, b, playerColour(st, l.controller), a.y < b.y ? -0.14 : 0.14, { badge: 'aim', cls: 'target' });
      });
    }
    svg += aimSvg();
    el.targetLines.classList.toggle('still', !ctx.settings.duration);
    el.targetLines.classList.toggle('aiming', !!ctx.aimSource);
    if (el.targetLines._h !== svg) { el.targetLines.innerHTML = svg; el.targetLines._h = svg; }
  }
  // Choosing targets on the table: an arrow from the card doing the choosing to the pointer, snapped
  // to the option under it (the glowing cards and plates), so it reads which card is aiming at what.
  let aimAt = null; // { x, y, el } in root coordinates; el: the option under the pointer
  function aimSvg() {
    const src = ctx.aimSource && ctx.nodes.get(ctx.aimSource);
    if (!src?.isConnected || !aimAt || !src.getClientRects().length) return '';
    const sf = src.dataset.zone === 'battlefield' ? footprint(src) : relRect(src);
    if (!sf) return '';
    const over = aimAt.el && (aimAt.el.dataset.zone === 'battlefield' ? footprint(aimAt.el) : relRect(aimAt.el));
    const end = over ? edgeToward(over, sf.x, sf.y, 4) : { x: aimAt.x, y: aimAt.y };
    const a = edgeToward(sf, end.x, end.y, 2);
    return arrowSvg('tbAimTarget', a, end, playerColour(ctx.state, ctx.me), 0.12, { badge: 'aim', cls: `target aim${over ? ' snapped' : ''}`, ghost: !over });
  }
  ctx.drawAim = () => {
    if (!ctx.aimSource) aimAt = null;
    for (const x of root.querySelectorAll('.tb-obj.tb-aimsrc')) if (x.dataset.uid !== ctx.aimSource) x.classList.remove('tb-aimsrc');
    ctx.nodes.get(ctx.aimSource)?.classList.add('tb-aimsrc');
    drawTargets();
  };
  root.addEventListener('pointermove', (e) => {
    if (!ctx.aimSource) { if (aimAt) { aimAt = null; drawTargets(); } return; }
    const rr = root.getBoundingClientRect();
    const over = e.target.closest?.('.tb-obj.tb-pickable, .tb-plate.tb-pickable') || null;
    aimAt = { x: e.clientX - rr.left, y: e.clientY - rr.top, el: over };
    drawTargets();
  });
  // hovering an ability on the stack also lights the permanent it came from
  function markStackSource() {
    const src = ctx.stackHover && ctx.state.objects[ctx.stackHover]?.ability?.source;
    for (const x of root.querySelectorAll('.tb-obj.tb-stacksrc')) if (x.dataset.uid !== src) x.classList.remove('tb-stacksrc');
    if (src) ctx.nodes.get(src)?.classList.add('tb-stacksrc');
  }
  el.stack.addEventListener('pointerover', (e) => {
    const u = e.target.closest?.('.tb-stackitem')?.querySelector('.tb-obj[data-uid]')?.dataset.uid || null;
    if (u !== ctx.stackHover) { ctx.stackHover = u; drawTargets(); markStackSource(); }
  });
  el.stack.addEventListener('pointerleave', () => { if (ctx.stackHover) { ctx.stackHover = null; drawTargets(); markStackSource(); } });

  let aim = null;
  root.addEventListener('pointermove', (e) => {
    if (!ctx.blockPick) { if (aim) { aim = null; drawAim(); } return; }
    const r = el.bf.getBoundingClientRect();
    const node = e.target.closest?.('.tb-obj.block-target');
    aim = { x: e.clientX - r.left, y: e.clientY - r.top, target: node?.dataset.uid || null };
    drawAim();
  });

  // Change the combat damage already dealt (it is always worked out automatically first).
  async function damagePanel(start) {
    const st = ctx.state, c = st.combat;
    if (!c) return;
    const from = start || { players: {}, creatures: {} };
    const players = [...new Set([...(c.defenders || []), ...Object.keys(from.players || {})])].map((pid) => st.players.find((p) => p.id === pid)).filter((p) => p && !p.lost);
    const inCombat = st.zones.battlefield.filter((u) => { const o = st.objects[u]; return o && (o.attacking || o.blocking || from.creatures?.[u] != null); });
    const attacked = new Set(inCombat.map((u) => st.objects[u].attacking && st.objects[u].attackPerm).filter(Boolean));
    const walkers = st.zones.battlefield.filter((u) => attacked.has(u) || from.permanents?.[u] != null);
    const r = await ui.modal('tb-dmgpanel', (box, done) => {
      box.append(h('h3.tb-dlg-title', { text: 'Adjust combat damage' }));
      box.append(h('p.tb-dlg-sub', { text: 'Life and damage move by the difference. Creatures with lethal damage die when the damage step ends.' }));
      const f = h('form.tb-dlg-form.tb-dmgform');
      const row = (label, sub, name, value) => f.append(h('label.tb-dmgrow', {}, h('span.tb-dmgname', {}, h('b', { text: label }), sub ? h('small', { text: sub }) : null), h('input.tb-input', { type: 'number', min: 0, max: 999, step: 1, name, value: value ?? 0 })));
      if (players.length) f.append(h('div.tb-dmghead', { text: 'Players' }));
      for (const p of players) row(p.name, `life ${p.life}`, `p:${p.id}`, from.players?.[p.id] || 0);
      if (inCombat.length) f.append(h('div.tb-dmghead', { text: 'Creatures' }));
      for (const uid of inCombat) {
        const o = st.objects[uid], card = cardOf(st, o);
        const pt = card ? effectivePT(card, o) : null;
        const role = o.attacking ? 'attacking' : o.blocking ? `blocking ${cardName(cardOf(st, st.objects[o.blocking]), st.objects[o.blocking]?.face)}` : '';
        const whose = st.players.find((p) => p.id === o.controller)?.name || '';
        row(cardName(card, o.face), `${whose} · ${pt ? `${pt.p}/${pt.t}` : '?'} · ${role}`, `c:${uid}`, from.creatures?.[uid] || 0);
      }
      if (walkers.length) f.append(h('div.tb-dmghead', { text: 'Planeswalkers and battles' }));
      for (const uid of walkers) {
        const o = st.objects[uid], card = cardOf(st, o);
        const battle = !/\bPlaneswalker\b/.test(typeOf(card, o.face));
        row(cardName(card, o.face), battle ? `${o.counters?.defense ?? 0} defence` : `${o.counters?.loyalty ?? 0} loyalty`, `w:${uid}`, from.permanents?.[uid] || 0);
      }
      const btns = h('div.tb-dlg-row', {}, h('button.tb-btn', { type: 'button', text: 'Cancel', on: { click: () => done(null) } }), h('button.tb-btn.primary', { type: 'submit', text: 'Apply' }));
      f.append(btns);
      f.addEventListener('submit', (e) => {
        e.preventDefault();
        const assign = { players: {}, creatures: {}, permanents: {} };
        for (const [k, v] of new FormData(f)) {
          const n = Math.max(0, Math.min(999, Math.round(Number(v) || 0)));
          const [kind, id] = [k.slice(0, 1), k.slice(2)];
          if (kind === 'p') assign.players[id] = n; else if (kind === 'w') assign.permanents[id] = n; else assign.creatures[id] = n;
        }
        done(assign);
      });
      box.append(f);
    });
    if (r) ctx.send({ type: 'combatDamage', assign: r });
  }

  let handHoverTimer = null;
  function setHandHover(uid, leaving) {
    clearTimeout(handHoverTimer);
    if (drag.active) return;
    if (uid == null) {
      handHoverTimer = setTimeout(() => { if (ctx.handHover === leaving) { ctx.handHover = null; layoutHandNodes(); } }, 70);
      return;
    }
    if (ctx.handHover !== uid) { ctx.handHover = uid; layoutHandNodes(); }
  }
  let pileTimer = null;
  function setPileHover(key, leaving) {
    clearTimeout(pileTimer);
    if (drag.active) return;
    if (key == null) { pileTimer = setTimeout(() => { if (ctx.hoverPile === leaving) { ctx.hoverPile = null; layoutField(); } }, 120); return; }
    if (ctx.hoverPile !== key) { ctx.hoverPile = key; layoutField(); }
  }

  // ---------- seats ----------
  const seatEls = new Map(); // opponent pid -> { seat, bar, field, plate parts }
  // whose side of the table this is: mine; the seat a replay is seen from (state.seat); else the first player's
  function selfId() { const id = ctx.me || ctx.state.seat; return id && ctx.state.players.some((p) => p.id === id) ? id : ctx.state.players[0]?.id; }
  function opponents() {
    const ps = ctx.state.players, me0 = selfId();
    const i = ps.findIndex((p) => p.id === me0);
    return [...ps.slice(i + 1), ...ps.slice(0, Math.max(0, i))].filter((p) => p.id !== me0);
  }
  const isCommander = () => !!(ctx.state.mode?.commander || ctx.state.options?.mode === 'commander');

  function buildPlate(pid, mine) {
    const plate = h(`div.tb-plate${mine ? '.mine' : '.opp'}`, { dataset: { pid } });
    const portrait = h('button.tb-portrait', { type: 'button', dataset: { act: 'player-menu', pid }, title: 'Player tools' }, h('span.tb-mono'), h('span.tb-ring'));
    const name = h('div.tb-pname');
    const life = h('div.tb-life', { dataset: { pid } },
      h('button.tb-lifebtn.minus', { type: 'button', dataset: { act: 'life', pid, d: '-1' }, 'aria-label': 'Lose 1 life', text: '−' }),
      h('span.tb-life-n'),
      h('button.tb-lifebtn.plus', { type: 'button', dataset: { act: 'life', pid, d: '1' }, 'aria-label': 'Gain 1 life', text: '+' }),
      h('span.tb-life-delta'));
    const chips = h('div.tb-chips');
    const info = h('div.tb-pinfo', {}, name, chips);
    plate.append(portrait, life, info);
    const parts = { plate, portrait, name, life, chips };
    if (!mine) {
      parts.handbacks = h('div.tb-handbacks', { dataset: { pile: 'hand', pid }, title: 'Cards in hand' });
      parts.minipiles = h('div.tb-minipiles');
      for (const z of ['library', 'graveyard', 'exile', 'command']) parts.minipiles.append(makePile(pid, z, true));
      plate.append(parts.handbacks, parts.minipiles);
    } else {
      parts.mana = h('div.tb-mana');
      plate.append(parts.mana);
    }
    return parts;
  }

  const PILE_LABEL = { library: 'Library', graveyard: 'Graveyard', exile: 'Exile', command: 'Command' };
  const PILE_ICON = { library: ICON.library, graveyard: ICON.grave, exile: ICON.exile, command: ICON.crown };
  function makePile(pid, zone, mini) {
    const p = h(`div.tb-pile${mini ? '.mini' : ''}`, { dataset: { pile: zone, pid, drop: zone, owner: pid } },
      h('div.tb-pile-card', {}, h('span.tb-pile-glyph', { html: PILE_ICON[zone] }), h('div.tb-pile-top'), h('span.tb-pile-n')),
      mini ? null : h('div.tb-pile-cap', { text: { graveyard: 'Grave', command: 'Cmdr' }[zone] || PILE_LABEL[zone] }));
    p.dataset.act = 'pile';
    p.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      const top = pileUids(pid, zone).at(zone === 'graveyard' ? -1 : 0);
      if (zone === 'library') { openLibraryMenu(pid, p); return; }
      if (top) openCardMenu(top, p);
    });
    // drag the top card of your own graveyard / exile / command pile
    drag.bind(p, () => {
      if (pid !== ctx.me || zone === 'library') return null;
      const top = pileUids(pid, zone).at(zone === 'graveyard' ? -1 : 0);
      return top ? { uid: top, from: zone } : null;
    });
    return p;
  }

  function pileUids(pid, zone) {
    const z = ctx.state.zones;
    if (zone === 'exile') return z.exile.filter((u) => ctx.state.objects[u]?.owner === pid);
    return z.byPlayer?.[pid]?.[zone] || [];
  }

  function updatePile(p, pid, zone) {
    const pl = ctx.state.players.find((x) => x.id === pid);
    const uids = zone === 'library' ? (ctx.state.zones.byPlayer?.[pid]?.libraryTop || []) : pileUids(pid, zone);
    const n = zone === 'library' ? (pl?.counts?.library ?? 0) : uids.length;
    const top = zone === 'graveyard' ? uids.at(-1) : uids[0];
    const box = p.querySelector('.tb-pile-top');
    const depth = Math.min(6, Math.ceil(n / 8));
    const sig = `${zone}|${top || ''}|${n > 0}|${pl?.sleeve || ''}`;
    p.style.setProperty('--depth', depth);
    if (box._sig !== sig) {
      box._sig = sig;
      box.replaceChildren();
      const obj = top && ctx.state.objects[top];
      const c = obj && cardOf(ctx.state, obj);
      if (n > 0 && c && !obj.faceDown) {
        const cn = renderCard(c, { size: 'stack', face: obj.face || 0 });
        cn.style.setProperty('--w', 'var(--pw)');
        box.append(cn);
      } else if (n > 0) box.append(cardBack('', pl?.sleeve));
      p.classList.toggle('revealed', zone === 'library' && !!c);
    }
    p.classList.toggle('is-empty', n === 0);
    p.querySelector('.tb-pile-n').textContent = n;
    let tax = '';
    let taxes = ''; // two commanders: a tax each, in the order they sit in the zone
    if (zone === 'command' && pl?.commanderTax) {
      const here = uids.map((u) => ctx.state.objects[u]).filter((o) => o?.isCommander);
      const by = here.map((o) => [cardName(cardOf(ctx.state, o)), 2 * (pl.commanderTax[o.commanderId] || 0)]);
      if (by.some(([, n]) => n)) { taxes = by.map(([, n]) => `+${n}`).join(' / '); tax = ` · tax: ${by.map(([nm, n]) => `${nm} +${n}`).join(', ')}`; }
    } else if (zone === 'command' && pl?.commanderCasts) { taxes = `+${pl.commanderCasts * 2}`; tax = ` · tax ${taxes}`; }
    const whose = pid === ctx.me ? '' : `${ctx.state.players.find((x) => x.id === pid)?.name || 'Their'}’s `;
    p.title = `${whose}${whose ? PILE_LABEL[zone].toLowerCase() : PILE_LABEL[zone]}: ${plural(n, 'card')}${tax}${pid === ctx.me ? (zone === 'library' ? ' · click for draw, mill, scry…' : ' · click to open, drag the top card out') : zone === 'library' ? '' : ' · click to open; right-click a card to play it if a card lets you'}`;
    p.classList.toggle('taxed', !!tax);
    p.dataset.tax = taxes;
    p.hidden = zone === 'command' && !isCommander();
    // another player's exile stays in view even when empty, so there is always somewhere to look (and click)
    if (p.classList.contains('mini') && zone === 'command') p.hidden = n === 0 && !isCommander();
  }

  // a player's emblems, the same one twice shown once (×2), in the order they got them
  function emblemGroups(p) {
    const out = [];
    (p.emblems || []).forEach((e, i) => {
      const same = out.find((g) => g.e.from === e.from && g.e.text === e.text && g.e.lasts === e.lasts);
      if (same) same.n++; else out.push({ e, i, n: 1 });
    });
    return out;
  }
  // An emblem as a card to read (opened from its chip): the card that made it lends its art.
  async function openEmblem(pid, i, anchor) {
    const p = ctx.state.players.find((x) => x.id === pid);
    const e = p?.emblems?.[i];
    if (!e || !ctx.preview?.openPreview) return;
    const name = e.from.replace(/ \(.*\)$/, '');
    const src = (e.card && ctx.state.cards?.[e.card]) || await ctx.preview.getCardByName?.(name).catch(() => null);
    const n = emblemGroups(p).find((g) => g.e.from === e.from && g.e.text === e.text)?.n || 1;
    const card = {
      id: src?.id || `emblem:${e.from}`, art: src?.art || src?.faces?.[0]?.art || null, artId: src?.artId, name: e.lasts ? `${shortSource(e.from)}'s effect` : `${shortSource(e.from)} emblem`,
      type: e.lasts ? `Effect — until ${e.lasts === 'eot' ? 'end of turn' : `${p.name}'s next turn`}` : 'Emblem', cost: '', colors: [], text: n > 1 ? `${e.text}\n(${p.name} has ${n} of these.)` : e.text,
      flavor: `${p.name} got it from ${e.from}.`, isEmblem: true, set: src?.set || 'EMBLEM', status: 'full',
    };
    ctx.preview.openPreview(card, { anchor });
  }
  function updatePlate(parts, p) {
    const { state } = ctx;
    const active = state.turn?.active === p.id;
    parts.plate.style.setProperty('--seat', playerColour(state, p.id));
    parts.plate.classList.toggle('active', active && state.phase === 'playing');
    parts.plate.classList.toggle('out', !!(p.lost || p.conceded));
    parts.plate.classList.toggle('offline', p.connected === false);
    parts.portrait.querySelector('.tb-mono').textContent = initials(p.name);
    const nameHtml = `<span class="tb-pn">${esc(p.name)}</span>${p.id === ctx.me ? '' : ''}${p.connected === false && !p.bot ? '<span class="tb-tag">away</span>' : ''}${p.lost || p.conceded ? `<span class="tb-tag">${p.conceded ? 'conceded' : 'out'}</span>` : ''}${state.suggestLoss?.pid === p.id && p.id !== ctx.me && !p.lost && !p.conceded ? `<span class="tb-tag danger" title="${esc(state.suggestLoss.text || '')}">${{ life: 'no life', poison: 'poisoned', commanderDamage: 'cmdr dmg', emptyLibrary: 'decked' }[state.suggestLoss.reason] || 'lost?'}</span>` : ''}`;
    if (parts.name._h !== nameHtml) { parts.name.innerHTML = nameHtml; parts.name._h = nameHtml; }
    const pend = ctx.lifePending.get(p.id);
    const lifeN = parts.life.querySelector('.tb-life-n');
    const lv = p.life + (pend?.delta || 0);
    if (lifeN.textContent !== String(lv)) {
      const was = Number(lifeN.textContent);
      lifeN.textContent = lv;
      if (lifeN.textContent && !Number.isNaN(was) && ctx.settings.duration) lifeN.animate([{ transform: 'scale(1.18)', color: lv < was ? '#ff9b85' : '#b9f0c4' }, { transform: 'none' }], { duration: 380, easing: 'ease-out' });
    }
    parts.life.classList.toggle('low', lv <= 5);
    const d = parts.life.querySelector('.tb-life-delta');
    d.textContent = pend?.delta ? (pend.delta > 0 ? `+${pend.delta}` : `${pend.delta}`) : '';
    d.classList.toggle('show', !!pend?.delta);
    d.classList.toggle('neg', (pend?.delta || 0) < 0);
    // chips: poison, counters, commander damage
    let ch = '';
    if (p.poison) ch += `<span class="tb-chip poison" title="Poison counters" data-act="poison" data-pid="${esc(p.id)}">${ICON.poison}${p.poison}</span>`;
    if (state.monarch === p.id) ch += '<span class="tb-chip monarch" title="The monarch: draws a card at the beginning of their end step. Deal combat damage to them to take it.">Monarch</span>';
    if (state.initiative === p.id) ch += '<span class="tb-chip dungeon" title="The initiative: ventures into Undercity as their upkeep begins. Deal combat damage to them to take it.">Initiative</span>';
    if (p.dungeon) { const r = p.dungeon.rooms[p.dungeon.room]; ch += `<span class="tb-chip dungeon" title="${esc(`${p.dungeon.name}, room ${p.dungeon.room + 1} of ${p.dungeon.rooms.length}: ${r?.name} — ${r?.text}${r?.leads?.length ? ` Next: ${r.leads.map((j) => p.dungeon.rooms[j]?.name).join(' or ')}.` : ' The last room: the dungeon is completed once its ability resolves.'}`)}">${esc(r?.name || p.dungeon.name)}</span>`; }
    if (p.dungeonsDone?.length) ch += `<span class="tb-chip dungeon done" title="${esc(`Completed: ${p.dungeonsDone.join(', ')}`)}">${p.dungeonsDone.length} dungeon${p.dungeonsDone.length === 1 ? '' : 's'} done</span>`;
    // emblems: a medallion each, named for the card that made it (two the same: ×2); click to read it
    for (const { e, i, n } of emblemGroups(p)) ch += e.from === 'The Ring' && p.ring
      ? `<span class="tb-chip emblem ring" title="${esc(`The Ring (tempted ${p.ring.times} time${p.ring.times === 1 ? '' : 's'}; Ring-bearer: ${p.ring.bearer && state.objects[p.ring.bearer] ? cardName(cardOf(state, state.objects[p.ring.bearer])) : 'none'}): ${e.text}`)}">The Ring ${p.ring.level}/4</span>`
      : `<button type="button" class="tb-chip emblem${e.lasts ? ' lasting' : ''}" data-act="emblem" data-pid="${esc(p.id)}" data-i="${i}" title="${esc(`${e.lasts ? `Until ${e.lasts === 'eot' ? 'end of turn' : 'their next turn'}` : 'Emblem'} from ${e.from}${n > 1 ? ` (×${n})` : ''}: ${e.text}\nClick to read it.`)}">${EMBLEM_ICON}<span>${esc(shortSource(e.from))}</span>${n > 1 ? `<b>×${n}</b>` : ''}</button>`;
    if (p.speed) ch += `<span class="tb-chip" title="Speed ${p.speed} of 4: goes up once on each of their turns in which an opponent loses life">${p.speed >= 4 ? 'Max speed' : `Speed ${p.speed}`}</span>`;
    for (const [k, v] of Object.entries(p.counters || {})) if (v && k !== 'poison') ch += `<span class="tb-chip" title="${esc(k)}">${esc(k[0].toUpperCase() + k.slice(1))} ${v}</span>`;
    if (isCommander()) {
      for (const src of commanderSources(p.id)) {
        const n = p.commanderDamage?.[src.uid] || 0;
        if (!n && p.id !== selfId()) continue; // opponents' plates: only damage they have actually taken
        ch += `<button type="button" class="tb-chip cmd${n >= 15 ? ' hot' : ''}" style="--src:${src.colour}" data-act="cmd" data-pid="${esc(p.id)}" data-from="${esc(src.uid)}" title="Commander damage from ${esc(src.name)} (click +1, right-click −1)">${ICON.sword}<b>${n}</b></button>`;
      }
    }
    if (parts.chips._h !== ch) { parts.chips.innerHTML = ch; parts.chips._h = ch; }
    if (parts.handbacks) {
      const n = p.counts?.hand ?? 0;
      const hb = `${Array.from({ length: Math.min(n, 9) }, (_, i) => `<i style="--i:${i - (Math.min(n, 9) - 1) / 2}"></i>`).join('')}<b>${n}</b>`;
      if (parts.handbacks._h !== hb) { parts.handbacks.innerHTML = hb; parts.handbacks._h = hb; }
      parts.handbacks.className = `tb-handbacks${p.sleeve ? ` sleeve-${p.sleeve}` : ''}`;
      parts.handbacks.title = `${plural(n, 'card')} in hand`;
    }
    if (parts.minipiles) for (const pile of parts.minipiles.children) updatePile(pile, p.id, pile.dataset.pile);
    if (parts.mana) {
      const pool = p.manaPool || {};
      const mh = COLORS.map((c) => `<button type="button" class="tb-mana-pip${pool[c] ? ' on' : ''}" data-act="mana" data-c="${c}" title="${COLOR_NAME[c]} mana: ${pool[c] || 0} (click +1, right-click −1)">${manaPipHTML(c)}<b>${pool[c] || 0}</b></button>`).join('');
      if (parts.mana._h !== mh) { parts.mana.innerHTML = mh; parts.mana._h = mh; }
    }
  }

  // commander damage is keyed by the stable commanderId ('cmd-<pid>-<n>'), not the uid
  function commanderSources(pid) {
    const out = new Map();
    for (const o of Object.values(ctx.state.objects)) {
      if (!o.isCommander || !o.commanderId || o.owner === pid || out.has(o.commanderId)) continue;
      const c = cardOf(ctx.state, o);
      out.set(o.commanderId, { uid: o.commanderId, name: c ? cardName(c) : 'their commander', colour: playerColour(ctx.state, o.owner), owner: o.owner });
    }
    const p = ctx.state.players.find((x) => x.id === pid);
    for (const k of Object.keys(p?.commanderDamage || {})) if (!out.has(k)) {
      const owner = /^cmd-(.+)-\d+$/.exec(k)?.[1];
      const on = ctx.state.players.find((x) => x.id === owner);
      out.set(k, { uid: k, name: on ? `${on.name}’s commander` : 'a commander', colour: owner ? playerColour(ctx.state, owner) : '#9a8f80', owner });
    }
    return [...out.values()];
  }

  // ---------- layout (positions only) ----------
  function scaleUnit() {
    const r = root.getBoundingClientRect();
    return { u: Math.min(r.width / 1920, r.height / 1080), W: r.width, H: r.height };
  }

  function applyScale() {
    const { u, W, H } = scaleUnit();
    ctx.u = u;
    // chrome (text, buttons, panels) keeps a readable floor on small screens; cards follow u exactly
    const uc = Math.max(u, Math.min(0.8, W / 1600, H / 900));
    // phone sized: the ladder folds to the turn number and its switches, captions go (table.css, .tb-small)
    const small = H < 560 || W < 760;
    root.classList.toggle('tb-small', small);
    root.classList.toggle('tb-tall', small && H > W);
    ctx.uc = uc;
    root.style.setProperty('--u', `${uc}px`);
    // text has its own unit: it shrinks less than the layout on a laptop (at most to 92% of the
    // 1080p size, before each rule's own floor in px) and follows the Text size setting
    const ut = Math.max(uc, small ? 0.6 : 0.92) * (ctx.settings.textScale || 1);
    ctx.ut = ut;
    root.style.setProperty('--ut', `${ut}px`);
    root.style.setProperty('--tb-card', `${u * ctx.settings.cardScale}px`);
    // the resting hand shows ~64% of each card; my battlefield ends just above it
    const handCh = 180 * u * ctx.settings.cardScale * 88 / 63;
    ctx.handShow = 0.64;
    const myb = Math.round(handCh * ctx.handShow + 6 * u);
    root.style.setProperty('--myb', `${myb}px`);
    // the midline sits where both battlefields get the same height
    let oppTop = (seatEls.size > 1 ? 100 : 96) * uc;
    // boards start under the tallest plate (commander damage and the like can add a row to one)
    const open = [...seatEls.values()].filter((s) => s.parts.plate.isConnected && !s.seat.classList.contains('collapsed'));
    if (open.length) {
      const deep = Math.max(...open.map((s) => { const pr = s.parts.plate.getBoundingClientRect(); return pr.height ? pr.bottom - s.seat.getBoundingClientRect().top : 0; }));
      if (deep) oppTop = Math.min(...open.map((s) => s.seat.getBoundingClientRect().top)) - root.getBoundingClientRect().top + deep + 6 * uc;
    }
    root.style.setProperty('--opptop', `${oppTop}px`);
    root.style.setProperty('--mid', `${Math.round((H - myb + oppTop) / 2)}px`);
    root.classList.toggle('tb-narrow', W / H < 1.6);
    root.classList.toggle('tb-cb', !!ctx.settings.colourBlind);
    root.classList.toggle('tb-reduce', !!ctx.settings.reduce || ctx.settings.animation === 'off');
    root.style.setProperty('--tb-dur', `${ctx.settings.reduce ? 0 : ctx.settings.duration}ms`);
  }

  function layoutField() {
    if (!ctx.state) return;
    const rootR = root.getBoundingClientRect();
    const rel = (r) => ({ x: r.left - rootR.left, y: r.top - rootR.top, w: r.width, h: r.height });
    const k = ctx.settings.cardScale;
    const maxW = 156 * ctx.u * k, minW = 44 * ctx.u;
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
    const seats = [{ pid: selfId(), field: el.myField, mirror: false }];
    for (const [pid, s] of seatEls) seats.push({ pid, field: s.field, mirror: true, hidden: s.seat.classList.contains('collapsed') });
    for (const seat of seats) seat.rect = rel(seat.field.getBoundingClientRect());
    // a duel shares one card size between both halves so the table reads as balanced
    const duel = seats.length === 2;
    const shared = duel ? Math.min(...seats.map((x) => fitWidth(x.rect.h))) : null;
    const seatUids = (pid) => bf.filter((u) => ctx.state.objects[u]?.controller === pid && !foreignSet.has(u));
    // side-by-side opponent strips share one card size (the most crowded strip sets it), so the top
    // half reads as one even row of boards rather than a patchwork of scales
    let stripW = null;
    const strips = seats.filter((x) => x.mirror && !x.hidden && x.rect.h >= 20);
    if (strips.length > 1) {
      stripW = Math.min(...strips.map((x) => layoutSeat(ctx.state, x.rect, seatUids(x.pid), { cw: Math.min(maxW, fitWidth(x.rect.h)), minW, mirror: true, foreignAttachments: foreign }).cw));
    }
    el.myField.classList.toggle('is-empty', !!ctx.me && ctx.state.phase === 'playing' && !seatUids(selfId()).length);
    for (const seat of seats) {
      const uids = seatUids(seat.pid);
      const rect = seat.rect;
      if (seat.hidden || rect.h < 20) {
        // collapsed strip: park its cards at the bar, invisible
        for (const uid of uids) { const n = ctx.nodes.get(uid); if (n) n.classList.add('parked'); }
        continue;
      }
      const want = Math.min(maxW, seat.mirror && stripW ? stripW : (shared ?? fitWidth(rect.h)));
      const { placements, cw } = layoutSeat(ctx.state, rect, uids, { cw: want, minW, mirror: seat.mirror, hoverKey: ctx.hoverPile, foreignAttachments: foreign });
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
    const u = ctx.u, cw = 180 * u * ctx.settings.cardScale;
    const left = el.plate.getBoundingClientRect().right - rootR.left + 20 * ctx.uc;
    let right = el.rail.getBoundingClientRect().left - rootR.left - 20 * ctx.uc;
    right = layoutFlashback(right, rootR, cw);
    const uids = handUids();
    const dragging = drag.payload?.from === 'hand' ? drag.payload.uid : null;
    const list = dragging && ctx.handGap != null ? uids.filter((x) => x !== dragging) : uids;
    const geom = layoutHand(list, { left, right, bottom: rootR.height, cw, show: ctx.handShow || 0.64, hover: ctx.handHover, gapAt: ctx.handGap, dragging: !!dragging });
    ctx.handGeom = geom;
    const playable = playableSet();
    for (const pl of geom.placements) {
      const n = ctx.nodes.get(pl.uid);
      if (!n) continue;
      n.style.setProperty('--cw', `${pl.cw}px`);
      n.style.transform = `translate(${pl.x.toFixed(1)}px, ${pl.y.toFixed(1)}px) rotate(${pl.rot.toFixed(2)}deg) scale(${pl.scale})`;
      n.style.zIndex = pl.z;
      n.classList.toggle('lifted', pl.scale > 1);
      n.classList.toggle('playable', playable.has(pl.uid));
    }
    // the drop zone covers the resting hand
    const zr = { left, right, top: rootR.height - geom.ch * (ctx.handShow || 0.64) - 10 * u };
    Object.assign(el.handZone.style, { left: `${zr.left}px`, width: `${Math.max(0, zr.right - zr.left)}px`, top: `${zr.top}px` });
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
    const fw = cw; // hand size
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
    Object.assign(el.flashback.style, { left: `${right - w}px`, top: `${rootR.height - ch * (ctx.handShow || 0.64)}px`, width: `${w}px`, height: `${ch}px` });
    [...el.flashback.children].forEach((n, i) => { n.style.left = `${i * step}px`; });
    return right - w - real * 1.5; // a card and a half of gap keeps it apart from the hand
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

  function layout() {
    if (!ctx.state) return;
    applyScale();
    layoutSeatsCss();
    layoutField();
    layoutHandNodes();
    drawCombatLines();
    drawTargets();
  }

  // Settings › Maximise the active player: an opponent's turn maximises their board; your own turn goes
  // back to the board you chose (none by default). Checked as the turn changes, so a click mid-turn sticks.
  function followActive() {
    const st = ctx.state, active = st?.turn?.active;
    if (!ctx.settings.followActive || seatEls.size < 2 || !active || st.phase !== 'playing') { ctx.followedTurn = null; return; }
    const key = `${st.turn.number}:${active}`;
    if (ctx.followedTurn === key) return;
    ctx.followedTurn = key;
    ctx.zoomPid = active !== selfId() && seatEls.has(active) ? active : (ctx.userZoom && seatEls.has(ctx.userZoom) ? ctx.userZoom : null);
  }

  function layoutSeatsCss() {
    followActive();
    const n = seatEls.size;
    root.classList.toggle('ffa', n > 1);
    root.classList.toggle('duel', n <= 1);
    root.classList.toggle('crowd', n >= 4); // five or more players: plates give their chips a row of their own
    el.opps.dataset.n = n;
    el.opps.classList.toggle('has-zoom', !!ctx.zoomPid);
    for (const [pid, s] of seatEls) {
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
    tk.textContent = mt ? `G${mt.games.length + (state.phase === 'ended' ? 0 : 1)} ${byMe.map((p) => mt.wins[p.id] || 0).join('–')}` : 'Table';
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
        const seat = h('section.tb-seat', { dataset: { pid: p.id } }, parts.plate, field, h('button.tb-zoom', { type: 'button', dataset: { act: 'zoom', pid: p.id }, title: 'Zoom (Esc to return)', html: '<svg viewBox="0 0 24 24" class="tb-ico"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>' }));
        s = { seat, field, parts };
        seatEls.set(p.id, s);
        ro.observe(field); // strips resize (zoom, players leaving) without the window changing
      }
      if (el.opps.children[i] !== s.seat) el.opps.insertBefore(s.seat, el.opps.children[i] || null);
      s.seat.style.setProperty('--seat', playerColour(state, p.id));
      s.seat.classList.toggle('active', state.turn?.active === p.id);
      layMat(s.field, p.playmat);
      updatePlate(s.parts, p);
    });

    // my plate + piles
    const selfP = state.players.find((p) => p.id === selfId());
    layMat(el.myField, selfP?.playmat);
    if (selfP) {
      if (!ctx.myParts || ctx.myParts.pid !== selfP.id) {
        ctx.myParts = { ...buildPlate(selfP.id, true), pid: selfP.id };
        el.plate.replaceChildren(ctx.myParts.plate);
        el.piles.replaceChildren(...['library', 'graveyard', 'exile', 'command'].map((z) => makePile(selfP.id, z, false)));
      }
      updatePlate(ctx.myParts, selfP);
      for (const pile of el.piles.children) updatePile(pile, selfP.id, pile.dataset.pile);
      el.piles.classList.toggle('cmdr', isCommander());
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

    markCombat();
    renderLadder();
    renderAction();
    renderLog(events);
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

  function renderStack(live) {
    const list = el.stack.querySelector('.tb-stacklist');
    const uids = [...ctx.state.zones.stack].reverse(); // top first
    el.stack.classList.toggle('is-empty', uids.length === 0);
    el.stack.querySelector('.tb-stackn').textContent = uids.length ? uids.length : '';
    const want = [];
    uids.forEach((uid, i) => {
      const o = ctx.state.objects[uid];
      if (!o) return;
      const n = ensureNode(uid, 'stack');
      fillObjNode(ctx, n, o, 'stack');
      n.style.setProperty('--cw', 'calc(var(--u) * 84)');
      n.style.transform = '';
      n.style.zIndex = '';
      const c = cardOf(ctx.state, o);
      let row = n.parentNode?.classList.contains('tb-stackitem') ? n.parentNode : null;
      if (!row) {
        row = h('div.tb-stackitem', {}, n, h('div.tb-stackmeta'));
      }
      const pl = ctx.state.players.find((p) => p.id === o.controller);
      const meta = row.querySelector('.tb-stackmeta');
      const aim = (o.targets || []).filter((t) => ctx.state.objects[t] || ctx.state.players.some((p) => p.id === t)).map((t) => targetLabel(ctx.state, t, ctx.me));
      const ab = o.ability;
      const title = ab ? `${ab.name} · ${ab.kind === 'trigger' ? 'trigger' : 'ability'}` : c ? cardName(c, o.face || 0) : 'Face-down spell';
      const mh = `<div class="tb-sname">${esc(title)}</div>${ab?.text ? `<div class="tb-stext">${esc(ab.text)}</div>` : ''}<div class="tb-sby" style="--seat:${playerColour(ctx.state, o.controller)}">${esc(pl?.name || '')}${o.resolving ? ' · resolving…' : ''}</div>${aim.length ? `<div class="tb-starget">→ ${esc(aim.join(', '))}</div>` : ''}`;
      row.classList.toggle('is-ability', !!ab);
      if (meta._h !== mh) { meta.innerHTML = mh; meta._h = mh; }
      row.classList.toggle('top', i === 0);
      row.style.setProperty('--seat', playerColour(ctx.state, o.controller));
      want.push(row);
      live.add(uid);
    });
    want.forEach((row, i) => { if (list.children[i] !== row) list.insertBefore(row, list.children[i] || null); });
    while (list.children.length > want.length) list.lastChild.remove();
    renderWindow();
    renderChoice();
  }

  // A choice the engine is waiting on (a trigger's target, a search, the legend rule): the chooser gets
  // the dialog once by itself and a button to reopen it; everyone else sees who is choosing.
  function renderChoice() {
    const c = ctx.state.phase === 'playing' ? ctx.state.choice : null;
    let box = el.stack.querySelector('.tb-choice');
    if (!box) {
      box = h('div.tb-choice', { hidden: true }, h('span.tb-ctext'), h('button.tb-btn.small.primary.tb-cbtn', { type: 'button', text: 'Choose…', on: { click: () => openChoice() } }));
      el.stack.querySelector('.tb-window').before(box);
    }
    box.hidden = !c;
    // the choice moved on (answered elsewhere, or a new one): drop its picker
    if (choicePicking && (!c?.mine || c.id !== choicePicking)) { choicePicking = null; ctx.ui.cancelPick(); }
    if (mayAsked && c?.id !== mayAsked) { mayAsked = null; ctx.ui.closeMay(); }
    if (!c) { choiceShown = null; return; }
    const who = ctx.state.players.find((p) => p.id === c.pid)?.name || 'Someone';
    box.querySelector('.tb-ctext').textContent = c.mine ? c.prompt : `${who} is choosing: ${c.prompt}`;
    box.querySelector('.tb-cbtn').hidden = !c.mine;
    box.classList.toggle('mine', !!c.mine);
    if (c.mine && choiceShown !== c.id) { choiceShown = c.id; openChoice(); }
  }
  let choiceShown = null;
  let mayAsked = null; // the id of the "you may" question on screen
  let choicePicking = null; // the id of the choice whose cards are being clicked on the table
  // Cards and players are clicked where they are (a target, a card to discard or sacrifice); what
  // isn't on the table (a library search, a mode) opens as a sheet of cards or a list.
  async function openChoice() {
    const c = ctx.state.choice;
    if (!c?.mine) return;
    if (c.mana) { // "add N mana in any combination of colors": a colour picker, not every combination
      const v = await ctx.ui.pickMana(c.prompt, c.mana.n, { sub: c.mana.note ? `Choose ${c.mana.n} mana — ${c.mana.note}.` : undefined });
      if (v && ctx.state.choice?.id === c.id) ctx.send({ type: 'choose', id: c.id, values: [v] });
      return;
    }
    const opts = c.options.map((o) => ({ value: o.value, label: o.label || targetLabel(ctx.state, o.value, ctx.me), card: o.card, disabled: o.disabled }));
    if (c.order) {
      const v = await ctx.ui.pickOrder(c.prompt, opts);
      if (v && ctx.state.choice?.id === c.id) ctx.send({ type: 'choose', id: c.id, values: v });
      return;
    }
    if (c.always) { // "you may …": yes or no, and yes from now on
      if (mayAsked) return; // already open (perhaps folded away with "See the board")
      mayAsked = c.id;
      const v = await ctx.ui.askMay(c.prompt, { card: c.source || ctx.state.zones.stack.at(-1) || null });
      if (mayAsked === c.id) mayAsked = null;
      if (v && ctx.state.choice?.id === c.id) ctx.send({ type: 'choose', id: c.id, values: [v.yes ? 'yes' : 'no'], ...(v.always && { always: true }) });
      return;
    }
    const min = c.min ?? 1, max = c.max ?? 1;
    choicePicking = c.id;
    const picked = await ctx.ui.pickOnTable(c.prompt, opts, { min, max, okLabel: min === 0 ? 'Done (none is fine)' : 'Done', source: c.source || null });
    if (choicePicking === c.id) choicePicking = null;
    if (!picked || ctx.state.choice?.id !== c.id) return; // cancelled: the Choose… button reopens it
    ctx.send({ type: 'choose', id: c.id, values: picked });
  }

  // The response window on the top of the stack: one timer bar for everyone (so the pause never says
  // who could respond), Pass and Hold for those in it.
  function renderWindow() {
    const st = ctx.state;
    const pr = st.phase === 'playing' ? st.priority : null;
    const box = el.stack.querySelector('.tb-window');
    box.hidden = !pr;
    el.stack.classList.toggle('responding', !!pr?.mine);
    el.stack.classList.toggle('has-window', !!pr);
    if (!pr) { box._key = null; return; }
    const name = (pid) => (pid === ctx.me ? 'You' : st.players.find((p) => p.id === pid)?.name || 'Someone');
    const waiting = pr.players.filter((pid) => !pr.passed.includes(pid));
    const holding = pr.holding.filter((pid) => waiting.includes(pid));
    const text = holding.length ? `${holding.map(name).join(', ')} ${holding.length === 1 && holding[0] !== ctx.me ? 'is' : 'are'} thinking…`
      : pr.mine && pr.step ? `${LADDER_LABEL[pr.step] || 'This step'}: act, or pass to move on`
      : pr.mine ? 'Respond, or pass to let it resolve'
      : pr.players.includes(ctx.me) ? `You passed · waiting on ${waiting.map(name).join(', ')}`
      : `Waiting on ${waiting.map(name).join(', ')}`;
    box.querySelector('.tb-wtext').textContent = text;
    const pass = box.querySelector('.tb-wpass');
    const hold = box.querySelector('.tb-whold');
    pass.hidden = !pr.mine; hold.hidden = !pr.mine || pr.holding.includes(ctx.me);
    // Counter: only for a player in the window holding a counter they can cast now (the server sends
    // this list to that player alone, so it says nothing to anyone else).
    const counter = box.querySelector('.tb-wcounter');
    const counters = pr.mine ? counterResponses() : [];
    counter.hidden = !counters.length;
    box.classList.toggle('can-counter', counters.length > 0);
    const one = counters.length === 1 && counters[0].targets.length === 1;
    counter.textContent = counters.length && !one ? 'Counter…' : 'Counter';
    counter.title = one ? `Cast ${counters[0].name} (${counters[0].cost}) on ${spellName(counters[0].targets[0])} · Shift-click to pick the mana` : 'Choose a counter and its target · Shift-click to pick the mana';
    pass.title = `Pass (${kb('nextStep')})`; hold.title = `Hold the timer up to 30 seconds (${kb('hold')})`;
    box.classList.toggle('held', holding.length > 0);
    // the bar runs from what is left down to nothing; restarted whenever the server's numbers change
    const key = `${pr.uid}|${pr.endsIn}|${pr.passed.length}|${pr.holding.length}`;
    if (box._key === key) return;
    box._key = key;
    const bar = box.querySelector('.tb-wbar i');
    box._anim?.cancel();
    if (pr.paused) return; // a replay: no clock is running
    const from = Math.min(1, pr.endsIn / pr.length);
    // the last second warms to red, so a pass-or-respond moment doesn't slip by unnoticed
    const dur = Math.max(1, pr.endsIn);
    const warm = Math.max(0, Math.min(1, 1 - 1200 / dur));
    box._anim = bar.animate(warm > 0 && !holding.length
      ? [{ transform: `scaleX(${from})`, filter: 'none' }, { filter: 'none', offset: warm }, { transform: 'scaleX(0)', filter: 'hue-rotate(-38deg) saturate(1.9) brightness(1.1)' }]
      : [{ transform: `scaleX(${from})` }, { transform: 'scaleX(0)' }], { duration: dur, fill: 'forwards', easing: 'linear' });
  }

  const counterResponses = () => (ctx.state.mana?.responses || []).filter((r) => r.counter);
  const spellName = (uid) => { const o = ctx.state.objects[uid]; const c = o && cardOf(ctx.state, o); return c ? cardName(c, o.face || 0) : 'a face-down spell'; };

  // One click: the top spell is the target and the engine pays. With several counters, or several
  // spells to aim at, a short list asks which (top first, pre-selected); Shift picks the mana.
  async function counterNow(manual = false) {
    const opts = counterResponses().flatMap((r) => r.targets.map((t) => ({ r, t })));
    if (!opts.length) return;
    let pick = opts[0];
    if (opts.length > 1 && opts.every((o) => o.r === opts[0].r)) {
      // one counterspell, several spells it could hit: click the spell on the stack
      const t = await ctx.ui.pickOnTable(`${opts[0].r.name}: click the spell to counter`, opts.map((o) => ({ value: o.t, label: spellName(o.t) })), { source: opts[0].r.uid });
      if (!t) return;
      pick = opts.find((o) => o.t === t[0]);
    } else if (opts.length > 1) {
      pick = await ctx.ui.choose('Counter which spell?', opts.map((o, i) => ({ label: `${o.r.name} ${o.r.cost} → ${spellName(o.t)}`, value: o, primary: i === 0 })));
      if (!pick) return;
    }
    const action = { type: 'cast', uid: pick.r.uid, face: pick.r.face, targets: [pick.t] };
    const pay = await pickPayment(ctx, pick.r.name, pick.r.cost, { manual });
    if (pay === null) return;
    if (pay) action.pay = pay;
    ctx.send(action);
  }

  // Phase stops live on the server (turns.js): on my turn the ladder edits where the game waits for
  // me (main phases always do); on anyone else's, where I get a window to respond.
  const ALWAYS_STOP = ['main1', 'main2'];
  const stopCtx = () => (ctx.state.turn?.active === ctx.me && ctx.state.phase === 'playing' ? 'mine' : 'theirs');
  function toggleStop(step) {
    const st = ctx.state.stops;
    if (!st || step === 'untap') return;
    const which = stopCtx();
    if (which === 'mine' && ALWAYS_STOP.includes(step) && !st.skip) { ctx.ui.toast('Your main phases always stop for you'); return; }
    const s = new Set(st[which]);
    s.has(step) ? s.delete(step) : s.add(step);
    ctx.send({ type: 'stops', [which]: [...s] });
  }
  const toggleFull = () => { if (ctx.state.stops) ctx.send({ type: 'stops', full: !ctx.state.stops.full }); };
  // Auto-skip (on by default): main phases with nothing to play, blocks with nothing that can block and
  // the deal-damage prompt go by on their own.
  const toggleSkip = () => { if (ctx.state.stops) ctx.send({ type: 'stops', skip: !ctx.state.stops.skip }); };
  const LADDER = [['Beginning', ['untap', 'upkeep', 'draw']], ['', ['main1']], ['Combat', ['beginCombat', 'attackers', 'blockers', 'damage', 'endCombat']], ['', ['main2']], ['Ending', ['end', 'cleanup']]];
  const LADDER_LABEL = { ...STEP_LABEL, beginCombat: 'Begin combat', main1: 'Main phase 1', main2: 'Main phase 2' };
  function renderLadder() {
    const st = ctx.state;
    const my = st.stops;
    const which = stopCtx();
    const stops = new Set(my ? (my.full ? STEPS : which === 'mine' ? [...(my.skip ? [] : ALWAYS_STOP), ...my.mine] : my.theirs) : []);
    const fixed = (s) => which === 'mine' && ALWAYS_STOP.includes(s) && !my?.skip;
    const stopTitle = (s) => (!my ? LADDER_LABEL[s] : s === 'untap' ? `${LADDER_LABEL[s]} · no one gets to act here` : fixed(s) ? `${LADDER_LABEL[s]} · your main phases always stop (turn Auto-skip off to keep it so)`
      : which === 'mine' && ALWAYS_STOP.includes(s) && !stops.has(s) ? `${LADDER_LABEL[s]} · waits when you have something to play · click to always stop here`
      : `${LADDER_LABEL[s]} · click to ${stops.has(s) ? 'remove the' : 'set a'} stop ${which === 'mine' ? 'on your turn' : 'on other players’ turns'}`);
    const activeP = st.players.find((p) => p.id === st.turn?.active);
    const mine = st.turn?.active === ctx.me;
    const cur = st.turn?.step;
    const curI = STEPS.indexOf(cur);
    const playing = st.phase === 'playing';
    const dn = st.day === 'night' || st.day === 'day' ? st.day : null;
    const SUN = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4.6"/><g stroke-linecap="round">' + [0, 45, 90, 135, 180, 225, 270, 315].map((d) => `<line x1="12" y1="2.6" x2="12" y2="5.2" transform="rotate(${d} 12 12)"/>`).join('') + '</g></svg>';
    const MOON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15.5 3.2a8.6 8.6 0 1 0 5.3 13.6A7 7 0 0 1 15.5 3.2z"/><circle class="st" cx="6" cy="5" r=".9"/><circle class="st" cx="9.5" cy="2.8" r=".6"/></svg>';
    const dayHtml = dn ? `<div class="tb-daynight ${dn}" title="${dn === 'day' ? 'Day: if the active player casts no spells this turn, it becomes night next turn.' : 'Night: if a player casts two or more spells this turn, it becomes day next turn.'}"><span class="tb-dnicon">${dn === 'day' ? SUN : MOON}</span><span class="tb-dnlabel">${dn === 'day' ? 'Day' : 'Night'}</span></div>` : '';
    const html = dayHtml + `<div class="tb-ladhead" style="--seat:${activeP ? playerColour(st, activeP.id) : 'var(--tb-brass)'}"><span class="tb-turnno">Turn ${st.turn?.number ?? 0}</span><span class="tb-whose">${playing ? (mine ? 'Your turn' : `${esc(activeP?.name || '')}’s turn`) : st.phase === 'mulligan' ? 'Mulligans' : ''}</span></div>`
      + LADDER.map(([name, g]) => `<div class="tb-ladgroup${g.includes(cur) ? ' here' : ''}">${name ? `<span class="tb-ladname">${name}</span>` : ''}${g.map((s) => `<button type="button" class="tb-step${playing && s === cur ? ' cur' : ''}${playing && STEPS.indexOf(s) < curI ? ' past' : ''}${stops.has(s) ? ' stop' : ''}${fixed(s) ? ' fixed' : ''}" data-act="stop" data-step="${s}" title="${esc(stopTitle(s))}"><i class="tb-stopdot"></i><span>${STEP_LABEL[s]}</span></button>`).join('')}</div>`).join('')
      + (my ? `<div class="tb-ladkey"><i class="tb-stopdot"></i><span class="tb-ladfor">${which === 'mine' ? 'Your turn' : 'Their turns'}</span><button type="button" class="tb-fullctl${my.full ? ' on' : ''}" data-act="fullControl" title="Full control: stop at every step (${kb('fullControl')})">Full control</button><button type="button" class="tb-fullctl tb-autoskip${my.skip ? ' on' : ''}" data-act="autoSkip" title="Auto-skip: main phases with nothing to play, blocks with nothing that can block, and the deal-damage prompt go by on their own">Auto-skip</button>${my.passing ? `<button type="button" class="tb-fullctl tb-passing on" data-act="stopPassing" title="Passing until your next turn, or until a spell or ability goes on the stack. Click (or tap ${esc(kb('nextStep'))}) to stop.">Passing · stop</button>` : ''}</div>` : '');
    if (el.ladder._h !== html) { el.ladder.innerHTML = html; el.ladder._h = html; }
    el.ladder.classList.toggle('mine', mine);
    if (dn) root.dataset.daynight = dn; else delete root.dataset.daynight; // tints the felt (table.css)
    el.ladder.style.setProperty('--seat', activeP ? playerColour(st, activeP.id) : 'var(--tb-brass)');
    // midline chip
    const chip = el.mid.querySelector('.tb-turnchip');
    const ch = playing ? `<span class="tb-dot" style="--seat:${activeP ? playerColour(st, activeP.id) : '#888'}"></span>${mine ? 'Your turn' : `${esc(activeP?.name || '')}’s turn`}<span class="tb-sep">·</span><span class="tb-chipstep">${LADDER_LABEL[cur] || ''}</span>` : '';
    if (chip._h !== ch) { chip.innerHTML = ch; chip._h = ch; }
    el.mid.classList.toggle('mine', mine);
    el.mid.style.setProperty('--seat', activeP ? playerColour(st, activeP.id) : 'var(--tb-brass)');
  }

  // Where Next step will stop: the next of my stops this turn (others' windows and combat may stop it sooner).
  function nextStepName() {
    const st = ctx.state;
    const i = STEPS.indexOf(st.turn?.step);
    if (i < 0 || i >= STEPS.length - 1) return 'Next turn';
    const my = st.stops;
    const next = STEPS.slice(i + 1).find((s) => !my || my.full || ALWAYS_STOP.includes(s) || my.mine.includes(s));
    return next ? STEP_LABEL[next] : 'Next turn';
  }

  // What the big button does during combat (null: the usual Next step).
  function combatAction() {
    const st = ctx.state, c = st.combat, step = st.turn?.step;
    if (st.phase !== 'playing' || !ctx.me || selfPlayer()?.lost) return null;
    const mine = st.turn?.active === ctx.me;
    const myCount = (f) => st.zones.battlefield.filter((u) => { const o = st.objects[u]; return o && o.controller === ctx.me && f(o); }).length;
    if (mine && step === 'main1') return { main: 'To combat', sub: 'choose attackers', mode: 'combat' };
    if (mine && step === 'attackers' && c && !c.declared) {
      const n = myCount((o) => o.attacking);
      const tax = st.mana?.attackCost; // Ghostly Prison and its kin
      return n ? { main: `Attack with ${n}`, sub: tax ? (tax.ok ? `costs ${tax.n} mana` : `can’t pay ${tax.n} mana`) : 'confirm attackers', mode: 'attack' } : { main: 'No attacks', sub: 'skip combat', mode: 'attack' };
    }
    if (step === 'blockers' && c?.declared && c.defenders?.includes(ctx.me) && !c.blocksDone?.includes(ctx.me)) {
      const n = myCount((o) => o.blocking);
      return { main: n ? `Block with ${n}` : 'No blocks', sub: 'done blocking', mode: 'block' };
    }
    if (mine && step === 'blockers' && c?.declared) {
      const waiting = (c.waiting || []).map((pid) => st.players.find((p) => p.id === pid)?.name).filter(Boolean);
      if (waiting.length) return { main: 'Waiting for blocks', sub: waiting.join(', '), mode: 'off' };
      return { main: 'Deal damage', sub: 'worked out for you', mode: 'damage' };
    }
    return null;
  }

  let pressedAt = -Infinity, heldUntil = 0; // the big button: when you last pressed it (the change that follows is your own doing), and until when it takes no press
  function renderAction() {
    const st = ctx.state;
    const btn = el.action.querySelector('[data-act="primary"]');
    const mine = st.turn?.active === ctx.me;
    let main = '', sub = '', mode = 'idle';
    if (!ctx.me) { main = 'Spectating'; mode = 'off'; }
    else if (st.phase === 'mulligan') { main = 'Mulligans'; sub = 'Choose your hand'; mode = 'off'; }
    else if (st.phase === 'ended') { main = 'Game over'; sub = 'Results'; mode = 'results'; }
    else if (st.phase !== 'playing') { main = 'Waiting'; mode = 'off'; }
    else if (st.priority?.mine) { main = 'Pass'; sub = st.priority.step === 'damage' ? 'damage dealt · move on' : st.priority.step ? 'move on' : 'let it resolve'; mode = 'pass'; }
    else if (st.priority?.step) { const w = st.priority.players.filter((id) => !st.priority.passed.includes(id)).map((id) => st.players.find((p) => p.id === id)?.name).filter(Boolean); main = 'Waiting'; sub = `on ${w.join(', ')}`; mode = 'off'; }
    else if (st.zones.stack.length) { main = 'Stack'; sub = 'resolving…'; mode = 'off'; }
    else if (mine && st.discard > 0) { main = `Discard ${st.discard}`; sub = 'down to 7 cards'; mode = 'discard'; }
    else if (combatAction()) ({ main, sub, mode } = combatAction());
    else if (mine) { main = st.turn?.step === 'cleanup' ? 'End turn' : 'Next step'; sub = `to ${nextStepName()}`; mode = 'next'; }
    else { const a = st.players.find((p) => p.id === st.turn?.active); main = `${a?.name || 'Their'}’s turn`; sub = 'Waiting'; mode = 'off'; }
    btn.querySelector('.tb-act-main').textContent = main;
    btn.querySelector('.tb-act-sub').textContent = sub;
    // The window ran out by itself: a Pass click already on its way is not meant for what the button says now (primary())
    if (mode !== btn.dataset.mode) {
      if (btn.dataset.mode === 'pass' && performance.now() - pressedAt > 1500) heldUntil = performance.now() + 350;
      pressedAt = -Infinity;
    }
    btn.dataset.mode = mode;
    btn.disabled = mode === 'off';
    // declaring attackers: "All attack" beside the confirm / "No attacks" button
    const all = el.action.querySelector('.tb-allattack');
    const ready = mode === 'attack' && st.turn?.step === 'attackers' ? readyAttackers() : [];
    all.hidden = !ready.length;
    if (ready.length) all.querySelector('.tb-act-sub').textContent = `${plural(ready.length + st.zones.battlefield.filter((u) => st.objects[u]?.controller === ctx.me && st.objects[u].attacking).length, 'creature')}`;
    el.action.classList.toggle('mine', mine && st.phase === 'playing');
    const et = el.action.querySelector('.tb-endturn');
    et.disabled = !(mine && st.phase === 'playing');
    et.querySelector('kbd').textContent = kb('endTurn');
    et.title = `End turn (${kb('endTurn')})`;
    const ub = el.action.querySelector('[data-act="undo"]'), un = st.phase === 'playing' ? st.undo : null;
    ub.hidden = !(un?.mine || un?.canAsk);
    if (!ub.hidden) {
      ub.querySelector('span').textContent = un.mine ? 'Undo' : 'Request undo';
      ub.querySelector('kbd').textContent = kb('undo');
      ub.title = `${un.mine ? 'Take back' : 'Ask them to take back'}: ${un.text}`;
    }
    btn.title = mode !== 'off' && mode !== 'results' ? `${main} (${kb('nextStep')})` : '';
    const c = st.combat;
    el.action.querySelector('.tb-adjdmg').hidden = !(ctx.me && st.phase === 'playing' && st.turn?.step === 'damage' && c?.damage && !c.damage.final && !selfPlayer()?.lost && !noHands(ctx));
    const out = !!(selfPlayer()?.lost || selfPlayer()?.conceded);
    for (const b of el.action.querySelectorAll('.tb-tool:not(.tb-endturn)')) b.disabled = !ctx.me || st.phase !== 'playing' || out;
    root.classList.toggle('tb-out', out && st.phase === 'playing');
    if (out && st.phase === 'playing') { btn.querySelector('.tb-act-sub').textContent = 'You are out · watching'; }
  }

  // ---------- log & chat ----------
  let logSeen = null; // how many messages from others you have seen (null: just sat down)
  function renderLog() {
    const st = ctx.state;
    const list = el.log.querySelector('.tb-loglist');
    const items = [...(st.log || [])];
    if (!items.some((e) => e.type === 'chat')) for (const c of st.chat || []) items.push({ type: 'chat', by: c.pid, message: c.text, text: c.text, at: c.at, seq: (c.at || 0) });
    const keyOf = (e) => `${e.seq}|${e.type}|${e.text}`;
    const sig = items.map(keyOf).join('\n');
    if (list._sig !== sig) {
      list._sig = sig;
      const atBottom = list.scrollHeight - list.scrollTop - list.clientHeight < 40;
      list.innerHTML = items.slice(-100).map((e) => {
        const who = st.players.find((p) => p.id === e.by);
        const col = who ? playerColour(st, who.id) : '#8a7d6b';
        if (e.type === 'chat') return `<div class="tb-logline chat" style="--seat:${col}"><b>${esc(who?.name || '?')}</b> ${esc(e.message ?? e.text)}</div>`;
        if (e.type === 'emote') return `<div class="tb-logline emote" style="--seat:${col}"><b>${esc(who?.name || '?')}</b> <i>${esc(EMOTE_TEXT[e.kind] || e.text || '')}</i></div>`;
        const cardRef = e.card && st.cards?.[e.card] ? ` data-card="${esc(e.card)}"` : '';
        return `<div class="tb-logline${e.type === 'turn' ? ' turn' : ''}${e.manual ? ' manual' : ''}" style="--seat:${col}"${cardRef}>${esc(e.text || e.type)}</div>`;
      }).join('');
      if (atBottom || !ctx.logInit) { list.scrollTop = list.scrollHeight; requestAnimationFrame(() => { list.scrollTop = list.scrollHeight; }); }
      ctx.logInit = true;
    }
    // shut unless asked for (the button in the rail's header): the space goes to the stack. A dot says someone spoke meanwhile.
    el.log.classList.toggle('open', !!ctx.logOpen);
    const said = items.filter((e) => (e.type === 'chat' || e.type === 'emote') && e.by !== ctx.me).length;
    if (ctx.logOpen || logSeen == null || said < logSeen) logSeen = said;
    const btn = el.railhead.querySelector('.tb-logbtn');
    btn.classList.toggle('on', !!ctx.logOpen);
    btn.classList.toggle('unread', said > logSeen);
    btn.setAttribute('aria-expanded', String(!!ctx.logOpen));
  }
  const EMOTE_TEXT = { nice: 'Nice!', thinking: 'Thinking…', oops: 'Oops', gg: 'Good game' };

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

  // ---------- event side effects (bubbles, banners) ----------
  // A new turn: a band in the active player's colour sweeps across the middle of the table with whose
  // turn it is (bold for mine, quieter for others). Never takes clicks; animations off: a toast.
  let sweepEl = null;
  // A band across the middle of the table with a title: whose turn it is, or who just went out.
  function sweep(pid, title, sub, { mine = false, out = false, hold = 750 } = {}) {
    const st = ctx.state;
    sweepEl?.remove();
    const band = h(`div.tb-sweep${mine ? '.mine' : ''}${out ? '.out' : ''}`, { style: `--seat:${out ? '#a33a2c' : playerColour(st, pid)}` },
      h('div.tb-sweep-band'),
      h('div.tb-sweep-text', {}, h('span.tb-sweep-title', { text: title }), h('span.tb-sweep-sub', { text: sub })));
    root.append(band);
    sweepEl = band;
    const ms = hold + 700;
    const reduce = ctx.settings.reduce;
    const bandAnim = band.querySelector('.tb-sweep-band').animate(reduce
      ? [{ opacity: 0 }, { opacity: 1, offset: 0.2 }, { opacity: 1, offset: 0.8 }, { opacity: 0 }]
      : [{ transform: 'scaleX(0)', transformOrigin: 'left', opacity: 0 }, { transform: 'scaleX(1)', transformOrigin: 'left', opacity: 1, offset: 0.2 },
        { transform: 'scaleX(1)', transformOrigin: 'right', opacity: 1, offset: 0.78 }, { transform: 'scaleX(0)', transformOrigin: 'right', opacity: 0 }], { duration: ms, easing: 'cubic-bezier(.3,.7,.3,1)' });
    band.querySelector('.tb-sweep-text').animate(reduce
      ? [{ opacity: 0 }, { opacity: 1, offset: 0.2 }, { opacity: 1, offset: 0.8 }, { opacity: 0 }]
      : out
        ? [{ opacity: 0, transform: 'scale(1.35)', filter: 'blur(4px)' }, { opacity: 1, transform: 'none', filter: 'none', offset: 0.2 },
          { opacity: 1, transform: 'translateY(0)', offset: 0.8 }, { opacity: 0, transform: 'translateY(30%)' }]
        : [{ opacity: 0, transform: 'translateX(-14%)', letterSpacing: '.3em' }, { opacity: 1, transform: 'none', letterSpacing: '.12em', offset: 0.24 },
          { opacity: 1, transform: 'translateX(2%)', offset: 0.78 }, { opacity: 0, transform: 'translateX(14%)' }], { duration: ms, easing: 'cubic-bezier(.3,.7,.3,1)' });
    const rm = () => { band.remove(); if (sweepEl === band) sweepEl = null; };
    bandAnim.addEventListener('finish', rm);
    bandAnim.addEventListener('cancel', rm);
    return ms;
  }
  let sweepFree = 0; // when the band showing now is done (a turn's band waits for a player-out band)
  function turnSweep(pid, number) {
    const st = ctx.state;
    const p = st?.players?.find((x) => x.id === pid);
    if (!p) return;
    const mine = pid === ctx.me;
    if (!ctx.settings.duration) { if (mine) ui.toast('Your turn', { ms: 1400, kind: 'turn' }); return; }
    const n = number ?? st.turn?.number;
    const show = () => sweep(pid, mine ? 'Your turn' : `${p.name}’s turn`, n === 1 ? 'Turn 1 · the game begins' : `Turn ${n ?? ''}`, { mine, hold: mine ? 1100 : 750 });
    const wait = sweepFree - performance.now();
    if (wait > 0) setTimeout(show, wait); else show();
  }
  // A player went out while the game goes on (free-for-all, Commander): "Ana is out", and why.
  const OUT_WHY = { concede: 'conceded', left: 'left the game', life: 'out of life', poison: 'ten poison counters', commanderDamage: '21 damage from one commander', emptyLibrary: 'drew from an empty library' };
  function outSweep(list) {
    const st = ctx.state;
    if (!list?.length || st?.phase !== 'playing') return;
    const names = list.map(({ pid }) => (pid === ctx.me ? 'You' : st.players.find((x) => x.id === pid)?.name || 'A player'));
    const left = st.players.filter((x) => !x.lost && !x.conceded).length;
    const meOut = list.some(({ pid }) => pid === ctx.me);
    const title = list.length === 1 ? (meOut ? 'You’re out' : `${names[0]} is out`) : `${names.join(' and ')} are out`;
    const why = list.length === 1 ? OUT_WHY[list[0].reason] : '';
    const sub = [why, `${left} player${left === 1 ? '' : 's'} left`, meOut ? 'you can stay and watch' : ''].filter(Boolean).join(' · ');
    if (!ctx.settings.duration) { ui.toast(`${title}. ${sub[0].toUpperCase()}${sub.slice(1)}.`, { ms: 2600 }); return; }
    const ms = sweep(list[0].pid, title, sub, { out: true, mine: meOut, hold: 1500 });
    sweepFree = performance.now() + ms;
  }
  function makeSounds(prev, next, events) {
    const S = window.Sound; if (!S) return;
    const { play, alert } = soundsFor(prev, next, { me: ctx.me, events });
    // a blow is heard as it lands: the attackers have to get there first (anim.js)
    const fought = !ctx.settings.reduce && events.some((e) => e.type === 'combatDamage' && !e.adjusted);
    if (play.length) S.play(play, fought ? 0.2 : 0);
    if (alert && (alert !== 'respond' || S.chime)) S.alert(alert);
  }
  function eventEffects(events) {
    for (const ev of events) {
      if (ev.type === 'emote' || ev.type === 'chat') bubble(ev.by, ev.type === 'emote' ? (EMOTE_TEXT[ev.kind] || ev.text) : (ev.message ?? ev.text));
      if (ev.type === 'turn') turnSweep(ev.active, ev.number);
      if (ev.type === 'roll') bubble(ev.by, ev.sides === 2 && ev.results.length === 1 && !/rolled/.test(ev.text) ? (ev.results[0] === 1 ? 'Heads' : 'Tails') : `d${ev.sides}: ${ev.results.join(' and ')}${ev.add ? ` ${ev.add > 0 ? '+' : '−'} ${Math.abs(ev.add)}` : ''}`);
      if (ev.type === 'reveal') {
        const c = ev.card && ctx.state.cards?.[ev.card];
        if (c) revealPop(c, ev.by);
      }
    }
  }
  function plateFor(pid) { return pid === selfId() ? el.plate : seatEls.get(pid)?.parts.plate; }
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
  function bubble(pid, text) {
    const p = plateFor(pid);
    if (!p || !text) return;
    const r = p.getBoundingClientRect();
    const b = h('div.tb-bubble', { text: String(text).slice(0, 80) });
    b.style.left = `${r.left + 24 * ctx.u}px`;
    if (pid === selfId()) { b.style.bottom = `${innerHeight - r.top + 8}px`; } else { b.style.top = `${r.bottom + 8}px`; b.classList.add('down'); }
    b.style.setProperty('--seat', playerColour(ctx.state, pid));
    root.append(b);
    setTimeout(() => b.classList.add('out'), 2800);
    setTimeout(() => b.remove(), 3300);
  }
  function revealPop(card, pid) {
    const who = ctx.state.players.find((p) => p.id === pid);
    const box = h('div.tb-reveal', {}, h('div.tb-reveal-cap', { text: `${who?.name || 'Someone'} reveals` }));
    const c = renderCard(card, { size: 'hover' });
    box.append(c);
    root.append(box);
    setTimeout(() => box.classList.add('out'), 2800);
    setTimeout(() => box.remove(), 3300);
  }

  function pileRect(pid, zone) {
    if (!zone) return null;
    if (zone === 'battlefield') return (pid === selfId() ? el.myField : seatEls.get(pid)?.field)?.getBoundingClientRect() || null;
    if (zone === 'stack') return el.stack.getBoundingClientRect();
    if (zone === 'hand') {
      if (pid === selfId()) { const r = el.handZone.getBoundingClientRect(); return new DOMRect(r.left + r.width / 2 - 40, r.top, 80, 112); }
      return seatEls.get(pid)?.parts.handbacks?.getBoundingClientRect() || null;
    }
    const pile = root.querySelector(`.tb-pile[data-pid="${CSS.escape(pid || '')}"][data-pile="${zone}"]`);
    if (pile && !pile.hidden) return (pile.querySelector('.tb-pile-card') || pile).getBoundingClientRect();
    return plateFor(pid)?.getBoundingClientRect() || null;
  }
  ctx.pileRect = pileRect;
  // a pile takes a card: it bumps as the card lands on it
  function pileBump(pid, zone, delay = 0) {
    if (ctx.settings.reduce) return;
    const pile = root.querySelector(`.tb-pile[data-pid="${CSS.escape(pid || '')}"][data-pile="${zone}"]`);
    if (!pile || pile.hidden) return;
    pile.animate([{ transform: 'none', filter: 'none' }, { transform: 'scale(1.1)', filter: 'brightness(1.5)', offset: 0.35 }, { transform: 'none', filter: 'none' }], { duration: 300, delay: Math.max(0, delay - 40), easing: 'ease-out' });
  }

  // ---------- effects: point at one (the star marker, a gained keyword's icon, a row in a preview) and the
  // permanent it comes from lights up on the table ----------
  let fxLit = [];
  function lightSources(list) {
    for (const n of fxLit) n.classList.remove('tb-fxsrc');
    fxLit = list.map((u) => ctx.nodes.get(u)).filter((n) => n?.isConnected);
    for (const n of fxLit) n.classList.add('tb-fxsrc');
  }
  const onFxOver = (e) => {
    const t = e.target.closest?.('[data-fx-src]');
    if (t && (root.contains(t) || t.closest('.pv-layer, .pv-hover'))) lightSources(t.dataset.fxSrc.split(' ')); else if (fxLit.length) lightSources([]);
  };
  document.addEventListener('pointerover', onFxOver);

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
      case 'toggle-log': { ctx.logOpen = !ctx.logOpen; store.set('mtg.table.logShown', ctx.logOpen); renderLog(); const l = el.log.querySelector('.tb-loglist'); l.scrollTop = l.scrollHeight; return; }
      case 'emote': return ctx.send({ type: 'emote', kind: t.dataset.kind });
      case 'undo': return takeBack();
      case 'endTurn': return ctx.send({ type: 'endTurn' });
      case 'primary': return primary();
      case 'allAttack': return allAttack();
      case 'adjust-damage': if (st.priority?.mine && st.priority.step) ctx.send({ type: 'hold' }); return damagePanel(st.combat?.damage); // the window waits while you adjust
      case 'resolve': return resolveStackObj(ctx, t.dataset.uid);
      case 'pass': return ctx.send({ type: 'pass' });
      case 'discard': return discardDown();
      case 'hold': return ctx.send({ type: 'hold' });
      case 'counter': return counterNow(e?.shiftKey);
      case 'stop': return toggleStop(t.dataset.step);
      case 'fullControl': return toggleFull();
      case 'autoSkip': return toggleSkip();
      case 'stopPassing': return ctx.send({ type: 'stops', passing: false });
      case 'zoom': ctx.zoomPid = ctx.zoomPid === t.dataset.pid ? null : t.dataset.pid; ctx.userZoom = ctx.zoomPid; layout(); return;
      case 'settings': return openSettings();
      case 'table-menu': return ui.openMenu([
        { label: 'Settings', icon: ICON.gear, run: () => openSettings() },
        { label: 'Keyboard shortcuts', icon: ICON.keys, key: '?', run: () => shortcutsHelp() },
        { label: 'Rules wiki', icon: ICON.book, key: /Mac|iPhone|iPad/.test(navigator.platform || '') ? '⌘K' : 'Ctrl+K', run: () => import('../wiki.js').then((m) => m.openWiki({ tab: 'search' })) },
        ...(ctx.me && onReport ? [{ label: 'Report a problem…', icon: ICON.flag, run: () => reportProblem() }] : []),
        ...(ctx.me && st.phase === 'playing' && !selfPlayer()?.lost && !selfPlayer()?.conceded ? [{ label: 'Concede', icon: ICON.flag, danger: true, group: 'end', run: async () => { if (await ui.confirm('Concede this game?', 'Concede', { danger: true, sub: st.players.length > 2 ? 'The others play on; you can stay and watch.' : 'Your opponent wins the game.' })) ctx.send({ type: 'concede' }); } }] : []),
        { label: st.phase === 'playing' && ctx.me ? 'Leave table' : 'Back to the tavern', icon: ICON.door, group: 'end', run: () => ctx.onLeave() },
      ], t, { title: `Table ${st.code || ''}`, align: 'end' });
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
    if (seat && e.target.closest('.tb-field')) { ctx.zoomPid = ctx.zoomPid === seat.dataset.pid ? null : seat.dataset.pid; ctx.userZoom = ctx.zoomPid; layout(); }
  });
  // the bf layer sits above the fields: route clicks on empty felt through
  el.bf.addEventListener('click', (e) => { if (e.target === el.bf) { /* nothing */ } });

  function clickPile(p) {
    const { pid, pile: zone } = p.dataset;
    if (zone === 'library') { openLibraryMenu(pid, p); return; }
    ctx.overlays?.openPile(pid, zone);
  }

  // your library: draw, mill, scry…; another living player's: make them draw, mill, look, shuffle
  function openLibraryMenu(pid, anchor) {
    if (!ctx.me || ctx.state.phase !== 'playing') return;
    const pl = ctx.state.players.find((x) => x.id === pid);
    if (!pl) return;
    if (noHands(ctx)) return sayNoHands(ctx);
    const n = pl.counts?.library ?? 0;
    if (pid === ctx.me) return ui.openMenu(libraryActions(ctx), anchor, { title: `Library · ${n}` });
    if (pl.lost || pl.conceded || selfPlayer()?.lost) return;
    ui.openMenu(opponentLibraryActions(ctx, pid), anchor, { title: `${pl.name}’s library · ${n}` });
  }

  function bumpLife(pid, d) {
    if (!ctx.me || !d) return;
    const cur = ctx.lifePending.get(pid) || { delta: 0 };
    clearTimeout(cur.timer);
    cur.delta += d;
    cur.timer = setTimeout(() => {
      const v = ctx.lifePending.get(pid);
      ctx.lifePending.delete(pid);
      if (v?.delta) ctx.send({ type: 'life', pid, delta: v.delta });
      refreshPlates();
    }, 1100);
    ctx.lifePending.set(pid, cur);
    refreshPlates();
  }
  function refreshPlates() {
    for (const [pid, s] of seatEls) { const p = ctx.state.players.find((x) => x.id === pid); if (p) updatePlate(s.parts, p); }
    const sp = ctx.state.players.find((x) => x.id === selfId());
    if (sp && ctx.myParts) updatePlate(ctx.myParts, sp);
  }

  function primary() {
    const st = ctx.state;
    if (st.phase === 'ended') { ctx.dismissed.results = false; renderOverlays(ctx); return; }
    if (st.phase !== 'playing' || performance.now() < heldUntil) return;
    pressedAt = performance.now();
    switch (el.action.querySelector('[data-act="primary"]').dataset.mode) {
      case 'combat': return ctx.send({ type: 'nextStep', to: 'attackers' });
      case 'attack': return ctx.send({ type: 'declareAttackers' });
      case 'block': return ctx.send({ type: 'declareBlockers' });
      case 'damage': return ctx.send({ type: 'combatDamage' });
      case 'pass': return ctx.send({ type: 'pass' });
      case 'discard': return discardDown();
      case 'next': return ctx.send({ type: st.turn.step === 'cleanup' ? 'endTurn' : 'nextStep' });
      default: return undefined;
    }
  }

  // Cleanup with more than seven cards: click the cards to discard (the turn waits for it).
  async function discardDown() {
    const n = ctx.state.discard;
    if (!(n > 0) || ctx.state.turn?.active !== ctx.me) return;
    const hand = () => ctx.state.zones.byPlayer[ctx.me]?.hand || [];
    const opts = hand().map((u) => ({ value: u, label: targetLabel(ctx.state, u, ctx.me) }));
    const picked = await ui.pickOnTable(`Hand size is 7: click ${n === 1 ? 'the card' : `${n} cards`} in your hand to discard`, opts, { min: n, max: n, okLabel: 'Discard' });
    if (!picked) return;
    if (picked.length !== n) { ui.toast(`Choose exactly ${n === 1 ? 'one card' : `${n} cards`}`); discardDown(); return; }
    ctx.send({ type: 'discardToHand', uids: picked });
  }

  function openSettings() {
    if (ctx.settingsApi?.openSettings) ctx.settingsApi.openSettings();
    else window.dispatchEvent(new CustomEvent('mtg:open-settings'));
  }
  const selfPlayer = () => ctx.state?.players.find((p) => p.id === ctx.me);
  const kb = (id) => keyLabel(ctx.settings.keybinds?.[id]);
  // Z and the Undo button: your own last action, else ask whoever did the last thing by hand (server/game/undo.js)
  function takeBack() {
    const u = ctx.state.undo;
    if (u?.mine) ctx.send({ type: 'undo' });
    else if (u?.canAsk) { ctx.send({ type: 'requestUndo' }); ui.toast('Asked them to take it back'); }
    else ui.toast(u?.ask ? 'Waiting for an answer' : 'Nothing to take back: only your last action, before anyone else acts, and not once hidden cards were seen', { ms: 3200 });
  }

  // The game and its last turns, kept on the host's PC with what you say went wrong (server/reports.js)
  function reportProblem() {
    ui.modal('tb-report', (box, done) => {
      const text = h('textarea.tb-input', { rows: '4', maxlength: '1000', 'aria-label': 'What went wrong?', placeholder: 'My Lightning Bolt hit the wrong creature' });
      const submit = () => { onReport?.(text.value); done(true); };
      box.append(h('h3.tb-dlg-title', { text: 'What went wrong?' }), h('p.tb-dlg-sub', { text: 'Say what happened and what you expected. The last few turns are saved on the host’s PC, hidden cards included. The game goes on.' }), text,
        h('div.tb-dlg-row', {}, h('button.tb-btn', { type: 'button', text: 'Cancel', on: { click: () => done(null) } }), h('button.tb-btn.primary', { type: 'button', text: 'Send report', on: { click: submit } })));
      text.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) submit(); });
      setTimeout(() => text.focus(), 0);
    });
  }

  function shortcutsHelp() {
    ui.modal('tb-help', (box, done) => {
      box.append(h('h3.tb-dlg-title', { text: 'Keyboard and mouse' }));
      const rows = [[kb('nextStep'), 'Next step · confirm'], [`Hold ${kb('nextStep')}`, 'Pass until your next turn (a spell or ability stops it)'], [kb('endTurn'), 'End turn'], [kb('undo'), 'Take back your last action, or ask for the last by-hand one'], [kb('draw'), 'Draw a card'], [kb('mill'), 'Mill a card'], [kb('scry'), 'Scry 1'], [kb('shuffle'), 'Shuffle your library'], [kb('untapAll'), 'Untap all'], [kb('tapHovered'), 'Tap or untap the card under the mouse'], [kb('hold'), 'Hold the response timer'], [kb('fullControl'), 'Full control: stop at every step'], [kb('close'), 'Close overlays · zoom out'], [/Mac|iPhone|iPad/.test(navigator.platform || '') ? '⌘K' : 'Ctrl+K', 'Search the rules wiki and tutorials'], ['Click', 'Tap or untap your permanent'], ['Double-click', 'Play a card from your hand (paying with your lands)'], ['Shift + double-click', 'Cast, picking which lands pay'], ['Drag', 'Move a card between zones'], ['Right-click', 'Read a card · its tools'], ['Shift-click ±', 'Life ±5']].filter(([, v]) => !noHands(ctx) || !/^(Draw a card|Mill a card|Scry 1|Shuffle your|Untap all|Tap or untap the card|Life ±5|Move a card)/.test(v))
        .map(([k, v]) => (noHands(ctx) ? [k, v.replace('Tap or untap your permanent', 'Tap a land for mana').replace(', or ask for the last by-hand one', '')] : [k, v]));
      box.append(h('div.tb-keys', { html: rows.map(([k, v]) => `<kbd>${esc(k)}</kbd><span>${esc(v)}</span>`).join('') }));
      box.append(h('div.tb-dlg-row', {}, h('button.tb-btn', { type: 'button', text: 'Rebind keys…', on: { click: () => { done(); openSettings(); } } }), h('button.tb-btn.primary', { type: 'button', text: 'Close', on: { click: () => done() } })));
    });
  }

  // ---------- keyboard ----------
  function onKey(e) {
    if (!ctx.state || e.metaKey) return;
    if (e.target.closest?.('input, textarea, select, [contenteditable]')) { if (e.key === 'Escape') e.target.blur(); return; }
    if (!root.isConnected || document.querySelector('dialog[open]')) return;
    if (ctx.preview?.isPreviewOpen?.() && e.key !== 'Escape') return;
    const st = ctx.state;
    const name = keyName(e);
    if (!name) return;
    const binds = ctx.settings.keybinds || {};
    const is = (id) => binds[id] === name;
    if (is('close') || e.key === 'Escape') {
      if (ui.escape()) return;
      if (ctx.overlays?.escape()) return;
      if (ctx.zoomPid) { ctx.zoomPid = null; ctx.userZoom = null; layout(); return; }
      ctx.preview?.closePreviews?.();
      return;
    }
    if (!e.ctrlKey && !e.altKey && !document.querySelector('.tb-scrim') && ctx.overlays?.flipKey(e.key)) { e.preventDefault(); return; }
    if (e.key === '?' && !document.querySelector('.tb-scrim')) { shortcutsHelp(); return; }
    if (document.querySelector('.tb-scrim')) return;
    if (is('nextStep')) {
      e.preventDefault();
      // held down: "Pass until…" your next turn (your own turn ends first), or until something goes on the stack
      if (!e.repeat) ctx.passHeld = false;
      if (e.repeat) { if (!ctx.passHeld && st.phase === 'playing' && ctx.me && !st.players.find((p) => p.id === ctx.me)?.lost) startPassing(); return; }
      if (st.phase === 'playing' && st.stops?.passing) { ctx.send({ type: 'stops', passing: false }); ui.toast('Stopped passing'); return; }
      if (ctx.overlays?.confirm()) return;
      if (st.phase === 'playing') primary(); // in a window: Pass
      return;
    }
    if (!ctx.me || st.phase !== 'playing' || e.ctrlKey || e.altKey) return;
    if (is('hold') && st.priority?.mine) { e.preventDefault(); ctx.send({ type: 'hold' }); return; }
    if (is('fullControl')) { e.preventDefault(); toggleFull(); return; }
    if (noHands(ctx) && ['draw', 'mill', 'scry', 'shuffle', 'untapAll'].some(is)) { e.preventDefault(); sayNoHands(ctx); return; }
    if (is('endTurn')) { if (st.turn?.active === ctx.me) { e.preventDefault(); ctx.send({ type: 'endTurn' }); } }
    else if (is('draw')) { e.preventDefault(); ctx.send({ type: 'draw', n: 1 }); }
    else if (is('mill')) { e.preventDefault(); ctx.send({ type: 'mill', n: 1 }); }
    else if (is('scry')) { e.preventDefault(); ctx.send({ type: 'peek', n: 1, reason: 'scry' }); }
    else if (is('shuffle')) { e.preventDefault(); ctx.send({ type: 'shuffle' }); }
    else if (is('undo')) { e.preventDefault(); takeBack(); }
    else if (is('untapAll')) { e.preventDefault(); ctx.send({ type: 'untapAll' }); }
    else if (is('tapHovered') && ctx.hoverUid && st.zones.battlefield.includes(ctx.hoverUid) && st.objects[ctx.hoverUid]?.controller === ctx.me) { e.preventDefault(); tapObj(ctx, ctx.hoverUid); }
  }
  document.addEventListener('keydown', onKey);
  function startPassing() {
    ctx.passHeld = true;
    const st = ctx.state;
    if (st.turn?.active === ctx.me && !st.discard) ctx.send({ type: 'endTurn' });
    ctx.send({ type: 'stops', passing: true });
    ui.toast('Passing until your next turn. A spell or ability on the stack stops it; tap Space to stop sooner.', { ms: 3600 });
  }
  const onKeyUp = (e) => { if (ctx.passHeld && keyName(e) === (ctx.settings.keybinds || {}).nextStep) ctx.passHeld = false; };
  document.addEventListener('keyup', onKeyUp);
  root.addEventListener('pointerdown', (e) => { if (!e.target.closest('.tb-menu')) ui.closeMenu(); finishAll(); }, true);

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

  // ---------- public API ----------
  function update(state, events = []) {
    const prevPhase = ctx.state?.phase;
    // the state says who we are: a spectator has no seat even if the socket gave us an id
    if (state.spectator) ctx.me = null;
    else if (state.you) ctx.me = state.you;
    ctx.cardCache = Object.assign(ctx.cardCache || {}, state.cards || {});
    ctx.state = normalise(state);
    ctx.state.cards = ctx.cardCache;
    try { ctx.preview?.primeCards?.(state.cards || {}); } catch { /* optional */ }
    ctx.settings = readSettings(ctx.settingsApi?.getSettings?.());
    applyScale();
    render(events);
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
    clearTimeout(handHoverTimer); clearTimeout(pileTimer); hideFallbackPreview();
    ui.cancelPick(); ui.closeMenu(); dismissSpotlight();
    ctx.preview?.closePreviews?.();
    for (const v of ctx.lifePending.values()) clearTimeout(v.timer);
    root.remove();
  }

  return { update, destroy, get ctx() { return ctx; } };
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
