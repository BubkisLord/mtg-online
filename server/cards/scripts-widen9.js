// The ninth batch of the most-played Commander cards that still needed a hand-written script (ranked 1,664 to 1,769, 31 Dec 2026).
const full = (s) => ({ status: 'full', ...s });
const token = (name, pt, colors, types, keywords = [], text = '') => ({ name, pt, colors, types: `Token ${types}`, keywords, text });
const TREASURE = { createToken: { kind: 'Treasure', n: 1 } };
const levelUp = (cost, to) => ({ cost, speed: 'sorcery', activeIf: { levelIs: to - 1 }, activeIfText: to === 2 ? 'it is already level 2 or higher' : `it needs to be level ${to - 1}`, text: `${cost}: Level ${to}`, do: [{ levelUp: to }] });
const ZOMBIES = { forEach: 'permanent.you.Zombie' };
const BIGGEST = { forEach: 'greatestPower:creature.you' };
const AIS = ['spell.Artifact', 'spell.Instant', 'spell.Sorcery'];

export const WIDEN9_SCRIPTS = {
  // ---- mana, lands and casting ----
  'Crypt of Agadeem': full({ entersTapped: true, activated: [{ cost: '{2}, {T}', text: '{2}, {T}: Add {B} for each black creature card in your graveyard.', do: [{ addManaEach: { color: 'B', n: { forEach: 'card.creature.yourGraveyard.black' } } }] }] }),
  'Extraplanar Lens': full({ static: [{ landManaExtra: 'produced', allPlayers: true, sameAsExiled: true }], triggers: [{ on: 'etb', may: true, target: 'land.you', text: 'Imprint — When this artifact enters, you may exile target land you control.', do: [{ lensImprint: true }] }] }),
  'Ilysian Caryatid': full({}),
  'Gwenna, Eyes of Gaea': full({ triggers: [{ on: 'youCastSpell', spell: 'spell.Creature.power5', text: 'Whenever you cast a creature spell with power 5 or greater, put a +1/+1 counter on Gwenna and untap it.', do: [{ addCounter: 1, to: 'self' }, { tap: false, to: 'self' }] }] }),
  'Runaway Steam-Kin': full({ triggers: [{ on: 'youCastSpell', spell: 'spell.red', if: { selfCounters: { kind: '+1/+1', atMost: 2 } }, text: 'Whenever you cast a red spell, if this creature has fewer than three +1/+1 counters on it, put a +1/+1 counter on this creature.', do: [{ addCounter: 1, to: 'self' }] }], activated: [
    { cost: '', removeCounters: { kind: '+1/+1', n: 3 }, text: 'Remove three +1/+1 counters from this creature: Add {R}{R}{R}.', do: [{ addMana: '{R}{R}{R}' }] },
  ] }),
  'Defiler of Vigor': full({ static: [{ greenByLife: true }], triggers: [{ on: 'youCastSpell', spell: 'spell.permanentCard.green', text: 'Whenever you cast a green permanent spell, put a +1/+1 counter on each creature you control.', do: [{ addCounter: 1, to: 'all:creature.you' }] }] }),
  'Leyline of the Guildpact': full({ allColors: true, static: [{ setColors: ['W', 'U', 'B', 'R', 'G'], filter: 'permanent.you.nonLand' }, ...['Plains', 'Island', 'Swamp', 'Mountain', 'Forest'].map((t) => ({ addSubtype: t, filter: 'land.you' })), { grantMana: 'any', filter: 'land.you' }] }), // on the battlefield from the opening hand: read from its text
  'Moonsilver Key': full({ activated: [{ cost: '{1}, {T}, sacrifice', text: '{1}, {T}, Sacrifice this artifact: Search your library for an artifact card with a mana ability or a basic land card, reveal it, put it into your hand, then shuffle.', do: [{ search: { either: [{ type: 'Artifact', makesMana: true }, { type: 'Basic Land' }], label: 'an artifact card with a mana ability or a basic land card', to: 'hand' } }] }] }),
  'Traverse the Outlands': full({ spell: [{ text: 'Search your library for up to X basic land cards, where X is the greatest power among creatures you control. Put those cards onto the battlefield tapped, then shuffle.', do: [{ search: { type: 'Basic Land', n: BIGGEST, to: 'battlefield', tapped: true } }] }] }),
  'Open the Way': full({ xPlayers: true, spell: [{ text: 'Reveal cards from the top of your library until you reveal X land cards. Put those land cards onto the battlefield tapped and the rest on the bottom of your library in a random order.', do: [{ openTheWay: { forEach: 'X' } }] }] }),
  'Hoarding Broodlord': full({ static: [{ exileConvoke: true }], triggers: [{ on: 'etb', text: 'When this creature enters, search your library for a card, exile it face down, then shuffle. For as long as that card remains exiled, you may play it.', do: [{ searchToPlay: 'you' }] }] }),
  'Chainer, Nightmare Adept': full({ activated: [{ cost: '', discardCost: true, oncePerTurn: true, text: 'Discard a card: You may cast a creature spell from your graveyard this turn. Activate only once each turn.', do: [{ yardCreature: true }] }], triggers: [
    { on: 'etb', who: 'creature.you.nontoken', orSelf: true, if: { ability: { notFromHand: true } }, text: 'Whenever a nontoken creature you control enters, if you didn’t cast it from your hand, it gains haste until your next turn.', do: [{ hasteTillYourTurn: true }] },
  ] }),
  'Traveling Chocobo': full({ static: [{ seeTop: true }, { playLandsFrom: 'libraryTop' }, { castFromTop: { type: 'Bird', subtype: true } }], triggersAgainFor: { entered: 'permanent.you.Land/Bird' } }),

  // ---- creatures ----
  'Starfield Vocalist': full({ triggersAgainFor: { entered: true } }),
  'Twenty-Toed Toad': full({ static: [{ maxHandSize: 20 }], triggers: [
    { on: 'youAttack', atLeast: 2, filter: 'creature', text: 'Whenever you attack with two or more creatures, put a +1/+1 counter on this creature and draw a card.', do: [{ addCounter: 1, to: 'self' }, { draw: 1 }] },
    { on: 'attacks', text: 'Whenever this creature attacks, you win the game if there are twenty or more counters on it or you have twenty or more cards in hand.', do: [{ winGame: true, onlyIf: { ability: { toadWins: 20 } } }] },
  ] }),
  'Knuckles the Echidna': full({ triggers: [
    { on: 'creaturesYouControlHitPlayer', text: 'Whenever one or more creatures you control deal combat damage to a player, create a Treasure token.', do: [TREASURE] },
    { on: 'yourUpkeep', if: { control: 'artifact.you', n: 30 }, text: 'Treasure Hunter — At the beginning of your upkeep, if you control thirty or more artifacts, you win the game.', do: [{ winGame: true }] },
  ] }),
  'Jin-Gitaxias, Core Augur': full({ static: [{ foesHandLess: 7 }], triggers: [{ on: 'yourEndStep', text: 'At the beginning of your end step, draw seven cards.', do: [{ draw: 7 }] }] }),
  'Jin-Gitaxias, Progress Tyrant': full({ triggers: [
    { on: 'youCastSpell', spell: AIS, oncePerTurn: true, text: 'Whenever you cast an artifact, instant, or sorcery spell, copy that spell. You may choose new targets for the copy. This ability triggers only once each turn.', do: [{ copyCastSpell: true }] },
    { on: 'opponentCastSpell', spell: AIS, oncePerTurn: true, text: 'Whenever an opponent casts an artifact, instant, or sorcery spell, counter that spell. This ability triggers only once each turn.', do: [{ counter: true, to: 'eventSpell' }] },
  ] }),
  'Massacre Girl, Known Killer': full({ static: [{ grant: ['wither'], filter: 'creature.you' }], triggers: [{ on: 'dies', who: 'creature.notYou', if: { ability: { hadToughness0: true } }, text: 'Whenever a creature an opponent controls dies, if its toughness was less than 1, draw a card.', do: [{ draw: 1 }] }] }),
  Gingerbrute: full({ activated: [
    { cost: '{1}', text: '{1}: This creature can’t be blocked this turn except by creatures with haste.', do: [{ hasteBlockersOnly: true, to: 'self' }] },
    { cost: '{2}, {T}, sacrifice', text: '{2}, {T}, Sacrifice this creature: You gain 3 life.', do: [{ gainLife: 3 }] },
  ] }),
  'Ardenn, Intrepid Archaeologist': full({ triggers: [{ on: 'yourCombat', target: 'player|permanent', text: 'At the beginning of combat on your turn, you may attach any number of Auras and Equipment you control to target permanent or player.', do: [{ attachAny: true }] }] }),
  'The Scarab God': full({ triggers: [
    { on: 'yourUpkeep', text: 'At the beginning of your upkeep, each opponent loses X life and you scry X, where X is the number of Zombies you control.', do: [{ loseLife: ZOMBIES, to: 'eachOpponent' }, { scry: ZOMBIES }] },
    { on: 'dies', text: 'When The Scarab God dies, return it to its owner’s hand at the beginning of the next end step.', do: [{ returnAtEndStep: 'hand' }] },
  ], activated: [{ cost: '{2}{U}{B}', target: 'card.creature', text: '{2}{U}{B}: Exile target creature card from a graveyard. Create a token that’s a copy of it, except it’s a 4/4 black Zombie.', do: [{ exileCopyAs: { pt: [4, 4], colors: ['B'], subtype: 'Zombie' } }] }] }),
  'Daxos, Blessed by the Sun': full({ cdaPt: { count: 'devotion:W', toughOnly: true }, triggers: ['etb', 'dies'].map((on) => ({ on, who: 'creature.you.other', text: 'Whenever another creature you control enters or dies, you gain 1 life.', do: [{ gainLife: 1 }] })) }),
  'Firemane Commando': full({ triggers: [
    { on: 'youAttack', atLeast: 2, filter: 'creature', text: 'Whenever you attack with two or more creatures, draw a card.', do: [{ draw: 1 }] },
    { on: 'otherAttacksWithTwo', text: 'Whenever another player attacks with two or more creatures, they draw a card if none of those creatures attacked you.', do: [{ attackerDraws: 1 }] },
  ] }),
  'Jaxis, the Troublemaker': full({ activated: [{ cost: '{R}, {T}', discardCost: true, speed: 'sorcery', target: 'creature.you.other', text: '{R}, {T}, Discard a card: Create a token that’s a copy of another target creature you control. It gains haste and “When this token dies, draw a card.” Sacrifice it at the beginning of the next end step. Activate only as a sorcery.', do: [{ copyToken: 1, to: 'target', haste: true, diesDraw: true, sacAtEnd: true }] }] }),

  // ---- artifacts, Equipment and Auras ----
  'Twinning Staff': full({ static: [{ copiesPlus: 1 }], activated: [{ cost: '{7}, {T}', target: 'spell.instantOrSorcery.you', text: '{7}, {T}: Copy target instant or sorcery spell you control. You may choose new targets for the copy.', do: [{ copyTargetSpell: true }] }] }),
  "Illusionist's Bracers": full({ triggers: [{ on: 'abilityActivated', who: 'equipped', text: 'Whenever an ability of equipped creature is activated, if it isn’t a mana ability, copy that ability. You may choose new targets for the copy.', do: [{ copyEventAbility: true }] }] }),
  'Sword of Truth and Justice': full({ static: [{ anthem: [2, 2], filter: 'creature.equipped' }, { grant: ['protection from white', 'protection from blue'], filter: 'creature.equipped' }], triggers: [
    { on: 'combatDamagePlayer', who: 'equipped', text: 'Whenever equipped creature deals combat damage to a player, put a +1/+1 counter on a creature you control, then proliferate.', do: [{ growOne: 1 }, { proliferate: 1 }] },
  ] }),
  'Spirit Mantle': full({ aura: 'creature', static: [{ anthem: [1, 1], filter: 'creature.enchanted' }, { grant: ['protection from creatures'], filter: 'creature.enchanted' }] }),
  'The Skullspore Nexus': full({ costLess: BIGGEST, triggers: [{ on: 'nontokensOfYoursDie', batch: true, batchSum: true, text: 'Whenever one or more nontoken creatures you control die, create a green Fungus Dinosaur creature token with base power and toughness each equal to the total power of those creatures.', do: [{ createToken: { ...token('Fungus Dinosaur', [0, 0], ['G'], 'Creature — Fungus Dinosaur'), pt: [{ forEach: 'eventN' }, { forEach: 'eventN' }] } }] }], activated: [
    { cost: '{2}, {T}', target: 'creature', text: '{2}, {T}: Double target creature’s power until end of turn.', do: [{ doublePT: {} }] },
  ] }),
  'Mirror Box': full({ static: [{ noLegendRule: true }, { anthem: [1, 1], filter: 'creature.you.Legendary' }, { anthem: [{ forEach: 'widen9:sameName' }, { forEach: 'widen9:sameName' }], filter: 'creature.you.nontoken' }] }),
  'The Aetherspark': full({ safeAttached: true, triggers: [
    { on: 'attachedDealsCombatDamage', if: { yourTurn: true }, text: 'Whenever equipped creature deals combat damage during your turn, put that many loyalty counters on The Aetherspark.', do: [{ addCounter: { kind: 'loyalty', n: { forEach: 'eventN' } }, to: 'self' }] },
  ], activated: [
    { cost: '', loyalty: 1, speed: 'sorcery', target: 'creature.you', upTo: 1, text: '+1: Attach The Aetherspark to up to one target creature you control. Put a +1/+1 counter on that creature.', do: [{ attachSelfTo: true }, { addCounter: 1, to: 'target' }] },
    { cost: '', loyalty: -5, speed: 'sorcery', text: '−5: Draw two cards.', do: [{ draw: 2 }] },
    { cost: '', loyalty: -10, speed: 'sorcery', text: '−10: Add ten mana of any one color.', do: [{ addManaOneColor: 10 }] },
  ] }),

  // ---- enchantments ----
  'Oversold Cemetery': full({ triggers: [{ on: 'yourUpkeep', if: { graveyardCount: { count: 'card.creature.yourGraveyard', n: 4 } }, may: true, target: 'card.creature.yourGraveyard', text: 'At the beginning of your upkeep, if you have four or more creature cards in your graveyard, you may return target creature card from your graveyard to your hand.', do: [{ toHand: true }] }] }),
  "Proft's Eidetic Memory": full({ static: [{ noMaxHandSize: true }], triggers: [
    { on: 'etb', text: 'When Proft’s Eidetic Memory enters, draw a card.', do: [{ draw: 1 }] },
    { on: 'yourCombat', if: { ability: { drawnAtLeast: 2 } }, target: 'creature.you', text: 'At the beginning of combat on your turn, if you’ve drawn more than one card this turn, put X +1/+1 counters on target creature you control, where X is the number of cards you’ve drawn this turn minus one.', do: [{ addCounter: { forEach: 'cardsDrawnThisTurn', plus: -1 }, to: 'target' }] },
  ] }),
  'Druid Class': full({ static: [{ extraLands: 1, if: { level: 2 } }], activated: [levelUp('{2}{G}', 2), levelUp('{4}{G}', 3)], triggers: [
    { on: 'landYouControlEnters', text: 'Landfall — Whenever a land you control enters, you gain 1 life.', do: [{ gainLife: 1 }] },
    { on: 'becomesLevel', level: 3, target: 'land.you', text: 'When this Class becomes level 3, target land you control becomes a creature with haste and “This creature’s power and toughness are each equal to the number of lands you control.” It’s still a land.', do: [{ landArmy: true }] },
  ] }),
  'Intruder Alarm': full({ static: [{ grant: ['doesntUntap'], filter: 'creature' }], triggers: [{ on: 'creatureEnters', text: 'Whenever a creature enters, untap all creatures.', do: [{ tap: false, to: 'all:creature' }] }] }),
  'Fable of the Mirror-Breaker': full({ entersWith: { lore: 1 }, saga: { last: 3 }, triggers: [
    { on: 'chapter', chapter: 1, text: 'I — Create a 2/2 red Goblin Shaman creature token with “Whenever this token attacks, create a Treasure token.”', do: [{ createToken: { ...token('Goblin Shaman', [2, 2], ['R'], 'Creature — Goblin Shaman', [], 'Whenever this token attacks, create a Treasure token.'), script: { triggers: [{ on: 'attacks', text: 'Whenever this token attacks, create a Treasure token.', do: [TREASURE] }] } } }] },
    { on: 'chapter', chapter: 2, text: 'II — You may discard up to two cards. If you do, draw that many cards.', do: [{ discardThenDraw: 2 }] },
    { on: 'chapter', chapter: 3, text: 'III — Exile this Saga, then return it to the battlefield transformed under your control.', do: [{ exileReturnTransformed: 'you' }] },
  ] }),
  'Reflection of Kiki-Jiki': full({ activated: [{ cost: '{1}, {T}', target: 'creature.you.other.nonLegendary', text: '{1}, {T}: Create a token that’s a copy of another target nonlegendary creature you control, except it has haste. Sacrifice it at the beginning of the next end step.', do: [{ copyToken: 1, to: 'target', haste: true, sacAtEnd: true }] }] }),

  // ---- instants and sorceries ----
  'Lively Dirge': full({ choose: 2, chooseMin: 1, modes: [
    { cost: '{1}', text: 'Search your library for a card, put it into your graveyard, then shuffle.', do: [{ search: { to: 'graveyard' } }] },
    { cost: '{2}', text: 'Return up to two creature cards with total mana value 4 or less from your graveyard to the battlefield.', do: [{ dirge: { n: 2, total: 4 } }] },
  ] }),
  'Run Away Together': full({ spell: [{ target: 'creature', count: 2, onePerController: true, text: 'Choose two target creatures controlled by different players. Return those creatures to their owners’ hands.', do: [{ toHand: true }] }] }),
  'Call the Coppercoats': full({ strive: '{1}{W}', spell: [{ target: 'opponent', upTo: 99, text: 'Choose any number of target opponents. Create X 1/1 white Human Soldier creature tokens, where X is the number of creatures those opponents control.', do: [{ createToken: { ...token('Human Soldier', [1, 1], ['W'], 'Creature — Human Soldier'), n: { forEach: 'widen9:targetsCreatures' } } }] }] }),
  "Praetor's Grasp": full({ spell: [{ target: 'opponent', text: 'Search target opponent’s library for a card and exile it face down. Then that player shuffles. You may play that card for as long as it remains exiled.', do: [{ searchToPlay: 'target' }] }] }),
  Commandeer: full({ exileInstead: { n: 2, color: 'U', label: 'two blue cards' }, spell: [{ target: 'spell.nonCreature', text: 'Gain control of target noncreature spell. You may choose new targets for it.', do: [{ takeSpell: true }, { newTargets: true }] }] }),
  'Blood Money': full({ spell: [{ text: 'Destroy all creatures. For each nontoken creature destroyed this way, you create a tapped Treasure token.', do: [{ destroyAll: 'Creature' }, { createToken: { kind: 'Treasure', tapped: true, n: { forEach: 'widen9:nontokenDestroyed' } } }] }] }),
  'Flame of Anor': full({ choose: 1, chooseMin: 1, moreModes: { if: { control: 'permanent.you.Wizard', n: 1 }, choose: 2 }, modes: [
    { target: 'player', text: 'Target player draws two cards.', do: [{ draw: 2, to: 'target' }] },
    { target: 'artifact', text: 'Destroy target artifact.', do: [{ destroy: true }] },
    { target: 'creature', text: 'Flame of Anor deals 5 damage to target creature.', do: [{ damage: 5 }] },
  ] }),
  'Molten Duplication': full({ spell: [{ target: 'artifact|creature.you', text: 'Create a token that’s a copy of target artifact or creature you control, except it’s an artifact in addition to its other types. It gains haste until end of turn. Sacrifice it at the beginning of the next end step.', do: [{ copyToken: 1, to: 'target', addArtifact: true, haste: true, sacAtEnd: true }] }] }),
  'Supernatural Stamina': full({ spell: [{ target: 'creature', text: 'Until end of turn, target creature gets +2/+0 and gains “When this creature dies, return it to the battlefield tapped under its owner’s control.”', do: [{ pump: [2, 0] }, { watchDies: { which: 0, text: 'When this creature dies, return it to the battlefield tapped under its owner’s control.', do: [{ returnDied: 'battlefieldTapped' }] } }] }] }),
  'Call Forth the Tempest': full({ spell: [{ text: 'Call Forth the Tempest deals damage to each creature your opponents control equal to the total mana value of other spells you’ve cast this turn.', do: [{ damage: { forEach: 'widen9:otherSpellsMv' }, to: 'all:creature.notYou' }] }] }), // cascade, cascade: read from its text
};
