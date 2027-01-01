// The cards of batch B of the most-played Commander cards (1 Jan 2027): each card of cards/scripts-batch-b.js, with its real text.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { widenTable } from './widen-table.js';
import { twoFaced } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';
import { castableFor, manaAbilitiesOf } from '../server/game/mana.js';
import { goadersOf } from '../server/game/combat.js';
import { moveObject } from '../server/game/zones.js';
import { protectedFrom } from '../server/game/protection.js';
import { putCounters } from '../server/game/counters.js';
import { BATCH_B_SCRIPTS } from '../server/cards/scripts-batch-b.js';

// [name, cost, type, text, power/toughness, keywords]
const REAL = [
  ["Vraska's Fall","{2}{B}","Instant","Each opponent sacrifices a creature or planeswalker of their choice and gets a poison counter.","",null],
  ["Lim-Dûl's Vault","{U}{B}","Instant","Look at the top five cards of your library. As many times as you choose, you may pay 1 life, put those cards on the bottom of your library in any order, then look at the top five cards of your library. Then shuffle and put the last cards you looked at this way on top in any order.","",null],
  ["Manamorphose","{1}{R/G}","Instant","Add two mana in any combination of colors.\nDraw a card.","",null],
  ["Neoform","{G}{U}","Sorcery","As an additional cost to cast this spell, sacrifice a creature.\nSearch your library for a creature card with mana value equal to 1 plus the sacrificed creature's mana value, put that card onto the battlefield with an additional +1/+1 counter on it, then shuffle.","",null],
  ["Force of Despair","{1}{B}{B}","Instant","If it's not your turn, you may exile a black card from your hand rather than pay this spell's mana cost.\nDestroy all creatures that entered this turn.","",null],
  ["Perch Protection","{4}{W}{W}","Instant","Gift an extra turn (You may promise an opponent a gift as you cast this spell. If you do, they take an extra turn after this one.)\nCreate four 2/2 blue Bird creature tokens with flying. If the gift was promised, all permanents you control phase out, and until your next turn, your life total can't change and you gain protection from everything.\nExile Perch Protection.","",["Gift"]],
  ["Winds of Change","{R}","Sorcery","Each player shuffles the cards from their hand into their library, then draws that many cards.","",null],
  ["Aminatou's Augury","{6}{U}{U}","Sorcery","Exile the top eight cards of your library. You may put a land card from among them onto the battlefield. Until end of turn, for each nonland card type, you may cast a spell of that type from among the exiled cards without paying its mana cost.","",null],
  ["Brilliant Restoration","{3}{W}{W}{W}{W}","Sorcery","Return all artifact and enchantment cards from your graveyard to the battlefield.","",null],
  ["Infectious Inquiry","{2}{B}","Sorcery","You draw two cards and you lose 2 life. Each opponent gets a poison counter.","",null],
  ["Quilled Greatwurm","{4}{G}{G}","Creature — Wurm","Trample\nWhenever a creature you control deals combat damage during your turn, put that many +1/+1 counters on it. (It must survive to get the counters.)\nYou may cast this card from your graveyard by removing six counters from among creatures you control in addition to paying its other costs.","7/7",["Trample"]],
  ["Forsaken Miner","{B}","Creature — Skeleton Rogue","This creature can't block.\nWhenever you commit a crime, you may pay {B}. If you do, return this card from your graveyard to the battlefield. (Targeting opponents, anything they control, and/or cards in their graveyards is a crime.)","2/2",null],
  ["Samwise Gamgee","{G}{W}","Legendary Creature — Halfling Peasant","Whenever another nontoken creature you control enters, create a Food token. (It's an artifact with \"{2}, {T}, Sacrifice this token: You gain 3 life.\")\nSacrifice three Foods: Return target historic card from your graveyard to your hand. (Artifacts, legendaries, and Sagas are historic.)","2/2",["Food"]],
  ["Valgavoth, Harrower of Souls","{2}{B}{R}","Legendary Creature — Elder Demon","Flying\nWard—Pay 2 life.\nWhenever an opponent loses life for the first time during each of their turns, put a +1/+1 counter on Valgavoth and draw a card.","4/4",["Flying","Ward"]],
  ["Giggling Skitterspike","{4}","Artifact Creature — Toy","Indestructible\nWhenever this creature attacks, blocks, or becomes the target of a spell, it deals damage equal to its power to each opponent.\n{5}: Monstrosity 5. (If this creature isn't monstrous, put five +1/+1 counters on it and it becomes monstrous.)","1/1",["Indestructible","Monstrosity"]],
  ["Emrakul, the World Anew","{12}","Legendary Creature — Eldrazi","When you cast this spell, gain control of all creatures target player controls.\nFlying, protection from spells and from permanents that were cast this turn\nWhen Emrakul leaves the battlefield, sacrifice all creatures you control.\nMadness—Pay six {C}.","12/12",["Flying","Madness","Protection"]],
  ["Dionus, Elvish Archdruid","{3}{G}","Legendary Creature — Elf Druid","Elves you control have \"Whenever this creature becomes tapped during your turn, untap it and put a +1/+1 counter on it. This ability triggers only once each turn.\"","3/3",null],
  ["Tinder Wall","{G}","Creature — Plant Wall","Defender (This creature can't attack.)\nSacrifice this creature: Add {R}{R}.\n{R}, Sacrifice this creature: It deals 2 damage to target creature it's blocking.","0/3",["Defender"]],
  ["Lord Skitter, Sewer King","{2}{B}","Legendary Creature — Rat Noble","Whenever another Rat you control enters, exile up to one target card from an opponent's graveyard.\nAt the beginning of combat on your turn, create a 1/1 black Rat creature token with \"This token can't block.\"","3/3",null],
  ["Envoy of the Ancestors","{2}{W}","Creature — Human Cleric","Outlast {W} ({W}, {T}: Put a +1/+1 counter on this creature. Outlast only as a sorcery.)\nModified creatures you control have lifelink. (Equipment, Auras you control, and counters are modifications.)","2/3",["Outlast"]],
  ["Twilight Diviner","{2}{B}","Creature — Elf Cleric","When this creature enters, surveil 2. (Look at the top two cards of your library, then put any number of them into your graveyard and the rest on top of your library in any order.)\nWhenever one or more other creatures you control enter, if they entered or were cast from a graveyard, create a token that's a copy of one of them. This ability triggers only once each turn.","3/3",["Surveil"]],
  ["Wavebreak Hippocamp","{2}{U}","Enchantment Creature — Horse Fish","Whenever you cast your first spell during each opponent's turn, draw a card.","2/2",null],
  ["Gishath, Sun's Avatar","{5}{R}{G}{W}","Legendary Creature — Dinosaur Avatar","Vigilance, trample, haste\nWhenever Gishath deals combat damage to a player, reveal that many cards from the top of your library. Put any number of Dinosaur creature cards from among them onto the battlefield and the rest on the bottom of your library in a random order.","7/6",["Vigilance","Haste","Trample"]],
  ["Kozilek, the Broken Reality","{9}","Legendary Creature — Eldrazi","When you cast this spell, up to two target players each manifest two cards from their hands. For each card manifested this way, you draw a card. (To manifest a card, put it onto the battlefield face down as a 2/2 creature. Turn it face up any time for its mana cost if it's a creature card.)\nOther colorless creatures you control get +3/+2.","9/9",["Manifest"]],
  ["Agitator Ant","{2}{R}","Creature — Insect","At the beginning of your end step, each player may put two +1/+1 counters on a creature they control. Goad each creature that had counters put on it this way. (Until your next turn, those creatures attack each combat if able and attack a player other than you if able.)","2/2",["Goad"]],
  ["Thieving Skydiver","{1}{U}","Creature — Merfolk Rogue","Kicker {X}. X can't be 0. (You may pay an additional {X} as you cast this spell.)\nFlying\nWhen this creature enters, if it was kicked, gain control of target artifact with mana value X or less. If that artifact is an Equipment, attach it to this creature.","2/1",["Kicker","Flying"]],
  ["Astral Dragon","{6}{U}{U}","Creature — Dragon","Flying\nProject Image — When this creature enters, create two tokens that are copies of target noncreature permanent, except they're 3/3 Dragon creatures in addition to their other types, and they have flying.","4/4",["Flying","Project Image"]],
  ["Pyrohemia","{2}{R}{R}","Enchantment","At the beginning of the end step, if no creatures are on the battlefield, sacrifice this enchantment.\n{R}: This enchantment deals 1 damage to each creature and each player.","",null],
  ["Starfield of Nyx","{4}{W}","Enchantment","At the beginning of your upkeep, you may return target enchantment card from your graveyard to the battlefield.\nAs long as you control five or more enchantments, each other non-Aura enchantment you control is a creature in addition to its other types and has base power and base toughness each equal to its mana value.","",null],
  ["Dictate of the Twin Gods","{3}{R}{R}","Enchantment","Flash\nIf a source would deal damage to a permanent or player, it deals double that damage to that permanent or player instead.","",["Flash","Double"]],
  ["Oath of Teferi","{3}{W}{U}","Legendary Enchantment","When Oath of Teferi enters, exile another target permanent you control. Return it to the battlefield under its owner's control at the beginning of the next end step.\nYou may activate the loyalty abilities of planeswalkers you control twice each turn rather than only once.","",null],
  ["Arcane Bombardment","{4}{R}{R}","Enchantment","Whenever you cast your first instant or sorcery spell each turn, exile an instant or sorcery card at random from your graveyard. Then copy each card exiled with this enchantment. You may cast any number of the copies without paying their mana costs.","",null],
  ["Loading Zone","{3}{G}","Enchantment","If one or more counters would be put on a creature, Spacecraft, or Planet you control, twice that many of each of those kinds of counters are put on it instead.\nWarp {G} (You may cast this card from your hand for its warp cost. Exile this enchantment at the beginning of the next end step, then you may cast it from exile on a later turn.)","",["Warp"]],
  ["Forced Fruition","{4}{U}{U}","Enchantment","Whenever an opponent casts a spell, that player draws seven cards.","",null],
  ["Thrumming Stone","{5}","Legendary Artifact","Spells you cast have ripple 4. (Whenever you cast a spell, you may reveal the top four cards of your library. You may cast spells with the same name as that spell from among the revealed cards without paying their mana costs. Put the rest on the bottom of your library.)","",null],
  ["Glittering Stockpile","{2}{R}","Artifact — Treasure","{T}: Add {R}. Put a stash counter on this artifact.\n{T}, Sacrifice this artifact: Add X mana of any one color, where X is the number of stash counters on this artifact.","",null],
  ["Ichormoon Gauntlet","{2}{U}","Artifact","Planeswalkers you control have \"[0]: Proliferate\" and \"[−12]: Take an extra turn after this one.\"\nWhenever you cast a noncreature spell, choose a counter on target permanent. Put an additional counter of that kind on that permanent.","",["Proliferate"]],
  ["Black Mage's Rod","{1}{B}","Artifact — Equipment","Job select (When this Equipment enters, create a 1/1 colorless Hero creature token, then attach this to it.)\nEquipped creature gets +1/+0, has \"Whenever you cast a noncreature spell, this creature deals 1 damage to each opponent,\" and is a Wizard in addition to its other types.\nEquip {3}","",["Job select","Equip"]],
  ["Sceptre of Eternal Glory","{4}","Legendary Artifact","{T}: Add one mana of any color.\n{T}: Add three mana of any one color. Activate only if you control three or more lands with the same name.","",null],
  ["The Mind Stone","{1}{W}","Legendary Artifact — Infinity Stone","Indestructible\n{T}: Add {W}.\n{5}{W}, {T}: Harness The Mind Stone. (Once harnessed, its ∞ ability is active.)\n∞ — At the beginning of your end step, exile up to one other target nonland permanent you control, then return that card to the battlefield under its owner's control.","",["Indestructible"]],
  ["The Indomitable","{2}{U}{U}","Legendary Artifact — Vehicle","Trample\nWhenever a creature you control deals combat damage to a player, draw a card.\nCrew 3\nYou may cast this card from your graveyard as long as you control three or more tapped Pirates and/or Vehicles.","6/6",["Crew","Trample"]],
  ["The Chain Veil","{4}","Legendary Artifact","At the beginning of your end step, if you didn't activate a loyalty ability of a planeswalker this turn, you lose 2 life.\n{4}, {T}: For each planeswalker you control, you may activate one of its loyalty abilities once this turn as though none of its loyalty abilities have been activated this turn.","",null],
  ["Mimic Vat","{3}","Artifact","Imprint — Whenever a nontoken creature dies, you may exile that card. If you do, return each other card exiled with this artifact to its owner's graveyard.\n{3}, {T}: Create a token that's a copy of a card exiled with this artifact. It gains haste. Exile it at the beginning of the next end step.","",["Imprint"]],
  ["Bow of Nylea","{1}{G}{G}","Legendary Enchantment Artifact","Attacking creatures you control have deathtouch.\n{1}{G}, {T}: Choose one —\n• Put a +1/+1 counter on target creature.\n• Bow of Nylea deals 2 damage to target creature with flying.\n• You gain 3 life.\n• Put up to four target cards from your graveyard on the bottom of your library in any order.","",null],
];
const TWO = [
  ['adventure', ["Virtue of Knowledge","{4}{U}","Enchantment","If a permanent entering causes a triggered ability of a permanent you control to trigger, that ability triggers an additional time.","",null],
    ["Vantress Visions","{1}{U}","Instant — Adventure","Copy target activated or triggered ability you control. You may choose new targets for the copy.","",null]],
  ['prepare', ["Emeritus of Woe","{3}{B}","Creature — Vampire Warlock","This creature enters prepared. (While it's prepared, you may cast a copy of its spell. Doing so unprepares it.)\nAt the beginning of your end step, if two or more creatures died this turn, this creature becomes prepared.","5/4",["Prepared"]],
    ["Demonic Tutor","{1}{B}","Sorcery","Search your library for a card, put that card into your hand, then shuffle.","",["Prepared"]]],
  ['modal_dfc', ["Esika, God of the Tree","{1}{G}{G}","Legendary Creature — God","Vigilance\n{T}: Add one mana of any color.\nOther legendary creatures you control have vigilance and \"{T}: Add one mana of any color.\"","1/4",["Vigilance"]],
    ["The Prismatic Bridge","{W}{U}{B}{R}{G}","Legendary Enchantment","At the beginning of your upkeep, reveal cards from the top of your library until you reveal a creature or planeswalker card. Put that card onto the battlefield and the rest on the bottom of your library in a random order.","",["Vigilance"]]],
];
const { db, start: begin, use, life, toks, field, kill, names, step, nextTurn, pool, stops } = widenTable([...REAL, ...TWO.map(([layout, f, k], i) => twoFaced(layout, f, k, 900 + i))], [
  ['Isle', '', 'Basic Land — Island', '({T}: Add {U}.)'], ['Zap', '{R}', 'Instant', 'Zap deals 3 damage to target creature.'], ['Peek', '{U}', 'Instant', 'Draw a card.'], ['Four', '{3}{G}', 'Creature — Beast', '', '4/4'],
  ['Flier', '{1}{W}{U}', 'Creature — Soldier', 'Flying', '3/3', ['Flying']], ['Night', '{2}{B}', 'Sorcery', 'Draw a card.'], ['Walker', '{3}{U}', 'Legendary Planeswalker — Jace', '+1: Draw a card.', '4', []],
  ['Ship', '{3}', 'Artifact — Spacecraft', 'Station (Tap another creature you control: Put charge counters equal to its power on this Spacecraft. Station only as a sorcery.)\nSTATION 8+\nFlying', '5/5', ['Station']],
  ['Shrine', '{2}{W}', 'Enchantment', ''], ['Charm', '{1}{W}', 'Enchantment', ''], ['Rat Test', '{B}', 'Creature — Rat', '', '1/1'], ['Mate', '{R}', 'Creature — Human Pirate', '', '1/1'],
  ['Mend', '{W}', 'Sorcery', 'You gain 3 life.'], ['Captain', '{1}{W}', 'Legendary Creature — Human', '', '2/2'], ['Tome', '{2}', 'Artifact', '{T}: Draw a card.'],
]);
const start = (cards, opts) => begin([...cards, 'Rock', 'Giant', 'Study', 'Leech', 'Golem', 'Isle', 'Zap', 'Peek', 'Four', 'Blade', 'Elf Mite', 'Aegis', 'Walker', 'Night', 'Shrine', 'Charm', 'Rat Test', 'Forest Test', 'Captain', 'Tome', 'Tank', 'Rex', 'Flier', 'Bulk'].filter((n, i, l) => l.indexOf(n) === i), opts);
const hand = (x, p) => x.mine(p, 'hand').length;
const act = (x, p, a) => { x.g.act(p.id, a); x.s(); };
const put = (x, o, n, kind = '+1/+1') => { putCounters(x.g, x.o(o), kind, n, x.o(o).controller); x.s(); };
const top = (x, p, n) => { const u = x.toHand(x.g, p.id, n); moveObject(x.g, x.o(u), 'library', { by: null, quiet: true, index: 0 }); return x.mine(p, 'library')[0]; };
const pt = (x, u) => [x.ch(u).power, x.ch(u).toughness].map(Number);
const exiled = (x, n) => x.g.zones.exile.filter((u) => x.g.cardName(x.o(u)) === n);
const main = (x) => step(x, 'main1');
// on to the main phase of p's next turn
const mainOf = (x, p) => { do nextTurn(x); while (x.g.turn.active !== p.id); main(x); };
const end = (x) => step(x, 'end');

test('every one of them runs fully, and no script is left over', () => {
  const all = [...REAL.map((r) => r[0]), ...TWO.map(([, f]) => f[0])], faces = new Set([...REAL.map((r) => r[0]), ...TWO.flatMap(([, f, b]) => [f[0], b[0]])]);
  assert.equal(all.length, 47);
  for (const n of all) assert.equal(scriptStatus(db.named(n)), 'full', n);
  assert.deepEqual(Object.keys(BATCH_B_SCRIPTS).filter((n) => !faces.has(n)), []);
});

test("Vraska's Fall: each opponent loses a creature or planeswalker and gets a poison counter", () => {
  const x = start(["Vraska's Fall"]), { a, b, g } = x;
  x.on(b, 'Bear'); const w = x.on(b, 'Walker');
  x.play(a, "Vraska's Fall");
  assert.equal(g.choices[0].pid, b.id); x.say(w);
  assert.equal(field(x, b, 'Walker').length, 0);
  assert.equal(field(x, b, 'Bear').length, 1);
  assert.equal(g.playerById(b.id).poison, 1);
});

test('Quilled Greatwurm: combat damage becomes counters, and six counters bring it back', () => {
  const x = start(['Quilled Greatwurm'], { lands: 8 }), { a, b, g } = x;
  const w = x.on(a, 'Quilled Greatwurm'), m = x.on(a, 'Bear'), t = x.on(b, 'Four');
  x.fight(a, [w, m], b); x.s();
  assert.equal(x.plus(w), 7); assert.equal(x.plus(m), 2);
  nextTurn(x);
  x.fight(b, [t], a); x.s();
  assert.equal(x.plus(t), 0); // not your turn
  kill(x, a, w);
  mainOf(x, a);
  const u = x.mine(a, 'graveyard').at(-1);
  stops(x, () => g.act(a.id, { type: 'cast', uid: u }), /.+/); // two counters are too few
  put(x, m, 5);
  act(x, a, { type: 'cast', uid: u });
  assert.equal(field(x, a, 'Quilled Greatwurm').length, 1);
  assert.equal(x.plus(m), 1);
});

test('Forsaken Miner: a crime and {B} bring it back from the graveyard', () => {
  const x = start(['Forsaken Miner']), { a, b, g } = x;
  x.dead(a, 'Forsaken Miner');
  x.play(a, 'Leech', { targets: [a.id] });
  assert.equal(g.choices.length, 0);
  x.play(a, 'Leech', { targets: [b.id] });
  x.say(g.choices[0].options.find((o) => /pay/i.test(o.label)).value);
  assert.equal(field(x, a, 'Forsaken Miner').length, 1);
});

test("Lim-Dûl's Vault: 1 life for the next five cards, as often as you like, then they are on top", () => {
  const x = start(["Lim-Dûl's Vault"]), { a, g } = x, was = life(x, a);
  const u = x.toHand(g, a.id, "Lim-Dûl's Vault"), lib = [...x.mine(a, 'library')], n = lib.length;
  act(x, a, { type: 'cast', uid: u });
  assert.match(g.choices[0].prompt, /Pay 1 life/); assert.equal(g.choices[0].private, true);
  x.say('pay'); x.say('pay'); x.say('keep');
  assert.equal(life(x, a), was - 2);
  const five = lib.slice(10, 15);
  assert.deepEqual([...x.mine(a, 'library').slice(0, 5)].sort(), [...five].sort());
  act(x, a, { type: 'peekDone', top: five });
  assert.deepEqual(x.mine(a, 'library').slice(0, 5), five); assert.equal(x.mine(a, 'library').length, n);
});

test('Emeritus of Woe: prepared again at your end step if two creatures died', () => {
  const x = start(['Emeritus of Woe // Demonic Tutor']), { a, b } = x;
  const u = x.on(a, 'Emeritus of Woe // Demonic Tutor');
  assert.equal(x.o(u).prepared, true);
  x.o(u).prepared = false;
  kill(x, a, x.on(a, 'Bear')); end(x); x.s();
  assert.equal(x.o(u).prepared, false);
  mainOf(x, a);
  kill(x, a, x.on(a, 'Bear')); kill(x, b, x.on(b, 'Bear')); end(x); x.s();
  assert.equal(x.o(u).prepared, true);
});

test('Pyrohemia: {R} damages everything, and it goes when no creature is left', () => {
  const x = start(['Pyrohemia']), { a, b } = x, was = [life(x, a), life(x, b)];
  const u = x.on(a, 'Pyrohemia'), m = x.on(b, 'Four');
  use(x, a, u, /1 damage/);
  assert.equal(x.o(m).damage, 1); assert.deepEqual([life(x, a), life(x, b)], was.map((n) => n - 1));
  end(x); x.s(); assert.equal(field(x, a, 'Pyrohemia').length, 1);
  nextTurn(x); main(x); kill(x, b, m); end(x); x.s();
  assert.equal(field(x, a, 'Pyrohemia').length, 0);
});

test('Virtue of Knowledge: what enters triggers twice; Vantress Visions copies an ability', () => {
  const x = start(['Virtue of Knowledge // Vantress Visions', 'Lord Skitter, Sewer King']), { a, b, g } = x;
  x.on(a, 'Lord Skitter, Sewer King'); x.on(a, 'Virtue of Knowledge // Vantress Visions');
  const [p, q] = [x.dead(b, 'Bear'), x.dead(b, 'Giant')];
  x.put(g, a.id, 'Rat Test'); x.s();
  x.say(p); x.say(q);
  assert.equal(x.mine(b, 'graveyard').length, 0);
  const t = x.on(a, 'Tome'), n = hand(x, a), v = x.toHand(g, a.id, 'Virtue of Knowledge // Vantress Visions');
  g.act(a.id, { type: 'activate', uid: t, index: 0 });
  act(x, a, { type: 'cast', uid: v, face: 1, targets: [g.zones.stack.at(-1)] });
  assert.equal(hand(x, a), n + 2);
});

test('Manamorphose: two mana in any colors and a card', () => {
  const x = start(['Manamorphose'], { lands: 2 }), { a } = x;
  const u = x.toHand(x.g, a.id, 'Manamorphose'), n = hand(x, a);
  act(x, a, { type: 'cast', uid: u });
  const c = x.g.choices[0]; x.say(c.options.find((o) => /U/.test(o.value) && /G/.test(o.value)).value);
  assert.deepEqual(pool(x, a), { U: 1, G: 1 });
  assert.equal(hand(x, a), n);
});

test('Samwise Gamgee: three Foods for a historic card', () => {
  const x = start(['Samwise Gamgee']), { a, g } = x;
  const u = x.on(a, 'Samwise Gamgee'), r = x.dead(a, 'Rock'), m = x.dead(a, 'Bear');
  x.on(a, 'Bear'); x.on(a, 'Bear');
  assert.equal(toks(x, 'Food').length, 2);
  stops(x, () => use(x, a, u, /three Foods/, { targets: [r], sacrifice: toks(x, 'Food').map((o) => o.uid) }), /Choose 3/);
  x.on(a, 'Giant');
  stops(x, () => use(x, a, u, /three Foods/, { targets: [m], sacrifice: toks(x, 'Food').map((o) => o.uid) }), /target/);
  use(x, a, u, /three Foods/, { targets: [r], sacrifice: toks(x, 'Food').map((o) => o.uid) });
  assert.equal(toks(x, 'Food').length, 0);
  assert.ok(names(x, a, 'hand').includes('Rock') && g);
});

test('Valgavoth, Harrower of Souls: the first loss on an opponent’s own turn', () => {
  const x = start(['Valgavoth, Harrower of Souls']), { a, b } = x;
  const u = x.on(a, 'Valgavoth, Harrower of Souls');
  x.play(a, 'Leech', { targets: [b.id] });
  assert.equal(x.plus(u), 0);
  nextTurn(x); main(x);
  const n = hand(x, a);
  x.play(b, 'Leech', { targets: [b.id] });
  assert.equal(x.plus(u), 1); assert.equal(hand(x, a), n + 1);
  x.play(b, 'Leech', { targets: [b.id] });
  x.play(b, 'Leech', { targets: [a.id] });
  assert.equal(x.plus(u), 1); assert.equal(hand(x, a), n + 1);
});

test('Giggling Skitterspike: its power to each opponent when it attacks, blocks or is a spell’s target', () => {
  const x = start(['Giggling Skitterspike']), { a, b } = x;
  const u = x.on(a, 'Giggling Skitterspike'), was = life(x, b), m = x.on(b, 'Bear');
  x.play(a, 'Bulk', { targets: [u] }); // it is 1/1 as it's targeted
  assert.equal(life(x, b), was - 1);
  x.attack(a, [u], b); assert.equal(life(x, b), was - 4);
  x.hit(); const now = life(x, b);
  nextTurn(x); x.o(u).tapped = false; x.fight(b, [m], a, [[u, m]]);
  assert.equal(life(x, b), now - 3);
});

test('Thrumming Stone: each spell may ripple into its namesakes', () => {
  const x = start(['Thrumming Stone']), { a, g } = x;
  x.on(a, 'Thrumming Stone');
  const u = x.toHand(g, a.id, 'Bear');
  top(x, a, 'Giant'); top(x, a, 'Bear'); const lib = x.mine(a, 'library').length;
  act(x, a, { type: 'cast', uid: u });
  x.say('yes');
  for (let i = 0; i < 9 && g.choices.length; i++) { const c = g.choices[0]; x.say((c.options.find((o) => /^(cast|yes|reveal)/i.test(o.label)) || c.options[0]).value); }
  assert.ok(field(x, a, 'Bear').length >= 2);
  assert.ok(x.mine(a, 'library').length < lib);
  assert.ok(!exiled(x, 'Giant').length);
});

test('Neoform: one more mana value, and one more counter', () => {
  const x = start(['Neoform']), { a, g } = x;
  const m = x.on(a, 'Four');
  x.play(a, 'Neoform', { sacrifice: m });
  const c = g.choices[0];
  if (c) x.say(c.options.find((o) => /Giant/.test(o.label)).value);
  assert.equal(x.plus(field(x, a, 'Giant')[0]), 1);
});

test('Emrakul, the World Anew: takes their creatures, shuts out spells, and takes yours along when it leaves', () => {
  const x = start(['Emrakul, the World Anew'], { lands: 13 }), { a, b, g } = x;
  const m = x.on(b, 'Giant');
  x.play(a, 'Emrakul, the World Anew', { targets: [b.id] });
  if (g.choices.length) x.say(b.id);
  x.s();
  assert.equal(x.o(m).controller, a.id);
  const e = field(x, a, 'Emrakul, the World Anew')[0];
  stops(x, () => g.act(a.id, { type: 'cast', uid: x.toHand(g, a.id, 'Zap'), targets: [e] }), /.+/);
  x.play(a, 'Bear'); const bear = field(x, a, 'Bear')[0], old = x.on(a, 'Bear');
  assert.ok(protectedFrom(g, x.o(e), x.o(bear))); assert.equal(protectedFrom(g, x.o(e), x.o(old)), null);
  nextTurn(x); assert.equal(protectedFrom(g, x.o(e), x.o(bear)), null);
  kill(x, a, e);
  assert.equal(x.g.zones.battlefield.filter((u) => x.o(u).controller === a.id && x.ch(u).creature).length, 0);
});
test('Emrakul, the World Anew: madness for six colorless', () => {
  const x = start(['Emrakul, the World Anew', 'Oops'], { lands: 1 }), { a, g } = x;
  for (let i = 0; i < 4; i++) x.on(a, 'Rock');
  const u = x.toHand(g, a.id, 'Emrakul, the World Anew');
  x.play(a, 'Oops'); x.say(u);
  const e = exiled(x, 'Emrakul, the World Anew')[0]; assert.ok(e);
  const f = castableFor(g, a.id)[e]?.[0];
  assert.equal(f.cost, '{C}{C}{C}{C}{C}{C}'); assert.equal(f.ok, false);
});

test('Glittering Stockpile: a stash counter for each tap, then that much mana at once', () => {
  const x = start(['Glittering Stockpile'], { lands: 0 }), { a, g } = x;
  const u = x.on(a, 'Glittering Stockpile');
  stops(x, () => use(x, a, u, /Sacrifice/), /stash/);
  x.play(a, 'Bear'); assert.equal(x.o(u).counters.stash, 1);
  put(x, u, 2, 'stash'); x.o(u).tapped = false;
  use(x, a, u, /Sacrifice/);
  x.say(g.choices[0].options.find((o) => /G/.test(o.value)).value);
  assert.deepEqual(pool(x, a), { G: 3 });
  assert.equal(field(x, a, 'Glittering Stockpile').length, 0);
});

test('Starfield of Nyx: with five enchantments the others are creatures as big as their mana value', () => {
  const x = start(['Starfield of Nyx', 'Shrine', 'Charm']), { a, b, g } = x;
  const s = x.on(a, 'Starfield of Nyx'), e = x.on(a, 'Shrine'), c = x.on(a, 'Charm'), m = x.on(a, 'Bear'), their = x.on(b, 'Shrine');
  const au = x.toHand(g, a.id, 'Aegis'); act(x, a, { type: 'cast', uid: au, targets: [m] });
  assert.ok(!x.ch(e).creature);
  const f = x.on(a, 'Charm');
  assert.deepEqual([pt(x, e), pt(x, c), pt(x, f)], [[3, 3], [2, 2], [2, 2]]);
  assert.ok(x.ch(e).creature && !x.ch(s).creature && !x.ch(their).creature);
  assert.ok(!x.ch(field(x, a, 'Aegis')[0]).creature);
  x.play(a, 'Zap', { targets: [e] });
  assert.equal(x.o(x.mine(a, 'graveyard').at(-1)).zone, 'graveyard');
  assert.ok(!x.ch(c).creature); // four left
  mainOf(x, a);
});

test('Dionus, Elvish Archdruid: an Elf that taps on your turn untaps once and grows', () => {
  const x = start(['Dionus, Elvish Archdruid']), { a, b } = x;
  const d = x.on(a, 'Dionus, Elvish Archdruid'), m = x.on(a, 'Elf Mite'), t = x.on(b, 'Elf Mite');
  x.attack(a, [m, d], b);
  assert.equal(x.plus(m), 1); assert.equal(x.plus(d), 1);
  assert.ok(!x.o(m).tapped && !x.o(d).tapped);
  x.hit(); nextTurn(x); x.attack(b, [t], a); assert.equal(x.plus(t), 0); assert.ok(x.o(t).tapped);
});

test('Dictate of the Twin Gods: everyone’s damage is doubled', () => {
  const x = start(['Dictate of the Twin Gods']), { a, b } = x, was = [life(x, a), life(x, b)];
  x.on(a, 'Dictate of the Twin Gods');
  x.play(a, 'Bolt', { targets: [b.id] }); assert.equal(life(x, b), was[1] - 6);
  const m = x.on(b, 'Bear'), g1 = x.on(a, 'Four');
  nextTurn(x); x.fight(b, [m], a); assert.equal(life(x, a), was[0] - 4);
  step(x, 'main2'); x.play(b, 'Bolt', { targets: [g1] }); assert.equal(field(x, a, 'Four').length, 0);
});

const plusOne = (x, p, u) => { use(x, p, u, /Draw a card/i); while (x.g.choices.length) x.say(x.g.choices[0].options[0].value); };
test('Oath of Teferi: blinks a permanent, and planeswalkers act twice a turn', () => {
  const x = start(['Oath of Teferi']), { a, g } = x;
  const w = x.on(a, 'Walker'), r = x.on(a, 'Rock');
  plusOne(x, a, w); stops(x, () => use(x, a, w, /Draw a card/i), /only one/);
  x.put(g, a.id, 'Oath of Teferi'); x.s(); if (g.choices.length) x.say(r);
  assert.equal(field(x, a, 'Rock').length, 0);
  plusOne(x, a, w); stops(x, () => use(x, a, w, /Draw a card/i), /only 2/);
  assert.equal(x.o(w).counters.loyalty, 6);
  end(x); x.s(); assert.equal(field(x, a, 'Rock').length, 1);
});

test('Tinder Wall: 2 damage to the creature it blocks', () => {
  const x = start(['Tinder Wall']), { a, b, g } = x;
  const w = x.on(b, 'Tinder Wall'), m = x.on(a, 'Bear'), o = x.on(a, 'Elf Mite');
  x.attack(a, [m, o], b);
  for (let i = 0; i < 9 && g.turn.step !== 'blockers'; i++) { if (!g.priority) g.act(a.id, { type: 'nextStep' }); x.s(); }
  g.act(b.id, { type: 'block', uid: w, attacker: m }); g.act(b.id, { type: 'declareBlockers' });
  stops(x, () => use(x, b, w, /2 damage/, { targets: [o] }), /.+/);
  use(x, b, w, /2 damage/, { targets: [m] });
  assert.equal(field(x, a, 'Bear').length, 0);
  assert.equal(field(x, b, 'Tinder Wall').length, 0);
});

test('Force of Despair: free on their turn for a black card, and only what just entered dies', () => {
  const x = start(['Force of Despair'], { lands: 0 }), { a, b, g } = x;
  const old = x.on(b, 'Giant'), f = x.toHand(g, a.id, 'Force of Despair'), e = x.toHand(g, a.id, 'Leech');
  stops(x, () => g.act(a.id, { type: 'cast', uid: f, alt: 'exile a black card', exileHand: [e] }), /.+/);
  nextTurn(x); main(x); x.on(b, 'Bear');
  act(x, a, { type: 'cast', uid: f, alt: 'exile a black card', exileHand: [e] });
  assert.equal(field(x, b, 'Bear').length, 0); assert.ok(x.o(old).zone === 'battlefield');
  assert.equal(exiled(x, 'Leech').length, 1);
});

test('Lord Skitter, Sewer King: a Rat entering exiles a card from an opponent’s graveyard', () => {
  const x = start(['Lord Skitter, Sewer King']), { a, b, g } = x;
  x.on(a, 'Lord Skitter, Sewer King'); const d = x.dead(b, 'Bear'); x.dead(a, 'Giant');
  x.put(g, a.id, 'Rat Test'); x.s();
  assert.ok(g.choices[0].options.every((o) => o.value === d || o.value === 'none'), JSON.stringify(g.choices[0]?.options)); x.say(d);
  assert.equal(exiled(x, 'Bear').length, 1);
});

test('Ichormoon Gauntlet: planeswalkers proliferate for 0 or take a turn for 12, and noncreature spells add a counter', () => {
  const x = start(['Ichormoon Gauntlet']), { a, g } = x;
  x.on(a, 'Ichormoon Gauntlet'); const w = x.on(a, 'Walker'), m = x.on(a, 'Bear');
  put(x, m, 1);
  use(x, a, w, /^0: Proliferate/); if (g.choices.length) x.say(w, m);
  assert.equal(x.plus(m), 2); assert.equal(x.o(w).counters.loyalty, 5);
  put(x, m, 1, 'shield');
  g.act(a.id, { type: 'cast', uid: x.toHand(g, a.id, 'Study') }); x.s();
  for (let i = 0; i < 4 && g.choices.length; i++) { const c = g.choices[0]; x.say((c.options.find((o) => o.value === m || o.value === 'shield') || c.options[0]).value); }
  assert.equal(x.o(m).counters.shield, 2);
  put(x, w, 8, 'loyalty'); mainOf(x, a); while (g.choices.length) x.say(g.choices[0].options[0].value);
  use(x, a, w, /extra turn/); nextTurn(x); assert.equal(g.turn.active, a.id);
});

test("Black Mage's Rod: a Hero holds it, a Wizard whose noncreature spells burn", () => {
  const x = start(["Black Mage's Rod"]), { a, b } = x;
  x.on(a, "Black Mage's Rod");
  const h = toks(x, 'Hero')[0], was = life(x, b);
  assert.deepEqual(pt(x, h.uid), [2, 1]); assert.match(x.ch(h.uid).type, /Wizard/);
  x.play(a, 'Study'); assert.equal(life(x, b), was - 1);
  x.play(a, 'Bear'); assert.equal(life(x, b), was - 1);
});

test('Sceptre of Eternal Glory: three mana with three lands of one name', () => {
  const x = start(['Sceptre of Eternal Glory'], { lands: 0 }), { a, g } = x;
  const u = x.on(a, 'Sceptre of Eternal Glory'); x.on(a, 'Isle'); x.on(a, 'Isle'); x.on(a, 'Forest Test');
  assert.ok(manaAbilitiesOf(g, x.o(u)).every((m) => m.choices.every((c) => c.length === 1)));
  x.on(a, 'Isle');
  assert.ok(manaAbilitiesOf(g, x.o(u)).some((m) => m.choices.some((c) => c.join('') === 'GGG')));
});

test('The Mind Stone: harnessed, it blinks another permanent at each of your end steps', () => {
  const x = start(['The Mind Stone']), { a, g } = x;
  const u = x.on(a, 'The Mind Stone'), m = x.on(a, 'Bear'); put(x, m, 2);
  use(x, a, u, /Harness/); x.o(u).tapped = false;
  stops(x, () => use(x, a, u, /Harness/), /harnessed|mana/);
  end(x); x.s(); assert.ok(!g.choices[0].options.some((o) => o.value === u)); x.say(m);
  assert.equal(x.plus(field(x, a, 'Bear')[0]), 0); assert.notEqual(field(x, a, 'Bear')[0], m);
});

test('Perch Protection: four Birds; promised, everything phases out and they take a turn', () => {
  const x = start(['Perch Protection']), { a, b, g } = x;
  const m = x.on(a, 'Bear'), was = life(x, a);
  x.play(a, 'Perch Protection');
  assert.equal(toks(x, 'Bird').length, 4); assert.equal(x.o(m).zone, 'battlefield'); assert.equal(exiled(x, 'Perch Protection').length, 1);
  mainOf(x, a);
  x.play(a, 'Perch Protection', { kicked: true, giftTo: b.id });
  assert.equal(x.o(m).zone, 'phased'); assert.equal(field(x, a, 'Rainbow').length, 0);
  nextTurn(x); main(x); assert.equal(g.turn.active, b.id);
  x.play(b, 'Leech', { targets: [b.id] }); stops(x, () => x.play(b, 'Bolt', { targets: [a.id] }), /.+/);
  nextTurn(x); assert.equal(g.turn.active, b.id); assert.equal(life(x, a), was);
  nextTurn(x); main(x); assert.equal(g.turn.active, a.id); assert.equal(field(x, a, 'Bear').length, 1);
});

test('Envoy of the Ancestors: modified creatures have lifelink', () => {
  const x = start(['Envoy of the Ancestors']), { a, b } = x;
  x.on(a, 'Envoy of the Ancestors'); const m = x.on(a, 'Four'), was = life(x, a);
  assert.ok(!x.ch(m).keywords.has?.('lifelink') && ![...x.ch(m).keywords].includes('lifelink'));
  put(x, m, 1); x.fight(a, [m], b); assert.equal(life(x, a), was + 5);
});

test('Twilight Diviner: a copy of one creature that came from a graveyard, once a turn', () => {
  const x = start(['Twilight Diviner']), { a, g } = x;
  x.on(a, 'Twilight Diviner'); act(x, a, { type: 'peekDone', top: g.playerById(a.id).peek.uids });
  x.on(a, 'Bear'); assert.equal(toks(x, 'Bear').length, 0);
  for (const n of ['Giant', 'Four']) act(x, a, { type: 'move', uid: x.dead(a, n), to: 'battlefield', free: true });
  assert.equal(toks(x, 'Giant').length, 1); assert.equal(toks(x, 'Four').length, 0);
});
test('Twilight Diviner: of several at once, one is chosen', () => {
  const x = start(['Twilight Diviner', 'Brilliant Restoration']), { a, g } = x;
  x.on(a, 'Twilight Diviner'); act(x, a, { type: 'peekDone', top: g.playerById(a.id).peek.uids });
  x.dead(a, 'Golem'); x.dead(a, 'Golem');
  x.play(a, 'Brilliant Restoration');
  assert.equal(g.choices[0].options.length, 2); x.say(g.choices[0].options[1].value);
  assert.equal(toks(x, 'Golem').length, 1);
});

test('Arcane Bombardment: the first instant or sorcery exiles one, and copies of them all are free', () => {
  const x = start(['Arcane Bombardment'], { lands: 1 }), { a, g } = x;
  const u = x.on(a, 'Arcane Bombardment'); x.dead(a, 'Night');
  x.play(a, 'Peek');
  const e = exiled(x, 'Night')[0]; assert.ok(e && x.o(e).exiledWith === u);
  const n = hand(x, a);
  assert.ok(castableFor(g, a.id)[e]?.[0].ok);
  act(x, a, { type: 'cast', uid: e }); assert.equal(hand(x, a), n + 1);
  assert.equal(exiled(x, 'Night').length, 1); assert.ok(!castableFor(g, a.id)[e]);
  mainOf(x, a); x.play(a, 'Peek');
  assert.ok(castableFor(g, a.id)[exiled(x, 'Night')[0]]?.[0].ok); // again, with what this turn exiled
});

test('The Indomitable: cast from the graveyard with three tapped Pirates and Vehicles', () => {
  const x = start(['The Indomitable', 'Mate']), { a, g } = x;
  const d = x.dead(a, 'The Indomitable');
  for (const n of ['Mate', 'Mate']) x.o(x.on(a, n)).tapped = true;
  const t = x.on(a, 'Tank');
  stops(x, () => g.act(a.id, { type: 'cast', uid: d }), /.+/);
  x.o(t).tapped = true;
  act(x, a, { type: 'cast', uid: d }); assert.equal(field(x, a, 'The Indomitable').length, 1);
});

test('Wavebreak Hippocamp: a card for the first spell on each opponent’s turn', () => {
  const x = start(['Wavebreak Hippocamp']), { a } = x;
  x.on(a, 'Wavebreak Hippocamp');
  const go = () => { const u = x.toHand(x.g, a.id, 'Zap'), m = x.on(a, 'Four'), n = hand(x, a); act(x, a, { type: 'cast', uid: u, targets: [m] }); return hand(x, a) - n; };
  assert.equal(go(), -1);
  nextTurn(x); main(x);
  assert.equal(go(), 0); assert.equal(go(), -1);
});

test('Winds of Change: everyone trades their hand for as many cards', () => {
  const x = start(['Winds of Change']), { a, b, g } = x;
  const u = x.toHand(g, a.id, 'Winds of Change'), n = hand(x, a) - 1, m = hand(x, b), lib = x.mine(b, 'library').length;
  act(x, a, { type: 'cast', uid: u });
  assert.equal(hand(x, a), n); assert.equal(hand(x, b), m); assert.equal(x.mine(b, 'library').length, lib);
});

test("Gishath, Sun's Avatar: combat damage finds Dinosaurs", () => {
  const x = start(["Gishath, Sun's Avatar", 'Rex']), { a, b, g } = x;
  const u = x.on(a, "Gishath, Sun's Avatar"); top(x, a, 'Giant'); const r = top(x, a, 'Rex'), n = x.mine(a, 'library').length;
  x.fight(a, [u], b); x.s();
  assert.ok(!g.choices[0].options.some((o) => /Giant/.test(o.label))); x.say(r);
  assert.equal(field(x, a, 'Rex').length, 1); assert.equal(x.mine(a, 'library').length, n - 1);
  assert.notEqual(g.cardName(x.o(x.mine(a, 'library')[0])), 'Rex');
});

test("Aminatou's Augury: a land enters, and one free spell of each card type", () => {
  const x = start(["Aminatou's Augury"]), { a, g } = x;
  const u = x.toHand(g, a.id, "Aminatou's Augury");
  for (const n of ['Rainbow', 'Isle', 'Night', 'Study', 'Golem', 'Rock', 'Giant', 'Bear']) top(x, a, n);
  act(x, a, { type: 'cast', uid: u });
  x.say('Isle');
  assert.equal(field(x, a, 'Isle').length, 1); assert.equal(exiled(x, 'Rainbow').length, 1);
  const can = (n) => !!castableFor(g, a.id)[exiled(x, n)[0]]?.[0].ok;
  act(x, a, { type: 'cast', uid: exiled(x, 'Giant')[0] });
  assert.ok(!can('Bear')); assert.ok(can('Golem') && can('Rock') && can('Study') && can('Night')); // Golem as the artifact
  act(x, a, { type: 'cast', uid: exiled(x, 'Golem')[0] });
  assert.ok(!can('Rock'));
  act(x, a, { type: 'cast', uid: exiled(x, 'Night')[0] }); assert.ok(!can('Study'));
});
test('Aminatou’s Augury: an artifact creature takes whichever type is left', () => {
  const x = start(["Aminatou's Augury"]), { a, g } = x;
  const u = x.toHand(g, a.id, "Aminatou's Augury");
  for (const n of ['Rainbow', 'Isle', 'Golem', 'Rock', 'Giant', 'Tank', 'Forest Test', 'Blade']) top(x, a, n);
  act(x, a, { type: 'cast', uid: u }); x.say();
  const can = (n) => !!castableFor(g, a.id)[exiled(x, n)[0]]?.[0].ok;
  act(x, a, { type: 'cast', uid: exiled(x, 'Golem')[0] });
  assert.ok(can('Rock') && can('Giant'));
  act(x, a, { type: 'cast', uid: exiled(x, 'Rock')[0] }); assert.ok(!can('Giant')); // so Golem was the creature spell
});

test('Loading Zone: twice the counters, charge counters of Spacecraft too', () => {
  const x = start(['Loading Zone', 'Ship']), { a, b } = x;
  x.on(a, 'Loading Zone'); const m = x.on(a, 'Four'), t = x.on(b, 'Bear'), s = x.on(a, 'Ship'), r = x.on(a, 'Rock');
  x.play(a, 'Bulk', { targets: [m] }); assert.equal(x.plus(m), 4);
  x.play(a, 'Bulk', { targets: [t] }); assert.equal(x.plus(t), 2);
  put(x, r, 1, 'charge'); assert.equal(x.o(r).counters.charge, 1);
  use(x, a, s, /Station/, { crew: [m] }); assert.equal(x.o(s).counters.charge, 16);
});

test('Brilliant Restoration: artifacts and enchantments return, the Aura on a creature', () => {
  const x = start(['Brilliant Restoration', 'Shrine']), { a, g } = x;
  for (const n of ['Rock', 'Shrine', 'Golem', 'Aegis', 'Bear']) x.dead(a, n);
  x.play(a, 'Brilliant Restoration');
  while (g.choices.length) x.say(g.choices[0].options[0].value);
  for (const n of ['Rock', 'Shrine', 'Golem', 'Aegis']) assert.equal(field(x, a, n).length, 1, n);
  assert.equal(x.g.cardName(x.o(x.o(field(x, a, 'Aegis')[0]).attachedTo)), 'Golem');
  assert.equal(field(x, a, 'Bear').length, 0);
});

test('The Chain Veil: one more loyalty ability each, and 2 life in a turn without one', () => {
  const x = start(['The Chain Veil']), { a } = x;
  const v = x.on(a, 'The Chain Veil'), w = x.on(a, 'Walker'), was = life(x, a);
  plusOne(x, a, w); use(x, a, v, /\{4\}/); plusOne(x, a, w); stops(x, () => use(x, a, w, /Draw a card/i), /only 2/);
  end(x); x.s(); assert.equal(life(x, a), was);
  mainOf(x, a); end(x); x.s(); assert.equal(life(x, a), was - 2);
});

test('Kozilek, the Broken Reality: two cards from a hand become face-down creatures, a card for each', () => {
  const x = start(['Kozilek, the Broken Reality'], { lands: 9 }), { a, b, g } = x;
  const u = x.toHand(g, a.id, 'Kozilek, the Broken Reality'), n = hand(x, a), m = hand(x, b);
  g.act(a.id, { type: 'cast', uid: u }); x.s();
  for (let i = 0; i < 6 && g.choices.length; i++) { const c = g.choices[0], t = [a.id, b.id].every((p) => c.options.some((o) => o.value === p)); act(x, { id: c.pid }, { type: 'choose', id: c.id, values: t ? [a.id, b.id] : c.options.slice(0, c.min).map((o) => o.value) }); }
  assert.equal(hand(x, a), n - 1 - 2 + 4); assert.equal(hand(x, b), m - 2);
  const down = (p) => g.zones.battlefield.filter((v) => x.o(v).controller === p.id && x.o(v).faceDown);
  assert.equal(down(a).length, 2); assert.equal(down(b).length, 2);
  assert.deepEqual(pt(x, down(a)[0]), [5, 4]); assert.deepEqual(pt(x, down(b)[0]), [2, 2]);
});

test('Forced Fruition: an opponent’s spell draws them seven', () => {
  const x = start(['Forced Fruition']), { a, b } = x;
  x.on(a, 'Forced Fruition'); nextTurn(x); main(x);
  const u = x.toHand(x.g, b.id, 'Bear'), n = hand(x, b), m = hand(x, a);
  act(x, b, { type: 'cast', uid: u }); assert.equal(hand(x, b), n + 6); assert.equal(hand(x, a), m);
});

test('Agitator Ant: each player may grow a creature, which is goaded', () => {
  const x = start(['Agitator Ant']), { a, b, g } = x;
  x.on(a, 'Agitator Ant'); x.on(a, 'Bear'); const m = x.on(b, 'Giant');
  end(x); x.s();
  assert.equal(g.choices[0].pid, a.id); x.say(); assert.equal(g.choices[0].pid, b.id); x.say(m);
  assert.equal(x.plus(m), 2);
  assert.ok(goadersOf(g, x.o(m)).includes(a.id));
});

test('Thieving Skydiver: kicked for X, it takes an artifact and wears an Equipment', () => {
  const x = start(['Thieving Skydiver'], { lands: 4 }), { a, b, g } = x;
  const s = x.on(b, 'Blade'), big = x.on(b, 'Golem'), u = x.toHand(g, a.id, 'Thieving Skydiver');
  act(x, a, { type: 'cast', uid: u, kicked: 1 });
  if (g.choices.length) { assert.ok(!g.choices[0].options.some((o) => o.value === big)); x.say(s); }
  assert.equal(x.o(s).controller, a.id); assert.equal(x.o(s).attachedTo, field(x, a, 'Thieving Skydiver')[0]); assert.equal(x.o(big).controller, b.id);
});

test('Infectious Inquiry: two cards for 2 life, and poison', () => {
  const x = start(['Infectious Inquiry']), { a, b, g } = x, u = x.toHand(g, a.id, 'Infectious Inquiry'), n = hand(x, a), was = life(x, a);
  act(x, a, { type: 'cast', uid: u });
  assert.equal(hand(x, a), n + 1); assert.equal(life(x, a), was - 2); assert.equal(g.playerById(b.id).poison, 1);
});

test('Astral Dragon: two 3/3 flying Dragon copies of a noncreature permanent', () => {
  const x = start(['Astral Dragon']), { a, b, g } = x;
  const r = x.on(b, 'Rock'), m = x.on(b, 'Bear');
  x.put(g, a.id, 'Astral Dragon'); x.s();
  assert.ok(!g.choices[0].options.some((o) => o.value === m)); x.say(r);
  const t = toks(x, 'Rock'); assert.equal(t.length, 2);
  for (const o of t) { const c = x.ch(o.uid); assert.deepEqual(pt(x, o.uid), [3, 3]); assert.match(c.type, /Artifact/); assert.match(c.type, /Creature/); assert.match(c.type, /Dragon/); assert.ok([...c.keywords].includes('flying')); assert.ok(manaAbilitiesOf(g, o).length); }
});

test('Esika, God of the Tree: other legendary creatures have vigilance and tap for any color; the Bridge finds a creature', () => {
  const x = start(['Esika, God of the Tree // The Prismatic Bridge', 'Captain']), { a, g } = x;
  x.on(a, 'Esika, God of the Tree // The Prismatic Bridge'); const c = x.on(a, 'Captain'), m = x.on(a, 'Bear');
  assert.ok([...x.ch(c).keywords].includes('vigilance') && ![...x.ch(m).keywords].includes('vigilance'));
  assert.equal(new Set(manaAbilitiesOf(g, x.o(c)).flatMap((q) => q.choices.flat())).size, 5); assert.equal(manaAbilitiesOf(g, x.o(m)).length, 0);
  act(x, a, { type: 'cast', uid: x.toHand(g, a.id, 'Esika, God of the Tree // The Prismatic Bridge'), face: 1 });
  assert.equal(field(x, a, 'The Prismatic Bridge').length, 1);
  top(x, a, 'Four'); nextTurn(x); nextTurn(x); main(x);
  assert.equal(field(x, a, 'Four').length, 1);
});

test('Mimic Vat: the last creature it took is the one it copies', () => {
  const x = start(['Mimic Vat']), { a, b, g } = x;
  const v = x.on(a, 'Mimic Vat');
  kill(x, b, x.on(b, 'Giant')); x.say('yes'); assert.equal(exiled(x, 'Giant').length, 1);
  kill(x, a, x.on(a, 'Four')); x.say('yes'); assert.equal(exiled(x, 'Four').length, 1); assert.ok(names(x, b, 'graveyard').includes('Giant'));
  kill(x, a, x.on(a, 'Bear')); x.say('no'); assert.equal(exiled(x, 'Bear').length, 0);
  use(x, a, v, /copy/); const t = toks(x, 'Four')[0];
  assert.ok([...x.ch(t.uid).keywords].includes('haste'));
  end(x); x.s(); assert.equal(toks(x, 'Four').length, 0); assert.equal(g.choices.length, 0);
});

test('Bow of Nylea: a counter, 2 damage to a flyer, 3 life, or four cards to the bottom', () => {
  const x = start(['Bow of Nylea', 'Flier'], { lands: 12 }), { a, b } = x;
  const u = x.on(a, 'Bow of Nylea'), m = x.on(a, 'Bear'), f = x.on(b, 'Flier'), was = life(x, a);
  const go = (re, extra) => { x.o(u).tapped = false; use(x, a, u, re, extra); };
  go(/\+1\/\+1/, { targets: [m] }); assert.equal(x.plus(m), 1);
  stops(x, () => go(/2 damage/, { targets: [m] }), /.+/); go(/2 damage/, { targets: [f] }); assert.equal(x.o(f).damage, 2);
  go(/3 life/); assert.equal(life(x, a), was + 3);
  const [p, q] = [x.dead(a, 'Rock'), x.dead(a, 'Giant')];
  go(/four target/, { targets: [p, q] });
  assert.deepEqual(names(x, a, 'library').slice(-2), ['Rock', 'Giant']); assert.equal(x.mine(a, 'graveyard').length, 0);
});

test('a face-down creature grows like any other: counters, pumps, Equipment and grants', () => {
  const x = start([]), { a, g } = x;
  const { obj } = moveObject(g, x.o(x.toHand(g, a.id, 'Giant')), 'battlefield', { by: null, faceDown: true, controller: a.id }), u = obj.uid;
  assert.deepEqual(pt(x, u), [2, 2]);
  put(x, u, 2); assert.deepEqual(pt(x, u), [4, 4]);
  const b = x.on(a, 'Blade'); x.o(b).attachedTo = u; assert.deepEqual(pt(x, u), [5, 5]);
  put(x, u, 1, 'flying'); assert.ok(x.ch(u).keywords.has('flying'));
  assert.equal(x.ch(u).name, 'Face-down');
});
