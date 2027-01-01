// Combat on the table: choosing attackers and what they attack, combat marks, the arrows for attacks, blocks and targets, aiming, and the damage panel.
// A part of the game table: mountTable (table.js) installs it and shares its state through `tp`. Split out of table.js on 27 Dec 2026.
import { h, cardOf, isCreatureObj, typeOf, cantAttackReason, effectivePT, cardName, plural, whoAttacks } from './util.js';
import { noHands } from './actions.js';
import { stackTargetLinks } from './feedback.js';
import { laneOrder } from './lanes.js';

export function installCombat(tp, { ctx, el, root, ui }) {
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
  const redrawCombat = () => { markCombat(); tp.renderAction(); tp.renderSide(); tp.layoutField(); tp.showAhead(); drawCombatLines(); };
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
  const onBlurSel = () => { if (ctx.attackSel.size) { ctx.attackSel.clear(); markSel(); } };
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
  // "No attack": whoever was picked stays home, and combat goes by.
  function noAttack() {
    const st = ctx.state;
    for (const u of st.zones.battlefield) if (st.objects[u]?.controller === ctx.me && st.objects[u].attacking) { showAttack(u, null); ctx.send({ type: 'attack', uid: u, target: null }); }
    ctx.send({ type: 'declareAttackers' });
  }
  // "No blocks": any block picked is taken back, and the attack goes through.
  function noBlocks() {
    const st = ctx.state;
    ctx.blockPick = null;
    for (const u of st.zones.battlefield) if (st.objects[u]?.controller === ctx.me && st.objects[u].blocking) ctx.send({ type: 'block', uid: u, attacker: null });
    ctx.send({ type: 'declareBlockers' });
  }
  // Declaring blockers: why my creature can't block this attacker, or (no attacker given) anything at all (null: it can). The server's word.
  const nameOf = (uid) => { const o = ctx.state.objects[uid]; return o?.faceDown ? 'the face-down creature' : cardName(cardOf(ctx.state, o), o?.face); };
  function blockWhyNot(uid, attacker = null) {
    const w = ctx.state.mana?.blockWhy?.[uid];
    return (attacker ? w?.by?.[attacker] : w?.why) || null;
  }
  // Why nothing of mine can block this attacker (null: something can)
  function unblockableWhy(attacker) {
    const st = ctx.state, mine = st.zones.battlefield.filter((u) => { const o = st.objects[u]; return o?.controller === ctx.me && !o.faceDown && isCreatureObj(cardOf(st, o), o); });
    if (!mine.length) return 'you have no creatures';
    const why = mine.map((u) => blockWhyNot(u, attacker));
    return why.every(Boolean) ? [...new Set(mine.map((u, i) => (/^(it|its) /.test(why[i]) ? `${nameOf(u)}: ${why[i]}` : why[i])))].slice(0, 3).join('; ') : null;
  }
  // Is there anything to choose: a creature of mine that could block something attacking me, or that could attack?
  const myCreatures = () => ctx.state.zones.battlefield.filter((u) => { const o = ctx.state.objects[u]; return o?.controller === ctx.me && (o.faceDown || isCreatureObj(cardOf(ctx.state, o), o)); });
  const canBlockAny = () => myCreatures().some((u) => !blockWhyNot(u));
  const canAttackAny = () => myCreatures().some((u) => { const o = ctx.state.objects[u]; return o.faceDown ? !o.tapped : !cantAttackReason(cardOf(ctx.state, o), o); });
  const sayBlock = (text, by = false) => ui.toast(`${text}.${by && !noHands(ctx) ? ' Right-click your creature to block anyway.' : ''}`, { kind: 'error', ms: 4200 });
  // A click while choosing blocks: one of my creatures, then the attacker it blocks. A block that isn't allowed says why. -> was it one?
  function clickBlock(uid) {
    const st = ctx.state, o = st.objects[uid];
    if (o.controller === ctx.me && isCreatureObj(cardOf(st, o), o)) {
      if (o.blocking && (!o.live?.blockMore || ctx.blockPick === uid)) { ctx.blockPick = null; ctx.send({ type: 'block', uid, attacker: null }); return true; }
      const why = blockWhyNot(uid);
      if (why) sayBlock(`${nameOf(uid)} can’t block: ${why}`, true);
      else ctx.blockPick = ctx.blockPick === uid ? null : uid;
      markCombat(); drawCombatLines();
      return true;
    }
    if (!o.attacking) return false;
    if (o.attacking !== ctx.me) { sayBlock(`${nameOf(uid)} is attacking ${st.players.find((p) => p.id === o.attacking)?.name || 'someone else'}, not you`); return true; }
    const blocker = ctx.blockPick;
    if (!blocker) { const why = unblockableWhy(uid); if (why) sayBlock(`You can’t block ${nameOf(uid)}: ${why}`); else ui.toast('Click one of your creatures first, then the attacker it blocks'); return true; }
    const why = blockWhyNot(blocker, uid);
    if (why) { sayBlock(`${nameOf(blocker)} can’t block ${nameOf(uid)}: ${why}`, true); return true; } // still picked: another attacker may do
    ctx.blockPick = null;
    ctx.send({ type: 'block', uid: blocker, attacker: uid });
    return true;
  }
  // a reason shown on hover, for as long as it holds
  function hint(n, text) {
    if (text) { n.title = text; n.dataset.why = '1'; } else if (n.dataset.why) { n.title = ''; delete n.dataset.why; }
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
      n.classList.toggle('block-pick', ctx.blockPick === uid);
      const blockable = blocking && mineCreature && (!o.blocking || o.live?.blockMore), noBlock = blockable ? blockWhyNot(uid) : null;
      n.classList.toggle('can-block', blockable && !noBlock && !ctx.blockPick);
      n.classList.toggle('cant-block', !!noBlock);
      // attackers coming at me: with a blocker picked, the ones it can block; without, the ones nothing of mine can
      const atMe = blocking && o.attacking === ctx.me;
      const noTarget = atMe ? (ctx.blockPick ? blockWhyNot(ctx.blockPick, uid) : unblockableWhy(uid)) : null;
      n.classList.toggle('block-target', atMe && !!ctx.blockPick && !noTarget);
      n.classList.toggle('no-block-target', !!noTarget);
      if (noTarget) n.dataset.noblock = ctx.blockPick ? 'Can’t block this' : 'Can’t be blocked'; else delete n.dataset.noblock;
      n.classList.toggle('attacks-other', blocking && !!o.attacking && !atMe);
      hint(n, why ? `Can’t attack: ${why}` : noBlock ? `Can’t block: ${noBlock}` : noTarget ? (ctx.blockPick ? `${nameOf(ctx.blockPick)} can’t block this: ${noTarget}` : `You can’t block this: ${noTarget}`) : null);
      // more than one thing being attacked, or several opponents: each attacker says what it is attacking
      const at = whoAttacks(st, o, ctx.me);
      if (at) { n.dataset.at = at.label; n.style.setProperty('--at', at.colour); } else delete n.dataset.at;
    }
  }
  // ---------- the lines ----------
  // Solid, with a dark edge, over the cards: red from an attacker to who it attacks, blue from a blocker to what it
  // blocks, gold from a spell or ability to what it is aimed at. A line to a player ends at the middle of the edge of their panel that
  // faces the table. Drawn where the cards are headed, so a line never chases a card that is still moving.
  const LIFT = { mine: -0.43, theirs: 0.1, ffa: 0.16 }; // how far an attacker steps forward, in card widths (table.css .attacking; against several, their panels reach the middle, so mine make room for the lines)
  const LINE = { attack: '#f0705a', block: '#7fb4ff', spell: '#ecd08a' };
  const SVGNS = 'http://www.w3.org/2000/svg';
  const RATIO = 88 / 63;
  // a card's footprint now: centre and half sizes (a tapped card lies sideways; an attacker is slid forward)
  function footprint(n) {
    const m = /translate\(([-\d.]+)px, ([-\d.]+)px\)/.exec(n.style.transform || '');
    if (!m) return null;
    const cw = parseFloat(n.style.getPropertyValue('--cw')) || 0;
    const ch = cw * RATIO;
    const lift = n.classList.contains('attacking') ? (n.classList.contains('mirror') ? LIFT.theirs : n.closest('.ffa') ? LIFT.ffa : LIFT.mine) * cw : 0;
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
  // One line from a to b: it leaves a in direction `out` and comes into b in direction `into` (unit-ish vectors; each bends the curve).
  function lineSvg(a, b, colour, { out = null, into = null, cls = '', ghost = false } = {}) {
    const len = Math.hypot(b.x - a.x, b.y - a.y), k = Math.max(0.6, Math.min(1.15, ctx.uc / 0.8));
    if (len < 14) return '';
    let reach = Math.min(len * 0.45, 190 * k);
    if (out && into && !out.x && out.y === into.y) { // straight up (or down) at both ends with little room between: bend within it, not out of it
      const room = (b.y - a.y) * out.y;
      if (room < 90 * k) reach = Math.min(reach, Math.max(room * 0.8, 14 * k));
    }
    const straight = { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
    const o = out || straight, i = into || straight;
    // leaving sideways and arriving from above or below (or the other way): each end bends no further than the other end is away, or the line hooks past it
    const bend = (v, p, q) => (o.x && i.y && !i.x ? Math.min(reach, Math.max(Math.abs(v.x ? q.x - p.x : q.y - p.y) * 0.8, 14 * k)) : reach), ra = bend(o, a, b), rb = bend(i, a, b);
    const c1 = { x: a.x + o.x * ra, y: a.y + o.y * ra }, c2 = { x: b.x - i.x * rb, y: b.y - i.y * rb };
    const dx = b.x - c2.x, dy = b.y - c2.y, dl = Math.hypot(dx, dy) || 1, ux = dx / dl, uy = dy / dl;
    const L = Math.min(21 * k, len * 0.5), W = 11 * k * (L / (21 * k)), stop = { x: b.x - ux * L * 0.76, y: b.y - uy * L * 0.76 };
    const d = `M${fx(a.x)} ${fx(a.y)} C${fx(c1.x)} ${fx(c1.y)} ${fx(c2.x - ux * L * 0.76)} ${fx(c2.y - uy * L * 0.76)} ${fx(stop.x)} ${fx(stop.y)}`;
    const head = (g) => { const t = { x: b.x + ux * g, y: b.y + uy * g }, r = { x: b.x - ux * (L + g * 0.7), y: b.y - uy * (L + g * 0.7) }, w = W + g; return `${fx(t.x)},${fx(t.y)} ${fx(r.x - uy * w)},${fx(r.y + ux * w)} ${fx(r.x + uy * w)},${fx(r.y - ux * w)}`; };
    const sw = 4.5 * k, r0 = 6 * k, edge = 2.75 * k;
    return `<g class="tb-arrow${ghost ? ' ghost' : ''}${cls ? ` ${cls}` : ''}" style="--line:${colour}">`
      + `<path class="case" d="${d}" stroke-width="${fx(sw + edge * 2)}"/><circle class="case" cx="${fx(a.x)}" cy="${fx(a.y)}" r="${fx(r0 + edge)}"/><polygon class="headcase" points="${head(3 * k)}"/>`
      + `<path class="body" d="${d}" stroke-width="${fx(sw)}"/><circle class="start" cx="${fx(a.x)}" cy="${fx(a.y)}" r="${fx(r0)}"/><polygon class="head" points="${head(0)}"/></g>`;
  }
  // Attackers close under the panels of those they attack: one line for each player attacked, gathering its attackers on
  // a level of its own and ending in one arrow. The levels are ordered so that the lines cross as little as they can.
  function laneSvg(groups) {
    if (!groups.length) return '';
    const k = Math.max(0.6, Math.min(1.15, ctx.uc / 0.8)), L = 19 * k, W = 11 * k, sw = 4.5 * k, r0 = 6 * k, edge = 2.5 * k;
    const spans = groups.map((g) => { const xs = [g.end.x, ...g.from.map((a) => a.x)]; return { ...g, lo: Math.min(...xs), hi: Math.max(...xs) }; });
    const order = laneOrder(spans);
    const top = Math.max(...groups.map((g) => g.end.y)) + L + 5 * k, bottom = Math.max(top, Math.min(...groups.flatMap((g) => g.from.map((a) => a.y))) - 13 * k);
    return order.map((i, at) => {
      const { end, from, lo, hi } = spans[i], y = order.length > 1 ? top + (bottom - top) * at / (order.length - 1) : (top + bottom) / 2;
      // from each card up to the level, round the corner and along it; then from the level up to the arrow's head
      const bend = (x, y0, toX) => { const dir = Math.sign(toX - x), r = Math.min(9 * k, Math.abs(toX - x), Math.abs(y0 - y)); return `M${fx(x)} ${fx(y0)} L${fx(x)} ${fx(y + Math.sign(y0 - y) * r)} Q${fx(x)} ${fx(y)} ${fx(x + dir * r)} ${fx(y)}`; };
      const neck = end.y + L * 0.76, left = from.some((a) => a.x < end.x - 1), right = from.some((a) => a.x > end.x + 1);
      const d = [
        ...from.map((a) => `${bend(a.x, a.y, end.x)} L${fx(end.x + Math.sign(a.x - end.x) * Math.min(9 * k, Math.abs(a.x - end.x)))} ${fx(y)}`),
        ...(left ? [bend(end.x, neck, lo)] : []), ...(right ? [bend(end.x, neck, hi)] : []), ...(left || right ? [] : [`M${fx(end.x)} ${fx(y)} L${fx(end.x)} ${fx(neck)}`]),
      ].join(' ');
      const head = (g) => `${fx(end.x)},${fx(end.y - g)} ${fx(end.x - W - g)},${fx(end.y + L + g * 0.7)} ${fx(end.x + W + g)},${fx(end.y + L + g * 0.7)}`;
      const dots = (cls, r) => from.map((a) => `<circle class="${cls}" cx="${fx(a.x)}" cy="${fx(a.y)}" r="${fx(r)}"/>`).join('');
      return `<g class="tb-arrow attack" style="--line:${LINE.attack}"><path class="case" d="${d}" stroke-width="${fx(sw + edge * 2)}"/>${dots('case', r0 + edge)}<polygon class="headcase" points="${head(3 * k)}"/>`
        + `<path class="body" d="${d}" stroke-width="${fx(sw)}"/>${dots('start', r0)}<polygon class="head" points="${head(0)}"/></g>`;
    }).join('');
  }
  // where a line to this player's panel ends: the middle of its bottom edge, or of its top edge for mine
  function playerEnd(pid) {
    const p = tp.panelOf(pid);
    if (!p?.isConnected || !p.getClientRects().length) return null;
    const r = relRect(p), mine = pid === tp.selfId(), side = ctx.small && !ctx.tall && r.x + r.hw < ctx.root.clientWidth * 0.4;
    if (side && !mine) return { x: r.x + r.hw + 2, y: r.y, into: { x: -1, y: 0 } }; // a phone held sideways: the panel is at the left edge
    return mine ? { x: r.x, y: r.y - r.hh - 3, into: { x: 0, y: 1 } } : { x: r.x, y: r.y + r.hh + 3, into: { x: 0, y: -1 } };
  }
  function drawCombatLines() {
    const st = ctx.state;
    const byAttacker = new Map();
    for (const uid of st.zones.battlefield) {
      const o = st.objects[uid];
      if (!o?.blocking) continue;
      for (const a of [o.blocking, ...(o.blockingToo || [])]) { // more than one: Brave the Sands
        if (!byAttacker.has(a)) byAttacker.set(a, []);
        byAttacker.get(a).push(o);
      }
    }
    let svg = '';
    const lanes = new Map(); // player -> { end, from: [points] }, for lines with little room to get there
    // each attacker nobody blocks, to the player (or planeswalker, or battle) it attacks; a blocked one has its blockers' lines instead
    const live = st.combat && !st.combat.damage && st.phase === 'playing';
    if (live) for (const uid of st.zones.battlefield) {
      const o = st.objects[uid];
      if (!o?.attacking || byAttacker.has(uid)) continue;
      const n = ctx.nodes.get(uid), f = n && !n.classList.contains('parked') && footprint(n);
      if (!f) continue;
      const perm = o.attackPerm && st.objects[o.attackPerm] && targetFoot(o.attackPerm);
      const end = perm ? { ...edgeToward(perm, f.x, f.y, 3), into: null } : playerEnd(o.attacking);
      if (!end) continue;
      const up = end.y < f.y;
      const a = { x: f.x, y: f.y + (up ? -1 : 1) * (f.hh - 2) };
      if (end.into?.y === -1 && up && n.closest('.ffa') && a.y - end.y < 130 * ctx.uc) {
        if (!lanes.has(o.attacking)) lanes.set(o.attacking, { end, from: [] });
        lanes.get(o.attacking).from.push(a);
        continue;
      }
      svg += lineSvg(a, end, LINE.attack, { out: { x: 0, y: up ? -1 : 1 }, into: end.into, cls: 'attack' });
    }
    svg += laneSvg([...lanes.values()]);
    for (const [auid, blockers] of byAttacker) {
      const an = ctx.nodes.get(auid);
      const af = an && !an.classList.contains('parked') && footprint(an);
      if (!af) continue;
      blockers.sort((x, y) => (x.blockOrder || 0) - (y.blockOrder || 0));
      blockers.forEach((o, k) => {
        const bn = ctx.nodes.get(o.uid);
        const bf = bn && !bn.classList.contains('parked') && footprint(bn);
        if (!bf) return;
        // from the blocker's edge facing the attacker to the attacker's nearest edge; several share the edge side by side
        const up = af.y < bf.y, spread = blockers.length > 1 ? (k - (blockers.length - 1) / 2) * Math.min(0.5, 1.4 / blockers.length) * af.hw : 0;
        const a = { x: bf.x, y: bf.y + (up ? -1 : 1) * (bf.hh - 2) };
        const b = { x: Math.max(af.x - af.hw * 0.7, Math.min(af.x + af.hw * 0.7, Math.abs(bf.x - af.x) < af.hw * 0.7 && blockers.length === 1 ? bf.x : af.x + spread)), y: af.y + (up ? 1 : -1) * (af.hh + 2) };
        const near = Math.abs(a.y - b.y) < 14; // side by side with almost no room between: a line from card to card
        svg += near ? lineSvg(edgeToward(bf, af.x, af.y, -4), edgeToward(af, bf.x, bf.y, 2), LINE.block, { cls: 'block' }) : lineSvg(a, b, LINE.block, { out: { x: 0, y: up ? -1 : 1 }, into: { x: 0, y: up ? -1 : 1 }, cls: 'block' });
      });
    }
    if (tp.arrowLayer._h !== svg) { tp.arrowLayer.innerHTML = svg; tp.arrowLayer._h = svg; }
    drawAim();
  }
  // aiming: the picked blocker to the pointer, or snapped to the attacker under it
  function drawAim() {
    let svg = '';
    const pick = ctx.blockPick && ctx.nodes.get(ctx.blockPick);
    const pf = pick && tp.aim && footprint(pick);
    if (pf) {
      const over = tp.aim.target && ctx.nodes.get(tp.aim.target);
      const of = over && footprint(over);
      const end = of ? edgeToward(of, pf.x, pf.y, 3) : { x: tp.aim.x, y: tp.aim.y };
      svg += lineSvg(edgeToward(pf, end.x, end.y, -4), end, LINE.block, { ghost: !of, cls: 'block' });
    }
    tp.aimLayer.classList.toggle('snapped', svg !== '' && !svg.includes(' ghost'));
    if (tp.aimLayer._h !== svg) { tp.aimLayer.innerHTML = svg; tp.aimLayer._h = svg; }
  }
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
    const p = tp.plateFor(t);
    return p?.isConnected && p.getClientRects().length ? relRect(p) : null;
  }
  // the end of a line to a target, a card or the bar with a player's name: the middle of the edge the line comes to,
  // its top or bottom, or its side when the line starts level with it
  function targetEnd(t, from) {
    const f = targetFoot(t);
    if (!f) return null;
    const room = 30 * ctx.uc, dy = from.y - f.y;
    if (Math.abs(dy) < f.hh + room) { const s = from.x < f.x ? -1 : 1; return { x: f.x + s * (f.hw + 3), y: f.y, into: { x: -s, y: 0 } }; }
    const s = dy < 0 ? -1 : 1;
    return { x: f.x, y: f.y + s * (f.hh + 3), into: { x: 0, y: -s } };
  }
  function drawTargets() {
    const st = ctx.state;
    let svg = '';
    if (st?.phase === 'playing' && !ctx.aimSource) {
      for (const l of stackTargetLinks(st, ctx.stackHover)) {
        const src = ctx.nodes.get(l.from);
        if (!src?.isConnected || !src.getClientRects().length) continue;
        const f = relRect(src.querySelector('.tb-face') || src);
        const a = { x: f.x - f.hw + 1, y: f.y + f.hh * 0.05 }, end = targetEnd(l.to, a);
        if (!end) continue;
        if (ctx.tall) { // upright the stack lies over the table: the line leaves it upwards or downwards, unless what it points at is under it
          const box = relRect(el.side), up = end.y < box.y;
          if (Math.abs(end.y - box.y) < box.hh) continue;
          svg += lineSvg({ x: f.x, y: box.y + (up ? -box.hh : box.hh) }, end, LINE.spell, { out: { x: 0, y: up ? -1 : 1 }, into: end.into, cls: 'target' });
          continue;
        }
        svg += lineSvg(a, end, LINE.spell, { out: { x: -1, y: end.y > a.y ? 0.35 : -0.35 }, into: end.into, cls: 'target' });
      }
    }
    svg += aimSvg();
    el.targetLines.classList.toggle('aiming', !!ctx.aimSource);
    if (el.targetLines._h !== svg) { el.targetLines.innerHTML = svg; el.targetLines._h = svg; }
  }
  // choosing targets: from the card doing the choosing (shown in the sidebar) to the pointer, or to the option under it
  function aimSvg() {
    if (!ctx.aimSource || !tp.aimAt) return '';
    const shown = ctx.aimEl?.isConnected && ctx.aimEl.getClientRects().length ? ctx.aimEl : null, src = ctx.nodes.get(ctx.aimSource);
    if (!shown && !src?.isConnected) return '';
    const sf = shown ? relRect(shown) : src.dataset.zone === 'battlefield' ? footprint(src) : relRect(src);
    if (!sf) return '';
    const over = tp.aimAt.el;
    const a = shown ? { x: sf.x - sf.hw + 1, y: sf.y } : edgeToward(sf, tp.aimAt.x, tp.aimAt.y, -4);
    const end = over ? targetEnd(over.dataset.uid ?? over.dataset.pid, a) : { x: tp.aimAt.x, y: tp.aimAt.y };
    if (!end || (shown && !over && tp.aimAt.x > a.x)) return '';
    return lineSvg(a, end, LINE.spell, { out: shown ? { x: -1, y: 0 } : null, into: end.into, cls: `target aim${over ? ' snapped' : ''}`, ghost: !over });
  }
  // hovering an ability on the stack also lights the permanent it came from
  function markStackSource() {
    const src = ctx.stackHover && ctx.state.objects[ctx.stackHover]?.ability?.source;
    for (const x of root.querySelectorAll('.tb-obj.tb-stacksrc')) if (x.dataset.uid !== src) x.classList.remove('tb-stacksrc');
    if (src) ctx.nodes.get(src)?.classList.add('tb-stacksrc');
  }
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
        row(cardName(card, o.face), `${whose}, ${pt ? `${pt.p}/${pt.t}` : '?'}, ${role}`, `c:${uid}`, from.creatures?.[uid] || 0);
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

  Object.assign(tp, { noAttack, noBlocks, canAttackAny, canBlockAny, attackOptions, toggleAttack, selectAttacker, onShiftUp, onBlurSel, readyAttackers, allAttack, clickBlock, markCombat, SVGNS, drawCombatLines, drawAim, drawTargets, markStackSource, damagePanel });
}
