// The seventh batch of the most-played Commander cards that still needed a hand-written script (ranked 1,362 to 1,501, 31 Dec 2026).
const full = (s) => ({ status: 'full', ...s });
const TREASURE = { createToken: { kind: 'Treasure', n: 1 } };
const KEEP_MANY = ['reach', 'trample', 'hexproof', 'indestructible'].map((k) => ({ grantKeyword: k, to: 'target' }));

export const WIDEN7_SCRIPTS = {
  'Keeper of the Accord': full({ triggers: [
    { on: 'eachEndStep', if: { ability: { eventPlayerMore: 'creature' } }, text: 'At the beginning of each opponent’s end step, if that player controls more creatures than you, create a 1/1 white Soldier creature token.', do: [{ createToken: { name: 'Soldier', pt: [1, 1], colors: ['W'], types: 'Token Creature — Soldier', keywords: [], text: '' } }] },
    { on: 'eachEndStep', if: { ability: { eventPlayerMore: 'land' } }, may: true, text: 'At the beginning of each opponent’s end step, if that player controls more lands than you, you may search your library for a basic Plains card, put it onto the battlefield tapped, then shuffle.', do: [{ search: { type: 'Basic Plains', to: 'battlefield', tapped: true } }] },
  ] }),
  'The Eternity Elevator': full({ station: { creatureAt: null }, static: [{ grantManaPer: 'charge', filter: 'permanent.self', if: { selfCounters: { kind: 'charge', n: 20 } } }] }),
  'Muraganda Raceway': full({ static: [{ grantMana: 'CC', filter: 'permanent.self', if: { ability: { maxSpeed: true } } }] }),
  'Giver of Runes': full({ activated: [{ cost: '{T}', target: 'creature.you.other', text: '{T}: Another target creature you control gains protection from colorless or from the color of your choice until end of turn.', do: [{ protectRune: true, to: 'target' }] }] }),
  'Kinnan, Bonder Prodigy': full({
    static: [{ landManaExtra: 'produced', nonland: true }],
    activated: [{ cost: '{5}{G}{U}', text: '{5}{G}{U}: Look at the top five cards of your library. You may put a non-Human creature card from among them onto the battlefield. Put the rest on the bottom of your library in a random order.', do: [{ kinnanDig: 5 }] }],
  }),
  'Teysa Karlov': full({ again7: 'dying', static: [{ grant: ['vigilance', 'lifelink'], filter: 'creature.you.token' }] }),
  'Faith & Grief': full({ spell: [{ target: 'card.Artifact/Enchantment.yourGraveyard', upTo: 2, text: 'Return up to two target artifact and/or enchantment cards from your graveyard to your hand.', do: [{ toHand: true }] }] }),
  'All Will Be One': full({ triggers: ['countersPut', 'youPutOtherCounters'].map((on) => ({ on, ...(on === 'countersPut' && { who: 'permanent', orSelf: true, byYou: true }), target: 'opponent|creature|planeswalker.notYou', text: 'Whenever you put one or more counters on a permanent or player, this enchantment deals that much damage to target opponent, creature an opponent controls, or planeswalker an opponent controls.', do: [{ damage: { forEach: 'eventN' }, to: 'target' }] })) }),
  'Ouroboroid': full({ triggers: [{ on: 'yourCombat', text: 'At the beginning of combat on your turn, put X +1/+1 counters on each creature you control, where X is this creature’s power.', do: [{ addCounter: { n: { forEach: 'selfPower' } }, to: 'all:creature.you' }] }] }),
  'Exploration Broodship': full({
    station: { creatureAt: 8 },
    static: [
      { extraLands: 1, if: { selfCounters: { kind: 'charge', n: 3 } } },
      { grant: ['flying'], filter: 'permanent.self', if: { selfCounters: { kind: 'charge', n: 8 } } },
      { castYardForLand: true, if: { selfCounters: { kind: 'charge', n: 8 } } },
    ],
  }),
  "Brass's Bounty": full({ spell: [{ text: 'For each land you control, create a Treasure token.', do: [{ createToken: { kind: 'Treasure', n: { forEach: 'land.you' } } }] }] }),
  'Priest of Forgotten Gods': full({ activated: [{ cost: '{T}', sacrificeCost: 'creature.you.other', sacrificeN: 2, target: 'player', upTo: 9, text: '{T}, Sacrifice two other creatures: Any number of target players each lose 2 life and sacrifice a creature of their choice. You add {B}{B} and draw a card.', do: [{ loseLife: 2, to: 'target' }, { sacrificeEach: { filter: 'creature.you', n: 1, label: 'creature' }, to: 'target' }, { addMana: '{B}{B}' }, { draw: 1, to: 'you' }] }] }),
  'Rootborn Defenses': full({ spell: [{ text: 'Populate. Creatures you control gain indestructible until end of turn.', do: [{ populate: true }, { grantKeyword: 'indestructible', to: 'all:creature.you' }] }] }),
  'Ulamog, the Infinite Gyre': full({ triggers: [
    { on: 'castSelf', target: 'permanent', text: 'When you cast this spell, destroy target permanent.', do: [{ destroy: true }] },
    { on: 'selfToGraveyard', text: 'When Ulamog is put into a graveyard from anywhere, its owner shuffles their graveyard into their library.', do: [{ shuffleGraveyardIn: true, to: 'you' }] },
  ] }),
  'Crime Novelist': full({ triggers: [{ on: 'youSacrifice', filter: 'artifact', text: 'Whenever you sacrifice an artifact, put a +1/+1 counter on this creature and add {R}.', do: [{ addCounter: 1, to: 'self' }, { addMana: '{R}' }] }] }),
  "Avatar's Wrath": full({ spell: [{ target: 'creature', upTo: 1, text: 'Choose up to one target creature, then airbend all other creatures. Until your next turn, your opponents can’t cast spells from anywhere other than their hands. Exile Avatar’s Wrath.', do: [{ airbendOthers: true }, { emblem: { untilYourTurn: true, text: 'Until your next turn, your opponents can’t cast spells from anywhere other than their hands.', static: [{ opponentsCastFromHandOnly: true }] } }, { exileSelfSpell: true }] }] }),
  "Agatha's Soul Cauldron": full({
    static: [{ anyManaForAbilities: 'creature.you' }],
    grantBorrowed: { filter: 'creature.you.plusCounter', from: 'exiled', only: 'exiled.creature', mana: true },
    activated: [{ cost: '{T}', target: 'card', text: '{T}: Exile target card from a graveyard. When a creature card is exiled this way, put a +1/+1 counter on target creature you control.', do: [{ soulCauldron: true }] }],
  }),
  'Electrodominance': full({ spell: [{ target: 'any', text: 'Electrodominance deals X damage to any target. You may cast a spell with mana value X or less from your hand without paying its mana cost.', do: [{ damage: { forEach: 'X' } }, { castFromHandFree: { mvLe: { forEach: 'X' } } }] }] }),
  'Crawlspace': full({ static: [{ attackersMax: 2 }] }),
  'Carpet of Flowers': full({ triggers: [{ on: 'yourMain', if: { ability: { carpetUnused: true } }, target: 'opponent', text: 'At the beginning of each of your main phases, if you haven’t added mana with this ability this turn, you may add X mana of any one color, where X is the number of Islands target opponent controls.', do: [{ carpetMana: true }] }] }),
  'Stridehangar Automaton': full({ plusThopter: true, static: [{ anthem: [1, 1], filter: 'creature.you.Thopter' }] }),
  'Courser of Kruphix': full({
    static: [{ revealTop: true }, { playLandsFrom: 'libraryTop' }],
    triggers: [{ on: 'landYouControlEnters', text: 'Landfall — Whenever a land you control enters, you gain 1 life.', do: [{ gainLife: 1 }] }],
  }),
  'Wave Goodbye': full({ spell: [{ text: 'Return each creature without a +1/+1 counter on it to its owner’s hand.', do: [{ toHand: true, to: 'all:creature.noPlus' }] }] }),
  'Misdirection': full({ exileInstead: { n: 1, color: 'U', label: 'a blue card' }, spell: [{ target: 'spell.oneTarget', text: 'Change the target of target spell with a single target.', do: [{ newTargets: true }] }] }),
  'Altar of the Brood': full({ triggers: [{ on: 'etb', who: 'permanent.you.other', text: 'Whenever another permanent you control enters, each opponent mills a card.', do: [{ mill: 1, to: 'eachOpponent' }] }] }),
  'Bonehoard Dracosaur': full({ triggers: [{ on: 'yourUpkeep', text: 'At the beginning of your upkeep, exile the top two cards of your library. You may play them this turn. If you exiled a land card this way, create a 3/1 red Dinosaur creature token. If you exiled a nonland card this way, create a Treasure token.', do: [{ dracosaur: 2 }] }] }),
  'Waterlogged Teachings': full({ spell: [{ text: 'Search your library for an instant card or a card with flash, reveal it, put it into your hand, then shuffle.', do: [{ search: { either: [{ type: 'Instant' }, { keyword: 'flash' }], label: 'an instant card or a card with flash', to: 'hand' } }] }] }),
  'Thousand-Year Storm': full({ triggers: [{ on: 'youCastSpell', spell: ['spell.Instant', 'spell.Sorcery'], text: 'Whenever you cast an instant or sorcery spell, copy it for each other instant and sorcery spell you’ve cast before it this turn. You may choose new targets for the copies.', do: [{ yearStorm: { forEach: 'widen7:spellsBefore' } }] }] }),
  'Adagia, Windswept Bastion': full({
    entersTapped: true, station: { creatureAt: null },
    activated: [{ cost: '{3}{W}, {T}', speed: 'sorcery', activeIf: { selfCounters: { kind: 'charge', n: 12 } }, activeIfText: 'only with twelve or more charge counters on it', target: 'artifact|enchantment.you', text: '{3}{W}, {T}: Create a token that’s a copy of target artifact or enchantment you control, except it’s legendary. Activate only as a sorcery.', do: [{ copyToken: 1, to: 'target', addSub: 'Legendary' }] }],
  }),
  'Ghostly Pilferer': full({
    triggers: [
      { on: 'becomesUntapped', text: 'Whenever this creature becomes untapped, you may pay {2}. If you do, draw a card.', do: [{ mayPay: '{2}', mark: 'paid' }, { draw: 1, ifMarked: 'paid' }] },
      { on: 'opponentCasts', if: { eventNotFrom: 'hand' }, text: 'Whenever an opponent casts a spell from anywhere other than their hand, draw a card.', do: [{ draw: 1 }] },
    ],
    activated: [{ cost: '', discardCost: true, text: 'Discard a card: This creature can’t be blocked this turn.', do: [{ grantKeyword: 'unblockable', to: 'self' }] }],
  }),
  'No Mercy': full({ triggers: [{ on: 'creatureDamagesYou', text: 'Whenever a creature deals damage to you, destroy it.', do: [{ destroyDealer: true }] }] }),
  'Rings of Brighthearth': full({ triggers: [{ on: 'youActivate', text: 'Whenever you activate an ability, if it isn’t a mana ability, you may pay {2}. If you do, copy that ability. You may choose new targets for the copy.', do: [{ mayPay: '{2}', mark: 'paid' }, { copyEventAbility: true, ifMarked: 'paid' }] }] }),
  'Forensic Gadgeteer': full({
    triggers: [{ on: 'youCastSpell', spell: ['spell.Artifact'], text: 'Whenever you cast an artifact spell, investigate.', do: [{ createToken: { kind: 'Clue', n: 1 } }] }],
    static: [{ abilityLess: { filter: 'artifact.you', n: 1, min: 1 } }],
  }),
  "Legolas's Quick Reflexes": full({ spell: [{ target: 'creature', text: 'Untap target creature. Until end of turn, it gains reach, hexproof, and “Whenever this creature becomes tapped, it deals damage equal to its power to up to one target creature.”', do: [
    { tap: false }, { grantKeyword: 'reach' }, { grantKeyword: 'hexproof' },
    { grantTriggerEot: { on: 'becomesTapped', target: 'creature', upTo: 1, text: 'Whenever this creature becomes tapped, it deals damage equal to its power to up to one target creature.', do: [{ damage: { forEach: 'selfPower' }, to: 'target' }] }, to: 'target' },
  ] }] }),
  "Lae'zel, Vlaakith's Champion": full({ static: [{ counterMore: { plus: 1, byYou: true, onYou: true }, filter: 'creature.you or planeswalker.you' }] }),
  'Echoes of Eternity': full({ again7: 'colorless', triggers: [{ on: 'youCastSpell', spell: ['spell.colorless'], text: 'Whenever you cast a colorless spell, copy it. You may choose new targets for the copy.', do: [{ copyEventSpellN: 1 }] }] }),
  'Feign Death': full({ spell: [{ target: 'creature', text: 'Until end of turn, target creature gains “When this creature dies, return it to the battlefield tapped under its owner’s control with a +1/+1 counter on it.”', do: [{ watchDies: { which: 0, text: 'Return it to the battlefield tapped under its owner’s control with a +1/+1 counter on it.', do: [{ returnDiedCounter: true }] } }] }] }),
  'Iroas, God of Victory': full({ static: [{ devotionCreature: { colors: ['R', 'W'], n: 7 }, filter: 'self' }, { grant: ['menace'], filter: 'creature.you' }, { preventToAttacking: true }] }),
  'Cloud, Midgar Mercenary': full({ again7: 'equipped', triggers: [{ on: 'etb', text: 'When Cloud enters, search your library for an Equipment card, reveal it, put it into your hand, then shuffle.', do: [{ search: { type: 'Equipment', to: 'hand' } }] }] }),
  'Guide of Souls': full({ triggers: [
    { on: 'etb', who: 'creature.you.other', text: 'Whenever another creature you control enters, you gain 1 life and get {E}.', do: [{ gainLife: 1 }, { getEnergy: 1 }] },
    { on: 'youAttack', text: 'Whenever you attack, you may pay {E}{E}{E}. When you do, put two +1/+1 counters and a flying counter on target attacking creature. It becomes an Angel in addition to its other types.', do: [{ mayPay: '{E}{E}{E}', mark: 'paid' }, { reflex: { target: 'creature.attacking', text: 'Put two +1/+1 counters and a flying counter on target attacking creature. It becomes an Angel in addition to its other types.', do: [{ addCounter: 2 }, { addCounter: { n: 1, kind: 'flying' } }, { addTypesTarget: ['Angel'] }] }, ifMarked: 'paid' }] },
  ] }),
  'Shatterskull Smashing': full({ spell: [{ target: 'creature|planeswalker', upTo: 2, text: 'Shatterskull Smashing deals X damage divided as you choose among up to two target creatures and/or planeswalkers. If X is 6 or more, it deals twice X damage divided as you choose among them instead.', do: [{ damageSplit: { forEach: 'widen7:smash' } }] }] }),
  'Delayed Blast Fireball': full({ spell: [{ text: 'Delayed Blast Fireball deals 2 damage to each opponent and each creature they control. If this spell was cast from exile, it deals 5 damage to each opponent and each creature they control instead.', do: [{ damage: { forEach: 'widen7:blast' }, to: 'eachOpponent' }, { damage: { forEach: 'widen7:blast' }, to: 'all:creature.notYou' }] }] }),
  'Fake Your Own Death': full({ spell: [{ target: 'creature', text: 'Until end of turn, target creature gets +2/+0 and gains “When this creature dies, return it to the battlefield tapped under its owner’s control and you create a Treasure token.”', do: [{ pump: [2, 0] }, { watchDies: { which: 0, text: 'Return it to the battlefield tapped under its owner’s control and you create a Treasure token.', do: [{ returnDied: 'battlefieldTapped' }, TREASURE] } }] }] }),
  'Isshin, Two Heavens as One': full({ again7: 'attacking' }),
  'Gifts Ungiven': full({ spell: [{ target: 'opponent', text: 'Search your library for up to four cards with different names and reveal them. Target opponent chooses two of those cards. Put the chosen cards into your graveyard and the rest into your hand. Then shuffle.', do: [{ giftsUngiven: true }] }] }),
  'Rankle, Master of Pranks': full({ triggers: [{ on: 'combatDamagePlayer', chooseUpTo: 3, text: 'Whenever Rankle deals combat damage to a player, choose any number', modes: [
    { text: 'Each player discards a card.', do: [{ discard: 1, to: 'eachPlayer' }] },
    { text: 'Each player loses 1 life and draws a card.', do: [{ loseLife: 1, to: 'eachPlayer' }, { draw: 1, to: 'eachPlayer' }] },
    { text: 'Each player sacrifices a creature of their choice.', do: [{ sacrificeEach: { filter: 'creature.you', n: 1, label: 'creature' }, to: 'eachPlayer' }] },
  ] }] }),
  'Fling': full({ additional: { sacrifice: 'creature.you' }, spell: [{ target: 'any', text: 'Fling deals damage equal to the sacrificed creature’s power to any target.', do: [{ damage: { forEach: 'sacrificed:power' } }] }] }),
  'Dark Deal': full({ spell: [{ text: 'Each player discards all the cards in their hand, then draws that many cards minus one.', do: [{ darkDeal: true }] }] }),
  'Deadeye Navigator': full({
    triggers: [{ on: 'etb', who: 'creature.you', orSelf: true, if: { ability: { unpaired: true } }, text: 'Soulbond: you may pair this creature with another unpaired creature when either enters.', do: [{ soulbond: true }] }],
    static: [{ filter: 'creature.you.soulPair', grantActivated: { cost: '{1}{U}', text: '{1}{U}: Exile this creature, then return it to the battlefield under your control.', do: [{ blinkSource: true }] } }],
  }),
  'Flare of Denial': full({ sacrificeAlt: { alt: 'flare', filter: 'creature.you.nontoken.blue', n: 1, label: 'a nontoken blue creature' }, spell: [{ target: 'spell', text: 'Counter target spell.', do: [{ counter: true }] }] }),
  'Fauna Shaman': full({ activated: [{ cost: '{G}, {T}', discardCost: true, discardType: 'Creature', text: '{G}, {T}, Discard a creature card: Search your library for a creature card, reveal it, put it into your hand, then shuffle.', do: [{ search: { type: 'Creature', to: 'hand' } }] }] }),
  'Eldrazi Monument': full({
    static: [{ anthem: [1, 1], filter: 'creature.you' }, { grant: ['flying', 'indestructible'], filter: 'creature.you' }],
    triggers: [{ on: 'yourUpkeep', text: 'At the beginning of your upkeep, sacrifice a creature. If you can’t, sacrifice this artifact.', do: [{ sacrifice: 'self', onlyIf: { controlNone: 'creature.you' } }, { sacrificeEach: { filter: 'creature.you', n: 1, label: 'creature' }, to: 'you' }] }],
  }),
  'Triskaidekaphile': full({
    static: [{ noMaxHandSize: true }],
    triggers: [{ on: 'yourUpkeep', if: { ability: { handExactly: 13 } }, text: 'At the beginning of your upkeep, if you have exactly thirteen cards in your hand, you win the game.', do: [{ winGame: true }] }],
    activated: [{ cost: '{3}{U}', text: '{3}{U}: Draw a card.', do: [{ draw: 1 }] }],
  }),
  'Resourceful Defense': full({
    triggers: [{ on: 'leaves', who: 'permanent.you', orSelf: true, if: { ability: { eventHadCounters: true } }, target: 'permanent.you', text: 'Whenever a permanent you control leaves the battlefield, if it had counters on it, put those counters on target permanent you control.', do: [{ countersFromEvent: true }] }],
    activated: [{ cost: '{4}{W}', target: 'permanent.you.withCounter', target2: 'permanent.you', text: '{4}{W}: Move any number of counters from target permanent you control onto a second target permanent you control.', do: [{ moveCounters: true }] }],
  }),
  "Long River's Pull": full({ gift: 'card', spell: [{ target: 'spell.creature', kickedTarget: 'spell', text: 'Counter target creature spell. If the gift was promised, instead counter target spell.', do: [{ giveGift: 'card' }, { counter: true }] }] }),
  'Dark Depths': full({
    entersWith: { ice: 10 },
    activated: [{ cost: '{3}', text: '{3}: Remove an ice counter from Dark Depths.', do: [{ takeCounters: { kind: 'ice', n: 1 } }] }],
    stateTrigger: { if: { selfCounters: { kind: 'ice', atMost: 0 } }, text: 'When Dark Depths has no ice counters on it, sacrifice it. If you do, create Marit Lage, a legendary 20/20 black Avatar creature token with flying and indestructible.', do: [{ maritLage: true }] },
  }),
  'Obscuring Haze': full({ spell: [{ text: 'Prevent all damage that would be dealt this turn by creatures your opponents control.', do: [{ haze: true }] }] }),
  'Disciple of Bolas': full({ triggers: [{ on: 'etb', text: 'When this creature enters, sacrifice another creature. You gain X life and draw X cards, where X is that creature’s power.', do: [{ sacrificeEach: { filter: 'creature.you.other', n: 1, label: 'creature' }, to: 'you' }, { gainLife: { forEach: 'sacrificed:power' } }, { draw: { forEach: 'sacrificed:power' } }] }] }),
  "Gaea's Gift": full({ spell: [{ target: 'creature.you', text: 'Put a +1/+1 counter on target creature you control. It gains reach, trample, hexproof, and indestructible until end of turn.', do: [{ addCounter: 1 }, ...KEEP_MANY] }] }),
  'Invasion of Ikoria': full({ triggers: [{ on: 'etb', text: 'When this Siege enters, search your library and/or graveyard for a non-Human creature card with mana value X or less and put it onto the battlefield. If you search your library this way, shuffle.', do: [{ ikoriaSearch: { forEach: 'X' } }] }] }),
  'Zilortha, Apex of Ikoria': full({ static: [{ assignUnblocked: true, filter: 'creature.you.nonHuman' }] }),
  'Elixir of Immortality': full({ activated: [{ cost: '{2}, {T}', text: '{2}, {T}: You gain 5 life. Shuffle this artifact and your graveyard into their owner’s library.', do: [{ gainLife: 5 }, { elixirShuffle: true }] }] }),
  'Odric, Lunarch Marshal': full({ triggers: [{ on: 'eachCombat', text: 'At the beginning of each combat, creatures you control gain first strike until end of turn if a creature you control has first strike. The same is true for flying, deathtouch, double strike, haste, hexproof, indestructible, lifelink, menace, reach, skulk, trample, and vigilance.', do: [{ shareListed: ['first strike', 'flying', 'deathtouch', 'double strike', 'haste', 'hexproof', 'indestructible', 'lifelink', 'menace', 'reach', 'skulk', 'trample', 'vigilance'] }] }] }),
  'Ancient Silver Dragon': full({ triggers: [{ on: 'combatDamagePlayer', text: 'Whenever this creature deals combat damage to a player, roll a d20. Draw cards equal to the result. You have no maximum hand size for the rest of the game.', do: [{ rollDie: 20 }, { draw: { forEach: 'lastRoll' } }, { handForever: true }] }] }),
  'Sneak Attack': full({ activated: [{ cost: '{R}', text: '{R}: You may put a creature card from your hand onto the battlefield. That creature gains haste. Sacrifice the creature at the beginning of the next end step.', do: [{ sneakIn: true }] }] }),
};
