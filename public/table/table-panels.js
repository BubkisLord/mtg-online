// The panels on the right: the stack, choices, the response window and Counter button, stops and the phase ladder, the action button and the log.
// A part of the game table: mountTable (table.js) installs it and shares its state through `tp`. Split out of table.js on 27 Dec 2026.
import { h, esc, setText, textHTML, cardOf, cardName, playerColour, STEPS, STEP_LABEL, plural, whoAttacks } from './util.js';
import { fillObjNode } from './cards.js';
import { roomChoice } from './dungeon.js';
import { DUNGEON_ROOMS } from '../dungeon-map.js';
import { pickPayment, pickPitch, noHands, targetLabel, pickSlots } from './actions.js';

const taxText = (t) => [t.n && `${t.n} mana`, t.pips].filter(Boolean).join(' and '); // what attacking costs: "2 mana", "{W/P}{W/P}" (Norn's Annex)
const HOLD = 350; // ms the big button takes no press after a window ran out by itself
export function installPanels(tp, { ctx, el, ensureNode, root }) {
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
      const mh = `<div class="tb-sname">${esc(title)}</div>${ab?.text ? `<div class="tb-stext">${textHTML(ab.text)}</div>` : ''}<div class="tb-sby" style="--seat:${playerColour(ctx.state, o.controller)}">${esc(pl?.name || '')}${o.resolving ? ' · resolving…' : ''}</div>${aim.length ? `<div class="tb-starget">→ ${esc(aim.join(', '))}</div>` : ''}`;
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
    setText(box.querySelector('.tb-ctext'), c.mine ? c.prompt : `${who} is choosing: ${c.prompt}`);
    const onCard = !!roomChoice(ctx); // the dungeon's next room is clicked on its card
    box.querySelector('.tb-cbtn').hidden = !c.mine || onCard;
    box.classList.toggle('mine', !!c.mine);
    if (c.mine && choiceShown !== c.id) { choiceShown = c.id; if (!onCard) openChoice(); }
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
    const picked = opts.length && opts.every((o) => DUNGEON_ROOMS[o.value]) ? await ctx.ui.pickDungeon(c.prompt, opts) : c.slots ? await pickSlots(ctx, c.prompt, c.slots, { source: c.source || null }) : await ctx.ui.pickOnTable(c.prompt, opts, { min, max, source: c.source || null });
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
    counter.title = one ? `Cast ${counters[0].name} (${counters[0].cost}) on ${spellName(counters[0].targets[0])} · Shift-click to pick the ${counters[0].exileFromHand ? 'card to exile' : 'mana'}` : 'Choose a counter and its target · Shift-click to pick the mana';
    pass.title = `Pass (${tp.kb('nextStep')})`; hold.title = `Hold the timer up to 30 seconds (${tp.kb('hold')})`;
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
    // "… Return target permanent to its owner's hand." (Lost in the Mist): its other target too
    const also = pick.r.second && await ctx.ui.pickOnTable(`${pick.r.name}: click its other target${pick.r.second.upTo ? ', or none' : ''}`, pick.r.second.legal.map((u) => ({ value: u, label: spellName(u) })), { source: pick.r.uid, ...(pick.r.second.upTo && { min: 0 }) });
    if (pick.r.second && !also) return;
    const action = { type: 'cast', uid: pick.r.uid, face: pick.r.face, targets: [pick.t, ...(also || [])], ...(pick.r.alt && { alt: pick.r.alt }) };
    // one click exiles the cheapest card that pays for it; Shift asks which
    if (manual && pick.r.exileFromHand) { action.exileHand = await pickPitch(ctx, pick.r.name, pick.r.exileFromHand, pick.r.uid); if (!action.exileHand) return; }
    const pay = await pickPayment(ctx, pick.r.name, pick.r.cost, { manual: manual && !pick.r.exileFromHand });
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
    const html = dayHtml + `<div class="tb-ladhead" style="--seat:${activeP ? playerColour(st, activeP.id) : 'var(--tb-brass)'}"><span class="tb-turnno">Turn ${st.turn?.number ?? 0}</span><span class="tb-whose">${playing ? (mine ? 'Your turn' : `${esc(activeP?.name || '')}’s turn`) : st.phase === 'mulligan' ? 'Mulligans' : ''}</span>${st.clock ? '<span class="tb-clock" data-clock="" hidden></span>' : ''}</div>`
      + LADDER.map(([name, g]) => `<div class="tb-ladgroup${g.includes(cur) ? ' here' : ''}">${name ? `<span class="tb-ladname">${name}</span>` : ''}${g.map((s) => `<button type="button" class="tb-step${playing && s === cur ? ' cur' : ''}${playing && STEPS.indexOf(s) < curI ? ' past' : ''}${stops.has(s) ? ' stop' : ''}${fixed(s) ? ' fixed' : ''}" data-act="stop" data-step="${s}" title="${esc(stopTitle(s))}"><i class="tb-stopdot"></i><span>${STEP_LABEL[s]}</span></button>`).join('')}</div>`).join('')
      + (my ? `<div class="tb-ladkey"><i class="tb-stopdot"></i><span class="tb-ladfor">${which === 'mine' ? 'Your turn' : 'Their turns'}</span><button type="button" class="tb-fullctl${my.full ? ' on' : ''}" data-act="fullControl" title="Full control: stop at every step (${tp.kb('fullControl')})">Full control</button><button type="button" class="tb-fullctl tb-autoskip${my.skip ? ' on' : ''}" data-act="autoSkip" title="Auto-skip: main phases with nothing to play, blocks with nothing that can block, and the deal-damage prompt go by on their own">Auto-skip</button>${my.passing ? `<button type="button" class="tb-fullctl tb-passing on" data-act="stopPassing" title="Passing until your next turn, or until a spell or ability goes on the stack. Click (or tap ${esc(tp.kb('nextStep'))}) to stop.">Passing · stop</button>` : ''}</div>` : '');
    if (el.ladder._h !== html) { el.ladder.innerHTML = html; el.ladder._h = html; }
    el.ladder.classList.toggle('mine', mine);
    if (dn) root.dataset.daynight = dn; else delete root.dataset.daynight; // tints the felt (table.css)
    el.ladder.style.setProperty('--seat', activeP ? playerColour(st, activeP.id) : 'var(--tb-brass)');
    // midline chip
    const chip = el.mid.querySelector('.tb-turnchip');
    const ch = playing ? `<span class="tb-dot" style="--seat:${activeP ? playerColour(st, activeP.id) : '#888'}"></span><span class="tb-chipwho">${mine ? 'Your turn' : `${esc(activeP?.name || '')}’s turn`}</span><span class="tb-sep">·</span><span class="tb-chipstep">${LADDER_LABEL[cur] || ''}</span>` : '';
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
  // "2 at Ana, 1 at Ben": how my attack is split, once it goes at more than one player or permanent
  function attackSplit() {
    const st = ctx.state, by = new Map();
    for (const u of st.zones.battlefield) { const o = st.objects[u], at = o?.controller === ctx.me && whoAttacks(st, o, ctx.me); if (at) by.set(at.key, { label: at.label, n: (by.get(at.key)?.n || 0) + 1 }); }
    return [...by.values()].map((x) => `${x.n} at ${x.label}`).join(', ');
  }
  // What the big button does during combat (null: the usual Next step).
  function combatAction() {
    const st = ctx.state, c = st.combat, step = st.turn?.step;
    if (st.phase !== 'playing' || !ctx.me || tp.selfPlayer()?.lost) return null;
    const mine = st.turn?.active === ctx.me;
    const myCount = (f) => st.zones.battlefield.filter((u) => { const o = st.objects[u]; return o && o.controller === ctx.me && f(o); }).length;
    if (mine && step === 'main1') return { main: 'To combat', sub: 'choose attackers', mode: 'combat' };
    if (mine && step === 'attackers' && c && !c.declared) {
      const n = myCount((o) => o.attacking);
      const tax = st.mana?.attackCost; // Ghostly Prison and its kin
      return n ? { main: `Attack with ${n}`, sub: tax ? (tax.ok ? `costs ${taxText(tax)}` : `can’t pay ${taxText(tax)}`) : attackSplit() || 'confirm attackers', mode: 'attack' } : { main: 'No attacks', sub: 'skip combat', mode: 'attack' };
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
  function renderAction() {
    const st = ctx.state;
    const btn = el.action.querySelector('[data-act="primary"]');
    const mine = st.turn?.active === ctx.me;
    let main = '', sub = '', mode = 'idle';
    if (!ctx.me) { main = 'Spectating'; mode = 'off'; }
    else if (st.phase === 'mulligan') { main = 'Mulligans'; sub = 'Choose your hand'; mode = 'off'; }
    else if (st.phase === 'ended') { main = 'Game over'; sub = 'Results'; mode = 'results'; }
    else if (st.phase !== 'playing') { main = 'Waiting'; mode = 'off'; }
    else if (st.driver && !st.driver.mine && st.driver.pid === ctx.me) { main = 'Controlled'; sub = `${st.players.find((p) => p.id === st.driver.by)?.name || 'someone'} plays this turn`; mode = 'off'; } // Emrakul, the Promised End
    else if (st.priority?.mine) { main = 'Pass'; sub = st.priority.step === 'damage' ? 'damage dealt · move on' : st.priority.step ? 'move on' : 'let it resolve'; mode = 'pass'; }
    else if (st.priority?.step) { const w = st.priority.players.filter((id) => !st.priority.passed.includes(id)).map((id) => st.players.find((p) => p.id === id)?.name).filter(Boolean); main = 'Waiting'; sub = `on ${w.join(', ')}`; mode = 'off'; }
    else if (st.zones.stack.length) { main = 'Stack'; sub = 'resolving…'; mode = 'off'; }
    else if (mine && st.discard > 0) { main = `Discard ${st.discard}`; sub = 'down to 7 cards'; mode = 'discard'; }
    else if (combatAction()) ({ main, sub, mode } = combatAction());
    else if (mine) { main = st.turn?.step === 'cleanup' ? 'End turn' : 'Next step'; sub = `to ${nextStepName()}`; mode = 'next'; }
    else { const a = st.players.find((p) => p.id === st.turn?.active); main = `${a?.name || 'Their'}’s turn`; sub = 'Waiting'; mode = 'off'; if (ctx.small) { main = 'Their turn'; sub = a?.name || ''; } }
    setText(btn.querySelector('.tb-act-main'), main);
    setText(btn.querySelector('.tb-act-sub'), sub);
    // The window ran out by itself: a Pass click already on its way is not meant for what the button says now (primary())
    if (mode !== btn.dataset.mode) {
      if (btn.dataset.mode === 'pass' && performance.now() - tp.pressedAt > 1500) {
        tp.heldUntil = performance.now() + HOLD;
        btn.dataset.held = ''; // marked while it takes no press (the browser check waits for it to go)
        setTimeout(() => { if (performance.now() >= tp.heldUntil) delete btn.dataset.held; }, HOLD + 10);
      }
      tp.pressedAt = -Infinity;
    }
    btn.dataset.mode = mode;
    btn.disabled = mode === 'off';
    // declaring attackers: "All attack" beside the confirm / "No attacks" button
    const all = el.action.querySelector('.tb-allattack');
    const ready = mode === 'attack' && st.turn?.step === 'attackers' ? tp.readyAttackers() : [];
    all.hidden = !ready.length;
    if (ready.length) all.querySelector('.tb-act-sub').textContent = `${plural(ready.length + st.zones.battlefield.filter((u) => st.objects[u]?.controller === ctx.me && st.objects[u].attacking).length, 'creature')}`;
    el.action.classList.toggle('mine', mine && st.phase === 'playing');
    const et = el.action.querySelector('.tb-endturn');
    et.disabled = !(mine && st.phase === 'playing');
    et.querySelector('kbd').textContent = tp.kb('endTurn');
    et.title = `End turn (${tp.kb('endTurn')})`;
    const ub = el.action.querySelector('[data-act="undo"]'), un = st.phase === 'playing' ? st.undo : null;
    ub.hidden = !(un?.mine || un?.canAsk);
    if (!ub.hidden) {
      ub.querySelector('span').textContent = un.mine ? 'Undo' : 'Request undo';
      ub.querySelector('kbd').textContent = tp.kb('undo');
      ub.title = `${un.mine ? 'Take back' : 'Ask them to take back'}: ${un.text}`;
    }
    btn.title = mode !== 'off' && mode !== 'results' ? `${main} (${tp.kb('nextStep')})` : '';
    const c = st.combat;
    el.action.querySelector('.tb-adjdmg').hidden = !(ctx.me && st.phase === 'playing' && st.turn?.step === 'damage' && c?.damage && !c.damage.final && !tp.selfPlayer()?.lost && !noHands(ctx));
    const out = !!(tp.selfPlayer()?.lost || tp.selfPlayer()?.conceded);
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
        if (e.type === 'chat') return `<div class="tb-logline chat" style="--seat:${col}"><b>${esc(who?.name || '?')}</b> ${textHTML(e.message ?? e.text)}</div>`;
        if (e.type === 'emote') return `<div class="tb-logline emote" style="--seat:${col}"><b>${esc(who?.name || '?')}</b> <i>${esc(tp.EMOTE_TEXT[e.kind] || e.text || '')}</i></div>`;
        const cardRef = e.card && st.cards?.[e.card] ? ` data-card="${esc(e.card)}"` : '';
        return `<div class="tb-logline${e.type === 'turn' ? ' turn' : ''}${e.manual ? ' manual' : ''}" style="--seat:${col}"${cardRef}>${textHTML(e.text || e.type)}</div>`;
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

  Object.assign(tp, { renderStack, counterNow, toggleStop, toggleFull, toggleSkip, renderLadder, renderAction, renderLog });
}
