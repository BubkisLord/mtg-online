// Card automation, fifteenth round: modal spells with several targeted modes ("Choose two —",
// "Choose one or more —"), escalate, "tap all creatures your opponents control" and countering abilities.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';
import { draftScript } from '../server/cards/drafter.js';
import { characteristics } from '../server/game/layers.js';

const EXTRA = [
  ['Command Test', '{1}{B}{R}', 'Instant', "Choose two —\n• Return target creature card from your graveyard to your hand.\n• Command Test deals 2 damage to any target.\n• Destroy target artifact.\n• Target player discards a card."],
  ['Effort Test', '{1}{W}{W}', 'Sorcery', 'Escalate—Tap an untapped creature you control. (Pay this cost for each mode chosen beyond the first.)\nChoose one or more —\n• Destroy target creature with power 4 or greater.\n• Destroy target enchantment.\n• Put a +1/+1 counter on each creature target player controls.'],
  ['Mana Escalate Test', '{1}{G}', 'Instant', 'Escalate {G} (Pay this cost for each mode chosen beyond the first.)\nChoose one or more —\n• Target creature gets +2/+2 until end of turn.\n• Destroy target artifact.\n• You gain 3 life.'],
  ['Cryptic Test', '{1}{U}{U}{U}', 'Instant', 'Choose two —\n• Counter target spell.\n• Return target permanent to its owner\'s hand.\n• Tap all creatures your opponents control.\n• Draw a card.'],
  ['Epiphany Test', '{4}{U}{U}', 'Instant', 'Choose one or more —\n• Counter target spell.\n• Counter target activated or triggered ability.\n• Return target nonland permanent to its owner\'s hand.\n• Target player draws a card.'],
  ['Big Test', '{3}{G}', 'Creature — Beast', '', '5/5'],
  ['Aura Thing', '{W}', 'Enchantment', ''],
];
const db = dbWith(EXTRA);
const T = table({ 'Command Test': 2, 'Effort Test': 2, 'Mana Escalate Test': 2, 'Cryptic Test': 2, 'Epiphany Test': 2, 'Big Test': 2, 'Aura Thing': 2, 'Grizzly Bears': 6, Ornithopter: 2, Mountain: 10, Plains: 10, Swamp: 10, Forest: 10, Island: 10 }, db);
const { playing, obj, lands, put, toHand, throwsGame, zone } = T;
const ch = (g, u) => characteristics(g, obj(g, u));
function resolve(g) { for (let i = 0; i < 20 && g.zones.stack.length; i++) for (const p of g.players) if (g.zones.stack.length) { try { g.act(p.id, { type: 'pass' }); } catch { /* not theirs */ } } }
const named = (g, n) => g.zones.battlefield.filter((u) => ch(g, u).name === n);

test('drafts: commands, escalate, tap all, counter an ability', () => {
  for (const n of ['Command Test', 'Effort Test', 'Mana Escalate Test', 'Cryptic Test', 'Epiphany Test']) assert.equal(scriptStatus(db.named(n)), 'full', n);
  assert.deepEqual(draftScript(db.named('Effort Test')).escalate, { tap: 'creature' });
  assert.deepEqual(draftScript(db.named('Mana Escalate Test')).escalate, { mana: '{G}' });
  assert.deepEqual(draftScript(db.named('Cryptic Test')).modes[2].do, [{ tap: true, to: 'all:creature.notYou' }]);
  assert.equal(draftScript(db.named('Epiphany Test')).modes[1].target, 'spell.ability');
});

test('choose two: two targeted modes, each with its own target', () => {
  const { g, a, b } = playing();
  lands(g, a.id, 'Swamp', 'Mountain', 'Mountain');
  const bears = put(g, b.id, 'Grizzly Bears'), thopter = put(g, b.id, 'Ornithopter');
  const cmd = toHand(g, a.id, 'Command Test');
  const f = g.stateFor(a.id).mana.castable[cmd][0];
  assert.equal(f.modes.length, 4);
  throwsGame(() => g.act(a.id, { type: 'cast', uid: cmd, modes: [1, 2], targets: [bears] }), /targets for each mode/);
  // given in either order, the modes run in printed order
  g.act(a.id, { type: 'cast', uid: cmd, modes: [2, 1], targets: [[bears], [thopter]] });
  const s = obj(g, g.zones.stack.at(-1));
  assert.deepEqual(s.modes, [1, 2]);
  assert.deepEqual(s.targets, [bears, thopter]);
  resolve(g);
  assert.equal(named(g, 'Grizzly Bears').length, 0);
  assert.equal(named(g, 'Ornithopter').length, 0);
});

test('a mode whose target is gone does nothing; the other still happens', () => {
  const { g, a, b } = playing();
  lands(g, a.id, 'Swamp', 'Mountain', 'Mountain');
  const thopter = put(g, b.id, 'Ornithopter');
  const cmd = toHand(g, a.id, 'Command Test');
  const life = b.life;
  g.act(a.id, { type: 'cast', uid: cmd, modes: [1, 2], targets: [[b.id], [thopter]] });
  g.zones.battlefield.splice(g.zones.battlefield.indexOf(thopter), 1); // the artifact leaves
  obj(g, thopter).zone = 'exile';
  resolve(g);
  assert.equal(b.life, life - 2);
  assert.equal(g.zones.stack.length, 0);
});

test('the same object can be the target of two modes', () => {
  const { g, a, b } = playing();
  lands(g, a.id, 'Swamp', 'Mountain', 'Mountain');
  const thopter = put(g, b.id, 'Ornithopter');
  const cmd = toHand(g, a.id, 'Command Test');
  g.act(a.id, { type: 'cast', uid: cmd, modes: [1, 2], targets: [[thopter], [thopter]] });
  resolve(g);
  assert.equal(named(g, 'Ornithopter').length, 0);
});

test('escalate by tapping creatures: one for each extra mode', () => {
  const { g, a, b } = playing();
  lands(g, a.id, 'Plains', 'Plains', 'Plains');
  const big = put(g, b.id, 'Big Test'), aura = put(g, b.id, 'Aura Thing');
  const mine = [put(g, a.id, 'Grizzly Bears'), put(g, a.id, 'Grizzly Bears')];
  const eff = toHand(g, a.id, 'Effort Test');
  const f = g.stateFor(a.id).mana.castable[eff][0];
  assert.equal(f.escalate.tap, 'creature');
  assert.deepEqual([...f.escalate.creatures].sort(), [...mine].sort());
  throwsGame(() => g.act(a.id, { type: 'cast', uid: eff, modes: [0, 1, 2], targets: [[big], [aura], [a.id]], escalate: [mine[0]] }), /tap 2 untapped/);
  g.act(a.id, { type: 'cast', uid: eff, modes: [0, 1, 2], targets: [[big], [aura], [a.id]], escalate: mine });
  assert.ok(mine.every((u) => obj(g, u).tapped));
  resolve(g);
  assert.equal(named(g, 'Big Test').length, 0);
  assert.equal(named(g, 'Aura Thing').length, 0);
  assert.ok(mine.every((u) => (obj(g, u).counters?.['+1/+1'] || 0) === 1));
});

test('escalate with mana: the extra cost for each extra mode', () => {
  const { g, a, b } = playing();
  const [f1, f2] = lands(g, a.id, 'Forest', 'Forest');
  const thopter = put(g, b.id, 'Ornithopter'), bears = put(g, a.id, 'Grizzly Bears');
  const esc = toHand(g, a.id, 'Mana Escalate Test');
  throwsGame(() => g.act(a.id, { type: 'cast', uid: esc, modes: [0, 1], targets: [[bears], [thopter]] }), /Not enough mana/);
  const more = lands(g, a.id, 'Forest', 'Forest');
  const life = a.life;
  g.act(a.id, { type: 'cast', uid: esc, modes: [0, 1, 2], targets: [[bears], [thopter]] });
  assert.ok([f1, f2, ...more].every((u) => obj(g, u).tapped));
  resolve(g);
  assert.equal(a.life, life + 3);
  assert.equal(named(g, 'Ornithopter').length, 0);
  assert.equal(ch(g, bears).power, 4);
});

test('Cryptic: counter a spell and tap all creatures the opponents control', () => {
  const { g, a, b } = playing();
  lands(g, a.id, 'Island', 'Island', 'Island', 'Island', 'Swamp', 'Mountain', 'Mountain');
  const bears = put(g, b.id, 'Grizzly Bears'), mine = put(g, a.id, 'Grizzly Bears');
  const cmd = toHand(g, a.id, 'Command Test');
  g.act(a.id, { type: 'cast', uid: cmd, modes: [1, 3], targets: [[bears], [b.id]] });
  const spell = g.zones.stack.at(-1);
  const cry = toHand(g, a.id, 'Cryptic Test');
  g.act(a.id, { type: 'cast', uid: cry, modes: [0, 2], targets: [[spell]] });
  resolve(g);
  assert.ok(obj(g, bears).tapped);
  assert.ok(!obj(g, mine).tapped);
  assert.equal(named(g, 'Grizzly Bears').length, 2);
  assert.ok(zone(g, a.id, 'graveyard').some((u) => ch(g, u).name === 'Command Test'));
});

test('Epiphany: only an ability is the ability mode target; counter a spell and draw', () => {
  const { g, a, b } = playing();
  lands(g, a.id, ...Array(6).fill('Island'), 'Swamp', 'Mountain', 'Mountain');
  const cmd = toHand(g, a.id, 'Command Test');
  g.act(a.id, { type: 'cast', uid: cmd, modes: [1, 3], targets: [[b.id], [b.id]] });
  const spell = g.zones.stack.at(-1);
  const epi = toHand(g, a.id, 'Epiphany Test');
  throwsGame(() => g.act(a.id, { type: 'cast', uid: epi, modes: [1], targets: [spell] }), /can't target/);
  const f = g.stateFor(a.id).mana.castable[epi][0];
  assert.equal(f.modes[1].ok, false); // no ability on the stack
  g.act(a.id, { type: 'cast', uid: epi, modes: [0, 3], targets: [[spell], [a.id]] });
  const hand = zone(g, a.id, 'hand').length;
  resolve(g);
  assert.equal(zone(g, a.id, 'hand').length, hand + 1);
  assert.ok(zone(g, a.id, 'graveyard').some((u) => ch(g, u).name === 'Command Test'));
});
