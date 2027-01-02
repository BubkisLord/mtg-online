// The eleventh batch of the most-played Commander cards (31 Dec 2026): each card of cards/scripts-widen11.js, with its real text.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { widenTable } from './widen-table.js';
import { twoFaced } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';
import { cantAttack, attackTax } from '../server/game/combat.js';
import { castableFor, manaAbilitiesOf } from '../server/game/mana.js';
import { matches } from '../server/game/targets-filter.js';
import { WIDEN11_SCRIPTS } from '../server/cards/scripts-widen11.js';

// [name, cost, type, text, power/toughness, keywords]
const REAL = [
  ["Passionate Archaeologist","{1}{R}","Legendary Enchantment — Background","Commander creatures you own have \"Whenever you cast a spell from exile, this creature deals damage equal to that spell's mana value to target opponent.\"","",[]],
  ["Touch the Spirit Realm","{2}{W}","Enchantment","When this enchantment enters, exile up to one target artifact or creature until this enchantment leaves the battlefield.\nChannel — {1}{W}, Discard this card: Exile target artifact or creature. Return it to the battlefield under its owner's control at the beginning of the next end step.","",["Channel"]],
  ["Mutavault","","Land","{T}: Add {C}.\n{1}: This land becomes a 2/2 creature with all creature types until end of turn. It's still a land.","",[]],
  ["Contagion Engine","{6}","Artifact","When this artifact enters, put a -1/-1 counter on each creature target player controls.\n{4}, {T}: Proliferate twice. (Choose any number of permanents and/or players, then give each another counter of each kind already there. Then do it again.)","",["Proliferate"]],
  ["Dragon's Rage Channeler","{R}","Creature — Human Shaman","Whenever you cast a noncreature spell, surveil 1. (Look at the top card of your library. You may put that card into your graveyard.)\nDelirium — As long as there are four or more card types among cards in your graveyard, this creature gets +2/+2, has flying, and attacks each combat if able.","1/1",["Delirium","Surveil"]],
  ["Winds of Abandon","{1}{W}","Sorcery","Exile target creature you don't control. For each creature exiled this way, its controller searches their library for a basic land card. Those players put those cards onto the battlefield tapped, then shuffle.\nOverload {4}{W}{W} (You may cast this spell for its overload cost. If you do, change \"target\" in its text to \"each.\")","",["Overload"]],
  ["Angel's Grace","{W}","Instant","Split second (As long as this spell is on the stack, players can't cast spells or activate abilities that aren't mana abilities.)\nYou can't lose the game this turn and your opponents can't win the game this turn. Until end of turn, damage that would reduce your life total to less than 1 reduces it to 1 instead.","",["Split second"]],
  ["Halo Fountain","{2}{W}","Artifact","{W}, {T}, Untap a tapped creature you control: Create a 1/1 green and white Citizen creature token.\n{W}{W}, {T}, Untap two tapped creatures you control: Draw a card.\n{W}{W}{W}{W}{W}, {T}, Untap fifteen tapped creatures you control: You win the game.","",[]],
  ["Fists of Flame","{1}{R}","Instant","Draw a card. Until end of turn, target creature gains trample and gets +1/+0 for each card you've drawn this turn. (A creature with trample can deal excess combat damage to the player or planeswalker it's attacking.)","",[]],
  ["Lion Sash","{1}{W}","Artifact Creature — Equipment Cat","{W}: Exile target card from a graveyard. If it was a permanent card, put a +1/+1 counter on this permanent.\nEquipped creature gets +1/+1 for each +1/+1 counter on this Equipment.\nReconfigure {2} ({2}: Attach to target creature you control; or unattach from a creature. Reconfigure only as a sorcery. While attached, this isn't a creature.)","1/1",["Reconfigure"]],
  ["Guardian of Faith","{1}{W}{W}","Creature — Spirit Knight","Flash\nVigilance\nWhen this creature enters, any number of other target creatures you control phase out. (Treat them and anything attached to them as though they don't exist until their controller's next turn.)","3/2",["Vigilance","Flash"]],
  ["Phyrexian Obliterator","{B}{B}{B}{B}","Creature — Phyrexian Horror","Trample\nWhenever a source deals damage to this creature, that source's controller sacrifices that many permanents of their choice.","5/5",["Trample"]],
  ["Defense Grid","{2}","Artifact","Each spell costs {3} more to cast except during its controller's turn.","",[]],
  ["Eldritch Immunity","{C}","Kindred Instant — Eldrazi","Target creature you control gains protection from each color until end of turn.\nOverload {4}{C} (You may cast this spell for its overload cost. If you do, change \"target\" in its text to \"each.\")","",["Overload"]],
  ["Maelstrom of the Spirit Dragon","","Land","{T}: Add {C}.\n{T}: Add one mana of any color. Spend this mana only to cast a Dragon spell or an Omen spell.\n{4}, {T}, Sacrifice this land: Search your library for a Dragon card, reveal it, put it into your hand, then shuffle.","",[]],
  ["Black Sun's Zenith","{X}{B}{B}","Sorcery","Put X -1/-1 counters on each creature. Shuffle Black Sun's Zenith into its owner's library.","",[]],
  ["Kazuul, Tyrant of the Cliffs","{3}{R}{R}","Legendary Creature — Ogre Warrior","Whenever a creature an opponent controls attacks, if you're the defending player, create a 3/3 red Ogre creature token unless that creature's controller pays {3}.","5/4",[]],
  ["Ob Nixilis, the Fallen","{3}{B}{B}","Legendary Creature — Demon","Landfall — Whenever a land you control enters, you may have target player lose 3 life. If you do, put three +1/+1 counters on Ob Nixilis.","3/3",["Landfall"]],
  ["Inti, Seneschal of the Sun","{1}{R}","Legendary Creature — Human Knight","Whenever you attack, you may discard a card. When you do, put a +1/+1 counter on target attacking creature. It gains trample until end of turn.\nWhenever you discard one or more cards, exile the top card of your library. You may play that card until your next end step.","2/2",[]],
  ["Norn's Annex","{3}{W/P}{W/P}","Artifact","({W/P} can be paid with either {W} or 2 life.)\nCreatures can't attack you or planeswalkers you control unless their controller pays {W/P} for each of those creatures.","",[]],
  ["Drivnod, Carnage Dominus","{3}{B}{B}","Legendary Creature — Phyrexian Horror","If a creature dying causes a triggered ability of a permanent you control to trigger, that ability triggers an additional time.\n{B/P}{B/P}, Exile three creature cards from your graveyard: Put an indestructible counter on Drivnod. ({B/P} can be paid with either {B} or 2 life.)","8/3",[]],
  ["Teferi's Puzzle Box","{4}","Artifact","At the beginning of each player's draw step, that player puts the cards in their hand on the bottom of their library in any order, then draws that many cards.","",[]],
  ["Solitude","{3}{W}{W}","Creature — Elemental Incarnation","Flash\nLifelink\nWhen this creature enters, exile up to one other target creature. That creature's controller gains life equal to its power.\nEvoke—Exile a white card from your hand.","3/2",["Lifelink","Evoke","Flash"]],
  ["As Foretold","{2}{U}","Enchantment","At the beginning of your upkeep, put a time counter on this enchantment.\nOnce each turn, you may pay {0} rather than pay the mana cost for a spell you cast with mana value X or less, where X is the number of time counters on this enchantment.","",[]],
  ["Deafening Silence","{W}","Enchantment","Each player can't cast more than one noncreature spell each turn.","",[]],
  ["For the Common Good","{X}{X}{G}","Sorcery","Create X tokens that are copies of target token you control. Then tokens you control gain indestructible until your next turn. You gain 1 life for each token you control.","",[]],
  ["Multani, Yavimaya's Avatar","{4}{G}{G}","Legendary Creature — Elemental Avatar","Reach, trample\nMultani gets +1/+1 for each land you control and each land card in your graveyard.\n{1}{G}, Return two lands you control to their owner's hand: Return this card from your graveyard to your hand.","0/0",["Reach","Trample"]],
  ["Inkmoth Nexus","","Land","{T}: Add {C}.\n{1}: This land becomes a 1/1 Phyrexian Blinkmoth artifact creature with flying and infect until end of turn. It's still a land. (It deals damage to creatures in the form of -1/-1 counters and to players in the form of poison counters.)","",[]],
  ["Helm of Awakening","{2}","Artifact","Spells cost {1} less to cast.","",[]],
  ["Crystal Barricade","{1}{W}","Artifact Creature — Wall","Defender (This creature can't attack.)\nYou have hexproof. (You can't be the target of spells or abilities your opponents control.)\nPrevent all noncombat damage that would be dealt to other creatures you control.","0/4",["Defender"]],
  ["Aven Interrupter","{1}{W}{W}","Creature — Bird Rogue","Flash\nFlying\nWhen this creature enters, exile target spell. It becomes plotted. (Its owner may cast it as a sorcery on a later turn without paying its mana cost.)\nSpells your opponents cast from graveyards or from exile cost {2} more to cast.","2/2",["Flying","Plot","Flash"]],
  ["Mutational Advantage","{1}{G}{U}","Instant","Permanents you control with counters on them gain hexproof and indestructible until end of turn. Prevent all damage that would be dealt to those permanents this turn. Proliferate. (Choose any number of permanents and/or players, then give each another counter of each kind already there.)","",["Proliferate"]],
  ["Improvisation Capstone","{5}{R}{R}","Sorcery — Lesson","Exile cards from the top of your library until you exile cards with total mana value 4 or greater. You may cast any number of spells from among them without paying their mana costs.\nParadigm (Then exile this spell. After you first resolve a spell with this name, you may cast a copy of it from exile without paying its mana cost at the beginning of each of your first main phases.)","",["Paradigm"]],
  ["Wound Reflection","{5}{B}","Enchantment","At the beginning of each end step, each opponent loses life equal to the life they lost this turn. (Damage causes loss of life.)","",[]],
  ["Port Razer","{3}{R}{R}","Creature — Orc Pirate","Whenever this creature deals combat damage to a player, untap each creature you control. After this phase, there is an additional combat phase.\nThis creature can't attack a player it has already attacked this turn.","4/4",[]],
  ["The Council of Four","{3}{W}{U}","Legendary Creature — Human Noble","Whenever a player draws their second card during their turn, you draw a card.\nWhenever a player casts their second spell during their turn, you create a 2/2 white Knight creature token.","0/8",[]],
  ["Drana and Linvala","{1}{W}{W}{B}","Legendary Creature — Vampire Angel","Flying, vigilance\nActivated abilities of creatures your opponents control can't be activated.\nDrana and Linvala has all activated abilities of all creatures your opponents control. You may spend mana as though it were mana of any color to activate those abilities.","3/4",["Flying","Vigilance"]],
  ["Temur Sabertooth","{2}{G}{G}","Creature — Cat","{1}{G}: You may return another creature you control to its owner's hand. If you do, this creature gains indestructible until end of turn.","4/3",[]],
  ["Witness Protection","{U}","Enchantment — Aura","Enchant creature\nEnchanted creature loses all abilities and is a green and white Citizen creature with base power and toughness 1/1 named Legitimate Businessperson. (It loses all other colors, card types, creature types, and names.)","",["Enchant"]],
  ["Archfiend of Despair","{6}{B}{B}","Creature — Demon","Flying\nYour opponents can't gain life.\nAt the beginning of each end step, each opponent loses life equal to the life that player lost this turn. (Damage causes loss of life.)","6/6",["Flying"]],
  ["Maha, Its Feathers Night","{3}{B}{B}","Legendary Creature — Elemental Bird","Flying, trample\nWard—Discard a card.\nCreatures your opponents control have base toughness 1.","6/5",["Flying","Trample","Ward"]],
  ["Varragoth, Bloodsky Sire","{2}{B}","Legendary Creature — Demon Rogue","Deathtouch\nBoast — {1}{B}: Target player searches their library for a card, then shuffles and puts that card on top. (Activate only if this creature attacked this turn and only once each turn.)","2/3",["Boast","Deathtouch"]],
  ["Nighthawk Scavenger","{1}{B}{B}","Creature — Vampire Rogue","Flying, deathtouch, lifelink\nNighthawk Scavenger's power is equal to 1 plus the number of card types among cards in your opponents' graveyards.","1+*/3",["Deathtouch","Flying","Lifelink"]],
];
const TWO = [
  ['transform', ["Matzalantli, the Great Door", "{3}", "Legendary Artifact", "{T}: Draw a card, then discard a card.\n{4}, {T}: Transform Matzalantli. Activate only if there are four or more permanent types among cards in your graveyard. (Artifact, battle, creature, enchantment, land, and planeswalker are permanent types.)", "", ["Transform", "Fathomless descent"]],
    ["The Core", "", "Legendary Land", "(Transforms from Matzalantli.)\nFathomless descent — {T}: Add X mana of any one color, where X is the number of permanent cards in your graveyard."]],
  ['adventure', ["Monster Manual", "{3}{G}", "Artifact — Book", "{1}{G}, {T}: You may put a creature card from your hand onto the battlefield.", "", ["Mill"]],
    ["Zoological Study", "{2}{G}", "Sorcery — Adventure", "Mill five cards, then return a creature card milled this way to your hand. (Then exile this card. You may cast the artifact later from exile.)"]],
  ['split', ["Walk-In Closet", "{2}{G}", "Enchantment — Room", "You may play lands from your graveyard.\n(You may cast either half. That door unlocks on the battlefield. As a sorcery, you may pay the mana cost of a locked door to unlock it.)", "", []],
    ["Forgotten Cellar", "{3}{G}{G}", "Enchantment — Room", "When you unlock this door, you may cast spells from your graveyard this turn, and if a card would be put into your graveyard from anywhere this turn, exile it instead.\n(You may cast either half. That door unlocks on the battlefield. As a sorcery, you may pay the mana cost of a locked door to unlock it.)"]],
  ['transform', ["Urabrask", "{2}{R}{R}", "Legendary Creature — Phyrexian Praetor", "First strike\nWhenever you cast an instant or sorcery spell, Urabrask deals 1 damage to target opponent. Add {R}.\n{R}: Exile Urabrask, then return it to the battlefield transformed under its owner's control. Activate only as a sorcery and only if you've cast three or more instant and/or sorcery spells this turn.", "4/4", ["Transform", "First strike", "Treasure"]],
    ["The Great Work", "", "Enchantment — Saga", "(As this Saga enters and after your draw step, add a lore counter.)\nI — This Saga deals 3 damage to target opponent and each creature they control.\nII — Create three Treasure tokens.\nIII — Until end of turn, you may cast instant and sorcery spells from any graveyard. If a spell cast this way would be put into a graveyard, exile it instead. Exile this Saga, then return it to the battlefield (front face up)."]],
];
const { db, start: begin, use, life, toks, field, kill, names, step, nextTurn, pool, stops } = widenTable([...REAL, ...TWO.map(([layout, f, k], i) => twoFaced(layout, f, k, 900 + i))], [
  ['Isle', '', 'Basic Land — Island', '({T}: Add {U}.)'], ['Mount', '', 'Basic Land — Mountain', '({T}: Add {R}.)'], ['Cave', '', 'Land — Cave', '{T}: Add {C}.'],
  ['Squad', '{W}', 'Sorcery', 'Create two 1/1 white Soldier creature tokens.'], ['Hero', '{1}{W}', 'Legendary Creature — Human', 'When this creature enters, you gain 1 life.', '2/2'], ['Zap', '{R}', 'Instant', 'Zap deals 3 damage to target creature.'],
  ['Rune', '{W}', 'Enchantment', ''], ['Tapper', '{1}{G}', 'Creature — Elf', '{T}: Add {G}.', '1/1'], ['Pinger', '{1}{U}', 'Creature — Wizard', '{U}, {T}: Draw a card.', '1/1'], ['Mend', '{W}', 'Sorcery', 'You gain 3 life.'],
  ['Walker', '{3}{U}', 'Legendary Planeswalker — Jace', '+1: Draw a card.', '4', []], ['Wyrm', '{4}{R}', 'Legendary Creature — Dragon', 'Flying', '4/4', ['Flying']], ['Ripple', '{1}{U}', 'Sorcery — Omen', 'Draw a card.'],
  ['Crackle', '{X}{R}', 'Sorcery', 'Crackle deals X damage to each opponent.'], ['Mourner', '{2}{B}', 'Creature — Zombie', 'Whenever another creature dies, you gain 1 life.', '1/1'], ['Peek', '{U}', 'Instant', 'Draw a card.'],
  ['Shark', '{B}', 'Creature — Fish', '', '3/3'], ['Junker', '{R}', 'Instant', 'Exile the top card of your library. You may play it this turn.'], ['Wall', '{W}', 'Creature — Wall', 'Defender', '0/7', ['Defender']], ['Nap', '{G}', 'Sorcery', 'Tap target creature.'],
]);
// the plain cards the tests play with are in every deck
const start = (cards, opts) => begin([...cards, 'Rock', 'Giant', 'Study', 'Leech', 'Nope', 'Golem', 'Isle', 'Mount', 'Squad', 'Hero', 'Zap', 'Rune', 'Tapper', 'Pinger', 'Mend', 'Bulk', 'Peek', 'Shark'], opts);
const manaOf = (x, u) => manaAbilitiesOf(x.g, x.o(u)).flatMap((a) => a.choices.map((c) => c.join('')));
const hand = (x, p) => x.mine(p, 'hand').length;
const act = (x, p, a) => { x.g.act(p.id, a); x.s(); };
const land = (x, p, uid, extra = {}) => act(x, p, { type: 'move', uid, to: 'battlefield', play: true, ...extra });
// the top cards of a library, in order (several of the same name too)
const stack = (x, p, ...ns) => { const lib = x.mine(p, 'library'), used = []; for (const n of ns) { const u = lib.find((v) => x.g.cardName(x.o(v)) === n && !used.includes(v)); if (u) used.push(u); } lib.splice(0, lib.length, ...used, ...lib.filter((u) => !used.includes(u))); };
const has = (x, u, k) => x.ch(u).keywords.has(k);
const pt = (x, u) => [x.ch(u).power, x.ch(u).toughness];
const face = (x, p, u, i = 0) => castableFor(x.g, p.id)[u]?.[i];
const exiled = (x, n) => x.g.zones.exile.find((u) => x.g.cardName(x.o(u)) === n);
// on the stack and not resolved yet
const put = (x, p, n, extra = {}) => { const uid = extra.uid || x.toHand(x.g, p.id, n); x.g.act(p.id, { type: 'cast', ...extra, uid }); return x.g.zones.stack.at(-1); };
const answerAll = (x, f = (c) => c.options.slice(0, Math.max(1, c.min)).map((o) => o.value)) => { for (let i = 0; i < 12 && x.g.choices.length; i++) x.say(...f(x.g.choices[0])); };
const myTurn = (x, p) => { do nextTurn(x); while (x.g.turn.active !== p.id); step(x, 'main1'); };
const alive = (x, u) => x.o(u)?.zone === 'battlefield';
const emptyHand = (x, p) => { for (const u of [...x.mine(p, 'hand')]) act(x, p, { type: 'move', uid: u, to: 'library' }); };
// no blocks, then on to the next combat's attackers
const again = (x, p, at) => { for (let i = 0, was = x.g.turn.combats; i < 12 && !(x.g.turn.step === 'attackers' && x.g.turn.combats > was); i++) act(x, x.g.turn.step === 'blockers' && !x.g.combat.blocksDone.includes(at.id) ? at : p, { type: x.g.turn.step === 'blockers' && !x.g.combat.blocksDone.includes(at.id) ? 'declareBlockers' : 'nextStep' }); };
const fresh = (x, u) => { x.o(u).tapped = false; };

test('every one of them runs fully', () => {
  const all = [...REAL.map((r) => r[0]), ...TWO.map(([, f, k]) => `${f[0]} // ${k[0]}`)];
  assert.equal(all.length, 47);
  for (const n of all) assert.equal(scriptStatus(db.named(n)), 'full', n);
  for (const n of Object.keys(WIDEN11_SCRIPTS)) assert.ok(all.some((r) => r === n || r.split(' // ').includes(n)), `${n} is tested here`);
});
const matchesType = (x, u, t) => matches(x.g, `permanent.${t}`, x.o(u), {});

// ---- mana, lands and casting ----
test('Mutavault: a 2/2 of every creature type until end of turn, and still a land', () => {
  const x = start(['Mutavault', 'Lion Sash']), { a } = x, m = x.on(a, 'Mutavault'); assert.equal(x.ch(m).creature, false);
  use(x, a, m, /2\/2/); assert.deepEqual(pt(x, m), [2, 2]); assert.match(x.ch(m).type, /Land/); assert.ok(x.ch(m).creature);
  const all = x.g.zones.battlefield.filter((u) => x.g.objects.get(u) && matchesType(x, u, 'Elf') && matchesType(x, u, 'Dragon')); assert.deepEqual(all, [m]);
  nextTurn(x); assert.equal(x.ch(m).creature, false); assert.equal(matchesType(x, m, 'Elf'), false);
});
test('Inkmoth Nexus: poison from a 1/1 flyer', () => {
  const x = start(['Inkmoth Nexus']), { a, b } = x, m = x.on(a, 'Inkmoth Nexus'); use(x, a, m, /1\/1/); assert.deepEqual(pt(x, m), [1, 1]); assert.ok(has(x, m, 'flying')); assert.match(x.ch(m).type, /Artifact.*Land|Land.*Artifact/);
  x.fight(a, [m], b); assert.equal(x.g.playerById(b.id).poison, 1); assert.equal(life(x, b), x.g.mode.life);
});
test('Maelstrom of the Spirit Dragon: its colors only for Dragons and Omens; it finds a Dragon', () => {
  const x = start(['Maelstrom of the Spirit Dragon', 'Wyrm', 'Ripple'], { lands: 0 }), { a } = x, m = x.on(a, 'Maelstrom of the Spirit Dragon'); x.on(a, 'Mount');
  const om = x.toHand(x.g, a.id, 'Ripple'), h = x.toHand(x.g, a.id, 'Pinger'); assert.equal(face(x, a, om).ok, true); assert.equal(face(x, a, h).ok, false);
  for (let i = 0; i < 3; i++) x.on(a, 'Rock'); const w = x.toHand(x.g, a.id, 'Wyrm'); assert.equal(face(x, a, w).ok, true);
  const n = names(x, a, 'hand').filter((q) => q === 'Wyrm').length; use(x, a, m, /Dragon card/); x.say('Wyrm'); assert.equal(names(x, a, 'hand').filter((q) => q === 'Wyrm').length, n + 1); assert.ok(!alive(x, m));
});
test('Defense Grid: {3} more, except on your own turn', () => {
  const x = start(['Defense Grid']), { a, b } = x; x.on(a, 'Defense Grid'); assert.equal(face(x, a, x.toHand(x.g, a.id, 'Peek')).cost, '{U}'); assert.equal(face(x, b, x.toHand(x.g, b.id, 'Peek')).cost, '{3}{U}');
  nextTurn(x); assert.equal(face(x, b, x.toHand(x.g, b.id, 'Peek')).cost, '{U}'); assert.equal(face(x, a, x.toHand(x.g, a.id, 'Peek')).cost, '{3}{U}');
});
test('Helm of Awakening: {1} less for everyone', () => {
  const x = start(['Helm of Awakening']), { a, b } = x; x.on(a, 'Helm of Awakening'); for (const p of [a, b]) { assert.equal(face(x, p, x.toHand(x.g, p.id, 'Giant')).cost, '{3}{R}'); assert.equal(face(x, p, x.toHand(x.g, p.id, 'Bear')).cost, '{R}'); }
});
test('Deafening Silence: one noncreature spell each turn, for each player; creatures as many as you like', () => {
  const x = start(['Deafening Silence']), { a, b } = x; x.on(b, 'Deafening Silence'); x.play(a, 'Mend'); const u = x.toHand(x.g, a.id, 'Mend');
  assert.match(face(x, a, u).late, /one noncreature/); stops(x, () => x.play(a, 'Mend'), /one noncreature/); x.play(a, 'Bear'); x.play(a, 'Bear'); assert.equal(field(x, a, 'Bear').length, 2);
  assert.equal(face(x, b, x.toHand(x.g, b.id, 'Peek')).late, null); x.play(b, 'Peek'); assert.match(face(x, b, x.toHand(x.g, b.id, 'Peek')).late, /one noncreature/); nextTurn(x); step(x, 'main1'); x.play(b, 'Mend');
});
test('As Foretold: a time counter each upkeep; one spell a turn free up to that mana value', () => {
  const x = start(['As Foretold', 'Crackle']), { a, b } = x, f = x.on(a, 'As Foretold'); myTurn(x, a); assert.equal(x.o(f).counters.time, 1);
  const bear = x.toHand(x.g, a.id, 'Bear'), giant = x.toHand(x.g, a.id, 'Giant'); assert.ok(face(x, a, bear).alts?.some((q) => q.alt === 'free')); assert.ok(!face(x, a, giant).alts?.length);
  const free = () => x.g.zones.battlefield.filter((u) => x.o(u).controller === a.id && !x.o(u).tapped).length; const n = free();
  const c = x.toHand(x.g, a.id, 'Crackle'); stops(x, () => act(x, a, { type: 'cast', uid: c, alt: 'free', x: 4 }), /X is 0/);
  act(x, a, { type: 'cast', uid: bear, alt: 'free' }); assert.equal(free(), n + 1); assert.ok(!face(x, a, x.toHand(x.g, a.id, 'Bear')).alts?.length); // once each turn
  nextTurn(x); assert.ok(face(x, a, x.toHand(x.g, a.id, 'Peek')).alts?.length); assert.ok(b);
});
test("Teferi's Puzzle Box: the hand to the bottom, then as many new cards", () => {
  const x = start(["Teferi's Puzzle Box"]), { a, b } = x; x.on(a, "Teferi's Puzzle Box"); emptyHand(x, b); const u = x.toHand(x.g, b.id, 'Giant'), n = x.mine(b, 'library').length; nextTurn(x); step(x, 'main1');
  assert.equal(hand(x, b), 2); assert.equal(x.mine(b, 'library').length, n - 1); assert.ok(!x.mine(b, 'hand').includes(u)); assert.ok(names(x, b, 'library').slice(-2).includes('Giant'));
});

// ---- creatures ----
test("Dragon's Rage Channeler: surveil for noncreature spells; delirium makes it a 3/3 flyer that has to attack", () => {
  const x = start(["Dragon's Rage Channeler"]), { a, b } = x, d = x.on(a, "Dragon's Rage Channeler"); x.play(a, 'Mend'); const pk = x.g.playerById(a.id).peek; assert.ok(pk); act(x, a, { type: 'peekDone', graveyard: pk.uids || pk.cards });
  assert.deepEqual(pt(x, d), [1, 1]); for (const n of ['Bear', 'Rock', 'Rune']) x.dead(a, n); assert.deepEqual(pt(x, d), [3, 3]); assert.ok(has(x, d, 'flying'));
  step(x, 'attackers'); stops(x, () => x.g.act(a.id, { type: 'declareAttackers' }), /attacks each combat/); assert.ok(b);
});
test('Lion Sash: it eats graveyards, and an attached one passes its counters on', () => {
  const x = start(['Lion Sash']), { a, b } = x, s = x.on(a, 'Lion Sash'), bear = x.on(a, 'Bear'), rock = x.dead(b, 'Rock'), bolt = x.dead(b, 'Bolt');
  use(x, a, s, /graveyard/, { targets: [rock] }); assert.equal(x.plus(s), 1); use(x, a, s, /graveyard/, { targets: [bolt] }); assert.equal(x.plus(s), 1); assert.ok(exiled(x, 'Bolt')); assert.deepEqual(pt(x, s), [2, 2]);
  use(x, a, s, /Reconfigure|Attach/i, { targets: [bear] }); assert.deepEqual(pt(x, bear), [3, 3]); assert.equal(x.ch(s).creature, false);
});
test('Guardian of Faith: the creatures you choose phase out until your next turn', () => {
  const x = start(['Guardian of Faith']), { a, b } = x, one = x.on(a, 'Bear'), two = x.on(a, 'Giant'), three = x.on(a, 'Golem'); x.on(b, 'Bear'); x.play(a, 'Guardian of Faith'); x.say(one, two);
  assert.ok(!alive(x, one) && !alive(x, two)); assert.ok(alive(x, three)); nextTurn(x); assert.ok(!alive(x, one)); nextTurn(x); assert.ok(alive(x, one) && alive(x, two));
});
test('Phyrexian Obliterator: whoever hurts it sacrifices that much, in combat or not', () => {
  const x = start(['Phyrexian Obliterator'], { lands: 4 }), { a, b } = x, o = x.on(b, 'Phyrexian Obliterator'), n = () => x.g.zones.battlefield.filter((u) => x.o(u).controller === a.id).length;
  const was = n(); x.play(a, 'Zap', { targets: [o] }); assert.equal(x.g.choices[0].pid, a.id); x.say(...x.g.choices[0].options.slice(0, 3).map((q) => q.value)); assert.equal(n(), was - 3); assert.ok(alive(x, o));
  const y = start(['Phyrexian Obliterator'], { lands: 6 }), ob = y.on(y.b, 'Phyrexian Obliterator'), g = y.on(y.a, 'Giant'); y.fight(y.a, [g], y.b, [[ob, g]]); // it dies too, and its trigger still counts
  assert.equal(y.g.choices[0].pid, y.a.id); assert.equal(y.g.choices[0].min, 5); assert.ok(b);
});
test('Kazuul: an Ogre for each creature attacking you, unless its controller pays {3}', () => {
  const x = start(['Kazuul, Tyrant of the Cliffs'], { lands: 3 }), { a, b } = x; x.on(b, 'Kazuul, Tyrant of the Cliffs'); const one = x.on(a, 'Bear'), two = x.on(a, 'Bear'); x.attack(a, [one, two], b);
  assert.equal(x.g.choices[0].pid, a.id); x.say('pay'); assert.equal(x.g.choices.length, 0); assert.equal(toks(x, 'Ogre').length, 1); assert.equal(toks(x, 'Ogre')[0].controller, b.id); assert.deepEqual(pt(x, toks(x, 'Ogre')[0].uid), [3, 3]);
});
test('Ob Nixilis, the Fallen: landfall drains three and he grows by three, if you like', () => {
  const x = start(['Ob Nixilis, the Fallen']), { a, b } = x, o = x.on(a, 'Ob Nixilis, the Fallen'), l = life(x, b); land(x, a, x.toHand(x.g, a.id, 'Isle')); x.say(b.id); assert.equal(life(x, b), l - 3); assert.deepEqual(pt(x, o), [6, 6]);
  x.on(a, 'Isle'); x.say(); assert.equal(life(x, b), l - 3); assert.deepEqual(pt(x, o), [6, 6]);
});
test('Inti: a discard as you attack grows an attacker and lends you a card', () => {
  const x = start(['Inti, Seneschal of the Sun']), { a, b } = x, i = x.on(a, 'Inti, Seneschal of the Sun'), bear = x.on(a, 'Bear'); x.on(a, 'Golem'); emptyHand(x, a); x.toHand(x.g, a.id, 'Mend'); x.toHand(x.g, a.id, 'Mend'); stack(x, a, 'Shark');
  x.attack(a, [i, bear], b); x.say('Mend'); const c = x.g.choices[0]; assert.equal(c.options.length, 2); x.say(bear); assert.equal(x.plus(bear), 1); assert.ok(has(x, bear, 'trample')); assert.ok(exiled(x, 'Shark')); x.hit(); step(x, 'main2'); assert.equal(face(x, a, exiled(x, 'Shark')).now, true);
});
test('Drivnod: death triggers twice; three creature cards make it indestructible', () => {
  const x = start(['Drivnod, Carnage Dominus', 'Mourner']), { a } = x, d = x.on(a, 'Drivnod, Carnage Dominus'); x.on(a, 'Mourner'); const l = life(x, a); kill(x, a, x.on(a, 'Bear')); assert.equal(life(x, a), l + 2);
  x.dead(a, 'Giant'); stops(x, () => use(x, a, d, /indestructible/), /creature cards/); x.dead(a, 'Golem'); use(x, a, d, /indestructible/); assert.ok(has(x, d, 'indestructible')); assert.equal(names(x, a, 'graveyard').length, 0);
});
test('Solitude: a sword on legs, cast or evoked for a white card', () => {
  const x = start(['Solitude'], { lands: 0 }), { a, b } = x, g = x.on(b, 'Giant'), s = x.toHand(x.g, a.id, 'Solitude'), l = life(x, b); emptyHand(x, a); const u = x.toHand(x.g, a.id, 'Solitude'); x.toHand(x.g, a.id, 'Mend');
  nextTurn(x); act(x, a, { type: 'cast', uid: u, alt: 'evoke' }); answerAll(x, (c) => (c.options.some((q) => q.value === g) ? [g] : c.options.slice(0, c.min).map((q) => q.value))); assert.ok(exiled(x, 'Giant')); assert.equal(life(x, b), l + 5); assert.ok(exiled(x, 'Mend')); assert.equal(field(x, a, 'Solitude').length, 0); assert.ok(s);
});
test('Multani: as big as your lands and the lands in your graveyard; back to hand for two lands', () => {
  const x = start(["Multani, Yavimaya's Avatar"], { lands: 5 }), { a } = x, m = x.on(a, "Multani, Yavimaya's Avatar"); assert.deepEqual(pt(x, m), [5, 5]); x.dead(a, 'Isle'); assert.deepEqual(pt(x, m), [6, 6]);
  kill(x, a, m); const g = x.mine(a, 'graveyard').at(-1), lands = field(x, a, 'Rainbow').slice(0, 2); use(x, a, g, /graveyard to your hand/, { sacrifice: lands }); assert.ok(names(x, a, 'hand').includes("Multani, Yavimaya's Avatar")); assert.equal(field(x, a, 'Rainbow').length, 3); assert.equal(names(x, a, 'hand').filter((n) => n === 'Rainbow').length >= 2, true);
});
test('Crystal Barricade: you have hexproof; your other creatures take no noncombat damage', () => {
  const x = start(['Crystal Barricade']), { a, b } = x, w = x.on(b, 'Crystal Barricade'), bear = x.on(b, 'Bear'), mine = x.on(a, 'Giant'); x.play(a, 'Zap', { targets: [bear] }); assert.ok(alive(x, bear)); x.play(a, 'Zap', { targets: [w] }); assert.equal(x.o(w).damage, 3);
  stops(x, () => x.play(a, 'Leech', { targets: [b.id] }), /target/i); x.fight(a, [mine], b, [[bear, mine]]); assert.ok(!alive(x, bear)); assert.ok(has(x, w, 'defender'));
});
test('Aven Interrupter: the spell is plotted, for later and free, but for {2} while the Interrupter is there', () => {
  const x = start(['Aven Interrupter'], { lands: 5 }), { a, b } = x; myTurn(x, b); const g = put(x, b, 'Giant'); x.g.act(a.id, { type: 'cast', uid: x.toHand(x.g, a.id, 'Aven Interrupter') }); x.s(); if (x.g.choices.length) x.say(g);
  const u = exiled(x, 'Giant'); assert.ok(u); assert.equal(field(x, b, 'Giant').length, 0); assert.ok(face(x, b, u)?.now !== true); myTurn(x, b); assert.equal(face(x, b, u).cost, '{2}'); assert.equal(face(x, b, u).now, true);
  const bird = field(x, a, 'Aven Interrupter')[0]; kill(x, a, bird); assert.equal(face(x, b, u).cost, '{0}'); act(x, b, { type: 'cast', uid: u }); assert.equal(field(x, b, 'Giant').length, 1);
});
test('Port Razer: another combat for each player it hits, never the same one twice', () => {
  const x = start(['Port Razer'], { n: 3 }), { a, b, c } = x, r = x.on(a, 'Port Razer'), bear = x.on(a, 'Bear'); x.attack(a, [r, bear], b); again(x, a, b); assert.equal(x.o(r).tapped, false); assert.equal(x.o(bear).tapped, false);
  assert.match(cantAttack(x.g, x.o(r), b.id), /can't attack that player/); assert.equal(cantAttack(x.g, x.o(r), c.id), null); assert.equal(cantAttack(x.g, x.o(bear), b.id), null); x.attack(a, [r], c); again(x, a, c); assert.match(cantAttack(x.g, x.o(r), c.id), /can't/);
  myTurn(x, a); step(x, 'attackers'); assert.equal(cantAttack(x.g, x.o(r), b.id), null);
});
test('The Council of Four: the second card and the second spell on a player’s own turn', () => {
  const x = start(['The Council of Four']), { a, b } = x; x.on(a, 'The Council of Four'); emptyHand(x, a); x.play(b, 'Peek'); x.play(b, 'Peek'); assert.equal(hand(x, a), 0); assert.equal(toks(x, 'Knight').length, 0); // on your turn, not theirs
  nextTurn(x); step(x, 'main1'); const h = hand(x, a); x.play(b, 'Mend'); assert.equal(toks(x, 'Knight').length, 0); x.play(b, 'Peek'); assert.equal(hand(x, a), h + 1); assert.equal(toks(x, 'Knight')[0].controller, a.id); x.play(b, 'Mend'); assert.equal(toks(x, 'Knight').length, 1);
});
test('Drana and Linvala: their creatures’ abilities are yours, for mana of any color, and not theirs', () => {
  const x = start(['Drana and Linvala'], { lands: 0 }), { a, b } = x, d = x.on(a, 'Drana and Linvala'), p = x.on(b, 'Pinger'); x.on(b, 'Isle'); x.on(a, 'Mount'); const h = hand(x, a);
  assert.equal(manaOf(x, d).length, 0); use(x, a, d, /Draw a card/); assert.equal(hand(x, a), h + 1); assert.ok(x.o(d).tapped); stops(x, () => use(x, b, p, /Draw a card/), /can't be activated/);
  x.on(b, 'Tapper'); assert.deepEqual(manaOf(x, d), ['G']); const e = x.on(b, 'Drana and Linvala'); assert.ok(e); assert.ok(manaOf(x, d).includes('G')); // two of them don't go round for ever
});
test('Temur Sabertooth: indestructible for a creature picked up', () => {
  const x = start(['Temur Sabertooth']), { a } = x, t = x.on(a, 'Temur Sabertooth'), bear = x.on(a, 'Bear'); use(x, a, t, /return another/); x.say(); assert.ok(alive(x, bear)); assert.ok(!has(x, t, 'indestructible'));
  use(x, a, t, /return another/); x.say(bear); assert.ok(!alive(x, bear)); assert.ok(has(x, t, 'indestructible')); nextTurn(x); assert.ok(!has(x, t, 'indestructible'));
});
test('Archfiend of Despair and Wound Reflection: what was lost is lost again; no life for opponents', () => {
  const x = start(['Archfiend of Despair']), { a, b } = x; x.on(a, 'Archfiend of Despair'); const l = life(x, b); x.play(b, 'Peek'); x.play(a, 'Leech', { targets: [b.id] }); assert.equal(life(x, b), l - 3); step(x, 'end'); x.s(); nextTurn(x); assert.equal(life(x, b), l - 6);
  step(x, 'main1'); x.play(b, 'Mend'); assert.equal(life(x, b), l - 6); const m = life(x, a); nextTurn(x); assert.equal(life(x, a), m);
  const y = start(['Wound Reflection']); y.on(y.a, 'Wound Reflection'); const k = life(y, y.b); y.play(y.a, 'Leech', { targets: [y.b.id] }); y.play(y.a, 'Leech', { targets: [y.b.id] }); nextTurn(y); assert.equal(life(y, y.b), k - 12);
});
test('Maha: opponents’ creatures have base toughness 1; ward costs a card', () => {
  const x = start(['Maha, Its Feathers Night'], { lands: 9 }), { a, b } = x, g = x.on(b, 'Giant'), mine = x.on(a, 'Giant'); x.o(g).counters['+1/+1'] = 1; const m = x.on(a, 'Maha, Its Feathers Night'); assert.deepEqual(pt(x, g), [6, 2]); assert.deepEqual(pt(x, mine), [5, 5]);
  const h = hand(x, b); x.play(b, 'Zap', { targets: [m] }); assert.equal(x.g.choices[0].pid, b.id); assert.ok(h >= 0); assert.ok(x.g.choices[0].options.length > 1);
});
test('Varragoth: after attacking, a tutor to the top for any player, once a turn', () => {
  const x = start(['Varragoth, Bloodsky Sire']), { a, b } = x, v = x.on(a, 'Varragoth, Bloodsky Sire'); stops(x, () => use(x, a, v, /Boast/, { targets: [a.id] }), /condition/); x.fight(a, [v], b); step(x, 'main2'); use(x, a, v, /Boast/, { targets: [a.id] }); assert.equal(x.g.choices[0].pid, a.id); x.say('Giant');
  assert.equal(names(x, a, 'library')[0], 'Giant'); stops(x, () => use(x, a, v, /Boast/, { targets: [b.id] }), /once each turn/);
});
test('Nighthawk Scavenger: 1 plus the card types in opponents’ graveyards', () => {
  const x = start(['Nighthawk Scavenger']), { a, b } = x, n = x.on(a, 'Nighthawk Scavenger'); assert.deepEqual(pt(x, n), [1, 3]); x.dead(b, 'Golem'); assert.deepEqual(pt(x, n), [3, 3]); x.dead(b, 'Bolt'); x.dead(b, 'Bolt'); x.dead(a, 'Isle'); assert.deepEqual(pt(x, n), [4, 3]);
});

// ---- artifacts ----
test('Contagion Engine: a -1/-1 counter on each of their creatures, then two more', () => {
  const x = start(['Contagion Engine']), { a, b } = x, g = x.on(b, 'Giant'), bear = x.on(b, 'Shark'), mine = x.on(a, 'Bear'); x.play(a, 'Contagion Engine'); x.say(b.id); assert.deepEqual(pt(x, g), [4, 4]); assert.deepEqual(pt(x, bear), [2, 2]); assert.deepEqual(pt(x, mine), [2, 2]);
  myTurn(x, a); use(x, a, field(x, a, 'Contagion Engine')[0], /Proliferate/); x.say(g, bear); x.say(g); assert.deepEqual(pt(x, g), [2, 2]); assert.deepEqual(pt(x, bear), [1, 1]);
});
test('Halo Fountain: untapped creatures pay for tokens, cards and the game', () => {
  const x = start(['Halo Fountain'], { lands: 9 }), { a, b } = x, h = x.on(a, 'Halo Fountain'), bears = [x.on(a, 'Bear'), x.on(a, 'Bear')]; stops(x, () => use(x, a, h, /Citizen/), /not enough|untap 1/); for (const u of bears) x.o(u).tapped = true;
  use(x, a, h, /Citizen/, { tapFor: [bears[1]] }); assert.equal(x.o(bears[1]).tapped, false); assert.equal(x.o(bears[0]).tapped, true); assert.deepEqual(pt(x, toks(x, 'Citizen')[0].uid), [1, 1]);
  fresh(x, h); x.o(bears[1]).tapped = true; const n = hand(x, a); use(x, a, h, /Draw a card/); assert.equal(hand(x, a), n + 1); assert.ok(bears.every((u) => !x.o(u).tapped));
  fresh(x, h); for (const u of field(x, a, 'Rainbow')) x.o(u).tapped = false; for (let i = 0; i < 4; i++) x.play(a, 'Squad'); for (let i = 0; i < 4; i++) x.on(a, 'Golem'); for (const u of field(x, a, 'Rainbow')) x.o(u).tapped = false; for (const o of x.g.zones.battlefield.map((u) => x.o(u))) if (x.ch(o.uid).creature) o.tapped = true;
  use(x, a, h, /win the game/); assert.equal(x.g.phase !== 'playing' || x.g.playerById(b.id).lost, true);
});
test("Norn's Annex: {W} or 2 life for each creature attacking you or your planeswalkers", () => {
  const x = start(["Norn's Annex", 'Walker'], { lands: 1 }), { a, b } = x; x.on(b, "Norn's Annex"); const w = x.on(b, 'Walker'); x.o(w).counters.loyalty = 4; const bears = [x.on(a, 'Bear'), x.on(a, 'Bear')], l = life(x, a); step(x, 'attackers');
  x.g.act(a.id, { type: 'attack', uid: bears[0], target: b.id }); x.g.act(a.id, { type: 'attack', uid: bears[1], at: w }); assert.equal(attackTax(x.g, x.g.playerById(a.id)).pips, '{W/P}{W/P}'); assert.deepEqual(x.g.stateFor(a.id).mana.attackCost, { n: 0, pips: '{W/P}{W/P}', ok: true, to: [b.id] });
  act(x, a, { type: 'declareAttackers' }); assert.equal(life(x, a), l - 2); assert.equal(x.o(field(x, a, 'Rainbow')[0]).tapped, true); assert.ok(x.g.combat.declared);
});

// ---- enchantments ----
test('Passionate Archaeologist: your commander burns for spells cast from exile', () => {
  const x = start(['Passionate Archaeologist', 'Junker']), { a, b } = x, c = x.on(a, 'Giant'); x.o(c).isCommander = true; x.on(a, 'Passionate Archaeologist'); const l = life(x, b); stack(x, a, 'Giant'); x.play(a, 'Junker'); assert.equal(life(x, b), l);
  for (const u of field(x, a, 'Rainbow')) fresh(x, u); act(x, a, { type: 'cast', uid: exiled(x, 'Giant') }); assert.equal(life(x, b), l - 5);
});
test('Touch the Spirit Realm: a home for one thing; or a short trip, from the hand', () => {
  const x = start(['Touch the Spirit Realm']), { a, b } = x, g = x.on(b, 'Giant'); x.play(a, 'Touch the Spirit Realm'); x.say(g); assert.ok(exiled(x, 'Giant')); kill(x, a, field(x, a, 'Touch the Spirit Realm')[0]); assert.equal(field(x, b, 'Giant').length, 1);
  const t = x.toHand(x.g, a.id, 'Touch the Spirit Realm'), now = field(x, b, 'Giant')[0]; use(x, a, t, /Channel/, { targets: [now] }); assert.ok(exiled(x, 'Giant')); assert.ok(names(x, a, 'graveyard').includes('Touch the Spirit Realm')); nextTurn(x); assert.equal(field(x, b, 'Giant').length, 1);
});
test('Witness Protection: a 1/1 green and white Citizen with a new name, still legendary', () => {
  const x = start(['Witness Protection', 'Wyrm']), { a, b } = x, w = x.on(b, 'Wyrm'), t = x.on(b, 'Tapper'); x.play(a, 'Witness Protection', { targets: [w] }); const c = x.ch(w); assert.deepEqual(pt(x, w), [1, 1]); assert.equal(c.name, 'Legitimate Businessperson'); assert.equal(c.type, 'Legendary Creature — Citizen'); assert.deepEqual([...c.colors].sort(), ['G', 'W']); assert.ok(!c.keywords.has('flying'));
  x.play(a, 'Witness Protection', { targets: [t] }); assert.equal(x.ch(t).type, 'Creature — Citizen'); assert.equal(manaOf(x, t).length, 0);
});
test('Walk-In Closet // Forgotten Cellar: each door on its own', () => {
  const x = start(['Walk-In Closet // Forgotten Cellar'], { lands: 9 }), { a } = x, room = 'Walk-In Closet // Forgotten Cellar', isle = x.dead(a, 'Isle'); stops(x, () => land(x, a, isle), /graveyard/);
  x.play(a, room, { face: 0 }); const r = field(x, a, room)[0]; assert.ok(r); land(x, a, isle); assert.equal(field(x, a, 'Isle').length, 1); assert.equal(x.g.stateFor(a.id).mana.abilities[r].find((q) => /Closet/.test(q.text)).ok, false);
  const shark = x.dead(a, 'Shark'), before = face(x, a, shark); assert.ok(!before); use(x, a, r, /Unlock Forgotten Cellar/); assert.equal(face(x, a, shark).now, true); stops(x, () => use(x, a, r, /Unlock Forgotten Cellar/), /already unlocked/);
  act(x, a, { type: 'cast', uid: shark }); assert.equal(field(x, a, 'Shark').length, 1); kill(x, a, field(x, a, 'Shark')[0]); assert.ok(exiled(x, 'Shark')); x.dead; nextTurn(x); kill(x, a, x.on(a, 'Bear')); assert.ok(names(x, a, 'graveyard').includes('Bear'));
});
test('Forgotten Cellar cast first: its door is the open one, and an instant cast from the graveyard is exiled', () => {
  const x = start(['Walk-In Closet // Forgotten Cellar'], { lands: 9 }), { a } = x, room = 'Walk-In Closet // Forgotten Cellar', isle = x.dead(a, 'Isle'), peek = x.dead(a, 'Peek'); x.play(a, room, { face: 1 }); const h = hand(x, a); act(x, a, { type: 'cast', uid: peek }); assert.equal(hand(x, a), h + 1); assert.ok(exiled(x, 'Peek'));
  stops(x, () => land(x, a, isle), /graveyard/); use(x, a, field(x, a, room)[0], /Unlock Walk-In Closet/); land(x, a, isle); assert.equal(field(x, a, 'Isle').length, 1);
  const y = start([room]); y.on(y.a, room); assert.ok(field(y, y.a, room)[0]); assert.ok(!face(y, y.a, y.dead(y.a, 'Peek'))); // put there without being cast: both doors are shut
});

// ---- instants and sorceries ----
test('Winds of Abandon: a Path at sorcery speed, or everything for six', () => {
  const x = start(['Winds of Abandon']), { a, b } = x, g = x.on(b, 'Giant'); x.on(b, 'Bear'); x.on(b, 'Bear'); const mine = x.on(a, 'Bear'), n = field(x, b, 'Mount').length; x.play(a, 'Winds of Abandon', { targets: [g] }); assert.ok(exiled(x, 'Giant')); x.say('Mount'); const m = field(x, b, 'Mount'); assert.equal(m.length, n + 1); assert.ok(x.o(m[0]).tapped);
  for (const u of field(x, a, 'Rainbow')) fresh(x, u); x.play(a, 'Winds of Abandon', { alt: 'overload' }); assert.equal(x.g.choices[0].pid, b.id); assert.equal(x.g.choices[0].max, 2); x.say('Mount', 'Isle'); assert.equal(field(x, b, 'Bear').length, 0); assert.ok(alive(x, mine)); assert.equal(field(x, b, 'Isle').length, 1); assert.equal(field(x, b, 'Mount').length, n + 2);
});
test("Angel's Grace: no losing and no one else winning this turn; damage stops at 1 life", () => {
  const x = start(["Angel's Grace"]), { a, b } = x; x.g.playerById(b.id).life = 2; x.play(b, "Angel's Grace"); x.play(a, 'Bolt', { targets: [b.id] }); assert.equal(life(x, b), 1); x.play(a, 'Leech', { targets: [b.id] }); assert.ok(life(x, b) < 1); assert.ok(!x.g.playerById(b.id).lost); assert.equal(x.g.winFor(a.id), false);
  const dead = () => x.g.events.some((e) => /is at 0 or less life/.test(e.text || '')); assert.equal(dead(), false); nextTurn(x); assert.equal(dead(), true);
  const y = start(["Angel's Grace"]); const u = y.toHand(y.g, y.b.id, 'Peek'); put(y, y.a, "Angel's Grace"); assert.match(face(y, y.b, u).late, /split second/);
});
test('Fists of Flame: +1/+0 for each card drawn this turn, its own included', () => {
  const x = start(['Fists of Flame']), { a } = x, bear = x.on(a, 'Bear'); x.play(a, 'Study'); const n = x.g.turn.drawn[a.id]; x.play(a, 'Fists of Flame', { targets: [bear] }); assert.deepEqual(pt(x, bear), [2 + n + 1, 2]); assert.ok(n >= 2); assert.ok(has(x, bear, 'trample'));
});
test('Eldritch Immunity: protection from every color, for one or for all', () => {
  const x = start(['Eldritch Immunity']), { a, b } = x, one = x.on(a, 'Bear'), two = x.on(a, 'Shark'); for (let i = 0; i < 3; i++) x.on(a, 'Rock'); x.play(a, 'Eldritch Immunity', { targets: [one] }); stops(x, () => x.play(b, 'Zap', { targets: [one] }), /target|protection/i); x.play(b, 'Zap', { targets: [two] }); assert.ok(!alive(x, two));
  const three = x.on(a, 'Shark'); x.play(a, 'Eldritch Immunity', { alt: 'overload' }); stops(x, () => x.play(b, 'Zap', { targets: [three] }), /target|protection/i);
});
test("Black Sun's Zenith: X -1/-1 counters on everything, then back into the library", () => {
  const x = start(["Black Sun's Zenith"]), { a, b } = x, g = x.on(b, 'Giant'), m = x.on(a, 'Bear'), n = names(x, a, 'library').filter((q) => q === "Black Sun's Zenith").length; x.play(a, "Black Sun's Zenith", { x: 2 }); assert.deepEqual(pt(x, g), [3, 3]); assert.ok(!alive(x, m)); assert.equal(names(x, a, 'library').filter((q) => q === "Black Sun's Zenith").length, n);
});
test('For the Common Good: X copies, all your tokens safe until your next turn, and life for each', () => {
  const x = start(['For the Common Good']), { a, b } = x; x.play(a, 'Squad'); const t = toks(x, 'Soldier')[0].uid, l = life(x, a); x.play(a, 'For the Common Good', { x: 2, targets: [t] }); assert.equal(toks(x, 'Soldier').length, 4); assert.equal(life(x, a), l + 4); assert.ok(toks(x, 'Soldier').every((o) => has(x, o.uid, 'indestructible')));
  nextTurn(x); assert.ok(has(x, t, 'indestructible')); nextTurn(x); assert.ok(!has(x, t, 'indestructible')); x.play(a, 'For the Common Good', { x: 0, targets: [t] }); assert.equal(toks(x, 'Soldier').length, 4); assert.ok(b);
});
test('Mutational Advantage: what has counters is safe from everything, and gets one more', () => {
  const x = start(['Mutational Advantage']), { a, b } = x, bear = x.on(a, 'Bear'), plain = x.on(a, 'Shark'), g = x.on(b, 'Giant'); x.o(bear).counters['+1/+1'] = 1; myTurn(x, b); x.play(a, 'Mutational Advantage'); x.say(bear); assert.equal(x.plus(bear), 2); assert.ok(has(x, bear, 'hexproof') && has(x, bear, 'indestructible')); assert.ok(!has(x, plain, 'hexproof'));
  x.fight(b, [g], a, [[bear, g]]); assert.equal(x.o(bear).damage, 0); nextTurn(x); assert.ok(!has(x, bear, 'hexproof'));
});
test('Improvisation Capstone: free spells off the top, and a copy again in each of your first main phases', () => {
  const x = start(['Improvisation Capstone']), { a, b } = x; stack(x, a, 'Mend', 'Isle', 'Hero', 'Rock', 'Giant'); const l = life(x, a); x.play(a, 'Improvisation Capstone'); assert.ok(exiled(x, 'Isle') && exiled(x, 'Rock') && exiled(x, 'Hero')); assert.ok(!exiled(x, 'Giant'));
  const pick = (n) => x.say(x.g.choices[0].options.find((q) => q.label.includes(n)).value); pick('Mend'); pick('Hero'); x.say(); assert.equal(field(x, a, 'Hero').length, 1); assert.equal(life(x, a), l + 4); assert.ok(exiled(x, 'Rock')); const c = exiled(x, 'Improvisation Capstone'); assert.ok(c); assert.ok(!face(x, a, c));
  myTurn(x, a); assert.equal(face(x, a, c).free, true); stack(x, a, 'Giant'); act(x, a, { type: 'cast', uid: c }); x.say(x.g.choices[0].options[0].value); if (x.g.choices.length) x.say(); assert.equal(field(x, a, 'Giant').length, 1); assert.ok(x.o(c)?.zone === 'exile'); assert.equal(x.g.playerById(a.id).emblems.length, 1); assert.ok(b);
});

// ---- two faces ----
test('Matzalantli // The Core: loot, then a land worth your graveyard', () => {
  const x = start(['Matzalantli, the Great Door // The Core']), { a } = x, m = x.on(a, 'Matzalantli, the Great Door // The Core'), g = x.toHand(x.g, a.id, 'Mend'), h = hand(x, a); use(x, a, m, /Draw a card/); x.say(g); assert.equal(hand(x, a), h); assert.ok(names(x, a, 'graveyard').includes('Mend')); fresh(x, m);
  for (const n of ['Bear', 'Isle', 'Rune']) x.dead(a, n); stops(x, () => use(x, a, m, /Transform/), /permanent types/); x.dead(a, 'Rock'); use(x, a, m, /Transform/); assert.equal(x.ch(m).name, 'The Core'); assert.ok(manaOf(x, m).includes('GGGG')); assert.equal(manaOf(x, m).length, 5); // the sorcery doesn't count
});
test('Monster Manual // Zoological Study: mill five for a creature, then the book from exile', () => {
  const x = start(['Monster Manual // Zoological Study']), { a } = x, n = 'Monster Manual // Zoological Study'; stack(x, a, 'Isle', 'Giant', 'Bear', 'Mend', 'Rock'); x.play(a, n, { face: 1 }); assert.deepEqual(x.g.choices[0].options.map((q) => q.label).sort(), ['Bear', 'Giant']); x.say('Giant'); assert.ok(names(x, a, 'hand').includes('Giant')); assert.ok(!names(x, a, 'graveyard').includes('Giant'));
  act(x, a, { type: 'cast', uid: exiled(x, n) }); const m = field(x, a, n)[0] ?? field(x, a, 'Monster Manual')[0]; assert.ok(m); for (const u of field(x, a, 'Rainbow')) fresh(x, u); use(x, a, m, /creature card from your hand/); x.say('Giant'); assert.equal(field(x, a, 'Giant').length, 1);
});
test('Urabrask // The Great Work: three spells turn him into a Saga that ends as him again', () => {
  const x = start(['Urabrask // The Great Work'], { lands: 9 }), { a, b } = x, u = x.on(a, 'Urabrask // The Great Work'), l = life(x, b); stops(x, () => use(x, a, u, /transformed/), /three or more/); for (let i = 0; i < 3; i++) x.play(a, 'Peek'); assert.equal(life(x, b), l - 3); assert.equal(pool(x, a).R, 3);
  const bear = x.on(b, 'Bear'), g = x.on(b, 'Giant'); use(x, a, u, /transformed/); assert.ok(!alive(x, bear)); assert.equal(x.o(g).damage, 3); assert.equal(life(x, b), l - 6); assert.equal(field(x, a, 'The Great Work').length, 1);
  myTurn(x, a); assert.equal(toks(x, 'Treasure').length, 3); const theirs = x.dead(b, 'Mend'), creature = x.dead(b, 'Shark'); assert.ok(!face(x, a, theirs)); myTurn(x, a); assert.equal(field(x, a, 'Urabrask').length, 1);
  const k = life(x, a); assert.equal(face(x, a, theirs).now, true); assert.ok(!face(x, a, creature)); act(x, a, { type: 'cast', uid: theirs }); assert.equal(life(x, a), k + 3); assert.ok(exiled(x, 'Mend')); nextTurn(x); assert.ok(!face(x, a, x.dead(b, 'Peek')));
});
