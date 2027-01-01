// The twelfth batch of the most-played Commander cards that still needed a hand-written script (ranked 2,003 to 2,250, 1 Jan 2027).
// `plus`: the drafter reads the rest of the card.
const full = (s) => ({ status: 'full', ...s });
const plus = (s) => ({ plus: true, ...s });
const token = (name, pt, colors, types, keywords = [], text = '') => ({ name, pt, colors, types: `Token ${types}`, keywords, text });
const TREASURE = { createToken: { kind: 'Treasure' } };
const HISTORIC = '(?:Artifact|Legendary|Saga)';
const LEVELER = { target: 'permanent.nonland', upTo: 1, do: [{ destroy: true }, { createToken: { kind: 'Powerstone', tapped: true }, to: 'targetController' }] };

export const WIDEN12_SCRIPTS = {
  // ---- cards, mana and casting ----
  'Psychic Frog': plus({ activated: [{ cost: '', exileGraveCost: { filter: 'card', n: 3, label: 'cards' }, text: 'Exile three cards from your graveyard: This creature gains flying until end of turn.', do: [{ grantKeyword: 'flying', to: 'self' }] }] }),
  'Tempt with Bunnies': full({ spell: [{ text: 'Draw a card and create a 1/1 white Rabbit creature token. Then each opponent may draw a card and create a 1/1 white Rabbit creature token. For each opponent who does, you draw a card and you create a 1/1 white Rabbit creature token.', do: [{ temptBunnies: token('Rabbit', [1, 1], ['W'], 'Creature — Rabbit') }] }] }),
  'Crystal Skull, Isu Spyglass': plus({ static: [{ castFromTop: { type: HISTORIC } }, { playLandsFrom: 'libraryTop', landType: HISTORIC }] }),
  'Will of the Jeskai': full({ commanderBoth: true, modes: [
    { text: 'Each player may discard their hand and draw five cards', do: [{ mayWheel: 5 }] },
    { text: 'Each instant and sorcery card in your graveyard gains flashback until end of turn. The flashback cost is equal to its mana cost', do: [{ flashbackAll: true }] },
  ] }),
  'The Queen of Dale': full({ triggers: [{ on: 'opponentFirstNoncreature', text: 'Whenever an opponent casts their first noncreature spell each turn, you recruit.', do: [{ recruit: token('Human Soldier', [1, 1], ['W'], 'Creature — Human Soldier') }] }] }),
  Intuition: full({ spell: [{ target: 'opponent', text: 'Search your library for three cards and reveal them. Target opponent chooses one. Put that card into your hand and the rest into your graveyard. Then shuffle.', do: [{ intuition: 3 }] }] }),
  'Stormfist Crusader': full({ triggers: [{ on: 'yourUpkeep', text: 'At the beginning of your upkeep, each player draws a card and loses 1 life.', do: [{ draw: 1, to: 'eachPlayer' }, { loseLife: 1, to: 'eachPlayer' }] }] }),
  'Horn of Greed': full({ triggers: [{ on: 'playerPlaysLand', text: 'Whenever a player plays a land, that player draws a card.', do: [{ draw: 1, to: 'eventPlayer' }] }] }),
  'Kwain, Itinerant Meddler': full({ activated: [{ cost: '{T}', text: '{T}: Each player may draw a card, then each player who drew a card this way gains 1 life.', do: [{ kwain: true }] }] }),
  'Bone Miser': full({ triggers: [
    { on: 'youDiscardCard', if: { eventCardIs: 'Creature' }, text: 'Whenever you discard a creature card, create a 2/2 black Zombie creature token.', do: [{ createToken: token('Zombie', [2, 2], ['B'], 'Creature — Zombie') }] },
    { on: 'youDiscardCard', if: { eventCardIs: 'Land' }, text: 'Whenever you discard a land card, add {B}{B}.', do: [{ addMana: '{B}{B}' }] },
    { on: 'youDiscardCard', if: { ability: { not: { eventCardIs: 'Creature|Land' } } }, text: 'Whenever you discard a noncreature, nonland card, draw a card.', do: [{ draw: 1 }] },
  ] }),
  'Agent of Treachery': plus({ triggers: [{ on: 'yourEndStep', if: { control: 'permanent.you.notOwned', n: 3 }, text: 'At the beginning of your end step, if you control three or more permanents you don’t own, draw three cards.', do: [{ draw: 3 }] }] }),
  'Birthing Pod': full({ activated: [{ cost: '{1}{G/P}, {T}', sacrificeCost: 'creature.you', speed: 'sorcery', text: '{1}{G/P}, {T}, Sacrifice a creature: Search your library for a creature card with mana value equal to 1 plus the sacrificed creature’s mana value, put that card onto the battlefield, then shuffle. Activate only as a sorcery.', do: [{ searchSacrificedMvPlus: 1 }] }] }),
  'Kederekt Parasite': full({ triggers: [{ on: 'opponentDraws', if: { control: 'permanent.you.red' }, may: true, text: 'Whenever an opponent draws a card, if you control a red permanent, you may have this creature deal 1 damage to that player.', do: [{ damage: 1, to: 'eventPlayer' }] }] }),
  'Niv-Mizzet, Visionary': plus({ triggers: [{ on: 'yourNoncombatHits', text: 'Whenever a source you control deals noncombat damage to an opponent, you draw that many cards.', do: [{ draw: { forEach: 'eventN' } }] }] }),
  'Tandem Lookout': full({
    triggers: [{ on: 'etb', who: 'creature.you', orSelf: true, if: { ability: { unpaired: true } }, text: 'Soulbond: you may pair this creature with another unpaired creature when either enters.', do: [{ soulbond: true }] }],
    static: [{ filter: 'creature.you.soulPair', selfToo: true, grantTriggers: [{ on: 'selfHitsPlayer', opponent: true, text: 'Whenever this creature deals damage to an opponent, draw a card.', do: [{ draw: 1 }] }] }],
  }),
  'Monstrous Vortex': full({ triggers: [{ on: 'youCastSpell', spell: 'spell.Creature.power5', text: 'Whenever you cast a creature spell with power 5 or greater, discover X, where X is that spell’s mana value.', do: [{ discover: { forEach: 'eventMv' } }] }] }),
  Dracogenesis: full({ static: [{ castFree: 'Dragon' }] }),
  'Semblance Anvil': full({ triggers: [{ on: 'etb', text: 'Imprint — When this artifact enters, you may exile a nonland card from your hand.', do: [{ imprintTypes: true }] }], static: [{ costLess: 2, anySpell: true, sharesImprinted: true }] }),
  "Urza's Workshop": full({}),

  // ---- graveyards and libraries ----
  'Perpetual Timepiece': plus({ activated: [{ cost: '{2}, exile', target: 'card.yourGraveyard', upTo: 99, text: '{2}, Exile this artifact: Shuffle any number of target cards from your graveyard into your library.', do: [{ shuffleTargetsIn: true }] }] }),
  'Singularity Rupture': full({ spell: [{ target: 'player', upTo: 99, text: 'Destroy all creatures, then any number of target players each mill half their library, rounded down.', do: [{ destroyAll: 'Creature' }, { millHalfDown: true }] }] }),
  Overture: full({ spell: [{ target: 'opponent', text: 'Target opponent mills half their library, rounded down.', do: [{ millHalfDown: true }] }] }),
  'Fractured Sanity': full({ spell: [{ text: 'Each opponent mills fourteen cards.', do: [{ mill: 14, to: 'eachOpponent' }] }], cycled: { text: 'When you cycle this card, each opponent mills four cards.', do: [{ mill: 4, to: 'eachOpponent' }] } }),
  'Bruvac the Grandiloquent': full({ static: [{ opponentsMillTwice: true }] }),
  'Rise of the Witch-king': full({ spell: [{ text: 'Each player sacrifices a creature of their choice. If you sacrificed a creature this way, you may return another permanent card from your graveyard to the battlefield.', do: [{ sacrificeEach: { filter: 'creature', n: 1, label: 'creature' }, to: 'eachPlayer' }, { witchKingReturn: true }] }] }),
  'Bloodline Bidding': full({ spell: [{ text: 'Choose a creature type. Return all creature cards of the chosen type from your graveyard to the battlefield.', do: [{ kinReturn: true }] }] }),
  'The Eldest Reborn': plus({ triggers: [{ on: 'chapter', chapter: 3, target: 'card.creature or card.Planeswalker', text: 'III — Put target creature or planeswalker card from a graveyard onto the battlefield under your control.', do: [{ reanimate: true }] }] }),
  'Liesa, Forgotten Archangel': full({ static: [{ oppCreaturesExiled: true }], triggers: [{ on: 'dies', who: 'creature.you.other.nontoken', text: 'Whenever another nontoken creature you control dies, return that card to its owner’s hand at the beginning of the next end step.', do: [{ returnAtEndStep: 'hand' }] }] }),
  'Ruthless Technomancer': full({
    triggers: [{ on: 'etb', text: 'When this creature enters, you may sacrifice another creature you control. If you do, create a number of Treasure tokens equal to that creature’s power.', do: [{ sacrificeEach: { filter: 'creature.other', n: 1, label: 'creature' }, to: 'you', mark: 'sacrificed' }, { createToken: { kind: 'Treasure', n: { forEach: 'sacrificedPower', times: 1 } }, ifMarked: 'sacrificed' }] }],
    activated: [{ cost: '{2}{B}', sacrificeXCost: 'artifact.you', minX: 1, target: 'card.creature.yourGraveyard', xPower: true, text: '{2}{B}, Sacrifice X artifacts: Return target creature card with power X or less from your graveyard to the battlefield. X can’t be 0.', do: [{ reanimate: true }] }],
  }),
  'Masked Vandal': full({ triggers: [{ on: 'etb', target: 'artifact|enchantment.notYou', text: 'When this creature enters, you may exile a creature card from your graveyard. If you do, exile target artifact or enchantment an opponent controls.', do: [{ exileYardCreature: true, mark: 'exiled' }, { exile: true, ifMarked: 'exiled' }] }] }),
  'Qarsi Revenant': full({ activated: [{ cost: '{2}{B}, exile', from: 'graveyard', speed: 'sorcery', target: 'creature', text: 'Renew — {2}{B}, Exile this card from your graveyard: Put a flying counter, a deathtouch counter, and a lifelink counter on target creature. Activate only as a sorcery.', do: ['flying', 'deathtouch', 'lifelink'].map((kind) => ({ addCounter: { kind, n: 1 }, to: 'target' })) }] }),

  // ---- removal, control and turns ----
  'Insidious Fungus': full({ activated: [
    { cost: '{2}, sacrifice', target: 'artifact', text: '{2}, Sacrifice this creature: Destroy target artifact.', do: [{ destroy: true }] },
    { cost: '{2}, sacrifice', target: 'enchantment', text: '{2}, Sacrifice this creature: Destroy target enchantment.', do: [{ destroy: true }] },
    { cost: '{2}, sacrifice', text: '{2}, Sacrifice this creature: Draw a card. Then you may put a land card from your hand onto the battlefield tapped.', do: [{ draw: 1 }, { putFromHand: { cards: { types: ['land'] }, tapped: true } }] },
  ] }),
  'Time Warp': full({ spell: [{ target: 'player', text: 'Target player takes an extra turn after this one.', do: [{ extraTurn: true, to: 'target' }] }] }),
  'Flicker of Fate': full({ spell: [{ target: 'creature|enchantment', text: 'Exile target creature or enchantment, then return it to the battlefield under its owner’s control.', do: [{ blinkOwner: true }] }] }),
  'Wild Magic Surge': full({ spell: [{ target: 'permanent.notYou', text: 'Destroy target permanent an opponent controls. Its controller reveals cards from the top of their library until they reveal a permanent card that shares a card type with that permanent. They put that card onto the battlefield and the rest on the bottom of their library in a random order.', do: [{ wildSurge: true }] }] }),
  'Cityscape Leveler': full({ triggers: [
    { on: 'castSelf', ...LEVELER, text: 'When you cast this spell, destroy up to one target nonland permanent. Its controller creates a tapped Powerstone token.' },
    { on: 'attacks', ...LEVELER, text: 'Whenever this creature attacks, destroy up to one target nonland permanent. Its controller creates a tapped Powerstone token.' },
  ] }),
  'Hagra Mauling': full({ costLessIf: { n: 1, if: { ability: { foeWithoutBasics: true } } }, spell: [{ target: 'creature', text: 'Destroy target creature.', do: [{ destroy: true }] }] }),

  // ---- creatures, tokens and combat ----
  'Magda, the Hoardmaster': plus({ triggers: [{ on: 'youCommitCrime', oncePerTurn: true, text: 'Whenever you commit a crime, create a tapped Treasure token. This ability triggers only once each turn.', do: [{ createToken: { kind: 'Treasure', tapped: true } }] }] }),
  'Generous Plunderer': full({ triggers: [
    { on: 'yourUpkeep', text: 'At the beginning of your upkeep, you may create a Treasure token. When you do, target opponent creates a tapped Treasure token.', do: [{ mayDo: 'create a Treasure token', mark: 'made' }, { ...TREASURE, ifMarked: 'made' }, { reflex: { target: 'opponent', text: 'Target opponent creates a tapped Treasure token.', do: [{ createToken: { kind: 'Treasure', tapped: true }, to: 'target' }] }, ifMarked: 'made' }] },
    { on: 'attacks', text: 'Whenever this creature attacks, it deals damage to defending player equal to the number of artifacts they control.', do: [{ damage: { forEach: 'widen12:defenderArtifacts' }, to: 'defendingPlayer' }] },
  ] }),
  'The Cabbage Merchant': plus({
    triggers: [{ on: 'creatureDamagesYou', combat: true, text: 'Whenever a creature deals combat damage to you, sacrifice a Food token.', do: [{ sacrificeEach: { filter: 'permanent.Food.token', n: 1, label: 'Food token' }, to: 'you' }] }],
    activated: [{ cost: '', tapCost: { filter: 'permanent.you.Food.untapped', n: 2 }, text: 'Tap two untapped Foods you control: Add one mana of any color.', do: [{ addManaCombo: { n: 1 } }] }],
  }),
  'Summon: Knights of Round': full({ entersWith: { lore: 1 }, saga: { last: 5 }, triggers: [
    ...[1, 2, 3, 4].map((chapter) => ({ on: 'chapter', chapter, text: `${['I', 'II', 'III', 'IV'][chapter - 1]} — Create three 2/2 white Knight creature tokens.`, do: [{ createToken: { ...token('Knight', [2, 2], ['W'], 'Creature — Knight'), n: 3 } }] })),
    { on: 'chapter', chapter: 5, text: 'V — Ultimate End — Other creatures you control get +2/+2 until end of turn. Put an indestructible counter on each of them.', do: [{ pump: [2, 2], to: 'all:creature.you.other' }, { addCounter: { kind: 'indestructible', n: 1 }, to: 'all:creature.you.other' }] },
  ] }),
  "Wizard's Staff": plus({ triggersAgainFor: { attached: true } }),
  'Airbender Ascension': plus({ triggers: [{ on: 'yourEndStep', if: { selfCounters: { kind: 'quest', n: 4 } }, target: 'creature.you', upTo: 1, text: 'At the beginning of your end step, if this enchantment has four or more quest counters on it, exile up to one target creature you control, then return it to the battlefield under its owner’s control.', do: [{ blinkOwner: true }] }] }),
  'Super State': plus({ triggers: [{ on: 'combatDamagePlayer', who: 'enchanted', text: 'Whenever enchanted creature deals combat damage to an opponent, it deals that much damage to each other opponent.', do: [{ hitOthersToo: { forEach: 'eventN' } }] }] }),
  'There and Back Again': plus({ triggers: [
    { on: 'chapter', chapter: 1, target: 'creature', upTo: 1, text: 'I — Up to one target creature can’t block for as long as you control this Saga. The Ring tempts you.', do: [{ cantBlockWhileHere: true }, { ringTempts: true }] },
    { on: 'chapter', chapter: 3, text: 'III — Create Smaug, a legendary 6/6 red Dragon creature token with flying, haste, and “When Smaug dies, create fourteen Treasure tokens.”', do: [{ createToken: { ...token('Smaug', [6, 6], ['R'], 'Legendary Creature — Dragon', ['flying', 'haste'], 'Flying, haste\nWhen Smaug dies, create fourteen Treasure tokens.'), script: { triggers: [{ on: 'dies', text: 'When Smaug dies, create fourteen Treasure tokens.', do: [{ createToken: { kind: 'Treasure', n: 14 } }] }] } } }] },
  ] }),
  'Halana and Alena, Partners': full({ triggers: [{ on: 'yourCombat', target: 'creature.you.other', text: 'At the beginning of combat on your turn, put X +1/+1 counters on another target creature you control, where X is Halana and Alena’s power. That creature gains haste until end of turn.', do: [{ addCounter: { forEach: 'selfPower' }, to: 'target' }, { grantKeyword: 'haste', to: 'target' }] }] }),
  'Frenzied Baloth': plus({ static: [{ combatUnpreventable: true }] }),
  Electroduplicate: full({ spell: [{ target: 'creature.you', text: 'Create a token that’s a copy of target creature you control, except it has haste and “At the beginning of the end step, sacrifice this token.”', do: [{ copyToken: 1, to: 'target', haste: true, sacAtEnd: true }] }] }),
  'Thunderfoot Baloth': full({ static: [
    { anthem: [2, 2], filter: 'creature.self', if: { control: 'permanent.you.commander' } },
    { anthem: [2, 2], filter: 'creature.you.other', if: { control: 'permanent.you.commander' } },
    { grant: ['trample'], filter: 'creature.you.other', if: { control: 'permanent.you.commander' } },
  ] }),
  'PuPu UFO': plus({ activated: [{ cost: '{3}', text: '{3}: Until end of turn, this creature’s base power becomes equal to the number of Towns you control.', do: [{ basePowerIs: { forEach: 'permanent.you.Town' } }] }] }),
  'Ruby, Daring Tracker': full({ triggers: [{ on: 'attacks', if: { control: 'creature.you.power4' }, text: 'Whenever Ruby attacks while you control a creature with power 4 or greater, Ruby gets +2/+2 until end of turn.', do: [{ pump: [2, 2], to: 'self' }] }] }),
  'Brudiclad, Telchor Engineer': plus({ triggers: [{ on: 'yourCombat', text: 'At the beginning of combat on your turn, create a 2/1 blue Phyrexian Myr artifact creature token. Then you may choose a token you control. If you do, each other token you control becomes a copy of that token.', do: [{ brudiclad: token('Phyrexian Myr', [2, 1], ['U'], 'Artifact Creature — Phyrexian Myr') }] }] }),
  'Summon: Primal Odin': plus({ triggers: [{ on: 'chapter', chapter: 2, text: 'II — Zantetsuken — This creature gains “Whenever this creature deals combat damage to a player, that player loses the game.”', do: [{ selfGains: [{ on: 'combatDamagePlayer', text: 'Whenever this creature deals combat damage to a player, that player loses the game.', do: [{ loseGame: true, to: 'eventPlayer' }] }] }] }] }),
  'Koma, World-Eater': plus({ triggers: [{ on: 'combatDamagePlayer', text: 'Whenever Koma deals combat damage to a player, create four 3/3 blue Serpent creature tokens named Koma’s Coil.', do: [{ createToken: { ...token('Koma’s Coil', [3, 3], ['U'], 'Creature — Serpent'), n: 4 } }] }] }),
  'Weaver of Harmony': plus({ activated: [{ cost: '{G}, {T}', target: 'spell.ability.you.fromEnchantment', text: '{G}, {T}: Copy target activated or triggered ability you control from an enchantment source. You may choose new targets for the copy.', do: [{ copyTargetAbility: true }] }] }),
  'Kitsa, Otterball Elite': plus({ activated: [{ cost: '{2}, {T}', target: 'spell.instantOrSorcery.you', if: { ability: { selfIs: 'power3' } }, text: '{2}, {T}: Copy target instant or sorcery spell you control. You may choose new targets for the copy. Activate only if Kitsa’s power is 3 or greater.', do: [{ copyTargetSpell: true }] }] }),
  'Ancient Gold Dragon': full({ triggers: [{ on: 'combatDamagePlayer', text: 'Whenever this creature deals combat damage to a player, roll a d20. You create a number of 1/1 blue Faerie Dragon creature tokens with flying equal to the result.', do: [{ rollDie: 20 }, { createToken: { ...token('Faerie Dragon', [1, 1], ['U'], 'Creature — Faerie Dragon', ['flying'], 'Flying'), n: { forEach: 'lastRoll', times: 1 } } }] }] }),
  'Lightning, Army of One': full({ triggers: [{ on: 'combatDamagePlayer', text: 'Stagger — Whenever Lightning deals combat damage to a player, until your next turn, if a source would deal damage to that player or a permanent that player controls, it deals double that damage instead.', do: [{ stagger: true }] }] }),
  'Mina and Denn, Wildborn': plus({ activated: [{ cost: '{R}{G}', sacrificeCost: 'land.you', bounceCost: true, target: 'creature', text: '{R}{G}, Return a land you control to its owner’s hand: Target creature gains trample until end of turn.', do: [{ grantKeyword: 'trample', to: 'target' }] }] }),
};
