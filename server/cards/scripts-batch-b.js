// Most-played Commander cards, batch B (ranked 2,374 to 2,532, 1 Jan 2027; batches A and C were made side by side with it).
// `plus`: the drafter reads the rest of the card. The one-off rules ({ fx }) are in game/effects-batch-b.js.
const full = (s) => ({ status: 'full', ...s });
const plus = (s) => ({ plus: true, ...s });
const token = (name, pt, colors, types, text = '', keywords = []) => ({ name, pt, colors, types: `Token ${types}`, keywords, text });
const BIRD = token('Bird', [2, 2], ['U'], 'Creature — Bird', 'Flying', ['flying']);
const L = (loyalty, text, rest) => ({ cost: '', loyalty, speed: 'sorcery', text, ...rest });

export const BATCH_B_SCRIPTS = {
  // ---- instants and sorceries ----
  "Vraska's Fall": full({ spell: [{ text: 'Each opponent sacrifices a creature or planeswalker of their choice and gets a poison counter.', do: [{ sacrificeEach: { filter: 'creature|planeswalker', label: 'creature or planeswalker' }, to: 'eachOpponent' }, { addPoison: 1, to: 'eachOpponent' }] }] }),
  "Lim-Dûl's Vault": full({ spell: [{ text: 'Look at the top five cards of your library. As many times as you choose, you may pay 1 life, put those cards on the bottom of your library in any order, then look at the top five cards of your library. Then shuffle and put the last cards you looked at this way on top in any order.', do: [{ fx: 'limDul', arg: 5 }, { arrange: 5 }] }] }),
  Manamorphose: full({ spell: [{ text: 'Add two mana in any combination of colors. Draw a card.', do: [{ addManaCombo: { n: 2 } }, { draw: 1 }] }] }),
  Neoform: full({ additional: { sacrifice: 'creature.you' }, spell: [{ text: 'Search your library for a creature card with mana value equal to 1 plus the sacrificed creature’s mana value, put that card onto the battlefield with an additional +1/+1 counter on it, then shuffle.', do: [{ searchSacrificedMvPlus: 1 }, { addCounter: 1, to: 'found' }] }] }),
  'Force of Despair': full({ exileInstead: { n: 1, color: 'B', label: 'a black card', notYourTurn: true }, spell: [{ text: 'Destroy all creatures that entered this turn.', do: [{ destroyAll: { filter: 'creature.enteredThisTurn' } }] }] }),
  'Perch Protection': full({ gift: true, spell: [{ text: 'Gift an extra turn. Create four 2/2 blue Bird creature tokens with flying. If the gift was promised, all permanents you control phase out, and until your next turn, your life total can’t change and you gain protection from everything. Exile Perch Protection.', do: [{ fx: 'giftTurn' }, { createToken: { ...BIRD, n: 4 } }, { fx: 'perch', onlyIf: { kicked: true } }, { exileSelfSpell: true }] }] }),
  'Winds of Change': full({ spell: [{ text: 'Each player shuffles the cards from their hand into their library, then draws that many cards.', do: [{ fx: 'windsOfChange' }] }] }),
  "Aminatou's Augury": full({ spell: [{ text: 'Exile the top eight cards of your library. You may put a land card from among them onto the battlefield. Until end of turn, for each nonland card type, you may cast a spell of that type from among the exiled cards without paying its mana cost.', do: [{ fx: 'augury', arg: 8 }] }] }),
  'Brilliant Restoration': full({ spell: [{ text: 'Return all artifact and enchantment cards from your graveyard to the battlefield.', do: [{ fx: 'restoreAll', arg: ['Artifact', 'Enchantment'] }] }] }),
  'Infectious Inquiry': full({ spell: [{ text: 'You draw two cards and you lose 2 life. Each opponent gets a poison counter.', do: [{ draw: 2 }, { loseLife: 2 }, { addPoison: 1, to: 'eachOpponent' }] }] }),
  'Vantress Visions': full({ spell: [{ target: 'spell.ability.you', text: 'Copy target activated or triggered ability you control. You may choose new targets for the copy.', do: [{ copyTargetAbility: true }] }] }),

  // ---- creatures ----
  'Quilled Greatwurm': plus({ castFromGraveyard: { countersOff: 6 }, triggers: [{ on: 'ev:combatDamageDealt', ok: 'yoursHitOnYourTurn', text: 'Whenever a creature you control deals combat damage during your turn, put that many +1/+1 counters on it.', do: [{ fx: 'countersForDamage' }] }] }),
  'Forsaken Miner': plus({ triggers: [{ on: 'youCommitCrime', fromGraveyard: true, text: 'Whenever you commit a crime, you may pay {B}. If you do, return this card from your graveyard to the battlefield.', do: [{ mayPay: '{B}', mark: 'paid' }, { selfFromGraveyard: 'battlefield', ifMarked: 'paid' }] }] }),
  'Emeritus of Woe': plus({ triggers: [{ on: 'yourEndStep', if: { fx: 'diedNow', arg: 2 }, text: 'At the beginning of your end step, if two or more creatures died this turn, this creature becomes prepared.', do: [{ prepare: true, to: 'self' }] }] }),
  'Samwise Gamgee': plus({ activated: [{ cost: '', sacrificeCost: 'permanent.you.Food', sacrificeN: 3, target: 'card.yourGraveyard.historic', text: 'Sacrifice three Foods: Return target historic card from your graveyard to your hand.', do: [{ toHand: true }] }] }),
  'Valgavoth, Harrower of Souls': plus({ triggers: [{ on: 'ev:lifeLoss', ok: 'foeFirstLoss', text: 'Whenever an opponent loses life for the first time during each of their turns, put a +1/+1 counter on Valgavoth and draw a card.', do: [{ addCounter: 1, to: 'self' }, { draw: 1, to: 'you' }] }] }),
  'Giggling Skitterspike': plus({ triggers: ['attacks', 'blocks', 'becomesTargetOfSpell'].map((on) => ({ on, text: 'Whenever this creature attacks, blocks, or becomes the target of a spell, it deals damage equal to its power to each opponent.', do: [{ damage: { forEach: 'selfPower' }, to: 'eachOpponent' }] })) }),
  'Emrakul, the World Anew': plus({ triggers: [
    { on: 'castSelf', target: 'player', text: 'When you cast this spell, gain control of all creatures target player controls.', do: [{ gainControl: true, to: 'theirs:creature' }] },
    { on: 'leaves', text: 'When Emrakul leaves the battlefield, sacrifice all creatures you control.', do: [{ sacrificeAll: { filter: 'creature.you' } }] },
  ] }),
  'Dionus, Elvish Archdruid': full({ static: [{ filter: 'permanent.you.Elf', selfToo: true, grantTriggers: [{ on: 'becomesTapped', if: { yourTurn: true }, oncePerTurn: true, text: 'Whenever this creature becomes tapped during your turn, untap it and put a +1/+1 counter on it. This ability triggers only once each turn.', do: [{ tap: false, to: 'self' }, { addCounter: 1, to: 'self' }] }] }] }),
  'Tinder Wall': plus({ activated: [{ cost: '{R}, sacrifice', target: 'creature.fxBlockedByMe', text: '{R}, Sacrifice this creature: It deals 2 damage to target creature it’s blocking.', do: [{ damage: 2 }] }] }),
  'Lord Skitter, Sewer King': plus({ triggers: [{ on: 'etb', who: 'permanent.you.Rat.other', target: 'card.opponentsGraveyard', upTo: 1, text: 'Whenever another Rat you control enters, exile up to one target card from an opponent’s graveyard.', do: [{ exile: true }] }] }),
  'Envoy of the Ancestors': plus({ static: [{ grant: ['lifelink'], filter: 'creature.you.modified' }] }),
  'Twilight Diviner': plus({ triggers: [{ on: 'ev:move', ok: 'yoursFromYard', batch: true, oncePerTurn: true, text: 'Whenever one or more other creatures you control enter, if they entered or were cast from a graveyard, create a token that’s a copy of one of them. This ability triggers only once each turn.', do: [{ fx: 'copyOneOfThem' }] }] }),
  'Wavebreak Hippocamp': plus({ triggers: [{ on: 'ev:cast', ok: 'firstOnTheirTurn', text: 'Whenever you cast your first spell during each opponent’s turn, draw a card.', do: [{ draw: 1 }] }] }),
  "Gishath, Sun's Avatar": plus({ triggers: [{ on: 'combatDamagePlayer', text: 'Whenever Gishath deals combat damage to a player, reveal that many cards from the top of your library. Put any number of Dinosaur creature cards from among them onto the battlefield and the rest on the bottom of your library in a random order.', do: [{ fx: 'gishath' }] }] }),
  'Kozilek, the Broken Reality': plus({ triggers: [{ on: 'castSelf', target: 'player', upTo: 2, text: 'When you cast this spell, up to two target players each manifest two cards from their hands. For each card manifested this way, you draw a card.', do: [{ fx: 'manifestHands', arg: 2 }] }] }),
  'Agitator Ant': full({ triggers: [{ on: 'yourEndStep', text: 'At the beginning of your end step, each player may put two +1/+1 counters on a creature they control. Goad each creature that had counters put on it this way.', do: [{ fx: 'agitate' }] }] }),
  'Thieving Skydiver': plus({ triggers: [{ on: 'etb', if: { kicked: true }, target: 'artifact.fxKickMv', text: 'When this creature enters, if it was kicked, gain control of target artifact with mana value X or less. If that artifact is an Equipment, attach it to this creature.', do: [{ gainControl: true }, { fx: 'wearIt' }] }] }),
  'Astral Dragon': plus({ triggers: [{ on: 'etb', target: 'permanent.noncreature', text: 'Project Image — When this creature enters, create two tokens that are copies of target noncreature permanent, except they’re 3/3 Dragon creatures in addition to their other types, and they have flying.', do: [{ fx: 'projectImage' }] }] }),
  'Esika, God of the Tree': full({ static: [{ grant: ['vigilance'], filter: 'creature.you.other.legendary' }, { grantMana: 'any', filter: 'creature.you.other.legendary' }] }),
  'The Prismatic Bridge': full({ triggers: [{ on: 'yourUpkeep', text: 'At the beginning of your upkeep, reveal cards from the top of your library until you reveal a creature or planeswalker card. Put that card onto the battlefield and the rest on the bottom of your library in a random order.', do: [{ revealUntilPut: { type: 'Creature|Planeswalker', to: 'battlefield' } }] }] }),

  // ---- enchantments ----
  Pyrohemia: plus({ triggers: [{ on: 'eachEndStep', if: { ability: { not: { ability: { onBoard: { filter: 'creature', n: 1 } } } } }, text: 'At the beginning of the end step, if no creatures are on the battlefield, sacrifice this enchantment.', do: [{ sacrifice: 'self' }] }] }),
  'Virtue of Knowledge': full({ triggersAgain: 'permanentEntered' }),
  'Starfield of Nyx': plus({ static: [{ nyxField: 5 }] }),
  'Dictate of the Twin Gods': full({ static: [{ allDamageTwice: true }] }),
  'Oath of Teferi': plus({ static: [{ loyaltyMore: 1 }] }),
  'Arcane Bombardment': full({ triggers: [{ on: 'ev:cast', ok: 'firstInstantSorcery', text: 'Whenever you cast your first instant or sorcery spell each turn, exile an instant or sorcery card at random from your graveyard. Then copy each card exiled with this enchantment. You may cast any number of the copies without paying their mana costs.', do: [{ fx: 'bombard' }] }] }),
  'Loading Zone': full({ static: [{ counterMore: { double: true }, filter: 'creature.you or permanent.you.Spacecraft or permanent.you.Planet' }] }),
  'Forced Fruition': full({ triggers: [{ on: 'opponentCasts', text: 'Whenever an opponent casts a spell, that player draws seven cards.', do: [{ fx: 'casterDraws', arg: 7 }] }] }),

  // ---- artifacts ----
  'Thrumming Stone': full({ triggers: [{ on: 'ev:cast', ok: 'yourSpellName', text: 'Ripple 4 (You may reveal the top four cards of your library. You may cast spells with the same name as that spell from among the revealed cards without paying their mana costs. Put the rest on the bottom of your library.)', do: [{ fx: 'ripple', arg: 4 }] }] }),
  'Glittering Stockpile': full({ manaTap: [{ choices: [['R']] }], tapCounter: 'stash', activated: [{ cost: '{T}, sacrifice', activeIf: { selfCounters: { kind: 'stash', n: 1 } }, activeIfText: 'it has no stash counter on it', text: '{T}, Sacrifice this artifact: Add X mana of any one color, where X is the number of stash counters on this artifact.', do: [{ addManaCombo: { n: { forEach: 'selfCounters:stash' }, same: true } }] }] }),
  'Ichormoon Gauntlet': full({
    static: [
      { filter: 'planeswalker.you', grantActivated: L(0, '0: Proliferate.', { do: [{ proliferate: 1 }] }) },
      { filter: 'planeswalker.you', grantActivated: L(-12, '−12: Take an extra turn after this one.', { do: [{ extraTurn: true }] }) },
    ],
    triggers: [{ on: 'youCastNoncreature', target: 'permanent.withCounter', text: 'Whenever you cast a noncreature spell, choose a counter on target permanent. Put an additional counter of that kind on that permanent.', do: [{ fx: 'oneMoreCounter' }] }],
  }),
  "Black Mage's Rod": plus({ static: [{ anthem: [1, 0], filter: 'creature.equipped' }, { addSubtype: 'Wizard', filter: 'creature.equipped' }, { filter: 'creature.equipped', grantTriggers: [{ on: 'youCastNoncreature', text: 'Whenever you cast a noncreature spell, this creature deals 1 damage to each opponent.', do: [{ damage: 1, to: 'eachOpponent' }] }] }] }),
  'Sceptre of Eternal Glory': full({ manaTap: [{ choices: ['W', 'U', 'B', 'R', 'G'].map((c) => [c]) }, { if: { ability: { sameNameLands: 3 } }, most: true, choices: ['W', 'U', 'B', 'R', 'G'].map((c) => [c, c, c]) }] }),
  'The Mind Stone': full({
    activated: [{ cost: '{5}{W}, {T}', activeIf: { ability: { not: { ability: { selfFlag: 'harnessed' } } } }, activeIfText: 'it is already harnessed', text: '{5}{W}, {T}: Harness The Mind Stone.', do: [{ harness: true }] }],
    triggers: [{ on: 'yourEndStep', if: { ability: { selfFlag: 'harnessed' } }, target: 'permanent.nonLand.you.other', upTo: 1, text: '∞ — At the beginning of your end step, exile up to one other target nonland permanent you control, then return that card to the battlefield under its owner’s control.', do: [{ blinkOwner: true }] }],
  }),
  'The Indomitable': plus({ castFromGraveyard: { ifControl: 'permanent.you.tapped.Pirate/Vehicle', n: 3 } }),
  'The Chain Veil': full({
    triggers: [{ on: 'yourEndStep', if: { fx: 'noLoyaltyNow' }, text: 'At the beginning of your end step, if you didn’t activate a loyalty ability of a planeswalker this turn, you lose 2 life.', do: [{ loseLife: 2 }] }],
    activated: [{ cost: '{4}, {T}', text: '{4}, {T}: For each planeswalker you control, you may activate one of its loyalty abilities once this turn as though none of its loyalty abilities have been activated this turn.', do: [{ fx: 'chainVeil' }] }],
  }),
  'Mimic Vat': full({
    triggers: [{ on: 'dies', who: 'creature.nontoken', text: 'Imprint — Whenever a nontoken creature dies, you may exile that card. If you do, return each other card exiled with this artifact to its owner’s graveyard.', do: [{ fx: 'vatImprint' }] }],
    activated: [{ cost: '{3}, {T}', text: '{3}, {T}: Create a token that’s a copy of a card exiled with this artifact. It gains haste. Exile it at the beginning of the next end step.', do: [{ fx: 'vatCopy' }] }],
  }),
  'Bow of Nylea': plus({ activated: [
    { target: 'creature', text: '{1}{G}, {T}: Put a +1/+1 counter on target creature.', do: [{ addCounter: 1 }] },
    { target: 'creature.flying', text: '{1}{G}, {T}: Bow of Nylea deals 2 damage to target creature with flying.', do: [{ damage: 2 }] },
    { text: '{1}{G}, {T}: You gain 3 life.', do: [{ gainLife: 3 }] },
    { target: 'card.yourGraveyard', upTo: 4, text: '{1}{G}, {T}: Put up to four target cards from your graveyard on the bottom of your library in any order.', do: [{ fx: 'yardToBottom' }] },
  ].map((a) => ({ cost: '{1}{G}, {T}', ...a })) }),
};
