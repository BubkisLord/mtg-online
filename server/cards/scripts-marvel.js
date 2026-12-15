// Hand-written scripts for the Marvel cards (Marvel's Spider-Man, Marvel Super Heroes and their Commander
// decks), for cards whose text the drafter (drafter.js) doesn't read. Same format as scripts.js; merged into
// SCRIPTS. Tested in test/marvel.test.js. Double-faced cards are keyed by face name; transforming is by hand.

const SPIDER = { name: 'Spider', pt: [2, 1], colors: ['G'], types: 'Token Creature — Spider', keywords: ['reach'], text: 'Reach' };
const ILLUSION = { name: 'Illusion Villain', pt: [3, 3], colors: ['U'], types: 'Token Creature — Illusion Villain', keywords: [], text: '' };
const OTHER_SPIDERS = 'all:creature.you.Spider.other';

export const MARVEL_SCRIPTS = {
  'Cosmic Spider-Man': { status: 'full', triggers: [
    { on: 'yourCombat', text: 'At the beginning of combat on your turn, other Spiders you control gain flying, first strike, trample, lifelink, and haste until end of turn.',
      do: ['flying', 'first strike', 'trample', 'lifelink', 'haste'].map((k) => ({ grantKeyword: k, to: OTHER_SPIDERS })) },
  ] },
  'Aunt May': { status: 'full', triggers: [
    { on: 'etb', who: 'creature.you.other', text: 'Whenever another creature you control enters, you gain 1 life.', do: [{ gainLife: 1 }] },
    { on: 'etb', who: 'creature.you.other.Spider', text: "If it's a Spider, put a +1/+1 counter on it.", do: [{ addCounter: 1, to: 'eventObject' }] },
  ] },
  // fronts: "Transform ~" as a sorcery-speed ability
  'Peter Parker': { status: 'full', activated: [{ cost: '{1}{G}{W}{U}', speed: 'sorcery', text: '{1}{G}{W}{U}: Transform Peter Parker. Activate only as a sorcery.', do: [{ transformSelf: true }] }], triggers: [
    { on: 'etb', text: 'When Peter Parker enters, create a 2/1 green Spider creature token with reach.', do: [{ createToken: SPIDER }] },
  ] },
  'Miles Morales': { status: 'full', activated: [{ cost: '{3}{R}{G}{W}', speed: 'sorcery', text: '{3}{R}{G}{W}: Transform Miles Morales. Activate only as a sorcery.', do: [{ transformSelf: true }] }], triggers: [
    { on: 'etb', target: 'creature', upTo: 2, text: 'When Miles Morales enters, put a +1/+1 counter on each of up to two target creatures.', do: [{ addCounter: 1 }] },
  ] },
  'Eddie Brock': { status: 'full', activated: [{ cost: '{3}{B}{R}{G}', speed: 'sorcery', text: '{3}{B}{R}{G}: Transform Eddie Brock. Activate only as a sorcery.', do: [{ transformSelf: true }] }], triggers: [
    { on: 'etb', target: 'card.creature.yourGraveyard.mvLe1', text: 'When Eddie Brock enters, return target creature card with mana value 1 or less from your graveyard to the battlefield.', do: [{ reanimate: true }] },
  ] },
  // web-slinging: keywords.js
  'Spider-Man India': { status: 'full', triggers: [
    { on: 'youCastSpell', spell: 'spell.creature', target: 'creature.you', text: "Pavitr's Sevā — Whenever you cast a creature spell, put a +1/+1 counter on target creature you control. It gains flying until end of turn.", do: [{ addCounter: 1 }, { grantKeyword: 'flying' }] },
  ] },
  // surveil X: by hand
  'Spider-Man Noir': { status: 'partial', triggers: [
    { on: 'creatureYouControlAttacks', if: { attackedAlone: true }, text: 'Whenever a creature you control attacks alone, put a +1/+1 counter on it.', do: [{ addCounter: 1, to: 'eventObject' }] },
  ] },
  // removing stun counters to draw: by hand
  'Sensational Spider-Man': { status: 'partial', triggers: [
    { on: 'attacks', target: 'creature.notYou', text: 'Whenever Sensational Spider-Man attacks, tap target creature defending player controls and put a stun counter on it.', do: [{ tap: true }, { addCounter: { n: 1, kind: 'stun' } }] },
  ] },
  // "if he was cast" isn't checked; the damage replacement is by hand
  'Anti-Venom, Horrifying Healer': { status: 'partial', triggers: [
    { on: 'etb', target: 'card.creature.yourGraveyard', text: 'When Anti-Venom enters, if he was cast, return target creature card from your graveyard to the battlefield.', do: [{ reanimate: true }] },
  ] },
  // the attack and sacrifice riders, and mayhem: by hand
  'Carnage, Crimson Chaos': { status: 'partial', triggers: [
    { on: 'etb', target: 'card.creature.yourGraveyard.mvLe3', text: 'When Carnage enters, return target creature card with mana value 3 or less from your graveyard to the battlefield.', do: [{ reanimate: true }] },
  ] },
  // exiling the tokens when Mysterio leaves: by hand
  'Mysterio, Master of Illusion': { status: 'partial', triggers: [
    { on: 'etb', text: 'When Mysterio enters, create a 3/3 blue Illusion Villain creature token for each nontoken Villain you control.', do: [{ createToken: { ...ILLUSION, n: { forEach: 'creature.you.Villain.nontoken' } } }] },
  ] },
  'Morlun, Devourer of Spiders': { status: 'full', entersWith: { '+1/+1': 'X' }, triggers: [
    { on: 'etb', target: 'opponent', text: 'When Morlun enters, he deals X damage to target opponent.', do: [{ damage: { forEach: 'X' } }] },
  ] },
  // "with different names" isn't checked
  'Behold the Sinister Six!': { status: 'partial', spell: [
    { target: 'card.creature.yourGraveyard', upTo: 6, text: 'Return up to six target creature cards with different names from your graveyard to the battlefield.', do: [{ reanimate: true }] },
  ] },
  // the fifth plan counter: by hand
  'Doom Reigns Supreme': { status: 'partial', triggers: [
    { on: 'etb', who: 'creature.you.Villain', text: 'Whenever a Villain you control enters, each opponent loses 1 life and you gain 1 life. Put a plan counter on this enchantment.', do: [{ loseLife: 1, to: 'eachOpponent' }, { gainLife: 1 }, { addCounter: { n: 1, kind: 'plan' }, to: 'self' }] },
  ] },
  // winning with an empty library: by hand
  'Doctor Doom, Unrivaled': { status: 'partial', activated: [
    { cost: '{T}', text: '{T}: You draw a card and lose 1 life.', do: [{ draw: 1 }, { loseLife: 1, to: 'you' }] },
  ] },
'Scarlet Spider, Ben Reilly': { status: 'full', entersWith: { '+1/+1': { forEach: 'webSlungMv' } } },
  'Spiders-Man, Heroic Horde': { status: 'full', triggers: [
    { on: 'etb', if: { webSlung: true }, text: 'When Spiders-Man enters, if they were cast using web-slinging, you gain 3 life and create two 2/1 green Spider creature tokens with reach.', do: [{ gainLife: 3 }, { createToken: { ...SPIDER, n: 2 } }] },
  ] },
  // power-up: once per game, cheaper the turn he entered (triggers.js)
  'Thanos, the Mad Titan': { status: 'full', activated: [
    { cost: '{C}{W}{U}{B}{R}{G}', powerUp: true, text: 'Power-up — {C}{W}{U}{B}{R}{G}: Put two +1/+1 counters on Thanos. Choose odd or even. Destroy each other creature with mana value of the chosen quality.',
      do: [{ addCounter: 2, to: 'self' }, { oneOf: { prompt: 'destroy each other creature with odd or even mana value?', options: [
        { label: 'Odd', do: [{ destroyAll: { filter: 'creature.other.mvOdd' } }] },
        { label: 'Even', do: [{ destroyAll: { filter: 'creature.other.mvEven' } }] },
      ] } }] },
  ] },
  // looking at the top seven: by hand
  'Nick Fury, Agent of S.H.I.E.L.D.': { status: 'partial', activated: [
    { cost: '{W}{U}{B}{R}{G}', powerUp: true, text: 'Power-up — {W}{U}{B}{R}{G}: Put two +1/+1 counters on Nick Fury, then look at the top seven cards of your library (by hand).', do: [{ addCounter: 2, to: 'self' }] },
  ] },
};
