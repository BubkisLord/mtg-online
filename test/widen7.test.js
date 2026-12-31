// The seventh batch of the most-played Commander cards (31 Dec 2026): each card of cards/scripts-widen7.js, with its real text.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { widenTable } from './widen-table.js';
import { twoFaced } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';
import { castableFor, manaAbilitiesOf } from '../server/game/mana.js';
import { landsFromSource } from '../server/game/statics.js';
import { WIDEN7_SCRIPTS } from '../server/cards/scripts-widen7.js';

// [name, cost, type, text, power/toughness, keywords]
const REAL = [
  ["Keeper of the Accord","{3}{W}","Creature — Human Soldier","At the beginning of each opponent's end step, if that player controls more creatures than you, create a 1/1 white Soldier creature token.\nAt the beginning of each opponent's end step, if that player controls more lands than you, you may search your library for a basic Plains card, put it onto the battlefield tapped, then shuffle.","3/4",[]],
  ["The Eternity Elevator","{5}","Legendary Artifact — Spacecraft","{T}: Add {C}{C}{C}.\nStation (Tap another creature you control: Put charge counters equal to its power on this Spacecraft. Station only as a sorcery.)\n20+ | {T}: Add X mana of any one color, where X is the number of charge counters on The Eternity Elevator.","",["Station"]],
  ["Muraganda Raceway","","Land","Start your engines! (If you have no speed, it starts at 1. It increases once on each of your turns when an opponent loses life. Max speed is 4.)\n{T}: Add {C}.\nMax speed — {T}: Add {C}{C}.","",["Max speed","Start your engines!"]],
  ["Giver of Runes","{W}","Creature — Kor Cleric","{T}: Another target creature you control gains protection from colorless or from the color of your choice until end of turn.","1/2",[]],
  ["Kinnan, Bonder Prodigy","{G}{U}","Legendary Creature — Human Druid","Whenever you tap a nonland permanent for mana, add one mana of any type that permanent produced.\n{5}{G}{U}: Look at the top five cards of your library. You may put a non-Human creature card from among them onto the battlefield. Put the rest on the bottom of your library in a random order.","2/2",[]],
  ["Teysa Karlov","{2}{W}{B}","Legendary Creature — Human Advisor","If a creature dying causes a triggered ability of a permanent you control to trigger, that ability triggers an additional time.\nCreature tokens you control have vigilance and lifelink.","2/4",[]],
  ["All Will Be One","{3}{R}{R}","Enchantment","Whenever you put one or more counters on a permanent or player, this enchantment deals that much damage to target opponent, creature an opponent controls, or planeswalker an opponent controls.","",[]],
  ["Ouroboroid","{2}{G}{G}","Creature — Plant Wurm","At the beginning of combat on your turn, put X +1/+1 counters on each creature you control, where X is this creature's power.","1/3",[]],
  ["Exploration Broodship","{G}","Artifact — Spacecraft","Station (Tap another creature you control: Put charge counters equal to its power on this Spacecraft. Station only as a sorcery. It's an artifact creature at 8+.)\n3+ | You may play an additional land on each of your turns.\n8+ | Flying\nOnce during each of your turns, you may cast a permanent spell from your graveyard by sacrificing a land in addition to paying its other costs.","4/4",["Station"]],
  ["Brass's Bounty","{6}{R}","Sorcery","For each land you control, create a Treasure token. (It's an artifact with \"{T}, Sacrifice this token: Add one mana of any color.\")","",["Treasure"]],
  ["Priest of Forgotten Gods","{1}{B}","Creature — Human Cleric","{T}, Sacrifice two other creatures: Any number of target players each lose 2 life and sacrifice a creature of their choice. You add {B}{B} and draw a card. (Activate only as an instant.)","1/2",[]],
  ["Rootborn Defenses","{2}{W}","Instant","Populate. Creatures you control gain indestructible until end of turn. (To populate, create a token that's a copy of a creature token you control.)","",["Populate"]],
  ["Ulamog, the Infinite Gyre","{11}","Legendary Creature — Eldrazi","When you cast this spell, destroy target permanent.\nIndestructible\nAnnihilator 4 (Whenever this creature attacks, defending player sacrifices four permanents of their choice.)\nWhen Ulamog is put into a graveyard from anywhere, its owner shuffles their graveyard into their library.","10/10",["Indestructible","Annihilator"]],
  ["Crime Novelist","{2}{R}","Creature — Goblin Bard","Whenever you sacrifice an artifact, put a +1/+1 counter on this creature and add {R}.","1/3",[]],
  ["Avatar's Wrath","{2}{W}{W}","Sorcery","Choose up to one target creature, then airbend all other creatures. (Exile them. While each one is exiled, its owner may cast it for {2} rather than its mana cost.)\nUntil your next turn, your opponents can't cast spells from anywhere other than their hands.\nExile Avatar's Wrath.","",["Airbend"]],
  ["Agatha's Soul Cauldron","{2}","Legendary Artifact","You may spend mana as though it were mana of any color to activate abilities of creatures you control.\nCreatures you control with +1/+1 counters on them have all activated abilities of all creature cards exiled with Agatha's Soul Cauldron.\n{T}: Exile target card from a graveyard. When a creature card is exiled this way, put a +1/+1 counter on target creature you control.","",[]],
  ["Electrodominance","{X}{R}{R}","Instant","Electrodominance deals X damage to any target. You may cast a spell with mana value X or less from your hand without paying its mana cost.","",[]],
  ["Crawlspace","{3}","Artifact","No more than two creatures can attack you each combat.","",[]],
  ["Carpet of Flowers","{G}","Enchantment","At the beginning of each of your main phases, if you haven't added mana with this ability this turn, you may add X mana of any one color, where X is the number of Islands target opponent controls.","",[]],
  ["Stridehangar Automaton","{3}","Artifact Creature — Construct","Thopters you control get +1/+1.\nIf one or more artifact tokens would be created under your control, those tokens plus an additional 1/1 colorless Thopter artifact creature token with flying are created instead.","1/4",[]],
  ["Courser of Kruphix","{1}{G}{G}","Enchantment Creature — Centaur","Play with the top card of your library revealed.\nYou may play lands from the top of your library.\nLandfall — Whenever a land you control enters, you gain 1 life.","2/4",["Landfall"]],
  ["Wave Goodbye","{2}{U}{U}","Sorcery","Return each creature without a +1/+1 counter on it to its owner's hand.","",[]],
  ["Misdirection","{3}{U}{U}","Instant","You may exile a blue card from your hand rather than pay this spell's mana cost.\nChange the target of target spell with a single target.","",[]],
  ["Altar of the Brood","{1}","Artifact","Whenever another permanent you control enters, each opponent mills a card.","",["Mill"]],
  ["Bonehoard Dracosaur","{3}{R}{R}","Creature — Dinosaur Dragon","Flying, first strike\nAt the beginning of your upkeep, exile the top two cards of your library. You may play them this turn. If you exiled a land card this way, create a 3/1 red Dinosaur creature token. If you exiled a nonland card this way, create a Treasure token.","5/5",["Flying","First strike","Treasure"]],
  ["Thousand-Year Storm","{4}{U}{R}","Enchantment","Whenever you cast an instant or sorcery spell, copy it for each other instant and sorcery spell you've cast before it this turn. You may choose new targets for the copies.","",[]],
  ["Adagia, Windswept Bastion","","Land — Planet","This land enters tapped.\n{T}: Add {W}.\nStation (Tap another creature you control: Put charge counters equal to its power on this Planet. Station only as a sorcery.)\n12+ | {3}{W}, {T}: Create a token that's a copy of target artifact or enchantment you control, except it's legendary. Activate only as a sorcery.","",["Station"]],
  ["Ghostly Pilferer","{1}{U}","Creature — Spirit Rogue","Whenever this creature becomes untapped, you may pay {2}. If you do, draw a card.\nWhenever an opponent casts a spell from anywhere other than their hand, draw a card.\nDiscard a card: This creature can't be blocked this turn.","2/1",[]],
  ["No Mercy","{2}{B}{B}","Enchantment","Whenever a creature deals damage to you, destroy it.","",[]],
  ["Rings of Brighthearth","{3}","Artifact","Whenever you activate an ability, if it isn't a mana ability, you may pay {2}. If you do, copy that ability. You may choose new targets for the copy.","",[]],
  ["Forensic Gadgeteer","{2}{U}","Creature — Vedalken Artificer Detective","Whenever you cast an artifact spell, investigate. (Create a Clue token. It's an artifact with \"{2}, Sacrifice this token: Draw a card.\")\nActivated abilities of artifacts you control cost {1} less to activate. This effect can't reduce the mana in that cost to less than one mana.","2/3",["Investigate"]],
  ["Legolas's Quick Reflexes","{G}","Instant","Split second (As long as this spell is on the stack, players can't cast spells or activate abilities that aren't mana abilities.)\nUntap target creature. Until end of turn, it gains reach, hexproof, and \"Whenever this creature becomes tapped, it deals damage equal to its power to up to one target creature.\"","",["Split second"]],
  ["Lae'zel, Vlaakith's Champion","{2}{W}","Legendary Creature — Gith Warrior","If you would put one or more counters on a creature or planeswalker you control or on yourself, put that many plus one of each of those kinds of counters on that permanent or player instead.\nChoose a Background (You can have a Background as a second commander.)","3/3",["Choose a background"]],
  ["Echoes of Eternity","{3}{C}{C}{C}","Kindred Enchantment — Eldrazi","If a triggered ability of a colorless spell you control or another colorless permanent you control triggers, that ability triggers an additional time.\nWhenever you cast a colorless spell, copy it. You may choose new targets for the copy. (A copy of a permanent spell becomes a token.)","",[]],
  ["Feign Death","{B}","Instant","Until end of turn, target creature gains \"When this creature dies, return it to the battlefield tapped under its owner's control with a +1/+1 counter on it.\"","",[]],
  ["Iroas, God of Victory","{2}{R}{W}","Legendary Enchantment Creature — God","Indestructible\nAs long as your devotion to red and white is less than seven, Iroas isn't a creature.\nCreatures you control have menace.\nPrevent all damage that would be dealt to attacking creatures you control.","7/4",["Indestructible"]],
  ["Cloud, Midgar Mercenary","{W}{W}","Legendary Creature — Human Soldier Mercenary","When Cloud enters, search your library for an Equipment card, reveal it, put it into your hand, then shuffle.\nAs long as Cloud is equipped, if a triggered ability of Cloud or an Equipment attached to it triggers, that ability triggers an additional time.","2/1",[]],
  ["Guide of Souls","{W}","Creature — Human Cleric","Whenever another creature you control enters, you gain 1 life and get {E} (an energy counter).\nWhenever you attack, you may pay {E}{E}{E}. When you do, put two +1/+1 counters and a flying counter on target attacking creature. It becomes an Angel in addition to its other types.","1/2",[]],
  ["Delayed Blast Fireball","{1}{R}{R}","Instant","Delayed Blast Fireball deals 2 damage to each opponent and each creature they control. If this spell was cast from exile, it deals 5 damage to each opponent and each creature they control instead.\nForetell {4}{R}{R} (During your turn, you may pay {2} and exile this card from your hand face down. Cast it on a later turn for its foretell cost.)","",["Foretell"]],
  ["Fake Your Own Death","{1}{B}","Instant","Until end of turn, target creature gets +2/+0 and gains \"When this creature dies, return it to the battlefield tapped under its owner's control and you create a Treasure token.\" (It's an artifact with \"{T}, Sacrifice this token: Add one mana of any color.\")","",["Treasure"]],
  ["Isshin, Two Heavens as One","{R}{W}{B}","Legendary Creature — Human Samurai","If a creature attacking causes a triggered ability of a permanent you control to trigger, that ability triggers an additional time.","3/4",[]],
  ["Gifts Ungiven","{3}{U}","Instant","Search your library for up to four cards with different names and reveal them. Target opponent chooses two of those cards. Put the chosen cards into your graveyard and the rest into your hand. Then shuffle.","",[]],
  ["Rankle, Master of Pranks","{2}{B}{B}","Legendary Creature — Faerie Rogue","Flying, haste\nWhenever Rankle deals combat damage to a player, choose any number —\n• Each player discards a card.\n• Each player loses 1 life and draws a card.\n• Each player sacrifices a creature of their choice.","3/3",["Flying","Haste"]],
  ["Fling","{1}{R}","Instant","As an additional cost to cast this spell, sacrifice a creature.\nFling deals damage equal to the sacrificed creature's power to any target.","",[]],
  ["Dark Deal","{2}{B}","Sorcery","Each player discards all the cards in their hand, then draws that many cards minus one.","",[]],
  ["Deadeye Navigator","{4}{U}{U}","Creature — Spirit","Soulbond (You may pair this creature with another unpaired creature when either enters. They remain paired for as long as you control both of them.)\nAs long as Deadeye Navigator is paired with another creature, each of those creatures has \"{1}{U}: Exile this creature, then return it to the battlefield under your control.\"","5/5",["Soulbond"]],
  ["Flare of Denial","{1}{U}{U}","Instant","You may sacrifice a nontoken blue creature rather than pay this spell's mana cost.\nCounter target spell.","",[]],
  ["Fauna Shaman","{1}{G}","Creature — Elf Shaman","{G}, {T}, Discard a creature card: Search your library for a creature card, reveal it, put it into your hand, then shuffle.","2/2",[]],
  ["Eldrazi Monument","{5}","Artifact","Creatures you control get +1/+1 and have flying and indestructible.\nAt the beginning of your upkeep, sacrifice a creature. If you can't, sacrifice this artifact.","",[]],
  ["Triskaidekaphile","{1}{U}","Creature — Human Wizard","You have no maximum hand size.\nAt the beginning of your upkeep, if you have exactly thirteen cards in your hand, you win the game.\n{3}{U}: Draw a card.","1/3",[]],
  ["Resourceful Defense","{2}{W}","Enchantment","Whenever a permanent you control leaves the battlefield, if it had counters on it, put those counters on target permanent you control.\n{4}{W}: Move any number of counters from target permanent you control onto a second target permanent you control.","",[]],
  ["Long River's Pull","{U}{U}","Instant","Gift a card (You may promise an opponent a gift as you cast this spell. If you do, they draw a card before its other effects.)\nCounter target creature spell. If the gift was promised, instead counter target spell.","",["Gift"]],
  ["Dark Depths","","Legendary Snow Land","Dark Depths enters with ten ice counters on it.\n{3}: Remove an ice counter from Dark Depths.\nWhen Dark Depths has no ice counters on it, sacrifice it. If you do, create Marit Lage, a legendary 20/20 black Avatar creature token with flying and indestructible.","",[]],
  ["Obscuring Haze","{2}{G}","Instant","If you control a commander, you may cast this spell without paying its mana cost.\nPrevent all damage that would be dealt this turn by creatures your opponents control.","",[]],
  ["Disciple of Bolas","{3}{B}","Creature — Human Wizard","When this creature enters, sacrifice another creature. You gain X life and draw X cards, where X is that creature's power.","2/1",[]],
  ["Gaea's Gift","{1}{G}","Instant","Put a +1/+1 counter on target creature you control. It gains reach, trample, hexproof, and indestructible until end of turn. (It can't be the target of spells or abilities your opponents control. Damage and effects that say \"destroy\" don't destroy it.)","",[]],
  ["Elixir of Immortality","{1}","Artifact","{2}, {T}: You gain 5 life. Shuffle this artifact and your graveyard into their owner's library.","",[]],
  ["Odric, Lunarch Marshal","{3}{W}","Legendary Creature — Human Soldier","At the beginning of each combat, creatures you control gain first strike until end of turn if a creature you control has first strike. The same is true for flying, deathtouch, double strike, haste, hexproof, indestructible, lifelink, menace, reach, skulk, trample, and vigilance.","3/3",[]],
  ["Ancient Silver Dragon","{6}{U}{U}","Creature — Elder Dragon","Flying\nWhenever this creature deals combat damage to a player, roll a d20. Draw cards equal to the result. You have no maximum hand size for the rest of the game.","8/8",["Flying"]],
  ["Sneak Attack","{3}{R}","Enchantment","{R}: You may put a creature card from your hand onto the battlefield. That creature gains haste. Sacrifice the creature at the beginning of the next end step.","",[]],
];
// [layout, front, back]
const TWO = [
  ['adventure', ["Ishgard, the Holy See","","Land — Town","This land enters tapped.\n{T}: Add {W}.","",[]],
    ["Faith & Grief","{3}{W}{W}","Sorcery — Adventure","Return up to two target artifact and/or enchantment cards from your graveyard to your hand. (Then exile this card. You may play the land later from exile.)","",[]]],
  ['modal_dfc', ["Waterlogged Teachings","{3}{U/B}","Instant","Search your library for an instant card or a card with flash, reveal it, put it into your hand, then shuffle.","",[]],
    ["Inundated Archive","","Land","This land enters tapped.\n{T}: Add {U} or {B}.","",[]]],
  ['modal_dfc', ["Shatterskull Smashing","{X}{R}{R}","Sorcery","Shatterskull Smashing deals X damage divided as you choose among up to two target creatures and/or planeswalkers. If X is 6 or more, Shatterskull Smashing deals twice X damage divided as you choose among them instead.","",[]],
    ["Shatterskull, the Hammer Pass","","Land","As this land enters, you may pay 3 life. If you don't, it enters tapped.\n{T}: Add {R}.","",[]]],
  ['transform', ["Invasion of Ikoria","{X}{G}{G}","Battle — Siege","(As a Siege enters, choose an opponent to protect it. You and others can attack it. When it's defeated, exile it, then cast it transformed.)\nWhen this Siege enters, search your library and/or graveyard for a non-Human creature card with mana value X or less and put it onto the battlefield. If you search your library this way, shuffle.","",["Reach","Transform"]],
    ["Zilortha, Apex of Ikoria","","Legendary Creature — Dinosaur","Reach\nFor each non-Human creature you control, you may have that creature assign its combat damage as though it weren't blocked.","8/8",["Reach","Transform"]]],
];
const { db, start: begin, use, life, toks, field, kill, names, step, nextTurn, inCommand, pool, stops } = widenTable([...REAL, ...TWO.map(([layout, f, k], i) => twoFaced(layout, f, k, 900 + i))], [
  ['Isle', '', 'Basic Land — Island', '({T}: Add {U}.)'], ['Mount', '', 'Basic Land — Mountain', '({T}: Add {R}.)'], ['Bog', '', 'Basic Land — Swamp', '({T}: Add {B}.)'],
  ['Squad', '{W}', 'Sorcery', 'Create two 1/1 white Soldier creature tokens.'], ['Knight', '{W}', 'Creature — Knight', '', '2/2'], ['Oak', '{4}{G}', 'Creature — Treefolk', '', '1/6'],
  ['Hero', '{1}{W}', 'Legendary Creature — Human', 'When this creature enters, you gain 1 life.', '2/2'], ['Zap', '{R}', 'Instant', 'Zap deals 3 damage to target creature.'], ['Rune', '{W}', 'Enchantment', ''],
  ['Tapper', '{1}{G}', 'Creature — Elf', '{T}: Add {G}.', '1/1'], ['Pinger', '{1}{U}', 'Creature — Wizard', '{3}{U}, {T}: Draw a card.', '1/1'], ['Dark Ones', '{B}{B}', 'Sorcery', 'You gain 1 life.'],
  ['Walker', '{3}{U}', 'Legendary Planeswalker — Jace', '+1: Draw a card.', null, []], ['Mend', '{W}', 'Sorcery', 'You gain 3 life.'],
  ['Signet', '{2}', 'Artifact', '{1}, {T}: Add {R}{W}.'], ['Fecund', '{2}{G}', 'Creature — Elf', 'Whenever another creature dies, you gain 1 life.', '1/1'], ['Raider', '{1}{B}', 'Creature — Orc', 'Whenever this creature attacks, each opponent loses 1 life.', '2/2'],
  ['Buzzer', '{1}', 'Artifact — Equipment', 'Whenever equipped creature attacks, you gain 1 life.\nEquip {1}', null, ['Equip']], ['Humming', '{3}', 'Artifact Creature — Golem', 'When this creature enters, you gain 1 life.', '1/1'],
  ['Birdie', '{2}{W}', 'Creature — Bird', 'Flying, lifelink', '1/1', ['Flying', 'Lifelink']], ['Untie', '{U}', 'Instant', 'Untap target creature.'], ['Blinker', '{1}{U}', 'Creature — Faerie', 'Flash', '1/1', ['Flash']],
  ['Hoard', '{R}', 'Sorcery', 'Create five Treasure tokens.'], ['Crag', '', 'Land — Mountain', '({T}: Add {R}.)'], ['Seed', '{G}', 'Sorcery', 'Put a +1/+1 counter on target creature.'], ['Free Lunch', '{0}', 'Sorcery', 'You gain 4 life.'],
]);
// the plain cards the tests play with are in every deck
const start = (cards, opts) => begin([...cards, 'Rock', 'Giant', 'Knight', 'Study', 'Leech', 'Nope', 'Golem', 'Isle', 'Mount', 'Bog', 'Squad', 'Hero', 'Oak', 'Zap', 'Rune', 'Tapper', 'Pinger', 'Mend', 'Rex', 'Bulk'], opts);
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
  for (const n of Object.keys(WIDEN7_SCRIPTS)) assert.ok(all.some((r) => r.split(' // ').includes(n)), `${n} is tested here`);
});

// ---- mana and lands ----
test('The Eternity Elevator: {C}{C}{C}, and a mana for each counter from twenty on', () => {
  const x = start(['The Eternity Elevator'], { lands: 0 }), { a } = x, e = x.on(a, 'The Eternity Elevator');
  act(x, a, { type: 'tap', uid: e, mana: 'C' }); assert.deepEqual(pool(x, a), { C: 3 });
  act(x, a, { type: 'tap', uid: e }); x.o(e).counters.charge = 20;
  act(x, a, { type: 'tap', uid: e, mana: 'G' }); assert.deepEqual(pool(x, a), { G: 20 });
});
test('Muraganda Raceway: two at max speed', () => {
  const x = start(['Muraganda Raceway'], { lands: 0 }), { a } = x, r = x.on(a, 'Muraganda Raceway');
  act(x, a, { type: 'tap', uid: r }); assert.deepEqual(pool(x, a), { C: 1 }); act(x, a, { type: 'tap', uid: r });
  x.g.playerById(a.id).speed = 4; act(x, a, { type: 'tap', uid: r }); assert.deepEqual(pool(x, a), { C: 2 });
});
test('Kinnan: one more from what isn’t a land; a creature that is no Human from the top five', () => {
  const x = start(['Kinnan, Bonder Prodigy']), { a } = x, k = x.on(a, 'Kinnan, Bonder Prodigy'), r = x.on(a, 'Rock'), i = x.on(a, 'Isle');
  act(x, a, { type: 'tap', uid: r, mana: 'C' }); assert.deepEqual(pool(x, a), { C: 2 }); act(x, a, { type: 'tap', uid: i }); assert.deepEqual(pool(x, a), { C: 2, U: 1 });
  x.g.playerById(a.id).manaPool = { W: 0, U: 0, B: 0, R: 0, G: 0, C: 0 };
  stack(x, a, 'Hero', 'Bolt', 'Giant', 'Rock', 'Rune', 'Bear'); use(x, a, k, /top five/);
  assert.deepEqual(x.g.choices[0].options.map((o) => o.label), ['Giant']); x.say(x.g.choices[0].options[0].value);
  assert.equal(field(x, a, 'Giant').length, 1); assert.equal(x.g.cardName(x.o(x.mine(a, 'library')[0])), 'Bear');
});
test('Kinnan: Treasures and signets make one more too', () => {
  const x = start(['Kinnan, Bonder Prodigy', 'Signet', 'Hoard'], { lands: 1 }), { a } = x; x.on(a, 'Kinnan, Bonder Prodigy'); x.on(a, 'Signet'); x.play(a, 'Hoard'); const n = toks(x, 'Treasure').length;
  x.on(a, 'Isle'); x.play(a, 'Hero'); assert.equal(toks(x, 'Treasure').length, n); // the signet made three
  x.play(a, 'Giant'); assert.equal(toks(x, 'Treasure').length, n - 2); // the signet's spare mana, and two Treasures' four
});
test('Carpet of Flowers: a mana per Island of theirs, once a turn', () => {
  const x = start(['Carpet of Flowers']), { a, b } = x; x.on(a, 'Carpet of Flowers'); x.on(b, 'Isle'); x.on(b, 'Isle');
  nextTurn(x); nextTurn(x); step(x, 'main1'); x.say('G'); assert.deepEqual(pool(x, a), { G: 2 });
  step(x, 'main2'); assert.equal(x.g.choices.length, 0);
});
test('Dark Depths: the last ice counter brings Marit Lage', () => {
  const x = start(['Dark Depths']), { a } = x, d = x.on(a, 'Dark Depths'); assert.equal(x.o(d).counters.ice, 10); assert.equal(toks(x, 'Marit Lage').length, 0);
  x.o(d).counters.ice = 1; use(x, a, d, /ice counter/);
  assert.equal(field(x, a, 'Dark Depths').length, 0); const [m] = toks(x, 'Marit Lage'); assert.deepEqual(pt(x, m.uid), [20, 20]); assert.ok(has(x, m.uid, 'indestructible')); assert.equal(toks(x, 'Marit Lage').length, 1);
});
test('Courser of Kruphix: lands off the top, a life for each', () => {
  const x = start(['Courser of Kruphix']), { a } = x; x.on(a, 'Courser of Kruphix'); const was = life(x, a); stack(x, a, 'Isle', 'Bolt');
  land(x, a, x.mine(a, 'library')[0]); assert.equal(field(x, a, 'Isle').length, 1); assert.equal(life(x, a), was + 1); assert.ok(!face(x, a, x.mine(a, 'library')[0]));
});
test('Exploration Broodship: a second land at three, a card back for a land at eight', () => {
  const x = start(['Exploration Broodship']), { a } = x, s = x.on(a, 'Exploration Broodship'), g = x.on(a, 'Giant');
  const [l1, l2] = [x.toHand(x.g, a.id, 'Isle'), x.toHand(x.g, a.id, 'Bog')]; land(x, a, l1); assert.throws(() => land(x, a, l2));
  use(x, a, s, /Station/, { crew: [g] }); assert.equal(x.o(s).counters.charge, 5); land(x, a, l2); assert.equal(field(x, a, 'Bog').length, 1);
  const y = start(['Exploration Broodship']), t = y.on(y.a, 'Exploration Broodship'), d = y.dead(y.a, 'Bear'), e = y.dead(y.a, 'Bear'), z = y.dead(y.a, 'Bolt');
  assert.ok(!face(y, y.a, d)); y.o(t).counters.charge = 8; assert.ok(y.ch(t).creature && has(y, t, 'flying')); assert.ok(!face(y, y.a, z));
  act(y, y.a, { type: 'cast', uid: d, alt: 'graveyard' }); assert.equal(field(y, y.a, 'Bear').length, 1); assert.equal(field(y, y.a, 'Rainbow').length, 7); assert.ok(!face(y, y.a, e));
});
test("Brass's Bounty: a Treasure for each land", () => {
  const x = start(["Brass's Bounty"]), { a } = x; x.play(a, "Brass's Bounty"); assert.equal(toks(x, 'Treasure').length, 8);
});
test('Adagia: a legendary copy from twelve counters on', () => {
  const x = start(['Adagia, Windswept Bastion']), { a } = x, d = x.on(a, 'Adagia, Windswept Bastion'), r = x.on(a, 'Rock'); x.o(d).tapped = false;
  stops(x, () => use(x, a, d, /copy/, { targets: [r] }), /twelve/); x.o(d).counters.charge = 12;
  use(x, a, d, /copy/, { targets: [r] }); const [t] = field(x, a, 'Rock').filter((u) => x.o(u).token); assert.match(x.ch(t).type, /^Legendary Artifact/);
});

// ---- triggers that happen again ----
test('Teysa Karlov: a death counts twice; tokens watch and link', () => {
  const x = start(['Teysa Karlov', 'Fecund']), { a, b } = x; x.on(a, 'Teysa Karlov'); x.on(a, 'Fecund'); const was = life(x, a);
  x.play(a, 'Zap', { targets: [x.on(b, 'Bear')] }); assert.equal(life(x, a), was + 2);
  x.play(a, 'Squad'); assert.ok(has(x, toks(x, 'Soldier')[0].uid, 'lifelink') && has(x, toks(x, 'Soldier')[0].uid, 'vigilance'));
  x.on(a, 'Hero'); assert.equal(life(x, a), was + 3); // entering isn't dying
});
test('Isshin: whoever attacks, your attack triggers happen again', () => {
  const x = start(['Isshin, Two Heavens as One', 'Raider']), { a, b } = x; x.on(a, 'Isshin, Two Heavens as One'); const r = x.on(a, 'Raider'), was = life(x, b);
  x.attack(a, [r], b); assert.equal(life(x, b), was - 2);
});
test('Cloud: an Equipment found; his Equipment’s triggers happen again', () => {
  const x = start(['Cloud, Midgar Mercenary', 'Blade', 'Buzzer']), { a, b } = x; x.play(a, 'Cloud, Midgar Mercenary'); x.say(x.g.choices[0].options.find((o) => o.label === 'Blade').value); assert.ok(cardIn(x, a, 'hand', 'Blade'));
  const [c] = field(x, a, 'Cloud, Midgar Mercenary'), e = x.on(a, 'Buzzer'), bear = x.on(a, 'Bear'); x.o(c).summoningSick = false;
  use(x, a, e, /Equip/i, { targets: [c] }); const was = life(x, a); x.fight(a, [c], b); assert.equal(life(x, a), was + 2); assert.ok(bear);
});
test('Echoes of Eternity: colorless spells copied, colorless triggers again', () => {
  const x = start(['Echoes of Eternity', 'Humming']), { a } = x; x.on(a, 'Echoes of Eternity'); const was = life(x, a);
  x.play(a, 'Rock'); assert.equal(field(x, a, 'Rock').length, 2); assert.equal(life(x, a), was);
  x.on(a, 'Humming'); assert.equal(life(x, a), was + 2); x.play(a, 'Hero'); assert.equal(field(x, a, 'Hero').length, 1); assert.equal(life(x, a), was + 3);
});
test('Thousand-Year Storm: a copy for each one before it', () => {
  const x = start(['Thousand-Year Storm']), { a, b } = x; x.on(a, 'Thousand-Year Storm'); const was = life(x, a);
  x.play(a, 'Mend'); assert.equal(life(x, a), was + 3); x.play(a, 'Rock'); x.play(a, 'Mend'); assert.equal(life(x, a), was + 9);
  x.play(a, 'Mend'); assert.equal(life(x, a), was + 18); assert.ok(b);
});
test('Rings of Brighthearth: {2} copies an ability, mana aside', () => {
  const x = start(['Rings of Brighthearth']), { a } = x; x.on(a, 'Rings of Brighthearth'); const p = x.on(a, 'Pinger'), h = hand(x, a); x.o(p).summoningSick = false;
  act(x, a, { type: 'tap', uid: x.on(a, 'Rock') }); assert.equal(x.g.choices.length, 0);
  use(x, a, p, /Draw/); x.say('pay'); assert.equal(hand(x, a), h + 2);
});

// ---- counters ----
test('All Will Be One: each batch of counters burns', () => {
  const x = start(['All Will Be One', 'Walker', 'Guide of Souls']), { a, b } = x; x.on(a, 'All Will Be One'); const u = x.on(a, 'Bear'), was = life(x, b);
  x.play(a, 'Bulk', { targets: [u] }); assert.equal(life(x, b), was - 2);
  x.on(a, 'Guide of Souls'); x.on(a, 'Bear'); assert.equal(life(x, b), was - 3); // one {E}
  const foe = x.on(b, 'Giant'); x.play(a, 'Bulk', { targets: [foe] }); x.say(foe); assert.equal(x.o(foe).damage, 2);
});
test("Lae'zel: one more of each on your creatures and yourself", () => {
  const x = start(["Lae'zel, Vlaakith's Champion", 'Guide of Souls']), { a, b } = x; x.on(a, "Lae'zel, Vlaakith's Champion"); const [u, v] = [x.on(a, 'Bear'), x.on(b, 'Bear')];
  x.play(a, 'Bulk', { targets: [u] }); x.play(a, 'Bulk', { targets: [v] }); assert.deepEqual([x.plus(u), x.plus(v)], [3, 2]);
  x.on(a, 'Guide of Souls'); x.on(a, 'Bear'); assert.equal(x.g.playerById(a.id).counters.energy, 2);
});
test('Ouroboroid: its power in counters, all round', () => {
  const x = start(['Ouroboroid']), { a } = x, o = x.on(a, 'Ouroboroid'), u = x.on(a, 'Bear'); step(x, 'beginCombat'); assert.deepEqual([x.plus(o), x.plus(u)], [1, 1]);
  nextTurn(x); nextTurn(x); step(x, 'beginCombat'); assert.deepEqual([x.plus(o), x.plus(u)], [3, 3]);
});
test('Resourceful Defense: counters live on, and move', () => {
  const x = start(['Resourceful Defense']), { a } = x, d = x.on(a, 'Resourceful Defense'), [u, v] = [x.on(a, 'Bear'), x.on(a, 'Giant')];
  x.play(a, 'Bulk', { targets: [u] }); use(x, a, d, /Move any/, { targets: [u, v] }); x.say(x.g.choices[0].options[0].value); assert.deepEqual([x.plus(u), x.plus(v)], [1, 1]);
  kill(x, a, u); if (x.g.choices.length) x.say(v); assert.equal(x.plus(v), 2);
  kill(x, a, x.on(a, 'Rock')); assert.equal(x.g.choices.length, 0);
});
test("Agatha's Soul Cauldron: what it exiles teaches the ones with counters", () => {
  const x = start(["Agatha's Soul Cauldron"], { lands: 0 }), { a, b } = x, c = x.on(a, "Agatha's Soul Cauldron"), u = x.on(a, 'Bear'), plain = x.on(a, 'Giant'); for (let i = 0; i < 4; i++) x.on(a, 'Bog');
  use(x, a, c, /Exile target card/, { targets: [x.dead(b, 'Pinger')] }); x.say(u); assert.equal(x.plus(u), 1);
  x.o(u).summoningSick = false; const h = hand(x, a); use(x, a, u, /Draw/); assert.equal(hand(x, a), h + 1); // {3}{U} from Swamps
  assert.throws(() => use(x, a, plain, /Draw/)); x.o(c).tapped = false; x.o(u).tapped = false;
  use(x, a, c, /Exile target card/, { targets: [x.dead(b, 'Tapper')] }); x.say(u); assert.ok(manaOf(x, u).includes('G')); assert.ok(!manaOf(x, plain).includes('G'));
  x.o(c).tapped = false; use(x, a, c, /Exile target card/, { targets: [x.dead(b, 'Bolt')] }); assert.equal(x.g.choices.length, 0);
});

// ---- combat ----
test('Crawlspace: two attackers at you, no more', () => {
  const x = start(['Crawlspace'], { n: 3 }), { a, b, c } = x, [p, q, r] = ['Bear', 'Bear', 'Bear'].map((n) => x.on(a, n)); x.on(b, 'Crawlspace');
  for (let i = 0; i < 6 && x.g.turn.step !== 'attackers'; i++) act(x, a, { type: 'nextStep', to: 'attackers' });
  for (const u of [p, q, r]) x.o(u).summoningSick = false;
  for (const u of [p, q]) x.g.act(a.id, { type: 'attack', uid: u, target: b.id });
  stops(x, () => x.g.act(a.id, { type: 'attack', uid: r, target: b.id }), /no more creatures/);
  const third = x.g.players.find((p2) => ![a.id, b.id].includes(p2.id)); x.g.act(a.id, { type: 'attack', uid: r, target: third.id }); assert.equal(x.o(r).attacking, third.id); assert.ok(c || third);
});
test('Iroas: menace, no damage to your attackers, a creature only by devotion', () => {
  const x = start(['Iroas, God of Victory']), { a, b } = x, i = x.on(a, 'Iroas, God of Victory'), u = x.on(a, 'Bear'), [p, q] = [x.on(b, 'Giant'), x.on(b, 'Giant')];
  assert.ok(!x.ch(i).creature && has(x, u, 'menace')); x.attack(a, [u], b, [[p, u], [q, u]]); x.hit(); assert.equal(field(x, a, 'Bear').length, 1); assert.equal(x.o(p).damage + x.o(q).damage, 2);
});
test('No Mercy: whatever hurts you is destroyed', () => {
  const x = start(['No Mercy']), { a, b } = x; x.on(b, 'No Mercy'); const u = x.on(a, 'Giant'); x.fight(a, [u], b); assert.equal(field(x, a, 'Giant').length, 0);
});
test('Odric: every listed keyword for all of you', () => {
  const x = start(['Odric, Lunarch Marshal', 'Birdie']), { a } = x, o = x.on(a, 'Odric, Lunarch Marshal'), u = x.on(a, 'Bear'); x.on(a, 'Birdie'); step(x, 'beginCombat');
  assert.ok(has(x, u, 'flying') && has(x, o, 'lifelink') && !has(x, u, 'trample'));
});
test('Rankle: any number of the three', () => {
  const x = start(['Rankle, Master of Pranks']), { a, b } = x, r = x.on(a, 'Rankle, Master of Pranks'); x.on(b, 'Bear'); const [la, lb, hb] = [life(x, a), life(x, b), hand(x, b)];
  x.fight(a, [r], b); const c = x.g.choices[0]; assert.ok(c && c.max === 3); x.say(c.options[1].value, c.options[2].value); for (let i = 0; i < 4 && x.g.choices.length; i++) x.say(x.g.choices[0].options[0].value);
  assert.deepEqual([life(x, a), life(x, b), hand(x, b)], [la - 1, lb - 3 - 1, hb + 1]); assert.equal(field(x, b, 'Bear').length, 0); assert.equal(field(x, a, 'Rankle, Master of Pranks').length, 0);
});
test('Ancient Silver Dragon: a d20 of cards, and room for them', () => {
  const x = start(['Ancient Silver Dragon']), { a, b } = x, d = x.on(a, 'Ancient Silver Dragon'), h = hand(x, a); x.fight(a, [d], b); const n = hand(x, a) - h; assert.ok(n >= 1 && n <= 20);
  for (let i = 0; i < 10; i++) x.toHand(x.g, a.id, 'Isle'); const m = hand(x, a); nextTurn(x); assert.equal(hand(x, a), m);
});
test('Guide of Souls: energy for creatures, an Angel for three', () => {
  const x = start(['Guide of Souls']), { a, b } = x; x.on(a, 'Guide of Souls'); const was = life(x, a), u = x.on(a, 'Bear'); x.on(a, 'Bear'); x.on(a, 'Bear'); assert.equal(life(x, a), was + 3); assert.equal(x.g.playerById(a.id).counters.energy, 3);
  x.attack(a, [u], b); x.say('pay'); if (x.g.choices.length) x.say(u); assert.deepEqual(pt(x, u), [4, 4]); assert.ok(has(x, u, 'flying')); assert.match(x.ch(u).type, /Angel/); assert.equal(x.g.playerById(a.id).counters.energy, 0);
});
test('Ghostly Pilferer: a card for {2}, for their odd casts; unblockable for a card', () => {
  const x = start(['Ghostly Pilferer', 'Augury']), { a, b } = x, g = x.on(a, 'Ghostly Pilferer'); x.o(g).tapped = true; const c = x.toHand(x.g, a.id, 'Bolt');
  use(x, a, g, /Discard a card/, { discard: c }); assert.ok(has(x, g, 'unblockable'));
  nextTurn(x); step(x, 'main1'); const h = hand(x, a); x.play(b, 'Mend'); assert.equal(hand(x, a), h);
  const u = x.dead(b, 'Bear'); x.o(u).playableBy = { pid: b.id, turn: x.g.turn.number, free: true, fromGraveyard: true }; act(x, b, { type: 'cast', uid: u }); assert.equal(hand(x, a), h + 1);
  for (let i = 0; i < 30 && x.g.turn.active !== a.id; i++) { nextTurn(x); break; } x.o(g).tapped = true; nextTurn(x); assert.ok(x.o(g));
});
test('Ghostly Pilferer: untapping offers a card for {2}', () => {
  const x = start(['Ghostly Pilferer', 'Untie']), { a } = x, g = x.on(a, 'Ghostly Pilferer'); x.o(g).tapped = true; const h = hand(x, a); x.play(a, 'Untie', { targets: [g] }); x.say('pay'); assert.equal(hand(x, a), h + 1);
});
test("Legolas's Quick Reflexes: untapped, and it shoots when it taps", () => {
  const x = start(["Legolas's Quick Reflexes"]), { a, b } = x, u = x.on(a, 'Bear'), foe = x.on(b, 'Giant'); x.o(u).tapped = true;
  x.play(a, "Legolas's Quick Reflexes", { targets: [u] }); assert.ok(!x.o(u).tapped && has(x, u, 'reach') && has(x, u, 'hexproof'));
  x.attack(a, [u], b); if (x.g.choices.length) x.say(foe); assert.equal(x.o(foe).damage, 2);
});
test('Obscuring Haze: free with a commander; their creatures do nothing', () => {
  const x = start(['Obscuring Haze']), { a, b } = x, u = x.on(a, 'Giant'); const was = life(x, b), h = x.toHand(x.g, b.id, 'Obscuring Haze');
  x.attack(a, [u], b); act(x, b, { type: 'cast', uid: h }); x.hit(); assert.equal(life(x, b), was);
  const y = start(['Obscuring Haze'], { lands: 0 }), k = y.on(y.a, 'Hero'), z = y.toHand(y.g, y.a.id, 'Obscuring Haze'); assert.ok(!castableFor(y.g, y.a.id)[z]?.some((f) => f.ok)); y.o(k).isCommander = true;
  act(y, y.a, { type: 'cast', uid: z, alt: 'free' }); assert.ok(names(y, y.a, 'graveyard').includes('Obscuring Haze'));
});

// ---- creatures and their tricks ----
test('Keeper of the Accord: catching up at the end of their turn', () => {
  const x = start(['Keeper of the Accord', 'Plains']), { a, b } = x; x.on(b, 'Keeper of the Accord'); x.on(a, 'Bear'); x.on(a, 'Bear'); x.on(a, 'Isle');
  step(x, 'end'); x.say(x.g.choices[0].options[0].value); assert.equal(toks(x, 'Soldier').length, 1); const [p] = field(x, b, 'Plains'); assert.ok(x.o(p).tapped);
  nextTurn(x); step(x, 'end'); assert.equal(toks(x, 'Soldier').length, 1); // your own end step
});
test('Giver of Runes: a color, or colorless', () => {
  const x = start(['Giver of Runes']), { a, b } = x, g = x.on(a, 'Giver of Runes'), u = x.on(a, 'Bear'); x.o(g).summoningSick = false;
  assert.throws(() => use(x, a, g, /protection/, { targets: [g] })); use(x, a, g, /protection/, { targets: [u] }); assert.equal(x.g.choices[0].options.length, 6); x.say('colorless');
  assert.ok(has(x, u, 'protection from colorless')); assert.ok(b);
});
test('Priest of Forgotten Gods: two creatures for two life, a creature, {B}{B} and a card', () => {
  const x = start(['Priest of Forgotten Gods']), { a, b } = x, p = x.on(a, 'Priest of Forgotten Gods'), two = [x.on(a, 'Bear'), x.on(a, 'Bear')]; x.o(p).summoningSick = false; x.on(b, 'Giant'); const [was, h] = [life(x, b), hand(x, a)];
  use(x, a, p, /two other creatures/, { sacrifice: two, targets: [b.id] }); if (x.g.choices.length) x.say(x.g.choices[0].options[0].value);
  assert.equal(life(x, b), was - 2); assert.equal(field(x, b, 'Giant').length, 0); assert.deepEqual(pool(x, a), { B: 2 }); assert.equal(hand(x, a), h + 1); assert.equal(field(x, a, 'Bear').length, 0);
});
test('Ulamog, the Infinite Gyre: a permanent destroyed, a graveyard shuffled away', () => {
  const x = start(['Ulamog, the Infinite Gyre'], { lands: 11 }), { a, b } = x, foe = x.on(b, 'Rock'); x.dead(a, 'Bolt'); x.play(a, 'Ulamog, the Infinite Gyre'); if (x.g.choices.length) x.say(foe);
  assert.equal(field(x, b, 'Rock').length, 0); const [u] = field(x, a, 'Ulamog, the Infinite Gyre'); assert.ok(u); kill(x, a, u); assert.equal(x.mine(a, 'graveyard').length, 0);
});
test('Crime Novelist: artifacts sacrificed are counters and {R}', () => {
  const x = start(['Crime Novelist', 'Hoard']), { a } = x, c = x.on(a, 'Crime Novelist'); x.play(a, 'Hoard'); act(x, a, { type: 'tap', uid: toks(x, 'Treasure')[0].uid, mana: 'G' });
  assert.equal(x.plus(c), 1); assert.deepEqual(pool(x, a), { R: 1, G: 1 });
});
test('Stridehangar Automaton: a Thopter with every artifact token', () => {
  const x = start(['Stridehangar Automaton', 'Hoard']), { a } = x; x.on(a, 'Stridehangar Automaton'); x.play(a, 'Hoard'); assert.equal(toks(x, 'Thopter').length, 1); assert.deepEqual(pt(x, toks(x, 'Thopter')[0].uid), [2, 2]);
  x.play(a, 'Squad'); assert.equal(toks(x, 'Thopter').length, 1);
});
test('Altar of the Brood: a card milled for each permanent', () => {
  const x = start(['Altar of the Brood']), { a, b } = x; x.on(a, 'Altar of the Brood'); const n = x.mine(b, 'graveyard').length; x.on(a, 'Rock'); x.on(b, 'Rock'); assert.equal(x.mine(b, 'graveyard').length, n + 1);
});
test('Bonehoard Dracosaur: a Dinosaur for a land, a Treasure for the rest', () => {
  const x = start(['Bonehoard Dracosaur']), { a } = x; x.on(a, 'Bonehoard Dracosaur'); nextTurn(x); stack(x, a, 'Isle', 'Rock'); nextTurn(x); step(x, 'upkeep'); step(x, 'main1');
  assert.equal(toks(x, 'Dinosaur').length, 1); assert.equal(toks(x, 'Treasure').length, 1); act(x, a, { type: 'cast', uid: exiled(x, 'Rock') }); assert.equal(field(x, a, 'Rock').length, 1);
});
test('Forensic Gadgeteer: Clues, and cheaper ones', () => {
  const x = start(['Forensic Gadgeteer'], { lands: 2 }), { a } = x; x.on(a, 'Forensic Gadgeteer'); x.play(a, 'Rock'); const [c] = toks(x, 'Clue'); assert.ok(c); for (const u of field(x, a, 'Rock')) x.o(u).tapped = true;
  const h = hand(x, a); use(x, a, c.uid, /Draw/); assert.equal(hand(x, a), h + 1);
});
test('Deadeye Navigator: a soulbound pair that blinks', () => {
  const x = start(['Deadeye Navigator']), { a } = x, d = x.on(a, 'Deadeye Navigator'), h = x.on(a, 'Hero'); x.say(h); assert.equal(x.o(d).pairedWith, h); const u = x.on(a, 'Bear'); assert.equal(x.g.choices.length, 0);
  const was = life(x, a); assert.throws(() => use(x, a, u, /Exile this creature/)); use(x, a, h, /Exile this creature/);
  const [n] = field(x, a, 'Hero'); assert.notEqual(n, h); x.say(n); assert.equal(life(x, a), was + 1); assert.equal(x.o(n).pairedWith, d); // it may pair again
});
test('Fauna Shaman: a creature card for a creature card', () => {
  const x = start(['Fauna Shaman']), { a } = x, f = x.on(a, 'Fauna Shaman'), [r, u] = [x.toHand(x.g, a.id, 'Rock'), x.toHand(x.g, a.id, 'Bear')]; x.o(f).summoningSick = false;
  stops(x, () => use(x, a, f, /Discard a creature/, { discard: r }), /creature card/); use(x, a, f, /Discard a creature/, { discard: u }); x.say(x.g.choices[0].options.find((o) => o.label === 'Giant').value); assert.ok(cardIn(x, a, 'hand', 'Giant'));
});
test('Eldrazi Monument: big, flying, hungry', () => {
  const x = start(['Eldrazi Monument']), { a } = x; x.on(a, 'Eldrazi Monument'); const u = x.on(a, 'Bear'); assert.deepEqual(pt(x, u), [3, 3]); assert.ok(has(x, u, 'indestructible') && has(x, u, 'flying'));
  nextTurn(x); nextTurn(x); step(x, 'main1'); if (x.g.choices.length) x.say(u); assert.equal(field(x, a, 'Bear').length, 0); assert.equal(field(x, a, 'Eldrazi Monument').length, 1);
  nextTurn(x); nextTurn(x); step(x, 'main1'); assert.equal(field(x, a, 'Eldrazi Monument').length, 0);
});
test('Triskaidekaphile: exactly thirteen', () => {
  const go = (n) => { const x = start(['Triskaidekaphile']), { a } = x; x.on(a, 'Triskaidekaphile'); nextTurn(x); while (hand(x, a) < n) x.toHand(x.g, a.id, 'Rainbow'); nextTurn(x); if (x.g.phase === 'playing') step(x, 'main1'); return x; };
  assert.equal(go(12).g.phase, 'playing'); assert.notEqual(go(13).g.phase, 'playing');
  const y = start(['Triskaidekaphile']), t = y.on(y.a, 'Triskaidekaphile'), h = hand(y, y.a); use(y, y.a, t, /Draw/); assert.equal(hand(y, y.a), h + 1);
});
test('Disciple of Bolas: life and cards for a creature’s power', () => {
  const x = start(['Disciple of Bolas']), { a } = x; x.on(a, 'Giant'); const [l, h] = [life(x, a), hand(x, a)]; x.on(a, 'Disciple of Bolas'); if (x.g.choices.length) x.say(x.g.choices[0].options[0].value);
  assert.deepEqual([life(x, a), hand(x, a)], [l + 5, h + 5]); assert.equal(field(x, a, 'Disciple of Bolas').length, 1);
});
test('Invasion of Ikoria: a creature that is no Human from library or graveyard; Zilortha', () => {
  const x = start(['Invasion of Ikoria']), { a, b } = x; const d = x.dead(a, 'Giant'); x.play(a, 'Invasion of Ikoria', { x: 5 }); const c = x.g.choices[0]; assert.ok(!c.options.some((o) => /Hero/.test(o.label))); x.say(d); assert.equal(field(x, a, 'Giant').length, 1);
  const y = start(['Invasion of Ikoria']), z = y.on(y.a, 'Invasion of Ikoria'); if (y.g.choices.length) y.say(); y.o(z).face = 1; y.s(); assert.equal(y.ch(z).name, 'Zilortha, Apex of Ikoria'); assert.ok(b);
  const u = y.on(y.a, 'Giant'), wall = y.on(y.b, 'Oak'), was = life(y, y.b); y.fight(y.a, [u], y.b, [[wall, u]]); if (y.g.turn.step === 'damage') y.hit(); assert.equal(life(y, y.b), was - 5);
});
test('Sneak Attack: in with haste, gone at the end', () => {
  const x = start(['Sneak Attack']), { a } = x, s = x.on(a, 'Sneak Attack'), g = x.toHand(x.g, a.id, 'Giant'); use(x, a, s, /creature card/); x.say(g); const [u] = field(x, a, 'Giant'); assert.ok(has(x, u, 'haste')); step(x, 'end'); assert.equal(field(x, a, 'Giant').length, 0);
});
test('Elixir of Immortality: 5 life, and all of it back in the library', () => {
  const x = start(['Elixir of Immortality']), { a } = x, e = x.on(a, 'Elixir of Immortality'); x.dead(a, 'Bear'); const [l, n] = [life(x, a), x.mine(a, 'library').length];
  use(x, a, e, /5 life/); assert.equal(life(x, a), l + 5); assert.equal(x.mine(a, 'graveyard').length, 0); assert.equal(x.mine(a, 'library').length, n + 2); assert.equal(field(x, a, 'Elixir of Immortality').length, 0);
});

// ---- instants and sorceries ----
test('Faith & Grief: two artifacts or enchantments back', () => {
  const x = start(['Ishgard, the Holy See']), { a } = x, [r, u] = [x.dead(a, 'Rock'), x.dead(a, 'Rune')], c = x.toHand(x.g, a.id, 'Ishgard, the Holy See // Faith & Grief');
  act(x, a, { type: 'cast', uid: c, face: 1, targets: [r, u] }); assert.ok(cardIn(x, a, 'hand', 'Rock') && cardIn(x, a, 'hand', 'Rune'));
});
test('Rootborn Defenses: a token copied, all indestructible', () => {
  const x = start(['Rootborn Defenses']), { a } = x; x.play(a, 'Squad'); x.play(a, 'Rootborn Defenses'); x.say(x.g.choices[0].options[0].value); assert.equal(toks(x, 'Soldier').length, 3); assert.ok(toks(x, 'Soldier').every((o) => has(x, o.uid, 'indestructible')));
});
test('Avatar’s Wrath: all but one airbent; opponents cast from hand only', () => {
  const x = start(["Avatar's Wrath"]), { a, b } = x, keep = x.on(a, 'Bear'); x.on(b, 'Giant'); x.on(b, 'Bear'); x.play(a, "Avatar's Wrath", { targets: [keep] });
  assert.deepEqual([field(x, a, 'Bear').length, field(x, b, 'Giant').length, field(x, b, 'Bear').length], [1, 0, 0]); assert.ok(exiled(x, "Avatar's Wrath"));
  const g = exiled(x, 'Giant'); nextTurn(x); step(x, 'main1'); assert.throws(() => act(x, b, { type: 'cast', uid: g })); x.play(b, 'Rock'); assert.equal(field(x, b, 'Rock').length, 1);
  nextTurn(x); nextTurn(x); step(x, 'main1'); act(x, b, { type: 'cast', uid: g }); assert.equal(field(x, b, 'Giant').length, 1);
});
test('Electrodominance: X damage and a free spell of X or less', () => {
  const x = start(['Electrodominance'], { lands: 5 }), { a, b } = x, was = life(x, b), r = x.toHand(x.g, a.id, 'Hero'); x.play(a, 'Electrodominance', { x: 3, targets: [b.id] }); assert.equal(life(x, b), was - 3);
  assert.ok(!x.g.choices[0].options.some((o) => /Giant/.test(o.label))); x.say(r); assert.equal(field(x, a, 'Hero').length, 1);
});
test('Wave Goodbye: only those with +1/+1 counters stay', () => {
  const x = start(['Wave Goodbye']), { a, b } = x, u = x.on(a, 'Bear'); x.on(b, 'Giant'); x.play(a, 'Bulk', { targets: [u] }); x.play(a, 'Wave Goodbye'); assert.equal(field(x, a, 'Bear').length, 1); assert.equal(field(x, b, 'Giant').length, 0);
});
test('Misdirection: a blue card for it, a new target', () => {
  const x = start(['Misdirection'], { lands: 1 }), { a, b } = x, was = [life(x, a), life(x, b)], m = x.toHand(x.g, b.id, 'Misdirection'), blue = x.toHand(x.g, b.id, 'Nope');
  const s = put(x, a, 'Bolt', { targets: [b.id] }), alt = castableFor(x.g, b.id)[m][0].alts[0]; assert.ok(blue); act(x, b, { type: 'cast', uid: m, alt: alt.alt, targets: [s] });
  if (x.g.choices.length) x.say(a.id); assert.deepEqual([life(x, a), life(x, b)], [was[0] - 3, was[1]]); assert.equal(x.g.zones.exile.length, 1);
});
test('Waterlogged Teachings: an instant or something with flash', () => {
  const x = start(['Waterlogged Teachings', 'Blinker']), { a } = x; x.play(a, 'Waterlogged Teachings // Inundated Archive'); const l = x.g.choices[0].options.map((o) => o.label); assert.ok(l.includes('Bolt') && l.includes('Blinker') && !l.includes('Bear') && !l.includes('Study'));
  x.say(x.g.choices[0].options.find((o) => o.label === 'Blinker').value); assert.ok(cardIn(x, a, 'hand', 'Blinker'));
});
test('Feign Death and Fake Your Own Death: back tapped', () => {
  const x = start(['Feign Death', 'Fake Your Own Death']), { a } = x, u = x.on(a, 'Bear'), v = x.on(a, 'Giant');
  x.play(a, 'Feign Death', { targets: [u] }); x.play(a, 'Zap', { targets: [u] }); const [n] = field(x, a, 'Bear'); assert.ok(x.o(n).tapped); assert.equal(x.plus(n), 1);
  x.play(a, 'Fake Your Own Death', { targets: [v] }); assert.deepEqual(pt(x, v), [7, 5]); kill(x, a, v); assert.ok(x.o(field(x, a, 'Giant')[0]).tapped); assert.equal(toks(x, 'Treasure').length, 1);
});
test('Shatterskull Smashing: X split, twice X from six on', () => {
  const x = start(['Shatterskull Smashing'], { lands: 9 }), { a, b } = x, [p, q] = [x.on(b, 'Oak'), x.on(b, 'Oak')]; const n = 'Shatterskull Smashing // Shatterskull, the Hammer Pass';
  x.play(a, n, { x: 6, targets: [p, q] }); for (let i = 0; i < 3 && x.g.choices.length; i++) { const c = x.g.choices[0]; x.say(c.options.find((o) => /6/.test(o.label))?.value ?? c.options[0].value); }
  assert.equal(field(x, b, 'Oak').length, 0);
});
test('Delayed Blast Fireball: 2 to their side, 5 when foretold', () => {
  const x = start(['Delayed Blast Fireball']), { a, b } = x, foe = x.on(b, 'Oak'), mine = x.on(a, 'Oak'), was = life(x, b); x.play(a, 'Delayed Blast Fireball'); assert.equal(life(x, b), was - 2); assert.deepEqual([x.o(foe).damage, x.o(mine).damage || 0], [2, 0]);
  const c = x.toHand(x.g, a.id, 'Delayed Blast Fireball'); use(x, a, c, /foretell/i); const e = x.g.zones.exile.at(-1); nextTurn(x); nextTurn(x); step(x, 'main1'); act(x, a, { type: 'cast', uid: e, alt: 'foretell' }); assert.equal(life(x, b), was - 7);
});
test('Gifts Ungiven: they pick two for the graveyard', () => {
  const x = start(['Gifts Ungiven']), { a, b } = x; x.play(a, 'Gifts Ungiven', { targets: [b.id] }); const pick = ['Bear', 'Rock', 'Giant', 'Rune'].map((n) => x.g.choices[0].options.find((o) => o.label === n).value);
  x.say(...pick); assert.equal(x.g.choices[0].pid, b.id); x.say(pick[0], pick[1]); assert.ok(cardIn(x, a, 'graveyard', 'Bear') && cardIn(x, a, 'graveyard', 'Rock') && cardIn(x, a, 'hand', 'Giant') && cardIn(x, a, 'hand', 'Rune'));
});
test('Fling: its power at any target', () => {
  const x = start(['Fling']), { a, b } = x, u = x.on(a, 'Giant'), was = life(x, b); x.play(a, 'Fling', { sacrifice: u, targets: [b.id] }); assert.equal(life(x, b), was - 5); assert.equal(field(x, a, 'Giant').length, 0);
});
test('Dark Deal: new hands, one smaller', () => {
  const x = start(['Dark Deal']), { a, b } = x, [p, q] = [hand(x, a), hand(x, b)]; x.play(a, 'Dark Deal'); assert.deepEqual([hand(x, a), hand(x, b)], [p - 1, q - 1]);
});
test('Flare of Denial: a blue creature of yours instead of the mana', () => {
  const x = start(['Flare of Denial', 'Mage'], { lands: 1 }), { a, b } = x, f = x.toHand(x.g, b.id, 'Flare of Denial'); x.on(b, 'Mage'); const was = life(x, a);
  const s = put(x, a, 'Mend'); act(x, b, { type: 'cast', uid: f, alt: 'flare', targets: [s] }); assert.equal(life(x, a), was); assert.equal(field(x, b, 'Mage').length, 0);
});
test("Long River's Pull: any spell for a card", () => {
  const x = start(["Long River's Pull"]), { a, b } = x, c = x.toHand(x.g, b.id, "Long River's Pull"), h = hand(x, a), was = life(x, a);
  const s = put(x, a, 'Mend'); assert.throws(() => x.g.act(b.id, { type: 'cast', uid: c, targets: [s] })); act(x, b, { type: 'cast', uid: c, kicked: true, targets: [s] }); assert.equal(life(x, a), was); assert.equal(hand(x, a), h + 1);
  const d = x.toHand(x.g, b.id, "Long River's Pull"), k = put(x, a, 'Bear'); act(x, b, { type: 'cast', uid: d, targets: [k] }); assert.equal(field(x, a, 'Bear').length, 0);
});
test("Gaea's Gift: bigger and hard to stop", () => {
  const x = start(["Gaea's Gift"]), { a } = x, u = x.on(a, 'Bear'); x.play(a, "Gaea's Gift", { targets: [u] }); assert.equal(x.plus(u), 1); for (const k of ['reach', 'trample', 'hexproof', 'indestructible']) assert.ok(has(x, u, k), k);
});
