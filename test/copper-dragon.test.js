// Ancient Copper Dragon: a d20 roll on combat damage, that many Treasures.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';

const db = dbWith([['Ancient Copper Dragon', '{4}{R}{R}', 'Creature — Elder Dragon', 'Flying\nWhenever Ancient Copper Dragon deals combat damage to a player, roll a d20. You create a number of Treasure tokens equal to the result.', '6/5', ['Flying']]]);
const { playing, put } = table({ 'Ancient Copper Dragon': 2, Mountain: 20 }, db);
function settle(g) {
  for (let i = 0; i < 40; i++) {
    if (g.choices.length) { const c = g.choices[0]; g.act(c.pid, { type: 'choose', id: c.id, values: c.options.slice(0, c.min || 1).map((o) => o.value) }); continue; }
    if (g.priority) { g.tick(g.priority.endsAt); continue; }
    return;
  }
}

test('Ancient Copper Dragon rolls a d20 and makes that many Treasures', () => {
  assert.equal(scriptStatus(db.named('Ancient Copper Dragon')), 'full');
  const { g, a, b } = playing(2);
  const dragon = put(g, a.id, 'Ancient Copper Dragon');
  g.objects.get(dragon).enteredTurn = -1; g.objects.get(dragon).sick = false;
  g.act(a.id, { type: 'nextStep', to: 'attackers' });
  g.act(a.id, { type: 'attack', uid: dragon, target: b.id });
  g.act(a.id, { type: 'declareAttackers' }); settle(g);
  g.act(b.id, { type: 'declareBlockers' }); settle(g);
  g.act(a.id, { type: 'combatDamage' }); settle(g);
  const roll = g.lastRoll?.result;
  assert.ok(roll >= 1 && roll <= 20, `rolled ${roll}`);
  const treasures = g.zones.battlefield.filter((u) => { const o = g.objects.get(u); return o.token && o.controller === a.id && /Treasure/.test(g.cardName(o)); });
  assert.equal(treasures.length, roll);
});
