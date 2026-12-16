import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { stateFor } from '../server/game/view.js';
import { EFFECTS } from '../server/game/effects.js';

test('a vanilla or keyword-only token shows as automated; one with unscripted text as by hand', () => {
  const { playing } = table({ Mountain: 60 }, dbWith([]));
  const { g, a: { id: me } } = playing();
  const ctx = { controller: me, source: null, name: 'Test', targets: [], part: {} };
  EFFECTS.createToken(g, ctx, { name: 'Soldier', pt: [1, 1], colors: ['W'], types: 'Token Creature — Soldier', text: '' }, {});
  EFFECTS.createToken(g, ctx, { name: 'Bird', pt: [1, 1], colors: ['U'], types: 'Token Creature — Bird', text: 'Flying', keywords: ['flying'] }, {});
  EFFECTS.createToken(g, ctx, { name: 'Odd', pt: [1, 1], colors: [], types: 'Token Creature — Odd', text: 'Whenever you sneeze, draw a card.' }, {});
  EFFECTS.createToken(g, ctx, { kind: 'Treasure' }, {});
  const objs = Object.values(stateFor(g, me).objects).filter((o) => o.token);
  const st = Object.fromEntries(objs.map((o) => [o.token.name, o.token.status]));
  assert.deepEqual(st, { Soldier: 'full', Bird: 'full', Odd: 'manual', Treasure: 'full' });
});
