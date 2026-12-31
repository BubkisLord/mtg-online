// Pointer-based drag and drop between zones. Sources register with bind(); drop targets are any
// element with data-drop="<zone>" (plus data-owner). The table decides what a drop means.
import { h } from './util.js';

const THRESHOLD = 6, TOUCH_THRESHOLD = 12; // px: a tapping finger wanders more than a mouse

export function makeDrag(ctx, { accepts, onDrop, onOver, onEnd }) {
  let cur = null; // { payload, src, ghost, offX, offY, targets, hot, startX, startY, started, pointerId }
  let suppressClick = false;

  function down(e, src, getPayload) {
    if (e.button !== 0 || cur) return;
    if (e.target.closest('button, input, .tb-nodrag')) return;
    const payload = getPayload();
    if (!payload) return;
    cur = { payload, src, startX: e.clientX, startY: e.clientY, started: false, pointerId: e.pointerId };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
  }

  function start(e) {
    const { src } = cur;
    const r = (src.querySelector('.mtg-card, .tb-back') || src).getBoundingClientRect();
    const visual = (src.querySelector('.tb-face') || src);
    const ghost = h('div.tb-ghost');
    const clone = visual.cloneNode(true);
    const vis = src.querySelector('.mtg-card, .tb-back') || src;
    ghost.style.setProperty('--cw', `${vis.offsetWidth * (r.width / (src.classList.contains('tapped') ? vis.offsetHeight : vis.offsetWidth) || 1)}px`);
    // under a finger: no wider than a resting card, and held above the fingertip so it can be seen
    const gw = parseFloat(ghost.style.getPropertyValue('--cw')), small = e.pointerType === 'touch' ? Math.min(gw, 180 * ctx.u * (ctx.settings.cardScale || 1)) : gw;
    ghost.style.setProperty('--cw', `${small}px`);
    ghost.append(clone);
    ctx.root.append(ghost);
    cur.ghost = ghost;
    cur.offX = Math.min(e.clientX - r.left, r.width);
    cur.offY = Math.min(e.clientY - r.top, r.height);
    if (e.pointerType === 'touch') { cur.offX = small / 2; cur.offY = small * 88 / 63 * 0.85; }
    cur.started = true;
    src.classList.add('tb-drag-src');
    ctx.root.classList.add('tb-dragging');
    cur.targets = [...ctx.root.querySelectorAll('[data-drop]')].filter((t) => accepts(cur.payload, t));
    for (const t of cur.targets) t.classList.add('drop-ok');
    ctx.closeTransient?.();
  }

  function targetAt(x, y) {
    for (const el of document.elementsFromPoint(x, y)) {
      const t = el.closest('[data-drop]');
      if (t && cur.targets.includes(t)) return t;
    }
    return null;
  }

  function move(e) {
    if (!cur || e.pointerId !== cur.pointerId) return;
    if (!cur.started) {
      if (Math.hypot(e.clientX - cur.startX, e.clientY - cur.startY) < (e.pointerType === 'touch' ? TOUCH_THRESHOLD : THRESHOLD)) return;
      start(e);
    }
    const x = e.clientX - cur.offX, y = e.clientY - cur.offY;
    const dx = e.movementX || 0;
    cur.tilt = Math.max(-8, Math.min(8, (cur.tilt || 0) * 0.8 + dx * 0.6));
    cur.ghost.style.transform = `translate(${x}px, ${y}px) rotate(${cur.tilt.toFixed(1)}deg) scale(1.04)`;
    const t = targetAt(e.clientX, e.clientY);
    if (t !== cur.hot) { cur.hot?.classList.remove('drop-hot', 'drop-top', 'drop-bottom'); cur.hot = t; t?.classList.add('drop-hot'); }
    if (t?.dataset.drop === 'library') {
      const r = t.getBoundingClientRect();
      const top = e.clientY < r.top + r.height / 2;
      t.classList.toggle('drop-top', top); t.classList.toggle('drop-bottom', !top);
    }
    onOver?.(cur.payload, t, e);
  }

  function finish() {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    window.removeEventListener('pointercancel', cancel);
    if (cur?.started) {
      for (const t of cur.targets) t.classList.remove('drop-ok', 'drop-hot', 'drop-top', 'drop-bottom');
      ctx.root.classList.remove('tb-dragging');
      cur.src.classList.remove('tb-drag-src');
      suppressClick = true;
      setTimeout(() => { suppressClick = false; }, 0);
    }
    onEnd?.(cur?.payload);
    cur = null;
  }

  function up(e) {
    if (!cur || e.pointerId !== cur.pointerId) return;
    if (!cur.started) { finish(); return; }
    const t = targetAt(e.clientX, e.clientY);
    const ghost = cur.ghost;
    let info = {};
    if (t?.dataset.drop === 'library') { const r = t.getBoundingClientRect(); info.index = e.clientY < r.top + r.height / 2 ? 0 : -1; }
    const payload = cur.payload;
    let accepted = false;
    // a throwing drop handler must not leave the card stuck to the pointer
    try { accepted = t ? onDrop(payload, t, info, e) !== false : false; } catch (err) { console.error(err); }
    if (accepted) {
      ghost.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 120, easing: 'ease-out' }).onfinish = () => ghost.remove();
    } else {
      // glide back to where it came from
      const r = cur.src.getBoundingClientRect();
      const anim = ghost.animate([{ transform: ghost.style.transform }, { transform: `translate(${r.left}px, ${r.top}px)` }], { duration: ctx.settings.duration ? 180 : 0, easing: 'ease-out' });
      anim.onfinish = () => ghost.remove();
    }
    finish();
  }

  function cancel() { cur?.ghost?.remove(); finish(); }

  // a click right after a drag must not count as a click
  ctx.root.addEventListener('click', (e) => { if (suppressClick) { e.stopPropagation(); e.preventDefault(); } }, true);

  return {
    bind(el, getPayload) { el.addEventListener('pointerdown', (e) => down(e, el, getPayload)); },
    get active() { return !!cur?.started; },
    get payload() { return cur?.started ? cur.payload : null; },
    cancel,
  };
}
