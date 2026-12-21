// Activated abilities and static effects, nineteenth round: "If {S} was spent to cast this spell" (Berg Strider: snow
// mana is counted as it's paid and kept on the permanent), "a creature you control with power equal to its toughness"
// (Master Symmetrist), and "you may pay {1} and sacrifice an artifact. If you do, …" (Sokenzan Smelter).
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';
import { matches } from '../server/game/targets-filter.js';
import { abilityIf } from '../server/game/abilities.js';
import { runEffect } from '../server/game/effects.js';

const EXTRA = [
  ['Strider Test', '{4}{U}', 'Creature — Giant Wizard', "When this creature enters, tap target artifact or creature an opponent controls. If {S} was spent to cast this spell, that permanent doesn't untap during its controller's next untap step.", '4/4'],
  ['Symmetrist Test', '{3}{G}', 'Creature — Human Druid', 'Reach\nWhenever a creature you control with power equal to its toughness attacks, it gains trample until end of turn.', '4/3', ['Reach']],
  ['Smelter Test', '{3}{R}', 'Creature — Ogre Shaman', 'At the beginning of combat on your turn, you may pay {1} and sacrifice an artifact. If you do, create a 3/1 red Construct artifact creature token with haste.', '3/3'],
  ['Snow Island', '', 'Basic Snow Land — Island', '{T}: Add {U}.'],
  ['Rock Test', '{1}', 'Artifact', ''],
];
const db = dbWith(EXTRA);
const T = table(Object.fromEntries([...EXTRA.map((c) => [c[0], 2]), ['Snow Island', 6], ['Grizzly Bears', 6], ['Island', 10], ['Mountain', 10]]), db);
const { playing, obj, lands, put, cast, tokens, choiceOf } = T;
function resolve(g) { for (let i = 0; i < 20 && (g.zones.stack.length || choiceOf(g, g.players[0].id)); i++) for (const p of g.players) if (g.zones.stack.length) { try { g.act(p.id, { type: 'pass' }); } catch { /* not theirs */ } } }

test('every card here plays fully', () => {
  for (const [name] of EXTRA.slice(0, 3)) assert.equal(scriptStatus(db.named(name)), 'full', name);
});

test('Berg Strider knows whether snow mana paid for it', () => {
  const { g, a, b } = playing(2);
  const bears = put(g, b.id, 'Grizzly Bears');
  lands(g, a.id, 'Snow Island', 'Snow Island', 'Snow Island', 'Snow Island', 'Snow Island');
  const st = cast(g, a.id, 'Strider Test');
  assert.ok(obj(g, st).snowSpent >= 1);
  for (let i = 0; i < 6 && g.zones.stack.includes(st); i++) for (const p of g.players) { try { g.act(p.id, { type: 'pass' }); } catch { /* */ } }
  const strider = g.zones.battlefield.find((u) => g.cardName(obj(g, u)) === 'Strider Test');
  assert.ok(obj(g, strider).snowSpent >= 1, 'kept on the permanent');
  assert.ok(abilityIf(g, { snowSpent: true }, { controller: a.id, source: strider }));
  const plain = put(g, a.id, 'Strider Test');
  assert.ok(!abilityIf(g, { snowSpent: true }, { controller: a.id, source: plain }));
  void bears;
});

test('power equal to toughness', () => {
  const { g, a } = playing(2);
  const bears = put(g, a.id, 'Grizzly Bears'), sym = put(g, a.id, 'Symmetrist Test');
  assert.ok(matches(g, 'creature.you.powerEqTough', obj(g, bears), { controller: a.id }));
  assert.ok(!matches(g, 'creature.you.powerEqTough', obj(g, sym), { controller: a.id }));
});

test('Sokenzan Smelter: pay {1} and sacrifice an artifact for a Construct', () => {
  const { g, a } = playing(2);
  const rock = put(g, a.id, 'Rock Test');
  lands(g, a.id, 'Mountain');
  const done = runEffect(g, { mayPayAndSacrifice: { cost: '{1}', filter: 'artifact.you', label: 'an artifact' }, mark: 'paid' }, { controller: a.id, source: null, targets: [], name: 'Smelter Test', answer: [rock] });
  assert.match(String(done), /paid \{1\} and sacrificed Rock Test/);
  assert.ok(!g.zones.battlefield.includes(rock));
  const none = runEffect(g, { mayPayAndSacrifice: { cost: '{1}', filter: 'artifact.you', label: 'an artifact' }, mark: 'paid' }, { controller: a.id, source: null, targets: [], name: 'Smelter Test' });
  assert.match(String(none), /can't pay/, 'no artifact left');
  void tokens;
});
