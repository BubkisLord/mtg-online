// The most-played Commander cards ranked 2,533 to 2,655 (2 Jan 2027, batch C of three): what each does, for the engine.
// What they need beyond the usual effects is in game/effects-batch-c.js. `plus`: the drafter reads the rest of the card.
const full = (s) => ({ status: 'full', ...s });
const plus = (s) => ({ plus: true, ...s });
const token = (name, pt, colors, types, keywords = [], text = '', script) => ({ name, pt, colors, types: `Token ${types}`, keywords, text, ...(script && { script }) });
const SCION = token('Eldrazi Scion', [1, 1], [], 'Creature — Eldrazi Scion', [], 'Sacrifice this token: Add {C}.', { activated: [{ cost: 'sacrifice', text: 'Sacrifice this token: Add {C}.', do: [{ addMana: '{C}' }] }] });
const BASICS = (n) => ({ search: { type: 'Basic Land', n, to: 'battlefield', tapped: true } });
const door = (i, name, cost) => ({ cost, unlock: i, speed: 'sorcery', activeIf: { ability: { doorShut: i } }, activeIfText: 'that door is already unlocked', text: `Unlock ${name} (${cost})`, do: [] });
const LIFE = { forEach: 'life' }, MINE = { forEach: 'creature.you' };
const siege = (s) => ({ text: s, do: [{ setSiege: s }] });

export const BATCH_C_SCRIPTS = {
  // ---- creatures ----
  'Karn, Legacy Reforged': full({ cdaPt: { count: 'loaded:artifactMv' }, triggers: [{ on: 'yourUpkeep', text: 'At the beginning of your upkeep, add {C} for each artifact you control. This mana can’t be spent to cast nonartifact spells. Until end of turn, you don’t lose this mana as steps and phases end.', do: [{ fx: 'karnMana' }] }] }),
  'Gisela, the Broken Blade': full({ triggers: [{ on: 'yourEndStep', if: { fx: 'bothSisters' }, text: 'At the beginning of your end step, if you both own and control Gisela and a creature named Bruna, the Fading Light, exile them, then meld them into Brisela, Voice of Nightmares.', do: [{ fx: 'meldSisters' }] }] }),
  'Brisela, Voice of Nightmares': full({ static: [{ noLowSpells: 3 }] }),
  'Odric, Master Tactician': full({ triggers: [{ on: 'ev:attackers', ok: 'withThree', text: 'Whenever Odric and at least three other creatures attack, you choose which creatures block this combat and how those creatures block.', do: [{ fx: 'planCombat' }] }] }),
  'Doc Aurlock, Grizzled Genius': full({ static: [{ costLess: 2, elsewhere: true }, { plotLess: 2 }] }),
  'Tinybones, Bauble Burglar': plus({ static: [{ stashPlay: true }], triggers: [{ on: 'opponentDiscardsCard', text: 'Whenever an opponent discards a card, exile it from their graveyard with a stash counter on it.', do: [{ fx: 'stashIt' }] }] }),
  'Valley Rotcaller': full({ triggers: [{ on: 'attacks', text: 'Whenever this creature attacks, each opponent loses X life and you gain X life, where X is the number of other Squirrels, Bats, Lizards, and Rats you control.', do: [{ loseLife: { forEach: 'permanent.you.other.Squirrel/Bat/Lizard/Rat' }, to: 'eachOpponent' }, { gainLife: { forEach: 'permanent.you.other.Squirrel/Bat/Lizard/Rat' }, to: 'you' }] }] }),
  'Ancient Cellarspawn': full({ static: [{ costLess: 1, spells: 'Demon|Horror|Nightmare' }], triggers: [{ on: 'ev:cast', ok: 'paidLess', target: 'opponent', text: 'Whenever you cast a spell, if the amount of mana spent to cast it was less than its mana value, target opponent loses life equal to the difference.', do: [{ fx: 'loseGap' }] }] }),
  'Deadpool, Trading Card': plus({ triggers: [{ on: 'etb', text: 'As Deadpool enters, you may exchange his text box and another creature’s.', do: [{ fx: 'tradeText' }] }] }),
  'Inga and Esika': full({ static: [{ grant: ['vigilance'], filter: 'creature.you' }, { grantMana: 'any', manaFor: ['Creature'], filter: 'creature.you' }], triggers: [{ on: 'ev:cast', ok: 'creaturesPaid', text: 'Whenever you cast a creature spell, if three or more mana from creatures was spent to cast it, draw a card.', do: [{ draw: 1 }] }] }),
  'Tinybones, the Pickpocket': full({ triggers: [{ on: 'combatDamagePlayer', target: 'card.eventPlayerYard.nonLand.permanentCard', text: 'Whenever Tinybones deals combat damage to a player, you may cast target nonland permanent card from that player’s graveyard, and mana of any type can be spent to cast that spell.', do: [{ fx: 'pickpocket' }] }] }),
  'Thrasios, Triton Hero': full({ activated: [{ cost: '{4}', text: '{4}: Scry 1, then reveal the top card of your library. If it’s a land card, put it onto the battlefield tapped. Otherwise, draw a card.', do: [{ scry: 1 }, { fx: 'topLandOrDraw' }] }] }),
  'Krang, Utrom Warlord': full({ static: [{ grant: ['flying', 'trample', 'indestructible', 'haste'], filter: 'creature.you.other.Artifact' }] }),
  'Flesh Duplicate': full({ clone: { filter: 'creature', vanishing: 3 } }),
  "Yuriko, the Tiger's Shadow": full({ triggers: [{ on: 'combatDamagePlayer', who: 'creature.you.Ninja', orSelf: 'fits', text: 'Whenever a Ninja you control deals combat damage to a player, reveal the top card of your library and put that card into your hand. Each opponent loses life equal to that card’s mana value.', do: [{ fx: 'tigersShadow' }] }] }),
  'Mogis, God of Slaughter': plus({ triggers: [{ on: 'opponentUpkeep', text: 'At the beginning of each opponent’s upkeep, Mogis deals 2 damage to that player unless they sacrifice a creature of their choice.', do: [{ fx: 'mogis', arg: 2 }] }] }),
  'Railway Brawler': full({ triggers: [{ on: 'etb', who: 'creature.you.other', text: 'Whenever another creature you control enters, put X +1/+1 counters on it, where X is its power.', do: [{ addCounter: { n: { forEach: 'loaded:enteredPower' } }, to: 'eventObject' }] }] }),
  'Protean Hulk': full({ triggers: [{ on: 'dies', text: 'When this creature dies, search your library for any number of creature cards with total mana value 6 or less, put them onto the battlefield, then shuffle.', do: [{ fx: 'hulk', arg: 6 }] }] }),
  'Imoti, Celebrant of Bounty': full({ static: [{ cascadeMv: 6 }] }),
  'Prosperous Thief': full({ triggers: [{ on: 'yoursHitPlayer', filter: 'creature.Ninja/Rogue', text: 'Whenever one or more Ninja or Rogue creatures you control deal combat damage to a player, create a Treasure token.', do: [{ createToken: { kind: 'Treasure' } }] }] }),

  // ---- artifacts ----
  'Aettir and Priwen': plus({ static: [{ basePt: [LIFE, LIFE], filter: 'creature.equipped' }] }),
  'Wand of Wonder': full({ activated: [{ cost: '{4}, {T}', text: '{4}, {T}: Roll a d20. Each opponent exiles cards from the top of their library until they exile an instant or sorcery card, then shuffles the rest into their library. You may cast up to X instant and/or sorcery spells from among cards exiled this way without paying their mana costs. 1—9: X is one. 10—19: X is two. 20: X is three.', do: [{ rollDie: 20 }, { fx: 'wonder' }] }] }),
  "Urabrask's Forge": full({ triggers: [{ on: 'yourCombat', text: 'At the beginning of combat on your turn, put an oil counter on this artifact, then create an X/1 red Phyrexian Horror creature token with trample and haste, where X is the number of oil counters on this artifact. Sacrifice that token at the beginning of the next end step.', do: [{ addCounter: { n: 1, kind: 'oil' }, to: 'self' }, { createToken: { ...token('Phyrexian Horror', [{ forEach: 'selfCounters:oil' }, 1], ['R'], 'Creature — Phyrexian Horror', ['trample', 'haste'], 'Trample, haste'), sacrificeAtEnd: true } }] }] }),
  'Thornbite Staff': plus({ static: [
    { grantActivated: { cost: '{2}, {T}', target: 'any', text: '{2}, {T}: This creature deals 1 damage to any target.', do: [{ damage: 1 }] }, filter: 'creature.equipped' },
    { grantTriggers: [{ on: 'dies', who: 'creature', text: 'Whenever a creature dies, untap this creature.', do: [{ tap: false, to: 'self' }] }], filter: 'creature.equipped' },
  ] }),
  'Ghirapur Orrery': full({ static: [{ extraLandsAll: 1 }], triggers: [{ on: 'eachUpkeep', if: { fx: 'activeHandless' }, text: 'At the beginning of each player’s upkeep, if that player has no cards in hand, that player draws three cards.', do: [{ draw: 3, to: 'activePlayer' }] }] }),

  // ---- enchantments ----
  'Mirrodin Besieged': full({ triggers: [
    { on: 'etb', text: 'As this enchantment enters, choose Mirran or Phyrexian.', modes: [siege('Mirran'), siege('Phyrexian')] },
    { on: 'youCastSpell', spell: 'spell.Artifact', if: { siege: 'Mirran' }, text: 'Mirran — Whenever you cast an artifact spell, create a 1/1 colorless Myr artifact creature token.', do: [{ createToken: token('Myr', [1, 1], [], 'Artifact Creature — Myr') }] },
    { on: 'yourEndStep', if: { siege: 'Phyrexian' }, target: 'opponent', text: 'Phyrexian — At the beginning of your end step, draw a card, then discard a card. Then if there are fifteen or more artifact cards in your graveyard, target opponent loses the game.', do: [{ draw: 1, to: 'you' }, { discard: 1, to: 'you' }, { loseGame: true, to: 'target', onlyIf: { fx: 'yardArtifacts', arg: 15 } }] },
  ] }),
  'Molten Echoes': plus({ triggers: [{ on: 'etb', who: 'creature.you.nontoken.chosenType', text: 'Whenever a nontoken creature you control of the chosen type enters, create a token that’s a copy of that creature. That token gains haste. Exile it at the beginning of the next end step.', do: [{ copyToken: 1, to: 'eventObject', haste: true, exileAtEnd: true }] }] }),
  "Pemmin's Aura": plus({ activated: [{ cost: '{1}', text: '{1}: Enchanted creature gets +1/-1 or -1/+1 until end of turn.', do: [{ oneOf: { prompt: '+1/-1 or -1/+1?', options: [{ label: '+1/-1', do: [{ pump: [1, -1], to: 'attached' }] }, { label: '-1/+1', do: [{ pump: [-1, 1], to: 'attached' }] }] } }] }] }),
  'Pain for All': plus({ triggers: [{ on: 'etb', target: 'any.fxNotHost', text: 'When this Aura enters, enchanted creature deals damage equal to its power to any other target.', do: [{ fx: 'hostHits' }] }] }),
  'Court of Ambition': plus({ triggers: [{ on: 'yourUpkeep', text: 'At the beginning of your upkeep, each opponent loses 3 life unless they discard a card. If you’re the monarch, instead each opponent loses 6 life unless they discard two cards.', do: [{ fx: 'ambition' }] }] }),
  Powerbalance: full({ triggers: [{ on: 'opponentCastSpell', spell: 'spell', text: 'Whenever an opponent casts a spell, you may reveal the top card of your library. If you do, you may cast that card without paying its mana cost if the two spells have the same mana value.', do: [{ fx: 'powerbalance' }] }] }),
  "Dollmaker's Shop // Porcelain Gallery": full({ static: [{ basePt: [MINE, MINE], filter: 'creature.you', if: { ability: { doorOpen: 1 } } }], activated: [door(0, 'Dollmaker’s Shop', '{1}{W}'), door(1, 'Porcelain Gallery', '{4}{W}{W}')], triggers: [
    { on: 'youAttackPlayer', if: { fx: 'notToys' }, text: 'Whenever one or more non-Toy creatures you control attack a player, create a 1/1 white Toy artifact creature token.', do: [{ createToken: token('Toy', [1, 1], ['W'], 'Artifact Creature — Toy') }] },
  ] }),
  'Unquestioned Authority': plus({ static: [{ grant: ['protection from creatures'], filter: 'creature.enchanted' }] }),
  "Nature's Will": full({ triggers: [{ on: 'yoursHitPlayer', filter: 'creature', text: 'Whenever one or more creatures you control deal combat damage to a player, tap all lands that player controls and untap all lands you control.', do: [{ fx: 'tapTheirLands' }, { untapLands: 999 }] }] }),

  // ---- lands ----
  'Echoing Deeps': full({ clone: { graveyards: true, yardType: 'Land', sub: ['Cave'], tapped: true } }),
  'Planar Nexus': full({}), // every nonbasic land type: scryfall/cards.js writes them on its type line
  'Lair of the Hydra': plus({ entersTapped: { maxLands: 1 }, activated: [{ cost: '{X}{G}', minX: 1, text: '{X}{G}: Until end of turn, this land becomes an X/X green Hydra creature. It’s still a land. X can’t be 0.', do: [{ animate: { pt: [{ forEach: 'X' }, { forEach: 'X' }], types: ['Hydra'], colors: ['G'] }, to: 'self' }] }] }),

  // ---- instants and sorceries ----
  'Debt to the Deathless': full({ spell: [{ text: 'Each opponent loses two times X life. You gain life equal to the life lost this way.', do: [{ drainOpponents: { count: 'X', times: 2 } }] }] }),
  'Wear Down': full({ gift: 'card', spell: [{ target: 'artifact|enchantment', text: 'Destroy target artifact or enchantment.', do: [{ destroy: true }] }], kickedSpell: [{ target: 'artifact|enchantment', count: 2, text: 'The opponent draws a card. Destroy two target artifacts and/or enchantments.', do: [{ giveGift: 'card' }, { destroy: true }] }] }),
  Expropriate: full({ spell: [{ text: 'Council’s dilemma — Starting with you, each player votes for time or money. For each time vote, take an extra turn after this one. For each money vote, choose a permanent owned by the voter and gain control of it. Exile Expropriate.', do: [{ vote: { for: ['time', 'money'], labels: { time: 'Time', money: 'Money' }, each: { time: [{ extraTurn: true }], money: [{ fx: 'expropriate' }] } } }, { exileSelfSpell: true }] }] }),
  'Villainous Wealth': full({ spell: [{ target: 'opponent', text: 'Target opponent exiles the top X cards of their library. You may cast any number of spells with mana value X or less from among them without paying their mana costs.', do: [{ fx: 'wealth' }] }] }),
  'Spider-Sense': full({ spell: [{ target: 'spell.instantOrSorcery or spell.ability.triggered', text: 'Counter target instant spell, sorcery spell, or triggered ability.', do: [{ counter: true }] }] }),
  'Planar Engineering': full({ spell: [{ text: 'Sacrifice two lands. Search your library for four basic land cards, put them onto the battlefield tapped, then shuffle.', do: [{ sacrificeEach: { filter: 'land', n: 2, label: 'land' }, to: 'you' }, BASICS(4)] }] }),
  'Eldrazi Confluence': full({ choose: 3, repeatModes: true, modes: [
    { target: 'creature', text: 'Target creature gets +3/-3 until end of turn', do: [{ pump: [3, -3], to: 'target' }] },
    { target: 'permanent.nonLand', text: 'Exile target nonland permanent, then return it to the battlefield tapped under its owner’s control', do: [{ fx: 'blinkTapped' }] },
    { text: 'Create a 1/1 colorless Eldrazi Scion creature token with “Sacrifice this token: Add {C}.”', do: [{ createToken: SCION }] },
  ] }),
  'Harvest Season': full({ spell: [{ text: 'Search your library for up to X basic land cards, where X is the number of tapped creatures you control, put those cards onto the battlefield tapped, then shuffle.', do: [BASICS({ forEach: 'creature.you.tapped' })] }] }),
  'Settle the Wreckage': full({ spell: [{ target: 'player', text: 'Exile all attacking creatures target player controls. That player may search their library for that many basic land cards, put those cards onto the battlefield tapped, then shuffle.', do: [{ fx: 'wreckage' }] }] }),
  'Mnemonic Betrayal': full({ spell: [{ text: 'Exile all opponents’ graveyards. You may cast spells from among those cards this turn, and mana of any type can be spent to cast them. At the beginning of the next end step, if any of those cards remain exiled, return them to their owners’ graveyards. Exile Mnemonic Betrayal.', do: [{ fx: 'betrayal' }, { exileSelfSpell: true }] }] }),
  "Yawgmoth's Will": full({ spell: [{ text: 'Until end of turn, you may play lands and cast spells from your graveyard. If a card would be put into your graveyard from anywhere this turn, exile that card instead.', do: [{ openYard: { exileAll: true } }, { fx: 'yardLands' }] }] }),
};
