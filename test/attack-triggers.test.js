// Attack triggers that hit what is being attacked ("the player or planeswalker it's attacking",
// Hellrider): the attacked planeswalker or battle, else the defending player; nothing once it's gone.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { draftScript } from '../server/cards/drafter.js';
import { moveObject } from '../server/game/zones.js';

const db = dbWith([
  ['Walker Test', '{2}{G}', 'Legendary Planeswalker — Test', '+1: You gain 1 life.', '4'],
  ['Siege Test', '{2}{R}', 'Battle — Siege', '(As a Siege enters, choose an opponent to protect it.)', '5'],
  ['Rider Test', '{2}{R}', 'Creature — Devil', 'Whenever a creature you control attacks, this creature deals 1 damage to the player, planeswalker, or battle it\'s attacking.', '2/2'],
]);
const T = table({ Hellrider: 2, 'Walker Test': 2, 'Siege Test': 2, 'Grizzly Bears': 10, Mountain: 40 }, db);
const { playing, obj, put, resolveAll } = T;
const attackers = (g, p, list, { resolve = true } = {}) => {
  g.act(p.id, { type: 'nextStep', to: 'attackers' });
  for (const [uid, at] of list) g.act(p.id, { type: 'attack', uid, ...(at.startsWith('o') ? { at } : { target: at }) });
  g.act(p.id, { type: 'declareAttackers' });
  if (resolve) resolveAll(g);
};

test('Hellrider hits the planeswalker a creature attacks, and the player another attacks', () => {
  const { g, a, b } = playing();
  const pw = put(g, b.id, 'Walker Test');
  const hell = put(g, a.id, 'Hellrider'), bear = put(g, a.id, 'Grizzly Bears');
  const life = b.life;
  attackers(g, a, [[hell, b.id], [bear, pw]]);
  assert.equal(obj(g, pw).counters.loyalty, 3);
  assert.equal(b.life, life - 1);
});

test('Hellrider hits the defence of the battle it attacks, not its protector', () => {
  const { g, a, b } = playing();
  const siege = put(g, a.id, 'Siege Test'); // a's own Siege, protected by b
  const hell = put(g, a.id, 'Hellrider');
  const life = b.life;
  attackers(g, a, [[hell, siege]]);
  assert.equal(obj(g, siege).counters.defense, 4);
  assert.equal(b.life, life);
});

test('a planeswalker that left before the trigger resolves takes nothing, and nor does its controller', () => {
  const { g, a, b } = playing();
  const pw = put(g, b.id, 'Walker Test');
  const hell = put(g, a.id, 'Hellrider');
  const life = b.life;
  attackers(g, a, [[hell, pw]], { resolve: false });
  moveObject(g, obj(g, pw), 'graveyard', { by: null, quiet: true });
  resolveAll(g);
  assert.equal(b.life, life);
});

test('the drafter reads "the player, planeswalker, or battle it\'s attacking"', () => {
  const s = draftScript(db.named('Rider Test'));
  assert.deepEqual(s?.triggers?.[0]?.do, [{ damage: 1, to: 'eventDefender' }]);
  const h = draftScript(db.named('Hellrider'));
  assert.deepEqual(h?.triggers?.[0]?.do, [{ damage: 1, to: 'eventDefender' }]);
});
