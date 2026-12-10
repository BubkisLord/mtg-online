// Animations from events, FLIP style: measure where things were, render, then play each moved card
// from its old place to its new one. Skippable (any click finishes them) and honours the settings.
import { h } from './util.js';

export function snapshot(ctx) {
  const rects = new Map();
  for (const [uid, el] of ctx.nodes) if (el.isConnected) rects.set(uid, { rect: visRect(el), el });
  return rects;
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
function ghostTo(ctx, oldEl, from, to) {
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
  const a = track(g.animate([{ transform: 'none', opacity: 1 }, { transform: `translate(${dx}px, ${dy}px) scale(${s})`, opacity: 0.2 }], { duration: ctx.settings.duration + 60, easing: 'cubic-bezier(.4,.1,.6,1)' }));
  a.addEventListener('finish', () => g.remove());
  a.addEventListener('cancel', () => g.remove());
}

// before: snapshot(); call after the DOM reflects the new state
export function playEvents(ctx, before, events, { pileRect }) {
  if (!ctx.settings.duration || !before) return;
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
    ghostTo(ctx, el, rect, to);
  }
}
