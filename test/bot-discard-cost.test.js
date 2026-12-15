// The bot passes its chosen discard with every ability that costs a discard, not only draw ones:
// Trading Post's "{1}, {T}, Discard a card: You gain 4 life." was refused for lack of one.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { decide } from '../server/game/bot.js';
import { dbWith } from './helpers.js';

const db = dbWith([['Trading Post', '{4}', 'Artifact', '{1}, {T}, Discard a card: You gain 4 life.\n{1}, {T}, Pay 1 life: Create a 0/1 white Goat creature token.\n{1}, {T}, Sacrifice a creature: Return target artifact card from your graveyard to your hand.\n{1}, {T}, Sacrifice an artifact: Draw a card.']]);
const T = table({ 'Trading Post': 2, 'Grizzly Bears': 4, 'Forest': 30, 'Mountain': 24 }, db);
const { playing, put, lands, toHand, zone, resolveAll } = T;

test('Trading Post: the bot discards a spare land to gain 4 life when hurt', () => {
  const { g, a } = playing();
  for (const u of [...zone(g, a.id, 'hand')]) g.act(a.id, { type: 'move', uid: u, to: 'library' });
  const post = put(g, a.id, 'Trading Post');
  lands(g, a.id, 'Forest', 'Forest', 'Forest', 'Forest');
  g.playerById(a.id).landsPlayed = 1;
  const land = toHand(g, a.id, 'Mountain');
  g.turn.step = 'main2';
  g.playerById(a.id).life = 9;
  const act = decide(g, a.id, () => 0.5);
  assert.deepEqual([act.type, act.uid, act.discard], ['activate', post, land]);
  g.act(a.id, act);
  resolveAll(g);
  assert.equal(g.playerById(a.id).life, 13);
  assert.equal(zone(g, a.id, 'hand').length, 0, 'the land went as the cost');
  assert.equal(zone(g, a.id, 'graveyard').length, 1);
});
