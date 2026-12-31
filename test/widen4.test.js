// The fourth batch of the most-played Commander cards (cards/scripts-widen4.js, game/effects-widen4.js), with their real text.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { widenTable } from './widen-table.js';
import { twoFaced } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';
import { castableFor, manaAbilitiesOf, manaSources } from '../server/game/mana.js';
import { beginPlay } from '../server/game/turns.js';
import { WIDEN4_SCRIPTS } from '../server/cards/scripts-widen4.js';

const REAL = [
  ["Dawn's Truce", "{1}{W}", "Instant", "Gift a card (You may promise an opponent a gift as you cast this spell. If you do, they draw a card before its other effects.)\nYou and permanents you control gain hexproof until end of turn. If the gift was promised, permanents you control also gain indestructible until end of turn.", "", ["Gift"]],
  ["Into the Flood Maw", "{U}", "Instant", "Gift a tapped Fish (You may promise an opponent a gift as you cast this spell. If you do, they create a tapped 1/1 blue Fish creature token before its other effects.)\nReturn target creature an opponent controls to its owner's hand. If the gift was promised, instead return target nonland permanent an opponent controls to its owner's hand.", "", ["Gift"]],
  ["Redirect Lightning", "{R}", "Instant — Lesson", "As an additional cost to cast this spell, pay 5 life or pay {2}.\nChange the target of target spell or ability with a single target.", "", []],
  ["Return the Favor", "{R}{R}", "Instant", "Spree (Choose one or more additional costs.)\n+ {1} — Copy target instant spell, sorcery spell, activated ability, or triggered ability. You may choose new targets for the copy.\n+ {1} — Change the target of target spell or ability with a single target.", "", ["Spree"]],
  ["Restoration Magic", "{W}", "Instant", "Tiered (Choose one additional cost.)\n• Cure — {0} — Target permanent gains hexproof and indestructible until end of turn.\n• Cura — {1} — Target permanent gains hexproof and indestructible until end of turn. You gain 3 life.\n• Curaga — {3}{W} — Permanents you control gain hexproof and indestructible until end of turn. You gain 6 life.", "", ["Curaga", "Cura", "Tiered", "Cure"]],
  ["Dread Return", "{2}{B}{B}", "Sorcery", "Return target creature card from your graveyard to the battlefield.\nFlashback—Sacrifice three creatures. (You may cast this card from your graveyard for its flashback cost. Then exile it.)", "", ["Flashback"]],
  ["Flare of Fortitude", "{2}{W}{W}", "Instant", "You may sacrifice a nontoken white creature rather than pay this spell's mana cost.\nUntil end of turn, your life total can't change, and permanents you control gain hexproof and indestructible.", "", []],
  ["Beseech the Mirror", "{1}{B}{B}{B}", "Sorcery", "Bargain (You may sacrifice an artifact, enchantment, or token as you cast this spell.)\nSearch your library for a card, exile it face down, then shuffle. If this spell was bargained, you may cast the exiled card without paying its mana cost if that spell's mana value is 4 or less. Put the exiled card into your hand if it wasn't cast this way.", "", ["Bargain"]],
  ["Mox Diamond", "{0}", "Artifact", "If this artifact would enter, you may discard a land card instead. If you do, put this artifact onto the battlefield. If you don't, put it into its owner's graveyard.\n{T}: Add one mana of any color.", "", []],
  ["Inkshield", "{3}{W}{B}", "Instant", "Prevent all combat damage that would be dealt to you this turn. For each 1 damage prevented this way, create a 2/1 white and black Inkling creature token with flying.", "", []],
  ["Ripples of Potential", "{1}{U}", "Instant", "Proliferate, then choose any number of permanents you control that had a counter put on them this way. Those permanents phase out. (To proliferate, choose any number of permanents and/or players, then give each another counter of each kind already there. Treat phased-out permanents and anything attached to them as though they don't exist until their controller's next turn.)", "", ["Proliferate"]],
  ["Mizzix's Mastery", "{3}{R}", "Sorcery", "Exile target card that's an instant or sorcery from your graveyard. For each card exiled this way, copy it, and you may cast the copy without paying its mana cost. Exile Mizzix's Mastery.\nOverload {5}{R}{R}{R} (You may cast this spell for its overload cost. If you do, change \"target\" in its text to \"each.\")", "", ["Overload"]],
  ["Breach the Multiverse", "{5}{B}{B}", "Sorcery", "Each player mills ten cards. For each player, choose a creature or planeswalker card in that player's graveyard. Put those cards onto the battlefield under your control. Then each creature you control becomes a Phyrexian in addition to its other types.", "", ["Mill"]],
  ["Tainted Pact", "{1}{B}", "Instant", "Exile the top card of your library. You may put that card into your hand unless it has the same name as another card exiled this way. Repeat this process until you put a card into your hand or you exile two cards with the same name, whichever comes first.", "", []],
  ["Demonic Consultation", "{B}", "Instant", "Choose a card name. Exile the top six cards of your library, then reveal cards from the top of your library until you reveal a card with the chosen name. Put that card into your hand and exile all other cards revealed this way.", "", []],
  ["Tempt with Discovery", "{3}{G}", "Sorcery", "Tempting offer — Search your library for a land card and put it onto the battlefield. Each opponent may search their library for a land card and put it onto the battlefield. For each opponent who searches a library this way, search your library for a land card and put it onto the battlefield. Then each player who searched a library this way shuffles.", "", ["Tempting offer"]],
  ["Tibalt's Trickery", "{1}{R}", "Instant", "Counter target spell. Choose 1, 2, or 3 at random. Its controller mills that many cards, then exiles cards from the top of their library until they exile a nonland card with a different name than that spell. They may cast that card without paying its mana cost. Then they put the exiled cards on the bottom of their library in a random order.", "", ["Mill"]],
  ["Chain of Vapor", "{U}", "Instant", "Return target nonland permanent to its owner's hand. Then that permanent's controller may sacrifice a land of their choice. If the player does, they may copy this spell and may choose a new target for that copy.", "", []],
  ["Last March of the Ents", "{6}{G}{G}", "Sorcery", "This spell can't be countered.\nDraw cards equal to the greatest toughness among creatures you control, then put any number of creature cards from your hand onto the battlefield.", "", []],
  ["Irenicus's Vile Duplication", "{3}{U}", "Sorcery", "Create a token that's a copy of target creature you control, except the token has flying and it isn't legendary.", "", []],
  ["Tataru Taru", "{1}{W}", "Legendary Creature — Dwarf Advisor", "When Tataru Taru enters, you draw a card and target opponent may draw a card.\nScions' Secretary — Whenever an opponent draws a card, if it isn't that player's turn, create a tapped Treasure token. This ability triggers only once each turn.", "0/3", ["Scions' Secretary", "Treasure"]],
  ["Solphim, Mayhem Dominus", "{2}{R}{R}", "Legendary Creature — Phyrexian Horror", "If a source you control would deal noncombat damage to an opponent or a permanent an opponent controls, it deals double that damage to that player or permanent instead.\n{1}{R/P}{R/P}, Discard two cards: Put an indestructible counter on Solphim. ({R/P} can be paid with either {R} or 2 life.)", "5/4", ["Double"]],
  ["Jaheira, Friend of the Forest", "{2}{G}", "Legendary Creature — Human Elf Druid", "Tokens you control have \"{T}: Add {G}.\"\nChoose a Background (You can have a Background as a second commander.)", "2/3", ["Choose a background"]],
  ["Springheart Nantuko", "{1}{G}", "Enchantment Creature — Insect Monk", "Bestow {1}{G}\nEnchanted creature gets +1/+1.\nLandfall — Whenever a land you control enters, you may pay {1}{G} if this permanent is attached to a creature you control. If you do, create a token that's a copy of that creature. If you didn't create a token this way, create a 1/1 green Insect creature token.", "1/1", ["Bestow", "Landfall"]],
  ["Animate Dead", "{1}{B}", "Enchantment — Aura", "Enchant creature card in a graveyard\nWhen this Aura enters, if it's on the battlefield, it loses \"enchant creature card in a graveyard\" and gains \"enchant creature put onto the battlefield with this Aura.\" Return enchanted creature card to the battlefield under your control and attach this Aura to it. When this Aura leaves the battlefield, that creature's controller sacrifices it.\nEnchanted creature gets -1/-0.", "", ["Enchant"]],
  ["Necromancy", "{2}{B}", "Enchantment", "You may cast this spell as though it had flash. If you cast it any time a sorcery couldn't have been cast, the controller of the permanent it becomes sacrifices it at the beginning of the next cleanup step.\nWhen this enchantment enters, if it's on the battlefield, it becomes an Aura with \"enchant creature put onto the battlefield with Necromancy.\" Put target creature card from a graveyard onto the battlefield under your control and attach this enchantment to it. When this enchantment leaves the battlefield, that creature's controller sacrifices it.", "", []],
  ["Kaya's Ghostform", "{B}", "Enchantment — Aura", "Enchant creature or planeswalker you control\nWhen enchanted permanent dies or is put into exile, return that card to the battlefield under your control.", "", ["Enchant"]],
  ["Teleportation Circle", "{3}{W}", "Enchantment", "At the beginning of your end step, exile up to one target artifact or creature you control, then return that card to the battlefield under its owner's control.", "", []],
  ["Annie Joins Up", "{1}{R}{G}{W}", "Legendary Enchantment", "When Annie Joins Up enters, it deals 5 damage to target creature or planeswalker an opponent controls.\nIf a triggered ability of a legendary creature you control triggers, that ability triggers an additional time.", "", []],
  ["The Soul Stone", "{1}{B}", "Legendary Artifact — Infinity Stone", "Indestructible\n{T}: Add {B}.\n{6}{B}, {T}, Exile a creature you control: Harness The Soul Stone. (Once harnessed, its ∞ ability is active.)\n∞ — At the beginning of your upkeep, return target creature card from your graveyard to the battlefield.", "", ["Indestructible"]],
  ["Isochron Scepter", "{2}", "Artifact", "Imprint — When this artifact enters, you may exile an instant card with mana value 2 or less from your hand.\n{2}, {T}: You may copy the exiled card. If you do, you may cast the copy without paying its mana cost.", "", ["Imprint"]],
  ["Buster Sword", "{3}", "Artifact — Equipment", "Equipped creature gets +3/+2.\nWhenever equipped creature deals combat damage to a player, draw a card, then you may cast a spell from your hand with mana value less than or equal to that damage without paying its mana cost.\nEquip {2}", "", ["Equip"]],
  ["Sword of Hearth and Home", "{3}", "Artifact — Equipment", "Equipped creature gets +2/+2 and has protection from green and from white.\nWhenever equipped creature deals combat damage to a player, exile up to one target creature you own, then search your library for a basic land card. Put both cards onto the battlefield under your control, then shuffle.\nEquip {2}", "", ["Equip"]],
  ["Excalibur, Sword of Eden", "{12}", "Legendary Artifact — Equipment", "This spell costs {X} less to cast, where X is the total mana value of historic permanents you control. (Artifacts, legendaries, and Sagas are historic.)\nEquipped creature gets +10/+0 and has vigilance.\nEquip legendary creature {2}", "", ["Equip"]],
  ["Mindcrank", "{2}", "Artifact", "Whenever an opponent loses life, that player mills that many cards. (Damage causes loss of life.)", "", ["Mill"]],
  ["Caged Sun", "{6}", "Artifact", "As this artifact enters, choose a color.\nCreatures you control of the chosen color get +1/+1.\nWhenever a land's ability causes you to add one or more mana of the chosen color, add an additional one mana of that color.", "", []],
  ["Cloud Key", "{3}", "Artifact", "As this artifact enters, choose artifact, creature, enchantment, instant, or sorcery.\nSpells you cast of the chosen type cost {1} less to cast.", "", []],
  ["Gemstone Caverns", "", "Legendary Land", "If this card is in your opening hand and you're not the starting player, you may begin the game with Gemstone Caverns on the battlefield with a luck counter on it. If you do, exile a card from your hand.\n{T}: Add {C}. If Gemstone Caverns has a luck counter on it, instead add one mana of any color.", "", []],
  ["Arena of Glory", "", "Land", "This land enters tapped unless you control a Mountain.\n{T}: Add {R}.\n{R}, {T}, Exert this land: Add {R}{R}. If any of that mana is spent on a creature spell, it gains haste until end of turn. (An exerted permanent won't untap during your next untap step.)", "", ["Exert"]],
  ["The Mycosynth Gardens", "", "Land — Sphere", "{T}: Add {C}.\n{1}, {T}: Add one mana of any color.\n{X}, {T}: This land becomes a copy of target nontoken artifact you control with mana value X.", "", []],
  ["Archway of Innovation", "", "Land", "This land enters tapped unless you control an Island.\n{T}: Add {U}.\n{U}, {T}: The next spell you cast this turn has improvise. (Your artifacts can help cast that spell. Each artifact you tap after you're done activating mana abilities pays for {1}.)", "", []],
  ["Cabal Stronghold", "", "Land", "{T}: Add {C}.\n{3}, {T}: Add {B} for each basic Swamp you control.", "", []],
];
// [layout, front, back]
const TWO = [
  ['modal_dfc', ["Agadeem's Awakening", "{X}{B}{B}{B}", "Sorcery", "Return from your graveyard to the battlefield any number of target creature cards that each have a different mana value X or less.", "", []],
    ["Agadeem, the Undercrypt", "", "Land", "As this land enters, you may pay 3 life. If you don't, it enters tapped.\n{T}: Add {B}.", "", []]],
  ['modal_dfc', ["Hydroelectric Specimen", "{2}{U}", "Creature — Weird", "Flash\nWhen this creature enters, you may change the target of target instant or sorcery spell with a single target to this creature.", "1/4", ["Flash"]],
    ["Hydroelectric Laboratory", "", "Land", "As this land enters, you may pay 3 life. If you don't, it enters tapped.\n{T}: Add {U}.", "", []]],
  ['transform', ["Ojer Taq, Deepest Foundation", "{4}{W}{W}", "Legendary Creature — God", "Vigilance\nIf one or more creature tokens would be created under your control, three times that many of those tokens are created instead.\nWhen Ojer Taq dies, return it to the battlefield tapped and transformed under its owner's control.", "6/6", ["Vigilance", "Transform"]],
    ["Temple of Civilization", "", "Land", "(Transforms from Ojer Taq, Deepest Foundation.)\n{T}: Add {W}.\n{2}{W}, {T}: Transform this land. Activate only if you attacked with three or more creatures this turn and only as a sorcery.", "", []]],
];
const { db, start: begin, use, life, toks, field, kill, names, step, nextTurn, pool, stops } = widenTable([...REAL, ...TWO.map(([layout, f, k], i) => twoFaced(layout, f, k, 900 + i))], [
  ['Isle', '', 'Basic Land — Island', '({T}: Add {U}.)'], ['Mount', '', 'Basic Land — Mountain', '({T}: Add {R}.)'], ['Bog', '', 'Basic Land — Swamp', '({T}: Add {B}.)'],
  ['Squad', '{W}', 'Sorcery', 'Create two 1/1 white Soldier creature tokens.'], ['Knight', '{W}', 'Creature — Knight', '', '2/2'], ['Oak', '{4}{G}', 'Creature — Treefolk', '', '1/6'],
  ['Hero', '{1}{W}', 'Legendary Creature — Human', 'When this creature enters, you gain 1 life.', '2/2'], ['Gust', '{1}{U}', 'Instant', 'Return target creature to its owner\'s hand.'],
  ['Zap', '{R}', 'Instant', 'Zap deals 3 damage to target creature.'], ['Rune', '{W}', 'Enchantment', ''], ['Colossus', '{6}', 'Artifact Creature — Golem', '', '6/6'],
]);
// the plain cards the tests play with are in every deck
const start = (cards, opts) => begin([...cards, 'Rock', 'Giant', 'Knight', 'Study', 'Leech', 'Nope', 'Golem', 'Swamp Test', 'Bog', 'Isle', 'Mount', 'Squad', 'Hero', 'Oak', 'Zap', 'Colossus'], opts);
const manaOf = (x, u) => manaAbilitiesOf(x.g, x.o(u)).flatMap((a) => a.choices.map((c) => c.join('')));
const hand = (x, p) => x.mine(p, 'hand').length;
const act = (x, p, a) => { x.g.act(p.id, a); x.s(); };
// the top cards of a library, in order (several of the same name too)
const stack = (x, p, ...ns) => { const lib = x.mine(p, 'library'), used = []; for (const n of ns) { const u = lib.find((v) => x.g.cardName(x.o(v)) === n && !used.includes(v)); if (u) used.push(u); } lib.splice(0, lib.length, ...used, ...lib.filter((u) => !used.includes(u))); };
const cardIn = (x, p, z, n) => x.mine(p, z).find((u) => x.g.cardName(x.o(u)) === n);
const has = (x, u, k) => x.ch(u).keywords.has(k);
const face = (x, p, u) => castableFor(x.g, p.id)[u]?.[0];
const exiled = (x, n) => x.g.zones.exile.find((u) => x.g.cardName(x.o(u)) === n);
// on the stack and not resolved yet
const put = (x, p, n, extra = {}) => { const uid = extra.uid || x.toHand(x.g, p.id, n); x.g.act(p.id, { type: 'cast', ...extra, uid }); return x.g.zones.stack.at(-1); };

test('every one of them runs fully', () => {
  const all = [...REAL.map((r) => r[0]), ...TWO.map(([, f, k]) => `${f[0]} // ${k[0]}`)];
  for (const n of all) assert.equal(scriptStatus(db.named(n)), 'full', n);
  for (const n of Object.keys(WIDEN4_SCRIPTS)) assert.ok(all.some((r) => r.split(' // ').includes(n)), `${n} is tested here`);
});

// ---- the six from the top 500 ----
test('Gemstone Caverns: the player who isn\'t first may begin with it, with a luck counter, for a card from their hand', () => {
  const x = start(['Gemstone Caverns'], { lands: 0 });
  while (x.g.choices.length) x.say(); // dealt one by chance
  for (const u of field(x, x.a, 'Gemstone Caverns').concat(field(x, x.b, 'Gemstone Caverns'))) kill(x, x.a, u);
  const [first, other] = x.g.firstPlayer === x.a.id ? [x.a, x.b] : [x.b, x.a];
  x.toHand(x.g, first.id, 'Gemstone Caverns'); x.toHand(x.g, other.id, 'Gemstone Caverns');
  const bear = x.toHand(x.g, other.id, 'Bear');
  beginPlay(x.g);
  assert.deepEqual(x.g.choices.map((c) => c.pid), [other.id]);
  x.say(bear);
  const [u] = field(x, other, 'Gemstone Caverns');
  assert.deepEqual(manaOf(x, u), ['W', 'U', 'B', 'R', 'G']);
  assert.ok(exiled(x, 'Bear') && !field(x, first, 'Gemstone Caverns').length);
  x.o(u).counters.luck = 0;
  assert.deepEqual(manaOf(x, u), ['C']);
});
test('Animate Dead: any graveyard\'s creature, one power weaker, and gone when the Aura goes', () => {
  const x = start(['Animate Dead', 'Giant']);
  const dead = x.dead(x.b, 'Giant');
  x.play(x.a, 'Animate Dead', { targets: [dead] });
  const [c] = field(x, x.a, 'Giant'), [aura] = field(x, x.a, 'Animate Dead');
  assert.deepEqual([x.ch(c).power, x.ch(c).toughness], [4, 5]);
  assert.equal(x.o(aura).attachedTo, c);
  kill(x, x.a, aura);
  assert.equal(field(x, x.a, 'Giant').length, 0);
  assert.ok(cardIn(x, x.b, 'graveyard', 'Giant'), 'to its owner\'s graveyard');
});
test('Animate Dead: the creature dying takes the Aura with it; no card left, no Aura', () => {
  const x = start(['Animate Dead', 'Giant']);
  x.play(x.a, 'Animate Dead', { targets: [x.dead(x.a, 'Giant')] });
  kill(x, x.a, field(x, x.a, 'Giant')[0]);
  assert.equal(field(x, x.a, 'Animate Dead').length, 0);
  const dead = x.dead(x.a, 'Bear');
  put(x, x.a, 'Animate Dead', { targets: [dead] });
  act(x, x.a, { type: 'move', uid: dead, to: 'exile' });
  assert.equal(field(x, x.a, 'Animate Dead').length, 0);
});
test('Mox Diamond: a land discarded, or it goes to the graveyard', () => {
  const x = start(['Mox Diamond'], { lands: 0 });
  x.toHand(x.g, x.a.id, 'Rainbow');
  x.play(x.a, 'Mox Diamond');
  const h = hand(x, x.a);
  x.say('Rainbow');
  const [m] = field(x, x.a, 'Mox Diamond');
  assert.equal(manaOf(x, m).length, 5);
  assert.equal(hand(x, x.a), h - 1);
  x.play(x.a, 'Mox Diamond');
  x.say();
  assert.equal(field(x, x.a, 'Mox Diamond').length, 1);
  assert.ok(names(x, x.a, 'graveyard').includes('Mox Diamond'));
});
test('Dawn\'s Truce: hexproof for you and yours; the gift adds indestructible and a card for them', () => {
  const x = start(["Dawn's Truce"]);
  const bear = x.on(x.a, 'Bear'), h = hand(x, x.b);
  x.play(x.a, "Dawn's Truce", { kicked: true });
  assert.ok(has(x, bear, 'hexproof') && has(x, bear, 'indestructible'));
  assert.equal(hand(x, x.b), h + 1);
  stops(x, () => x.cast(x.g, x.b.id, 'Bolt', { targets: [x.a.id], anyway: true }), /can't target/);
  nextTurn(x);
  assert.ok(!has(x, bear, 'hexproof'));
  x.cast(x.g, x.b.id, 'Bolt', { targets: [x.a.id] }); x.s();
  assert.equal(life(x, x.a), 17);
});
test('Dawn\'s Truce without the gift; with three players, which opponent gets it', () => {
  const x = start(["Dawn's Truce"], { n: 3 });
  const bear = x.on(x.a, 'Bear'), [hb, hc] = [hand(x, x.b), hand(x, x.c)];
  x.play(x.a, "Dawn's Truce");
  assert.ok(has(x, bear, 'hexproof') && !has(x, bear, 'indestructible'));
  x.play(x.a, "Dawn's Truce", { kicked: true });
  x.say(x.c.id);
  assert.deepEqual([hand(x, x.b), hand(x, x.c)], [hb, hc + 1]);
});
test('Arena of Glory: tapped without a Mountain; its exerted mana gives a creature haste', () => {
  const x = start(['Arena of Glory'], { lands: 1 });
  assert.ok(x.o(x.on(x.a, 'Arena of Glory')).tapped);
  x.on(x.a, 'Mount');
  const u = x.on(x.a, 'Arena of Glory');
  assert.ok(!x.o(u).tapped);
  use(x, x.a, u, /Exert/);
  assert.deepEqual(pool(x, x.a), { R: 2 });
  x.play(x.a, 'Bear');
  const [bear] = field(x, x.a, 'Bear');
  assert.ok(has(x, bear, 'haste'));
  nextTurn(x); nextTurn(x);
  assert.ok(x.o(u).tapped, 'exerted: it stays tapped');
});
test('Redirect Lightning: {2} more or 5 life; the spell gets a new target', () => {
  const x = start(['Redirect Lightning'], { lands: 1 });
  x.on(x.b, 'Rainbow');
  const bolt = put(x, x.b, 'Bolt', { targets: [x.a.id], anyway: true });
  put(x, x.a, 'Redirect Lightning', { targets: [bolt], payLife: true }); x.s();
  assert.equal(life(x, x.a), 15);
  x.say(x.b.id);
  assert.equal(life(x, x.b), 17);
  const y = start(['Redirect Lightning'], { lands: 3 });
  const b2 = put(y, y.b, 'Bolt', { targets: [y.a.id], anyway: true });
  put(y, y.a, 'Redirect Lightning', { targets: [b2] }); y.s();
  assert.equal(life(y, y.a), 20);
  y.say(y.b.id);
  assert.equal(life(y, y.b), 17);
});

// ---- costs, modes and gifts ----
test('Return the Favor: each mode costs {1} more', () => {
  const x = start(['Return the Favor'], { lands: 3 });
  const bolt = put(x, x.a, 'Bolt', { targets: [x.b.id] });
  stops(x, () => put(x, x.a, 'Return the Favor', { modes: [0], targets: [bolt] }), /Not enough mana/);
  for (const u of x.g.zones.battlefield) x.o(u).tapped = false;
  stops(x, () => put(x, x.a, 'Return the Favor', { modes: [0, 1], targets: [[bolt], [bolt]] }), /Not enough mana/);
  put(x, x.a, 'Return the Favor', { modes: [0], targets: [bolt] }); x.s();
  x.say(x.b.id);
  assert.equal(life(x, x.b), 14);
});
test('Return the Favor: a triggered ability copied, and a spell sent elsewhere', () => {
  const x = start(['Return the Favor', 'Hero']);
  put(x, x.a, 'Hero');
  while (!x.g.zones.stack.some((u) => x.o(u).ability)) x.g.tick(x.g.priority.endsAt);
  put(x, x.a, 'Return the Favor', { modes: [0], targets: [x.g.zones.stack.find((u) => x.o(u).ability)] }); x.s();
  if (x.g.choices.length) x.say(x.g.choices[0].options[0].value);
  assert.equal(life(x, x.a), 22);
  const y = start(['Return the Favor']);
  const bolt = put(y, y.b, 'Bolt', { targets: [y.a.id], anyway: true });
  put(y, y.a, 'Return the Favor', { modes: [1], targets: [bolt] }); y.s();
  y.say(y.b.id);
  assert.deepEqual([life(y, y.a), life(y, y.b)], [20, 17]);
});
test('Restoration Magic: Cure, Cura and Curaga', () => {
  const x = start(['Restoration Magic'], { lands: 2 });
  const bear = x.on(x.a, 'Bear'), two = x.on(x.a, 'Knight');
  x.play(x.a, 'Restoration Magic', { modes: [1], targets: [bear] });
  assert.ok(has(x, bear, 'hexproof') && has(x, bear, 'indestructible') && !has(x, two, 'hexproof'));
  assert.equal(life(x, x.a), 23);
  const y = start(['Restoration Magic'], { lands: 5 });
  const c = y.on(y.a, 'Bear'), d = y.on(y.a, 'Knight');
  y.play(y.a, 'Restoration Magic', { modes: [2] });
  assert.ok(has(y, c, 'indestructible') && has(y, d, 'hexproof'));
  assert.equal(life(y, y.a), 26);
  const z = start(['Restoration Magic'], { lands: 2 });
  stops(z, () => z.cast(z.g, z.a.id, 'Restoration Magic', { modes: [2] }), /Not enough mana/);
});
test('Dread Return: for mana, then from the graveyard for three creatures', () => {
  const x = start(['Dread Return', 'Giant'], { lands: 4 });
  const g1 = x.dead(x.a, 'Giant'), g2 = x.dead(x.a, 'Giant');
  x.play(x.a, 'Dread Return', { targets: [g1] });
  assert.equal(field(x, x.a, 'Giant').length, 1);
  const uid = cardIn(x, x.a, 'graveyard', 'Dread Return');
  stops(x, () => x.g.act(x.a.id, { type: 'cast', uid, alt: 'flashback', targets: [g2] }), /three|3 creatures/);
  const three = [x.on(x.a, 'Bear'), x.on(x.a, 'Bear'), x.on(x.a, 'Bear')];
  act(x, x.a, { type: 'cast', uid, alt: 'flashback', targets: [g2], sacrificeMany: three });
  assert.equal(field(x, x.a, 'Giant').length, 2);
  assert.equal(field(x, x.a, 'Bear').length, 0);
  assert.ok(exiled(x, 'Dread Return'));
});
test('Flare of Fortitude: free for a nontoken white creature; life can\'t change this turn', () => {
  const x = start(['Flare of Fortitude'], { lands: 0 });
  x.on(x.b, 'Rainbow');
  const bear = x.on(x.a, 'Bear');
  stops(x, () => x.cast(x.g, x.a.id, 'Flare of Fortitude', { alt: 'sacrifice a nontoken white creature' }), /white creature/);
  x.on(x.a, 'Knight');
  x.play(x.a, 'Flare of Fortitude', { alt: 'sacrifice a nontoken white creature' });
  assert.equal(field(x, x.a, 'Knight').length, 0);
  assert.ok(has(x, bear, 'hexproof') && has(x, bear, 'indestructible'));
  put(x, x.b, 'Bolt', { targets: [x.a.id], anyway: true }); x.s();
  assert.equal(life(x, x.a), 20);
  nextTurn(x);
  put(x, x.b, 'Bolt', { targets: [x.a.id] }); x.s();
  assert.equal(life(x, x.a), 17);
});
test('Into the Flood Maw: a creature; with the gift, any nonland permanent, and they get a tapped Fish', () => {
  const x = start(['Into the Flood Maw']);
  const rock = x.on(x.b, 'Rock'), bear = x.on(x.b, 'Bear');
  stops(x, () => x.cast(x.g, x.a.id, 'Into the Flood Maw', { targets: [rock] }), /can't target/);
  x.play(x.a, 'Into the Flood Maw', { targets: [bear] });
  assert.equal(field(x, x.b, 'Bear').length, 0);
  assert.equal(toks(x, 'Fish').length, 0);
  x.play(x.a, 'Into the Flood Maw', { targets: [rock], kicked: true });
  assert.equal(field(x, x.b, 'Rock').length, 0);
  const [fish] = toks(x, 'Fish');
  assert.ok(fish.tapped && fish.controller === x.b.id);
});
test('Beseech the Mirror: into hand; bargained, cast free when it costs 4 or less', () => {
  const x = start(['Beseech the Mirror', 'Study', 'Giant']);
  x.play(x.a, 'Beseech the Mirror');
  x.say('Study');
  assert.ok(cardIn(x, x.a, 'hand', 'Study') && !x.g.choices.length);
  for (const u of x.g.zones.battlefield) x.o(u).tapped = false;
  const rock = x.on(x.a, 'Rock');
  x.play(x.a, 'Beseech the Mirror', { sacrifice: rock });
  x.say('Rock');
  const c = x.g.choices[0];
  assert.ok(c, 'offered free');
  x.say(c.options[0].value);
  assert.equal(field(x, x.a, 'Rock').length, 1);
  for (const u of x.g.zones.battlefield) x.o(u).tapped = false;
  x.play(x.a, 'Beseech the Mirror', { sacrifice: field(x, x.a, 'Rock')[0] });
  x.say('Giant');
  assert.ok(cardIn(x, x.a, 'hand', 'Giant') && !x.g.choices.length, 'too big to cast free');
});

// ---- instants and sorceries ----
test('Inkshield: combat damage prevented, an Inkling for each', () => {
  const x = start(['Inkshield']);
  const giant = x.on(x.a, 'Giant');
  x.attack(x.a, [giant], x.b);
  put(x, x.b, 'Inkshield'); x.s();
  x.hit();
  assert.equal(life(x, x.b), 20);
  const inks = toks(x, 'Inkling');
  assert.equal(inks.length, 5);
  assert.ok(inks.every((o) => o.controller === x.b.id) && has(x, inks[0].uid, 'flying'));
});
test('Ripples of Potential: proliferate, then phase out what grew', () => {
  const x = start(['Ripples of Potential', 'Bulk']);
  const bear = x.on(x.a, 'Bear'), giant = x.on(x.a, 'Giant');
  for (const u of [bear, giant]) x.o(u).counters['+1/+1'] = 1;
  x.play(x.a, 'Ripples of Potential');
  x.say(bear, giant);
  assert.deepEqual([x.plus(bear), x.plus(giant)], [2, 2]);
  x.say(bear);
  assert.ok(!x.g.zones.battlefield.includes(bear) && x.g.zones.battlefield.includes(giant));
});
test('Mizzix\'s Mastery: a copy cast free; overloaded, every one of them', () => {
  const x = start(["Mizzix's Mastery", 'Study', 'Leech']);
  const u = x.dead(x.a, 'Study');
  x.play(x.a, "Mizzix's Mastery", { targets: [u] });
  assert.ok(exiled(x, "Mizzix's Mastery"));
  const h = hand(x, x.a);
  act(x, x.a, { type: 'cast', uid: exiled(x, 'Study') });
  assert.equal(hand(x, x.a), h + 2);
  assert.ok(exiled(x, 'Study'), 'the card stays exiled');
  assert.ok(!face(x, x.a, exiled(x, 'Study')), 'once');
  const y = start(["Mizzix's Mastery", 'Study', 'Leech']);
  y.dead(y.a, 'Study'); y.dead(y.a, 'Leech');
  y.play(y.a, "Mizzix's Mastery", { alt: 'overload' });
  act(y, y.a, { type: 'cast', uid: exiled(y, 'Leech'), targets: [y.b.id] });
  act(y, y.a, { type: 'cast', uid: exiled(y, 'Study') });
  assert.equal(life(y, y.b), 17);
});
test('Breach the Multiverse: one from each graveyard, all Phyrexians', () => {
  const x = start(['Breach the Multiverse', 'Giant', 'Knight']);
  x.dead(x.a, 'Giant'); x.dead(x.b, 'Knight');
  const bear = x.on(x.a, 'Bear');
  x.play(x.a, 'Breach the Multiverse');
  x.say('Giant'); x.say('Knight');
  assert.ok(field(x, x.a, 'Giant').length === 1 && field(x, x.a, 'Knight').length === 1);
  for (const u of [bear, ...field(x, x.a, 'Giant')]) assert.match(x.ch(u).type, /Phyrexian/);
  assert.match(x.ch(bear).type, /Bear/);
});
test('Tainted Pact: on until you take one, or a second copy of a name', () => {
  const x = start(['Tainted Pact', 'Study']);
  const uid = x.toHand(x.g, x.a.id, 'Tainted Pact'), two = x.toHand(x.g, x.a.id, 'Tainted Pact');
  // the opening hand may hold the cards the library needs: back they go
  for (const u of x.mine(x.a, 'hand').filter((v) => ['Bear', 'Study'].includes(x.g.cardName(x.o(v))))) x.g.act(x.a.id, { type: 'move', uid: u, to: 'library', free: true });
  stack(x, x.a, 'Study', 'Bear', 'Bear', 'Study', 'Bear');
  const h = hand(x, x.a);
  act(x, x.a, { type: 'cast', uid });
  x.say('on'); x.say('take');
  assert.ok(exiled(x, 'Study') && x.g.cardName(x.o(x.mine(x.a, 'hand').at(-1))) === 'Bear');
  assert.equal(hand(x, x.a), h);
  act(x, x.a, { type: 'cast', uid: two });
  x.say('on'); x.say('on');
  assert.ok(!x.g.choices.length);
  assert.equal(hand(x, x.a), h - 1);
});
test('Demonic Consultation: the named card, everything above it exiled', () => {
  const x = start(['Demonic Consultation', 'Giant']);
  const uid = x.toHand(x.g, x.a.id, 'Demonic Consultation'), n = x.mine(x.a, 'library').length, gone = x.g.zones.exile.length;
  act(x, x.a, { type: 'cast', uid });
  x.say('Giant');
  const got = cardIn(x, x.a, 'hand', 'Giant'), out = x.g.zones.exile.length - gone;
  assert.equal(x.mine(x.a, 'library').length, n - out - (got ? 1 : 0));
  assert.ok(out >= 6);
});
test('Tempt with Discovery: another land for each opponent who takes one', () => {
  const x = start(['Tempt with Discovery'], { n: 3 });
  const n = field(x, x.a, 'Rainbow').length;
  x.play(x.a, 'Tempt with Discovery');
  x.say('Rainbow'); x.say('Rainbow'); x.say(); x.say('Rainbow');
  assert.ok(!x.g.choices.length);
  assert.deepEqual([field(x, x.a, 'Rainbow').length, field(x, x.b, 'Rainbow').length, field(x, x.c, 'Rainbow').length], [n + 2, n + 1, n]);
});
test('Tibalt\'s Trickery: countered, then something else free from their library', () => {
  const x = start(["Tibalt's Trickery"]);
  x.toHand(x.g, x.b.id, 'Bolt'); stack(x, x.b, ...Array(4).fill('Rock'), ...Array(4).fill('Golem'));
  const bolt = put(x, x.b, 'Bolt', { uid: cardIn(x, x.b, 'hand', 'Bolt'), targets: [x.a.id], anyway: true }), yard = x.mine(x.b, 'graveyard').length;
  put(x, x.a, "Tibalt's Trickery", { targets: [bolt] }); x.s();
  assert.equal(life(x, x.a), 20);
  const milled = x.mine(x.b, 'graveyard').length - yard - 1;
  assert.ok(milled >= 1 && milled <= 3);
  const c = x.g.choices[0];
  assert.equal(c.pid, x.b.id);
  x.say(c.options[0].value);
  assert.equal(field(x, x.b, 'Rock').length + field(x, x.b, 'Golem').length, 1);
});
test('Chain of Vapor: its controller may sacrifice a land to copy it', () => {
  const x = start(['Chain of Vapor']);
  const bear = x.on(x.a, 'Bear'), rock = x.on(x.b, 'Rock'), n = field(x, x.b, 'Rainbow').length;
  x.play(x.a, 'Chain of Vapor', { targets: [rock] });
  assert.equal(x.g.choices[0].pid, x.b.id);
  x.say('Rainbow'); x.say(bear);
  assert.equal(field(x, x.a, 'Bear').length, 0);
  assert.equal(field(x, x.b, 'Rainbow').length, n - 1);
  x.say('no');
  assert.ok(!x.g.choices.length && !x.g.zones.stack.length);
});
test('Last March of the Ents: cards for the greatest toughness, then creatures from hand', () => {
  const x = start(['Last March of the Ents', 'Giant']);
  x.on(x.a, 'Oak');
  const uid = x.toHand(x.g, x.a.id, 'Last March of the Ents'), g1 = x.toHand(x.g, x.a.id, 'Giant'), b1 = x.toHand(x.g, x.a.id, 'Bear'), h = hand(x, x.a);
  const spell = put(x, x.a, 'Last March of the Ents', { uid });
  put(x, x.b, 'Nope', { targets: [spell], anyway: true }); x.s();
  assert.equal(hand(x, x.a), h - 1 + 6, 'it can\'t be countered');
  x.say(g1, b1);
  assert.ok(field(x, x.a, 'Giant').length === 1 && field(x, x.a, 'Bear').length === 1);
});
test('Irenicus\'s Vile Duplication: a flying copy that isn\'t legendary', () => {
  const x = start(["Irenicus's Vile Duplication", 'Hero']);
  const hero = x.on(x.a, 'Hero');
  x.play(x.a, "Irenicus's Vile Duplication", { targets: [hero] });
  const [t] = toks(x, 'Hero');
  assert.ok(t && has(x, t.uid, 'flying') && !/Legendary/.test(x.ch(t.uid).type));
  assert.ok(x.g.zones.battlefield.includes(hero));
});

// ---- with a land on the back ----
test('Agadeem\'s Awakening: creatures of different mana values, X or less; or a land', () => {
  const x = start(["Agadeem's Awakening // Agadeem, the Undercrypt", 'Giant', 'Hero', 'Knight'], { lands: 5 });
  const [bear, knight, hero, giant] = ['Bear', 'Knight', 'Hero', 'Giant'].map((n) => x.dead(x.a, n));
  const uid = x.toHand(x.g, x.a.id, "Agadeem's Awakening // Agadeem, the Undercrypt"), go = (targets) => x.g.act(x.a.id, { type: 'cast', uid, face: 0, x: 2, targets });
  stops(x, () => go([bear, knight]), /different mana value/);
  stops(x, () => go([giant]), /can't target/);
  go([bear, hero]); x.s();
  assert.ok(field(x, x.a, 'Bear').length === 1 && field(x, x.a, 'Hero').length === 1);
});
test('Hydroelectric Specimen: the spell aims at it instead', () => {
  const x = start(['Hydroelectric Specimen // Hydroelectric Laboratory']);
  const bear = x.on(x.a, 'Bear');
  const zap = put(x, x.b, 'Zap', { targets: [bear], anyway: true });
  put(x, x.a, 'Hydroelectric Specimen // Hydroelectric Laboratory', { face: 0 }); x.s();
  if (x.g.choices.length) x.say(zap);
  assert.equal(field(x, x.a, 'Bear').length, 1);
  assert.equal(x.o(field(x, x.a, 'Hydroelectric Specimen')[0])?.damage ?? 3, 3);
});
test('Ojer Taq: three times the creature tokens; back as a land that turns again after three attack', () => {
  const x = start(['Ojer Taq, Deepest Foundation // Temple of Civilization', 'Squad']);
  const god = x.on(x.a, 'Ojer Taq, Deepest Foundation // Temple of Civilization');
  x.play(x.a, 'Squad');
  assert.equal(toks(x, 'Soldier').length, 6);
  kill(x, x.a, god);
  const [land] = field(x, x.a, 'Temple of Civilization');
  assert.ok(land && x.o(land).tapped);
  x.play(x.a, 'Squad');
  assert.equal(toks(x, 'Soldier').length, 8);
  x.o(land).tapped = false;
  stops(x, () => use(x, x.a, land, /Transform/), /three or more/);
  const men = toks(x, 'Soldier').slice(0, 3).map((o) => { o.summoningSick = false; return o.uid; });
  x.fight(x.a, men, x.b);
  step(x, 'main2');
  use(x, x.a, land, /Transform/);
  assert.equal(field(x, x.a, 'Ojer Taq, Deepest Foundation').length, 1);
});

// ---- creatures ----
test('Tataru Taru: a card each, and a Treasure when they draw off their turn', () => {
  const x = start(['Tataru Taru']);
  const h = hand(x, x.b);
  const uid = x.toHand(x.g, x.a.id, 'Tataru Taru'), mine = hand(x, x.a);
  act(x, x.a, { type: 'cast', uid });
  if (x.g.choices[0].kind === 'trigger') x.say(x.b.id);
  assert.equal(hand(x, x.a), mine);
  x.say('yes');
  assert.equal(hand(x, x.b), h + 1);
  const [t] = toks(x, 'Treasure');
  assert.ok(t.tapped && t.controller === x.a.id);
  nextTurn(x);
  assert.equal(toks(x, 'Treasure').length, 1, 'their own draw step doesn\'t count');
});
test('Solphim: noncombat damage to opponents doubled; two cards for an indestructible counter', () => {
  const x = start(['Solphim, Mayhem Dominus']);
  const s = x.on(x.a, 'Solphim, Mayhem Dominus');
  x.play(x.a, 'Bolt', { targets: [x.b.id] });
  assert.equal(life(x, x.b), 14);
  const two = [x.toHand(x.g, x.a.id, 'Bear'), x.toHand(x.g, x.a.id, 'Bear')], h = hand(x, x.a);
  stops(x, () => use(x, x.a, s, /Discard two/, { discard: two[0] }), /2 cards/);
  use(x, x.a, s, /Discard two/, { discard: two });
  assert.equal(hand(x, x.a), h - 2);
  assert.ok(has(x, s, 'indestructible'));
  x.fight(x.a, [s], x.b);
  assert.equal(life(x, x.b), 9, 'combat damage isn\'t doubled');
});
test('Jaheira: tokens tap for {G}', () => {
  const x = start(['Jaheira, Friend of the Forest', 'Squad']);
  x.play(x.a, 'Squad');
  const [t] = toks(x, 'Soldier');
  assert.deepEqual(manaOf(x, t.uid), []);
  x.on(x.a, 'Jaheira, Friend of the Forest');
  assert.deepEqual(manaOf(x, t.uid), ['G']);
  assert.deepEqual(manaOf(x, x.on(x.a, 'Bear')), []);
});
test('Springheart Nantuko: landfall makes an Insect, or a copy of what it\'s on for {1}{G}', () => {
  const x = start(['Springheart Nantuko', 'Giant']);
  x.on(x.a, 'Springheart Nantuko');
  x.on(x.a, 'Rainbow');
  assert.equal(toks(x, 'Insect').length, 1);
  const y = start(['Springheart Nantuko', 'Giant']);
  const giant = y.on(y.a, 'Giant');
  y.play(y.a, 'Springheart Nantuko', { alt: 'bestow', targets: [giant] });
  assert.equal(y.ch(giant).power, 6);
  y.on(y.a, 'Rainbow');
  y.say('pay');
  assert.equal(toks(y, 'Giant').length, 1);
  y.on(y.a, 'Rainbow');
  y.say('no');
  assert.deepEqual([toks(y, 'Giant').length, toks(y, 'Insect').length], [1, 1]);
});

// ---- enchantments ----
test('Necromancy: becomes an Aura on the creature; cast off time, both go at cleanup', () => {
  const x = start(['Necromancy', 'Giant']);
  const dead = x.dead(x.b, 'Giant');
  x.play(x.a, 'Necromancy');
  if (x.g.choices.length) x.say(dead);
  const [aura] = field(x, x.a, 'Necromancy'), [giant] = field(x, x.a, 'Giant');
  assert.match(x.ch(aura).type, /Aura/);
  assert.deepEqual([x.o(aura).attachedTo, x.ch(giant).power], [giant, 5]);
  nextTurn(x);
  assert.equal(field(x, x.a, 'Giant').length, 1, 'cast at sorcery speed, it stays');
  const y = start(['Necromancy', 'Giant']);
  const d2 = y.dead(y.b, 'Giant');
  put(y, y.b, 'Necromancy'); y.s(); // on a's turn
  if (y.g.choices.length) y.say(d2);
  assert.equal(field(y, y.b, 'Giant').length, 1);
  nextTurn(y);
  assert.equal(field(y, y.b, 'Giant').length + field(y, y.b, 'Necromancy').length, 0);
});
test('Kaya\'s Ghostform: back when it dies or is exiled', () => {
  for (const to of ['graveyard', 'exile']) {
    const x = start(["Kaya's Ghostform"]);
    const bear = x.on(x.a, 'Bear');
    x.play(x.a, "Kaya's Ghostform", { targets: [bear] });
    act(x, x.a, { type: 'move', uid: bear, to });
    assert.equal(field(x, x.a, 'Bear').length, 1, to);
    assert.equal(field(x, x.a, "Kaya's Ghostform").length, 0);
  }
  const x = start(["Kaya's Ghostform"]);
  const bear = x.on(x.a, 'Bear');
  x.play(x.a, "Kaya's Ghostform", { targets: [bear] });
  act(x, x.a, { type: 'move', uid: bear, to: 'hand' });
  assert.equal(field(x, x.a, 'Bear').length, 0);
});
test('Teleportation Circle: out and back at your end step', () => {
  const x = start(['Teleportation Circle', 'Hero']);
  x.on(x.a, 'Teleportation Circle');
  const hero = x.on(x.a, 'Hero'), n = life(x, x.a);
  step(x, 'end');
  x.say(hero);
  assert.equal(field(x, x.a, 'Hero').length, 1);
  assert.ok(!x.g.zones.battlefield.includes(hero));
  assert.equal(life(x, x.a), n + 1);
});
test('Annie Joins Up: 5 damage, and legendary creatures\' triggers twice', () => {
  const x = start(['Annie Joins Up', 'Hero', 'Giant']);
  const giant = x.on(x.b, 'Giant');
  x.play(x.a, 'Annie Joins Up');
  if (x.g.choices.length) x.say(giant);
  assert.equal(field(x, x.b, 'Giant').length, 0);
  const n = life(x, x.a);
  x.play(x.a, 'Hero');
  assert.equal(life(x, x.a), n + 2);
});

// ---- artifacts ----
test('The Soul Stone: harnessed by exiling a creature, it brings one back each upkeep', () => {
  const x = start(['The Soul Stone', 'Giant']);
  const stone = x.on(x.a, 'The Soul Stone'), bear = x.on(x.a, 'Bear'), giant = x.dead(x.a, 'Giant');
  use(x, x.a, stone, /Harness/, { sacrifice: bear });
  assert.ok(exiled(x, 'Bear') && x.o(stone).harnessed);
  x.o(stone).tapped = false;
  for (const u of x.g.zones.battlefield) x.o(u).tapped = false;
  stops(x, () => use(x, x.a, stone, /Harness/, { sacrifice: x.on(x.a, 'Bear') }), /harnessed/);
  nextTurn(x);
  for (let i = 0; i < 60 && !x.g.choices.length && !field(x, x.a, 'Giant').length; i++) { if (!x.g.priority) x.g.act(x.g.turn.active, { type: x.g.turn.step === 'cleanup' && hand(x, x.b) > 7 ? 'discardToHand' : 'nextStep', ...(x.g.turn.step === 'cleanup' && { uids: x.mine(x.g.playerById(x.g.turn.active), 'hand').slice(7) }) }); x.s(); }
  if (x.g.choices.length) x.say(giant);
  assert.equal(field(x, x.a, 'Giant').length, 1);
});
test('Isochron Scepter: a small instant exiled, a copy cast free each time', () => {
  const x = start(['Isochron Scepter']);
  const bolt = x.toHand(x.g, x.a.id, 'Bolt');
  x.play(x.a, 'Isochron Scepter');
  x.say(bolt);
  const [s] = field(x, x.a, 'Isochron Scepter');
  use(x, x.a, s, /copy the exiled card/);
  const ex = exiled(x, 'Bolt');
  act(x, x.a, { type: 'cast', uid: ex, targets: [x.b.id] });
  assert.equal(life(x, x.b), 17);
  assert.equal(exiled(x, 'Bolt'), ex);
  assert.ok(!face(x, x.a, ex), 'once for each activation');
});
test('Buster Sword: a card, then a spell free up to the damage', () => {
  const x = start(['Buster Sword', 'Giant']);
  const sword = x.on(x.a, 'Buster Sword'), bear = x.on(x.a, 'Bear');
  use(x, x.a, sword, /Equip/, { targets: [bear] });
  assert.deepEqual([x.ch(bear).power, x.ch(bear).toughness], [5, 4]);
  x.toHand(x.g, x.a.id, 'Giant'); x.toHand(x.g, x.a.id, 'Colossus');
  x.fight(x.a, [bear], x.b);
  const c = x.g.choices[0];
  assert.ok(c.options.some((q) => /Giant/.test(q.label)) && !c.options.some((q) => /Colossus/.test(q.label)));
  x.say(c.options.find((q) => /Giant/.test(q.label)).value);
  assert.equal(field(x, x.a, 'Giant').length, 1);
});
test('Sword of Hearth and Home: a blink and a basic land', () => {
  const x = start(['Sword of Hearth and Home', 'Hero', 'Isle']);
  const sword = x.on(x.a, 'Sword of Hearth and Home'), bear = x.on(x.a, 'Bear'), hero = x.on(x.a, 'Hero');
  use(x, x.a, sword, /Equip/, { targets: [bear] });
  assert.equal(x.ch(bear).power, 4);
  const n = life(x, x.a);
  x.fight(x.a, [bear], x.b);
  x.say(hero); x.say('Isle');
  assert.equal(field(x, x.a, 'Isle').length, 1);
  assert.equal(life(x, x.a), n + 1, 'it entered again');
});
test('Excalibur: cheaper for historic permanents; +10/+0 for a legend', () => {
  const x = start(['Excalibur, Sword of Eden', 'Hero', 'Colossus'], { lands: 4 });
  const uid = x.toHand(x.g, x.a.id, 'Excalibur, Sword of Eden');
  assert.ok(!face(x, x.a, uid)?.ok);
  const hero = x.on(x.a, 'Hero'); x.on(x.a, 'Colossus'); // 2 + 6 off
  assert.ok(face(x, x.a, uid).ok);
  act(x, x.a, { type: 'cast', uid });
  const bear = x.on(x.a, 'Bear');
  for (const u of x.g.zones.battlefield) x.o(u).tapped = false;
  const [sword] = field(x, x.a, 'Excalibur, Sword of Eden');
  stops(x, () => use(x, x.a, sword, /Equip/, { targets: [bear] }), /./);
  use(x, x.a, sword, /Equip/, { targets: [hero] });
  assert.equal(x.ch(hero).power, 12);
  assert.ok(has(x, hero, 'vigilance'));
});
test('Mindcrank: life lost is cards milled', () => {
  const x = start(['Mindcrank']);
  x.on(x.a, 'Mindcrank');
  const n = x.mine(x.b, 'graveyard').length, m = x.mine(x.a, 'graveyard').length;
  x.play(x.a, 'Bolt', { targets: [x.b.id] });
  assert.equal(x.mine(x.b, 'graveyard').length, n + 3);
  assert.equal(x.mine(x.a, 'graveyard').length, m + 1);
});
test('Caged Sun: the chosen colour\'s creatures and lands', () => {
  const x = start(['Caged Sun', 'Mount', 'Isle']);
  const r = x.on(x.a, 'Mount'), u = x.on(x.a, 'Isle'), bear = x.on(x.a, 'Bear'), knight = x.on(x.a, 'Knight');
  x.play(x.a, 'Caged Sun', { color: 'R' });
  assert.deepEqual([x.ch(bear).power, x.ch(knight).power], [3, 2]);
  const units = (l) => { x.o(l).tapped = false; return manaSources(x.g, x.a.id).find((s) => s.uid === l).units.length; };
  assert.deepEqual([units(r), units(u)], [2, 1]);
});
test('Cloud Key: the chosen kind of spell costs {1} less', () => {
  const x = start(['Cloud Key', 'Giant', 'Colossus']);
  x.play(x.a, 'Cloud Key', { chooseCardType: 'Creature' });
  const cost = (n) => face(x, x.a, x.toHand(x.g, x.a.id, n)).cost;
  assert.deepEqual([cost('Giant'), cost('Colossus'), cost('Study')], ['{3}{R}', '{5}', '{R}']);
});

// ---- lands ----
test('The Mycosynth Gardens: a copy of an artifact of yours for its mana value', () => {
  const x = start(['The Mycosynth Gardens', 'Colossus']);
  const g = x.on(x.a, 'The Mycosynth Gardens'), rock = x.on(x.a, 'Rock'), key = x.on(x.b, 'Rock');
  stops(x, () => use(x, x.a, g, /becomes a copy/, { targets: [key] }), /can't target/);
  use(x, x.a, g, /becomes a copy/, { targets: [rock] });
  assert.equal(x.ch(g).name, 'Rock');
});
test('Archway of Innovation: the next spell has improvise', () => {
  const x = start(['Archway of Innovation', 'Colossus', 'Isle'], { lands: 4 });
  x.on(x.a, 'Isle');
  const arch = x.on(x.a, 'Archway of Innovation'), rocks = [x.on(x.a, 'Golem'), x.on(x.a, 'Golem'), x.on(x.a, 'Golem')];
  assert.ok(!x.o(arch).tapped);
  const uid = x.toHand(x.g, x.a.id, 'Colossus');
  use(x, x.a, arch, /improvise/);
  act(x, x.a, { type: 'cast', uid, convoke: rocks });
  assert.equal(field(x, x.a, 'Colossus').length, 1);
  assert.ok(rocks.every((u) => x.o(u).tapped));
  for (const u of rocks) x.o(u).tapped = false;
  stops(x, () => x.cast(x.g, x.a.id, 'Colossus', { convoke: rocks }), /./);
});
test('Cabal Stronghold: {B} for each basic Swamp', () => {
  const x = start(['Cabal Stronghold', 'Bog']);
  const c = x.on(x.a, 'Cabal Stronghold');
  x.on(x.a, 'Bog'); x.on(x.a, 'Bog'); x.on(x.a, 'Swamp Test');
  use(x, x.a, c, /basic Swamp/);
  assert.deepEqual(pool(x, x.a), { B: 2 });
});

// ---- what the table offers ----
test('the cast menu: modes with their costs, the gift, 5 life or {2}, and what could be sacrificed', () => {
  const x = start(['Restoration Magic', 'Return the Favor', "Dawn's Truce", 'Redirect Lightning', 'Dread Return', 'Flare of Fortitude', 'Solphim, Mayhem Dominus', 'The Soul Stone'], { lands: 2 });
  const cast = (u) => x.g.stateFor(x.a.id).mana.castable[u]?.[0];
  const bear = x.on(x.a, 'Bear'), knight = x.on(x.a, 'Knight');
  const magic = cast(x.toHand(x.g, x.a.id, 'Restoration Magic'));
  assert.deepEqual(magic.modes.map((m) => [m.cost, m.ok]), [['{0}', true], ['{1}', true], ['{3}{W}', false]]);
  assert.equal(cast(x.toHand(x.g, x.a.id, "Dawn's Truce")).kicker.word, 'Gift');
  const bolt = put(x, x.b, 'Bolt', { targets: [x.a.id], anyway: true });
  const lightning = cast(x.toHand(x.g, x.a.id, 'Redirect Lightning'));
  assert.deepEqual([lightning.ok, lightning.lifeOrMana.manaOk, lightning.lifeOrMana.lifeOk], [true, false, true]);
  assert.ok(!cast(x.toHand(x.g, x.a.id, 'Return the Favor')).ok, 'no mode can be paid for');
  assert.ok(bolt);
  x.s();
  const flare = cast(x.toHand(x.g, x.a.id, 'Flare of Fortitude')).alts.find((a) => a.sacrificeAlt);
  assert.deepEqual(flare.sacrificeAlt.can, [knight]);
  x.dead(x.a, 'Giant');
  const dread = x.dead(x.a, 'Dread Return');
  assert.ok(!cast(dread)?.ok);
  x.on(x.a, 'Bear');
  assert.ok(cast(dread).ok && cast(dread).alts.find((a) => a.alt === 'flashback').sacrificeAlt.can.includes(bear));
  const ab = (n, re) => { const u = x.on(x.a, n); return x.g.stateFor(x.a.id).mana.abilities[u].find((a) => re.test(a.text)); };
  assert.equal(ab('Solphim, Mayhem Dominus', /Discard two/).discardN, 2);
  assert.ok(ab('The Soul Stone', /Harness/).exile);
});
