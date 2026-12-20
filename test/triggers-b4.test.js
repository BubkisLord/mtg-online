// Triggered abilities, lane B round 4: "Whenever ~ becomes tapped" (a tap seen since the last look, not
// entering tapped), "Whenever you cast a red spell", "during an opponent's turn", "from exile", and
// "Whenever a player sacrifices a permanent" (Mayhem Devil).
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';
import { draftScript } from '../server/cards/drafter.js';
import { settle } from '../server/game/triggers.js';

const EXTRA = [
  ['Healer Test', '{1}{W}', 'Creature — Human Cleric', 'Whenever this creature becomes tapped, you gain 1 life.', '2/2'],
  ['Zuko Test', '{3}{R}', 'Legendary Creature — Human', 'Whenever you cast a red spell, create a 2/2 red Soldier creature token.', '3/4'],
  ['Devil Test', '{1}{B}{R}', 'Creature — Devil', 'Whenever a player sacrifices a permanent, this creature deals 1 damage to any target.', '3/3'],
  ['Katara Test', '{1}{U}', 'Creature — Human', "Whenever you cast a spell during an opponent's turn, draw a card.", '1/3'],
  ['Appa Test', '{2}{W}{U}', 'Creature — Bison', 'Whenever you cast a spell from exile, create a 1/1 white Ally creature token.', '3/4'],
  ['Fodder Test', '{1}', 'Artifact', '{T}, Sacrifice this artifact: You gain 1 life.'],
];
const db = dbWith(EXTRA);
const T = table(Object.fromEntries([...EXTRA.map((c) => [c[0], 2]), ['Shock', 4], ['Grizzly Bears', 4], ['Mountain', 12], ['Plains', 12], ['Forest', 8], ['Island', 8]]), db);
const { playing, obj, put, toHand, tokens, resolveAll, choiceOf, lands, life } = T;
const resolve = (g) => { for (let i = 0; i < 30 && g.zones.stack.length && !g.choices.length; i++) resolveAll(g); };

test('the drafts: every card here is fully scripted', () => {
  for (const [name] of EXTRA.slice(0, 5)) assert.equal(scriptStatus(db.named(name)), 'full', name);
  assert.equal(draftScript(db.named('Katara Test')).triggers[0].on, 'youCastOnOpponentsTurn');
  assert.equal(draftScript(db.named('Appa Test')).triggers[0].on, 'youCastFromExile');
});

test('becomes tapped: attacking taps it and gains a life; entering tapped does not', () => {
  const { g, a, b } = playing(2);
  const healer = put(g, a.id, 'Healer Test');
  const before = life(g, a);
  g.act(a.id, { type: 'nextStep', to: 'attackers' });
  g.act(a.id, { type: 'attack', uid: healer, target: b.id });
  g.act(a.id, { type: 'declareAttackers' });
  resolve(g);
  assert.equal(obj(g, healer).tapped, true);
  assert.equal(life(g, a), before + 1);
  // one already tapped when first seen gains nothing
  const { g: g2, a: a2 } = playing(2);
  const h2 = toHand(g2, a2.id, 'Healer Test');
  g2.act(a2.id, { type: 'move', uid: h2, to: 'battlefield', free: true });
  const u = g2.zones.battlefield.at(-1);
  const l2 = life(g2, a2);
  g2.objects.get(u).tapped = true; // tapped before any look (as if it entered tapped)
  delete g2.objects.get(u).seenTapped;
  settle(g2);
  assert.equal(g2.zones.stack.length, 0, 'no trigger');
  assert.equal(life(g2, a2), l2);
});

test('Whenever you cast a red spell: a Soldier for Shock, none for a Bear', () => {
  const { g, a, b } = playing(2);
  put(g, a.id, 'Zuko Test');
  lands(g, a.id, 'Mountain', 'Forest', 'Forest');
  g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Shock'), targets: [b.id] });
  resolve(g);
  assert.equal(tokens(g, 'Soldier').length, 1);
  g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Grizzly Bears') });
  resolve(g);
  assert.equal(tokens(g, 'Soldier').length, 1);
});

test('Mayhem Devil: a sacrifice by anyone pings a target', () => {
  const { g, a, b } = playing(2);
  put(g, a.id, 'Devil Test');
  const fodder = put(g, a.id, 'Fodder Test');
  const ab = g.stateFor(a.id).mana.abilities[fodder].find((x) => /Sacrifice/.test(x.text));
  const before = life(g, b);
  g.act(a.id, { type: 'activate', uid: fodder, index: ab.index });
  resolveAll(g);
  if (choiceOf(g, a.id)) g.act(a.id, { type: 'choose', id: choiceOf(g, a.id).id, values: [b.id] });
  resolve(g);
  assert.equal(life(g, b), before - 1);
});
