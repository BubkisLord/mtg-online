// More of the most-played Commander cards, second batch (30 Dec 2026). What they need beyond the usual effects is in game/effects-widen2.js.
const full = (s) => ({ status: 'full', ...s });
const permanentTypes = 'permanent.nonLand.you';
const exileFromYard = (cost, filter, text, then) => ({ cost, target: filter, text: `${cost}: ${text}`, do: [{ exile: true }, ...then] });

export const WIDEN2_SCRIPTS = {
  // ---- "that ability triggers an additional time" (triggers.js extraTriggers)
  'Roaming Throne': full({ chooseType: true, isChosenType: true, triggersAgainFor: { chosen: true } }), // ward {2}: a keyword
  'Harmonic Prodigy': full({ triggersAgainFor: { types: ['Shaman', 'Wizard'] } }),
  'Ancient Greenwarden': full({ static: [{ playLandsFrom: 'graveyard' }], triggersAgainFor: { landEntered: true } }),

  // ---- casting
  "Bolas's Citadel": full({ static: [{ seeTop: true }, { playLandsFrom: 'libraryTop' }, { castFromTop: { lifeForMv: true } }],
    activated: [{ cost: '{T}', sacrificeCost: permanentTypes, sacrificeN: 10, text: '{T}, Sacrifice ten nonland permanents: Each opponent loses 10 life.', do: [{ loseLife: 10, to: 'eachOpponent' }] }] }),
  Six: full({ static: [{ retracePermanents: true, if: { yourTurn: true } }], triggers: [{ on: 'attacks', text: 'Mill three cards. You may put a land card from among them into your hand.', do: [{ millMayTake: { n: 3, types: ['Land'] } }] }] }),
  'Snuff Out': full({ payInsteadIf: { cost: '{0}', life: 4, when: { control: 'land.you.Swamp' } }, spell: [{ target: 'creature.nonblack', text: 'Destroy target nonblack creature. It can’t be regenerated.', do: [{ destroy: 'target' }] }] }),
  'Mindbreak Trap': full({ payInsteadIf: { cost: '{0}', when: { ability: { opponentCastN: 3 } } }, spell: [{ target: 'spell', upTo: 99, text: 'Exile any number of target spells.', do: [{ exileStackSpells: true }] }] }),
  'Borne Upon a Wind': full({ spell: [{ text: 'You may cast spells this turn as though they had flash. Draw a card.', do: [{ flashThisTurn: true }, { draw: 1 }] }] }),
  "Imp's Mischief": full({ spell: [{ target: 'spell.oneTarget', text: 'Change the target of target spell with a single target. You lose life equal to that spell’s mana value.', do: [{ newTargets: true }, { loseLife: { forEach: 'targetMv' }, to: 'you' }] }] }),
  'Strionic Resonator': full({ activated: [{ cost: '{2}, {T}', target: 'spell.ability.you.triggered', text: '{2}, {T}: Copy target triggered ability you control. You may choose new targets for the copy.', do: [{ copyTrigger: true }] }] }),
  'Rite of Flame': full({ spell: [{ text: 'Add {R}{R}, then add {R} for each card named Rite of Flame in each graveyard.', do: [{ riteOfFlame: true }] }] }),
  "Sevinne's Reclamation": full({ spell: [{ target: 'card.yourGraveyard.permanentCard.mvLe3', text: 'Return target permanent card with mana value 3 or less from your graveyard to the battlefield. If this spell was cast from a graveyard, you may copy this spell and may choose a new target for the copy.', do: [{ reanimate: true }, { copyIfFromYard: true }] }] }),
  'Torment of Hailfire': full({ spell: [{ text: 'Repeat the following process X times. Each opponent loses 3 life unless that player sacrifices a nonland permanent of their choice or discards a card.', do: [{ hailfire: { forEach: 'X' } }] }] }),
  "Archdruid's Charm": full({ modes: [
    { text: 'Search your library for a creature or land card and reveal it. Put it onto the battlefield tapped if it’s a land card. Otherwise, put it into your hand. Then shuffle.', do: [{ charmSearch: true }] },
    { text: 'Put a +1/+1 counter on target creature you control. It deals damage equal to its power to target creature you don’t control.', target: 'creature.you', target2: 'creature.notYou', do: [{ addCounter: 1, to: 'target' }, { bite: 'targets' }] },
    { text: 'Exile target artifact or enchantment.', target: 'artifact|enchantment', do: [{ exile: true }] }] }),

  // ---- triggers
  'Braids, Arisen Nightmare': full({ triggers: [{ on: 'yourEndStep', text: 'You may sacrifice an artifact, creature, enchantment, land, or planeswalker. If you do, each opponent may sacrifice a permanent of their choice that shares a card type with it. For each opponent who doesn’t, that player loses 2 life and you draw a card.', do: [{ braidsBargain: true }] }] }),
  'Selvala, Heart of the Wilds': full({ triggers: [{ on: 'etb', who: 'creature.other', text: 'Whenever another creature enters, its controller may draw a card if its power is greater than each other creature’s power.', do: [{ drawIfStrongest: true }] }],
    activated: [{ cost: '{G}, {T}', text: '{G}, {T}: Add X mana in any combination of colors, where X is the greatest power among creatures you control.', do: [{ addManaCombo: { n: { forEach: 'greatestPower:creature.you' } } }] }] }),
  'Kutzil, Malamet Exemplar': full({ static: [{ opponentsNoCastYourTurn: true }], triggers: [{ on: 'combatDamagePlayer', who: 'creature.you.aboveBase', orSelf: 'fits', batch: true, text: 'Whenever one or more creatures you control each with power greater than its base power deals combat damage to a player, draw a card.', do: [{ draw: 1 }] }] }),
  'Ripples of Undeath': full({ triggers: [{ on: 'yourPrecombatMain', text: 'Mill three cards. Then you may pay {1} and 3 life. If you do, put a card from among those cards into your hand.', do: [{ rippleMill: 3 }, { mayPay: '{1}', life: 3, mark: 'paid' }, { rippleTake: true, ifMarked: 'paid' }] }] }),
  'Mangara, the Diplomat': full({ triggers: [
    { on: 'opponentAttacksYouTwo', walkers: true, text: 'Whenever an opponent attacks with creatures, if two or more of those creatures are attacking you and/or planeswalkers you control, draw a card.', do: [{ draw: 1 }] },
    { on: 'opponentCastSpell', spell: 'spell', if: { eventNthSpell: 2 }, text: 'Whenever an opponent casts their second spell each turn, draw a card.', do: [{ draw: 1 }] }] }),
  'Trouble in Pairs': full({ static: [{ noOpponentExtraTurns: true }], triggers: [
    { on: 'opponentAttacksYouTwo', text: 'Whenever an opponent attacks you with two or more creatures, you draw a card.', do: [{ draw: 1 }] },
    { on: 'opponentDrawsSecond', text: 'Whenever an opponent draws their second card each turn, you draw a card.', do: [{ draw: 1 }] },
    { on: 'opponentCastSpell', spell: 'spell', if: { eventNthSpell: 2 }, text: 'Whenever an opponent casts their second spell each turn, you draw a card.', do: [{ draw: 1 }] }] }),
  'Aftermath Analyst': full({ triggers: [{ on: 'etb', text: 'Mill three cards.', do: [{ mill: 3 }] }], activated: [{ cost: '{3}{G}, sacrifice', text: '{3}{G}, Sacrifice this creature: Return all land cards from your graveyard to the battlefield tapped.', do: [{ yardLandsBack: true }] }] }),
  'Tribute to the World Tree': full({ triggers: [{ on: 'etb', who: 'creature.you', text: 'Whenever a creature you control enters, draw a card if its power is 3 or greater. Otherwise, put two +1/+1 counters on it.', do: [{ worldTree: true }] }] }),
  "Caretaker's Talent": full({ triggers: [{ on: 'etb', who: 'permanent.you.token', batch: true, oncePerTurn: true, text: 'Whenever one or more tokens you control enter, draw a card. This ability triggers only once each turn.', do: [{ draw: 1 }] }],
    activated: [
      { cost: '{W}', speed: 'sorcery', activeIf: { levelIs: 1 }, activeIfText: 'it is already level 2 or higher', text: '{W}: Level 2. When this Class becomes level 2, create a token that’s a copy of target token you control.', do: [{ levelUp: 2 }, { reflex: { target: 'permanent.you.token', text: 'Create a token that’s a copy of target token you control.', do: [{ copyToken: 1, to: 'target' }] } }] },
      { cost: '{3}{W}', speed: 'sorcery', activeIf: { levelIs: 2 }, activeIfText: 'it needs to be level 2', text: '{3}{W}: Level 3', do: [{ levelUp: 3 }] }],
    static: [{ anthem: [2, 2], filter: 'creature.you.token', if: { level: 3 } }] }),
  'Chasm Skulker': full({ triggers: [{ on: 'youDraw', text: 'Put a +1/+1 counter on this creature.', do: [{ addCounter: 1, to: 'self' }] },
    { on: 'dies', text: 'When this creature dies, create X 1/1 blue Squid creature tokens with islandwalk, where X is the number of +1/+1 counters on this creature.', do: [{ createToken: { name: 'Squid', pt: [1, 1], colors: ['U'], types: 'Token Creature — Squid', keywords: ['islandwalk'], text: 'Islandwalk', n: { forEach: 'selfCounters:+1/+1' } } }] }] }),
  'Midnight Clock': full({ activated: [{ cost: '{2}{U}', text: '{2}{U}: Put an hour counter on this artifact.', do: [{ addCounter: { n: 1, kind: 'hour' }, to: 'self' }] }], triggers: [
    { on: 'eachUpkeep', text: 'At the beginning of each upkeep, put an hour counter on this artifact.', do: [{ addCounter: { n: 1, kind: 'hour' }, to: 'self' }] },
    { on: 'countersPut', kind: 'hour', reaches: 12, text: 'When the twelfth hour counter is put on this artifact, shuffle your hand and graveyard into your library, then draw seven cards. Exile this artifact.', do: [{ midnight: 7 }] }] }),

  // ---- permanents
  'Dauthi Voidwalker': full({ static: [{ oppCardsToVoid: true }], activated: [{ cost: '{T}, sacrifice', text: '{T}, Sacrifice this creature: Choose an exiled card an opponent owns with a void counter on it. You may play it this turn without paying its mana cost.', do: [{ playVoidCard: true }] }] }),
  'Mondrak, Glory Dominus': full({ static: [{ doubleTokens: true }], activated: [{ cost: '{1}{W/P}{W/P}', sacrificeCost: 'permanent.you.other.Artifact/Creature', sacrificeN: 2, text: '{1}{W/P}{W/P}, Sacrifice two other artifacts and/or creatures: Put an indestructible counter on Mondrak.', do: [{ addCounter: { n: 1, kind: 'indestructible' }, to: 'self' }] }] }),
  'Kami of Whispered Hopes': full({ static: [{ counterMore: { kind: '+1/+1', plus: 1 }, filter: 'permanent.you' }] }), // its mana: mana.js
  'Incubation Druid': full({ activated: [{ cost: '{3}{G}{G}', text: '{3}{G}{G}: Adapt 3.', do: [{ adapt: 3 }] }] }), // its mana: mana.js
  'Deathrite Shaman': full({ activated: [
    exileFromYard('{T}', 'card.land', 'Exile target land card from a graveyard. Add one mana of any color.', [{ addManaCombo: { n: 1 } }]),
    exileFromYard('{B}, {T}', 'card.instantOrSorcery', 'Exile target instant or sorcery card from a graveyard. Each opponent loses 2 life.', [{ loseLife: 2, to: 'eachOpponent' }]),
    exileFromYard('{G}, {T}', 'card.creature', 'Exile target creature card from a graveyard. You gain 2 life.', [{ gainLife: 2 }])] }),
  "Commander's Plate": full({ static: [{ anthem: [3, 3], filter: 'creature.equipped' }, { protectOutsideIdentity: true, filter: 'creature.equipped' }] }), // both equips: keywords.js
  "Trailblazer's Boots": full({ static: [{ grant: ['nonbasic landwalk'], filter: 'creature.equipped' }] }),
  'Altar of Dementia': full({ activated: [{ cost: '', sacrificeCost: 'creature.you', target: 'player', text: 'Sacrifice a creature: Target player mills cards equal to the sacrificed creature’s power.', do: [{ mill: { forEach: 'sacrificedPower' }, to: 'target' }] }] }),
  'Banner of Kinship': full({ chooseType: true, entersWith: { fellowship: { forEach: 'creature.you.chosenType' } }, static: [{ anthem: [{ forEach: 'selfCounters:fellowship', times: 1 }, { forEach: 'selfCounters:fellowship', times: 1 }], filter: 'creature.chosenType.you' }] }),

  // ---- lands
  'Talon Gates of Madara': full({ triggers: [{ on: 'etb', target: 'creature', upTo: 1, text: 'When this land enters, up to one target creature phases out.', do: [{ phaseOut: true }] }], activated: [
    { cost: '{1}, {T}', text: '{1}, {T}: Add one mana of any color.', do: [{ addManaCombo: { n: 1 } }] },
    { cost: '{4}', from: 'hand', text: '{4}: Put this card from your hand onto the battlefield.', do: [{ putSelfFromHand: true }] }] }),
  'Nesting Grounds': full({ activated: [{ cost: '{1}, {T}', speed: 'sorcery', target: 'permanent.you', target2: 'permanent', text: '{1}, {T}: Move a counter from target permanent you control onto a second target permanent. Activate only as a sorcery.', do: [{ moveOneCounter: true }] }] }),
  'Starting Town': full({ entersTapped: { unlessTurn: 3 } }), // its mana: mana.js
  "Urza's Saga": full({ saga: { last: 3 }, entersWith: { lore: 1 }, triggers: [
    { on: 'chapter', chapter: 1, text: 'I — This Saga gains “{T}: Add {C}.”', do: [{ sagaGains: 'mana' }] },
    { on: 'chapter', chapter: 2, text: 'II — This Saga gains “{2}, {T}: Create a 0/0 colorless Construct artifact creature token with ‘This token gets +1/+1 for each artifact you control.’”', do: [{ sagaGains: 'construct' }] },
    { on: 'chapter', chapter: 3, text: 'III — Search your library for an artifact card with mana cost {0} or {1}, put it onto the battlefield, then shuffle.', do: [{ search: { type: 'Artifact', costIn: ['{0}', '{1}'], label: 'an artifact card with mana cost {0} or {1}', to: 'battlefield' } }] }] }),
};
