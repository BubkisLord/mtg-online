// Cards that finish the library Commander decks (Edgar, Prossh, Krenko, Tatyova, the Wanderer, Samut,
// Saruman) and raise the precons, written in full. Transforming cards are scripted per face.
// Morph, escape and echo are keywords (keywords.js); devotion is a static the drafter reads (layers.js).

const VAMPIRE_LIFELINK = { name: 'Vampire', pt: [1, 1], colors: ['W', 'B'], types: 'Token Creature — Vampire', keywords: ['lifelink'], text: 'Lifelink' };
const VAMPIRE_FLYER = { name: 'Vampire', pt: [2, 2], colors: ['B'], types: 'Token Creature — Vampire', keywords: ['flying'], text: 'Flying' };
const GOBLIN = { name: 'Goblin', pt: [1, 1], colors: ['R'], types: 'Token Creature — Goblin', keywords: [], text: '' };
const ZOMBIE = { name: 'Zombie', pt: [2, 2], colors: ['B'], types: 'Token Creature — Zombie', keywords: [], text: '' };
const KOBOLD = { name: 'Kobolds of Kher Keep', pt: [0, 1], colors: ['R'], types: 'Token Creature — Kobold', keywords: [], text: '' };
const BASICS = ['Plains', 'Island', 'Swamp', 'Mountain', 'Forest'];
const BLOODLINE3 = { selfCounters: { kind: 'bloodline', n: 3 } };

export const DECK_SCRIPTS = {
  // ---- Edgar's Vampires ----
  'Edgar, Charmed Groom': { status: 'full',
    static: [{ anthem: [1, 1], filter: 'creature.you.other.Vampire' }],
    triggers: [{ on: 'dies', text: 'When Edgar dies, return it to the battlefield transformed under its owner’s control.', do: [{ returnDiedTransformed: true }] }] },
  "Edgar Markov's Coffin": { status: 'full', triggers: [{ on: 'yourUpkeep',
    text: 'At the beginning of your upkeep, create a 1/1 white and black Vampire creature token with lifelink and put a bloodline counter on Edgar Markov’s Coffin. Then if there are three or more bloodline counters on it, remove those counters and transform it.',
    do: [{ createToken: VAMPIRE_LIFELINK }, { addCounter: { n: 1, kind: 'bloodline' }, to: 'self' }, { transformSelf: true, onlyIf: BLOODLINE3 }, { clearCounters: 'bloodline', onlyIf: BLOODLINE3 }] }] },
  'Bloodline Keeper': { status: 'full', activated: [
    { cost: '{T}', text: '{T}: Create a 2/2 black Vampire creature token with flying.', do: [{ createToken: VAMPIRE_FLYER }] },
    { cost: '{B}', if: { control: 'permanent.you.Vampire', n: 5 }, text: '{B}: Transform this creature. Activate only if you control five or more Vampires.', do: [{ transformSelf: true }] },
  ] },
  'Lord of Lineage': { status: 'full', static: [{ anthem: [2, 2], filter: 'creature.you.other.Vampire' }],
    activated: [{ cost: '{T}', text: '{T}: Create a 2/2 black Vampire creature token with flying.', do: [{ createToken: VAMPIRE_FLYER }] }] },
  'Voldaren Bloodcaster': { status: 'full', triggers: [
    { on: 'dies', who: 'creature.you.nontoken.other', orSelf: true, text: 'Whenever this creature or another nontoken creature you control dies, create a Blood token.', do: [{ createToken: { kind: 'Blood' } }] },
    { on: 'youCreateToken', filter: 'artifact.Blood', if: { control: 'artifact.you.Blood', n: 5 }, text: 'Whenever you create a Blood token, if you control five or more Blood tokens, transform this creature.', do: [{ transformSelf: true }] },
  ] },
  'Bloodbat Summoner': { status: 'full', triggers: [{ on: 'yourCombat', target: 'artifact.you.Blood', upTo: 1,
    text: 'At the beginning of combat on your turn, up to one target Blood token you control becomes a 2/2 black Bat creature with flying and haste in addition to its other types.',
    do: [{ animate: { pt: [2, 2], types: ['Bat'], colors: ['B'], keywords: ['flying', 'haste'], lasting: true }, to: 'target' }] }] },

  // ---- Prossh and Tatyova / the Wanderer ----
  'Prossh, Skyraider of Kher': { status: 'full',
    triggers: [{ on: 'castSelf', text: 'When you cast this spell, create X 0/1 red Kobold creature tokens named Kobolds of Kher Keep, where X is the amount of mana spent to cast it.', do: [{ createToken: { ...KOBOLD, n: { forEach: 'eventManaSpent' } } }] }],
    activated: [{ cost: '', sacrificeCost: 'creature.you.other', text: 'Sacrifice another creature: Prossh gets +1/+0 until end of turn.', do: [{ pump: [1, 0], to: 'self' }] }] },
  'Hydroid Krasis': { status: 'full', entersWith: { '+1/+1': 'X' },
    triggers: [{ on: 'castSelf', text: 'When you cast this spell, you gain half X life and draw half X cards. Round down each time.', do: [{ gainLife: { forEach: 'eventHalfX' } }, { draw: { forEach: 'eventHalfX' } }] }] },
  'Field of the Dead': { status: 'full', entersTapped: true,
    triggers: [{ on: 'etb', who: 'land.you.other', orSelf: true, if: { differentNames: { filter: 'land.you', n: 7 } }, text: 'Whenever this land or another land you control enters, if you control seven or more lands with different names, create a 2/2 black Zombie creature token.', do: [{ createToken: ZOMBIE }] }] },
  'Dryad of the Ilysian Grove': { status: 'full', static: [
    { extraLands: 1 },
    // "Lands you control are every basic land type in addition to their other types." (and tap for any colour)
    ...BASICS.map((t) => ({ addSubtype: t, filter: 'land.you' })),
    { grantMana: 'any', filter: 'land.you' },
  ] },

  // ---- Krenko's Goblins ----
  'Goblin Rabblemaster': { status: 'full',
    static: [{ grant: ['attacksEachCombat'], filter: 'creature.you.other.Goblin' }],
    triggers: [
      { on: 'yourCombat', text: 'At the beginning of combat on your turn, create a 1/1 red Goblin creature token with haste.', do: [{ createToken: { ...GOBLIN, keywords: ['haste'], text: 'Haste' } }] },
      { on: 'attacks', text: 'Whenever this creature attacks, it gets +1/+0 until end of turn for each other attacking Goblin.', do: [{ pump: [{ forEach: 'creature.attacking.other.Goblin' }, 0], to: 'self' }] },
    ] },
  'Den of the Bugbear': { status: 'full', entersTapped: { maxLands: 1 },
    activated: [{ cost: '{3}{R}', text: '{3}{R}: Until end of turn, this land becomes a 3/2 red Goblin creature with “Whenever this creature attacks, create a 1/1 red Goblin creature token that’s tapped and attacking.” It’s still a land.', do: [{ animate: { pt: [3, 2], types: ['Goblin'], colors: ['R'] }, to: 'self' }] }],
    // it attacks only while animated, so its own trigger stands for the granted one
    triggers: [{ on: 'attacks', text: 'Whenever this creature attacks, create a 1/1 red Goblin creature token that’s tapped and attacking.', do: [{ createToken: { ...GOBLIN, tapped: true, attacking: true } }] }] },

  // ---- Etali (the Wanderer, Samut) ----
  'Etali, Primal Conqueror': { status: 'full',
    triggers: [{ on: 'etb', text: 'When Etali enters, each player exiles cards from the top of their library until they exile a nonland card. You may cast any number of spells from among the nonland cards exiled this way without paying their mana costs.', do: [{ eachExileUntilNonland: true }] }],
    activated: [{ cost: '{9}{G/P}', speed: 'sorcery', text: '{9}{G/P}: Transform Etali. Activate only as a sorcery.', do: [{ transformSelf: true }] }] },
  'Etali, Primal Sickness': { status: 'full', triggers: [{ on: 'combatDamagePlayer', text: 'Whenever Etali deals combat damage to a player, they get that many poison counters.', do: [{ poisonEvent: true }] }] },

  // ---- Saruman ----
  Shadowspear: { status: 'full',
    static: [{ anthem: [1, 1], filter: 'creature.equipped' }, { grant: ['trample', 'lifelink'], filter: 'creature.equipped' }],
    activated: [{ cost: '{1}', text: '{1}: Permanents your opponents control lose hexproof and indestructible until end of turn.', do: [{ stripHexInd: true }] }] },
};
