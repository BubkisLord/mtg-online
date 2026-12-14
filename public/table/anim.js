// Animations from events, FLIP style: measure where things were, render, then play each moved card
// from its old place to its new one. Skippable (any click finishes them) and honours the settings.
import { h } from './util.js';

export function snapshot(ctx) {
  const rects = new Map();
  for (const [uid, el] of ctx.nodes) if (el.isConnected) rects.set(uid, { rect: visRect(el), el });
  rects.combat = combatLinks(ctx.shownState || ctx.state);
  return rects;
}

// who attacks whom and who blocks whom, from a state (kept from before, since dead creatures leave it)
function combatLinks(st) {
  const attacks = new Map(), blocks = new Map();
  for (const [uid, o] of Object.entries(st?.objects || {})) {
    if (o.zone !== 'battlefield') continue;
    if (o.attacking) attacks.set(uid, o.attacking);
    if (o.blocking) blocks.set(uid, o.blocking);
  }
  return { attacks, blocks };
}

function visRect(el) {
  const v = el.querySelector('.tb-face') || el;
  return v.getBoundingClientRect();
}

const ourAnims = new Set();
export function finishAll() { for (const a of [...ourAnims]) { try { a.finish(); } catch { /* gone */ } } }

function track(anim) { ourAnims.add(anim); anim.onfinish = anim.oncancel = () => ourAnims.delete(anim); return anim; }

// from: DOMRect, el: the new node; animates its .tb-fly from `from` to where it is now.
// kind: 'land' (a permanent arriving on the battlefield: it arcs over and lands with a thud),
// 'draw' (a card turning face up as it comes off the library), or plain (an arc).
function flyFrom(ctx, el, from, { fade = false, delay = 0, kind = '' } = {}) {
  const fly = el.querySelector('.tb-fly');
  if (!fly || !from) return 0;
  const to = visRect(el);
  if (!to.width) return 0;
  const s = from.width / to.width;
  const dx = (from.left + from.width / 2) - (to.left + to.width / 2);
  const dy = (from.top + from.height / 2) - (to.top + to.height / 2);
  if (Math.abs(dx) < 2 && Math.abs(dy) < 2 && Math.abs(s - 1) < 0.02) return 0;
  const d = ctx.settings.duration;
  if (ctx.settings.reduce) {
    track(fly.animate([{ opacity: 0 }, { opacity: 1 }], { duration: Math.min(d, 120), delay, fill: 'backwards' }));
    return 0;
  }
  const start = { transform: `translate(${dx}px, ${dy}px) scale(${s})${kind === 'draw' ? ' perspective(900px) rotateY(80deg)' : ''}`, opacity: fade ? 0.4 : 1 };
  // the arc: halfway along it rises (more for a longer trip) and tips toward where it's going
  const dist = Math.hypot(dx, dy);
  const lift = Math.min(90, dist * 0.16);
  const mid = (sc, extra = '') => ({ transform: `translate(${dx / 2}px, ${dy / 2 - lift}px) scale(${sc})${extra}`, opacity: 1, offset: 0.45 });
  const midScale = ((s + 1) / 2) * 1.06;
  const tip = `rotate(${dx > 0 ? -4 : 4}deg)`;
  let frames, ms = d + 40;
  if (kind === 'land') {
    // over, down, a small bounce: it lands on the table
    frames = [start, mid(midScale * 1.08, ` ${tip}`), { transform: 'scale(1.09)', offset: 0.72 }, { transform: 'scale(.97)', offset: 0.86 }, { transform: 'none' }];
    ms = d + 190;
    landRing(ctx, to, delay + Math.round(ms * 0.74));
  } else if (dist > 120) {
    frames = [start, mid(midScale, kind === 'draw' ? ' perspective(900px) rotateY(20deg)' : ` ${tip}`), { transform: 'none', opacity: 1 }];
    ms = d + 90;
  } else {
    frames = [start, { transform: 'none', opacity: 1 }];
  }
  track(fly.animate(frames, { duration: ms, delay, easing: 'cubic-bezier(.25,.75,.35,1)', fill: 'backwards' }));
  return ms;
}

// a ring of light spreading under a card that just landed on (or appeared on) the battlefield
function landRing(ctx, r, delay = 0) {
  if (ctx.settings.reduce || !r?.width) return;
  const ring = h('div.tb-landring');
  ring.style.left = `${r.left + r.width / 2}px`;
  ring.style.top = `${r.top + r.height / 2}px`;
  ring.style.width = `${r.width * 1.1}px`;
  ring.style.height = `${r.height * 0.9}px`;
  ctx.root.append(ring);
  const a = track(ring.animate([{ opacity: 0, transform: 'translate(-50%, -50%) scale(.7)' }, { opacity: 0.85, offset: 0.25 }, { opacity: 0, transform: 'translate(-50%, -50%) scale(1.35)' }], { duration: 520, delay, easing: 'ease-out', fill: 'backwards' }));
  const rm = () => ring.remove();
  a.addEventListener('finish', rm);
  a.addEventListener('cancel', rm);
}

// a card that appears from nowhere (a token, a card put onto the table by hand): on the battlefield it
// materialises out of a flash with a ring; elsewhere it fades up
function popIn(ctx, el, delay = 0) {
  const fly = el.querySelector('.tb-fly');
  if (!fly) return;
  const d = ctx.settings.duration;
  if (ctx.settings.reduce) { track(fly.animate([{ opacity: 0 }, { opacity: 1 }], { duration: d, delay, fill: 'backwards' })); return; }
  if (el.dataset.zone === 'battlefield') {
    track(fly.animate([
      { opacity: 0, transform: 'scale(.6)', filter: 'brightness(2.6) blur(3px)' },
      { opacity: 1, transform: 'scale(1.07)', filter: 'brightness(1.6) blur(0)', offset: 0.55 },
      { opacity: 1, transform: 'none', filter: 'none' },
    ], { duration: d + 200, delay, easing: 'cubic-bezier(.2,.8,.3,1)', fill: 'backwards' }));
    landRing(ctx, visRect(el), delay + Math.round((d + 200) * 0.5));
    return;
  }
  track(fly.animate([{ opacity: 0, transform: 'scale(.85)' }, { opacity: 1, transform: 'none' }], { duration: d, delay, easing: 'ease-out', fill: 'backwards' }));
}

// How a card looks on its way out, by where it's going: to the graveyard it greys and tips over, to
// exile it flares white and burns away, to the library it turns face down, anywhere else it just goes.
function leaveFrames(zone, dx, dy, s) {
  const end = `translate(${dx}px, ${dy}px) scale(${s})`;
  const half = `translate(${dx / 2}px, ${dy / 2}px) scale(${(s + 1) / 2})`;
  if (zone === 'graveyard') return [
    { transform: 'none', opacity: 1, filter: 'none' },
    { transform: 'scale(1.03) rotate(-3deg)', filter: 'grayscale(.6) brightness(.75)', opacity: 1, offset: 0.22 },
    { transform: `${end} rotate(${dx > 0 ? 14 : -14}deg)`, filter: 'grayscale(1) brightness(.5)', opacity: 0.25 },
  ];
  if (zone === 'exile') return [
    { transform: 'none', opacity: 1, filter: 'none' },
    { transform: 'scale(1.06)', filter: 'brightness(2.4) saturate(.3)', opacity: 1, offset: 0.25 },
    { transform: `${half} scale(1.05)`, filter: 'brightness(3) saturate(0) blur(2px)', opacity: 0.55, offset: 0.6 },
    { transform: end, filter: 'brightness(3) saturate(0) blur(5px)', opacity: 0 },
  ];
  if (zone === 'library') return [
    { transform: 'none', opacity: 1 },
    { transform: `${half} perspective(900px) rotateY(60deg)`, opacity: 0.9, offset: 0.6 },
    { transform: `${end} perspective(900px) rotateY(90deg)`, opacity: 0.3 },
  ];
  return [{ transform: 'none', opacity: 1 }, { transform: end, opacity: 0.2 }];
}

// a ghost for a card that vanished into a hidden zone (library, opponent's hand) or a pile
function ghostTo(ctx, oldEl, from, to, { delay = 0, hit = false, zone = '' } = {}) {
  if (!from || !to) return 0;
  const g = h('div.tb-flyghost');
  const vis = oldEl.querySelector('.tb-face')?.cloneNode(true);
  if (!vis) return 0;
  g.style.setProperty('--cw', `${from.width}px`);
  g.style.left = `${from.left}px`; g.style.top = `${from.top}px`;
  g.append(vis);
  ctx.root.append(g);
  const s = Math.max(0.2, to.width / from.width);
  const dx = (to.left + to.width / 2) - (from.left + from.width / 2);
  const dy = (to.top + to.height / 2) - (from.top + from.height / 2);
  if (hit) track(vis.animate(HIT, { duration: HIT_MS, delay: Math.max(0, delay - HIT_MS) }));
  const fancy = !ctx.settings.reduce && ['graveyard', 'exile', 'library'].includes(zone);
  const ms = ctx.settings.duration + (fancy ? 200 : 60);
  const frames = ctx.settings.reduce ? [{ opacity: 1 }, { opacity: 0 }] : leaveFrames(zone, dx, dy, s);
  const a = track(g.animate(frames, { duration: ms, delay, easing: fancy ? 'cubic-bezier(.45,.05,.55,1)' : 'cubic-bezier(.4,.1,.6,1)' }));
  a.addEventListener('finish', () => g.remove());
  a.addEventListener('cancel', () => g.remove());
  return delay + ms;
}

// before: snapshot(); call after the DOM reflects the new state
export function playEvents(ctx, before, events, { pileRect, playerRect, pileBump = null }) {
  if (!ctx.settings.duration || !before) return;
  const fight = ctx.settings.reduce ? 0 : combat(ctx, before, events, playerRect);
  const zc = new Map(); // newUid -> event
  const gone = new Map(); // old uid -> event
  for (const ev of events || []) {
    if (ev.type === 'zoneChange') { if (ev.newUid) zc.set(ev.newUid, ev); gone.set(ev.uid, ev); }
  }
  const drawFor = new Set((events || []).filter((e) => e.type === 'draw').map((e) => e.pid));
  const PILES = ['graveyard', 'exile', 'library'];
  const bump = (ev, at) => { if (pileBump && PILES.includes(ev?.to)) pileBump(ev.owner ?? ev.by, ev.to, at); };
  let stagger = 0;
  for (const [uid, el] of ctx.nodes) {
    if (before.has(uid) || !el.isConnected) continue;
    const ev = zc.get(uid);
    const zone = el.dataset.zone;
    let from = ev && before.get(ev.uid)?.rect;
    if (!from && ev) from = pileRect(ev.owner ?? ev.by, ev.from);
    const drawn = zone === 'hand' && (ev ? ev.from === 'library' : drawFor.has(ctx.me));
    if (!from && zone === 'hand' && drawFor.has(ctx.me)) from = pileRect(ctx.me, 'library');
    const kind = zone === 'battlefield' && ev && ev.from !== 'battlefield' ? 'land' : drawn ? 'draw' : '';
    if (from) {
      const delay = zone === 'hand' ? stagger : 0;
      const ms = flyFrom(ctx, el, from, { delay, kind });
      if (zone === 'hand') stagger += 60;
      bump(ev, delay + ms);
    } else if (events?.length) popIn(ctx, el);
  }
  // cards that left the visible table
  for (const [uid, { rect, el }] of before) {
    if (ctx.nodes.has(uid) && ctx.nodes.get(uid).isConnected) continue;
    const ev = gone.get(uid);
    if (!ev) continue;
    if (ev.newUid && ctx.nodes.get(ev.newUid)?.isConnected) continue; // flew to its new node already
    const to = pileRect(ev.owner ?? ev.by, ev.to);
    const end = ghostTo(ctx, el, rect, to, { ...(fight && ev.from === 'battlefield' ? { delay: fight, hit: true } : {}), zone: ev.to });
    bump(ev, end);
  }
}

// ---------- combat ----------
// A struck card flashes red and shakes; a struck player's plate does the same.
const HIT_MS = 360;
const HIT = [
  { transform: 'none', filter: 'none' },
  { transform: 'translateX(-5%) rotate(-3deg)', filter: 'brightness(1.6) sepia(1) saturate(4) hue-rotate(-30deg)', offset: 0.2 },
  { transform: 'translateX(4%) rotate(2deg)', offset: 0.45 },
  { transform: 'translateX(-2%)', offset: 0.7 },
  { transform: 'none', filter: 'none' },
];
// how far toward its target a fighting card lunges (part of the way, then back)
const LUNGE = 0.42;

function centre(r) { return [r.left + r.width / 2, r.top + r.height / 2]; }

// Wind back, strike toward `to`, return. `at` ms in.
function lunge(fly, from, to, at, ms) {
  const [fx, fy] = centre(from), [tx, ty] = centre(to);
  const dx = (tx - fx) * LUNGE, dy = (ty - fy) * LUNGE;
  return track(fly.animate([
    { transform: 'none' },
    { transform: `translate(${-dx * 0.12}px, ${-dy * 0.12}px) scale(1.06)`, offset: 0.3, easing: 'cubic-bezier(.5,0,.9,.5)' },
    { transform: `translate(${dx}px, ${dy}px) scale(1.1)`, offset: 0.55, easing: 'cubic-bezier(.2,.7,.3,1)' },
    { transform: 'none' },
  ], { duration: ms, delay: at, easing: 'linear' }));
}
// keep a lunging card above its neighbours while it fights
function raise(fly, ms) {
  const obj = fly.parentElement;
  if (!obj) return;
  obj.classList.add('tb-fighting');
  setTimeout(() => obj.classList.remove('tb-fighting'), ms);
}

// Plays what combat events show; returns how long the fight takes (deaths wait for it), or 0.
function combat(ctx, before, events, playerRect) {
  const now = ctx.nodes;
  const fly = (uid) => (now.get(uid)?.isConnected ? now.get(uid).querySelector('.tb-fly') : null);
  const rectOf = (uid) => before.get(uid)?.rect || (now.get(uid)?.isConnected ? visRect(now.get(uid)) : null);
  const d = Math.max(240, ctx.settings.duration);
  let fight = 0;
  for (const ev of events || []) {
    // declaring an attacker: it rears up as it slides forward
    if (ev.type === 'attack' && ev.target) {
      const f = fly(ev.uid);
      if (f) track(f.animate([{ transform: 'none' }, { transform: 'scale(1.12) rotate(-2deg)', offset: 0.4 }, { transform: 'none' }], { duration: d + 120, easing: 'cubic-bezier(.3,.6,.3,1)' }));
    }
    // all attackers declared: they surge together
    if (ev.type === 'declareAttackers') {
      (ev.uids || []).forEach((uid, i) => {
        const f = fly(uid);
        if (f) track(f.animate([{ transform: 'none' }, { transform: 'scale(1.08)', offset: 0.5 }, { transform: 'none' }], { duration: d, delay: i * 50, easing: 'ease-in-out' }));
      });
    }
    // a blocker steps out toward the attacker it blocks, and comes back to guard
    if (ev.type === 'block' && ev.attacker) {
      const f = fly(ev.uid), a = rectOf(ev.attacker), b = rectOf(ev.uid);
      if (f && a && b) {
        const [bx, by] = centre(b), [ax, ay] = centre(a);
        const dx = (ax - bx) * 0.25, dy = (ay - by) * 0.25;
        track(f.animate([{ transform: 'none' }, { transform: `translate(${dx}px, ${dy}px) scale(1.08)`, offset: 0.45 }, { transform: 'none' }], { duration: d + 160, easing: 'cubic-bezier(.3,.6,.3,1)' }));
      }
    }
    // combat damage: each attacker strikes its blocker (or the player), each blocker strikes back,
    // then everything that took damage flashes
    if (ev.type === 'combatDamage' && !ev.adjusted) {
      const { attacks, blocks } = before.combat || { attacks: new Map(), blocks: new Map() };
      const dmg = ev.damage || { players: {}, creatures: {} };
      const ms = d + 220, hitAt = Math.round(ms * 0.55);
      const blockersOf = new Map();
      for (const [b, a] of blocks) { if (!blockersOf.has(a)) blockersOf.set(a, []); blockersOf.get(a).push(b); }
      let i = 0;
      for (const [a, target] of attacks) {
        const at = i++ * 70;
        const f = fly(a) || before.get(a)?.el?.querySelector('.tb-fly');
        const from = rectOf(a);
        const bl = blockersOf.get(a);
        const to = bl?.length ? rectOf(bl[0]) : (rectOf(target) || playerRect(target));
        if (f && from && to && now.get(a)?.isConnected) { lunge(f, from, to, at, ms); raise(f, at + ms); }
        for (const b of bl || []) { const fb = fly(b), rb = rectOf(b); if (fb && rb && from) { lunge(fb, rb, from, at + 40, ms); raise(fb, at + 40 + ms); } }
      }
      const hitDelay = hitAt + Math.max(0, i - 1) * 70;
      for (const [uid, n] of Object.entries(dmg.creatures || {})) {
        const f = n > 0 && fly(uid);
        if (f) track(f.querySelector('.tb-face').animate(HIT, { duration: HIT_MS, delay: hitDelay }));
      }
      for (const [pid, n] of Object.entries(dmg.players || {})) if (n > 0) ctx.hitPlayer?.(pid, n, hitDelay);
      fight = Math.max(fight, hitDelay + HIT_MS);
    }
  }
  return fight;
}
