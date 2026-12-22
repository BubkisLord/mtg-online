// The built-in icons for custom sets (the card editor), drawn in one colour in a 32×32 box. Shared with the server
// (server/sets-store.js), which saves the chosen one beside the set.
const I = {
  star: '<path d="M16 2l4 10 10 .6-7.8 6.6L24.9 30 16 23.9 7.1 30l2.7-10.800L2 12.6 12 12z"/>',
  sword: '<path d="M27 2l3 3-1.5 6L15 24.500l-3.5-3.500L25 7.500zM7 18l7 7-2 2-2-1-4 4-4-4 4-4-1-2z"/>',
  skull: '<path fill-rule="evenodd" d="M16 2C8 2 3 7.5 3 14c0 4.5 2.5 7.5 5 9v5h3v-3h2v3h6v-3h2v3h3v-5c2.5-1.5 5-4.5 5-9 0-6.5-5-12-13-12zM10.5 12a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7zm11 0a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7zM16 19l2 4h-4z"/>',
  shield: '<path d="M16 2l12 4v9c0 8-5 12.5-12 15C9 27.5 4 23 4 15V6z"/>',
  flame: '<path d="M17 1c1 6 9 9 9 18a10 10 0 0 1-20 0c0-4 2-6 4-9 0 3 1 4 2.5 5C12 10 13 5 17 1z"/>',
  crown: '<path d="M3 8l7 6 6-10 6 10 7-6-3 16H6zM6 26h20v3H6z"/>',
  moon: '<path d="M20 2a14 14 0 1 0 10 19A12 12 0 0 1 20 2z"/>',
  leaf: '<path d="M29 3C13 3 4 9 4 19c0 2 .5 4 1.5 5.500C9 17 14 13 21 10 14 15 9 20 6 29h3c.5-1.5 1-3 2-4 12 3 18-7 18-22z"/>',
  gear: '<path fill-rule="evenodd" d="M13 2h6l1 4 3 1.5 4-1.5 3 5-3 3v4l3 3-3 5-4-1.500L20 26l-1 4h-6l-1-4-3-1.500L5 26l-3-5 3-3v-4l-3-3 3-5 4 1.500L12 6zm3 9a5 5 0 1 0 0 10 5 5 0 0 0 0-10z"/>',
  bolt: '<path d="M19 1L5 18h9l-3 13 16-18h-9z"/>',
  eye: '<path fill-rule="evenodd" d="M16 6C8 6 3 12 1 16c2 4 7 10 15 10s13-6 15-10C29 12 24 6 16 6zm0 4a6 6 0 1 1 0 12 6 6 0 0 1 0-12zm0 3a3 3 0 1 0 0 6 3 3 0 0 0 0-6z"/>',
  diamond: '<path d="M8 4h16l7 9-15 17L1 13z"/>',
};
export const SET_ICONS = Object.keys(I);
export const setIconSvg = (name) => (Object.hasOwn(I, name) ? `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">${I[name]}</svg>` : null);
