// Is the player using a finger? Asked by whatever has to behave differently under one: nothing hovers, and a tap is all there is.
// The last pointer pressed says it, so a laptop with a touch screen gets both; until one is, a screen nothing can hover over is a phone's.
let last = typeof matchMedia === 'function' && matchMedia('(hover: none)').matches ? 'touch' : 'mouse';
if (typeof document !== 'undefined') document.addEventListener('pointerdown', (e) => { last = e.pointerType || 'mouse'; }, { capture: true, passive: true });
export const byTouch = () => last === 'touch';

// Instructions written for a mouse, in a finger's words
export const touchWords = (text) => (byTouch() ? String(text)
  .replace(/right-click(ing)?/gi, (m, ing) => (m[0] === 'R' ? 'Press and hold' : 'press and hold') + (ing ? 'ing' : ''))
  .replace(/\b(double-)?click(s|ed|ing)?\b/gi, (m, d, end) => { const w = { s: 'taps', ed: 'tapped', ing: 'tapping' }[end?.toLowerCase()] || 'tap'; return `${d ? 'double-' : ''}${w}`.replace(/^./, (c) => (m[0] === m[0].toUpperCase() ? c.toUpperCase() : c)); }) : String(text));
