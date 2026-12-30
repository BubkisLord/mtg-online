// The sixth batch of the most-played Commander cards that still needed a hand-written script (ranked 1,172 to 1,356, 30 Dec 2026).
const full = (s) => ({ status: 'full', ...s });
const TREASURE = { createToken: { kind: 'Treasure', n: 1 } };

export const WIDEN6_SCRIPTS = {
  'Augur of Autumn': full({ static: [{ seeTop: true }, { playLandsFrom: 'libraryTop' }, { castFromTop: { creature: true }, if: 'coven' }] }),
  'Electro, Assaulting Battery': full({
    static: [{ keepMana: 'R' }],
    triggers: [
      { on: 'youCastSpell', spell: ['spell.Instant', 'spell.Sorcery'], text: 'Whenever you cast an instant or sorcery spell, add {R}.', do: [{ addMana: '{R}' }] },
      { on: 'leaves', target: 'player', text: 'When Electro leaves the battlefield, you may pay {X}. When you do, he deals X damage to target player.', do: [{ mayPay: { xUpTo: 30 } }, { damage: { forEach: 'paidX' }, to: 'target' }] },
    ],
  }),
  'Requisition Raid': full({ choose: 3, chooseMin: 1, modes: [
    { cost: '{1}', target: 'artifact', text: 'Destroy target artifact.', do: [{ destroy: true }] },
    { cost: '{1}', target: 'enchantment', text: 'Destroy target enchantment.', do: [{ destroy: true }] },
    { cost: '{1}', target: 'player', text: 'Put a +1/+1 counter on each creature target player controls.', do: [{ addCounter: 1, to: 'theirs:creature' }] },
  ] }),
  "Spymaster's Vault": full({
    entersTapped: { unlessControl: ['Swamp'] },
    activated: [{ cost: '{B}, {T}', target: 'creature.you', text: '{B}, {T}: Target creature you control connives X, where X is the number of creatures that died this turn.', do: [{ conniveEach: { forEach: 'creaturesDiedThisTurn' } }] }],
  }),
  'Exalted Sunborn': full({ static: [{ doubleTokens: true }] }),
  'Silent Arbiter': full({ static: [{ oneOfEach: true }] }),
  'Glaring Fleshraker': full({ triggers: [
    { on: 'youCastSpell', spell: ['spell.colorless'], text: 'Whenever you cast a colorless spell, create a 0/1 colorless Eldrazi Spawn creature token with “Sacrifice this token: Add {C}.”', do: [{ createToken: { name: 'Eldrazi Spawn', pt: [0, 1], colors: [], types: 'Token Creature — Eldrazi Spawn', keywords: [], text: 'Sacrifice this token: Add {C}.', script: { activated: [{ cost: 'sacrifice', do: [{ addMana: '{C}' }], text: 'Sacrifice this token: Add {C}.' }] } } }] },
    { on: 'etb', who: 'creature.you.other.colorless', text: 'Whenever another colorless creature you control enters, this creature deals 1 damage to each opponent.', do: [{ damage: 1, to: 'eachOpponent' }] },
  ] }),
  'Twilight Prophet': full({ triggers: [{ on: 'yourUpkeep', if: { cityBlessing: true }, text: 'At the beginning of your upkeep, if you have the city’s blessing, reveal the top card of your library and put it into your hand. Each opponent loses X life and you gain X life, where X is that card’s mana value.', do: [{ prophecy: true }] }] }),
  'Homeward Path': full({ activated: [{ cost: '{T}', text: '{T}: Each player gains control of all creatures they own.', do: [{ homeward: true }] }] }),
  'Lethal Scheme': full({ spell: [{ target: 'creature|planeswalker', text: 'Destroy target creature or planeswalker. Each creature that convoked this spell connives.', do: [{ destroy: true }, { conniveEach: 1, convokers: true }] }] }),
  'Clever Impersonator': full({ clone: { filter: 'permanent.nonland.other' } }),
  'Secret Tunnel': full({
    static: [{ grant: ['unblockable'], filter: 'creature.self' }],
    activated: [{ cost: '{4}, {T}', target: 'creature.you', count: 2, shareType: true, text: '{4}, {T}: Two target creatures you control that share a creature type can’t be blocked this turn.', do: [{ grantKeyword: 'unblockable', to: 'target' }] }],
  }),
  'Magda, Brazen Outlaw': full({
    static: [{ anthem: [1, 0], filter: 'creature.you.other.Dwarf' }],
    triggers: [{ on: 'becomesTapped', who: 'permanent.you.Dwarf', orSelf: 'fits', text: 'Whenever a Dwarf you control becomes tapped, create a Treasure token.', do: [TREASURE] }],
    activated: [{ cost: '', sacrificeCost: 'permanent.you.Treasure', sacrificeN: 5, text: 'Sacrifice five Treasures: Search your library for an artifact or Dragon card, put that card onto the battlefield, then shuffle.', do: [{ search: { type: '', anyOf: ['Artifact', 'Dragon'], to: 'battlefield' } }] }],
  }),
  'Painful Quandary': full({ triggers: [{ on: 'opponentCastSpell', spell: 'spell', text: 'Whenever an opponent casts a spell, that player loses 5 life unless they discard a card.', do: [{ loseLifeOrDiscard: 5 }] }] }),
  'Forge Anew': full({
    static: [{ equipAnyTime: true, if: { yourTurn: true } }, { freeEquip: true, if: { yourTurn: true } }],
    triggers: [{ on: 'etb', target: 'card.yourGraveyard.Equipment', text: 'When this enchantment enters, return target Equipment card from your graveyard to the battlefield.', do: [{ reanimate: true }] }],
  }),
  'Gleaming Splendor': full({
    triggers: [{ on: 'opponentDrawsSecond', text: 'Whenever an opponent draws their second card each turn, you create a Treasure token.', do: [TREASURE] }],
    activated: [{ cost: '{2}{W}', target: 'player', count: 2, text: '{2}{W}: Two target players each draw a card.', do: [{ draw: 1, to: 'target' }] }],
  }),
  "Akroma's Memorial": full({ static: [{ grant: ['flying', 'first strike', 'vigilance', 'trample', 'haste', 'protection from black', 'protection from red'], filter: 'creature.you' }] }),
  'Kambal, Profiteering Mayor': full({ triggers: [
    { on: 'etb', who: 'permanent.notYou.token', batch: true, oncePerTurn: true, text: 'Whenever one or more tokens your opponents control enter, for each of them, create a tapped token that’s a copy of it. This ability triggers only once each turn.', do: [{ copyEntered: true }] },
    { on: 'etb', who: 'permanent.you.token', orSelf: 'fits', batch: true, text: 'Whenever one or more tokens you control enter, each opponent loses 1 life and you gain 1 life.', do: [{ loseLife: 1, to: 'eachOpponent' }, { gainLife: 1 }] },
  ] }),
  'Kediss, Emberclaw Familiar': full({ triggers: [{ on: 'combatDamagePlayer', who: 'creature.you.commander', orSelf: 'commander', text: 'Whenever a commander you control deals combat damage to an opponent, it deals that much damage to each other opponent.', do: [{ kedissHits: true }] }] }),
  'Neheb, the Eternal': full({ triggers: [{ on: 'yourPostcombatMain', text: 'At the beginning of each of your postcombat main phases, add {R} for each 1 life your opponents have lost this turn.', do: [{ addManaEach: { color: 'R', n: { forEach: 'widen6:oppsLost' } } }] }] }),
  'Junji, the Midnight Sky': full({ triggers: [{ on: 'dies', text: 'When Junji dies, choose one', choose: 1, modes: [
    { text: 'Each opponent discards two cards and loses 2 life.', do: [{ discard: 2, to: 'eachOpponent' }, { loseLife: 2, to: 'eachOpponent' }] },
    { target: 'card.creature.nonDragon', text: 'Put target non-Dragon creature card from a graveyard onto the battlefield under your control. You lose 2 life.', do: [{ reanimate: true }, { loseLife: 2, to: 'you' }] },
  ] }] }),
  Wasteland: full({ activated: [{ cost: '{T}, sacrifice', target: 'land.nonbasic', text: '{T}, Sacrifice this land: Destroy target nonbasic land.', do: [{ destroy: true }] }] }),
  'Siren Stormtamer': full({ activated: [{ cost: '{U}, sacrifice', target: 'spell.orAbility.targetsYouOrCreature', text: '{U}, Sacrifice this creature: Counter target spell or ability that targets you or a creature you control.', do: [{ counter: true }] }] }),
  'Amulet of Vigor': full({ triggers: [{ on: 'etb', who: 'permanent.you.tapped', orSelf: 'fits', text: 'Whenever a permanent you control enters tapped, untap it.', do: [{ tap: false, to: 'eventObject' }] }] }),
  'Haliya, Guided by Light': full({ triggers: [
    { on: 'etb', who: 'creature.you or artifact.you', orSelf: true, text: 'Whenever Haliya or another creature or artifact you control enters, you gain 1 life.', do: [{ gainLife: 1 }] },
    { on: 'yourEndStep', text: 'At the beginning of your end step, draw a card if you’ve gained 3 or more life this turn.', do: [{ draw: 1, onlyIf: { gainedLife: 3 } }] },
  ] }),
  'Full Throttle': full({ spell: [{ text: 'After this main phase, there are two additional combat phases. At the beginning of each combat this turn, untap all creatures that attacked this turn.', do: [{ extraCombat: 2 }, { emblemThisTurn: { text: 'At the beginning of each combat this turn, untap all creatures that attacked this turn.', triggers: [{ on: 'eachCombat', text: 'At the beginning of each combat this turn, untap all creatures that attacked this turn.', do: [{ untapAll: 'creature.attackedThisTurn' }] }] } }] }] }),
  'Insatiable Avarice': full({ choose: 2, chooseMin: 1, modes: [
    { cost: '{2}', text: 'Search your library for a card, then shuffle and put that card on top.', do: [{ search: { type: '', to: 'top' } }] },
    { cost: '{B}{B}', target: 'player', text: 'Target player draws three cards and loses 3 life.', do: [{ draw: 3, to: 'target' }, { loseLife: 3, to: 'target' }] },
  ] }),
  'Wheel of Misfortune': full({ spell: [{ text: 'Each player secretly chooses a number 0 or greater. Damage equal to the highest number to each player who chose it. Each player who didn’t choose the lowest number discards their hand, then draws seven cards.', do: [{ misfortune: true }] }] }),
  Twinflame: full({ strive: '{2}{R}', spell: [{ target: 'creature.you', upTo: 99, text: 'Strive. For each of any number of target creatures you control, create a token that’s a copy of it, except it has haste. Exile those tokens at the beginning of the next end step.', do: [{ copyToken: 1, to: 'target', haste: true, exileAtEnd: true }] }] }),
  'Legion Leadership': full({ spell: [{ target: 'creature', text: 'Until end of turn, double target creature’s power and it gains first strike.', do: [{ pump: [{ forEach: 'widen6:power' }, 0] }, { grantKeyword: 'first strike' }] }] }),
  'Legion Stronghold': full({ entersTapped: true }),
  'Coveted Jewel': full({ triggers: [
    { on: 'etb', text: 'When this artifact enters, draw three cards.', do: [{ draw: 3 }] },
    { on: 'unblockedAtYou', batch: true, text: 'Whenever one or more creatures an opponent controls attack you and aren’t blocked, that player draws three cards and gains control of this artifact. Untap it.', do: [{ jewelTaken: true }] },
  ] }),
  "Liberator, Urza's Battlethopter": full({
    static: [{ flashFor: 'Artifact' }, { flashFor: '[A-Z][a-z]+', flashColorless: true }],
    triggers: [{ on: 'youCastSpell', spell: 'spell', if: { ability: { spentOverPower: true } }, text: 'Whenever you cast a spell, if the amount of mana spent to cast that spell is greater than Liberator’s power, put a +1/+1 counter on Liberator.', do: [{ addCounter: 1, to: 'self' }] }],
  }),
  'Valakut, the Molten Pinnacle': full({
    entersTapped: true,
    triggers: [{ on: 'etb', who: 'land.you.Mountain', if: { control: 'land.you.Mountain', n: 6 }, may: true, target: 'any', text: 'Whenever a Mountain you control enters, if you control at least five other Mountains, you may have this land deal 3 damage to any target.', do: [{ damage: 3 }] }],
  }),
  'Waste Not': full({ triggers: [
    { on: 'opponentDiscardsCard', cardType: 'Creature', text: 'Whenever an opponent discards a creature card, create a 2/2 black Zombie creature token.', do: [{ createToken: { name: 'Zombie', pt: [2, 2], colors: ['B'], types: 'Token Creature — Zombie', keywords: [], text: '' } }] },
    { on: 'opponentDiscardsCard', cardType: 'Land', text: 'Whenever an opponent discards a land card, add {B}{B}.', do: [{ addMana: '{B}{B}' }] },
    { on: 'opponentDiscardsCard', cardType: 'other', text: 'Whenever an opponent discards a noncreature, nonland card, draw a card.', do: [{ draw: 1 }] },
  ] }),
  'Vorinclex, Monstrous Raider': full({ static: [{ countersYoursTheirs: true }] }),
  'Chromatic Orrery': full({
    static: [{ manaAnyColor: true }],
    activated: [{ cost: '{5}, {T}', text: '{5}, {T}: Draw a card for each color among permanents you control.', do: [{ draw: { forEach: 'colorsAmong:permanent.you' } }] }],
  }),
  'Vexing Bauble': full({
    triggers: ['opponentCastSpell', 'youCastSpell'].map((on) => ({ on, spell: 'spell', if: { ability: { eventNoManaSpent: true } }, text: 'Whenever a player casts a spell, if no mana was spent to cast it, counter that spell.', do: [{ counter: true, to: 'eventSpell' }] })),
    activated: [{ cost: '{1}, {T}, sacrifice', text: '{1}, {T}, Sacrifice this artifact: Draw a card.', do: [{ draw: 1 }] }],
  }),
  'Undying Malice': full({ spell: [{ target: 'creature', text: 'Until end of turn, target creature gains “When this creature dies, return it to the battlefield tapped under its owner’s control with a +1/+1 counter on it.”', do: [{ watchDies: { which: 0, text: 'Return it to the battlefield tapped under its owner’s control with a +1/+1 counter on it.', do: [{ returnDiedCounter: true }] } }] }] }),
  'Astral Cornucopia': full({ entersWith: { charge: 'X' }, colorPerCounter: 'charge' }),
  'Peer into the Abyss': full({ spell: [{ target: 'player', text: 'Target player draws cards equal to half the number of cards in their library and loses half their life. Round up each time.', do: [{ halfAbyss: true }] }] }),
  'Defense of the Heart': full({ triggers: [{ on: 'yourUpkeep', if: { ability: { opponentControls: { filter: 'creature', n: 3 } } }, text: 'At the beginning of your upkeep, if an opponent controls three or more creatures, sacrifice this enchantment, search your library for up to two creature cards, put those cards onto the battlefield, then shuffle.', do: [{ sacrifice: 'self' }, { search: { type: 'Creature', n: 2, to: 'battlefield' } }] }] }),
  'Past in Flames': full({ spell: [{ text: 'Each instant and sorcery card in your graveyard gains flashback until end of turn. The flashback cost is equal to its mana cost.', do: [{ flashbackAll: true }] }] }),
  "Conqueror's Flail": full({ static: [
    { anthem: [{ forEach: 'colorsAmong:permanent.you', times: 1 }, { forEach: 'colorsAmong:permanent.you', times: 1 }], filter: 'creature.equipped' },
    { opponentsNoCastYourTurn: true, if: { ability: { attachedToCreature: true } } },
  ] }),
  'Valgavoth, Terror Eater': full({ static: [{ devours: true }] }),
  'Balefire Dragon': full({ triggers: [{ on: 'combatDamagePlayer', text: 'Whenever this creature deals combat damage to a player, it deals that much damage to each creature that player controls.', do: [{ damageTheirCreatures: true }] }] }),
  'Jadar, Ghoulcaller of Nephalia': full({ triggers: [{ on: 'yourEndStep', if: { controlNone: 'creature.you.decayed' }, text: 'At the beginning of your end step, if you control no creatures with decayed, create a 2/2 black Zombie creature token with decayed.', do: [{ createToken: { name: 'Zombie', pt: [2, 2], colors: ['B'], types: 'Token Creature — Zombie', keywords: ['decayed'], text: 'Decayed' } }] }] }),
  'Aven Mindcensor': full({ static: [{ opponentsSearchTop: 4 }] }),
  Vigor: full({ static: [{ othersDamageAsCounters: true }], shuffleIntoLibrary: true }),
  'Chronicle of Victory': full({
    chooseType: true,
    static: [{ anthem: [2, 2], filter: 'creature.you.chosenType' }, { grant: ['first strike', 'trample'], filter: 'creature.you.chosenType' }],
    triggers: [{ on: 'youCastSpell', spell: 'spell.chosenType', text: 'Whenever you cast a spell of the chosen type, draw a card.', do: [{ draw: 1 }] }],
  }),
  'Alexios, Deimos of Kosmos': full({
    cantBeSacrificed: true, cantAttackOwner: true,
    static: [{ grant: ['attacksEachCombat'], filter: 'creature.self' }],
    triggers: [{ on: 'eachUpkeep', text: 'At the beginning of each player’s upkeep, that player gains control of Alexios, untaps it, and puts a +1/+1 counter on it. It gains haste until end of turn.', do: [{ alexios: true }] }],
  }),
  'Flare of Malice': full({
    sacrificeAlt: { alt: 'flare', filter: 'creature.you.nontoken.black', n: 1, label: 'nontoken black creature' },
    spell: [{ text: 'Each opponent sacrifices a creature or planeswalker with the greatest mana value among creatures and planeswalkers they control.', do: [{ sacrificeEach: { filter: 'permanent.greatestMvOwn', n: 1, label: 'creature or planeswalker with the greatest mana value' }, to: 'eachOpponent' }] }],
  }),
  'Whir of Invention': full({ spell: [{ text: 'Search your library for an artifact card with mana value X or less, put it onto the battlefield, then shuffle.', do: [{ search: { type: 'Artifact', mvLe: { forEach: 'X' }, to: 'battlefield' } }] }] }),
  'Thassa, Deep-Dwelling': full({
    static: [{ devotionCreature: { colors: ['U'], n: 5 }, filter: 'self' }],
    triggers: [{ on: 'yourEndStep', target: 'creature.you.other', upTo: 1, text: 'At the beginning of your end step, exile up to one other target creature you control, then return that card to the battlefield under your control.', do: [{ blink: true }] }],
    activated: [{ cost: '{3}{U}', target: 'creature.other', text: '{3}{U}: Tap another target creature.', do: [{ tap: true }] }],
  }),
  Endurance: full({ triggers: [
    { on: 'etb', target: 'player', upTo: 1, text: 'When this creature enters, up to one target player puts all the cards from their graveyard on the bottom of their library in a random order.', do: [{ yardUnderLibrary: true }] },
    { on: 'etb', if: 'evoked', text: 'Evoked: sacrifice this creature.', do: [{ sacrifice: 'self' }] },
  ] }),
  'Sword of Fire and Ice': full({
    static: [{ anthem: [2, 2], filter: 'creature.equipped' }, { grant: ['protection from red', 'protection from blue'], filter: 'creature.equipped' }],
    triggers: [{ on: 'combatDamagePlayer', who: 'equipped', target: 'any', text: 'Whenever equipped creature deals combat damage to a player, this Equipment deals 2 damage to any target and you draw a card.', do: [{ damage: 2, to: 'target' }, { draw: 1, to: 'you' }] }],
  }),
  Persist: full({ spell: [{ target: 'card.creature.nonLegendary.yourGraveyard', text: 'Return target nonlegendary creature card from your graveyard to the battlefield with a -1/-1 counter on it.', do: [{ reanimate: { minus: 1 } }] }] }),
  'Mahadi, Emporium Master': full({ triggers: [{ on: 'yourEndStep', text: 'At the beginning of your end step, create a Treasure token for each creature that died this turn.', do: [{ createToken: { kind: 'Treasure', n: { forEach: 'creaturesDiedThisTurn' } } }] }] }),
  'Wandering Archaic': full({ triggers: [{ on: 'opponentCastSpell', spell: ['spell.Instant', 'spell.Sorcery'], text: 'Whenever an opponent casts an instant or sorcery spell, they may pay {2}. If they don’t, you may copy that spell. You may choose new targets for the copy.', do: [{ copyUnlessPaid: 2 }] }] }),
  'Explore the Vastlands': full({ spell: [{ text: 'Each player looks at the top five cards of their library and may take a land card and/or an instant or sorcery card from among them; the rest go to the bottom. Each player gains 3 life.', do: [{ exploreVastlands: true }] }] }),
  'Scroll Rack': full({ activated: [{ cost: '{1}, {T}', text: '{1}, {T}: Exile any number of cards from your hand face down. Put that many cards from the top of your library into your hand. Then put the exiled cards on top of your library in any order.', do: [{ scrollRack: true }] }] }),
  'Ulamog, the Ceaseless Hunger': full({ triggers: [
    { on: 'castSelf', target: 'permanent', count: 2, text: 'When you cast this spell, exile two target permanents.', do: [{ exile: true }] },
    { on: 'attacks', text: 'Whenever Ulamog attacks, defending player exiles the top twenty cards of their library.', do: [{ exileLibraryTop: 20 }] },
  ] }),
  'Kiki-Jiki, Mirror Breaker': full({ activated: [{ cost: '{T}', target: 'creature.you.nonLegendary', text: '{T}: Create a token that’s a copy of target nonlegendary creature you control, except it has haste. Sacrifice it at the beginning of the next end step.', do: [{ copyToken: 1, to: 'target', haste: true, sacAtEnd: true }] }] }),
  'Mikaeus, the Unhallowed': full({
    static: [{ anthem: [1, 1], filter: 'creature.you.other.nonHuman' }, { grant: ['undying'], filter: 'creature.you.other.nonHuman' }],
    triggers: [{ on: 'creatureDamagesYou', filter: 'creature.Human', text: 'Whenever a Human deals damage to you, destroy it.', do: [{ destroyDealer: true }] }],
  }),
  'Awaken the Woods': full({ spell: [{ text: 'Create X 1/1 green Forest Dryad land creature tokens.', do: [{ createToken: { name: 'Forest Dryad', pt: [1, 1], colors: ['G'], types: 'Token Land Creature — Forest Dryad', keywords: [], text: '', n: { forEach: 'X' } } }] }] }),
  'Simic Ascendancy': full({
    activated: [{ cost: '{1}{G}{U}', target: 'creature.you', text: '{1}{G}{U}: Put a +1/+1 counter on target creature you control.', do: [{ addCounter: 1 }] }],
    triggers: [
      { on: 'countersPut', kind: '+1/+1', who: 'creature.you', text: 'Whenever one or more +1/+1 counters are put on a creature you control, put that many growth counters on this enchantment.', do: [{ addCounter: { n: { forEach: 'eventN' }, kind: 'growth' }, to: 'self' }] },
      { on: 'yourUpkeep', if: { ability: { selfCountersAtLeast: { kind: 'growth', n: 20 } } }, text: 'At the beginning of your upkeep, if this enchantment has twenty or more growth counters on it, you win the game.', do: [{ winGame: true }] },
    ],
  }),
  'Ad Nauseam': full({ spell: [{ text: 'Reveal the top card of your library and put that card into your hand. You lose life equal to its mana value. You may repeat this process any number of times.', do: [{ adNauseam: true }] }] }),
  'The Water Crystal': full({
    static: [{ costLess: 1, color: 'U' }, { opponentsMillMore: 4 }],
    activated: [{ cost: '{4}{U}{U}, {T}', text: '{4}{U}{U}, {T}: Each opponent mills cards equal to the number of cards in your hand.', do: [{ mill: { forEach: 'hand' }, to: 'eachOpponent' }] }],
  }),
  "Sephara, Sky's Blade": full({ tapAlt: { cost: '{W}', filter: 'creature.you.flying', n: 4, label: 'four untapped creatures with flying' }, static: [{ grant: ['indestructible'], filter: 'creature.you.other.flying' }] }),
  'Dolmen Gate': full({ static: [{ preventCombatToAttacking: 'creature.you' }] }),
};
