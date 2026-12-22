// "You control another …": the permanent that asks never counts itself (Ballynock Cohort, Dwynen's Elite, Blind-Spot Giant),
// and "two or more other Wolves" (Chief Warg's Company).
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';
import { characteristics } from '../server/game/layers.js';
import { cantAttack } from '../server/game/combat.js';

const EXTRA = [
  ['Cohort Another', '{2}{W}', 'Creature — Kithkin Soldier', 'This creature gets +1/+1 as long as you control another white creature.', '2/2'],
  ['Elite Another', '{1}{G}', 'Creature — Elf Warrior', 'When this creature enters, if you control another Elf, create a 1/1 green Elf Warrior creature token.', '2/2'],
  ['Giant Another', '{2}{R}', 'Creature — Giant', "This creature can't attack or block unless you control another Giant.", '4/3'],
  ['Pack Another', '{2}{G}', 'Creature — Wolf', "This creature can't attack unless you control two or more other Wolves.", '4/4'],
  ['Rhonas Another', '{2}{G}', 'Creature — God', "This creature can't attack or block unless you control another creature with power 4 or greater.", '5/5'],
];
const db = dbWith(EXTRA);
const { playing, obj, put, tokens, resolveAll } = table(Object.fromEntries([...EXTRA.map((c) => [c[0], 6]), ['Grizzly Bears', 6], ['Forest', 20]]), db);

test('every card here plays fully', () => {
  for (const [name] of EXTRA) assert.equal(scriptStatus(db.named(name)), 'full', name);
});

test('a bonus needs a second creature', () => {
  const { g, a, b } = playing(2);
  const one = put(g, a.id, 'Cohort Another'), power = () => characteristics(g, obj(g, one)).power;
  assert.equal(power(), 2, 'alone');
  put(g, a.id, 'Grizzly Bears'); put(g, b.id, 'Cohort Another');
  assert.equal(power(), 2, 'a green one, or the opponent\'s, is no help');
  put(g, a.id, 'Cohort Another');
  assert.equal(power(), 3);
});

test('so does an "if you control another" trigger', () => {
  const { g, a } = playing(2), elves = () => tokens(g, 'Elf Warrior').length;
  put(g, a.id, 'Elite Another'); resolveAll(g);
  assert.equal(elves(), 0, 'alone');
  put(g, a.id, 'Elite Another'); resolveAll(g);
  assert.equal(elves(), 1);
});

test('and an attack', () => {
  const { g, a, b } = playing(2);
  for (const [name, need] of [['Giant Another', 1], ['Rhonas Another', 0], ['Pack Another', 2]]) {
    const o = obj(g, put(g, a.id, name)); o.sick = false;
    if (name === 'Rhonas Another') { assert.equal(cantAttack(g, o, b.id), null, 'the 4/3 Giants are big enough'); continue; }
    for (let i = 0; i < need; i++) { assert.ok(cantAttack(g, o, b.id), `${name}, with ${i} more`); put(g, a.id, name); }
    assert.equal(cantAttack(g, o, b.id), null, name);
  }
  const { g: h, a: c, b: d } = playing(2);
  assert.ok(cantAttack(h, obj(h, put(h, c.id, 'Rhonas Another')), d.id), 'its own power doesn\'t count');
});
