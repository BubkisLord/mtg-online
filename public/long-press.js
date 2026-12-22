// Press and hold is a right-click, everywhere (cards, menus, glossary links). Android sends its own `contextmenu` for it;
// iPhones and iPads never do, so one is made here when the browser's hasn't come by itself.
const HOLD = 560, SLOP = 9; // ms; px a resting finger may wander (a drag starts at 6)

export function installLongPress(win = window) {
  let press = null; // { x, y, target, timer, held }
  const drop = () => { if (press) clearTimeout(press.timer); press = null; };
  win.addEventListener('touchstart', (e) => {
    drop();
    if (e.touches.length !== 1 || e.target.closest?.('input, textarea, select, [contenteditable]')) return;
    const { clientX: x, clientY: y } = e.touches[0], target = e.target;
    press = { x, y, target, held: false };
    press.timer = setTimeout(() => {
      if (!press || !target.isConnected) return;
      press.held = !target.dispatchEvent(new win.MouseEvent('contextmenu', { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, button: 2 }));
    }, HOLD);
  }, { capture: true, passive: true });
  win.addEventListener('touchmove', (e) => { const t = e.touches[0]; if (press && !press.held && Math.hypot(t.clientX - press.x, t.clientY - press.y) > SLOP) drop(); }, { capture: true, passive: true });
  // the browser's own came first
  win.addEventListener('contextmenu', (e) => { if (e.isTrusted && press) { clearTimeout(press.timer); press.held = true; } }, true);
  // lifting the finger after a hold isn't a tap: no click follows
  win.addEventListener('touchend', (e) => { if (press?.held && e.cancelable) e.preventDefault(); drop(); }, { capture: true, passive: false });
  win.addEventListener('touchcancel', drop, { capture: true, passive: true });
}
