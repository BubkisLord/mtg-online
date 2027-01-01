// The twelfth batch of the most-played Commander cards (1 Jan 2027): each card of cards/scripts-widen12.js, with its real text.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { widenTable } from './widen-table.js';
import { twoFaced } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';
import { castableFor, manaAbilitiesOf } from '../server/game/mana.js';
import { millCards, setController } from '../server/game/zones.js';
import { cantBlock } from '../server/game/combat.js';
import { WIDEN12_SCRIPTS } from '../server/cards/scripts-widen12.js';

// [name, cost, type, text, power/toughness, keywords]
const REAL = [
  ["Psychic Frog","{U}{B}","Creature — Frog","Whenever this creature deals combat damage to a player or planeswalker, draw a card.\nDiscard a card: Put a +1/+1 counter on this creature.\nExile three cards from your graveyard: This creature gains flying until end of turn.","1/2",null],
  ["Tempt with Bunnies","{2}{W}","Sorcery","Tempting Offer — Draw a card and create a 1/1 white Rabbit creature token. Then each opponent may draw a card and create a 1/1 white Rabbit creature token. For each opponent who does, you draw a card and you create a 1/1 white Rabbit creature token.","",["Tempting offer"]],
  ["Crystal Skull, Isu Spyglass","{2}{U}{U}","Legendary Artifact","You may look at the top card of your library any time.\nYou may play historic lands and cast historic spells from the top of your library. (Artifacts, legendaries, and Sagas are historic.)\n{T}: Add {U}.","",null],
  ["Will of the Jeskai","{3}{R}","Sorcery","Choose one. If you control a commander as you cast this spell, you may choose both instead.\n• Each player may discard their hand and draw five cards.\n• Each instant and sorcery card in your graveyard gains flashback until end of turn. The flashback cost is equal to its mana cost.","",null],
  ["The Queen of Dale","{1}{W}","Legendary Creature — Human Noble","Whenever an opponent casts their first noncreature spell each turn, you recruit. (Draw a card, then discard a card. If you discarded a nonland card, create a 1/1 white Human Soldier creature token.)","2/1",["Recruit"]],
  ["Intuition","{2}{U}","Instant","Search your library for three cards and reveal them. Target opponent chooses one. Put that card into your hand and the rest into your graveyard. Then shuffle.","",null],
  ["Stormfist Crusader","{B}{R}","Creature — Human Knight","Menace\nAt the beginning of your upkeep, each player draws a card and loses 1 life.","2/2",["Menace"]],
  ["Horn of Greed","{3}","Artifact","Whenever a player plays a land, that player draws a card.","",null],
  ["Kwain, Itinerant Meddler","{W}{U}","Legendary Creature — Rabbit Wizard","{T}: Each player may draw a card, then each player who drew a card this way gains 1 life.","1/3",null],
  ["Bone Miser","{4}{B}","Creature — Zombie Wizard","Whenever you discard a creature card, create a 2/2 black Zombie creature token.\nWhenever you discard a land card, add {B}{B}.\nWhenever you discard a noncreature, nonland card, draw a card.","4/4",null],
  ["Agent of Treachery","{5}{U}{U}","Creature — Human Rogue","When this creature enters, gain control of target permanent.\nAt the beginning of your end step, if you control three or more permanents you don't own, draw three cards.","2/3",null],
  ["Birthing Pod","{3}{G/P}","Artifact","({G/P} can be paid with either {G} or 2 life.)\n{1}{G/P}, {T}, Sacrifice a creature: Search your library for a creature card with mana value equal to 1 plus the sacrificed creature's mana value, put that card onto the battlefield, then shuffle. Activate only as a sorcery.","",null],
  ["Kederekt Parasite","{B}","Creature — Horror","Whenever an opponent draws a card, if you control a red permanent, you may have this creature deal 1 damage to that player.","1/1",null],
  ["Niv-Mizzet, Visionary","{4}{U}{R}","Legendary Creature — Dragon Wizard","Flying\nYou have no maximum hand size.\nWhenever a source you control deals noncombat damage to an opponent, you draw that many cards.","5/5",["Flying"]],
  ["Tandem Lookout","{2}{U}","Creature — Human Scout","Soulbond (You may pair this creature with another unpaired creature when either enters. They remain paired for as long as you control both of them.)\nAs long as Tandem Lookout is paired with another creature, each of those creatures has \"Whenever this creature deals damage to an opponent, draw a card.\"","2/1",["Soulbond"]],
  ["Monstrous Vortex","{3}{G}","Enchantment","Whenever you cast a creature spell with power 5 or greater, discover X, where X is that spell's mana value. (Exile cards from the top of your library until you exile a nonland card with that mana value or less. Cast it without paying its mana cost or put it into your hand. Put the rest on the bottom in a random order.)","",["Discover"]],
  ["Dracogenesis","{6}{R}{R}","Enchantment","You may cast Dragon spells without paying their mana costs.","",null],
  ["Semblance Anvil","{3}","Artifact","Imprint — When this artifact enters, you may exile a nonland card from your hand.\nSpells you cast that share a card type with the exiled card cost {2} less to cast.","",["Imprint"]],
  ["Urza's Workshop","","Land — Urza's","{T}: Add {C}.\nMetalcraft — {T}: Add {C} for each Urza's land you control. Activate only if you control three or more artifacts.","",["Metalcraft"]],
  ["Perpetual Timepiece","{2}","Artifact","{T}: Mill two cards. (Put the top two cards of your library into your graveyard.)\n{2}, Exile this artifact: Shuffle any number of target cards from your graveyard into your library.","",["Mill"]],
  ["Singularity Rupture","{3}{U}{B}{B}","Sorcery","Destroy all creatures, then any number of target players each mill half their library, rounded down.","",["Mill"]],
  ["Fractured Sanity","{U}{U}{U}","Sorcery","Each opponent mills fourteen cards.\nCycling {1}{U} ({1}{U}, Discard this card: Draw a card.)\nWhen you cycle this card, each opponent mills four cards.","",["Mill","Cycling"]],
  ["Bruvac the Grandiloquent","{2}{U}","Legendary Creature — Human Advisor","If an opponent would mill one or more cards, they mill twice that many cards instead. (To mill a card, a player puts the top card of their library into their graveyard.)","1/4",["Mill"]],
  ["Rise of the Witch-king","{2}{B}{G}","Sorcery","Each player sacrifices a creature of their choice. If you sacrificed a creature this way, you may return another permanent card from your graveyard to the battlefield.","",null],
  ["Bloodline Bidding","{6}{B}{B}","Sorcery","Convoke (Your creatures can help cast this spell. Each creature you tap while casting this spell pays for {1} or one mana of that creature's color.)\nChoose a creature type. Return all creature cards of the chosen type from your graveyard to the battlefield.","",["Convoke"]],
  ["The Eldest Reborn","{4}{B}","Enchantment — Saga","(As this Saga enters and after your draw step, add a lore counter. Sacrifice after III.)\nI — Each opponent sacrifices a creature or planeswalker of their choice.\nII — Each opponent discards a card.\nIII — Put target creature or planeswalker card from a graveyard onto the battlefield under your control.","",null],
  ["Liesa, Forgotten Archangel","{2}{W}{W}{B}","Legendary Creature — Angel","Flying, lifelink\nWhenever another nontoken creature you control dies, return that card to its owner's hand at the beginning of the next end step.\nIf a creature an opponent controls would die, exile it instead.","4/5",["Flying","Lifelink"]],
  ["Ruthless Technomancer","{3}{B}","Creature — Human Wizard","When this creature enters, you may sacrifice another creature you control. If you do, create a number of Treasure tokens equal to that creature's power.\n{2}{B}, Sacrifice X artifacts: Return target creature card with power X or less from your graveyard to the battlefield. X can't be 0.","2/4",["Treasure"]],
  ["Masked Vandal","{1}{G}","Creature — Shapeshifter","Changeling (This card is every creature type.)\nWhen this creature enters, you may exile a creature card from your graveyard. If you do, exile target artifact or enchantment an opponent controls.","1/3",["Changeling"]],
  ["Qarsi Revenant","{1}{B}{B}","Creature — Vampire","Flying, deathtouch, lifelink\nRenew — {2}{B}, Exile this card from your graveyard: Put a flying counter, a deathtouch counter, and a lifelink counter on target creature. Activate only as a sorcery.","3/3",["Deathtouch","Flying","Lifelink","Renew"]],
  ["Insidious Fungus","{G}","Creature — Fungus","{2}, Sacrifice this creature: Choose one —\n• Destroy target artifact.\n• Destroy target enchantment.\n• Draw a card. Then you may put a land card from your hand onto the battlefield tapped.","1/2",null],
  ["Time Warp","{3}{U}{U}","Sorcery","Target player takes an extra turn after this one.","",null],
  ["Flicker of Fate","{1}{W}","Instant","Exile target creature or enchantment, then return it to the battlefield under its owner's control.","",null],
  ["Wild Magic Surge","{R}{R}","Instant","Destroy target permanent an opponent controls. Its controller reveals cards from the top of their library until they reveal a permanent card that shares a card type with that permanent. They put that card onto the battlefield and the rest on the bottom of their library in a random order.","",null],
  ["Cityscape Leveler","{8}","Artifact Creature — Construct","Trample\nWhen you cast this spell and whenever this creature attacks, destroy up to one target nonland permanent. Its controller creates a tapped Powerstone token.\nUnearth {8}","8/8",["Unearth","Trample"]],
  ["Magda, the Hoardmaster","{1}{R}","Legendary Creature — Dwarf Berserker","Whenever you commit a crime, create a tapped Treasure token. This ability triggers only once each turn. (Targeting opponents, anything they control, and/or cards in their graveyards is a crime.)\nSacrifice three Treasures: Create a 4/4 red Scorpion Dragon creature token with flying and haste. Activate only as a sorcery.","2/2",["Treasure"]],
  ["Generous Plunderer","{1}{R}","Creature — Human Rogue","Menace\nAt the beginning of your upkeep, you may create a Treasure token. When you do, target opponent creates a tapped Treasure token.\nWhenever this creature attacks, it deals damage to defending player equal to the number of artifacts they control.","2/2",["Treasure","Menace"]],
  ["The Cabbage Merchant","{2}{G}","Legendary Creature — Human Citizen","Whenever an opponent casts a noncreature spell, create a Food token. (It's an artifact with \"{2}, {T}, Sacrifice this token: You gain 3 life.\")\nWhenever a creature deals combat damage to you, sacrifice a Food token.\nTap two untapped Foods you control: Add one mana of any color.","2/2",["Food"]],
  ["Summon: Knights of Round","{6}{W}{W}","Enchantment Creature — Saga Knight","(As this Saga enters and after your draw step, add a lore counter. Sacrifice after V.)\nI, II, III, IV — Create three 2/2 white Knight creature tokens.\nV — Ultimate End — Other creatures you control get +2/+2 until end of turn. Put an indestructible counter on each of them.\nIndestructible","3/3",["Indestructible"]],
  ["Wizard's Staff","{1}{U}","Artifact — Equipment","Equipped creature has prowess. (Whenever its controller casts a noncreature spell, that creature gets +1/+1 until end of turn.)\nIf a triggered ability of equipped creature triggers, that ability triggers an additional time.\nEquip Wizard {1}\nEquip {3}","",["Equip"]],
  ["Airbender Ascension","{1}{W}","Enchantment","When this enchantment enters, airbend up to one target creature.\nWhenever a creature you control enters, put a quest counter on this enchantment.\nAt the beginning of your end step, if this enchantment has four or more quest counters on it, exile up to one target creature you control, then return it to the battlefield under its owner's control.","",["Airbend"]],
  ["Super State","{7}","Legendary Enchantment — Aura","Enchant creature you control\nEnchanted creature has base power and toughness 9/9 and has flying, first strike, trample, and haste.\nWhenever enchanted creature deals combat damage to an opponent, it deals that much damage to each other opponent.","",["First strike","Trample","Enchant"]],
  ["There and Back Again","{3}{R}{R}","Enchantment — Saga","(As this Saga enters and after your draw step, add a lore counter. Sacrifice after III.)\nI — Up to one target creature can't block for as long as you control this Saga. The Ring tempts you.\nII — Search your library for a Mountain card, put it onto the battlefield, then shuffle.\nIII — Create Smaug, a legendary 6/6 red Dragon creature token with flying, haste, and \"When Smaug dies, create fourteen Treasure tokens.\"","",["Treasure","Haste"]],
  ["Halana and Alena, Partners","{2}{R}{G}","Legendary Creature — Human Ranger","Reach (This creature can block creatures with flying.)\nFirst strike (This creature deals combat damage before creatures without first strike.)\nAt the beginning of combat on your turn, put X +1/+1 counters on another target creature you control, where X is Halana and Alena's power. That creature gains haste until end of turn.","2/3",["Reach","First strike"]],
  ["Frenzied Baloth","{G}{G}","Creature — Beast","This spell can't be countered.\nTrample, haste\nCreature spells you control can't be countered.\nCombat damage can't be prevented.","3/2",["Haste","Trample"]],
  ["Electroduplicate","{2}{R}","Sorcery","Create a token that's a copy of target creature you control, except it has haste and \"At the beginning of the end step, sacrifice this token.\"\nFlashback {2}{R}{R} (You may cast this card from your graveyard for its flashback cost. Then exile it.)","",["Flashback"]],
  ["Thunderfoot Baloth","{4}{G}{G}","Creature — Beast","Trample\nLieutenant — As long as you control your commander, this creature gets +2/+2 and other creatures you control get +2/+2 and have trample.","5/5",["Trample","Lieutenant"]],
  ["PuPu UFO","{2}","Artifact Creature — Construct Alien","Flying\n{T}: You may put a land card from your hand onto the battlefield.\n{3}: Until end of turn, this creature's base power becomes equal to the number of Towns you control.","0/4",["Flying"]],
  ["Ruby, Daring Tracker","{R}{G}","Legendary Creature — Human Scout","Haste (This creature can attack and {T} as soon as it comes under your control.)\nWhenever Ruby attacks while you control a creature with power 4 or greater, Ruby gets +2/+2 until end of turn.\n{T}: Add {R} or {G}.","1/2",["Haste"]],
  ["Brudiclad, Telchor Engineer","{4}{U}{R}","Legendary Artifact Creature — Phyrexian Artificer","Creature tokens you control have haste.\nAt the beginning of combat on your turn, create a 2/1 blue Phyrexian Myr artifact creature token. Then you may choose a token you control. If you do, each other token you control becomes a copy of that token.","4/4",null],
  ["Summon: Primal Odin","{4}{B}{B}","Enchantment Creature — Saga Knight","(As this Saga enters and after your draw step, add a lore counter. Sacrifice after III.)\nI — Gungnir — Destroy target creature an opponent controls.\nII — Zantetsuken — This creature gains \"Whenever this creature deals combat damage to a player, that player loses the game.\"\nIII — Hall of Sorrow — Draw two cards. Each player loses 2 life.","5/3",null],
  ["Koma, World-Eater","{3}{G}{G}{U}{U}","Legendary Creature — Serpent","This spell can't be countered.\nTrample, ward {4}\nWhenever Koma deals combat damage to a player, create four 3/3 blue Serpent creature tokens named Koma's Coil.","8/12",["Trample","Ward"]],
  ["Weaver of Harmony","{1}{G}","Enchantment Creature — Snake Druid","Other enchantment creatures you control get +1/+1.\n{G}, {T}: Copy target activated or triggered ability you control from an enchantment source. You may choose new targets for the copy. (Mana abilities can't be targeted.)","2/2",null],
  ["Kitsa, Otterball Elite","{1}{U}","Legendary Creature — Otter Wizard","Vigilance\nProwess (Whenever you cast a noncreature spell, this creature gets +1/+1 until end of turn.)\n{T}: Draw a card, then discard a card.\n{2}, {T}: Copy target instant or sorcery spell you control. You may choose new targets for the copy. Activate only if Kitsa's power is 3 or greater.","1/3",["Prowess","Vigilance"]],
  ["Ancient Gold Dragon","{5}{W}{W}","Creature — Elder Dragon","Flying\nWhenever this creature deals combat damage to a player, roll a d20. You create a number of 1/1 blue Faerie Dragon creature tokens with flying equal to the result.","7/10",["Flying"]],
  ["Lightning, Army of One","{1}{R}{W}","Legendary Creature — Human Soldier","First strike, trample, lifelink\nStagger — Whenever Lightning deals combat damage to a player, until your next turn, if a source would deal damage to that player or a permanent that player controls, it deals double that damage instead.","3/2",["Lifelink","Stagger","First strike","Trample","Double"]],
  ["Mina and Denn, Wildborn","{2}{R}{G}","Legendary Creature — Elf Ally","You may play an additional land on each of your turns.\n{R}{G}, Return a land you control to its owner's hand: Target creature gains trample until end of turn.","4/4",null],
];
const TWO = [
  ['adventure', ["Jidoor, Aristocratic Capital","","Land — Town","This land enters tapped.\n{T}: Add {U}.","",["Mill"]],
    ["Overture","{4}{U}{U}","Sorcery — Adventure","Target opponent mills half their library, rounded down. (Then exile this card. You may play the land later from exile.)"]],
  ['modal_dfc', ["Hagra Mauling","{2}{B}{B}","Instant","This spell costs {1} less to cast if an opponent controls no basic lands.\nDestroy target creature.","",null],
    ["Hagra Broodpit","","Land","This land enters tapped.\n{T}: Add {B}."]],
];
const { db, start: begin, use, life, toks, field, kill, names, step, nextTurn, pool, stops } = widenTable([...REAL, ...TWO.map(([layout, f, k], i) => twoFaced(layout, f, k, 900 + i))], [
  ['Isle', '', 'Basic Land — Island', '({T}: Add {U}.)'], ['Mount', '', 'Basic Land — Mountain', '({T}: Add {R}.)'], ['Hero', '{1}{W}', 'Legendary Creature — Human', 'When this creature enters, you gain 1 life.', '2/2'],
  ['Zap', '{R}', 'Instant', 'Zap deals 3 damage to target creature.'], ['Ping', '{R}', 'Instant', 'Ping deals 2 damage to target player.'], ['Rune', '{W}', 'Enchantment', ''], ['Peek', '{U}', 'Instant', 'Draw a card.'], ['Mend', '{W}', 'Sorcery', 'You gain 3 life.'],
  ['Wyrm', '{4}{R}', 'Legendary Creature — Dragon', 'Flying', '4/4', ['Flying']], ['Drake', '{5}{R}', 'Creature — Dragon', '', '6/6'], ['Walker', '{3}{U}', 'Legendary Planeswalker — Jace', '+1: Draw a card.', '4', []], ['Four', '{3}{G}', 'Creature — Beast', '', '4/4'],
  ['Squad', '{W}', 'Sorcery', 'Create two 1/1 white Soldier creature tokens.'], ['Bargain', '{1}', 'Artifact', '{T}, Sacrifice this artifact: Add one mana of any color.'], ['Isu Vault', '', 'Artifact Land', '{T}: Add {C}.'], ['Town', '', 'Land — Town', '{T}: Add {C}.'], ["Urza's Mine", '', "Land — Urza's Mine", '{T}: Add {C}.'],
  ['Raid', '{W}', 'Enchantment', 'Whenever you gain life, create a 1/1 white Soldier creature token.'], ['Fog', '{G}', 'Instant', 'Prevent all combat damage that would be dealt this turn.'], ['Wall', '{W}', 'Creature — Wall', 'Defender', '0/7', ['Defender']],
]);
// the plain cards the tests play with are in every deck
const start = (cards, opts) => begin([...cards, 'Rock', 'Giant', 'Study', 'Leech', 'Nope', 'Golem', 'Isle', 'Mount', 'Hero', 'Zap', 'Ping', 'Rune', 'Peek', 'Mend', 'Four', 'Squad', 'Wall'], opts);
const hand = (x, p) => x.mine(p, 'hand').length;
const act = (x, p, a) => { x.g.act(p.id, a); x.s(); };
const land = (x, p, n, extra = {}) => act(x, p, { type: 'move', uid: x.toHand(x.g, p.id, n), to: 'battlefield', play: true, ...extra });
// the top cards of a library, in order (several of the same name too)
const stack = (x, p, ...ns) => { const lib = x.mine(p, 'library'), used = []; for (const n of ns) { const u = lib.find((v) => x.g.cardName(x.o(v)) === n && !used.includes(v)); assert.ok(u, `${n} in the library`); used.push(u); } lib.splice(0, lib.length, ...used, ...lib.filter((u) => !used.includes(u))); };
const has = (x, u, k) => x.ch(u).keywords.has(k);
const pt = (x, u) => [x.ch(u).power, x.ch(u).toughness];
const face = (x, p, u, i = 0) => castableFor(x.g, p.id)[u]?.[i];
const flash = (x, p, u) => !!face(x, p, u)?.alts?.some((q) => q.alt === 'flashback');
const exiled = (x, n) => x.g.zones.exile.find((u) => x.g.cardName(x.o(u)) === n);
const alive = (x, u) => x.o(u)?.zone === 'battlefield';
const count = (list, n) => list.filter((q) => q === n).length;
// on the stack and not resolved yet
const put = (x, p, n, extra = {}) => { const uid = extra.uid || x.toHand(x.g, p.id, n); x.g.act(p.id, { type: 'cast', ...extra, uid }); return [...x.g.zones.stack].reverse().find((u) => !x.o(u).ability); };
const myTurn = (x, p) => { do nextTurn(x); while (x.g.turn.active !== p.id); step(x, 'main1'); };
const treasures = (x, p) => toks(x, 'Treasure').filter((o) => o.controller === p.id);

test('every one of them runs fully', () => {
  const all = [...REAL.map((r) => r[0]), ...TWO.map(([, f, k]) => `${f[0]} // ${k[0]}`)];
  assert.equal(all.length, 59);
  for (const n of all) assert.equal(scriptStatus(db.named(n)), 'full', n);
  for (const n of Object.keys(WIDEN12_SCRIPTS)) assert.ok(all.some((r) => r === n || r.split(' // ').includes(n)), `${n} is tested here`);
});

// ---- cards, mana and casting ----
test('Psychic Frog: draws when it hits, grows on a discard, flies for three cards of your graveyard', () => {
  const x = start(['Psychic Frog']), { a, b } = x, f = x.on(a, 'Psychic Frog'), g = ['Bear', 'Bolt', 'Rock'].map((n) => x.dead(a, n));
  use(x, a, f, /Discard a card/, { discard: [x.toHand(x.g, a.id, 'Bear')] }); assert.equal(x.plus(f), 1);
  use(x, a, f, /flying/, { exileGrave: g }); assert.ok(has(x, f, 'flying')); assert.equal(x.mine(a, 'graveyard').length, 1); const n = hand(x, a); x.fight(a, [f], b); assert.equal(hand(x, a), n + 1);
  const y = start(['Psychic Frog']), u = y.on(y.a, 'Psychic Frog'); y.dead(y.a, 'Bear'); stops(y, () => use(y, y.a, u, /flying/), /graveyard|exile/i);
});
test('Tempt with Bunnies: one for you, and one more for each opponent who takes the offer', () => {
  const x = start(['Tempt with Bunnies'], { n: 3 }), { a, b } = x, c = x.g.players[2], n = [a, b, c].map((p) => hand(x, p)); x.play(a, 'Tempt with Bunnies'); assert.equal(x.g.choices[0].pid, b.id); x.say('yes'); assert.equal(x.g.choices[0].pid, c.id); x.say('no');
  assert.deepEqual([a, b, c].map((p) => field(x, p, 'Rabbit').length), [2, 1, 0]); assert.deepEqual([a, b, c].map((p, i) => hand(x, p) - n[i]), [2, 1, 0]);
});
test('Crystal Skull: lands and spells off the top only when they are historic', () => {
  const x = start(['Crystal Skull, Isu Spyglass', 'Isu Vault']), { a } = x; x.on(a, 'Crystal Skull, Isu Spyglass'); const top = () => x.mine(a, 'library')[0];
  stack(x, a, 'Rock'); assert.ok(face(x, a, top())?.ok); act(x, a, { type: 'cast', uid: top() }); assert.equal(field(x, a, 'Rock').length, 1);
  stack(x, a, 'Hero'); assert.ok(face(x, a, top())?.ok); stack(x, a, 'Bear'); assert.ok(!face(x, a, top())?.ok); const offered = () => x.g.stateFor(a.id).mana.landsElsewhere?.[top()]; stack(x, a, 'Isle'); assert.ok(!offered()); stack(x, a, 'Isu Vault'); assert.equal(offered().from, 'libraryTop');
});
test('Will of the Jeskai: a wheel for those who want it, or flashback; both with a commander', () => {
  const x = start(['Will of the Jeskai']), { a, b } = x, n = hand(x, b); x.play(a, 'Will of the Jeskai', { modes: [0] }); x.say('yes'); x.say('no'); assert.equal(hand(x, a), 5); assert.equal(hand(x, b), n);
  const u = x.dead(a, 'Mend'); x.play(a, 'Will of the Jeskai', { modes: [1] }); assert.ok(flash(x, a, u)); stops(x, () => x.play(a, 'Will of the Jeskai', { modes: [0, 1] }), /./);
  const y = start(['Will of the Jeskai']), h = y.on(y.a, 'Hero'), v = y.dead(y.a, 'Mend'); y.o(h).isCommander = true; y.play(y.a, 'Will of the Jeskai', { modes: [0, 1] }); y.say('yes'); y.say('yes'); assert.equal(hand(y, y.b), 5); assert.ok(flash(y, y.a, v));
});
test('The Queen of Dale: recruit on an opponent’s first noncreature spell; a discarded land gives no Soldier', () => {
  const x = start(['The Queen of Dale']), { a, b } = x; x.on(a, 'The Queen of Dale'); x.toHand(x.g, a.id, 'Bear'); x.toHand(x.g, a.id, 'Isle'); nextTurn(x); step(x, 'main1'); const n = hand(x, a); x.play(b, 'Mend'); assert.equal(x.g.choices[0].pid, a.id); x.say('Bear');
  assert.equal(hand(x, a), n); assert.equal(toks(x, 'Human Soldier').length, 1); x.play(b, 'Mend'); assert.equal(x.g.choices.length, 0);
  nextTurn(x); nextTurn(x); step(x, 'main1'); x.play(b, 'Mend'); x.say('Isle'); assert.equal(toks(x, 'Human Soldier').length, 1);
});
test('Intuition: three cards, and the opponent picks the one you keep', () => {
  const x = start(['Intuition']), { a, b } = x; x.play(a, 'Intuition', { targets: [b.id] }); assert.equal(x.g.choices[0].pid, a.id); const at = (n) => x.g.choices[0].options.find((q) => q.label === n).value; x.say(at('Giant'), at('Rock'), at('Hero'));
  assert.equal(x.g.choices[0].pid, b.id); const n = count(names(x, a, 'hand'), 'Rock'); x.say('Rock'); assert.equal(count(names(x, a, 'hand'), 'Rock'), n + 1); assert.deepEqual(names(x, a, 'graveyard').filter((q) => q !== 'Intuition').sort(), ['Giant', 'Hero']);
});
test('Stormfist Crusader: a card and a life for everyone each upkeep', () => {
  const x = start(['Stormfist Crusader']), { a, b } = x; x.on(a, 'Stormfist Crusader'); nextTurn(x); step(x, 'main2'); const l = [life(x, a), life(x, b)], n = hand(x, b); nextTurn(x); step(x, 'main1'); assert.deepEqual([life(x, a), life(x, b)], [l[0] - 1, l[1] - 1]); assert.ok(hand(x, b) >= Math.min(n, 7) + 1);
});
test('Horn of Greed: a card for whoever plays a land, not for one put onto the battlefield', () => {
  const x = start(['Horn of Greed']), { a, b } = x; x.on(a, 'Horn of Greed'); const v = x.toHand(x.g, a.id, 'Isle'), n = hand(x, a), lib = x.mine(a, 'library').length; act(x, a, { type: 'move', uid: v, to: 'battlefield', play: true }); assert.equal(hand(x, a), n); assert.equal(x.mine(a, 'library').length, lib - 1);
  nextTurn(x); step(x, 'main1'); const u = x.toHand(x.g, b.id, 'Isle'), m = hand(x, b), k = hand(x, a); act(x, b, { type: 'move', uid: u, to: 'battlefield', play: true }); assert.equal(hand(x, b), m); assert.equal(hand(x, a), k);
});
test('Kwain: each player who draws gains 1 life', () => {
  const x = start(['Kwain, Itinerant Meddler']), { a, b } = x, k = x.on(a, 'Kwain, Itinerant Meddler'); x.o(k).summoningSick = false; const n = [hand(x, a), hand(x, b)], l = [life(x, a), life(x, b)]; use(x, a, k, /Each player may/); x.say('yes'); x.say('no');
  assert.deepEqual([hand(x, a), hand(x, b)], [n[0] + 1, n[1]]); assert.deepEqual([life(x, a), life(x, b)], [l[0] + 1, l[1]]);
});
test('Bone Miser: a Zombie, {B}{B} or a card, by what you discard', () => {
  const x = start(['Bone Miser', 'Psychic Frog']), { a } = x; x.on(a, 'Bone Miser'); const f = x.on(a, 'Psychic Frog'), toss = (n) => use(x, a, f, /Discard a card/, { discard: [x.toHand(x.g, a.id, n)] });
  toss('Bear'); assert.equal(toks(x, 'Zombie').length, 1); toss('Isle'); assert.equal(pool(x, a).B, 2); const u = x.toHand(x.g, a.id, 'Bolt'), n = hand(x, a); use(x, a, f, /Discard a card/, { discard: [u] }); assert.equal(hand(x, a), n); assert.equal(toks(x, 'Zombie').length, 1);
});
test('Agent of Treachery: takes a permanent, and draws three with three you don’t own', () => {
  const x = start(['Agent of Treachery']), { a, b } = x, r = x.on(b, 'Rock'), g = x.on(b, 'Giant'), m = x.on(b, 'Golem'); x.play(a, 'Agent of Treachery'); x.say(r); assert.equal(x.o(r).controller, a.id);
  setController(x.g, x.o(g), a.id, {}); let n = hand(x, a); step(x, 'end'); assert.equal(hand(x, a), n); myTurn(x, a); setController(x.g, x.o(m), a.id, {}); n = hand(x, a); step(x, 'end'); assert.equal(hand(x, a), n + 3);
});
test('Birthing Pod: one mana value more than what you sacrificed', () => {
  const x = start(['Birthing Pod']), { a } = x, p = x.on(a, 'Birthing Pod'), four = x.on(a, 'Four'); use(x, a, p, /Search/, { sacrifice: [four] }); assert.ok(!alive(x, four)); assert.ok(x.g.choices[0].options.every((q) => q.label === 'Giant')); x.say(x.g.choices[0].options[0].value); assert.equal(field(x, a, 'Giant').length, 1);
});
test('Kederekt Parasite: a damage for each opponent’s card, if you have a red permanent and want it', () => {
  const x = start(['Kederekt Parasite']), { a, b } = x; x.on(a, 'Kederekt Parasite'); nextTurn(x); step(x, 'main1'); let l = life(x, b); x.play(b, 'Peek'); assert.equal(x.g.choices.length, 0); assert.equal(life(x, b), l); x.on(a, 'Bear'); l = life(x, b); x.play(b, 'Peek'); assert.equal(life(x, b), l - 1);
});
test('Niv-Mizzet, Visionary: cards for noncombat damage to opponents only', () => {
  const x = start(['Niv-Mizzet, Visionary']), { a, b } = x, v = x.on(a, 'Niv-Mizzet, Visionary'); let u = x.toHand(x.g, a.id, 'Ping'), n = hand(x, a); act(x, a, { type: 'cast', uid: u, targets: [b.id] }); assert.equal(hand(x, a), n + 1);
  u = x.toHand(x.g, a.id, 'Ping'); n = hand(x, a); act(x, a, { type: 'cast', uid: u, targets: [a.id] }); assert.equal(hand(x, a), n - 1); n = hand(x, a); x.fight(a, [v], b); assert.equal(hand(x, a), n);
});
test('Tandem Lookout: both of the pair draw when they hurt an opponent', () => {
  const x = start(['Tandem Lookout']), { a, b } = x, t = x.on(a, 'Tandem Lookout'), g = x.on(a, 'Giant'); x.say(g); assert.equal(x.o(t).pairedWith, g); const n = hand(x, a); x.fight(a, [t, g], b); assert.equal(hand(x, a), n + 2);
  const y = start(['Tandem Lookout']); y.on(y.a, 'Tandem Lookout'); const w = y.on(y.a, 'Bear'); y.say(...y.g.choices[0].options.filter((q) => q.value !== w && !y.o(q.value)).slice(0, 1).map((q) => q.value)); const m = hand(y, y.a); y.fight(y.a, [w], y.b); assert.equal(hand(y, y.a), m);
});
test('Monstrous Vortex: discover the mana value of a creature spell with power 5 or more', () => {
  const x = start(['Monstrous Vortex']), { a } = x; x.on(a, 'Monstrous Vortex'); stack(x, a, 'Isle', 'Four'); x.play(a, 'Giant'); assert.ok(x.g.choices.length); assert.match(JSON.stringify(x.g.choices[0]), /Four/); while (x.g.choices.length) x.say(x.g.choices[0].options[0].value); assert.equal(field(x, a, 'Giant').length, 1);
  const y = start(['Monstrous Vortex']); y.on(y.a, 'Monstrous Vortex'); y.play(y.a, 'Four'); assert.equal(y.g.choices.length, 0);
});
test('Dracogenesis: Dragons cost nothing, from the command zone too', () => {
  const x = start(['Dracogenesis', 'Wyrm'], { lands: 0 }), { a } = x; x.on(a, 'Dracogenesis'); const w = x.toHand(x.g, a.id, 'Wyrm'), g = x.toHand(x.g, a.id, 'Giant'); assert.ok(face(x, a, w).alts.some((q) => q.alt === 'free' && q.ok)); assert.ok(!face(x, a, g).alts?.length);
  act(x, a, { type: 'cast', uid: w, alt: 'free' }); assert.equal(field(x, a, 'Wyrm').length, 1);
  const o = x.o(x.toHand(x.g, a.id, 'Wyrm')); act(x, a, { type: 'move', uid: o.uid, to: 'library' }); const y = start(['Dracogenesis', 'Wyrm'], { lands: 0 }); y.on(y.a, 'Dracogenesis');
  const c = y.o(y.toHand(y.g, y.a.id, 'Wyrm')); c.zone = 'command'; c.isCommander = true; c.commanderId = c.uid; y.mine(y.a, 'hand').splice(y.mine(y.a, 'hand').indexOf(c.uid), 1); y.mine(y.a, 'command').push(c.uid); act(y, y.a, { type: 'cast', uid: c.uid, alt: 'free' }); assert.equal(field(y, y.a, 'Wyrm').length, 1);
});
test('Semblance Anvil: {2} less for spells that share a type with the exiled card', () => {
  const x = start(['Semblance Anvil']), { a } = x, g = x.toHand(x.g, a.id, 'Golem'); x.toHand(x.g, a.id, 'Isle'); x.play(a, 'Semblance Anvil'); assert.ok(x.g.choices[0].options.every((q) => q.label !== 'Isle')); x.say(g); assert.ok(exiled(x, 'Golem'));
  assert.equal(face(x, a, x.toHand(x.g, a.id, 'Giant')).cost, '{2}{R}'); assert.equal(face(x, a, x.toHand(x.g, a.id, 'Rock')).cost, '{0}'); assert.equal(face(x, a, x.toHand(x.g, a.id, 'Study')).cost, '{R}');
  const y = start(['Semblance Anvil']); y.toHand(y.g, y.a.id, 'Golem'); y.play(y.a, 'Semblance Anvil'); y.say(); assert.equal(face(y, y.a, y.toHand(y.g, y.a.id, 'Giant')).cost, '{4}{R}');
});
test("Urza's Workshop: {C} for each Urza's land with three artifacts", () => {
  const x = start(["Urza's Workshop", "Urza's Mine"], { lands: 0 }), { a } = x, w = x.on(a, "Urza's Workshop"), most = () => Math.max(...manaAbilitiesOf(x.g, x.o(w)).filter((m) => !m.blocked).flatMap((m) => m.choices.map((c) => c.length))); x.on(a, "Urza's Mine"); x.on(a, "Urza's Mine");
  x.on(a, 'Rock'); x.on(a, 'Rock'); assert.equal(most(), 1); x.on(a, 'Rock'); assert.equal(most(), 3);
});

// ---- graveyards and libraries ----
test('Perpetual Timepiece: mills two; exiled, it shuffles back the cards you choose', () => {
  const x = start(['Perpetual Timepiece']), { a, b } = x, t = x.on(a, 'Perpetual Timepiece'); use(x, a, t, /Mill/); assert.equal(x.mine(a, 'graveyard').length, 2); const g = x.dead(a, 'Giant'), h = x.dead(a, 'Hero'), e = x.dead(b, 'Rock');
  stops(x, () => use(x, a, t, /Shuffle/, { targets: [e] }), /can't target/); const n = x.mine(a, 'library').length; use(x, a, t, /Shuffle/, { targets: [g, h] }); assert.equal(x.mine(a, 'library').length, n + 2); assert.equal(x.mine(a, 'graveyard').length, 2); assert.ok(exiled(x, 'Perpetual Timepiece'));
});
test('Singularity Rupture: every creature dies, and the chosen players mill half, rounded down', () => {
  const x = start(['Singularity Rupture']), { a, b } = x, g = x.on(b, 'Giant'), h = x.on(a, 'Bear'); x.mine(b, 'library').splice(21); const n = x.mine(a, 'library').length - 0; x.play(a, 'Singularity Rupture', { targets: [b.id] });
  assert.ok(!alive(x, g) && !alive(x, h)); assert.equal(x.mine(b, 'library').length, 11); assert.ok(x.mine(a, 'library').length >= n - 1);
});
test('Jidoor // Overture: half a library, then the land from exile', () => {
  const x = start(['Jidoor, Aristocratic Capital // Overture']), { a, b } = x; x.mine(b, 'library').splice(15); x.play(a, 'Jidoor, Aristocratic Capital // Overture', { face: 1, targets: [b.id] }); assert.equal(x.mine(b, 'library').length, 8);
  const u = x.g.zones.exile[0]; act(x, a, { type: 'move', uid: u, to: 'battlefield', play: true }); const [j] = field(x, a, 'Jidoor, Aristocratic Capital'); assert.ok(j); assert.equal(x.o(j).tapped, true);
});
test('Fractured Sanity: fourteen cards each, or four when cycled', () => {
  const x = start(['Fractured Sanity'], { n: 3 }), { a, b } = x, c = x.g.players[2]; x.play(a, 'Fractured Sanity'); assert.deepEqual([a, b, c].map((p) => x.mine(p, 'graveyard').length), [1, 14, 14]);
  const u = x.toHand(x.g, a.id, 'Fractured Sanity'), n = hand(x, a); use(x, a, u, /Cycling|Draw/i); assert.deepEqual([b, c].map((p) => x.mine(p, 'graveyard').length), [18, 18]); assert.equal(hand(x, a), n);
});
test('Bruvac: opponents mill twice as many; you don’t', () => {
  const x = start(['Bruvac the Grandiloquent']), { a, b } = x; x.on(a, 'Bruvac the Grandiloquent'); millCards(x.g, b.id, 3); millCards(x.g, a.id, 3); assert.equal(x.mine(b, 'graveyard').length, 6); assert.equal(x.mine(a, 'graveyard').length, 3);
});
test('Rise of the Witch-king: each player sacrifices; you get another permanent card back', () => {
  const x = start(['Rise of the Witch-king']), { a, b } = x, r = x.dead(a, 'Rock'); x.dead(a, 'Bolt'); const m = x.on(a, 'Bear'), g = x.on(b, 'Giant'); x.play(a, 'Rise of the Witch-king'); assert.ok(!alive(x, m) && !alive(x, g)); assert.deepEqual(x.g.choices[0].options.map((q) => q.label), ['Rock']); x.say(r); assert.equal(field(x, a, 'Rock').length, 1);
  const y = start(['Rise of the Witch-king']); y.dead(y.a, 'Rock'); y.on(y.b, 'Giant'); y.play(y.a, 'Rise of the Witch-king'); assert.equal(y.g.choices.length, 0); assert.equal(field(y, y.a, 'Rock').length, 0);
});
test('Bloodline Bidding: every creature card of the type you name', () => {
  const x = start(['Bloodline Bidding']), { a, b } = x; for (const n of ['Bear', 'Bear', 'Giant']) x.dead(a, n); x.dead(b, 'Bear'); x.play(a, 'Bloodline Bidding'); assert.equal(x.g.choices[0].options[0].value, 'Bear'); x.say('Bear'); assert.equal(field(x, a, 'Bear').length, 2); assert.equal(field(x, b, 'Bear').length, 0); assert.ok(names(x, a, 'graveyard').includes('Giant'));
});
test('The Eldest Reborn: a sacrifice, a discard, then a creature from any graveyard', () => {
  const x = start(['The Eldest Reborn']), { a, b } = x, g = x.on(b, 'Giant'), e = x.on(a, 'The Eldest Reborn'); assert.ok(!alive(x, g)); assert.equal(x.o(e).counters.lore, 1); nextTurn(x); nextTurn(x); step(x, 'main1'); assert.equal(x.g.choices[0].pid, b.id); x.say(x.g.choices[0].options.find((q) => !/Giant/.test(q.label)).value); nextTurn(x);
  const n = x.mine(b, 'graveyard').find((u) => x.g.cardName(x.o(u)) === 'Giant'); nextTurn(x); step(x, 'main1'); if (x.g.choices.length) x.say(n); assert.equal(field(x, a, 'Giant').length, 1); assert.ok(!alive(x, e));
});
test('Liesa: yours come back to hand at the end step, theirs are exiled', () => {
  const x = start(['Liesa, Forgotten Archangel']), { a, b } = x; x.on(a, 'Liesa, Forgotten Archangel'); const m = x.on(a, 'Giant'), t = x.on(b, 'Golem'); x.play(a, 'Zap', { targets: [t] }); assert.ok(exiled(x, 'Golem')); kill(x, a, m); assert.ok(names(x, a, 'graveyard').includes('Giant')); const n = count(names(x, a, 'hand'), 'Giant'); step(x, 'end'); assert.equal(count(names(x, a, 'hand'), 'Giant'), n + 1);
});
test('Ruthless Technomancer: Treasures for the power sacrificed; X artifacts bring back power X or less', () => {
  const x = start(['Ruthless Technomancer']), { a } = x, g = x.on(a, 'Giant'); x.play(a, 'Ruthless Technomancer'); x.say(g); assert.equal(treasures(x, a).length, 5); const [t] = field(x, a, 'Ruthless Technomancer'), gr = x.mine(a, 'graveyard').find((u) => x.g.cardName(x.o(u)) === 'Giant'), bear = x.dead(a, 'Bear');
  stops(x, () => use(x, a, t, /X artifacts/, { x: 4, targets: [gr] }), /power/); stops(x, () => use(x, a, t, /X artifacts/, { x: 0, targets: [bear] }), /less than 1/); use(x, a, t, /X artifacts/, { x: 2, targets: [bear] }); assert.equal(field(x, a, 'Bear').length, 1); assert.equal(treasures(x, a).length, 3);
  const y = start(['Ruthless Technomancer']); y.on(y.a, 'Bear'); y.play(y.a, 'Ruthless Technomancer'); y.say(); assert.equal(field(y, y.a, 'Bear').length, 1); assert.equal(treasures(y, y.a).length, 0);
});
test('Masked Vandal: an artifact or enchantment for a creature card of your graveyard', () => {
  const x = start(['Masked Vandal']), { a, b } = x, r = x.on(b, 'Rock'); x.on(b, 'Rune'); const c = x.dead(a, 'Bear'); x.play(a, 'Masked Vandal'); x.say(r); x.say(c); assert.ok(!alive(x, r)); assert.ok(exiled(x, 'Bear') && exiled(x, 'Rock'));
  const y = start(['Masked Vandal']), q = y.on(y.b, 'Rock'); y.dead(y.a, 'Bear'); y.play(y.a, 'Masked Vandal'); while (y.g.choices.length) y.say(...(y.g.choices[0].options.some((v) => v.value === q) ? [q] : [])); assert.ok(alive(y, q));
});
test('Qarsi Revenant: from the graveyard, three keyword counters', () => {
  const x = start(['Qarsi Revenant']), { a } = x, q = x.dead(a, 'Qarsi Revenant'), b = x.on(a, 'Bear'); use(x, a, q, /Renew/, { targets: [b] }); assert.ok(exiled(x, 'Qarsi Revenant')); for (const k of ['flying', 'deathtouch', 'lifelink']) assert.ok(has(x, b, k), k); nextTurn(x); assert.ok(has(x, b, 'flying'));
});

// ---- removal, control and turns ----
test('Insidious Fungus: an artifact, an enchantment, or a card and a land', () => {
  const x = start(['Insidious Fungus']), { a, b } = x, r = x.on(b, 'Rock'), e = x.on(b, 'Rune'); use(x, a, x.on(a, 'Insidious Fungus'), /artifact/, { targets: [r] }); assert.ok(!alive(x, r)); use(x, a, x.on(a, 'Insidious Fungus'), /enchantment/, { targets: [e] }); assert.ok(!alive(x, e));
  const f = x.on(a, 'Insidious Fungus'), l = x.toHand(x.g, a.id, 'Isle'); use(x, a, f, /Draw a card/); x.say(l); const [i] = field(x, a, 'Isle'); assert.equal(x.o(i).tapped, true);
});
test('Time Warp: the target takes the extra turn', () => {
  const x = start(['Time Warp']), { a, b } = x; x.play(a, 'Time Warp', { targets: [a.id] }); nextTurn(x); assert.equal(x.g.turn.active, a.id); nextTurn(x); assert.equal(x.g.turn.active, b.id);
  const y = start(['Time Warp']); y.play(y.a, 'Time Warp', { targets: [y.b.id] }); nextTurn(y); assert.equal(y.g.turn.active, y.b.id); nextTurn(y); assert.equal(y.g.turn.active, y.b.id); nextTurn(y); assert.equal(y.g.turn.active, y.a.id);
});
test('Flicker of Fate: out and back under its owner’s control', () => {
  const x = start(['Flicker of Fate']), { a } = x, h = x.on(a, 'Hero'), l = life(x, a); x.play(a, 'Flicker of Fate', { targets: [h] }); assert.ok(!alive(x, h)); assert.equal(field(x, a, 'Hero').length, 1); assert.equal(life(x, a), l + 1); stops(x, () => x.play(a, 'Flicker of Fate', { targets: [x.on(a, 'Rock')] }), /can't target/);
});
test('Wild Magic Surge: destroyed, and replaced by the next card of a shared type', () => {
  const x = start(['Wild Magic Surge']), { a, b } = x, g = x.on(b, 'Golem'); stack(x, b, 'Bolt', 'Isle', 'Giant', 'Hero'); const n = x.mine(b, 'library').length; x.play(a, 'Wild Magic Surge', { targets: [g] }); assert.ok(!alive(x, g)); assert.equal(field(x, b, 'Giant').length, 1);
  assert.equal(x.mine(b, 'library').length, n - 1); assert.equal(x.g.cardName(x.o(x.mine(b, 'library')[0])), 'Hero'); assert.deepEqual(names(x, b, 'library').slice(-2).sort(), ['Bolt', 'Isle']);
});
test('Cityscape Leveler: destroys as it’s cast and as it attacks, for a Powerstone', () => {
  const x = start(['Cityscape Leveler']), { a, b } = x, g = x.on(b, 'Giant'), r = x.on(b, 'Rock'); x.play(a, 'Cityscape Leveler'); x.say(g); assert.ok(!alive(x, g)); const ps = () => toks(x, 'Powerstone').filter((o) => o.controller === b.id); assert.equal(ps().length, 1); assert.equal(ps()[0].tapped, true); const [c] = field(x, a, 'Cityscape Leveler');
  myTurn(x, a); x.attack(a, [c], b); x.say(r); assert.ok(!alive(x, r)); assert.equal(ps().length, 2);
});
test('Hagra Mauling: {1} less against no basics', () => {
  const x = start(['Hagra Mauling // Hagra Broodpit']), { a, b } = x, u = x.toHand(x.g, a.id, 'Hagra Mauling // Hagra Broodpit'), g = x.on(b, 'Giant'); assert.equal(face(x, a, u).cost, '{1}{B}{B}'); x.on(b, 'Isle'); assert.equal(face(x, a, u).cost, '{2}{B}{B}'); act(x, a, { type: 'cast', uid: u, targets: [g] }); assert.ok(!alive(x, g));
});

// ---- creatures, tokens and combat ----
test('Magda, the Hoardmaster: one tapped Treasure a turn for crimes; three make a Dragon', () => {
  const x = start(['Magda, the Hoardmaster'], { copies: 8 }), { a, b } = x, m = x.on(a, 'Magda, the Hoardmaster'); x.play(a, 'Ping', { targets: [a.id] }); assert.equal(treasures(x, a).length, 0); for (let i = 0; i < 2; i++) x.play(a, 'Ping', { targets: [b.id] }); assert.equal(treasures(x, a).length, 1); assert.equal(treasures(x, a)[0].tapped, true);
  for (let i = 0; i < 2; i++) { myTurn(x, a); x.play(a, 'Ping', { targets: [b.id] }); } use(x, a, m, /Scorpion/, { sacrifice: treasures(x, a).map((o) => o.uid) }); const [d] = toks(x, 'Scorpion Dragon'); assert.deepEqual(pt(x, d.uid), [4, 4]); assert.ok(has(x, d.uid, 'haste')); assert.equal(treasures(x, a).length, 0);
});
test('Generous Plunderer: a Treasure each, then damage for their artifacts', () => {
  const x = start(['Generous Plunderer'], { n: 3 }), { a, b } = x, p = x.on(a, 'Generous Plunderer'); do nextTurn(x); while (x.g.turn.active !== a.id); for (let i = 0; i < 5 && !x.g.choices.length; i++) { x.g.act(a.id, { type: 'nextStep' }); x.s(); } x.say('yes'); x.say(b.id); assert.equal(treasures(x, a).length, 1); assert.equal(treasures(x, b).length, 1); assert.equal(treasures(x, b)[0].tapped, true); assert.ok(!treasures(x, a)[0].tapped);
  x.on(b, 'Rock'); const l = life(x, b); x.attack(a, [p], b); assert.equal(life(x, b), l - 2);
});
test('The Cabbage Merchant: Foods from their spells, mana from two of them, one lost for each hit', () => {
  const x = start(['The Cabbage Merchant']), { a, b } = x, m = x.on(a, 'The Cabbage Merchant'); nextTurn(x); step(x, 'main1'); for (let i = 0; i < 3; i++) x.play(b, 'Mend'); x.play(b, 'Bear'); const foods = () => toks(x, 'Food').length; assert.equal(foods(), 3);
  const g = field(x, b, 'Bear')[0]; x.o(g).summoningSick = false; const h = x.on(b, 'Giant'); x.o(h).summoningSick = false; x.play(b, 'Ping', { targets: [a.id] }); assert.equal(foods(), 4); x.fight(b, [g, h], a); while (x.g.choices.length) x.say(x.g.choices[0].options[0].value); assert.equal(foods(), 2);
  use(x, a, m, /one mana/); while (x.g.choices.length) x.say(x.g.choices[0].options[0].value); assert.equal(Object.values(pool(x, a)).reduce((s, n) => s + n, 0), 1); assert.ok(toks(x, 'Food').every((o) => o.tapped));
});
test('Summon: Knights of Round: three Knights four times, then the big finish', () => {
  const x = start(['Summon: Knights of Round']), { a } = x, k = x.on(a, 'Summon: Knights of Round'); assert.equal(toks(x, 'Knight').length, 3); assert.ok(has(x, k, 'indestructible')); for (let i = 2; i <= 4; i++) { myTurn(x, a); assert.equal(toks(x, 'Knight').length, 3 * i); }
  myTurn(x, a); assert.ok(!alive(x, k)); const u = toks(x, 'Knight')[0].uid; assert.deepEqual(pt(x, u), [4, 4]); assert.ok(has(x, u, 'indestructible')); nextTurn(x); assert.deepEqual(pt(x, u), [2, 2]); assert.ok(has(x, u, 'indestructible'));
});
test("Wizard's Staff: prowess, and the creature's own triggers twice", () => {
  const x = start(["Wizard's Staff", 'Koma, World-Eater']), { a, b } = x, s = x.on(a, "Wizard's Staff"), k = x.on(a, 'Koma, World-Eater'); x.o(s).attachedTo = k; x.fight(a, [k], b); assert.equal(toks(x, 'Koma’s Coil').length, 8); x.play(a, 'Peek'); assert.deepEqual(pt(x, k), [10, 14]);
  const l = life(x, a); x.play(a, 'Hero'); assert.equal(life(x, a), l + 1);
});
test('Airbender Ascension: quest counters, and a blink at your end step from the fourth', () => {
  const x = start(['Airbender Ascension']), { a, b } = x, g = x.on(b, 'Giant'); x.play(a, 'Airbender Ascension'); x.say(g); assert.ok(!alive(x, g)); const [e] = field(x, a, 'Airbender Ascension'); for (let i = 0; i < 3; i++) x.on(a, 'Bear'); step(x, 'end'); assert.equal(x.g.choices.length, 0); assert.equal(x.o(e).counters.quest, 3);
  myTurn(x, a); const h = x.on(a, 'Hero'), l = life(x, a); step(x, 'end'); x.say(h); assert.ok(!alive(x, h)); assert.equal(field(x, a, 'Hero').length, 1); assert.equal(life(x, a), l + 1);
});
test('Super State: a 9/9 whose hit lands on every opponent', () => {
  const x = start(['Super State'], { n: 3 }), { a, b } = x, c = x.g.players[2], m = x.on(a, 'Bear'); x.play(a, 'Super State', { targets: [m] }); assert.deepEqual(pt(x, m), [9, 9]); assert.ok(has(x, m, 'trample') && has(x, m, 'haste')); const l = [b, c].map((p) => life(x, p)); x.fight(a, [m], b); assert.deepEqual([b, c].map((p) => life(x, p)), l.map((n) => n - 9));
});
test('There and Back Again: a creature that can’t block, a Mountain, then Smaug', () => {
  const x = start(['There and Back Again']), { a, b } = x, g = x.on(b, 'Giant'), m = x.on(a, 'Bear'); x.play(a, 'There and Back Again'); x.say(g); while (x.g.choices.length) x.say(x.g.choices[0].options[0].value); assert.match(cantBlock(x.g, x.o(g), x.o(m)) || '', /can't block/); nextTurn(x); assert.ok(cantBlock(x.g, x.o(g), x.o(m)));
  nextTurn(x); step(x, 'main1'); x.say('Mount'); assert.equal(field(x, a, 'Mount').length, 1); myTurn(x, a); const [s] = toks(x, 'Smaug'); assert.deepEqual(pt(x, s.uid), [6, 6]); assert.ok(!/there/i.test(cantBlock(x.g, x.o(g), x.o(m)) || '')); kill(x, a, s.uid); assert.equal(treasures(x, a).length, 14);
});
test('Halana and Alena: their power in counters, and haste', () => {
  const x = start(['Halana and Alena, Partners']), { a } = x; x.on(a, 'Halana and Alena, Partners'); const b = x.on(a, 'Bear'); step(x, 'beginCombat'); if (x.g.choices.length) x.say(b); assert.equal(x.plus(b), 2); assert.ok(has(x, b, 'haste'));
});
test('Frenzied Baloth: no fog stops combat damage; other damage can still be prevented', () => {
  const x = start(['Frenzied Baloth', 'Fog']), { a, b } = x, f = x.on(a, 'Frenzied Baloth'), l = life(x, b); x.play(a, 'Fog'); x.fight(a, [f], b); assert.equal(life(x, b), l - 3); const s = put(x, a, 'Giant'); x.g.act(b.id, { type: 'cast', uid: x.toHand(x.g, b.id, 'Nope'), targets: [s] }); x.s(); assert.equal(field(x, a, 'Giant').length, 1);
});
test('Electroduplicate: a hasty copy until the end step, and again from the graveyard', () => {
  const x = start(['Electroduplicate']), { a } = x, g = x.on(a, 'Giant'); x.play(a, 'Electroduplicate', { targets: [g] }); const t = toks(x, 'Giant'); assert.equal(t.length, 1); assert.ok(has(x, t[0].uid, 'haste')); step(x, 'end'); assert.equal(toks(x, 'Giant').length, 0);
  myTurn(x, a); const u = x.mine(a, 'graveyard').find((v) => x.g.cardName(x.o(v)) === 'Electroduplicate'); act(x, a, { type: 'cast', uid: u, alt: 'flashback', targets: [g] }); assert.equal(toks(x, 'Giant').length, 1); assert.ok(exiled(x, 'Electroduplicate'));
});
test('Thunderfoot Baloth: +2/+2 for all, and trample, with your commander out', () => {
  const x = start(['Thunderfoot Baloth']), { a } = x, t = x.on(a, 'Thunderfoot Baloth'), h = x.on(a, 'Hero'); assert.deepEqual(pt(x, t), [5, 5]); assert.deepEqual(pt(x, h), [2, 2]); x.o(h).isCommander = true; assert.deepEqual(pt(x, t), [7, 7]); assert.deepEqual(pt(x, h), [4, 4]); assert.ok(has(x, h, 'trample'));
});
test('PuPu UFO: lands from hand, and power for your Towns', () => {
  const x = start(['PuPu UFO', 'Town']), { a } = x, u = x.on(a, 'PuPu UFO'); x.o(u).summoningSick = false; x.on(a, 'Town'); x.on(a, 'Town'); use(x, a, u, /Towns/); assert.deepEqual(pt(x, u), [2, 4]); const l = x.toHand(x.g, a.id, 'Isle'); use(x, a, u, /land card/); while (x.g.choices.length) x.say(x.g.choices[0].options.some((q) => q.value === l) ? l : 'yes'); assert.equal(field(x, a, 'Isle').length, 1); nextTurn(x); assert.deepEqual(pt(x, u), [0, 4]);
});
test('Ruby: +2/+2 as she attacks beside power 4', () => {
  const x = start(['Ruby, Daring Tracker']), { a, b } = x, r = x.on(a, 'Ruby, Daring Tracker'); x.attack(a, [r], b); assert.deepEqual(pt(x, r), [1, 2]); const y = start(['Ruby, Daring Tracker']), q = y.on(y.a, 'Ruby, Daring Tracker'); y.on(y.a, 'Four'); y.attack(y.a, [q], y.b); assert.deepEqual(pt(y, q), [3, 4]);
});
test('Brudiclad: a Myr each combat, and every token becomes the one you choose', () => {
  const x = start(['Brudiclad, Telchor Engineer']), { a } = x; x.on(a, 'Brudiclad, Telchor Engineer'); x.play(a, 'Squad'); const s = toks(x, 'Soldier')[0].uid; step(x, 'combat'); assert.ok(x.g.choices.length); const myr = toks(x, 'Phyrexian Myr')[0].uid; assert.ok(has(x, myr, 'haste')); x.say(myr); assert.equal(toks(x, 'Phyrexian Myr').length, 3); assert.deepEqual(pt(x, s), [2, 1]); assert.ok(has(x, s, 'haste'));
});
test('Summon: Primal Odin: from chapter II on, whoever it hits loses', () => {
  const x = start(['Summon: Primal Odin'], { n: 3 }), { a, b } = x, g = x.on(b, 'Giant'); x.on(x.g.players[2], 'Golem'); x.play(a, 'Summon: Primal Odin'); x.say(g); assert.ok(!alive(x, g)); const [o] = field(x, a, 'Summon: Primal Odin'); myTurn(x, a); assert.equal(x.o(o).counters.lore, 2); x.fight(a, [o], b); assert.ok(x.g.playerById(b.id).lost); assert.ok(!x.g.playerById(a.id).lost);
});
test('Koma, World-Eater: can’t be countered, and four Coils when it hits', () => {
  const x = start(['Koma, World-Eater']), { a, b } = x, s = put(x, a, 'Koma, World-Eater'); x.g.act(b.id, { type: 'cast', uid: x.toHand(x.g, b.id, 'Nope'), targets: [s] }); x.s(); const [k] = field(x, a, 'Koma, World-Eater'); assert.ok(k); myTurn(x, a); x.fight(a, [k], b); assert.equal(toks(x, 'Koma’s Coil').length, 4);
});
test('Weaver of Harmony: +1/+1 for enchantment creatures; copies an enchantment’s ability, no other', () => {
  const x = start(['Weaver of Harmony', 'Raid', 'Summon: Knights of Round']), { a } = x, w = x.on(a, 'Weaver of Harmony'); x.o(w).summoningSick = false; x.on(a, 'Raid'); x.g.act(a.id, { type: 'cast', uid: x.toHand(x.g, a.id, 'Mend') });
  for (let i = 0; i < 20 && !x.g.zones.stack.some((u) => x.o(u).ability); i++) x.g.tick(x.g.priority.endsAt); const ab = x.g.zones.stack.find((u) => x.o(u).ability); use(x, a, w, /Copy target/, { targets: [ab] }); assert.equal(toks(x, 'Soldier').length, 2);
  const k = x.on(a, 'Summon: Knights of Round'); assert.deepEqual(pt(x, k), [4, 4]); const y = start(['Weaver of Harmony']), v = y.on(y.a, 'Weaver of Harmony'); y.o(v).summoningSick = false; y.g.act(y.a.id, { type: 'cast', uid: y.toHand(y.g, y.a.id, 'Hero') }); for (let i = 0; i < 20 && !y.g.zones.stack.some((u) => y.o(u).ability); i++) y.g.tick(y.g.priority.endsAt); assert.throws(() => use(y, y.a, v, /Copy target/, { targets: [y.g.zones.stack.find((u) => y.o(u).ability)] }), /target/);
});
test('Kitsa: copies a spell once her power is 3', () => {
  const x = start(['Kitsa, Otterball Elite']), { a } = x, k = x.on(a, 'Kitsa, Otterball Elite'); x.o(k).summoningSick = false; let l = life(x, a), s = put(x, a, 'Mend'); stops(x, () => use(x, a, k, /Copy target/, { targets: [s] }), /./); x.s(); assert.equal(life(x, a), l + 3);
  x.play(a, 'Peek'); l = life(x, a); s = put(x, a, 'Mend'); for (let i = 0; i < 5 && x.g.zones.stack.at(-1) !== s; i++) x.g.tick(x.g.priority.endsAt); assert.ok(x.ch(k).power >= 3); use(x, a, k, /Copy target/, { targets: [s] }); assert.equal(life(x, a), l + 6);
});
test('Ancient Gold Dragon: as many Faerie Dragons as the d20 says', () => {
  const x = start(['Ancient Gold Dragon']), { a, b } = x, d = x.on(a, 'Ancient Gold Dragon'); x.fight(a, [d], b); const n = toks(x, 'Faerie Dragon').length; assert.equal(n, x.g.lastRoll.result); assert.ok(n >= 1); assert.ok(has(x, toks(x, 'Faerie Dragon')[0].uid, 'flying'));
});
test('Lightning, Army of One: double damage to whoever was hit, and to what they control, until your next turn', () => {
  const x = start(['Lightning, Army of One'], { n: 3, copies: 8 }), { a, b } = x, c = x.g.players[2], l = x.on(a, 'Lightning, Army of One'), w = x.on(b, 'Wall'); x.fight(a, [l], b); step(x, 'main2'); let n = life(x, b); x.play(a, 'Ping', { targets: [b.id] }); assert.equal(life(x, b), n - 4); x.play(a, 'Zap', { targets: [w] }); assert.equal(x.o(w).damage, 6); n = life(x, c); x.play(a, 'Ping', { targets: [c.id] }); assert.equal(life(x, c), n - 2);
  nextTurn(x); n = life(x, b); x.play(a, 'Ping', { targets: [b.id] }); assert.equal(life(x, b), n - 4); myTurn(x, a); n = life(x, b); x.play(a, 'Ping', { targets: [b.id] }); assert.equal(life(x, b), n - 2);
});
test('Mina and Denn: a second land each turn, and trample for returning one', () => {
  const x = start(['Mina and Denn, Wildborn']), { a } = x, m = x.on(a, 'Mina and Denn, Wildborn'), g = x.on(a, 'Giant'); land(x, a, 'Isle'); land(x, a, 'Mount'); stops(x, () => land(x, a, 'Isle'), /./); const [i] = field(x, a, 'Isle'); use(x, a, m, /trample/, { sacrifice: [i], targets: [g] }); assert.ok(has(x, g, 'trample')); assert.ok(!alive(x, i)); assert.ok(names(x, a, 'hand').includes('Isle'));
});
