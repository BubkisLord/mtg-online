// Activated abilities and static effects, thirty-fifth round: blocking requirements ("All creatures able to block ~ do
// so.", "~ must be blocked if able.", "~ can't attack alone.", "~ can't block alone."), "Whenever ~ blocks a creature
// with flying" (Netcaster Spider), bolster N, "search your library for a basic land card, reveal it, then shuffle and
// put that card on top" (Campus Guide).
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';
import { characteristics } from '../server/game/layers.js';

const EXTRA = [
  ['Decoy Test', '{3}{G}', 'Creature — Human', 'All creatures able to block this creature do so.', '2/2'],
  ['Stalker Test', '{2}{G}', 'Creature — Cat', 'This creature must be blocked if able.', '3/2'],
  ['Bonded Test', '{1}', 'Artifact Creature — Construct', "This creature can't attack alone.", '2/1'],
  ['Familiar Test', '{1}{R}', 'Creature — Jackal', "This creature can't attack or block alone.", '2/1'],
  ['Spider Test', '{2}{G}', 'Creature — Spider', 'Reach\nWhenever this creature blocks a creature with flying, this creature gets +2/+0 until end of turn.', '2/3', ['Reach']],
  ['Bird Test', '{1}{U}', 'Creature — Bird', 'Flying', '1/1', ['Flying']],
  ['Tactician Test', '{4}{W}', 'Creature — Bird Soldier', 'Flying\nWhen this creature enters, bolster 2.', '3/3', ['Flying']],
  ['Guide Test', '{2}', 'Artifact Creature — Golem', 'When this creature enters, you may search your library for a basic land card, reveal it, then shuffle and put that card on top.', '2/1'],
];
const db = dbWith(EXTRA);
const T = table(Object.fromEntries([...EXTRA.map((c) => [c[0], 4]), ['Grizzly Bears', 6], ['Plains', 10], ['Forest', 10]]), db);
const { playing, obj, lands, put, cast, zone } = T;
function settle(g, pick) {
  for (let i = 0; i < 40; i++) {
    const c = g.choices[0];
    if (c) { g.act(c.pid, { type: 'choose', id: c.id, values: pick ? pick(c) : c.options.slice(0, Math.max(1, c.min || 0)).map((o) => o.value) }); continue; }
    if (g.zones.stack.length) { for (const p of g.players) { try { g.act(p.id, { type: 'pass' }); } catch { /* not theirs */ } } continue; }
    if (g.priority) { g.tick(g.priority.endsAt); continue; }
    return;
  }
}
function attack(g, a, b, uids) {
  g.act(a.id, { type: 'nextStep', to: 'attackers' });
  for (const u of uids) g.act(a.id, { type: 'attack', uid: u, target: b.id });
  g.act(a.id, { type: 'declareAttackers' });
  settle(g);
}

test('every card here plays fully', () => {
  for (const [name] of EXTRA.filter((c) => c[0] !== 'Bird Test')) assert.equal(scriptStatus(db.named(name)), 'full', name);
});

test('a lure takes every creature able to block it', () => {
  const { g, a, b } = playing(2);
  const decoy = put(g, a.id, 'Decoy Test'), bear = put(g, a.id, 'Grizzly Bears');
  const x = put(g, b.id, 'Grizzly Bears'), y = put(g, b.id, 'Grizzly Bears');
  attack(g, a, b, [decoy, bear]);
  g.act(b.id, { type: 'block', uid: x, attacker: decoy });
  g.act(b.id, { type: 'block', uid: y, attacker: bear });
  assert.throws(() => g.act(b.id, { type: 'declareBlockers' }), /must block/);
  g.act(b.id, { type: 'block', uid: y, attacker: decoy });
  g.act(b.id, { type: 'declareBlockers' });
});

test('must be blocked if able, and a creature that cannot block alone', () => {
  const { g, a, b } = playing(2);
  const st = put(g, a.id, 'Stalker Test'), bear = put(g, a.id, 'Grizzly Bears');
  const x = put(g, b.id, 'Grizzly Bears');
  attack(g, a, b, [st, bear]);
  assert.throws(() => g.act(b.id, { type: 'declareBlockers' }), /must be blocked/);
  g.act(b.id, { type: 'block', uid: x, attacker: st });
  g.act(b.id, { type: 'declareBlockers' });
  const { g: g2, a: a2, b: b2 } = playing(2);
  const bear2 = put(g2, a2.id, 'Grizzly Bears');
  const fam = put(g2, b2.id, 'Familiar Test');
  attack(g2, a2, b2, [bear2]);
  g2.act(b2.id, { type: 'block', uid: fam, attacker: bear2 });
  assert.throws(() => g2.act(b2.id, { type: 'declareBlockers' }), /alone/);
});

test("a creature that can't attack alone needs company", () => {
  const { g, a, b } = playing(2);
  const bo = put(g, a.id, 'Bonded Test'), bear = put(g, a.id, 'Grizzly Bears');
  g.act(a.id, { type: 'nextStep', to: 'attackers' });
  g.act(a.id, { type: 'attack', uid: bo, target: b.id });
  assert.throws(() => g.act(a.id, { type: 'declareAttackers' }), /alone/);
  g.act(a.id, { type: 'attack', uid: bear, target: b.id });
  g.act(a.id, { type: 'declareAttackers' });
});

test('Netcaster Spider gets +2/+0 blocking a flyer, not a bear', () => {
  const { g, a, b } = playing(2);
  const bird = put(g, a.id, 'Bird Test');
  const sp = put(g, b.id, 'Spider Test');
  attack(g, a, b, [bird]);
  g.act(b.id, { type: 'block', uid: sp, attacker: bird });
  g.act(b.id, { type: 'declareBlockers' });
  settle(g);
  assert.equal(characteristics(g, obj(g, sp)).power, 4);
});

test('bolster goes on the creature with the least toughness', () => {
  const { g, a } = playing(2);
  const bear = put(g, a.id, 'Grizzly Bears'); put(g, a.id, 'Spider Test');
  lands(g, a.id, 'Plains', 'Plains', 'Plains', 'Plains', 'Plains');
  cast(g, a.id, 'Tactician Test'); settle(g);
  assert.equal(obj(g, bear).counters['+1/+1'], 2);
});

test('Campus Guide puts a basic land on top', () => {
  const { g, a } = playing(2);
  lands(g, a.id, 'Plains', 'Plains');
  cast(g, a.id, 'Guide Test');
  settle(g, (c) => [c.options.find((o) => o.value === 'yes')?.value ?? c.options.find((o) => /Forest|Plains/.test(o.label || ''))?.value ?? c.options[0].value]);
  assert.match(g.cardName(obj(g, zone(g, a.id, 'library')[0])), /Plains|Forest/);
});

test('the bot blocks a lure with everything able, and keeps a lone "can\'t block alone" creature back', async () => {
  const { decide } = await import('../server/game/bot.js');
  const { g, a, b } = playing(2);
  const decoy = put(g, a.id, 'Decoy Test');
  const x = put(g, b.id, 'Grizzly Bears'), y = put(g, b.id, 'Grizzly Bears');
  attack(g, a, b, [decoy]);
  for (let i = 0; i < 6; i++) { const m = decide(g, b.id, () => 0.5); if (!m) break; g.act(b.id, m); if (m.type === 'declareBlockers') break; }
  assert.equal(obj(g, x).blocking, decoy); assert.equal(obj(g, y).blocking, decoy);
  const { g: g2, a: a2, b: b2 } = playing(2);
  const bear = put(g2, a2.id, 'Grizzly Bears');
  put(g2, b2.id, 'Familiar Test');
  attack(g2, a2, b2, [bear]);
  for (let i = 0; i < 6; i++) { const m = decide(g2, b2.id, () => 0.5); if (!m) break; g2.act(b2.id, m); if (m.type === 'declareBlockers') break; }
  assert.ok(g2.combat.blocksDone.includes(b2.id), 'blocks declared without getting stuck');
});
