// A prompt for each thing done to a target (server/game/target-slots.js), and choices that go through by themselves (public/table/pick-bar.js).
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { askWords, slotNoun, sameForBoth, targetSlots } from '../server/game/target-slots.js';
import { castTargetsFor } from '../server/game/effects.js';
import { slotOptions, autoDone } from '../public/table/pick-bar.js';

const CARDS = [
  ['Test Duo', '{0}', 'Sorcery', 'Destroy target creature an opponent controls. Put a +1/+1 counter on target creature you control.'],
  ['Test Pair', '{R}', 'Sorcery', 'Destroy two target creatures.'],
  ['Return to Dust', '{2}{W}{W}', 'Instant', 'Exile target artifact or enchantment. If you cast this spell during your main phase, you may exile up to one other target artifact or enchantment.'],
  ['Drakuseth, Maw of Flames', '{4}{R}{R}{R}', 'Legendary Creature — Dragon', 'Flying\nWhenever Drakuseth attacks, it deals 4 damage to any target and 3 damage to each of up to two other targets.', '7/7', ['Flying']],
];
const T = table({ 'Test Duo': 4, 'Test Pair': 4, 'Return to Dust': 4, 'Drakuseth, Maw of Flames': 2, 'Grizzly Bears': 10, 'Hill Giant': 6, Mountain: 30 }, dbWith(CARDS));

test('"Destroy target creature an opponent controls. Put a counter on target creature you control.": a prompt for each, with only what fits it', () => {
  const { g, a, b } = T.playing(2);
  const mine = [T.put(g, a.id, 'Grizzly Bears'), T.put(g, a.id, 'Hill Giant')], theirs = [T.put(g, b.id, 'Grizzly Bears'), T.put(g, b.id, 'Hill Giant')];
  const duo = T.toHand(g, a.id, 'Test Duo'), t = castTargetsFor(g, g.objects.get(duo), 0, a.id);
  assert.deepEqual(t.slots.map((s) => [s.ask, s.min, s.max]), [['Destroy target creature an opponent controls', 1, 1], ['Put a +1/+1 counter on target creature you control', 1, 1]]);
  assert.deepEqual(t.slots.map((s) => [...s.legal].sort()), [[...theirs].sort(), [...mine].sort()]);
  // what the two prompts gave goes in as one action
  g.act(a.id, { type: 'cast', uid: duo, targets: [theirs[1], mine[0]] });
  T.resolveAll(g);
  assert.ok(!g.zones.battlefield.includes(theirs[1]));
  assert.equal(g.objects.get(mine[0]).counters['+1/+1'], 1);
});

test('the same thing done to several targets is one prompt', () => {
  const { g, a, b } = T.playing(2);
  for (const n of ['Grizzly Bears', 'Hill Giant', 'Grizzly Bears']) T.put(g, b.id, n);
  const t = (n) => castTargetsFor(g, g.objects.get(T.toHand(g, a.id, n)), 0, a.id);
  assert.equal(t('Test Pair').slots, undefined);
  assert.deepEqual([t('Test Pair').min, t('Test Pair').max], [2, 2]);
  assert.equal(t('Return to Dust').slots, undefined, 'both are exiled');
  assert.equal(sameForBoth({ target: 'permanent', target2: 'permanent', do: [{ tap: true, to: 'target1' }, { tap: false, to: 'target2' }] }), false, 'one is tapped, the other untapped');
});

test('Drakuseth: the target dealt 4 is asked for before the ones dealt 3', () => {
  const { g, a, b } = T.playing(2);
  for (const n of ['Grizzly Bears', 'Hill Giant']) T.put(g, b.id, n);
  const src = { uid: null, controller: a.id }, slots = targetSlots(g, src, { target: 'any', atLeast: 1, upTo: 3, do: [{ damageInOrder: [4, 3, 3] }] });
  assert.deepEqual(slots.map((s) => [s.ask, s.min, s.max]), [['Deal 4 damage to any target', 1, 1], ['Deal 3 damage to each of up to 2 other targets', 0, 2]]);
});

test('a first target that would leave the second none isn’t offered; an ability that may be put off can be passed on', () => {
  const { g, a } = T.playing(2);
  const one = T.put(g, a.id, 'Grizzly Bears'), src = { uid: null, controller: a.id };
  const part = { target: 'creature.you', target2: 'creature', do: [{ fight: 'targets' }] };
  assert.deepEqual(targetSlots(g, src, part)[0].legal, []);
  const two = T.put(g, a.id, 'Hill Giant');
  assert.deepEqual([...targetSlots(g, src, part)[0].legal].sort(), [one, two].sort());
  assert.deepEqual(targetSlots(g, src, { ...part, upTo2: true }, a.id, { optional: true }).map((s) => s.min), [0, 0]);
});

test('what each prompt says comes from the card', () => {
  assert.deepEqual(askWords('+1: Tap target permanent, then untap another target permanent.'), ['Tap target permanent', 'Untap another target permanent']);
  assert.deepEqual(askWords('When this enters, it deals 2 damage to target opponent and 1 damage to up to one target creature.'), ['It deals 2 damage to target opponent', 'Deal 1 damage to up to one target creature']);
  assert.deepEqual(askWords('Exchange control of target artifact and target creature.'), ['Exchange control of target artifact', 'Choose target creature']);
  assert.equal(askWords('Target creature you control fights target creature you don’t control.'), null, 'one sentence about both');
  assert.equal(slotNoun('creature.you'), 'a creature you control');
  assert.equal(slotNoun('creature.notYou'), 'a creature an opponent controls');
  assert.equal(slotNoun('creature.other'), 'another creature');
  assert.equal(slotNoun('card.creature.yourGraveyard'), 'a creature card in your graveyard');
  assert.equal(slotNoun('permanent.you.Equipment'), 'an Equipment you control');
});

test('a step offers what is left, and only what goes with the one before', () => {
  assert.deepEqual(slotOptions({ legal: ['x', 'y'] }, ['x']), ['y']);
  assert.deepEqual(slotOptions({ legal: ['x', 'y', 'z'], pairs: { a: ['z'] } }, ['a']), ['z']);
});

test('auto-confirm: a choice goes through once full, unless it is off', () => {
  assert.equal(autoDone(1, 1), true);
  assert.equal(autoDone(1, 2), false);
  assert.equal(autoDone(2, 2, true), true);
  assert.equal(autoDone(2, 2, false), false);
  assert.equal(autoDone(0, 0), false);
  assert.equal(autoDone(3, Infinity), false);
});
