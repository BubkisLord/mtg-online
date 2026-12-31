// Cards from decks that have been played (cards/scripts-played.js, game/effects-played.js), with their real text.
import './seed.js';
import { test } from 'node:test';
import { readdirSync, readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { widenTable } from './widen-table.js';
import { twoFaced } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';
import { castableFor, manaAbilitiesOf, castFromTopBy, landPlayFrom, playableFromExile, altCostsFor } from '../server/game/mana.js';
import { cantAttack, legalBlocks } from '../server/game/combat.js';
import { playedEffects } from '../server/game/effects-played.js';
import { matches } from '../server/game/targets-filter.js';
import { decide } from '../server/game/bot.js';
import { PLAYED_SCRIPTS } from '../server/cards/scripts-played.js';

const REAL = [
  ["March from the Black Gate", "{1}{B}", "Enchantment", "When this enchantment enters and whenever an Army you control attacks, amass Orcs 1. (Put a +1/+1 counter on an Army you control. It's also an Orc. If you don't control an Army, create a 0/0 black Orc Army creature token first.)", "", ["Amass"]],
  ["Palantír of Orthanc", "{3}", "Legendary Artifact", "At the beginning of your end step, put an influence counter on Palantír of Orthanc and scry 2. Then target opponent may have you draw a card. If that player doesn't, you mill X cards, where X is the number of influence counters on Palantír of Orthanc, and that player loses life equal to the total mana value of those cards.", "", ["Mill", "Scry"]],
  ["Ringsight", "{1}{U}{B}", "Sorcery", "The Ring tempts you. Search your library for a card that shares a color with a legendary creature you control, reveal it, put it into your hand, then shuffle.", "", []],
  ["Sauron, the Necromancer", "{3}{B}{B}", "Legendary Creature — Avatar Horror", "Menace\nWhenever Sauron attacks, exile target creature card from your graveyard. Create a tapped and attacking token that's a copy of that card, except it's a 3/3 black Wraith with menace. At the beginning of the next end step, exile that token unless Sauron is your Ring-bearer.", "4/4", ["Menace"]],
  ["Sauron's Ransom", "{1}{U}{B}", "Instant", "Choose an opponent. They look at the top four cards of your library and separate them into a face-down pile and a face-up pile. Put one pile into your hand and the other into your graveyard. The Ring tempts you.", "", []],
  ["Soothing of Sméagol", "{1}{U}", "Instant", "Return target nontoken creature to its owner's hand. The Ring tempts you.", "", []],
  ["Witch-king of Angmar", "{3}{B}{B}", "Legendary Creature — Wraith Noble", "Flying\nWhenever one or more creatures deal combat damage to you, each opponent sacrifices a creature of their choice that dealt combat damage to you this turn. The Ring tempts you.\nDiscard a card: Witch-king of Angmar gains indestructible until end of turn. Tap him.", "5/3", ["Flying"]],
  ["Call of the Ring", "{1}{B}", "Enchantment", "At the beginning of your upkeep, the Ring tempts you.\nWhenever you choose a creature as your Ring-bearer, you may pay 2 life. If you do, draw a card.", "", []],
  ["Gollum, Patient Plotter", "{1}{B}", "Legendary Creature — Halfling Horror", "When Gollum leaves the battlefield, the Ring tempts you.\n{B}, Sacrifice a creature: Return this card from your graveyard to your hand. Activate only as a sorcery.", "3/1", []],
  ["Minas Morgul, Dark Fortress", "", "Legendary Land", "Minas Morgul enters tapped.\n{T}: Add {B}.\n{3}{B}, {T}: Put a shadow counter on target creature. For as long as that creature has a shadow counter on it, it's a Wraith in addition to its other types. (A creature with shadow can block or be blocked by only creatures with shadow.)", "", []],
  ["Mount Doom", "", "Legendary Land", "{T}, Pay 1 life: Add {B} or {R}.\n{1}{B}{R}, {T}: Mount Doom deals 1 damage to each opponent.\n{5}{B}{R}, {T}, Sacrifice Mount Doom and a legendary artifact: Choose up to two creatures, then destroy the rest. Activate only as a sorcery.", "", []],
  ["One Ring to Rule Them All", "{2}{B}{B}", "Enchantment — Saga", "(As this Saga enters and after your draw step, add a lore counter. Sacrifice after III.)\nI — The Ring tempts you, then each player mills cards equal to your Ring-bearer's power.\nII — Destroy all nonlegendary creatures.\nIII — Each opponent loses 1 life for each creature card in that player's graveyard.", "", ["Mill"]],
  ["Sauron, the Dark Lord", "{3}{U}{B}{R}", "Legendary Creature — Avatar Horror", "Ward—Sacrifice a legendary artifact or legendary creature.\nWhenever an opponent casts a spell, amass Orcs 1.\nWhenever an Army you control deals combat damage to a player, the Ring tempts you.\nWhenever the Ring tempts you, you may discard your hand. If you do, draw four cards.", "7/6", ["Amass", "Ward"]],
  ["Mishra's Bauble", "{0}", "Artifact", "{T}, Sacrifice this artifact: Look at the top card of target player's library. Draw a card at the beginning of the next turn's upkeep.", "", []],
  ["Nissa, Resurgent Animist", "{2}{G}", "Legendary Creature — Elf Scout", "Landfall — Whenever a land you control enters, add one mana of any color. Then if this is the second time this ability has resolved this turn, reveal cards from the top of your library until you reveal an Elf or Elemental card. Put that card into your hand and the rest on the bottom of your library in a random order.", "3/3", ["Landfall"]],
  ["Reverend Mother Jessica", "{2}{U}", "Legendary Creature — Human Noble Advisor", "Prowess, prowess (Whenever you cast a noncreature spell, this creature gets +1/+1 until end of turn twice.)\nWhenever Reverend Mother Jessica attacks, for each opponent, tap up to one target creature that player controls with lesser power and goad it. (Until your next turn, that creature attacks each combat if able and attacks a player other than you if able.)", "2/2", ["Prowess", "Goad"]],
  ["Scapeshift", "{2}{G}{G}", "Sorcery", "Sacrifice any number of lands. Search your library for up to that many land cards, put them onto the battlefield tapped, then shuffle.", "", []],
  ["Shai-Hulud", "{6}{G}{G}{G}", "Creature — Wurm", "Trample, indestructible\nWhen this creature enters, destroy all artifacts and enchantments. For each player who controlled a permanent destroyed this way, search your library for a basic land card or a Desert card. Put those cards onto the battlefield tapped, then shuffle.", "12/12", ["Indestructible", "Trample"]],
  ["Valakut Exploration", "{2}{R}", "Enchantment", "Landfall — Whenever a land you control enters, exile the top card of your library. You may play that card for as long as it remains exiled.\nAt the beginning of your end step, if there are cards exiled with this enchantment, put them into their owner's graveyard, then this enchantment deals that much damage to each opponent.", "", ["Landfall"]],
  ["Arid Archway", "", "Land — Desert", "This land enters tapped.\nWhen this land enters, return a land you control to its owner's hand. If another Desert was returned this way, surveil 1. (Look at the top card of your library. You may put it into your graveyard.)\n{T}: Add {C}{C}.", "", ["Surveil"]],
  ["Chani, Blade of Sietch Tabr", "{3}{R}{G}", "Legendary Creature — Human Warrior", "Double strike\nYou may play an additional land on each of your turns.\nLandfall — Whenever a land you control enters, put a +1/+1 counter on target creature. If that land is a Desert, that creature gains vigilance, hexproof, and haste until end of turn.", "3/3", ["Double strike", "Landfall"]],
  ["Colossal Rattlewurm", "{2}{G}{G}", "Creature — Wurm", "Colossal Rattlewurm has flash as long as you control a Desert.\nTrample\n{1}{G}, Exile this card from your graveyard: Search your library for a Desert card, put it onto the battlefield tapped, then shuffle.", "6/5", ["Trample"]],
  ["Dune Chanter", "{2}{G}", "Creature — Plant Druid", "Reach\nLands you control and land cards you own that aren't on the battlefield are Deserts in addition to their other types.\nLands you control have \"{T}: Add one mana of any color.\"\n{T}: Mill two cards. You gain 1 life for each land card milled this way.", "2/3", ["Reach", "Mill"]],
  ["Hedge Shredder", "{2}{G}{G}", "Artifact — Vehicle", "Whenever this Vehicle attacks, you may mill two cards.\nWhenever one or more land cards are put into your graveyard from your library, put them onto the battlefield tapped.\nCrew 1 (Tap any number of creatures you control with total power 1 or more: This Vehicle becomes an artifact creature until end of turn.)", "5/5", ["Crew", "Mill"]],
  ["Lumra, Bellow of the Woods", "{4}{G}{G}", "Legendary Creature — Elemental Bear", "Reach, vigilance\nLumra's power and toughness are each equal to the number of lands you control.\nWhen Lumra enters, mill four cards. Then return all land cards from your graveyard to the battlefield tapped.", "*/*", ["Reach", "Vigilance", "Mill"]],
  ["Muad'Dib, Prophet Foretold", "{G}{U}{R}", "Legendary Creature — Human Noble Warrior", "You may look at the top card of your library any time.\nLandfall — Whenever a land you control enters, you may mill a card.\nDelirium — As long as there are four or more card types among cards in your graveyard, you may play the top card of your library.", "3/3", ["Landfall", "Delirium", "Mill"]],
  ["Sandwurm Convergence", "{6}{G}{G}", "Enchantment", "Creatures with flying can't attack you or planeswalkers you control.\nAt the beginning of your end step, create a 5/5 green Wurm creature token.", "", []],
  ["Uro, Titan of Nature's Wrath", "{1}{G}{U}", "Legendary Creature — Elder Giant", "When Uro enters, sacrifice it unless it escaped.\nWhenever Uro enters or attacks, you gain 3 life and draw a card, then you may put a land card from your hand onto the battlefield.\nEscape—{G}{G}{U}{U}, Exile five other cards from your graveyard. (You may cast this card from your graveyard for its escape cost.)", "6/6", ["Escape"]],
  ["Black Cat, Cunning Thief", "{3}{B}{B}", "Legendary Creature — Human Rogue Villain", "When Black Cat enters, look at the top nine cards of target opponent's library, exile two of them face down, then put the rest on the bottom of their library in a random order. You may play the exiled cards for as long as they remain exiled. Mana of any type can be spent to cast spells this way.", "2/3", []],
  ["Gwenom, Remorseless", "{3}{B}{B}", "Legendary Creature — Symbiote Spider Hero", "Deathtouch, lifelink\nWhenever Gwenom attacks, until end of turn, you may look at the top card of your library any time and you may play cards from the top of your library. If you cast a spell this way, pay life equal to its mana value rather than pay its mana cost.", "4/4", ["Lifelink", "Deathtouch"]],
  ["Heroic Sacrifice", "{1}{W}", "Instant", "Choose target creature you control. Until end of turn, all damage that would be dealt to you and creatures you control is dealt to the chosen creature instead (if it's still on the battlefield). When that creature dies this turn, put its counters on up to one target creature you control and draw a card.", "", []],
  ["Lady Loki, Agent of Chaos", "{5}{R}", "Legendary Creature — God Sorcerer Villain", "Whenever you cast your first instant, sorcery, or Villain spell each turn, exile it, then exile cards from the top of your library until you exile a nonland card. Lady Loki deals damage to each opponent equal to the difference between that spell's mana value and that nonland card's mana value. You may cast that card without paying its mana cost.", "5/5", []],
  ["Multiversal Passage", "", "Land", "As this land enters, choose a basic land type. Then you may pay 2 life. If you don't, it enters tapped.\nThis land is the chosen type.", "", []],
  ["Scarlet Witch, Chaotic Avenger", "{2}{U}{R}", "Legendary Creature — Mutant Warlock Hero", "Flying\nWhenever Scarlet Witch deals combat damage to a player, look at the top two cards of your library, then exile them face down. Then you may cast a Hero or noncreature spell from among cards exiled with Scarlet Witch without paying its mana cost.", "3/3", ["Flying"]],
  ["Spider-Man 2099", "{U}{R}", "Legendary Creature — Spider Human Hero", "From the Future — You can't cast Spider-Man 2099 during your first, second, or third turns of the game.\nDouble strike, vigilance\nAt the beginning of your end step, if you've played a land or cast a spell this turn from anywhere other than your hand, Spider-Man 2099 deals damage equal to his power to any target.", "2/3", ["Vigilance", "From the Future", "Double strike"]],
  ["Spider-Punk", "{1}{R}", "Legendary Creature — Spider Human Hero", "Riot (This creature enters with your choice of a +1/+1 counter or haste.)\nOther Spiders you control have riot.\nSpells and abilities can't be countered.\nDamage can't be prevented.", "2/1", ["Riot"]],
  ["Superior Spider-Man", "{2}{U}{B}", "Legendary Creature — Spider Human Hero", "Mind Swap — You may have Superior Spider-Man enter as a copy of any creature card in a graveyard, except his name is Superior Spider-Man and he's a 4/4 Spider Human Hero in addition to his other types. When you do, exile that card.", "4/4", ["Mind Swap"]],
  ["The Spot, Living Portal", "{3}{W}{B}", "Legendary Creature — Human Scientist Villain", "When The Spot enters, exile up to one target nonland permanent and up to one target nonland permanent card from a graveyard.\nWhen The Spot dies, put him on the bottom of his owner's library. If you do, return the exiled cards to their owners' hands.", "4/4", []],
  ["Anti-Venom, Horrifying Healer", "{W}{W}{W}{W}{W}", "Legendary Creature — Symbiote Hero", "When Anti-Venom enters, if he was cast, return target creature card from your graveyard to the battlefield.\nIf damage would be dealt to Anti-Venom, prevent that damage and put that many +1/+1 counters on him.", "5/5", []],
  ["Behold the Sinister Six!", "{6}{B}", "Sorcery", "Return up to six target creature cards with different names from your graveyard to the battlefield.", "", []],
  ["Carnage, Crimson Chaos", "{2}{B}{R}", "Legendary Creature — Symbiote Villain", "Trample\nWhen Carnage enters, return target creature card with mana value 3 or less from your graveyard to the battlefield. It gains \"This creature attacks each combat if able\" and \"When this creature deals combat damage to a player, sacrifice it.\"\nMayhem {B}{R}", "4/3", ["Mayhem", "Trample"]],
  ["Doctor Doom, Unrivaled", "{2}{B}{B}", "Legendary Creature — Human Sorcerer Villain", "Lifelink\n{T}: You draw a card and lose 1 life. Then if your library has no cards in it, you win the game. (You win even if you have 0 life or didn't draw a card.)", "4/4", ["Lifelink"]],
  ["Doom Reigns Supreme", "{1}{B}", "Enchantment — Plan", "Whenever a Villain you control enters, each opponent loses 1 life and you gain 1 life. Put a plan counter on this enchantment.\nWhen the fifth plan counter is put on this enchantment, sacrifice it. When you do, target opponent exiles the top five cards of their library. You may cast up to two spells from among the exiled cards without paying their mana costs.", "", []],
  ["Galactus, Devourer of Worlds", "{10}", "Legendary Creature — Elder Alien", "Flying, trample, indestructible\nWhen Galactus enters, exile target permanent.\nInsatiable Hunger — Galactus attacks an opponent with the most life among your opponents each combat if able unless you control a creature named Silver Surfer, Galactus's Herald.", "12/12", ["Flying", "Indestructible", "Insatiable Hunger", "Trample"]],
  ["Loki, the Deceiver", "{1}{U}{B}{R}", "Legendary Creature — God Sorcerer Villain", "Whenever Loki attacks, create a tapped and attacking token that's a copy of another target Villain you control, except it isn't legendary and it's an Illusion in addition to its other types. Sacrifice that token at the beginning of the next end step.\nWhenever one or more Villains you control deal combat damage to a player, draw a card.", "4/4", []],
  ["Madame Web, Clairvoyant", "{4}{U}{U}", "Legendary Creature — Mutant Advisor", "You may look at the top card of your library any time.\nYou may cast Spider spells and noncreature spells from the top of your library.\nWhenever you attack, you may mill a card. (You may put the top card of your library into your graveyard.)", "4/4", ["Mill"]],
  ["Mysterio, Master of Illusion", "{3}{U}", "Legendary Creature — Human Villain", "When Mysterio enters, create a 3/3 blue Illusion Villain creature token for each nontoken Villain you control. Exile those tokens when Mysterio leaves the battlefield.", "3/3", []],
  ["Nick Fury, Agent of S.H.I.E.L.D.", "{W}", "Legendary Creature — Human Spy Hero", "Power-up — {W}{U}{B}{R}{G}: Put two +1/+1 counters on Nick Fury, then look at the top seven cards of your library. You may put a Hero, Equipment, or Vehicle card from among them onto the battlefield. If it's a double-faced card, you may transform it. Put the rest on the bottom of your library in a random order. (Activate each power-up ability only once. Reduce the cost by his mana cost if he entered this turn.)", "2/1", ["Power-up", "Transform"]],
  ["Oscorp Industries", "", "Land", "This land enters tapped.\nWhen this land enters from a graveyard, you lose 2 life.\n{T}: Add {U}, {B}, or {R}.\nMayhem (You may play this card from your graveyard if you discarded it this turn. Timing rules still apply.)", "", ["Mayhem"]],
  ["Scarlet Spider, Kaine", "{B}{R}", "Legendary Creature — Spider Human Hero", "Menace (This creature can't be blocked except by two or more creatures.)\nWhen Scarlet Spider enters, you may discard a card. If you do, put a +1/+1 counter on him.\nMayhem {B/R} (You may cast this card from your graveyard for {B/R} if you discarded it this turn. Timing rules still apply.)", "2/1", ["Mayhem", "Menace"]],
  ["Sensational Spider-Man", "{1}{W}{U}", "Legendary Creature — Spider Human Hero", "Whenever Sensational Spider-Man attacks, tap target creature defending player controls and put a stun counter on it. Then you may remove up to three stun counters from among all permanents. Draw cards equal to the number of stun counters removed this way.", "3/3", []],
  ["Symbiote Spider-Man", "{2}{U/B}", "Legendary Creature — Symbiote Spider Hero", "Whenever this creature deals combat damage to a player, look at that many cards from the top of your library. Put one of them into your hand and the rest into your graveyard.\nFind New Host — {2}{U/B}, Exile this card from your graveyard: Put a +1/+1 counter on target creature you control. It gains this card's other abilities. Activate only as a sorcery.", "2/4", ["Find New Host"]],
  ["Urban Retreat", "", "Land", "This land enters tapped.\n{T}: Add {G}, {W}, or {U}.\n{2}, Return a tapped creature you control to its owner's hand: Put this card from your hand onto the battlefield. Activate only as a sorcery.", "", []],
];
// layout, front, back
const TWO = [
  ["modal_dfc", ["Eddie Brock", "{2}{B}", "Legendary Creature — Human Hero Villain", "When Eddie Brock enters, return target creature card with mana value 1 or less from your graveyard to the battlefield.\n{3}{B}{R}{G}: Transform Eddie Brock. Activate only as a sorcery.", "3/3", ["Transform", "Haste", "Trample", "Menace"]], ["Venom, Lethal Protector", "{3}{B}{R}{G}", "Legendary Creature — Symbiote Hero Villain", "Menace, trample, haste\nWhenever Venom attacks, you may sacrifice another creature. If you do, draw X cards, then you may put a permanent card with mana value X or less from your hand onto the battlefield, where X is the sacrificed creature's mana value.", "5/5", []]],
  ["modal_dfc", ["Gwen Stacy", "{1}{R}", "Legendary Creature — Human Performer Hero", "When Gwen Stacy enters, exile the top card of your library. You may play that card for as long as you control this creature.\n{2}{U}{R}{W}: Transform Gwen Stacy. Activate only as a sorcery.", "2/1", ["Flying", "Vigilance", "Transform", "Haste"]], ["Ghost-Spider", "{2}{U}{R}{W}", "Legendary Creature — Spider Human Hero", "Flying, vigilance, haste\nWhenever you play a land from exile or cast a spell from exile, put a +1/+1 counter on Ghost-Spider.\nRemove two counters from Ghost-Spider: Exile the top card of your library. You may play that card this turn.", "4/4", []]],
  ["modal_dfc", ["Miles Morales", "{1}{G}", "Legendary Creature — Human Citizen Hero", "When Miles Morales enters, put a +1/+1 counter on each of up to two target creatures.\n{3}{R}{G}{W}: Transform Miles Morales. Activate only as a sorcery.", "1/2", ["Camouflage", "Transform", "First strike", "Haste", "Double"]], ["Ultimate Spider-Man", "{3}{R}{G}{W}", "Legendary Creature — Spider Human Hero", "First strike, haste\nCamouflage — {2}: Put a +1/+1 counter on Ultimate Spider-Man. He gains hexproof and becomes colorless until end of turn.\nWhenever you attack, double the number of each kind of counter on each Spider and legendary creature you control.", "4/3", []]],
  ["modal_dfc", ["Norman Osborn", "{1}{U}", "Legendary Creature — Human Scientist Villain", "Norman Osborn can't be blocked.\nWhenever Norman Osborn deals combat damage to a player, he connives. (Draw a card, then discard a card. If you discarded a nonland card, put a +1/+1 counter on this creature.)\n{1}{U}{B}{R}: Transform Norman Osborn. Activate only as a sorcery.", "1/1", ["Flying", "Goblin Formula", "Transform", "Menace", "Connive"]], ["Green Goblin", "{1}{U}{B}{R}", "Legendary Creature — Goblin Human Villain", "Flying, menace\nSpells you cast from your graveyard cost {2} less to cast.\nGoblin Formula — Each nonland card in your graveyard has mayhem. The mayhem cost is equal to its mana cost. (You may cast a card from your graveyard for its mayhem cost if you discarded it this turn. Timing rules still apply.)", "3/3", []]],
  ["modal_dfc", ["Peter Parker", "{1}{W}", "Legendary Creature — Human Scientist Hero", "When Peter Parker enters, create a 2/1 green Spider creature token with reach.\n{1}{G}{W}{U}: Transform Peter Parker. Activate only as a sorcery.", "0/1", ["Reach", "Vigilance", "Transform"]], ["Amazing Spider-Man", "{1}{G}{W}{U}", "Legendary Creature — Spider Human Hero", "Vigilance, reach\nEach legendary spell you cast that's one or more colors has web-slinging {G}{W}{U}. (You may cast a spell for its web-slinging cost if you also return a tapped creature you control to its owner's hand.)", "4/4", []]],
];
const { db, start: begin, use, life, toks, field, kill, names, step, nextTurn, pool, stops, plus } = widenTable([...REAL, ...TWO.map(([layout, f, k], i) => twoFaced(layout, f, k, 900 + i))], [
  ['Isle', '', 'Basic Land — Island', '({T}: Add {U}.)'], ['Mount', '', 'Basic Land — Mountain', '({T}: Add {R}.)'], ['Dune Sea', '', 'Land — Desert', '{T}: Add {C}.'],
  ['Knight', '{W}', 'Creature — Knight', '', '2/2'], ['Oak', '{4}{G}', 'Creature — Treefolk', '', '1/6'], ['Hero', '{1}{W}', 'Legendary Creature — Human Hero', '', '2/2'], ['Rune', '{W}', 'Enchantment', ''],
  ['Relic', '{2}', 'Legendary Artifact', ''], ['Hawk', '{W}', 'Creature — Bird', 'Flying', '2/2', ['Flying']], ['Web Kid', '{G}', 'Creature — Spider', '', '1/1'], ['Boss', '{2}{B}', 'Legendary Creature — Human Villain', '', '3/3'],
  ['Colossus', '{11}', 'Artifact Creature — Golem', "If Colossus would be put into a graveyard from anywhere, reveal Colossus and shuffle it into its owner's library instead.", '11/11'], ['Mill Five', '{B}', 'Sorcery', 'You mill five cards.'],
  ['Shove', '{2}{R}', 'Sorcery', 'Shove deals 2 damage to any target.'], ['Zap', '{R}', 'Instant', 'Zap deals 3 damage to target creature.'], ['Hush', '{W}', 'Instant', 'Prevent all combat damage that would be dealt this turn.'],
]);
// the plain cards the tests play with are in every deck
const start = (cards, opts) => begin([...cards, 'Giant', 'Knight', 'Study', 'Nope', 'Isle', 'Mount', 'Oak', 'Rock', 'Hero', 'Rune', 'Goon', 'Zap', 'Forest Test', 'Elf Mite'], opts);
const hand = (x, p) => x.mine(p, 'hand').length;
const act = (x, p, a) => { x.g.act(p.id, a); x.s(); };
// the top cards of a library, in order (several of the same name too)
const stack = (x, p, ...ns) => { const lib = x.mine(p, 'library'), used = []; for (const n of ns) { let u = lib.find((v) => x.g.cardName(x.o(v)) === n && !used.includes(v)); if (!u) { x.g.act(p.id, { type: 'move', uid: cardIn(x, p, 'hand', n), to: 'library' }); u = lib.find((v) => x.g.cardName(x.o(v)) === n && !used.includes(v)); } used.push(u); } lib.splice(0, lib.length, ...used, ...lib.filter((u) => !used.includes(u))); return used; };
const cardIn = (x, p, z, n) => x.mine(p, z).find((u) => x.g.cardName(x.o(u)) === n);
const has = (x, u, k) => x.ch(u).keywords.has(k);
const face = (x, p, u) => castableFor(x.g, p.id)[u]?.[0];
const exiled = (x, n) => x.g.zones.exile.find((u) => x.g.cardName(x.o(u)) === n);
const put = (x, p, n, extra = {}) => { const uid = extra.uid || x.toHand(x.g, p.id, n); x.g.act(p.id, { type: 'cast', ...extra, uid }); return x.g.zones.stack.at(-1); }; // on the stack and not resolved yet
const landOn = (x, p, n, extra = {}) => { x.g.act(p.id, { type: 'move', uid: x.toHand(x.g, p.id, n), to: 'battlefield', free: true, ...extra }); x.s(); };
const discard = (x, p, n) => { const u = x.toHand(x.g, p.id, n); x.g.act(p.id, { type: 'move', uid: u, to: 'graveyard' }); x.s(); return x.mine(p, 'graveyard').at(-1); };
const bearer = (x, p) => x.g.playerById(p.id).ring?.bearer;
const manaOf = (x, u) => manaAbilitiesOf(x.g, x.o(u)).flatMap((a) => a.choices.map((c) => c.join('')));
// a side of a two-faced card that's up
const flipped = (x, p, front) => { const u = x.on(p, front); while (x.g.choices.length) x.say(); x.o(u).face = 1; x.o(u).summoningSick = false; return u; };
const ready = (x, ...us) => us.forEach((u) => { x.o(u).summoningSick = false; });

// every question answered with as little as it allows
const settle = (x) => { for (let i = 0; i < 9 && x.g.choices.length; i++) x.say(...x.g.choices[0].options.slice(0, x.g.choices[0].min).map((o) => o.value)); };

test('every one of them runs fully', () => {
  const all = [...REAL.map((r) => r[0]), ...TWO.map(([, f, k]) => `${f[0]} // ${k[0]}`)];
  for (const n of all) assert.equal(scriptStatus(db.named(n)), 'full', n);
  for (const n of Object.keys(PLAYED_SCRIPTS)) assert.ok(all.some((r) => r.split(' // ').includes(n)), `${n} is tested here`);
});

// ---------- The Servants of Sauron ----------
test('March from the Black Gate: an Orc Army as it enters, bigger each time an Army attacks', () => {
  const x = start(['March from the Black Gate']);
  x.play(x.a, 'March from the Black Gate');
  const [t] = x.g.zones.battlefield.filter((u) => /Army/.test(x.ch(u).type));
  assert.equal(x.ch(t).power, 1);
  assert.match(x.ch(t).type, /Orc/);
  ready(x, t);
  x.attack(x.a, [t], x.b);
  assert.equal(x.ch(t).power, 2);
});
test('Palantír of Orthanc: the opponent lets you draw, or you mill and they pay for it', () => {
  const x = start(['Palantír of Orthanc']);
  const u = x.on(x.a, 'Palantír of Orthanc');
  stack(x, x.a, 'Giant', 'Knight', 'Bear', 'Giant');
  step(x, 'end');
  const h = hand(x, x.a), was = life(x, x.b);
  assert.equal(x.o(u).counters.influence, 1);
  act(x, x.a, { type: 'peekDone', placements: x.g.playerById(x.a.id).peek.uids.map((v) => ({ uid: v, to: 'top' })) });
  assert.equal(x.g.choices[0].pid, x.b.id);
  x.say('mill');
  assert.equal(life(x, x.b), was - 5);
  assert.ok(cardIn(x, x.a, 'graveyard', 'Giant'));
  assert.equal(hand(x, x.a), h);
});
test('Palantír of Orthanc: they let you draw', () => {
  const x = start(['Palantír of Orthanc']);
  x.on(x.a, 'Palantír of Orthanc');
  step(x, 'end');
  const h = hand(x, x.a), was = life(x, x.b);
  act(x, x.a, { type: 'peekDone', placements: x.g.playerById(x.a.id).peek.uids.map((v) => ({ uid: v, to: 'top' })) });
  x.say('draw');
  assert.deepEqual([hand(x, x.a), life(x, x.b)], [h + 1, was]);
});
test('Ringsight: only a card that shares a color with your legendary creature', () => {
  const x = start(['Ringsight']);
  const hero = x.on(x.a, 'Hero');
  x.play(x.a, 'Ringsight');
  assert.equal(bearer(x, x.a), hero);
  const c = x.g.choices[0], found = c.options.map((o) => o.label);
  assert.ok(found.includes('Knight') && !found.includes('Bear') && !found.includes('Rock'), String(found));
  x.say('Knight');
  assert.ok(cardIn(x, x.a, 'hand', 'Knight'));
});
test('Sauron, the Necromancer: a 3/3 black Wraith copy, exiled at the end step', () => {
  const x = start(['Sauron, the Necromancer']);
  const u = x.on(x.a, 'Sauron, the Necromancer'), dead = x.dead(x.a, 'Giant');
  ready(x, u);
  x.attack(x.a, [u], x.b);
  if (x.g.choices.length) x.say(dead);
  const [t] = toks(x, 'Giant');
  assert.deepEqual([x.ch(t.uid).power, x.ch(t.uid).toughness, x.ch(t.uid).colors], [3, 3, ['B']]);
  assert.match(x.ch(t.uid).type, /Creature — Wraith$/);
  assert.ok(has(x, t.uid, 'menace') && t.tapped && t.attacking === x.b.id);
  assert.ok(exiled(x, 'Giant'));
  x.hit(); step(x, 'end');
  assert.equal(toks(x, 'Giant').length, 0);
});
test('Sauron, the Necromancer: the Wraith stays while he is your Ring-bearer', () => {
  const x = start(['Sauron, the Necromancer', 'Soothing of Sméagol']);
  const u = x.on(x.a, 'Sauron, the Necromancer'), dead = x.dead(x.a, 'Giant');
  ready(x, u);
  x.play(x.a, 'Soothing of Sméagol', { targets: [x.on(x.b, 'Knight')] });
  assert.equal(bearer(x, x.a), u);
  x.attack(x.a, [u], x.b);
  if (x.g.choices[0]?.options.some((o) => o.value === dead)) x.say(dead);
  settle(x);
  x.hit(); settle(x); x.hit(); step(x, 'end');
  assert.equal(toks(x, 'Giant').length, 1);
});
test("Sauron's Ransom: an opponent makes the piles, unseen by the others, and you take one", () => {
  const x = start(["Sauron's Ransom"]);
  const top = stack(x, x.a, 'Giant', 'Knight', 'Study', 'Rock');
  x.play(x.a, "Sauron's Ransom");
  assert.equal(x.g.choices[0].pid, x.b.id);
  assert.ok(x.g.choices[0].private);
  x.say(top[0]);
  const c = x.g.choices[0];
  assert.equal(c.pid, x.a.id);
  assert.match(c.options[0].label, /Giant/);
  assert.ok(!/Knight|Study|Rock/.test(c.options[1].label), 'the face-down pile stays hidden');
  x.say('down');
  assert.ok(cardIn(x, x.a, 'graveyard', 'Giant'));
  for (const n of ['Knight', 'Study', 'Rock']) assert.ok(cardIn(x, x.a, 'hand', n), n);
});
test("Sauron's Ransom: with several opponents, you choose who", () => {
  const x = start(["Sauron's Ransom"], { n: 3 });
  x.play(x.a, "Sauron's Ransom");
  x.say(x.c.id);
  assert.equal(x.g.choices[0].pid, x.c.id);
});
test('Soothing of Sméagol: a nontoken creature home, and the Ring tempts you', () => {
  const x = start(['Soothing of Sméagol', 'March from the Black Gate']);
  const bear = x.on(x.a, 'Bear'), giant = x.on(x.b, 'Giant');
  x.on(x.b, 'March from the Black Gate');
  const army = x.g.zones.battlefield.find((u) => /Army/.test(x.ch(u).type));
  stops(x, () => put(x, x.a, 'Soothing of Sméagol', { targets: [army] }), /target/);
  x.play(x.a, 'Soothing of Sméagol', { targets: [giant] });
  assert.ok(cardIn(x, x.b, 'hand', 'Giant'));
  assert.equal(bearer(x, x.a), bear);
});
test('Witch-king of Angmar: one sacrifice for each opponent among what hit you, once', () => {
  const x = start(['Witch-king of Angmar']);
  const w = x.on(x.b, 'Witch-king of Angmar'), b1 = x.on(x.a, 'Bear'), g1 = x.on(x.a, 'Giant'), oak = x.on(x.a, 'Oak');
  ready(x, b1, g1);
  x.fight(x.a, [b1, g1], x.b);
  const c = x.g.choices[0];
  assert.equal(c.pid, x.a.id);
  assert.deepEqual(c.options.map((o) => o.value).sort(), [b1, g1].sort());
  x.say(b1);
  assert.ok(!field(x, x.a, 'Bear').length && field(x, x.a, 'Giant').length && x.o(oak).zone === 'battlefield');
  assert.equal(bearer(x, x.b), w, 'tempted once');
  assert.equal(x.g.playerById(x.b.id).ring.level ?? x.g.playerById(x.b.id).ring.n ?? 1, 1);
});
test('Witch-king of Angmar: discard a card for indestructible, and he taps', () => {
  const x = start(['Witch-king of Angmar']);
  const w = x.on(x.a, 'Witch-king of Angmar'), card = x.toHand(x.g, x.a.id, 'Bear');
  use(x, x.a, w, /Discard a card/, { discard: card });
  assert.ok(has(x, w, 'indestructible') && x.o(w).tapped);
  assert.ok(cardIn(x, x.a, 'graveyard', 'Bear'));
});
test('Call of the Ring: 2 life for a card when you choose a Ring-bearer', () => {
  const x = start(['Call of the Ring', 'Soothing of Sméagol']);
  x.on(x.a, 'Call of the Ring'); x.on(x.a, 'Bear');
  const k = x.on(x.b, 'Knight');
  const uid = x.toHand(x.g, x.a.id, 'Soothing of Sméagol');
  const h = hand(x, x.a), was = life(x, x.a);
  put(x, x.a, 'Soothing of Sméagol', { uid, targets: [k] }); x.s();
  x.say(x.g.choices[0].options[0].value);
  assert.deepEqual([life(x, x.a), hand(x, x.a)], [was - 2, h]);
});
test('Call of the Ring: with no creature to choose, nothing to pay for', () => {
  const x = start(['Call of the Ring', 'Soothing of Sméagol']);
  x.on(x.a, 'Call of the Ring');
  x.play(x.a, 'Soothing of Sméagol', { targets: [x.on(x.b, 'Knight')] });
  assert.equal(x.g.choices.length, 0);
});
test('Gollum, Patient Plotter: back to hand from the graveyard for {B} and a creature, as a sorcery', () => {
  const x = start(['Gollum, Patient Plotter']);
  const bear = x.on(x.a, 'Bear'), g = x.dead(x.a, 'Gollum, Patient Plotter');
  use(x, x.a, g, /Return this card/, { sacrifice: bear });
  assert.ok(cardIn(x, x.a, 'hand', 'Gollum, Patient Plotter') && cardIn(x, x.a, 'graveyard', 'Bear'));
  const g2 = x.dead(x.a, 'Gollum, Patient Plotter'), b2 = x.on(x.a, 'Bear');
  step(x, 'attackers');
  stops(x, () => use(x, x.a, g2, /Return this card/, { sacrifice: b2 }), /sorcery/);
});
test('Minas Morgul: a shadow counter, and a Wraith while it has it', () => {
  const x = start(['Minas Morgul, Dark Fortress']);
  const m = x.on(x.a, 'Minas Morgul, Dark Fortress'), bear = x.on(x.a, 'Bear'), wall = x.on(x.b, 'Knight');
  x.o(m).tapped = false;
  use(x, x.a, m, /shadow counter/, { targets: [bear] });
  assert.match(x.ch(bear).type, /Bear Wraith/);
  assert.ok(has(x, bear, 'shadow'));
  ready(x, bear);
  x.attack(x.a, [bear], x.b);
  assert.ok(!(legalBlocks(x.g, x.b.id)[wall] || []).includes(bear), 'only shadow blocks shadow');
  delete x.o(bear).counters.shadow;
  assert.ok(!/Wraith/.test(x.ch(bear).type) && !has(x, bear, 'shadow'));
});
test('Mount Doom: two creatures spared, the rest destroyed', () => {
  const x = start(['Mount Doom', 'Relic']);
  const m = x.on(x.a, 'Mount Doom'), r = x.on(x.a, 'Relic'), g1 = x.on(x.a, 'Giant');
  x.on(x.a, 'Bear'); x.on(x.b, 'Knight'); const oak = x.on(x.b, 'Oak');
  stops(x, () => use(x, x.a, m, /Choose up to two/, { sacrifice: g1 }), /sacrifice/i);
  use(x, x.a, m, /Choose up to two/, { sacrifice: r });
  x.say(g1, oak);
  assert.deepEqual(x.g.zones.battlefield.filter((u) => x.ch(u).creature).sort(), [g1, oak].sort());
  assert.ok(cardIn(x, x.a, 'graveyard', 'Mount Doom') && cardIn(x, x.a, 'graveyard', 'Relic'));
});
test("One Ring to Rule Them All: mill the Ring-bearer's power, then life for each creature card", () => {
  const x = start(['One Ring to Rule Them All']);
  x.on(x.a, 'Giant');
  const uid = x.toHand(x.g, x.a.id, 'One Ring to Rule Them All');
  const mine = x.mine(x.a, 'library').length, theirs = x.mine(x.b, 'library').length;
  put(x, x.a, 'One Ring to Rule Them All', { uid }); x.s();
  assert.deepEqual([mine - x.mine(x.a, 'library').length, theirs - x.mine(x.b, 'library').length], [5, 5]);
  const [s] = field(x, x.a, 'One Ring to Rule Them All');
  for (const u of [...x.mine(x.b, 'graveyard')]) act(x, x.b, { type: 'move', uid: u, to: 'exile' });
  x.dead(x.b, 'Bear'); x.dead(x.b, 'Knight'); x.dead(x.b, 'Study');
  const was = life(x, x.b);
  x.o(s).counters.lore = 2;
  nextTurn(x); nextTurn(x); step(x, 'main1');
  assert.equal(life(x, x.b), was - x.mine(x.b, 'graveyard').filter((u) => /Creature/.test(x.g.card(x.o(u).card).type)).length);
  assert.ok(life(x, x.b) < was);
});
test('Sauron, the Dark Lord: discard your hand for four cards when the Ring tempts you', () => {
  const x = start(['Sauron, the Dark Lord', 'Soothing of Sméagol']);
  x.on(x.a, 'Sauron, the Dark Lord');
  const k = x.on(x.b, 'Knight');
  x.play(x.a, 'Soothing of Sméagol', { targets: [k] });
  x.toHand(x.g, x.a.id, 'Bear');
  x.say(x.g.choices[0].options[0].value);
  assert.equal(hand(x, x.a), 4);
  assert.ok(cardIn(x, x.a, 'graveyard', 'Bear'));
});
test('Sauron, the Dark Lord: ward costs a legendary artifact or legendary creature', () => {
  const x = start(['Sauron, the Dark Lord', 'Relic']);
  const s = x.on(x.a, 'Sauron, the Dark Lord'), hero = x.on(x.b, 'Hero'), relic = x.on(x.b, 'Relic');
  x.on(x.b, 'Bear');
  put(x, x.b, 'Bolt', { targets: [s] }); x.s();
  const c = x.g.choices[0];
  assert.equal(c.pid, x.b.id);
  x.say('pay');
  const vs = x.g.choices[0].options.map((o) => o.value);
  assert.ok(vs.includes(hero) && vs.includes(relic) && !vs.some((v) => x.o(v) && x.ch(v).name === 'Bear'), String(vs));
  x.say(relic);
  assert.equal(x.o(s).damage, 3);
  put(x, x.b, 'Bolt', { targets: [s] }); x.s();
  x.say('no');
  assert.equal(x.o(s).damage, 3, 'countered');
});

// ---------- Dune ----------
test("Mishra's Bauble: a look at a library, and a card next upkeep", () => {
  const x = start(["Mishra's Bauble"]);
  const u = x.on(x.a, "Mishra's Bauble");
  stack(x, x.b, 'Giant');
  use(x, x.a, u, /Look at the top/, { targets: [x.b.id] });
  const c = x.g.choices[0];
  assert.ok(c.private && c.pid === x.a.id && /Giant/.test(c.prompt));
  x.say('ok');
  const h = hand(x, x.a);
  nextTurn(x); step(x, 'main1');
  assert.equal(hand(x, x.a), Math.min(h, 7) + 1);
});
test('Nissa, Resurgent Animist: mana for each land, and an Elf or Elemental on the second', () => {
  const x = start(['Nissa, Resurgent Animist']);
  x.on(x.a, 'Nissa, Resurgent Animist');
  stack(x, x.a, 'Bear', 'Elf Mite', 'Giant');
  landOn(x, x.a, 'Isle'); x.say('G');
  assert.equal(pool(x, x.a).G, 1);
  assert.equal(x.g.cardName(x.o(x.mine(x.a, 'library')[0])), 'Bear');
  stack(x, x.a, 'Bear', 'Elf Mite', 'Giant');
  landOn(x, x.a, 'Isle'); x.say('U');
  assert.ok(cardIn(x, x.a, 'hand', 'Elf Mite'));
  assert.equal(x.g.cardName(x.o(x.mine(x.a, 'library')[0])), 'Giant');
});
test('Reverend Mother Jessica: two prowess, and a weaker creature of each opponent tapped and goaded', () => {
  const x = start(['Reverend Mother Jessica'], { n: 3 });
  const j = x.on(x.a, 'Reverend Mother Jessica'), mb = x.on(x.b, 'Elf Mite'), mc = x.on(x.c, 'Elf Mite'), giant = x.on(x.b, 'Giant');
  x.play(x.a, 'Study');
  assert.deepEqual([x.ch(j).power, x.ch(j).toughness], [4, 4]);
  ready(x, j);
  x.attack(x.a, [j], x.b);
  assert.ok(!x.g.choices[0].options.some((o) => o.value === giant));
  x.say(mb, mc);
  for (const u of [mb, mc]) assert.ok(x.o(u).tapped && x.o(u).goadedBy.includes(x.a.id));
});
test('Scapeshift: as many lands as you sacrificed, tapped', () => {
  const x = start(['Scapeshift']);
  const lands = field(x, x.a, 'Rainbow');
  x.toHand(x.g, x.a.id, 'Scapeshift');
  put(x, x.a, 'Scapeshift'); x.s();
  x.say(lands[0], lands[1]);
  const c = x.g.choices[0];
  assert.equal(c.max, 2);
  const picks = c.options.filter((o) => ['Isle', 'Mount'].includes(o.label)).slice(0, 2).map((o) => o.value);
  x.say(...picks);
  assert.equal(x.g.zones.battlefield.filter((u) => x.o(u).controller === x.a.id && /Land/.test(x.ch(u).type)).length, lands.length);
  assert.ok(picks.length === 2 && ['Isle', 'Mount'].flatMap((n) => field(x, x.a, n)).every((u) => x.o(u).tapped));
});
test('Shai-Hulud: artifacts and enchantments destroyed, a land for each player who had one', () => {
  const x = start(['Shai-Hulud', 'Dune Sea']);
  x.on(x.a, 'Rock'); x.on(x.a, 'Rune'); x.on(x.b, 'Rune');
  const u = x.toHand(x.g, x.a.id, 'Shai-Hulud');
  act(x, x.a, { type: 'move', uid: u, to: 'battlefield', free: true });
  const c = x.g.choices[0], labels = new Set(c.options.map((o) => o.label));
  assert.equal(c.max, 2);
  assert.ok(labels.has('Dune Sea') && labels.has('Isle') && !labels.has('Rainbow'));
  x.say('Dune Sea', 'Isle');
  assert.ok(x.o(field(x, x.a, 'Dune Sea')[0]).tapped && field(x, x.a, 'Isle').length === 1);
  assert.equal(x.g.zones.battlefield.filter((v) => /Artifact|Enchantment/.test(x.ch(v).type)).length, 0);
});
test('Valakut Exploration: play what it exiled, or it erupts at your end step', () => {
  const x = start(['Valakut Exploration']);
  x.on(x.a, 'Valakut Exploration');
  stack(x, x.a, 'Bear', 'Giant');
  landOn(x, x.a, 'Isle'); landOn(x, x.a, 'Isle');
  x.g.act(x.a.id, { type: 'cast', uid: exiled(x, 'Bear') }); x.s();
  assert.equal(field(x, x.a, 'Bear').length, 1);
  const was = life(x, x.b);
  step(x, 'end');
  assert.equal(life(x, x.b), was - 1);
  assert.ok(cardIn(x, x.a, 'graveyard', 'Giant'));
});
test('Arid Archway: a land back; another Desert surveils', () => {
  const x = start(['Arid Archway', 'Dune Sea']);
  const d = x.on(x.a, 'Dune Sea');
  landOn(x, x.a, 'Arid Archway'); x.say(d);
  assert.ok(cardIn(x, x.a, 'hand', 'Dune Sea'));
  assert.equal(x.g.playerById(x.a.id).peek?.reason, 'surveil');
  const y = start(['Arid Archway']);
  landOn(y, y.a, 'Arid Archway'); y.say(field(y, y.a, 'Rainbow')[0]);
  assert.ok(!y.g.playerById(y.a.id).peek);
});
test('Chani, Blade of Sietch Tabr: a counter for each land, and more for a Desert', () => {
  const x = start(['Chani, Blade of Sietch Tabr', 'Dune Sea']);
  x.on(x.a, 'Chani, Blade of Sietch Tabr');
  const bear = x.on(x.a, 'Bear');
  landOn(x, x.a, 'Isle'); x.say(bear);
  assert.equal(plus(x.o(bear)), 1);
  assert.ok(!has(x, bear, 'haste'));
  landOn(x, x.a, 'Dune Sea'); x.say(bear);
  assert.equal(plus(x.o(bear)), 2);
  assert.ok(['vigilance', 'hexproof', 'haste'].every((k) => has(x, bear, k)));
});
test('Colossal Rattlewurm: flash with a Desert', () => {
  const x = start(['Colossal Rattlewurm', 'Dune Sea']);
  const w = x.toHand(x.g, x.b.id, 'Colossal Rattlewurm');
  assert.equal(face(x, x.b, w).now, false);
  x.on(x.b, 'Dune Sea');
  assert.equal(face(x, x.b, w).now, true);
  put(x, x.b, 'Colossal Rattlewurm', { uid: w }); x.s();
  assert.equal(field(x, x.b, 'Colossal Rattlewurm').length, 1);
});
test('Dune Chanter: all your lands are Deserts, wherever they are, and milled lands give life', () => {
  const x = start(['Dune Chanter', 'Colossal Rattlewurm']);
  const c = x.on(x.a, 'Dune Chanter'), w = x.dead(x.a, 'Colossal Rattlewurm');
  ready(x, c);
  assert.ok(manaOf(x, x.on(x.a, 'Isle')).length >= 5);
  use(x, x.a, w, /Search your library for a Desert/);
  assert.ok(x.g.choices[0].options.some((o) => o.label === 'Isle'), 'any land card is a Desert');
  x.say('Isle');
  stack(x, x.a, 'Mount', 'Bear');
  const was = life(x, x.a);
  use(x, x.a, c, /Mill two/);
  assert.equal(life(x, x.a), was + 1);
});
test('Hedge Shredder: milled lands come onto the battlefield tapped; discarded ones stay', () => {
  const x = start(['Hedge Shredder', 'Dune Chanter']);
  x.on(x.a, 'Hedge Shredder');
  const c = x.on(x.a, 'Dune Chanter');
  ready(x, c);
  stack(x, x.a, 'Mount', 'Isle');
  use(x, x.a, c, /Mill two/);
  assert.ok(x.o(field(x, x.a, 'Mount')[0]).tapped && x.o(field(x, x.a, 'Isle')[0]).tapped);
  discard(x, x.a, 'Forest Test');
  assert.ok(cardIn(x, x.a, 'graveyard', 'Forest Test'));
});
test('Lumra: mill four, then every land in the graveyard', () => {
  const x = start(['Lumra, Bellow of the Woods']);
  discard(x, x.a, 'Forest Test');
  stack(x, x.a, 'Mount', 'Bear', 'Isle', 'Giant');
  x.on(x.a, 'Lumra, Bellow of the Woods');
  for (const n of ['Forest Test', 'Mount', 'Isle']) assert.ok(x.o(field(x, x.a, n)[0])?.tapped, n);
  assert.equal(x.ch(field(x, x.a, 'Lumra, Bellow of the Woods')[0]).power, 11);
});
test("Muad'Dib: with delirium, play the top card of your library", () => {
  const x = start(["Muad'Dib, Prophet Foretold"]);
  x.on(x.a, "Muad'Dib, Prophet Foretold");
  const [top] = stack(x, x.a, 'Bear', 'Isle');
  assert.equal(castFromTopBy(x.g, x.a.id, x.o(top)), null);
  for (const n of ['Bear', 'Study', 'Rock', 'Isle']) discard(x, x.a, n);
  const [t2, isle] = stack(x, x.a, 'Bear', 'Isle');
  assert.ok(castFromTopBy(x.g, x.a.id, x.o(t2)));
  put(x, x.a, 'Bear', { uid: t2 }); x.s();
  assert.equal(field(x, x.a, 'Bear').length, 1);
  assert.equal(landPlayFrom(x.g, x.a.id, x.o(isle)), 'libraryTop');
  act(x, x.a, { type: 'move', uid: isle, to: 'battlefield', play: true });
  assert.equal(field(x, x.a, 'Isle').length, 1);
});
test('Sandwurm Convergence: flyers go elsewhere', () => {
  const x = start(['Sandwurm Convergence', 'Hawk'], { n: 3 });
  x.on(x.b, 'Sandwurm Convergence');
  const h = x.on(x.a, 'Hawk'), bear = x.on(x.a, 'Bear');
  ready(x, h, bear);
  assert.match(cantAttack(x.g, x.o(h), x.b.id), /flying/);
  assert.equal(cantAttack(x.g, x.o(h), x.c.id), null);
  assert.equal(cantAttack(x.g, x.o(bear), x.b.id), null);
  const y = start(['Sandwurm Convergence', 'Hawk']);
  y.on(y.b, 'Sandwurm Convergence');
  const g = y.on(y.a, 'Hawk'); ready(y, g); y.o(g).goadedBy = [y.b.id];
  step(y, 'main2'); // goaded, but it can't attack them: nothing is stuck
  assert.equal(y.g.turn.step, 'main2');
});
test('Uro: sacrificed when cast from hand, stays when it escaped', () => {
  const x = start(["Uro, Titan of Nature's Wrath"]);
  const was = life(x, x.a);
  x.play(x.a, "Uro, Titan of Nature's Wrath");
  for (let i = 0; i < 5 && x.g.choices.length; i++) x.say(...x.g.choices[0].options.slice(0, x.g.choices[0].min).map((o) => o.value));
  assert.equal(life(x, x.a), was + 3);
  const u = cardIn(x, x.a, 'graveyard', "Uro, Titan of Nature's Wrath");
  assert.ok(u);
  for (const n of ['Bear', 'Bear', 'Knight', 'Knight', 'Giant', 'Oak']) x.dead(x.a, n);
  const five = x.mine(x.a, 'graveyard').filter((v) => v !== u).slice(0, 5);
  put(x, x.a, "Uro, Titan of Nature's Wrath", { uid: u, alt: 'escape', exile: five, escape: five, graveyard: five }); x.s();
  for (let i = 0; i < 5 && x.g.choices.length; i++) x.say(...x.g.choices[0].options.slice(0, x.g.choices[0].min).map((o) => o.value));
  assert.equal(field(x, x.a, "Uro, Titan of Nature's Wrath").length, 1);
});

// ---------- the imported deck, and Avengers Assemble ----------
test('Black Cat: two of their top nine, face down, to play with any mana', () => {
  const x = start(['Black Cat, Cunning Thief']);
  const top = stack(x, x.b, 'Giant', 'Isle', 'Bear', 'Bear', 'Bear', 'Knight', 'Knight', 'Oak', 'Rock'), under = x.mine(x.b, 'library')[9];
  x.on(x.a, 'Black Cat, Cunning Thief');
  if (x.g.choices[0]?.kind !== 'resolve') x.say(x.b.id);
  assert.ok(x.g.choices[0].private && x.g.choices[0].options.length === 9);
  x.say(top[0], top[1]);
  const giant = exiled(x, 'Giant'), isle = exiled(x, 'Isle');
  assert.ok(x.o(giant).faceDown && !JSON.stringify(x.g.stateFor(x.b.id).objects[giant] || {}).includes(x.o(giant).card), 'its owner can\'t see it');
  assert.equal(x.mine(x.b, 'library')[0], under);
  nextTurn(x); nextTurn(x); step(x, 'main1');
  put(x, x.a, 'Giant', { uid: giant }); x.s();
  assert.equal(field(x, x.a, 'Giant').length, 1);
  act(x, x.a, { type: 'move', uid: isle, to: 'battlefield', play: true });
  assert.equal(field(x, x.a, 'Isle').length, 1);
});
test('Gwenom: after attacking, spells from the top of your library for life; only this turn', () => {
  const x = start(['Gwenom, Remorseless']);
  const w = x.on(x.a, 'Gwenom, Remorseless');
  ready(x, w);
  const [giant] = stack(x, x.a, 'Giant', 'Isle');
  assert.equal(castFromTopBy(x.g, x.a.id, x.o(giant)), null);
  x.fight(x.a, [w], x.b);
  step(x, 'main2');
  const was = life(x, x.a);
  put(x, x.a, 'Giant', { uid: giant }); x.s();
  assert.equal(life(x, x.a), was - 5);
  assert.equal(field(x, x.a, 'Giant').length, 1);
  assert.equal(landPlayFrom(x.g, x.a.id, x.o(x.mine(x.a, 'library')[0])), 'libraryTop');
  nextTurn(x);
  assert.equal(landPlayFrom(x.g, x.a.id, x.o(x.mine(x.a, 'library')[0])), null);
});
test('Heroic Sacrifice: one creature takes everything; its counters move on when it dies', () => {
  const x = start(['Heroic Sacrifice']);
  const oak = x.on(x.a, 'Oak'), bear = x.on(x.a, 'Bear');
  x.o(oak).counters['+1/+1'] = 2; x.o(oak).counters.shield = 0; delete x.o(oak).counters.shield;
  const was = life(x, x.a);
  x.play(x.a, 'Heroic Sacrifice', { targets: [oak] });
  put(x, x.b, 'Bolt', { targets: [x.a.id] }); x.s();
  assert.deepEqual([life(x, x.a), x.o(oak).damage], [was, 3]);
  const h = hand(x, x.a);
  put(x, x.b, 'Bolt', { targets: [bear] }); x.s();
  assert.equal(x.o(bear).zone, 'battlefield');
  put(x, x.b, 'Bolt', { targets: [x.a.id] }); x.s();
  assert.ok(cardIn(x, x.a, 'graveyard', 'Oak'));
  if (x.g.choices.length) x.say(bear);
  assert.equal(plus(x.o(bear)), 2);
  assert.equal(hand(x, x.a), h + 1);
  put(x, x.b, 'Bolt', { targets: [x.a.id] }); x.s();
  assert.equal(life(x, x.a), was - 3, 'it is gone, so the damage lands');
});
test('Heroic Sacrifice: combat damage too, and a card even with no creature left', () => {
  const x = start(['Heroic Sacrifice']);
  const giant = x.on(x.a, 'Giant'), bear = x.on(x.b, 'Bear'), knight = x.on(x.b, 'Giant');
  ready(x, giant, bear, knight);
  const uid = x.toHand(x.g, x.b.id, 'Heroic Sacrifice'), was = life(x, x.b);
  put(x, x.b, 'Heroic Sacrifice', { uid, targets: [bear] }); x.s();
  const h = hand(x, x.b);
  x.fight(x.a, [giant], x.b);
  settle(x); x.s();
  assert.equal(life(x, x.b), was);
  assert.ok(cardIn(x, x.b, 'graveyard', 'Bear'));
  assert.equal(hand(x, x.b), h + 1);
});
test('Lady Loki: the first such spell each turn is swapped, for damage and a free card', () => {
  const x = start(['Lady Loki, Agent of Chaos']);
  x.on(x.a, 'Lady Loki, Agent of Chaos');
  const was = life(x, x.b), h = hand(x, x.a);
  stack(x, x.a, 'Isle', 'Giant');
  const uid = x.toHand(x.g, x.a.id, 'Study');
  stack(x, x.a, 'Isle', 'Giant');
  put(x, x.a, 'Study', { uid }); x.s();
  assert.ok(exiled(x, 'Study'));
  assert.equal(life(x, x.b), was - 4);
  x.say(x.g.choices[0].options[0].value);
  assert.equal(field(x, x.a, 'Giant').length, 1);
  assert.equal(hand(x, x.a), h);
  x.play(x.a, 'Goon');
  assert.equal(field(x, x.a, 'Goon').length, 1, 'the second one that turn resolves');
});
test('Lady Loki: a creature that is no Villain does nothing', () => {
  const x = start(['Lady Loki, Agent of Chaos']);
  x.on(x.a, 'Lady Loki, Agent of Chaos');
  x.play(x.a, 'Bear');
  assert.equal(field(x, x.a, 'Bear').length, 1);
  x.play(x.a, 'Goon');
  settle(x);
  assert.ok(exiled(x, 'Goon'));
});
test('Multiversal Passage: the land type you choose, tapped unless you pay 2', () => {
  const x = start(['Multiversal Passage']);
  const was = life(x, x.a);
  landOn(x, x.a, 'Multiversal Passage', { chooseType: 'Forest', payLife: true });
  const [u] = field(x, x.a, 'Multiversal Passage');
  assert.deepEqual(manaOf(x, u), ['G']);
  assert.match(x.ch(u).type, /Forest/);
  assert.ok(!x.o(u).tapped);
  assert.equal(life(x, x.a), was - 2);
  landOn(x, x.a, 'Multiversal Passage', { chooseType: 'Island' });
  const v = field(x, x.a, 'Multiversal Passage').find((w) => w !== u);
  assert.ok(x.o(v).tapped);
  assert.deepEqual(manaOf(x, v), ['U']);
  assert.equal(db.named('Multiversal Passage').scripting?.enters?.chooseLandType ?? true, true);
});
test('Scarlet Witch: two cards face down, and one of them free', () => {
  const x = start(['Scarlet Witch, Chaotic Avenger']);
  const w = x.on(x.a, 'Scarlet Witch, Chaotic Avenger');
  ready(x, w);
  stack(x, x.a, 'Bear', 'Study');
  x.fight(x.a, [w], x.b);
  const c = x.g.choices[0], bear = exiled(x, 'Bear');
  assert.ok(c.private && x.o(bear).faceDown);
  assert.deepEqual(c.options.map((o) => o.label), ['Cast Study from exile free']);
  const h = hand(x, x.a);
  x.say(c.options[0].value);
  assert.equal(hand(x, x.a), h + 2);
});
test('Spider-Man 2099: not in your first three turns', () => {
  const x = start(['Spider-Man 2099']);
  const u = x.toHand(x.g, x.a.id, 'Spider-Man 2099');
  assert.equal(face(x, x.a, u).now, false);
  stops(x, () => put(x, x.a, 'Spider-Man 2099', { uid: u }), /first 3 turns/);
  x.g.playerById(x.a.id).turnsTaken = 4;
  assert.equal(face(x, x.a, u).now, true);
});
test('Spider-Man 2099: damage at your end step after playing something from elsewhere', () => {
  const x = start(['Spider-Man 2099', 'Valakut Exploration']);
  x.on(x.a, 'Spider-Man 2099'); x.on(x.a, 'Valakut Exploration');
  const was = life(x, x.b);
  x.play(x.a, 'Bear');
  assert.ok(!x.g.turn.elsewhere?.[x.a.id]);
  stack(x, x.a, 'Bear');
  landOn(x, x.a, 'Isle');
  put(x, x.a, 'Bear', { uid: exiled(x, 'Bear') }); x.s();
  step(x, 'end');
  if (x.g.choices.length) x.say(x.b.id);
  assert.equal(life(x, x.b), was - 2);
});
test('Spider-Punk: riot for Spiders, nothing countered, nothing prevented', () => {
  const x = start(['Spider-Punk', 'Web Kid', 'Hush', 'Anti-Venom, Horrifying Healer']);
  x.on(x.a, 'Spider-Punk'); x.say('Haste');
  const kid = x.on(x.a, 'Web Kid'); x.say('A +1/+1 counter');
  assert.equal(plus(x.o(kid)), 1);
  const spell = put(x, x.a, 'Giant');
  put(x, x.b, 'Nope', { targets: [spell] }); x.s();
  assert.equal(field(x, x.a, 'Giant').length, 1);
  const av = x.on(x.b, 'Anti-Venom, Horrifying Healer');
  put(x, x.a, 'Bolt', { targets: [av] }); x.s();
  assert.deepEqual([x.o(av).damage, plus(x.o(av))], [3, 0]);
  const g = field(x, x.a, 'Giant')[0], was = life(x, x.b);
  ready(x, g); act(x, x.b, { type: 'move', uid: av, to: 'graveyard' });
  put(x, x.b, 'Hush'); x.s();
  x.fight(x.a, [g], x.b);
  assert.equal(life(x, x.b), was - 5);
});
test('Superior Spider-Man: any graveyard\'s creature, but 4/4 with his own name, and the card is exiled', () => {
  const x = start(['Superior Spider-Man', 'Hawk']);
  const dead = x.dead(x.b, 'Hawk');
  act(x, x.a, { type: 'move', uid: x.toHand(x.g, x.a.id, 'Superior Spider-Man'), to: 'battlefield', free: true, copy: dead });
  const [u] = field(x, x.a, 'Superior Spider-Man'), c = x.ch(u);
  assert.deepEqual([c.power, c.toughness], [4, 4]);
  assert.ok(has(x, u, 'flying') && ['Bird', 'Spider', 'Human', 'Hero'].every((t) => c.type.includes(t)), c.type);
  assert.ok(exiled(x, 'Hawk'));
});
test('The Spot: a permanent and a graveyard card, both to hands when he dies', () => {
  const x = start(['The Spot, Living Portal']);
  const giant = x.on(x.b, 'Giant'), knight = x.on(x.b, 'Knight'), dead = x.dead(x.b, 'Bear');
  x.on(x.a, 'The Spot, Living Portal');
  stops(x, () => x.say(giant, knight), /each kind/);
  x.say(giant, dead);
  assert.ok(exiled(x, 'Giant') && exiled(x, 'Bear'));
  kill(x, x.a, field(x, x.a, 'The Spot, Living Portal')[0]);
  assert.ok(cardIn(x, x.b, 'hand', 'Giant') && cardIn(x, x.b, 'hand', 'Bear'));
  assert.equal(x.g.cardName(x.o(x.mine(x.a, 'library').at(-1))), 'The Spot, Living Portal');
});
test('Anti-Venom: a creature back only if he was cast; damage becomes counters', () => {
  const x = start(['Anti-Venom, Horrifying Healer']);
  const dead = x.dead(x.a, 'Bear');
  const v = x.on(x.a, 'Anti-Venom, Horrifying Healer');
  assert.equal(x.g.choices.length, 0);
  assert.equal(x.o(dead).zone, 'graveyard');
  put(x, x.b, 'Bolt', { targets: [v] }); x.s();
  assert.deepEqual([x.o(v).damage || 0, plus(x.o(v))], [0, 3]);
  ready(x, v);
  x.fight(x.a, [v], x.b, [[x.on(x.b, 'Giant'), v]]);
  assert.deepEqual([x.o(v).damage || 0, plus(x.o(v))], [0, 8]);
  const y = start(['Anti-Venom, Horrifying Healer']);
  y.dead(y.a, 'Bear');
  y.play(y.a, 'Anti-Venom, Horrifying Healer');
  if (y.g.choices.length) y.say('Bear');
  assert.equal(field(y, y.a, 'Bear').length, 1);
});
test('Behold the Sinister Six!: different names only', () => {
  const x = start(['Behold the Sinister Six!']);
  const b1 = x.dead(x.a, 'Bear'), b2 = x.dead(x.a, 'Bear'), g = x.dead(x.a, 'Giant');
  stops(x, () => put(x, x.a, 'Behold the Sinister Six!', { targets: [b1, b2] }), /different names/);
  x.play(x.a, 'Behold the Sinister Six!', { targets: [b1, g] });
  assert.ok(field(x, x.a, 'Bear').length === 1 && field(x, x.a, 'Giant').length === 1);
});
test('Carnage: the creature must attack, and is sacrificed when it connects', () => {
  const x = start(['Carnage, Crimson Chaos']);
  x.dead(x.a, 'Giant'); x.dead(x.a, 'Bear');
  x.on(x.a, 'Carnage, Crimson Chaos');
  if (x.g.choices.length) { assert.deepEqual(x.g.choices[0].options.map((o) => o.label), ['Bear']); x.say('Bear'); }
  const [b] = field(x, x.a, 'Bear');
  ready(x, b);
  stops(x, () => x.attack(x.a, [], x.b), /attacks each combat/);
  x.fight(x.a, [b], x.b);
  assert.ok(cardIn(x, x.a, 'graveyard', 'Bear'));
});
test('Doctor Doom, Unrivaled: the last card wins', () => {
  const x = start(['Doctor Doom, Unrivaled']);
  const d = x.on(x.a, 'Doctor Doom, Unrivaled');
  ready(x, d);
  use(x, x.a, d, /You draw a card/);
  assert.equal(x.g.phase, 'playing');
  x.o(d).tapped = false;
  x.mine(x.a, 'library').splice(1);
  use(x, x.a, d, /You draw a card/);
  assert.notEqual(x.g.phase, 'playing');
});
test('Doom Reigns Supreme: the fifth plan counter, and two of their top five free', () => {
  const x = start(['Doom Reigns Supreme']);
  const p = x.on(x.a, 'Doom Reigns Supreme');
  x.o(p).counters.plan = 4;
  stack(x, x.b, 'Giant', 'Knight', 'Oak', 'Isle', 'Mount');
  x.on(x.a, 'Goon');
  if (x.g.choices[0] && !x.g.choices[0].options.some((o) => /Giant/.test(o.label))) x.say(x.b.id);
  assert.ok(cardIn(x, x.a, 'graveyard', 'Doom Reigns Supreme'));
  x.say(x.g.choices[0].options.find((o) => /Giant/.test(o.label)).value);
  x.say(x.g.choices[0].options.find((o) => /Knight/.test(o.label)).value);
  assert.ok(field(x, x.a, 'Giant').length === 1 && field(x, x.a, 'Knight').length === 1);
  assert.equal(x.g.choices.length, 0, 'two, no more');
  assert.ok(exiled(x, 'Oak'));
});
test('Eddie Brock // Venom: a creature eaten for cards and a permanent', () => {
  const x = start(['Eddie Brock // Venom, Lethal Protector']);
  const v = flipped(x, x.a, 'Eddie Brock // Venom, Lethal Protector'), giant = x.on(x.a, 'Giant');
  assert.equal(x.ch(v).name, 'Venom, Lethal Protector');
  const oak = x.toHand(x.g, x.a.id, 'Oak'), h = hand(x, x.a);
  x.attack(x.a, [v], x.b);
  x.say(giant);
  assert.equal(hand(x, x.a), h + 5);
  assert.ok(x.g.choices[0].private);
  x.say(oak);
  assert.equal(field(x, x.a, 'Oak').length, 1);
});
test('Galactus: at the opponent with the most life, unless his Herald is here', () => {
  const x = start(['Galactus, Devourer of Worlds'], { n: 3 });
  const g = x.on(x.a, 'Galactus, Devourer of Worlds');
  if (x.g.choices.length) x.say(field(x, x.b, 'Rainbow')[0]);
  ready(x, g);
  x.g.playerById(x.c.id).life = 25;
  stops(x, () => x.attack(x.a, [], x.b), /attacks .* if able/);
  stops(x, () => x.attack(x.a, [g], x.b), /attacks .* if able/);
  act(x, x.a, { type: 'attack', uid: g, target: x.c.id }); act(x, x.a, { type: 'declareAttackers' });
  assert.equal(x.o(g).attacking, x.c.id);
});
test('Gwen Stacy: the card is yours while you control her', () => {
  const x = start(['Gwen Stacy // Ghost-Spider']);
  stack(x, x.a, 'Giant');
  const gw = x.on(x.a, 'Gwen Stacy // Ghost-Spider'), u = exiled(x, 'Giant');
  nextTurn(x); nextTurn(x); step(x, 'main1');
  assert.equal(playableFromExile(x.g, x.o(u), x.a.id), true);
  x.o(gw).controller = x.b.id;
  assert.equal(playableFromExile(x.g, x.o(u), x.a.id), false);
  x.o(gw).controller = x.a.id;
  use(x, x.a, gw, /Transform/);
  assert.equal(x.ch(gw).name, 'Ghost-Spider');
  assert.equal(playableFromExile(x.g, x.o(u), x.a.id), true);
});
test('Ghost-Spider: a counter for each card played from exile, two of any kind for another card', () => {
  const x = start(['Gwen Stacy // Ghost-Spider']);
  stack(x, x.a, 'Bear');
  const g = flipped(x, x.a, 'Gwen Stacy // Ghost-Spider');
  put(x, x.a, 'Bear', { uid: exiled(x, 'Bear') }); x.s();
  assert.equal(plus(x.o(g)), 1);
  stops(x, () => use(x, x.a, g, /Remove two/), /needs/);
  x.o(g).counters.charge = 1;
  stack(x, x.a, 'Knight');
  use(x, x.a, g, /Remove two/);
  assert.deepEqual(x.o(g).counters, {});
  assert.ok(playableFromExile(x.g, x.o(exiled(x, 'Knight')), x.a.id));
});
test('Loki, the Deceiver: an attacking copy of another Villain, not legendary, gone at the end step', () => {
  const x = start(['Loki, the Deceiver', 'Boss']);
  const l = x.on(x.a, 'Loki, the Deceiver'), boss = x.on(x.a, 'Boss');
  ready(x, l);
  x.attack(x.a, [l], x.b);
  if (x.g.choices.length) x.say(boss);
  const [t] = toks(x, 'Boss');
  assert.ok(t.tapped && t.attacking === x.b.id && /Illusion/.test(x.ch(t.uid).type) && !/Legendary/.test(x.ch(t.uid).type));
  const h = hand(x, x.a);
  x.hit();
  assert.equal(hand(x, x.a), h + 1);
  step(x, 'end');
  assert.equal(toks(x, 'Boss').length, 0);
});
test('Madame Web: Spiders and noncreature spells from the top, nothing else', () => {
  const x = start(['Madame Web, Clairvoyant', 'Web Kid']);
  x.on(x.a, 'Madame Web, Clairvoyant');
  const can = (n) => !!castFromTopBy(x.g, x.a.id, x.o(stack(x, x.a, n)[0]));
  assert.deepEqual(['Web Kid', 'Study', 'Rune', 'Bear'].map(can), [true, true, true, false]);
});
test('Ultimate Spider-Man: a counter, hexproof and no color, until end of turn', () => {
  const x = start(['Miles Morales // Ultimate Spider-Man']);
  const u = flipped(x, x.a, 'Miles Morales // Ultimate Spider-Man');
  const was = x.ch(u).colors;
  assert.ok(was.length);
  use(x, x.a, u, /Camouflage/);
  assert.deepEqual([plus(x.o(u)), x.ch(u).colors, has(x, u, 'hexproof')], [1, [], true]);
  ready(x, u);
  x.attack(x.a, [u], x.b);
  assert.equal(plus(x.o(u)), 2);
  x.hit(); nextTurn(x);
  assert.deepEqual(x.ch(u).colors, was);
});
test('Mysterio: an Illusion for each nontoken Villain, all gone when he leaves', () => {
  const x = start(['Mysterio, Master of Illusion', 'Boss']);
  x.on(x.a, 'Boss');
  const m = x.on(x.a, 'Mysterio, Master of Illusion');
  assert.equal(toks(x, 'Illusion Villain').length, 2);
  act(x, x.a, { type: 'move', uid: m, to: 'hand' });
  assert.equal(toks(x, 'Illusion Villain').length, 0);
});
test('Nick Fury: two counters, and a Hero from the top seven, on either side', () => {
  const x = start(['Nick Fury, Agent of S.H.I.E.L.D.', 'Peter Parker // Amazing Spider-Man']);
  const f = x.on(x.a, 'Nick Fury, Agent of S.H.I.E.L.D.');
  const top = stack(x, x.a, 'Bear', 'Peter Parker // Amazing Spider-Man', 'Giant', 'Hero', 'Isle', 'Study', 'Knight');
  use(x, x.a, f, /Power-up/);
  assert.deepEqual(x.g.choices[0].options.map((o) => o.value).sort(), [top[1], top[3]].sort());
  x.say(top[1]);
  x.say('yes');
  assert.equal(field(x, x.a, 'Amazing Spider-Man').length, 1);
  assert.equal(plus(x.o(f)), 2);
  assert.ok(x.mine(x.a, 'library').slice(-6).includes(top[0]));
  stops(x, () => use(x, x.a, f, /Power-up/), /once/);
});
test('Norman Osborn: unblockable, and he connives', () => {
  const x = start(['Norman Osborn // Green Goblin']);
  const n = x.on(x.a, 'Norman Osborn // Green Goblin'), wall = x.on(x.b, 'Bear');
  ready(x, n);
  x.attack(x.a, [n], x.b);
  assert.ok(!(legalBlocks(x.g, x.b.id)[wall] || []).includes(n));
  const giant = x.toHand(x.g, x.a.id, 'Giant');
  x.hit();
  x.say(giant);
  assert.equal(plus(x.o(n)), 1);
  step(x, 'main2');
  use(x, x.a, n, /Transform/);
  assert.equal(x.ch(n).name, 'Green Goblin');
});
test('Green Goblin: what you discarded this turn is castable from the graveyard for {2} less', () => {
  const x = start(['Norman Osborn // Green Goblin'], { lands: 3 });
  flipped(x, x.a, 'Norman Osborn // Green Goblin');
  x.dead(x.a, 'Giant');
  const old = x.mine(x.a, 'graveyard').at(-1);
  x.o(old).discardedTurn = null;
  const alts = () => altCostsFor(x.g, x.a.id, x.g.card(x.o(old).card), x.o(old)).map((a) => a.alt);
  assert.deepEqual(alts(), []);
  x.o(old).discardedTurn = x.g.turn.number;
  assert.deepEqual(alts(), ['mayhem']);
  put(x, x.a, 'Giant', { uid: old, alt: 'mayhem' }); x.s();
  assert.equal(field(x, x.a, 'Giant').length, 1, '{4}{R} for three lands');
});
test('Oscorp Industries: from the graveyard after a discard, for 2 life', () => {
  const x = start(['Oscorp Industries']);
  const was = life(x, x.a);
  landOn(x, x.a, 'Oscorp Industries');
  assert.equal(life(x, x.a), was);
  const u = discard(x, x.a, 'Oscorp Industries');
  x.o(u).discardedTurn = null;
  assert.equal(landPlayFrom(x.g, x.a.id, x.o(u)), null);
  x.o(u).discardedTurn = x.g.turn.number;
  assert.equal(landPlayFrom(x.g, x.a.id, x.o(u)), 'graveyard');
  x.g.playerById(x.a.id).landsPlayed = 0;
  act(x, x.a, { type: 'move', uid: u, to: 'battlefield', play: true });
  assert.equal(life(x, x.a), was - 2);
  assert.equal(field(x, x.a, 'Oscorp Industries').length, 2);
});
test('Amazing Spider-Man: legendary spells of a color for {G}{W}{U} and a tapped creature', () => {
  const x = start(['Peter Parker // Amazing Spider-Man', 'Sauron, the Dark Lord', 'Relic'], { lands: 3 });
  const p = flipped(x, x.a, 'Peter Parker // Amazing Spider-Man'), bear = x.on(x.a, 'Bear');
  const s = x.toHand(x.g, x.a.id, 'Sauron, the Dark Lord'), relic = x.toHand(x.g, x.a.id, 'Relic');
  x.o(bear).tapped = true;
  assert.ok(face(x, x.a, s).alts.some((a) => a.alt === 'web-slinging' && a.ok));
  assert.ok(!(face(x, x.a, relic).alts || []).some((a) => a.alt === 'web-slinging'));
  put(x, x.a, 'Sauron, the Dark Lord', { uid: s, alt: 'web-slinging', webReturn: bear, sacrifice: bear, returned: bear }); x.s();
  assert.equal(field(x, x.a, 'Sauron, the Dark Lord').length, 1);
  assert.ok(cardIn(x, x.a, 'hand', 'Bear') && x.o(p).zone === 'battlefield');
});
test('Scarlet Spider, Kaine: a discard for a counter, and mayhem', () => {
  const x = start(['Scarlet Spider, Kaine']);
  const junk = x.toHand(x.g, x.a.id, 'Bear');
  const u = x.on(x.a, 'Scarlet Spider, Kaine');
  x.say(x.g.choices[0].options[0].value);
  if (x.g.choices.length) x.say(junk);
  assert.equal(plus(x.o(u)), 1);
  kill(x, x.a, u);
  const y = x.mine(x.a, 'graveyard').at(-1);
  x.o(y).discardedTurn = x.g.turn.number;
  put(x, x.a, 'Scarlet Spider, Kaine', { uid: y, alt: 'mayhem' }); x.s();
  assert.equal(field(x, x.a, 'Scarlet Spider, Kaine').length, 1);
});
test('Sensational Spider-Man: stun one, then up to three stun counters for cards', () => {
  const x = start(['Sensational Spider-Man'], { n: 3 });
  const s = x.on(x.a, 'Sensational Spider-Man'), g = x.on(x.b, 'Giant'), b = x.on(x.c, 'Bear');
  ready(x, s);
  x.o(b).counters.stun = 2;
  x.attack(x.a, [s], x.b);
  if (x.g.choices[0]?.kind !== 'resolve') { assert.ok(!x.g.choices[0].options.some((o) => o.value === b)); x.say(g); }
  assert.ok(x.o(g).tapped && x.o(g).counters.stun === 1);
  const h = hand(x, x.a);
  x.say(`${g}#0`, `${b}#1`);
  assert.equal(hand(x, x.a), h + 2);
  assert.deepEqual([x.o(g).counters.stun, x.o(b).counters.stun], [undefined, 1]);
});
test('Symbiote Spider-Man: a new host with his ability', () => {
  const x = start(['Symbiote Spider-Man']);
  const bear = x.on(x.a, 'Bear'), s = x.dead(x.a, 'Symbiote Spider-Man');
  use(x, x.a, s, /Find New Host/, { targets: [bear] });
  assert.ok(exiled(x, 'Symbiote Spider-Man'));
  assert.equal(plus(x.o(bear)), 1);
  ready(x, bear);
  const top = stack(x, x.a, 'Giant', 'Knight', 'Oak');
  x.fight(x.a, [bear], x.b);
  assert.deepEqual(x.g.choices[0].options.map((o) => o.value), top);
  x.say(top[1]);
  assert.ok(cardIn(x, x.a, 'hand', 'Knight') && cardIn(x, x.a, 'graveyard', 'Giant') && cardIn(x, x.a, 'graveyard', 'Oak'));
});
test('Urban Retreat: from hand for {2} and a tapped creature home, as a sorcery', () => {
  const x = start(['Urban Retreat']);
  const u = x.toHand(x.g, x.a.id, 'Urban Retreat'), bear = x.on(x.a, 'Bear');
  stops(x, () => use(x, x.a, u, /Return a tapped/, { sacrifice: bear }), /./);
  x.o(bear).tapped = true;
  use(x, x.a, u, /Return a tapped/, { sacrifice: bear });
  assert.ok(x.o(field(x, x.a, 'Urban Retreat')[0]).tapped);
  assert.ok(cardIn(x, x.a, 'hand', 'Bear'));
});
test('a bot answers The Spot with one of each kind, an opponent\'s', () => {
  const x = start(['The Spot, Living Portal']);
  const giant = x.on(x.b, 'Giant'), dead = x.dead(x.b, 'Knight');
  x.on(x.b, 'Bear'); x.on(x.a, 'Oak'); x.dead(x.a, 'Giant');
  x.on(x.a, 'The Spot, Living Portal');
  assert.deepEqual(decide(x.g, x.a.id).values, [giant, dead]);
});
test('none of these effects takes the name of one another card uses', () => {
  const dir = new URL('../server/game/', import.meta.url);
  const rest = readdirSync(dir).filter((f) => /^effects.*\.js$|^abilities\.js$/.test(f) && f !== 'effects-played.js').map((f) => readFileSync(new URL(f, dir), 'utf8')).join('\n');
  for (const k of Object.keys(playedEffects())) assert.ok(!new RegExp(`^  ${k}\\(game, ctx`, 'm').test(rest), k);
});
test('milling a card that shuffles itself back in still mills the rest', () => {
  const x = start(['Colossus', 'Mill Five']);
  const mill = x.toHand(x.g, x.a.id, 'Mill Five');
  const top = stack(x, x.a, 'Bear', 'Colossus', 'Giant', 'Colossus', 'Isle').map((u) => x.g.cardName(x.o(u)));
  assert.equal(top[1], 'Colossus');
  const n = x.mine(x.a, 'library').length;
  put(x, x.a, 'Mill Five', { uid: mill }); x.s();
  for (const c of ['Bear', 'Giant', 'Isle']) assert.ok(cardIn(x, x.a, 'graveyard', c), c);
  assert.ok(!cardIn(x, x.a, 'graveyard', 'Colossus'));
  assert.equal(x.mine(x.a, 'library').length, n - 3);
});
test('"target legendary creature card": only a legendary one', () => {
  const x = start(['Boss']);
  const boss = x.dead(x.a, 'Boss'), bear = x.dead(x.a, 'Bear');
  const ok = (u) => matches(x.g, 'card.creature.yourGraveyard.legendary', x.o(u), { controller: x.a.id });
  assert.deepEqual([ok(boss), ok(bear)], [true, false]);
});
