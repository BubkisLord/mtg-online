// The most-played Commander cards ranked 2,656 to 2,834 (2 Jan 2027, batch D): each card of cards/scripts-batch-d.js, with its real text.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { widenTable } from './widen-table.js';
import { twoFaced } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';
import { castableFor, manaAbilitiesOf } from '../server/game/mana.js';
import { moveObject } from '../server/game/zones.js';
import { goadersOf, legalBlocks } from '../server/game/combat.js';
import { handLimit } from '../server/game/turns.js';
import { BATCH_D_SCRIPTS } from '../server/cards/scripts-batch-d.js';

// [name, cost, type, text, power/toughness, keywords]
const REAL = [
  ["Kogla and Yidaro","{2}{R}{R}{G}{G}","Legendary Creature — Ape Dinosaur Turtle","When Kogla and Yidaro enters, choose one —\n• It gains trample and haste until end of turn.\n• It fights target creature you don't control.\n{2}{R}{G}, Discard this card: Destroy up to one target artifact or enchantment. Shuffle this card into your library from your graveyard, then draw a card.","7/7",["Fight"]],
  ["Fated Firepower","{X}{R}{R}{R}","Enchantment","Flash\nThis enchantment enters with X fire counters on it.\nIf a source you control would deal damage to an opponent or a permanent an opponent controls, it deals that much damage plus an amount of damage equal to the number of fire counters on this enchantment instead.","",["Flash"]],
  ["Momentous Fall","{2}{G}{G}","Instant","As an additional cost to cast this spell, sacrifice a creature.\nYou draw cards equal to the sacrificed creature's power, then you gain life equal to its toughness.","",[]],
  ["Germination Practicum","{3}{G}{G}","Sorcery — Lesson","Put two +1/+1 counters on each creature you control.\nParadigm (Then exile this spell. After you first resolve a spell with this name, you may cast a copy of it from exile without paying its mana cost at the beginning of each of your first main phases.)","",["Paradigm"]],
  ["Angrath's Marauders","{5}{R}{R}","Creature — Human Pirate","If a source you control would deal damage to a permanent or player, it deals double that damage to that permanent or player instead.","4/4",["Double"]],
  ["Cryptothrall","{4}","Artifact Creature — Construct","Protector — Other artifact creatures you control have hexproof.","3/3",["Protector"]],
  ["Final Parting","{3}{B}{B}","Sorcery","Search your library for two cards. Put one into your hand and the other into your graveyard. Then shuffle.","",[]],
  ["Emiel the Blessed","{2}{W}{W}","Legendary Creature — Unicorn","{3}: Exile another target creature you control, then return it to the battlefield under its owner's control.\nWhenever another creature you control enters, you may pay {G/W}. If you do, put a +1/+1 counter on it. If it's a Unicorn, put two +1/+1 counters on it instead. ({G/W} can be paid with either {G} or {W}.)","4/4",[]],
  ["The Lord of Pain","{3}{B}{R}","Legendary Creature — Human Assassin","Menace\nYour opponents can't gain life.\nWhenever a player casts their first spell each turn, choose another target player. The Lord of Pain deals damage equal to that spell's mana value to the chosen player.","5/5",["Menace"]],
  ["Roiling Vortex","{1}{R}","Enchantment","At the beginning of each player's upkeep, this enchantment deals 1 damage to them.\nWhenever a player casts a spell, if no mana was spent to cast that spell, this enchantment deals 5 damage to that player.\n{R}: Your opponents can't gain life this turn.","",[]],
  ["Bloodthirster","{5}{R}","Creature — Demon","Flying, trample\nWhenever this creature deals combat damage to a player, untap it. After this phase, there is an additional combat phase.\nThis creature can't attack a player it has already attacked this turn.","6/6",["Flying","Trample"]],
  ["Ultima, Origin of Oblivion","{5}","Legendary Creature — God","Flying\nWhenever Ultima attacks, put a blight counter on target land. For as long as that land has a blight counter on it, it loses all land types and abilities and has \"{T}: Add {C}.\"\nWhenever you tap a land for {C}, add an additional {C}.","4/4",["Flying"]],
  ["Chandra's Incinerator","{5}{R}","Creature — Elemental","This spell costs {X} less to cast, where X is the total amount of noncombat damage dealt to your opponents this turn.\nTrample\nWhenever a source you control deals noncombat damage to an opponent, this creature deals that much damage to target creature or planeswalker that player controls.","6/6",["Trample"]],
  ["The Jolly Balloon Man","{1}{R}{W}","Legendary Creature — Human Clown","Haste\n{1}, {T}: Create a token that's a copy of another target creature you control, except it's a 1/1 red Balloon creature in addition to its other colors and types and it has flying and haste. Sacrifice it at the beginning of the next end step. Activate only as a sorcery.","1/4",["Haste"]],
  ["Iron Spider, Stark Upgrade","{3}","Legendary Artifact Creature — Spider Hero","Vigilance\n{T}: Put a +1/+1 counter on each artifact creature and/or Vehicle you control.\n{2}, Remove two +1/+1 counters from among artifacts you control: Draw a card.","2/3",["Vigilance"]],
  ["Collective Inferno","{3}{R}{R}","Enchantment","Convoke (Your creatures can help cast this spell. Each creature you tap while casting this spell pays for {1} or one mana of that creature's color.)\nAs this enchantment enters, choose a creature type.\nDouble all damage that sources you control of the chosen type would deal.","",["Double","Convoke"]],
  ["Beamtown Beatstick","{R}","Artifact — Equipment","Equipped creature gets +1/+0 and has menace. (It can't be blocked except by two or more creatures.)\nWhenever equipped creature deals combat damage to a player or battle, create a Treasure token.\nEquip {2} ({2}: Attach to target creature you control. Equip only as a sorcery.)","",["Treasure","Equip"]],
  ["Prologue to Phyresis","{1}{U}","Instant","Each opponent gets a poison counter.\nDraw a card.","",[]],
  ["Danny Pink","{3}{U}","Legendary Creature — Human Soldier Advisor","Mentor (Whenever this creature attacks, put a +1/+1 counter on target attacking creature with lesser power.)\nCreatures you control have \"Whenever one or more counters are put on this creature for the first time each turn, draw a card.\"","4/3",["Mentor"]],
  ["Ugin's Labyrinth","","Land","Imprint — When this land enters, you may exile a colorless card with mana value 7 or greater from your hand.\n{T}: Add {C}. If a card is exiled with this land, add {C}{C} instead.\n{T}: Return the exiled card to its owner's hand.","",["Imprint"]],
  ["Belladonna Took","{1}{W}","Legendary Creature — Halfling Citizen","Whenever a token you control enters, you gain 1 life if this is the first time this ability has resolved this turn. If it's the second time, draw a card. If it's the third time, put a +1/+1 counter on each creature you control.","2/2",[]],
  ["Fangs of Kalonia","{1}{G}","Sorcery","Put a +1/+1 counter on target creature you control, then double the number of +1/+1 counters on each creature that had a +1/+1 counter put on it this way.\nOverload {4}{G}{G} (You may cast this spell for its overload cost. If you do, change \"target\" in its text to \"each.\")","",["Overload","Double"]],
  ["Mirri, Weatherlight Duelist","{1}{G}{W}","Legendary Creature — Cat Warrior","First strike\nWhenever Mirri attacks, each opponent can't block with more than one creature this combat.\nAs long as Mirri is tapped, no more than one creature can attack you each combat.","3/2",["First strike"]],
  ["Artifact Mutation","{R}{G}","Instant","Destroy target artifact. It can't be regenerated. Create X 1/1 green Saproling creature tokens, where X is that artifact's mana value.","",[]],
  ["Primevals' Glorious Rebirth","{5}{W}{B}","Legendary Sorcery","(You may cast a legendary sorcery only if you control a legendary creature or planeswalker.)\nReturn all legendary permanent cards from your graveyard to the battlefield.","",[]],
  ["Rakdos, Lord of Riots","{B}{B}{R}{R}","Legendary Creature — Demon","You can't cast Rakdos unless an opponent lost life this turn.\nFlying, trample\nCreature spells you cast cost {1} less to cast for each 1 life your opponents have lost this turn.","6/6",["Flying","Trample"]],
  ["Questing Beast","{2}{G}{G}","Legendary Creature — Beast","Vigilance, deathtouch, haste\nQuesting Beast can't be blocked by creatures with power 2 or less.\nCombat damage that would be dealt by creatures you control can't be prevented.\nWhenever Questing Beast deals combat damage to an opponent, it deals that much damage to target planeswalker that player controls.","4/4",["Vigilance","Haste","Deathtouch"]],
  ["Ancient Bronze Dragon","{5}{G}{G}","Creature — Elder Dragon","Flying\nWhenever this creature deals combat damage to a player, roll a d20. When you do, put X +1/+1 counters on each of up to two target creatures, where X is the result.","7/7",["Flying"]],
  ["Jumbo Cactuar","{5}{G}{G}","Creature — Plant","10,000 Needles — Whenever this creature attacks, it gets +9999/+0 until end of turn.","1/7",["10,000 Needles"]],
  ["Zenith Chronicler","{2}","Artifact Creature — Phyrexian Construct","Whenever a player casts their first multicolored spell each turn, each other player draws a card.","3/1",[]],
  ["Anzrag, the Quake-Mole","{2}{R}{G}","Legendary Creature — Mole God","Whenever Anzrag becomes blocked, untap each creature you control. After this phase, there is an additional combat phase.\n{3}{R}{R}{G}{G}: Anzrag must be blocked each combat this turn if able.","8/4",[]],
  ["Step Through","{3}{U}{U}","Sorcery","Return two target creatures to their owners' hands.\nWizardcycling {2} ({2}, Discard this card: Search your library for a Wizard card, reveal it, put it into your hand, then shuffle.)","",["Wizardcycling","Typecycling","Cycling"]],
  ["Gandalf the White","{3}{W}{W}","Legendary Creature — Avatar Wizard","Flash\nYou may cast legendary spells and artifact spells as though they had flash.\nIf a legendary permanent or an artifact entering or leaving the battlefield causes a triggered ability of a permanent you control to trigger, that ability triggers an additional time.","4/5",["Flash"]],
  ["Teferi's Time Twist","{1}{U}","Instant","Exile target permanent you control. Return that card to the battlefield under its owner's control at the beginning of the next end step. If it enters as a creature, it enters with an additional +1/+1 counter on it.","",[]],
  ["Gilded Drake","{1}{U}","Creature — Drake","Flying\nWhen this creature enters, exchange control of this creature and up to one target creature an opponent controls. If you don't or can't make an exchange, sacrifice this creature. This ability still resolves if its target becomes illegal.","3/3",["Flying"]],
  ["Cunning Rhetoric","{2}{B}","Enchantment","Whenever an opponent attacks you and/or one or more planeswalkers you control, exile the top card of that player's library. You may play that card for as long as it remains exiled, and you may spend mana as though it were mana of any color to cast it.","",[]],
  ["Sacrifice","{B}","Instant","As an additional cost to cast this spell, sacrifice a creature.\nAdd an amount of {B} equal to the sacrificed creature's mana value.","",[]],
  ["Urza's Bauble","{0}","Artifact","{T}, Sacrifice this artifact: Look at a card at random in target player's hand. You draw a card at the beginning of the next turn's upkeep.","",[]],
  ["Mana Sculpt","{1}{U}{U}","Instant","Counter target spell. If you control a Wizard, add an amount of {C} equal to the amount of mana spent to cast that spell at the beginning of your next main phase.","",[]],
  ["Leechridden Swamp","","Land — Swamp","({T}: Add {B}.)\nThis land enters tapped.\n{B}, {T}: Each opponent loses 1 life. Activate only if you control two or more black permanents.","",[]],
  ["Cyberman Patrol","{2}","Artifact Creature — Cyberman","Artifact creatures you control have afflict 3. (Whenever a creature with afflict 3 becomes blocked, defending player loses 3 life.)","2/2",[]],
  ["Gauntlet of Power","{5}","Artifact","As this artifact enters, choose a color.\nCreatures of the chosen color get +1/+1.\nWhenever a basic land is tapped for mana of the chosen color, its controller adds an additional one mana of that color.","",[]],
  ["Folio of Fancies","{1}{U}","Artifact — Book","Players have no maximum hand size.\n{X}{X}, {T}: Each player draws X cards.\n{2}{U}, {T}: Each opponent mills cards equal to the number of cards in their hand.","",["Mill"]],
  ["Estrid's Invocation","{2}{U}","Enchantment","You may have this enchantment enter as a copy of an enchantment you control, except it has \"At the beginning of your upkeep, you may exile this enchantment. If you do, return it to the battlefield under its owner's control.\"","",[]],
  ["Reckless Handling","{1}{R}","Sorcery","Search your library for an artifact card, reveal it, put it into your hand, shuffle, then discard a card at random. If an artifact card was discarded this way, Reckless Handling deals 2 damage to each opponent.","",[]],
  ["Ascend from Avernus","{X}{W}{W}{W}","Sorcery","Return all creature and planeswalker cards with mana value X or less from your graveyard to the battlefield. Exile Ascend from Avernus.","",[]],
  ["Rampaging Ferocidon","{2}{R}","Creature — Dinosaur","Menace\nPlayers can't gain life.\nWhenever another creature enters, this creature deals 1 damage to that creature's controller.","3/3",["Menace"]],
  ["Decorum Dissertation","{3}{B}{B}","Sorcery — Lesson","Target player draws two cards and loses 2 life.\nParadigm (Then exile this spell. After you first resolve a spell with this name, you may cast a copy of it from exile without paying its mana cost at the beginning of each of your first main phases.)","",["Paradigm"]],
  ["Heroes' Podium","{5}","Legendary Artifact","Each legendary creature you control gets +1/+1 for each other legendary creature you control.\n{X}, {T}: Look at the top X cards of your library. You may reveal a legendary creature card from among them and put it into your hand. Put the rest on the bottom of your library in a random order.","",[]],
  ["Sundial of the Infinite","{2}","Artifact","{1}, {T}: End the turn. Activate only during your turn. (Exile all spells and abilities from the stack. Discard down to your maximum hand size. Damage wears off, and \"this turn\" and \"until end of turn\" effects end.)","",[]],
  ["Spectacular Showdown","{1}{R}","Sorcery","Put a double strike counter on target creature, then goad each creature that had a double strike counter put on it this way. (Until your next turn, those creatures attack each combat if able and attack a player other than you if able.)\nOverload {4}{R}{R}{R} (You may cast this spell for its overload cost. If you do, change \"target\" in its text to \"each.\")","",["Overload","Goad"]],
  ["Nalfeshnee","{5}{R}","Creature — Beast Demon","Flying\nWhenever you cast a spell from exile, copy it. You may choose new targets for the copy. If it's a permanent spell, the copy gains haste and \"At the beginning of the end step, sacrifice this permanent.\" (A copy of a permanent spell becomes a token.)","4/6",["Flying"]],
  ["Traumatize","{3}{U}{U}","Sorcery","Target player mills half their library, rounded down.","",["Mill"]],
  ["Twinferno","{1}{R}","Instant","Choose one —\n• When you cast your next instant or sorcery spell this turn, copy that spell. You may choose new targets for the copy.\n• Target creature you control gains double strike until end of turn. (It deals both first-strike and regular combat damage.)","",[]],
  ["Boseiju, Who Shelters All","","Legendary Land","Boseiju enters tapped.\n{T}, Pay 2 life: Add {C}. If that mana is spent on an instant or sorcery spell, that spell can't be countered.","",[]],
  ["Kaervek the Merciless","{5}{B}{R}","Legendary Creature — Human Shaman","Whenever an opponent casts a spell, Kaervek deals damage equal to that spell's mana value to any target.","5/4",[]],
  ["Murkfiend Liege","{2}{G/U}{G/U}{G/U}","Creature — Horror","Other green creatures you control get +1/+1.\nOther blue creatures you control get +1/+1.\nUntap all green and/or blue creatures you control during each other player's untap step.","4/4",[]],
  ["Fynn, the Fangbearer","{1}{G}","Legendary Creature — Human Warrior","Deathtouch (Any amount of damage this deals to a creature is enough to destroy it.)\nWhenever a creature you control with deathtouch deals combat damage to a player, that player gets two poison counters. (A player with ten or more poison counters loses the game.)","1/3",["Deathtouch"]],
  ["Camellia, the Seedmiser","{1}{B}{G}","Legendary Creature — Squirrel Warlock","Menace\nOther Squirrels you control have menace.\nWhenever you sacrifice one or more Foods, create a 1/1 green Squirrel creature token.\n{2}, Forage: Put a +1/+1 counter on each other Squirrel you control. (To forage, exile three cards from your graveyard or sacrifice a Food.)","3/3",["Forage","Menace"]],
  ["Caesar, Legion's Emperor","{1}{R}{W}{B}","Legendary Creature — Human Soldier","Whenever you attack, you may sacrifice another creature. When you do, choose two —\n• Create two 1/1 red and white Soldier creature tokens with haste that are tapped and attacking.\n• You draw a card and you lose 1 life.\n• Caesar deals damage equal to the number of creature tokens you control to target opponent.","4/4",[]],
  ["Ethersworn Canonist","{1}{W}","Artifact Creature — Human Cleric","Each player who has cast a nonartifact spell this turn can't cast additional nonartifact spells.","2/2",[]],
  ["Baylen, the Haymaker","{R}{G}{W}","Legendary Creature — Rabbit Warrior","Tap two untapped tokens you control: Add one mana of any color.\nTap three untapped tokens you control: Draw a card.\nTap four untapped tokens you control: Put three +1/+1 counters on Baylen. It gains trample until end of turn.","4/3",[]],
  ["Thousand-Faced Shadow","{U}","Creature — Human Ninja","Ninjutsu {2}{U}{U} ({2}{U}{U}, Return an unblocked attacker you control to hand: Put this card onto the battlefield from your hand tapped and attacking.)\nFlying\nWhen this creature enters from your hand, if it's attacking, create a token that's a copy of another target attacking creature. The token enters tapped and attacking.","1/1",["Flying","Ninjutsu"]],
  ["Blood Seeker","{1}{B}","Creature — Vampire Shaman","Whenever a creature an opponent controls enters, you may have that player lose 1 life.","1/1",[]],
  ["Cosmos Elixir","{4}","Artifact","At the beginning of your end step, draw a card if your life total is greater than your starting life total. Otherwise, you gain 2 life.","",[]],
  ["Volatile Fault","","Land — Cave","{T}: Add {C}.\n{1}, {T}, Sacrifice this land: Destroy target nonbasic land an opponent controls. That player may search their library for a basic land card, put it onto the battlefield, then shuffle. You create a Treasure token.","",["Treasure"]],
  ["Genesis Hydra","{X}{G}{G}","Creature — Plant Hydra","When you cast this spell, reveal the top X cards of your library. You may put a nonland permanent card with mana value X or less from among them onto the battlefield. Then shuffle the rest into your library.\nThis creature enters with X +1/+1 counters on it.","0/0",[]],
  ["Master of Dark Rites","{B}","Creature — Vampire Cleric","{T}, Sacrifice another creature: Add {B}{B}{B}. Spend this mana only to cast Vampire, Cleric, and/or Demon spells.","1/1",[]],
  ["Fog Bank","{1}{U}","Creature — Wall","Defender (This creature can't attack.)\nFlying\nPrevent all combat damage that would be dealt to and dealt by this creature.","0/2",["Flying","Defender"]],
];
const TWO = [
  ["transform", ["Venat, Heart of Hydaelyn","{1}{W}{W}","Legendary Creature — Elder Wizard","Whenever you cast a legendary spell, draw a card. This ability triggers only once each turn.\nHero's Sundering — {7}, {T}: Exile target nonland permanent. Transform Venat. Activate only as a sorcery.","3/3",["Blessing of Light","Indestructible","Transform"]],
    ["Hydaelyn, the Mothercrystal","","Legendary Creature — God","Indestructible\nBlessing of Light — At the beginning of combat on your turn, put a +1/+1 counter on another target creature you control. Until your next turn, it gains indestructible. If that creature is legendary, draw a card.","4/4",[]]],
  ["transform", ["Aclazotz, Deepest Betrayal","{3}{B}{B}","Legendary Creature — Bat God","Flying, lifelink\nWhenever Aclazotz attacks, each opponent discards a card. For each opponent who can't, you draw a card.\nWhenever an opponent discards a land card, create a 1/1 black Bat creature token with flying.\nWhen Aclazotz dies, return it to the battlefield tapped and transformed under its owner's control.","4/4",["Flying","Lifelink","Transform"]],
    ["Temple of the Dead","","Land","(Transforms from Aclazotz, Deepest Betrayal.)\n{T}: Add {B}.\n{2}{B}, {T}: Transform this land. Activate only if a player has one or fewer cards in hand and only as a sorcery.","",[]]],
  ["transform", ["Kefka, Court Mage","{2}{U}{B}{R}","Legendary Creature — Human Wizard","Whenever Kefka enters or attacks, each player discards a card. Then you draw a card for each card type among cards discarded this way.\n{8}: Each opponent sacrifices a permanent of their choice. Transform Kefka. Activate only as a sorcery.","4/5",["Flying","Transform"]],
    ["Kefka, Ruler of Ruin","","Legendary Creature — Avatar Wizard","Flying\nWhenever an opponent loses life during your turn, you draw that many cards.","5/7",[]]],
  ["modal_dfc", ["Bloodsoaked Insight","{5}{B/R}{B/R}","Sorcery","This spell costs {1} less to cast for each 1 life your opponents have lost this turn.\nTarget opponent exiles the top three cards of their library. Until the end of your next turn, you may play those cards. If you cast a spell this way, mana of any type can be spent to cast it.","",[]],
    ["Sanguine Morass","","Land","This land enters tapped.\n{T}: Add {B} or {R}.","",[]]],
];
const { db, start: begin, use, life, toks, field, kill, names, step, nextTurn, pool, stops, idx } = widenTable([...REAL, ...TWO.map(([layout, f, k], i) => twoFaced(layout, f, k, 900 + i))], [
  ['Isle', '', 'Basic Land — Island', '({T}: Add {U}.)'], ['Wood', '', 'Basic Land — Forest', '({T}: Add {G}.)'], ['Peak', '', 'Basic Land — Mountain', '({T}: Add {R}.)'], ['Gem', '', 'Land', '{T}: Add {C}.'],
  ['Hero', '{1}{W}', 'Legendary Creature — Human', '', '2/2'], ['Zap', '{R}', 'Instant', 'Zap deals 3 damage to target creature.'], ['Ping', '{R}', 'Instant', 'Ping deals 2 damage to target player.'],
  ['Peek', '{U}', 'Instant', 'Draw a card.'], ['Pair', '{U}{R}', 'Instant', 'Draw a card.'], ['Heal', '{W}', 'Instant', 'You gain 3 life.'], ['Free', '{0}', 'Instant', 'You gain 1 life.'], ['Fog', '{G}', 'Instant', 'Prevent all combat damage that would be dealt this turn.'],
  ['Titan', '{8}', 'Creature — Eldrazi', '', '8/8'], ['Relic', '{2}', 'Legendary Artifact', ''], ['Viper', '{G}', 'Creature — Snake', 'Deathtouch', '1/1', ['Deathtouch']], ['Uni', '{1}{W}', 'Creature — Unicorn', '', '2/2'],
  ['Squeak', '{G}', 'Creature — Squirrel', '', '1/1'], ['Green Elf', '{G}', 'Creature — Elf', '', '1/1'], ['Priest', '{B}', 'Creature — Vampire Cleric', '', '1/1'], ['Ward Maker', '{2}{W}', 'Creature — Human', 'When this creature enters, draw a card.', '1/1'],
  ['Walker', '{2}{W}', 'Planeswalker — Test', '+1: You gain 1 life.', '5'], ['Glow', '{1}{G}', 'Enchantment', 'At the beginning of your upkeep, you gain 1 life.'], ['Rot', '{1}{B}', 'Enchantment', 'At the beginning of your upkeep, you lose 1 life.'],
  ['Crowd', '{W}', 'Sorcery', 'Create four 1/1 white Soldier creature tokens.'], ['Snack', '{G}', 'Sorcery', 'Create two Food tokens.'], ['Twice', '{R}', 'Sorcery', 'Ping deals 1 damage to target player.\nFlashback {R} (You may cast this card from your graveyard for its flashback cost. Then exile it.)', null, ['Flashback']],
  ['Later', '{1}{U}', 'Creature — Bird', 'Foretell {U} (During your turn, you may pay {2} and exile this card from your hand face down. Cast it on a later turn for its foretell cost.)', '2/2', ['Foretell']], ['Shake', '{R}', 'Instant', 'Destroy target artifact.'], ['Seer', '{U}', 'Creature — Wizard', '', '1/1'], ['Dig Two', '{1}', 'Sorcery', 'Draw two cards.'],
  ['Belladonna Test', '{W}', 'Creature — Human', 'Whenever another creature you control enters, you gain 1 life.\nWhenever another creature you control dies, you gain 10 life.', '1/1'],
]);
const start = (cards, opts) => begin([...cards, 'Giant', 'Study', 'Golem', 'Isle', 'Wood', 'Peak', 'Gem', 'Hero', 'Zap', 'Ping', 'Peek', 'Pair', 'Heal', 'Free', 'Fog', 'Titan', 'Relic', 'Viper', 'Uni', 'Squeak', 'Green Elf', 'Priest', 'Ward Maker', 'Walker', 'Glow', 'Rot', 'Crowd', 'Snack', 'Later', 'Shake', 'Seer', 'Rock', 'Elf Mite', 'Blue Bird', 'Nope', 'Leech', 'Tank', 'Zed', 'Blade', 'Bulk', 'Dig Two', 'Belladonna Test', 'Rex', 'Mage'], { lands: 12, ...opts });
const hand = (x, p) => x.mine(p, 'hand').length;
const act = (x, p, a) => { x.g.act(p.id, a); x.s(); };
const q = (x) => x.g.choices[0];
const top = (x, p, n) => { const u = x.toHand(x.g, p.id, n); moveObject(x.g, x.o(u), 'library', { by: null, quiet: true, index: 0 }); return x.mine(p, 'library')[0]; };
const fresh = (x, p, n) => { const u = x.toHand(x.g, p.id, n); act(x, p, { type: 'move', uid: u, to: 'battlefield', free: true }); return field(x, p, n).at(-1); };
const emptyHand = (x, p) => { for (const u of [...x.mine(p, 'hand')]) moveObject(x.g, x.o(u), 'library', { by: null, quiet: true }); };
const mainOf = (x, p) => { do nextTurn(x); while (x.g.turn.active !== p.id); step(x, 'main1'); };
const ready = (x, u) => { x.o(u).summoningSick = false; return u; };
const exiled = (x, name) => x.g.zones.exile.map((u) => x.o(u)).filter((o) => x.g.cardName(o) === name);
// what casting `name` did to the size of each of `who`'s hands (the card itself left the caster's)
const swing = (x, p, n, extra = {}, who = [p]) => { const u = x.toHand(x.g, p.id, n), was = who.map((q1) => hand(x, q1)); act(x, p, { type: 'cast', uid: u, ...extra }); return who.map((q1, i) => hand(x, q1) - was[i]); };
const canCast = (x, p, u) => castableFor(x.g, p.id)[u]?.[0];
const makes = (x, u) => manaAbilitiesOf(x.g, x.o(u)).flatMap((m) => m.choices).map((c) => c.join(''));

test('every one of them runs fully, and no script is left over', () => {
  const all = [...REAL.map((r) => r[0]), ...TWO.map(([, f]) => f[0])], keys = new Set([...REAL.map((r) => r[0]), ...TWO.flatMap(([, f, b]) => [f[0], b[0]])]);
  assert.equal(all.length, 73);
  for (const n of REAL.map((r) => r[0])) assert.equal(scriptStatus(db.named(n)), 'full', n);
  for (const [, f, b] of TWO) assert.equal(scriptStatus(db.named(f[0]) || db.named(`${f[0]} // ${b[0]}`)), 'full', f[0]);
  assert.deepEqual(Object.keys(BATCH_D_SCRIPTS).filter((n) => !keys.has(n)), []);
});

// ---- creatures ----
test('Kogla and Yidaro: a fight or haste as it enters; discarded, it destroys, is shuffled in and draws', () => {
  const x = start(['Kogla and Yidaro']), { a, b } = x, m = x.on(b, 'Giant'); fresh(x, a, 'Kogla and Yidaro');
  x.say(q(x).options[1].value); if (q(x)) x.say(m); assert.ok(x.o(m)?.zone !== 'battlefield');
  const r = x.on(b, 'Rock'), u = x.toHand(x.g, a.id, 'Kogla and Yidaro'), h = hand(x, a), lib = x.mine(a, 'library').length;
  use(x, a, u, /Shuffle this card/, { targets: [r] });
  assert.equal(field(x, b, 'Rock').length, 0); assert.ok(!names(x, a, 'graveyard').includes('Kogla and Yidaro')); assert.equal(hand(x, a), h); assert.equal(x.mine(a, 'library').length, lib);
  use(x, a, x.toHand(x.g, a.id, 'Kogla and Yidaro'), /Shuffle this card/, { targets: [] }); assert.ok(!names(x, a, 'graveyard').includes('Kogla and Yidaro'));
});

test('Venat: a card for the first legendary spell each turn, then Hydaelyn blesses a creature', () => {
  const x = start(['Venat, Heart of Hydaelyn'], { lands: 20 }), { a, b } = x, v = ready(x, x.on(a, 'Venat, Heart of Hydaelyn // Hydaelyn, the Mothercrystal')), t = x.on(b, 'Giant');
  let h;
  assert.deepEqual(['Golem', 'Relic', 'Hero'].map((n) => swing(x, a, n)[0]), [-1, 0, -1]);
  use(x, a, v, /Hero.s Sundering/, { targets: [t] }); assert.equal(exiled(x, 'Giant').length, 1); assert.equal(x.ch(v).name, 'Hydaelyn, the Mothercrystal');
  const [hero] = field(x, a, 'Hero'); mainOf(x, a); h = hand(x, a); step(x, 'beginCombat'); x.say(hero);
  assert.equal(x.plus(hero), 1); assert.ok(x.ch(hero).keywords.has('indestructible')); assert.equal(hand(x, a), h + 1);
  nextTurn(x); assert.ok(x.ch(hero).keywords.has('indestructible')); nextTurn(x); assert.ok(!x.ch(hero).keywords.has('indestructible'));
});

test('Aclazotz: opponents discard or you draw, a land makes a Bat, and it comes back as a land', () => {
  const x = start(['Aclazotz, Deepest Betrayal'], { n: 3 }), { a, b, g } = x, c = g.players[2], z = ready(x, x.on(a, 'Aclazotz, Deepest Betrayal // Temple of the Dead'));
  emptyHand(x, b); emptyHand(x, c); const l = x.toHand(g, b.id, 'Isle'); x.toHand(g, b.id, 'Giant'); const h = hand(x, a);
  x.attack(a, [z], b); assert.equal(q(x).pid, b.id); x.say(l);
  assert.equal(hand(x, b), 1); assert.equal(hand(x, a), h + 1); assert.equal(toks(x, 'Bat').length, 1); assert.ok(x.ch(toks(x, 'Bat')[0].uid).keywords.has('flying'));
  kill(x, a, z); const [t] = field(x, a, 'Temple of the Dead'); assert.ok(x.o(t).tapped);
  mainOf(x, a); for (const p of [a, b, c]) { emptyHand(x, p); for (let i = 0; i < 3; i++) x.toHand(g, p.id, 'Bear'); }
  stops(x, () => use(x, a, t, /Transform/), /one or fewer/); emptyHand(x, c); use(x, a, t, /Transform/); assert.equal(x.ch(t).name, 'Aclazotz, Deepest Betrayal');
});

test('Angrath’s Marauders and Collective Inferno: doubled damage', () => {
  const x = start(["Angrath's Marauders", 'Collective Inferno']), { a, b } = x, m = x.on(a, "Angrath's Marauders"); let was = life(x, b);
  x.play(a, 'Ping', { targets: [b.id] }); assert.equal(life(x, b), was - 4); was = life(x, a); x.play(b, 'Ping', { targets: [a.id] }); assert.equal(life(x, a), was - 2);
  kill(x, a, m); x.play(a, 'Collective Inferno', { chooseType: 'Bear' }); const [i] = field(x, a, 'Collective Inferno'); assert.equal(x.o(i).chosenType, 'Bear');
  const u = ready(x, x.on(a, 'Bear')), e = ready(x, x.on(a, 'Elf Mite')); was = life(x, b); mainOf(x, a); x.fight(a, [u, e], b, []); assert.equal(life(x, b), was - 5);
});

test('Cryptothrall and Cyberman Patrol: what your artifact creatures have', () => {
  const x = start(['Cryptothrall', 'Cyberman Patrol']), { a, b } = x, c = x.on(a, 'Cryptothrall'), m = ready(x, x.on(a, 'Golem')), w = x.on(a, 'Bear'); x.on(a, 'Cyberman Patrol');
  assert.ok(x.ch(m).keywords.has('hexproof') && !x.ch(c).keywords.has('hexproof') && !x.ch(w).keywords.has('hexproof'));
  stops(x, () => x.play(b, 'Zap', { targets: [m] }), /target/i);
  const d = x.on(b, 'Giant'), was = life(x, b); x.fight(a, [m], b, [[d, m]]); assert.equal(life(x, b), was - 3);
});

test('Emiel: pay for a counter, two on a Unicorn', () => {
  const x = start(['Emiel the Blessed']), { a } = x; x.on(a, 'Emiel the Blessed');
  const m = fresh(x, a, 'Bear'); x.say('pay'); assert.equal(x.plus(m), 1); const u = fresh(x, a, 'Uni'); x.say('pay'); assert.equal(x.plus(u), 2);
  const g = fresh(x, a, 'Giant'); x.say('no'); assert.equal(x.plus(g), 0);
});

test('The Lord of Pain: a player’s first spell each turn hurts another player', () => {
  const x = start(['The Lord of Pain'], { n: 3 }), { a, b, g } = x, c = g.players[2]; x.on(a, 'The Lord of Pain'); const wb = life(x, b);
  nextTurn(x); step(x, 'main1'); const wc = life(x, c); x.play(b, 'Giant'); assert.ok(!q(x).options.some((o) => o.value === b.id)); x.say(c.id); assert.equal(life(x, c), wc - 5);
  x.play(b, 'Peek'); assert.equal(q(x), undefined); x.play(b, 'Heal'); assert.equal(life(x, b), wb); // no life for opponents
});

test('Bloodthirster: another combat, but not at the same player', () => {
  const x = start(['Bloodthirster'], { n: 3 }), { a, b, g } = x, c = g.players[2], d = ready(x, x.on(a, 'Bloodthirster'));
  for (const p of g.players) emptyHand(x, p); x.attack(a, [d], b);
  for (let i = 0; i < 12 && !(g.turn.step === 'attackers' && life(x, b) < 20); i++) { if (g.turn.step === 'blockers' && !g.combat?.blocksDone?.includes(b.id)) act(x, b, { type: 'declareBlockers' }); else if (!g.priority) g.act(a.id, { type: 'nextStep' }); x.s(); }
  assert.equal(x.o(d).tapped, false); assert.equal(g.turn.active, a.id);
  stops(x, () => act(x, a, { type: 'attack', uid: d, target: b.id }), /can't attack/); act(x, a, { type: 'attack', uid: d, target: c.id }); assert.equal(x.o(d).attacking, c.id);
});

test('Ultima: a blighted land is no Forest and taps for {C}, one more for you', () => {
  const x = start(['Ultima, Origin of Oblivion']), { a, b } = x, u = ready(x, x.on(a, 'Ultima, Origin of Oblivion')), w = x.on(b, 'Wood'), gem = x.on(a, 'Gem'), rock = x.on(a, 'Rock');
  assert.deepEqual(makes(x, gem), ['CC']); assert.deepEqual(makes(x, rock), ['C']);
  x.attack(a, [u], b); x.say(w); assert.equal(x.o(w).counters.blight, 1); assert.equal(x.ch(w).type, 'Basic Land'); assert.deepEqual(makes(x, w), ['C']);
  kill(x, a, u); assert.deepEqual(makes(x, w), ['C']); delete x.o(w).counters.blight; assert.deepEqual(makes(x, w), ['G']); assert.match(x.ch(w).type, /Forest/);
});

test('Chandra’s Incinerator: cheaper for noncombat damage, and burns what that player has', () => {
  const x = start(["Chandra's Incinerator"], { lands: 8 }), { a, b } = x, u = x.toHand(x.g, a.id, "Chandra's Incinerator");
  assert.match(canCast(x, a, u).cost, /\{5\}\{R\}/); x.play(a, 'Ping', { targets: [b.id] }); assert.match(canCast(x, a, u).cost, /\{3\}\{R\}/);
  act(x, a, { type: 'cast', uid: u }); const m = x.on(b, 'Giant'), m2 = x.on(b, 'Titan'), own = x.on(a, 'Giant');
  x.play(a, 'Ping', { targets: [b.id] }); assert.ok(!q(x).options.some((o) => o.value === own)); x.say(m); assert.equal(x.o(m).damage, 2); assert.ok(!x.o(m2).damage);
  nextTurn(x); assert.match(canCast(x, a, x.toHand(x.g, a.id, "Chandra's Incinerator")).cost, /\{5\}\{R\}/);
});

test('The Jolly Balloon Man: a 1/1 red Balloon that flies, gone at the end', () => {
  const x = start(['The Jolly Balloon Man']), { a } = x, j = x.on(a, 'The Jolly Balloon Man'), t = x.on(a, 'Blue Bird'), g = x.on(a, 'Giant');
  use(x, a, j, /Balloon/, { targets: [g] }); const [o] = toks(x, 'Giant'), c = x.ch(o.uid);
  assert.deepEqual([c.power, c.toughness], [1, 1]); assert.match(c.type, /Giant.*Balloon|Balloon.*Giant/); assert.ok(c.keywords.has('flying') && c.keywords.has('haste') && c.colors.includes('R'));
  step(x, 'end'); assert.equal(toks(x, 'Giant').length, 0); mainOf(x, a); use(x, a, j, /Balloon/, { targets: [t] }); assert.deepEqual([...x.ch(toks(x, 'Blue Bird')[0].uid).colors].sort(), ['R', 'U']);
});

test('Iron Spider: counters on artifact creatures and Vehicles, two of them for a card', () => {
  const x = start(['Iron Spider, Stark Upgrade']), { a } = x, i = ready(x, x.on(a, 'Iron Spider, Stark Upgrade')), g = x.on(a, 'Golem'), t = x.on(a, 'Tank'), m = x.on(a, 'Bear'), r = x.on(a, 'Rock');
  use(x, a, i, /^\{T\}/); assert.deepEqual([i, g, t, m, r].map(x.plus), [1, 1, 1, 0, 0]);
  const h = hand(x, a); use(x, a, i, /Draw a card/); assert.equal(hand(x, a), h + 1); assert.equal([i, g, t].reduce((n, u) => n + x.plus(u), 0), 1);
  stops(x, () => use(x, a, i, /Draw a card/), /counters/);
});

test('Danny Pink: a card for a creature’s first counters each turn', () => {
  const x = start(['Danny Pink'], { copies: 6 }), { a, b } = x, d = x.on(a, 'Danny Pink'), m = x.on(a, 'Bear'), f = x.on(b, 'Bear'), on = (u) => swing(x, a, 'Bulk', { targets: [u] })[0];
  assert.deepEqual([m, m, d, f].map(on), [0, -1, 0, -1]); nextTurn(x); nextTurn(x); step(x, 'main1'); assert.deepEqual(swing(x, a, 'Bulk', { targets: [m] }), [0]);
});

test('Belladonna Took: life, a card, then counters', () => {
  const x = start(['Belladonna Took']), { a } = x, t = x.on(a, 'Belladonna Took'), was = life(x, a);
  assert.deepEqual(swing(x, a, 'Crowd'), [0]); assert.equal(life(x, a), was + 1); assert.equal(x.plus(t), 1); assert.ok(toks(x, 'Soldier').every((o) => x.plus(o.uid) === 1));
  nextTurn(x); step(x, 'main1'); x.play(a, 'Peek'); assert.equal(life(x, a), was + 1); nextTurn(x); step(x, 'main1'); const w2 = life(x, a); x.play(a, 'Snack'); assert.equal(life(x, a), w2 + 1);
});

test('Mirri: one blocker at most, and one attacker while she is tapped', () => {
  const x = start(['Mirri, Weatherlight Duelist']), { a, b, g } = x, m = ready(x, x.on(a, 'Mirri, Weatherlight Duelist')), c = ready(x, x.on(a, 'Giant')), d1 = x.on(b, 'Bear'), d2 = x.on(b, 'Giant');
  x.attack(a, [m, c], b); act(x, b, { type: 'block', uid: d1, attacker: m }); stops(x, () => act(x, b, { type: 'block', uid: d2, attacker: c }), /only one creature/);
  act(x, b, { type: 'block', uid: d1, attacker: null }); act(x, b, { type: 'block', uid: d2, attacker: m }); g.act(b.id, { type: 'declareBlockers' }); x.s();
  const m2 = ready(x, x.on(a, 'Mirri, Weatherlight Duelist')); if (field(x, a, 'Mirri, Weatherlight Duelist').length) x.o(field(x, a, 'Mirri, Weatherlight Duelist')[0]).tapped = true;
  nextTurn(x); assert.equal(g.turn.active, b.id); const [l] = field(x, a, 'Mirri, Weatherlight Duelist'); x.o(l).tapped = true;
  const p1 = ready(x, x.on(b, 'Bear')), p2 = ready(x, x.on(b, 'Bear')); for (let i = 0; i < 6 && g.turn.step !== 'attackers'; i++) act(x, b, { type: 'nextStep', to: 'attackers' });
  act(x, b, { type: 'attack', uid: p1, target: a.id }); stops(x, () => act(x, b, { type: 'attack', uid: p2, target: a.id }), /no more creatures/i);
  x.o(l).tapped = false; act(x, b, { type: 'attack', uid: p2, target: a.id }); assert.ok(m2);
});

test('Rakdos, Lord of Riots: only once an opponent has lost life, and then creatures are cheaper', () => {
  const x = start(['Rakdos, Lord of Riots']), { a, b } = x, u = x.toHand(x.g, a.id, 'Rakdos, Lord of Riots');
  assert.match(canCast(x, a, u).late || '', /lost life/); x.play(a, 'Ping', { targets: [b.id] }); assert.ok(!canCast(x, a, u).late); act(x, a, { type: 'cast', uid: u });
  assert.equal(field(x, a, 'Rakdos, Lord of Riots').length, 1); assert.match(canCast(x, a, x.toHand(x.g, a.id, 'Titan')).cost, /\{6\}/); assert.match(canCast(x, a, x.toHand(x.g, a.id, 'Relic')).cost, /\{2\}/);
});

test('Questing Beast: no small blockers, no Fog, and the planeswalker is hit too', () => {
  const x = start(['Questing Beast']), { a, b } = x, u = ready(x, x.on(a, 'Questing Beast')), m = ready(x, x.on(b, 'Bear')), big = x.on(b, 'Giant'), w = x.on(b, 'Walker');
  const was = life(x, b), wa = life(x, a); x.attack(a, [u], b); const can = legalBlocks(x.g, b.id); assert.ok(!JSON.stringify(can[m] || []).includes(u)); assert.ok(JSON.stringify(can[big] || can).includes(u));
  x.play(b, 'Fog', { force: true }); x.hit(); if (q(x)) x.say(w); assert.equal(life(x, b), was - 4); assert.equal(x.o(w).counters.loyalty, 1);
  nextTurn(x); x.play(a, 'Fog', { force: true }); x.fight(b, [m], a, []); assert.equal(life(x, a), wa); // theirs can be prevented
});

test('Kefka: a card for each card type discarded, and as the Ruler a card for each life lost in your turn', () => {
  const x = start(['Kefka, Court Mage'], { lands: 16 }), { a, b } = x; emptyHand(x, a); emptyHand(x, b); const g1 = x.toHand(x.g, a.id, 'Golem'), i1 = x.toHand(x.g, b.id, 'Ping');
  x.toHand(x.g, a.id, 'Bear'); x.toHand(x.g, b.id, 'Bear'); const k = fresh(x, a, 'Kefka, Court Mage // Kefka, Ruler of Ruin') || field(x, a, 'Kefka, Court Mage')[0];
  for (let i = 0; i < 2; i++) x.say(q(x).pid === a.id ? g1 : i1); assert.equal(hand(x, a), 1 + 3); assert.equal(hand(x, b), 1); // artifact, creature, instant
  const n = x.g.zones.battlefield.filter((u) => x.o(u).controller === b.id).length, kf = k || field(x, a, 'Kefka, Court Mage')[0]; use(x, a, kf, /^\{8\}/); if (q(x)) x.say(q(x).options[0].value);
  assert.equal(x.g.zones.battlefield.filter((u) => x.o(u).controller === b.id).length, n - 1); assert.equal(x.ch(kf).name, 'Kefka, Ruler of Ruin');
  assert.deepEqual(swing(x, a, 'Leech', { targets: [b.id] }), [2]);
  nextTurn(x); step(x, 'main1'); assert.deepEqual(swing(x, b, 'Leech', { targets: [b.id] }, [a]), [0]);
});

test('Ancient Bronze Dragon: counters for the roll on up to two creatures', () => {
  const x = start(['Ancient Bronze Dragon']), { a, b } = x, d = ready(x, x.on(a, 'Ancient Bronze Dragon')), m = x.on(a, 'Bear');
  x.fight(a, [d], b, []); x.say(d, m); const n = x.g.lastRoll.result; assert.ok(n >= 1); assert.deepEqual([x.plus(d), x.plus(m)], [n, n]);
});

test('Jumbo Cactuar: ten thousand needles', () => {
  const x = start(['Jumbo Cactuar']), { a, b } = x, u = ready(x, x.on(a, 'Jumbo Cactuar')); x.attack(a, [u], b); assert.equal(x.ch(u).power, 10000);
});

test('Zenith Chronicler: the others draw for the first multicolored spell each turn', () => {
  const x = start(['Zenith Chronicler'], { n: 3 }), { a, b, g } = x, c = g.players[2]; x.on(a, 'Zenith Chronicler');
  assert.deepEqual(['Peek', 'Pair', 'Pair'].map((n) => swing(x, b, n, {}, [a, b, c])), [[0, 0, 0], [1, 0, 1], [0, 0, 0]]);
});

test('Anzrag: it must be blocked', () => {
  const x = start(['Anzrag, the Quake-Mole']), { a, b, g } = x, z = ready(x, x.on(a, 'Anzrag, the Quake-Mole')), d = x.on(b, 'Bear'); use(x, a, z, /must be blocked/);
  x.attack(a, [z], b); stops(x, () => act(x, b, { type: 'declareBlockers' }), /block/); act(x, b, { type: 'block', uid: d, attacker: z }); act(x, b, { type: 'declareBlockers' });
  x.o(z).tapped = false; for (let i = 0; i < 10 && !(g.turn.step === 'attackers'); i++) { if (!g.priority) g.act(a.id, { type: 'nextStep' }); x.s(); } assert.equal(g.turn.step, 'attackers'); // the additional combat
});

test('Gandalf the White: legends and artifacts at any time, and their comings and goings count twice', () => {
  const x = start(['Gandalf the White']), { a, b } = x; x.on(a, 'Gandalf the White'); nextTurn(x); assert.equal(x.g.turn.active, b.id);
  for (const n of ['Relic', 'Hero', 'Golem']) assert.ok(!canCast(x, a, x.toHand(x.g, a.id, n)).late, n); assert.ok(canCast(x, a, x.toHand(x.g, a.id, 'Bear')).late);
  const own = x.on(a, 'Belladonna Test'); let was = life(x, a); fresh(x, a, 'Hero'); assert.equal(life(x, a), was + 2); was = life(x, a); fresh(x, a, 'Bear'); assert.equal(life(x, a), was + 1);
  was = life(x, a); kill(x, a, field(x, a, 'Hero')[0]); assert.equal(life(x, a), was + 20); was = life(x, a); kill(x, a, field(x, a, 'Bear')[0]); assert.equal(life(x, a), was + 10); assert.ok(own);
});

test('Gilded Drake: an exchange, or it is sacrificed', () => {
  const x = start(['Gilded Drake']), { a, b } = x, t = x.on(b, 'Titan'); fresh(x, a, 'Gilded Drake'); x.say(t); assert.equal(x.o(t).controller, a.id); assert.equal(field(x, b, 'Gilded Drake').length, 1);
  const t2 = x.on(b, 'Giant'); fresh(x, a, 'Gilded Drake'); x.say(); assert.equal(field(x, a, 'Gilded Drake').length, 0); assert.ok(names(x, a, 'graveyard').includes('Gilded Drake')); assert.equal(x.o(t2).controller, b.id);
  for (const u of [...field(x, b, 'Giant'), ...field(x, b, 'Gilded Drake')]) kill(x, b, u); fresh(x, a, 'Gilded Drake'); assert.equal(field(x, a, 'Gilded Drake').length, 0);
});

test('Gilded Drake: its target gone, it is still sacrificed', () => {
  const x = start(['Gilded Drake']), { a, b, g } = x, t = x.on(b, 'Bear'); x.on(b, 'Giant'); const u = x.toHand(g, a.id, 'Gilded Drake'); g.act(a.id, { type: 'move', uid: u, to: 'battlefield', free: true });
  const c = g.choices[0]; g.act(c.pid, { type: 'choose', id: c.id, values: [t] }); assert.ok(g.zones.stack.length); g.act(b.id, { type: 'move', uid: t, to: 'graveyard' }); x.s(); assert.equal(field(x, a, 'Gilded Drake').length, 0);
});

test('Rampaging Ferocidon: no life gained, and damage for each other creature', () => {
  const x = start(['Rampaging Ferocidon']), { a, b } = x; x.on(a, 'Rampaging Ferocidon'); const wa = life(x, a), wb = life(x, b); x.play(b, 'Heal'); assert.equal(life(x, b), wb); fresh(x, b, 'Bear'); fresh(x, a, 'Bear'); assert.deepEqual([life(x, a), life(x, b)], [wa - 1, wb - 1]);
});

test('Nalfeshnee: a spell from exile is copied; a permanent’s copy is hasty and short-lived', () => {
  const x = start(['Nalfeshnee']), { a, b } = x; x.on(a, 'Nalfeshnee');
  const free = (n) => { const u = x.toHand(x.g, a.id, n), { obj } = moveObject(x.g, x.o(u), 'exile', { by: null }); obj.playableBy = { pid: a.id, turn: x.g.turn.number, free: true }; return obj.uid; };
  const was = life(x, b); act(x, a, { type: 'cast', uid: free('Ping'), targets: [b.id] }); if (q(x)) x.say(b.id); assert.equal(life(x, b), was - 4);
  act(x, a, { type: 'cast', uid: free('Giant') }); const all = field(x, a, 'Giant'); assert.equal(all.length, 2); const t = all.find((u) => x.o(u).token); assert.ok(t && x.ch(t).keywords.has('haste')); assert.ok(!x.ch(all.find((u) => u !== t)).keywords.has('haste'));
  x.play(a, 'Bear'); assert.equal(field(x, a, 'Bear').length, 1); step(x, 'end'); assert.equal(field(x, a, 'Giant').length, 1);
});

test('Kaervek: an opponent’s spell hurts for its mana value', () => {
  const x = start(['Kaervek the Merciless']), { a, b } = x; x.on(a, 'Kaervek the Merciless'); nextTurn(x); step(x, 'main1'); const was = life(x, b); x.play(b, 'Giant'); x.say(b.id); assert.equal(life(x, b), was - 5); x.play(a, 'Ping', { targets: [a.id] }); assert.equal(q(x), undefined);
});

test('Murkfiend Liege: green and blue creatures untap in other players’ untap steps', () => {
  const x = start(['Murkfiend Liege']), { a } = x; x.on(a, 'Murkfiend Liege'); const e = x.on(a, 'Green Elf'), b1 = x.on(a, 'Blue Bird'), z = x.on(a, 'Zed'); assert.deepEqual([e, b1, z].map((u) => x.ch(u).power), [2, 2, 2]);
  for (const u of [e, b1, z]) x.o(u).tapped = true; nextTurn(x); assert.deepEqual([e, b1, z].map((u) => !!x.o(u).tapped), [false, false, true]);
});

test('Fynn: two poison counters for a deathtouch hit', () => {
  const x = start(['Fynn, the Fangbearer']), { a, b } = x, f = ready(x, x.on(a, 'Fynn, the Fangbearer')), v = ready(x, x.on(a, 'Viper')), m = ready(x, x.on(a, 'Bear')); x.fight(a, [f, v, m], b, []); assert.equal(x.g.playerById(b.id).poison, 4);
});

test('Camellia: a Squirrel for Foods, and both ways to forage', () => {
  const x = start(['Camellia, the Seedmiser']), { a } = x, c = x.on(a, 'Camellia, the Seedmiser'), s = x.on(a, 'Squeak'); assert.ok(x.ch(s).keywords.has('menace')); x.play(a, 'Snack');
  use(x, a, c, /sacrifice a Food/, { sacrifice: toks(x, 'Food')[0].uid }); assert.equal(toks(x, 'Squirrel').length, 1); assert.equal(x.plus(s), 1); assert.equal(x.plus(c), 0);
  for (const u of [...x.mine(a, 'graveyard')]) moveObject(x.g, x.o(u), 'library', { by: null, quiet: true }); stops(x, () => use(x, a, c, /three cards/), /./); for (let i = 0; i < 3; i++) x.dead(a, 'Bear');
  use(x, a, c, /three cards/); assert.equal(x.plus(s), 2); assert.equal(x.mine(a, 'graveyard').length, 0); assert.equal(exiled(x, 'Bear').length, 3);
});

test('Caesar: a creature for two of three', () => {
  const x = start(["Caesar, Legion's Emperor"]), { a, b } = x, c = ready(x, x.on(a, "Caesar, Legion's Emperor")), m = x.on(a, 'Bear'); x.attack(a, [c], b); assert.ok(!q(x).options.some((o) => o.value === c)); x.say(m);
  assert.equal(q(x).min, 2); const was = life(x, b), h = hand(x, a); x.say('0', '2'); for (let i = 0; i < 3 && q(x); i++) x.say(q(x).options[0].value);
  const s = toks(x, 'Soldier'); assert.equal(s.length, 2); assert.ok(s.every((o) => o.tapped && o.attacking === b.id)); assert.ok(x.ch(s[0].uid).keywords.has('haste')); assert.equal(life(x, b), was - 2); assert.equal(hand(x, a), h);
});

test('Ethersworn Canonist: one nonartifact spell each, before it came too', () => {
  const x = start(['Ethersworn Canonist']), { a, b } = x; x.play(a, 'Peek'); x.on(b, 'Ethersworn Canonist'); const p = x.toHand(x.g, a.id, 'Peek'), g = x.toHand(x.g, a.id, 'Golem');
  assert.match(canCast(x, a, p).late || '', /nonartifact/); assert.ok(!canCast(x, a, g).late); act(x, a, { type: 'cast', uid: g }); assert.ok(!canCast(x, b, x.toHand(x.g, b.id, 'Peek')).late);
  mainOf(x, a); assert.ok(!canCast(x, a, x.toHand(x.g, a.id, 'Peek')).late);
});

test('Baylen: tokens for mana, a card, or counters', () => {
  const x = start(['Baylen, the Haymaker']), { a } = x, u = x.on(a, 'Baylen, the Haymaker'); x.on(a, 'Bear'); for (let i = 0; i < 3; i++) x.play(a, 'Crowd'); const up = () => toks(x, 'Soldier').filter((o) => !o.tapped).length; assert.equal(up(), 12);
  use(x, a, u, /one mana/); if (q(x)) x.say(q(x).options.at(-1).value); assert.equal(up(), 10); assert.equal(Object.values(pool(x, a)).reduce((n, v) => n + v, 0), 1);
  const h = hand(x, a); use(x, a, u, /Draw a card/); assert.equal(hand(x, a), h + 1); assert.equal(up(), 7); use(x, a, u, /three \+1/); assert.equal(up(), 3); assert.equal(x.plus(u), 3); assert.ok(x.ch(u).keywords.has('trample')); stops(x, () => use(x, a, u, /three \+1/), /tap 4/);
});

test('Thousand-Faced Shadow: from your hand and attacking, a copy of another attacker', () => {
  const x = start(['Thousand-Faced Shadow']), { a, b, g } = x, m = ready(x, x.on(a, 'Bear')), t = ready(x, x.on(a, 'Giant')); fresh(x, a, 'Thousand-Faced Shadow'); assert.equal(toks(x, 'Giant').length, 0);
  const u = x.toHand(g, a.id, 'Thousand-Faced Shadow'); x.attack(a, [m, t], b); act(x, b, { type: 'declareBlockers' }); use(x, a, u, /ninjutsu/i, { targets: [m] }); if (q(x)) x.say(t);
  const [o] = toks(x, 'Giant'); assert.ok(o?.tapped && o.attacking === b.id);
});

test('Blood Seeker: a life for each creature an opponent gets', () => {
  const x = start(['Blood Seeker']), { a, b } = x; x.on(a, 'Blood Seeker'); const was = life(x, b); fresh(x, b, 'Bear'); if (q(x)) x.say('yes'); assert.equal(life(x, b), was - 1); fresh(x, a, 'Bear'); assert.equal(q(x), undefined);
});

test('Genesis Hydra: a permanent from the top X cards, as it is cast', () => {
  const x = start(['Genesis Hydra']), { a } = x; top(x, a, 'Giant'); const r = top(x, a, 'Relic'); top(x, a, 'Isle'); top(x, a, 'Peek'); const u = x.toHand(x.g, a.id, 'Genesis Hydra'); act(x, a, { type: 'cast', uid: u, x: 4 });
  assert.deepEqual(q(x).options.map((o) => o.value), [r]); x.say(r); assert.equal(field(x, a, 'Relic').length, 1); assert.equal(x.plus(field(x, a, 'Genesis Hydra')[0]), 4);
});

test('Master of Dark Rites: {B}{B}{B} for Vampires, Clerics and Demons', () => {
  const x = start(['Master of Dark Rites'], { lands: 0 }), { a } = x, m = ready(x, x.on(a, 'Master of Dark Rites')), f = x.on(a, 'Bear'); use(x, a, m, /\{B\}\{B\}\{B\}/, { sacrifice: f }); assert.deepEqual(pool(x, a), { B: 3 });
  assert.equal(canCast(x, a, x.toHand(x.g, a.id, 'Priest')).ok, true); assert.ok(!canCast(x, a, x.toHand(x.g, a.id, 'Zed'))?.ok);
});

test('Fog Bank: no combat damage to it or from it', () => {
  const x = start(['Fog Bank']), { a, b } = x, f = x.on(b, 'Fog Bank'), g = ready(x, x.on(a, 'Giant')); const e = x.on(b, 'Fog Bank'); x.o(f).counters = { '+1/+1': 2 }; x.fight(a, [g], b, [[f, g]]);
  assert.equal(x.o(f).zone, 'battlefield'); assert.ok(!x.o(f).damage && !x.o(g).damage); x.play(a, 'Zap', { targets: [e] }); assert.equal(field(x, b, 'Fog Bank').length, 1); // other damage isn't prevented
});

// ---- artifacts ----
test('Beamtown Beatstick: a Treasure for a hit', () => {
  const x = start(['Beamtown Beatstick']), { a, b } = x, m = ready(x, x.on(a, 'Bear')), e = x.on(a, 'Beamtown Beatstick'); use(x, a, e, /Equip/, { targets: [m] }); assert.ok(x.ch(m).keywords.has('menace')); x.fight(a, [m], b, []); assert.equal(toks(x, 'Treasure').length, 1);
  const w = x.on(b, 'Walker'); mainOf(x, a); act(x, a, { type: 'nextStep', to: 'attackers' }); act(x, a, { type: 'attack', uid: m, at: w }); act(x, a, { type: 'declareAttackers' }); x.blocks = [b, []]; x.s(); x.hit(); assert.equal(x.o(w).counters.loyalty, 2); assert.equal(toks(x, 'Treasure').length, 1);
});

test('Urza’s Bauble: a look at a card, and one drawn next upkeep', () => {
  const x = start(["Urza's Bauble"]), { a, b } = x, u = x.on(a, "Urza's Bauble"); emptyHand(x, b); x.toHand(x.g, b.id, 'Titan'); use(x, a, u, /random/, { targets: [b.id] }); assert.match(q(x).prompt, /Titan/); assert.equal(q(x).pid, a.id); x.say('ok');
  emptyHand(x, a); nextTurn(x); assert.equal(x.g.turn.active, b.id); step(x, 'main1'); assert.equal(hand(x, a), 1);
});

test('Gauntlet of Power: bigger creatures of the color, and more from basic lands', () => {
  const x = start(['Gauntlet of Power'], { lands: 8 }), { a, b } = x; x.play(a, 'Gauntlet of Power', { color: 'G' }); const e = x.on(b, 'Green Elf'), r = x.on(a, 'Bear'); assert.deepEqual([x.ch(e).power, x.ch(r).power], [2, 2]);
  const w = x.on(b, 'Wood'), i = x.on(b, 'Isle'); act(x, b, { type: 'tap', uid: w, tap: true, mana: 'G' }); assert.deepEqual(pool(x, b), { G: 2 }); act(x, b, { type: 'tap', uid: i, tap: true, mana: 'U' }); assert.deepEqual(pool(x, b), { G: 2, U: 1 });
});

test('Folio of Fancies: no hand limit for anyone, and hands milled', () => {
  const x = start(['Folio of Fancies']), { a, b } = x, f = x.on(a, 'Folio of Fancies'); assert.deepEqual([a, b].map((p) => handLimit(x.g, p.id)), [Infinity, Infinity]);
  emptyHand(x, b); for (let i = 0; i < 3; i++) x.toHand(x.g, b.id, 'Bear'); const g = x.mine(b, 'graveyard').length; use(x, a, f, /mills/); assert.equal(x.mine(b, 'graveyard').length, g + 3);
  x.o(f).tapped = false; const h = [hand(x, a), hand(x, b)]; use(x, a, f, /draws X/, { x: 2 }); assert.deepEqual([hand(x, a), hand(x, b)], h.map((n) => n + 2));
});

test('Heroes’ Podium: legends count each other, and X cards deep for one more', () => {
  const x = start(["Heroes' Podium", 'Kaervek the Merciless']), { a } = x, p = x.on(a, "Heroes' Podium"), h1 = x.on(a, 'Hero'); assert.equal(x.ch(h1).power, 2); const k1 = x.on(a, 'Kaervek the Merciless'); assert.deepEqual([x.ch(h1).power, x.ch(k1).power], [3, 6]); const k = top(x, a, 'Hero'); top(x, a, 'Relic'); top(x, a, 'Bear');
  use(x, a, p, /top X/, { x: 3 }); assert.deepEqual(q(x).options.map((o) => o.value), [k]); x.say(k); assert.ok(names(x, a, 'hand').includes('Hero'));
});

test('Sundial of the Infinite: the turn ends, in your turn only', () => {
  const x = start(['Sundial of the Infinite']), { a, b, g } = x, s = x.on(a, 'Sundial of the Infinite'), m = x.on(a, 'Bear'); x.play(a, 'Bulk', { targets: [m] }); emptyHand(x, a); use(x, a, s, /End the turn/); for (let i = 0; i < 4 && g.turn.active === a.id; i++) { if (!g.priority) g.act(a.id, { type: 'nextStep' }); x.s(); }
  assert.equal(g.turn.active, b.id); x.o(s).tapped = false; stops(x, () => use(x, a, s, /End the turn/), /your turn/);
});

test('Cosmos Elixir: life, or a card when you are above where you began', () => {
  const x = start(['Cosmos Elixir']), { a } = x; x.on(a, 'Cosmos Elixir'); const l = x.g.mode?.life ?? 20; x.g.playerById(a.id).life = l; let h = hand(x, a); step(x, 'end'); assert.equal(life(x, a), l + 2); assert.equal(hand(x, a), h);
  mainOf(x, a); h = hand(x, a); step(x, 'end'); assert.equal(life(x, a), l + 2); assert.equal(hand(x, a), h + 1);
});

// ---- enchantments ----
test('Fated Firepower: X more from everything of yours, to opponents', () => {
  const x = start(['Fated Firepower']), { a, b } = x; act(x, a, { type: 'cast', uid: x.toHand(x.g, a.id, 'Fated Firepower'), x: 3 }); let was = life(x, b); x.play(a, 'Ping', { targets: [b.id] }); assert.equal(life(x, b), was - 5); was = life(x, a); x.play(a, 'Ping', { targets: [a.id] }); assert.equal(life(x, a), was - 2);
  const m = ready(x, x.on(a, 'Bear')); was = life(x, b); x.fight(a, [m], b, []); assert.equal(life(x, b), was - 5);
});

test('Roiling Vortex: 1 each upkeep, 5 for a free spell, and no life for opponents', () => {
  const x = start(['Roiling Vortex']), { a, b } = x, v = x.on(a, 'Roiling Vortex'); let wa = life(x, a), wb = life(x, b); x.play(b, 'Free'); assert.equal(life(x, b), wb + 1 - 5); x.play(b, 'Heal'); assert.equal(life(x, b), wb - 1);
  use(x, a, v, /gain life/); wb = life(x, b); x.play(b, 'Heal'); assert.equal(life(x, b), wb); x.play(a, 'Heal'); assert.equal(life(x, a), wa + 3); wa = life(x, a); nextTurn(x); step(x, 'main1'); assert.equal(life(x, b), wb - 1); assert.equal(life(x, a), wa); x.play(b, 'Heal'); assert.equal(life(x, b), wb + 2);
});

test('Cunning Rhetoric: an attacker’s top card is yours to play', () => {
  const x = start(['Cunning Rhetoric']), { a, b } = x; x.on(a, 'Cunning Rhetoric'); const m = ready(x, x.on(b, 'Bear')), m2 = ready(x, x.on(b, 'Bear')); nextTurn(x); step(x, 'main1'); top(x, b, 'Seer'); x.attack(b, [m, m2], a);
  const [s] = exiled(x, 'Seer'); assert.ok(s); assert.equal(s.playableBy.pid, a.id); mainOf(x, a); assert.equal(canCast(x, a, s.uid).ok, true); act(x, a, { type: 'cast', uid: s.uid }); assert.equal(field(x, a, 'Seer').length, 1);
});

test('Estrid’s Invocation: a copy of an enchantment, and of another one next upkeep', () => {
  const x = start(["Estrid's Invocation"]), { a } = x, g = x.on(a, 'Glow'), r = x.on(a, 'Rot'); x.play(a, "Estrid's Invocation", { copy: g }); const e = field(x, a, 'Glow').find((u) => u !== g); assert.ok(e); nextTurn(x);
  for (let i = 0; i < 60 && !(q(x) && x.g.turn.active === a.id); i++) { if (!x.g.priority && !(x.g.turn.step === 'cleanup' && hand(x, { id: x.g.turn.active }) > 7)) x.g.act(x.g.turn.active, { type: 'nextStep' }); else nextTurn(x); x.s(); }
  x.say(r); assert.equal(field(x, a, 'Rot').length, 2); assert.equal(field(x, a, 'Glow').length, 1);
});

// ---- lands ----
test('Ugin’s Labyrinth: two mana while a big card is under it', () => {
  const x = start(["Ugin's Labyrinth"]), { a } = x; emptyHand(x, a); const t = x.toHand(x.g, a.id, 'Titan'); x.toHand(x.g, a.id, 'Golem'); const u = fresh(x, a, "Ugin's Labyrinth"); assert.deepEqual(q(x).options.map((o) => o.value), [t]); x.say(t);
  assert.deepEqual(makes(x, u), ['CC']); use(x, a, u, /Return/); assert.ok(names(x, a, 'hand').includes('Titan')); assert.deepEqual(makes(x, u), ['C']);
});

test('Leechridden Swamp: two black permanents first', () => {
  const x = start(['Leechridden Swamp']), { a, b } = x, u = x.on(a, 'Leechridden Swamp'); x.o(u).tapped = false; x.on(a, 'Zed'); stops(x, () => use(x, a, u, /loses 1/), /two black/); x.on(a, 'Rot'); const was = life(x, b); use(x, a, u, /loses 1/); assert.equal(life(x, b), was - 1);
});

test('Boseiju: 2 life for a spell that can’t be countered', () => {
  const x = start(['Boseiju, Who Shelters All'], { lands: 2 }), { a, b, g } = x, u = x.on(a, 'Boseiju, Who Shelters All'); assert.ok(x.o(u).tapped); x.o(u).tapped = false; let was = life(x, a);
  const try1 = (n, land) => { const c = x.toHand(g, a.id, n); if (land) { act(x, a, { type: 'tap', uid: u, tap: true, mana: 'C' }); } g.act(a.id, { type: 'cast', uid: c }); return g.zones.stack.at(-1); };
  const s = try1('Study', false); assert.ok(!x.o(s).cantCounter); x.s(); const r = x.toHand(g, a.id, 'Dig Two'); act(x, a, { type: 'tap', uid: u, tap: true, mana: 'C' }); assert.equal(life(x, a), was - 2);
  g.act(a.id, { type: 'cast', uid: r }); assert.equal(x.o(g.zones.stack.at(-1)).cantCounter, true); x.play(b, 'Nope', { targets: [g.zones.stack.at(-1)] }); was = 0; assert.ok(!names(x, a, 'graveyard').includes('Nope'));
});

test('Volatile Fault: their land for a basic, and a Treasure for you', () => {
  const x = start(['Volatile Fault']), { a, b } = x, f = x.on(a, 'Volatile Fault'), t = x.on(b, 'Gem'), w = x.on(b, 'Wood'); stops(x, () => use(x, a, f, /Destroy/, { targets: [w] }), /target/i); use(x, a, f, /Destroy/, { targets: [t] });
  assert.equal(q(x).pid, b.id); x.say('yes'); const i = q(x).options.find((o) => o.label === 'Isle'); x.say(i.value); assert.equal(field(x, b, 'Isle').length, 1); assert.ok(!x.o(field(x, b, 'Isle')[0]).tapped); assert.equal(field(x, b, 'Gem').length, 0); assert.equal(toks(x, 'Treasure').length, 1); assert.equal(toks(x, 'Treasure')[0].controller, a.id);
});

// ---- instants and sorceries ----
test('Momentous Fall and Sacrifice: what the creature was worth', () => {
  const x = start(['Momentous Fall', 'Sacrifice'], { lands: 14 }), { a } = x, r = x.on(a, 'Rex'), t = x.on(a, 'Giant'); const was = life(x, a);
  assert.deepEqual(swing(x, a, 'Momentous Fall', { sacrifice: r }), [-1 + 4]); assert.equal(life(x, a), was + 3); x.play(a, 'Sacrifice', { sacrifice: t }); assert.equal(pool(x, a).B, 5);
});

test('Germination Practicum and Decorum Dissertation: what they do, and again each turn', () => {
  const x = start(['Germination Practicum', 'Decorum Dissertation'], { lands: 14 }), { a, b } = x, m = x.on(a, 'Bear'), o = x.on(b, 'Bear'); x.play(a, 'Germination Practicum'); assert.deepEqual([x.plus(m), x.plus(o)], [2, 0]); assert.equal(exiled(x, 'Germination Practicum').length, 1);
  const h = hand(x, b), was = life(x, b); x.play(a, 'Decorum Dissertation', { targets: [b.id] }); assert.equal(hand(x, b), h + 2); assert.equal(life(x, b), was - 2); mainOf(x, a);
  const [d] = exiled(x, 'Decorum Dissertation'), w2 = life(x, b); assert.equal(canCast(x, a, d.uid).ok, true); act(x, a, { type: 'cast', uid: d.uid, targets: [b.id] }); assert.equal(life(x, b), w2 - 2); assert.equal(exiled(x, 'Decorum Dissertation').length, 1);
});

test('Final Parting: one to hand, one to the graveyard', () => {
  const x = start(['Final Parting']), { a } = x; emptyHand(x, a); x.play(a, 'Final Parting'); const all = q(x).options, t = all.find((o) => o.label === 'Titan').value; x.say(t); x.say(q(x).options.find((o) => o.label === 'Giant').value); assert.ok(names(x, a, 'hand').includes('Titan')); assert.ok(names(x, a, 'graveyard').includes('Giant'));
});

test('Prologue to Phyresis: poison for all of them', () => {
  const x = start(['Prologue to Phyresis'], { n: 3 }), { a, g } = x; assert.deepEqual(swing(x, a, 'Prologue to Phyresis'), [0]); assert.deepEqual(g.players.map((p) => p.poison || 0), [0, 1, 1]);
});

test('Fangs of Kalonia: one more, then twice as many; overloaded, on all of yours', () => {
  const x = start(['Fangs of Kalonia']), { a, b } = x, m = x.on(a, 'Bear'), e = x.on(a, 'Elf Mite'), f = x.on(b, 'Bear'); x.play(a, 'Bulk', { targets: [m] }); x.play(a, 'Fangs of Kalonia', { targets: [m] }); assert.equal(x.plus(m), 6);
  x.play(a, 'Fangs of Kalonia', { alt: 'overload' }); assert.deepEqual([x.plus(m), x.plus(e), x.plus(f)], [14, 2, 0]);
});

test('Artifact Mutation: as many Saprolings as it cost', () => {
  const x = start(['Artifact Mutation']), { a, b } = x, g = x.on(b, 'Golem'); x.play(a, 'Artifact Mutation', { targets: [g] }); assert.equal(field(x, b, 'Golem').length, 0); assert.equal(toks(x, 'Saproling').length, 2); assert.equal(toks(x, 'Saproling')[0].controller, a.id);
});

test('Primevals’ Glorious Rebirth and Ascend from Avernus: back from the graveyard', () => {
  const x = start(["Primevals' Glorious Rebirth", 'Ascend from Avernus'], { lands: 20 }), { a } = x; for (const n of ['Relic', 'Hero', 'Bear', 'Giant', 'Walker', 'Glow']) x.dead(a, n); assert.match(canCast(x, a, x.toHand(x.g, a.id, "Primevals' Glorious Rebirth")).late || '', /legendary/); const l = x.on(a, 'Hero');
  x.play(a, "Primevals' Glorious Rebirth"); if (q(x)) x.say(q(x).options[0].value); assert.equal(field(x, a, 'Relic').length, 1); assert.equal(field(x, a, 'Bear').length, 0); assert.ok(l);
  act(x, a, { type: 'cast', uid: x.toHand(x.g, a.id, 'Ascend from Avernus'), x: 3 }); assert.deepEqual(['Bear', 'Walker', 'Giant', 'Glow'].map((n) => field(x, a, n).length), [1, 1, 0, 0]); assert.equal(exiled(x, 'Ascend from Avernus').length, 1);
});

test('Step Through: two creatures, or a Wizard', () => {
  const x = start(['Step Through']), { a, b } = x, m = x.on(b, 'Bear'), g = x.on(a, 'Giant'); x.play(a, 'Step Through', { targets: [m, g] }); assert.deepEqual([field(x, b, 'Bear').length, field(x, a, 'Giant').length], [0, 0]);
  const u = x.toHand(x.g, a.id, 'Step Through'); use(x, a, u, /Wizardcycling/); assert.ok(q(x).options.every((o) => ['Seer', 'Mage'].includes(o.label))); x.say(q(x).options[0].value); assert.ok(names(x, a, 'hand').some((n) => ['Seer', 'Mage'].includes(n)));
});

test('Teferi’s Time Twist: gone until the end step, and a creature comes back bigger', () => {
  const x = start(["Teferi's Time Twist"]), { a } = x, m = x.on(a, 'Bear'), r = x.on(a, 'Rock'); for (const u of [m, r]) x.play(a, "Teferi's Time Twist", { targets: [u] }); assert.equal(field(x, a, 'Bear').length, 0); step(x, 'end'); assert.equal(x.plus(field(x, a, 'Bear')[0]), 1); assert.equal(x.plus(field(x, a, 'Rock')[0]), 0);
});

test('Mana Sculpt: with a Wizard, what they spent comes to you', () => {
  for (const wiz of [true, false]) {
    const x = start(['Mana Sculpt']), { a, b, g } = x; if (wiz) x.on(a, 'Seer'); nextTurn(x); step(x, 'main1'); const u = x.toHand(g, b.id, 'Giant'); g.act(b.id, { type: 'cast', uid: u }); x.play(a, 'Mana Sculpt', { targets: [g.zones.stack.at(-1)] }); assert.equal(field(x, b, 'Giant').length, 0);
    mainOf(x, a); assert.equal(pool(x, a).C || 0, wiz ? 5 : 0);
  }
});

test('Reckless Handling: an artifact discarded burns', () => {
  const x = start(['Reckless Handling']), { a, b } = x; emptyHand(x, a); const was = life(x, b); x.play(a, 'Reckless Handling'); x.say(q(x).options.find((o) => o.label === 'Golem').value); assert.equal(hand(x, a), 0); assert.equal(life(x, b), was - 2);
  emptyHand(x, a); x.toHand(x.g, a.id, 'Reckless Handling'); x.play(a, 'Reckless Handling'); x.say(); assert.equal(life(x, b), was - 2);
});

test('Spectacular Showdown: double strike for good, and goaded', () => {
  const x = start(['Spectacular Showdown'], { lands: 14 }), { a, b } = x, m = x.on(b, 'Bear'), g = x.on(b, 'Giant'); x.play(a, 'Spectacular Showdown', { targets: [m] }); assert.ok(x.ch(m).keywords.has('double strike')); assert.deepEqual(goadersOf(x.g, x.o(m)), [a.id]); assert.deepEqual(goadersOf(x.g, x.o(g)), []);
  x.play(a, 'Spectacular Showdown', { alt: 'overload' }); assert.ok(x.ch(g).keywords.has('double strike')); assert.deepEqual(goadersOf(x.g, x.o(g)), [a.id]);
});

test('Traumatize: half a library', () => { const x = start(['Traumatize']), { a, b } = x, n = x.mine(b, 'library').length; x.play(a, 'Traumatize', { targets: [b.id] }); assert.equal(x.mine(b, 'library').length, Math.ceil(n / 2)); });

test('Twinferno: a copied spell, or double strike', () => {
  const x = start(['Twinferno']), { a, b } = x, m = x.on(a, 'Bear'), was = life(x, b); x.play(a, 'Twinferno', { modes: [1], targets: [[m]] }); assert.ok(x.ch(m).keywords.has('double strike')); x.play(a, 'Twinferno', { modes: [0] }); x.play(a, 'Ping', { targets: [b.id] }); if (q(x)) x.say(b.id); assert.equal(life(x, b), was - 4); x.play(a, 'Ping', { targets: [b.id] }); assert.equal(life(x, b), was - 6);
});

test('Bloodsoaked Insight: cheaper for lost life, and three cards until the end of your next turn', () => {
  const x = start(['Bloodsoaked Insight'], { lands: 14 }), { a, b } = x, u = x.toHand(x.g, a.id, 'Bloodsoaked Insight // Sanguine Morass'); x.play(a, 'Ping', { targets: [b.id] }); assert.match(canCast(x, a, u).cost, /\{3\}/); top(x, b, 'Seer'); top(x, b, 'Isle'); top(x, b, 'Hero');
  act(x, a, { type: 'cast', uid: u, face: 0, targets: [b.id] }); const [s] = exiled(x, 'Seer'), [h] = exiled(x, 'Hero'); assert.ok(s && h && exiled(x, 'Isle').length); act(x, a, { type: 'cast', uid: s.uid }); assert.equal(field(x, a, 'Seer').length, 1); mainOf(x, a); assert.equal(canCast(x, a, h.uid).ok, true); nextTurn(x); assert.ok(!canCast(x, a, h.uid));
});
