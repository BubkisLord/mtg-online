// Feedback read from what changed between two states, so it shows whatever caused the change (a
// scripted spell, a trigger, lifelink, a by-hand button, the other player's click):
//   - life gained or lost: the plate flashes green or red and +N / −N floats up from it
//   - damage marked on a creature outside combat: it flashes and shakes, −N floats off it
//   - counters put on or taken off a permanent: +1/+1 ×2 (or −1 loyalty…) floats off it
//   - a spell an opponent casts: shown large for a moment beside the stack, as it lands there
//   - a player who goes out while the game goes on (free-for-all): their plate cracks and greys
//   - mana added to a pool: its symbol flies from the permanent that was just tapped for it to the pool
//   - an emblem a player gets: its medallion shows large with its text, then flies to their plate
//   - an ability a permanent gains or loses (flying from a spell, an anthem's vigilance): +Flying / −Flying floats off it
// Combat damage keeps its own choreography (anim.js); this skips what combat already showed.
import { h, cardOf, cardName, playerColour, manaPipHTML, COLORS } from './util.js';
import { renderCard } from '../card-frame.js';
import { ptCounter } from '../counters.js';

// ---------- what changed (pure; tested in test/table-feedback.test.js) ----------
// prev, next: two client states of the same game. me: the viewer (null for a spectator).
// events: the events that came with `next`. Returns lists of changes worth showing.
export function diffState(prev, next, { me = null, events = [] } = {}) {
  const out = { life: [], damage: [], counters: [], cast: [], eliminated: [], mana: [], emblems: [], keywords: [] };
  if (!prev || !next || prev.phase !== 'playing' || next.phase !== 'playing') return out;
  if (!events?.length) return out; // a resync or a reconnect: nothing happened just now
  // combat damage is drawn by the combat animation (lunges, the plate's own −N)
  const combat = events.find((e) => e.type === 'combatDamage' && !e.adjusted);
  const combatPlayers = new Set(Object.entries(combat?.damage?.players || {}).filter(([, n]) => n > 0).map(([pid]) => pid));
  const combatCreatures = new Set(Object.entries(combat?.damage?.creatures || {}).filter(([, n]) => n > 0).map(([uid]) => uid));
  // my own life buttons already show their running total on the plate
  const byHand = new Set(events.filter((e) => e.type === 'life' && e.by && e.by === me).map((e) => e.pid));

  for (const p of next.players || []) {
    const was = (prev.players || []).find((x) => x.id === p.id);
    if (!was || typeof was.life !== 'number' || typeof p.life !== 'number') continue;
    const delta = p.life - was.life;
    if (!delta || byHand.has(p.id)) continue;
    if (delta < 0 && combatPlayers.has(p.id)) continue;
    out.life.push({ pid: p.id, delta });
  }

  // a player who just went out (the game goes on: when it ends, the results screen shows it)
  for (const p of next.players || []) {
    const was = (prev.players || []).find((x) => x.id === p.id);
    if (!was || was.lost || was.conceded || !(p.lost || p.conceded)) continue;
    out.eliminated.push({ pid: p.id, reason: p.conceded ? 'concede' : p.lossReason || 'lost' });
  }

  // mana added to a pool, each colour paired with a permanent of that player's that was just tapped
  // (a land tapped for it), else from nowhere (a ritual, the + button: the pool just pops)
  const tappedNow = (pid) => (next.zones?.battlefield || []).filter((u) => next.objects?.[u]?.controller === pid && next.objects[u].tapped && prev.objects?.[u] && !prev.objects[u].tapped);
  for (const p of next.players || []) {
    const was = (prev.players || []).find((x) => x.id === p.id);
    if (!was) continue;
    const sources = tappedNow(p.id);
    let i = 0;
    for (const color of COLORS) {
      const n = (p.manaPool?.[color] || 0) - (was.manaPool?.[color] || 0);
      if (n > 0) out.mana.push({ pid: p.id, color, n, from: sources.length ? sources[i++ % sources.length] : null });
    }
  }

  // emblems a player just got (the Ring has its own chip and moments)
  for (const p of next.players || []) {
    const was = (prev.players || []).find((x) => x.id === p.id);
    if (!was) continue;
    const before = (was.emblems || []).filter((e) => !e.ring).length;
    (p.emblems || []).filter((e) => !e.ring).slice(before).forEach((e) => out.emblems.push({ pid: p.id, from: e.from, text: e.text, lasts: e.lasts || null }));
  }

  const wasOnField = new Set(prev.zones?.battlefield || []);
  for (const uid of next.zones?.battlefield || []) {
    if (!wasOnField.has(uid)) continue; // new arrivals get their entry animation instead
    const a = prev.objects?.[uid], b = next.objects?.[uid];
    if (!a || !b) continue;
    const dmg = (b.damage || 0) - (a.damage || 0);
    if (dmg > 0 && !combatCreatures.has(uid)) out.damage.push({ uid, delta: dmg });
    // abilities gained or lost while it stayed (not a face flipping, not a copy taking over)
    if (a.live?.keywords && b.live?.keywords && a.card === b.card && (a.face || 0) === (b.face || 0)) {
      const was = new Set(a.live.keywords.map((k) => String(k).toLowerCase())), now = new Set(b.live.keywords.map((k) => String(k).toLowerCase()));
      const gained = [...now].filter((k) => !was.has(k)), lost = [...was].filter((k) => !now.has(k));
      if (gained.length || lost.length) out.keywords.push({ uid, gained, lost });
    }
    const kinds = new Set([...Object.keys(a.counters || {}), ...Object.keys(b.counters || {})]);
    for (const kind of kinds) {
      const d = (b.counters?.[kind] || 0) - (a.counters?.[kind] || 0);
      if (d) out.counters.push({ uid, kind, delta: d });
    }
  }

  const wasOnStack = new Set(prev.zones?.stack || []);
  for (const uid of next.zones?.stack || []) {
    if (wasOnStack.has(uid)) continue;
    const o = next.objects?.[uid];
    if (!o || o.ability || o.faceDown || o.controller === me) continue;
    if (!next.cards?.[o.card]) continue;
    out.cast.push(uid);
  }
  return out;
}

// Which stack items draw arrows to what they target: the hovered item if there is one, else the top
// item. A target that left the battlefield and stack (or a player who is out) gets no arrow.
// Returns [{ from: stack uid, to: uid or pid, controller }].
export function stackTargetLinks(state, hoverUid = null) {
  const stack = state?.zones?.stack || [];
  if (!stack.length) return [];
  const uid = hoverUid && stack.includes(hoverUid) ? hoverUid : stack.at(-1);
  const o = state.objects?.[uid];
  if (!o?.targets?.length) return [];
  const shown = new Set([...(state.zones.battlefield || []), ...stack]);
  const out = [];
  for (const t of new Set(o.targets)) {
    if (t === uid) continue;
    const player = (state.players || []).find((p) => p.id === t);
    if (player ? player.lost || player.conceded : !shown.has(t)) continue;
    out.push({ from: uid, to: t, controller: o.controller });
  }
  return out;
}

// how a counter change reads: "+1/+1" (one put on), "+1/+1 ×2", "−1 loyalty", "+2 charge"; a P/T
// counter taken off reads "−1 +1/+1"
export function counterText(kind, delta) {
  const n = Math.abs(delta);
  const shown = String(kind).replace(/-/g, '−');
  if (ptCounter(kind)) return delta > 0 ? `${shown}${n > 1 ? ` ×${n}` : ''}` : `−${n} ${shown}`;
  return `${delta > 0 ? '+' : '−'}${n} ${shown}`;
}

// ---------- showing it ----------
const HIT = [
  { transform: 'none', filter: 'none' },
  { transform: 'translateX(-5%) rotate(-3deg)', filter: 'brightness(1.6) sepia(1) saturate(4) hue-rotate(-30deg)', offset: 0.2 },
  { transform: 'translateX(4%) rotate(2deg)', offset: 0.45 },
  { transform: 'translateX(-2%)', offset: 0.7 },
  { transform: 'none', filter: 'none' },
];

// text that floats up from the middle of `rect` and fades
function floatText(ctx, rect, text, cls, { delay = 0, big = false } = {}) {
  if (!rect?.width) return;
  const f = h(`div.tb-float.${cls}${big ? '.big' : ''}`, { text });
  f.style.left = `${rect.left + rect.width / 2}px`;
  f.style.top = `${rect.top + rect.height / 2}px`;
  ctx.root.append(f);
  const reduce = ctx.settings.reduce;
  const frames = reduce
    ? [{ opacity: 0, transform: 'translate(-50%, -50%)' }, { opacity: 1, offset: 0.2 }, { opacity: 0, transform: 'translate(-50%, -50%)' }]
    : [{ opacity: 0, transform: 'translate(-50%, -50%) scale(.6)' }, { opacity: 1, transform: 'translate(-50%, -90%) scale(1.2)', offset: 0.25 }, { opacity: 0, transform: 'translate(-50%, -230%) scale(1)' }];
  const a = f.animate(frames, { duration: reduce ? 900 : 1150, delay, easing: 'ease-out', fill: 'both' });
  a.onfinish = a.oncancel = () => f.remove();
}

// diff: from diffState. plateFor(pid) -> the player's plate element.
export function playFeedback(ctx, diff, { plateFor, delay = 0 } = {}) {
  if (!ctx.settings.duration) return;
  const reduce = ctx.settings.reduce;
  for (const { pid, delta } of diff.life) {
    const p = plateFor?.(pid);
    if (!p?.isConnected) continue;
    const gain = delta > 0;
    floatText(ctx, p.getBoundingClientRect(), gain ? `+${delta}` : `−${-delta}`, gain ? 'gain' : 'loss', { delay, big: true });
    const glow = gain ? 'rgba(120, 220, 140, .85)' : 'rgba(255, 90, 60, .85)';
    const frames = reduce || gain
      ? [{ boxShadow: 'none' }, { boxShadow: `0 0 0 2px ${glow}, 0 0 28px ${glow}`, offset: 0.3 }, { boxShadow: 'none' }]
      : [{ translate: '0 0', boxShadow: 'none' }, { translate: '-5px 0', boxShadow: `0 0 0 2px ${glow}, 0 0 28px ${glow}`, offset: 0.2 }, { translate: '4px 0', offset: 0.45 }, { translate: '0 0', boxShadow: 'none' }];
    p.animate(frames, { duration: 600, delay, easing: 'ease-out' });
  }
  for (const { uid, delta } of diff.damage) {
    const n = ctx.nodes.get(uid);
    if (!n?.isConnected) continue;
    const face = n.querySelector('.tb-face');
    if (face && !reduce) face.animate(HIT, { duration: 360, delay });
    floatText(ctx, face?.getBoundingClientRect() || n.getBoundingClientRect(), `−${delta}`, 'loss', { delay });
  }
  // counters: one float per card, the kinds joined
  const byUid = new Map();
  for (const c of diff.counters) { if (!byUid.has(c.uid)) byUid.set(c.uid, []); byUid.get(c.uid).push(counterText(c.kind, c.delta)); }
  for (const [uid, texts] of byUid) {
    const n = ctx.nodes.get(uid);
    if (!n?.isConnected) continue;
    const r = (n.querySelector('.tb-face') || n).getBoundingClientRect();
    floatText(ctx, r, texts.join('  '), 'counter', { delay: delay + 80 });
    const badges = n.querySelector('.tb-badges');
    if (badges && !reduce) badges.animate([{ transform: 'scale(1.35)', filter: 'brightness(1.6)' }, { transform: 'none', filter: 'none' }], { duration: 420, delay: delay + 80, easing: 'ease-out' });
  }
  diff.mana.forEach(({ pid, color, n, from }, i) => {
    const pip = plateFor?.(pid)?.querySelector(`.tb-mana-pip[data-c="${color}"]`);
    if (!pip?.isConnected) return;
    const to = pip.getBoundingClientRect();
    const src = from && (ctx.nodes.get(from)?.querySelector('.tb-face') || ctx.nodes.get(from));
    const at = delay + i * 90;
    const pop = () => { if (!reduce) pip.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.35)', filter: 'brightness(1.8)', offset: 0.35 }, { transform: 'scale(1)' }], { duration: 380, easing: 'ease-out' }); };
    if (!src?.isConnected || reduce || !to.width) { setTimeout(pop, at); return; }
    const r = src.getBoundingClientRect();
    if (!r.width) { setTimeout(pop, at); return; }
    const sym = h('div.tb-manafly', { html: `${manaPipHTML(color)}${n > 1 ? `<b>${n}</b>` : ''}` });
    const x0 = r.left + r.width / 2, y0 = r.top + r.height / 2, x1 = to.left + to.width / 2, y1 = to.top + to.height / 2;
    sym.style.left = `${x0}px`; sym.style.top = `${y0}px`;
    ctx.root.append(sym);
    const dx = x1 - x0, dy = y1 - y0, lift = -Math.min(120, 40 + Math.hypot(dx, dy) * 0.25);
    const a = sym.animate([
      { opacity: 0, transform: 'translate(-50%, -50%) scale(.4)' },
      { opacity: 1, transform: `translate(-50%, -50%) translate(0px, -18px) scale(1.4)`, offset: 0.2 },
      { opacity: 1, transform: `translate(-50%, -50%) translate(${dx * 0.5}px, ${dy * 0.5 + lift}px) scale(1.1)`, offset: 0.6 },
      { opacity: 0.9, transform: `translate(-50%, -50%) translate(${dx}px, ${dy}px) scale(.7)` },
    ], { duration: 620, delay: at, easing: 'cubic-bezier(.4,.1,.3,1)', fill: 'both' });
    a.onfinish = () => { sym.remove(); pop(); };
    a.oncancel = () => sym.remove();
  });
  for (const { pid } of diff.eliminated) {
    const p = plateFor?.(pid);
    if (!p?.isConnected) continue;
    const red = 'rgba(255, 70, 50, .9)';
    p.animate(reduce
      ? [{ filter: 'none' }, { filter: 'brightness(1.5)', offset: 0.25 }, { filter: 'grayscale(1) brightness(.75)' }]
      // translate/rotate/scale, not transform: a plate may be placed with a transform of its own
      : [{ translate: '0 0', rotate: '0deg', scale: '1', filter: 'none', boxShadow: 'none' },
        { translate: '-7px 0', rotate: '-1.5deg', boxShadow: `0 0 0 2px ${red}, 0 0 34px ${red}`, filter: 'brightness(1.4)', offset: 0.12 },
        { translate: '6px 0', rotate: '1deg', offset: 0.24 },
        { translate: '-3px 0', rotate: '0deg', offset: 0.36 },
        { translate: '0 0', scale: '.96', boxShadow: 'none', filter: 'grayscale(1) brightness(.7)', offset: 0.7 },
        { translate: '0 0', rotate: '0deg', scale: '1', filter: 'grayscale(1) brightness(.75)' }], { duration: 1100, delay, easing: 'ease-out' });
    if (!reduce) {
      const crack = h('div.tb-crack');
      if (getComputedStyle(p).position === 'static') p.style.position = 'relative'; // the crack sits on the plate
      p.append(crack);
      crack.animate([{ opacity: 0, clipPath: 'inset(0 100% 0 0)' }, { opacity: 1, clipPath: 'inset(0 0 0 0)', offset: 0.25 }, { opacity: 1, offset: 0.75 }, { opacity: 0 }], { duration: 1600, delay: delay + 80, easing: 'ease-out' })
        .addEventListener('finish', () => crack.remove());
    }
  }
  for (const { uid, gained, lost } of diff.keywords || []) {
    const n = ctx.nodes.get(uid);
    if (!n?.isConnected) continue;
    const say = (k) => (KW_SAY[k] || k).replace(/^./, (c) => c.toUpperCase());
    const text = [...gained.map((k) => `+${say(k)}`), ...lost.map((k) => `−${say(k)}`)].slice(0, 3).join('  ');
    floatText(ctx, (n.querySelector('.tb-face') || n).getBoundingClientRect(), text, gained.length ? 'gain.kwfloat' : 'loss.kwfloat', { delay: delay + 140 });
    if (!reduce) for (const k of gained) n.querySelector(`.kwi[data-kw="${CSS.escape(k)}"]`)?.animate([{ transform: 'scale(1.8)', filter: 'brightness(2)' }, { transform: 'none', filter: 'none' }], { duration: 650, delay: delay + 140, easing: 'cubic-bezier(.2,1.4,.4,1)' });
  }
  (diff.emblems || []).forEach((em, i) => showEmblem(ctx, em, { plateFor, delay: delay + i * 1900 }));
  if (diff.cast.length) spotlight(ctx, diff.cast.at(-1));
}

const KW_SAY = { cantblock: "can't block", cantattack: "can't attack", unblockable: "can't be blocked", attackseachcombat: 'attacks if able', noactivate: 'no abilities' };
const EMBLEM_MEDAL = '<svg viewBox="0 0 24 24" aria-hidden="true" class="tb-ico tb-emblem-ico"><path d="M12 1.5l8.5 4.9v9.8L12 21.1l-8.5-4.9V6.4z" fill="currentColor" fill-opacity=".18" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"/><path d="M12 6.2l1.7 3.6 3.9.5-2.9 2.7.7 3.9L12 15l-3.4 1.9.7-3.9-2.9-2.7 3.9-.5z" fill="currentColor"/></svg>';
// A player gets an emblem: the medallion and its words, large for a moment, then off to their plate's chip.
export function showEmblem(ctx, em, { plateFor, delay = 0 } = {}) {
  const st = ctx.state;
  const who = st.players?.find((p) => p.id === em.pid);
  const box = h('div.tb-emblemshow', { 'aria-hidden': 'true', style: { '--seat': playerColour(st, em.pid) } });
  box.innerHTML = EMBLEM_MEDAL;
  box.append(h('div.cap', {}, h('b', { text: who?.name || 'Someone' }), em.lasts ? ` gets an effect from ${em.from}` : ` gets an emblem from ${em.from}`), h('div.txt', { text: em.text }));
  const reduce = ctx.settings.reduce;
  const hold = Math.min(4200, 1800 + String(em.text).length * 18);
  const go = () => {
    ctx.root.append(box);
    const chip = plateFor?.(em.pid)?.querySelector('.tb-chip.emblem:last-of-type');
    const r = box.getBoundingClientRect(), to = chip?.getBoundingClientRect();
    const dx = to?.width ? to.left + to.width / 2 - (r.left + r.width / 2) : 0, dy = to?.width ? to.top + to.height / 2 - (r.top + r.height / 2) : 0;
    const total = 300 + hold + 520;
    const a = box.animate(reduce
      ? [{ opacity: 0, transform: 'translate(-50%, -50%)' }, { opacity: 1, offset: 0.1 }, { opacity: 1, offset: 0.85 }, { opacity: 0, transform: 'translate(-50%, -50%)' }]
      : [
        { opacity: 0, transform: 'translate(-50%, -50%) scale(.5) rotate(-8deg)' },
        { opacity: 1, transform: 'translate(-50%, -50%) scale(1.04)', offset: 300 / total, easing: 'ease-out' },
        { opacity: 1, transform: 'translate(-50%, -50%) scale(1)', offset: (300 + hold) / total, easing: 'cubic-bezier(.5,0,.3,1)' },
        { opacity: 0, transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(.08)` },
      ], { duration: total, fill: 'both' });
    a.onfinish = () => { box.remove(); if (chip && !reduce) chip.animate([{ transform: 'scale(1.5)', filter: 'brightness(1.8)' }, { transform: 'none', filter: 'none' }], { duration: 500, easing: 'ease-out' }); };
    a.oncancel = () => box.remove();
  };
  if (delay) setTimeout(go, delay); else go();
}

// An opponent's spell, shown large beside the stack for a moment as it lands there. It never takes
// clicks, and the next spotlight replaces it.
let current = null;
export function spotlight(ctx, uid) {
  if (!ctx.tall) return; // the sidebar shows the top of the stack whole: only a phone held upright has no room for that
  const st = ctx.state;
  const o = st.objects?.[uid];
  const c = o && cardOf(st, o);
  if (!c) return;
  current?.remove();
  const who = st.players.find((p) => p.id === o.controller);
  const card = renderCard(c, { size: 'hover', face: o.face || 0 });
  const box = h('div.tb-spotlight', { 'aria-hidden': 'true', style: { '--seat': playerColour(st, o.controller) } },
    h('div.tb-spot-cap', {}, h('b', { text: who?.name || 'Someone' }), ' casts ', h('span', { text: cardName(c, o.face || 0) })),
    card);
  ctx.root.append(box);
  current = box;
  const reduce = ctx.settings.reduce;
  const hold = 1500;
  const inMs = reduce ? 120 : 260, outMs = reduce ? 200 : 320;
  const total = inMs + hold + outMs;
  const a = box.animate(reduce
    ? [{ opacity: 0 }, { opacity: 1, offset: inMs / total }, { opacity: 1, offset: (inMs + hold) / total }, { opacity: 0 }]
    : [
      { opacity: 0, transform: 'translate(40px, -50%) scale(.82) rotateY(-14deg)' },
      { opacity: 1, transform: 'translate(0, -50%) scale(1.02) rotateY(0)', offset: inMs / total, easing: 'ease-out' },
      { opacity: 1, transform: 'translate(0, -50%) scale(1)', offset: (inMs + hold) / total, easing: 'ease-in' },
      { opacity: 0, transform: 'translate(60px, -50%) scale(.55)' },
    ], { duration: total, fill: 'both' });
  a.onfinish = a.oncancel = () => { box.remove(); if (current === box) current = null; };
  box._anim = a;
}
export function dismissSpotlight() { current?._anim?.finish(); }
