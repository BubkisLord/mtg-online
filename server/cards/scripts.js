// Card scripts (DESIGN.md "Card scripting"): plain data, keyed by the card's (or face's) English name,
// run by game/effects.js. A card with no entry here is manual: the sandbox carries it out by hand.
// Adding a card means adding an entry and a test; the engine never changes for it.
//
//   status: 'full' (the engine runs everything) | 'partial'
//   spell:  [{ target: <target kind>, do: [<effect>, …] }]   what an instant or sorcery does
//   effects: { counter: 'target' } · { gainLife: n } (you) · { scry: n } (you) · { draw: n } (you)
//            · { extraLand: n } (you may play n additional lands this turn)
//   static: [<ability>, …]   rules that hold while the permanent is on the battlefield (game/statics.js):
//            { extraLands: n } · { playLandsFrom: 'graveyard' | 'libraryTop' } · { revealTop: true }
//   'partial' cards run their scripted parts; the rest of their text is carried out by hand.
//
// Target kinds: see TARGETS in game/effects.js. Effects: see EFFECTS there.
export const SCRIPTS = {
  Counterspell: { status: 'full', spell: [{ target: 'spell', do: [{ counter: 'target' }] }] },
  'Essence Scatter': { status: 'full', spell: [{ target: 'spell.creature', do: [{ counter: 'target' }] }] },
  Negate: { status: 'full', spell: [{ target: 'spell.noncreature', do: [{ counter: 'target' }] }] },
  Absorb: { status: 'full', spell: [{ target: 'spell', do: [{ counter: 'target' }, { gainLife: 3 }] }] },
  Dissolve: { status: 'full', spell: [{ target: 'spell', do: [{ counter: 'target' }, { scry: 1 }] }] },

  // Land rules
  Explore: { status: 'full', spell: [{ do: [{ extraLand: 1 }, { draw: 1 }] }] },
  Exploration: { status: 'full', static: [{ extraLands: 1 }] },
  'Azusa, Lost but Seeking': { status: 'full', static: [{ extraLands: 2 }] },
  'Dryad of the Ilysian Grove': { status: 'partial', static: [{ extraLands: 1 }] }, // land types: by hand
  'Crucible of Worlds': { status: 'full', static: [{ playLandsFrom: 'graveyard' }] },
  'Ramunap Excavator': { status: 'full', static: [{ playLandsFrom: 'graveyard' }] },
  'Oracle of Mul Daya': { status: 'full', static: [{ extraLands: 1 }, { revealTop: true }, { playLandsFrom: 'libraryTop' }] },
  'Courser of Kruphix': { status: 'partial', static: [{ revealTop: true }, { playLandsFrom: 'libraryTop' }] }, // landfall: by hand
};
