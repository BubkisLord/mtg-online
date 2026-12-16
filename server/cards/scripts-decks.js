// Cards that finish the library Commander decks (Edgar, Prossh, Krenko, Tatyova, the Wanderer, Samut,
// Saruman) and raise the precons, written in full. Transforming cards are scripted per face.
// Morph, escape and echo are keywords (keywords.js); devotion is a static the drafter reads (layers.js).

const VAMPIRE_LIFELINK = { name: 'Vampire', pt: [1, 1], colors: ['W', 'B'], types: 'Token Creature — Vampire', keywords: ['lifelink'], text: 'Lifelink' };
const VAMPIRE_FLYER = { name: 'Vampire', pt: [2, 2], colors: ['B'], types: 'Token Creature — Vampire', keywords: ['flying'], text: 'Flying' };
const GOBLIN = { name: 'Goblin', pt: [1, 1], colors: ['R'], types: 'Token Creature — Goblin', keywords: [], text: '' };
const ZOMBIE = { name: 'Zombie', pt: [2, 2], colors: ['B'], types: 'Token Creature — Zombie', keywords: [], text: '' };
const KOBOLD = { name: 'Kobolds of Kher Keep', pt: [0, 1], colors: ['R'], types: 'Token Creature — Kobold', keywords: [], text: '' };
const BASICS = ['Plains', 'Island', 'Swamp', 'Mountain', 'Forest'];
const tok = (name, colors, pt = [1, 1], extra = {}) => ({ name, pt, colors, types: `Token ${extra.artifact ? 'Artifact ' : ''}Creature — ${name}`, keywords: extra.keywords || [], text: extra.text || '' });
const WARRIOR = tok('Warrior', ['R']);
const HUMAN = tok('Human', ['W']);
const RAT = tok('Rat', ['B']);
const FLYING_SPIRIT = tok('Spirit', ['W'], [1, 1], { keywords: ['flying'], text: 'Flying' });
const THOPTER = tok('Thopter', [], [1, 1], { artifact: true, keywords: ['flying'], text: 'Flying' });
const ELEMENTAL = tok('Elemental', ['R'], [1, 1], { keywords: ['haste'], text: 'Haste' });
const HAS_COMMANDER = { control: 'permanent.you.commander' };
const PAGE4 = { selfCounters: { kind: 'page', n: 4 } };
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
  // ---- Keen Engineering ----
  'All Is Dust': { status: 'full', spell: [{ text: 'Each player sacrifices all permanents they control that are one or more colors.', do: [{ sacrificeAll: { filter: 'permanent.colored' } }] }] },
  'Master Transmuter': { status: 'full', activated: [{ cost: '{U}, {T}', sacrificeCost: 'artifact.you', bounceCost: true,
    text: '{U}, {T}, Return an artifact you control to its owner’s hand: You may put an artifact card from your hand onto the battlefield.',
    do: [{ putFromHand: { cards: { types: ['Artifact'] } } }] }] },
  'Misleading Signpost': { status: 'full', triggers: [{ on: 'etb', target: 'creature.attacking', upTo: 1,
    text: 'When this artifact enters during the declare attackers step, you may reselect which player or permanent target attacking creature is attacking.',
    do: [{ redirectAttack: true }] }] },
  Duplicant: { status: 'full', triggers: [{ on: 'etb', target: 'creature.nontoken', upTo: 1,
    text: 'Imprint — When this creature enters, you may exile target nontoken creature. (It has the power, toughness and creature types of the last creature card exiled with it.)',
    do: [{ imprintExile: true }] }] },
  'Forsaken Monument': { status: 'full',
    static: [{ anthem: [2, 2], filter: 'creature.you.colorless' }, { colorlessExtra: true }],
    triggers: [{ on: 'youCastSpell', spell: 'spell.colorless', text: 'Whenever you cast a colorless spell, you gain 2 life.', do: [{ gainLife: 2 }] }] },
  'Graaz, Unstoppable Juggernaut': { status: 'full', static: [
    // every creature you control is a Juggernaut (Graaz is one; it makes the rest Juggernauts)
    { grant: ['attacksEachCombat', 'unblockableByWalls'], filter: 'creature.you' },
    { basePt: [5, 3], filter: 'creature.you.other' },
    { addSubtype: 'Juggernaut', filter: 'creature.you.other' },
  ] },
  'Mazemind Tome': { status: 'full',
    activated: [
      { cost: '{T}', text: '{T}, Put a page counter on this artifact: Scry 1.', do: [{ addCounter: { n: 1, kind: 'page' }, to: 'self' }, { scry: 1 }, { gainLife: 4, onlyIf: PAGE4 }, { exile: true, to: 'self', onlyIf: PAGE4 }] },
      { cost: '{2}, {T}', text: '{2}, {T}, Put a page counter on this artifact: Draw a card.', do: [{ addCounter: { n: 1, kind: 'page' }, to: 'self' }, { draw: 1 }, { gainLife: 4, onlyIf: PAGE4 }, { exile: true, to: 'self', onlyIf: PAGE4 }] },
    ] },
  'Myr Battlesphere': { status: 'full', triggers: [
    { on: 'etb', text: 'When this creature enters, create four 1/1 colorless Myr artifact creature tokens.', do: [{ createToken: { name: 'Myr', pt: [1, 1], colors: [], types: 'Token Artifact Creature — Myr', keywords: [], text: '', n: 4 } }] },
    { on: 'attacks', text: 'Whenever this creature attacks, you may tap X untapped Myr you control. If you do, it gets +X/+0 until end of turn and deals X damage to the player or planeswalker it’s attacking.', do: [{ battlesphere: true }] },
  ] },
  Nettlecyst: { status: 'full',
    static: [{ anthem: [{ forEach: 'artifact|enchantment.you' }, { forEach: 'artifact|enchantment.you' }], filter: 'creature.equipped' }],
    triggers: [{ on: 'etb', do: [{ createToken: { name: 'Phyrexian Germ', pt: [0, 0], colors: ['B'], types: 'Token Creature — Phyrexian Germ', keywords: [], text: '' } }, { attachSelf: 'created' }], text: 'Living weapon: create a 0/0 black Phyrexian Germ token, then attach this to it.' }] },
  "Nevinyrral's Disk": { status: 'full', entersTapped: true,
    activated: [{ cost: '{1}, {T}', text: '{1}, {T}: Destroy all artifacts, creatures, and enchantments.', do: [{ destroyAll: { filter: 'artifact|creature|enchantment' } }] }] },
  'Fall from Favor': { status: 'full', aura: 'creature',
    static: [{ grant: ['doesntUntapUnlessMonarch'], filter: 'creature.enchanted' }],
    triggers: [{ on: 'etb', text: 'When this Aura enters, tap enchanted creature and you become the monarch.', do: [{ tap: true, to: 'attached' }, { monarch: true }] }] },
  'Padeem, Consul of Innovation': { status: 'full',
    static: [{ grant: ['hexproof'], filter: 'artifact.you' }],
    triggers: [{ on: 'yourUpkeep', if: 'greatestMvArtifact', text: 'At the beginning of your upkeep, if you control the artifact with the greatest mana value or tied for the greatest mana value, draw a card.', do: [{ draw: 1 }] }] },
  "Tamiyo's Logbook": { status: 'full', activated: [{ cost: '{5}{U}, {T}', less: { forEach: 'artifact.you.other' }, text: '{5}{U}, {T}: Draw a card. This ability costs {1} less to activate for each other artifact you control.', do: [{ draw: 1 }] }] },
  'Shimmer Myr': { status: 'full', static: [{ flashFor: 'Artifact' }] },

  // ---- Mardu Surge ----
  'Neriv, Crackling Vanguard': { status: 'full', triggers: [
    { on: 'etb', text: 'When Neriv enters, create two 1/1 red Goblin creature tokens.', do: [{ createToken: { ...GOBLIN, n: 2 } }] },
    { on: 'attacks', text: 'Whenever Neriv attacks, exile a number of cards from the top of your library equal to the number of differently named tokens you control. During any turn you attacked with a commander, you may play those cards.', do: [{ nerivExile: true }] },
  ] },
  'Ainok Strike Leader': { status: 'full',
    triggers: [{ on: 'youAttack', if: { attackWithSelfOrCommander: true }, text: 'Whenever you attack with this creature and/or your commander, for each opponent, create a 1/1 red Goblin creature token that’s tapped and attacking that player.', do: [{ attackingTokensEach: GOBLIN }] }],
    activated: [{ cost: 'sacrifice', text: 'Sacrifice this creature: Creature tokens you control gain indestructible until end of turn.', do: [{ grantKeyword: 'indestructible', to: 'all:permanent.you.creature.token' }] }] },
  'Ironwill Forger': { status: 'full', triggers: [{ on: 'yourCombat', if: HAS_COMMANDER, target: 'creature.you.nonLegendary', text: 'Lieutenant — At the beginning of combat on your turn, if you control your commander, target nonlegendary creature you control gains myriad until end of turn.', do: [{ grantKeyword: 'myriad' }] }] },
  'Will of the Mardu': { status: 'full', commanderBoth: true, modes: [
    { target: 'player', text: 'Create a number of 1/1 red Warrior creature tokens equal to the number of creatures target player controls', do: [{ createToken: { ...WARRIOR, n: { forEach: 'targetPlayerCreatures' } } }] },
    { target: 'creature', text: 'Will of the Mardu deals damage to target creature equal to the number of creatures you control', do: [{ damage: { forEach: 'creature.you' } }] },
  ] },
  'Bone Devourer': { status: 'full', entersWith: { '+1/+1': { forEach: 'creaturesDiedThisTurn' } },
    triggers: [{ on: 'dies', text: 'When this creature dies, you draw X cards and you lose X life, where X is the number of +1/+1 counters on it.', do: [{ draw: { forEach: 'selfCounters:+1/+1' } }, { loseLife: { forEach: 'selfCounters:+1/+1' } }] }] },
  'Within Range': { status: 'full', triggers: [
    { on: 'etb', text: 'When this enchantment enters, create two 1/1 red Warrior creature tokens.', do: [{ createToken: { ...WARRIOR, n: 2 } }] },
    { on: 'youAttack', text: 'Whenever you attack, each opponent loses life equal to the number of creatures attacking them.', do: [{ attackersDrain: true }] },
  ] },
  'Infantry Shield': { status: 'full',
    static: [{ grant: ['menace'], filter: 'creature.equipped' }],
    triggers: [{ on: 'attacks', who: 'equipped', text: 'Equipped creature has mobilize X, where X is its power.', do: [{ mobilize: 'subjectPower' }] }] },
  'Redoubled Stormsinger': { status: 'full', triggers: [{ on: 'attacks', text: 'Whenever this creature attacks, for each creature token you control that entered this turn, create a tapped and attacking token that’s a copy of that token. At the beginning of the next end step, sacrifice those tokens.', do: [{ stormsinger: true }] }] },
  'Adeline, Resplendent Cathar': { status: 'full', cdaPt: { count: 'creature.you', powerOnly: true },
    triggers: [{ on: 'youAttack', text: 'Whenever you attack, for each opponent, create a 1/1 white Human creature token that’s tapped and attacking that player or a planeswalker they control.', do: [{ attackingTokensEach: HUMAN }] }] },
  "Commander's Insignia": { status: 'full', static: [{ anthem: [{ forEach: 'commanderCasts' }, { forEach: 'commanderCasts' }], filter: 'creature.you' }] },
  'Divine Visitation': { status: 'full', static: [{ tokensAreAngels: true }] },
  'Twilight Drover': { status: 'full',
    triggers: [{ on: 'leaves', who: 'creature.token', text: 'Whenever a creature token leaves the battlefield, put a +1/+1 counter on this creature.', do: [{ addCounter: 1, to: 'self' }] }],
    activated: [{ cost: '{2}{W}', removeCounters: { n: 1, kind: '+1/+1' }, text: '{2}{W}, Remove a +1/+1 counter from this creature: Create two 1/1 white Spirit creature tokens with flying.', do: [{ createToken: { ...FLYING_SPIRIT, n: 2 } }] }] },
  'Chittering Witch': { status: 'full',
    triggers: [{ on: 'etb', text: 'When this creature enters, create a number of 1/1 black Rat creature tokens equal to the number of opponents you have.', do: [{ createToken: { ...RAT, n: { forEach: 'opponents' } } }] }],
    activated: [{ cost: '{1}{B}', sacrificeCost: 'creature.you', target: 'creature', text: '{1}{B}, Sacrifice a creature: Target creature gets -2/-2 until end of turn.', do: [{ pump: [-2, -2] }] }] },
  'Eliminate the Competition': { status: 'full', additional: { sacrificeX: 'creature.you' }, spell: [{ target: 'creature', count: 'X', do: [{ destroy: true }] }] },
  'Gix, Yawgmoth Praetor': { status: 'full',
    triggers: [{ on: 'combatDamagePlayer', who: 'creature', orSelf: true, if: { eventPlayerOpponent: true }, text: 'Whenever a creature deals combat damage to one of your opponents, its controller may pay 1 life. If they do, they draw a card.', do: [{ payLifeDraw: true }] }],
    activated: [{ cost: '{4}{B}{B}{B}', target: 'opponent', text: '{4}{B}{B}{B}, Discard X cards: Exile the top X cards of target opponent’s library. You may play lands and cast spells from among cards exiled this way without paying their mana costs.', do: [{ gixExile: true }] }] },
  'Mindblade Render': { status: 'full', triggers: [{ on: 'opponentsHitBy', filter: 'creature.Warrior', text: 'Whenever your opponents are dealt combat damage, if any of that damage was dealt by a Warrior, you draw a card and you lose 1 life.', do: [{ draw: 1 }, { loseLife: 1 }] }] },
  'Grenzo, Havoc Raiser': { status: 'full', triggers: [{ on: 'combatDamagePlayer', who: 'creature.you', orSelf: true, text: 'Whenever a creature you control deals combat damage to a player, choose one —', modes: [
    { target: 'creature.defending', text: 'Goad target creature that player controls', do: [{ goad: true }] },
    { text: 'Exile the top card of that player’s library. Until end of turn, you may cast that card and you may spend mana as though it were mana of any color to cast that spell', do: [{ exileTopOfEventPlayer: true }] },
  ] }] },
  'Legion Warboss': { status: 'full', triggers: [{ on: 'yourCombat', text: 'At the beginning of combat on your turn, create a 1/1 red Goblin creature token. That token gains haste until end of turn and attacks this combat if able.', do: [{ createToken: { ...GOBLIN, tempKeywords: ['haste', 'attacksEachCombat'] } }] }] },
  'Tempt with Vengeance': { status: 'full', spell: [{ do: [{ tempt: { ...ELEMENTAL, n: { forEach: 'X' } } }] }] },
  'Bitter Triumph': { status: 'full', additional: { discardOrLife: 3 }, spell: [{ target: 'creature|planeswalker', do: [{ destroy: true }] }] },
  'Loyal Apprentice': { status: 'full', triggers: [{ on: 'yourCombat', if: HAS_COMMANDER, text: 'Lieutenant — At the beginning of combat on your turn, if you control your commander, create a 1/1 colorless Thopter artifact creature token with flying. That token gains haste until end of turn.', do: [{ createToken: { ...THOPTER, tempKeywords: ['haste'] } }] }] },
  'Thalisse, Reverent Medium': { status: 'full', triggers: [{ on: 'eachEndStep', text: 'At the beginning of each end step, create X 1/1 white Spirit creature tokens with flying, where X is the number of tokens you created this turn.', do: [{ createToken: { ...FLYING_SPIRIT, n: { forEach: 'tokensMadeThisTurn' } } }] }] },
  'Zurgo Stormrender': { status: 'full', triggers: [{ on: 'leaves', who: 'creature.token.you', text: 'Whenever a creature token you control leaves the battlefield, draw a card if it was attacking. Otherwise, each opponent loses 1 life.', do: [{ draw: 1, onlyIf: { eventIs: 'creature.attacking' } }, { loseLife: 1, to: 'eachOpponent', onlyIf: { eventIsNot: 'creature.attacking' } }] }] },
};
