// Card automation, fourteenth round: spells and abilities with a number of targets ("two target
// creatures", "X target creatures", "up to X target artifacts and/or enchantments").
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';
import { draftScript } from '../server/cards/drafter.js';
import { characteristics } from '../server/game/layers.js';

const EXTRA = [
  ['Pest Test', '{X}{B}{G}', 'Sorcery', 'Destroy up to X target artifacts and/or enchantments. Create twice X 1/1 black and green Pest creature tokens with "When this token dies, you gain 1 life."'],
  ['Tapper Test', '{X}{W}', 'Enchantment', 'When this enchantment enters, tap X target creatures.'],
  ['Doom Test', '{X}{B}{B}', 'Sorcery', 'Destroy X target creatures.'],
  ['Support Test', '{1}{G}', 'Enchantment', 'When this enchantment enters, support 2. (Put a +1/+1 counter on each of up to two target creatures.)'],
  ['Bolts Test', '{2}{R}', 'Sorcery', 'Bolts Test deals 3 damage to each of up to two target creatures.'],
  ['Pair Test', '{2}{B}', 'Sorcery', 'Destroy two target creatures.'],
];
const db = dbWith(EXTRA);
const T = table({ 'Pest Test': 2, 'Tapper Test': 2, 'Doom Test': 2, 'Pair Test': 2, 'Support Test': 2, 'Bolts Test': 2, Mountain: 6, 'Grizzly Bears': 6, Ornithopter: 2, Plains: 10, Swamp: 10, Forest: 10 }, db);
const { playing, obj, lands, put, toHand, throwsGame } = T;
const ch = (g, u) => characteristics(g, obj(g, u));
function resolve(g) { for (let i = 0; i < 20 && g.zones.stack.length; i++) for (const p of g.players) if (g.zones.stack.length) { try { g.act(p.id, { type: 'pass' }); } catch { /* not theirs */ } } }
const named = (g, n) => g.zones.battlefield.filter((u) => ch(g, u).name === n);
const castable = (g, pid, uid) => g.stateFor(pid).mana.castable[uid];

test('drafts: a count of targets, X targets, up to X, and/or', () => {
  for (const n of ['Pest Test', 'Tapper Test', 'Doom Test', 'Pair Test']) assert.equal(scriptStatus(db.named(n)), 'full', n);
  assert.deepEqual(draftScript(db.named('Pair Test')).spell[0], { do: [{ destroy: true }], target: 'creature', count: 2 });
  assert.equal(draftScript(db.named('Doom Test')).spell[0].count, 'X');
  const pest = draftScript(db.named('Pest Test')).spell[0];
  assert.equal(pest.upTo, 'X');
  assert.equal(pest.target, 'artifact|enchantment');
  assert.deepEqual(pest.do[1].createToken.n, { forEach: 'X', times: 2 });
});

test('two target creatures: exactly two, both destroyed', () => {
  const { g, a, b } = playing();
  lands(g, a.id, 'Swamp', 'Swamp', 'Swamp');
  const x = put(g, b.id, 'Grizzly Bears'), y = put(g, b.id, 'Grizzly Bears');
  const pair = toHand(g, a.id, 'Pair Test');
  assert.deepEqual([castable(g, a.id, pair)[0].targets.min, castable(g, a.id, pair)[0].targets.max], [2, 2]);
  throwsGame(() => g.act(a.id, { type: 'cast', uid: pair, targets: [x] }), /takes 2 targets/);
  g.act(a.id, { type: 'cast', uid: pair, targets: [x, y] });
  resolve(g);
  assert.equal(named(g, 'Grizzly Bears').length, 0);
});

test('X target creatures: X picks how many; the cast menu says so', () => {
  const { g, a, b } = playing();
  lands(g, a.id, ...Array(5).fill('Swamp'));
  const bears = [put(g, b.id, 'Grizzly Bears'), put(g, b.id, 'Grizzly Bears'), put(g, b.id, 'Grizzly Bears')];
  const doom = toHand(g, a.id, 'Doom Test');
  assert.equal(castable(g, a.id, doom)[0].targets.x, 'exactly');
  throwsGame(() => g.act(a.id, { type: 'cast', uid: doom, x: 2, targets: [bears[0]] }), /takes 2 targets/);
  g.act(a.id, { type: 'cast', uid: doom, x: 2, targets: bears.slice(0, 2) });
  resolve(g);
  assert.deepEqual(named(g, 'Grizzly Bears'), [bears[2]]);
});

test('up to X targets and twice X tokens', () => {
  const { g, a, b } = playing();
  lands(g, a.id, 'Swamp', 'Forest', 'Forest', 'Forest', 'Swamp');
  const thopter = put(g, b.id, 'Ornithopter');
  const pest = toHand(g, a.id, 'Pest Test');
  assert.equal(castable(g, a.id, pest)[0].targets.x, 'upTo');
  g.act(a.id, { type: 'cast', uid: pest, x: 3, targets: [thopter] });
  resolve(g);
  assert.ok(!g.zones.battlefield.includes(thopter));
  assert.equal(named(g, 'Pest').length, 6);
});

test('an enters trigger with X targets: X from the cast; fewer creatures than X taps them all', () => {
  const { g, a, b } = playing();
  lands(g, a.id, ...Array(4).fill('Plains'));
  const bears = [put(g, b.id, 'Grizzly Bears'), put(g, b.id, 'Grizzly Bears')];
  const tapper = toHand(g, a.id, 'Tapper Test');
  g.act(a.id, { type: 'cast', uid: tapper, x: 3 });
  resolve(g);
  // three targets wanted, two creatures there: both, with no choice to make
  const c = g.stateFor(a.id).choice;
  if (c?.mine) g.act(a.id, { type: 'choose', id: c.id, values: c.options.map((o) => o.value).slice(0, c.max) });
  resolve(g);
  assert.ok(bears.every((u) => obj(g, u).tapped));
});

test('support 2 and "each of up to two target creatures"', () => {
  const { g, a, b } = playing();
  lands(g, a.id, 'Forest', 'Forest', 'Mountain', 'Mountain', 'Mountain');
  const mine = [put(g, a.id, 'Grizzly Bears'), put(g, a.id, 'Grizzly Bears')];
  const sup = toHand(g, a.id, 'Support Test');
  g.act(a.id, { type: 'cast', uid: sup });
  resolve(g);
  const c = g.stateFor(a.id).choice;
  assert.ok(c?.mine && c.max === 2, 'up to two');
  g.act(a.id, { type: 'choose', id: c.id, values: mine });
  resolve(g);
  assert.deepEqual(mine.map((u) => ch(g, u).power), [3, 3]);
  const theirs = [put(g, b.id, 'Grizzly Bears'), put(g, b.id, 'Grizzly Bears')];
  const bolts = toHand(g, a.id, 'Bolts Test');
  g.act(a.id, { type: 'cast', uid: bolts, targets: theirs });
  resolve(g);
  assert.ok(theirs.every((u) => !g.zones.battlefield.includes(u)));
});
