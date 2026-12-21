// Activated abilities and static effects, thirty-sixth round: filter mana with any activation cost: "{2}, {T}: Add one
// mana of any color." (Celestial Prism), "{G}, {T}: Add one mana of any color." (Ceta Disciple), "{4}, {T}: Add four
// mana in any combination of colors." (Baxter Building); a second filter ability stays by hand (An-Havva Township).
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';

const EXTRA = [
  ['Prism Test', '{3}', 'Artifact', '{2}, {T}: Add one mana of any color.'],
  ['Disciple Test', '{R}', 'Creature — Merfolk Wizard', '{R}, {T}: Add {G}.\n{G}, {T}: Add one mana of any color.', '1/1'],
  ['Building Test', '', 'Land', '{T}: Add {C}.\n{4}, {T}: Add four mana in any combination of colors.'],
  ['Township Test', '', 'Land', '{T}: Add {C}.\n{1}, {T}: Add {G}.\n{2}, {T}: Add {R} or {W}.'],
  ['Blue Test', '{U}{U}{U}{U}', 'Sorcery', 'Draw a card.'],
  ['Sengir Test', '{3}{B}{B}', 'Creature — Vampire', 'Whenever a creature dealt damage by this creature this turn dies, put a +1/+1 counter on this creature.', '3/3'],
  ['Phantom Test', '{3}{G}', 'Creature — Centaur Spirit', 'This creature enters with three +1/+1 counters on it.\nIf damage would be dealt to this creature, prevent that damage. Remove a +1/+1 counter from this creature.', '2/0'],
  ['Ping Test', '{R}', 'Instant', 'Ping Test deals 2 damage to target creature.'],
];
const db = dbWith(EXTRA);
const T = table(Object.fromEntries([...EXTRA.map((c) => [c[0], 4]), ['Grizzly Bears', 6], ['Mountain', 14]]), db);
const { playing, put, cast, lands } = T;

test('statuses: one filter ability plays, a second stays by hand', () => {
  for (const n of ['Prism Test', 'Building Test']) assert.equal(scriptStatus(db.named(n)), 'full', n);
  assert.equal(scriptStatus(db.named('Township Test')), 'manual');
});

test('Celestial Prism turns two red into a green', () => {
  const { g, a } = playing(2);
  put(g, a.id, 'Prism Test');
  lands(g, a.id, 'Mountain', 'Mountain');
  assert.throws(() => cast(g, a.id, 'Grizzly Bears'));
  lands(g, a.id, 'Mountain');
  cast(g, a.id, 'Grizzly Bears');
});

test('Baxter Building makes four blue from four other mana', () => {
  const { g, a } = playing(2);
  put(g, a.id, 'Building Test');
  lands(g, a.id, 'Mountain', 'Mountain', 'Mountain', 'Mountain');
  cast(g, a.id, 'Blue Test');
});

test('Sengir Vampire grows when a creature it damaged dies, in combat or later', () => {
  const { g, a, b } = playing(2);
  const sv = put(g, a.id, 'Sengir Test'), bear = put(g, b.id, 'Grizzly Bears');
  const settle = () => { for (let i = 0; i < 30; i++) { const c = g.choices[0]; if (c) { g.act(c.pid, { type: 'choose', id: c.id, values: [c.options[0].value] }); continue; } if (g.priority) { g.tick(g.priority.endsAt); continue; } return; } };
  g.act(a.id, { type: 'nextStep', to: 'attackers' });
  g.act(a.id, { type: 'attack', uid: sv, target: b.id });
  g.act(a.id, { type: 'declareAttackers' }); settle();
  g.act(b.id, { type: 'block', uid: bear, attacker: sv });
  g.act(b.id, { type: 'declareBlockers' }); settle();
  g.act(a.id, { type: 'combatDamage' }); settle();
  for (let i = 0; i < 5 && g.zones.battlefield.includes(bear); i++) { try { g.act(a.id, { type: 'nextStep' }); } catch { /* */ } settle(); }
  assert.ok(!g.zones.battlefield.includes(bear));
  assert.equal(g.objects.get(sv).counters['+1/+1'], 1);
});

test('a Phantom prevents damage and loses a +1/+1 counter instead', () => {
  const { g, a, b } = playing(2);
  const ph = put(g, b.id, 'Phantom Test');
  g.objects.get(ph).counters['+1/+1'] = 3;
  lands(g, a.id, 'Mountain');
  cast(g, a.id, 'Ping Test', { targets: [ph] });
  for (let i = 0; i < 20 && (g.zones.stack.length || g.priority); i++) { if (g.priority) g.tick(g.priority.endsAt); else for (const p of g.players) { try { g.act(p.id, { type: 'pass' }); } catch { /* */ } } }
  assert.equal(g.objects.get(ph).counters['+1/+1'], 2);
  assert.equal(g.objects.get(ph).damage || 0, 0);
});
