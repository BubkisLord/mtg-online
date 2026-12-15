// A token previewed from a card ("Token: Orc Army" under Foray of Orcs): its preview can put copies onto
// the battlefield, or amass with it (public/table/actions.js tokenActions, sandbox 'amass').
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { tokenActions } from '../public/table/actions.js';
import { characteristics } from '../server/game/layers.js';

const T = table({ 'Grizzly Bears': 10, Swamp: 30 });
const { playing, obj, throwsGame } = T;

const ORC_ARMY = { name: 'Orc Army', type: 'Token Creature — Orc Army', pt: ['0', '0'], colors: ['B'], text: '', id: 'tok-orc-army' };
const FORAY = { name: 'Foray of Orcs', text: "Amass Orcs 2. When you do, Foray of Orcs deals X damage to target creature an opponent controls, where X is the amassed Army's power." };
const THOPTER = { name: 'Thopter', type: 'Token Artifact Creature — Thopter', pt: ['1', '1'], colors: [], text: 'Flying' };
const MAKER = { name: 'Whirler Rogue', text: 'When this creature enters, create two 1/1 colorless Thopter artifact creature tokens with flying.' };
const fake = (phase = 'playing') => { const sent = []; return { sent, ctx: { me: 'a', send: (x) => sent.push(x), state: { phase, players: [{ id: 'a' }, { id: 'b' }] } } }; };

test('a token from a card: Create, with the count the card says first', () => {
  const { ctx, sent } = fake();
  const A = tokenActions(ctx, { card: THOPTER, parent: MAKER });
  assert.deepEqual(A.filter((a) => a.group === 'primary').map((a) => a.label), ['Create 2', 'Create', 'Create 3']);
  A[0].run();
  assert.deepEqual(sent[0], { type: 'token', name: 'Thopter', types: 'Token Artifact Creature — Thopter', colors: [], text: 'Flying', pt: ['1', '1'], count: 2 });
  assert.ok(A.some((a) => a.label === 'Create 10'), 'more counts in "More"');
});

test('an Army token: Amass with the card\'s own amount first', () => {
  const { ctx, sent } = fake();
  const A = tokenActions(ctx, { card: ORC_ARMY, parent: FORAY });
  assert.equal(A[0].label, 'Amass Orcs 2');
  A[0].run();
  assert.deepEqual(sent[0], { type: 'amass', kind: 'Orc', n: 2 });
  assert.ok(A.some((a) => a.label === 'Create'));
  assert.ok(A.some((a) => a.label === 'Amass Orcs 1'));
});

test('no actions outside a game, or for a spectator', () => {
  assert.deepEqual(tokenActions(fake('lobby').ctx, { card: THOPTER }), []);
  const { ctx } = fake(); ctx.me = 'z';
  assert.deepEqual(tokenActions(ctx, { card: THOPTER }), []);
});

test('sandbox amass: makes a 0/0 Army first, then grows it; it is also the new type', () => {
  const { g, a } = playing();
  g.act(a.id, { type: 'amass', kind: 'Orc', n: 2 });
  const armies = g.zones.battlefield.filter((u) => /Army/.test(characteristics(g, obj(g, u)).type));
  assert.equal(armies.length, 1);
  assert.equal(characteristics(g, obj(g, armies[0])).power, 2);
  g.act(a.id, { type: 'amass', kind: 'Goblin', n: 3 });
  const c = characteristics(g, obj(g, armies[0]));
  assert.equal(c.power, 5, 'the same Army');
  assert.match(c.type, /Goblin/);
  throwsGame(() => g.act(a.id, { type: 'amass', kind: '<b>', n: 1 }), /creature type/);
  throwsGame(() => g.act(a.id, { type: 'amass', kind: 'Orc', n: 0 }), /amount/);
});
