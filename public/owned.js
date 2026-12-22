// What a player owns against what a deck needs. Shared by the server (the library) and the page (the deckbuilder).
// owned: { cardId: copies }. The five basic lands always count as owned: nobody lists them all.
// So do custom cards: there are no copies of them to own.
const BASICS = new Set(['Plains', 'Island', 'Swamp', 'Mountain', 'Forest']);
export const alwaysOwned = (card) => BASICS.has(card?.name) || !!card?.custom;

// The deck (commanders included) first, then the sideboard from what is left.
// -> { total, have, sideTotal, sideHave, missing: [{ card, name, qty }] }, missing covering both
export function ownedOf(deck, owned, cardOf) {
  const left = { ...owned }, missing = new Map();
  const out = { total: 0, have: 0, sideTotal: 0, sideHave: 0 };
  const take = (list, total, have) => {
    for (const e of list) {
      const c = cardOf(e.card);
      const got = alwaysOwned(c) ? e.qty : Math.min(e.qty, left[e.card] || 0);
      if (!alwaysOwned(c)) left[e.card] = (left[e.card] || 0) - got;
      out[total] += e.qty; out[have] += got;
      if (got < e.qty) { const m = missing.get(e.card) || { card: e.card, name: c?.name || e.name || e.card, qty: 0 }; m.qty += e.qty - got; missing.set(e.card, m); }
    }
  };
  take([...[deck.commander, deck.partner].filter(Boolean).map((card) => ({ card, qty: 1 })), ...deck.main], 'total', 'have');
  take(deck.sideboard || [], 'sideTotal', 'sideHave');
  return { ...out, missing: [...missing.values()].sort((a, b) => a.name.localeCompare(b.name)) };
}
