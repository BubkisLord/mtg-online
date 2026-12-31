// The eighth batch of the most-played Commander cards (31 Dec 2026): each card of cards/scripts-widen8.js, with its real text.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { widenTable } from './widen-table.js';
import { twoFaced } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';
import { cantAttack } from '../server/game/combat.js';
import { castableFor, manaAbilitiesOf } from '../server/game/mana.js';
import { WIDEN8_SCRIPTS } from '../server/cards/scripts-widen8.js';

// [name, cost, type, text, power/toughness, keywords]
const REAL = [
  ["Vedalken Orrery","{4}","Artifact","You may cast spells as though they had flash.","",[]],
  ["Miirym, Sentinel Wyrm","{3}{G}{U}{R}","Legendary Creature — Dragon Spirit","Flying, ward {2}\nWhenever another nontoken Dragon you control enters, create a token that's a copy of it, except the token isn't legendary.","6/6",["Flying","Ward"]],
  ["Caduceus, Staff of Hermes","{2}{W}","Legendary Artifact — Equipment","Equipped creature has lifelink.\nAs long as you have 30 or more life, equipped creature gets +5/+5 and has indestructible and \"Prevent all damage that would be dealt to this creature.\"\nEquip {W}{W}","",["Equip"]],
  ["Rebuff the Wicked","{W}","Instant","Counter target spell that targets a permanent you control.","",[]],
  ["Insidious Roots","{B}{G}","Enchantment","Creature tokens you control have \"{T}: Add one mana of any color.\"\nWhenever one or more creature cards leave your graveyard, create a 0/1 green Plant creature token, then put a +1/+1 counter on each Plant you control.","",[]],
  ["Final Fortune","{R}{R}","Instant","Take an extra turn after this one. At the beginning of that turn's end step, you lose the game.","",[]],
  ["Frostcliff Siege","{1}{U}{R}","Enchantment","As this enchantment enters, choose Jeskai or Temur.\n• Jeskai — Whenever one or more creatures you control deal combat damage to a player, draw a card.\n• Temur — Creatures you control get +1/+0 and have trample and haste.","",[]],
  ["Meren of Clan Nel Toth","{2}{B}{G}","Legendary Creature — Human Shaman","Whenever another creature you control dies, you get an experience counter.\nAt the beginning of your end step, choose target creature card in your graveyard. If that card's mana value is less than or equal to the number of experience counters you have, return it to the battlefield. Otherwise, put it into your hand.","3/4",[]],
  ["Tortured Existence","{B}","Enchantment","{B}, Discard a creature card: Return target creature card from your graveyard to your hand.","",[]],
  ["Artist's Talent","{1}{R}","Enchantment — Class","(Gain the next level as a sorcery to add its ability.)\nWhenever you cast a noncreature spell, you may discard a card. If you do, draw a card.\n{2}{R}: Level 2\nNoncreature spells you cast cost {1} less to cast.\n{2}{R}: Level 3\nIf a source you control would deal noncombat damage to an opponent or a permanent an opponent controls, it deals that much damage plus 2 instead.","",[]],
  ["Stubborn Denial","{U}","Instant","Counter target noncreature spell unless its controller pays {1}.\nFerocious — If you control a creature with power 4 or greater, counter that spell instead.","",["Ferocious"]],
  ["Temur Battle Rage","{1}{R}","Instant","Target creature gains double strike until end of turn.\nFerocious — That creature also gains trample until end of turn if you control a creature with power 4 or greater.","",["Ferocious"]],
  ["Rites of Flourishing","{2}{G}","Enchantment","At the beginning of each player's draw step, that player draws an additional card.\nEach player may play an additional land on each of their turns.","",[]],
  ["Twitching Doll","{1}{G}","Artifact Creature — Spider Toy","{T}: Add one mana of any color. Put a nest counter on this creature.\n{T}, Sacrifice this creature: Create a 2/2 green Spider creature token with reach for each counter on this creature. Activate only as a sorcery.","2/2",[]],
  ["Mazirek, Kraul Death Priest","{3}{B}{G}","Legendary Creature — Insect Shaman","Flying\nWhenever a player sacrifices another permanent, put a +1/+1 counter on each creature you control.","2/2",["Flying"]],
  ["Grab the Prize","{1}{R}","Sorcery","As an additional cost to cast this spell, discard a card.\nDraw two cards. If the discarded card wasn't a land card, Grab the Prize deals 2 damage to each opponent.","",[]],
  ["Myrel, Shield of Argive","{3}{W}","Legendary Creature — Human Soldier","During your turn, your opponents can't cast spells or activate abilities of artifacts, creatures, or enchantments.\nWhenever Myrel attacks, create X 1/1 colorless Soldier artifact creature tokens, where X is the number of Soldiers you control.","3/4",[]],
  ["In Garruk's Wake","{7}{B}{B}","Sorcery","Destroy all creatures you don't control and all planeswalkers you don't control.","",[]],
  ["Archfiend of Depravity","{3}{B}{B}","Creature — Demon","Flying\nAt the beginning of each opponent's end step, that player chooses up to two creatures they control, then sacrifices the rest.","5/4",["Flying"]],
  ["Monastery Mentor","{2}{W}","Creature — Human Monk","Prowess (Whenever you cast a noncreature spell, this creature gets +1/+1 until end of turn.)\nWhenever you cast a noncreature spell, create a 1/1 white Monk creature token with prowess.","2/2",["Prowess"]],
  ["Stitch Together","{B}{B}","Sorcery","Return target creature card from your graveyard to your hand.\nThreshold — Return that card from your graveyard to the battlefield instead if there are seven or more cards in your graveyard.","",["Threshold"]],
  ["Ulamog, the Defiler","{10}","Legendary Creature — Eldrazi","When you cast this spell, target opponent exiles the top half of their library, rounded up.\nWard—Sacrifice two permanents.\nUlamog enters with a number of +1/+1 counters on it equal to the greatest mana value among cards in exile.\nUlamog has annihilator X, where X is the number of +1/+1 counters on it.","7/7",["Ward"]],
  ["Planar Genesis","{G}{U}","Instant","Look at the top four cards of your library. You may put a land card from among them onto the battlefield tapped. If you don't, put a card from among them into your hand. Put the rest on the bottom of your library in a random order.","",[]],
  ["Patriarch's Bidding","{3}{B}{B}","Sorcery","Each player chooses a creature type. Each player returns all creature cards of a type chosen this way from their graveyard to the battlefield.","",[]],
  ["World Shaper","{3}{G}","Creature — Merfolk Shaman","Whenever this creature attacks, you may mill three cards.\nWhen this creature dies, return all land cards from your graveyard to the battlefield tapped.","3/3",["Mill"]],
  ["Lizard Blades","{1}{R}","Artifact Creature — Equipment Lizard","Double strike\nEquipped creature has double strike.\nReconfigure {2} ({2}: Attach to target creature you control; or unattach from a creature. Reconfigure only as a sorcery. While attached, this isn't a creature.)","1/1",["Double strike","Reconfigure"]],
  ["Phelia, Exuberant Shepherd","{1}{W}","Legendary Creature — Dog","Flash\nWhenever Phelia attacks, exile up to one other target nonland permanent. At the beginning of the next end step, return that card to the battlefield under its owner's control. If it entered under your control, put a +1/+1 counter on Phelia.","2/2",["Flash"]],
  ["Dour Port-Mage","{1}{U}","Creature — Frog Wizard","Whenever one or more other creatures you control leave the battlefield without dying, draw a card.\n{1}{U}, {T}: Return another target creature you control to its owner's hand.","1/3",[]],
  ["Rumor Gatherer","{1}{W}{W}","Creature — Elf Wizard","Alliance — Whenever another creature you control enters, scry 1. If this is the second time this ability has resolved this turn, draw a card instead.","2/1",["Alliance","Scry"]],
  ["The Grey Havens","","Legendary Land","When The Grey Havens enters, scry 1.\n{T}: Add {C}.\n{T}: Add one mana of any color among legendary creature cards in your graveyard.","",["Scry"]],
  ["Creeping Bloodsucker","{1}{B}","Creature — Vampire","At the beginning of your upkeep, this creature deals 1 damage to each opponent. You gain life equal to the damage dealt this way.","1/2",[]],
  ["Eerie Ultimatum","{W}{W}{B}{B}{B}{G}{G}","Sorcery","Return any number of permanent cards with different names from your graveyard to the battlefield.","",[]],
  ["Eldrazi Conscription","{8}","Kindred Enchantment — Eldrazi Aura","Enchant creature\nEnchanted creature gets +10/+10 and has trample and annihilator 2. (Whenever it attacks, defending player sacrifices two permanents of their choice.)","",["Enchant"]],
  ["Malcolm, Alluring Scoundrel","{1}{U}","Legendary Creature — Siren Pirate","Flash\nFlying\nWhenever Malcolm deals combat damage to a player, put a chorus counter on it. Draw a card, then discard a card. If there are four or more chorus counters on Malcolm, you may cast the discarded card without paying its mana cost.","2/1",["Flying","Flash"]],
  ["Unstoppable Slasher","{2}{B}","Creature — Zombie Assassin","Deathtouch\nWhenever this creature deals combat damage to a player, they lose half their life, rounded up.\nWhen this creature dies, if it had no counters on it, return it to the battlefield tapped under its owner's control with two stun counters on it.","2/3",["Deathtouch"]],
  ["Renewed Solidarity","{2}{W}","Enchantment","As this enchantment enters, choose a creature type.\nCreatures you control of the chosen type get +1/+0.\nAt the beginning of your end step, for each token you control of the chosen type that entered this turn, create a token that's a copy of it.","",[]],
  ["Orim's Chant","{W}","Instant","Kicker {W} (You may pay an additional {W} as you cast this spell.)\nTarget player can't cast spells this turn. If this spell was kicked, creatures can't attack this turn.","",["Kicker"]],
  ["Fomori Vault","","Land","{T}: Add {C}.\n{3}, {T}, Discard a card: Look at the top X cards of your library, where X is the number of artifacts you control. Put one of those cards into your hand and the rest on the bottom of your library in a random order.","",[]],
  ["Sting, the Glinting Dagger","{2}","Legendary Artifact — Equipment","Equipped creature gets +1/+1 and has haste.\nAt the beginning of each combat, untap equipped creature.\nEquipped creature has first strike as long as it's blocking or blocked by a Goblin or Orc.\nEquip {2}","",["Equip"]],
  ["Horizon Explorer","{2}{G}","Creature — Insect Scout","Lands you control enter untapped.\nWhenever you attack a player, create a Lander token. (It's an artifact with \"{2}, {T}, Sacrifice this token: Search your library for a basic land card, put it onto the battlefield tapped, then shuffle.\")","2/4",[]],
  ["Case of the Locked Hothouse","{3}{G}","Enchantment — Case","You may play an additional land on each of your turns.\nTo solve — You control seven or more lands. (If unsolved, solve at the beginning of your end step.)\nSolved — You may look at the top card of your library any time, and you may play lands and cast creature and enchantment spells from the top of your library.","",["Solved"]],
  ["Ashling, Flame Dancer","{2}{R}{R}","Legendary Creature — Elemental Shaman","You don't lose unspent red mana as steps and phases end.\nMagecraft — Whenever you cast or copy an instant or sorcery spell, discard a card, then draw a card. If this is the second time this ability has resolved this turn, Ashling deals 2 damage to each opponent and each creature they control. If it's the third time, add {R}{R}{R}{R}.","4/4",["Magecraft"]],
  ["Galadriel's Dismissal","{W}","Instant","Kicker {2}{W} (You may pay an additional {2}{W} as you cast this spell.)\nTarget creature phases out. If this spell was kicked, each creature target player controls phases out instead. (Treat phased-out creatures and anything attached to them as though they don't exist until their controller's next turn.)","",["Kicker"]],
  ["Smuggler's Surprise","{G}","Instant","Spree (Choose one or more additional costs.)\n+ {2} — Mill four cards. You may put up to two creature and/or land cards from among the milled cards into your hand.\n+ {4}{G} — You may put up to two creature cards from your hand onto the battlefield.\n+ {1} — Creatures you control with power 4 or greater gain hexproof and indestructible until end of turn.","",["Spree","Mill"]],
  ["Goblin Welder","{R}","Creature — Goblin Artificer","{T}: Choose target artifact a player controls and target artifact card in that player's graveyard. If both targets are still legal as this ability resolves, that player simultaneously sacrifices the artifact and returns the artifact card to the battlefield.","1/1",[]],
  ["Parting Gust","{W}{W}","Instant","Gift a tapped Fish (You may promise an opponent a gift as you cast this spell. If you do, they create a tapped 1/1 blue Fish creature token before its other effects.)\nExile target nontoken creature. If the gift wasn't promised, return that card to the battlefield under its owner's control with a +1/+1 counter on it at the beginning of the next end step.","",["Gift"]],
  ["Cultivator Colossus","{4}{G}{G}{G}","Creature — Plant Beast","Trample\nCultivator Colossus's power and toughness are each equal to the number of lands you control.\nWhen this creature enters, you may put a land card from your hand onto the battlefield tapped. If you do, draw a card and repeat this process.","*/*",["Trample"]],
  ["Consuming Aberration","{3}{U}{B}","Creature — Horror","Consuming Aberration's power and toughness are each equal to the number of cards in your opponents' graveyards.\nWhenever you cast a spell, each opponent reveals cards from the top of their library until they reveal a land card, then puts those cards into their graveyard.","*/*",[]],
  ["March of Swirling Mist","{X}{U}","Instant","As an additional cost to cast this spell, you may exile any number of blue cards from your hand. This spell costs {2} less to cast for each card exiled this way.\nUp to X target creatures phase out. (While they're phased out, they're treated as though they don't exist. Each one phases in before its controller untaps during their next untap step.)","",[]],
  ["Unmarked Grave","{1}{B}","Sorcery","Search your library for a nonlegendary card, put that card into your graveyard, then shuffle.","",[]],
  ["Morophon, the Boundless","{7}","Legendary Creature — Shapeshifter","Changeling (This card is every creature type.)\nAs Morophon enters, choose a creature type.\nSpells of the chosen type you cast cost {W}{U}{B}{R}{G} less to cast. This effect reduces only the amount of colored mana you pay.\nOther creatures you control of the chosen type get +1/+1.","6/6",["Changeling"]],
  ["Desynchronization","{2}{U}{U}","Instant","Return each nonland permanent that's not historic to its owner's hand. (Artifacts, legendaries, and Sagas are historic.)","",[]],
  ["Teval's Judgment","{2}{B}","Enchantment","Whenever one or more cards leave your graveyard, choose one that hasn't been chosen this turn —\n• Draw a card.\n• Create a Treasure token.\n• Create a 2/2 black Zombie Druid creature token.","",["Treasure"]],
  ["Smuggler's Share","{2}{W}","Enchantment","At the beginning of each end step, draw a card for each opponent who drew two or more cards this turn, then create a Treasure token for each opponent who had two or more lands enter the battlefield under their control this turn.","",["Treasure"]],
  ["Alesha, Who Laughs at Fate","{1}{B}{R}","Legendary Creature — Human Warrior","First strike\nWhenever Alesha attacks, put a +1/+1 counter on it.\nRaid — At the beginning of your end step, if you attacked this turn, return target creature card with mana value less than or equal to Alesha's power from your graveyard to the battlefield.","2/2",["First strike","Raid"]],
  ["Maddening Cacophony","{1}{U}","Sorcery","Kicker {3}{U}\nEach opponent mills eight cards. If this spell was kicked, instead each opponent mills half their library, rounded up.","",["Mill","Kicker"]],
  ["Urza's Ruinous Blast","{4}{W}","Legendary Sorcery","(You may cast a legendary sorcery only if you control a legendary creature or planeswalker.)\nExile all nonland permanents that aren't legendary.","",[]],
  ["Overprotect","{1}{G}","Instant","Target creature you control gets +3/+3 and gains trample, hexproof, and indestructible until end of turn.","",[]],
  ["Felidar Guardian","{3}{W}","Creature — Cat Beast","When this creature enters, you may exile another target permanent you control, then return that card to the battlefield under its owner's control.","1/4",[]],
  ["Void Winnower","{9}","Creature — Eldrazi","Your opponents can't cast spells with even mana values. (Zero is even.)\nYour opponents can't block with creatures with even mana values.","11/9",[]],
];
// [layout, front, back]
const TWO = [
  ['transform', ["Ojer Axonil, Deepest Might","{2}{R}{R}","Legendary Creature — God","Trample\nIf a red source you control would deal an amount of noncombat damage less than Ojer Axonil's power to an opponent, that source deals damage equal to Ojer Axonil's power instead.\nWhen Ojer Axonil dies, return it to the battlefield tapped and transformed under its owner's control.","4/4",["Transform","Trample"]],
    ["Temple of Power","","Land","(Transforms from Ojer Axonil, Deepest Might.)\n{T}: Add {R}.\n{2}{R}, {T}: Transform this land. Activate only if red sources you controlled dealt 4 or more noncombat damage this turn and only as a sorcery.","",["Transform","Trample"]]],
  ['modal_dfc', ["Tergrid, God of Fright","{3}{B}{B}","Legendary Creature — God","Menace\nWhenever an opponent sacrifices a nontoken permanent or discards a permanent card, you may put that card from a graveyard onto the battlefield under your control.","4/5",["Menace"]],
    ["Tergrid's Lantern","{3}{B}","Legendary Artifact","{T}: Target player loses 3 life unless they sacrifice a nonland permanent of their choice or discard a card.\n{3}{B}: Untap Tergrid's Lantern.","",["Menace"]]],
  ['transform', ["Brass's Tunnel-Grinder","{2}{R}","Legendary Artifact","When Brass's Tunnel-Grinder enters, discard any number of cards, then draw that many cards plus one.\nAt the beginning of your end step, if you descended this turn, put a bore counter on Brass's Tunnel-Grinder. Then if there are three or more bore counters on it, remove those counters and transform it. (You descended if a permanent card was put into your graveyard from anywhere.)","",["Transform","Discover"]],
    ["Tecutlan, the Searing Rift","","Legendary Land — Cave","(Transforms from Brass's Tunnel-Grinder.)\n{T}: Add {R}.\nWhenever you cast a permanent spell using mana produced by Tecutlan, discover X, where X is that spell's mana value.","",["Transform","Discover"]]],
  ['modal_dfc', ["Kazuul's Fury","{2}{R}","Instant","As an additional cost to cast this spell, sacrifice a creature.\nKazuul's Fury deals damage equal to the sacrificed creature's power to any target.","",[]],
    ["Kazuul's Cliffs","","Land","This land enters tapped.\n{T}: Add {R}.","",[]]],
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
  ['Crackle', '{X}{R}', 'Sorcery', 'Crackle deals X damage to each opponent.'], ['Wyrm', '{4}{R}', 'Legendary Creature — Dragon', 'Flying', '4/4', ['Flying']], ['Gob', '{R}', 'Creature — Goblin', '', '1/1'], ['Cinder', '{R}', 'Instant', 'Cinder deals 1 damage to any target.'], ['Wane', '{1}{B}', 'Sorcery', 'Target creature gets -2/-2 until end of turn.'],
  ['Edict', '{B}', 'Sorcery', 'Target player sacrifices a creature.'], ['Toss', '{B}', 'Sorcery', 'Target player discards a card.'],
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
  for (const n of Object.keys(WIDEN8_SCRIPTS)) assert.ok(all.some((r) => r.split(' // ').includes(n)), `${n} is tested here`);
});
const answerAll = (x, f = (c) => c.options.slice(0, Math.max(1, c.min)).map((o) => o.value)) => { for (let i = 0; i < 12 && x.g.choices.length; i++) x.say(...f(x.g.choices[0])); };

// a scry answered: everything stays on top
const scried = (x, p) => { const pk = x.g.playerById(p.id).peek; if (pk) { x.g.act(p.id, { type: 'peekDone', top: pk.uids || pk.cards }); x.s(); } return !!pk; };
const myTurn = (x, p) => { do nextTurn(x); while (x.g.turn.active !== p.id); step(x, 'main1'); };

test('every one of them runs fully', () => {
  const all = [...REAL.map((r) => r[0]), ...TWO.map(([, f, k]) => `${f[0]} // ${k[0]}`)];
  for (const n of all) assert.equal(scriptStatus(db.named(n)), 'full', n);
  for (const n of Object.keys(WIDEN8_SCRIPTS)) assert.ok(all.some((r) => r.split(' // ').includes(n)), `${n} is tested here`);
});

// ---- mana, lands and casting ----
test('Vedalken Orrery: anything at any time', () => {
  const x = start(['Vedalken Orrery']), { a, b } = x, u = x.toHand(x.g, b.id, 'Giant'); assert.equal(face(x, b, u).now, false); x.on(b, 'Vedalken Orrery'); assert.equal(face(x, b, u).now, true);
  act(x, b, { type: 'cast', uid: u }); assert.equal(field(x, b, 'Giant').length, 1); assert.ok(a);
});
test('Insidious Roots: token mana; one Plant for a batch of leaving cards', () => {
  const x = start(['Insidious Roots', "Patriarch's Bidding"]), { a } = x; x.on(a, 'Insidious Roots'); x.play(a, 'Squad'); assert.ok(manaOf(x, toks(x, 'Soldier')[0].uid).includes('U'));
  x.dead(a, 'Bear'); x.dead(a, 'Bear'); x.dead(a, 'Bolt'); x.play(a, "Patriarch's Bidding"); answerAll(x, (c) => [c.options.find((o) => o.value === 'Bear')?.value ?? c.options[0].value]);
  assert.equal(field(x, a, 'Bear').length, 2); assert.equal(toks(x, 'Plant').length, 1); assert.deepEqual(pt(x, toks(x, 'Plant')[0].uid), [1, 2]);
});
test('Rites of Flourishing: a card and a land more, for everyone', () => {
  const x = start(['Rites of Flourishing']), { a, b } = x; x.on(a, 'Rites of Flourishing'); const h = hand(x, b); nextTurn(x); step(x, 'main1'); assert.equal(hand(x, b), h + 2);
  for (let i = 0; i < 2; i++) land(x, b, x.toHand(x.g, b.id, 'Isle')); assert.throws(() => land(x, b, x.toHand(x.g, b.id, 'Isle'))); assert.equal(field(x, b, 'Isle').length, 2);
});
test('Twitching Doll: a nest counter with each mana; a Spider for each counter', () => {
  const x = start(['Twitching Doll'], { lands: 0 }), { a } = x, d = x.on(a, 'Twitching Doll'); x.o(d).summoningSick = false;
  act(x, a, { type: 'tap', uid: d, mana: 'G' }); assert.equal(x.o(d).counters.nest, 1); act(x, a, { type: 'tap', uid: d }); assert.ok(!x.o(d).counters.nest); assert.deepEqual(pool(x, a), {});
  x.play(a, 'Bear'); assert.equal(x.o(d).counters.nest, 1); assert.ok(x.o(d).tapped); // paid for by itself
  x.o(d).tapped = false; x.o(d).counters['+1/+1'] = 1; use(x, a, d, /Spider/); assert.equal(toks(x, 'Spider').length, 2); assert.ok(has(x, toks(x, 'Spider')[0].uid, 'reach'));
});
test('The Grey Havens: the colours of the legendary dead', () => {
  const x = start(['The Grey Havens']), { a } = x, l = x.on(a, 'The Grey Havens'); assert.ok(scried(x, a)); assert.deepEqual([...new Set(manaOf(x, l))], ['C']);
  x.dead(a, 'Bear'); assert.deepEqual([...new Set(manaOf(x, l))], ['C']); x.dead(a, 'Hero'); assert.deepEqual([...new Set(manaOf(x, l))].sort(), ['C', 'W']);
});
test('Fomori Vault: the best of as many cards as you have artifacts', () => {
  const x = start(['Fomori Vault']), { a } = x, v = x.on(a, 'Fomori Vault'); x.on(a, 'Rock'); x.on(a, 'Rock'); stack(x, a, 'Giant', 'Bolt', 'Rex'); const d = x.toHand(x.g, a.id, 'Isle'), n = x.mine(a, 'library').length; x.o(v).tapped = false;
  use(x, a, v, /top X/, { discard: d }); assert.deepEqual(x.g.choices[0].options.map((o) => o.label), ['Giant', 'Bolt']); x.say(x.g.choices[0].options[1].value); assert.ok(cardIn(x, a, 'hand', 'Bolt')); assert.equal(x.g.cardName(x.o(x.mine(a, 'library')[0])), 'Rex'); assert.equal(x.mine(a, 'library').length, n - 1);
});
test('Horizon Explorer: untapped lands, a Lander for an attack', () => {
  const x = start(['Horizon Explorer', 'Fomori Vault', 'The Grey Havens', "Kazuul's Fury // Kazuul's Cliffs"]), { a, b } = x, h = x.on(a, 'Horizon Explorer'), u = x.toHand(x.g, a.id, "Kazuul's Fury");
  land(x, a, u, { face: 1 }); assert.ok(!x.o(field(x, a, "Kazuul's Cliffs")[0]).tapped); // it would come in tapped const p = x.on(a, 'Bear'); x.attack(a, [h, p], b); assert.equal(toks(x, 'Lander').length, 1);
});
test('Case of the Locked Hothouse: solved at seven lands, then the top of the library', () => {
  const x = start(['Case of the Locked Hothouse'], { lands: 6 }), { a } = x, k = x.on(a, 'Case of the Locked Hothouse'); for (const n of ['Isle', 'Bog']) land(x, a, x.toHand(x.g, a.id, n)); for (const n of ['Isle', 'Bog']) kill(x, a, field(x, a, n)[0]); // a land more a turn
  nextTurn(x); assert.ok(!x.o(k).solved); x.on(a, 'Isle'); myTurn(x, a); assert.ok(!x.o(k).solved); stack(x, a, 'Bear', 'Bolt', 'Isle'); assert.ok(!face(x, a, x.mine(a, 'library')[0]));
  myTurn(x, a); assert.ok(x.o(k).solved); stack(x, a, 'Bear', 'Bolt'); const u = x.mine(a, 'library')[0]; assert.ok(face(x, a, u).ok); act(x, a, { type: 'cast', uid: u }); assert.equal(field(x, a, 'Bear').length, 1);
  assert.ok(!face(x, a, x.mine(a, 'library')[0]));
  act(x, a, { type: 'move', uid: cardIn(x, a, 'graveyard', 'Isle'), to: 'library' }); stack(x, a, 'Isle'); // the others may all have been drawn
  land(x, a, x.mine(a, 'library')[0]); assert.equal(field(x, a, 'Isle').length, 2);
});
test('Cultivator Colossus: lands from hand, a card for each', () => {
  const x = start(['Cultivator Colossus']), { a } = x; for (const u of [...x.mine(a, 'hand')]) act(x, a, { type: 'move', uid: u, to: 'library' }); const [p, q] = [x.toHand(x.g, a.id, 'Isle'), x.toHand(x.g, a.id, 'Bog')]; stack(x, a, 'Bolt', 'Bolt');
  const c = x.on(a, 'Cultivator Colossus'); assert.deepEqual(pt(x, c), [8, 8]); x.say(p); x.say(q); assert.equal(x.g.choices.length, 0); assert.deepEqual(pt(x, c), [10, 10]); assert.ok(x.o(field(x, a, 'Isle')[0]).tapped); assert.deepEqual(names(x, a, 'hand').sort(), ['Bolt', 'Bolt']);
});
test('Planar Genesis: a land onto the battlefield, or a card in hand', () => {
  const x = start(['Planar Genesis']), { a } = x; stack(x, a, 'Isle', 'Giant', 'Bolt', 'Rock', 'Rex'); x.play(a, 'Planar Genesis'); x.say(x.g.choices[0].options[0].value); assert.ok(x.o(field(x, a, 'Isle')[0]).tapped); assert.equal(x.g.cardName(x.o(x.mine(a, 'library')[0])), 'Rex'); assert.equal(x.g.choices.length, 0);
  stack(x, a, 'Isle', 'Giant', 'Bolt', 'Rock', 'Rex'); x.play(a, 'Planar Genesis'); x.say(); x.say(x.g.choices[0].options.find((o) => o.label === 'Giant').value); assert.ok(cardIn(x, a, 'hand', 'Giant')); assert.equal(x.g.cardName(x.o(x.mine(a, 'library')[0])), 'Rex');
  stack(x, a, 'Giant', 'Bolt', 'Rock', 'Study', 'Rex'); x.play(a, 'Planar Genesis'); assert.equal(x.g.choices[0].min, 1); x.say(x.g.choices[0].options[1].value); assert.ok(cardIn(x, a, 'hand', 'Bolt'));
});
test('Morophon: five colours off the chosen type, and +1/+1', () => {
  const x = start(['Morophon, the Boundless'], { lands: 0 }), { a } = x, u = x.toHand(x.g, a.id, 'Bear'), h = x.toHand(x.g, a.id, 'Hero'), g = x.toHand(x.g, a.id, 'Giant'), m = x.on(a, 'Morophon, the Boundless'); x.o(m).chosenType = 'Bear';
  assert.ok(face(x, a, u).ok); assert.ok(!face(x, a, g).ok); act(x, a, { type: 'cast', uid: u }); assert.deepEqual(pt(x, field(x, a, 'Bear')[0]), [3, 3]); assert.deepEqual(pt(x, m), [6, 6]);
  x.o(m).chosenType = 'Human'; for (let i = 0; i < 1; i++) x.on(a, 'Isle'); assert.ok(face(x, a, h).ok); x.o(m).chosenType = 'Giant'; assert.ok(!face(x, a, g).ok); // {4} is still to pay
});
test('Morophon asks for the type as it is cast', () => {
  const x = start(['Morophon, the Boundless']), { a } = x; x.play(a, 'Morophon, the Boundless', { chosenType: 'Bear' }); answerAll(x); assert.ok(x.o(field(x, a, 'Morophon, the Boundless')[0]).chosenType);
});
test('Void Winnower: nothing even for them', () => {
  const x = start(['Void Winnower', 'Crackle', 'Free Lunch']), { a, b } = x; x.on(b, 'Void Winnower'); const [bear, rock, hero, free, crackle] = ['Bear', 'Rock', 'Hero', 'Free Lunch', 'Crackle'].map((n) => x.toHand(x.g, a.id, n));
  assert.ok(face(x, a, bear).now); assert.ok(!face(x, a, hero).now && !face(x, a, free).now); assert.ok(face(x, a, rock).now); stops(x, () => act(x, a, { type: 'cast', uid: hero }), /odd mana value/);
  assert.ok(face(x, a, crackle).now); stops(x, () => act(x, a, { type: 'cast', uid: crackle, x: 3 }), /odd mana value/); act(x, a, { type: 'cast', uid: crackle, x: 2 });
  const [even, odd] = [x.on(a, 'Golem'), x.on(a, 'Bear')], w = x.on(b, 'Giant'); nextTurn(x); x.attack(b, [w], a); stops(x, () => { while (x.g.turn.step !== 'blockers') { x.g.act(b.id, { type: 'nextStep' }); x.s(); } x.g.act(a.id, { type: 'block', uid: even, attacker: w }); }, /even mana/); x.g.act(a.id, { type: 'block', uid: odd, attacker: w });
  assert.ok(face(x, b, x.toHand(x.g, b.id, 'Hero')).ok);
});

// ---- creatures ----
test('Miirym: a second Dragon, never legendary', () => {
  const x = start(['Miirym, Sentinel Wyrm', 'Wyrm']), { a } = x; x.on(a, 'Miirym, Sentinel Wyrm'); x.on(a, 'Wyrm'); assert.equal(field(x, a, 'Wyrm').length, 2); assert.doesNotMatch(x.ch(toks(x, 'Wyrm')[0].uid).type, /Legendary/); x.on(a, 'Bear'); assert.equal(field(x, a, 'Bear').length, 1);
});
test('Meren: experience for the dead, and a card back by it', () => {
  const x = start(['Meren of Clan Nel Toth']), { a } = x; x.on(a, 'Meren of Clan Nel Toth'); kill(x, a, x.on(a, 'Bear')); assert.equal(x.g.playerById(a.id).counters.experience, 1); step(x, 'end'); assert.equal(field(x, a, 'Bear').length, 1);
  const y = start(['Meren of Clan Nel Toth']); y.on(y.a, 'Meren of Clan Nel Toth'); y.dead(y.a, 'Giant'); step(y, 'end'); assert.equal(field(y, y.a, 'Giant').length, 0); assert.ok(cardIn(y, y.a, 'hand', 'Giant'));
});
test('Mazirek: any player’s sacrifice grows your side', () => {
  const x = start(['Mazirek, Kraul Death Priest', 'Edict', 'Hoard']), { a, b } = x, m = x.on(a, 'Mazirek, Kraul Death Priest'), u = x.on(a, 'Bear'); x.on(b, 'Bear'); x.play(a, 'Edict', { targets: [b.id] }); assert.deepEqual([x.plus(m), x.plus(u)], [1, 1]);
  x.play(a, 'Hoard'); act(x, a, { type: 'tap', uid: toks(x, 'Treasure')[0].uid, mana: 'G' }); assert.equal(x.plus(u), 2); kill(x, a, x.on(a, 'Rock')); assert.equal(x.plus(u), 2);
});
test('Myrel: quiet on your turn, Soldiers for Soldiers', () => {
  const x = start(['Myrel, Shield of Argive']), { a, b } = x, m = x.on(a, 'Myrel, Shield of Argive'), z = x.toHand(x.g, b.id, 'Zap'), p = x.on(b, 'Pinger'); x.o(p).summoningSick = false; x.play(a, 'Squad');
  assert.equal(face(x, b, z).now, false); assert.throws(() => use(x, b, p, /Draw/)); x.attack(a, [m], b); assert.equal(toks(x, 'Soldier').length, 5); assert.match(x.ch(toks(x, 'Soldier').at(-1).uid).type, /Artifact/);
  nextTurn(x); step(x, 'main1'); assert.ok(face(x, b, z).now); use(x, b, p, /Draw/);
});
test('Archfiend of Depravity: two creatures each, at their own end steps', () => {
  const x = start(['Archfiend of Depravity']), { a, b } = x; x.on(b, 'Archfiend of Depravity'); const us = ['Bear', 'Giant', 'Rex', 'Knight'].map((n) => x.on(a, n)); x.on(a, 'Rock');
  step(x, 'end'); assert.equal(x.g.choices[0].pid, a.id); x.say(us[1], us[2]); assert.deepEqual(us.map((u) => x.o(u)?.zone === 'battlefield'), [false, true, true, false]); assert.equal(field(x, a, 'Rock').length, 1);
  for (let i = 0; i < 3; i++) x.on(b, 'Bear'); nextTurn(x); step(x, 'end'); assert.equal(field(x, b, 'Bear').length, 3);
});
test('Monastery Mentor: a Monk for a noncreature spell, all with prowess', () => {
  const x = start(['Monastery Mentor']), { a } = x, m = x.on(a, 'Monastery Mentor'); x.play(a, 'Mend'); answerAll(x); assert.equal(toks(x, 'Monk').length, 1); assert.deepEqual(pt(x, m), [3, 3]); x.play(a, 'Mend'); answerAll(x); assert.equal(toks(x, 'Monk').length, 2); assert.deepEqual(toks(x, 'Monk').map((t) => pt(x, t.uid)[0]).sort(), [1, 2]); x.play(a, 'Bear'); assert.equal(toks(x, 'Monk').length, 2);
});
test('Ulamog, the Defiler: half a library, counters by it, a ward, annihilator', () => {
  const x = start(['Ulamog, the Defiler'], { lands: 10 }), { a, b } = x, z = x.toHand(x.g, b.id, 'Zap'); x.on(b, 'Bear'); const n = x.mine(b, 'library').length; // these two first: all of them can be in the half that goes
  stack(x, b, 'Giant'); x.play(a, 'Ulamog, the Defiler'); assert.equal(x.mine(b, 'library').length, Math.floor(n / 2));
  const [u] = field(x, a, 'Ulamog, the Defiler'), most = Math.max(...x.g.zones.exile.map((v) => ({ Giant: 5, Rex: 4, Oak: 5, Walker: 4, 'Ulamog, the Defiler': 10 })[x.g.cardName(x.o(v))] || 0)); assert.equal(x.plus(u), most); assert.ok(most >= 5);
  act(x, b, { type: 'cast', uid: z, targets: [u] }); x.say('pay'); const c = x.g.choices[0]; assert.equal(c.min, 2); x.say(...c.options.slice(0, 2).map((o) => o.value)); assert.equal(x.o(u).damage, 3);
  x.o(u).counters['+1/+1'] = 3; x.o(u).summoningSick = false; const f = x.g.zones.battlefield.filter((v) => x.o(v).controller === b.id).length; x.attack(a, [u], b); answerAll(x); assert.equal(x.g.zones.battlefield.filter((v) => x.o(v).controller === b.id).length, f - 3);
});
test('World Shaper: three milled, and the lands back', () => {
  const x = start(['World Shaper']), { a, b } = x, w = x.on(a, 'World Shaper'); stack(x, a, 'Isle', 'Bolt', 'Bog'); x.attack(a, [w], b); answerAll(x); assert.ok(cardIn(x, a, 'graveyard', 'Bog')); kill(x, a, w); assert.ok(x.o(field(x, a, 'Isle')[0]).tapped && x.o(field(x, a, 'Bog')[0]).tapped);
});
test('Phelia: gone until the end step, and bigger if it is yours', () => {
  const x = start(['Phelia, Exuberant Shepherd']), { a, b } = x, p = x.on(a, 'Phelia, Exuberant Shepherd'), h = x.on(a, 'Hero'), was = life(x, a); x.attack(a, [p], b); x.say(h); assert.equal(field(x, a, 'Hero').length, 0); x.hit(); step(x, 'end'); x.s(); assert.equal(field(x, a, 'Hero').length, 1); assert.equal(x.plus(p), 1); assert.equal(life(x, a), was + 1);
  const y = start(['Phelia, Exuberant Shepherd']), q = y.on(y.a, 'Phelia, Exuberant Shepherd'), g = y.on(y.b, 'Giant'); y.attack(y.a, [q], y.b); y.say(g); y.hit(); step(y, 'end'); y.s(); assert.equal(field(y, y.b, 'Giant').length, 1); assert.equal(y.plus(q), 0);
});
test('Dour Port-Mage: a card when they leave alive', () => {
  const x = start(['Dour Port-Mage']), { a } = x, d = x.on(a, 'Dour Port-Mage'), u = x.on(a, 'Bear'); x.o(d).summoningSick = false; let h = hand(x, a); use(x, a, d, /Return another/, { targets: [u] }); assert.equal(hand(x, a), h + 2);
  const v = x.on(a, 'Bear'); h = hand(x, a); kill(x, a, v); assert.equal(hand(x, a), h); x.play(a, 'Squad'); h = hand(x, a); x.o(d).tapped = false; use(x, a, d, /Return another/, { targets: [toks(x, 'Soldier')[0].uid] }); assert.equal(hand(x, a), h + 1);
});
test('Rumor Gatherer: scry, then a card', () => {
  const x = start(['Rumor Gatherer']), { a } = x; x.on(a, 'Rumor Gatherer'); const h = hand(x, a); x.on(a, 'Bear'); assert.ok(scried(x, a)); assert.equal(hand(x, a), h); x.on(a, 'Bear'); assert.ok(!scried(x, a)); assert.equal(hand(x, a), h + 1); x.on(a, 'Bear'); assert.ok(scried(x, a));
});
test('Creeping Bloodsucker: a life from each of them', () => {
  const x = start(['Creeping Bloodsucker'], { n: 3 }), { a, b } = x; x.on(a, 'Creeping Bloodsucker'); const [la, lb] = [life(x, a), life(x, b)]; for (let i = 0; i < 3; i++) nextTurn(x); step(x, 'main1'); assert.deepEqual([life(x, a), life(x, b)], [la + 2, lb - 1]);
});
test('Malcolm: loots, and casts the fourth free', () => {
  const x = start(['Malcolm, Alluring Scoundrel']), { a, b } = x, m = x.on(a, 'Malcolm, Alluring Scoundrel'); const r = x.toHand(x.g, a.id, 'Giant'); x.fight(a, [m], b); assert.equal(x.o(m).counters.chorus, 1); x.say(r); assert.equal(x.g.choices.length, 0); assert.ok(cardIn(x, a, 'graveyard', 'Giant'));
  nextTurn(x); nextTurn(x); x.o(m).counters.chorus = 3; const q = x.toHand(x.g, a.id, 'Giant'); x.fight(a, [m], b); x.say(q); x.say(x.g.choices[0].options[0].value); assert.equal(field(x, a, 'Giant').length, 1);
});
test('Unstoppable Slasher: half a life; back stunned unless it had counters', () => {
  const x = start(['Unstoppable Slasher']), { a, b } = x, u = x.on(a, 'Unstoppable Slasher'), was = life(x, b); x.fight(a, [u], b); assert.equal(life(x, b), was - 2 - Math.ceil((was - 2) / 2));
  kill(x, a, u); const [v] = field(x, a, 'Unstoppable Slasher'); assert.ok(x.o(v).tapped); assert.equal(x.o(v).counters.stun, 2); kill(x, a, v); assert.equal(field(x, a, 'Unstoppable Slasher').length, 0);
});
test('Ashling: red mana stays; loot, burn, mana', () => {
  const x = start(['Ashling, Flame Dancer']), { a, b } = x; x.on(a, 'Ashling, Flame Dancer'); const foe = x.on(b, 'Giant'), mine = x.on(a, 'Bear'), was = life(x, b), h = hand(x, a);
  x.play(a, 'Mend'); answerAll(x); assert.equal(hand(x, a), h); assert.equal(life(x, b), was); x.play(a, 'Mend'); answerAll(x); assert.equal(life(x, b), was - 2); assert.equal(x.o(foe).damage, 2); assert.equal(x.o(mine).damage || 0, 0);
  x.play(a, 'Mend'); answerAll(x); assert.deepEqual(pool(x, a), { R: 4 }); assert.equal(life(x, b), was - 2); act(x, a, { type: 'nextStep' }); assert.notEqual(x.g.turn.step, 'main1'); assert.deepEqual(pool(x, a), { R: 4 });
});
test('Goblin Welder: an artifact for the dead one of the same player', () => {
  const x = start(['Goblin Welder']), { a, b } = x, w = x.on(a, 'Goblin Welder'), r = x.on(b, 'Rock'), mine = x.on(a, 'Rock'); x.o(w).summoningSick = false; const g = x.dead(b, 'Golem');
  assert.throws(() => use(x, a, w, /Choose target/, { targets: [mine, g] })); use(x, a, w, /Choose target/, { targets: [r, g] }); assert.equal(field(x, b, 'Golem').length, 1); assert.equal(field(x, b, 'Rock').length, 0); assert.equal(field(x, a, 'Rock').length, 1);
});
test('Consuming Aberration: grinds to a land with each spell', () => {
  const x = start(['Consuming Aberration']), { a, b } = x, d0 = x.dead(b, 'Bear'), c = x.on(a, 'Consuming Aberration'), n = x.mine(b, 'graveyard').length; stack(x, b, 'Bolt', 'Giant', 'Isle', 'Rex'); x.play(a, 'Rock'); assert.equal(x.mine(b, 'graveyard').length, n + 3); assert.deepEqual(pt(x, c), [n + 3, n + 3]); assert.equal(x.g.cardName(x.o(x.mine(b, 'library')[0])), 'Rex');
});
test('Alesha: grows, and brings back what is no bigger', () => {
  const x = start(['Alesha, Who Laughs at Fate']), { a, b } = x, s = x.on(a, 'Alesha, Who Laughs at Fate'); x.dead(a, 'Giant'); const u = x.dead(a, 'Bear'); x.fight(a, [s], b); assert.equal(x.plus(s), 1); step(x, 'end'); answerAll(x, () => [u]); assert.equal(field(x, a, 'Bear').length, 1); assert.equal(field(x, a, 'Giant').length, 0);
  nextTurn(x); nextTurn(x); x.dead(a, 'Bear'); step(x, 'end'); assert.equal(field(x, a, 'Bear').length, 1); // no attack this turn
});
test('Felidar Guardian: a permanent blinked', () => {
  const x = start(['Felidar Guardian']), { a } = x, h = x.on(a, 'Hero'), was = life(x, a); x.on(a, 'Felidar Guardian'); for (let i = 0; i < 3 && x.g.choices.length; i++) x.say(x.g.choices[0].options.find((o) => o.value === h || o.value === 'yes')?.value ?? x.g.choices[0].options[0].value); assert.equal(life(x, a), was + 1); assert.ok(!field(x, a, 'Hero').includes(h));
});

// ---- Equipment and Auras ----
test('Caduceus: lifelink; from thirty life, a giant that can’t be hurt', () => {
  const x = start(['Caduceus, Staff of Hermes']), { a, b } = x, c = x.on(a, 'Caduceus, Staff of Hermes'), u = x.on(a, 'Bear'), foe = x.on(b, 'Giant'); use(x, a, c, /Equip/, { targets: [u] }); assert.ok(has(x, u, 'lifelink') && !has(x, u, 'indestructible')); assert.deepEqual(pt(x, u), [2, 2]);
  x.g.playerById(a.id).life = 30; assert.deepEqual(pt(x, u), [7, 7]); assert.ok(has(x, u, 'indestructible')); x.play(b, 'Zap', { targets: [u] }); assert.equal(x.o(u).damage || 0, 0); x.fight(a, [u], b, [[foe, u]]); assert.equal(x.o(u).damage || 0, 0); assert.equal(life(x, a), 37);
});
test('Lizard Blades: double strike, its own or lent', () => {
  const x = start(['Lizard Blades']), { a } = x, l = x.on(a, 'Lizard Blades'), u = x.on(a, 'Bear'); assert.ok(has(x, l, 'double strike')); use(x, a, l, /attach it/, { targets: [u] }); assert.ok(has(x, u, 'double strike')); assert.ok(!x.ch(l).creature);
});
test('Sting: untapped each combat, first against Goblins', () => {
  const x = start(['Sting, the Glinting Dagger', 'Gob']), { a, b } = x, s = x.on(a, 'Sting, the Glinting Dagger'), u = x.on(a, 'Knight'), g = x.on(b, 'Gob'); use(x, a, s, /Equip/, { targets: [u] }); assert.deepEqual(pt(x, u), [3, 3]); assert.ok(has(x, u, 'haste') && !has(x, u, 'first strike'));
  x.o(u).tapped = true; step(x, 'beginCombat'); assert.ok(!x.o(u).tapped); x.attack(a, [u], b, [[g, u]]); x.hit(); assert.equal(x.o(u).damage || 0, 0); assert.equal(field(x, b, 'Gob').length, 0);
  nextTurn(x); const k = x.on(b, 'Knight'); nextTurn(x); x.attack(a, [u], b, [[k, u]]); x.hit(); assert.equal(x.o(u).damage, 2);
});
test('Eldrazi Conscription: ten more, and annihilator', () => {
  const x = start(['Eldrazi Conscription'], { lands: 8 }), { a, b } = x, u = x.on(a, 'Bear'); for (let i = 0; i < 3; i++) x.on(b, 'Rock'); x.play(a, 'Eldrazi Conscription', { targets: [u] }); assert.deepEqual(pt(x, u), [12, 12]); assert.ok(has(x, u, 'trample'));
  const f = x.g.zones.battlefield.filter((v) => x.o(v).controller === b.id).length; x.attack(a, [u], b); assert.equal(x.g.choices[0].min, 2); answerAll(x); assert.equal(x.g.zones.battlefield.filter((v) => x.o(v).controller === b.id).length, f - 2);
});

// ---- enchantments ----
test('Frostcliff Siege: cards, or trampling haste', () => {
  const x = start(['Frostcliff Siege']), { a, b } = x, u = x.on(a, 'Bear'); x.play(a, 'Frostcliff Siege'); x.say(x.g.choices[0].options.find((o) => /Temur/.test(o.label)).value); assert.deepEqual(pt(x, u), [3, 2]); assert.ok(has(x, u, 'haste') && has(x, u, 'trample'));
  const y = start(['Frostcliff Siege']), [p, q] = [y.on(y.a, 'Bear'), y.on(y.a, 'Bear')]; y.play(y.a, 'Frostcliff Siege'); y.say(y.g.choices[0].options.find((o) => /Jeskai/.test(o.label)).value); assert.deepEqual(pt(y, p), [2, 2]); const h = hand(y, y.a); y.fight(y.a, [p, q], y.b); assert.equal(hand(y, y.a), h + 1); assert.ok(b);
});
test('Tortured Existence: a creature card for another', () => {
  const x = start(['Tortured Existence']), { a } = x, t = x.on(a, 'Tortured Existence'), g = x.dead(a, 'Giant'), [r, u] = [x.toHand(x.g, a.id, 'Rock'), x.toHand(x.g, a.id, 'Bear')]; assert.throws(() => use(x, a, t, /Return/, { discard: r, targets: [g] })); use(x, a, t, /Return/, { discard: u, targets: [g] }); assert.ok(cardIn(x, a, 'hand', 'Giant') && cardIn(x, a, 'graveyard', 'Bear'));
});
test("Artist's Talent: loot; cheaper; two more damage", () => {
  const x = start(["Artist's Talent", 'Cinder']), { a, b } = x, t = x.on(a, "Artist's Talent"), h = hand(x, a); x.play(a, 'Mend'); answerAll(x); answerAll(x); assert.equal(hand(x, a), h);
  const rock = x.toHand(x.g, a.id, 'Rock'); assert.equal(face(x, a, rock).cost, '{1}'); use(x, a, t, /Level 2/); assert.notEqual(face(x, a, rock).cost, '{1}'); for (const u of field(x, a, 'Rainbow')) x.o(u).tapped = false; use(x, a, t, /Level 3/); for (const u of field(x, a, 'Rainbow')) x.o(u).tapped = false;
  const was = life(x, b), foe = x.on(b, 'Giant'); x.play(a, 'Cinder', { targets: [b.id] }); answerAll(x, () => []); assert.equal(life(x, b), was - 3); x.play(a, 'Cinder', { targets: [foe] }); answerAll(x, () => []); assert.equal(x.o(foe).damage, 3);
  const own = x.on(a, 'Oak'); x.play(a, 'Cinder', { targets: [own] }); answerAll(x, () => []); assert.equal(x.o(own).damage, 1); const u = x.on(a, 'Bear'); const lb = life(x, b); x.fight(a, [u], b); assert.equal(life(x, b), lb - 2);
});
test('Renewed Solidarity: the type’s new tokens again', () => {
  const x = start(['Renewed Solidarity']), { a } = x; x.play(a, 'Squad'); nextTurn(x); nextTurn(x); step(x, 'main1'); const r = x.on(a, 'Renewed Solidarity'); x.o(r).chosenType = 'Soldier'; assert.deepEqual(pt(x, toks(x, 'Soldier')[0].uid), [2, 1]); x.play(a, 'Squad'); assert.equal(toks(x, 'Soldier').length, 4); step(x, 'end'); assert.equal(toks(x, 'Soldier').length, 6);
});
test("Teval's Judgment: one of three for each batch, never the same twice a turn", () => {
  const x = start(["Teval's Judgment"]), { a } = x; x.on(a, "Teval's Judgment"); const [p, q, r, s] = ['Bear', 'Bolt', 'Rock', 'Bear'].map((n) => x.dead(a, n)), out = (u) => { act(x, a, { type: 'move', uid: u, to: 'exile' }); };
  out(p); assert.equal(x.g.choices[0].options.length, 3); x.say(x.g.choices[0].options.find((o) => /Treasure/.test(o.label)).value); assert.equal(toks(x, 'Treasure').length, 1); out(q); assert.equal(x.g.choices[0].options.length, 2); x.say(x.g.choices[0].options.find((o) => /Zombie/.test(o.label)).value); assert.deepEqual(pt(x, toks(x, 'Zombie Druid')[0].uid), [2, 2]);
  const h = hand(x, a); out(r); assert.equal(hand(x, a), h + 1); out(s); assert.equal(x.g.choices.length, 0); assert.equal(hand(x, a), h + 1);
});
test("Smuggler's Share: a share of what they did", () => {
  const x = start(["Smuggler's Share"]), { a, b } = x; x.on(a, "Smuggler's Share"); let h = hand(x, a); nextTurn(x); assert.equal(hand(x, a), h); for (const t of toks(x, 'Treasure')) kill(x, a, t.uid); step(x, 'main1'); x.play(b, 'Study'); x.on(b, 'Isle'); x.on(b, 'Isle'); h = hand(x, a); step(x, 'end'); assert.equal(hand(x, a), h + 1); assert.equal(toks(x, 'Treasure').length, 1);
});

// ---- instants and sorceries ----
test('Rebuff the Wicked: only what aims at your permanents', () => {
  const x = start(['Rebuff the Wicked']), { a, b } = x, u = x.on(b, 'Bear'), r = x.toHand(x.g, b.id, 'Rebuff the Wicked'); const p = put(x, a, 'Bolt', { targets: [b.id] }); assert.throws(() => x.g.act(b.id, { type: 'cast', uid: r, targets: [p] })); x.s();
  const q = put(x, a, 'Bolt', { targets: [u] }); x.g.act(b.id, { type: 'cast', uid: r, targets: [q] }); x.s(); assert.equal(field(x, b, 'Bear').length, 1); assert.equal(x.o(u).damage || 0, 0);
});
test('Final Fortune: one more turn, and then the end', () => {
  const x = start(['Final Fortune']), { a, b } = x; x.play(a, 'Final Fortune'); nextTurn(x); assert.ok(!x.g.playerById(a.id).lost); assert.equal(x.g.turn.active, a.id); step(x, 'main1'); assert.ok(!x.g.playerById(a.id).lost); step(x, 'end'); assert.ok(x.g.playerById(a.id).lost); assert.ok(!x.g.playerById(b.id).lost);
});
test('Stubborn Denial: {1}, or nothing helps', () => {
  const x = start(['Stubborn Denial']), { a, b } = x; const d = x.toHand(x.g, b.id, 'Stubborn Denial'), was = life(x, a); let p = put(x, a, 'Mend'); x.g.act(b.id, { type: 'cast', uid: d, targets: [p] }); x.s(); x.say('pay'); assert.equal(life(x, a), was + 3);
  x.on(b, 'Rex'); const e = x.toHand(x.g, b.id, 'Stubborn Denial'); p = put(x, a, 'Mend'); x.g.act(b.id, { type: 'cast', uid: e, targets: [p] }); x.s(); assert.equal(x.g.choices.length, 0); assert.equal(life(x, a), was + 3);
});
test('Temur Battle Rage: twice, and through with a big one', () => {
  const x = start(['Temur Battle Rage']), { a } = x, u = x.on(a, 'Bear'); x.play(a, 'Temur Battle Rage', { targets: [u] }); assert.ok(has(x, u, 'double strike') && !has(x, u, 'trample')); x.on(a, 'Rex'); x.play(a, 'Temur Battle Rage', { targets: [u] }); assert.ok(has(x, u, 'trample'));
});
test('Grab the Prize: damage unless a land went', () => {
  const x = start(['Grab the Prize']), { a, b } = x, was = life(x, b), h = hand(x, a); x.play(a, 'Grab the Prize', { discard: x.toHand(x.g, a.id, 'Isle') }); assert.equal(life(x, b), was); x.play(a, 'Grab the Prize', { discard: x.toHand(x.g, a.id, 'Bolt') }); assert.equal(life(x, b), was - 2); assert.equal(hand(x, a), h + 4);
});
test("In Garruk's Wake: theirs, not yours", () => {
  const x = start(["In Garruk's Wake", 'Walker'], { lands: 9 }), { a, b } = x; x.on(a, 'Bear'); x.on(b, 'Giant'); x.on(b, 'Walker'); x.on(b, 'Rock'); x.play(a, "In Garruk's Wake"); assert.deepEqual([field(x, a, 'Bear').length, field(x, b, 'Giant').length, field(x, b, 'Walker').length, field(x, b, 'Rock').length], [1, 0, 0, 1]);
});
test('Stitch Together: to hand, or with seven onto the battlefield', () => {
  const x = start(['Stitch Together']), { a } = x, u = x.dead(a, 'Giant'); x.play(a, 'Stitch Together', { targets: [u] }); const [v] = x.mine(a, 'hand').filter((w) => x.g.cardName(x.o(w)) === 'Giant'); assert.ok(v); act(x, a, { type: 'move', uid: v, to: 'graveyard' });
  for (const n of ['Bolt', 'Bolt', 'Rock', 'Isle', 'Mend']) x.dead(a, n); assert.equal(x.mine(a, 'graveyard').length, 7); x.play(a, 'Stitch Together', { targets: [cardIn(x, a, 'graveyard', 'Giant')] }); assert.equal(field(x, a, 'Giant').length, 1);
});
test("Patriarch's Bidding: everyone names, everything named returns", () => {
  const x = start(["Patriarch's Bidding"]), { a, b } = x; x.dead(a, 'Bear'); x.dead(a, 'Giant'); x.dead(b, 'Giant'); x.dead(b, 'Knight'); x.play(a, "Patriarch's Bidding"); assert.equal(x.g.choices[0].pid, a.id); x.say('Bear'); assert.equal(x.g.choices[0].pid, b.id); x.say('Giant');
  assert.deepEqual([field(x, a, 'Bear').length, field(x, a, 'Giant').length, field(x, b, 'Giant').length, field(x, b, 'Knight').length], [1, 1, 1, 0]);
});
test('Eerie Ultimatum: one of each name', () => {
  const x = start(['Eerie Ultimatum']), { a } = x; for (const n of ['Bear', 'Bear', 'Giant', 'Isle', 'Bolt']) x.dead(a, n); x.play(a, 'Eerie Ultimatum'); const c = x.g.choices[0]; assert.deepEqual(c.options.map((o) => o.label).sort(), ['Bear', 'Giant', 'Isle']); x.say(...c.options.map((o) => o.value)); assert.deepEqual(['Bear', 'Giant', 'Isle'].map((n) => field(x, a, n).length), [1, 1, 1]);
});
test("Orim's Chant: no spells; kicked, no attacks", () => {
  const x = start(["Orim's Chant"]), { a, b } = x, z = x.toHand(x.g, b.id, 'Zap'); x.play(a, "Orim's Chant", { targets: [b.id] }); assert.equal(face(x, b, z).now, false); const u = x.on(a, 'Bear'); x.attack(a, [u], b); nextTurn(x); step(x, 'main1'); assert.ok(face(x, b, z).now);
  const v = x.on(b, 'Bear'); x.play(a, "Orim's Chant", { targets: [b.id], kicked: true }); assert.throws(() => x.attack(b, [v], a)); assert.match(cantAttack(x.g, x.o(v), a.id), /can't attack this turn/); nextTurn(x); x.attack(a, [u], b);
});
test("Galadriel's Dismissal: one creature, or a player's all", () => {
  const x = start(["Galadriel's Dismissal"]), { a, b } = x, [p, q] = [x.on(b, 'Bear'), x.on(b, 'Giant')]; x.on(b, 'Rock'); x.play(a, "Galadriel's Dismissal", { targets: [p] }); assert.equal(x.o(p).zone, 'phased'); assert.equal(x.o(q).zone, 'battlefield'); nextTurn(x); assert.equal(x.o(p).zone, 'battlefield');
  x.play(a, "Galadriel's Dismissal", { targets: [b.id], kicked: true }); assert.deepEqual([p, q].map((u) => x.o(u).zone), ['phased', 'phased']); assert.equal(field(x, b, 'Rock').length, 1);
});
test("Smuggler's Surprise: cards, creatures, cover", () => {
  const x = start(["Smuggler's Surprise"], { lands: 12 }), { a } = x; stack(x, a, 'Bear', 'Bolt', 'Isle', 'Giant'); const s = x.toHand(x.g, a.id, "Smuggler's Surprise"); act(x, a, { type: 'cast', uid: s, modes: [0, 1] }); const c = x.g.choices[0]; assert.deepEqual(c.options.map((o) => o.label).sort(), ['Bear', 'Giant', 'Isle']); assert.equal(c.max, 2); x.say(...c.options.filter((o) => o.label !== 'Isle').map((o) => o.value));
  const d = x.g.choices[0]; assert.equal(d.max, 2); x.say(...['Bear', 'Giant'].map((n) => d.options.find((o) => o.label === n).value)); assert.deepEqual([field(x, a, 'Bear').length, field(x, a, 'Giant').length], [1, 1]);
  x.play(a, "Smuggler's Surprise", { modes: [2] }); assert.ok(has(x, field(x, a, 'Giant')[0], 'hexproof') && has(x, field(x, a, 'Giant')[0], 'indestructible') && !has(x, field(x, a, 'Bear')[0], 'hexproof'));
});
test('Parting Gust: back with a counter, or gone for a Fish', () => {
  const x = start(['Parting Gust']), { a, b } = x, u = x.on(a, 'Hero'); x.play(a, 'Parting Gust', { targets: [u] }); assert.equal(field(x, a, 'Hero').length, 0); step(x, 'end'); x.s(); assert.equal(x.plus(field(x, a, 'Hero')[0]), 1);
  const g = x.on(b, 'Giant'); x.play(a, 'Parting Gust', { targets: [g], kicked: true }); answerAll(x); assert.ok(exiled(x, 'Giant')); assert.ok(toks(x, 'Fish')[0].tapped); assert.equal(toks(x, 'Fish')[0].controller, b.id); nextTurn(x); assert.equal(field(x, b, 'Giant').length, 0);
});
test('March of Swirling Mist: blue cards pay for it', () => {
  const x = start(['March of Swirling Mist', 'Blinker'], { lands: 1 }), { a, b } = x, [p, q] = [x.on(b, 'Bear'), x.on(b, 'Giant')], m = x.toHand(x.g, a.id, 'March of Swirling Mist'), blue = x.toHand(x.g, a.id, 'Blinker'), red = x.toHand(x.g, a.id, 'Bolt'); const f = face(x, a, m); assert.equal(f.maxX, 0); assert.ok(f.help.graveyard.includes(blue) && !f.help.graveyard.includes(red)); assert.ok(f.help.maxX >= 2);
  assert.throws(() => act(x, a, { type: 'cast', uid: m, x: 2, targets: [p, q] })); assert.throws(() => act(x, a, { type: 'cast', uid: m, x: 2, targets: [p, q], delve: [red] })); act(x, a, { type: 'cast', uid: m, x: 2, targets: [p, q], delve: [blue] }); assert.deepEqual([p, q].map((u) => x.o(u).zone), ['phased', 'phased']); assert.ok(exiled(x, 'Blinker'));
});
test('Unmarked Grave: anything but a legend', () => {
  const x = start(['Unmarked Grave']), { a } = x; x.play(a, 'Unmarked Grave'); const c = x.g.choices[0]; assert.ok(!c.options.some((o) => o.label === 'Hero')); x.say(c.options.find((o) => o.label === 'Giant').value); assert.ok(cardIn(x, a, 'graveyard', 'Giant'));
});
test('Desynchronization: whatever isn’t historic goes home', () => {
  const x = start(['Desynchronization']), { a, b } = x; for (const n of ['Bear', 'Rock', 'Hero', 'Rune']) x.on(b, n); x.play(a, 'Desynchronization'); assert.deepEqual(['Bear', 'Rock', 'Hero', 'Rune', 'Rainbow'].map((n) => field(x, b, n).length), [0, 1, 1, 0, 8]);
});
test('Maddening Cacophony: eight, or half', () => {
  const x = start(['Maddening Cacophony']), { a, b } = x, n = x.mine(b, 'library').length; x.play(a, 'Maddening Cacophony'); assert.equal(x.mine(b, 'library').length, n - 8);
  const y = start(['Maddening Cacophony']); y.play(y.a, 'Maddening Cacophony', { kicked: true }); assert.equal(y.mine(y.b, 'library').length, Math.floor(n / 2)); assert.ok(b);
});
test("Urza's Ruinous Blast: needs a legend, spares them", () => {
  const x = start(["Urza's Ruinous Blast"]), { a, b } = x, u = x.toHand(x.g, a.id, "Urza's Ruinous Blast"); x.on(a, 'Bear'); assert.equal(face(x, a, u).now, false); assert.match(face(x, a, u).late, /legendary/); x.on(b, 'Hero'); assert.equal(face(x, a, u).now, false); x.on(a, 'Hero'); x.on(b, 'Rock');
  act(x, a, { type: 'cast', uid: u }); assert.deepEqual([field(x, a, 'Bear').length, field(x, b, 'Rock').length, field(x, a, 'Hero').length, field(x, b, 'Hero').length], [0, 0, 1, 1]); assert.ok(exiled(x, 'Bear')); assert.ok(field(x, a, 'Rainbow').length);
});
test('Overprotect', () => {
  const x = start(['Overprotect']), { a } = x, u = x.on(a, 'Bear'); x.play(a, 'Overprotect', { targets: [u] }); assert.deepEqual(pt(x, u), [5, 5]); assert.ok(['trample', 'hexproof', 'indestructible'].every((k) => has(x, u, k)));
});

// ---- two faces ----
test('Ojer Axonil: small red burns for four; dies into a temple, and back', () => {
  const x = start(['Ojer Axonil, Deepest Might // Temple of Power', 'Cinder']), { a, b } = x, o = x.on(a, 'Ojer Axonil, Deepest Might'), foe = x.on(b, 'Oak'); let was = life(x, b); x.play(a, 'Cinder', { targets: [b.id] }); assert.equal(life(x, b), was - 4);
  x.play(a, 'Cinder', { targets: [foe] }); assert.equal(x.o(foe).damage, 1); was = life(x, b); x.play(a, 'Leech', { targets: [b.id] }); assert.equal(life(x, b), was - 3); const u = x.on(a, 'Bear'); was = life(x, b); x.fight(a, [u], b); assert.equal(life(x, b), was - 2); step(x, 'main2');
  kill(x, a, o); const [t] = field(x, a, 'Temple of Power'); assert.ok(x.o(t).tapped); x.o(t).tapped = false; assert.ok(manaOf(x, t).includes('R')); for (const l of field(x, a, 'Rainbow')) x.o(l).tapped = false; use(x, a, t, /Transform/); assert.equal(field(x, a, 'Ojer Axonil, Deepest Might').length, 1);
});
test('Temple of Power: not without four red damage', () => {
  const x = start(['Ojer Axonil, Deepest Might // Temple of Power', 'Cinder']), { a, b } = x; kill(x, a, x.on(a, 'Ojer Axonil, Deepest Might')); const [t] = field(x, a, 'Temple of Power'); x.o(t).tapped = false; x.play(a, 'Bolt', { targets: [b.id] }); x.o(t).tapped = false; stops(x, () => use(x, a, t, /Transform/), /red sources/); x.play(a, 'Cinder', { targets: [b.id] }); x.o(t).tapped = false; for (const l of field(x, a, 'Rainbow')) x.o(l).tapped = false; use(x, a, t, /Transform/); assert.equal(field(x, a, 'Ojer Axonil, Deepest Might').length, 1);
});
test('Tergrid: what they sacrifice or discard is yours', () => {
  const x = start(["Tergrid, God of Fright // Tergrid's Lantern", 'Edict', 'Toss']), { a, b } = x; x.on(a, 'Tergrid, God of Fright'); x.on(b, 'Giant'); x.play(a, 'Edict', { targets: [b.id] }); answerAll(x); assert.equal(field(x, a, 'Giant').length, 1);
  for (const u of [...x.mine(b, 'hand')]) act(x, b, { type: 'move', uid: u, to: 'library' }); x.toHand(x.g, b.id, 'Bolt'); x.play(a, 'Toss', { targets: [b.id] }); answerAll(x); assert.ok(cardIn(x, b, 'graveyard', 'Bolt')); x.toHand(x.g, b.id, 'Isle'); x.play(a, 'Toss', { targets: [b.id] }); answerAll(x); assert.equal(field(x, a, 'Isle').length, 1);
});
test("Tergrid's Lantern: a permanent, a card, or three life", () => {
  const x = start(["Tergrid, God of Fright // Tergrid's Lantern"]), { a, b } = x; x.play(a, 'Tergrid, God of Fright', { face: 1 }); const [l] = field(x, a, "Tergrid's Lantern"); x.on(b, 'Rock'); const was = life(x, b); use(x, a, l, /Target player/, { targets: [b.id] }); assert.ok(!x.g.choices[0].options.some((o) => /Sacrifice Rainbow/.test(o.label))); x.say('life'); assert.equal(life(x, b), was - 3);
  use(x, a, l, /Untap/); assert.ok(!x.o(l).tapped); use(x, a, l, /Target player/, { targets: [b.id] }); x.say('Sacrifice Rock'); assert.equal(field(x, b, 'Rock').length, 0); assert.equal(life(x, b), was - 3); const h = hand(x, b); x.o(l).tapped = false; use(x, a, l, /Target player/, { targets: [b.id] }); x.say(x.mine(b, 'hand')[0]); assert.equal(hand(x, b), h - 1);
});
test("Brass's Tunnel-Grinder: a new hand, three bores, and a rift that discovers", () => {
  const x = start(["Brass's Tunnel-Grinder // Tecutlan, the Searing Rift"]), { a } = x, h = hand(x, a), t = x.on(a, "Brass's Tunnel-Grinder"); x.say(...x.mine(a, 'hand').slice(0, 3)); assert.equal(hand(x, a), h + 1); x.g.turn.descended = {}; step(x, 'end'); assert.ok(!x.o(t).counters.bore); nextTurn(x); nextTurn(x); step(x, 'main1');
  x.dead(a, 'Isle'); step(x, 'end'); assert.equal(x.o(t).counters.bore, 1); nextTurn(x); nextTurn(x); step(x, 'main1'); x.o(t).counters.bore = 2; x.dead(a, 'Bear'); step(x, 'end'); assert.equal(x.g.cardName(x.o(t)), 'Tecutlan, the Searing Rift'); assert.ok(!x.o(t).counters.bore); nextTurn(x); nextTurn(x); step(x, 'main1');
  assert.ok(manaOf(x, t).includes('R')); for (const z of ['hand', 'graveyard']) for (const u of [...x.mine(a, z)]) if (x.g.cardName(x.o(u)) === 'Bear') act(x, a, { type: 'move', uid: u, to: 'library', free: true }); // any drawn or thrown away on the way
  act(x, a, { type: 'tap', uid: t }); const k = x.toHand(x.g, a.id, 'Bear'); stack(x, a, 'Isle', 'Giant', 'Bear'); act(x, a, { type: 'cast', uid: k }); const c = x.g.choices[0]; assert.match(c.prompt, /Bear/); x.say(c.options[0].value); assert.equal(field(x, a, 'Bear').length, 2);
});
test("Kazuul's Fury: a creature thrown; its Cliffs come in tapped", () => {
  const x = start(["Kazuul's Fury // Kazuul's Cliffs"]), { a, b } = x, u = x.on(a, 'Giant'), was = life(x, b); x.play(a, "Kazuul's Fury", { sacrifice: u, targets: [b.id] }); assert.equal(life(x, b), was - 5); assert.equal(field(x, a, 'Giant').length, 0); land(x, a, x.toHand(x.g, a.id, "Kazuul's Fury"), { face: 1 }); assert.ok(x.o(field(x, a, "Kazuul's Cliffs")[0]).tapped);
});
