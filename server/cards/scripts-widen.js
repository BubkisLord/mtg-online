// Cards that finish nearly automated library decks, and more of the most-played Commander cards (30 Dec 2026).
// What they need beyond the usual effects is in game/effects-widen.js.
const full = (s) => ({ status: 'full', ...s });
const ROLE = { target: 'creature.you.other', text: 'Create a Virtuous Role token attached to another target creature you control.', do: [{ role: 'Virtuous' }] };
const FELOTHAR = { text: 'You may sacrifice a nonland permanent. When you do, put a +1/+1 counter on each creature you control.', do: [
  { sacrificeEach: { filter: 'permanent.nonLand.you', n: 1, label: 'nonland permanent' }, to: 'you', mark: 'paid' },
  { reflex: { text: 'Put a +1/+1 counter on each creature you control.', do: [{ addCounter: 1, to: 'all:creature.you' }] }, ifMarked: 'paid' }] };
const SPIRIT = { name: 'Spirit', pt: [1, 1], colors: ['W'], types: 'Token Creature — Spirit', keywords: ['flying'], text: 'Flying' };

export const WIDEN_SCRIPTS = {
  // ---- cards that finish a library deck
  'Vaultborn Tyrant': full({ triggers: [
    { on: 'etb', who: 'creature.power4.you.other', orSelf: true, text: 'You gain 3 life and draw a card.', do: [{ gainLife: 3 }, { draw: 1 }] },
    { on: 'dies', if: { eventIsNot: 'permanent.token' }, text: 'When this creature dies, if it’s not a token, create a token that’s a copy of it, except it’s an artifact in addition to its other types.', do: [{ copyToken: 1, to: 'diedCard', fromGraveyard: true, addArtifact: true }] }] }),
  'Hydra Broodmaster': full({ activated: [{ cost: '{X}{X}{G}', text: '{X}{X}{G}: Monstrosity X.', do: [{ monstrosity: { forEach: 'X' } }] }],
    triggers: [{ on: 'monstrous', text: 'When this creature becomes monstrous, create X X/X green Hydra creature tokens.', do: [{ createToken: { name: 'Hydra', pt: [{ forEach: 'eventN' }, { forEach: 'eventN' }], n: { forEach: 'eventN' }, colors: ['G'], types: 'Token Creature — Hydra' } }] }] }),
  'Warren Soultrader': full({ activated: [{ cost: '', lifeCost: 1, sacrificeCost: 'creature.you.other', text: 'Pay 1 life, Sacrifice another creature: Create a Treasure token.', do: [{ createToken: { kind: 'Treasure' } }] }] }),
  'Lazotep Quarry': full({ activated: [
    { cost: '{T}', sacrificeCost: 'creature.you', text: '{T}, Sacrifice a creature: Add one mana of any color.', do: [{ addManaCombo: { n: 1 } }] },
    { cost: '{X}{2}, {T}', sacrificeCost: 'land.you.Desert', speed: 'sorcery', xIsTargetMv: true, target: 'card.creature.yourGraveyard', text: '{X}{2}, {T}, Sacrifice a Desert: Exile target creature card with mana value X from your graveyard. Create a token that’s a copy of it, except it’s a 4/4 black Zombie. Activate only as a sorcery.', do: [{ exileCopyAs: { pt: [4, 4], colors: ['B'], subtype: 'Zombie' } }] }] }),
  'Pantlaza, Sun-Favored': full({ triggers: [{ on: 'etb', who: 'creature.you.Dinosaur.other', orSelf: true, if: { ability: { not: { ability: { selfIs: 'discoveredThisTurn' } } } }, text: 'You may discover X, where X is that creature’s toughness. Do this only once each turn.', do: [{ discoverByToughness: true }] }] }),
  'Wilhelt, the Rotcleaver': full({ triggers: [
    { on: 'dies', who: 'creature.you.Zombie.other', if: { eventIsNot: 'permanent.decayed' }, text: 'Whenever another Zombie you control dies, if it didn’t have decayed, create a 2/2 black Zombie creature token with decayed.', do: [{ createToken: { name: 'Zombie', pt: [2, 2], colors: ['B'], types: 'Token Creature — Zombie', keywords: ['decayed'], text: 'Decayed' } }] },
    { on: 'yourEndStep', text: 'You may sacrifice a Zombie. If you do, draw a card.', do: [{ sacrificeEach: { filter: 'permanent.Zombie', n: 1, label: 'Zombie' }, to: 'you', mark: 'paid' }, { draw: 1, ifMarked: 'paid' }] }] }),
  'Kotori, Pilot Prodigy': full({ static: [{ grant: ['crew 2'], filter: 'permanent.you.Vehicle' }],
    triggers: [{ on: 'yourCombat', target: 'creature.you.artifact', text: 'Target artifact creature you control gains lifelink and vigilance until end of turn.', do: [{ grantKeyword: 'lifelink' }, { grantKeyword: 'vigilance' }] }] }),
  'Felothar, Dawn of the Abzan': full({ triggers: [{ on: 'etb', ...FELOTHAR }, { on: 'attacks', ...FELOTHAR }] }),
  'Ellivere of the Wild Court': full({ triggers: [{ on: 'etb', ...ROLE }, { on: 'attacks', ...ROLE },
    { on: 'combatDamagePlayer', who: 'creature.you.isEnchanted', orSelf: 'fits', text: 'Whenever an enchanted creature you control deals combat damage to a player, draw a card.', do: [{ draw: 1 }] }] }),
  'Sam, Loyal Attendant': full({ static: [{ abilityLess: { filter: 'permanent.you.Food', n: 1 } }], triggers: [{ on: 'yourCombat', text: 'Create a Food token.', do: [{ createToken: { kind: 'Food' } }] }] }),
  'Sefris of the Hidden Ways': full({ triggers: [
    { on: 'cardToYourGraveyard', filter: 'card.creature', batch: true, oncePerTurn: true, text: 'Whenever one or more creature cards are put into your graveyard from anywhere, venture into the dungeon. This ability triggers only once each turn.', do: [{ venture: true }] },
    { on: 'youCompleteDungeon', target: 'card.creature.yourGraveyard', text: 'Return target creature card from your graveyard to the battlefield.', do: [{ reanimate: true }] }] }),
  'Winter, Cynical Opportunist': full({ triggers: [{ on: 'attacks', text: 'Mill three cards.', do: [{ mill: 3 }] },
    { on: 'yourEndStep', if: { delirium: 4 }, text: 'You may exile any number of cards from your graveyard with four or more card types among them. If you do, put a permanent card from among them onto the battlefield with a finality counter on it.', do: [{ exileFourTypes: true }] }] }),
  'Ranar the Ever-Watchful': full({ static: [{ firstForetellFree: true }],
    triggers: [{ on: 'yourExiles', batch: true, text: 'Whenever one or more cards are put into exile from your hand or a spell or ability you control exiles one or more permanents from the battlefield, create a 1/1 white Spirit creature token with flying.', do: [{ createToken: SPIRIT }] }] }),
  'Edgar Markov': full({ triggers: [
    { on: 'youCastSpell', eminence: true, spell: 'spell.Vampire', text: 'Eminence — Whenever you cast another Vampire spell, create a 1/1 black Vampire creature token.', do: [{ createToken: { name: 'Vampire', pt: [1, 1], colors: ['B'], types: 'Token Creature — Vampire' } }] },
    { on: 'attacks', text: 'Put a +1/+1 counter on each Vampire you control.', do: [{ addCounter: 1, to: 'all:permanent.you.Vampire' }] }] }),
  'Inalla, Archmage Ritualist': full({ triggers: [{ on: 'etb', eminence: true, who: 'creature.you.Wizard.nontoken.other', text: 'Eminence — Whenever another nontoken Wizard you control enters, you may pay {1}. If you do, create a token that’s a copy of that Wizard. The token gains haste. Exile it at the beginning of the next end step.', do: [{ mayPay: '{1}', mark: 'paid' }, { copyToken: 1, to: 'eventObject', haste: true, exileAtEnd: true, ifMarked: 'paid' }] }],
    activated: [{ cost: '', tapCost: { filter: 'creature.Wizard.you.untapped', n: 5 }, target: 'player', text: 'Tap five untapped Wizards you control: Target player loses 7 life.', do: [{ loseLife: 7 }] }] }),
  'Silent Hallcreeper': full({ static: [{ grant: ['unblockable'], filter: 'creature.self' }], triggers: [{ on: 'combatDamagePlayer', modesOnce: true, text: 'Choose one that hasn’t been chosen', modes: [
    { text: 'Put two +1/+1 counters on this creature.', do: [{ addCounter: 2, to: 'self' }] },
    { text: 'Draw a card.', do: [{ draw: 1 }] },
    { text: 'This creature becomes a copy of another target creature you control.', target: 'creature.you.other', do: [{ becomeCopy: true }] }] }] }),
  "Shardmage's Rescue": full({ aura: 'creature.you', static: [{ anthem: [1, 1], filter: 'creature.enchanted' }, { grant: ['hexproof'], filter: 'creature.enchanted', if: { ability: { selfIs: 'enteredThisTurn' } } }] }),
  'Lost in the Maze': full({ static: [{ grant: ['hexproof'], filter: 'creature.you.tapped' }], triggers: [{ on: 'etb', target: 'creature', count: 'X', text: 'Tap X target creatures. Put a stun counter on each of those creatures you don’t control.', do: [{ tap: true, to: 'target' }, { stunTheirs: true }] }] }),
  'Pawpatch Recruit': full({ triggers: [
    { on: 'etb', if: { kicked: true }, text: 'Offspring — When this creature enters, if its offspring cost was paid, create a 1/1 token copy of it.', do: [{ copyToken: 1, to: 'self', pt: [1, 1] }] },
    { on: 'becomesTargetOfOpponent', who: 'creature.you', orSelf: true, target: 'creature.you.notEvent', text: 'Whenever a creature you control becomes the target of a spell or ability an opponent controls, put a +1/+1 counter on target creature you control other than that creature.', do: [{ addCounter: 1 }] }] }),
  'Starfield Shepherd': full({ triggers: [{ on: 'etb', text: 'Search your library for a basic Plains card or a creature card with mana value 1 or less, reveal it, put it into your hand, then shuffle.', do: [{ search: { either: [{ type: 'Basic Plains' }, { type: 'Creature', mvLe: 1 }], label: 'a basic Plains card or a creature card with mana value 1 or less', to: 'hand' } }] }] }),
  'Lightstall Inquisitor': full({ triggers: [{ on: 'etb', text: 'Each opponent exiles a card from their hand and may play that card for as long as it remains exiled. Each spell cast this way costs {1} more to cast. Each land played this way enters tapped.', do: [{ inquisitorExile: true }] }] }),
  'Vrondiss, Rage of Ancients': full({ triggers: [
    { on: 'dealtDamage', text: 'Enrage — Whenever Vrondiss is dealt damage, you may create a 5/4 red and green Dragon Spirit creature token with “When this token deals damage, sacrifice it.”', do: [{ may: { prompt: 'create a 5/4 Dragon Spirit?', do: [{ createToken: { name: 'Dragon Spirit', pt: [5, 4], colors: ['R', 'G'], types: 'Token Creature — Dragon Spirit', text: 'When this token deals damage, sacrifice it.', script: { triggers: [{ on: 'dealsDamage', text: 'When this token deals damage, sacrifice it.', do: [{ sacrifice: 'self' }] }] } } }] } }] },
    { on: 'youRollDice', text: 'Whenever you roll one or more dice, you may have Vrondiss deal 1 damage to itself.', do: [{ may: { prompt: 'have Vrondiss deal 1 damage to itself?', do: [{ damage: 1, to: 'self' }] } }] }] }),
  'Galea, Kindler of Hope': full({ static: [{ seeTop: true }, { castFromTop: { type: '(?:Aura|Equipment)' } }],
    triggers: [{ on: 'etb', who: 'permanent.you.Equipment.castFromLibrary', target: 'creature.you', text: 'When this Equipment enters, attach it to target creature you control.', do: [{ attachEvent: true }] }] }),
  'Gift of Immortality': full({ aura: 'creature', triggers: [{ on: 'dies', who: 'enchanted', text: 'When enchanted creature dies, return that card to the battlefield under its owner’s control. Return this card to the battlefield attached to that creature at the beginning of the next end step.', do: [{ giftReturn: true }] }] }),
  'Venom, Eddie Brock': full({ triggers: [{ on: 'dies', who: 'creature.other', text: 'Whenever another creature dies, put a +1/+1 counter on Venom. If that creature was a Villain, draw a card.', do: [{ addCounter: 1, to: 'self' }, { draw: 1, onlyIf: { eventIs: 'permanent.Villain' } }] }] }),
  'Mechanical Mobster': full({ triggers: [{ on: 'etb', target: 'creature.you', target2: 'card', upTo2: true, text: 'Target creature you control connives. Exile up to one target card from a graveyard.', do: [{ exile: true, to: 'target2' }, { conniveTarget: true }] }] }),
  'Venom, Evil Unleashed': full({ activated: [{ cost: '{2}{B}, exile', from: 'graveyard', speed: 'sorcery', target: 'creature', text: '{2}{B}, Exile this card from your graveyard: Put two +1/+1 counters on target creature. It gains deathtouch until end of turn. Activate only as a sorcery.', do: [{ addCounter: 2 }, { grantKeyword: 'deathtouch' }] }] }),
  'Scorpion, Seething Striker': full({ triggers: [{ on: 'yourEndStep', if: 'morbid', target: 'creature.you', text: 'If a creature died this turn, target creature you control connives.', do: [{ conniveTarget: true }] }] }),

  // ---- the most-played Commander cards
  Silence: full({ spell: [{ text: 'Your opponents can’t cast spells this turn.', do: [{ silence: true, to: 'eachOpponent' }] }] }),
  'Cabal Ritual': full({ spell: [{ text: 'Add {B}{B}{B}, or {B}{B}{B}{B}{B} with seven or more cards in your graveyard.', do: [{ markIf: { graveyardSize: 7 } }, { addMana: '{B}{B}{B}{B}{B}', ifMarked: 'instead' }, { addMana: '{B}{B}{B}', ifNotMarked: 'instead' }] }] }),
  'Simian Spirit Guide': full({ activated: [{ cost: 'exile', from: 'hand', text: 'Exile this card from your hand: Add {R}.', do: [{ addMana: '{R}' }] }] }),
  Pyroblast: full({ modes: [
    { text: 'Counter target spell if it’s blue.', target: 'spell', do: [{ counter: 'target', onlyIf: { targetIs: 'spell.blue' } }] },
    { text: 'Destroy target permanent if it’s blue.', target: 'permanent', do: [{ destroy: 'target', onlyIf: { targetIs: 'permanent.blue' } }] }] }),
  'Chord of Calling': full({ spell: [{ text: 'Search your library for a creature card with mana value X or less, put it onto the battlefield, then shuffle.', do: [{ search: { type: 'Creature', mvLe: { forEach: 'X' }, to: 'battlefield' } }] }] }),
  "Green Sun's Zenith": full({ spell: [{ text: 'Search your library for a green creature card with mana value X or less, put it onto the battlefield, then shuffle. Shuffle this card into its owner’s library.', do: [{ search: { type: 'Creature', colorsAny: ['G'], mvLe: { forEach: 'X' }, to: 'battlefield' } }, { shuffleSelfIn: true }] }] }),
  'Finale of Devastation': full({ spell: [{ text: 'Search your library and/or graveyard for a creature card with mana value X or less and put it onto the battlefield. If X is 10 or more, creatures you control get +X/+X and gain haste until end of turn.', do: [{ finaleSearch: true },
    { pump: [{ forEach: 'X' }, { forEach: 'X' }], to: 'all:creature.you', onlyIf: { xAtLeast: 10 } }, { grantKeyword: 'haste', to: 'all:creature.you', onlyIf: { xAtLeast: 10 } }] }] }),
  'Exquisite Blood': full({ triggers: [{ on: 'opponentLosesLife', text: 'Whenever an opponent loses life, you gain that much life.', do: [{ gainLife: { forEach: 'eventN' } }] }] }),
  // the ten Verges: their mana is mana.js's ("Activate only if you control a Swamp or a Mountain")
  ...Object.fromEntries(['Blazemire', 'Bleachbone', 'Floodfarm', 'Gloomlake', 'Hushwood', 'Riverpyre', 'Sunbillow', 'Thornspire', 'Wastewood', 'Willowrush'].map((n) => [`${n} Verge`, full({})])),
  'Emergence Zone': full({ activated: [{ cost: '{1}, {T}, sacrifice', text: '{1}, {T}, Sacrifice this land: You may cast spells this turn as though they had flash.', do: [{ flashThisTurn: true }] }] }),
  "Thassa's Oracle": full({ triggers: [{ on: 'etb', text: 'Look at the top X cards of your library, where X is your devotion to blue. Put up to one of them on top and the rest on the bottom in a random order. If X is greater than or equal to the number of cards in your library, you win the game.', do: [{ oracleLook: { forEach: 'devotion:U' } }] }] }),
  'Laboratory Maniac': full({ static: [{ drawEmptyWins: true }] }),
  'Entish Restoration': full({ spell: [{ text: 'Sacrifice a land. Search your library for up to two basic land cards (three if you control a creature with power 4 or greater), put them onto the battlefield tapped, then shuffle.', do: [
    { sacrificeEach: { filter: 'land.you', n: 1, label: 'land' }, to: 'you' }, { markIf: { control: 'creature.you.power4' } },
    { search: { type: 'Basic Land', n: 3, to: 'battlefield', tapped: true }, ifMarked: 'instead' }, { search: { type: 'Basic Land', n: 2, to: 'battlefield', tapped: true }, ifNotMarked: 'instead' }] }] }),
  'Displacer Kitten': full({ triggers: [{ on: 'youCastNoncreature', target: 'permanent.nonLand.you', upTo: 1, text: 'Exile up to one target nonland permanent you control, then return that card to the battlefield under its owner’s control.', do: [{ blink: true }] }] }),
  'Sword of Feast and Famine': full({ static: [{ anthem: [2, 2], filter: 'creature.equipped' }, { grant: ['protection from black', 'protection from green'], filter: 'creature.equipped' }],
    triggers: [{ on: 'combatDamagePlayer', who: 'equipped', text: 'That player discards a card and you untap all lands you control.', do: [{ discard: 1, to: 'eventPlayer' }, { untapLands: 999 }] }] }),
  'Maze of Ith': full({ activated: [{ cost: '{T}', target: 'creature.attacking', text: '{T}: Untap target attacking creature. Prevent all combat damage that would be dealt to and dealt by that creature this turn.', do: [{ tap: false }, { preventCombatFrom: true }, { preventCombatTo: true }] }] }),
  'Goblin Anarchomancer': full({ static: [{ costLess: 1, anySpell: true, colorsAny: ['R', 'G'] }] }),
  "Thespian's Stage": full({ activated: [{ cost: '{2}, {T}', keep: true, target: 'land', text: '{2}, {T}: This land becomes a copy of target land, except it has this ability.', do: [{ stageCopy: true }] }] }),
  "Urza's Incubator": full({ chooseType: true, static: [{ costLess: 2, spells: 'Creature', chosen: true }] }),
  'Syr Konrad, the Grim': full({ activated: [{ cost: '{1}{B}', text: '{1}{B}: Each player mills a card.', do: [{ mill: 1, to: 'eachPlayer' }] }], triggers: [
    { on: 'dies', who: 'creature.other', text: 'Whenever another creature dies, Syr Konrad deals 1 damage to each opponent.', do: [{ damage: 1, to: 'eachOpponent' }] },
    { on: 'creatureCardToGraveyard', text: 'Whenever a creature card is put into a graveyard from anywhere other than the battlefield, Syr Konrad deals 1 damage to each opponent.', do: [{ damage: 1, to: 'eachOpponent' }] },
    { on: 'creatureCardLeavesYourGraveyard', text: 'Whenever a creature card leaves your graveyard, Syr Konrad deals 1 damage to each opponent.', do: [{ damage: 1, to: 'eachOpponent' }] }] }),
  'Terror of the Peaks': full({ static: [{ lifeTaxTargetingSelf: 3 }], triggers: [{ on: 'etb', who: 'creature.you.other', target: 'any', text: 'Whenever another creature you control enters, this creature deals damage equal to that creature’s power to any target.', do: [{ damage: { forEach: 'ability:eventLivePower' } }] }] }),
  'Wishclaw Talisman': full({ entersWith: { wish: 3 }, activated: [{ cost: '{1}, {T}', removeCounters: { n: 1, kind: 'wish' }, speed: 'yourTurn', text: '{1}, {T}, Remove a wish counter: Search your library for a card, put it into your hand, then shuffle. An opponent gains control of this artifact. Activate only during your turn.', do: [{ search: { to: 'hand' } }, { opponentTakes: true }] }] }),
  'Ragavan, Nimble Pilferer': full({ triggers: [{ on: 'combatDamagePlayer', text: 'Create a Treasure token and exile the top card of that player’s library. Until end of turn, you may cast that card.', do: [{ createToken: { kind: 'Treasure' } }, { exileTopOfEventPlayer: 'itsMana' }] }] }),
  'The Great Henge': full({ costLess: { forEach: 'greatestPower:creature.you' }, triggers: [{ on: 'etb', who: 'creature.you.nontoken', text: 'Put a +1/+1 counter on it and draw a card.', do: [{ addCounter: 1, to: 'eventObject' }, { draw: 1 }] }] }),
  'The Reaver Cleaver': full({ static: [{ anthem: [1, 1], filter: 'creature.equipped' }, { grant: ['trample'], filter: 'creature.equipped' }, { filter: 'creature.equipped', grantTriggers: [{ on: 'selfCombatHits', text: 'Create that many Treasure tokens.', do: [{ createToken: { kind: 'Treasure', n: { forEach: 'eventN' } } }] }] }] }),
  'Three Tree City': full({ chooseType: true, activated: [{ cost: '{2}, {T}', text: '{2}, {T}: Choose a color. Add an amount of mana of that color equal to the number of creatures you control of the chosen type.', do: [{ addManaOneColor: { forEach: 'creature.you.chosenType' } }] }] }),
  'Mistrise Village': full({ entersTapped: { unlessControl: ['Mountain', 'Forest'] }, activated: [{ cost: '{U}, {T}', text: '{U}, {T}: The next spell you cast this turn can’t be countered.', do: [{ nextUncounterable: true }] }] }),
  'The Ozolith': full({ triggers: [
    { on: 'leaves', who: 'creature.you.withCounter', text: 'Whenever a creature you control leaves the battlefield, if it had counters on it, put those counters on The Ozolith.', do: [{ countersToSelf: true }] },
    { on: 'yourCombat', if: { ability: { selfIs: 'withCounter' } }, may: true, target: 'creature', text: 'You may move all counters from The Ozolith onto target creature.', do: [{ countersOnto: true }] }] }),
  'Hexing Squelcher': full({ uncounterable: true, static: [{ uncounterableSpells: { all: true } }, { filter: 'creature.you.other', grantTriggers: [{ on: 'becomesTargetOfOpponent', text: 'Ward—Pay 2 life.', do: [{ ward: 'Ward—Pay 2 life' }] }] }] }),
  'Clever Concealment': full({ spell: [{ target: 'permanent.nonLand.you', upTo: 99, text: 'Any number of target nonland permanents you control phase out.', do: [{ phaseOut: true }] }] }),
  'Chrome Mox': full({ triggers: [{ on: 'etb', text: 'Imprint — You may exile a nonartifact, nonland card from your hand.', do: [{ imprintFromHand: true }] }] }),
  Necropotence: full({ static: [{ skipDraw: true }], triggers: [{ on: 'youDiscardCard', text: 'Whenever you discard a card, exile that card from your graveyard.', do: [{ returnDied: 'exile' }] }],
    activated: [{ cost: '', lifeCost: 1, text: 'Pay 1 life: Exile the top card of your library face down. Put that card into your hand at the beginning of your next end step.', do: [{ necroExile: true }] }] }),
  'Sylvan Library': full({ triggers: [{ on: 'yourDrawStep', text: 'You may draw two additional cards. If you do, choose two cards in your hand drawn this turn. For each of those cards, pay 4 life or put the card on top of your library.', do: [{ sylvanDraw: true }] }] }),
  'Underworld Breach': full({ static: [{ escapeAll: 3 }], triggers: [{ on: 'eachEndStep', text: 'Sacrifice this enchantment.', do: [{ sacrifice: 'self' }] }] }),
  'Blasphemous Edict': full({ payInsteadIf: { cost: '{B}', when: { ability: { onBoard: { filter: 'creature', n: 13 } } } }, spell: [{ text: 'Each player sacrifices thirteen creatures of their choice.', do: [{ sacrificeEach: { filter: 'creature', n: 13, label: 'creature' }, to: 'eachPlayer' }] }] }),
  'Liquimetal Torque': full({ activated: [{ cost: '{T}', target: 'permanent.nonLand', text: '{T}: Target nonland permanent becomes an artifact in addition to its other types until end of turn.', do: [{ addTypeEot: 'Artifact' }] }] }),
  'Fanatic of Rhonas': full({}), // its mana: mana.js; eternalize is a keyword
};
