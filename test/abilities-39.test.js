// Activated abilities and static effects, thirty-ninth round: "attacks each turn if able", "If this creature would die,
// exile it instead", "Other black creatures get +1/+1", "Activate only during your turn, before attackers are
// declared", "deals 1 damage to each other creature", raid/morbid/"an opponent lost life" counters, "untap up to five
// lands", "Whenever enchanted creature deals damage to an opponent", "gets +1/+0 … and deals 1 damage to you",
// "Prevent all combat damage that would be dealt to ~", "sacrifice it at end of combat", "that was dealt damage this
// turn", "costs {2} less if a creature died this turn", "Whenever ~ attacks and isn't blocked" (poison).
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';
import { characteristics } from '../server/game/layers.js';

const EXTRA = [
  ['Escort Test', '{2}{G}', 'Creature — Treefolk', 'If this creature would die, exile it instead.', '3/3'],
  ['Taskmaster Test', '{2}{B}{B}', 'Creature — Human Minion', 'Other black creatures get -1/-1.', '3/3'],
  ['Sorcerer Test', '{2}{R}', 'Creature — Human Wizard', '{T}: This creature deals 1 damage to any target. Activate only during your turn, before attackers are declared.', '1/1'],
  ['Maw Test', '{5}{R}{R}', 'Creature — Hellion', 'Flying\nWhen this creature enters, it deals 3 damage to each other creature.', '5/5', ['Flying']],
  ['Boar Test', '{3}{G}', 'Creature — Boar', 'Trample\nMorbid — This creature enters with two +1/+1 counters on it if a creature died this turn.', '3/3', ['Trample']],
  ['Drake Test', '{4}{U}', 'Creature — Drake', 'Flying\nWhen this creature enters, untap up to five lands.', '2/3', ['Flying']],
  ['Curiosity Test', '{U}', 'Enchantment — Aura', 'Enchant creature\nWhenever enchanted creature deals damage to an opponent, you may draw a card.'],
  ['Gomazoa Test', '{2}{U}', 'Creature — Jellyfish', 'Defender, flying\nPrevent all combat damage that would be dealt to this creature.', '1/3', ['Defender', 'Flying']],
  ['Blazebringer Test', '{2}{R}', 'Creature — Ogre Warrior', 'When this creature attacks or blocks, sacrifice it at end of combat.', '4/4'],
  ['Assassin Test', '{1}{B}', 'Creature — Human Assassin', 'Flash\nWhen this creature enters, destroy target creature an opponent controls that was dealt damage this turn.', '1/1', ['Flash']],
  ['Picker Test', '{3}{B}', 'Creature — Bird', 'This spell costs {3} less to cast if a creature died this turn.\nFlying, deathtouch', '1/2', ['Flying', 'Deathtouch']],
  ['Cobra Test', '{3}{B}', 'Creature — Snake', 'Whenever this creature attacks and isn\'t blocked, defending player gets a poison counter.', '3/3'],
  ['Ping Test', '{R}', 'Instant', 'Ping Test deals 1 damage to target creature.'],
  ['Black Bear Test', '{1}{B}', 'Creature — Bear', '', '2/2'],
];
const db = dbWith(EXTRA);
const T = table(Object.fromEntries([...EXTRA.map((c) => [c[0], 4]), ['Grizzly Bears', 6], ['Mountain', 14], ['Swamp', 14], ['Island', 8], ['Forest', 8]]), db);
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
const named = (g, name) => g.zones.battlefield.find((u) => g.cardName(obj(g, u)) === name);
const pt = (g, u) => { const c = characteristics(g, obj(g, u)); return [c.power, c.toughness]; };

test('every card here plays fully', () => {
  for (const [name] of EXTRA.filter((c) => !/^(Ping|Black Bear) Test$/.test(c[0]))) assert.equal(scriptStatus(db.named(name)), 'full', name);
});

test('Wildwood Escort is exiled instead of dying; Stronghold Taskmaster shrinks other black creatures', () => {
  const { g, a, b } = playing(2);
  const es = put(g, b.id, 'Escort Test');
  put(g, a.id, 'Maw Test'); settle(g);
  assert.ok(!named(g, 'Escort Test'));
  assert.ok(g.zones.exile.some((u) => g.cardName(obj(g, u)) === 'Escort Test'), 'exiled');
  void es;
  const { g: g2, a: a2, b: b2 } = playing(2);
  const tm = put(g2, a2.id, 'Taskmaster Test'), bb = put(g2, b2.id, 'Black Bear Test'), gb = put(g2, b2.id, 'Grizzly Bears');
  assert.deepEqual(pt(g2, bb), [1, 1]); assert.deepEqual(pt(g2, gb), [2, 2]); assert.deepEqual(pt(g2, tm), [3, 3]);
});

test('before attackers only: the Sorcerer pings in main 1, not after combat starts', () => {
  const { g, a, b } = playing(2);
  const so = put(g, a.id, 'Sorcerer Test');
  const index = abilities(g, a.id, so)[0].index;
  g.act(a.id, { type: 'nextStep', to: 'attackers' });
  assert.throws(() => g.act(a.id, { type: 'activate', uid: so, index, targets: [b.id] }), /before attackers/);
  const { g: g2, a: a2, b: b2 } = playing(2);
  const so2 = put(g2, a2.id, 'Sorcerer Test');
  g2.act(a2.id, { type: 'activate', uid: so2, index, targets: [b2.id] }); settle(g2);
  assert.equal(b2.life, 19);
});

test('morbid counters, Peregrine Drake untaps lands, Bone Picker costs less after a death', () => {
  const { g, a, b } = playing(2);
  lands(g, a.id, 'Forest', 'Forest', 'Forest', 'Forest');
  cast(g, a.id, 'Boar Test'); settle(g);
  assert.equal(obj(g, named(g, 'Boar Test')).counters?.['+1/+1'] || 0, 0);
  const bear = put(g, b.id, 'Grizzly Bears'); obj(g, bear).damage = 1;
  lands(g, a.id, 'Mountain');
  cast(g, a.id, 'Ping Test', { targets: [bear] }); settle(g);
  assert.ok(!named(g, 'Grizzly Bears'));
  lands(g, a.id, 'Swamp');
  cast(g, a.id, 'Picker Test'); settle(g);
  assert.ok(named(g, 'Bone Picker'.replace('Bone Picker', 'Picker Test')));
  const { g: g2, a: a2 } = playing(2);
  lands(g2, a2.id, 'Island', 'Island', 'Island', 'Island', 'Island');
  cast(g2, a2.id, 'Drake Test'); settle(g2);
  const tapped = g2.zones.battlefield.map((u) => obj(g2, u)).filter((o) => o.controller === a2.id && o.tapped && /Island/.test(g2.cardName(o)));
  assert.equal(tapped.length, 0);
});

test('Curiosity draws when the creature hits an opponent; Crypt Cobra poisons when unblocked', () => {
  const { g, a, b } = playing(2);
  const bear = put(g, a.id, 'Grizzly Bears'), cur = put(g, a.id, 'Curiosity Test'), cobra = put(g, a.id, 'Cobra Test');
  obj(g, cur).attachedTo = bear;
  const hand = zone(g, a.id, 'hand').length;
  g.act(a.id, { type: 'nextStep', to: 'attackers' });
  g.act(a.id, { type: 'attack', uid: bear, target: b.id });
  g.act(a.id, { type: 'attack', uid: cobra, target: b.id });
  g.act(a.id, { type: 'declareAttackers' }); settle(g);
  g.act(b.id, { type: 'declareBlockers' }); settle(g, (c) => [c.options.find((o) => o.value !== 'no')?.value ?? c.options[0].value]);
  assert.equal(b.poison, 1);
  g.act(a.id, { type: 'combatDamage' }); settle(g, (c) => [c.options.find((o) => o.value !== 'no')?.value ?? c.options[0].value]);
  assert.equal(zone(g, a.id, 'hand').length, hand + 1);
});

test('Guard Gomazoa takes no combat damage; Mardu Blazebringer is sacrificed after combat', () => {
  const { g, a, b } = playing(2);
  const bl = put(g, a.id, 'Blazebringer Test'), go = put(g, b.id, 'Gomazoa Test');
  g.act(a.id, { type: 'nextStep', to: 'attackers' });
  g.act(a.id, { type: 'attack', uid: bl, target: b.id });
  g.act(a.id, { type: 'declareAttackers' }); settle(g);
  g.act(b.id, { type: 'block', uid: go, attacker: bl });
  g.act(b.id, { type: 'declareBlockers' }); settle(g);
  g.act(a.id, { type: 'combatDamage' }); settle(g);
  assert.equal(obj(g, go).damage || 0, 0);
  for (let i = 0; i < 6 && g.turn.step !== 'main2'; i++) { try { g.act(a.id, { type: 'nextStep' }); } catch { /* */ } settle(g); }
  assert.ok(!named(g, 'Blazebringer Test'));
});

test('Rooftop Assassin only destroys a creature dealt damage this turn', () => {
  const { g, a, b } = playing(2);
  const hurt = put(g, b.id, 'Grizzly Bears'), fresh = put(g, b.id, 'Grizzly Bears');
  lands(g, a.id, 'Mountain');
  cast(g, a.id, 'Ping Test', { targets: [hurt] }); settle(g);
  lands(g, a.id, 'Swamp', 'Swamp');
  cast(g, a.id, 'Assassin Test');
  settle(g, (c) => [c.options.find((o) => o.value === hurt)?.value ?? c.options[0].value]);
  assert.ok(!g.zones.battlefield.includes(hurt), 'the damaged Bears were destroyed');
  assert.ok(g.zones.battlefield.includes(fresh), 'the undamaged Bears were never a target');
});
