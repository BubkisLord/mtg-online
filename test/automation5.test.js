// Card automation, fifth round: Clones ("You may have this creature enter as a copy of …", with their
// exceptions), ward costs paid in life, "This spell can't be countered", and triggers that add mana.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith, endTurn } from './helpers.js';
import { draftScript } from '../server/cards/drafter.js';
import { scriptStatus } from '../server/cards/status.js';
import { characteristics } from '../server/game/layers.js';
import { stateFor } from '../server/game/view.js';

const EXTRA = [
  ['Clone Test', '{3}{U}', 'Creature — Shapeshifter', 'You may have this creature enter as a copy of any creature on the battlefield.', '0/0'],
  ['Metamorph Test', '{3}{U}', 'Artifact Creature — Phyrexian Shapeshifter', "You may have this creature enter as a copy of any artifact or creature on the battlefield, except it's an artifact in addition to its other types.", '0/0'],
  ['Ego Test', '{X}{2}{U}', 'Creature — Shapeshifter', "This spell can't be countered.\nYou may have this creature enter as a copy of any creature on the battlefield, except it enters with X additional +1/+1 counters on it.", '0/0'],
  ['Double Test', '{3}{U}', 'Creature — Illusion', "You may have this creature enter as a copy of a creature or planeswalker you control, except it enters with an additional +1/+1 counter on it if it's a creature, it enters with an additional loyalty counter on it if it's a planeswalker, and it isn't legendary.", '0/0'],
  ['Kite Test', '{3}{U}', 'Creature — Dragon', "Flying\nYou may have this creature enter as a copy of a creature you control with power 4 or greater, except it's a Dragon in addition to its other types and it has flying.", '1/1', ['Flying']],
  ['Healer Test', '{1}{W}', 'Legendary Creature — Human Cleric', 'When this creature enters, you gain 3 life.', '2/2'],
  ['Warded Test', '{1}{B}', 'Creature — Zombie', 'Ward—Pay 3 life.', '2/2', ['Ward']],
  ['Raptor Test', '{2}{G}', 'Creature — Dinosaur', 'Ward {2}\nAt the beginning of your first main phase, add {G}{G}.', '5/3', ['Ward']],
  ['Nope Test', '{U}{U}', 'Instant', 'Counter target spell.'],
];
const db = dbWith(EXTRA);
const NAMES = [...EXTRA.map((c) => c[0]), 'Grizzly Bears', 'Hill Giant', 'Lightning Bolt'];
const T = table(Object.fromEntries(NAMES.map((n) => [n, 3]).concat([['Mountain', 10], ['Forest', 6], ['Swamp', 4], ['Island', 14], ['Plains', 6]])), db);
const { playing, obj, put, lands, cast, resolveAll, life } = T;
const ch = (g, u) => characteristics(g, obj(g, u));

test('the drafts', () => {
  for (const n of EXTRA.map((c) => c[0])) assert.equal(scriptStatus(db.named(n)), 'full', n);
  const d = (name) => draftScript(db.named(name));
  assert.deepEqual(d('Clone Test').clone, { filter: 'creature' });
  assert.deepEqual(d('Metamorph Test').clone, { filter: 'artifact|creature', front: ['Artifact'] });
  assert.deepEqual(d('Ego Test').clone.counters, [{ kind: '+1/+1', n: 'X' }]);
  assert.equal(d('Ego Test').uncounterable, true);
  assert.equal(d('Double Test').clone.notLegendary, true);
  assert.deepEqual(d('Kite Test').clone, { filter: 'creature.you.power4', sub: ['Dragon'], keywords: [{ word: 'flying' }] });
  assert.deepEqual(d('Raptor Test').triggers[0].do, [{ addMana: '{G}{G}' }]);
});

test('a Clone enters as a copy of the creature picked: its name, P/T, script and enters triggers', () => {
  const { g, a, b } = playing();
  const healer = put(g, b.id, 'Healer Test');
  put(g, b.id, 'Hill Giant');
  resolveAll(g);
  lands(g, a.id, 'Island', 'Island', 'Island', 'Island');
  const before = life(g, a);
  const uid = T.toHand(g, a.id, 'Clone Test');
  const st = stateFor(g, a.id);
  assert.ok(st.mana.castable[uid][0].clone.includes(healer), 'the cast info lists what it could copy');
  cast(g, a.id, 'Clone Test', { uid, copy: healer });
  resolveAll(g);
  const clone = g.zones.battlefield.find((u) => obj(g, u).controller === a.id && obj(g, u).copied);
  assert.equal(ch(g, clone).name, 'Healer Test');
  assert.deepEqual([ch(g, clone).power, ch(g, clone).toughness], [2, 2]);
  assert.equal(life(g, a), before + 3, "the copied creature's enters trigger is the Clone's");
  assert.equal(stateFor(g, b.id).objects[clone].card, obj(g, healer).card, 'it shows the copied card');
  // leaving the battlefield, it is a Clone again
  g.act(a.id, { type: 'move', uid: clone, to: 'hand' });
  const back = g.zones.byPlayer[a.id].hand.find((u) => g.cardName(obj(g, u)) === 'Clone Test');
  assert.ok(back);
});

test("with no pick it copies the biggest creature it may; 'none' enters as itself (a 0/0 dies)", () => {
  const { g, a, b } = playing();
  put(g, b.id, 'Grizzly Bears');
  put(g, b.id, 'Hill Giant');
  lands(g, a.id, 'Island', 'Island', 'Island', 'Island', 'Island', 'Island', 'Island', 'Island');
  cast(g, a.id, 'Clone Test');
  resolveAll(g);
  const clone = g.zones.battlefield.find((u) => obj(g, u).copied);
  assert.equal(ch(g, clone).name, 'Hill Giant');
  cast(g, a.id, 'Clone Test', { copy: 'none' });
  resolveAll(g);
  assert.equal(g.zones.battlefield.filter((u) => g.cardName(obj(g, u)).startsWith('Clone Test')).length, 0, 'the 0/0 died');
});

test('exceptions: an artifact too, X counters, not legendary, a Dragon with flying; a copy of a copy', () => {
  const { g, a, b } = playing();
  const giant = put(g, b.id, 'Hill Giant');
  const healer = put(g, a.id, 'Healer Test');
  resolveAll(g);
  lands(g, a.id, ...Array(12).fill('Island'), 'Plains', 'Plains', 'Plains', 'Plains', 'Swamp');
  cast(g, a.id, 'Metamorph Test', { copy: giant });
  resolveAll(g);
  const meta = g.zones.battlefield.find((u) => obj(g, u).copied && ch(g, u).name === 'Hill Giant');
  assert.match(ch(g, meta).type, /^Artifact Creature — Giant/);
  cast(g, a.id, 'Ego Test', { x: 2, copy: giant });
  resolveAll(g);
  const ego = g.zones.battlefield.find((u) => obj(g, u).counters?.['+1/+1'] === 2);
  assert.deepEqual([ch(g, ego).name, ch(g, ego).power], ['Hill Giant', 5]);
  cast(g, a.id, 'Double Test', { copy: healer });
  resolveAll(g);
  const dbl = g.zones.battlefield.find((u) => obj(g, u).copied && ch(g, u).name === 'Healer Test');
  assert.doesNotMatch(ch(g, dbl).type, /Legendary/);
  assert.equal(obj(g, dbl).counters['+1/+1'], 1);
  cast(g, a.id, 'Clone Test', { copy: meta }); // the copiable values include the Metamorph's exception
  resolveAll(g);
  const c2 = g.zones.battlefield.filter((u) => obj(g, u).copied && ch(g, u).name === 'Hill Giant' && !obj(g, u).counters?.['+1/+1']).find((u) => u !== meta);
  assert.match(ch(g, c2).type, /^Artifact Creature/);
});

test('a Kite copies only a creature of yours with power 4 or greater, and is a flying Dragon too', () => {
  const { g, a, b } = playing();
  put(g, b.id, 'Hill Giant');
  put(g, a.id, 'Grizzly Bears');
  lands(g, a.id, 'Island', 'Island', 'Island', 'Island');
  cast(g, a.id, 'Kite Test');
  resolveAll(g);
  const kite = g.zones.battlefield.find((u) => g.cardName(obj(g, u)) === 'Kite Test');
  assert.ok(kite && !obj(g, kite).copied, 'nothing it may copy: it enters as itself');
  const raptor = put(g, a.id, 'Raptor Test');
  lands(g, a.id, 'Island', 'Island', 'Island', 'Island');
  cast(g, a.id, 'Kite Test', { copy: raptor });
  resolveAll(g);
  const k2 = g.zones.battlefield.find((u) => obj(g, u).copied);
  const c = ch(g, k2);
  assert.equal(c.name, 'Raptor Test');
  assert.match(c.type, /Dinosaur Dragon/);
  assert.ok(c.keywords.has('flying'));
});

test("ward that costs life: paid when the player has it, else the spell is countered; can't be countered", () => {
  const { g, a, b } = playing();
  const zombie = put(g, b.id, 'Warded Test');
  lands(g, a.id, 'Mountain');
  const start = life(g, a);
  cast(g, a.id, 'Lightning Bolt', { targets: [zombie] });
  resolveAll(g);
  assert.equal(life(g, a), start - 3, 'paid 3 life');
  assert.equal(obj(g, zombie), undefined, 'and the Bolt resolved');
  const z2 = put(g, b.id, 'Warded Test');
  a.life = 2;
  lands(g, a.id, 'Mountain');
  cast(g, a.id, 'Lightning Bolt', { targets: [z2] });
  resolveAll(g);
  assert.equal(life(g, a), 2);
  assert.ok(obj(g, z2), 'countered: the Zombie lives');
  // "This spell can't be countered"
  lands(g, a.id, 'Island', 'Island', 'Island');
  lands(g, b.id, 'Island', 'Island');
  cast(g, a.id, 'Ego Test', { x: 0, copy: 'none' });
  const ego = g.zones.stack.at(-1);
  cast(g, b.id, 'Nope Test', { targets: [ego] });
  resolveAll(g);
  assert.ok(g.events.some((e) => /can't be countered/.test(e.text || '')));
});

test('a trigger that adds mana at the beginning of your first main phase', () => {
  const { g, a, b } = playing();
  put(g, a.id, 'Raptor Test');
  endTurn(g, a.id);
  endTurn(g, b.id);
  resolveAll(g);
  assert.equal(g.turn.step, 'main1');
  assert.equal(a.manaPool.G, 2);
});
