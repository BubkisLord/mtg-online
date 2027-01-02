// The most-played cards of the 60-card formats (MTGGoldfish's format staples for Standard, Pioneer, Modern, Legacy, Vintage and Pauper, 30 Dec
// 2026 to 1 Jan 2027): the 94 of them that weren't automatic yet and see the most play. What they need beyond the usual effects is in
// game/effects-batch-f.js. `plus`: the drafter reads the rest of the card.
const full = (s) => ({ status: 'full', ...s });
const plus = (s) => ({ plus: true, ...s });
const token = (name, pt, colors, types, keywords = [], text = '', script) => ({ name, pt, colors, types: `Token ${types}`, keywords, text, ...(script && { script }) });
const each = (ons, t) => ons.map((on) => ({ on, ...t }));
const door = (i, name, cost) => ({ cost, unlock: i, speed: 'sorcery', activeIf: { ability: { doorShut: i } }, activeIfText: 'that door is already unlocked', text: `Unlock ${name} (${cost})`, do: [] });
const NAMED = { on: 'etb', text: 'As this artifact enters, choose a card name.', do: [{ fx: 'chooseName' }] };
const EVOKED = { on: 'etb', if: 'evoked', text: 'Evoked: sacrifice this creature.', do: [{ sacrifice: 'self' }] };
const spell = (text, does, more = {}) => full({ spell: [{ text, do: does, ...more }] });

export const BATCH_F_SCRIPTS = {
  // ---- creatures ----
  'Quantum Riddler': plus({ static: [{ drawPlusLowHand: true }] }),
  'Salt Vampire': full({ triggers: [{ on: 'etb', target: 'opponent', text: 'When this creature enters, look at target opponent’s hand. You may choose a nonland card from it. If you do, that player exiles that card, then draws a card.', do: [{ handPick: { cards: { non: ['land'] }, min: 0, max: 1, then: 'exile', look: true }, to: 'target', mark: 'took' }, { draw: 1, to: 'target', ifMarked: 'took' }] }] }),
  'Atraxa, Grand Unifier': full({ triggers: [{ on: 'etb', text: 'When Atraxa enters, reveal the top ten cards of your library. For each card type, you may put a card of that type from among the revealed cards into your hand. Put the rest on the bottom of your library in a random order.', do: [{ fx: 'atraxa' }] }] }),
  'Containment Priest': full({ static: [{ onlyCastCreatures: true }] }),
  'Thor, God of Thunder': full({ triggers: [
    { on: 'etb', target: 'card.yourGraveyard.Equipment or card.yourGraveyard.instantOrSorcery', text: 'When Thor enters, exile target Equipment, instant, or sorcery card from your graveyard. Until the end of your next turn, you may play that card.', do: [{ fx: 'thorCard' }] },
    { on: 'youCastNoncreature', target: 'any', text: 'Whenever you cast a noncreature spell, Thor deals damage equal to that spell’s mana value to any target.', do: [{ damage: { forEach: 'eventMv' }, to: 'target' }] },
  ] }),
  'Faerie Macabre': full({ activated: [{ cost: 'discard', from: 'hand', target: 'card', upTo: 2, text: 'Discard this card: Exile up to two target cards from graveyards.', do: [{ exile: true }] }] }),
  'Dark Matter Manipulator': plus({ static: [{ anthem: [{ forEach: 'loaded:yardSevens' }, 0], filter: 'creature.self' }] }),
  'Sneaky Snacker': full({ triggers: [{ on: 'youDrawThird', fromGraveyard: true, text: 'When you draw your third card in a turn, return this card from your graveyard to the battlefield tapped.', do: [{ fx: 'selfBackTapped' }] }] }),
  'Emeritus of Ideation': plus({ triggers: [{ on: 'attacks', text: 'Whenever this creature attacks, you may exile eight cards from your graveyard. If you do, this creature becomes prepared.', do: [{ fx: 'relearn' }] }] }),
  Moonshadow: plus({ triggers: [{ on: 'ev:move', ok: 'permanentToYard', batch: true, text: 'Whenever one or more permanent cards are put into your graveyard from anywhere while this creature has a -1/-1 counter on it, remove a -1/-1 counter from this creature.', do: [{ fx: 'shedMinus' }] }] }),
  'Sunspine Lynx': plus({ static: [{ damageUnpreventable: true }], triggers: [{ on: 'etb', text: 'When this creature enters, it deals damage to each player equal to the number of nonbasic lands that player controls.', do: [{ fx: 'lynx' }] }] }),
  'Captain James T. Kirk': full({ triggers: each(['etb', 'attacks'], { text: 'Whenever Captain Kirk enters or attacks, choose one. If you have no cards in hand, choose one or more instead. Discard a card, then draw a card; create a 1/1 red Officer creature token; or creatures you control get +1/+0 until end of turn.', do: [{ fx: 'kirkModes' }] }) }),
  'Obsidian Charmaw': full({ costLess: { forEach: 'loaded:foeColorless' }, triggers: [{ on: 'etb', target: 'land.nonBasic.notYou', text: 'When this creature enters, destroy target nonbasic land an opponent controls.', do: [{ destroy: true }] }] }),
  'Murktide Regent': full({ entersWith: { '+1/+1': 'delvedSpells' }, triggers: [{ on: 'ev:leftYard', ok: 'spellLeftYard', text: 'Whenever an instant or sorcery card leaves your graveyard, put a +1/+1 counter on this creature.', do: [{ addCounter: 1, to: 'self' }] }] }),
  'Guiding Hydra': plus({ triggers: [{ on: 'yourCombat', text: 'At the beginning of combat on your turn, you may remove a +1/+1 counter from this creature. If you do, put a +1/+1 counter on each other creature you control.', do: [{ fx: 'hydraGives' }] }] }),
  'Sanctifier en-Vec': full({ static: [{ colorsExiled: 'BR' }], triggers: [{ on: 'etb', text: 'When this creature enters, exile all cards that are black or red from all graveyards.', do: [{ fx: 'sanctify' }] }] }),
  'The Wondrous Wasp': full({ triggers: [{ on: 'etb', target: 'creature', upTo: 1, text: 'Wasp’s Sting — When The Wondrous Wasp enters, tap up to one target creature. It loses all abilities for as long as The Wondrous Wasp remains on the battlefield.', do: [{ tap: true }, { fx: 'muteWhileHere' }] }] }),
  'Sage of the Skies': full({ triggers: [{ on: 'castSelf', if: { ability: { castAtLeast: 2 } }, text: 'When you cast this spell, if you’ve cast another spell this turn, copy this spell. (The copy becomes a token.)', do: [{ fx: 'copySelf' }] }] }),
  'Momo, Friendly Flier': plus({ static: [{ costLess: 1, spells: 'Creature', onlyFx: 'momoFirst' }] }),
  'Nurturing Pixie': full({ triggers: [{ on: 'etb', target: 'permanent.you.nonLand.nonFaerie', upTo: 1, text: 'When this creature enters, return up to one target non-Faerie, nonland permanent you control to its owner’s hand. If a permanent was returned this way, put a +1/+1 counter on this creature.', do: [{ fx: 'pixie' }] }] }),
  'Hogaak, Arisen Necropolis': plus({ noManaSpent: true }),
  'Leatherhead, Swamp Stalker': full({ entersWith: { hexproof: 1 }, triggers: [{ on: 'combatDamagePlayer', text: 'Whenever Leatherhead deals combat damage to a player, you may remove a counter from her. When you do, destroy target artifact or enchantment that player controls.', do: [{ fx: 'dropCounter', mark: 'paid' }, { reflex: { target: 'artifact.eventPlayers or enchantment.eventPlayers', text: 'Destroy target artifact or enchantment that player controls.', do: [{ destroy: true }] }, ifMarked: 'paid' }] }] }),
  'Steamcore Scholar': full({ triggers: [{ on: 'etb', text: 'When this creature enters, draw two cards. Then discard two cards unless you discard an instant or sorcery card or a creature card with flying.', do: [{ fx: 'steamcore' }] }] }),
  'Sphinx of False Conclusions': plus({ triggers: [{ on: 'dies', if: { fx: 'sourceToken', arg: false }, text: 'When this creature dies, if it isn’t a token, create a token that’s a copy of it.', do: [{ copyToken: 1, to: 'diedCard', fromGraveyard: true }] }] }),
  'Graveyard Trespasser': full({ triggers: each(['etb', 'attacks'], { target: 'card', upTo: 1, text: 'Whenever this creature enters or attacks, exile up to one target card from a graveyard. If a creature card was exiled this way, each opponent loses 1 life and you gain 1 life.', do: [{ fx: 'trespass' }] }) }),
  'Graveyard Glutton': full({ triggers: each(['etb', 'attacks'], { target: 'card', upTo: 2, text: 'Whenever this creature enters or attacks, exile up to two target cards from graveyards. For each creature card exiled this way, each opponent loses 1 life and you gain 1 life.', do: [{ fx: 'trespass' }] }) }),
  'Seasoned Pyromancer': plus({ triggers: [{ on: 'etb', text: 'When this creature enters, discard two cards, then draw two cards. For each nonland card discarded this way, create a 1/1 red Elemental creature token.', do: [{ fx: 'pyromancer' }] }] }),
  Subtlety: full({ triggers: [{ on: 'etb', target: 'spell.Creature/Planeswalker', upTo: 1, text: 'When this creature enters, choose up to one target creature spell or planeswalker spell. Its owner puts it on their choice of the top or bottom of their library.', do: [{ fx: 'detour' }] }, EVOKED] }),
  'Refurbished Familiar': full({ triggers: [{ on: 'etb', text: 'When this creature enters, each opponent discards a card. For each opponent who can’t, you draw a card.', do: [{ fx: 'familiar' }] }] }),
  'Surrak, Elusive Hunter': plus({ triggers: [{ on: 'ev:targeted', ok: 'yoursAimedAt', text: 'Whenever a creature you control or a creature spell you control becomes the target of a spell or ability an opponent controls, draw a card.', do: [{ draw: 1 }] }] }),
  'Nyxborn Hydra': full({ entersWith: { '+1/+1': 'X' }, static: [{ anthem: [{ forEach: 'selfCounters:+1/+1' }, { forEach: 'selfCounters:+1/+1' }], filter: 'creature.enchanted' }, { grant: ['reach', 'trample'], filter: 'creature.enchanted' }] }),
  'Doorkeeper Thrull': full({ static: [{ entersNoTriggers: 'Artifact|Creature' }] }),
  'Hired Claw': full({ triggers: [{ on: 'youAttack', if: { control: 'creature.attacking.you.Lizard' }, target: 'opponent', text: 'Whenever you attack with one or more Lizards, this creature deals 1 damage to target opponent.', do: [{ damage: 1, to: 'target' }] }], activated: [{ cost: '{1}{R}', activeIf: 'opponentLostLife', activeIfText: 'only if an opponent lost life this turn', oncePerTurn: true, text: '{1}{R}: Put a +1/+1 counter on this creature. Activate only if an opponent lost life this turn and only once each turn.', do: [{ addCounter: 1, to: 'self' }] }] }),
  'Lavinia, Azorius Renegade': full({ static: [{ noncreatureAtMostLands: true }], triggers: [{ on: 'opponentCastSpell', spell: 'spell', if: { ability: { eventNoManaSpent: true } }, text: 'Whenever an opponent casts a spell, if no mana was spent to cast it, counter that spell.', do: [{ counter: true, to: 'eventSpell' }] }] }),
  'Spellstutter Sprite': full({ triggers: [{ on: 'etb', target: 'spell.mvLeYourFaerie', text: 'When this creature enters, counter target spell with mana value X or less, where X is the number of Faeries you control.', do: [{ counter: true }] }] }),
  'Okiba-Gang Shinobi': full({ triggers: [{ on: 'combatDamagePlayer', text: 'Whenever this creature deals combat damage to a player, that player discards two cards.', do: [{ discard: 2, to: 'eventPlayer' }] }] }),

  // ---- planeswalkers ----
  'Kaito, Bane of Nightmares': full({ static: [{ animateSelf: { main: 'Legendary Creature', pt: [3, 4], types: ['Ninja'], keywords: ['hexproof'] }, when: 'yourTurn', withLoyalty: true }], activated: [
    { cost: '', loyalty: 1, speed: 'sorcery', text: '+1: You get an emblem with “Ninjas you control get +1/+1.”', do: [{ emblem: { text: 'Ninjas you control get +1/+1.', static: [{ anthem: [1, 1], filter: 'creature.you.Ninja' }] } }] },
    { cost: '', loyalty: 0, speed: 'sorcery', text: '0: Surveil 2. Then draw a card for each opponent who lost life this turn.', do: [{ surveil: 2 }, { draw: { forEach: 'loaded:foesHurt' } }] },
    { cost: '', loyalty: -2, speed: 'sorcery', target: 'creature', text: '−2: Tap target creature. Put two stun counters on it.', do: [{ tap: true }, { addCounter: { n: 2, kind: 'stun' }, to: 'target' }] },
  ] }),

  // ---- artifacts ----
  'Disruptor Flute': full({ static: [{ namedOff: true }, { taxNamed: 3 }], triggers: [NAMED] }),
  'Pithing Needle': full({ static: [{ namedOff: true }], triggers: [NAMED] }),
  'Ghost Vacuum': full({ activated: [
    { cost: '{T}', target: 'card', text: '{T}: Exile target card from a graveyard.', do: [{ fx: 'exileHere' }] },
    { cost: '{6}, {T}, sacrifice', speed: 'sorcery', text: '{6}, {T}, Sacrifice this artifact: Put each creature card exiled with this artifact onto the battlefield under your control with a flying counter on it. Each of them is a 1/1 Spirit in addition to its other types. Activate only as a sorcery.', do: [{ fx: 'ghosts' }] },
  ] }),
  'Damping Sphere': full({ static: [{ landsMakeOne: true }, { taxPerCast: 1 }] }),
  'Relic of Progenitus': plus({ activated: [{ cost: '{T}', target: 'player', text: '{T}: Target player exiles a card from their graveyard.', do: [{ fx: 'ownYardExile' }] }] }),
  'Engineered Explosives': full({ activated: [{ cost: '{2}, sacrifice', text: '{2}, Sacrifice this artifact: Destroy each nonland permanent with mana value equal to the number of charge counters on this artifact.', do: [{ fx: 'blast', arg: { filter: 'permanent.nonLand', by: 'charges' } }] }] }),
  'Chalice of the Void': plus({ triggers: [{ on: 'anyoneCastSpell', spell: 'spell', if: { fx: 'mvIsCharges' }, text: 'Whenever a player casts a spell with mana value equal to the number of charge counters on this artifact, counter that spell.', do: [{ counter: true, to: 'eventSpell' }] }] }),
  'Torpor Orb': full({ static: [{ entersNoTriggers: 'Creature' }] }),
  Campfire: plus({ activated: [{ cost: '{2}, {T}, exile', text: '{2}, {T}, Exile this artifact: Put all commanders you own from the command zone and from your graveyard into your hand. Then shuffle your graveyard into your library.', do: [{ fx: 'campfire' }] }] }),
  Trinisphere: full({ static: [{ spellsAtLeast: 3, if: 'selfUntapped' }] }),
  'Ensnaring Bridge': full({ static: [{ handHoldsBack: true }] }),
  Lembas: plus({ triggers: [{ on: 'putIntoGraveyard', text: 'When this artifact is put into a graveyard from the battlefield, its owner shuffles it into their library.', do: [{ fx: 'backIntoLibrary' }] }] }),
  'Unlicensed Hearse': full({ cdaPt: { count: 'loaded:exiledWithMe' }, activated: [{ cost: '{T}', target: 'card', upTo: 2, sameOwner: true, text: '{T}: Exile up to two target cards from a single graveyard.', do: [{ fx: 'exileHere' }] }] }),
  'The Ooze': plus({ triggers: [{ on: 'ev:move', ok: 'leftWithCounters', text: 'Whenever a creature you control with a +1/+1 counter on it leaves the battlefield, create a Mutagen token for each +1/+1 counter on it.', do: [{ createToken: { kind: 'Mutagen', n: { forEach: 'loaded:eventCounters' } } }] }] }),

  // ---- enchantments ----
  'Leyline of the Void': full({ static: [{ oppCardsExiled: true }] }),
  'Unholy Annex // Ritual Chamber': full({ activated: [door(0, 'Unholy Annex', '{2}{B}'), door(1, 'Ritual Chamber', '{3}{B}{B}')], triggers: [
    { on: 'yourEndStep', if: { ability: { doorOpen: 0 } }, text: 'At the beginning of your end step, draw a card. If you control a Demon, each opponent loses 2 life and you gain 2 life. Otherwise, you lose 2 life.', do: [{ draw: 1 }, { fx: 'annex' }] },
    { on: 'doorOpens', door: 1, text: 'When you unlock this door, create a 6/6 black Demon creature token with flying.', do: [{ createToken: token('Demon', [6, 6], ['B'], 'Creature — Demon', ['flying'], 'Flying') }] },
  ] }),
  'Obsessive Pursuit': full({ triggers: [
    ...each(['etb', 'yourUpkeep'], { text: 'When this enchantment enters and at the beginning of your upkeep, you lose 1 life and create a Clue token.', do: [{ loseLife: 1, to: 'you' }, { createToken: { kind: 'Clue' } }] }),
    { on: 'youAttack', target: 'creature.attacking', text: 'Whenever you attack, put X +1/+1 counters on target attacking creature, where X is the number of permanents you’ve sacrificed this turn. If X is three or more, that creature gains lifelink until end of turn.', do: [{ fx: 'pursuit' }] },
  ] }),

  // ---- lands ----
  'Great Hall of the Biblioplex': full({
    manaTap: [{ choices: [['C']] }, { choices: [['W'], ['U'], ['B'], ['R'], ['G']], lifeCost: 1, only: { alts: [['Instant'], ['Sorcery']], chosen: false } }],
    activated: [{ cost: '{5}', text: '{5}: If this land isn’t a creature, it becomes a 2/4 Wizard creature with “Whenever you cast an instant or sorcery spell, this creature gets +1/+0 until end of turn.” It’s still a land.', do: [{ fx: 'liveLand', arg: { pt: [2, 4], types: ['Wizard'] }, onlyIf: { ability: { not: { ability: { selfIs: 'Creature' } } } } }] }],
    triggers: [{ on: 'youCastSpell', spell: 'spell.instantOrSorcery', if: { ability: { selfFlag: 'animated' } }, text: 'Whenever you cast an instant or sorcery spell, this creature gets +1/+0 until end of turn.', do: [{ pump: [1, 0], to: 'self' }] }],
  }),
  'The Unicomplex': plus({ triggers: [{ on: 'etb', if: 'selfUntapped', text: 'When this land enters untapped, choose one', modes: [{ target: 'card.creature.yourGraveyard', text: 'Put target creature card from your graveyard on top of your library.', do: [{ fx: 'yardToTop' }] }, { text: 'Surveil 1.', do: [{ surveil: 1 }] }] }] }),
  'The Tabernacle at Pendrell Vale': full({ static: [{ filter: 'creature', grantTriggers: [{ on: 'yourUpkeep', text: 'At the beginning of your upkeep, destroy this creature unless you pay {1}.', do: [{ mayPay: '{1}', mark: 'paid' }, { destroy: true, to: 'self', ifNotMarked: 'paid' }] }] }] }),
  'Soulstone Sanctuary': plus({ activated: [{ cost: '{4}', text: '{4}: This land becomes a 3/3 creature with vigilance and all creature types. It’s still a land.', do: [{ fx: 'liveLand', arg: { pt: [3, 3], keywords: ['vigilance'], everyType: true } }] }] }),
  'Crumbling Vestige': plus({ triggers: [{ on: 'etb', text: 'When this land enters, add one mana of any color.', do: [{ addManaCombo: { n: 1 } }] }] }),
  'Restless Cottage': plus({ triggers: [{ on: 'attacks', target: 'card', upTo: 1, text: 'Whenever this land attacks, create a Food token and exile up to one target card from a graveyard.', do: [{ createToken: { kind: 'Food' } }, { exile: true }] }] }),
  'Dalkovan Encampment': plus({ activated: [{ cost: '{2}{W}, {T}', text: '{2}{W}, {T}: Whenever you attack this turn, create two 1/1 red Warrior creature tokens that are tapped and attacking. Sacrifice them at the beginning of the next end step.', do: [{ emblemThisTurn: { text: 'Whenever you attack this turn, create two 1/1 red Warrior creature tokens that are tapped and attacking. Sacrifice them at the beginning of the next end step.', triggers: [{ on: 'youAttack', text: 'Create two 1/1 red Warriors that are tapped and attacking.', do: [{ createToken: { ...token('Warrior', [1, 1], ['R'], 'Creature — Warrior'), n: 2, tapped: true, attacking: true, sacrificeAtEnd: true } }] }] } }] }] }),

  // ---- instants and sorceries ----
  'Consign to Memory': spell('Counter target triggered ability or colorless spell.', [{ counter: true }], { target: 'spell.colorless or spell.ability.triggered' }),
  'Wrath of the Skies': spell('You get X {E}, then you may pay any amount of {E}. Destroy each artifact, creature, and enchantment with mana value less than or equal to the amount of {E} paid this way.', [{ getEnergy: { forEach: 'X' } }, { payAnyEnergy: true }, { fx: 'blast', arg: { filter: 'artifact|creature|enchantment', by: 'paid' } }]),
  'Strategic Betrayal': spell('Target opponent exiles a creature they control and their graveyard.', [{ fx: 'strategicBetrayal' }], { target: 'opponent' }),
  Hydroblast: full({ modes: [
    { text: 'Counter target spell if it’s red.', target: 'spell', do: [{ counter: 'target', onlyIf: { targetIs: 'spell.red' } }] },
    { text: 'Destroy target permanent if it’s red.', target: 'permanent', do: [{ destroy: 'target', onlyIf: { targetIs: 'permanent.red' } }] },
  ] }),
  'Prismatic Ending': spell('Converge — Exile target nonland permanent if its mana value is less than or equal to the number of colors of mana spent to cast this spell.', [{ exile: true, onlyIf: { fx: 'mvWithinColors' } }], { target: 'permanent.nonLand' }),
  'Fire Magic': full({ choose: 1, modes: [['Fire', '{0}', 1], ['Fira', '{2}', 2], ['Firaga', '{5}', 3]].map(([n, cost, d]) => ({ cost, text: `${n} — Fire Magic deals ${d} damage to each creature.`, do: [{ damageAll: d }] })) }),
  'Thraben Charm': full({ modes: [
    { target: 'creature', text: 'Thraben Charm deals damage equal to twice the number of creatures you control to target creature.', do: [{ damage: { forEach: 'creature.you', times: 2 }, to: 'target' }] },
    { target: 'enchantment', text: 'Destroy target enchantment.', do: [{ destroy: true }] },
    { target: 'player', upTo: 99, text: 'Exile any number of target players’ graveyards.', do: [{ exileGraveyard: true, to: 'target' }] },
  ] }),
  'Torch the Tower': full({ additional: { sacrificeMay: 'artifact.you or enchantment.you or permanent.you.token' }, spell: [{ target: 'creature|planeswalker', text: 'Torch the Tower deals 2 damage to target creature or planeswalker. If this spell was bargained, instead it deals 3 damage to that permanent and you scry 1. If a permanent dealt damage by Torch the Tower would die this turn, exile it instead.', do: [{ exileIfDies: true, to: 'target' }, { damage: 2, to: 'target', onlyIf: { fx: 'bargained', arg: false } }, { damage: 3, to: 'target', onlyIf: { fx: 'bargained', arg: true } }, { scry: 1, onlyIf: { fx: 'bargained', arg: true } }] }] }),
  'Surgical Extraction': spell('Choose target card in a graveyard other than a basic land card. Search its owner’s graveyard, hand, and library for any number of cards with the same name as that card and exile them. Then that player shuffles.', [{ fx: 'surgical' }], { target: 'card.nonBasic' }),
  'Practiced Offense': spell('Put a +1/+1 counter on each creature target player controls. Target creature gains your choice of double strike or lifelink until end of turn.', [{ addCounter: 1, to: 'theirs:creature' }, { oneOf: { prompt: 'double strike or lifelink?', options: [{ label: 'Double strike', do: [{ grantKeyword: 'double strike', to: 'target2' }] }, { label: 'Lifelink', do: [{ grantKeyword: 'lifelink', to: 'target2' }] }] } }], { target: 'player', target2: 'creature' }),
  'Extract a Confession': full({ optional: { word: 'Evidence', evidence: 6 }, spell: [{ text: 'Each opponent sacrifices a creature of their choice.', do: [{ sacrificeEach: { filter: 'creature', n: 1, label: 'creature' }, to: 'eachOpponent' }] }], kickedSpell: [{ text: 'Each opponent sacrifices a creature with the greatest power among creatures they control.', do: [{ sacrificeEach: { filter: 'creature.greatestPower', n: 1, label: 'creature with the greatest power' }, to: 'eachOpponent' }] }] }),
  'Flow State': spell('Look at the top three cards of your library. Put one of them into your hand and the rest on the bottom of your library in any order. If there is an instant card and a sorcery card in your graveyard, instead put two of them into your hand.', [{ fx: 'flowState' }]),
  Meltdown: spell('Destroy each artifact with mana value X or less.', [{ fx: 'blast', arg: { filter: 'artifact', by: 'X' } }]),
  'Consult the Star Charts': full({ kicker: true, spell: [{ text: 'Look at the top X cards of your library, where X is the number of lands you control. Put one of those cards into your hand, or two if this spell was kicked. Put the rest on the bottom of your library in a random order.', do: [{ fx: 'starCharts' }] }] }),
  'Galvanic Discharge': spell('Choose target creature or planeswalker. You get {E}{E}{E}, then you may pay any amount of {E}. Galvanic Discharge deals that much damage to that permanent.', [{ getEnergy: 3 }, { payAnyEnergy: true }, { damage: { forEach: 'paidX' }, to: 'target' }], { target: 'creature|planeswalker' }),
  'Plunder the Trollshaws': spell('Draw a card. If this spell was cast from a graveyard, draw two cards instead.', [{ draw: 2, onlyIf: { fx: 'fromYard' } }, { draw: 1, onlyIf: { ability: { not: { fx: 'fromYard' } } } }]),
  'Arms of Hadar': spell('Creatures target player controls get -2/-2 until end of turn.', [{ pump: [-2, -2], to: 'theirs:creature' }], { target: 'player' }),
  Daydream: spell('Exile target creature you control, then return that card to the battlefield under its owner’s control with a +1/+1 counter on it.', [{ fx: 'flickerNow', arg: { '+1/+1': 1 } }], { target: 'creature.you' }),
  'Jeskai Revelation': spell('Return target spell or permanent to its owner’s hand. Jeskai Revelation deals 4 damage to any target. Create two 1/1 white Monk creature tokens with prowess. Draw two cards. You gain 4 life.', [{ fx: 'backToHand' }, { damage: 4, to: 'target2' }, { createToken: { ...token('Monk', [1, 1], ['W'], 'Creature — Monk', ['prowess'], 'Prowess'), n: 2 } }, { draw: 2, to: 'you' }, { gainLife: 4, to: 'you' }], { target: 'spell or permanent', target2: 'any' }),
  'Show and Tell': spell('Each player may put an artifact, creature, enchantment, or land card from their hand onto the battlefield.', [{ fx: 'showAndTell' }]),
  'Cabal Therapy': full({ sacrificeAlt: { alt: 'flashback', filter: 'creature.you', n: 1, label: 'creature' }, spell: [{ target: 'player', text: 'Choose a nonland card name. Target player reveals their hand and discards all cards with that name.', do: [{ fx: 'therapy' }] }] }),
  'Flaring Pain': spell('Damage can’t be prevented this turn.', [{ fx: 'noPrevention' }]),
  'Deadly Cover-Up': full({ optional: { word: 'Evidence', evidence: 6 }, spell: [{ text: 'Destroy all creatures. If evidence was collected, exile a card from an opponent’s graveyard. Then search its owner’s graveyard, hand, and library for any number of cards with that name and exile them. That player shuffles, then draws a card for each card exiled from their hand this way.', do: [{ fx: 'coverUp' }] }] }),
  'Once Upon a Time': full({ freeFirstSpell: true, spell: [{ text: 'Look at the top five cards of your library. You may reveal a creature or land card from among them and put it into your hand. Put the rest on the bottom of your library in a random order.', do: [{ fx: 'onceUpon' }] }] }),
  'Pyrrhic Strike': full({ optional: { word: 'Blight', blight: 2 }, kickedChooseAll: true, modes: [
    { target: 'artifact|enchantment', text: 'Destroy target artifact or enchantment.', do: [{ destroy: true }] },
    { target: 'creature.mv3', text: 'Destroy target creature with mana value 3 or greater.', do: [{ destroy: true }] },
  ] }),
  'Smash to Smithereens': spell('Destroy target artifact. Smash to Smithereens deals 3 damage to that artifact’s controller.', [{ destroy: true }, { damage: 3, to: 'targetController' }], { target: 'artifact' }),
  Fireblast: full({ sacrificeAlt: { alt: 'sacrifice two Mountains', filter: 'land.you.Mountain', n: 2, label: 'Mountains' }, spell: [{ target: 'any', text: 'Fireblast deals 4 damage to any target.', do: [{ damage: 4, to: 'target' }] }] }),
  "Reckoner's Bargain": full({ additional: { sacrifice: 'artifact.you or creature.you' }, spell: [{ text: 'You gain life equal to the sacrificed permanent’s mana value. Draw two cards.', do: [{ gainLife: { forEach: 'sacrificed:mv' } }, { draw: 2 }] }] }),
  'Prismatic Strands': full({ tapAlt: { alt: 'flashback', cost: '{0}', filter: 'creature.you.white', n: 1, label: 'an untapped white creature' }, spell: [{ text: 'Prevent all damage that sources of the color of your choice would deal this turn.', do: [{ fx: 'strands' }] }] }),
  'Together as One': spell('Converge — Target player draws X cards, Together as One deals X damage to any target, and you gain X life, where X is the number of colors of mana spent to cast this spell.', [{ draw: { forEach: 'colorsSpent' }, to: 'target1' }, { damage: { forEach: 'colorsSpent' }, to: 'target2' }, { gainLife: { forEach: 'colorsSpent' }, to: 'you' }], { target: 'player', target2: 'any' }),
  'Outrageous Robbery': spell('Target opponent exiles the top X cards of their library face down. You may look at and play those cards for as long as they remain exiled. If you cast a spell this way, you may spend mana as though it were mana of any type to cast it.', [{ fx: 'robbery' }], { target: 'opponent' }),
  'Day of Black Sun': spell('Each creature with mana value X or less loses all abilities until end of turn. Destroy those creatures.', [{ fx: 'blackSun' }]),
  'Winding Way': full({ modes: ['Creature', 'Land'].map((t) => ({ text: `Reveal the top four cards of your library. Put all ${t.toLowerCase()} cards revealed this way into your hand and the rest into your graveyard.`, do: [{ fx: 'windingWay', arg: t }] })) }),
  'Highway Robbery': spell('You may discard a card or sacrifice a land. If you do, draw two cards.', [{ fx: 'highwayRobbery' }]),
};
