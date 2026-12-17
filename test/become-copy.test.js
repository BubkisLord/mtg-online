// "This artifact becomes a copy of target creature until end of turn" (Mirage Mirror), "… until your next
// turn" (Shapesharer) and for good (Mirrorform): the permanent shows what it copies (name, type, P/T,
// abilities) and goes back to itself when the effect ends.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith, endTurn } from './helpers.js';
import { runEffect } from '../server/game/effects.js';
import { characteristics } from '../server/game/layers.js';
import { handActions } from '../server/cards/hand-actions.js';
import { scriptInfo } from '../server/cards/status.js';
import { scriptByName } from '../server/cards/registry.js';

const db = dbWith([
  ['Mirror Test', '{2}', 'Artifact', ''],
  ['Giant Test', '{3}{G}', 'Creature — Giant', 'Trample', '5/5'],
  ['Mirage Test', '{3}', 'Artifact', '{2}: This artifact becomes a copy of target artifact, creature, enchantment, or land until end of turn.'],
  ['Skinshifter Test', '{1}{R}', 'Creature — Human Shaman', 'Whenever this creature attacks, it becomes a copy of another target nonlegendary attacking creature until end of turn.', '0/1'],
  ['Drifter Test', '{2}{U}', 'Creature — Shapeshifter', '{1}: This creature becomes a copy of a creature card in exile, except it has flying and it\'s 1/1.', '1/1'],
  ['Shaper Test', '{1}', 'Artifact', '{T}: Target creature you control becomes a copy of another target creature until your next turn.'],
  ['Will Test', '{1}', 'Artifact', '{T}: Each other creature you control becomes a copy of target creature, except it isn\'t legendary.'],
]);
const T = table({ 'Mirror Test': 2, 'Giant Test': 3, 'Mirage Test': 1, 'Skinshifter Test': 1, 'Drifter Test': 1, 'Shaper Test': 1, 'Will Test': 1, Forest: 30 }, db);
const { playing, put } = T;
const named = (n) => db.named(n);
const acts = (n) => handActions(named(n), scriptInfo(named(n)));
const { throwsGame } = T;
const copy = (g, pid, self, of, spec) => runEffect(g, { becomeCopy: spec, to: 'self', of: 'target' }, { controller: pid, source: self, targets: [of] });
const obj = (g, uid) => g.objects.get(uid);

test('becomes a copy until end of turn: it is the creature this turn, then itself again', () => {
  const { g, a, b } = playing();
  const mirror = put(g, a.id, 'Mirror Test');
  const giant = put(g, b.id, 'Giant Test');
  assert.match(copy(g, a.id, mirror, giant, { until: 'eot' }), /became a copy of Giant Test until end of turn/);
  const c = characteristics(g, obj(g, mirror));
  assert.equal(c.name, 'Giant Test');
  assert.ok(c.creature);
  assert.deepEqual([c.power, c.toughness], [5, 5]);
  assert.deepEqual([...c.keywords], [...characteristics(g, obj(g, giant)).keywords], 'its abilities too');
  assert.equal(obj(g, mirror).controller, a.id, 'it stays yours');
  endTurn(g, g.turn.active);
  const after = characteristics(g, obj(g, mirror));
  assert.equal(after.name, 'Mirror Test');
  assert.ok(!after.creature);
});

test('until your next turn, and for good; the exceptions (P/T, keywords) apply', () => {
  const { g, a, b } = playing();
  const m1 = put(g, a.id, 'Mirror Test');
  const m2 = put(g, a.id, 'Mirror Test');
  const giant = put(g, b.id, 'Giant Test');
  copy(g, a.id, m1, giant, { until: 'yourTurn', pt: [4, 3], keywords: ['flying'] });
  copy(g, a.id, m2, giant, null);
  const c = characteristics(g, obj(g, m1));
  assert.deepEqual([c.name, c.power, c.toughness], ['Giant Test', 4, 3]);
  assert.ok(c.keywords.has('flying'));
  for (let i = 0; i < 2 && g.turn.active !== a.id; i++) endTurn(g, g.turn.active);
  if (g.turn.active === a.id) { endTurn(g, a.id); for (let i = 0; i < 3 && g.turn.active !== a.id; i++) endTurn(g, g.turn.active); }
  assert.equal(characteristics(g, obj(g, m1)).name, 'Mirror Test', 'back to itself on its controller\'s next turn');
  assert.equal(characteristics(g, obj(g, m2)).name, 'Giant Test', 'a lasting copy stays');
});

test('the drafter reads "this artifact becomes a copy of target … until end of turn" and "it becomes a copy of another target …"', () => {
  const mm = scriptByName('Mirage Test', named('Mirage Test')).activated[0];
  assert.deepEqual(mm.do, [{ becomeCopy: { until: 'eot' }, to: 'self' }]);
  assert.equal(mm.target, 'artifact|creature|enchantment|land');
  const sk = scriptByName('Skinshifter Test', named('Skinshifter Test')).triggers[0];
  assert.deepEqual([sk.on, sk.target, sk.do[0].becomeCopy.until], ['attacks', 'creature.nonlegendary.attacking.other', 'eot']);
  assert.equal(scriptInfo(named('Mirage Test')).status, 'full');
});

test('Mirage Mirror: {2} and a target, and it is that creature until end of turn', () => {
  const { g, a, b } = playing();
  const mm = put(g, a.id, 'Mirage Test');
  T.lands(g, a.id, 'Forest', 'Forest');
  const giant = put(g, b.id, 'Giant Test');
  g.act(a.id, { type: 'activate', uid: mm, index: T.abilities(g, a.id, mm)[0].index, targets: [giant] });
  T.resolveAll(g);
  const c = characteristics(g, obj(g, mm));
  assert.deepEqual([c.name, c.power, c.toughness, c.creature], ['Giant Test', 5, 5, true]);
  endTurn(g, g.turn.active);
  assert.equal(characteristics(g, obj(g, mm)).name, 'Mirage Test');
});

test('by hand: what changes, what it copies (a permanent or a card in exile) and the exceptions come from the text', () => {
  const dr = acts('Drifter Test').find((x) => x.kind === 'becomeCopy');
  assert.deepEqual([dr.on, dr.from, dr.until, dr.pt, dr.keywords], ['self', 'card', null, [1, 1], ['flying']]);
  const sh = acts('Shaper Test').find((x) => x.kind === 'becomeCopy');
  assert.deepEqual([sh.on, sh.subjectFilter, sh.from, sh.filter, sh.until], ['pick', 'creature.you', 'field', 'creature.other', 'yourTurn']);
  const wi = acts('Will Test').find((x) => x.kind === 'becomeCopy');
  assert.deepEqual([wi.on, wi.from, wi.notLegendary], ['all:creature.you.other', 'field', true]);
  assert.ok(!acts('Mirage Test').some((x) => x.kind === 'becomeCopy'), 'a card the engine runs gets no button');
});

test('by hand: become a copy of a card in exile; make a clicked creature a copy; make each other creature a copy', () => {
  const { g, a, b } = playing();
  const drifter = put(g, a.id, 'Drifter Test');
  const exiled = put(g, b.id, 'Giant Test');
  g.act(b.id, { type: 'move', uid: exiled, to: 'exile' });
  const gone = g.zones.exile.find((u) => obj(g, u).card === named('Giant Test').id);
  const di = acts('Drifter Test').findIndex((x) => x.kind === 'becomeCopy');
  throwsGame(() => g.act(a.id, { type: 'byHand', uid: drifter, i: di, kind: 'becomeCopy', targets: [drifter] }), /graveyard or exile/);
  g.act(a.id, { type: 'byHand', uid: drifter, i: di, kind: 'becomeCopy', targets: [gone] });
  const c = characteristics(g, obj(g, drifter));
  assert.deepEqual([c.name, c.power, c.toughness, c.keywords.has('flying')], ['Giant Test', 1, 1, true]);

  const shaper = put(g, a.id, 'Shaper Test');
  const mine = put(g, a.id, 'Giant Test');
  const theirs = put(g, b.id, 'Mirror Test');
  const si = acts('Shaper Test').findIndex((x) => x.kind === 'becomeCopy');
  throwsGame(() => g.act(a.id, { type: 'byHand', uid: shaper, i: si, kind: 'becomeCopy', targets: [theirs, mine] }), /creature you control/);
  g.act(a.id, { type: 'byHand', uid: shaper, i: si, kind: 'becomeCopy', targets: [drifter, mine] });
  assert.equal(characteristics(g, obj(g, drifter)).name, 'Giant Test');

  const will = put(g, a.id, 'Will Test');
  const wi = acts('Will Test').findIndex((x) => x.kind === 'becomeCopy');
  const before = characteristics(g, obj(g, mine)).name;
  g.act(a.id, { type: 'byHand', uid: will, i: wi, kind: 'becomeCopy', targets: [drifter] });
  assert.equal(characteristics(g, obj(g, mine)).name, 'Giant Test', 'mine became a copy of the Drifter (itself a Giant copy)');
  assert.equal(before, 'Giant Test');
  assert.equal(characteristics(g, obj(g, theirs)).name, 'Mirror Test', 'not theirs');
  assert.equal(characteristics(g, obj(g, will)).name, 'Will Test', 'not itself');
});
