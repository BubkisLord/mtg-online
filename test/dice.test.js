// Dice and coins for cards the engine doesn't run: the sandbox's roll action, the results row read
// from a card's "1—9 | …" table, and the by-hand "Roll a d20" button.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { handActions } from '../server/cards/hand-actions.js';
import { scriptInfo } from '../server/cards/status.js';
import { resultRow } from '../server/game/sandbox.js';

const EXTRA = [
  ['Plane Test', '{2}{U}', 'Sorcery', 'Roll a d20.\n1—9 | Draw two cards.\n10—19 | Scry 2, then draw two cards.\n20 | Scry 3, then draw three cards.'],
  // a table the engine can't run (Plane Test now plays itself: d20 tables, lane C round 17), for the by-hand buttons
  ['Odd Plane Test', '{2}{U}', 'Sorcery', 'Roll a d20.\n1—9 | Each player chooses a creature type.\n10—19 | Scry 2, then draw two cards.\n20 | Scry 3, then draw three cards.'],
  ['Portent Test', '{X}{U}', 'Instant', 'Roll a d20 and add the number of cards in your hand.\n1—14 | Draw X cards.\n15+ | Scry X, then draw X cards.'],
  ['Endeavor Test', '{4}{G}{G}', 'Sorcery', 'Roll two d4 and choose one result. Create a number of 3/3 green Beast creature tokens equal to that result.'],
];
const db = dbWith(EXTRA);
const T = table({ 'Plane Test': 2, 'Odd Plane Test': 2, 'Portent Test': 2, 'Endeavor Test': 2, Island: 30, Forest: 26 }, db);
const { playing, put, throwsGame } = T;
const acts = (name) => handActions(db.named(name), scriptInfo(db.named(name)));
const rolls = (g) => g.events.filter((e) => e.type === 'roll');

test('the results row a total falls in', () => {
  const text = db.named('Plane Test').text;
  assert.equal(resultRow(text, 4), '1—9: Draw two cards.');
  assert.equal(resultRow(text, 19), '10—19: Scry 2, then draw two cards.');
  assert.equal(resultRow(text, 20), '20: Scry 3, then draw three cards.');
  assert.equal(resultRow(db.named('Portent Test').text, 27), '15+: Scry X, then draw X cards.');
  assert.equal(resultRow('Flying', 3), null);
});

test('buttons: roll a d20, roll two d4, and a roll with something added asks how much', () => {
  assert.deepEqual(acts('Odd Plane Test').map((a) => [a.kind, a.label]), [['roll', 'Roll a d20']]);
  assert.deepEqual(acts('Endeavor Test').find((a) => a.kind === 'roll'), { kind: 'roll', sides: 4, dice: 2, label: 'Roll two d4' });
  const portent = acts('Portent Test').find((a) => a.kind === 'roll');
  assert.deepEqual([portent.label, portent.add], ['Roll a d20…', 'the number of cards in your hand']);
});

test('a by-hand roll is logged with the card and the row it lands on', () => {
  const { g, a } = playing();
  const plane = put(g, a.id, 'Odd Plane Test');
  const i = acts('Odd Plane Test').findIndex((x) => x.kind === 'roll');
  g.act(a.id, { type: 'byHand', uid: plane, i, kind: 'roll' });
  const r = rolls(g).at(-1);
  assert.equal(r.results.length, 1);
  assert.ok(r.results[0] >= 1 && r.results[0] <= 20);
  assert.match(r.text, new RegExp(`^${g.playerById(a.id).name} rolled a d20 for Odd Plane Test: ${r.results[0]} \\(\\d+(—\\d+)?: .+\\)\\.$`));
  const portent = put(g, a.id, 'Portent Test');
  g.act(a.id, { type: 'byHand', uid: portent, i: 0, kind: 'roll', add: 30 });
  assert.match(rolls(g).at(-1).text, /\+ 30 = \d+ \(15\+: Scry X, then draw X cards\.\)\.$/, 'anything over 30 is past every row but the open one');
  const endeavor = put(g, a.id, 'Endeavor Test');
  g.act(a.id, { type: 'byHand', uid: endeavor, i: acts('Endeavor Test').findIndex((x) => x.kind === 'roll'), kind: 'roll' });
  assert.equal(rolls(g).at(-1).results.length, 2, 'two dice, both shown');
});

test('any player can roll a die or flip a coin from their own menu', () => {
  const { g, b } = playing();
  g.act(b.id, { type: 'roll', sides: 6, die: true });
  const r = rolls(g).at(-1);
  assert.match(r.text, new RegExp(`^${g.playerById(b.id).name} rolled a d6: [1-6]\\.$`));
  g.act(b.id, { type: 'roll', sides: 2 });
  assert.match(rolls(g).at(-1).text, / flipped a coin: (heads|tails)\.$/);
  throwsGame(() => g.act(b.id, { type: 'roll', sides: 1000 }), /die/);
  const seen = new Set();
  for (let k = 0; k < 200; k++) { g.act(b.id, { type: 'roll', sides: 4, die: true }); seen.add(rolls(g).at(-1).results[0]); }
  assert.deepEqual([...seen].sort(), [1, 2, 3, 4], 'every face comes up');
});
