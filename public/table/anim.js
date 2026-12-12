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

// from: DOMRect, el: the new node; animates its .tb-fly from `from` to where it is now
function flyFrom(ctx, el, from, { fade = false, delay = 0 } = {}) {
  const fly = el.querySelector('.tb-fly');
  if (!fly || !from) return;
  const to = visRect(el);
  if (!to.width) return;
  const s = from.width / to.width;
  const dx = (from.left + from.width / 2) - (to.left + to.width / 2);
  const dy = (from.top + from.height / 2) - (to.top + to.height / 2);
  if (Math.abs(dx) < 2 && Math.abs(dy) < 2 && Math.abs(s - 1) < 0.02) return;
  const d = ctx.settings.duration;
  const frames = ctx.settings.reduce
    ? [{ opacity: 0 }, { opacity: 1 }]
    : [{ transform: `translate(${dx}px, ${dy}px) scale(${s})`, opacity: fade ? 0.4 : 1 }, { transform: 'none', opacity: 1 }];
  track(fly.animate(frames, { duration: ctx.settings.reduce ? Math.min(d, 120) : d + 40, delay, easing: 'cubic-bezier(.2,.7,.3,1)', fill: 'backwards' }));
}

function popIn(ctx, el, delay = 0) {
  const fly = el.querySelector('.tb-fly');
  if (!fly) return;
  const d = ctx.settings.duration;
  track(fly.animate(ctx.settings.reduce ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 0, transform: 'scale(.85)' }, { opacity: 1, transform: 'none' }], { duration: d, delay, easing: 'ease-out', fill: 'backwards' }));
}

// a ghost for a card that vanished into a hidden zone (library, opponent's hand) or a pile
function ghostTo(ctx, oldEl, from, to, { delay = 0, hit = false } = {}) {
  if (!from || !to) return;
  const g = h('div.tb-flyghost');
  const vis = oldEl.querySelector('.tb-face')?.cloneNode(true);
  if (!vis) return;
  g.style.setProperty('--cw', `${from.width}px`);
  g.style.left = `${from.left}px`; g.style.top = `${from.top}px`;
  g.append(vis);
  ctx.root.append(g);
  const s = Math.max(0.2, to.width / from.width);
  const dx = (to.left + to.width / 2) - (from.left + from.width / 2);
  const dy = (to.top + to.height / 2) - (from.top + from.height / 2);
  if (hit) track(vis.animate(HIT, { duration: HIT_MS, delay: Math.max(0, delay - HIT_MS) }));
  const a = track(g.animate([{ transform: 'none', opacity: 1 }, { transform: `translate(${dx}px, ${dy}px) scale(${s})`, opacity: 0.2 }], { duration: ctx.settings.duration + 60, delay, easing: 'cubic-bezier(.4,.1,.6,1)' }));
  a.addEventListener('finish', () => g.remove());
  a.addEventListener('cancel', () => g.remove());
}

// before: snapshot(); call after the DOM reflects the new state
export function playEvents(ctx, before, events, { pileRect, playerRect }) {
  if (!ctx.settings.duration || !before) return;
  const fight = ctx.settings.reduce ? 0 : combat(ctx, before, events, playerRect);
  const zc = new Map(); // newUid -> event
  const gone = new Map(); // old uid -> event
  for (const ev of events || []) {
    if (ev.type === 'zoneChange') { if (ev.newUid) zc.set(ev.newUid, ev); gone.set(ev.uid, ev); }
  }
  const drawFor = new Set((events || []).filter((e) => e.type === 'draw').map((e) => e.pid));
  let stagger = 0;
  for (const [uid, el] of ctx.nodes) {
    if (before.has(uid) || !el.isConnected) continue;
    const ev = zc.get(uid);
    const zone = el.dataset.zone;
    let from = ev && before.get(ev.uid)?.rect;
    if (!from && ev) from = pileRect(ev.owner ?? ev.by, ev.from);
    if (!from && zone === 'hand' && drawFor.has(ctx.me)) from = pileRect(ctx.me, 'library');
    if (from) { flyFrom(ctx, el, from, { delay: zone === 'hand' ? stagger : 0 }); if (zone === 'hand') stagger += 60; }
    else if (events?.length) popIn(ctx, el);
  }
  // cards that left the visible table
  for (const [uid, { rect, el }] of before) {
    if (ctx.nodes.has(uid) && ctx.nodes.get(uid).isConnected) continue;
    const ev = gone.get(uid);
    if (!ev) continue;
    if (ev.newUid && ctx.nodes.get(ev.newUid)?.isConnected) continue; // flew to its new node already
    const to = pileRect(ev.owner ?? ev.by, ev.to);
    ghostTo(ctx, el, rect, to, fight && ev.from === 'battlefield' ? { delay: fight, hit: true } : {});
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
