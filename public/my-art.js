// My chosen art: one printing per card, used wherever my cards are drawn (kept on my profile, /api/me/art; picked in customise.js).
//   loadMyArt(api), withMyArt(card) -> the card as I have it, myPrint(id), setMyArt(api, card, print), onArtChange(fn(card, print))
let mine = {}, styles = {}; // card -> printing; printing -> how it is framed (borderless, full art …)
const listeners = new Set();
const take = (r) => { mine = r?.art || {}; styles = r?.styles || {}; };

export const loadMyArt = (api) => api('/api/me/art').then(take).catch(() => { /* cards as they come */ });
export const myPrint = (id) => mine[id] || null;
export function withMyArt(card) {
  const print = card && !card.artPrint && !card.isToken && mine[card.id];
  return print ? { ...card, artPrint: print, artStyle: styles[print] } : card;
}
export async function setMyArt(api, card, print) {
  take(await api('/api/me/art', { method: 'PUT', body: JSON.stringify({ card, print }) }));
  for (const fn of listeners) fn(card, print);
}
export const onArtChange = (fn) => { listeners.add(fn); };
