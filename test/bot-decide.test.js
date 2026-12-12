// The bot's choices (server/game/bot.js) in spots that once made it send intents the server refused.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { decide } from '../server/game/bot.js';

const T = table({ 'Bonecrusher Giant': 4, 'Boggart Brute': 4, 'Grizzly Bears': 4, Mountain: 24, Forest: 24 });

test('the bot casts an adventure creature as the creature, not its cheaper spell half', () => {
  const { g, a } = T.playing();
  T.lands(g, a.id, 'Mountain', 'Mountain');
  for (const u of [...T.zone(g, a.id, 'hand')]) g.act(a.id, { type: 'move', uid: u, to: 'library' });
  const giant = T.toHand(g, a.id, 'Bonecrusher Giant');
  const early = decide(g, a.id, () => 0.5);
  assert.ok(!(early?.type === 'cast' && early.uid === giant && !early.face), 'two lands: only Stomp is affordable, not the Giant');
  T.lands(g, a.id, 'Mountain');
  const act = decide(g, a.id, () => 0.5);
  assert.deepEqual([act.type, act.uid, act.face], ['cast', giant, 0]);
  g.act(a.id, act);
});

test('the bot does not block a menace attacker with one creature', () => {
  const { g, a, b } = T.playing();
  const brute = T.put(g, a.id, 'Boggart Brute');
  T.put(g, b.id, 'Grizzly Bears');
  g.act(a.id, { type: 'nextStep', to: 'attackers' });
  g.act(a.id, { type: 'attack', uid: brute, target: b.id });
  g.act(a.id, { type: 'declareAttackers' });
  for (let i = 0; i < 10 && g.turn.step !== 'blockers'; i++) { if (g.priority) g.tick(g.priority.endsAt); else g.act(a.id, { type: 'nextStep' }); }
  g.playerById(b.id).life = 3; // lethal: it would chump if it could
  const act = decide(g, b.id, () => 0.5);
  assert.equal(act.type, 'declareBlockers');
  g.act(b.id, act);
});
