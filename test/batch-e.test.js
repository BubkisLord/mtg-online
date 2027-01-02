// The cards of batch E of the most-played Commander cards (2 Jan 2027): each card of cards/scripts-batch-e.js, with its real text.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { widenTable } from './widen-table.js';
import { twoFaced } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';
import { castableFor, manaAbilitiesOf, sourcesFor, manaSources } from '../server/game/mana.js';
import { goadersOf, cantAttack } from '../server/game/combat.js';
import { lostAbilities } from '../server/game/layers.js';
import { moveObject } from '../server/game/zones.js';
import { putCounters } from '../server/game/counters.js';
import { stateFor } from '../server/game/view.js';
import { taken } from '../server/game/loaded-rules.js';
import { BATCH_E_SCRIPTS } from '../server/cards/scripts-batch-e.js';

// [name, cost, type, text, power/toughness, keywords]
const REAL = [
  ["Cloudstone Curio","{3}","Artifact","Whenever a nonartifact permanent you control enters, you may return another permanent you control that shares a permanent type with it to its owner's hand.","",null],
  ["Scythecat Cub","{1}{G}","Creature — Cat","Trample\nLandfall — Whenever a land you control enters, put a +1/+1 counter on target creature you control. If this is the second time this ability has resolved this turn, double the number of +1/+1 counters on that creature instead.","2/2",["Trample","Double","Landfall"]],
  ["Ygra, Eater of All","{3}{B}{G}","Legendary Creature — Elemental Cat","Ward—Sacrifice a Food.\nOther creatures are Food artifacts in addition to their other types and have \"{2}, {T}, Sacrifice this permanent: You gain 3 life.\"\nWhenever a Food is put into a graveyard from the battlefield, put two +1/+1 counters on Ygra.","6/6",["Ward"]],
  ["Sire of Stagnation","{4}{U}{B}","Creature — Eldrazi","Devoid (This card has no color.)\nWhenever a land an opponent controls enters, that player exiles the top two cards of their library and you draw two cards.","5/7",["Devoid"]],
  ["Rakdos, Patron of Chaos","{4}{B}{R}","Legendary Creature — Demon","Flying, trample\nAt the beginning of your end step, target opponent may sacrifice two nonland, nontoken permanents of their choice. If they don't, you draw two cards.","6/6",["Flying","Trample"]],
  ["Court of Cunning","{1}{U}{U}","Enchantment","When this enchantment enters, you become the monarch.\nAt the beginning of your upkeep, any number of target players each mill two cards. If you're the monarch, each of those players mills ten cards instead. (To mill a card, a player puts the top card of their library into their graveyard.)","",["Mill"]],
  ["Sword of War and Peace","{3}","Artifact — Equipment","Equipped creature gets +2/+2 and has protection from red and from white.\nWhenever equipped creature deals combat damage to a player, this Equipment deals damage to that player equal to the number of cards in their hand and you gain 1 life for each card in your hand.\nEquip {2}","",["Equip"]],
  ["Bone Shards","{B}","Sorcery","As an additional cost to cast this spell, sacrifice a creature or discard a card.\nDestroy target creature or planeswalker.","",null],
  ["Daze","{1}{U}","Instant","You may return an Island you control to its owner's hand rather than pay this spell's mana cost.\nCounter target spell unless its controller pays {1}.","",null],
  ["Gathering Stone","{4}","Artifact","As this artifact enters, choose a creature type.\nSpells you cast of the chosen type cost {1} less to cast.\nWhen this artifact enters and at the beginning of your upkeep, look at the top card of your library. If it's a card of the chosen type, you may reveal it and put it into your hand. If you don't put the card into your hand, you may put it into your graveyard.","",null],
  ["Sanctum of Ugin","","Land","{T}: Add {C}.\nWhenever you cast a colorless spell with mana value 7 or greater, you may sacrifice this land. If you do, search your library for a colorless creature card, reveal it, put it into your hand, then shuffle.","",null],
  ["Tectonic Hazard","{R}","Sorcery","Tectonic Hazard deals 1 damage to each opponent and each creature they control.","",null],
  ["Infectious Bite","{1}{G}","Instant","Target creature you control deals damage equal to its power to target creature you don't control. Each opponent gets a poison counter.","",null],
  ["Outcaster Trailblazer","{2}{G}","Creature — Human Druid","When this creature enters, add one mana of any color.\nWhenever another creature you control with power 4 or greater enters, draw a card.\nPlot {2}{G} (You may pay {2}{G} and exile this card from your hand. Cast it as a sorcery on a later turn without paying its mana cost. Plot only as a sorcery.)","4/2",["Plot"]],
  ["Eclipsed Realms","","Land","As this land enters, choose Elemental, Elf, Faerie, Giant, Goblin, Kithkin, Merfolk, or Treefolk.\n{T}: Add {C}.\n{T}: Add one mana of any color. Spend this mana only to cast a spell of the chosen type or activate an ability of a source of the chosen type.","",null],
  ["Venerated Rotpriest","{G}","Creature — Phyrexian Druid","Toxic 1 (Players dealt combat damage by this creature also get a poison counter.)\nWhenever a creature you control becomes the target of a spell, target opponent gets a poison counter.","1/2",["Toxic"]],
  ["Semester's End","{3}{W}","Instant","Exile any number of target creatures and/or planeswalkers you control. At the beginning of the next end step, return each of them to the battlefield under its owner's control. Each of them enters with an additional +1/+1 counter on it if it's a creature and an additional loyalty counter on it if it's a planeswalker.","",null],
  ["Archenemy's Charm","{B}{B}{B}","Instant","Choose one —\n• Exile target creature or planeswalker.\n• Return one or two target creature and/or planeswalker cards from your graveyard to your hand.\n• Put two +1/+1 counters on target creature you control. It gains lifelink until end of turn.","",null],
  ["Reyav, Master Smith","{R}{W}","Legendary Creature — Dwarf Artificer","Whenever a creature you control that's enchanted or equipped attacks, that creature gains double strike until end of turn.","2/2",null],
  ["Price of Progress","{1}{R}","Instant","Price of Progress deals damage to each player equal to twice the number of nonbasic lands that player controls.","",null],
  ["Brokers Ascendancy","{G}{W}{U}","Enchantment","At the beginning of your end step, put a +1/+1 counter on each creature you control and a loyalty counter on each planeswalker you control.","",null],
  ["Genesis Chamber","{2}","Artifact","Whenever a nontoken creature enters, if this artifact is untapped, that creature's controller creates a 1/1 colorless Myr artifact creature token.","",null],
  ["Eye of Ugin","","Legendary Land","Colorless Eldrazi spells you cast cost {2} less to cast.\n{7}, {T}: Search your library for a colorless creature card, reveal it, put it into your hand, then shuffle.","",null],
  ["Tishana's Tidebinder","{2}{U}","Creature — Merfolk Wizard","Flash\nWhen this creature enters, counter up to one target activated or triggered ability. If an ability of an artifact, creature, or planeswalker is countered this way, that permanent loses all abilities for as long as this creature remains on the battlefield. (Mana abilities can't be targeted.)","3/2",["Flash"]],
  ["Jodah, the Unifier","{W}{U}{B}{R}{G}","Legendary Creature — Human Wizard","Legendary creatures you control get +X/+X, where X is the number of legendary creatures you control.\nWhenever you cast a legendary spell from your hand, exile cards from the top of your library until you exile a legendary nonland card with lesser mana value. You may cast that card without paying its mana cost. Put the rest on the bottom of your library in a random order.","5/5",null],
  ["Repulsive Mutation","{X}{G}{U}","Instant","Put X +1/+1 counters on target creature you control. Then counter up to one target spell unless its controller pays mana equal to the greatest power among creatures you control.","",null],
  ["River of Tears","","Land","{T}: Add {U}. If you played a land this turn, add {B} instead.","",null],
  ["Lazotep Plating","{1}{U}","Instant","Amass Zombies 1. (Put a +1/+1 counter on an Army you control. It's also a Zombie. If you don't control an Army, create a 0/0 black Zombie Army creature token first.)\nYou and permanents you control gain hexproof until end of turn. (You and they can't be the targets of spells or abilities your opponents control.)","",["Amass"]],
  ["Lurrus of the Dream-Den","{1}{W/B}{W/B}","Legendary Creature — Cat Nightmare","Companion — Each permanent card in your starting deck has mana value 2 or less. (If this card is your chosen companion, you may put it into your hand from outside the game for {3} as a sorcery.)\nLifelink\nOnce during each of your turns, you may cast a permanent spell with mana value 2 or less from your graveyard.","3/2",["Lifelink","Companion"]],
  ["Double Vision","{3}{R}{R}","Enchantment","Whenever you cast your first instant or sorcery spell each turn, copy that spell. You may choose new targets for the copy.","",null],
  ["Paradox Haze","{2}{U}","Enchantment — Aura","Enchant player\nAt the beginning of enchanted player's first upkeep each turn, that player gets an additional upkeep step after this step.","",["Enchant"]],
  ["Orcish Lumberjack","{R}","Creature — Orc","{T}, Sacrifice a Forest: Add three mana in any combination of {R} and/or {G}.","1/1",null],
  ["Aura Mutation","{G}{W}","Instant","Destroy target enchantment. Create X 1/1 green Saproling creature tokens, where X is that enchantment's mana value.","",null],
  ["Geode Rager","{4}{R}{R}","Creature — Elemental","First strike\nLandfall — Whenever a land you control enters, goad each creature target player controls. (Until your next turn, those creatures attack each combat if able and attack a player other than you if able.)","4/3",["Goad","First strike","Landfall"]],
  ["Khalni Heart Expedition","{1}{G}","Enchantment","Landfall — Whenever a land you control enters, you may put a quest counter on this enchantment.\nRemove three quest counters from this enchantment and sacrifice it: Search your library for up to two basic land cards, put them onto the battlefield tapped, then shuffle.","",["Landfall"]],
  ["Struggle for Project Purity","{3}{U}","Enchantment","As this enchantment enters, choose Brotherhood or Enclave.\n• Brotherhood — At the beginning of your upkeep, each opponent draws a card. You draw a card for each card drawn this way.\n• Enclave — Whenever a player attacks you with one or more creatures, that player gets twice that many rad counters.","",null],
  ["Celestine, the Living Saint","{4}{W}","Legendary Creature — Human Warrior","Flying, lifelink\nHealing Tears — At the beginning of your end step, return target creature card with mana value X or less from your graveyard to the battlefield, where X is the amount of life you gained this turn.","3/4",["Flying","Lifelink","Healing Tears"]],
  ["Tablet of Discovery","{2}{R}","Artifact","When this artifact enters, mill a card. You may play that card this turn. (To mill a card, put the top card of your library into your graveyard.)\n{T}: Add {R}.\n{T}: Add {R}{R}. Spend this mana only to cast instant and sorcery spells.","",["Mill"]],
  ["Ratadrabik of Urborg","{2}{W}{B}","Legendary Creature — Zombie Wizard","Vigilance, ward {2}\nOther Zombies you control have vigilance.\nWhenever another legendary creature you control dies, create a token that's a copy of that creature, except it's not legendary and it's a 2/2 black Zombie in addition to its other colors and types.","3/3",["Vigilance","Ward"]],
  ["Raise the Past","{2}{W}{W}","Sorcery","Return all creature cards with mana value 2 or less from your graveyard to the battlefield.","",null],
  ["Kozilek's Unsealing","{2}{U}","Enchantment","Devoid (This card has no color.)\nWhenever you cast a creature spell with mana value 4, 5, or 6, create two 0/1 colorless Eldrazi Spawn creature tokens with \"Sacrifice this token: Add {C}.\"\nWhenever you cast a creature spell with mana value 7 or greater, draw three cards.","",["Devoid"]],
  ["Gleeful Arsonist","{2}{R}","Creature — Human Wizard","Whenever an opponent casts a noncreature spell, this creature deals damage equal to its power to that player.\nUndying (When this creature dies, if it had no +1/+1 counters on it, return it to the battlefield under its owner's control with a +1/+1 counter on it.)","1/2",["Undying"]],
  ["Pyromancer's Goggles","{5}","Legendary Artifact","{T}: Add {R}. When that mana is spent to cast a red instant or sorcery spell, copy that spell and you may choose new targets for the copy.","",null],
  ["Beacon of Immortality","{5}{W}","Instant","Double target player's life total. Shuffle Beacon of Immortality into its owner's library.","",["Double"]],
  ["Magewright's Stone","{2}","Artifact","{1}, {T}: Untap target creature that has an activated ability with {T} in its cost.","",null],
  ["Lich-Knights' Conquest","{4}{B}","Sorcery","Sacrifice any number of artifacts, enchantments, and/or tokens. Return that many creature cards from your graveyard to the battlefield.","",null],
  ["Sulfuric Vortex","{1}{R}{R}","Enchantment","At the beginning of each player's upkeep, this enchantment deals 2 damage to that player.\nIf a player would gain life, that player gains no life instead.","",null],
  ["Wash Away","{U}","Instant","Cleave {1}{U}{U} (You may cast this spell for its cleave cost. If you do, remove the words in square brackets.)\nCounter target spell [that wasn't cast from its owner's hand].","",["Cleave"]],
  ["Vorpal Sword","{B}","Artifact — Equipment","Equipped creature gets +2/+0 and has deathtouch.\n{5}{B}{B}{B}: Until end of turn, this Equipment gains \"Whenever equipped creature deals combat damage to a player, that player loses the game.\"\nEquip {B}{B}","",["Equip"]],
  ["Impostor Syndrome","{4}{U}{U}","Enchantment","Whenever a nontoken creature you control deals combat damage to a player, create a token that's a copy of it, except it isn't legendary.","",null],
  ["Savage Beating","{3}{R}{R}","Instant","Cast this spell only during combat on your turn.\nChoose one —\n• Creatures you control gain double strike until end of turn.\n• Untap all creatures you control. After this phase, there is an additional combat phase.\nEntwine {1}{R} (Choose both if you pay the entwine cost.)","",["Entwine"]],
  ["Shoreline Looter","{1}{U}","Creature — Rat Rogue","This creature can't be blocked.\nThreshold — Whenever this creature deals combat damage to a player, draw a card. Then discard a card unless there are seven or more cards in your graveyard.","1/1",["Threshold"]],
  ["Inquisitive Glimmer","{W}{U}","Enchantment Creature — Fox Glimmer","Enchantment spells you cast cost {1} less to cast.\nUnlock costs you pay cost {1} less.","2/3",null],
  ["Peter Parker's Camera","{1}","Artifact","This artifact enters with three film counters on it.\n{2}, {T}, Remove a film counter from this artifact: Copy target activated or triggered ability you control. You may choose new targets for the copy.","",null],
  ["Tooth and Nail","{5}{G}{G}","Sorcery","Choose one —\n• Search your library for up to two creature cards, reveal them, put them into your hand, then shuffle.\n• Put up to two creature cards from your hand onto the battlefield.\nEntwine {2} (Choose both if you pay the entwine cost.)","",["Entwine"]],
  ["Comeuppance","{3}{W}","Instant","Prevent all damage that would be dealt to you and planeswalkers you control this turn by sources you don't control. If damage from a creature source is prevented this way, Comeuppance deals that much damage to that creature. If damage from a noncreature source is prevented this way, Comeuppance deals that much damage to the source's controller.","",null],
  ["Library of Leng","{1}","Artifact","You have no maximum hand size.\nIf an effect causes you to discard a card, discard it, but you may put it on top of your library instead of into your graveyard.","",null],
  ["Sidisi, Undead Vizier","{3}{B}{B}","Legendary Creature — Zombie Snake","Deathtouch\nExploit (When this creature enters, you may sacrifice a creature.)\nWhen Sidisi exploits a creature, you may search your library for a card, put it into your hand, then shuffle.","4/6",["Exploit","Deathtouch"]],
  ["Beseech the Queen","{2/B}{2/B}{2/B}","Sorcery","({2/B} can be paid with any two mana or with {B}. This card's mana value is 6.)\nSearch your library for a card with mana value less than or equal to the number of lands you control, reveal it, put it into your hand, then shuffle.","",null],
  ["Metamorphosis Fanatic","{4}{B}{B}","Creature — Human Cleric","Lifelink\nWhen this creature enters, return up to one target creature card from your graveyard to the battlefield with a lifelink counter on it.\nMiracle {1}{B} (You may cast this card for its miracle cost when you draw it if it's the first card you drew this turn.)","4/4",["Lifelink","Miracle"]],
  ["Oswald Fiddlebender","{1}{W}","Legendary Creature — Gnome Artificer","Magical Tinkering — {W}, {T}, Sacrifice an artifact: Search your library for an artifact card with mana value equal to 1 plus the sacrificed artifact's mana value, put it onto the battlefield, then shuffle. Activate only as a sorcery.","2/2",null],
  ["Umezawa's Jitte","{2}","Legendary Artifact — Equipment","Whenever equipped creature deals combat damage, put two charge counters on Umezawa's Jitte.\nRemove a charge counter from Umezawa's Jitte: Choose one —\n• Equipped creature gets +2/+2 until end of turn.\n• Target creature gets -1/-1 until end of turn.\n• You gain 2 life.\nEquip {2}","",["Equip"]],
  ["Peerless Recycling","{1}{G}","Instant","Gift a card (You may promise an opponent a gift as you cast this spell. If you do, they draw a card before its other effects.)\nReturn target permanent card from your graveyard to your hand. If the gift was promised, instead return two target permanent cards from your graveyard to your hand.","",["Gift"]],
  ["Stormtide Leviathan","{5}{U}{U}{U}","Creature — Leviathan","Islandwalk (This creature can't be blocked as long as defending player controls an Island.)\nAll lands are Islands in addition to their other types.\nCreatures without flying or islandwalk can't attack.","8/8",["Landwalk","Islandwalk"]],
  ["Fraying Sanity","{2}{U}","Enchantment — Aura Curse","Enchant player\nAt the beginning of each end step, enchanted player mills X cards, where X is the number of cards put into their graveyard from anywhere this turn.","",["Enchant","Mill"]],
  ["Mirrex","","Land — Sphere","{T}: Add {C}.\n{T}: Add one mana of any color. Activate only if this land entered this turn.\n{3}, {T}: Create a 1/1 colorless Phyrexian Mite artifact creature token with toxic 1 and \"This token can't block.\" (Players dealt combat damage by it also get a poison counter.)","",null],
  ["Hollowmurk Siege","{B}{G}","Enchantment","As this enchantment enters, choose Sultai or Abzan.\n• Sultai — Whenever a counter is put on a creature you control, draw a card. This ability triggers only once each turn.\n• Abzan — Whenever you attack, put a +1/+1 counter on target attacking creature. It gains menace until end of turn.","",null],
  ["Biomancer's Familiar","{G}{U}","Creature — Mutant","Activated abilities of creatures you control cost {2} less to activate. This effect can't reduce the mana in that cost to less than one mana.\n{T}: The next time target creature adapts this turn, it adapts as though it had no +1/+1 counters on it.","2/2",null],
  ["Gisa, Glorious Resurrector","{2}{B}{B}","Legendary Creature — Human Wizard","If a creature an opponent controls would die, exile it instead.\nAt the beginning of your upkeep, put all creature cards exiled with Gisa onto the battlefield under your control. They gain decayed. (A creature with decayed can't block. When it attacks, sacrifice it at end of combat.)","4/4",null],
  ["Persistent Constrictor","{4}{B}","Creature — Zombie Snake","At the beginning of each opponent's upkeep, they lose 1 life and you put a -1/-1 counter on up to one target creature they control.\nPersist (When this creature dies, if it had no -1/-1 counters on it, return it to the battlefield under its owner's control with a -1/-1 counter on it.)","5/3",["Persist"]],
  ["Summer Bloom","{1}{G}","Sorcery","You may play up to three additional lands this turn.","",null],
];
const TWO = [
  ['transform', ["Kuja, Genome Sorcerer","{2}{B}{R}","Legendary Creature — Human Mutant Wizard","At the beginning of your end step, create a tapped 0/1 black Wizard creature token with \"Whenever you cast a noncreature spell, this token deals 1 damage to each opponent.\" Then if you control four or more Wizards, transform Kuja.","3/4",["Transform","Flare Star","Double"]],
    ["Trance Kuja, Fate Defied","","Legendary Creature — Avatar Wizard","Flare Star — If a Wizard you control would deal damage to a permanent or player, it deals double that damage instead.","4/6",["Transform","Flare Star","Double"]]],
  ['split', ["Charred Foyer","{3}{R}","Enchantment — Room","At the beginning of your upkeep, exile the top card of your library. You may play it this turn.\n(You may cast either half. That door unlocks on the battlefield. As a sorcery, you may pay the mana cost of a locked door to unlock it.)","",null],
    ["Warped Space","{4}{R}{R}","Enchantment — Room","Once each turn, you may pay {0} rather than pay the mana cost for a spell you cast from exile.\n(You may cast either half. That door unlocks on the battlefield. As a sorcery, you may pay the mana cost of a locked door to unlock it.)","",null]],
];
const { db, start: begin, use, life, toks, field, kill, names, step, nextTurn, pool, stops } = widenTable([...REAL, ...TWO.map(([layout, f, k], i) => twoFaced(layout, f, k, 900 + i))], [
  ['Isle', '', 'Basic Land — Island', '({T}: Add {U}.)'], ['Zap', '{R}', 'Instant', 'Zap deals 3 damage to target creature.'], ['Peek', '{U}', 'Instant', 'Draw a card.'], ['Four', '{3}{G}', 'Creature — Beast', '', '4/4'],
  ['Night', '{2}{B}', 'Sorcery', 'Draw a card.'], ['Walker', '{3}{U}', 'Legendary Planeswalker — Jace', '+1: Draw a card.', '4', []], ['Shrine', '{2}{W}', 'Enchantment', ''], ['Charm', '{1}{W}', 'Enchantment', ''],
  ['Captain', '{1}{W}', 'Legendary Creature — Human', '', '2/2'], ['Hero', '{4}{W}', 'Legendary Creature — Human Wizard', '', '4/4'], ['Tome', '{2}', 'Artifact', '{T}: Draw a card.'], ['Cave', '', 'Land', '{T}: Add {C}.'],
  ['Vast', '{7}', 'Creature — Eldrazi', '', '7/7'], ['Small Spawn', '{3}', 'Creature — Eldrazi', '', '2/2'], ['Flier', '{1}{W}{U}', 'Creature — Soldier', 'Flying', '3/3', ['Flying']], ['Tapper', '{G}', 'Creature — Druid', '{T}: Add {G}.', '1/1'],
  ['Wheel', '{2}{R}', 'Sorcery', 'Each player discards their hand, then draws seven cards.'], ['Peer', '{B}', 'Sorcery', 'Target player reveals their hand. You choose a nonland card from it. That player discards that card.'], ['Mend', '{W}', 'Sorcery', 'You gain 3 life.'],
  ['Grower', '{G}', 'Creature — Mutant', '{2}{G}: Adapt 2. (If this creature has no +1/+1 counters on it, put two +1/+1 counters on it.)', '1/1', ['Adapt']], ['Big Mend', '{1}{W}', 'Sorcery', 'You gain 5 life.'], ['Pinger', '{1}{R}', 'Creature — Wizard', '{T}: This creature deals 1 damage to any target.', '1/1'],
  ['Kraken', '{U}', 'Creature — Kraken', 'Islandwalk (This creature can’t be blocked as long as defending player controls an Island.)', '3/3', ['Islandwalk', 'Landwalk']], ['Scout', '{W}', 'Creature — Elf Scout', 'When this creature enters, draw a card.', '1/1'],
]);
const start = (cards, opts) => begin([...cards, 'Rock', 'Giant', 'Study', 'Leech', 'Golem', 'Isle', 'Zap', 'Peek', 'Four', 'Blade', 'Aegis', 'Walker', 'Night', 'Shrine', 'Charm', 'Forest Test', 'Captain', 'Tome', 'Cave', 'Flier', 'Oops', 'Elf Mite', 'Mage', 'Mend', 'Nope', 'Bulk'].filter((n, i, l) => l.indexOf(n) === i), opts);
const hand = (x, p) => x.mine(p, 'hand').length;
const act = (x, p, a) => { x.g.act(p.id, a); x.s(); };
const put = (x, o, n, kind = '+1/+1') => { putCounters(x.g, x.o(o), kind, n, x.o(o).controller); x.s(); };
const top = (x, p, n) => { const u = x.toHand(x.g, p.id, n); moveObject(x.g, x.o(u), 'library', { by: null, quiet: true, index: 0 }); return x.mine(p, 'library')[0]; };
const pt = (x, u) => [x.ch(u).power, x.ch(u).toughness].map(Number);
const exiled = (x, n) => x.g.zones.exile.filter((u) => x.g.cardName(x.o(u)) === n);
const main = (x) => step(x, 'main1');
// on to the main phase of p's next turn
const mainOf = (x, p) => { do nextTurn(x); while (x.g.turn.active !== p.id); main(x); };
const end = (x) => { step(x, 'end'); x.s(); };
const empty = (x, p) => { for (const u of [...x.mine(p, 'hand')]) moveObject(x.g, x.o(u), 'library', { by: null, quiet: true, index: -1 }); };
const has = (x, u, k) => x.ch(u).keywords.has(k);
const pick = (x, re) => { const c = x.g.choices[0]; assert.ok(c, `a question for ${re}`); const o = c.options.find((v) => re.test(v.label)); assert.ok(o, `${re} among ${c.options.map((v) => v.label)}`); return x.say(o.value); };
const only = (x, n) => x.g.choices[0].options.filter((o) => o.label === n);
const poison = (x, p) => x.g.playerById(p.id).poison || 0;

test('every one of them runs fully, and no script is left over', () => {
  const all = [...REAL.map((r) => r[0]), ...TWO.map(([, f]) => f[0])], faces = new Set([...all, ...TWO.flatMap(([l, f, b]) => (l === 'split' ? [`${f[0]} // ${b[0]}`] : [b[0]]))]);
  assert.equal(all.length, 73);
  for (const n of all) assert.equal(scriptStatus(db.named(n) || db.named(`${n} // ${TWO.find(([, f]) => f[0] === n)?.[2][0]}`)), 'full', n);
  assert.deepEqual(Object.keys(BATCH_E_SCRIPTS).filter((n) => !faces.has(n)), []);
});

// ---- instants and sorceries ----
test('Bone Shards: a creature or a card in hand pays for it', () => {
  const x = start(['Bone Shards']), { a, b, g } = x;
  const m = x.on(a, 'Bear'), t = x.on(b, 'Giant'), w = x.on(b, 'Walker');
  x.play(a, 'Bone Shards', { sacrifice: m, targets: [t] });
  assert.equal(x.mine(b, 'graveyard').length, 1); assert.equal(field(x, a, 'Bear').length, 0);
  const d = x.toHand(g, a.id, 'Rock');
  x.play(a, 'Bone Shards', { discard: d, targets: [w] });
  assert.equal(field(x, b, 'Walker').length, 0); assert.ok(names(x, a, 'graveyard').includes('Rock'));
});

test('Daze: an Island back to hand pays for it', () => {
  const x = start(['Daze'], { lands: 1 }), { a, b, g } = x;
  const i = x.on(b, 'Isle'); x.o(i).tapped = true;
  const d = x.toHand(g, b.id, 'Daze'), n = hand(x, b);
  g.act(a.id, { type: 'cast', uid: x.toHand(g, a.id, 'Bear') }); // all of a's mana
  const f = castableFor(g, b.id)[d][0].alts[0];
  assert.equal(f.sacrificeAlt.bounce, true); assert.equal(f.ok, true);
  act(x, b, { type: 'cast', uid: d, alt: 'return an Island', targets: [g.zones.stack.at(-1)] });
  assert.equal(field(x, a, 'Bear').length, 0); assert.ok(names(x, a, 'graveyard').includes('Bear'));
  assert.equal(hand(x, b), n); assert.ok(names(x, b, 'hand').includes('Isle'));
});

test('Tectonic Hazard, Infectious Bite and Price of Progress', () => {
  const x = start(['Tectonic Hazard', 'Infectious Bite', 'Price of Progress']), { a, b } = x;
  const mine = x.on(a, 'Elf Mite'), mite = x.on(b, 'Elf Mite'), four = x.on(b, 'Four');
  const was = [life(x, a), life(x, b)];
  x.play(a, 'Tectonic Hazard');
  assert.equal(life(x, b), was[1] - 1); assert.equal(x.o(four).damage, 1);
  assert.ok(!x.mine(b, 'battlefield')?.includes(mite) && x.mine(b, 'graveyard').length === 1 && x.o(mine).damage === 0);
  const big = x.on(a, 'Giant');
  x.play(a, 'Infectious Bite', { targets: [big, four] });
  assert.equal(field(x, b, 'Four').length, 0); assert.equal(poison(x, b), 1); assert.equal(x.o(big).damage, 0);
  x.on(b, 'Isle'); x.on(b, 'Cave'); // Rainbow is nonbasic too: 8 of them each
  const now = [life(x, a), life(x, b)];
  x.play(a, 'Price of Progress');
  assert.deepEqual([life(x, a), life(x, b)], [now[0] - 16, now[1] - 18]);
});

test("Semester's End: gone until the next end step, then back with one more counter", () => {
  const x = start(["Semester's End"]), { a, b } = x;
  const m = x.on(a, 'Bear'), w = x.on(a, 'Walker'), t = x.on(b, 'Bear');
  stops(x, () => x.play(a, "Semester's End", { targets: [t] }), /target/i);
  x.play(a, "Semester's End", { targets: [m, w] });
  assert.equal(exiled(x, 'Bear').length + exiled(x, 'Walker').length, 2);
  end(x);
  assert.equal(x.plus(field(x, a, 'Bear')[0]), 1); assert.equal(x.o(field(x, a, 'Walker')[0]).counters.loyalty, 5);
});

test("Archenemy's Charm: each of its three modes", () => {
  const x = start(["Archenemy's Charm"]), { a, b } = x;
  const t = x.on(b, 'Walker'), m = x.on(a, 'Bear'), y = x.dead(a, 'Giant'), w = x.dead(a, 'Walker'), r = x.dead(a, 'Rock');
  x.play(a, "Archenemy's Charm", { modes: [0], targets: [t] }); assert.equal(exiled(x, 'Walker').length, 1);
  stops(x, () => x.play(a, "Archenemy's Charm", { modes: [1], targets: [r] }), /target/i);
  x.play(a, "Archenemy's Charm", { modes: [1], targets: [y, w] });
  assert.ok(['Giant', 'Walker'].every((n) => names(x, a, 'hand').includes(n)));
  nextTurn(x); nextTurn(x); main(x);
  x.play(a, "Archenemy's Charm", { modes: [2], targets: [m] });
  assert.equal(x.plus(m), 2); assert.ok(has(x, m, 'lifelink'));
});

test('Repulsive Mutation: counters first, so the price is your new greatest power', () => {
  const x = start(['Repulsive Mutation'], { lands: 9 }), { a, b, g } = x;
  const m = x.on(a, 'Bear');
  nextTurn(x); main(x);
  for (const u of [...g.zones.battlefield].filter((v) => x.o(v).controller === b.id).slice(0, 2)) x.o(u).tapped = true; // 7 left, 1 for the spell: 6
  const s = x.toHand(g, b.id, 'Elf Mite');
  g.act(b.id, { type: 'cast', uid: s });
  act(x, a, { type: 'cast', uid: x.toHand(g, a.id, 'Repulsive Mutation'), x: 3, targets: [m, g.zones.stack.at(-1)] });
  assert.equal(x.plus(m), 3);
  assert.match(g.choices[0].prompt, /pay \{5\}/); assert.equal(g.choices[0].pid, b.id);
  x.say('no');
  assert.equal(field(x, b, 'Elf Mite').length, 0);
  mainOf(x, a);
  x.play(a, 'Repulsive Mutation', { x: 1, targets: [m] }); // no spell is fine
  assert.equal(x.plus(m), 4);
});

test('Lazotep Plating: an Army, and hexproof for you and all you have', () => {
  const x = start(['Lazotep Plating']), { a, b, g } = x;
  const m = x.on(a, 'Bear');
  x.play(a, 'Lazotep Plating');
  const army = g.zones.battlefield.map((u) => x.o(u)).find((o) => o.token); assert.equal(x.plus(army.uid), 1);
  assert.ok(has(x, m, 'hexproof') && has(x, army.uid, 'hexproof'));
  stops(x, () => g.act(b.id, { type: 'cast', uid: x.toHand(g, b.id, 'Bolt'), targets: [a.id] }), /.+/);
});

test('Aura Mutation: as many Saprolings as the enchantment’s mana value', () => {
  const x = start(['Aura Mutation']), { a, b } = x;
  x.play(a, 'Aura Mutation', { targets: [x.on(b, 'Shrine')] });
  assert.equal(toks(x, 'Saproling').length, 3); assert.equal(field(x, b, 'Shrine').length, 0);
});

test('Raise the Past: every creature card of mana value 2 or less comes back', () => {
  const x = start(['Raise the Past']), { a, b } = x;
  for (const n of ['Bear', 'Captain', 'Giant', 'Rock']) x.dead(a, n);
  x.dead(b, 'Bear');
  x.play(a, 'Raise the Past');
  assert.equal(field(x, a, 'Bear').length, 1); assert.equal(field(x, a, 'Captain').length, 1); assert.equal(field(x, a, 'Giant').length, 0);
  assert.equal(x.mine(b, 'graveyard').length, 1);
});

test('Beacon of Immortality: doubles a life total and is shuffled away', () => {
  const x = start(['Beacon of Immortality']), { a, b } = x, n = life(x, b), u = x.toHand(x.g, a.id, 'Beacon of Immortality'), l = x.mine(a, 'library').length;
  act(x, a, { type: 'cast', uid: u, targets: [b.id] });
  assert.equal(life(x, b), 2 * n); assert.ok(!names(x, a, 'graveyard').includes('Beacon of Immortality')); assert.equal(x.mine(a, 'library').length, l + 1);
});

test("Lich-Knights' Conquest: that many creature cards return", () => {
  const x = start(["Lich-Knights' Conquest"]), { a, g } = x;
  const r = x.on(a, 'Rock'), s = x.on(a, 'Shrine'); x.on(a, 'Bear');
  for (const n of ['Giant', 'Four', 'Captain']) x.dead(a, n);
  x.play(a, "Lich-Knights' Conquest");
  assert.deepEqual(g.choices[0].options.map((o) => o.value).sort(), [r, s].sort());
  x.say(r, s);
  assert.equal(g.choices[0].min, 2); x.say(...['Giant', 'Four'].map((n) => only(x, n)[0].value));
  assert.equal(field(x, a, 'Giant').length + field(x, a, 'Four').length, 2); assert.equal(field(x, a, 'Rock').length, 0);
});

test('Wash Away: only spells not cast from hand, unless its cleave cost was paid', () => {
  const x = start(['Wash Away']), { a, b, g } = x;
  g.act(a.id, { type: 'cast', uid: x.toHand(g, a.id, 'Bear') });
  const w = x.toHand(g, b.id, 'Wash Away'), sp = g.zones.stack.at(-1);
  const f = castableFor(g, b.id)[w][0]; assert.equal(f.alts[0].alt, 'cleave'); assert.equal(f.alts[0].cost, '{1}{U}{U}');
  assert.deepEqual(stateFor(g, b.id).mana.castable[w][0].cleave.legal, [sp]);
  stops(x, () => g.act(b.id, { type: 'cast', uid: w, targets: [sp] }), /target/i);
  act(x, b, { type: 'cast', uid: w, alt: 'cleave', targets: [sp] });
  assert.equal(field(x, a, 'Bear').length, 0);
  const c = x.dead(a, 'Bear'); x.o(c).playableBy = { pid: a.id, turn: g.turn.number, fromGraveyard: true, paid: true };
  g.act(a.id, { type: 'cast', uid: c });
  act(x, b, { type: 'cast', uid: x.toHand(g, b.id, 'Wash Away'), targets: [g.zones.stack.at(-1)] });
  assert.equal(field(x, a, 'Bear').length, 0);
});

test('Savage Beating: only in your combat; entwined it does both', () => {
  const x = start(['Savage Beating'], { lands: 9 }), { a, b, g } = x;
  const m = x.on(a, 'Four'), u = x.toHand(g, a.id, 'Savage Beating');
  stops(x, () => g.act(a.id, { type: 'cast', uid: u, modes: [0] }), /only during combat/);
  const was = life(x, b);
  x.attack(a, [m], b); g.act(b.id, { type: 'declareBlockers' });
  const f = stateFor(g, a.id).mana.castable[u][0]; assert.equal(f.entwine, true); assert.equal(f.kicker.word, 'Entwine');
  stops(x, () => g.act(a.id, { type: 'cast', uid: u, modes: [0], kicked: true }), /2 different modes/);
  act(x, a, { type: 'cast', uid: u, modes: [0, 1], kicked: true });
  assert.ok(has(x, m, 'double strike') && !x.o(m).tapped);
  act(x, a, { type: 'nextStep' }); act(x, a, { type: 'nextStep' }); assert.equal(life(x, b), was - 8);
  assert.equal(g.turn.step, 'attackers'); // the additional combat
  g.act(a.id, { type: 'attack', uid: m, target: b.id }); act(x, a, { type: 'declareAttackers' }); x.hit(); assert.equal(life(x, b), was - 16);
  const t = x.on(b, 'Bear'); nextTurn(x); x.attack(b, [t], a);
  stops(x, () => g.act(a.id, { type: 'cast', uid: x.toHand(g, a.id, 'Savage Beating'), modes: [0] }), /on your turn/);
});

test('Tooth and Nail: one or the other, or both for {2} more', () => {
  const x = start(['Tooth and Nail'], { lands: 10 }), { a, g } = x;
  const u = x.toHand(g, a.id, 'Tooth and Nail');
  stops(x, () => g.act(a.id, { type: 'cast', uid: u, modes: [0, 1] }), /one mode/);
  act(x, a, { type: 'cast', uid: u, modes: [0, 1], kicked: true });
  const l = [only(x, 'Giant')[0].value, only(x, 'Four')[0].value]; x.say(...l);
  const c = g.choices[0]; x.say(...['Giant', 'Four'].map((n) => c.options.find((o) => o.label === n).value));
  assert.equal(field(x, a, 'Giant').length + field(x, a, 'Four').length, 2);
});

test('Comeuppance: combat damage goes back to the creatures, other damage to its source’s controller', () => {
  const x = start(['Comeuppance', 'Pinger']), { a, b, g } = x;
  const m = x.on(b, 'Four'), big = x.on(b, 'Giant'), w = x.on(a, 'Walker'), p = x.on(b, 'Pinger');
  nextTurn(x); const was = [life(x, a), life(x, b)], loyal = x.o(w).counters.loyalty;
  x.attack(b, [m], a);
  x.play(a, 'Comeuppance');
  x.hit();
  assert.equal(life(x, a), was[0]); assert.equal(field(x, b, 'Four').length, 0); // 4 damage to the 4/4
  step(x, 'main2');
  x.play(b, 'Bolt', { targets: [a.id] });
  assert.deepEqual([life(x, a), life(x, b)], [was[0], was[1] - 3]);
  x.play(b, 'Bolt', { targets: [w] });
  assert.equal(x.o(w).counters.loyalty, loyal); assert.equal(life(x, b), was[1] - 6);
  x.o(p).summoningSick = false; use(x, b, p, /1 damage/, { targets: [a.id] });
  assert.equal(field(x, b, 'Pinger').length, 0); assert.equal(life(x, b), was[1] - 6);
  x.play(a, 'Bolt', { targets: [a.id] }); assert.equal(life(x, a), was[0] - 3); // your own still hurts
  assert.ok(x.o(big));
});

test('Beseech the Queen: mana value up to your lands, paid with {B} or two mana a symbol', () => {
  const x = start(['Beseech the Queen', 'Vast'], { lands: 4 }), { a, g } = x;
  const u = x.toHand(g, a.id, 'Beseech the Queen');
  assert.equal(castableFor(g, a.id)[u][0].ok, true); // 3 black is enough
  act(x, a, { type: 'cast', uid: u });
  assert.ok(only(x, 'Four').length && !only(x, 'Giant').length && !only(x, 'Vast').length);
  pick(x, /^Four$/); assert.ok(names(x, a, 'hand').includes('Four'));
});

test('Peerless Recycling: one card, or two with the gift promised', () => {
  const x = start(['Peerless Recycling']), { a, b, g } = x;
  const p = x.dead(a, 'Bear'), q = x.dead(a, 'Rock'), r = x.dead(a, 'Forest Test'), i = x.dead(a, 'Peek');
  stops(x, () => x.play(a, 'Peerless Recycling', { targets: [i] }), /target/i);
  x.play(a, 'Peerless Recycling', { targets: [p] }); assert.ok(names(x, a, 'hand').includes('Bear'));
  const n = hand(x, b);
  x.play(a, 'Peerless Recycling', { kicked: true, targets: [q, r] });
  assert.ok(['Rock', 'Forest Test'].every((k) => names(x, a, 'hand').includes(k))); assert.equal(hand(x, b), n + 1); assert.ok(g);
});

test('Summer Bloom: three more lands this turn', () => {
  const x = start(['Summer Bloom']), { a, g } = x;
  x.play(a, 'Summer Bloom');
  for (let i = 0; i < 4; i++) act(x, a, { type: 'move', uid: x.toHand(g, a.id, 'Cave'), to: 'battlefield' });
  stops(x, () => g.act(a.id, { type: 'move', uid: x.toHand(g, a.id, 'Isle'), to: 'battlefield' }), /land/i);
});

// ---- creatures ----
test('Scythecat Cub: a counter, then on the second land double', () => {
  const x = start(['Scythecat Cub']), { a } = x;
  const u = x.on(a, 'Scythecat Cub');
  const land = () => { x.on(a, 'Cave'); if (x.g.choices.length) x.say(u); };
  put(x, u, 2); land(); assert.equal(x.plus(u), 3);
  land(); assert.equal(x.plus(u), 6);
  land(); assert.equal(x.plus(u), 7);
});

test('Ygra, Eater of All: every other creature is a Food, to eat or to feed her', () => {
  const x = start(['Ygra, Eater of All']), { a, b, g } = x;
  const y = x.on(a, 'Ygra, Eater of All'), m = x.on(a, 'Bear'), t = x.on(b, 'Giant');
  assert.match(x.ch(t).type, /Artifact.*Creature|Creature.*Artifact/); assert.match(x.ch(t).type, /Food/); assert.ok(!/Food/.test(x.ch(y).type));
  x.o(m).summoningSick = false; const was = life(x, a);
  use(x, a, m, /gain 3 life/);
  assert.equal(life(x, a), was + 3); assert.equal(x.plus(y), 2);
  kill(x, b, t); assert.equal(x.plus(y), 4);
  kill(x, a, x.on(a, 'Rock')); assert.equal(x.plus(y), 4);
  const f = x.on(b, 'Bear'); nextTurn(x); main(x);
  act(x, b, { type: 'cast', uid: x.toHand(g, b.id, 'Zap'), targets: [y] }); // ward: a creature is a Food to give up
  assert.match(g.choices[0].prompt, /sacrifice a Food/); x.say('pay'); if (g.choices.length) x.say(f);
  assert.equal(field(x, b, 'Bear').length, 0); assert.equal(x.o(y).damage, 3);
});

test('Sire of Stagnation: their land costs them two cards and draws you two', () => {
  const x = start(['Sire of Stagnation']), { a, b } = x;
  x.on(a, 'Sire of Stagnation'); const n = hand(x, a), l = x.mine(b, 'library').length;
  x.on(b, 'Cave'); assert.equal(hand(x, a), n + 2); assert.ok(x.mine(b, 'library').length <= l - 2); assert.equal(x.g.zones.exile.length, 2);
  x.on(a, 'Cave'); assert.equal(hand(x, a), n + 2);
});

test('Rakdos, Patron of Chaos: two permanents, or two cards for you', () => {
  const x = start(['Rakdos, Patron of Chaos']), { a, b, g } = x;
  x.on(a, 'Rakdos, Patron of Chaos'); const r = x.on(b, 'Rock'), m = x.on(b, 'Bear'); x.on(b, 'Shrine');
  const n = hand(x, a);
  end(x); assert.equal(g.choices[0].pid, b.id); pick(x, /Sacrifice two/); x.say(r, m);
  assert.equal(hand(x, a), n); assert.equal(field(x, b, 'Rock').length + field(x, b, 'Bear').length, 0);
  mainOf(x, a); const k = hand(x, a); end(x); assert.equal(g.choices.length, 0); // one left: nothing to choose
  assert.equal(hand(x, a), k + 2);
});

test('Outcaster Trailblazer: a mana as it enters, and a card for each big creature', () => {
  const x = start(['Outcaster Trailblazer']), { a, g } = x;
  x.put(g, a.id, 'Outcaster Trailblazer'); x.s(); pick(x, /\{U\}/);
  assert.deepEqual(pool(x, a), { U: 1 });
  const n = hand(x, a); x.on(a, 'Four'); assert.equal(hand(x, a), n + 1); x.on(a, 'Bear'); assert.equal(hand(x, a), n + 1);
});

test('Venerated Rotpriest: poison whenever a spell targets your creature', () => {
  const x = start(['Venerated Rotpriest']), { a, b } = x;
  const u = x.on(a, 'Venerated Rotpriest'), m = x.on(a, 'Four'), t = x.on(b, 'Four');
  x.play(a, 'Bulk', { targets: [m] }); assert.equal(poison(x, b), 1);
  x.play(a, 'Bulk', { targets: [u] }); assert.equal(poison(x, b), 2);
  x.play(a, 'Bulk', { targets: [t] }); assert.equal(poison(x, b), 2);
  x.fight(a, [u], b); assert.equal(poison(x, b), 3); // toxic 1
});

test('Reyav, Master Smith: double strike for the enchanted or equipped, himself too', () => {
  const x = start(['Reyav, Master Smith']), { a, b } = x;
  const r = x.on(a, 'Reyav, Master Smith'), m = x.on(a, 'Bear'), plain = x.on(a, 'Four'), e = x.on(a, 'Blade'), f = x.on(a, 'Blade');
  x.o(e).attachedTo = m; x.o(f).attachedTo = r;
  x.attack(a, [m, r, plain], b);
  assert.ok(has(x, m, 'double strike') && has(x, r, 'double strike') && !has(x, plain, 'double strike'));
});

test("Tishana's Tidebinder: counters an ability, and its permanent has none while it stays", () => {
  const x = start(["Tishana's Tidebinder", 'Pinger']), { a, b, g } = x;
  const p = x.on(b, 'Pinger'), t = x.on(b, 'Tome'), was = life(x, a); x.o(p).summoningSick = false;
  g.act(b.id, { type: 'activate', uid: p, index: 0, targets: [a.id] });
  const ab = g.zones.stack.at(-1);
  x.put(g, a.id, "Tishana's Tidebinder"); x.s(); if (g.choices.length) x.say(ab);
  assert.equal(life(x, a), was); assert.ok(lostAbilities(g).has(p)); assert.ok(!lostAbilities(g).has(t));
  x.o(p).tapped = false; assert.ok(!cantAttack(g, x.o(p), a.id)); // it can still attack
  kill(x, a, field(x, a, "Tishana's Tidebinder")[0]); assert.ok(!lostAbilities(g).has(p));
});

test('Jodah, the Unifier: a legend from hand finds a smaller one', () => {
  const x = start(['Jodah, the Unifier', 'Hero'], { lands: 10 }), { a, g } = x;
  const j = x.on(a, 'Jodah, the Unifier'); assert.deepEqual(pt(x, j), [6, 6]);
  top(x, a, 'Captain'); top(x, a, 'Hero'); top(x, a, 'Giant'); // the Hero isn't lesser than a Hero
  const u = x.toHand(g, a.id, 'Hero'), n = x.mine(a, 'library').length;
  act(x, a, { type: 'cast', uid: u });
  pick(x, /Captain/); x.s();
  assert.equal(field(x, a, 'Captain').length, 1); assert.equal(field(x, a, 'Hero').length, 1);
  assert.equal(x.mine(a, 'library').length, n - 1); assert.equal(g.zones.exile.length, 0);
  assert.deepEqual(pt(x, j), [8, 8]);
});

test('Lurrus of the Dream-Den: a cheap permanent spell from the graveyard each of your turns', () => {
  const x = start(['Lurrus of the Dream-Den']), { a, g } = x;
  x.on(a, 'Lurrus of the Dream-Den'); const m = x.dead(a, 'Bear'), r = x.dead(a, 'Rock'), b4 = x.dead(a, 'Four');
  assert.ok(castableFor(g, a.id)[m] && !castableFor(g, a.id)[b4]);
  act(x, a, { type: 'cast', uid: m }); assert.equal(field(x, a, 'Bear').length, 1);
  assert.ok(!castableFor(g, a.id)[r]);
  nextTurn(x); main(x); assert.ok(!castableFor(g, a.id)[r]); nextTurn(x); main(x); assert.ok(castableFor(g, a.id)[r]);
});

test('Orcish Lumberjack: a Forest for three red or green', () => {
  const x = start(['Orcish Lumberjack'], { lands: 0 }), { a } = x;
  const u = x.on(a, 'Orcish Lumberjack'), f = x.on(a, 'Forest Test'); x.o(u).summoningSick = false;
  use(x, a, u, /Forest/, { sacrifice: f });
  assert.equal(x.g.choices[0].options.length, 4); pick(x, /\{R\}\{R\}\{G\}/);
  assert.deepEqual(pool(x, a), { R: 2, G: 1 }); assert.equal(field(x, a, 'Forest Test').length, 0);
});

test('Geode Rager: a land goads all the creatures of a player', () => {
  const x = start(['Geode Rager']), { a, b, g } = x;
  const u = x.on(a, 'Geode Rager'), m = x.on(b, 'Bear'), n = x.on(b, 'Four');
  x.on(a, 'Cave'); if (g.choices.length) x.say(b.id);
  assert.ok([m, n].every((v) => goadersOf(g, x.o(v)).includes(a.id)) && !goadersOf(g, x.o(u)).length);
});

test('Celestine, the Living Saint: brings back what the life you gained covers', () => {
  const x = start(['Celestine, the Living Saint', 'Big Mend']), { a, g } = x;
  x.on(a, 'Celestine, the Living Saint'); const c = x.dead(a, 'Four'); x.dead(a, 'Giant');
  end(x); assert.equal(field(x, a, 'Four').length, 0);
  mainOf(x, a); x.play(a, 'Mend'); x.dead(a, 'Bear'); end(x);
  if (g.choices.length) x.say(only(x, 'Bear')[0].value);
  assert.equal(field(x, a, 'Bear').length, 1); assert.equal(x.o(c).zone, 'graveyard');
});

test('Kuja: Wizards that ping, and with four of them he transforms and they hit twice as hard', () => {
  const x = start(['Kuja, Genome Sorcerer // Trance Kuja, Fate Defied']), { a, b } = x;
  const k = x.on(a, 'Kuja, Genome Sorcerer // Trance Kuja, Fate Defied');
  end(x); const [w] = toks(x, 'Wizard'); assert.ok(w.tapped); assert.equal(x.o(k).face || 0, 0);
  mainOf(x, a); let was = life(x, b); x.play(a, 'Study'); assert.equal(life(x, b), was - 1);
  x.on(a, 'Mage'); end(x);
  assert.equal(x.ch(k).name, 'Trance Kuja, Fate Defied'); // Kuja, two tokens and a Mage
  mainOf(x, a); was = life(x, b); x.play(a, 'Study'); assert.equal(life(x, b), was - 4);
  const now = life(x, b); x.fight(a, [k], b); assert.equal(life(x, b), now - 8);
});

test('Ratadrabik of Urborg: a fallen legend returns as a 2/2 Zombie token', () => {
  const x = start(['Ratadrabik of Urborg', 'Hero']), { a, b } = x;
  x.on(a, 'Ratadrabik of Urborg');
  kill(x, a, x.on(a, 'Hero'));
  const [t] = toks(x, 'Hero'); assert.deepEqual(pt(x, t.uid), [2, 2]);
  assert.ok(!/Legendary/.test(x.ch(t.uid).type) && /Human Wizard/.test(x.ch(t.uid).type) && /Zombie/.test(x.ch(t.uid).type));
  assert.deepEqual([...x.ch(t.uid).colors].sort(), ['B', 'W']); assert.ok(has(x, t.uid, 'vigilance'));
  kill(x, a, t.uid); kill(x, a, x.on(a, 'Bear')); kill(x, b, x.on(b, 'Hero')); assert.equal(toks(x, 'Hero').length, 0);
});

test('Gleeful Arsonist: its power to whoever casts a noncreature spell; undying', () => {
  const x = start(['Gleeful Arsonist']), { a, b } = x;
  const u = x.on(a, 'Gleeful Arsonist'); put(x, u, 1); const was = life(x, b);
  nextTurn(x); main(x); x.play(b, 'Study'); assert.equal(life(x, b), was - 2);
  x.play(b, 'Bear'); assert.equal(life(x, b), was - 2);
  kill(x, a, x.on(a, 'Gleeful Arsonist')); assert.equal(field(x, a, 'Gleeful Arsonist').length, 2);
});

test('Shoreline Looter: draws, then discards unless the graveyard has seven', () => {
  const x = start(['Shoreline Looter']), { a, b, g } = x;
  const u = x.on(a, 'Shoreline Looter'), m = x.on(b, 'Bear');
  x.attack(a, [u], b, []); const n = hand(x, a); x.hit(); assert.ok(x.o(m));
  assert.ok(g.choices.length); x.say(g.choices[0].options[0].value); assert.equal(hand(x, a), n);
  mainOf(x, a); for (let i = x.mine(a, 'graveyard').length; i < 7; i++) x.dead(a, ['Rock', 'Giant', 'Cave'][i % 3]);
  const k = hand(x, a); x.fight(a, [u], b); assert.equal(g.choices.length, 0); assert.equal(hand(x, a), k + 1);
});

test('Inquisitive Glimmer: enchantments and doors for {1} less', () => {
  const x = start(['Inquisitive Glimmer', 'Charred Foyer // Warped Space'], { lands: 5 }), { a, g } = x;
  x.on(a, 'Inquisitive Glimmer'); const s = x.toHand(g, a.id, 'Shrine');
  assert.equal(castableFor(g, a.id)[s][0].cost, '{1}{W}');
  const r = x.put(g, a.id, 'Charred Foyer // Warped Space'); x.s();
  use(x, a, r, /Unlock Warped Space/); // {4}{R}{R}, with five lands
  assert.ok(x.o(r).doors.includes(1));
});

test('Sidisi, Undead Vizier: exploit a creature for any card', () => {
  const x = start(['Sidisi, Undead Vizier']), { a, g } = x;
  const m = x.on(a, 'Bear');
  x.put(g, a.id, 'Sidisi, Undead Vizier'); x.s(); x.say(m); pick(x, /^Giant$/);
  assert.ok(names(x, a, 'hand').includes('Giant')); assert.equal(field(x, a, 'Bear').length, 0);
  x.on(a, 'Bear'); x.put(g, a.id, 'Sidisi, Undead Vizier'); x.s();
  while (/legend/i.test(g.choices[0]?.prompt || '')) x.say(g.choices[0].options[0].value);
  x.say(); assert.equal(g.choices.length, 0); assert.equal(field(x, a, 'Bear').length, 1);
});

test('Metamorphosis Fanatic: a creature back with a lifelink counter; miracle {1}{B}', () => {
  const x = start(['Metamorphosis Fanatic']), { a, g } = x;
  const c = x.dead(a, 'Four');
  x.put(g, a.id, 'Metamorphosis Fanatic'); x.s(); if (g.choices.length) x.say(c);
  const f = field(x, a, 'Four')[0]; assert.equal(x.o(f).counters.lifelink, 1); assert.ok(has(x, f, 'lifelink'));
  const u = x.toHand(g, a.id, 'Metamorphosis Fanatic'); x.o(u).miracle = g.turn.number;
  assert.equal(castableFor(g, a.id)[u][0].alts.find((y) => y.alt === 'miracle').cost, '{1}{B}');
});

test('Oswald Fiddlebender: an artifact for one of mana value one more', () => {
  const x = start(['Oswald Fiddlebender']), { a, g } = x;
  const u = x.on(a, 'Oswald Fiddlebender'), r = x.on(a, 'Rock'); x.o(u).summoningSick = false;
  use(x, a, u, /artifact card/, { sacrifice: r });
  assert.ok(g.choices[0].options.every((o) => ['Tome', 'Golem'].includes(o.label))); pick(x, /Tome/);
  assert.equal(field(x, a, 'Tome').length, 1); assert.equal(field(x, a, 'Rock').length, 0);
});

test('Stormtide Leviathan: lands are Islands, and only flyers and islandwalkers attack', () => {
  const x = start(['Stormtide Leviathan', 'Kraken']), { a, b, g } = x;
  const s = x.on(a, 'Stormtide Leviathan'), m = x.on(a, 'Bear'), f = x.on(a, 'Flier'), k = x.on(a, 'Kraken'), l = x.on(b, 'Cave');
  for (const u of [s, m, f, k]) x.o(u).summoningSick = false;
  assert.match(x.ch(l).type, /Island/);
  assert.ok(cantAttack(g, x.o(m), b.id) && !cantAttack(g, x.o(f), b.id) && !cantAttack(g, x.o(k), b.id) && !cantAttack(g, x.o(s), b.id));
});

test("Biomancer's Familiar: cheaper abilities, and a creature that adapts again", () => {
  const x = start(["Biomancer's Familiar", 'Grower'], { lands: 2 }), { a } = x;
  const f = x.on(a, "Biomancer's Familiar"), m = x.on(a, 'Grower'); x.o(f).summoningSick = false;
  use(x, a, m, /Adapt/); assert.equal(x.plus(m), 2); // {2}{G} for {G}
  use(x, a, f, /adapts/, { targets: [m] });
  use(x, a, m, /Adapt/); assert.equal(x.plus(m), 4);
  mainOf(x, a); use(x, a, m, /Adapt/); assert.equal(x.plus(m), 4);
});

test('Gisa, Glorious Resurrector: their dead are exiled, then rise for you with decayed', () => {
  const x = start(['Gisa, Glorious Resurrector']), { a, b } = x;
  x.on(a, 'Gisa, Glorious Resurrector');
  kill(x, b, x.on(b, 'Giant')); assert.equal(exiled(x, 'Giant').length, 1);
  kill(x, a, x.on(a, 'Bear')); assert.ok(names(x, a, 'graveyard').includes('Bear'));
  nextTurn(x); assert.equal(field(x, a, 'Giant').length, 0);
  mainOf(x, a);
  const [t] = field(x, a, 'Giant'); assert.ok(has(x, t, 'decayed')); assert.equal(x.o(t).owner, b.id);
  x.o(t).summoningSick = false; x.fight(a, [t], b); step(x, 'main2'); assert.equal(field(x, a, 'Giant').length, 0);
});

test('Persistent Constrictor: each opponent’s upkeep costs them a life and shrinks a creature', () => {
  const x = start(['Persistent Constrictor']), { a, b, g } = x;
  const u = x.on(a, 'Persistent Constrictor'), m = x.on(b, 'Four'), mine = x.on(a, 'Four'), was = life(x, b);
  do { if (!g.priority) g.act(g.turn.active, { type: 'nextStep' }); x.s(); } while (g.turn.active === a.id && !g.choices.length);
  step(x, 'upkeep'); x.s();
  if (g.choices.length) { assert.ok(g.choices[0].options.every((o) => o.value !== mine)); x.say(m); }
  assert.equal(life(x, b), was - 1); assert.equal(x.o(m).counters['-1/-1'], 1);
  kill(x, a, u); const [p] = field(x, a, 'Persistent Constrictor'); assert.equal(x.o(p).counters['-1/-1'], 1);
});

// ---- artifacts ----
test('Cloudstone Curio: another permanent that shares a type goes back to hand', () => {
  const x = start(['Cloudstone Curio']), { a, g } = x;
  const c = x.on(a, 'Cloudstone Curio'), m = x.on(a, 'Bear'); assert.equal(g.choices.length, 0);
  const s = x.on(a, 'Shrine'); assert.equal(g.choices.length, 0);
  x.put(g, a.id, 'Giant'); x.s();
  assert.deepEqual(g.choices[0].options.map((o) => o.value), [m]); x.say(m); assert.ok(names(x, a, 'hand').includes('Bear'));
  x.put(g, a.id, 'Golem'); x.s(); assert.equal(g.choices.length, 0); // an artifact creature
  assert.ok(x.o(c) && x.o(s));
});

test('Sword of War and Peace: their hand hurts them, yours heals you', () => {
  const x = start(['Sword of War and Peace']), { a, b } = x;
  const s = x.on(a, 'Sword of War and Peace'), m = x.on(a, 'Bear'); x.o(s).attachedTo = m;
  empty(x, a); empty(x, b);
  x.attack(a, [m], b);
  for (const n of ['Rock', 'Giant', 'Peek']) x.toHand(x.g, b.id, n); for (const n of ['Rock', 'Giant']) x.toHand(x.g, a.id, n);
  const was = [life(x, a), life(x, b)], n = [hand(x, a), hand(x, b)];
  x.hit(); assert.deepEqual([life(x, a), life(x, b)], [was[0] + n[0], was[1] - 4 - n[1]]);
  assert.ok(has(x, m, 'protection from red') && has(x, m, 'protection from white'));
});

test('Gathering Stone: the chosen type costs {1} less, and may come off the top', () => {
  const x = start(['Gathering Stone'], { lands: 5 }), { a, g } = x;
  top(x, a, 'Giant');
  act(x, a, { type: 'cast', uid: x.toHand(g, a.id, 'Gathering Stone'), chooseType: 'Giant' });
  pick(x, /into your hand/);
  const u = x.mine(a, 'hand').find((v) => g.cardName(x.o(v)) === 'Giant'); assert.ok(u);
  assert.equal(castableFor(g, a.id)[u]?.[0].cost, '{3}{R}');
  const f = x.toHand(g, a.id, 'Four'); assert.equal(castableFor(g, a.id)[f][0].cost, '{3}{G}');
  const r = top(x, a, 'Rock'); do { nextTurn(x); } while (g.turn.active !== a.id);
  if (!g.choices.length) step(x, 'main1');
  assert.ok(!g.choices[0].options.some((o) => /hand/.test(o.label))); pick(x, /graveyard/);
  assert.ok(names(x, a, 'graveyard').includes('Rock') && r);
});

test('Genesis Chamber: a Myr for whoever’s nontoken creature entered, while it is untapped', () => {
  const x = start(['Genesis Chamber']), { a, b } = x;
  const c = x.on(a, 'Genesis Chamber');
  x.on(b, 'Bear'); assert.deepEqual(toks(x, 'Myr').map((o) => o.controller), [b.id]);
  x.on(a, 'Bear'); assert.equal(toks(x, 'Myr').length, 2);
  x.o(c).tapped = true; x.on(a, 'Bear'); assert.equal(toks(x, 'Myr').length, 2);
});

test('Tablet of Discovery: the milled card may be played, and {R}{R} is for instants and sorceries', () => {
  const x = start(['Tablet of Discovery'], { lands: 1 }), { a, g } = x;
  top(x, a, 'Elf Mite'); const u = x.on(a, 'Tablet of Discovery'), y = x.mine(a, 'graveyard').at(-1);
  act(x, a, { type: 'cast', uid: y }); assert.equal(field(x, a, 'Elf Mite').length, 1);
  const w = x.toHand(g, a.id, 'Night'), c = x.toHand(g, a.id, 'Captain');
  const src = manaSources(g, a.id).filter((s) => s.uid === u);
  assert.equal(sourcesFor(g, src, { type: 'Sorcery' })[0].units.length, 2); assert.equal(sourcesFor(g, src, { type: 'Creature' })[0].units.length, 1);
  assert.ok(w && c);
  top(x, a, 'Cave'); x.on(a, 'Tablet of Discovery'); const l = x.mine(a, 'graveyard').at(-1);
  act(x, a, { type: 'move', uid: l, to: 'battlefield', play: true }); assert.equal(field(x, a, 'Cave').length, 1);
});

test("Pyromancer's Goggles: a red instant or sorcery paid with its mana is copied", () => {
  const x = start(["Pyromancer's Goggles"], { lands: 0 }), { a, b, g } = x;
  const u = x.on(a, "Pyromancer's Goggles"), was = life(x, b);
  x.play(a, 'Bolt', { targets: [b.id] }); while (g.choices.length) x.say(b.id);
  assert.equal(life(x, b), was - 6);
  x.o(u).tapped = false; x.play(a, 'Bear'); assert.equal(field(x, a, 'Bear').length, 1);
});

test("Magewright's Stone: untaps a creature with a tap ability", () => {
  const x = start(["Magewright's Stone", 'Pinger', 'Tapper']), { a } = x;
  const s = x.on(a, "Magewright's Stone"), p = x.on(a, 'Pinger'), t = x.on(a, 'Tapper'), m = x.on(a, 'Bear');
  for (const u of [p, t, m]) x.o(u).tapped = true;
  stops(x, () => use(x, a, s, /Untap/, { targets: [m] }), /target/i);
  use(x, a, s, /Untap/, { targets: [p] }); assert.equal(x.o(p).tapped, false);
  x.o(s).tapped = false; use(x, a, s, /Untap/, { targets: [t] }); assert.equal(x.o(t).tapped, false);
});

test('Vorpal Sword: once its ability resolves, a hit ends the game for that player', () => {
  const x = start(['Vorpal Sword'], { n: 3 }), { a, b, g } = x;
  const s = x.on(a, 'Vorpal Sword'), m = x.on(a, 'Bear'); x.o(s).attachedTo = m;
  x.fight(a, [m], b); assert.ok(!g.playerById(b.id).lost); assert.equal(pt(x, m)[0], 4);
  mainOf(x, a); use(x, a, s, /loses the game/); x.fight(a, [m], b);
  assert.ok(g.playerById(b.id).lost);
});

test("Peter Parker's Camera: a film counter copies an ability", () => {
  const x = start(["Peter Parker's Camera"]), { a, g } = x;
  const u = x.on(a, "Peter Parker's Camera"), t = x.on(a, 'Tome'), n = hand(x, a);
  assert.equal(x.o(u).counters.film, 3);
  g.act(a.id, { type: 'activate', uid: t, index: 0 });
  use(x, a, u, /Copy target/, { targets: [g.zones.stack.at(-1)] });
  assert.equal(hand(x, a), n + 2); assert.equal(x.o(u).counters.film, 2);
});

test('Library of Leng: a card an effect discards may go on top instead', () => {
  const x = start(['Library of Leng', 'Wheel', 'Peer']), { a, b, g } = x;
  x.on(a, 'Library of Leng'); empty(x, a);
  const u = x.toHand(g, a.id, 'Giant'); x.toHand(g, a.id, 'Rock');
  x.play(a, 'Oops'); x.say(u); assert.match(g.choices[0].prompt, /Library of Leng/); pick(x, /Giant/);
  assert.equal(names(x, a, 'library')[0], 'Giant'); assert.ok(!names(x, a, 'graveyard').includes('Giant'));
  x.play(a, 'Oops'); x.say(); assert.ok(names(x, a, 'graveyard').includes('Rock')); // the only card left, kept in the graveyard
  // a wheel: what goes on top is drawn again
  empty(x, a); const w = x.toHand(g, a.id, 'Wheel'); x.toHand(g, a.id, 'Four'); x.toHand(g, a.id, 'Shrine');
  act(x, a, { type: 'cast', uid: w }); pick(x, /Four/);
  assert.equal(g.choices.length, 0); assert.ok(names(x, a, 'hand').includes('Four')); assert.ok(names(x, a, 'graveyard').includes('Shrine')); assert.equal(hand(x, a), 7);
  // a card an opponent picks
  nextTurn(x); main(x); empty(x, a); const c = x.toHand(g, a.id, 'Charm');
  x.play(b, 'Peer', { targets: [a.id] }); if (g.choices[0]?.pid === b.id) x.say(c);
  pick(x, /Charm/); assert.equal(names(x, a, 'library')[0], 'Charm');
});

test("Umezawa's Jitte: two counters a hit, and three ways to use them", () => {
  const x = start(["Umezawa's Jitte"]), { a, b } = x;
  const j = x.on(a, "Umezawa's Jitte"), m = x.on(a, 'Bear'), w = x.on(b, 'Elf Mite'); x.o(j).attachedTo = m;
  x.fight(a, [m], b); assert.equal(x.o(j).counters.charge, 2);
  const was = life(x, a);
  use(x, a, j, /\+2\/\+2/); assert.deepEqual(pt(x, m), [4, 4]);
  use(x, a, j, /-1\/-1/, { targets: [w] }); assert.equal(field(x, b, 'Elf Mite').length, 0);
  stops(x, () => use(x, a, j, /gain 2 life/), /counter/i);
  put(x, j, 1, 'charge'); use(x, a, j, /gain 2 life/); assert.equal(life(x, a), was + 2);
});

// ---- enchantments ----
test('Court of Cunning: ten cards while you are the monarch, else two', () => {
  const x = start(['Court of Cunning']), { a, b, g } = x;
  x.on(a, 'Court of Cunning'); assert.equal(g.monarch, a.id);
  const upkeep = () => { do nextTurn(x); while (g.turn.active !== a.id); };
  for (const [who, k] of [[a.id, 10], [b.id, 2]]) {
    g.monarch = who; const n = x.mine(b, 'graveyard').length;
    for (let i = 0; i < 90 && !(g.choices.length && g.turn.active === a.id && g.turn.step === 'upkeep'); i++) { if (g.choices.length) x.say(...g.choices[0].options.slice(0, g.choices[0].min).map((o) => o.value)); else if (!g.priority) { while (g.turn.step === 'cleanup' && x.g.zones.byPlayer[g.turn.active].hand.length > 7) { const p = g.turn.active; moveObject(g, x.o(g.zones.byPlayer[p].hand[0]), 'library', { by: null, quiet: true, index: -1 }); } g.act(g.turn.active, { type: 'nextStep' }); } x.s(); }
    x.say(b.id); assert.equal(x.mine(b, 'graveyard').length, n + k); main(x); step(x, 'end');
  }
  assert.ok(upkeep);
});

test('Brokers Ascendancy: a counter on each creature and planeswalker of yours', () => {
  const x = start(['Brokers Ascendancy']), { a, b } = x;
  x.on(a, 'Brokers Ascendancy'); const m = x.on(a, 'Bear'), w = x.on(a, 'Walker'), t = x.on(b, 'Bear'), n = x.o(w).counters.loyalty;
  end(x); assert.equal(x.plus(m), 1); assert.equal(x.o(w).counters.loyalty, n + 1); assert.equal(x.plus(t), 0);
});

test('Double Vision: the first instant or sorcery each turn is copied', () => {
  const x = start(['Double Vision']), { a } = x;
  x.on(a, 'Double Vision'); const s = x.toHand(x.g, a.id, 'Study'), t = x.toHand(x.g, a.id, 'Night'), n = hand(x, a);
  act(x, a, { type: 'cast', uid: s }); assert.equal(hand(x, a), n + 3);
  act(x, a, { type: 'cast', uid: t }); assert.equal(hand(x, a), n + 3);
});

test('Paradox Haze: the enchanted player has two upkeeps', () => {
  const x = start(['Paradox Haze', 'Persistent Constrictor']), { a, b, g } = x;
  act(x, a, { type: 'cast', uid: x.toHand(g, a.id, 'Paradox Haze'), targets: [b.id] });
  assert.equal(x.o(field(x, a, 'Paradox Haze')[0]).enchantedPlayer, b.id);
  x.on(a, 'Persistent Constrictor'); const was = life(x, b);
  nextTurn(x); main(x); assert.equal(g.turn.active, b.id); assert.equal(g.turn.upkeeps, 2); assert.equal(life(x, b), was - 2);
  nextTurn(x); main(x); assert.equal(g.turn.upkeeps, 1);
});

test('Khalni Heart Expedition: three quest counters for two basics', () => {
  const x = start(['Khalni Heart Expedition']), { a, g } = x;
  const u = x.on(a, 'Khalni Heart Expedition');
  for (let i = 0; i < 3; i++) { x.on(a, 'Cave'); if (g.choices.length) x.say('yes'); }
  assert.equal(x.o(u).counters.quest, 3);
  use(x, a, u, /two basic/); x.say(only(x, 'Isle')[0].value, only(x, 'Forest Test')[0].value);
  assert.ok(x.o(field(x, a, 'Isle')[0]).tapped && field(x, a, 'Forest Test').length === 1); assert.equal(field(x, a, 'Khalni Heart Expedition').length, 0);
});

test('Struggle for Project Purity: cards for everyone, or rads for attackers', () => {
  const x = start(['Struggle for Project Purity']), { a, b, g } = x;
  const bro = x.put(g, a.id, 'Struggle for Project Purity'); x.s(); pick(x, /Brotherhood/);
  nextTurn(x); main(x); const n = [hand(x, a), hand(x, b)];
  do nextTurn(x); while (g.turn.active !== a.id); main(x);
  assert.ok(hand(x, a) >= n[0] + 2 && hand(x, b) >= 1); // one for the card drawn this way, one for the turn
  kill(x, a, bro); x.put(g, a.id, 'Struggle for Project Purity'); x.s(); pick(x, /Enclave/);
  const m = [x.on(b, 'Bear'), x.on(b, 'Four')]; nextTurn(x);
  x.attack(b, m, a); assert.equal(g.playerById(b.id).counters.rad, 4);
});

test("Kozilek's Unsealing: two Spawn for a middling creature, three cards for a big one", () => {
  const x = start(["Kozilek's Unsealing", 'Vast']), { a, g } = x;
  x.on(a, "Kozilek's Unsealing");
  x.play(a, 'Bear'); assert.equal(toks(x, 'Eldrazi Spawn').length, 0);
  x.play(a, 'Four'); const sp = toks(x, 'Eldrazi Spawn'); assert.equal(sp.length, 2);
  use(x, a, sp[0].uid, /Add \{C\}/); assert.equal(toks(x, 'Eldrazi Spawn').length, 1);
  nextTurn(x); nextTurn(x); main(x); const u = x.toHand(g, a.id, 'Vast'), n = hand(x, a);
  act(x, a, { type: 'cast', uid: u }); assert.equal(hand(x, a), n + 2);
});

test('Sulfuric Vortex: 2 damage each upkeep and no life gained', () => {
  const x = start(['Sulfuric Vortex']), { a, b } = x;
  x.on(a, 'Sulfuric Vortex'); const was = [life(x, a), life(x, b)];
  x.play(a, 'Mend'); assert.equal(life(x, a), was[0]);
  nextTurn(x); main(x); assert.equal(life(x, b), was[1] - 2); nextTurn(x); main(x); assert.equal(life(x, a), was[0] - 2);
});

test('Charred Foyer // Warped Space: a card each upkeep, and once a turn one from exile is free', () => {
  const x = start(['Charred Foyer // Warped Space']), { a, g } = x;
  const r = x.toHand(g, a.id, 'Charred Foyer // Warped Space'); act(x, a, { type: 'cast', uid: r, face: 0 });
  const u = field(x, a, 'Charred Foyer')[0] ?? g.zones.battlefield.at(-1);
  nextTurn(x); top(x, a, 'Giant'); nextTurn(x); main(x);
  const c = exiled(x, 'Giant')[0]; assert.ok(c);
  assert.ok(!castableFor(g, a.id)[c][0].alts?.length);
  use(x, a, u, /Unlock Warped Space/); // six of the eight lands
  const f = castableFor(g, a.id)[c][0]; assert.equal(f.alts[0].cost, '{0}'); assert.equal(f.alts[0].ok, true);
  act(x, a, { type: 'cast', uid: c, alt: 'free' }); assert.equal(field(x, a, 'Giant').length, 1);
  const d = moveObject(g, x.o(x.toHand(g, a.id, 'Bear')), 'exile', { by: null }).obj; d.playableBy = { pid: a.id, turn: g.turn.number };
  assert.ok(!castableFor(g, a.id)[d.uid][0].alts?.length); // once each turn
});

test('Impostor Syndrome: the creature that hit is copied, without being legendary', () => {
  const x = start(['Impostor Syndrome']), { a, b } = x;
  x.on(a, 'Impostor Syndrome'); const c = x.on(a, 'Captain');
  x.fight(a, [c], b); const [t] = toks(x, 'Captain'); assert.ok(!/Legendary/.test(x.ch(t.uid).type)); assert.equal(field(x, a, 'Captain').length, 2);
  mainOf(x, a); x.fight(a, [t.uid], b); assert.equal(toks(x, 'Captain').length, 1);
});

test('Fraying Sanity: mills again as many as went to the graveyard this turn', () => {
  const x = start(['Fraying Sanity']), { a, b, g } = x;
  act(x, a, { type: 'cast', uid: x.toHand(g, a.id, 'Fraying Sanity'), targets: [b.id] });
  for (let i = 0; i < 3; i++) x.dead(b, 'Rock');
  const n = x.mine(b, 'graveyard').length, mine = x.mine(a, 'graveyard').length;
  end(x); assert.equal(x.mine(b, 'graveyard').length, n + 3); assert.equal(x.mine(a, 'graveyard').length, mine);
  nextTurn(x); main(x); const k = x.mine(b, 'graveyard').length; end(x); assert.equal(x.mine(b, 'graveyard').length, k); // nothing this turn
});

test('Hollowmurk Siege: Sultai draws for counters, Abzan gives them', () => {
  const x = start(['Hollowmurk Siege']), { a, b, g } = x;
  const s = x.put(g, a.id, 'Hollowmurk Siege'); x.s(); pick(x, /Sultai/);
  const m = x.on(a, 'Bear'), t = x.on(b, 'Bear');
  const grow = (u, k) => { const c = x.toHand(g, a.id, 'Bulk'), n = hand(x, a); act(x, a, { type: 'cast', uid: c, targets: [u] }); assert.equal(hand(x, a), n - 1 + k); };
  grow(t, 0); grow(m, 1); grow(m, 0); // once each turn
  mainOf(x, a); grow(m, 1);
  kill(x, a, s); mainOf(x, a); x.put(g, a.id, 'Hollowmurk Siege'); x.s(); pick(x, /Abzan/);
  const was = x.plus(m); x.attack(a, [m], b); if (g.choices.length) x.say(m);
  assert.equal(x.plus(m), was + 1); assert.ok(has(x, m, 'menace'));
});

// ---- lands ----
test('Sanctum of Ugin: a big colorless spell may turn it into a colorless creature card', () => {
  const x = start(['Sanctum of Ugin', 'Vast', 'Small Spawn']), { a, g } = x;
  const u = x.on(a, 'Sanctum of Ugin'); x.play(a, 'Rock'); assert.equal(g.choices.length, 0);
  nextTurn(x); nextTurn(x); main(x);
  x.play(a, 'Vast'); pick(x, /Sacrifice it/);
  assert.ok(!only(x, 'Bear').length); pick(x, /Small Spawn/); assert.ok(names(x, a, 'hand').includes('Small Spawn')); assert.ok(!g.zones.battlefield.includes(u));
});

test('Eclipsed Realms: one of eight types, and colors only for it', () => {
  const x = start(['Eclipsed Realms'], { lands: 0 }), { a, g } = x;
  const go = (t) => { act(x, a, { type: 'move', uid: x.toHand(g, a.id, 'Eclipsed Realms'), to: 'battlefield', free: true, chooseType: t }); return field(x, a, 'Eclipsed Realms').at(-1); };
  const u = go('Giant'); assert.equal(x.o(u).chosenType, 'Giant');
  assert.ok(['Elemental', 'Elf', 'Faerie', 'Giant', 'Goblin', 'Kithkin', 'Merfolk', 'Treefolk'].includes(x.o(go('Wizard')).chosenType));
  const src = manaSources(g, a.id).filter((s) => s.uid === u), gi = x.on(a, 'Giant'), be = x.on(a, 'Bear');
  const colors = (sp) => [...new Set(sourcesFor(g, src, sp).flatMap((s) => s.units.flat()))].sort().join('');
  assert.equal(colors({ type: 'Creature — Giant' }), 'BCGRUW'); assert.equal(colors({ type: 'Creature — Bear' }), 'C');
  assert.equal(colors({ ability: x.o(gi) }), 'BCGRUW'); assert.equal(colors({ ability: x.o(be) }), 'C');
});

test('Eye of Ugin: colorless Eldrazi cost {2} less, and {7} finds one', () => {
  const x = start(['Eye of Ugin', 'Vast']), { a, g } = x;
  const e = x.on(a, 'Eye of Ugin'), v = x.toHand(g, a.id, 'Vast'), r = x.toHand(g, a.id, 'Golem');
  assert.equal(castableFor(g, a.id)[v][0].cost, '{5}'); assert.equal(castableFor(g, a.id)[r][0].cost, '{2}');
  use(x, a, e, /colorless creature/); assert.ok(!only(x, 'Giant').length); pick(x, /Golem|Vast/);
});

test('River of Tears: blue, or black once you have played a land', () => {
  const x = start(['River of Tears'], { lands: 0 }), { a, g } = x;
  const u = x.on(a, 'River of Tears'), made = () => manaAbilitiesOf(g, x.o(u)).map((m) => m.choices.flat().join('')).join();
  assert.equal(made(), 'U');
  act(x, a, { type: 'move', uid: x.toHand(g, a.id, 'Cave'), to: 'battlefield' }); assert.equal(made(), 'B');
  nextTurn(x); assert.equal(made(), 'U');
});

test('Mirrex: any color the turn it enters, then Mites', () => {
  const x = start(['Mirrex']), { a, b, g } = x;
  const u = x.on(a, 'Mirrex'), many = () => manaAbilitiesOf(g, x.o(u)).flatMap((m) => m.choices).length;
  assert.equal(many(), 6); mainOf(x, a); assert.equal(many(), 1);
  use(x, a, u, /Phyrexian Mite/); const [m] = toks(x, 'Phyrexian Mite'); m.summoningSick = false;
  x.fight(a, [m.uid], b); assert.equal(poison(x, b), 1);
});

test('no two one-off rules share a name (the later one would quietly replace the first)', () => {
  assert.deepEqual(taken, []);
});
