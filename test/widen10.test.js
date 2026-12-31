// The tenth batch of the most-played Commander cards (31 Dec 2026): each card of cards/scripts-widen10.js, with its real text.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { widenTable } from './widen-table.js';
import { scriptStatus } from '../server/cards/status.js';
import { castableFor, manaAbilitiesOf, manaSources } from '../server/game/mana.js';
import { decide } from '../server/game/bot.js';
import { WIDEN10_SCRIPTS } from '../server/cards/scripts-widen10.js';

// [name, cost, type, text, power/toughness, keywords]
const REAL = [
  ["Wedding Ring","{2}{W}{W}","Artifact","When this artifact enters, if it was cast, target opponent creates a token that's a copy of it.\nWhenever an opponent who controls an artifact named Wedding Ring draws a card during their turn, you draw a card.\nWhenever an opponent who controls an artifact named Wedding Ring gains life during their turn, you gain that much life.","",[]],
  ["Charming Prince","{1}{W}","Creature — Human Noble","When this creature enters, choose one —\n• Scry 2.\n• You gain 3 life.\n• Exile another target creature you own. Return it to the battlefield under your control at the beginning of the next end step.","2/2",["Scry"]],
  ["Ondu Spiritdancer","{4}{W}","Creature — Kor Cleric","Whenever an enchantment you control enters, you may create a token that's a copy of it. Do this only once each turn.","3/3",[]],
  ["Anticausal Vestige","{6}","Creature — Eldrazi","When this creature leaves the battlefield, draw a card, then you may put a permanent card with mana value less than or equal to the number of lands you control from your hand onto the battlefield tapped.\nWarp {4} (You may cast this card from your hand for its warp cost. Exile this creature at the beginning of the next end step, then you may cast it from exile on a later turn.)","7/5",["Warp"]],
  ["Overlord of the Hauntwoods","{3}{G}{G}","Enchantment Creature — Avatar Horror","Impending 4—{1}{G}{G} (If you cast this spell for its impending cost, it enters with four time counters and isn't a creature until the last is removed. At the beginning of your end step, remove a time counter from it.)\nWhenever this permanent enters or attacks, create a tapped colorless land token named Everywhere that is every basic land type.","6/5",["Impending"]],
  ["Colossal Grave-Reaver","{6}{B}{G}","Creature — Dragon","Flying\nWhenever this creature enters or attacks, mill three cards.\nWhenever one or more creature cards are put into your graveyard from your library, put one of them onto the battlefield.","7/6",["Flying","Mill"]],
  ["Jarad, Golgari Lich Lord","{B}{B}{G}{G}","Legendary Creature — Zombie Elf","Jarad gets +1/+1 for each creature card in your graveyard.\n{1}{B}{G}, Sacrifice another creature: Each opponent loses life equal to the sacrificed creature's power.\nSacrifice a Swamp and a Forest: Return this card from your graveyard to your hand.","2/2",[]],
  ["Hit the Mother Lode","{4}{R}{R}{R}","Sorcery","Discover 10. If the discovered card's mana value is less than 10, create a number of tapped Treasure tokens equal to the difference. (To discover 10, exile cards from the top of your library until you exile a nonland card with mana value 10 or less. Cast it without paying its mana cost or put it into your hand. Put the rest on the bottom in a random order.)","",["Treasure","Discover"]],
  ["Insurrection","{5}{R}{R}{R}","Sorcery","Untap all creatures and gain control of them until end of turn. They gain haste until end of turn.","",[]],
  ["Delina, Wild Mage","{3}{R}","Legendary Creature — Elf Shaman","Whenever Delina attacks, choose target creature you control, then roll a d20.\n1—14 | Create a tapped and attacking token that's a copy of that creature, except it's not legendary and it has \"At end of combat, exile this token.\"\n15—20 | Create one of those tokens. You may roll again.","3/2",[]],
  ["Skrelv's Hive","{1}{W}","Enchantment","At the beginning of your upkeep, you lose 1 life and create a 1/1 colorless Phyrexian Mite artifact creature token with toxic 1 and \"This token can't block.\"\nCorrupted — As long as an opponent has three or more poison counters, creatures you control with toxic have lifelink.","",["Corrupted"]],
  ["Scheming Symmetry","{B}","Sorcery","Choose two target players. Each of them searches their library for a card, then shuffles and puts that card on top.","",[]],
  ["Seize the Spotlight","{2}{R}","Sorcery","Each opponent chooses fame or fortune. For each player who chose fame, gain control of a creature that player controls until end of turn. Untap those creatures and they gain haste until end of turn. For each player who chose fortune, you draw a card and create a Treasure token.","",["Treasure"]],
  ["Lithoform Engine","{4}","Legendary Artifact","{2}, {T}: Copy target activated or triggered ability you control. You may choose new targets for the copy.\n{3}, {T}: Copy target instant or sorcery spell you control. You may choose new targets for the copy.\n{4}, {T}: Copy target permanent spell you control. (The copy becomes a token.)","",[]],
  ["Korvold, Fae-Cursed King","{2}{B}{R}{G}","Legendary Creature — Dragon Noble","Flying\nWhenever Korvold enters or attacks, sacrifice another permanent.\nWhenever you sacrifice a permanent, put a +1/+1 counter on Korvold and draw a card.","4/4",["Flying"]],
  ["Blue Sun's Zenith","{X}{U}{U}{U}","Instant","Target player draws X cards. Shuffle Blue Sun's Zenith into its owner's library.","",[]],
  ["Ghalta and Mavren","{3}{G}{G}{W}{W}","Legendary Creature — Dinosaur Vampire","Trample\nWhenever you attack, choose one —\n• Create a tapped and attacking X/X green Dinosaur creature token with trample, where X is the greatest power among other attacking creatures.\n• Create X 1/1 white Vampire creature tokens with lifelink, where X is the number of other attacking creatures.","12/12",["Trample"]],
  ["White Sun's Twilight","{X}{W}{W}","Sorcery","You gain X life. Create X 1/1 colorless Phyrexian Mite artifact creature tokens with toxic 1 and \"This token can't block.\" If X is 5 or more, destroy all other creatures. (Players dealt combat damage by a creature with toxic 1 also get a poison counter.)","",[]],
  ["Gift of the Viper","{G}","Instant","Put a +1/+1 counter, a reach counter, and a deathtouch counter on target creature. Untap it.","",[]],
  ["Gala Greeters","{1}{G}","Creature — Elf Druid","Alliance — Whenever another creature you control enters, choose one that hasn't been chosen this turn —\n• Put a +1/+1 counter on this creature.\n• Create a tapped Treasure token.\n• You gain 2 life.","1/1",["Alliance","Treasure"]],
  ["Containment Construct","{2}","Artifact Creature — Construct","Whenever you discard a card, you may exile that card from your graveyard. If you do, you may play that card this turn.","2/1",[]],
  ["Vorinclex, Voice of Hunger","{6}{G}{G}","Legendary Creature — Phyrexian Praetor","Trample\nWhenever you tap a land for mana, add one mana of any type that land produced.\nWhenever an opponent taps a land for mana, that land doesn't untap during its controller's next untap step.","7/6",["Trample"]],
  ["Ancient Brass Dragon","{5}{B}{B}","Creature — Elder Dragon","Flying\nWhenever this creature deals combat damage to a player, roll a d20. When you do, put any number of target creature cards with total mana value X or less from graveyards onto the battlefield under your control, where X is the result.","7/6",["Flying"]],
  ["Battle Angels of Tyr","{2}{W}{W}","Creature — Angel Knight","Flying, myriad\nWhenever this creature deals combat damage to a player, draw a card if that player has more cards in hand than each other player. Then you create a Treasure token if that player controls more lands than each other player. Then you gain 3 life if that player has more life than each other player.","4/4",["Myriad","Flying","Treasure"]],
  ["Shigeki, Jukai Visionary","{1}{G}","Legendary Enchantment Creature — Snake Druid","{1}{G}, {T}, Return Shigeki to its owner's hand: Reveal the top four cards of your library. You may put a land card from among them onto the battlefield tapped. Put the rest into your graveyard.\nChannel — {X}{X}{G}{G}, Discard this card: Return X target nonlegendary cards from your graveyard to your hand.","1/3",["Channel"]],
  ["Season of Gathering","{4}{G}{G}","Sorcery","Choose up to five {P} worth of modes. You may choose the same mode more than once.\n{P} — Put a +1/+1 counter on a creature you control. It gains vigilance and trample until end of turn.\n{P}{P} — Choose artifact or enchantment. Destroy all permanents of the chosen type.\n{P}{P}{P} — Draw cards equal to the greatest power among creatures you control.","",[]],
  ["Brave the Sands","{1}{W}","Enchantment","Creatures you control have vigilance.\nEach creature you control can block an additional creature each combat.","",[]],
  ["Aurelia, the Law Above","{3}{R}{W}","Legendary Creature — Angel","Flying, vigilance, haste\nWhenever a player attacks with three or more creatures, you draw a card.\nWhenever a player attacks with five or more creatures, Aurelia deals 3 damage to each of your opponents and you gain 3 life.","4/4",["Flying","Vigilance","Haste"]],
  ["Great Hall of the Citadel","","Land","{T}: Add {C}.\n{1}, {T}: Add two mana in any combination of colors. Spend this mana only to cast legendary spells.","",[]],
  ["Emrakul, the Promised End","{13}","Legendary Creature — Eldrazi","This spell costs {1} less to cast for each card type among cards in your graveyard.\nWhen you cast this spell, you gain control of target opponent during that player's next turn. After that turn, that player takes an extra turn.\nFlying, trample, protection from instants","13/13",["Flying","Protection","Trample"]],
  ["Talion, the Kindly Lord","{2}{U}{B}","Legendary Creature — Faerie Noble","Flying\nAs Talion enters, choose a number between 1 and 10.\nWhenever an opponent casts a spell with mana value, power, or toughness equal to the chosen number, that player loses 2 life and you draw a card.","3/4",["Flying"]],
  ["Demonic Counsel","{1}{B}","Sorcery","Search your library for a Demon card, reveal it, put it into your hand, then shuffle.\nDelirium — If there are four or more card types among cards in your graveyard, instead search your library for any card, put it into your hand, then shuffle.","",["Delirium"]],
  ["Circuitous Route","{3}{G}","Sorcery","Search your library for up to two basic land cards and/or Gate cards, put them onto the battlefield tapped, then shuffle.","",[]],
  ["Massacre Girl","{3}{B}{B}","Legendary Creature — Human Assassin","Menace\nWhen Massacre Girl enters, each other creature gets -1/-1 until end of turn. Whenever a creature dies this turn, each creature other than Massacre Girl gets -1/-1 until end of turn.","4/4",["Menace"]],
  ["Nyx Lotus","{4}","Legendary Artifact","Nyx Lotus enters tapped.\n{T}: Choose a color. Add an amount of mana of that color equal to your devotion to that color. (Your devotion to a color is the number of mana symbols of that color in the mana costs of permanents you control.)","",[]],
  ["Tree of Perdition","{3}{B}","Creature — Plant","Defender\n{T}: Exchange target opponent's life total with this creature's toughness.","0/13",["Defender"]],
  ["Breena, the Demagogue","{1}{W}{B}","Legendary Creature — Bird Warlock","Flying\nWhenever a player attacks one of your opponents, if that opponent has more life than another of your opponents, that attacking player draws a card and you put two +1/+1 counters on a creature you control.","1/3",["Flying"]],
  ["The Last Agni Kai","{1}{R}","Instant","Target creature you control fights target creature an opponent controls. If the creature the opponent controls is dealt excess damage this way, add that much {R}.\nUntil end of turn, you don't lose unspent red mana as steps and phases end.","",["Fight"]],
  ["Extravagant Replication","{4}{U}{U}","Enchantment","At the beginning of your upkeep, create a token that's a copy of another target nonland permanent you control.","",[]],
  ["Claim Jumper","{2}{W}","Creature — Rabbit Mercenary","Vigilance\nWhen this creature enters, if an opponent controls more lands than you, you may search your library for a Plains card and put it onto the battlefield tapped. Then if an opponent controls more lands than you, repeat this process once. If you search your library this way, shuffle.","3/3",["Vigilance"]],
  ["Juri, Master of the Revue","{B}{R}","Legendary Creature — Human Shaman","Whenever you sacrifice a permanent, put a +1/+1 counter on Juri.\nWhen Juri dies, it deals damage equal to its power to any target.","1/1",[]],
  ["Song of the Dryads","{2}{G}","Enchantment — Aura","Enchant permanent\nEnchanted permanent is a colorless Forest land.","",["Enchant"]],
  ["Summon: Fenrir","{2}{G}","Enchantment Creature — Saga Wolf","(As this Saga enters and after your draw step, add a lore counter. Sacrifice after III.)\nI — Crescent Fang — Search your library for a basic land card, put it onto the battlefield tapped, then shuffle.\nII — Heavenward Howl — When you next cast a creature spell this turn, that creature enters with an additional +1/+1 counter on it.\nIII — Ecliptic Growl — Draw a card if you control the creature with the greatest power or tied for the greatest power.","3/2",[]],
  ["Mana Reflection","{4}{G}{G}","Enchantment","If you tap a permanent for mana, it produces twice as much of that mana instead.","",[]],
  ["Summon: Titan","{3}{G}{G}","Enchantment Creature — Saga Giant","(As this Saga enters and after your draw step, add a lore counter. Sacrifice after III.)\nI — Mill five cards.\nII — Return all land cards from your graveyard to the battlefield tapped.\nIII — Until end of turn, another target creature you control gains trample and gets +X/+X, where X is the number of lands you control.\nReach, trample","7/7",["Reach","Trample","Mill"]],
  ["Patrolling Peacemaker","{2}{W}","Artifact Creature — Robot Soldier","This creature enters with two +1/+1 counters on it.\nWhenever an opponent commits a crime, proliferate. (They commit a crime if they target an opponent, anything an opponent controls, and/or cards in an opponent's graveyard. To proliferate, you choose any number of permanents and/or players, then give each another counter of each kind already there.)","0/0",["Proliferate"]],
  ["Razaketh, the Foulblooded","{5}{B}{B}{B}","Legendary Creature — Demon","Flying, trample\nPay 2 life, Sacrifice another creature: Search your library for a card, put that card into your hand, then shuffle.","8/8",["Flying","Trample"]],
];
const { db, start: begin, use, life, toks, field, kill, names, step, nextTurn, pool, stops } = widenTable(REAL, [
  ['Wood', '', 'Basic Land — Forest', '({T}: Add {G}.)'], ['Isle', '', 'Basic Land — Island', '({T}: Add {U}.)'], ['Mount', '', 'Basic Land — Mountain', '({T}: Add {R}.)'], ['Bog', '', 'Basic Land — Swamp', '({T}: Add {B}.)'],
  ['Arch', '', 'Land — Gate', '{T}: Add {C}.'], ['Dual', '', 'Land', '{T}: Add {W} or {U}.'], ['Crag', '', 'Land — Swamp Forest', '({T}: Add {B} or {G}.)'],
  ['Squad', '{W}', 'Sorcery', 'Create two 1/1 white Soldier creature tokens.'], ['Knight', '{W}', 'Creature — Knight', '', '2/2'], ['Oak', '{4}{G}', 'Creature — Treefolk', '', '1/6'], ['Speck', '{G}', 'Creature — Insect', '', '1/1'],
  ['Hero', '{1}{W}', 'Legendary Creature — Human', '', '2/2'], ['Zap', '{R}', 'Instant', 'Zap deals 3 damage to target creature.'], ['Rune', '{W}', 'Enchantment', ''], ['Mend', '{W}', 'Sorcery', 'You gain 3 life.'],
  ['Imp', '{2}{B}', 'Creature — Demon', 'Flying', '2/2', ['Flying']], ['Boom', '{4}{R}', 'Sorcery', 'Boom deals 2 damage to each opponent.'], ['Trinket', '{0}', 'Artifact', ''], ['Bond', '{W}', 'Instant', 'Tap target creature.'], ['Walk', '{G}', 'Kindred Instant — Elf', 'You gain 1 life.'],
  ['Digger', '{1}{B}', 'Sorcery', 'Mill four cards.'], ['Crackle', '{X}{R}', 'Sorcery', 'Crackle deals X damage to each opponent.'], ['Altar', '{1}', 'Artifact', 'Sacrifice a creature: You gain 1 life.'],
]);
// the plain cards the tests play with are in every deck
const start = (cards, opts) => begin([...cards, 'Rock', 'Oops', 'Bulk', 'Giant', 'Knight', 'Study', 'Leech', 'Nope', 'Golem', 'Isle', 'Mount', 'Bog', 'Wood', 'Plains', 'Arch', 'Dual', 'Crag', 'Squad', 'Hero', 'Oak', 'Speck', 'Zap', 'Rune', 'Mend', 'Imp', 'Boom', 'Trinket', 'Bond', 'Walk', 'Digger', 'Crackle', 'Altar', 'Aegis', 'Rex'], opts);
const hand = (x, p) => x.mine(p, 'hand').length;
const act = (x, p, a) => { x.g.act(p.id, a); x.s(); };
// the top cards of a library, in order (several of the same name too)
const stack = (x, p, ...ns) => { const lib = x.mine(p, 'library'), used = []; for (const n of ns) { const u = lib.find((v) => x.g.cardName(x.o(v)) === n && !used.includes(v)); if (u) used.push(u); } lib.splice(0, lib.length, ...used, ...lib.filter((u) => !used.includes(u))); };
const cardIn = (x, p, z, n) => x.mine(p, z).find((u) => x.g.cardName(x.o(u)) === n);
const has = (x, u, k) => x.ch(u).keywords.has(k);
const pt = (x, u) => [x.ch(u).power, x.ch(u).toughness];
const face = (x, p, u) => castableFor(x.g, p.id)[u]?.[0];
// on the stack and not resolved yet
const put = (x, p, n, extra = {}) => { const uid = extra.uid || x.toHand(x.g, p.id, n); x.g.act(p.id, { type: 'cast', ...extra, uid }); return x.g.zones.stack.at(-1); };
const answerAll = (x, f = (c) => c.options.slice(0, c.min).map((o) => o.value)) => { for (let i = 0; i < 14 && x.g.choices.length; i++) x.say(...f(x.g.choices[0])); };
const myTurn = (x, p) => { do nextTurn(x); while (x.g.turn.active !== p.id); step(x, 'main1'); };
const ask = (x) => x.g.choices[0];
const asksMay = (x, p) => act(x, p, { type: 'stops', may: true }); // ask even a plain "you may"
// to the next upkeep or end step of `p`, with what it asks still open
const upTo = (x, p, st) => { for (let i = 0; i < 80 && !(x.g.turn.active === p.id && x.g.turn.step === st) && !x.g.choices.length; i++) { while (x.g.turn.step === 'cleanup' && x.mine({ id: x.g.turn.active }, 'hand').length > 7) x.g.act(x.g.turn.active, { type: 'move', uid: x.mine({ id: x.g.turn.active }, 'hand')[0], to: 'graveyard', free: true }); if (!x.g.priority) x.g.act(x.g.turn.active, { type: 'nextStep' }); x.s(); } };

test('every one of them runs fully', () => {
  for (const [n] of REAL) assert.equal(scriptStatus(db.named(n)), 'full', n);
  for (const n of Object.keys(WIDEN10_SCRIPTS)) assert.ok(REAL.some((r) => r[0] === n), `${n} is tested here`);
});

// ---- creatures ----
test('Charming Prince: scry, life, or a creature of yours away until the end step', () => {
  const x = start(['Charming Prince']), { a, b } = x, k = x.on(a, 'Knight');
  x.play(a, 'Charming Prince'); x.say('1'); assert.equal(life(x, a), 23);
  x.play(a, 'Charming Prince'); x.say('2'); if (ask(x)) x.say(k); assert.equal(field(x, a, 'Knight').length, 0); step(x, 'end'); assert.equal(field(x, a, 'Knight').length, 1); assert.notEqual(field(x, a, 'Knight')[0], k); assert.ok(b);
});
test('Ondu Spiritdancer: a copy of an enchantment, once each turn', () => {
  const x = start(['Ondu Spiritdancer']), { a } = x; x.on(a, 'Ondu Spiritdancer'); asksMay(x, a);
  x.play(a, 'Rune'); x.say('no'); const before = field(x, a, 'Rune').length;
  x.play(a, 'Rune'); x.say('yes'); assert.equal(field(x, a, 'Rune').length, before + 2);
  x.play(a, 'Rune'); assert.equal(ask(x), undefined); assert.equal(field(x, a, 'Rune').length, before + 3);
});
test('Anticausal Vestige: leaving draws a card and puts a cheap enough permanent down, tapped; it warps', () => {
  const x = start(['Anticausal Vestige'], { lands: 5 }), { a } = x, u = x.on(a, 'Anticausal Vestige'), g = x.toHand(x.g, a.id, 'Giant'), rock = x.toHand(x.g, a.id, 'Rock'), dear = x.toHand(x.g, a.id, 'Anticausal Vestige'), h = hand(x, a);
  kill(x, a, u); assert.equal(hand(x, a), h + 1); assert.ok(ask(x).options.some((o) => o.value === g)); assert.ok(!ask(x).options.some((o) => o.value === dear));
  x.say(rock); assert.equal(x.o(field(x, a, 'Rock')[0]).tapped, true); assert.equal(face(x, a, dear).alts.find((q) => q.alt === 'warp').cost, '{4}');
});
test('Overlord of the Hauntwoods: impending until its time runs out; Everywhere is every basic', () => {
  const x = start(['Overlord of the Hauntwoods']), { a } = x, u = x.toHand(x.g, a.id, 'Overlord of the Hauntwoods');
  x.play(a, 'Overlord of the Hauntwoods', { uid: u, alt: 'impending' });
  const o = field(x, a, 'Overlord of the Hauntwoods')[0]; assert.equal(x.o(o).counters.time, 4); assert.equal(x.ch(o).creature, false); assert.doesNotMatch(x.ch(o).type, /Creature/);
  const t = toks(x, 'Everywhere')[0]; assert.equal(t.tapped, true); assert.deepEqual(manaAbilitiesOf(x.g, t).flatMap((m) => m.choices.flat()).sort(), ['B', 'G', 'R', 'U', 'W']);
  step(x, 'end'); assert.equal(x.o(o).counters.time, 3); for (let i = 0; i < 3; i++) { myTurn(x, a); step(x, 'end'); }
  assert.equal(x.o(o).counters.time, undefined); assert.equal(x.ch(o).creature, true); assert.deepEqual(pt(x, o), [6, 5]);
  myTurn(x, a); x.attack(a, [o], x.b); assert.equal(toks(x, 'Everywhere').length, 2);
  const y = start(['Overlord of the Hauntwoods']); y.play(y.a, 'Overlord of the Hauntwoods'); assert.equal(y.ch(field(y, y.a, 'Overlord of the Hauntwoods')[0]).creature, true); // cast for its own cost
});
test('Colossal Grave-Reaver: mills three, and one of the creatures milled together comes back', () => {
  const x = start(['Colossal Grave-Reaver']), { a } = x; stack(x, a, 'Bear', 'Knight', 'Study'); x.play(a, 'Colossal Grave-Reaver');
  assert.equal(ask(x).options.length, 2); x.say(cardIn(x, a, 'graveyard', 'Knight')); assert.equal(field(x, a, 'Knight').length, 1); assert.equal(field(x, a, 'Bear').length, 0);
  x.dead(a, 'Bear'); assert.equal(ask(x), undefined); // from a hand, not the library
});
test('Jarad: grows with the graveyard, drains for a sacrifice, comes back for a Swamp and a Forest', () => {
  const x = start(['Jarad, Golgari Lich Lord']), { a, b } = x, u = x.on(a, 'Jarad, Golgari Lich Lord'), g = x.on(a, 'Giant'); assert.deepEqual(pt(x, u), [2, 2]);
  use(x, a, u, /loses life/, { sacrifice: g }); assert.equal(life(x, b), 15); assert.deepEqual(pt(x, u), [3, 3]);
  kill(x, a, u); const y = cardIn(x, a, 'graveyard', 'Jarad, Golgari Lich Lord'), s = x.on(a, 'Bog'), s2 = x.on(a, 'Bog'); assert.equal(x.g.stateFor(a.id).mana.abilities[y].at(-1).ok, false);
  const crag = x.on(a, 'Crag'), i = x.g.stateFor(a.id).mana.abilities[y].find((q) => /Swamp and a Forest/.test(q.text)); assert.equal(i.ok, true);
  stops(x, () => act(x, a, { type: 'activate', uid: y, index: i.index, sacrifice: [s, s2] }), /sacrifice/);
  act(x, a, { type: 'activate', uid: y, index: i.index, sacrifice: [crag, s] }); assert.ok(names(x, a, 'hand').includes('Jarad, Golgari Lich Lord')); assert.equal(x.o(crag), undefined);
});
test('Delina: a d20 for each attacking copy; from 15 on, again', () => {
  const x = start(['Delina, Wild Mage', 'Hero']), { a, b } = x, u = x.on(a, 'Delina, Wild Mage'), h = x.on(a, 'Hero'); x.on(b, 'Hero');
  x.attack(a, [u], b); if (ask(x)) x.say(h);
  let n = 1; while (ask(x)) { assert.ok(x.g.lastRoll.result >= 15); x.say('yes'); n++; }
  assert.ok(x.g.lastRoll.result < 15); const t = toks(x, 'Hero'); assert.equal(t.length, n); assert.ok(t.every((o) => o.tapped && o.attacking === b.id && !/Legendary/.test(x.ch(o.uid).type)));
  x.hit(); assert.equal(life(x, b), 20 - 3 - 2 * n); step(x, 'main2'); assert.equal(toks(x, 'Hero').length, 0);
});
test('Korvold: feeds on another permanent, grows and draws', () => {
  const x = start(['Korvold, Fae-Cursed King']), { a, b } = x, r = x.on(a, 'Rock'); x.play(a, 'Korvold, Fae-Cursed King'); const h = hand(x, a); assert.ok(ask(x)); x.say(r);
  const u = field(x, a, 'Korvold, Fae-Cursed King')[0]; assert.equal(x.plus(u), 1); assert.equal(hand(x, a), h + 1); assert.ok(b); x.o(u).summoningSick = false; x.attack(a, [u], b); assert.ok(!ask(x).options.some((o) => o.value === u)); answerAll(x); assert.equal(x.plus(u), 2);
});
test('Ghalta and Mavren: a big Dinosaur or a crowd of Vampires', () => {
  const x = start(['Ghalta and Mavren']), { a, b } = x, u = x.on(a, 'Ghalta and Mavren'), g = x.on(a, 'Giant'), k = x.on(a, 'Knight');
  x.attack(a, [u, g, k], b); x.say('0'); const t = toks(x, 'Dinosaur')[0]; assert.deepEqual(pt(x, t.uid), [5, 5]); assert.equal(t.attacking, b.id); assert.equal(t.tapped, true); assert.ok(has(x, t.uid, 'trample'));
  const y = start(['Ghalta and Mavren']), v = y.on(y.a, 'Ghalta and Mavren'), m = y.on(y.a, 'Knight'); y.on(y.a, 'Giant'); y.attack(y.a, [v, m], y.b); y.say('1'); assert.equal(toks(y, 'Vampire').length, 1); assert.ok(has(y, toks(y, 'Vampire')[0].uid, 'lifelink'));
});
test('Gala Greeters: each choice once a turn', () => {
  const x = start(['Gala Greeters']), { a } = x, u = x.on(a, 'Gala Greeters');
  x.play(a, 'Bear'); x.say('1'); assert.equal(toks(x, 'Treasure')[0].tapped, true); x.play(a, 'Bear'); assert.deepEqual(ask(x).options.map((o) => o.value), ['0', '2']); x.say('0'); assert.equal(x.plus(u), 1);
  x.play(a, 'Bear'); assert.equal(life(x, a), 22); x.play(a, 'Bear'); assert.equal(ask(x), undefined); assert.equal(life(x, a), 22);
});
test('Containment Construct: a discarded card may be played this turn', () => {
  const x = start(['Containment Construct']), { a } = x; x.on(a, 'Containment Construct'); for (const u of [...x.mine(a, 'hand')]) act(x, a, { type: 'move', uid: u, to: 'library' });
  const k = x.toHand(x.g, a.id, 'Knight'); x.play(a, 'Oops'); if (ask(x)?.options.some((o) => o.value === k)) x.say(k); if (ask(x)) x.say('yes');
  const u = x.g.zones.exile.find((v) => x.g.cardName(x.o(v)) === 'Knight'); assert.ok(u); act(x, a, { type: 'cast', uid: u }); assert.equal(field(x, a, 'Knight').length, 1);
});
test('Vorinclex, Voice of Hunger: your lands make one more, theirs stay tapped', () => {
  const x = start(['Vorinclex, Voice of Hunger'], { lands: 1 }), { a, b } = x, w = x.on(a, 'Wood'), d = x.on(a, 'Dual'), their = x.on(b, 'Wood'), idle = x.on(b, 'Isle'); x.on(a, 'Vorinclex, Voice of Hunger');
  act(x, a, { type: 'tap', uid: w }); assert.deepEqual(pool(x, a), { G: 2 }); act(x, a, { type: 'tap', uid: d, mana: 'U' }); assert.deepEqual(pool(x, a), { G: 2, U: 2 });
  nextTurn(x); step(x, 'main1'); act(x, b, { type: 'tap', uid: their }); nextTurn(x); myTurn(x, b); assert.equal(x.o(their).tapped, true); assert.equal(x.o(idle).tapped, false); nextTurn(x); myTurn(x, b); assert.equal(x.o(their).tapped, false);
});
test('Ancient Brass Dragon: creature cards worth up to the roll, from any graveyard', () => {
  const x = start(['Ancient Brass Dragon']), { a, b } = x, u = x.on(a, 'Ancient Brass Dragon'), theirs = ['Knight', 'Bear', 'Speck'].map((n) => x.dead(b, n)), giant = x.dead(a, 'Giant');
  x.attack(a, [u], b); x.hit(); const n = x.g.lastRoll.result, c = ask(x); assert.ok(n >= 1 && n <= 20); assert.equal(c.sumMv.max, n); assert.equal(c.options.some((o) => o.value === giant), n >= 5);
  if (n < 8) stops(x, () => x.say(...theirs, giant), /./); // 3 + 5 together are too much
  const pick = theirs.slice(0, Math.min(3, n)); x.say(...pick); assert.deepEqual(['Knight', 'Bear', 'Speck'].map((m) => field(x, a, m).length), [0, 1, 2].map((i) => (i < pick.length ? 1 : 0)));
});
test('Battle Angels of Tyr: hand, lands, life, each only where that player is ahead of everyone', () => {
  const x = start(['Battle Angels of Tyr'], { n: 3 }), { a, b, c } = x, u = x.on(a, 'Battle Angels of Tyr'); for (let i = 0; i < 6; i++) x.toHand(x.g, b.id, 'Bear'); x.on(b, 'Wood');
  x.g.playerById(b.id).life = 40; const h = hand(x, a), l = life(x, a); x.attack(a, [u], b); answerAll(x); x.hit(); answerAll(x); x.hit();
  assert.equal(hand(x, a), h + 1); assert.equal(toks(x, 'Treasure').length, 1); assert.equal(life(x, a), l + 3); assert.ok(c);
});
test('Shigeki: back to the hand for a look at four; channel brings back X cards for X twice', () => {
  const x = start(['Shigeki, Jukai Visionary', 'Hero']), { a } = x, u = x.on(a, 'Shigeki, Jukai Visionary'); stack(x, a, 'Bear', 'Wood', 'Knight', 'Bolt');
  use(x, a, u, /Reveal the top four/); assert.ok(names(x, a, 'hand').includes('Shigeki, Jukai Visionary')); x.say(ask(x).options.find((o) => x.g.cardName(x.o(o.value)) === 'Wood').value); assert.equal(x.o(field(x, a, 'Wood')[0]).tapped, true); assert.deepEqual(names(x, a, 'graveyard').sort(), ['Bear', 'Bolt', 'Knight']);
  myTurn(x, a); const s = cardIn(x, a, 'hand', 'Shigeki, Jukai Visionary'), hero = x.dead(a, 'Hero'), two = ['Bear', 'Knight'].map((n) => cardIn(x, a, 'graveyard', n)), i = x.g.stateFor(a.id).mana.abilities[s].find((q) => /Channel/.test(q.text));
  assert.ok(!i.targets.includes(hero)); act(x, a, { type: 'activate', uid: s, index: i.index, x: 2, targets: two }); assert.ok(['Bear', 'Knight'].every((n) => names(x, a, 'hand').includes(n))); assert.ok(names(x, a, 'graveyard').includes('Shigeki, Jukai Visionary'));
  assert.equal(x.g.zones.battlefield.filter((v) => x.o(v).controller === a.id && x.o(v).tapped).length, 6);
});
test('Aurelia: three attackers draw a card, five hurt your opponents, whoever attacks', () => {
  const x = start(['Aurelia, the Law Above']), { a, b } = x; x.on(a, 'Aurelia, the Law Above'); const k = ['Knight', 'Knight', 'Bear', 'Speck', 'Oak'].map((n) => x.on(a, n));
  let h = hand(x, a); x.attack(a, k.slice(0, 2), b); assert.equal(hand(x, a), h); const y = start(['Aurelia, the Law Above']); y.on(y.a, 'Aurelia, the Law Above'); const m = ['Knight', 'Knight', 'Bear', 'Speck', 'Oak'].map((n) => y.on(y.a, n)); h = hand(y, y.a);
  y.attack(y.a, m, y.b); assert.equal(hand(y, y.a), h + 1); assert.equal(life(y, y.b), 17); assert.equal(life(y, y.a), 23);
  const z = start(['Aurelia, the Law Above']); z.on(z.b, 'Aurelia, the Law Above'); const n = ['Knight', 'Bear', 'Speck'].map((q) => z.on(z.a, q)), hb = hand(z, z.b); z.attack(z.a, n, z.b); assert.equal(hand(z, z.b), hb + 1); assert.equal(life(z, z.a), 20);
});
test('Talion: a spell with the chosen number in its mana value, power or toughness', () => {
  const x = start(['Talion, the Kindly Lord'], { lands: 9 }), { a, b } = x; x.play(a, 'Talion, the Kindly Lord'); assert.equal(ask(x).options.length, 10); x.say('5'); const h = hand(x, a);
  x.play(a, 'Boom'); assert.equal(life(x, b), 18); assert.equal(hand(x, a), h); nextTurn(x); myTurn(x, b); const l = life(x, b), h2 = hand(x, a);
  x.play(b, 'Bear'); assert.equal(life(x, b), l); x.play(b, 'Boom'); assert.equal(life(x, b), l - 2); assert.equal(hand(x, a), h2 + 1);
  nextTurn(x); myTurn(x, b); const h3 = hand(x, a); x.play(b, 'Giant'); assert.equal(life(x, b), l - 4); assert.equal(hand(x, a), h3 + 1); // 5/5 for five: once
});
test('Massacre Girl: everything else shrinks, again for each death', () => {
  const x = start(['Massacre Girl']), { a, b } = x, g = x.on(b, 'Giant'); x.on(b, 'Speck'); x.on(b, 'Knight'); x.on(b, 'Rex'); x.on(a, 'Oak');
  x.play(a, 'Massacre Girl'); // Speck at -1, Knight at -2, Rex (4/3) at -3, Giant after four, Oak (1/6) after five in all is 1/6 with -5
  assert.deepEqual([field(x, b, 'Speck').length, field(x, b, 'Knight').length, field(x, b, 'Rex').length], [0, 0, 0]); assert.deepEqual(pt(x, g), [1, 1]); assert.deepEqual(pt(x, field(x, a, 'Massacre Girl')[0]), [4, 4]);
  kill(x, a, field(x, a, 'Oak')[0]); assert.equal(x.o(g), undefined); assert.equal(field(x, a, 'Massacre Girl').length, 1);
});
test('Tree of Perdition: their life for its toughness', () => {
  const x = start(['Tree of Perdition']), { a, b } = x, u = x.on(a, 'Tree of Perdition'); use(x, a, u, /Exchange/, { targets: [b.id] }); assert.equal(life(x, b), 13); assert.deepEqual(pt(x, u), [0, 20]);
  myTurn(x, a); x.play(a, 'Bulk', { targets: [u] }); use(x, a, u, /Exchange/, { targets: [b.id] }); assert.equal(life(x, b), 22); assert.deepEqual(pt(x, u), [2, 15]);
});
test('Breena: whoever attacks an opponent with more life than another draws, and yours grow', () => {
  const x = start(['Breena, the Demagogue'], { n: 3 }), { a, b, c } = x; x.on(a, 'Breena, the Demagogue'); const k = x.on(a, 'Knight'); x.g.playerById(b.id).life = 30; let h = hand(x, a);
  x.attack(a, [k], b); x.say(k); assert.equal(hand(x, a), h + 1); assert.equal(x.plus(k), 2);
  const y = start(['Breena, the Demagogue'], { n: 3 }); y.on(y.a, 'Breena, the Demagogue'); const m = y.on(y.a, 'Knight'); h = hand(y, y.a); y.attack(y.a, [m], y.b); assert.equal(ask(y), undefined); assert.equal(hand(y, y.a), h); assert.ok(c); // level: no more than another
  const z = start(['Breena, the Demagogue'], { n: 3 }); z.on(z.b, 'Breena, the Demagogue'); const q = z.on(z.a, 'Knight'); z.g.playerById(z.c.id).life = 30; h = hand(z, z.a); z.attack(z.a, [q], z.c); answerAll(z); assert.equal(hand(z, z.a), h + 1); // the attacker is Breena's opponent too, and has less
});
test('Claim Jumper: a Plains, and another while they are still ahead', () => {
  const x = start(['Claim Jumper']), { a, b } = x; for (let i = 0; i < 3; i++) x.on(b, 'Wood'); const n = field(x, a, 'Plains').length; x.play(a, 'Claim Jumper'); answerAll(x, (c) => [c.options.find((o) => o.label === 'Plains' || o.value === 'yes')?.value ?? c.options[0].value]);
  assert.equal(field(x, a, 'Plains').length, n + 2); assert.ok(field(x, a, 'Plains').every((u) => x.o(u).tapped));
  const y = start(['Claim Jumper']); y.on(y.b, 'Wood'); y.play(y.a, 'Claim Jumper'); answerAll(y, (c) => [c.options.find((o) => o.label === 'Plains' || o.value === 'yes')?.value ?? c.options[0].value]); assert.equal(field(y, y.a, 'Plains').length, 1);
  const z = start(['Claim Jumper']); z.play(z.a, 'Claim Jumper'); assert.equal(ask(z), undefined); assert.equal(field(z, z.a, 'Plains').length, 0);
});
test('Juri: grows with what you sacrifice, and hits as it dies', () => {
  const x = start(['Juri, Master of the Revue']), { a, b } = x, u = x.on(a, 'Juri, Master of the Revue'), alt = x.on(a, 'Altar'), k = x.on(a, 'Bear'); use(x, a, alt, /Sacrifice a creature/, { sacrifice: k }); assert.equal(x.plus(u), 1);
  kill(x, a, u); x.say(b.id); assert.equal(life(x, b), 18);
});
test('Patrolling Peacemaker: two counters, and one more for each crime of an opponent', () => {
  const x = start(['Patrolling Peacemaker']), { a, b } = x, u = x.on(b, 'Patrolling Peacemaker'); assert.equal(x.plus(u), 2); x.play(a, 'Bolt', { targets: [b.id] }); if (ask(x)) x.say(u); assert.equal(x.plus(u), 3);
  x.play(a, 'Bulk', { targets: [x.on(a, 'Bear')] }); assert.equal(ask(x), undefined); assert.equal(x.plus(u), 3);
});
test('Razaketh: two life and a creature for any card', () => {
  const x = start(['Razaketh, the Foulblooded']), { a } = x, u = x.on(a, 'Razaketh, the Foulblooded'), k = x.on(a, 'Bear'); use(x, a, u, /Pay 2 life/, { sacrifice: k }); assert.equal(life(x, a), 18); x.say(cardIn(x, a, 'library', 'Zap')); assert.ok(names(x, a, 'hand').includes('Zap')); assert.equal(field(x, a, 'Bear').length, 0);
});

// ---- Sagas ----
test('Summon: Fenrir: a land, a bigger creature, a card for the greatest power', () => {
  const x = start(['Summon: Fenrir']), { a, b } = x; x.play(a, 'Summon: Fenrir'); x.say(cardIn(x, a, 'library', 'Wood')); assert.equal(x.o(field(x, a, 'Wood')[0]).tapped, true); const u = field(x, a, 'Summon: Fenrir')[0]; assert.deepEqual(pt(x, u), [3, 2]);
  myTurn(x, a); assert.equal(x.o(u).counters.lore, 2); x.play(a, 'Bear'); x.play(a, 'Bear'); assert.deepEqual(field(x, a, 'Bear').map((v) => x.plus(v)).sort(), [0, 1]);
  const l = x.mine(a, 'library').length; myTurn(x, a); assert.equal(x.mine(a, 'library').length, l - 2); assert.equal(x.o(u), undefined); assert.ok(b);
});
test('Summon: Titan: five milled, the lands back, a creature as big as your lands', () => {
  const x = start(['Summon: Titan']), { a } = x; stack(x, a, 'Wood', 'Isle', 'Bear', 'Bolt', 'Knight'); x.play(a, 'Summon: Titan'); assert.equal(x.mine(a, 'graveyard').length, 5); const k = x.on(a, 'Speck');
  myTurn(x, a); assert.equal(field(x, a, 'Wood').length, 1); assert.equal(x.o(field(x, a, 'Isle')[0]).tapped, true); assert.equal(x.mine(a, 'graveyard').length, 3);
  myTurn(x, a); if (ask(x)) x.say(k); assert.deepEqual(pt(x, k), [11, 11]); assert.ok(has(x, k, 'trample')); nextTurn(x); assert.deepEqual(pt(x, k), [1, 1]);
});

// ---- artifacts ----
test('Wedding Ring: both hold one, and share draws and life in the other’s turn', () => {
  const x = start(['Wedding Ring']), { a, b } = x; x.play(a, 'Wedding Ring'); if (ask(x)) x.say(b.id); assert.equal(field(x, b, 'Wedding Ring').length, 1); assert.equal(field(x, a, 'Wedding Ring').length, 1);
  let hb = hand(x, b); x.play(a, 'Study'); assert.equal(hand(x, b), hb + 2); x.play(a, 'Mend'); assert.equal(life(x, b), 23); assert.equal(life(x, a), 23);
  const y = start(['Wedding Ring']); y.on(y.a, 'Wedding Ring'); assert.equal(field(y, y.b, 'Wedding Ring').length, 0); hb = hand(y, y.b); y.play(y.a, 'Study'); assert.equal(hand(y, y.b), hb); // not cast: no pair
});
test('Lithoform Engine: an ability, a spell and a permanent spell copied', () => {
  const x = start(['Lithoform Engine']), { a, b } = x, u = x.on(a, 'Lithoform Engine'), idx = (re) => x.g.stateFor(a.id).mana.abilities[u].find((q) => re.test(q.text)).index;
  let s = put(x, a, 'Bolt', { targets: [b.id] }); act(x, a, { type: 'activate', uid: u, index: idx(/instant or sorcery/), targets: [s] }); answerAll(x, (c) => [c.options.find((o) => o.value === 'no' || o.value === 'keep')?.value ?? c.options[0].value]); assert.equal(life(x, b), 14);
  myTurn(x, a); s = put(x, a, 'Knight'); act(x, a, { type: 'activate', uid: u, index: idx(/permanent spell/), targets: [s] }); assert.equal(field(x, a, 'Knight').length, 2); assert.equal(toks(x, 'Knight').length, 1);
  myTurn(x, a); const alt = x.on(a, 'Altar'), k = field(x, a, 'Knight')[0], l = life(x, a); x.g.act(a.id, { type: 'activate', uid: alt, index: 0, sacrifice: k }); act(x, a, { type: 'activate', uid: u, index: idx(/triggered ability/), targets: [x.g.zones.stack.at(-1)] }); answerAll(x); assert.equal(life(x, a), l + 2);
});
test('Nyx Lotus: tapped at first, then your devotion', () => {
  const x = start(['Nyx Lotus']), { a } = x, u = x.on(a, 'Nyx Lotus'); assert.equal(x.o(u).tapped, true); x.on(a, 'Rex'); x.on(a, 'Speck'); x.on(a, 'Speck'); myTurn(x, a); use(x, a, u, /devotion/); if (ask(x)) x.say('G'); assert.equal(pool(x, a).G, 3);
});

// ---- enchantments and lands ----
test('Skrelv’s Hive: a Mite each upkeep; lifelink for toxic creatures once an opponent has three poison', () => {
  const x = start(["Skrelv's Hive"]), { a, b } = x; x.on(a, "Skrelv's Hive"); const k = x.on(a, 'Knight'); myTurn(x, a); assert.equal(life(x, a), 19); const t = toks(x, 'Phyrexian Mite')[0].uid; assert.equal(has(x, t, 'lifelink'), false);
  x.o(t).summoningSick = false; x.attack(a, [t], b); x.hit(); assert.equal(x.g.playerById(b.id).poison, 1); x.g.playerById(b.id).poison = 3; x.play(a, 'Bear');
  assert.equal(has(x, t, 'lifelink'), true); assert.equal(has(x, k, 'lifelink'), false);
});
test('Brave the Sands: vigilance, and one creature blocks two attackers', () => {
  const x = start(['Brave the Sands']), { a, b } = x; x.on(b, 'Brave the Sands'); const g = x.on(b, 'Oak'), k = ['Knight', 'Bear', 'Speck'].map((n) => x.on(a, n)); assert.ok(has(x, g, 'vigilance')); assert.ok(!has(x, k[0], 'vigilance'));
  x.attack(a, k, b); while (x.g.turn.step !== 'blockers') { if (!x.g.priority) x.g.act(a.id, { type: 'nextStep' }); x.s(); }
  x.g.act(b.id, { type: 'block', uid: g, attacker: k[0] }); x.g.act(b.id, { type: 'block', uid: g, attacker: k[1] }); x.g.act(b.id, { type: 'declareBlockers' }); x.s(); x.hit();
  assert.equal(life(x, b), 19); assert.equal(x.o(g).damage, 4); // 2 and 2 hit the Oak, the Speck got through
});
test('Extravagant Replication: a copy of another nonland permanent each upkeep', () => {
  const x = start(['Extravagant Replication']), { a } = x; x.on(a, 'Extravagant Replication'); const g = x.on(a, 'Giant'); nextTurn(x); upTo(x, a, 'upkeep'); if (ask(x)) x.say(g); assert.equal(field(x, a, 'Giant').length, 2); assert.equal(toks(x, 'Giant').length, 1);
});
test('Song of the Dryads: a colorless Forest land with nothing else', () => {
  const x = start(['Song of the Dryads', 'Hero']), { a, b } = x, u = x.on(b, 'Imp'), h = x.on(b, 'Hero'); x.play(a, 'Song of the Dryads', { targets: [u] }); x.play(a, 'Song of the Dryads', { targets: [h] });
  const c = x.ch(u); assert.match(c.type, /Land/); assert.match(c.type, /Forest/); assert.doesNotMatch(c.type, /Creature|Demon/); assert.equal(c.creature, false); assert.deepEqual([...c.colors], []); assert.equal(has(x, u, 'flying'), false); assert.match(x.ch(h).type, /Legendary/);
  myTurn(x, b); act(x, b, { type: 'tap', uid: u, mana: 'G' }); assert.deepEqual(pool(x, b), { G: 1 });
});
test('Mana Reflection: twice as much from any permanent, and it pays', () => {
  const x = start(['Mana Reflection'], { lands: 1 }), { a } = x, w = x.on(a, 'Wood'), r = x.on(a, 'Rock'); x.on(a, 'Mana Reflection'); act(x, a, { type: 'tap', uid: w }); act(x, a, { type: 'tap', uid: r, mana: 'C' }); assert.deepEqual(pool(x, a), { G: 2, C: 2 });
  const y = start(['Mana Reflection'], { lands: 1 }); y.on(y.a, 'Mana Reflection'); y.on(y.a, 'Mount'); y.on(y.a, 'Mount'); y.play(y.a, 'Boom'); assert.equal(life(y, y.b), 18); // six from three lands
  const z = start(['Mana Reflection'], { lands: 0 }); z.on(z.a, 'Mana Reflection'); z.on(z.a, 'Mana Reflection'); const v = z.on(z.a, 'Wood'); act(z, z.a, { type: 'tap', uid: v }); assert.deepEqual(pool(z, z.a), { G: 4 });
});
test('Great Hall of the Citadel: two of any colours, for legendary spells alone', () => {
  const x = start(['Great Hall of the Citadel', 'Hero'], { lands: 0 }), { a } = x; x.on(a, 'Great Hall of the Citadel'); x.on(a, 'Arch'); const h = x.toHand(x.g, a.id, 'Hero'), k = x.toHand(x.g, a.id, 'Knight'); // {1}{W}, and {W}
  assert.ok(face(x, a, h)?.ok ?? face(x, a, h)); stops(x, () => x.play(a, 'Knight', { uid: k }), /mana/i); x.play(a, 'Hero', { uid: h }); assert.equal(field(x, a, 'Hero').length, 1);
  assert.ok(manaSources(x.g, a.id));
});

// ---- instants and sorceries ----
test('Hit the Mother Lode: discover 10, and Treasures for the difference', () => {
  const x = start(['Hit the Mother Lode']), { a } = x; stack(x, a, 'Wood', 'Giant'); const all = () => field(x, a, 'Giant').length + names(x, a, 'hand').filter((n) => n === 'Giant').length, had = all(); x.play(a, 'Hit the Mother Lode'); answerAll(x, (c) => [c.options.find((o) => /cast|yes/i.test(o.label || o.value))?.value ?? c.options[0].value]);
  assert.equal(toks(x, 'Treasure').length, 5); assert.ok(toks(x, 'Treasure').every((o) => o.tapped)); assert.equal(all(), had + 1);
});
test('Insurrection: every creature, untapped and hasty, for the turn', () => {
  const x = start(['Insurrection']), { a, b } = x, g = x.on(b, 'Giant'), k = x.on(a, 'Knight'); x.o(g).tapped = true; x.play(a, 'Insurrection'); assert.equal(x.o(g).controller, a.id); assert.equal(x.o(g).tapped, false); assert.ok(has(x, g, 'haste') && has(x, k, 'haste'));
  x.attack(a, [g, k], b); x.hit(); assert.equal(life(x, b), 13); nextTurn(x); assert.equal(x.o(g).controller, b.id);
});
test('Scheming Symmetry: each of two players puts a card of their choice on top', () => {
  const x = start(['Scheming Symmetry']), { a, b } = x; x.play(a, 'Scheming Symmetry', { targets: [a.id, b.id] }); const want = { [a.id]: 'Giant', [b.id]: 'Knight' };
  for (let i = 0; i < 2; i++) { const c = ask(x); x.say(x.mine({ id: c.pid }, 'library').find((u) => x.g.cardName(x.o(u)) === want[c.pid])); }
  assert.equal(names(x, a, 'library')[0], 'Giant'); assert.equal(names(x, b, 'library')[0], 'Knight');
});
test('Seize the Spotlight: fame lends a creature, fortune a card and a Treasure', () => {
  const x = start(['Seize the Spotlight'], { n: 3 }), { a, b, c } = x, g = x.on(b, 'Giant'); const s = x.toHand(x.g, a.id, 'Seize the Spotlight'), h = hand(x, a); x.play(a, 'Seize the Spotlight', { uid: s }); x.say(ask(x).options.find((o) => /fame/i.test(o.label)).value); x.say(ask(x).options.find((o) => /fortune/i.test(o.label)).value); if (ask(x)) x.say(g);
  assert.equal(x.o(g).controller, a.id); assert.ok(has(x, g, 'haste')); assert.equal(hand(x, a), h); assert.equal(toks(x, 'Treasure').length, 1); nextTurn(x); assert.equal(x.o(g).controller, b.id); assert.ok(c);
});
test('Blue Sun’s Zenith: X cards, and back into the library', () => {
  const x = start(["Blue Sun's Zenith"]), { a, b } = x, h = hand(x, b); x.play(a, "Blue Sun's Zenith", { x: 3, targets: [b.id] }); assert.equal(hand(x, b), h + 3); assert.equal(names(x, a, 'graveyard').length, 0); assert.ok(names(x, a, 'library').includes("Blue Sun's Zenith"));
});
test('White Sun’s Twilight: X life and Mites; from five on, nothing else lives', () => {
  const x = start(["White Sun's Twilight"], { lands: 12 }), { a, b } = x, g = x.on(b, 'Giant'); x.play(a, "White Sun's Twilight", { x: 3 }); assert.equal(life(x, a), 23); assert.equal(toks(x, 'Phyrexian Mite').length, 3); assert.ok(x.o(g));
  myTurn(x, a); x.play(a, "White Sun's Twilight", { x: 5 }); assert.equal(life(x, a), 28); assert.equal(x.o(g), undefined); assert.equal(toks(x, 'Phyrexian Mite').length, 5); assert.equal(db.named("White Sun's Twilight").name, "White Sun's Twilight");
});
test('Gift of the Viper: three counters, and it untaps', () => {
  const x = start(['Gift of the Viper']), { a } = x, k = x.on(a, 'Knight'); x.o(k).tapped = true; x.play(a, 'Gift of the Viper', { targets: [k] }); assert.deepEqual(pt(x, k), [3, 3]); assert.ok(has(x, k, 'reach') && has(x, k, 'deathtouch')); assert.equal(x.o(k).tapped, false);
});
test('Season of Gathering: five pawprints of modes, some twice', () => {
  const x = start(['Season of Gathering'], { lands: 14 }), { a, b } = x, k = x.on(a, 'Knight'); x.on(b, 'Trinket'); x.on(b, 'Rune'); const u = x.toHand(x.g, a.id, 'Season of Gathering'); let h = hand(x, a);
  stops(x, () => x.g.act(a.id, { type: 'cast', uid: u, modes: [2, 2] }), /./); act(x, a, { type: 'cast', uid: u, modes: [0, 0, 2] }); for (let i = 0; i < 2 && ask(x); i++) x.say(k); assert.equal(x.plus(k), 2); assert.ok(has(x, k, 'trample') && has(x, k, 'vigilance')); assert.equal(hand(x, a), h - 1 + 4);
  h = hand(x, a); x.play(a, 'Season of Gathering', { modes: [1, 1, 0] }); x.say(ask(x).options.find((o) => /artifact/i.test(o.label)).value); x.say(ask(x).options.find((o) => /enchantment/i.test(o.label)).value); if (ask(x)) x.say(k); assert.equal(field(x, b, 'Trinket').length + field(x, b, 'Rune').length, 0);
});
test('Demonic Counsel: a Demon, or with delirium anything', () => {
  const x = start(['Demonic Counsel']), { a } = x; x.play(a, 'Demonic Counsel'); assert.ok(ask(x).options.every((o) => x.g.cardName(x.o(o.value)) === 'Imp')); x.say(ask(x).options[0].value); assert.ok(names(x, a, 'hand').includes('Imp')); assert.equal(ask(x), undefined);
  for (const n of ['Bear', 'Rock', 'Bolt', 'Rune']) x.dead(a, n); x.play(a, 'Demonic Counsel'); x.say(cardIn(x, a, 'library', 'Giant')); assert.ok(names(x, a, 'hand').includes('Giant')); assert.equal(ask(x), undefined);
});
test('Circuitous Route: basics and Gates', () => {
  const x = start(['Circuitous Route']), { a } = x; x.play(a, 'Circuitous Route'); const c = ask(x); assert.ok(!c.options.some((o) => x.g.cardName(x.o(o.value)) === 'Rainbow')); x.say(cardIn(x, a, 'library', 'Arch'), cardIn(x, a, 'library', 'Wood')); assert.equal(x.o(field(x, a, 'Arch')[0]).tapped, true); assert.equal(field(x, a, 'Wood').length, 1);
});
test('The Last Agni Kai: the excess becomes red mana that stays', () => {
  const x = start(['The Last Agni Kai']), { a, b } = x, g = x.on(a, 'Giant'), k = x.on(b, 'Knight'); x.play(a, 'The Last Agni Kai', { targets: [g, k] }); assert.equal(x.o(k), undefined); assert.equal(x.o(g).damage, 2); assert.deepEqual(pool(x, a), { R: 3 }); step(x, 'main2'); assert.deepEqual(pool(x, a), { R: 3 }); nextTurn(x); assert.deepEqual(pool(x, a), {});
});

// ---- Emrakul: the turn someone else plays ----
const emrakul = (opts) => { const x = start(['Emrakul, the Promised End', 'Hero'], { lands: 13, ...opts }); return x; };
test('Emrakul: cheaper for the types in the graveyard, and the next turn of that player is yours, then they get another', () => {
  const x = emrakul(), { a, b, g } = x; x.dead(a, 'Bolt'); x.dead(a, 'Bear'); const u = x.toHand(g, a.id, 'Emrakul, the Promised End'); const k = x.on(b, 'Knight'), bolt = x.toHand(g, b.id, 'Bolt'), mine = x.toHand(g, a.id, 'Giant');
  assert.match(JSON.stringify(face(x, a, u)), /\{11\}/); x.play(a, 'Emrakul, the Promised End', { uid: u }); if (ask(x)) x.say(b.id); assert.equal(g.driver, undefined);
  nextTurn(x); for (let i = 0; i < 6 && g.turn.step !== 'main1'; i++) { if (!g.priority) g.act(a.id, { type: 'nextStep' }); x.s(); }
  assert.equal(g.turn.active, b.id); const v = g.stateFor(a.id), w = g.stateFor(b.id); assert.equal(v.you, b.id); assert.equal(v.driver.mine, true); assert.equal(w.you, b.id); assert.equal(w.driver.mine, false);
  assert.ok(v.zones.byPlayer[b.id].hand.includes(bolt) && v.objects[bolt].card); assert.ok(v.zones.byPlayer[a.id].hand.includes(mine) && v.objects[mine].card); assert.ok(!w.objects[mine]?.card);
  stops(x, () => g.act(b.id, { type: 'cast', uid: bolt, targets: [a.id] }), /controls you/); g.act(b.id, { type: 'chat', text: 'help' });
  act(x, a, { type: 'cast', uid: bolt, targets: [b.id] }); assert.equal(life(x, b), 17); assert.equal(life(x, a), 20); // their own Bolt at their own face
  stops(x, () => g.act(a.id, { type: 'cast', uid: mine }), /./); // a's own cards aren't b's to cast
  act(x, a, { type: 'nextStep', to: 'attackers' }); act(x, a, { type: 'attack', uid: k, target: a.id }); act(x, a, { type: 'declareAttackers' }); while (g.turn.step !== 'blockers') { if (!g.priority) g.act(a.id, { type: 'nextStep' }); x.s(); }
  assert.equal(g.stateFor(a.id).you, a.id); const e = field(x, a, 'Emrakul, the Promised End')[0]; g.act(a.id, { type: 'block', uid: e, attacker: k }); g.act(a.id, { type: 'declareBlockers' }); x.s(); while (g.turn.step !== 'main2') { if (!g.priority) g.act(a.id, { type: 'nextStep' }); x.s(); } assert.equal(x.o(k), undefined); // a blocks for itself
  const n = g.turn.number; for (let i = 0; i < 60 && g.turn.number === n; i++) { while (g.turn.step === 'cleanup' && hand(x, b) > 7) g.act(a.id, { type: 'move', uid: x.mine(b, 'hand')[0], to: 'graveyard' }); if (!g.priority) g.act(a.id, { type: g.turn.step === 'cleanup' ? 'endTurn' : 'nextStep' }); x.s(); }
  assert.equal(g.turn.active, b.id); assert.equal(g.stateFor(a.id).you, a.id); assert.equal(g.stateFor(b.id).driver, undefined); step(x, 'main1'); stops(x, () => g.act(a.id, { type: 'nextStep' }), /./); g.act(b.id, { type: 'nextStep' });
});
test('Emrakul: the controlled player still concedes, and someone who leaves controls nobody', () => {
  const go = () => { const x = emrakul({ n: 3 }); x.play(x.a, 'Emrakul, the Promised End'); x.say(x.b.id); nextTurn(x); assert.equal(x.g.driver.by, x.a.id); return x; };
  const x = go(); x.g.act(x.b.id, { type: 'concede' }); x.s(); assert.ok(x.g.playerById(x.b.id).lost); assert.equal(x.g.turn.active, x.c.id); assert.equal(x.g.stateFor(x.a.id).you, x.a.id);
  const y = go(); y.g.act(y.a.id, { type: 'concede' }); y.s(); assert.equal(y.g.stateFor(y.b.id).driver, undefined); for (let i = 0; i < 6 && y.g.turn.step !== 'main1'; i++) { if (!y.g.priority) y.g.act(y.b.id, { type: 'nextStep' }); y.s(); } assert.equal(y.g.turn.active, y.b.id);
});
test('Emrakul: a bot that controls a turn plays it through to the end, and a controlled bot waits', () => {
  for (const who of ['a', 'b']) {
    const x = emrakul(), { a, b, g } = x; x.play(a, 'Emrakul, the Promised End'); if (ask(x)) x.say(b.id); nextTurn(x); assert.equal(g.driver.pid, b.id); (who === 'a' ? a : b).bot = 'hard';
    if (who === 'b') { assert.equal(decide(g, b.id), null); continue; }
    const n = g.turn.number; for (let i = 0; i < 80 && g.turn.number === n; i++) { const d = decide(g, a.id); if (d) g.act(a.id, d); x.s(); } assert.equal(g.turn.number, n + 1); assert.equal(g.turn.active, b.id); assert.equal(g.driver, undefined);
  }
});
