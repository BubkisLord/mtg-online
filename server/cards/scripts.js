// Card scripts (DESIGN.md "Card scripting"): plain data, keyed by the card's (or face's) English name,
// run by game/effects.js (spells, abilities), game/triggers.js (triggered and activated abilities) and
// game/layers.js (statics). A card with no entry is manual, unless its whole text is keywords the
// registry knows and plain mana abilities (cards/status.js): the sandbox carries it out by hand.
// Adding a card means adding an entry and a test; the engine never changes for it.
//
//   status: 'full' (the engine runs everything) | 'partial' (the rest is done by hand)
//   spell: [part…]          what an instant or sorcery does when it resolves
//   triggers: [trigger…]    { on, …part }: 'etb' · 'dies' · 'attacks' · 'creatureYouControlAttacks' ·
//                           'youCastNoncreature' · 'youCastOnOpponentsTurn' · 'anyoneCastsFromGraveyard' ·
//                           'yourUpkeep' · 'eachUpkeep' · 'yourEndStep' · 'landYouControlEnters' ·
//                           'creatureYouControlDies' · 'becomesTargetOfOpponent'
//   activated: [ability…]   { cost: '{2}{U}' | '{T}' | 'sacrifice', speed?: 'sorcery', …part }
//   static: [ability…]      { extraLands: n } · { playLandsFrom } · { revealTop } · { anthem: [p, t], filter } ·
//                           { grant: 'flying', filter } · { grantMana: 'G', filter } · { equipCostLess: n }
//   additional: { sacrifice: <filter> }   an additional cost to cast it
//   uncounterable: true · entersTapped: true | { unlessControl: ['Plains', 'Island'] }
//
// A part: { target?: <filter>, upTo?: n, may?: true, if?: 'evoked' | 'morbid', text?, do: [<effect>…] }
// Filters: game/targets-filter.js. Effects: EFFECTS in game/effects.js. Alternative costs (flashback,
// evoke, spectacle) come from the keyword registry (cards/keywords.js) and the card's text.

export const SCRIPTS = {
  // ---- Counters (M2)
  Counterspell: { status: 'full', spell: [{ target: 'spell', do: [{ counter: 'target' }] }] },
  'Essence Scatter': { status: 'full', spell: [{ target: 'spell.creature', do: [{ counter: 'target' }] }] },
  Negate: { status: 'full', spell: [{ target: 'spell.noncreature', do: [{ counter: 'target' }] }] },
  Absorb: { status: 'full', spell: [{ target: 'spell', do: [{ counter: 'target' }, { gainLife: 3 }] }] },
  Dissolve: { status: 'full', spell: [{ target: 'spell', do: [{ counter: 'target' }, { scry: 1 }] }] },

  // ---- Land rules (M2)
  Explore: { status: 'full', spell: [{ do: [{ extraLand: 1 }, { draw: 1 }] }] },
  Exploration: { status: 'full', static: [{ extraLands: 1 }] },
  'Azusa, Lost but Seeking': { status: 'full', static: [{ extraLands: 2 }] },
  'Dryad of the Ilysian Grove': { status: 'partial', static: [{ extraLands: 1 }] }, // land types: by hand
  'Crucible of Worlds': { status: 'full', static: [{ playLandsFrom: 'graveyard' }] },
  'Ramunap Excavator': { status: 'full', static: [{ playLandsFrom: 'graveyard' }] },
  'Oracle of Mul Daya': { status: 'full', static: [{ extraLands: 1 }, { revealTop: true }, { playLandsFrom: 'libraryTop' }] },
  'Courser of Kruphix': { status: 'partial', static: [{ revealTop: true }, { playLandsFrom: 'libraryTop' }] }, // landfall: by hand

  // ---- Keyword test cards
  Bonesplitter: { status: 'full', static: [{ anthem: [2, 0], filter: 'creature.equipped' }] }, // equip: keywords.js

  // ---- Mono-Red Aggro
  'Lightning Bolt': { status: 'full', spell: [{ target: 'any', do: [{ damage: 3 }] }] },
  Shock: { status: 'full', spell: [{ target: 'any', do: [{ damage: 2 }] }] },
  'Searing Spear': { status: 'full', spell: [{ target: 'any', do: [{ damage: 3 }] }] },
  'Skewer the Critics': { status: 'full', spell: [{ target: 'any', do: [{ damage: 3 }] }] }, // spectacle: keywords.js
  'Lava Spike': { status: 'full', spell: [{ target: 'player', do: [{ damage: 3 }] }] }, // "or planeswalker": players only for now
  'Goblin Guide': { status: 'full', triggers: [{ on: 'attacks', text: 'Defending player reveals the top card of their library; a land goes to their hand.', do: [{ revealTopLandToHand: true }] }] },
  Hellrider: { status: 'full', triggers: [{ on: 'creatureYouControlAttacks', text: 'Hellrider deals 1 damage to the player it is attacking.', do: [{ damage: 1, to: 'eventPlayer' }] }] },
  'Ash Zealot': { status: 'full', triggers: [{ on: 'anyoneCastsFromGraveyard', text: 'Ash Zealot deals 3 damage to the player who cast a spell from a graveyard.', do: [{ damage: 3, to: 'eventPlayer' }] }] },
  'Fervent Champion': {
    status: 'full',
    triggers: [{ on: 'attacks', target: 'creature.you.attacking.Knight.other', text: 'Another target attacking Knight you control gets +1/+0 until end of turn.', do: [{ pump: [1, 0] }] }],
    static: [{ equipCostLess: 3 }],
  },

  // ---- White-Blue Control
  Opt: { status: 'full', spell: [{ do: [{ scry: 1 }, { draw: 1 }] }] },
  Divination: { status: 'full', spell: [{ do: [{ draw: 2 }] }] },
  'Think Twice': { status: 'full', spell: [{ do: [{ draw: 1 }] }] }, // flashback: keywords.js
  'Wrath of God': { status: 'full', spell: [{ do: [{ destroyAll: 'Creature' }] }] },
  'Supreme Verdict': { status: 'full', uncounterable: true, spell: [{ do: [{ destroyAll: 'Creature' }] }] },
  'Swords to Plowshares': { status: 'full', spell: [{ target: 'creature', do: [{ gainLife: { amount: 'targetPower', who: 'targetController' } }, { exile: true }] }] },
  'Brineborn Cutthroat': { status: 'full', triggers: [{ on: 'youCastOnOpponentsTurn', text: 'Put a +1/+1 counter on Brineborn Cutthroat.', do: [{ addCounter: 1, to: 'self' }] }] },
  Mulldrifter: {
    status: 'full',
    triggers: [
      { on: 'etb', text: 'Draw two cards.', do: [{ draw: 2 }] },
      { on: 'etb', if: 'evoked', text: 'Evoked: sacrifice it.', do: [{ sacrifice: 'self' }] },
    ],
  },
  'Restoration Angel': { status: 'full', triggers: [{ on: 'etb', target: 'creature.you.nonAngel', may: true, text: 'You may exile target non-Angel creature you control, then return it to the battlefield.', do: [{ blink: true }] }] },
  'Glacial Fortress': { status: 'full', entersTapped: { unlessControl: ['Plains', 'Island'] } },

  // ---- Black-Green Midrange
  'Elvish Visionary': { status: 'full', triggers: [{ on: 'etb', text: 'Draw a card.', do: [{ draw: 1 }] }] },
  'Doom Blade': { status: 'full', spell: [{ target: 'creature.nonblack', do: [{ destroy: true }] }] },
  'Ravenous Chupacabra': { status: 'full', triggers: [{ on: 'etb', target: 'creature.notYou', text: 'Destroy target creature an opponent controls.', do: [{ destroy: true }] }] },
  Gravedigger: { status: 'full', triggers: [{ on: 'etb', target: 'card.creature.yourGraveyard', may: true, text: 'You may return target creature card from your graveyard to your hand.', do: [{ toHand: true }] }] },
  'Pelakka Wurm': {
    status: 'full',
    triggers: [
      { on: 'etb', text: 'You gain 7 life.', do: [{ gainLife: 7 }] },
      { on: 'dies', text: 'Draw a card.', do: [{ draw: 1 }] },
    ],
  },
  'Rishkar, Peema Renegade': {
    status: 'full',
    triggers: [{ on: 'etb', target: 'creature', upTo: 2, text: 'Put a +1/+1 counter on each of up to two target creatures.', do: [{ addCounter: 1 }] }],
    static: [{ grantMana: 'G', filter: 'creature.you.withCounter' }],
  },
  'Sakura-Tribe Elder': { status: 'full', activated: [{ cost: 'sacrifice', text: 'Sacrifice: search for a basic land, put it onto the battlefield tapped.', do: [{ search: { type: 'Basic Land', to: 'battlefield', tapped: true } }] }] },
  'Village Rites': { status: 'full', additional: { sacrifice: 'creature.you' }, spell: [{ do: [{ draw: 2 }] }] },
  'Hunger of the Howlpack': { status: 'full', spell: [{ target: 'creature', do: [{ addCounter: { n: 1, morbid: 3 } }] }] },
};
