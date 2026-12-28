// The most-played Commander cards the drafter doesn't read (28 Dec 2026), by hand. Same format as scripts.js, merged into
// SCRIPTS; what they need beyond the usual effects is in game/effects-staples.js. Tested in test/staples.test.js.
const each = (forEach, times = 1) => ({ forEach, times });
const LEGEND = each('creature.you.Legendary');
// "Channel — {cost}, Discard this card: … This ability costs {1} less to activate for each legendary creature you control."
const channel = (cost, text, part) => ({ status: 'full', activated: [{ cost: `${cost}, discard`, from: 'hand', less: LEGEND, text: `Channel — ${cost}, Discard this card: ${text}`, ...part }] });
const token = (name, pt, colors, more = {}) => ({ createToken: { name, pt, colors, types: `Token Creature — ${name}`, keywords: [], text: '', ...more } });

export const STAPLE_SCRIPTS = {
  // ---- "unless that player pays"
  'Rhystic Study': { status: 'full', triggers: [{ on: 'opponentCasts', text: 'Whenever an opponent casts a spell, you may draw a card unless that player pays {1}.', do: [{ drawUnlessPaid: 1 }] }] },
  'Mystic Remora': { status: 'full', triggers: [{ on: 'opponentCastsNoncreature', text: 'Whenever an opponent casts a noncreature spell, you may draw a card unless that player pays {4}.', do: [{ drawUnlessPaid: 4 }] }] },
  'Smothering Tithe': { status: 'full', triggers: [{ on: 'opponentDraws', text: 'Whenever an opponent draws a card, that player may pay {2}. If they don’t, you create a Treasure token.', do: [{ treasureUnlessPaid: 2 }] }] },

  // ---- lands
  'Boseiju, Who Endures': channel('{1}{G}', 'Destroy target artifact, enchantment, or nonbasic land an opponent controls. That player may search their library for a land card with a basic land type, put it onto the battlefield, then shuffle.',
    { target: 'artifact|enchantment|land.notYou.nonBasic', do: [{ destroy: true }, { search: { type: 'Land', anyOf: ['Plains', 'Island', 'Swamp', 'Mountain', 'Forest'], to: 'battlefield', who: 'targetController' } }] }),
  'Otawara, Soaring City': channel('{3}{U}', 'Return target artifact, creature, enchantment, or planeswalker to its owner’s hand.', { target: 'artifact|creature|enchantment|planeswalker', do: [{ toHand: true }] }),
  'Takenuma, Abandoned Mire': channel('{3}{B}', 'Mill three cards, then return a creature or planeswalker card from your graveyard to your hand.', { do: [{ mill: 3 }, { fromGraveyard: { cards: { types: ['Creature', 'Planeswalker'] }, to: 'hand', n: 1 } }] }),
  'Eiganjo, Seat of the Empire': channel('{2}{W}', 'It deals 4 damage to target attacking or blocking creature.', { target: 'creature.attackingOrBlocking', do: [{ damage: 4 }] }),
  'Sokenzan, Crucible of Defiance': channel('{3}{R}', 'Create two 1/1 colorless Spirit creature tokens. They gain haste until end of turn.', { do: [token('Spirit', [1, 1], [], { n: 2 }), { madeGain: 'haste' }] }),
  'City of Brass': { status: 'full', triggers: [{ on: 'becomesTapped', text: 'Whenever this land becomes tapped, it deals 1 damage to you.', do: [{ damage: 1, to: 'you' }] }] },
  'Cabal Coffers': { status: 'full', activated: [{ cost: '{2}, {T}', text: '{2}, {T}: Add {B} for each Swamp you control.', do: [{ addManaEach: { color: 'B', n: each('land.you.Swamp') } }] }] },
  'Nykthos, Shrine to Nyx': { status: 'full', activated: [{ cost: '{2}, {T}', text: '{2}, {T}: Choose a color. Add an amount of mana of that color equal to your devotion to that color.', do: [{ addManaDevotion: true }] }] },

  // ---- counterspells
  'Mana Drain': { status: 'full', spell: [{ target: 'spell', text: 'Counter target spell. At the beginning of your next main phase, add an amount of {C} equal to that spell’s mana value.', do: [{ manaDrain: true }] }] },
  'Force of Negation': { status: 'full', exileInstead: { n: 1, color: 'U', label: 'a blue card', notYourTurn: true }, spell: [{ target: 'spell.noncreature', text: 'Counter target noncreature spell. If that spell is countered this way, exile it instead of putting it into its owner’s graveyard.', do: [{ counter: 'target', exile: true }] }] },
  'Deflecting Swat': { status: 'full', spell: [{ target: 'spell.orAbility', text: 'You may choose new targets for target spell or ability.', do: [{ newTargets: true }] }] },
  Redirect: { status: 'full', spell: [{ target: 'spell', text: 'You may choose new targets for target spell.', do: [{ newTargets: true }] }] },

  // ---- sorceries and creatures
  "Jeska's Will": { status: 'full', commanderBoth: true, modes: [
    { target: 'player.opponent', text: 'Add {R} for each card in target opponent’s hand.', do: [{ addManaEach: { color: 'R', n: each('ability:targetHand') } }] },
    { text: 'Exile the top three cards of your library. You may play them this turn.', do: [{ impulse: 3 }] }] },
  Exsanguinate: { status: 'full', spell: [{ text: 'Each opponent loses X life. You gain life equal to the life lost this way.', do: [{ drainOpponents: { count: 'X' } }] }] },
  Gamble: { status: 'full', spell: [{ text: 'Search your library for a card, put that card into your hand, discard a card at random, then shuffle.', do: [{ search: { type: '', to: 'hand' } }, { discardRandom: 1 }] }] },
  'Inspiring Call': { status: 'full', spell: [{ text: 'Draw a card for each creature you control with a +1/+1 counter on it. Those creatures gain indestructible until end of turn.', do: [{ draw: each('creature.you.withPlusCounter') }, { grantKeyword: 'indestructible', to: 'all:creature.you.withPlusCounter' }] }] },
  'Craterhoof Behemoth': { status: 'full', triggers: [{ on: 'etb', text: 'When this creature enters, creatures you control gain trample and get +X/+X until end of turn, where X is the number of creatures you control.', do: [{ grantKeyword: 'trample', to: 'all:creature.you' }, { pump: [each('creature.you'), each('creature.you')], to: 'all:creature.you' }] }] },
  'Orcish Bowmasters': { status: 'full', triggers: [
    { on: 'etb', target: 'any', text: 'When this creature enters, it deals 1 damage to any target. Then amass Orcs 1.', do: [{ damage: 1 }, { amass: { type: 'Orc', n: 1 } }] },
    { on: 'opponentDrawsExtra', target: 'any', text: 'Whenever an opponent draws a card except the first one they draw in each of their draw steps, this creature deals 1 damage to any target. Then amass Orcs 1.', do: [{ damage: 1 }, { amass: { type: 'Orc', n: 1 } }] }] },
  'Black Market Connections': { status: 'full', triggers: [{ on: 'yourPrecombatMain', choose: 3, text: 'At the beginning of your first main phase, choose one or more', modes: [
    { text: 'Sell Contraband: create a Treasure token. You lose 1 life.', do: [{ createToken: { kind: 'Treasure', n: 1 } }, { loseLife: 1, to: 'you' }] },
    { text: 'Buy Information: draw a card. You lose 2 life.', do: [{ draw: 1 }, { loseLife: 2, to: 'you' }] },
    { text: 'Hire a Mercenary: create a 3/2 colorless Shapeshifter creature token with changeling. You lose 3 life.', do: [token('Shapeshifter', [3, 2], [], { keywords: ['changeling'], text: 'Changeling' }), { loseLife: 3, to: 'you' }] }] }] },
  'Grand Abolisher': { status: 'full', static: [{ opponentsNoCastYourTurn: true }, ...['artifact', 'creature', 'enchantment'].map((t) => ({ grant: ['noActivate'], filter: `${t}.notYou`, if: { yourTurn: true } }))] },
  'Demolition Field': { status: 'full', activated: [{ cost: '{2}, {T}, sacrifice', target: 'land.notYou.nonBasic', text: '{2}, {T}, Sacrifice this land: Destroy target nonbasic land an opponent controls. That land’s controller may search their library for a basic land card, put it onto the battlefield, then shuffle. You may search your library for a basic land card, put it onto the battlefield, then shuffle.', do: [{ destroy: true }, { search: { type: 'Basic Land', to: 'battlefield', who: 'targetController' } }, { search: { type: 'Basic Land', to: 'battlefield' } }] }] },
  'Rise of the Dark Realms': { status: 'full', spell: [{ text: 'Put all creature cards from all graveyards onto the battlefield under your control.', do: [{ reanimateAll: { filter: 'Creature', whose: 'all' } }] }] },
  'Hullbreaker Horror': { status: 'full', uncounterable: true, triggers: [{ on: 'youCast', chooseUpTo: 1, text: 'Whenever you cast a spell, choose up to one', modes: [
    { target: 'spell.notYou', text: 'Return target spell you don’t control to its owner’s hand.', do: [{ toHand: true }] },
    { target: 'permanent.nonland', text: 'Return target nonland permanent to its owner’s hand.', do: [{ toHand: true }] }] }] },
  'Untimely Malfunction': { status: 'full', modes: [
    { target: 'artifact', text: 'Destroy target artifact', do: [{ destroy: true }] },
    { target: 'spell.orAbility.oneTarget', text: 'Change the target of target spell or ability with a single target', do: [{ newTargets: true }] },
    { target: 'creature', upTo: 2, text: 'One or two target creatures can’t block this turn', do: [{ grantKeyword: 'cantBlock' }] }] },
  'Bolt Bend': { status: 'full', costLessIf: { n: 3, if: { control: 'creature.you.power4' } }, spell: [{ target: 'spell.orAbility.oneTarget', text: 'Change the target of target spell or ability with a single target.', do: [{ newTargets: true }] }] },
  Panharmonicon: { status: 'full', triggersAgain: 'entered' },
  'The One Ring': { status: 'full', triggers: [
    { on: 'etb', if: { ability: { wasCast: true } }, text: 'When The One Ring enters, if you cast it, you gain protection from everything until your next turn.', do: [{ protectedFromEverything: true }] },
    { on: 'yourUpkeep', text: 'At the beginning of your upkeep, you lose 1 life for each burden counter on The One Ring.', do: [{ loseLife: each('selfCounters:burden'), to: 'you' }] }],
  activated: [{ cost: '{T}', text: '{T}: Put a burden counter on The One Ring, then draw a card for each burden counter on The One Ring.', do: [{ addCounter: { n: 1, kind: 'burden' }, to: 'self' }, { draw: each('selfCounters:burden') }] }] },
};
