// Detain, Undaunted, Ravenous, overload, the Enduring creatures, Black Lotus and other wordings: played on a table.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { oracleFixture, scryCard, endTurn } from './helpers.js';
import { buildIndex } from '../server/scryfall/index.js';
import { CardDB } from '../server/scryfall/cards.js';
import { characteristics, hasKeyword } from '../server/game/layers.js';
import { scriptStatus } from '../server/cards/status.js';

const CARDS = [
  ['Arrester', '{R}', 'Creature — Vedalken', 'When this creature enters, detain target creature an opponent controls. (Until your next turn, that creature can\'t attack or block and its activated abilities can\'t be activated.)', '2/1'],
  ['Pinger', '{R}', 'Creature — Goblin', '{R}: Pinger gets +1/+0 until end of turn.', '1/1'],
  ['Echoing', '{R}', 'Instant', 'Target creature and all other creatures with the same name as that creature get -2/-2 until end of turn.'],
  ['Exhale', '{4}{B}', 'Sorcery', 'Undaunted (This spell costs {1} less to cast for each opponent.)\nDestroy all creatures.'],
  ['Phalanx', '{5}{B}', 'Creature — Human', 'Affinity for creatures (This spell costs {1} less to cast for each creature you control.)', '4/4', ['Affinity']],
  ['Gaunt', '{X}{B}', 'Creature — Tyranid', 'Ravenous (This creature enters with X +1/+1 counters on it. If X is 5 or more, draw a card when it enters.)', '1/1', ['Ravenous']],
  ['Enduring', '{B}', 'Enchantment Creature — Dog Glimmer', 'When Enduring dies, if it was a creature, return it to the battlefield under its owner\'s control. It\'s an enchantment. (It\'s not a creature.)', '2/2'],
  ['Lotus', '{0}', 'Artifact', '{T}, Sacrifice this artifact: Add three mana of any one color.'],
  ['Pup', '{B}', 'Creature — Dog', 'This creature has trample as long as it has a +1/+1 counter on it.', '2/2'],
  ['Boiler', '{R}', 'Sorcery', 'Destroy all Mountains.'], ['Fires', '{R}', 'Sorcery', 'Destroy all Plains.'],
  ['Chrono', '{R}', 'Instant', 'Put target creature into its owner\'s library second from the top.'],
  ['Harvest', '{B}', 'Instant', 'Put any number of target creature cards from your graveyard on top of your library.'],
  ['Remover', '{B}', 'Instant', 'Cast this spell only during the declare attackers step and only if you\'ve been attacked this step.\nDestroy target attacking creature.'],
  ['Surge', '{R}', 'Instant', 'Target creature you control gets +1/+0 and gains first strike until end of turn.\nOverload {1}{R} (You may cast this spell for its overload cost. If you do, change "target" in its text to "each.")', null, ['Overload']],
  ['Skate', '{B}', 'Creature — Fish', 'When this creature enters, double the number of each kind of counter on any number of target permanents.', '4/4'],
  ['Descent', '{R}', 'Sorcery', 'Destroy any number of target creatures. For each creature destroyed this way, its controller creates a 4/4 red Dragon creature token with flying.'],
  ['Bear', '{R}', 'Creature — Bear', '', '2/2'], ['Bird', '{R}', 'Creature — Bird', 'Flying', '1/4', ['Flying']], ['Shock', '{R}', 'Instant', 'Shock deals 2 damage to any target.'], ['Tri', '{B}{B}{B}', 'Creature — Demon', '', '5/5'],
];
const db = new CardDB(buildIndex([...oracleFixture(), ...CARDS.map((c, i) => scryCard(c, i))]));
const { playing, obj, toHand, put, zone, resolveAll } = table({ ...Object.fromEntries(CARDS.map((c) => [c[0], 3])), Mountain: 14, Swamp: 12 }, db);
const settle = (g) => { for (let i = 0; i < 4; i++) { resolveAll(g); for (const p of g.players) if (g.zones.stack.length) { try { g.act(p.id, { type: 'pass' }); } catch { /* not theirs */ } } } };
const P = (g, u) => { const c = characteristics(g, obj(g, u)); return [c.power, c.toughness]; };
const nameOf = (g, u) => g.cardName(obj(g, u));
const on = (g, name) => g.zones.battlefield.filter((u) => new RegExp(`^${name}( token)?$`).test(nameOf(g, u)));
const answer = (g, p, pick) => { const c = g.choices.find((x) => x.pid === p.id); assert.ok(c, `a choice is asked of ${p.name}`); g.act(p.id, { type: 'choose', id: c.id, values: [].concat(typeof pick === 'function' ? pick(c) : pick) }); settle(g); return c; };
const cast = (g, p, name, extra = {}) => { g.act(p.id, { type: 'cast', uid: toHand(g, p.id, name), ...extra }); settle(g); };
const start = (n = 2) => { const x = playing(n); for (const p of [x.a, x.b]) for (let i = 0; i < 5; i++) { put(x.g, p.id, 'Mountain'); put(x.g, p.id, 'Swamp'); } return x; };
const swing = (g, a, b, u, blockers = []) => {
  g.act(a.id, { type: 'nextStep', to: 'attackers' }); g.act(a.id, { type: 'attack', uid: u, target: b.id }); g.act(a.id, { type: 'declareAttackers' }); settle(g);
  for (const x of blockers) g.act(b.id, { type: 'block', uid: x, attacker: u });
  if (g.turn.step === 'blockers' && !g.combat?.blockersDeclared) { try { g.act(b.id, { type: 'declareBlockers' }); } catch { /* nobody can block */ } }
  settle(g);
};

test('all of them play fully', () => { for (const c of CARDS) assert.equal(scriptStatus(db.named(c[0])), 'full', c[0]); });
const untap = (g) => { for (const u of g.zones.battlefield) obj(g, u).tapped = false; };
const tapped = (g, p) => g.zones.battlefield.filter((u) => obj(g, u).tapped && obj(g, u).controller === p.id).length;
const nextUpkeep = (g, p) => { for (let i = 0; i < 6; i++) { endTurn(g, g.turn.active); if (g.turn.active === p.id) return; } };

test('detain: no attacking, blocking or activating until my next turn', () => {
  const { g, a, b } = start();
  const x = put(g, b.id, 'Pinger'); put(g, b.id, 'Bird');
  g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Arrester') }); settle(g);
  if (g.choices.length) answer(g, a, x);
  const me = put(g, a.id, 'Bear');
  g.act(a.id, { type: 'nextStep', to: 'attackers' }); g.act(a.id, { type: 'attack', uid: me, target: b.id }); g.act(a.id, { type: 'declareAttackers' }); settle(g);
  if (g.turn.step === 'blockers') assert.throws(() => g.act(b.id, { type: 'block', uid: x, attacker: me }), /can't block/);
  endTurn(g, a.id);
  assert.equal(g.turn.active, b.id);
  assert.throws(() => g.act(b.id, { type: 'activate', uid: x, index: 0 }), /activated abilities can't/);
  g.act(b.id, { type: 'nextStep', to: 'attackers' });
  assert.throws(() => g.act(b.id, { type: 'attack', uid: x, target: a.id }), /can't attack/);
  endTurn(g, b.id); endTurn(g, a.id);
  untap(g);
  g.act(b.id, { type: 'activate', uid: x, index: 0 }); settle(g);
  assert.deepEqual(P(g, x), [2, 1]);
});

test('creatures with the same name; destroy all Mountains; second from the top', () => {
  const { g, a, b } = start();
  const one = put(g, b.id, 'Bear'), two = put(g, a.id, 'Bear'), bird = put(g, b.id, 'Bird');
  cast(g, a, 'Echoing', { targets: [one] });
  assert.deepEqual([one, two, bird].map((u) => g.zones.battlefield.includes(u)), [false, false, true]);
  cast(g, a, 'Chrono', { targets: [bird] });
  assert.equal(g.cardName(obj(g, zone(g, b.id, 'library')[1])), 'Bird');
  const n = on(g, 'Mountain').length;
  cast(g, a, 'Fires');
  assert.equal(on(g, 'Mountain').length, n);
  cast(g, a, 'Boiler');
  assert.equal(on(g, 'Mountain').length, 0);
  assert.ok(on(g, 'Swamp').length > 0);
});

test('cheaper with opponents and creatures; X counters and a card', () => {
  const { g, a, b } = start();
  put(g, a.id, 'Bear'); put(g, a.id, 'Bear'); put(g, b.id, 'Bear');
  cast(g, a, 'Phalanx');
  assert.equal(tapped(g, a), 4);
  untap(g);
  cast(g, a, 'Exhale');
  assert.equal(tapped(g, a), 4);
  assert.equal(on(g, 'Bear').length + on(g, 'Phalanx').length, 0);
  untap(g);
  for (const [x, drawn] of [[2, 0], [5, 1]]) {
    const u = toHand(g, a.id, 'Gaunt'), n = zone(g, a.id, 'hand').length;
    g.act(a.id, { type: 'cast', uid: u, x }); settle(g);
    assert.equal(zone(g, a.id, 'hand').length, n - 1 + drawn);
    assert.ok(on(g, 'Gaunt').some((v) => P(g, v)[0] === 1 + x));
    untap(g);
  }
});

test('an Enduring creature comes back as an enchantment, once', () => {
  const { g, a } = start();
  const u = put(g, a.id, 'Enduring');
  cast(g, a, 'Shock', { targets: [u] });
  const [v] = on(g, 'Enduring');
  const c = characteristics(g, obj(g, v));
  assert.deepEqual([c.type, !!c.creature], ['Enchantment', false]);
  g.act(a.id, { type: 'move', uid: v, to: 'graveyard' }); settle(g);
  assert.equal(on(g, 'Enduring').length, 0);
});

test('a Lotus pays for three of a colour and is gone', () => {
  const x = playing(2), { g, a } = x;
  put(g, a.id, 'Lotus');
  cast(g, a, 'Tri');
  assert.deepEqual([on(g, 'Tri').length, on(g, 'Lotus').length], [1, 0]);
});

test('trample with a counter; overload; creature cards on top', () => {
  const { g, a } = start();
  const p = put(g, a.id, 'Pup'), q = put(g, a.id, 'Bear');
  assert.ok(!hasKeyword(g, obj(g, p), 'trample'));
  obj(g, p).counters = { '+1/+1': 1 };
  assert.ok(hasKeyword(g, obj(g, p), 'trample'));
  g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Surge'), alt: 'overload' }); settle(g);
  assert.deepEqual([P(g, p), P(g, q)], [[4, 3], [3, 2]]);
  const cards = ['Bird', 'Pinger'].map((n) => { const u = toHand(g, a.id, n); g.act(a.id, { type: 'move', uid: u, to: 'graveyard' }); return zone(g, a.id, 'graveyard').find((v) => g.cardName(obj(g, v)) === n); });
  cast(g, a, 'Harvest', { targets: cards });
  assert.deepEqual(zone(g, a.id, 'library').slice(0, 2).map((v) => g.cardName(obj(g, v))).sort(), ['Bird', 'Pinger']);
});

test('only once attacked', () => {
  const { g, a, b } = start();
  const r = toHand(g, a.id, 'Remover');
  assert.throws(() => g.act(a.id, { type: 'cast', uid: r, targets: [put(g, a.id, 'Bear')] }));
  assert.equal(g.stateFor(a.id).mana.castable[r][0].now, false);
  endTurn(g, a.id);
  untap(g);
  const u = put(g, b.id, 'Bear');
  g.act(b.id, { type: 'nextStep', to: 'attackers' }); g.act(b.id, { type: 'attack', uid: u, target: a.id }); g.act(b.id, { type: 'declareAttackers' });
  assert.equal(g.stateFor(a.id).mana.castable[r][0].now, true);
  g.act(a.id, { type: 'cast', uid: r, targets: [u] }); settle(g);
  assert.ok(!g.zones.battlefield.includes(u));
});

test('any number of targets: counters doubled on those alone; a Dragon for each creature destroyed', () => {
  const { g, a, b } = start();
  const [p, q, r] = [put(g, a.id, 'Pup'), put(g, a.id, 'Bear'), put(g, b.id, 'Bird')];
  for (const u of [p, q, r]) obj(g, u).counters = { '+1/+1': 2 };
  g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Skate') }); settle(g);
  answer(g, a, [p, q]);
  assert.deepEqual([p, q, r].map((u) => obj(g, u).counters['+1/+1']), [4, 4, 2]);
  cast(g, a, 'Descent', { targets: [p, q, r] });
  assert.deepEqual(on(g, 'Dragon').map((u) => obj(g, u).controller).sort(), [a.id, a.id, b.id].sort());
});
