// Bot targeting (server/game/bot.js): who it focuses in multiplayer, lethal, crack-back, value-based removal.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { decide, threat, worth } from '../server/game/bot.js';

const T = table({ 'Grizzly Bears': 6, 'Hill Giant': 6, 'Serra Angel': 4, 'Lightning Bolt': 4, Mountain: 40 });
const toAttack = (g, pid) => g.act(pid, { type: 'nextStep', to: 'attackers' });
const emptyHand = (g, pid) => { for (const u of [...T.zone(g, pid, 'hand')]) g.act(pid, { type: 'move', uid: u, to: 'library' }); };

test('worth: a flier outvalues a vanilla body of the same size; threat counts grudges', () => {
  const { g, a, b, c } = T.playing(3);
  const angel = T.put(g, b.id, 'Serra Angel'), giant = T.put(g, c.id, 'Hill Giant');
  const st = g.stateFor(a.id);
  assert.ok(worth(st, st.objects[angel]) > worth(st, st.objects[giant]));
  T.put(g, c.id, 'Grizzly Bears');
  const st2 = g.stateFor(a.id);
  const pb = st2.players.find((p) => p.id === b.id), pc = st2.players.find((p) => p.id === c.id);
  const calm = { grudge: {} }, sore = { grudge: { [c.id]: 10 } };
  assert.ok(threat(st2, a.id, pc, sore) - threat(st2, a.id, pb, sore) > threat(st2, a.id, pc, calm) - threat(st2, a.id, pb, calm));
});

test('the bot attacks the opponent it can kill this turn, not the first one', () => {
  const { g, a, b, c } = T.playing(3);
  emptyHand(g, a.id);
  T.put(g, a.id, 'Hill Giant');
  g.playerById(c.id).life = 3;
  toAttack(g, a.id);
  const act = decide(g, a.id, () => 0.5);
  assert.equal(act.type, 'attack');
  assert.equal(act.target, c.id);
  assert.ok(b);
});

test('the bot swings around an opponent whose blockers would eat its creature', () => {
  const { g, a, b, c } = T.playing(3);
  emptyHand(g, a.id);
  T.put(g, a.id, 'Grizzly Bears');
  T.put(g, b.id, 'Hill Giant'); T.put(g, b.id, 'Hill Giant'); // b: the bigger threat, but a wall
  toAttack(g, a.id);
  const act = decide(g, a.id, () => 0.5);
  assert.deepEqual([act.type, act.target], ['attack', c.id]);
});

test('the bot keeps a blocker home when the crack-back would kill it', () => {
  const { g, a, b } = T.playing();
  emptyHand(g, a.id);
  T.put(g, a.id, 'Hill Giant');
  T.put(g, b.id, 'Grizzly Bears'); T.put(g, b.id, 'Grizzly Bears');
  g.playerById(a.id).life = 4;
  for (const u of g.zones.battlefield) if (g.objects.get(u).controller === b.id) g.objects.get(u).tapped = true; // b can't block now
  toAttack(g, a.id);
  assert.equal(decide(g, a.id, () => 0.5).type, 'nextStep');
});

test('burn goes to a lethal face first, else the most valuable creature it kills', () => {
  const { g, a, b, c } = T.playing(3);
  emptyHand(g, a.id);
  T.lands(g, a.id, 'Mountain');
  const bolt = T.toHand(g, a.id, 'Lightning Bolt');
  T.put(g, b.id, 'Grizzly Bears');
  const giant = T.put(g, c.id, 'Hill Giant');
  let act = decide(g, a.id, () => 0.5);
  assert.deepEqual([act.uid, act.targets], [bolt, [giant]]);
  g.playerById(b.id).life = 3;
  act = decide(g, a.id, () => 0.5);
  assert.deepEqual(act.targets, [b.id]);
});

test('blocking: the bot blocks the most dangerous attacker with the cheapest creature that eats it', () => {
  const { g, a, b } = T.playing();
  const bears = T.put(g, a.id, 'Grizzly Bears'), giant = T.put(g, a.id, 'Hill Giant');
  T.put(g, b.id, 'Serra Angel'); const wall = T.put(g, b.id, 'Hill Giant');
  toAttack(g, a.id);
  g.act(a.id, { type: 'attack', uid: bears, target: b.id });
  g.act(a.id, { type: 'attack', uid: giant, target: b.id });
  g.act(a.id, { type: 'declareAttackers' });
  for (let i = 0; i < 10 && g.turn.step !== 'blockers'; i++) { if (g.priority) g.tick(g.priority.endsAt); else g.act(a.id, { type: 'nextStep' }); }
  const act = decide(g, b.id, () => 0.5);
  assert.equal(act.type, 'block');
  assert.equal(act.attacker, giant, 'the Giant first');
  assert.notEqual(act.uid, wall, 'a 3/3 would only trade; the Angel eats it');
});
