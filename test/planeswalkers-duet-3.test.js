// Planeswalkers, Duet batch 3 (scripts-pw-duet.js): Gideon Champion of Justice, Kaya Bane of the Dead, Jace
// Wielder of Mysteries, Nissa Vital Force, Huatli Radiant Champion, Gideon Blackblade, Dack Fayden, Chandra the
// Firebrand, Aminatou the Fateshifter.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { characteristics } from '../server/game/layers.js';
import { legalTargets } from '../server/game/targets.js';
import { scriptStatus } from '../server/cards/status.js';
import { moveObject } from '../server/game/zones.js';

const WALKERS = [
  ["Gideon, Champion of Justice","{2}{W}{W}","Legendary Planeswalker — Gideon","+1: Put a loyalty counter on Gideon for each creature target opponent controls.\n0: Until end of turn, Gideon becomes a Human Soldier creature with power and toughness each equal to the number of loyalty counters on him and gains indestructible. He's still a planeswalker. Prevent all damage that would be dealt to him this turn.\n−15: Exile all other permanents.","4",[]],
  ["Kaya, Bane of the Dead","{3}{W/B}{W/B}{W/B}","Legendary Planeswalker — Kaya","Your opponents and permanents your opponents control with hexproof can be the targets of spells and abilities you control as though they didn't have hexproof.\n−3: Exile target creature.","7",[]],
  ["Jace, Wielder of Mysteries","{1}{U}{U}{U}","Legendary Planeswalker — Jace","If you would draw a card while your library has no cards in it, you win the game instead.\n+1: Target player mills two cards. Draw a card.\n−8: Draw seven cards. Then if your library has no cards in it, you win the game.","4",["Mill"]],
  ["Nissa, Vital Force","{3}{G}{G}","Legendary Planeswalker — Nissa","+1: Untap target land you control. Until your next turn, it becomes a 5/5 Elemental creature with haste. It's still a land.\n−3: Return target permanent card from your graveyard to your hand.\n−6: You get an emblem with \"Whenever a land you control enters, you may draw a card.\"","5",[]],
  ["Huatli, Radiant Champion","{2}{G}{W}","Legendary Planeswalker — Huatli","+1: Put a loyalty counter on Huatli for each creature you control.\n−1: Target creature gets +X/+X until end of turn, where X is the number of creatures you control.\n−8: You get an emblem with \"Whenever a creature you control enters, you may draw a card.\"","3",[]],
  ["Gideon Blackblade","{1}{W}{W}","Legendary Planeswalker — Gideon","During your turn, Gideon Blackblade is a 4/4 Human Soldier creature with indestructible that's still a planeswalker.\nPrevent all damage that would be dealt to Gideon Blackblade during your turn.\n+1: Up to one other target creature you control gains your choice of vigilance, lifelink, or indestructible until end of turn.\n−6: Exile target nonland permanent.","4",[]],
  ["Dack Fayden","{1}{U}{R}","Legendary Planeswalker — Dack","+1: Target player draws two cards, then discards two cards.\n−2: Gain control of target artifact.\n−6: You get an emblem with \"Whenever you cast a spell that targets one or more permanents, gain control of those permanents.\"","3",[]],
  ["Chandra, the Firebrand","{3}{R}","Legendary Planeswalker — Chandra","+1: Chandra deals 1 damage to any target.\n−2: When you next cast an instant or sorcery spell this turn, copy that spell. You may choose new targets for the copy.\n−6: Chandra deals 6 damage to each of up to six targets.","3",[]],
  ["Aminatou, the Fateshifter","{W}{U}{B}","Legendary Planeswalker — Aminatou","+1: Draw a card, then put a card from your hand on top of your library.\n−1: Exile another target permanent you own, then return it to the battlefield under your control.\n−6: Choose left or right. Each player gains control of all nonland permanents other than Aminatou controlled by the next player in the chosen direction.\nAminatou, the Fateshifter can be your commander.","3",[]]
];
const db = dbWith([...WALKERS, ['Hexproof Bear', '{1}{G}', 'Creature — Bear', 'Hexproof', '2/2', ['Hexproof']]]);
const T = table({ ...Object.fromEntries(WALKERS.map((r) => [r[0], 1])), 'Grizzly Bears': 4, 'Serra Angel': 2, 'Lightning Bolt': 4, 'Arcane Signet': 2, 'Hexproof Bear': 2, Forest: 20, Mountain: 16 }, db);
const { playing, obj, put, resolveAll, zone, choiceOf, cast, lands } = T;
const walker = (g, me, name, loyalty) => { const u = put(g, me, name); obj(g, u).counters.loyalty = loyalty; return u; };
const ab = (g, me, u, loyalty, i = 0) => (g.stateFor(me).mana.abilities[u] || []).filter((x) => x.loyalty === loyalty)[i];
const use = (g, me, u, loyalty, extra = {}, i = 0) => { const a = ab(g, me, u, loyalty, i); assert.ok(a && !a.manual, `${loyalty} is scripted`); g.act(me, { type: 'activate', uid: u, index: a.index, ...extra }); resolveAll(g); };
const answer = (g, pid, pickFn) => { const c = choiceOf(g, pid); assert.ok(c, 'a choice is open'); g.act(pid, { type: 'choose', id: c.id, values: pickFn(c.options) }); resolveAll(g); };
const sayYes = (g, pid) => { for (let i = 0; i < 4 && choiceOf(g, pid); i++) answer(g, pid, (o) => [(o.find((x) => /^(yes|draw)/i.test(x.label) || x.value === 'yes') || o[0]).value]); };
const endTurn = (g) => { const p = g.turn.active; for (const u of zone(g, p, 'hand').slice(7)) g.act(p, { type: 'move', uid: u, to: 'library' }); g.act(p, { type: 'nextStep', to: 'cleanup' }); resolveAll(g); while (g.turn.active === p) { g.act(p, { type: 'nextStep' }); resolveAll(g); } };
const named = (g, pid, z, name) => (z === 'battlefield' ? g.zones.battlefield.filter((u) => obj(g, u).controller === pid) : z === 'exile' ? g.zones.exile.filter((u) => obj(g, u).owner === pid) : zone(g, pid, z)).filter((u) => g.cardName(obj(g, u)) === name);
// put() fetches from the library, or from the hand when the library has no copy left
const takesFromHand = (g, pid, name) => (named(g, pid, 'library', name).length ? 0 : 1);
const onField = (g, u) => obj(g, u)?.zone === 'battlefield';
const life = (g, p) => g.playerById(p.id ?? p).life;
const hand = (g, p) => zone(g, p.id ?? p, 'hand').length;

test('every walker in Duet batch 3 is fully scripted', () => {
  for (const [name] of WALKERS) assert.equal(scriptStatus(db.named(name)), 'full', name);
});

test('Gideon, Champion of Justice: +1 grows by the target opponent’s creatures; 0 a creature as big as his loyalty; −15 exiles everything else', () => {
  const { g, a, b } = playing();
  const u = walker(g, a.id, 'Gideon, Champion of Justice', 4);
  for (let i = 0; i < 3; i++) put(g, b.id, 'Grizzly Bears');
  put(g, a.id, 'Grizzly Bears');
  use(g, a.id, u, 1, { targets: [b.id] });
  assert.equal(obj(g, u).counters.loyalty, 8); // 4 + 1 + three of b's creatures (not a's own)
  endTurn(g); endTurn(g);
  use(g, a.id, u, 0);
  const c = characteristics(g, obj(g, u));
  assert.equal(c.creature, true); assert.equal(c.power, 8); assert.equal(c.toughness, 8); assert.ok(c.keywords.has('indestructible'));
  lands(g, a.id, 'Mountain');
  cast(g, a.id, 'Lightning Bolt', { targets: [u] }); resolveAll(g);
  assert.equal(obj(g, u).counters.loyalty, 8);
  endTurn(g); endTurn(g);
  obj(g, u).counters.loyalty = 16;
  use(g, a.id, u, -15);
  assert.deepEqual(g.zones.battlefield.map((x) => g.cardName(obj(g, x))), ['Gideon, Champion of Justice']);
});

test('Kaya, Bane of the Dead: your spells and abilities can target an opponent’s hexproof creature; −3 exiles it', () => {
  const { g, a, b } = playing();
  const hb = put(g, b.id, 'Hexproof Bear');
  const bolt = { uid: 'x', controller: a.id };
  assert.ok(!legalTargets(g, bolt, { target: 'creature' }, a.id).includes(hb));
  const u = walker(g, a.id, 'Kaya, Bane of the Dead', 7);
  assert.ok(legalTargets(g, bolt, { target: 'creature' }, a.id).includes(hb));
  assert.ok(!legalTargets(g, { uid: 'y', controller: b.id }, { target: 'creature' }, b.id).includes(u)); // only for Kaya's controller
  use(g, a.id, u, -3, { targets: [hb] });
  assert.ok(!onField(g, hb));
  assert.equal(named(g, b.id, 'exile', 'Hexproof Bear').length, 1);
});

test('Jace, Wielder of Mysteries: +1 mills two and draws; drawing from an empty library wins instead', () => {
  const { g, a, b } = playing();
  const u = walker(g, a.id, 'Jace, Wielder of Mysteries', 4);
  const lib = zone(g, b.id, 'library').length, h = hand(g, a);
  use(g, a.id, u, 1, { targets: [b.id] });
  assert.equal(zone(g, b.id, 'library').length, lib - 2);
  assert.equal(hand(g, a), h + 1);
  endTurn(g); endTurn(g);
  for (const x of [...zone(g, a.id, 'library')]) moveObject(g, obj(g, x), 'graveyard', { quiet: true });
  use(g, a.id, u, 1, { targets: [b.id] });
  assert.ok(g.playerById(b.id).lost);
  assert.equal(g.winner, a.id);
});

test('Jace, Wielder of Mysteries: −8 draws seven and wins when that empties the library', () => {
  const { g, a, b } = playing();
  const u = walker(g, a.id, 'Jace, Wielder of Mysteries', 8);
  for (const x of zone(g, a.id, 'library').slice(7)) moveObject(g, obj(g, x), 'graveyard', { quiet: true });
  use(g, a.id, u, -8);
  assert.equal(zone(g, a.id, 'library').length, 0);
  assert.ok(g.playerById(b.id).lost);
});

test('Nissa, Vital Force: +1 a land is a 5/5 haste until your next turn; −3 a permanent card back; −6 lands draw', () => {
  const { g, a } = playing();
  const u = walker(g, a.id, 'Nissa, Vital Force', 9);
  const f = put(g, a.id, 'Forest'); obj(g, f).tapped = true;
  use(g, a.id, u, 1, { targets: [f] });
  let c = characteristics(g, obj(g, f));
  assert.equal(obj(g, f).tapped, false);
  assert.ok(c.creature && /\bLand\b/.test(c.type)); assert.equal(c.power, 5); assert.ok(c.keywords.has('haste'));
  endTurn(g);
  assert.ok(characteristics(g, obj(g, f)).creature, 'still a creature on the opponent’s turn');
  endTurn(g);
  assert.ok(!characteristics(g, obj(g, f)).creature, 'back to a land on your next turn');
  const bear = put(g, a.id, 'Grizzly Bears'); g.act(a.id, { type: 'move', uid: bear, to: 'graveyard' });
  const inYard = named(g, a.id, 'graveyard', 'Grizzly Bears')[0];
  use(g, a.id, u, -3, { targets: [inYard] });
  assert.equal(named(g, a.id, 'hand', 'Grizzly Bears').length >= 1, true);
  endTurn(g); endTurn(g);
  obj(g, u).counters.loyalty = 6;
  use(g, a.id, u, -6);
  const h = hand(g, a) - takesFromHand(g, a.id, 'Forest');
  put(g, a.id, 'Forest'); resolveAll(g); sayYes(g, a.id);
  assert.equal(hand(g, a), h + 1);
});

test('Huatli, Radiant Champion: +1 a loyalty per creature; −1 pumps by your creatures; −8 creatures draw', () => {
  const { g, a } = playing();
  const u = walker(g, a.id, 'Huatli, Radiant Champion', 3);
  const bear = put(g, a.id, 'Grizzly Bears'); put(g, a.id, 'Grizzly Bears');
  use(g, a.id, u, 1);
  assert.equal(obj(g, u).counters.loyalty, 6);
  endTurn(g); endTurn(g);
  use(g, a.id, u, -1, { targets: [bear] });
  assert.equal(characteristics(g, obj(g, bear)).power, 4);
  endTurn(g); endTurn(g);
  obj(g, u).counters.loyalty = 8;
  use(g, a.id, u, -8);
  const h = hand(g, a) - takesFromHand(g, a.id, 'Grizzly Bears');
  put(g, a.id, 'Grizzly Bears'); resolveAll(g); sayYes(g, a.id);
  assert.equal(hand(g, a), h + 1);
});

test('Gideon Blackblade: a 4/4 indestructible creature that takes no damage on your turn only; +1 your choice of keyword; −6 exiles', () => {
  const { g, a, b } = playing();
  const u = walker(g, a.id, 'Gideon Blackblade', 4);
  let c = characteristics(g, obj(g, u));
  assert.ok(c.creature); assert.equal(c.power, 4); assert.ok(c.keywords.has('indestructible'));
  lands(g, a.id, 'Mountain');
  cast(g, a.id, 'Lightning Bolt', { targets: [u] }); resolveAll(g);
  assert.equal(obj(g, u).counters.loyalty, 4);
  const bear = put(g, a.id, 'Grizzly Bears');
  use(g, a.id, u, 1, { targets: [bear] });
  answer(g, a.id, (o) => [o.find((x) => x.label === 'Lifelink').value]);
  assert.ok(characteristics(g, obj(g, bear)).keywords.has('lifelink'));
  endTurn(g);
  assert.ok(!characteristics(g, obj(g, u)).creature, 'not a creature on the opponent’s turn');
  endTurn(g);
  obj(g, u).counters.loyalty = 6;
  const angel = put(g, b.id, 'Serra Angel');
  use(g, a.id, u, -6, { targets: [angel] });
  assert.equal(named(g, b.id, 'exile', 'Serra Angel').length, 1);
});

test('Dack Fayden: +1 draws two and discards two; −2 steals an artifact; −6 your targeting spells steal what they target', () => {
  const { g, a, b } = playing();
  const u = walker(g, a.id, 'Dack Fayden', 3);
  const h = hand(g, b);
  use(g, a.id, u, 1, { targets: [b.id] });
  for (let i = 0; i < 3 && choiceOf(g, b.id); i++) answer(g, b.id, (o) => o.slice(0, 2).map((x) => x.value));
  assert.equal(hand(g, b), h);
  endTurn(g); endTurn(g);
  const signet = put(g, b.id, 'Arcane Signet');
  use(g, a.id, u, -2, { targets: [signet] });
  assert.equal(obj(g, signet).controller, a.id);
  endTurn(g); endTurn(g);
  obj(g, u).counters.loyalty = 6;
  use(g, a.id, u, -6);
  const angel = put(g, b.id, 'Serra Angel');
  lands(g, a.id, 'Mountain');
  cast(g, a.id, 'Lightning Bolt', { targets: [angel] }); resolveAll(g);
  assert.equal(obj(g, angel).controller, a.id);
});

test('Chandra, the Firebrand: +1 pings; −2 copies your next instant this turn; −6 six damage to each of up to six targets', () => {
  const { g, a, b } = playing();
  const u = walker(g, a.id, 'Chandra, the Firebrand', 7);
  use(g, a.id, u, 1, { targets: [b.id] });
  assert.equal(life(g, b), 19);
  endTurn(g); endTurn(g);
  use(g, a.id, u, -2);
  lands(g, a.id, 'Mountain');
  cast(g, a.id, 'Lightning Bolt', { targets: [b.id] }); resolveAll(g);
  if (choiceOf(g, a.id)) answer(g, a.id, (o) => [o.find((x) => x.value === b.id).value]);
  assert.equal(life(g, b), 13);
  assert.equal(g.playerById(a.id).emblems?.length || 0, 0, 'the copy is used up');
  lands(g, a.id, 'Mountain');
  cast(g, a.id, 'Lightning Bolt', { targets: [b.id] }); resolveAll(g);
  assert.equal(life(g, b), 10, 'only the next one is copied');
  endTurn(g); endTurn(g);
  obj(g, u).counters.loyalty = 6;
  const bears = [put(g, b.id, 'Grizzly Bears'), put(g, b.id, 'Serra Angel')];
  use(g, a.id, u, -6, { targets: [b.id, ...bears] });
  assert.equal(life(g, b), 4);
  assert.ok(bears.every((x) => !onField(g, x)));
});

test('Aminatou, the Fateshifter: +1 draws and puts one back; −1 blinks your own permanent; −6 permanents pass to the left', () => {
  const { g, a, b } = playing();
  const u = walker(g, a.id, 'Aminatou, the Fateshifter', 6);
  const h = hand(g, a);
  use(g, a.id, u, 1);
  const keep = choiceOf(g, a.id).options[0].value, keepCard = obj(g, keep).card;
  answer(g, a.id, () => [keep]);
  assert.equal(hand(g, a), h);
  const top = obj(g, zone(g, a.id, 'library')[0]);
  assert.ok(!zone(g, a.id, 'hand').includes(keep));
  assert.equal(top.card, keepCard);
  endTurn(g); endTurn(g);
  const mine = put(g, a.id, 'Grizzly Bears'); obj(g, mine).tapped = true;
  const theirs = put(g, b.id, 'Grizzly Bears');
  assert.ok(!legalTargets(g, obj(g, u), { target: 'permanent.other.youOwn' }, a.id).includes(theirs));
  use(g, a.id, u, -1, { targets: [mine] });
  const back = named(g, a.id, 'battlefield', 'Grizzly Bears').map((x) => obj(g, x)).find((o) => o.controller === a.id);
  assert.ok(back && !back.tapped && back.uid !== mine);
  endTurn(g); endTurn(g);
  obj(g, u).counters.loyalty = 7;
  const angel = put(g, b.id, 'Serra Angel'), land = put(g, b.id, 'Forest');
  use(g, a.id, u, -6);
  answer(g, a.id, (o) => [o[0].value]);
  assert.equal(obj(g, angel).controller, a.id);
  assert.equal(obj(g, theirs).controller, a.id);
  assert.equal(obj(g, back.uid).controller, b.id);
  assert.equal(obj(g, land).controller, b.id, 'lands stay');
  assert.equal(obj(g, u).controller, a.id, 'Aminatou stays');
});
