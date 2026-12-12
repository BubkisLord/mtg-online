// Card automation, sixth round: putting the top cards back in any order (Ponder, with "You may
// shuffle"), connive, amass, and "Target player draws N cards, then discards a card".
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { draftScript } from '../server/cards/drafter.js';
import { scriptStatus } from '../server/cards/status.js';
import { characteristics } from '../server/game/layers.js';

const EXTRA = [
  ['Ponder Test', '{U}', 'Sorcery', 'Look at the top three cards of your library, then put them back in any order. You may shuffle.\nDraw a card.'],
  ['Prowler Test', '{1}{U}', 'Creature — Rogue', 'When this creature enters, it connives.', '2/2'],
  ['Amass Test', '{2}{B}', 'Sorcery', 'Amass Zombies 2. Draw a card.'],
  ['Loot Test', '{1}{U}', 'Instant', 'Target player draws two cards, then discards a card.'],
];
const db = dbWith(EXTRA);
const NAMES = [...EXTRA.map((c) => c[0]), 'Grizzly Bears', 'Lightning Bolt'];
const T = table(Object.fromEntries(NAMES.map((n) => [n, 3]).concat([['Forest', 6], ['Swamp', 12], ['Island', 22]])), db);
const { playing, obj, zone, lands, cast, resolveAll, choiceOf, choose, throwsGame } = T;

test('the drafts', () => {
  for (const n of EXTRA.map((c) => c[0])) assert.equal(scriptStatus(db.named(n)), 'full', n);
  const d = (name) => draftScript(db.named(name));
  assert.deepEqual(d('Ponder Test').spell[0].do, [{ arrange: 3, mayShuffle: true }, { draw: 1 }]);
  assert.deepEqual(d('Prowler Test').triggers[0].do, [{ draw: 1 }, { discard: 1, connive: 'self' }]);
  assert.deepEqual(d('Amass Test').spell[0].do, [{ amass: { type: 'Zombie', n: 2 } }, { draw: 1 }]);
});

test('Ponder: the top three go back on top in the order picked, then it draws', () => {
  const { g, a } = playing();
  lands(g, a.id, 'Island');
  cast(g, a.id, 'Ponder Test');
  g.tick(g.priority.endsAt);
  const top3 = zone(g, a.id, 'library').slice(0, 3);
  assert.equal(g.stateFor(a.id).peek.reason, 'arrange');
  assert.equal(g.stateFor(a.id).peek.mayShuffle, true);
  throwsGame(() => g.act(a.id, { type: 'peekDone', bottom: [top3[0]] }), /back on top/);
  const order = [top3[2], top3[0], top3[1]];
  const cards = order.map((u) => obj(g, u).card);
  const hand = zone(g, a.id, 'hand').length;
  g.act(a.id, { type: 'peekDone', top: order });
  assert.equal(obj(g, zone(g, a.id, 'hand').at(-1)).card, cards[0], 'drew the card put on top');
  assert.equal(zone(g, a.id, 'hand').length, hand + 1);
  assert.deepEqual(zone(g, a.id, 'library').slice(0, 2), order.slice(1));
});

test('Ponder: "You may shuffle" shuffles before the draw', () => {
  const { g, a } = playing();
  lands(g, a.id, 'Island');
  cast(g, a.id, 'Ponder Test');
  g.tick(g.priority.endsAt);
  const top3 = zone(g, a.id, 'library').slice(0, 3);
  g.act(a.id, { type: 'peekDone', top: top3, shuffle: true });
  assert.ok(!zone(g, a.id, 'library').some((u) => top3.includes(u)), 'the library was shuffled (fresh card ids)');
  assert.equal(g.playerById(a.id).peek, null);
  assert.deepEqual(g.zones.stack, []);
});

test('connive: draw, then discard; a nonland discard gives it a +1/+1 counter', () => {
  const { g, a } = playing();
  lands(g, a.id, 'Island', 'Island');
  cast(g, a.id, 'Prowler Test');
  resolveAll(g);
  const prowler = g.zones.battlefield.find((u) => g.cardName(obj(g, u)) === 'Prowler Test');
  const c = choiceOf(g, a.id);
  assert.ok(c, 'it asks for a discard');
  const nonland = c.options.map((o) => o.value).find((u) => !/Land/.test(characteristics(g, obj(g, u)).type));
  choose(g, a.id, [nonland]);
  assert.equal(obj(g, prowler).counters['+1/+1'], 1);
  assert.deepEqual([characteristics(g, obj(g, prowler)).power, characteristics(g, obj(g, prowler)).toughness], [3, 3]);
});

test('amass: makes a 0/0 Zombie Army with the counters, then grows the same Army', () => {
  const { g, a } = playing();
  lands(g, a.id, 'Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp');
  cast(g, a.id, 'Amass Test');
  resolveAll(g);
  const armies = () => g.zones.battlefield.filter((u) => /Army/.test(characteristics(g, obj(g, u)).type));
  assert.equal(armies().length, 1);
  const army = armies()[0];
  assert.match(characteristics(g, obj(g, army)).type, /Zombie Army/);
  assert.equal(characteristics(g, obj(g, army)).power, 2);
  cast(g, a.id, 'Amass Test');
  resolveAll(g);
  assert.deepEqual(armies(), [army], 'no second Army');
  assert.equal(characteristics(g, obj(g, army)).power, 4);
});

test('Target player draws two cards, then discards a card', () => {
  const { g, a, b } = playing();
  lands(g, a.id, 'Island', 'Island');
  const hand = zone(g, b.id, 'hand').length;
  cast(g, a.id, 'Loot Test', { targets: [b.id] });
  resolveAll(g);
  const c = choiceOf(g, b.id);
  assert.ok(c, 'the target player picks the discard');
  choose(g, b.id, [c.options[0].value]);
  assert.equal(zone(g, b.id, 'hand').length, hand + 1);
});
