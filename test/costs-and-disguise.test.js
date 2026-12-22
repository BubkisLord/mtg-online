// Additional costs with a choice, the Pacts, energy for mana, disguise and freerunning, combat rules for a turn: played on a table.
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
  ['Eaten', '{B}', 'Sorcery', 'As an additional cost to cast this spell, sacrifice a creature or pay {3}.\nExile target creature or planeswalker.'],
  ['Skaab', '{B}', 'Creature — Zombie', 'As an additional cost to cast this spell, exile a creature card from your graveyard.', '3/6'],
  ['Losses', '{R}', 'Instant', 'As an additional cost to cast this spell, discard a card at random.\nLosses deals 5 damage to target creature.'],
  ['Harbinger', '{B}', 'Creature — Merfolk', 'You may cast this spell as though it had flash if you pay {2} more to cast it.', '2/2'],
  ['Hub', '', 'Land', 'When this land enters, you get {E} (an energy counter).\n{T}: Add {C}.\n{T}, Pay {E}: Add one mana of any color.'],
  ['Wrathful', '{R}', 'Sorcery', 'Wrathful deals 3 damage to each creature. If a creature dealt damage this way would die this turn, exile it instead.'],
  ['Pact', '{0}', 'Instant', 'Destroy target creature.\nAt the beginning of your next upkeep, pay {2}{B}. If you don\'t, you lose the game.'],
  ['Twiddle', '{R}', 'Instant', 'You may tap or untap target artifact, creature, or land.'],
  ['Down', '{R}', 'Instant', 'Target creature loses flying until end of turn.'],
  ['Crawler', '{R}', 'Creature — Insect', '{R}: Target creature can\'t block this creature this turn.', '1/1'],
  ['Scent', '{R}', 'Sorcery', 'All creatures able to block target creature this turn do so.'],
  ['Prey', '{R}', 'Sorcery', 'Target creature must be blocked this turn if able.'],
  ['Righteous', '{R}', 'Instant', 'Target blocking creature gets +7/+7 until end of turn.'],
  ['Reaver', '{B}', 'Creature — Snake Warrior', 'Whenever this creature deals combat damage to a creature, tap that creature and it doesn\'t untap during its controller\'s next untap step.', '3/2'],
  ['Imp', '{B}', 'Creature — Imp', 'Whenever this creature deals combat damage to a creature, destroy that creature.', '1/2'],
  ['Ambusher', '{4}{B}', 'Creature — Human Assassin', 'Freerunning {B} (You may cast this spell for its freerunning cost if you dealt combat damage to a player this turn with an Assassin or commander.)', '3/3', ['Freerunning']],
  ['Killer', '{B}', 'Creature — Human Assassin', '', '2/1'],
  ['Walker', '{4}{R}', 'Creature — Human', 'Disguise {R} (You may cast this card face down for {3} as a 2/2 creature with ward {2}. Turn it face up any time for its disguise cost.)\nWhen this creature is turned face up, create two tapped 1/1 white Dog creature tokens.', '3/1', ['Disguise']],
  ['Tunnel', '{R}', 'Enchantment — Aura', 'Enchant creature\nEnchanted creature gets +1/+0 and can\'t be blocked.'],
  ['Bird', '{R}', 'Creature — Bird', 'Flying', '1/4', ['Flying']], ['Bear', '{R}', 'Creature — Bear', '', '2/2'], ['Shock', '{R}', 'Instant', 'Shock deals 2 damage to any target.'],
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

test('sacrifice a creature, or pay more', () => {
  const { g, a, b } = start();
  const mine = put(g, a.id, 'Bear'), x = put(g, b.id, 'Bear'), y = put(g, b.id, 'Bird');
  const u = toHand(g, a.id, 'Eaten'), f = g.stateFor(a.id).mana.castable[u][0];
  assert.deepEqual([f.sacrificeMay.includes(mine), f.orMana], [true, '{3}']);
  g.act(a.id, { type: 'cast', uid: u, targets: [x], sacrifice: mine }); settle(g);
  assert.equal(tapped(g, a), 1);
  assert.ok(!g.zones.battlefield.includes(mine) && !g.zones.battlefield.includes(x));
  untap(g);
  cast(g, a, 'Eaten', { targets: [y] });
  assert.equal(tapped(g, a), 4);
  // one Swamp: castable only by sacrificing
  for (const l of g.zones.battlefield) if (obj(g, l).controller === a.id) obj(g, l).tapped = true;
  for (const l of g.zones.battlefield.filter((v) => obj(g, v).controller === a.id && g.cardName(obj(g, v)) === 'Swamp').slice(0, 1)) obj(g, l).tapped = false;
  const v = toHand(g, a.id, 'Eaten');
  assert.equal(g.stateFor(a.id).mana.castable[v][0].ok, false);
  put(g, a.id, 'Bear');
  assert.deepEqual([g.stateFor(a.id).mana.castable[v][0].ok, g.stateFor(a.id).mana.castable[v][0].orManaOk], [true, false]);
});

test('exile a creature card, or discard at random, as it is cast', () => {
  const { g, a, b } = start();
  const s = toHand(g, a.id, 'Skaab');
  assert.equal(g.stateFor(a.id).mana.castable[s][0].ok, false);
  assert.throws(() => g.act(a.id, { type: 'cast', uid: s }), /creature card in your graveyard/);
  g.act(a.id, { type: 'move', uid: toHand(g, a.id, 'Bear'), to: 'graveyard' });
  g.act(a.id, { type: 'cast', uid: s }); settle(g);
  assert.equal(on(g, 'Skaab').length, 1);
  assert.equal(g.zones.exile.length, 1);
  const t = put(g, b.id, 'Bird'), n = zone(g, a.id, 'hand').length;
  const l = toHand(g, a.id, 'Losses'), m = zone(g, a.id, 'hand').length;
  g.act(a.id, { type: 'cast', uid: l, targets: [t] }); settle(g);
  assert.equal(zone(g, a.id, 'hand').length, m - 2);
  assert.ok(!g.zones.battlefield.includes(t) && n >= 0);
});

test('energy pays for coloured mana, one each', () => {
  const x = playing(2), { g, a, b } = x;
  put(g, b.id, 'Bear');
  const h = [put(g, a.id, 'Hub'), put(g, a.id, 'Hub')]; settle(g);
  a.counters = { energy: 1 };
  const shock = toHand(g, a.id, 'Shock');
  g.act(a.id, { type: 'cast', uid: shock, targets: [b.id] }); settle(g);
  assert.equal(b.life, 18);
  assert.equal(a.counters.energy || 0, 0);
  assert.equal(h.filter((u) => obj(g, u).tapped).length, 1);
  const tw = toHand(g, a.id, 'Twiddle');
  assert.equal(g.stateFor(a.id).mana.castable[tw]?.[0].ok, false, 'no energy left');
});

test('dead creatures are exiled instead; a Pact is paid for or lost to', () => {
  const { g, a, b } = start();
  const x = put(g, b.id, 'Bear');
  cast(g, a, 'Wrathful');
  assert.ok(!g.zones.battlefield.includes(x) && zone(g, b.id, 'graveyard').length === 0 && g.zones.exile.length === 1);
  cast(g, a, 'Pact', { targets: [put(g, b.id, 'Bear')] });
  nextUpkeep(g, a); settle(g);
  assert.match(g.choices[0].prompt, /pay/i);
  answer(g, a, (c) => c.options.find((o) => /^pay/i.test(o.label)).value);
  assert.ok(!a.lost);
  const s = start();
  cast(s.g, s.a, 'Pact', { targets: [put(s.g, s.b.id, 'Bear')] });
  nextUpkeep(s.g, s.a); settle(s.g);
  answer(s.g, s.a, (c) => c.options.find((o) => !/^pay/i.test(o.label))?.value ?? []);
  assert.ok(s.a.lost || s.g.phase === 'ended');
});

test('tap or untap; loses flying; flash for more', () => {
  const { g, a, b } = start();
  const bird = put(g, b.id, 'Bird');
  cast(g, a, 'Twiddle', { targets: [bird] }); answer(g, a, 'tap');
  assert.ok(obj(g, bird).tapped);
  cast(g, a, 'Twiddle', { targets: [bird] }); answer(g, a, 'untap');
  assert.ok(!obj(g, bird).tapped);
  cast(g, a, 'Down', { targets: [bird] });
  assert.ok(!hasKeyword(g, obj(g, bird), 'flying'));
  endTurn(g, a.id);
  assert.ok(hasKeyword(g, obj(g, bird), 'flying'));
  if (g.turn.active === b.id) { untap(g); cast(g, a, 'Harbinger'); assert.equal(on(g, 'Harbinger').length, 1); assert.equal(tapped(g, a), 3); }
});

test('who may block, and who must', () => {
  const { g, a, b } = start();
  const c = put(g, a.id, 'Crawler'), x = put(g, b.id, 'Bear');
  g.act(a.id, { type: 'activate', uid: c, index: 0, targets: [x] }); settle(g);
  g.act(a.id, { type: 'nextStep', to: 'attackers' }); g.act(a.id, { type: 'attack', uid: c, target: b.id }); g.act(a.id, { type: 'declareAttackers' }); settle(g);
  if (g.turn.step === 'blockers') assert.throws(() => g.act(b.id, { type: 'block', uid: x, attacker: c }), /can't block Crawler/);
  for (const name of ['Scent', 'Prey']) {
    const s = start(), bear = put(s.g, s.a.id, 'Bear'), y = put(s.g, s.b.id, 'Bear');
    cast(s.g, s.a, name, { targets: [bear] });
    s.g.act(s.a.id, { type: 'nextStep', to: 'attackers' }); s.g.act(s.a.id, { type: 'attack', uid: bear, target: s.b.id }); s.g.act(s.a.id, { type: 'declareAttackers' }); settle(s.g);
    assert.throws(() => s.g.act(s.b.id, { type: 'declareBlockers' }), undefined, name);
    s.g.act(s.b.id, { type: 'block', uid: y, attacker: bear });
    s.g.act(s.b.id, { type: 'declareBlockers' }); settle(s.g);
    if (name === 'Prey') { cast(s.g, s.b, 'Righteous', { targets: [y] }); assert.deepEqual(P(s.g, y), [9, 9]); }
  }
});

test('combat damage to a creature: that creature', () => {
  for (const [name, check] of [['Reaver', (g, y) => obj(g, y).tapped], ['Imp', (g, y) => !g.zones.battlefield.includes(y)]]) {
    const { g, a, b } = start();
    const u = put(g, a.id, name), y = put(g, b.id, 'Bird');
    swing(g, a, b, u, [y]);
    for (let i = 0; i < 3 && g.turn.step !== 'main2'; i++) { g.act(a.id, { type: 'nextStep' }); settle(g); }
    assert.ok(check(g, y), name);
  }
});

test('freerunning after an Assassin hits; unblockable Aura', () => {
  const { g, a, b } = start();
  const k = put(g, a.id, 'Killer'), late = toHand(g, a.id, 'Ambusher');
  put(g, b.id, 'Bear');
  assert.ok(!g.stateFor(a.id).mana.castable[late][0].alts?.some((x) => x.alt === 'freerunning' && x.ok));
  cast(g, a, 'Tunnel', { targets: [k] });
  assert.deepEqual(P(g, k), [3, 1]);
  swing(g, a, b, k);
  for (let i = 0; i < 3 && g.turn.step !== 'main2'; i++) { g.act(a.id, { type: 'nextStep' }); settle(g); }
  assert.equal(b.life, 17);
  untap(g);
  g.act(a.id, { type: 'cast', uid: late, alt: 'freerunning' }); settle(g);
  assert.equal(tapped(g, a), 1);
  assert.equal(on(g, 'Ambusher').length, 1);
});

test('disguise: ward {2} face down, and its trigger face up', () => {
  const { g, a, b } = start();
  g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Walker'), alt: 'disguise' }); settle(g);
  const u = g.zones.battlefield.find((x) => obj(g, x).faceDown);
  assert.deepEqual(P(g, u), [2, 2]);
  assert.ok(characteristics(g, obj(g, u)).keywords.has('ward {2}'));
  const seen = JSON.stringify(g.stateFor(b.id).objects[u]);
  assert.doesNotMatch(seen, /Walker/);
  untap(g);
  g.act(a.id, { type: 'activate', uid: u, index: 0 }); settle(g);
  assert.deepEqual(P(g, u), [3, 1]);
  assert.equal(on(g, 'Dog').length, 2);
});
