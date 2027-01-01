// What is chosen glides to where it is chosen next: the lit part of a switcher (.seg) or of the settings' list of sections, the line under the
// top bar's words, and a switch's knob. Clicking often draws the whole control again, so the move is worked out from where the light was
// before the click, and played on whatever is lit after it. How long it takes is --glide (style.css); with less motion it just appears.
const GROUPS = '.seg, .set-nav [role=tablist]';
const EASE = 'cubic-bezier(.4, .1, .2, 1)';
const SPRING = 'cubic-bezier(.3, 1.35, .5, 1)'; // a switch's knob goes a hair past and settles (the same in style.css)

const time = () => { const t = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--glide')); return t > 10 ? t : 0; };
const lit = (group) => [...group.children].find((b) => b.classList.contains('on'));
const at = (el) => [...el.parentElement.children].indexOf(el);
const spot = (el, group) => { const r = el.getBoundingClientRect(), g = group.getBoundingClientRect(); return { x: r.left - g.left, y: r.top - g.top, w: r.width, h: r.height }; };

// How a part's light moves from one place to another, seen from the new one. line: it stretches over the way there, as a line can.
export function glideFrames(from, to, line = false) {
  const px = (v) => `${Math.round(v * 10) / 10}px`, dx = from.x - to.x, dy = from.y - to.y;
  const frame = (x, y, w, h) => ({ transform: `translate(${px(x)}, ${px(y)})`, width: px(w), ...(line ? {} : { height: px(h) }) });
  const mid = line && { ...frame(Math.min(dx, 0) + (dx < 0 ? -dx * 0.25 : 0), 0, (Math.max(from.x + from.w, to.x + to.w) - Math.min(from.x, to.x)) * 0.75, 0), offset: 0.4 };
  return [frame(dx, line ? 0 : dy, from.w, from.h), ...(mid ? [mid] : []), frame(0, 0, to.w, to.h)];
}
function glide(el, from, group, { pseudo = '::before', line = false } = {}) {
  const to = spot(el, group), duration = time();
  if (!duration || !from.w || !to.w) return;
  el.animate(glideFrames(from, to, line), { duration: line ? duration * 1.2 : duration, easing: EASE, pseudoElement: pseudo });
}

// Look again every frame until `done` says the click has landed (a table's mode goes by way of the server).
function until(done, ms) {
  const start = performance.now();
  const look = () => { if (!done() && performance.now() - start < ms) requestAnimationFrame(look); };
  requestAnimationFrame(look);
}
const sign = (g) => `${g.className}|${g.getAttribute('aria-label') || ''}|${[...g.children].map((b) => b.textContent).join('|')}`;
let watching = 0; // only the latest click is waited for
function watchGroup(group) {
  const was = lit(group);
  if (!was) return;
  const from = spot(was, group), i = at(was), name = sign(group), mine = ++watching;
  until(() => {
    if (mine !== watching) return true;
    const g = group.isConnected ? group : [...document.querySelectorAll(GROUPS)].find((x) => sign(x) === name), now = g && lit(g);
    if (!now || at(now) === i) return false;
    glide(now, from, g);
    return true;
  }, 1200);
}
// A switch moves by itself (style.css), unless the click draws it again: then the new one makes the move.
function watchSwitch(input) {
  const on = input.checked, key = ['id', 'data-set', 'data-opt', 'name', 'aria-label'].map((a) => [a, input.getAttribute(a)]).find(([, v]) => v), label = input.closest('.switch')?.textContent.trim();
  until(() => {
    if (input.isConnected) return false;
    const now = [...document.querySelectorAll('.switch input')].find((x) => (key ? x.getAttribute(key[0]) === key[1] : label && x.closest('.switch').textContent.trim() === label));
    if (now?.checked === on && time()) now.nextElementSibling?.animate([{ transform: `translateX(${on ? 0 : 20}px)` }, { transform: `translateX(${on ? 20 : 0}px)` }], { duration: time(), easing: SPRING, pseudoElement: '::after' });
    return true;
  }, 250);
}

// The top bar (kit.js lightBar): call with the word lit until now, once the next one is
export function glideLine(was, now) {
  if (!was || !now || was === now || !time()) return;
  const bar = now.parentElement;
  if (getComputedStyle(now, '::after').display === 'none') { // a phone: icons along the bottom, no line; the chosen one's icon pops
    now.querySelector('svg')?.animate([{ transform: 'scale(.72)' }, { transform: 'scale(1)' }], { duration: time(), easing: SPRING });
    return;
  }
  glide(now, spot(was, bar), bar, { pseudo: '::after', line: true });
}

if (typeof document !== 'undefined') {
  document.addEventListener('click', (e) => { const g = e.target.closest?.(GROUPS); if (g) watchGroup(g); }, true);
  document.addEventListener('keydown', (e) => { const g = /^(Arrow|Home$|End$)/.test(e.key) && e.target.closest?.(GROUPS); if (g) watchGroup(g); }, true);
  document.addEventListener('change', (e) => { if (e.target.matches?.('.switch input')) watchSwitch(e.target); }, true);
}
