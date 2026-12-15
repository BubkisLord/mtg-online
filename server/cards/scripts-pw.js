// Planeswalkers, written in full (game-night feedback: a few that work all the way beat many that half
// work). The most common ones: those in our decks, then the ones in the most MTGJSON precons.
// Every loyalty ability is { loyalty, speed: 'sorcery', text, …part } (L below); an emblem is the
// `emblem` effect with `static` or `triggers` (layers.js / triggers.js read them from the player).

const L = (loyalty, text, part) => ({ cost: '', loyalty, speed: 'sorcery', text, ...part });
const X = (text, part) => ({ cost: '', loyalty: 0, loyaltyX: true, speed: 'sorcery', text, ...part }); // "−X"
const token = (name, pt, colors, types, keywords = [], extra = {}) => ({ name, pt, colors, types: `Token ${types}`, keywords, text: keywords.map((k) => k[0].toUpperCase() + k.slice(1)).join(', '), ...extra });

const DRAGON44 = token('Dragon', [4, 4], ['R'], 'Creature — Dragon', ['flying']);

export const PW_SCRIPTS = {
  'Gideon Jura': { status: 'full', activated: [
    L(2, '+2: During target opponent’s next turn, creatures that player controls attack Gideon Jura if able.', { target: 'opponent', do: [{ lure: true, to: 'target' }] }),
    L(-2, '−2: Destroy target tapped creature.', { target: 'creature.tapped', do: [{ destroy: true }] }),
    L(0, '0: Until end of turn, Gideon Jura becomes a 6/6 Human Soldier creature that’s still a planeswalker. Prevent all damage that would be dealt to him this turn.', { do: [{ animate: { pt: [6, 6], types: ['Human', 'Soldier'] }, to: 'self' }, { shieldSelf: true }] }),
  ] },
  'Gideon of the Trials': { status: 'full', activated: [
    L(1, '+1: Until your next turn, prevent all damage target permanent would deal.', { target: 'permanent', do: [{ pacify: true }] }),
    L(0, '0: Until end of turn, Gideon becomes a 4/4 Human Soldier creature with indestructible that’s still a planeswalker. Prevent all damage that would be dealt to him this turn.', { do: [{ animate: { pt: [4, 4], types: ['Human', 'Soldier'], keywords: ['indestructible'] }, to: 'self' }, { shieldSelf: true }] }),
    L(0, '0: You get an emblem with "As long as you control a Gideon planeswalker, you can’t lose the game and your opponents can’t win the game."', { do: [{ emblem: { text: 'As long as you control a Gideon planeswalker, you can’t lose the game and your opponents can’t win the game.', static: [{ cantLoseWith: 'Gideon' }] } }] }),
  ] },
  'Garruk, Caller of Beasts': { status: 'full', activated: [
    L(1, '+1: Reveal the top five cards of your library. Put all creature cards revealed this way into your hand and the rest on the bottom of your library in any order.', { do: [{ dig: { n: 5, kinds: [['Creature']], all: true, to: 'hand', rest: 'bottom' } }] }),
    L(-3, '−3: You may put a green creature card from your hand onto the battlefield.', { do: [{ putFromHand: { cards: { types: ['Creature'], colors: ['G'] } } }] }),
    L(-7, '−7: You get an emblem with "Whenever you cast a creature spell, you may search your library for a creature card, put it onto the battlefield, then shuffle."', { do: [{ emblem: { text: 'Whenever you cast a creature spell, you may search your library for a creature card, put it onto the battlefield, then shuffle.', triggers: [{ on: 'youCastSpell', spell: ['spell.Creature'], text: 'You may search your library for a creature card, put it onto the battlefield, then shuffle.', do: [{ search: { type: 'Creature', to: 'battlefield' } }] }] } }] }),
  ] },
  'Nissa, Steward of Elements': { status: 'full', entersWith: { loyalty: 'X' }, activated: [
    L(2, '+2: Scry 2.', { do: [{ scry: 2 }] }),
    L(0, '0: Look at the top card of your library. If it’s a land card or a creature card with mana value less than or equal to the number of loyalty counters on Nissa, you may put that card onto the battlefield.', { do: [{ topMayPut: { land: true, creatureMvLeLoyalty: true } }] }),
    L(-6, '−6: Untap up to two target lands you control. They become 5/5 Elemental creatures with flying and haste until end of turn. They’re still lands.', { target: 'land.you', upTo: 2, do: [{ tap: false, to: 'target' }, { animate: { pt: [5, 5], types: ['Elemental'], keywords: ['flying', 'haste'] }, to: 'target' }] }),
  ] },
  'Arlinn, Voice of the Pack': { status: 'full',
    static: [{ entersWith: { '+1/+1': 1 }, filter: 'creature.you.anyWolf-Werewolf' }],
    activated: [L(-2, '−2: Create a 2/2 green Wolf creature token.', { do: [{ createToken: token('Wolf', [2, 2], ['G'], 'Creature — Wolf') }] })],
  },
  'Saheeli, Sublime Artificer': { status: 'full',
    triggers: [{ on: 'youCastSpell', spell: ['spell.noncreature'], text: 'Whenever you cast a noncreature spell, create a 1/1 colorless Servo artifact creature token.', do: [{ createToken: token('Servo', [1, 1], [], 'Artifact Creature — Servo') }] }],
    activated: [L(-2, '−2: Target artifact you control becomes a copy of another target artifact or creature you control until end of turn, except it’s an artifact in addition to its other types.', { target: 'artifact.you', target2: 'artifact|creature.you.other', do: [{ becomeCopy: { until: 'eot', front: ['Artifact'] }, to: 'target1', of: 'target2' }] })],
  },
  'Tamiyo, the Moon Sage': { status: 'full', activated: [
    L(1, '+1: Tap target permanent. It doesn’t untap during its controller’s next untap step.', { target: 'permanent', do: [{ tap: true }, { skipNextUntap: true }] }),
    L(-2, '−2: Draw a card for each tapped creature target player controls.', { target: 'player', do: [{ draw: { forEach: 'targetPlayerTappedCreatures' } }] }),
    L(-8, '−8: You get an emblem with "You have no maximum hand size" and "Whenever a card is put into your graveyard from anywhere, you may return it to your hand."', { do: [{ emblem: { text: 'You have no maximum hand size. Whenever a card is put into your graveyard from anywhere, you may return it to your hand.', static: [{ noMaxHandSize: true }], triggers: [{ on: 'cardToYourGraveyard', text: 'You may return it to your hand.', do: [{ may: { prompt: 'return that card to your hand?', do: [{ eventCardToHand: true }] } }] }] } }] }),
  ] },

  'Sarkhan the Masterless': { status: 'full',
    triggers: [{ on: 'creatureAttacksYou', text: 'Whenever a creature attacks you or a planeswalker you control, each Dragon you control deals 1 damage to that creature.', do: [{ eachDeals: { filter: 'creature.Dragon.you', n: 1 }, to: 'eventObject' }] }],
    activated: [
      L(1, '+1: Until end of turn, each planeswalker you control becomes a 4/4 red Dragon creature and gains flying.', { do: [{ animate: { pt: [4, 4], types: ['Dragon'], colors: ['R'], keywords: ['flying'] }, to: 'all:planeswalker.you' }] }),
      L(-3, '−3: Create a 4/4 red Dragon creature token with flying.', { do: [{ createToken: DRAGON44 }] }),
    ] },
  'Sarkhan, the Dragonspeaker': { status: 'full', activated: [
    L(1, '+1: Until end of turn, Sarkhan becomes a legendary 4/4 red Dragon creature with flying, indestructible, and haste.', { do: [{ animate: { main: 'Legendary Creature', pt: [4, 4], types: ['Dragon'], colors: ['R'], keywords: ['flying', 'indestructible', 'haste'] }, to: 'self' }] }),
    L(-3, '−3: Sarkhan deals 4 damage to target creature.', { target: 'creature', do: [{ damage: 4 }] }),
    L(-6, '−6: You get an emblem with "At the beginning of your draw step, draw two additional cards" and "At the beginning of your end step, discard your hand."', { do: [{ emblem: { text: 'At the beginning of your draw step, draw two additional cards. At the beginning of your end step, discard your hand.', triggers: [
      { on: 'yourDrawStep', text: 'Draw two additional cards.', do: [{ draw: 2 }] },
      { on: 'yourEndStep', text: 'Discard your hand.', do: [{ discard: 'hand' }] },
    ] } }] }),
  ] },
  'Sarkhan Unbroken': { status: 'full', activated: [
    L(1, '+1: Draw a card, then add one mana of any color.', { do: [{ draw: 1 }, { addManaCombo: { n: 1 } }] }),
    L(-2, '−2: Create a 4/4 red Dragon creature token with flying.', { do: [{ createToken: DRAGON44 }] }),
    L(-8, '−8: Search your library for any number of Dragon creature cards, put them onto the battlefield, then shuffle.', { do: [{ search: { type: 'Creature Dragon', n: 99, to: 'battlefield' } }] }),
  ] },
  'Sarkhan the Mad': { status: 'full', activated: [
    L(0, '0: Reveal the top card of your library and put it into your hand. Sarkhan deals damage to himself equal to that card’s mana value.', { do: [{ topToHandSelfDamage: true }] }),
    L(-2, '−2: Target creature’s controller sacrifices it, then that player creates a 5/5 red Dragon creature token with flying.', { target: 'creature', do: [{ sacrificeIt: true, to: 'target' }, { createToken: token('Dragon', [5, 5], ['R'], 'Creature — Dragon', ['flying']), to: 'targetController' }] }),
    L(-4, '−4: Each Dragon creature you control deals damage equal to its power to target player or planeswalker.', { target: 'player|planeswalker', do: [{ eachDeals: { filter: 'creature.Dragon.you' }, to: 'target' }] }),
  ] },

  'Sarkhan, Dragonsoul': { status: 'full', activated: [
    L(2, '+2: Sarkhan, Dragonsoul deals 1 damage to each opponent and each creature your opponents control.', { do: [{ damage: 1, to: 'eachOpponent' }, { damage: 1, to: 'all:creature.notYou' }] }),
    L(-3, '−3: Sarkhan, Dragonsoul deals 4 damage to target player or planeswalker.', { target: 'player|planeswalker', do: [{ damage: 4 }] }),
    L(-9, '−9: Search your library for any number of Dragon creature cards, put them onto the battlefield, then shuffle.', { do: [{ search: { type: 'Creature Dragon', n: 99, to: 'battlefield' } }] }),
  ] },

  'Sarkhan, Fireblood': { status: 'full', activated: [
    L(1, '+1: You may discard a card. If you do, draw a card.', { may: true, do: [{ discard: 1, mark: 'paid' }, { draw: 1, ifMarked: 'paid' }] }),
    L(1, '+1: Add two mana in any combination of colors. Spend this mana only to cast Dragon spells.', { do: [{ addManaCombo: { n: 2, note: 'spend it only on Dragon spells' } }] }),
    L(-7, '−7: Create four 5/5 red Dragon creature tokens with flying.', { do: [{ createToken: { ...token('Dragon', [5, 5], ['R'], 'Creature — Dragon', ['flying']), n: 4 } }] }),
  ] },

  "Liliana, Death's Majesty": { status: 'full', activated: [
    L(1, '+1: Create a 2/2 black Zombie creature token. Mill two cards.', { do: [{ createToken: token('Zombie', [2, 2], ['B'], 'Creature — Zombie') }, { mill: 2 }] }),
    L(-3, '−3: Return target creature card from your graveyard to the battlefield. That creature is a black Zombie in addition to its other colors and types.', { target: 'card.creature.yourGraveyard', do: [{ reanimate: { addTypes: ['Zombie'], addColors: ['B'] } }] }),
    L(-7, '−7: Destroy all non-Zombie creatures.', { do: [{ destroyAll: { filter: 'creature.nonZombie' } }] }),
  ] },

  'Chandra, Torch of Defiance': { status: 'full', activated: [
    L(1, '+1: Exile the top card of your library. You may cast that card. If you don’t, Chandra deals 2 damage to each opponent.', { do: [{ exileTopMayCast: { elseDamage: 2 } }] }),
    L(1, '+1: Add {R}{R}.', { do: [{ addMana: '{R}{R}' }] }),
    L(-3, '−3: Chandra deals 4 damage to target creature.', { target: 'creature', do: [{ damage: 4 }] }),
    L(-7, '−7: You get an emblem with "Whenever you cast a spell, this emblem deals 5 damage to any target."', { do: [{ emblem: { text: 'Whenever you cast a spell, this emblem deals 5 damage to any target.', triggers: [{ on: 'youCast', target: 'any', text: 'This emblem deals 5 damage to any target.', do: [{ damage: 5 }] }] } }] }),
  ] },

  'Liliana Vess': { status: 'full', activated: [
    L(1, '+1: Target player discards a card.', { target: 'player', do: [{ discard: 1, to: 'target' }] }),
    L(-2, '−2: Search your library for a card, then shuffle and put that card on top.', { do: [{ search: { type: '', to: 'top' } }] }),
    L(-8, '−8: Put all creature cards from all graveyards onto the battlefield under your control.', { do: [{ reanimateAll: { filter: 'Creature' } }] }),
  ] },

  'Narset, Parter of Veils': { status: 'full', static: [{ opponentsDrawMax: 1 }], activated: [
    L(-2, '−2: Look at the top four cards of your library. You may reveal a noncreature, nonland card from among them and put it into your hand. Put the rest on the bottom of your library in a random order.', { do: [{ dig: { n: 4, kinds: [['!Creature', '!Land']], to: 'hand', rest: 'bottom' } }] }),
  ] },

  'Jace Beleren': { status: 'full', activated: [
    L(2, '+2: Each player draws a card.', { do: [{ draw: 1, to: 'eachPlayer' }] }),
    L(-1, '−1: Target player draws a card.', { target: 'player', do: [{ draw: 1, to: 'target' }] }),
    L(-10, '−10: Target player mills twenty cards.', { target: 'player', do: [{ mill: 20, to: 'target' }] }),
  ] },

  'Liliana of the Dark Realms': { status: 'full', activated: [
    L(1, '+1: Search your library for a Swamp card, reveal it, put it into your hand, then shuffle.', { do: [{ search: { type: 'Swamp', to: 'hand' } }] }),
    L(-3, '−3: Target creature gets +X/+X or -X/-X until end of turn, where X is the number of Swamps you control.', { target: 'creature', do: [{ oneOf: { prompt: 'the creature gets +X/+X or −X/−X (X: Swamps you control)?', options: [
      { label: '+X/+X', do: [{ pump: [{ forEach: 'land.you.Swamp' }, { forEach: 'land.you.Swamp' }] }] },
      { label: '−X/−X', do: [{ pump: [{ forEach: 'land.you.Swamp', times: -1 }, { forEach: 'land.you.Swamp', times: -1 }] }] },
    ] } }] }),
    L(-6, '−6: You get an emblem with "Swamps you control have ‘{T}: Add {B}{B}{B}{B}.’"', { do: [{ emblem: { text: 'Swamps you control have "{T}: Add {B}{B}{B}{B}."', static: [{ grantMana: 'BBBB', filter: 'land.you.Swamp' }] } }] }),
  ] },

  'Nicol Bolas, Planeswalker': { status: 'full', activated: [
    L(3, '+3: Destroy target noncreature permanent.', { target: 'permanent.noncreature', do: [{ destroy: true }] }),
    L(-2, '−2: Gain control of target creature.', { target: 'creature', do: [{ gainControl: true }] }),
    L(-9, '−9: Nicol Bolas deals 7 damage to target player or planeswalker. That player or that planeswalker’s controller discards seven cards, then sacrifices seven permanents of their choice.', { target: 'player|planeswalker', do: [{ damage: 7 }, { discard: 7, to: 'targetController' }, { sacrificeEach: { filter: 'permanent', n: 7 }, to: 'targetController' }] }),
  ] },

  'Chandra Nalaar': { status: 'full', activated: [
    L(1, '+1: Chandra Nalaar deals 1 damage to target player or planeswalker.', { target: 'player|planeswalker', do: [{ damage: 1 }] }),
    X('−X: Chandra Nalaar deals X damage to target creature.', { target: 'creature', do: [{ damage: { forEach: 'X' } }] }),
    L(-8, '−8: Chandra Nalaar deals 10 damage to target player or planeswalker and each creature that player or that planeswalker’s controller controls.', { target: 'player|planeswalker', do: [{ damage: 10 }, { damageAll: 10, filter: 'creature', whose: 'targetController' }] }),
  ] },

  'Jace, Unraveler of Secrets': { status: 'full', activated: [
    L(1, '+1: Scry 1, then draw a card.', { do: [{ scry: 1 }, { draw: 1 }] }),
    L(-2, '−2: Return target creature to its owner’s hand.', { target: 'creature', do: [{ toHand: true }] }),
    L(-8, '−8: You get an emblem with "Whenever an opponent casts their first spell each turn, counter that spell."', { do: [{ emblem: { text: 'Whenever an opponent casts their first spell each turn, counter that spell.', triggers: [{ on: 'opponentCasts', if: { eventFirstSpell: true }, text: 'Counter that spell.', do: [{ counter: true, to: 'eventSpell' }] }] } }] }),
  ] },

  'Jace, Memory Adept': { status: 'full', activated: [
    L(1, '+1: Draw a card. Target player mills a card.', { target: 'player', do: [{ draw: 1 }, { mill: 1, to: 'target' }] }),
    L(0, '0: Target player mills ten cards.', { target: 'player', do: [{ mill: 10, to: 'target' }] }),
    L(-7, '−7: Any number of target players each draw twenty cards.', { target: 'player', upTo: 8, do: [{ draw: 20, to: 'target' }] }),
  ] },

  'Tezzeret the Seeker': { status: 'full', activated: [
    L(1, '+1: Untap up to two target artifacts.', { target: 'artifact', upTo: 2, do: [{ tap: false }] }),
    X('−X: Search your library for an artifact card with mana value X or less, put it onto the battlefield, then shuffle.', { do: [{ search: { type: 'Artifact', to: 'battlefield', mvLe: { forEach: 'X' } } }] }),
    L(-5, '−5: Artifacts you control become artifact creatures with base power and toughness 5/5 until end of turn.', { do: [{ animate: { pt: [5, 5], artifact: true }, to: 'all:artifact.you' }] }),
  ] },

  'Elspeth, Knight-Errant': { status: 'full', activated: [
    L(1, '+1: Create a 1/1 white Soldier creature token.', { do: [{ createToken: token('Soldier', [1, 1], ['W'], 'Creature — Soldier') }] }),
    L(1, '+1: Target creature gets +3/+3 and gains flying until end of turn.', { target: 'creature', do: [{ pump: [3, 3] }, { grantKeyword: 'flying' }] }),
    L(-8, '−8: You get an emblem with "Artifacts, creatures, enchantments, and lands you control have indestructible."', { do: [{ emblem: { text: 'Artifacts, creatures, enchantments, and lands you control have indestructible.', static: [{ grant: ['indestructible'], filter: 'permanent.you.nonplaneswalker' }] } }] }),
  ] },

  'Vraska, Golgari Queen': { status: 'full', activated: [
    L(2, '+2: You may sacrifice another permanent. If you do, you gain 1 life and draw a card.', { do: [{ sacrificeEach: { filter: 'permanent.other', n: 1, label: 'permanent' }, to: 'you', mark: 'paid' }, { gainLife: 1, ifMarked: 'paid' }, { draw: 1, ifMarked: 'paid' }] }),
    L(-3, '−3: Destroy target nonland permanent with mana value 3 or less.', { target: 'permanent.mvLe3.nonland', do: [{ destroy: true }] }),
    L(-9, '−9: You get an emblem with "Whenever a creature you control deals combat damage to a player, that player loses the game."', { do: [{ emblem: { text: 'Whenever a creature you control deals combat damage to a player, that player loses the game.', triggers: [{ on: 'combatDamagePlayer', who: 'creature.you', text: 'That player loses the game.', do: [{ loseGame: true, to: 'eventPlayer' }] }] } }] }),
  ] },

  'Garruk, Apex Predator': { status: 'full', activated: [
    L(1, '+1: Destroy another target planeswalker.', { target: 'planeswalker.other', do: [{ destroy: true }] }),
    L(1, '+1: Create a 3/3 black Beast creature token with deathtouch.', { do: [{ createToken: token('Beast', [3, 3], ['B'], 'Creature — Beast', ['deathtouch']) }] }),
    L(-3, '−3: Destroy target creature. You gain life equal to its toughness.', { target: 'creature', do: [{ gainLife: { forEach: 'targetToughness' } }, { destroy: true }] }),
    L(-8, '−8: Target opponent gets an emblem with "Whenever a creature attacks you, it gets +5/+5 and gains trample until end of turn."', { target: 'opponent', do: [{ emblem: { text: 'Whenever a creature attacks you, it gets +5/+5 and gains trample until end of turn.', triggers: [{ on: 'creatureAttacksYou', text: 'It gets +5/+5 and gains trample until end of turn.', do: [{ pump: [5, 5], to: 'eventObject' }, { grantKeyword: 'trample', to: 'eventObject' }] }] }, to: 'target' }] }),
  ] },

  'Ajani, Caller of the Pride': { status: 'full', activated: [
    L(1, '+1: Put a +1/+1 counter on up to one target creature.', { target: 'creature', upTo: 1, do: [{ addCounter: 1 }] }),
    L(-3, '−3: Target creature gains flying and double strike until end of turn.', { target: 'creature', do: [{ grantKeyword: 'flying' }, { grantKeyword: 'double strike' }] }),
    L(-8, '−8: Create X 2/2 white Cat creature tokens, where X is your life total.', { do: [{ createToken: { ...token('Cat', [2, 2], ['W'], 'Creature — Cat'), n: { forEach: 'life' } } }] }),
  ] },

  "Freyalise, Llanowar's Fury": { status: 'full', activated: [
    L(2, '+2: Create a 1/1 green Elf Druid creature token with "{T}: Add {G}."', { do: [{ createToken: { name: 'Elf Druid', pt: [1, 1], colors: ['G'], types: 'Token Creature — Elf Druid', keywords: [], text: '{T}: Add {G}.' } }] }),
    L(-2, '−2: Destroy target artifact or enchantment.', { target: 'artifact|enchantment', do: [{ destroy: true }] }),
    L(-6, '−6: Draw a card for each green creature you control.', { do: [{ draw: { forEach: 'creature.you.green' } }] }),
  ] },

  'Garruk, Cursed Huntsman': { status: 'full', activated: [
    L(0, '0: Create two 2/2 black and green Wolf creature tokens with "When this token dies, put a loyalty counter on each Garruk you control."', { do: [{ createToken: { name: 'Wolf', pt: [2, 2], colors: ['B', 'G'], types: 'Token Creature — Wolf', keywords: [], text: 'When this token dies, put a loyalty counter on each Garruk you control.', n: 2,
      script: { triggers: [{ on: 'dies', text: 'Put a loyalty counter on each Garruk you control.', do: [{ addCounter: { n: 1, kind: 'loyalty' }, to: 'all:planeswalker.you.Garruk' }] }] } } }] }),
    L(-3, '−3: Destroy target creature. Draw a card.', { target: 'creature', do: [{ destroy: true }, { draw: 1 }] }),
    L(-6, '−6: You get an emblem with "Creatures you control get +3/+3 and have trample."', { do: [{ emblem: { text: 'Creatures you control get +3/+3 and have trample.', static: [{ anthem: [3, 3], filter: 'creature.you' }, { grant: ['trample'], filter: 'creature.you' }] } }] }),
  ] },

  'Garruk, Unleashed': { status: 'full', activated: [
    L(1, '+1: Up to one target creature gets +3/+3 and gains trample until end of turn.', { target: 'creature', upTo: 1, do: [{ pump: [3, 3] }, { grantKeyword: 'trample' }] }),
    L(-2, '−2: Create a 3/3 green Beast creature token. Then if an opponent controls more creatures than you, put a loyalty counter on Garruk.', { do: [{ createToken: token('Beast', [3, 3], ['G'], 'Creature — Beast') }, { addCounter: { n: 1, kind: 'loyalty' }, to: 'self', onlyIf: { opponentMore: 'creature' } }] }),
    L(-7, '−7: You get an emblem with "At the beginning of your end step, you may search your library for a creature card, put it onto the battlefield, then shuffle."', { do: [{ emblem: { text: 'At the beginning of your end step, you may search your library for a creature card, put it onto the battlefield, then shuffle.', triggers: [{ on: 'yourEndStep', text: 'You may search your library for a creature card, put it onto the battlefield, then shuffle.', do: [{ search: { type: 'Creature', to: 'battlefield' } }] }] } }] }),
  ] },

  'Kaya, Geist Hunter': { status: 'full', activated: [
    L(1, '+1: Creatures you control gain deathtouch until end of turn. Put a +1/+1 counter on up to one target creature token you control.', { target: 'creature.you.token', upTo: 1, do: [{ grantKeyword: 'deathtouch', to: 'all:creature.you' }, { addCounter: 1 }] }),
    L(-2, '−2: Until end of turn, if one or more tokens would be created under your control, twice that many of those tokens are created instead.', { do: [{ doubleTokensThisTurn: true }] }),
    L(-6, '−6: Exile all cards from all graveyards, then create a 1/1 white Spirit creature token with flying for each card exiled this way.', { do: [{ exileAllGraveyards: { spirits: true } }] }),
  ] },

  'Ajani Goldmane': { status: 'full', activated: [
    L(1, '+1: You gain 2 life.', { do: [{ gainLife: 2 }] }),
    L(-1, '−1: Put a +1/+1 counter on each creature you control. Those creatures gain vigilance until end of turn.', { do: [{ addCounter: 1, to: 'all:creature.you' }, { grantKeyword: 'vigilance', to: 'all:creature.you' }] }),
    L(-6, '−6: Create a white Avatar creature token. It has "This token’s power and toughness are each equal to your life total."', { do: [{ createToken: { name: 'Avatar', pt: [0, 0], colors: ['W'], types: 'Token Creature — Avatar', keywords: [], text: 'This token’s power and toughness are each equal to your life total.', script: { cdaPt: { count: 'life' } } } }] }),
  ] },
  'Domri, Anarch of Bolas': { status: 'full', static: [{ anthem: [1, 0], filter: 'creature.you' }], activated: [
    L(1, '+1: Add {R} or {G}. Creature spells you cast this turn can’t be countered.', { do: [{ oneOf: { prompt: 'add {R} or {G}?', options: [{ label: 'Add {R}', do: [{ addMana: '{R}' }] }, { label: 'Add {G}', do: [{ addMana: '{G}' }] }] } }, { creaturesUncounterable: true }] }),
    L(-2, '−2: Target creature you control fights target creature you don’t control.', { target: 'creature.you', target2: 'creature.notYou', do: [{ fight: 'targets' }] }),
  ] },

  'Ugin, the Ineffable': { status: 'full', static: [{ costLess: 2, color: 'colorless' }], activated: [
    L(1, '+1: Exile the top card of your library face down and look at it. Create a 2/2 colorless Spirit creature token. When that token leaves the battlefield, put the exiled card into your hand.', { do: [{ uginSpirit: true }] }),
    L(-3, '−3: Destroy target permanent that’s one or more colors.', { target: 'permanent.colored', do: [{ destroy: true }] }),
  ] },

  'Professor Onyx': { status: 'full',
    triggers: [
      { on: 'youCastSpell', spell: ['spell.Instant', 'spell.Sorcery'], text: 'Magecraft — Each opponent loses 2 life and you gain 2 life.', do: [{ loseLife: 2, to: 'eachOpponent' }, { gainLife: 2 }] },
      { on: 'youCopySpell', spell: ['spell.Instant', 'spell.Sorcery'], text: 'Magecraft — Each opponent loses 2 life and you gain 2 life.', do: [{ loseLife: 2, to: 'eachOpponent' }, { gainLife: 2 }] },
    ],
    activated: [
      L(1, '+1: You lose 1 life. Look at the top three cards of your library. Put one of them into your hand and the rest into your graveyard.', { do: [{ loseLife: 1, to: 'you' }, { dig: { n: 3, kinds: [], to: 'hand', rest: 'graveyard', must: true } }] }),
      L(-3, '−3: Each opponent sacrifices a creature with the greatest power among creatures that player controls.', { do: [{ sacrificeEach: { filter: 'creature.greatestPower', n: 1, label: 'creature with the greatest power' }, to: 'eachOpponent' }] }),
      L(-8, '−8: Each opponent may discard a card. If they don’t, they lose 3 life. Repeat this process six more times.', { do: [{ discardOrLose: { times: 7, life: 3 } }] }),
    ] },

  'Wrenn and Seven': { status: 'full', activated: [
    L(1, '+1: Reveal the top four cards of your library. Put all land cards revealed this way into your hand and the rest into your graveyard.', { do: [{ revealSplit: { n: 4, kinds: ['Land'], hit: 'hand', miss: 'graveyard' } }] }),
    L(0, '0: Put any number of land cards from your hand onto the battlefield tapped.', { do: [{ putFromHand: { cards: { types: ['Land'] }, tapped: true, any: true } }] }),
    L(-3, '−3: Create a green Treefolk creature token with reach and "This token’s power and toughness are each equal to the number of lands you control."', { do: [{ createToken: { name: 'Treefolk', pt: [0, 0], colors: ['G'], types: 'Token Creature — Treefolk', keywords: ['reach'], text: 'Reach\nThis token’s power and toughness are each equal to the number of lands you control.', script: { cdaPt: { count: 'land.you' } } } }] }),
    L(-8, '−8: Return all permanent cards from your graveyard to your hand. You get an emblem with "You have no maximum hand size."', { do: [{ graveyardToHandAll: 'permanent' }, { emblem: { text: 'You have no maximum hand size.', static: [{ noMaxHandSize: true }] } }] }),
  ] },

  'Grist, the Hunger Tide': { status: 'full', activated: [
    L(1, '+1: Create a 1/1 black and green Insect creature token, then mill a card. If an Insect card was milled this way, put a loyalty counter on Grist and repeat this process.', { do: [{ gristLoop: true }] }),
    L(-2, '−2: You may sacrifice a creature. When you do, destroy target creature or planeswalker.', { target: 'creature|planeswalker', do: [{ sacrificeEach: { filter: 'creature', n: 1, label: 'creature' }, to: 'you', mark: 'paid' }, { destroy: true, ifMarked: 'paid' }] }),
    L(-5, '−5: Each opponent loses life equal to the number of creature cards in your graveyard.', { do: [{ loseLife: { forEach: 'card.creature.yourGraveyard' }, to: 'eachOpponent' }] }),
  ] },

  'Daretti, Scrap Savant': { status: 'full', activated: [
    L(2, '+2: Discard up to two cards, then draw that many cards.', { do: [{ discardThenDraw: 2 }] }),
    L(-2, '−2: Sacrifice an artifact. If you do, return target artifact card from your graveyard to the battlefield.', { target: 'card.artifact.yourGraveyard', do: [{ sacrificeEach: { filter: 'artifact', n: 1, label: 'artifact' }, to: 'you', mark: 'paid' }, { reanimate: true, ifMarked: 'paid' }] }),
    L(-10, '−10: You get an emblem with "Whenever an artifact is put into your graveyard from the battlefield, return that card to the battlefield at the beginning of the next end step."', { do: [{ emblem: { text: 'Whenever an artifact is put into your graveyard from the battlefield, return that card to the battlefield at the beginning of the next end step.', triggers: [{ on: 'artifactToYourGraveyard', text: 'Return that card to the battlefield at the beginning of the next end step.', do: [{ returnAtEndStep: true }] }] } }] }),
  ] },

  'Tezzeret, Betrayer of Flesh': { status: 'full', static: [{ artifactAbilityLess: 2 }], activated: [
    L(1, '+1: Draw two cards. Then discard two cards unless you discard an artifact card.', { do: [{ draw: 2 }, { discard: 2, unless: 'Artifact' }] }),
    L(-2, '−2: Target artifact becomes an artifact creature. If it isn’t a Vehicle, it has base power and toughness 4/4.', { target: 'artifact', do: [{ becomeArtifactCreature: [4, 4] }] }),
    L(-6, '−6: You get an emblem with "Whenever an artifact you control becomes tapped, draw a card."', { do: [{ emblem: { text: 'Whenever an artifact you control becomes tapped, draw a card.', triggers: [{ on: 'artifactYouControlTapped', text: 'Draw a card.', do: [{ draw: 1 }] }] } }] }),
  ] },

  'Jace, Architect of Thought': { status: 'full', activated: [
    L(1, '+1: Until your next turn, whenever a creature an opponent controls attacks, it gets -1/-0 until end of turn.', { do: [{ emblem: { untilYourTurn: true, text: 'Until your next turn, whenever a creature an opponent controls attacks, it gets −1/−0 until end of turn.', triggers: [{ on: 'opponentCreatureAttacks', text: 'It gets −1/−0 until end of turn.', do: [{ pump: [-1, 0], to: 'eventObject' }] }] } }] }),
    L(-2, '−2: Reveal the top three cards of your library. An opponent separates those cards into two piles. Put one pile into your hand and the other on the bottom of your library in any order.', { do: [{ piles: 3 }] }),
    L(-8, '−8: For each player, search that player’s library for a nonland card and exile it, then that player shuffles. You may cast those cards without paying their mana costs.', { do: [{ searchEachExileFree: true }] }),
  ] },
};
