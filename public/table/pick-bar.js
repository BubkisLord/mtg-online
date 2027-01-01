// The bar shown while choosing cards or players on the table (ui.js pickTarget, pickMany, pickOnTable):
// how its words are laid out and what its button says.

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
