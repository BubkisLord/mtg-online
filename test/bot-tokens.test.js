// The bot uses its sacrifice-for-value tokens with spare land mana: Food when hurt, Clue for a card,
// Blood to rummage a spare land, Map to explore with its biggest creature; never a Treasure for them.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { decide } from '../server/game/bot.js';
import { runEffect } from '../server/game/effects.js';
import { dbWith } from './helpers.js';

const T = table({ 'Siege-Gang Commander': 2, 'Grizzly Bears': 4, 'Hill Giant': 4, 'Forest': 30, 'Mountain': 20 });
const { playing, put, lands, toHand, zone, tokens, resolveAll } = T;
const emptyHand = (g, pid) => { for (const u of [...zone(g, pid, 'hand')]) g.act(pid, { type: 'move', uid: u, to: 'library' }); };
const make = (g, pid, kind) => { runEffect(g, { createToken: { kind } }, { controller: pid }); return tokens(g, kind).at(-1).uid; };
const toMain2 = (g, pid) => { g.turn.step = 'main2'; };

test('Food: eaten in the second main phase when hurt, not at full life, not with a Treasure', () => {
  const { g, a } = playing();
  emptyHand(g, a.id);
  const food = make(g, a.id, 'Food');
  lands(g, a.id, 'Forest', 'Forest');
  toMain2(g, a.id);
  assert.equal(decide(g, a.id, () => 0.5).type, 'nextStep', 'full life');
  g.playerById(a.id).life = 12;
  const act = decide(g, a.id, () => 0.5);
  assert.deepEqual([act.type, act.uid], ['activate', food]);
  g.act(a.id, act);
  // one land and a Treasure: keeps both
  const { g: g2, a: a2 } = playing();
  emptyHand(g2, a2.id);
  make(g2, a2.id, 'Food'); make(g2, a2.id, 'Treasure');
  lands(g2, a2.id, 'Forest');
  toMain2(g2, a2.id);
  g2.playerById(a2.id).life = 5;
  assert.equal(decide(g2, a2.id, () => 0.5).type, 'nextStep');
});

test('Clue: cracked in the second main phase', () => {
  const { g, a } = playing();
  emptyHand(g, a.id);
  const clue = make(g, a.id, 'Clue');
  lands(g, a.id, 'Forest', 'Forest');
  toMain2(g, a.id);
  const act = decide(g, a.id, () => 0.5);
  assert.deepEqual([act.type, act.uid], ['activate', clue]);
  g.act(a.id, act);
  assert.equal(tokens(g, 'Clue').length, 0);
});

test('Blood: discards a spare land once it has four, keeps it otherwise', () => {
  const { g, a } = playing();
  emptyHand(g, a.id);
  const blood = make(g, a.id, 'Blood');
  lands(g, a.id, 'Forest', 'Forest', 'Forest', 'Forest');
  g.playerById(a.id).landsPlayed = 1; // the land drop is used
  const land = toHand(g, a.id, 'Mountain');
  toMain2(g, a.id);
  const act = decide(g, a.id, () => 0.5);
  assert.deepEqual([act.type, act.uid, act.discard], ['activate', blood, land]);
  g.act(a.id, act);
  resolveAll(g);
  assert.equal(zone(g, a.id, 'hand').length, 1, 'drew one for the land');
  // three lands: keeps the land and the Blood
  const { g: g2, a: a2 } = playing();
  emptyHand(g2, a2.id);
  make(g2, a2.id, 'Blood');
  lands(g2, a2.id, 'Forest', 'Forest', 'Forest');
  g2.playerById(a2.id).landsPlayed = 1;
  toHand(g2, a2.id, 'Mountain');
  toMain2(g2, a2.id);
  assert.equal(decide(g2, a2.id, () => 0.5).type, 'nextStep');
});

test('Map: explores with its biggest creature in the first main phase', () => {
  const { g, a } = playing();
  emptyHand(g, a.id);
  put(g, a.id, 'Grizzly Bears');
  const giant = put(g, a.id, 'Hill Giant');
  const map = make(g, a.id, 'Map');
  lands(g, a.id, 'Forest');
  const act = decide(g, a.id, () => 0.5);
  assert.deepEqual([act.type, act.uid, act.targets], ['activate', map, [giant]]);
  g.act(a.id, act);
});

test("Clue: cracked at the opponent's end step with mana held up", () => {
  let { g, a, b } = playing();
  if (g.turn.active !== a.id) [a, b] = [b, a];
  emptyHand(g, b.id);
  const clue = make(g, b.id, 'Clue');
  lands(g, b.id, 'Forest', 'Forest');
  for (let i = 0; i < 30 && !(g.turn.step === 'end' && g.priority); i++) {
    if (g.priority) g.tick(g.priority.endsAt); else g.act(a.id, { type: 'nextStep' });
  }
  assert.equal(g.turn.step, 'end');
  const act = decide(g, b.id, () => 0.5);
  assert.deepEqual([act.type, act.uid], ['activate', clue]);
  g.act(b.id, act);
  const before = zone(g, b.id, 'hand').length;
  resolveAll(g);
  assert.equal(zone(g, b.id, 'hand').length, before + 1);
});

test('Siege-Gang Commander: sacrifices a Goblin token (never itself) to kill a creature', () => {
  const { g, a, b } = playing();
  emptyHand(g, a.id);
  const sgc = put(g, a.id, 'Siege-Gang Commander');
  resolveAll(g); // its three Goblins
  const goblins = tokens(g, 'Goblin').map((o) => o.uid);
  const bears = put(g, b.id, 'Grizzly Bears');
  lands(g, a.id, 'Mountain', 'Mountain');
  toMain2(g, a.id);
  const act = decide(g, a.id, () => 0.5);
  assert.deepEqual([act.type, act.uid, act.sacrifice, act.targets], ['activate', sgc, act.sacrifice, [bears]]);
  assert.ok(goblins.includes(act.sacrifice));
  g.act(a.id, act);
  resolveAll(g);
  assert.equal(g.objects.get(bears)?.zone === 'battlefield', false);
});

test('a spell with "sacrifice an artifact or creature" as an extra cost: paid with a spare token, never a card', () => {
  const db = dbWith([['Dispute Test', '{1}{B}', 'Instant', 'As an additional cost to cast this spell, sacrifice an artifact or creature.\nDraw two cards and create a Treasure token.']]);
  const D = table({ 'Dispute Test': 2, 'Grizzly Bears': 4, 'Swamp': 30 }, db);
  const { g, a } = D.playing();
  for (const u of [...D.zone(g, a.id, 'hand')]) g.act(a.id, { type: 'move', uid: u, to: 'library' });
  D.put(g, a.id, 'Grizzly Bears');
  D.lands(g, a.id, 'Swamp', 'Swamp');
  const spell = D.toHand(g, a.id, 'Dispute Test');
  g.turn.step = 'main2';
  assert.equal(decide(g, a.id, () => 0.5).type, 'nextStep', 'only a card to sacrifice');
  runEffect(g, { createToken: { kind: 'Clue' } }, { controller: a.id });
  const clue = D.tokens(g, 'Clue')[0].uid;
  const act = decide(g, a.id, () => 0.5);
  assert.deepEqual([act.type, act.uid, act.sacrifice], ['cast', spell, clue]);
  g.act(a.id, act);
});
