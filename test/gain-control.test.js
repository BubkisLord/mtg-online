// Gaining control of permanents: Threaten ("gain control of target creature until end of turn. Untap
// that creature. It gains haste until end of turn."), for good (Keiga), for as long as you control the
// source (Mind Flayer), and the by-hand button for cards the engine can't run in full, including "all
// creatures target opponent controls" (Call for Aid).
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith, endTurn } from './helpers.js';
import { handActions } from '../server/cards/hand-actions.js';
import { scriptInfo, scriptStatus } from '../server/cards/status.js';
import { scriptByName } from '../server/cards/registry.js';
import { characteristics } from '../server/game/layers.js';

const EXTRA = [
  ['Threat Test', '{2}{R}', 'Sorcery', 'Gain control of target creature until end of turn. Untap that creature. It gains haste until end of turn.'],
  ['Keiga Test', '{4}{U}{U}', 'Legendary Creature — Dragon Spirit', 'Flying\nWhen this creature dies, gain control of target creature.', '5/5'],
  ['Flayer Test', '{4}{U}{U}', 'Creature — Horror', 'When this creature enters, gain control of target creature for as long as you control this creature. Then the moon sings.', '3/3'],
  ['Aid Test', '{4}{R}', 'Sorcery', 'Gain control of all creatures target opponent controls until end of turn. Untap those creatures. They gain haste until end of turn. You can\'t attack that player this turn.'],
  ['Bear Test', '{1}{G}', 'Creature — Bear', '', '2/2'],
];
const db = dbWith(EXTRA);
const T = table({ 'Threat Test': 1, 'Keiga Test': 1, 'Flayer Test': 1, 'Aid Test': 1, 'Bear Test': 4, Mountain: 25, Island: 20 }, db);
const { playing, obj, put, lands, cast, resolveAll } = T;
const acts = (n) => handActions(db.named(n), scriptInfo(db.named(n)));
const byHand = (g, pid, uid, name, extra = {}) => g.act(pid, { type: 'byHand', uid, i: acts(name).findIndex((x) => x.kind === 'control'), kind: 'control', ...extra });

test('the drafter reads Threaten and "gain control of target creature"', () => {
  assert.equal(scriptStatus(db.named('Threat Test')), 'full');
  assert.deepEqual(scriptByName('Threat Test', db.named('Threat Test')).spell[0].do, [{ gainControl: 'eot' }, { tap: false }, { grantKeyword: 'haste', to: 'target' }]);
  assert.deepEqual(scriptByName('Keiga Test', db.named('Keiga Test')).triggers[0].do, [{ gainControl: true }]);
  assert.deepEqual(acts('Flayer Test').find((x) => x.kind === 'control'), { kind: 'control', on: 'pick', filter: 'creature', what: 'a creature', until: 'source', untap: false, haste: false, label: 'Gain control of a creature while you control ~…' });
  assert.deepEqual(acts('Aid Test').find((x) => x.kind === 'control'), { kind: 'control', on: 'player', filter: 'creature', what: 'all creatures a player controls', until: 'eot', untap: true, haste: true, label: 'Gain control of all creatures a player controls until end of turn (untap them, they gain haste)…' });
});

test('Threaten: the creature is yours, untapped and hasty, until end of turn', () => {
  const { g, a, b } = playing();
  const bear = put(g, b.id, 'Bear Test');
  obj(g, bear).tapped = true;
  lands(g, a.id, 'Mountain', 'Mountain', 'Mountain');
  cast(g, a.id, 'Threat Test', { targets: [bear] });
  resolveAll(g);
  assert.equal(obj(g, bear).controller, a.id);
  assert.equal(obj(g, bear).tapped, false);
  assert.ok(characteristics(g, obj(g, bear)).keywords.has('haste'));
  g.act(a.id, { type: 'nextStep', to: 'attackers' });
  g.act(a.id, { type: 'attack', uid: bear, target: b.id });
  assert.equal(obj(g, bear).attacking, b.id, 'it can attack its owner this turn');
  endTurn(g, a.id);
  assert.equal(obj(g, bear).controller, b.id, 'back at end of turn');
  assert.ok(g.events.some((e) => /Bear Test goes back to/.test(e.text || '')));
});

test('for good, and for as long as you control the source', () => {
  const { g, a, b } = playing();
  const bear = put(g, b.id, 'Bear Test');
  const flayer = put(g, a.id, 'Flayer Test');
  T.throwsGame(() => byHand(g, a.id, flayer, 'Flayer Test', { targets: [flayer] }), /already control/);
  byHand(g, a.id, flayer, 'Flayer Test', { targets: [bear] });
  assert.equal(obj(g, bear).controller, a.id);
  endTurn(g, a.id);
  assert.equal(obj(g, bear).controller, a.id, 'still yours after the turn');
  g.act(a.id, { type: 'move', uid: flayer, to: 'hand' });
  assert.equal(obj(g, bear).controller, b.id, 'back when the source leaves');

  // the source changing hands ends it too
  const { g: g2, a: a2, b: b2 } = playing();
  const bear2 = put(g2, b2.id, 'Bear Test');
  const fl2 = put(g2, a2.id, 'Flayer Test');
  byHand(g2, a2.id, fl2, 'Flayer Test', { targets: [bear2] });
  g2.act(a2.id, { type: 'control', uid: fl2, to: b2.id });
  assert.equal(obj(g2, bear2).controller, b2.id);
});

test('by hand: all creatures one player controls, until end of turn', () => {
  const { g, a, b } = playing();
  const bears = [put(g, b.id, 'Bear Test'), put(g, b.id, 'Bear Test')];
  const mine = put(g, a.id, 'Bear Test');
  for (const u of bears) obj(g, u).tapped = true;
  lands(g, a.id, 'Mountain', 'Mountain', 'Mountain', 'Mountain', 'Mountain');
  const aidCard = cast(g, a.id, 'Aid Test');
  g.act(a.id, { type: 'byHand', uid: aidCard, i: acts('Aid Test').findIndex((x) => x.kind === 'control'), kind: 'control', pid: b.id });
  for (const u of bears) {
    assert.equal(obj(g, u).controller, a.id);
    assert.equal(obj(g, u).tapped, false);
    assert.ok(characteristics(g, obj(g, u)).keywords.has('haste'));
  }
  assert.equal(obj(g, mine).controller, a.id);
  resolveAll(g);
  endTurn(g, a.id);
  for (const u of bears) assert.equal(obj(g, u).controller, b.id);
});
