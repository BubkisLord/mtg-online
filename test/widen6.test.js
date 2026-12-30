// The sixth batch of the most-played Commander cards (30 Dec 2026): each card of cards/scripts-widen6.js, with its real text.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { widenTable } from './widen-table.js';
import { twoFaced } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';
import { cantAttack } from '../server/game/combat.js';
import { castableFor, manaAbilitiesOf } from '../server/game/mana.js';
import { landsFromSource } from '../server/game/statics.js';
import { WIDEN6_SCRIPTS } from '../server/cards/scripts-widen6.js';

// [name, cost, type, text, power/toughness, keywords]
const REAL = [
  ["Augur of Autumn","{1}{G}{G}","Creature — Human Druid","You may look at the top card of your library any time.\nYou may play lands from the top of your library.\nCoven — As long as you control three or more creatures with different powers, you may cast creature spells from the top of your library.","2/3",["Coven"]],
  ["Electro, Assaulting Battery","{1}{R}{R}","Legendary Creature — Human Villain","Flying\nYou don't lose unspent red mana as steps and phases end.\nWhenever you cast an instant or sorcery spell, add {R}.\nWhen Electro leaves the battlefield, you may pay {X}. When you do, he deals X damage to target player.","2/3",["Flying"]],
  ["Requisition Raid","{W}","Sorcery","Spree (Choose one or more additional costs.)\n+ {1} — Destroy target artifact.\n+ {1} — Destroy target enchantment.\n+ {1} — Put a +1/+1 counter on each creature target player controls.","",["Spree"]],
  ["Spymaster's Vault","","Land","This land enters tapped unless you control a Swamp.\n{T}: Add {B}.\n{B}, {T}: Target creature you control connives X, where X is the number of creatures that died this turn. (Draw X cards, then discard X cards. Put a +1/+1 counter on that creature for each nonland card discarded this way.)","",["Connive"]],
  ["Exalted Sunborn","{3}{W}{W}","Creature — Angel Wizard","Flying, lifelink\nIf one or more tokens would be created under your control, twice that many of those tokens are created instead.\nWarp {1}{W} (You may cast this card from your hand for its warp cost. Exile this creature at the beginning of the next end step, then you may cast it from exile on a later turn.)","4/5",["Flying","Lifelink","Warp"]],
  ["Silent Arbiter","{4}","Artifact Creature — Construct","No more than one creature can attack each combat.\nNo more than one creature can block each combat.","1/5",[]],
  ["Glaring Fleshraker","{2}{C}","Creature — Eldrazi Drone","Whenever you cast a colorless spell, create a 0/1 colorless Eldrazi Spawn creature token with \"Sacrifice this token: Add {C}.\"\nWhenever another colorless creature you control enters, this creature deals 1 damage to each opponent.","2/2",[]],
  ["Twilight Prophet","{2}{B}{B}","Creature — Vampire Cleric","Flying\nAscend (If you control ten or more permanents, you get the city's blessing for the rest of the game.)\nAt the beginning of your upkeep, if you have the city's blessing, reveal the top card of your library and put it into your hand. Each opponent loses X life and you gain X life, where X is that card's mana value.","2/4",["Flying","Ascend"]],
  ["Homeward Path","","Land","{T}: Add {C}.\n{T}: Each player gains control of all creatures they own.","",[]],
  ["Lethal Scheme","{2}{B}{B}","Instant","Convoke (Your creatures can help cast this spell. Each creature you tap while casting this spell pays for {1} or one mana of that creature's color.)\nDestroy target creature or planeswalker. Each creature that convoked this spell connives. (Draw a card, then discard a card. If you discarded a nonland card, put a +1/+1 counter on that creature.)","",["Connive","Convoke"]],
  ["Clever Impersonator","{2}{U}{U}","Creature — Shapeshifter","You may have this creature enter as a copy of any nonland permanent on the battlefield.","0/0",[]],
  ["Secret Tunnel","","Land — Cave","This land can't be blocked.\n{T}: Add {C}.\n{4}, {T}: Two target creatures you control that share a creature type can't be blocked this turn.","",[]],
  ["Magda, Brazen Outlaw","{1}{R}","Legendary Creature — Dwarf Berserker","Other Dwarves you control get +1/+0.\nWhenever a Dwarf you control becomes tapped, create a Treasure token.\nSacrifice five Treasures: Search your library for an artifact or Dragon card, put that card onto the battlefield, then shuffle.","2/1",["Treasure"]],
  ["Painful Quandary","{3}{B}{B}","Enchantment","Whenever an opponent casts a spell, that player loses 5 life unless they discard a card.","",[]],
  ["Forge Anew","{2}{W}","Enchantment","When this enchantment enters, return target Equipment card from your graveyard to the battlefield.\nDuring your turn, you may activate equip abilities any time you could cast an instant.\nYou may pay {0} rather than pay the equip cost of the first equip ability you activate during each of your turns.","",[]],
  ["Gleaming Splendor","{1}{W}","Enchantment","Whenever an opponent draws their second card each turn, you create a Treasure token.\n{2}{W}: Two target players each draw a card.","",["Treasure"]],
  ["Akroma's Memorial","{7}","Legendary Artifact","Creatures you control have flying, first strike, vigilance, trample, haste, and protection from black and from red.","",[]],
  ["Kambal, Profiteering Mayor","{1}{W}{B}","Legendary Creature — Human Advisor","Whenever one or more tokens your opponents control enter, for each of them, create a tapped token that's a copy of it. This ability triggers only once each turn.\nWhenever one or more tokens you control enter, each opponent loses 1 life and you gain 1 life.","2/4",[]],
  ["Kediss, Emberclaw Familiar","{1}{R}","Legendary Creature — Elemental Lizard","Whenever a commander you control deals combat damage to an opponent, it deals that much damage to each other opponent.\nPartner (You can have two commanders if both have partner.)","1/1",["Partner"]],
  ["Neheb, the Eternal","{3}{R}{R}","Legendary Creature — Zombie Minotaur Warrior","Afflict 3 (Whenever this creature becomes blocked, defending player loses 3 life.)\nAt the beginning of each of your postcombat main phases, add {R} for each 1 life your opponents have lost this turn.","4/6",["Afflict"]],
  ["Junji, the Midnight Sky","{3}{B}{B}","Legendary Creature — Dragon Spirit","Flying, menace\nWhen Junji dies, choose one —\n• Each opponent discards two cards and loses 2 life.\n• Put target non-Dragon creature card from a graveyard onto the battlefield under your control. You lose 2 life.","5/5",["Flying","Menace"]],
  ["Wasteland","","Land","{T}: Add {C}.\n{T}, Sacrifice this land: Destroy target nonbasic land.","",[]],
  ["Siren Stormtamer","{U}","Creature — Siren Pirate Wizard","Flying\n{U}, Sacrifice this creature: Counter target spell or ability that targets you or a creature you control.","1/1",["Flying"]],
  ["Amulet of Vigor","{1}","Artifact","Whenever a permanent you control enters tapped, untap it.","",[]],
  ["Haliya, Guided by Light","{2}{W}","Legendary Creature — Human Soldier","Whenever Haliya or another creature or artifact you control enters, you gain 1 life.\nAt the beginning of your end step, draw a card if you've gained 3 or more life this turn.\nWarp {W} (You may cast this card from your hand for its warp cost. Exile this creature at the beginning of the next end step, then you may cast it from exile on a later turn.)","3/3",["Warp"]],
  ["Full Throttle","{4}{R}{R}","Sorcery","After this main phase, there are two additional combat phases.\nAt the beginning of each combat this turn, untap all creatures that attacked this turn.","",[]],
  ["Insatiable Avarice","{B}","Sorcery","Spree (Choose one or more additional costs.)\n+ {2} — Search your library for a card, then shuffle and put that card on top.\n+ {B}{B} — Target player draws three cards and loses 3 life.","",["Spree"]],
  ["Wheel of Misfortune","{2}{R}","Sorcery","Each player secretly chooses a number 0 or greater, then all players reveal those numbers simultaneously and determine the highest and lowest numbers revealed this way. Wheel of Misfortune deals damage equal to the highest number to each player who chose that number. Each player who didn't choose the lowest number discards their hand, then draws seven cards.","",[]],
  ["Twinflame","{1}{R}","Sorcery","Strive — This spell costs {2}{R} more to cast for each target beyond the first.\nChoose any number of target creatures you control. For each of them, create a token that's a copy of that creature, except it has haste. Exile those tokens at the beginning of the next end step.","",["Strive"]],
  ["Coveted Jewel","{6}","Artifact","When this artifact enters, draw three cards.\n{T}: Add three mana of any one color.\nWhenever one or more creatures an opponent controls attack you and aren't blocked, that player draws three cards and gains control of this artifact. Untap it.","",[]],
  ["Liberator, Urza's Battlethopter","{3}","Legendary Artifact Creature — Thopter","Flash\nFlying\nYou may cast colorless spells and artifact spells as though they had flash.\nWhenever you cast a spell, if the amount of mana spent to cast that spell is greater than Liberator's power, put a +1/+1 counter on Liberator.","1/2",["Flying","Flash"]],
  ["Valakut, the Molten Pinnacle","","Land","This land enters tapped.\nWhenever a Mountain you control enters, if you control at least five other Mountains, you may have this land deal 3 damage to any target.\n{T}: Add {R}.","",[]],
  ["Waste Not","{1}{B}","Enchantment","Whenever an opponent discards a creature card, create a 2/2 black Zombie creature token.\nWhenever an opponent discards a land card, add {B}{B}.\nWhenever an opponent discards a noncreature, nonland card, draw a card.","",[]],
  ["Vorinclex, Monstrous Raider","{4}{G}{G}","Legendary Creature — Phyrexian Praetor","Trample, haste\nIf you would put one or more counters on a permanent or player, put twice that many of each of those kinds of counters on that permanent or player instead.\nIf an opponent would put one or more counters on a permanent or player, they put half that many of each of those kinds of counters on that permanent or player instead, rounded down.","6/6",["Haste","Trample"]],
  ["Chromatic Orrery","{7}","Legendary Artifact","You may spend mana as though it were mana of any color.\n{T}: Add {C}{C}{C}{C}{C}.\n{5}, {T}: Draw a card for each color among permanents you control.","",[]],
  ["Vexing Bauble","{1}","Artifact","Whenever a player casts a spell, if no mana was spent to cast it, counter that spell.\n{1}, {T}, Sacrifice this artifact: Draw a card.","",[]],
  ["Undying Malice","{B}","Instant","Until end of turn, target creature gains \"When this creature dies, return it to the battlefield tapped under its owner's control with a +1/+1 counter on it.\"","",[]],
  ["Astral Cornucopia","{X}{X}{X}","Artifact","This artifact enters with X charge counters on it.\n{T}: Choose a color. Add one mana of that color for each charge counter on this artifact.","",[]],
  ["Peer into the Abyss","{4}{B}{B}{B}","Sorcery","Target player draws cards equal to half the number of cards in their library and loses half their life. Round up each time.","",[]],
  ["Defense of the Heart","{3}{G}","Enchantment","At the beginning of your upkeep, if an opponent controls three or more creatures, sacrifice this enchantment, search your library for up to two creature cards, put those cards onto the battlefield, then shuffle.","",[]],
  ["Past in Flames","{3}{R}","Sorcery","Each instant and sorcery card in your graveyard gains flashback until end of turn. The flashback cost is equal to its mana cost.\nFlashback {4}{R} (You may cast this card from your graveyard for its flashback cost. Then exile it.)","",["Flashback"]],
  ["Conqueror's Flail","{2}","Artifact — Equipment","Equipped creature gets +1/+1 for each color among permanents you control.\nAs long as this Equipment is attached to a creature, your opponents can't cast spells during your turn.\nEquip {2}","",["Equip"]],
  ["Valgavoth, Terror Eater","{6}{B}{B}{B}","Legendary Creature — Elder Demon","Flying, lifelink\nWard—Sacrifice three nonland permanents.\nIf a card you didn't control would be put into an opponent's graveyard from anywhere, exile it instead.\nDuring your turn, you may play cards exiled with Valgavoth. If you cast a spell this way, pay life equal to its mana value rather than pay its mana cost.","9/9",["Flying","Lifelink","Ward"]],
  ["Balefire Dragon","{5}{R}{R}","Creature — Dragon","Flying\nWhenever this creature deals combat damage to a player, it deals that much damage to each creature that player controls.","6/6",["Flying"]],
  ["Jadar, Ghoulcaller of Nephalia","{1}{B}","Legendary Creature — Human Wizard","At the beginning of your end step, if you control no creatures with decayed, create a 2/2 black Zombie creature token with decayed. (It can't block. When it attacks, sacrifice it at end of combat.)","1/1",[]],
  ["Aven Mindcensor","{2}{W}","Creature — Bird Wizard","Flash\nFlying\nIf an opponent would search a library, that player searches the top four cards of that library instead.","2/1",["Flying","Flash"]],
  ["Vigor","{3}{G}{G}{G}","Creature — Elemental Incarnation","Trample\nIf damage would be dealt to another creature you control, prevent that damage. Put a +1/+1 counter on that creature for each 1 damage prevented this way.\nWhen Vigor is put into a graveyard from anywhere, shuffle it into its owner's library.","6/6",["Trample"]],
  ["Chronicle of Victory","{6}","Legendary Artifact","As Chronicle of Victory enters, choose a creature type.\nCreatures you control of the chosen type get +2/+2 and have first strike and trample.\nWhenever you cast a spell of the chosen type, draw a card.","",[]],
  ["Alexios, Deimos of Kosmos","{3}{R}","Legendary Creature — Human Berserker","Trample\nAlexios attacks each combat if able, can't be sacrificed, and can't attack its owner.\nAt the beginning of each player's upkeep, that player gains control of Alexios, untaps it, and puts a +1/+1 counter on it. It gains haste until end of turn.","4/4",["Trample"]],
  ["Flare of Malice","{2}{B}{B}","Instant","You may sacrifice a nontoken black creature rather than pay this spell's mana cost.\nEach opponent sacrifices a creature or planeswalker with the greatest mana value among creatures and planeswalkers they control.","",[]],
  ["Whir of Invention","{X}{U}{U}{U}","Instant","Improvise (Your artifacts can help cast this spell. Each artifact you tap after you're done activating mana abilities pays for {1}.)\nSearch your library for an artifact card with mana value X or less, put it onto the battlefield, then shuffle.","",["Improvise"]],
  ["Endurance","{1}{G}{G}","Creature — Elemental Incarnation","Flash\nReach\nWhen this creature enters, up to one target player puts all the cards from their graveyard on the bottom of their library in a random order.\nEvoke—Exile a green card from your hand.","3/4",["Reach","Evoke","Flash"]],
  ["Thassa, Deep-Dwelling","{3}{U}","Legendary Enchantment Creature — God","Indestructible\nAs long as your devotion to blue is less than five, Thassa isn't a creature.\nAt the beginning of your end step, exile up to one other target creature you control, then return that card to the battlefield under your control.\n{3}{U}: Tap another target creature.","6/5",["Indestructible"]],
  ["Sword of Fire and Ice","{3}","Artifact — Equipment","Equipped creature gets +2/+2 and has protection from red and from blue.\nWhenever equipped creature deals combat damage to a player, this Equipment deals 2 damage to any target and you draw a card.\nEquip {2}","",["Equip"]],
  ["Persist","{1}{B}","Sorcery","Return target nonlegendary creature card from your graveyard to the battlefield with a -1/-1 counter on it.","",[]],
  ["Mahadi, Emporium Master","{1}{B}{R}","Legendary Creature — Devil","At the beginning of your end step, create a Treasure token for each creature that died this turn. (It's an artifact with \"{T}, Sacrifice this token: Add one mana of any color.\")","3/3",["Treasure"]],
  ["Scroll Rack","{2}","Artifact","{1}, {T}: Exile any number of cards from your hand face down. Put that many cards from the top of your library into your hand. Then look at the exiled cards and put them on top of your library in any order.","",[]],
  ["Ulamog, the Ceaseless Hunger","{10}","Legendary Creature — Eldrazi","When you cast this spell, exile two target permanents.\nIndestructible\nWhenever Ulamog attacks, defending player exiles the top twenty cards of their library.","10/10",["Indestructible"]],
  ["Kiki-Jiki, Mirror Breaker","{2}{R}{R}{R}","Legendary Creature — Goblin Shaman","Haste\n{T}: Create a token that's a copy of target nonlegendary creature you control, except it has haste. Sacrifice it at the beginning of the next end step.","2/2",["Haste"]],
  ["Mikaeus, the Unhallowed","{3}{B}{B}{B}","Legendary Creature — Zombie Cleric","Intimidate (This creature can't be blocked except by artifact creatures and/or creatures that share a color with it.)\nWhenever a Human deals damage to you, destroy it.\nOther non-Human creatures you control get +1/+1 and have undying. (When a creature with undying dies, if it had no +1/+1 counters on it, return it to the battlefield under its owner's control with a +1/+1 counter on it.)","5/5",["Intimidate"]],
  ["Awaken the Woods","{X}{G}{G}","Sorcery","Create X 1/1 green Forest Dryad land creature tokens. (They're affected by summoning sickness.)","",[]],
  ["Simic Ascendancy","{G}{U}","Enchantment","{1}{G}{U}: Put a +1/+1 counter on target creature you control.\nWhenever one or more +1/+1 counters are put on a creature you control, put that many growth counters on this enchantment.\nAt the beginning of your upkeep, if this enchantment has twenty or more growth counters on it, you win the game.","",[]],
  ["Ad Nauseam","{3}{B}{B}","Instant","Reveal the top card of your library and put that card into your hand. You lose life equal to its mana value. You may repeat this process any number of times.","",[]],
  ["The Water Crystal","{2}{U}{U}","Legendary Artifact","Blue spells you cast cost {1} less to cast.\nIf an opponent would mill one or more cards, they mill that many cards plus four instead.\n{4}{U}{U}, {T}: Each opponent mills cards equal to the number of cards in your hand.","",["Mill"]],
  ["Sephara, Sky's Blade","{4}{W}{W}{W}","Legendary Creature — Angel","You may pay {W} and tap four untapped creatures you control with flying rather than pay this spell's mana cost.\nFlying, lifelink\nOther creatures you control with flying have indestructible. (Damage and effects that say \"destroy\" don't destroy them.)","7/7",["Flying","Lifelink"]],
  ["Dolmen Gate","{2}","Artifact","Prevent all combat damage that would be dealt to attacking creatures you control.","",[]],
];
// [layout, front, back]
const TWO = [
  ['modal_dfc', ["Legion Leadership","{1}{R/W}","Instant","Until end of turn, double target creature's power and it gains first strike.","",["Double"]],
    ["Legion Stronghold","","Land","This land enters tapped.\n{T}: Add {R} or {W}.","",["Double"]]],
  ['modal_dfc', ["Wandering Archaic","{5}","Creature — Avatar","Whenever an opponent casts an instant or sorcery spell, they may pay {2}. If they don't, you may copy that spell. You may choose new targets for the copy.","4/4",[]],
    ["Explore the Vastlands","{3}","Sorcery","Each player looks at the top five cards of their library and may reveal a land card and/or an instant or sorcery card from among them. Each player puts the cards they revealed this way into their hand and the rest on the bottom of their library in a random order. Each player gains 3 life.","",[]]],
];
const { db, start: begin, use, life, toks, field, kill, names, step, nextTurn, inCommand, pool, stops } = widenTable([...REAL, ...TWO.map(([layout, f, k], i) => twoFaced(layout, f, k, 900 + i))], [
  ['Isle', '', 'Basic Land — Island', '({T}: Add {U}.)'], ['Mount', '', 'Basic Land — Mountain', '({T}: Add {R}.)'], ['Bog', '', 'Basic Land — Swamp', '({T}: Add {B}.)'],
  ['Squad', '{W}', 'Sorcery', 'Create two 1/1 white Soldier creature tokens.'], ['Knight', '{W}', 'Creature — Knight', '', '2/2'], ['Oak', '{4}{G}', 'Creature — Treefolk', '', '1/6'],
  ['Hero', '{1}{W}', 'Legendary Creature — Human', 'When this creature enters, you gain 1 life.', '2/2'], ['Zap', '{R}', 'Instant', 'Zap deals 3 damage to target creature.'], ['Rune', '{W}', 'Enchantment', ''],
  ['Tapper', '{1}{G}', 'Creature — Elf', '{T}: Add {G}.', '1/1'], ['Pinger', '{1}{U}', 'Creature — Wizard', '{3}{U}, {T}: Draw a card.', '1/1'], ['Dark Ones', '{B}{B}', 'Sorcery', 'You gain 1 life.'],
  ['Walker', '{3}{U}', 'Legendary Planeswalker — Jace', '+1: Draw a card.', null, []], ['Mend', '{W}', 'Sorcery', 'You gain 3 life.'],
  ['Hoard', '{R}', 'Sorcery', 'Create five Treasure tokens.'], ['Crag', '', 'Land — Mountain', '({T}: Add {R}.)'], ['Seed', '{G}', 'Sorcery', 'Put a +1/+1 counter on target creature.'], ['Free Lunch', '{0}', 'Sorcery', 'You gain 4 life.'],
]);
// the plain cards the tests play with are in every deck
const start = (cards, opts) => begin([...cards, 'Rock', 'Giant', 'Knight', 'Study', 'Leech', 'Nope', 'Golem', 'Isle', 'Mount', 'Bog', 'Squad', 'Hero', 'Oak', 'Zap', 'Rune', 'Tapper', 'Pinger', 'Mend', 'Rex'], opts);
const manaOf = (x, u) => manaAbilitiesOf(x.g, x.o(u)).flatMap((a) => a.choices.map((c) => c.join('')));
const hand = (x, p) => x.mine(p, 'hand').length;
const act = (x, p, a) => { x.g.act(p.id, a); x.s(); };
const land = (x, p, uid, extra = {}) => act(x, p, { type: 'move', uid, to: 'battlefield', play: true, ...extra });
// the top cards of a library, in order (several of the same name too)
const stack = (x, p, ...ns) => { const lib = x.mine(p, 'library'), used = []; for (const n of ns) { const u = lib.find((v) => x.g.cardName(x.o(v)) === n && !used.includes(v)); if (u) used.push(u); } lib.splice(0, lib.length, ...used, ...lib.filter((u) => !used.includes(u))); };
const cardIn = (x, p, z, n) => x.mine(p, z).find((u) => x.g.cardName(x.o(u)) === n);
const has = (x, u, k) => x.ch(u).keywords.has(k);
const pt = (x, u) => [x.ch(u).power, x.ch(u).toughness];
const face = (x, p, u) => castableFor(x.g, p.id)[u]?.[0];
const exiled = (x, n) => x.g.zones.exile.find((u) => x.g.cardName(x.o(u)) === n);
// on the stack and not resolved yet
const put = (x, p, n, extra = {}) => { const uid = extra.uid || x.toHand(x.g, p.id, n); x.g.act(p.id, { type: 'cast', ...extra, uid }); return x.g.zones.stack.at(-1); };

test('every one of them runs fully', () => {
  const all = [...REAL.map((r) => r[0]), ...TWO.map(([, f, k]) => `${f[0]} // ${k[0]}`)];
  for (const n of all) assert.equal(scriptStatus(db.named(n)), 'full', n);
  for (const n of Object.keys(WIDEN6_SCRIPTS)) assert.ok(all.some((r) => r.split(' // ').includes(n)), `${n} is tested here`);
});

// ---- creatures, combat and control ----
test('Augur of Autumn: creatures off the top only with coven', () => {
  const x = start(['Augur of Autumn', 'Mage']), { a } = x; x.on(a, 'Augur of Autumn'); stack(x, a, 'Bear');
  const top = () => x.mine(a, 'library')[0];
  assert.ok(!face(x, a, top()));
  x.on(a, 'Giant'); x.on(a, 'Mage'); assert.ok(face(x, a, top())?.ok);
  const u = top(); act(x, a, { type: 'cast', uid: u }); assert.equal(field(x, a, 'Bear').length, 1);
  stack(x, a, 'Bolt'); assert.ok(!face(x, a, top()));
});
test('Electro: red mana for spells, kept between steps; X damage as he leaves', () => {
  const x = start(['Electro, Assaulting Battery']), { a, b } = x, e = x.on(a, 'Electro, Assaulting Battery'), was = life(x, b);
  x.play(a, 'Mend'); assert.equal(pool(x, a).R, 1);
  act(x, a, { type: 'tap', uid: field(x, a, 'Rainbow').find((u) => !x.o(u).tapped), mana: 'U' });
  step(x, 'main2'); assert.deepEqual(pool(x, a), { R: 1 });
  kill(x, a, e); x.say(b.id); x.say('3'); assert.equal(life(x, b), was - 3);
});
test('Requisition Raid: any of its three modes, each paid for', () => {
  const x = start(['Requisition Raid']), { a, b } = x, [rock, rune, bear, foe] = [x.on(b, 'Rock'), x.on(b, 'Rune'), x.on(a, 'Bear'), x.on(b, 'Bear')];
  x.play(a, 'Requisition Raid', { modes: [0, 1, 2], targets: [[rock], [rune], [a.id]] });
  assert.ok(!x.o(rock) || x.o(rock).zone !== 'battlefield'); assert.equal(field(x, b, 'Rune').length, 0);
  assert.deepEqual([x.plus(bear), x.plus(foe)], [1, 0]);
  assert.equal(field(x, a, 'Rainbow').filter((u) => x.o(u).tapped).length, 4);
});
test("Spymaster's Vault: connives as many as died", () => {
  const x = start(["Spymaster's Vault"]), { a, b } = x, v = x.on(a, "Spymaster's Vault"), g = x.on(a, 'Giant'); assert.ok(x.ch(v)); x.o(v).tapped = false;
  kill(x, b, x.on(b, 'Bear')); kill(x, a, x.on(a, 'Bear'));
  const n = hand(x, a), land1 = x.toHand(x.g, a.id, 'Isle'), spell = x.toHand(x.g, a.id, 'Bolt');
  use(x, a, v, /connives/, { targets: [g] }); assert.equal(x.g.choices[0].min, 2);
  x.say(land1, spell); assert.equal(x.plus(g), 1); assert.equal(hand(x, a), n + 2);
});
test('Exalted Sunborn: twice the tokens; a warp cost', () => {
  const x = start(['Exalted Sunborn']), { a } = x; x.on(a, 'Exalted Sunborn'); x.play(a, 'Squad'); assert.equal(toks(x, 'Soldier').length, 4);
  const u = x.toHand(x.g, a.id, 'Exalted Sunborn'); assert.ok(face(x, a, u).alts?.some((q) => /warp/i.test(q.alt)) || castableFor(x.g, a.id)[u].some((q) => /warp/i.test(q.alt || '')));
});
test('Silent Arbiter: one attacker and one blocker', () => {
  const x = start(['Silent Arbiter']), { a, b } = x, [p, q] = [x.on(a, 'Bear'), x.on(a, 'Bear')], [r, s] = [x.on(b, 'Bear'), x.on(b, 'Bear')]; x.on(b, 'Silent Arbiter');
  for (const u of [p, q]) x.o(u).summoningSick = false;
  for (let i = 0; i < 6 && x.g.turn.step !== 'attackers'; i++) act(x, a, { type: 'nextStep', to: 'attackers' });
  act(x, a, { type: 'attack', uid: p, target: b.id }); stops(x, () => act(x, a, { type: 'attack', uid: q, target: b.id }), /only one creature can attack/);
  act(x, a, { type: 'declareAttackers' }); step(x, 'blockers');
  act(x, b, { type: 'block', uid: r, attacker: p }); stops(x, () => act(x, b, { type: 'block', uid: s, attacker: p }), /only one creature can block/);
});
test('Glaring Fleshraker: a Spawn for a colorless spell, and it stings', () => {
  const x = start(['Glaring Fleshraker']), { a, b } = x; x.on(a, 'Glaring Fleshraker'); const was = life(x, b);
  x.play(a, 'Rock'); assert.equal(toks(x, 'Eldrazi Spawn').length, 1); assert.equal(life(x, b), was - 1);
  use(x, a, toks(x, 'Eldrazi Spawn')[0].uid, /Add/); assert.equal(pool(x, a).C, 1);
});
test("Twilight Prophet: the top card and its mana value, with the city's blessing", () => {
  const x = start(['Twilight Prophet'], { lands: 3 }), { a, b } = x; x.on(a, 'Twilight Prophet');
  nextTurn(x); const h = hand(x, a); stack(x, a, 'Giant'); nextTurn(x); assert.equal(life(x, b), life(x, a)); // no blessing: nothing revealed
  assert.ok(hand(x, a) <= h + 1);
  for (let i = 0; i < 3; i++) { x.on(a, 'Rock'); x.on(a, 'Isle'); };
  nextTurn(x); stack(x, a, 'Giant'); const [was, mine] = [life(x, b), life(x, a)]; nextTurn(x); step(x, 'main1');
  assert.deepEqual([life(x, a), life(x, b)], [mine + 5, was - 5]); assert.ok(cardIn(x, a, 'hand', 'Giant'));
});
test('Homeward Path: everyone gets their creatures back', () => {
  const x = start(['Homeward Path']), { a, b } = x, h = x.on(a, 'Homeward Path'), g = x.on(a, 'Giant'); x.o(g).controller = b.id;
  use(x, a, h, /gains control/); assert.equal(x.o(g).controller, a.id); assert.ok(manaOf(x, h).includes('C'));
});
test('Lethal Scheme: the creatures that helped connive', () => {
  const x = start(['Lethal Scheme', 'Zed'], { lands: 2 }), { a, b } = x, foe = x.on(b, 'Giant'), [p, q] = [x.on(a, 'Zed'), x.on(a, 'Bear')], c = x.toHand(x.g, a.id, 'Bolt');
  x.play(a, 'Lethal Scheme', { targets: [foe], convoke: [p, q] }); assert.ok(x.o(p).tapped);
  x.say(c); assert.equal(x.plus(p), 1); const l = x.mine(a, 'hand').find((u) => /Land/.test(x.g.card(x.o(u).card).type)) || x.toHand(x.g, a.id, 'Isle');
  assert.ok(x.g.choices.length); x.say(x.g.choices[0].options.some((o) => o.value === l) ? l : x.g.choices[0].options[0].value);
  assert.equal(field(x, b, 'Giant').length, 0); assert.equal(x.g.choices.length, 0);
});
test('Clever Impersonator: a copy of any nonland permanent', () => {
  const x = start(['Clever Impersonator']), { a, b } = x, rune = x.on(b, 'Rune');
  x.play(a, 'Clever Impersonator', { copy: rune }); assert.equal(field(x, a, 'Rune').length, 1);
});
test('Secret Tunnel: two creatures that share a type', () => {
  const x = start(['Secret Tunnel']), { a } = x, t = x.on(a, 'Secret Tunnel'), [p, q, r] = [x.on(a, 'Bear'), x.on(a, 'Bear'), x.on(a, 'Giant')];
  stops(x, () => use(x, a, t, /share/, { targets: [p, r] }), /share a creature type/);
  use(x, a, t, /share/, { targets: [p, q] }); assert.ok(has(x, p, 'unblockable') && has(x, q, 'unblockable') && !has(x, r, 'unblockable'));
});
test('Magda: a Treasure when a Dwarf taps; five of them fetch an artifact or Dragon', () => {
  const x = start(['Magda, Brazen Outlaw', 'Balefire Dragon', 'Hoard']), { a, b } = x, m = x.on(a, 'Magda, Brazen Outlaw'); x.o(m).summoningSick = false;
  x.attack(a, [m], b); assert.equal(toks(x, 'Treasure').length, 1);
  const y = start(['Magda, Brazen Outlaw', 'Balefire Dragon', 'Hoard']), k = y.on(y.a, 'Magda, Brazen Outlaw');
  y.play(y.a, 'Hoard');
  use(y, y.a, k, /five Treasures/, { sacrifice: toks(y, 'Treasure').map((o) => o.uid).slice(0, 5) });
  y.say(y.g.choices[0].options.find((o) => /Balefire/.test(o.label)).value); assert.equal(field(y, y.a, 'Balefire Dragon').length, 1);
});
test('Painful Quandary: 5 life or a card', () => {
  const x = start(['Painful Quandary']), { a, b } = x; x.on(b, 'Painful Quandary'); const was = life(x, a);
  x.play(a, 'Rock'); x.say('life'); assert.equal(life(x, a), was - 5);
  const c = x.toHand(x.g, a.id, 'Bolt'); x.play(a, 'Rock'); x.say(c); assert.equal(life(x, a), was - 5); assert.equal(x.g.objects.get(c)?.zone ?? 'gone', 'gone');
});
test('Forge Anew: an Equipment back; free and instant-speed equips on your turn', () => {
  const x = start(['Forge Anew', 'Blade'], { lands: 3 }), { a, b } = x; x.dead(a, 'Blade'); x.play(a, 'Forge Anew'); if (x.g.choices.length) x.say(x.g.choices[0].options[0].value);
  const [bl] = field(x, a, 'Blade'), [p, q] = [x.on(a, 'Bear'), x.on(a, 'Bear')]; assert.ok(bl);
  x.attack(a, [p], b); use(x, a, bl, /Equip/i, { targets: [p] }); assert.equal(x.o(bl).attachedTo, p);
  stops(x, () => use(x, a, bl, /Equip/i, { targets: [q] }), /mana|pay/i); // the second one costs
  x.hit(); nextTurn(x); step(x, 'main1');
  for (const u of field(x, a, 'Rainbow')) x.o(u).tapped = false;
  stops(x, () => use(x, a, bl, /Equip/i, { targets: [q] }), /./);
});
test('Gleaming Splendor: a Treasure on their second draw; two players draw', () => {
  const x = start(['Gleaming Splendor']), { a, b } = x, g = x.on(a, 'Gleaming Splendor'), [h, k] = [hand(x, a), hand(x, b)];
  use(x, a, g, /Two target/, { targets: [a.id, b.id] }); assert.deepEqual([hand(x, a), hand(x, b)], [h + 1, k + 1]); assert.equal(toks(x, 'Treasure').length, 0);
  act(x, b, { type: 'draw', n: 1 }); assert.equal(toks(x, 'Treasure').length, 1);
});
test("Akroma's Memorial: the lot for your creatures", () => {
  const x = start(["Akroma's Memorial"]), { a, b } = x; x.on(a, "Akroma's Memorial"); const u = x.on(a, 'Bear'), z = x.on(b, 'Bear');
  for (const k of ['flying', 'first strike', 'vigilance', 'trample', 'haste']) assert.ok(has(x, u, k) && !has(x, z, k), k);
  assert.throws(() => x.play(b, 'Zap', { targets: [u] }));
});
test('Kambal: tapped copies of their tokens once a turn, a drain for yours', () => {
  const x = start(['Kambal, Profiteering Mayor']), { a, b } = x; x.on(b, 'Kambal, Profiteering Mayor'); const [was, mine] = [life(x, a), life(x, b)];
  x.play(a, 'Squad'); const got = field(x, b, 'Soldier'); assert.equal(got.length, 2); assert.ok(got.every((u) => x.o(u).tapped));
  assert.deepEqual([life(x, a), life(x, b)], [was - 1, mine + 1]);
  x.play(a, 'Squad'); assert.equal(field(x, b, 'Soldier').length, 2);
});
test("Kediss: a commander's combat damage to the other opponents too", () => {
  const x = start(['Kediss, Emberclaw Familiar'], { n: 3 }), { a, b } = x, c = x.g.players.find((p) => p !== a && p.id !== a.id && p.id !== b.id); x.on(a, 'Kediss, Emberclaw Familiar');
  const u = x.on(a, 'Giant'); x.o(u).isCommander = true; x.o(u).commanderId = u; const [p, q] = [life(x, b), life(x, c)];
  x.fight(a, [u], b); assert.deepEqual([life(x, b), life(x, c)], [p - 5, q - 5]);
});
test('Neheb: red mana for the life they lost', () => {
  const x = start(['Neheb, the Eternal']), { a, b } = x; x.on(a, 'Neheb, the Eternal'); x.play(a, 'Bolt', { targets: [b.id] }); x.play(a, 'Leech', { targets: [b.id] });
  step(x, 'main2'); assert.equal(pool(x, a).R, 6);
});
test('Junji: discard and drain, or a creature back that isn\'t a Dragon', () => {
  const x = start(['Junji, the Midnight Sky', 'Balefire Dragon']), { a, b } = x, bear = x.dead(b, 'Bear'), d = x.dead(b, 'Balefire Dragon'), was = life(x, a);
  kill(x, a, x.on(a, 'Junji, the Midnight Sky')); x.say(x.g.choices[0].options[1].value);
  if (x.g.choices.length) { assert.ok(!x.g.choices[0].options.some((o) => o.value === d)); x.say(bear); }
  assert.equal(field(x, a, 'Bear').length, 1); assert.equal(life(x, a), was - 2);
  const [h, l] = [hand(x, b), life(x, b)]; kill(x, a, x.on(a, 'Junji, the Midnight Sky')); // no other creature card to take: the first mode
  x.say(...x.mine(b, 'hand').slice(0, 2)); assert.deepEqual([hand(x, b), life(x, b)], [h - 2, l - 2]);
});
test('Wasteland: a nonbasic land', () => {
  const x = start(['Wasteland']), { a, b } = x, w = x.on(a, 'Wasteland'), isle = x.on(b, 'Isle'), [r] = field(x, b, 'Rainbow');
  stops(x, () => use(x, a, w, /Destroy/, { targets: [isle] }), /./); use(x, a, w, /Destroy/, { targets: [r] }); assert.ok(!field(x, b, 'Rainbow').includes(r)); assert.equal(field(x, a, 'Wasteland').length, 0);
});
test('Siren Stormtamer: counters what targets you or your creature', () => {
  const x = start(['Siren Stormtamer']), { a, b } = x, s = x.on(b, 'Siren Stormtamer'), g = x.on(b, 'Bear'), mine = x.on(a, 'Giant'), was = life(x, b);
  const none = put(x, a, 'Bolt', { targets: [mine] }); stops(x, () => use(x, b, s, /Counter/, { targets: [none] }), /./); x.s();
  const p = put(x, a, 'Bolt', { targets: [b.id] }); use(x, b, s, /Counter/, { targets: [p] }); assert.equal(life(x, b), was);
  const s2 = x.on(b, 'Siren Stormtamer'), q = put(x, a, 'Zap', { targets: [g] }); use(x, b, s2, /Counter/, { targets: [q] }); assert.equal(field(x, b, 'Bear').length, 1);
});
test('Amulet of Vigor: what enters tapped untaps', () => {
  const x = start(['Amulet of Vigor', 'Valakut, the Molten Pinnacle']), { a } = x; x.on(a, 'Amulet of Vigor');
  const v = x.toHand(x.g, a.id, 'Valakut, the Molten Pinnacle'); land(x, a, v); assert.equal(x.o(field(x, a, 'Valakut, the Molten Pinnacle')[0]).tapped, false);
});
test('Haliya: 1 life each, and a card at 3', () => {
  const x = start(['Haliya, Guided by Light']), { a } = x, was = life(x, a); x.play(a, 'Haliya, Guided by Light'); x.play(a, 'Rock'); assert.equal(life(x, a), was + 2);
  x.play(a, 'Bear'); const h = hand(x, a); step(x, 'end'); assert.equal(hand(x, a), h + 1);
});
test('Full Throttle: two more combats, attackers untapped for each', () => {
  const x = start(['Full Throttle']), { a, b } = x, u = x.on(a, 'Bear'), was = life(x, b); x.o(u).summoningSick = false;
  x.play(a, 'Full Throttle');
  let fights = 0;
  for (let i = 0; i < 60 && x.g.turn.step !== 'main2'; i++) {
    if (x.g.turn.step === 'attackers' && !x.g.combat.declared) { assert.equal(x.o(u).tapped, false); act(x, a, { type: 'attack', uid: u, target: b.id }); act(x, a, { type: 'declareAttackers' }); fights += 1; }
    else if (x.g.turn.step === 'blockers' && !x.g.combat.blocksDone.length) act(x, b, { type: 'declareBlockers' });
    else if (x.g.turn.step === 'beginCombat') act(x, a, { type: 'nextStep', to: 'attackers' }); else act(x, a, { type: 'nextStep' });
  }
  assert.equal(fights, 3);
  assert.equal(life(x, b), was - 6);
});
test('Insatiable Avarice: a card on top, then three drawn', () => {
  const x = start(['Insatiable Avarice', 'Vigor']), { a } = x, was = life(x, a);
  x.play(a, 'Insatiable Avarice', { modes: [0, 1], targets: [a.id] });
  x.say(x.g.choices[0].options.find((o) => /Vigor/.test(o.label)).value); assert.ok(cardIn(x, a, 'hand', 'Vigor')); assert.equal(life(x, a), was - 3);
});
test('Wheel of Misfortune: secret numbers', () => {
  const x = start(['Wheel of Misfortune']), { a, b } = x, [p, q] = [life(x, a), life(x, b)]; x.play(a, 'Wheel of Misfortune'); const h = hand(x, a);
  x.say('0'); assert.equal(x.g.choices[0].pid, b.id); x.say('4');
  assert.deepEqual([life(x, a), life(x, b)], [p, q - 4]); assert.deepEqual([hand(x, a), hand(x, b)], [h, 7]);
  x.play(a, 'Wheel of Misfortune'); const k = hand(x, a); x.say('2'); x.say('2'); assert.equal(hand(x, a), k); assert.equal(life(x, a), p - 2);
});
test('Twinflame: {2}{R} for each target beyond the first', () => {
  const x = start(['Twinflame'], { lands: 5 }), { a } = x, [p, q] = [x.on(a, 'Bear'), x.on(a, 'Giant')];
  x.play(a, 'Twinflame', { targets: [p, q] }); assert.equal(field(x, a, 'Rainbow').filter((u) => x.o(u).tapped).length, 5);
  const t = [...toks(x, 'Bear'), ...toks(x, 'Giant')]; assert.equal(t.length, 2); assert.ok(t.every((o) => has(x, o.uid, 'haste')));
  step(x, 'end'); assert.equal(toks(x, 'Bear').length, 0);
  const y = start(['Twinflame'], { lands: 4 }), r = [y.on(y.a, 'Bear'), y.on(y.a, 'Giant')]; assert.throws(() => y.play(y.a, 'Twinflame', { targets: r }));
});
test('Legion Leadership: double power and first strike; the land enters tapped', () => {
  const x = start(['Legion Leadership // Legion Stronghold']), { a } = x, g = x.on(a, 'Giant');
  x.play(a, 'Legion Leadership // Legion Stronghold', { targets: [g] }); assert.deepEqual(pt(x, g), [10, 5]); assert.ok(has(x, g, 'first strike'));
  const l = x.toHand(x.g, a.id, 'Legion Leadership // Legion Stronghold'); land(x, a, l, { face: 1 }); assert.equal(x.o(field(x, a, 'Legion Stronghold')[0]).tapped, true);
});
test('Coveted Jewel: taken by an unblocked attacker', () => {
  const x = start(['Coveted Jewel']), { a, b } = x, j = x.on(b, 'Coveted Jewel'), [p, q] = [x.on(a, 'Bear'), x.on(a, 'Bear')]; x.o(j).tapped = true; const h = hand(x, a);
  assert.ok(manaOf(x, j).includes('UUU')); x.fight(a, [p, q], b); assert.equal(x.o(j).controller, a.id); assert.equal(x.o(j).tapped, false); assert.equal(hand(x, a), h + 3);
  const y = start(['Coveted Jewel']), k = y.on(y.b, 'Coveted Jewel'), u = y.on(y.a, 'Bear'), w = y.on(y.b, 'Oak'); y.fight(y.a, [u], y.b, [[w, u]]); assert.equal(y.o(k).controller, y.b.id);
});
test('Liberator: flash for colorless and artifact spells; grows when more mana than its power was spent', () => {
  const x = start(["Liberator, Urza's Battlethopter"]), { a, b } = x, l = x.on(b, "Liberator, Urza's Battlethopter"), [rock, bear] = [x.toHand(x.g, b.id, 'Rock'), x.toHand(x.g, b.id, 'Bear')];
  assert.ok(!face(x, b, rock).late); assert.ok(face(x, b, bear).late);
  x.play(b, 'Rock'); assert.equal(x.plus(l), 0); x.play(b, 'Golem'); assert.equal(x.plus(l), 1); x.play(b, 'Golem'); assert.equal(x.plus(l), 1);
});
test('Valakut: 3 damage at the sixth Mountain', () => {
  const x = start(['Valakut, the Molten Pinnacle', 'Crag']), { a, b } = x, was = life(x, b); x.on(a, 'Valakut, the Molten Pinnacle');
  for (let i = 0; i < 4; i++) x.on(a, 'Mount');
  x.on(a, 'Crag'); assert.equal(x.g.choices.length, 0); assert.equal(life(x, b), was);
  x.on(a, 'Crag'); for (let i = 0; i < 3 && x.g.choices.length; i++) x.say(x.g.choices[0].options.some((o) => o.value === b.id) ? b.id : 'yes'); assert.equal(life(x, b), was - 3);
});
test('Waste Not: a Zombie, {B}{B} or a card', () => {
  const x = start(['Waste Not']), { a, b } = x; x.on(a, 'Waste Not'); const h = hand(x, a); x.dead(b, 'Bear'); assert.equal(toks(x, 'Zombie').length, 1);
  x.dead(b, 'Isle'); assert.equal(pool(x, a).B, 2); assert.equal(hand(x, a), h); x.dead(b, 'Bolt'); assert.equal(hand(x, a), h + 1); x.dead(a, 'Bear'); assert.equal(toks(x, 'Zombie').length, 1);
});
test('Vorinclex: twice yours, half theirs', () => {
  const x = start(['Vorinclex, Monstrous Raider', 'Seed', 'Bulk']), { a, b } = x; x.on(a, 'Vorinclex, Monstrous Raider'); const [u, w] = [x.on(a, 'Bear'), x.on(b, 'Giant')];
  x.play(a, 'Bulk', { targets: [u] }); assert.equal(x.plus(u), 4); nextTurn(x); step(x, 'main1'); x.play(b, 'Bulk', { targets: [w] }); assert.equal(x.plus(w), 1);
  x.play(b, 'Seed', { targets: [w] }); assert.equal(x.plus(w), 1); // half of one is none
});
test('Chromatic Orrery: any mana as any color; a card per color', () => {
  const x = start(['Chromatic Orrery', 'Dark Ones', 'Zed'], { lands: 0 }), { a } = x, o = x.on(a, 'Chromatic Orrery'); x.on(a, 'Knight'); x.on(a, 'Zed'); for (let i = 0; i < 2; i++) x.on(a, 'Mount');
  const f = x.toHand(x.g, a.id, 'Dark Ones'); assert.ok(face(x, a, f).ok); assert.equal(face(x, a, f).cost, '{B}{B}'); x.play(a, 'Dark Ones', { uid: f });
  for (const u of field(x, a, 'Mount')) x.o(u).tapped = false; x.o(o).tapped = false; for (let i = 0; i < 4; i++) x.on(a, 'Rock'); const h = hand(x, a); use(x, a, o, /each color/); assert.equal(hand(x, a), h + 2);
});
test('Vexing Bauble: counters a spell nobody paid for', () => {
  const x = start(['Vexing Bauble', 'Free Lunch']), { a, b } = x, v = x.on(b, 'Vexing Bauble'), was = life(x, a);
  x.play(a, 'Free Lunch'); assert.equal(life(x, a), was); x.play(a, 'Mend'); assert.equal(life(x, a), was + 3);
  const h = hand(x, b); use(x, b, v, /Draw/); assert.equal(hand(x, b), h + 1);
});
test('Undying Malice: back tapped with a counter', () => {
  const x = start(['Undying Malice']), { a } = x, u = x.on(a, 'Bear'); x.play(a, 'Undying Malice', { targets: [u] }); kill(x, a, u);
  const [n] = field(x, a, 'Bear'); assert.ok(x.o(n).tapped); assert.equal(x.plus(n), 1);
});
test('Astral Cornucopia: a mana per charge counter', () => {
  const x = start(['Astral Cornucopia'], { lands: 6 }), { a } = x; x.play(a, 'Astral Cornucopia', { x: 2 }); const [u] = field(x, a, 'Astral Cornucopia');
  assert.equal(x.o(u).counters.charge, 2); assert.deepEqual(manaOf(x, u), ['WW', 'UU', 'BB', 'RR', 'GG']); act(x, a, { type: 'tap', uid: u, mana: 'U' }); assert.equal(pool(x, a).U, 2);
});
test('Peer into the Abyss: half the library, half the life, rounded up', () => {
  const x = start(['Peer into the Abyss']), { a, b } = x; b.life = 21; x.g.playerById(b.id).life = 21; const [n, h] = [x.mine(b, 'library').length, hand(x, b)];
  x.play(a, 'Peer into the Abyss', { targets: [b.id] }); assert.equal(hand(x, b), h + Math.ceil(n / 2)); assert.equal(life(x, b), 10);
});
test('Defense of the Heart: two creatures when an opponent has three', () => {
  const x = start(['Defense of the Heart', 'Vigor', 'Balefire Dragon']), { a, b } = x; x.on(a, 'Defense of the Heart'); x.on(b, 'Bear'); x.on(b, 'Bear'); nextTurn(x); nextTurn(x); step(x, 'main1'); assert.equal(field(x, a, 'Defense of the Heart').length, 1);
  x.on(b, 'Bear'); nextTurn(x); nextTurn(x); step(x, 'main1');
  const c = x.g.choices[0], pick = (re) => c.options.find((o) => re.test(o.label)).value; x.say(pick(/Vigor/), pick(/Balefire/));
  assert.equal(field(x, a, 'Vigor').length + field(x, a, 'Balefire Dragon').length, 2); assert.equal(field(x, a, 'Defense of the Heart').length, 0);
});
test('Past in Flames: flashback for every instant and sorcery', () => {
  const x = start(['Past in Flames']), { a, b } = x, u = x.dead(a, 'Bolt'), bear = x.dead(a, 'Bear'), was = life(x, b); assert.ok(!face(x, a, u));
  x.play(a, 'Past in Flames'); assert.ok(face(x, a, u).ok); assert.ok(!face(x, a, bear)); x.play(a, 'Bolt', { uid: u, targets: [b.id], alt: 'flashback' });
  assert.equal(life(x, b), was - 3); assert.ok(exiled(x, 'Bolt'));
});
test("Conqueror's Flail: +1/+1 per color; no spells for them on your turn", () => {
  const x = start(["Conqueror's Flail"]), { a, b } = x, f = x.on(a, "Conqueror's Flail"), u = x.on(a, 'Bear'), bolt = x.toHand(x.g, b.id, 'Bolt'); x.on(a, 'Knight');
  assert.ok(!face(x, b, bolt).late); use(x, a, f, /Equip/i, { targets: [u] }); assert.deepEqual(pt(x, u), [4, 4]); assert.ok(face(x, b, bolt).late);
});
test("Valgavoth: their cards are exiled, and yours to play for life", () => {
  const x = start(['Valgavoth, Terror Eater']), { a, b } = x, v = x.on(a, 'Valgavoth, Terror Eater'); kill(x, b, x.on(b, 'Giant')); x.g.act(b.id, { type: 'move', uid: x.toHand(x.g, b.id, 'Mount'), to: 'graveyard', free: true }); x.s();
  const u = exiled(x, 'Giant'), was = life(x, a); assert.ok(u); assert.equal(face(x, a, u).payLife, 5);
  act(x, a, { type: 'cast', uid: u }); assert.equal(life(x, a), was - 5); assert.equal(field(x, a, 'Giant').length, 1);
  land(x, a, exiled(x, 'Mount')); assert.equal(field(x, a, 'Mount').length, 1);
  x.dead(a, 'Bear'); assert.ok(cardIn(x, a, 'graveyard', 'Bear'));
  kill(x, b, x.on(b, 'Bear')); const e = exiled(x, 'Bear'); nextTurn(x); assert.ok(!face(x, a, e));
  // ward: three nonland permanents
  step(x, 'main1'); const own = [x.on(b, 'Rock'), x.on(b, 'Rock'), x.on(b, 'Rock')]; x.play(b, 'Bolt', { targets: [v] }); x.say('pay'); if (x.g.choices.length) x.say(...own); assert.equal(field(x, b, 'Rock').length, 0); assert.equal(x.o(v).damage, 3);
});
test('Balefire Dragon: burns their creatures', () => {
  const x = start(['Balefire Dragon']), { a, b } = x, d = x.on(a, 'Balefire Dragon'), g = x.on(a, 'Oak'); x.on(b, 'Bear'); x.on(b, 'Giant');
  x.fight(a, [d], b); assert.equal(field(x, b, 'Bear').length + field(x, b, 'Giant').length, 0); assert.equal(x.o(g).damage || 0, 0);
});
test('Jadar: a decayed Zombie when you have none', () => {
  const x = start(['Jadar, Ghoulcaller of Nephalia']); x.on(x.a, 'Jadar, Ghoulcaller of Nephalia'); step(x, 'end'); assert.equal(toks(x, 'Zombie').length, 1); assert.ok(has(x, toks(x, 'Zombie')[0].uid, 'decayed'));
  nextTurn(x); nextTurn(x); step(x, 'end'); assert.equal(toks(x, 'Zombie').length, 1);
});
test('Aven Mindcensor: only the top four', () => {
  const x = start(['Aven Mindcensor', 'Whir of Invention']), { a, b } = x; x.on(b, 'Aven Mindcensor'); stack(x, a, 'Rock', 'Bear', 'Bear', 'Bolt', 'Golem');
  x.play(a, 'Whir of Invention', { x: 2 }); assert.deepEqual(x.g.choices[0].options.filter((o) => x.o(o.value)).map((o) => x.g.cardName(x.o(o.value))), ['Rock']);
});
test('Vigor: damage to your other creatures becomes counters; shuffled back', () => {
  const x = start(['Vigor']), { a, b } = x, v = x.on(a, 'Vigor'), u = x.on(a, 'Bear'), foe = x.on(b, 'Giant'); x.play(b, 'Bolt', { targets: [u] }); assert.equal(x.plus(u), 3); assert.equal(x.o(u).damage || 0, 0);
  x.fight(a, [u], b, [[foe, u]]); assert.equal(x.plus(u), 8); x.play(b, 'Bolt', { targets: [v] }); assert.equal(x.o(v).damage, 3); kill(x, a, v); assert.ok(!cardIn(x, a, 'graveyard', 'Vigor'));
});
test('Chronicle of Victory: bigger, and a card for each spell of the type', () => {
  const x = start(['Chronicle of Victory']), { a } = x; x.play(a, 'Chronicle of Victory', { chooseType: 'Bear' }); const u = x.on(a, 'Bear'); assert.deepEqual(pt(x, u), [4, 4]); assert.ok(has(x, u, 'trample') && has(x, u, 'first strike'));
  const h = hand(x, a), n = x.toHand(x.g, a.id, 'Bear'); x.play(a, 'Bear', { uid: n }); assert.equal(hand(x, a), h + 1);
});
test('Alexios: passed round at each upkeep, never at its owner, never sacrificed', () => {
  const x = start(['Alexios, Deimos of Kosmos', 'Flare of Malice']), { a, b } = x, u = x.on(a, 'Alexios, Deimos of Kosmos'); nextTurn(x); step(x, 'main1');
  x.o(x.on(b, 'Giant')).summoningSick = false; // someone else to attack with, or there'd be no attack at all
  assert.equal(x.o(u).controller, b.id); assert.equal(x.plus(u), 1); assert.ok(has(x, u, 'haste'));
  for (let i = 0; i < 6 && x.g.turn.step !== 'attackers'; i++) act(x, b, { type: 'nextStep', to: 'attackers' });
  stops(x, () => act(x, b, { type: 'attack', uid: u, target: a.id }), /owner/);
  assert.match(cantAttack(x.g, x.o(u)), /owner/); assert.deepEqual(x.g.stateFor(b.id).objects[u].live?.attackOnly || [], []); // nobody left to attack: not offered, and not forced
  act(x, b, { type: 'declareAttackers' });
  const bear = x.on(b, 'Bear'); x.play(a, 'Flare of Malice'); if (x.g.choices.length) x.say(x.g.choices[0].options[0].value); assert.equal(x.o(u).zone, 'battlefield'); assert.ok(bear);
});
test('Flare of Malice: for a black creature; the dearest goes', () => {
  const x = start(['Flare of Malice', 'Zed'], { lands: 0 }), { a, b } = x, z = x.on(a, 'Zed'); x.on(b, 'Bear'); x.on(b, 'Giant');
  x.play(a, 'Flare of Malice', { alt: 'flare', sacrificeMany: [z] }); if (x.g.choices.length) x.say(x.g.choices[0].options[0].value);
  assert.deepEqual([field(x, b, 'Bear').length, field(x, b, 'Giant').length, field(x, a, 'Zed').length], [1, 0, 0]);
});
test('Whir of Invention: an artifact of mana value X or less', () => {
  const x = start(['Whir of Invention', 'Coveted Jewel']), { a } = x; x.play(a, 'Whir of Invention', { x: 2 }); const c = x.g.choices[0]; assert.ok(!c.options.some((o) => /Jewel/.test(o.label))); x.say(c.options.find((o) => /Golem/.test(o.label)).value); assert.equal(field(x, a, 'Golem').length, 1);
});
test('Thassa: blinks at your end step', () => {
  const x = start(['Thassa, Deep-Dwelling']), { a, b } = x, t = x.on(a, 'Thassa, Deep-Dwelling'), h = x.on(a, 'Hero'), g = x.on(b, 'Bear'); assert.ok(!x.ch(t).creature); use(x, a, t, /Tap/, { targets: [g] }); assert.ok(x.o(g).tapped);
  const was = life(x, a); step(x, 'end'); x.say(h); step(x, 'end'); assert.equal(life(x, a), was + 1); assert.equal(field(x, a, 'Hero').length, 1);
});
test('Endurance: a graveyard under its library; evoked by exiling a green card', () => {
  const x = start(['Endurance', 'Elf Mite'], { lands: 0 }), { a, b } = x; const d = [x.dead(b, 'Bear'), x.dead(b, 'Bolt')]; assert.ok(d.length);
  const e = x.toHand(x.g, a.id, 'Endurance'), g = x.toHand(x.g, a.id, 'Elf Mite');
  assert.ok(castableFor(x.g, a.id)[e][0].alts.some((q) => q.alt === 'evoke' && q.ok));
  act(x, a, { type: 'cast', uid: e, alt: 'evoke', exileHand: [g] }); for (let i = 0; i < 3 && x.g.choices.length; i++) x.say(x.g.choices[0].options.some((o) => o.value === b.id) ? b.id : x.g.choices[0].options[0].value);
  assert.equal(x.mine(b, 'graveyard').length, 0); assert.deepEqual(x.mine(b, 'library').slice(-2).map((u) => x.g.cardName(x.o(u))).sort(), ['Bear', 'Bolt']);
  assert.equal(field(x, a, 'Endurance').length, 0); assert.ok(cardIn(x, a, 'graveyard', 'Endurance')); assert.ok(exiled(x, 'Elf Mite'));
});
test('Sword of Fire and Ice: 2 damage and a card', () => {
  const x = start(['Sword of Fire and Ice']), { a, b } = x, s = x.on(a, 'Sword of Fire and Ice'), u = x.on(a, 'Bear'); use(x, a, s, /Equip/i, { targets: [u] }); const [h, was] = [hand(x, a), life(x, b)];
  x.fight(a, [u], b); x.say(b.id); assert.equal(life(x, b), was - 6); assert.equal(hand(x, a), h + 1); assert.throws(() => x.play(b, 'Zap', { targets: [u] }));
});
test('Persist: back with a -1/-1 counter', () => {
  const x = start(['Persist']), { a } = x, [g, h] = [x.dead(a, 'Giant'), x.dead(a, 'Hero')]; assert.throws(() => x.play(a, 'Persist', { targets: [h] })); x.play(a, 'Persist', { targets: [g] }); assert.deepEqual(pt(x, field(x, a, 'Giant')[0]), [4, 4]);
});
test('Mahadi: a Treasure for each death', () => {
  const x = start(['Mahadi, Emporium Master']), { a, b } = x; x.on(a, 'Mahadi, Emporium Master'); kill(x, a, x.on(a, 'Bear')); kill(x, b, x.on(b, 'Bear')); step(x, 'end'); assert.equal(toks(x, 'Treasure').length, 2);
});
test('Wandering Archaic: pay {2} or be copied', () => {
  const x = start(['Wandering Archaic // Explore the Vastlands']), { a, b } = x; x.on(b, 'Wandering Archaic // Explore the Vastlands'); const was = life(x, b);
  x.play(a, 'Mend'); x.say('pay'); assert.equal(life(x, b), was); x.play(a, 'Mend'); x.say('no'); x.say('yes'); for (let i = 0; i < 2 && x.g.choices.length; i++) x.say(x.g.choices[0].options[0].value); assert.equal(life(x, b), was + 3);
});
test('Explore the Vastlands: a land and a spell for each player', () => {
  const x = start(['Wandering Archaic // Explore the Vastlands']), { a, b } = x; stack(x, a, 'Isle', 'Bolt', 'Bear', 'Giant', 'Rock'); stack(x, b, 'Bear', 'Bear', 'Giant', 'Rock', 'Bolt'); const [p, q] = [life(x, a), life(x, b)];
  const c = x.toHand(x.g, a.id, 'Wandering Archaic // Explore the Vastlands'); x.play(a, 'Wandering Archaic // Explore the Vastlands', { uid: c, face: 1 }); const [i, s] = x.mine(a, 'library'); x.say(i, s); assert.equal(x.g.choices[0].pid, b.id); assert.equal(x.g.choices[0].options.length, 1); x.say();
  assert.deepEqual([life(x, a), life(x, b)], [p + 3, q + 3]); assert.ok(cardIn(x, a, 'hand', 'Isle')); assert.deepEqual(names(x, a, 'library').slice(-3).sort(), ['Bear', 'Giant', 'Rock']);
});
test('Scroll Rack: hand cards for the top ones, put back in order', () => {
  const x = start(['Scroll Rack']), { a, b } = x, r = x.on(a, 'Scroll Rack'), [p, q] = [x.toHand(x.g, a.id, 'Bear'), x.toHand(x.g, a.id, 'Bolt')]; stack(x, a, 'Giant', 'Rock'); const n = hand(x, a);
  use(x, a, r, /Exile any/); x.say(p, q); const bolt = x.g.choices[0].options.find((o) => /Bolt/.test(o.label)).value; assert.ok(!JSON.stringify(x.g.stateFor(b.id)).includes('"Exile any number of cards from your hand face down"')); x.say(bolt);
  assert.deepEqual(names(x, a, 'library').slice(0, 2), ['Bolt', 'Bear']); assert.equal(hand(x, a), n); assert.ok(cardIn(x, a, 'hand', 'Giant'));
});
test('Ulamog: exiles two as it is cast and twenty cards as it attacks', () => {
  const x = start(['Ulamog, the Ceaseless Hunger'], { lands: 10 }), { a, b } = x, [p, q] = [x.on(b, 'Bear'), x.on(b, 'Rock')]; x.play(a, 'Ulamog, the Ceaseless Hunger'); x.say(p, q); assert.ok(exiled(x, 'Bear') && exiled(x, 'Rock'));
  const [u] = field(x, a, 'Ulamog, the Ceaseless Hunger'), n = x.mine(b, 'library').length; x.o(u).summoningSick = false; x.attack(a, [u], b); assert.equal(x.mine(b, 'library').length, n - 20);
});
test('Kiki-Jiki: a hasty copy for the turn', () => {
  const x = start(['Kiki-Jiki, Mirror Breaker']), { a } = x, k = x.on(a, 'Kiki-Jiki, Mirror Breaker'), g = x.on(a, 'Giant'); x.o(k).summoningSick = false; stops(x, () => use(x, a, k, /copy/, { targets: [k] }), /./); use(x, a, k, /copy/, { targets: [g] });
  assert.equal(toks(x, 'Giant').length, 1); assert.ok(has(x, toks(x, 'Giant')[0].uid, 'haste')); step(x, 'end'); assert.equal(toks(x, 'Giant').length, 0);
});
test('Mikaeus: undying for non-Humans, and a Human that hurts you dies', () => {
  const x = start(['Mikaeus, the Unhallowed', 'Goon']), { a, b } = x; x.on(b, 'Mikaeus, the Unhallowed'); const [u, h] = [x.on(b, 'Bear'), x.on(b, 'Hero')]; assert.deepEqual(pt(x, u), [3, 3]); assert.deepEqual(pt(x, h), [2, 2]);
  kill(x, b, u); const [n] = field(x, b, 'Bear'); assert.equal(x.plus(n), 1); kill(x, b, n); assert.equal(field(x, b, 'Bear').length, 0);
  const [foe, bear] = [x.on(a, 'Goon'), x.on(a, 'Bear')]; x.fight(a, [foe, bear], b); assert.equal(field(x, a, 'Goon').length, 0); assert.equal(field(x, a, 'Bear').length, 1);
});
test('Awaken the Woods: X lands that are creatures', () => {
  const x = start(['Awaken the Woods']), { a } = x; x.play(a, 'Awaken the Woods', { x: 3 }); const t = toks(x, 'Forest Dryad'); assert.equal(t.length, 3); assert.deepEqual(pt(x, t[0].uid), [1, 1]); assert.deepEqual(manaOf(x, t[0].uid), ['G']); assert.match(x.ch(t[0].uid).type, /Land/);
});
test('Simic Ascendancy: growth, and the win at twenty', () => {
  const x = start(['Simic Ascendancy', 'Bulk']), { a } = x, s = x.on(a, 'Simic Ascendancy'), u = x.on(a, 'Bear'); use(x, a, s, /Put a/, { targets: [u] }); assert.equal(x.o(s).counters.growth, 1); x.play(a, 'Bulk', { targets: [u] }); assert.equal(x.o(s).counters.growth, 3);
  x.o(s).counters.growth = 20; for (let i = 0; i < 40 && !x.g.over && !x.g.winner && x.g.turn.number < 4; i++) nextTurn(x); assert.ok(x.g.playerById(x.b.id).lost || x.g.winner === a.id || x.g.over);
});
test('Ad Nauseam: as many as you dare', () => {
  const x = start(['Ad Nauseam']), { a } = x; stack(x, a, 'Giant', 'Bolt', 'Isle', 'Rock'); const was = life(x, a), n = hand(x, a); const u = x.toHand(x.g, a.id, 'Ad Nauseam'); stack(x, a, 'Giant', 'Bolt', 'Isle', 'Rock');
  x.play(a, 'Ad Nauseam', { uid: u }); assert.equal(life(x, a), was - 5); x.say('more'); x.say('more'); x.say('stop'); assert.equal(life(x, a), was - 6); assert.equal(hand(x, a), n + 3);
});
test('The Water Crystal: four more milled', () => {
  const x = start(['The Water Crystal']), { a, b } = x, w = x.on(a, 'The Water Crystal'), h = hand(x, a), n = x.mine(b, 'library').length; assert.equal(face(x, a, x.toHand(x.g, a.id, 'Pinger')).cost, '{U}'); use(x, a, w, /mills/); assert.equal(x.mine(b, 'library').length, n - (h + 1) - 4);
});
test("Sephara: {W} and four flyers; the others can't be destroyed", () => {
  const x = start(["Sephara, Sky's Blade", 'Siren Stormtamer'], { lands: 1 }), { a } = x, f = Array.from({ length: 4 }, () => x.on(a, 'Siren Stormtamer')); const u = x.toHand(x.g, a.id, "Sephara, Sky's Blade"), alt = face(x, a, u).alts.find((q) => q.tapAlt);
  assert.ok(alt.ok); act(x, a, { type: 'cast', uid: u, alt: alt.alt }); assert.equal(field(x, a, "Sephara, Sky's Blade").length, 1); assert.ok(f.every((q) => x.o(q).tapped)); assert.ok(has(x, f[0], 'indestructible'));
});
test('Dolmen Gate: attackers take no combat damage', () => {
  const x = start(['Dolmen Gate']), { a, b } = x; x.on(a, 'Dolmen Gate'); const u = x.on(a, 'Bear'), g = x.on(b, 'Giant'); x.fight(a, [u], b, [[g, u]]); assert.equal(field(x, a, 'Bear').length, 1); assert.equal(x.o(g).damage, 2);
});
test('Equipment comes off a Vehicle that is no longer a creature', () => {
  const x = start(["Conqueror's Flail", 'Tank']), { a, b } = x, f = x.on(a, "Conqueror's Flail"), t = x.on(a, 'Tank'), g = x.on(a, 'Giant'), bolt = x.toHand(x.g, b.id, 'Bolt');
  use(x, a, t, /crew/i, { crew: [g] }); assert.ok(x.ch(t).creature); use(x, a, f, /Equip/i, { targets: [t] }); assert.equal(x.o(f).attachedTo, t); assert.ok(face(x, b, bolt).late);
  nextTurn(x); assert.equal(x.o(f).attachedTo ?? null, null);
});
