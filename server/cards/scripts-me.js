// Hand-written scripts for the Middle-earth decks (Tales of Middle-earth and its Commander decks), for
// cards whose text the drafter (drafter.js) doesn't read. Same format as scripts.js; merged into SCRIPTS.
// Tested in test/middle-earth*.test.js.

const HALFLING = { name: 'Halfling', pt: [1, 1], colors: ['W'], types: 'Token Creature — Halfling', keywords: [], text: '' };
const FOOD = { kind: 'Food' };
const eventN = { forEach: 'eventN', times: 1 };
const gainedToday = { forEach: 'lifeGainedThisTurn', times: 1 };
const WRAITH = { name: 'Wraith', pt: [3, 3], colors: ['B'], types: 'Token Creature — Wraith', keywords: ['menace'], text: '' };
const orcs = (n) => ({ amass: { type: 'Orc', n } });

export const ME_SCRIPTS = {
  // ---- Food and Fellowship
  'Field-Tested Frying Pan': { status: 'full', triggers: [
    { on: 'etb', text: 'When this Equipment enters, create a Food token, then create a 1/1 white Halfling creature token and attach this Equipment to it.', do: [{ createToken: FOOD }, { createToken: HALFLING }, { attachSelf: 'created' }] },
    // the equipped creature's "Whenever you gain life, this creature gets +X/+X": the same trigger, on the Equipment
    { on: 'youGainLife', text: 'Whenever you gain life, equipped creature gets +X/+X until end of turn, where X is the amount of life you gained.', do: [{ pump: [eventN, eventN], to: 'attached' }] },
  ] },
  'Gollum, Obsessed Stalker': { status: 'full', triggers: [
    { on: 'yourEndStep', text: 'At the beginning of your end step, each opponent dealt combat damage this game by a creature named Gollum, Obsessed Stalker loses life equal to the amount of life you gained this turn.', do: [{ loseLife: gainedToday, to: 'hitByName:Gollum, Obsessed Stalker' }] },
  ] },
  'Assemble the Entmoot': { status: 'full', static: [{ grant: 'reach', filter: 'creature.you' }], activated: [
    { cost: 'sacrifice', text: 'Sacrifice this enchantment: Create three tapped X/X green Treefolk creature tokens, where X is the amount of life you gained this turn. Put a reach counter on each of them.', do: [{ createToken: { name: 'Treefolk', pt: [gainedToday, gainedToday], colors: ['G'], types: 'Token Creature — Treefolk', keywords: ['reach'], text: '', n: 3, tapped: true } }] },
  ] },
  'Feasting Hobbit': { status: 'full', triggers: [
    { on: 'etb', text: 'Devour Food 3: sacrifice any number of Foods; three +1/+1 counters for each.', do: [{ devour: { filter: 'artifact.Food', n: 3, label: 'Foods' } }] },
  ] }, // "Creatures with power less than this creature's power can't block it": combat.js reads the text
  'Motivated Pony': { status: 'full', triggers: [
    { on: 'attacks', text: 'Whenever this creature attacks, attacking creatures get +1/+1 until end of turn.', do: [{ pump: [1, 1], to: 'all:creature.attacking.you' }] },
    { on: 'attacks', if: { foodEntered: true }, text: 'If a Food entered the battlefield under your control this turn, untap those creatures and they get an additional +2/+2 until end of turn.', do: [{ untapAll: 'creature.attacking.you' }, { pump: [2, 2], to: 'all:creature.attacking.you' }] },
  ] },
  'Prize Pig': { status: 'full', triggers: [
    { on: 'youGainLife', text: 'Whenever you gain life, put that many ribbon counters on this creature. Then if there are three or more, remove them and untap it.', do: [{ addCounter: { n: eventN, kind: 'ribbon' }, to: 'self' }, { counterThreshold: { kind: 'ribbon', n: 3, untap: true } }] },
  ] },
  'Banquet Guests': { status: 'full', entersWith: { '+1/+1': 'X2' }, activated: [
    { cost: '{2}', sacrificeCost: 'artifact.you.Food', text: '{2}, Sacrifice a Food: This creature gains indestructible until end of turn.', do: [{ grantKeyword: 'indestructible', to: 'self' }] },
  ] }, // affinity for Foods: mana.js
  'Farmer Cotton': { status: 'full', triggers: [
    { on: 'etb', text: 'When this creature enters, create X 1/1 white Halfling creature tokens and X Food tokens.', do: [{ createToken: { ...HALFLING, n: { forEach: 'X', times: 1 } } }, { createToken: { ...FOOD, n: { forEach: 'X', times: 1 } } }] },
  ] },
  'Hithlain Rope': { status: 'full', activated: [ // "can't be sacrificed": nothing here sacrifices it
    { cost: '{1}, {T}', text: '{1}, {T}: Search your library for a basic land card, put it onto the battlefield tapped, then shuffle. The player to your right gains control of this artifact.', do: [{ search: { filter: 'land.basic', to: 'battlefield', tapped: true } }, { passControl: 'rightPlayer' }] },
    { cost: '{2}, {T}', text: '{2}, {T}: Draw a card. The player to your right gains control of this artifact.', do: [{ draw: 1 }, { passControl: 'rightPlayer' }] },
  ] },
  'Fell the Mighty': { status: 'full', spell: [{ target: 'creature', text: "Destroy all creatures with power greater than target creature's power.", do: [{ destroyAll: { filter: 'creature', powerAbove: 'target' } }] }] },
  Fumigate: { status: 'full', spell: [{ text: 'Destroy all creatures. You gain 1 life for each creature destroyed this way.', do: [{ destroyAll: { filter: 'creature', gainEach: 1 } }] }] },
  'Tireless Provisioner': { status: 'full', triggers: [
    { on: 'landYouControlEnters', text: 'Landfall — Whenever a land you control enters, create a Food token or a Treasure token.', modes: [{ text: 'Create a Food token', do: [{ createToken: FOOD }] }, { text: 'Create a Treasure token', do: [{ createToken: { kind: 'Treasure' } }] }] },
  ] },
  'Butterbur, Bree Innkeeper': { status: 'full', triggers: [
    { on: 'yourEndStep', if: { controlNone: 'artifact.Food' }, text: "At the beginning of your end step, if you don't control a Food, create a Food token.", do: [{ createToken: FOOD }] },
  ] },
  'Crypt Incursion': { status: 'full', spell: [{ target: 'player', text: "Exile all creature cards from target player's graveyard. You gain 3 life for each card exiled this way.", do: [{ exileGraveyard: { filter: 'card.creature', gainEach: 3 }, to: 'target' }] }] },
  'Great Oak Guardian': { status: 'full', triggers: [
    { on: 'etb', target: 'player', text: 'When this creature enters, creatures target player controls get +2/+2 until end of turn. Untap them.', do: [{ pump: [2, 2], to: 'theirs:creature' }, { untapAll: true, to: 'theirs:creature' }] },
  ] },
  'Landroval, Horizon Witness': { status: 'full', triggers: [
    { on: 'youAttack', if: { attackedWith: 2 }, target: 'creature.attacking.you.nonflying', text: 'Whenever two or more creatures you control attack a player, target attacking creature without flying gains flying until end of turn.', do: [{ grantKeyword: 'flying' }] },
  ] },
  'Shire Shirriff': { status: 'full', triggers: [
    { on: 'etb', may: true, target: 'creature.notYou', text: 'When this creature enters, you may sacrifice a token. When you do, exile target creature an opponent controls until this creature leaves the battlefield.', do: [{ sacrificeEach: { filter: 'permanent.token', n: 1, label: 'token' }, to: 'you', mark: 'paid' }, { exile: 'untilSourceLeaves', to: 'target', ifMarked: 'paid' }] },
  ] },
  'Pristine Talisman': { status: 'full' }, // "{T}: Add {C}. You gain 1 life.": mana.js reads the gain

  // ---- The Ring, Hosts of Mordor and the Mordor deck (round B)
  'Frodo, Adventurous Hobbit': { status: 'full', triggers: [
    { on: 'attacks', if: { gainedLife: 3 }, text: 'Whenever Frodo attacks, if you gained 3 or more life this turn, the Ring tempts you. Then if Frodo is your Ring-bearer and the Ring has tempted you two or more times this game, draw a card.', do: [{ ringTempts: true }, { draw: 1, onlyIf: { ringBearerSelf: true, ringTimes: 2 } }] },
  ] }, // partner with Sam, vigilance: keywords
  'In the Darkness Bind Them': { status: 'full', entersWith: { lore: 1 }, saga: { last: 4 }, triggers: [
    ...[1, 2, 3].map((n) => ({ on: 'chapter', chapter: n, text: `${['I', 'II', 'III'][n - 1]} — Create a 3/3 black Wraith creature token with menace. The Ring tempts you.`, do: [{ createToken: WRAITH }, { ringTempts: true }] })),
    { on: 'chapter', chapter: 4, target: 'creature.notYou', upTo: 3, text: 'IV — For each opponent, gain control of up to one target creature that player controls until end of turn. Untap those creatures. They gain haste until end of turn. The Ring tempts you.', do: [{ gainControl: 'eot' }, { untapAll: true, to: 'target' }, { grantKeyword: 'haste' }, { ringTempts: true }] },
  ] },
  'Sauron, Lord of the Rings': { status: 'full', triggers: [
    { on: 'castSelf', text: 'When you cast this spell, amass Orcs 5, mill five cards, then return a creature card from your graveyard to the battlefield.', do: [orcs(5), { mill: 5 }, { fromGraveyard: { cards: { any: ['Creature'] }, to: 'battlefield' } }] },
    { on: 'dies', who: 'creature.notYou.commander', text: 'Whenever a commander an opponent controls dies, the Ring tempts you.', do: [{ ringTempts: true }] },
  ] },
  'Lord of the Nazgûl': { status: 'partial', triggers: [ // protection from Ring-bearers; nine Wraiths: by hand
    { on: 'youCastSpell', spell: ['spell.Instant', 'spell.Sorcery'], text: 'Whenever you cast an instant or sorcery spell, create a 3/3 black Wraith creature token with menace.', do: [{ createToken: WRAITH }] },
  ] },
  Reanimate: { status: 'full', spell: [{ target: 'card.creature', text: "Put target creature card from a graveyard onto the battlefield under your control. You lose life equal to that card's mana value.", do: [{ reanimate: { loseMv: true } }] }] },
  'Too Greedily, Too Deep': { status: 'full', spell: [{ target: 'card.creature', text: 'Put target creature card from a graveyard onto the battlefield under your control. That creature deals damage equal to its power to each other creature.', do: [{ reanimate: { damageOthers: true } }] }] },
  'Living Death': { status: 'full', spell: [{ text: 'Each player exiles all creature cards from their graveyard, then sacrifices all creatures they control, then puts all cards they exiled this way onto the battlefield.', do: [{ livingDeath: true }] }] },
  'Extract from Darkness': { status: 'full', spell: [{ text: 'Each player mills two cards. Then you put a creature card from a graveyard onto the battlefield under your control.', do: [{ mill: 2, to: 'eachPlayer' }, { fromGraveyard: { cards: { any: ['Creature'] }, whose: 'any', to: 'battlefield' } }] }] },
  'Decree of Pain': { status: 'full', spell: [{ text: 'Destroy all creatures. They can\'t be regenerated. Draw a card for each creature destroyed this way.', do: [{ destroyAll: { filter: 'creature', drawEach: 1 } }] }],
    cycled: { text: 'When you cycle this card, all creatures get -2/-2 until end of turn.', do: [{ pump: [-2, -2], to: 'all:creature' }] } },
  'Voracious Fell Beast': { status: 'full', triggers: [
    { on: 'etb', text: 'When this creature enters, each opponent sacrifices a creature of their choice. Create a Food token for each creature sacrificed this way.', do: [{ sacrificeEach: { filter: 'creature', n: 1, label: 'creature' }, to: 'eachOpponent' }, { createToken: { ...FOOD, n: { forEach: 'sacrificedCount', times: 1 } } }] },
  ] },
  'Witch-king, Bringer of Ruin': { status: 'full', triggers: [
    { on: 'attacks', text: 'Whenever Witch-king attacks, defending player sacrifices a creature with the least power among creatures they control.', do: [{ sacrificeEach: { filter: 'creature.leastPower', n: 1, label: 'creature with the least power' }, to: 'defendingPlayer' }] },
  ] },
  'Nasty End': { status: 'full', additional: { sacrifice: 'creature.you' }, spell: [{ text: 'Draw two cards. If the sacrificed creature was legendary, draw three cards instead.', do: [{ draw: { forEach: 'sacrificedLegendary', times: 1, plus: 2 } }] }] },
  'Forbidden Alchemy': { status: 'full', spell: [{ text: 'Look at the top four cards of your library. Put one of them into your hand and the rest into your graveyard.', do: [{ dig: { n: 4, kinds: [[]], to: 'hand', rest: 'graveyard' } }] }] },
  'Treason of Isengard': { status: 'full', spell: [{ target: 'card.instantOrSorcery.yourGraveyard', upTo: 1, text: 'Put up to one target instant or sorcery card from your graveyard on top of your library. Amass Orcs 2.', do: [{ tuck: 'top', to: 'target' }, orcs(2)] }] },
  'Bitter Downfall': { status: 'partial', spell: [{ target: 'creature', text: 'Destroy target creature. Its controller loses 2 life.', do: [{ destroy: true }, { loseLife: 2, to: 'targetController' }] }] }, // {3} less on a damaged creature: by hand
  'Wake the Dragon': { status: 'full', spell: [{ text: 'Create a 6/6 black and red Dragon creature token with flying, menace, and "Whenever this token deals combat damage to a player, gain control of target artifact that player controls."', do: [{ createToken: { name: 'Dragon', pt: [6, 6], colors: ['B', 'R'], types: 'Token Creature — Dragon', keywords: ['flying', 'menace'], text: 'Flying, menace\nWhenever this token deals combat damage to a player, gain control of target artifact that player controls.', script: { triggers: [{ on: 'combatDamagePlayer', target: 'artifact.notYou', text: 'Gain control of target artifact that player controls.', do: [{ gainControl: true }] }] } } }] }] },
  'Revenge of Ravens': { status: 'full', triggers: [
    { on: 'creatureAttacksYou', text: "Whenever a creature attacks you or a planeswalker you control, that creature's controller loses 1 life and you gain 1 life.", do: [{ loseLife: 1, to: 'eventController' }, { gainLife: 1 }] },
  ] },
  'Uglúk of the White Hand': { status: 'full', triggers: [
    { on: 'creatureYouControlDies', if: { eventIsNot: 'creature.Goblin/Orc' }, text: 'Whenever another creature you control dies, put a +1/+1 counter on Uglúk.', do: [{ addCounter: 1, to: 'self' }] },
    { on: 'creatureYouControlDies', if: { eventIs: 'creature.Goblin/Orc' }, text: 'If that creature was a Goblin or Orc, put two +1/+1 counters on Uglúk instead.', do: [{ addCounter: 2, to: 'self' }] },
  ] },
  'Mauhúr, Uruk-hai Captain': { status: 'full', static: [{ counterMore: { kind: '+1/+1', plus: 1 }, filter: 'creature.you.Army/Goblin/Orc' }] },
  'Gothmog, Morgul Lieutenant': { status: 'full', static: [{ grant: 'deathtouch', filter: 'creature.you.token' }], triggers: [
    { on: 'etb', text: 'When Gothmog enters, amass Orcs 1.', do: [orcs(1)] },
  ] },
  'Orcish Siegemaster': { status: 'full', static: [{ grant: 'trample', filter: 'creature.you.other.Orc/Goblin' }], triggers: [
    { on: 'attacks', text: 'Whenever this creature attacks, it gets +X/+0 until end of turn, where X is the greatest power among creatures you control.', do: [{ pump: [{ forEach: 'greatestPower:creature.you', times: 1 }, 0], to: 'self' }] },
  ] },
  'The Balrog, Flame of Udûn': { status: 'full', triggers: [
    { on: 'dies', who: 'creature.notYou.Legendary', text: "When a legendary creature an opponent controls dies, put The Balrog on the bottom of its owner's library.", do: [{ tuck: 'bottom', to: 'self' }] },
  ] },
  'Grishnákh, Brash Instigator': { status: 'full', triggers: [
    { on: 'etb', target: 'creature.notYou.nonLegendary', text: "When Grishnákh enters, amass Orcs 2. When you do, until end of turn, gain control of target nonlegendary creature an opponent controls with power less than or equal to the amassed Army's power. Untap that creature. It gains haste until end of turn.", do: [orcs(2), { gainControl: 'eot' }, { tap: false }, { grantKeyword: 'haste' }] },
  ] },
  'Foray of Orcs': { status: 'full', spell: [{ target: 'creature.notYou', text: "Amass Orcs 2. When you do, Foray of Orcs deals X damage to target creature an opponent controls, where X is the amassed Army's power.", do: [orcs(2), { damage: { forEach: 'armyPower', times: 1 } }] }] },
  'The Mouth of Sauron': { status: 'full', triggers: [
    { on: 'etb', target: 'player', text: 'When The Mouth of Sauron enters, target player mills three cards. Then amass Orcs X, where X is the number of instant and sorcery cards in that player\'s graveyard.', do: [{ mill: 3, to: 'target' }, orcs({ forEach: 'targetGraveyardSpells', times: 1 })] },
  ] },
  'Saruman, the White Hand': { status: 'full', static: [{ grant: 'ward {2}', filter: 'creature.you.Goblin/Orc' }], triggers: [
    { on: 'youCastNoncreature', text: "Whenever you cast a noncreature spell, amass Orcs X, where X is that spell's mana value.", do: [orcs({ forEach: 'eventMv', times: 1 })] },
  ] },
  'Subjugate the Hobbits': { status: 'full', spell: [{ text: 'Gain control of each noncommander creature with mana value 3 or less.', do: [{ gainControl: true, to: 'all:creature.notYou.mvLe3.notCommander' }] }] },
  'Moria Scavenger': { status: 'full', activated: [
    { cost: '{T}', discardCost: true, text: '{T}, Discard a card: Draw a card. If the discarded card was a creature card, amass Orcs 1.', do: [{ draw: 1 }, { ...orcs(1), onlyIf: { discardedCreature: true } }] },
  ] },
  'Fire of Orthanc': { status: 'full', spell: [{ target: 'artifact|land', text: 'Destroy target artifact or land. Creatures without flying can\'t block this turn.', do: [{ destroy: true }, { grantKeyword: 'cantBlock', to: 'all:creature.nonflying' }] }] },
  'The Balrog of Moria': { status: 'partial', cycled: { text: 'When you cycle this card, create two Treasure tokens.', do: [{ createToken: { kind: 'Treasure', n: 2 } }] } }, // its dies trigger: by hand
  'Cavern-Hoard Dragon': { status: 'full', costLess: 'oppArtifactsMax', triggers: [
    { on: 'combatDamagePlayer', text: 'Whenever this creature deals combat damage to a player, you create a Treasure token for each artifact that player controls.', do: [{ createToken: { kind: 'Treasure', n: { forEach: 'eventPlayerArtifacts', times: 1 } } }] },
  ] },
  'Fires of Mount Doom': { status: 'partial', triggers: [ // the {2}{R} impulse: by hand
    { on: 'etb', target: 'creature.notYou', text: 'When Fires of Mount Doom enters, it deals 2 damage to target creature an opponent controls. Destroy all Equipment attached to that creature.', do: [{ damage: 2 }, { destroyAttached: 'Equipment' }] },
  ] },
  'Corsairs of Umbar': { status: 'full', activated: [
    { cost: '{2}{U}', target: 'creature.Goblin/Orc/Pirate', text: "{2}{U}: Target Goblin, Orc, or Pirate can't be blocked this turn.", do: [{ grantKeyword: 'unblockable' }] },
  ], triggers: [
    { on: 'combatDamagePlayer', text: 'Whenever this creature deals combat damage to a player, amass Orcs 3.', do: [orcs(3)] },
  ] },

  // ---- Hosts of Mordor, the rest that fits the engine
  'Goblin Cratermaker': { status: 'full', activated: [ // "Choose one —": one ability per mode
    { cost: '{1}, sacrifice', target: 'creature', text: '{1}, Sacrifice this creature: This creature deals 2 damage to target creature.', do: [{ damage: 2 }] },
    { cost: '{1}, sacrifice', target: 'permanent.colorless.nonLand', text: '{1}, Sacrifice this creature: Destroy target colorless nonland permanent.', do: [{ destroy: true }] },
  ] },
  'Rampaging War Mammoth': { status: 'full', cycled: { target: 'artifact', upTo: 10, text: 'When you cycle this card, destroy up to X target artifacts.', do: [{ destroy: { firstX: true } }] } },
  'Field of Ruin': { status: 'full', activated: [
    { cost: '{2}, {T}, sacrifice', target: 'land.notYou.nonBasic', text: '{2}, {T}, Sacrifice this land: Destroy target nonbasic land an opponent controls. Each player searches their library for a basic land card, puts it onto the battlefield, then shuffles.', do: [{ destroy: true }, { searchEach: { type: 'Basic Land' } }] },
  ] },
  'Basalt Monolith': { status: 'full', static: [{ grant: ['doesntUntap'], filter: 'artifact.self' }], activated: [
    { cost: '{3}', text: '{3}: Untap this artifact.', do: [{ tap: false, to: 'self' }] },
  ] },
  'Scourge of the Throne': { status: 'full', triggers: [ // dethrone: keywords.js
    { on: 'attacks', first: true, if: { defenderMostLife: true }, text: "Whenever this creature attacks for the first time each turn, if it's attacking the player with the most life or tied for most life, untap all attacking creatures. After this phase, there is an additional combat phase.", do: [{ untapAll: 'creature.attacking.you' }, { extraCombat: 1 }] },
  ] },
  'Knollspine Dragon': { status: 'full', triggers: [
    { on: 'etb', may: true, target: 'opponent', text: 'When this creature enters, you may discard your hand and draw cards equal to the damage dealt to target opponent this turn.', do: [{ discard: 'hand' }, { draw: { forEach: 'targetDamageThisTurn', times: 1 } }] },
  ] },
  Anger: { status: 'full', graveyardStatic: { ifControl: 'Mountain', static: [{ grant: 'haste', filter: 'creature.you' }] } },
  'Treasure Nabber': { status: 'full', triggers: [
    { on: 'opponentTapsArtifactForMana', text: 'Whenever an opponent taps an artifact for mana, gain control of that artifact until the end of your next turn.', do: [{ gainControl: 'nextTurn', to: 'eventObject' }] },
  ] },

  // ---- Riders of Rohan and the Gondor deck (round C)
  'Bastion Protector': { status: 'full', static: [{ anthem: [2, 2], filter: 'creature.you.commander' }, { grant: 'indestructible', filter: 'creature.you.commander' }] },
  Earthquake: { status: 'full', spell: [{ text: 'Earthquake deals X damage to each creature without flying and each player.', do: [{ damageAll: { forEach: 'X', times: 1 }, filter: 'creature.nonflying' }, { damage: { forEach: 'X', times: 1 }, to: 'eachPlayer' }] }] },
  'Second Breakfast': { status: 'full', spell: [{ target: 'creature', upTo: 2, text: 'Up to two target creatures each get +2/+1 until end of turn. Create a Food token.', do: [{ pump: [2, 1] }, { createToken: FOOD }] }] },
  'Increasing Devotion': { status: 'full', spell: [{ text: 'Create five 1/1 white Human creature tokens. If this spell was cast from a graveyard, create ten of those tokens instead.', do: [{ createToken: { name: 'Human', pt: [1, 1], colors: ['W'], types: 'Token Creature — Human', keywords: [], text: '', n: { forEach: 'flashback', times: 5, plus: 5 } } }] }] },
  'Westfold Rider': { status: 'full', activated: [{ cost: 'sacrifice', speed: 'sorcery', target: 'artifact|enchantment', text: 'Sacrifice this creature: Destroy target artifact or enchantment. Activate only as a sorcery.', do: [{ destroy: true }] }] },
  'Humble Defector': { status: 'full', activated: [{ cost: '{T}', speed: 'yourTurn', target: 'opponent', text: '{T}: Draw two cards. Target opponent gains control of this creature. Activate only during your turn.', do: [{ draw: 2 }, { passControl: 'target' }] }] },
  'Meriadoc Brandybuck': { status: 'full', triggers: [
    { on: 'youAttack', if: { control: 'creature.attacking.you.Halfling' }, text: 'Whenever one or more Halflings you control attack a player, create a Food token.', do: [{ createToken: FOOD }] },
  ] },
  'Eastfarthing Farmer': { status: 'full', triggers: [
    { on: 'etb', target: 'creature.you', text: 'When this creature enters, create a Food token. When you do, target creature you control gets +1/+1 until end of turn for each Food you control.', do: [{ createToken: FOOD }, { pump: [{ forEach: 'artifact.you.Food', times: 1 }, { forEach: 'artifact.you.Food', times: 1 }] }] },
  ] },
  'Lost to Legend': { status: 'full', spell: [{ target: 'permanent.nonLand.historic', text: "Put target nonland historic permanent into its owner's library fourth from the top.", do: [{ tuck: 'fourth', to: 'target' }] }] },
  'Grey Host Reinforcements': { status: 'full', triggers: [
    { on: 'etb', target: 'player', text: "When this creature enters, exile target player's graveyard. Put a number of +1/+1 counters on this creature equal to the number of creature cards exiled this way.", do: [{ exileGraveyard: { countersEach: 1, countFilter: 'card.creature' }, to: 'target' }] },
  ] },
  'Sunset Revelry': { status: 'full', spell: [{ text: 'If an opponent has more life than you, you gain 4 life. If an opponent controls more creatures than you, create two 1/1 white Human creature tokens. If an opponent has more cards in hand than you, draw a card.', do: [
    { gainLife: 4, onlyIf: { opponentMore: 'life' } },
    { createToken: { name: 'Human', pt: [1, 1], colors: ['W'], types: 'Token Creature — Human', keywords: [], text: '', n: 2 }, onlyIf: { opponentMore: 'creatures' } },
    { draw: 1, onlyIf: { opponentMore: 'hand' } },
  ] }] },
  'Taunt from the Rampart': { status: 'full', spell: [{ text: "Goad all creatures your opponents control. Until your next turn, those creatures can't block.", do: [{ goad: true, to: 'all:creature.notYou' }, { cantBlockUntilYourTurn: true, to: 'all:creature.notYou' }] }] },
  'Shared Animosity': { status: 'full', triggers: [
    { on: 'creatureYouControlAttacks', text: 'Whenever a creature you control attacks, it gets +1/+0 until end of turn for each other attacking creature that shares a creature type with it.', do: [{ pump: [{ forEach: 'sharedTypeAttackers', times: 1 }, 0], to: 'eventObject' }] },
  ] },
  'Frontline Medic': { status: 'full', triggers: [
    { on: 'attacks', if: { attackedWith: 3 }, text: 'Battalion — Whenever this creature and at least two other creatures attack, creatures you control gain indestructible until end of turn.', do: [{ grantKeyword: 'indestructible', to: 'all:creature.you' }] },
  ], activated: [
    { cost: 'sacrifice', target: 'spell.withX', text: 'Sacrifice this creature: Counter target spell with {X} in its mana cost unless its controller pays {3}.', do: [{ counterUnless: '{3}' }] },
  ] },
  'Frontier Warmonger': { status: 'full', triggers: [
    { on: 'youAttack', text: 'Whenever one or more creatures attack one of your opponents or a planeswalker they control, those creatures gain menace until end of turn.', do: [{ grantKeyword: 'menace', to: 'all:creature.attacking.you' }] },
  ] },
  'Dearly Departed': { status: 'full', graveyardStatic: { static: [{ entersWith: { '+1/+1': 1 }, filter: 'creature.Human' }] } },
  'Éomer, King of Rohan': { status: 'full', entersWith: { '+1/+1': { forEach: 'creature.you.Human.other' } }, triggers: [
    { on: 'etb', target: 'player', text: 'When Éomer enters, target player becomes the monarch.', do: [{ monarch: true, to: 'target' }] },
    { on: 'etb', target: 'any', text: 'Éomer deals damage equal to its power to any target.', do: [{ damage: { forEach: 'selfPower', times: 1 } }] },
  ] },
  'Éowyn, Shieldmaiden': { status: 'full', triggers: [
    { on: 'yourCombat', if: { humanEntered: true }, text: 'At the beginning of combat on your turn, if another Human entered the battlefield under your control this turn, create two 2/2 red Human Knight creature tokens with trample and haste. Then if you control six or more Humans, draw a card.', do: [{ createToken: { name: 'Human Knight', pt: [2, 2], colors: ['R'], types: 'Token Creature — Human Knight', keywords: ['trample', 'haste'], text: 'Trample, haste', n: 2 } }, { draw: 1, onlyIf: { control: 'creature.you.Human', n: 6 } }] },
  ] },
  'Archivist of Gondor': { status: 'full', triggers: [
    { on: 'combatDamagePlayer', who: 'creature.you.commander', orSelf: 'commander', if: { noMonarch: true }, text: 'When your commander deals combat damage to a player, if there is no monarch, you become the monarch.', do: [{ monarch: true }] },
    { on: 'eachEndStep', if: { activeIsMonarch: true }, text: "At the beginning of the monarch's end step, that player draws a card.", do: [{ draw: 1, to: 'monarch' }] },
  ] },
  'Forth Eorlingas!': { status: 'full', spell: [{ text: 'Create X 2/2 red Human Knight creature tokens with trample and haste. Whenever one or more creatures you control deal combat damage to one or more players this turn, you become the monarch.', do: [
    { createToken: { name: 'Human Knight', pt: [2, 2], colors: ['R'], types: 'Token Creature — Human Knight', keywords: ['trample', 'haste'], text: 'Trample, haste', n: { forEach: 'X', times: 1 } } },
    { monarchOnDamageThisTurn: true },
  ] }] },
  'Court of Ire': { status: 'full', triggers: [
    { on: 'etb', text: 'When this enchantment enters, you become the monarch.', do: [{ monarch: true }] },
    { on: 'yourUpkeep', target: 'any', text: "At the beginning of your upkeep, this enchantment deals 2 damage to any target. If you're the monarch, it deals 7 damage instead.", do: [{ damage: { forEach: 'isMonarch', times: 5, plus: 2 } }] },
  ] },
  'Aragorn, King of Gondor': { status: 'full', triggers: [
    { on: 'etb', text: 'When Aragorn enters, you become the monarch.', do: [{ monarch: true }] },
    { on: 'attacks', target: 'creature', upTo: 1, text: "Whenever Aragorn attacks, up to one target creature can't block this turn. If you're the monarch, creatures can't block this turn.", do: [{ grantKeyword: 'cantBlock' }, { grantKeyword: 'cantBlock', to: 'all:creature', onlyIf: { monarch: true } }] },
  ] },
  'Call for Aid': { status: 'full', spell: [{ target: 'opponent', text: "Gain control of all creatures target opponent controls until end of turn. Untap those creatures. They gain haste until end of turn. You can't attack that player this turn. You can't sacrifice those creatures this turn.", do: [{ gainControl: 'eot', to: 'theirs:creature' }, { untapAll: true, to: 'theirs:creature' }, { grantKeyword: 'haste', to: 'theirs:creature' }] }] },
  'Unbreakable Formation': { status: 'full', spell: [{ text: 'Creatures you control gain indestructible until end of turn. Addendum — If you cast this spell during your main phase, put a +1/+1 counter on each of those creatures and they gain vigilance until end of turn.', do: [
    { grantKeyword: 'indestructible', to: 'all:creature.you' },
    { addCounter: 1, to: 'all:creature.you', onlyIf: { mainPhase: true } },
    { grantKeyword: 'vigilance', to: 'all:creature.you', onlyIf: { mainPhase: true } },
  ] }] },

  // ---- Elven Council: voting (effects.js `vote`; "Whenever players finish voting": on 'playersVoted')
  'Plea for Power': { status: 'full', spell: [{ do: [{ vote: { for: ['time', 'knowledge'], labels: { time: 'Time', knowledge: 'Knowledge' },
    most: { time: [{ extraTurn: true }], knowledge: [{ draw: 3 }] }, tie: 'knowledge' } }] }] },
  'Sail into the West': { status: 'full', spell: [{ do: [{ vote: { for: ['return', 'embark'], labels: { return: 'Return', embark: 'Embark' },
    most: {
      return: [{ forEachPlayer: { to: 'eachPlayer', do: [{ fromGraveyard: { cards: {}, to: 'hand', n: 2 } }] } }, { exileSpell: true }],
      embark: [{ forEachPlayer: { to: 'eachPlayer', do: [{ may: { prompt: 'discard your hand and draw seven cards?', do: [{ discard: 'hand' }, { draw: 7 }] } }] } }],
    }, tie: 'embark' } }] }] },
  'Travel Through Caradhras': { status: 'full', spell: [{ do: [{ vote: { for: ['redhorn', 'moria'], labels: { redhorn: 'Redhorn Pass', moria: 'Mines of Moria' },
    each: { redhorn: [{ search: { type: 'Basic Land', to: 'battlefield', tapped: true } }], moria: [{ fromGraveyard: { cards: {}, to: 'hand' } }] } } }, { exileSpell: true }] }] },
  'Trap the Trespassers': { status: 'full', spell: [{ do: [{ vote: { for: 'creature.notYou', secret: true,
    perVoted: [{ addCounter: { n: { forEach: 'votes', times: 1 }, kind: 'stun' }, to: 'target' }, { tap: true, to: 'target' }] } }] }] },
  'Círdan the Shipwright': { status: 'full', triggers: ['etb', 'attacks'].map((on) => ({ on, text: 'Secret council — each player secretly votes for a player. Each player draws a card for each vote they received. Each player who received no votes may put a permanent card from their hand onto the battlefield.',
    do: [{ vote: { for: 'player', secret: true, perVoted: [{ draw: { forEach: 'votes', times: 1 }, to: 'target' }],
      unvoted: [{ putFromHand: { cards: { types: ['Artifact', 'Creature', 'Enchantment', 'Land', 'Planeswalker', 'Battle'] } } }] } }] })) },
  'Elrond of the White Council': { status: 'full', triggers: [{ on: 'etb', text: 'Secret council — each player secretly votes for fellowship or aid. For each fellowship vote, the voter gives you a creature they control (it can\u2019t attack its owner). Then for each aid vote, a +1/+1 counter on each creature you control.',
    do: [{ vote: { for: ['fellowship', 'aid'], labels: { fellowship: 'Fellowship', aid: 'Aid' }, secret: true,
      each: { fellowship: [{ voterGives: true }], aid: [{ addCounter: 1, to: 'all:creature.you' }] } } }] }] },
  'Erestor of the Council': { status: 'full', triggers: [{ on: 'playersVoted', text: 'Whenever players finish voting, each opponent who voted for a choice you voted for creates a Treasure token. You scry X, where X is the number of opponents who voted for a choice you didn\u2019t vote for. Draw a card.',
    do: [{ forEachPlayer: { to: 'agreedOpponents', do: [{ createToken: { kind: 'Treasure' } }] } }, { scry: { forEach: 'disagreedOpponents', times: 1 } }, { draw: 1 }] }] },
  'Model of Unity': { status: 'full', triggers: [{ on: 'playersVoted', text: 'Whenever players finish voting, you and each opponent who voted for a choice you voted for may scry 2.',
    do: [{ forEachPlayer: { to: 'youAndAgreed', do: [{ scry: 2 }] } }] }] }, // its mana ability: read from the text
  'Galadriel, Elven-Queen': { status: 'full', triggers: [{ on: 'yourCombat', if: { otherElfEntered: true }, text: 'Will of the council — if another Elf entered under your control this turn, each player votes for dominion or guidance. Dominion: the Ring tempts you, then a +1/+1 counter on your Ring-bearer. Guidance (or a tie): draw a card.',
    do: [{ vote: { for: ['dominion', 'guidance'], labels: { dominion: 'Dominion', guidance: 'Guidance' },
      most: { dominion: [{ ringTempts: true }, { addCounter: 1, to: 'ringBearer' }], guidance: [{ draw: 1 }] }, tie: 'guidance' } }] }] },
  // ---- Elven Council: the rest
  'Swan Song': { status: 'full', spell: [{ target: 'spell.noncreature.nonartifact.nonplaneswalker.nonland', do: [{ counter: 'target' }, { createToken: { name: 'Bird', pt: [2, 2], colors: ['U'], types: 'Token Creature — Bird', keywords: ['flying'], text: 'Flying' }, to: 'targetController' }] }] },
  'Growth Spiral': { status: 'full', spell: [{ do: [{ draw: 1 }, { putFromHand: { cards: { types: ['Land'] } } }] }] },
  'Elvish Piper': { status: 'full', activated: [{ cost: '{G}, {T}', text: '{G}, {T}: You may put a creature card from your hand onto the battlefield.', do: [{ putFromHand: { cards: { types: ['Creature'] } } }] }] },
  'Learn from the Past': { status: 'full', spell: [{ target: 'player', do: [{ shuffleGraveyardIn: true, to: 'target' }, { draw: 1, to: 'you' }] }] },
  'Overwhelming Stampede': { status: 'full', spell: [{ do: [{ grantKeyword: 'trample', to: 'all:creature.you' }, { pump: [{ forEach: 'greatestPower:creature.you', times: 1 }, { forEach: 'greatestPower:creature.you', times: 1 }], to: 'all:creature.you' }] }] },
  'Devastation Tide': { status: 'partial', spell: [{ do: [{ bounceAll: 'permanent.nonland' }] }] }, // miracle: by hand
  'Mirkwood Elk': { status: 'full', triggers: ['etb', 'attacks'].map((on) => ({ on, target: 'card.yourGraveyard.Elf', text: 'Return target Elf card from your graveyard to your hand. You gain life equal to that card\u2019s power.', do: [{ gainLife: { forEach: 'targetPower', times: 1 } }, { toHand: true, to: 'target' }] })) },
  'Elven Farsight': { status: 'full', spell: [{ do: [{ scry: 3 }, { topToHandIf: 'Creature' }] }] },
  'Arbor Elf': { status: 'full', activated: [{ cost: '{T}', target: 'land.Forest', text: '{T}: Untap target Forest.', do: [{ tap: false, to: 'target' }] }] },
  'Whispersilk Cloak': { status: 'full', static: [{ grant: ['unblockable', 'shroud'], filter: 'creature.equipped' }] }, // equip: keywords.js
  // ---- Rohan and Gondor, second pass
  'Denethor, Stone Seer': { status: 'full', triggers: [{ on: 'etb', text: 'When Denethor enters, scry 2.', do: [{ scry: 2 }] }], activated: [
    { cost: '{3}{R}, {T}, sacrifice', target: 'player', target2: 'any', text: '{3}{R}, {T}, Sacrifice Denethor: Target player becomes the monarch. Denethor deals 3 damage to any target.', do: [{ monarch: true, to: 'target1' }, { damage: 3, to: 'target2' }] },
  ] },
  'Weathered Wayfarer': { status: 'full', activated: [
    { cost: '{W}, {T}', activeIf: { opponentMore: 'land' }, activeIfText: 'only if an opponent controls more lands than you', text: '{W}, {T}: Search your library for a land card, reveal it, put it into your hand, then shuffle. Activate only if an opponent controls more lands than you.', do: [{ search: { type: 'Land', to: 'hand' } }] },
  ] },
  'Prince Imrahil the Fair': { status: 'full', triggers: [{ on: 'youDrawSecond', text: 'Whenever you draw your second card each turn, create a 1/1 white Human Soldier creature token.', do: [{ createToken: { name: 'Human Soldier', pt: [1, 1], colors: ['W'], types: 'Token Creature — Human Soldier', keywords: [], text: '' } }] }] },
  'You Cannot Pass!': { status: 'full', spell: [{ target: 'creature.blockedWithLegend', do: [{ destroy: 'target' }] }] },
  'Gandalf, White Rider': { status: 'full', triggers: [
    { on: 'youCast', text: 'Whenever you cast a spell, creatures you control get +1/+0 until end of turn. Scry 1.', do: [{ pump: [1, 0], to: 'all:creature.you' }, { scry: 1 }] },
    { on: 'dies', text: 'When Gandalf dies, you may put it into its owner\u2019s library fifth from the top.', do: [{ may: { prompt: 'put Gandalf into its owner\u2019s library fifth from the top?', do: [{ tuck: 'fifth', to: 'diedCard' }] } }] },
  ] },
  'Palace Jailer': { status: 'full', triggers: [
    { on: 'etb', text: 'When this creature enters, you become the monarch.', do: [{ monarch: true }] },
    { on: 'etb', target: 'creature.notYou', text: 'When this creature enters, exile target creature an opponent controls until an opponent becomes the monarch.', do: [{ exileUntilMonarch: true }] },
  ] },
  'Visions of Glory': { status: 'partial', spell: [{ do: [{ createToken: { name: 'Human', pt: [1, 1], colors: ['W'], types: 'Token Creature — Human', keywords: [], text: '', n: { forEach: 'creature.you', times: 1 } } }] }] }, // the flashback discount: by hand
  // ---- Mordor, second pass
  'Lidless Gaze': { status: 'full', spell: [{ do: [{ impulse: 1, each: true, untilNext: true, anyMana: true }] }] }, // flashback: keywords.js
  'Hostage Taker': { status: 'full', triggers: [{ on: 'etb', target: 'permanent.other.Creature/Artifact', text: 'When this creature enters, exile another target creature or artifact until this creature leaves the battlefield. You may cast that card for as long as it remains exiled, and mana of any type can be spent to cast that spell.', do: [{ exile: 'untilSourceLeaves', castable: true }] }] },
  'Mordor Trebuchet': { status: 'full', triggers: [{ on: 'youAttack', if: { control: 'creature.attacking.you.Goblin/Orc' }, text: 'Whenever you attack with one or more Goblins and/or Orcs, create a 2/1 colorless Construct artifact creature token with flying named Ballistic Boulder that\u2019s tapped and attacking. Sacrifice that token at end of combat.',
    do: [{ createToken: { name: 'Ballistic Boulder', pt: [2, 1], colors: [], types: 'Token Artifact Creature — Construct', keywords: ['flying'], text: 'Flying', attacking: true, sacrificeAtEndCombat: true } }] }] },
  'Goblin Dark-Dwellers': { status: 'full', triggers: [{ on: 'etb', target: 'card.yourGraveyard.instantOrSorcery.mvLe3', may: true, text: 'When this creature enters, you may cast target instant or sorcery card with mana value 3 or less from your graveyard without paying its mana cost. If that spell would be put into your graveyard, exile it instead.', do: [{ castFromHandFree: { mvLe: 3, fromTarget: true, exileAfter: true } }] }] },
  // ---- Round G: the rest of the Middle-earth and Hobbit decks
  'Tidings of War': { status: 'full', spell: [{ text: 'Amass Goblins 1. If this spell was cast from a graveyard, amass Goblins 3 instead.', do: [{ amass: { type: 'Goblin', n: { forEach: 'flashback', times: 2, plus: 1 } } }] }] }, // flashback: keywords.js
  'Stone by Sunlight': { status: 'full', modes: [
    { target: 'creature.power4', text: 'Destroy target creature with power 4 or greater', do: [{ destroy: true }] },
    { target: 'creature', text: 'Until end of turn, target creature becomes an artifact in addition to its other types and gains indestructible', do: [{ addTypeEot: 'Artifact' }, { grantKeyword: 'indestructible' }] },
  ] },
  'Dwarven Mauler': { status: 'full', static: [{ equipCostLess: 2 }] },
  'Dwalin, Weaponmaster': { status: 'full', triggers: ['etb', 'attacks'].map((on) => ({ on, text: 'Whenever Dwalin enters or attacks, put a hone counter on each Equipment you control.', do: [{ addCounter: { n: 1, kind: 'hone' }, to: 'all:artifact.Equipment.you' }] })) }, // hone counters: layers.js
  'Iron Hills Stalwart': { status: 'full', triggers: [{ on: 'etb', target: 'permanent.you.Equipment', target2: 'creature.you', text: 'When this creature enters, attach target Equipment you control to up to one target creature you control.', do: [{ attachTargets: true }] }] },
  'Vow to Erebor': { status: 'full', spell: [{ target: 'creature.you', text: "Untap target creature you control. It gets +2/+2 until end of turn. If it's a Dwarf, you may attach an Equipment you control to it.", do: [{ untapAll: true, to: 'target' }, { pump: [2, 2] }, { mayAttach: 'Dwarf' }] }] },
  'Galadhrim Ambush': { status: 'full', spell: [{ text: 'Create X 1/1 green Elf Warrior creature tokens, where X is the number of attacking creatures. Prevent all combat damage that would be dealt this turn by non-Elf creatures.', do: [
    { createToken: { name: 'Elf Warrior', pt: [1, 1], colors: ['G'], types: 'Token Creature — Elf Warrior', keywords: [], text: '', n: { forEach: 'creature.attacking', times: 1 } } }, { preventCombatExcept: 'Elf' }] }] },
  'Windswift Slice': { status: 'full', spell: [{ target: 'creature.you', target2: 'creature.notYou', text: "Target creature you control deals damage equal to its power to target creature you don't control. Create a number of 1/1 green Elf Warrior creature tokens equal to the amount of excess damage dealt this way.",
    do: [{ bite: 'targets', excessToken: { name: 'Elf Warrior', pt: [1, 1], colors: ['G'], types: 'Token Creature — Elf Warrior', keywords: [], text: '' } }] }] },
  'Colossal Whale': { status: 'full', triggers: [{ on: 'attacks', may: true, target: 'creature.defending', text: 'Whenever this creature attacks, you may exile target creature defending player controls until this creature leaves the battlefield.', do: [{ exile: 'untilSourceLeaves' }] }] }, // islandwalk: keywords
  'Lothlórien Blade': { status: 'full', triggers: [{ on: 'attacks', who: 'equipped', target: 'creature.defending', text: 'Whenever equipped creature attacks, it deals damage equal to its power to target creature defending player controls.', do: [{ bite: 'eventObject' }] }] }, // equip Elf {2}, equip {5}: keywords
  'Fact or Fiction': { status: 'full', spell: [{ text: 'Reveal the top five cards of your library. An opponent separates those cards into two piles. Put one pile into your hand and the other into your graveyard.', do: [{ piles: 5, rest: 'graveyard' }] }] },
  'Mirror of Galadriel': { status: 'full', activated: [{ cost: '{5}, {T}', less: { forEach: 'creature.Legendary.you', times: 1 }, text: '{5}, {T}: Scry 1, then draw a card. This ability costs {1} less to activate for each legendary creature you control.', do: [{ scry: 1 }, { draw: 1 }] }] },
  'The Lonely Mountain': { status: 'full', entersTapped: { unlessControl: ['Equipment'] }, activated: [{ cost: '{4}{R}, {T}', speed: 'sorcery', less: { forEach: 'artifact.Equipment.you', times: 1 }, text: '{4}{R}, {T}: Create a 2/2 red Dwarf creature token. This ability costs {1} less to activate for each Equipment you control. Activate only as a sorcery.', do: [{ createToken: { name: 'Dwarf', pt: [2, 2], colors: ['R'], types: 'Token Creature — Dwarf', keywords: [], text: '' } }] }] },
  'Paradise Druid': { status: 'full', static: [{ grant: 'hexproof', filter: 'creature.self.untapped' }] }, // its mana ability: mana.js
  'Elvish Archdruid': { status: 'full', static: [{ anthem: [1, 1], filter: 'creature.you.other.Elf' }] }, // "{G} for each Elf": mana.js
  'Relic of Sauron': { status: 'full', activated: [{ cost: '{3}, {T}', text: '{3}, {T}: Draw two cards, then discard a card.', do: [{ draw: 2 }, { discard: 1 }] }] }, // its mana ability: mana.js
  'Song of Eärendil': { status: 'full', entersWith: { lore: 1 }, saga: { last: 3 }, triggers: [
    { on: 'chapter', chapter: 1, text: 'I — Scry 2, then draw two cards.', do: [{ scry: 2 }, { draw: 2 }] },
    { on: 'chapter', chapter: 2, text: 'II — Create a Treasure token and a 2/2 blue Bird creature token with flying.', do: [{ createToken: { kind: 'Treasure' } }, { createToken: { name: 'Bird', pt: [2, 2], colors: ['U'], types: 'Token Creature — Bird', keywords: ['flying'], text: 'Flying' } }] },
    { on: 'chapter', chapter: 3, text: 'III — Put a flying counter on each creature you control without flying.', do: [{ addCounter: { n: 1, kind: 'flying' }, to: 'all:creature.you.nonflying' }] },
  ] },
  'Haldir, Lórien Lieutenant': { status: 'full', entersWith: { '+1/+1': 'X' }, activated: [{ cost: '{5}{G}', text: '{5}{G}: Until end of turn, other Elves you control gain vigilance and get +1/+1 for each +1/+1 counter on Haldir.',
    do: [{ grantKeyword: 'vigilance', to: 'all:creature.you.other.Elf' }, { pump: [{ forEach: 'selfCounters:+1/+1', times: 1 }, { forEach: 'selfCounters:+1/+1', times: 1 }], to: 'all:creature.you.other.Elf' }] }] },
  'Realm Seekers': { status: 'full', entersWith: { '+1/+1': { forEach: 'cardsInHands', times: 1 } },
    activated: [{ cost: '{2}{G}', removeCounters: { n: 1, kind: '+1/+1' }, text: '{2}{G}, Remove a +1/+1 counter from Realm Seekers: Search your library for a land card, reveal it, put it into your hand, then shuffle.', do: [{ search: { type: 'Land', to: 'hand' } }] }] },
  'Smaug the Magnificent': { status: 'full', triggers: [
    { on: 'attacks', target: 'any', text: 'Whenever Smaug attacks, he deals damage equal to the number of Treasures you control to any target.', do: [{ damage: { forEach: 'artifact.Treasure.you', times: 1 } }] },
    { on: 'yourUpkeep', text: 'At the beginning of your upkeep, create a Treasure token.', do: [{ createToken: { kind: 'Treasure' } }] },
  ] },
  'The Great Goblin': { status: 'full', triggers: [
    { on: 'countersPut', byYou: true, who: 'creature.you.Goblin/Orc/Army', orSelf: true, target: 'opponent', text: 'Whenever you put one or more counters on a Goblin, Orc, or Army you control, The Great Goblin deals 2 damage to target opponent.', do: [{ damage: 2 }] },
    { on: 'creatureYouControlDies', if: { eventIs: 'creature.Goblin/Orc/Army' }, text: 'Whenever another Goblin, Orc, or Army you control dies, exile the top card of your library. You may play it until the end of your next turn.', do: [{ impulse: 1, untilNext: true }] },
  ] },
  "Azog, Moria's Ruin": { status: 'full', triggers: [{ on: 'etb', target: 'creature.other', upTo: 1, text: "When Azog enters, destroy up to one other target creature. Its controller amasses Goblins X, where X is that creature's power. If you controlled that creature, draw a card.",
    do: [{ draw: { forEach: 'targetYours', times: 1 } }, { amass: { type: 'Goblin', n: { forEach: 'targetLivePower', times: 1 }, who: 'targetController' } }, { destroy: true }] }] },
  'Frodo, Determined Hero': { status: 'full', static: [{ preventDamageToSelf: 'yourTurn' }], triggers: ['etb', 'attacks'].map((on) => ({ on, may: true, target: 'permanent.you.Equipment.mv2.mvLe3', text: 'Whenever Frodo enters or attacks, you may attach target Equipment you control with mana value 2 or 3 to Frodo.', do: [{ attachToSelf: true }] })) },
  "Bilbo's Ring": { status: 'full', static: [{ grant: ['hexproof', 'unblockable'], filter: 'creature.equipped', if: { yourTurn: true } }], triggers: [
    { on: 'attacks', who: 'equipped', if: { attackedAlone: true }, text: 'Whenever equipped creature attacks alone, you draw a card and you lose 1 life.', do: [{ draw: 1 }, { loseLife: 1, to: 'you' }] },
  ] }, // equip Halfling {1}, equip {4}: keywords
  'Arwen, Weaver of Hope': { status: 'full', static: [{ entersWith: { '+1/+1': { forEach: 'selfToughness', times: 1 } }, filter: 'creature.other' }] },
  'Seeds of Renewal': { status: 'full', costLess: 'perOpponent', spell: [{ target: 'card.yourGraveyard', upTo: 2, do: [{ toHand: true, to: 'target' }, { exileSpell: true }] }] },

  // ---- Round G, second batch
  'Crown of Gondor': { status: 'full', equipLess: { forEach: 'isMonarch', times: 3 }, static: [{ anthem: [{ forEach: 'creature.you', times: 1 }, { forEach: 'creature.you', times: 1 }], filter: 'creature.equipped' }], triggers: [
    { on: 'etb', who: 'creature.you.Legendary', if: { noMonarch: true }, text: 'When a legendary creature you control enters, if there is no monarch, you become the monarch.', do: [{ monarch: true }] },
  ] }, // equip {4}: keywords; {3} less while you're the monarch
  "Marshal's Anthem": { status: 'full', kicker: true, static: [{ anthem: [1, 1], filter: 'creature.you' }], triggers: [
    { on: 'etb', target: 'card.creature.yourGraveyard', upTo: 'kicked', text: 'When this enchantment enters, return up to X target creature cards from your graveyard to the battlefield, where X is the number of times this enchantment was kicked.', do: [{ reanimate: true }] },
  ] },
  'Door of Destinies': { status: 'full', chooseType: true, static: [{ anthem: [{ forEach: 'selfCounters:charge', times: 1 }, { forEach: 'selfCounters:charge', times: 1 }], filter: 'creature.you.chosenType' }], triggers: [
    { on: 'youCastSpell', spell: 'spell.chosenType', text: 'Whenever you cast a spell of the chosen type, put a charge counter on this artifact.', do: [{ addCounter: { n: 1, kind: 'charge' }, to: 'self' }] },
  ] },
  'Verge Rangers': { status: 'full', static: [{ seeTop: true }, { playLandsFrom: 'libraryTop', if: { opponentMore: 'land' } }] },
  'Heirloom Blade': { status: 'full', static: [{ anthem: [3, 1], filter: 'creature.equipped' }], triggers: [
    { on: 'dies', who: 'equipped', text: 'Whenever equipped creature dies, you may reveal cards from the top of your library until you reveal a creature card that shares a creature type with it. Put that card into your hand and the rest on the bottom of your library in a random order.', do: [{ may: { prompt: 'reveal cards until a creature card that shares a creature type with it?', do: [{ revealUntilShares: true }] } }] },
  ] },
  'Peregrin Took': { status: 'full', static: [{ extraFood: true }], activated: [{ cost: '', sacrificeCost: 'permanent.you.Food', sacrificeN: 3, text: 'Sacrifice three Foods: Draw a card.', do: [{ draw: 1 }] }] },
  'Celeborn the Wise': { status: 'full', triggers: [
    { on: 'youAttack', if: { control: 'creature.attacking.you.Elf' }, text: 'Whenever you attack with one or more Elves, scry 1.', do: [{ scry: 1 }] },
    { on: 'youScry', text: 'Whenever you scry, Celeborn gets +1/+1 until end of turn for each card looked at while scrying this way.', do: [{ pump: [eventN, eventN], to: 'self' }] },
  ] },
  'Trading Post': { status: 'full', activated: [
    { cost: '{1}, {T}', discardCost: true, text: '{1}, {T}, Discard a card: You gain 4 life.', do: [{ gainLife: 4 }] },
    { cost: '{1}, {T}', lifeCost: 1, text: '{1}, {T}, Pay 1 life: Create a 0/1 white Goat creature token.', do: [{ createToken: { name: 'Goat', pt: [0, 1], colors: ['W'], types: 'Token Creature — Goat', keywords: [], text: '' } }] },
    { cost: '{1}, {T}', sacrificeCost: 'creature.you', target: 'card.artifact.yourGraveyard', text: '{1}, {T}, Sacrifice a creature: Return target artifact card from your graveyard to your hand.', do: [{ toHand: true }] },
    { cost: '{1}, {T}', sacrificeCost: 'artifact.you', text: '{1}, {T}, Sacrifice an artifact: Draw a card.', do: [{ draw: 1 }] },
  ] },
  'Bilbo, Birthday Celebrant': { status: 'full', static: [{ lifeGainPlus: 1 }], activated: [
    { cost: '{2}{W}{B}{G}, {T}', activeIf: { lifeAtLeast: 111 }, activeIfText: 'you need 111 or more life', text: '{2}{W}{B}{G}, {T}, Exile Bilbo: Search your library for any number of creature cards, put them onto the battlefield, then shuffle. Activate only if you have 111 or more life.', do: [{ exile: true, to: 'self' }, { search: { type: 'Creature', n: 99, to: 'battlefield' } }] },
  ] },
};
