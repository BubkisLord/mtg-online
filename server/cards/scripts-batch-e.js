// Most-played Commander cards, batch E (ranked 2,835 to 2,999, 2 Jan 2027; batch D and the 60-card staples were made side by side with it).
// `plus`: the drafter reads the rest of the card. The one-off rules ({ fx }) are in game/effects-batch-e.js.
const full = (s) => ({ status: 'full', ...s });
const plus = (s) => ({ plus: true, ...s });
const token = (name, pt, colors, types, text = '', keywords = []) => ({ name, pt, colors, types: `Token ${types}`, keywords, text });
const door = (i, name, cost) => ({ cost, unlock: i, speed: 'sorcery', activeIf: { ability: { doorShut: i } }, activeIfText: 'that door is already unlocked', text: `Unlock ${name} (${cost})`, do: [] });
const ANY_COLOR = ['W', 'U', 'B', 'R', 'G'].map((c) => [c]);
const not = (c) => ({ ability: { not: c } });
const SPAWN = { ...token('Eldrazi Spawn', [0, 1], [], 'Creature — Eldrazi Spawn', 'Sacrifice this token: Add {C}.'), script: { activated: [{ cost: 'sacrifice', text: 'Sacrifice this token: Add {C}.', do: [{ addMana: '{C}' }] }] } };
const MITE = { ...token('Phyrexian Mite', [1, 1], [], 'Artifact Creature — Phyrexian Mite', 'Toxic 1\nThis token can’t block.'), script: { toxic: 1, static: [{ grant: ['cantBlock'], filter: 'creature.self' }] } };
const KUJA_WIZARD = { ...token('Wizard', [0, 1], ['B'], 'Creature — Wizard', 'Whenever you cast a noncreature spell, this token deals 1 damage to each opponent.'), script: { triggers: [{ on: 'youCastNoncreature', text: 'Whenever you cast a noncreature spell, this token deals 1 damage to each opponent.', do: [{ damage: 1, to: 'eachOpponent' }] }] } };
// "As this enchantment enters, choose A or B."
const siege = (a, b) => ({ on: 'etb', text: `As this enchantment enters, choose ${a} or ${b}.`, modes: [a, b].map((x) => ({ text: x, do: [{ setSiege: x }] })) });
const JITTE = 'Remove a charge counter from Umezawa’s Jitte: ';

export const BATCH_E_SCRIPTS = {
  // ---- instants and sorceries ----
  'Bone Shards': full({ additional: { sacrificeOrDiscard: 'creature.you' }, spell: [{ target: 'creature|planeswalker', text: 'Destroy target creature or planeswalker.', do: [{ destroy: true }] }] }),
  Daze: full({ sacrificeAlt: { alt: 'return an Island', filter: 'land.you.Island', n: 1, label: 'Island', bounce: true }, spell: [{ target: 'spell', text: 'Counter target spell unless its controller pays {1}.', do: [{ counterUnless: '{1}' }] }] }),
  'Tectonic Hazard': full({ spell: [{ text: 'Tectonic Hazard deals 1 damage to each opponent and each creature they control.', do: [{ damage: 1, to: 'eachOpponent' }, { damageAll: 1, filter: 'creature.notYou' }] }] }),
  'Infectious Bite': full({ spell: [{ target: 'creature.you', target2: 'creature.notYou', text: 'Target creature you control deals damage equal to its power to target creature you don’t control. Each opponent gets a poison counter.', do: [{ bite: 'targets' }, { addPoison: 1, to: 'eachOpponent' }] }] }),
  "Semester's End": full({ spell: [{ target: 'creature|planeswalker.you', upTo: 99, text: 'Exile any number of target creatures and/or planeswalkers you control. At the beginning of the next end step, return each of them to the battlefield under its owner’s control with an additional +1/+1 or loyalty counter on it.', do: [{ fx: 'semester' }] }] }),
  "Archenemy's Charm": full({ modes: [
    { target: 'creature|planeswalker', text: 'Exile target creature or planeswalker.', do: [{ exile: true }] },
    { target: 'card.yourGraveyard.anyCreature-Planeswalker', atLeast: 1, upTo: 2, text: 'Return one or two target creature and/or planeswalker cards from your graveyard to your hand.', do: [{ toHand: true }] },
    { target: 'creature.you', text: 'Put two +1/+1 counters on target creature you control. It gains lifelink until end of turn.', do: [{ addCounter: 2 }, { grantKeyword: 'lifelink' }] },
  ] }),
  'Price of Progress': full({ spell: [{ text: 'Price of Progress deals damage to each player equal to twice the number of nonbasic lands that player controls.', do: [{ fx: 'progress' }] }] }),
  'Repulsive Mutation': full({ spell: [{ target: 'creature.you', target2: 'spell', upTo2: true, text: 'Put X +1/+1 counters on target creature you control. Then counter up to one target spell unless its controller pays mana equal to the greatest power among creatures you control.', do: [{ addCounter: { forEach: 'X' }, to: 'target1' }, { counterUnless: { forEach: 'loaded:mightiest' }, to: 'target2' }] }] }),
  'Lazotep Plating': full({ spell: [{ text: 'Amass Zombies 1. You and permanents you control gain hexproof until end of turn.', do: [{ amass: { type: 'Zombie', n: 1 } }, { playerHexproof: true }, { grantKeyword: 'hexproof', to: 'all:permanent.you' }] }] }),
  'Aura Mutation': full({ spell: [{ target: 'enchantment', text: 'Destroy target enchantment. Create X 1/1 green Saproling creature tokens, where X is that enchantment’s mana value.', do: [{ destroy: true }, { createToken: { ...token('Saproling', [1, 1], ['G'], 'Creature — Saproling'), n: { forEach: 'targetMv' } } }] }] }),
  'Raise the Past': full({ spell: [{ text: 'Return all creature cards with mana value 2 or less from your graveyard to the battlefield.', do: [{ reanimateAll: { filter: 'Creature', whose: 'you', mvLe: 2 } }] }] }),
  'Beacon of Immortality': full({ spell: [{ target: 'player', text: 'Double target player’s life total. Shuffle Beacon of Immortality into its owner’s library.', do: [{ fx: 'doubleLife' }, { shuffleSelfIn: true }] }] }),
  "Lich-Knights' Conquest": full({ spell: [{ text: 'Sacrifice any number of artifacts, enchantments, and/or tokens. Return that many creature cards from your graveyard to the battlefield.', do: [{ fx: 'lichConquest' }] }] }),
  'Wash Away': full({
    spell: [{ target: 'spell.fxNotFromHand', text: 'Counter target spell that wasn’t cast from its owner’s hand.', do: [{ counter: 'target' }] }],
    cleaved: [{ target: 'spell', text: 'Counter target spell.', do: [{ counter: 'target' }] }],
  }),
  'Savage Beating': full({ kicker: true, entwine: true, castDuring: ['beginCombat', 'attackers', 'blockers', 'damage', 'endCombat'], castYourTurn: true, modes: [
    { text: 'Creatures you control gain double strike until end of turn.', do: [{ grantKeyword: 'double strike', to: 'all:creature.you' }] },
    { text: 'Untap all creatures you control. After this phase, there is an additional combat phase.', do: [{ tap: false, to: 'all:creature.you' }, { extraCombat: 1 }] },
  ] }),
  'Tooth and Nail': full({ kicker: true, entwine: true, modes: [
    { text: 'Search your library for up to two creature cards, reveal them, put them into your hand, then shuffle.', do: [{ search: { type: 'Creature', n: 2, to: 'hand' } }] },
    { text: 'Put up to two creature cards from your hand onto the battlefield.', do: [{ putFromHand: { cards: { types: ['Creature'] }, any: 2 } }] },
  ] }),
  Comeuppance: full({ spell: [{ text: 'Prevent all damage that would be dealt to you and planeswalkers you control this turn by sources you don’t control. Comeuppance deals that much damage to a creature it was prevented from, or to the controller of any other source.', do: [{ fx: 'comeuppance' }] }] }),
  'Beseech the Queen': full({ spell: [{ text: 'Search your library for a card with mana value less than or equal to the number of lands you control, reveal it, put it into your hand, then shuffle.', do: [{ search: { type: '', mvLe: { forEach: 'land.you' }, to: 'hand' } }] }] }),
  'Peerless Recycling': full({ gift: 'card',
    spell: [{ target: 'card.yourGraveyard.permanentCard', text: 'Return target permanent card from your graveyard to your hand.', do: [{ toHand: true }] }],
    kickedSpell: [{ target: 'card.yourGraveyard.permanentCard', count: 2, text: 'The opponent draws a card. Return two target permanent cards from your graveyard to your hand.', do: [{ giveGift: 'card' }, { toHand: true }] }],
  }),
  'Summer Bloom': full({ spell: [{ text: 'You may play up to three additional lands this turn.', do: [{ extraLand: 3 }] }] }),

  // ---- creatures ----
  'Scythecat Cub': full({ triggers: [{ on: 'landYouControlEnters', target: 'creature.you', text: 'Landfall — Whenever a land you control enters, put a +1/+1 counter on target creature you control. If this is the second time this ability has resolved this turn, double the number of +1/+1 counters on that creature instead.', do: [{ countResolves: 2, mark: 'nth' }, { addCounter: 1, ifNotMarked: 'nth' }, { doubleCounters: true, kind: '+1/+1', to: 'target', ifMarked: 'nth' }] }] }),
  'Ygra, Eater of All': full({
    static: [{ filter: 'creature.other', addType: 'Artifact' }, { filter: 'creature.other', addSubtype: 'Food' }, { filter: 'creature.other', grantActivated: { cost: '{2}, {T}, sacrifice', text: '{2}, {T}, Sacrifice this permanent: You gain 3 life.', do: [{ gainLife: 3 }] } }],
    triggers: [{ on: 'ev:move', ok: 'foodFell', text: 'Whenever a Food is put into a graveyard from the battlefield, put two +1/+1 counters on Ygra.', do: [{ addCounter: 2, to: 'self' }] }],
  }),
  'Sire of Stagnation': full({ triggers: [{ on: 'etb', who: 'land.notYou', text: 'Whenever a land an opponent controls enters, that player exiles the top two cards of their library and you draw two cards.', do: [{ fx: 'stagnate', arg: 2 }, { draw: 2, to: 'you' }] }] }),
  'Rakdos, Patron of Chaos': full({ triggers: [{ on: 'yourEndStep', target: 'opponent', text: 'At the beginning of your end step, target opponent may sacrifice two nonland, nontoken permanents of their choice. If they don’t, you draw two cards.', do: [{ fx: 'rakdosDeal' }] }] }),
  'Outcaster Trailblazer': plus({ triggers: [{ on: 'etb', text: 'When this creature enters, add one mana of any color.', do: [{ addManaCombo: { n: 1 } }] }] }),
  'Venerated Rotpriest': full({ toxic: 1, triggers: [{ on: 'ev:targeted', ok: 'yoursAimedBySpell', target: 'opponent', text: 'Whenever a creature you control becomes the target of a spell, target opponent gets a poison counter.', do: [{ addPoison: 1, to: 'target' }] }] }),
  'Reyav, Master Smith': full({ triggers: [{ on: 'attacks', who: 'creature.you.isEnchanted or creature.you.isEquipped', orSelf: 'fits', text: 'Whenever a creature you control that’s enchanted or equipped attacks, that creature gains double strike until end of turn.', do: [{ grantKeyword: 'double strike', to: 'eventObject' }] }] }),
  "Tishana's Tidebinder": full({ triggers: [{ on: 'etb', target: 'spell.ability', upTo: 1, text: 'When this creature enters, counter up to one target activated or triggered ability. If an ability of an artifact, creature, or planeswalker is countered this way, that permanent loses all abilities for as long as this creature remains on the battlefield.', do: [{ fx: 'bindTide' }] }] }),
  'Jodah, the Unifier': plus({ triggers: [{ on: 'ev:cast', ok: 'yourLegendFromHand', text: 'Whenever you cast a legendary spell from your hand, exile cards from the top of your library until you exile a legendary nonland card with lesser mana value. You may cast that card without paying its mana cost. Put the rest on the bottom of your library in a random order.', do: [{ fx: 'jodahUnify' }] }] }),
  // Companion: it can be in a deck, but not chosen as a companion
  'Lurrus of the Dream-Den': full({ static: [{ castFromYardOnce: { types: ['Artifact', 'Creature', 'Enchantment', 'Planeswalker', 'Battle'], mvLe: 2 } }] }),
  'Orcish Lumberjack': full({ activated: [{ cost: '{T}', sacrificeCost: 'land.you.Forest', text: '{T}, Sacrifice a Forest: Add three mana in any combination of {R} and/or {G}.', do: [{ addManaCombo: { n: 3, among: 'RG' } }] }] }),
  'Geode Rager': full({ triggers: [{ on: 'landYouControlEnters', target: 'player', text: 'Landfall — Whenever a land you control enters, goad each creature target player controls.', do: [{ goad: true, to: 'theirs:creature' }] }] }),
  'Celestine, the Living Saint': full({ triggers: [{ on: 'yourEndStep', target: 'card.yourGraveyard.Creature.fxMvGained', text: 'Healing Tears — At the beginning of your end step, return target creature card with mana value X or less from your graveyard to the battlefield, where X is the amount of life you gained this turn.', do: [{ reanimate: true }] }] }),
  'Kuja, Genome Sorcerer': full({ triggers: [{ on: 'yourEndStep', text: 'At the beginning of your end step, create a tapped 0/1 black Wizard creature token with “Whenever you cast a noncreature spell, this token deals 1 damage to each opponent.” Then if you control four or more Wizards, transform Kuja.', do: [{ createToken: { ...KUJA_WIZARD, tapped: true } }, { transformSelf: true, onlyIf: { control: 'permanent.you.Wizard', n: 4 } }] }] }),
  'Trance Kuja, Fate Defied': full({ static: [{ doubleDamageFrom: 'permanent.Wizard' }] }),
  'Ratadrabik of Urborg': plus({ triggers: [{ on: 'dies', who: 'creature.you.other.legendary', text: 'Whenever another legendary creature you control dies, create a token that’s a copy of that creature, except it’s not legendary and it’s a 2/2 black Zombie in addition to its other colors and types.', do: [{ fx: 'ratadrabik' }] }] }),
  'Gleeful Arsonist': full({ triggers: [{ on: 'opponentCastsNoncreature', text: 'Whenever an opponent casts a noncreature spell, this creature deals damage equal to its power to that player.', do: [{ fx: 'arson' }] }] }),
  'Shoreline Looter': plus({ triggers: [{ on: 'combatDamagePlayer', text: 'Threshold — Whenever this creature deals combat damage to a player, draw a card. Then discard a card unless there are seven or more cards in your graveyard.', do: [{ draw: 1 }, { discard: 1, to: 'you', onlyIf: { fx: 'yardBelow', arg: 7 } }] }] }),
  'Inquisitive Glimmer': plus({ static: [{ unlockLess: 1 }] }),
  'Sidisi, Undead Vizier': full({ triggers: [{ on: 'etb', text: 'Exploit (When this creature enters, you may sacrifice a creature.) When Sidisi exploits a creature, you may search your library for a card, put it into your hand, then shuffle.', do: [{ fx: 'exploit', mark: 'exploited' }, { search: { type: '', to: 'hand' }, ifMarked: 'exploited' }] }] }),
  'Metamorphosis Fanatic': full({ triggers: [{ on: 'etb', target: 'card.yourGraveyard.Creature', upTo: 1, text: 'When this creature enters, return up to one target creature card from your graveyard to the battlefield with a lifelink counter on it.', do: [{ fx: 'raiseWith', arg: { lifelink: 1 } }] }] }),
  'Oswald Fiddlebender': full({ activated: [{ cost: '{W}, {T}', sacrificeCost: 'artifact.you', speed: 'sorcery', text: 'Magical Tinkering — {W}, {T}, Sacrifice an artifact: Search your library for an artifact card with mana value equal to 1 plus the sacrificed artifact’s mana value, put it onto the battlefield, then shuffle. Activate only as a sorcery.', do: [{ searchSacrificedMvPlus: 1, type: 'Artifact' }] }] }),
  'Stormtide Leviathan': plus({ static: [{ grant: ['cantAttack'], filter: 'creature.nonflying.fxNoIslandwalk' }] }),
  "Biomancer's Familiar": full({ static: [{ abilityLess: { filter: 'creature.you', n: 2, min: 1 } }], activated: [{ cost: '{T}', target: 'creature', text: '{T}: The next time target creature adapts this turn, it adapts as though it had no +1/+1 counters on it.', do: [{ fx: 'adaptFresh' }] }] }),
  'Gisa, Glorious Resurrector': full({ static: [{ oppCreaturesExiled: true, exiledWithIt: true }], triggers: [{ on: 'yourUpkeep', text: 'At the beginning of your upkeep, put all creature cards exiled with Gisa onto the battlefield under your control. They gain decayed.', do: [{ fx: 'gisaRaise' }] }] }),
  'Persistent Constrictor': full({ triggers: [{ on: 'opponentUpkeep', target: 'creature.fxActivePlayers', upTo: 1, text: 'At the beginning of each opponent’s upkeep, they lose 1 life and you put a -1/-1 counter on up to one target creature they control.', do: [{ loseLife: 1, to: 'eventPlayer' }, { addCounter: { n: 1, kind: '-1/-1' }, to: 'target' }] }] }),

  // ---- artifacts ----
  'Cloudstone Curio': full({ triggers: [{ on: 'etb', who: 'permanent.you.nonartifact', text: 'Whenever a nonartifact permanent you control enters, you may return another permanent you control that shares a permanent type with it to its owner’s hand.', do: [{ fx: 'curio' }] }] }),
  'Sword of War and Peace': plus({ triggers: [{ on: 'combatDamagePlayer', who: 'creature.equipped', text: 'Whenever equipped creature deals combat damage to a player, this Equipment deals damage to that player equal to the number of cards in their hand and you gain 1 life for each card in your hand.', do: [{ fx: 'warHand' }, { gainLife: { forEach: 'hand' }, to: 'you' }] }] }),
  'Gathering Stone': full({ chooseType: true, static: [{ costLess: 1, anySpell: true, chosen: true }], triggers: ['etb', 'yourUpkeep'].map((on) => ({ on, text: 'When this artifact enters and at the beginning of your upkeep, look at the top card of your library. If it’s a card of the chosen type, you may reveal it and put it into your hand. If you don’t put the card into your hand, you may put it into your graveyard.', do: [{ fx: 'gather' }] })) }),
  'Genesis Chamber': full({ triggers: [{ on: 'etb', who: 'creature.nontoken', if: 'selfUntapped', text: 'Whenever a nontoken creature enters, if this artifact is untapped, that creature’s controller creates a 1/1 colorless Myr artifact creature token.', do: [{ fx: 'myrFor', arg: token('Myr', [1, 1], [], 'Artifact Creature — Myr') }] }] }),
  'Tablet of Discovery': full({ manaTap: [{ choices: [['R']] }, { choices: [['R', 'R']], only: { alts: [['Instant'], ['Sorcery']], chosen: false } }], triggers: [{ on: 'etb', text: 'When this artifact enters, mill a card. You may play that card this turn.', do: [{ fx: 'millPlay' }] }] }),
  "Pyromancer's Goggles": full({ triggers: [{ on: 'ev:cast', ok: 'paidForRed', text: 'When that mana is spent to cast a red instant or sorcery spell, copy that spell and you may choose new targets for the copy.', do: [{ copyCastSpell: true }] }] }),
  "Magewright's Stone": full({ activated: [{ cost: '{1}, {T}', target: 'creature.fxTapAbility', text: '{1}, {T}: Untap target creature that has an activated ability with {T} in its cost.', do: [{ tap: false }] }] }),
  'Vorpal Sword': plus({
    activated: [{ cost: '{5}{B}{B}{B}', text: '{5}{B}{B}{B}: Until end of turn, this Equipment gains “Whenever equipped creature deals combat damage to a player, that player loses the game.”', do: [{ fx: 'snickerSnack' }] }],
    triggers: [{ on: 'ev:combatDamagePlayer', ok: 'vorpal', text: 'Whenever equipped creature deals combat damage to a player, that player loses the game.', do: [{ loseGame: true, to: 'eventPlayer' }] }],
  }),
  "Peter Parker's Camera": plus({ activated: [{ cost: '{2}, {T}', removeCounters: { n: 1, kind: 'film' }, target: 'spell.ability.you', text: '{2}, {T}, Remove a film counter from this artifact: Copy target activated or triggered ability you control. You may choose new targets for the copy.', do: [{ copyTargetAbility: true }] }] }),
  'Library of Leng': plus({ static: [{ discardOnTop: true }] }),
  "Umezawa's Jitte": full({
    triggers: [{ on: 'attachedDealsCombatDamage', text: 'Whenever equipped creature deals combat damage, put two charge counters on Umezawa’s Jitte.', do: [{ addCounter: { n: 2, kind: 'charge' }, to: 'self' }] }],
    activated: [
      { text: `${JITTE}Equipped creature gets +2/+2 until end of turn.`, do: [{ pump: [2, 2], to: 'attached' }] },
      { target: 'creature', text: `${JITTE}Target creature gets -1/-1 until end of turn.`, do: [{ pump: [-1, -1] }] },
      { text: `${JITTE}You gain 2 life.`, do: [{ gainLife: 2 }] },
    ].map((a) => ({ cost: '', removeCounters: { n: 1, kind: 'charge' }, ...a })),
  }),

  // ---- enchantments ----
  'Court of Cunning': plus({ triggers: [{ on: 'yourUpkeep', target: 'player', upTo: 99, text: 'At the beginning of your upkeep, any number of target players each mill two cards. If you’re the monarch, each of those players mills ten cards instead.', do: [{ mill: 2, to: 'target', onlyIf: not({ monarch: true }) }, { mill: 10, to: 'target', onlyIf: { monarch: true } }] }] }),
  'Brokers Ascendancy': full({ triggers: [{ on: 'yourEndStep', text: 'At the beginning of your end step, put a +1/+1 counter on each creature you control and a loyalty counter on each planeswalker you control.', do: [{ addCounter: 1, to: 'all:creature.you' }, { loyaltyOnEachYours: 1 }] }] }),
  'Double Vision': full({ triggers: [{ on: 'ev:cast', ok: 'firstInstantSorcery', text: 'Whenever you cast your first instant or sorcery spell each turn, copy that spell. You may choose new targets for the copy.', do: [{ copyCastSpell: true }] }] }),
  'Paradox Haze': plus({ triggers: [{ on: 'enchantedPlayerUpkeep', if: { fx: 'firstUpkeep' }, text: 'At the beginning of enchanted player’s first upkeep each turn, that player gets an additional upkeep step after this step.', do: [{ fx: 'upkeepAgain' }] }] }),
  'Khalni Heart Expedition': plus({ activated: [{ cost: 'sacrifice', removeCounters: { n: 3, kind: 'quest' }, text: 'Remove three quest counters from this enchantment and sacrifice it: Search your library for up to two basic land cards, put them onto the battlefield tapped, then shuffle.', do: [{ search: { type: 'Basic Land', n: 2, to: 'battlefield', tapped: true } }] }] }),
  'Struggle for Project Purity': full({ triggers: [siege('Brotherhood', 'Enclave'),
    { on: 'yourUpkeep', if: { siege: 'Brotherhood' }, text: 'Brotherhood — At the beginning of your upkeep, each opponent draws a card. You draw a card for each card drawn this way.', do: [{ fx: 'brotherhood' }] },
    { on: 'ev:attackers', ok: 'manyAtYou', if: { siege: 'Enclave' }, text: 'Enclave — Whenever a player attacks you with one or more creatures, that player gets twice that many rad counters.', do: [{ fx: 'irradiate' }] },
  ] }),
  "Kozilek's Unsealing": full({ triggers: [
    { on: 'youCastSpell', spell: 'spell.Creature.mv4.mvLe6', text: 'Whenever you cast a creature spell with mana value 4, 5, or 6, create two 0/1 colorless Eldrazi Spawn creature tokens with “Sacrifice this token: Add {C}.”', do: [{ createToken: { ...SPAWN, n: 2 } }] },
    { on: 'youCastSpell', spell: 'spell.Creature.mv7', text: 'Whenever you cast a creature spell with mana value 7 or greater, draw three cards.', do: [{ draw: 3 }] },
  ] }),
  'Sulfuric Vortex': plus({ static: [{ playersCantGainLife: true }] }),
  'Charred Foyer // Warped Space': full({
    static: [{ freeFromExileOnce: true, if: { ability: { doorOpen: 1 } } }],
    activated: [door(0, 'Charred Foyer', '{3}{R}'), door(1, 'Warped Space', '{4}{R}{R}')],
    triggers: [{ on: 'yourUpkeep', if: { ability: { doorOpen: 0 } }, text: 'At the beginning of your upkeep, exile the top card of your library. You may play it this turn.', do: [{ impulse: 1 }] }],
  }),
  'Impostor Syndrome': full({ triggers: [{ on: 'combatDamagePlayer', who: 'creature.you.nontoken', text: 'Whenever a nontoken creature you control deals combat damage to a player, create a token that’s a copy of it, except it isn’t legendary.', do: [{ copyToken: 1, to: 'eventObject', notLegendary: true }] }] }),
  'Fraying Sanity': plus({ triggers: [{ on: 'eachEndStep', text: 'At the beginning of each end step, enchanted player mills X cards, where X is the number of cards put into their graveyard from anywhere this turn.', do: [{ fx: 'fray' }] }] }),
  'Hollowmurk Siege': full({ triggers: [siege('Sultai', 'Abzan'),
    { on: 'countersPut', who: 'creature.you', if: { siege: 'Sultai' }, oncePerTurn: true, text: 'Sultai — Whenever a counter is put on a creature you control, draw a card. This ability triggers only once each turn.', do: [{ draw: 1 }] },
    { on: 'youAttack', if: { siege: 'Abzan' }, target: 'creature.attacking', text: 'Abzan — Whenever you attack, put a +1/+1 counter on target attacking creature. It gains menace until end of turn.', do: [{ addCounter: 1 }, { grantKeyword: 'menace' }] },
  ] }),

  // ---- lands ----
  'Sanctum of Ugin': full({ triggers: [{ on: 'youCastSpell', spell: 'spell.colorless.fxStackMv7', text: 'Whenever you cast a colorless spell with mana value 7 or greater, you may sacrifice this land. If you do, search your library for a colorless creature card, reveal it, put it into your hand, then shuffle.', do: [{ fx: 'sacThis', arg: 'search for a colorless creature card', mark: 'paid' }, { search: { type: 'Creature', colorless: true, to: 'hand' }, ifMarked: 'paid' }] }] }),
  'Eclipsed Realms': full({ chooseType: ['Elemental', 'Elf', 'Faerie', 'Giant', 'Goblin', 'Kithkin', 'Merfolk', 'Treefolk'], manaTap: [{ choices: [['C']] }, { choices: ANY_COLOR, only: { alts: [[]], chosen: true, abilityOfChosen: true } }] }),
  'Eye of Ugin': full({ static: [{ costLess: 2, color: 'colorless', spells: 'Eldrazi' }], activated: [{ cost: '{7}, {T}', text: '{7}, {T}: Search your library for a colorless creature card, reveal it, put it into your hand, then shuffle.', do: [{ search: { type: 'Creature', colorless: true, to: 'hand' } }] }] }),
  'River of Tears': full({ manaTap: [{ choices: [['U']], if: { ability: { not: { fx: 'playedLand' } } } }, { choices: [['B']], if: { fx: 'playedLand' } }] }),
  Mirrex: full({ manaTap: [{ choices: [['C']] }, { choices: ANY_COLOR, if: { fx: 'enteredNow' } }], activated: [{ cost: '{3}, {T}', text: '{3}, {T}: Create a 1/1 colorless Phyrexian Mite artifact creature token with toxic 1 and “This token can’t block.”', do: [{ createToken: MITE }] }] }),
};
