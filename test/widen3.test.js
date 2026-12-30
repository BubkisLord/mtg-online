// The third batch of the most-played Commander cards (cards/scripts-widen3.js, game/effects-widen3.js), with their real text.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { widenTable } from './widen-table.js';
import { scriptStatus } from '../server/cards/status.js';
import { castableFor, manaAbilitiesOf } from '../server/game/mana.js';
import { attackTax, cantBlock } from '../server/game/combat.js';
import { WIDEN3_SCRIPTS } from '../server/cards/scripts-widen3.js';

const REAL = [
  ["Sink into Stupor // Soporific Springs","{1}{U}{U}","Instant // Land","","",[]],
  ["Sink into Stupor","{1}{U}{U}","Instant","Return target spell or nonland permanent an opponent controls to its owner's hand.","",[]],
  ["Soporific Springs","","Land","As this land enters, you may pay 3 life. If you don't, it enters tapped.\n{T}: Add {U}.","",[]],
  ["Malakir Rebirth","{B}","Instant","Choose target creature. You lose 2 life. Until end of turn, that creature gains \"When this creature dies, return it to the battlefield tapped under its owner's control.\"","",[]],
  ["Malakir Mire","","Land","This land enters tapped.\n{T}: Add {B}.","",[]],
  ["Disciple of Freyalise","{3}{G}{G}{G}","Creature — Elf Druid","When this creature enters, you may sacrifice another creature. If you do, you gain X life and draw X cards, where X is that creature's power.","3/3",[]],
  ["Garden of Freyalise","","Land","As this land enters, you may pay 3 life. If you don't, it enters tapped.\n{T}: Add {G}.","",[]],
  ["Valakut Awakening","{2}{R}","Instant","Put any number of cards from your hand on the bottom of your library, then draw that many cards plus one.","",[]],
  ["Valakut Stoneforge","","Land","This land enters tapped.\n{T}: Add {R}.","",[]],
  ["Sea Gate Restoration","{4}{U}{U}{U}","Sorcery","Draw cards equal to the number of cards in your hand plus one. You have no maximum hand size for the rest of the game.","",[]],
  ["Sea Gate, Reborn","","Land","As this land enters, you may pay 3 life. If you don't, it enters tapped.\n{T}: Add {U}.","",[]],
  ["Emeria's Call","{4}{W}{W}{W}","Sorcery","Create two 4/4 white Angel Warrior creature tokens with flying. Non-Angel creatures you control gain indestructible until your next turn.","",[]],
  ["Emeria, Shattered Skyclave","","Land","As this land enters, you may pay 3 life. If you don't, it enters tapped.\n{T}: Add {W}.","",[]],
  ["Birgi, God of Storytelling","{2}{R}","Legendary Creature — God","Whenever you cast a spell, add {R}. Until end of turn, you don't lose this mana as steps and phases end.\nCreatures you control can boast twice during each of your turns rather than once.","3/3",[]],
  ["Harnfel, Horn of Bounty","{4}{R}","Legendary Artifact","Discard a card: Exile the top two cards of your library. You may play those cards this turn.","",[]],
  ["Demand Answers","{1}{R}","Instant","As an additional cost to cast this spell, sacrifice an artifact or discard a card.\nDraw two cards.","",[]],
  ["Veil of Summer","{G}","Instant","Draw a card if an opponent has cast a blue or black spell this turn. Spells you control can't be countered this turn. You and permanents you control gain hexproof from blue and from black until end of turn. (You and they can't be the targets of blue or black spells or abilities your opponents control.)","",[]],
  ["Narset's Reversal","{U}{U}","Instant","Copy target instant or sorcery spell, then return it to its owner's hand. You may choose new targets for the copy.","",[]],
  ["Eldritch Evolution","{1}{G}{G}","Sorcery","As an additional cost to cast this spell, sacrifice a creature.\nSearch your library for a creature card with mana value X or less, where X is 2 plus the sacrificed creature's mana value. Put that card onto the battlefield, then shuffle. Exile Eldritch Evolution.","",[]],
  ["Nature's Rhythm","{X}{G}{G}","Sorcery","Search your library for a creature card with mana value X or less, put it onto the battlefield, then shuffle.\nHarmonize {X}{G}{G}{G}{G} (You may cast this card from your graveyard for its harmonize cost. You may tap a creature you control to reduce that cost by an amount of generic mana equal to its power. Then exile this spell.)","",["Harmonize"]],
  ["High Tide","{U}","Instant","Until end of turn, whenever a player taps an Island for mana, that player adds an additional {U}.","",[]],
  ["Splendid Reclamation","{3}{G}","Sorcery","Return all land cards from your graveyard to the battlefield tapped.","",[]],
  ["Essence Flux","{U}","Instant","Exile target creature you control, then return that card to the battlefield under its owner's control. If it's a Spirit, put a +1/+1 counter on it.","",[]],
  ["Tragic Slip","{B}","Instant","Target creature gets -1/-1 until end of turn.\nMorbid — That creature gets -13/-13 until end of turn instead if a creature died this turn.","",["Morbid"]],
  ["Approach of the Second Sun","{6}{W}","Sorcery","If this spell was cast from your hand and you've cast another spell named Approach of the Second Sun this game, you win the game. Otherwise, put Approach of the Second Sun into its owner's library seventh from the top and you gain 7 life.","",[]],
  ["Twinflame Tyrant","{3}{R}{R}","Creature — Dragon","Flying\nIf a source you control would deal damage to an opponent or a permanent an opponent controls, it deals double that damage instead.","3/5",["Flying","Double"]],
  ["Fiery Emancipation","{3}{R}{R}{R}","Enchantment","If a source you control would deal damage to a permanent or player, it deals triple that damage to that permanent or player instead.","",["Triple"]],
  ["City on Fire","{5}{R}{R}{R}","Enchantment","Convoke (Your creatures can help cast this spell. Each creature you tap while casting this spell pays for {1} or one mana of that creature's color.)\nIf a source you control would deal damage to a permanent or player, it deals triple that damage instead.","",["Triple","Convoke"]],
  ["Bloodletter of Aclazotz","{1}{B}{B}{B}","Creature — Vampire Demon","Flying\nIf an opponent would lose life during your turn, they lose twice that much life instead. (Damage causes loss of life.)","2/4",["Flying"]],
  ["Bloodthirsty Conqueror","{3}{B}{B}","Creature — Vampire Knight","Flying, deathtouch\nWhenever an opponent loses life, you gain that much life. (Damage causes loss of life.)","5/5",["Deathtouch","Flying"]],
  ["Bloodchief Ascension","{B}","Enchantment","At the beginning of each end step, if an opponent lost 2 or more life this turn, you may put a quest counter on this enchantment. (Damage causes loss of life.)\nWhenever a card is put into an opponent's graveyard from anywhere, if this enchantment has three or more quest counters on it, you may have that player lose 2 life. If you do, you gain 2 life.","",[]],
  ["Alhammarret's Archive","{5}","Legendary Artifact","If you would gain life, you gain twice that much life instead.\nIf you would draw a card except the first one you draw in each of your draw steps, draw two cards instead.","",[]],
  ["Descent into Avernus","{2}{R}","Enchantment","At the beginning of your upkeep, put two descent counters on this enchantment. Then each player creates X Treasure tokens and this enchantment deals X damage to each player, where X is the number of descent counters on this enchantment.","",["Treasure"]],
  ["Valley Floodcaller","{2}{U}","Creature — Otter Wizard","Flash\nYou may cast noncreature spells as though they had flash.\nWhenever you cast a noncreature spell, Birds, Frogs, Otters, and Rats you control get +1/+1 until end of turn. Untap them.","2/2",["Flash"]],
  ["Leyline of Anticipation","{2}{U}{U}","Enchantment","If this card is in your opening hand, you may begin the game with it on the battlefield.\nYou may cast spells as though they had flash.","",[]],
  ["High Fae Trickster","{3}{U}","Creature — Faerie Wizard","Flash (You may cast this spell any time you could cast an instant.)\nFlying\nYou may cast spells as though they had flash.","4/2",["Flying","Flash"]],
  ["Drannith Magistrate","{1}{W}","Creature — Human Wizard","Your opponents can't cast spells from anywhere other than their hands.","1/3",[]],
  ["Ranger-Captain of Eos","{1}{W}{W}","Creature — Human Soldier Ranger","When this creature enters, you may search your library for a creature card with mana value 1 or less, reveal it, put it into your hand, then shuffle.\nSacrifice this creature: Your opponents can't cast noncreature spells this turn.","3/3",[]],
  ["Boromir, Warden of the Tower","{2}{W}","Legendary Creature — Human Soldier","Vigilance\nWhenever an opponent casts a spell, if no mana was spent to cast it, counter that spell.\nSacrifice Boromir: Creatures you control gain indestructible until end of turn. The Ring tempts you.","3/3",["Vigilance"]],
  ["Veyran, Voice of Duality","{1}{U}{R}","Legendary Creature — Efreet Wizard","Magecraft — Whenever you cast or copy an instant or sorcery spell, Veyran gets +1/+1 until end of turn.\nIf you casting or copying an instant or sorcery spell causes a triggered ability of a permanent you control to trigger, that ability triggers an additional time.","2/2",["Magecraft"]],
  ["Delney, Streetwise Lookout","{2}{W}","Legendary Creature — Human Scout","Creatures you control with power 2 or less can't be blocked by creatures with power 3 or greater.\nIf a triggered ability of a creature you control with power 2 or less triggers, that ability triggers an additional time.","2/2",[]],
  ["Sheoldred, Whispering One","{5}{B}{B}","Legendary Creature — Phyrexian Praetor","Swampwalk (This creature can't be blocked as long as defending player controls a Swamp.)\nAt the beginning of your upkeep, return target creature card from your graveyard to the battlefield.\nAt the beginning of each opponent's upkeep, that player sacrifices a creature of their choice.","6/6",["Landwalk","Swampwalk"]],
  ["Mockingbird","{X}{U}","Creature — Bird Bard","Flying\nYou may have this creature enter as a copy of any creature on the battlefield with mana value less than or equal to the amount of mana spent to cast this creature, except it's a Bird in addition to its other types and it has flying.","1/1",["Flying"]],
  ["Elvish Spirit Guide","{2}{G}","Creature — Elf Spirit","Exile this card from your hand: Add {G}.","2/2",[]],
  ["Ayara, First of Locthwain","{B}{B}{B}","Legendary Creature — Elf Noble","Whenever Ayara or another black creature you control enters, each opponent loses 1 life and you gain 1 life.\n{T}, Sacrifice another black creature: Draw a card.","2/3",[]],
  ["Yawgmoth, Thran Physician","{2}{B}{B}","Legendary Creature — Human Cleric","Protection from Humans\nPay 1 life, Sacrifice another creature: Put a -1/-1 counter on up to one target creature and draw a card.\n{B}{B}, Discard a card: Proliferate. (Choose any number of permanents and/or players, then give each another counter of each kind already there.)","2/4",["Protection","Proliferate"]],
  ["Brash Taunter","{4}{R}","Creature — Goblin","Indestructible\nWhenever this creature is dealt damage, it deals that much damage to target opponent.\n{2}{R}, {T}: This creature fights another target creature.","1/1",["Indestructible","Fight"]],
  ["Ledger Shredder","{1}{U}","Creature — Bird Advisor","Flying\nWhenever a player casts their second spell each turn, this creature connives. (Draw a card, then discard a card. If you discarded a nonland card, put a +1/+1 counter on this creature.)","1/3",["Flying","Connive"]],
  ["Loot, Exuberant Explorer","{2}{G}","Legendary Creature — Beast Noble","You may play an additional land on each of your turns.\n{4}{G}{G}, {T}: Look at the top six cards of your library. You may reveal a creature card with mana value less than or equal to the number of lands you control from among them and put it onto the battlefield. Put the rest on the bottom in a random order.","1/4",[]],
  ["Cankerbloom","{1}{G}","Creature — Phyrexian Fungus","{1}, Sacrifice this creature: Choose one —\n• Destroy target artifact.\n• Destroy target enchantment.\n• Proliferate. (Choose any number of permanents and/or players, then give each another counter of each kind already there.)","3/2",["Proliferate"]],
  ["Kodama of the West Tree","{2}{G}","Legendary Creature — Spirit","Reach\nModified creatures you control have trample. (Equipment, Auras you control, and counters are modifications.)\nWhenever a modified creature you control deals combat damage to a player, search your library for a basic land card, put it onto the battlefield tapped, then shuffle.","3/3",["Reach"]],
  ["Archon of Cruelty","{6}{B}{B}","Creature — Archon","Flying\nWhenever this creature enters or attacks, target opponent sacrifices a creature or planeswalker of their choice, discards a card, and loses 3 life. You draw a card and gain 3 life.","6/6",["Flying"]],
  ["The Gitrog Monster","{3}{B}{G}","Legendary Creature — Frog Horror","Deathtouch\nAt the beginning of your upkeep, sacrifice The Gitrog Monster unless you sacrifice a land.\nYou may play an additional land on each of your turns.\nWhenever one or more land cards are put into your graveyard from anywhere, draw a card.","6/6",["Deathtouch"]],
  ["Moraug, Fury of Akoum","{4}{R}{R}","Legendary Creature — Minotaur Warrior","Each creature you control gets +1/+0 for each time it has attacked this turn.\nLandfall — Whenever a land you control enters, if it's your main phase, there's an additional combat phase after this phase. At the beginning of that combat, untap all creatures you control.","6/6",["Landfall"]],
  ["Felothar the Steadfast","{1}{W}{B}{G}","Legendary Creature — Human Warrior","Each creature you control assigns combat damage equal to its toughness rather than its power.\nCreatures you control can attack as though they didn't have defender.\n{3}, {T}, Sacrifice another creature: Draw cards equal to the sacrificed creature's toughness, then discard cards equal to its power.","0/5",[]],
  ["Lion's Eye Diamond","{0}","Artifact","Discard your hand, Sacrifice this artifact: Add three mana of any one color. Activate only as an instant.","",[]],
  ["Hammer of Nazahn","{4}","Legendary Artifact — Equipment","Whenever Hammer of Nazahn or another Equipment you control enters, you may attach that Equipment to target creature you control.\nEquipped creature gets +2/+0 and has indestructible.\nEquip {4}","",["Equip"]],
  ["Urza, Lord High Artificer","{2}{U}{U}","Legendary Creature — Human Artificer","When Urza enters, create a 0/0 colorless Construct artifact creature token with \"This token gets +1/+1 for each artifact you control.\"\nTap an untapped artifact you control: Add {U}.\n{5}: Shuffle your library, then exile the top card. Until end of turn, you may play that card without paying its mana cost.","1/4",[]],
  ["The Fire Crystal","{2}{R}{R}","Legendary Artifact","Red spells you cast cost {1} less to cast.\nCreatures you control have haste.\n{4}{R}{R}, {T}: Create a token that's a copy of target creature you control. Sacrifice it at the beginning of the next end step.","",[]],
  ["Monument to Endurance","{3}","Artifact","Whenever you discard a card, choose one that hasn't been chosen this turn —\n• Draw a card.\n• Create a Treasure token.\n• Each opponent loses 3 life.","",["Treasure"]],
  ["Heraldic Banner","{3}","Artifact","As this artifact enters, choose a color.\nCreatures you control of the chosen color get +1/+0.\n{T}: Add one mana of the chosen color.","",[]],
  ["Genji Glove","{5}","Artifact — Equipment","Equipped creature has double strike.\nWhenever equipped creature attacks, if it's the first combat phase of the turn, untap it. After this phase, there is an additional combat phase.\nEquip {3}","",["Equip"]],
  ["Sphere of Safety","{4}{W}","Enchantment","Creatures can't attack you or planeswalkers you control unless their controller pays {X} for each of those creatures, where X is the number of enchantments you control.","",[]],
  ["Spelunking","{2}{G}","Enchantment","When this enchantment enters, draw a card, then you may put a land card from your hand onto the battlefield. If you put a Cave onto the battlefield this way, you gain 4 life.\nLands you control enter untapped.","",[]],
  ["Burgeoning","{G}","Enchantment","Whenever an opponent plays a land, you may put a land card from your hand onto the battlefield.","",[]],
  ["Reconnaissance","{W}","Enchantment","{0}: Remove target attacking creature you control from combat and untap it. (If you activate during end of combat, the creature will untap after it deals combat damage.)","",[]],
  ["Riveteers Overlook","","Land","When this land enters, sacrifice it. When you do, search your library for a basic Swamp, Mountain, or Forest card, put it onto the battlefield tapped, then shuffle and you gain 1 life.","",[]],
  ["Obscura Storefront","","Land","When this land enters, sacrifice it. When you do, search your library for a basic Plains, Island, or Swamp card, put it onto the battlefield tapped, then shuffle and you gain 1 life.","",[]],
  ["Brokers Hideout","","Land","When this land enters, sacrifice it. When you do, search your library for a basic Forest, Plains, or Island card, put it onto the battlefield tapped, then shuffle and you gain 1 life.","",[]],
  ["Cabaretti Courtyard","","Land","When this land enters, sacrifice it. When you do, search your library for a basic Mountain, Forest, or Plains card, put it onto the battlefield tapped, then shuffle and you gain 1 life.","",[]],
  ["Maestros Theater","","Land","When this land enters, sacrifice it. When you do, search your library for a basic Island, Swamp, or Mountain card, put it onto the battlefield tapped, then shuffle and you gain 1 life.","",[]],
  ["Castle Garenbrig","","Land","This land enters tapped unless you control a Forest.\n{T}: Add {G}.\n{2}{G}{G}, {T}: Add six {G}. Spend this mana only to cast creature spells or activate abilities of creatures.","",[]],
  ["Forbidden Orchard","","Land","{T}: Add one mana of any color.\nWhenever you tap this land for mana, target opponent creates a 1/1 colorless Spirit creature token.","",[]],
  ["The World Tree","","Land","This land enters tapped.\n{T}: Add {G}.\nAs long as you control six or more lands, lands you control have \"{T}: Add one mana of any color.\"\n{W}{W}{U}{U}{B}{B}{R}{R}{G}{G}, {T}, Sacrifice this land: Search your library for any number of God cards, put them onto the battlefield, then shuffle.","",[]],
  ["Fountainport","","Land","{T}: Add {C}.\n{2}, {T}, Sacrifice a token: Draw a card.\n{3}, {T}, Pay 1 life: Create a 1/1 blue Fish creature token.\n{4}, {T}: Create a Treasure token.","",["Treasure"]],
  ["Vesuva","","Land","You may have this land enter tapped as a copy of any land on the battlefield.","",[]],
  ["Evendo, Waking Haven","","Land — Planet","This land enters tapped.\n{T}: Add {G}.\nStation (Tap another creature you control: Put charge counters equal to its power on this Planet. Station only as a sorcery.)\n12+ | {G}, {T}: Add {G} for each creature you control.","",["Station"]],
  ["Kavaron, Memorial World","","Land — Planet","This land enters tapped.\n{T}: Add {R}.\nStation (Tap another creature you control: Put charge counters equal to its power on this Planet. Station only as a sorcery.)\n12+ | {1}{R}, {T}, Sacrifice a land: Create a 2/2 colorless Robot artifact creature token, then creatures you control get +1/+0 and gain haste until end of turn.","",["Station"]],
  ["Susur Secundi, Void Altar","","Land — Planet","This land enters tapped.\n{T}: Add {B}.\nStation (Tap another creature you control: Put charge counters equal to its power on this Planet. Station only as a sorcery.)\n12+ | {1}{B}, {T}, Pay 2 life, Sacrifice a creature: Draw cards equal to the sacrificed creature's power. Activate only as a sorcery.","",["Station"]],
];
const { db, start, use, life, toks, field, kill, names, step, nextTurn, pool, stops } = widenTable(REAL, [
  ['Isle', '', 'Basic Land — Island', '({T}: Add {U}.)'], ['Wood', '', 'Basic Land — Forest', '({T}: Add {G}.)'], ['Bog', '', 'Basic Land — Swamp', '({T}: Add {B}.)'], ['Cave Test', '', 'Land — Cave', '{T}: Add {C}.'], ['Dusk Gate', '', 'Land', 'This land enters tapped.\n{T}: Add {C}.'],
  ['Squad', '{W}', 'Sorcery', 'Create two 1/1 white Soldier creature tokens.'], ['Spook', '{W}', 'Creature — Spirit', '', '1/1'], ['Otto', '{U}', 'Creature — Otter', '', '1/1'], ['Wall Test', '{W}', 'Creature — Wall', 'Defender', '0/4', ['Defender']],
  ['Seer', '{U}', 'Creature — Human Wizard', 'When this creature enters, you gain 1 life.', '1/1'], ['Brave', '{R}', 'Creature — Human', 'Boast — {1}: You gain 1 life. (Activate only if this creature attacked this turn and only once each turn.)', '2/2', ['Boast']],
  ['Replay', '{R}', 'Sorcery', 'Draw a card.\nFlashback {R}', null, ['Flashback']], ['Free', '{0}', 'Artifact', ''], ['Deity', '{5}', 'Legendary Creature — God', '', '7/7'], ['Drainer', '{B}', 'Sorcery', 'Each opponent loses 1 life.'],
]);
const manaOf = (x, u) => manaAbilitiesOf(x.g, x.o(u)).flatMap((a) => a.choices.map((c) => c.join('')));
const hand = (x, p) => x.mine(p, 'hand').length;
const act = (x, p, a) => { x.g.act(p.id, a); x.s(); };
const ready = (x, u) => { x.o(u).summoningSick = false; x.o(u).tapped = false; };
const top = (x, p, n) => { const u = x.toHand(x.g, p.id, n); x.g.act(p.id, { type: 'move', uid: u, to: 'library', index: 0 }); x.s(); return x.mine(p, 'library')[0]; };
// cast a card by name; the size of the hand without it
const lay = (x, p, n, extra = {}) => { const uid = x.toHand(x.g, p.id, n), h = hand(x, p) - 1; act(x, p, { type: 'cast', uid, ...extra }); return h; };
const cardIn = (x, p, z, n) => x.mine(p, z).find((u) => x.g.cardName(x.o(u)) === n);

test('every one of them runs fully', () => {
  for (const [n] of REAL) assert.equal(scriptStatus(db.named(n)), 'full', n);
  for (const n of Object.keys(WIDEN3_SCRIPTS)) assert.ok(REAL.some(([r]) => r === n), `${n} is tested here`);
});

// ---- a spell with a land on the back
test('Sink into Stupor: a spell or a nonland permanent of theirs', () => {
  const x = start(['Sink into Stupor']), { a, b } = x, c = x.on(b, 'Bear'), m = x.on(a, 'Bear'), l = field(x, b, 'Rainbow')[0];
  for (const t of [m, l]) stops(x, () => x.play(a, 'Sink into Stupor', { targets: [t] }), /./);
  x.play(a, 'Sink into Stupor', { targets: [c] }); assert.equal(field(x, b, 'Bear').length, 0); assert.ok(cardIn(x, b, 'hand', 'Bear'));
});
for (const n of ['Soporific Springs', 'Garden of Freyalise', 'Sea Gate, Reborn', 'Emeria, Shattered Skyclave']) test(`${n}: 3 life, or tapped`, () => {
  const x = start([n]), { a } = x, u = x.toHand(x.g, a.id, n), v = life(x, a); act(x, a, { type: 'move', uid: u, to: 'battlefield', play: true, payLife: true });
  assert.equal(life(x, a), v - 3); assert.ok(!x.o(field(x, a, n)[0]).tapped); assert.ok(x.o(x.on(a, n)).tapped);
});
for (const n of ['Malakir Mire', 'Valakut Stoneforge']) test(`${n} enters tapped`, () => { const x = start([n]); assert.ok(x.o(x.on(x.a, n)).tapped); });
test('Malakir Rebirth: back tapped when it dies', () => {
  const x = start(['Malakir Rebirth']), { a, b } = x, c = x.on(a, 'Bear'), n = life(x, a); x.play(a, 'Malakir Rebirth', { targets: [c] }); assert.equal(life(x, a), n - 2); assert.equal(life(x, b), 20); kill(x, a, c);
  const [d] = field(x, a, 'Bear'); assert.ok(d && d !== c); assert.ok(x.o(d).tapped);
});
test('Disciple of Freyalise: another creature for life and cards', () => {
  const x = start(['Disciple of Freyalise', 'Giant']), { a } = x, g = x.on(a, 'Giant'), n = life(x, a); const d = x.on(a, 'Disciple of Freyalise'), h = hand(x, a);
  assert.ok(!x.g.choices[0].options.some((o) => o.value === d)); x.say(g); assert.equal(life(x, a), n + 5); assert.equal(hand(x, a), h + 5); assert.equal(field(x, a, 'Giant').length, 0);
  x.on(a, 'Bear'); x.on(a, 'Disciple of Freyalise'); x.say(); assert.equal(field(x, a, 'Bear').length, 1);
});
test('Valakut Awakening: as many as you put back, and one', () => {
  const x = start(['Valakut Awakening']), { a } = x; x.play(a, 'Valakut Awakening'); const h = [...x.mine(a, 'hand')], put = h.slice(0, 3); x.say(...put); assert.equal(hand(x, a), h.length + 1); for (const u of put) assert.ok(!x.mine(a, 'hand').includes(u));
});
test('Sea Gate Restoration: your hand and one more, and no maximum', () => {
  const x = start(['Sea Gate Restoration']), { a } = x; const h = lay(x, a, 'Sea Gate Restoration'); assert.equal(hand(x, a), 2 * h + 1); x.g.act(a.id, { type: 'endTurn' }); x.s(); assert.equal(x.g.turn.active, x.b.id);
});
test("Emeria's Call: two Angels; the others can't be destroyed", () => {
  const x = start(["Emeria's Call"]), { a } = x, c = x.on(a, 'Bear'); x.play(a, "Emeria's Call"); const t = toks(x, 'Angel Warrior'); assert.equal(t.length, 2); assert.ok(x.ch(t[0].uid).keywords.has('flying')); assert.ok(!x.ch(t[0].uid).keywords.has('indestructible'));
  assert.ok(x.ch(c).keywords.has('indestructible')); nextTurn(x); assert.ok(x.ch(c).keywords.has('indestructible')); nextTurn(x); assert.ok(!x.ch(c).keywords.has('indestructible'));
});
test('Birgi: red mana that stays, and two boasts', () => {
  const x = start(['Birgi, God of Storytelling', 'Brave', 'Free']), { a, b } = x; x.on(a, 'Birgi, God of Storytelling'); const w = x.on(a, 'Brave'); x.play(a, 'Free'); assert.equal(pool(x, a).R, 1);
  ready(x, w); x.attack(a, [w], b); assert.equal(pool(x, a).R, 1); const n = life(x, a); use(x, a, w, /Boast|gain 1/); use(x, a, w, /Boast|gain 1/); assert.equal(life(x, a), n + 2); stops(x, () => use(x, a, w, /Boast|gain 1/), /./);
});
test('Harnfel: a card for two', () => {
  const x = start(['Harnfel, Horn of Bounty']), { a } = x, h = x.on(a, 'Harnfel, Horn of Bounty'), d = x.mine(a, 'hand')[0], t = x.mine(a, 'library').slice(0, 2).map((u) => x.o(u).card); use(x, a, h, /Discard/, { discard: d });
  const ex = x.g.zones.exile.map((u) => x.o(u)); assert.deepEqual(ex.map((o) => o.card), t); assert.ok(ex.every((o) => o.playableBy.pid === a.id));
});

// ---- instants and sorceries
test('Demand Answers: an artifact or a card', () => {
  const x = start(['Demand Answers', 'Rock']), { a } = x, r = x.on(a, 'Rock'), c = x.on(a, 'Bear'); stops(x, () => x.play(a, 'Demand Answers'), /sacrifice/); stops(x, () => x.play(a, 'Demand Answers', { sacrifice: c }), /sacrifice/);
  let h = lay(x, a, 'Demand Answers', { sacrifice: r }); assert.equal(field(x, a, 'Rock').length, 0); assert.equal(hand(x, a), h + 2);
  const d = x.toHand(x.g, a.id, 'Bear'); h = lay(x, a, 'Demand Answers', { discard: d }); assert.equal(hand(x, a), h + 1); assert.ok(cardIn(x, a, 'graveyard', 'Bear'));
});
test('Demand Answers: what the table may offer', () => {
  const x = start(['Demand Answers', 'Rock']), { a } = x, r = x.on(a, 'Rock'), u = x.toHand(x.g, a.id, 'Demand Answers'), f = x.g.stateFor(a.id).mana.castable[u][0];
  assert.ok(f.sacOrDiscard.includes(r)); assert.ok(!f.sacOrDiscard.includes(u)); assert.equal(f.sacOrDiscard.length, hand(x, a));
});
test('Veil of Summer: a card after blue or black; no blue or black targets, no counters', () => {
  const x = start(['Veil of Summer', 'Leech', 'Nope']), { a, b } = x, c = x.on(a, 'Bear'); let h = lay(x, a, 'Veil of Summer'); assert.equal(hand(x, a), h, 'nothing blue or black yet');
  nextTurn(x); x.play(b, 'Leech', { targets: [a.id] }); h = lay(x, a, 'Veil of Summer'); assert.equal(hand(x, a), h + 1);
  stops(x, () => x.play(b, 'Leech', { targets: [a.id] }), /./); const n = life(x, a); x.cast(x.g, b.id, 'Bolt', { targets: [c] }); x.s(); assert.equal(field(x, a, 'Bear').length, 0, 'red still can'); assert.equal(life(x, a), n);
  x.cast(x.g, a.id, 'Bolt', { targets: [b.id] }); const s = x.g.zones.stack.at(-1), m = life(x, b); x.cast(x.g, b.id, 'Nope', { targets: [s] }); x.s(); assert.equal(life(x, b), m - 3);
  nextTurn(x); nextTurn(x); x.play(b, 'Leech', { targets: [a.id] }); assert.equal(life(x, a), n - 3, 'only that turn');
});
test("Narset's Reversal: your copy, their card back", () => {
  const x = start(["Narset's Reversal"]), { a, b } = x, n = life(x, a), m = life(x, b); x.cast(x.g, b.id, 'Bolt', { targets: [a.id] }); const s = x.g.zones.stack.at(-1); x.cast(x.g, a.id, "Narset's Reversal", { targets: [s] }); x.s();
  while (x.g.choices.length) x.say(x.g.choices[0].options.some((o) => o.value === b.id) ? b.id : x.g.choices[0].options[0].value); assert.equal(life(x, a), n - 3 * (life(x, b) === m)); assert.equal(life(x, a) + life(x, b), n + m - 3); assert.ok(cardIn(x, b, 'hand', 'Bolt')); assert.ok(!cardIn(x, b, 'graveyard', 'Bolt'));
});
test('Eldritch Evolution: two more than what you gave up, then exiled', () => {
  const x = start(['Eldritch Evolution', 'Giant', 'Golem', 'Rex']), { a } = x, c = x.on(a, 'Bear'); x.play(a, 'Eldritch Evolution', { sacrifice: c }); const o = x.g.choices[0].options.map((v) => v.label); assert.ok(o.includes('Golem') && !o.includes('Rex') && !o.includes('Giant'));
  x.say('Golem'); assert.equal(field(x, a, 'Golem').length, 1); assert.ok(x.g.zones.exile.some((u) => x.g.cardName(x.o(u)) === 'Eldritch Evolution'));
});
test("Nature's Rhythm: X, and once more from the graveyard", () => {
  const x = start(["Nature's Rhythm", 'Giant', 'Golem'], { lands: 12 }), { a } = x; x.play(a, "Nature's Rhythm", { x: 2 }); const o = x.g.choices[0].options.map((v) => v.label); assert.ok(o.includes('Golem') && !o.includes('Giant')); x.say('Golem'); assert.equal(field(x, a, 'Golem').length, 1);
  const y = cardIn(x, a, 'graveyard', "Nature's Rhythm"); assert.ok(castableFor(x.g, a.id)[y][0].ok);
});
test('High Tide: an extra {U} from each Island, this turn', () => {
  const x = start(['High Tide', 'Isle']), { a, b } = x, i = x.on(a, 'Isle'), j = x.on(b, 'Isle'); x.play(a, 'High Tide'); assert.deepEqual(manaOf(x, i), ['UU']); assert.deepEqual(manaOf(x, j), ['UU']); x.play(a, 'High Tide'); assert.deepEqual(manaOf(x, i), ['UUU']);
  nextTurn(x); assert.deepEqual(manaOf(x, i), ['U']);
});
test('Splendid Reclamation: every land, tapped', () => { const x = start(['Splendid Reclamation']), { a } = x; for (let i = 0; i < 3; i++) x.dead(a, 'Rainbow'); const n = field(x, a, 'Rainbow').length; x.play(a, 'Splendid Reclamation'); assert.equal(field(x, a, 'Rainbow').length, n + 3); assert.ok(!cardIn(x, a, 'graveyard', 'Rainbow')); });
test('Essence Flux: out and back, bigger if a Spirit', () => {
  const x = start(['Essence Flux', 'Spook', 'Seer']), { a } = x, s = x.on(a, 'Spook'), w = x.on(a, 'Seer'), n = life(x, a); x.play(a, 'Essence Flux', { targets: [s] }); const [t] = field(x, a, 'Spook'); assert.notEqual(t, s); assert.equal(x.plus(t), 1);
  x.play(a, 'Essence Flux', { targets: [w] }); assert.equal(life(x, a), n + 1); assert.equal(x.plus(field(x, a, 'Seer')[0]), 0);
});
test('Tragic Slip: small, or huge after a death', () => {
  const x = start(['Tragic Slip', 'Giant']), { a, b } = x, g = x.on(b, 'Giant'); x.play(a, 'Tragic Slip', { targets: [g] }); assert.equal(x.ch(g).toughness, 4); kill(x, a, x.on(a, 'Bear')); x.play(a, 'Tragic Slip', { targets: [g] }); assert.equal(field(x, b, 'Giant').length, 0);
});
test('Approach of the Second Sun: seventh from the top, then the win', () => {
  const x = start(['Approach of the Second Sun'], { lands: 16 }), { a } = x, n = life(x, a); x.play(a, 'Approach of the Second Sun'); assert.equal(life(x, a), n + 7); assert.equal(x.g.cardName(x.o(x.mine(a, 'library')[6])), 'Approach of the Second Sun'); assert.equal(x.g.phase, 'playing');
  x.play(a, 'Approach of the Second Sun'); assert.notEqual(x.g.phase, 'playing');
});

// ---- damage and life
test('Twinflame Tyrant: double to them and theirs, not to yours', () => {
  const x = start(['Twinflame Tyrant', 'Giant']), { a, b } = x, t = x.on(a, 'Twinflame Tyrant'), g = x.on(b, 'Giant'), n = life(x, b), m = life(x, a); x.play(a, 'Bolt', { targets: [b.id] }); assert.equal(life(x, b), n - 6); x.play(a, 'Bolt', { targets: [g] }); assert.equal(field(x, b, 'Giant').length, 0);
  x.play(a, 'Bolt', { targets: [a.id] }); assert.equal(life(x, a), m - 3); x.play(b, 'Bolt', { targets: [a.id] }); assert.equal(life(x, a), m - 6); ready(x, t); x.fight(a, [t], b); assert.equal(life(x, b), n - 12);
});
for (const n of ['Fiery Emancipation', 'City on Fire']) test(`${n}: triple, from anything of yours to anything`, () => {
  const x = start([n]), { a, b } = x; x.on(a, n); const c = x.on(a, 'Bear'), v = life(x, b), m = life(x, a); x.play(a, 'Bolt', { targets: [b.id] }); assert.equal(life(x, b), v - 9); x.play(a, 'Bolt', { targets: [a.id] }); assert.equal(life(x, a), m - 9); ready(x, c); x.fight(a, [c], b); assert.equal(life(x, b), v - 15);
});
test('Bloodletter of Aclazotz: twice the loss, on your turn only', () => {
  const x = start(['Bloodletter of Aclazotz', 'Drainer']), { a, b } = x; x.on(a, 'Bloodletter of Aclazotz'); x.play(a, 'Drainer'); assert.equal(life(x, b), 18); x.play(a, 'Bolt', { targets: [b.id] }); assert.equal(life(x, b), 12); x.play(a, 'Bolt', { targets: [a.id] }); assert.equal(life(x, a), 17);
  nextTurn(x); x.play(a, 'Bolt', { targets: [b.id] }); assert.equal(life(x, b), 9);
});
test('Bloodthirsty Conqueror: what they lose, you gain', () => { const x = start(['Bloodthirsty Conqueror']), { a, b } = x; x.on(a, 'Bloodthirsty Conqueror'); x.play(b, 'Bolt', { targets: [b.id] }); assert.equal(life(x, a), 23); x.play(a, 'Bolt', { targets: [a.id] }); assert.equal(life(x, a), 20); });
test('Bloodchief Ascension: three quests, then 2 life for each card', () => {
  const x = start(['Bloodchief Ascension']), { a, b } = x, e = x.on(a, 'Bloodchief Ascension'), q = () => x.o(e).counters?.quest || 0, yes = () => { while (x.g.choices.length) x.say('yes'); };
  x.play(a, 'Bolt', { targets: [b.id] }); yes(); assert.equal(life(x, b), 17, 'no quests yet'); step(x, 'end'); yes(); assert.equal(q(), 1); nextTurn(x); step(x, 'end'); yes(); assert.equal(q(), 1, 'nobody lost life');
  x.o(e).counters.quest = 3; const n = life(x, a), m = life(x, b); x.dead(b, 'Bear'); yes(); assert.equal(life(x, b), m - 2); assert.equal(life(x, a), n + 2); x.dead(a, 'Bear'); yes(); assert.equal(life(x, b), m - 2);
});
test("Alhammarret's Archive: twice the life and the cards", () => {
  const x = start(["Alhammarret's Archive", 'Seer', 'Study']), { a } = x; x.on(a, "Alhammarret's Archive"); const n = life(x, a); x.on(a, 'Seer'); assert.equal(life(x, a), n + 2); const h = lay(x, a, 'Study'); assert.equal(hand(x, a), h + 4);
});
test('Descent into Avernus: Treasures and fire for everyone, more each turn', () => {
  const x = start(['Descent into Avernus']), { a, b } = x, e = x.on(a, 'Descent into Avernus'); nextTurn(x); nextTurn(x); step(x, 'main1'); assert.equal(x.o(e).counters.descent, 2); for (const p of [a, b]) { assert.equal(life(x, p), 18); assert.equal(toks(x, 'Treasure').filter((o) => o.controller === p.id).length, 2); }
});

// ---- casting
test('Valley Floodcaller: noncreature spells at any time; otters grow and untap', () => {
  const x = start(['Valley Floodcaller', 'Study', 'Otto']), { a } = x, v = x.on(a, 'Valley Floodcaller'), o = x.on(a, 'Otto'), c = x.on(a, 'Bear'); nextTurn(x); for (const u of [v, o, c]) x.o(u).tapped = true;
  stops(x, () => x.play(a, 'Bear'), /./); x.play(a, 'Study'); assert.deepEqual([v, o, c].map((u) => x.ch(u).power), [3, 2, 2]); assert.deepEqual([v, o, c].map((u) => !!x.o(u).tapped), [false, false, true]);
});
for (const n of ['Leyline of Anticipation', 'High Fae Trickster']) test(`${n}: any spell at any time`, () => { const x = start([n, 'Study']), { a, b } = x; for (const p of [a, b]) for (const u of field(x, p, n)) kill(x, p, u); nextTurn(x); stops(x, () => x.play(a, 'Bear'), /./); x.on(a, n); x.play(a, 'Bear'); x.play(a, 'Study'); assert.equal(field(x, a, 'Bear').length, 1); nextTurn(x); stops(x, () => x.play(b, 'Bear'), /./); });
test('Drannith Magistrate: only from the hand', () => {
  const x = start(['Drannith Magistrate', 'Replay']), { a, b } = x, u = x.dead(a, 'Replay'), w = x.dead(b, 'Replay'); assert.ok(castableFor(x.g, a.id)[u][0].now); const m = x.on(b, 'Drannith Magistrate'); assert.match(castableFor(x.g, a.id)[u][0].late, /hand/);
  stops(x, () => act(x, a, { type: 'cast', uid: u }), /hand/); x.play(a, 'Bear'); assert.equal(field(x, a, 'Bear').length, 1); kill(x, b, m); act(x, a, { type: 'cast', uid: u }); assert.ok(!x.mine(a, 'graveyard').includes(u)); x.on(b, 'Drannith Magistrate'); nextTurn(x); act(x, b, { type: 'cast', uid: w }); assert.ok(!x.mine(b, 'graveyard').includes(w));
});
test('Ranger-Captain of Eos: a small creature, then only creature spells', () => {
  const x = start(['Ranger-Captain of Eos', 'Giant']), { a, b } = x; const r = x.on(a, 'Ranger-Captain of Eos'); while (x.g.choices.length) { const c = x.g.choices[0]; x.say(c.options.some((o) => o.label === 'Bear') ? 'Bear' : 'yes'); } assert.ok(cardIn(x, a, 'hand', 'Bear'));
  use(x, a, r, /noncreature/); stops(x, () => x.play(b, 'Bolt', { targets: [a.id] }), /./); x.play(a, 'Bolt', { targets: [b.id] }); nextTurn(x); x.play(b, 'Bear'); x.play(b, 'Bolt', { targets: [a.id] }); assert.equal(life(x, a), 17);
});
test('Boromir: free spells are countered; and the Ring', () => {
  const x = start(['Boromir, Warden of the Tower', 'Free']), { a, b } = x, m = x.on(b, 'Boromir, Warden of the Tower'); x.play(a, 'Free'); assert.equal(field(x, a, 'Free').length, 0); assert.ok(cardIn(x, a, 'graveyard', 'Free')); x.play(a, 'Bear'); assert.equal(field(x, a, 'Bear').length, 1);
  nextTurn(x); x.play(b, 'Free'); assert.equal(field(x, b, 'Free').length, 1); const c = x.on(b, 'Bear'); use(x, b, m, /indestructible/); assert.ok(x.ch(c).keywords.has('indestructible'));
});

// ---- "that ability triggers an additional time"
test('Veyran: magecraft twice, its own too', () => {
  const x = start(['Veyran, Voice of Duality', 'Ledger Shredder']), { a, b } = x, v = x.on(a, 'Veyran, Voice of Duality'); x.play(a, 'Bolt', { targets: [b.id] }); assert.equal(x.ch(v).power, 4); x.play(a, 'Bear'); assert.equal(x.ch(v).power, 4); x.play(b, 'Bolt', { targets: [a.id] }); assert.equal(x.ch(v).power, 4);
});
test('Delney: small ones slip past big ones, and trigger twice', () => {
  const x = start(['Delney, Streetwise Lookout', 'Seer', 'Giant']), { a, b } = x; x.on(a, 'Delney, Streetwise Lookout'); const n = life(x, a), s = x.on(a, 'Seer'); assert.equal(life(x, a), n + 2); const g = x.on(b, 'Giant'), c = x.on(b, 'Bear'), big = x.on(a, 'Giant');
  assert.match(cantBlock(x.g, x.o(g), x.o(s)) || '', /Delney/); assert.ok(!cantBlock(x.g, x.o(c), x.o(s))); assert.ok(!cantBlock(x.g, x.o(g), x.o(big)));
});

// ---- creatures
test('Sheoldred: one back for you, one gone for them', () => {
  const x = start(['Sheoldred, Whispering One', 'Giant']), { a, b } = x; x.on(a, 'Sheoldred, Whispering One'); x.dead(a, 'Giant'); x.on(b, 'Bear'); const mine = x.on(a, 'Bear'); nextTurn(x); step(x, 'main1'); assert.equal(field(x, b, 'Bear').length, 0); assert.ok(field(x, a, 'Bear').includes(mine));
  nextTurn(x); if (x.g.choices.length) x.say(x.g.choices[0].options[0].value); step(x, 'main1'); assert.equal(field(x, a, 'Giant').length, 1);
});
test('Mockingbird: a copy no dearer than the mana spent, still a flying Bird', () => {
  const x = start(['Mockingbird', 'Giant', 'Golem']), { a, b } = x, g = x.on(b, 'Giant'), m = x.on(b, 'Golem'); x.play(a, 'Mockingbird', { x: 1, copy: m }); const [c] = field(x, a, 'Golem'); assert.ok(c); assert.ok(x.ch(c).keywords.has('flying')); assert.match(x.ch(c).type, /Bird/); assert.equal(x.ch(c).power, 3);
  x.play(a, 'Mockingbird', { x: 1, copy: g }); assert.equal(field(x, a, 'Giant').length, 0); x.play(a, 'Mockingbird', { x: 1, copy: 'none' }); assert.equal(field(x, a, 'Mockingbird').length, 1);
});
test('Elvish Spirit Guide: {G} from the hand', () => { const x = start(['Elvish Spirit Guide']), { a } = x, u = x.toHand(x.g, a.id, 'Elvish Spirit Guide'); use(x, a, u, /Add/); assert.deepEqual(pool(x, a), { G: 1 }); assert.equal(x.g.zones.exile.length, 1); });
test('Ayara: drains for black creatures, and a card for one', () => {
  const x = start(['Ayara, First of Locthwain', 'Zed']), { a, b } = x, y = x.on(a, 'Ayara, First of Locthwain'); assert.equal(life(x, b), 19); const z = x.on(a, 'Zed'), c = x.on(a, 'Bear'); assert.equal(life(x, b), 18); assert.equal(life(x, a), 22); ready(x, y);
  stops(x, () => use(x, a, y, /Draw/, { sacrifice: c }), /./); const h = hand(x, a); use(x, a, y, /Draw/, { sacrifice: z }); assert.equal(hand(x, a), h + 1);
});
test('Yawgmoth: a creature and a life for a counter and a card; proliferate', () => {
  const x = start(['Yawgmoth, Thran Physician', 'Giant']), { a, b } = x, y = x.on(a, 'Yawgmoth, Thran Physician'), c = x.on(a, 'Bear'), g = x.on(b, 'Giant'), n = life(x, a), h = hand(x, a); use(x, a, y, /Pay 1 life/, { sacrifice: c, targets: [g] });
  assert.equal(life(x, a), n - 1); assert.equal(hand(x, a), h + 1); assert.equal(x.o(g).counters['-1/-1'], 1); use(x, a, y, /Proliferate/, { discard: x.mine(a, 'hand')[0] }); if (x.g.choices.length) x.say(g); assert.equal(x.o(g).counters['-1/-1'], 2);
  const d = x.on(a, 'Bear'), k = hand(x, a); use(x, a, y, /Pay 1 life/, { sacrifice: d, targets: [] }); assert.equal(hand(x, a), k + 1, 'no target needed');
});
test('Brash Taunter: passes it on, and picks fights', () => {
  const x = start(['Brash Taunter', 'Giant']), { a, b } = x, t = x.on(a, 'Brash Taunter'), g = x.on(b, 'Giant'); x.play(b, 'Bolt', { targets: [t] }); if (x.g.choices.length) x.say(b.id); assert.equal(life(x, b), 17); ready(x, t); use(x, a, t, /fights/, { targets: [g] }); if (x.g.choices.length) x.say(b.id); assert.equal(life(x, b), 12); assert.equal(x.o(g).damage, 1);
});
test("Ledger Shredder: connives on anyone's second spell", () => {
  const x = start(['Ledger Shredder', 'Squad']), { a, b } = x, s = x.on(a, 'Ledger Shredder'); x.play(b, 'Bolt', { targets: [a.id] }); assert.equal(x.g.choices.length, 0); x.play(b, 'Bolt', { targets: [a.id] }); const u = cardIn(x, a, 'hand', 'Bear') || x.toHand(x.g, a.id, 'Bear'); assert.equal(x.g.choices.length, 1); const c = x.g.choices[0]; if (c.options.some((o) => o.value === u)) { x.say(u); assert.equal(x.plus(s), 1); } else assert.equal(c.pid, a.id);
});
test('Loot: a creature no dearer than your lands', () => {
  const x = start(['Loot, Exuberant Explorer', 'Giant', 'Deity'], { lands: 8 }), { a } = x, l = x.on(a, 'Loot, Exuberant Explorer'); top(x, a, 'Giant'); top(x, a, 'Bolt'); ready(x, l); use(x, a, l, /top six/); x.say('Giant'); assert.equal(field(x, a, 'Giant').length, 1);
  const y = start(['Loot, Exuberant Explorer', 'Giant'], { lands: 4 }), l2 = y.on(y.a, 'Loot, Exuberant Explorer'); for (let i = 0; i < 6; i++) top(y, y.a, 'Bolt'); top(y, y.a, 'Giant'); y.g.playerById(y.a.id).manaPool = { G: 6 }; ready(y, l2); use(y, y.a, l2, /top six/); assert.ok(!y.g.choices[0]?.options.some((o) => o.label === 'Giant'));
});
test('Cankerbloom: an artifact, an enchantment, or proliferate', () => {
  const x = start(['Cankerbloom', 'Rock', 'Spelunking']), { a, b } = x, r = x.on(b, 'Rock'); let c = x.on(a, 'Cankerbloom'); use(x, a, c, /artifact/, { targets: [r] }); assert.equal(field(x, b, 'Rock').length, 0); const g = x.on(a, 'Bear'); x.o(g).counters = { '+1/+1': 1 }; c = x.on(a, 'Cankerbloom'); use(x, a, c, /Proliferate/); if (x.g.choices.length) x.say(g); assert.equal(x.plus(g), 2);
  const e = x.on(b, 'Spelunking'); while (x.g.choices.length) x.say(); c = x.on(a, 'Cankerbloom'); use(x, a, c, /enchantment/, { targets: [e] }); assert.equal(field(x, b, 'Spelunking').length, 0);
});
test('Kodama of the West Tree: modified creatures trample and fetch', () => {
  const x = start(['Kodama of the West Tree', 'Wood']), { a, b } = x; x.on(a, 'Kodama of the West Tree'); const c = x.on(a, 'Bear'), d = x.on(a, 'Bear'); x.o(c).counters = { '+1/+1': 1 }; assert.ok(x.ch(c).keywords.has('trample')); assert.ok(!x.ch(d).keywords.has('trample')); for (const u of [c, d]) ready(x, u);
  x.fight(a, [c, d], b); assert.equal(x.g.choices.length, 1); x.say('Wood'); assert.ok(x.o(field(x, a, 'Wood')[0]).tapped); assert.equal(x.g.choices.length, 0);
});
test('Archon of Cruelty: all of it, on entering and attacking', () => {
  const x = start(['Archon of Cruelty']), { a, b } = x; x.on(b, 'Bear'); const h = hand(x, b), n = life(x, a), c = x.toHand(x.g, a.id, 'Archon of Cruelty'), k = hand(x, a); act(x, a, { type: 'move', uid: c, to: 'battlefield', free: true }); const go = () => { for (let i = 0; i < 6 && x.g.choices.length; i++) x.say(x.g.choices[0].options[0].value); };
  go(); assert.equal(field(x, b, 'Bear').length, 0); assert.equal(hand(x, b), h - 1); assert.equal(life(x, b), 17); assert.equal(life(x, a), n + 3); assert.equal(hand(x, a), k); const [u] = field(x, a, 'Archon of Cruelty'); ready(x, u); x.attack(a, [u], b); go(); assert.equal(life(x, b), 14);
});
test('The Gitrog Monster: a land each upkeep, a card for it', () => {
  const x = start(['The Gitrog Monster']), { a } = x; x.on(a, 'The Gitrog Monster'); nextTurn(x); nextTurn(x); assert.equal(x.g.turn.step, 'upkeep'); const h = hand(x, a), l = field(x, a, 'Rainbow')[0]; x.say(l); assert.equal(hand(x, a), h + 1); assert.equal(field(x, a, 'The Gitrog Monster').length, 1);
  const y = start(['The Gitrog Monster']); y.on(y.a, 'The Gitrog Monster'); nextTurn(y); nextTurn(y); y.say(); assert.equal(field(y, y.a, 'The Gitrog Monster').length, 0);
});
test('Moraug: more combats, more power', () => {
  const x = start(['Moraug, Fury of Akoum']), { a, b } = x; x.on(a, 'Moraug, Fury of Akoum'); const c = x.on(a, 'Bear'); assert.equal(x.ch(c).power, 2); ready(x, c);
  x.attack(a, [c], b); assert.equal(x.ch(c).power, 3); x.hit(); assert.equal(life(x, b), 17); assert.ok(x.o(c).tapped); step(x, 'main2'); act(x, a, { type: 'move', uid: x.toHand(x.g, a.id, 'Rainbow'), to: 'battlefield', play: true }); assert.ok(x.o(c).tapped, 'not until the combat begins');
  act(x, a, { type: 'nextStep' }); assert.ok(!x.o(c).tapped); x.attack(a, [c], b); assert.equal(x.ch(c).power, 4);
});
test('Felothar: toughness for damage, cards for toughness', () => {
  const x = start(['Felothar the Steadfast', 'Wall Test', 'Rex']), { a, b } = x, f = x.on(a, 'Felothar the Steadfast'), w = x.on(a, 'Wall Test'), r = x.on(a, 'Rex'); ready(x, f); const h = hand(x, a); use(x, a, f, /Draw cards/, { sacrifice: r }); assert.equal(hand(x, a), h + 3); assert.equal(x.g.choices[0].min, 4); x.say(...x.mine(a, 'hand').slice(0, 4)); assert.equal(hand(x, a), h - 1);
  ready(x, w); x.fight(a, [w], b); assert.equal(life(x, b), 16);
});

// ---- artifacts and enchantments
test("Lion's Eye Diamond: your hand for three of a color", () => {
  const x = start(["Lion's Eye Diamond"]), { a } = x, d = x.on(a, "Lion's Eye Diamond"); use(x, a, d, /three mana/); assert.equal(hand(x, a), 0); assert.equal(x.g.choices[0].options.length, 5); x.say('UUU'); assert.deepEqual(pool(x, a), { U: 3 }); assert.equal(field(x, a, "Lion's Eye Diamond").length, 0);
});
test('Hammer of Nazahn: Equipment goes straight on', () => {
  const x = start(['Hammer of Nazahn', 'Blade']), { a } = x, c = x.on(a, 'Bear'), yes = () => { for (let i = 0; i < 4 && x.g.choices.length; i++) x.say(x.g.choices[0].options.some((o) => o.value === c) ? c : 'yes'); }; const h = x.on(a, 'Hammer of Nazahn'); yes(); assert.equal(x.o(h).attachedTo, c); assert.equal(x.ch(c).power, 4); assert.ok(x.ch(c).keywords.has('indestructible'));
  const b = x.on(a, 'Blade'); yes(); assert.equal(x.o(b).attachedTo, c); assert.equal(x.o(h).attachedTo, c); assert.equal(x.ch(c).power, 5);
});
test('Urza: a Construct, artifacts for mana, and a free card', () => {
  const x = start(['Urza, Lord High Artificer', 'Rock']), { a } = x, u = x.on(a, 'Urza, Lord High Artificer'); x.on(a, 'Rock'); const [c] = toks(x, 'Construct'); assert.equal(x.ch(c.uid).power, 2); use(x, a, u, /Add/, { tapFor: [c.uid] }); assert.deepEqual(pool(x, a), { U: 1 }); assert.ok(x.o(c.uid).tapped);
  use(x, a, u, /Shuffle/); const [e] = x.g.zones.exile; assert.ok(x.o(e).playableBy.free); assert.equal(x.o(e).playableBy.pid, a.id);
});
test('The Fire Crystal: haste, and a copy until the end', () => {
  const x = start(['The Fire Crystal', 'Giant']), { a } = x, f = x.on(a, 'The Fire Crystal'), g = x.on(a, 'Giant'); assert.ok(x.ch(g).keywords.has('haste')); use(x, a, f, /copy/, { targets: [g] }); assert.equal(field(x, a, 'Giant').length, 2); step(x, 'end'); assert.deepEqual(field(x, a, 'Giant'), [g]);
});
test('Monument to Endurance: each choice once a turn', () => {
  const x = start(['Monument to Endurance', 'Oops']), { a, b } = x; x.on(a, 'Monument to Endurance'); const go = () => { x.play(a, 'Oops'); const c = x.g.choices[0]; if (!c.options.some((o) => /Treasure|life|Draw/.test(o.label))) x.say(c.options[0].value); return x.g.choices[0]; };
  let c = go(); assert.equal(c.options.length, 3); x.say(c.options.find((o) => /Treasure/.test(o.label)).value); assert.equal(toks(x, 'Treasure').length, 1); c = go(); assert.equal(c.options.length, 2); x.say(c.options.find((o) => /life/.test(o.label)).value); assert.equal(life(x, b), 17);
});
test('Heraldic Banner: the chosen color', () => {
  const x = start(['Heraldic Banner', 'Zed']), { a, b } = x, c = x.on(a, 'Bear'), z = x.on(a, 'Zed'), d = x.on(b, 'Bear'); act(x, a, { type: 'cast', uid: x.toHand(x.g, a.id, 'Heraldic Banner'), color: 'R' }); const [h] = field(x, a, 'Heraldic Banner'); assert.equal(x.o(h).chosenColor, 'R');
  assert.deepEqual([c, z, d].map((u) => x.ch(u).power), [3, 2, 2]); assert.equal(x.ch(c).toughness, 2); assert.deepEqual(manaOf(x, h), ['R']);
});
test('Genji Glove: strikes twice, and once more', () => {
  const x = start(['Genji Glove']), { a, b } = x, g = x.on(a, 'Genji Glove'), c = x.on(a, 'Bear'); use(x, a, g, /Equip/, { targets: [c] }); ready(x, c); x.attack(a, [c], b); assert.ok(!x.o(c).tapped);
  const on2 = () => { for (let i = 0; i < 30 && x.g.turn.active === a.id && x.g.turn.combats < 2; i++) { if (x.g.turn.step === 'blockers' && !x.g.combat?.blocksDone?.includes(b.id)) x.g.act(b.id, { type: 'declareBlockers' }); else if (!x.g.priority) x.g.act(a.id, { type: 'nextStep' }); x.s(); } };
  on2(); assert.equal(life(x, b), 16); assert.equal(x.g.turn.active, a.id); x.attack(a, [c], b); assert.ok(x.o(c).tapped, 'only the first combat'); x.hit(); assert.equal(life(x, b), 12); assert.equal((x.g.turn.extraPhases || []).length, 0);
});
test('Sphere of Safety: a mana for each enchantment', () => {
  const x = start(['Sphere of Safety', 'Leyline of Anticipation']), { a, b } = x; for (const u of field(x, b, 'Leyline of Anticipation')) kill(x, b, u); x.on(b, 'Sphere of Safety'); x.on(b, 'Leyline of Anticipation'); const c = x.on(a, 'Bear'); ready(x, c); for (let i = 0; i < 6 && x.g.turn.step !== 'attackers'; i++) act(x, a, { type: 'nextStep', to: 'attackers' }); act(x, a, { type: 'attack', uid: c, target: b.id }); assert.equal(attackTax(x.g, x.g.playerById(a.id)).tax, 2);
});
test('Spelunking: a card, a land, untapped; 4 life for a Cave', () => {
  const x = start(['Spelunking', 'Cave Test', 'Dusk Gate']), { a, b } = x; x.toHand(x.g, a.id, 'Cave Test'); const n = life(x, a); x.on(a, 'Spelunking'); x.say('Cave Test'); assert.equal(life(x, a), n + 4); assert.equal(field(x, a, 'Cave Test').length, 1); assert.ok(!x.o(x.on(a, 'Dusk Gate')).tapped); assert.ok(x.o(x.on(b, 'Dusk Gate')).tapped);
});
test('Burgeoning: a land for each of theirs', () => {
  const x = start(['Burgeoning']), { a, b } = x; x.on(b, 'Burgeoning'); x.toHand(x.g, b.id, 'Rainbow'); const n = field(x, b, 'Rainbow').length; act(x, a, { type: 'move', uid: x.toHand(x.g, a.id, 'Rainbow'), to: 'battlefield', play: true }); assert.equal(x.g.choices[0].pid, b.id); x.say('Rainbow'); assert.equal(field(x, b, 'Rainbow').length, n + 1); assert.equal(x.g.choices.length, 0);
});
test('Reconnaissance: out of combat, untapped', () => { const x = start(['Reconnaissance']), { a, b } = x, r = x.on(a, 'Reconnaissance'), c = x.on(a, 'Bear'); ready(x, c); x.attack(a, [c], b); assert.ok(x.o(c).tapped); use(x, a, r, /Remove/, { targets: [c] }); assert.ok(!x.o(c).tapped); x.hit(); assert.equal(life(x, b), 20); });

// ---- lands
for (const [n, yes, no] of [['Riveteers Overlook', 'Bog', 'Isle'], ['Obscura Storefront', 'Isle', 'Wood'], ['Brokers Hideout', 'Wood', 'Bog'], ['Cabaretti Courtyard', 'Wood', 'Isle'], ['Maestros Theater', 'Bog', 'Wood']]) test(`${n}: gone, for a basic land and a life`, () => {
  const x = start([n, yes, no]), { a } = x, v = life(x, a); x.on(a, n); assert.equal(field(x, a, n).length, 0); const o = x.g.choices[0].options.map((q) => q.label); assert.ok(o.includes(yes) && !o.includes(no)); x.say(yes); assert.ok(x.o(field(x, a, yes)[0]).tapped); assert.equal(life(x, a), v + 1);
});
test('Castle Garenbrig: six green, for creatures only', () => {
  const x = start(['Castle Garenbrig', 'Wood', 'Rex', 'Nature\'s Rhythm'], { lands: 4 }), { a } = x; assert.ok(x.o(x.on(a, 'Castle Garenbrig')).tapped); x.on(a, 'Wood'); const c = x.on(a, 'Castle Garenbrig'); assert.ok(!x.o(c).tapped); use(x, a, c, /six/); assert.equal(pool(x, a).G, 6); for (const u of x.g.zones.battlefield) x.o(u).tapped = true;
  const s = x.toHand(x.g, a.id, "Nature's Rhythm"), r = x.toHand(x.g, a.id, 'Rex'), can = castableFor(x.g, a.id); assert.ok(!can[s][0].ok); assert.ok(can[r][0].ok);
});
test('Forbidden Orchard: a Spirit for them each time', () => {
  const x = start(['Forbidden Orchard'], { lands: 0 }), { a, b } = x; x.on(a, 'Forbidden Orchard'); x.play(a, 'Bear'); if (x.g.choices.length) x.say(b.id); const t = toks(x, 'Spirit'); assert.equal(t.length, 1); assert.equal(t[0].controller, b.id);
});
test('The World Tree: every color at six lands; all the Gods', () => {
  const x = start(['The World Tree', 'Wood', 'Deity'], { lands: 4 }), { a } = x, w = x.on(a, 'Wood'); assert.deepEqual(manaOf(x, w), ['G']); const t = x.on(a, 'The World Tree'); assert.ok(x.o(t).tapped); assert.ok(manaOf(x, w).includes('U')); x.g.playerById(a.id).manaPool = { W: 2, U: 2, B: 2, R: 2, G: 2 }; x.o(t).tapped = false;
  use(x, a, t, /God/); const g = x.g.choices[0].options.map((o) => o.value); assert.ok(x.g.choices[0].max > 1 || g.length === 1); x.say(...g); assert.equal(field(x, a, 'Deity').length, g.length);
});
test('Fountainport: a token for a card, a Fish, a Treasure', () => {
  const x = start(['Fountainport'], { lands: 12 }), { a } = x, f = x.on(a, 'Fountainport'), n = life(x, a); use(x, a, f, /Fish/); assert.equal(life(x, a), n - 1); const [t] = toks(x, 'Fish'); x.o(f).tapped = false; use(x, a, f, /Treasure/); assert.equal(toks(x, 'Treasure').length, 1); x.o(f).tapped = false; const h = hand(x, a); use(x, a, f, /Sacrifice a token/, { sacrifice: t.uid }); assert.equal(hand(x, a), h + 1); assert.equal(toks(x, 'Fish').length, 0);
});
test('Vesuva: any land, tapped', () => {
  const x = start(['Vesuva', 'Isle']), { a, b } = x, i = x.on(b, 'Isle'); act(x, a, { type: 'move', uid: x.toHand(x.g, a.id, 'Vesuva'), to: 'battlefield', play: true, copy: i }); const [v] = field(x, a, 'Isle'); assert.ok(x.o(v).tapped); assert.deepEqual(manaOf(x, v), ['U']);
  act(x, a, { type: 'move', uid: x.toHand(x.g, a.id, 'Vesuva'), to: 'battlefield', free: true, copy: 'none' }); const [w] = field(x, a, 'Vesuva'); assert.ok(!x.o(w).tapped);
});
for (const [n, re, go] of [
  ['Evendo, Waking Haven', /for each creature/, (x, use1) => { x.on(x.a, 'Bear'); x.on(x.a, 'Bear'); use1(); assert.equal(pool(x, x.a).G, 2); }],
  ['Kavaron, Memorial World', /Robot/, (x, use1) => { const c = x.on(x.a, 'Bear'); use1({ sacrifice: field(x, x.a, 'Rainbow')[0] }); const [r] = toks(x, 'Robot'); assert.equal(x.ch(r.uid).power, 3); assert.equal(x.ch(c).power, 3); assert.ok(x.ch(c).keywords.has('haste')); }],
  ['Susur Secundi, Void Altar', /Pay 2 life/, (x, use1) => { const g = x.on(x.a, 'Giant'), h = hand(x, x.a), v = life(x, x.a); use1({ sacrifice: g }); assert.equal(hand(x, x.a), h + 5); assert.equal(life(x, x.a), v - 2); }],
]) test(`${n}: twelve charge counters first`, () => {
  const x = start([n, 'Giant']), { a } = x, u = x.on(a, n); assert.ok(x.o(u).tapped); const g = x.on(a, 'Giant'); ready(x, g); use(x, a, u, /Station/, { crew: [g] }); assert.equal(x.o(u).counters.charge, 5); kill(x, a, g); x.o(u).tapped = false; stops(x, () => use(x, a, u, re), /12 charge/); x.o(u).counters.charge = 12; go(x, (more) => use(x, a, u, re, more));
});
