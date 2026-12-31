// The eighth batch of the most-played Commander cards that still needed a hand-written script (ranked 1,502 to 1,661, 31 Dec 2026).
const full = (s) => ({ status: 'full', ...s });
const token = (name, pt, colors, types, keywords = [], text = '') => ({ name, pt, colors, types: `Token ${types}`, keywords, text });
const TREASURE = { createToken: { kind: 'Treasure', n: 1 } };
const FEROCIOUS = { control: 'creature.you.power4' };
const magecraft = (text, does) => ['youCastSpell', 'youCopySpell'].map((on) => ({ on, spell: ['spell.Instant', 'spell.Sorcery'], text, do: does }));
const siege = (a, b) => ({ on: 'etb', text: `As this enchantment enters, choose ${a} or ${b}.`, modes: [a, b].map((x) => ({ text: x, do: [{ setSiege: x }] })) });
const levelUp = (cost, to) => ({ cost, speed: 'sorcery', activeIf: { levelIs: to - 1 }, activeIfText: to === 2 ? 'it is already level 2 or higher' : `it needs to be level ${to - 1}`, text: `${cost}: Level ${to}`, do: [{ levelUp: to }] });

export const WIDEN8_SCRIPTS = {
  // ---- mana, lands and casting ----
  'Vedalken Orrery': full({ static: [{ flashFor: '[A-Z][a-z]+' }] }),
  'Insidious Roots': full({ static: [{ grantMana: 'any', filter: 'creature.you.token' }], triggers: [
    { on: 'creatureCardLeavesYourGraveyard', batch: true, text: 'Whenever one or more creature cards leave your graveyard, create a 0/1 green Plant creature token, then put a +1/+1 counter on each Plant you control.', do: [{ createToken: token('Plant', [0, 1], ['G'], 'Creature — Plant') }, { addCounter: 1, to: 'all:permanent.you.Plant' }] },
  ] }),
  'Rites of Flourishing': full({ static: [{ extraLandsAll: 1 }], triggers: [
    { on: 'eachDrawStep', text: 'At the beginning of each player’s draw step, that player draws an additional card.', do: [{ draw: 1, to: 'activePlayer' }] },
  ] }),
  'Twitching Doll': full({ tapCounter: 'nest', activated: [
    { cost: '{T}, sacrifice', speed: 'sorcery', text: '{T}, Sacrifice this creature: Create a 2/2 green Spider creature token with reach for each counter on this creature. Activate only as a sorcery.', do: [{ createToken: { ...token('Spider', [2, 2], ['G'], 'Creature — Spider', ['reach'], 'Reach'), n: { forEach: 'widen8:allCounters' } } }] },
  ] }),
  'The Grey Havens': full({ triggers: [{ on: 'etb', text: 'When The Grey Havens enters, scry 1.', do: [{ scry: 1 }] }] }),
  'Fomori Vault': full({ activated: [{ cost: '{3}, {T}', discardCost: true, text: '{3}, {T}, Discard a card: Look at the top X cards of your library, where X is the number of artifacts you control. Put one of those cards into your hand and the rest on the bottom of your library in a random order.', do: [{ dig: { n: { forEach: 'artifact.you' }, kinds: [[]], to: 'hand', rest: 'bottom', must: true } }] }] }),
  'Horizon Explorer': full({ static: [{ landsEnterUntapped: true }], triggers: [{ on: 'youAttackPlayer', text: 'Whenever you attack a player, create a Lander token.', do: [{ createToken: { kind: 'Lander', n: 1 } }] }] }),
  'Case of the Locked Hothouse': full({ static: [{ extraLands: 1 }, { seeTop: true, if: { ability: { solved: true } } }, { playLandsFrom: 'libraryTop', if: { ability: { solved: true } } }, { castFromTop: { type: '(?:Creature|Enchantment)' }, if: { ability: { solved: true } } }], triggers: [
    { on: 'yourEndStep', if: { ability: { unsolvedWith: { filter: 'land.you', n: 7 } } }, text: 'To solve — You control seven or more lands. (If unsolved, solve at the beginning of your end step.)', do: [{ solve: true }] },
  ] }),
  'Cultivator Colossus': full({ cdaPt: { count: 'land.you' }, triggers: [{ on: 'etb', text: 'When this creature enters, you may put a land card from your hand onto the battlefield tapped. If you do, draw a card and repeat this process.', do: [{ cultivate: true }] }] }),
  'Planar Genesis': full({ spell: [{ text: 'Look at the top four cards of your library. You may put a land card from among them onto the battlefield tapped. If you don’t, put a card from among them into your hand. Put the rest on the bottom of your library in a random order.', do: [{ planarGenesis: 4 }] }] }),
  'Morophon, the Boundless': full({ chooseType: true, static: [{ wubrgLess: true }, { anthem: [1, 1], filter: 'creature.you.other.chosenType' }] }),
  'Void Winnower': full({ static: [{ noEvenSpells: true }, { blockerCant: 'creature.notYou.mvEven', filter: 'permanent', why: "can't be blocked by creatures with even mana values (Void Winnower)" }] }),

  // ---- creatures ----
  'Miirym, Sentinel Wyrm': full({ triggers: [{ on: 'etb', who: 'permanent.you.other.nontoken.Dragon', text: 'Whenever another nontoken Dragon you control enters, create a token that’s a copy of it, except the token isn’t legendary.', do: [{ copyToken: 1, to: 'eventObject', notLegendary: true }] }] }),
  'Meren of Clan Nel Toth': full({ triggers: [
    { on: 'dies', who: 'creature.you.other', text: 'Whenever another creature you control dies, you get an experience counter.', do: [{ playerCounters: { kind: 'experience', n: 1 } }] },
    { on: 'yourEndStep', target: 'card.creature.yourGraveyard', text: 'At the beginning of your end step, choose target creature card in your graveyard. If that card’s mana value is less than or equal to the number of experience counters you have, return it to the battlefield. Otherwise, put it into your hand.', do: [{ merenReturn: true }] },
  ] }),
  'Mazirek, Kraul Death Priest': full({ triggers: [{ on: 'anySacrificesOther', text: 'Whenever a player sacrifices another permanent, put a +1/+1 counter on each creature you control.', do: [{ addCounter: 1, to: 'all:creature.you' }] }] }),
  'Myrel, Shield of Argive': full({ static: [{ opponentsNoCastYourTurn: true }, ...['artifact', 'creature', 'enchantment'].map((t) => ({ grant: ['noActivate'], filter: `${t}.notYou`, if: { yourTurn: true } }))], triggers: [
    { on: 'attacks', text: 'Whenever Myrel attacks, create X 1/1 colorless Soldier artifact creature tokens, where X is the number of Soldiers you control.', do: [{ createToken: { ...token('Soldier', [1, 1], [], 'Artifact Creature — Soldier'), n: { forEach: 'permanent.you.Soldier' } } }] },
  ] }),
  'Archfiend of Depravity': full({ triggers: [{ on: 'eachEndStep', if: { ability: { notYourTurn: true } }, text: 'At the beginning of each opponent’s end step, that player chooses up to two creatures they control, then sacrifices the rest.', do: [{ keepCreatures: 2 }] }] }),
  'Monastery Mentor': full({ triggers: [{ on: 'youCastNoncreature', text: 'Whenever you cast a noncreature spell, create a 1/1 white Monk creature token with prowess.', do: [{ createToken: token('Monk', [1, 1], ['W'], 'Creature — Monk', ['prowess'], 'Prowess') }] }] }),
  'Ulamog, the Defiler': full({ entersWith: { '+1/+1': { forEach: 'widen8:exileMv' } }, triggers: [
    { on: 'castSelf', target: 'opponent', text: 'When you cast this spell, target opponent exiles the top half of their library, rounded up.', do: [{ exileHalfLibrary: true }] },
    { on: 'attacks', text: 'Annihilator X, where X is the number of +1/+1 counters on Ulamog.', do: [{ sacrificeEach: { filter: 'permanent', n: { forEach: 'selfCounters:+1/+1' }, label: 'permanent' }, to: 'defendingPlayer' }] },
  ] }),
  'World Shaper': full({ triggers: [
    { on: 'attacks', may: true, text: 'Whenever this creature attacks, you may mill three cards.', do: [{ mill: 3 }] },
    { on: 'dies', text: 'When this creature dies, return all land cards from your graveyard to the battlefield tapped.', do: [{ yardLandsBack: true }] },
  ] }),
  'Phelia, Exuberant Shepherd': full({ triggers: [{ on: 'attacks', target: 'permanent.nonLand.other', upTo: 1, text: 'Whenever Phelia attacks, exile up to one other target nonland permanent. At the beginning of the next end step, return that card to the battlefield under its owner’s control. If it entered under your control, put a +1/+1 counter on Phelia.', do: [{ sendAway: 'self' }] }] }),
  'Dour Port-Mage': full({ triggers: [{ on: 'leaves', who: 'creature.you.other', if: { ability: { leftAlive: true } }, batch: true, text: 'Whenever one or more other creatures you control leave the battlefield without dying, draw a card.', do: [{ draw: 1 }] }], activated: [
    { cost: '{1}{U}, {T}', target: 'creature.you.other', text: '{1}{U}, {T}: Return another target creature you control to its owner’s hand.', do: [{ toHand: true }] },
  ] }),
  'Rumor Gatherer': full({ triggers: [{ on: 'etb', who: 'creature.you.other', text: 'Alliance — Whenever another creature you control enters, scry 1. If this is the second time this ability has resolved this turn, draw a card instead.', do: [{ countResolves: 2, mark: 'second' }, { scry: 1, ifNotMarked: 'second' }, { draw: 1, ifMarked: 'second' }] }] }),
  'Creeping Bloodsucker': full({ triggers: [{ on: 'yourUpkeep', text: 'At the beginning of your upkeep, this creature deals 1 damage to each opponent. You gain life equal to the damage dealt this way.', do: [{ pingAndGain: 1 }] }] }),
  'Malcolm, Alluring Scoundrel': full({ triggers: [{ on: 'combatDamagePlayer', text: 'Whenever Malcolm deals combat damage to a player, put a chorus counter on it. Draw a card, then discard a card. If there are four or more chorus counters on Malcolm, you may cast the discarded card without paying its mana cost.', do: [{ chorus: 4 }] }] }),
  'Unstoppable Slasher': full({ triggers: [
    { on: 'combatDamagePlayer', text: 'Whenever this creature deals combat damage to a player, they lose half their life, rounded up.', do: [{ loseHalfLife: 'up', to: 'eventPlayer' }] },
    { on: 'dies', if: { ability: { not: { ability: { eventHadCounters: true } } } }, text: 'When this creature dies, if it had no counters on it, return it to the battlefield tapped under its owner’s control with two stun counters on it.', do: [{ backStunned: 2 }] },
  ] }),
  'Ashling, Flame Dancer': full({ static: [{ keepMana: 'R' }], triggers: magecraft('Magecraft — Discard a card, then draw a card. If this is the second time this ability has resolved this turn, Ashling deals 2 damage to each opponent and each creature they control. If it’s the third time, add {R}{R}{R}{R}.', [
    { countResolves: 2, mark: 'second' }, { countResolves: 3, mark: 'third' }, { discard: 1 }, { draw: 1 },
    { damage: 2, to: 'eachOpponent', ifMarked: 'second' }, { damage: 2, to: 'all:creature.notYou', ifMarked: 'second' }, { addMana: '{R}{R}{R}{R}', ifMarked: 'third' },
  ]) }),
  'Goblin Welder': full({ activated: [{ cost: '{T}', target: 'artifact.canWeld', target2: 'card.artifact.canWeld', weld: true, text: '{T}: Choose target artifact a player controls and target artifact card in that player’s graveyard. If both targets are still legal as this ability resolves, that player simultaneously sacrifices the artifact and returns the artifact card to the battlefield.', do: [{ weld: true }] }] }),
  'Consuming Aberration': full({ cdaPt: { count: 'card.opponentsGraveyard' }, triggers: [{ on: 'youCast', text: 'Whenever you cast a spell, each opponent reveals cards from the top of their library until they reveal a land card, then puts those cards into their graveyard.', do: [{ grindToLand: true }] }] }),
  'Alesha, Who Laughs at Fate': full({ triggers: [
    { on: 'attacks', text: 'Whenever Alesha attacks, put a +1/+1 counter on it.', do: [{ addCounter: 1, to: 'self' }] },
    { on: 'yourEndStep', if: { attackedWith: 1 }, target: 'card.creature.yourGraveyard.mvLeSource', text: 'Raid — At the beginning of your end step, if you attacked this turn, return target creature card with mana value less than or equal to Alesha’s power from your graveyard to the battlefield.', do: [{ reanimate: true }] },
  ] }),
  'Felidar Guardian': full({ triggers: [{ on: 'etb', target: 'permanent.you.other', may: true, text: 'When this creature enters, you may exile another target permanent you control, then return that card to the battlefield under its owner’s control.', do: [{ blinkOwner: true }] }] }),

  // ---- Equipment and Auras ----
  'Caduceus, Staff of Hermes': full({ static: [{ grant: ['lifelink'], filter: 'creature.equipped' }, { anthem: [5, 5], filter: 'creature.equipped', if: { lifeAtLeast: 30 } }, { grant: ['indestructible'], filter: 'creature.equipped', if: { lifeAtLeast: 30 } }, { preventToHost: true, if: { lifeAtLeast: 30 } }] }),
  'Lizard Blades': full({ static: [{ grant: ['double strike'], filter: 'creature.equipped' }] }),
  'Sting, the Glinting Dagger': full({ static: [{ anthem: [1, 1], filter: 'creature.equipped' }, { grant: ['haste'], filter: 'creature.equipped' }, { grant: ['first strike'], filter: 'creature.equipped.fightsOrcs' }], triggers: [
    { on: 'eachCombat', text: 'At the beginning of each combat, untap equipped creature.', do: [{ tap: false, to: 'attached' }] },
  ] }),
  'Eldrazi Conscription': full({ aura: 'creature', static: [{ anthem: [10, 10], filter: 'creature.enchanted' }, { grant: ['trample', 'annihilator 2'], filter: 'creature.enchanted' }] }),

  // ---- enchantments ----
  'Frostcliff Siege': full({ static: [{ anthem: [1, 0], filter: 'creature.you', if: { siege: 'Temur' } }, { grant: ['trample', 'haste'], filter: 'creature.you', if: { siege: 'Temur' } }], triggers: [
    siege('Jeskai', 'Temur'),
    { on: 'creaturesYouControlHitPlayer', if: { siege: 'Jeskai' }, text: 'Jeskai — Whenever one or more creatures you control deal combat damage to a player, draw a card.', do: [{ draw: 1 }] },
  ] }),
  'Tortured Existence': full({ activated: [{ cost: '{B}', discardCost: true, discardType: 'Creature', target: 'card.creature.yourGraveyard', text: '{B}, Discard a creature card: Return target creature card from your graveyard to your hand.', do: [{ toHand: true }] }] }),
  "Artist's Talent": full({ static: [{ costLess: 1, spells: '!Creature', if: { level: 2 } }, { noncombatPlus: 2, if: { level: 3 } }], activated: [levelUp('{2}{R}', 2), levelUp('{2}{R}', 3)], triggers: [
    { on: 'youCastNoncreature', may: true, text: 'Whenever you cast a noncreature spell, you may discard a card. If you do, draw a card.', do: [{ discard: 1, mark: 'paid' }, { draw: 1, ifMarked: 'paid' }] },
  ] }),
  'Renewed Solidarity': full({ chooseType: true, static: [{ anthem: [1, 0], filter: 'creature.you.chosenType' }], triggers: [
    { on: 'yourEndStep', text: 'At the beginning of your end step, for each token you control of the chosen type that entered this turn, create a token that’s a copy of it.', do: [{ copyToken: 1, to: 'all:permanent.you.token.chosenType.enteredThisTurn' }] },
  ] }),
  "Teval's Judgment": full({ triggers: [{ on: 'cardLeavesYourGraveyard', batch: true, modesOncePerTurn: true, text: 'Whenever one or more cards leave your graveyard, choose one that hasn’t been chosen this turn —', modes: [
    { text: 'Draw a card.', do: [{ draw: 1 }] },
    { text: 'Create a Treasure token.', do: [TREASURE] },
    { text: 'Create a 2/2 black Zombie Druid creature token.', do: [{ createToken: token('Zombie Druid', [2, 2], ['B'], 'Creature — Zombie Druid') }] },
  ] }] }),
  "Smuggler's Share": full({ triggers: [{ on: 'eachEndStep', text: 'At the beginning of each end step, draw a card for each opponent who drew two or more cards this turn, then create a Treasure token for each opponent who had two or more lands enter the battlefield under their control this turn.', do: [{ draw: { forEach: 'widen8:foesDrewTwo' } }, { createToken: { kind: 'Treasure', n: { forEach: 'widen8:foesTwoLands' } } }] }] }),

  // ---- instants and sorceries ----
  'Rebuff the Wicked': full({ spell: [{ target: 'spell.targetsYours', do: [{ counter: true }] }] }),
  'Final Fortune': full({ spell: [{ text: 'Take an extra turn after this one. At the beginning of that turn’s end step, you lose the game.', do: [{ finalTurn: true }] }] }),
  'Stubborn Denial': full({ spell: [{ target: 'spell.nonCreature', do: [{ counterUnless: '{1}', onlyIf: { controlNone: 'creature.you.power4' } }, { counter: true, onlyIf: FEROCIOUS }] }] }),
  'Temur Battle Rage': full({ spell: [{ target: 'creature', do: [{ grantKeyword: 'double strike' }, { grantKeyword: 'trample', onlyIf: FEROCIOUS }] }] }),
  'Grab the Prize': full({ additional: { discard: true }, spell: [{ text: 'Draw two cards. If the discarded card wasn’t a land card, Grab the Prize deals 2 damage to each opponent.', do: [{ draw: 2 }, { damage: 2, to: 'eachOpponent', onlyIf: { ability: { discardedNonland: true } } }] }] }),
  "In Garruk's Wake": full({ spell: [{ text: 'Destroy all creatures you don’t control and all planeswalkers you don’t control.', do: [{ destroyAll: { filter: 'creature.notYou or planeswalker.notYou' } }] }] }),
  'Stitch Together': full({ spell: [{ target: 'card.creature.yourGraveyard', text: 'Return target creature card from your graveyard to your hand. Threshold — Return that card to the battlefield instead if there are seven or more cards in your graveyard.', do: [{ stitch: 7 }] }] }),
  "Patriarch's Bidding": full({ spell: [{ text: 'Each player chooses a creature type. Each player returns all creature cards of a type chosen this way from their graveyard to the battlefield.', do: [{ bidding: true }] }] }),
  'Eerie Ultimatum': full({ spell: [{ text: 'Return any number of permanent cards with different names from your graveyard to the battlefield.', do: [{ eerieReturn: true }] }] }),
  "Orim's Chant": full({ spell: [{ target: 'player', text: 'Target player can’t cast spells this turn. If this spell was kicked, creatures can’t attack this turn.', do: [{ hushTarget: true }, { noAttacksTurn: true, onlyIf: { kicked: true } }] }] }),
  "Galadriel's Dismissal": full({ spell: [{ target: 'creature', kickedTarget: 'player', text: 'Target creature phases out. If this spell was kicked, each creature target player controls phases out instead.', do: [{ dismissal: true }] }] }),
  "Smuggler's Surprise": full({ choose: 3, chooseMin: 1, modes: [
    { cost: '{2}', text: 'Mill four cards. You may put up to two creature and/or land cards from among the milled cards into your hand.', do: [{ smuggle: { mill: 4, n: 2, types: ['Creature', 'Land'] } }] },
    { cost: '{4}{G}', text: 'You may put up to two creature cards from your hand onto the battlefield.', do: [{ putFromHand: { cards: { types: ['Creature'] }, any: 2 } }] },
    { cost: '{1}', text: 'Creatures you control with power 4 or greater gain hexproof and indestructible until end of turn.', do: [{ grantKeyword: 'hexproof', to: 'all:creature.you.power4' }, { grantKeyword: 'indestructible', to: 'all:creature.you.power4' }] },
  ] }),
  'Parting Gust': full({ gift: 'Fish', spell: [{ target: 'creature.nontoken', text: 'Exile target nontoken creature. If the gift wasn’t promised, return that card to the battlefield under its owner’s control with a +1/+1 counter on it at the beginning of the next end step.', do: [{ giveGift: 'Fish' }, { exile: true, onlyIf: { kicked: true } }, { sendAway: 'it', onlyIf: { notKicked: true } }] }] }),
  'March of Swirling Mist': full({ exileHandLess: { color: 'U', each: 2, label: 'blue cards' }, spell: [{ target: 'creature', upTo: 'X', text: 'Up to X target creatures phase out.', do: [{ phaseOut: true }] }] }),
  'Unmarked Grave': full({ spell: [{ text: 'Search your library for a nonlegendary card, put that card into your graveyard, then shuffle.', do: [{ search: { without: 'Legendary', label: 'a nonlegendary card', to: 'graveyard' } }] }] }),
  Desynchronization: full({ spell: [{ text: 'Return each nonland permanent that’s not historic to its owner’s hand.', do: [{ bounceAll: 'permanent.nonLand.notHistoric' }] }] }),
  'Maddening Cacophony': full({ spell: [{ text: 'Each opponent mills eight cards. If this spell was kicked, instead each opponent mills half their library, rounded up.', do: [{ mill: 8, to: 'eachOpponent', onlyIf: { notKicked: true } }, { millHalf: true, onlyIf: { kicked: true } }] }] }),
  "Urza's Ruinous Blast": full({ spell: [{ text: 'Exile all nonland permanents that aren’t legendary.', do: [{ exileAll: { filter: 'permanent.nonLand.notLegendary' } }] }] }),
  Overprotect: full({ spell: [{ target: 'creature.you', do: [{ pump: [3, 3] }, ...['trample', 'hexproof', 'indestructible'].map((k) => ({ grantKeyword: k, to: 'target' }))] }] }),

  // ---- two faces ----
  'Ojer Axonil, Deepest Might': full({ static: [{ redAtLeastPower: true }], triggers: [{ on: 'dies', text: 'When Ojer Axonil dies, return it to the battlefield tapped and transformed under its owner’s control.', do: [{ returnDiedTransformed: true, tapped: true }] }] }),
  'Temple of Power': full({ activated: [{ cost: '{2}{R}, {T}', speed: 'sorcery', activeIf: { ability: { redBurned: 4 } }, activeIfText: 'red sources you controlled have to deal 4 or more noncombat damage this turn first', text: '{2}{R}, {T}: Transform this land. Activate only if red sources you controlled dealt 4 or more noncombat damage this turn and only as a sorcery.', do: [{ transformSelf: true }] }] }),
  'Tergrid, God of Fright': full({ triggers: [
    { on: 'opponentSacrificesNontoken', may: true, text: 'Whenever an opponent sacrifices a nontoken permanent, you may put that card from a graveyard onto the battlefield under your control.', do: [{ reanimate: true, to: 'diedCard' }] },
    { on: 'opponentDiscardsCard', cardType: '(?:Artifact|Battle|Creature|Enchantment|Land|Planeswalker)', may: true, text: 'Whenever an opponent discards a permanent card, you may put that card from a graveyard onto the battlefield under your control.', do: [{ reanimate: true, to: 'diedCard' }] },
  ] }),
  "Tergrid's Lantern": full({ activated: [
    { cost: '{T}', target: 'player', text: '{T}: Target player loses 3 life unless they sacrifice a nonland permanent of their choice or discard a card.', do: [{ lanternToll: 3 }] },
    { cost: '{3}{B}', text: '{3}{B}: Untap Tergrid’s Lantern.', do: [{ tap: false, to: 'self' }] },
  ] }),
  "Brass's Tunnel-Grinder": full({ triggers: [
    { on: 'etb', text: 'When Brass’s Tunnel-Grinder enters, discard any number of cards, then draw that many cards plus one.', do: [{ discardThenDraw: 99 }, { draw: 1 }] },
    { on: 'yourEndStep', if: { ability: { descended: true } }, text: 'At the beginning of your end step, if you descended this turn, put a bore counter on Brass’s Tunnel-Grinder. Then if there are three or more bore counters on it, remove those counters and transform it.', do: [{ bore: 3 }] },
  ] }),
  'Tecutlan, the Searing Rift': full({ triggers: [{ on: 'manaCastsPermanent', text: 'Whenever you cast a permanent spell using mana produced by Tecutlan, discover X, where X is that spell’s mana value.', do: [{ discover: { forEach: 'eventMv' } }] }] }),
  "Kazuul's Fury": full({ additional: { sacrifice: 'creature.you' }, spell: [{ target: 'any', text: 'Kazuul’s Fury deals damage equal to the sacrificed creature’s power to any target.', do: [{ damage: { forEach: 'sacrificed:power' } }] }] }),
  "Kazuul's Cliffs": full({ entersTapped: true }),
};
