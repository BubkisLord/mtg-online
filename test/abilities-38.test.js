// Activated abilities and static effects, thirty-eighth round: "target creature without flying", "Whenever ~ deals
// damage to a player, that player discards a card" (Abyssal Specter), "At the beginning of each player's draw step,
// that player draws an additional card", raid counters, "look at target opponent's hand", "Put this creature on top of
// its owner's library", "Whenever you cycle or discard a card" (one trigger per card).
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith, endTurn } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';
import { characteristics } from '../server/game/layers.js';

const EXTRA = [
  ['Retainer Test', '{3}{U}', 'Creature — Cephalid', '{U}: Tap target creature without flying.', '2/3'],
  ['Specter Test', '{2}{B}{B}', 'Creature — Specter', 'Flying\nWhenever this creature deals damage to a player, that player discards a card.', '2/3', ['Flying']],
  ['Kami Test', '{2}{U}{U}', 'Legendary Creature — Spirit', "At the beginning of each player's draw step, that player draws an additional card.", '1/3'],
  ['Raider Test', '{1}{R}', 'Creature — Goblin Pirate', 'Raid — This creature enters with a +1/+1 counter on it if you attacked this turn.', '1/1'],
  ['Spies Test', '{2}{U}', 'Creature — Human Spy', 'Flying\nWhen this creature enters, look at target opponent\'s hand.', '2/2', ['Flying']],
  ['Clique Test', '{1}{U}{U}', 'Creature — Faerie Soldier', 'Flying\n{U}: This creature gets +1/-1 until end of turn.\n{U}: Put this creature on top of its owner\'s library.', '2/1', ['Flying']],
  ['Sentinels Test', '{2}{U}{U}', 'Creature — Zombie Bird Warrior', 'Flying\nWhenever you cycle or discard a card, this creature gets +1/+1 until end of turn.', '1/1', ['Flying']],
  ['Bird Test', '{1}{U}', 'Creature — Bird', 'Flying', '1/1', ['Flying']],
  ['Loot Test', '{1}', 'Sorcery', 'Draw a card, then discard two cards.'],
];
const db = dbWith(EXTRA);
const T = table(Object.fromEntries([...EXTRA.map((c) => [c[0], 4]), ['Grizzly Bears', 6], ['Island', 14], ['Swamp', 6], ['Mountain', 6]]), db);
const { playing, obj, lands, put, cast, zone, abilities } = T;
function settle(g, pick) {
  for (let i = 0; i < 40; i++) {
    const c = g.choices[0];
    if (c) { g.act(c.pid, { type: 'choose', id: c.id, values: pick ? pick(c) : c.options.slice(0, Math.max(1, c.min || 0)).map((o) => o.value) }); continue; }
    if (g.zones.stack.length) { for (const p of g.players) { try { g.act(p.id, { type: 'pass' }); } catch { /* not theirs */ } } continue; }
    if (g.priority) { g.tick(g.priority.endsAt); continue; }
    return;
  }
}

test('every card here plays fully', () => {
  for (const [name] of EXTRA.filter((c) => !/^(Bird|Loot) Test$/.test(c[0]))) assert.equal(scriptStatus(db.named(name)), 'full', name);
});

test('Cephalid Retainer taps only creatures without flying', () => {
  const { g, a, b } = playing(2);
  const r = put(g, a.id, 'Retainer Test'), bear = put(g, b.id, 'Grizzly Bears'), bird = put(g, b.id, 'Bird Test');
  lands(g, a.id, 'Island', 'Island');
  const index = abilities(g, a.id, r)[0].index;
  assert.throws(() => g.act(a.id, { type: 'activate', uid: r, index, targets: [bird] }));
  g.act(a.id, { type: 'activate', uid: r, index, targets: [bear] }); settle(g);
  assert.ok(obj(g, bear).tapped);
});

test('Abyssal Specter makes the player it hits discard', () => {
  const { g, a, b } = playing(2);
  const sp = put(g, a.id, 'Specter Test');
  const hand = zone(g, b.id, 'hand').length;
  g.act(a.id, { type: 'nextStep', to: 'attackers' });
  g.act(a.id, { type: 'attack', uid: sp, target: b.id });
  g.act(a.id, { type: 'declareAttackers' }); settle(g);
  g.act(b.id, { type: 'declareBlockers' }); settle(g);
  g.act(a.id, { type: 'combatDamage' }); settle(g);
  assert.equal(zone(g, b.id, 'hand').length, hand - 1);
});

test('the Kami gives every player an extra card in their draw step', () => {
  const { g, a, b } = playing(2);
  put(g, a.id, 'Kami Test'); settle(g);
  const hb = zone(g, b.id, 'hand').length;
  endTurn(g, a.id);
  for (let i = 0; i < 10 && g.turn.step !== 'main1'; i++) settle(g);
  settle(g);
  assert.equal(g.turn.active, b.id);
  assert.equal(zone(g, b.id, 'hand').length, hb + 2);
});

test('raid: the counter only after you attacked this turn', () => {
  const { g, a, b } = playing(2);
  lands(g, a.id, 'Mountain', 'Mountain', 'Mountain', 'Mountain');
  cast(g, a.id, 'Raider Test'); settle(g);
  const first = g.zones.battlefield.find((u) => g.cardName(obj(g, u)) === 'Raider Test');
  assert.equal(obj(g, first).counters?.['+1/+1'] || 0, 0);
  const bear = put(g, a.id, 'Grizzly Bears');
  g.act(a.id, { type: 'nextStep', to: 'attackers' });
  g.act(a.id, { type: 'attack', uid: bear, target: b.id });
  g.act(a.id, { type: 'declareAttackers' }); settle(g);
  g.act(b.id, { type: 'declareBlockers' }); settle(g);
  for (let i = 0; i < 6 && g.turn.step !== 'main2'; i++) { try { g.act(a.id, { type: 'nextStep' }); } catch { /* */ } settle(g); }
  cast(g, a.id, 'Raider Test'); settle(g);
  const second = g.zones.battlefield.filter((u) => g.cardName(obj(g, u)) === 'Raider Test').find((u) => u !== first);
  assert.equal(obj(g, second).counters['+1/+1'], 1);
});

test('Telepathic Spies looks at a hand; Fencer Clique goes on top of the library', () => {
  const { g, a, b } = playing(2);
  lands(g, a.id, 'Island', 'Island', 'Island');
  cast(g, a.id, 'Spies Test');
  settle(g, (c) => [c.options.find((o) => o.value === b.id)?.value ?? c.options[0].value]);
  assert.equal(a.peek?.of, b.id);
  const cl = put(g, a.id, 'Clique Test');
  lands(g, a.id, 'Island');
  g.act(a.id, { type: 'activate', uid: cl, index: abilities(g, a.id, cl).find((x) => /top of/.test(x.text)).index });
  settle(g);
  assert.equal(g.cardName(obj(g, zone(g, a.id, 'library')[0])), 'Clique Test');
});

test('Hekma Sentinels gets +1/+1 for each card discarded', () => {
  const { g, a } = playing(2);
  const se = put(g, a.id, 'Sentinels Test');
  lands(g, a.id, 'Island');
  cast(g, a.id, 'Loot Test'); settle(g);
  assert.equal(characteristics(g, obj(g, se)).power, 3);
});
