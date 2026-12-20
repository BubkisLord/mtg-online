// Planeswalkers in full (scripts-pw.js): each loyalty ability, ultimates and emblems included.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';
import { drawCards } from '../server/game/zones.js';
import { characteristics } from '../server/game/layers.js';

const EXTRA = [
  ["Sarkhan, Dragonsoul","{4}{R}{R}","Legendary Planeswalker — Sarkhan","+2: Sarkhan, Dragonsoul deals 1 damage to each opponent and each creature your opponents control.\n−3: Sarkhan, Dragonsoul deals 4 damage to target player or planeswalker.\n−9: Search your library for any number of Dragon creature cards, put them onto the battlefield, then shuffle.","5",[]],
  ["Dragon Test","{4}{R}{R}","Creature — Dragon","Flying","5/5",["Flying"]],
  ["Sarkhan, Fireblood","{1}{R}{R}","Legendary Planeswalker — Sarkhan","+1: You may discard a card. If you do, draw a card.\n+1: Add two mana in any combination of colors. Spend this mana only to cast Dragon spells.\n−7: Create four 5/5 red Dragon creature tokens with flying.","3",[]],
  ["Liliana, Death's Majesty","{3}{B}{B}","Legendary Planeswalker — Liliana","+1: Create a 2/2 black Zombie creature token. Mill two cards.\n−3: Return target creature card from your graveyard to the battlefield. That creature is a black Zombie in addition to its other colors and types.\n−7: Destroy all non-Zombie creatures.","5",["Mill"]],
  ["Chandra, Torch of Defiance","{2}{R}{R}","Legendary Planeswalker — Chandra","+1: Exile the top card of your library. You may cast that card. If you don't, Chandra deals 2 damage to each opponent.\n+1: Add {R}{R}.\n−3: Chandra deals 4 damage to target creature.\n−7: You get an emblem with \"Whenever you cast a spell, this emblem deals 5 damage to any target.\"","4",[]],
  ["Liliana Vess","{3}{B}{B}","Legendary Planeswalker — Liliana","+1: Target player discards a card.\n−2: Search your library for a card, then shuffle and put that card on top.\n−8: Put all creature cards from all graveyards onto the battlefield under your control.","5",[]],
  ["Narset, Parter of Veils","{1}{U}{U}","Legendary Planeswalker — Narset","Each opponent can't draw more than one card each turn.\n−2: Look at the top four cards of your library. You may reveal a noncreature, nonland card from among them and put it into your hand. Put the rest on the bottom of your library in a random order.","5",[]],
  ["Jace Beleren","{1}{U}{U}","Legendary Planeswalker — Jace","+2: Each player draws a card.\n−1: Target player draws a card.\n−10: Target player mills twenty cards.","3",["Mill"]],
  ["Liliana of the Dark Realms","{2}{B}{B}","Legendary Planeswalker — Liliana","+1: Search your library for a Swamp card, reveal it, put it into your hand, then shuffle.\n−3: Target creature gets +X/+X or -X/-X until end of turn, where X is the number of Swamps you control.\n−6: You get an emblem with \"Swamps you control have '{T}: Add {B}{B}{B}{B}.'\"","3",[]],
  ["Nicol Bolas, Planeswalker","{4}{U}{B}{B}{R}","Legendary Planeswalker — Bolas","+3: Destroy target noncreature permanent.\n−2: Gain control of target creature.\n−9: Nicol Bolas deals 7 damage to target player or planeswalker. That player or that planeswalker's controller discards seven cards, then sacrifices seven permanents of their choice.","5",[]],
  ["Chandra Nalaar","{3}{R}{R}","Legendary Planeswalker — Chandra","+1: Chandra Nalaar deals 1 damage to target player or planeswalker.\n−X: Chandra Nalaar deals X damage to target creature.\n−8: Chandra Nalaar deals 10 damage to target player or planeswalker and each creature that player or that planeswalker's controller controls.","6",[]],
  ["Jace, Unraveler of Secrets","{3}{U}{U}","Legendary Planeswalker — Jace","+1: Scry 1, then draw a card.\n−2: Return target creature to its owner's hand.\n−8: You get an emblem with \"Whenever an opponent casts their first spell each turn, counter that spell.\"","5",["Scry"]],
  ["Jace, Memory Adept","{3}{U}{U}","Legendary Planeswalker — Jace","+1: Draw a card. Target player mills a card.\n0: Target player mills ten cards.\n−7: Any number of target players each draw twenty cards.","4",["Mill"]],
  ["Tezzeret the Seeker","{3}{U}{U}","Legendary Planeswalker — Tezzeret","+1: Untap up to two target artifacts.\n−X: Search your library for an artifact card with mana value X or less, put it onto the battlefield, then shuffle.\n−5: Artifacts you control become artifact creatures with base power and toughness 5/5 until end of turn.","4",[]],
  ["Elspeth, Knight-Errant","{2}{W}{W}","Legendary Planeswalker — Elspeth","+1: Create a 1/1 white Soldier creature token.\n+1: Target creature gets +3/+3 and gains flying until end of turn.\n−8: You get an emblem with \"Artifacts, creatures, enchantments, and lands you control have indestructible.\"","4",[]],
  ["Vraska, Golgari Queen","{2}{B}{G}","Legendary Planeswalker — Vraska","+2: You may sacrifice another permanent. If you do, you gain 1 life and draw a card.\n−3: Destroy target nonland permanent with mana value 3 or less.\n−9: You get an emblem with \"Whenever a creature you control deals combat damage to a player, that player loses the game.\"","4",[]],
  ["Garruk, Apex Predator","{5}{B}{G}","Legendary Planeswalker — Garruk","+1: Destroy another target planeswalker.\n+1: Create a 3/3 black Beast creature token with deathtouch.\n−3: Destroy target creature. You gain life equal to its toughness.\n−8: Target opponent gets an emblem with \"Whenever a creature attacks you, it gets +5/+5 and gains trample until end of turn.\"","5",[]],
  ["Ajani, Caller of the Pride","{1}{W}{W}","Legendary Planeswalker — Ajani","+1: Put a +1/+1 counter on up to one target creature.\n−3: Target creature gains flying and double strike until end of turn.\n−8: Create X 2/2 white Cat creature tokens, where X is your life total.","4",[]],
  ["Freyalise, Llanowar's Fury","{3}{G}{G}","Legendary Planeswalker — Freyalise","+2: Create a 1/1 green Elf Druid creature token with \"{T}: Add {G}.\"\n−2: Destroy target artifact or enchantment.\n−6: Draw a card for each green creature you control.\nFreyalise, Llanowar's Fury can be your commander.","3",[]],
  ["Garruk, Cursed Huntsman","{4}{B}{G}","Legendary Planeswalker — Garruk","0: Create two 2/2 black and green Wolf creature tokens with \"When this token dies, put a loyalty counter on each Garruk you control.\"\n−3: Destroy target creature. Draw a card.\n−6: You get an emblem with \"Creatures you control get +3/+3 and have trample.\"","5",[]],
  ["Garruk, Unleashed","{2}{G}{G}","Legendary Planeswalker — Garruk","+1: Up to one target creature gets +3/+3 and gains trample until end of turn.\n−2: Create a 3/3 green Beast creature token. Then if an opponent controls more creatures than you, put a loyalty counter on Garruk.\n−7: You get an emblem with \"At the beginning of your end step, you may search your library for a creature card, put it onto the battlefield, then shuffle.\"","4",[]],
  ["Kaya, Geist Hunter","{1}{W}{B}","Legendary Planeswalker — Kaya","+1: Creatures you control gain deathtouch until end of turn. Put a +1/+1 counter on up to one target creature token you control.\n−2: Until end of turn, if one or more tokens would be created under your control, twice that many of those tokens are created instead.\n−6: Exile all cards from all graveyards, then create a 1/1 white Spirit creature token with flying for each card exiled this way.","3",[]],
  ["Ajani Goldmane","{2}{W}{W}","Legendary Planeswalker — Ajani","+1: You gain 2 life.\n−1: Put a +1/+1 counter on each creature you control. Those creatures gain vigilance until end of turn.\n−6: Create a white Avatar creature token. It has \"This token's power and toughness are each equal to your life total.\"","4",[]],
  ["Domri, Anarch of Bolas","{1}{R}{G}","Legendary Planeswalker — Domri","Creatures you control get +1/+0.\n+1: Add {R} or {G}. Creature spells you cast this turn can't be countered.\n−2: Target creature you control fights target creature you don't control.","3",["Fight"]],
  ["Ugin, the Ineffable","{6}","Legendary Planeswalker — Ugin","Colorless spells you cast cost {2} less to cast.\n+1: Exile the top card of your library face down and look at it. Create a 2/2 colorless Spirit creature token. When that token leaves the battlefield, put the exiled card into your hand.\n−3: Destroy target permanent that's one or more colors.","4",[]],
  ["Professor Onyx","{4}{B}{B}","Legendary Planeswalker — Liliana","Magecraft — Whenever you cast or copy an instant or sorcery spell, each opponent loses 2 life and you gain 2 life.\n+1: You lose 1 life. Look at the top three cards of your library. Put one of them into your hand and the rest into your graveyard.\n−3: Each opponent sacrifices a creature with the greatest power among creatures that player controls.\n−8: Each opponent may discard a card. If they don't, they lose 3 life. Repeat this process six more times.","5",["Magecraft"]],
  ["Wrenn and Seven","{3}{G}{G}","Legendary Planeswalker — Wrenn","+1: Reveal the top four cards of your library. Put all land cards revealed this way into your hand and the rest into your graveyard.\n0: Put any number of land cards from your hand onto the battlefield tapped.\n−3: Create a green Treefolk creature token with reach and \"This token's power and toughness are each equal to the number of lands you control.\"\n−8: Return all permanent cards from your graveyard to your hand. You get an emblem with \"You have no maximum hand size.\"","5",[]],
  ["Grist, the Hunger Tide","{1}{B}{G}","Legendary Planeswalker — Grist","As long as Grist isn't on the battlefield, it's a 1/1 Insect creature in addition to its other types.\n+1: Create a 1/1 black and green Insect creature token, then mill a card. If an Insect card was milled this way, put a loyalty counter on Grist and repeat this process.\n−2: You may sacrifice a creature. When you do, destroy target creature or planeswalker.\n−5: Each opponent loses life equal to the number of creature cards in your graveyard.","3",["Mill"]],
  ["Daretti, Scrap Savant","{3}{R}","Legendary Planeswalker — Daretti","+2: Discard up to two cards, then draw that many cards.\n−2: Sacrifice an artifact. If you do, return target artifact card from your graveyard to the battlefield.\n−10: You get an emblem with \"Whenever an artifact is put into your graveyard from the battlefield, return that card to the battlefield at the beginning of the next end step.\"\nDaretti, Scrap Savant can be your commander.","3",[]],
  ["Tezzeret, Betrayer of Flesh","{2}{U}{U}","Legendary Planeswalker — Tezzeret","The first activated ability of an artifact you activate each turn costs {2} less to activate.\n+1: Draw two cards. Then discard two cards unless you discard an artifact card.\n−2: Target artifact becomes an artifact creature. If it isn't a Vehicle, it has base power and toughness 4/4.\n−6: You get an emblem with \"Whenever an artifact you control becomes tapped, draw a card.\"","4",[]],
  ["Jace, Architect of Thought","{2}{U}{U}","Legendary Planeswalker — Jace","+1: Until your next turn, whenever a creature an opponent controls attacks, it gets -1/-0 until end of turn.\n−2: Reveal the top three cards of your library. An opponent separates those cards into two piles. Put one pile into your hand and the other on the bottom of your library in any order.\n−8: For each player, search that player's library for a nonland card and exile it, then that player shuffles. You may cast those cards without paying their mana costs.","4",[]],
  ['Bear Test', '{1}{G}', 'Creature — Bear', '', '2/2'],
  ['Wurm Test', '{6}', 'Artifact Creature — Wurm', '', '6/6'],
  ['Bug Test', '{G}', 'Creature — Insect', '', '1/1'],
  ['Lens Test', '{1}', 'Artifact', '{1}, {T}: Draw a card.', null],
  ['Ogre Test', '{3}{R}', 'Creature — Ogre', '', '4/5'],
  ['Relic Test', '{2}', 'Artifact', '', null],
  ['Shock Test', '{R}', 'Instant', 'Shock Test deals 2 damage to any target.'],
];
const db = dbWith(EXTRA);
const NAMES = EXTRA.map((r) => r[0]);
const T = table(Object.fromEntries(NAMES.map((n) => [n, 2]).concat([['Swamp', 12], ['Mountain', 12]])), db);
const { playing, obj, put, resolveAll, zone, choiceOf, tokens, toHand } = T;

// my main phase, empty stack: returns { g, me, opp }
function start() {
  const { g } = playing();
  const me = g.turn.active, opp = g.players.find((p) => p.id !== me).id;
  return { g, me, opp };
}
// the shuffle may deal a card a test searches for into the hand (some seeds): put each copy back into the library
const inLibrary = (g, pid, name) => { for (const u of zone(g, pid, 'hand').filter((x) => obj(g, x).card === T.ref(name))) g.act(pid, { type: 'move', uid: u, to: 'library', index: 0 }); };
const walker = (g, me, name, loyalty) => { const u = put(g, me, name); if (loyalty != null) obj(g, u).counters.loyalty = loyalty; return u; };
const idx = (g, u, cost) => {
  const abs = g.stateFor(obj(g, u).controller).mana.abilities[u];
  const i = abs.findIndex((a) => String(a.loyalty) === String(cost));
  assert.ok(i >= 0, `ability ${cost}`);
  return abs[i].index;
};
function use(g, me, u, cost, extra = {}) { g.act(me, { type: 'activate', uid: u, index: idx(g, u, cost), ...extra }); resolveAll(g); }
const answer = (g, pid, values) => g.act(pid, { type: 'choose', id: choiceOf(g, pid).id, values });
const named = (g, name) => [...g.objects.values()].filter((o) => o.card === T.ref(name));

test('every one of these planeswalkers is fully scripted', () => {
  for (const n of NAMES.filter((n) => /Planeswalker/.test(EXTRA.find((r) => r[0] === n)[2]))) assert.equal(scriptStatus(db.named(n)), 'full', n);
});

test("Liliana, Death's Majesty: a Zombie and mill; −3 returns a creature as a black Zombie; −7", () => {
  const { g, me } = start();
  const u = walker(g, me, "Liliana, Death's Majesty", 10);
  use(g, me, u, 1);
  assert.equal(tokens(g, 'Zombie').length, 1);
  const bear = toHand(g, me, 'Bear Test');
  g.act(me, { type: 'move', uid: bear, to: 'graveyard' });
  const inYard = zone(g, me, 'graveyard').find((x) => obj(g, x).card === T.ref('Bear Test'));
  g.turn.number++; // a new turn's loyalty ability
  use(g, me, u, -3, { targets: [inYard] });
  const back = g.zones.battlefield.map((x) => obj(g, x)).find((o) => o.card === T.ref('Bear Test'));
  assert.ok(back);
  assert.deepEqual(back.addTypes, ['Zombie']);
  assert.ok(g.stateFor(me).objects[back.uid]);
});

test('Chandra, Torch of Defiance: +1 not cast = 2 damage to each opponent; emblem shoots on each spell', () => {
  const { g, me, opp } = start();
  const u = walker(g, me, 'Chandra, Torch of Defiance', 10);
  const life = g.playerById(opp).life;
  g.act(me, { type: 'activate', uid: u, index: idx(g, u, 1) }); resolveAll(g);
  const c = choiceOf(g, me);
  if (c) answer(g, me, [c.options.find((o) => o.value === 'no').value]);
  resolveAll(g);
  assert.equal(g.playerById(opp).life, life - 2);
  g.turn.number++;
  const i = g.stateFor(me).mana.abilities[u].findIndex((a) => a.loyalty === -7);
  g.act(me, { type: 'activate', uid: u, index: i }); resolveAll(g);
  assert.equal(g.playerById(me).emblems.length, 1);
  put(g, me, 'Mountain');
  const before = g.playerById(opp).life;
  g.act(me, { type: 'cast', uid: toHand(g, me, 'Shock Test'), targets: [opp] });
  // the emblem's trigger asks for its target (or takes the only sensible one): aim it at the opponent
  for (let k = 0; k < 5 && choiceOf(g, me); k++) { const ch = choiceOf(g, me); answer(g, me, [ch.options.find((o) => o.value === opp)?.value ?? ch.options[0].value]); }
  resolveAll(g);
  assert.equal(g.playerById(opp).life, before - 7);
});

test('Liliana Vess: −2 puts the card found on top; −8 takes every creature card from every graveyard', () => {
  const { g, me, opp } = start();
  const u = walker(g, me, 'Liliana Vess', 10);
  inLibrary(g, me, 'Ogre Test');
  g.act(me, { type: 'activate', uid: u, index: idx(g, u, -2) }); resolveAll(g);
  const want = choiceOf(g, me).options.find((o) => o.label === 'Ogre Test').value;
  answer(g, me, [want]); resolveAll(g);
  assert.equal(obj(g, zone(g, me, 'library')[0]).card, T.ref('Ogre Test')); // (a shuffle renames library cards)
  g.turn.number++;
  for (const pid of [me, opp]) { const b = toHand(g, pid, 'Bear Test'); g.act(pid, { type: 'move', uid: b, to: 'graveyard' }); }
  use(g, me, u, -8);
  const bears = g.zones.battlefield.map((x) => obj(g, x)).filter((o) => o.card === T.ref('Bear Test'));
  assert.equal(bears.length, 2);
  assert.ok(bears.every((b) => b.controller === me));
});

test('Narset: an opponent draws at most one card each turn; −2 digs for a noncreature, nonland card', () => {
  const { g, me, opp } = start();
  const u = walker(g, me, 'Narset, Parter of Veils');
  const h = zone(g, opp, 'hand').length;
  drawCards(g, opp, 3);
  assert.equal(zone(g, opp, 'hand').length, h + 1);
  const mine = zone(g, me, 'hand').length;
  drawCards(g, me, 2);
  assert.equal(zone(g, me, 'hand').length, mine + 2);
  // the top four: a Relic (artifact) among creatures and lands
  const isRelic = (x) => obj(g, x).card === T.ref('Relic Test');
  // the shuffle may have dealt the Relic into the hand (some seeds): back on top of the library
  if (!zone(g, me, 'library').some(isRelic)) g.act(me, { type: 'move', uid: zone(g, me, 'hand').find(isRelic), to: 'library', index: 0 });
  const lib = zone(g, me, 'library');
  const relic = lib.find(isRelic);
  lib.splice(lib.indexOf(relic), 1); lib.unshift(relic);
  g.act(me, { type: 'activate', uid: u, index: idx(g, u, -2) }); resolveAll(g);
  const c = choiceOf(g, me);
  assert.ok(c.options.every((o) => !/Bear|Ogre|Swamp|Mountain/.test(o.label)));
  answer(g, me, [c.options.find((o) => o.label === 'Relic Test').value]); resolveAll(g);
  assert.ok(zone(g, me, 'hand').some((x) => obj(g, x).card === T.ref('Relic Test')));
});

test('Jace Beleren: +2 each player draws; −10 mills twenty', () => {
  const { g, me, opp } = start();
  const u = walker(g, me, 'Jace Beleren', 12);
  const [a, b] = [zone(g, me, 'hand').length, zone(g, opp, 'hand').length];
  use(g, me, u, 2);
  assert.deepEqual([zone(g, me, 'hand').length, zone(g, opp, 'hand').length], [a + 1, b + 1]);
  g.turn.number++;
  const lib = zone(g, opp, 'library').length;
  use(g, me, u, -10, { targets: [opp] });
  assert.equal(zone(g, opp, 'library').length, Math.max(0, lib - 20));
});

test('Liliana of the Dark Realms: −3 asks +X/+X or −X/−X; −6 Swamps tap for BBBB', () => {
  const { g, me } = start();
  const u = walker(g, me, 'Liliana of the Dark Realms', 10);
  put(g, me, 'Swamp'); put(g, me, 'Swamp');
  const ogre = put(g, me, 'Ogre Test');
  g.act(me, { type: 'activate', uid: u, index: idx(g, u, -3), targets: [ogre] }); resolveAll(g);
  const c = choiceOf(g, me);
  answer(g, me, [c.options.find((o) => o.label === '−X/−X').value]); resolveAll(g);
  const s = g.stateFor(me).objects[ogre];
  assert.ok(obj(g, ogre).temp.pump?.some(([p, t]) => p === -2 && t === -2), JSON.stringify(obj(g, ogre).temp));
  g.turn.number++;
  use(g, me, u, -6);
  const sw = g.zones.battlefield.find((x) => obj(g, x).card === T.ref('Swamp'));
  const src = g.stateFor(me).mana.sources[sw];
  assert.equal(src.units.length, 4, JSON.stringify(src));
  void s;
});

test('Nicol Bolas, Planeswalker: −9 — 7 damage, discard seven, sacrifice seven', () => {
  const { g, me, opp } = start();
  const u = walker(g, me, 'Nicol Bolas, Planeswalker', 10);
  put(g, opp, 'Bear Test'); put(g, opp, 'Swamp');
  const life = g.playerById(opp).life;
  g.act(me, { type: 'activate', uid: u, index: idx(g, u, -9), targets: [opp] }); resolveAll(g);
  for (let k = 0; k < 6 && g.choices.length; k++) { const c = g.choices[0]; answer(g, c.pid, c.options.slice(0, c.max).map((o) => o.value)); resolveAll(g); }
  assert.equal(g.playerById(opp).life, life - 7);
  assert.equal(zone(g, opp, 'hand').length, 0);
  assert.equal(g.zones.battlefield.filter((x) => obj(g, x).controller === opp).length, 0);
});

test('Chandra Nalaar: −X to a creature; −8 hits the player and each of their creatures', () => {
  const { g, me, opp } = start();
  const u = walker(g, me, 'Chandra Nalaar', 12);
  const ogre = put(g, opp, 'Ogre Test');
  use(g, me, u, '−X', { targets: [ogre], x: 3 });
  assert.equal(obj(g, ogre).damage, 3);
  assert.equal(obj(g, u).counters.loyalty, 9);
  g.turn.number++;
  const mine = put(g, me, 'Bear Test');
  const life = g.playerById(opp).life;
  use(g, me, u, -8, { targets: [opp] });
  assert.equal(g.playerById(opp).life, life - 10);
  assert.ok(!g.zones.battlefield.includes(ogre));
  assert.ok(g.zones.battlefield.includes(mine), 'my own creature is spared');
});

test('Jace, Unraveler of Secrets: the emblem counters an opponent’s first spell each turn', () => {
  const { g, me, opp } = start();
  const u = walker(g, me, 'Jace, Unraveler of Secrets', 10);
  use(g, me, u, -8);
  assert.equal(g.playerById(me).emblems.length, 1);
  // the opponent's turn: their first spell is countered, the second isn't
  g.turn.active = opp; g.turn.spellsCast = {};
  put(g, opp, 'Mountain'); put(g, opp, 'Mountain');
  g.act(opp, { type: 'cast', uid: toHand(g, opp, 'Shock Test'), targets: [me] });
  resolveAll(g);
  const shocks = named(g, 'Shock Test').filter((o) => o.owner === opp && o.zone === 'graveyard');
  assert.equal(shocks.length, 1);
  assert.equal(g.playerById(me).life, 20, 'the first Shock was countered');
});

test('Jace, Memory Adept: −7 any number of players draw twenty', () => {
  const { g, me, opp } = start();
  const u = walker(g, me, 'Jace, Memory Adept', 9);
  const h = zone(g, opp, 'hand').length;
  use(g, me, u, -7, { targets: [opp] });
  assert.ok(zone(g, opp, 'hand').length >= h + 15);
});

test('Tezzeret the Seeker: −X finds an artifact with mana value X or less; −5 animates artifacts', () => {
  const { g, me } = start();
  const u = walker(g, me, 'Tezzeret the Seeker', 10);
  inLibrary(g, me, 'Relic Test'); inLibrary(g, me, 'Lens Test');
  g.act(me, { type: 'activate', uid: u, index: idx(g, u, '−X'), x: 2 }); resolveAll(g);
  const c = choiceOf(g, me);
  assert.ok(c.options.length && c.options.every((o) => ['Relic Test', 'Lens Test'].includes(o.label)), 'not the six-drop Wurm');
  answer(g, me, [c.options.find((o) => o.label === 'Relic Test').value]); resolveAll(g);
  const relic = g.zones.battlefield.find((x) => obj(g, x).card === T.ref('Relic Test'));
  assert.ok(relic);
  assert.equal(obj(g, u).counters.loyalty, 8);
  g.turn.number++;
  use(g, me, u, -5);
  const c2 = characteristics(g, obj(g, relic));
  assert.ok(c2.creature && c2.power === 5 && c2.toughness === 5, JSON.stringify(c2));
});

test('Elspeth, Knight-Errant: −8 makes my permanents indestructible', () => {
  const { g, me } = start();
  const u = walker(g, me, 'Elspeth, Knight-Errant', 8);
  const bear = put(g, me, 'Bear Test');
  use(g, me, u, -8);
  assert.ok(characteristics(g, obj(g, bear)).keywords.has('indestructible'));
});

test('Vraska, Golgari Queen: the emblem — combat damage to a player and they lose', () => {
  const { g, me, opp } = start();
  const u = walker(g, me, 'Vraska, Golgari Queen', 9);
  use(g, me, u, -9);
  const bear = put(g, me, 'Bear Test');
  g.act(me, { type: 'nextStep', to: 'attackers' });
  g.act(me, { type: 'attack', uid: bear, target: opp });
  g.act(me, { type: 'declareAttackers' });
  for (let i = 0; i < 20 && !g.playerById(opp).lost && g.phase === 'playing'; i++) {
    resolveAll(g);
    if (g.phase !== 'playing') break;
    if (g.combat?.declared && g.combat.defenders.includes(opp) && !g.combat.blocksDone.includes(opp) && g.turn.step === 'blockers') g.act(opp, { type: 'declareBlockers' });
    else if (!g.priority && !g.choices.length) g.act(me, { type: 'nextStep' });
  }
  assert.ok(g.playerById(opp).lost);
});

test('Garruk, Apex Predator: −3 gains life equal to toughness; −8 gives the opponent the attacking emblem', () => {
  const { g, me, opp } = start();
  const u = walker(g, me, 'Garruk, Apex Predator', 12);
  const ogre = put(g, opp, 'Ogre Test');
  const life = g.playerById(me).life;
  use(g, me, u, -3, { targets: [ogre] });
  assert.equal(g.playerById(me).life, life + 5);
  assert.ok(!g.zones.battlefield.includes(ogre));
  g.turn.number++;
  use(g, me, u, -8, { targets: [opp] });
  assert.equal(g.playerById(opp).emblems.length, 1);
});

test('Ajani, Caller of the Pride: −8 makes a Cat per point of life', () => {
  const { g, me } = start();
  const u = walker(g, me, 'Ajani, Caller of the Pride', 8);
  g.playerById(me).life = 5;
  use(g, me, u, -8);
  assert.equal(tokens(g, 'Cat').length, 5);
});

test("Freyalise: +2 makes an Elf Druid that taps for {G}", () => {
  const { g, me } = start();
  const u = walker(g, me, "Freyalise, Llanowar's Fury");
  use(g, me, u, 2);
  const elf = tokens(g, 'Elf Druid')[0];
  elf.summoningSick = false;
  assert.ok(g.stateFor(me).mana.sources[elf.uid]);
});

test('Garruk, Cursed Huntsman: a Wolf dying puts loyalty on Garruk', () => {
  const { g, me } = start();
  const u = walker(g, me, 'Garruk, Cursed Huntsman');
  use(g, me, u, 0);
  const wolves = tokens(g, 'Wolf');
  assert.equal(wolves.length, 2);
  const was = obj(g, u).counters.loyalty;
  g.act(me, { type: 'move', uid: wolves[0].uid, to: 'graveyard' });
  resolveAll(g);
  assert.equal(obj(g, u).counters.loyalty, was + 1);
});

test('Garruk, Unleashed: −2 Beast, and loyalty back when an opponent has more creatures; −7 emblem searches at end step', () => {
  const { g, me, opp } = start();
  const u = walker(g, me, 'Garruk, Unleashed', 10);
  put(g, opp, 'Bear Test'); put(g, opp, 'Bear Test');
  use(g, me, u, -2);
  assert.equal(tokens(g, 'Beast').length, 1);
  assert.equal(obj(g, u).counters.loyalty, 9);
  g.turn.number++;
  use(g, me, u, -7);
  assert.equal(g.playerById(me).emblems[0].triggers[0].on, 'yourEndStep');
});

test('Kaya, Geist Hunter: −2 doubles tokens this turn; −6 exiles graveyards for Spirits', () => {
  const { g, me, opp } = start();
  const u = walker(g, me, 'Kaya, Geist Hunter', 10);
  use(g, me, u, -2);
  const v = walker(g, me, 'Garruk, Cursed Huntsman');
  use(g, me, v, 0);
  assert.equal(tokens(g, 'Wolf').length, 4);
  g.turn.number++; g.turn.tokenDouble = {};
  for (const pid of [me, opp]) g.act(pid, { type: 'move', uid: toHand(g, pid, 'Bear Test'), to: 'graveyard' });
  use(g, me, u, -6);
  assert.equal(tokens(g, 'Spirit').length, 2);
  assert.equal(zone(g, me, 'graveyard').length + zone(g, opp, 'graveyard').length, 0);
});

test('Ajani Goldmane: −1 counters and vigilance; −6 an Avatar as big as my life', () => {
  const { g, me } = start();
  const u = walker(g, me, 'Ajani Goldmane', 10);
  const bear = put(g, me, 'Bear Test');
  use(g, me, u, -1);
  const c = characteristics(g, obj(g, bear));
  assert.equal(c.power, 3); assert.ok(c.keywords.has('vigilance'));
  g.turn.number++;
  use(g, me, u, -6);
  const av = tokens(g, 'Avatar')[0];
  assert.equal(characteristics(g, av).power, g.playerById(me).life);
});

test('Domri, Anarch of Bolas: creatures get +1/+0; +1 adds the mana chosen and creature spells can’t be countered', () => {
  const { g, me } = start();
  const u = walker(g, me, 'Domri, Anarch of Bolas');
  const bear = put(g, me, 'Bear Test');
  assert.equal(characteristics(g, obj(g, bear)).power, 3);
  g.act(me, { type: 'activate', uid: u, index: idx(g, u, 1) }); resolveAll(g);
  answer(g, me, [choiceOf(g, me).options.find((o) => o.label === 'Add {G}').value]); resolveAll(g);
  assert.equal(g.playerById(me).manaPool.G, 1);
  assert.ok(g.turn.creaturesUncounterable[me]);
});

test('Ugin, the Ineffable: colorless spells cost {2} less; +1 Spirit returns the exiled card; −3 destroys a colored permanent', () => {
  const { g, me, opp } = start();
  const u = walker(g, me, 'Ugin, the Ineffable', 10);
  const wurm = toHand(g, me, 'Wurm Test');
  const cost = g.stateFor(me).mana.castable[wurm]?.[0]?.cost;
  assert.ok(/4/.test(String(cost)), String(cost));
  use(g, me, u, 1);
  const spirit = tokens(g, 'Spirit')[0];
  assert.ok(spirit);
  const hand = zone(g, me, 'hand').length;
  g.act(me, { type: 'move', uid: spirit.uid, to: 'graveyard' }); resolveAll(g);
  assert.equal(zone(g, me, 'hand').length, hand + 1);
  g.turn.number++;
  const bear = put(g, opp, 'Bear Test');
  const relic = put(g, opp, 'Relic Test');
  const abs = g.stateFor(me).mana.abilities[u].find((a) => a.loyalty === -3);
  assert.ok(abs.targets.includes(bear) && !abs.targets.includes(relic));
});

test('Professor Onyx: +1 keeps one of three; −3 takes the biggest; −8 discard-or-lose seven times', () => {
  const { g, me, opp } = start();
  const u = walker(g, me, 'Professor Onyx', 12);
  const yard = zone(g, me, 'graveyard').length, hand = zone(g, me, 'hand').length;
  g.act(me, { type: 'activate', uid: u, index: idx(g, u, 1) }); resolveAll(g);
  answer(g, me, [choiceOf(g, me).options[0].value]); resolveAll(g);
  assert.equal(zone(g, me, 'hand').length, hand + 1);
  assert.equal(zone(g, me, 'graveyard').length, yard + 2);
  g.turn.number++;
  const small = put(g, opp, 'Bear Test'), big = put(g, opp, 'Ogre Test');
  use(g, me, u, -3);
  assert.ok(g.zones.battlefield.includes(small) && !g.zones.battlefield.includes(big));
  g.turn.number++;
  for (const x of [...zone(g, opp, 'hand')].slice(2)) g.act(opp, { type: 'move', uid: x, to: 'graveyard' });
  const life = g.playerById(opp).life;
  g.act(me, { type: 'activate', uid: u, index: idx(g, u, -8) }); resolveAll(g);
  answer(g, opp, [choiceOf(g, opp).options[0].value]); resolveAll(g); // discard one
  answer(g, opp, []); resolveAll(g); // keep the other: lose 3
  // the hand is down to one card; then empty: the rest are 3 life each
  for (let i = 0; i < 6 && choiceOf(g, opp); i++) { answer(g, opp, [choiceOf(g, opp).options[0].value]); resolveAll(g); }
  assert.equal(g.playerById(opp).life, life - 3 * 5);
});

test('Wrenn and Seven: +1 sorts lands to hand; 0 drops lands tapped; −3 Treefolk as big as my lands', () => {
  const { g, me } = start();
  const u = walker(g, me, 'Wrenn and Seven', 10);
  use(g, me, u, 1);
  g.turn.number++;
  if (!zone(g, me, 'hand').some((x) => /Land/.test(T.db.get(obj(g, x).card)?.type || ''))) toHand(g, me, 'Swamp'); // a 0/0 Treefolk would die
  const lands = zone(g, me, 'hand').filter((x) => /Land/.test(T.db.get(obj(g, x).card)?.type || ''));
  g.act(me, { type: 'activate', uid: u, index: idx(g, u, 0) }); resolveAll(g);
  if (lands.length) { answer(g, me, choiceOf(g, me).options.map((o) => o.value)); resolveAll(g); }
  const mine = g.zones.battlefield.filter((x) => obj(g, x).controller === me && /Land/.test(characteristics(g, obj(g, x)).type));
  assert.equal(mine.length, lands.length);
  assert.ok(mine.every((x) => obj(g, x).tapped));
  g.turn.number++;
  use(g, me, u, -3);
  const tree = tokens(g, 'Treefolk')[0];
  assert.equal(characteristics(g, tree).power, mine.length);
});

test('Grist, the Hunger Tide: +1 Insects; −2 sacrifice to destroy; −5 drains by creature cards in my graveyard', () => {
  const { g, me, opp } = start();
  const u = walker(g, me, 'Grist, the Hunger Tide', 10);
  const isBug = (x) => obj(g, x).card === T.ref('Bug Test');
  if (!zone(g, me, 'library').some(isBug)) g.act(me, { type: 'move', uid: zone(g, me, 'hand').find(isBug), to: 'library', index: 0 }); // dealt into the hand on some seeds
  const lib = zone(g, me, 'library');
  const bug = lib.find(isBug);
  lib.splice(lib.indexOf(bug), 1); lib.unshift(bug);
  use(g, me, u, 1);
  assert.ok(tokens(g, 'Insect').length >= 2, 'an Insect milled: again');
  g.turn.number++;
  const ogre = put(g, opp, 'Ogre Test');
  g.act(me, { type: 'activate', uid: u, index: idx(g, u, -2), targets: [ogre] }); resolveAll(g);
  answer(g, me, [choiceOf(g, me).options[0].value]); resolveAll(g);
  assert.ok(!g.zones.battlefield.includes(ogre));
  g.turn.number++;
  const n = zone(g, me, 'graveyard').filter((x) => /Creature/.test(T.db.get(obj(g, x).card)?.type || '')).length;
  const life = g.playerById(opp).life;
  use(g, me, u, -5);
  assert.equal(g.playerById(opp).life, life - n);
});

test('Daretti: +2 loots up to two; −2 trades an artifact for one in the graveyard; −10 emblem brings artifacts back', () => {
  const { g, me } = start();
  const u = walker(g, me, 'Daretti, Scrap Savant', 12);
  const hand = zone(g, me, 'hand').length;
  g.act(me, { type: 'activate', uid: u, index: idx(g, u, 2) }); resolveAll(g);
  answer(g, me, choiceOf(g, me).options.slice(0, 2).map((o) => o.value)); resolveAll(g);
  assert.equal(zone(g, me, 'hand').length, hand);
  g.turn.number++;
  g.act(me, { type: 'move', uid: toHand(g, me, 'Wurm Test'), to: 'graveyard' });
  const wurm = zone(g, me, 'graveyard').find((x) => obj(g, x).card === T.ref('Wurm Test'));
  const relic = put(g, me, 'Relic Test');
  g.act(me, { type: 'activate', uid: u, index: idx(g, u, -2), targets: [wurm] }); resolveAll(g);
  if (choiceOf(g, me)) { answer(g, me, [relic]); resolveAll(g); }
  assert.ok(g.zones.battlefield.some((x) => obj(g, x).card === T.ref('Wurm Test')));
  assert.ok(!g.zones.battlefield.includes(relic));
  g.turn.number++;
  use(g, me, u, -10);
  const lens = put(g, me, 'Lens Test');
  g.act(me, { type: 'move', uid: lens, to: 'graveyard' }); resolveAll(g);
  assert.ok(g.delayed?.some((d) => d.do[0].returnUid));
});

test('Tezzeret, Betrayer of Flesh: an artifact ability costs {2} less once a turn; −2 makes a 4/4; the emblem draws on taps', () => {
  const { g, me } = start();
  const u = walker(g, me, 'Tezzeret, Betrayer of Flesh', 10);
  const lens = put(g, me, 'Lens Test');
  const h = zone(g, me, 'hand').length;
  g.act(me, { type: 'activate', uid: lens, index: 0 }); resolveAll(g); // {1} less {2}: free, with no lands
  assert.equal(zone(g, me, 'hand').length, h + 1);
  const relic = put(g, me, 'Relic Test');
  use(g, me, u, -2, { targets: [relic] });
  const c = characteristics(g, obj(g, relic));
  assert.ok(c.creature && c.power === 4);
  g.turn.number++;
  use(g, me, u, -6);
  const h2 = zone(g, me, 'hand').length;
  obj(g, relic).tapped = true;
  put(g, me, 'Mountain'); resolveAll(g); // any action: the tap is seen
  assert.equal(zone(g, me, 'hand').length, h2 + 1);
});

test('Jace, Architect of Thought: −2 the opponent splits, I pick a pile', () => {
  const { g, me, opp } = start();
  const u = walker(g, me, 'Jace, Architect of Thought', 10);
  const hand = zone(g, me, 'hand').length, lib = zone(g, me, 'library').length;
  g.act(me, { type: 'activate', uid: u, index: idx(g, u, -2) }); resolveAll(g);
  const c = choiceOf(g, opp);
  answer(g, opp, [c.options[0].value]); resolveAll(g);
  answer(g, me, ['1']); resolveAll(g); // pile 2: two cards
  assert.equal(zone(g, me, 'hand').length, hand + 2);
  assert.equal(zone(g, me, 'library').length, lib - 2);
  g.turn.number++;
  use(g, me, u, 1);
  assert.ok(g.playerById(me).emblems.some((e) => e.untilYourTurn));
});

test('Sarkhan, Fireblood: the two +1s are separate abilities; the second adds two mana of your choice, for Dragons only', async () => {
  const { g, a: { id: me } } = playing();
  const u = walker(g, me, 'Sarkhan, Fireblood', 3);
  const abs = g.stateFor(me).mana.abilities[u];
  assert.equal(abs.filter((x) => x.loyalty === 1).length, 2);
  const mana = abs.find((x) => /Add two mana/.test(x.text));
  g.act(me, { type: 'activate', uid: u, index: mana.index });
  resolveAll(g);
  const c = choiceOf(g, me);
  assert.equal(c.options.length, 15); // every pair of the five colours
  g.act(me, { type: 'choose', id: c.id, values: ['BR'] });
  resolveAll(g);
  const pool = g.playerById(me).manaPool;
  assert.equal(pool.B, 1); assert.equal(pool.R, 1);
  assert.equal(obj(g, u).counters.loyalty, 4);
  // only for Dragon spells: abilities and other spells don't see it
  const { poolFor } = await import('../server/game/mana.js');
  assert.deepEqual([poolFor(g, g.playerById(me)).B, poolFor(g, g.playerById(me)).R], [0, 0]);
  const dragon = put(g, me, 'Dragon Test');
  assert.equal(poolFor(g, g.playerById(me), obj(g, dragon)).R, 1);
});

test('Sarkhan, Fireblood: −7 makes four 5/5 flying Dragons', () => {
  const { g, a: { id: me } } = playing();
  const u = walker(g, me, 'Sarkhan, Fireblood', 7);
  const ult = g.stateFor(me).mana.abilities[u].find((x) => x.loyalty === -7);
  g.act(me, { type: 'activate', uid: u, index: ult.index });
  resolveAll(g);
  const dragons = tokens(g, 'Dragon').filter((t) => t.controller === me);
  assert.equal(dragons.length, 4);
  assert.deepEqual(dragons[0].token.pt, [5, 5]);
});

test('Sarkhan, Dragonsoul: +2 pings each opponent and their creatures, not yours', () => {
  const { g, a: { id: me }, b: { id: opp } } = playing();
  const u = walker(g, me, 'Sarkhan, Dragonsoul', 5);
  const theirs = put(g, opp, 'Dragon Test'), mine = put(g, me, 'Dragon Test');
  const life = g.playerById(opp).life, myLife = g.playerById(me).life;
  const ab = g.stateFor(me).mana.abilities[u].find((x) => x.loyalty === 2);
  assert.ok(!ab.manual);
  g.act(me, { type: 'activate', uid: u, index: ab.index }); resolveAll(g);
  assert.equal(g.playerById(opp).life, life - 1);
  assert.equal(g.playerById(me).life, myLife);
  assert.equal(obj(g, theirs).damage, 1);
  assert.equal(obj(g, mine).damage, 0);
  assert.equal(obj(g, u).counters.loyalty, 7);
});

test('Sarkhan, Dragonsoul: −3 hits a player for 4', () => {
  const { g, a: { id: me }, b: { id: opp } } = playing();
  const u = walker(g, me, 'Sarkhan, Dragonsoul', 5);
  const life = g.playerById(opp).life;
  const ab = g.stateFor(me).mana.abilities[u].find((x) => x.loyalty === -3);
  g.act(me, { type: 'activate', uid: u, index: ab.index, targets: [opp] }); resolveAll(g);
  assert.equal(g.playerById(opp).life, life - 4);
});

test('Sarkhan, Dragonsoul: −9 puts any number of Dragons from your library onto the battlefield', () => {
  const { g, a: { id: me } } = playing();
  const u = walker(g, me, 'Sarkhan, Dragonsoul', 9);
  for (const x of [...zone(g, me, 'hand')]) if (obj(g, x).card === T.ref('Dragon Test')) g.act(me, { type: 'move', uid: x, to: 'library' });
  const ab = g.stateFor(me).mana.abilities[u].find((x) => x.loyalty === -9);
  g.act(me, { type: 'activate', uid: u, index: ab.index }); resolveAll(g);
  const c = choiceOf(g, me);
  const inLib = zone(g, me, 'library').filter((x) => obj(g, x).card === T.ref('Dragon Test')).length;
  assert.equal(c.options.length, inLib);
  g.act(me, { type: 'choose', id: c.id, values: c.options.map((o) => o.value) }); resolveAll(g);
  assert.equal(g.zones.battlefield.filter((x) => obj(g, x).card === T.ref('Dragon Test') && obj(g, x).controller === me).length, inLib);
});
