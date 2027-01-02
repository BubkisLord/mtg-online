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

import { ME_SCRIPTS } from './scripts-me.js';
import { PW_SCRIPTS } from './scripts-pw.js';
import { TF_SCRIPTS } from './scripts-tf.js';
import { PW_SCRIPTS_DUET } from './scripts-pw-duet.js';
import { ME2_SCRIPTS } from './scripts-me2.js';
import { MARVEL_SCRIPTS } from './scripts-marvel.js';
import { AVENGER_SCRIPTS } from './scripts-avengers.js';
import { DECK_SCRIPTS } from './scripts-decks.js';
import { DECK2_SCRIPTS } from './scripts-decks2.js';
import { AVATAR_SCRIPTS } from './scripts-avatar.js';
import { PRECON_SCRIPTS } from './scripts-precon.js';
import { PRECON2_SCRIPTS } from './scripts-precon2.js';
import { LANEC_SCRIPTS } from './scripts-lanec.js';
import { STAPLE_SCRIPTS } from './scripts-staples.js';
import { WIDEN_SCRIPTS } from './scripts-widen.js';
import { WIDEN2_SCRIPTS } from './scripts-widen2.js';
import { WIDEN3_SCRIPTS } from './scripts-widen3.js';
import { SIX_SCRIPTS } from './scripts-six.js';
import { WIDEN4_SCRIPTS } from './scripts-widen4.js';
import { WIDEN5_SCRIPTS } from './scripts-widen5.js';
import { WIDEN6_SCRIPTS } from './scripts-widen6.js';
import { WIDEN7_SCRIPTS } from './scripts-widen7.js';
import { WIDEN8_SCRIPTS } from './scripts-widen8.js';
import { WIDEN9_SCRIPTS } from './scripts-widen9.js';
import { WIDEN10_SCRIPTS } from './scripts-widen10.js';
import { WIDEN11_SCRIPTS } from './scripts-widen11.js';
import { WIDEN12_SCRIPTS } from './scripts-widen12.js';
import { WIDEN13_SCRIPTS } from './scripts-widen13.js';
import { BATCH_A_SCRIPTS } from './scripts-batch-a.js';
import { BATCH_B_SCRIPTS } from './scripts-batch-b.js';
import { BATCH_C_SCRIPTS } from './scripts-batch-c.js';
import { BATCH_D_SCRIPTS } from './scripts-batch-d.js';
import { LOADED_SCRIPTS } from './scripts-loaded.js';
import { PLAYED_SCRIPTS } from './scripts-played.js';
import { ASSASSIN_SCRIPTS } from './scripts-assassins.js';

export const SCRIPTS = {
  // ---- Counters (M2)
  Counterspell: { status: 'full', spell: [{ target: 'spell', do: [{ counter: 'target' }] }] },
  'Essence Scatter': { status: 'full', spell: [{ target: 'spell.creature', do: [{ counter: 'target' }] }] },
  Negate: { status: 'full', spell: [{ target: 'spell.noncreature', do: [{ counter: 'target' }] }] },
  Absorb: { status: 'full', spell: [{ target: 'spell', do: [{ counter: 'target' }, { gainLife: 3 }] }] },
  Dissolve: { status: 'full', spell: [{ target: 'spell', do: [{ counter: 'target' }, { scry: 1 }] }] },

  // Its two mana abilities come from the text (mana.js); "Dragon creature card or Ugin planeswalker card"
  'Haven of the Spirit Dragon': { status: 'full', activated: [{ cost: '{2}, {T}, sacrifice', target: 'card.yourGraveyard.Dragon/Ugin', text: '{2}, {T}, Sacrifice this land: Return target Dragon creature card or Ugin planeswalker card from your graveyard to your hand.', do: [{ toHand: true }] }] },
  'Expressive Iteration': { status: 'full', spell: [{ do: [{ lookHandBottomExile: true }] }] },
  // "for each opponent who drew a card this way": every opponent is asked to draw
  'Cut a Deal': { status: 'full', spell: [{ do: [{ draw: 1, to: 'eachOpponent' }, { draw: { forEach: 'opponents', times: 1 } }] }] },
  'Mirage Mirror': { status: 'full', activated: [{ cost: '{2}', target: 'artifact|creature|enchantment|land', text: '{2}: This artifact becomes a copy of target artifact, creature, enchantment, or land until end of turn.', do: [{ becomeCopy: { until: 'eot' }, of: 'target', to: 'self' }] }] },
  // Remembers the players it hit this turn (combat.js); {X} reads the value paid
  'Steel Hellkite': { status: 'full', activated: [
    { cost: '{2}', text: '{2}: Steel Hellkite gets +1/+0 until end of turn.', do: [{ pump: [1, 0], to: 'self' }] },
    { cost: '{X}', oncePerTurn: true, text: '{X}: Destroy each nonland permanent with mana value X whose controller was dealt combat damage by this creature this turn. Activate only once each turn.', do: [{ destroyHitBy: { forEach: 'X' } }] },
  ] },
  // The second target only when cast in your main phase (targets.js pickTargets)
  'Return to Dust': { status: 'full', spell: [{ target: 'artifact|enchantment', target2: 'artifact|enchantment', upTo2: true, target2MainPhase: true, do: [{ exile: true, to: 'target1' }, { exile: true, to: 'target2' }] }] },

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
  Hellrider: { status: 'full', triggers: [{ on: 'creatureYouControlAttacks', text: 'Hellrider deals 1 damage to the player or planeswalker it is attacking.', do: [{ damage: 1, to: 'eventDefender' }] }] },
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

  // ---- Precon staples (most common across the imported precon library)
  // Mana rocks and lands that tap for the commander's colours or an opponent's (mana.js reads their text).
  'Arcane Signet': { status: 'full' },
  'Command Tower': { status: 'full' },
  'Exotic Orchard': { status: 'full' },
  'Fellwar Stone': { status: 'full' },
  'Temple of the False God': { status: 'full' }, // "five or more lands": mana.js
  // Its colourless {T} ability counts too (the engine doesn't tell its two mana abilities apart).
  'Study Hall': { status: 'full', triggers: [{ on: 'manaCastsCommander', text: 'Its mana cast your commander: scry X, where X is the number of times your commander has been cast from the command zone.', do: [{ scry: { forEach: 'castCommanderCasts' } }] }] },
  'Path of Ancestry': { status: 'full', entersTapped: true, triggers: [{ on: 'manaCastsCommanderType', text: 'Its mana cast a creature that shares a type with your commander: scry 1.', do: [{ scry: 1 }] }] },
  "Commander's Sphere": { status: 'full', activated: [{ cost: 'sacrifice', text: 'Sacrifice: draw a card.', do: [{ draw: 1 }] }] },
  'Mind Stone': { status: 'full', activated: [{ cost: '{1}, {T}, sacrifice', text: '{1}, {T}, Sacrifice: draw a card.', do: [{ draw: 1 }] }] },
  'Reliquary Tower': { status: 'full', static: [{ noMaxHandSize: true }] },
  "Rogue's Passage": { status: 'full', activated: [{ cost: '{4}, {T}', target: 'creature', text: "{4}, {T}: Target creature can't be blocked this turn.", do: [{ grantKeyword: 'unblockable' }] }] },
  // Fetch a basic land
  'Evolving Wilds': { status: 'full', activated: [{ cost: '{T}, sacrifice', text: '{T}, Sacrifice: search for a basic land, onto the battlefield tapped.', do: [{ search: { type: 'Basic Land', to: 'battlefield', tapped: true } }] }] },
  'Terramorphic Expanse': { status: 'full', activated: [{ cost: '{T}, sacrifice', text: '{T}, Sacrifice: search for a basic land, onto the battlefield tapped.', do: [{ search: { type: 'Basic Land', to: 'battlefield', tapped: true } }] }] },
  'Fabled Passage': { status: 'full', activated: [{ cost: '{T}, sacrifice', text: '{T}, Sacrifice: search for a basic land, onto the battlefield tapped (untapped with four or more lands).', do: [{ search: { type: 'Basic Land', to: 'battlefield', tapped: true, untapIfLands: 4 } }] }] },
  Cultivate: { status: 'full', spell: [{ do: [{ search: { type: 'Basic Land', n: 2, to: ['battlefield', 'hand'], tapped: true } }] }] },
  Farseek: { status: 'full', spell: [{ do: [{ search: { type: 'Land', anyOf: ['Plains', 'Island', 'Swamp', 'Mountain'], to: 'battlefield', tapped: true } }] }] },
  // Check lands: tapped unless you control one of the two types
  'Sulfur Falls': { status: 'full', entersTapped: { unlessControl: ['Island', 'Mountain'] } },
  'Clifftop Retreat': { status: 'full', entersTapped: { unlessControl: ['Mountain', 'Plains'] } },
  'Isolated Chapel': { status: 'full', entersTapped: { unlessControl: ['Plains', 'Swamp'] } },
  'Hinterland Harbor': { status: 'full', entersTapped: { unlessControl: ['Forest', 'Island'] } },
  'Drowned Catacomb': { status: 'full', entersTapped: { unlessControl: ['Island', 'Swamp'] } },
  'Sunpetal Grove': { status: 'full', entersTapped: { unlessControl: ['Forest', 'Plains'] } },
  'Dragonskull Summit': { status: 'full', entersTapped: { unlessControl: ['Swamp', 'Mountain'] } },
  'Woodland Cemetery': { status: 'full', entersTapped: { unlessControl: ['Swamp', 'Forest'] } },
  'Rootbound Crag': { status: 'full', entersTapped: { unlessControl: ['Mountain', 'Forest'] } },
  // Battle lands: tapped unless you control two or more basic lands
  'Prairie Stream': { status: 'full', entersTapped: { unlessBasics: 2 } },
  'Canopy Vista': { status: 'full', entersTapped: { unlessBasics: 2 } },
  'Smoldering Marsh': { status: 'full', entersTapped: { unlessBasics: 2 } },
  'Sunken Hollow': { status: 'full', entersTapped: { unlessBasics: 2 } },
  'Cinder Glade': { status: 'full', entersTapped: { unlessBasics: 2 } },
  // Tapped lands
  'Seaside Citadel': { status: 'full', entersTapped: true },
  'Irrigated Farmland': { status: 'full', entersTapped: true }, // cycling: keywords.js
  // Equipment
  'Lightning Greaves': { status: 'full', static: [{ grant: ['haste', 'shroud'], filter: 'creature.equipped' }] }, // equip {0}: keywords.js
  'Swiftfoot Boots': { status: 'full', static: [{ grant: ['hexproof', 'haste'], filter: 'creature.equipped' }] },
  // Spells
  'Path to Exile': { status: 'full', spell: [{ target: 'creature', do: [{ exile: true }, { search: { type: 'Basic Land', to: 'battlefield', tapped: true, who: 'targetController' } }] }] },
  Harmonize: { status: 'full', spell: [{ do: [{ draw: 3 }] }] },
  "Night's Whisper": { status: 'full', spell: [{ do: [{ draw: 2 }, { loseLife: 2 }] }] },
  'Beast Within': { status: 'full', spell: [{ target: 'permanent', do: [{ destroy: true }, { createToken: { name: 'Beast', pt: [3, 3], colors: ['G'], types: 'Token Creature — Beast' }, to: 'targetController' }] }] },

  // ---- Precon staples, second batch
  'Blasphemous Act': { status: 'full', costLess: 'perCreature', spell: [{ do: [{ damageAll: 13 }] }] },
  'Chain Reaction': { status: 'full', spell: [{ do: [{ damageAll: 'creatureCount' }] }] },
  'Chaos Warp': { status: 'full', spell: [{ target: 'permanent', do: [{ chaosWarp: true }] }] },
  'Chromatic Lantern': { status: 'full', static: [{ grantMana: 'any', filter: 'land.you' }] },
  "Kodama's Reach": { status: 'full', spell: [{ do: [{ search: { type: 'Basic Land', n: 2, to: ['battlefield', 'hand'], tapped: true } }] }] }, // as Cultivate
  "Nature's Lore": { status: 'full', spell: [{ do: [{ search: { type: 'Forest', to: 'battlefield' } }] }] },
  "Wayfarer's Bauble": { status: 'full', activated: [{ cost: '{2}, {T}, sacrifice', text: '{2}, {T}, Sacrifice: search for a basic land, onto the battlefield tapped.', do: [{ search: { type: 'Basic Land', to: 'battlefield', tapped: true } }] }] },
  'Solemn Simulacrum': {
    status: 'full',
    triggers: [
      { on: 'etb', text: 'You may search for a basic land card, onto the battlefield tapped.', do: [{ search: { type: 'Basic Land', to: 'battlefield', tapped: true } }] },
      { on: 'dies', text: 'You may draw a card.', do: [{ draw: 1 }] },
    ],
  },
  'Bojuka Bog': { status: 'full', entersTapped: true, triggers: [{ on: 'etb', target: 'player', text: "Exile target player's graveyard.", do: [{ exileGraveyard: true }] }] },
  'Thought Vessel': { status: 'full', static: [{ noMaxHandSize: true }] },
  // Snarls: tapped unless you reveal one of the two types from your hand
  'Fortified Village': { status: 'full', entersTapped: { unlessReveal: ['Forest', 'Plains'] } },
  'Furycalm Snarl': { status: 'full', entersTapped: { unlessReveal: ['Mountain', 'Plains'] } },
  'Port Town': { status: 'full', entersTapped: { unlessReveal: ['Plains', 'Island'] } },
  'Frostboil Snarl': { status: 'full', entersTapped: { unlessReveal: ['Island', 'Mountain'] } },
  ...STAPLE_SCRIPTS, // the most-played Commander cards (scripts-staples.js)
  ...WIDEN2_SCRIPTS,
  ...WIDEN3_SCRIPTS,
  ...WIDEN4_SCRIPTS,
  ...WIDEN5_SCRIPTS,
  ...WIDEN6_SCRIPTS,
  ...WIDEN7_SCRIPTS,
  ...WIDEN8_SCRIPTS,
  ...WIDEN9_SCRIPTS,
  ...WIDEN10_SCRIPTS,
  ...WIDEN11_SCRIPTS,
  ...WIDEN12_SCRIPTS,
  ...WIDEN13_SCRIPTS,
  ...BATCH_A_SCRIPTS,
  ...BATCH_B_SCRIPTS,
  ...BATCH_C_SCRIPTS,
  ...BATCH_D_SCRIPTS,
  ...LOADED_SCRIPTS, // the newest precons and the last library cards (scripts-loaded*.js)
  ...SIX_SCRIPTS,
  ...WIDEN_SCRIPTS, // cards that finish library decks, and more staples (scripts-widen.js)
  ...ME_SCRIPTS, // the Middle-earth decks (scripts-me.js)
  ...PW_SCRIPTS, // planeswalkers (scripts-pw.js)
  ...TF_SCRIPTS, // transforming cards (scripts-tf.js)
  ...PW_SCRIPTS_DUET, // planeswalkers scripted by Duet (scripts-pw-duet.js)
  ...ME2_SCRIPTS, // the last Middle-earth precon cards (scripts-me2.js)
  ...AVENGER_SCRIPTS, // Avengers Assemble (scripts-avengers.js)
  ...MARVEL_SCRIPTS, // the Marvel cards (scripts-marvel.js)
  ...ASSASSIN_SCRIPTS, // Ezio's Brotherhood
  ...PLAYED_SCRIPTS, // from decks that have been played
  ...DECK2_SCRIPTS, // … and the ready-made decks (scripts-decks2.js)
  ...DECK_SCRIPTS, // cards that finish the library decks (scripts-decks.js)
  ...PRECON_SCRIPTS, // Scrappy Survivors, Eldrazi Unbound, Klingon Fury (scripts-precon.js)
  ...PRECON2_SCRIPTS, // Planar Portal, Deep Clue Sea, Draconic Domination (scripts-precon2.js)
  ...AVATAR_SCRIPTS, // … the Avatar, angel and Xenagos ones (scripts-avatar.js)
  ...LANEC_SCRIPTS, // one-off deck cards (scripts-lanec.js)
};
