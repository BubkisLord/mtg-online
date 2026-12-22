// Planeswalkers, Duet batch 12 (scripts-pw-duet.js): Estrid the Masked, Grand Master of Flowers, Lukka Coppercoat
// Outcast, Vivien Monsters' Advocate, Chandra Dressed to Kill, Tamiyo Compleated Sage, Chandra Hope's Beacon, Teferi Who
// Slows the Sunset.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { characteristics } from '../server/game/layers.js';
import { EFFECTS } from '../server/game/effects.js';
import { playableFromExile } from '../server/game/mana.js';
import { scriptStatus } from '../server/cards/status.js';

const WALKERS = [
  ["Estrid, the Masked", "{1}{G}{W}{U}", "Legendary Planeswalker — Estrid", "+2: Untap each enchanted permanent you control.\n−1: Create a white Aura enchantment token named Mask attached to another target permanent. The token has enchant permanent and umbra armor.\n−7: Mill seven cards. Return all non-Aura enchantment cards from your graveyard to the battlefield, then do the same for Aura cards.\nEstrid, the Masked can be your commander.", "3", ["Mill"]],
  ["Grand Master of Flowers", "{2}{W}{W}", "Legendary Planeswalker — Bahamut", "As long as Grand Master of Flowers has seven or more loyalty counters on him, he's a 7/7 Dragon God creature with flying and indestructible.\n+1: Target creature without first strike, double strike, or vigilance can't attack or block until your next turn.\n+1: Search your library and/or graveyard for a card named Monk of the Open Hand, reveal it, and put it into your hand. If you search your library this way, shuffle.", "3", []],
  ["Lukka, Coppercoat Outcast", "{3}{R}{R}", "Legendary Planeswalker — Lukka", "+1: Exile the top three cards of your library. Creature cards exiled this way gain \"You may cast this card from exile as long as you control a Lukka planeswalker.\"\n−2: Exile target creature you control, then reveal cards from the top of your library until you reveal a creature card with greater mana value. Put that card onto the battlefield and the rest on the bottom of your library in a random order.\n−7: Each creature you control deals damage equal to its power to each opponent.", "5", []],
  ["Vivien, Monsters' Advocate", "{3}{G}{G}", "Legendary Planeswalker — Vivien", "You may look at the top card of your library any time.\nYou may cast creature spells from the top of your library.\n+1: Create a 3/3 green Beast creature token. Put your choice of a reach counter, a vigilance counter, or a trample counter on it.\n−2: When you next cast a creature spell this turn, search your library for a creature card with lesser mana value, put it onto the battlefield, then shuffle.", "3", []],
  ["Chandra, Dressed to Kill", "{1}{R}{R}", "Legendary Planeswalker — Chandra", "+1: Add {R}. Chandra deals 1 damage to up to one target player or planeswalker.\n+1: Exile the top card of your library. If it's red, you may cast it this turn.\n−7: Exile the top five cards of your library. You may cast red spells from among them this turn. You get an emblem with \"Whenever you cast a red spell, this emblem deals X damage to any target, where X is the amount of mana spent to cast that spell.\"", "3", []],
  ["Tamiyo, Compleated Sage", "{2}{G}{G/U/P}{U}", "Legendary Planeswalker — Tamiyo", "Compleated ({G/U/P} can be paid with {G}, {U}, or 2 life. If life was paid, this planeswalker enters with two fewer loyalty counters.)\n+1: Tap up to one target artifact or creature. It doesn't untap during its controller's next untap step.\n−X: Exile target nonland permanent card with mana value X from your graveyard. Create a token that's a copy of that card.\n−7: Create Tamiyo's Notebook, a legendary colorless Book artifact token with \"Spells you cast cost {2} less to cast\" and \"{T}: Draw a card.\"", "5", ["Compleated"]],
  ["Chandra, Hope's Beacon", "{4}{R}{R}", "Legendary Planeswalker — Chandra", "Whenever you cast an instant or sorcery spell, copy it. You may choose new targets for the copy. This ability triggers only once each turn.\n+2: Add two mana in any combination of colors.\n+1: Exile the top five cards of your library. Until the end of your next turn, you may cast an instant or sorcery spell from among those exiled cards.\n−X: Chandra deals X damage to each of up to two targets.", "5", []],
  ["Teferi, Who Slows the Sunset", "{2}{W}{U}", "Legendary Planeswalker — Teferi", "+1: Choose up to one target artifact, up to one target creature, and up to one target land. Untap the chosen permanents you control. Tap the chosen permanents you don't control. You gain 2 life.\n−2: Look at the top three cards of your library. Put one of them into your hand and the rest on the bottom of your library in any order.\n−7: You get an emblem with \"Untap all permanents you control during each opponent's untap step\" and \"You draw a card during each opponent's draw step.\"", "4", []]
];
const EXTRA = [
  ["Monk of the Open Hand", "{W}", "Creature — Elf Monk", "Flurry of Blows — Whenever you cast your second spell each turn, put a +1/+1 counter on this creature.", "1/1", []],
  ["Glorious Anthem", "{1}{W}{W}", "Enchantment", "Creatures you control get +1/+1.", null, []],
  ["Holy Strength", "{W}", "Enchantment — Aura", "Enchant creature\nEnchanted creature gets +1/+2.", null, ["Enchant"]]
];
const db = dbWith([...WALKERS, ...EXTRA]);
const T = table({ ...Object.fromEntries(WALKERS.map((r) => [r[0], 2])), 'Monk of the Open Hand': 2, 'Glorious Anthem': 1, 'Holy Strength': 2, Pacifism: 1, 'Grizzly Bears': 4, 'Hill Giant': 2, 'Serra Angel': 1, 'Wind Drake': 2, 'Craw Wurm': 2, Ornithopter: 2, Divination: 3, Shock: 4, 'Lightning Bolt': 2, Forest: 8, Island: 8, Mountain: 8, Plains: 6, Swamp: 2 }, db);
const { playing, obj, put, resolveAll, zone, choiceOf, cast, lands, tokens } = T;
const walker = (g, me, name, loyalty) => { const u = put(g, me, name); obj(g, u).counters.loyalty = loyalty; return u; };
const ab = (g, me, u, loyalty, i = 0) => (g.stateFor(me).mana.abilities[u] || []).filter((x) => x.loyalty === loyalty)[i];
// (loyaltyTurn reset: each test uses a walker more than once in one turn, as if on later turns)
const use = (g, me, u, loyalty, extra = {}, i = 0) => { delete obj(g, u).loyaltyTurn; const a = ab(g, me, u, loyalty, i); assert.ok(a && !a.manual, `${loyalty} is scripted`); g.act(me, { type: 'activate', uid: u, index: a.index, ...extra }); resolveAll(g); };
const answer = (g, pid, pickFn) => { const c = choiceOf(g, pid); assert.ok(c, 'a choice is open'); g.act(pid, { type: 'choose', id: c.id, values: pickFn(c.options) }); resolveAll(g); };
const endTurn = (g) => {
  const p = g.turn.active;
  for (const u of zone(g, p, 'hand').slice(7)) g.act(p, { type: 'move', uid: u, to: 'library' });
  for (let i = 0; i < 20 && g.turn.active === p; i++) {
    if (choiceOf(g, p)) answer(g, p, (o) => [o[0].value]);
    else if (g.turn.step === 'attackers' && g.combat && !g.combat.declared) g.act(p, { type: 'declareAttackers' });
    else g.act(p, { type: 'nextStep' });
    resolveAll(g);
  }
};
const attackWith = (g, me, them, uids) => {
  g.act(me, { type: 'nextStep', to: 'attackers' }); resolveAll(g);
  for (const u of uids) g.act(me, { type: 'attack', uid: u, target: them });
  g.act(me, { type: 'declareAttackers' }); resolveAll(g);
  g.act(them, { type: 'declareBlockers' }); resolveAll(g);
  g.act(me, { type: 'combatDamage' }); resolveAll(g);
};
const onField = (g, u) => obj(g, u)?.zone === 'battlefield';
const hand = (g, p) => zone(g, p.id ?? p, 'hand').length;
const named = (g, pid, z, name) => zone(g, pid, z).filter((v) => obj(g, v).card === T.ref(name));
const toZone = (g, pid, name, z) => { const u = T.toHand(g, pid, name); g.act(pid, { type: 'move', uid: u, to: z }); return (z === 'exile' ? g.zones.exile : zone(g, pid, z)).findLast((v) => obj(g, v).card === T.ref(name)); };
const toTop = (g, pid, name) => { const lib = zone(g, pid, 'library'); const u = lib.find((v) => obj(g, v).card === T.ref(name)) ?? (() => { const h = T.toHand(g, pid, name); g.act(pid, { type: 'move', uid: h, to: 'library' }); return zone(g, pid, 'library').find((v) => obj(g, v).card === T.ref(name)); })(); lib.splice(lib.indexOf(u), 1); lib.unshift(u); return u; };
const loyalty = (g, u) => obj(g, u).counters.loyalty;

const pt = (g, u) => { const c = characteristics(g, obj(g, u)); return [c.power, c.toughness]; };
const kw = (g, u, k) => characteristics(g, obj(g, u)).keywords.has(k);
const life = (g, p) => g.playerById(p.id ?? p).life;
const mine = (g, pid, name) => g.zones.battlefield.filter((u) => obj(g, u).controller === pid && obj(g, u).card === T.ref(name));
// answer every open "you may" choice with nothing
const declineAll = (g, pid) => { for (let i = 0; i < 10 && choiceOf(g, pid); i++) answer(g, pid, () => []); };

const answerAll = (g, pid) => { for (let i = 0; i < 10 && choiceOf(g, pid); i++) answer(g, pid, (o) => o.map((x) => x.value)); };
const toMain = (g, me) => { if (g.turn.step !== 'main1') { g.act(me, { type: 'nextStep', to: 'main1' }); resolveAll(g); } };

// a copy's "choose new targets": keep the player
const keepTargets = (g, pid, t) => { for (let i = 0; i < 10 && choiceOf(g, pid); i++) answer(g, pid, (o) => [(o.find((x) => x.value === t) || o[0]).value]); resolveAll(g); };
const attach = (g, aura, host) => { obj(g, aura).attachedTo = host; };

test('Duet batch 12: every loyalty ability is scripted', () => {
  for (const [name] of WALKERS) assert.equal(scriptStatus(db.named(name)), 'full', name);
});

test('Estrid, the Masked: +2 untaps enchanted permanents, −1 makes an umbra-armor Mask, −7 mills and returns enchantments then Auras', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const e = walker(g, a.id, 'Estrid, the Masked', 20);
  const bears = put(g, a.id, 'Grizzly Bears'), drake = put(g, a.id, 'Wind Drake');
  const hs = put(g, a.id, 'Holy Strength'); attach(g, hs, bears);
  obj(g, bears).tapped = true; obj(g, drake).tapped = true;
  use(g, a.id, e, 2);
  assert.equal(obj(g, bears).tapped, false, 'the enchanted creature untapped');
  assert.equal(obj(g, drake).tapped, true, 'the other stayed tapped');
  // −1: "another target permanent"; the Mask's umbra armor saves it from Lightning Bolt
  assert.ok(!ab(g, a.id, e, -1).targets.includes(e), 'not Estrid herself');
  use(g, a.id, e, -1, { targets: [drake] });
  const [mask] = tokens(g, 'Mask');
  assert.ok(mask && mask.attachedTo === drake && /Aura/.test(characteristics(g, mask).type));
  EFFECTS.destroy(g, { controller: b.id, targets: [drake], name: 'test' }, true, { to: 'target' });
  resolveAll(g);
  assert.ok(onField(g, drake), 'the Mask went instead');
  assert.equal(tokens(g, 'Mask').length, 0);
  // −7: Glorious Anthem comes back, then Holy Strength (one creature to enchant, so it goes on that)
  g.act(a.id, { type: 'move', uid: hs, to: 'graveyard' });
  g.act(a.id, { type: 'move', uid: drake, to: 'graveyard' });
  toTop(g, a.id, 'Glorious Anthem');
  use(g, a.id, e, -7);
  const [anthem] = T.onField(g, 'Glorious Anthem');
  assert.ok(anthem, 'the enchantment returned');
  const back = T.onField(g, 'Holy Strength'); // the other copy may have been milled too
  assert.ok(back.length >= 1 && back.every((u) => obj(g, u).attachedTo === bears));
  assert.deepEqual(pt(g, bears), [3 + back.length, 3 + 2 * back.length], '+1/+1 anthem and +1/+2 for each aura');
});

test('Estrid −7: with several permanents an Aura could enchant, its owner chooses; nothing to enchant leaves it', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const e = walker(g, a.id, 'Estrid, the Masked', 20);
  const mineB = put(g, a.id, 'Grizzly Bears'), theirs = put(g, b.id, 'Hill Giant');
  toTop(g, a.id, 'Pacifism');
  delete obj(g, e).loyaltyTurn;
  g.act(a.id, { type: 'activate', uid: e, index: ab(g, a.id, e, -7).index }); resolveAll(g);
  const c = choiceOf(g, a.id);
  assert.ok(c && c.options.some((o) => o.value === theirs) && c.options.some((o) => o.value === mineB));
  answer(g, a.id, () => [theirs]);
  assert.equal(obj(g, T.onField(g, 'Pacifism')[0]).attachedTo, theirs);
  // no creature: an Aura stays in the graveyard
  const { g: g2, a: a2 } = playing();
  toMain(g2, a2.id);
  for (const u of g2.zones.battlefield.filter((u) => /Creature/.test(characteristics(g2, obj(g2, u)).type))) g2.act(obj(g2, u).controller, { type: 'move', uid: u, to: 'graveyard' });
  const e2 = walker(g2, a2.id, 'Estrid, the Masked', 20);
  toTop(g2, a2.id, 'Holy Strength');
  use(g2, a2.id, e2, -7);
  assert.equal(T.onField(g2, 'Holy Strength').length, 0);
});

test('Grand Master of Flowers: a 7/7 flying Dragon God at seven loyalty; +1 stops a creature attacking and blocking; +1 finds Monk of the Open Hand', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const m = walker(g, a.id, 'Grand Master of Flowers', 6);
  assert.ok(!characteristics(g, obj(g, m)).creature, 'six loyalty: a planeswalker only');
  obj(g, m).counters.loyalty = 7;
  const c = characteristics(g, obj(g, m));
  assert.ok(c.creature && /Dragon/.test(c.type) && /God/.test(c.type) && /Planeswalker/.test(c.type));
  assert.deepEqual([c.power, c.toughness], [7, 7]);
  assert.ok(kw(g, m, 'flying') && kw(g, m, 'indestructible'));
  const drake = put(g, b.id, 'Wind Drake'), angel = put(g, b.id, 'Serra Angel');
  const a1 = ab(g, a.id, m, 1, 0);
  assert.ok(a1.targets.includes(drake) && !a1.targets.includes(angel), 'not a creature with vigilance');
  use(g, a.id, m, 1, { targets: [drake] }, 0);
  assert.ok(obj(g, drake).untilTurn.some((x) => x.cantAttack) && obj(g, drake).cantBlockUntil);
  // +1: Monk in the graveyard, taken from there (no shuffle needed)
  const monk = toZone(g, a.id, 'Monk of the Open Hand', 'graveyard');
  const h = hand(g, a), monks = named(g, a.id, 'hand', 'Monk of the Open Hand').length;
  use(g, a.id, m, 1, {}, 1);
  const ch = choiceOf(g, a.id);
  assert.ok(ch.options.some((o) => o.value === monk));
  answer(g, a.id, () => [monk]);
  assert.equal(hand(g, a), h + 1);
  assert.equal(named(g, a.id, 'hand', 'Monk of the Open Hand').length, monks + 1);
  // and from the library
  toTop(g, a.id, 'Monk of the Open Hand');
  const inHand = named(g, a.id, 'hand', 'Monk of the Open Hand').length;
  use(g, a.id, m, 1, {}, 1);
  answer(g, a.id, (o) => [o.find((x) => x.value !== 'none').value]);
  assert.equal(named(g, a.id, 'hand', 'Monk of the Open Hand').length, inHand + 1);
});

test('Lukka, Coppercoat Outcast: +1 exiles three, its creatures castable while you control a Lukka; −2 trades up; −7 hits each opponent', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const l = walker(g, a.id, 'Lukka, Coppercoat Outcast', 20);
  toTop(g, a.id, 'Hill Giant'); toTop(g, a.id, 'Shock'); toTop(g, a.id, 'Grizzly Bears');
  use(g, a.id, l, 1);
  const ex = g.zones.exile.slice(-3).map((u) => obj(g, u));
  const bear = ex.find((o) => o.card === T.ref('Grizzly Bears')), shock = ex.find((o) => o.card === T.ref('Shock'));
  assert.ok(playableFromExile(g, bear, a.id), 'a creature card: castable');
  assert.ok(!playableFromExile(g, shock, a.id), 'not an instant');
  g.act(a.id, { type: 'move', uid: l, to: 'graveyard' });
  assert.ok(!playableFromExile(g, bear, a.id), 'not without a Lukka');
  const l2 = walker(g, a.id, 'Lukka, Coppercoat Outcast', 20);
  assert.ok(playableFromExile(g, bear, a.id), 'another Lukka will do');
  T.lands(g, a.id, 'Forest', 'Forest');
  g.act(a.id, { type: 'cast', uid: bear.uid }); resolveAll(g);
  assert.equal(T.onField(g, 'Grizzly Bears').length, 1);
  // −2: exile a 2-drop, reveal until a creature with greater mana value
  const mine = T.onField(g, 'Grizzly Bears')[0];
  toTop(g, a.id, 'Hill Giant'); toTop(g, a.id, 'Grizzly Bears'); toTop(g, a.id, 'Divination');
  const lib = zone(g, a.id, 'library').length;
  use(g, a.id, l2, -2, { targets: [mine] });
  assert.equal(obj(g, mine)?.zone === 'battlefield', false, 'exiled');
  const giant = T.onField(g, 'Hill Giant');
  assert.equal(giant.length, 1, 'Hill Giant (4) came in');
  assert.equal(zone(g, a.id, 'library').length, lib - 1);
  const tail = zone(g, a.id, 'library').slice(-2).map((u) => obj(g, u).card).sort();
  assert.deepEqual(tail, [T.ref('Divination'), T.ref('Grizzly Bears')].sort(), 'the rest went to the bottom');
  // −7: each creature you control deals its power to each opponent
  put(g, a.id, 'Grizzly Bears');
  const before = life(g, b);
  use(g, a.id, l2, -7);
  assert.equal(life(g, b), before - 5, 'Hill Giant 3 and Grizzly Bears 2');
});

test("Vivien, Monsters' Advocate: casts creatures from the top, +1 Beast with a chosen counter, −2 fetches a cheaper creature once", () => {
  const { g, a } = playing();
  toMain(g, a.id);
  const v = walker(g, a.id, "Vivien, Monsters' Advocate", 20);
  toTop(g, a.id, 'Grizzly Bears');
  const top = zone(g, a.id, 'library')[0];
  T.lands(g, a.id, 'Forest', 'Forest');
  g.act(a.id, { type: 'cast', uid: top }); resolveAll(g);
  assert.equal(T.onField(g, 'Grizzly Bears').length, 1, 'cast from the top of the library');
  use(g, a.id, v, 1);
  answer(g, a.id, (o) => [o.find((x) => x.value === 'trample').value]);
  const [beast] = tokens(g, 'Beast');
  assert.ok(beast && kw(g, beast.uid, 'trample') && !kw(g, beast.uid, 'reach'));
  assert.deepEqual(pt(g, beast.uid), [3, 3]);
  // −2: Hill Giant (4) finds a creature of 3 or less
  toTop(g, a.id, 'Grizzly Bears'); // one is there to find, however the deck was shuffled
  use(g, a.id, v, -2);
  T.lands(g, a.id, 'Mountain', 'Mountain', 'Mountain', 'Mountain');
  cast(g, a.id, 'Hill Giant'); resolveAll(g);
  const c = choiceOf(g, a.id);
  assert.ok(c, 'the search is offered');
  assert.ok(c.options.every((o) => !/Hill Giant|Craw Wurm|Serra Angel/.test(o.label)), 'only lesser mana value');
  const bears = T.onField(g, 'Grizzly Bears').length;
  answer(g, a.id, (o) => [o.find((x) => x.label === 'Grizzly Bears').value]);
  resolveAll(g);
  assert.equal(T.onField(g, 'Grizzly Bears').length, bears + 1);
  // only the next creature spell
  T.lands(g, a.id, 'Forest', 'Forest');
  cast(g, a.id, 'Grizzly Bears'); resolveAll(g);
  assert.ok(!choiceOf(g, a.id), 'no second search');
});

test('Chandra, Dressed to Kill: +1 adds {R} and pings, +1 exiles the top card castable if red, −7 emblem burns for the mana spent', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const c = walker(g, a.id, 'Chandra, Dressed to Kill', 20);
  const before = life(g, b);
  use(g, a.id, c, 1, { targets: [b.id] }, 0);
  assert.equal(life(g, b), before - 1);
  assert.equal(a.manaPool.R, 1);
  use(g, a.id, c, 1, { targets: [] }, 0);
  assert.equal(life(g, b), before - 1, 'up to one: no target is fine');
  toTop(g, a.id, 'Shock');
  use(g, a.id, c, 1, {}, 1);
  const s = obj(g, g.zones.exile.at(-1));
  assert.equal(s.card, T.ref('Shock'));
  assert.ok(playableFromExile(g, s, a.id));
  toTop(g, a.id, 'Grizzly Bears');
  use(g, a.id, c, 1, {}, 1);
  assert.ok(!playableFromExile(g, obj(g, g.zones.exile.at(-1)), a.id), 'a green card: not castable');
  // −7
  for (const n of ['Shock', 'Hill Giant', 'Forest', 'Divination', 'Lightning Bolt']) toTop(g, a.id, n);
  use(g, a.id, c, -7);
  const five = g.zones.exile.slice(-5).map((u) => obj(g, u));
  assert.deepEqual(five.filter((o) => playableFromExile(g, o, a.id)).map((o) => o.card).sort(), [T.ref('Hill Giant'), T.ref('Lightning Bolt'), T.ref('Shock')].sort());
  assert.ok(a.emblems.some((em) => /mana spent/.test(em.text)));
  T.lands(g, a.id, 'Mountain', 'Mountain', 'Mountain', 'Mountain');
  const giant = five.find((o) => o.card === T.ref('Hill Giant'));
  const was = life(g, b);
  g.act(a.id, { type: 'cast', uid: giant.uid }); resolveAll(g);
  if (choiceOf(g, a.id)) answer(g, a.id, (o) => [o.find((x) => x.value === b.id).value]);
  resolveAll(g);
  assert.equal(life(g, b), was - 4, 'four mana spent: four damage');
});

test('Tamiyo, Compleated Sage: +1 taps and freezes, −X copies a graveyard permanent of mana value X, −7 makes the Notebook', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const t = walker(g, a.id, 'Tamiyo, Compleated Sage', 20);
  const giant = put(g, b.id, 'Hill Giant');
  use(g, a.id, t, 1, { targets: [giant] });
  assert.ok(obj(g, giant).tapped && obj(g, giant).skipNextUntap);
  // −X
  const gb = toZone(g, a.id, 'Grizzly Bears', 'graveyard');
  const xab = (g.stateFor(a.id).mana.abilities[t] || []).find((x) => x.loyalty === '−X');
  assert.ok(xab && xab.targets.includes(gb));
  delete obj(g, t).loyaltyTurn;
  g.act(a.id, { type: 'activate', uid: t, index: xab.index, x: 3, targets: [gb] }); resolveAll(g);
  assert.equal(obj(g, gb).zone, 'graveyard', 'mana value 2, not 3: nothing happens');
  assert.equal(loyalty(g, t), 18);
  delete obj(g, t).loyaltyTurn;
  g.act(a.id, { type: 'activate', uid: t, index: xab.index, x: 2, targets: [gb] }); resolveAll(g);
  assert.notEqual(obj(g, gb)?.zone, 'graveyard', 'exiled');
  const copies = g.zones.battlefield.map((u) => obj(g, u)).filter((o) => o.token && o.controller === a.id && characteristics(g, o).name === 'Grizzly Bears');
  assert.equal(copies.length, 1);
  assert.equal(loyalty(g, t), 16);
  // −7: the Notebook
  use(g, a.id, t, -7);
  const [book] = g.zones.battlefield.map((u) => obj(g, u)).filter((o) => o.token?.name === 'Tamiyo’s Notebook');
  assert.ok(book && /Legendary/.test(characteristics(g, book).type) && /Artifact/.test(characteristics(g, book).type));
  T.lands(g, a.id, 'Mountain', 'Mountain');
  cast(g, a.id, 'Hill Giant'); resolveAll(g);
  assert.equal(T.onField(g, 'Hill Giant').filter((u) => obj(g, u).controller === a.id).length, 1, '{3}{R} for two lands');
  const h = hand(g, a);
  const draw = (g.stateFor(a.id).mana.abilities[book.uid] || []).find((x) => /Draw a card/.test(x.text));
  g.act(a.id, { type: 'activate', uid: book.uid, index: draw.index }); resolveAll(g);
  assert.equal(hand(g, a), h + 1);
});

test("Chandra, Hope's Beacon: copies the first instant or sorcery each turn, +2 mana, +1 one spell from five, −X hits two targets", () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const c = walker(g, a.id, "Chandra, Hope's Beacon", 20);
  T.lands(g, a.id, 'Mountain', 'Mountain');
  const before = life(g, b);
  cast(g, a.id, 'Shock', { targets: [b.id] }); resolveAll(g);
  keepTargets(g, a.id, b.id);
  assert.equal(life(g, b), before - 4, 'Shock and its copy');
  cast(g, a.id, 'Shock', { targets: [b.id] }); resolveAll(g);
  keepTargets(g, a.id, b.id);
  assert.equal(life(g, b), before - 6, 'only once each turn');
  // +2
  use(g, a.id, c, 2);
  for (let i = 0; i < 4 && choiceOf(g, a.id); i++) answer(g, a.id, (o) => [o[0].value]);
  const pool = Object.values(a.manaPool).reduce((s, n) => s + (n || 0), 0);
  assert.equal(pool, 2);
  for (const k of Object.keys(a.manaPool)) a.manaPool[k] = 0;
  // +1
  for (const n of ['Shock', 'Divination', 'Grizzly Bears', 'Lightning Bolt', 'Forest']) toTop(g, a.id, n);
  use(g, a.id, c, 1);
  const five = g.zones.exile.slice(-5).map((u) => obj(g, u));
  const ok = five.filter((o) => playableFromExile(g, o, a.id));
  assert.deepEqual(ok.map((o) => o.card).sort(), [T.ref('Divination'), T.ref('Lightning Bolt'), T.ref('Shock')].sort());
  assert.ok(ok.every((o) => o.playableBy.untilNext));
  T.lands(g, a.id, 'Mountain');
  const bolt = ok.find((o) => o.card === T.ref('Lightning Bolt'));
  g.act(a.id, { type: 'cast', uid: bolt.uid, targets: [b.id] }); resolveAll(g);
  keepTargets(g, a.id, b.id);
  assert.ok(ok.filter((o) => o !== bolt).every((o) => !playableFromExile(g, o, a.id)), 'only one of them');
  // −X: 3 damage to each of two targets
  const giant = put(g, b.id, 'Hill Giant');
  const was = life(g, b);
  delete obj(g, c).loyaltyTurn;
  const xab = (g.stateFor(a.id).mana.abilities[c] || []).find((x) => x.loyalty === '−X');
  g.act(a.id, { type: 'activate', uid: c, index: xab.index, x: 3, targets: [b.id, giant] }); resolveAll(g);
  assert.equal(life(g, b), was - 3);
  assert.equal(onField(g, giant), false, 'the 3/3 died');
});

test('Teferi, Who Slows the Sunset: +1 untaps yours and taps theirs, one of each kind; −2 picks one of three; −7 untaps and draws on their turns', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const t = walker(g, a.id, 'Teferi, Who Slows the Sunset', 20);
  const [land] = T.lands(g, a.id, 'Island');
  obj(g, land).tapped = true;
  const giant = put(g, b.id, 'Hill Giant'), thopter = put(g, b.id, 'Ornithopter'), bears = put(g, b.id, 'Grizzly Bears');
  const lv = life(g, a);
  use(g, a.id, t, 1, { targets: [land, giant, thopter] });
  assert.equal(obj(g, land).tapped, false);
  assert.ok(obj(g, giant).tapped && obj(g, thopter).tapped, 'the creature and the artifact (an artifact creature counts as the artifact)');
  assert.equal(life(g, a), lv + 2);
  // two creatures (no artifact among them): only one is tapped
  obj(g, giant).tapped = false;
  use(g, a.id, t, 1, { targets: [giant, bears] });
  assert.equal([giant, bears].filter((u) => obj(g, u).tapped).length, 1);
  // −2
  const h = hand(g, a), lib = zone(g, a.id, 'library').length;
  use(g, a.id, t, -2);
  answer(g, a.id, (o) => [o[0].value]);
  assert.equal(hand(g, a), h + 1);
  assert.equal(zone(g, a.id, 'library').length, lib - 1);
  // −7: on the opponent's turn, untap everything of yours and draw in their draw step
  use(g, a.id, t, -7);
  obj(g, land).tapped = true;
  const mine = Math.min(hand(g, a), 7); // endTurn discards down to seven
  endTurn(g);
  assert.equal(g.turn.active, b.id);
  assert.equal(obj(g, land).tapped, false, 'untapped in their untap step');
  for (let i = 0; i < 5 && g.turn.step !== 'main1'; i++) { g.act(b.id, { type: 'nextStep' }); resolveAll(g); }
  assert.equal(hand(g, a), mine + 1, 'a card in their draw step');
});
