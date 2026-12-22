// "Add a rule" (public/rule-builder.js): whatever it writes, the table plays by itself.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { whenFor, whatFor, atFor, ruleText, KEYWORDS, TOKEN_COLORS } from '../public/rule-builder.js';
import { dbWith } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';

const types = { 'Creature — Jedi': '2/2', Artifact: null, Enchantment: null, Instant: null, Sorcery: null };
const NAME = 'Force Push';
// the rules that don't run: every one on a card of its own, read as the card index reads a real one
const all = []; // every card so far: a name and an id are read once
function byHand(rows) {
  const named = rows.map(([type, text], i) => [type, text, `${NAME} ${all.length + i}`]).map(([type, text, name]) => [name, '{2}{U}', type, text.replaceAll(NAME, name), ...(types[type] ? [types[type]] : [])]);
  all.push(...named);
  const db = dbWith(all);
  return named.filter(([name]) => scriptStatus(db.named(name)) !== 'full').map(([, , type, text]) => `${type}: ${text}`);
}

test('every rule the menus can write runs by itself', () => {
  const rows = [];
  for (const type of Object.keys(types)) for (const what of whatFor(type)) {
    if (what.keyword) continue;
    for (const when of whenFor(type)) for (const at of what.at ? atFor(what, type).map((x) => x[0]) : [null]) for (const n of what.n ? [1, 3] : [1]) rows.push([type, ruleText({ when: when.id, what: what.id, n, at, cost: '{2}', tap: true }, { type, name: NAME })]);
  }
  assert.deepEqual(byHand([['Sorcery', 'Wave your arms.']]), ['Sorcery: Wave your arms.'], 'it does notice');
  assert.ok(rows.length > 500, String(rows.length));
  assert.deepEqual(byHand(rows), []);
});

test('keywords and token colours too', () => {
  const type = 'Creature — Jedi';
  assert.deepEqual(byHand(KEYWORDS.map((keyword) => [type, ruleText({ what: 'keyword', keyword }, { type })])), []);
  assert.deepEqual(byHand(TOKEN_COLORS.map((color) => ['Sorcery', ruleText({ when: 'cast', what: 'token', n: 2, token: { color, p: 2, t: 1, kind: 'jedi' } }, { type: 'Sorcery', name: NAME })])), []);
});

test('it reads like a card', () => {
  const say = (r, type = 'Creature') => ruleText(r, { type, name: 'Force Push' });
  assert.equal(say({ when: 'enters', what: 'draw', n: 1 }), 'When this creature enters, draw a card.');
  assert.equal(say({ when: 'pay', what: 'damage', n: 2, at: 'any', cost: '{R}', tap: true }), '{R}, {T}: This creature deals 2 damage to any target.');
  assert.equal(say({ when: 'cast', what: 'damage', n: 3, at: 'creature' }, 'Instant'), 'Force Push deals 3 damage to target creature.');
  assert.equal(say({ when: 'dies', what: 'token', n: 2, token: { kind: 'droid', color: 'colorless', p: 1, t: 1 } }), 'When this creature dies, create two 1/1 colorless Droid creature tokens.');
});
