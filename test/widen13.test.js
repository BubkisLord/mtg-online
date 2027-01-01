// The thirteenth batch of the most-played Commander cards (1 Jan 2027): each card of cards/scripts-widen13.js, with its real text.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { widenTable } from './widen-table.js';
import { twoFaced } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';
import { castableFor, manaAbilitiesOf } from '../server/game/mana.js';
import { drawCards, moveObject } from '../server/game/zones.js';
import { EFFECTS } from '../server/game/effects.js';
import { putCounters } from '../server/game/counters.js';
import { WIDEN13_SCRIPTS } from '../server/cards/scripts-widen13.js';

// [name, cost, type, text, power/toughness, keywords]
const REAL = [
  ["Abundance","{2}{G}{G}","Enchantment","If you would draw a card, you may instead choose land or nonland and reveal cards from the top of your library until you reveal a card of the chosen kind. Put that card into your hand and put all other cards revealed this way on the bottom of your library in any order.","",null],
  ["One with the Multiverse","{6}{U}{U}","Enchantment","You may look at the top card of your library any time.\nYou may play lands and cast spells from the top of your library.\nOnce during each of your turns, you may cast a spell from your hand or the top of your library without paying its mana cost.","",null],
  ["Party Thrasher","{1}{R}","Creature — Lizard Wizard","Noncreature spells you cast from exile have convoke. (Each creature you tap while casting a noncreature spell from exile pays for {1} or one mana of that creature's color.)\nAt the beginning of your first main phase, you may discard a card. If you do, exile the top two cards of your library, then choose one of them. You may play that card this turn.","1/4",null],
  ["Mycosynth Lattice","{6}","Artifact","All permanents are artifacts in addition to their other types.\nAll cards that aren't on the battlefield, spells, and permanents are colorless.\nPlayers may spend mana as though it were mana of any color.","",null],
  ["Bubbling Muck","{B}","Sorcery","Until end of turn, whenever a player taps a Swamp for mana, that player adds an additional {B}.","",null],
  ["Food Chain","{2}{G}","Enchantment","Exile a creature you control: Add X mana of any one color, where X is 1 plus the exiled creature's mana value. Spend this mana only to cast creature spells.","",null],
  ["Resonating Lute","{2}{U}{R}","Artifact","Lands you control have \"{T}: Add two mana of any one color. Spend this mana only to cast instant and sorcery spells.\"\n{T}: Draw a card. Activate only if you have seven or more cards in your hand.","",null],
  ["Temur Battlecrier","{G}{U}{R}","Creature — Orc Ranger","During your turn, spells you cast cost {1} less to cast for each creature you control with power 4 or greater.","4/3",null],
  ["Grafdigger's Cage","{1}","Artifact","Creature cards in graveyards and libraries can't enter the battlefield.\nPlayers can't cast spells from graveyards or libraries.","",null],
  ["Fallen Shinobi","{3}{U}{B}","Creature — Zombie Ninja","Ninjutsu {2}{U}{B} ({2}{U}{B}, Return an unblocked attacker you control to hand: Put this card onto the battlefield from your hand tapped and attacking.)\nWhenever this creature deals combat damage to a player, that player exiles the top two cards of their library. Until end of turn, you may play those cards without paying their mana costs.","5/4",["Ninjutsu"]],
  ["Nashi, Moon Sage's Scion","{1}{B}{B}","Legendary Creature — Rat Ninja","Ninjutsu {3}{B} ({3}{B}, Return an unblocked attacker you control to hand: Put this card onto the battlefield from your hand tapped and attacking.)\nWhenever Nashi deals combat damage to a player, exile the top card of each player's library. Until end of turn, you may play one of those cards. If you cast a spell this way, pay life equal to its mana value rather than paying its mana cost.","3/2",["Ninjutsu"]],
  ["Sunforger","{3}","Artifact — Equipment","Equipped creature gets +4/+0.\n{R}{W}, Unattach this Equipment: Search your library for a red or white instant card with mana value 4 or less and cast that card without paying its mana cost. Then shuffle.\nEquip {3}","",["Equip"]],
  ["Eladamri, Korvecdal","{1}{G}{G}","Legendary Creature — Elf Warrior","You may look at the top card of your library any time.\nYou may cast creature spells from the top of your library.\n{G}, {T}, Tap two untapped creatures you control: Reveal a card from your hand or the top card of your library. If you reveal a creature card this way, put it onto the battlefield. Activate only during your turn.","3/3",null],
  ["Warden of the Grove","{2}{G}","Creature — Hydra","At the beginning of your end step, put a +1/+1 counter on this creature.\nWhenever another nontoken creature you control enters, it endures X, where X is the number of counters on this creature. (Put X +1/+1 counters on the creature that entered or create an X/X white Spirit creature token.)","2/2",["Endure"]],
  ["Winding Constrictor","{B}{G}","Creature — Snake","If one or more counters would be put on an artifact or creature you control, that many plus one of each of those kinds of counters are put on that permanent instead.\nIf you would get one or more counters, you get that many plus one of each of those kinds of counters instead.","2/3",null],
  ["Arixmethes, Slumbering Isle","{2}{G}{U}","Legendary Creature — Kraken","Arixmethes enters tapped with five slumber counters on it.\nAs long as Arixmethes has a slumber counter on it, it's a land. (It's not a creature.)\nWhenever you cast a spell, you may remove a slumber counter from Arixmethes.\n{T}: Add {G}{U}.","12/12",null],
  ["Volatile Stormdrake","{1}{U}","Creature — Drake","Flying, hexproof from activated and triggered abilities\nWhen this creature enters, exchange control of this creature and target creature an opponent controls. If you do, you get {E}{E}{E}{E}, then sacrifice that creature unless you pay an amount of {E} equal to its mana value.","3/2",["Flying","Hexproof from","Hexproof"]],
  ["The Mindskinner","{U}{U}{U}","Legendary Enchantment Creature — Nightmare","The Mindskinner can't be blocked.\nIf a source you control would deal damage to an opponent, prevent that damage and each opponent mills that many cards.","10/1",["Mill"]],
  ["Akiri, Fearless Voyager","{1}{R}{W}","Legendary Creature — Kor Warrior","Whenever you attack a player with one or more equipped creatures, draw a card.\n{W}: You may unattach an Equipment from a creature you control. If you do, tap that creature and it gains indestructible until end of turn.","3/3",null],
  ["Auton Soldier","{4}{U}{U}","Artifact Creature — Alien Soldier","You may have this creature enter as a copy of any creature on the battlefield, except it isn't legendary, is an artifact in addition to its other types, and has myriad. (Whenever it attacks, for each opponent other than defending player, you may create a token copy that's tapped and attacking that player or a planeswalker they control. Exile the tokens at end of combat.)","0/0",null],
  ["Sakashima the Impostor","{2}{U}{U}","Legendary Creature — Human Rogue","You may have Sakashima the Impostor enter as a copy of any creature on the battlefield, except its name is Sakashima the Impostor, it's legendary in addition to its other types, and it has \"{2}{U}{U}: Return Sakashima the Impostor to its owner's hand at the beginning of the next end step.\"","3/1",null],
  ["Likeness Looter","{U}{B}","Creature — Faerie Shapeshifter","Flying\n{T}: Draw a card, then discard a card.\n{X}: This creature becomes a copy of target creature card in your graveyard with mana value X, except it has flying and this ability. Activate only as a sorcery.","1/1",["Flying"]],
  ["Cybermen Squadron","{7}","Artifact Creature — Cyberman","Nonlegendary artifact creatures you control have myriad. (Whenever a creature with myriad attacks, for each opponent other than defending player, you may create a token copy that's tapped and attacking that player or a planeswalker they control. Exile the tokens at end of combat.)","5/5",null],
  ["Dragonfire Blade","{1}","Artifact — Equipment","Equipped creature gets +2/+2 and has hexproof from monocolored.\nEquip {4}. This ability costs {1} less to activate for each color of the creature it targets.","",["Equip"]],
  ["Dance of the Dead","{1}{B}","Enchantment — Aura","Enchant creature card in a graveyard\nWhen this Aura enters, if it's on the battlefield, it loses \"enchant creature card in a graveyard\" and gains \"enchant creature put onto the battlefield with this Aura.\" Put enchanted creature card onto the battlefield tapped under your control and attach this Aura to it. When this Aura leaves the battlefield, that creature's controller sacrifices it.\nEnchanted creature gets +1/+1 and doesn't untap during its controller's untap step.\nAt the beginning of the upkeep of enchanted creature's controller, that player may pay {1}{B}. If the player does, untap that creature.","",["Enchant"]],
  ["Kozilek's Command","{X}{C}{C}","Kindred Instant — Eldrazi","Choose two —\n• Target player creates X 0/1 colorless Eldrazi Spawn creature tokens with \"Sacrifice this token: Add {C}.\"\n• Target player scries X, then draws a card.\n• Exile target creature with mana value X or less.\n• Exile up to X target cards from graveyards.","",["Scry"]],
  ["Dawn Charm","{1}{W}","Instant","Choose one —\n• Prevent all combat damage that would be dealt this turn.\n• Regenerate target creature.\n• Counter target spell that targets you.","",["Regenerate"]],
  ["Everybody Lives!","{1}{W}","Instant","All creatures gain hexproof and indestructible until end of turn. Players gain hexproof until end of turn. Players can't lose life this turn and players can't lose the game or win the game this turn.","",null],
  ["Sudden Spoiling","{1}{B}{B}","Instant","Split second (As long as this spell is on the stack, players can't cast spells or activate abilities that aren't mana abilities.)\nUntil end of turn, creatures target player controls lose all abilities and have base power and toughness 0/2.","",["Split second"]],
];
const TWO = [
  ['transform', ["Sheoldred","{3}{B}{B}","Legendary Creature — Phyrexian Praetor","Menace\nWhen Sheoldred enters, each opponent sacrifices a nontoken creature or planeswalker of their choice.\n{4}{B}: Exile Sheoldred, then return it to the battlefield transformed under its owner's control. Activate only as a sorcery and only if an opponent has eight or more cards in their graveyard.","4/5",["Transform","Menace","Mill"]],
    ["The True Scriptures","","Enchantment — Saga","(As this Saga enters and after your draw step, add a lore counter.)\nI — For each opponent, destroy up to one target creature or planeswalker that player controls.\nII — Each opponent discards three cards, then mills three cards.\nIII — Put all creature cards from all graveyards onto the battlefield under your control. Exile this Saga, then return it to the battlefield (front face up)."]],
  ['transform', ["Ojer Kaslem, Deepest Growth","{3}{G}{G}","Legendary Creature — God","Trample\nWhenever Ojer Kaslem deals combat damage to a player, reveal that many cards from the top of your library. You may put a creature card and/or a land card from among them onto the battlefield. Put the rest on the bottom in a random order.\nWhen Ojer Kaslem dies, return it to the battlefield tapped and transformed under its owner's control.","6/5",["Transform","Trample"]],
    ["Temple of Cultivation","","Land","(Transforms from Ojer Kaslem, Deepest Growth.)\n{T}: Add {G}.\n{2}{G}, {T}: Transform this land. Activate only if you control ten or more permanents and only as a sorcery."]],
  ['transform', ["Thousand Moons Smithy","{2}{W}{W}","Legendary Artifact","When Thousand Moons Smithy enters, create a white Gnome Soldier artifact creature token with \"This token's power and toughness are each equal to the number of artifacts and/or creatures you control.\"\nAt the beginning of your first main phase, you may tap five untapped artifacts and/or creatures you control. If you do, transform Thousand Moons Smithy.","",["Transform"]],
    ["Barracks of the Thousand","","Legendary Artifact Land","(Transforms from Thousand Moons Smithy.)\n{T}: Add {W}.\nWhenever you cast an artifact or creature spell using mana produced by Barracks of the Thousand, create a white Gnome Soldier artifact creature token with \"This token's power and toughness are each equal to the number of artifacts and/or creatures you control.\""]],
];
const { db, start: begin, use, life, toks, field, kill, names, step, nextTurn, pool, stops } = widenTable([...REAL, ...TWO.map(([layout, f, k], i) => twoFaced(layout, f, k, 900 + i))], [
  ['Isle', '', 'Basic Land — Island', '({T}: Add {U}.)'], ['Hero', '{1}{W}', 'Legendary Creature — Human', 'When this creature enters, you gain 1 life.', '2/2'], ['Zap', '{R}', 'Instant', 'Zap deals 3 damage to target creature.'],
  ['Ping', '{R}', 'Instant', 'Ping deals 2 damage to target player.'], ['Peek', '{U}', 'Instant', 'Draw a card.'], ['Four', '{3}{G}', 'Creature — Beast', '', '4/4'], ['Pair', '{1}{W}{U}', 'Creature — Soldier', 'Flying', '3/3', ['Flying']],
  ['Helix', '{R}{W}', 'Instant', 'Helix deals 3 damage to any target.'], ['Big Zap', '{4}{R}', 'Instant', 'Big Zap deals 9 damage to any target.'], ['Shooter', '{R}', 'Creature — Goblin', '{T}: This creature deals 1 damage to target creature.', '1/1'],
  ['Lesson', '{1}{R}', 'Sorcery', 'Draw two cards.'], ['Doom', '{B}', 'Sorcery', 'You win the game.'], ['Raise', '{B}', 'Sorcery', 'Return target creature card from your graveyard to the battlefield.'],
]);
const start = (cards, opts) => begin([...cards, 'Rock', 'Giant', 'Study', 'Leech', 'Golem', 'Isle', 'Swamp Test', 'Hero', 'Zap', 'Ping', 'Peek', 'Four', 'Pair', 'Blade', 'Elf Mite'], opts);
const hand = (x, p) => x.mine(p, 'hand').length;
const act = (x, p, a) => { x.g.act(p.id, a); x.s(); };
const top = (x, p, n) => { const u = x.toHand(x.g, p.id, n); moveObject(x.g, x.o(u), 'library', { by: null, quiet: true, index: 0 }); return x.mine(p, 'library')[0]; };
const main = (x) => step(x, 'main1');
// on to the start of p's next turn's main phase, or to a question that comes first
const mainOf = (x, p) => { do nextTurn(x); while (x.g.turn.active !== p.id); step(x, 'main1'); };

test('every one of them runs fully, and no script is left over', () => {
  const all = [...REAL.map((r) => r[0]), ...TWO.map(([, f]) => f[0])], faces = new Set([...REAL.map((r) => r[0]), ...TWO.flatMap(([, f, b]) => [f[0], b[0]])]);
  assert.equal(all.length, 32);
  for (const n of all) assert.equal(scriptStatus(db.named(n)), 'full', n);
  assert.deepEqual(Object.keys(WIDEN13_SCRIPTS).filter((n) => !faces.has(n)), []);
});

test('Abundance: a draw can reveal until a land or nonland card instead', () => {
  const x = start(['Abundance']), { a, g } = x;
  const u = x.on(a, 'Abundance');
  use(x, a, u, /Choose what/); x.say('nonland');
  const n = hand(x, a);
  drawCards(g, a.id, 1, {}); x.s();
  assert.equal(hand(x, a), n + 1);
  assert.doesNotMatch(db.named(names(x, a, 'hand').at(-1)).type, /Land/);
});

test('One with the Multiverse: the top of the library is playable, and one spell a turn is free', () => {
  const x = start(['One with the Multiverse']), { a, g } = x;
  x.on(a, 'One with the Multiverse');
  const u = top(x, a, 'Giant');
  assert.ok(castableFor(g, a.id)[u][0].alts.some((q) => q.alt === 'free' && q.ok));
  act(x, a, { type: 'cast', uid: u, alt: 'free' });
  assert.equal(field(x, a, 'Giant').length, 1);
  assert.equal(x.g.zones.battlefield.filter((v) => x.o(v).controller === a.id && x.o(v).tapped).length, 0);
  const v = top(x, a, 'Four');
  stops(x, () => g.act(a.id, { type: 'cast', uid: v, alt: 'free' }), /no free cost/);
  act(x, a, { type: 'cast', uid: v });
  assert.equal(field(x, a, 'Four').length, 1);
  act(x, a, { type: 'move', uid: top(x, a, 'Isle'), to: 'battlefield', play: true });
  assert.equal(field(x, a, 'Isle').length, 1);
});
test('One with the Multiverse: the free spell can come from the hand, on your own turns only', () => {
  const x = start(['One with the Multiverse']), { a, b, g } = x;
  x.on(a, 'One with the Multiverse');
  const u = x.toHand(g, a.id, 'Peek');
  nextTurn(x); main(x);
  assert.equal(g.turn.active, b.id);
  stops(x, () => g.act(a.id, { type: 'cast', uid: u, alt: 'free' }), /no free cost/);
  mainOf(x, a);
  act(x, a, { type: 'cast', uid: x.toHand(g, a.id, 'Giant'), alt: 'free' });
  assert.equal(field(x, a, 'Giant').length, 1);
});

test('Party Thrasher: a discard gets one of two cards to play, and creatures help cast a noncreature one', () => {
  const x = start(['Party Thrasher'], { lands: 0 }), { a, g } = x;
  const u = x.on(a, 'Party Thrasher'), m = x.on(a, 'Bear');
  x.toHand(g, a.id, 'Zap');
  nextTurn(x); nextTurn(x); // to a's next turn: its first main phase asks
  top(x, a, 'Giant'); const study = top(x, a, 'Study');
  step(x, 'main1');
  x.say('Zap');
  const c = g.choices[0];
  assert.equal(c.options.length, 2);
  x.say('Study');
  const ex = g.zones.exile.find((v) => g.cardName(x.o(v)) === 'Study');
  assert.ok(ex && study);
  const n = hand(x, a);
  act(x, a, { type: 'cast', uid: ex, convoke: [u] });
  assert.equal(hand(x, a), n + 2);
  assert.ok(x.o(u).tapped && !x.o(m).tapped);
  assert.ok(!castableFor(g, a.id)[g.zones.exile.find((v) => g.cardName(x.o(v)) === 'Giant')]);
});

test('Mycosynth Lattice: everything is a colorless artifact, and any mana pays for any color', () => {
  const x = start(['Mycosynth Lattice'], { lands: 0 }), { a, b, g } = x;
  const m = x.on(b, 'Bear'), l = x.on(b, 'Isle');
  x.on(a, 'Mycosynth Lattice');
  assert.match(x.ch(m).type, /^Artifact Creature/);
  assert.ok(x.ch(m).creature);
  assert.match(x.ch(l).type, /Artifact Land — Island/);
  assert.deepEqual(x.ch(m).colors, []);
  assert.deepEqual(x.ch(x.toHand(g, a.id, 'Zap')).colors, []);
  for (const p of [a, b]) x.on(p, 'Isle');
  x.play(a, 'Zap', { targets: [m] }); // {R} from an Island
  assert.equal(field(x, b, 'Bear').length, 0);
});

test('Bubbling Muck: Swamps make an extra black mana this turn, whoever taps them', () => {
  const x = start(['Bubbling Muck']), { a, b, g } = x;
  const s = x.on(b, 'Swamp Test'), i = x.on(b, 'Isle');
  x.play(a, 'Bubbling Muck');
  assert.deepEqual(manaAbilitiesOf(g, x.o(s))[0].choices, [['B', 'B']]);
  assert.deepEqual(manaAbilitiesOf(g, x.o(i))[0].choices, [['U']]);
  nextTurn(x);
  assert.deepEqual(manaAbilitiesOf(g, x.o(s))[0].choices, [['B']]);
});

test('Food Chain: a creature becomes its mana value and one more, for creature spells only', () => {
  const x = start(['Food Chain'], { lands: 0 }), { a, g } = x;
  const u = x.on(a, 'Food Chain'), m = x.on(a, 'Four');
  use(x, a, u, /Exile a creature/, { sacrifice: m });
  x.say('RRRRR');
  assert.deepEqual(pool(x, a), { R: 5 });
  assert.ok(names(x, a, 'hand') && g.zones.exile.some((v) => g.cardName(x.o(v)) === 'Four'));
  stops(x, () => g.act(a.id, { type: 'cast', uid: x.toHand(g, a.id, 'Study') }), /.+/);
  x.play(a, 'Giant');
  assert.equal(field(x, a, 'Giant').length, 1);
  assert.deepEqual(pool(x, a), {});
});

test('Resonating Lute: lands tap for two of one color, for instants and sorceries', () => {
  const x = start(['Resonating Lute', 'Lesson'], { lands: 0 }), { a, g } = x;
  x.on(a, 'Resonating Lute'); const l = x.on(a, 'Isle');
  assert.ok(manaAbilitiesOf(g, x.o(l)).some((m) => m.choices?.some((c) => c.join('') === 'RR')));
  const deep = x.toHand(g, a.id, 'Lesson'), bear = x.toHand(g, a.id, 'Bear');
  assert.equal(castableFor(g, a.id)[deep][0].ok, true); // {1}{R} from one Island
  assert.equal(castableFor(g, a.id)[bear][0].ok, false);
});

test('Temur Battlecrier: cheaper for each creature with power 4 or more, on your turn', () => {
  const x = start(['Temur Battlecrier']), { a, b, g } = x;
  x.on(a, 'Temur Battlecrier'); x.on(a, 'Giant'); x.on(a, 'Bear'); x.on(b, 'Four');
  const u = x.toHand(g, a.id, 'Giant');
  assert.equal(castableFor(g, a.id)[u][0].cost, '{2}{R}');
  nextTurn(x);
  assert.equal(castableFor(g, a.id)[u][0].cost, '{4}{R}');
});

test("Grafdigger's Cage: no creature enters from a graveyard or library, and nothing is cast from there", () => {
  const x = start(["Grafdigger's Cage", 'One with the Multiverse', 'Raise']), { a, b, g } = x;
  x.on(b, "Grafdigger's Cage"); x.on(a, 'One with the Multiverse');
  const d = x.dead(a, 'Bear');
  x.play(a, 'Raise', { targets: [d] });
  assert.equal(x.o(d).zone, 'graveyard');
  assert.ok(names(x, a, 'graveyard').includes('Bear'));
  const u = top(x, a, 'Giant');
  stops(x, () => g.act(a.id, { type: 'cast', uid: u }), /Cage/);
  assert.equal(castableFor(g, a.id)[u][0].now, false);
  x.play(a, 'Giant');
  assert.equal(field(x, a, 'Giant').length, 1);
});

test('Fallen Shinobi: the damaged player’s top two cards are mine to play free', () => {
  const x = start(['Fallen Shinobi'], { lands: 0 }), { a, b, g } = x;
  const u = x.on(a, 'Fallen Shinobi');
  nextTurn(x); nextTurn(x);
  top(x, b, 'Giant'); top(x, b, 'Isle');
  x.fight(a, [u], b);
  const ex = (n) => g.zones.exile.find((v) => g.cardName(x.o(v)) === n);
  assert.ok(ex('Giant') && ex('Isle'));
  step(x, 'main2');
  act(x, a, { type: 'cast', uid: ex('Giant') });
  act(x, a, { type: 'move', uid: ex('Isle'), to: 'battlefield', play: true });
  assert.equal(field(x, a, 'Giant').length, 1);
  assert.equal(field(x, a, 'Isle').length, 1);
});

test('Nashi: one of the exiled cards, for life instead of mana', () => {
  const x = start(["Nashi, Moon Sage's Scion"], { lands: 0 }), { a, b, g } = x;
  const u = x.on(a, "Nashi, Moon Sage's Scion");
  nextTurn(x); nextTurn(x);
  top(x, a, 'Giant'); top(x, b, 'Four');
  x.fight(a, [u], b);
  step(x, 'main2');
  const ex = (n) => g.zones.exile.find((v) => g.cardName(x.o(v)) === n), was = life(x, a);
  act(x, a, { type: 'cast', uid: ex('Four') });
  assert.equal(field(x, a, 'Four').length, 1);
  assert.equal(life(x, a), was - 4);
  assert.ok(!castableFor(g, a.id)[ex('Giant')]);
});

test('Sunforger: unattached, it finds a red or white instant and casts it free', () => {
  const x = start(['Sunforger', 'Helix', 'Big Zap']), { a, b, g } = x;
  const u = x.on(a, 'Sunforger'), m = x.on(a, 'Bear');
  stops(x, () => use(x, a, u, /Unattach/), /isn't attached/);
  x.o(u).attachedTo = m;
  assert.equal(x.ch(m).power, 6);
  use(x, a, u, /Unattach/);
  assert.equal(x.o(u).attachedTo, null);
  assert.ok(!g.choices[0].options.some((o) => o.label === 'Big Zap' || o.label === 'Peek'));
  x.say('Helix');
  const c = g.choices[0], hit = c.options.find((o) => o.value.endsWith(`|${b.id}`)), was = life(x, b);
  x.say(hit.value);
  assert.equal(life(x, b), was - 3);
});
test('Sunforger: a card that isn’t cast after all goes back into the library', () => {
  const x = start(['Sunforger', 'Helix']), { a, g } = x;
  const u = x.on(a, 'Sunforger'), m = x.on(a, 'Bear');
  x.o(u).attachedTo = m;
  const n = x.mine(a, 'library').length;
  use(x, a, u, /Unattach/); x.say('Helix');
  x.say();
  assert.equal(x.mine(a, 'library').length, n);
  assert.equal(g.zones.exile.length, 0);
});

test('Eladamri: a creature card from the hand or the top of the library goes onto the battlefield', () => {
  const x = start(['Eladamri, Korvecdal']), { a } = x;
  const u = x.on(a, 'Eladamri, Korvecdal'), two = [x.on(a, 'Bear'), x.on(a, 'Bear')];
  x.o(u).summoningSick = false;
  const t = top(x, a, 'Giant');
  use(x, a, u, /Reveal a card/, { tapFor: two });
  x.say(t);
  assert.equal(field(x, a, 'Giant').length, 1);
  assert.ok(two.every((v) => x.o(v).tapped));
});

test('Warden of the Grove: what enters endures as many as the counters on it', () => {
  const x = start(['Warden of the Grove']), { a, g } = x;
  const u = x.on(a, 'Warden of the Grove');
  x.play(a, 'Bear');
  assert.equal(g.choices.length, 0);
  putCounters(g, x.o(u), '+1/+1', 2, a.id);
  x.play(a, 'Four');
  x.say('counters');
  assert.equal(x.plus(field(x, a, 'Four')[0]), 2);
  x.play(a, 'Hero'); x.say('token');
  assert.equal(x.ch(toks(x, 'Spirit')[0].uid).power, 2);
});

test('Winding Constrictor: one more counter on your creatures and artifacts, and on you', () => {
  const x = start(['Winding Constrictor']), { a, b, g } = x;
  x.on(a, 'Winding Constrictor');
  const m = x.on(a, 'Bear'), e = x.on(b, 'Bear'), r = x.on(a, 'Rock');
  for (const u of [m, e]) putCounters(g, x.o(u), '+1/+1', 1, a.id);
  putCounters(g, x.o(r), 'charge', 1, a.id);
  assert.deepEqual([x.plus(m), x.plus(e), x.o(r).counters.charge], [2, 1, 2]);
  EFFECTS.addPoison(g, { controller: a.id, targets: [b.id, a.id], part: {} }, 2, { to: 'target' });
  assert.deepEqual([g.playerById(b.id).poison, g.playerById(a.id).poison], [2, 3]);
});

test('Arixmethes: a land until its slumber counters are gone', () => {
  const x = start(['Arixmethes, Slumbering Isle']), { a, g } = x;
  x.play(a, 'Arixmethes, Slumbering Isle');
  const u = field(x, a, 'Arixmethes, Slumbering Isle')[0];
  assert.equal(x.o(u).counters.slumber, 5);
  assert.ok(x.o(u).tapped);
  assert.match(x.ch(u).type, /^Legendary Land/);
  assert.equal(x.ch(u).creature, false);
  assert.deepEqual(manaAbilitiesOf(g, x.o(u))[0].choices, [['G', 'U']]);
  x.play(a, 'Bear');
  if (g.choices.length) x.say('yes');
  assert.equal(x.o(u).counters.slumber, 4);
  delete x.o(u).counters.slumber;
  assert.match(x.ch(u).type, /Creature — Kraken/);
  assert.doesNotMatch(x.ch(u).type, /Land/);
  assert.equal(x.ch(u).power, 12);
});

test('Volatile Stormdrake: swapped for a creature, kept for its mana value in energy', () => {
  const x = start(['Volatile Stormdrake']), { a, b, g } = x;
  const m = x.on(b, 'Four');
  x.play(a, 'Volatile Stormdrake');
  if (g.choices.length && !/energy/.test(g.choices[0].prompt)) x.say(m);
  x.say('yes');
  assert.equal(x.o(m).controller, a.id);
  assert.equal(field(x, b, 'Volatile Stormdrake').length, 1);
  assert.equal(g.playerById(a.id).counters.energy, 0);
});
test('Volatile Stormdrake: too dear to keep, and abilities can’t target the Drake but spells can', () => {
  const x = start(['Volatile Stormdrake', 'Shooter']), { a, b, g } = x;
  x.on(b, 'Giant'); const sh = x.on(a, 'Shooter');
  x.o(sh).summoningSick = false;
  x.play(a, 'Volatile Stormdrake');
  assert.equal(field(x, a, 'Giant').length, 0);
  assert.ok(names(x, b, 'graveyard').includes('Giant'));
  assert.equal(g.playerById(a.id).counters.energy, 4);
  const d = field(x, b, 'Volatile Stormdrake')[0];
  stops(x, () => use(x, a, sh, /1 damage/, { targets: [d] }), /target/i);
  x.play(a, 'Zap', { targets: [d] });
  assert.equal(field(x, b, 'Volatile Stormdrake').length, 0);
});

test('The Mindskinner: damage to opponents mills each of them instead', () => {
  const x = start(['The Mindskinner'], { n: 3 }), { a, b, g } = x, c = g.players[2];
  const u = x.on(a, 'The Mindskinner');
  const was = [b, c].map((p) => x.mine(p, 'library').length), l = [b, c].map((p) => life(x, p));
  x.play(a, 'Ping', { targets: [b.id] });
  assert.deepEqual([b, c].map((p) => x.mine(p, 'library').length), was.map((n) => n - 2));
  x.o(u).summoningSick = false;
  x.fight(a, [u], b);
  assert.deepEqual([b, c].map((p) => x.mine(p, 'library').length), was.map((n) => n - 12));
  assert.deepEqual([b, c].map((p) => life(x, p)), l);
});

test('Akiri: a card for attacking with equipped creatures; an Equipment comes off for indestructible', () => {
  const x = start(['Akiri, Fearless Voyager']), { a, b } = x;
  const u = x.on(a, 'Akiri, Fearless Voyager'), m = x.on(a, 'Bear'), e = x.on(a, 'Blade');
  nextTurn(x); nextTurn(x);
  const n = hand(x, a);
  x.fight(a, [m], b);
  assert.equal(hand(x, a), n);
  nextTurn(x); nextTurn(x);
  x.o(e).attachedTo = m;
  const k = hand(x, a);
  x.attack(a, [m], b);
  assert.equal(hand(x, a), k + 1);
  use(x, a, u, /unattach/); x.say(e);
  assert.equal(x.o(e).attachedTo, null);
  assert.ok(x.o(m).tapped && x.ch(m).keywords.has('indestructible'));
});

test('Sheoldred: a sacrifice from each opponent, then the Saga once a graveyard has eight cards', () => {
  const x = start(['Sheoldred'], { n: 3, lands: 12 }), { a, b, g } = x, c = g.players[2];
  for (const p of [b, c]) x.on(p, 'Bear');
  x.play(a, 'Sheoldred');
  assert.ok([b, c].every((p) => !field(x, p, 'Bear').length));
  const u = field(x, a, 'Sheoldred')[0];
  stops(x, () => use(x, a, u, /Exile Sheoldred/), /eight or more/);
  for (let i = 0; i < 8; i++) moveObject(g, x.o(x.mine(b, 'library')[0]), 'graveyard', { by: null, quiet: true });
  const t = [x.on(b, 'Giant'), x.on(c, 'Four')], safe = x.on(c, 'Bear');
  use(x, a, u, /Exile Sheoldred/);
  if (g.choices.length) x.say(...t);
  assert.ok(t.every((v) => x.o(v)?.zone !== 'battlefield'));
  assert.equal(x.o(safe).zone, 'battlefield');
  const saga = () => field(x, a, 'The True Scriptures')[0];
  assert.ok(saga());
  const upTo = (n) => { for (let i = 0; i < 400 && (x.o(saga())?.counters.lore || 9) < n; i++) { if (g.choices.length) { const q = g.choices[0]; x.say(...q.options.slice(0, q.min).map((o) => o.value)); } else if (g.turn.step === 'end' || g.turn.step === 'cleanup') nextTurn(x); else if (!g.priority) g.act(g.turn.active, { type: 'nextStep' }); x.s(); } };
  const sizes = [b, c].map((p) => x.mine(p, 'graveyard').length);
  upTo(2);
  while (g.choices.length) { const q = g.choices[0]; x.say(...q.options.slice(0, q.min).map((o) => o.value)); }
  assert.ok([b, c].every((p, i) => x.mine(p, 'graveyard').length >= sizes[i] + 6));
  upTo(3);
  while (g.choices.length) { const q = g.choices[0]; x.say(...q.options.slice(0, q.min).map((o) => o.value)); }
  assert.equal(field(x, a, 'Sheoldred').length, 1);
  assert.equal(saga(), undefined);
  assert.ok(field(x, a, 'Giant').length && field(x, a, 'Four').length);
});

test('Ojer Kaslem: a creature and a land from what it reveals; its land side turns back with ten permanents', () => {
  const x = start(['Ojer Kaslem, Deepest Growth'], { lands: 4 }), { a, b, g } = x;
  const u = x.on(a, 'Ojer Kaslem, Deepest Growth');
  nextTurn(x); nextTurn(x);
  top(x, a, 'Giant'); top(x, a, 'Isle'); top(x, a, 'Study');
  const n = x.mine(a, 'library').length;
  x.fight(a, [u], b);
  x.say('Giant'); x.say('Isle'); x.s();
  assert.equal(field(x, a, 'Giant').length, 1);
  assert.equal(field(x, a, 'Isle').length, 1);
  assert.equal(x.mine(a, 'library').length, n - 2);
  step(x, 'main2');
  kill(x, a, u);
  const l = field(x, a, 'Temple of Cultivation')[0];
  assert.ok(l && x.o(l).tapped);
  x.o(l).tapped = false;
  stops(x, () => use(x, a, l, /Transform/), /ten or more/);
  for (let i = 0; i < 4; i++) x.on(a, 'Rock');
  use(x, a, l, /Transform/);
  assert.equal(field(x, a, 'Ojer Kaslem, Deepest Growth').length, 1);
});

test('Auton Soldier: a nonlegendary artifact copy with myriad', () => {
  const x = start(['Auton Soldier'], { n: 3 }), { a, b, g } = x;
  const m = x.on(b, 'Hero');
  x.play(a, 'Auton Soldier', { enter: { copy: m } });
  const u = field(x, a, 'Hero')[0];
  assert.match(x.ch(u).type, /^Artifact Creature/);
  nextTurn(x); nextTurn(x); nextTurn(x);
  x.attack(a, [u], b);
  assert.equal(toks(x, 'Hero').length, 1);
  assert.equal(toks(x, 'Hero')[0].attacking, g.players[2].id);
});

test('Sakashima the Impostor: a copy with its own name that can go back to hand', () => {
  const x = start(['Sakashima the Impostor']), { a, b } = x;
  const m = x.on(b, 'Giant');
  x.play(a, 'Sakashima the Impostor', { enter: { copy: m } });
  const u = field(x, a, 'Sakashima the Impostor')[0];
  assert.equal(x.ch(u).power, 5);
  assert.match(x.ch(u).type, /^Legendary Creature — Giant/);
  use(x, a, u, /Return Sakashima/);
  assert.equal(x.o(u).zone, 'battlefield');
  step(x, 'end'); x.s();
  assert.ok(names(x, a, 'hand').includes('Sakashima the Impostor'));
});

test('Likeness Looter: a creature card of mana value X, still flying and able to change again', () => {
  const x = start(['Likeness Looter']), { a } = x;
  const u = x.on(a, 'Likeness Looter'), d = x.dead(a, 'Giant'), e = x.dead(a, 'Four');
  use(x, a, u, /becomes a copy/, { targets: [d] });
  assert.equal(x.ch(u).name, 'Giant');
  assert.ok(x.ch(u).keywords.has('flying'));
  x.g.zones.battlefield.forEach((v) => { x.o(v).tapped = false; });
  use(x, a, u, /becomes a copy/, { targets: [e] });
  assert.equal(x.ch(u).name, 'Four');
  assert.ok(x.ch(u).keywords.has('flying'));
});

test('Cybermen Squadron: nonlegendary artifact creatures have myriad', () => {
  const x = start(['Cybermen Squadron'], { n: 3 }), { a, b } = x;
  x.on(a, 'Cybermen Squadron'); const m = x.on(a, 'Golem'), n = x.on(a, 'Bear');
  nextTurn(x); nextTurn(x); nextTurn(x);
  x.attack(a, [m, n], b);
  assert.equal(toks(x, 'Golem').length, 1);
  assert.equal(toks(x, 'Bear').length, 0);
});

test('Dragonfire Blade: cheaper on a creature of more colors, and safe from monocolored', () => {
  const x = start(['Dragonfire Blade', 'Helix'], { lands: 6 }), { a, b, g } = x;
  const e = x.on(a, 'Dragonfire Blade'), m = x.on(a, 'Pair');
  use(x, a, e, /Equip/, { targets: [m] });
  assert.equal(g.zones.battlefield.filter((u) => x.o(u).controller === a.id && x.o(u).tapped).length, 2);
  assert.equal(x.ch(m).power, 5);
  stops(x, () => x.play(b, 'Zap', { targets: [m] }), /target/i);
  x.play(b, 'Helix', { targets: [m] });
  assert.equal(x.o(m).damage, 3);
});

test('Thousand Moons Smithy: a Gnome as big as the artifacts and creatures; five tapped turn it over', () => {
  const x = start(['Thousand Moons Smithy']), { a, g } = x;
  x.play(a, 'Thousand Moons Smithy');
  const gnome = toks(x, 'Gnome Soldier')[0].uid;
  assert.equal(x.ch(gnome).power, 2);
  for (let i = 0; i < 4; i++) x.on(a, 'Four');
  assert.equal(x.ch(gnome).toughness, 6);
  nextTurn(x); nextTurn(x);
  step(x, 'main1');
  x.say('yes');
  const c = g.choices[0];
  assert.deepEqual([c.min, c.max], [5, 5]);
  x.say(...c.options.slice(1, 6).map((o) => o.value));
  const u = field(x, a, 'Barracks of the Thousand')[0];
  assert.ok(u && !x.o(u).tapped);
  x.play(a, 'Hero', { pay: [u, field(x, a, 'Rainbow').find((v) => !x.o(v).tapped)] });
  assert.equal(toks(x, 'Gnome Soldier').length, 2);
  x.play(a, 'Giant');
  assert.equal(toks(x, 'Gnome Soldier').length, 2);
});

test('Dance of the Dead: back tapped and bigger; its controller pays at their upkeep to untap it', () => {
  const x = start(['Dance of the Dead']), { a, b, g } = x;
  const d = x.dead(b, 'Giant');
  x.play(a, 'Dance of the Dead', { targets: [d] });
  const m = field(x, a, 'Giant')[0];
  assert.ok(x.o(m).tapped);
  assert.equal(x.ch(m).power, 6);
  nextTurn(x);
  assert.equal(g.choices.length, 0);
  nextTurn(x); step(x, 'draw');
  assert.ok(x.o(m).tapped);
  x.say('pay');
  assert.ok(!x.o(m).tapped);
  kill(x, a, field(x, a, 'Dance of the Dead')[0]);
  assert.equal(field(x, a, 'Giant').length, 0);
});

test('Kozilek’s Command: Spawn and a scry with a card', () => {
  const x = start(["Kozilek's Command"]), { a, b, g } = x;
  x.on(a, 'Rock'); x.on(a, 'Rock');
  const n = hand(x, a);
  x.play(a, "Kozilek's Command", { x: 2, modes: [0, 1], targets: [[b.id], [a.id]] });
  assert.equal(toks(x, 'Eldrazi Spawn').filter((o) => o.controller === b.id).length, 2);
  const peek = g.playerById(a.id).peek.uids;
  assert.equal(peek.length, 2);
  g.act(a.id, { type: 'peekDone', top: [peek[1]], bottom: [peek[0]] }); x.s();
  assert.ok(!x.mine(a, 'library').includes(peek[1]));
  assert.ok(hand(x, a) === n + 1);
  const s = toks(x, 'Eldrazi Spawn')[0].uid;
  use(x, b, s, /Sacrifice/);
  assert.deepEqual(pool(x, b), { C: 1 });
});
test('Kozilek’s Command: exile a creature of mana value X or less, and up to X cards', () => {
  const x = start(["Kozilek's Command"]), { a, b, g } = x;
  x.on(a, 'Rock'); x.on(a, 'Rock');
  const m = x.on(b, 'Four'), big = x.on(b, 'Giant'), d = [x.dead(b, 'Bear'), x.dead(a, 'Bear')];
  stops(x, () => x.play(a, "Kozilek's Command", { x: 4, modes: [2, 3], targets: [[big], [d[0]]] }), /target/i);
  x.play(a, "Kozilek's Command", { x: 4, modes: [2, 3], targets: [[m], d] });
  assert.ok(!field(x, b, 'Four').length);
  assert.equal(g.zones.exile.length, 3);
});

test('Dawn Charm: counters a spell that targets you, not another one', () => {
  const x = start(['Dawn Charm']), { a, b, g } = x;
  const m = x.on(a, 'Bear');
  const cast = (p, n, extra) => g.act(p.id, { type: 'cast', uid: x.toHand(g, p.id, n), ...extra });
  cast(b, 'Zap', { targets: [m] });
  stops(x, () => cast(a, 'Dawn Charm', { modes: [2], targets: [g.zones.stack[0]] }), /target/i);
  x.s();
  cast(b, 'Ping', { targets: [a.id] });
  const was = life(x, a);
  cast(a, 'Dawn Charm', { modes: [2], targets: [g.zones.stack[0]] }); x.s();
  assert.equal(life(x, a), was);
  assert.ok(names(x, b, 'graveyard').includes('Ping'));
});
test('Dawn Charm: a regeneration shield, or no combat damage', () => {
  const x = start(['Dawn Charm']), { a, b } = x;
  const m = x.on(a, 'Bear'), e = x.on(b, 'Giant');
  x.play(a, 'Dawn Charm', { modes: [1], targets: [m] });
  x.play(b, 'Zap', { targets: [m] });
  assert.equal(x.o(m).zone, 'battlefield');
  nextTurn(x);
  x.attack(b, [e], a);
  x.play(a, 'Dawn Charm', { modes: [0] });
  const was = life(x, a);
  x.hit();
  assert.equal(life(x, a), was);
});

test('Everybody Lives!: nobody loses life or the game, and creatures survive', () => {
  const x = start(['Everybody Lives!', 'Doom', 'Big Zap'], { lands: 14 }), { a, b, g } = x;
  const m = x.on(b, 'Bear');
  x.play(a, 'Everybody Lives!');
  assert.ok(x.ch(m).keywords.has('indestructible') && x.ch(m).keywords.has('hexproof'));
  stops(x, () => x.play(a, 'Ping', { targets: [b.id] }), /target/i);
  const was = life(x, a);
  x.play(a, 'Leech', { targets: [a.id] });
  x.play(a, 'Big Zap', { targets: [a.id] });
  assert.equal(life(x, a), was);
  x.play(a, 'Doom');
  assert.equal(g.phase, 'playing');
  nextTurn(x);
  x.play(a, 'Ping', { targets: [b.id], anyway: true });
  assert.equal(life(x, b), 18);
});

test('Sudden Spoiling: a player’s creatures are 0/2 with no abilities', () => {
  const x = start(['Sudden Spoiling']), { a, b } = x;
  const m = x.on(b, 'Pair'), own = x.on(a, 'Pair');
  x.play(a, 'Sudden Spoiling', { targets: [b.id] });
  assert.deepEqual([x.ch(m).power, x.ch(m).toughness, x.ch(m).keywords.has('flying')], [0, 2, false]);
  assert.equal(x.ch(own).power, 3);
  nextTurn(x);
  assert.equal(x.ch(m).power, 3);
});
