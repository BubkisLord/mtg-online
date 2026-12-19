// Planeswalkers scripted by Duet (see HANDOFF-planeswalkers.md for who does which). scripts-pw.js has the
// first batches and the shared helpers' shape. Every loyalty ability is { loyalty, speed: 'sorcery', text, …part }.

const L = (loyalty, text, part) => ({ cost: '', loyalty, speed: 'sorcery', text, ...part });
const X = (text, part) => ({ cost: '', loyalty: 0, loyaltyX: true, speed: 'sorcery', text, ...part }); // "−X"
const token = (name, pt, colors, types, keywords = [], extra = {}) => ({ name, pt, colors, types: `Token ${types}`, keywords, text: keywords.map((k) => k[0].toUpperCase() + k.slice(1)).join(', '), ...extra });
const emblem = (text, part) => ({ emblem: { text, ...part } });
// Note tokens (Saheeli, Poet's Muse and Huatli, Inventor's Inspiration): leaving gives the other one two loyalty
const NOTE = (colors, who = 'Huatli') => ({ name: 'Note', pt: null, colors, types: 'Token Artifact — Note', keywords: [], text: `When this token leaves the battlefield, put two loyalty counters on a ${who} planeswalker you control.`, script: { triggers: [{ on: 'leaves', text: `When this token leaves the battlefield, put two loyalty counters on a ${who} planeswalker you control.`, do: [{ loyaltyOnOne: { filter: `planeswalker.you.${who}`, n: 2 } }] }] } });

export const PW_SCRIPTS_DUET = {
  'Gideon, Ally of Zendikar': { status: 'full', activated: [
    L(1, '+1: Until end of turn, Gideon becomes a 5/5 Human Soldier Ally creature with indestructible that’s still a planeswalker. Prevent all damage that would be dealt to him this turn.', { do: [{ animate: { pt: [5, 5], types: ['Human', 'Soldier', 'Ally'], keywords: ['indestructible'] }, to: 'self' }, { shieldSelf: true }] }),
    L(0, '0: Create a 2/2 white Knight Ally creature token.', { do: [{ createToken: token('Knight Ally', [2, 2], ['W'], 'Creature — Knight Ally') }] }),
    L(-4, '−4: You get an emblem with "Creatures you control get +1/+1."', { do: [emblem('Creatures you control get +1/+1.', { static: [{ anthem: [1, 1], filter: 'creature.you' }] })] }),
  ] },

  'Vivien Reid': { status: 'full', activated: [
    L(1, '+1: Look at the top four cards of your library. You may reveal a creature or land card from among them and put it into your hand. Put the rest on the bottom of your library in a random order.', { do: [{ dig: { n: 4, kinds: [['Creature'], ['Land']], to: 'hand', rest: 'bottom' } }] }),
    L(-3, '−3: Destroy target artifact, enchantment, or creature with flying.', { target: 'artifact or enchantment or creature.flying', do: [{ destroy: true }] }),
    L(-8, '−8: You get an emblem with "Creatures you control get +2/+2 and have vigilance, trample, and indestructible."', { do: [emblem('Creatures you control get +2/+2 and have vigilance, trample, and indestructible.', { static: [{ anthem: [2, 2], filter: 'creature.you' }, { grant: ['vigilance', 'trample', 'indestructible'], filter: 'creature.you' }] })] }),
  ] },

  'Liliana of the Veil': { status: 'full', activated: [
    L(1, '+1: Each player discards a card.', { do: [{ discard: 1, to: 'eachPlayer' }] }),
    L(-2, '−2: Target player sacrifices a creature.', { target: 'player', do: [{ sacrificeEach: { filter: 'creature', n: 1, label: 'creature' }, to: 'target' }] }),
    L(-6, '−6: Separate all permanents target player controls into two piles. That player sacrifices all permanents in the pile of their choice.', { target: 'player', do: [{ sacrificePile: true, to: 'target' }] }),
  ] },

  'Sorin, Lord of Innistrad': { status: 'full', activated: [
    L(1, '+1: Create a 1/1 black Vampire creature token with lifelink.', { do: [{ createToken: token('Vampire', [1, 1], ['B'], 'Creature — Vampire', ['lifelink']) }] }),
    L(-2, '−2: You get an emblem with "Creatures you control get +1/+0."', { do: [emblem('Creatures you control get +1/+0.', { static: [{ anthem: [1, 0], filter: 'creature.you' }] })] }),
    L(-6, '−6: Destroy up to three target creatures and/or other planeswalkers. Return each card put into a graveyard this way to the battlefield under your control.', { target: 'creature|planeswalker.other', upTo: 3, do: [{ destroyAndTake: true }] }),
  ] },

  'Ajani Unyielding': { status: 'full', activated: [
    L(2, '+2: Reveal the top three cards of your library. Put all nonland permanent cards revealed this way into your hand and the rest on the bottom of your library in any order.', { do: [{ revealSplit: { n: 3, kinds: ['Permanent'], non: ['Land'], hit: 'hand', miss: 'bottom' } }] }),
    L(-2, '−2: Exile target creature. Its controller gains life equal to its power.', { target: 'creature', do: [{ gainLife: { amount: 'targetPower', who: 'targetController' } }, { exile: true }] }),
    L(-9, '−9: Put five +1/+1 counters on each creature you control and five loyalty counters on each other planeswalker you control.', { do: [{ addCounter: 5, to: 'all:creature.you' }, { addCounter: { n: 5, kind: 'loyalty' }, to: 'all:planeswalker.you.other' }] }),
  ] },

  // ---- batch 2 (picked up from Duet): the most used after batch 1
  'Ajani, Strength of the Pride': { status: 'full', activated: [
    L(1, '+1: You gain life equal to the number of creatures you control plus the number of planeswalkers you control.', { do: [{ gainLife: { forEach: 'creature|planeswalker.you', times: 1 } }] }),
    L(-2, '−2: Create a 2/2 white Cat Soldier creature token named Ajani’s Pridemate with “Whenever you gain life, put a +1/+1 counter on this token.”', { do: [{ createToken: token('Ajani’s Pridemate', [2, 2], ['W'], 'Creature — Cat Soldier', [], { text: 'Whenever you gain life, put a +1/+1 counter on this token.', script: { triggers: [{ on: 'youGainLife', text: 'Whenever you gain life, put a +1/+1 counter on this token.', do: [{ addCounter: 1, to: 'self' }] }] } }) }] }),
    L(0, '0: If you have at least 15 life more than your starting life total, exile Ajani and each artifact and creature your opponents control.', { do: [{ ajaniPride: true }] }),
  ] },
  'Tibalt, Rakish Instigator': { status: 'full', static: [{ opponentsCantGainLife: true }], activated: [
    L(-2, '−2: Create a 1/1 red Devil creature token with “When this token dies, it deals 1 damage to any target.”', { do: [{ createToken: token('Devil', [1, 1], ['R'], 'Creature — Devil', [], { text: 'When this token dies, it deals 1 damage to any target.', script: { triggers: [{ on: 'dies', target: 'any', text: 'When this token dies, it deals 1 damage to any target.', do: [{ damage: 1 }] }] } }) }] }),
  ] },
  'Chandra, Heart of Fire': { status: 'full', activated: [
    L(1, '+1: Discard your hand, then exile the top three cards of your library. Until end of turn, you may play cards exiled this way.', { do: [{ discard: 'hand' }, { impulse: 3 }] }),
    L(1, '+1: Chandra deals 2 damage to any target.', { target: 'any', do: [{ damage: 2 }] }),
    L(-9, '−9: Search your graveyard and library for any number of red instant and/or sorcery cards, exile them, then shuffle. You may cast them this turn. Add six {R}.', { do: [{ chandraNine: true }] }),
  ] },
  'Ral Zarek': { status: 'full', activated: [
    L(1, '+1: Tap target permanent, then untap another target permanent.', { target: 'permanent', target2: 'permanent', do: [{ tap: true, to: 'target1' }, { tap: false, to: 'target2' }] }),
    L(-2, '−2: Ral Zarek deals 3 damage to any target.', { target: 'any', do: [{ damage: 3 }] }),
    L(-7, '−7: Flip five coins. Take an extra turn after this one for each coin that comes up heads.', { do: [{ coinExtraTurns: 5 }] }),
  ] },
  'Jace, the Mind Sculptor': { status: 'full', activated: [
    L(2, '+2: Look at the top card of target player’s library. You may put that card on the bottom of that player’s library.', { target: 'player', do: [{ lookTopMayBottom: true }] }),
    L(0, '0: Draw three cards, then put two cards from your hand on top of your library in any order.', { do: [{ draw: 3 }, { putBack: 2 }] }),
    L(-1, '−1: Return target creature to its owner’s hand.', { target: 'creature', do: [{ toHand: true }] }),
    L(-12, '−12: Exile all cards from target player’s library, then that player shuffles their hand into their library.', { target: 'player', do: [{ exileLibraryShuffleHand: true }] }),
  ] },
  'The Royal Scions': { status: 'full', activated: [
    L(1, '+1: Draw a card, then discard a card.', { do: [{ draw: 1 }, { discard: 1 }] }),
    L(1, '+1: Target creature gets +2/+0 and gains first strike and trample until end of turn.', { target: 'creature', do: [{ pump: [2, 0] }, { grantKeyword: 'first strike' }, { grantKeyword: 'trample' }] }),
    L(-8, '−8: Draw four cards. When you do, The Royal Scions deals damage to any target equal to the number of cards in your hand.', { target: 'any', do: [{ draw: 4, to: 'you' }, { damage: { forEach: 'hand', times: 1 } }] }),
  ] },
  'Angrath, the Flame-Chained': { status: 'full', activated: [
    L(1, '+1: Each opponent discards a card and loses 2 life.', { do: [{ discard: 1, to: 'eachOpponent' }, { loseLife: 2, to: 'eachOpponent' }] }),
    L(-3, '−3: Gain control of target creature until end of turn. Untap it. It gains haste until end of turn. Sacrifice it at the beginning of the next end step if it has mana value 3 or less.', { target: 'creature', do: [{ borrowAndMaybeSac: 3 }] }),
    L(-8, '−8: Each opponent loses life equal to the number of cards in their graveyard.', { do: [{ loseLifePerGraveyard: true }] }),
  ] },
  'Sorin, Grim Nemesis': { status: 'full', activated: [
    L(1, '+1: Reveal the top card of your library and put that card into your hand. Each opponent loses life equal to its mana value.', { do: [{ revealTopDrain: true }] }),
    X('−X: Sorin deals X damage to target creature or planeswalker and you gain X life.', { target: 'creature|planeswalker', do: [{ damage: { forEach: 'X', times: 1 } }, { gainLife: { forEach: 'X', times: 1 } }] }),
    L(-9, '−9: Create a number of 1/1 black Vampire Knight creature tokens with lifelink equal to the highest life total among all players.', { do: [{ tokensHighestLife: token('Vampire Knight', [1, 1], ['B'], 'Creature — Vampire Knight', ['lifelink']) }] }),
  ] },
  'Jace, the Living Guildpact': { status: 'full', activated: [
    L(1, '+1: Look at the top two cards of your library. Put one of them into your graveyard.', { do: [{ topTwoOneToYard: true }] }),
    L(-3, '−3: Return another target nonland permanent to its owner’s hand.', { target: 'permanent.nonland.other', do: [{ toHand: true }] }),
    L(-8, '−8: Each player shuffles their hand and graveyard into their library. You draw seven cards.', { do: [{ everyoneReshuffles: 7 }] }),
  ] },

  // ---- the Arlinns (Duet's list; daybound / transform)
  'Arlinn Kord': { status: 'full', activated: [
    L(1, '+1: Until end of turn, up to one target creature gets +2/+2 and gains vigilance and haste.', { target: 'creature', upTo: 1, do: [{ pump: [2, 2] }, { grantKeyword: 'vigilance' }, { grantKeyword: 'haste' }] }),
    L(0, '0: Create a 2/2 green Wolf creature token. Transform Arlinn Kord.', { do: [{ createToken: token('Wolf', [2, 2], ['G'], 'Creature — Wolf') }, { transformSelf: true }] }),
  ] },
  'Arlinn, Embraced by the Moon': { status: 'full', activated: [
    L(1, '+1: Creatures you control get +1/+1 and gain trample until end of turn.', { do: [{ pump: [1, 1], to: 'all:creature.you' }, { grantKeyword: 'trample', to: 'all:creature.you' }] }),
    L(-1, '−1: Arlinn deals 3 damage to any target. Transform Arlinn.', { target: 'any', do: [{ damage: 3 }, { transformSelf: true }] }),
    L(-6, '−6: You get an emblem with “Creatures you control have haste and ‘{T}: This creature deals damage equal to its power to any target.’”', { do: [emblem('Creatures you control have haste and “{T}: This creature deals damage equal to its power to any target.”', { static: [{ grant: 'haste', filter: 'creature.you' }, { grantActivated: { cost: '{T}', text: '{T}: This creature deals damage equal to its power to any target.', target: 'any', do: [{ damage: { forEach: 'selfPower', times: 1 } }] }, filter: 'creature.you' }] })] }),
  ] },
  "Arlinn, the Pack's Hope": { status: 'full', activated: [
    L(1, '+1: Until your next turn, you may cast creature spells as though they had flash, and each creature you control enters with an additional +1/+1 counter on it.', { do: [emblem('Until your next turn, you may cast creature spells as though they had flash, and each creature you control enters with an additional +1/+1 counter on it.', { untilYourTurn: true, static: [{ flashFor: 'Creature' }, { entersWith: { '+1/+1': 1 }, filter: 'creature' }] })] }),
    L(-3, '−3: Create two 2/2 green Wolf creature tokens.', { do: [{ createToken: { ...token('Wolf', [2, 2], ['G'], 'Creature — Wolf'), n: 2 } }] }),
  ] },
  "Arlinn, the Moon's Fury": { status: 'full', activated: [
    L(2, '+2: Add {R}{G}.', { do: [{ addMana: '{R}{G}' }] }),
    L(0, '0: Until end of turn, Arlinn becomes a 5/5 Werewolf creature with trample, indestructible, and haste.', { do: [{ animate: { pt: [5, 5], types: ['Werewolf'], keywords: ['trample', 'indestructible', 'haste'] }, to: 'self' }] }),
  ] },

  // ——— Duet batch 3 ———
  'Gideon, Champion of Justice': { status: 'full', activated: [
    L(1, '+1: Put a loyalty counter on Gideon for each creature target opponent controls.', { target: 'opponent', do: [{ loyaltyForEach: { filter: 'creature', ofTarget: true } }] }),
    L(0, '0: Until end of turn, Gideon becomes a Human Soldier creature with power and toughness each equal to the number of loyalty counters on him and gains indestructible. He’s still a planeswalker. Prevent all damage that would be dealt to him this turn.', { do: [{ animateLoyalty: { types: ['Human', 'Soldier'], keywords: ['indestructible'] } }, { shieldSelf: true }] }),
    L(-15, '−15: Exile all other permanents.', { do: [{ exileAll: { filter: 'permanent.other' } }] }),
  ] },

  'Kaya, Bane of the Dead': { status: 'full', static: [{ ignoreHexproof: true }], activated: [
    L(-3, '−3: Exile target creature.', { target: 'creature', do: [{ exile: true }] }),
  ] },

  'Jace, Wielder of Mysteries': { status: 'full', static: [{ drawEmptyWins: true }], activated: [
    L(1, '+1: Target player mills two cards. Draw a card.', { target: 'player', do: [{ mill: 2, to: 'target' }, { draw: 1 }] }),
    L(-8, '−8: Draw seven cards. Then if your library has no cards in it, you win the game.', { do: [{ draw: 7 }, { winIfLibraryEmpty: true }] }),
  ] },

  'Nissa, Vital Force': { status: 'full', activated: [
    L(1, '+1: Untap target land you control. Until your next turn, it becomes a 5/5 Elemental creature with haste. It’s still a land.', { target: 'land.you', do: [{ tap: false }, { untilYourTurn: { animate: { pt: [5, 5], types: ['Elemental'], keywords: ['haste'] } } }] }),
    L(-3, '−3: Return target permanent card from your graveyard to your hand.', { target: 'card.permanentCard.yourGraveyard', do: [{ toHand: true }] }),
    L(-6, '−6: You get an emblem with "Whenever a land you control enters, you may draw a card."', { do: [emblem('Whenever a land you control enters, you may draw a card.', { triggers: [{ on: 'landYouControlEnters', may: true, text: 'You may draw a card.', do: [{ draw: 1 }] }] })] }),
  ] },

  'Huatli, Radiant Champion': { status: 'full', activated: [
    L(1, '+1: Put a loyalty counter on Huatli for each creature you control.', { do: [{ loyaltyForEach: 'creature.you' }] }),
    L(-1, '−1: Target creature gets +X/+X until end of turn, where X is the number of creatures you control.', { target: 'creature', do: [{ pump: [{ forEach: 'creature.you', times: 1 }, { forEach: 'creature.you', times: 1 }] }] }),
    L(-8, '−8: You get an emblem with "Whenever a creature you control enters, you may draw a card."', { do: [emblem('Whenever a creature you control enters, you may draw a card.', { triggers: [{ on: 'creatureEnters', filter: 'you', may: true, text: 'You may draw a card.', do: [{ draw: 1 }] }] })] }),
  ] },

  'Gideon Blackblade': { status: 'full', static: [{ animateSelf: { pt: [4, 4], types: ['Human', 'Soldier'], keywords: ['indestructible'] }, when: 'yourTurn' }, { preventDamageToSelf: 'yourTurn' }], activated: [
    L(1, '+1: Up to one other target creature you control gains your choice of vigilance, lifelink, or indestructible until end of turn.', { target: 'creature.you.other', upTo: 1, do: [{ oneOf: { prompt: 'it gains which?', options: ['vigilance', 'lifelink', 'indestructible'].map((k) => ({ label: k[0].toUpperCase() + k.slice(1), do: [{ grantKeyword: k }] })) } }] }),
    L(-6, '−6: Exile target nonland permanent.', { target: 'permanent.nonland', do: [{ exile: true }] }),
  ] },

  'Dack Fayden': { status: 'full', activated: [
    L(1, '+1: Target player draws two cards, then discards two cards.', { target: 'player', do: [{ draw: 2, to: 'target' }, { discard: 2, to: 'target' }] }),
    L(-2, '−2: Gain control of target artifact.', { target: 'artifact', do: [{ gainControl: true }] }),
    L(-6, '−6: You get an emblem with "Whenever you cast a spell that targets one or more permanents, gain control of those permanents."', { do: [emblem('Whenever you cast a spell that targets one or more permanents, gain control of those permanents.', { triggers: [{ on: 'youCast', text: 'Gain control of the permanents that spell targets.', do: [{ stealSpellTargets: true }] }] })] }),
  ] },

  'Chandra, the Firebrand': { status: 'full', activated: [
    L(1, '+1: Chandra deals 1 damage to any target.', { target: 'any', do: [{ damage: 1 }] }),
    L(-2, '−2: When you next cast an instant or sorcery spell this turn, copy that spell. You may choose new targets for the copy.', { do: [{ nextSpellCopy: true }] }),
    L(-6, '−6: Chandra deals 6 damage to each of up to six targets.', { target: 'any', upTo: 6, do: [{ damage: 6 }] }),
  ] },

  'Aminatou, the Fateshifter': { status: 'full', activated: [
    L(1, '+1: Draw a card, then put a card from your hand on top of your library.', { do: [{ draw: 1 }, { putBack: 1 }] }),
    L(-1, '−1: Exile another target permanent you own, then return it to the battlefield under your control.', { target: 'permanent.other.youOwn', do: [{ blink: true }] }),
    L(-6, '−6: Choose left or right. Each player gains control of all nonland permanents other than Aminatou controlled by the next player in the chosen direction.', { do: [{ oneOf: { prompt: 'left or right?', options: [{ label: 'Left (the next player in turn order)', do: [{ rotateControl: 'left' }] }, { label: 'Right', do: [{ rotateControl: 'right' }] }] } }] }),
  ] },

  // ---- Duet batch 4
  'Tamiyo, Field Researcher': { status: 'full', activated: [
    L(1, '+1: Choose up to two target creatures. Until your next turn, whenever either of those creatures deals combat damage, you draw a card.', { target: 'creature', upTo: 2, do: [{ watchCombatDamage: { do: [{ draw: 1 }] } }] }),
    L(-2, '−2: Tap up to two target nonland permanents. They don’t untap during their controller’s next untap step.', { target: 'permanent.nonland', upTo: 2, do: [{ tap: true }, { skipNextUntap: true }] }),
    L(-7, '−7: Draw three cards. You get an emblem with "You may cast spells from your hand without paying their mana costs."', { do: [{ draw: 3 }, emblem('You may cast spells from your hand without paying their mana costs.', { static: [{ castFromHandFree: true }] })] }),
  ] },

  'Jace, Cunning Castaway': { status: 'full', activated: [
    L(1, '+1: Whenever one or more creatures you control deal combat damage to a player this turn, draw a card, then discard a card.', { do: [{ emblemThisTurn: { text: 'Whenever one or more creatures you control deal combat damage to a player this turn, draw a card, then discard a card.', triggers: [{ on: 'creaturesYouControlHitPlayer', text: 'Draw a card, then discard a card.', do: [{ draw: 1 }, { discard: 1 }] }] } }] }),
    L(-2, '−2: Create a 2/2 blue Illusion creature token with "When this token becomes the target of a spell, sacrifice it."', { do: [{ createToken: token('Illusion', [2, 2], ['U'], 'Creature — Illusion', [], { text: 'When this token becomes the target of a spell, sacrifice it.', script: { triggers: [{ on: 'becomesTargetOfSpell', text: 'Sacrifice this token.', do: [{ sacrificeIt: true, to: 'self' }] }] } }) }] }),
    L(-5, '−5: Create two tokens that are copies of Jace, except they’re not legendary.', { do: [{ copySelfWalkers: 2 }] }),
  ] },

  'The Eternal Wanderer': { status: 'full', static: [{ oneAttacker: true }], activated: [
    L(1, '+1: Exile up to one target artifact or creature. Return that card to the battlefield under its owner’s control at the beginning of that player’s next end step.', { target: 'artifact or creature', upTo: 1, do: [{ exileUntilOwnersEnd: true }] }),
    L(0, '0: Create a 2/2 white Samurai creature token with double strike.', { do: [{ createToken: token('Samurai', [2, 2], ['W'], 'Creature — Samurai', ['double strike']) }] }),
    L(-4, '−4: For each player, choose a creature that player controls. Each player sacrifices all creatures they control not chosen this way.', { do: [{ keepOneEach: true }] }),
  ] },

  'Ajani Vengeant': { status: 'full', activated: [
    L(1, '+1: Target permanent doesn’t untap during its controller’s next untap step.', { target: 'permanent', do: [{ skipNextUntap: true }] }),
    L(-2, '−2: Ajani deals 3 damage to any target and you gain 3 life.', { target: 'any', do: [{ damage: 3 }, { gainLife: 3 }] }),
    L(-7, '−7: Destroy all lands target player controls.', { target: 'player', do: [{ destroyAllOfTarget: 'land' }] }),
  ] },

  'Dovin, Hand of Control': { status: 'full', static: [{ taxOpponentSpells: { n: 1, spells: 'Artifact|Instant|Sorcery' } }], activated: [
    L(-1, '−1: Until your next turn, prevent all damage that would be dealt to and dealt by target permanent an opponent controls.', { target: 'permanent.notYou', do: [{ pacifyBoth: true }] }),
  ] },

  // ---- Duet batch 5
  'Elspeth Resplendent': { status: 'full', activated: [
    L(1, '+1: Choose up to one target creature. Put a +1/+1 counter and a counter from among flying, first strike, lifelink, or vigilance on it.', { target: 'creature', upTo: 1, do: [{ addCounter: 1 }, { oneOf: { prompt: 'which counter goes on it too?', options: ['flying', 'first strike', 'lifelink', 'vigilance'].map((k) => ({ label: `A ${k} counter`, do: [{ addCounter: { n: 1, kind: k } }] })) } }] }),
    L(-3, '−3: Look at the top seven cards of your library. You may put a permanent card with mana value 3 or less from among them onto the battlefield with a shield counter on it. Put the rest on the bottom of your library in a random order.', { do: [{ dig: { n: 7, kinds: [['Permanent']], mvLe: 3, to: 'battlefield', counters: 1, counterKind: 'shield', rest: 'bottom' } }] }),
    L(-7, '−7: Create five 3/3 white Angel creature tokens with flying.', { do: [{ createToken: token('Angel', [3, 3], ['W'], 'Creature — Angel', ['flying'], { n: 5 }) }] }),
  ] },

  'Tibalt, the Fiend-Blooded': { status: 'full', activated: [
    L(1, '+1: Draw a card, then discard a card at random.', { do: [{ draw: 1 }, { discardRandom: 1 }] }),
    L(-4, '−4: Tibalt deals damage equal to the number of cards in target player’s hand to that player.', { target: 'player', do: [{ damageByHand: true }] }),
    L(-6, '−6: Gain control of all creatures until end of turn. Untap them. They gain haste until end of turn.', { do: [{ gainControl: 'eot', to: 'all:creature' }, { tap: false, to: 'all:creature.you' }, { grantKeyword: 'haste', to: 'all:creature.you' }] }),
  ] },

  'Basri Ket': { status: 'full', activated: [
    L(1, '+1: Put a +1/+1 counter on up to one target creature. It gains indestructible until end of turn.', { target: 'creature', upTo: 1, do: [{ addCounter: 1 }, { grantKeyword: 'indestructible' }] }),
    L(-2, '−2: Whenever one or more nontoken creatures attack this turn, create that many 1/1 white Soldier creature tokens that are tapped and attacking.', { do: [{ emblemThisTurn: { text: 'Whenever one or more nontoken creatures attack this turn, create that many 1/1 white Soldier creature tokens that are tapped and attacking.', triggers: [{ on: 'youAttack', text: 'Create a 1/1 white Soldier token tapped and attacking for each nontoken creature attacking.', do: [{ tokensPerAttacker: token('Soldier', [1, 1], ['W'], 'Creature — Soldier') }] }] } }] }),
    L(-6, '−6: You get an emblem with "At the beginning of combat on your turn, create a 1/1 white Soldier creature token, then put a +1/+1 counter on each creature you control."', { do: [emblem('At the beginning of combat on your turn, create a 1/1 white Soldier creature token, then put a +1/+1 counter on each creature you control.', { triggers: [{ on: 'yourCombat', text: 'Create a 1/1 white Soldier creature token, then put a +1/+1 counter on each creature you control.', do: [{ createToken: token('Soldier', [1, 1], ['W'], 'Creature — Soldier') }, { addCounter: 1, to: 'all:creature.you' }] }] })] }),
  ] },

  'Kiora, the Crashing Wave': { status: 'full', activated: [
    L(1, '+1: Until your next turn, prevent all damage that would be dealt to and dealt by target permanent an opponent controls.', { target: 'permanent.notYou', do: [{ pacifyBoth: true }] }),
    L(-1, '−1: Draw a card. You may play an additional land this turn.', { do: [{ draw: 1 }, { extraLand: 1 }] }),
    L(-5, '−5: You get an emblem with "At the beginning of your end step, create a 9/9 blue Kraken creature token."', { do: [emblem('At the beginning of your end step, create a 9/9 blue Kraken creature token.', { triggers: [{ on: 'yourEndStep', text: 'Create a 9/9 blue Kraken creature token.', do: [{ createToken: token('Kraken', [9, 9], ['U'], 'Creature — Kraken') }] }] })] }),
  ] },

  'Chandra, Acolyte of Flame': { status: 'full', activated: [
    L(0, '0: Put a loyalty counter on each red planeswalker you control.', { do: [{ addCounter: { n: 1, kind: 'loyalty' }, to: 'all:planeswalker.you.red' }] }),
    L(0, '0: Create two 1/1 red Elemental creature tokens. They gain haste. Sacrifice them at the beginning of the next end step.', { do: [{ tokensSacrificedAtEnd: token('Elemental', [1, 1], ['R'], 'Creature — Elemental', ['haste'], { n: 2 }) }] }),
    L(-2, '−2: You may cast target instant or sorcery card with mana value 3 or less from your graveyard. If that spell would be put into your graveyard, exile it instead.', { target: 'card.yourGraveyard.Instant.mvLe3 or card.yourGraveyard.Sorcery.mvLe3', do: [{ castFromYard: { exileAfter: true } }] }),
  ] },

  "Chandra, Flame's Catalyst": { status: 'full', activated: [
    L(1, '+1: Chandra deals 3 damage to each opponent.', { do: [{ damage: 3, to: 'eachOpponent' }] }),
    L(-2, '−2: You may cast target red instant or sorcery card from your graveyard. If that spell would be put into your graveyard, exile it instead.', { target: 'card.yourGraveyard.Instant.red or card.yourGraveyard.Sorcery.red', do: [{ castFromYard: { exileAfter: true } }] }),
    L(-8, '−8: Discard your hand, then draw seven cards. Until end of turn, you may cast spells from your hand without paying their mana costs.', { do: [{ discard: 'hand' }, { draw: 7 }, { emblemThisTurn: { text: 'Until end of turn, you may cast spells from your hand without paying their mana costs.', static: [{ castFromHandFree: true }] } }] }),
  ] },

  'Tezzeret, Artifice Master': { status: 'full', activated: [
    L(1, '+1: Create a 1/1 colorless Thopter artifact creature token with flying.', { do: [{ createToken: token('Thopter', [1, 1], [], 'Artifact Creature — Thopter', ['flying']) }] }),
    L(0, '0: Draw a card. If you control three or more artifacts, draw two cards instead.', { do: [{ draw: 1 }, { draw: 1, onlyIf: { control: 'artifact.you', n: 3 } }] }),
    L(-9, '−9: You get an emblem with "At the beginning of your end step, search your library for a permanent card, put it onto the battlefield, then shuffle."', { do: [emblem('At the beginning of your end step, search your library for a permanent card, put it onto the battlefield, then shuffle.', { triggers: [{ on: 'yourEndStep', text: 'Search your library for a permanent card, put it onto the battlefield, then shuffle.', do: [{ search: { type: '', anyOf: ['Artifact', 'Creature', 'Enchantment', 'Land', 'Planeswalker', 'Battle'], to: 'battlefield' } }] }] })] }),
  ] },

  // ---- Duet batch 6
  'Chandra, Awakened Inferno': { status: 'full', uncounterable: true, activated: [
    L(2, '+2: Each opponent gets an emblem with "At the beginning of your upkeep, this emblem deals 1 damage to you."', { do: [{ emblem: { text: 'At the beginning of your upkeep, this emblem deals 1 damage to you.', triggers: [{ on: 'yourUpkeep', text: 'This emblem deals 1 damage to you.', do: [{ damage: 1, to: 'you' }] }] }, to: 'eachOpponent' }] }),
    L(-3, '−3: Chandra deals 3 damage to each non-Elemental creature.', { do: [{ damage: 3, to: 'all:creature.nonElemental' }] }),
    X('−X: Chandra deals X damage to target creature or planeswalker. If a permanent dealt damage this way would die this turn, exile it instead.', { target: 'creature|planeswalker', do: [{ exileIfDies: true, to: 'target' }, { damage: { forEach: 'X' } }] }),
  ] },

  'Mu Yanling, Sky Dancer': { status: 'full', activated: [
    L(2, '+2: Until your next turn, up to one target creature gets -2/-0 and loses flying.', { target: 'creature', upTo: 1, do: [{ untilYourTurn: { pump: [-2, 0], loseKeyword: 'flying' }, to: 'target' }] }),
    L(-3, '−3: Create a 4/4 blue Elemental Bird creature token with flying.', { do: [{ createToken: token('Elemental Bird', [4, 4], ['U'], 'Creature — Elemental Bird', ['flying']) }] }),
    L(-8, '−8: You get an emblem with "Islands you control have \'{T}: Draw a card.\'"', { do: [emblem('Islands you control have "{T}: Draw a card."', { static: [{ grantActivated: { cost: '{T}', text: '{T}: Draw a card.', do: [{ draw: 1 }] }, filter: 'land.you.Island' }] })] }),
  ] },

  'Sorin, Imperious Bloodlord': { status: 'full', activated: [
    L(1, '+1: Target creature you control gains deathtouch and lifelink until end of turn. If it\'s a Vampire, put a +1/+1 counter on it.', { target: 'creature.you', do: [{ grantKeyword: 'deathtouch' }, { grantKeyword: 'lifelink' }, { addCounter: 1, onlyIf: { targetIs: 'creature.Vampire' } }] }),
    L(1, '+1: You may sacrifice a Vampire. When you do, Sorin deals 3 damage to any target and you gain 3 life.', { target: 'any', do: [{ sacrificeEach: { filter: 'creature.Vampire', n: 1, label: 'Vampire' }, to: 'you', mark: 'paid' }, { damage: 3, ifMarked: 'paid' }, { gainLife: 3, ifMarked: 'paid' }] }),
    L(-3, '−3: You may put a Vampire creature card from your hand onto the battlefield.', { do: [{ putFromHand: { cards: { allTypes: ['Vampire', 'Creature'] } } }] }),
  ] },

  'Liliana, Waker of the Dead': { status: 'full', activated: [
    L(1, '+1: Each player discards a card. Each opponent who can\'t loses 3 life.', { do: [{ discardEachOrLose: 3 }] }),
    L(-3, '−3: Target creature gets -X/-X until end of turn, where X is the number of cards in your graveyard.', { target: 'creature', do: [{ pump: [{ forEach: 'card.yourGraveyard', times: -1 }, { forEach: 'card.yourGraveyard', times: -1 }] }] }),
    L(-7, '−7: You get an emblem with "At the beginning of combat on your turn, put target creature card from a graveyard onto the battlefield under your control. It gains haste."', { do: [emblem('At the beginning of combat on your turn, put target creature card from a graveyard onto the battlefield under your control. It gains haste.', { triggers: [{ on: 'yourCombat', target: 'card.Creature', text: 'Put target creature card from a graveyard onto the battlefield under your control. It gains haste.', do: [{ reanimate: { haste: true }, to: 'target' }] }] })] }),
  ] },

  'Ob Nixilis, the Hate-Twisted': { status: 'full',
    triggers: [{ on: 'opponentDraws', text: 'Whenever an opponent draws a card, Ob Nixilis deals 1 damage to that player.', do: [{ damage: 1, to: 'eventPlayer' }] }],
    activated: [
      L(-2, '−2: Destroy target creature. Its controller draws two cards.', { target: 'creature', do: [{ destroy: true }, { draw: 2, to: 'targetController' }] }),
    ] },

  'Vraska, Relic Seeker': { status: 'full', activated: [
    L(2, '+2: Create a 2/2 black Pirate creature token with menace.', { do: [{ createToken: token('Pirate', [2, 2], ['B'], 'Creature — Pirate', ['menace']) }] }),
    L(-3, '−3: Destroy target artifact, creature, or enchantment. Create a Treasure token. (It\'s an artifact with "{T}, Sacrifice this token: Add one mana of any color.")', { target: 'artifact|creature|enchantment', do: [{ destroy: true }, { createToken: { kind: 'Treasure' } }] }),
    L(-10, '−10: Target player\'s life total becomes 1.', { target: 'player', do: [{ lifeBecomes: 1 }] }),
  ] },

  'Ajani, the Greathearted': { status: 'full',
    static: [{ grant: ['vigilance'], filter: 'creature.you' }],
    activated: [
      L(1, '+1: You gain 3 life.', { do: [{ gainLife: 3 }] }),
      L(-2, '−2: Put a +1/+1 counter on each creature you control and a loyalty counter on each other planeswalker you control.', { do: [{ addCounter: 1, to: 'all:creature.you' }, { addCounter: { n: 1, kind: 'loyalty' }, to: 'all:planeswalker.you.other' }] }),
    ] },

  'Tyvar Kell': { status: 'full',
    static: [{ grantMana: 'B', filter: 'creature.you.Elf' }],
    activated: [
      L(1, '+1: Put a +1/+1 counter on up to one target Elf. Untap it. It gains deathtouch until end of turn.', { target: 'creature.Elf', upTo: 1, do: [{ addCounter: 1 }, { tap: false }, { grantKeyword: 'deathtouch' }] }),
      L(0, '0: Create a 1/1 green Elf Warrior creature token.', { do: [{ createToken: token('Elf Warrior', [1, 1], ['G'], 'Creature — Elf Warrior') }] }),
      L(-6, '−6: You get an emblem with "Whenever you cast an Elf spell, it gains haste until end of turn and you draw two cards."', { do: [emblem('Whenever you cast an Elf spell, it gains haste until end of turn and you draw two cards.', { triggers: [{ on: 'youCastSpell', spell: 'spell.Elf', text: 'It gains haste until end of turn and you draw two cards.', do: [{ spellGainsHaste: true }, { draw: 2 }] }] })] }),
    ] },

  // ---- Duet batch 7
  "Calix, Destiny's Hand": { status: 'full', activated: [
    L(1, '+1: Look at the top four cards of your library. You may reveal an enchantment card from among them and put that card into your hand. Put the rest on the bottom of your library in a random order.', { do: [{ dig: { n: 4, kinds: [['Enchantment']], to: 'hand', rest: 'bottom' } }] }),
    L(-3, '−3: Exile target creature or enchantment you don’t control until target enchantment you control leaves the battlefield.', { target: 'creature.notYou or enchantment.notYou', target2: 'enchantment.you', do: [{ exile: 'untilTarget2Leaves', to: 'target1' }] }),
    L(-7, '−7: Return all enchantment cards from your graveyard to the battlefield.', { do: [{ reanimateAll: { filter: 'Enchantment', whose: 'you' } }] }),
  ] },

  'Xenagos, the Reveler': { status: 'full', activated: [
    L(1, '+1: Add X mana in any combination of {R} and/or {G}, where X is the number of creatures you control.', { do: [{ addManaSplit: { colors: ['R', 'G'], count: 'creature.you' } }] }),
    L(0, '0: Create a 2/2 red and green Satyr creature token with haste.', { do: [{ createToken: token('Satyr', [2, 2], ['R', 'G'], 'Creature — Satyr', ['haste']) }] }),
    L(-6, '−6: Exile the top seven cards of your library. You may put any number of creature and/or land cards from among them onto the battlefield.', { do: [{ dig: { n: 7, kinds: [['Creature'], ['Land']], max: 99, to: 'battlefield', rest: 'exile' } }] }),
  ] },

  'Domri Rade': { status: 'full', activated: [
    L(1, '+1: Look at the top card of your library. If it’s a creature card, you may reveal it and put it into your hand.', { do: [{ topToHandIf: ['Creature'] }] }),
    L(-2, '−2: Target creature you control fights another target creature.', { target: 'creature.you', target2: 'creature.other', do: [{ fight: 'targets' }] }),
    L(-7, '−7: You get an emblem with "Creatures you control have double strike, trample, hexproof, and haste."', { do: [emblem('Creatures you control have double strike, trample, hexproof, and haste.', { static: [{ grant: ['double strike', 'trample', 'hexproof', 'haste'], filter: 'creature.you' }] })] }),
  ] },

  'Ral, Izzet Viceroy': { status: 'full', activated: [
    L(1, '+1: Look at the top two cards of your library. Put one of them into your hand and the other into your graveyard.', { do: [{ dig: { n: 2, kinds: [], to: 'hand', rest: 'graveyard', must: 1 } }] }),
    L(-3, '−3: Ral deals damage to target creature equal to the total number of instant and sorcery cards you own in exile and in your graveyard.', { target: 'creature', do: [{ damageBySpellsOwned: true }] }),
    L(-8, '−8: You get an emblem with "Whenever you cast an instant or sorcery spell, this emblem deals 4 damage to any target and you draw two cards."', { do: [emblem('Whenever you cast an instant or sorcery spell, this emblem deals 4 damage to any target and you draw two cards.', { triggers: [{ on: 'youCastSpell', spell: 'spell.instantOrSorcery', target: 'any', text: 'This emblem deals 4 damage to any target and you draw two cards.', do: [{ damage: 4 }, { draw: 2 }] }] })] }),
  ] },

  'Daretti, Ingenious Iconoclast': { status: 'full', activated: [
    L(1, '+1: Create a 1/1 colorless Construct artifact creature token with defender.', { do: [{ createToken: token('Construct', [1, 1], [], 'Artifact Creature — Construct', ['defender']) }] }),
    L(-1, '−1: You may sacrifice an artifact. If you do, destroy target artifact or creature.', { target: 'artifact|creature', do: [{ sacrificeEach: { filter: 'artifact', n: 1, label: 'artifact' }, to: 'you', mark: 'paid' }, { destroy: true, ifMarked: 'paid' }] }),
    L(-6, '−6: Choose target artifact card in a graveyard or artifact on the battlefield. Create three tokens that are copies of it.', { target: 'card.Artifact or artifact', do: [{ copyToken: 3, fromGraveyard: true }] }),
  ] },

  'Sorin, Vengeful Bloodlord': { status: 'full',
    static: [{ grant: ['lifelink'], filter: 'creature|planeswalker.you', if: { yourTurn: true } }],
    activated: [
      L(2, '+2: Sorin deals 1 damage to target player or planeswalker.', { target: 'player|planeswalker', do: [{ damage: 1 }] }),
      X('−X: Return target creature card with mana value X from your graveyard to the battlefield. That creature is a Vampire in addition to its other types.', { target: 'card.yourGraveyard.Creature', do: [{ reanimateMvX: { addTypes: ['Vampire'] } }] }),
    ] },

  'The Wandering Emperor': { status: 'full', loyaltyFlashIfEntered: true, activated: [
    L(1, '+1: Put a +1/+1 counter on up to one target creature. It gains first strike until end of turn.', { target: 'creature', upTo: 1, do: [{ addCounter: 1 }, { grantKeyword: 'first strike' }] }),
    L(-1, '−1: Create a 2/2 white Samurai creature token with vigilance.', { do: [{ createToken: token('Samurai', [2, 2], ['W'], 'Creature — Samurai', ['vigilance']) }] }),
    L(-2, '−2: Exile target tapped creature. You gain 2 life.', { target: 'creature.tapped', do: [{ exile: true }, { gainLife: 2 }] }),
  ] },

  // ---- Duet batch 8
  'Jace, Mirror Mage': { status: 'full',
    triggers: [{ on: 'etb', if: { kicked: true }, text: 'When Jace enters, if Jace was kicked, create a token that’s a copy of Jace, except it’s not legendary and its starting loyalty is 1.', do: [{ copySelfWalkers: { n: 1, loyalty: 1 } }] }],
    activated: [
      L(1, '+1: Scry 2.', { do: [{ scry: 2 }] }),
      L(0, '0: Draw a card and reveal it. Remove a number of loyalty counters equal to that card’s mana value from Jace.', { do: [{ drawRevealLoseLoyalty: true }] }),
    ] },

  'The Wanderer': { status: 'full',
    static: [{ preventNoncombatToYou: true }],
    activated: [
      L(-2, '−2: Exile target creature with power 4 or greater.', { target: 'creature.power4', do: [{ exile: true }] }),
    ] },

  'Dovin, Grand Arbiter': { status: 'full', activated: [
    L(1, '+1: Until end of turn, whenever a creature you control deals combat damage to a player, put a loyalty counter on Dovin.', { do: [{ loyaltyOnHitThisTurn: true }] }),
    L(-1, '−1: Create a 1/1 colorless Thopter artifact creature token with flying. You gain 1 life.', { do: [{ createToken: token('Thopter', [1, 1], [], 'Artifact Creature — Thopter', ['flying']) }, { gainLife: 1 }] }),
    L(-7, '−7: Look at the top ten cards of your library. Put three of them into your hand and the rest on the bottom of your library in a random order.', { do: [{ dig: { n: 10, kinds: [], to: 'hand', rest: 'bottom', max: 3, min: 3 } }] }),
  ] },

  'Kaya, Orzhov Usurper': { status: 'full', activated: [
    L(1, '+1: Exile up to two target cards from a single graveyard. You gain 2 life if at least one creature card was exiled this way.', { target: 'card', upTo: 2, sameOwner: true, do: [{ exileCardsGainIfCreature: 2 }] }),
    L(-1, '−1: Exile target nonland permanent with mana value 1 or less.', { target: 'permanent.nonland.mvLe1', do: [{ exile: true }] }),
    L(-5, '−5: Kaya deals damage to target player equal to the number of cards that player owns in exile and you gain that much life.', { target: 'player', do: [{ drainByExiled: true }] }),
  ] },

  'Vivien on the Hunt': { status: 'full', activated: [
    L(2, '+2: You may sacrifice a creature. If you do, search your library for a creature card with mana value equal to 1 plus the sacrificed creature’s mana value, put it onto the battlefield, then shuffle.', { do: [{ sacrificeEach: { filter: 'creature', n: 1, label: 'creature' }, to: 'you', mark: 'paid' }, { searchSacrificedMvPlus: 1, ifMarked: 'paid' }] }),
    L(1, '+1: Mill five cards, then put any number of creature cards milled this way into your hand.', { do: [{ millThenTake: { n: 5, type: 'Creature' } }] }),
    L(-1, '−1: Create a 4/4 green Rhino Warrior creature token.', { do: [{ createToken: token('Rhino Warrior', [4, 4], ['G'], 'Creature — Rhino Warrior') }] }),
  ] },

  'Teferi, Time Raveler': { status: 'full',
    static: [{ opponentsSorceryOnly: true }],
    activated: [
      L(1, '+1: Until your next turn, you may cast sorcery spells as though they had flash.', { do: [emblem('Until your next turn, you may cast sorcery spells as though they had flash.', { untilYourTurn: true, static: [{ flashFor: 'Sorcery' }] })] }),
      L(-3, '−3: Return up to one target artifact, creature, or enchantment to its owner’s hand. Draw a card.', { target: 'artifact or creature or enchantment', upTo: 1, do: [{ toHand: true }, { draw: 1 }] }),
    ] },

  'Domri, Chaos Bringer': { status: 'full', activated: [
    L(1, '+1: Add {R} or {G}. If that mana is spent on a creature spell, it gains riot. (It enters with your choice of a +1/+1 counter or haste.)', { do: [{ addManaRiot: ['R', 'G'] }] }),
    L(-3, '−3: Look at the top four cards of your library. You may reveal up to two creature cards from among them and put them into your hand. Put the rest on the bottom of your library in a random order.', { do: [{ dig: { n: 4, kinds: [['Creature']], to: 'hand', rest: 'bottom', max: 2 } }] }),
    L(-8, '−8: You get an emblem with "At the beginning of each end step, create a 4/4 red and green Beast creature token with trample."', { do: [emblem('At the beginning of each end step, create a 4/4 red and green Beast creature token with trample.', { triggers: [{ on: 'eachEndStep', text: 'Create a 4/4 red and green Beast creature token with trample.', do: [{ createToken: token('Beast', [4, 4], ['R', 'G'], 'Creature — Beast', ['trample']) }] }] })] }),
  ] },

  // ---- Duet batch 9
  'Liliana, Death Wielder': { status: 'full', activated: [
    L(2, '+2: Put a −1/−1 counter on up to one target creature.', { target: 'creature', upTo: 1, do: [{ addCounter: { n: 1, kind: '-1/-1' } }] }),
    L(-3, '−3: Destroy target creature with a −1/−1 counter on it.', { target: 'creature.withMinusCounter', do: [{ destroy: true }] }),
    L(-10, '−10: Return all creature cards from your graveyard to the battlefield.', { do: [{ reanimateAll: { filter: 'Creature', whose: 'you' } }] }),
  ] },

  "Chandra, Flame's Fury": { status: 'full', activated: [
    L(1, '+1: Chandra deals 2 damage to any target.', { target: 'any', do: [{ damage: 2 }] }),
    L(-2, '−2: Chandra deals 4 damage to target creature and 2 damage to that creature’s controller.', { target: 'creature', do: [{ damage: 4 }, { damage: 2, to: 'targetController' }] }),
    L(-8, '−8: Chandra deals 10 damage to target player and each creature that player controls.', { target: 'player', do: [{ damage: 10 }, { damageAll: 10, whose: 'targetController' }] }),
  ] },

  'Serra the Benevolent': { status: 'full', activated: [
    L(2, '+2: Creatures you control with flying get +1/+1 until end of turn.', { do: [{ pump: [1, 1], to: 'all:creature.you.flying' }] }),
    L(-3, '−3: Create a 4/4 white Angel creature token with flying and vigilance.', { do: [{ createToken: token('Angel', [4, 4], ['W'], 'Creature — Angel', ['flying', 'vigilance']) }] }),
    L(-6, '−6: You get an emblem with "If you control a creature, damage that would reduce your life total to less than 1 reduces it to 1 instead."', { do: [emblem('If you control a creature, damage that would reduce your life total to less than 1 reduces it to 1 instead.', { static: [{ lifeFloorWithCreature: true }] })] }),
  ] },

  'Samut, the Tested': { status: 'full', activated: [
    L(1, '+1: Up to one target creature gains double strike until end of turn.', { target: 'creature', upTo: 1, do: [{ grantKeyword: 'double strike' }] }),
    L(-2, '−2: Samut deals 2 damage divided as you choose among one or two targets.', { target: 'any', upTo: 2, do: [{ damageSplit: 2 }] }),
    L(-7, '−7: Search your library for up to two creature and/or planeswalker cards, put them onto the battlefield, then shuffle.', { do: [{ search: { anyOf: ['Creature', 'Planeswalker'], n: 2, to: 'battlefield' } }] }),
  ] },

  'Tezzeret the Schemer': { status: 'full', activated: [
    L(1, '+1: Create a colorless artifact token named Etherium Cell with "{T}, Sacrifice this token: Add one mana of any color."', { do: [{ createToken: { name: 'Etherium Cell', pt: null, colors: [], types: 'Token Artifact', keywords: [], text: '{T}, Sacrifice this token: Add one mana of any color.', script: { manaSac: { tap: true } } } }] }),
    L(-2, '−2: Target creature gets +X/−X until end of turn, where X is the number of artifacts you control.', { target: 'creature', do: [{ pump: [{ forEach: 'artifact.you' }, { forEach: 'artifact.you', times: -1 }] }] }),
    L(-7, '−7: You get an emblem with "At the beginning of combat on your turn, target artifact you control becomes an artifact creature with base power and toughness 5/5."', { do: [emblem('At the beginning of combat on your turn, target artifact you control becomes an artifact creature with base power and toughness 5/5.', { triggers: [{ on: 'yourCombat', target: 'artifact.you', text: 'Target artifact you control becomes an artifact creature with base power and toughness 5/5.', do: [{ becomeArtifactCreature: [5, 5] }] }] })] }),
  ] },

  'Ellywick Tumblestrum': { status: 'full', activated: [
    L(1, '+1: Venture into the dungeon.', { do: [{ venture: true }] }),
    L(-2, '−2: Look at the top six cards of your library. You may reveal a creature card from among them and put it into your hand. If it’s legendary, you gain 3 life. Put the rest on the bottom of your library in a random order.', { do: [{ digGainIfLegendary: { n: 6, kinds: [['Creature']], to: 'hand', rest: 'bottom', life: 3 } }] }),
    L(-7, '−7: You get an emblem with "Creatures you control have trample and haste and get +2/+2 for each differently named dungeon you’ve completed."', { do: [emblem('Creatures you control have trample and haste and get +2/+2 for each differently named dungeon you’ve completed.', { static: [{ grant: ['trample', 'haste'], filter: 'creature.you' }, { anthem: [{ forEach: 'dungeonsDone', times: 2 }, { forEach: 'dungeonsDone', times: 2 }], filter: 'creature.you' }] })] }),
  ] },

  'Saheeli Rai': { status: 'full', activated: [
    L(1, '+1: Scry 1. Saheeli Rai deals 1 damage to each opponent.', { do: [{ scry: 1 }, { damage: 1, to: 'eachOpponent' }] }),
    L(-2, '−2: Create a token that’s a copy of target artifact or creature you control, except it’s an artifact in addition to its other types. That token gains haste. Exile it at the beginning of the next end step.', { target: 'artifact|creature.you', do: [{ copyToken: 1, addArtifact: true, haste: true, exileAtEnd: true }] }),
    L(-7, '−7: Search your library for up to three artifact cards with different names, put them onto the battlefield, then shuffle.', { do: [{ search: { type: 'Artifact', n: 3, diffNames: true, to: 'battlefield' } }] }),
  ] },

  // −7: the capped player's untap step untaps nothing, and the emblem's upkeep trigger lets them pick two (turns.js)
  'Dovin Baan': { status: 'full', activated: [
    L(1, '+1: Until your next turn, up to one target creature gets −3/−0 and its activated abilities can’t be activated.', { target: 'creature', upTo: 1, do: [{ untilYourTurn: { pump: [-3, 0], keyword: 'noActivate' } }] }),
    L(-1, '−1: You gain 2 life and draw a card.', { do: [{ gainLife: 2 }, { draw: 1 }] }),
    L(-7, '−7: You get an emblem with "Your opponents can’t untap more than two permanents during their untap steps."', { do: [emblem('Your opponents can’t untap more than two permanents during their untap steps.', { static: [{ opponentsUntapMax: 2 }], triggers: [{ on: 'opponentUpkeep', text: 'That player untaps up to two permanents of their choice.', do: [{ untapOwed: true }] }] })] }),
  ] },

  // ---- Duet batch 10
  'Zariel, Archduke of Avernus': { status: 'full', activated: [
    L(1, '+1: Creatures you control get +1/+0 and gain haste until end of turn.', { do: [{ pump: [1, 0], to: 'all:creature.you' }, { grantKeyword: 'haste', to: 'all:creature.you' }] }),
    L(0, '0: Create a 1/1 red Devil creature token with “When this token dies, it deals 1 damage to any target.”', { do: [{ createToken: token('Devil', [1, 1], ['R'], 'Creature — Devil', [], { text: 'When this token dies, it deals 1 damage to any target.', script: { triggers: [{ on: 'dies', target: 'any', text: 'When this token dies, it deals 1 damage to any target.', do: [{ damage: 1 }] }] } }) }] }),
    L(-6, '−6: You get an emblem with "At the end of the first combat phase on your turn, untap target creature you control. After this phase, there is an additional combat phase."', { do: [emblem('At the end of the first combat phase on your turn, untap target creature you control. After this phase, there is an additional combat phase.', { triggers: [{ on: 'yourEndCombat', if: { firstCombat: true }, target: 'creature.you', text: 'Untap target creature you control. After this phase, there is an additional combat phase.', do: [{ tap: false }, { extraCombat: 1 }] }] })] }),
  ] },

  'Sorin, Solemn Visitor': { status: 'full', activated: [
    L(1, '+1: Until your next turn, creatures you control get +1/+0 and gain lifelink.', { do: [{ untilYourTurn: { pump: [1, 0], keyword: 'lifelink' }, to: 'all:creature.you' }] }),
    L(-2, '−2: Create a 2/2 black Vampire creature token with flying.', { do: [{ createToken: token('Vampire', [2, 2], ['B'], 'Creature — Vampire', ['flying']) }] }),
    L(-6, '−6: You get an emblem with "At the beginning of each opponent’s upkeep, that player sacrifices a creature of their choice."', { do: [emblem('At the beginning of each opponent’s upkeep, that player sacrifices a creature of their choice.', { triggers: [{ on: 'opponentUpkeep', text: 'That player sacrifices a creature of their choice.', do: [{ sacrificeEach: { filter: 'creature', n: 1, label: 'creature' }, to: 'activePlayer' }] }] })] }),
  ] },

  'Archangel Elspeth': { status: 'full', activated: [
    L(1, '+1: Create a 1/1 white Soldier creature token with lifelink.', { do: [{ createToken: token('Soldier', [1, 1], ['W'], 'Creature — Soldier', ['lifelink']) }] }),
    L(-2, '−2: Put two +1/+1 counters on target creature. It becomes an Angel in addition to its other types and gains flying.', { target: 'creature', do: [{ angelify: 2 }] }),
    L(-6, '−6: Return all nonland permanent cards with mana value 3 or less from your graveyard to the battlefield.', { do: [{ reanimateAll: { filter: 'Permanent', non: ['Land'], mvLe: 3, whose: 'you' } }] }),
  ] },

  'Huatli, Warrior Poet': { status: 'full', activated: [
    L(2, '+2: You gain life equal to the greatest power among creatures you control.', { do: [{ gainLife: { forEach: 'greatestPower:creature.you' } }] }),
    L(0, '0: Create a 3/3 green Dinosaur creature token with trample.', { do: [{ createToken: token('Dinosaur', [3, 3], ['G'], 'Creature — Dinosaur', ['trample']) }] }),
    X('−X: Huatli deals X damage divided as you choose among any number of target creatures. Creatures dealt damage this way can’t block this turn.', { target: 'creature', upTo: 20, do: [{ huatliSplit: { forEach: 'X', times: 1 } }] }),
  ] },

  'Lord Windgrace': { status: 'full', activated: [
    L(2, '+2: Discard a card, then draw a card. If a land card is discarded this way, draw an additional card.', { do: [{ windgraceLoot: true }] }),
    L(-3, '−3: Return up to two target land cards from your graveyard to the battlefield.', { target: 'card.land.yourGraveyard', upTo: 2, do: [{ reanimate: true }] }),
    L(-11, '−11: Destroy up to six target nonland permanents, then create six 2/2 green Cat Warrior creature tokens with forestwalk.', { target: 'permanent.nonland', upTo: 6, do: [{ destroy: true }, { createToken: token('Cat Warrior', [2, 2], ['G'], 'Creature — Cat Warrior', ['forestwalk'], { n: 6 }) }] }),
  ] },

  'Sorin the Mirthless': { status: 'full', activated: [
    L(1, '+1: Look at the top card of your library. You may reveal that card and put it into your hand. If you do, you lose life equal to its mana value.', { do: [{ sorinTop: true }] }),
    L(-2, '−2: Create a 2/3 black Vampire creature token with flying and lifelink.', { do: [{ createToken: token('Vampire', [2, 3], ['B'], 'Creature — Vampire', ['flying', 'lifelink']) }] }),
    L(-7, '−7: Sorin deals 13 damage to any target. You gain 13 life.', { target: 'any', do: [{ damage: 13 }, { gainLife: 13 }] }),
  ] },

  // −2: the target is picked with the ability (up to one), as there are no reflexive triggers yet
  'Narset of the Ancient Way': { status: 'full', activated: [
    L(1, '+1: You gain 2 life. Add {U}, {R}, or {W}. Spend this mana only to cast a noncreature spell.', { do: [{ gainLife: 2 }, { oneOf: { prompt: 'add which mana? (only for a noncreature spell)', options: ['U', 'R', 'W'].map((c) => ({ label: `{${c}}`, do: [{ addMana: `{${c}}`, only: ['!Creature'] }] })) } }] }),
    L(-2, '−2: Draw a card, then you may discard a card. When you discard a nonland card this way, Narset deals damage equal to that card’s mana value to target creature or planeswalker.', { target: 'creature|planeswalker', upTo: 1, do: [{ narsetLoot: true }] }),
    L(-6, '−6: You get an emblem with "Whenever you cast a noncreature spell, this emblem deals 2 damage to any target."', { do: [emblem('Whenever you cast a noncreature spell, this emblem deals 2 damage to any target.', { triggers: [{ on: 'youCastNoncreature', target: 'any', text: 'This emblem deals 2 damage to any target.', do: [{ damage: 2 }] }] })] }),
  ] },

  // +1: up to two targets, at most one creature and one land of them untapped
  'Kiora, Master of the Depths': { status: 'full', activated: [
    L(1, '+1: Untap up to one target creature and up to one target land.', { target: 'creature|land', upTo: 2, do: [{ kioraUntap: true }] }),
    L(-2, '−2: Reveal the top four cards of your library. You may put a creature card and/or a land card from among them into your hand. Put the rest into your graveyard.', { do: [{ dig: { n: 4, kinds: [['Creature'], ['Land']], max: 2, oneEach: true, to: 'hand', rest: 'graveyard' } }] }),
    L(-8, '−8: You get an emblem with "Whenever a creature you control enters, you may have it fight target creature." Then create three 8/8 blue Octopus creature tokens.', { do: [emblem('Whenever a creature you control enters, you may have it fight target creature.', { triggers: [{ on: 'creatureEnters', filter: 'you', may: true, target: 'creature', text: 'You may have it fight target creature.', do: [{ fight: 'eventObject' }] }] }), { createToken: token('Octopus', [8, 8], ['U'], 'Creature — Octopus', [], { n: 3 }) }] }),
  ] },

  // ---- Duet batch 11
  // Compleated (Vraska, Ajani): life paid for the Phyrexian symbol makes it enter with two fewer loyalty (sandbox.js, zones.js)
  'Vraska, Betrayal\'s Sting': { status: 'full', activated: [
    L(0, '0: You draw a card and you lose 1 life. Proliferate.', { do: [{ draw: 1 }, { loseLife: 1, to: 'you' }, { proliferate: true }] }),
    L(-2, '−2: Target creature becomes a Treasure artifact with “{T}, Sacrifice this artifact: Add one mana of any color” and loses all other card types and abilities.', { target: 'creature', do: [{ becomeTreasure: true }] }),
    L(-9, '−9: If target player has fewer than nine poison counters, they get a number of poison counters equal to the difference.', { target: 'player', do: [{ poisonUpTo: 9 }] }),
  ] },

  // −2: the card is exiled face up (castable while it stays exiled when it’s a creature card)
  'Vivien, Champion of the Wilds': { status: 'full', static: [{ flashFor: 'Creature' }], activated: [
    L(1, '+1: Until your next turn, up to one target creature gains vigilance and reach.', { target: 'creature', upTo: 1, do: [{ untilYourTurn: { keyword: 'vigilance' }, to: 'target' }, { untilYourTurn: { keyword: 'reach' }, to: 'target' }] }),
    L(-2, '−2: Look at the top three cards of your library. Exile one face down and put the rest on the bottom of your library in any order. For as long as it remains exiled, you may look at that card and you may cast it if it’s a creature card.', { do: [{ vivienExile: true }] }),
  ] },

  'Narset Transcendent': { status: 'full', activated: [
    L(1, '+1: Look at the top card of your library. If it’s a noncreature, nonland card, you may reveal it and put it into your hand.', { do: [{ narsetTop: true }] }),
    L(-2, '−2: When you next cast an instant or sorcery spell from your hand this turn, it gains rebound.', { do: [{ reboundNext: true }] }),
    L(-9, '−9: You get an emblem with “Your opponents can’t cast noncreature spells.”', { do: [emblem('Your opponents can’t cast noncreature spells.', { static: [{ opponentsNoNoncreature: true }] })] }),
  ] },

  // the static covers discard and “sacrifices” effects (effects.js discard, sacrificeEach); +1 offers the names of the nonland cards you own
  'Tamiyo, Collector of Tales': { status: 'full', static: [{ noForcedLoss: true }], activated: [
    L(1, '+1: Choose a nonland card name, then reveal the top four cards of your library. Put all cards with the chosen name from among them into your hand and the rest into your graveyard.', { do: [{ tamiyoName: true }] }),
    L(-3, '−3: Return target card from your graveyard to your hand.', { target: 'card.yourGraveyard', do: [{ toHand: true }] }),
  ] },

  'Mordenkainen': { status: 'full', activated: [
    L(2, '+2: Draw two cards, then put a card from your hand on the bottom of your library.', { do: [{ draw: 2 }, { putBack: 1, bottom: true }] }),
    L(-2, '−2: Create a blue Dog Illusion creature token with “This token’s power and toughness are each equal to twice the number of cards in your hand.”', { do: [{ createToken: { name: 'Dog Illusion', pt: [0, 0], colors: ['U'], types: 'Token Creature — Dog Illusion', keywords: [], text: 'This token’s power and toughness are each equal to twice the number of cards in your hand.', script: { cdaPt: { count: 'hand', times: 2 } } } }] }),
    L(-10, '−10: Exchange your hand and library, then shuffle. You get an emblem with “You have no maximum hand size.”', { do: [{ swapHandLibrary: true }, emblem('You have no maximum hand size.', { static: [{ noMaxHandSize: true }] })] }),
  ] },

  'Jaya, Fiery Negotiator': { status: 'full', activated: [
    L(1, '+1: Create a 1/1 red Monk creature token with prowess.', { do: [{ createToken: token('Monk', [1, 1], ['R'], 'Creature — Monk', ['prowess']) }] }),
    L(-1, '−1: Exile the top two cards of your library. Choose one of them. You may play that card this turn.', { do: [{ exileTwoPlayOne: true }] }),
    L(-2, '−2: Choose target creature an opponent controls. Whenever you attack this turn, Jaya deals damage equal to the number of attacking creatures to that creature.', { target: 'creature.notYou', do: [{ jayaMark: true }] }),
    L(-8, '−8: You get an emblem with “Whenever you cast a red instant or sorcery spell, copy it twice. You may choose new targets for the copies.”', { do: [emblem('Whenever you cast a red instant or sorcery spell, copy it twice. You may choose new targets for the copies.', { triggers: [{ on: 'youCastSpell', spell: ['spell.Instant.red', 'spell.Sorcery.red'], text: 'Copy it twice. You may choose new targets for the copies.', do: [{ copyEventSpellN: 2 }] }] })] }),
  ] },

  // 0: with no target chosen, Kaya exiles herself
  'Kaya, Ghost Assassin': { status: 'full', activated: [
    L(0, '0: Exile Kaya or up to one target creature. Return that card to the battlefield under its owner’s control at the beginning of your next upkeep. You lose 2 life.', { target: 'creature', upTo: 1, do: [{ kayaBlink: true }, { loseLife: 2, to: 'you' }] }),
    L(-1, '−1: Each opponent loses 2 life and you gain 2 life.', { do: [{ loseLife: 2, to: 'eachOpponent' }, { gainLife: 2 }] }),
    L(-2, '−2: Each opponent discards a card and you draw a card.', { do: [{ discard: 1, to: 'eachOpponent' }, { draw: 1 }] }),
  ] },

  'Ajani, Sleeper Agent': { status: 'full', activated: [
    L(1, '+1: Reveal the top card of your library. If it’s a creature or planeswalker card, put it into your hand. Otherwise, you may put it on the bottom of your library.', { do: [{ ajaniTop: true }] }),
    L(-3, '−3: Distribute three +1/+1 counters among up to three target creatures. They gain vigilance until end of turn.', { target: 'creature', upTo: 3, do: [{ distributeCounters: 3 }, { grantKeyword: 'vigilance', to: 'target' }] }),
    L(-6, '−6: You get an emblem with “Whenever you cast a creature or planeswalker spell, target opponent gets two poison counters.”', { do: [emblem('Whenever you cast a creature or planeswalker spell, target opponent gets two poison counters.', { triggers: [{ on: 'youCastSpell', spell: ['spell.Creature', 'spell.Planeswalker'], target: 'opponent', text: 'Target opponent gets two poison counters.', do: [{ addPoison: 2, to: 'target' }] }] })] }),
  ] },

  // ---- Duet batch 12
  // −1: the Mask is a token Aura (enchant permanent, umbra armor: effects.js reads a token's text too)
  'Estrid, the Masked': { status: 'full', activated: [
    L(2, '+2: Untap each enchanted permanent you control.', { do: [{ untapEnchanted: true }] }),
    L(-1, '−1: Create a white Aura enchantment token named Mask attached to another target permanent. The token has enchant permanent and umbra armor.', { target: 'permanent.other', do: [{ maskToken: true }] }),
    L(-7, '−7: Mill seven cards. Return all non-Aura enchantment cards from your graveyard to the battlefield, then do the same for Aura cards.', { do: [{ estridReturn: true }] }),
  ] },

  // the static: layers.js yourTurnAnimate reads when.loyaltyAtLeast
  'Grand Master of Flowers': { status: 'full', static: [{ animateSelf: { pt: [7, 7], types: ['Dragon', 'God'], keywords: ['flying', 'indestructible'] }, when: { loyaltyAtLeast: 7 } }], activated: [
    L(1, '+1: Target creature without first strike, double strike, or vigilance can’t attack or block until your next turn.', { target: 'creature.nonfirst strike.nondouble strike.nonvigilance', do: [{ untilYourTurn: { cantAttack: true }, to: 'target' }, { cantBlockUntilYourTurn: true, to: 'target' }] }),
    L(1, '+1: Search your library and/or graveyard for a card named Monk of the Open Hand, reveal it, and put it into your hand. If you search your library this way, shuffle.', { do: [{ searchNamed: 'Monk of the Open Hand' }] }),
  ] },

  // +1: the creature cards stay castable from exile while you control a Lukka planeswalker (mana.js ifControl)
  'Lukka, Coppercoat Outcast': { status: 'full', activated: [
    L(1, '+1: Exile the top three cards of your library. Creature cards exiled this way gain “You may cast this card from exile as long as you control a Lukka planeswalker.”', { do: [{ exileTopPlayable: { n: 3, kinds: ['Creature'], whileExiled: true, ifControl: 'Lukka' } }] }),
    L(-2, '−2: Exile target creature you control, then reveal cards from the top of your library until you reveal a creature card with greater mana value. Put that card onto the battlefield and the rest on the bottom of your library in a random order.', { target: 'creature.you', do: [{ lukkaDig: true }] }),
    L(-7, '−7: Each creature you control deals damage equal to its power to each opponent.', { do: [{ creaturesHitOpponents: true }] }),
  ] },

  // −2: a this-turn trigger that acts once (triggers.js oncePerTurn on an emblem's trigger)
  'Vivien, Monsters\' Advocate': { status: 'full', static: [{ seeTop: true }, { castFromTop: { creature: true } }], activated: [
    L(1, '+1: Create a 3/3 green Beast creature token. Put your choice of a reach counter, a vigilance counter, or a trample counter on it.', { do: [{ tokenCounterChoice: { token: token('Beast', [3, 3], ['G'], 'Creature — Beast'), kinds: ['reach', 'vigilance', 'trample'] } }] }),
    L(-2, '−2: When you next cast a creature spell this turn, search your library for a creature card with lesser mana value, put it onto the battlefield, then shuffle.', { do: [{ emblemThisTurn: { text: 'When you next cast a creature spell this turn, search your library for a creature card with lesser mana value, put it onto the battlefield, then shuffle.', triggers: [{ on: 'youCastSpell', spell: ['spell.Creature'], oncePerTurn: true, text: 'Search your library for a creature card with lesser mana value, put it onto the battlefield, then shuffle.', do: [{ searchLesserCreature: true }] }] } }] }),
  ] },

  'Chandra, Dressed to Kill': { status: 'full', activated: [
    L(1, '+1: Add {R}. Chandra deals 1 damage to up to one target player or planeswalker.', { target: 'player|planeswalker', upTo: 1, do: [{ addMana: '{R}' }, { damage: 1 }] }),
    L(1, '+1: Exile the top card of your library. If it’s red, you may cast it this turn.', { do: [{ exileTopPlayable: { n: 1, red: true } }] }),
    L(-7, '−7: Exile the top five cards of your library. You may cast red spells from among them this turn. You get an emblem with “Whenever you cast a red spell, this emblem deals X damage to any target, where X is the amount of mana spent to cast that spell.”', { do: [{ exileTopPlayable: { n: 5, red: true } }, emblem('Whenever you cast a red spell, this emblem deals X damage to any target, where X is the amount of mana spent to cast that spell.', { triggers: [{ on: 'youCastSpell', spell: ['spell.red'], target: 'any', text: 'This emblem deals X damage to any target, where X is the amount of mana spent to cast that spell.', do: [{ damage: { forEach: 'eventManaSpent' } }] }] })] }),
  ] },

  // compleated; −X: a card whose mana value isn't X does nothing
  'Tamiyo, Compleated Sage': { status: 'full', activated: [
    L(1, '+1: Tap up to one target artifact or creature. It doesn’t untap during its controller’s next untap step.', { target: 'artifact|creature', upTo: 1, do: [{ tap: true }, { skipNextUntap: true }] }),
    X('−X: Exile target nonland permanent card with mana value X from your graveyard. Create a token that’s a copy of that card.', { target: 'card.yourGraveyard.permanentCard.nonland', do: [{ tamiyoCopy: true }] }),
    L(-7, '−7: Create Tamiyo’s Notebook, a legendary colorless Book artifact token with “Spells you cast cost {2} less to cast” and “{T}: Draw a card.”', { do: [{ createToken: { name: 'Tamiyo’s Notebook', pt: null, colors: [], types: 'Legendary Token Artifact — Book', keywords: [], text: 'Spells you cast cost {2} less to cast.\n{T}: Draw a card.', script: { static: [{ costLess: 2, spells: '!Land' }], activated: [{ cost: '{T}', text: '{T}: Draw a card.', do: [{ draw: 1 }] }] } } }] }),
  ] },

  'Chandra, Hope\'s Beacon': { status: 'full', triggers: [{ on: 'youCastSpell', spell: ['spell.Instant', 'spell.Sorcery'], oncePerTurn: true, text: 'Whenever you cast an instant or sorcery spell, copy it. You may choose new targets for the copy. This ability triggers only once each turn.', do: [{ copyEventSpellN: 1 }] }], activated: [
    L(2, '+2: Add two mana in any combination of colors.', { do: [{ addManaCombo: { n: 2 } }] }),
    L(1, '+1: Exile the top five cards of your library. Until the end of your next turn, you may cast an instant or sorcery spell from among those exiled cards.', { do: [{ exileTopPlayable: { n: 5, kinds: ['Instant', 'Sorcery'], untilNext: true, group: true } }] }),
    X('−X: Chandra deals X damage to each of up to two targets.', { target: 'any', upTo: 2, do: [{ damage: { forEach: 'X' } }] }),
  ] },

  // −7: the emblem's two rules are read in turns.js (untap step, draw step)
  'Teferi, Who Slows the Sunset': { status: 'full', activated: [
    L(1, '+1: Choose up to one target artifact, up to one target creature, and up to one target land. Untap the chosen permanents you control. Tap the chosen permanents you don’t control. You gain 2 life.', { target: 'artifact|creature|land', upTo: 3, do: [{ teferiTapUntap: true }, { gainLife: 2 }] }),
    L(-2, '−2: Look at the top three cards of your library. Put one of them into your hand and the rest on the bottom of your library in any order.', { do: [{ dig: { n: 3, kinds: [], to: 'hand', rest: 'bottom', must: true } }] }),
    L(-7, '−7: You get an emblem with “Untap all permanents you control during each opponent’s untap step” and “You draw a card during each opponent’s draw step.”', { do: [emblem('Untap all permanents you control during each opponent’s untap step. You draw a card during each opponent’s draw step.', { static: [{ untapOnOpponentsTurns: true }, { drawOnOpponentsDraw: true }] })] }),
  ] },

  // ---- Duet batch 13
  // −8: the emblem's trigger is a 'yoursHitPlayer' one (triggers.js reads emblems for it); life lost this turn: p.lifeLostThisTurn
  'Lolth, Spider Queen': { status: 'full', triggers: [{ on: 'creatureYouControlDies', text: 'Whenever a creature you control dies, put a loyalty counter on Lolth.', do: [{ addCounter: { n: 1, kind: 'loyalty' }, to: 'self' }] }], activated: [
    L(0, '0: You draw a card and you lose 1 life.', { do: [{ draw: 1 }, { loseLife: 1, to: 'you' }] }),
    L(-3, '−3: Create two 2/1 black Spider creature tokens with menace and reach.', { do: [{ createToken: { ...token('Spider', [2, 1], ['B'], 'Creature — Spider', ['menace', 'reach']), n: 2 } }] }),
    L(-8, '−8: You get an emblem with “Whenever an opponent is dealt combat damage by one or more creatures you control, if that player lost less than 8 life this turn, they lose life equal to the difference.”', { do: [emblem('Whenever an opponent is dealt combat damage by one or more creatures you control, if that player lost less than 8 life this turn, they lose life equal to the difference.', { triggers: [{ on: 'yoursHitPlayer', opponent: true, text: 'If that player lost less than 8 life this turn, they lose life equal to the difference.', do: [{ lolthDrain: 8 }] }] })] }),
  ] },

  // −5: "outside the game" is the deck's sideboard (none in Commander)
  'Vivien, Arkbow Ranger': { status: 'full', activated: [
    L(1, '+1: Distribute two +1/+1 counters among up to two target creatures. They gain trample until end of turn.', { target: 'creature', upTo: 2, do: [{ distributeCounters: 2 }, { grantKeyword: 'trample' }] }),
    L(-3, '−3: Target creature you control deals damage equal to its power to target creature or planeswalker.', { target: 'creature.you', target2: 'creature|planeswalker', do: [{ bite: 'targets' }] }),
    L(-5, '−5: You may reveal a creature card you own from outside the game and put it into your hand.', { do: [{ wishCreature: true }] }),
  ] },

  // −1: "Pay any amount of mana" is an {X} cost; −7: each artifact you control has the emblem's ability (tapCost: any untapped artifact)
  'Karn, Living Legacy': { status: 'full', activated: [
    L(1, '+1: Create a tapped Powerstone token.', { do: [{ createToken: { kind: 'Powerstone', tapped: true } }] }),
    { ...L(-1, '−1: Pay any amount of mana. Look at that many cards from the top of your library, then put one of those cards into your hand and the rest on the bottom of your library in a random order.', { do: [{ dig: { n: { forEach: 'X' }, kinds: [], to: 'hand', rest: 'bottom', must: true } }] }), cost: '{X}' },
    L(-7, '−7: You get an emblem with “Tap an untapped artifact you control: This emblem deals 1 damage to any target.”', { do: [emblem('Tap an untapped artifact you control: This emblem deals 1 damage to any target.', { static: [{ grantActivated: { cost: '', tapCost: { n: 1, filter: 'artifact.you.untapped' }, target: 'any', text: 'Tap an untapped artifact you control: Karn’s emblem deals 1 damage to any target.', do: [{ damage: 1 }] }, filter: 'artifact.you' }] })] }),
  ] },

  // +1: the ghostform ability is read in triggers.js (GHOSTFORM); −7: castFromHandFree with zones
  'Kaya the Inexorable': { status: 'full', activated: [
    L(1, '+1: Put a ghostform counter on up to one target nontoken creature. It gains “When this creature dies or is put into exile, return it to its owner’s hand and create a 1/1 white Spirit creature token with flying.”', { target: 'creature.nontoken', upTo: 1, do: [{ ghostform: true }] }),
    L(-3, '−3: Exile target nonland permanent.', { target: 'permanent.nonland', do: [{ exile: true }] }),
    L(-7, '−7: You get an emblem with “At the beginning of your upkeep, you may cast a legendary spell from your hand, from your graveyard, or from among cards you own in exile without paying its mana cost.”', { do: [emblem('At the beginning of your upkeep, you may cast a legendary spell from your hand, from your graveyard, or from among cards you own in exile without paying its mana cost.', { triggers: [{ on: 'yourUpkeep', text: 'You may cast a legendary spell from your hand, from your graveyard, or from among cards you own in exile without paying its mana cost.', do: [{ castFromHandFree: { zones: ['hand', 'graveyard', 'exile'], legendary: true, prompt: 'cast a legendary spell from your hand, graveyard or exile without paying its mana cost?' } }] }] })] }),
  ] },

  // +1: noncombat damage is watched too (effects.js noteDealt records it)
  'Niko Aris': { status: 'full', triggers: [{ on: 'etb', text: 'When Niko Aris enters, create X Shard tokens.', do: [{ createToken: { kind: 'Shard', n: { forEach: 'X' } } }] }], activated: [
    L(1, '+1: Up to one target creature you control can’t be blocked this turn. Whenever that creature deals damage this turn, return it to its owner’s hand.', { target: 'creature.you', upTo: 1, do: [{ nikoUnblockable: true }] }),
    L(-1, '−1: Niko Aris deals 2 damage to target tapped creature for each card you’ve drawn this turn.', { target: 'creature.tapped', do: [{ damage: { forEach: 'cardsDrawnThisTurn', times: 2 } }] }),
    L(-1, '−1: Create a Shard token.', { do: [{ createToken: { kind: 'Shard' } }] }),
  ] },

  'Tevesh Szat, Doom of Fools': { status: 'full', activated: [
    L(2, '+2: Create two 0/1 black Thrull creature tokens.', { do: [{ createToken: { ...token('Thrull', [0, 1], ['B'], 'Creature — Thrull'), n: 2 } }] }),
    L(1, '+1: You may sacrifice another creature or planeswalker. If you do, draw two cards, then draw another card if the sacrificed permanent was a commander.', { do: [{ teveshSacrifice: true }] }),
    L(-10, '−10: Gain control of all commanders. Put all commanders from the command zone onto the battlefield under your control.', { do: [{ takeCommanders: true }] }),
  ] },

  // loyalty: each commander cast from the command zone (p.commanderCasts); 0: combat.js triples it (untilTurn tripleToOpponents)
  'Jeska, Thrice Reborn': { status: 'full', entersWith: { loyalty: { forEach: 'commanderCasts' } }, activated: [
    L(0, '0: Choose target creature. Until your next turn, if that creature would deal combat damage to one of your opponents, it deals triple that damage to that player instead.', { target: 'creature', do: [{ untilYourTurn: { tripleToOpponents: true } }] }),
    X('−X: Jeska deals X damage to each of up to three targets.', { target: 'any', upTo: 3, do: [{ damage: { forEach: 'X' } }] }),
  ] },

  // −7: the emblem's statics are read by statics.js (lands) and mana.js (permanent spells)
  'Wrenn and Realmbreaker': { status: 'full', static: [{ grantMana: 'any', filter: 'land.you' }], activated: [
    L(1, '+1: Up to one target land you control becomes a 3/3 Elemental creature with vigilance, hexproof, and haste until your next turn. It’s still a land.', { target: 'land.you', upTo: 1, do: [{ untilYourTurn: { animate: { pt: [3, 3], types: ['Elemental'], keywords: ['vigilance', 'hexproof', 'haste'] } } }] }),
    L(-2, '−2: Mill three cards. You may put a permanent card from among the milled cards into your hand.', { do: [{ millPick: { n: 3 } }] }),
    L(-7, '−7: You get an emblem with “You may play lands and cast permanent spells from your graveyard.”', { do: [emblem('You may play lands and cast permanent spells from your graveyard.', { static: [{ playLandsFrom: 'graveyard' }, { castPermanentsFromYard: true }] })] }),
  ] },

  // ---- Duet batch 14
  // phasing: phasing.js (it phases in at your next untap step)
  'Kaito Shizuki': { status: 'full', triggers: [{ on: 'yourEndStep', text: 'At the beginning of your end step, if Kaito entered this turn, he phases out.', do: [{ kaitoPhase: true }] }], activated: [
    L(1, '+1: Draw a card. Then discard a card unless you attacked this turn.', { do: [{ draw: 1 }, { discardUnlessAttacked: 1 }] }),
    L(-2, '−2: Create a 1/1 blue Ninja creature token with “This token can’t be blocked.”', { do: [{ createToken: token('Ninja', [1, 1], ['U'], 'Creature — Ninja', ['unblockable'], { text: 'This token can’t be blocked.' }) }] }),
    L(-7, '−7: You get an emblem with “Whenever a creature you control deals combat damage to a player, search your library for a blue or black creature card, put it onto the battlefield, then shuffle.”', { do: [emblem('Whenever a creature you control deals combat damage to a player, search your library for a blue or black creature card, put it onto the battlefield, then shuffle.', { triggers: [{ on: 'combatDamagePlayer', who: 'creature.you', text: 'Search your library for a blue or black creature card, put it onto the battlefield, then shuffle.', do: [{ search: { type: 'Creature', colorsAny: ['U', 'B'], to: 'battlefield' } }] }] })] }),
  ] },

  // −14: restart.js (the game starts again once the ability leaves the stack)
  'Karn Liberated': { status: 'full', activated: [
    L(4, '+4: Target player exiles a card from their hand.', { target: 'player', do: [{ exileCardFromHand: true }] }),
    L(-3, '−3: Exile target permanent.', { target: 'permanent', do: [{ exileWithSelf: true }] }),
    L(-14, '−14: Restart the game, leaving in exile all non-Aura permanent cards exiled with Karn Liberated. Then put those cards onto the battlefield under your control.', { do: [{ karnRestart: true }] }),
  ] },

  // −2: "outside the game" is the deck's sideboard (none in Commander)
  'Karn, the Great Creator': { status: 'full', static: [{ grant: 'noActivate', filter: 'artifact.notYou' }], activated: [
    L(1, '+1: Until your next turn, up to one target noncreature artifact becomes an artifact creature with power and toughness each equal to its mana value.', { target: 'artifact.noncreature', upTo: 1, do: [{ animateByMv: true }] }),
    L(-2, '−2: You may reveal an artifact card you own from outside the game or choose a face-up artifact card you own in exile. Put that card into your hand.', { do: [{ wishArtifact: true }] }),
  ] },

  // any time you could cast an instant, on any player's turn (once each turn)
  'Teferi, Master of Time': { status: 'full', activated: [
    L(1, '+1: Draw a card, then discard a card.', { speed: 'instant', do: [{ draw: 1 }, { discard: 1 }] }),
    L(-3, '−3: Target creature you don’t control phases out.', { speed: 'instant', target: 'creature.notYou', do: [{ phaseOut: true }] }),
    L(-10, '−10: Take two extra turns after this one.', { speed: 'instant', do: [{ extraTurn: true }, { extraTurn: true }] }),
  ] },

  'Ashiok, Nightmare Muse': { status: 'full', activated: [
    L(1, '+1: Create a 2/3 blue and black Nightmare creature token with “Whenever this token attacks or blocks, each opponent exiles the top two cards of their library.”', { do: [{ createToken: token('Nightmare', [2, 3], ['U', 'B'], 'Creature — Nightmare', [], { text: 'Whenever this token attacks or blocks, each opponent exiles the top two cards of their library.', script: { triggers: [
      { on: 'attacks', text: 'Each opponent exiles the top two cards of their library.', do: [{ exileTopEachOpponent: 2 }] },
      { on: 'blocks', text: 'Each opponent exiles the top two cards of their library.', do: [{ exileTopEachOpponent: 2 }] },
    ] } }) }] }),
    L(-3, '−3: Return target nonland permanent to its owner’s hand, then that player exiles a card from their hand.', { target: 'permanent.nonland', do: [{ bounceThenExile: true }] }),
    L(-7, '−7: You may cast up to three spells from among face-up cards your opponents own from exile without paying their mana costs.', { do: [{ castFromHandFree: { zones: ['exile'], opponents: true, count: 3, prompt: 'cast a spell from among face-up cards your opponents own in exile without paying its mana cost?' } }] }),
  ] },

  'Ashiok, Nightmare Weaver': { status: 'full', activated: [
    L(2, '+2: Exile the top three cards of target opponent’s library.', { target: 'opponent', do: [{ exileTopEachOpponent: 3, withSelf: true }] }),
    X('−X: Put a creature card with mana value X exiled with Ashiok onto the battlefield under your control. That creature is a Nightmare in addition to its other types.', { do: [{ reanimateExiledX: 'Nightmare' }] }),
    L(-10, '−10: Exile all cards from all opponents’ hands and graveyards.', { do: [{ exileOpponentsHandsYards: true }] }),
  ] },

  'Chandra Ablaze': { status: 'full', activated: [
    L(1, '+1: Discard a card. If a red card is discarded this way, Chandra Ablaze deals 4 damage to any target.', { target: 'any', do: [{ discardRedBurn: 4 }] }),
    L(-2, '−2: Each player discards their hand, then draws three cards.', { do: [{ discardHandsDraw: 3 }] }),
    L(-7, '−7: Cast any number of red instant and/or sorcery cards from your graveyard without paying their mana costs.', { do: [{ castFromHandFree: { zones: ['graveyard'], colors: ['R'], kinds: ['Instant', 'Sorcery'], count: 99, prompt: 'cast a red instant or sorcery card from your graveyard without paying its mana cost?' } }] }),
  ] },

  // the trigger: triggers.js sees loyalty counters come off (paid as a cost or taken by damage)
  'Chandra, Fire Artisan': { status: 'full', triggers: [{ on: 'loyaltyRemoved', target: 'opponent|planeswalker', text: 'Whenever one or more loyalty counters are removed from Chandra, Fire Artisan, she deals that much damage to target opponent or planeswalker.', do: [{ damage: { forEach: 'eventN' } }] }], activated: [
    L(1, '+1: Exile the top card of your library. You may play it this turn.', { do: [{ impulse: 1 }] }),
    L(-7, '−7: Exile the top seven cards of your library. You may play them this turn.', { do: [{ impulse: 7 }] }),
  ] },

  // ---- Duet batch 15
  'Nicol Bolas, the Ravager': { status: 'full',
    triggers: [{ on: 'etb', text: 'When Nicol Bolas enters, each opponent discards a card.', do: [{ discard: 1, to: 'eachOpponent' }] }],
    activated: [{ cost: '{4}{U}{B}{R}', speed: 'sorcery', text: '{4}{U}{B}{R}: Exile Nicol Bolas, then return him to the battlefield transformed under his owner’s control. Activate only as a sorcery.', do: [{ exileReturnTransformed: true }] }],
  },
  'Nicol Bolas, the Arisen': { status: 'full', activated: [
    L(2, '+2: Draw two cards.', { do: [{ draw: 2 }] }),
    L(-3, '−3: Nicol Bolas deals 10 damage to target creature or planeswalker.', { target: 'creature|planeswalker', do: [{ damage: 10 }] }),
    L(-4, '−4: Put target creature or planeswalker card from a graveyard onto the battlefield under your control.', { target: 'card.creature or card.planeswalker', do: [{ reanimate: true }] }),
    L(-12, '−12: Exile all but the bottom card of target player’s library.', { target: 'player', do: [{ exileAllButBottom: true }] }),
  ] },

  'Mila, Crafty Companion': { status: 'full', triggers: [
    { on: 'opponentAttacksYourPlaneswalkers', text: 'Whenever an opponent attacks one or more planeswalkers you control, put a loyalty counter on each planeswalker you control.', do: [{ loyaltyOnEachYours: 1 }] },
    { on: 'becomesTargetOfOpponent', who: 'permanent.you', may: true, text: 'Whenever a permanent you control becomes the target of a spell or ability an opponent controls, you may draw a card.', do: [{ draw: 1 }] },
  ] },
  'Lukka, Wayward Bonder': { status: 'full', activated: [
    L(1, '+1: You may discard a card. If you do, draw a card. If a creature card was discarded this way, draw two cards instead.', { do: [{ lukkaLoot: true }] }),
    L(-2, '−2: Return target creature card from your graveyard to the battlefield. It gains haste. Exile it at the beginning of your next upkeep.', { target: 'card.creature.yourGraveyard', do: [{ reanimateUntilUpkeep: true }] }),
    L(-7, '−7: You get an emblem with “Whenever a creature you control enters, it deals damage equal to its power to any target.”', { do: [emblem('Whenever a creature you control enters, it deals damage equal to its power to any target.', { triggers: [{ on: 'creatureEnters', filter: 'you', target: 'any', text: 'A creature you control entered: it deals damage equal to its power to any target.', do: [{ enteredDeals: 'power' }] }] })] }),
  ] },

  'Valki, God of Lies': { status: 'full',
    triggers: [{ on: 'etb', text: 'When Valki enters, each opponent reveals their hand. For each opponent, exile a creature card they revealed this way until Valki leaves the battlefield.', do: [{ handPick: { cards: { types: ['Creature'] }, then: 'exileUntil' }, to: 'eachOpponent' }] }],
    activated: [{ cost: '{X}', text: '{X}: Choose a creature card exiled with Valki with mana value X. Valki becomes a copy of that card.', do: [{ valkiCopy: true }] }],
  },
  'Tibalt, Cosmic Impostor': { status: 'full',
    triggers: [{ on: 'etb', text: 'As Tibalt enters, you get an emblem with “You may play cards exiled with Tibalt, Cosmic Impostor, and you may spend mana as though it were mana of any color to cast those spells.”', do: [emblem('You may play cards exiled with Tibalt, Cosmic Impostor, and you may spend mana as though it were mana of any color to cast those spells.')] }],
    activated: [
      L(2, '+2: Exile the top card of each player’s library.', { do: [{ tibaltExile: 'eachLibraryTop' }] }),
      L(-3, '−3: Exile target artifact or creature.', { target: 'artifact|creature', do: [{ tibaltExile: 'target' }] }),
      L(-8, '−8: Exile all graveyards. Add {R}{R}{R}.', { do: [{ tibaltExile: 'graveyards' }, { addMana: '{R}{R}{R}' }] }),
    ],
  },

  'Davriel, Rogue Shadowmage': { status: 'full',
    triggers: [{ on: 'opponentUpkeep', text: 'At the beginning of each opponent’s upkeep, if that player has one or fewer cards in hand, Davriel deals 2 damage to them.', do: [{ stingSmallHand: { n: 2, le: 1 } }] }],
    activated: [L(-1, '−1: Target player discards a card.', { target: 'player', do: [{ discard: 1, to: 'target' }] })],
  },

  "Elspeth, Sun's Nemesis": { status: 'full', activated: [
    L(-1, '−1: Up to two target creatures you control each get +2/+1 until end of turn.', { target: 'creature.you', upTo: 2, do: [{ pump: [2, 1] }] }),
    L(-2, '−2: Create two 1/1 white Human Soldier creature tokens.', { do: [{ createToken: { ...token('Human Soldier', [1, 1], ['W'], 'Creature — Human Soldier'), n: 2 } }] }),
    L(-3, '−3: You gain 5 life.', { do: [{ gainLife: 5 }] }),
  ] },

  "Huatli, the Sun's Heart": { status: 'full', static: [{ assignToughness: true }], activated: [
    L(-3, '−3: You gain life equal to the greatest toughness among creatures you control.', { do: [{ gainGreatestToughness: true }] }),
  ] },

  'Jace, the Perfected Mind': { status: 'full', activated: [
    L(1, '+1: Until your next turn, up to one target creature gets -3/-0.', { target: 'creature', upTo: 1, do: [{ untilYourTurn: { pump: [-3, 0] } }] }),
    L(-2, '−2: Target player mills three cards. Then if a graveyard has twenty or more cards in it, you draw three cards. Otherwise, you draw a card.', { target: 'player', do: [{ mill: 3, to: 'target' }, { drawIfAnyGraveyard: { at: 20, many: 3, few: 1 } }] }),
    X('−X: Target player mills three times X cards.', { target: 'player', do: [{ millTimesX: 3 }] }),
  ] },

  'Jaya, Venerated Firemage': { status: 'full', static: [{ redSourcePlus: 1 }], activated: [
    L(-2, '−2: Jaya deals 2 damage to any target.', { target: 'any', do: [{ damage: 2 }] }),
  ] },
  // ---- Duet batch 16
  'Liliana, Dreadhorde General': { status: 'full',
    triggers: [{ on: 'dies', who: 'creature.you', text: 'Whenever a creature you control dies, draw a card.', do: [{ draw: 1 }] }],
    activated: [
      L(1, '+1: Create a 2/2 black Zombie creature token.', { do: [{ createToken: token('Zombie', [2, 2], ['B'], 'Creature — Zombie') }] }),
      L(-4, '−4: Each player sacrifices two creatures of their choice.', { do: [{ sacrificeEach: { filter: 'creature', n: 2, label: 'creature' }, to: 'eachPlayer' }] }),
      L(-9, '−9: Each opponent chooses a permanent they control of each permanent type and sacrifices the rest.', { do: [{ keepOnePerType: true }] }),
    ] },
  'Lukka, Bound to Ruin': { status: 'full', activated: [
    L(1, '+1: Add {R}{G}. Spend this mana only to cast creature spells or activate abilities of creatures.', { do: [{ addMana: '{R}{G}', only: ['Creature'] }] }),
    L(-1, '−1: Create a 3/3 green Phyrexian Beast creature token with toxic 1.', { do: [{ createToken: token('Phyrexian Beast', [3, 3], ['G'], 'Creature — Phyrexian Beast', [], { text: 'Toxic 1', script: { toxic: 1 } }) }] }),
    L(-4, '−4: Lukka deals X damage divided as you choose among any number of target creatures and/or planeswalkers, where X is the greatest power among creatures you control as you activate this ability.', { target: 'creature|planeswalker', upTo: 20, do: [{ greatestPowerSplit: true }] }),
  ] },
  'Nahiri, Heir of the Ancients': { status: 'full', activated: [
    L(1, '+1: Create a 1/1 white Kor Warrior creature token. You may attach an Equipment you control to it.', { do: [{ createToken: token('Kor Warrior', [1, 1], ['W'], 'Creature — Kor Warrior') }, { attachToCreated: true }] }),
    L(-2, '−2: Look at the top six cards of your library. You may reveal a Warrior or Equipment card from among them and put it into your hand. Put the rest on the bottom of your library in a random order.', { do: [{ dig: { n: 6, kinds: [['Warrior'], ['Equipment']], to: 'hand', rest: 'bottom' } }] }),
    L(-3, '−3: Nahiri deals damage to target creature or planeswalker equal to twice the number of Equipment you control.', { target: 'creature|planeswalker', do: [{ damage: { forEach: 'permanent.you.Equipment', times: 2 } }] }),
  ] },
  'Nahiri, Storm of Stone': { status: 'full',
    static: [{ grant: ['first strike'], filter: 'creature.you', if: { yourTurn: true } }, { equipYouLess: 1, if: { yourTurn: true } }],
    activated: [
      X('−X: Nahiri deals X damage to target tapped creature.', { target: 'creature.tapped', do: [{ damage: { forEach: 'X', times: 1 } }] }),
    ] },
  'Nahiri, the Unforgiving': { status: 'full', activated: [
    L(1, '+1: Until your next turn, up to one target creature attacks a player each combat if able.', { target: 'creature', upTo: 1, do: [{ untilYourTurn: { keyword: 'attacksEachCombat' }, to: 'target' }] }),
    L(1, '+1: Discard a card, then draw a card.', { do: [{ discard: 1 }, { draw: 1 }] }),
    L(0, '0: Exile target creature or Equipment card with mana value less than Nahiri’s loyalty from your graveyard. Create a token that’s a copy of it. That token gains haste. Exile it at the beginning of the next end step.', { do: [{ nahiriCopy: true }] }),
  ] },
  'Oko, Thief of Crowns': { status: 'full', activated: [
    L(2, '+2: Create a Food token.', { do: [{ createToken: { kind: 'Food' } }] }),
    L(1, '+1: Target artifact or creature loses all abilities and becomes a green Elk creature with base power and toughness 3/3.', { target: 'artifact|creature', do: [{ elk: true }] }),
    L(-5, '−5: Exchange control of target artifact or creature you control and target creature an opponent controls with power 3 or less.', { target: 'artifact|creature.you', target2: 'creature.notYou.powerLe3', do: [{ exchangeControl: true }] }),
  ] },
  "Kaya, Spirits' Justice": { status: 'full',
    triggers: [{ on: 'yourCreaturesExiled', batch: true, target: 'permanent.you.token', text: 'Whenever one or more creatures you control and/or creature cards in your graveyard are put into exile, you may choose a creature card from among them. Until end of turn, target token you control becomes a copy of it, except it has flying.', do: [{ kayaCopy: true }] }],
    activated: [
      L(2, '+2: Surveil 2, then exile a card from a graveyard.', { do: [{ surveil: 2 }, { exileFromAGraveyard: true }] }),
      L(1, '+1: Create a 1/1 white and black Spirit creature token with flying.', { do: [{ createToken: token('Spirit', [1, 1], ['W', 'B'], 'Creature — Spirit', ['flying']) }] }),
      L(-2, '−2: Exile target creature you control. For each other player, exile up to one target creature that player controls.', { target: 'creature', upTo: 8, do: [{ kayaExile: true }] }),
    ] },
  'Kaya, Intangible Slayer': { status: 'full', activated: [
    L(2, '+2: Each opponent loses 3 life and you gain 3 life.', { do: [{ loseLife: 3, to: 'eachOpponent' }, { gainLife: 3 }] }),
    L(0, '0: You draw two cards. Then each opponent may scry 1.', { do: [{ draw: 2 }, { opponentsScry: 1 }] }),
    L(-3, '−3: Exile target creature or enchantment. If it wasn’t an Aura, create a token that’s a copy of it, except it’s a 1/1 white Spirit creature with flying in addition to its other types.', { target: 'creature|enchantment', do: [{ kayaSpirit: true }] }),
  ] },

  // ---- Duet batch 17
  'Ashiok, Wicked Manipulator': { status: 'full', static: [{ payLifeExile: true }], activated: [
    L(1, '+1: Look at the top two cards of your library. Exile one of them and put the other into your hand.', { do: [{ ashiokLook: true }] }),
    L(-2, '−2: Create two 1/1 black Nightmare creature tokens with “At the beginning of combat on your turn, if a card was put into exile this turn, put a +1/+1 counter on this token.”', { do: [{ createToken: { ...token('Nightmare', [1, 1], ['B'], 'Creature — Nightmare', [], { text: 'At the beginning of combat on your turn, if a card was put into exile this turn, put a +1/+1 counter on this token.', script: { triggers: [{ on: 'yourCombat', if: 'exiledThisTurn', text: 'At the beginning of combat on your turn, if a card was put into exile this turn, put a +1/+1 counter on this token.', do: [{ addCounter: 1, to: 'self' }] }] } }), n: 2 } }] }),
    L(-7, '−7: Target player exiles the top X cards of their library, where X is the total mana value of cards you own in exile.', { target: 'player', do: [{ exileTopByExiledMv: true }] }),
  ] },
  'Kaito, Dancing Shadow': { status: 'full', triggers: [{ on: 'creaturesYouControlHitPlayer', text: 'Whenever one or more creatures you control deal combat damage to a player, you may return one of them to its owner’s hand. If you do, you may activate loyalty abilities of Kaito twice this turn rather than only once.', do: [{ kaitoReturn: true }] }], activated: [
    L(1, '+1: Up to one target creature can’t attack or block until your next turn.', { target: 'creature', upTo: 1, do: [{ untilYourTurn: { cantAttack: true } }, { untilYourTurn: { keyword: 'cantBlock' } }] }),
    L(0, '0: Draw a card.', { do: [{ draw: 1 }] }),
    L(-2, '−2: Create a 2/2 colorless Drone artifact creature token with deathtouch and “When this token leaves the battlefield, each opponent loses 2 life and you gain 2 life.”', { do: [{ createToken: token('Drone', [2, 2], [], 'Artifact Creature — Drone', ['deathtouch'], { text: 'Deathtouch\nWhen this token leaves the battlefield, each opponent loses 2 life and you gain 2 life.', script: { triggers: [{ on: 'leaves', text: 'When this token leaves the battlefield, each opponent loses 2 life and you gain 2 life.', do: [{ loseLife: 2, to: 'eachOpponent' }, { gainLife: 2 }] }] } }) }] }),
  ] },
  'Nissa of Shadowed Boughs': { status: 'full', triggers: [{ on: 'landYouControlEnters', text: 'Landfall — Whenever a land you control enters, put a loyalty counter on Nissa.', do: [{ addCounter: { n: 1, kind: 'loyalty' }, to: 'self' }] }], activated: [
    L(1, '+1: Untap target land you control. You may have it become a 3/3 Elemental creature with haste and menace until end of turn. It’s still a land.', { target: 'land.you', do: [{ untapAll: true, to: 'target' }, { may: { prompt: 'have it become a 3/3 Elemental creature with haste and menace until end of turn?', do: [{ animate: { pt: [3, 3], types: ['Elemental'], keywords: ['haste', 'menace'] }, to: 'target' }] } }] }),
    L(-5, '−5: You may put a creature card with mana value less than or equal to the number of lands you control onto the battlefield from your hand or graveyard with two +1/+1 counters on it.', { do: [{ nissaPut: true }] }),
  ] },
  'Nissa Revane': { status: 'full', activated: [
    L(1, '+1: Search your library for a card named Nissa’s Chosen, put it onto the battlefield, then shuffle.', { do: [{ search: { named: "Nissa's Chosen", to: 'battlefield' } }] }),
    L(1, '+1: You gain 2 life for each Elf you control.', { do: [{ gainLife: { forEach: 'permanent.you.Elf', times: 2 } }] }),
    L(-7, '−7: Search your library for any number of Elf creature cards, put them onto the battlefield, then shuffle.', { do: [{ search: { type: 'Creature Elf', n: 99, to: 'battlefield' } }] }),
  ] },
  'Nissa, Ascended Animist': { status: 'full', activated: [
    L(1, '+1: Create an X/X green Phyrexian Horror creature token, where X is Nissa’s loyalty.', { do: [{ horrorByLoyalty: true }] }),
    L(-1, '−1: Destroy target artifact or enchantment.', { target: 'artifact|enchantment', do: [{ destroy: true }] }),
    L(-7, '−7: Until end of turn, creatures you control get +1/+1 for each Forest you control and gain trample.', { do: [{ pumpPerForest: true }] }),
  ] },
  'Ob Nixilis, the Adversary': { status: 'full', triggers: [{ on: 'castSelf', text: 'Casualty X. The copy isn’t legendary and has starting loyalty X.', do: [{ casualtyCopy: { loyalty: true } }] }], activated: [
    L(1, '+1: Each opponent loses 2 life unless they discard a card. If you control a Demon or Devil, you gain 2 life.', { do: [{ discardOrLose: { times: 1, life: 2 } }, { gainIfControl: { n: 2, filters: ['permanent.you.Demon', 'permanent.you.Devil'] } }] }),
    L(-2, '−2: Create a 1/1 red Devil creature token with “When this token dies, it deals 1 damage to any target.”', { do: [{ createToken: token('Devil', [1, 1], ['R'], 'Creature — Devil', [], { text: 'When this token dies, it deals 1 damage to any target.', script: { triggers: [{ on: 'dies', target: 'any', text: 'When this token dies, it deals 1 damage to any target.', do: [{ damage: 1 }] }] } }) }] }),
    L(-7, '−7: Target player draws seven cards and loses 7 life.', { target: 'player', do: [{ draw: 7, to: 'target' }, { loseLife: 7, to: 'target' }] }),
  ] },
  'Oko, the Ringleader': { status: 'full', triggers: [{ on: 'yourCombat', target: 'creature.you', upTo: 1, text: 'At the beginning of combat on your turn, Oko becomes a copy of up to one target creature you control until end of turn, except he has hexproof.', do: [{ becomeCopy: { until: 'eot', keywords: ['hexproof'] }, to: 'self', of: 'target' }] }], activated: [
    L(1, '+1: Draw two cards. If you’ve committed a crime this turn, discard a card. Otherwise, discard two cards.', { do: [{ draw: 2 }, { discard: 1, onlyIf: 'crime' }, { discard: 2, onlyIf: 'noCrime' }] }),
    L(-1, '−1: Create a 3/3 green Elk creature token.', { do: [{ createToken: token('Elk', [3, 3], ['G'], 'Creature — Elk') }] }),
    L(-5, '−5: For each other nonland permanent you control, create a token that’s a copy of that permanent.', { do: [{ copyToken: 1, to: 'all:permanent.you.other.nonland' }] }),
  ] },
  'Quintorius Kand': { status: 'full', triggers: [{ on: 'youCastFromExile', text: 'Whenever you cast a spell from exile, Quintorius Kand deals 2 damage to each opponent and you gain 2 life.', do: [{ damage: 2, to: 'eachOpponent' }, { gainLife: 2 }] }], activated: [
    L(1, '+1: Create a 3/2 red and white Spirit creature token.', { do: [{ createToken: token('Spirit', [3, 2], ['R', 'W'], 'Creature — Spirit') }] }),
    L(-3, '−3: Discover 4.', { do: [{ discover: 4 }] }),
    L(-6, '−6: Exile any number of target cards from your graveyard. Add {R} for each card exiled this way. You may play those cards this turn.', { do: [{ exileYardForMana: true }] }),
  ] },


  // ---- Duet batch 18
  'Ral, Storm Conduit': { status: 'full', triggers: [
    { on: 'youCastSpell', spell: ['spell.Instant', 'spell.Sorcery'], target: 'opponent|planeswalker', text: 'Whenever you cast or copy an instant or sorcery spell, Ral deals 1 damage to target opponent or planeswalker.', do: [{ damage: 1 }] },
    { on: 'youCopySpell', spell: ['spell.Instant', 'spell.Sorcery'], target: 'opponent|planeswalker', text: 'Whenever you cast or copy an instant or sorcery spell, Ral deals 1 damage to target opponent or planeswalker.', do: [{ damage: 1 }] },
  ], activated: [
    L(2, '+2: Scry 1.', { do: [{ scry: 1 }] }),
    L(-2, '−2: When you next cast an instant or sorcery spell this turn, copy that spell. You may choose new targets for the copy.', { do: [{ nextSpellCopy: true }] }),
  ] },

  'Rowan, Scholar of Sparks': { status: 'full', static: [{ costLess: 1, spells: 'Instant|Sorcery' }], activated: [
    L(1, '+1: Rowan deals 1 damage to each opponent. If you’ve drawn three or more cards this turn, she deals 3 damage to each opponent instead.', { do: [{ rowanPing: true }] }),
    L(-4, '−4: You get an emblem with “Whenever you cast an instant or sorcery spell, you may pay {2}. If you do, copy that spell. You may choose new targets for the copy.”', { do: [emblem('Whenever you cast an instant or sorcery spell, you may pay {2}. If you do, copy that spell. You may choose new targets for the copy.', { triggers: [{ on: 'youCastSpell', spell: ['spell.Instant', 'spell.Sorcery'], text: 'You may pay {2}. If you do, copy that spell. You may choose new targets for the copy.', do: [{ mayPay: '{2}', mark: 'paid' }, { copyEventSpellN: 1, ifMarked: 'paid' }] }] })] }),
  ] },
  'Will, Scholar of Frost': { status: 'full', static: [{ costLess: 1, spells: 'Instant|Sorcery' }], activated: [
    L(1, '+1: Up to one target creature has base power and toughness 0/2 until your next turn.', { target: 'creature', upTo: 1, do: [{ untilYourTurn: { animate: { pt: [0, 2] } }, to: 'target' }] }),
    L(-3, '−3: Draw two cards.', { do: [{ draw: 2 }] }),
    L(-7, '−7: Exile up to five target permanents. For each permanent exiled this way, its controller creates a 4/4 blue and red Elemental creature token.', { target: 'permanent', upTo: 5, do: [{ exileForElementals: token('Elemental', [4, 4], ['U', 'R'], 'Creature — Elemental') }] }),
  ] },

  'Saheeli, Filigree Master': { status: 'full', activated: [
    L(1, '+1: Scry 1. You may tap an untapped artifact you control. If you do, draw a card.', { do: [{ scry: 1 }, { tapArtifactDraw: true }] }),
    L(-2, '−2: Create two 1/1 colorless Thopter artifact creature tokens with flying. They gain haste until end of turn.', { do: [{ createToken: { ...token('Thopter', [1, 1], [], 'Artifact Creature — Thopter', ['flying']), n: 2, tempKeywords: ['haste'] } }] }),
    L(-4, '−4: You get an emblem with “Artifact creatures you control get +1/+1” and “Artifact spells you cast cost {1} less to cast.”', { do: [emblem('Artifact creatures you control get +1/+1. Artifact spells you cast cost {1} less to cast.', { static: [{ anthem: [1, 1], filter: 'creature.you.Artifact' }, { costLess: 1, spells: 'Artifact' }] })] }),
  ] },

  'Teferi, Temporal Pilgrim': { status: 'full', triggers: [{ on: 'youDraw', text: 'Whenever you draw a card, put a loyalty counter on Teferi.', do: [{ addCounter: { n: 1, kind: 'loyalty' }, to: 'self' }] }], activated: [
    L(0, '0: Draw a card.', { do: [{ draw: 1 }] }),
    L(-2, '−2: Create a 2/2 blue Spirit creature token with vigilance and “Whenever you draw a card, put a +1/+1 counter on this token.”', { do: [{ createToken: token('Spirit', [2, 2], ['U'], 'Creature — Spirit', ['vigilance'], { text: 'Vigilance\nWhenever you draw a card, put a +1/+1 counter on this token.', script: { triggers: [{ on: 'youDraw', text: 'Whenever you draw a card, put a +1/+1 counter on this token.', do: [{ addCounter: 1, to: 'self' }] }] } }) }] }),
    L(-12, '−12: Target opponent chooses a permanent they control and returns it to its owner’s hand. Then they shuffle each nonland permanent they control into its owner’s library.', { target: 'opponent', do: [{ teferiReset: true }] }),
  ] },

  'Tezzeret, Master of the Bridge': { status: 'full', static: [{ costLess: 'perArtifact', spells: 'Creature|Planeswalker' }], activated: [
    L(2, '+2: Tezzeret deals X damage to each opponent, where X is the number of artifacts you control. You gain X life.', { do: [{ damage: { forEach: 'artifact.you' }, to: 'eachOpponent' }, { gainLife: { forEach: 'artifact.you' } }] }),
    L(-3, '−3: Return target artifact card from your graveyard to your hand.', { target: 'card.yourGraveyard.Artifact', do: [{ toHand: true }] }),
    L(-8, '−8: Exile the top ten cards of your library. Put all artifact cards from among them onto the battlefield.', { do: [{ exileTopArtifactsIn: 10 }] }),
  ] },

  'Tyvar, Jubilant Brawler': { status: 'full', static: [{ activateAsThoughHaste: true }], activated: [
    L(1, '+1: Untap up to one target creature.', { target: 'creature', upTo: 1, do: [{ tap: false, to: 'target' }] }),
    L(-2, '−2: Mill three cards, then you may return a creature card with mana value 2 or less from your graveyard to the battlefield.', { do: [{ mill: 3 }, { may: { prompt: 'return a creature card with mana value 2 or less from your graveyard to the battlefield?', do: [{ fromGraveyard: { cards: { any: ['Creature'], mvLe: 2 }, to: 'battlefield' } }] } }] }),
  ] },

  'Vraska, Swarm\'s Eminence': { status: 'full', triggers: [{ on: 'yourDeathtouchHits', text: 'Whenever a creature you control with deathtouch deals damage to a player or planeswalker, put a +1/+1 counter on that creature.', do: [{ addCounter: 1, to: 'eventObject' }] }], activated: [
    L(-2, '−2: Create a 1/1 black Assassin creature token with deathtouch and “Whenever this token deals damage to a planeswalker, destroy that planeswalker.”', { do: [{ createToken: token('Assassin', [1, 1], ['B'], 'Creature — Assassin', ['deathtouch'], { text: 'Deathtouch\nWhenever this token deals damage to a planeswalker, destroy that planeswalker.', script: { triggers: [{ on: 'selfHitsWalker', text: 'Whenever this token deals damage to a planeswalker, destroy that planeswalker.', do: [{ destroyHitWalker: true }] }] } }) }] }),
  ] },

  'Ajani Resolute': { status: 'full', triggers: [{ on: 'youGainLife', text: 'Whenever you gain life, put a loyalty counter on Ajani.', do: [{ addCounter: { n: 1, kind: 'loyalty' }, to: 'self' }] }], activated: [
    L(0, '0: You gain 1 life.', { do: [{ gainLife: 1 }] }),
    L(-4, '−4: Create a 2/2 white Cat Soldier creature token named Ajani’s Pridemate with “Whenever you gain life, put a +1/+1 counter on this token.”', { do: [{ createToken: token('Ajani’s Pridemate', [2, 2], ['W'], 'Creature — Cat Soldier', [], { text: 'Whenever you gain life, put a +1/+1 counter on this token.', script: { triggers: [{ on: 'youGainLife', text: 'Whenever you gain life, put a +1/+1 counter on this token.', do: [{ addCounter: 1, to: 'self' }] }] } }) }] }),
    L(-10, '−10: You get an emblem with “Creatures you control get +2/+2.”', { do: [emblem('Creatures you control get +2/+2.', { static: [{ anthem: [2, 2], filter: 'creature.you' }] })] }),
  ] },


  // ---- Duet batch 19
  'Ajani Unrelenting': { status: 'full', triggers: [{ on: 'youActivateLoyalty', text: 'Whenever you activate a loyalty ability, create a 2/2 colorless Wizard Soldier creature token named Cadet.', do: [{ createToken: token('Cadet', [2, 2], [], 'Creature — Wizard Soldier') }] }], activated: [
    L(1, '+1: Creatures you control get +1/+0 and gain haste until end of turn.', { do: [{ pump: [1, 0], to: 'all:creature.you' }, { grantKeyword: 'haste', to: 'all:creature.you' }] }),
    L(-2, '−2: Discard your hand, then draw a card for each creature you control.', { do: [{ discard: 'hand' }, { draw: { forEach: 'creature.you' } }] }),
    L(-3, '−3: Ajani deals 4 damage to each creature except for tokens you control.', { do: [{ damageAllButYourTokens: 4 }] }),
  ] },

  'Ajani, Outland Chaperone': { status: 'full', activated: [
    L(1, '+1: Create a 1/1 green and white Kithkin creature token.', { do: [{ createToken: token('Kithkin', [1, 1], ['G', 'W'], 'Creature — Kithkin') }] }),
    L(-2, '−2: Ajani deals 4 damage to target tapped creature.', { target: 'creature.tapped', do: [{ damage: 4 }] }),
    L(-8, '−8: Look at the top X cards of your library, where X is your life total. You may put any number of nonland permanent cards with mana value 3 or less from among them onto the battlefield. Then shuffle.', { do: [{ dig: { n: { forEach: 'life' }, kinds: [['Permanent', '!Land']], mvLe: 3, max: 99, to: 'battlefield', rest: 'bottom' } }, { shuffleYours: true }] }),
  ] },

  'Ajani, Valiant Protector': { status: 'full', activated: [
    L(2, '+2: Put two +1/+1 counters on up to one target creature.', { target: 'creature', upTo: 1, do: [{ addCounter: 2 }] }),
    L(1, '+1: Reveal cards from the top of your library until you reveal a creature card. Put that card into your hand and the rest on the bottom of your library in a random order.', { do: [{ revealUntilToHand: ['Creature'] }] }),
    L(-11, '−11: Put X +1/+1 counters on target creature, where X is your life total. That creature gains trample until end of turn.', { target: 'creature', do: [{ addCounter: { forEach: 'life' } }, { grantKeyword: 'trample' }] }),
  ] },

  'Ajani, Wise Counselor': { status: 'full', activated: [
    L(2, '+2: You gain 1 life for each creature you control.', { do: [{ gainLife: { forEach: 'creature.you' } }] }),
    L(-3, '−3: Creatures you control get +2/+2 until end of turn.', { do: [{ pump: [2, 2], to: 'all:creature.you' }] }),
    L(-9, '−9: Put X +1/+1 counters on target creature, where X is your life total.', { target: 'creature', do: [{ addCounter: { forEach: 'life' } }] }),
  ] },

  'Angrath, Minotaur Pirate': { status: 'full', activated: [
    L(2, '+2: Angrath deals 1 damage to target opponent or planeswalker and each creature that player or that planeswalker’s controller controls.', { target: 'opponent|planeswalker', do: [{ damageTargetAndTheirs: { n: 1, kinds: 'creature' } }] }),
    L(-3, '−3: Return target Pirate card from your graveyard to the battlefield.', { target: 'card.yourGraveyard.Pirate', do: [{ reanimate: true }] }),
    L(-11, '−11: Destroy all creatures target opponent controls. Angrath deals damage to that player equal to their total power.', { target: 'opponent', do: [{ angrathEnd: true }] }),
  ] },

  'Ashiok, Sculptor of Fears': { status: 'full', activated: [
    L(2, '+2: Draw a card. Each player mills two cards.', { do: [{ draw: 1 }, { mill: 2, to: 'eachPlayer' }] }),
    L(-5, '−5: Put target creature card from a graveyard onto the battlefield under your control.', { target: 'card.Creature', do: [{ reanimate: true }] }),
    L(-11, '−11: Gain control of all creatures target opponent controls.', { target: 'opponent', do: [{ stealCreaturesOf: true }] }),
  ] },

  'Basri, Devoted Paladin': { status: 'full', activated: [
    L(1, '+1: Put a +1/+1 counter on up to one target creature. It gains vigilance until end of turn.', { target: 'creature', upTo: 1, do: [{ addCounter: 1 }, { grantKeyword: 'vigilance' }] }),
    L(-1, '−1: Whenever a creature attacks this turn, put a +1/+1 counter on it.', { do: [{ emblemThisTurn: { text: 'Whenever a creature attacks this turn, put a +1/+1 counter on it.', triggers: [{ on: 'creatureAttacks', text: 'Put a +1/+1 counter on the attacking creature.', do: [{ addCounter: 1, to: 'eventObject' }] }] } }] }),
    L(-6, '−6: Creatures you control get +2/+2 and gain flying until end of turn.', { do: [{ pump: [2, 2], to: 'all:creature.you' }, { grantKeyword: 'flying', to: 'all:creature.you' }] }),
  ] },

  'Chandra, Bold Pyromancer': { status: 'full', activated: [
    L(1, '+1: Add {R}{R}. Chandra deals 2 damage to target player.', { target: 'player', do: [{ addMana: '{R}{R}' }, { damage: 2 }] }),
    L(-3, '−3: Chandra deals 3 damage to target creature or planeswalker.', { target: 'creature|planeswalker', do: [{ damage: 3 }] }),
    L(-7, '−7: Chandra deals 10 damage to target player and each creature and planeswalker they control.', { target: 'player', do: [{ damageTargetAndTheirs: { n: 10, kinds: 'creature|planeswalker' } }] }),
  ] },

  // ---- Duet batch 20
  'Chandra, Chill of Compliance': { status: 'full', activated: [
    L(1, '+1: Surveil 1. If you put a noncreature, nonland card into your graveyard this way, put that card into your hand.', { do: [{ surveilKeepSpell: true }] }),
    L(1, '+1: Add {U}. Spend this mana only to cast a noncreature spell.', { do: [{ addMana: '{U}', only: ['!Creature'] }] }),
    X('−X: Tap target artifact or creature. Put X stun counters on it.', { target: 'artifact|creature', do: [{ tap: true }, { addCounter: { n: { forEach: 'X', times: 1 }, kind: 'stun' } }] }),
    L(-6, '−6: You get an emblem with "Whenever you cast a spell, draw a card."', { do: [emblem('Whenever you cast a spell, draw a card.', { triggers: [{ on: 'youCast', text: 'Draw a card.', do: [{ draw: 1 }] }] })] }),
  ] },

  'Chandra, Legacy of Fire': { status: 'full',
    triggers: [{ on: 'yourEndStep', text: 'At the beginning of your end step, Chandra deals X damage to each opponent, where X is the number of planeswalkers you control.', do: [{ damage: { forEach: 'planeswalker.you' }, to: 'eachOpponent' }] }],
    activated: [
      L(1, '+1: Add {R} for each planeswalker you control.', { do: [{ addManaEach: { color: 'R', n: { forEach: 'planeswalker.you' } } }] }),
      L(0, '0: Remove a loyalty counter from each of any number of permanents you control. Exile that many cards from the top of your library. You may play them this turn.', { do: [{ loyaltyForImpulse: true }] }),
    ] },

  'Chandra, Pyrogenius': { status: 'full', activated: [
    L(2, '+2: Chandra deals 2 damage to each opponent.', { do: [{ damage: 2, to: 'eachOpponent' }] }),
    L(-3, '−3: Chandra deals 4 damage to target creature.', { target: 'creature', do: [{ damage: 4 }] }),
    L(-10, '−10: Chandra deals 6 damage to target player or planeswalker and each creature that player or that planeswalker’s controller controls.', { target: 'player|planeswalker', do: [{ damageTargetAndTheirs: { n: 6, kinds: 'creature' } }] }),
  ] },

  'Chandra, Spark Hunter': { status: 'full',
    triggers: [{ on: 'yourCombat', target: 'artifact.you.Vehicle', upTo: 1, text: 'At the beginning of combat on your turn, choose up to one target Vehicle you control. Until end of turn, it becomes an artifact creature and gains haste.', do: [{ becomeCreature: 'target' }, { grantKeyword: 'haste' }] }],
    activated: [
      L(2, '+2: You may sacrifice an artifact or discard a card. If you do, draw a card.', { do: [{ sacOrDiscardDraw: true }] }),
      L(0, '0: Create a 3/2 colorless Vehicle artifact token with crew 1.', { do: [{ createToken: token('Vehicle', [3, 2], [], 'Artifact — Vehicle', ['crew'], { text: 'Crew 1' }) }] }),
      L(-7, '−7: You get an emblem with "Whenever an artifact you control enters, this emblem deals 3 damage to any target."', { do: [emblem('Whenever an artifact you control enters, this emblem deals 3 damage to any target.', { triggers: [{ on: 'etb', who: 'artifact.you', target: 'any', text: 'This emblem deals 3 damage to any target.', do: [{ damage: 3 }] }] })] }),
    ] },

  'Commodore Guff': { status: 'full',
    triggers: [{ on: 'yourEndStep', target: 'planeswalker.you.other', text: 'At the beginning of your end step, put a loyalty counter on another target planeswalker you control.', do: [{ addCounter: { n: 1, kind: 'loyalty' } }] }],
    activated: [
      L(1, '+1: Create a 1/1 red Wizard creature token with "{T}: Add {R}. Spend this mana only to cast a planeswalker spell."', { do: [{ createToken: token('Wizard', [1, 1], ['R'], 'Creature — Wizard', [], { text: '{T}: Add {R}. Spend this mana only to cast a planeswalker spell.' }) }] }),
      L(-3, '−3: You draw X cards and Commodore Guff deals X damage to each opponent, where X is the number of planeswalkers you control.', { do: [{ draw: { forEach: 'planeswalker.you' } }, { damage: { forEach: 'planeswalker.you' }, to: 'eachOpponent' }] }),
    ] },

  'Dihada, Binder of Wills': { status: 'full', activated: [
    L(2, '+2: Up to one target legendary creature gains vigilance, lifelink, and indestructible until your next turn.', { target: 'creature.Legendary', upTo: 1, do: [{ untilYourTurn: { keyword: 'vigilance' } }, { untilYourTurn: { keyword: 'lifelink' } }, { untilYourTurn: { keyword: 'indestructible' } }] }),
    L(-3, '−3: Reveal the top four cards of your library. Put any number of legendary cards from among them into your hand and the rest into your graveyard. Create a Treasure token for each card put into your graveyard this way.', { do: [{ dihadaDig: 4 }] }),
    L(-11, '−11: Gain control of all nonland permanents until end of turn. Untap them. They gain haste until end of turn.', { do: [{ takeAllNonland: true }] }),
  ] },

  'Domri, City Smasher': { status: 'full', activated: [
    L(2, '+2: Creatures you control get +1/+1 and gain haste until end of turn.', { do: [{ pump: [1, 1], to: 'all:creature.you' }, { grantKeyword: 'haste', to: 'all:creature.you' }] }),
    L(-3, '−3: Domri deals 3 damage to any target.', { target: 'any', do: [{ damage: 3 }] }),
    L(-8, '−8: Put three +1/+1 counters on each creature you control. Those creatures gain trample until end of turn.', { do: [{ addCounter: 3, to: 'all:creature.you' }, { grantKeyword: 'trample', to: 'all:creature.you' }] }),
  ] },

  'Dovin, Architect of Law': { status: 'full', activated: [
    L(1, '+1: You gain 2 life and draw a card.', { do: [{ gainLife: 2 }, { draw: 1 }] }),
    L(-1, '−1: Tap target creature. It doesn’t untap during its controller’s next untap step.', { target: 'creature', do: [{ tap: true }, { skipNextUntap: true }] }),
    L(-9, '−9: Tap all permanents target opponent controls. That player skips their next untap step.', { target: 'opponent', do: [{ tapAllSkipUntap: true }] }),
  ] },

  // ---- Duet batch 21
  'Elspeth, Storm Slayer': { status: 'full',
    static: [{ doubleTokens: true }],
    activated: [
      L(1, '+1: Create a 1/1 white Soldier creature token.', { do: [{ createToken: token('Soldier', [1, 1], ['W'], 'Creature — Soldier') }] }),
      L(0, '0: Put a +1/+1 counter on each creature you control. Those creatures gain flying until your next turn.', { do: [{ addCounter: 1, to: 'all:creature.you' }, { untilYourTurn: { keyword: 'flying' }, to: 'all:creature.you' }] }),
      L(-3, '−3: Destroy target creature an opponent controls with mana value 3 or greater.', { target: 'creature.notYou.mv3', do: [{ destroy: true }] }),
    ] },

  'Elspeth, Undaunted Hero': { status: 'full', activated: [
    L(2, '+2: Put a +1/+1 counter on each of up to two target creatures.', { target: 'creature', upTo: 2, do: [{ addCounter: 1 }] }),
    L(-2, '−2: Search your library and/or graveyard for a card named Sunlit Hoplite and put it onto the battlefield. If you search your library this way, shuffle.', { do: [{ fetchNamed: 'Sunlit Hoplite' }] }),
    L(-8, '−8: Until end of turn, creatures you control gain flying and get +X/+X, where X is your devotion to white.', { do: [{ pump: [{ forEach: 'devotion:W' }, { forEach: 'devotion:W' }], to: 'all:creature.you' }, { grantKeyword: 'flying', to: 'all:creature.you' }] }),
  ] },

  'Garruk, Curse Breaker': { status: 'full',
    triggers: [{ on: 'etb', who: 'creature.you.power4', text: 'Whenever a creature you control with power 4 or greater enters, draw a card.', do: [{ draw: 1 }] }],
    activated: [
      L(2, '+2: Untap up to two target lands.', { target: 'land', upTo: 2, do: [{ tap: false }] }),
      L(-3, '−3: Create a 4/4 green Beast creature token with trample.', { do: [{ createToken: token('Beast', [4, 4], ['G'], 'Creature — Beast', ['trample']) }] }),
      L(-4, '−4: Until your next turn, whenever one or more creatures attack one of your opponents, those creatures get +2/+2 and gain trample until end of turn.', { do: [emblem('Until your next turn, whenever one or more creatures attack one of your opponents, those creatures get +2/+2 and gain trample until end of turn.', { untilYourTurn: true, triggers: [{ on: 'creatureAttacks', atYourOpponent: true, text: 'The attacking creature gets +2/+2 and gains trample until end of turn.', do: [{ pump: [2, 2], to: 'eventObject' }, { grantKeyword: 'trample', to: 'eventObject' }] }] })] }),
    ] },

  'Garruk, Veiled Butcher': { status: 'full',
    static: [{ oppCreaturesExiled: true }],
    activated: [
      L(2, '+2: Up to one target creature gets -4/-1 until your next turn.', { target: 'creature', upTo: 1, do: [{ untilYourTurn: { pump: [-4, -1] } }] }),
      L(-2, '−2: Each player sacrifices a creature of their choice. If you sacrificed a creature this way, create a 4/4 green Beast creature token with trample.', { do: [{ sacrificeEach: { filter: 'creature', label: 'creature' }, to: 'eachPlayer' }, { ifYouSacrificed: token('Beast', [4, 4], ['G'], 'Creature — Beast', ['trample']) }] }),
      L(-3, '−3: Each opponent discards two cards. For each opponent who didn’t discard two nonland cards this way, you draw a card.', { do: [{ discardTwoOrDraw: true }] }),
    ] },

  'Gideon, Martial Paragon': { status: 'full', activated: [
    L(2, '+2: Untap all creatures you control. Those creatures get +1/+1 until end of turn.', { do: [{ tap: false, to: 'all:creature.you' }, { pump: [1, 1], to: 'all:creature.you' }] }),
    L(0, '0: Until end of turn, Gideon becomes a 5/5 Human Soldier creature with indestructible that’s still a planeswalker. Prevent all damage that would be dealt to him this turn.', { do: [{ animate: { pt: [5, 5], types: ['Human', 'Soldier'], keywords: ['indestructible'] }, to: 'self' }, { shieldSelf: true }] }),
    L(-10, '−10: Creatures you control get +2/+2 until end of turn. Tap all creatures your opponents control.', { do: [{ pump: [2, 2], to: 'all:creature.you' }, { tap: true, to: 'all:creature.notYou' }] }),
  ] },

  'Gideon, the Oathsworn': { status: 'full',
    triggers: [{ on: 'youAttack', filter: 'creature.nonGideon', atLeast: 2, text: 'Whenever you attack with two or more non-Gideon creatures, put a +1/+1 counter on each of those creatures.', do: [{ addCounter: 1, to: 'all:creature.you.attacking.nonGideon' }] }],
    activated: [
      L(2, '+2: Until end of turn, Gideon becomes a 5/5 white Soldier creature that’s still a planeswalker. Prevent all damage that would be dealt to him this turn.', { do: [{ animate: { pt: [5, 5], types: ['Soldier'], colors: ['W'] }, to: 'self' }, { shieldSelf: true }] }),
      L(-9, '−9: Exile Gideon and each creature your opponents control.', { do: [{ exile: true, to: 'self' }, { exile: true, to: 'all:creature.notYou' }] }),
    ] },

  'Jace, Ingenious Mind-Mage': { status: 'full', activated: [
    L(1, '+1: Draw a card.', { do: [{ draw: 1 }] }),
    L(1, '+1: Untap all creatures you control.', { do: [{ tap: false, to: 'all:creature.you' }] }),
    L(-9, '−9: Gain control of up to three target creatures.', { target: 'creature', upTo: 3, do: [{ gainControl: true }] }),
  ] },

  'Liliana, Death Mage': { status: 'full', activated: [
    L(1, '+1: Return up to one target creature card from your graveyard to your hand.', { target: 'card.yourGraveyard.Creature', upTo: 1, do: [{ toHand: true }] }),
    L(-3, '−3: Destroy target creature. Its controller loses 2 life.', { target: 'creature', do: [{ destroy: true }, { loseLife: 2, to: 'targetController' }] }),
    L(-7, '−7: Target opponent loses 2 life for each creature card in their graveyard.', { target: 'opponent', do: [{ loseLife: { forEach: 'targetGraveyardCreatures', times: 2 }, to: 'target' }] }),
  ] },


  // ---- Duet batch 22
  'Jared Carthalion': { status: 'full', activated: [
    L(1, '+1: Create a 3/3 Kavu creature token with trample that’s all colors.', { do: [{ createToken: token('Kavu', [3, 3], ['W', 'U', 'B', 'R', 'G'], 'Creature — Kavu', ['trample']) }] }),
    L(-3, '−3: Choose up to two target creatures. For each of them, put a number of +1/+1 counters on it equal to the number of colors it is.', { target: 'creature', upTo: 2, do: [{ countersByColors: true }] }),
    L(-6, '−6: Return target multicolored card from your graveyard to your hand. If that card was all colors, draw a card and create two Treasure tokens.', { target: 'card.yourGraveyard.multicolored', do: [{ jaredReturn: true }] }),
  ] },

  'Liliana, the Necromancer': { status: 'full', activated: [
    L(1, '+1: Target player loses 2 life.', { target: 'player', do: [{ loseLife: 2, to: 'target' }] }),
    L(-1, '−1: Return target creature card from your graveyard to your hand.', { target: 'card.yourGraveyard.Creature', do: [{ toHand: true }] }),
    L(-7, '−7: Destroy up to two target creatures. Put up to two creature cards from graveyards onto the battlefield under your control.', { target: 'creature', upTo: 2, do: [{ destroy: true }, { reanimateAnyTwo: 2 }] }),
  ] },

  'Mu Yanling': { status: 'full', activated: [
    L(2, '+2: Target creature can’t be blocked this turn.', { target: 'creature', do: [{ grantKeyword: 'unblockable' }] }),
    L(-3, '−3: Draw two cards.', { do: [{ draw: 2 }] }),
    L(-10, '−10: Tap all creatures your opponents control. You take an extra turn after this one.', { do: [{ tap: true, to: 'all:creature.notYou' }, { extraTurn: true }] }),
  ] },

  'Mu Yanling, Celestial Wind': { status: 'full', activated: [
    L(1, '+1: Until your next turn, up to one target creature gets -5/-0.', { target: 'creature', upTo: 1, do: [{ untilYourTurn: { pump: [-5, 0] } }] }),
    L(-3, '−3: Return up to two target creatures to their owners’ hands.', { target: 'creature', upTo: 2, do: [{ toHand: true }] }),
    L(-7, '−7: Creatures you control with flying get +5/+5 until end of turn.', { do: [{ pump: [5, 5], to: 'all:creature.you.flying' }] }),
  ] },

  'Nicol Bolas, the Deceiver': { status: 'full', activated: [
    L(3, '+3: Each opponent loses 3 life unless that player sacrifices a nonland permanent of their choice or discards a card.', { do: [{ bolasDeceiver: 3 }] }),
    L(-3, '−3: Destroy target creature. Draw a card.', { target: 'creature', do: [{ destroy: true }, { draw: 1 }] }),
    L(-11, '−11: Nicol Bolas deals 7 damage to each opponent. You draw seven cards.', { do: [{ damage: 7, to: 'eachOpponent' }, { draw: 7 }] }),
  ] },

  'Nissa, Genesis Mage': { status: 'full', activated: [
    L(2, '+2: Untap up to two target creatures and up to two target lands.', { target: 'creature|land', upTo: 4, do: [{ untapTwoAndTwo: true }] }),
    L(-3, '−3: Target creature gets +5/+5 until end of turn.', { target: 'creature', do: [{ pump: [5, 5] }] }),
    L(-10, '−10: Look at the top ten cards of your library. You may put any number of creature and/or land cards from among them onto the battlefield. Put the rest on the bottom of your library in a random order.', { do: [{ dig: { n: 10, kinds: [['Creature'], ['Land']], max: 99, to: 'battlefield', rest: 'bottom' } }] }),
  ] },

  "Nissa, Nature's Artisan": { status: 'full', activated: [
    L(3, '+3: You gain 3 life.', { do: [{ gainLife: 3 }] }),
    L(-4, '−4: Reveal the top two cards of your library. Put all land cards from among them onto the battlefield and the rest into your hand.', { do: [{ revealTwoLands: 2 }] }),
    L(-12, '−12: Creatures you control get +5/+5 and gain trample until end of turn.', { do: [{ pump: [5, 5], to: 'all:creature.you' }, { grantKeyword: 'trample', to: 'all:creature.you' }] }),
  ] },

  'Oko, the Trickster': { status: 'full', activated: [
    L(1, '+1: Put two +1/+1 counters on up to one target creature you control.', { target: 'creature.you', upTo: 1, do: [{ addCounter: 2 }] }),
    L(0, '0: Until end of turn, Oko becomes a copy of target creature you control. Prevent all damage that would be dealt to him this turn.', { target: 'creature.you', do: [{ becomeCopy: { until: 'eot' }, to: 'self', of: 'target' }, { shieldSelf: true }] }),
    L(-7, '−7: Until end of turn, each creature you control has base power and toughness 10/10 and gains trample.', { do: [{ basePt: [10, 10], to: 'all:creature.you' }, { grantKeyword: 'trample', to: 'all:creature.you' }] }),
  ] },


  // ---- Duet batch 23
  'Professor Dellian Fel': { status: 'full', activated: [
    L(2, '+2: You gain 3 life.', { do: [{ gainLife: 3 }] }),
    L(0, '0: You draw a card and lose 1 life.', { do: [{ draw: 1 }, { loseLife: 1, to: 'you' }] }),
    L(-3, '−3: Destroy target creature.', { target: 'creature', do: [{ destroy: true }] }),
    L(-6, '−6: You get an emblem with “Whenever you gain life, target opponent loses that much life.”', { do: [emblem('Whenever you gain life, target opponent loses that much life.', { triggers: [{ on: 'youGainLife', target: 'opponent', text: 'Target opponent loses that much life.', do: [{ loseLife: { forEach: 'eventN', times: 1 }, to: 'target' }] }] })] }),
  ] },

  'Ral, Caller of Storms': { status: 'full', activated: [
    L(1, '+1: Draw a card.', { do: [{ draw: 1 }] }),
    L(-2, '−2: Ral deals 3 damage divided as you choose among one, two, or three targets.', { target: 'any', upTo: 3, do: [{ damageSplit: 3 }] }),
    L(-7, '−7: Draw seven cards. Ral deals 7 damage to each creature your opponents control.', { do: [{ draw: 7 }, { damage: 7, to: 'all:creature.notYou' }] }),
  ] },

  'Ral, Crackling Wit': { status: 'full',
    triggers: [{ on: 'youCastSpell', spell: 'spell.nonCreature', text: 'Whenever you cast a noncreature spell, put a loyalty counter on Ral.', do: [{ addCounter: { n: 1, kind: 'loyalty' }, to: 'self' }] }],
    activated: [
      L(1, '+1: Create a 1/1 blue and red Otter creature token with prowess.', { do: [{ createToken: token('Otter', [1, 1], ['U', 'R'], 'Creature — Otter', ['prowess']) }] }),
      L(-3, '−3: Draw three cards, then discard two cards.', { do: [{ draw: 3 }, { discard: 2 }] }),
      L(-10, '−10: Draw three cards. You get an emblem with “Instant and sorcery spells you cast have storm.”', { do: [{ draw: 3 }, emblem('Instant and sorcery spells you cast have storm.', { static: [{ instantSorceryStorm: true }] })] }),
    ] },

  'Rowan, Fearless Sparkmage': { status: 'full', activated: [
    L(1, '+1: Up to one target creature gets +3/+0 and gains first strike until end of turn.', { target: 'creature', upTo: 1, do: [{ pump: [3, 0] }, { grantKeyword: 'first strike' }] }),
    L(-2, '−2: Rowan deals 1 damage to each of up to two target creatures. Those creatures can’t block this turn.', { target: 'creature', upTo: 2, do: [{ damage: 1 }, { grantKeyword: 'cantBlock' }] }),
    L(-9, '−9: Gain control of all creatures until end of turn. Untap them. They gain haste until end of turn.', { do: [{ gainControl: 'eot', to: 'all:creature' }, { tap: false, to: 'all:creature.you' }, { grantKeyword: 'haste', to: 'all:creature.you' }] }),
  ] },

  'Saheeli, the Gifted': { status: 'full', activated: [
    L(1, '+1: Create a 1/1 colorless Servo artifact creature token.', { do: [{ createToken: token('Servo', [1, 1], [], 'Artifact Creature — Servo') }] }),
    L(1, '+1: The next spell you cast this turn has affinity for artifacts.', { do: [{ saheeliAffinity: true }] }),
    L(-7, '−7: For each artifact you control, create a token that’s a copy of it. Those tokens gain haste. Exile those tokens at the beginning of the next end step.', { do: [{ copyToken: 1, haste: true, exileAtEnd: true, to: 'all:artifact.you' }] }),
  ] },

  'Sorin, Vampire Lord': { status: 'full', activated: [
    L(1, '+1: Up to one target creature gets +2/+0 until end of turn.', { target: 'creature', upTo: 1, do: [{ pump: [2, 0] }] }),
    L(-2, '−2: Sorin deals 4 damage to any target. You gain 4 life.', { target: 'any', do: [{ damage: 4 }, { gainLife: 4 }] }),
    L(-8, '−8: Until end of turn, each Vampire you control gains “{T}: Gain control of target creature.”', { do: [emblem('Until end of turn, each Vampire you control has “{T}: Gain control of target creature.”', { untilEot: true, static: [{ filter: 'creature.you.Vampire', grantActivated: { cost: '{T}', text: '{T}: Gain control of target creature.', target: 'creature', do: [{ gainControl: true }] } }] })] }),
  ] },

  'Teferi, Temporal Archmage': { status: 'full', activated: [
    L(1, '+1: Look at the top two cards of your library. Put one of them into your hand and the other on the bottom of your library.', { do: [{ dig: { n: 2, must: true, rest: 'bottom' } }] }),
    L(-1, '−1: Untap up to four target permanents.', { target: 'permanent', upTo: 4, do: [{ tap: false }] }),
    L(-10, '−10: You get an emblem with “You may activate loyalty abilities of planeswalkers you control on any player’s turn any time you could cast an instant.”', { do: [emblem('You may activate loyalty abilities of planeswalkers you control on any player’s turn any time you could cast an instant.', { static: [{ loyaltyAnyTurn: true }] })] }),
  ] },

  'Teferi, Timebender': { status: 'full', activated: [
    L(2, '+2: Untap up to one target artifact or creature.', { target: 'artifact|creature', upTo: 1, do: [{ tap: false }] }),
    L(-3, '−3: You gain 2 life and draw two cards.', { do: [{ gainLife: 2 }, { draw: 2 }] }),
    L(-9, '−9: Take an extra turn after this one.', { do: [{ extraTurn: true }] }),
  ] },


  // ---- Duet batch 24
  'Teferi, Timeless Voyager': { status: 'full', activated: [
    L(1, '+1: Draw a card.', { do: [{ draw: 1 }] }),
    L(-3, '−3: Put target creature on top of its owner’s library.', { target: 'creature', do: [{ tuck: 'top', to: 'target' }] }),
    L(-8, '−8: Each creature target opponent controls phases out. Until the end of your next turn, they can’t phase in.', { target: 'opponent', do: [{ phaseOutHeld: true }] }),
  ] },

  'Tezzeret, Cruel Captain': { status: 'full',
    triggers: [{ on: 'etb', who: 'artifact.you', text: 'Whenever an artifact you control enters, put a loyalty counter on Tezzeret.', do: [{ addCounter: { n: 1, kind: 'loyalty' }, to: 'self' }] }],
    activated: [
      L(0, '0: Untap target artifact or creature. If it’s an artifact creature, put a +1/+1 counter on it.', { target: 'artifact|creature', do: [{ untapArtifactCounter: true }] }),
      L(-3, '−3: Search your library for an artifact card with mana value 1 or less, reveal it, put it into your hand, then shuffle.', { do: [{ search: { type: 'Artifact', mvLe: 1, to: 'hand' } }] }),
      L(-7, '−7: You get an emblem with “At the beginning of combat on your turn, put three +1/+1 counters on target artifact you control. If it’s not a creature, it becomes a 0/0 Robot artifact creature.”', { do: [emblem('At the beginning of combat on your turn, put three +1/+1 counters on target artifact you control. If it’s not a creature, it becomes a 0/0 Robot artifact creature.', { triggers: [{ on: 'yourCombat', target: 'artifact.you', text: 'Put three +1/+1 counters on target artifact you control. If it’s not a creature, it becomes a 0/0 Robot artifact creature.', do: [{ robotCounters: 3 }] }] })] }),
    ] },

  'Tezzeret, Master of Metal': { status: 'full', activated: [
    L(1, '+1: Reveal cards from the top of your library until you reveal an artifact card. Put that card into your hand and the rest on the bottom of your library in a random order.', { do: [{ revealUntilToHand: ['Artifact'] }] }),
    L(-3, '−3: Target opponent loses life equal to the number of artifacts you control.', { target: 'opponent', do: [{ loseLife: { forEach: 'artifact.you' }, to: 'target' }] }),
    L(-8, '−8: Gain control of all artifacts and creatures target opponent controls.', { target: 'opponent', do: [{ gainAllFrom: true }] }),
  ] },

  'The Theorist, Jace Beleren': { status: 'full',
    triggers: [{ on: 'opponentDrawStep', text: 'At the beginning of each opponent’s draw step, you draw a card.', do: [{ draw: 1 }] }],
    activated: [
      L(1, '+1: Create a 1/1 blue Illusion creature token.', { do: [{ createToken: token('Illusion', [1, 1], ['U'], 'Creature — Illusion') }] }),
      L(-2, '−2: For each opponent, return up to one target artifact or creature that player controls to its owner’s hand.', { target: 'artifact|creature.notYou', upTo: 3, do: [{ bouncePerOpponent: true }] }),
      L(-6, '−6: Draw three cards. Then put X +1/+1 counters on each creature you control, where X is the number of cards in your hand.', { do: [{ draw: 3 }, { addCounter: { forEach: 'hand' }, to: 'all:creature.you' }] }),
    ] },

  "Vivien, Nature's Avenger": { status: 'full', activated: [
    L(1, '+1: Put three +1/+1 counters on up to one target creature.', { target: 'creature', upTo: 1, do: [{ addCounter: 3 }] }),
    L(-1, '−1: Reveal cards from the top of your library until you reveal a creature card. Put that card into your hand and the rest on the bottom of your library in a random order.', { do: [{ revealUntilToHand: ['Creature'] }] }),
    L(-6, '−6: Target creature gets +10/+10 and gains trample until end of turn.', { target: 'creature', do: [{ pump: [10, 10] }, { grantKeyword: 'trample' }] }),
  ] },

  'Vraska, Regal Gorgon': { status: 'full', activated: [
    L(2, '+2: Put a +1/+1 counter on up to one target creature. That creature gains menace until end of turn.', { target: 'creature', upTo: 1, do: [{ addCounter: 1 }, { grantKeyword: 'menace' }] }),
    L(-3, '−3: Destroy target creature.', { target: 'creature', do: [{ destroy: true }] }),
    L(-10, '−10: For each creature card in your graveyard, put a +1/+1 counter on each creature you control.', { do: [{ addCounter: { forEach: 'card.creature.yourGraveyard' }, to: 'all:creature.you' }] }),
  ] },

  'Vronos, Masked Inquisitor': { status: 'full', activated: [
    L(1, '+1: Up to two other target planeswalkers you control phase out at the beginning of the next end step.', { target: 'planeswalker.you.other', upTo: 2, do: [{ phaseOutAtEnd: true }] }),
    L(-2, '−2: For each opponent, return up to one target nonland permanent that player controls to its owner’s hand.', { target: 'permanent.notYou.nonLand', upTo: 3, do: [{ bouncePerOpponent: true }] }),
    L(-7, '−7: Target artifact you control becomes a 9/9 Construct artifact creature and gains vigilance, indestructible, and “This creature can’t be blocked.”', { target: 'artifact.you', do: [{ becomeConstruct: [9, 9] }] }),
  ] },

  'Will Kenrith': { status: 'full',
    triggers: [{ on: 'etb', target: 'player', text: 'Partner with Rowan Kenrith (When this enters, target player may put Rowan Kenrith into their hand from their library, then shuffle.)', do: [{ partnerFetch: 'Rowan Kenrith' }] }],
    activated: [
      L(2, '+2: Until your next turn, up to two target creatures each have base power and toughness 0/3 and lose all abilities.', { target: 'creature', upTo: 2, do: [{ untilYourTurn: { animate: { pt: [0, 3] } } }, { untilYourTurn: { loseAll: true } }] }),
      L(-2, '−2: Target player draws two cards. Until your next turn, instant, sorcery, and planeswalker spells that player casts cost {2} less to cast.', { target: 'player', do: [{ draw: 2, to: 'target' }, { emblem: { text: 'Until your next turn, instant, sorcery, and planeswalker spells you cast cost {2} less to cast.', untilYourTurn: true, static: [{ costLess: 2, spells: 'Instant|Sorcery|Planeswalker' }] }, to: 'target' }] }),
      L(-8, '−8: Target player gets an emblem with “Whenever you cast an instant or sorcery spell, copy it. You may choose new targets for the copy.”', { target: 'player', do: [{ emblem: { text: 'Whenever you cast an instant or sorcery spell, copy it. You may choose new targets for the copy.', triggers: [{ on: 'youCastSpell', spell: 'spell.instantOrSorcery', text: 'Copy it. You may choose new targets for the copy.', do: [{ copyEventSpellN: 1 }] }] }, to: 'target' }] }),
    ] },


  // ---- Duet batch 25
  'Wrenn and Six': { status: 'full', activated: [
    L(1, '+1: Return up to one target land card from your graveyard to your hand.', { target: 'card.land.yourGraveyard', upTo: 1, do: [{ toHand: true }] }),
    L(-1, '−1: Wrenn and Six deals 1 damage to any target.', { target: 'any', do: [{ damage: 1 }] }),
    L(-7, '−7: You get an emblem with “Instant and sorcery cards in your graveyard have retrace.” (You may cast instant and sorcery cards from your graveyard by discarding a land card in addition to paying their other costs.)', { do: [emblem('Instant and sorcery cards in your graveyard have retrace.', { static: [{ retraceInstantSorcery: true }] })] }),
  ] },

  'Garruk the Slayer': { status: 'full', activated: [
    L(0, '0: Put a 2/2 green Wolf creature token onto the battlefield.', { do: [{ createToken: token('Wolf', [2, 2], ['G'], 'Creature — Wolf') }] }),
    L(4, '+4: Target Wolf creature gets +1/+0 and gains deathtouch until end of turn.', { target: 'creature.Wolf', do: [{ pump: [1, 0] }, { grantKeyword: 'deathtouch' }] }),
    L(-10, '−10: Destroy target creature. Put loyalty counters on Garruk the Slayer equal to that creature’s toughness.', { target: 'creature', do: [{ destroyGainLoyalty: true }] }),
    L(-25, '−25: Destroy all creatures Garruk the Slayer doesn’t control.', { do: [{ destroy: true, to: 'all:creature.notYou' }] }),
  ] },

  'Chandra, Pride of Avishkar': { status: 'full', activated: [
    L(1, '+1: Create a 3/1 red Elemental creature token, then Elementals you control gain haste until end of turn.', { do: [{ createToken: token('Elemental', [3, 1], ['R'], 'Creature — Elemental') }, { grantKeyword: 'haste', to: 'all:creature.you.Elemental' }] }),
    L(-2, '−2: Chandra deals 3 damage to target creature or planeswalker.', { target: 'creature|planeswalker', do: [{ damage: 3 }] }),
    L(-7, '−7: You get an emblem with “Once during each of your turns, you may cast a spell without paying its mana cost.”', { do: [emblem('Once during each of your turns, you may cast a spell without paying its mana cost.', { static: [{ freeOncePerYourTurn: true }] })] }),
  ] },

  'Nissa, Pride of Zendikar': { status: 'full', activated: [
    L(1, '+1: Add one mana of any color.', { do: [{ addManaCombo: { n: 1 } }] }),
    L(-1, '−1: Create a 2/2 green Elemental creature token.', { do: [{ createToken: token('Elemental', [2, 2], ['G'], 'Creature — Elemental') }] }),
    X('−X: Put X +1/+1 counters on each Elemental you control and X loyalty counters on each Chandra planeswalker you control.', { do: [{ addCounter: { n: { forEach: 'X' } }, to: 'all:creature.you.Elemental' }, { addCounter: { n: { forEach: 'X' }, kind: 'loyalty' }, to: 'all:planeswalker.you.Chandra' }] }),
  ] },

  'Ugin, Eye of the Storms': { status: 'full',
    triggers: [
      { on: 'castSelf', target: 'permanent.colored', upTo: 1, text: 'When you cast this spell, exile up to one target permanent that’s one or more colors.', do: [{ exile: true }] },
      { on: 'youCastSpell', spell: 'spell.colorless', target: 'permanent.colored', upTo: 1, text: 'Whenever you cast a colorless spell, exile up to one target permanent that’s one or more colors.', do: [{ exile: true }] },
    ],
    activated: [
      L(2, '+2: You gain 3 life and draw a card.', { do: [{ gainLife: 3 }, { draw: 1 }] }),
      L(0, '0: Add {C}{C}{C}.', { do: [{ addMana: '{C}{C}{C}' }] }),
      L(-11, '−11: Search your library for any number of colorless nonland cards, exile them, then shuffle. Until end of turn, you may cast those cards without paying their mana costs.', { do: [{ exileColorlessFree: true }] }),
    ] },

  'Tezzeret, Cruel Machinist': { status: 'full', activated: [
    L(1, '+1: Draw a card.', { do: [{ draw: 1 }] }),
    L(0, '0: Until your next turn, target artifact you control becomes a 5/5 creature in addition to its other types.', { target: 'artifact.you', do: [{ untilYourTurn: { animate: { pt: [5, 5] } } }] }),
    L(-7, '−7: Put any number of cards from your hand onto the battlefield face down. They’re 5/5 artifact creatures.', { do: [{ handFaceDown: [5, 5] }] }),
  ] },

  'Minsc & Boo, Timeless Heroes': { status: 'full',
    triggers: [
      { on: 'etb', may: true, text: 'When Minsc & Boo enters, you may create Boo, a legendary 1/1 red Hamster creature token with trample and haste.', do: [{ createToken: { name: 'Boo', pt: [1, 1], colors: ['R'], types: 'Legendary Token Creature — Hamster', keywords: ['trample', 'haste'], text: 'Trample, haste' } }] },
      { on: 'yourUpkeep', may: true, text: 'At the beginning of your upkeep, you may create Boo, a legendary 1/1 red Hamster creature token with trample and haste.', do: [{ createToken: { name: 'Boo', pt: [1, 1], colors: ['R'], types: 'Legendary Token Creature — Hamster', keywords: ['trample', 'haste'], text: 'Trample, haste' } }] },
    ],
    activated: [
      L(1, '+1: Put three +1/+1 counters on up to one target creature with trample or haste.', { target: 'creature.trample or creature.haste', upTo: 1, do: [{ addCounter: 3 }] }),
      L(-2, '−2: Sacrifice a creature. When you do, Minsc & Boo deals X damage to any target, where X is that creature’s power. If the sacrificed creature was a Hamster, draw X cards.', { target: 'any', do: [{ flingHamster: true }] }),
    ] },

  'Dakkon, Shadow Slayer': { status: 'full', entersWith: { loyalty: { forEach: 'land.you' } }, activated: [
    L(1, '+1: Surveil 2.', { do: [{ surveil: 2 }] }),
    L(-3, '−3: Exile target creature.', { target: 'creature', do: [{ exile: true }] }),
    L(-6, '−6: You may put an artifact card from your hand or graveyard onto the battlefield.', { do: [{ artifactFromHandOrYard: true }] }),
  ] },


  // ---- Duet batch 26
  'Arzakon': { status: 'full', activated: [
    L(2, '+2: Arzakon deals 3 damage to any other target.', { target: 'any.other', do: [{ damage: 3 }] }),
    L(-3, '−3: Create a Black Lotus token. (It’s a {0} artifact with “{T}, Sacrifice this token: Add three mana of any one color.”)', { do: [{ createToken: { name: 'Black Lotus', pt: null, colors: [], types: 'Token Artifact', keywords: [], text: '{T}, Sacrifice this token: Add three mana of any one color.', script: { manaSac: { tap: true, n: 3 } } } }] }),
    L(-7, '−7: Each player shuffles their hand and graveyard into their library, then draws seven cards.', { do: [{ everyoneReshufflesDraws: 7 }] }),
  ] },

  'Deb Thomas': { status: 'full',
    triggers: [{ on: 'etb', who: 'creature.you.Employee', text: 'Whenever an Employee enters under your control, put a loyalty counter on Deb Thomas.', do: [{ addCounter: { n: 1, kind: 'loyalty' }, to: 'self' }] }],
    activated: [
      L(1, '+1: Create a 1/1 red Employee creature token.', { do: [{ createToken: token('Employee', [1, 1], ['R'], 'Creature — Employee') }] }),
      X('−X: Employees and Dogs you control get +X/+0 until end of turn.', { do: [{ pump: [{ forEach: 'X' }, 0], to: 'all:creature.you.Employee or creature.you.Dog' }] }),
    ] },

  'Greensleeves': { status: 'full', activated: [
    L(2, '+2: Create a Giant Badger token. (It’s a {1}{G}{G} 2/2 Badger creature with “Whenever this token blocks, it gets +2/+2 until end of turn.”)', { do: [{ createToken: token('Giant Badger', [2, 2], ['G'], 'Creature — Badger', [], { text: 'Whenever this token blocks, it gets +2/+2 until end of turn.', script: { triggers: [{ on: 'blocks', text: 'Whenever this token blocks, it gets +2/+2 until end of turn.', do: [{ pump: [2, 2], to: 'self' }] }] } }) }] }),
    L(-3, '−3: Mill three cards. Put all permanent cards from among them into your hand.', { do: [{ millPermanentsToHand: 3 }] }),
    L(-8, '−8: Until end of turn, creatures you control have base power and toughness 8/8 and gain trample.', { do: [{ basePt: [8, 8], to: 'all:creature.you' }, { grantKeyword: 'trample', to: 'all:creature.you' }] }),
  ] },

  'Worzel, the Protector': { status: 'full', activated: [
    L(0, '0: Create a 1/1 white Cat creature token with “{T}: Put a loyalty counter on each planeswalker you control.”', { do: [{ createToken: token('Cat', [1, 1], ['W'], 'Creature — Cat', [], { text: '{T}: Put a loyalty counter on each planeswalker you control.', script: { activated: [{ cost: '{T}', text: '{T}: Put a loyalty counter on each planeswalker you control.', do: [{ addCounter: { n: 1, kind: 'loyalty' }, to: 'all:planeswalker.you' }] }] } }) }] }),
    L(-1, '−1: Look at the top six cards of your library. You may reveal a planeswalker or basic Plains card from among them and put it into your hand. Put the rest on the bottom of your library in a random order.', { do: [{ dig: { n: 6, kinds: [['Planeswalker'], ['Basic', 'Plains']], to: 'hand', rest: 'bottom' } }] }),
    L(-8, '−8: Create ten Scryb Sprites tokens. (They’re {G} 1/1 Faerie creatures with flying.)', { do: [{ createToken: token('Scryb Sprites', [1, 1], ['G'], 'Creature — Faerie', ['flying'], { n: 10 }) }] }),
  ] },

  'Thomil, the Destroyer': { status: 'full', activated: [
    L(2, '+2: Create a 2/2 black Zombie creature token.', { do: [{ createToken: token('Zombie', [2, 2], ['B'], 'Creature — Zombie') }] }),
    L(0, '0: You may sacrifice a creature. If you do, add {B}{B}{B}.', { do: [{ sacrificeEach: { filter: 'creature', n: 1, label: 'creature' }, to: 'you', mark: 'paid' }, { addMana: '{B}{B}{B}', ifMarked: 'paid' }] }),
    L(-5, '−5: Create a Lord of the Pit token. (It’s a {4}{B}{B}{B} 7/7 Demon creature with flying, trample, and “At the beginning of your upkeep, sacrifice another creature. If you can’t, this token deals 7 damage to you.”)', { do: [{ createToken: token('Lord of the Pit', [7, 7], ['B'], 'Creature — Demon', ['flying', 'trample'], { text: 'Flying, trample\nAt the beginning of your upkeep, sacrifice another creature. If you can’t, this token deals 7 damage to you.', script: { triggers: [{ on: 'yourUpkeep', text: 'At the beginning of your upkeep, sacrifice another creature. If you can’t, this token deals 7 damage to you.', do: [{ sacrificeEach: { filter: 'creature.other', n: 1, label: 'creature' }, to: 'you' }, { damageIfNoSacrifice: 7 }] }] } }) }] }),
  ] },

  'Sifa Grent': { status: 'full',
    triggers: [{ on: 'dies', who: 'creature', target: 'opponent', text: 'Whenever a creature dies, target opponent loses 1 life and you gain 1 life.', do: [{ loseLife: 1, to: 'target' }, { gainLife: 1 }] }],
    activated: [
      L(1, '+1: Goad up to two target creatures.', { target: 'creature', upTo: 2, do: [{ goad: true }] }),
      L(-6, '−6: Each opponent exiles the top two cards of their library. Until end of turn, you may play those cards without paying their mana costs.', { do: [{ exileTopOpponentsFree: 2 }] }),
    ] },

  'Dyfed, the Guiding Hand': { status: 'full', activated: [
    L(1, '+1: Create two tapped Powerstone tokens. (They’re artifacts with “{T}: Add {C}. This mana can’t be spent to cast a nonartifact spell.”)', { do: [{ createToken: { kind: 'Powerstone', n: 2, tapped: true } }] }),
    X('−X: Untap X target artifacts.', { target: 'artifact', count: 'X', do: [{ tap: false }] }),
    L(-6, '−6: Search your library for an artifact card, put it onto the battlefield, then shuffle.', { do: [{ search: { type: 'Artifact', to: 'battlefield' } }] }),
  ] },

  "Feroz, Ulgrotha's Warden": { status: 'full', activated: [
    L(2, '+2: Create two 1/1 blue Bird creature tokens with flying.', { do: [{ createToken: token('Bird', [1, 1], ['U'], 'Creature — Bird', ['flying'], { n: 2 }) }] }),
    L(0, '0: Draw a card. You may put a permanent card with mana value 4 or less from your hand onto the battlefield.', { do: [{ draw: 1 }, { putFromHand: { cards: { types: ['Artifact', 'Creature', 'Enchantment', 'Land', 'Planeswalker', 'Battle'], mvLe: 4 } } }] }),
    L(-7, '−7: Create a Feroz’s Ban token. (It’s a {6} artifact with “Creature spells cost {2} more to cast.”)', { do: [{ createToken: { name: 'Feroz’s Ban', pt: null, colors: [], types: 'Token Artifact', keywords: [], text: 'Creature spells cost {2} more to cast.', script: { static: [{ taxAllSpells: { spells: 'Creature', n: 2 } }] } } }] }),
  ] },


  // ---- Duet batch 27
  "Saheeli, Poet's Muse": { status: 'full', activated: [
    L(1, '+1: Create a blue Note artifact token with “When this token leaves the battlefield, put two loyalty counters on a Huatli planeswalker you control.”', { do: [{ createToken: NOTE(['U']) }] }),
    L(-1, '−1: Sacrifice a Note. If you do, draw two cards.', { do: [{ sacrificeEach: { filter: 'artifact.Note', n: 1, label: 'Note' }, to: 'you', mark: 'paid' }, { draw: 2, ifMarked: 'paid' }] }),
    L(-8, '−8: Create five 3/3 Dinosaur artifact creature tokens.', { do: [{ createToken: token('Dinosaur', [3, 3], [], 'Artifact Creature — Dinosaur', [], { n: 5 }) }] }),
  ] },

  "Huatli, Inventor's Inspiration": { status: 'full', activated: [
    L(1, '+1: Create a green Note artifact token with “When this token leaves the battlefield, put two loyalty counters on a Saheeli planeswalker you control.”', { do: [{ createToken: NOTE(['G'], 'Saheeli') }] }),
    L(-1, '−1: Sacrifice a Note. If you do, search your library for a basic land card, put it onto the battlefield tapped, then shuffle.', { do: [{ sacrificeEach: { filter: 'artifact.Note', n: 1, label: 'Note' }, to: 'you', mark: 'paid' }, { search: { type: 'Basic Land', to: 'battlefield', tapped: true }, ifMarked: 'paid' }] }),
    L(-7, '−7: For each token you control, create a token that’s a copy of that permanent.', { do: [{ copyToken: 1, to: 'all:permanent.token.you' }] }),
  ] },

  'Inzerva, Master of Insights': { status: 'full', activated: [
    L(2, '+2: Draw two cards, then discard a card.', { do: [{ draw: 2 }, { discard: 1 }] }),
    L(-2, '−2: Look at the top two cards of each other player’s library, then put any number of them on the bottom of that library and the rest on top in any order. Scry 2.', { do: [{ topTwoEachOtherPlayer: 2 }, { scry: 2 }] }),
    L(-4, '−4: You get an emblem with “Your opponents play with their hands revealed” and “Whenever an opponent draws a card, this emblem deals 1 damage to them.”', { do: [emblem('Your opponents play with their hands revealed. Whenever an opponent draws a card, this emblem deals 1 damage to them.', { static: [{ opponentsHandsRevealed: true }], triggers: [{ on: 'opponentDraws', text: 'This emblem deals 1 damage to them.', do: [{ pingDrawer: 1 }] }] })] }),
  ] },

  'Jace': { status: 'full', activated: [
    L(-1, '−1: Surveil 1. (Look at the top card of your library. You may put that card into your graveyard.)', { do: [{ surveil: 1 }] }),
    L(-3, '−3: Draw a card.', { do: [{ draw: 1 }] }),
  ] },

  'Elminster': { status: 'full',
    triggers: [{ on: 'youScry', text: 'Whenever you scry, the next instant or sorcery spell you cast this turn costs {X} less to cast, where X is the number of cards looked at while scrying this way.', do: [{ scryDiscount: true }] }],
    activated: [
      L(2, '+2: Draw a card, then scry 2.', { do: [{ draw: 1 }, { scry: 2 }] }),
      L(-3, '−3: Exile the top card of your library. Create a number of 1/1 blue Faerie Dragon creature tokens with flying equal to that card’s mana value.', { do: [{ exileTopFaerieDragons: true }] }),
    ] },

  'Mr. Monopoly, On the Go': { status: 'full', activated: [
    L(0, '0: Roll a six-sided die. Put a number of loyalty counters on Mr. Monopoly equal to the result.', { do: [{ rollDie: 6 }, { addCounter: { n: { forEach: 'lastRoll' }, kind: 'loyalty' }, to: 'self' }] }),
    L(-2, '−2: Heist! — Exile the top two cards of target opponent’s library. Until end of turn, you may play those cards, and mana of any type can be spent to cast them.', { target: 'opponent', do: [{ heist: 2 }] }),
    L(-4, '−4: Shut Down! — Destroy target artifact.', { target: 'artifact', do: [{ destroy: true }] }),
    L(-40, '−40: Pass Go — Create 200 Treasure tokens.', { do: [{ createToken: { kind: 'Treasure', n: 200 } }] }),
  ] },

  'Tasha, Unholy Archmage': { status: 'full', activated: [
    L(1, '+1: Until your next turn, whenever a creature attacks you or Tasha, put a -1/-1 counter on that creature.', { do: [{ tashaWatch: true }] }),
    L(-2, '−2: Target opponent puts a creature card of their choice from their graveyard onto the battlefield under your control. That creature gains ward {2}.', { target: 'opponent', do: [{ theirCreatureToMe: true }] }),
    L(-6, '−6: Target opponent reveals cards from the top of their library until they reveal three creature cards. Put those cards onto the battlefield under your control. That player puts the rest into their graveyard.', { target: 'opponent', do: [{ revealThreeCreatures: 3 }] }),
  ] },


  // ---- Duet batch 28 (creatures that turn into planeswalkers: both faces)
  'Ajani, Nacatl Pariah': { status: 'full', triggers: [
    { on: 'etb', text: 'When Ajani enters, create a 2/1 white Cat Warrior creature token.', do: [{ createToken: token('Cat Warrior', [2, 1], ['W'], 'Creature — Cat Warrior') }] },
    { on: 'dies', who: 'creature.you.Cat.other', may: true, text: 'Whenever one or more other Cats you control die, you may exile Ajani, then return him to the battlefield transformed under his owner’s control.', do: [{ exileReturnTransformed: true }] },
  ] },
  'Ajani, Nacatl Avenger': { status: 'full', activated: [
    L(2, '+2: Put a +1/+1 counter on each Cat you control.', { do: [{ addCounter: 1, to: 'all:creature.you.Cat' }] }),
    L(0, '0: Create a 2/1 white Cat Warrior creature token. When you do, if you control a red permanent other than Ajani, he deals damage equal to the number of creatures you control to any target.', { target: 'any', do: [{ createToken: token('Cat Warrior', [2, 1], ['W'], 'Creature — Cat Warrior') }, { damage: { forEach: 'creature.you' }, onlyIf: { control: 'permanent.you.red.other' } }] }),
    L(-4, '−4: Each opponent chooses an artifact, a creature, an enchantment, and a planeswalker from among the nonland permanents they control, then sacrifices the rest.', { do: [{ keepOneOfEachType: true }] }),
  ] },

  'Tamiyo, Inquisitive Student': { status: 'full', triggers: [
    { on: 'attacks', text: 'Whenever Tamiyo attacks, investigate. (Create a Clue token.)', do: [{ createToken: { kind: 'Clue' } }] },
    { on: 'youDrawThird', text: 'When you draw your third card in a turn, exile Tamiyo, then return her to the battlefield transformed under her owner’s control.', do: [{ exileReturnTransformed: true }] },
  ] },
  'Tamiyo, Seasoned Scholar': { status: 'full', activated: [
    L(2, '+2: Until your next turn, whenever a creature attacks you or a planeswalker you control, it gets -1/-0 until end of turn.', { do: [emblem('Until your next turn, whenever a creature attacks you or a planeswalker you control, it gets -1/-0 until end of turn.', { untilYourTurn: true, triggers: [{ on: 'creatureAttacksYou', text: 'It gets -1/-0 until end of turn.', do: [{ pump: [-1, 0], to: 'eventObject' }] }] })] }),
    L(-3, '−3: Return target instant or sorcery card from your graveyard to your hand. If it’s a green card, add one mana of any color.', { target: 'card.yourGraveyard.Instant or card.yourGraveyard.Sorcery', do: [{ toHandGreenMana: true }] }),
    L(-7, '−7: Draw cards equal to half the number of cards in your library, rounded up. You get an emblem with “You have no maximum hand size.”', { do: [{ drawHalfLibrary: true }, emblem('You have no maximum hand size.', { static: [{ noMaxHandSize: true }] })] }),
  ] },

  'Ral, Monsoon Mage': { status: 'full',
    static: [{ costLess: 1, spells: 'Instant|Sorcery' }],
    triggers: [{ on: 'youCastSpell', spell: 'spell.instantOrSorcery', if: { yourTurn: true }, text: 'Whenever you cast an instant or sorcery spell during your turn, flip a coin. If you lose the flip, Ral deals 1 damage to you. If you win the flip, you may exile Ral. If you do, return him to the battlefield transformed under his owner’s control.', do: [{ ralFlip: true }] }] },
  'Ral, Leyline Prodigy': { status: 'full', entersWith: { loyalty: { forEach: 'instantSorceryCastThisTurn' } }, activated: [
    L(1, '+1: Until your next turn, instant and sorcery spells you cast cost {1} less to cast.', { do: [emblem('Until your next turn, instant and sorcery spells you cast cost {1} less to cast.', { untilYourTurn: true, static: [{ costLess: 1, spells: 'Instant|Sorcery' }] })] }),
    L(-2, '−2: Ral deals 2 damage divided as you choose among one or two targets. Draw a card if you control a blue permanent other than Ral.', { target: 'any', upTo: 2, do: [{ damageSplit: 2 }, { draw: 1, onlyIf: { control: 'permanent.you.blue.other' } }] }),
    L(-8, '−8: Exile the top eight cards of your library. You may cast instant and sorcery spells from among them this turn without paying their mana costs.', { do: [{ exileTopCastSpellsFree: 8 }] }),
  ] },

  'Chandra, Flameshaper': { status: 'full', activated: [
    L(2, '+2: Add {R}{R}{R}. Exile the top three cards of your library. Choose one. You may play that card this turn.', { do: [{ addMana: '{R}{R}{R}' }, { exileThreePlayOne: 3 }] }),
    L(1, '+1: Create a token that’s a copy of target creature you control, except it has haste and “At the beginning of the end step, sacrifice this token.”', { target: 'creature.you', do: [{ copyToken: 1, haste: true, sacAtEnd: true }] }),
    L(-4, '−4: Chandra deals 8 damage divided as you choose among any number of target creatures and/or planeswalkers.', { target: 'creature|planeswalker', upTo: 8, do: [{ damageSplit: 8 }] }),
  ] },


  // ---- Duet batch 29
  'Nahiri, the Lithomancer': { status: 'full', activated: [
    L(2, '+2: Create a 1/1 white Kor Soldier creature token. You may attach an Equipment you control to it.', { do: [{ createToken: token('Kor Soldier', [1, 1], ['W'], 'Creature — Kor Soldier') }, { attachToCreated: true }] }),
    L(-2, '−2: You may put an Equipment card from your hand or graveyard onto the battlefield.', { do: [{ artifactFromHandOrYard: 'Equipment' }] }),
    L(-10, '−10: Create a colorless Equipment artifact token named Stoneforged Blade. It has indestructible, “Equipped creature gets +5/+5 and has double strike,” and equip {0}.', { do: [{ createToken: { name: 'Stoneforged Blade', pt: null, colors: [], types: 'Token Artifact — Equipment', keywords: ['Indestructible', 'Equip'], text: 'Indestructible\nEquipped creature gets +5/+5 and has double strike.\nEquip {0}', script: { static: [{ anthem: [5, 5], filter: 'creature.equipped' }, { grant: ['double strike'], filter: 'creature.equipped' }] } } }] }),
  ] },

  'Ral Zarek, Guest Lecturer': { status: 'full', activated: [
    L(1, '+1: Surveil 2.', { do: [{ surveil: 2 }] }),
    L(-1, '−1: Any number of target players each discard a card.', { target: 'player', upTo: 8, do: [{ discard: 1, to: 'target' }] }),
    L(-2, '−2: Return target creature card with mana value 3 or less from your graveyard to the battlefield.', { target: 'card.creature.yourGraveyard.mvLe3', do: [{ reanimate: true }] }),
    L(-7, '−7: Flip five coins. Target opponent skips their next X turns, where X is the number of coins that came up heads.', { target: 'opponent', do: [{ flipSkipTurns: 5 }] }),
  ] },

  'Ob Nixilis of the Black Oath': { status: 'full', activated: [
    L(2, '+2: Each opponent loses 1 life. You gain life equal to the life lost this way.', { do: [{ drainEachOpponent: 1 }] }),
    L(-2, '−2: Create a 5/5 black Demon creature token with flying. You lose 2 life.', { do: [{ createToken: token('Demon', [5, 5], ['B'], 'Creature — Demon', ['flying']) }, { loseLife: 2, to: 'you' }] }),
    L(-8, '−8: You get an emblem with “{1}{B}, Sacrifice a creature: You gain X life and draw X cards, where X is the sacrificed creature’s power.”', { do: [emblem('{1}{B}, Sacrifice a creature: You gain X life and draw X cards, where X is the sacrificed creature’s power.', { static: [{ grantActivated: { cost: '{1}{B}', sacrificeCost: 'creature.you', text: '{1}{B}, Sacrifice a creature: You gain X life and draw X cards, where X is the sacrificed creature’s power. (from the emblem)', do: [{ gainLife: { forEach: 'sacrificedPower' } }, { draw: { forEach: 'sacrificedPower' } }] }, filter: 'creature.you' }] })] }),
  ] },

  'Vraska, Scheming Gorgon': { status: 'full', activated: [
    L(2, '+2: Creatures you control get +1/+0 until end of turn.', { do: [{ pump: [1, 0], to: 'all:creature.you' }] }),
    L(-3, '−3: Destroy target creature.', { target: 'creature', do: [{ destroy: true }] }),
    L(-10, '−10: Until end of turn, creatures you control gain deathtouch and “Whenever this creature deals damage to an opponent, that player loses the game.”', { do: [{ vraskaDoom: true }] }),
  ] },

};
