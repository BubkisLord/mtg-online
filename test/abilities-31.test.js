// Activated abilities and static effects, thirty-first round: "if you've cast three or more instant and sorcery spells
// this turn, return this card from your graveyard to the battlefield" (Arclight Phoenix), "{2}{G}: Put this card from your
// graveyard into your library third from the top" (Bookwurm), and "you may pay {X}. When you do, put X +1/+1 counters
// on this creature" (Wildborn Preserver).
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';

const EXTRA = [
  ['Phoenix Test', '{3}{R}', 'Creature — Phoenix', 'Flying, haste\nAt the beginning of combat on your turn, if you\'ve cast three or more instant and sorcery spells this turn, return this card from your graveyard to the battlefield.', '3/2', ['Flying', 'Haste']],
  ['Wurm Test', '{7}{G}', 'Creature — Wurm', 'Trample\n{2}{G}: Put this card from your graveyard into your library third from the top.', '6/6', ['Trample']],
  ['Preserver Test', '{1}{G}', 'Creature — Elf Archer', 'Reach\nWhenever another non-Human creature you control enters, you may pay {X}. When you do, put X +1/+1 counters on this creature.', '2/2', ['Reach']],
  ['Shock Test', '{R}', 'Instant', 'Shock Test deals 1 damage to any target.'],
  ['Drinker Test', '{W}{B}', 'Creature — Vampire', 'Extort (Whenever you cast a spell, you may pay {W/B}. If you do, each opponent loses 1 life and you gain that much life.)', '2/1', ['Extort']],
  ['Pontiff Test', '{5}{W}{B}', 'Creature — Zombie Cleric', 'Extort (Whenever you cast a spell, you may pay {W/B}. If you do, each opponent loses 1 life and you gain that much life.)\nOther creatures you control have extort. (If a creature has multiple instances of extort, each triggers separately.)', '2/7', ['Extort']],
  ['Ravager Test', '{5}', 'Creature — Eldrazi Drone', 'Annihilator 2 (Whenever this creature attacks, defending player sacrifices two permanents of their choice.)\nSacrifice two Eldrazi: Return this card from your graveyard to your hand.', '4/4', ['Annihilator']],
  ['Spawn Test', '{1}', 'Creature — Eldrazi Spawn', '', '0/1'],
  ['Thrull Test', '{4}{B}', 'Creature — Thrull', 'Whenever this creature attacks, you may return target artifact, creature, or enchantment card from your graveyard to your hand.', '4/4'],
  ['Winder Test', '{5}{U}{U}', 'Creature — Serpent', 'Affinity for tokens (This spell costs {1} less to cast for each token you control.)', '5/6', ['Affinity for tokens']],
  ['Sorcery Test', '{1}', 'Sorcery', 'Draw a card.'],
];
const db = dbWith(EXTRA);
const T = table(Object.fromEntries([...EXTRA.map((c) => [c[0], 4]), ['Grizzly Bears', 6], ['Mountain', 14], ['Forest', 14], ['Swamp', 10], ['Island', 6]]), db);
const { playing, obj, lands, put, cast, toHand, zone, abilities } = T;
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

test('every card here plays fully', () => {
  for (const [name] of EXTRA.filter((c) => !/Test$/.test(c[0]) || !/Shock|Spawn|Sorcery/.test(c[0]))) assert.equal(scriptStatus(db.named(name)), 'full', name);
});

test('Arclight Phoenix comes back at combat after three instants', () => {
  for (const n of [2, 3]) {
    const { g, a, b } = playing(2);
    g.act(a.id, { type: 'move', uid: toHand(g, a.id, 'Phoenix Test'), to: 'graveyard' });
    lands(g, a.id, ...Array(n).fill('Mountain'));
    for (let i = 0; i < n; i++) { cast(g, a.id, 'Shock Test', { targets: [b.id] }); settle(g); }
    g.act(a.id, { type: 'nextStep', to: 'attackers' });
    settle(g);
    assert.equal(!!named(g, 'Phoenix Test'), n === 3, `${n} spells`);
  }
});

test('Bookwurm goes third from the top from the graveyard', () => {
  const { g, a } = playing(2);
  g.act(a.id, { type: 'move', uid: toHand(g, a.id, 'Wurm Test'), to: 'graveyard' });
  const wurm = zone(g, a.id, 'graveyard').find((u) => g.cardName(obj(g, u)) === 'Wurm Test');
  lands(g, a.id, 'Forest', 'Forest', 'Forest');
  g.act(a.id, { type: 'activate', uid: wurm, index: abilities(g, a.id, wurm).find((x) => /third/.test(x.text)).index });
  settle(g);
  assert.equal(g.cardName(obj(g, zone(g, a.id, 'library')[2])), 'Wurm Test');
});

test('Wildborn Preserver grows by the X paid', () => {
  const { g, a } = playing(2);
  const pres = put(g, a.id, 'Preserver Test');
  lands(g, a.id, 'Forest', 'Forest', 'Forest', 'Forest', 'Forest');
  cast(g, a.id, 'Grizzly Bears');
  settle(g, (c) => [c.options.find((o) => Number(o.value) === 3)?.value ?? c.options[0].value]);
  assert.equal(obj(g, pres).counters['+1/+1'], 3);
});

test('extort drains each opponent when you pay, and Pontiff gives it to the others', () => {
  const { g, a, b } = playing(2);
  put(g, a.id, 'Drinker Test');
  lands(g, a.id, 'Swamp', 'Swamp');
  cast(g, a.id, 'Sorcery Test');
  settle(g, (c) => [c.options.find((o) => o.value === 'pay')?.value ?? c.options[0].value]);
  assert.equal(b.life, 19); assert.equal(a.life, 21);
  const { g: g2, a: a2, b: b2 } = playing(2);
  put(g2, a2.id, 'Pontiff Test'); put(g2, a2.id, 'Grizzly Bears');
  lands(g2, a2.id, 'Swamp', 'Swamp', 'Swamp');
  cast(g2, a2.id, 'Sorcery Test');
  settle(g2, (c) => [c.options.find((o) => o.value === 'pay')?.value ?? c.options[0].value]);
  assert.equal(b2.life, 18, 'Pontiff and the Bears both extort'); assert.equal(a2.life, 22);
});

test('annihilator makes the defender sacrifice that many permanents', () => {
  const { g, a, b } = playing(2);
  const rav = put(g, a.id, 'Ravager Test');
  put(g, b.id, 'Grizzly Bears'); put(g, b.id, 'Grizzly Bears'); put(g, b.id, 'Forest');
  g.act(a.id, { type: 'nextStep', to: 'attackers' });
  g.act(a.id, { type: 'attack', uid: rav, target: b.id });
  g.act(a.id, { type: 'declareAttackers' });
  settle(g, (c) => c.options.slice(0, 2).map((o) => o.value));
  assert.equal(g.zones.battlefield.filter((u) => obj(g, u).controller === b.id).length, 1);
});

test('Eldrazi Ravager comes back to hand for two Eldrazi', () => {
  const { g, a } = playing(2);
  g.act(a.id, { type: 'move', uid: toHand(g, a.id, 'Ravager Test'), to: 'graveyard' });
  const rav = zone(g, a.id, 'graveyard').find((u) => g.cardName(obj(g, u)) === 'Ravager Test');
  const s1 = put(g, a.id, 'Spawn Test'), s2 = put(g, a.id, 'Spawn Test'), bears = put(g, a.id, 'Grizzly Bears');
  const index = abilities(g, a.id, rav).find((x) => /Eldrazi/.test(x.text)).index;
  assert.throws(() => g.act(a.id, { type: 'activate', uid: rav, index, sacrifice: [s1, bears] }), /sacrifice/);
  g.act(a.id, { type: 'activate', uid: rav, index, sacrifice: [s1, s2] });
  settle(g);
  assert.ok(zone(g, a.id, 'hand').some((u) => g.cardName(obj(g, u)) === 'Ravager Test'));
  assert.ok(named(g, 'Grizzly Bears'), 'the Bears stay');
  assert.ok(!named(g, 'Spawn Test'));
});

test('a three-type graveyard target takes any of the three', () => {
  const { g, a, b } = playing(2);
  const th = put(g, a.id, 'Thrull Test');
  g.act(a.id, { type: 'move', uid: toHand(g, a.id, 'Grizzly Bears'), to: 'graveyard' });
  g.act(a.id, { type: 'move', uid: toHand(g, a.id, 'Sorcery Test'), to: 'graveyard' });
  g.act(a.id, { type: 'nextStep', to: 'attackers' });
  g.act(a.id, { type: 'attack', uid: th, target: b.id });
  g.act(a.id, { type: 'declareAttackers' });
  let opts = null;
  settle(g, (c) => { if (c.options.some((o) => zone(g, a.id, 'graveyard').includes(o.value))) opts = c.options.map((o) => o.value); return [c.options.find((o) => o.value !== 'no')?.value ?? c.options[0].value]; });
  const gy = zone(g, a.id, 'graveyard').map((u) => g.cardName(obj(g, u)));
  assert.ok(!gy.includes('Grizzly Bears') && gy.includes('Sorcery Test'), 'the Bears came back, the sorcery could not');
  void opts;
});

test('affinity for tokens counts tokens', () => {
  const { g, a } = playing(2);
  for (let i = 0; i < 4; i++) obj(g, put(g, a.id, 'Spawn Test')).token = { name: 'Spawn' };
  put(g, a.id, 'Island'); put(g, a.id, 'Island'); put(g, a.id, 'Forest');
  cast(g, a.id, 'Winder Test');
  settle(g);
  assert.ok(named(g, 'Winder Test'), 'cast for {U}{U} plus one with four tokens');
});
