// The newest precons, fifth part (see scripts-loaded.js): the starter decks and the first Secret Lair decks. One-off effects (fx) and conditions: game/effects-loaded5.js.
const full = (s) => ({ status: 'full', ...s });
const plus = (s) => ({ status: 'full', plus: true, ...s });
const token = (name, pt, colors, types, keywords = [], text = '') => ({ name, pt, colors, types: `Token ${types}`, keywords, text });
const GOBLIN = token('Goblin', [1, 1], ['R'], 'Creature — Goblin'), HASTY = token('Soldier', [1, 1], ['R'], 'Creature — Soldier', ['haste'], 'Haste');
const SPAWN = { ...token('Eldrazi Spawn', [0, 1], [], 'Creature — Eldrazi Spawn', [], 'Sacrifice this token: Add {C}.') };

export const LOADED5_SCRIPTS = {
  // ---- the starter decks ----
  'Oakhame Adversary': plus({ costLessIf: { n: 2, if: { fx: 'foeHas', arg: 'permanent.green' } } }),
  'Run Afoul': full({ spell: [{ target: 'opponent', do: [{ sacrificeEach: { filter: 'creature.flying', n: 1, label: 'creature with flying' }, to: 'target' }] }] }),
  'Falkenrath Forebear': plus({ activated: [{ cost: '{B}', from: 'graveyard', keep: true, sacrificeCost: 'permanent.you.Blood.token', sacrificeN: 2, text: '{B}, Sacrifice two Blood tokens: Return this card from your graveyard to the battlefield.', do: [{ selfFromGraveyard: 'battlefield' }] }] }),
  'Anje, Maid of Dishonor': full({ triggers: [{ on: 'etb', who: 'permanent.you.Vampire', orSelf: true, oncePerTurn: true, text: 'Whenever Anje and/or one or more other Vampires you control enter, create a Blood token. This ability triggers only once each turn.', do: [{ createToken: { kind: 'Blood' } }] }], activated: [{ cost: '{2}', sacrificeCost: 'creature.you.other or permanent.you.Blood.token', text: '{2}, Sacrifice another creature or a Blood token: Each opponent loses 2 life and you gain 2 life.', do: [{ loseLife: 2, to: 'eachOpponent' }, { gainLife: 2 }] }] }),
  'Test of Talents': full({ spell: [{ target: 'spell.instantOrSorcery', do: [{ fx: 'counterName', arg: { draw: true } }] }] }),
  'Invasive Surgery': full({ spell: [{ target: 'spell.Sorcery', do: [{ fx: 'counterName', arg: { delirium: true } }] }] }),
  'Cry of the Carnarium': full({ spell: [{ do: [{ pump: [-2, -2], to: 'all:creature' }, { fx: 'carnarium' }] }] }),
  'Go Blank': full({ spell: [{ target: 'player', do: [{ discard: 2, to: 'target' }, { exileGraveyard: true, to: 'target' }] }] }),
  'Cling to Dust': full({ spell: [{ target: 'card', do: [{ fx: 'cling' }] }] }),

  // ---- 20 Ways to Win ----
  "Go-Shintai of Life's Origin": plus({ triggers: [{ on: 'etb', who: 'permanent.you.nontoken.Shrine', orSelf: true, text: 'Whenever Go-Shintai of Life’s Origin or another nontoken Shrine you control enters, create a 1/1 colorless Shrine enchantment creature token.', do: [{ createToken: token('Shrine', [1, 1], [], 'Enchantment Creature — Shrine') }] }] }),
  "Baldur's Gate": full({ activated: [{ cost: '{2}, {T}', mana: true, text: '{2}, {T}: Add X mana of any one color, where X is the number of other Gates you control.', do: [{ fx: 'oneColorMana', arg: 'otherGates' }] }] }),
  'Biovisionary': full({ triggers: [{ on: 'eachEndStep', if: { fx: 'named', arg: ['Biovisionary', 4] }, text: 'At the beginning of the end step, if you control four or more creatures named Biovisionary, you win the game.', do: [{ winGame: true }] }] }),
  'Ghoulish Impetus': plus({ triggers: [{ on: 'dies', who: 'enchanted', text: 'When enchanted creature dies, return this card to the battlefield at the beginning of the next end step.', do: [{ fx: 'backAtEnd', to: 'self' }] }] }),
  'Gond Gate': full({ static: [{ landsEnterUntapped: 'land.Gate' }] }),
  'Happily Ever After': full({ triggers: [
    { on: 'etb', text: 'When this enchantment enters, each player gains 5 life and draws a card.', do: [{ gainLife: 5, to: 'eachPlayer' }, { draw: 1, to: 'eachPlayer' }] },
    { on: 'yourUpkeep', if: { fx: 'happily' }, text: 'At the beginning of your upkeep, if there are five colors among permanents you control, there are six or more card types among permanents you control and/or cards in your graveyard, and your life total is greater than or equal to your starting life total, you win the game.', do: [{ winGame: true }] }] }),
  'Kynaios and Tiro of Meletis': full({ triggers: [{ on: 'yourEndStep', text: 'At the beginning of your end step, draw a card. Each player may put a land card from their hand onto the battlefield, then each opponent who didn’t draws a card.', do: [{ draw: 1 }, { fx: 'kynaios' }] }] }),
  "Liliana's Contract": plus({ triggers: [{ on: 'yourUpkeep', if: { fx: 'differentNames', arg: ['permanent.you.Demon', 4] }, text: 'At the beginning of your upkeep, if you control four or more Demons with different names, you win the game.', do: [{ winGame: true }] }] }),
  "Mayael's Aria": full({ triggers: [{ on: 'yourUpkeep', text: 'At the beginning of your upkeep, put a +1/+1 counter on each creature you control if you control a creature with power 5 or greater. Then you gain 10 life if you control a creature with power 10 or greater. Then you win the game if you control a creature with power 20 or greater.', do: [{ fx: 'mayael' }] }] }),
  "Maze's End": plus({ activated: [{ cost: '{3}, {T}', sacrificeCost: 'land.self', bounceCost: true, text: '{3}, {T}, Return this land to its owner’s hand: Search your library for a Gate card, put it onto the battlefield, then shuffle. If you control ten or more Gates with different names, you win the game.', do: [{ search: { type: 'Gate', to: 'battlefield' } }, { winGame: true, onlyIf: { ability: { fx: 'differentNames', arg: ['permanent.you.Gate', 10] } } }] }] }),
  'Pariah': full({ aura: 'creature', static: [{ damageToHost: true }] }),
  'Plaza of Harmony': plus({}),
  'Trace of Abundance': plus({ static: [{ grant: ['shroud'], filter: 'permanent.enchanted' }] }),

  // ---- Everyone's Invited! ----
  'Amoeboid Changeling': full({ activated: [{ cost: '{T}', target: 'creature', text: '{T}: Target creature gains all creature types until end of turn.', do: [{ fx: 'everyType' }] }, { cost: '{T}', target: 'creature', text: '{T}: Target creature loses all creature types until end of turn.', do: [{ fx: 'noTypes' }] }] }),
  'Arcane Adaptation': full({ chooseType: true, static: [{ addSubtype: 'chosen', offField: true, filter: 'creature.you' }] }),
  'Atla Palani, Nest Tender': plus({ triggers: [{ on: 'dies', who: 'creature.you.Egg', text: 'Whenever an Egg you control dies, reveal cards from the top of your library until you reveal a creature card. Put that card onto the battlefield and the rest on the bottom of your library in a random order.', do: [{ revealUntilPut: { type: 'Creature', to: 'battlefield' } }] }] }),
  'Brenard, Ginger Sculptor': full({ static: [{ anthem: [2, 2], filter: 'creature.you.Food/Golem' }, { grant: ['trample'], filter: 'creature.you.Food/Golem' }], triggers: [{ on: 'dies', who: 'creature.you.other.nontoken', may: true, text: 'Whenever another nontoken creature you control dies, you may exile it. If you do, create a token that’s a copy of that creature, except it’s a 1/1 Food Golem artifact creature in addition to its other types and it has “{2}, {T}, Sacrifice this token: You gain 3 life.”', do: [{ fx: 'brenard' }] }] }),
  'Bruse Tarl, Roving Rancher': plus({ triggers: ['etb', 'attacks'].map((on) => ({ on, text: 'Whenever Bruse Tarl enters or attacks, exile the top card of your library. If it’s a land card, create a 2/2 white Ox creature token. Otherwise, you may cast it until the end of your next turn.', do: [{ fx: 'bruse', arg: token('Ox', [2, 2], ['W'], 'Creature — Ox') }] })) }),
  'Double Down': full({ triggers: [{ on: 'youCastSpell', spell: 'spell.Assassin/Mercenary/Pirate/Rogue/Warlock', text: 'Whenever you cast an outlaw spell, copy that spell.', do: [{ copyCastSpell: true }] }] }),
  'Feline Sovereign': full({ static: [{ anthem: [1, 1], filter: 'creature.you.other.Cat' }, { grant: ['protection from Dogs'], filter: 'creature.you.other.Cat' }], triggers: [{ on: 'yoursHitPlayer', filter: 'creature.Cat', target: 'artifact.eventPlayers or enchantment.eventPlayers', upTo: 1, text: 'Whenever one or more Cats you control deal combat damage to a player, destroy up to one target artifact or enchantment that player controls.', do: [{ destroy: true }] }] }),
  'Harabaz Druid': full({}),
  'Harper Recruiter': full({ triggers: [{ on: 'attacks', text: 'Whenever this creature attacks, look at the top four cards of your library. You may reveal a Cleric card, a Rogue card, a Warrior card, and/or a Wizard card from among them and put those cards into your hand. Put the rest on the bottom of your library in a random order.', do: [{ fx: 'recruit', arg: { n: 4 } }] }] }),
  'Kirri, Talented Sprout': full({ static: [{ anthem: [2, 0], filter: 'creature.you.other.Plant/Treefolk' }], triggers: [{ on: 'yourPostcombatMain', target: 'card.yourGraveyard.Plant/Treefolk/Land', text: 'At the beginning of each of your postcombat main phases, return target Plant, Treefolk, or land card from your graveyard to your hand.', do: [{ toHand: true }] }] }),
  'Masked Vandal': full({ triggers: [{ on: 'etb', target: 'artifact.notYou or enchantment.notYou', text: 'When this creature enters, you may exile a creature card from your graveyard. If you do, exile target artifact or enchantment an opponent controls.', do: [{ fx: 'mayExileFromYard' }] }] }),
  'Nameless Inversion': full({ spell: [{ target: 'creature', do: [{ fx: 'noTypes' }, { pump: [3, -3] }] }] }),
  'Realmbreaker, the Invasion Tree': full({ activated: [
    { cost: '{2}, {T}', target: 'opponent', text: '{2}, {T}: Target opponent mills three cards. Put a land card from their graveyard onto the battlefield tapped under your control. It gains “If this land would leave the battlefield, exile it instead of putting it anywhere else.”', do: [{ mill: 3, to: 'target' }, { fx: 'realmbreaker' }] },
    { cost: '{10}, {T}, sacrifice', text: '{10}, {T}, Sacrifice Realmbreaker: Search your library for any number of Praetor cards, put them onto the battlefield, then shuffle.', do: [{ search: { type: 'Praetor', n: 99, to: 'battlefield' } }] }] }),
  'Shapesharer': full({ activated: [{ cost: '{2}{U}', target: 'permanent.Shapeshifter', target2: 'creature', text: '{2}{U}: Target Shapeshifter becomes a copy of target creature until your next turn.', do: [{ becomeCopy: { until: 'yourTurn' }, to: 'target1', of: 'target2' }] }] }),
  'Shields of Velis Vel': full({ spell: [{ target: 'player', do: [{ fx: 'velisVel' }] }] }),
  'Spoils of Adventure': full({ costLess: 'perParty', spell: [{ do: [{ gainLife: 3 }, { draw: 3 }] }] }),
  'Stick Together': full({ spell: [{ do: [{ fx: 'party' }] }] }),
  'Tazri, Beacon of Unity': plus({ activated: [{ cost: '{2/U}{2/B}{2/R}{2/G}', text: '{2/U}{2/B}{2/R}{2/G}: Look at the top six cards of your library. You may reveal up to two Cleric, Rogue, Warrior, Wizard, and/or Ally cards from among them and put them into your hand. Put the rest on the bottom of your library in a random order.', do: [{ fx: 'recruit', arg: { n: 6, kinds: ['Cleric', 'Rogue', 'Warrior', 'Wizard', 'Ally'], max: 2 } }] }] }),
  'The Bears of Littjara': plus({ triggers: [
    { on: 'chapter', chapter: 2, target: 'creature.you.Shapeshifter', upTo: 99, text: 'II — Any number of target Shapeshifter creatures you control have base power and toughness 4/4.', do: [{ basePt: [4, 4], to: 'target', forever: true }] },
    { on: 'chapter', chapter: 3, target: 'creature or planeswalker', upTo: 1, text: 'III — Choose up to one target creature or planeswalker. Each creature with power 4 or greater you control deals damage equal to its power to that permanent.', do: [{ fx: 'bears' }] }] }),
  'Unsettled Mariner': full({ triggers: [{ on: 'becomesTargetOfOpponent', who: 'permanent.you', orSelf: true }, { on: 'ev:playerTargeted', ok: 'aimedAtYou' }].map((t) => ({ ...t, text: 'Whenever you or a permanent you control becomes the target of a spell or ability an opponent controls, counter that spell or ability unless its controller pays {1}.', do: [{ fx: 'taxOne' }] })) }),

  // ---- Goblin Storm ----
  'Zada, Hedron Grinder': full({ triggers: [{ on: 'youCastSpell', spell: ['spell.Instant', 'spell.Sorcery'], if: { fx: 'aimedAtMeAlone' }, text: 'Whenever you cast an instant or sorcery spell that targets only Zada, copy that spell for each other creature you control that the spell could target. Each copy targets a different one of those creatures.', do: [{ fx: 'copyAround' }] }] }),
  'Broadside Bombardiers': full({ activated: [{ cost: '', sacrificeCost: 'creature.you.other or artifact.you.other', target: 'any', oncePerTurn: true, if: { ability: { selfIs: 'attackedThisTurn' } }, text: 'Boast — Sacrifice another creature or artifact: This creature deals damage equal to 2 plus the sacrificed permanent’s mana value to any target.', do: [{ damage: { forEach: 'loaded:sacrificedMvPlus2' } }] }] }),
  'Conspicuous Snoop': plus({ borrowActivated: { top: 'card.Goblin' } }),
  'Frontline Heroism': plus({ triggers: [{ on: 'youCastSpell', spell: 'spell', if: { fx: 'aimedAtOneYours' }, text: 'Whenever you cast a spell that targets only a single creature you control, create a 1/1 red Soldier creature token with haste, then copy that spell. The copy targets that token.', do: [{ fx: 'heroism', arg: HASTY }] }] }),
  'Howlsquad Heavy': plus({ triggers: [{ on: 'yourCombat', text: 'At the beginning of combat on your turn, create a 1/1 red Goblin creature token. That token attacks this combat if able.', do: [{ fx: 'attackingToken', arg: GOBLIN }] }] }),
  'Redcap Gutter-Dweller': plus({ triggers: [{ on: 'yourUpkeep', text: 'At the beginning of your upkeep, you may sacrifice another creature. If you do, put a +1/+1 counter on this creature and exile the top card of your library. You may play that card this turn.', do: [{ fx: 'gutter' }] }] }),
  'Rundvelt Hordemaster': plus({ triggers: [{ on: 'dies', who: 'permanent.you.Goblin', orSelf: true, text: 'Whenever this creature or another Goblin you control dies, exile the top card of your library. If it’s a Goblin creature card, you may cast that card until the end of your next turn.', do: [{ fx: 'hordemaster' }] }] }),
  'Siege-Gang Lieutenant': plus({ triggers: [{ on: 'yourCombat', if: { ability: { yourCommander: true } }, text: 'Lieutenant — At the beginning of combat on your turn, if you control your commander, create two 1/1 red Goblin creature tokens. Those tokens gain haste until end of turn.', do: [{ fx: 'hastyTokens', arg: { ...GOBLIN, n: 2 } }] }] }),
  'Crimson Wisps': full({ spell: [{ target: 'creature', do: [{ fx: 'wisps' }, { grantKeyword: 'haste' }, { draw: 1 }] }] }),
  'Glimpse the Impossible': full({ spell: [{ do: [{ fx: 'glimpse', arg: SPAWN }] }] }),
  'Goblin Negotiation': full({ spell: [{ target: 'creature', do: [{ fx: 'negotiate', arg: GOBLIN }] }] }),
  "Sazacap's Brew": full({ gift: 'fish', additional: { discard: 1 }, spell: [{ target: 'player', do: [{ giveGift: 'fish' }, { draw: 2, to: 'target' }, { reflex: { target: 'creature.you', text: 'Target creature you control gets +2/+0 until end of turn.', do: [{ pump: [2, 0] }] }, onlyIf: { kicked: true } }] }] }),
};
