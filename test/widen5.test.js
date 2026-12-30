// The fifth batch of the most-played Commander cards (30 Dec 2026): each card of cards/scripts-widen5.js, with its real text.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { widenTable } from './widen-table.js';
import { twoFaced } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';
import { castableFor, manaAbilitiesOf } from '../server/game/mana.js';
import { landsFromSource } from '../server/game/statics.js';
import { WIDEN5_SCRIPTS } from '../server/cards/scripts-widen5.js';

// [name, cost, type, text, power/toughness, keywords]
const REAL = [
  ["Torbran, Thane of Red Fell","{1}{R}{R}{R}","Legendary Creature — Dwarf Noble","If a red source you control would deal damage to an opponent or a permanent an opponent controls, it deals that much damage plus 2 instead.","2/4",[]],
  ["Herd Heirloom","{1}{G}","Artifact","{T}: Add one mana of any color. Spend this mana only to cast a creature spell.\n{T}: Until end of turn, target creature you control with power 4 or greater gains trample and \"Whenever this creature deals combat damage to a player, draw a card.\"","",[]],
  ["Kardur, Doomscourge","{2}{B}{R}","Legendary Creature — Demon Berserker","When Kardur enters, until your next turn, creatures your opponents control attack each combat if able and attack a player other than you if able.\nWhenever an attacking creature dies, each opponent loses 1 life and you gain 1 life.","4/3",[]],
  ["Vivi Ornitier","{1}{U}{R}","Legendary Creature — Wizard","{0}: Add X mana in any combination of {U} and/or {R}, where X is Vivi Ornitier's power. Activate only during your turn and only once each turn.\nWhenever you cast a noncreature spell, put a +1/+1 counter on Vivi Ornitier and it deals 1 damage to each opponent.","0/3",[]],
  ["Training Grounds","{U}","Enchantment","Activated abilities of creatures you control cost {2} less to activate. This effect can't reduce the mana in that cost to less than one mana.","",[]],
  ["Nyxbloom Ancient","{4}{G}{G}{G}","Enchantment Creature — Elemental","Trample\nIf you tap a permanent for mana, it produces three times as much of that mana instead.","5/5",["Trample"]],
  ["Mirror Entity","{2}{W}","Creature — Shapeshifter","Changeling (This card is every creature type.)\n{X}: Until end of turn, creatures you control have base power and toughness X/X and gain all creature types.","1/1",["Changeling"]],
  ["Three Steps Ahead","{U}","Instant","Spree (Choose one or more additional costs.)\n+ {1}{U} — Counter target spell.\n+ {3} — Create a token that's a copy of target artifact or creature you control.\n+ {2} — Draw two cards, then discard a card.","",["Spree"]],
  ["Omniscience","{7}{U}{U}{U}","Enchantment","You may cast spells from your hand without paying their mana costs.","",[]],
  ["Sakashima of a Thousand Faces","{3}{U}","Legendary Creature — Human Rogue","You may have Sakashima enter as a copy of another creature you control, except it has Sakashima's other abilities.\nThe \"legend rule\" doesn't apply to permanents you control.\nPartner (You can have two commanders if both have partner.)","3/1",["Partner"]],
  ["K'rrik, Son of Yawgmoth","{4}{B/P}{B/P}{B/P}","Legendary Creature — Phyrexian Horror Minion","({B/P} can be paid with either {B} or 2 life.)\nLifelink\nFor each {B} in a cost, you may pay 2 life rather than pay that mana.\nWhenever you cast a black spell, put a +1/+1 counter on K'rrik.","2/2",["Lifelink"]],
  ["Witch's Clinic","","Land","{T}: Add {C}.\n{2}, {T}: Target commander gains lifelink until end of turn.","",[]],
  ["Razorkin Needlehead","{R}{R}","Creature — Human Assassin","This creature has first strike during your turn.\nWhenever an opponent draws a card, this creature deals 1 damage to them.","2/2",[]],
  ["Spellskite","{2}","Artifact Creature — Phyrexian Horror","{U/P}: Change a target of target spell or ability to this creature. ({U/P} can be paid with either {U} or 2 life.)","0/4",[]],
  ["Portal to Phyrexia","{9}","Artifact","When this artifact enters, each opponent sacrifices three creatures of their choice.\nAt the beginning of your upkeep, put target creature card from a graveyard onto the battlefield under your control. It's a Phyrexian in addition to its other types.","",[]],
  ["Elesh Norn, Mother of Machines","{4}{W}","Legendary Creature — Phyrexian Praetor","Vigilance\nIf a permanent entering causes a triggered ability of a permanent you control to trigger, that ability triggers an additional time.\nPermanents entering don't cause abilities of permanents your opponents control to trigger.","4/7",["Vigilance"]],
  ["Slip Out the Back","{U}","Instant","Put a +1/+1 counter on target creature. It phases out. (Treat it and anything attached to it as though they don't exist until its controller's next turn.)","",[]],
  ["The Darkness Crystal","{2}{B}{B}","Legendary Artifact","Black spells you cast cost {1} less to cast.\nIf a nontoken creature an opponent controls would die, instead exile it and you gain 2 life.\n{4}{B}{B}, {T}: Put target creature card exiled with The Darkness Crystal onto the battlefield tapped under your control with two additional +1/+1 counters on it.","",[]],
  ["Ocelot Pride","{W}","Creature — Cat","First strike, lifelink\nAscend (If you control ten or more permanents, you get the city's blessing for the rest of the game.)\nAt the beginning of your end step, if you gained life this turn, create a 1/1 white Cat creature token. Then if you have the city's blessing, for each token you control that entered this turn, create a token that's a copy of it.","1/1",["Lifelink","Ascend","First strike"]],
  ["Charismatic Conqueror","{1}{W}","Creature — Vampire Soldier","Vigilance\nWhenever an artifact or creature an opponent controls enters untapped, they may tap that permanent. If they don't, you create a 1/1 white Vampire creature token with lifelink.","2/2",["Vigilance"]],
  ["Ghalta, Stampede Tyrant","{5}{G}{G}{G}","Legendary Creature — Elder Dinosaur","Trample\nWhen Ghalta enters, put any number of creature cards from your hand onto the battlefield.","12/12",["Trample"]],
  ["Damning Verdict","{3}{W}{W}","Sorcery","Destroy all creatures with no counters on them.","",[]],
  ["Wurmcoil Engine","{6}","Artifact Creature — Phyrexian Wurm","Deathtouch, lifelink\nWhen this creature dies, create a 3/3 colorless Phyrexian Wurm artifact creature token with deathtouch and a 3/3 colorless Phyrexian Wurm artifact creature token with lifelink.","6/6",["Lifelink","Deathtouch"]],
  ["Hunter's Insight","{2}{G}","Instant","Choose target creature you control. Whenever that creature deals combat damage to a player or planeswalker this turn, draw that many cards.","",[]],
  ["Windcrag Siege","{1}{R}{W}","Enchantment","As this enchantment enters, choose Mardu or Jeskai.\n• Mardu — If a creature attacking causes a triggered ability of a permanent you control to trigger, that ability triggers an additional time.\n• Jeskai — At the beginning of your upkeep, create a 1/1 red Goblin creature token. It gains lifelink and haste until end of turn.","",[]],
  ["Muldrotha, the Gravetide","{3}{B}{G}{U}","Legendary Creature — Elemental Avatar","During each of your turns, you may play a land and cast a permanent spell of each permanent type from your graveyard. (If a card has multiple permanent types, choose one as you play it.)","6/6",[]],
  ["Mesmeric Orb","{2}","Artifact","Whenever a permanent becomes untapped, that permanent's controller mills a card.","",["Mill"]],
  ["Marvin, Murderous Mimic","{2}","Legendary Artifact Creature — Toy","Marvin has all activated abilities of creatures you control that don't have the same name as this creature.","2/2",[]],
  ["City of Traitors","","Land","When you play another land, sacrifice this land.\n{T}: Add {C}{C}.","",[]],
  ["Kozilek, Butcher of Truth","{10}","Legendary Creature — Eldrazi","When you cast this spell, draw four cards.\nAnnihilator 4 (Whenever this creature attacks, defending player sacrifices four permanents of their choice.)\nWhen Kozilek is put into a graveyard from anywhere, its owner shuffles their graveyard into their library.","12/12",["Annihilator"]],
  ["The Reality Chip","{1}{U}","Legendary Artifact Creature — Equipment Jellyfish","You may look at the top card of your library any time.\nAs long as The Reality Chip is attached to a creature, you may play lands and cast spells from the top of your library.\nReconfigure {2}{U} ({2}{U}: Attach to target creature you control; or unattach from a creature. Reconfigure only as a sorcery. While attached, this isn't a creature.)","0/4",["Reconfigure"]],
  ["Not Dead After All","{B}","Instant","Until end of turn, target creature you control gains \"When this creature dies, return it to the battlefield tapped under its owner's control, then create a Wicked Role token attached to it.\" (Enchanted creature gets +1/+1. When this token is put into a graveyard, each opponent loses 1 life.)","",["Role token"]],
  ["Strix Serenade","{U}","Instant","Counter target artifact, creature, or planeswalker spell. Its controller creates a 2/2 blue Bird creature token with flying.","",[]],
  ["Uthros, Titanic Godcore","","Land — Planet","This land enters tapped.\n{T}: Add {U}.\nStation (Tap another creature you control: Put charge counters equal to its power on this Planet. Station only as a sorcery.)\n12+ | {U}, {T}: Add {U} for each artifact you control.","",["Station"]],
  ["Sheoldred's Edict","{1}{B}","Instant","Choose one —\n• Each opponent sacrifices a nontoken creature of their choice.\n• Each opponent sacrifices a creature token of their choice.\n• Each opponent sacrifices a planeswalker of their choice.","",[]],
  ["Summon: Bahamut","{9}","Enchantment Creature — Saga Dragon","(As this Saga enters and after your draw step, add a lore counter. Sacrifice after IV.)\nI, II — Destroy up to one target nonland permanent.\nIII — Draw two cards.\nIV — Mega Flare — This creature deals damage equal to the total mana value of other permanents you control to each opponent.\nFlying","9/9",["Flying"]],
  ["Vilis, Broker of Blood","{5}{B}{B}{B}","Legendary Creature — Demon","Flying\n{B}, Pay 2 life: Target creature gets -1/-1 until end of turn.\nWhenever you lose life, draw that many cards. (Damage causes loss of life.)","8/8",["Flying"]],
  ["Gisela, Blade of Goldnight","{4}{R}{W}{W}","Legendary Creature — Angel","Flying, first strike\nIf a source would deal damage to an opponent or a permanent an opponent controls, that source deals double that damage to that player or permanent instead.\nIf a source would deal damage to you or a permanent you control, prevent half that damage, rounded up.","5/5",["Flying","First strike","Double"]],
  ["Skrelv, Defector Mite","{W}","Legendary Artifact Creature — Phyrexian Mite","Toxic 1 (Players dealt combat damage by this creature also get a poison counter.)\nSkrelv can't block.\n{W/P}, {T}: Choose a color. Another target creature you control gains toxic 1 and hexproof from that color until end of turn. It can't be blocked by creatures of that color this turn. ({W/P} can be paid with either {W} or 2 life.)","1/1",["Toxic"]],
  ["Alchemist's Refuge","","Land","{T}: Add {C}.\n{G}{U}, {T}: You may cast spells this turn as though they had flash.","",[]],
  ["Crackle with Power","{X}{X}{X}{R}{R}","Sorcery","Crackle with Power deals five times X damage to each of up to X targets.","",[]],
  ["Drakuseth, Maw of Flames","{4}{R}{R}{R}","Legendary Creature — Dragon","Flying\nWhenever Drakuseth attacks, Drakuseth deals 4 damage to any target and 3 damage to each of up to two other targets.","7/7",["Flying"]],
  ["Great Train Heist","{R}","Instant","Spree (Choose one or more additional costs.)\n+ {2}{R} — Untap all creatures you control. If it's your combat phase, there is an additional combat phase after this phase.\n+ {2} — Creatures you control get +1/+0 and gain first strike until end of turn.\n+ {R} — Choose target opponent. Whenever a creature you control deals combat damage to that player this turn, create a tapped Treasure token.","",["Treasure","Spree"]],
  ["Deflecting Palm","{R}{W}","Instant","The next time a source of your choice would deal damage to you this turn, prevent that damage. If damage is prevented this way, Deflecting Palm deals that much damage to that source's controller.","",[]],
  ["Suture Priest","{1}{W}","Creature — Phyrexian Cleric","Whenever another creature you control enters, you may gain 1 life.\nWhenever a creature an opponent controls enters, you may have that player lose 1 life.","1/1",[]],
  ["Tekuthal, Inquiry Dominus","{2}{U}{U}","Legendary Creature — Phyrexian Horror","Flying\nIf you would proliferate, proliferate twice instead.\n{1}{U/P}{U/P}, Remove three counters from among other artifacts, creatures, and planeswalkers you control: Put an indestructible counter on Tekuthal. ({U/P} can be paid with either {U} or 2 life.)","3/5",["Flying","Proliferate"]],
  ["Anim Pakal, Thousandth Moon","{1}{R}{W}","Legendary Creature — Human Soldier","Whenever you attack with one or more non-Gnome creatures, put a +1/+1 counter on Anim Pakal, then create X 1/1 colorless Gnome artifact creature tokens that are tapped and attacking, where X is the number of +1/+1 counters on Anim Pakal.","1/2",[]],
  ["Nezahal, Primal Tide","{5}{U}{U}","Legendary Creature — Elder Dinosaur","This spell can't be countered.\nYou have no maximum hand size.\nWhenever an opponent casts a noncreature spell, draw a card.\nDiscard three cards: Exile Nezahal. Return it to the battlefield tapped under its owner's control at the beginning of the next end step.","7/7",[]],
  ["Cathartic Reunion","{1}{R}","Sorcery","As an additional cost to cast this spell, discard two cards.\nDraw three cards.","",[]],
  ["Grasp of Fate","{1}{W}{W}","Enchantment","When this enchantment enters, for each opponent, exile up to one target nonland permanent that player controls until this enchantment leaves the battlefield. (Those permanents return under their owners' control.)","",[]],
  ["Sphere Grid","{1}{G}","Enchantment","Whenever a creature you control deals combat damage to a player, put a +1/+1 counter on that creature.\nUnlock Ability — Creatures you control with +1/+1 counters on them have reach and trample.","",["Unlock Ability"]],
  ["Mirrormade","{1}{U}{U}","Enchantment","You may have this enchantment enter as a copy of any artifact or enchantment on the battlefield.","",[]],
  ["Nightscape Familiar","{1}{B}","Creature — Zombie","Blue spells and red spells you cast cost {1} less to cast.\n{1}{B}: Regenerate this creature.","1/1",["Regenerate"]],
  ["Flare of Duplication","{1}{R}{R}","Instant","You may sacrifice a nontoken red creature rather than pay this spell's mana cost.\nCopy target instant or sorcery spell. You may choose new targets for the copy.","",[]],
  ["Moonshaker Cavalry","{5}{W}{W}{W}","Creature — Spirit Knight","Flying\nWhen this creature enters, creatures you control gain flying and get +X/+X until end of turn, where X is the number of creatures you control.","6/6",["Flying"]],
  ["Up the Beanstalk","{1}{G}","Enchantment","When this enchantment enters and whenever you cast a spell with mana value 5 or greater, draw a card.","",[]],
];
// [layout, front, back]
const TWO = [
  ['split', ["Wear","{1}{R}","Instant","Destroy target artifact.\nFuse (You may cast one or both halves of this card from your hand.)","",["Fuse"]],
    ["Tear","{W}","Instant","Destroy target enchantment.\nFuse (You may cast one or both halves of this card from your hand.)","",["Fuse"]]],
  ['transform', ["Sephiroth, Fabled SOLDIER","{2}{B}","Legendary Creature — Human Avatar Soldier","Whenever Sephiroth enters or attacks, you may sacrifice another creature. If you do, draw a card.\nWhenever another creature dies, target opponent loses 1 life and you gain 1 life. If this is the fourth time this ability has resolved this turn, transform Sephiroth.","3/3",["Flying","Transform","Super Nova"]],
    ["Sephiroth, One-Winged Angel","","Legendary Creature — Angel Nightmare Avatar","Flying\nSuper Nova — As this creature transforms into Sephiroth, One-Winged Angel, you get an emblem with \"Whenever a creature dies, target opponent loses 1 life and you gain 1 life.\"\nWhenever Sephiroth attacks, you may sacrifice any number of other creatures. If you do, draw that many cards.","5/5",["Flying","Transform","Super Nova"]]],
  ['modal_dfc', ["Glasspool Mimic","{2}{U}","Creature — Shapeshifter Rogue","You may have this creature enter as a copy of a creature you control, except it's a Shapeshifter Rogue in addition to its other types.","0/0",[]],
    ["Glasspool Shore","","Land","This land enters tapped.\n{T}: Add {U}.","",[]]],
  ['adventure', ["Midgar, City of Mako","","Land — Town","This land enters tapped.\n{T}: Add {B}.","",[]],
    ["Reactor Raid","{2}{B}","Sorcery — Adventure","You may sacrifice an artifact or creature. If you do, draw two cards. (Then exile this card. You may play the land later from exile.)","",[]]],
];
const { db, start: begin, use, life, toks, field, kill, names, step, nextTurn, inCommand, pool, stops } = widenTable([...REAL, ...TWO.map(([layout, f, k], i) => twoFaced(layout, f, k, 900 + i))], [
  ['Isle', '', 'Basic Land — Island', '({T}: Add {U}.)'], ['Mount', '', 'Basic Land — Mountain', '({T}: Add {R}.)'], ['Bog', '', 'Basic Land — Swamp', '({T}: Add {B}.)'],
  ['Squad', '{W}', 'Sorcery', 'Create two 1/1 white Soldier creature tokens.'], ['Knight', '{W}', 'Creature — Knight', '', '2/2'], ['Oak', '{4}{G}', 'Creature — Treefolk', '', '1/6'],
  ['Hero', '{1}{W}', 'Legendary Creature — Human', 'When this creature enters, you gain 1 life.', '2/2'], ['Zap', '{R}', 'Instant', 'Zap deals 3 damage to target creature.'], ['Rune', '{W}', 'Enchantment', ''],
  ['Tapper', '{1}{G}', 'Creature — Elf', '{T}: Add {G}.', '1/1'], ['Pinger', '{1}{U}', 'Creature — Wizard', '{3}{U}, {T}: Draw a card.', '1/1'], ['Dark Ones', '{B}{B}', 'Sorcery', 'You gain 1 life.'],
  ['Walker', '{3}{U}', 'Legendary Planeswalker — Jace', '+1: Draw a card.', null, []], ['Mend', '{W}', 'Sorcery', 'You gain 3 life.'],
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
  for (const n of Object.keys(WIDEN5_SCRIPTS)) assert.ok(all.some((r) => r.split(' // ').includes(n)), `${n} is tested here`);
});

// ---- damage, mana and costs ----
test('Torbran: red sources deal 2 more to an opponent and their permanents, not to you', () => {
  const x = start(['Torbran, Thane of Red Fell']); x.on(x.a, 'Torbran, Thane of Red Fell');
  const [was, mine] = [life(x, x.b), life(x, x.a)];
  x.play(x.a, 'Bolt', { targets: [x.b.id] }); assert.equal(life(x, x.b), was - 5);
  x.play(x.a, 'Bolt', { targets: [x.a.id] }); assert.equal(life(x, x.a), mine - 3);
  const g = x.on(x.b, 'Giant'); x.play(x.a, 'Bolt', { targets: [g] }); assert.ok(!x.g.zones.battlefield.includes(g));
});
test('Gisela: double to opponents, half (rounded up) prevented for you', () => {
  const x = start(['Gisela, Blade of Goldnight']); x.on(x.a, 'Gisela, Blade of Goldnight');
  const [was, mine] = [life(x, x.b), life(x, x.a)];
  x.play(x.a, 'Bolt', { targets: [x.b.id] }); assert.equal(life(x, x.b), was - 6);
  x.play(x.a, 'Bolt', { targets: [x.a.id] }); assert.equal(life(x, x.a), mine - 1);
  const [bear, foe] = [x.on(x.a, 'Bear'), x.on(x.b, 'Oak')];
  x.fight(x.a, [bear], x.b, [[foe, bear]]);
  assert.equal(x.o(foe).damage, 4); assert.equal(x.o(bear).damage || 0, 0);
});
test('Deflecting Palm: a spell\'s or an attacker\'s damage goes back to its controller', () => {
  const x = start(['Deflecting Palm']), { a, b } = x, [was, mine] = [life(x, b), life(x, a)];
  const bolt = put(x, b, 'Bolt', { targets: [a.id] });
  put(x, a, 'Deflecting Palm'); x.s(); x.say(bolt); x.s();
  assert.deepEqual([life(x, a), life(x, b)], [mine, was - 3]);
  nextTurn(x); const bear = x.on(b, 'Bear'); x.o(bear).summoningSick = false;
  x.attack(b, [bear], a); x.play(a, 'Deflecting Palm'); x.say(bear); x.hit();
  assert.deepEqual([life(x, a), life(x, b)], [mine, was - 5]);
  assert.deepEqual(x.g.turn.palms, []);
});
test('Crackle with Power: five times X to each of up to X targets', () => {
  const x = start(['Crackle with Power'], { lands: 10 }), g = x.on(x.b, 'Oak'), was = life(x, x.b);
  x.play(x.a, 'Crackle with Power', { x: 2, targets: [g, x.b.id] });
  assert.equal(life(x, x.b), was - 10); assert.ok(!x.g.zones.battlefield.includes(g));
});
test('Drakuseth: 4 to the first target, 3 to up to two others', () => {
  const x = start(['Drakuseth, Maw of Flames']), d = x.on(x.a, 'Drakuseth, Maw of Flames'), [oak, g] = [x.on(x.b, 'Oak'), x.on(x.b, 'Giant')];
  x.attack(x.a, [d], x.b); assert.equal(x.g.choices[0].min, 1); x.say(oak, g);
  assert.equal(x.o(oak).damage, 4); assert.equal(x.o(g).damage, 3);
});
test('Vivi Ornitier: grows and pings on a noncreature spell; its power in blue and red once each of your turns', () => {
  const x = start(['Vivi Ornitier']), { a, b } = x, v = x.on(a, 'Vivi Ornitier'), was = life(x, b);
  x.play(a, 'Bear'); assert.equal(x.plus(v), 0);
  x.play(a, 'Mend'); x.play(a, 'Mend'); assert.equal(x.plus(v), 2); assert.equal(life(x, b), was - 2);
  use(x, a, v, /combination/); while (x.g.choices.length) x.say(x.g.choices[0].options.find((o) => /R/.test(o.value) || /red/i.test(o.label)).value);
  assert.equal(Object.values(pool(x, a)).reduce((m, n) => m + n, 0), 2);
  stops(x, () => use(x, a, v, /combination/), /once|turn/i);
});
test('Training Grounds: creature abilities cost {2} less, never less than one mana', () => {
  const x = start(['Training Grounds'], { lands: 1 }), { a } = x, p = x.on(a, 'Pinger'), n = hand(x, a);
  stops(x, () => use(x, a, p, /Draw/), /mana/i);
  x.on(a, 'Rainbow'); x.on(a, 'Training Grounds'); use(x, a, p, /Draw/); assert.equal(hand(x, a), n + 1);
});
test('Nyxbloom Ancient: a permanent tapped for mana makes three times as much', () => {
  const x = start(['Nyxbloom Ancient'], { lands: 0 }), { a } = x; x.on(a, 'Nyxbloom Ancient');
  const f = x.on(a, 'Isle'); act(x, a, { type: 'tap', uid: f, mana: 'U' }); assert.deepEqual(pool(x, a), { U: 3 });
  x.g.playerById(a.id).manaPool.U = 0; for (let i = 0; i < 2; i++) x.on(a, 'Mount');
  x.play(a, 'Giant'); assert.equal(field(x, a, 'Giant').length, 1);
});
test('Omniscience: spells from your hand for free, X included as 0', () => {
  const x = start(['Omniscience'], { lands: 0 }), { a, b } = x; x.on(a, 'Omniscience');
  const g = x.toHand(x.g, a.id, 'Giant'); x.play(a, 'Giant', { uid: g, alt: 'free' }); assert.equal(field(x, a, 'Giant').length, 1);
  const h = x.toHand(x.g, b.id, 'Bear'); assert.ok(!face(x, b, h)?.alts?.some((y) => y.alt === 'free' && y.ok));
  const l = x.toHand(x.g, a.id, 'Isle'); assert.ok(!face(x, a, l).alts?.length);
});
test("K'rrik: each {B} may be paid with 2 life; a black spell grows him", () => {
  const x = start(["K'rrik, Son of Yawgmoth"], { lands: 0 }), { a, b } = x, k = x.on(a, "K'rrik, Son of Yawgmoth"), was = life(x, a);
  x.play(a, 'Leech', { targets: [b.id] }); assert.equal(life(x, a), was - 2); assert.equal(x.plus(k), 1);
});
test('Nightscape Familiar: blue and red spells cost {1} less, and it regenerates', () => {
  const x = start(['Nightscape Familiar'], { lands: 4 }), { a } = x, n = x.on(a, 'Nightscape Familiar');
  x.play(a, 'Giant'); assert.equal(field(x, a, 'Giant').length, 1);
  const y = start(['Nightscape Familiar']), m = y.on(y.a, 'Nightscape Familiar'); use(y, y.a, m, /Regenerate/); y.play(y.b, 'Zap', { targets: [m] }); assert.ok(y.g.zones.battlefield.includes(m)); assert.ok(n);
});
test('Herd Heirloom: mana for creatures; trample and a card for power 4 or more', () => {
  const x = start(['Herd Heirloom']), { a, b } = x, h = x.on(a, 'Herd Heirloom'), [g, bear] = [x.on(a, 'Giant'), x.on(a, 'Bear')];
  assert.ok(manaOf(x, h).length >= 5);
  assert.throws(() => use(x, a, h, /trample/, { targets: [bear] }));
  use(x, a, h, /trample/, { targets: [g] }); assert.ok(has(x, g, 'trample'));
  const n = hand(x, a); x.fight(a, [g], b); assert.equal(hand(x, a), n + 1);
});
test("Alchemist's Refuge: spells as though they had flash this turn", () => {
  const x = start(["Alchemist's Refuge"]), { b } = x, r = x.on(b, "Alchemist's Refuge");
  assert.ok(face(x, b, x.toHand(x.g, b.id, 'Bear')).late); use(x, b, r, /flash/); x.play(b, 'Bear'); assert.equal(field(x, b, 'Bear').length, 1);
});
test("Witch's Clinic: a commander gains lifelink", () => {
  const x = start(["Witch's Clinic"]), { a } = x, w = x.on(a, "Witch's Clinic"), [g, bear] = [x.on(a, 'Giant'), x.on(a, 'Bear')];
  x.o(g).isCommander = true; assert.throws(() => use(x, a, w, /lifelink/, { targets: [bear] }));
  use(x, a, w, /lifelink/, { targets: [g] }); assert.ok(has(x, g, 'lifelink'));
});
test('City of Traitors: gone when you play another land, not when one is put there', () => {
  const x = start(['City of Traitors']), { a } = x, c = x.on(a, 'City of Traitors'); assert.deepEqual(manaOf(x, c), ['CC']);
  x.on(a, 'Isle'); assert.ok(x.g.zones.battlefield.includes(c));
  land(x, a, x.toHand(x.g, a.id, 'Mount')); assert.ok(!x.g.zones.battlefield.includes(c));
});
test('Uthros, Titanic Godcore: blue for each artifact at twelve charge counters', () => {
  const x = start(['Uthros, Titanic Godcore']), { a } = x, u = x.on(a, 'Uthros, Titanic Godcore'); x.o(u).tapped = false;
  x.on(a, 'Rock'); x.on(a, 'Golem'); assert.ok(manaOf(x, u).includes('U'));
  assert.throws(() => use(x, a, u, /each artifact/)); x.o(u).counters.charge = 12;
  use(x, a, u, /each artifact/); assert.equal(pool(x, a).U, 2);
  land(x, a, x.toHand(x.g, a.id, 'Uthros, Titanic Godcore')); assert.ok(x.o(field(x, a, 'Uthros, Titanic Godcore').at(-1)).tapped);
});

// ---- the graveyard and the library ----
test('Muldrotha: a land and a spell of each permanent type from the graveyard each of your turns', () => {
  const x = start(['Muldrotha, the Gravetide']), { a } = x; x.on(a, 'Muldrotha, the Gravetide');
  const [bear, elf, rock, l1, l2, bolt] = ['Bear', 'Giant', 'Rock', 'Isle', 'Mount', 'Bolt'].map((n) => x.dead(a, n));
  assert.ok(!face(x, a, bolt));
  act(x, a, { type: 'cast', uid: bear }); assert.equal(field(x, a, 'Bear').length, 1);
  assert.ok(!face(x, a, elf));
  act(x, a, { type: 'cast', uid: rock }); assert.equal(field(x, a, 'Rock').length, 1);
  land(x, a, l1); assert.equal(field(x, a, 'Isle').length, 1);
  assert.ok(!landsFromSource(x.g, a.id, 'graveyard'));
  nextTurn(x); assert.ok(!face(x, a, elf)); nextTurn(x); step(x, 'main1'); assert.ok(landsFromSource(x.g, a.id, 'graveyard')); act(x, a, { type: 'cast', uid: elf }); assert.equal(field(x, a, 'Giant').length, 1);
});
test('The Reality Chip: looks at the top card; attached, plays it; and it isn\'t a creature then', () => {
  const x = start(['The Reality Chip'], { lands: 12 }), { a } = x, c = x.on(a, 'The Reality Chip'), bear = x.on(a, 'Bear');
  stack(x, a, 'Rock', 'Isle', 'Giant'); const top = x.mine(a, 'library')[0];
  assert.ok(x.ch(c).creature); assert.ok(!face(x, a, top));
  assert.throws(() => use(x, a, c, /unattach/));
  use(x, a, c, /attach it to target/, { targets: [bear] }); assert.equal(x.o(c).attachedTo, bear); assert.ok(!x.ch(c).creature);
  act(x, a, { type: 'cast', uid: top }); assert.equal(field(x, a, 'Rock').length, 1);
  land(x, a, x.mine(a, 'library')[0]); assert.equal(field(x, a, 'Isle').length, 1);
  use(x, a, c, /unattach/); assert.ok(x.ch(c).creature && !x.o(c).attachedTo);
  use(x, a, c, /attach it to target/, { targets: [bear] }); kill(x, a, bear); assert.ok(x.ch(c).creature);
});
test('Mesmeric Orb: a mill for each permanent that untaps', () => {
  const x = start(['Mesmeric Orb']), { a, b } = x; x.on(a, 'Mesmeric Orb');
  for (const u of field(x, b, 'Rainbow').slice(0, 3)) x.o(u).tapped = true;
  const n = x.mine(b, 'graveyard').length; nextTurn(x); assert.equal(x.mine(b, 'graveyard').length, n + 3);
});
test('Kozilek: four cards when cast; its graveyard goes back into the library', () => {
  const x = start(['Kozilek, Butcher of Truth'], { lands: 12 }), { a } = x; let n = hand(x, a);
  const u = x.toHand(x.g, a.id, 'Kozilek, Butcher of Truth'); n = hand(x, a); put(x, a, 'Kozilek, Butcher of Truth', { uid: u }); x.s(); assert.equal(hand(x, a), n + 3);
  x.dead(a, 'Bear'); x.dead(a, 'Kozilek, Butcher of Truth'); assert.equal(x.mine(a, 'graveyard').length, 0);
});
test('Portal to Phyrexia: three creatures from each opponent, then one back each upkeep as a Phyrexian', () => {
  const x = start(['Portal to Phyrexia'], { lands: 9 }), { a, b } = x; for (const n of ['Bear', 'Giant', 'Oak', 'Knight']) x.on(b, n);
  x.play(a, 'Portal to Phyrexia'); const c = x.g.choices[0]; assert.equal(c.pid, b.id); x.say(...c.options.slice(0, 3).map((o) => o.value));
  assert.equal(x.mine(b, 'graveyard').length, 3);
  nextTurn(x); x.g.act(b.id, { type: 'endTurn' }); for (let i = 0; i < 20 && !(x.g.choices[0]?.pid === a.id); i++) { x.g.choices.length ? x.say(...x.g.choices[0].options.slice(0, x.g.choices[0].min).map((o) => o.value)) : (x.g.priority || x.g.act(x.g.turn.active, { type: 'endTurn' }), x.s()); if (x.g.turn.active === b.id && x.g.turn.step === 'cleanup') while (hand(x, b) > 7) x.g.act(b.id, { type: 'move', uid: x.mine(b, 'hand')[0], to: 'library' }); }
  const g = cardIn(x, b, 'graveyard', 'Giant'); x.say(g); const [u] = field(x, a, 'Giant'); assert.ok(/Phyrexian/.test(x.ch(u).type));
});
test('The Darkness Crystal: black spells cheaper; opponents\' creatures exiled for 2 life, and yours to take', () => {
  const x = start(['The Darkness Crystal'], { lands: 9 }), { a, b } = x, c = x.on(a, 'The Darkness Crystal'), g = x.on(b, 'Bear'), was = life(x, a);
  assert.match(face(x, a, x.toHand(x.g, a.id, 'Leech')).cost, /\{B\}/);
  x.play(a, 'Zap', { targets: [g] }); assert.ok(exiled(x, 'Bear')); assert.equal(life(x, a), was + 2);
  const mine = x.on(a, 'Knight'); x.play(a, 'Zap', { targets: [mine] }); assert.ok(!exiled(x, 'Knight'));
  use(x, a, c, /exiled with/); if (x.g.choices.length) x.say(exiled(x, 'Bear')); const [u] = field(x, a, 'Bear'); assert.ok(x.o(u).tapped); assert.equal(x.plus(u), 2);
});
test('Not Dead After All: back tapped with a Wicked Role', () => {
  const x = start(['Not Dead After All']), { a } = x, g = x.on(a, 'Bear'); x.play(a, 'Not Dead After All', { targets: [g] }); x.play(a, 'Zap', { targets: [g] });
  const [u] = field(x, a, 'Bear'); assert.ok(u && x.o(u).tapped); assert.deepEqual(pt(x, u), [3, 3]);
});
test('Ghalta: any number of creatures from your hand', () => {
  const x = start(['Ghalta, Stampede Tyrant'], { lands: 9 }), { a } = x, gh = x.toHand(x.g, a.id, 'Ghalta, Stampede Tyrant'), [g, r] = [x.toHand(x.g, a.id, 'Giant'), x.toHand(x.g, a.id, 'Oak')];
  x.play(a, 'Ghalta, Stampede Tyrant', { uid: gh }); assert.ok(x.g.choices[0].options.every((o) => !/Rainbow|Bolt/.test(o.label))); x.say(g, r); assert.equal(field(x, a, 'Giant').length + field(x, a, 'Oak').length, 2);
});
test('Cathartic Reunion: two cards discarded as a cost, three drawn', () => {
  const x = start(['Cathartic Reunion']), { a } = x, u = x.toHand(x.g, a.id, 'Cathartic Reunion'), n = hand(x, a), [d, e] = x.mine(a, 'hand');
  assert.equal(x.g.stateFor(a.id).mana.castable[u][0].discardN, 2);
  assert.throws(() => put(x, a, '', { uid: u, discard: d }), /2 cards/); assert.throws(() => put(x, a, '', { uid: u, discard: [d, d] }), /2 cards/);
  put(x, a, '', { uid: u, discard: [d, e] }); x.s(); assert.equal(hand(x, a), n - 3 + 3); assert.equal(x.mine(a, 'graveyard').length, 3);
});
test('Up the Beanstalk: a card as it enters and for each spell of mana value 5 or more', () => {
  const x = start(['Up the Beanstalk']), { a } = x; x.on(a, 'Rock'); const u = x.toHand(x.g, a.id, 'Up the Beanstalk'), g = x.toHand(x.g, a.id, 'Giant'), k = x.toHand(x.g, a.id, 'Bear'); let n = hand(x, a);
  x.play(a, '', { uid: u }); assert.equal(hand(x, a), n); n = hand(x, a); x.play(a, '', { uid: k }); assert.equal(hand(x, a), n - 1); x.play(a, '', { uid: g }); assert.equal(hand(x, a), n - 1);
});
test('Vilis: -1/-1 for a black mana and 2 life, and a card for each life lost', () => {
  const x = start(['Vilis, Broker of Blood']), { a, b } = x, v = x.on(a, 'Vilis, Broker of Blood'), g = x.on(b, 'Bear'); let n = hand(x, a);
  use(x, a, v, /-1\/-1/, { targets: [g] }); assert.deepEqual(pt(x, g), [1, 1]); assert.equal(hand(x, a), n + 2);
  n = hand(x, a); x.play(b, 'Bolt', { targets: [a.id] }); assert.equal(hand(x, a), n + 3);
});
test("Hunter's Insight: combat damage to a player or planeswalker draws that many", () => {
  const x = start(["Hunter's Insight"]), { a, b } = x, g = x.on(a, 'Giant'); x.play(a, "Hunter's Insight", { targets: [g] });
  const n = hand(x, a); x.fight(a, [g], b); assert.equal(hand(x, a), n + 5);
});

// ---- triggers ----
test('Elesh Norn, Mother of Machines: your entering triggers twice, theirs not at all', () => {
  const x = start(['Elesh Norn, Mother of Machines']), { a, b } = x; x.on(a, 'Elesh Norn, Mother of Machines'); const [was, foe] = [life(x, a), life(x, b)];
  x.play(a, 'Hero'); assert.equal(life(x, a), was + 2); x.on(b, 'Hero'); assert.equal(life(x, b), foe);
});
test('Windcrag Siege: Mardu doubles attack triggers; Jeskai makes a hasty lifelinking Goblin', () => {
  const x = start(['Windcrag Siege', 'Anim Pakal, Thousandth Moon']), { a, b } = x; x.play(a, 'Windcrag Siege'); x.say('Mardu');
  const p = x.on(a, 'Anim Pakal, Thousandth Moon'); x.attack(a, [p], b); assert.equal(x.plus(p), 2); assert.equal(toks(x, 'Gnome').length, 3);
  const y = start(['Windcrag Siege']); y.play(y.a, 'Windcrag Siege'); y.say('Jeskai'); nextTurn(y); assert.equal(toks(y, 'Goblin').length, 0); nextTurn(y);
  const [g] = toks(y, 'Goblin'); assert.ok(has(y, g.uid, 'haste') && has(y, g.uid, 'lifelink'));
});
test('Kardur: opponents\' creatures must attack someone else; attackers dying drain', () => {
  const x = start(['Kardur, Doomscourge'], { n: 3 }), { a, b, c } = x, g = x.on(b, 'Bear'); x.on(a, 'Kardur, Doomscourge'); assert.ok(x.ch(g).goaded || x.o(g).goad || x.o(g).goaded || Object.keys(x.o(g)).some((k) => /goad/i.test(k)));
  const [la, lb, lc] = [a, b, c].map((p) => life(x, p)), k = x.on(a, 'Knight'); x.o(k).summoningSick = false; x.attack(a, [k], b); x.play(b, 'Zap', { targets: [k] });
  assert.deepEqual([a, b, c].map((p) => life(x, p)), [la + 1, lb - 1, lc - 1]);
});
test('Razorkin Needlehead: first strike on your turn, 1 damage for each card an opponent draws', () => {
  const x = start(['Razorkin Needlehead']), { a, b } = x, r = x.on(a, 'Razorkin Needlehead'), was = life(x, b); assert.ok(has(x, r, 'first strike'));
  nextTurn(x); assert.ok(!has(x, r, 'first strike')); assert.equal(life(x, b), was - 1); step(x, 'main1'); x.play(b, 'Study'); assert.equal(life(x, b), was - 3);
});
test('Charismatic Conqueror: tap it, or a Vampire for you', () => {
  const x = start(['Charismatic Conqueror']), { a, b } = x; x.on(a, 'Charismatic Conqueror'); nextTurn(x); step(x, 'main1');
  x.play(b, 'Bear'); assert.equal(x.g.choices[0].pid, b.id); x.say('tap'); assert.ok(x.o(field(x, b, 'Bear')[0]).tapped); assert.equal(toks(x, 'Vampire').length, 0);
  x.play(b, 'Rock'); x.say('no'); assert.equal(toks(x, 'Vampire')[0].controller, a.id); x.play(b, 'Rune'); assert.equal(x.g.choices.length, 0);
});
test('Suture Priest: may gain 1 for yours, may take 1 for theirs', () => {
  const x = start(['Suture Priest']), { a, b } = x; x.on(a, 'Suture Priest'); const [la, lb] = [life(x, a), life(x, b)]; const yes = () => { while (x.g.choices.length) x.say(x.g.choices[0].options[0].value); };
  x.on(a, 'Bear'); yes(); assert.equal(life(x, a), la + 1); x.on(b, 'Bear'); yes(); assert.equal(life(x, b), lb - 1);
});
test('Ocelot Pride: a Cat if you gained life, and copies of the turn\'s tokens with the city\'s blessing', () => {
  const x = start(['Ocelot Pride'], { lands: 3 }), { a } = x; x.on(a, 'Ocelot Pride'); x.play(a, 'Mend'); step(x, 'end'); assert.equal(toks(x, 'Cat').length, 1);
  const y = start(['Ocelot Pride'], { lands: 10 }); y.on(y.a, 'Ocelot Pride'); y.play(y.a, 'Mend'); y.play(y.a, 'Squad'); step(y, 'end'); assert.equal(toks(y, 'Cat').length, 2); assert.equal(toks(y, 'Soldier').length, 4);
});
test('Wurmcoil Engine: two Wurms when it dies', () => {
  const x = start(['Wurmcoil Engine']), w = x.on(x.a, 'Wurmcoil Engine'); kill(x, x.a, w); const t = toks(x, 'Phyrexian Wurm'); assert.deepEqual(t.map((o) => ['deathtouch', 'lifelink'].filter((k) => has(x, o.uid, k))), [['deathtouch'], ['lifelink']]);
});
test('Anim Pakal: a counter, then that many attacking Gnomes; Gnomes alone don\'t count', () => {
  const x = start(['Anim Pakal, Thousandth Moon']), { a, b } = x, p = x.on(a, 'Anim Pakal, Thousandth Moon'), k = x.on(a, 'Knight'); x.attack(a, [k], b); assert.equal(x.plus(p), 1); const [g] = toks(x, 'Gnome'); assert.ok(g.tapped && g.attacking);
  x.hit(); nextTurn(x); nextTurn(x); x.attack(a, [g.uid], b); assert.equal(x.plus(p), 1);
});
test('Nezahal: can\'t be countered, draws on noncreature spells, and slips away for three cards', () => {
  const x = start(['Nezahal, Primal Tide']), { a, b } = x, sp = put(x, a, 'Nezahal, Primal Tide'); x.play(b, 'Nope', { targets: [sp] }); x.s(); const [n] = field(x, a, 'Nezahal, Primal Tide'); assert.ok(n);
  let k = hand(x, a); x.play(b, 'Zap', { targets: [n] }); assert.equal(hand(x, a), k + 1); k = hand(x, a);
  use(x, a, n, /Exile/, { discard: x.mine(a, 'hand').slice(0, 3) }); assert.equal(hand(x, a), k - 3); assert.equal(field(x, a, 'Nezahal, Primal Tide').length, 0); step(x, 'end'); assert.ok(x.o(field(x, a, 'Nezahal, Primal Tide')[0]).tapped);
});
test('Sphere Grid: a counter for combat damage; counters give reach and trample', () => {
  const x = start(['Sphere Grid']), { a, b } = x, g = x.on(a, 'Bear'); x.on(a, 'Sphere Grid'); assert.ok(!has(x, g, 'reach')); x.fight(a, [g], b); assert.equal(x.plus(g), 1); assert.ok(has(x, g, 'reach') && has(x, g, 'trample'));
});
test('Sephiroth: sacrifices to draw, drains, and transforms on the fourth; then the emblem and any number', () => {
  const x = start(['Sephiroth, Fabled SOLDIER // Sephiroth, One-Winged Angel']), { a, b } = x, bears = Array.from({ length: 4 }, () => x.on(a, 'Bear')); let n;
  const s = x.on(a, 'Sephiroth, Fabled SOLDIER // Sephiroth, One-Winged Angel'); n = hand(x, a); const was = life(x, b); const all = (u) => { let f = u; while (x.g.choices.length) { x.say(f ?? x.g.choices[0].options.find((o) => o.value !== 'no').value); f = null; } };
  all(bears[0]); assert.equal(hand(x, a), n + 1); assert.equal(life(x, b), was - 1);
  for (const u of bears.slice(1)) { kill(x, a, u); all(); } assert.equal(life(x, b), was - 4);
  assert.equal(x.ch(s).name, 'Sephiroth, One-Winged Angel'); assert.equal(x.g.playerById(a.id).emblems.length, 1);
  const [k, z] = [x.on(a, 'Knight'), x.on(a, 'Golem')]; x.o(s).summoningSick = false; n = hand(x, a); x.attack(a, [s], b); x.say(k, z); all(); assert.equal(hand(x, a), n + 2); assert.equal(life(x, b), was - 6);
});

// ---- creatures and what they become ----
test('Mirror Entity: X/X and every creature type', () => {
  const x = start(['Mirror Entity']), { a } = x, m = x.on(a, 'Mirror Entity'), g = x.on(a, 'Giant'); use(x, a, m, /base power/, { x: 3 }); assert.deepEqual([pt(x, m), pt(x, g)], [[3, 3], [3, 3]]); assert.ok(x.o(g).temp.everyType);
});
test('Sakashima: a copy of your creature that keeps the legend rule away', () => {
  const x = start(['Sakashima of a Thousand Faces']), { a } = x; x.on(a, 'Hero'); x.play(a, 'Sakashima of a Thousand Faces'); while (x.g.choices.length) x.say(x.g.choices[0].options.find((o) => /Hero/.test(o.label) || o.value === 'yes').value); assert.equal(field(x, a, 'Hero').length, 2);
  x.on(a, 'Hero'); while (x.g.choices.length) x.say(x.g.choices[0].options[0].value); assert.equal(field(x, a, 'Hero').length, 3);
});
test('Mirrormade and Glasspool Mimic: copies as they enter', () => {
  const x = start(['Mirrormade', 'Glasspool Mimic // Glasspool Shore']), { a, b } = x; const g = x.on(b, 'Golem'), h = x.on(a, 'Giant');
  x.play(a, 'Mirrormade', { copy: g }); assert.equal(field(x, a, 'Golem').length, 1); assert.ok(b);
  const u = x.toHand(x.g, a.id, 'Glasspool Mimic // Glasspool Shore'); assert.ok(!face(x, a, u).land && !x.g.stateFor(a.id).mana.castable[u][0].clone.includes(g));
  x.play(a, '', { uid: u, face: 0, copy: h }); assert.equal(field(x, a, 'Giant').length, 2); assert.match(x.ch(field(x, a, 'Giant').at(-1)).type, /Shapeshifter Rogue/);
  land(x, a, x.toHand(x.g, a.id, 'Glasspool Mimic // Glasspool Shore'), { face: 1 }); assert.ok(x.o(field(x, a, 'Glasspool Shore')[0]).tapped);
});
test('Marvin: your other creatures\' activated abilities, mana included', () => {
  const x = start(['Marvin, Murderous Mimic']), { a, b } = x, m = x.on(a, 'Marvin, Murderous Mimic'); x.on(b, 'Pinger'); assert.deepEqual(manaOf(x, m), []); assert.throws(() => use(x, a, m, /Draw/));
  x.on(a, 'Tapper'); x.on(a, 'Pinger'); assert.deepEqual(manaOf(x, m), ['G']); const n = hand(x, a); use(x, a, m, /Draw/); assert.equal(hand(x, a), n + 1); assert.ok(x.o(m).tapped);
});
test('Spellskite: takes the target of a spell', () => {
  const x = start(['Spellskite']), { a, b } = x, s = x.on(a, 'Spellskite'), g = x.on(a, 'Bear'), z = put(x, b, 'Zap', { targets: [g] }); use(x, a, s, /Change/, { targets: [z] }); x.s(); assert.equal(x.o(s).damage, 3); assert.ok(x.g.zones.battlefield.includes(g));
});
test('Tekuthal: proliferates twice; three counters from others for an indestructible one', () => {
  const x = start(['Tekuthal, Inquiry Dominus', 'Bulk']), { a } = x, t = x.on(a, 'Tekuthal, Inquiry Dominus'), g = x.on(a, 'Bear'); assert.throws(() => use(x, a, t, /indestructible/));
  x.play(a, 'Bulk', { targets: [g] }); assert.throws(() => use(x, a, t, /indestructible/)); x.o(g).counters['+1/+1'] = 4; use(x, a, t, /indestructible/); assert.equal(x.plus(g), 1); assert.ok(has(x, t, 'indestructible'));
});
test('Skrelv: a color for toxic, hexproof and no blockers of it; it can\'t block', () => {
  const x = start(['Skrelv, Defector Mite']), { a, b } = x, s = x.on(a, 'Skrelv, Defector Mite'), g = x.on(a, 'Knight'), red = x.on(b, 'Bear'); assert.ok(has(x, s, 'cantBlock') || has(x, s, 'cantblock'));
  use(x, a, s, /Choose a color/, { targets: [g] }); x.say('R'); assert.throws(() => put(x, b, 'Zap', { targets: [g] })); put(x, a, 'Zap', { targets: [red] }); x.s();
  const r2 = x.on(b, 'Bear'); x.attack(a, [g], b); assert.throws(() => { for (let i = 0; i < 6 && x.g.turn.step !== 'blockers'; i++) { x.g.act(a.id, { type: 'nextStep' }); x.s(); } x.g.act(b.id, { type: 'block', uid: r2, attacker: g }); }); x.hit(); assert.equal(x.g.playerById(b.id).poison, 1);
});
test('Moonshaker Cavalry: flying and +X/+X', () => {
  const x = start(['Moonshaker Cavalry']), { a } = x, g = x.on(a, 'Bear'); x.play(a, 'Moonshaker Cavalry'); assert.deepEqual(pt(x, g), [4, 4]); assert.ok(has(x, g, 'flying'));
});

// ---- removal and other spells ----
test('Three Steps Ahead: each mode for its cost', () => {
  const x = start(['Three Steps Ahead'], { lands: 9 }), { a, b } = x, g = x.on(a, 'Giant'), z = put(x, b, 'Zap', { targets: [g] }); const u = x.toHand(x.g, a.id, 'Three Steps Ahead'), n = hand(x, a);
  put(x, a, '', { uid: u, modes: [0, 1, 2], targets: [[z], [g]] }); x.s(); if (x.g.choices.length) x.say(x.g.choices[0].options[0].value); assert.equal(field(x, a, 'Giant').length, 2); assert.equal(x.o(g)?.damage || 0, 0); assert.equal(hand(x, a), n);
});
test('Great Train Heist: untap with another combat, first strike, and Treasures', () => {
  const x = start(['Great Train Heist'], { lands: 9 }), { a, b } = x, g = x.on(a, 'Bear'); x.attack(a, [g], b); assert.ok(x.o(g).tapped); act(x, b, { type: 'declareBlockers' });
  x.play(a, 'Great Train Heist', { modes: [0, 1, 2], targets: [b.id] }); assert.ok(!x.o(g).tapped && has(x, g, 'first strike')); assert.deepEqual(pt(x, g), [3, 2]); x.hit(); assert.equal(toks(x, 'Treasure').length, 1); assert.ok(toks(x, 'Treasure')[0].tapped);
  assert.equal(x.g.turn.combats, 2);
});
test('Slip Out the Back: a counter, and out of phase', () => {
  const x = start(['Slip Out the Back']), { a } = x, g = x.on(a, 'Bear'); x.play(a, 'Slip Out the Back', { targets: [g] }); assert.ok(!x.g.zones.battlefield.includes(g) || x.o(g).phasedOut); nextTurn(x); nextTurn(x); assert.equal(x.plus(field(x, a, 'Bear')[0]), 1);
});
test('Damning Verdict: only creatures without counters', () => {
  const x = start(['Damning Verdict', 'Bulk']), { a, b } = x, g = x.on(a, 'Bear'); x.on(b, 'Giant'); x.play(a, 'Bulk', { targets: [g] }); x.play(a, 'Damning Verdict'); assert.ok(x.g.zones.battlefield.includes(g)); assert.equal(field(x, b, 'Giant').length, 0);
});
test('Strix Serenade: a creature countered, a Bird for its controller', () => {
  const x = start(['Strix Serenade']), { a, b } = x, g = put(x, a, 'Bear'); x.play(b, 'Strix Serenade', { targets: [g] }); assert.equal(field(x, a, 'Bear').length, 0); assert.equal(toks(x, 'Bird')[0].controller, a.id); const z = put(x, a, 'Bolt', { targets: [b.id] }); assert.throws(() => put(x, b, 'Strix Serenade', { targets: [z] }));
});
test("Sheoldred's Edict: a nontoken, a token, or a planeswalker", () => {
  const x = start(["Sheoldred's Edict", 'Walker']), { a, b } = x; x.on(b, 'Bear'); x.play(b.id === x.g.turn.active ? b : a, 'Squad'); x.play(a, "Sheoldred's Edict", { modes: [0] }); while (x.g.choices.length) x.say(x.g.choices[0].options[0].value); assert.equal(field(x, b, 'Bear').length, 0);
  nextTurn(x); step(x, 'main1'); x.play(b, 'Squad'); x.play(a, "Sheoldred's Edict", { modes: [1] }); while (x.g.choices.length) x.say(x.g.choices[0].options[0].value); assert.equal(toks(x, 'Soldier').filter((o) => o.controller === b.id).length, 1); assert.equal(toks(x, 'Soldier').filter((o) => o.controller === a.id).length, 2);
  const w = x.on(b, 'Walker'); x.o(w).counters.loyalty = 3; x.play(a, "Sheoldred's Edict", { modes: [2] }); while (x.g.choices.length) x.say(x.g.choices[0].options[0].value); assert.equal(field(x, b, 'Walker').length, 0);
});
test('Grasp of Fate: one from each opponent until it leaves', () => {
  const x = start(['Grasp of Fate'], { n: 3 }), { a, b, c } = x, [g, h] = [x.on(b, 'Bear'), x.on(c, 'Giant')]; x.play(a, 'Grasp of Fate'); x.say(g, h); assert.equal(field(x, b, 'Bear').length + field(x, c, 'Giant').length, 0); kill(x, a, field(x, a, 'Grasp of Fate')[0]); assert.equal(field(x, b, 'Bear').length + field(x, c, 'Giant').length, 2);
});
test('Summon: Bahamut: destroys, draws, then Mega Flare', () => {
  const x = start(['Summon: Bahamut'], { lands: 9 }), { a, b } = x, g = x.on(b, 'Bear'); x.on(a, 'Giant'); x.play(a, 'Summon: Bahamut'); x.say(g); assert.ok(!x.g.zones.battlefield.includes(g)); const [s] = field(x, a, 'Summon: Bahamut'); assert.equal(x.o(s).counters.lore, 1);
  x.o(s).counters.lore = 3; const was = life(x, b); nextTurn(x); nextTurn(x); assert.equal(life(x, b), was - 5); assert.equal(field(x, a, 'Summon: Bahamut').length, 0);
});
test('Flare of Duplication: a red creature instead of its cost, and a copy', () => {
  const x = start(['Flare of Duplication'], { lands: 1 }), { a, b } = x, was = life(x, b), g = x.on(a, 'Bear'), k = x.on(a, 'Knight'), z = put(x, a, 'Bolt', { targets: [b.id] });
  assert.throws(() => put(x, a, 'Flare of Duplication', { alt: 'flare', sacrificeMany: [k], targets: [z] })); put(x, a, 'Flare of Duplication', { alt: 'flare', sacrificeMany: [g], targets: [z] }); x.s(); while (x.g.choices.length) x.say(...x.g.choices[0].options.slice(0, x.g.choices[0].min).map((o) => o.value)); x.s(); assert.equal(life(x, b), was - 6);
});
test('Wear // Tear: either half, or both for both costs', () => {
  const x = start(['Wear // Tear'], { lands: 3 }), { a, b } = x, [r, e, r2] = [x.on(b, 'Rock'), x.on(b, 'Rune'), x.on(b, 'Rock')], u = x.toHand(x.g, a.id, 'Wear // Tear');
  const f = x.g.stateFor(a.id).mana.castable[u][0]; assert.deepEqual(f.fuse.map((p) => p.legal.length), [2, 1]); assert.ok(f.alts.some((q) => q.alt === 'fuse' && q.ok));
  put(x, a, '', { uid: u, face: 0, alt: 'fuse', targets: [[r], [e]] }); assert.deepEqual(field(x, a, 'Rainbow').filter((q) => x.o(q).tapped).length, 3); x.s(); assert.ok(![r, e].some((q) => x.g.zones.battlefield.includes(q))); assert.ok(x.g.zones.battlefield.includes(r2));
  const y = start(['Wear // Tear']), q = y.on(y.b, 'Rune'); y.play(y.a, 'Wear // Tear', { face: 1, targets: [q] }); assert.ok(!y.g.zones.battlefield.includes(q));
});
test('Midgar, City of Mako: a tapped land, or a raid first', () => {
  const x = start(['Midgar, City of Mako // Reactor Raid']), { a } = x, g = x.on(a, 'Rock'), u = x.toHand(x.g, a.id, 'Midgar, City of Mako // Reactor Raid'), n = hand(x, a);
  x.play(a, '', { uid: u, face: 1 }); x.say(g); assert.equal(hand(x, a), n + 1); const e = x.g.zones.exile[0]; assert.ok(e); land(x, a, e); assert.ok(x.o(field(x, a, 'Midgar, City of Mako')[0]).tapped);
});
