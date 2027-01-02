// The most-played cards of the 60-card formats (batch F): each card of cards/scripts-batch-f.js, with its real text.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { widenTable } from './widen-table.js';
import { twoFaced } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';
import { castableFor, manaSources } from '../server/game/mana.js';
import { moveObject, drawCards } from '../server/game/zones.js';
import { cantAttack } from '../server/game/combat.js';
import { matches } from '../server/game/targets-filter.js';
import { BATCH_F_SCRIPTS } from '../server/cards/scripts-batch-f.js';

// [name, cost, type, text, power/toughness, keywords]
const REAL = [
  ["Consign to Memory","{U}","Instant","Replicate {1} (When you cast this spell, copy it for each time you paid its replicate cost. You may choose new targets for the copies.)\nCounter target triggered ability or colorless spell.","",["Replicate"]],
  ["Quantum Riddler","{3}{U}{U}","Creature — Sphinx","Flying\nWhen this creature enters, draw a card.\nAs long as you have one or fewer cards in hand, if you would draw one or more cards, you draw that many cards plus one instead.\nWarp {1}{U}","4/6",["Flying","Warp"]],
  ["Wrath of the Skies","{X}{W}{W}","Sorcery","You get X {E} (energy counters), then you may pay any amount of {E}. Destroy each artifact, creature, and enchantment with mana value less than or equal to the amount of {E} paid this way.","",[]],
  ["Strategic Betrayal","{1}{B}","Sorcery","Target opponent exiles a creature they control and their graveyard.","",[]],
  ["Hydroblast","{U}","Instant","Choose one —\n• Counter target spell if it's red.\n• Destroy target permanent if it's red.","",[]],
  ["Prismatic Ending","{X}{W}","Sorcery","Converge — Exile target nonland permanent if its mana value is less than or equal to the number of colors of mana spent to cast this spell.","",["Converge"]],
  ["Disruptor Flute","{2}","Artifact","Flash\nAs this artifact enters, choose a card name.\nSpells with the chosen name cost {3} more to cast.\nActivated abilities of sources with the chosen name can't be activated unless they're mana abilities.","",["Flash"]],
  ["Leyline of the Void","{2}{B}{B}","Enchantment","If this card is in your opening hand, you may begin the game with it on the battlefield.\nIf a card would be put into an opponent's graveyard from anywhere, exile it instead.","",[]],
  ["Pithing Needle","{1}","Artifact","As this artifact enters, choose a card name.\nActivated abilities of sources with the chosen name can't be activated unless they're mana abilities.","",[]],
  ["Fire Magic","{R}","Instant","Tiered (Choose one additional cost.)\n• Fire — {0} — Fire Magic deals 1 damage to each creature.\n• Fira — {2} — Fire Magic deals 2 damage to each creature.\n• Firaga — {5} — Fire Magic deals 3 damage to each creature.","",["Fire","Firaga","Fira","Tiered"]],
  ["Thraben Charm","{1}{W}","Instant","Choose one —\n• Thraben Charm deals damage equal to twice the number of creatures you control to target creature.\n• Destroy target enchantment.\n• Exile any number of target players' graveyards.","",[]],
  ["Torch the Tower","{R}","Instant","Bargain (You may sacrifice an artifact, enchantment, or token as you cast this spell.)\nTorch the Tower deals 2 damage to target creature or planeswalker. If this spell was bargained, instead it deals 3 damage to that permanent and you scry 1.\nIf a permanent dealt damage by Torch the Tower would die this turn, exile it instead.","",["Bargain","Scry"]],
  ["Salt Vampire","{1}{B}","Creature — Vampire Shapeshifter","Lifelink\nWhen this creature enters, look at target opponent's hand. You may choose a nonland card from it. If you do, that player exiles that card, then draws a card.","2/2",["Lifelink"]],
  ["Ghost Vacuum","{1}","Artifact","{T}: Exile target card from a graveyard.\n{6}, {T}, Sacrifice this artifact: Put each creature card exiled with this artifact onto the battlefield under your control with a flying counter on it. Each of them is a 1/1 Spirit in addition to its other types. Activate only as a sorcery.","",[]],
  ["Damping Sphere","{2}","Artifact","If a land is tapped for two or more mana, it produces {C} instead of any other type and amount.\nEach spell a player casts costs {1} more to cast for each other spell that player has cast this turn.","",[]],
  ["Relic of Progenitus","{1}","Artifact","{T}: Target player exiles a card from their graveyard.\n{1}, Exile this artifact: Exile all graveyards. Draw a card.","",[]],
  ["Atraxa, Grand Unifier","{3}{G}{W}{U}{B}","Legendary Creature — Phyrexian Angel","Flying, vigilance, deathtouch, lifelink\nWhen Atraxa enters, reveal the top ten cards of your library. For each card type, you may put a card of that type from among the revealed cards into your hand. Put the rest on the bottom of your library in a random order. (Artifact, battle, creature, enchantment, instant, land, planeswalker, and sorcery are card types.)","7/7",["Deathtouch","Flying","Lifelink","Vigilance"]],
  ["Surgical Extraction","{B/P}","Instant","({B/P} can be paid with either {B} or 2 life.)\nChoose target card in a graveyard other than a basic land card. Search its owner's graveyard, hand, and library for any number of cards with the same name as that card and exile them. Then that player shuffles.","",[]],
  ["Containment Priest","{1}{W}","Creature — Human Cleric","Flash\nIf a nontoken creature would enter and it wasn't cast, exile it instead.","2/2",["Flash"]],
  ["Thor, God of Thunder","{3}{R}{R}","Legendary Creature — God Warrior Hero","Flying\nWhen Thor enters, exile target Equipment, instant, or sorcery card from your graveyard. Until the end of your next turn, you may play that card.\nWhenever you cast a noncreature spell, Thor deals damage equal to that spell's mana value to any target.","5/5",["Flying"]],
  ["Engineered Explosives","{X}","Artifact","Sunburst (This artifact enters with a charge counter on it for each color of mana spent to cast it.)\n{2}, Sacrifice this artifact: Destroy each nonland permanent with mana value equal to the number of charge counters on this artifact.","",["Sunburst"]],
  ["Chalice of the Void","{X}{X}","Artifact","This artifact enters with X charge counters on it.\nWhenever a player casts a spell with mana value equal to the number of charge counters on this artifact, counter that spell.","",[]],
  ["Great Hall of the Biblioplex","","Land","{T}: Add {C}.\n{T}, Pay 1 life: Add one mana of any color. Spend this mana only to cast an instant or sorcery spell.\n{5}: If this land isn't a creature, it becomes a 2/4 Wizard creature with \"Whenever you cast an instant or sorcery spell, this creature gets +1/+0 until end of turn.\" It's still a land.","",[]],
  ["Faerie Macabre","{1}{B}{B}","Creature — Faerie Rogue","Flying\nDiscard this card: Exile up to two target cards from graveyards.","2/2",["Flying"]],
  ["Torpor Orb","{2}","Artifact","Creatures entering don't cause abilities to trigger.","",[]],
  ["Dark Matter Manipulator","{B}","Creature — Human Warlock","When this creature enters, mill three cards.\nThis creature gets +2/+0 for every seven cards in your graveyard.","1/2",["Mill"]],
  ["Campfire","{1}","Artifact","{1}, {T}: You gain 2 life.\n{2}, {T}, Exile this artifact: Put all commanders you own from the command zone and from your graveyard into your hand. Then shuffle your graveyard into your library.","",[]],
  ["Sneaky Snacker","{U}{B}","Creature — Faerie Rogue","Flying\nWhen you draw your third card in a turn, return this card from your graveyard to the battlefield tapped.","2/1",["Flying"]],
  ["Trinisphere","{3}","Artifact","As long as this artifact is untapped, each spell that would cost less than three mana to cast costs three mana to cast. (Additional mana in the cost may be paid with any color of mana or colorless mana. For example, a spell that would cost {1}{B} to cast costs {2}{B} to cast instead.)","",[]],
  ["Moonshadow","{B}","Creature — Elemental","Menace\nThis creature enters with six -1/-1 counters on it.\nWhenever one or more permanent cards are put into your graveyard from anywhere while this creature has a -1/-1 counter on it, remove a -1/-1 counter from this creature.","7/7",["Menace"]],
  ["Practiced Offense","{2}{W}","Sorcery","Put a +1/+1 counter on each creature target player controls. Target creature gains your choice of double strike or lifelink until end of turn.\nFlashback {1}{W} (You may cast this card from your graveyard for its flashback cost. Then exile it.)","",["Flashback"]],
  ["Sunspine Lynx","{2}{R}{R}","Creature — Elemental Cat","Players can't gain life.\nDamage can't be prevented.\nWhen this creature enters, it deals damage to each player equal to the number of nonbasic lands that player controls.","5/4",[]],
  ["Captain James T. Kirk","{2}{R}","Legendary Creature — Human Officer","Whenever Captain Kirk enters or attacks, choose one. If you have no cards in hand, choose one or more instead.\n• Discard a card, then draw a card.\n• Create a 1/1 red Officer creature token.\n• Creatures you control get +1/+0 until end of turn.","2/2",[]],
  ["Obsidian Charmaw","{3}{R}{R}","Creature — Dragon","This spell costs {1} less to cast for each land your opponents control that could produce {C}.\nFlying\nWhen this creature enters, destroy target nonbasic land an opponent controls.","4/4",["Flying"]],
  ["Murktide Regent","{5}{U}{U}","Creature — Dragon","Delve (Each card you exile from your graveyard while casting this spell pays for {1}.)\nFlying\nThis creature enters with a +1/+1 counter on it for each instant and sorcery card exiled with it.\nWhenever an instant or sorcery card leaves your graveyard, put a +1/+1 counter on this creature.","3/3",["Flying","Delve"]],
  ["Extract a Confession","{1}{B}","Sorcery","As an additional cost to cast this spell, you may collect evidence 6. (Exile cards with total mana value 6 or greater from your graveyard.)\nEach opponent sacrifices a creature of their choice. If evidence was collected, instead each opponent sacrifices a creature with the greatest power among creatures they control.","",["Collect evidence"]],
  ["Flow State","{1}{U}","Sorcery","Look at the top three cards of your library. Put one of them into your hand and the rest on the bottom of your library in any order. If there is an instant card and a sorcery card in your graveyard, instead put two of them into your hand and the rest on the bottom of your library in any order.","",[]],
  ["Meltdown","{X}{R}","Sorcery","Destroy each artifact with mana value X or less.","",[]],
  ["Consult the Star Charts","{1}{U}","Instant","Kicker {1}{U} (You may pay an additional {1}{U} as you cast this spell.)\nLook at the top X cards of your library, where X is the number of lands you control. Put one of those cards into your hand. If this spell was kicked, put two of those cards into your hand instead. Put the rest on the bottom of your library in a random order.","",["Kicker"]],
  ["Guiding Hydra","{X}{W}","Creature — Hydra Horror","This creature enters with X +1/+1 counters on it.\nAt the beginning of combat on your turn, you may remove a +1/+1 counter from this creature. If you do, put a +1/+1 counter on each other creature you control.","1/0",[]],
  ["Galvanic Discharge","{R}","Instant","Choose target creature or planeswalker. You get {E}{E}{E} (three energy counters), then you may pay any amount of {E}. Galvanic Discharge deals that much damage to that permanent.","",[]],
  ["Sanctifier en-Vec","{W}{W}","Creature — Human Cleric","Protection from black and from red\nWhen this creature enters, exile all cards that are black or red from all graveyards.\nIf a black or red permanent, spell, or card not on the battlefield would be put into a graveyard, exile it instead.","2/2",["Protection"]],
  ["Ensnaring Bridge","{3}","Artifact","Creatures with power greater than the number of cards in your hand can't attack.","",[]],
  ["Plunder the Trollshaws","{1}{U}","Instant","Draw a card. If this spell was cast from a graveyard, draw two cards instead.\nFlashback {3}{U} (You may cast this card from your graveyard for its flashback cost. Then exile it.)","",["Flashback"]],
  ["The Wondrous Wasp","{1}{U}","Legendary Creature — Human Hero","Flash\nFlying\nWasp's Sting — When The Wondrous Wasp enters, tap up to one target creature. It loses all abilities for as long as The Wondrous Wasp remains on the battlefield.","2/1",["Flying","Wasp's Sting","Flash"]],
  ["Kaito, Bane of Nightmares","{2}{U}{B}","Legendary Planeswalker — Kaito","Ninjutsu {1}{U}{B} ({1}{U}{B}, Return an unblocked attacker you control to hand: Put this card onto the battlefield from your hand tapped and attacking.)\nDuring your turn, as long as Kaito has one or more loyalty counters on him, he's a 3/4 Ninja creature and has hexproof.\n+1: You get an emblem with \"Ninjas you control get +1/+1.\"\n0: Surveil 2. Then draw a card for each opponent who lost life this turn.\n−2: Tap target creature. Put two stun counters on it.","4",["Surveil","Ninjutsu"]],
  ["Arms of Hadar","{3}{B}","Sorcery","Creatures target player controls get -2/-2 until end of turn.","",[]],
  ["Sage of the Skies","{2}{W}","Creature — Human Monk","When you cast this spell, if you've cast another spell this turn, copy this spell. (The copy becomes a token.)\nFlying, lifelink","2/3",["Flying","Lifelink"]],
  ["Momo, Friendly Flier","{W}","Legendary Creature — Lemur Bat Ally","Flying\nThe first non-Lemur creature spell with flying you cast during each of your turns costs {1} less to cast.\nWhenever another creature you control with flying enters, Momo gets +1/+1 until end of turn.","1/1",["Flying"]],
  ["Nurturing Pixie","{W}","Creature — Faerie Rogue","Flying\nWhen this creature enters, return up to one target non-Faerie, nonland permanent you control to its owner's hand. If a permanent was returned this way, put a +1/+1 counter on this creature.","1/1",["Flying"]],
  ["Hogaak, Arisen Necropolis","{5}{B/G}{B/G}","Legendary Creature — Avatar","You can't spend mana to cast this spell.\nConvoke, delve (Each creature you tap while casting this spell pays for {1} or one mana of that creature's color. Each card you exile from your graveyard pays for {1}.)\nYou may cast this card from your graveyard.\nTrample","8/8",["Delve","Trample","Convoke"]],
  ["Lembas","{2}","Artifact — Food","When this artifact enters, scry 1, then draw a card.\n{2}, {T}, Sacrifice this artifact: You gain 3 life.\nWhen this artifact is put into a graveyard from the battlefield, its owner shuffles it into their library.","",["Scry"]],
  ["Leatherhead, Swamp Stalker","{2}{G}{G}","Legendary Creature — Crocodile Mutant Rogue","Trample\nLeatherhead enters with a hexproof counter on her.\nWhenever Leatherhead deals combat damage to a player, you may remove a counter from her. When you do, destroy target artifact or enchantment that player controls.","5/4",["Trample"]],
  ["Daydream","{W}","Sorcery","Exile target creature you control, then return that card to the battlefield under its owner's control with a +1/+1 counter on it.\nFlashback {2}{W} (You may cast this card from your graveyard for its flashback cost. Then exile it.)","",["Flashback"]],
  ["Steamcore Scholar","{2}{U}","Creature — Weird Detective","Flying, vigilance\nWhen this creature enters, draw two cards. Then discard two cards unless you discard an instant or sorcery card or a creature card with flying.","2/2",["Flying","Vigilance"]],
  ["Jeskai Revelation","{4}{U}{R}{W}","Instant","Return target spell or permanent to its owner's hand. Jeskai Revelation deals 4 damage to any target. Create two 1/1 white Monk creature tokens with prowess. Draw two cards. You gain 4 life.","",[]],
  ["Sphinx of False Conclusions","{2}{U}{U}","Creature — Sphinx Illusion","Flash\nFlying\nWhenever this creature attacks, draw a card, then discard a card.\nWhen this creature dies, if it isn't a token, create a token that's a copy of it.","4/2",["Flying","Flash"]],
  ["The Unicomplex","","Land","This land enters tapped unless you control two or more other lands.\nWhen this land enters untapped, choose one —\n• Put target creature card from your graveyard on top of your library.\n• Surveil 1.\n{T}: Add {B}.","",["Surveil"]],
  ["Unlicensed Hearse","{2}","Artifact — Vehicle","{T}: Exile up to two target cards from a single graveyard.\nUnlicensed Hearse's power and toughness are each equal to the number of cards exiled with it.\nCrew 2","*/*",["Crew"]],
  ["Seasoned Pyromancer","{1}{R}{R}","Creature — Human Shaman","When this creature enters, discard two cards, then draw two cards. For each nonland card discarded this way, create a 1/1 red Elemental creature token.\n{3}{R}{R}, Exile this card from your graveyard: Create two 1/1 red Elemental creature tokens.","2/2",[]],
  ["Subtlety","{2}{U}{U}","Creature — Elemental Incarnation","Flash\nFlying\nWhen this creature enters, choose up to one target creature spell or planeswalker spell. Its owner puts it on their choice of the top or bottom of their library.\nEvoke—Exile a blue card from your hand.","3/3",["Flying","Evoke","Flash"]],
  ["Show and Tell","{2}{U}","Sorcery","Each player may put an artifact, creature, enchantment, or land card from their hand onto the battlefield.","",[]],
  ["Cabal Therapy","{B}","Sorcery","Choose a nonland card name. Target player reveals their hand and discards all cards with that name.\nFlashback—Sacrifice a creature. (You may cast this card from your graveyard for its flashback cost. Then exile it.)","",["Flashback"]],
  ["Flaring Pain","{1}{R}","Instant","Damage can't be prevented this turn.\nFlashback {R} (You may cast this card from your graveyard for its flashback cost. Then exile it.)","",["Flashback"]],
  ["Refurbished Familiar","{3}{B}","Artifact Creature — Zombie Rat","Affinity for artifacts (This spell costs {1} less to cast for each artifact you control.)\nFlying\nWhen this creature enters, each opponent discards a card. For each opponent who can't, you draw a card.","2/1",["Flying","Affinity"]],
  ["Surrak, Elusive Hunter","{2}{G}","Legendary Creature — Human Warrior","This spell can't be countered.\nTrample\nWhenever a creature you control or a creature spell you control becomes the target of a spell or ability an opponent controls, draw a card.","4/3",["Trample"]],
  ["Deadly Cover-Up","{3}{B}{B}","Sorcery","As an additional cost to cast this spell, you may collect evidence 6.\nDestroy all creatures. If evidence was collected, exile a card from an opponent's graveyard. Then search its owner's graveyard, hand, and library for any number of cards with that name and exile them. That player shuffles, then draws a card for each card exiled from their hand this way.","",["Collect evidence"]],
  ["Once Upon a Time","{1}{G}","Instant","If this spell is the first spell you've cast this game, you may cast it without paying its mana cost.\nLook at the top five cards of your library. You may reveal a creature or land card from among them and put it into your hand. Put the rest on the bottom of your library in a random order.","",[]],
  ["Nyxborn Hydra","{X}{G}","Enchantment Creature — Hydra","Bestow {X}{G}{G} (If you cast this card for its bestow cost, it's an Aura spell with enchant creature. It becomes a creature again if it's not attached.)\nReach, trample\nThis permanent enters with X +1/+1 counters on it.\nEnchanted creature gets +1/+1 for each +1/+1 counter on this Aura and has reach and trample.","0/1",["Reach","Trample","Bestow"]],
  ["The Tabernacle at Pendrell Vale","","Legendary Land","All creatures have \"At the beginning of your upkeep, destroy this creature unless you pay {1}.\"","",[]],
  ["Doorkeeper Thrull","{1}{W}","Creature — Thrull","Flash\nFlying\nArtifacts and creatures entering don't cause abilities to trigger.","1/2",["Flying","Flash"]],
  ["The Ooze","{2}","Legendary Artifact","Whenever a creature you control with a +1/+1 counter on it leaves the battlefield, create a Mutagen token for each +1/+1 counter on it. (A Mutagen token is an artifact with \"{1}, {T}, Sacrifice this token: Put a +1/+1 counter on target creature. Activate only as a sorcery.\")\n{T}: Exile target card from a graveyard. Create a Mutagen token.","",[]],
  ["Pyrrhic Strike","{2}{W}","Instant","As an additional cost to cast this spell, you may blight 2. (You may put two -1/-1 counters on a creature you control.)\nChoose one. If this spell's additional cost was paid, choose both instead.\n• Destroy target artifact or enchantment.\n• Destroy target creature with mana value 3 or greater.","",["Blight"]],
  ["Soulstone Sanctuary","","Land","{T}: Add {C}.\n{4}: This land becomes a 3/3 creature with vigilance and all creature types. It's still a land.","",[]],
  ["Crumbling Vestige","","Land","This land enters tapped.\nWhen this land enters, add one mana of any color.\n{T}: Add {C}. ({C} represents colorless mana.)","",[]],
  ["Smash to Smithereens","{1}{R}","Instant","Destroy target artifact. Smash to Smithereens deals 3 damage to that artifact's controller.","",[]],
  ["Fireblast","{4}{R}{R}","Instant","You may sacrifice two Mountains rather than pay this spell's mana cost.\nFireblast deals 4 damage to any target.","",[]],
  ["Reckoner's Bargain","{1}{B}","Instant","As an additional cost to cast this spell, sacrifice an artifact or creature.\nYou gain life equal to the sacrificed permanent's mana value. Draw two cards.","",[]],
  ["Prismatic Strands","{2}{W}","Instant","Prevent all damage that sources of the color of your choice would deal this turn.\nFlashback—Tap an untapped white creature you control. (You may cast this card from your graveyard for its flashback cost. Then exile it.)","",["Flashback"]],
  ["Hired Claw","{R}","Creature — Lizard Mercenary","Whenever you attack with one or more Lizards, this creature deals 1 damage to target opponent.\n{1}{R}: Put a +1/+1 counter on this creature. Activate only if an opponent lost life this turn and only once each turn.","1/2",[]],
  ["Together as One","{6}","Sorcery","Converge — Target player draws X cards, Together as One deals X damage to any target, and you gain X life, where X is the number of colors of mana spent to cast this spell.","",["Converge"]],
  ["Obsessive Pursuit","{1}{B}","Enchantment","When this enchantment enters and at the beginning of your upkeep, you lose 1 life and create a Clue token. (It's an artifact with \"{2}, Sacrifice this token: Draw a card.\")\nWhenever you attack, put X +1/+1 counters on target attacking creature, where X is the number of permanents you've sacrificed this turn. If X is three or more, that creature gains lifelink until end of turn.","",[]],
  ["Outrageous Robbery","{X}{B}{B}","Instant","Target opponent exiles the top X cards of their library face down. You may look at and play those cards for as long as they remain exiled. If you cast a spell this way, you may spend mana as though it were mana of any type to cast it.","",[]],
  ["Day of Black Sun","{X}{B}{B}","Sorcery","Each creature with mana value X or less loses all abilities until end of turn. Destroy those creatures.","",[]],
  ["Restless Cottage","","Land","This land enters tapped.\n{T}: Add {B} or {G}.\n{2}{B}{G}: This land becomes a 4/4 black and green Horror creature until end of turn. It's still a land.\nWhenever this land attacks, create a Food token and exile up to one target card from a graveyard.","",["Food"]],
  ["Dalkovan Encampment","","Land","This land enters tapped unless you control a Swamp or a Mountain.\n{T}: Add {W}.\n{2}{W}, {T}: Whenever you attack this turn, create two 1/1 red Warrior creature tokens that are tapped and attacking. Sacrifice them at the beginning of the next end step.","",[]],
  ["Lavinia, Azorius Renegade","{W}{U}","Legendary Creature — Human Soldier","Each opponent can't cast noncreature spells with mana value greater than the number of lands that player controls.\nWhenever an opponent casts a spell, if no mana was spent to cast it, counter that spell.","2/2",[]],
  ["Spellstutter Sprite","{1}{U}","Creature — Faerie Wizard","Flash\nFlying\nWhen this creature enters, counter target spell with mana value X or less, where X is the number of Faeries you control.","1/1",["Flying","Flash"]],
  ["Okiba-Gang Shinobi","{3}{B}{B}","Creature — Rat Ninja","Ninjutsu {3}{B} ({3}{B}, Return an unblocked attacker you control to hand: Put this card onto the battlefield from your hand tapped and attacking.)\nWhenever this creature deals combat damage to a player, that player discards two cards.","3/2",["Ninjutsu"]],
  ["Winding Way","{1}{G}","Sorcery","Choose creature or land. Reveal the top four cards of your library. Put all cards of the chosen type revealed this way into your hand and the rest into your graveyard.","",[]],
  ["Highway Robbery","{1}{R}","Sorcery","You may discard a card or sacrifice a land. If you do, draw two cards.\nPlot {1}{R} (You may pay {1}{R} and exile this card from your hand. Cast it as a sorcery on a later turn without paying its mana cost. Plot only as a sorcery.)","",["Plot"]],
];
const TWO = [
  ["prepare",["Emeritus of Ideation","{3}{U}{U}","Creature — Human Wizard","Flying, ward {2}\nThis creature enters prepared.\nWhenever this creature attacks, you may exile eight cards from your graveyard. If you do, this creature becomes prepared.","5/5",["Flying","Prepared","Ward"]],["Ancestral Recall","{U}","Instant","Target player draws three cards.","",[]]],
  ["split",["Unholy Annex","{2}{B}","Enchantment — Room","At the beginning of your end step, draw a card. If you control a Demon, each opponent loses 2 life and you gain 2 life. Otherwise, you lose 2 life.\n(You may cast either half. That door unlocks on the battlefield. As a sorcery, you may pay the mana cost of a locked door to unlock it.)","",[]],["Ritual Chamber","{3}{B}{B}","Enchantment — Room","When you unlock this door, create a 6/6 black Demon creature token with flying.\n(You may cast either half. That door unlocks on the battlefield. As a sorcery, you may pay the mana cost of a locked door to unlock it.)","",[]]],
  ["transform",["Graveyard Trespasser","{2}{B}","Creature — Human Werewolf","Ward—Discard a card.\nWhenever this creature enters or attacks, exile up to one target card from a graveyard. If a creature card was exiled this way, each opponent loses 1 life and you gain 1 life.\nDaybound (If a player casts no spells during their own turn, it becomes night next turn.)","3/3",["Transform","Daybound","Ward","Nightbound"]],["Graveyard Glutton","","Creature — Werewolf","Ward—Discard a card.\nWhenever this creature enters or attacks, exile up to two target cards from graveyards. For each creature card exiled this way, each opponent loses 1 life and you gain 1 life.\nNightbound (If a player casts at least two spells during their own turn, it becomes day next turn.)","4/4",[]]],
];
const { start: begin, use, life, toks, field, kill, names, step, nextTurn, inCommand, pool, stops, plus } = widenTable([...REAL, ...TWO.map(([layout, f, k], i) => twoFaced(layout, f, k, 900 + i))], [
  ['Isle', '', 'Basic Land — Island', '({T}: Add {U}.)'], ['Peak', '', 'Basic Land — Mountain', '({T}: Add {R}.)'], ['Tomb', '', 'Land', '{T}: Add {C}{C}.'], ['Waste', '', 'Land', '{T}: Add {C}.'], ['Six', '{6}', 'Creature — Bear', '', '6/6'],
  ['Zap', '{1}{U}', 'Instant', 'Draw a card.'], ['Haste Wolf', '{1}{R}', 'Creature — Wolf', 'Haste', '3/2', ['Haste']], ['Welcomer', '{2}{G}', 'Creature — Elf', 'When this creature enters, draw a card.', '1/1'],
  ['Pinger', '{1}{R}', 'Creature — Goblin', '{T}: This creature deals 1 damage to any target.', '1/1'], ['Sword', '{1}', 'Artifact — Equipment', 'Equipped creature gets +2/+0.\nEquip {1}', null, ['Equip']], ['Aven', '{2}{W}', 'Creature — Bird', 'Flying', '2/2', ['Flying']],
  ['Stone Giant', '{3}{G}', 'Creature — Giant', 'Indestructible', '4/4', ['Indestructible']], ['Glory', '{1}{W}', 'Enchantment', 'Creatures you control get +0/+1.'], ['Lizard Kid', '{R}', 'Creature — Lizard', '', '1/1'], ['Fiend', '{3}{B}', 'Creature — Demon', '', '4/4'], ['Pale Knight', '{W}', 'Creature — Knight', '', '2/2'], ['Karn Test', '{3}', 'Planeswalker — Karn', '+1: Draw a card.', null, [], { loyalty: '4' }],
]);
const start = (cards, opts) => begin([...cards, 'Giant', 'Golem', 'Rock', 'Study', 'Elf Mite', 'Mage'], opts);
const act = (x, p, a) => { x.g.act(p.id, a); x.s(); };
const hand = (x, p) => x.mine(p, 'hand').length;
const face = (x, p, uid) => castableFor(x.g, p.id)[uid]?.[0];
const top = (x, p, n) => { const u = x.toHand(x.g, p.id, n); moveObject(x.g, x.o(u), 'library', { by: null, quiet: true, index: 0 }); return x.mine(p, 'library')[0]; };
const fresh = (x, p, n) => { const u = x.toHand(x.g, p.id, n); act(x, p, { type: 'move', uid: u, to: 'battlefield', free: true }); return field(x, p, n).at(-1); };
const exiled = (x, n) => (x.g.zones.exile || []).filter((u) => x.g.cardName(x.o(u)) === n).length;
const emptyHand = (x, p, keep = 0) => { for (const u of [...x.mine(p, 'hand')].slice(keep)) moveObject(x.g, x.o(u), 'library', { by: null, quiet: true, index: -1 }); };
const mainOf = (x, p) => { do nextTurn(x); while (x.g.turn.active !== p.id); step(x, 'main1'); };
const none = (x) => { const c = x.g.choices[0]; x.g.act(c.pid, { type: 'choose', id: c.id, values: [] }); x.s(); };
const peeked = (x, p) => { const k = x.g.playerById(p.id).peek; if (k) act(x, p, { type: 'peekDone', top: k.uids || k.cards }); }; // scry, surveil: everything stays on top
const asked = (x) => x.g.choices.length;
const cast = (x, p, name, extra = {}) => { x.g.act(p.id, { type: 'cast', uid: x.toHand(x.g, p.id, name), ...extra }); return x.g.zones.stack.at(-1); }; // stays on the stack
const inYard = (x, p, n) => names(x, p, 'graveyard').filter((k) => k === n).length;

test('every card runs by itself, and no script is left over', () => {
  const all = [...REAL.map((r) => r[0]), ...TWO.map(([, f, b]) => `${f[0]} // ${b[0]}`)], x = start(['Bear']);
  assert.equal(all.length, 94);
  for (const n of all) assert.equal(scriptStatus(x.db.named(n)), 'full', n);
  const faces = new Set([...all, ...TWO.flatMap(([, f, b]) => [f[0], b[0]])]);
  for (const n of Object.keys(BATCH_F_SCRIPTS)) assert.ok(faces.has(n), n);
});

// ---- instants and sorceries ----
test('Consign to Memory: a triggered ability or a colorless spell, and replicate copies it', () => {
  const x = start(['Consign to Memory', 'Welcomer']), { a, b, g } = x;
  const s = cast(x, a, 'Golem'); cast(x, a, 'Consign to Memory', { targets: [s] }); x.s(); assert.equal(field(x, a, 'Golem').length, 0);
  const red = cast(x, a, 'Bear'); stops(x, () => cast(x, a, 'Consign to Memory', { targets: [red] }), /target/i); x.s();
  const h = hand(x, a); g.act(a.id, { type: 'move', uid: x.toHand(g, a.id, 'Welcomer'), to: 'battlefield', free: true }); const t = g.zones.stack.at(-1); assert.ok(x.o(t).ability);
  cast(x, a, 'Consign to Memory', { targets: [t], kicked: 1 }); assert.ok(g.zones.stack.length >= 3); while (asked(x)) x.say(g.choices[0].options[0].value); x.s(); assert.equal(hand(x, a), h); void b;
});
test('Wrath of the Skies: X energy, and everything as small as what you pay', () => {
  const x = start(['Wrath of the Skies', 'Glory']), { a, b } = x; x.on(b, 'Bear'); const gi = x.on(b, 'Giant'), gl = x.on(b, 'Glory'); x.on(b, 'Rock');
  x.play(a, 'Wrath of the Skies', { x: 2 }); x.say('1'); assert.equal(field(x, b, 'Bear').length + field(x, b, 'Rock').length, 0); assert.ok(x.o(gi) && x.o(gl)); assert.equal(a.counters.energy, 1);
});
test('Strategic Betrayal: a creature of their choice and their whole graveyard are exiled', () => {
  const x = start(['Strategic Betrayal']), { a, b } = x, m = x.on(b, 'Mage'); x.on(b, 'Giant'); x.dead(b, 'Bear'); x.play(a, 'Strategic Betrayal', { targets: [b.id] });
  assert.equal(x.g.choices[0].pid, b.id); x.say(m); assert.equal(exiled(x, 'Mage'), 1); assert.equal(x.mine(b, 'graveyard').length, 0); assert.equal(field(x, b, 'Giant').length, 1);
});
test('Hydroblast: a red spell or a red permanent', () => {
  const x = start(['Hydroblast']), { a, b } = x, r = x.on(b, 'Giant'), u = x.on(b, 'Mage'); x.play(a, 'Hydroblast', { modes: [1], targets: [r] }); assert.ok(!x.o(r)); x.play(a, 'Hydroblast', { modes: [1], targets: [u] }); assert.ok(x.o(u));
  const s = cast(x, a, 'Bear'); cast(x, a, 'Hydroblast', { modes: [0], targets: [s] }); x.s(); assert.equal(field(x, a, 'Bear').length, 0);
});
test('Prismatic Ending: exiles what its colors of mana reach', () => {
  const x = start(['Prismatic Ending', 'Glory', 'Plains']), { a, b } = x, g2 = x.on(b, 'Glory'), r = x.on(b, 'Rock');
  for (const u of x.g.zones.battlefield) if (x.o(u).controller === a.id) x.o(u).tapped = true;
  x.on(a, 'Plains'); x.play(a, 'Prismatic Ending', { x: 0, targets: [g2] }); assert.ok(x.o(g2)); x.on(a, 'Plains'); x.play(a, 'Prismatic Ending', { x: 0, targets: [r] }); assert.equal(exiled(x, 'Rock'), 1);
  x.on(a, 'Plains'); x.on(a, 'Rainbow'); x.g.playerById(a.id).manaPool = { W: 1, U: 1, B: 0, R: 0, G: 0, C: 0 }; x.play(a, 'Prismatic Ending', { x: 1, targets: [g2] }); assert.equal(exiled(x, 'Glory'), 1);
});
test('Fire Magic: 1, 2 or 3 damage to each creature, for more mana', () => {
  const x = start(['Fire Magic'], { lands: 3 }), { a, b } = x; x.on(b, 'Mage'); const be = x.on(b, 'Bear'); x.play(a, 'Fire Magic', { modes: [0] }); assert.equal(field(x, b, 'Mage').length, 0); assert.ok(x.o(be));
  stops(x, () => x.play(a, 'Fire Magic', { modes: [2] }), /mana/); mainOf(x, a); const be2 = x.on(b, 'Bear'), gi = x.on(b, 'Giant'); x.play(a, 'Fire Magic', { modes: [1] }); assert.ok(!x.o(be2)); assert.ok(x.o(gi));
});
test('Thraben Charm: twice your creatures, an enchantment, or graveyards', () => {
  const x = start(['Thraben Charm', 'Glory']), { a, b } = x, gi = x.on(b, 'Giant'), gl = x.on(b, 'Glory'); for (let i = 0; i < 3; i++) x.on(a, 'Bear');
  x.play(a, 'Thraben Charm', { modes: [1], targets: [gl] }); assert.ok(!x.o(gl)); x.play(a, 'Thraben Charm', { modes: [0], targets: [gi] }); assert.ok(!x.o(gi));
  x.play(a, 'Thraben Charm', { modes: [2], targets: [b.id] }); assert.equal(x.mine(b, 'graveyard').length, 0); assert.ok(x.mine(a, 'graveyard').length);
});
test('Torch the Tower: bargained for 3 and a scry, and what it burns is exiled', () => {
  const x = start(['Torch the Tower']), { a, b } = x, be = x.on(b, 'Bear'), g1 = x.on(b, 'Golem'); x.play(a, 'Torch the Tower', { targets: [be] }); assert.equal(exiled(x, 'Bear'), 1); assert.ok(x.o(g1));
  const r = x.on(a, 'Rock'); x.play(a, 'Torch the Tower', { targets: [g1], sacrifice: r }); assert.ok(!x.o(r)); assert.ok(a.peek); peeked(x, a); assert.equal(exiled(x, 'Golem'), 1);
});
test('Surgical Extraction: every card with that name, wherever they keep it', () => {
  const x = start(['Surgical Extraction', 'Isle']), { a, b } = x, d = x.dead(b, 'Bear'); x.toHand(x.g, b.id, 'Bear'); const i = x.dead(b, 'Isle');
  stops(x, () => x.play(a, 'Surgical Extraction', { targets: [i] }), /target/i); x.play(a, 'Surgical Extraction', { targets: [d] });
  const c = x.g.choices[0]; assert.ok(c.private); x.g.act(a.id, { type: 'choose', id: c.id, values: c.options.map((o) => o.value) }); x.s();
  assert.equal(exiled(x, 'Bear'), 4); for (const z of ['hand', 'library', 'graveyard']) assert.ok(!names(x, b, z).includes('Bear'));
});
test('Practiced Offense: a counter on each of their creatures, your choice of keyword, and flashback', () => {
  const x = start(['Practiced Offense']), { a } = x, m = x.on(a, 'Mage'), e = x.on(a, 'Elf Mite'); x.play(a, 'Practiced Offense', { targets: [a.id, m] }); x.say('Lifelink');
  assert.deepEqual([x.plus(m), x.plus(e)], [1, 1]); assert.ok(x.ch(m).keywords.has('lifelink')); act(x, a, { type: 'cast', uid: x.mine(a, 'graveyard').at(-1), alt: 'flashback', targets: [a.id, e] }); x.say('Double strike');
  assert.equal(x.plus(e), 2); assert.ok(x.ch(e).keywords.has('double strike')); assert.equal(exiled(x, 'Practiced Offense'), 1);
});
test('Extract a Confession: their choice, or the strongest with evidence', () => {
  const x = start(['Extract a Confession', 'Six']), { a, b } = x, m = x.on(b, 'Mage'); x.on(b, 'Giant'); x.play(a, 'Extract a Confession'); x.say(m); assert.equal(field(x, b, 'Giant').length, 1);
  x.on(b, 'Mage'); const u = x.toHand(x.g, a.id, 'Extract a Confession'); assert.ok(!face(x, a, u).kicker); const d = [x.dead(a, 'Six'), x.dead(a, 'Bear')]; assert.equal(face(x, a, u).kicker.evidence, 6);
  stops(x, () => x.g.act(a.id, { type: 'cast', uid: u, kicked: true, optional: [d[1]] }), /6 or more/); act(x, a, { type: 'cast', uid: u, kicked: true, optional: [d[0]] });
  assert.equal(field(x, b, 'Giant').length, 0); assert.equal(field(x, b, 'Mage').length, 1); assert.equal(exiled(x, 'Six'), 1); assert.equal(exiled(x, 'Bear'), 0);
});
test('Flow State: one of three, or two with an instant and a sorcery in your graveyard', () => {
  const x = start(['Flow State']), { a } = x; for (const n of ['Giant', 'Golem', 'Rock']) top(x, a, n); const l = x.mine(a, 'library').slice(0, 3);
  x.play(a, 'Flow State'); x.say('Golem'); x.say('Giant'); assert.ok(names(x, a, 'hand').includes('Golem')); assert.equal(names(x, a, 'library').at(-1), 'Giant'); assert.equal(names(x, a, 'library').at(-2), 'Rock'); void l;
  x.dead(a, 'Bolt'); for (const n of ['Giant', 'Golem', 'Rock']) top(x, a, n); const h = hand(x, a); x.play(a, 'Flow State'); x.say('Giant', 'Golem'); assert.equal(hand(x, a), h + 2 - 0);
});
test('Meltdown: artifacts of mana value X or less', () => {
  const x = start(['Meltdown']), { a, b } = x; x.on(b, 'Rock'); const g1 = x.on(b, 'Golem'); x.play(a, 'Meltdown', { x: 1 }); assert.equal(field(x, b, 'Rock').length, 0); assert.ok(x.o(g1)); x.play(a, 'Meltdown', { x: 2 }); assert.ok(!x.o(g1));
});
test('Consult the Star Charts: as deep as your lands, one card or two when kicked', () => {
  const x = start(['Consult the Star Charts']), { a } = x; x.play(a, 'Consult the Star Charts'); assert.equal(x.g.choices[0].options.length, 8); let h = hand(x, a); x.say(x.g.choices[0].options[0].value); assert.equal(hand(x, a), h + 1);
  x.play(a, 'Consult the Star Charts', { kicked: true }); h = hand(x, a); x.say(...x.g.choices[0].options.slice(0, 2).map((o) => o.value)); assert.equal(hand(x, a), h + 2);
});
test('Galvanic Discharge: three energy, and damage for what you pay', () => {
  const x = start(['Galvanic Discharge']), { a, b } = x, be = x.on(b, 'Bear'); x.play(a, 'Galvanic Discharge', { targets: [be] }); x.say('2'); assert.ok(!x.o(be)); assert.equal(a.counters.energy, 1);
});
test('Plunder the Trollshaws: one card, two from the graveyard', () => {
  const x = start(['Plunder the Trollshaws']), { a } = x, u = x.toHand(x.g, a.id, 'Plunder the Trollshaws'), h = hand(x, a); act(x, a, { type: 'cast', uid: u }); assert.equal(hand(x, a), h); act(x, a, { type: 'cast', uid: x.mine(a, 'graveyard').at(-1), alt: 'flashback' }); assert.equal(hand(x, a), h + 2);
});
test('Arms of Hadar: -2/-2 for one player’s creatures', () => {
  const x = start(['Arms of Hadar']), { a, b } = x, gi = x.on(b, 'Giant'), m = x.on(a, 'Mage'); x.on(b, 'Bear'); x.play(a, 'Arms of Hadar', { targets: [b.id] }); assert.equal(field(x, b, 'Bear').length, 0); assert.equal(x.ch(gi).power, 3); assert.ok(x.o(m));
});
test('Daydream: back with a +1/+1 counter, and its enters trigger again', () => {
  const x = start(['Daydream', 'Welcomer']), { a } = x, w = x.on(a, 'Welcomer'), u = x.toHand(x.g, a.id, 'Daydream'), h = hand(x, a); act(x, a, { type: 'cast', uid: u, targets: [w] }); const [n] = field(x, a, 'Welcomer'); assert.notEqual(n, w); assert.equal(x.plus(n), 1); assert.equal(hand(x, a), h);
  act(x, a, { type: 'cast', uid: x.mine(a, 'graveyard').at(-1), alt: 'flashback', targets: [n] }); assert.equal(hand(x, a), h + 1); assert.equal(exiled(x, 'Daydream'), 1);
});
test('Jeskai Revelation: a bounce, 4 damage, two Monks, two cards and 4 life', () => {
  const x = start(['Jeskai Revelation']), { a, b } = x, gi = x.on(b, 'Giant'), u = x.toHand(x.g, a.id, 'Jeskai Revelation'), h = hand(x, a); act(x, a, { type: 'cast', uid: u, targets: [gi, b.id] });
  assert.ok(names(x, b, 'hand').includes('Giant')); assert.deepEqual([life(x, a), life(x, b), toks(x, 'Monk').length, hand(x, a)], [24, 16, 2, h + 1]); assert.ok(x.ch(toks(x, 'Monk')[0].uid).keywords.has('prowess'));
  const y = start(['Jeskai Revelation']), s = cast(y, y.a, 'Bear'); cast(y, y.a, 'Jeskai Revelation', { targets: [s, y.b.id] }); y.s(); assert.ok(names(y, y.a, 'hand').includes('Bear')); assert.equal(field(y, y.a, 'Bear').length, 0);
});
test('Show and Tell: each player, in secret, then together', () => {
  const x = start(['Show and Tell']), { a, b } = x; const s = x.toHand(x.g, a.id, 'Giant'), z = x.toHand(x.g, b.id, 'Golem'); x.toHand(x.g, a.id, 'Bolt'); x.play(a, 'Show and Tell');
  assert.ok(x.g.choices[0].private); assert.ok(!x.g.choices[0].options.some((o) => o.label === 'Bolt')); x.say(s); assert.equal(field(x, a, 'Giant').length, 0); x.say(z); assert.equal(field(x, a, 'Giant').length + field(x, b, 'Golem').length, 2);
});
test('Cabal Therapy: a name, every copy in hand, and a creature for the flashback', () => {
  const x = start(['Cabal Therapy']), { a, b } = x; emptyHand(x, b); x.toHand(x.g, b.id, 'Giant'); x.toHand(x.g, b.id, 'Giant'); x.toHand(x.g, b.id, 'Rock');
  x.play(a, 'Cabal Therapy', { targets: [b.id] }); const c = x.g.choices[0]; assert.ok(!c.options.some((o) => o.label === 'Rainbow')); x.say('Giant'); assert.deepEqual(names(x, b, 'hand'), ['Rock']);
  const u = x.mine(a, 'graveyard').at(-1); stops(x, () => x.g.act(a.id, { type: 'cast', uid: u, alt: 'flashback', targets: [b.id] }), /sacrifice/); const m = x.on(a, 'Mage'); act(x, a, { type: 'cast', uid: u, alt: 'flashback', targets: [b.id], sacrificeMany: [m] }); assert.ok(!x.o(m));
  x.say('Another card…'); for (let i = 0; i < 20 && asked(x) && !x.g.choices[0].options.some((o) => o.value === 'Rock'); i++) x.say(x.g.choices[0].options.find((o) => o.label === `${'ROCK'.slice(0, i + 1)}…`).value); x.say('Rock'); assert.equal(hand(x, b), 0); assert.equal(exiled(x, 'Cabal Therapy'), 1);
});
test('Flaring Pain: this turn nothing is prevented', () => {
  const x = start(['Flaring Pain', 'Prismatic Strands']), { a, b } = x; x.play(a, 'Prismatic Strands'); x.say('Red'); x.play(a, 'Bolt', { targets: [b.id] }); assert.equal(life(x, b), 20); x.play(a, 'Flaring Pain'); x.play(a, 'Bolt', { targets: [b.id] }); assert.equal(life(x, b), 17);
});
test('Deadly Cover-Up: destroys all creatures, and evidence takes a card everywhere', () => {
  const x = start(['Deadly Cover-Up', 'Six'], { lands: 12 }), { a, b } = x; x.on(a, 'Bear'); x.on(b, 'Giant'); const d = x.dead(b, 'Rock'); x.toHand(x.g, b.id, 'Rock'); x.dead(a, 'Six'); emptyHand(x, b); x.toHand(x.g, b.id, 'Rock');
  x.play(a, 'Deadly Cover-Up', { kicked: true }); assert.equal(field(x, a, 'Bear').length + field(x, b, 'Giant').length, 0); x.say(d); const c = x.g.choices[0]; x.g.act(a.id, { type: 'choose', id: c.id, values: c.options.map((o) => o.value) }); x.s();
  assert.equal(exiled(x, 'Rock'), 4); assert.equal(hand(x, b), 1); assert.equal(exiled(x, 'Six'), 1); x.on(a, 'Bear'); x.play(a, 'Deadly Cover-Up'); assert.equal(asked(x), 0);
});
test('Once Upon a Time: free as your first spell of the game', () => {
  const x = start(['Once Upon a Time'], { lands: 1 }), { a } = x, u = x.toHand(x.g, a.id, 'Once Upon a Time'), u2 = x.toHand(x.g, a.id, 'Once Upon a Time'); for (const n of ['Rock', 'Rainbow', 'Giant', 'Bolt', 'Study']) top(x, a, n);
  act(x, a, { type: 'cast', uid: u, alt: 'free' }); assert.ok(x.g.choices[0].options.find((o) => o.label === 'Rock').disabled); x.say('Giant'); assert.ok(names(x, a, 'hand').includes('Giant')); assert.ok(!face(x, a, u2).ok); stops(x, () => x.g.act(a.id, { type: 'cast', uid: u2, alt: 'free' }), /no free cost/);
});
test('Pyrrhic Strike: one mode, or both with a blight', () => {
  const x = start(['Pyrrhic Strike']), { a, b } = x, r = x.on(b, 'Rock'), gi = x.on(b, 'Giant'), g3 = x.on(a, 'Golem'); x.on(a, 'Giant'); const u = x.toHand(x.g, a.id, 'Pyrrhic Strike'); assert.equal(face(x, a, u).kicker.blight, 2);
  stops(x, () => x.g.act(a.id, { type: 'cast', uid: u, kicked: true, modes: [0], targets: [r] }), /2 different/); act(x, a, { type: 'cast', uid: u, kicked: true, optional: [g3], modes: [0, 1], targets: [[r], [gi]] }); assert.ok(!x.o(r) && !x.o(gi)); assert.equal(x.o(g3).counters['-1/-1'], 2);
  const r2 = x.on(b, 'Rock'); x.play(a, 'Pyrrhic Strike', { modes: [0], targets: [r2] }); assert.ok(!x.o(r2));
});
test('Smash to Smithereens: the artifact, and 3 damage to its controller', () => { const x = start(['Smash to Smithereens']), { a, b } = x, r = x.on(b, 'Rock'); x.play(a, 'Smash to Smithereens', { targets: [r] }); assert.ok(!x.o(r)); assert.equal(life(x, b), 17); });
test('Fireblast: two Mountains instead of mana', () => {
  const x = start(['Fireblast', 'Peak'], { lands: 0 }), { a, b } = x, u = x.toHand(x.g, a.id, 'Fireblast'); x.on(a, 'Peak'); assert.ok(!face(x, a, u).ok); x.on(a, 'Peak'); act(x, a, { type: 'cast', uid: u, alt: 'sacrifice two Mountains', targets: [b.id] }); assert.equal(life(x, b), 16); assert.equal(field(x, a, 'Peak').length, 0);
});
test("Reckoner's Bargain: life for its mana value, and two cards", () => {
  const x = start(["Reckoner's Bargain"]), { a } = x, gi = x.on(a, 'Giant'), u = x.toHand(x.g, a.id, "Reckoner's Bargain"), h = hand(x, a); act(x, a, { type: 'cast', uid: u, sacrifice: gi }); assert.equal(life(x, a), 25); assert.equal(hand(x, a), h + 1); assert.ok(!x.o(gi));
});
test('Prismatic Strands: one color does nothing this turn, and a white creature taps for the flashback', () => {
  const x = start(['Prismatic Strands', 'Pale Knight']), { a, b } = x, be = x.on(a, 'Bear'), m = x.on(a, 'Mage'); x.play(a, 'Prismatic Strands'); x.say('Red'); x.fight(a, [be, m], b); assert.equal(life(x, b), 19); x.play(a, 'Bolt', { targets: [b.id] }); assert.equal(life(x, b), 19);
  const u = x.mine(a, 'graveyard').find((v) => x.g.cardName(x.o(v)) === 'Prismatic Strands'); stops(x, () => x.g.act(a.id, { type: 'cast', uid: u, alt: 'flashback' }), /tap/); const k = x.on(a, 'Pale Knight'); act(x, a, { type: 'cast', uid: u, alt: 'flashback' }); x.say('Blue'); assert.ok(x.o(k).tapped); assert.equal(exiled(x, 'Prismatic Strands'), 1);
});
test('Together as One: X for the colors of mana spent', () => {
  const x = start(['Together as One']), { a, b } = x; x.g.playerById(a.id).manaPool = { W: 1, U: 1, B: 1, R: 3, G: 0, C: 0 }; const u = x.toHand(x.g, a.id, 'Together as One'), h = hand(x, a); act(x, a, { type: 'cast', uid: u, targets: [a.id, b.id] }); assert.deepEqual([hand(x, a), life(x, a), life(x, b)], [h + 3, 24, 16]);
});
test('Outrageous Robbery: X of their cards, face down for them and playable for you', () => {
  const x = start(['Outrageous Robbery']), { a, b, g } = x; top(x, b, 'Giant'); top(x, b, 'Mage'); x.play(a, 'Outrageous Robbery', { x: 2, targets: [b.id] }); const l = g.zones.exile; assert.equal(l.length, 2); assert.ok(l.every((u) => x.o(u).faceDown));
  const m = l.find((u) => x.db.byId.get(x.o(u).card).name === 'Mage'); mainOf(x, a); act(x, a, { type: 'cast', uid: m }); assert.equal(field(x, a, 'Mage').length, 1); assert.ok(!g.stateFor(b.id).objects[g.zones.exile[0]]?.card);
});
test('Day of Black Sun: the small ones lose their abilities, indestructible too, and die', () => {
  const x = start(['Day of Black Sun', 'Stone Giant']), { a, b } = x, s = x.on(b, 'Stone Giant'), gi = x.on(b, 'Giant'); x.play(a, 'Day of Black Sun', { x: 4 }); assert.ok(!x.o(s)); assert.ok(x.o(gi));
});
test('Winding Way: creatures or lands from the top four', () => {
  const x = start(['Winding Way']), { a } = x; for (const n of ['Rainbow', 'Giant', 'Golem', 'Rock']) top(x, a, n); const u = x.toHand(x.g, a.id, 'Winding Way'), h = hand(x, a); act(x, a, { type: 'cast', uid: u, modes: [0] }); assert.equal(hand(x, a), h + 1); assert.ok(names(x, a, 'hand').includes('Giant')); assert.equal(inYard(x, a, 'Rock'), 1);
});
test('Highway Robbery: a card or a land for two cards, and it can be plotted', () => {
  const x = start(['Highway Robbery']), { a } = x; let u = x.toHand(x.g, a.id, 'Highway Robbery'), h = hand(x, a); act(x, a, { type: 'cast', uid: u }); x.say('Sacrifice a land'); x.say(field(x, a, 'Rainbow')[0]); assert.equal(field(x, a, 'Rainbow').length, 7); assert.equal(hand(x, a), h + 1);
  u = x.toHand(x.g, a.id, 'Highway Robbery'); h = hand(x, a); act(x, a, { type: 'cast', uid: u }); x.say('Discard a card'); x.say(x.g.choices[0].options[0].value); assert.equal(hand(x, a), h); u = x.toHand(x.g, a.id, 'Highway Robbery'); use(x, a, u, /^Plot/); assert.equal(exiled(x, 'Highway Robbery'), 1);
});

// ---- artifacts ----
test('Disruptor Flute: {3} more for the named spell, and its abilities stop', () => {
  const x = start(['Disruptor Flute', 'Pinger']), { a, b } = x, p = x.on(b, 'Pinger'); fresh(x, a, 'Disruptor Flute'); assert.ok(x.g.choices[0].private); x.say('Pinger');
  const u = x.toHand(x.g, a.id, 'Pinger'); assert.equal(face(x, a, u).cost, '{4}{R}'); mainOf(x, b); stops(x, () => use(x, b, p, /1 damage/, { targets: [a.id] }), /stopped \(Disruptor Flute\)/); assert.equal(x.g.stateFor(b.id).objects[field(x, a, 'Disruptor Flute')[0]].chosenName, 'Pinger');
});
test('Pithing Needle: the named card does nothing but make mana, wherever it is', () => {
  const x = start(['Pithing Needle', 'Faerie Macabre', 'Pinger']), { a, b } = x, d = x.dead(b, 'Bear'); const n = fresh(x, a, 'Pithing Needle'); x.say('Faerie Macabre'); const f = x.toHand(x.g, a.id, 'Faerie Macabre');
  stops(x, () => use(x, a, f, /Discard/, { targets: [d] }), /stopped/); kill(x, a, n); use(x, a, f, /Discard/, { targets: [d] }); assert.equal(exiled(x, 'Bear'), 1);
  fresh(x, a, 'Pithing Needle'); x.say('Rock'); const r = x.on(a, 'Rock'); act(x, a, { type: 'tap', uid: r, mana: 'C' }); assert.equal(pool(x, a).C, 1);
});
test('Ghost Vacuum: exiles a card at a time, then they all rise as 1/1 Spirits that fly', () => {
  const x = start(['Ghost Vacuum']), { a, b } = x, v = x.on(a, 'Ghost Vacuum'), d = x.dead(b, 'Giant'); use(x, a, v, /Exile target card/, { targets: [d] }); assert.equal(exiled(x, 'Giant'), 1);
  mainOf(x, a); use(x, a, v, /Sacrifice/); const [gi] = field(x, a, 'Giant'), c = x.ch(gi); assert.deepEqual([c.power, c.toughness], [1, 1]); assert.ok(c.keywords.has('flying')); assert.match(c.type, /Giant.*Spirit|Spirit/); assert.ok(!x.o(v));
});
test('Damping Sphere: one {C} from a land that makes two, and each spell after the first costs more', () => {
  const x = start(['Damping Sphere', 'Tomb'], { lands: 0 }), { a, g } = x, t = x.on(a, 'Tomb'); assert.equal(manaSources(g, a.id).find((s) => s.uid === t).units.length, 2); const d = x.on(a, 'Damping Sphere'); act(x, a, { type: 'tap', uid: t }); assert.deepEqual(pool(x, a), { C: 1 });
  kill(x, a, d); for (let i = 0; i < 6; i++) x.on(a, 'Rainbow'); x.on(a, 'Damping Sphere'); const u = x.toHand(g, a.id, 'Rock'); assert.equal(face(x, a, u).cost, '{1}'); x.play(a, 'Bear'); assert.equal(face(x, a, u).cost, '{2}'); x.play(a, 'Mage'); assert.equal(face(x, a, u).cost, '{3}');
});
test('Relic of Progenitus: a card of their choice, or every graveyard and a card', () => {
  const x = start(['Relic of Progenitus']), { a, b } = x, r = x.on(a, 'Relic of Progenitus'), d = x.dead(b, 'Bear'); x.dead(b, 'Giant'); use(x, a, r, /Target player/, { targets: [b.id] }); assert.equal(x.g.choices[0].pid, b.id); x.say(d); assert.deepEqual(names(x, b, 'graveyard'), ['Giant']);
  x.dead(a, 'Rock'); const h = hand(x, a); use(x, a, r, /Exile all graveyards/); assert.equal(x.mine(a, 'graveyard').length + x.mine(b, 'graveyard').length, 0); assert.equal(hand(x, a), h + 1); assert.equal(exiled(x, 'Relic of Progenitus'), 1);
});
test('Engineered Explosives: sunburst, then everything with that mana value', () => {
  const x = start(['Engineered Explosives', 'Glory']), { a, b } = x; const gl = x.on(b, 'Glory'), be = x.on(b, 'Bear'); x.g.playerById(a.id).manaPool = { W: 1, U: 1, B: 0, R: 0, G: 0, C: 0 }; x.play(a, 'Engineered Explosives', { x: 2 }); const [e] = field(x, a, 'Engineered Explosives'); assert.equal(x.o(e).counters.charge, 2); use(x, a, e, /Sacrifice/); assert.ok(!x.o(gl)); assert.ok(x.o(be));
});
test('Chalice of the Void: counters each spell with its mana value, X and all', () => {
  const x = start(['Chalice of the Void', 'Meltdown']), { a } = x; x.play(a, 'Chalice of the Void', { x: 1 }); const [c] = field(x, a, 'Chalice of the Void'); assert.equal(x.o(c).counters.charge, 1); x.play(a, 'Bear'); assert.equal(field(x, a, 'Bear').length, 0); x.play(a, 'Golem'); assert.equal(field(x, a, 'Golem').length, 1);
  x.play(a, 'Meltdown', { x: 0 }); assert.ok(x.o(c)); mainOf(x, a); x.play(a, 'Meltdown', { x: 2 }); assert.equal(field(x, a, 'Golem').length, 0);
});
test('Torpor Orb: creatures entering trigger nothing', () => {
  const x = start(['Torpor Orb', 'Welcomer', 'Lembas']), { a } = x, o = x.on(a, 'Torpor Orb'); let h = hand(x, a); x.on(a, 'Welcomer'); assert.equal(hand(x, a), h); h = hand(x, a); x.on(a, 'Lembas'); peeked(x, a); x.s(); assert.equal(hand(x, a), h + 1); kill(x, a, o); h = hand(x, a); x.on(a, 'Welcomer'); assert.equal(hand(x, a), h + 1);
});
test('Campfire: 2 life, or your commanders and your graveyard back', () => {
  const x = start(['Campfire']), { a } = x, c = x.on(a, 'Campfire'), c2 = x.on(a, 'Campfire'); inCommand(x, a, 'Giant'); x.dead(a, 'Rock'); use(x, a, c, /gain 2 life/); assert.equal(life(x, a), 22); use(x, a, c2, /commanders/); if (asked(x)) x.say(x.g.choices[0].options.find((o) => /stay|hand/i.test(`${o.value} ${o.label}`)).value);
  assert.ok(names(x, a, 'hand').includes('Giant')); assert.equal(x.mine(a, 'graveyard').length, 0); assert.equal(exiled(x, 'Campfire'), 1);
});
test('Trinisphere: no spell for less than three mana while it is untapped', () => {
  const x = start(['Trinisphere', 'Fireblast', 'Peak', 'Meltdown'], { lands: 3 }), { a, g } = x, t = x.on(a, 'Trinisphere'), u = x.toHand(g, a.id, 'Bear'), s = x.toHand(g, a.id, 'Giant'), m = x.toHand(g, a.id, 'Meltdown'); assert.equal(face(x, a, u).cost, '{2}{R}'); assert.equal(face(x, a, s).cost, '{4}{R}'); assert.equal(face(x, a, m).maxX, 2);
  act(x, a, { type: 'cast', uid: m, x: 1 }); assert.equal(Object.keys(pool(x, a)).length, 0); stops(x, () => x.play(a, 'Bear'), /mana/); mainOf(x, a); x.play(a, 'Bear'); stops(x, () => x.play(a, 'Bear'), /mana/); mainOf(x, a); x.o(t).tapped = true; assert.equal(face(x, a, u) ? face(x, a, u).cost : '{R}', '{R}');
});
test('Ensnaring Bridge: power above your hand can’t attack', () => {
  const x = start(['Ensnaring Bridge']), { a, b, g } = x, gi = x.on(a, 'Giant'), m = x.on(a, 'Mage'); x.on(b, 'Ensnaring Bridge'); emptyHand(x, b, 1); assert.match(cantAttack(g, x.o(gi), b.id), /Ensnaring Bridge/); assert.equal(cantAttack(g, x.o(m), b.id), null); for (let i = 0; i < 4; i++) x.toHand(g, b.id, 'Bear'); assert.equal(cantAttack(g, x.o(gi), b.id), null);
});
test('Lembas: a scry and a card, and back into the library when it is eaten', () => {
  const x = start(['Lembas']), { a } = x; const h = hand(x, a), l = x.on(a, 'Lembas'); peeked(x, a); x.s(); assert.equal(hand(x, a), h + 1); use(x, a, l, /gain 3 life/); assert.equal(life(x, a), 23); assert.equal(inYard(x, a, 'Lembas'), 0); assert.ok(names(x, a, 'library').includes('Lembas'));
});
test('Unlicensed Hearse: as big as what it has exiled', () => {
  const x = start(['Unlicensed Hearse']), { a, b } = x, v = x.on(a, 'Unlicensed Hearse'), d = [x.dead(b, 'Bear'), x.dead(b, 'Rock')], m = x.dead(a, 'Mage'); stops(x, () => use(x, a, v, /Exile up to two/, { targets: [d[0], m] }), /.+/); use(x, a, v, /Exile up to two/, { targets: d }); assert.deepEqual([x.ch(v).power, x.ch(v).toughness], [2, 2]);
  x.o(v).tapped = false; const gi = x.on(a, 'Giant'); use(x, a, v, /Crew/, { crew: [gi] }); assert.ok(x.ch(v).creature);
});
test('The Ooze: a Mutagen for each counter that leaves, and for each card it exiles', () => {
  const x = start(['The Ooze']), { a, b } = x, o = x.on(a, 'The Ooze'), be = x.on(a, 'Bear'), d = x.dead(b, 'Rock'); x.o(be).counters['+1/+1'] = 2; kill(x, a, be); assert.equal(toks(x, 'Mutagen').length, 2); use(x, a, o, /Exile target card/, { targets: [d] }); assert.equal(toks(x, 'Mutagen').length, 3); kill(x, a, x.on(a, 'Bear')); assert.equal(toks(x, 'Mutagen').length, 3);
});

// ---- enchantments ----
test('Leyline of the Void: their cards are exiled, yours are not', () => {
  const x = start(['Leyline of the Void']), { a, b } = x; x.on(a, 'Leyline of the Void'); const be = x.on(b, 'Bear'); kill(x, b, be); x.play(a, 'Bolt', { targets: [b.id] }); assert.equal(x.mine(b, 'graveyard').length, 0); assert.equal(exiled(x, 'Bear'), 1); assert.equal(inYard(x, a, 'Bolt'), 1); assert.ok(!x.o(x.g.zones.exile[0]).counters?.void);
});
test('Unholy Annex // Ritual Chamber: a card each turn, and a Demon turns the 2 life round', () => {
  const x = start(['Unholy Annex // Ritual Chamber'], { lands: 9 }), { a, b } = x; x.play(a, 'Unholy Annex // Ritual Chamber', { face: 0 }); const [r] = x.g.zones.battlefield.filter((u) => /Annex/.test(x.g.cardName(x.o(u)))); let h = hand(x, a); step(x, 'end'); assert.equal(hand(x, a), h + 1); assert.equal(life(x, a), 18); assert.equal(toks(x, 'Demon').length, 0);
  mainOf(x, a); use(x, a, r, /Unlock Ritual Chamber/); const [d] = toks(x, 'Demon'); assert.ok(x.ch(d.uid).keywords.has('flying')); assert.equal(x.ch(d.uid).power, 6); h = hand(x, a); step(x, 'end'); assert.deepEqual([hand(x, a), life(x, a), life(x, b)], [h + 1, 20, 18]);
});
test('Obsessive Pursuit: Clues at a price, and counters for what you sacrificed', () => {
  const x = start(['Obsessive Pursuit'], { lands: 9 }), { a, b } = x; x.on(a, 'Obsessive Pursuit'); assert.equal(life(x, a), 19); mainOf(x, a); assert.equal(life(x, a), 18); mainOf(x, a); assert.equal(toks(x, 'Clue').length, 3); const m = x.on(a, 'Mage'); for (const c of toks(x, 'Clue')) use(x, a, c.uid, /Draw a card/);
  x.attack(a, [m], b); if (asked(x)) x.say(m); assert.equal(x.plus(m), 3); assert.ok(x.ch(m).keywords.has('lifelink'));
});

// ---- lands ----
test('Great Hall of the Biblioplex: any color for instants and sorceries, and a Wizard for good', () => {
  const x = start(['Great Hall of the Biblioplex'], { lands: 0 }), { a, b } = x, l = x.on(a, 'Great Hall of the Biblioplex'); const u = x.toHand(x.g, a.id, 'Bolt'), v = x.toHand(x.g, a.id, 'Bear'); assert.ok(face(x, a, u).ok); assert.ok(!face(x, a, v).ok); act(x, a, { type: 'cast', uid: u, targets: [b.id] }); assert.deepEqual([life(x, a), life(x, b)], [19, 17]);
  mainOf(x, a); for (let i = 0; i < 6; i++) x.on(a, 'Rainbow'); use(x, a, l, /^\{5\}/); assert.deepEqual([x.ch(l).power, x.ch(l).toughness], [2, 4]); assert.match(x.ch(l).type, /Land Creature.*Wizard/); x.play(a, 'Bolt', { targets: [b.id] }); assert.equal(x.ch(l).power, 3); mainOf(x, a); assert.equal(x.ch(l).power, 2);
});
test('The Unicomplex: untapped beside two lands, and then a creature card on top or a surveil', () => {
  const x = start(['The Unicomplex'], { lands: 1 }), { a } = x, d = x.dead(a, 'Giant'); let u = fresh(x, a, 'The Unicomplex'); assert.ok(x.o(u).tapped); assert.equal(asked(x), 0); u = fresh(x, a, 'The Unicomplex'); assert.ok(!x.o(u).tapped); x.say(x.g.choices[0].options[0].value); if (asked(x)) x.say(d); assert.equal(names(x, a, 'library')[0], 'Giant');
  fresh(x, a, 'The Unicomplex'); if (asked(x)) x.say(x.g.choices[0].options.at(-1).value); assert.ok(a.peek); peeked(x, a);
});
test('The Tabernacle at Pendrell Vale: {1} a turn for each creature, or it is destroyed', () => {
  const x = start(['The Tabernacle at Pendrell Vale'], { lands: 1 }), { a, b, g } = x; x.on(b, 'The Tabernacle at Pendrell Vale'); const m = x.on(a, 'Mage'); nextTurn(x); nextTurn(x); x.s();
  assert.equal(g.turn.active, a.id); assert.equal(g.choices[0].pid, a.id); x.say(g.choices[0].options[0].value); assert.ok(x.o(m)); assert.ok(x.o(field(x, a, 'Rainbow')[0]).tapped);
  nextTurn(x); nextTurn(x); x.s(); x.say(g.choices[0].options.at(-1).value); assert.ok(!x.o(m));
});
test('Soulstone Sanctuary: a 3/3 of every creature type, for good', () => {
  const x = start(['Soulstone Sanctuary', 'Momo, Friendly Flier']), { a } = x, l = x.on(a, 'Soulstone Sanctuary'); use(x, a, l, /^\{4\}/); mainOf(x, a); assert.deepEqual([x.ch(l).power, x.ch(l).toughness], [3, 3]); assert.ok(x.ch(l).keywords.has('vigilance')); assert.ok(matches(x.g, 'creature.Goblin', x.o(l), {})); assert.match(x.ch(l).type, /Land/);
});
test('Crumbling Vestige: tapped, with one mana of any color as it enters', () => { const x = start(['Crumbling Vestige']), { a } = x, l = fresh(x, a, 'Crumbling Vestige'); assert.ok(x.o(l).tapped); x.say(x.g.choices[0].options.find((o) => /G/.test(o.label)).value); assert.equal(pool(x, a).G, 1); });
test('Restless Cottage: a 4/4 that brings Food and eats a graveyard card', () => {
  const x = start(['Restless Cottage']), { a, b } = x, l = x.on(a, 'Restless Cottage'); x.dead(b, 'Bear'); use(x, a, l, /^\{2\}\{B\}\{G\}/); assert.equal(x.ch(l).power, 4); x.o(l).tapped = false; x.attack(a, [l], b); if (asked(x)) x.say(x.mine(b, 'graveyard')[0]); assert.equal(toks(x, 'Food').length, 1); assert.equal(exiled(x, 'Bear'), 1);
});
test('Dalkovan Encampment: two attacking Warriors, until the end step', () => {
  const x = start(['Dalkovan Encampment', 'Swamp Test']), { a, b } = x; assert.ok(x.o(x.on(a, 'Dalkovan Encampment')).tapped); x.on(a, 'Swamp Test'); const l = x.on(a, 'Dalkovan Encampment'); assert.ok(!x.o(l).tapped); const m = x.on(a, 'Mage'); use(x, a, l, /^\{2\}\{W\}/); x.fight(a, [m], b); assert.equal(life(x, b), 17); assert.equal(toks(x, 'Warrior').length, 2); nextTurn(x); assert.equal(toks(x, 'Warrior').length, 0);
});

// ---- creatures ----
test('Quantum Riddler: one more card with one or fewer in hand, and warp', () => {
  const x = start(['Quantum Riddler']), { a, g } = x; emptyHand(x, a); const u = x.toHand(g, a.id, 'Quantum Riddler'); act(x, a, { type: 'cast', uid: u, alt: 'warp' }); assert.equal(hand(x, a), 2); drawCards(g, a.id, 1); assert.equal(hand(x, a), 3); emptyHand(x, a, 1); drawCards(g, a.id, 2); assert.equal(hand(x, a), 4);
  step(x, 'end'); assert.equal(exiled(x, 'Quantum Riddler'), 1);
});
test('Salt Vampire: takes a nonland card and gives them another', () => {
  const x = start(['Salt Vampire']), { a, b } = x; emptyHand(x, b); x.toHand(x.g, b.id, 'Rainbow'); const gi = x.toHand(x.g, b.id, 'Giant'); fresh(x, a, 'Salt Vampire'); if (x.g.choices[0].options.some((o) => o.value === b.id)) x.say(b.id);
  assert.ok(x.g.choices[0].options.find((o) => o.label === 'Rainbow').disabled); x.say(gi); assert.equal(exiled(x, 'Giant'), 1); assert.equal(hand(x, b), 2); fresh(x, a, 'Salt Vampire'); if (asked(x)) none(x); assert.equal(hand(x, b), 2);
});
test('Atraxa, Grand Unifier: one card of each type from the top ten', () => {
  const x = start(['Atraxa, Grand Unifier', 'Glory']), { a } = x; for (const n of ['Bear', 'Bear', 'Giant', 'Rock', 'Bolt', 'Study', 'Glory', 'Rainbow', 'Rainbow', 'Mage']) top(x, a, n); emptyHand(x, a); const had = new Set(x.mine(a, 'library').slice(0, 10)); void had; fresh(x, a, 'Atraxa, Grand Unifier');
  const seen = []; while (asked(x)) { const c = x.g.choices[0]; seen.push(c.prompt); x.say(c.options[0].value); } assert.equal(seen.length, 6); assert.deepEqual(names(x, a, 'hand').sort().length, 6); for (const n of ['Rock', 'Bolt', 'Study', 'Glory', 'Rainbow']) assert.ok(names(x, a, 'hand').includes(n), n);
});
test('Containment Priest: creatures that weren’t cast are exiled instead', () => {
  const x = start(['Containment Priest', 'Show and Tell']), { a, b } = x; x.on(a, 'Containment Priest'); x.play(a, 'Bear'); assert.equal(field(x, a, 'Bear').length, 1); const gi = x.toHand(x.g, b.id, 'Giant'); act(x, b, { type: 'move', uid: gi, to: 'battlefield', free: true }); assert.equal(field(x, b, 'Giant').length, 0); assert.equal(exiled(x, 'Giant'), 1); x.on(b, 'Rock'); assert.equal(field(x, b, 'Rock').length, 1);
});
test('Thor, God of Thunder: a card back until the end of your next turn, and lightning for noncreature spells', () => {
  const x = start(['Thor, God of Thunder', 'Sword', 'Zap']), { a, b } = x; x.dead(a, 'Giant'); const d = x.dead(a, 'Zap'); x.dead(a, 'Sword'); fresh(x, a, 'Thor, God of Thunder'); assert.equal(x.g.choices[0].options.length, 2); x.say(d); const e = x.g.zones.exile[0]; assert.ok(face(x, a, e).ok); nextTurn(x); nextTurn(x); step(x, 'main1');
  act(x, a, { type: 'cast', uid: e }); x.say(b.id); assert.equal(life(x, b), 18); nextTurn(x); x.play(a, 'Bolt', { targets: [b.id] }); x.say(b.id); assert.equal(life(x, b), 14);
});
test('Faerie Macabre: discarded to exile two graveyard cards', () => {
  const x = start(['Faerie Macabre']), { a, b } = x, d = [x.dead(b, 'Bear'), x.dead(a, 'Rock')], u = x.toHand(x.g, a.id, 'Faerie Macabre'); use(x, a, u, /Discard this card/, { targets: d }); assert.equal(exiled(x, 'Bear') + exiled(x, 'Rock'), 2); assert.equal(inYard(x, a, 'Faerie Macabre'), 1);
});
test('Dark Matter Manipulator: mills three, and +2/+0 for each seven cards', () => {
  const x = start(['Dark Matter Manipulator']), { a } = x, m = x.on(a, 'Dark Matter Manipulator'); assert.equal(x.mine(a, 'graveyard').length, 3); assert.equal(x.ch(m).power, 1); for (let i = 0; i < 4; i++) x.dead(a, 'Rainbow'); assert.equal(x.ch(m).power, 3); for (let i = 0; i < 7; i++) x.dead(a, 'Rainbow'); assert.deepEqual([x.ch(m).power, x.ch(m).toughness], [5, 2]);
});
test('Sneaky Snacker: back tapped with your third card', () => {
  const x = start(['Sneaky Snacker']), { a, g } = x; x.dead(a, 'Sneaky Snacker'); x.play(a, 'Study'); assert.equal(field(x, a, 'Sneaky Snacker').length, 0); drawCards(g, a.id, 1); act(x, a, { type: 'move', uid: x.toHand(g, a.id, 'Rock'), to: 'battlefield', free: true }); const [s] = field(x, a, 'Sneaky Snacker'); assert.ok(x.o(s).tapped);
});
test('Emeritus of Ideation: three cards, and eight from the graveyard to do it again', () => {
  const N = 'Emeritus of Ideation // Ancestral Recall', x = start([N]), { a, b } = x, e = x.on(a, N); assert.ok(x.o(e).prepared); const h = hand(x, a); act(x, a, { type: 'cast', uid: e, face: 1, targets: [a.id] }); assert.equal(hand(x, a), h + 3); assert.ok(!x.o(e).prepared); for (let i = 0; i < 9; i++) x.dead(a, 'Rainbow');
  x.attack(a, [e], b); x.say('yes'); x.say(...x.mine(a, 'graveyard').slice(0, 8)); assert.ok(x.o(e).prepared); assert.equal(x.mine(a, 'graveyard').length, 1);
});
test('Moonshadow: one counter off however many permanent cards go to the graveyard together', () => {
  const x = start(['Moonshadow']), { a, b } = x, m = x.on(a, 'Moonshadow'); assert.deepEqual([x.ch(m).power, x.o(m).counters['-1/-1']], [1, 6]); x.dead(a, 'Rainbow'); assert.equal(x.ch(m).power, 2); x.dead(a, 'Bolt'); x.dead(b, 'Bear'); assert.equal(x.ch(m).power, 2); const be = x.on(a, 'Bear'), ma = x.on(a, 'Mage'); void be; void ma; x.play(a, 'Study'); assert.equal(x.ch(m).power, 2); kill(x, a, be); assert.equal(x.ch(m).power, 3);
});
test('Sunspine Lynx: no life, no prevention, and nonbasic lands hurt', () => {
  const x = start(['Sunspine Lynx', 'Prismatic Strands', 'Peak'], { lands: 4 }), { a, b } = x; x.on(a, 'Peak'); x.on(b, 'Rainbow'); x.on(a, 'Sunspine Lynx'); assert.deepEqual([life(x, a), life(x, b)], [16, 15]); x.play(a, 'Prismatic Strands'); x.say('Red'); x.play(a, 'Bolt', { targets: [b.id] }); assert.equal(life(x, b), 12);
});
test('Captain James T. Kirk: one of three, or as many as you like with an empty hand', () => {
  const x = start(['Captain James T. Kirk']), { a, b } = x; const k = fresh(x, a, 'Captain James T. Kirk'); x.say('officer'); assert.equal(toks(x, 'Officer').length, 1); emptyHand(x, a); x.o(k).summoningSick = false; x.attack(a, [k], b); x.say('loot', 'officer', 'pump'); assert.equal(hand(x, a), 1); assert.equal(toks(x, 'Officer').length, 2); assert.equal(x.ch(k).power, 3);
  const y = start(['Captain James T. Kirk']), h = hand(y, y.a) ; fresh(y, y.a, 'Captain James T. Kirk'); y.say('loot'); y.say(y.g.choices[0].options[0].value); assert.ok(hand(y, y.a) >= h - 1); assert.equal(y.mine(y.a, 'graveyard').length, 1);
});
test('Obsidian Charmaw: cheaper for lands that could make {C}, and it takes one', () => {
  const x = start(['Obsidian Charmaw', 'Waste', 'Peak']), { a, b } = x, w = x.on(b, 'Waste'); x.on(b, 'Waste'); x.on(b, 'Peak'); const u = x.toHand(x.g, a.id, 'Obsidian Charmaw'); assert.equal(face(x, a, u).cost, '{1}{R}{R}'); act(x, a, { type: 'cast', uid: u }); assert.ok(x.g.choices[0].options.every((o) => o.label !== 'Peak')); x.say(w); assert.ok(!x.o(w));
});
test('Murktide Regent: a counter for each spell delved, and for each that leaves after', () => {
  const x = start(['Murktide Regent', 'Plunder the Trollshaws'], { lands: 5 }), { a } = x, d = [x.dead(a, 'Bolt'), x.dead(a, 'Study'), x.dead(a, 'Bear')]; x.dead(a, 'Plunder the Trollshaws'); x.play(a, 'Murktide Regent', { delve: d }); const [m] = field(x, a, 'Murktide Regent'); assert.equal(x.plus(m), 2); mainOf(x, a);
  act(x, a, { type: 'cast', uid: x.mine(a, 'graveyard').find((u) => /Plunder/.test(x.g.cardName(x.o(u)))), alt: 'flashback' }); assert.equal(x.plus(m), 3);
});
test('Guiding Hydra: shares a counter with the others', () => {
  const x = start(['Guiding Hydra']), { a } = x, m = x.on(a, 'Mage'); x.play(a, 'Guiding Hydra', { x: 2 }); const [h] = field(x, a, 'Guiding Hydra'); assert.equal(x.plus(h), 2); step(x, 'beginCombat'); x.say('yes'); assert.deepEqual([x.plus(h), x.plus(m)], [1, 1]);
});
test('Sanctifier en-Vec: black and red cards are exiled, now and from now on', () => {
  const x = start(['Sanctifier en-Vec']), { a, b } = x; x.dead(b, 'Bear'); x.dead(b, 'Mage'); const s = x.on(a, 'Sanctifier en-Vec'); assert.deepEqual(names(x, b, 'graveyard'), ['Mage']); kill(x, a, x.on(a, 'Giant')); x.play(a, 'Bolt', { targets: [b.id] }); assert.equal(x.mine(a, 'graveyard').length, 0); kill(x, b, x.on(b, 'Mage')); assert.equal(x.mine(b, 'graveyard').length, 2); stops(x, () => x.play(a, 'Bolt', { targets: [s] }), /target/i);
});
test('The Wondrous Wasp: taps it, and it has no abilities while she stays', () => {
  const x = start(['The Wondrous Wasp', 'Pinger']), { a, b } = x, p = x.on(b, 'Pinger'), w = fresh(x, a, 'The Wondrous Wasp'); x.say(p); assert.ok(x.o(p).tapped); x.o(p).tapped = false; assert.ok(!x.g.stateFor(b.id).mana.abilities?.[p]?.length); stops(x, () => use(x, b, p, /damage/, { targets: [a.id] }), /.+/); kill(x, a, w); use(x, b, p, /damage/, { targets: [a.id] }); assert.equal(life(x, a), 19);
});
test('Sage of the Skies: a token copy after another spell', () => { const x = start(['Sage of the Skies']), { a } = x; x.play(a, 'Sage of the Skies'); assert.equal(field(x, a, 'Sage of the Skies').length, 1); x.play(a, 'Sage of the Skies'); assert.equal(field(x, a, 'Sage of the Skies').length, 3); assert.equal(toks(x, 'Sage of the Skies').length, 1); });
test('Momo, Friendly Flier: the first flier each of your turns costs {1} less', () => {
  const x = start(['Momo, Friendly Flier', 'Aven']), { a, b } = x, m = x.on(a, 'Momo, Friendly Flier'), u = x.toHand(x.g, a.id, 'Aven'); assert.equal(face(x, a, x.toHand(x.g, a.id, 'Giant')).cost, '{4}{R}'); assert.equal(face(x, a, u).cost, '{1}{W}'); x.play(a, 'Aven'); assert.equal(x.ch(m).power, 2); const v = x.mine(a, 'hand').find((k) => x.g.cardName(x.o(k)) === 'Aven'); if (v) assert.equal(face(x, a, v).cost, '{2}{W}'); void b;
});
test('Nurturing Pixie: a permanent back to hand, and a counter', () => {
  const x = start(['Nurturing Pixie']), { a } = x, r = x.on(a, 'Rock'); const p = fresh(x, a, 'Nurturing Pixie'); x.say(r); assert.ok(names(x, a, 'hand').includes('Rock')); assert.equal(x.plus(p), 1); const q = fresh(x, a, 'Nurturing Pixie'); if (asked(x)) none(x); assert.equal(x.plus(q), 0);
});
test('Hogaak, Arisen Necropolis: never mana, only creatures and the graveyard', () => {
  const x = start(['Hogaak, Arisen Necropolis', 'Zed'], { lands: 9 }), { a } = x, h = x.dead(a, 'Hogaak, Arisen Necropolis'); const d = []; for (let i = 0; i < 5; i++) d.push(x.dead(a, 'Rainbow')); assert.ok(!face(x, a, h)?.ok); stops(x, () => x.g.act(a.id, { type: 'cast', uid: h, delve: d }), /mana/);
  const c = [x.on(a, 'Zed'), x.on(a, 'Elf Mite')]; assert.ok(face(x, a, h).ok); act(x, a, { type: 'cast', uid: h, delve: d, convoke: c }); assert.equal(field(x, a, 'Hogaak, Arisen Necropolis').length, 1); assert.ok(x.o(c[0]).tapped);
});
test('Leatherhead, Swamp Stalker: her hexproof counter for an artifact or enchantment', () => {
  const x = start(['Leatherhead, Swamp Stalker']), { a, b } = x, l = x.on(a, 'Leatherhead, Swamp Stalker'), r = x.on(b, 'Rock'); assert.ok(x.ch(l).keywords.has('hexproof')); x.fight(a, [l], b); x.say('hexproof'); if (asked(x)) x.say(r); assert.ok(!x.o(r)); assert.ok(!x.ch(l).keywords.has('hexproof')); assert.equal(life(x, b), 15);
});
test('Steamcore Scholar: two cards, and one spell or flier is enough to discard', () => {
  const x = start(['Steamcore Scholar', 'Aven']), { a } = x; emptyHand(x, a); const u = x.toHand(x.g, a.id, 'Steamcore Scholar'), v = x.toHand(x.g, a.id, 'Aven'); x.toHand(x.g, a.id, 'Rock'); act(x, a, { type: 'move', uid: u, to: 'battlefield', free: true }); x.say(v); assert.equal(hand(x, a), 3); assert.equal(inYard(x, a, 'Aven'), 1);
  const w = fresh(x, a, 'Steamcore Scholar'); void w; if (x.g.choices[0].options.length && x.g.choices[0].min === 0) none(x); x.say(...x.g.choices[0].options.slice(0, 2).map((o) => o.value)); assert.equal(x.mine(a, 'graveyard').length, 3);
});
test('Sphinx of False Conclusions: loots as it attacks, and a token takes its place once', () => {
  const x = start(['Sphinx of False Conclusions']), { a, b } = x, s = x.on(a, 'Sphinx of False Conclusions'), h = hand(x, a); x.attack(a, [s], b); x.say(x.g.choices[0].options[0].value); assert.equal(hand(x, a), h); kill(x, a, s); const [t] = toks(x, 'Sphinx of False Conclusions'); assert.ok(t); assert.equal(x.ch(t.uid).power, 4); kill(x, a, t.uid); assert.equal(field(x, a, 'Sphinx of False Conclusions').length, 0);
});
test('Graveyard Trespasser // Graveyard Glutton: a card each time, two at night, and life for the creatures', () => {
  const N = 'Graveyard Trespasser // Graveyard Glutton', x = start([N]), { a, b, g } = x, d = x.dead(b, 'Bear'); const t = fresh(x, a, N) ?? g.zones.battlefield.at(-1); x.say(d); assert.equal(exiled(x, 'Bear'), 1); assert.deepEqual([life(x, a), life(x, b)], [21, 19]); assert.equal(g.day, 'day'); void t;
  const u = g.zones.battlefield.find((v) => /Trespasser/.test(g.cardName(x.o(v)))); assert.ok(x.ch(u).keywords.size); g.day = 'night'; x.o(u).face = 1; assert.equal(x.ch(u).power, 4); const e = [x.dead(b, 'Bear'), x.dead(b, 'Giant')]; x.o(u).summoningSick = false; x.attack(a, [u], b); x.say(...e); assert.deepEqual([life(x, a), life(x, b)], [23, 17]);
  mainOf(x, b); emptyHand(x, b); const v = g.zones.battlefield.find((k) => /Graveyard (Trespasser|Glutton)/.test(g.cardName(x.o(k)))), z = x.toHand(g, b.id, 'Bolt'); x.toHand(g, b.id, 'Rock'); x.g.act(b.id, { type: 'cast', uid: z, targets: [v] }); x.s(); assert.equal(g.choices[0].pid, b.id); x.say('pay'); if (g.choices[0]?.options.length) x.say(g.choices[0].options[0].value); assert.equal(inYard(x, b, 'Rock'), 1);
});
test('Seasoned Pyromancer: two for two, with an Elemental for each nonland card', () => {
  const x = start(['Seasoned Pyromancer']), { a } = x; emptyHand(x, a); const u = x.toHand(x.g, a.id, 'Seasoned Pyromancer'); x.toHand(x.g, a.id, 'Rock'); x.toHand(x.g, a.id, 'Rainbow'); act(x, a, { type: 'move', uid: u, to: 'battlefield', free: true }); assert.equal(toks(x, 'Elemental').length, 1); assert.equal(hand(x, a), 2);
  const d = x.dead(a, 'Seasoned Pyromancer'); use(x, a, d, /Exile this card/); assert.equal(toks(x, 'Elemental').length, 3); assert.equal(exiled(x, 'Seasoned Pyromancer'), 1);
});
test('Subtlety: evoked with a blue card, and the spell goes where its owner says', () => {
  const x = start(['Subtlety']), { a, b } = x; mainOf(x, b); const s = cast(x, b, 'Giant'), m = x.toHand(x.g, a.id, 'Mage'), u = x.toHand(x.g, a.id, 'Subtlety'); act(x, a, { type: 'cast', uid: u, alt: 'evoke', exileHand: [m] }); if (x.g.choices[0]?.options.some((o) => o.value === s)) x.say(s); for (let i = 0; i < 4 && asked(x) && x.g.choices[0].kind === 'triggerOrder'; i++) x.say(x.g.choices[0].options[0].value); if (asked(x) && x.g.choices[0].options.some((o) => o.value === s)) x.say(s); x.say('bottom');
  assert.equal(names(x, b, 'library').at(-1), 'Giant'); assert.equal(field(x, a, 'Subtlety').length, 0); assert.equal(exiled(x, 'Mage'), 1);
});
test('Refurbished Familiar: affinity, and a card from each of them or for you', () => {
  const x = start(['Refurbished Familiar']), { a, b } = x; x.on(a, 'Rock'); const u = x.toHand(x.g, a.id, 'Refurbished Familiar'); assert.equal(face(x, a, u).cost, '{2}{B}'); emptyHand(x, b, 2); act(x, a, { type: 'cast', uid: u }); x.say(x.g.choices[0].options[0].value); assert.equal(hand(x, b), 1); emptyHand(x, b); const h = hand(x, a); fresh(x, a, 'Refurbished Familiar'); assert.equal(hand(x, a), h + 1 - 0);
});
test('Surrak, Elusive Hunter: a card when they aim at your creatures or creature spells', () => {
  const x = start(['Surrak, Elusive Hunter', 'Nope']), { a, b } = x; x.on(a, 'Surrak, Elusive Hunter'); const m = x.on(a, 'Mage'); let h = hand(x, a); x.play(b, 'Bolt', { targets: [m] }); assert.equal(hand(x, a), h + 1); x.play(a, 'Bolt', { targets: [b.id] }); const s = cast(x, a, 'Giant'); h = hand(x, a); cast(x, b, 'Nope', { targets: [s] }); x.s(); assert.equal(hand(x, a), h + 1); const r = x.on(a, 'Rock'); void r;
});
test('Nyxborn Hydra: a creature of X, or an Aura that shares its counters', () => {
  const x = start(['Nyxborn Hydra']), { a } = x, m = x.on(a, 'Mage'); x.play(a, 'Nyxborn Hydra', { x: 1 }); assert.equal(x.ch(field(x, a, 'Nyxborn Hydra')[0]).power, 1); x.play(a, 'Nyxborn Hydra', { x: 3, alt: 'bestow', targets: [m] }); const au = field(x, a, 'Nyxborn Hydra').find((u) => x.o(u).attachedTo === m); assert.ok(au); assert.deepEqual([x.ch(m).power, x.ch(m).toughness], [4, 4]); assert.ok(x.ch(m).keywords.has('trample') && x.ch(m).keywords.has('reach'));
  kill(x, a, m); assert.deepEqual([x.ch(au).power, x.ch(au).toughness], [3, 4]);
});
test('Doorkeeper Thrull: artifacts and creatures entering trigger nothing', () => { const x = start(['Doorkeeper Thrull', 'Welcomer', 'Lembas', 'Obsessive Pursuit']), { a } = x; x.on(a, 'Doorkeeper Thrull'); const h = hand(x, a); x.on(a, 'Welcomer'); x.on(a, 'Lembas'); assert.ok(!a.peek); assert.equal(hand(x, a), h); x.on(a, 'Obsessive Pursuit'); assert.equal(life(x, a), 19); });
test('Hired Claw: 1 damage when Lizards attack, and a counter once they have lost life', () => {
  const x = start(['Hired Claw', 'Lizard Kid']), { a, b } = x, c = x.on(a, 'Hired Claw'), k = x.on(a, 'Lizard Kid'), m = x.on(a, 'Mage'); stops(x, () => use(x, a, c, /counter/), /lost life/); x.attack(a, [k], b); assert.equal(life(x, b), 19); use(x, a, c, /counter/); assert.equal(x.plus(c), 1); stops(x, () => use(x, a, c, /counter/), /once/); mainOf(x, a); x.attack(a, [m], b); assert.equal(life(x, b), 19);
});
test('Lavinia, Azorius Renegade: no noncreature spell above their lands, and no free ones', () => {
  const x = start(['Lavinia, Azorius Renegade', 'Sword', 'Fireblast', 'Peak', 'Karn Test'], { lands: 2 }), { a, b } = x; x.on(a, 'Lavinia, Azorius Renegade'); mainOf(x, b); x.play(b, 'Sword'); assert.equal(field(x, b, 'Sword').length, 1); x.on(b, 'Rock'); x.on(b, 'Rock'); stops(x, () => x.play(b, 'Karn Test'), /number of lands/); x.on(b, 'Rainbow'); x.on(b, 'Peak'); x.on(b, 'Peak'); x.on(b, 'Peak'); x.play(b, 'Fireblast', { alt: 'sacrifice two Mountains', targets: [a.id] }); assert.equal(life(x, a), 20); assert.equal(inYard(x, b, 'Fireblast'), 1);
});
test('Spellstutter Sprite: as far as your Faeries reach', () => {
  const x = start(['Spellstutter Sprite', 'Nurturing Pixie']), { a, b } = x; mainOf(x, b); const s = cast(x, b, 'Golem'); cast(x, a, 'Spellstutter Sprite'); x.s(); void s; assert.equal(field(x, b, 'Golem').length, 1); const t = cast(x, b, 'Golem'); cast(x, a, 'Spellstutter Sprite'); for (let i = 0; i < 4; i++) { x.s(); if (asked(x)) x.say(t); } assert.equal(field(x, b, 'Golem').length, 1); assert.ok(inYard(x, b, 'Golem'));
});
test('Okiba-Gang Shinobi: two cards with each hit', () => {
  const x = start(['Okiba-Gang Shinobi']), { a, b } = x, m = x.on(a, 'Mage'), u = x.toHand(x.g, a.id, 'Okiba-Gang Shinobi'); emptyHand(x, b, 3); x.attack(a, [m], b); for (let i = 0; i < 8 && x.g.turn.step !== 'blockers'; i++) { x.g.act(a.id, { type: 'nextStep' }); x.s(); } x.g.act(b.id, { type: 'declareBlockers' }); x.s(); use(x, a, u, /ninjutsu/i, { targets: [m] }); x.hit(); x.say(...x.g.choices[0].options.slice(0, 2).map((o) => o.value)); assert.equal(hand(x, b), 1); assert.equal(life(x, b), 17);
});

// ---- planeswalkers ----
test('Kaito, Bane of Nightmares: a 3/4 Ninja with hexproof on your turns, and a walker on theirs', () => {
  const x = start(['Kaito, Bane of Nightmares']), { a, b } = x, k = x.on(a, 'Kaito, Bane of Nightmares'); assert.equal(x.o(k).counters.loyalty, 4); const c = x.ch(k); assert.ok(c.creature && c.keywords.has('hexproof')); assert.deepEqual([c.power, c.toughness], [3, 4]); assert.ok(!/Planeswalker/.test(c.type)); use(x, a, k, /^\+1/); assert.equal(x.ch(k).power, 4); assert.equal(x.o(k).counters.loyalty, 5);
  x.fight(a, [k], b); assert.equal(life(x, b), 16); mainOf(x, b); assert.ok(!x.ch(k).creature); assert.match(x.ch(k).type, /Planeswalker/); mainOf(x, a); x.play(a, 'Bolt', { targets: [b.id] }); const h = hand(x, a); use(x, a, k, /^0/); peeked(x, a); x.s(); assert.equal(hand(x, a), h + 1);
  mainOf(x, a); const gi = x.on(b, 'Giant'); use(x, a, k, /^−2/, { targets: [gi] }); assert.ok(x.o(gi).tapped); assert.equal(x.o(gi).counters.stun, 2); assert.equal(x.o(k).counters.loyalty, 3);
});
