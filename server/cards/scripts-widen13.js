// The thirteenth batch of the most-played Commander cards that still needed a hand-written script (ranked 2,005 to 2,236, 1 Jan 2027):
// with it, each of the 2,250 most played runs by itself. `plus`: the drafter reads the rest of the card.
const full = (s) => ({ status: 'full', ...s });
const plus = (s) => ({ plus: true, ...s });
const token = (name, pt, colors, types, text, script) => ({ name, pt, colors, types: `Token ${types}`, keywords: [], text, script });
const SPAWN = token('Eldrazi Spawn', [0, 1], [], 'Creature — Eldrazi Spawn', 'Sacrifice this token: Add {C}.', { activated: [{ cost: 'sacrifice', text: 'Sacrifice this token: Add {C}.', do: [{ addMana: '{C}' }] }] });
const GNOME = { createToken: token('Gnome Soldier', [0, 0], ['W'], 'Artifact Creature — Gnome Soldier', 'This token’s power and toughness are each equal to the number of artifacts and/or creatures you control.', { cdaPt: { count: 'artifact|creature.you' } }) };
const ASLEEP = { selfCounters: { kind: 'slumber', n: 1 } };
const raised = { on: 'leaves', text: 'That creature’s controller sacrifices it.', do: [{ sacRaised: true }] };

export const WIDEN13_SCRIPTS = {
  // ---- cards, mana and casting ----
  Abundance: full({ static: [{ seekKind: true }], activated: [{ cost: '', text: 'Choose what your draws become while you control this enchantment: ordinary draws, or reveal cards until you reveal a land card (or a nonland card), put it into your hand and the rest on the bottom of your library. (It stays until you choose again.)', do: [{ fx: 'chekov' }] }] }),
  'One with the Multiverse': plus({ static: [{ playLandsFrom: 'libraryTop' }, { castFromTop: {} }, { freeOncePerYourTurn: true }] }),
  'Party Thrasher': full({ static: [{ exileConvoke: 'noncreature' }], triggers: [{ on: 'yourPrecombatMain', text: 'At the beginning of your first main phase, you may discard a card. If you do, exile the top two cards of your library, then choose one of them. You may play that card this turn.', do: [{ thrash: 2 }] }] }),
  'Mycosynth Lattice': full({ static: [{ addType: 'Artifact', typeFirst: true, filter: 'permanent' }, { setColors: [], filter: 'permanent' }, { allColorless: true }, { manaAnyColor: 'everyone' }] }),
  'Bubbling Muck': full({ spell: [{ text: 'Until end of turn, whenever a player taps a Swamp for mana, that player adds an additional {B}.', do: [{ bubblingMuck: true }] }] }),
  'Food Chain': full({ activated: [{ cost: '', sacrificeCost: 'creature.you', exileCost: true, text: 'Exile a creature you control: Add X mana of any one color, where X is 1 plus the exiled creature’s mana value. Spend this mana only to cast creature spells.', do: [{ addManaCombo: { n: { forEach: 'widen13:foodChain' }, same: true, only: ['Creature'], note: 'only for creature spells' } }] }] }),
  'Resonating Lute': plus({ static: [{ grantMana: 'any2', manaFor: ['Instant', 'Sorcery'], filter: 'land.you' }] }),
  'Temur Battlecrier': full({ static: [{ costLess: { forEach: 'creature.you.power4' }, anySpell: true, if: { yourTurn: true } }] }),
  "Grafdigger's Cage": full({ static: [{ cage: true }] }),
  'Fallen Shinobi': full({ triggers: [{ on: 'combatDamagePlayer', text: 'Whenever this creature deals combat damage to a player, that player exiles the top two cards of their library. Until end of turn, you may play those cards without paying their mana costs.', do: [{ shinobiExile: 2 }] }] }),
  "Nashi, Moon Sage's Scion": full({ triggers: [{ on: 'combatDamagePlayer', text: 'Whenever Nashi deals combat damage to a player, exile the top card of each player’s library. Until end of turn, you may play one of those cards. If you cast a spell this way, pay life equal to its mana value rather than paying its mana cost.', do: [{ nashiExile: true }] }] }),
  Sunforger: plus({ activated: [{ cost: '{R}{W}', unattachCost: true, text: '{R}{W}, Unattach this Equipment: Search your library for a red or white instant card with mana value 4 or less and cast that card without paying its mana cost. Then shuffle.', do: [{ sunforge: 4 }] }] }),

  // ---- creatures and their counters ----
  'Eladamri, Korvecdal': plus({ activated: [{ cost: '{G}, {T}', tapCost: { filter: 'creature.you.untapped', n: 2 }, activeIf: { yourTurn: true }, activeIfText: 'only during your turn', text: '{G}, {T}, Tap two untapped creatures you control: Reveal a card from your hand or the top card of your library. If you reveal a creature card this way, put it onto the battlefield. Activate only during your turn.', do: [{ eladamri: true }] }] }),
  'Warden of the Grove': plus({ triggers: [{ on: 'etb', who: 'creature.you.other.nontoken', text: 'Whenever another nontoken creature you control enters, it endures X, where X is the number of counters on this creature.', do: [{ wardenEndure: true }] }] }),
  'Winding Constrictor': full({ static: [{ counterMore: { plus: 1 }, filter: 'artifact|creature.you' }, { youGetMoreCounters: 1 }] }),
  'Arixmethes, Slumbering Isle': plus({ entersTapped: true, entersWith: { slumber: 5 }, static: [{ notCreatureWhile: ASLEEP }, { addType: 'Land', filter: 'permanent.self', if: ASLEEP }] }),
  'Volatile Stormdrake': full({ static: [{ grant: ['hexproof from abilities'], filter: 'creature.self' }], triggers: [{ on: 'etb', target: 'creature.notYou', text: 'When this creature enters, exchange control of this creature and target creature an opponent controls. If you do, you get {E}{E}{E}{E}, then sacrifice that creature unless you pay an amount of {E} equal to its mana value.', do: [{ stormdrake: 4 }] }] }),
  'The Mindskinner': plus({ static: [{ damageMills: true }] }),
  'Akiri, Fearless Voyager': full({
    triggers: [{ on: 'youAttackPlayer', if: { ability: { equippedAttack: true } }, text: 'Whenever you attack a player with one or more equipped creatures, draw a card.', do: [{ draw: 1 }] }],
    activated: [{ cost: '{W}', text: '{W}: You may unattach an Equipment from a creature you control. If you do, tap that creature and it gains indestructible until end of turn.', do: [{ akiri: true }] }],
  }),
  'Sheoldred': full({
    triggers: [{ on: 'etb', text: 'When Sheoldred enters, each opponent sacrifices a nontoken creature or planeswalker of their choice.', do: [{ sacrificeEach: { filter: 'creature|planeswalker.nontoken', label: 'nontoken creature or planeswalker' }, to: 'eachOpponent' }] }],
    activated: [{ cost: '{4}{B}', speed: 'sorcery', activeIf: { fx: 'foeYard', arg: 8 }, activeIfText: 'only if an opponent has eight or more cards in their graveyard', text: '{4}{B}: Exile Sheoldred, then return it to the battlefield transformed under its owner’s control. Activate only as a sorcery and only if an opponent has eight or more cards in their graveyard.', do: [{ exileReturnTransformed: true }] }],
  }),
  'The True Scriptures': full({ saga: { last: 3 }, entersWith: { lore: 1 }, triggers: [
    { on: 'chapter', chapter: 1, target: 'creature|planeswalker.notYou', upTo: 99, onePerController: true, text: 'I — For each opponent, destroy up to one target creature or planeswalker that player controls.', do: [{ destroy: true }] },
    { on: 'chapter', chapter: 2, text: 'II — Each opponent discards three cards, then mills three cards.', do: [{ discard: 3, to: 'eachOpponent' }, { mill: 3, to: 'eachOpponent' }] },
    { on: 'chapter', chapter: 3, text: 'III — Put all creature cards from all graveyards onto the battlefield under your control. Exile this Saga, then return it to the battlefield (front face up).', do: [{ trueScriptures: true }] },
  ] }),
  'Ojer Kaslem, Deepest Growth': plus({ triggers: [{ on: 'combatDamagePlayer', text: 'Whenever Ojer Kaslem deals combat damage to a player, reveal that many cards from the top of your library. You may put a creature card and/or a land card from among them onto the battlefield. Put the rest on the bottom in a random order.', do: [{ deepestGrowth: true }] }] }),
  'Temple of Cultivation': full({ activated: [{ cost: '{2}{G}, {T}', speed: 'sorcery', activeIf: { control: 'permanent.you', n: 10 }, activeIfText: 'only if you control ten or more permanents', text: '{2}{G}, {T}: Transform this land. Activate only if you control ten or more permanents and only as a sorcery.', do: [{ transformSelf: true }] }] }),

  // ---- copies ----
  'Auton Soldier': full({ clone: { filter: 'creature', notLegendary: true, front: ['Artifact'], keywords: [{ word: 'myriad' }] } }),
  'Sakashima the Impostor': full({ clone: { filter: 'creature', name: 'Sakashima the Impostor', front: ['Legendary'], activated: [{ cost: '{2}{U}{U}', text: '{2}{U}{U}: Return Sakashima the Impostor to its owner’s hand at the beginning of the next end step.', do: [{ handAtEnd: true }] }] } }),
  'Likeness Looter': plus({ activated: [{ cost: '{X}', speed: 'sorcery', xIsTargetMv: true, target: 'card.creature.yourGraveyard', text: '{X}: This creature becomes a copy of target creature card in your graveyard with mana value X, except it has flying and this ability. Activate only as a sorcery.', do: [{ looterCopy: true }] }] }),
  'Cybermen Squadron': full({ static: [{ grant: ['myriad'], filter: 'creature.you.nonLegendary.Artifact' }] }),

  // ---- artifacts and enchantments ----
  'Dragonfire Blade': full({ equipLessTargetColors: true, static: [{ anthem: [2, 2], filter: 'creature.equipped' }, { grant: ['hexproof from monocolored'], filter: 'creature.equipped' }] }),
  'Thousand Moons Smithy': full({ triggers: [
    { on: 'etb', text: 'When Thousand Moons Smithy enters, create a white Gnome Soldier artifact creature token with “This token’s power and toughness are each equal to the number of artifacts and/or creatures you control.”', do: [GNOME] },
    { on: 'yourPrecombatMain', text: 'At the beginning of your first main phase, you may tap five untapped artifacts and/or creatures you control. If you do, transform Thousand Moons Smithy.', do: [{ tapToTransform: 5 }] },
  ] }),
  'Barracks of the Thousand': full({ triggers: [{ on: 'youCastSpell', spell: ['spell.Artifact', 'spell.Creature'], if: { ability: { paidByThis: true } }, text: 'Whenever you cast an artifact or creature spell using mana produced by Barracks of the Thousand, create a white Gnome Soldier artifact creature token with “This token’s power and toughness are each equal to the number of artifacts and/or creatures you control.”', do: [GNOME] }] }),
  'Dance of the Dead': full({ aura: 'card.creature', raises: true, static: [{ anthem: [1, 1], filter: 'creature.equipped' }, { grant: ['doesntUntap'], filter: 'creature.equipped' }], triggers: [
    { on: 'etb', text: 'Put enchanted creature card onto the battlefield tapped under your control and attach this Aura to it.', do: [{ raiseTapped: true }] }, raised,
    { on: 'eachUpkeep', if: { ability: { hostsTurn: true } }, text: 'At the beginning of the upkeep of enchanted creature’s controller, that player may pay {1}{B}. If the player does, untap that creature.', do: [{ hostPaysUntap: '{1}{B}' }] },
  ] }),

  // ---- instants ----
  "Kozilek's Command": full({ choose: 2, modes: [
    { target: 'player', text: 'Target player creates X 0/1 colorless Eldrazi Spawn creature tokens with “Sacrifice this token: Add {C}.”', do: [{ createToken: { ...SPAWN, n: { forEach: 'X' } }, to: 'target' }] },
    { target: 'player', text: 'Target player scries X, then draws a card', do: [{ targetScryDraw: { forEach: 'X' } }] },
    { target: 'creature', xMv: true, text: 'Exile target creature with mana value X or less', do: [{ exile: true }] },
    { target: 'card', upTo: 'X', text: 'Exile up to X target cards from graveyards', do: [{ exile: true }] },
  ] }),
  'Dawn Charm': full({ modes: [
    { text: 'Prevent all combat damage that would be dealt this turn', do: [{ preventCombatDamage: true }] },
    { target: 'creature', text: 'Regenerate target creature', do: [{ regenerate: true }] },
    { target: 'spell.targetsYou', text: 'Counter target spell that targets you', do: [{ counter: true }] },
  ] }),
  'Everybody Lives!': full({ spell: [{ text: 'All creatures gain hexproof and indestructible until end of turn. Players gain hexproof until end of turn. Players can’t lose life this turn and players can’t lose the game or win the game this turn.', do: [{ everybodyLives: true }] }] }),
  'Sudden Spoiling': full({ spell: [{ target: 'player', text: 'Until end of turn, creatures target player controls lose all abilities and have base power and toughness 0/2.', do: [{ spoil: [0, 2] }] }] }),
};
