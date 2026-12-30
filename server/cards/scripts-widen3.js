// More of the most-played Commander cards, third batch (30 Dec 2026). What they need beyond the usual effects is in game/effects-widen3.js.
const full = (s) => ({ status: 'full', ...s });
// "When this land enters, sacrifice it. When you do, search your library for a basic A, B, or C card …" (the Capenna family lands)
const family = (...types) => full({ triggers: [{ on: 'etb', text: `Sacrifice this land. When you do, search your library for a basic ${types[0]}, ${types[1]}, or ${types[2]} card, put it onto the battlefield tapped, then shuffle and you gain 1 life.`,
  do: [{ sacThenReflex: { text: `Search your library for a basic ${types[0]}, ${types[1]}, or ${types[2]} card, put it onto the battlefield tapped, then shuffle and you gain 1 life.`, do: [{ search: { type: 'Basic', anyOf: types, to: 'battlefield', tapped: true } }, { gainLife: 1 }] } }] }] });
// "12+ | …" on the station lands: only with twelve charge counters
const at12 = { activeIf: { selfCounters: { kind: 'charge', n: 12 } }, activeIfText: 'it needs 12 charge counters' };
const magecraft = (text, does) => ['youCastSpell', 'youCopySpell'].map((on) => ({ on, spell: ['spell.Instant', 'spell.Sorcery'], text, do: does }));
const pay3 = full({ entersTapped: { payLife: 3 } });
const ANY = '[A-Z][a-z]+', NONCREATURE = '^(?!.*Creature).+';
const kills = 'Target opponent sacrifices a creature or planeswalker of their choice, discards a card, and loses 3 life. You draw a card and gain 3 life.';
const cruelty = (on) => ({ on, target: 'opponent', text: kills, do: [{ sacrificeEach: { filter: 'creature|planeswalker', n: 1, label: 'creature or planeswalker' }, to: 'target' }, { discard: 1, to: 'target' }, { loseLife: 3, to: 'target' }, { draw: 1, to: 'you' }, { gainLife: 3, to: 'you' }] });

export const WIDEN3_SCRIPTS = {
  // ---- a spell with a land on the back
  'Sink into Stupor': full({ spell: [{ target: 'spell.notYou or permanent.nonLand.notYou', text: 'Return target spell or nonland permanent an opponent controls to its owner’s hand.', do: [{ toHand: true }] }] }),
  'Soporific Springs': pay3,
  'Malakir Rebirth': full({ spell: [{ target: 'creature', text: 'Choose target creature. You lose 2 life. Until end of turn, that creature gains “When this creature dies, return it to the battlefield tapped under its owner’s control.”',
    do: [{ loseLife: 2, to: 'you' }, { watchDies: { which: 0, text: 'Return it to the battlefield tapped under its owner’s control.', do: [{ returnDied: 'battlefieldTapped' }] } }] }] }),
  'Disciple of Freyalise': full({ triggers: [{ on: 'etb', text: 'You may sacrifice another creature. If you do, you gain X life and draw X cards, where X is that creature’s power.', do: [{ freyalise: true }] }] }),
  'Garden of Freyalise': pay3,
  'Valakut Awakening': full({ spell: [{ text: 'Put any number of cards from your hand on the bottom of your library, then draw that many cards plus one.', do: [{ bottomThenDraw: { plus: 1 } }] }] }),
  'Sea Gate Restoration': full({ spell: [{ text: 'Draw cards equal to the number of cards in your hand plus one. You have no maximum hand size for the rest of the game.', do: [{ draw: { forEach: 'hand', plus: 1 } }, { handForever: true }] }] }),
  'Sea Gate, Reborn': pay3,
  "Emeria's Call": full({ spell: [{ text: 'Create two 4/4 white Angel Warrior creature tokens with flying. Non-Angel creatures you control gain indestructible until your next turn.',
    do: [{ createToken: { name: 'Angel Warrior', pt: [4, 4], colors: ['W'], types: 'Token Creature — Angel Warrior', keywords: ['flying'], text: 'Flying', n: 2 } }, { untilYourTurn: { keyword: 'indestructible' }, to: 'all:creature.you.nonAngel' }] }] }),
  'Emeria, Shattered Skyclave': pay3,
  'Birgi, God of Storytelling': full({ static: [{ boastTwice: true }], triggers: [{ on: 'youCast', text: 'Whenever you cast a spell, add {R}. Until end of turn, you don’t lose this mana as steps and phases end.', do: [{ addMana: '{R}' }, { keepManaEot: true }] }] }),
  'Harnfel, Horn of Bounty': full({ activated: [{ cost: '', discardCost: true, text: 'Discard a card: Exile the top two cards of your library. You may play those cards this turn.', do: [{ impulse: 2 }] }] }),

  // ---- instants and sorceries
  'Demand Answers': full({ additional: { sacrificeOrDiscard: 'artifact.you' }, spell: [{ text: 'Draw two cards.', do: [{ draw: 2 }] }] }),
  'Veil of Summer': full({ spell: [{ text: 'Draw a card if an opponent has cast a blue or black spell this turn. Spells you control can’t be countered this turn. You and permanents you control gain hexproof from blue and from black until end of turn.',
    do: [{ draw: 1, onlyIf: { ability: { opponentCastColor: 'UB' } } }, { veil: 'UB' }] }] }),
  "Narset's Reversal": full({ spell: [{ target: 'spell.instantOrSorcery', text: 'Copy target instant or sorcery spell, then return it to its owner’s hand. You may choose new targets for the copy.', do: [{ copyTargetSpell: true }, { toHand: true }] }] }),
  'Eldritch Evolution': full({ additional: { sacrifice: 'creature.you' }, spell: [{ text: 'Search your library for a creature card with mana value X or less, where X is 2 plus the sacrificed creature’s mana value. Put that card onto the battlefield, then shuffle. Exile Eldritch Evolution.',
    do: [{ search: { type: 'Creature', mvLe: { forEach: 'sacrificed:mv', plus: 2 }, to: 'battlefield' } }, { exileSelfSpell: true }] }] }),
  "Nature's Rhythm": full({ spell: [{ text: 'Search your library for a creature card with mana value X or less, put it onto the battlefield, then shuffle.', do: [{ search: { type: 'Creature', mvLe: { forEach: 'X' }, to: 'battlefield' } }] }] }), // harmonize: a keyword
  'High Tide': full({ spell: [{ text: 'Until end of turn, whenever a player taps an Island for mana, that player adds an additional {U}.', do: [{ highTide: true }] }] }),
  'Splendid Reclamation': full({ spell: [{ text: 'Return all land cards from your graveyard to the battlefield tapped.', do: [{ yardLandsBack: true }] }] }),
  'Essence Flux': full({ spell: [{ target: 'creature.you', text: 'Exile target creature you control, then return that card to the battlefield under its owner’s control. If it’s a Spirit, put a +1/+1 counter on it.', do: [{ essenceFlux: true }] }] }),
  'Tragic Slip': full({ spell: [{ target: 'creature', text: 'Target creature gets -1/-1 until end of turn. Morbid — -13/-13 instead if a creature died this turn.', do: [{ markIf: 'morbid' }, { pump: [-13, -13], ifMarked: 'instead' }, { pump: [-1, -1], ifNotMarked: 'instead' }] }] }),
  'Approach of the Second Sun': full({ spell: [{ text: 'If this spell was cast from your hand and you’ve cast another spell named Approach of the Second Sun this game, you win the game. Otherwise, put it into its owner’s library seventh from the top and you gain 7 life.', do: [{ secondSun: true }] }] }),

  // ---- damage and life
  'Twinflame Tyrant': full({ static: [{ timesDamage: { n: 2, foes: true } }] }),
  'Fiery Emancipation': full({ static: [{ timesDamage: { n: 3 } }] }),
  'City on Fire': full({ static: [{ timesDamage: { n: 3 } }] }), // convoke: a keyword
  'Bloodletter of Aclazotz': full({ static: [{ opponentsLoseTwice: true }] }),
  'Bloodthirsty Conqueror': full({ triggers: [{ on: 'opponentLosesLife', text: 'Whenever an opponent loses life, you gain that much life.', do: [{ gainLife: { forEach: 'eventN' } }] }] }),
  'Bloodchief Ascension': full({ triggers: [
    { on: 'eachEndStep', if: { ability: { opponentLostLife: 2 } }, may: true, text: 'At the beginning of each end step, if an opponent lost 2 or more life this turn, you may put a quest counter on this enchantment.', do: [{ addCounter: { n: 1, kind: 'quest' }, to: 'self' }] },
    { on: 'cardToOppYard', if: { selfCounters: { kind: 'quest', n: 3 } }, may: true, text: 'Whenever a card is put into an opponent’s graveyard from anywhere, if this enchantment has three or more quest counters on it, you may have that player lose 2 life. If you do, you gain 2 life.', do: [{ loseLife: 2, to: 'eventPlayer' }, { gainLife: 2 }] }] }),
  "Alhammarret's Archive": full({ static: [{ lifeGainDouble: true }, { doubleDraws: true }] }),
  'Descent into Avernus': full({ triggers: [{ on: 'yourUpkeep', text: 'Put two descent counters on this enchantment. Then each player creates X Treasure tokens and this enchantment deals X damage to each player, where X is the number of descent counters on this enchantment.',
    do: [{ addCounter: { n: 2, kind: 'descent' }, to: 'self' }, { avernus: { forEach: 'selfCounters:descent' } }] }] }),

  // ---- casting
  'Valley Floodcaller': full({ static: [{ flashFor: NONCREATURE }], triggers: [{ on: 'youCastNoncreature', text: 'Whenever you cast a noncreature spell, Birds, Frogs, Otters, and Rats you control get +1/+1 until end of turn. Untap them.', do: [{ pump: [1, 1], to: 'all:creature.you.Bird/Frog/Otter/Rat' }, { untapAll: 'creature.you.Bird/Frog/Otter/Rat' }] }] }),
  'Leyline of Anticipation': full({ static: [{ flashFor: ANY }] }), // on the battlefield from the opening hand: read from its text
  'High Fae Trickster': full({ static: [{ flashFor: ANY }] }),
  'Drannith Magistrate': full({ static: [{ opponentsCastFromHandOnly: true }] }),
  'Ranger-Captain of Eos': full({ triggers: [{ on: 'etb', may: true, text: 'You may search your library for a creature card with mana value 1 or less, reveal it, put it into your hand, then shuffle.', do: [{ search: { type: 'Creature', mvLe: 1, to: 'hand' } }] }],
    activated: [{ cost: 'sacrifice', text: 'Sacrifice this creature: Your opponents can’t cast noncreature spells this turn.', do: [{ hushNoncreature: true }] }] }),
  'Boromir, Warden of the Tower': full({ triggers: [{ on: 'opponentCastSpell', spell: 'spell', if: { ability: { eventNoManaSpent: true } }, text: 'Whenever an opponent casts a spell, if no mana was spent to cast it, counter that spell.', do: [{ counter: true, to: 'eventSpell' }] }],
    activated: [{ cost: 'sacrifice', text: 'Sacrifice Boromir: Creatures you control gain indestructible until end of turn. The Ring tempts you.', do: [{ grantKeyword: 'indestructible', to: 'all:creature.you' }, { ringTempts: true }] }] }),

  // ---- "that ability triggers an additional time"
  'Veyran, Voice of Duality': full({ triggersAgainFor: { instantSorcery: true }, triggers: magecraft('Whenever you cast or copy an instant or sorcery spell, Veyran gets +1/+1 until end of turn.', [{ pump: [1, 1], to: 'self' }]) }),
  'Delney, Streetwise Lookout': full({ static: [{ blockerCant: 'creature.power3', filter: 'creature.you.powerLe2', why: "can't be blocked by creatures with power 3 or greater (Delney)" }], triggersAgainFor: { powerLe: 2 } }),

  // ---- creatures
  'Sheoldred, Whispering One': full({ triggers: [
    { on: 'yourUpkeep', target: 'card.creature.yourGraveyard', text: 'Return target creature card from your graveyard to the battlefield.', do: [{ reanimate: true }] },
    { on: 'opponentUpkeep', text: 'At the beginning of each opponent’s upkeep, that player sacrifices a creature of their choice.', do: [{ sacrificeEach: { filter: 'creature', n: 1, label: 'creature' }, to: 'activePlayer' }] }] }),
  Mockingbird: full({ clone: { filter: 'creature', mvLeSpent: true, sub: ['Bird'], keywords: [{ word: 'flying' }] } }),
  'Elvish Spirit Guide': full({ activated: [{ cost: 'exile', from: 'hand', text: 'Exile this card from your hand: Add {G}.', do: [{ addMana: '{G}' }] }] }),
  'Ayara, First of Locthwain': full({ triggers: [{ on: 'etb', who: 'creature.you.black.other', orSelf: true, text: 'Each opponent loses 1 life and you gain 1 life.', do: [{ loseLife: 1, to: 'eachOpponent' }, { gainLife: 1 }] }],
    activated: [{ cost: '{T}', sacrificeCost: 'creature.you.black.other', text: '{T}, Sacrifice another black creature: Draw a card.', do: [{ draw: 1 }] }] }),
  'Yawgmoth, Thran Physician': full({ activated: [
    { cost: '', lifeCost: 1, sacrificeCost: 'creature.you.other', target: 'creature', upTo: 1, text: 'Pay 1 life, Sacrifice another creature: Put a -1/-1 counter on up to one target creature and draw a card.', do: [{ addCounter: { n: 1, kind: '-1/-1' }, to: 'target' }, { draw: 1, to: 'you' }] },
    { cost: '{B}{B}', discardCost: true, text: '{B}{B}, Discard a card: Proliferate.', do: [{ proliferate: 1 }] }] }),
  'Brash Taunter': full({ triggers: [{ on: 'dealtDamage', target: 'opponent', text: 'It deals that much damage to target opponent.', do: [{ damage: { forEach: 'eventN', times: 1 } }] }],
    activated: [{ cost: '{2}{R}, {T}', target: 'creature.other', text: '{2}{R}, {T}: This creature fights another target creature.', do: [{ fight: 'self' }] }] }),
  'Ledger Shredder': full({ triggers: [{ on: 'anyoneCastSpell', spell: 'spell', if: { eventNthSpell: 2 }, text: 'Whenever a player casts their second spell each turn, this creature connives.', do: [{ draw: 1 }, { discard: 1, connive: 'self' }] }] }),
  'Loot, Exuberant Explorer': full({ static: [{ extraLands: 1 }], activated: [{ cost: '{4}{G}{G}, {T}', text: '{4}{G}{G}, {T}: Look at the top six cards of your library. You may reveal a creature card with mana value less than or equal to the number of lands you control from among them and put it onto the battlefield. Put the rest on the bottom in a random order.',
    do: [{ dig: { n: 6, kinds: [['Creature']], mvLe: { forEach: 'land.you' }, to: 'battlefield', rest: 'bottom' } }] }] }),
  Cankerbloom: full({ activated: [
    { cost: '{1}, sacrifice', target: 'artifact', text: '{1}, Sacrifice this creature: Destroy target artifact.', do: [{ destroy: true }] },
    { cost: '{1}, sacrifice', target: 'enchantment', text: '{1}, Sacrifice this creature: Destroy target enchantment.', do: [{ destroy: true }] },
    { cost: '{1}, sacrifice', text: '{1}, Sacrifice this creature: Proliferate.', do: [{ proliferate: 1 }] }] }),
  'Kodama of the West Tree': full({ static: [{ grant: ['trample'], filter: 'creature.you.modified' }], triggers: [{ on: 'combatDamagePlayer', who: 'creature.you.modified', orSelf: 'fits', text: 'Search your library for a basic land card, put it onto the battlefield tapped, then shuffle.', do: [{ search: { type: 'Basic Land', to: 'battlefield', tapped: true } }] }] }),
  'Archon of Cruelty': full({ triggers: [cruelty('etb'), cruelty('attacks')] }),
  'The Gitrog Monster': full({ static: [{ extraLands: 1 }], triggers: [
    { on: 'yourUpkeep', text: 'Sacrifice The Gitrog Monster unless you sacrifice a land.', do: [{ landOrMe: true }] },
    { on: 'cardToYourGraveyard', filter: 'card.land', batch: true, text: 'Whenever one or more land cards are put into your graveyard from anywhere, draw a card.', do: [{ draw: 1 }] }] }),
  'Moraug, Fury of Akoum': full({ static: [{ anthem: [{ forEach: 'itsAttacks', times: 1 }, 0], filter: 'creature.you' }], triggers: [{ on: 'landYouControlEnters', if: { mainPhase: true }, text: 'If it’s your main phase, there’s an additional combat phase after this phase. At the beginning of that combat, untap all creatures you control.', do: [{ moraugCombat: true }] }] }),
  'Felothar the Steadfast': full({ static: [{ assignToughness: {} }, { grant: ['ignoredefender'], filter: 'creature.you' }], activated: [{ cost: '{3}, {T}', sacrificeCost: 'creature.you.other', text: '{3}, {T}, Sacrifice another creature: Draw cards equal to the sacrificed creature’s toughness, then discard cards equal to its power.', do: [{ draw: { forEach: 'sacrificed:toughness' } }, { discard: { forEach: 'sacrificed:power' } }] }] }),

  // ---- artifacts and enchantments
  "Lion's Eye Diamond": full({ activated: [{ cost: 'sacrifice', discardHandCost: true, text: 'Discard your hand, Sacrifice this artifact: Add three mana of any one color.', do: [{ addManaCombo: { n: 3, same: true } }] }] }),
  'Hammer of Nazahn': full({ static: [{ anthem: [2, 0], filter: 'creature.equipped' }, { grant: ['indestructible'], filter: 'creature.equipped' }], triggers: [{ on: 'etb', who: 'permanent.you.Equipment', orSelf: true, target: 'creature.you', may: true, text: 'You may attach that Equipment to target creature you control.', do: [{ attachEntered: true }] }] }),
  'Urza, Lord High Artificer': full({ triggers: [{ on: 'etb', text: 'Create a 0/0 colorless Construct artifact creature token with “This token gets +1/+1 for each artifact you control.”', do: [{ createToken: { name: 'Construct', pt: [0, 0], colors: [], types: 'Token Artifact Creature — Construct', keywords: [], text: 'This token gets +1/+1 for each artifact you control.', script: { static: [{ anthem: [{ forEach: 'artifact.you', times: 1 }, { forEach: 'artifact.you', times: 1 }], filter: 'creature.self' }] } } }] }],
    activated: [{ cost: '', tapCost: { filter: 'artifact.you.untapped', n: 1 }, text: 'Tap an untapped artifact you control: Add {U}.', do: [{ addMana: '{U}' }] },
      { cost: '{5}', text: '{5}: Shuffle your library, then exile the top card. Until end of turn, you may play that card without paying its mana cost.', do: [{ shuffleMine: true }, { impulse: 1, free: true }] }] }),
  'The Fire Crystal': full({ static: [{ costLess: 1, color: 'R' }, { grant: ['haste'], filter: 'creature.you' }], activated: [{ cost: '{4}{R}{R}, {T}', target: 'creature.you', text: '{4}{R}{R}, {T}: Create a token that’s a copy of target creature you control. Sacrifice it at the beginning of the next end step.', do: [{ copyToken: 1, to: 'target', sacAtEnd: true }] }] }),
  'Monument to Endurance': full({ triggers: [{ on: 'youDiscardCard', modesOncePerTurn: true, text: 'Whenever you discard a card, choose one that hasn’t been chosen this turn —', modes: [
    { text: 'Draw a card.', do: [{ draw: 1 }] }, { text: 'Create a Treasure token.', do: [{ createToken: { kind: 'Treasure' } }] }, { text: 'Each opponent loses 3 life.', do: [{ loseLife: 3, to: 'eachOpponent' }] }] }] }),
  'Heraldic Banner': full({ chooseColor: true, static: [{ anthem: [1, 0], filter: 'creature.you.sourceColor' }] }),
  'Genji Glove': full({ static: [{ grant: ['double strike'], filter: 'creature.equipped' }], triggers: [{ on: 'attacks', who: 'equipped', if: { firstCombat: true }, text: 'If it’s the first combat phase of the turn, untap equipped creature. After this phase, there is an additional combat phase.', do: [{ tap: false, to: 'eventObject' }, { extraCombat: 1 }] }] }),
  'Sphere of Safety': full({ static: [{ attackTax: { forEach: 'enchantment.you' } }] }),
  Spelunking: full({ static: [{ landsEnterUntapped: true }], triggers: [{ on: 'etb', text: 'Draw a card, then you may put a land card from your hand onto the battlefield. If you put a Cave onto the battlefield this way, you gain 4 life.', do: [{ draw: 1 }, { spelunk: true }] }] }),
  Burgeoning: full({ triggers: [{ on: 'opponentPlaysLand', text: 'You may put a land card from your hand onto the battlefield.', do: [{ putFromHand: { cards: { types: ['land'] } } }] }] }),
  Reconnaissance: full({ activated: [{ cost: '{0}', target: 'creature.you.attacking', text: '{0}: Remove target attacking creature you control from combat and untap it.', do: [{ leaveCombat: { untap: true }, to: 'target' }] }] }),

  // ---- lands
  'Riveteers Overlook': family('Swamp', 'Mountain', 'Forest'),
  'Obscura Storefront': family('Plains', 'Island', 'Swamp'),
  'Brokers Hideout': family('Forest', 'Plains', 'Island'),
  'Cabaretti Courtyard': family('Mountain', 'Forest', 'Plains'),
  'Maestros Theater': family('Island', 'Swamp', 'Mountain'),
  'Castle Garenbrig': full({ entersTapped: { unlessControl: ['Forest'] }, activated: [{ cost: '{2}{G}{G}, {T}', text: '{2}{G}{G}, {T}: Add six {G}. Spend this mana only to cast creature spells or activate abilities of creatures.', do: [{ addMana: '{G}{G}{G}{G}{G}{G}', only: ['Creature', '@Creature'] }] }] }),
  'Forbidden Orchard': full({ triggers: [{ on: 'tappedForMana', target: 'opponent', text: 'Target opponent creates a 1/1 colorless Spirit creature token.', do: [{ createToken: { name: 'Spirit', pt: [1, 1], colors: [], types: 'Token Creature — Spirit', keywords: [], text: '' }, to: 'target' }] }] }),
  'The World Tree': full({ entersTapped: true, static: [{ grantMana: 'any', filter: 'land.you', if: { control: 'land.you', n: 6 } }], activated: [{ cost: '{W}{W}{U}{U}{B}{B}{R}{R}{G}{G}, {T}, sacrifice', text: '{W}{W}{U}{U}{B}{B}{R}{R}{G}{G}, {T}, Sacrifice this land: Search your library for any number of God cards, put them onto the battlefield, then shuffle.', do: [{ search: { type: 'God', n: 99, to: 'battlefield' } }] }] }),
  Fountainport: full({ activated: [
    { cost: '{2}, {T}', sacrificeCost: 'permanent.you.token', text: '{2}, {T}, Sacrifice a token: Draw a card.', do: [{ draw: 1 }] },
    { cost: '{3}, {T}', lifeCost: 1, text: '{3}, {T}, Pay 1 life: Create a 1/1 blue Fish creature token.', do: [{ createToken: { name: 'Fish', pt: [1, 1], colors: ['U'], types: 'Token Creature — Fish', keywords: [], text: '' } }] },
    { cost: '{4}, {T}', text: '{4}, {T}: Create a Treasure token.', do: [{ createToken: { kind: 'Treasure' } }] }] }),
  Vesuva: full({ clone: { filter: 'land', tapped: true } }),
  'Evendo, Waking Haven': full({ entersTapped: true, activated: [{ cost: '{G}, {T}', ...at12, text: '{G}, {T}: Add {G} for each creature you control.', do: [{ addMana: '{G}', times: { forEach: 'creature.you' } }] }] }),
  'Kavaron, Memorial World': full({ entersTapped: true, activated: [{ cost: '{1}{R}, {T}', sacrificeCost: 'land.you', ...at12, text: '{1}{R}, {T}, Sacrifice a land: Create a 2/2 colorless Robot artifact creature token, then creatures you control get +1/+0 and gain haste until end of turn.',
    do: [{ createToken: { name: 'Robot', pt: [2, 2], colors: [], types: 'Token Artifact Creature — Robot', keywords: [], text: '' } }, { pump: [1, 0], to: 'all:creature.you' }, { grantKeyword: 'haste', to: 'all:creature.you' }] }] }),
  'Susur Secundi, Void Altar': full({ entersTapped: true, activated: [{ cost: '{1}{B}, {T}', lifeCost: 2, sacrificeCost: 'creature.you', speed: 'sorcery', ...at12, text: '{1}{B}, {T}, Pay 2 life, Sacrifice a creature: Draw cards equal to the sacrificed creature’s power. Activate only as a sorcery.', do: [{ draw: { forEach: 'sacrificed:power' } }] }] }),
};
