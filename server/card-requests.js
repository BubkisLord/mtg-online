// "Request automation" on a deck: its cards that play by hand go on the list of what to automate next.
// data/card-requests.json: { schema: 1, cards: { [card id]: { name, asks: [{ by, deck, at }] } } }
// A card leaves the list by itself once it runs by itself. `npm run card-requests` reads the list.
import { jsonFile } from './json-file.js';
import { scriptStatus, byHandCardsOf } from './cards/status.js';

const MAX_ASKS = 50; // kept per card

export function makeCardRequests({ file }) {
  const store = jsonFile(file, () => ({ schema: 1, cards: {} }));
  const { cards } = store.data;
  const wanted = (deck, db) => byHandCardsOf(deck, db, { sideboard: true });
  const asked = (id, by) => !!cards[id]?.asks.some((a) => a.by === by);
  return {
    // -> { cards: the names asked for, added: how many of them nobody had asked for before }
    add(deck, db, by) {
      const list = wanted(deck, db), at = new Date().toISOString();
      let added = 0;
      for (const c of list) {
        if (!Object.hasOwn(cards, c.id)) { cards[c.id] = { name: c.name, asks: [] }; added++; }
        const { asks } = cards[c.id];
        if (!asks.some((a) => a.by === by && a.deck === deck.id) && asks.length < MAX_ASKS) asks.push({ by, deck: deck.id, at });
      }
      if (list.length) store.save();
      return { cards: list.map((c) => c.name), added };
    },
    // What a deck still needs: how many different cards, and whether this player has asked for them all
    stateOf(deck, db, by) { const list = wanted(deck, db); return { byHand: list.length, requested: !!by && list.length > 0 && list.every((c) => asked(c.id, by)) }; },
    // The deck's cards on the list, whoever asked
    inDeck: (deck, db) => wanted(deck, db).filter((c) => Object.hasOwn(cards, c.id)).map((c) => c.id),
    open: (db) => openRequests(store.data, db),
    forget(id) { for (const c of Object.values(cards)) for (const a of c.asks) if (a.by === id) a.by = null; store.save(); },
  };
}

// Still to do, the most wanted first: by how many people asked, then in how many decks, then who asked first.
export function openRequests(data, db) {
  return Object.entries(data.cards || {}).map(([id, r]) => ({ card: db.get(id), ...r })).filter((r) => r.card && scriptStatus(r.card) !== 'full')
    .map((r) => ({ card: r.card, status: scriptStatus(r.card), people: new Set(r.asks.map((a) => a.by)).size, decks: new Set(r.asks.map((a) => a.deck)).size, since: r.asks[0]?.at || '' }))
    .sort((a, b) => b.people - a.people || b.decks - a.decks || a.since.localeCompare(b.since) || a.card.name.localeCompare(b.card.name));
}

// The list as a file for the repository: what the cards say, and nothing about who asked or for which deck.
export function requestsMarkdown(rows, day) {
  const faces = (c) => (c.faces?.length ? c.faces : [c]);
  const one = (r) => `## ${r.card.name}\n\n${r.status === 'partial' ? 'Partly automated. ' : ''}Asked for by ${r.people} ${r.people === 1 ? 'person' : 'people'}, in ${r.decks} deck${r.decks === 1 ? '' : 's'}.${r.card.custom ? ' A custom card.' : ''}\n\n`
    + faces(r.card).map((f) => `${[f.name, f.cost, f.type, Array.isArray(f.pt) ? f.pt.join('/') : f.pt].filter(Boolean).join(' · ')}\n\n${String(f.text || '').split('\n').filter(Boolean).map((l) => `> ${l}`).join('\n>\n')}`).join('\n\n');
  return `# Cards to automate next\n\nAsked for by players with **Request automation** on a deck, the most wanted first. Written by \`npm run card-requests -- save\` on ${day}; don't edit it by hand.\n\n${rows.length ? rows.map(one).join('\n\n') : 'Nothing is waiting.'}\n`;
}
