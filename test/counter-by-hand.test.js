// By hand: "Counter target … spell (unless its controller pays {3})" on a card the engine can't run
// (you click the spell on the stack, and its controller is asked to pay), and "you may put a land card
// from your hand onto the battlefield (tapped)".
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { handActions } from '../server/cards/hand-actions.js';
import { scriptInfo } from '../server/cards/status.js';
import { GameError } from '../server/game/errors.js';

const EXTRA = [
  ['Saw Test', '{1}{U}{U}', 'Instant', 'Counter target spell. Then the moon sings.'],
  ['Reject Test', '{1}{U}', 'Instant', "Counter target creature or planeswalker spell unless its controller pays {3}. If that spell is countered this way, exile it instead of putting it into its owner's graveyard. Then the moon sings."],
  ['Wail Test', '{1}{C}', 'Instant', 'Counter target sorcery spell. Then the moon sings.'],
  ['Grazer Test', '{G}', 'Creature — Sheep', 'When this creature enters, you may put a land card from your hand onto the battlefield tapped. Then the moon sings.', '0/3'],
  ['Bear Test', '{1}{G}', 'Creature — Bear', '', '2/2'],
  ['Bolt Test', '{R}', 'Instant', 'Then the moon sings.'],
];
const db = dbWith(EXTRA);
const T = table({ 'Saw Test': 1, 'Reject Test': 2, 'Wail Test': 1, 'Grazer Test': 1, 'Bear Test': 4, 'Bolt Test': 2, Plains: 20, Forest: 6 }, db);
const { playing, obj, put, zone, choiceOf, toHand } = T;
const acts = (n) => handActions(db.named(n), scriptInfo(db.named(n)));
const idx = (n, kind) => acts(n).findIndex((x) => x.kind === kind);
const onStack = (g, pid, n) => { g.act(pid, { type: 'move', uid: toHand(g, pid, n), to: 'stack', free: true }); return g.zones.stack.at(-1); };
const has = (g, pid, z, n) => (zone(g, pid, z) || g.zones[z]).some((u) => g.cardName(obj(g, u)) === n);

test('the counter buttons read the kind of spell and the payment', () => {
  const r = acts('Reject Test').find((x) => x.kind === 'counterSpell');
  assert.deepEqual([r.kinds.any, r.unless, r.exile, r.label], [['creature', 'planeswalker'], '{3}', true, 'Counter a creature or planeswalker spell unless its controller pays {3} (exile it)…']);
  assert.equal(acts('Saw Test').find((x) => x.kind === 'counterSpell').label, 'Counter a spell…');
  assert.equal(acts('Grazer Test').find((x) => x.kind === 'landFromHand').label, 'Put a land card from your hand onto the battlefield tapped…');
});

test('by hand: the clicked spell is countered, and only a spell of the right kind', () => {
  const { g, a, b } = playing();
  const bear = onStack(g, b.id, 'Bear Test');
  const saw = onStack(g, a.id, 'Saw Test');
  const wail = onStack(g, a.id, 'Wail Test');
  assert.throws(() => g.act(a.id, { type: 'byHand', uid: wail, i: idx('Wail Test', 'counterSpell'), kind: 'counterSpell', targets: [bear] }), (e) => e instanceof GameError && /sorcery spells only/.test(e.message));
  assert.throws(() => g.act(a.id, { type: 'byHand', uid: saw, i: idx('Saw Test', 'counterSpell'), kind: 'counterSpell', targets: [saw] }), GameError);
  g.act(a.id, { type: 'byHand', uid: saw, i: idx('Saw Test', 'counterSpell'), kind: 'counterSpell', targets: [bear] });
  assert.ok(!g.zones.stack.includes(bear) && has(g, b.id, 'graveyard', 'Bear Test'));
});

test('by hand: "unless its controller pays {3}" asks them; not paying exiles it (Reject)', () => {
  const { g, a, b } = playing();
  for (let i = 0; i < 3; i++) put(g, b.id, 'Plains');
  const bear = onStack(g, b.id, 'Bear Test');
  const rej = onStack(g, a.id, 'Reject Test');
  g.act(a.id, { type: 'byHand', uid: rej, i: idx('Reject Test', 'counterSpell'), kind: 'counterSpell', targets: [bear] });
  const c = choiceOf(g, b.id);
  assert.match(c.prompt, /pay \{3\}/);
  g.act(b.id, { type: 'choose', id: c.id, values: ['no'] });
  assert.ok(!g.zones.stack.includes(bear) && has(g, b.id, 'exile', 'Bear Test') && !has(g, b.id, 'graveyard', 'Bear Test'));

  // paying keeps the spell
  const bear2 = onStack(g, b.id, 'Bear Test');
  const rej2 = onStack(g, a.id, 'Reject Test');
  g.act(a.id, { type: 'byHand', uid: rej2, i: idx('Reject Test', 'counterSpell'), kind: 'counterSpell', targets: [bear2] });
  g.act(b.id, { type: 'choose', id: choiceOf(g, b.id).id, values: ['pay'] });
  assert.equal(obj(g, bear2)?.zone, 'stack');
  assert.ok(g.zones.battlefield.filter((u) => obj(g, u).controller === b.id).every((u) => obj(g, u).tapped), 'the lands paid');
});

test('by hand: a land card from your hand onto the battlefield tapped', () => {
  const { g, a } = playing();
  const grazer = put(g, a.id, 'Grazer Test');
  const forest = toHand(g, a.id, 'Forest');
  const played = g.playerById(a.id).landsPlayed;
  g.act(a.id, { type: 'byHand', uid: grazer, i: idx('Grazer Test', 'landFromHand'), kind: 'landFromHand' });
  const c = choiceOf(g, a.id);
  assert.ok(c.options.every((o) => /Plains|Forest/.test(o.label)), 'only lands');
  g.act(a.id, { type: 'choose', id: c.id, values: [forest] });
  const f = g.zones.battlefield.map((u) => obj(g, u)).find((o) => g.cardName(o) === 'Forest');
  assert.ok(f?.tapped);
  assert.equal(g.playerById(a.id).landsPlayed, played, 'not the land for the turn');
});
