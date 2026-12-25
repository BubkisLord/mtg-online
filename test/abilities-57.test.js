// Batch 7 of the hand-played deck cards: graft (Llanowar Reborn), the monarch (Regal Behemoth, Regal Sliver), verse counters (Vile
// Requiem), a cost from a single graveyard (Night Soil), Culling Ritual, Comet Storm, Ezuri's Predation, Angel of Serenity and
// Cauldron Dance.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';
import { characteristics } from '../server/game/layers.js';
import { EFFECTS } from '../server/game/effects.js';
import { syncStack } from '../server/game/stack.js';

const EXTRA = [
  ['Llanowar Reborn', '', 'Land', 'This land enters tapped.\n{T}: Add {G}.\nGraft 1 (This land enters with a +1/+1 counter on it. Whenever a creature enters, you may move a +1/+1 counter from this land onto it.)', null, ['Graft']],
  ['Regal Behemoth', '{4}{G}{G}', 'Creature — Dinosaur', "Trample\nWhen this creature enters, you become the monarch.\nWhenever you tap a land for mana while you're the monarch, add an additional one mana of any color.", '5/5', ['Trample']],
  ['Regal Sliver', '{3}{W}', 'Creature — Sliver', "Sliver creatures you control have \"When this creature enters, Slivers you control get +1/+1 until end of turn if you're the monarch. Otherwise, you become the monarch.\"", '2/2'],
  ['Vile Requiem', '{2}{B}{B}', 'Enchantment', "At the beginning of your upkeep, you may put a verse counter on this enchantment.\n{1}{B}, Sacrifice this enchantment: Destroy up to X target nonblack creatures, where X is the number of verse counters on this enchantment. They can't be regenerated."],
  ['Night Soil', '{G}{G}', 'Enchantment', '{1}, Exile two creature cards from a single graveyard: Create a 1/1 green Saproling creature token.'],
  ['Culling Ritual', '{2}{B}{G}', 'Sorcery', 'Destroy each nonland permanent with mana value 2 or less. Add {B} or {G} for each permanent destroyed this way.'],
  ['Comet Storm', '{X}{R}{R}', 'Instant', 'Multikicker {1}\nChoose any target, then choose another target for each time this spell was kicked. Comet Storm deals X damage to each of them.', null, ['Multikicker']],
  ["Ezuri's Predation", '{5}{G}{G}{G}', 'Sorcery', 'For each creature your opponents control, create a 4/4 green Phyrexian Beast creature token. Each of those tokens fights a different one of those creatures.'],
  ['Angel of Serenity', '{4}{W}{W}{W}', 'Creature — Angel', "Flying\nWhen this creature enters, you may exile up to three other target creatures from the battlefield and/or creature cards from graveyards.\nWhen this creature leaves the battlefield, return the exiled cards to their owners' hands.", '5/6', ['Flying']],
  ['Cauldron Dance', '{4}{B}{R}', 'Instant', 'Cast this spell only during combat.\nReturn target creature card from your graveyard to the battlefield. That creature gains haste. Return it to your hand at the beginning of the next end step.\nYou may put a creature card from your hand onto the battlefield. That creature gains haste. Its controller sacrifices it at the beginning of the next end step.'],
  ['Bear Test', '{1}{G}', 'Creature — Bear', '', '2/2'],
  ['Sliver Test', '{1}{G}', 'Creature — Sliver', '', '2/2'],
  ['Black Test', '{1}{B}', 'Creature — Zombie', '', '2/2'],
  ['Giant Test', '{4}{G}', 'Creature — Giant', '', '5/5'],
];
const db = dbWith(EXTRA);
const T = table(Object.fromEntries([...EXTRA.map((c) => [c[0], 3]), ['Bear Test', 6], ['Forest', 12], ['Plains', 10], ['Swamp', 10], ['Mountain', 10]]), db);
const { playing, obj, lands, put, cast, zone, toHand } = T;
function settle(g, pick = null) {
  for (let i = 0; i < 80; i++) {
    const c = g.choices[0];
    if (c) { const o = (pick && c.options.find((x) => pick(x, c))) || null; g.act(c.pid, { type: 'choose', id: c.id, values: o ? [o.value] : c.options.slice(0, Math.max(1, c.min || 0)).map((x) => x.value) }); continue; }
    if (g.priority) { g.tick(g.priority.endsAt); continue; }
    return;
  }
}
const toStep = (g, p, step, pick) => { for (let i = 0; i < 14 && g.turn.step !== step; i++) { try { g.act(p.id, { type: 'nextStep' }); } catch { /* */ } settle(g, pick); } settle(g, pick); };
const named = (g, n) => g.zones.battlefield.filter((u) => g.cardName(obj(g, u)).startsWith(n));
const toYard = (g, pid, name) => { const u = toHand(g, pid, name); const h = zone(g, pid, 'hand'); h.splice(h.indexOf(u), 1); zone(g, pid, 'graveyard').push(u); obj(g, u).zone = 'graveyard'; return u; };
const kill = (g, uid, pid) => { EFFECTS.destroy(g, { controller: pid, targets: [uid], part: {}, source: null }, true, { to: 'target' }); syncStack(g); };

test('statuses', () => {
  for (const [n] of EXTRA.slice(0, 10)) assert.equal(scriptStatus(db.named(n)), 'full', n);
});

test('Graft: a +1/+1 counter moves onto a creature that enters', () => {
  const { g, a } = playing(2);
  const l = put(g, a.id, 'Llanowar Reborn'); settle(g);
  assert.equal(obj(g, l).counters?.['+1/+1'], 1);
  const bear = put(g, a.id, 'Bear Test'); settle(g, (o) => o.value === 'yes' || o.value === true);
  assert.equal(obj(g, bear).counters?.['+1/+1'], 1);
  assert.ok(!obj(g, l).counters?.['+1/+1']);
});

test('Regal Behemoth: the monarch, and an extra mana from each land', () => {
  const { g, a } = playing(2);
  lands(g, a.id, ...Array(6).fill('Forest'));
  cast(g, a.id, 'Regal Behemoth'); settle(g);
  assert.equal(g.monarch, a.id);
  const f = put(g, a.id, 'Forest');
  g.act(a.id, { type: 'tap', uid: f, mana: 'G' }); settle(g);
  const pool = Object.values(a.manaPool).reduce((n, k) => n + k, 0);
  assert.equal(pool, 2);
});

test('Regal Sliver: the monarch first, then +1/+1 for Slivers', () => {
  const { g, a } = playing(2);
  put(g, a.id, 'Regal Sliver'); settle(g);
  const s = put(g, a.id, 'Sliver Test'); settle(g);
  assert.equal(g.monarch, a.id);
  put(g, a.id, 'Sliver Test'); settle(g);
  assert.equal(characteristics(g, obj(g, s)).power, 3);
});

test('Vile Requiem: destroy up to X nonblack creatures', () => {
  const { g, a, b } = playing(2);
  const v = put(g, a.id, 'Vile Requiem'); obj(g, v).counters = { verse: 2 };
  const b1 = put(g, b.id, 'Bear Test'), b2 = put(g, b.id, 'Bear Test'), z = put(g, b.id, 'Black Test');
  lands(g, a.id, 'Swamp', 'Swamp');
  assert.throws(() => g.act(a.id, { type: 'activate', uid: v, index: 0, targets: [b1, z] }));
  g.act(a.id, { type: 'activate', uid: v, index: 0, targets: [b1, b2] }); settle(g);
  assert.equal(named(g, 'Bear Test').length, 0);
});

test("Night Soil: two creature cards from an opponent's graveyard", () => {
  const { g, a, b } = playing(2);
  const ns = put(g, a.id, 'Night Soil');
  toYard(g, b.id, 'Bear Test'); toYard(g, b.id, 'Bear Test');
  lands(g, a.id, 'Forest');
  g.act(a.id, { type: 'activate', uid: ns, index: 0 }); settle(g);
  assert.equal(named(g, 'Saproling').length, 1);
  assert.equal(zone(g, b.id, 'graveyard').length, 0);
});

test('Culling Ritual: destroys cheap permanents and adds mana for each', () => {
  const { g, a, b } = playing(2);
  put(g, b.id, 'Bear Test'); put(g, b.id, 'Bear Test'); const giant = put(g, b.id, 'Giant Test');
  lands(g, a.id, 'Swamp', 'Swamp', 'Forest', 'Forest');
  cast(g, a.id, 'Culling Ritual'); settle(g);
  assert.equal(named(g, 'Bear Test').length, 0);
  assert.ok(g.zones.battlefield.includes(giant));
  assert.equal((a.manaPool.B || 0) + (a.manaPool.G || 0), 2);
});

test('Comet Storm: X damage to one target, and one more for each kick', () => {
  const { g, a, b } = playing(2);
  const bear = put(g, b.id, 'Bear Test');
  lands(g, a.id, ...Array(5).fill('Mountain'));
  g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Comet Storm'), x: 2, kicked: 1, targets: [b.id, bear] }); settle(g);
  assert.equal(b.life, 18);
  assert.equal(named(g, 'Bear Test').length, 0);
});

test("Ezuri's Predation: a 4/4 fights each opposing creature", () => {
  const { g, a, b } = playing(2);
  put(g, b.id, 'Bear Test'); put(g, b.id, 'Giant Test');
  lands(g, a.id, ...Array(8).fill('Forest'));
  cast(g, a.id, "Ezuri's Predation"); settle(g);
  assert.equal(named(g, 'Bear Test').length, 0);
  assert.equal(named(g, 'Phyrexian Beast').length, 1, 'one Beast died to the Giant');
});

test('Angel of Serenity: exiles creatures and creature cards; back to hands when it leaves', () => {
  const { g, a, b } = playing(2);
  const bear = put(g, b.id, 'Bear Test'), dead = toYard(g, b.id, 'Giant Test');
  lands(g, a.id, ...Array(7).fill('Plains'));
  cast(g, a.id, 'Angel of Serenity');
  for (let i = 0; i < 20 && !g.choices[0] && g.priority; i++) g.tick(g.priority.endsAt);
  const c = g.choices[0];
  g.act(c.pid, { type: 'choose', id: c.id, values: [bear, dead] }); settle(g);
  assert.equal(named(g, 'Bear Test').length, 0);
  const h = zone(g, b.id, 'hand').length;
  kill(g, named(g, 'Angel of Serenity')[0], a.id); settle(g);
  assert.equal(zone(g, b.id, 'hand').length, h + 2);
});

test('Cauldron Dance: only in combat; a creature back with haste, and one from hand', () => {
  const { g, a } = playing(2);
  const dead = toYard(g, a.id, 'Giant Test');
  lands(g, a.id, 'Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp', 'Mountain');
  const atk = put(g, a.id, 'Bear Test'); obj(g, atk).summoningSick = false;
  const cd = toHand(g, a.id, 'Cauldron Dance');
  assert.throws(() => g.act(a.id, { type: 'cast', uid: cd, targets: [dead] }));
  toStep(g, a, 'attackers');
  g.act(a.id, { type: 'attack', uid: atk, target: g.players.find((p) => p.id !== a.id).id }); g.act(a.id, { type: 'declareAttackers' }); settle(g);
  try { g.act(g.players.find((p) => p.id !== a.id).id, { type: 'declareBlockers' }); } catch { /* */ }
  settle(g);
  toHand(g, a.id, 'Bear Test');
  g.act(a.id, { type: 'cast', uid: cd, targets: [dead] }); settle(g, (o) => /Bear/.test(o.label || ''));
  assert.equal(named(g, 'Giant Test').length, 1);
  assert.equal(named(g, 'Bear Test').length, 2);
  toStep(g, a, 'end');
  assert.equal(named(g, 'Giant Test').length, 0);
  assert.equal(named(g, 'Bear Test').length, 1);
});
