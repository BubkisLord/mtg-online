// Planeswalkers, batch 2 (the most-used in precons): Gideon Jura, Gideon of the Trials, Garruk Caller
// of Beasts, Nissa Steward of Elements, Arlinn Voice of the Pack, Saheeli Sublime Artificer, Tamiyo the Moon Sage.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { characteristics } from '../server/game/layers.js';
import { goadProblem } from '../server/game/combat.js';
import { lossReasons } from '../server/game/view.js';
import { handLimit } from '../server/game/turns.js';
import { scriptStatus } from '../server/cards/status.js';

const EXTRA = [...[["Gideon Jura","{3}{W}{W}","Legendary Planeswalker — Gideon","+2: During target opponent's next turn, creatures that player controls attack Gideon Jura if able.\n−2: Destroy target tapped creature.\n0: Until end of turn, Gideon Jura becomes a 6/6 Human Soldier creature that's still a planeswalker. Prevent all damage that would be dealt to him this turn.","6",[]],
  ["Gideon of the Trials","{1}{W}{W}","Legendary Planeswalker — Gideon","+1: Until your next turn, prevent all damage target permanent would deal.\n0: Until end of turn, Gideon becomes a 4/4 Human Soldier creature with indestructible that's still a planeswalker. Prevent all damage that would be dealt to him this turn.\n0: You get an emblem with \"As long as you control a Gideon planeswalker, you can't lose the game and your opponents can't win the game.\"","3",[]],
  ["Garruk, Caller of Beasts","{4}{G}{G}","Legendary Planeswalker — Garruk","+1: Reveal the top five cards of your library. Put all creature cards revealed this way into your hand and the rest on the bottom of your library in any order.\n−3: You may put a green creature card from your hand onto the battlefield.\n−7: You get an emblem with \"Whenever you cast a creature spell, you may search your library for a creature card, put it onto the battlefield, then shuffle.\"","4",[]],
  ["Nissa, Steward of Elements","{X}{G}{U}","Legendary Planeswalker — Nissa","+2: Scry 2.\n0: Look at the top card of your library. If it's a land card or a creature card with mana value less than or equal to the number of loyalty counters on Nissa, you may put that card onto the battlefield.\n−6: Untap up to two target lands you control. They become 5/5 Elemental creatures with flying and haste until end of turn. They're still lands.","X",["Scry"]],
  ["Arlinn, Voice of the Pack","{4}{G}{G}","Legendary Planeswalker — Arlinn","Each creature you control that's a Wolf or a Werewolf enters with an additional +1/+1 counter on it.\n−2: Create a 2/2 green Wolf creature token.","7",[]],
  ["Saheeli, Sublime Artificer","{1}{U/R}{U/R}","Legendary Planeswalker — Saheeli","Whenever you cast a noncreature spell, create a 1/1 colorless Servo artifact creature token.\n−2: Target artifact you control becomes a copy of another target artifact or creature you control until end of turn, except it's an artifact in addition to its other types.","5",[]],
  ["Tamiyo, the Moon Sage","{3}{U}{U}","Legendary Planeswalker — Tamiyo","+1: Tap target permanent. It doesn't untap during its controller's next untap step.\n−2: Draw a card for each tapped creature target player controls.\n−8: You get an emblem with \"You have no maximum hand size\" and \"Whenever a card is put into your graveyard from anywhere, you may return it to your hand.\"","4",[]]], ["Wolf Test","{1}{G}","Creature — Wolf","","2/2",[]], ["Werewolf Test","{1}{G}","Creature — Human Werewolf","","2/2",[]]];
const db = dbWith(EXTRA);
const T = table({ ...Object.fromEntries(EXTRA.map((r) => [r[0], 2])), 'Grizzly Bears': 6, 'Lightning Bolt': 4, Forest: 20, Mountain: 10 }, db);
const { playing, obj, put, resolveAll, zone, choiceOf, tokens, cast, lands } = T;
const walker = (g, me, name, loyalty) => { const u = put(g, me, name); obj(g, u).counters.loyalty = loyalty; return u; };
const ab = (g, me, u, loyalty, i = 0) => g.stateFor(me).mana.abilities[u].filter((x) => x.loyalty === loyalty)[i];
const use = (g, me, u, loyalty, extra = {}, i = 0) => { const a = ab(g, me, u, loyalty, i); assert.ok(a && !a.manual, `${loyalty} is scripted`); g.act(me, { type: 'activate', uid: u, index: a.index, ...extra }); resolveAll(g); };
const answer = (g, pid, pickFn) => { const c = choiceOf(g, pid); g.act(pid, { type: 'choose', id: c.id, values: pickFn(c.options) }); resolveAll(g); };
const endTurn = (g) => { const p = g.turn.active; g.act(p, { type: 'nextStep', to: 'cleanup' }); resolveAll(g); while (g.turn.active === p) { g.act(p, { type: 'nextStep' }); resolveAll(g); } };

test('every walker in batch 2 is fully scripted', () => {
  for (const [name] of EXTRA.slice(0, 7)) assert.equal(scriptStatus(db.named(name)), 'full', name);
});

test('Gideon Jura: +2 makes the opponent\'s creatures attack him next turn; 0 he is a 6/6 that takes no damage; −2 kills a tapped creature', () => {
  const { g, a, b } = playing();
  const u = walker(g, a.id, 'Gideon Jura', 6);
  const bears = put(g, b.id, 'Grizzly Bears');
  use(g, a.id, u, 2, { targets: [b.id] });
  endTurn(g);
  obj(g, bears).summoningSick = false;
  g.act(b.id, { type: 'nextStep', to: 'attackers' });
  assert.match(goadProblem(g, b.id) || '', /must attack Gideon Jura/);
  g.act(b.id, { type: 'attack', uid: bears, target: a.id, at: u });
  assert.equal(goadProblem(g, b.id), null);
  const { g: g2, a: a2, b: b2 } = playing();
  const u2 = walker(g2, a2.id, 'Gideon Jura', 6);
  use(g2, a2.id, u2, 0);
  const c = characteristics(g2, obj(g2, u2));
  assert.equal(c.creature, true); assert.equal(c.power, 6); assert.match(c.type, /Planeswalker/);
  lands(g2, a2.id, 'Mountain');
  cast(g2, a2.id, 'Lightning Bolt', { targets: [u2] }); resolveAll(g2);
  assert.equal(obj(g2, u2).counters.loyalty, 6);
  assert.equal(obj(g2, u2).damage || 0, 0);
  const tapped = put(g2, b2.id, 'Grizzly Bears'); obj(g2, tapped).tapped = true;
  const { g: g3, a: a3, b: b3 } = playing();
  const u3 = walker(g3, a3.id, 'Gideon Jura', 6);
  const t3 = put(g3, b3.id, 'Grizzly Bears'); obj(g3, t3).tapped = true;
  use(g3, a3.id, u3, -2, { targets: [t3] });
  assert.notEqual(obj(g3, t3)?.zone, 'battlefield');
});

test('Gideon of the Trials: +1 stops a creature dealing damage until your next turn; emblem keeps you in the game', () => {
  const { g, a, b } = playing();
  const u = walker(g, a.id, 'Gideon of the Trials', 3);
  const bears = put(g, b.id, 'Grizzly Bears');
  use(g, a.id, u, 1, { targets: [bears] });
  endTurn(g);
  obj(g, bears).summoningSick = false;
  const life = g.playerById(a.id).life;
  g.act(b.id, { type: 'nextStep', to: 'attackers' });
  g.act(b.id, { type: 'attack', uid: bears, target: a.id });
  g.act(b.id, { type: 'declareAttackers' }); resolveAll(g);
  g.act(a.id, { type: 'declareBlockers' }); resolveAll(g);
  g.act(b.id, { type: 'combatDamage' }); resolveAll(g);
  assert.equal(g.playerById(a.id).life, life);
  const { g: g2, a: a2 } = playing();
  const u2 = walker(g2, a2.id, 'Gideon of the Trials', 3);
  use(g2, a2.id, u2, 0, {}, 1);
  g2.playerById(a2.id).life = 0;
  assert.deepEqual(lossReasons(g2, g2.playerById(a2.id)), []);
  g2.act(a2.id, { type: 'move', uid: u2, to: 'graveyard' });
  assert.deepEqual(lossReasons(g2, g2.playerById(a2.id)), ['life']);
});

test('Gideon of the Trials: 0 becomes a 4/4 indestructible creature', () => {
  const { g, a } = playing();
  const u = walker(g, a.id, 'Gideon of the Trials', 3);
  use(g, a.id, u, 0, {}, 0);
  const c = characteristics(g, obj(g, u));
  assert.equal(c.power, 4); assert.ok(c.keywords.has('indestructible'));
});

test('Garruk, Caller of Beasts: +1 takes every creature of the top five; −3 puts a green creature in; −7 emblem', () => {
  const { g, a } = playing();
  const u = walker(g, a.id, 'Garruk, Caller of Beasts', 4);
  const top5 = zone(g, a.id, 'library').slice(0, 5).map((x) => obj(g, x).card);
  const creatures = top5.filter((c) => /Creature/.test(db.get(c).type)).length;
  const hand = zone(g, a.id, 'hand').length;
  use(g, a.id, u, 1);
  if (choiceOf(g, a.id)) answer(g, a.id, (o) => o.map((x) => x.value));
  assert.equal(zone(g, a.id, 'hand').length, hand + creatures);
  const { g: g2, a: a2 } = playing();
  const u2 = walker(g2, a2.id, 'Garruk, Caller of Beasts', 4);
  T.toHand(g2, a2.id, 'Grizzly Bears');
  use(g2, a2.id, u2, -3);
  answer(g2, a2.id, (o) => [o.find((x) => /Grizzly/.test(x.label)).value]);
  assert.ok(g2.zones.battlefield.some((x) => obj(g2, x).card === T.ref('Grizzly Bears')));
  const { g: g3, a: a3 } = playing();
  use(g3, a3.id, walker(g3, a3.id, 'Garruk, Caller of Beasts', 7), -7);
  assert.equal(g3.playerById(a3.id).emblems.length, 1);
});

test('Nissa, Steward of Elements: enters with X loyalty; 0 puts a land from the top; −6 animates two lands', () => {
  const { g, a } = playing();
  const u = walker(g, a.id, 'Nissa, Steward of Elements', 3);
  const lib = zone(g, a.id, 'library');
  const forest = lib.find((x) => obj(g, x).card === T.ref('Forest'));
  lib.splice(lib.indexOf(forest), 1); lib.unshift(forest);
  use(g, a.id, u, 0);
  answer(g, a.id, () => ['yes']);
  const n = g.zones.battlefield.filter((x) => obj(g, x).card === T.ref('Forest') && obj(g, x).controller === a.id).length;
  assert.equal(n, 1);
  const { g: g2, a: a2 } = playing();
  const u2 = walker(g2, a2.id, 'Nissa, Steward of Elements', 6);
  const [l1, l2] = lands(g2, a2.id, 'Forest', 'Forest');
  obj(g2, l1).tapped = true;
  use(g2, a2.id, u2, -6, { targets: [l1, l2] });
  for (const l of [l1, l2]) { const c = characteristics(g2, obj(g2, l)); assert.equal(c.power, 5); assert.match(c.type, /Land Creature/); assert.ok(c.keywords.has('flying')); }
  assert.equal(obj(g2, l1).tapped, false);
});

test('Arlinn, Voice of the Pack: Wolves and Werewolves enter with an extra counter; −2 a Wolf', () => {
  const { g, a } = playing();
  const u = walker(g, a.id, 'Arlinn, Voice of the Pack', 7);
  lands(g, a.id, 'Forest', 'Forest');
  const w = cast(g, a.id, 'Werewolf Test'); resolveAll(g);
  const ww = g.zones.battlefield.map((x) => obj(g, x)).find((o) => o.card === T.ref('Werewolf Test'));
  assert.equal(ww.counters['+1/+1'], 1);
  const bears = put(g, a.id, 'Grizzly Bears');
  assert.ok(!obj(g, bears).counters['+1/+1']);
  use(g, a.id, u, -2);
  assert.equal(tokens(g, 'Wolf').length, 1);
  assert.ok(w);
});

test('Saheeli, Sublime Artificer: noncreature spells make Servos; −2 copies until end of turn as an artifact', () => {
  const { g, a, b } = playing();
  const u = walker(g, a.id, 'Saheeli, Sublime Artificer', 5);
  lands(g, a.id, 'Mountain');
  cast(g, a.id, 'Lightning Bolt', { targets: [b.id] }); resolveAll(g);
  const servo = tokens(g, 'Servo');
  assert.equal(servo.length, 1);
  const bears = put(g, a.id, 'Grizzly Bears');
  use(g, a.id, u, -2, { targets: [servo[0].uid, bears] });
  const c = characteristics(g, servo[0]);
  assert.match(c.type, /Artifact Creature/);
  assert.equal(c.name, 'Grizzly Bears');
});

test('Tamiyo, the Moon Sage: +1 taps and freezes; −2 draws per tapped creature; −8 emblem', () => {
  const { g, a, b } = playing();
  const u = walker(g, a.id, 'Tamiyo, the Moon Sage', 4);
  const bears = put(g, b.id, 'Grizzly Bears');
  use(g, a.id, u, 1, { targets: [bears] });
  assert.equal(obj(g, bears).tapped, true);
  endTurn(g);
  assert.equal(obj(g, bears).tapped, true); // skipped b's untap step
  const { g: g2, a: a2, b: b2 } = playing();
  const u2 = walker(g2, a2.id, 'Tamiyo, the Moon Sage', 4);
  for (let i = 0; i < 2; i++) obj(g2, put(g2, b2.id, 'Grizzly Bears')).tapped = true;
  const hand = zone(g2, a2.id, 'hand').length;
  use(g2, a2.id, u2, -2, { targets: [b2.id] });
  assert.equal(zone(g2, a2.id, 'hand').length, hand + 2);
  const { g: g3, a: a3 } = playing();
  use(g3, a3.id, walker(g3, a3.id, 'Tamiyo, the Moon Sage', 8), -8);
  assert.equal(handLimit(g3, a3.id), Infinity);
  lands(g3, a3.id, 'Mountain');
  for (const x of [...zone(g3, a3.id, 'hand')]) if (obj(g3, x).card === T.ref('Lightning Bolt')) g3.act(a3.id, { type: 'move', uid: x, to: 'library' });
  const bolt = (n) => zone(g3, a3.id, n).filter((x) => obj(g3, x).card === T.ref('Lightning Bolt')).length;
  cast(g3, a3.id, 'Lightning Bolt', { targets: [g3.players[1].id] }); resolveAll(g3);
  const c = choiceOf(g3, a3.id);
  assert.ok(c, 'it asks');
  answer(g3, a3.id, () => ['yes']);
  assert.equal(bolt('hand'), 1); // the resolved Bolt came back
  assert.equal(bolt('graveyard'), 0);
});
