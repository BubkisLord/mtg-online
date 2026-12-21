// Activated abilities and static effects, twenty-third round: "At the beginning of your upkeep, sacrifice this creature
// unless you pay {G}{G}", "When this creature becomes the target of a spell or ability, sacrifice it", "You control
// enchanted creature", "Whenever this creature (enchanted creature) deals damage, you gain that much life", "Whenever
// this creature blocks, it gets +1/+1", and "Search your library for a Rebel permanent card with mana value 3 or less".
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith, endTurn } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';
import { characteristics } from '../server/game/layers.js';

const EXTRA = [
  ['Darba Test', '{3}{G}', 'Creature — Bird Beast', 'At the beginning of your upkeep, sacrifice this creature unless you pay {G}{G}.', '5/4'],
  ['Phantasm Test', '{U}', 'Creature — Illusion', 'Flying\nWhen this creature becomes the target of a spell or ability, sacrifice it.', '2/1', ['Flying']],
  ['Control Test', '{3}{U}{U}', 'Enchantment — Aura', 'Enchant creature\nYou control enchanted creature.'],
  ['Angel Test', '{4}{W}{W}', 'Creature — Angel', 'Flying\nWhenever this creature deals damage, you gain that much life.', '4/5', ['Flying']],
  ['Link Test', '{1}{W}', 'Enchantment — Aura', 'Enchant creature\nWhenever enchanted creature deals damage, you gain that much life.'],
  ['Badger Test', '{1}{G}{G}', 'Creature — Badger', 'Whenever this creature blocks, it gets +1/+1 until end of turn.', '2/2'],
  ['Scout Test', '{1}{W}', 'Creature — Human Rebel', '{2}, {T}: Search your library for a Rebel permanent card with mana value 1 or less, put it onto the battlefield, then shuffle.', '1/1'],
  ['Rebel Test', '{W}', 'Creature — Human Rebel', '', '1/1'],
  ['Big Rebel Test', '{2}{W}', 'Creature — Human Rebel', '', '3/3'],
  ['Zap Test', '{R}', 'Instant', 'Zap Test deals 1 damage to any target.'],
  ['Pinger Test', '{2}{R}', 'Creature — Human Wizard', '{T}: This creature deals 1 damage to any target.', '1/1'],
];
const db = dbWith(EXTRA);
const T = table(Object.fromEntries([...EXTRA.map((c) => [c[0], 3]), ['Grizzly Bears', 6], ['Plains', 10], ['Island', 10], ['Forest', 10], ['Mountain', 10]]), db);
const { playing, obj, lands, put, cast, abilities, zone, choiceOf } = T;
function settle(g, answer) {
  for (let i = 0; i < 40; i++) {
    const c = g.choices[0];
    if (c) { g.act(c.pid, { type: 'choose', id: c.id, values: answer ? answer(c) : c.options.slice(0, c.min || 1).map((o) => o.value) }); continue; }
    if (g.zones.stack.length) { for (const p of g.players) { try { g.act(p.id, { type: 'pass' }); } catch { /* not theirs */ } } continue; }
    if (g.priority) { g.tick(g.priority.endsAt); continue; }
    return;
  }
}
const activate = (g, pid, uid, re, extra = {}) => g.act(pid, { type: 'activate', uid, index: abilities(g, pid, uid).find((x) => re.test(x.text)).index, ...extra });
const named = (g, name) => g.zones.battlefield.find((u) => g.cardName(obj(g, u)) === name);

test('every card here plays fully', () => {
  for (const [name] of EXTRA.slice(0, 7)) assert.equal(scriptStatus(db.named(name)), 'full', name);
});

test('Darba stays when its upkeep is paid and goes when it is not', () => {
  const { g, a, b } = playing(2);
  const darba = put(g, a.id, 'Darba Test');
  endTurn(g, a.id); settle(g);
  endTurn(g, b.id); settle(g);
  assert.equal(g.turn.active, a.id);
  assert.ok(!g.zones.battlefield.includes(darba), 'no Forests: sacrificed');
  const { g: g2, a: a2, b: b2 } = playing(2);
  const d2 = put(g2, a2.id, 'Darba Test');
  lands(g2, a2.id, 'Forest', 'Forest');
  endTurn(g2, a2.id); settle(g2);
  endTurn(g2, b2.id); settle(g2, (c) => [c.options.find((o) => o.value === 'pay')?.value ?? c.options[0].value]);
  assert.ok(g2.zones.battlefield.includes(d2), 'paid {G}{G}');
});

test('an Illusion is sacrificed when targeted', () => {
  const { g, a, b } = playing(2);
  const ph = put(g, b.id, 'Phantasm Test');
  lands(g, a.id, 'Mountain');
  cast(g, a.id, 'Zap Test', { targets: [ph] });
  settle(g);
  assert.ok(!g.zones.battlefield.includes(ph));
  assert.ok(zone(g, b.id, 'graveyard').includes(ph) || zone(g, b.id, 'graveyard').some((u) => g.cardName(obj(g, u)) === 'Phantasm Test'));
});

test('Mind Control takes the creature for as long as the Aura stays', () => {
  const { g, a, b } = playing(2);
  const bears = put(g, b.id, 'Grizzly Bears');
  lands(g, a.id, 'Island', 'Island', 'Island', 'Island', 'Island');
  cast(g, a.id, 'Control Test', { targets: [bears] });
  settle(g);
  assert.equal(obj(g, bears).controller, a.id);
  const aura = named(g, 'Control Test');
  g.act(a.id, { type: 'move', uid: aura, to: 'graveyard' });
  assert.equal(obj(g, bears).controller, b.id, 'back once the Aura is gone');
});

test('Exalted Angel gains life from combat damage, Spirit Link from a ping', () => {
  const { g, a, b } = playing(2);
  const angel = put(g, a.id, 'Angel Test');
  g.act(a.id, { type: 'nextStep', to: 'attackers' });
  g.act(a.id, { type: 'attack', uid: angel, target: b.id });
  g.act(a.id, { type: 'declareAttackers' });
  g.act(b.id, { type: 'declareBlockers' });
  settle(g);
  for (let i = 0; i < 10 && g.turn.step !== 'main2' && g.turn.active === a.id; i++) { try { g.act(a.id, { type: 'nextStep' }); } catch { settle(g); } settle(g); }
  assert.equal(b.life, 16);
  assert.equal(a.life, 24);
  const { g: g2, a: a2, b: b2 } = playing(2);
  const pinger = put(g2, a2.id, 'Pinger Test');
  const link = put(g2, a2.id, 'Link Test');
  obj(g2, link).attachedTo = pinger;
  activate(g2, a2.id, pinger, /damage/, { targets: [b2.id] });
  settle(g2);
  assert.equal(b2.life, 19);
  assert.equal(a2.life, 21);
});

test('Giant Badger grows when it blocks; the Rebel scout finds a small Rebel', () => {
  const { g, a, b } = playing(2);
  const bears = put(g, a.id, 'Grizzly Bears');
  const badger = put(g, b.id, 'Badger Test');
  g.act(a.id, { type: 'nextStep', to: 'attackers' });
  g.act(a.id, { type: 'attack', uid: bears, target: b.id });
  g.act(a.id, { type: 'declareAttackers' });
  g.act(b.id, { type: 'block', uid: badger, attacker: bears });
  g.act(b.id, { type: 'declareBlockers' });
  settle(g);
  assert.equal(characteristics(g, obj(g, badger)).power, 3);
  const { g: g2, a: a2 } = playing(2);
  const scout = put(g2, a2.id, 'Scout Test');
  lands(g2, a2.id, 'Plains', 'Plains');
  activate(g2, a2.id, scout, /Search/);
  for (let i = 0; i < 10; i++) {
    const c = choiceOf(g2, a2.id);
    if (c) { assert.ok(c.options.every((o) => o.label === 'Rebel Test'), 'only mana value 1 or less'); g2.act(a2.id, { type: 'choose', id: c.id, values: [c.options[0].value] }); break; }
    for (const p of g2.players) { try { g2.act(p.id, { type: 'pass' }); } catch { /* */ } }
  }
  settle(g2);
  assert.ok(named(g2, 'Rebel Test'));
});
