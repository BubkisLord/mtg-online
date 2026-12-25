// One-off cards in the decks whose words the drafter doesn't read (lane C, round 42 on). Their effects are in
// game/effects-lanec.js.
const LAST = { forEach: 'lastRoll' }, OTHER = { forEach: 'otherRoll' };
const IN = (lo, hi) => ({ ability: { rollIn: [lo, hi] } });
export const LANEC_SCRIPTS = {
  // ---- Draconic Rage
  'Demanding Dragon': { status: 'full', triggers: [{ on: 'etb', target: 'opponent', text: 'When this creature enters, it deals 5 damage to target opponent unless that player sacrifices a creature of their choice.', do: [{ damageUnlessSac: { n: 5, filter: 'creature', label: 'creature' } }] }] },
  'Dragonborn Champion': { status: 'full', triggers: [{ on: 'yourSourceBigHit', n: 5, text: 'Whenever a source you control deals 5 or more damage to a player, draw a card.', do: [{ draw: 1 }] }] },
  'Neverwinter Hydra': { status: 'full', entersWith: { '+1/+1': { diceX: 6 } } }, // zones.js; trample and ward: keywords
  'Bag of Tricks': { status: 'full', activated: [{ cost: '{4}{G}, {T}', text: '{4}{G}, {T}: Roll a d8. Reveal cards from the top of your library until you reveal a creature card with mana value equal to the result. Put that card onto the battlefield and the rest on the bottom of your library in a random order.', do: [{ rollDie: 8 }, { revealUntilMv: true }] }] },
  'Druid of Purification': { status: 'full', triggers: [{ on: 'etb', text: "When this creature enters, starting with you, each player may choose an artifact or enchantment you don't control. Destroy each permanent chosen this way.", do: [{ druidPicks: true }] }] },
  'Kindred Summons': { status: 'full', spell: [{ do: [{ kindredSummons: true }] }] },
  'Maddening Hex': { status: 'full', aura: 'player', triggers: [{ on: 'enchantedPlayerCastsNoncreature', text: 'Whenever enchanted player casts a noncreature spell, roll a d6. This Aura deals damage to that player equal to the result. Then attach this Aura to another one of your opponents chosen at random.', do: [{ rollDie: 6 }, { hexJump: true }] }] },
  'Barbarian Class': { status: 'full',
    static: [{ rollExtraDie: true }, { grant: ['haste'], filter: 'creature.you', if: { level: 3 } }],
    triggers: [{ on: 'youRollDice', if: { level: 2 }, target: 'creature.you', text: 'Whenever you roll one or more dice, target creature you control gets +2/+0 and gains menace until end of turn.', do: [{ pump: [2, 0] }, { grantKeyword: 'menace' }] }],
    activated: [
      { cost: '{1}{R}', speed: 'sorcery', activeIf: { levelIs: 1 }, activeIfText: 'it is already level 2 or higher', text: '{1}{R}: Level 2', do: [{ levelUp: 2 }] },
      { cost: '{2}{R}', speed: 'sorcery', activeIf: { levelIs: 2 }, activeIfText: 'it needs to be level 2', text: '{2}{R}: Level 3', do: [{ levelUp: 3 }] }] },
  // ---- equipment and auras (attachedDealsCombatDamage: effects-lanec.js laneCTriggers)
  "Gryff's Boon": { status: 'full', aura: 'creature', static: [{ anthem: [1, 0], filter: 'creature.enchanted' }, { grant: ['flying'], filter: 'creature.enchanted' }],
    activated: [{ cost: '{3}{W}', from: 'graveyard', speed: 'sorcery', target: 'creature', text: '{3}{W}: Return this card from your graveyard to the battlefield attached to target creature. Activate only as a sorcery.', do: [{ returnAttachedTo: true }] }] },
  'Holy Avenger': { status: 'full', static: [{ grant: ['double strike'], filter: 'creature.equipped' }],
    triggers: [{ on: 'attachedDealsCombatDamage', text: 'Whenever equipped creature deals combat damage, you may put an Aura card from your hand onto the battlefield attached to it.', do: [{ auraFromHandOnto: true }] }] },
  'Sword of Hours': { status: 'full', triggers: [
    { on: 'attacks', who: 'equipped', text: 'Whenever equipped creature attacks, put a +1/+1 counter on it.', do: [{ addCounter: 1, to: 'eventObject' }] },
    { on: 'attachedDealsCombatDamage', text: 'Whenever equipped creature deals combat damage, roll a d12. If the result is greater than the damage dealt or the result is 12, double the number of +1/+1 counters on that creature.', do: [{ rollDie: 12 }, { hoursDouble: true }] }] },
  'Belt of Giant Strength': { status: 'full', equipLessTargetPower: true, static: [{ basePt: [10, 10], filter: 'creature.equipped' }] },
  'Catti-brie of Mithral Hall': { status: 'full',
    triggers: [{ on: 'attacks', text: 'Whenever Catti-brie attacks, put a +1/+1 counter on it for each Equipment attached to it.', do: [{ addCounter: { forEach: 'attachedToIt:Equipment', times: 1 }, to: 'self' }] }],
    activated: [{ cost: '{1}', target: 'creature.notYou.attackingOrBlocking', text: '{1}, Remove all +1/+1 counters from Catti-brie: It deals X damage to target attacking or blocking creature an opponent controls, where X is the number of counters removed this way.', do: [{ cattiShot: true }] }] },
  // ---- dice (rollTwoChoose, rollAdd: effects-lanec.js; rollIn: abilities.js)
  'Valiant Endeavor': { status: 'full', spell: [{ do: [{ rollTwoChoose: 6 }, { destroyPowerAtLeast: LAST }, { createToken: { n: OTHER, name: 'Knight', pt: [2, 2], colors: ['W'], types: 'Token Creature — Knight', keywords: ['vigilance'], text: 'Vigilance' } }] }] },
  'Wild Endeavor': { status: 'full', spell: [{ do: [{ rollTwoChoose: 4 }, { createToken: { n: LAST, name: 'Beast', pt: [3, 3], colors: ['G'], types: 'Token Creature — Beast', keywords: [], text: '' } }, { search: { type: 'Basic Land', n: OTHER, to: 'battlefield', tapped: true } }] }] },
  'Arcane Endeavor': { status: 'full', spell: [{ do: [{ rollTwoChoose: 8 }, { draw: LAST }, { castFromHandFree: { mvLe: OTHER, kinds: ['Instant', 'Sorcery'] } }] }] },
  'Grave Endeavor': { status: 'full', spell: [{ do: [{ rollTwoChoose: 10 }, { reanimateWithCounters: LAST }, { loseLife: OTHER, to: 'eachOpponent' }, { gainLife: OTHER }] }] },
  "Diviner's Portent": { status: 'full', spell: [{ do: [{ rollAdd: { sides: 20, add: { forEach: 'hand' } } }, { draw: LAST, onlyIf: IN(1, 14) }, { scry: LAST, onlyIf: IN(15, 999) }, { draw: LAST, onlyIf: IN(15, 999) }] }] },
  'Song of Inspiration': { status: 'full', spell: [{ target: 'card.permanentCard.yourGraveyard', upTo: 2, do: [{ rollAdd: { sides: 20, targetsMv: true } }, { toHand: true }, { gainLife: { forEach: 'rollAdded' }, onlyIf: IN(15, 999) }] }] },
  'Netherese Puzzle-Ward': { status: 'full', triggers: [
    { on: 'yourUpkeep', text: 'Focus Beam — At the beginning of your upkeep, roll a d4. Scry X, where X is the result.', do: [{ rollDie: 4 }, { scry: LAST }] },
    { on: 'youRollMax', text: "Perfect Illumination — Whenever you roll a die's highest natural result, draw a card.", do: [{ draw: 1 }] }] },
  // the modes by X: 1, 2, 3, or 4 and more (all of them); xIn: abilities.js
  'Multiple Choice': { status: 'full', spell: [{ do: [
    { scry: 1, onlyIf: { ability: { xIn: [1, 1] } } }, { draw: 1, onlyIf: { ability: { xIn: [1, 1] } } },
    { chooseBounce: true, onlyIf: { ability: { xIn: [2, 2] } } },
    { createToken: { name: 'Elemental', pt: [4, 4], colors: ['U', 'R'], types: 'Token Creature — Elemental', keywords: [], text: '' }, onlyIf: { ability: { xIn: [3, 3] } } },
    { scry: 1, onlyIf: { ability: { xIn: [4, 99] } } }, { draw: 1, onlyIf: { ability: { xIn: [4, 99] } } },
    { chooseBounce: true, onlyIf: { ability: { xIn: [4, 99] } } },
    { createToken: { name: 'Elemental', pt: [4, 4], colors: ['U', 'R'], types: 'Token Creature — Elemental', keywords: [], text: '' }, onlyIf: { ability: { xIn: [4, 99] } } }] }] },
  'Kaza, Roil Chaser': { status: 'full', activated: [{ cost: '{T}', text: '{T}: The next instant or sorcery spell you cast this turn costs {X} less to cast, where X is the number of Wizards you control as this ability resolves.', do: [{ nextSpellLess: { count: 'permanent.you.Wizard' } }] }] },
  'Maelstrom Muse': { status: 'full', triggers: [{ on: 'attacks', text: "Whenever this creature attacks, the next instant or sorcery spell you cast this turn costs {X} less to cast, where X is this creature's power as this ability resolves.", do: [{ nextSpellLess: { power: true } }] }] },
  "Mentor's Guidance": { status: 'full', triggers: [{ on: 'castSelf', text: 'When you cast this spell, copy it if you control a planeswalker, Cleric, Druid, Shaman, Warlock, or Wizard.', do: [{ copySelfIf: ['planeswalker.you', 'creature.you.Cleric', 'creature.you.Druid', 'creature.you.Shaman', 'creature.you.Warlock', 'creature.you.Wizard'] }] }],
    spell: [{ do: [{ scry: 1 }, { draw: 1 }] }] },
  'Ascendant Spirit': { status: 'full',
    activated: [
      { cost: '{S}{S}', text: '{S}{S}: This creature becomes a Spirit Warrior with base power and toughness 2/3.', do: [{ ascend: { types: ['Spirit', 'Warrior'], pt: [2, 3] } }] },
      { cost: '{S}{S}{S}', text: '{S}{S}{S}: If this creature is a Warrior, put a flying counter on it and it becomes a Spirit Warrior Angel with base power and toughness 4/4.', do: [{ ascend: { need: 'Warrior', counters: { flying: 1 }, types: ['Spirit', 'Warrior', 'Angel'], pt: [4, 4] } }] },
      { cost: '{S}{S}{S}{S}', text: '{S}{S}{S}{S}: If this creature is an Angel, put two +1/+1 counters on it and it gains "Whenever this creature deals combat damage to a player, draw a card."', do: [{ ascend: { need: 'Angel', counters: { '+1/+1': 2 }, flag: 'ascended' } }] }],
    triggers: [{ on: 'combatDamagePlayer', if: { ability: { selfFlag: 'ascended' } }, text: 'Whenever this creature deals combat damage to a player, draw a card. (gained from its last ability)', do: [{ draw: 1 }] }] },
  // affinity for snow lands: mana.js
  'Icebreaker Kraken': { status: 'full',
    triggers: [{ on: 'etb', target: 'opponent', text: "When this creature enters, artifacts and creatures target opponent controls don't untap during that player's next untap step.", do: [{ skipNextUntap: true, to: 'theirs:artifact|creature' }] }],
    activated: [{ cost: '', sacrificeCost: 'land.you.Snow', sacrificeN: 3, bounceCost: true, text: "Return three snow lands you control to their owner's hand: Return this creature to its owner's hand.", do: [{ toHand: true, to: 'self' }] }] },
  'Dancing Sword': { status: 'full', static: [{ anthem: [2, 1], filter: 'creature.equipped' }], triggers: [{ on: 'dies', who: 'equipped', may: true, text: "When equipped creature dies, you may have this Equipment become a 2/1 Construct artifact creature with flying and ward {1}. If you do, it isn't an Equipment.", do: [{ becomesConstruct: { pt: [2, 1], keywords: ['flying', 'ward {1}'] } }] }] },
  'Florian, Voldaren Scion': { status: 'full', triggers: [{ on: 'yourPostcombatMain', text: 'At the beginning of each of your postcombat main phases, look at the top X cards of your library, where X is the total amount of life your opponents lost this turn. Exile one of those cards and put the rest on the bottom of your library in a random order. You may play the exiled card this turn.', do: [{ florianLook: true }] }] },
  // round 45 (Dungeons of Death)
  'Wand of Orcus': { status: 'full', triggers: [
    ...['attacks', 'blocks'].map((on) => ({ on, who: 'equipped', text: 'Whenever equipped creature attacks or blocks, it and Zombies you control gain deathtouch until end of turn.', do: [{ grantKeyword: 'deathtouch', to: 'eventObject' }, { grantKeyword: 'deathtouch', to: 'all:permanent.you.Zombie' }] })),
    { on: 'combatDamagePlayer', who: 'equipped', text: 'Whenever equipped creature deals combat damage to a player, create that many 2/2 black Zombie creature tokens.', do: [{ createToken: { n: { forEach: 'eventN', times: 1 }, name: 'Zombie', pt: [2, 2], colors: ['B'], types: 'Token Creature — Zombie', keywords: [], text: '' } }] }] },
  'Vanish into Memory': { status: 'full', spell: [{ target: 'creature', do: [{ vanishIntoMemory: true }] }] },
  'Revivify': { status: 'full', spell: [{ do: [{ revivify: true }] }] },
  'Cataclysmic Gearhulk': { status: 'full', triggers: [{ on: 'etb', text: 'When this creature enters, each player chooses an artifact, a creature, an enchantment, and a planeswalker from among the nonland permanents they control, then sacrifices the rest.', do: [{ keepOneOfEach: ['Artifact', 'Creature', 'Enchantment', 'Planeswalker'] }] }] },
  'Hama Pashar, Ruin Seeker': { status: 'full', static: [{ roomTwice: true }] },
  'Nihiloor': { status: 'full', triggers: [
    { on: 'etb', text: "When Nihiloor enters, for each opponent, tap up to one untapped creature you control. When you do, gain control of target creature that player controls with power less than or equal to the tapped creature's power for as long as you control Nihiloor.", do: [{ nihiloor: true }] },
    { on: 'youAttackWithStolen', text: 'Whenever you attack with a creature an opponent owns, you gain 2 life and that player loses 2 life.', do: [{ drainOwner: 2 }] }] },
  'Immovable Rod': { status: 'full', mayStayTapped: true, triggers: [{ on: 'becomesUntapped', text: 'Whenever this artifact becomes untapped, venture into the dungeon.', do: [{ venture: true }] }],
    activated: [{ cost: '{3}{W}, {T}', target: 'permanent.other', text: "{3}{W}, {T}: For as long as this artifact remains tapped, another target permanent loses all abilities and can't attack or block.", do: [{ lockWhileTapped: true }] }] },
  // round 46 (Undead Unleashed)
  'Stitcher Geralf': { status: 'full', activated: [{ cost: '{2}{U}, {T}', text: '{2}{U}, {T}: Each player mills three cards. Exile up to two creature cards put into graveyards this way. Create an X/X blue Zombie creature token, where X is the total power of the cards exiled this way.', do: [{ stitcher: 3 }] }] },
  'Dread Summons': { status: 'full', spell: [{ do: [{ dreadSummons: 'X' }] }] },
  'Endless Ranks of the Dead': { status: 'full', triggers: [{ on: 'yourUpkeep', text: 'At the beginning of your upkeep, create X 2/2 black Zombie creature tokens, where X is half the number of Zombies you control, rounded down.', do: [{ halfZombies: true }] }] },
  'Aetherspouts': { status: 'full', spell: [{ do: [{ aetherspouts: true }] }] },
  'Curse of Unbinding': { status: 'full', aura: 'player', triggers: [{ on: 'enchantedPlayerUpkeep', text: "At the beginning of enchanted player's upkeep, that player reveals cards from the top of their library until they reveal a creature card. Put that card onto the battlefield under your control. That player puts the rest of the revealed cards into their graveyard.", do: [{ unbinding: true }] }] },
  'Dark Salvation': { status: 'full', spell: [{ target: 'player', target2: 'creature', upTo2: true, do: [{ darkSalvation: true }] }] },
  "Ghouls' Night Out": { status: 'full', spell: [{ do: [{ ghoulsNight: true }] }] },
  'Tomb Tyrant': { status: 'full', static: [{ anthem: [1, 1], filter: 'creature.you.Zombie.other' }],
    activated: [{ cost: '{2}{B}, {T}', sacrificeCost: 'creature.you', activeIf: [{ yourTurn: true }, { graveyardCount: { count: 'card.creature.Zombie.yourGraveyard', n: 3 } }], activeIfText: 'only during your turn and only if there are at least three Zombie creature cards in your graveyard', text: '{2}{B}, {T}, Sacrifice a creature: Return a Zombie creature card at random from your graveyard to the battlefield. Activate only during your turn and only if there are at least three Zombie creature cards in your graveyard.', do: [{ randomZombieBack: true }] }] },
  'Hour of Eternity': { status: 'full', spell: [{ target: 'card.creature.yourGraveyard', count: 'X', do: [{ hourOfEternity: true }] }] },
  'Cleaver Skaab': { status: 'full', activated: [{ cost: '{3}, {T}', sacrificeCost: 'creature.you.Zombie.other', text: '{3}, {T}, Sacrifice another Zombie: Create two tokens that are copies of the sacrificed creature.', do: [{ copiesOfSacrificed: 2 }] }] },
  'Ravenous Rotbelly': { status: 'full', triggers: [{ on: 'etb', text: 'When this creature enters, you may sacrifice up to three Zombies. When you sacrifice one or more Zombies this way, each opponent sacrifices that many creatures of their choice.', do: [{ rotbelly: 3 }] }] },
  // round 47 (Virtue and Valor)
  'Ox Drover': { status: 'full', static: [{ blockerCant: 'creature.Ox', filter: 'creature.self', why: "can't be blocked by Oxen" }],
    triggers: ['etb', 'attacks'].map((on) => ({ on, target: 'opponent', text: 'Whenever this creature enters or attacks, target opponent creates a 2/4 white Ox creature token and you draw a card.', do: [{ oxDrover: true }] })) },
  "Ajani's Chosen": { status: 'full', triggers: [{ on: 'etb', who: 'enchantment.you', text: 'Whenever an enchantment you control enters, create a 2/2 white Cat creature token. If that enchantment is an Aura, you may attach it to the token.', do: [{ ajaniCat: true }] }] },
  'Timber Paladin': { status: 'full', static: [
    { basePt: [3, 3], filter: 'creature.self', if: { ability: { aurasOnSelf: [1, 1] } } },
    { basePt: [5, 5], filter: 'creature.self', if: { ability: { aurasOnSelf: [2, 2] } } },
    { grant: ['vigilance'], filter: 'creature.self', if: { ability: { aurasOnSelf: [2, 99] } } },
    { basePt: [10, 10], filter: 'creature.self', if: { ability: { aurasOnSelf: [3, 99] } } },
    { grant: ['trample'], filter: 'creature.self', if: { ability: { aurasOnSelf: [3, 99] } } }] },
  'Retether': { status: 'full', spell: [{ do: [{ retether: true }] }] },
  'Unfinished Business': { status: 'full', spell: [{ target: 'card.creature.yourGraveyard', do: [{ unfinishedBusiness: true }] }] },
  "Songbirds' Blessing": { status: 'full', aura: 'creature', triggers: [{ on: 'attacks', who: 'enchanted', text: 'Whenever enchanted creature attacks, reveal cards from the top of your library until you reveal an Aura card. You may put that card onto the battlefield. If you don\'t, put it into your hand. Put the rest on the bottom of your library in a random order.', do: [{ songbirds: true }] }] },
  'Liberated Livestock': { status: 'full', triggers: [{ on: 'dies', text: 'When this creature dies, create a 1/1 white Cat creature token with lifelink, a 1/1 white Bird creature token with flying, and a 2/4 white Ox creature token. For each of those tokens, you may put an Aura card from your hand and/or graveyard onto the battlefield attached to it.', do: [{ livestock: true }] }] },
  // round 48 (Abzan Armor)
  'Wall of Reverence': { status: 'full', triggers: [{ on: 'yourEndStep', may: true, target: 'creature.you', text: 'At the beginning of your end step, you may gain life equal to the power of target creature you control.', do: [{ gainTargetPower: true }] }] },
  "Betor, Ancestor's Voice": { status: 'full', triggers: [{ on: 'yourEndStep', target: 'creature.you.other', target2: 'card.creature.yourGraveyard', upTo2: true, text: 'At the beginning of your end step, put a number of +1/+1 counters on up to one other target creature you control equal to the amount of life you gained this turn. Return up to one target creature card with mana value less than or equal to the amount of life you lost this turn from your graveyard to the battlefield.', do: [{ betorEnd: true }] }] },
  'Canopy Gargantuan': { status: 'full', triggers: [{ on: 'yourUpkeep', text: "At the beginning of your upkeep, put a number of +1/+1 counters on each other creature you control equal to that creature's toughness.", do: [{ countersByToughness: true }] }] },
  'Walking Bulwark': { status: 'full', activated: [{ cost: '{2}', speed: 'sorcery', target: 'creature.defender', text: "{2}: Until end of turn, target creature with defender gains haste, can attack as though it didn't have defender, and assigns combat damage equal to its toughness rather than its power. Activate only as a sorcery.", do: [{ bulwark: true }] }] },
  'Towering Titan': { status: 'full', entersWith: { '+1/+1': { forEach: 'otherToughnessTotal', times: 1 } }, activated: [{ cost: '', sacrificeCost: 'creature.you.defender', text: 'Sacrifice a creature with defender: All creatures gain trample until end of turn.', do: [{ grantKeyword: 'trample', to: 'all:creature' }] }] },
  'Tree of Redemption': { status: 'full', activated: [{ cost: '{T}', text: "{T}: Exchange your life total with this creature's toughness.", do: [{ treeSwap: true }] }] },
  'Jaws of Defeat': { status: 'full', triggers: [{ on: 'etb', who: 'creature.you', target: 'opponent', text: "Whenever a creature you control enters, target opponent loses life equal to the difference between that creature's power and its toughness.", do: [{ jawsOfDefeat: true }] }] },
  'Tip the Scales': { status: 'full', spell: [{ do: [{ tipScales: true }] }] },
  'Expel the Interlopers': { status: 'full', spell: [{ do: [{ expel: true }] }] },
  'Slaughter the Strong': { status: 'full', spell: [{ do: [{ slaughter: 4 }] }] },
  'Reunion of the House': { status: 'full', spell: [{ do: [{ reunion: 10 }, { exileSelfSpell: true }] }] },
  // round 49 (Vampiric Bloodlust)
  'Licia, Sanguine Tribune': { status: 'full', costLess: { forEach: 'lifeGainedThisTurn', times: 1 },
    activated: [{ cost: '', lifeCost: 5, oncePerTurn: true, activeIf: { yourTurn: true }, activeIfText: 'only during your turn', text: 'Pay 5 life: Put three +1/+1 counters on Licia. Activate only during your turn and only once each turn.', do: [{ addCounter: 3, to: 'self' }] }] },
  'Mathas, Fiend Seeker': { status: 'full',
    triggers: [{ on: 'yourEndStep', target: 'creature.notYou', text: 'At the beginning of your end step, put a bounty counter on target creature an opponent controls.', do: [{ addCounter: { kind: 'bounty', n: 1 } }] }],
    static: [{ grantTriggers: [{ on: 'dies', text: 'When this creature dies, each opponent draws a card and gains 2 life.', do: [{ draw: 1, to: 'eachOpponent' }, { gainLife: 2, to: 'eachOpponent' }] }], filter: 'creature.counter-bounty' }] },
  'Patron of the Vein': { status: 'full', triggers: [
    { on: 'etb', target: 'creature.notYou', text: 'When this creature enters, destroy target creature an opponent controls.', do: [{ destroy: true }] },
    { on: 'dies', who: 'creature.notYou', text: 'Whenever a creature an opponent controls dies, exile it and put a +1/+1 counter on each Vampire you control.', do: [{ patronVein: true }] }] },
  'Crimson Honor Guard': { status: 'full', triggers: [{ on: 'eachEndStep', text: "At the beginning of each player's end step, this creature deals 4 damage to that player unless they control a commander.", do: [{ honorGuard: 4 }] }] },
  'Anowon, the Ruin Sage': { status: 'full', triggers: [{ on: 'yourUpkeep', text: 'At the beginning of your upkeep, each player sacrifices a non-Vampire creature of their choice.', do: [{ sacrificeEach: { filter: 'creature.nonVampire', n: 1, label: 'non-Vampire creature' }, to: 'eachPlayer' }] }] },
  'Drana, Kalastria Bloodchief': { status: 'full', activated: [{ cost: '{X}{B}{B}', target: 'creature', text: '{X}{B}{B}: Target creature gets -0/-X until end of turn and Drana gets +X/+0 until end of turn.', do: [{ drana: true }] }] },
  'Vein Drinker': { status: 'full', activated: [{ cost: '{R}, {T}', target: 'creature', text: '{R}, {T}: This creature deals damage equal to its power to target creature. That creature deals damage equal to its power to this creature.', do: [{ fight: 'self' }] }] },
  'Bloodhusk Ritualist': { status: 'full', triggers: [{ on: 'etb', target: 'opponent', text: 'When this creature enters, target opponent discards a card for each time it was kicked.', do: [{ discard: { forEach: 'kicked', times: 1 }, to: 'target' }] }] },
  'Blade of the Bloodchief': { status: 'full', triggers: [{ on: 'dies', who: 'creature', text: 'Whenever a creature dies, put a +1/+1 counter on equipped creature. If equipped creature is a Vampire, put two +1/+1 counters on it instead.', do: [{ addCounter: 1, to: 'attached', onlyIf: { ability: { not: { ability: { equippedIs: 'Vampire' } } } } }, { addCounter: 2, to: 'attached', onlyIf: { ability: { equippedIs: 'Vampire' } } }] }] },
  'Kindred Boon': { status: 'full', chooseType: true,
    activated: [{ cost: '{1}{W}', target: 'creature.you.chosenType', text: '{1}{W}: Put a divinity counter on target creature you control of the chosen type.', do: [{ addCounter: { kind: 'divinity', n: 1 } }] }],
    static: [{ grant: ['indestructible'], filter: 'creature.you.counter-divinity' }] },
  // Arcane Wizardry (round 50)
  'Magus of the Abyss': { status: 'full', triggers: [{ on: 'eachUpkeep', text: "At the beginning of each player's upkeep, destroy target nonartifact creature that player controls of their choice. It can't be regenerated.", do: [{ magusAbyss: true }] }] },
  'Memory Plunder': { status: 'full', spell: [{ target: 'card.opponentsGraveyard.instantOrSorcery', do: [{ castFromHandFree: { fromTarget: true } }] }] },
  'Puppeteer Clique': { status: 'full', triggers: [{ on: 'etb', target: 'card.creature.opponentsGraveyard', text: "When this creature enters, put target creature card from an opponent's graveyard onto the battlefield under your control. It gains haste. At the beginning of your next end step, exile it.", do: [{ reanimateUntilEnd: { haste: true, atEnd: 'exile', yourEnd: true } }] }] },
  'Marchesa, the Black Rose': { status: 'full', static: [{ grant: 'dethrone', filter: 'creature.you.other' }], triggers: [{ on: 'dies', who: 'creature.you.counter-+1/+1', orSelf: 'fits', text: 'Whenever a creature you control with a +1/+1 counter on it dies, return that card to the battlefield under your control at the beginning of the next end step.', do: [{ returnDiedAtEnd: true }] }] },
  // Power Hungry (round 51)
  Fecundity: { status: 'full', triggers: [{ on: 'dies', who: 'creature', text: "Whenever a creature dies, that creature's controller may draw a card.", do: [{ eventControllerMayDraw: 1 }] }] },
  'Brooding Saurian': { status: 'full', triggers: [{ on: 'eachEndStep', text: 'At the beginning of each end step, each player gains control of all nontoken permanents they own.', do: [{ ownersTakeBack: true }] }] },
  'Deepfire Elemental': { status: 'full', activated: [{ cost: '{X}{X}{1}', target: 'artifact|creature', text: '{X}{X}{1}: Destroy target artifact or creature with mana value X.', do: [{ destroyMvX: true }] }] },
  'Sudden Demise': { status: 'full', spell: [{ do: [{ colorSweep: true }] }] },
  'Mass Mutiny': { status: 'full', spell: [{ target: 'creature.notYou', upTo: 3, onePerController: true, do: [{ gainControl: 'eot' }, { tap: false }, { grantKeyword: 'haste', to: 'target' }] }] },
  // Swell the Host (round 52)
  Skullwinder: { status: 'full', triggers: [{ on: 'etb', target: 'card.yourGraveyard', text: 'When this creature enters, return target card from your graveyard to your hand, then choose an opponent. That player returns a card from their graveyard to their hand.', do: [{ skullwinder: true }] }] },
  'Biomantic Mastery': { status: 'full', spell: [{ target: 'player', target2: 'player', do: [{ drawForTheirCreatures: true }] }] },
  // Squirreled Away (round 53)
  'Skyfisher Spider': { status: 'full', triggers: [
    { on: 'etb', target: 'permanent.nonland', text: 'When this creature enters, you may sacrifice another creature. When you do, destroy target nonland permanent.', do: [{ sacrificeEach: { filter: 'creature.other', n: 1, label: 'creature' }, to: 'you', mark: 'paid' }, { destroy: true, ifMarked: 'paid' }] },
    { on: 'dies', may: true, text: 'When this creature dies, you may gain 1 life for each creature card in your graveyard. If you do, exile this card from your graveyard.', do: [{ gainLife: { forEach: 'card.yourGraveyard.Creature', times: 1 } }, { exileEventCard: true }] }] },
  "Windgrace's Judgment": { status: 'full', spell: [{ target: 'permanent.notYou.nonland', upTo: 3, onePerController: true, do: [{ destroy: true }] }] },
  'Swarmyard Massacre': { status: 'full', spell: [{ do: [{ createToken: { n: 2, name: 'Squirrel', pt: [1, 1], colors: ['G'], types: 'Token Creature — Squirrel', keywords: [], text: '' } }, { vermin: ['Insect', 'Rat', 'Spider', 'Squirrel'] }] }] },
  'Cache Grab': { status: 'full', spell: [{ do: [{ cacheGrab: 4 }] }] },
  // Buckle Up
  'Ironsoul Enforcer': { status: 'full', triggers: [{ on: 'creatureYouControlAttacks', target: 'card.artifact.yourGraveyard', if: [{ attackedAlone: true }, { ability: { attackerSelfOrCommander: true } }], text: 'Whenever this creature or a commander you control attacks alone, return target artifact card from your graveyard to the battlefield.', do: [{ reanimate: true }] }] },
  // Phantom Premonition (round 54)
  'Stoic Farmer': { status: 'full', triggers: [{ on: 'etb', text: 'When this creature enters, search your library for a basic Plains card and reveal it. If an opponent controls more lands than you, put it onto the battlefield tapped. Otherwise, put it into your hand. Then shuffle.', do: [{ search: { type: 'Basic Plains', to: 'hand' }, onlyIf: { ability: { not: { ability: { opponentMoreLands: true } } } } }, { search: { type: 'Basic Plains', to: 'battlefield', tapped: true }, onlyIf: { ability: { opponentMoreLands: true } } }] }] }, // the hand first: putting the Plains onto the battlefield can change the count
  // Death Toll
  'Noxious Gearhulk': { status: 'full', triggers: [{ on: 'etb', target: 'creature.other', may: true, text: 'When this creature enters, you may destroy another target creature. If a creature is destroyed this way, you gain life equal to its toughness.', do: [{ destroyGainToughness: true }] }] },
  'Deadbridge Chant': { status: 'full', triggers: [
    { on: 'etb', text: 'When this enchantment enters, mill ten cards.', do: [{ mill: 10, to: 'you' }] },
    { on: 'yourUpkeep', text: "At the beginning of your upkeep, choose a card at random in your graveyard. If it's a creature card, put it onto the battlefield. Otherwise, put it into your hand.", do: [{ randomFromYard: true }] }] },
  // Sliver Swarm, Family Matters (round 55)
  'Synapse Sliver': { status: 'full', triggers: [{ on: 'combatDamagePlayer', who: 'creature.Sliver', orSelf: 'fits', text: 'Whenever a Sliver deals combat damage to a player, its controller may draw a card.', do: [{ eventControllerMayDraw: 1 }] }] },
  'Brood Sliver': { status: 'full', triggers: [{ on: 'combatDamagePlayer', who: 'creature.Sliver', orSelf: 'fits', text: 'Whenever a Sliver deals combat damage to a player, its controller may create a 1/1 colorless Sliver creature token.', do: [{ eventControllerMayToken: { name: 'Sliver', pt: [1, 1], colors: [], types: 'Token Creature — Sliver', keywords: [], text: '' } }] }] },
  'Hibernation Sliver': { status: 'full', static: [{ grantActivated: { cost: '', lifeCost: 2, text: "Pay 2 life: Return this permanent to its owner's hand.", do: [{ toHand: true, to: 'self' }] }, filter: 'permanent.Sliver' }] },
  'Spiteful Sliver': { status: 'full', static: [{ grantTriggers: [{ on: 'dealtDamage', target: 'player|planeswalker', text: 'Whenever this creature is dealt damage, it deals that much damage to target player or planeswalker.', do: [{ damage: { forEach: 'eventN', times: 1 } }] }], filter: 'creature.you.Sliver' }] },
  'Harsh Mercy': { status: 'full', spell: [{ do: [{ harshMercy: true }] }] },
  'Luminous Broodmoth': { status: 'full', triggers: [{ on: 'dies', who: 'creature.you.nonflying', text: "Whenever a creature you control without flying dies, return it to the battlefield under its owner's control with a flying counter on it.", do: [{ returnDiedWithCounter: 'flying' }] }] },
  'Storm of Souls': { status: 'full', spell: [{ do: [{ stormOfSouls: true }, { exileSpell: true }] }] },
  'Stolen by the Fae': { status: 'full', spell: [{ target: 'creature', do: [{ stolenByFae: true }] }] },
  // Veloci-Ramp-Tor
  'Deathgorge Scavenger': { status: 'full', triggers: [
    { on: 'etb', target: 'card', may: true, text: 'When this creature enters, you may exile target card from a graveyard. If a creature card is exiled this way, you gain 2 life. If a noncreature card is exiled this way, this creature gets +1/+1 until end of turn.', do: [{ deathgorge: true }] },
    { on: 'attacks', target: 'card', may: true, text: 'Whenever this creature attacks, you may exile target card from a graveyard. If a creature card is exiled this way, you gain 2 life. If a noncreature card is exiled this way, this creature gets +1/+1 until end of turn.', do: [{ deathgorge: true }] }] },
  'Marauding Raptor': { status: 'full', static: [{ costLess: 1, spells: 'Creature' }], triggers: [{ on: 'etb', who: 'creature.you.other', text: 'Whenever another creature you control enters, this creature deals 2 damage to it. If a Dinosaur is dealt damage this way, this creature gets +2/+0 until end of turn.', do: [{ raptorBite: 2 }] }] },
  // round 56: leftovers across the precons
  Murmuration: { status: 'full', static: [{ anthem: [1, 1], filter: 'creature.you.Bird' }, { grant: ['vigilance'], filter: 'creature.you.Bird' }], triggers: [{ on: 'yourEndStep', text: "At the beginning of your end step, for each spell you've cast this turn, create a 1/2 blue Bird creature token with flying named Storm Crow.", do: [{ createToken: { n: { forEach: 'spellsYouCastThisTurn', times: 1 }, name: 'Storm Crow', pt: [1, 2], colors: ['U'], types: 'Token Creature — Bird', keywords: ['flying'], text: 'Flying' } }] }] },
  'Spectral Steel': { status: 'full', aura: 'creature', static: [{ anthem: [2, 2], filter: 'creature.enchanted' }], activated: [{ cost: '{1}{W}, exile', from: 'graveyard', target: 'card.yourGraveyard.Aura/Equipment.other', text: '{1}{W}, Exile this card from your graveyard: Return another target Aura or Equipment card from your graveyard to your hand.', do: [{ toHand: true }] }] },
  'Protector of the Wastes': { status: 'full', activated: [{ cost: '{4}{W}', do: [{ monstrosity: 3 }], text: '{4}{W}: Monstrosity 3.' }], triggers: [
    { on: 'etb', target: 'artifact|enchantment', upTo: 2, onePerController: true, text: 'When this creature enters, exile up to two target artifacts and/or enchantments controlled by different players.', do: [{ exile: true }] },
    { on: 'monstrous', target: 'artifact|enchantment', upTo: 2, onePerController: true, text: 'When this creature becomes monstrous, exile up to two target artifacts and/or enchantments controlled by different players.', do: [{ exile: true }] }] },
  'Baldin, Century Herdmaster': { status: 'full', static: [{ assignToughness: { everyone: true, yourTurn: true } }], triggers: [{ on: 'attacks', target: 'creature', upTo: 99, text: 'Whenever Baldin attacks, up to one hundred target creatures each get +0/+X until end of turn, where X is the number of cards in your hand.', do: [{ pump: [0, { forEach: 'hand', times: 1 }] }] }] },
  'Demonic Covenant': { status: 'full', triggers: [
    { on: 'attacks', who: 'permanent.you.Demon', batch: true, orSelf: 'fits', text: 'Whenever one or more Demons you control attack a player, you draw a card and lose 1 life.', do: [{ draw: 1 }, { loseLife: 1, to: 'you' }] },
    { on: 'yourEndStep', text: 'At the beginning of your end step, create a 5/5 black Demon creature token with flying, then mill two cards. If two cards that share all their card types were milled this way, sacrifice this enchantment.', do: [{ covenantEnd: true }] }] },
  'Crawling Sensation': { status: 'full', triggers: [
    { on: 'yourUpkeep', may: true, text: 'At the beginning of your upkeep, you may mill two cards.', do: [{ mill: 2 }] },
    { on: 'cardToYourGraveyard', filter: 'card.land', batch: true, oncePerTurn: true, text: 'Whenever one or more land cards are put into your graveyard from anywhere for the first time each turn, create a 1/1 green Insect creature token.', do: [{ createToken: { name: 'Insect', pt: [1, 1], colors: ['G'], types: 'Token Creature — Insect', keywords: [], text: '' } }] }] },
  Foster: { status: 'full', triggers: [{ on: 'dies', who: 'creature.you', text: 'Whenever a creature you control dies, you may pay {1}. If you do, reveal cards from the top of your library until you reveal a creature card. Put that card into your hand and the rest into your graveyard.', do: [{ mayPay: '{1}', mark: 'paid' }, { revealCreatureRestToYard: true, ifMarked: 'paid' }] }] },
  // copies with changes (system 1)
  'Saw in Half': { status: 'full', spell: [{ target: 'creature', do: [{ sawInHalf: true }] }] },
  'Helm of the Host': { status: 'full', triggers: [{ on: 'yourCombat', text: "At the beginning of combat on your turn, create a token that's a copy of equipped creature, except the token isn't legendary. That token gains haste.", do: [{ copyToken: 1, to: 'attached', notLegendary: true, haste: true }] }] },
  'Echoing Assault': { status: 'full', static: [{ grant: ['menace'], filter: 'creature.you.token' }], triggers: [{ on: 'youAttack', target: 'creature.you.attacking.nontoken', text: "Whenever you attack a player, choose target nontoken creature that's attacking that player. Create a token that's a copy of that creature, except it's 1/1. The token enters tapped and attacking that player. Sacrifice it at the beginning of the next end step.", do: [{ copyToken: 1, to: 'target', pt: [1, 1], tappedAttacking: true, sacAtEnd: true }] }] },
  'Phantom Steed': { status: 'full', triggers: [
    { on: 'etb', target: 'creature.you.other', text: 'When this creature enters, exile another target creature you control until this creature leaves the battlefield.', do: [{ exile: 'untilSourceLeaves' }] },
    { on: 'attacks', text: "Whenever this creature attacks, create a tapped and attacking token that's a copy of the exiled card, except it's an Illusion in addition to its other types. Sacrifice that token at end of combat.", do: [{ steedCopy: true }] }] },
  'Sunfrill Imitator': { status: 'full', triggers: [{ on: 'attacks', target: 'creature.you.Dinosaur.other', may: true, keep: true, text: 'Whenever this creature attacks, you may have it become a copy of another target Dinosaur you control, except its name is Sunfrill Imitator and it has this ability.', do: [{ becomeCopyKeep: { name: 'Sunfrill Imitator' } }] }] },
  'Shadow Kin': { status: 'full', triggers: [{ on: 'yourUpkeep', keep: true, text: 'At the beginning of your upkeep, each player mills three cards. You may exile a creature card from among the cards milled this way. If you do, this creature becomes a copy of that card, except it has this ability.', do: [{ shadowKin: 3 }] }] },
  'Arcane Artisan': { status: 'full', activated: [{ cost: '{2}{U}, {T}', target: 'player', text: "{2}{U}, {T}: Target player draws a card, then exiles a card from their hand. If a creature card is exiled this way, that player creates a token that's a copy of that card.", do: [{ artisan: true }] }],
    triggers: [{ on: 'leaves', text: 'When this creature leaves the battlefield, exile all tokens created with it at the beginning of the next end step.', do: [{ exileMadeTokensAtEnd: true }] }] },
  // ---- batch 7 ----
  'Regal Behemoth': { status: 'full', static: [{ landManaExtra: 'any', whileMonarch: true }], triggers: [{ on: 'etb', text: 'When this creature enters, you become the monarch.', do: [{ monarch: true }] }] },
  'Regal Sliver': { status: 'full', static: [{ grantTriggers: [{ on: 'etb', text: "When this creature enters, Slivers you control get +1/+1 until end of turn if you're the monarch. Otherwise, you become the monarch.", do: [{ regalSliver: true }] }], filter: 'creature.you.Sliver' }] },
  'Vile Requiem': { status: 'full', triggers: [{ on: 'yourUpkeep', may: true, text: 'At the beginning of your upkeep, you may put a verse counter on this enchantment.', do: [{ addCounter: { n: 1, kind: 'verse' }, to: 'self' }] }],
    activated: [{ cost: '{1}{B}, sacrifice', target: 'creature.nonblack', upTo: { forEach: 'selfCounters:verse', times: 1 }, text: "{1}{B}, Sacrifice this enchantment: Destroy up to X target nonblack creatures, where X is the number of verse counters on this enchantment. They can't be regenerated.", do: [{ destroy: true, noRegen: true }] }] },
  'Night Soil': { status: 'full', activated: [{ cost: '{1}', exileGraveCost: { n: 2, filter: 'card.creature', anyGraveyard: true }, text: '{1}, Exile two creature cards from a single graveyard: Create a 1/1 green Saproling creature token.', do: [{ createToken: { name: 'Saproling', pt: [1, 1], colors: ['G'], types: 'Token Creature — Saproling', keywords: [], text: '' } }] }] },
  'Culling Ritual': { status: 'full', spell: [{ do: [{ cullingRitual: true }] }] },
  'Comet Storm': { status: 'full', spell: [{ target: 'any', upTo: 20, text: 'Choose any target, then choose another target for each time this spell was kicked. Comet Storm deals X damage to each of them.', do: [{ cometStorm: true }] }] },
  "Ezuri's Predation": { status: 'full', spell: [{ do: [{ ezuriPredation: true }] }] },
  'Angel of Serenity': { status: 'full', triggers: [
    { on: 'etb', target: 'creature.other or card.creature', upTo: 3, may: true, text: 'When this creature enters, you may exile up to three other target creatures from the battlefield and/or creature cards from graveyards.', do: [{ exile: true }] },
    { on: 'leaves', text: "When this creature leaves the battlefield, return the exiled cards to their owners' hands.", do: [{ returnExiledWith: 'hand' }] }] },
  'Cauldron Dance': { status: 'full', castDuring: ['beginCombat', 'attackers', 'blockers', 'damage', 'endCombat'], spell: [{ target: 'card.creature.yourGraveyard', do: [{ cauldronDance: true }] }] },
  // ---- batch 8 ----
  "Boss's Chauffeur": { status: 'full', entersWith: { '+1/+1': { forEach: 'creature.you.other', times: 1, plus: 1 } }, triggers: [
    { on: 'etb', who: 'creature.you.other', text: "Alliance — Whenever another creature you control enters, put a +1/+1 counter on this creature.", do: [{ addCounter: 1, to: 'self' }] },
    { on: 'dies', text: 'When this creature dies, create a 1/1 green and white Citizen creature token for each +1/+1 counter on it.', do: [{ createToken: { n: { forEach: 'selfCounters:+1/+1', times: 1 }, name: 'Citizen', pt: [1, 1], colors: ['G', 'W'], types: 'Token Creature — Citizen', keywords: [], text: '' } }] }] },
  'Jar of Eyeballs': { status: 'full', triggers: [{ on: 'dies', who: 'creature.you', text: 'Whenever a creature you control dies, put two eyeball counters on this artifact.', do: [{ addCounter: { n: 2, kind: 'eyeball' }, to: 'self' }] }],
    activated: [{ cost: '{3}, {T}', removeCounters: { n: 'all', kind: 'eyeball' }, text: '{3}, {T}, Remove all eyeball counters from this artifact: Look at the top X cards of your library, where X is the number of eyeball counters removed this way. Put one of them into your hand and the rest on the bottom of your library in any order.', do: [{ dig: { n: { forEach: 'countersRemoved', times: 1 }, kinds: [], to: 'hand', rest: 'bottom', order: 'any', must: 1 } }] }] },
  'Forgotten Ancient': { status: 'full', triggers: [
    { on: 'anyoneCastSpell', spell: 'spell', may: true, text: 'Whenever a player casts a spell, you may put a +1/+1 counter on this creature.', do: [{ addCounter: 1, to: 'self' }] },
    { on: 'yourUpkeep', if: { ability: { selfCountersAtLeast: { kind: '+1/+1', n: 1 } } }, text: 'At the beginning of your upkeep, you may move any number of +1/+1 counters from this creature onto other creatures.', do: [{ ancientMove: true }] }] },
  'Lazotep Sliver': { status: 'full', static: [{ grant: ['afflict 2'], filter: 'creature.you.Sliver' }], triggers: [
    { on: 'dies', who: 'permanent.you.nontoken.Sliver', text: 'Whenever a nontoken Sliver you control dies, amass Slivers 2.', do: [{ amass: { type: 'Sliver', n: 2 } }] }] },
  'Hordewing Skaab': { status: 'full', static: [{ grant: ['flying'], filter: 'creature.you.other.Zombie' }], triggers: [
    { on: 'yoursHitPlayer', filter: 'creature.Zombie', opponent: true, countPlayers: true, may: true, text: 'Whenever one or more Zombies you control deal combat damage to one or more of your opponents, you may draw cards equal to the number of opponents dealt damage this way. If you do, discard that many cards.', do: [{ draw: { forEach: 'eventN', times: 1 } }, { discard: { forEach: 'eventN', times: 1 } }] }] },
  'Weathered Sentinels': { status: 'full', defenderVs: 'attackedYou', triggers: [{ on: 'attacks', text: 'Whenever this creature attacks, it gets +3/+3 and gains indestructible until end of turn.', do: [{ pump: [3, 3], to: 'self' }, { grantKeyword: 'indestructible', to: 'self' }] }] },
  'Day of the Dragons': { status: 'full', triggers: [
    { on: 'etb', text: 'When this enchantment enters, exile all creatures you control. Then create that many 5/5 red Dragon creature tokens with flying.', do: [{ dragonsDay: true }] },
    { on: 'leaves', text: 'When this enchantment leaves the battlefield, sacrifice all Dragons you control. Then return the exiled cards to the battlefield under your control.', do: [{ sacrificeAll: { filter: 'creature.you.Dragon' } }, { returnExiledWith: 'you' }] }] },
  'Synthetic Destiny': { status: 'full', spell: [{ do: [{ syntheticDestiny: true }] }] },
  // ---- batch 9 ----
  'Skyclave Apparition': { status: 'full', triggers: [
    { on: 'etb', target: 'permanent.notYou.nonLand.nontoken.mvLe4', upTo: 1, text: "When this creature enters, exile up to one target nonland, nontoken permanent you don't control with mana value 4 or less.", do: [{ exile: true }] },
    { on: 'leaves', text: "When this creature leaves the battlefield, the exiled card's owner creates an X/X blue Illusion creature token, where X is the mana value of the exiled card.", do: [{ skyclaveIllusions: true }] }] },
  'Plague Boiler': { status: 'full', triggers: [{ on: 'yourUpkeep', text: 'At the beginning of your upkeep, put a plague counter on this artifact.', do: [{ plague: 1 }] }],
    activated: [{ cost: '{1}{B}{G}', text: '{1}{B}{G}: Put a plague counter on this artifact or remove a plague counter from it. (With three or more, sacrifice it and destroy all nonland permanents.)', do: [{ plague: 'choose' }] }] },
  'Skeletal Scrying': { status: 'full', additional: { xYard: true }, spell: [{ do: [{ draw: { forEach: 'X', times: 1 } }, { loseLife: { forEach: 'X', times: 1 } }] }] },
  'Empty the Laboratory': { status: 'full', spell: [{ do: [{ emptyLab: true }] }] },
  'Replicating Ring': { status: 'full', triggers: [{ on: 'yourUpkeep', text: 'At the beginning of your upkeep, put a night counter on this artifact. Then if it has eight or more night counters on it, remove all of them and create eight colorless snow artifact tokens named Replicated Ring with "{T}: Add one mana of any color."', do: [{ ringNight: true }] }] },
  'Old Stickfingers': { status: 'full', cdaPt: { count: 'card.yourGraveyard.Creature' }, triggers: [{ on: 'castSelf', text: 'When you cast this spell, reveal cards from the top of your library until you reveal X creature cards. Put all creature cards revealed this way into your graveyard, then put the rest on the bottom of your library in a random order.', do: [{ stickfingers: true }] }] },
  'Wrathful Raptors': { status: 'full', triggers: [{ on: 'dealtDamage', who: 'creature.you.Dinosaur', target: 'any.nonDinosaur', text: "Whenever a Dinosaur you control is dealt damage, it deals that much damage to any target that isn't a Dinosaur.", do: [{ raptorStrike: true }] }] },
  'Loamcrafter Faun': { status: 'full', triggers: [{ on: 'etb', text: 'When this creature enters, you may discard one or more land cards. When you do, return up to that many target nonland permanent cards from your graveyard to your hand.', do: [{ loamFaun: true }] }] },
  'Destiny Spinner': { status: 'full', static: [{ uncounterableSpells: { types: ['Creature', 'Enchantment'] } }],
    activated: [{ cost: '{3}{G}', target: 'land.you', text: "{3}{G}: Target land you control becomes an X/X Elemental creature with trample and haste until end of turn, where X is the number of enchantments you control. It's still a land.", do: [{ animate: { pt: [{ forEach: 'enchantment.you', times: 1 }, { forEach: 'enchantment.you', times: 1 }], types: ['Elemental'], keywords: ['trample', 'haste'] }, to: 'target' }] }] },
  'Cemetery Tampering': { status: 'full', triggers: [
    { on: 'etb', text: 'Hideaway 5: look at the top 5 cards of your library, exile one face down, then put the rest on the bottom in a random order.', do: [{ dig: { n: 5, to: 'hideaway', rest: 'bottom' } }] },
    { on: 'yourUpkeep', text: 'At the beginning of your upkeep, you may mill three cards. Then if there are twenty or more cards in your graveyard, you may play the exiled card without paying its mana cost.', do: [{ cemeteryTamper: true }] }] },
  // ---- batch 10 ----
  'Dinosaur Egg': { status: 'full', triggers: [{ on: 'dies', may: true, text: 'When this creature dies, you may discover X, where X is its toughness.', do: [{ discover: { forEach: 'eventToughness', times: 1 } }] }] },
  'Quartzwood Crasher': { status: 'full', triggers: [{ on: 'yoursHitPlayer', filter: 'creature.trample', text: 'Whenever one or more creatures you control with trample deal combat damage to a player, create an X/X green Dinosaur Beast creature token with trample, where X is the amount of damage those creatures dealt to that player.', do: [{ createToken: { name: 'Dinosaur Beast', pt: [{ forEach: 'eventN', times: 1 }, { forEach: 'eventN', times: 1 }], colors: ['G'], types: 'Token Creature — Dinosaur Beast', keywords: ['trample'], text: 'Trample' } }] }] },
  'Runic Armasaur': { status: 'full', triggers: [{ on: 'opponentActivates', of: 'creature or land', may: true, text: "Whenever an opponent activates an ability of a creature or land that isn't a mana ability, you may draw a card.", do: [{ draw: 1 }] }] },
  'Reincarnation': { status: 'full', spell: [{ target: 'creature', text: "Choose target creature. When that creature dies this turn, return a creature card from its owner's graveyard to the battlefield under the control of that creature's owner.", do: [{ watchDies: { which: 0, text: "Reincarnation: that creature died, so a creature card returns from its owner's graveyard under its owner's control.", do: [{ reincarnate: true }] } }] }] },
  'Insatiable Frugivore': { status: 'full', triggers: [{ on: 'etb', text: 'When this creature enters, create a Food token, then you may exile three cards from your graveyard. If you do, repeat this process.', do: [{ frugivore: true }] }],
    activated: [{ cost: '{3}{B}', sacrificeXCost: 'permanent.you.Food', text: '{3}{B}, Sacrifice X Foods: Creatures you control get +X/+0 and gain menace until end of turn.', do: [{ pump: [{ forEach: 'X', times: 1 }, 0], to: 'all:creature.you' }, { grantKeyword: 'menace', to: 'all:creature.you' }] }] },
  // ---- batch 11 ----
  'Rootcast Apprenticeship': { status: 'full', choose: 3, repeatModes: true, modes: [
    { target: 'creature', text: 'Put two +1/+1 counters on target creature', do: [{ addCounter: 2, to: 'target' }] },
    { target: 'permanent.you.token', text: "Create a token that's a copy of target token you control", do: [{ copyToken: 1, to: 'target' }] },
    { target: 'player', text: 'Target player creates a 1/1 green Squirrel creature token', do: [{ createToken: { name: 'Squirrel', pt: [1, 1], colors: ['G'], types: 'Token Creature — Squirrel', keywords: [], text: '' }, to: 'target' }] },
    { target: 'opponent', text: 'Target opponent sacrifices a nontoken artifact of their choice', do: [{ sacrificeEach: { filter: 'artifact.nontoken', n: 1, label: 'nontoken artifact' }, to: 'target' }] }] },
  'Wall of Roots': { status: 'full', activated: [{ cost: '', counterCost: '-0/-1', oncePerTurn: true, text: 'Put a -0/-1 counter on this creature: Add {G}. Activate only once each turn.', do: [{ addMana: '{G}' }] }] },
  'Careful Cultivation': { status: 'full', aura: 'artifact|creature', static: [{ anthem: [1, 3], filter: 'creature.enchanted' }, { grant: ['reach'], filter: 'creature.enchanted' }, { grantMana: 'GG', filter: 'creature.enchanted' }],
    activated: [{ cost: '{1}{G}, discard', from: 'hand', text: 'Channel — {1}{G}, Discard this card: Create a 1/1 green Human Monk creature token with "{T}: Add {G}."', do: [{ createToken: { name: 'Human Monk', pt: [1, 1], colors: ['G'], types: 'Token Creature — Human Monk', keywords: [], text: '{T}: Add {G}.' } }] }] },
  'Portal Mage': { status: 'full', triggers: [{ on: 'etb', if: { ability: { step: 'attackers' } }, target: 'creature.attacking', may: true, text: 'When this creature enters during the declare attackers step, you may reselect which player or permanent target attacking creature is attacking.', do: [{ portalMage: true }] }] },
  'Surtland Elementalist': { status: 'full', additional: { reveal: { type: 'Giant', label: 'a Giant card', orMana: '{2}' } }, triggers: [{ on: 'attacks', may: true, text: 'Whenever this creature attacks, you may cast an instant or sorcery spell from your hand without paying its mana cost.', do: [{ castFromHandFree: { mvLe: 99, kinds: ['Instant', 'Sorcery'] } }] }] },
  'Katsumasa, the Animator': { status: 'full', triggers: [{ on: 'yourUpkeep', target: 'artifact.noncreature', upTo: 3, text: 'At the beginning of your upkeep, put a +1/+1 counter on each of up to three target noncreature artifacts.', do: [{ addCounter: 1 }] }],
    activated: [{ cost: '{2}{U}', target: 'artifact.you.noncreature', text: "{2}{U}: Until end of turn, target noncreature artifact you control becomes an artifact creature and gains flying. If it's not a Vehicle, it has base power and toughness 1/1 until end of turn.", do: [{ katsumasa: true }] }] },
  'Rendmaw, Creaking Nest': { status: 'full', triggers: [
    { on: 'etb', text: 'When Rendmaw enters, each player creates a tapped 2/2 black Bird creature token with flying. The tokens are goaded for the rest of the game.', do: [{ rendmawBirds: true }] },
    { on: 'youPlayTwoTypes', text: 'Whenever you play a card with two or more card types, each player creates a tapped 2/2 black Bird creature token with flying. The tokens are goaded for the rest of the game.', do: [{ rendmawBirds: true }] }] },
  'Pollywog Prodigy': { status: 'full', triggers: [{ on: 'opponentCastSpell', spell: 'spell.nonCreature', if: { ability: { eventSpellMvBelowPower: true } }, text: "Whenever an opponent casts a noncreature spell with mana value less than this creature's power, draw a card.", do: [{ draw: 1 }] }] },
  'Rapid Augmenter': { status: 'full', triggers: [
    { on: 'etb', who: 'creature.you.other.basePowerOne', text: 'Whenever another creature you control with base power 1 enters, it gains haste until end of turn.', do: [{ grantKeyword: 'haste', to: 'eventObject' }] },
    { on: 'etb', who: 'creature.you.other', if: { ability: { eventNotCast: true } }, text: "Whenever another creature you control enters, if it wasn't cast, put a +1/+1 counter on this creature and this creature can't be blocked this turn.", do: [{ addCounter: 1, to: 'self' }, { grantKeyword: 'unblockable', to: 'self' }] }] },
  'Mobilizer Mech': { status: 'full', triggers: [{ on: 'becomesCrewed', target: 'permanent.you.other.Vehicle', upTo: 1, text: 'Whenever this Vehicle becomes crewed, up to one other target Vehicle you control becomes an artifact creature until end of turn.', do: [{ becomeCreature: 'target' }] }] },
  'Arthur, Marigold Knight': { status: 'full', triggers: [{ on: 'attacks', if: { ability: { otherAttackers: true } }, text: 'Whenever Arthur and at least one other creature attack, look at the top six cards of your library. You may put a creature card from among them onto the battlefield tapped and attacking. Put the rest on the bottom of your library in a random order. Return that creature to its owner\'s hand at end of combat.', do: [{ arthurDig: true }] }] },
  // ---- casting from other zones, and flash (system 6) ----
  'Emry, Lurker of the Loch': { status: 'full', triggers: [{ on: 'etb', text: 'When Emry enters, mill four cards.', do: [{ mill: 4 }] }],
    activated: [{ cost: '{T}', target: 'card.artifact.yourGraveyard', text: '{T}: Choose target artifact card in your graveyard. You may cast that card this turn.', do: [{ castFromYard: true }] }] },
  'Havengul Lich': { status: 'full', activated: [{ cost: '{1}', target: 'card.creature', text: '{1}: You may cast target creature card in a graveyard this turn. When you cast it this turn, this creature gains all activated abilities of that card until end of turn.', do: [{ lichCast: true }] }] },
  'Extract Brain': { status: 'full', spell: [{ target: 'opponent', text: 'Target opponent chooses X cards from their hand. Look at those cards. You may cast a spell from among them without paying its mana cost.', do: [{ extractBrain: true }] }] },
  'Magus of the Mind': { status: 'full', activated: [{ cost: '{U}, {T}, Sacrifice this creature', text: '{U}, {T}, Sacrifice this creature: Shuffle your library, then exile the top X cards, where X is one plus the number of spells cast this turn. Until end of turn, you may play lands and cast spells from among cards exiled this way without paying their mana costs.', do: [{ magusMind: true }] }] },
  'Quick Sliver': { status: 'full', static: [{ flashFor: 'Sliver', flashAnyPlayer: true }] },
  'Ride the Avalanche': { status: 'full', spell: [{ do: [{ flashNextType: 'any' }, { emblemThisTurn: { text: 'When you next cast a spell this turn, put X +1/+1 counters on up to one target creature, where X is the mana value of that spell.', triggers: [{ on: 'youCastSpell', oncePerTurn: true, target: 'creature', upTo: 1, text: 'Put X +1/+1 counters on up to one target creature, where X is the mana value of that spell.', do: [{ addCounter: { n: { forEach: 'eventMv', times: 1 } }, to: 'target' }], spell: ['spell'] }] } }] }] },
  'Timely Ward': { status: 'full', aura: 'creature', flashIfTargetsCommander: true, static: [{ grant: ['indestructible'], filter: 'creature.enchanted' }] },
  "Fortune Teller's Talent": { status: 'full', static: [
    { seeTop: true },
    { castFromTop: {}, if: [{ level: 2 }, { ability: { castAtLeast: 1 } }] },
    { playLandsFrom: 'libraryTop', if: [{ level: 2 }, { ability: { castAtLeast: 1 } }] },
    { costLess: 2, notFromHand: true, if: { level: 3 } }],
    activated: [
      { cost: '{3}{U}', speed: 'sorcery', activeIf: { levelIs: 1 }, activeIfText: 'it is already level 2 or higher', text: '{3}{U}: Level 2', do: [{ levelUp: 2 }] },
      { cost: '{2}{U}', speed: 'sorcery', activeIf: { levelIs: 2 }, activeIfText: 'it needs to be level 2', text: '{2}{U}: Level 3', do: [{ levelUp: 3 }] }] },
  // ---- Auras and Equipment (system 5) ----
  'Daybreak Coronet': { status: 'full', aura: 'creature.isEnchantedOther', static: [{ anthem: [3, 3], filter: 'creature.enchanted' }, { grant: ['first strike', 'vigilance', 'lifelink'], filter: 'creature.enchanted' }] },
  'Noble Quarry': { status: 'full', lure: true, lureEnchanted: true, static: [{ anthem: [1, 1], filter: 'creature.enchanted' }] },
  'Eidolon of Countless Battles': { status: 'full', static: [
    { anthem: [{ forEach: 'creature.you', times: 1 }, { forEach: 'creature.you', times: 1 }], filter: 'creature.self or creature.enchanted' },
    { anthem: [{ forEach: 'permanent.you.Aura', times: 1 }, { forEach: 'permanent.you.Aura', times: 1 }], filter: 'creature.self or creature.enchanted' }] },
  'Siona, Captain of the Pyleas': { status: 'full', triggers: [
    { on: 'etb', text: 'When Siona enters, look at the top seven cards of your library. You may reveal an Aura card from among them and put it into your hand. Put the rest on the bottom of your library in a random order.', do: [{ dig: { n: 7, kinds: [['Aura']], to: 'hand', rest: 'bottom' } }] },
    { on: 'auraAttachedYours', text: 'Whenever an Aura you control becomes attached to a creature you control, create a 1/1 white Human Soldier creature token.', do: [{ createToken: { name: 'Human Soldier', pt: [1, 1], colors: ['W'], types: 'Token Creature — Human Soldier', keywords: [], text: '' } }] }] },
  'Sword of the Squeak': { status: 'full', static: [{ anthem: [{ forEach: 'creature.you.basePtOne', times: 1 }, { forEach: 'creature.you.basePtOne', times: 1 }], filter: 'creature.equipped' }],
    triggers: [{ on: 'etb', who: 'creature.you.Hamster/Mouse/Rat/Squirrel', may: true, text: 'Whenever a Hamster, Mouse, Rat, or Squirrel you control enters, you may attach this Equipment to that creature.', do: [{ attachToEvent: true }] }] },
  'Knickknack Ouphe': { status: 'full', entersWith: { '+1/+1': 'X' }, triggers: [{ on: 'etb', text: 'When this creature enters, reveal the top X cards of your library. You may put any number of Aura cards with mana value X or less from among them onto the battlefield. Then put all cards revealed this way that weren\'t put onto the battlefield on the bottom of your library in a random order.', do: [{ ouphe: true }] }] },
  'Armed and Armored': { status: 'full', spell: [{ do: [{ armedAndArmored: 'Dwarf' }] }] },
  'Dance of the Manse': { status: 'full', spell: [{ target: 'card.yourGraveyard.artifact or card.yourGraveyard.enchantment.nonAura', upTo: 'X', text: 'Return up to X target artifact and/or non-Aura enchantment cards each with mana value X or less from your graveyard to the battlefield. If X is 6 or more, those permanents are 4/4 creatures in addition to their other types.', do: [{ danceManse: true }] }] },
  // ---- replacement effects (system 4, replacements.js) ----
  'Chatterfang, Squirrel General': { status: 'full', extraSquirrels: true, activated: [{ cost: '{B}', sacrificeXCost: 'creature.you.Squirrel', target: 'creature', text: '{B}, Sacrifice X Squirrels: Target creature gets +X/-X until end of turn.', do: [{ pump: [{ forEach: 'X', times: 1 }, { forEach: 'X', times: -1 }] }] }] },
  'Temple Altisaur': { status: 'full', altisaur: true },
  'Umbra Mystic': { status: 'full', aurasUmbra: true },
  'Undead Alchemist': { status: 'full', zombiesMill: true, triggers: [{ on: 'cardMilledOpponent', filter: 'card.creature', text: "Whenever a creature card is put into an opponent's graveyard from their library, exile that card and create a 2/2 black Zombie creature token.", do: [{ exileMilledZombie: true }] }] },
  'Shield Broker': { status: 'full', triggers: [{ on: 'etb', target: 'creature.notYou.notCommander', text: "When this creature enters, put a shield counter on target noncommander creature you don't control. You gain control of that creature for as long as it has a shield counter on it.", do: [{ shieldSteal: true }] }] },
  'Cosmic Intervention': { status: 'full', spell: [{ do: [{ cosmicIntervention: true }] }] },
  'Tear Asunder': { status: 'full', spell: [{ target: 'artifact|enchantment', kickedTarget: 'permanent.nonland', text: 'Exile target artifact or enchantment. If this spell was kicked, exile target nonland permanent instead.', do: [{ exile: true }] }] },
  'Rod of Absorption': { status: 'full', triggers: [{ on: 'anyoneCastSpell', spell: ['spell.Instant', 'spell.Sorcery'], text: 'Whenever a player casts an instant or sorcery spell, exile it instead of putting it into a graveyard as it resolves.', do: [{ rodMark: true }] }],
    activated: [{ cost: '{X}, {T}, Sacrifice this artifact', text: '{X}, {T}, Sacrifice this artifact: You may cast any number of spells from among cards exiled with this artifact with total mana value X or less without paying their mana costs.', do: [{ rodCast: true }] }] },
  'Will of the Abzan': { status: 'full', commanderBoth: true, modes: [
    { target: 'opponent', upTo: 3, text: 'Any number of target opponents each sacrifice a creature with the greatest power among creatures that player controls and lose 3 life', do: [{ sacrificeEach: { filter: 'creature.greatestPower', label: 'creature' }, to: 'target' }, { loseLife: 3, to: 'target' }] },
    { target: 'card.creature.yourGraveyard', text: 'Return target creature card from your graveyard to the battlefield', do: [{ reanimate: true }] }] },
  // ---- creature types (system 3) ----
  'Maskwood Nexus': { status: 'full', everyCreatureType: true, activated: [{ cost: '{3}, {T}', text: '{3}, {T}: Create a 2/2 blue Shapeshifter creature token with changeling.', do: [{ createToken: { name: 'Shapeshifter', pt: [2, 2], colors: ['U'], types: 'Token Creature — Shapeshifter', keywords: ['changeling'], text: 'Changeling' } }] }] },
  'Rukarumel, Biologist': { status: 'full', chooseType: true, static: [{ addSubtype: 'chosen', filter: 'creature.you.Sliver or creature.you.nontoken' }], activated: [{ cost: '{3}, {T}', text: '{3}, {T}: Create a 1/1 colorless Sliver creature token.', do: [{ createToken: { name: 'Sliver', pt: [1, 1], colors: [], types: 'Token Creature — Sliver', keywords: [], text: '' } }] }] },
  'Icon of Ancestry': { status: 'full', chooseType: true, static: [{ anthem: [1, 1], filter: 'creature.you.chosenType' }], activated: [{ cost: '{3}, {T}', text: '{3}, {T}: Look at the top three cards of your library. You may reveal a creature card of the chosen type from among them and put it into your hand. Put the rest on the bottom of your library in a random order.', do: [{ dig: { n: 3, kinds: [['chosenType']], to: 'hand', rest: 'bottom' } }] }] },
  'For the Ancestors': { status: 'full', spell: [{ do: [{ chooseType: true }, { dig: { n: 6, kinds: [['chosenType']], max: 6, to: 'hand', rest: 'bottom' } }] }] },
  "Progenitor's Icon": { status: 'full', chooseType: true, activated: [{ cost: '{T}', text: '{T}: The next spell of the chosen type you cast this turn can be cast as though it had flash.', do: [{ flashNextType: true }] }] },
  'From the Rubble': { status: 'full', chooseType: true, triggers: [{ on: 'yourEndStep', target: 'card.creature.yourGraveyard.chosenType', text: 'At the beginning of your end step, return target creature card of the chosen type from your graveyard to the battlefield with a finality counter on it.', do: [{ reanimate: { finality: true } }] }] },
  'Titan of Littjara': { status: 'full', chooseType: true, isChosenType: true, triggers: [
    { on: 'etb', may: true, text: 'Whenever this creature enters or attacks, you may draw a card for each other creature you control that shares a creature type with it. If you do, discard a card.', do: [{ draw: { forEach: 'creature.you.other.sharesTypeWithSource', times: 1 } }, { discard: 1 }] },
    { on: 'attacks', may: true, text: 'Whenever this creature enters or attacks, you may draw a card for each other creature you control that shares a creature type with it. If you do, discard a card.', do: [{ draw: { forEach: 'creature.you.other.sharesTypeWithSource', times: 1 } }, { discard: 1 }] }] },
  "Descendants' Path": { status: 'full', triggers: [{ on: 'yourUpkeep', text: "At the beginning of your upkeep, reveal the top card of your library. If it's a creature card that shares a creature type with a creature you control, you may cast it without paying its mana cost. If you don't cast it, put it on the bottom of your library.", do: [{ pathReveal: true }] }] },
  "Descendants' Fury": { status: 'full', triggers: [{ on: 'combatDamagePlayer', who: 'creature.you', batch: true, orSelf: 'fits', text: 'Whenever one or more creatures you control deal combat damage to a player, you may sacrifice one of them. If you do, reveal cards from the top of your library until you reveal a creature card that shares a creature type with the sacrificed creature. Put that card onto the battlefield and the rest on the bottom of your library in a random order.', do: [{ furyDig: true }] }] },
  // ---- cards exiled with a permanent (system 2, borrowed.js) ----
  'Dark Impostor': { status: 'full', borrowActivated: { filter: 'exiled.creature' }, activated: [{ cost: '{4}{B}{B}', target: 'creature', text: '{4}{B}{B}: Exile target creature and put a +1/+1 counter on Dark Impostor.', do: [{ exile: true }, { addCounter: 1, to: 'self' }] }] },
  "Hazel's Brewmaster": { status: 'full', grantBorrowed: { filter: 'permanent.you.Food', from: 'exiled', only: 'exiled.creature' }, triggers: [
    { on: 'etb', target: 'card', upTo: 1, text: "Whenever Hazel's Brewmaster enters or attacks, exile up to one target card from a graveyard and create a Food token.", do: [{ exile: true }, { createToken: { kind: 'Food' } }] },
    { on: 'attacks', target: 'card', upTo: 1, text: "Whenever Hazel's Brewmaster enters or attacks, exile up to one target card from a graveyard and create a Food token.", do: [{ exile: true }, { createToken: { kind: 'Food' } }] }] },
  'Koh, the Face Stealer': { status: 'full', borrowActivated: { chosen: true, triggers: true }, activated: [{ cost: '', lifeCost: 1, text: 'Pay 1 life: Choose a creature card exiled with Koh.', do: [{ borrowChoose: 'exiled.creature' }] }], triggers: [
    { on: 'etb', target: 'creature.other', upTo: 1, text: 'When Koh enters, exile up to one other target creature.', do: [{ exile: true }] },
    { on: 'dies', who: 'creature.nontoken.other', may: true, text: 'Whenever another nontoken creature dies, you may exile it.', do: [{ exileEventCard: true }] }] },
  'Mairsil, the Pretender': { status: 'full', borrowActivated: { cage: true, onceEach: true }, triggers: [{ on: 'etb', text: 'When Mairsil enters, you may exile an artifact or creature card from your hand or graveyard and put a cage counter on it.', do: [{ cageCard: ['Artifact', 'Creature'] }] }] },
  'Prowling Geistcatcher': { status: 'full', triggers: [
    { on: 'youSacrifice', filter: 'creature.other', text: 'Whenever you sacrifice another creature, exile it. If that creature was a token, put a +1/+1 counter on this creature.', do: [{ geistcatch: true }] },
    { on: 'leaves', text: 'When this creature leaves the battlefield, return each card exiled with it to the battlefield under your control.', do: [{ returnExiledWith: 'you' }] }] },
  'Bronzebeak Foragers': { status: 'full', triggers: [{ on: 'etb', target: 'permanent.nonland.notYou', upTo: 3, onePerController: true, text: 'When this creature enters, for each opponent, exile up to one target nonland permanent that player controls until this creature leaves the battlefield.', do: [{ exile: 'untilSourceLeaves' }] }],
    activated: [{ cost: '{X}{W}', text: '{X}{W}: Put target card with mana value X exiled with this creature into its owner\'s graveyard. You gain X life.', do: [{ purgeExiledX: true }] }] },
  "Colfenor's Urn": { status: 'full', triggers: [
    { on: 'dies', who: 'creature.you.tough4', orSelf: false, may: true, text: 'Whenever a creature with toughness 4 or greater is put into your graveyard from the battlefield, you may exile it.', do: [{ exileEventCard: true }] },
    { on: 'eachEndStep', if: { ability: { exiledWithAtLeast: 3 } }, text: 'At the beginning of the end step, if three or more cards have been exiled with this artifact, sacrifice it. If you do, return those cards to the battlefield under their owner\'s control.', do: [{ urnBreak: 3 }] }] },
  'Kheru Mind-Eater': { status: 'full', triggers: [{ on: 'combatDamagePlayer', text: 'Whenever this creature deals combat damage to a player, that player exiles a card from their hand face down.', do: [{ mindEat: true }] }] },
  'Mirror Match': { status: 'full', castDuring: ['blockers'], spell: [{ do: [{ mirrorMatch: true }] }] },
  'Kindred Charge': { status: 'full', spell: [{ do: [{ kindredCharge: true }] }] },
};
