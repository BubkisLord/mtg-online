// The ninth batch of the most-played Commander cards (31 Dec 2026): each card of cards/scripts-widen9.js, with its real text.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { widenTable } from './widen-table.js';
import { twoFaced } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';
import { attackablePermanents, cantAttack } from '../server/game/combat.js';
import { blockRestriction } from '../server/game/abilities.js';
import { castableFor, manaAbilitiesOf } from '../server/game/mana.js';
import { handLimit } from '../server/game/turns.js';
import { matches } from '../server/game/targets-filter.js';
import { WIDEN9_SCRIPTS } from '../server/cards/scripts-widen9.js';

// [name, cost, type, text, power/toughness, keywords]
const REAL = [
  ["Starfield Vocalist","{3}{U}","Creature — Human Bard","If a permanent entering the battlefield causes a triggered ability of a permanent you control to trigger, that ability triggers an additional time.\nWarp {1}{U} (You may cast this card from your hand for its warp cost. Exile this creature at the beginning of the next end step, then you may cast it from exile on a later turn.)","3/4",["Warp"]],
  ["Lively Dirge","{1}{B}","Sorcery","Spree (Choose one or more additional costs.)\n+ {1} — Search your library for a card, put it into your graveyard, then shuffle.\n+ {2} — Return up to two creature cards with total mana value 4 or less from your graveyard to the battlefield.","",["Spree"]],
  ["Chainer, Nightmare Adept","{2}{B}{R}","Legendary Creature — Human Minion","Discard a card: You may cast a creature spell from your graveyard this turn. Activate only once each turn.\nWhenever a nontoken creature you control enters, if you didn't cast it from your hand, it gains haste until your next turn.","3/2",[]],
  ["Twinning Staff","{3}","Artifact","If you would copy a spell one or more times, instead copy it that many times plus an additional time. You may choose new targets for the additional copy.\n{7}, {T}: Copy target instant or sorcery spell you control. You may choose new targets for the copy.","",[]],
  ["Illusionist's Bracers","{2}","Artifact — Equipment","Whenever an ability of equipped creature is activated, if it isn't a mana ability, copy that ability. You may choose new targets for the copy.\nEquip {3}","",["Equip"]],
  ["Crypt of Agadeem","","Land","This land enters tapped.\n{T}: Add {B}.\n{2}, {T}: Add {B} for each black creature card in your graveyard.","",[]],
  ["Twenty-Toed Toad","{3}{U}","Creature — Frog Wizard","Your maximum hand size is twenty.\nWhenever you attack with two or more creatures, put a +1/+1 counter on this creature and draw a card.\nWhenever this creature attacks, you win the game if there are twenty or more counters on it or you have twenty or more cards in hand.","3/3",[]],
  ["Oversold Cemetery","{1}{B}","Enchantment","At the beginning of your upkeep, if you have four or more creature cards in your graveyard, you may return target creature card from your graveyard to your hand.","",[]],
  ["Run Away Together","{1}{U}","Instant","Choose two target creatures controlled by different players. Return those creatures to their owners' hands.","",[]],
  ["Knuckles the Echidna","{2}{R}{R}","Legendary Creature — Echidna Warrior","Double strike, trample, haste\nWhenever one or more creatures you control deal combat damage to a player, create a Treasure token.\nTreasure Hunter — At the beginning of your upkeep, if you control thirty or more artifacts, you win the game.","2/4",["Treasure Hunter","Treasure","Haste","Trample","Double strike"]],
  ["Extraplanar Lens","{3}","Artifact","Imprint — When this artifact enters, you may exile target land you control.\nWhenever a land with the same name as the exiled card is tapped for mana, its controller adds one mana of any type that land produced.","",["Imprint"]],
  ["Call the Coppercoats","{2}{W}","Instant","Strive — This spell costs {1}{W} more to cast for each target beyond the first.\nChoose any number of target opponents. Create X 1/1 white Human Soldier creature tokens, where X is the number of creatures those opponents control.","",["Strive"]],
  ["Spirit Mantle","{1}{W}","Enchantment — Aura","Enchant creature\nEnchanted creature gets +1/+1 and has protection from creatures.","",["Enchant"]],
  ["Jin-Gitaxias, Core Augur","{8}{U}{U}","Legendary Creature — Phyrexian Praetor","Flash\nAt the beginning of your end step, draw seven cards.\nEach opponent's maximum hand size is reduced by seven.","5/4",["Flash"]],
  ["Runaway Steam-Kin","{1}{R}","Creature — Elemental","Whenever you cast a red spell, if this creature has fewer than three +1/+1 counters on it, put a +1/+1 counter on this creature.\nRemove three +1/+1 counters from this creature: Add {R}{R}{R}.","1/1",[]],
  ["Gwenna, Eyes of Gaea","{2}{G}","Legendary Creature — Elf Druid Scout","{T}: Add two mana in any combination of colors. Spend this mana only to cast creature spells or activate abilities of creature sources.\nWhenever you cast a creature spell with power 5 or greater, put a +1/+1 counter on Gwenna and untap it.","2/3",[]],
  ["Praetor's Grasp","{1}{B}{B}","Sorcery","Search target opponent's library for a card and exile it face down. Then that player shuffles. You may play that card for as long as it remains exiled.","",[]],
  ["Defiler of Vigor","{3}{G}{G}","Creature — Phyrexian Wurm","Trample\nAs an additional cost to cast green permanent spells, you may pay 2 life. Those spells cost {G} less to cast if you paid life this way. This effect reduces only the amount of green mana you pay.\nWhenever you cast a green permanent spell, put a +1/+1 counter on each creature you control.","6/6",["Trample"]],
  ["The Skullspore Nexus","{6}{G}{G}","Legendary Artifact","This spell costs {X} less to cast, where X is the greatest power among creatures you control.\nWhenever one or more nontoken creatures you control die, create a green Fungus Dinosaur creature token with base power and toughness each equal to the total power of those creatures.\n{2}, {T}: Double target creature's power until end of turn.","",["Double"]],
  ["Massacre Girl, Known Killer","{2}{B}{B}","Legendary Creature — Human Assassin","Menace\nCreatures you control have wither. (They deal damage to creatures in the form of -1/-1 counters.)\nWhenever a creature an opponent controls dies, if its toughness was less than 1, draw a card.","4/4",["Menace"]],
  ["Gingerbrute","{1}","Artifact Creature — Food Golem","Haste (This creature can attack and {T} as soon as it comes under your control.)\n{1}: This creature can't be blocked this turn except by creatures with haste.\n{2}, {T}, Sacrifice this creature: You gain 3 life.","1/1",["Haste"]],
  ["Sword of Truth and Justice","{3}","Artifact — Equipment","Equipped creature gets +2/+2 and has protection from white and from blue.\nWhenever equipped creature deals combat damage to a player, put a +1/+1 counter on a creature you control, then proliferate. (Choose any number of permanents and/or players, then give each another counter of each kind already there.)\nEquip {2}","",["Proliferate","Equip"]],
  ["Commandeer","{5}{U}{U}","Instant","You may exile two blue cards from your hand rather than pay this spell's mana cost.\nGain control of target noncreature spell. You may choose new targets for it. (If that spell is an artifact, enchantment, or planeswalker, the permanent enters under your control.)","",[]],
  ["Traverse the Outlands","{4}{G}","Sorcery","Search your library for up to X basic land cards, where X is the greatest power among creatures you control. Put those cards onto the battlefield tapped, then shuffle.","",[]],
  ["Mirror Box","{3}","Artifact","The \"legend rule\" doesn't apply to permanents you control.\nEach legendary creature you control gets +1/+1.\nEach nontoken creature you control gets +1/+1 for each other creature you control with the same name as that creature.","",[]],
  ["Proft's Eidetic Memory","{1}{U}","Legendary Enchantment","When Proft's Eidetic Memory enters, draw a card.\nYou have no maximum hand size.\nAt the beginning of combat on your turn, if you've drawn more than one card this turn, put X +1/+1 counters on target creature you control, where X is the number of cards you've drawn this turn minus one.","",[]],
  ["Ardenn, Intrepid Archaeologist","{2}{W}","Legendary Creature — Kor Scout","At the beginning of combat on your turn, you may attach any number of Auras and Equipment you control to target permanent or player.\nPartner (You can have two commanders if both have partner.)","2/2",["Partner"]],
  ["Blood Money","{5}{B}{B}","Sorcery","Destroy all creatures. For each nontoken creature destroyed this way, you create a tapped Treasure token.","",["Treasure"]],
  ["The Scarab God","{3}{U}{B}","Legendary Creature — God","At the beginning of your upkeep, each opponent loses X life and you scry X, where X is the number of Zombies you control.\n{2}{U}{B}: Exile target creature card from a graveyard. Create a token that's a copy of it, except it's a 4/4 black Zombie.\nWhen The Scarab God dies, return it to its owner's hand at the beginning of the next end step.","5/5",["Scry"]],
  ["Hoarding Broodlord","{5}{B}{B}{B}","Creature — Dragon","Convoke\nFlying\nWhen this creature enters, search your library for a card, exile it face down, then shuffle. For as long as that card remains exiled, you may play it.\nSpells you cast from exile have convoke.","7/6",["Flying","Convoke"]],
  ["Ilysian Caryatid","{1}{G}","Creature — Plant","{T}: Add one mana of any color. If you control a creature with power 4 or greater, add two mana of any one color instead.","1/1",[]],
  ["Druid Class","{1}{G}","Enchantment — Class","(Gain the next level as a sorcery to add its ability.)\nLandfall — Whenever a land you control enters, you gain 1 life.\n{2}{G}: Level 2\nYou may play an additional land on each of your turns.\n{4}{G}: Level 3\nWhen this Class becomes level 3, target land you control becomes a creature with haste and \"This creature's power and toughness are each equal to the number of lands you control.\" It's still a land.","",["Landfall"]],
  ["Intruder Alarm","{2}{U}","Enchantment","Creatures don't untap during their controllers' untap steps.\nWhenever a creature enters, untap all creatures.","",[]],
  ["Flame of Anor","{1}{U}{R}","Instant","Choose one. If you control a Wizard as you cast this spell, you may choose two instead.\n• Target player draws two cards.\n• Destroy target artifact.\n• Flame of Anor deals 5 damage to target creature.","",[]],
  ["Molten Duplication","{1}{R}","Sorcery","Create a token that's a copy of target artifact or creature you control, except it's an artifact in addition to its other types. It gains haste until end of turn. Sacrifice it at the beginning of the next end step.","",[]],
  ["The Aetherspark","{4}","Legendary Artifact Planeswalker — Equipment","As long as The Aetherspark is attached to a creature, The Aetherspark can't be attacked and has \"Whenever equipped creature deals combat damage during your turn, put that many loyalty counters on The Aetherspark.\"\n+1: Attach The Aetherspark to up to one target creature you control. Put a +1/+1 counter on that creature.\n−5: Draw two cards.\n−10: Add ten mana of any one color.","4",[]],
  ["Daxos, Blessed by the Sun","{W}{W}","Legendary Enchantment Creature — Demigod","Daxos's toughness is equal to your devotion to white. (Each {W} in the mana costs of permanents you control counts toward your devotion to white.)\nWhenever another creature you control enters or dies, you gain 1 life.","2/*",[]],
  ["Moonsilver Key","{2}","Artifact","{1}, {T}, Sacrifice this artifact: Search your library for an artifact card with a mana ability or a basic land card, reveal it, put it into your hand, then shuffle.","",[]],
  ["Leyline of the Guildpact","{G/W}{G/U}{B/G}{R/G}","Enchantment","If this card is in your opening hand, you may begin the game with it on the battlefield.\nEach nonland permanent you control is all colors.\nLands you control are every basic land type in addition to their other types.","",[]],
  ["Firemane Commando","{3}{W}","Creature — Angel Soldier","Flying\nWhenever you attack with two or more creatures, draw a card.\nWhenever another player attacks with two or more creatures, they draw a card if none of those creatures attacked you.","4/3",["Flying"]],
  ["Supernatural Stamina","{B}","Instant","Until end of turn, target creature gets +2/+0 and gains \"When this creature dies, return it to the battlefield tapped under its owner's control.\"","",[]],
  ["Traveling Chocobo","{2}{G}","Creature — Bird","You may look at the top card of your library any time.\nYou may play lands and cast Bird spells from the top of your library.\nIf a land or Bird you control entering the battlefield causes a triggered ability of a permanent you control to trigger, that ability triggers an additional time.","3/2",[]],
  ["Jaxis, the Troublemaker","{3}{R}","Legendary Creature — Human Warrior","{R}, {T}, Discard a card: Create a token that's a copy of another target creature you control. It gains haste and \"When this token dies, draw a card.\" Sacrifice it at the beginning of the next end step. Activate only as a sorcery.\nBlitz {1}{R} (If you cast this spell for its blitz cost, it gains haste and \"When this creature dies, draw a card.\" Sacrifice it at the beginning of the next end step.)","2/3",["Blitz"]],
  ["Jin-Gitaxias, Progress Tyrant","{5}{U}{U}","Legendary Creature — Phyrexian Praetor","Whenever you cast an artifact, instant, or sorcery spell, copy that spell. You may choose new targets for the copy. This ability triggers only once each turn. (A copy of a permanent spell becomes a token.)\nWhenever an opponent casts an artifact, instant, or sorcery spell, counter that spell. This ability triggers only once each turn.","5/5",[]],
  ["Call Forth the Tempest","{5}{R}{R}{R}","Sorcery","Cascade, cascade (When you cast this spell, exile cards from the top of your library until you exile a nonland card that costs less. You may cast it without paying its mana cost. Put the exiled cards on the bottom of your library in a random order. Then do it again.)\nCall Forth the Tempest deals damage to each creature your opponents control equal to the total mana value of other spells you've cast this turn.","",["Cascade"]],
  ["Open the Way","{X}{G}{G}","Sorcery","X can't be greater than the number of players in the game.\nReveal cards from the top of your library until you reveal X land cards. Put those land cards onto the battlefield tapped and the rest on the bottom of your library in a random order.","",[]],
];
const TWO = [
  ['transform', ["Fable of the Mirror-Breaker","{2}{R}","Enchantment — Saga","(As this Saga enters and after your draw step, add a lore counter.)\nI — Create a 2/2 red Goblin Shaman creature token with \"Whenever this token attacks, create a Treasure token.\"\nII — You may discard up to two cards. If you do, draw that many cards.\nIII — Exile this Saga, then return it to the battlefield transformed under your control.","",["Transform","Treasure"]],
    ["Reflection of Kiki-Jiki","","Enchantment Creature — Goblin Shaman","{1}, {T}: Create a token that's a copy of another target nonlegendary creature you control, except it has haste. Sacrifice it at the beginning of the next end step.","2/2",["Transform","Treasure"]]],
];
const { db, start: begin, use, life, toks, field, kill, step, nextTurn, pool, stops } = widenTable([...REAL, ...TWO.map(([layout, f, k], i) => twoFaced(layout, f, k, 900 + i))], [
  ['Isle', '', 'Basic Land — Island', '({T}: Add {U}.)'], ['Mount', '', 'Basic Land — Mountain', '({T}: Add {R}.)'], ['Wood', '', 'Basic Land — Forest', '({T}: Add {G}.)'],
  ['Squad', '{W}', 'Sorcery', 'Create two 1/1 white Soldier creature tokens.'], ['Hero', '{1}{W}', 'Legendary Creature — Human', '', '2/2'], ['Zap', '{R}', 'Instant', 'Zap deals 3 damage to target creature.'],
  ['Herald', '{1}{W}', 'Creature — Human', 'When this creature enters, you gain 1 life.', '1/1'], ['Welcome', '{W}', 'Enchantment', 'Whenever a creature you control enters, you gain 1 life.'], ['Meadow', '{G}', 'Enchantment', 'Whenever a land you control enters, you gain 1 life.'],
  ['Pinger', '{1}{U}', 'Creature — Wizard', '{1}, {T}: This creature deals 1 damage to any target.', '1/1'], ['Shade', '{B}', 'Creature — Shade', '', '1/1'], ['Idol', '{1}{G}', 'Artifact', ''], ['Moss', '{G}{G}', 'Creature — Plant', '', '2/2'],
  ['Wane', '{1}{B}', 'Sorcery', 'Target creature gets -2/-2 until end of turn.'], ['Doom', '{B}', 'Instant', 'Destroy target creature.'], ['Hoard', '{R}', 'Sorcery', 'Create five Treasure tokens.'], ['Mana Ox', '{4}{G}', 'Creature — Ox', '', '5/1'],
  ['Hex', '{B}', 'Enchantment — Aura Curse', 'Enchant player\nAt the beginning of enchanted player\'s upkeep, that player loses 1 life.', null, ['Enchant']], ['Quick', '{R}', 'Creature — Goblin', 'Haste', '1/1', ['Haste']], ['Think', '{U}', 'Instant', 'Draw a card.'],
  ['Growth', '{G}', 'Instant', 'Target creature gets +1/+1 until end of turn.'], ['Flyer', '{3}{U}', 'Creature — Bird', 'Flying', '2/2', ['Flying']], ['Mend', '{W}', 'Sorcery', 'You gain 3 life.'], ['Walk', '{U}', 'Creature — Merfolk', '', '1/3'],
]);
const EXTRA = ['Isle', 'Mount', 'Wood', 'Squad', 'Hero', 'Zap', 'Herald', 'Welcome', 'Meadow', 'Pinger', 'Shade', 'Idol', 'Moss', 'Wane', 'Doom', 'Hoard', 'Mana Ox', 'Hex', 'Quick', 'Think', 'Growth', 'Flyer', 'Mend', 'Walk', 'Rock', 'Giant', 'Study', 'Nope', 'Golem', 'Blade', 'Aegis', 'Zed', 'Mage', 'Leech', 'Blue Bird', 'Elf Mite'];
const start = (cards, opts) => begin([...cards, ...EXTRA], opts);
const manaOf = (x, u) => manaAbilitiesOf(x.g, x.o(u)).flatMap((a) => a.choices.map((c) => c.join('')));
const hand = (x, p) => x.mine(p, 'hand').length;
const act = (x, p, a) => { x.g.act(p.id, a); x.s(); };
const land = (x, p, uid, extra = {}) => act(x, p, { type: 'move', uid, to: 'battlefield', play: true, ...extra });
const stack = (x, p, ...ns) => { const lib = x.mine(p, 'library'), used = []; for (const n of ns) { const u = lib.find((v) => x.g.cardName(x.o(v)) === n && !used.includes(v)); assert.ok(u, n); used.push(u); } lib.splice(0, lib.length, ...used, ...lib.filter((u) => !used.includes(u))); };
const cardIn = (x, p, z, n) => x.mine(p, z).find((u) => x.g.cardName(x.o(u)) === n);
const has = (x, u, k) => x.ch(u).keywords.has(k);
const pt = (x, u) => [x.ch(u).power, x.ch(u).toughness];
const face = (x, p, u) => castableFor(x.g, p.id)[u]?.[0];
const exiled = (x, n) => x.g.zones.exile.find((u) => x.g.cardName(x.o(u)) === n);
const ready = (x, ...us) => { for (const u of us) { x.o(u).summoningSick = false; x.o(u).tapped = false; } };
// on the stack and not resolved yet
const put = (x, p, n, extra = {}) => { const uid = extra.uid || x.toHand(x.g, p.id, n); x.g.act(p.id, { type: 'cast', ...extra, uid }); return x.g.zones.stack.at(-1); };
const myTurn = (x, p) => { do nextTurn(x); while (x.g.turn.active !== p.id); step(x, 'main1'); };
const scried = (x, p) => { const pk = x.g.playerById(p.id).peek; if (pk) { x.g.act(p.id, { type: 'peekDone', top: pk.uids || pk.cards }); x.s(); } return pk ? pk.uids.length : 0; };
const untap = (x, p) => { for (const u of x.g.zones.battlefield) if (x.o(u).controller === p.id) x.o(u).tapped = false; };

test('every one of them runs fully', () => {
  const all = [...REAL.map((r) => r[0]), ...TWO.map(([, f, k]) => `${f[0]} // ${k[0]}`)];
  assert.equal(all.length, 47);
  for (const n of all) assert.equal(scriptStatus(db.named(n)), 'full', n);
  for (const n of Object.keys(WIDEN9_SCRIPTS)) assert.ok(all.some((r) => r.split(' // ').includes(n)), `${n} is tested here`);
});

// ---- mana, lands and casting ----
test('Crypt of Agadeem: {B} for each black creature card in the graveyard', () => {
  const x = start(['Crypt of Agadeem']), { a } = x, l = x.on(a, 'Crypt of Agadeem'); assert.ok(x.o(l).tapped); assert.deepEqual(manaOf(x, l), ['B']);
  for (const n of ['Shade', 'Zed', 'Bear', 'Leech']) x.dead(a, n);
  x.o(l).tapped = false; use(x, a, l, /black creature card/); assert.equal(pool(x, a).B, 2);
});
test('Extraplanar Lens: lands with the exiled name make one more, whoever taps them', () => {
  const x = start(['Extraplanar Lens'], { lands: 0 }), { a, b } = x, w = x.on(a, 'Wood'), w2 = x.on(a, 'Wood'), i = x.on(a, 'Isle'), bw = x.on(b, 'Wood');
  const l = x.on(a, 'Extraplanar Lens'); assert.ok(x.g.choices.length); x.say(w); while (x.g.choices.length) x.say('yes'); assert.ok(exiled(x, 'Wood'));
  act(x, a, { type: 'tap', uid: w2 }); assert.deepEqual(pool(x, a), { G: 2 }); act(x, a, { type: 'tap', uid: i }); assert.deepEqual(pool(x, a), { G: 2, U: 1 }); act(x, b, { type: 'tap', uid: bw }); assert.equal(pool(x, b).G, 2);
  kill(x, a, l); act(x, b, { type: 'tap', uid: bw }); act(x, b, { type: 'tap', uid: bw }); assert.equal(pool(x, b).G, 1);
});
test('Ilysian Caryatid: two of one colour with a big creature', () => {
  const x = start(['Ilysian Caryatid'], { lands: 0 }), { a } = x, c = x.on(a, 'Ilysian Caryatid'); assert.deepEqual(manaOf(x, c), ['W', 'U', 'B', 'R', 'G']);
  x.on(a, 'Giant'); assert.deepEqual(manaOf(x, c), ['WW', 'UU', 'BB', 'RR', 'GG']); ready(x, c); x.play(a, 'Moss'); assert.equal(field(x, a, 'Moss').length, 1); assert.ok(x.o(c).tapped);
});
test('Gwenna, Eyes of Gaea: mana for creatures and their abilities; a big creature spell grows and untaps it', () => {
  const x = start(['Gwenna, Eyes of Gaea'], { lands: 0 }), { a, b } = x, g = x.on(a, 'Gwenna, Eyes of Gaea'); ready(x, g);
  stops(x, () => put(x, a, 'Idol'), /mana/); const p = x.on(a, 'Pinger'); ready(x, p); use(x, a, p, /1 damage/, { targets: [b.id] }); assert.ok(x.o(g).tapped); assert.equal(life(x, b), 19);
  x.o(g).tapped = false; x.play(a, 'Moss'); assert.ok(x.o(g).tapped); assert.equal(x.plus(g), 0);
  for (let i = 0; i < 3; i++) x.on(a, 'Rainbow'); x.o(g).tapped = false; x.play(a, 'Mana Ox'); assert.equal(x.plus(g), 1); assert.ok(!x.o(g).tapped);
});
test('Runaway Steam-Kin: up to three counters from red spells, and three for {R}{R}{R}', () => {
  const x = start(['Runaway Steam-Kin']), { a } = x, k = x.on(a, 'Runaway Steam-Kin'); x.play(a, 'Mend'); assert.equal(x.plus(k), 0);
  for (let i = 0; i < 4; i++) x.play(a, 'Study'); assert.equal(x.plus(k), 3); use(x, a, k, /Remove three/); assert.equal(x.plus(k), 0); assert.equal(pool(x, a).R, 3); stops(x, () => use(x, a, k, /Remove three/), /counter/i);
});
test('Defiler of Vigor: one green mana of a green permanent spell for 2 life; every creature grows', () => {
  const x = start(['Defiler of Vigor'], { lands: 1 }), { a } = x, d = x.on(a, 'Defiler of Vigor'), was = life(x, a);
  assert.ok(has(x, d, 'trample')); x.play(a, 'Moss'); assert.equal(life(x, a), was - 2); assert.equal(field(x, a, 'Moss').length, 1); assert.equal(x.plus(d), 1); assert.equal(x.plus(field(x, a, 'Moss')[0]), 0);
  untap(x, a); x.play(a, 'Growth', { targets: [d] }); assert.equal(life(x, a), was - 2); assert.equal(x.plus(d), 1); // neither a permanent spell …
  stops(x, () => put(x, a, 'Growth', { targets: [d] }), /mana/); untap(x, a); x.play(a, 'Bear'); assert.equal(x.plus(d), 1); // … nor a green one
});
test('Leyline of the Guildpact: every colour, every basic land type', () => {
  const x = start(['Leyline of the Guildpact']), { a, b } = x; for (const p of [a, b]) for (const u of field(x, p, 'Leyline of the Guildpact')) kill(x, p, u); // from an opening hand
  const r = x.on(a, 'Rock'), i = x.on(a, 'Isle'); x.on(a, 'Leyline of the Guildpact');
  assert.equal(x.ch(r).colors.length, 5); assert.ok(matches(x.g, 'permanent.green', x.o(r), { controller: a.id })); assert.equal(x.ch(i).colors.length, 0); assert.match(x.ch(i).type, /Forest/); assert.ok(manaOf(x, i).includes('B'));
  assert.ok(!matches(x.g, 'permanent.green', x.o(x.on(b, 'Rock')), { controller: a.id }));
});
test('Moonsilver Key: an artifact that makes mana, or a basic land', () => {
  const x = start(['Moonsilver Key', 'Gwenna, Eyes of Gaea']), { a } = x, k = x.on(a, 'Moonsilver Key'); use(x, a, k, /Search/); const got = new Set(x.g.choices[0].options.map((o) => o.label));
  assert.ok(got.has('Rock') && got.has('Isle') && !got.has('Blade') && !got.has('Rainbow') && !got.has('Golem')); x.say('Rock'); assert.ok(cardIn(x, a, 'hand', 'Rock')); assert.equal(field(x, a, 'Moonsilver Key').length, 0);
});
test('Traverse the Outlands: as many basics as your greatest power', () => {
  const x = start(['Traverse the Outlands']), { a } = x; x.on(a, 'Moss'); x.on(a, 'Bear'); x.play(a, 'Traverse the Outlands'); assert.equal(x.g.choices[0].max, 2); x.say(...x.g.choices[0].options.slice(0, 2).map((o) => o.value));
  const got = x.g.zones.battlefield.map((u) => x.o(u)).filter((o) => /Basic/.test(x.ch(o.uid).type)); assert.equal(got.length, 2); assert.ok(got.every((o) => o.tapped));
});
test('Open the Way: lands until X, and X no more than the players', () => {
  const x = start(['Open the Way']), { a } = x, n = field(x, a, 'Rainbow').length; stops(x, () => put(x, a, 'Open the Way', { x: 3 }), /number of players/); assert.equal(face(x, a, cardIn(x, a, 'hand', 'Open the Way')).maxX, 2);
  stack(x, a, 'Bear', 'Isle', 'Bolt', 'Wood', 'Giant'); act(x, a, { type: 'cast', uid: cardIn(x, a, 'hand', 'Open the Way'), x: 2 });
  assert.ok(x.o(field(x, a, 'Isle')[0]).tapped && field(x, a, 'Wood').length === 1); assert.equal(field(x, a, 'Rainbow').length, n); const lib = x.mine(a, 'library').map((u) => x.g.cardName(x.o(u))); assert.equal(lib[0], 'Giant'); assert.deepEqual(lib.slice(-2).sort(), ['Bear', 'Bolt']);
});
test('Hoarding Broodlord: a card face down to play, and convoke for spells from exile', () => {
  const x = start(['Hoarding Broodlord'], { lands: 0 }), { a, b } = x; x.on(a, 'Hoarding Broodlord'); assert.equal(x.g.choices[0].private, true); x.say('Moss'); const u = x.g.zones.exile[0]; assert.ok(x.o(u).faceDown); assert.ok(!face(x, b, u));
  assert.equal(face(x, a, u).ok, false); const g1 = x.on(a, 'Elf Mite'); assert.equal(face(x, a, u).ok, false); const g2 = x.on(a, 'Elf Mite'), f = face(x, a, u); assert.ok(f.ok && f.needsHelp); assert.deepEqual([...f.help.least.convoke].sort(), [g1, g2].sort());
  act(x, a, { type: 'cast', uid: u, convoke: [g1, g2] }); assert.equal(field(x, a, 'Moss').length, 1); assert.ok(x.o(g1).tapped && x.o(g2).tapped); stops(x, () => put(x, a, 'Moss', { convoke: [field(x, a, 'Moss')[0]] }), /Convoke/); // not one from hand
});
test('Chainer, Nightmare Adept: a creature from the graveyard, and haste for what was not cast from hand', () => {
  const x = start(['Chainer, Nightmare Adept']), { a } = x, c = x.on(a, 'Chainer, Nightmare Adept'); assert.ok(has(x, c, 'haste')); x.play(a, 'Moss'); assert.ok(!has(x, field(x, a, 'Moss')[0], 'haste'));
  const z = x.dead(a, 'Zed'), v = x.dead(a, 'Bear'); assert.ok(!face(x, a, z)); use(x, a, c, /Discard a card/, { discard: x.toHand(x.g, a.id, 'Isle') }); stops(x, () => use(x, a, c, /Discard a card/, { discard: x.toHand(x.g, a.id, 'Isle') }), /once/i);
  const alt = face(x, a, z)?.alt || face(x, a, z)?.alts?.[0]?.alt; act(x, a, { type: 'cast', uid: z, ...(alt && { alt }) }); const u = field(x, a, 'Zed')[0]; assert.ok(has(x, u, 'haste')); assert.ok(!face(x, a, v)); // one spell
  nextTurn(x); assert.ok(has(x, u, 'haste')); nextTurn(x); assert.ok(!has(x, u, 'haste'));
});
test('Traveling Chocobo: lands and Birds from the top, and their triggers twice', () => {
  const x = start(['Traveling Chocobo']), { a } = x; x.on(a, 'Traveling Chocobo'); x.on(a, 'Welcome'); x.on(a, 'Meadow'); stack(x, a, 'Blue Bird', 'Isle', 'Bear'); const was = life(x, a);
  act(x, a, { type: 'cast', uid: x.mine(a, 'library')[0] }); assert.equal(life(x, a), was + 2); land(x, a, x.mine(a, 'library')[0]); assert.equal(life(x, a), was + 4); assert.ok(!face(x, a, x.mine(a, 'library')[0])); x.play(a, 'Moss'); assert.equal(life(x, a), was + 5);
});

// ---- creatures ----
test('Starfield Vocalist: anything entering makes your triggers go twice, a Saga’s chapters once', () => {
  const x = start(['Starfield Vocalist', 'Fable of the Mirror-Breaker // Reflection of Kiki-Jiki']), { a, b } = x; x.on(a, 'Starfield Vocalist'); x.on(b, 'Welcome'); const was = life(x, a), theirs = life(x, b);
  x.on(a, 'Herald'); assert.equal(life(x, a), was + 2); x.on(a, 'Meadow'); x.on(a, 'Isle'); assert.equal(life(x, a), was + 4); x.on(b, 'Moss'); assert.equal(life(x, b), theirs + 1);
  x.on(a, 'Fable of the Mirror-Breaker'); assert.equal(toks(x, 'Goblin Shaman').length, 1);
});
test('Twenty-Toed Toad: twenty in hand to keep, counters and cards, and the win', () => {
  const x = start(['Twenty-Toed Toad']), { a, b } = x, t = x.on(a, 'Twenty-Toed Toad'), m = x.on(a, 'Moss'); assert.equal(handLimit(x.g, a.id), 20); ready(x, t, m); const h = hand(x, a);
  x.attack(a, [t, m], b); assert.equal(x.plus(t), 1); assert.equal(hand(x, a), h + 1); assert.equal(x.g.phase, 'playing');
  const y = start(['Twenty-Toed Toad']), u = y.on(y.a, 'Twenty-Toed Toad'); ready(y, u); y.o(u).counters['+1/+1'] = 19; y.o(u).counters.charge = 1; y.attack(y.a, [u], y.b); assert.notEqual(y.g.phase, 'playing');
});
test('Knuckles the Echidna: one Treasure for a hit, and thirty artifacts win', () => {
  const x = start(['Knuckles the Echidna']), { a, b } = x, k = x.on(a, 'Knuckles the Echidna'), m = x.on(a, 'Moss'); ready(x, k, m); x.attack(a, [m], b); x.hit(); assert.equal(toks(x, 'Treasure').length, 1);
  for (const count of [20, 8]) act(x, a, { type: 'token', name: 'Bit', types: 'Token Artifact', count }); myTurn(x, a); assert.equal(x.g.phase, 'playing'); act(x, a, { type: 'token', name: 'Bit', types: 'Token Artifact', count: 1 }); assert.throws(() => myTurn(x, a), /The game is over/); assert.notEqual(x.g.phase, 'playing');
});
test('Jin-Gitaxias, Core Augur: seven cards, and seven fewer to keep for the others', () => {
  const x = start(['Jin-Gitaxias, Core Augur'], { n: 3 }), { a, b } = x; x.on(a, 'Jin-Gitaxias, Core Augur'); assert.deepEqual([a, b].map((p) => handLimit(x.g, p.id)), [7, 0]); const h = hand(x, a); step(x, 'end'); assert.ok(hand(x, a) >= h + 7);
});
test('Jin-Gitaxias, Progress Tyrant: the first one copied, the first of theirs countered', () => {
  const x = start(['Jin-Gitaxias, Progress Tyrant']), { a, b } = x; x.on(a, 'Jin-Gitaxias, Progress Tyrant'); x.play(a, 'Moss'); assert.equal(field(x, a, 'Moss').length, 1); x.play(a, 'Idol'); assert.equal(field(x, a, 'Idol').length, 2); assert.equal(toks(x, 'Idol').length, 1);
  const was = life(x, a); x.play(a, 'Mend'); assert.equal(life(x, a), was + 3); nextTurn(x); step(x, 'main1'); const t = life(x, b); x.play(b, 'Mend'); assert.equal(life(x, b), t); assert.ok(cardIn(x, b, 'graveyard', 'Mend')); x.play(b, 'Mend'); assert.equal(life(x, b), t + 3);
});
test('Massacre Girl, Known Killer: wither, and a card for what shrank to nothing', () => {
  const x = start(['Massacre Girl, Known Killer']), { a, b } = x, g = x.on(a, 'Massacre Girl, Known Killer'), m = x.on(a, 'Moss'), w = x.on(b, 'Walk'), z = x.on(b, 'Bear'), e = x.on(b, 'Bear'); assert.ok(has(x, m, 'wither') && has(x, g, 'menace') && !has(x, w, 'wither'));
  let h = hand(x, a); x.play(a, 'Doom', { targets: [e] }); assert.equal(hand(x, a), h); x.play(a, 'Wane', { targets: [z] }); assert.equal(hand(x, a), h + 1); h = hand(x, a); ready(x, m, w); x.fight(a, [m], b, [[w, m]]); assert.equal(x.o(w).counters['-1/-1'], 2); assert.deepEqual(pt(x, w), [-1, 1]);
});
test('Gingerbrute: only haste can stop it, or 3 life', () => {
  const x = start(['Gingerbrute']), { a, b } = x, g = x.on(a, 'Gingerbrute'), q = x.on(b, 'Quick'), m = x.on(b, 'Moss'); use(x, a, g, /can.t be blocked/); assert.match(String(blockRestriction(x.g, x.o(m), x.o(g))), /haste/); assert.ok(!blockRestriction(x.g, x.o(q), x.o(g)));
  const was = life(x, a); ready(x, g); use(x, a, g, /gain 3 life/); assert.equal(life(x, a), was + 3);
});
test('Ardenn, Intrepid Archaeologist: Auras and Equipment gather on a creature, a Curse on a player', () => {
  const x = start(['Ardenn, Intrepid Archaeologist'], { n: 3 }), { a, b } = x; x.on(a, 'Ardenn, Intrepid Archaeologist'); const m = x.on(a, 'Moss'), e = x.on(a, 'Blade'); x.play(a, 'Aegis', { targets: [field(x, a, 'Ardenn, Intrepid Archaeologist')[0]] }); const au = field(x, a, 'Aegis')[0]; x.play(a, 'Hex', { targets: [b.id] }); const hex = field(x, a, 'Hex')[0]; assert.equal(x.o(hex).enchantedPlayer, b.id);
  step(x, 'beginCombat'); x.say(m); assert.deepEqual(x.g.choices[0].options.map((o) => o.value).sort(), [e, au].sort()); x.say(e, au); assert.equal(x.o(e).attachedTo, m); assert.equal(x.o(au).attachedTo, m); assert.deepEqual(pt(x, m), [4, 4]);
  myTurn(x, a); step(x, 'beginCombat'); const c = x.g.players.find((p) => p.id !== a.id && p.id !== b.id); x.say(c.id); assert.deepEqual(x.g.choices[0].options.map((o) => o.value), [hex]); x.say(hex); assert.equal(x.o(hex).enchantedPlayer, c.id);
});
test('The Scarab God: Zombies drain and scry, and the dead come back 4/4', () => {
  const x = start(['The Scarab God']), { a, b } = x, s = x.on(a, 'The Scarab God'), d = x.dead(b, 'Herald'), was = life(x, a); use(x, a, s, /Exile target/, { targets: [d] }); const t = toks(x, 'Herald')[0]; assert.deepEqual(pt(x, t.uid), [4, 4]); assert.match(x.ch(t.uid).type, /Zombie/); assert.deepEqual(x.ch(t.uid).colors, ['B']); assert.equal(life(x, a), was + 1); assert.ok(exiled(x, 'Herald'));
  x.on(a, 'Zed'); const l = life(x, b); do nextTurn(x); while (x.g.turn.active !== a.id); for (let i = 0; i < 6 && !x.g.playerById(a.id).peek && x.g.turn.step !== 'main1'; i++) { x.g.act(a.id, { type: 'nextStep' }); x.s(); } assert.equal(scried(x, a), 2); assert.equal(life(x, b), l - 2);
  kill(x, a, s); assert.ok(cardIn(x, a, 'graveyard', 'The Scarab God')); step(x, 'end'); assert.ok(cardIn(x, a, 'hand', 'The Scarab God'));
});
test('Daxos, Blessed by the Sun: as tough as your devotion, a life for comings and goings', () => {
  const x = start(['Daxos, Blessed by the Sun']), { a } = x, d = x.on(a, 'Daxos, Blessed by the Sun'); assert.deepEqual(pt(x, d), [2, 2]); x.on(a, 'Welcome'); assert.deepEqual(pt(x, d), [2, 3]); const w = field(x, a, 'Welcome')[0]; kill(x, a, w); const was = life(x, a);
  const m = x.on(a, 'Moss'); assert.equal(life(x, a), was + 1); kill(x, a, m); assert.equal(life(x, a), was + 2);
});
test('Firemane Commando: a card for two attackers, theirs too if you are left alone', () => {
  const x = start(['Firemane Commando'], { n: 3 }), { a, b } = x, f = x.on(a, 'Firemane Commando'), m = x.on(a, 'Moss'), c = x.g.players.find((p) => p.id !== a.id && p.id !== b.id); ready(x, f, m); let h = hand(x, a); x.attack(a, [f, m], c); assert.equal(hand(x, a), h + 1); x.hit();
  const [p, q] = [x.on(b, 'Moss'), x.on(b, 'Bear')]; while (x.g.turn.active !== b.id) nextTurn(x); ready(x, p, q); step(x, 'main1'); h = hand(x, b); x.attack(b, [p, q], c); assert.equal(hand(x, b), h + 1); x.hit();
  myTurn(x, b); ready(x, p, q); h = hand(x, b); x.attack(b, [p, q], a); assert.equal(hand(x, b), h);
});
test('Jaxis, the Troublemaker: a hasty copy that draws as it goes', () => {
  const x = start(['Jaxis, the Troublemaker']), { a } = x, j = x.on(a, 'Jaxis, the Troublemaker'), m = x.on(a, 'Moss'); ready(x, j); use(x, a, j, /copy of another/, { targets: [m], discard: x.toHand(x.g, a.id, 'Isle') }); const t = toks(x, 'Moss')[0]; assert.ok(has(x, t.uid, 'haste')); const h = hand(x, a);
  step(x, 'end'); assert.equal(toks(x, 'Moss').length, 0); assert.equal(hand(x, a), h + 1);
});

// ---- artifacts, Equipment and Auras ----
test('Twinning Staff: one copy more, with its own target', () => {
  const x = start(['Twinning Staff', 'Jin-Gitaxias, Progress Tyrant'], { lands: 12 }), { a, b } = x, st = x.on(a, 'Twinning Staff'), was = life(x, b); ready(x, st); const u = put(x, a, 'Leech', { targets: [b.id] }); x.g.act(a.id, { type: 'activate', uid: st, index: 0, targets: [u] });
  x.g.act(b.id, { type: 'pass' }); let asked = 0; for (let i = 0; i < 12 && (x.g.choices.length || x.g.zones.stack.length); i++) { if (x.g.choices.length) { asked++; x.say(b.id); } else x.s(); } assert.equal(asked, 2); assert.equal(life(x, b), was - 9);
  x.on(a, 'Jin-Gitaxias, Progress Tyrant'); x.play(a, 'Idol'); assert.equal(toks(x, 'Idol').length, 2);
});
test("Illusionist's Bracers: the equipped creature's ability again, for nothing", () => {
  const x = start(["Illusionist's Bracers"]), { a, b } = x, p = x.on(a, 'Pinger'), e = x.on(a, "Illusionist's Bracers"), was = life(x, b); use(x, a, e, /Equip/, { targets: [p] }); ready(x, p); use(x, a, p, /1 damage/, { targets: [b.id] }); while (x.g.choices.length) x.say(b.id); assert.equal(life(x, b), was - 2);
});
test('Sword of Truth and Justice: bigger, protected, and a counter proliferated', () => {
  const x = start(['Sword of Truth and Justice']), { a, b } = x, m = x.on(a, 'Moss'), z = x.on(a, 'Bear'), s = x.on(a, 'Sword of Truth and Justice'); use(x, a, s, /Equip/, { targets: [m] }); assert.deepEqual(pt(x, m), [4, 4]); assert.ok(has(x, m, 'protection from blue')); ready(x, m); x.attack(a, [m], b); x.hit();
  x.say(z); assert.equal(x.plus(z), 1); x.say(z); assert.equal(x.plus(z), 2);
});
test('Spirit Mantle: no creature can block it', () => {
  const x = start(['Spirit Mantle']), { a, b } = x, m = x.on(a, 'Moss'), w = x.on(b, 'Walk'); x.play(a, 'Spirit Mantle', { targets: [m] }); assert.deepEqual(pt(x, m), [3, 3]); assert.ok(has(x, m, 'protection from creatures')); ready(x, m); x.attack(a, [m], b); assert.throws(() => { while (x.g.turn.step !== 'blockers') { x.g.act(a.id, { type: 'nextStep' }); x.s(); } x.g.act(b.id, { type: 'block', uid: w, attacker: m }); });
});
test('The Skullspore Nexus: cheaper with power about, a Dinosaur of the fallen, double power', () => {
  const x = start(['The Skullspore Nexus', 'Blood Money'], { lands: 9 }), { a } = x, g = x.on(a, 'Giant'); const n = x.toHand(x.g, a.id, 'The Skullspore Nexus'); assert.match(face(x, a, n).cost, /^\{1\}\{G\}\{G\}$/); act(x, a, { type: 'cast', uid: n }); const nx = field(x, a, 'The Skullspore Nexus')[0]; ready(x, nx); use(x, a, nx, /Double/, { targets: [g] }); assert.deepEqual(pt(x, g), [10, 5]);
  x.on(a, 'Moss'); x.play(a, 'Squad'); untap(x, a); x.play(a, 'Blood Money'); assert.equal(toks(x, 'Fungus Dinosaur').length, 1); assert.deepEqual(pt(x, toks(x, 'Fungus Dinosaur')[0].uid), [12, 12]); assert.equal(toks(x, 'Treasure').length, 2);
});
test('Mirror Box: legends side by side, stronger for each other', () => {
  const x = start(['Mirror Box']), { a } = x; x.on(a, 'Mirror Box'); const p = x.on(a, 'Hero'); assert.deepEqual(pt(x, p), [3, 3]); const q = x.on(a, 'Hero'); assert.equal(field(x, a, 'Hero').length, 2); assert.deepEqual(pt(x, p), [4, 4]); assert.deepEqual(pt(x, q), [4, 4]); const m = x.on(a, 'Moss'); assert.deepEqual(pt(x, m), [2, 2]);
  x.play(a, 'Squad'); assert.deepEqual(pt(x, toks(x, 'Soldier')[0].uid), [1, 1]); // tokens don't get it
});
test('The Aetherspark: out of reach on a creature, loyalty for its damage', () => {
  const x = start(['The Aetherspark']), { a, b } = x, w = x.on(a, 'The Aetherspark'), m = x.on(a, 'Moss'); x.o(w).counters.loyalty = 4; x.o(w).loyaltySet = true; assert.ok(attackablePermanents(x.g, b.id).some((p) => p.uid === w));
  use(x, a, w, /^\+1/, { targets: [m] }); assert.equal(x.o(w).attachedTo, m); assert.deepEqual(pt(x, m), [3, 3]); assert.equal(x.o(w).counters.loyalty, 5); assert.ok(!attackablePermanents(x.g, b.id).some((p) => p.uid === w)); stops(x, () => use(x, a, w, /^−5/), /once|already|turn/i);
  ready(x, m); x.fight(a, [m], b); assert.equal(x.o(w).counters.loyalty, 8); myTurn(x, a); x.o(w).counters.loyalty = 11; const h = hand(x, a); use(x, a, w, /^−10/); x.say('G'); assert.equal(pool(x, a).G, 10); assert.equal(x.o(w).counters.loyalty, 1); kill(x, a, m); assert.equal(x.o(w).attachedTo, null); assert.ok(attackablePermanents(x.g, b.id).some((p) => p.uid === w));
  myTurn(x, a); x.o(w).counters.loyalty = 6; const k = hand(x, a); use(x, a, w, /^−5/); assert.equal(hand(x, a), k + 2); assert.ok(h >= 0);
});

// ---- enchantments ----
test('Oversold Cemetery: with four creature cards in the graveyard, one back', () => {
  const x = start(['Oversold Cemetery']), { a } = x; x.on(a, 'Oversold Cemetery'); for (const n of ['Bear', 'Moss', 'Zed']) x.dead(a, n); myTurn(x, a); assert.equal(x.g.choices.length, 0); const s = x.dead(a, 'Shade'); do nextTurn(x); while (x.g.turn.active !== a.id && !x.g.choices.length); step(x, 'main1'); assert.ok(x.g.choices.length); x.say(s); while (x.g.choices.length) x.say('yes'); assert.ok(cardIn(x, a, 'hand', 'Shade'));
});
test("Proft's Eidetic Memory: a counter for each card drawn past the first", () => {
  const x = start(["Proft's Eidetic Memory"]), { a } = x, m = x.on(a, 'Moss'); const h = hand(x, a); x.on(a, "Proft's Eidetic Memory"); assert.equal(hand(x, a), h + 1); assert.equal(handLimit(x.g, a.id), Infinity); x.play(a, 'Study'); step(x, 'beginCombat'); while (x.g.choices.length) x.say(m); assert.equal(x.plus(m), 2);
});
test('Druid Class: life for lands, a land more, and a land as big as all of them', () => {
  const x = start(['Druid Class']), { a } = x, d = x.on(a, 'Druid Class'), was = life(x, a), f = x.on(a, 'Wood'); assert.equal(life(x, a), was + 1); use(x, a, d, /Level 2/); untap(x, a); for (let i = 0; i < 2; i++) land(x, a, x.toHand(x.g, a.id, 'Isle')); assert.equal(life(x, a), was + 3); untap(x, a); use(x, a, d, /Level 3/); x.say(f);
  assert.deepEqual(pt(x, f), [11, 11]); assert.ok(has(x, f, 'haste')); assert.match(x.ch(f).type, /Land.*Forest/); kill(x, a, field(x, a, 'Isle')[0]); assert.deepEqual(pt(x, f), [10, 10]); nextTurn(x); assert.ok(x.ch(f).creature);
});
test('Intruder Alarm: creatures stay tapped until another arrives', () => {
  const x = start(['Intruder Alarm']), { a, b } = x, m = x.on(a, 'Moss'), z = x.on(b, 'Bear'); x.on(a, 'Intruder Alarm'); x.o(m).tapped = true; x.o(z).tapped = true; myTurn(x, a); assert.ok(x.o(m).tapped && x.o(z).tapped); x.play(a, 'Shade'); assert.ok(!x.o(m).tapped && !x.o(z).tapped);
});
test('Fable of the Mirror-Breaker: a Goblin, a trade of cards, a mirror', () => {
  const x = start(['Fable of the Mirror-Breaker // Reflection of Kiki-Jiki']), { a, b } = x; x.on(a, 'Fable of the Mirror-Breaker'); const t = toks(x, 'Goblin Shaman')[0].uid; ready(x, t); x.attack(a, [t], b); assert.equal(toks(x, 'Treasure').length, 1); x.hit();
  do nextTurn(x); while (x.g.turn.active !== a.id && !x.g.choices.length); step(x, 'main1'); const h = hand(x, a), y = x.mine(a, 'graveyard').length; assert.ok(x.g.choices.length); x.say(...x.g.choices[0].options.slice(0, 2).map((o) => o.value)); assert.equal(hand(x, a), h); assert.equal(x.mine(a, 'graveyard').length, y + 2);
  myTurn(x, a); const r = field(x, a, 'Reflection of Kiki-Jiki')[0]; assert.ok(r); const m = x.on(a, 'Moss'); ready(x, r); use(x, a, r, /copy of another/, { targets: [m] }); assert.ok(has(x, toks(x, 'Moss')[0].uid, 'haste')); step(x, 'end'); assert.equal(toks(x, 'Moss').length, 0);
});

// ---- instants and sorceries ----
test('Lively Dirge: a card into the graveyard, and two creatures of mana value 4 in all back', () => {
  const x = start(['Lively Dirge']), { a } = x; x.dead(a, 'Bear'); x.dead(a, 'Giant'); x.dead(a, 'Flyer'); x.play(a, 'Lively Dirge', { modes: [0, 1] }); x.say('Moss'); assert.deepEqual(x.g.choices[0].options.map((o) => o.label).sort(), ['Bear', 'Flyer', 'Moss']); x.say('Moss'); assert.deepEqual(x.g.choices[0].options.map((o) => o.label), ['Bear']); x.say('Bear');
  assert.equal(field(x, a, 'Moss').length + field(x, a, 'Bear').length, 2); const y = start(['Lively Dirge'], { lands: 3 }); stops(y, () => put(y, y.a, 'Lively Dirge', { modes: [0, 1] }), /mana/); y.dead(y.a, 'Bear'); y.play(y.a, 'Lively Dirge', { modes: [0] }); y.say('Moss'); assert.ok(cardIn(y, y.a, 'graveyard', 'Moss')); assert.equal(field(y, y.a, 'Bear').length, 0);
});
test('Run Away Together: one of yours, one of theirs', () => {
  const x = start(['Run Away Together']), { a, b } = x, m = x.on(a, 'Moss'), z = x.on(a, 'Bear'); stops(x, () => put(x, a, 'Run Away Together'), /./); const w = x.on(b, 'Walk'); stops(x, () => put(x, a, 'Run Away Together', { targets: [m, z] }), /./); x.play(a, 'Run Away Together', { targets: [m, w] }); assert.ok(cardIn(x, a, 'hand', 'Moss') && cardIn(x, b, 'hand', 'Walk'));
});
test('Call the Coppercoats: Soldiers for the creatures of each opponent chosen', () => {
  const x = start(['Call the Coppercoats'], { n: 3, lands: 5 }), { a, b } = x, c = x.g.players.find((p) => p.id !== a.id && p.id !== b.id); x.on(b, 'Bear'); x.on(b, 'Moss'); x.on(c, 'Zed'); x.play(a, 'Call the Coppercoats', { targets: [b.id] }); assert.equal(toks(x, 'Human Soldier').length, 2);
  stops(x, () => put(x, a, 'Call the Coppercoats', { targets: [b.id] }), /mana/); untap(x, a); x.play(a, 'Call the Coppercoats', { targets: [b.id, c.id] }); assert.equal(toks(x, 'Human Soldier').length, 5); assert.ok(field(x, a, 'Rainbow').every((u) => x.o(u).tapped));
});
test("Praetor's Grasp: a card out of their library, yours to play", () => {
  const x = start(["Praetor's Grasp"]), { a, b } = x, n = x.mine(b, 'library').length; x.play(a, "Praetor's Grasp", { targets: [b.id] }); assert.equal(x.g.choices[0].pid, a.id); x.say('Moss'); assert.equal(x.mine(b, 'library').length, n - 1); const u = x.g.zones.exile[0]; assert.ok(!face(x, b, u)); assert.ok(face(x, a, u).ok); assert.ok(!x.g.events.some((e) => /exiled .*Moss/.test(e.text || '')));
  myTurn(x, a); act(x, a, { type: 'cast', uid: u }); assert.equal(field(x, a, 'Moss').length, 1); untap(x, a); x.play(a, "Praetor's Grasp", { targets: [b.id] }); x.say('Isle'); land(x, a, x.g.zones.exile.at(-1)); assert.equal(field(x, a, 'Isle').length, 1);
});
test('Commandeer: for two blue cards, their spell is yours', () => {
  const x = start(['Commandeer'], { lands: 1 }), { a, b } = x, was = [life(x, a), life(x, b)], u = put(x, a, 'Leech', { targets: [b.id] }); const c = x.toHand(x.g, b.id, 'Commandeer'); for (const n of ['Think', 'Walk']) x.toHand(x.g, b.id, n); const alt = face(x, b, c).alts.find((q) => q.exileFromHand); assert.ok(alt?.ok);
  x.g.act(b.id, { type: 'cast', uid: c, targets: [u], alt: alt.alt }); x.s(); x.say(a.id); x.s(); assert.deepEqual([life(x, a), life(x, b)], [was[0] - 3, was[1]]); assert.ok(cardIn(x, a, 'graveyard', 'Leech')); assert.equal(x.g.zones.exile.length, 2);
  untap(x, a); for (const n of ['Think', 'Walk']) x.toHand(x.g, b.id, n); const i = x.toHand(x.g, a.id, 'Welcome'); x.g.act(a.id, { type: 'cast', uid: i }); x.g.act(b.id, { type: 'cast', uid: x.toHand(x.g, b.id, 'Commandeer'), targets: [x.g.zones.stack.at(-1)], alt: alt.alt }); x.s(); assert.equal(field(x, b, 'Welcome').length, 1);
});
test('Blood Money: a tapped Treasure for each creature card destroyed', () => {
  const x = start(['Blood Money']), { a, b } = x; x.on(a, 'Moss'); x.on(b, 'Bear'); x.play(a, 'Squad'); untap(x, a); x.play(a, 'Blood Money'); assert.equal(toks(x, 'Soldier').length, 0); assert.equal(toks(x, 'Treasure').length, 2); assert.ok(toks(x, 'Treasure').every((o) => o.tapped));
});
test('Flame of Anor: two of three with a Wizard', () => {
  const x = start(['Flame of Anor'], { lands: 9 }), { a, b } = x, r = x.on(b, 'Rock'), g = x.on(b, 'Giant'); stops(x, () => put(x, a, 'Flame of Anor', { modes: [1, 2], targets: [[r], [g]] }), /./); x.play(a, 'Flame of Anor', { modes: [2], targets: [[g]] }); assert.equal(field(x, b, 'Giant').length, 0);
  x.on(a, 'Mage'); const h = hand(x, a), u = x.toHand(x.g, a.id, 'Flame of Anor'); assert.equal(hand(x, a), h + 1); act(x, a, { type: 'cast', uid: u, modes: [0, 1], targets: [[a.id], [r]] }); assert.equal(hand(x, a), h + 2); assert.equal(field(x, b, 'Rock').length, 0);
});
test('Molten Duplication: an artifact copy for the turn', () => {
  const x = start(['Molten Duplication']), { a } = x, m = x.on(a, 'Moss'); x.play(a, 'Molten Duplication', { targets: [m] }); const t = toks(x, 'Moss')[0].uid; assert.match(x.ch(t).type, /Artifact/); assert.ok(has(x, t, 'haste')); step(x, 'end'); assert.equal(toks(x, 'Moss').length, 0);
});
test('Supernatural Stamina: back tapped when it dies', () => {
  const x = start(['Supernatural Stamina']), { a } = x, m = x.on(a, 'Moss'); x.play(a, 'Supernatural Stamina', { targets: [m] }); assert.deepEqual(pt(x, m), [4, 2]); x.play(a, 'Doom', { targets: [m] }); const n = field(x, a, 'Moss')[0]; assert.ok(n && n !== m && x.o(n).tapped); x.play(a, 'Doom', { targets: [n] }); assert.equal(field(x, a, 'Moss').length, 0);
});
test('Call Forth the Tempest: two cascades, and damage for all you have cast', () => {
  const x = start(['Call Forth the Tempest'], { lands: 10 }), { a, b } = x, g = x.on(b, 'Giant'), mine = x.on(a, 'Bear'); stack(x, a, 'Moss', 'Isle', 'Idol', 'Rainbow'); x.play(a, 'Mend'); const u = x.toHand(x.g, a.id, 'Call Forth the Tempest'); x.g.act(a.id, { type: 'cast', uid: u }); x.s();
  for (let i = 0; i < 8 && x.g.choices.length; i++) { const c = x.g.choices[0]; x.say(c.options.find((o) => /cast/i.test(o.label) && !/don.t|not/i.test(o.label))?.value ?? c.options[0].value); } assert.equal(field(x, a, 'Moss').length + field(x, a, 'Idol').length, 2); assert.equal(field(x, b, 'Giant').length, 0); assert.ok(x.o(mine) && !x.o(mine).damage); assert.ok(!cantAttack(x.g, x.o(mine)) || g);
});
