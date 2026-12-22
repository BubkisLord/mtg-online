// Planeswalkers, Duet batch 13 (scripts-pw-duet.js): Lolth Spider Queen, Vivien Arkbow Ranger, Karn Living Legacy,
// Kaya the Inexorable, Niko Aris, Tevesh Szat Doom of Fools, Jeska Thrice Reborn, Wrenn and Realmbreaker.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { characteristics } from '../server/game/layers.js';
import { EFFECTS } from '../server/game/effects.js';
import { moveObject } from '../server/game/zones.js';
import { castableFor, landsElsewhereFor } from '../server/game/mana.js';
import { syncStack } from '../server/game/stack.js';
const settle = (g) => syncStack(g);
import { scriptStatus } from '../server/cards/status.js';

const WALKERS = [
  ["Lolth, Spider Queen","{3}{B}{B}","Legendary Planeswalker — Lolth","Whenever a creature you control dies, put a loyalty counter on Lolth.\n0: You draw a card and you lose 1 life.\n−3: Create two 2/1 black Spider creature tokens with reach and menace.\n−8: You get an emblem with \"Whenever an opponent is dealt combat damage by one or more creatures you control, if that player lost less than 8 life this turn, they lose life equal to the difference.\"","4",[]],
  ["Vivien, Arkbow Ranger","{1}{G}{G}{G}","Legendary Planeswalker — Vivien","+1: Distribute two +1/+1 counters among up to two target creatures. They gain trample until end of turn.\n−3: Target creature you control deals damage equal to its power to target creature or planeswalker.\n−5: You may reveal a creature card you own from outside the game and put it into your hand.","4",[]],
  ["Karn, Living Legacy","{4}","Legendary Planeswalker — Karn","+1: Create a tapped Powerstone token. (It's an artifact with \"{T}: Add {C}. This mana can't be spent to cast a nonartifact spell.\")\n−1: Pay any amount of mana. Look at that many cards from the top of your library, then put one of those cards into your hand and the rest on the bottom of your library in a random order.\n−7: You get an emblem with \"Tap an untapped artifact you control: This emblem deals 1 damage to any target.\"","4",[]],
  ["Kaya the Inexorable","{3}{W}{B}","Legendary Planeswalker — Kaya","+1: Put a ghostform counter on up to one target nontoken creature. It gains \"When this creature dies or is put into exile, return it to its owner's hand and create a 1/1 white Spirit creature token with flying.\"\n−3: Exile target nonland permanent.\n−7: You get an emblem with \"At the beginning of your upkeep, you may cast a legendary spell from your hand, from your graveyard, or from among cards you own in exile without paying its mana cost.\"","5",[]],
  ["Niko Aris","{X}{W}{U}{U}","Legendary Planeswalker — Niko","When Niko Aris enters, create X Shard tokens. (They're enchantments with \"{2}, Sacrifice this token: Scry 1, then draw a card.\")\n+1: Up to one target creature you control can't be blocked this turn. Whenever that creature deals damage this turn, return it to its owner's hand.\n−1: Niko Aris deals 2 damage to target tapped creature for each card you've drawn this turn.\n−1: Create a Shard token.","3",["Scry"]],
  ["Tevesh Szat, Doom of Fools","{4}{B}","Legendary Planeswalker — Szat","+2: Create two 0/1 black Thrull creature tokens.\n+1: You may sacrifice another creature or planeswalker. If you do, draw two cards, then draw another card if the sacrificed permanent was a commander.\n−10: Gain control of all commanders. Put all commanders from the command zone onto the battlefield under your control.\nTevesh Szat, Doom of Fools can be your commander.\nPartner","4",["Partner"]],
  ["Jeska, Thrice Reborn","{2}{R}","Legendary Planeswalker — Jeska","Jeska enters with a loyalty counter on her for each time you've cast a commander from the command zone this game.\n0: Choose target creature. Until your next turn, if that creature would deal combat damage to one of your opponents, it deals triple that damage to that player instead.\n−X: Jeska deals X damage to each of up to three targets.\nJeska, Thrice Reborn can be your commander.\nPartner","0",["Partner"]],
  ["Wrenn and Realmbreaker","{1}{G}{G}","Legendary Planeswalker — Wrenn","Lands you control have \"{T}: Add one mana of any color.\"\n+1: Up to one target land you control becomes a 3/3 Elemental creature with vigilance, hexproof, and haste until your next turn. It's still a land.\n−2: Mill three cards. You may put a permanent card from among the milled cards into your hand.\n−7: You get an emblem with \"You may play lands and cast permanent spells from your graveyard.\"","4",["Mill"]],
];
const EXTRA = [
  ["Isamaru, Hound of Konda", "{W}", "Legendary Creature — Dog", "", "2/2", []],
];
const db = dbWith([...WALKERS, ...EXTRA]);
const T = table({ ...Object.fromEntries(WALKERS.map((r) => [r[0], 2])), 'Isamaru, Hound of Konda': 2, 'Grizzly Bears': 4, 'Hill Giant': 3, 'Serra Angel': 2, 'Wind Drake': 2, Ornithopter: 2, Divination: 2, Shock: 4, Forest: 8, Island: 8, Mountain: 6, Plains: 8, Swamp: 4 }, db);
const { playing, obj, put, resolveAll, zone, choiceOf, cast, lands, tokens, sources } = T;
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
const toMain2 = (g, me) => { g.act(me, { type: 'nextStep', to: 'main2' }); resolveAll(g); };
const toMain = (g, me) => { if (g.turn.step !== 'main1') { g.act(me, { type: 'nextStep', to: 'main1' }); resolveAll(g); } };

// a copy's "choose new targets": keep the player
const keepTargets = (g, pid, t) => { for (let i = 0; i < 10 && choiceOf(g, pid); i++) answer(g, pid, (o) => [(o.find((x) => x.value === t) || o[0]).value]); resolveAll(g); };
const attach = (g, aura, host) => { obj(g, aura).attachedTo = host; };

const ghost = (g, pid, name) => zone(g, pid, 'hand').find((u) => obj(g, u).card === T.ref(name));

test('Duet batch 13: every loyalty ability is scripted', () => {
  for (const [name] of WALKERS) assert.equal(scriptStatus(db.named(name)), 'full', name);
});

test('Lolth, Spider Queen: a creature dying adds loyalty, 0 draws and costs 1 life, −3 makes Spiders, −8 tops opponents up to 8 life lost', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const l = walker(g, a.id, 'Lolth, Spider Queen', 4);
  const bears = put(g, a.id, 'Grizzly Bears');
  EFFECTS.destroy(g, { controller: b.id, targets: [bears], name: 'test' }, true, { to: 'target' });
  settle(g); resolveAll(g);
  assert.equal(loyalty(g, l), 5, 'a creature of mine died');
  const h = hand(g, a), lf = life(g, a);
  use(g, a.id, l, 0);
  assert.equal(hand(g, a), h + 1);
  assert.equal(life(g, a), lf - 1);
  use(g, a.id, l, -3);
  const spiders = tokens(g, 'Spider');
  assert.equal(spiders.length, 2);
  assert.deepEqual(pt(g, spiders[0].uid), [2, 1]);
  assert.ok(kw(g, spiders[0].uid, 'menace') && kw(g, spiders[0].uid, 'reach'));
  obj(g, l).counters.loyalty = 8;
  use(g, a.id, l, -8);
  assert.equal(g.playerById(a.id).emblems.length, 1);
  // Shock first (2 lost), then 3 from Hill Giant: 5 lost, so the emblem takes 3 more
  lands(g, a.id, 'Mountain');
  cast(g, a.id, 'Shock', { targets: [b.id] }); resolveAll(g);
  assert.equal(life(g, b), 18);
  const giant = put(g, a.id, 'Hill Giant');
  attackWith(g, a.id, b.id, [giant]);
  resolveAll(g);
  assert.equal(life(g, b), 12, '8 lost this turn in all');
});

test('Lolth, Spider Queen −8: nothing more once the player has lost 8', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const l = walker(g, a.id, 'Lolth, Spider Queen', 8);
  use(g, a.id, l, -8);
  g.playerById(b.id).life = 10; resolveAll(g); // lost 10 already
  const giant = put(g, a.id, 'Hill Giant');
  attackWith(g, a.id, b.id, [giant]);
  resolveAll(g);
  assert.equal(life(g, b), 7, 'only the combat damage');
});

test('Vivien, Arkbow Ranger: +1 spreads two counters and trample, −3 bites, −5 takes a creature from the sideboard', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const v = walker(g, a.id, 'Vivien, Arkbow Ranger', 10);
  const bears = put(g, a.id, 'Grizzly Bears'), giant = put(g, a.id, 'Hill Giant');
  use(g, a.id, v, 1, { targets: [bears, giant] });
  assert.deepEqual(pt(g, bears), [3, 3]);
  assert.deepEqual(pt(g, giant), [4, 4]);
  assert.ok(kw(g, bears, 'trample') && kw(g, giant, 'trample'));
  use(g, a.id, v, 1, { targets: [bears] });
  assert.deepEqual(pt(g, bears), [5, 5], 'one target: both counters');
  // −3: the 4/4 Giant deals 4 to their Serra Angel
  const angel = put(g, b.id, 'Serra Angel');
  use(g, a.id, v, -3, { targets: [giant, angel] });
  assert.ok(!onField(g, angel));
  // −5: a creature card from outside the game (the sideboard); not Shock
  g.playerById(a.id).sideboard = [T.ref('Shock'), T.ref('Serra Angel')];
  const h = hand(g, a);
  use(g, a.id, v, -5);
  const c = choiceOf(g, a.id);
  assert.deepEqual(c.options.map((o) => o.label), ['Serra Angel', 'Take none']);
  answer(g, a.id, (o) => [o[0].value]);
  assert.equal(hand(g, a), h + 1);
  assert.equal(obj(g, zone(g, a.id, 'hand').at(-1)).card, T.ref('Serra Angel'));
  assert.deepEqual(g.playerById(a.id).sideboard, [T.ref('Shock')]);
});

test('Vivien, Arkbow Ranger −5: nothing outside the game in a deck with no sideboard', () => {
  const { g, a } = playing();
  toMain(g, a.id);
  assert.deepEqual(g.playerById(a.id).sideboard, [], 'the engine keeps the (empty) sideboard');
  const v = walker(g, a.id, 'Vivien, Arkbow Ranger', 5);
  use(g, a.id, v, -5);
  assert.ok(!choiceOf(g, a.id));
});

test('Karn, Living Legacy: +1 makes a tapped Powerstone, −1 digs X deep, −7 lets artifacts ping', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const k = walker(g, a.id, 'Karn, Living Legacy', 10);
  use(g, a.id, k, 1);
  const [ps] = tokens(g, 'Powerstone');
  assert.ok(ps && ps.tapped);
  // −1 for X = 3
  lands(g, a.id, 'Plains', 'Plains', 'Plains');
  const lib = zone(g, a.id, 'library').length, h = hand(g, a), top3 = zone(g, a.id, 'library').slice(0, 3);
  use(g, a.id, k, -1, { x: 3 });
  const c = choiceOf(g, a.id);
  assert.equal(c.options.length, 3);
  answer(g, a.id, (o) => [o[1].value]);
  assert.equal(hand(g, a), h + 1);
  assert.equal(zone(g, a.id, 'library').length, lib - 1);
  assert.ok(top3.filter((u) => u !== c.options[1].value).every((u) => zone(g, a.id, 'library').slice(-2).includes(u)), 'the rest on the bottom');
  // −7: each untapped artifact can be tapped for 1 damage
  obj(g, k).counters.loyalty = 7;
  use(g, a.id, k, -7);
  const orni = put(g, a.id, 'Ornithopter');
  obj(g, orni).summoningSick = true; // not a {T} cost: summoning sickness doesn't matter
  const ping = (g.stateFor(a.id).mana.abilities[orni] || []).find((x) => /emblem/.test(x.text));
  assert.ok(ping && ping.ok, 'Ornithopter has the emblem’s ability');
  g.act(a.id, { type: 'activate', uid: orni, index: ping.index, targets: [b.id] }); resolveAll(g);
  assert.equal(life(g, b), 19);
  assert.ok(obj(g, orni).tapped);
});

test('Kaya the Inexorable: +1 ghostform brings a creature back to hand with a Spirit when it dies or is exiled, −3 exiles', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const k = walker(g, a.id, 'Kaya the Inexorable', 10);
  const bears = put(g, a.id, 'Grizzly Bears');
  use(g, a.id, k, 1, { targets: [bears] });
  assert.equal(obj(g, bears).counters.ghostform, 1);
  EFFECTS.destroy(g, { controller: b.id, targets: [bears], name: 'test' }, true, { to: 'target' });
  settle(g); resolveAll(g);
  assert.ok(ghost(g, a.id, 'Grizzly Bears'), 'back in hand');
  assert.equal(tokens(g, 'Spirit').length, 1);
  assert.ok(kw(g, tokens(g, 'Spirit')[0].uid, 'flying'));
  // exiled by Kaya's own −3
  const giant = put(g, a.id, 'Hill Giant');
  use(g, a.id, k, 1, { targets: [giant] });
  use(g, a.id, k, -3, { targets: [giant] });
  assert.ok(ghost(g, a.id, 'Hill Giant'), 'back from exile');
  assert.equal(tokens(g, 'Spirit').length, 2);
  // a token can't get a ghostform counter; −3 exiles a nonland permanent
  assert.ok(!ab(g, a.id, k, 1).targets.includes(tokens(g, 'Spirit')[0].uid));
  const angel = put(g, b.id, 'Serra Angel');
  use(g, a.id, k, -3, { targets: [angel] });
  assert.ok(g.zones.exile.some((u) => obj(g, u).card === T.ref('Serra Angel')));
});

test('Kaya the Inexorable −7: at your upkeep, cast a legendary spell free from hand, graveyard or exile', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const k = walker(g, a.id, 'Kaya the Inexorable', 7);
  use(g, a.id, k, -7);
  toZone(g, a.id, 'Isamaru, Hound of Konda', 'graveyard');
  toZone(g, a.id, 'Tevesh Szat, Doom of Fools', 'exile');
  endTurn(g); endTurn(g);
  for (let i = 0; i < 6 && !choiceOf(g, a.id); i++) { g.act(a.id, { type: 'nextStep' }); resolveAll(g); }
  const c = choiceOf(g, a.id);
  assert.ok(c, 'asked at the upkeep');
  const labels = c.options.map((o) => o.label);
  assert.ok(labels.includes('Cast Isamaru, Hound of Konda from your graveyard free'), labels.join('; '));
  assert.ok(labels.includes('Cast Tevesh Szat, Doom of Fools from exile free'));
  assert.ok(!labels.some((x) => /Grizzly Bears|Hill Giant/.test(x)), 'only legendary spells');
  answer(g, a.id, (o) => [o.find((x) => /Isamaru/.test(x.label)).value]);
  resolveAll(g);
  assert.equal(T.onField(g, 'Isamaru, Hound of Konda').length, 1);
});

test('Niko Aris: X Shards on entering, +1 unblockable and back to hand after damage, −1 burns a tapped creature per card drawn, −1 a Shard', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  lands(g, a.id, 'Plains', 'Island', 'Island', 'Island', 'Island', 'Island', 'Island');
  cast(g, a.id, 'Niko Aris', { x: 2 }); resolveAll(g);
  const [n] = T.onField(g, 'Niko Aris');
  assert.equal(tokens(g, 'Shard').length, 2);
  assert.ok(/Enchantment/.test(characteristics(g, tokens(g, 'Shard')[0]).type));
  // a Shard: {2}, sacrifice: scry 1, then draw
  const shard = tokens(g, 'Shard')[0].uid, h = hand(g, a);
  const sa = g.stateFor(a.id).mana.abilities[shard][0];
  g.act(a.id, { type: 'activate', uid: shard, index: sa.index }); resolveAll(g);
  assert.ok(g.stateFor(a.id).peek, 'scry 1');
  g.act(a.id, { type: 'peekDone', bottom: [] }); resolveAll(g);
  assert.equal(hand(g, a), h + 1);
  assert.equal(tokens(g, 'Shard').length, 1);
  // +1: Grizzly Bears can't be blocked and returns after its damage
  const bears = put(g, a.id, 'Grizzly Bears');
  use(g, a.id, n, 1, { targets: [bears] });
  assert.ok(kw(g, bears, 'unblockable') || obj(g, bears).temp.keywords?.includes('unblockable'));
  attackWith(g, a.id, b.id, [bears]);
  resolveAll(g);
  assert.equal(life(g, b), 18);
  assert.ok(ghost(g, a.id, 'Grizzly Bears'), 'returned to hand');
  toMain2(g, a.id);
  // −1: 2 damage per card drawn this turn to a tapped creature
  const giant = put(g, b.id, 'Hill Giant');
  assert.ok(!ab(g, a.id, n, -1, 0).targets.includes(giant), 'untapped: not a target');
  obj(g, giant).tapped = true;
  g.turn.drawn = { [a.id]: 2 };
  use(g, a.id, n, -1, { targets: [giant] }, 0);
  assert.ok(!onField(g, giant), '4 damage');
  use(g, a.id, n, -1, {}, 1);
  assert.equal(tokens(g, 'Shard').length, 2);
});

test('Niko Aris +1: noncombat damage returns it too', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const n = walker(g, a.id, 'Niko Aris', 5); resolveAll(g);
  const giant = put(g, a.id, 'Hill Giant'), bears = put(g, b.id, 'Grizzly Bears');
  use(g, a.id, n, 1, { targets: [giant] });
  EFFECTS.fight(g, { controller: a.id, targets: [giant, bears], name: 'test' }, 'targets'); settle(g); resolveAll(g);
  assert.ok(ghost(g, a.id, 'Hill Giant'));
});

test('Tevesh Szat: +2 Thrulls, +1 sacrifices for two cards (three for a commander), −10 takes every commander', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const t = walker(g, a.id, 'Tevesh Szat, Doom of Fools', 20);
  use(g, a.id, t, 2);
  assert.equal(tokens(g, 'Thrull').length, 2);
  assert.deepEqual(pt(g, tokens(g, 'Thrull')[0].uid), [0, 1]);
  const bears = put(g, a.id, 'Grizzly Bears');
  let h = hand(g, a);
  use(g, a.id, t, 1);
  answer(g, a.id, (o) => [o.find((x) => x.value === bears).value]);
  assert.ok(!onField(g, bears));
  assert.equal(hand(g, a), h + 2);
  const giant = put(g, a.id, 'Hill Giant'); obj(g, giant).isCommander = true;
  h = hand(g, a);
  use(g, a.id, t, 1);
  answer(g, a.id, (o) => [o.find((x) => x.value === giant).value]);
  assert.equal(hand(g, a), h + 3, 'a commander: three cards');
  answer(g, a.id, () => ['stay']); // …and its owner is asked whether it goes to the command zone
  h = hand(g, a);
  use(g, a.id, t, 1);
  answer(g, a.id, (o) => [o.find((x) => x.value === 'none').value]);
  assert.equal(hand(g, a), h, 'sacrificed nothing');
  // −10: their commander on the battlefield and the one in the command zone
  const theirs = put(g, b.id, 'Serra Angel'); obj(g, theirs).isCommander = true;
  const { obj: cmd } = moveObject(g, obj(g, T.toHand(g, b.id, 'Wind Drake')), 'command', { by: null, quiet: true });
  cmd.isCommander = true;
  use(g, a.id, t, -10);
  assert.equal(obj(g, theirs).controller, a.id);
  const drake = g.zones.battlefield.map((u) => obj(g, u)).find((o) => o.card === T.ref('Wind Drake'));
  assert.ok(drake && drake.controller === a.id && drake.owner === b.id);
  assert.equal(zone(g, b.id, 'command').length, 0);
});

test('Jeska, Thrice Reborn: enters with a counter per commander cast, 0 triples combat damage to opponents, −X hits up to three', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  g.playerById(a.id).commanderCasts = 3;
  const [j] = [put(g, a.id, 'Jeska, Thrice Reborn')];
  assert.equal(loyalty(g, j), 3);
  const giant = put(g, a.id, 'Hill Giant');
  use(g, a.id, j, 0, { targets: [giant] });
  attackWith(g, a.id, b.id, [giant]);
  resolveAll(g);
  assert.equal(life(g, b), 11, '9 damage');
  toMain2(g, a.id);
  // −X for 2: a player and two creatures
  const bears = put(g, b.id, 'Grizzly Bears'), drake = put(g, b.id, 'Wind Drake');
  const ax = ab(g, a.id, j, '−X');
  delete obj(g, j).loyaltyTurn;
  g.act(a.id, { type: 'activate', uid: j, index: ax.index, x: 2, targets: [b.id, bears, drake] }); resolveAll(g);
  assert.equal(life(g, b), 9);
  assert.ok(!onField(g, bears) && !onField(g, drake));
  assert.equal(loyalty(g, j), 1);
  // the tripling ends as Jeska's controller's next turn begins
  endTurn(g); endTurn(g);
  assert.ok(!(obj(g, giant).untilTurn || []).some((e) => e.tripleToOpponents));
});

test('Wrenn and Realmbreaker: lands tap for any colour, +1 animates a land, −2 mills and keeps a permanent, −7 plays from the graveyard', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const w = walker(g, a.id, 'Wrenn and Realmbreaker', 10);
  const forest = put(g, a.id, 'Forest');
  const units = sources(g, a.id)[forest].units.flat();
  for (const c of ['W', 'U', 'B', 'R', 'G']) assert.ok(units.includes(c), c);
  use(g, a.id, w, 1, { targets: [forest] });
  assert.deepEqual(pt(g, forest), [3, 3]);
  const c = characteristics(g, obj(g, forest));
  assert.ok(c.creature && /Land/.test(c.type) && /Elemental/.test(c.type));
  for (const k of ['vigilance', 'hexproof', 'haste']) assert.ok(kw(g, forest, k), k);
  // −2: Grizzly Bears, Shock and a Forest milled; Shock isn't a permanent card
  toTop(g, a.id, 'Grizzly Bears'); toTop(g, a.id, 'Shock'); toTop(g, a.id, 'Forest');
  use(g, a.id, w, -2);
  const ch = choiceOf(g, a.id);
  assert.deepEqual(ch.options.map((o) => o.label).sort(), ['Forest', 'Grizzly Bears', 'Take none']);
  answer(g, a.id, (o) => [o.find((x) => x.label === 'Grizzly Bears').value]);
  assert.ok(ghost(g, a.id, 'Grizzly Bears'));
  // −7: the milled Forest can be played and a creature card cast from the graveyard
  obj(g, w).counters.loyalty = 7;
  use(g, a.id, w, -7);
  const yardForest = zone(g, a.id, 'graveyard').find((u) => obj(g, u).card === T.ref('Forest'));
  assert.ok(landsElsewhereFor(g, a.id)[yardForest], 'the Forest is playable from the graveyard');
  const yardBears = toZone(g, a.id, 'Grizzly Bears', 'graveyard');
  const shock = toZone(g, a.id, 'Shock', 'graveyard');
  const cf = castableFor(g, a.id);
  assert.ok(cf[yardBears]?.[0]?.from === 'graveyard', 'Grizzly Bears castable from the graveyard');
  assert.ok(!cf[shock], 'not an instant');
  g.act(a.id, { type: 'move', uid: yardForest, to: 'battlefield', play: true }); resolveAll(g);
  assert.equal(T.onField(g, 'Forest').length, 2);
});
