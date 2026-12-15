// Monstrosity N (rule 701.37) runs by itself, once, and "When ~ becomes monstrous" triggers; cards the
// engine can't run get by-hand buttons for Monstrosity and for fights ("target creature you control
// fights target creature you don't control", "it fights up to one target creature …", "deals damage
// equal to its power to …").
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { handActions } from '../server/cards/hand-actions.js';
import { scriptInfo } from '../server/cards/status.js';
import { scriptByName } from '../server/cards/registry.js';

const EXTRA = [
  ['Lion Test', '{1}{G}', 'Creature — Cat', '{1}: Monstrosity 2. (If this creature isn\'t monstrous, put two +1/+1 counters on it and it becomes monstrous.)\nWhen this creature becomes monstrous, you gain 3 life.', '2/2'],
  ['Hydra Test', '{G}', 'Creature — Hydra', '{X}{G}: Monstrosity X. Then the moon sings.', '1/1'],
  ['Brawl Test', '{G}', 'Sorcery', "Target creature you control fights target creature you don't control. Then the moon sings."],
  ['Rex Test', '{3}{G}', 'Creature — Dinosaur', "Whenever this creature is dealt damage, it fights up to one target creature you don't control. Then the moon sings.", '5/5'],
  ['Big Test', '{3}{G}', 'Creature — Beast', '', '4/4'],
  ['Bear Test', '{1}{G}', 'Creature — Bear', '', '2/2'],
];
const db = dbWith(EXTRA);
const T = table({ 'Lion Test': 1, 'Hydra Test': 1, 'Brawl Test': 1, 'Rex Test': 1, 'Big Test': 2, 'Bear Test': 4, Forest: 30 }, db);
const { playing, obj, put, resolveAll, lands, toHand } = T;
const acts = (n) => handActions(db.named(n), scriptInfo(db.named(n)));
const idx = (n, kind) => acts(n).findIndex((x) => x.kind === kind);
const plus = (g, u) => obj(g, u).counters['+1/+1'] || 0;
const alive = (g, u) => g.zones.battlefield.includes(u);

test('the drafter reads Monstrosity and its trigger', () => {
  const s = scriptByName('Lion Test', db.named('Lion Test'));
  assert.deepEqual(s.activated[0].do, [{ monstrosity: 2 }]);
  assert.equal(s.triggers[0].on, 'monstrous');
  assert.equal(scriptInfo(db.named('Lion Test')).status, 'full');
  const f = acts('Brawl Test').find((x) => x.kind === 'fight');
  assert.deepEqual([f.first, f.firstFilter, f.filter, f.label], ['pick', 'creature.you', 'creature.notYou', "A creature you control fights a creature you don't control…"]);
  assert.deepEqual([acts('Rex Test').find((x) => x.kind === 'fight').first, acts('Hydra Test').find((x) => x.kind === 'monstrosity').n], ['self', null]);
});

test('Monstrosity puts the counters on once, and "becomes monstrous" triggers once', () => {
  const { g, a } = playing();
  const lion = put(g, a.id, 'Lion Test');
  lands(g, a.id, 'Forest', 'Forest');
  const life = g.playerById(a.id).life;
  for (let i = 0; i < 2; i++) { g.act(a.id, { type: 'activate', uid: lion, index: T.abilities(g, a.id, lion)[0].index }); resolveAll(g); }
  assert.equal(plus(g, lion), 2);
  assert.equal(obj(g, lion).monstrous, true);
  assert.equal(g.playerById(a.id).life, life + 3);
});

test('by hand: Monstrosity X asks for X; a fight between two creatures you click', () => {
  const { g, a, b } = playing();
  const hydra = put(g, a.id, 'Hydra Test');
  g.act(a.id, { type: 'byHand', uid: hydra, i: idx('Hydra Test', 'monstrosity'), kind: 'monstrosity', n: 3 });
  g.act(a.id, { type: 'byHand', uid: hydra, i: idx('Hydra Test', 'monstrosity'), kind: 'monstrosity', n: 3 });
  assert.equal(plus(g, hydra), 3, 'only once');

  const big = put(g, a.id, 'Big Test');
  const bear = put(g, b.id, 'Bear Test');
  g.act(a.id, { type: 'move', uid: toHand(g, a.id, 'Brawl Test'), to: 'stack', free: true });
  const brawl = g.zones.stack.at(-1);
  const i = idx('Brawl Test', 'fight');
  assert.throws(() => g.act(a.id, { type: 'byHand', uid: brawl, i, kind: 'fight', targets: [bear, big] }), /you control/);
  g.act(a.id, { type: 'byHand', uid: brawl, i, kind: 'fight', targets: [big, bear] });
  assert.ok(!alive(g, bear));
  assert.equal(obj(g, big).damage, 2);
});

test('by hand: "it fights up to one target creature" fights with ~', () => {
  const { g, a, b } = playing();
  const rex = put(g, a.id, 'Rex Test');
  const bear = put(g, b.id, 'Bear Test');
  g.act(a.id, { type: 'byHand', uid: rex, i: idx('Rex Test', 'fight'), kind: 'fight', targets: [bear] });
  assert.ok(!alive(g, bear));
  assert.equal(obj(g, rex).damage, 2);
});
