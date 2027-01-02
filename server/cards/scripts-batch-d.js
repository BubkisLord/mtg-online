// The most-played Commander cards ranked 2,656 to 2,834 (2 Jan 2027, batch D; E and F were made side by side with it): what each does,
// for the engine. What they need beyond the usual effects is in game/effects-batch-d.js. `plus`: the drafter reads the rest of the card.
const full = (s) => ({ status: 'full', ...s });
const plus = (s) => ({ plus: true, ...s });
const token = (name, pt, colors, types, keywords = [], text = '') => ({ name, pt, colors, types: `Token ${types}`, keywords, text });
const X = { forEach: 'X' }, N = { forEach: 'eventN' };
const GETS_X = (did) => `${did} damage equal to that spell’s mana value`;
const entersOrAttacks = (text, does) => ['etb', 'attacks'].map((on) => ({ on, text, do: does }));
const PARADIGM = { paradigm: true };

export const BATCH_D_SCRIPTS = {
  // ---- creatures ----
  'Kogla and Yidaro': plus({ activated: [{ cost: '{2}{R}{G}, discard', from: 'hand', target: 'artifact|enchantment', upTo: 1, text: '{2}{R}{G}, Discard this card: Destroy up to one target artifact or enchantment. Shuffle this card into your library from your graveyard, then draw a card.', do: [{ destroy: true }, { fx: 'shuffleMeIn' }, { draw: 1, to: 'you' }] }] }),
  'Venat, Heart of Hydaelyn': full({
    triggers: [{ on: 'youCastSpell', spell: 'spell.legendary', oncePerTurn: true, text: 'Whenever you cast a legendary spell, draw a card. This ability triggers only once each turn.', do: [{ draw: 1 }] }],
    activated: [{ cost: '{7}, {T}', speed: 'sorcery', target: 'permanent.nonland', text: 'Hero’s Sundering — {7}, {T}: Exile target nonland permanent. Transform Venat. Activate only as a sorcery.', do: [{ exile: true }, { transformSelf: true }] }],
  }),
  'Hydaelyn, the Mothercrystal': full({ triggers: [{ on: 'yourCombat', target: 'creature.you.other', text: 'Blessing of Light — At the beginning of combat on your turn, put a +1/+1 counter on another target creature you control. Until your next turn, it gains indestructible. If that creature is legendary, draw a card.', do: [{ addCounter: 1 }, { untilYourTurn: { keyword: 'indestructible' } }, { draw: 1, to: 'you', onlyIf: { targetIs: 'creature.legendary' } }] }] }),
  'Aclazotz, Deepest Betrayal': full({ triggers: [
    { on: 'attacks', text: 'Whenever Aclazotz attacks, each opponent discards a card. For each opponent who can’t, you draw a card.', do: [{ fx: 'betrayalDiscard' }] },
    { on: 'opponentDiscardsCard', cardType: 'Land', text: 'Whenever an opponent discards a land card, create a 1/1 black Bat creature token with flying.', do: [{ createToken: token('Bat', [1, 1], ['B'], 'Creature — Bat', ['flying'], 'Flying') }] },
    { on: 'dies', text: 'When Aclazotz dies, return it to the battlefield tapped and transformed under its owner’s control.', do: [{ returnDiedTransformed: true, tapped: true }] },
  ] }),
  'Temple of the Dead': full({ activated: [{ cost: '{2}{B}, {T}', speed: 'sorcery', activeIf: { fx: 'someoneLowHand', arg: 1 }, activeIfText: 'no player has one or fewer cards in hand', text: '{2}{B}, {T}: Transform this land. Activate only if a player has one or fewer cards in hand and only as a sorcery.', do: [{ transformSelf: true }] }] }),
  "Angrath's Marauders": full({ static: [{ timesDamage: { n: 2 } }] }),
  Cryptothrall: full({ static: [{ grant: ['hexproof'], filter: 'creature.you.other.Artifact' }] }),
  'Emiel the Blessed': plus({ triggers: [{ on: 'etb', who: 'creature.you.other', text: 'Whenever another creature you control enters, you may pay {G/W}. If you do, put a +1/+1 counter on it. If it’s a Unicorn, put two +1/+1 counters on it instead.', do: [{ mayPay: '{G/W}', mark: 'paid' }, { fx: 'unicornCounters', ifMarked: 'paid' }] }] }),
  'The Lord of Pain': plus({ triggers: [{ on: 'anyoneCastSpell', spell: 'spell', if: { eventNthSpell: 1 }, target: 'player.notEventPlayer', text: `Whenever a player casts their first spell each turn, choose another target player. ${GETS_X('The Lord of Pain deals')} to the chosen player.`, do: [{ fx: 'spellMvDamage' }] }] }),
  Bloodthirster: plus({ attacksEachPlayerOnce: true }),
  'Ultima, Origin of Oblivion': full({ static: [{ colorlessExtra: 'land' }], triggers: [{ on: 'attacks', target: 'land', text: 'Whenever Ultima attacks, put a blight counter on target land. For as long as that land has a blight counter on it, it loses all land types and abilities and has “{T}: Add {C}.”', do: [{ fx: 'blightLand' }] }] }),
  "Chandra's Incinerator": full({ costLess: { forEach: 'loaded:noncombatBurn' }, triggers: [{ on: 'yourNoncombatHits', target: 'creature|planeswalker.fxOfEventPlayer', text: 'Whenever a source you control deals noncombat damage to an opponent, this creature deals that much damage to target creature or planeswalker that player controls.', do: [{ damage: N }] }] }),
  'The Jolly Balloon Man': full({ activated: [{ cost: '{1}, {T}', speed: 'sorcery', target: 'creature.you.other', text: '{1}, {T}: Create a token that’s a copy of another target creature you control, except it’s a 1/1 red Balloon creature in addition to its other colors and types and it has flying and haste. Sacrifice it at the beginning of the next end step. Activate only as a sorcery.', do: [{ fx: 'balloon' }] }] }),
  'Iron Spider, Stark Upgrade': full({ activated: [
    { cost: '{T}', text: '{T}: Put a +1/+1 counter on each artifact creature and/or Vehicle you control.', do: [{ addCounter: 1, to: 'all:creature.you.Artifact or permanent.you.Vehicle' }] },
    { cost: '{2}', countersAmong: { filter: 'artifact.you', kind: '+1/+1', n: 2, label: 'artifacts you control (+1/+1 counters)' }, text: '{2}, Remove two +1/+1 counters from among artifacts you control: Draw a card.', do: [{ draw: 1 }] },
  ] }),
  'Danny Pink': full({ static: [{ filter: 'creature.you', selfToo: true, grantTriggers: [{ on: 'ev:countersPut', ok: 'myFirstCounters', text: 'Whenever one or more counters are put on this creature for the first time each turn, draw a card.', do: [{ draw: 1 }] }] }] }),
  'Belladonna Took': full({ triggers: [{ on: 'etb', who: 'permanent.you.token', text: 'Whenever a token you control enters, you gain 1 life if this is the first time this ability has resolved this turn. If it’s the second time, draw a card. If it’s the third time, put a +1/+1 counter on each creature you control.', do: [{ fx: 'belladonna' }] }] }),
  'Mirri, Weatherlight Duelist': full({ static: [{ attackersMax: 1, if: { fx: 'meTapped' } }], triggers: [{ on: 'attacks', text: 'Whenever Mirri attacks, each opponent can’t block with more than one creature this combat.', do: [{ fx: 'duel' }] }] }),
  'Rakdos, Lord of Riots': full({ castOnlyIf: { if: 'opponentLostLife', text: 'once an opponent has lost life this turn' }, static: [{ costLess: { forEach: 'widen6:oppsLost' }, spells: 'Creature' }] }),
  'Questing Beast': plus({ static: [{ combatSure: 'creature.you' }], triggers: [{ on: 'combatDamagePlayer', if: { fx: 'foeWasHit' }, target: 'planeswalker.fxOfEventPlayer', text: 'Whenever Questing Beast deals combat damage to an opponent, it deals that much damage to target planeswalker that player controls.', do: [{ damage: N }] }] }),
  'Kefka, Court Mage': full({
    triggers: entersOrAttacks('Whenever Kefka enters or attacks, each player discards a card. Then you draw a card for each card type among cards discarded this way.', [{ fx: 'courtMage' }]),
    activated: [{ cost: '{8}', speed: 'sorcery', text: '{8}: Each opponent sacrifices a permanent of their choice. Transform Kefka. Activate only as a sorcery.', do: [{ sacrificeEach: { filter: 'permanent', n: 1, label: 'permanent' }, to: 'eachOpponent' }, { transformSelf: true }] }],
  }),
  'Kefka, Ruler of Ruin': full({ triggers: [{ on: 'opponentLosesLife', if: { yourTurn: true }, text: 'Whenever an opponent loses life during your turn, you draw that many cards.', do: [{ draw: N, to: 'you' }] }] }),
  'Ancient Bronze Dragon': full({ triggers: [{ on: 'combatDamagePlayer', text: 'Whenever this creature deals combat damage to a player, roll a d20. When you do, put X +1/+1 counters on each of up to two target creatures, where X is the result.', do: [{ rollDie: 20 }, { fx: 'bronze' }] }] }),
  'Jumbo Cactuar': full({ triggers: [{ on: 'attacks', text: '10,000 Needles — Whenever this creature attacks, it gets +9999/+0 until end of turn.', do: [{ pump: [9999, 0], to: 'self' }] }] }),
  'Zenith Chronicler': full({ triggers: [{ on: 'ev:cast', ok: 'firstMulticolored', text: 'Whenever a player casts their first multicolored spell each turn, each other player draws a card.', do: [{ fx: 'othersDraw' }] }] }),
  'Anzrag, the Quake-Mole': plus({ activated: [{ cost: '{3}{R}{R}{G}{G}', text: '{3}{R}{R}{G}{G}: Anzrag must be blocked each combat this turn if able.', do: [{ combatRule: 'mustBeBlocked', to: 'self' }] }] }),
  'Gandalf the White': full({ static: [{ flashFor: 'Legendary' }, { flashFor: 'Artifact' }], triggersAgainFor: { legendOrArtifactMoves: true } }),
  'Gilded Drake': full({ triggers: [{ on: 'etb', target: 'creature.notYou', upTo: 1, stillResolves: true, text: 'When this creature enters, exchange control of this creature and up to one target creature an opponent controls. If you don’t or can’t make an exchange, sacrifice this creature. This ability still resolves if its target becomes illegal.', do: [{ fx: 'drakeSwap', to: 'self' }] }] }),
  'Cyberman Patrol': full({ static: [{ grant: ['afflict 3'], filter: 'creature.you.Artifact' }] }),
  'Rampaging Ferocidon': plus({ triggers: [{ on: 'etb', who: 'creature.other', text: 'Whenever another creature enters, this creature deals 1 damage to that creature’s controller.', do: [{ damage: 1, to: 'eventController' }] }] }),
  Nalfeshnee: full({ triggers: [{ on: 'youCastFromExile', text: 'Whenever you cast a spell from exile, copy it. You may choose new targets for the copy. If it’s a permanent spell, the copy gains haste and “At the beginning of the end step, sacrifice this permanent.”', do: [{ fx: 'exileEcho' }] }] }),
  'Kaervek the Merciless': full({ triggers: [{ on: 'opponentCastSpell', spell: 'spell', target: 'any', text: `Whenever an opponent casts a spell, ${GETS_X('Kaervek deals')} to any target.`, do: [{ fx: 'spellMvDamage' }] }] }),
  'Murkfiend Liege': plus({ static: [{ untapOthersSteps: 'creature.you.colorsGU' }] }),
  'Fynn, the Fangbearer': full({ triggers: [{ on: 'combatDamagePlayer', who: 'creature.deathtouch.you', orSelf: 'fits', text: 'Whenever a creature you control with deathtouch deals combat damage to a player, that player gets two poison counters.', do: [{ addPoison: 2, to: 'eventPlayer' }] }] }),
  'Camellia, the Seedmiser': plus({
    triggers: [{ on: 'youSacrifice', filter: 'permanent.Food', batch: true, text: 'Whenever you sacrifice one or more Foods, create a 1/1 green Squirrel creature token.', do: [{ createToken: token('Squirrel', [1, 1], ['G'], 'Creature — Squirrel') }] }],
    activated: [['exile three cards from your graveyard', { exileGraveCost: { filter: 'card', n: 3, label: 'cards' } }], ['sacrifice a Food', { sacrificeCost: 'permanent.you.Food' }]].map(([how, cost]) => ({ cost: '{2}', ...cost, text: `{2}, Forage (${how}): Put a +1/+1 counter on each other Squirrel you control.`, do: [{ addCounter: 1, to: 'all:creature.you.other.Squirrel' }] })),
  }),
  "Caesar, Legion's Emperor": full({ triggers: [{ on: 'youAttack', text: 'Whenever you attack, you may sacrifice another creature. When you do, choose two.', do: [{ fx: 'caesar' }] }] }),
  'Ethersworn Canonist': full({ static: [{ oneNonartifact: true }] }),
  'Baylen, the Haymaker': full({ activated: [
    [2, 'Tap two untapped tokens you control: Add one mana of any color.', [{ addManaCombo: { n: 1 } }]],
    [3, 'Tap three untapped tokens you control: Draw a card.', [{ draw: 1 }]],
    [4, 'Tap four untapped tokens you control: Put three +1/+1 counters on Baylen. It gains trample until end of turn.', [{ addCounter: 3, to: 'self' }, { grantKeyword: 'trample', to: 'self' }]],
  ].map(([n, text, does]) => ({ cost: '', tapCost: { filter: 'permanent.you.token.untapped', n }, text, do: does })) }),
  'Thousand-Faced Shadow': full({ triggers: [{ on: 'etb', if: { fx: 'attackingFromHand' }, target: 'creature.attacking.other', text: 'When this creature enters from your hand, if it’s attacking, create a token that’s a copy of another target attacking creature. The token enters tapped and attacking.', do: [{ copyToken: 1, to: 'target', tappedAttacking: true }] }] }),
  'Blood Seeker': full({ triggers: [{ on: 'etb', who: 'creature.notYou', may: true, text: 'Whenever a creature an opponent controls enters, you may have that player lose 1 life.', do: [{ loseLife: 1, to: 'eventController' }] }] }),
  'Genesis Hydra': plus({ triggers: [{ on: 'castSelf', text: 'When you cast this spell, reveal the top X cards of your library. You may put a nonland permanent card with mana value X or less from among them onto the battlefield. Then shuffle the rest into your library.', do: [{ fx: 'genesisHydra' }] }] }),
  'Master of Dark Rites': full({ activated: [{ cost: '{T}', sacrificeCost: 'creature.you.other', text: '{T}, Sacrifice another creature: Add {B}{B}{B}. Spend this mana only to cast Vampire, Cleric, and/or Demon spells.', do: [{ addMana: '{B}{B}{B}', only: ['Vampire', 'Cleric', 'Demon'] }] }] }),
  'Fog Bank': full({ preventCombatToSelf: true, noCombatDamage: true }),

  // ---- artifacts ----
  'Beamtown Beatstick': plus({ triggers: [{ on: 'ev:creatureHits', ok: 'hostHitPlayerOrBattle', text: 'Whenever equipped creature deals combat damage to a player or battle, create a Treasure token.', do: [{ createToken: { kind: 'Treasure' } }] }] }),
  "Urza's Bauble": full({ activated: [{ cost: '{T}, sacrifice', target: 'player', text: '{T}, Sacrifice this artifact: Look at a card at random in target player’s hand. You draw a card at the beginning of the next turn’s upkeep.', do: [{ fx: 'bauble' }, { delayed: { step: 'upkeep', nextTurn: true, do: [{ draw: 1 }] }, to: 'you' }] }] }),
  'Gauntlet of Power': plus({ static: [{ anthem: [1, 1], filter: 'creature.sourceColor' }, { landManaExtra: 'chosenOnly', landType: 'basic', allPlayers: true }] }),
  'Folio of Fancies': plus({ static: [{ noMaxHandSize: 'everyone' }], activated: [{ cost: '{2}{U}, {T}', text: '{2}{U}, {T}: Each opponent mills cards equal to the number of cards in their hand.', do: [{ fx: 'millTheirHands' }] }] }),
  "Heroes' Podium": plus({ activated: [{ cost: '{X}, {T}', text: '{X}, {T}: Look at the top X cards of your library. You may reveal a legendary creature card from among them and put it into your hand. Put the rest on the bottom of your library in a random order.', do: [{ dig: { n: X, kinds: [['Legendary', 'Creature']], to: 'hand', rest: 'bottom' } }] }] }),
  'Sundial of the Infinite': full({ activated: [{ cost: '{1}, {T}', activeIf: { yourTurn: true }, activeIfText: 'only during your turn', text: '{1}, {T}: End the turn. Activate only during your turn.', do: [{ fx: 'timeStop' }] }] }),
  'Cosmos Elixir': full({ triggers: [{ on: 'yourEndStep', text: 'At the beginning of your end step, draw a card if your life total is greater than your starting life total. Otherwise, you gain 2 life.', do: [{ fx: 'elixir' }] }] }),

  // ---- enchantments ----
  'Fated Firepower': plus({ static: [{ foesPlusCounters: 'fire' }] }),
  'Roiling Vortex': full({
    triggers: [
      { on: 'eachUpkeep', text: 'At the beginning of each player’s upkeep, this enchantment deals 1 damage to them.', do: [{ damage: 1, to: 'eventPlayer' }] },
      { on: 'anyoneCastSpell', spell: 'spell', if: { ability: { eventNoManaSpent: true } }, text: 'Whenever a player casts a spell, if no mana was spent to cast that spell, this enchantment deals 5 damage to that player.', do: [{ damage: 5, to: 'eventPlayer' }] },
    ],
    activated: [{ cost: '{R}', text: '{R}: Your opponents can’t gain life this turn.', do: [{ fx: 'noGains' }] }],
  }),
  'Collective Inferno': plus({ static: [{ doubleChosenKind: true }] }),
  'Cunning Rhetoric': full({ triggers: [{ on: 'ev:attackers', ok: 'foeAtYouOrYours', text: 'Whenever an opponent attacks you and/or one or more planeswalkers you control, exile the top card of that player’s library. You may play that card for as long as it remains exiled, and you may spend mana as though it were mana of any color to cast it.', do: [{ fx: 'rhetoric' }] }] }),
  "Estrid's Invocation": full({ clone: { filter: 'enchantment.you.other', triggers: [{ on: 'yourUpkeep', may: true, text: 'At the beginning of your upkeep, you may exile this enchantment. If you do, return it to the battlefield under its owner’s control.', do: [{ fx: 'invokeAgain' }] }] } }),

  // ---- lands ----
  "Ugin's Labyrinth": full({
    manaTap: [{ if: { ability: { not: { fx: 'holdsCard' } } }, choices: [['C']] }, { if: { fx: 'holdsCard' }, choices: [['C', 'C']] }],
    triggers: [{ on: 'etb', text: 'Imprint — When this land enters, you may exile a colorless card with mana value 7 or greater from your hand.', do: [{ fx: 'labyrinth' }] }],
    activated: [{ cost: '{T}', text: '{T}: Return the exiled card to its owner’s hand.', do: [{ fx: 'outOfLabyrinth' }] }],
  }),
  'Leechridden Swamp': plus({ activated: [{ cost: '{B}, {T}', activeIf: { control: 'permanent.you.black', n: 2 }, activeIfText: 'you control fewer than two black permanents', text: '{B}, {T}: Each opponent loses 1 life. Activate only if you control two or more black permanents.', do: [{ loseLife: 1, to: 'eachOpponent' }] }] }),
  'Sanguine Morass': full({ entersTapped: true }),
  'Boseiju, Who Shelters All': full({ entersTapped: true, manaTap: [{ choices: [['C']], lifeCost: 2, safeFor: ['Instant', 'Sorcery'] }] }),
  'Volatile Fault': full({ activated: [{ cost: '{1}, {T}, sacrifice', target: 'land.notYou.nonBasic', text: '{1}, {T}, Sacrifice this land: Destroy target nonbasic land an opponent controls. That player may search their library for a basic land card, put it onto the battlefield, then shuffle. You create a Treasure token.', do: [{ destroy: true }, { fx: 'faultSearch' }, { createToken: { kind: 'Treasure' } }] }] }),

  // ---- instants and sorceries ----
  'Momentous Fall': full({ additional: { sacrifice: 'creature.you' }, spell: [{ text: 'You draw cards equal to the sacrificed creature’s power, then you gain life equal to its toughness.', do: [{ draw: { forEach: 'sacrificed:power' } }, { gainLife: { forEach: 'sacrificed:toughness' } }] }] }),
  'Germination Practicum': full({ spell: [{ text: 'Put two +1/+1 counters on each creature you control. Paradigm.', do: [{ addCounter: 2, to: 'all:creature.you' }, PARADIGM] }] }),
  'Final Parting': full({ spell: [{ text: 'Search your library for two cards. Put one into your hand and the other into your graveyard. Then shuffle.', do: [{ fx: 'parting' }] }] }),
  'Prologue to Phyresis': full({ spell: [{ text: 'Each opponent gets a poison counter. Draw a card.', do: [{ addPoison: 1, to: 'eachOpponent' }, { draw: 1 }] }] }),
  'Fangs of Kalonia': full({ spell: [{ target: 'creature.you', text: 'Put a +1/+1 counter on target creature you control, then double the number of +1/+1 counters on each creature that had a +1/+1 counter put on it this way.', do: [{ fx: 'fangs' }] }], overload: [{ text: 'Put a +1/+1 counter on each creature you control, then double the number of +1/+1 counters on each creature that had a +1/+1 counter put on it this way.', do: [{ fx: 'fangs', arg: 'creature.you' }] }] }),
  'Artifact Mutation': full({ spell: [{ target: 'artifact', text: 'Destroy target artifact. It can’t be regenerated. Create X 1/1 green Saproling creature tokens, where X is that artifact’s mana value.', do: [{ fx: 'mutation', arg: token('Saproling', [1, 1], ['G'], 'Creature — Saproling') }] }] }),
  "Primevals' Glorious Rebirth": full({ spell: [{ text: 'Return all legendary permanent cards from your graveyard to the battlefield.', do: [{ fx: 'allBack', arg: { legendary: true } }] }] }),
  'Step Through': full({ spell: [{ target: 'creature', count: 2, text: 'Return two target creatures to their owners’ hands.', do: [{ toHand: true }] }] }), // wizardcycling: keywords.js
  "Teferi's Time Twist": full({ spell: [{ target: 'permanent.you', text: 'Exile target permanent you control. Return that card to the battlefield under its owner’s control at the beginning of the next end step. If it enters as a creature, it enters with an additional +1/+1 counter on it.', do: [{ fx: 'timeTwist' }] }] }),
  Sacrifice: full({ additional: { sacrifice: 'creature.you' }, spell: [{ text: 'Add an amount of {B} equal to the sacrificed creature’s mana value.', do: [{ addManaEach: { color: 'B', n: { forEach: 'sacrificed:mv' } } }] }] }),
  'Mana Sculpt': full({ spell: [{ target: 'spell', text: 'Counter target spell. If you control a Wizard, add an amount of {C} equal to the amount of mana spent to cast that spell at the beginning of your next main phase.', do: [{ fx: 'sculpt' }] }] }),
  'Reckless Handling': full({ spell: [{ text: 'Search your library for an artifact card, reveal it, put it into your hand, shuffle, then discard a card at random. If an artifact card was discarded this way, Reckless Handling deals 2 damage to each opponent.', do: [{ search: { type: 'Artifact', to: 'hand' } }, { fx: 'recklessDiscard' }] }] }),
  'Ascend from Avernus': full({ spell: [{ text: 'Return all creature and planeswalker cards with mana value X or less from your graveyard to the battlefield. Exile Ascend from Avernus.', do: [{ fx: 'allBack', arg: { types: ['Creature', 'Planeswalker'], mvLeX: true } }, { exileSelfSpell: true }] }] }),
  'Decorum Dissertation': full({ spell: [{ target: 'player', text: 'Target player draws two cards and loses 2 life. Paradigm.', do: [{ draw: 2, to: 'target' }, { loseLife: 2, to: 'target' }, PARADIGM] }] }),
  'Spectacular Showdown': full({ spell: [{ target: 'creature', text: 'Put a double strike counter on target creature, then goad each creature that had a double strike counter put on it this way.', do: [{ fx: 'showdown' }] }], overload: [{ text: 'Put a double strike counter on each creature, then goad each creature that had a double strike counter put on it this way.', do: [{ fx: 'showdown', arg: 'creature' }] }] }),
  Traumatize: full({ spell: [{ target: 'player', text: 'Target player mills half their library, rounded down.', do: [{ millHalfDown: true }] }] }),
  Twinferno: full({ choose: 1, modes: [
    { text: 'When you cast your next instant or sorcery spell this turn, copy that spell. You may choose new targets for the copy.', do: [{ nextSpellCopy: true }] },
    { target: 'creature.you', text: 'Target creature you control gains double strike until end of turn.', do: [{ grantKeyword: 'double strike' }] },
  ] }),
  'Bloodsoaked Insight': full({ costLess: { forEach: 'widen6:oppsLost' }, spell: [{ target: 'opponent', text: 'Target opponent exiles the top three cards of their library. Until the end of your next turn, you may play those cards. If you cast a spell this way, mana of any type can be spent to cast it.', do: [{ fx: 'insight', arg: 3 }] }] }),
};
