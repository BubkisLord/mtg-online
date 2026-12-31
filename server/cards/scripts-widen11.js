// The eleventh batch of the most-played Commander cards that still needed a hand-written script (ranked 1,875 to 1,999, 31 Dec 2026).
const full = (s) => ({ status: 'full', ...s });
const token = (name, pt, colors, types, keywords = [], text = '') => ({ name, pt, colors, types: `Token ${types}`, keywords, text });
const LOSES_AGAIN = [{ on: 'eachEndStep', text: 'At the beginning of each end step, each opponent loses life equal to the life they lost this turn.', do: [{ loseLifeLost: true, to: 'eachOpponent' }] }];
const door = (i, name, cost) => ({ cost, unlock: i, speed: 'sorcery', activeIf: { ability: { doorShut: i } }, activeIfText: 'that door is already unlocked', text: `Unlock ${name} (${cost})`, do: [] });

export const WIDEN11_SCRIPTS = {
  // ---- mana, lands and casting ----
  Mutavault: full({ activated: [{ cost: '{1}', text: '{1}: This land becomes a 2/2 creature with all creature types until end of turn. It’s still a land.', do: [{ animate: { pt: [2, 2], types: [] }, to: 'self' }, { everyTypeSelf: true }] }] }),
  'Inkmoth Nexus': full({ activated: [{ cost: '{1}', text: '{1}: This land becomes a 1/1 Phyrexian Blinkmoth artifact creature with flying and infect until end of turn. It’s still a land.', do: [{ animate: { pt: [1, 1], types: ['Phyrexian', 'Blinkmoth'], keywords: ['flying', 'infect'], artifact: true }, to: 'self' }] }] }),
  'Maelstrom of the Spirit Dragon': full({ activated: [{ cost: '{4}, {T}, sacrifice', text: '{4}, {T}, Sacrifice this land: Search your library for a Dragon card, reveal it, put it into your hand, then shuffle.', do: [{ search: { type: 'Dragon', to: 'hand' } }] }] }),
  'Defense Grid': full({ static: [{ taxAllSpells: { n: 3, spells: '', notOwnTurn: true } }] }),
  'Helm of Awakening': full({ static: [{ lessAllSpells: 1 }] }),
  'Deafening Silence': full({ static: [{ oneNoncreature: true }] }),
  'As Foretold': full({ static: [{ freeByCounters: 'time' }], triggers: [{ on: 'yourUpkeep', text: 'At the beginning of your upkeep, put a time counter on this enchantment.', do: [{ addCounter: { n: 1, kind: 'time' }, to: 'self' }] }] }),
  "Teferi's Puzzle Box": full({ triggers: [{ on: 'eachDrawStep', text: 'At the beginning of each player’s draw step, that player puts the cards in their hand on the bottom of their library in any order, then draws that many cards.', do: [{ puzzleBox: true }] }] }),

  // ---- creatures ----
  "Dragon's Rage Channeler": full({ static: [{ anthem: [2, 2], filter: 'creature.self', if: { delirium: 4 } }, { grant: ['flying', 'attacksEachCombat'], filter: 'creature.self', if: { delirium: 4 } }], triggers: [
    { on: 'youCastNoncreature', text: 'Whenever you cast a noncreature spell, surveil 1.', do: [{ surveil: 1 }] },
  ] }),
  'Lion Sash': full({ static: [{ anthem: [{ forEach: 'selfCounters:+1/+1' }, { forEach: 'selfCounters:+1/+1' }], filter: 'creature.equipped' }], activated: [
    { cost: '{W}', target: 'card', text: '{W}: Exile target card from a graveyard. If it was a permanent card, put a +1/+1 counter on this permanent.', do: [{ sashEats: true }] },
  ] }),
  'Guardian of Faith': full({ triggers: [{ on: 'etb', target: 'creature.you.other', upTo: 99, text: 'When this creature enters, any number of other target creatures you control phase out.', do: [{ phaseOut: true, to: 'target' }] }] }),
  'Phyrexian Obliterator': full({ triggers: [{ on: 'sourceHurtsSelf', text: 'Whenever a source deals damage to this creature, that source’s controller sacrifices that many permanents of their choice.', do: [{ sacrificeEach: { filter: 'permanent', n: { forEach: 'eventN' }, label: 'permanent' }, to: 'eventPlayer' }] }] }),
  'Kazuul, Tyrant of the Cliffs': full({ triggers: [{ on: 'creatureAttacksYou', text: 'Whenever a creature an opponent controls attacks, if you’re the defending player, create a 3/3 red Ogre creature token unless that creature’s controller pays {3}.', do: [{ ogreToll: 3 }] }] }),
  'Ob Nixilis, the Fallen': full({ triggers: [{ on: 'landYouControlEnters', target: 'player', may: true, text: 'Landfall — Whenever a land you control enters, you may have target player lose 3 life. If you do, put three +1/+1 counters on Ob Nixilis.', do: [{ loseLife: 3, to: 'target' }, { addCounter: 3, to: 'self' }] }] }),
  'Inti, Seneschal of the Sun': full({ triggers: [
    { on: 'youAttack', may: true, text: 'Whenever you attack, you may discard a card. When you do, put a +1/+1 counter on target attacking creature. It gains trample until end of turn.', do: [{ discard: 1, mark: 'paid' }, { reflex: { target: 'creature.attacking', text: 'Put a +1/+1 counter on target attacking creature. It gains trample until end of turn.', do: [{ addCounter: 1 }, { grantKeyword: 'trample' }] }, ifMarked: 'paid' }] },
    { on: 'youDiscard', text: 'Whenever you discard one or more cards, exile the top card of your library. You may play that card until your next end step.', do: [{ impulse: 1, untilEndStep: true }] },
  ] }),
  'Drivnod, Carnage Dominus': full({ again7: 'dying', activated: [{ cost: '{B/P}{B/P}', exileGraveCost: { filter: 'card.creature', n: 3, label: 'creature cards' }, text: '{B/P}{B/P}, Exile three creature cards from your graveyard: Put an indestructible counter on Drivnod.', do: [{ addCounter: { n: 1, kind: 'indestructible' }, to: 'self' }] }] }),
  Solitude: full({ triggers: [
    { on: 'etb', target: 'creature.other', upTo: 1, text: 'When this creature enters, exile up to one other target creature. That creature’s controller gains life equal to its power.', do: [{ gainLife: { amount: 'targetPower', who: 'targetController' } }, { exile: true }] },
    { on: 'etb', if: 'evoked', text: 'Evoked: sacrifice this creature.', do: [{ sacrifice: 'self' }] },
  ] }),
  "Multani, Yavimaya's Avatar": full({ static: [{ anthem: [{ forEach: 'widen11:lands' }, { forEach: 'widen11:lands' }], filter: 'creature.self' }], activated: [
    { cost: '{1}{G}', from: 'graveyard', sacrificeCost: 'land.you', sacrificeN: 2, bounceCost: true, text: '{1}{G}, Return two lands you control to their owner’s hand: Return this card from your graveyard to your hand.', do: [{ returnSource: true }] },
  ] }),
  'Crystal Barricade': full({ static: [{ playerHexproof: true }, { preventNoncombatToOthers: true }] }),
  'Aven Interrupter': full({ static: [{ taxFoesElsewhere: 2 }], triggers: [{ on: 'etb', target: 'spell', text: 'When this creature enters, exile target spell. It becomes plotted.', do: [{ plotSpell: true }] }] }),
  'Port Razer': full({ attacksEachPlayerOnce: true, triggers: [{ on: 'combatDamagePlayer', text: 'Whenever this creature deals combat damage to a player, untap each creature you control. After this phase, there is an additional combat phase.', do: [{ untapAll: 'creature.you' }, { extraCombat: 1 }] }] }),
  'The Council of Four': full({ triggers: [
    { on: 'secondDrawOwnTurn', text: 'Whenever a player draws their second card during their turn, you draw a card.', do: [{ draw: 1 }] },
    { on: 'secondSpellOwnTurn', text: 'Whenever a player casts their second spell during their turn, you create a 2/2 white Knight creature token.', do: [{ createToken: token('Knight', [2, 2], ['W'], 'Creature — Knight') }] },
  ] }),
  'Drana and Linvala': full({ borrowActivated: { foes: 'creature.notYou', anyMana: true }, static: [{ grant: ['noActivate'], filter: 'creature.notYou' }] }),
  'Temur Sabertooth': full({ activated: [{ cost: '{1}{G}', text: '{1}{G}: You may return another creature you control to its owner’s hand. If you do, this creature gains indestructible until end of turn.', do: [{ mayBounceOther: true, mark: 'did' }, { grantKeyword: 'indestructible', to: 'self', ifMarked: 'did' }] }] }),
  'Archfiend of Despair': full({ static: [{ opponentsCantGainLife: true }], triggers: LOSES_AGAIN }),
  'Maha, Its Feathers Night': full({ static: [{ baseToughness: 1, filter: 'creature.notYou' }] }),
  'Varragoth, Bloodsky Sire': full({ activated: [{ cost: '{1}{B}', if: { ability: { selfIs: 'attackedThisTurn' } }, oncePerTurn: true, target: 'player', text: 'Boast — {1}{B}: Target player searches their library for a card, then shuffles and puts that card on top.', do: [{ targetTutorsTop: true }] }] }),
  'Nighthawk Scavenger': full({ cdaPt: { count: 'widen11:foesYardTypes', plus: 1, powerOnly: true } }),

  // ---- artifacts ----
  'Contagion Engine': full({ triggers: [{ on: 'etb', target: 'player', text: 'When this artifact enters, put a -1/-1 counter on each creature target player controls.', do: [{ addCounter: { n: 1, kind: '-1/-1' }, to: 'theirs:creature' }] }], activated: [{ cost: '{4}, {T}', text: '{4}, {T}: Proliferate twice.', do: [{ proliferate: 1 }, { proliferate: 1 }] }] }),
  'Halo Fountain': full({ activated: [
    { cost: '{W}, {T}', tapCost: { filter: 'creature.you.tapped', n: 1, untap: true }, text: '{W}, {T}, Untap a tapped creature you control: Create a 1/1 green and white Citizen creature token.', do: [{ createToken: token('Citizen', [1, 1], ['G', 'W'], 'Creature — Citizen') }] },
    { cost: '{W}{W}, {T}', tapCost: { filter: 'creature.you.tapped', n: 2, untap: true }, text: '{W}{W}, {T}, Untap two tapped creatures you control: Draw a card.', do: [{ draw: 1 }] },
    { cost: '{W}{W}{W}{W}{W}, {T}', tapCost: { filter: 'creature.you.tapped', n: 15, untap: true }, text: '{W}{W}{W}{W}{W}, {T}, Untap fifteen tapped creatures you control: You win the game.', do: [{ winGame: true }] },
  ] }),
  "Norn's Annex": full({ static: [{ attackTaxPips: '{W/P}' }] }),

  // ---- enchantments ----
  'Passionate Archaeologist': full({ static: [{ filter: 'creature.commander.youOwn', grantTriggers: [{ on: 'youCastFromExile', target: 'opponent', text: 'Whenever you cast a spell from exile, this creature deals damage equal to that spell’s mana value to target opponent.', do: [{ damage: { forEach: 'eventMv' }, to: 'target' }] }] }] }),
  'Touch the Spirit Realm': full({ triggers: [{ on: 'etb', target: 'artifact|creature', upTo: 1, text: 'When this enchantment enters, exile up to one target artifact or creature until this enchantment leaves the battlefield.', do: [{ exile: 'untilSourceLeaves' }] }], activated: [
    { cost: '{1}{W}, discard', from: 'hand', target: 'artifact|creature', text: 'Channel — {1}{W}, Discard this card: Exile target artifact or creature. Return it to the battlefield under its owner’s control at the beginning of the next end step.', do: [{ sendAway: 'only' }] },
  ] }),
  'Wound Reflection': full({ triggers: LOSES_AGAIN }),
  'Witness Protection': full({ aura: 'creature', static: [{ loseAbilities: true, filter: 'creature.enchanted' }, { basePt: [1, 1], filter: 'creature.enchanted' }, { setType: 'Creature', keepSupertypes: true, filter: 'creature.enchanted' }, { setSubtype: 'Citizen', filter: 'creature.enchanted' }, { setColors: ['G', 'W'], filter: 'creature.enchanted' }, { setName: 'Legitimate Businessperson', filter: 'creature.enchanted' }] }),
  // a Room: `doors` on the permanent are the unlocked halves (effects-widen11.js doorsOf)
  'Walk-In Closet // Forgotten Cellar': full({ static: [{ playLandsFrom: 'graveyard', if: { ability: { doorOpen: 0 } } }], activated: [door(0, 'Walk-In Closet', '{2}{G}'), door(1, 'Forgotten Cellar', '{3}{G}{G}')], triggers: [
    { on: 'doorOpens', door: 1, text: 'When you unlock this door, you may cast spells from your graveyard this turn, and if a card would be put into your graveyard from anywhere this turn, exile it instead.', do: [{ openYard: { exileAll: true } }] },
  ] }),

  // ---- instants and sorceries ----
  'Winds of Abandon': full({ spell: [{ target: 'creature.notYou', do: [{ exile: true }, { search: { type: 'Basic Land', to: 'battlefield', tapped: true, who: 'targetController' } }] }], overload: [{ text: 'Exile each creature you don’t control. For each creature exiled this way, its controller searches their library for a basic land card. Those players put those cards onto the battlefield tapped, then shuffle.', do: [{ windsEach: true }] }] }),
  "Angel's Grace": full({ spell: [{ text: 'You can’t lose the game this turn and your opponents can’t win the game this turn. Until end of turn, damage that would reduce your life total to less than 1 reduces it to 1 instead.', do: [{ angelsGrace: true }] }] }),
  'Fists of Flame': full({ spell: [{ target: 'creature', text: 'Draw a card. Until end of turn, target creature gains trample and gets +1/+0 for each card you’ve drawn this turn.', do: [{ draw: 1, to: 'you' }, { grantKeyword: 'trample', to: 'target' }, { pump: [{ forEach: 'widen11:drawn' }, 0], to: 'target' }] }] }),
  'Eldritch Immunity': full({ spell: [{ target: 'creature.you', do: [{ grantKeyword: 'protection from all colors' }] }], overload: [{ text: 'Each creature you control gains protection from each color until end of turn.', do: [{ grantKeyword: 'protection from all colors', to: 'all:creature.you' }] }] }),
  "Black Sun's Zenith": full({ spell: [{ text: 'Put X -1/-1 counters on each creature. Shuffle Black Sun’s Zenith into its owner’s library.', do: [{ addCounter: { n: { forEach: 'X' }, kind: '-1/-1' }, to: 'all:creature' }, { shuffleSelfIn: true }] }] }),
  'For the Common Good': full({ spell: [{ target: 'permanent.you.token', text: 'Create X tokens that are copies of target token you control. Then tokens you control gain indestructible until your next turn. You gain 1 life for each token you control.', do: [
    { copyToken: { forEach: 'X' }, to: 'target', onlyIf: { xAtLeast: 1 } }, { untilYourTurn: { keyword: 'indestructible' }, to: 'all:permanent.you.token' }, { gainLife: { forEach: 'permanent.you.token' }, to: 'you' },
  ] }] }),
  'Mutational Advantage': full({ spell: [{ text: 'Permanents you control with counters on them gain hexproof and indestructible until end of turn. Prevent all damage that would be dealt to those permanents this turn. Proliferate.', do: [
    { grantKeyword: 'hexproof', to: 'all:permanent.you.withCounter' }, { grantKeyword: 'indestructible', to: 'all:permanent.you.withCounter' }, { shieldEach: 'permanent.you.withCounter' }, { proliferate: 1 },
  ] }] }),
  'Improvisation Capstone': full({ spell: [{ text: 'Exile cards from the top of your library until you exile cards with total mana value 4 or greater. You may cast any number of spells from among them without paying their mana costs. Paradigm.', do: [{ exileToMv: 4 }, { paradigm: true }] }] }),

  // ---- two faces ----
  'Matzalantli, the Great Door': full({ activated: [
    { cost: '{T}', text: '{T}: Draw a card, then discard a card.', do: [{ draw: 1 }, { discard: 1 }] },
    { cost: '{4}, {T}', activeIf: { ability: { yardPermanentTypes: 4 } }, activeIfText: 'your graveyard needs four or more permanent types', text: '{4}, {T}: Transform Matzalantli. Activate only if there are four or more permanent types among cards in your graveyard.', do: [{ transformSelf: true }] },
  ] }),
  'The Core': full({}), // its mana: mana.js
  'Zoological Study': full({ spell: [{ text: 'Mill five cards, then return a creature card milled this way to your hand.', do: [{ studyMill: 5 }] }] }),
  Urabrask: full({ triggers: [
    { on: 'youCastSpell', spell: ['spell.Instant', 'spell.Sorcery'], target: 'opponent', text: 'Whenever you cast an instant or sorcery spell, Urabrask deals 1 damage to target opponent. Add {R}.', do: [{ damage: 1 }, { addMana: '{R}' }] },
  ], activated: [
    { cost: '{R}', speed: 'sorcery', activeIf: { ability: { castAtLeast: 3, instSorc: true } }, activeIfText: 'only if you’ve cast three or more instant and/or sorcery spells this turn', text: '{R}: Exile Urabrask, then return it to the battlefield transformed under its owner’s control. Activate only as a sorcery and only if you’ve cast three or more instant and/or sorcery spells this turn.', do: [{ exileReturnTransformed: true }] },
  ] }),
  'The Great Work': full({ entersWith: { lore: 1 }, saga: { last: 3 }, triggers: [
    { on: 'chapter', chapter: 1, target: 'opponent', text: 'I — This Saga deals 3 damage to target opponent and each creature they control.', do: [{ damage: 3, to: 'target' }, { damage: 3, to: 'theirs:creature' }] },
    { on: 'chapter', chapter: 2, text: 'II — Create three Treasure tokens.', do: [{ createToken: { kind: 'Treasure', n: 3 } }] },
    { on: 'chapter', chapter: 3, text: 'III — Until end of turn, you may cast instant and sorcery spells from any graveyard. If a spell cast this way would be put into a graveyard, exile it instead. Exile this Saga, then return it to the battlefield (front face up).', do: [{ openYard: { types: 'Instant|Sorcery', any: true, exileAfter: true } }, { exileReturnFront: true }] },
  ] }),
};
