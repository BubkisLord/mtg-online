// Cards that finish the library Commander decks (Edgar, Prossh, Krenko, Tatyova, the Wanderer, Samut,
// Saruman) and raise the precons, written in full. Transforming cards are scripted per face.
// Morph, escape and echo are keywords (keywords.js); devotion is a static the drafter reads (layers.js).

const VAMPIRE_LIFELINK = { name: 'Vampire', pt: [1, 1], colors: ['W', 'B'], types: 'Token Creature — Vampire', keywords: ['lifelink'], text: 'Lifelink' };
const VAMPIRE_FLYER = { name: 'Vampire', pt: [2, 2], colors: ['B'], types: 'Token Creature — Vampire', keywords: ['flying'], text: 'Flying' };
const GOBLIN = { name: 'Goblin', pt: [1, 1], colors: ['R'], types: 'Token Creature — Goblin', keywords: [], text: '' };
const ZOMBIE = { name: 'Zombie', pt: [2, 2], colors: ['B'], types: 'Token Creature — Zombie', keywords: [], text: '' };
const KOBOLD = { name: 'Kobolds of Kher Keep', pt: [0, 1], colors: ['R'], types: 'Token Creature — Kobold', keywords: [], text: '' };
const BASICS = ['Plains', 'Island', 'Swamp', 'Mountain', 'Forest'];
const ANGEL_WARRIOR = { name: 'Angel Warrior', pt: [4, 4], colors: ['W'], types: 'Token Creature — Angel Warrior', keywords: ['flying', 'vigilance'], text: '' };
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

const PERMANENT_TYPES = ['Artifact', 'Creature', 'Enchantment', 'Land', 'Planeswalker', 'Battle'];
const DRAGON_RED = tok('Dragon', ['R'], [2, 2], { keywords: ['flying'], text: 'Flying\n{R}: This token gets +1/+0 until end of turn.' });
const DRAGON_EGG = { ...tok('Dragon Egg', ['R'], [0, 2], { keywords: ['defender'], text: 'Defender\nWhen this token dies, create a 2/2 red Dragon creature token with flying and “{R}: This token gets +1/+0 until end of turn.”' }), types: 'Token Creature — Dragon Egg',
  script: { triggers: [{ on: 'dies', text: 'When this token dies, create a 2/2 red Dragon creature token with flying and “{R}: This token gets +1/+0 until end of turn.”', do: [{ createToken: { ...DRAGON_RED, script: { activated: [{ cost: '{R}', text: '{R}: This token gets +1/+0 until end of turn.', do: [{ pump: [1, 0], to: 'self' }] }] } } }] }] } };
const KAROX = { name: 'Karox Bladewing', pt: [4, 4], colors: ['R'], types: 'Legendary Token Creature — Dragon', keywords: ['flying'], text: 'Flying' };

const GOLEM = (kw) => tok('Golem', [], [3, 3], { artifact: true, keywords: [kw], text: kw[0].toUpperCase() + kw.slice(1) });

const SAPROLING = tok('Saproling', ['G']);
// "each non-Equipment artifact and non-Aura enchantment you control with mana value 4 or greater" (Bello)
const BELLO = 'artifact|enchantment.you.nonEquipment.nonAura.mv4';
export const DECK_SCRIPTS = {
  // ---- Edgar's Vampires ----
  'Edgar, Charmed Groom': { status: 'full',
    static: [{ anthem: [1, 1], filter: 'creature.you.other.Vampire' }],
    triggers: [{ on: 'dies', text: 'When Edgar dies, return it to the battlefield transformed under its owner’s control.', do: [{ returnDiedTransformed: true }] }] },
  "Edgar Markov's Coffin": { status: 'full', triggers: [{ on: 'yourUpkeep',
    text: 'At the beginning of your upkeep, create a 1/1 white and black Vampire creature token with lifelink and put a bloodline counter on Edgar Markov’s Coffin. Then if there are three or more bloodline counters on it, remove those counters and transform it.',
    do: [{ createToken: VAMPIRE_LIFELINK }, { addCounter: { n: 1, kind: 'bloodline' }, to: 'self' }, { transformSelf: true, onlyIf: BLOODLINE3 }, { clearCounters: 'bloodline', onlyIf: BLOODLINE3 }] }] },
  // Auras and Equipment come back from the graveyard onto the enchanted creature; the anthem counts what is attached
  'Mantle of the Ancients': { status: 'full', aura: 'creature.you',
    triggers: [{ on: 'etb', target: 'card.yourGraveyard.Aura or card.yourGraveyard.Equipment', upTo: 99, text: 'When this Aura enters, return any number of target Aura and/or Equipment cards from your graveyard to the battlefield attached to enchanted creature.', do: [{ returnAttachedToHost: true }] }],
    static: [{ anthem: [{ forEach: 'attachedToIt:Aura/Equipment', times: 1 }, { forEach: 'attachedToIt:Aura/Equipment', times: 1 }], filter: 'creature.enchanted' }] },
  // the land it finds becomes a lasting 0/0 Fractal, with a counter for each land that entered under your control this turn
  'Emergent Sequence': { status: 'full', spell: [{ do: [{ search: { type: 'Basic Land', to: 'battlefield', tapped: true } },
    { animate: { pt: [0, 0], types: ['Fractal'], colors: ['G', 'U'], lasting: true }, to: 'found' },
    { addCounter: { forEach: 'land.you.enteredThisTurn', times: 1 }, to: 'found' }] }] },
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
  // ---- Temur Roar ----
  'Hammerhead Tyrant': { status: 'full', triggers: [{ on: 'youCast', target: 'permanent.notYou.nonland.mvLeEvent', upTo: 1, text: 'Whenever you cast a spell, return up to one target nonland permanent an opponent controls with mana value less than or equal to that spell’s mana value to its owner’s hand.', do: [{ toHand: true, to: 'target' }] }] },
  'Will of the Temur': { status: 'full', commanderBoth: true, modes: [
    { target: 'permanent', text: 'Create a token that’s a copy of target permanent, except it’s a 4/4 Dragon creature with flying in addition to its other types', do: [{ dragonCopy: true }] },
    { target: 'player', text: 'Target player draws cards equal to the greatest mana value among permanents you control', do: [{ draw: { forEach: 'greatestMvYou' }, to: 'target' }] },
  ] },
  'Parapet Thrasher': { status: 'full', triggers: [{ on: 'yoursHitPlayer', filter: 'creature.Dragon', opponent: true, modesOncePerTurn: true, text: 'Whenever one or more Dragons you control deal combat damage to an opponent, choose one that hasn’t been chosen this turn —', modes: [
    { target: 'artifact.defending', text: 'Destroy target artifact that opponent controls', do: [{ destroy: true }] },
    { text: 'This creature deals 4 damage to each other opponent', do: [{ damageOtherOpponents: 4 }] },
    { text: 'Exile the top card of your library. You may play it this turn', do: [{ impulse: 1 }] },
  ] }] },
  'Thundermane Dragon': { status: 'full', static: [{ seeTop: true }, { castFromTop: { creature: true, minPower: 4, haste: true } }] },
  'Zenith Festival': { status: 'full', spell: [{ text: 'Exile the top X cards of your library. You may play them until the end of your next turn.', do: [{ impulse: { forEach: 'X' }, untilNext: true }] }] },
  'Broodcaller Scourge': { status: 'full', triggers: [{ on: 'yoursHitPlayer', filter: 'creature.Dragon', text: 'Whenever one or more Dragons you control deal combat damage to a player, you may put a permanent card with mana value less than or equal to that damage from your hand onto the battlefield.', do: [{ putFromHand: { cards: { types: PERMANENT_TYPES, mvLe: 'eventN' } } }] }] },
  'Reflections of Littjara': { status: 'full', chooseType: true, triggers: [{ on: 'youCastSpell', spell: 'spell.chosenType', text: 'Whenever you cast a spell of the chosen type, copy that spell.', do: [{ copyCastSpell: true }] }] },
  'Gadrak, the Crown-Scourge': { status: 'full', cantAttackUnless: { filter: 'artifact.you', n: 4, what: 'you control four or more artifacts' },
    triggers: [{ on: 'yourEndStep', text: 'At the beginning of your end step, create a Treasure token for each nontoken creature that died this turn.', do: [{ createToken: { kind: 'Treasure', n: { forEach: 'nontokenDiedThisTurn' } } }] }] },
  Glorybringer: { status: 'full', triggers: [{ on: 'attacks', target: 'creature.notYou.nonDragon', text: 'You may exert this creature as it attacks. When you do, it deals 4 damage to target non-Dragon creature an opponent controls.', do: [{ may: { prompt: 'exert Glorybringer (4 damage to the target; it won’t untap during your next untap step)?', do: [{ exert: true }, { damage: 4, to: 'target' }] } }] }] },
  'Hellkite Courser': { status: 'full', triggers: [{ on: 'etb', text: 'When this creature enters, you may put a commander you own from the command zone onto the battlefield. It gains haste. Return it to the command zone at the beginning of the next end step.', do: [{ courserCommander: true }] }] },
  'Leyline Tyrant': { status: 'full', static: [{ keepMana: 'R' }],
    triggers: [{ on: 'dies', target: 'any', text: 'When this creature dies, you may pay any amount of {R}. When you do, it deals that much damage to any target.', do: [{ mayPay: { color: 'R' } }, { damage: { forEach: 'paidX' }, to: 'target' }] }] },
  'Nesting Dragon': { status: 'full', triggers: [{ on: 'landYouControlEnters', text: 'Landfall — Whenever a land you control enters, create a 0/2 red Dragon Egg creature token with defender and “When this token dies, create a 2/2 red Dragon creature token with flying and ‘{R}: This token gets +1/+0 until end of turn.’”', do: [{ createToken: DRAGON_EGG }] }] },
  'Nogi, Draco-Zealot': { status: 'full', static: [{ costLess: 1, spells: 'Dragon' }],
    triggers: [{ on: 'attacks', if: { control: 'creature.you.Dragon', n: 3 }, text: 'Whenever Nogi attacks, if you control three or more Dragons, until end of turn, Nogi becomes a Dragon with base power and toughness 5/5 and gains flying.', do: [{ addTypeEot: 'Dragon', to: 'self' }, { basePt: [5, 5], to: 'self' }, { grantKeyword: 'flying', to: 'self' }] }] },
  'Opportunistic Dragon': { status: 'full', triggers: [{ on: 'etb', target: 'creature.Human.notYou or artifact.notYou', text: 'When this creature enters, choose target Human or artifact an opponent controls. For as long as this creature remains on the battlefield, gain control of that permanent, it loses all abilities, and it can’t attack or block.', do: [{ lockAndTake: true }] }] },
  'Skarrgan Hellkite': { status: 'full', triggers: [{ on: 'etb', text: 'Riot (This creature enters with your choice of a +1/+1 counter or haste.)', modes: [
    { text: 'A +1/+1 counter', do: [{ addCounter: 1, to: 'self' }] },
    { text: 'Haste', do: [{ keepKeyword: 'haste', to: 'self' }] },
  ] }],
    activated: [{ cost: '{3}{R}', if: { selfCounters: { kind: '+1/+1', n: 1 } }, target: 'any', upTo: 2, text: '{3}{R}: This creature deals 2 damage divided as you choose among one or two targets. Activate only if this creature has a +1/+1 counter on it.', do: [{ damageSplit: 2 }] }] },
  'Spit Flame': { status: 'full', spell: [{ target: 'creature', do: [{ damage: 4, to: 'target' }] }],
    triggers: [{ on: 'etb', who: 'creature.you.Dragon', fromGraveyard: true, text: 'Whenever a Dragon you control enters, you may pay {R}. If you do, return this card from your graveyard to your hand.', do: [{ mayPay: '{R}', mark: 'paid' }, { selfFromGraveyard: 'hand', ifMarked: 'paid' }] }] },
  "Storm's Wrath": { status: 'full', spell: [{ do: [{ damageAll: 4, filter: 'creature|planeswalker' }] }] },
  'Stormbreath Dragon': { status: 'full', activated: [{ cost: '{5}{R}{R}', text: '{5}{R}{R}: Monstrosity 3.', do: [{ monstrosity: 3 }] }],
    triggers: [{ on: 'monstrous', text: 'When this creature becomes monstrous, it deals damage to each opponent equal to the number of cards in that player’s hand.', do: [{ damageEachOppHandSize: true }] }] },
  'Territorial Hellkite': { status: 'full', triggers: [{ on: 'yourCombat', text: 'At the beginning of combat on your turn, choose an opponent at random that this creature didn’t attack during your last combat. This creature attacks that player this combat if able. If you can’t choose an opponent this way, tap this creature.', do: [{ territorial: true }] }] },
  'Thunderbreak Regent': { status: 'full', triggers: [{ on: 'becomesTargetOfOpponent', who: 'creature.you.Dragon', orSelf: true, text: 'Whenever a Dragon you control becomes the target of a spell or ability an opponent controls, this creature deals 3 damage to that player.', do: [{ damage: 3, to: 'eventBy' }] }] },
  'Vengeful Ancestor': { status: 'full', triggers: [
    { on: 'etb', target: 'creature', text: 'Whenever this creature enters, goad target creature.', do: [{ goad: true }] },
    { on: 'attacks', target: 'creature', text: 'Whenever this creature attacks, goad target creature.', do: [{ goad: true }] },
    { on: 'attacks', who: 'creature.goaded', text: 'Whenever a goaded creature attacks, it deals 1 damage to its controller.', do: [{ subjectDamagesController: 1 }] },
  ] },
  'Verix Bladewing': { status: 'full', triggers: [{ on: 'etb', if: { kicked: true }, text: 'When Verix Bladewing enters, if it was kicked, create Karox Bladewing, a legendary 4/4 red Dragon creature token with flying.', do: [{ createToken: KAROX }] }] },
  'Frontier Siege': { status: 'full', triggers: [
    { on: 'etb', text: 'As this enchantment enters, choose Khans or Dragons.', modes: [{ text: 'Khans', do: [{ setSiege: 'Khans' }] }, { text: 'Dragons', do: [{ setSiege: 'Dragons' }] }] },
    { on: 'yourMain', if: { siege: 'Khans' }, text: 'Khans — At the beginning of each of your main phases, add {G}{G}.', do: [{ addMana: '{G}{G}' }] },
    { on: 'etb', who: 'creature.you.flying', if: { siege: 'Dragons' }, target: 'creature.notYou', text: 'Dragons — Whenever a creature you control with flying enters, you may have it fight target creature you don’t control.', do: [{ may: { prompt: 'have it fight the target?', do: [{ fight: 'eventObject' }] } }] },
  ] },
  "Selvala's Stampede": { status: 'full', spell: [{ text: 'Council’s dilemma — Starting with you, each player votes for wild or free. Reveal cards from the top of your library until you reveal a creature card for each wild vote. Put those creature cards onto the battlefield, then shuffle the rest into your library. You may put a permanent card from your hand onto the battlefield for each free vote.',
    do: [{ vote: { for: ['wild', 'free'], labels: { wild: 'Wild', free: 'Free' }, each: { wild: [{ stampedeWild: true }], free: [{ putFromHand: { cards: { types: PERMANENT_TYPES } } }] } } }, { stampedeShuffle: true }] }] },
  'Dragonlord Atarka': { status: 'full', triggers: [{ on: 'etb', target: 'creature|planeswalker.notYou', upTo: 5, text: 'When Dragonlord Atarka enters, it deals 5 damage divided as you choose among any number of target creatures and/or planeswalkers your opponents control.', do: [{ damageSplit: 5 }] }] },
  'Harbinger of the Hunt': { status: 'full', activated: [
    { cost: '{2}{R}', text: '{2}{R}: This creature deals 1 damage to each creature without flying.', do: [{ damageAll: 1, filter: 'creature.nonflying' }] },
    { cost: '{2}{G}', text: '{2}{G}: This creature deals 1 damage to each other creature with flying.', do: [{ damageAll: 1, filter: 'creature.flying.other' }] },
  ] },
  'Sarkhan, Soul Aflame': { status: 'full', static: [{ costLess: 1, spells: 'Dragon' }],
    triggers: [{ on: 'etb', who: 'creature.you.Dragon', text: 'Whenever a Dragon you control enters, you may have Sarkhan become a copy of it until end of turn, except its name is Sarkhan, Soul Aflame and it’s legendary in addition to its other types.', do: [{ may: { prompt: 'have Sarkhan become a copy of that Dragon until end of turn?', do: [{ becomeCopy: { name: 'Sarkhan, Soul Aflame', front: ['Legendary'], until: 'eot' }, of: 'eventObject', to: 'self' }] } }] }] },
  'Breaching Dragonstorm': { status: 'full', triggers: [
    { on: 'etb', text: 'When this enchantment enters, exile cards from the top of your library until you exile a nonland card. You may cast it without paying its mana cost if that spell’s mana value is 8 or less. If you don’t, put that card into your hand.', do: [{ breachingExile: true }] },
    { on: 'etb', who: 'creature.you.Dragon', text: 'When a Dragon you control enters, return this enchantment to its owner’s hand.', do: [{ toHand: true, to: 'self' }] },
  ] },
  'Stormshriek Feral': { status: 'full', activated: [{ cost: '{1}{R}', text: '{1}{R}: This creature gets +1/+0 until end of turn.', do: [{ pump: [1, 0], to: 'self' }] }] },
  'Flush Out': { status: 'full', spell: [{ text: 'Discard a card. If you do, draw two cards.', do: [{ discard: 1, mark: 'paid' }, { draw: 2, ifMarked: 'paid' }] }] },
  'Whirlwing Stormbrood': { status: 'full', static: [{ flashFor: 'Sorcery' }, { flashFor: 'Dragon' }] },
  'Dynamic Soar': { status: 'full', spell: [{ target: 'creature.you', do: [{ addCounter: 3, to: 'target' }] }] },
  "Eshki, Temur's Roar": { status: 'full', triggers: [{ on: 'youCastSpell', spell: 'spell.creature', text: 'Whenever you cast a creature spell, put a +1/+1 counter on Eshki. If that spell’s power is 4 or greater, draw a card. If that spell’s power is 6 or greater, Eshki deals damage equal to Eshki’s power to each opponent.',
    do: [{ addCounter: 1, to: 'self' }, { draw: 1, onlyIf: { eventSpellPower: 4 } }, { damage: { forEach: 'selfPower' }, to: 'eachOpponent', onlyIf: { eventSpellPower: 6 } }] }] },

  // ---- Lorehold Legacies ----
  'Combustible Gearhulk': { status: 'full', triggers: [{ on: 'etb', target: 'opponent', text: 'When this creature enters, target opponent may have you draw three cards. If the player doesn’t, you mill three cards, then this creature deals damage to that player equal to the total mana value of those cards.', do: [{ gearhulk: true }] }] },
  'Alibou, Ancient Witness': { status: 'full', static: [{ grant: ['haste'], filter: 'creature.artifact.you.other' }],
    triggers: [{ on: 'youAttack', filter: 'creature.artifact', target: 'any', text: 'Whenever one or more artifact creatures you control attack, Alibou deals X damage to any target and you scry X, where X is the number of tapped artifacts you control.', do: [{ damage: { forEach: 'artifact.you.tapped' }, to: 'target' }, { scry: { forEach: 'artifact.you.tapped', times: 1 } }] }] },
  'Bronze Guardian': { status: 'full', cdaPt: { count: 'artifact.you', powerOnly: true }, static: [{ grant: ['ward {2}'], filter: 'artifact.you.other' }] },
  'Losheel, Clockwork Scholar': { status: 'full', static: [{ preventCombatToAttacking: 'creature.artifact' }],
    triggers: [{ on: 'etb', who: 'creature.artifact.you', batch: true, oncePerTurn: true, text: 'Whenever one or more artifact creatures you control enter, draw a card. This ability triggers only once each turn.', do: [{ draw: 1 }] }] },
  'Audacious Reshapers': { status: 'full', activated: [{ cost: '{T}', sacrificeCost: 'artifact.you', text: '{T}, Sacrifice an artifact: Reveal cards from the top of your library until you reveal an artifact card. Put that card onto the battlefield and the rest on the bottom of your library in a random order. This creature deals damage to you equal to the number of cards revealed this way.', do: [{ reshape: true }] }] },
  'Laelia, the Blade Reforged': { status: 'full', triggers: [
    { on: 'attacks', text: 'Whenever Laelia attacks, exile the top card of your library. You may play that card this turn.', do: [{ impulse: 1 }] },
    { on: 'cardsExiledFromYours', batch: true, text: 'Whenever one or more cards are put into exile from your library and/or your graveyard, put a +1/+1 counter on Laelia.', do: [{ addCounter: 1, to: 'self' }] },
  ] },
  'Ruin Grinder': { status: 'full', triggers: [{ on: 'dies', text: 'When this creature dies, each player may discard their hand and draw seven cards.', do: [{ forEachPlayer: { to: 'eachPlayer', do: [{ may: { prompt: 'discard your hand and draw seven cards?', do: [{ discard: 'hand' }, { draw: 7 }] } }] } }] }] },
  'Triplicate Titan': { status: 'full', triggers: [{ on: 'dies', text: 'When this creature dies, create a 3/3 colorless Golem artifact creature token with flying, a 3/3 colorless Golem artifact creature token with vigilance, and a 3/3 colorless Golem artifact creature token with trample.', do: [{ createToken: GOLEM('flying') }, { createToken: GOLEM('vigilance') }, { createToken: GOLEM('trample') }] }] },
  'Feldon of the Third Path': { status: 'full', activated: [{ cost: '{2}{R}, {T}', target: 'card.creature.yourGraveyard', text: '{2}{R}, {T}: Create a token that’s a copy of target creature card in your graveyard, except it’s an artifact in addition to its other types. It gains haste. Sacrifice it at the beginning of the next end step.', do: [{ feldonCopy: true }] }] },
  'Hellkite Tyrant': { status: 'full', triggers: [
    { on: 'combatDamagePlayer', text: 'Whenever this creature deals combat damage to a player, gain control of all artifacts that player controls.', do: [{ takeArtifacts: true }] },
    { on: 'yourUpkeep', if: { control: 'artifact.you', n: 20 }, text: 'At the beginning of your upkeep, if you control twenty or more artifacts, you win the game.', do: [{ winGame: true }] },
  ] },
  'Hoard-Smelter Dragon': { status: 'full', activated: [{ cost: '{3}{R}', target: 'artifact', text: '{3}{R}: Destroy target artifact. This creature gets +X/+0 until end of turn, where X is that artifact’s mana value.', do: [{ smelt: true }] }] },
  'Pia Nalaar': { status: 'full', triggers: [{ on: 'etb', text: 'When Pia Nalaar enters, create a 1/1 colorless Thopter artifact creature token with flying.', do: [{ createToken: THOPTER }] }],
    activated: [
      { cost: '{1}{R}', target: 'creature.artifact', text: '{1}{R}: Target artifact creature gets +1/+0 until end of turn.', do: [{ pump: [1, 0] }] },
      { cost: '{1}', sacrificeCost: 'artifact.you', target: 'creature', text: '{1}, Sacrifice an artifact: Target creature can’t block this turn.', do: [{ grantKeyword: 'cantBlock' }] },
    ] },
  'Jor Kadeen, the Prevailer': { status: 'full', static: [{ anthem: [3, 0], filter: 'creature.you', if: { control: 'artifact.you', n: 3 } }] },
  'Bosh, Iron Golem': { status: 'full', activated: [{ cost: '{3}{R}', sacrificeCost: 'artifact.you', target: 'any', text: '{3}{R}, Sacrifice an artifact: Bosh deals damage equal to the sacrificed artifact’s mana value to any target.', do: [{ damage: { forEach: 'sacrificed:mv' }, to: 'target' }] }] },
  'Scrap Trawler': { status: 'full', triggers: [
    { on: 'dies', target: 'card.artifact.yourGraveyard.mvLtEvent', text: 'Whenever this creature dies, return to your hand target artifact card in your graveyard with lesser mana value.', do: [{ toHand: true }] },
    { on: 'dies', who: 'artifact.you.other', target: 'card.artifact.yourGraveyard.mvLtEvent', text: 'Whenever another artifact you control is put into a graveyard from the battlefield, return to your hand target artifact card in your graveyard with lesser mana value.', do: [{ toHand: true }] },
  ] },
  'Wake the Past': { status: 'full', spell: [{ do: [{ wakeThePast: true }] }] },
  Rout: { status: 'full', flashCost: '{2}', spell: [{ do: [{ destroyAll: 'Creature' }] }] },
  'Reconstruct History': { status: 'full', spell: [{ do: [{ reconstruct: true }, { exileSpell: true }] }] },
  "Archaeomancer's Map": { status: 'full', triggers: [
    { on: 'etb', text: 'When this artifact enters, search your library for up to two basic Plains cards, reveal them, put them into your hand, then shuffle.', do: [{ search: { type: 'Basic Plains', n: 2, to: 'hand' } }] },
    { on: 'etb', who: 'land.notYou', if: { eventControllerMore: 'land' }, text: 'Whenever a land an opponent controls enters, if that player controls more lands than you, you may put a land card from your hand onto the battlefield.', do: [{ putFromHand: { cards: { types: ['Land'] } } }] },
  ] },
  "Battlemage's Bracers": { status: 'full', static: [{ grant: ['haste'], filter: 'creature.equipped' }],
    triggers: [{ on: 'abilityActivated', who: 'equipped', text: 'Whenever an ability of equipped creature is activated, if it isn’t a mana ability, you may pay {1}. If you do, copy that ability. You may choose new targets for the copy.', do: [{ mayPay: '{1}', mark: 'paid' }, { copyActivated: true, ifMarked: 'paid' }] }] },
  'Cursed Mirror': { status: 'full', triggers: [{ on: 'etb', target: 'creature.other', upTo: 1, text: 'As this artifact enters, you may have it become a copy of any creature on the battlefield until end of turn, except it has haste.', do: [{ becomeCopy: { until: 'eot', keywords: ['haste'] } }] }] },
  'Key to the City': { status: 'full', activated: [{ cost: '{T}', discardCost: true, target: 'creature', upTo: 1, text: '{T}, Discard a card: Up to one target creature can’t be blocked this turn.', do: [{ grantKeyword: 'unblockable' }] }],
    triggers: [{ on: 'becomesUntapped', text: 'Whenever this artifact becomes untapped, you may pay {2}. If you do, draw a card.', do: [{ mayPay: '{2}', mark: 'paid' }, { draw: 1, ifMarked: 'paid' }] }] },
  'Thousand-Year Elixir': { status: 'full', static: [{ activateAsThoughHaste: true }],
    activated: [{ cost: '{1}, {T}', target: 'creature', text: '{1}, {T}: Untap target creature.', do: [{ tap: false, to: 'target' }] }] },
  'Darksteel Mutation': { status: 'full', static: [{ loseAbilities: true }, { basePt: [0, 1], filter: 'creature.enchanted' }, { setType: 'Artifact Creature', filter: 'creature.enchanted' }, { setSubtype: 'Insect', filter: 'creature.enchanted' }, { grantAfter: ['indestructible'], filter: 'creature.enchanted' }] },
  'Osgir, the Reconstructor': { status: 'full', activated: [
    { cost: '{1}', sacrificeCost: 'artifact.you', target: 'creature.you', text: '{1}, Sacrifice an artifact: Target creature you control gets +2/+0 until end of turn.', do: [{ pump: [2, 0] }] },
    { cost: '{X}, {T}', speed: 'sorcery', text: '{X}, {T}, Exile an artifact card with mana value X from your graveyard: Create two tokens that are copies of the exiled card. Activate only as a sorcery.', do: [{ osgirCopies: true }] },
  ] },
  // ---- Animated Army ----
  'Wildsear, Scouring Maw': { status: 'full', static: [{ cascadeSpells: 'Enchantment', fromHand: true }] },
  'Etali, Primal Storm': { status: 'full', triggers: [{ on: 'attacks', text: 'Whenever Etali attacks, exile the top card of each player’s library, then you may cast any number of spells from among those cards without paying their mana costs.', do: [{ impulse: 1, each: true, free: true }] }] },
  'Prosperous Bandit': { status: 'full', triggers: [
    { on: 'etb', if: { kicked: true }, text: 'Offspring — When this creature enters, if its offspring cost was paid, create a 1/1 token copy of it.', do: [{ copyToken: 1, to: 'self', pt: [1, 1] }] },
    { on: 'combatDamagePlayer', text: 'Whenever this creature deals combat damage to a player, create that many tapped Treasure tokens.', do: [{ createToken: { kind: 'Treasure', n: { forEach: 'eventN' }, tapped: true } }] },
  ] },
  'Pyreswipe Hawk': { status: 'full', triggers: [
    { on: 'attacks', text: 'Whenever this creature attacks, it gets +X/+0 until end of turn, where X is the greatest mana value among artifacts you control.', do: [{ pump: [{ forEach: 'greatestMv:artifact.you' }, 0], to: 'self' }] },
    { on: 'youExpend', expend: 6, target: 'artifact', upTo: 1, text: 'Whenever you expend 6, gain control of up to one target artifact for as long as you control this creature.', do: [{ gainControl: 'source' }] },
  ] },
  "Alchemist's Talent": { status: 'full',
    triggers: [
      { on: 'etb', text: 'When this Class enters, create two tapped Treasure tokens.', do: [{ createToken: { kind: 'Treasure', n: 2, tapped: true } }] },
      { on: 'youCast', if: [{ level: 3 }, { eventTreasureMana: true }], text: 'Whenever you cast a spell, if mana from a Treasure was spent to cast it, this Class deals damage equal to that spell’s mana value to each opponent.', do: [{ damage: { forEach: 'eventMv' }, to: 'eachOpponent' }] },
    ],
    activated: [
      { cost: '{1}{R}', speed: 'sorcery', activeIf: { levelIs: 1 }, activeIfText: 'it is already level 2 or higher', text: '{1}{R}: Level 2', do: [{ levelUp: 2 }] },
      { cost: '{4}{R}', speed: 'sorcery', activeIf: { levelIs: 2 }, activeIfText: 'it needs to be level 2 first', text: '{4}{R}: Level 3', do: [{ levelUp: 3 }] },
    ],
    static: [{ treasureTwo: true, if: { level: 2 } }] },
  "Berserkers' Onslaught": { status: 'full', static: [{ grant: ['double strike'], filter: 'creature.you.attacking' }] },
  'Outpost Siege': { status: 'full', triggers: [
    { on: 'etb', text: 'As this enchantment enters, choose Khans or Dragons.', modes: [{ text: 'Khans', do: [{ setSiege: 'Khans' }] }, { text: 'Dragons', do: [{ setSiege: 'Dragons' }] }] },
    { on: 'yourUpkeep', if: { siege: 'Khans' }, text: 'Khans — At the beginning of your upkeep, exile the top card of your library. Until end of turn, you may play that card.', do: [{ impulse: 1 }] },
    { on: 'leaves', who: 'creature.you', if: { siege: 'Dragons' }, target: 'any', text: 'Dragons — Whenever a creature you control leaves the battlefield, this enchantment deals 1 damage to any target.', do: [{ damage: 1 }] },
  ] },
  'Rain of Riches': { status: 'full', static: [{ cascadeTreasureFirst: true }],
    triggers: [{ on: 'etb', text: 'When this enchantment enters, create two Treasure tokens.', do: [{ createToken: { kind: 'Treasure', n: 2 } }] }] },
  "Sunbird's Invocation": { status: 'full', triggers: [{ on: 'youCast', if: { eventFrom: 'hand' }, text: 'Whenever you cast a spell from your hand, reveal the top X cards of your library, where X is that spell’s mana value. You may cast a spell with mana value X or less from among cards revealed this way without paying its mana cost. Put the rest on the bottom of your library in a random order.', do: [{ sunbird: true }] }] },
  'Gratuitous Violence': { status: 'full', static: [{ doubleCreatureDamage: true }] },
  'Lotus Cobra': { status: 'full', triggers: [{ on: 'landYouControlEnters', text: 'Landfall — Whenever a land you control enters, add one mana of any color.', do: [{ addManaCombo: { n: 1 } }] }] },
  'Evercoat Ursine': { status: 'full', triggers: [
    { on: 'etb', text: 'Hideaway 3, hideaway 3: look at the top three cards of your library, exile one face down, then put the rest on the bottom in a random order. Then do it again.', do: [{ dig: { n: 3, to: 'hideaway', rest: 'bottom' } }, { dig: { n: 3, to: 'hideaway', rest: 'bottom' } }] },
    { on: 'combatDamagePlayer', if: { hiddenCards: true }, text: 'Whenever this creature deals combat damage to a player, if there are cards exiled with it, you may play one of them without paying its mana cost.', do: [{ playOneHidden: true }] },
  ] },
  'Brightcap Badger': { status: 'full', static: [{ grantMana: 'G', filter: 'permanent.you.Fungus/Saproling' }],
    triggers: [{ on: 'yourEndStep', text: 'At the beginning of your end step, create a 1/1 green Saproling creature token.', do: [{ createToken: SAPROLING }] }] },
  'Fungus Frolic': { status: 'full', spell: [{ text: 'Create two 1/1 green Saproling creature tokens.', do: [{ createToken: { ...SAPROLING, n: 2 } }] }] },
  'Trailtracker Scout': { status: 'full', triggers: [{ on: 'youExpend', expend: 8, target: 'card.permanentCard.yourGraveyard', upTo: 1, text: 'Whenever you expend 8, return up to one target permanent card from your graveyard to your hand.', do: [{ toHand: true }] }] },
  'Thickest in the Thicket': { status: 'full', triggers: [
    { on: 'etb', target: 'creature', text: 'When this enchantment enters, put X +1/+1 counters on target creature, where X is that creature’s power.', do: [{ addCounter: { forEach: 'targetLivePower' } }] },
    { on: 'yourEndStep', if: { greatestPowerYou: true }, text: 'At the beginning of your end step, draw two cards if you control the creature with the greatest power or tied for the greatest power.', do: [{ draw: 2 }] },
  ] },
  'Ghalta, Primal Hunger': { status: 'full', costLess: 'yourPower' },
  "Esika's Chariot": { status: 'full', triggers: [
    { on: 'etb', text: 'When Esika’s Chariot enters, create two 2/2 green Cat creature tokens.', do: [{ createToken: { ...tok('Cat', ['G'], [2, 2]), n: 2 } }] },
    { on: 'attacks', target: 'permanent.you.token', text: 'Whenever Esika’s Chariot attacks, create a token that’s a copy of target token you control.', do: [{ copyToken: 1 }] },
  ] },
  'Unnatural Growth': { status: 'full', triggers: [{ on: 'eachCombat', text: 'At the beginning of each combat, double the power and toughness of each creature you control until end of turn.', do: [{ doublePtYours: true }] }] },
  'Kodama of the East Tree': { status: 'full', triggers: [{ on: 'etb', who: 'permanent.you.other', text: 'Whenever another permanent you control enters, if it wasn’t put onto the battlefield with this ability, you may put a permanent card with equal or lesser mana value from your hand onto the battlefield.', do: [{ kodamaPut: true }] }] },
  'Grothama, All-Devouring': { status: 'full',
    static: [{ grantTriggers: [{ on: 'attacks', may: true, text: 'Whenever this creature attacks, you may have it fight Grothama, All-Devouring.', do: [{ fightWith: '$granter' }] }], filter: 'creature.other' }],
    triggers: [{ on: 'leaves', text: 'When Grothama leaves the battlefield, each player draws cards equal to the amount of damage dealt to Grothama this turn by sources they controlled.', do: [{ grothamaDraws: true }] }] },
  "Bootleggers' Stash": { status: 'full', static: [{ grantActivated: { cost: '{T}', text: '{T}: Create a Treasure token.', do: [{ createToken: { kind: 'Treasure' } }] }, filter: 'land.you' }] },
  'Raging Ravine': { status: 'full', entersTapped: true,
    activated: [{ cost: '{2}{R}{G}', text: '{2}{R}{G}: Until end of turn, this land becomes a 3/3 red and green Elemental creature with “Whenever this creature attacks, put a +1/+1 counter on it.” It’s still a land.', do: [{ animate: { pt: [3, 3], types: ['Elemental'], colors: ['R', 'G'] }, to: 'self' }] }],
    triggers: [{ on: 'attacks', text: 'Whenever this creature attacks, put a +1/+1 counter on it.', do: [{ addCounter: 1, to: 'self' }] }] },
  'Tendershoot Dryad': { status: 'full', static: [{ anthem: [2, 2], filter: 'creature.you.Saproling', if: { cityBlessing: true } }],
    triggers: [{ on: 'eachUpkeep', text: 'At the beginning of each upkeep, create a 1/1 green Saproling creature token.', do: [{ createToken: SAPROLING }] }] },
  'Goreclaw, Terror of Qal Sisma': { status: 'full', static: [{ costLess: 2, spells: 'Creature', minPower: 4 }],
    triggers: [{ on: 'attacks', text: 'Whenever Goreclaw attacks, each creature you control with power 4 or greater gets +1/+1 and gains trample until end of turn.', do: [{ grantKeyword: 'trample', to: 'all:creature.you.power4' }, { pump: [1, 1], to: 'all:creature.you.power4' }] }] },
  'Path of Discovery': { status: 'full', triggers: [{ on: 'etb', who: 'creature.you', text: 'Whenever a creature you control enters, it explores.', do: [{ explore: true, to: 'eventObject' }] }] },
  Decimate: { status: 'full', spell: [{ target: 'artifact|creature|enchantment|land', count: 4, typeSlots: ['Artifact', 'Creature', 'Enchantment', 'Land'], text: 'Destroy target artifact, target creature, target enchantment, and target land.', do: [{ destroy: true }] }] },
  'Rolling Hamsphere': { status: 'full', static: [{ anthem: [{ forEach: 'permanent.you.Hamster' }, { forEach: 'permanent.you.Hamster' }], filter: 'permanent.self' }],
    triggers: [{ on: 'attacks', target: 'any', text: 'Whenever this Vehicle attacks, create three 1/1 red Hamster creature tokens, then it deals X damage to any target, where X is the number of Hamsters you control.', do: [{ createToken: { ...tok('Hamster', ['R']), n: 3 } }, { damage: { forEach: 'permanent.you.Hamster' } }] }] },
  'Teapot Slinger': { status: 'full', triggers: [{ on: 'youExpend', expend: 4, text: 'Whenever you expend 4, this creature deals 2 damage to each opponent.', do: [{ damage: 2, to: 'eachOpponent' }] }] },
  'Wandertale Mentor': { status: 'full', triggers: [{ on: 'youExpend', expend: 4, text: 'Whenever you expend 4, put a +1/+1 counter on this creature.', do: [{ addCounter: 1, to: 'self' }] }] },
  'Bello, Bard of the Brambles': { status: 'full', static: [
    { animateOthers: { pt: [4, 4], types: ['Elemental'], keywords: ['indestructible', 'haste'] }, filter: BELLO },
    { grantTriggers: [{ on: 'combatDamagePlayer', text: 'Whenever this creature deals combat damage to a player, draw a card.', do: [{ draw: 1 }] }], filter: BELLO, if: { yourTurn: true } },
  ] },

  // ── Foretell (keywords.js foretell; "If this spell was foretold" / "cast from exile" parts) ──
  'Poison the Cup': { status: 'full', spell: [{ target: 'creature', text: 'Destroy target creature.', do: [{ destroy: true }] }, { if: { foretold: true }, text: 'If this spell was foretold, scry 2.', do: [{ scry: 2 }] }] },
  'Starnheim Unleashed': { status: 'full', spell: [
    { if: { foretold: false }, text: 'Create a 4/4 white Angel Warrior creature token with flying and vigilance.', do: [{ createToken: ANGEL_WARRIOR }] },
    { if: { foretold: true }, text: 'If this spell was foretold, create X of those tokens instead.', do: [{ createToken: { ...ANGEL_WARRIOR, n: { forEach: 'X' } } }] },
  ] },
  'Cosmos Charger': { status: 'full', static: [{ foretellLess: 1 }, { foretellAnyTurn: true }] },
  'Ultimate Magic: Holy': { status: 'full', spell: [
    { text: 'Permanents you control gain indestructible until end of turn.', do: [{ grantKeyword: 'indestructible', to: 'all:permanent.you' }] },
    { if: { castFrom: 'exile' }, text: 'If this spell was cast from exile, prevent all damage that would be dealt to you this turn.', do: [{ preventAllToYou: true }] },
  ] },
  'Sage of the Beyond': { status: 'full', static: [{ costLess: 2, notFromHand: true }] },

};
