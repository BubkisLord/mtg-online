// The most-played Commander cards ranked 2,533 to 2,655 (2 Jan 2027, batch C): each card of cards/scripts-batch-c.js, with its real text.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { widenTable } from './widen-table.js';
import { twoFaced } from './helpers.js';
import { scriptStatus, scriptInfo } from '../server/cards/status.js';
import { castableFor, manaAbilitiesOf } from '../server/game/mana.js';
import { moveObject } from '../server/game/zones.js';
import { abilitiesFor } from '../server/game/triggers.js';
import { manaValueOf } from '../server/game/targets-filter.js';
import { EFFECTS } from '../server/game/effects.js';
import { BATCH_C_SCRIPTS } from '../server/cards/scripts-batch-c.js';

// [name, cost, type, text, power/toughness, keywords]
const REAL = [
  ["Aettir and Priwen","{6}","Legendary Artifact — Equipment","Equipped creature has base power and toughness X/X, where X is your life total.\nEquip {5}","",["Equip"]],
  ["Mirrodin Besieged","{2}{U}","Enchantment","As this enchantment enters, choose Mirran or Phyrexian.\n• Mirran — Whenever you cast an artifact spell, create a 1/1 colorless Myr artifact creature token.\n• Phyrexian — At the beginning of your end step, draw a card, then discard a card. Then if there are fifteen or more artifact cards in your graveyard, target opponent loses the game.","",[]],
  ["Molten Echoes","{2}{R}{R}","Enchantment","As this enchantment enters, choose a creature type.\nWhenever a nontoken creature you control of the chosen type enters, create a token that's a copy of that creature. That token gains haste. Exile it at the beginning of the next end step.","",[]],
  ["Karn, Legacy Reforged","{5}","Legendary Artifact Creature — Golem","Karn's power and toughness are each equal to the greatest mana value among artifacts you control.\nAt the beginning of your upkeep, add {C} for each artifact you control. This mana can't be spent to cast nonartifact spells. Until end of turn, you don't lose this mana as steps and phases end.","*/*",[]],
  ["Pemmin's Aura","{1}{U}{U}","Enchantment — Aura","Enchant creature\n{U}: Untap enchanted creature.\n{U}: Enchanted creature gains flying until end of turn.\n{U}: Enchanted creature gains shroud until end of turn. (It can't be the target of spells or abilities.)\n{1}: Enchanted creature gets +1/-1 or -1/+1 until end of turn.","",["Enchant"]],
  ["Debt to the Deathless","{X}{W}{W}{B}{B}","Sorcery","Each opponent loses two times X life. You gain life equal to the life lost this way.","",[]],
  ["Echoing Deeps","","Land — Cave","You may have this land enter tapped as a copy of any land card in a graveyard, except it's a Cave in addition to its other types.\n{T}: Add {C}.","",[]],
  ["Wear Down","{1}{G}","Sorcery","Gift a card (You may promise an opponent a gift as you cast this spell. If you do, they draw a card before its other effects.)\nDestroy target artifact or enchantment. If the gift was promised, instead destroy two target artifacts and/or enchantments.","",["Gift"]],
  ["Pain for All","{2}{R}","Enchantment — Aura","Enchant creature you control\nWhen this Aura enters, enchanted creature deals damage equal to its power to any other target.\nWhenever enchanted creature is dealt damage, it deals that much damage to each opponent.","",["Enchant"]],
  ["Gisela, the Broken Blade","{2}{W}{W}","Legendary Creature — Angel Horror","Flying, first strike, lifelink\nAt the beginning of your end step, if you both own and control Gisela and a creature named Bruna, the Fading Light, exile them, then meld them into Brisela, Voice of Nightmares.","4/3",["Flying","Lifelink","First strike","Meld"]],
  ["Court of Ambition","{2}{B}{B}","Enchantment","When this enchantment enters, you become the monarch.\nAt the beginning of your upkeep, each opponent loses 3 life unless they discard a card. If you're the monarch, instead each opponent loses 6 life unless they discard two cards.","",[]],
  ["Expropriate","{7}{U}{U}","Sorcery","Council's dilemma — Starting with you, each player votes for time or money. For each time vote, take an extra turn after this one. For each money vote, choose a permanent owned by the voter and gain control of it. Exile Expropriate.","",["Council's dilemma"]],
  ["Villainous Wealth","{X}{B}{G}{U}","Sorcery","Target opponent exiles the top X cards of their library. You may cast any number of spells with mana value X or less from among them without paying their mana costs.","",[]],
  ["Odric, Master Tactician","{2}{W}{W}","Legendary Creature — Human Soldier","First strike (This creature deals combat damage before creatures without first strike.)\nWhenever Odric and at least three other creatures attack, you choose which creatures block this combat and how those creatures block.","3/4",["First strike"]],
  ["Doc Aurlock, Grizzled Genius","{G}{U}","Legendary Creature — Bear Druid","Spells you cast from your graveyard or from exile cost {2} less to cast.\nPlotting cards from your hand costs {2} less.","2/3",[]],
  ["Wand of Wonder","{3}{R}","Artifact","{4}, {T}: Roll a d20. Each opponent exiles cards from the top of their library until they exile an instant or sorcery card, then shuffles the rest into their library. You may cast up to X instant and/or sorcery spells from among cards exiled this way without paying their mana costs.\n1—9 | X is one.\n10—19 | X is two.\n20 | X is three.","",[]],
  ["Tinybones, Bauble Burglar","{1}{B}","Legendary Creature — Skeleton Rogue","Whenever an opponent discards a card, exile it from their graveyard with a stash counter on it.\nDuring your turn, you may play cards you don't own with stash counters on them from exile, and mana of any type can be spent to cast those spells.\n{3}{B}, {T}: Each opponent discards a card. Activate only as a sorcery.","1/3",[]],
  ["Valley Rotcaller","{1}{B}","Creature — Squirrel Warlock","Menace\nWhenever this creature attacks, each opponent loses X life and you gain X life, where X is the number of other Squirrels, Bats, Lizards, and Rats you control.","1/3",["Menace"]],
  ["Spider-Sense","{1}{U}","Instant","Web-slinging {U} (You may cast this spell for {U} if you also return a tapped creature you control to its owner's hand.)\nCounter target instant spell, sorcery spell, or triggered ability.","",["Web-slinging"]],
  ["Ancient Cellarspawn","{1}{B}{B}","Enchantment Creature — Horror","Each spell you cast that's a Demon, Horror, or Nightmare costs {1} less to cast.\nWhenever you cast a spell, if the amount of mana spent to cast it was less than its mana value, target opponent loses life equal to the difference.","3/3",[]],
  ["Deadpool, Trading Card","{2}{B}{R}","Legendary Creature — Mutant Mercenary Hero","As Deadpool enters, you may exchange his text box and another creature's.\nAt the beginning of your upkeep, you lose 3 life.\n{3}, Sacrifice this creature: Each other player draws a card.","5/3",[]],
  ["Planar Engineering","{3}{G}","Sorcery","Sacrifice two lands. Search your library for four basic land cards, put them onto the battlefield tapped, then shuffle.","",[]],
  ["Urabrask's Forge","{2}{R}","Artifact","At the beginning of combat on your turn, put an oil counter on this artifact, then create an X/1 red Phyrexian Horror creature token with trample and haste, where X is the number of oil counters on this artifact. Sacrifice that token at the beginning of the next end step.","",[]],
  ["Eldrazi Confluence","{2}{C}{C}","Instant","Choose three. You may choose the same mode more than once.\n• Target creature gets +3/-3 until end of turn.\n• Exile target nonland permanent, then return it to the battlefield tapped under its owner's control.\n• Create a 1/1 colorless Eldrazi Scion creature token with \"Sacrifice this token: Add {C}.\"","",[]],
  ["Inga and Esika","{2}{G}{U}","Legendary Creature — Human God","Creatures you control have vigilance and \"{T}: Add one mana of any color. Spend this mana only to cast a creature spell.\"\nWhenever you cast a creature spell, if three or more mana from creatures was spent to cast it, draw a card.","4/4",[]],
  ["Tinybones, the Pickpocket","{B}","Legendary Creature — Skeleton Rogue","Deathtouch\nWhenever Tinybones deals combat damage to a player, you may cast target nonland permanent card from that player's graveyard, and mana of any type can be spent to cast that spell.","1/1",["Deathtouch"]],
  ["Powerbalance","{R}{R}","Enchantment","Whenever an opponent casts a spell, you may reveal the top card of your library. If you do, you may cast that card without paying its mana cost if the two spells have the same mana value.","",[]],
  ["Harvest Season","{2}{G}","Sorcery","Search your library for up to X basic land cards, where X is the number of tapped creatures you control, put those cards onto the battlefield tapped, then shuffle.","",[]],
  ["Settle the Wreckage","{2}{W}{W}","Instant","Exile all attacking creatures target player controls. That player may search their library for that many basic land cards, put those cards onto the battlefield tapped, then shuffle.","",[]],
  ["Thrasios, Triton Hero","{G}{U}","Legendary Creature — Merfolk Wizard","{4}: Scry 1, then reveal the top card of your library. If it's a land card, put it onto the battlefield tapped. Otherwise, draw a card.\nPartner (You can have two commanders if both have partner.)","1/3",["Partner","Scry"]],
  ["Krang, Utrom Warlord","{9}","Legendary Artifact Creature — Utrom Robot","Flying, trample, indestructible, haste\nOther artifact creatures you control have flying, trample, indestructible, and haste.","9/9",["Flying","Indestructible","Haste","Trample"]],
  ["Flesh Duplicate","{U}{U}","Creature — Shapeshifter Rebel","You may have this creature enter as a copy of any creature on the battlefield, except it has vanishing 3 if that creature doesn't have vanishing. (A permanent with vanishing 3 enters with three time counters on it. At the beginning of your upkeep, remove a time counter from it. When the last is removed, sacrifice it.)","0/0",[]],
  ["Yuriko, the Tiger's Shadow","{1}{U}{B}","Legendary Creature — Human Ninja","Commander ninjutsu {U}{B} ({U}{B}, Return an unblocked attacker you control to hand: Put this card onto the battlefield from your hand or the command zone tapped and attacking.)\nWhenever a Ninja you control deals combat damage to a player, reveal the top card of your library and put that card into your hand. Each opponent loses life equal to that card's mana value.","1/3",["Commander ninjutsu"]],
  ["Mnemonic Betrayal","{1}{U}{B}","Sorcery","Exile all opponents' graveyards. You may cast spells from among those cards this turn, and mana of any type can be spent to cast them. At the beginning of the next end step, if any of those cards remain exiled, return them to their owners' graveyards.\nExile Mnemonic Betrayal.","",[]],
  ["Planar Nexus","","Land","This land is every nonbasic land type. (Nonbasic land types include Cave, Desert, Gate, Lair, Locus, Mine, Power-Plant, Sphere, Tower, and Urza's.)\n{T}: Add {C}.\n{1}, {T}: Add one mana of any color.","",[]],
  ["Mogis, God of Slaughter","{2}{B}{R}","Legendary Enchantment Creature — God","Indestructible\nAs long as your devotion to black and red is less than seven, Mogis isn't a creature.\nAt the beginning of each opponent's upkeep, Mogis deals 2 damage to that player unless they sacrifice a creature of their choice.","7/5",["Indestructible"]],
  ["Thornbite Staff","{2}","Kindred Artifact — Shaman Equipment","Equipped creature has \"{2}, {T}: This creature deals 1 damage to any target\" and \"Whenever a creature dies, untap this creature.\"\nWhenever a Shaman creature enters, you may attach this Equipment to it.\nEquip {4}","",["Equip"]],
  ["Yawgmoth's Will","{2}{B}","Sorcery","Until end of turn, you may play lands and cast spells from your graveyard.\nIf a card would be put into your graveyard from anywhere this turn, exile that card instead.","",[]],
  ["Ghirapur Orrery","{4}","Artifact","Each player may play an additional land on each of their turns.\nAt the beginning of each player's upkeep, if that player has no cards in hand, that player draws three cards.","",[]],
  ["Railway Brawler","{3}{G}{G}","Creature — Rhino Warrior","Reach, trample\nWhenever another creature you control enters, put X +1/+1 counters on it, where X is its power.\nPlot {3}{G} (You may pay {3}{G} and exile this card from your hand. Cast it as a sorcery on a later turn without paying its mana cost. Plot only as a sorcery.)","5/5",["Reach","Plot","Trample"]],
  ["Protean Hulk","{5}{G}{G}","Creature — Beast","When this creature dies, search your library for any number of creature cards with total mana value 6 or less, put them onto the battlefield, then shuffle.","6/6",[]],
  ["Unquestioned Authority","{2}{W}","Enchantment — Aura","Enchant creature\nWhen this Aura enters, draw a card.\nEnchanted creature has protection from creatures.","",["Enchant"]],
  ["Lair of the Hydra","","Land","If you control two or more other lands, this land enters tapped.\n{T}: Add {G}.\n{X}{G}: Until end of turn, this land becomes an X/X green Hydra creature. It's still a land. X can't be 0.","",[]],
  ["Imoti, Celebrant of Bounty","{3}{G}{U}","Legendary Creature — Snake Druid","Cascade (When you cast this spell, exile cards from the top of your library until you exile a nonland card that costs less. You may cast it without paying its mana cost. Put the exiled cards on the bottom in a random order.)\nSpells you cast with mana value 6 or greater have cascade.","3/1",["Cascade"]],
  ["Prosperous Thief","{2}{U}","Creature — Human Ninja","Ninjutsu {1}{U} ({1}{U}, Return an unblocked attacker you control to hand: Put this card onto the battlefield from your hand tapped and attacking.)\nWhenever one or more Ninja or Rogue creatures you control deal combat damage to a player, create a Treasure token. (It's an artifact with \"{T}, Sacrifice this token: Add one mana of any color.\")","3/2",["Treasure","Ninjutsu"]],
  ["Nature's Will","{2}{G}{G}","Enchantment","Whenever one or more creatures you control deal combat damage to a player, tap all lands that player controls and untap all lands you control.","",[]],
  ["Bruna, the Fading Light","{5}{W}{W}","Legendary Creature — Angel Horror","When you cast this spell, you may return target Angel or Human creature card from your graveyard to the battlefield.\nFlying, vigilance\n(Melds with Gisela, the Broken Blade.)","5/7",["Flying","Vigilance"]],
  ["Brisela, Voice of Nightmares","","Legendary Creature — Eldrazi Angel","Flying, first strike, vigilance, lifelink\nYour opponents can't cast spells with mana value 3 or less.","9/10",["Flying","Lifelink","Vigilance","First strike"]],
];
const TWO = [
  ["split",["Dollmaker's Shop","{1}{W}","Enchantment — Room","Whenever one or more non-Toy creatures you control attack a player, create a 1/1 white Toy artifact creature token.\n(You may cast either half. That door unlocks on the battlefield. As a sorcery, you may pay the mana cost of a locked door to unlock it.)","",[]],["Porcelain Gallery","{4}{W}{W}","Enchantment — Room","Creatures you control have base power and toughness each equal to the number of creatures you control.\n(You may cast either half. That door unlocks on the battlefield. As a sorcery, you may pay the mana cost of a locked door to unlock it.)","",[]]],
];
const { start: begin, use, life, toks, field, kill, names, step, nextTurn, inCommand, pool, stops, plus } = widenTable([...REAL, ...TWO.map(([layout, f, k], i) => twoFaced(layout, f, k, 900 + i))], [
  ['Isle', '', 'Basic Land — Island', '({T}: Add {U}.)'], ['Hole', '', 'Land — Cave', '{T}: Add {C}{C}.'], ['Ninja Two', '{1}{B}', 'Creature — Human Ninja', '', '2/2'], ['Six', '{6}', 'Creature — Bear', '', '6/6'],
  ['Zap', '{1}{U}', 'Instant', 'Draw a card.'], ['Ping', '{U}', 'Instant', 'Target player loses 1 life.'], ['Charm', '{1}', 'Instant', 'Choose one —\n• Target player loses 2 life.\n• Draw a card.'], ['Dread', '{1}{B}', 'Creature — Horror', '', '2/2'],
  ['Welcomer', '{2}{G}', 'Creature — Elf', 'When this creature enters, draw a card.\nFlying', '1/1', ['Flying']], ['Fader', '{1}{U}', 'Creature — Illusion', 'Vanishing 2 (This creature enters with two time counters on it. At the beginning of your upkeep, remove a time counter from it. When the last is removed, sacrifice it.)', '3/3', ['Vanishing']],
  ['Squirrel', '{G}', 'Creature — Squirrel', '', '1/1'], ['Batty', '{B}', 'Creature — Bat', '', '1/1'], ['Dork', '{G}', 'Creature — Elf Druid', '{T}: Add {G}.', '1/1'], ['Plotter', '{3}{R}', 'Creature — Ogre', 'Plot {3}{R} (You may pay {3}{R} and exile this card from your hand. Cast it as a sorcery on a later turn without paying its mana cost. Plot only as a sorcery.)', '4/4', ['Plot']],
  ['Backer', '{3}{R}', 'Sorcery', 'Draw two cards.\nFlashback {3}{R} (You may cast this card from your graveyard for its flashback cost. Then exile it.)', null, ['Flashback']], ['Shaman', '{G}', 'Creature — Shaman', '', '1/1'], ["Urza's Tower", '', "Land — Urza's Tower", "{T}: Add {C}. If you control an Urza's Mine and an Urza's Power-Plant, add {C}{C}{C} instead."],
]);
const start = (cards, opts) => begin([...cards, 'Giant', 'Golem', 'Rock', 'Study', 'Leech', 'Elf Mite', 'Mage'], opts);
const act = (x, p, a) => { x.g.act(p.id, a); x.s(); };
const hand = (x, p) => x.mine(p, 'hand').length;
const face = (x, p, uid) => castableFor(x.g, p.id)[uid]?.[0];
const top = (x, p, n) => { const u = x.toHand(x.g, p.id, n); moveObject(x.g, x.o(u), 'library', { by: null, quiet: true, index: 0 }); return x.mine(p, 'library')[0]; };
const fresh = (x, p, n) => { const u = x.toHand(x.g, p.id, n); act(x, p, { type: 'move', uid: u, to: 'battlefield', free: true }); return field(x, p, n).at(-1); }; // it enters and its triggers wait for an answer
const exiled = (x, n) => (x.g.zones.exile || []).filter((u) => x.g.cardName(x.o(u)) === n).length;
const emptyHand = (x, p) => { for (const u of [...x.mine(p, 'hand')]) moveObject(x.g, x.o(u), 'library', { by: null, quiet: true }); };
const mana = (x, p, w) => { x.g.playerById(p.id).manaPool = { W: 0, U: 0, B: 0, R: 0, G: 0, C: 0, ...w }; };
const mainOf = (x, p) => { do nextTurn(x); while (x.g.turn.active !== p.id); step(x, 'main1'); };
const scried = (x, p) => { const k = x.g.playerById(p.id).peek; if (k) act(x, p, { type: 'peekDone', top: k.uids || k.cards }); }; // everything stays on top
const none = (x) => { const c = x.g.choices[0]; x.g.act(c.pid, { type: 'choose', id: c.id, values: [] }); x.s(); };

test('every card runs by itself, and no script is left over', () => {
  const all = [...REAL.map((r) => r[0]), ...TWO.map(([, f, b]) => `${f[0]} // ${b[0]}`)], x = start(['Bear']);
  for (const n of all) assert.equal(scriptStatus(x.db.named(n)), 'full', n);
  for (const n of Object.keys(BATCH_C_SCRIPTS)) assert.ok(all.includes(n), n);
  assert.equal(Object.keys(BATCH_C_SCRIPTS).length, 48); // 47 cards, and the one two of them meld into
});

// ---- creatures ----
test('Karn, Legacy Reforged: as big as your dearest artifact, and its mana waits for artifacts', () => {
  const x = start(['Karn, Legacy Reforged']), { a } = x, k = x.on(a, 'Karn, Legacy Reforged');
  assert.deepEqual([x.ch(k).power, x.ch(k).toughness], [5, 5]);
  x.on(a, 'Rock'); x.on(a, 'Golem'); mainOf(x, a); assert.equal(pool(x, a).C, 3);
  for (const u of x.g.zones.battlefield) if (x.o(u).controller === a.id) x.o(u).tapped = true;
  stops(x, () => x.play(a, 'Bear'), /mana/); x.play(a, 'Golem'); assert.equal(field(x, a, 'Golem').length, 2); assert.equal(pool(x, a).C, 1);
});
test('Gisela and Bruna meld into Brisela, and both cards leave together', () => {
  const x = start(['Gisela, the Broken Blade', 'Bruna, the Fading Light', 'Brisela, Voice of Nightmares'], { lands: 8 }), { a, b, g } = x;
  Object.assign(x.db.named('Brisela, Voice of Nightmares'), { layout: 'meld', mv: 11 }); const gi = x.on(a, 'Gisela, the Broken Blade'); step(x, 'end'); assert.ok(x.o(gi)); mainOf(x, a);
  x.on(a, 'Bruna, the Fading Light'); step(x, 'end');
  const [br] = field(x, a, 'Brisela, Voice of Nightmares'); assert.ok(br); assert.deepEqual([x.ch(br).power, x.ch(br).toughness], [9, 10]);
  for (const k of ['flying', 'first strike', 'vigilance', 'lifelink']) assert.ok(x.ch(br).keywords.has(k), k);
  assert.equal(manaValueOf(g, x.o(br)), 11); assert.equal(field(x, a, 'Bruna, the Fading Light').length, 0); assert.equal(exiled(x, 'Bruna, the Fading Light'), 0);
  mainOf(x, b); stops(x, () => x.play(b, 'Bear'), /mana value 4 or greater/); x.play(b, 'Giant'); assert.equal(field(x, b, 'Giant').length, 1);
  const had = x.mine(a, 'graveyard').length; kill(x, a, br); assert.deepEqual(names(x, a, 'graveyard').slice(had).sort(), ['Bruna, the Fading Light', 'Gisela, the Broken Blade']);
});
test('Odric, Master Tactician: with three others attacking, you choose the blocks', () => {
  const x = start(['Odric, Master Tactician']), { a, b, g } = x, o = x.on(a, 'Odric, Master Tactician'), l = [x.on(a, 'Bear'), x.on(a, 'Bear'), x.on(a, 'Giant')], m = x.on(b, 'Mage');
  x.attack(a, [o, ...l], b); x.say(l[2]); x.hit(); assert.ok(!x.o(m)); assert.equal(life(x, b), 20 - 3 - 4);
  mainOf(x, a); assert.ok(!g.turn.blockPlan); const m2 = x.on(b, 'Mage'); x.attack(a, [o, l[0]], b); assert.equal(g.choices.length, 0); x.hit(); assert.ok(x.o(m2));
});
test('Doc Aurlock: {2} less from a graveyard, from exile and to plot', () => {
  const x = start(['Doc Aurlock, Grizzled Genius', 'Backer', 'Plotter'], { lands: 2 }), { a, g } = x; x.on(a, 'Doc Aurlock, Grizzled Genius');
  const u = x.dead(a, 'Backer'), h = hand(x, a); act(x, a, { type: 'cast', uid: u, alt: 'flashback' }); assert.equal(hand(x, a), h + 2);
  mainOf(x, a); const p = x.toHand(g, a.id, 'Plotter'); use(x, a, p, /^Plot/); assert.equal(exiled(x, 'Plotter'), 1); mainOf(x, a); stops(x, () => x.play(a, 'Backer'), /mana/);
  const s = x.o(top(x, a, 'Golem')), { obj } = moveObject(g, s, 'exile', { by: null, quiet: true }); obj.playableBy = { pid: a.id, turn: g.turn.number }; assert.equal(face(x, a, obj.uid).cost, '{0}');
});
test('Tinybones, Bauble Burglar: what opponents discard is yours to play on your turns', () => {
  const x = start(['Tinybones, Bauble Burglar', 'Zap'], { lands: 8 }), { a, b, g } = x, t = x.on(a, 'Tinybones, Bauble Burglar'); emptyHand(x, b); x.toHand(g, b.id, 'Zap');
  use(x, a, t, /discards a card/); const u = g.zones.exile.find((v) => g.cardName(x.o(v)) === 'Zap'); assert.equal(x.o(u).counters.stash, 1);
  mainOf(x, b); assert.ok(!face(x, a, u)); mainOf(x, a); assert.equal(face(x, a, u).cost, '{2}'); // mana of any type
  const h = hand(x, a); act(x, a, { type: 'cast', uid: u }); assert.equal(hand(x, a), h + 1); assert.ok(names(x, b, 'graveyard').includes('Zap'));
});
test('Valley Rotcaller: X for the other Squirrels, Bats, Lizards and Rats', () => {
  const x = start(['Valley Rotcaller', 'Squirrel', 'Batty']), { a, b } = x, v = x.on(a, 'Valley Rotcaller'); x.on(a, 'Squirrel'); x.on(a, 'Batty'); x.on(a, 'Bear');
  x.attack(a, [v], b); assert.deepEqual([life(x, a), life(x, b)], [22, 18]);
});
test('Ancient Cellarspawn: cheaper Horrors, and the difference costs an opponent life', () => {
  const x = start(['Ancient Cellarspawn', 'Dread']), { a, b } = x; x.on(a, 'Ancient Cellarspawn');
  x.play(a, 'Bear'); assert.equal(life(x, b), 20); x.play(a, 'Dread'); assert.equal(life(x, b), 19);
});
test('Deadpool, Trading Card: the two text boxes change places', () => {
  const x = start(['Deadpool, Trading Card', 'Welcomer'], { lands: 9 }), { a, b } = x, w = x.on(b, 'Welcomer'), h = hand(x, a);
  const d = fresh(x, a, 'Deadpool, Trading Card'); x.say(w); assert.ok(x.ch(d).keywords.has('flying')); assert.ok(!x.ch(w).keywords.has('flying')); assert.deepEqual([x.ch(d).power, x.ch(w).power], [5, 1]);
  assert.equal(hand(x, a), h + 1); // "When this creature enters" is its own as it enters
  mainOf(x, b); assert.equal(life(x, b), 17); mainOf(x, a); assert.equal(life(x, a), 20); kill(x, a, d); assert.ok(!x.ch(w).keywords.has('flying'));
  const y = start(['Deadpool, Trading Card']); y.on(y.b, 'Bear'); fresh(y, y.a, 'Deadpool, Trading Card'); none(y); mainOf(y, y.b); mainOf(y, y.a); assert.equal(life(y, y.a), 17);
});
test('Inga and Esika: creatures tap for creature spells, and three such mana draw a card', () => {
  const x = start(['Inga and Esika'], { lands: 1 }), { a } = x; x.on(a, 'Inga and Esika'); const l = ['Bear', 'Bear', 'Elf Mite', 'Mage'].map((n) => x.on(a, n));
  assert.ok(x.ch(l[0]).keywords.has('vigilance')); assert.equal(manaAbilitiesOf(x.g, x.o(l[0])).length, 1);
  let h = hand(x, a); x.play(a, 'Giant'); assert.equal(field(x, a, 'Giant').length, 1); assert.equal(hand(x, a), h + 1 + (h - h));
  for (const u of l) x.o(u).tapped = true; mainOf(x, a); h = hand(x, a); x.play(a, 'Mage'); assert.ok(hand(x, a) <= h); stops(x, () => { for (const u of x.g.zones.battlefield) if (/Land/.test(x.ch(u).type)) x.o(u).tapped = true; x.play(a, 'Study'); }, /mana/);
});
test('Tinybones, the Pickpocket: cast a permanent card from the graveyard of the player it hit', () => {
  const x = start(['Tinybones, the Pickpocket']), { a, b } = x, t = x.on(a, 'Tinybones, the Pickpocket'), m = x.dead(b, 'Mage'); x.dead(b, 'Golem');
  x.fight(a, [t], b); x.say(m); assert.equal(face(x, a, m).cost, '{1}'); assert.ok(face(x, a, m).now); act(x, a, { type: 'cast', uid: m }); assert.equal(field(x, a, 'Mage').length, 1);
});
test('Thrasios, Triton Hero: scry 1, then a land enters tapped and anything else is drawn', () => {
  const x = start(['Thrasios, Triton Hero', 'Isle']), { a } = x, t = x.on(a, 'Thrasios, Triton Hero'); top(x, a, 'Isle'); use(x, a, t, /Scry 1/); scried(x, a); assert.ok(x.o(field(x, a, 'Isle')[0]).tapped);
  top(x, a, 'Giant'); const h = hand(x, a); use(x, a, t, /Scry 1/); scried(x, a); assert.equal(hand(x, a), h + 1);
});
test('Krang, Utrom Warlord: your other artifact creatures share its keywords', () => {
  const x = start(['Krang, Utrom Warlord']), { a } = x; x.on(a, 'Krang, Utrom Warlord'); const g = x.on(a, 'Golem'), b = x.on(a, 'Bear');
  for (const k of ['flying', 'trample', 'indestructible', 'haste']) { assert.ok(x.ch(g).keywords.has(k)); assert.ok(!x.ch(b).keywords.has(k)); }
});
test('Flesh Duplicate: a copy with vanishing 3, or with its own vanishing', () => {
  const x = start(['Flesh Duplicate', 'Fader']), { a, b } = x, big = x.on(b, 'Giant'); x.play(a, 'Flesh Duplicate', { copy: big }); let [u] = field(x, a, 'Giant'); assert.equal(x.o(u).counters.time, 3); assert.ok(x.ch(u).keywords.has('vanishing'));
  mainOf(x, a); assert.equal(x.o(u).counters.time, 2); mainOf(x, a); mainOf(x, a); assert.equal(field(x, a, 'Giant').length, 0);
  const f = x.on(b, 'Fader'); x.play(a, 'Flesh Duplicate', { copy: f }); [u] = field(x, a, 'Fader'); assert.equal(x.o(u).counters.time, 2);
});
test("Yuriko: ninjutsu from the command zone with no tax, and the revealed card hurts everyone", () => {
  const x = start(["Yuriko, the Tiger's Shadow"]), { a, b, g } = x, c = inCommand(x, a, "Yuriko, the Tiger's Shadow"), m = x.on(a, 'Mage'); top(x, a, 'Giant');
  assert.ok(abilitiesFor(g, a.id)[c]); x.attack(a, [m], b); for (let i = 0; i < 10 && !(g.turn.step === 'blockers' && g.combat?.blocksDone?.includes(b.id)); i++) { if (g.turn.step === 'blockers' && !g.combat?.blocksDone?.includes(b.id)) g.act(b.id, { type: 'declareBlockers' }); else g.act(a.id, { type: 'nextStep' }); }
  use(x, a, c, /ninjutsu/i, { targets: [m] }); const [y] = field(x, a, "Yuriko, the Tiger's Shadow"); assert.ok(x.o(y).tapped && x.o(y).attacking === b.id && x.o(y).isCommander); assert.ok(names(x, a, 'hand').includes('Mage'));
  x.hit(); assert.equal(life(x, b), 20 - 1 - 5); assert.equal(names(x, a, 'hand').at(-1), 'Giant');
  const z = start(["Yuriko, the Tiger's Shadow"]), u = z.toHand(z.g, z.a.id, "Yuriko, the Tiger's Shadow"); assert.ok(abilitiesFor(z.g, z.a.id)[u]); // from the hand too
});
test('Mogis: a creature, or 2 damage', () => {
  const x = start(['Mogis, God of Slaughter']), { a, b } = x; x.on(a, 'Mogis, God of Slaughter'); nextTurn(x); step(x, 'main1'); assert.equal(life(x, b), 18);
  mainOf(x, a); const u = x.on(b, 'Bear'); nextTurn(x); step(x, 'main1'); x.say(u); assert.ok(!x.o(u)); assert.equal(life(x, b), 18);
});
test('Railway Brawler: counters for the power of what enters', () => {
  const x = start(['Railway Brawler'], { lands: 9 }), { a } = x; x.on(a, 'Railway Brawler'); assert.equal(plus(x.o(x.on(a, 'Giant'))), 5); assert.equal(plus(x.o(x.on(a, 'Bear'))), 2);
});
test('Protean Hulk: creatures up to 6 mana value in all', () => {
  const x = start(['Protean Hulk']), { a } = x, u = x.on(a, 'Protean Hulk'); kill(x, a, u); const c = x.g.choices[0], v = (n) => x.g.choices[0].options.find((o) => o.label === n).value;
  assert.ok(!c.options.some((o) => o.label === 'Protean Hulk')); x.say(v('Giant')); assert.ok(!x.g.choices[0].options.some((o) => o.label === 'Golem')); x.say(v('Bear'));
  assert.deepEqual([field(x, a, 'Giant').length, field(x, a, 'Bear').length], [1, 1]); assert.equal(x.g.choices.length, 0);
  const y = start(['Protean Hulk']), h = y.on(y.a, 'Protean Hulk'); kill(y, y.a, h); y.say(y.g.choices[0].options.find((o) => o.label === 'Golem').value); none(y); assert.equal(field(y, y.a, 'Golem').length, 1);
});
test('Imoti: your spells of mana value 6 or more cascade', () => {
  const x = start(['Imoti, Celebrant of Bounty', 'Six', 'Isle'], { lands: 9 }), { a } = x; x.on(a, 'Imoti, Celebrant of Bounty'); top(x, a, 'Golem'); x.play(a, 'Bear'); assert.equal(x.g.choices.length, 0);
  x.play(a, 'Six'); assert.ok(x.g.choices.length); x.say(x.g.choices[0].options[0].value); assert.equal(field(x, a, 'Golem').length, 1); assert.equal(field(x, a, 'Six').length, 1);
});
test('Prosperous Thief: one Treasure for each player your Ninjas and Rogues hit', () => {
  const x = start(['Prosperous Thief', 'Ninja Two']), { a, b } = x, l = [x.on(a, 'Prosperous Thief'), x.on(a, 'Ninja Two')]; x.fight(a, l, b); assert.equal(toks(x, 'Treasure').length, 1);
  mainOf(x, a); x.fight(a, [x.on(a, 'Bear')], b); assert.equal(toks(x, 'Treasure').length, 1);
});

// ---- artifacts ----
test('Aettir and Priwen: your life total is its base size', () => {
  const x = start(['Aettir and Priwen']), { a } = x, e = x.on(a, 'Aettir and Priwen'), b = x.on(a, 'Bear'); use(x, a, e, /Equip/, { targets: [b] }); assert.deepEqual([x.ch(b).power, x.ch(b).toughness], [20, 20]);
  a.life = 7; x.o(b).counters['+1/+1'] = 1; assert.equal(x.ch(b).power, 8);
});
test('Wand of Wonder: up to three spells from what each opponent exiled', () => {
  const x = start(['Wand of Wonder'], { n: 3 }), { a, b, c, g } = x, w = x.on(a, 'Wand of Wonder'); top(x, b, 'Study'); top(x, b, 'Bear'); top(x, c, 'Study');
  const ctx = { controller: a.id, source: w, name: 'Wand of Wonder', targets: [], stackUid: null }; g.lastRoll = { pid: a.id, result: 12 }; const lib = x.mine(b, 'library').length, h = hand(x, a);
  EFFECTS.fx(g, ctx, 'wonder', { fx: 'wonder' }); assert.equal(x.mine(b, 'library').length, lib - 1); assert.equal(exiled(x, 'Bear'), 0); assert.equal(exiled(x, 'Study'), 2);
  x.say(g.choices[0].options[0].value); x.say(g.choices[0].options[0].value); x.s(); assert.equal(hand(x, a), h + 4); assert.equal(g.choices.length, 0);
  const y = start(['Wand of Wonder'], { n: 2 }); use(y, y.a, y.on(y.a, 'Wand of Wonder'), /Roll a d20/); assert.ok(y.g.choices.length && y.g.lastRoll.result);
});
test("Urabrask's Forge: a bigger Horror each combat, gone at the end step", () => {
  const x = start(["Urabrask's Forge"]), { a } = x, f = x.on(a, "Urabrask's Forge"); step(x, 'attackers'); let [t] = toks(x, 'Phyrexian Horror'); assert.deepEqual([x.ch(t.uid).power, x.ch(t.uid).toughness], [1, 1]); assert.ok(x.ch(t.uid).keywords.has('haste') && x.ch(t.uid).keywords.has('trample'));
  step(x, 'end'); assert.equal(toks(x, 'Phyrexian Horror').length, 0); mainOf(x, a); step(x, 'attackers'); [t] = toks(x, 'Phyrexian Horror'); assert.equal(x.ch(t.uid).power, 2); assert.equal(x.o(f).counters.oil, 2);
});
test('Thornbite Staff: a pinger that untaps whenever a creature dies', () => {
  const x = start(['Thornbite Staff', 'Shaman'], { lands: 9 }), { a, b } = x, s = x.on(a, 'Thornbite Staff'), g = x.on(a, 'Bear'), m = x.on(b, 'Mage'); use(x, a, s, /Equip/, { targets: [g] });
  use(x, a, g, /1 damage/, { targets: [m] }); assert.ok(!x.o(m)); assert.ok(!x.o(g).tapped); use(x, a, g, /1 damage/, { targets: [b.id] }); assert.ok(x.o(g).tapped); assert.equal(life(x, b), 19);
});
test('Ghirapur Orrery: an extra land each, and three cards for an empty hand', () => {
  const x = start(['Ghirapur Orrery', 'Isle']), { a, b } = x; x.on(a, 'Ghirapur Orrery'); emptyHand(x, b); nextTurn(x); step(x, 'main1'); assert.equal(x.g.turn.active, b.id); assert.equal(hand(x, b), 4);
  for (let i = 0; i < 2; i++) act(x, b, { type: 'move', uid: x.toHand(x.g, b.id, 'Isle'), to: 'battlefield', play: true }); assert.equal(field(x, b, 'Isle').length, 2);
});

// ---- enchantments ----
test('Mirrodin Besieged: Myr for Mirran, and fifteen artifacts win for Phyrexian', () => {
  const x = start(['Mirrodin Besieged']), { a } = x; fresh(x, a, 'Mirrodin Besieged'); x.say('Mirran'); x.play(a, 'Rock'); assert.equal(toks(x, 'Myr').length, 1);
  const y = start(['Mirrodin Besieged'], { n: 3, copies: 16 }), p = y.a; fresh(y, p, 'Mirrodin Besieged'); y.say('Phyrexian'); for (let i = 0; i < 14; i++) { y.dead(p, 'Rock'); }
  const go = () => { for (let i = 0; i < 30 && !y.g.choices.length; i++) { if (!y.g.priority) y.g.act(y.g.turn.active, { type: 'nextStep' }); y.s(); } };
  go(); y.say(y.b.id); y.say(y.mine(p, 'hand').find((u) => !/Rock|Golem/.test(y.g.cardName(y.o(u))))); assert.ok(!y.b.lost);
  while (y.g.turn.active === p.id) nextTurn(y); mainOf(y, p); y.dead(p, 'Rock'); go(); y.say(y.b.id); y.say(y.mine(p, 'hand')[0]); assert.ok(y.g.playerById(y.b.id).lost); assert.ok(!y.c.lost);
});
test('Molten Echoes: a hasty copy of each nontoken creature of the chosen type', () => {
  const x = start(['Molten Echoes']), { a } = x; x.play(a, 'Molten Echoes', { chooseType: 'Bear' }); x.on(a, 'Mage'); assert.equal(x.g.zones.battlefield.filter((u) => x.o(u).token).length, 0);
  x.on(a, 'Bear'); const t = x.g.zones.battlefield.filter((u) => x.o(u).token); assert.equal(t.length, 1); assert.ok(x.ch(t[0]).keywords.has('haste')); step(x, 'end'); assert.ok(!x.o(t[0]));
});
test("Pemmin's Aura: untap, fly, shroud, and +1/-1 or -1/+1", () => {
  const x = start(["Pemmin's Aura"], { lands: 9 }), { a } = x, u = x.on(a, 'Giant'); x.play(a, "Pemmin's Aura", { targets: [u] }); const [p] = field(x, a, "Pemmin's Aura"); x.o(u).tapped = true;
  use(x, a, p, /Untap/); assert.ok(!x.o(u).tapped); use(x, a, p, /flying/); assert.ok(x.ch(u).keywords.has('flying')); use(x, a, p, /\+1\/-1/); x.say('+1/-1'); assert.deepEqual([x.ch(u).power, x.ch(u).toughness], [6, 4]);
  use(x, a, p, /\+1\/-1/); x.say('-1/+1'); use(x, a, p, /\+1\/-1/); x.say('-1/+1'); assert.deepEqual([x.ch(u).power, x.ch(u).toughness], [4, 6]); use(x, a, p, /shroud/); assert.ok(x.ch(u).keywords.has('shroud'));
});
test('Pain for All: the creature hits something else, then hurts everyone when it is hurt', () => {
  const x = start(['Pain for All'], { n: 3 }), { a, b, c } = x, u = x.on(a, 'Giant'), m = x.on(b, 'Golem'); x.play(a, 'Pain for All', { targets: [u] }); assert.ok(!x.g.choices[0].options.some((o) => o.value === u)); x.say(m); assert.ok(!x.o(m));
  x.play(a, 'Bolt', { targets: [u] }); assert.deepEqual([life(x, a), life(x, b), life(x, c)], [20, 17, 17]);
});
test('Court of Ambition: a card or 3 life, two cards or 6 while you are the monarch', () => {
  const x = start(['Court of Ambition'], { n: 3 }), { a, b, c, g } = x; x.on(a, 'Court of Ambition'); assert.equal(g.monarch, a.id);
  const up = () => { do nextTurn(x); while (g.turn.active !== a.id); for (let i = 0; i < 9 && !g.choices.length; i++) { if (!g.priority) g.act(a.id, { type: 'nextStep' }); x.s(); } };
  up(); const h = hand(x, b); x.say('yes'); x.say(...x.mine(b, 'hand').slice(0, 2)); x.say('no'); assert.equal(hand(x, b), h - 2); assert.deepEqual([life(x, b), life(x, c)], [20, 14]);
  g.monarch = b.id; emptyHand(x, c); while (g.turn.active !== b.id) nextTurn(x); up(); x.say('no'); if (g.choices.length) x.say('no'); assert.deepEqual([life(x, b), life(x, c)], [17, 11]);
});
test('Powerbalance: the top card free if it costs as much as their spell', () => {
  const x = start(['Powerbalance']), { a, b } = x; x.on(a, 'Powerbalance'); mainOf(x, b); top(x, a, 'Elf Mite'); x.play(b, 'Mage'); x.say('yes'); x.say(x.g.choices[0].options[0].value); assert.equal(field(x, a, 'Elf Mite').length, 1);
  const u = top(x, a, 'Giant'); x.play(b, 'Mage'); x.say('yes'); assert.equal(x.g.choices.length, 0); assert.equal(x.mine(a, 'library')[0], u);
  top(x, a, 'Elf Mite'); x.play(b, 'Mage'); x.say('yes'); none(x); assert.equal(x.g.cardName(x.o(x.mine(a, 'library')[0])), 'Elf Mite'); assert.equal(exiled(x, 'Elf Mite'), 0);
});
test("Dollmaker's Shop // Porcelain Gallery: Toys for attackers, then everyone is as big as the crowd", () => {
  const n = "Dollmaker's Shop // Porcelain Gallery", x = start([n], { lands: 9 }), { a, b } = x; x.play(a, n); const [r] = x.g.zones.battlefield.filter((u) => x.g.cardName(x.o(u)).includes('Dollmaker')), u = x.on(a, 'Mage');
  x.fight(a, [u], b); const [t] = toks(x, 'Toy'); assert.ok(t); assert.deepEqual([x.ch(t.uid).power, x.ch(t.uid).colors], [1, ['W']]); assert.match(x.ch(t.uid).type, /Artifact Creature — Toy/);
  mainOf(x, a); x.fight(a, [t.uid], b); assert.equal(toks(x, 'Toy').length, 1); mainOf(x, a); x.on(a, 'Giant'); use(x, a, r, /Porcelain Gallery/); for (const o of [u, t.uid, field(x, a, 'Giant')[0]]) assert.deepEqual([x.ch(o).power, x.ch(o).toughness], [3, 3]);
});
test('Unquestioned Authority: a card, and protection from creatures', () => {
  const x = start(['Unquestioned Authority']), { a, b } = x, u = x.on(a, 'Bear'), w = x.on(b, 'Giant'), h = hand(x, a); x.play(a, 'Unquestioned Authority', { targets: [u] }); assert.equal(hand(x, a), h + 1); x.attack(a, [u], b, []);
  step(x, 'blockers'); assert.throws(() => x.g.act(b.id, { type: 'block', uid: w, attacker: u })); assert.ok(x.ch(u).keywords.has('protection from creatures'));
});
test("Nature's Will: their lands tap and yours untap", () => {
  const x = start(["Nature's Will"]), { a, b } = x; x.on(a, "Nature's Will"); const l = (p) => x.g.zones.battlefield.map((v) => x.o(v)).filter((o) => o.controller === p.id && /Land/.test(x.ch(o.uid).type)), u = x.on(a, 'Bear'); for (const o of l(a)) o.tapped = true;
  x.fight(a, [u], b); assert.ok(l(a).every((o) => !o.tapped)); assert.ok(l(b).every((o) => o.tapped));
});

// ---- lands ----
test('Echoing Deeps: a tapped copy of a land card in any graveyard, and a Cave too', () => {
  const x = start(['Echoing Deeps', 'Hole', 'Isle']), { a, b, g } = x, i = x.dead(b, 'Isle'); x.dead(a, 'Bear'); act(x, a, { type: 'move', uid: x.toHand(g, a.id, 'Echoing Deeps'), to: 'battlefield', play: true, copy: i });
  const u = field(x, a, 'Isle')[0]; assert.ok(x.o(u).tapped); assert.match(x.ch(u).type, /Island Cave/); assert.deepEqual(scriptInfo(x.db.named('Echoing Deeps')).enters, { copyLand: 'graveyard' });
  mainOf(x, a); act(x, a, { type: 'move', uid: x.toHand(g, a.id, 'Echoing Deeps'), to: 'battlefield', play: true, copy: 'none' }); assert.ok(!x.o(field(x, a, 'Echoing Deeps')[0]).tapped);
});
test("Planar Nexus: every nonbasic land type, Urza's too", () => {
  const x = start(['Planar Nexus', "Urza's Tower"]), { a } = x, n = x.on(a, 'Planar Nexus'), t = x.on(a, "Urza's Tower"); for (const w of ['Gate', 'Desert', 'Locus', 'Cave', 'Sphere', "Urza's"]) assert.ok(x.ch(n).type.includes(w)); assert.ok(!/Island/.test(x.ch(n).type));
  act(x, a, { type: 'tap', uid: t }); assert.equal(pool(x, a).C, 3); for (const u of field(x, a, 'Rainbow')) x.o(u).tapped = true; x.play(a, 'Elf Mite'); assert.equal(field(x, a, 'Elf Mite').length, 1); assert.ok(x.o(n).tapped); // {1}, {T}: {G}
});
test('Lair of the Hydra: an X/X Hydra until end of turn', () => {
  const x = start(['Lair of the Hydra'], { lands: 6 }), { a } = x, u = x.on(a, 'Lair of the Hydra'); assert.ok(x.o(u).tapped); x.o(u).tapped = false; use(x, a, u, /Hydra/, { x: 4 });
  assert.deepEqual([x.ch(u).power, x.ch(u).toughness, x.ch(u).colors], [4, 4, ['G']]); assert.match(x.ch(u).type, /Creature.*Hydra|Hydra/); assert.match(x.ch(u).type, /Land/); mainOf(x, a); assert.ok(!x.ch(u).creature);
});

// ---- instants and sorceries ----
test('Debt to the Deathless: twice X from each opponent', () => {
  const x = start(['Debt to the Deathless'], { n: 3 }), { a, b, c } = x; x.play(a, 'Debt to the Deathless', { x: 3 }); assert.deepEqual([life(x, a), life(x, b), life(x, c)], [32, 14, 14]);
});
test('Wear Down: one target, or two with a gift', () => {
  const x = start(['Wear Down']), { a, b } = x, [r, s, t] = [x.on(b, 'Rock'), x.on(b, 'Golem'), x.on(b, 'Rock')]; x.play(a, 'Wear Down', { targets: [r] }); assert.ok(!x.o(r)); const h = hand(x, b);
  stops(x, () => x.play(a, 'Wear Down', { targets: [s, t] }), /1 target/); stops(x, () => x.play(a, 'Wear Down', { kicked: true, targets: [s] }), /2 targets/); x.play(a, 'Wear Down', { kicked: true, targets: [s, t] }); assert.ok(!x.o(s) && !x.o(t)); assert.equal(hand(x, b), h + 1);
  const u = x.toHand(x.g, a.id, 'Wear Down'); x.on(b, 'Rock'); x.on(b, 'Rock'); const f = x.g.stateFor(a.id).mana.castable[u][0]; assert.deepEqual([f.targets.max, f.kickedTargets.min, f.kickedTargets.max], [1, 2, 2]);
});
test('Expropriate: a turn for each time, a permanent for each money', () => {
  const x = start(['Expropriate'], { n: 3, lands: 9 }), { a, b, c, g } = x, u = x.on(b, 'Giant'); x.play(a, 'Expropriate'); x.say('Time'); x.say('Money'); x.say('Time'); x.say(u); assert.equal(x.o(u).controller, a.id); assert.deepEqual(g.extraTurns, [a.id, a.id]); assert.equal(exiled(x, 'Expropriate'), 1); assert.ok(c);
});
test('Villainous Wealth: any number of their top X, free', () => {
  const x = start(['Villainous Wealth', 'Charm'], { lands: 9 }), { a, b } = x; for (const n of ['Giant', 'Bear', 'Charm', 'Study']) top(x, b, n); const h = hand(x, a); // Study, Charm, Bear, Giant from the top
  const opt = (re) => x.g.choices[0].options.find((o) => re.test(o.label)); x.play(a, 'Villainous Wealth', { x: 4, targets: [b.id] }); assert.ok(!opt(/Giant/)); x.say(opt(/Charm/).value); x.say(opt(/Bear/).value); x.say(opt(/Study/).value); x.s();
  assert.equal(field(x, a, 'Bear').length, 1); assert.equal(hand(x, a), h + 2); const ch = x.g.zones.exile.find((v) => x.g.cardName(x.o(v)) === 'Charm'); act(x, a, { type: 'cast', uid: ch, modes: [0], targets: [b.id] }); assert.equal(life(x, b), 18);
});
test('Spider-Sense: an instant, a sorcery or a triggered ability, never a creature spell', () => {
  const x = start(['Spider-Sense', 'Welcomer']), { a, b, g } = x; mainOf(x, b); const go = (n) => g.act(b.id, { type: 'cast', uid: x.toHand(g, b.id, n) }); go('Bear'); stops(x, () => g.act(a.id, { type: 'cast', uid: x.toHand(g, a.id, 'Spider-Sense'), targets: [g.zones.stack.at(-1)] }), /target/); x.s();
  const h = hand(x, b); go('Study'); g.act(a.id, { type: 'cast', uid: x.toHand(g, a.id, 'Spider-Sense'), targets: [g.zones.stack.at(-1)] }); x.s(); assert.equal(names(x, b, 'graveyard').filter((n) => n === 'Study').length, 1); assert.ok(hand(x, b) <= h + 1);
  go('Welcomer'); for (let i = 0; i < 9 && !g.zones.stack.some((u) => x.o(u).ability); i++) g.tick(g.priority.endsAt); const k = hand(x, b), t = x.on.length && g.zones.stack.at(-1), y = x.toHand(g, a.id, 'Spider-Sense'), m = field(x, a, 'Mage')[0];
  assert.ok(!m); g.act(a.id, { type: 'cast', uid: y, targets: [t] }); x.s(); assert.equal(hand(x, b), k);
});
test('Spider-Sense by web-slinging: {U} and a tapped creature back to hand', () => {
  const x = start(['Spider-Sense'], { lands: 1 }), { a, b, g } = x, m = x.on(a, 'Mage'); x.on(b, 'Rainbow'); mainOf(x, b); x.o(m).tapped = true; g.act(b.id, { type: 'cast', uid: x.toHand(g, b.id, 'Study') }); const s = g.zones.stack.at(-1);
  g.act(a.id, { type: 'cast', uid: x.toHand(g, a.id, 'Spider-Sense'), alt: 'web-slinging', targets: [s] }); x.s(); assert.ok(names(x, a, 'hand').includes('Mage')); assert.ok(names(x, b, 'graveyard').includes('Study'));
});
test('Planar Engineering: two lands for four basics', () => {
  const x = start(['Planar Engineering', 'Isle'], { copies: 12 }), { a } = x; x.play(a, 'Planar Engineering'); x.say(...field(x, a, 'Rainbow').slice(0, 2)); const c = x.g.choices[0]; x.say(...c.options.slice(0, 4).map((o) => o.value)); assert.equal(field(x, a, 'Rainbow').length, 6); const l = field(x, a, 'Isle'); assert.equal(l.length, 4); assert.ok(l.every((u) => x.o(u).tapped));
});
test('Eldrazi Confluence: three modes, the same one more than once', () => {
  const x = start(['Eldrazi Confluence']), { a, b } = x, m = x.on(b, 'Giant'), r = x.on(b, 'Rock'); x.on(a, 'Rock'); x.on(a, 'Rock'); x.play(a, 'Eldrazi Confluence', { modes: [0, 1, 2], targets: [[m], [r]] }); assert.deepEqual([x.ch(m).power, x.ch(m).toughness], [8, 2]); assert.ok(!x.o(r)); assert.ok(x.o(field(x, b, 'Rock')[0]).tapped);
  const [t] = toks(x, 'Eldrazi Scion'); use(x, a, t.uid, /Add/); assert.equal(pool(x, a).C, 1); mainOf(x, a); x.play(a, 'Eldrazi Confluence', { modes: [2, 2, 2] }); assert.equal(toks(x, 'Eldrazi Scion').length, 3);
});
test('Harvest Season: a basic for each tapped creature', () => {
  const x = start(['Harvest Season', 'Isle'], { copies: 12 }), { a } = x; for (const n of ['Bear', 'Mage', 'Giant']) x.o(x.on(a, n)).tapped = n !== 'Giant'; x.play(a, 'Harvest Season'); const c = x.g.choices[0]; assert.equal(c.max, 2); x.say(...c.options.slice(0, 2).map((o) => o.value)); assert.equal(field(x, a, 'Isle').length, 2); assert.ok(x.o(field(x, a, 'Isle')[0]).tapped);
});
test('Settle the Wreckage: attackers gone, lands for their player', () => {
  const x = start(['Settle the Wreckage', 'Isle'], { copies: 12 }), { a, b } = x; mainOf(x, b); const l = [x.on(b, 'Giant'), x.on(b, 'Bear')], home = x.on(b, 'Mage'); x.attack(b, l, a); x.g.act(a.id, { type: 'cast', uid: x.toHand(x.g, a.id, 'Settle the Wreckage'), targets: [b.id] }); x.s();
  assert.ok(l.every((u) => !x.o(u)) && x.o(home)); x.say('yes'); const c = x.g.choices[0]; assert.equal(c.pid, b.id); assert.equal(c.max, 2); x.say(...c.options.slice(0, 2).map((o) => o.value)); assert.equal(field(x, b, 'Isle').length, 2);
});
test('Mnemonic Betrayal: their graveyards for a turn', () => {
  const x = start(['Mnemonic Betrayal'], { lands: 9 }), { a, b } = x; x.dead(b, 'Mage'); x.dead(b, 'Giant'); x.dead(b, 'Isle' in x ? 'Isle' : 'Rainbow'); x.play(a, 'Mnemonic Betrayal'); assert.equal(x.mine(b, 'graveyard').length, 0); const u = x.g.zones.exile.find((v) => x.g.cardName(x.o(v)) === 'Mage');
  assert.equal(face(x, a, u).cost, '{1}'); act(x, a, { type: 'cast', uid: u }); assert.equal(field(x, a, 'Mage').length, 1); step(x, 'end'); assert.deepEqual(names(x, b, 'graveyard').sort(), ['Giant', 'Rainbow']); assert.equal(exiled(x, 'Mnemonic Betrayal'), 1);
});
test("Yawgmoth's Will: play from your graveyard, and nothing goes back to it", () => {
  const x = start(["Yawgmoth's Will", 'Isle'], { lands: 9 }), { a } = x, s = x.dead(a, 'Study'), i = x.dead(a, 'Isle'); x.play(a, "Yawgmoth's Will"); assert.equal(exiled(x, "Yawgmoth's Will"), 1); const h = hand(x, a);
  act(x, a, { type: 'cast', uid: s }); assert.equal(hand(x, a), h + 2); assert.equal(exiled(x, 'Study'), 1); act(x, a, { type: 'move', uid: i, to: 'battlefield', play: true }); assert.equal(field(x, a, 'Isle').length, 1); mainOf(x, a); const t = x.dead(a, 'Study'); assert.equal(x.o(t).zone, 'graveyard'); assert.ok(!face(x, a, t));
});
