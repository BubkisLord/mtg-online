// Input: clicks on piles and plates, life changes, the primary button, discarding, settings, take-backs, reports and the keyboard.
// A part of the game table: mountTable (table.js) installs it and shares its state through `tp`. Split out of table.js on 27 Dec 2026.
import { h, esc, keyName, keyLabel } from './util.js';
import { noHands, sayNoHands, libraryActions, opponentLibraryActions, tapObj, targetLabel } from './actions.js';
import { renderOverlays } from './overlays.js';

export function installInput(tp, { ctx, el, onReport, root, ui }) {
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
    if (pid === ctx.me) return ui.openMenu(libraryActions(ctx), anchor, { title: `Your library, ${n} cards` });
    if (pl.lost || pl.conceded || selfPlayer()?.lost) return;
    ui.openMenu(opponentLibraryActions(ctx, pid), anchor, { title: `${pl.name}’s library, ${n} cards` });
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
    for (const [pid, s] of tp.seatEls) { const p = ctx.state.players.find((x) => x.id === pid); if (p) tp.updatePlate(s.parts, p); }
    const sp = ctx.state.players.find((x) => x.id === tp.selfId());
    if (sp && ctx.myParts) tp.updatePlate(ctx.myParts, sp);
  }
  function primary() {
    const st = ctx.state;
    if (st.phase === 'ended') { ctx.dismissed.results = false; renderOverlays(ctx); return; }
    if (st.phase !== 'playing' || performance.now() < tp.heldUntil) return;
    const btn = el.action.querySelector('[data-act="primary"]');
    if (st.priority?.mine) { tp.pressedAt = performance.now(); return ctx.send({ type: 'pass' }); }
    if (btn.disabled) return;
    tp.pressedAt = performance.now();
    switch (btn.dataset.mode) {
      case 'combat': return ctx.send({ type: 'nextStep', to: 'attackers' });
      case 'attack': return ctx.send({ type: 'declareAttackers' });
      case 'block': return ctx.send({ type: 'declareBlockers' });
      case 'noattack': return tp.noAttack();
      case 'noblocks': return tp.noBlocks();
      case 'damage': return ctx.send({ type: 'combatDamage' });
      case 'skip': return startPassing();
      case 'passing': return stopPassing();
      case 'byhand': ctx.byHand = null; tp.renderAction(); return tp.renderSide();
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
    if (ctx.lifePending.size) { // life just clicked and not sent yet: that is the last thing I did
      for (const v of ctx.lifePending.values()) clearTimeout(v.timer);
      ctx.lifePending.clear();
      return refreshPlates();
    }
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
      const rows = [[kb('nextStep'), 'Press the big button: next step, confirm, pass'], [`Hold ${kb('nextStep')}`, 'Skip to your next turn (a spell, an ability or an attack stops it)'], [kb('endTurn'), 'End turn'], [kb('undo'), 'Take back your last action, or ask for the last by-hand one'], [kb('draw'), 'Draw a card'], [kb('mill'), 'Mill a card'], [kb('scry'), 'Scry 1'], [kb('shuffle'), 'Shuffle your library'], [kb('untapAll'), 'Untap all'], [kb('tapHovered'), 'Tap or untap the card under the mouse'], [kb('hold'), 'Hold the clock while you think'], [kb('counter'), 'Counter the spell on top of the stack'], [kb('fullControl'), 'Full control: stop at every step'], [kb('close'), 'Close overlays · zoom out'], [/Mac|iPhone|iPad/.test(navigator.platform || '') ? '⌘K' : 'Ctrl+K', 'Search the rules wiki and tutorials'], ['Click', 'Tap or untap your permanent'], ['Double-click', 'Play a card from your hand (paying with your lands)'], ['Shift + double-click', 'Cast, picking which lands pay'], ['Drag', 'Move a card between zones'], ['Right-click', 'Read a card · its tools'], ['Shift-click ±', 'Life ±5']].filter(([, v]) => !noHands(ctx) || !/^(Draw a card|Mill a card|Scry 1|Shuffle your|Untap all|Tap or untap the card|Life ±5|Move a card)/.test(v))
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
      if (ctx.zoomPid) { ctx.zoomPid = null; ctx.userZoom = null; tp.layout(); return; }
      if (ctx.preview?.isPreviewOpen?.()) { ctx.preview.closePreviews(); return; }
      if (ctx.logOpen) { ctx.logOpen = false; tp.renderLog(); return; }
      if (tp.escSecond && !document.querySelector('.tb-scrim')) tp.second(); // No attack, No blocks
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
      if (st.phase === 'playing' && st.stops?.passing && !st.priority?.mine) { stopPassing(); return; }
      if (ui.confirmPick()) return;
      if (ctx.overlays?.confirm()) return;
      if (st.phase === 'playing') primary(); // in a window: Pass
      return;
    }
    if (!ctx.me || st.phase !== 'playing' || e.ctrlKey || e.altKey) return;
    if (is('hold') && st.priority?.mine) { e.preventDefault(); ctx.send({ type: 'hold' }); return; }
    if (is('counter') && st.priority?.mine) { e.preventDefault(); tp.counterNow(e.shiftKey); return; }
    if (is('fullControl')) { e.preventDefault(); tp.toggleFull(); return; }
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
  function startPassing() {
    ctx.passHeld = true;
    const st = ctx.state;
    if (st.turn?.active === ctx.me && !st.discard) ctx.send({ type: 'endTurn' });
    ctx.send({ type: 'stops', passing: true });
    ui.toast(`Skipping to your next turn. A spell, an ability or an attack on you stops it; ${kb('nextStep')} stops it sooner.`, { ms: 3600 });
  }
  function stopPassing() { ctx.send({ type: 'stops', passing: false }); }
  const onKeyUp = (e) => { if (ctx.passHeld && keyName(e) === (ctx.settings.keybinds || {}).nextStep) ctx.passHeld = false; };

  Object.assign(tp, { clickPile, openLibraryMenu, bumpLife, primary, discardDown, openSettings, selfPlayer, kb, takeBack, reportProblem, shortcutsHelp, onKey, onKeyUp });
}
