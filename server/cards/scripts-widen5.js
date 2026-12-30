// The fifth batch of the most-played Commander cards (30 Dec 2026): the ones ranked 1,009 to 1,171 that weren't automatic yet.
// Their engine pieces are in game/effects-widen5.js.
const full = (s) => ({ status: 'full', ...s });
const COPY_PT = { forEach: 'creature.you', times: 1 };

export const WIDEN5_SCRIPTS = {
  // ---- damage, mana and costs ----
  'Torbran, Thane of Red Fell': full({ static: [{ redFoesPlus: 2 }] }),
  'Gisela, Blade of Goldnight': full({ static: [{ goldnight: true }] }),
  'Deflecting Palm': full({ spell: [{ text: 'The next time a source of your choice would deal damage to you this turn, prevent that damage. Deflecting Palm deals that much damage to that source’s controller.', do: [{ deflectingPalm: true }] }] }),
  'Crackle with Power': full({ spell: [{ target: 'any', upTo: 'X', text: 'Crackle with Power deals five times X damage to each of up to X targets.', do: [{ damage: { forEach: 'X', times: 5 } }] }] }),
  'Drakuseth, Maw of Flames': full({ triggers: [{ on: 'attacks', target: 'any', atLeast: 1, upTo: 3, text: 'Drakuseth deals 4 damage to any target (the first you choose) and 3 damage to each of up to two other targets.', do: [{ damageInOrder: [4, 3, 3] }] }] }),
  'Vivi Ornitier': full({
    activated: [{ cost: '{0}', speed: 'yourTurn', oncePerTurn: true, text: '{0}: Add X mana in any combination of {U} and/or {R}, where X is Vivi Ornitier’s power. Activate only during your turn and only once each turn.', do: [{ addManaCombo: { n: { forEach: 'selfPower' }, among: 'UR' } }] }],
    triggers: [{ on: 'youCastSpell', spell: 'spell.noncreature', text: 'Whenever you cast a noncreature spell, put a +1/+1 counter on Vivi Ornitier and it deals 1 damage to each opponent.', do: [{ addCounter: 1, to: 'self' }, { damage: 1, to: 'eachOpponent' }] }],
  }),
  'Training Grounds': full({ static: [{ abilityLess: { filter: 'creature.you', n: 2, min: 1 } }] }),
  'Nyxbloom Ancient': full({ static: [{ tripleMana: true }] }),
  Omniscience: full({ static: [{ castFromHandFree: true }] }),
  "K'rrik, Son of Yawgmoth": full({ static: [{ blackByLife: true }], triggers: [{ on: 'youCastSpell', spell: 'spell.black', text: 'Whenever you cast a black spell, put a +1/+1 counter on K’rrik.', do: [{ addCounter: 1, to: 'self' }] }] }),
  'Nightscape Familiar': full({
    static: [{ costLess: 1, colorsAny: ['U', 'R'], anySpell: true }],
    activated: [{ cost: '{1}{B}', text: '{1}{B}: Regenerate this creature.', do: [{ regenerate: true, to: 'self' }] }],
  }),
  'Herd Heirloom': full({
    activated: [{ cost: '{T}', target: 'creature.you.power4', text: '{T}: Until end of turn, target creature you control with power 4 or greater gains trample and “Whenever this creature deals combat damage to a player, draw a card.”', do: [{ grantKeyword: 'trample' }, { grantTriggerEot: { on: 'combatDamagePlayer', text: 'Whenever this creature deals combat damage to a player, draw a card.', do: [{ draw: 1 }] }, to: 'target' }] }],
  }),
  "Alchemist's Refuge": full({ activated: [{ cost: '{G}{U}, {T}', text: '{G}{U}, {T}: You may cast spells this turn as though they had flash.', do: [{ flashThisTurn: true }] }] }),
  "Witch's Clinic": full({ activated: [{ cost: '{2}, {T}', target: 'permanent.commander', text: '{2}, {T}: Target commander gains lifelink until end of turn.', do: [{ grantKeyword: 'lifelink' }] }] }),
  'City of Traitors': full({ triggers: [{ on: 'youPlayAnotherLand', text: 'When you play another land, sacrifice this land.', do: [{ sacrifice: true, to: 'self' }] }] }),
  'Uthros, Titanic Godcore': full({ entersTapped: true, activated: [{ cost: '{U}, {T}', if: { selfCounters: { kind: 'charge', n: 12 } }, text: '12+ | {U}, {T}: Add {U} for each artifact you control.', do: [{ addMana: '{U}', times: { forEach: 'artifact.you', times: 1 } }] }] }),

  // ---- the graveyard and the library ----
  'Muldrotha, the Gravetide': full({ static: [{ playLandsFrom: 'graveyard', once: true, if: { yourTurn: true } }, { castTypesFromYard: true, if: { yourTurn: true } }] }),
  'The Reality Chip': full({ static: [{ seeTop: true }, { playLandsFrom: 'libraryTop', if: { ability: { attachedToCreature: true } } }, { castFromTop: {}, if: { ability: { attachedToCreature: true } } }] }),
  'Mesmeric Orb': full({ triggers: [{ on: 'permanentUntapped', text: 'Whenever a permanent becomes untapped, that permanent’s controller mills a card.', do: [{ mill: 1, to: 'eventPlayer' }] }] }),
  'Kozilek, Butcher of Truth': full({ triggers: [
    { on: 'castSelf', text: 'When you cast this spell, draw four cards.', do: [{ draw: 4 }] },
    { on: 'selfToGraveyard', text: 'When Kozilek is put into a graveyard from anywhere, its owner shuffles their graveyard into their library.', do: [{ shuffleGraveyardIn: true, to: 'you' }] }] }),
  'Portal to Phyrexia': full({ triggers: [
    { on: 'etb', text: 'When this artifact enters, each opponent sacrifices three creatures of their choice.', do: [{ sacrificeEach: { filter: 'creature', n: 3, label: 'creature' }, to: 'eachOpponent' }] },
    { on: 'yourUpkeep', target: 'card.creature', text: 'Put target creature card from a graveyard onto the battlefield under your control. It’s a Phyrexian in addition to its other types.', do: [{ reanimate: { addTypes: ['Phyrexian'] } }] }] }),
  'The Darkness Crystal': full({
    static: [{ costLess: 1, color: 'B' }, { crystalExile: true }],
    activated: [{ cost: '{4}{B}{B}, {T}', text: '{4}{B}{B}, {T}: Put target creature card exiled with The Darkness Crystal onto the battlefield tapped under your control with two additional +1/+1 counters on it.', do: [{ crystalReturn: true }] }],
  }),
  'Not Dead After All': full({ spell: [{ target: 'creature.you', text: 'Until end of turn, target creature you control gains “When this creature dies, return it to the battlefield tapped under its owner’s control, then create a Wicked Role token attached to it.”', do: [{ watchDies: { which: 0, text: 'Return it to the battlefield tapped under its owner’s control, then create a Wicked Role token attached to it.', do: [{ returnWithRole: 'Wicked' }] } }] }] }),
  'Ghalta, Stampede Tyrant': full({ triggers: [{ on: 'etb', text: 'When Ghalta enters, put any number of creature cards from your hand onto the battlefield.', do: [{ putFromHand: { cards: { types: ['Creature'] }, any: true } }] }] }),
  'Cathartic Reunion': full({ additional: { discard: 2 }, spell: [{ text: 'Draw three cards.', do: [{ draw: 3 }] }] }),
  'Up the Beanstalk': full({ triggers: [
    { on: 'etb', text: 'When this enchantment enters, draw a card.', do: [{ draw: 1 }] },
    { on: 'youCastSpell', spell: 'spell.mv5', text: 'Whenever you cast a spell with mana value 5 or greater, draw a card.', do: [{ draw: 1 }] }] }),
  'Vilis, Broker of Blood': full({
    activated: [{ cost: '{B}', lifeCost: 2, target: 'creature', text: '{B}, Pay 2 life: Target creature gets -1/-1 until end of turn.', do: [{ pump: [-1, -1] }] }],
    triggers: [{ on: 'youLoseLife', text: 'Whenever you lose life, draw that many cards.', do: [{ draw: { forEach: 'eventN', times: 1 } }] }],
  }),
  "Hunter's Insight": full({ spell: [{ target: 'creature.you', text: 'Choose target creature you control. Whenever that creature deals combat damage to a player or planeswalker this turn, draw that many cards.', do: [{ insight: true }] }] }),

  // ---- triggers ----
  'Elesh Norn, Mother of Machines': full({ static: [{ entersCauseNothing: true }] }),
  'Windcrag Siege': full({ triggersAgain: 'attacking', triggers: [
    { on: 'etb', text: 'As this enchantment enters, choose Mardu or Jeskai.', modes: [{ text: 'Mardu', do: [{ setSiege: 'Mardu' }] }, { text: 'Jeskai', do: [{ setSiege: 'Jeskai' }] }] },
    { on: 'yourUpkeep', if: { siege: 'Jeskai' }, text: 'Jeskai — At the beginning of your upkeep, create a 1/1 red Goblin creature token. It gains lifelink and haste until end of turn.', do: [{ createToken: { name: 'Goblin', pt: [1, 1], colors: ['R'], types: 'Token Creature — Goblin', keywords: [], text: '', tempKeywords: ['lifelink', 'haste'] } }] }] }),
  'Kardur, Doomscourge': full({ triggers: [
    { on: 'etb', text: 'Until your next turn, creatures your opponents control attack each combat if able and attack a player other than you if able.', do: [{ goad: true, to: 'all:creature.notYou' }] },
    { on: 'dies', who: 'creature.attacking', text: 'Whenever an attacking creature dies, each opponent loses 1 life and you gain 1 life.', do: [{ loseLife: 1, to: 'eachOpponent' }, { gainLife: 1, to: 'you' }] }] }),
  'Razorkin Needlehead': full({
    static: [{ grant: ['first strike'], filter: 'creature.self', if: { yourTurn: true } }],
    triggers: [{ on: 'opponentDraws', text: 'Whenever an opponent draws a card, this creature deals 1 damage to them.', do: [{ damage: 1, to: 'eventPlayer' }] }],
  }),
  'Charismatic Conqueror': full({ triggers: [{ on: 'etb', who: 'artifact.notYou.untapped or creature.notYou.untapped', text: 'Whenever an artifact or creature an opponent controls enters untapped, they may tap that permanent. If they don’t, you create a 1/1 white Vampire creature token with lifelink.', do: [{ tapOrVampire: true }] }] }),
  'Suture Priest': full({ triggers: [
    { on: 'etb', who: 'creature.you.other', may: true, text: 'Whenever another creature you control enters, you may gain 1 life.', do: [{ gainLife: 1 }] },
    { on: 'etb', who: 'creature.notYou', may: true, text: 'Whenever a creature an opponent controls enters, you may have that player lose 1 life.', do: [{ loseLife: 1, to: 'eventController' }] }] }),
  'Ocelot Pride': full({ triggers: [{ on: 'yourEndStep', if: { gainedLife: true }, text: 'At the beginning of your end step, if you gained life this turn, create a 1/1 white Cat creature token. Then if you have the city’s blessing, for each token you control that entered this turn, create a token that’s a copy of it.', do: [
    { createToken: { name: 'Cat', pt: [1, 1], colors: ['W'], types: 'Token Creature — Cat', keywords: [], text: '' } },
    { copyToken: 1, to: 'all:permanent.you.token.enteredThisTurn', onlyIf: { cityBlessing: true } }] }] }),
  'Wurmcoil Engine': full({ triggers: [{ on: 'dies', text: 'When this creature dies, create a 3/3 colorless Phyrexian Wurm artifact creature token with deathtouch and a 3/3 colorless Phyrexian Wurm artifact creature token with lifelink.', do: [
    { createToken: { name: 'Phyrexian Wurm', pt: [3, 3], colors: [], types: 'Token Artifact Creature — Phyrexian Wurm', keywords: ['deathtouch'], text: 'Deathtouch' } },
    { createToken: { name: 'Phyrexian Wurm', pt: [3, 3], colors: [], types: 'Token Artifact Creature — Phyrexian Wurm', keywords: ['lifelink'], text: 'Lifelink' } }] }] }),
  'Anim Pakal, Thousandth Moon': full({ triggers: [{ on: 'youAttack', filter: 'creature.you.nonGnome', text: 'Whenever you attack with one or more non-Gnome creatures, put a +1/+1 counter on Anim Pakal, then create X 1/1 colorless Gnome artifact creature tokens that are tapped and attacking, where X is the number of +1/+1 counters on Anim Pakal.', do: [
    { addCounter: 1, to: 'self' },
    { createToken: { name: 'Gnome', pt: [1, 1], colors: [], types: 'Token Artifact Creature — Gnome', keywords: [], text: '', attacking: true, n: { forEach: 'selfCounters:+1/+1', times: 1 } } }] }] }),
  'Nezahal, Primal Tide': full({
    uncounterable: true, static: [{ noMaxHandSize: true }],
    triggers: [{ on: 'opponentCastSpell', spell: 'spell.noncreature', text: 'Whenever an opponent casts a noncreature spell, draw a card.', do: [{ draw: 1 }] }],
    activated: [{ cost: '', discardCost: true, discardN: 3, text: 'Discard three cards: Exile Nezahal. Return it to the battlefield tapped under its owner’s control at the beginning of the next end step.', do: [{ exileSelfTillEnd: true }] }],
  }),
  'Sphere Grid': full({
    static: [{ grant: ['reach', 'trample'], filter: 'creature.you.withPlusCounter' }],
    triggers: [{ on: 'combatDamagePlayer', who: 'creature.you', text: 'Whenever a creature you control deals combat damage to a player, put a +1/+1 counter on that creature.', do: [{ addCounter: 1, to: 'eventObject' }] }],
  }),
  'Sephiroth, Fabled SOLDIER': full({ triggers: [
    ...['etb', 'attacks'].map((on) => ({ on, text: 'Whenever Sephiroth enters or attacks, you may sacrifice another creature. If you do, draw a card.', do: [{ sacrificeEach: { filter: 'creature.other', n: 1, label: 'creature' }, to: 'you', mark: 'paid' }, { draw: 1, ifMarked: 'paid' }] })),
    { on: 'dies', who: 'creature.other', target: 'opponent', text: 'Whenever another creature dies, target opponent loses 1 life and you gain 1 life. If this is the fourth time this ability has resolved this turn, transform Sephiroth.', do: [{ loseLife: 1, to: 'target' }, { gainLife: 1, to: 'you' }, { transformOnNth: 4 }] }] }),
  'Sephiroth, One-Winged Angel': full({ triggers: [
    { on: 'transformsInto', text: 'Super Nova — You get an emblem with “Whenever a creature dies, target opponent loses 1 life and you gain 1 life.”', do: [{ emblem: { text: 'Whenever a creature dies, target opponent loses 1 life and you gain 1 life.', triggers: [{ on: 'creatureDies', target: 'opponent', text: 'Target opponent loses 1 life and you gain 1 life.', do: [{ loseLife: 1, to: 'target' }, { gainLife: 1, to: 'you' }] }] } }] },
    { on: 'attacks', text: 'Whenever Sephiroth attacks, you may sacrifice any number of other creatures. If you do, draw that many cards.', do: [{ sacrificeAnyDraw: 'creature.other' }] }] }),

  // ---- creatures and what they become ----
  'Mirror Entity': full({ activated: [{ cost: '{X}', text: '{X}: Until end of turn, creatures you control have base power and toughness X/X and gain all creature types.', do: [{ basePt: [{ forEach: 'X', times: 1 }, { forEach: 'X', times: 1 }], to: 'all:creature.you' }, { everyTypeEot: true }] }] }),
  'Sakashima of a Thousand Faces': full({ clone: { filter: 'creature.you.other', noLegendRule: true }, static: [{ noLegendRule: true }] }),
  Mirrormade: full({ clone: { filter: 'artifact.other or enchantment.other' } }),
  'Glasspool Mimic': full({ clone: { filter: 'creature.you.other', sub: ['Shapeshifter', 'Rogue'] } }),
  'Glasspool Shore': full({ entersTapped: true }),
  'Marvin, Murderous Mimic': full({ borrowActivated: { allies: true } }),
  Spellskite: full({ activated: [{ cost: '{U/P}', target: 'spell.orAbility', text: '{U/P}: Change a target of target spell or ability to this creature.', do: [{ targetMe: true }] }] }),
  'Tekuthal, Inquiry Dominus': full({
    static: [{ proliferateTwice: true }],
    activated: [{ cost: '{1}{U/P}{U/P}', countersAmong: { filter: 'artifact.you.other or creature.you.other or planeswalker.you.other', n: 3, label: 'other artifacts, creatures and planeswalkers you control' }, text: '{1}{U/P}{U/P}, Remove three counters from among other artifacts, creatures, and planeswalkers you control: Put an indestructible counter on Tekuthal.', do: [{ addCounter: { n: 1, kind: 'indestructible' }, to: 'self' }] }],
  }),
  'Skrelv, Defector Mite': full({
    static: [{ grant: ['cantBlock'], filter: 'creature.self' }],
    activated: [{ cost: '{W/P}, {T}', target: 'creature.you.other', text: '{W/P}, {T}: Choose a color. Another target creature you control gains toxic 1 and hexproof from that color until end of turn. It can’t be blocked by creatures of that color this turn.', do: [{ skrelv: true }] }],
  }),
  'Moonshaker Cavalry': full({ triggers: [{ on: 'etb', text: 'When this creature enters, creatures you control gain flying and get +X/+X until end of turn, where X is the number of creatures you control.', do: [{ grantKeyword: 'flying', to: 'all:creature.you' }, { pump: [COPY_PT, COPY_PT], to: 'all:creature.you' }] }] }),

  // ---- removal and other spells ----
  'Three Steps Ahead': full({ choose: 3, chooseMin: 1, modes: [
    { cost: '{1}{U}', target: 'spell', text: 'Counter target spell.', do: [{ counter: true }] },
    { cost: '{3}', target: 'artifact.you or creature.you', text: 'Create a token that’s a copy of target artifact or creature you control.', do: [{ copyToken: 1, to: 'target' }] },
    { cost: '{2}', text: 'Draw two cards, then discard a card.', do: [{ draw: 2 }, { discard: 1 }] }] }),
  'Great Train Heist': full({ choose: 3, chooseMin: 1, modes: [
    { cost: '{2}{R}', text: 'Untap all creatures you control. If it’s your combat phase, there is an additional combat phase after this phase.', do: [{ tap: false, to: 'all:creature.you' }, { extraCombat: 1, onlyIf: { ability: { yourCombat: true } } }] },
    { cost: '{2}', text: 'Creatures you control get +1/+0 and gain first strike until end of turn.', do: [{ pump: [1, 0], to: 'all:creature.you' }, { grantKeyword: 'first strike', to: 'all:creature.you' }] },
    { cost: '{R}', target: 'opponent', text: 'Choose target opponent. Whenever a creature you control deals combat damage to that player this turn, create a tapped Treasure token.', do: [{ trainHeist: true }] }] }),
  'Slip Out the Back': full({ spell: [{ target: 'creature', text: 'Put a +1/+1 counter on target creature. It phases out.', do: [{ addCounter: 1, to: 'target' }, { phaseOut: true, to: 'target' }] }] }),
  'Damning Verdict': full({ spell: [{ text: 'Destroy all creatures with no counters on them.', do: [{ destroyAll: { filter: 'creature.noCounters' } }] }] }),
  'Strix Serenade': full({ spell: [{ target: 'spell.artifact or spell.creature or spell.planeswalker', text: 'Counter target artifact, creature, or planeswalker spell. Its controller creates a 2/2 blue Bird creature token with flying.', do: [{ counter: true }, { createToken: { name: 'Bird', pt: [2, 2], colors: ['U'], types: 'Token Creature — Bird', keywords: ['flying'], text: 'Flying' }, to: 'targetController' }] }] }),
  "Sheoldred's Edict": full({ choose: 1, modes: [
    { text: 'Each opponent sacrifices a nontoken creature of their choice.', do: [{ sacrificeEach: { filter: 'creature.nontoken', n: 1, label: 'nontoken creature' }, to: 'eachOpponent' }] },
    { text: 'Each opponent sacrifices a creature token of their choice.', do: [{ sacrificeEach: { filter: 'creature.token', n: 1, label: 'creature token' }, to: 'eachOpponent' }] },
    { text: 'Each opponent sacrifices a planeswalker of their choice.', do: [{ sacrificeEach: { filter: 'planeswalker', n: 1, label: 'planeswalker' }, to: 'eachOpponent' }] }] }),
  'Grasp of Fate': full({ triggers: [{ on: 'etb', target: 'permanent.nonland.notYou', upTo: 5, onePerController: true, text: 'For each opponent, exile up to one target nonland permanent that player controls until this enchantment leaves the battlefield.', do: [{ exile: 'untilSourceLeaves' }] }] }),
  'Summon: Bahamut': full({ entersWith: { lore: 1 }, saga: { last: 4 }, triggers: [
    ...[1, 2].map((chapter) => ({ on: 'chapter', chapter, target: 'permanent.nonland', upTo: 1, text: `${'I'.repeat(chapter)} — Destroy up to one target nonland permanent.`, do: [{ destroy: true }] })),
    { on: 'chapter', chapter: 3, text: 'III — Draw two cards.', do: [{ draw: 2 }] },
    { on: 'chapter', chapter: 4, text: 'IV — Mega Flare — This creature deals damage equal to the total mana value of other permanents you control to each opponent.', do: [{ damage: { forEach: 'widen5:othersMv', times: 1 }, to: 'eachOpponent' }] }] }),
  'Flare of Duplication': full({
    sacrificeAlt: { alt: 'flare', filter: 'creature.you.nontoken.red', n: 1, label: 'nontoken red creature' },
    spell: [{ target: 'spell.instantOrSorcery', text: 'Copy target instant or sorcery spell. You may choose new targets for the copy.', do: [{ copyTargetSpell: true }] }],
  }),
  'Midgar, City of Mako': full({ entersTapped: true }),
  'Reactor Raid': full({ spell: [{ text: 'You may sacrifice an artifact or creature. If you do, draw two cards.', do: [{ sacrificeEach: { filter: 'artifact or creature', n: 1, label: 'artifact or creature' }, to: 'you', mark: 'paid' }, { draw: 2, ifMarked: 'paid' }] }] }),
};
