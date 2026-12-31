// The bar shown while choosing cards or players on the table (ui.js pickTarget, pickMany, pickOnTable):
// how its words are laid out, what its button says, and where it sits.

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

// "Fling: click a creature to sacrifice (each adds {1})" -> the card (or ability) asking, what to do, and a detail.
// Only a short opening name is split off, and a cost in brackets ("pay for Serra Angel ({3}{W}{W})") stays where it is.
export function promptParts(prompt) {
  let text = String(prompt ?? '').trim(), who = '', hint = '';
  const head = text.match(/^([^:?(]{1,42}): (\S.*)$/s);
  if (head) [, who, text] = head;
  const tail = text.match(/^(.*\S)\s*\(([^()]+)\)$/s);
  if (tail && !/^(\{[^}]+\})+$/.test(tail[2])) [, text, hint] = tail;
  return { who, text: cap(text), hint: cap(hint) };
}

// How many may be chosen, when it isn't one exact number and the prompt doesn't say so itself.
export function rangeHint(prompt, { min, max, of }) {
  if (min === max || /\bup to\b|\bany number\b/i.test(prompt)) return '';
  if (max >= of) return min ? `${min} or more` : 'Any number';
  return min ? `${min} to ${max}` : `Up to ${max}`;
}

// What the confirm button says with n chosen: what is still missing, or that it's ready.
export function confirmLabel(n, { min = 0, max = Infinity, okLabel = 'Done' } = {}) {
  if (n < min) return { text: n ? `Choose ${min - n} more` : `Choose ${min}`, badge: '', ready: false };
  if (!n) return { text: okLabel === 'Done' ? 'Choose none' : okLabel, badge: '', ready: true };
  return { text: okLabel, badge: max > 1 ? String(n) : '', ready: n <= max };
}

// A choice in steps (a prompt per target, server/game/target-slots.js): what this step may pick after the ones before it.
export const slotOptions = (slot, before) => (before.length && slot.pairs?.[before[0]] || slot.legal).filter((u) => !before.includes(u));

// Settings › Confirm by itself: once as many are chosen as can be, there is nothing left to press Done for.
export const autoDone = (n, max, on = true) => on !== false && max > 0 && n >= max;

const shared = (a, b) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));

// The best of `spots` ({ left, top, far }) for a w×h bar: the one hiding least, the first of equals. `boxes` are what
// there is to choose from, and count for far more than `others`, the rest of the cards; `far` is how much of the
// bar's own size it may hide of those before this spot, away from the middle of the table, is worth taking.
export function clearSpot(spots, { w, h }, boxes, others = []) {
  let best = null, least = Infinity;
  for (const s of spots) {
    const r = { left: s.left, top: s.top, right: s.left + w, bottom: s.top + h };
    const over = (list) => list.reduce((sum, b) => sum + shared(r, b), 0);
    const cost = over(boxes) * 1000 + over(others) + (s.far || 0) * w * h;
    if (cost < least) { least = cost; best = s; }
  }
  return best;
}

// Put the bar where it hides none of the cards to choose from, and as little as it can of the others: between the
// two battlefields if there is room, else above or over the hand, or at the top. `cards`: every card in sight. keep: it stays put unless something to choose has come under it.
export function placeBar(bar, root, options, cards = [], { keep = false } = {}) {
  const at = root.getBoundingClientRect(), css = getComputedStyle(root);
  const px = (name) => { const probe = document.createElement('i'); probe.style.cssText = `position:absolute;visibility:hidden;width:var(${name})`; root.append(probe); const w = probe.getBoundingClientRect().width; probe.remove(); return w; };
  const box = (n) => { const r = (n.querySelector?.('.tb-face') || n).getBoundingClientRect(); return { left: r.left - at.left, right: r.right - at.left, top: r.top - at.top, bottom: r.bottom - at.top }; };
  const boxes = options.map(box), others = cards.filter((n) => !options.includes(n)).map(box);
  const gap = 8;
  let lw = px('--lw'), rw = px('--rw');
  if (at.width - lw - rw < 360) lw = rw = gap; // a phone held upright: the whole width
  const wide = at.width - lw - rw - gap;
  bar.style.maxWidth = `${wide}px`;
  const w = bar.offsetWidth, h = bar.offsetHeight;
  if (keep) {
    const now = { left: bar.offsetLeft, top: bar.offsetTop, right: bar.offsetLeft + w, bottom: bar.offsetTop + h };
    if (now.right <= at.width && now.bottom <= at.height && !boxes.some((b) => shared(now, b) > 1)) return;
  }
  const mid = parseFloat(css.getPropertyValue('--mid')) || at.height / 2, myb = parseFloat(css.getPropertyValue('--myb')) || 0;
  const l = lw + gap / 2, r = at.width - rw - gap / 2 - w, c = (l + r) / 2;
  const spots = [];
  for (const [y, far] of [[mid - h / 2, 0], [mid - h * .3, 0], [mid + gap / 2, 0], [mid - h * .7, 0], [mid - h - gap / 2, 0], [at.height - myb - h - gap, .3], [at.height - h - gap, .4], [gap, .6]]) {
    const top = Math.min(Math.max(gap, y), at.height - h - gap);
    for (const [left, side] of [[c, 0], [(l + c) / 2, .1], [(c + r) / 2, .1], [l, .2], [r, .2]]) spots.push({ left, top, far: far + side });
  }
  const spot = clearSpot(spots, { w, h }, boxes, others);
  bar.style.left = `${Math.round(spot.left)}px`;
  bar.style.top = `${Math.round(spot.top)}px`;
}
