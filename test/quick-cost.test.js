// The cost a drag or a double-click casts for (public/table/quick-cost.js), alone and on what the server sends.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { quickCost, manaTotal } from '../public/table/quick-cost.js';
import { dbWith } from './helpers.js';
import { table } from './table.js';

const face = (x = {}) => ({ face: 0, cost: '{3}{B}', ok: true, now: true, normal: true, ...x });
const alt = (name, cost, x = {}) => ({ alt: name, cost, ok: true, met: true, ...x });
const picks = (f) => { const q = quickCost([].concat(f)); return q && (q.alt?.alt ?? q.ask.map((a) => a.alt)); };

test('mana totals', () => assert.deepEqual(['{3}{B}', '{X}{R}', '{2/W}{W/P}', '{0}', '', null].map(manaTotal), [4, 1, 3, 0, 0, 0]));

test('a cheaper cost for the same spell is used, whether or not the mana cost could be paid', () => {
  assert.equal(picks(face({ alts: [alt('freerunning', '{1}{B}')] })), 'freerunning');
  assert.equal(picks(face({ normal: false, alts: [alt('freerunning', '{1}{B}')] })), 'freerunning');
  assert.equal(picks(face({ alts: [alt('spectacle', '{B}'), alt('free', '{0}')] })), 'free');
  assert.equal(picks(face({ alts: [alt('freerunning', '{1}{B}', { ok: false, met: false })] })), null);
  assert.equal(picks(face()), null);
  assert.equal(quickCost(undefined), null);
});

test('nothing is given up by itself: X, a kicker, a once-a-turn free spell, a cost that isn\'t less', () => {
  const f = [alt('freerunning', '{1}{B}')];
  assert.equal(picks(face({ hasX: true, alts: f })), null);
  assert.equal(picks(face({ kicker: { max: 1 }, alts: f })), null);
  assert.equal(picks(face({ alts: [alt('free', '{0}', { once: true })] })), null);
  assert.equal(picks(face({ normal: false, alts: [alt('free', '{0}', { once: true })] })), 'free');
  assert.equal(picks(face({ alts: [alt('surge', '{4}{B}')] })), null);
});

test('a cost that changes the spell is asked about, and only when the mana cost can\'t be paid', () => {
  const evoke = [alt('evoke', '{1}{B}'), alt('dash', '{2}{B}')];
  assert.equal(picks(face({ alts: evoke })), null);
  assert.deepEqual(picks(face({ normal: false, alts: evoke })), ['evoke', 'dash']);
  assert.equal(picks(face({ normal: false, help: { ok: true }, alts: evoke })), null); // convoke pays it
  assert.equal(picks(face({ normal: false, now: false, alts: evoke })), null); // not now at all
  assert.equal(picks(face({ now: false, alts: [alt('miracle', '{B}', { anyTime: true })] })), 'miracle');
});

test('freerunning at a real table: from the server\'s list to a spell on the stack', () => {
  const db = dbWith([['Runner Test', '{3}{B}', 'Creature — Human Assassin', 'Freerunning {1}{B} (You may cast this spell for its freerunning cost if you dealt combat damage to a player this turn with an Assassin or commander.)', '3/3', ['Freerunning']]]);
  const T = table({ 'Runner Test': 4, Swamp: 40 }, db);
  const { g, a } = T.playing();
  for (let i = 0; i < 2; i++) T.put(g, a.id, 'Swamp');
  const uid = T.toHand(g, a.id, 'Runner Test');
  const now = () => quickCost(g.stateFor(a.id).mana.castable[uid]);
  assert.equal(now(), null);
  g.turn.assassinHit = { [a.id]: true };
  assert.equal(now().alt.alt, 'freerunning');
  g.act(a.id, { type: 'cast', uid, alt: now().alt.alt });
  assert.equal(g.zones.stack.length, 1);
});
