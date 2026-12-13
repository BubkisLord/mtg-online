// Card automation, eleventh round: once-each-turn triggers, counter triggers and Hardened Scales-style
// replacements, and X (spells, abilities and permanents whose cost has {X}).
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith, endTurn } from './helpers.js';
import { draftScript } from '../server/cards/drafter.js';
import { characteristics } from '../server/game/layers.js';

const EXTRA = [
  ['Scales Test', '{G}', 'Enchantment', 'If one or more +1/+1 counters would be put on a creature you control, that many plus one +1/+1 counters are put on it instead.'],
  ['Twice Test', '{G}', 'Enchantment', 'If one or more +1/+1 counters would be put on a creature you control, twice that many +1/+1 counters are put on it instead.'],
  ['Grow Test', '{G}', 'Creature — Elf', 'Whenever you put one or more +1/+1 counters on this creature, draw a card. This ability triggers only once each turn.', '1/1'],
  ['Watch Test', '{G}', 'Enchantment', 'Whenever one or more other creatures die, draw a card. This ability triggers only once each turn.'],
  ['Pump Test', '{G}', 'Sorcery', 'Put two +1/+1 counters on target creature.'],
  ['Mind Test', '{X}{G}', 'Sorcery', 'Draw X cards.'],
  ['Bolt X Test', '{X}{G}', 'Instant', 'This spell deals X damage to any target.'],
  ['Grow X Test', '{X}{G}', 'Sorcery', 'Put X +1/+1 counters on target creature.'],
  ['Shrink Test', '{X}{G}', 'Sorcery', 'All creatures get -X/-X until end of turn.'],
  ['Army X Test', '{X}{G}', 'Enchantment', 'When this enchantment enters, create X 1/1 white Soldier creature tokens.'],
  ['Battery Test', '{X}', 'Artifact', 'This artifact enters with X charge counters on it.'],
  ['Forge Test', '{G}', 'Creature — Elf', '{X}, {T}: Put X +1/+1 counters on target creature.', '1/1'],
  ['Deluge Test', '{G}', 'Sorcery', 'As an additional cost to cast this spell, pay X life.\nAll creatures get -X/-X until end of turn.'],
  ['Wrath Test', '{G}', 'Sorcery', 'Destroy all creatures.'],
];
const db = dbWith(EXTRA);
const T = table(Object.fromEntries([...EXTRA.map((c) => [c[0], 2]), ['Grizzly Bears', 6], ['Forest', 30]]), db);
const { playing, obj, put, cast, lands, zone, toHand } = T;
const ch = (g, u) => characteristics(g, obj(g, u));
const field = (g, name) => g.zones.battlefield.filter((u) => ch(g, u).name === name);
const hand = (g, pid) => zone(g, pid, 'hand').length;
function resolve(g) { for (let i = 0; i < 20 && g.zones.stack.length; i++) for (const p of g.players) if (g.zones.stack.length) { try { g.act(p.id, { type: 'pass' }); } catch { /* not theirs */ } } }
const forests = (g, pid, n) => lands(g, pid, ...Array(n).fill('Forest'));

test('drafts: once-each-turn suffix, counter triggers, counter replacements, X', () => {
  assert.equal(draftScript(db.named('Grow Test')).triggers[0].oncePerTurn, true);
  assert.deepEqual(draftScript(db.named('Grow Test')).triggers[0].on, 'countersPut');
  assert.equal(draftScript(db.named('Watch Test')).triggers[0].batch, true);
  assert.deepEqual(draftScript(db.named('Scales Test')).static, [{ counterMore: { kind: '+1/+1', plus: 1 }, filter: 'creature.you' }]);
  assert.deepEqual(draftScript(db.named('Twice Test')).static[0].counterMore, { kind: '+1/+1', double: true });
  assert.deepEqual(draftScript(db.named('Mind Test')).spell[0].do, [{ draw: { forEach: 'X' } }]);
  assert.deepEqual(draftScript(db.named('Battery Test')).entersWith, { charge: 'X' });
  assert.equal(draftScript(db.named('Forge Test')).status, 'full');
  for (const n of ['Bolt X Test', 'Grow X Test', 'Shrink Test', 'Army X Test']) assert.equal(draftScript(db.named(n)).status, 'full', n);
});

test('Hardened Scales: one more counter; a counter trigger fires once each turn', () => {
  const { g, a, b } = playing();
  put(g, a.id, 'Scales Test');
  const elf = put(g, a.id, 'Grow Test');
  forests(g, a.id, 2);
  const pumps = [toHand(g, a.id, 'Pump Test'), toHand(g, a.id, 'Pump Test')];
  const before = hand(g, a.id);
  cast(g, a.id, 'Pump Test', { uid: pumps[0], targets: [elf] });
  resolve(g);
  assert.equal(obj(g, elf).counters['+1/+1'], 3);
  assert.equal(hand(g, a.id), before - 1 + 1, 'drew a card');
  cast(g, a.id, 'Pump Test', { uid: pumps[1], targets: [elf] });
  resolve(g);
  assert.equal(obj(g, elf).counters['+1/+1'], 6);
  assert.equal(hand(g, a.id), before - 2 + 1, 'only once this turn');
  const theirs = put(g, b.id, 'Grizzly Bears');
  forests(g, a.id, 1);
  cast(g, a.id, 'Grow X Test', { targets: [theirs], x: 0 });
  resolve(g);
  assert.equal(obj(g, theirs).counters['+1/+1'] || 0, 0, 'zero counters stays zero');
});

test('twice that many doubles; plus one comes first', () => {
  const { g, a } = playing();
  put(g, a.id, 'Scales Test');
  put(g, a.id, 'Twice Test');
  const bears = put(g, a.id, 'Grizzly Bears');
  forests(g, a.id, 1);
  cast(g, a.id, 'Pump Test', { targets: [bears] });
  resolve(g);
  assert.equal(obj(g, bears).counters['+1/+1'], 6);
});

test('"whenever one or more other creatures die": one card for a board wipe, once each turn', () => {
  const { g, a, b } = playing();
  put(g, a.id, 'Watch Test');
  put(g, a.id, 'Grizzly Bears'); put(g, b.id, 'Grizzly Bears'); put(g, b.id, 'Grizzly Bears');
  forests(g, a.id, 1);
  const wrath = toHand(g, a.id, 'Wrath Test');
  const before = hand(g, a.id);
  cast(g, a.id, 'Wrath Test', { uid: wrath });
  resolve(g);
  assert.equal(hand(g, a.id), before);
  assert.equal(g.zones.stack.length, 0);
});

test('X spells: draw X, X damage, X counters, -X/-X', () => {
  const { g, a, b } = playing();
  forests(g, a.id, 12);
  const mind = toHand(g, a.id, 'Mind Test');
  const h = hand(g, a.id);
  cast(g, a.id, 'Mind Test', { uid: mind, x: 3 });
  resolve(g);
  assert.equal(hand(g, a.id), h - 1 + 3);
  const life = b.life;
  cast(g, a.id, 'Bolt X Test', { x: 2, targets: [b.id] });
  resolve(g);
  assert.equal(g.playerById(b.id).life, life - 2);
  const bears = put(g, a.id, 'Grizzly Bears');
  cast(g, a.id, 'Grow X Test', { x: 2, targets: [bears] });
  resolve(g);
  assert.equal(obj(g, bears).counters['+1/+1'], 2);
  const theirs = put(g, b.id, 'Grizzly Bears');
  cast(g, a.id, 'Shrink Test', { x: 1 });
  resolve(g);
  assert.equal(ch(g, bears).power, 3);
  assert.ok(!g.zones.battlefield.includes(theirs) || ch(g, theirs).toughness === 1);
});

test('X permanents: an enters trigger and "enters with X counters" read the X it was cast with', () => {
  const { g, a } = playing();
  forests(g, a.id, 8);
  cast(g, a.id, 'Army X Test', { x: 3 });
  resolve(g);
  assert.equal(field(g, 'Soldier').length, 3);
  cast(g, a.id, 'Battery Test', { x: 2 });
  resolve(g);
  assert.equal(obj(g, field(g, 'Battery Test')[0]).counters.charge, 2);
});

test('an {X} ability: X is chosen as it is activated and paid for', () => {
  const { g, a, b } = playing();
  const forge = put(g, a.id, 'Forge Test');
  obj(g, forge).summoningSick = false;
  forests(g, a.id, 3);
  const ab = g.stateFor(a.id).mana.abilities[forge][0];
  assert.equal(ab.hasX, true);
  assert.equal(ab.maxX, 3);
  const bears = put(g, a.id, 'Grizzly Bears');
  g.act(a.id, { type: 'activate', uid: forge, index: ab.index, targets: [bears], x: 3 });
  resolve(g);
  assert.equal(obj(g, bears).counters['+1/+1'], 3);
  assert.equal(g.stateFor(a.id).mana.abilities[forge][0].ok, false, 'tapped and no mana left');
  endTurn(g, a.id);
  void b;
});

test('"As an additional cost to cast this spell, pay X life": X is paid in life', () => {
  const { g, a, b } = playing();
  forests(g, a.id, 1);
  const deluge = toHand(g, a.id, 'Deluge Test');
  const f = g.stateFor(a.id).mana.castable[deluge][0];
  assert.equal(f.hasX, true);
  assert.equal(f.maxX, g.playerById(a.id).life);
  const theirs = put(g, b.id, 'Grizzly Bears');
  const life = g.playerById(a.id).life;
  cast(g, a.id, 'Deluge Test', { uid: deluge, x: 2 });
  assert.equal(g.playerById(a.id).life, life - 2);
  resolve(g);
  assert.ok(!g.zones.battlefield.includes(theirs));
});
