// Card automation, sixth round: spells and abilities with two targets — fights ("Target creature you
// control fights target creature you don't control") and bites ("deals damage equal to its power
// to …"), including "Then it fights …" after a targeted sentence and a creature that fights as it
// enters or bites as it dies; and kicker (and multikicker) with what it changes.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith, endTurn } from './helpers.js';
import { draftScript } from '../server/cards/drafter.js';
import { scriptStatus } from '../server/cards/status.js';
import { characteristics } from '../server/game/layers.js';

const EXTRA = [
  ['Fight Test', '{1}{G}', 'Sorcery', "Target creature you control fights target creature you don't control."],
  ['Bite Test', '{G}', 'Instant', "Target creature you control deals damage equal to its power to target creature or planeswalker you don't control."],
  ['Throne Test', '{1}{G}', 'Sorcery', 'Put a +1/+1 counter on target creature you control. Then it fights target creature an opponent controls.'],
  ['Brawler Test', '{3}{G}', 'Creature — Beast', "When this creature enters, it fights up to one target creature you don't control.", '3/3'],
  ['Zap Test', '{R}', 'Instant', 'Kicker {4} (You may pay an additional {4} as you cast this spell.)\nThis spell deals 2 damage to any target. If this spell was kicked, it deals 4 damage instead.'],
  ['Whack Test', '{R}', 'Creature — Goblin', 'Kicker {R}\nWhen this creature enters, if it was kicked, creatures you control get +1/+0 and gain haste until end of turn.', '1/1'],
  ['Chalice Test', '{2}', 'Artifact', 'Multikicker {2}\nThis artifact enters with a charge counter on it for each time it was kicked.'],
  ['Copter Test', '{2}', 'Artifact — Vehicle', 'Flying\nWhenever this Vehicle attacks, you gain 2 life.\nCrew 2 (Tap any number of untapped creatures you control with total power 2 or more: This Vehicle becomes an artifact creature until end of turn.)', '3/3', ['Flying', 'Crew']],
  ['Mode Test', '{2}{G}', 'Creature — Beast', 'When this creature enters, choose one —\n• You gain 3 life.\n• Draw a card.\n• Destroy target artifact.', '2/2'],
  ['Storm Test', '{1}{R}', 'Sorcery', 'This spell deals 1 damage to any target.\nStorm (When you cast this spell, copy it for each spell cast before it this turn. You may choose new targets for the copies.)', null, ['Storm']],
  ['Analysis Test', '{3}{U}', 'Sorcery', 'Target player draws two cards.\nFlashback—{1}{U}, Pay 3 life. (You may cast this card from your graveyard for its flashback cost. Then exile it.)', null, ['Flashback']],
  ['Reckoning Test', '{4}{W}{W}', 'Sorcery', 'Convoke (Your creatures can help cast this spell.)\nDestroy all nontoken creatures.', null, ['Convoke']],
  ['Cruise Test', '{7}{U}', 'Sorcery', 'Delve (Each card you exile from your graveyard while casting this spell pays for {1}.)\nDraw three cards.', null, ['Delve']],
  ['Bastion Test', '', 'Land', '{T}: Add {C}.\n{4}, {T}: Proliferate. (Choose any number of permanents and/or players, then give each another counter of each kind already there.)'],
  ['Revue Test', '{B}{R}', 'Creature — Human Shaman', 'When this creature dies, it deals damage equal to its power to any target.', '2/2'],
];
const db = dbWith(EXTRA);
const NAMES = [...EXTRA.map((c) => c[0]), 'Grizzly Bears', 'Hill Giant', 'Serra Angel', 'Lightning Bolt'];
const T = table(Object.fromEntries(NAMES.map((n) => [n, 3]).concat([['Mountain', 10], ['Forest', 14], ['Swamp', 4], ['Island', 6], ['Plains', 6]])), db);
const { playing, obj, put, lands, cast, resolveAll, choiceOf, choose, onField, life, throwsGame } = T;

test('the drafts', () => {
  const d = (name) => draftScript(db.named(name));
  for (const n of EXTRA.map((c) => c[0])) assert.equal(scriptStatus(db.named(n)), 'full', n);
  assert.deepEqual(d('Fight Test').spell, [{ do: [{ fight: 'targets' }], target: 'creature.you', target2: 'creature.notYou' }]);
  assert.deepEqual(d('Bite Test').spell[0].do, [{ bite: 'targets' }]);
  assert.deepEqual(d('Throne Test').spell[0].do, [{ addCounter: 1, to: 'target1' }, { fight: 'targets' }]);
  assert.equal(d('Brawler Test').triggers[0].do[0].fight, 'self');
  assert.deepEqual(d('Revue Test').triggers[0].do, [{ bite: 'self', to: 'target' }]);
});

test('a fight: each deals damage equal to its power to the other, whichever order the targets come in', () => {
  const { g, a, b } = playing();
  const giant = put(g, a.id, 'Hill Giant');
  const bears = put(g, b.id, 'Grizzly Bears');
  lands(g, a.id, 'Forest', 'Forest');
  cast(g, a.id, 'Fight Test', { targets: [bears, giant] });
  resolveAll(g);
  assert.equal(obj(g, bears), undefined, 'the Bears died');
  assert.equal(obj(g, giant).damage, 2);
});

test('a bite is one-way, and a fight needs a creature on each side', () => {
  const { g, a, b } = playing();
  const giant = put(g, a.id, 'Hill Giant');
  lands(g, a.id, 'Forest', 'Forest', 'Forest');
  throwsGame(() => cast(g, a.id, 'Fight Test'), /needs/);
  const angel = put(g, b.id, 'Serra Angel');
  cast(g, a.id, 'Bite Test', { targets: [giant, angel] });
  resolveAll(g);
  assert.equal(obj(g, angel).damage, 3);
  assert.equal(obj(g, giant).damage || 0, 0);
  throwsGame(() => cast(g, a.id, 'Fight Test', { targets: [giant, giant] }));
});

test('"Then it fights": the counter goes on the first target only, and an illegal target stops the fight', () => {
  const { g, a, b } = playing();
  const giant = put(g, a.id, 'Hill Giant');
  const bears = put(g, b.id, 'Grizzly Bears');
  lands(g, a.id, 'Forest', 'Forest', 'Forest', 'Forest');
  cast(g, a.id, 'Throne Test', { targets: [giant, bears] });
  resolveAll(g);
  assert.equal(obj(g, giant).counters['+1/+1'], 1);
  assert.equal(obj(g, bears), undefined, 'the Bears died');
  assert.equal(obj(g, giant).damage, 2);
  // the other side gone before it resolves: the counter still lands, no fight
  const bears2 = put(g, b.id, 'Grizzly Bears');
  cast(g, a.id, 'Throne Test', { targets: [giant, bears2] });
  g.act(b.id, { type: 'move', uid: bears2, to: 'graveyard' });
  resolveAll(g);
  assert.equal(obj(g, giant).counters['+1/+1'], 2);
  assert.equal(obj(g, giant).damage, 2);
});

test('a creature that fights as it enters, and one that bites as it dies', () => {
  const { g, a, b } = playing();
  const bears = put(g, b.id, 'Grizzly Bears');
  lands(g, a.id, 'Forest', 'Forest', 'Forest', 'Forest');
  cast(g, a.id, 'Brawler Test');
  resolveAll(g);
  choose(g, a.id, [bears]);
  resolveAll(g);
  assert.equal(obj(g, bears), undefined, 'the Bears died');
  assert.equal(obj(g, onField(g, 'Brawler Test')[0]).damage, 2);
  const revue = put(g, a.id, 'Revue Test');
  lands(g, a.id, 'Mountain');
  cast(g, a.id, 'Lightning Bolt', { targets: [revue] });
  resolveAll(g);
  assert.ok(choiceOf(g, a.id), 'chooses a target for the dying creature');
  const before = life(g, b);
  choose(g, a.id, [b.id]);
  resolveAll(g);
  assert.equal(life(g, b), before - 2);
});

test('kicker: the cost goes up, and "if it was kicked" / "instead" read it', () => {
  const d = (name) => draftScript(db.named(name));
  assert.deepEqual(d('Zap Test').spell[0].do, [{ damage: { forEach: 'kicked', times: 2, plus: 2 } }]);
  assert.deepEqual(d('Whack Test').triggers[0].if, { kicked: true });
  assert.deepEqual(d('Chalice Test').entersWith, { charge: 'kicked' });
  const { g, a, b } = playing();
  const castable = (name) => Object.entries(g.stateFor(a.id).mana.castable).find(([u]) => obj(g, u).card === T.ref(name));
  lands(g, a.id, 'Mountain');
  const start = life(g, b);
  cast(g, a.id, 'Zap Test', { targets: [b.id] });
  resolveAll(g);
  assert.equal(life(g, b), start - 2, 'not kicked');
  lands(g, a.id, 'Mountain', 'Mountain', 'Mountain', 'Mountain', 'Mountain');
  T.toHand(g, a.id, 'Zap Test');
  assert.equal(castable('Zap Test')[1][0].kicker.max, 1);
  cast(g, a.id, 'Zap Test', { targets: [b.id], kicked: true });
  resolveAll(g);
  assert.equal(life(g, b), start - 6, 'kicked: 4');
  // with nothing left to pay the kicker, asking for it fails
  throwsGame(() => cast(g, a.id, 'Zap Test', { targets: [b.id], kicked: true }), /mana/);
});

test('kicker on a permanent: an enters trigger that checks it, and multikicker counters', () => {
  const { g, a } = playing();
  const giant = put(g, a.id, 'Hill Giant');
  lands(g, a.id, 'Mountain');
  cast(g, a.id, 'Whack Test');
  resolveAll(g);
  assert.equal(obj(g, giant).damage || 0, 0);
  const pow = (u) => characteristics(g, obj(g, u)).power;
  assert.equal(pow(giant), 3, 'not kicked: no pump');
  lands(g, a.id, 'Mountain', 'Mountain');
  cast(g, a.id, 'Whack Test', { kicked: true });
  resolveAll(g);
  resolveAll(g);
  assert.equal(pow(giant), 4, 'kicked: +1/+0');
  lands(g, a.id, 'Forest', 'Forest', 'Forest', 'Forest', 'Forest', 'Forest');
  cast(g, a.id, 'Chalice Test', { kicked: 2 });
  resolveAll(g);
  assert.equal(obj(g, onField(g, 'Chalice Test')[0]).counters.charge, 2);
});

test('crew: tap creatures with enough power and the Vehicle is an artifact creature until end of turn', () => {
  const { g, a } = playing();
  const copter = put(g, a.id, 'Copter Test');
  const isCreature = () => characteristics(g, obj(g, copter)).creature;
  assert.equal(isCreature(), false);
  const ab = () => g.stateFor(a.id).mana.abilities[copter].find((x) => x.crew);
  assert.equal(ab().ok, false, 'nothing to crew with');
  const bears = put(g, a.id, 'Grizzly Bears');
  assert.equal(ab().ok, true);
  assert.deepEqual(ab().crew.creatures.map((c) => c.uid), [bears]);
  throwsGame(() => g.act(a.id, { type: 'activate', uid: copter, index: ab().index, crew: [] }), /power/);
  g.act(a.id, { type: 'activate', uid: copter, index: ab().index, crew: [bears] });
  resolveAll(g);
  assert.equal(obj(g, bears).tapped, true);
  assert.equal(isCreature(), true);
  assert.match(characteristics(g, obj(g, copter)).type, /Artifact Creature/);
  endTurn(g, a.id);
  assert.equal(isCreature(), false, 'wears off at end of turn');
});

test('a modal trigger: choose one as it triggers, from the modes that can be chosen', () => {
  const d = draftScript(db.named('Mode Test'));
  assert.equal(d.triggers[0].modes.length, 3);
  const { g, a, b } = playing();
  lands(g, a.id, 'Forest', 'Forest', 'Forest');
  cast(g, a.id, 'Mode Test');
  resolveAll(g);
  const c = choiceOf(g, a.id);
  assert.deepEqual(c.options.map((o) => o.label), ['You gain 3 life', 'Draw a card'], 'no artifact to destroy');
  const before = life(g, a);
  choose(g, a.id, ['0']);
  resolveAll(g);
  assert.equal(life(g, a), before + 3);
  const copter = put(g, b.id, 'Copter Test');
  lands(g, a.id, 'Forest', 'Forest', 'Forest');
  cast(g, a.id, 'Mode Test');
  resolveAll(g);
  assert.equal(choiceOf(g, a.id).options.length, 3);
  choose(g, a.id, ['2']);
  resolveAll(g);
  assert.equal(obj(g, copter), undefined, 'the artifact was destroyed');
});

test('storm: a copy for each spell cast before it this turn', () => {
  assert.equal(scriptStatus(db.named('Storm Test')), 'full');
  const { g, a, b } = playing();
  lands(g, a.id, 'Mountain', 'Mountain', 'Mountain', 'Mountain');
  const start = life(g, b);
  cast(g, a.id, 'Lightning Bolt', { targets: [b.id] });
  resolveAll(g);
  cast(g, a.id, 'Lightning Bolt', { targets: [b.id] });
  resolveAll(g);
  cast(g, a.id, 'Storm Test', { targets: [b.id] });
  assert.equal(g.zones.stack.length, 3, 'the spell and two copies');
  assert.ok(g.stateFor(a.id), 'the view copes with copies on the stack');
  resolveAll(g);
  assert.equal(life(g, b), start - 6 - 3);
  assert.equal(g.zones.stack.length, 0);
  assert.equal(g.zones.byPlayer[a.id].graveyard.filter((u) => obj(g, u).card === T.ref('Storm Test')).length, 1, 'only the card itself goes to the graveyard');
});

test('flashback that also costs life', () => {
  assert.equal(scriptStatus(db.named('Analysis Test')), 'full');
  const { g, a } = playing();
  lands(g, a.id, 'Island', 'Island', 'Island', 'Island');
  cast(g, a.id, 'Analysis Test', { targets: [a.id] });
  resolveAll(g);
  const gy = g.zones.byPlayer[a.id].graveyard.find((u) => obj(g, u).card === T.ref('Analysis Test'));
  lands(g, a.id, 'Island', 'Island');
  const before = life(g, a);
  g.act(a.id, { type: 'cast', uid: gy, targets: [a.id] });
  resolveAll(g);
  assert.equal(life(g, a), before - 3);
  assert.ok(g.zones.exile.some((u) => obj(g, u).card === T.ref('Analysis Test')), 'exiled after flashback');
});

test('convoke taps creatures to help pay (a coloured pip by colour, else {1}); delve exiles graveyard cards', () => {
  for (const n of ['Reckoning Test', 'Cruise Test']) assert.equal(scriptStatus(db.named(n)), 'full', n);
  const { g, a } = playing();
  const bears = put(g, a.id, 'Grizzly Bears'); // green: pays {1}
  const angel = put(g, a.id, 'Serra Angel'); // white: pays {W}
  lands(g, a.id, 'Plains', 'Plains', 'Plains', 'Plains');
  T.toHand(g, a.id, 'Reckoning Test');
  const castable = (name) => Object.entries(g.stateFor(a.id).mana.castable).find(([u]) => obj(g, u).card === T.ref(name))[1][0];
  assert.equal(castable('Reckoning Test').ok, true, 'castable with help');
  assert.deepEqual(castable('Reckoning Test').help.creatures.sort(), [bears, angel].sort());
  throwsGame(() => cast(g, a.id, 'Reckoning Test'), /mana/);
  cast(g, a.id, 'Reckoning Test', { convoke: [bears, angel] });
  resolveAll(g);
  assert.equal(onField(g, 'Grizzly Bears').length + onField(g, 'Serra Angel').length, 0);
  // delve: five cards in the graveyard and three Islands pay {7}{U}
  const gy = g.zones.byPlayer[a.id].graveyard;
  lands(g, a.id, 'Island', 'Island', 'Island');
  for (const n of ['Hill Giant', 'Hill Giant', 'Lightning Bolt', 'Lightning Bolt', 'Fight Test']) g.act(a.id, { type: 'move', uid: T.toHand(g, a.id, n), to: 'graveyard' });
  const five = gy.slice(-5);
  const cruise = T.toHand(g, a.id, 'Cruise Test');
  const hand = g.zones.byPlayer[a.id].hand.length;
  cast(g, a.id, 'Cruise Test', { uid: cruise, delve: five });
  resolveAll(g);
  assert.equal(g.zones.byPlayer[a.id].hand.length, hand - 1 + 3, 'drew three');
  assert.ok(five.every((u) => !gy.includes(u)));
});

test('proliferate: another counter of each kind on the permanents chosen', () => {
  assert.equal(scriptStatus(db.named('Bastion Test')), 'full');
  const { g, a, b } = playing();
  const giant = put(g, a.id, 'Hill Giant');
  const bears = put(g, b.id, 'Grizzly Bears');
  obj(g, giant).counters['+1/+1'] = 2;
  obj(g, bears).counters['-1/-1'] = 1;
  const bastion = put(g, a.id, 'Bastion Test');
  lands(g, a.id, 'Forest', 'Forest', 'Forest', 'Forest');
  const ab = g.stateFor(a.id).mana.abilities[bastion].find((x) => /Proliferate/.test(x.text));
  g.act(a.id, { type: 'activate', uid: bastion, index: ab.index });
  resolveAll(g);
  const c = choiceOf(g, a.id);
  assert.deepEqual(c.options.map((o) => o.value).sort(), [giant, bears].sort());
  choose(g, a.id, [giant, bears]);
  resolveAll(g);
  assert.equal(obj(g, giant).counters['+1/+1'], 3);
  assert.equal(obj(g, bears), undefined, 'the Bears got a second -1/-1 counter and died');
});
