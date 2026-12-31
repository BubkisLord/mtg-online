// The tenth batch of the most-played Commander cards that still needed a hand-written script (ranked 1,770 to 1,874, 31 Dec 2026).
const full = (s) => ({ status: 'full', ...s });
const token = (name, pt, colors, types, keywords = [], text = '') => ({ name, pt, colors, types: `Token ${types}`, keywords, text });
const PERMANENT = ['Artifact', 'Creature', 'Enchantment', 'Land', 'Planeswalker', 'Battle'];
const MITE = { ...token('Phyrexian Mite', [1, 1], [], 'Artifact Creature — Phyrexian Mite', [], 'Toxic 1\nThis token can’t block.'), script: { toxic: 1, static: [{ grant: ['cantBlock'], filter: 'creature.self' }] } };
// "Whenever ~ enters or attacks"
const entersOrAttacks = (text, does) => ['etb', 'attacks'].map((on) => ({ on, text, do: does }));
const X = { forEach: 'X' };

export const WIDEN10_SCRIPTS = {
  // ---- creatures ----
  'Charming Prince': full({ triggers: [{ on: 'etb', text: 'When this creature enters, choose one —', modes: [
    { text: 'Scry 2.', do: [{ scry: 2 }] },
    { text: 'You gain 3 life.', do: [{ gainLife: 3 }] },
    { target: 'creature.other.youOwn', text: 'Exile another target creature you own. Return it to the battlefield under your control at the beginning of the next end step.', do: [{ awayTillEnd: true }] },
  ] }] }),
  'Ondu Spiritdancer': full({ triggers: [{ on: 'etb', who: 'enchantment.you', may: true, if: { ability: { notDoneThisTurn: true } }, text: 'Whenever an enchantment you control enters, you may create a token that’s a copy of it. Do this only once each turn.', do: [{ copyOnceATurn: true }] }] }),
  'Anticausal Vestige': full({ triggers: [{ on: 'leaves', text: 'When this creature leaves the battlefield, draw a card, then you may put a permanent card with mana value less than or equal to the number of lands you control from your hand onto the battlefield tapped.', do: [{ draw: 1 }, { putWithinLands: PERMANENT }] }] }),
  'Overlord of the Hauntwoods': full({ triggers: entersOrAttacks('Whenever this permanent enters or attacks, create a tapped colorless land token named Everywhere that is every basic land type.', [{ createToken: { ...token('Everywhere', null, [], 'Land — Plains Island Swamp Mountain Forest'), tapped: true } }]) }),
  'Colossal Grave-Reaver': full({ triggers: [
    ...entersOrAttacks('Whenever this creature enters or attacks, mill three cards.', [{ mill: 3 }]),
    { on: 'cardToYourGraveyard', filter: 'card.creature', fromZone: 'library', batch: true, text: 'Whenever one or more creature cards are put into your graveyard from your library, put one of them onto the battlefield.', do: [{ raiseOneOf: true }] },
  ] }),
  'Jarad, Golgari Lich Lord': full({ static: [{ anthem: [{ forEach: 'card.yourGraveyard.Creature', times: 1 }, { forEach: 'card.yourGraveyard.Creature', times: 1 }], filter: 'creature.self' }], activated: [
    { cost: '{1}{B}{G}', sacrificeCost: 'creature.you.other', text: '{1}{B}{G}, Sacrifice another creature: Each opponent loses life equal to the sacrificed creature’s power.', do: [{ loseLife: { forEach: 'sacrificed:power' }, to: 'eachOpponent' }] },
    { cost: '', from: 'graveyard', sacrificeCost: 'permanent.you.Swamp or permanent.you.Forest', sacrificeN: 2, sacrificeSlots: ['permanent.Swamp', 'permanent.Forest'], text: 'Sacrifice a Swamp and a Forest: Return this card from your graveyard to your hand.', do: [{ selfFromGraveyard: 'hand' }] },
  ] }),
  'Delina, Wild Mage': full({ triggers: [{ on: 'attacks', target: 'creature.you', text: 'Whenever Delina attacks, choose target creature you control, then roll a d20. 1—14: Create a tapped and attacking token that’s a copy of that creature, except it’s not legendary and it’s exiled at end of combat. 15—20: Create one of those tokens. You may roll again.', do: [{ wildCopies: { sides: 20, again: 15 } }] }] }),
  'Korvold, Fae-Cursed King': full({ triggers: [
    ...entersOrAttacks('Whenever Korvold enters or attacks, sacrifice another permanent.', [{ sacrificeEach: { filter: 'permanent.you.other', n: 1, label: 'permanent' }, to: 'you' }]),
    { on: 'youSacrifice', text: 'Whenever you sacrifice a permanent, put a +1/+1 counter on Korvold and draw a card.', do: [{ addCounter: 1, to: 'self' }, { draw: 1 }] },
  ] }),
  'Ghalta and Mavren': full({ triggers: [{ on: 'youAttack', text: 'Whenever you attack, choose one —', modes: [
    { text: 'Create a tapped and attacking X/X green Dinosaur creature token with trample, where X is the greatest power among other attacking creatures.', do: [{ attackingDinosaur: token('Dinosaur', null, ['G'], 'Creature — Dinosaur', ['trample'], 'Trample') }] },
    { text: 'Create X 1/1 white Vampire creature tokens with lifelink, where X is the number of other attacking creatures.', do: [{ createToken: { ...token('Vampire', [1, 1], ['W'], 'Creature — Vampire', ['lifelink'], 'Lifelink'), n: { forEach: 'creature.attacking.other' } } }] },
  ] }] }),
  'Gala Greeters': full({ triggers: [{ on: 'etb', who: 'creature.you.other', modesOncePerTurn: true, text: 'Alliance — Whenever another creature you control enters, choose one that hasn’t been chosen this turn —', modes: [
    { text: 'Put a +1/+1 counter on this creature.', do: [{ addCounter: 1, to: 'self' }] },
    { text: 'Create a tapped Treasure token.', do: [{ createToken: { kind: 'Treasure', tapped: true } }] },
    { text: 'You gain 2 life.', do: [{ gainLife: 2 }] },
  ] }] }),
  'Containment Construct': full({ triggers: [{ on: 'youDiscardCard', may: true, text: 'Whenever you discard a card, you may exile that card from your graveyard. If you do, you may play that card this turn.', do: [{ exileToPlay: true }] }] }),
  'Vorinclex, Voice of Hunger': full({ static: [{ landManaExtra: 'produced' }], triggers: [{ on: 'opponentTapsLand', batch: true, text: 'Whenever an opponent taps a land for mana, that land doesn’t untap during its controller’s next untap step.', do: [{ landsStayTapped: true }] }] }),
  'Ancient Brass Dragon': full({ triggers: [{ on: 'combatDamagePlayer', text: 'Whenever this creature deals combat damage to a player, roll a d20. When you do, put any number of target creature cards with total mana value X or less from graveyards onto the battlefield under your control, where X is the result.', do: [{ rollDie: 20 }, { brassHoard: true }] }] }),
  'Battle Angels of Tyr': full({ triggers: [{ on: 'combatDamagePlayer', text: 'Whenever this creature deals combat damage to a player, draw a card if that player has more cards in hand than each other player. Then you create a Treasure token if that player controls more lands than each other player. Then you gain 3 life if that player has more life than each other player.', do: [
    { draw: 1, onlyIf: { ability: { hitHasMost: 'hand' } } }, { createToken: { kind: 'Treasure' }, onlyIf: { ability: { hitHasMost: 'lands' } } }, { gainLife: 3, onlyIf: { ability: { hitHasMost: 'life' } } },
  ] }] }),
  'Shigeki, Jukai Visionary': full({ activated: [
    { cost: '{1}{G}, {T}, return', text: '{1}{G}, {T}, Return Shigeki to its owner’s hand: Reveal the top four cards of your library. You may put a land card from among them onto the battlefield tapped. Put the rest into your graveyard.', do: [{ dig: { n: 4, kinds: [['Land']], to: 'battlefield', tapped: true, rest: 'graveyard' } }] },
    { cost: '{X}{X}{G}{G}, discard', from: 'hand', target: 'card.yourGraveyard.nonLegendary', upTo: 99, xIsTargets: true, text: 'Channel — {X}{X}{G}{G}, Discard this card: Return X target nonlegendary cards from your graveyard to your hand.', do: [{ toHand: true }] },
  ] }),
  'Aurelia, the Law Above': full({ triggers: [
    { on: 'anyoneAttacksWith', n: 3, text: 'Whenever a player attacks with three or more creatures, you draw a card.', do: [{ draw: 1 }] },
    { on: 'anyoneAttacksWith', n: 5, text: 'Whenever a player attacks with five or more creatures, Aurelia deals 3 damage to each of your opponents and you gain 3 life.', do: [{ damage: 3, to: 'eachOpponent' }, { gainLife: 3 }] },
  ] }),
  'Talion, the Kindly Lord': full({ triggers: [
    { on: 'etb', text: 'As Talion enters, choose a number between 1 and 10.', do: [{ chooseANumber: [1, 10] }] },
    { on: 'opponentCastsNumber', text: 'Whenever an opponent casts a spell with mana value, power, or toughness equal to the chosen number, that player loses 2 life and you draw a card.', do: [{ loseLife: 2, to: 'eventPlayer' }, { draw: 1 }] },
  ] }),
  'Massacre Girl': full({ triggers: [{ on: 'etb', text: 'When Massacre Girl enters, each other creature gets -1/-1 until end of turn. Whenever a creature dies this turn, each creature other than Massacre Girl gets -1/-1 until end of turn.', do: [{ pump: [-1, -1], to: 'all:creature.other' }, { massacre: true }] }] }),
  'Tree of Perdition': full({ activated: [{ cost: '{T}', target: 'opponent', text: '{T}: Exchange target opponent’s life total with this creature’s toughness.', do: [{ swapTheirLife: true }] }] }),
  'Breena, the Demagogue': full({ triggers: [{ on: 'opponentAttackedAhead', if: { ability: { hitAhead: true } }, text: 'Whenever a player attacks one of your opponents, if that opponent has more life than another of your opponents, that attacking player draws a card and you put two +1/+1 counters on a creature you control.', do: [{ demagogue: 2 }] }] }),
  'Claim Jumper': full({ triggers: [{ on: 'etb', may: true, if: { ability: { opponentMoreLands: true } }, text: 'When this creature enters, if an opponent controls more lands than you, you may search your library for a Plains card and put it onto the battlefield tapped. Then if an opponent controls more lands than you, repeat this process once. If you search your library this way, shuffle.', do: [{ search: { type: 'Plains', to: 'battlefield', tapped: true } }, { search: { type: 'Plains', to: 'battlefield', tapped: true }, onlyIf: { ability: { opponentMoreLands: true } } }] }] }),
  'Juri, Master of the Revue': full({ triggers: [
    { on: 'youSacrifice', text: 'Whenever you sacrifice a permanent, put a +1/+1 counter on Juri.', do: [{ addCounter: 1, to: 'self' }] },
    { on: 'dies', target: 'any', text: 'When Juri dies, it deals damage equal to its power to any target.', do: [{ bite: 'self', to: 'target' }] },
  ] }),
  'Patrolling Peacemaker': full({ entersWith: { '+1/+1': 2 }, triggers: [{ on: 'opponentCrime', text: 'Whenever an opponent commits a crime, proliferate.', do: [{ proliferate: 1 }] }] }),
  'Razaketh, the Foulblooded': full({ activated: [{ cost: '', lifeCost: 2, sacrificeCost: 'creature.you.other', text: 'Pay 2 life, Sacrifice another creature: Search your library for a card, put that card into your hand, then shuffle.', do: [{ search: { to: 'hand' } }] }] }),

  // ---- Sagas ----
  'Summon: Fenrir': full({ entersWith: { lore: 1 }, saga: { last: 3 }, triggers: [
    { on: 'chapter', chapter: 1, text: 'I — Crescent Fang — Search your library for a basic land card, put it onto the battlefield tapped, then shuffle.', do: [{ search: { type: 'Basic Land', to: 'battlefield', tapped: true } }] },
    { on: 'chapter', chapter: 2, text: 'II — Heavenward Howl — When you next cast a creature spell this turn, that creature enters with an additional +1/+1 counter on it.', do: [{ emblemThisTurn: { text: 'When you next cast a creature spell this turn, that creature enters with an additional +1/+1 counter on it.', triggers: [{ on: 'youCastSpell', spell: 'spell.Creature', oncePerTurn: true, text: 'That creature enters with an additional +1/+1 counter on it.', do: [{ biggerSpell: 1 }] }] } }] },
    { on: 'chapter', chapter: 3, text: 'III — Ecliptic Growl — Draw a card if you control the creature with the greatest power or tied for the greatest power.', do: [{ draw: 1, onlyIf: { greatestPowerYou: true } }] },
  ] }),
  'Summon: Titan': full({ entersWith: { lore: 1 }, saga: { last: 3 }, triggers: [
    { on: 'chapter', chapter: 1, text: 'I — Mill five cards.', do: [{ mill: 5 }] },
    { on: 'chapter', chapter: 2, text: 'II — Return all land cards from your graveyard to the battlefield tapped.', do: [{ yardLandsBack: true }] },
    { on: 'chapter', chapter: 3, target: 'creature.you.other', text: 'III — Until end of turn, another target creature you control gains trample and gets +X/+X, where X is the number of lands you control.', do: [{ grantKeyword: 'trample' }, { pump: [{ forEach: 'land.you' }, { forEach: 'land.you' }] }] },
  ] }),

  // ---- artifacts ----
  'Wedding Ring': full({ triggers: [
    { on: 'etb', if: { ability: { wasCast: true } }, target: 'opponent', text: 'When this artifact enters, if it was cast, target opponent creates a token that’s a copy of it.', do: [{ giveCopy: true }] },
    { on: 'opponentDraws', if: { ability: { wedded: true } }, text: 'Whenever an opponent who controls an artifact named Wedding Ring draws a card during their turn, you draw a card.', do: [{ draw: 1 }] },
    { on: 'opponentGainsLife', if: { ability: { wedded: true } }, text: 'Whenever an opponent who controls an artifact named Wedding Ring gains life during their turn, you gain that much life.', do: [{ gainLife: { forEach: 'eventN' } }] },
  ] }),
  'Lithoform Engine': full({ activated: [
    { cost: '{2}, {T}', target: 'spell.ability.you', text: '{2}, {T}: Copy target activated or triggered ability you control. You may choose new targets for the copy.', do: [{ copyTargetAbility: true }] },
    { cost: '{3}, {T}', target: 'spell.instantOrSorcery.you', text: '{3}, {T}: Copy target instant or sorcery spell you control. You may choose new targets for the copy.', do: [{ copyTargetSpell: true }] },
    { cost: '{4}, {T}', target: 'spell.permanentCard.you', text: '{4}, {T}: Copy target permanent spell you control. (The copy becomes a token.)', do: [{ copyTargetSpell: true }] },
  ] }),
  'Nyx Lotus': full({ entersTapped: true, activated: [{ cost: '{T}', text: '{T}: Choose a color. Add an amount of mana of that color equal to your devotion to that color.', do: [{ addManaDevotion: true }] }] }),

  // ---- enchantments ----
  "Skrelv's Hive": full({ static: [{ grant: ['lifelink'], filter: 'creature.you.hasToxic', if: { ability: { opponentPoison: 3 } } }], triggers: [
    { on: 'yourUpkeep', text: 'At the beginning of your upkeep, you lose 1 life and create a 1/1 colorless Phyrexian Mite artifact creature token with toxic 1 and “This token can’t block.”', do: [{ loseLife: 1, to: 'you' }, { createToken: MITE }] },
  ] }),
  'Brave the Sands': full({ static: [{ grant: ['vigilance'], filter: 'creature.you' }, { extraBlocks: 1, filter: 'creature.you' }] }),
  'Extravagant Replication': full({ triggers: [{ on: 'yourUpkeep', target: 'permanent.you.nonLand.other', text: 'At the beginning of your upkeep, create a token that’s a copy of another target nonland permanent you control.', do: [{ copyToken: 1, to: 'target' }] }] }),
  'Song of the Dryads': full({ aura: 'permanent', static: [{ loseAbilities: true, filter: 'permanent.enchanted' }, { setType: 'Land', keepSupertypes: true, filter: 'permanent.enchanted' }, { setSubtype: 'Forest', filter: 'permanent.enchanted' }, { setColors: [], filter: 'permanent.enchanted' }, { grantMana: 'G', filter: 'permanent.enchanted' }] }),
  'Mana Reflection': full({ static: [{ doubleMana: true }] }),

  // ---- instants and sorceries ----
  'Hit the Mother Lode': full({ spell: [{ text: 'Discover 10. If the discovered card’s mana value is less than 10, create a number of tapped Treasure tokens equal to the difference.', do: [{ motherLode: 10 }] }] }),
  Insurrection: full({ spell: [{ text: 'Untap all creatures and gain control of them until end of turn. They gain haste until end of turn.', do: [{ tap: false, to: 'all:creature' }, { gainControl: 'eot', to: 'all:creature' }, { grantKeyword: 'haste', to: 'all:creature' }] }] }),
  'Scheming Symmetry': full({ spell: [{ target: 'player', count: 2, text: 'Choose two target players. Each of them searches their library for a card, then shuffles and puts that card on top.', do: [{ eachSearchesTop: true }] }] }),
  'Seize the Spotlight': full({ spell: [{ text: 'Each opponent chooses fame or fortune. For each player who chose fame, gain control of a creature that player controls until end of turn. Untap those creatures and they gain haste until end of turn. For each player who chose fortune, you draw a card and create a Treasure token.', do: [{ fameOrFortune: true }] }] }),
  "Blue Sun's Zenith": full({ spell: [{ target: 'player', text: 'Target player draws X cards. Shuffle Blue Sun’s Zenith into its owner’s library.', do: [{ draw: X, to: 'target' }, { shuffleSelfIn: true }] }] }),
  "White Sun's Twilight": full({ spell: [{ text: 'You gain X life. Create X 1/1 colorless Phyrexian Mite artifact creature tokens with toxic 1 and “This token can’t block.” If X is 5 or more, destroy all other creatures.', do: [{ gainLife: X }, { createToken: { ...MITE, n: X } }, { destroyAll: { filter: 'creature.other' }, onlyIf: { xAtLeast: 5 } }] }] }),
  'Gift of the Viper': full({ spell: [{ target: 'creature', do: [{ addCounter: 1 }, { addCounter: { n: 1, kind: 'reach' } }, { addCounter: { n: 1, kind: 'deathtouch' } }, { tap: false }] }] }),
  'Season of Gathering': full({ choose: 5, chooseMin: 1, repeatModes: true, pawprints: 5, modes: [
    { paw: 1, text: '{P} — Put a +1/+1 counter on a creature you control. It gains vigilance and trample until end of turn.', do: [{ gatherOne: true }] },
    { paw: 2, text: '{P}{P} — Choose artifact or enchantment. Destroy all permanents of the chosen type.', do: [{ gatherWipe: true }] },
    { paw: 3, text: '{P}{P}{P} — Draw cards equal to the greatest power among creatures you control.', do: [{ draw: { forEach: 'greatestPower:creature.you' } }] },
  ] }),
  'Demonic Counsel': full({ spell: [{ text: 'Search your library for a Demon card, reveal it, put it into your hand, then shuffle. Delirium — If there are four or more card types among cards in your graveyard, instead search your library for any card, put it into your hand, then shuffle.', do: [{ markIf: { delirium: 4 } }, { search: { to: 'hand' }, ifMarked: 'instead' }, { search: { type: 'Demon', to: 'hand' }, ifNotMarked: 'instead' }] }] }),
  'Circuitous Route': full({ spell: [{ text: 'Search your library for up to two basic land cards and/or Gate cards, put them onto the battlefield tapped, then shuffle.', do: [{ search: { n: 2, either: [{ type: 'Basic Land' }, { type: 'Gate' }], label: 'up to two basic land and/or Gate cards', to: 'battlefield', tapped: true } }] }] }),
  'The Last Agni Kai': full({ spell: [{ target: 'creature.you', target2: 'creature.notYou', text: 'Target creature you control fights target creature an opponent controls. If the creature the opponent controls is dealt excess damage this way, add that much {R}. Until end of turn, you don’t lose unspent red mana as steps and phases end.', do: [{ agniKai: true }] }] }),
  'Emrakul, the Promised End': full({ costLess: { forEach: 'graveyardTypes' }, triggers: [{ on: 'castSelf', target: 'opponent', text: 'When you cast this spell, you gain control of target opponent during that player’s next turn. After that turn, that player takes an extra turn.', do: [{ controlNextTurn: 'thenExtra' }] }] }),
};
