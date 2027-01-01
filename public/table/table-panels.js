// The panels on the right: the stack, choices, the response window and Counter button, stops and the phase ladder, the action button and the log.
// A part of the game table: mountTable (table.js) installs it and shares its state through `tp`. Split out of table.js on 27 Dec 2026.
import { h, esc, setText, textHTML, cardOf, cardName, playerColour, STEPS, STEP_LABEL, whoAttacks, ICON } from './util.js';
import { fillObjNode } from './cards.js';
import { renderCard } from '../card-frame.js';
import { roomChoice } from './dungeon.js';
import { DUNGEON_ROOMS } from '../dungeon-map.js';
import { pickPayment, pickPitch, noHands, targetLabel, pickSlots, byHandActions } from './actions.js';
import { combatAhead, combatWords, stackWords, logWords, capital } from './say.js';

const taxText = (t) => [t.n && `${t.n} mana`, t.pips].filter(Boolean).join(' and '); // what attacking costs: "2 mana", "{W/P}{W/P}" (Norn's Annex)
const HOLD = 350; // ms the big button takes no press after a window ran out by itself
// The list on the left: five phases, each with its steps.
export const PHASES = [['Start', ['untap', 'upkeep', 'draw']], ['Main 1', ['main1']], ['Combat', ['beginCombat', 'attackers', 'blockers', 'damage', 'endCombat']], ['Main 2', ['main2']], ['End', ['end', 'cleanup']]];
export const LADDER_LABEL = { ...STEP_LABEL, beginCombat: 'Start of combat', main1: 'Main 1', main2: 'Main 2', end: 'End step' };
export function installPanels(tp, { ctx, el, ensureNode, root }) {
  // The stack: the card on top large, with what it will do in a line; the rest under it in the order they will happen.
  function renderStack(live) {
    const list = el.stack.querySelector('.tb-stacklist');
    const uids = [...ctx.state.zones.stack].reverse(); // top first
    el.stack.classList.toggle('is-empty', uids.length === 0);
    el.stack.classList.toggle('many', uids.length > 1);
    const want = [];
    uids.forEach((uid, i) => {
      const o = ctx.state.objects[uid];
      if (!o) return;
      const n = ensureNode(uid, 'stack');
      fillObjNode(ctx, n, o, i ? 'stack' : 'hand'); // the spell in question is a whole card to read
      n.style.setProperty('--cw', i ? 'var(--stackrow)' : uids.length > 1 ? 'var(--stackmid)' : 'var(--stacktop)');
      n.style.transform = '';
      n.style.zIndex = '';
      const c = cardOf(ctx.state, o);
      let row = n.parentNode?.classList.contains('tb-stackitem') ? n.parentNode : null;
      if (!row) row = h('div.tb-stackitem', {}, n, h('div.tb-stackmeta'));
      const pl = ctx.state.players.find((p) => p.id === o.controller);
      const meta = row.querySelector('.tb-stackmeta');
      const ab = o.ability, top = i === 0;
      const title = ab ? ab.name : c ? cardName(c, o.face || 0) : 'Face-down spell';
      const who = o.controller === ctx.me ? 'You' : pl?.name || '';
      const does = stackWords(ctx.state, o, ctx.me);
      const mh = top
        ? `<div class="tb-sdoes">${textHTML(ab?.text && !(o.targets || []).length ? ab.text : does)}</div>${o.resolving ? '<div class="tb-sby">Resolving…</div>' : ab ? `<div class="tb-sby">${ab.kind === 'trigger' ? 'Triggered ability' : 'Ability'}, ${esc(who === 'You' ? 'yours' : who)}</div>` : ''}`
        : `<div class="tb-sname">${esc(title)}</div><div class="tb-sby">${esc(who)}</div><div class="tb-sdoes">${textHTML(ab?.text && !(o.targets || []).length ? ab.text : does)}</div>`;
      row.classList.toggle('is-ability', !!ab);
      if (meta._h !== mh) { meta.innerHTML = mh; meta._h = mh; }
      row.classList.toggle('top', top);
      row.classList.toggle('next', i === 1);
      row.title = title;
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
    const box = el.choice;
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
  // The answer bar over the hand: a ring that runs out, Counter it, Hold and Pass. It is there only while the game waits
  // for your answer; the same time runs for everyone, so the pause never says who could respond.
  function renderWindow() {
    const st = ctx.state;
    const pr = st.phase === 'playing' ? st.priority : null;
    const box = el.answer;
    box.hidden = !pr?.mine;
    root.classList.toggle('tb-answering', !!pr?.mine);
    if (!pr?.mine) { box._key = null; box._anim?.cancel(); clearInterval(box._tick); return; }
    const held = pr.holding.includes(ctx.me);
    const words = box.querySelector('.tb-wtext'); // at a stop of your own nothing is on the stack to answer: say which step this is
    words.hidden = !pr.step;
    setText(words, pr.step ? LADDER_LABEL[pr.step] || 'This step' : '');
    const pass = box.querySelector('.tb-wpass'), hold = box.querySelector('.tb-whold'), counter = box.querySelector('.tb-wcounter');
    hold.hidden = held;
    // Counter: only for a player in the window holding a counter they can cast now (the server sends
    // this list to that player alone, so it says nothing to anyone else).
    const counters = counterResponses();
    counter.hidden = !counters.length;
    box.classList.toggle('can-counter', counters.length > 0);
    const one = counters.length === 1 && counters[0].targets.length === 1;
    setText(counter.querySelector('.tb-wlabel'), counters.length && !one ? 'Counter…' : 'Counter it');
    const cost = counters.length === 1 ? counters[0].cost || '' : '';
    const pips = counter.querySelector('.tb-wcost');
    if (pips._c !== cost) { pips._c = cost; pips.innerHTML = cost ? textHTML(cost) : ''; }
    counter.title = one ? `Cast ${counters[0].name} (${counters[0].cost}) on ${spellName(counters[0].targets[0])}. Shift-click to pick the ${counters[0].exileFromHand ? 'card to exile' : 'mana'}` : 'Choose a counter and its target. Shift-click to pick the mana';
    pass.title = pr.step ? 'Move on' : 'Let it happen';
    hold.title = 'Stop the clock for up to 30 seconds';
    for (const [b, id] of [[counter, 'counter'], [hold, 'hold'], [pass, 'nextStep']]) setText(b.querySelector('kbd'), tp.kb(id));
    box.classList.toggle('held', held);
    // the ring runs from what is left down to nothing; restarted whenever the server's numbers change
    const key = `${pr.uid}|${pr.endsIn}|${pr.passed.length}|${pr.holding.length}`;
    if (box._key === key) return;
    box._key = key;
    const ring = box.querySelector('.tb-wring .left'), num = box.querySelector('.tb-wring b');
    box._anim?.cancel(); clearInterval(box._tick);
    const from = Math.min(1, pr.endsIn / pr.length);
    ring.style.strokeDashoffset = String(100 - from * 100);
    const end = performance.now() + pr.endsIn;
    const say = () => { const s = Math.max(0, Math.ceil((end - performance.now()) / 1000)); setText(num, String(s)); box.classList.toggle('late', s <= 1); };
    say();
    if (pr.paused) return; // a replay: no clock is running
    box._anim = ring.animate([{ strokeDashoffset: 100 - from * 100 }, { strokeDashoffset: 100 }], { duration: Math.max(1, pr.endsIn), fill: 'forwards', easing: 'linear' });
    box._tick = setInterval(() => { if (!box.isConnected || box.hidden) clearInterval(box._tick); else say(); }, 200);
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
  // The turn in five parts, down the left. The part you are in shows its step under it; click Start, Combat or End to see
  // their steps and choose where the game stops for you.
  let phaseOpen = null;
  function openPhase(name) { phaseOpen = phaseOpen === name ? null : name; renderLadder(); tp.layout(); }
  const SUN = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4.6"/><g stroke-linecap="round">' + [0, 45, 90, 135, 180, 225, 270, 315].map((d) => `<line x1="12" y1="2.6" x2="12" y2="5.2" transform="rotate(${d} 12 12)"/>`).join('') + '</g></svg>';
  const MOON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15.5 3.2a8.6 8.6 0 1 0 5.3 13.6A7 7 0 0 1 15.5 3.2z"/><circle class="st" cx="6" cy="5" r=".9"/><circle class="st" cx="9.5" cy="2.8" r=".6"/></svg>';
  function renderLadder() {
    const st = ctx.state;
    const my = st.stops;
    const which = stopCtx();
    const stops = new Set(my ? (my.full ? STEPS : which === 'mine' ? [...(my.skip ? [] : ALWAYS_STOP), ...my.mine] : my.theirs) : []);
    const fixed = (s) => which === 'mine' && ALWAYS_STOP.includes(s) && !my?.skip;
    const stopTitle = (s) => (!my ? LADDER_LABEL[s] : s === 'untap' ? `${LADDER_LABEL[s]}: no one gets to act here` : fixed(s) ? `${LADDER_LABEL[s]}: your main phases always stop (turn Auto-skip off to keep it so)`
      : which === 'mine' && ALWAYS_STOP.includes(s) && !stops.has(s) ? `${LADDER_LABEL[s]}: waits when you have something to play. Click to always stop here`
      : `${LADDER_LABEL[s]}: click to ${stops.has(s) ? 'remove the' : 'set a'} stop ${which === 'mine' ? 'on your turn' : 'on other players’ turns'}`);
    const activeP = st.players.find((p) => p.id === st.turn?.active);
    const mine = st.turn?.active === ctx.me;
    const cur = st.turn?.step;
    const playing = st.phase === 'playing';
    const dn = st.day === 'night' || st.day === 'day' ? st.day : null;
    const dayHtml = dn ? `<div class="tb-daynight ${dn}" title="${dn === 'day' ? 'Day: if the active player casts no spells this turn, it becomes night next turn.' : 'Night: if a player casts two or more spells this turn, it becomes day next turn.'}"><span class="tb-dnicon">${dn === 'day' ? SUN : MOON}</span><span class="tb-dnlabel">${dn === 'day' ? 'Day' : 'Night'}</span></div>` : '';
    const whose = playing ? (mine ? 'Your turn' : `${activeP?.name || ''}’s turn`) : st.phase === 'mulligan' ? 'Opening hands' : st.phase === 'ended' ? 'Game over' : '';
    const step = (s) => `<button type="button" class="tb-step${playing && s === cur ? ' cur' : ''}${stops.has(s) ? ' stop' : ''}${fixed(s) ? ' fixed' : ''}" data-act="stop" data-step="${s}" aria-pressed="${stops.has(s)}" title="${esc(stopTitle(s))}"><i class="tb-stopdot"></i><span>${LADDER_LABEL[s]}</span></button>`;
    const rows = PHASES.map(([name, g]) => {
      const here = playing && g.includes(cur), open = phaseOpen === name && g.length > 1, marked = !my?.full && g.some((s) => stops.has(s) && !(which === 'mine' && ALWAYS_STOP.includes(s)));
      const own = g.length === 1 ? ` data-act="stop" data-step="${g[0]}" title="${esc(stopTitle(g[0]))}"` : ` data-act="phase" data-phase="${name}" aria-expanded="${open}" title="${esc(`${name}: ${g.map((s) => LADDER_LABEL[s]).join(', ')}. Click to choose where the game stops`)}"`;
      return `<div class="tb-ladgroup${here ? ' here' : ''}${open ? ' open' : ''}"><button type="button" class="tb-phase${here ? ' cur' : ''}"${own}><i class="tb-phasedot"></i><span>${name}</span>${marked ? '<i class="tb-stopmark" title="The game stops for you here"></i>' : ''}</button>`
        + (open ? `<div class="tb-substeps">${g.map(step).join('')}</div>` : here && g.length > 1 && cur !== 'end' ? `<span class="tb-substep">${LADDER_LABEL[cur]}</span>` : '') + '</div>';
    }).join('');
    const foot = my && (phaseOpen || my.full || my.passing) ? `<div class="tb-ladkey">${phaseOpen ? `<span class="tb-ladfor">${which === 'mine' ? 'Stops on your turn' : 'Stops on their turns'}</span>` : ''}${phaseOpen || my.full ? `<button type="button" class="tb-fullctl${my.full ? ' on' : ''}" data-act="fullControl" aria-pressed="${!!my.full}" title="Stop at every step (${esc(tp.kb('fullControl'))})">Full control</button>` : ''}${phaseOpen ? `<button type="button" class="tb-fullctl tb-autoskip${my.skip ? ' on' : ''}" data-act="autoSkip" aria-pressed="${!!my.skip}" title="Main phases with nothing to play, blocks with nothing that can block, and the deal-damage prompt go by on their own">Auto-skip</button>` : ''}</div>` : '';
    const html = `${dayHtml}<div class="tb-ladhead"><span class="tb-turnno">Turn ${st.turn?.number ?? 0}</span><span class="tb-whose">${esc(whose)}</span>${st.clock ? '<span class="tb-clock" data-clock="" hidden></span>' : ''}</div><div class="tb-phases">${rows}</div>${foot}`;
    if (el.ladder._h !== html) { el.ladder.innerHTML = html; el.ladder._h = html; }
    el.ladder.classList.toggle('mine', mine);
    el.ladder.classList.toggle('open', !!phaseOpen);
    if (dn) root.dataset.daynight = dn; else delete root.dataset.daynight; // tints the table (table.css)
    // the same in three lines, for a phone
    const chip = el.mid.querySelector('.tb-turnchip');
    const ch = playing ? `<span class="tb-turnno">Turn ${st.turn?.number ?? 0}</span><span class="tb-chipwho">${esc(whose)}</span><span class="tb-chipstep">${LADDER_LABEL[cur] || ''}</span>${st.clock ? '<span class="tb-clock" data-clock="" hidden></span>' : ''}` : '';
    if (chip._h !== ch) { chip.innerHTML = ch; chip._h = ch; }
    el.mid.classList.toggle('mine', mine);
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
  const livingAfter = () => { // the players whose turns come before my next one, this one included
    const ps = ctx.state.players, out = [];
    const i = ps.findIndex((p) => p.id === ctx.state.turn?.active);
    for (let k = 0; k < ps.length; k++) { const p = ps[(i + k) % ps.length]; if (p.id === ctx.me) break; if (!p.lost && !p.conceded) out.push(p); }
    return out;
  };
  const nameOf = (pid) => ctx.state.players.find((p) => p.id === pid)?.name || 'them';
  const turnOf = (pid) => (pid === ctx.me ? 'Your turn' : `${nameOf(pid)}’s turn`);
  const waitingOn = (ids) => `Waiting on ${ids.map(nameOf).join(' and ')}`;
  // What the buttons at the bottom right say and do now: { quiet: [title, text] } while there is nothing to press, else the
  // big one (main, sub, mode, off), the one over it (second: { main, key, run }) and whether End turn is there (end).
  function buttonsNow() {
    const st = ctx.state, c = st.combat, step = st.turn?.step, pr = st.priority, self = tp.selfPlayer();
    const mine = st.turn?.active === ctx.me;
    if (!ctx.me) return { quiet: ['Watching', st.phase === 'playing' ? turnOf(st.turn?.active) : 'You have no seat in this game.'] };
    if (st.phase === 'mulligan') return { quiet: ['Opening hands', 'The game starts once everyone has kept.'] };
    if (st.phase === 'ended') return { main: 'Results', sub: 'The game is over', mode: 'results' };
    if (st.phase !== 'playing') return { quiet: ['Waiting', ''] };
    if (self?.lost || self?.conceded) return { quiet: ['You are out', 'You can stay and watch the rest.'] };
    if (st.driver && !st.driver.mine && st.driver.pid === ctx.me) return { quiet: ['Out of your hands', `${nameOf(st.driver.by)} plays this turn for you.`] }; // Emrakul, the Promised End
    if (pr?.mine) return { mode: 'pass', quiet: [turnOf(st.turn.active), mine ? 'Your turn goes on after this.' : st.players.length === 2 ? `Your turn buttons come back on turn ${st.turn.number + 1}.` : `Your turn is ${livingAfter().length === 1 ? 'next' : `after ${livingAfter().at(-1)?.name}’s`}.`] };
    if (pr) { const w = pr.players.filter((id) => !pr.passed.includes(id)); return { quiet: [w.length ? waitingOn(w) : 'Moving on', pr.holding.some((id) => w.includes(id)) ? 'They are thinking.' : pr.players.includes(ctx.me) ? 'You passed.' : pr.step ? '' : 'They may answer it.'] }; }
    if (st.choice && !st.choice.mine) return { quiet: [waitingOn([st.choice.pid]), ''] };
    if (st.choice?.mine) return { quiet: ['Your choice', 'Answer it and the game goes on.'] };
    if (st.zones.stack.length) return { quiet: ['Resolving', ''] };
    if (mine && st.discard > 0) return { main: `Discard ${st.discard}`, sub: 'Down to 7 cards', mode: 'discard' };
    if (ctx.byHand) return { main: 'Finished', sub: `${ctx.byHand.name} is done`, mode: 'byhand', second: { main: 'Take it back', key: 'undo', run: () => { ctx.byHand = null; tp.takeBack(); renderAction(); renderSide(); }, off: !(st.undo?.mine || st.undo?.canAsk) } };
    const ofMine = (f) => st.zones.battlefield.filter((u) => { const o = st.objects[u]; return o && o.controller === ctx.me && f(o); });
    if (mine && step === 'main1') return { main: 'To combat', sub: 'Choose attackers', mode: 'combat', end: true };
    if (mine && step === 'attackers' && c && !c.declared) {
      const on = ofMine((o) => o.attacking), tax = st.mana?.attackCost; // Ghostly Prison and its kin
      const hurt = combatAhead(st).reduce((n, e) => n + e.damage, 0);
      if (!on.length && !tp.canAttackAny()) return { main: 'No attack', sub: 'Nothing can attack', mode: 'noattack' };
      const second = { main: 'No attack', key: 'close', run: () => tp.noAttack() };
      return on.length ? { main: `Attack with ${on.length}`, sub: tax ? (tax.ok ? `Costs ${taxText(tax)}` : `Can’t pay ${taxText(tax)}`) : attackSplit() || `${hurt} damage`, mode: 'attack', second }
        : { main: 'Attack', sub: 'Pick a creature first', mode: 'attack', off: true, second };
    }
    if (step === 'blockers' && c?.declared && c.defenders?.includes(ctx.me) && !c.blocksDone?.includes(ctx.me)) {
      const n = ofMine((o) => o.blocking).length, hurt = combatAhead(st).find((e) => e.pid === ctx.me)?.damage || 0;
      if (!n && !tp.canBlockAny()) return { main: 'No blocks', sub: hurt ? `Take ${hurt} damage` : 'Nothing can block', mode: 'noblocks' };
      const second = { main: 'No blocks', key: 'close', run: () => tp.noBlocks() };
      return n ? { main: `Block with ${n}`, sub: hurt ? `Take ${hurt} damage` : 'Take no damage', mode: 'block', second } : { main: 'Block', sub: 'Pick a creature first', mode: 'block', off: true, second };
    }
    if (mine && step === 'blockers' && c?.declared) return c.waiting?.length ? { quiet: ['Waiting for blocks', c.waiting.map(nameOf).join(', ')] } : { main: 'Deal damage', sub: 'Worked out for you', mode: 'damage' };
    if (mine) { const next = nextStepName(); return step === 'cleanup' || next === 'Next turn' ? { main: 'End turn', sub: '', mode: 'next', last: true } : { main: `To ${next[0].toLowerCase()}${next.slice(1)}`, sub: 'Next step', mode: 'next', end: true }; }
    const skipping = !!st.stops?.passing;
    return { main: skipping ? 'Skipping ahead' : 'Skip to my turn', sub: skipping ? 'Press to stop' : 'Stops if attacked', mode: skipping ? 'passing' : 'skip', plain: true, second: { main: st.stops?.full ? 'Full control is on' : 'Full control', key: 'fullControl', run: () => toggleFull(), on: !!st.stops?.full } };
  }
  let secondRun = null;
  const second = () => secondRun?.();
  function renderAction() {
    const st = ctx.state, now = buttonsNow();
    const btn = el.action.querySelector('[data-act="primary"]'), mode = now.mode || 'off';
    const quiet = el.action.querySelector('.tb-quiet');
    quiet.hidden = !now.quiet;
    if (now.quiet) { setText(quiet.firstChild, now.quiet[0]); setText(quiet.lastChild, now.quiet[1]); }
    btn.hidden = !!now.quiet;
    setText(btn.querySelector('.tb-act-main'), now.main || '');
    const sub = btn.querySelector('.tb-act-sub');
    if (sub._t !== now.sub) { sub._t = now.sub; sub.innerHTML = textHTML(now.sub || ''); }
    setText(btn.querySelector('kbd'), tp.kb('nextStep'));
    btn.classList.toggle('plain', !!now.plain);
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
    btn.disabled = mode === 'off' || mode === 'pass' || !!now.off;
    btn.title = btn.disabled ? '' : `${now.main} (${tp.kb('nextStep')})`;
    const mine = st.turn?.active === ctx.me && st.phase === 'playing';
    el.action.classList.toggle('mine', mine);
    // End turn: a button of its own, or the big one once nothing but the end of the turn is left
    const end = el.action.querySelector('[data-act="endTurn"]');
    end.hidden = !now.end;
    end.disabled = !now.end;
    end.classList.toggle('tb-endturn', !now.last); btn.classList.toggle('tb-endturn', !!now.last);
    setText(end.querySelector('kbd'), tp.kb('endTurn'));
    end.title = `End turn (${tp.kb('endTurn')})`;
    const two = el.action.querySelector('.tb-second');
    two.hidden = !now.second;
    secondRun = now.second && !now.second.off ? now.second.run : null;
    if (now.second) {
      two.dataset.act = 'second';
      two.disabled = !!now.second.off;
      two.classList.toggle('on', !!now.second.on);
      setText(two.firstChild, now.second.main);
      setText(two.lastChild, now.second.key === 'close' ? 'Esc' : tp.kb(now.second.key));
    }
    // with nothing able to attack or block, the big button is "No attack" or "No blocks" itself; Esc still does it too
    if (mode === 'noattack' || mode === 'noblocks') secondRun = mode === 'noattack' ? tp.noAttack : tp.noBlocks;
    tp.escSecond = now.second?.key === 'close' || mode === 'noattack' || mode === 'noblocks';
    const c = st.combat;
    el.action.querySelector('.tb-adjdmg').hidden = !(ctx.me && st.phase === 'playing' && st.turn?.step === 'damage' && c?.damage && !c.damage.final && !tp.selfPlayer()?.lost && !noHands(ctx));
    root.classList.toggle('tb-out', st.phase === 'playing' && !!(tp.selfPlayer()?.lost || tp.selfPlayer()?.conceded));
  }

  // ---------- what the sidebar shows ----------
  const ARROW = `<i class="tb-arr">${ICON.arrow}</i>`;
  // A card of mine the engine leaves to the table went off: its text stays up, with the tools for it, until Finished.
  function noteByHandCards(events) {
    const was = ctx.shownState;
    if (noHands(ctx) || !ctx.me) { ctx.byHand = null; return; }
    for (const e of events || []) {
      if (e.type !== 'resolve' || !/Carry out its effect by hand\.$/.test(e.text || '')) continue;
      const o = was?.objects?.[e.uid], card = o && cardOf(was, o);
      if (!card || o.controller !== ctx.me) continue;
      ctx.byHand = { uid: e.newUid || e.uid, card, face: o.face || 0, name: cardName(card, o.face || 0), at: `${ctx.state.turn.number}|${ctx.state.turn.step}` };
    }
    const b = ctx.byHand;
    if (b && (ctx.state.phase !== 'playing' || b.at !== `${ctx.state.turn.number}|${ctx.state.turn.step}` || (events || []).some((e) => e.type === 'undo'))) ctx.byHand = null;
  }
  const HAND_TOOLS = [['draw', 'Draw', 'draw'], ['mill', 'Mill', 'mill'], ['scry', 'Scry', 'scry'], ['shuffle', 'Shuffle', 'shuffle'], ['token', 'Token'], ['counters', 'Counters'], ['life', 'Life'], ['reveal', 'Reveal']];
  function drawByHand() {
    const b = ctx.byHand, box = el.byHand;
    const key = b ? `${b.uid}|${b.card.id}` : '';
    if (box._key === key) return;
    box._key = key;
    box.replaceChildren();
    if (!b) return;
    const pic = renderCard(b.card, { size: 'stack', face: b.face });
    pic.style.setProperty('--w', 'var(--handcard)');
    const text = b.card.faces?.[b.face]?.text ?? b.card.text ?? '';
    // what its text says in steps the table knows (actions.js): one button each, before the plain tools
    const own = byHandActions(ctx, b.uid, b.card, { graveyard: true }).slice(0, 3);
    box.append(h('div.tb-bhhead', {}, pic, h('div', {}, h('b', { text: b.name }), h('span', { text: 'This card doesn’t run by itself yet' }))),
      h('div.tb-bhtext', { html: textHTML(text) }),
      h('b.tb-bhdo', { text: 'Do what it says' }),
      ...own.map((a) => h('button.tb-bhbtn.own', { type: 'button', text: a.label.replace(/ \(by hand\)$/, ''), on: { click: () => a.run() } })),
      h('div.tb-bhgrid', {}, ...HAND_TOOLS.map(([id, label, k]) => h('button.tb-bhbtn', { type: 'button', dataset: { act: 'byhand', do: id } }, h('span', { text: label }), k ? h('kbd', { text: tp.kb(k) }) : null))),
      h('p.tb-bhdrag', { text: 'Or drag any card where it goes.' }));
  }
  async function byHandDo(what) {
    const { ui, send } = ctx, st = ctx.state;
    const who = async (title) => { const ps = st.players.filter((p) => !p.lost && !p.conceded); return ui.choose(title, [...ps.map((p) => ({ label: p.id === ctx.me ? 'You' : p.name, value: p.id, primary: p.id === ctx.me })), { label: 'Cancel', value: null }]); };
    switch (what) {
      case 'draw': return send({ type: 'draw', n: 1 });
      case 'mill': return send({ type: 'mill', n: 1 });
      case 'scry': return send({ type: 'peek', n: 1, reason: 'scry' });
      case 'shuffle': return send({ type: 'shuffle' });
      case 'token': return ctx.overlays?.tokenDialog();
      case 'counters': return ui.pickTarget('Click what the counters go on', (u) => !!ctx.state.objects[u], async (uid) => {
        const r = await ui.form('Counters', [{ name: 'kind', label: 'Kind', value: '+1/+1', list: ['+1/+1', '-1/-1', 'loyalty', 'charge', 'shield', 'stun'] }, { name: 'delta', label: 'Add (negative removes)', type: 'number', value: 1 }]);
        if (r?.kind && Number(r.delta)) send({ type: 'counter', uid, kind: r.kind.trim(), delta: Number(r.delta) });
      });
      case 'life': { const pid = await who('Whose life?'); if (!pid) return undefined; const r = await ui.form('Change life', [{ name: 'delta', label: 'Gain (negative loses)', type: 'number', value: 1 }]); return r && Number(r.delta) ? send({ type: 'life', pid, delta: Number(r.delta) }) : undefined; }
      case 'reveal': {
        const hand = (st.zones.byPlayer[ctx.me]?.hand || []).map((u) => ({ value: u, label: targetLabel(st, u, ctx.me) }));
        if (!hand.length) return ui.toast('You have no cards to reveal');
        const picked = await ui.pickOnTable('Click the card in your hand to show everyone', hand);
        return picked ? send({ type: 'reveal', uid: picked[0] }) : undefined;
      }
      default: return undefined;
    }
  }
  function drawFight() {
    const st = ctx.state, w = ctx.me ? combatWords(st, ctx.me) : null, box = el.fight;
    const ready = w && st.turn?.active === ctx.me && st.turn.step === 'attackers' && !st.combat.declared ? tp.readyAttackers() : [];
    const all = ready.length + st.zones.battlefield.filter((u) => st.objects[u]?.controller === ctx.me && st.objects[u].attacking).length;
    const life = (a, b) => `<div class="tb-fightlife"><b>${a}</b>${ARROW}<b class="${b < a ? 'down' : ''}">${b}</b></div>`;
    const html = !w ? '' : `<div class="tb-fighttitle">${esc(w.title)}</div>${w.life != null ? life(w.life, w.after) : ''}${w.text ? `<p class="tb-fighttext">${esc(w.text)}</p>` : ''}`
      + (w.more || []).map((x) => `<div class="tb-fightmore"><span>${esc(x.name)}</span><b>${x.life}</b>${ARROW}<b class="${x.after < x.life ? 'down' : ''}">${x.after}</b></div>`).join('')
      + (w.hint ? `<p class="tb-fighthint">${esc(w.hint)}</p>` : '')
      + (ready.length ? `<button type="button" class="tb-tool tb-allattack" data-act="allAttack"><span>Attack with all</span><b>${all}</b></button>` : '');
    if (box._h !== html) { box.innerHTML = html; box._h = html; }
    return !!w;
  }
  // One thing at a time: the whole log when it is open, else the stack, a card to do by hand, the attack, or what just happened.
  function renderSide(events = null) {
    if (events) noteByHandCards(events);
    drawByHand();
    const fight = drawFight(), stack = ctx.state.zones.stack.length > 0;
    const show = ctx.logOpen ? 'log' : stack ? 'stack' : ctx.byHand ? 'byhand' : fight ? 'fight' : 'recent';
    el.side.dataset.show = show;
    el.stack.hidden = !stack && show !== 'recent';
    el.byHand.hidden = show !== 'byhand';
    el.fight.hidden = show !== 'fight';
    el.recent.hidden = show !== 'recent';
    el.log.hidden = show !== 'log';
  }
  // ---------- log & chat ----------
  let logSeen = null; // how many messages from others you have seen (null: just sat down)
  const boldNames = (html, e) => { const c = e.card && ctx.state.cards?.[e.card]; const n = c && esc(cardName(c)); return n && html.includes(n) ? html.replace(n, `<b class="c">${n}</b>`) : html; };
  function renderLog() {
    const st = ctx.state;
    const list = el.log.querySelector('.tb-loglist');
    const items = [...(st.log || [])];
    if (!items.some((e) => e.type === 'chat')) for (const c of st.chat || []) items.push({ type: 'chat', by: c.pid, message: c.text, text: c.text, at: c.at, seq: (c.at || 0) });
    const talk = (e) => e.type === 'chat' || e.type === 'emote';
    const words = (e) => { const p = st.players.find((x) => x.id === e.by); return talk(e) ? { who: p ? (p.id === ctx.me ? 'You' : p.name) : 'Someone', mine: p?.id === ctx.me, rest: e.type === 'emote' ? tp.EMOTE_TEXT[e.kind] || e.text || '' : e.message ?? e.text } : logWords(st, e, ctx.me); };
    const ref = (e) => (e.card && st.cards?.[e.card] ? ` data-card="${esc(e.card)}"` : '');
    const tab = ctx.logTab === 'chat' ? 'chat' : 'log';
    const shown = (tab === 'chat' ? items.filter(talk) : items).filter((e) => e.text || e.message || e.kind).slice(-120);
    const sig = `${tab}|${ctx.me}|${shown.map((e) => `${e.seq}|${e.type}|${e.text}`).join('\n')}`;
    if (list._sig !== sig) {
      const moved = list._tab !== tab;
      list._sig = sig; list._tab = tab;
      const atBottom = list.scrollHeight - list.scrollTop - list.clientHeight < 40;
      let last = null;
      list.innerHTML = shown.map((e) => {
        if (e.type === 'turn' && e.active) { last = null; return `<div class="tb-logline turn${e.active === ctx.me ? ' mine' : ''}">Turn ${e.number}, ${esc(e.active === ctx.me ? 'you' : nameOf(e.active))}</div>`; }
        const w = words(e), name = w.who && w.who !== last ? `<b class="who${w.mine ? ' me' : ''}">${esc(w.who)}</b>` : '';
        last = w.who || null;
        if (/^Your$|[’']s$/.test(w.who)) last = null;
        const whole = /^Your$|[’']s$/.test(w.who) ? `${w.who} ${w.rest}` : null; // "Your Serra Angel dies." stays one sentence
        return `<div class="tb-logline${talk(e) ? ` ${e.type}` : ''}${e.manual ? ' manual' : ''}"${ref(e)}>${whole ? '' : name}<span>${boldNames(textHTML(whole || (talk(e) ? w.rest : capital(w.rest))), e)}</span></div>`;
      }).join('') || `<p class="tb-logempty">${tab === 'chat' ? 'Nobody has said anything yet.' : 'Nothing has happened yet.'}</p>`;
      if (atBottom || moved || !ctx.logInit) { list.scrollTop = list.scrollHeight; requestAnimationFrame(() => { list.scrollTop = list.scrollHeight; }); }
      ctx.logInit = true;
    }
    for (const b of el.log.querySelectorAll('.tb-logtab')) { const on = b.dataset.tab === tab; b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); }
    el.log.dataset.tab = tab;
    // the last few, in the sidebar whenever nothing else needs its room
    const few = items.filter((e) => e.type !== 'turn' && (e.text || e.message)).slice(-6);
    const html = few.map((e) => { const w = words(e); return `<div class="tb-recentline"${ref(e)}>${w.who ? `<b class="who${w.mine ? ' me' : ''}">${esc(w.who)}</b>${talk(e) ? ':' : ''} ` : ''}${textHTML(w.rest)}</div>`; }).join('');
    const rl = el.recent.firstChild;
    if (rl._h !== html) { rl.innerHTML = html; rl._h = html; }
    // a dot on the chat button says someone spoke meanwhile
    const said = items.filter((e) => talk(e) && e.by !== ctx.me).length;
    if (ctx.logOpen || logSeen == null || said < logSeen) logSeen = said;
    const btn = el.railhead.querySelector('.tb-logbtn');
    btn.classList.toggle('on', !!ctx.logOpen);
    btn.classList.toggle('unread', said > logSeen);
    btn.setAttribute('aria-expanded', String(!!ctx.logOpen));
    renderSide();
  }

  Object.assign(tp, { renderStack, renderSide, openChoice, openPhase, counterNow, second, byHandDo, toggleStop, toggleFull, toggleSkip, renderLadder, renderAction, renderLog });
}
