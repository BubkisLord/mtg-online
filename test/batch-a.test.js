// Batch A of the Commander cards ranked from 2,251 on (2 Jan 2027): each card of cards/scripts-batch-a.js, with its real text.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { widenTable } from './widen-table.js';
import { twoFaced } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';
import { castableFor } from '../server/game/mana.js';
import { moveObject } from '../server/game/zones.js';
import { abilitiesFor } from '../server/game/triggers.js';
import { combatRules, goadersOf, legalBlocks } from '../server/game/combat.js';
import { BATCH_A_SCRIPTS } from '../server/cards/scripts-batch-a.js';

// [name, cost, type, text, power/toughness, keywords]
const REAL = [
  ["Bloodthirsty Blade","{2}","Artifact — Equipment","Equipped creature gets +2/+0 and is goaded. (It attacks each combat if able and attacks a player other than you if able.)\n{1}: Attach this Equipment to target creature an opponent controls. Activate only as a sorcery.","",["Goad"]],
  ["Planar Incision","{1}{U}","Instant","Exile target artifact or creature, then return it to the battlefield under its owner's control with a +1/+1 counter on it.","",null],
  ["Glacial Chasm","","Land","Cumulative upkeep—Pay 2 life. (At the beginning of your upkeep, put an age counter on this permanent, then sacrifice it unless you pay its upkeep cost for each age counter on it.)\nWhen this land enters, sacrifice a land.\nCreatures you control can't attack.\nPrevent all damage that would be dealt to you.","",["Cumulative upkeep"]],
  ["Sphinx of the Second Sun","{6}{U}{U}","Creature — Sphinx","Flying\nAt the beginning of each of your postcombat main phases, there is an additional beginning phase after this phase. (The beginning phase includes the untap, upkeep, and draw steps.)","6/6",["Flying"]],
  ["The Regalia","{4}","Legendary Artifact — Vehicle","Haste\nWhenever The Regalia attacks, reveal cards from the top of your library until you reveal a land card. Put that card onto the battlefield tapped and the rest on the bottom of your library in a random order.\nCrew 1","4/4",["Haste","Crew"]],
  ["Combat Research","{U}","Enchantment — Aura","Enchant creature\nEnchanted creature has \"Whenever this creature deals combat damage to a player, draw a card.\"\nAs long as enchanted creature is legendary, it gets +1/+1 and has ward {1}. (Whenever enchanted creature becomes the target of a spell or ability an opponent controls, counter it unless that player pays {1}.)","",["Enchant"]],
  ["Final Showdown","{W}","Instant","Spree (Choose one or more additional costs.)\n+ {1} — All creatures lose all abilities until end of turn.\n+ {1} — Choose a creature you control. It gains indestructible until end of turn.\n+ {3}{W}{W} — Destroy all creatures.","",["Spree"]],
  ["The Key to the Vault","{1}{U}","Legendary Artifact — Equipment","Whenever equipped creature deals combat damage to a player, look at that many cards from the top of your library. You may exile a nonland card from among them. Put the rest on the bottom of your library in a random order. You may cast the exiled card without paying its mana cost.\nEquip {2}{U}","",["Equip"]],
  ["Hermit Druid","{1}{G}","Creature — Human Druid","{G}, {T}: Reveal cards from the top of your library until you reveal a basic land card. Put that card into your hand and all other cards revealed this way into your graveyard.","1/1",null],
  ["Blacksmith's Skill","{W}","Instant","Target permanent gains hexproof and indestructible until end of turn. If it's an artifact creature, it gets +2/+2 until end of turn.","",null],
  ["Umbral Mantle","{3}","Artifact — Equipment","Equipped creature has \"{3}, {Q}: This creature gets +2/+2 until end of turn.\" ({Q} is the untap symbol.)\nEquip {0}","",["Equip"]],
  ["Stuffy Doll","{5}","Artifact Creature — Construct","Indestructible\nAs this creature enters, choose a player.\nWhenever this creature is dealt damage, it deals that much damage to the chosen player.\n{T}: This creature deals 1 damage to itself.","0/1",["Indestructible"]],
  ["Jaya's Immolating Inferno","{X}{R}{R}","Legendary Sorcery","(You may cast a legendary sorcery only if you control a legendary creature or planeswalker.)\nJaya's Immolating Inferno deals X damage to each of up to three targets.","",null],
  ["Season of Weaving","{4}{U}{U}","Sorcery","Choose up to five {P} worth of modes. You may choose the same mode more than once.\n{P} — Draw a card.\n{P}{P} — Choose an artifact or creature you control. Create a token that's a copy of it.\n{P}{P}{P} — Return each nonland, nontoken permanent to its owner's hand.","",null],
  ["It That Heralds the End","{1}{C}","Creature — Eldrazi Drone","Colorless spells you cast with mana value 7 or greater cost {1} less to cast.\nOther colorless creatures you control get +1/+1.","2/2",null],
  ["Deep Gnome Terramancer","{1}{W}","Creature — Gnome Wizard","Flash\nMold Earth — Whenever one or more lands enter under an opponent's control without being played, you may search your library for a Plains card, put it onto the battlefield tapped, then shuffle. Do this only once each turn.","2/2",["Mold Earth","Flash"]],
  ["Flare of Cultivation","{1}{G}{G}","Sorcery","You may sacrifice a nontoken green creature rather than pay this spell's mana cost.\nSearch your library for up to two basic land cards, reveal those cards, put one onto the battlefield tapped and the other into your hand, then shuffle.","",null],
  ["Gonti, Night Minister","{2}{B}{B}","Legendary Creature — Aetherborn Rogue","Whenever a player casts a spell they don't own, that player creates a Treasure token.\nWhenever a creature deals combat damage to one of your opponents, its controller looks at the top card of that opponent's library and exiles it face down. They may play that card for as long as it remains exiled. Mana of any type can be spent to cast a spell this way.","3/4",["Treasure"]],
  ["Y'shtola Rhul","{4}{U}{U}","Legendary Creature — Cat Druid","At the beginning of your end step, exile target creature you control, then return it to the battlefield under its owner's control. Then if it's the first end step of the turn, there is an additional end step after this step.","3/5",null],
  ["Brainstealer Dragon","{5}{B}{B}","Creature — Dragon Horror","Flying\nAt the beginning of your end step, exile the top card of each opponent's library. You may play those cards for as long as they remain exiled. If you cast a spell this way, you may spend mana as though it were mana of any color to cast it.\nWhenever a nonland permanent an opponent owns enters the battlefield under your control, they lose life equal to its mana value.","6/6",["Flying"]],
  ["Jetmir, Nexus of Revels","{1}{R}{G}{W}","Legendary Creature — Cat Demon","Creatures you control get +1/+0 and have vigilance as long as you control three or more creatures.\nCreatures you control also get +1/+0 and have trample as long as you control six or more creatures.\nCreatures you control also get +1/+0 and have double strike as long as you control nine or more creatures.","5/4",null],
  ["Wrathful Red Dragon","{3}{R}{R}","Creature — Dragon","Flying\nWhenever a Dragon you control is dealt damage, it deals that much damage to any target that isn't a Dragon.","5/5",["Flying"]],
  ["Nine-Lives Familiar","{1}{B}{B}","Creature — Cat","This creature enters with eight revival counters on it if you cast it.\nWhen this creature dies, if it had a revival counter on it, return it to the battlefield with one fewer revival counter on it at the beginning of the next end step.","1/1",null],
  ["Sword of Wealth and Power","{3}","Artifact — Equipment","Equipped creature gets +2/+2 and has protection from instants and from sorceries.\nWhenever equipped creature deals combat damage to a player, create a Treasure token. When you next cast an instant or sorcery spell this turn, copy that spell. You may choose new targets for the copy.\nEquip {2}","",["Treasure","Equip"]],
  ["Song of Totentanz","{X}{R}","Sorcery","Create X 1/1 black Rat creature tokens with \"This token can't block.\" Creatures you control gain haste until end of turn.","",null],
  ["Rev, Tithe Extractor","{3}{B}","Legendary Creature — Human Rogue","Whenever you attack, target creature gains deathtouch until end of turn.\nWhenever one or more creatures you control deal combat damage to a player, create a Treasure token, then look at the top card of that player's library and exile it face down. You may cast that card for as long as it remains exiled. (A Treasure token is an artifact with \"{T}, Sacrifice this token: Add one mana of any color.\")","3/3",["Treasure"]],
  ["Ioreth of the Healing House","{2}{U}","Legendary Creature — Human Cleric","{T}: Untap another target permanent.\n{T}: Untap two other target legendary creatures.","1/4",null],
  ["Rest in Peace","{1}{W}","Enchantment","When this enchantment enters, exile all graveyards.\nIf a card or token would be put into a graveyard from anywhere, exile it instead.","",null],
  ["Constant Mists","{1}{G}","Instant","Buyback—Sacrifice a land. (You may sacrifice a land in addition to any other costs as you cast this spell. If you do, put this card into your hand as it resolves.)\nPrevent all combat damage that would be dealt this turn.","",["Buyback"]],
  ["Invert Polarity","{U}{U}{R}","Instant","Choose target spell, then flip a coin. If you win the flip, gain control of that spell and you may choose new targets for it. If you lose the flip, counter that spell.","",null],
  ["Grafted Exoskeleton","{4}","Artifact — Equipment","Equipped creature gets +2/+2 and has infect. (It deals damage to creatures in the form of -1/-1 counters and to players in the form of poison counters.)\nWhenever this Equipment becomes unattached from a permanent, sacrifice that permanent.\nEquip {2}","",["Equip"]],
  ["Pact of the Serpent","{1}{B}{B}","Sorcery","Choose a creature type. Target player draws X cards and loses X life, where X is the number of creatures they control of the chosen type.","",null],
  ["Conduit of Ruin","{6}","Creature — Eldrazi","When you cast this spell, you may search your library for a colorless creature card with mana value 7 or greater, reveal it, then shuffle and put that card on top.\nThe first creature spell you cast each turn costs {2} less to cast.","5/5",null],
  ["Survival of the Fittest","{1}{G}","Enchantment","{G}, Discard a creature card: Search your library for a creature card, reveal that card, put it into your hand, then shuffle.","",null],
  ["Squee, the Immortal","{1}{R}{R}","Legendary Creature — Goblin","You may cast this card from your graveyard or from exile.","2/1",null],
  ["Season of Growth","{1}{G}","Enchantment","Whenever a creature you control enters, scry 1. (Look at the top card of your library. You may put that card on the bottom.)\nWhenever you cast a spell that targets a creature you control, draw a card.","",["Scry"]],
  ["Fighter Class","{R}{W}","Enchantment — Class","(Gain the next level as a sorcery to add its ability.)\nWhen this Class enters, search your library for an Equipment card, reveal it, put it into your hand, then shuffle.\n{1}{R}{W}: Level 2\nEquip abilities you activate cost {2} less to activate.\n{3}{R}{W}: Level 3\nWhenever a creature you control attacks, up to one target creature blocks it this combat if able.","",null],
  ["Chthonian Nightmare","{1}{B}","Enchantment","When this enchantment enters, you get {E}{E}{E} (three energy counters).\nPay X {E}, Sacrifice a creature, Return this enchantment to its owner's hand: Return target creature card with mana value X from your graveyard to the battlefield. Activate only as a sorcery.","",null],
  ["Delay","{1}{U}","Instant","Counter target spell. If the spell is countered this way, exile it with three time counters on it instead of putting it into its owner's graveyard. If it doesn't have suspend, it gains suspend. (At the beginning of its owner's upkeep, they remove a time counter. When the last is removed, they may play it without paying its mana cost. If it's a creature, it has haste.)","",null],
  ["Orthion, Hero of Lavabrink","{3}{R}","Legendary Creature — Human Soldier","{1}{R}, {T}: Create a token that's a copy of another target creature you control. It gains haste. Sacrifice it at the beginning of the next end step. Activate only as a sorcery.\n{6}{R}{R}{R}, {T}: Create five tokens that are copies of another target creature you control. They gain haste. Sacrifice them at the beginning of the next end step. Activate only as a sorcery.","3/3",null],
  ["Starfall Invocation","{3}{W}{W}","Sorcery","Gift a card (You may promise an opponent a gift as you cast this spell. If you do, they draw a card before its other effects.)\nDestroy all creatures. If the gift was promised, return a creature card put into your graveyard this way to the battlefield under your control.","",["Gift"]],
  ["End the Festivities","{R}","Sorcery","End the Festivities deals 1 damage to each opponent and each creature and planeswalker they control.","",null],
  ["Manabarbs","{3}{R}","Enchantment","Whenever a player taps a land for mana, this enchantment deals 1 damage to that player.","",null],
  ["Overlord of the Balemurk","{3}{B}{B}","Enchantment Creature — Avatar Horror","Impending 5—{1}{B} (If you cast this spell for its impending cost, it enters with five time counters and isn't a creature until the last is removed. At the beginning of your end step, remove a time counter from it.)\nWhenever this permanent enters or attacks, mill four cards, then you may return a non-Avatar creature card or a planeswalker card from your graveyard to your hand.","5/5",["Impending","Mill"]],
  ["Displace","{2}{U}","Instant","Exile up to two target creatures you control, then return those cards to the battlefield under their owner's control.","",null],
];
const TWO = [
  ["transform", ["Primal Amulet","{4}","Artifact","Instant and sorcery spells you cast cost {1} less to cast.\nWhenever you cast an instant or sorcery spell, put a charge counter on this artifact. Then if there are four or more charge counters on it, you may remove those counters and transform it.","",["Transform"]],
    ["Primal Wellspring","","Land","(Transforms from Primal Amulet.)\n{T}: Add one mana of any color. When that mana is spent to cast an instant or sorcery spell, copy that spell and you may choose new targets for the copy.",""]],
  ["split", ["Funeral Room","{2}{B}","Enchantment — Room","Whenever a creature you control dies, each opponent loses 1 life and you gain 1 life.\n(You may cast either half. That door unlocks on the battlefield. As a sorcery, you may pay the mana cost of a locked door to unlock it.)","",null],
    ["Awakening Hall","{6}{B}{B}","Enchantment — Room","When you unlock this door, return all creature cards from your graveyard to the battlefield.\n(You may cast either half. That door unlocks on the battlefield. As a sorcery, you may pay the mana cost of a locked door to unlock it.)",""]],
];
const { db, start: begin, use, life, toks, field, kill, names, step, nextTurn, pool, stops, idx } = widenTable([...REAL, ...TWO.map(([layout, f, k], i) => twoFaced(layout, f, k, 900 + i))], [
  ['Isle', '', 'Basic Land — Island', '({T}: Add {U}.)'], ['Wood', '', 'Basic Land — Forest', '({T}: Add {G}.)'], ['Hero', '{1}{W}', 'Legendary Creature — Human', '', '2/2'], ['Heroine', '{1}{W}', 'Legendary Creature — Human', '', '2/2'], ['Zap', '{R}', 'Instant', 'Zap deals 3 damage to target creature.'],
  ['Ping', '{R}', 'Instant', 'Ping deals 2 damage to target player.'], ['Peek', '{U}', 'Instant', 'Draw a card.'], ['Big Zap', '{4}{R}', 'Instant', 'Big Zap deals 9 damage to any target.'],
  ['Titan', '{8}', 'Creature — Eldrazi', '', '8/8'], ['Husk', '{2}', 'Creature — Eldrazi', '', '2/2'], ['Drake', '{2}{U}', 'Creature — Dragon', 'Flying', '3/3', ['Flying']], ['Sage', '{1}{G}', 'Creature — Avatar', '', '2/2'],
  ['Shooter', '{R}', 'Creature — Goblin', '{T}: This creature deals 1 damage to target creature.', '1/1'], ['Boost', '{W}', 'Instant', 'Target creature gets +1/+1 until end of turn.'], ['Dig', '{G}', 'Sorcery', 'Search your library for a basic land card, put it onto the battlefield tapped, then shuffle.'],
  ['Shake', '{R}', 'Instant', 'Destroy target artifact.'], ['Walker', '{2}{W}', 'Planeswalker — Test', '+1: You gain 1 life.', '3'],
]);
const start = (cards, opts) => begin([...cards, 'Giant', 'Study', 'Golem', 'Isle', 'Wood', 'Plains', 'Hero', 'Zap', 'Ping', 'Peek', 'Blade', 'Elf Mite', 'Nope', 'Leech', 'Boost', 'Titan', 'Drake', 'Sage', 'Husk', 'Big Zap', 'Dig', 'Shake', 'Walker', 'Heroine'], { copies: 4, ...opts });
const hand = (x, p) => x.mine(p, 'hand').length;
const act = (x, p, a) => { x.g.act(p.id, a); x.s(); };
const q = (x) => x.g.choices[0];
const top = (x, p, n) => { const u = x.toHand(x.g, p.id, n); moveObject(x.g, x.o(u), 'library', { by: null, quiet: true, index: 0 }); return x.mine(p, 'library')[0]; };
const mainOf = (x, p) => { do nextTurn(x); while (x.g.turn.active !== p.id); step(x, 'main1'); };
// one step on, discarding down to seven when the turn waits for it
const nextTurnStep = (x) => { const p = x.g.turn.active; if (x.g.turn.step === 'cleanup' && hand(x, { id: p }) > 7) { nextTurn(x); return; } if (!x.g.priority) x.g.act(p, { type: 'nextStep' }); x.s(); };
const exiled = (x, name) => x.g.zones.exile.map((u) => x.o(u)).filter((o) => x.g.card(o.card).name === name);

test('every one of them runs fully, and no script is left over', () => {
  const all = [...REAL.map((r) => r[0]), ...TWO.map(([, f]) => f[0])], keys = new Set([...REAL.map((r) => r[0]), ...TWO.flatMap(([, f, b]) => [f[0], b[0], `${f[0]} // ${b[0]}`])]);
  assert.equal(all.length, 47);
  for (const n of REAL.map((r) => r[0])) assert.equal(scriptStatus(db.named(n)), 'full', n);
  for (const [, f, b] of TWO) assert.equal(scriptStatus(db.named(f[0]) || db.named(`${f[0]} // ${b[0]}`)), 'full', f[0]);
  assert.deepEqual(Object.keys(BATCH_A_SCRIPTS).filter((n) => !keys.has(n)), []);
});

test('Bloodthirsty Blade: onto an opponent’s creature, which is goaded', () => {
  const x = start(['Bloodthirsty Blade']), { a, b } = x, m = x.on(b, 'Bear'), e = x.on(a, 'Bloodthirsty Blade');
  stops(x, () => use(x, a, e, /^\{1\}: Attach/, { targets: [x.on(a, 'Bear')] }), /target/i);
  use(x, a, e, /^\{1\}: Attach/, { targets: [m] });
  assert.equal(x.o(e).attachedTo, m); assert.equal(x.ch(m).power, 4);
  assert.deepEqual(goadersOf(x.g, x.o(m)), [a.id]);
});

test('Primal Amulet: four spells, then Primal Wellspring copies what its mana casts', () => {
  const x = start(['Primal Amulet'], { lands: 12, copies: 8 }), { a, b } = x, u = x.on(a, 'Primal Amulet');
  for (let i = 0; i < 3; i++) { x.play(a, 'Peek'); assert.equal(q(x), undefined); }
  assert.equal(x.o(u).counters.charge, 3);
  x.play(a, 'Peek'); x.say('no'); assert.equal(x.o(u).counters.charge, 4);
  x.play(a, 'Peek'); x.say('yes'); assert.equal(x.ch(u).name, 'Primal Wellspring'); assert.ok(!x.o(u).counters.charge);
  const was = life(x, b);
  act(x, a, { type: 'tap', uid: u, tap: true, mana: 'R' });
  x.play(a, 'Ping', { targets: [b.id] }); if (q(x)) x.say(...q(x).options.slice(0, q(x).min || 1).map((o) => o.value));
  assert.equal(life(x, b), was - 4);
  x.play(a, 'Ping', { targets: [b.id] }); assert.equal(life(x, b), was - 6); // not its mana
});

test('Planar Incision and Displace: back under their owner’s control', () => {
  const x = start(['Planar Incision', 'Displace']), { a, b } = x, g = x.on(a, 'Golem'), m = x.on(b, 'Bear');
  x.play(a, 'Planar Incision', { targets: [m] }); const [m2] = field(x, b, 'Bear'); assert.notEqual(m2, m); assert.equal(x.plus(m2), 1);
  const e = x.on(a, 'Elf Mite'); stops(x, () => x.play(a, 'Displace', { targets: [m2] }), /target/i);
  x.play(a, 'Displace', { targets: [g, e] });
  assert.ok(!x.o(g) || x.o(g).zone !== 'battlefield'); assert.equal(field(x, a, 'Golem').length, 1); assert.equal(field(x, a, 'Elf Mite').length, 1); assert.equal(x.plus(field(x, a, 'Golem')[0]), 0);
});

test('Glacial Chasm: no damage to you, no attacks, and more life each upkeep', () => {
  const x = start(['Glacial Chasm']), { a, b } = x; x.toHand(x.g, a.id, 'Glacial Chasm');
  const lands = x.g.zones.battlefield.length, u = x.on(a, 'Glacial Chasm'); if (q(x)) x.say(q(x).options.find((o) => o.value !== u).value);
  assert.equal(x.g.zones.battlefield.length, lands);
  const was = life(x, a); x.play(b, 'Ping', { targets: [a.id] }); x.play(b, 'Big Zap', { targets: [a.id] }); assert.equal(life(x, a), was);
  x.play(a, 'Leech', { targets: [a.id] }); assert.equal(life(x, a), was - 3); // not damage
  const g = x.on(b, 'Giant'); nextTurn(x); x.fight(b, [g], a, []); assert.equal(life(x, a), was - 3);
  const m = x.on(a, 'Giant');
  for (let i = 0; i < 40 && !(x.g.turn.active === a.id && x.g.turn.step === 'upkeep'); i++) { if (q(x)) break; nextTurnStep(x); }
  if (q(x)) x.say(q(x).options[0].value);
  assert.equal(x.o(u).counters.age, 1); assert.equal(life(x, a), was - 5);
  assert.ok(x.ch(m).keywords.has('cantAttack'));
});

test('Sphinx of the Second Sun: untap, upkeep and draw again after each second main phase', () => {
  const x = start(['Sphinx of the Second Sun']), { a, b } = x; mainOf(x, a); x.on(a, 'Sphinx of the Second Sun'); const r = x.on(a, 'Golem');
  step(x, 'main2'); x.s(); x.o(r).tapped = true; const h = hand(x, a);
  step(x, 'end');
  assert.equal(x.o(r).tapped, false); assert.equal(hand(x, a), h + 1); assert.equal(x.g.turn.active, a.id);
  // ending the turn early still gives it, and it happens once
  mainOf(x, a); x.o(r).tapped = true; const lib = x.mine(a, 'library').length;
  nextTurn(x);
  assert.equal(x.o(r).tapped, false); assert.equal(x.mine(a, 'library').length, lib - 1); assert.equal(x.g.turn.active, b.id);
});

test('Y’shtola Rhul: blinks at the end step, and there are two of them', () => {
  const x = start(["Y'shtola Rhul"]), { a } = x; const y = x.on(a, "Y'shtola Rhul"), m = x.on(a, 'Bear');
  step(x, 'end'); x.say(m); const [m2] = field(x, a, 'Bear'); assert.notEqual(m2, m);
  for (let i = 0; i < 6 && !q(x); i++) nextTurnStep(x);
  assert.equal(x.g.turn.active, a.id); x.say(m2); const [m3] = field(x, a, 'Bear'); assert.notEqual(m3, m2);
  nextTurn(x); assert.notEqual(x.g.turn.active, a.id); assert.equal(field(x, a, 'Bear')[0], m3); assert.ok(x.o(y));
});

test('The Regalia: a land onto the battlefield as it attacks', () => {
  const x = start(['The Regalia']), { a, b } = x, r = x.on(a, 'The Regalia'), c = x.on(a, 'Bear');
  const n = () => x.g.zones.battlefield.filter((u) => x.o(u).controller === a.id && /Land/.test(x.ch(u).type)).length;
  top(x, a, 'Isle'); top(x, a, 'Study'); const was = n();
  use(x, a, r, /Crew/, { crew: [c] }); x.attack(a, [r], b);
  assert.equal(n(), was + 1); assert.equal(x.o(field(x, a, 'Isle')[0]).tapped, true); assert.notEqual(x.g.cardName(x.o(x.mine(a, 'library')[0])), 'Study');
});

test('Combat Research: a card for a hit; a legendary creature is bigger and has ward', () => {
  const x = start(['Combat Research']), { a, b } = x, h = x.on(a, 'Hero'), m0 = x.on(a, 'Bear');
  x.play(a, 'Combat Research', { targets: [h] }); assert.equal(x.ch(h).power, 3); assert.ok([...x.ch(h).keywords].some((k) => /ward/.test(k)));
  x.play(b, 'Peek'); const t = field(x, b, 'Rainbow').filter((u) => x.o(u).tapped).length; x.play(b, 'Ping', { targets: [a.id] }); x.play(b, 'Zap', { targets: [m0] }); assert.equal(field(x, b, 'Rainbow').filter((u) => x.o(u).tapped).length, t + 2);
  x.play(b, 'Zap', { targets: [h] }); assert.equal(field(x, b, 'Rainbow').filter((u) => x.o(u).tapped).length, t + 4); // {R} and ward {1}
  const h2 = x.on(a, 'Heroine'); x.play(a, 'Combat Research', { targets: [h2] }); mainOf(x, a); const n = hand(x, a); x.fight(a, [h2], b, []); assert.equal(hand(x, a), n + 1);
  const m = x.on(a, 'Bear'); x.o(x.g.zones.battlefield.find((u) => x.ch(u).name === 'Combat Research')).attachedTo = m; x.s(); assert.equal(x.ch(m).power, 2);
});

test('Funeral Room // Awakening Hall: the first door drains, the second raises the dead', () => {
  const x = start(['Funeral Room'], { lands: 14 }), { a, b } = x, la = life(x, a), lb = life(x, b);
  const u = x.toHand(x.g, a.id, 'Funeral Room // Awakening Hall'); act(x, a, { type: 'cast', uid: u, face: 0 }); const r = x.g.zones.battlefield.at(-1);
  kill(x, a, x.on(a, 'Bear')); assert.deepEqual([life(x, a), life(x, b)], [la + 1, lb - 1]); kill(x, b, x.on(b, 'Bear')); assert.equal(life(x, b), lb - 1);
  x.dead(a, 'Giant'); use(x, a, r, /Unlock Awakening Hall/);
  assert.equal(field(x, a, 'Giant').length, 1); assert.equal(field(x, a, 'Bear').length, 1); assert.equal(field(x, b, 'Bear').length, 0);
});

test('Final Showdown: no abilities, one that lives, and the rest destroyed', () => {
  const x = start(['Final Showdown'], { lands: 10 }), { a, b } = x, m = x.on(a, 'Bear'), d = x.on(b, 'Drake'), o = x.on(a, 'Golem');
  x.play(a, 'Final Showdown', { modes: [0] }); assert.ok(!x.ch(d).keywords.has('flying')); assert.ok(x.o(m));
  x.play(a, 'Final Showdown', { modes: [0, 1, 2] }); x.say(m);
  assert.equal(x.o(m)?.zone, 'battlefield'); assert.equal(field(x, b, 'Drake').length, 0); assert.equal(x.o(o)?.zone === 'battlefield', false);
});

test('The Key to the Vault: cast one of the cards seen for nothing', () => {
  const x = start(['The Key to the Vault']), { a, b } = x, m = x.on(a, 'Golem'), e = x.on(a, 'The Key to the Vault');
  use(x, a, e, /Equip/, { targets: [m] }); top(x, a, 'Isle'); const g = top(x, a, 'Giant'); top(x, a, 'Peek');
  x.fight(a, [m], b, []); assert.ok(!q(x).options.some((o) => x.g.cardName(x.o(o.value)) === 'Isle')); x.say(g);
  for (let i = 0; i < 3 && q(x); i++) x.say(q(x).options[0].value);
  x.s(); assert.equal(field(x, a, 'Giant').length, 1);
});

test('Hermit Druid: a basic to hand, the rest to the graveyard', () => {
  const x = start(['Hermit Druid']), { a } = x, u = x.on(a, 'Hermit Druid'); top(x, a, 'Isle'); top(x, a, 'Rainbow'); top(x, a, 'Study'); x.o(u).summoningSick = false;
  use(x, a, u, /Reveal/); assert.ok(names(x, a, 'hand').includes('Isle')); assert.deepEqual(names(x, a, 'graveyard').sort(), ['Rainbow', 'Study']);
});

test('Blacksmith’s Skill: safe, and bigger when it’s an artifact creature', () => {
  const x = start(["Blacksmith's Skill"]), { a } = x, g = x.on(a, 'Golem'), m = x.on(a, 'Bear');
  for (const u of [g, m]) { x.play(a, "Blacksmith's Skill", { targets: [u] }); assert.ok(x.ch(u).keywords.has('hexproof') && x.ch(u).keywords.has('indestructible')); }
  assert.deepEqual([x.ch(g).power, x.ch(m).power], [5, 2]);
});

test('Umbral Mantle: {Q} untaps the creature, so only a tapped one can', () => {
  const x = start(['Umbral Mantle']), { a } = x, m = x.on(a, 'Bear'), e = x.on(a, 'Umbral Mantle'); use(x, a, e, /Equip/, { targets: [m] });
  x.o(m).summoningSick = false; stops(x, () => use(x, a, m, /\{Q\}/), /untapped/);
  x.o(m).tapped = true; use(x, a, m, /\{Q\}/); assert.equal(x.o(m).tapped, false); assert.equal(x.ch(m).power, 4);
  x.o(m).tapped = true; x.o(m).summoningSick = true; stops(x, () => use(x, a, m, /\{Q\}/), /summoning/);
});

test('Stuffy Doll: a player is chosen as it enters, and is dealt what it is dealt', () => {
  const x = start(['Stuffy Doll'], { n: 3 }), { a, g } = x, third = g.players[2], was0 = life(x, third);
  const u = x.on(a, 'Stuffy Doll'); assert.equal(q(x).options.length, 3); x.say(third.id);
  x.play(a, 'Big Zap', { targets: [u] }); assert.equal(life(x, third), was0 - 9); assert.ok(x.o(u));
  x.o(u).summoningSick = false; const was = life(x, third); use(x, a, u, /1 damage to itself/); assert.equal(life(x, third), was - 1);
});

test('Jaya’s Immolating Inferno: X to each of three targets, with a legendary creature', () => {
  const x = start(["Jaya's Immolating Inferno"]), { a, b } = x, m = x.on(b, 'Golem'), e = x.on(b, 'Bear'), was = life(x, b);
  stops(x, () => x.play(a, "Jaya's Immolating Inferno", { x: 3, targets: [m, e, b.id] }), /legendary/i);
  x.on(a, 'Hero'); x.play(a, "Jaya's Immolating Inferno", { x: 3, targets: [m, e, b.id] });
  assert.equal(life(x, b), was - 3); assert.equal(field(x, b, 'Golem').length + field(x, b, 'Bear').length, 0);
});

test('Season of Weaving: cards, a copy, or every nontoken permanent back', () => {
  const x = start(['Season of Weaving'], { lands: 12 }), { a, b } = x, m = x.on(a, 'Golem'), e = x.on(b, 'Bear'), h = hand(x, a);
  x.play(a, 'Season of Weaving', { modes: [0, 1, 1] }); x.say(m); if (q(x)) x.say(m); assert.equal(toks(x, 'Golem').length, 2); assert.equal(hand(x, a), h + 1);
  x.play(a, 'Season of Weaving', { modes: [0, 0, 2] }); assert.equal(field(x, a, 'Golem').length, 2); assert.ok(names(x, b, 'hand').includes('Bear')); assert.ok(!x.o(e) || x.o(e).zone !== 'battlefield'); assert.ok(field(x, a, 'Rainbow').length);
});

test('It That Heralds the End: big colorless spells cost less, other colorless creatures grow', () => {
  const x = start(['It That Heralds the End']), { a } = x, u = x.on(a, 'It That Heralds the End'), t = x.toHand(x.g, a.id, 'Titan'), k = x.toHand(x.g, a.id, 'Husk'), g = x.on(a, 'Husk');
  const c = castableFor(x.g, a.id); assert.equal(c[t][0].cost, '{7}'); assert.equal(c[k][0].cost, '{2}'); assert.deepEqual([x.ch(g).power, x.ch(u).power], [3, 2]);
});

test('Deep Gnome Terramancer: a land put there, not played, brings a Plains once a turn', () => {
  const x = start(['Deep Gnome Terramancer']), { a, b } = x; x.on(a, 'Deep Gnome Terramancer'); nextTurn(x); step(x, 'main1');
  act(x, b, { type: 'move', uid: x.toHand(x.g, b.id, 'Isle'), to: 'battlefield' }); assert.equal(q(x), undefined); // its land for the turn
  x.play(b, 'Dig'); x.say(q(x).options[0].value); x.say('no'); x.play(b, 'Dig'); x.say(q(x).options[0].value); x.say('yes'); x.say(q(x).options[0].value);
  const [p] = field(x, a, 'Plains'); assert.equal(x.o(p).tapped, true);
  act(x, b, { type: 'move', uid: x.toHand(x.g, b.id, 'Wood'), to: 'battlefield', free: true }); assert.equal(q(x), undefined);
});

test('Flare of Cultivation: free for a green creature; one land each way', () => {
  const x = start(['Flare of Cultivation'], { lands: 0 }), { a } = x, m = x.on(a, 'Elf Mite');
  x.play(a, 'Flare of Cultivation', { alt: 'sacrifice a nontoken green creature', sacrificeAlt: [m], sacrifice: m });
  const c = q(x), one = c.options.find((o) => /Isle/.test(o.label)).value, two = c.options.find((o) => /Wood/.test(o.label)).value; x.say(one, two);
  assert.equal(x.o(field(x, a, 'Isle')[0]).tapped, true); assert.ok(names(x, a, 'hand').includes('Wood')); assert.equal(field(x, a, 'Elf Mite').length, 0);
});

test('Gonti, Night Minister: each thief gets the card they hit for, and a Treasure for casting it', () => {
  const x = start(['Gonti, Night Minister'], { n: 3 }), { a, b, g } = x, c = g.players[2]; x.on(a, 'Gonti, Night Minister'); const m = x.on(a, 'Bear');
  top(x, b, 'Peek'); x.fight(a, [m], b, []); const [p] = exiled(x, 'Peek'); assert.ok(p.faceDown && p.revealedTo.includes(a.id));
  step(x, 'main2'); act(x, a, { type: 'cast', uid: p.uid }); assert.equal(toks(x, 'Treasure').length, 1); assert.equal(toks(x, 'Treasure')[0].controller, a.id);
  const k = x.on(b, 'Giant'); mainOf(x, b); top(x, c, 'Isle'); x.fight(b, [k], c, []); const [i] = exiled(x, 'Isle'); assert.equal(i.playableBy.pid, b.id); // another player's creature hits an opponent of yours
  top(x, a, 'Isle'); mainOf(x, c); const e = x.on(c, 'Giant'); mainOf(x, a); mainOf(x, c); top(x, a, 'Husk'); x.fight(c, [e], a, []); assert.equal(exiled(x, 'Husk').length, 0);
});

test('Brainstealer Dragon: a card of each opponent’s at your end step; their permanents cost them life', () => {
  const x = start(['Brainstealer Dragon'], { lands: 12 }), { a, b } = x; x.on(a, 'Brainstealer Dragon'); top(x, b, 'Golem');
  step(x, 'end'); const [o] = exiled(x, 'Golem'); assert.equal(o.playableBy.pid, a.id); nextTurn(x); mainOf(x, a); const was = life(x, b);
  act(x, a, { type: 'cast', uid: o.uid }); assert.equal(life(x, b), was - 2); assert.equal(field(x, a, 'Golem').length, 1);
  x.on(a, 'Giant'); assert.equal(life(x, b), was - 2);
});

test('Jetmir, Nexus of Revels: three, six and nine creatures', () => {
  const x = start(['Jetmir, Nexus of Revels'], { copies: 4 }), { a } = x, m = x.on(a, 'Bear'); x.on(a, 'Jetmir, Nexus of Revels');
  const look = () => [x.ch(m).power, ...['vigilance', 'trample', 'double strike'].map((k) => x.ch(m).keywords.has(k))];
  assert.deepEqual(look(), [2, false, false, false]); x.on(a, 'Golem'); assert.deepEqual(look(), [3, true, false, false]);
  for (const n of ['Golem', 'Giant', 'Elf Mite']) x.on(a, n); assert.deepEqual(look(), [4, true, true, false]);
  for (const n of ['Golem', 'Giant', 'Elf Mite']) x.on(a, n); assert.deepEqual(look(), [5, true, true, true]);
});

test('Wrathful Red Dragon: a Dragon’s wounds go elsewhere', () => {
  const x = start(['Wrathful Red Dragon'], { lands: 12 }), { a, b } = x, d = x.on(a, 'Wrathful Red Dragon'), k = x.on(a, 'Drake'), was = life(x, b);
  x.play(b, 'Zap', { targets: [k] }); assert.ok(!q(x).options.some((o) => o.value === d)); x.say(b.id); assert.equal(life(x, b), was - 3);
});

test('Nine-Lives Familiar: eight more lives when it was cast', () => {
  const x = start(['Nine-Lives Familiar']), { a } = x; x.play(a, 'Nine-Lives Familiar'); const [u] = field(x, a, 'Nine-Lives Familiar'); assert.equal(x.o(u).counters.revival, 8);
  kill(x, a, u); assert.equal(field(x, a, 'Nine-Lives Familiar').length, 0); step(x, 'end'); x.s(); const [v] = field(x, a, 'Nine-Lives Familiar'); assert.equal(x.o(v).counters.revival, 7);
  x.o(v).counters = { revival: 1 }; kill(x, a, v); nextTurn(x); step(x, 'end'); x.s(); const [w] = field(x, a, 'Nine-Lives Familiar'); assert.ok(!x.o(w).counters.revival); kill(x, a, w); nextTurn(x); nextTurn(x); assert.equal(field(x, a, 'Nine-Lives Familiar').length, 0);
  const put = x.on(a, 'Nine-Lives Familiar'); assert.ok(!x.o(put).counters.revival);
});

test('Sword of Wealth and Power: safe from spells, a Treasure and a copy', () => {
  const x = start(['Sword of Wealth and Power']), { a, b } = x, m = x.on(a, 'Bear'), e = x.on(a, 'Sword of Wealth and Power'); use(x, a, e, /Equip/, { targets: [m] }); assert.equal(x.ch(m).power, 4);
  stops(x, () => x.play(b, 'Zap', { targets: [m] }), /target/i); stops(x, () => x.play(a, 'Bulk', { targets: [m] }), /./);
  const was = life(x, b); x.fight(a, [m], b, []); assert.equal(toks(x, 'Treasure').length, 1); step(x, 'main2');
  x.play(a, 'Ping', { targets: [b.id] }); for (let i = 0; i < 3 && q(x); i++) x.say(q(x).options[0].value); assert.equal(life(x, b), was - 8); x.play(a, 'Ping', { targets: [b.id] }); assert.equal(life(x, b), was - 10);
});

test('Song of Totentanz: X Rats that can’t block, and haste for all', () => {
  const x = start(['Song of Totentanz']), { a, b } = x, m = x.on(a, 'Bear'); x.play(a, 'Song of Totentanz', { x: 3 }); const r = toks(x, 'Rat'); assert.equal(r.length, 3);
  assert.ok(x.ch(m).keywords.has('haste') && x.ch(r[0].uid).keywords.has('haste')); const g = x.on(b, 'Giant'); nextTurn(x); x.attack(b, [g], a);
  assert.ok(!legalBlocks(x.g, a.id)[r[0].uid]?.length); assert.ok(legalBlocks(x.g, a.id)[m]?.length);
});

test('Rev, Tithe Extractor: a Treasure and a card of theirs to cast', () => {
  const x = start(['Rev, Tithe Extractor']), { a, b } = x; x.on(a, 'Rev, Tithe Extractor'); const m = x.on(a, 'Bear'), k = x.on(a, 'Golem'); top(x, b, 'Bear'); x.attack(a, [m, k], b); if (q(x)) x.say(m); assert.ok(x.ch(m).keywords.has('deathtouch')); x.hit();
  assert.equal(toks(x, 'Treasure').length, 1); const [o] = x.g.zones.exile.map((u) => x.o(u)); assert.ok(o.faceDown && o.playableBy.castOnly); step(x, 'main2'); act(x, a, { type: 'cast', uid: o.uid }); assert.equal(field(x, a, 'Bear').length, 2);
});

test('Ioreth of the Healing House: one permanent, or two legendary creatures', () => {
  const x = start(['Ioreth of the Healing House']), { a } = x, u = x.on(a, 'Ioreth of the Healing House'), h = x.on(a, 'Hero'), k = x.on(a, 'Heroine'), m = x.on(a, 'Bear'); for (const v of [h, k, m]) x.o(v).tapped = true; x.o(u).summoningSick = false;
  stops(x, () => use(x, a, u, /two other target/, { targets: [h, m] }), /target/i); use(x, a, u, /two other target/, { targets: [h, k] }); assert.deepEqual([h, k, m].map((v) => x.o(v).tapped), [false, false, true]);
  x.o(u).tapped = false; use(x, a, u, /another target/, { targets: [m] }); assert.equal(x.o(m).tapped, false);
});

test('Rest in Peace: nothing reaches a graveyard, and nothing dies', () => {
  const x = start(['Rest in Peace', 'Nine-Lives Familiar']), { a, b } = x; x.dead(b, 'Giant'); x.on(a, 'Rest in Peace'); assert.equal(x.mine(b, 'graveyard').length, 0);
  x.play(a, 'Peek'); assert.equal(x.mine(a, 'graveyard').length, 0); assert.equal(exiled(x, 'Peek').length, 1);
  x.play(a, 'Nine-Lives Familiar'); kill(x, a, field(x, a, 'Nine-Lives Familiar')[0]); assert.equal(exiled(x, 'Nine-Lives Familiar').length, 1); step(x, 'end'); x.s(); assert.equal(field(x, a, 'Nine-Lives Familiar').length, 0);
});

test('Constant Mists: no combat damage, and back to hand for a land', () => {
  const x = start(['Constant Mists']), { a, b } = x, m = x.on(b, 'Giant'); nextTurn(x); x.attack(b, [m], a); const [l] = field(x, a, 'Rainbow'), n = field(x, a, 'Rainbow').length;
  x.play(a, 'Constant Mists', { sacrifice: l }); assert.ok(names(x, a, 'hand').includes('Constant Mists')); assert.equal(field(x, a, 'Rainbow').length, n - 1); const was = life(x, a); x.hit(); assert.equal(life(x, a), was);
  const u = x.mine(a, 'hand').find((v) => x.g.cardName(x.o(v)) === 'Constant Mists'); act(x, a, { type: 'cast', uid: u }); assert.ok(names(x, a, 'graveyard').includes('Constant Mists'));
});

test('Invert Polarity: yours if you win the flip, countered if you lose', () => {
  const seen = new Set();
  for (let i = 0; i < 24 && seen.size < 2; i++) {
    const x = start(['Invert Polarity'], { lands: 8 }), { a, b, g } = x, was = life(x, a), wb = life(x, b);
    const s = x.toHand(g, b.id, 'Ping'); g.act(b.id, { type: 'cast', uid: s, targets: [a.id] }); x.play(a, 'Invert Polarity', { targets: [g.zones.stack.at(-1)] });
    if (q(x)) { x.say(b.id); assert.deepEqual([life(x, a), life(x, b)], [was, wb - 2]); seen.add('won'); } else { assert.equal(life(x, a), was); assert.ok(names(x, b, 'graveyard').includes('Ping')); seen.add('lost'); }
  }
  assert.equal(seen.size, 2);
});

test('Grafted Exoskeleton: what it comes off is sacrificed', () => {
  const x = start(['Grafted Exoskeleton']), { a, b } = x, m = x.on(a, 'Bear'), k = x.on(a, 'Golem'), e = x.on(a, 'Grafted Exoskeleton');
  use(x, a, e, /Equip/, { targets: [m] }); assert.ok(x.ch(m).keywords.has('infect')); use(x, a, e, /Equip/, { targets: [k] }); assert.equal(field(x, a, 'Bear').length, 0); assert.equal(x.o(k).zone, 'battlefield');
  x.play(b, 'Shake', { targets: [e] }); assert.equal(field(x, a, 'Golem').length, 0);
});

test('Pact of the Serpent: cards and life for a creature type', () => {
  const x = start(['Pact of the Serpent']), { a, b } = x; for (const n of ['Husk', 'Titan', 'Bear']) x.on(b, n); const h = hand(x, b), was = life(x, b);
  x.play(a, 'Pact of the Serpent', { targets: [b.id] }); x.say('Eldrazi'); assert.deepEqual([hand(x, b), life(x, b)], [h + 2, was - 2]);
});

test('Conduit of Ruin: a big colorless creature on top; the first creature spell is cheaper', () => {
  const x = start(['Conduit of Ruin'], { lands: 14 }), { a } = x; x.play(a, 'Conduit of Ruin'); if (q(x).options.some((o) => o.value === 'yes')) x.say('yes');
  assert.ok(q(x).options.every((o) => /Titan/.test(o.label))); x.say(q(x).options[0].value); assert.equal(x.g.cardName(x.o(x.mine(a, 'library')[0])), 'Titan');
  const t = x.toHand(x.g, a.id, 'Giant'); assert.equal(castableFor(x.g, a.id)[t][0].cost, '{4}{R}'); mainOf(x, a); assert.equal(castableFor(x.g, a.id)[t][0].cost, '{2}{R}'); x.play(a, 'Elf Mite'); assert.equal(castableFor(x.g, a.id)[t][0].cost, '{4}{R}');
});

test('Survival of the Fittest: a creature card for a creature card', () => {
  const x = start(['Survival of the Fittest']), { a } = x, u = x.on(a, 'Survival of the Fittest'), p = x.toHand(x.g, a.id, 'Peek'), m = x.toHand(x.g, a.id, 'Bear');
  stops(x, () => use(x, a, u, /Discard a creature/, { discard: p }), /creature/i); use(x, a, u, /Discard a creature/, { discard: m }); x.say(q(x).options.find((o) => /Giant/.test(o.label)).value); assert.ok(names(x, a, 'hand').includes('Giant')); assert.ok(names(x, a, 'graveyard').includes('Bear'));
});

test('Squee, the Immortal: cast from the graveyard and from exile, by its owner', () => {
  const x = start(['Squee, the Immortal'], { lands: 12 }), { a, b } = x; x.play(a, 'Squee, the Immortal'); const [u] = field(x, a, 'Squee, the Immortal'); kill(x, a, u);
  const d = x.mine(a, 'graveyard').at(-1); act(x, a, { type: 'cast', uid: d, alt: 'graveyard' }); const [v] = field(x, a, 'Squee, the Immortal'); assert.ok(v);
  act(x, a, { type: 'move', uid: v, to: 'exile' }); const [e] = exiled(x, 'Squee, the Immortal'); assert.ok(castableFor(x.g, a.id)[e.uid]?.[0].ok); assert.ok(!castableFor(x.g, b.id)[e.uid]); act(x, a, { type: 'cast', uid: e.uid }); assert.equal(field(x, a, 'Squee, the Immortal').length, 1);
});

test('Season of Growth: scry for creatures, a card for aiming at your own', () => {
  const x = start(['Season of Growth']), { a, b } = x; x.on(a, 'Season of Growth'); const e = x.on(b, 'Giant'); const m = x.on(a, 'Bear'); assert.ok(x.g.playerById(a.id).peek || q(x)); x.g.act(a.id, { type: 'peekDone', top: x.g.playerById(a.id).peek.uids }); x.s();
  const h = hand(x, a); x.play(a, 'Boost', { targets: [m] }); assert.equal(hand(x, a), h + 1); x.play(a, 'Zap', { targets: [e] }); assert.equal(hand(x, a), h + 1);
});

test('Fighter Class: an Equipment, cheap equipping, and a block it has to make', () => {
  const x = start(['Fighter Class', 'Umbral Mantle'], { lands: 16 }), { a, b } = x; const u = x.on(a, 'Fighter Class'); x.say(q(x).options.find((o) => /Blade/.test(o.label)).value); assert.ok(names(x, a, 'hand').includes('Blade'));
  const e = x.on(a, 'Blade'), m = x.on(a, 'Bear'), i = idx(x, e, /Equip/); assert.equal(abilitiesFor(x.g, a.id)[e][i].ok, true); use(x, a, u, /Level 2/); const free = Object.keys(pool(x, a)).length, tapped = () => field(x, a, 'Rainbow').filter((v) => x.o(v).tapped).length, t = tapped(); use(x, a, e, /Equip/, { targets: [m] }); assert.equal(tapped(), t); assert.equal(free, 0);
  use(x, a, u, /Level 3/); const g1 = x.on(b, 'Giant'); x.on(b, 'Golem'); mainOf(x, a); x.attack(a, [m], b); x.say(g1);
  for (let k = 0; k < 6 && x.g.turn.step !== 'blockers'; k++) nextTurnStep(x);
  stops(x, () => x.g.act(b.id, { type: 'declareBlockers' }), /must block/); assert.deepEqual(combatRules(x.g, b.id).forcedOn, { [g1]: [m] });
  x.g.act(b.id, { type: 'block', uid: g1, attacker: m }); x.g.act(b.id, { type: 'declareBlockers' });
});

test('Chthonian Nightmare: energy for the mana value, and it comes back to hand', () => {
  const x = start(['Chthonian Nightmare'], { lands: 12 }), { a } = x; const u = x.on(a, 'Chthonian Nightmare'); assert.equal(x.g.playerById(a.id).counters.energy, 3); const g = x.dead(a, 'Giant'), k = x.dead(a, 'Golem'), m = x.on(a, 'Bear');
  stops(x, () => use(x, a, u, /Pay X/, { targets: [g], sacrifice: m }), /target/i); use(x, a, u, /Pay X/, { targets: [k], sacrifice: m });
  assert.equal(x.g.playerById(a.id).counters.energy, 1); assert.equal(field(x, a, 'Golem').length, 1); assert.ok(names(x, a, 'hand').includes('Chthonian Nightmare')); assert.ok(names(x, a, 'graveyard').includes('Bear'));
});

test('Delay: countered into exile, and back after three upkeeps of its owner', () => {
  const x = start(['Delay']), { a, b, g } = x, s = x.toHand(g, b.id, 'Giant'); mainOf(x, b); g.act(b.id, { type: 'cast', uid: s }); x.play(a, 'Delay', { targets: [g.zones.stack.at(-1)] });
  const [o] = exiled(x, 'Giant'); assert.ok(o.suspended); assert.equal(o.counters.time, 3); mainOf(x, b); assert.equal(x.o(o.uid).counters.time, 2); mainOf(x, b); for (let i = 0; i < 90 && !(g.turn.active === b.id && g.turn.step === 'upkeep'); i++) nextTurnStep(x);
  act(x, b, { type: 'cast', uid: o.uid }); const [m] = field(x, b, 'Giant'); assert.ok(x.ch(m).keywords.has('haste'));
});

test('Orthion, Hero of Lavabrink: one copy or five, gone at the end step', () => {
  const x = start(['Orthion, Hero of Lavabrink'], { lands: 14 }), { a } = x, u = x.on(a, 'Orthion, Hero of Lavabrink'), m = x.on(a, 'Golem'); x.o(u).summoningSick = false; stops(x, () => use(x, a, u, /a copy/, { targets: [u] }), /target/i);
  use(x, a, u, /a copy/, { targets: [m] }); assert.equal(toks(x, 'Golem').length, 1); assert.ok(x.ch(toks(x, 'Golem')[0].uid).keywords.has('haste')); x.o(u).tapped = false; use(x, a, u, /five tokens/, { targets: [m] }); assert.equal(toks(x, 'Golem').length, 6); step(x, 'end'); x.s(); assert.equal(toks(x, 'Golem').length, 0);
});

test('Starfall Invocation: all destroyed; with the gift one of yours returns', () => {
  const x = start(['Starfall Invocation'], { lands: 14 }), { a, b } = x; x.on(a, 'Giant'); x.on(b, 'Golem'); x.play(a, 'Starfall Invocation'); assert.equal(field(x, a, 'Giant').length + field(x, b, 'Golem').length, 0); assert.equal(q(x), undefined);
  x.on(a, 'Bear'); x.on(a, 'Hero'); x.on(b, 'Golem'); const h = hand(x, b); x.play(a, 'Starfall Invocation', { kicked: 1, gift: b.id }); assert.equal(hand(x, b), h + 1); assert.deepEqual(q(x).options.map((o) => o.label).sort(), ['Bear', 'Hero']); x.say('Hero'); assert.equal(field(x, a, 'Hero').length, 1); assert.equal(field(x, b, 'Golem').length, 0);
});

test('End the Festivities: one damage to every opponent and what they have', () => {
  const x = start(['End the Festivities']), { a, b } = x, w = x.on(b, 'Walker'), m = x.on(b, 'Elf Mite'), o = x.on(a, 'Elf Mite'), was = life(x, b); x.play(a, 'End the Festivities'); assert.equal(life(x, b), was - 1); assert.equal(x.o(w).counters.loyalty, 2); assert.ok(x.o(o)); assert.equal(x.o(m)?.zone === 'battlefield', false);
});

test('Manabarbs: one damage for each land tapped for mana, by hand or to pay', () => {
  const x = start(['Manabarbs']), { a, b } = x; x.on(a, 'Manabarbs'); const wa = life(x, a), wb = life(x, b); x.play(b, 'Big Zap', { targets: [x.on(a, 'Bear')] }); assert.deepEqual([life(x, a), life(x, b)], [wa, wb - 5]); act(x, a, { type: 'tap', uid: field(x, a, 'Rainbow')[0], tap: true, mana: 'U' }); assert.equal(life(x, a), wa - 1);
});

test('Overlord of the Balemurk: mills four and takes back a creature or planeswalker', () => {
  const x = start(['Overlord of the Balemurk']), { a } = x; x.dead(a, 'Walker'); for (const n of ['Sage', 'Giant', 'Peek', 'Isle']) top(x, a, n); const u = x.toHand(x.g, a.id, 'Overlord of the Balemurk'); x.play(a, 'Overlord of the Balemurk', { uid: u, alt: 'impending' });
  assert.deepEqual(q(x).options.map((o) => o.label).sort(), ['Giant', 'Walker']); x.say('Giant'); assert.ok(names(x, a, 'hand').includes('Giant')); const [o] = field(x, a, 'Overlord of the Balemurk'); assert.equal(x.o(o).counters.time, 5); assert.ok(!x.ch(o).creature);
});
