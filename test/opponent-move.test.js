// Right-click moves on someone else's permanent or spell (a removal or counterspell cast by hand).
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';

const { playing, put, zone } = table({ 'Grizzly Bears': 4, Forest: 20 });

test('a player can move an opponent’s permanent; it goes to its owner’s zones', () => {
  const { g, a, b } = playing(2);
  const u = put(g, b.id, 'Grizzly Bears');
  g.act(a.id, { type: 'move', uid: u, to: 'graveyard' });
  assert.equal(zone(g, b.id, 'graveyard').length, 1);
  assert.equal(zone(g, a.id, 'graveyard').length, 0);
  const v = put(g, b.id, 'Grizzly Bears');
  g.act(a.id, { type: 'move', uid: v, to: 'exile' });
  assert.ok(g.zones.exile.some((x) => g.objects.get(x).owner === b.id));
  const w = put(g, b.id, 'Grizzly Bears');
  g.act(a.id, { type: 'tap', uid: w, mana: false });
  assert.equal(g.objects.get(w).tapped, true);
});
