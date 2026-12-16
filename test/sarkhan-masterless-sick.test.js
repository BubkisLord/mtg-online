// Sarkhan the Masterless's +1 animates every planeswalker you control: the ones you've had since your turn began can attack.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { cantAttack } from '../server/game/combat.js';
import { untapPermanents } from '../server/game/turns.js';

const EXTRA = [["Sarkhan the Masterless","{3}{R}{R}","Legendary Planeswalker — Sarkhan","+1: Until end of turn, each planeswalker you control becomes a 4/4 red Dragon creature and gains flying.\n−3: Create a 4/4 red Dragon creature token with flying.","5",[]],
  ["Sarkhan Unbroken","{2}{G}{U}{R}","Legendary Planeswalker — Sarkhan","+1: Draw a card, then add one mana of any color.","4",[]],
  ["Chandra, Test Pyromancer","{3}{R}","Legendary Planeswalker — Chandra","+1: Draw a card.","4",[]]];
const T = table({ 'Sarkhan the Masterless': 2, 'Sarkhan Unbroken': 2, 'Chandra, Test Pyromancer': 2, Mountain: 30 }, dbWith(EXTRA));

test('walkers held since the turn began attack; one cast this turn is sick', () => {
  const { g, a: { id: me } } = T.playing();
  const m = T.put(g, me, 'Sarkhan the Masterless'), u = T.put(g, me, 'Sarkhan Unbroken');
  for (const x of [m, u]) { T.obj(g, x).summoningSick = true; T.obj(g, x).counters.loyalty = 4; }
  untapPermanents(g, me, { untapStep: true }); // a new turn of mine
  const fresh = T.put(g, me, 'Chandra, Test Pyromancer'); T.obj(g, fresh).summoningSick = true; T.obj(g, fresh).counters.loyalty = 4;
  const ab = g.stateFor(me).mana.abilities[m].find((x) => x.loyalty === 1);
  g.act(me, { type: 'activate', uid: m, index: ab.index }); T.resolveAll(g);
  assert.equal(cantAttack(g, T.obj(g, m)), null);
  assert.equal(cantAttack(g, T.obj(g, u)), null);
  assert.equal(cantAttack(g, T.obj(g, fresh)), 'it has summoning sickness');
});
