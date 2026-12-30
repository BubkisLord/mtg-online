// The Avengers Assemble deck and a few cards beside it (30 Dec 2026), the ones the drafter doesn't read. Same format as
// scripts.js, merged into SCRIPTS; what they need beyond the usual effects is in game/effects-avengers.js.
// Tested in test/avengers.test.js.
const BIRD = { name: 'Bird', pt: [1, 1], colors: ['W'], types: 'Token Creature — Bird', keywords: ['flying'], text: 'Flying' };
const count = (forEach, times = 1) => ({ forEach, times });
const full = (rest) => ({ status: 'full', ...rest });

export const AVENGER_SCRIPTS = {
  // ---- counters
  'Captain Marvel, Apex Avenger': full({ triggers: [{ on: 'countersPut', byYou: true, who: 'creature.other.nonKree', text: 'Whenever you put one or more counters on another creature, if it’s not a Kree, you may put the same number and kind of counters on Captain Marvel.', do: [{ copyEventCounters: true }] }] }),
  'Black Widow, Agile Avenger': full({ triggers: [{ on: 'opponentDrawsSecond', text: 'Whenever an opponent draws their second card each turn, put a +1/+1 counter on Black Widow and you draw a card.', do: [{ addCounter: 1, to: 'self' }, { draw: 1 }] }] }),
  'Captain America, Team Leader': full({ triggers: [{ on: 'etb', who: 'permanent.you.other.Hero', text: 'Whenever another Hero you control enters, it gains vigilance and haste until end of turn. Put a +1/+1 counter on that Hero and a +1/+1 counter on Captain America.',
    do: [{ grantKeyword: 'vigilance', to: 'eventObject' }, { grantKeyword: 'haste', to: 'eventObject' }, { addCounter: 1, to: 'eventObject' }, { addCounter: 1, to: 'self' }] }] }),
  'Falcon and Redwing': full({ triggers: [{ on: 'combatDamagePlayer', text: 'Whenever Falcon and Redwing deal combat damage to a player, create that many 1/1 white Bird creature tokens with flying, then put a +1/+1 counter on Falcon and Redwing.', do: [{ createToken: { ...BIRD, n: count('eventN') } }, { addCounter: 1, to: 'self' }] }] }),
  'Hercules, Olympian Hero': full({ triggers: [
    { on: 'attacks', text: 'Whenever Hercules attacks, put a +1/+1 counter on him. He gains indestructible until end of turn.', do: [{ addCounter: 1, to: 'self' }, { grantKeyword: 'indestructible', to: 'self' }] },
    { on: 'dealtDamage', firstEachTurn: true, text: 'Whenever Hercules is dealt damage for the first time each turn, put that many +1/+1 counters on him.', do: [{ addCounter: { n: count('eventN') }, to: 'self' }] },
  ] }),
  'Shang-Chi and the Ten Rings': full({ triggers: [
    { on: 'youDraw', text: 'Whenever you draw a card, put a +1/+1 counter on Shang-Chi.', do: [{ addCounter: 1, to: 'self' }] },
    { on: 'countersPut', kind: '+1/+1', reaches: 10, text: 'When the tenth +1/+1 counter is put on Shang-Chi, you draw five cards and gain 5 life.', do: [{ draw: 5 }, { gainLife: 5 }] },
  ] }),
  'Kraven the Hunter': full({ triggers: [{ on: 'dies', who: 'creature.notYou.greatestPower', text: 'Whenever a creature an opponent controls with the greatest power among creatures that player controls dies, draw a card and put a +1/+1 counter on Kraven the Hunter.', do: [{ draw: 1 }, { addCounter: 1, to: 'self' }] }] }),

  // ---- attacking and combat
  'Ant-Man, Elusive Avenger': full({ static: [{ greaterCantBlockSelf: true }], triggers: [{ on: 'combatDamagePlayer', text: 'Whenever Ant-Man deals combat damage to a player, create that many Treasure tokens.', do: [{ createToken: { kind: 'Treasure', n: count('eventN') } }] }] }),
  'Araña, Heart of the Spider': full({ triggers: [
    { on: 'youAttack', target: 'creature.attacking', text: 'Whenever you attack, put a +1/+1 counter on target attacking creature.', do: [{ addCounter: 1 }] },
    { on: 'combatDamagePlayer', who: 'creature.you.modified', orSelf: 'fits', text: 'Whenever a modified creature you control deals combat damage to a player, exile the top card of your library. You may play that card this turn.', do: [{ impulse: 1 }] },
  ] }),
  'Iron Man, Armored Avenger': full({ triggers: [
    { on: 'youDraw', target: 'creature', text: 'Whenever you draw a card, put a +1/+1 counter on target creature.', do: [{ addCounter: 1 }] },
    { on: 'attacks', text: 'Whenever Iron Man attacks, other attacking modified creatures gain flying until end of turn.', do: [{ grantKeyword: 'flying', to: 'all:creature.attacking.modified.other' }] },
  ] }),
  'War Machine, Avenging Arsenal': full({ triggers: [{ on: 'attacks', text: 'Whenever War Machine attacks, attacking modified creatures you control gain double strike until end of turn.', do: [{ grantKeyword: 'double strike', to: 'all:creature.you.attacking.modified' }] }] }),
  'She-Hulk, Wallbreaker': full({ static: [{ grant: ['trample'], filter: 'creature.you.other.Hero' }], triggers: [{ on: 'becomesBlocked', who: 'creature.you.Hero', orSelf: 'fits', text: 'Whenever a Hero you control becomes blocked, put a +1/+1 counter on that Hero for each creature blocking it.', do: [{ addCounter: { n: count('eventObjectBlockers') }, to: 'eventObject' }] }] }),
  'Love on the Battlefield': full({ triggers: [{ on: 'youAttack', exactly: 2, text: 'Whenever you attack with exactly two creatures, those creatures gain first strike until end of turn, then draw a card. Whenever either of those creatures deals combat damage to a player this combat, put a +1/+1 counter on it.', do: [{ attackersGain: 'first strike' }, { growOnHitThisCombat: true }, { draw: 1 }] }] }),
  'Hawkeye, Avenging Archer': full({ activated: [{ cost: '{T}', target: 'any', text: '{T}: Hawkeye deals 1 damage to any target.', do: [{ damage: 1 }] }],
    triggers: [{ on: 'damagedBySelfDies', opponents: true, text: 'Whenever a creature an opponent controls dies, if Hawkeye dealt damage to it this turn, draw a card.', do: [{ draw: 1 }] }] }),
  'Jocasta, Automaton Avenger': full({ triggers: [
    { on: 'combatDamagePlayer', who: 'permanent.you.commander', orSelf: 'commander', text: 'Whenever your commander deals combat damage to a player, put a +1/+1 counter on Jocasta.', do: [{ addCounter: 1, to: 'self' }] },
    { on: 'youAttack', fromGraveyard: true, if: { commanderAttacks: true }, text: 'Whenever you attack with your commander, if this card is in your graveyard, you may return it to the battlefield tapped and attacking.', do: [{ mayDo: 'return Jocasta to the battlefield tapped and attacking', mark: 'may' }, { selfJoinsAttack: true, ifMarked: 'may' }] },
  ] }),
  'Spider-Man Noir': full({ triggers: [{ on: 'creatureYouControlAttacks', if: { attackedAlone: true }, text: 'Whenever a creature you control attacks alone, put a +1/+1 counter on it. Then surveil X, where X is the number of counters on it.', do: [{ addCounter: 1, to: 'eventObject' }, { surveil: count('eventObjectCounters') }] }] }),
  'Captain America, Living Legend': full({ triggers: [{ on: 'becomesTapped', who: 'creature.you', orSelf: true, if: [{ yourTurn: true }, { eventCount: 1 }], text: 'Whenever a creature you control becomes tapped during your turn, if it’s the first time that creature has become tapped this turn, untap it.', do: [{ tap: false, to: 'eventObject' }] }] }),
  "Thor, Asgard's Avenger": full({ static: [{ sourcePlus: 1 }] }),
  'Photon, Mighty Marvel': full({ triggers: [{ on: 'combatDamagePlayer', text: 'Whenever Photon deals combat damage to a player, add that much mana of any one color. Until end of turn, you don’t lose this mana as steps and phases end.', do: [{ addAnyKept: count('eventN') }] }] }),

  // ---- from the graveyard, hand or battlefield
  'Winter Soldier, Reborn Avenger': full({ triggers: [{ on: 'attacks', target: 'card.creature.yourGraveyard.mvLeSourcePower', text: 'Whenever Winter Soldier attacks, return target creature card with mana value less than or equal to Winter Soldier’s power from your graveyard to the battlefield. If a Hero enters this way, it enters with an additional +1/+1 counter on it.', do: [{ reanimate: { counterIf: { filter: 'creature.Hero', n: 1 } } }] }] }),
  'Heroic Return': full({ costLessIf: { n: 2, if: { underAttack: true } }, spell: [{ target: 'card.creature.yourGraveyard', text: 'Return target creature card from your graveyard to the battlefield. If a Hero enters this way, it enters with two additional +1/+1 counters on it.', do: [{ reanimate: { counterIf: { filter: 'creature.Hero', n: 2 } } }] }] }),
  'Avengers Quinjet': full({ triggers: ['etb', 'attacks'].map((on) => ({ on, text: 'Whenever this Vehicle enters or attacks, choose one —', modes: [
    { text: 'You may put a Hero creature card from your hand onto the battlefield.', do: [{ putFromHand: { cards: { allTypes: ['Hero', 'Creature'] } } }] },
    { text: 'Return target Hero creature card from your graveyard to your hand.', target: 'card.creature.Hero.yourGraveyard', do: [{ toHand: true }] },
  ] })) }),
  'Rescue, Pepper Potts': full({ triggers: [{ on: 'etb', target: 'artifact|creature.you.other', upTo: 1, text: 'When Rescue enters, return up to one other target artifact or creature you control to its owner’s hand. If it was an artifact, put a +1/+1 counter on Rescue.',
    do: [{ markIf: { targetIs: 'artifact' } }, { toHand: true, to: 'target' }, { addCounter: 1, to: 'self', ifMarked: 'instead' }] }] }),

  // ---- spells
  Avenge: full({ costLessIf: { n: 2, if: { attackedLastTurn: true } }, spell: [{ text: 'Destroy all creatures. You gain 1 life for each creature destroyed this way.', do: [{ destroyAll: { filter: 'creature', gainEach: 1 } }] }] }),
  'Dismantling Wave': full({ spell: [{ target: 'artifact|enchantment.notYou', upTo: 7, onePerController: true, text: 'For each opponent, destroy up to one target artifact or enchantment that player controls.', do: [{ destroy: true }] }],
    cycled: { text: 'When you cycle this card, destroy all artifacts and enchantments.', do: [{ destroyAll: { filter: 'artifact|enchantment' } }] } }),
  'West Coast Expansion': full({ spell: [{ text: 'Draw X cards.', do: [{ draw: count('X') }] },
    { if: { xAtLeast: 5 }, text: 'If X is 5 or more, you may cast a Hero spell from your hand without paying its mana cost.', do: [{ castFromHandFree: { kinds: ['Hero'], prompt: 'cast a Hero spell from your hand without paying its mana cost?' } }] }] }),

  // ---- casting
  'Captain Mar-Vell, Space-Born': full({ static: [{ flashFor: '[A-Z][a-z]+', if: { opponentCast: true } }] }),
  'Quicksilver, Speedster': full({ static: [{ flashFor: '[A-Z][a-z]+', if: { ability: { selfIs: 'tapped' } } }] }),
  'Folk Hero': full({ static: [{ filter: 'creature.commander.youOwn', grantTriggers: [{ on: 'youCastSpell', spell: 'spell.sharesTypeWithSource', oncePerTurn: true, text: 'Whenever you cast a spell that shares a creature type with this creature, draw a card. This ability triggers only once each turn.', do: [{ draw: 1 }] }] }] }),
  'Speed, Young Avenger': full({ triggers: [{ on: 'youCastNoncreature', text: 'Whenever you cast a noncreature spell, you may pay {1}. When you do, target creature with haste can’t be blocked this turn except by creatures with haste.',
    do: [{ mayPay: '{1}', mark: 'paid' }, { reflex: { target: 'creature.haste', text: 'Target creature with haste can’t be blocked this turn except by creatures with haste.', do: [{ hasteBlockersOnly: true }] }, ifMarked: 'paid' }] }] }),
  'Vision, Synthezoid Avenger': full({ triggers: [{ on: 'anyoneCastSpell', spell: 'spell', if: { notEventPlayersTurn: true }, text: 'Whenever a player casts a spell, if it isn’t that player’s turn, choose one —', modes: [
    { text: 'Put a +1/+1 counter on Vision.', do: [{ addCounter: 1, to: 'self' }] },
    { text: 'Vision phases out.', do: [{ phaseOut: true, to: 'self' }] },
  ] }] }),
  // its first mana ability: mana.js
  'Relic of Legends': full({ activated: [{ cost: '', tapCost: { filter: 'creature.you.untapped.Legendary', n: 1 }, text: 'Tap an untapped legendary creature you control: Add one mana of any color.', do: [{ addManaCombo: { n: 1 } }] }] }),
  'Spider-Woman, Stunning Savior': full({ static: [{ opponentsEnterTapped: 'artifact|creature' }] }),
  "Sarkhan's Whelp": full({ triggers: [{ on: 'youActivateLoyalty', of: 'planeswalker.Sarkhan', target: 'any', text: 'Whenever you activate an ability of a Sarkhan planeswalker, this creature deals 1 damage to any target.', do: [{ damage: 1 }] }] }),
};
