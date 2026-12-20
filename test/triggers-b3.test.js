// Triggered abilities, lane B round 3: "When you cast this spell, if you have fewer than seven cards in hand,
// draw cards equal to the difference" (Kozilek); "is put into a graveyard from the battlefield" for other
// permanents; "becomes the target of a spell an opponent controls" (with a +1/+1 counter subject); a land
// from your hand onto the battlefield tapped; a typed creature card back from your graveyard; "each
// attacking creature with a +1/+1 counter on it"; "this Vehicle" and "~ … and it gains …" in a body.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';
import { draftScript } from '../server/cards/drafter.js';
import { checkIf } from '../server/game/triggers.js';

const EXTRA = [
  ['Distortion Test', '{3}', 'Legendary Creature — Eldrazi', 'When you cast this spell, if you have fewer than seven cards in hand, draw cards equal to the difference.\nMenace', '12/12', ['Menace']],
  ['Shenanigans Test', '{2}{R}', 'Kindred Enchantment — Goblin', 'Whenever another Goblin you control is put into a graveyard from the battlefield, you may have this enchantment deal 1 damage to target player or planeswalker.'],
  ['Shambler Test', '{G}', 'Creature — Fungus Beast', 'Whenever a creature you control with a +1/+1 counter on it becomes the target of a spell an opponent controls, create a 1/1 green Insect creature token.', '1/1'],
  ['Grazer Test', '{G}', 'Creature — Sloth', 'Reach\nWhen this creature enters, you may put a land card from your hand onto the battlefield tapped.', '0/3', ['Reach']],
  ['Necro Test', '{4}{B}', 'Creature — Vampire Wizard', 'Lifelink\nWhen this creature enters, you may return target Vampire or Wizard creature card from your graveyard to the battlefield.', '4/2', ['Lifelink']],
  ['Ooze Test', '{2}{G}', 'Creature — Ooze', 'Whenever this creature attacks, put a +1/+1 counter on each attacking creature with a +1/+1 counter on it.', '2/2'],
  ['Ripper Test', '{2}{B}', 'Artifact — Vehicle', 'Whenever this Vehicle attacks, you may sacrifice another artifact or creature. If you do, put a +1/+1 counter on this Vehicle and it gains menace until end of turn.\nCrew 2', '3/3'],
  ['Goblin Test', '{R}', 'Creature — Goblin', '', '1/1'],
  ['Vamp Test', '{1}{B}', 'Creature — Vampire', '', '2/2'],
  ['Zap Test', '{R}', 'Instant', 'Zap Test deals 5 damage to any target.'],
];
const db = dbWith(EXTRA);
const T = table(Object.fromEntries([...EXTRA.map((c) => [c[0], 2]), ['Grizzly Bears', 6], ['Forest', 12], ['Mountain', 12], ['Swamp', 12]]), db);
const { playing, obj, put, toHand, zone, tokens, resolveAll, choiceOf, lands, life } = T;
const resolve = (g) => { for (let i = 0; i < 30 && g.zones.stack.length && !g.choices.length; i++) resolveAll(g); };
const answer = (g, pid, value) => g.act(pid, { type: 'choose', id: choiceOf(g, pid).id, values: [].concat(value) });

test('the drafts: every card here is fully scripted', () => {
  for (const name of ['Distortion Test', 'Shenanigans Test', 'Shambler Test', 'Grazer Test', 'Necro Test', 'Ooze Test']) assert.equal(scriptStatus(db.named(name)), 'full', name);
  assert.deepEqual(draftScript(db.named('Shambler Test')).triggers[0].who, 'creature.you.withPlusCounter');
  const rip = draftScript(db.named('Ripper Test')).triggers[0].do;
  assert.deepEqual(rip.slice(1), [{ addCounter: 1, to: 'self', ifMarked: 'paid' }, { grantKeyword: 'menace', to: 'self', ifMarked: 'paid' }]);
});

test('Kozilek: casting it fills the hand up to seven', () => {
  const { g, a } = playing(2);
  lands(g, a.id, 'Forest', 'Forest', 'Forest');
  const k = toHand(g, a.id, 'Distortion Test');
  while (zone(g, a.id, 'hand').length > 3) g.act(a.id, { type: 'move', uid: zone(g, a.id, 'hand').find((u) => u !== k), to: 'graveyard' });
  g.act(a.id, { type: 'cast', uid: k });
  resolve(g);
  assert.equal(zone(g, a.id, 'hand').length, 7);
});

test('another Goblin put into a graveyard: 1 damage to a target player', () => {
  const { g, a, b } = playing(2);
  put(g, a.id, 'Shenanigans Test');
  const gob = put(g, a.id, 'Goblin Test');
  lands(g, a.id, 'Mountain');
  const before = life(g, b);
  g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Zap Test'), targets: [gob] });
  resolveAll(g);
  assert.ok(choiceOf(g, a.id), 'asked for a target');
  answer(g, a.id, b.id);
  resolve(g);
  assert.equal(life(g, b), before - 1);
});

test('becomes the target of an opponent\'s spell: only a spell, only with a +1/+1 counter', () => {
  const { g, a, b } = playing(2);
  const s = draftScript(db.named('Shambler Test')).triggers[0];
  assert.deepEqual(s.if, { eventBySpell: true });
  const zap = put(g, b.id, 'Grizzly Bears'); // stands in for a spell object
  assert.equal(checkIf(g, s.if, { controller: a.id, event: { spell: zap } }), true);
  obj(g, zap).ability = { source: zap };
  assert.equal(checkIf(g, s.if, { controller: a.id, event: { spell: zap } }), false, 'an ability is not a spell');
});

test('Arboreal Grazer: a land from your hand onto the battlefield tapped', () => {
  const { g, a } = playing(2);
  const forest = toHand(g, a.id, 'Forest');
  const grazer = toHand(g, a.id, 'Grazer Test');
  g.act(a.id, { type: 'move', uid: grazer, to: 'battlefield', free: true });
  resolveAll(g);
  assert.ok(choiceOf(g, a.id), 'asked which land');
  answer(g, a.id, forest);
  resolve(g);
  const f = g.zones.battlefield.map((u) => obj(g, u)).find((o) => o.card === db.named('Forest').id && o.controller === a.id && o.tapped);
  assert.ok(f, 'a tapped Forest');
});

test('Bloodline Necromancer: a Vampire comes back; a Bear is no target', () => {
  const { g, a } = playing(2);
  const vamp = put(g, a.id, 'Vamp Test'), bear = put(g, a.id, 'Grizzly Bears');
  g.act(a.id, { type: 'move', uid: vamp, to: 'graveyard' });
  g.act(a.id, { type: 'move', uid: bear, to: 'graveyard' });
  const necro = toHand(g, a.id, 'Necro Test');
  g.act(a.id, { type: 'move', uid: necro, to: 'battlefield', free: true });
  resolveAll(g);
  const ch = choiceOf(g, a.id);
  assert.ok(ch, 'asked for a target');
  const ids = ch.options.map((o) => obj(g, o.value)?.card);
  assert.ok(ids.includes(db.named('Vamp Test').id));
  assert.ok(!ids.includes(db.named('Grizzly Bears').id));
  answer(g, a.id, ch.options.find((o) => obj(g, o.value)?.card === db.named('Vamp Test').id).value);
  resolve(g);
  assert.ok(g.zones.battlefield.some((u) => obj(g, u).card === db.named('Vamp Test').id));
});

test('Oran-Rief Ooze: attackers with a +1/+1 counter get another', () => {
  const { g, a, b } = playing(2);
  const ooze = put(g, a.id, 'Ooze Test'), x = put(g, a.id, 'Grizzly Bears'), y = put(g, a.id, 'Grizzly Bears');
  obj(g, x).counters['+1/+1'] = 1;
  g.act(a.id, { type: 'nextStep', to: 'attackers' });
  for (const u of [ooze, x, y]) g.act(a.id, { type: 'attack', uid: u, target: b.id });
  g.act(a.id, { type: 'declareAttackers' });
  resolve(g);
  assert.equal(obj(g, x).counters['+1/+1'], 2);
  assert.ok(!obj(g, y).counters['+1/+1']);
});
