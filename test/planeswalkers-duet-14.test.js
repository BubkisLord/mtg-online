// Planeswalkers, Duet batch 14 (scripts-pw-duet.js): Kaito Shizuki, Karn Liberated, Karn the Great Creator, Teferi Master
// of Time, Ashiok Nightmare Muse, Ashiok Nightmare Weaver, Chandra Ablaze, Chandra Fire Artisan.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { characteristics } from '../server/game/layers.js';
import { EFFECTS } from '../server/game/effects.js';
import { syncStack } from '../server/game/stack.js';
const settle = (g) => syncStack(g);
import { scriptStatus } from '../server/cards/status.js';

const WALKERS = [
  ["Kaito Shizuki","{1}{U}{B}","Legendary Planeswalker — Kaito","At the beginning of your end step, if Kaito entered this turn, he phases out.\n+1: Draw a card. Then discard a card unless you attacked this turn.\n−2: Create a 1/1 blue Ninja creature token with \"This token can't be blocked.\"\n−7: You get an emblem with \"Whenever a creature you control deals combat damage to a player, search your library for a blue or black creature card, put it onto the battlefield, then shuffle.\"","3",[]],
  ["Karn Liberated","{7}","Legendary Planeswalker — Karn","+4: Target player exiles a card from their hand.\n−3: Exile target permanent.\n−14: Restart the game, leaving in exile all non-Aura permanent cards exiled with Karn. Then put those cards onto the battlefield under your control.","6",[]],
  ["Karn, the Great Creator","{4}","Legendary Planeswalker — Karn","Activated abilities of artifacts your opponents control can't be activated.\n+1: Until your next turn, up to one target noncreature artifact becomes an artifact creature with power and toughness each equal to its mana value.\n−2: You may reveal an artifact card you own from outside the game or choose a face-up artifact card you own in exile. Put that card into your hand.","5",[]],
  ["Teferi, Master of Time","{2}{U}{U}","Legendary Planeswalker — Teferi","You may activate loyalty abilities of Teferi on any player's turn any time you could cast an instant.\n+1: Draw a card, then discard a card.\n−3: Target creature you don't control phases out. (Treat it and anything attached to it as though they don't exist until its controller's next turn.)\n−10: Take two extra turns after this one.","3",[]],
  ["Ashiok, Nightmare Muse","{3}{U}{B}","Legendary Planeswalker — Ashiok","+1: Create a 2/3 blue and black Nightmare creature token with \"Whenever this token attacks or blocks, each opponent exiles the top two cards of their library.\"\n−3: Return target nonland permanent to its owner's hand, then that player exiles a card from their hand.\n−7: You may cast up to three spells from among face-up cards your opponents own from exile without paying their mana costs.","5",[]],
  ["Ashiok, Nightmare Weaver","{1}{U}{B}","Legendary Planeswalker — Ashiok","+2: Exile the top three cards of target opponent's library.\n−X: Put a creature card with mana value X exiled with Ashiok onto the battlefield under your control. That creature is a Nightmare in addition to its other types.\n−10: Exile all cards from all opponents' hands and graveyards.","3",[]],
  ["Chandra Ablaze","{4}{R}{R}","Legendary Planeswalker — Chandra","+1: Discard a card. If a red card is discarded this way, Chandra deals 4 damage to any target.\n−2: Each player discards their hand, then draws three cards.\n−7: Cast any number of red instant and/or sorcery cards from your graveyard without paying their mana costs.","5",[]],
  ["Chandra, Fire Artisan","{2}{R}{R}","Legendary Planeswalker — Chandra","Whenever one or more loyalty counters are removed from Chandra, she deals that much damage to target opponent or planeswalker.\n+1: Exile the top card of your library. You may play it this turn.\n−7: Exile the top seven cards of your library. You may play them this turn.","4",[]],
];
const EXTRA = [];
const db = dbWith([...WALKERS, ...EXTRA]);
const T = table({ ...Object.fromEntries(WALKERS.map((r) => [r[0], 2])), 'Grizzly Bears': 4, 'Typhoid Rats': 2, 'Mind Stone': 2, 'Hedron Archive': 2, 'Lightning Bolt': 2, 'Hill Giant': 3, 'Serra Angel': 2, 'Wind Drake': 2, Ornithopter: 2, Divination: 2, Shock: 4, Forest: 8, Island: 8, Mountain: 6, Plains: 8, Swamp: 4 }, db);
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

const phased = (g, u) => obj(g, u)?.zone === 'phased';
const toEnd = (g, me) => { g.act(me, { type: 'nextStep', to: 'end' }); resolveAll(g); };

test('Duet batch 14: every loyalty ability is scripted', () => {
  for (const [name] of WALKERS) assert.equal(scriptStatus(db.named(name)), 'full', name);
});

test('Kaito Shizuki: phases out at the end step he entered, +1 loots unless you attacked, −2 an unblockable Ninja', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const k = walker(g, a.id, 'Kaito Shizuki', 3);
  obj(g, k).enteredTurn = g.turn.number;
  let h = hand(g, a);
  use(g, a.id, k, 1);
  answer(g, a.id, (o) => [o[0].value]); // nothing attacked: discard
  assert.equal(hand(g, a), h, 'drew one, discarded one');
  use(g, a.id, k, -2);
  const [ninja] = tokens(g, 'Ninja');
  assert.ok(ninja && kw(g, ninja.uid, 'unblockable'));
  assert.deepEqual(pt(g, ninja.uid), [1, 1]);
  // end step: he entered this turn, so he phases out until a's next untap step
  toEnd(g, a.id);
  assert.ok(phased(g, k), 'phased out');
  assert.ok(!g.zones.battlefield.includes(k));
  endTurn(g); // a's turn ends
  assert.equal(g.turn.active, b.id);
  assert.ok(phased(g, k), 'still out on the opponent’s turn');
  endTurn(g); // b's turn ends; a untaps
  assert.equal(g.turn.active, a.id);
  assert.ok(onField(g, k), 'phased back in');
  assert.equal(loyalty(g, k), 2, 'kept its counters');
  // attacked this turn: +1 draws without discarding
  const bears = put(g, a.id, 'Grizzly Bears');
  attackWith(g, a.id, b.id, [bears]);
  toMain2(g, a.id);
  h = hand(g, a);
  use(g, a.id, k, 1);
  assert.ok(!choiceOf(g, a.id));
  assert.equal(hand(g, a), h + 1);
  // a walker that didn't enter this turn stays
  toEnd(g, a.id);
  assert.ok(onField(g, k));
});

test('Kaito Shizuki −7: the emblem fetches a blue or black creature when a creature connects', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const k = walker(g, a.id, 'Kaito Shizuki', 7);
  use(g, a.id, k, -7);
  assert.equal(g.playerById(a.id).emblems.length, 1);
  toTop(g, a.id, 'Wind Drake');
  toTop(g, a.id, 'Typhoid Rats');
  const bears = put(g, a.id, 'Grizzly Bears');
  attackWith(g, a.id, b.id, [bears]);
  const c = choiceOf(g, a.id);
  assert.ok(c, 'searching');
  assert.ok(c.options.some((o) => obj(g, o.value)?.card === T.ref('Typhoid Rats')));
  assert.ok(c.options.some((o) => obj(g, o.value)?.card === T.ref('Wind Drake')), 'blue too');
  assert.ok(!c.options.some((o) => obj(g, o.value)?.card === T.ref('Grizzly Bears')), 'green: no');
  answer(g, a.id, (o) => [o.find((x) => obj(g, x.value).card === T.ref('Typhoid Rats')).value]);
  assert.equal(mine(g, a.id, 'Typhoid Rats').length, 1);
});

test('Karn Liberated: +4 the target exiles a card from hand, −3 exiles a permanent, −14 restarts the game keeping them', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const k = walker(g, a.id, 'Karn Liberated', 6);
  const giant = T.toHand(g, b.id, 'Hill Giant');
  use(g, a.id, k, 4, { targets: [b.id] });
  const c = choiceOf(g, b.id);
  assert.ok(c, 'b picks');
  answer(g, b.id, () => [giant]);
  const ex = g.zones.exile.find((u) => obj(g, u).card === T.ref('Hill Giant'));
  assert.ok(ex && obj(g, ex).exiledWith === k);
  const bears = put(g, b.id, 'Grizzly Bears');
  use(g, a.id, k, -3, { targets: [bears] });
  assert.ok(!onField(g, bears));
  assert.ok(g.zones.exile.some((u) => obj(g, u).card === T.ref('Grizzly Bears') && obj(g, u).exiledWith === k));
  // an exiled card not exiled with Karn goes back to its owner's library
  toZone(g, a.id, 'Serra Angel', 'exile');
  g.playerById(b.id).life = 7;
  const total = (p) => ['library', 'hand', 'graveyard'].reduce((n, z) => n + zone(g, p, z).length, 0);
  obj(g, k).counters.loyalty = 14;
  const owned = (p) => [...g.objects.values()].filter((o) => o.owner === p && !o.token && o.zone !== 'command').length;
  const ownA = owned(a.id), ownB = owned(b.id);
  use(g, a.id, k, -14);
  assert.equal(g.phase, 'mulligan', 'a new game');
  assert.equal(life(g, b), 20);
  assert.equal(zone(g, a.id, 'hand').length, 7);
  assert.equal(g.zones.battlefield.length, 0);
  assert.equal(g.zones.exile.length, 2, 'the two cards wait in exile');
  assert.equal(total(a.id), ownA, 'all of a’s cards (Karn and the Serra Angel too)');
  assert.equal(total(b.id), ownB - 2, 'b’s two exiled cards stay out');
  for (const p of g.players) g.act(p.id, { type: 'keep' });
  assert.equal(g.phase, 'playing');
  assert.equal(g.turn.active, a.id, 'Karn’s controller plays first');
  assert.equal(g.turn.number, 1);
  assert.equal(mine(g, a.id, 'Hill Giant').length, 1);
  assert.equal(mine(g, a.id, 'Grizzly Bears').length, 1);
});

test('Karn, the Great Creator: opponents’ artifacts can’t activate, +1 animates by mana value, −2 an artifact from the sideboard or exile', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const k = walker(g, a.id, 'Karn, the Great Creator', 5);
  const stone = put(g, b.id, 'Mind Stone');
  const mineStone = put(g, a.id, 'Mind Stone');
  assert.ok(!(stone in sources(g, b.id)), 'no mana from it');
  assert.ok(mineStone in sources(g, a.id), 'mine still taps');
  const archive = put(g, a.id, 'Hedron Archive');
  use(g, a.id, k, 1, { targets: [archive] });
  assert.ok(characteristics(g, obj(g, archive)).creature);
  assert.deepEqual(pt(g, archive), [4, 4]);
  endTurn(g);
  assert.ok(characteristics(g, obj(g, archive)).creature, 'still on b’s turn');
  endTurn(g);
  assert.ok(!characteristics(g, obj(g, archive)).creature, 'ended on a’s next turn');
  // −2: from the sideboard
  g.playerById(a.id).sideboard = [T.ref('Hedron Archive'), T.ref('Grizzly Bears')];
  const h = hand(g, a);
  use(g, a.id, k, -2);
  let c = choiceOf(g, a.id);
  assert.equal(c.options.filter((o) => o.value !== 'none').length, 1, 'only the artifact');
  answer(g, a.id, (o) => [o[0].value]);
  assert.equal(hand(g, a), h + 1);
  assert.deepEqual(g.playerById(a.id).sideboard, [T.ref('Grizzly Bears')]);
  // −2: from exile
  const ex = toZone(g, a.id, 'Mind Stone', 'exile');
  use(g, a.id, k, -2);
  c = choiceOf(g, a.id);
  answer(g, a.id, (o) => [o.find((x) => x.value === ex).value]);
  assert.ok(named(g, a.id, 'hand', 'Mind Stone').length >= 1);
  assert.ok(!g.zones.exile.includes(ex));
});

test('Teferi, Master of Time: loyalty abilities on an opponent’s turn, −3 phases out until its controller’s turn, −10 two extra turns', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const t = walker(g, a.id, 'Teferi, Master of Time', 3);
  endTurn(g);
  assert.equal(g.turn.active, b.id);
  toMain(g, b.id);
  const h = hand(g, a);
  use(g, a.id, t, 1);
  answer(g, a.id, (o) => [o[0].value]);
  assert.equal(hand(g, a), h, 'drew and discarded on b’s turn');
  // −3 on b's creature, at instant speed during b's turn
  const giant = put(g, b.id, 'Hill Giant');
  use(g, a.id, t, -3, { targets: [giant] });
  assert.ok(phased(g, giant));
  assert.ok(!ab(g, a.id, t, -3)?.targets?.includes?.(giant));
  endTurn(g); // b's turn ends: a's turn, still phased
  assert.ok(phased(g, giant));
  endTurn(g); // b untaps: back
  assert.ok(onField(g, giant));
  // −10
  toMain(g, b.id);
  obj(g, t).counters.loyalty = 10;
  use(g, a.id, t, -10);
  assert.equal((g.extraTurns || []).filter((p) => p === a.id).length, 2);
});

test('Ashiok, Nightmare Muse: +1 Nightmare exiles on attack, −3 bounces and the owner exiles from hand, −7 casts their exiled cards free', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const k = walker(g, a.id, 'Ashiok, Nightmare Muse', 5);
  use(g, a.id, k, 1);
  const [n] = tokens(g, 'Nightmare');
  assert.deepEqual(pt(g, n.uid), [2, 3]);
  assert.deepEqual(characteristics(g, n).colors.sort(), ['B', 'U']);
  obj(g, n.uid).summoningSick = false;
  const before = g.zones.exile.length;
  attackWith(g, a.id, b.id, [n.uid]);
  assert.equal(g.zones.exile.length, before + 2, 'b exiled the top two');
  toMain2(g, a.id);
  // −3
  const giant = put(g, b.id, 'Hill Giant');
  use(g, a.id, k, -3, { targets: [giant] });
  const c = choiceOf(g, b.id);
  assert.ok(c, 'b picks a card to exile');
  assert.ok(c.options.some((o) => obj(g, o.value).card === T.ref('Hill Giant')), 'the bounced card is in hand');
  const gh = c.options.find((o) => obj(g, o.value).card === T.ref('Hill Giant')).value;
  answer(g, b.id, () => [gh]);
  assert.ok(g.zones.exile.some((u) => obj(g, u).card === T.ref('Hill Giant')));
  // −7: b owns Shock and Divination face up in exile
  toZone(g, b.id, 'Shock', 'exile');
  toZone(g, b.id, 'Divination', 'exile');
  toZone(g, a.id, 'Shock', 'exile'); // mine: not offered
  obj(g, k).counters.loyalty = 7;
  const hb = life(g, b), ha = hand(g, a);
  use(g, a.id, k, -7);
  let cf = choiceOf(g, a.id);
  assert.ok(cf, 'cast one');
  assert.ok(cf.options.every((o) => obj(g, o.value.split('|')[0]).owner === b.id));
  g.act(a.id, { type: 'choose', id: cf.id, values: [cf.options.find((o) => /Shock/.test(o.label) && o.value.endsWith(`|${b.id}`)).value] });
  cf = choiceOf(g, a.id);
  assert.ok(cf, 'and another');
  g.act(a.id, { type: 'choose', id: cf.id, values: [cf.options.find((o) => /Divination/.test(o.label)).value] });
  declineAll(g, a.id);
  resolveAll(g);
  assert.equal(life(g, b), hb - 2, 'Shock hit b');
  assert.equal(hand(g, a), ha + 2, 'Divination drew two');
});

test('Ashiok, Nightmare Weaver: +2 exiles three, −X takes a creature of mana value X as a Nightmare, −10 empties hands and graveyards', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const k = walker(g, a.id, 'Ashiok, Nightmare Weaver', 3);
  toTop(g, b.id, 'Hill Giant');
  use(g, a.id, k, 2, { targets: [b.id] });
  const ex = g.zones.exile.filter((u) => obj(g, u).exiledWith === k);
  assert.equal(ex.length, 3);
  assert.ok(ex.some((u) => obj(g, u).card === T.ref('Hill Giant')));
  // −X with X = 4
  const a4 = ab(g, a.id, k, '−X');
  delete obj(g, k).loyaltyTurn;
  g.act(a.id, { type: 'activate', uid: k, index: a4.index, x: 4 }); resolveAll(g);
  if (choiceOf(g, a.id)) answer(g, a.id, (o) => [o[0].value]);
  const [giant] = mine(g, a.id, 'Hill Giant');
  assert.ok(giant, 'Hill Giant is mine');
  assert.ok(/\bNightmare\b/.test(characteristics(g, obj(g, giant)).type));
  assert.equal(loyalty(g, k), 1);
  // −10
  toZone(g, b.id, 'Shock', 'graveyard');
  obj(g, k).counters.loyalty = 10;
  use(g, a.id, k, -10);
  assert.equal(zone(g, b.id, 'hand').length, 0);
  assert.equal(zone(g, b.id, 'graveyard').length, 0);
  assert.ok(zone(g, a.id, 'hand').length > 0, 'mine stays');
});

test('Chandra Ablaze: +1 a red discard burns for 4, −2 everyone wheels to three, −7 recasts red instants and sorceries free', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const c = walker(g, a.id, 'Chandra Ablaze', 5);
  for (const u of [...zone(g, a.id, 'hand')]) g.act(a.id, { type: 'move', uid: u, to: 'library' });
  const shock = T.toHand(g, a.id, 'Shock'), drake = T.toHand(g, a.id, 'Wind Drake');
  use(g, a.id, c, 1, { targets: [b.id] });
  answer(g, a.id, () => [shock]);
  assert.equal(life(g, b), 16);
  use(g, a.id, c, 1, { targets: [b.id] });
  assert.equal(life(g, b), 16, 'Wind Drake isn’t red');
  assert.equal(hand(g, a), 0);
  // −2
  T.toHand(g, b.id, 'Hill Giant');
  use(g, a.id, c, -2);
  assert.equal(hand(g, a), 3);
  assert.equal(hand(g, b), 3);
  // −7: the Shock in the graveyard, and a Lightning Bolt
  toZone(g, a.id, 'Lightning Bolt', 'graveyard');
  obj(g, c).counters.loyalty = 7;
  use(g, a.id, c, -7);
  let cf = choiceOf(g, a.id);
  assert.ok(cf);
  assert.ok(!cf.options.some((o) => /Wind Drake/.test(o.label)));
  g.act(a.id, { type: 'choose', id: cf.id, values: [cf.options.find((o) => /Shock/.test(o.label) && o.value.endsWith(`|${b.id}`)).value] });
  cf = choiceOf(g, a.id);
  assert.ok(cf, 'any number: asked again');
  g.act(a.id, { type: 'choose', id: cf.id, values: [cf.options.find((o) => /Lightning Bolt/.test(o.label) && o.value.endsWith(`|${b.id}`)).value] });
  declineAll(g, a.id);
  resolveAll(g);
  assert.equal(life(g, b), 11, 'Shock and Bolt');
});

test('Chandra, Fire Artisan: loyalty counters coming off burn an opponent, +1 and −7 exile to play', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const c = walker(g, a.id, 'Chandra, Fire Artisan', 4);
  resolveAll(g);
  use(g, a.id, c, 1);
  const ex = g.zones.exile.filter((u) => obj(g, u).owner === a.id);
  assert.equal(ex.length, 1);
  assert.ok(obj(g, ex[0]).playableBy);
  assert.equal(life(g, b), 20, 'counters went on, nothing off');
  // b shocks Chandra: 2 counters off, 2 damage to b
  g.act(b.id, { type: 'stops', skip: true });
  EFFECTS.damage(g, { controller: b.id, targets: [c], name: 'Shock' }, 2, { to: 'target' });
  settle(g);
  if (choiceOf(g, a.id)) answer(g, a.id, (o) => [o.find((x) => x.value === b.id).value]);
  resolveAll(g);
  assert.equal(loyalty(g, c), 3);
  assert.equal(life(g, b), 18);
  // −7: seven counters off, seven damage
  obj(g, c).counters.loyalty = 8; settle(g); resolveAll(g);
  use(g, a.id, c, -7);
  if (choiceOf(g, a.id)) answer(g, a.id, (o) => [o.find((x) => x.value === b.id).value]);
  resolveAll(g);
  assert.equal(life(g, b), 11);
  assert.equal(g.zones.exile.filter((u) => obj(g, u).owner === a.id).length, 8);
});

test('Chandra, Fire Artisan: dealt lethal damage, she still burns', () => {
  const { g, a, b } = playing();
  toMain(g, a.id);
  const c = walker(g, a.id, 'Chandra, Fire Artisan', 2);
  resolveAll(g);
  obj(g, c).lastLoyalty = 2; // she came in at 2, not 4
  EFFECTS.damage(g, { controller: b.id, targets: [c], name: 'Shock' }, 2, { to: 'target' });
  settle(g);
  if (choiceOf(g, a.id)) answer(g, a.id, (o) => [o.find((x) => x.value === b.id).value]);
  resolveAll(g);
  assert.ok(!onField(g, c));
  assert.equal(life(g, b), 18);
});
