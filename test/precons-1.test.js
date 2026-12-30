// The Scrappy Survivors, Eldrazi Unbound and Klingon Fury precons: rad counters, "opponents you attacked this turn", colorless
// matters, Parley, and their legends (drafter-precon.js, scripts-precon.js, effects-precon.js).
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { characteristics, hasKeyword } from '../server/game/layers.js';
import { scriptStatus } from '../server/cards/status.js';
import { cantAttack, goadProblem, goadedTargets } from '../server/game/combat.js';
import { castableFor } from '../server/game/mana.js';
import { matches } from '../server/game/targets-filter.js';
import { preconEffects } from '../server/game/effects-precon.js';

const CARDS = [
  ["Dogmeat, Ever Loyal","{R}","Legendary Creature — Dog","When Dogmeat enters, mill five cards, then return an Aura or Equipment card from your graveyard to your hand.\nWhenever a creature you control that's enchanted or equipped attacks, create a Junk token.","3/3",["Mill"]],
  ["Preston Garvey, Minuteman","{R}","Legendary Creature — Human Soldier","At the beginning of combat on your turn, create a green Aura enchantment token named Settlement attached to up to one target land you control. It has enchant land and \"Enchanted land has '{T}: Add one mana of any color.'\"\nWhenever Preston Garvey attacks, untap each enchanted permanent you control.","4/4",[]],
  ["Pre-War Formalwear","{R}","Artifact — Equipment","When this Equipment enters, return target creature card with mana value 3 or less from your graveyard to the battlefield and attach this Equipment to it.\nEquipped creature gets +2/+2 and has vigilance.\nEquip {3}","",["Equip"]],
  ["Vault 101: Birthday Party","{R}","Enchantment — Saga","\nI — Create a 1/1 white Human Soldier creature token and a Food token.\nII, III — You may put an Aura or Equipment card from your hand or graveyard onto the battlefield. If an Equipment is put onto the battlefield this way, you may attach it to a creature you control.","",["Food"]],
  ["Vault 21: House Gambit","{R}","Enchantment — Saga","\nI, II — Discard a card, then draw a card.\nIII — Reveal up to five nonland cards from your hand. For each of those cards that has the same mana value as another card revealed this way, create a Treasure token.","",["Treasure"]],
  ["Duchess, Wayward Tavernkeep","{R}","Legendary Creature — Human Citizen","Hunters for Hire — Whenever a creature you control deals combat damage to a player, put a quest counter on it.\n{1}, Remove a quest counter from a permanent you control: Create a Junk token.","4/3",["Hunters for Hire"]],
  ["Animal Friend","{R}","Enchantment — Aura","Enchant creature\nEnchanted creature has \"Whenever this creature attacks, create a 1/1 green Squirrel creature token. Put a +1/+1 counter on that token for each Aura and Equipment attached to this creature other than Animal Friend.\"","",["Enchant"]],
  ["Strong Back","{R}","Enchantment — Aura","Enchant creature\nEquip abilities you activate that target enchanted creature cost {3} less to activate.\nAura spells you cast that target enchanted creature cost {3} less to cast.\nEnchanted creature gets +2/+2 for each Aura and Equipment attached to it.","",["Enchant"]],
  ["Cait, Cage Brawler","{R}","Legendary Creature — Human Warrior","During your turn, Cait has indestructible.\nWhenever Cait attacks, you and defending player each draw a card, then discard a card. Put two +1/+1 counters on Cait if you discarded the card with the greatest mana value among those cards or tied for greatest.","1/1",[]],
  ["Cass, Hand of Vengeance","{R}","Legendary Creature — Human Ranger","Vigilance\nWhenever Cass or another creature you control dies, if it was enchanted or equipped, return any number of Aura cards that were attached to it from your graveyard to the battlefield attached to target creature, then attach any number of Equipment that were attached to it to that creature.","4/3",["Vigilance"]],
  ["Inventory Management","{R}","Instant","Split second\nFor each Aura and Equipment you control, you may attach it to a creature you control.","",["Split second"]],
  ["Moira Brown, Guide Author","{R}","Legendary Creature — Human Citizen","When Moira Brown enters, create a colorless Book Equipment artifact token named Wasteland Survival Guide with \"Equipped creature gets +1/+1 for each quest counter among permanents you control\" and equip {1}.\nWhenever you attack, put a quest counter on target nonland permanent you control.","2/3",[]],
  ["Three Dog, Galaxy News DJ","{R}","Legendary Creature — Human Bard","Whenever you attack, you may pay {2} and sacrifice an Aura attached to Three Dog. When you sacrifice an Aura this way, for each other attacking creature you control, create a token that's a copy of that Aura attached to that creature.","1/5",[]],
  ["Promise of Loyalty","{R}","Sorcery","Each player puts a vow counter on a creature they control and sacrifices the rest. Each of those creatures can't attack you or planeswalkers you control for as long as it has a vow counter on it.","",[]],
  ["Single Combat","{R}","Sorcery","Each player chooses a creature or planeswalker they control, then sacrifices the rest. Players can't cast creature or planeswalker spells until the end of your next turn.","",[]],
  ["Bighorner Rancher","{R}","Creature — Human Ranger","Vigilance\n{T}: Add an amount of {G} equal to the greatest power among creatures you control.\nSacrifice this creature: You gain life equal to the greatest toughness among other creatures you control.","2/5",["Vigilance"]],
  ["Super Mutant Scavenger","{R}","Creature — Mutant Warrior","Trample\nWhen this creature enters or dies, return up to one target Aura or Equipment card from your graveyard to your hand.","5/5",["Trample"]],
  ["Agility Bobblehead","{3}","Artifact — Bobblehead","{T}: Add one mana of any color.\n{3}, {T}: Up to X target creatures you control each gain haste until end of turn and can't be blocked this turn except by creatures with haste, where X is the number of Bobbleheads you control as you activate this ability.","",[]],
  ["Perception Bobblehead","{3}","Artifact — Bobblehead","{T}: Add one mana of any color.\n{3}, {T}: Look at the top X cards of your library, where X is the number of Bobbleheads you control. You may cast a spell with mana value 3 or less from among them without paying its mana cost. Put the rest on the bottom of your library in a random order.","",[]],
  ["Brass Knuckles","{4}","Artifact — Equipment","When you cast this spell, copy it.\nEquipped creature has double strike as long as two or more Equipment are attached to it.\nEquip {1}","",["Equip"]],
  ["Zhulodok, Void Gorger","{5}{C}","Legendary Creature — Eldrazi","Colorless spells you cast from your hand with mana value 7 or greater have \"Cascade, cascade.\"","7/4",[]],
  ["Omarthis, Ghostfire Initiate","{X}{X}","Legendary Creature — Spirit Snake","Omarthis enters with X +1/+1 counters on it.\nWhenever you put one or more +1/+1 counters on another colorless creature, you may put a +1/+1 counter on Omarthis.\nWhen Omarthis dies, manifest a number of cards from the top of your library equal to the number of counters on it.","0/0",["Manifest"]],
  ["Kozilek, the Great Distortion","{8}{C}{C}","Legendary Creature — Eldrazi","When you cast this spell, if you have fewer than seven cards in hand, draw cards equal to the difference.\nMenace\nDiscard a card with mana value X: Counter target spell with mana value X.","12/12",["Menace"]],
  ["Abstruse Archaic","{4}","Creature — Avatar","Vigilance\n{1}, {T}: Copy target activated or triggered ability you control from a colorless source. You may choose new targets for the copy.","3/4",["Vigilance"]],
  ["Calamity of the Titans","{4}{C}{C}","Sorcery","As an additional cost to cast this spell, reveal a colorless creature card from your hand.\nExile each creature and planeswalker with mana value less than the revealed card's mana value.","",[]],
  ["Titan's Presence","{3}","Instant","As an additional cost to cast this spell, reveal a colorless creature card from your hand.\nExile target creature if its power is less than or equal to the revealed card's power.","",[]],
  ["Desecrate Reality","{7}","Instant","For each opponent, exile up to one target permanent that player controls with an even mana value.\nAdamant — If at least three colorless mana was spent to cast this spell, return a permanent card with an odd mana value from your graveyard to the battlefield.","",["Adamant"]],
  ["Flayer of Loyalties","{8}{C}{C}","Creature — Eldrazi","When you cast this spell, gain control of target creature until end of turn. Untap that creature. Until end of turn, it has base power and toughness 10/10 and gains trample, annihilator 2, and haste.\nAnnihilator 2\nTrample","10/10",["Annihilator","Trample"]],
  ["Rise of the Eldrazi","{9}{C}{C}{C}","Sorcery","This spell can't be countered.\nDestroy target permanent. Target player draws four cards. Take an extra turn after this one.\nExile Rise of the Eldrazi.","",[]],
  ["Skittering Cicada","{3}","Creature — Insect","Flash\nYou may cast colorless spells as though they had flash.\nWhenever you cast a colorless spell, until end of turn, this creature gains trample and gets +X/+X, where X is that spell's mana value.","2/2",["Flash"]],
  ["Ugin's Mastery","{4}","Enchantment","Whenever you cast a colorless creature spell, manifest the top card of your library.\nWhenever you attack with creatures with total power 6 or greater, you may turn a face-down creature you control face up.","",["Manifest"]],
  ["Darksteel Monolith","{8}","Artifact","Indestructible\nOnce each turn, you may pay {0} rather than pay the mana cost for a colorless spell you cast from your hand.","",["Indestructible"]],
  ["It That Betrays","{12}","Creature — Eldrazi","Annihilator 2\nWhenever an opponent sacrifices a nontoken permanent, put that card onto the battlefield under your control.","11/11",["Annihilator"]],
  ["Oblivion Sower","{6}","Creature — Eldrazi","When you cast this spell, target opponent exiles the top four cards of their library, then you may put any number of land cards that player owns from exile onto the battlefield under your control.","5/8",[]],
  ["Myriad Construct","{4}","Artifact Creature — Construct","Kicker {3}\nIf this creature was kicked, it enters with a +1/+1 counter on it for each nonbasic land your opponents control.\nWhen this creature becomes the target of a spell, sacrifice it and create a number of 1/1 colorless Construct artifact creature tokens equal to its power.","4/4",["Kicker"]],
  ["Mystic Forge","{4}","Artifact","You may look at the top card of your library any time.\nYou may cast artifact spells and colorless spells from the top of your library.\n{T}, Pay 1 life: Exile the top card of your library.","",[]],
  ["Blast Zone","","Land","This land enters with a charge counter on it.\n{T}: Add {C}.\n{X}{X}, {T}: Put X charge counters on this land.\n{3}, {T}, Sacrifice this land: Destroy each nonland permanent with mana value equal to the number of charge counters on this land.","",[]],
  ["Geode Golem","{5}","Artifact Creature — Golem","Trample\nWhenever this creature deals combat damage to a player, you may cast your commander from the command zone without paying its mana cost.","5/3",["Trample"]],
  ["Bane of Bala Ged","{7}","Creature — Eldrazi","Whenever this creature attacks, defending player exiles two permanents they control.","7/5",[]],
  ["Not of This World","{7}","Kindred Instant — Eldrazi","Counter target spell or ability that targets a permanent you control.\nThis spell costs {7} less to cast if it targets a spell or ability that targets a creature you control with power 7 or greater.","",[]],
  ["Arcane Lighthouse","","Land","{T}: Add {C}.\n{1}, {T}: Until end of turn, creatures your opponents control lose hexproof and shroud and can't have hexproof or shroud.","",[]],
  ["Forge of Heroes","","Land","{T}: Add {C}.\n{T}: Choose target commander that entered this turn. Put a +1/+1 counter on it if it's a creature and a loyalty counter on it if it's a planeswalker.","",[]],
  ["Mage-Ring Network","","Land","{T}: Add {C}.\n{1}, {T}: Put a storage counter on this land.\n{T}, Remove any number of storage counters from this land: Add {C} for each storage counter removed this way.","",[]],
  ["Kor, Cause of Vengeance","{R}","Legendary Creature — Klingon Warrior Officer","Whenever you attack, you may sacrifice another creature. If you do, draw a card, then Klingons and Warriors you control get +2/+2 until end of turn.","4/4",[]],
  ["Ambassador K'Ehleyr","{R}","Legendary Creature — Klingon Human Advisor","Vigilance\nParley — At the beginning of combat on your turn, each player reveals the top card of their library, then draws a card. For each nonland card revealed this way, put a +1/+1 counter on Ambassador K'Ehleyr.","2/2",["Vigilance","Parley"]],
  ["Alexander, Ship's Fool","{R}","Legendary Creature — Klingon Human","Vigilance, haste\n{T}: Each player reveals the top card of their library, then draws a card. Alexander deals X damage to a random opponent, where X is the greatest mana value among cards revealed this way.","3/5",["Vigilance","Haste"]],
  ["Merciful Mandate","{R}","Instant","Untap all creatures you control. If it's a combat phase, you may end the combat phase.","",[]],
  ["Right of Vengeance","{R}","Instant","Until end of turn, whenever a creature deals combat damage to you, destroy that creature and create a 2/1 red Klingon Warrior creature token with haste.","",[]],
  ["The Promise of Kahless","{R}","Sorcery","You may sacrifice a Klingon or Warrior. If you do, return all other Klingon and Warrior creature cards from your graveyard to the battlefield.","",[]],
  ["Voq, Torchbearer","{R}","Legendary Creature — Klingon Spy","Menace\nChoH'a' — You may have Voq enter as a copy of a creature card in a graveyard, except he's a Klingon Spy in addition to his other types and has menace.","4/3",["Menace"]],
  ["Grilka, Widowed Warrior","{R}","Legendary Creature — Klingon Warrior","When Grilka enters, gain control of target creature an opponent controls until end of turn. Untap it. Until end of turn, it gains trample, haste, and \"Whenever this creature deals combat damage to a player, create that many tapped Treasure tokens.\"","5/5",["Treasure"]],
  ["Kang, Suspicious Captain","{R}","Legendary Creature — Klingon Warrior Officer","When Kang enters, choose target creature an opponent controls. Kang and that creature are goaded for as long as you control Kang.\nWhenever one or more goaded creatures attack, put a +1/+1 counter on target creature you control.","4/4",["Goad"]],
  ["Qo'noS Quartermaster","{R}","Creature — Klingon Warrior","Menace\nWhenever this creature attacks, add one mana of any color. Until end of turn, you don't lose this mana as steps and phases end.","2/2",["Menace"]],
  ["Rite of Ascension","{R}","Enchantment","Battlefront — Whenever you attack, for each opponent you attacked this turn, create a tapped and attacking 2/1 red Klingon Warrior creature token with haste.","",["Battlefront"]],
  ["Sins of the Father","{R}","Enchantment — Saga","\nI — Each opponent sacrifices a nontoken creature of their choice.\nII — For each opponent, you create a 2/1 red Klingon Warrior creature token with haste.\nIII — Exile target player's graveyard. Each opponent loses life equal to the number of creature cards exiled this way.","",[]],
  ["Concerted Effort","{R}","Enchantment","At the beginning of each upkeep, creatures you control gain flying until end of turn if a creature you control has flying. The same is true for fear, first strike, double strike, landwalk, protection, trample, and vigilance.","",[]],
  ["World at War","{R}","Sorcery","After the second main phase this turn, there's an additional combat phase followed by an additional main phase. At the beginning of that combat, untap all creatures that attacked this turn.\nRebound","",["Rebound"]],
  ["Idolized","{R}","Enchantment — Aura","Enchant creature\nEnchanted creature has \"Whenever this creature attacks alone, it gets +X/+X until end of turn, where X is the number of nonland permanents you control.\"","",["Enchant"]],
  ["Grim Reaper's Sprint","{R}","Enchantment — Aura","Morbid — This spell costs {3} less to cast if a creature died this turn.\nEnchant creature\nWhen this Aura enters, untap each creature you control. If it's your main phase, there is an additional combat phase after this phase.\nEnchanted creature gets +2/+2 and has haste.","",["Enchant","Morbid"]],
  ["Megaton's Fate","{R}","Sorcery","Choose one —\n• Disarm — Destroy target artifact. Create four Treasure tokens.\n• Detonate — Megaton's Fate deals 8 damage to each creature. Each player gets four rad counters.","",["Treasure","Disarm","Detonate"]],
  ["Veronica, Dissident Scribe","{R}","Legendary Creature — Human Artificer Rogue","Menace\nWhenever Veronica attacks, you may discard a card. If you do, draw a card.\nWhenever you discard one or more nonland cards for the first time each turn, create a Junk token.","3/3",["Menace"]],
  ["Mister Gutsy","{2}","Artifact Creature — Robot Soldier","Whenever you cast an Aura or Equipment spell, put a +1/+1 counter on this creature.\nWhen this creature dies, create X Junk tokens, where X is the number of +1/+1 counters on it.","1/1",[]],
  ["Bloodforged Battle-Axe","{1}","Artifact — Equipment","Equipped creature gets +2/+0.\nWhenever equipped creature deals combat damage to a player, create a token that's a copy of this Equipment.\nEquip {2}","",["Equip"]],
  ["Brotherhood Outcast","{R}","Creature — Human Soldier","When this creature enters, choose one —\n• Return target Aura or Equipment card with mana value 3 or less from your graveyard to the battlefield.\n• Put a shield counter on target creature.","3/2",[]],
  ["Acquired Mutation","{R}","Enchantment — Aura","Enchant creature\nEnchanted creature gets +2/+2 and is goaded.\nWhenever enchanted creature attacks, defending player gets two rad counters.","",["Goad","Enchant"]],
  ["Ian the Reckless","{R}","Legendary Creature — Human Warrior","Whenever Ian the Reckless attacks, if it's modified, you may have it deal damage equal to its power to you and any target.","2/1",[]],
  ["Gunner Conscript","{R}","Creature — Human Mercenary","Trample\nThis creature gets +1/+1 for each Aura and Equipment attached to it.\nWhen this creature dies, if it was enchanted, create a Junk token.\nWhen this creature dies, if it was equipped, create a Junk token.","2/2",["Trample"]],
  ["Well Rested","{R}","Enchantment — Aura","Enchant creature\nEnchanted creature has \"Whenever this creature becomes untapped, put two +1/+1 counters on it, then you gain 2 life and draw a card. This ability triggers only once each turn.\"","",["Enchant"]],
  ["Sticky Fingers","{R}","Enchantment — Aura","Enchant creature\nEnchanted creature has menace and \"Whenever this creature deals combat damage to a player, create a Treasure token.\"\nWhen enchanted creature dies, draw a card.","",["Treasure","Enchant"]],
  ["Kaldra Compleat","{7}","Legendary Artifact — Equipment","Living weapon\nIndestructible\nEquipped creature gets +5/+5 and has first strike, trample, indestructible, haste, and \"Whenever this creature deals combat damage to a creature, exile that creature.\"\nEquip {7}","",["Indestructible","Equip","Living weapon"]],
  ["Warping Wail","{1}{C}","Instant","\nChoose one —\n• Exile target creature with power or toughness 1 or less.\n• Counter target sorcery spell.\n• Create a 1/1 colorless Eldrazi Scion creature token. It has \"Sacrifice this token: Add {C}.\"","",[]],
  ["Investigator's Journal","{2}","Artifact — Book Clue","This artifact enters with a number of suspect counters on it equal to the greatest number of creatures a player controls.\n{2}, {T}, Remove a suspect counter from this artifact: Draw a card.\n{2}, Sacrifice this artifact: Draw a card.","",[]],
  ["Metalwork Colossus","{11}","Artifact Creature — Construct","This spell costs {X} less to cast, where X is the total mana value of noncreature artifacts you control.\nSacrifice two artifacts: Return this card from your graveyard to your hand.","10/10",[]],
  ["Shrine of the Forsaken Gods","","Land","{T}: Add {C}.\n{T}: Add {C}{C}. Spend this mana only to cast colorless spells. Activate only if you control seven or more lands.","",[]],
  ["Eldrazi Temple","","Land","{T}: Add {C}.\n{T}: Add {C}{C}. Spend this mana only to cast colorless Eldrazi spells or activate abilities of colorless Eldrazi.","",[]],
  ["Worf, Defiant Commander","{R}","Legendary Creature — Klingon Warrior Officer","When Worf enters, create a 2/1 red Klingon Warrior creature token with haste.\nBattlefront — Whenever you attack, exile the top X cards of your library, where X is the number of opponents you attacked this turn. Until the end of your next turn, you may play those cards.","3/4",["Battlefront"]],
  ["Korok, Liberated Rage","{R}","Legendary Artifact Creature — Klingon Borg","Battlefront — Whenever Korok attacks, creatures you control get +X/+X until end of turn, where X is the number of opponents you attacked this turn.","2/2",["Battlefront"]],
  ["Martok, Hero of the Empire","{R}","Legendary Creature — Klingon Warrior","Battlefront — Whenever you attack, put a +1/+1 counter on each of up to X target creatures you control, where X is the number of opponents you attacked this turn.","2/2",["Battlefront"]],
  ["Kurn, Son of Mogh","{R}","Legendary Creature — Klingon Warrior Officer","Deathtouch\nBattlefront — Whenever Kurn attacks, you draw X cards and lose X life, where X is the number of opponents you attacked this turn.","2/3",["Battlefront","Deathtouch"]],
  ["The Beacon of Kahless","{R}","Legendary Artifact","{T}: Add one mana of any color.\nBattlefront — {T}: Choose a color. Add an amount of mana of that color equal to the number of opponents you attacked this turn.","",["Battlefront"]],
  ["Galvanizing Tenor","{R}","Creature — Klingon Performer","Menace\nBattlefront — Whenever this creature attacks, goad up to X target creatures, where X is the number of opponents you attacked this turn.","4/3",["Goad","Menace","Battlefront"]],
  ["Glory to the Empire!","{R}","Enchantment","When this enchantment enters, create a number of 2/1 red Klingon Warrior creature tokens with haste equal to the number of opponents you have.\nCreatures you control have melee.","",[]],
  ["Gnarling Targ","{R}","Creature — Boar","Trample\nWhenever you attack, Klingons and Warriors you control get +2/+0 and gain trample until end of turn.","4/5",["Trample"]],
  ["Koloth, Tribble Hunter","{R}","Legendary Creature — Klingon Warrior Officer","At the beginning of your end step, each player creates two 1/1 white Tribble creature tokens with \"This token can't block.\"\nAll Tribbles get +1/+0 and are goaded.","3/3",["Goad"]],
  ["Own the Day","{4}{R}","Sorcery","Battlefront — This spell costs {1} less to cast for each opponent you attacked this turn.\nUntap all creatures that attacked this turn. After this main phase, there is an additional combat phase followed by an additional main phase.","",["Battlefront"]],
  ["Curzon Dax, Bound by Blood","{R}","Legendary Creature — Trill Warrior","Whenever another Klingon or Warrior you control dies, Curzon Dax deals 1 damage to each opponent.\nWhen Curzon Dax dies, you may put a creature card with mana value 3 or less from your hand onto the battlefield.","4/3",[]],
  ["K't'inga-Class Battle Cruiser","{3}","Artifact — Spacecraft","Whenever this Spacecraft enters or attacks, one or two target Klingons and/or Warriors you control gain flying until end of turn.\nStation\n4+ | Flying","5/5",["Station"]],
  ["K'Vort-Class Raider","{4}","Artifact — Spacecraft","During your turn, this Spacecraft and creatures you control have hexproof.\nStation\n4+ | Flying, menace, haste","5/3",["Station"]],
  ["Sword of Light and Shadow","{3}","Artifact — Equipment","Equipped creature gets +2/+2 and has protection from white and from black.\nWhenever equipped creature deals combat damage to a player, you gain 3 life and you may return up to one target creature card from your graveyard to your hand.\nEquip {2}","",["Equip"]],
  ["Fast Forward","{4}{R}","Sorcery","This spell costs {1} less to cast for each opponent you attacked this turn.\nGoad all creatures your opponents control.","",["Goad"]],
  ["Mystic Genesis","{R}","Instant","Counter target spell. Create an X/X green Ooze creature token, where X is that spell's mana value.","",[]],
  ["Skyward Spider","{R}","Creature — Spider Human Hero","Ward {2}\nThis creature has flying as long as it's modified.","2/2",["Ward"]],
  ["Sage of the Unknowable","{R}","Creature — Human Wizard","{T}: Add {C}. Spend this mana only to cast a colorless spell or to activate an ability.","0/4",[]],
  ["Recantation","{R}","Enchantment","At the beginning of your upkeep, you may put a verse counter on this enchantment.\n{U}, Sacrifice this enchantment: Return up to X target permanents to their owners' hands, where X is the number of verse counters on this enchantment.","",[]],
  ['Bear', '{R}', 'Creature — Bear', '', '2/2'], ['Bird', '{R}', 'Creature — Bird', 'Flying', '1/4', ['Flying']], ['Ogre', '{R}', 'Creature — Ogre', '', '6/6'],
  ['Zap', '{R}', 'Instant', 'Zap deals 2 damage to any target.'], ['Mountebank', '{R}', 'Creature — Klingon Warrior', '', '3/3'],
  ['Shell', '{3}', 'Creature — Eldrazi', '', '3/3'], ['Titan', '{8}', 'Creature — Eldrazi', '', '8/8'], ['Pinger', '{2}', 'Artifact', '{T}: Pinger deals 1 damage to any target.'],
  ['Mail', '{R}', 'Artifact — Equipment', 'Equipped creature gets +1/+0.\nEquip {4}', '', ['Equip']], ['Gift', '{4}{R}', 'Enchantment — Aura', 'Enchant creature\nEnchanted creature gets +1/+1.'],
  ['Wrecker', '{2}', 'Artifact', '{1}: You gain 1 life.'], ['Rock', '{1}', 'Artifact', '{T}: Add {C}.'], ['Red Rock', '{R}', 'Artifact', '{T}: Add {C}.'],
  ['Wastes', '', 'Basic Land', '{T}: Add {C}.'], ['Cavern', '', 'Land', '{T}: Add {C}.'], ['Karn Kit', '{R}', 'Sorcery', 'Create a 0/0 colorless Construct artifact creature token with "This token gets +1/+1 for each artifact you control."'], ['Monk', '{R}', 'Creature — Human Monk', 'Hexproof', '2/2', ['Hexproof']],
];
const db = dbWith(CARDS);
const T = (...names) => table({ ...Object.fromEntries(names.map((n) => [n, 3])), Bear: 5, Zap: 4, Mountain: 20, Swamp: 6, Wastes: 8 }, db);
const settle = (t, g) => { for (let i = 0; i < 6; i++) { t.resolveAll(g); if (g.choices.length || !g.zones.stack.length) return; } };
function start(names, { lands = 8, n = 2 } = {}) {
  const t = T(...names), x = t.playing(n);
  for (const p of [x.a, x.b]) for (let i = 0; i < lands; i++) t.put(x.g, p.id, 'Mountain');
  const { g } = x, s = () => settle(t, g);
  return { ...t, ...x, s, o: (u) => g.objects.get(u),
    P: (u) => { const c = characteristics(g, g.objects.get(u)); return [c.power, c.toughness]; },
    has: (u, k) => hasKeyword(g, g.objects.get(u), k),
    hand: (p) => g.zones.byPlayer[p.id].hand, yard: (p) => g.zones.byPlayer[p.id].graveyard, lib: (p) => g.zones.byPlayer[p.id].library,
    named: (us) => us.map((u) => g.cardName(g.objects.get(u))).sort(),
    // cast and resolve it; `ans` answers the prompts it brings, in order
    play(p, name, extra = {}, ...ans) { t.cast(g, p.id, name, extra); s(); for (const v of ans) this.answer(v); return g.zones.battlefield.findLast((u) => g.cardName(g.objects.get(u)) === name); },
    answer(v) { const c = g.choices[0]; assert.ok(c, `a prompt for ${JSON.stringify(v)}`); g.act(c.pid, { type: 'choose', id: c.id, values: typeof v === 'function' ? v(c) : [].concat(v) }); s(); },
    swing(p, q, ...us) { if (['main1', 'beginCombat'].includes(g.turn.step)) g.act(p.id, { type: 'nextStep', to: 'attackers' }); else for (let i = 0; i < 4 && g.turn.step !== 'attackers'; i++) g.act(p.id, { type: 'nextStep' }); for (const u of us) g.act(p.id, { type: 'attack', uid: u, target: q.id }); g.act(p.id, { type: 'declareAttackers' }); s(); },
    // attack several players at once: [uid, player]…
    swingAt(p, ...pairs) { g.act(p.id, { type: 'nextStep', to: 'attackers' }); for (const [u, q] of pairs) g.act(p.id, { type: 'attack', uid: u, target: q.id }); g.act(p.id, { type: 'declareAttackers' }); s(); },
    noBlock(q) { g.act(q.id, { type: 'declareBlockers' }); s(); },
    damage() { if (g.turn.step === 'blockers') g.act(g.turn.active, { type: 'nextStep' }); s(); },
    // on to the next player's turn, with small hands (no cleanup discards), taking the least of every prompt
    turn(ans = null) { const n = g.turn.number; for (let i = 0; i < 40 && g.turn.number === n; i++) { for (const p of g.players) this.hand(p).splice(3).forEach((u) => g.act(p.id, { type: 'move', uid: u, to: 'library' })); if (g.choices.length) this.answer(first(g.choices[0].min)); else g.act(g.turn.active, { type: 'endTurn' }); s(); } for (let i = 0; i < 9 && g.choices.length; i++) this.answer(ans || first(g.choices[0].min)); },
    use(p, u, i = 0, extra = {}) { g.act(p.id, { type: 'activate', uid: u, index: i, ...extra }); s(); },
    bury(p, name) { const u = t.toHand(g, p.id, name); g.act(p.id, { type: 'move', uid: u, to: 'graveyard' }); return g.zones.byPlayer[p.id].graveyard.at(-1); },
    abilities: (p, u) => g.stateFor(p.id).mana.abilities[u] || [],
  };
}
const label = (re) => (c) => { const o = c.options.find((x) => re.test(x.label)); assert.ok(o, `${re} among ${c.options.map((x) => x.label)}`); return [o.value]; };
const first = (n) => (c) => c.options.slice(0, n).map((o) => o.value);

// a Saga's chapter n: its controller's next first main phase, one counter short of it
function chapter(x, p, saga, n) {
  const { g } = x, hand = x.hand(p);
  g.objects.get(saga).counters.lore = n - 1;
  g.turn.step = 'draw'; // the lore counter comes as the first main phase begins
  g.act(p.id, { type: 'nextStep' });
  x.s();
  return hand;
}

const rad = (p) => p.counters?.rad || 0;
const quest = (x, u) => x.o(u).counters.quest || 0;

test('every one of these reads as automatic', () => {
  for (const c of CARDS) if (c[3]) assert.equal(scriptStatus(db.named(c[0])), 'full', c[0]);
});

test('no effect here shares a name with one elsewhere (they are one table)', () => {
  const mine = Object.keys(preconEffects());
  for (const f of fs.readdirSync(new URL('../server/game/', import.meta.url)).filter((n) => /^effects.*\.js$/.test(n) && n !== 'effects-precon.js')) {
    const text = fs.readFileSync(new URL(`../server/game/${f}`, import.meta.url), 'utf8');
    for (const k of mine) assert.ok(!new RegExp(`^  ${k}(?:\\(|:| =)`, 'm').test(text), `${k} is also in ${f}`);
  }
});

test('rad counters: mill that many before your main phase, losing 1 life and a counter for each nonland', () => {
  const x = start(["Megaton's Fate", 'Pinger']), { g, a, b } = x;
  const bear = x.put(g, b.id, 'Bear');
  x.play(a, "Megaton's Fate", { mode: 1 });
  assert.ok(!g.objects.has(bear), '8 damage to each creature');
  assert.deepEqual([rad(a), rad(b)], [4, 4]);
  const life = x.life(g, b), before = new Set(x.yard(b));
  x.turn();
  while (g.turn.step !== 'main1' || g.zones.stack.length) { if (g.zones.stack.length || g.priority) x.s(); else g.act(b.id, { type: 'nextStep' }); }
  const milled = x.yard(b).filter((u) => !before.has(u)), nonland = milled.filter((u) => !/Land/.test(g.card(x.o(u).card).type)).length;
  assert.equal(milled.length, 4);
  assert.equal(x.life(g, b), life - nonland);
  assert.equal(rad(b), 4 - nonland);
  assert.equal(rad(a), 4, 'only on its own turn');
});

test("Megaton's Fate can disarm instead, for four Treasures", () => {
  const x = start(["Megaton's Fate", 'Pinger']), { g, a, b } = x, p = x.put(g, b.id, 'Pinger');
  x.play(a, "Megaton's Fate", { mode: 0, targets: [p] });
  assert.ok(!g.objects.has(p));
  assert.equal(x.tokens(g, 'Treasure').length, 4);
  assert.equal(rad(a), 0);
});

test('Acquired Mutation: bigger, goaded, and its attack irradiates the player attacked', () => {
  const x = start(['Acquired Mutation'], { n: 3 }), { g, a, b, c } = x, bear = x.put(g, a.id, 'Bear');
  x.play(a, 'Acquired Mutation', { targets: [bear] });
  assert.deepEqual(x.P(bear), [4, 4]);
  x.swing(a, c, bear);
  assert.deepEqual([rad(a), rad(b), rad(c)], [0, 0, 2]);
});

test('Dogmeat fetches gear and makes Junk; Moira hands out her guide', () => {
  const x = start(['Dogmeat, Ever Loyal', 'Mail', 'Moira Brown, Guide Author', 'Gift']), { g, a, b } = x;
  const gift = x.toHand(g, a.id, 'Gift'), moira = x.toHand(g, a.id, 'Moira Brown, Guide Author');
  x.bury(a, 'Mail');
  x.put(g, a.id, 'Dogmeat, Ever Loyal'); x.s();
  if (g.choices.length) x.answer((c) => [c.options.find((o) => o.label.startsWith('Mail')).value]);
  assert.ok(x.named(x.hand(a)).includes('Mail'), 'the Equipment came back');
  const bear = x.put(g, a.id, 'Bear');
  x.play(a, 'Gift', { uid: gift, targets: [bear] });
  g.act(a.id, { type: 'move', uid: moira, to: 'battlefield', free: true }); x.s();
  const [guide] = x.tokens(g, 'Wasteland Survival Guide');
  x.use(a, guide.uid, 0, { targets: [bear] });
  assert.equal(guide.attachedTo, bear, 'equip {1}');
  x.swing(a, b, bear);
  while (g.choices.length) x.answer(bear);
  assert.equal(quest(x, bear), 1);
  assert.deepEqual(x.P(bear), [4, 4], '2/2, +1/+1 from Gift, +1/+1 for one quest counter');
  assert.equal(x.tokens(g, 'Junk').length, 1);
});

test("Preston Garvey settles your lands, and untaps what's enchanted", () => {
  const x = start(['Preston Garvey, Minuteman', 'Gift']), { g, a, b } = x, p = x.put(g, a.id, 'Preston Garvey, Minuteman');
  const land = g.zones.battlefield.find((u) => x.o(u).controller === a.id && x.named([u])[0] === 'Mountain');
  g.act(a.id, { type: 'nextStep', to: 'beginCombat' }); x.s();
  if (g.choices.length) x.answer(land);
  const [s] = x.tokens(g, 'Settlement');
  assert.equal(s.attachedTo, land);
  assert.ok(JSON.stringify(g.stateFor(a.id).mana.sources).includes('W'), 'the land makes any color');
  x.o(land).tapped = true;
  x.swing(a, b, p);
  assert.ok(!x.o(land).tapped, 'the Settlement\'s land untapped');
});

test('Pre-War Formalwear returns a small creature and dresses it', () => {
  const x = start(['Pre-War Formalwear', 'Titan']), { g, a } = x;
  const bear = x.bury(a, 'Bear'); x.bury(a, 'Titan');
  const suit = x.play(a, 'Pre-War Formalwear');
  if (g.choices.length) x.answer((c) => { assert.deepEqual(c.options.map((o) => o.value), [bear], 'mana value 3 or less'); return [bear]; });
  const back = x.onField(g, 'Bear')[0];
  assert.equal(x.o(suit).attachedTo, back);
  assert.deepEqual(x.P(back), [4, 4]);
  assert.ok(x.has(back, 'vigilance'));
});

test('Vault 101 and Vault 21, chapter by chapter', () => {
  const x = start(['Vault 101: Birthday Party', 'Vault 21: House Gambit', 'Mail', 'Zap', 'Ogre']), { g, a } = x;
  x.play(a, 'Vault 101: Birthday Party');
  assert.equal(x.tokens(g, 'Food').length, 1);
  const [soldier] = x.tokens(g, 'Human Soldier');
  const mail = x.bury(a, 'Mail'), saga = x.onField(g, 'Vault 101: Birthday Party')[0];
  chapter(x, a, saga, 2);
  x.answer(mail);
  x.answer(soldier.uid);
  assert.equal(x.o(x.onField(g, 'Mail')[0]).attachedTo, soldier.uid);
});

test('Vault 21 pays a Treasure for each card that shares its mana value', () => {
  const x = start(['Vault 21: House Gambit', 'Zap', 'Shell']), { g, a } = x;
  const v = x.play(a, 'Vault 21: House Gambit', {});
  while (g.choices.length) x.answer(first(1));
  const hand = [x.toHand(g, a.id, 'Zap'), x.toHand(g, a.id, 'Bear'), x.toHand(g, a.id, 'Shell')];
  chapter(x, a, v, 3);
  x.answer(hand);
  assert.equal(x.tokens(g, 'Treasure').length, 2, 'Zap and Bear share 1; Shell is alone');
});

test('Duchess: quest counters for hits, spent from any permanent for Junk', () => {
  const x = start(['Duchess, Wayward Tavernkeep']), { g, a, b } = x, d = x.put(g, a.id, 'Duchess, Wayward Tavernkeep'), bear = x.put(g, a.id, 'Bear');
  x.swing(a, b, bear); x.noBlock(b); x.damage();
  assert.equal(quest(x, bear), 1);
  x.use(a, d, 0, { sacrifice: [bear] });
  assert.ok(g.objects.has(bear), 'only its counter went');
  assert.equal(quest(x, bear), 0);
  assert.equal(x.tokens(g, 'Junk').length, 1);
  assert.throws(() => x.use(a, d, 0, { sacrifice: [bear] }));
});

test('Animal Friend counts the other Auras and Equipment; Strong Back cheapens them', () => {
  const x = start(['Animal Friend', 'Strong Back', 'Mail', 'Gift'], { lands: 6 }), { g, a, b } = x, bear = x.put(g, a.id, 'Bear'), other = x.put(g, a.id, 'Bear');
  x.play(a, 'Animal Friend', { targets: [bear] });
  x.play(a, 'Strong Back', { targets: [bear] });
  assert.deepEqual(x.P(bear), [6, 6], '+2/+2 for each of two Auras');
  const mail = x.put(g, a.id, 'Mail');
  assert.throws(() => { for (const u of g.zones.battlefield) if (x.named([u])[0] === 'Mountain') x.o(u).tapped = true; for (const u of g.zones.battlefield.filter((v) => x.o(v).controller === a.id && x.named([v])[0] === 'Mountain').slice(0, 1)) x.o(u).tapped = false; x.use(a, mail, 0, { targets: [other] }); }, 'equip {4} to the other bear with one land');
  x.use(a, mail, 0, { targets: [bear] });
  assert.equal(x.o(mail).attachedTo, bear, 'equip {4} costs {1} there');
  for (const u of g.zones.battlefield) x.o(u).tapped = false;
  const lands = g.zones.battlefield.filter((v) => x.o(v).controller === a.id && x.named([v])[0] === 'Mountain');
  for (const u of lands.slice(2)) x.o(u).tapped = true;
  x.play(a, 'Gift', { targets: [bear] });
  assert.equal(x.onField(g, 'Gift').length, 1, 'a five-mana Aura for two');
  x.swing(a, b, bear);
  const [sq] = x.tokens(g, 'Squirrel');
  assert.equal(sq.counters['+1/+1'], 3, 'Strong Back, Mail and Gift');
});

test('Cait: both draw and discard, and she grows if yours was the biggest', () => {
  const x = start(['Cait, Cage Brawler', 'Titan']), { g, a, b } = x, cait = x.put(g, a.id, 'Cait, Cage Brawler');
  assert.ok(x.has(cait, 'indestructible'));
  const titan = x.toHand(g, a.id, 'Titan'), zap = x.toHand(g, b.id, 'Zap'), had = [x.hand(a).length, x.hand(b).length];
  x.swing(a, b, cait);
  x.answer(titan); x.answer(zap);
  assert.deepEqual([x.hand(a).length, x.hand(b).length], had, 'one in, one out');
  assert.deepEqual(x.P(cait), [3, 3]);
});

test('Cass passes the fallen creature\'s Auras and Equipment on', () => {
  const x = start(['Cass, Hand of Vengeance', 'Mail', 'Gift']), { g, a } = x;
  x.put(g, a.id, 'Cass, Hand of Vengeance');
  const bear = x.put(g, a.id, 'Bear'), heir = x.put(g, a.id, 'Bear'), mail = x.put(g, a.id, 'Mail');
  x.use(a, mail, 0, { targets: [bear] });
  for (const u of g.zones.battlefield) x.o(u).tapped = false;
  x.play(a, 'Gift', { targets: [bear] });
  for (const u of g.zones.battlefield) x.o(u).tapped = false;
  x.play(a, 'Zap', { targets: [bear] });
  if (g.objects.has(bear)) { for (const u of g.zones.battlefield) x.o(u).tapped = false; x.play(a, 'Zap', { targets: [bear] }); }
  assert.ok(!g.objects.has(bear));
  x.answer(heir);
  x.answer((c) => c.options.map((o) => o.value));
  x.answer((c) => c.options.map((o) => o.value));
  assert.equal(x.o(mail).attachedTo, heir);
  assert.equal(x.o(x.onField(g, 'Gift')[0]).attachedTo, heir);
});

test('Inventory Management moves gear about at instant speed', () => {
  const x = start(['Inventory Management', 'Mail', 'Gift']), { g, a } = x, one = x.put(g, a.id, 'Bear'), two = x.put(g, a.id, 'Bear'), mail = x.put(g, a.id, 'Mail');
  x.play(a, 'Gift', { targets: [one] });
  x.play(a, 'Inventory Management');
  x.answer(two); x.answer(two);
  assert.equal(x.o(mail).attachedTo, two);
  assert.equal(x.o(x.onField(g, 'Gift')[0]).attachedTo, two);
});

test('Three Dog broadcasts an Aura to every other attacker', () => {
  const x = start(['Three Dog, Galaxy News DJ', 'Gift'], { lands: 9 }), { g, a, b } = x, dog = x.put(g, a.id, 'Three Dog, Galaxy News DJ'), bears = [x.put(g, a.id, 'Bear'), x.put(g, a.id, 'Bear')];
  x.play(a, 'Gift', { targets: [dog] });
  x.swing(a, b, dog, ...bears);
  x.answer(x.onField(g, 'Gift')[0]);
  assert.deepEqual(bears.map((u) => x.P(u)), [[3, 3], [3, 3]]);
  assert.deepEqual(x.P(dog), [1, 5], 'its own Aura was sacrificed');
});

test('Single Combat: one each, and no creature spells until the end of your next turn', () => {
  const x = start(['Single Combat', 'Ogre']), { g, a, b } = x;
  const mine = [x.put(g, a.id, 'Bear'), x.put(g, a.id, 'Ogre')], theirs = [x.put(g, b.id, 'Bear')];
  x.play(a, 'Single Combat');
  x.answer(mine[1]);
  assert.ok(!g.objects.has(mine[0]) && g.objects.has(mine[1]) && g.objects.has(theirs[0]));
  const cast = (p) => { const u = x.toHand(g, p.id, 'Bear'); return !!castableFor(g, p.id)[u]?.some((f) => f.ok && f.now); };
  assert.ok(!cast(a));
  x.turn(); while (g.turn.step !== 'main1') g.act(b.id, { type: 'nextStep' });
  assert.ok(!cast(b), 'their turn too');
  x.turn(); while (g.turn.step !== 'main1') g.act(a.id, { type: 'nextStep' });
  assert.ok(!cast(a), 'and your next');
  x.turn(); while (g.turn.step !== 'main1') g.act(b.id, { type: 'nextStep' });
  assert.ok(cast(b), 'then it is over');
});

test('Promise of Loyalty: one creature each is kept, and can’t attack its caster while it has its vow counter', () => {
  const x = start(['Promise of Loyalty', 'Ogre'], { n: 3 }), { g, a, b, c } = x;
  const mine = x.put(g, a.id, 'Bear'), theirs = [x.put(g, b.id, 'Bear'), x.put(g, b.id, 'Ogre')];
  x.play(a, 'Promise of Loyalty');
  assert.equal(g.choices[0].pid, b.id, 'only the player with a choice is asked');
  x.answer(theirs[1]);
  assert.ok(g.objects.has(mine) && !g.objects.has(theirs[0]));
  assert.equal(x.o(mine).counters.vow, 1);
  const ogre = x.o(theirs[1]);
  assert.equal(ogre.counters.vow, 1);
  ogre.summoningSick = false;
  assert.match(cantAttack(g, ogre, a.id), /vow counter/);
  assert.equal(cantAttack(g, ogre, c.id), null, 'anyone else');
  assert.equal(cantAttack(g, ogre), null);
  x.turn(); g.act(b.id, { type: 'nextStep', to: 'attackers' });
  assert.deepEqual(g.stateFor(b.id).objects[theirs[1]].live.attackOnly, [c.id], 'the table and the bot know');
  assert.throws(() => { g.act(b.id, { type: 'attack', uid: theirs[1], target: a.id }); g.act(b.id, { type: 'declareAttackers' }); }, /can't attack/);
  ogre.goadedBy = [c.id]; // goaded by the only player it may attack: that's who it attacks
  assert.deepEqual(goadedTargets(g, ogre), [c.id]);
  g.act(b.id, { type: 'attack', uid: theirs[1], target: c.id });
  assert.equal(goadProblem(g, b.id), null, 'no attack is asked for that it can’t make');
  delete ogre.counters.vow;
  assert.equal(cantAttack(g, ogre, a.id), null, 'the counter is gone, and the vow with it');
});

test('the Bobbleheads count themselves', () => {
  const x = start(['Agility Bobblehead', 'Perception Bobblehead']), { g, a, b } = x;
  const ag = x.put(g, a.id, 'Agility Bobblehead'), pe = x.put(g, a.id, 'Perception Bobblehead'), bears = [x.put(g, a.id, 'Bear'), x.put(g, a.id, 'Bear'), x.put(g, a.id, 'Bear')], wall = x.put(g, b.id, 'Bear');
  x.toHand(g, a.id, 'Zap'); const zap = x.hand(a).at(-1);
  g.act(a.id, { type: 'move', uid: zap, to: 'library' });
  const lib = x.lib(a), z = lib.find((u) => x.named([u])[0] === 'Zap'); lib.splice(lib.indexOf(z), 1); lib.unshift(z);
  x.use(a, pe, 0);
  x.answer((c) => { assert.ok(c.options.length <= 2, 'two Bobbleheads: two cards'); return [z]; });
  if (g.choices.length) x.answer((c) => [c.options[0].value]);
  for (let i = 0; i < 3 && g.choices.length; i++) x.answer((c) => [c.options.find((o) => o.value === b.id)?.value ?? c.options[0].value]);
  assert.ok(!x.lib(a).includes(z), 'Zap was cast');
  assert.throws(() => x.use(a, ag, 0, { targets: bears }), 'three targets are too many');
  x.use(a, ag, 0, { targets: bears.slice(0, 2) });
  assert.ok(x.has(bears[0], 'haste') && !x.has(bears[2], 'haste'));
  x.swing(a, b, bears[0]);
  assert.throws(() => { g.act(b.id, { type: 'block', uid: wall, attacker: bears[0] }); g.act(b.id, { type: 'declareBlockers' }); });
});

test('Brass Knuckles come in pairs and strike twice', () => {
  const x = start(['Brass Knuckles']), { g, a } = x, bear = x.put(g, a.id, 'Bear');
  x.play(a, 'Brass Knuckles');
  const both = g.zones.battlefield.filter((u) => g.cardName(x.o(u)) ?.startsWith('Brass Knuckles'));
  assert.equal(both.length, 2);
  x.use(a, both[0], 0, { targets: [bear] });
  assert.ok(!x.has(bear, 'double strike'));
  x.use(a, both[1], 0, { targets: [bear] });
  assert.ok(x.has(bear, 'double strike'));
});

test('dies-triggers that look back: Mister Gutsy, Gunner Conscript, Bighorner Rancher', () => {
  const x = start(['Mister Gutsy', 'Gunner Conscript', 'Mail', 'Bighorner Rancher', 'Gift', 'Ogre']), { g, a } = x;
  const gutsy = x.put(g, a.id, 'Mister Gutsy'), gun = x.put(g, a.id, 'Gunner Conscript'), mail = x.put(g, a.id, 'Mail');
  x.play(a, 'Gift', { targets: [gun] });
  assert.equal(x.o(gutsy).counters['+1/+1'], 1);
  for (const u of g.zones.battlefield) x.o(u).tapped = false;
  x.use(a, mail, 0, { targets: [gun] });
  assert.deepEqual(x.P(gun), [6, 5], '+1/+1 for each of two, and what they give');
  g.act(a.id, { type: 'counter', uid: gutsy, kind: '+1/+1', delta: 1 });
  g.act(a.id, { type: 'move', uid: gutsy, to: 'graveyard' }); x.s();
  assert.equal(x.tokens(g, 'Junk').length, 2);
  g.act(a.id, { type: 'move', uid: gun, to: 'graveyard' }); x.s();
  assert.equal(x.tokens(g, 'Junk').length, 4, 'enchanted and equipped: one each');
  const r = x.put(g, a.id, 'Bighorner Rancher'); x.put(g, a.id, 'Ogre'); const life = x.life(g, a);
  x.use(a, r, 0);
  assert.equal(x.life(g, a), life + 6);
});

test('Well Rested triggers once a turn; Idolized wants to attack alone; Ian hits himself too', () => {
  const x = start(['Well Rested', 'Idolized', 'Ian the Reckless', 'Merciful Mandate']), { g, a, b } = x, bear = x.put(g, a.id, 'Bear'), ian = x.put(g, a.id, 'Ian the Reckless');
  x.play(a, 'Well Rested', { targets: [bear] });
  for (let i = 0; i < 2; i++) { x.o(bear).tapped = true; x.play(a, 'Merciful Mandate'); }
  assert.deepEqual(x.P(bear), [4, 4], 'only the first untapping counts');
  x.play(a, 'Idolized', { targets: [ian] });
  const life = [x.life(g, a), x.life(g, b)];
  x.swing(a, b, ian);
  while (g.choices.length) x.answer((c) => [(c.options.find((o) => o.value === b.id) || c.options.find((o) => o.value === 'yes') || c.options[0]).value]);
  const nonland = g.zones.battlefield.filter((u) => x.o(u).controller === a.id && x.named([u])[0] !== 'Mountain').length;
  assert.deepEqual(x.P(ian), [2 + nonland, 1 + nonland]);
  const d = [life[0] - x.life(g, a), life[1] - x.life(g, b)];
  assert.ok(d[0] >= 2 && d[0] === d[1], `the same to each: ${d}`);
});

test('Kaldra Compleat: a 5/5 Germ whose victims are exiled', () => {
  const x = start(['Kaldra Compleat', 'Ogre']), { g, a, b } = x;
  const k = x.put(g, a.id, 'Kaldra Compleat'); x.s();
  const germ = x.o(k).attachedTo, ogre = x.put(g, b.id, 'Ogre');
  assert.deepEqual(x.P(germ), [5, 5]);
  for (const w of ['first strike', 'trample', 'indestructible', 'haste']) assert.ok(x.has(germ, w), w);
  x.swing(a, b, germ);
  g.act(b.id, { type: 'block', uid: ogre, attacker: germ }); x.noBlock(b); x.damage(); x.s();
  assert.ok(x.named(g.zones.exile).includes('Ogre'));
});

test('Sticky Fingers, Brotherhood Outcast, Super Mutant Scavenger, Bloodforged Battle-Axe', () => {
  const x = start(['Sticky Fingers', 'Brotherhood Outcast', 'Super Mutant Scavenger', 'Bloodforged Battle-Axe', 'Mail']), { g, a, b } = x, bear = x.put(g, a.id, 'Bear');
  x.play(a, 'Sticky Fingers', { targets: [bear] });
  assert.ok(x.has(bear, 'menace'));
  const axe = x.put(g, a.id, 'Bloodforged Battle-Axe');
  x.use(a, axe, 0, { targets: [bear] });
  const mail = x.bury(a, 'Mail');
  const had = x.hand(a).length;
  x.put(g, a.id, 'Super Mutant Scavenger'); x.s();
  if (g.choices.length) x.answer(mail);
  assert.ok(x.named(x.hand(a)).includes('Mail'));
  assert.ok(x.hand(a).length >= had);
  g.act(a.id, { type: 'move', uid: x.hand(a).find((u) => x.named([u])[0] === 'Mail'), to: 'graveyard' });
  x.put(g, a.id, 'Brotherhood Outcast'); x.s();
  for (let i = 0; i < 3 && g.choices.length; i++) x.answer((c) => [c.options[0].value]);
  assert.equal(x.onField(g, 'Mail').length, 1);
  x.swing(a, b, bear); x.noBlock(b); x.damage();
  assert.equal(x.tokens(g, 'Treasure').length, 1);
  assert.equal(x.tokens(g, 'Bloodforged Battle-Axe').length, 1);
});

test('Veronica: Junk for the first nonland discard each turn', () => {
  const x = start(['Veronica, Dissident Scribe']), { g, a, b } = x, v = x.put(g, a.id, 'Veronica, Dissident Scribe');
  const zap = x.toHand(g, a.id, 'Zap'), had = x.hand(a).length;
  x.swing(a, b, v);
  while (g.choices.length) x.answer((c) => [(c.options.find((o) => o.value === zap) || c.options.find((o) => o.value === 'yes') || c.options[0]).value]);
  assert.equal(x.hand(a).length, had);
  assert.equal(x.tokens(g, 'Junk').length, 1);
});

// ---------- Eldrazi Unbound ----------
test('Zhulodok: a big colorless spell from hand cascades twice', () => {
  const x = start(['Zhulodok, Void Gorger', 'Titan', 'Shell'], { lands: 9 }), { g, a } = x;
  x.put(g, a.id, 'Zhulodok, Void Gorger');
  g.act(a.id, { type: 'cast', uid: x.toHand(g, a.id, 'Titan') });
  let n = 0;
  while (g.choices[0]?.kind === 'cascade') { n++; x.answer('no'); }
  x.s();
  assert.equal(n, 2);
  assert.equal(x.onField(g, 'Titan').length, 1);
});

test('Kozilek refills your hand, and discards to counter', () => {
  const x = start(['Kozilek, the Great Distortion', 'Shell'], { lands: 4 }), { g, a, b } = x;
  for (let i = 0; i < 8; i++) x.put(g, a.id, 'Wastes');
  const koz = x.toHand(g, a.id, 'Kozilek, the Great Distortion');
  for (const u of x.hand(a).filter((v) => v !== koz).slice(3)) g.act(a.id, { type: 'move', uid: u, to: 'library' });
  g.act(a.id, { type: 'cast', uid: koz }); x.s();
  assert.equal(x.hand(a).length, 7);
  const k = x.onField(g, 'Kozilek, the Great Distortion')[0], shell = x.toHand(g, a.id, 'Shell'), zap = x.toHand(g, a.id, 'Zap');
  g.act(b.id, { type: 'cast', uid: x.toHand(g, b.id, 'Zap'), targets: [a.id] });
  const spell = g.zones.stack.at(-1), life = x.life(g, a);
  assert.throws(() => g.act(a.id, { type: 'activate', uid: k, index: 0, targets: [spell], discard: shell }), 'a card with another mana value');
  g.act(a.id, { type: 'activate', uid: k, index: 0, targets: [spell], discard: zap }); x.s();
  assert.equal(x.life(g, a), life);
  assert.ok(x.named(x.yard(b)).includes('Zap'));
});

test('Abstruse Archaic copies a colorless source\'s ability', () => {
  const x = start(['Abstruse Archaic', 'Pinger']), { g, a, b } = x, arch = x.put(g, a.id, 'Abstruse Archaic'), p = x.put(g, a.id, 'Pinger'), life = x.life(g, b);
  g.act(a.id, { type: 'activate', uid: p, index: 0, targets: [b.id] });
  const ab = g.zones.stack.at(-1);
  g.act(a.id, { type: 'activate', uid: arch, index: 0, targets: [ab] }); x.s();
  if (g.choices.length) x.answer(b.id);
  x.s();
  assert.equal(x.life(g, b), life - 2);
});

test('revealing a colorless creature: Titan\'s Presence and Calamity of the Titans', () => {
  const x = start(["Titan's Presence", 'Calamity of the Titans', 'Shell', 'Titan', 'Ogre'], { lands: 4 }), { g, a, b } = x;
  for (let i = 0; i < 6; i++) x.put(g, a.id, 'Wastes');
  const ogre = x.put(g, b.id, 'Ogre'), bear = x.put(g, b.id, 'Bear'), pres = x.toHand(g, a.id, "Titan's Presence");
  for (const u of [...x.hand(a)]) if (['Shell', 'Titan', 'Calamity of the Titans'].includes(x.named([u])[0])) g.act(a.id, { type: 'move', uid: u, to: 'library' });
  assert.ok(!g.stateFor(a.id).mana.castable[pres]?.some((f) => f.ok && f.now), 'nothing to reveal');
  const shell = x.toHand(g, a.id, 'Shell');
  x.play(a, "Titan's Presence", { uid: pres, targets: [ogre], reveal: shell });
  assert.ok(g.objects.has(ogre), '6 power is more than 3');
  assert.ok(x.hand(a).includes(shell), 'only shown');
  for (const u of g.zones.battlefield) x.o(u).tapped = false;
  const mine = x.put(g, a.id, 'Titan'), cal = x.toHand(g, a.id, 'Calamity of the Titans');
  x.play(a, 'Calamity of the Titans', { uid: cal, reveal: shell });
  assert.ok(!g.objects.has(ogre) && !g.objects.has(bear) && g.objects.has(mine), 'below mana value 3');
});

test('Desecrate Reality: one even permanent for each opponent, and adamant brings an odd one back', () => {
  const x = start(['Desecrate Reality', 'Shell', 'Pinger', 'Titan'], { n: 3, lands: 3 }), { g, a, b, c } = x;
  for (let i = 0; i < 4; i++) x.put(g, a.id, 'Wastes');
  const pb = x.put(g, b.id, 'Pinger'), pb2 = x.put(g, b.id, 'Titan'), pc = x.put(g, c.id, 'Pinger'), odd = x.put(g, c.id, 'Shell');
  for (const u of [...x.yard(a)]) g.act(a.id, { type: 'move', uid: u, to: 'library' });
  x.bury(a, 'Shell');
  const uid = x.toHand(g, a.id, 'Desecrate Reality');
  assert.throws(() => x.play(a, 'Desecrate Reality', { uid, targets: [pb, pb2] }), 'two of one player\'s');
  assert.throws(() => x.play(a, 'Desecrate Reality', { uid, targets: [odd] }), 'an odd one');
  x.play(a, 'Desecrate Reality', { uid, targets: [pb, pc] });
  assert.ok(!g.objects.has(pb) && !g.objects.has(pc) && g.objects.has(pb2));
  assert.ok(x.onField(g, 'Shell').some((u) => x.o(u).controller === a.id));
});

test('cast triggers: Flayer of Loyalties, Oblivion Sower, Rise of the Eldrazi', () => {
  const x = start(['Flayer of Loyalties', 'Oblivion Sower', 'Rise of the Eldrazi'], { lands: 9 }), { g, a, b } = x;
  for (let i = 0; i < 4; i++) x.put(g, a.id, 'Wastes');
  const bear = x.put(g, b.id, 'Bear'); x.o(bear).tapped = true;
  g.act(a.id, { type: 'cast', uid: x.toHand(g, a.id, 'Flayer of Loyalties') }); if (g.choices.length) x.answer(bear); x.s();
  assert.equal(x.o(bear).controller, a.id);
  assert.deepEqual([x.P(bear), x.o(bear).tapped], [[10, 10], false]);
  assert.ok(x.has(bear, 'haste') && x.has(bear, 'trample'));
  assert.ok([...characteristics(g, x.o(bear)).keywords].some((k) => /^annihilator/.test(k)), 'annihilator 2');
  x.swing(a, b, bear);
  for (let i = 0; i < 3 && g.choices.length; i++) x.answer((c) => c.options.slice(0, c.min || 1).map((o) => o.value));
  assert.equal(x.yard(b).length, 2, 'annihilator took two');
  x.noBlock(b); x.damage(); while (g.turn.step !== 'main2') g.act(a.id, { type: 'nextStep' });
  for (const u of g.zones.battlefield) x.o(u).tapped = false;
  const lib = x.lib(b), top = lib.filter((u) => /Land/.test(g.card(x.o(u).card).type)).slice(0, 4); for (const u of top) lib.splice(lib.indexOf(u), 1); lib.unshift(...top);
  const mine = g.zones.battlefield.filter((u) => x.o(u).controller === a.id).length;
  g.act(a.id, { type: 'cast', uid: x.toHand(g, a.id, 'Oblivion Sower') }); x.s(); if (g.choices[0]?.options[0].value === b.id) x.answer(b.id);
  x.answer((c) => { assert.equal(c.options.length, 4); return c.options.slice(0, 3).map((o) => o.value); });
  assert.equal(g.zones.battlefield.filter((u) => x.o(u).controller === a.id).length, mine + 3 + 1);
  for (const u of g.zones.battlefield) x.o(u).tapped = false;
  const land = g.zones.battlefield.find((u) => x.o(u).controller === b.id), had = x.hand(a).length;
  x.play(a, 'Rise of the Eldrazi', { targets: [land, a.id] });
  assert.ok(!g.objects.has(land));
  assert.equal(x.hand(a).length, had + 4);
  assert.ok(x.named(g.zones.exile).includes('Rise of the Eldrazi'));
  x.turn();
  assert.equal(g.turn.active, a.id, 'the extra turn');
});

test('Skittering Cicada: colorless at instant speed, and it grows with each', () => {
  const x = start(['Skittering Cicada', 'Shell']), { g, a, b } = x, cic = x.put(g, a.id, 'Skittering Cicada');
  x.turn(); while (g.turn.step !== 'main1') g.act(b.id, { type: 'nextStep' });
  const shell = x.toHand(g, a.id, 'Shell'), bear = x.toHand(g, a.id, 'Bear'), can = castableFor(g, a.id);
  assert.ok(can[shell]?.some((f) => f.ok && f.now), 'a colorless creature now');
  assert.ok(!can[bear]?.some((f) => f.ok && f.now), 'not a red one');
  g.act(a.id, { type: 'cast', uid: shell }); x.s();
  assert.deepEqual(x.P(cic), [5, 5]);
  assert.ok(x.has(cic, 'trample'));
});

test("Ugin's Mastery and Omarthis manifest", () => {
  const x = start(["Ugin's Mastery", 'Shell', 'Omarthis, Ghostfire Initiate', 'Ogre'], { lands: 12 }), { g, a, b } = x;
  x.put(g, a.id, "Ugin's Mastery");
  const og1 = x.toHand(g, a.id, 'Ogre'); g.act(a.id, { type: 'move', uid: og1, to: 'library' }); // on top
  assert.equal(x.named([x.lib(a)[0]])[0], 'Ogre');
  x.play(a, 'Shell');
  const down = () => g.zones.battlefield.filter((u) => x.o(u).faceDown);
  assert.equal(down().length, 1);
  const o = x.play(a, 'Omarthis, Ghostfire Initiate', { x: 2 });
  assert.equal(x.o(o).counters['+1/+1'], 2);
  assert.equal(down().length, 2, 'Omarthis is colorless too');
  const sh = x.onField(g, 'Shell').find((u) => !x.o(u).faceDown);
  assert.ok(sh);
  g.act(a.id, { type: 'move', uid: o, to: 'graveyard' }); x.s();
  assert.equal(down().length, 4);
  const og = x.put(g, a.id, 'Ogre');
  x.swing(a, b, og);
  const pick = down()[0];
  x.answer(pick);
  assert.ok(!x.o(pick).faceDown);
  assert.deepEqual(x.P(pick), [6, 6]);
});

test('Darksteel Monolith: one free colorless spell each turn', () => {
  const x = start(['Darksteel Monolith', 'Titan'], { lands: 0 }), { g, a } = x;
  x.put(g, a.id, 'Darksteel Monolith');
  const one = x.toHand(g, a.id, 'Titan'), bear = x.toHand(g, a.id, 'Bear');
  const forms = castableFor(g, a.id);
  assert.ok(!forms[bear]?.some((f) => f.ok && f.now));
  assert.ok(forms[one].some((v) => v.ok), 'free');
  x.play(a, 'Titan', { uid: one, alt: 'free' });
  assert.equal(x.onField(g, 'Titan').length, 1);
  const two = x.toHand(g, a.id, 'Titan');
  assert.ok(!castableFor(g, a.id)[two]?.some((v) => v.ok), 'only one each turn');
});

test('It That Betrays takes what opponents sacrifice; Bane of Bala Ged exiles', () => {
  const x = start(['It That Betrays', 'Bane of Bala Ged', 'Ogre'], { lands: 1 }), { g, a, b } = x, it = x.put(g, a.id, 'It That Betrays'), ogre = x.put(g, b.id, 'Ogre');
  const bear = x.put(g, b.id, 'Bear');
  x.swing(a, b, it);
  x.answer([ogre, bear]);
  x.s();
  assert.equal(x.o(x.onField(g, 'Ogre')[0]).controller, a.id);
  assert.equal(x.o(x.onField(g, 'Bear')[0]).controller, a.id);
  const y = start(['Bane of Bala Ged'], { lands: 1 }), bane = y.put(y.g, y.a.id, 'Bane of Bala Ged'), bs = [y.put(y.g, y.b.id, 'Bear'), y.put(y.g, y.b.id, 'Bear')];
  y.swing(y.a, y.b, bane);
  assert.equal(y.g.choices[0].pid, y.b.id);
  y.answer(bs);
  assert.equal(y.named(y.g.zones.exile).filter((n) => n === 'Bear').length, 2);
});

test('Myriad Construct: kicked, it counts nonbasics; targeted, it falls apart', () => {
  const x = start(['Myriad Construct', 'Cavern']), { g, a, b } = x;
  x.put(g, b.id, 'Cavern'); x.put(g, b.id, 'Cavern');
  const m = x.play(a, 'Myriad Construct', { kicked: true });
  assert.deepEqual(x.P(m), [6, 6]);
  g.act(b.id, { type: 'cast', uid: x.toHand(g, b.id, 'Zap'), targets: [m] }); x.s();
  assert.ok(!g.objects.has(m));
  assert.equal(x.tokens(g, 'Construct').length, 6);
});

test('Mystic Forge: artifacts and colorless spells from the top', () => {
  const x = start(['Mystic Forge', 'Shell', 'Pinger']), { g, a } = x, forge = x.put(g, a.id, 'Mystic Forge'), lib = x.lib(a);
  const top = (n) => { const u = lib.find((v) => x.named([v])[0] === n); lib.splice(lib.indexOf(u), 1); lib.unshift(u); return u; };
  const ok = (u) => !!castableFor(g, a.id)[u]?.some((f) => f.ok && f.now);
  assert.ok(!ok(top('Bear')));
  assert.ok(ok(top('Pinger')));
  const sh = top('Shell');
  assert.ok(ok(sh));
  x.play(a, 'Shell', { uid: sh });
  assert.equal(x.onField(g, 'Shell').length, 1);
  const life = x.life(g, a), n = lib.length;
  x.use(a, forge, 0);
  assert.deepEqual([x.life(g, a), lib.length], [life - 1, n - 1]);
});

test('Blast Zone charges up and destroys that mana value', () => {
  const x = start(['Blast Zone', 'Shell', 'Pinger']), { g, a, b } = x, z = x.put(g, a.id, 'Blast Zone');
  assert.equal(x.o(z).counters.charge, 1);
  x.use(a, z, 0, { x: 2 });
  assert.equal(x.o(z).counters.charge, 3);
  x.o(z).tapped = false;
  const sh = x.put(g, b.id, 'Shell'), p = x.put(g, b.id, 'Pinger'), bear = x.put(g, a.id, 'Bear');
  x.use(a, z, 1);
  assert.ok(!g.objects.has(z) && !g.objects.has(sh) && g.objects.has(p) && g.objects.has(bear));
});

test('Geode Golem casts your commander, whose tax still applies; Forge of Heroes helps it', () => {
  const x = start(['Geode Golem', 'Titan', 'Forge of Heroes'], { lands: 2 }), { g, a, b } = x, golem = x.put(g, a.id, 'Geode Golem'), forge = x.put(g, a.id, 'Forge of Heroes');
  const t = x.toHand(g, a.id, 'Titan'); x.o(t).isCommander = true;
  g.act(a.id, { type: 'move', uid: t, to: 'command' });
  const cmd = g.zones.byPlayer[a.id].command.at(-1);
  assert.ok(x.o(cmd).isCommander);
  x.swing(a, b, golem); x.noBlock(b); x.damage();
  x.answer(cmd);
  for (let i = 0; i < 3 && g.choices.length; i++) x.answer((c) => [c.options[0].value]);
  const titan = x.onField(g, 'Titan')[0];
  assert.ok(titan, 'cast free');
  x.use(a, forge, 0, { targets: [titan] });
  assert.equal(x.o(titan).counters['+1/+1'], 1);
  assert.throws(() => { x.o(forge).tapped = false; x.use(a, forge, 0, { targets: [golem] }); });
});

test('Not of This World answers what aims at your things, free when they aim at a giant', () => {
  const x = start(['Not of This World', 'Titan'], { lands: 1 }), { g, a, b } = x, titan = x.put(g, a.id, 'Titan'), bear = x.put(g, a.id, 'Bear');
  for (const u of g.zones.battlefield) if (x.o(u).controller === a.id) x.o(u).tapped = true;
  const now = x.toHand(g, a.id, 'Not of This World');
  g.act(b.id, { type: 'cast', uid: x.toHand(g, b.id, 'Zap'), targets: [bear] });
  assert.throws(() => g.act(a.id, { type: 'cast', uid: now, targets: [g.zones.stack.at(-1)] }), 'seven mana for a bear');
  x.s();
  for (const u of g.zones.battlefield) if (x.o(u).controller === b.id) x.o(u).tapped = false;
  g.act(b.id, { type: 'cast', uid: x.toHand(g, b.id, 'Zap'), targets: [titan] });
  const zap = g.zones.stack.at(-1);
  assert.ok(castableFor(g, a.id)[now]?.some((f) => f.ok && f.now), 'offered');
  g.act(a.id, { type: 'cast', uid: now, targets: [zap] }); x.s();
  assert.equal(x.o(titan).damage || 0, 0);
});

test('Arcane Lighthouse strips hexproof; Mage-Ring Network stores mana', () => {
  const x = start(['Arcane Lighthouse', 'Monk', 'Mage-Ring Network']), { g, a, b } = x, light = x.put(g, a.id, 'Arcane Lighthouse'), monk = x.put(g, b.id, 'Monk'), ring = x.put(g, a.id, 'Mage-Ring Network');
  const zap = x.toHand(g, a.id, 'Zap');
  assert.throws(() => g.act(a.id, { type: 'cast', uid: zap, targets: [monk] }));
  x.use(a, light, 0);
  x.play(a, 'Zap', { uid: zap, targets: [monk] });
  assert.ok(!g.objects.has(monk));
  for (let i = 0; i < 2; i++) { x.o(ring).tapped = false; x.use(a, ring, 0); }
  assert.equal(x.o(ring).counters.storage, 2);
  x.o(ring).tapped = false;
  x.use(a, ring, 1);
  x.answer('2');
  assert.equal(a.manaPool.C, 2);
  assert.ok(!x.o(ring).counters.storage);
});

test('lands for colorless spells: Eldrazi Temple, Shrine of the Forsaken Gods; Metalwork Colossus and Warping Wail', () => {
  const x = start(['Eldrazi Temple', 'Shell', 'Metalwork Colossus', 'Titan', 'Warping Wail', 'Mister Gutsy', 'Pinger'], { lands: 1 }), { g, a, b } = x;
  x.put(g, a.id, 'Eldrazi Temple');
  const ok = (u) => !!castableFor(g, a.id)[u]?.some((f) => f.ok && f.now);
  const shell = x.toHand(g, a.id, 'Shell'), pin = x.toHand(g, a.id, 'Pinger');
  assert.ok(ok(shell), '{C}{C} and a Mountain for a colorless Eldrazi');
  assert.ok(ok(pin), 'two lands');
  const y = start(['Metalwork Colossus', 'Pinger'], { lands: 3 }), col = y.toHand(y.g, y.a.id, 'Metalwork Colossus');
  for (let i = 0; i < 3; i++) y.put(y.g, y.a.id, 'Pinger');
  assert.ok(!castableFor(y.g, y.a.id)[col]?.some((f) => f.ok && f.now), '11 less 6');
  y.put(y.g, y.a.id, 'Mountain'); y.put(y.g, y.a.id, 'Mountain');
  assert.ok(castableFor(y.g, y.a.id)[col]?.some((f) => f.ok && f.now));
  const dead = y.bury(y.a, 'Metalwork Colossus');
  y.use(y.a, dead, 0, { sacrifice: y.onField(y.g, 'Pinger').slice(0, 2) });
  assert.ok(y.named(y.hand(y.a)).filter((n) => n === 'Metalwork Colossus').length >= 1 && !y.named(y.yard(y.a)).includes('Metalwork Colossus'));
  for (let i = 0; i < 2; i++) x.put(g, a.id, 'Wastes');
  const small = x.put(g, b.id, 'Mister Gutsy');
  x.play(a, 'Warping Wail', { mode: 0, targets: [small] });
  assert.ok(!g.objects.has(small));
});

test("Investigator's Journal counts the biggest board as it enters", () => {
  const x = start(["Investigator's Journal"]), { g, a, b } = x;
  for (let i = 0; i < 3; i++) x.put(g, b.id, 'Bear');
  const j = x.play(a, "Investigator's Journal"), had = x.hand(a).length;
  assert.equal(x.o(j).counters.suspect, 3);
  x.use(a, j, 0);
  assert.deepEqual([x.o(j).counters.suspect, x.hand(a).length], [2, had + 1]);
});

// ---------- Klingon Fury ----------
test('Battlefront counts the opponents you attacked this turn', () => {
  const x = start(['Korok, Liberated Rage', 'Kurn, Son of Mogh', 'Martok, Hero of the Empire', 'Worf, Defiant Commander', 'Galvanizing Tenor', 'Rite of Ascension', 'Own the Day', 'Fast Forward', 'The Beacon of Kahless'], { n: 3 }), { g, a, b, c } = x;
  const korok = x.put(g, a.id, 'Korok, Liberated Rage'), kurn = x.put(g, a.id, 'Kurn, Son of Mogh'), beacon = x.put(g, a.id, 'The Beacon of Kahless');
  x.put(g, a.id, 'Rite of Ascension');
  const theirs = x.put(g, b.id, 'Bear');
  for (const u of g.zones.battlefield) if (x.named([u])[0] === 'Mountain' && x.o(u).controller === a.id) x.o(u).tapped = true;
  for (const u of g.zones.battlefield.filter((v) => x.named([v])[0] === 'Mountain' && x.o(v).controller === a.id).slice(0, 2)) x.o(u).tapped = false;
  const ff = x.toHand(g, a.id, 'Fast Forward'), had = x.hand(a).length - 1, life = x.life(g, a); // it may have been in the opening hand already
  x.o(beacon).tapped = true;
  assert.ok(!castableFor(g, a.id)[ff]?.some((f) => f.ok && f.now), 'five mana with two lands');
  x.swingAt(a, [korok, b], [kurn, c]);
  assert.equal(x.hand(a).length, had + 1 + 2);
  assert.equal(x.life(g, a), life - 2);
  const w = x.tokens(g, 'Klingon Warrior');
  assert.deepEqual(w.map((o) => o.attacking && typeof o.attacking === 'object' ? o.attacking.player ?? o.attacking.id ?? o.attacking : o.attacking).sort(), [b.id, c.id].sort(), 'one at each');
  assert.ok(x.P(korok)[0] >= 4);
  x.noBlock(b); x.noBlock(c); x.damage();
  while (g.turn.step !== 'main2') g.act(a.id, { type: 'nextStep' });
  x.o(beacon).tapped = false;
  assert.ok(castableFor(g, a.id)[ff]?.some((f) => f.ok && f.now), '{2} less now, and the Beacon makes two');
  x.o(beacon).tapped = true;
  assert.ok(!castableFor(g, a.id)[ff]?.some((f) => f.ok && f.now), 'three mana with two lands');
  x.o(beacon).tapped = false;
  x.play(a, 'Fast Forward', { uid: ff });
  assert.ok(matches(g, 'creature.goaded', x.o(theirs), {}));
});

test('Own the Day: attackers untap, for another combat', () => {
  const x = start(['Own the Day']), { g, a, b } = x, bear = x.put(g, a.id, 'Bear');
  x.swing(a, b, bear); x.noBlock(b); x.damage();
  while (g.turn.step !== 'main2') g.act(a.id, { type: 'nextStep' });
  x.play(a, 'Own the Day');
  assert.ok(!x.o(bear).tapped);
  const life = x.life(g, b);
  x.swing(a, b, bear); x.noBlock(b); x.damage();
  assert.equal(x.life(g, b), life - 2);
  while (!/main/.test(g.turn.step)) g.act(a.id, { type: 'nextStep' });
  assert.equal(g.turn.active, a.id);
});

test('World at War: the extra combat waits for the second main phase, and untaps the attackers', () => {
  const x = start(['World at War']), { g, a, b } = x, bear = x.put(g, a.id, 'Bear'), n = g.turn.number;
  x.play(a, 'World at War');
  x.swing(a, b, bear); x.noBlock(b); x.damage();
  while (g.turn.step !== 'main2') g.act(a.id, { type: 'nextStep' });
  assert.ok(x.o(bear).tapped);
  g.act(a.id, { type: 'nextStep' }); x.s();
  assert.equal(g.turn.number, n);
  assert.ok(!x.o(bear).tapped, 'untapped as that combat begins');
  const life = x.life(g, b);
  x.swing(a, b, bear); x.noBlock(b); x.damage();
  assert.equal(x.life(g, b), life - 2);
  while (g.turn.number === n && !/main/.test(g.turn.step)) g.act(a.id, { type: 'nextStep' });
  assert.equal(g.turn.number, n, 'and a main phase after it');
  g.act(a.id, { type: 'nextStep' }); x.s();
  assert.ok(!/main|ombat|attack/.test(g.turn.step) || g.turn.number !== n, 'just the one');
});

test('Merciful Mandate can end the combat phase', () => {
  const x = start(['Merciful Mandate']), { g, a, b } = x, bear = x.put(g, a.id, 'Bear'), life = x.life(g, b);
  x.swing(a, b, bear);
  g.act(b.id, { type: 'cast', uid: x.toHand(g, b.id, 'Merciful Mandate') }); x.s();
  x.answer('yes');
  for (let i = 0; i < 8 && g.turn.step !== 'main2'; i++) { if (g.priority) x.s(); else g.act(a.id, { type: 'nextStep' }); }
  assert.equal(g.turn.step, 'main2');
  assert.equal(x.life(g, b), life);
  assert.ok(!x.o(bear).attacking);
});

test('Right of Vengeance: whoever hits you is destroyed, for a Klingon each', () => {
  const x = start(['Right of Vengeance']), { g, a, b } = x, bears = [x.put(g, a.id, 'Bear'), x.put(g, a.id, 'Bear')], life = x.life(g, b);
  g.act(b.id, { type: 'cast', uid: x.toHand(g, b.id, 'Right of Vengeance') }); x.s();
  x.swing(a, b, ...bears); x.noBlock(b); x.damage(); x.s();
  assert.equal(x.life(g, b), life - 4);
  assert.ok(bears.every((u) => !g.objects.has(u)));
  assert.equal(x.tokens(g, 'Klingon Warrior').filter((o) => o.controller === b.id).length, 2);
});

test('The Promise of Kahless trades one Klingon for all the others', () => {
  const x = start(['The Promise of Kahless', 'Mountebank']), { g, a } = x, k = x.put(g, a.id, 'Mountebank');
  x.bury(a, 'Mountebank'); x.bury(a, 'Mountebank'); x.bury(a, 'Bear');
  x.play(a, 'The Promise of Kahless', {}, k);
  assert.equal(x.onField(g, 'Mountebank').length, 2);
  assert.equal(x.onField(g, 'Bear').length, 0);
  assert.equal(x.named(x.yard(a)).filter((n) => n === 'Mountebank').length, 1, 'the one sacrificed stays');
});

test('Voq enters as a creature card from any graveyard, still a Klingon Spy with menace', () => {
  const x = start(['Voq, Torchbearer', 'Ogre']), { g, a, b } = x, dead = x.bury(b, 'Ogre');
  g.act(a.id, { type: 'cast', uid: x.toHand(g, a.id, 'Voq, Torchbearer'), clone: dead }); x.s();
  const v = x.onField(g, 'Voq, Torchbearer')[0] ?? g.zones.battlefield.find((u) => g.cardName(x.o(u)) === 'Ogre');
  assert.deepEqual(x.P(v), [6, 6]);
  assert.match(characteristics(g, x.o(v)).type, /Ogre Klingon Spy/);
  assert.ok(x.has(v, 'menace'));
  assert.ok(g.objects.has(dead), 'the card stays in the graveyard');
});

test('Grilka borrows a creature that pays in Treasure', () => {
  const x = start(['Grilka, Widowed Warrior']), { g, a, b } = x, bear = x.put(g, b.id, 'Bear');
  x.put(g, a.id, 'Grilka, Widowed Warrior'); x.s(); if (g.choices.length) x.answer(bear);
  assert.equal(x.o(bear).controller, a.id);
  x.swing(a, b, bear); x.noBlock(b); x.damage();
  const t = x.tokens(g, 'Treasure');
  assert.equal(t.length, 2);
  assert.ok(t.every((o) => o.tapped && o.controller === a.id));
  x.turn();
  assert.equal(x.o(bear).controller, b.id);
  assert.ok(!x.o(bear).temp?.triggers?.length, 'and only this turn');
});

test('Kang and the creature he picks are goaded while you control him', () => {
  const x = start(['Kang, Suspicious Captain'], { n: 3 }), { g, a, b } = x, bear = x.put(g, b.id, 'Bear');
  const kang = x.put(g, a.id, 'Kang, Suspicious Captain'); x.s(); if (g.choices.length) x.answer(bear);
  const goaded = (u) => matches(g, 'creature.goaded', x.o(u), {});
  assert.ok(goaded(bear) && goaded(kang));
  assert.deepEqual(JSON.stringify(g.stateFor(b.id)).match(/"goadedBy":\[[^\]]*\]/g), [`"goadedBy":["${a.id}"]`, `"goadedBy":["${a.id}"]`], 'and shown as goaded');
  x.turn(); while (g.turn.active !== b.id) x.turn();
  while (g.turn.step !== 'main1') g.act(b.id, { type: 'nextStep' });
  assert.ok(goaded(bear), 'still, on their turn');
  g.act(a.id, { type: 'move', uid: kang, to: 'graveyard' }); x.s();
  assert.ok(!goaded(bear));
});

test("Kang's other ability: goaded attackers put a counter on yours", () => {
  const x = start(['Kang, Suspicious Captain'], { n: 3 }), { g, a, b, c } = x, bear = x.put(g, b.id, 'Bear');
  const kang = x.put(g, a.id, 'Kang, Suspicious Captain'); x.s(); if (g.choices.length) x.answer(bear);
  x.swing(a, c, kang); if (g.choices.length) x.answer(kang);
  assert.deepEqual(x.P(kang), [5, 5]);
  assert.ok(b);
});

test('Kor, Sins of the Father and Koloth', () => {
  const x = start(['Kor, Cause of Vengeance', 'Koloth, Tribble Hunter', 'Sins of the Father', 'Mountebank']), { g, a, b } = x;
  const kor = x.put(g, a.id, 'Kor, Cause of Vengeance'), bear = x.put(g, a.id, 'Bear'), theirs = x.put(g, b.id, 'Bear'), had = x.hand(a).length;
  x.swing(a, b, kor);
  for (let i = 0; i < 3 && g.choices.length; i++) x.answer((c) => [(c.options.find((o) => o.value === bear) || c.options.find((o) => o.value === 'yes') || c.options[0]).value]);
  assert.ok(!g.objects.has(bear));
  assert.equal(x.hand(a).length, had + 1);
  assert.deepEqual(x.P(kor), [6, 6]);
  x.noBlock(b); x.damage(); while (g.turn.step !== 'main2') g.act(a.id, { type: 'nextStep' });
  x.play(a, 'Sins of the Father');
  if (g.choices.length) x.answer(theirs);
  assert.ok(!g.objects.has(theirs));
  x.put(g, a.id, 'Koloth, Tribble Hunter');
  g.act(a.id, { type: 'nextStep' }); x.s();
  const tr = x.tokens(g, 'Tribble');
  assert.deepEqual([a, b].map((p) => tr.filter((o) => o.controller === p.id).length), [2, 2]);
  assert.deepEqual(x.P(tr[0].uid), [2, 1]);
  assert.ok(matches(g, 'creature.goaded', tr.find((o) => o.controller === b.id), {}));
});

test('Sins of the Father III: exile a graveyard, and each opponent pays for its creatures', () => {
  const x = start(['Sins of the Father']), { g, a, b } = x, saga = x.play(a, 'Sins of the Father');
  for (const u of [...x.yard(b)]) g.act(b.id, { type: 'move', uid: u, to: 'library' });
  x.bury(b, 'Bear'); x.bury(b, 'Bear'); x.bury(b, 'Zap');
  const life = x.life(g, b);
  chapter(x, a, saga, 3); if (g.choices.length) x.answer(b.id);
  assert.equal(x.yard(b).length, 0);
  assert.equal(x.life(g, b), life - 2);
});

test('Parley: K\'Ehleyr grows, Alexander aims at random', () => {
  const x = start(["Ambassador K'Ehleyr", "Alexander, Ship's Fool", 'Titan', 'Shell']), { g, a, b } = x;
  const amb = x.put(g, a.id, "Ambassador K'Ehleyr"), al = x.put(g, a.id, "Alexander, Ship's Fool");
  const top = (p, n) => { g.act(p.id, { type: 'move', uid: x.toHand(g, p.id, n), to: 'library' }); const l = x.lib(p), u = l.find((v) => x.named([v])[0] === n); l.splice(l.indexOf(u), 1); l.unshift(u); };
  top(a, 'Titan'); top(b, 'Shell');
  let had = [x.hand(a).length, x.hand(b).length]; const life = x.life(g, b);
  x.use(a, al, 0);
  assert.deepEqual([x.hand(a).length, x.hand(b).length], had.map((n) => n + 1));
  assert.equal(x.life(g, b), life - 8);
  top(a, 'Titan'); top(b, 'Mountain'); had = x.hand(a).length;
  g.act(a.id, { type: 'nextStep', to: 'beginCombat' }); x.s();
  assert.equal(x.o(amb).counters['+1/+1'], 1);
});

test("Qo'noS Quartermaster's mana lasts the turn; Concerted Effort shares keywords", () => {
  const x = start(["Qo'noS Quartermaster", 'Concerted Effort', 'Bird']), { g, a, b } = x, q = x.put(g, a.id, "Qo'noS Quartermaster");
  x.swing(a, b, q); x.answer('G'); x.noBlock(b); x.damage();
  while (g.turn.step !== 'main2') g.act(a.id, { type: 'nextStep' });
  assert.equal(a.manaPool.G, 1);
  x.put(g, a.id, 'Concerted Effort'); x.put(g, a.id, 'Bird'); const bear = x.put(g, a.id, 'Bear');
  assert.ok(!x.has(bear, 'flying'));
  x.turn(); while (g.turn.step === 'untap' || g.turn.step === 'upkeep') { if (g.priority) x.s(); else g.act(b.id, { type: 'nextStep' }); }
  assert.ok(x.has(bear, 'flying'));
});

test('Glory to the Empire!, Gnarling Targ, Curzon Dax and the K\'t\'inga', () => {
  const x = start(['Glory to the Empire!', 'Gnarling Targ', 'Curzon Dax, Bound by Blood', "K't'inga-Class Battle Cruiser", 'Mountebank', 'Titan'], { n: 3 }), { g, a, b, c } = x;
  x.play(a, 'Glory to the Empire!');
  const [w1, w2] = x.tokens(g, 'Klingon Warrior');
  assert.ok(w2 && x.has(w1.uid, 'melee') && x.has(w1.uid, 'haste'));
  x.put(g, a.id, 'Gnarling Targ');
  const dax = x.put(g, a.id, 'Curzon Dax, Bound by Blood');
  x.put(g, a.id, "K't'inga-Class Battle Cruiser"); x.s();
  if (g.choices.length) { assert.ok(g.choices[0].options.every((o) => o.value !== g.zones.battlefield.find((u) => g.cardName(x.o(u)) === 'Gnarling Targ')), 'only Klingons and Warriors'); x.answer([w1.uid, w2.uid]); }
  assert.ok(x.has(w1.uid, 'flying'));
  x.swingAt(a, [w1.uid, b], [w2.uid, c]);
  assert.ok(x.has(w1.uid, 'trample'));
  assert.deepEqual(x.P(w1.uid), [6, 3], '2/1, +2/+0 from the Targ, melee +2/+2 for two opponents');
  const life = [x.life(g, b), x.life(g, c)];
  g.act(a.id, { type: 'move', uid: w2.uid, to: 'graveyard' }); x.s();
  assert.deepEqual([x.life(g, b), x.life(g, c)], life.map((n) => n - 1));
  const m = x.toHand(g, a.id, 'Mountebank');
  g.act(a.id, { type: 'move', uid: dax, to: 'graveyard' }); x.s();
  x.answer((ch) => { assert.ok(!ch.options.some((o) => /Titan/.test(o.label)), 'mana value 3 or less'); return [m]; });
  assert.equal(x.onField(g, 'Mountebank').length, 1);
});

test('Sword of Light and Shadow, Mystic Genesis, Recantation', () => {
  const x = start(['Sword of Light and Shadow', 'Mystic Genesis', 'Recantation', 'Shell'], { lands: 12 }), { g, a, b } = x;
  const bear = x.put(g, a.id, 'Bear'), sword = x.put(g, a.id, 'Sword of Light and Shadow');
  x.use(a, sword, 0, { targets: [bear] });
  assert.deepEqual(x.P(bear), [4, 4]);
  const dead = x.bury(a, 'Bear'), life = x.life(g, a);
  x.swing(a, b, bear); x.noBlock(b); x.damage(); if (g.choices.length) x.answer(dead);
  assert.equal(x.life(g, a), life + 3);
  assert.ok(!x.yard(a).includes(dead));
  while (g.turn.step !== 'main2') g.act(a.id, { type: 'nextStep' });
  g.act(a.id, { type: 'cast', uid: x.toHand(g, a.id, 'Shell') });
  g.act(b.id, { type: 'cast', uid: x.toHand(g, b.id, 'Mystic Genesis'), targets: [g.zones.stack.at(-1)] }); x.s();
  assert.equal(x.onField(g, 'Shell').length, 0);
  const [ooze] = x.tokens(g, 'Ooze');
  assert.deepEqual([x.P(ooze.uid), ooze.controller], [[3, 3], b.id]);
  const r = x.put(g, a.id, 'Recantation');
  g.act(a.id, { type: 'counter', uid: r, kind: 'verse', delta: 2 });
  a.manaPool.U = 1;
  x.use(a, r, 0, { targets: [bear, sword] });
  assert.ok(!g.objects.has(bear) && !g.objects.has(sword));
});

test("Grim Reaper's Sprint: cheap after a death, another combat, and an untapped team", () => {
  const x = start(["Grim Reaper's Sprint"]), { g, a, b } = x, bear = x.put(g, a.id, 'Bear');
  x.swing(a, b, bear); x.noBlock(b); x.damage();
  while (g.turn.step !== 'main2') g.act(a.id, { type: 'nextStep' });
  x.play(a, "Grim Reaper's Sprint", { targets: [bear] });
  assert.ok(!x.o(bear).tapped && x.has(bear, 'haste'));
  const life = x.life(g, b);
  x.swing(a, b, bear); x.noBlock(b); x.damage();
  assert.equal(x.life(g, b), life - 4);
});

test("Skyward Spider flies while modified; K'Vort shields your side on your turn", () => {
  const x = start(['Skyward Spider', "K'Vort-Class Raider", 'Gift']), { g, a } = x, s = x.put(g, a.id, 'Skyward Spider'), kv = x.put(g, a.id, "K'Vort-Class Raider");
  assert.ok(!x.has(s, 'flying'));
  x.play(a, 'Gift', { targets: [s] });
  assert.ok(x.has(s, 'flying'));
  assert.ok(x.has(s, 'hexproof') && x.has(kv, 'hexproof'));
  x.turn();
  assert.ok(!x.has(s, 'hexproof') && !x.has(kv, 'hexproof'));
});

test("a token's own count keeps counting (Urza's Constructs)", () => {
  const x = start(['Karn Kit', 'Pinger']), { g, a } = x;
  x.play(a, 'Karn Kit');
  const [c] = x.tokens(g, 'Construct');
  assert.deepEqual(x.P(c.uid), [1, 1]);
  x.put(g, a.id, 'Pinger');
  assert.deepEqual(x.P(c.uid), [2, 2]);
});

test('restricted {C}: the Shrine from seven lands, and Sage of the Unknowable pays for abilities', () => {
  const x = start(['Shrine of the Forsaken Gods', 'Titan'], { lands: 6 }), { g, a } = x;
  x.put(g, a.id, 'Shrine of the Forsaken Gods');
  const titan = x.toHand(g, a.id, 'Titan'), ok = (u) => !!castableFor(g, a.id)[u]?.some((f) => f.ok && f.now);
  assert.ok(ok(titan), 'six Mountains and {C}{C}');
  g.act(a.id, { type: 'move', uid: g.zones.battlefield.find((u) => x.named([u])[0] === 'Mountain' && x.o(u).controller === a.id), to: 'hand' });
  assert.ok(!ok(titan), 'six lands: just {C}');
  const y = start(['Sage of the Unknowable', 'Wrecker', 'Rock', 'Red Rock'], { lands: 0 }), sage = y.put(y.g, y.a.id, 'Sage of the Unknowable'), w = y.put(y.g, y.a.id, 'Wrecker'), can = (u) => !!castableFor(y.g, y.a.id)[u]?.some((f) => f.ok && f.now);
  assert.ok(y.abilities(y.a, w)[0].ok, 'its {C} pays for an ability');
  assert.ok(can(y.toHand(y.g, y.a.id, 'Rock')) && !can(y.toHand(y.g, y.a.id, 'Red Rock')), 'or a colorless spell only');
  assert.ok(sage);
});
