// Combat on the table: choosing attackers and what they attack, combat marks, the arrows for attacks, blocks and targets, aiming, and the damage panel.
// A part of the game table: mountTable (table.js) installs it and shares its state through `tp`. Split out of table.js on 27 Dec 2026.
import { h, cardOf, isCreatureObj, typeOf, cantAttackReason, effectivePT, cardName, playerColour, plural, whoAttacks } from './util.js';
import { noHands } from './actions.js';
import { stackTargetLinks } from './feedback.js';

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
  const redrawCombat = () => { markCombat(); tp.renderAction(); tp.layoutField(); drawCombatLines(); };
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
  // Block arrows: a curved arrow from each blocker to the attacker it blocks, in the blocker's seat
  // colour fading to brass, with a shield on the blocker. While a blocker is picked, a live arrow
  // follows the pointer (and snaps to an attacker it could block). Drawn where the cards are headed.
  const SVGNS = 'http://www.w3.org/2000/svg';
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
    const mark = !badge ? '' : badge === 'aim'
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
      for (const a of [o.blocking, ...(o.blockingToo || [])]) { // more than one: Brave the Sands
        if (!byAttacker.has(a)) byAttacker.set(a, []);
        byAttacker.get(a).push(o);
      }
    }
    let svg = '';
    let i = 0;
    // with several opponents (or a planeswalker attacked): a thin arrow from each attacker nobody blocks to who or what it attacks, in that
    // player's colour (a blocked one has its blockers' arrows; its label still says who it attacked)
    for (const uid of st.zones.battlefield) {
      const o = st.objects[uid], at = whoAttacks(st, o, ctx.me);
      if (!at || byAttacker.has(uid)) continue;
      const n = ctx.nodes.get(uid), f = n && !n.classList.contains('parked') && footprint(n), to = f && targetFoot(at.key);
      if (!to) continue;
      // from its label where that is on the way (above the card, or below one across the table), else from the card's edge
      const up = to.y < f.y, labelled = up !== n.classList.contains('mirror');
      const a = { x: f.x, y: f.y + (up ? -1 : 1) * (labelled ? Math.max(f.hw, f.hh) + 22 : f.hh + 4) }, b = edgeToward(to, a.x, a.y, 6);
      svg += arrowSvg(`tbArrow${i++}`, a, b, at.colour, a.x < b.x ? 0.08 : -0.08, { badge: null, cls: 'attack' });
    }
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
    if (tp.arrowLayer._h !== svg) { tp.arrowLayer.innerHTML = svg; tp.arrowLayer._h = svg; }
    drawAim();
  }
  // aiming: the picked blocker to the pointer, or snapped to the attacker under it
  function drawAim() {
    const st = ctx.state;
    let svg = '';
    const pick = ctx.blockPick && ctx.nodes.get(ctx.blockPick);
    const pf = pick && tp.aim && footprint(pick);
    if (pf) {
      const over = tp.aim.target && ctx.nodes.get(tp.aim.target);
      const of = over && footprint(over);
      const end = of ? edgeToward(of, pf.x, pf.y, 3) : { x: tp.aim.x, y: tp.aim.y };
      const a = edgeToward(pf, end.x, end.y, 4);
      svg += arrowSvg('tbArrowAim', a, end, playerColour(st, ctx.me), 0.1, { ghost: !of });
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
  function aimSvg() {
    const src = ctx.aimSource && ctx.nodes.get(ctx.aimSource);
    if (!src?.isConnected || !tp.aimAt || !src.getClientRects().length) return '';
    const sf = src.dataset.zone === 'battlefield' ? footprint(src) : relRect(src);
    if (!sf) return '';
    const over = tp.aimAt.el && (tp.aimAt.el.dataset.zone === 'battlefield' ? footprint(tp.aimAt.el) : relRect(tp.aimAt.el));
    const end = over ? edgeToward(over, sf.x, sf.y, 4) : { x: tp.aimAt.x, y: tp.aimAt.y };
    const a = edgeToward(sf, end.x, end.y, 2);
    return arrowSvg('tbAimTarget', a, end, playerColour(ctx.state, ctx.me), 0.12, { badge: 'aim', cls: `target aim${over ? ' snapped' : ''}`, ghost: !over });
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

  Object.assign(tp, { attackOptions, toggleAttack, selectAttacker, onShiftUp, onBlurSel, readyAttackers, allAttack, clickBlock, markCombat, SVGNS, drawCombatLines, drawAim, drawTargets, markStackSource, damagePanel });
}
