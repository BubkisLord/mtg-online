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
  ['Dispatch Test', '{W}', 'Instant', 'Tap target creature.\nMetalcraft — If you control three or more artifacts, exile that creature.'],
  ['Blast Test', '{R}', 'Sorcery', 'Destroy target artifact you don\'t control.\nOverload {4}{R} (You may cast this spell for its overload cost. If you do, change "target" in its text to "each.")', null, ['Overload']],
  ['Trinket Test', '{0}', 'Artifact', '{T}: You gain 1 life.'],
  ['Chalice Test', '{0}', 'Artifact', 'Multikicker {2}\nThis artifact enters with a charge counter on it for each time it was kicked.\n{T}: Add {C} for each charge counter on this artifact.', null, ['Multikicker']],
  ['Dispute Test', '{1}{B}', 'Instant', 'As an additional cost to cast this spell, sacrifice an artifact or creature.\nDraw two cards.'],
];
const db = dbWith(EXTRA);
const NAMES = [...EXTRA.map((c) => c[0]), 'Grizzly Bears', 'Lightning Bolt'];
const MORE = { 'Trinket Test': 8, 'Mountain': 10, 'Plains': 4 };
const T = table(Object.fromEntries(NAMES.map((n) => [n, 3]).concat([['Forest', 6], ['Swamp', 12], ['Island', 22]], Object.entries(MORE))), db);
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
  T.toHand(g, a.id, 'Trinket Test'); // a nonland to discard, whatever the seeded hand holds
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

test('Metalcraft: the second sentence runs only with three or more artifacts, on the same target', () => {
  const { g, a, b } = playing();
  const bears = T.put(g, b.id, 'Grizzly Bears');
  T.put(g, a.id, 'Trinket Test'); T.put(g, a.id, 'Trinket Test');
  lands(g, a.id, 'Plains', 'Plains');
  cast(g, a.id, 'Dispatch Test', { targets: [bears] });
  resolveAll(g);
  assert.equal(obj(g, bears).tapped, true);
  assert.equal(obj(g, bears).zone, 'battlefield', 'two artifacts: tapped only');
  T.put(g, a.id, 'Trinket Test');
  cast(g, a.id, 'Dispatch Test', { targets: [bears] });
  resolveAll(g);
  assert.equal(obj(g, bears), undefined, 'three artifacts: exiled');
  assert.ok(g.events.some((e) => /exile/i.test(e.text || '') && /Grizzly Bears/.test(e.text || '')));
});

test('Overload: for one target normally; cast for its overload cost it hits each one, with no target', () => {
  const { g, a, b } = playing();
  const mine = T.put(g, a.id, 'Trinket Test');
  const theirs = [T.put(g, b.id, 'Trinket Test'), T.put(g, b.id, 'Trinket Test')];
  lands(g, a.id, 'Mountain', 'Mountain', 'Mountain', 'Mountain', 'Mountain', 'Mountain');
  const uid = T.toHand(g, a.id, 'Blast Test');
  const alts = g.stateFor(a.id).mana.castable[uid][0].alts;
  assert.ok(alts.some((x) => x.alt === 'overload' && x.cost === '{4}{R}'));
  cast(g, a.id, 'Blast Test', { uid, targets: [theirs[0]] });
  resolveAll(g);
  assert.equal(obj(g, theirs[0]), undefined);
  assert.ok(obj(g, theirs[1]));
  const two = T.put(g, b.id, 'Trinket Test');
  cast(g, a.id, 'Blast Test', { alt: 'overload' });
  resolveAll(g);
  assert.equal(obj(g, theirs[1]), undefined);
  assert.equal(obj(g, two), undefined);
  assert.ok(obj(g, mine), "my artifact stays: only those I don't control");
  assert.equal(g.zones.battlefield.filter((u) => obj(g, u).controller === a.id && g.cardName(obj(g, u)) === 'Mountain').length, 6);
});

test('an additional cost to sacrifice an artifact or creature: only those are allowed', () => {
  const { g, a } = playing();
  const trinket = T.put(g, a.id, 'Trinket Test');
  const [swamp] = lands(g, a.id, 'Swamp', 'Swamp');
  const uid = T.toHand(g, a.id, 'Dispute Test');
  const info = g.stateFor(a.id).mana.castable[uid][0];
  assert.ok(info.sacrifice.includes(trinket) && !info.sacrifice.includes(swamp), 'the cast info lists what may be sacrificed');
  throwsGame(() => cast(g, a.id, 'Dispute Test', { uid, sacrifice: swamp }), /to sacrifice/);
  const hand = zone(g, a.id, 'hand').length;
  cast(g, a.id, 'Dispute Test', { uid, sacrifice: trinket });
  resolveAll(g);
  assert.equal(obj(g, trinket), undefined);
  assert.equal(zone(g, a.id, 'hand').length, hand + 1);
});

test('a mana ability that adds {C} for each charge counter on it', () => {
  const { g, a } = playing();
  lands(g, a.id, 'Island', 'Island', 'Island', 'Island');
  cast(g, a.id, 'Chalice Test', { kicked: 2 });
  resolveAll(g);
  const chalice = g.zones.battlefield.find((u) => g.cardName(obj(g, u)) === 'Chalice Test');
  assert.equal(obj(g, chalice).counters.charge, 2);
  assert.deepEqual(T.sources(g, a.id)[chalice].units, [['C'], ['C']]);
  obj(g, chalice).counters.charge = 0;
  assert.equal(T.sources(g, a.id)[chalice], undefined, 'no counters: no mana');
});
