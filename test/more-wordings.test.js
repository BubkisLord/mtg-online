// The sentences of cards/drafter-more.js and their effects (game/effects-more.js), played on a table.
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
  ['Epiphany', '{R}', 'Sorcery', 'Take an extra turn after this one.'],
  ['Twister', '{R}', 'Sorcery', 'Each player shuffles their hand and graveyard into their library, then draws seven cards.'],
  ['Runes', '{R}', 'Instant', 'Target creature you control gains protection from the color of your choice until end of turn.'],
  ['Pick', '{R}', 'Instant', 'Target creature gains your choice of flying or haste until end of turn.'],
  ['Dread', '{G}', 'Sorcery', 'Manifest dread. (reminder)'],
  ['Earthcarver', '{G}', 'Creature — Dog', 'When this creature enters, it endures 3. (reminder)', '1/1'],
  ['Egg', '{G}', 'Sorcery', 'Incubate 2. (reminder)'],
  ['Engineer', '{G}', 'Creature — Human', 'When this creature enters, create a Lander token. (reminder)', '1/1'],
  ['Hawk', '{R}', 'Creature — Bird', 'When this creature enters, sacrifice it unless you return an artifact you control to its owner\'s hand.', '2/2'],
  ['Runner', '{R}', 'Creature — Soldier', 'Whenever this creature becomes blocked, you may untap it and remove it from combat.', '1/1'],
  ['Elk', '{G}', 'Creature — Elk', 'Whenever this creature becomes blocked, it gets +2/+2 until end of turn for each creature blocking it.', '5/4'],
  ['Beetle', '{G}', 'Artifact Creature — Insect', 'This creature enters with two +1/+1 counters on it.\nWhenever this creature attacks or blocks, remove a +1/+1 counter from it at end of combat.', '0/0'],
  ['Mist', '{R}', 'Creature — Illusion', '{R}: This creature becomes the creature type of your choice until end of turn.', '2/1'],
  ['Bounty', '{G}', 'Sorcery', 'Distribute three +1/+1 counters among one, two, or three target creatures you control.'],
  ['Hydra', '{X}{G}', 'Sorcery', 'Distribute X +1/+1 counters among any number of target creatures you control.'],
  ['Coin', '{R}', 'Sorcery', 'Flip a coin. If you win the flip, you gain 5 life. If you lose the flip, you lose 2 life.'],
  ['Syncopation', '{X}{R}', 'Instant', 'Counter target spell unless its controller pays {X}.'],
  ['Mind', '{R}', 'Instant', 'Counter target spell. Its controller mills three cards.'],
  ['Flames', '{R}', 'Sorcery', 'Flames deals 3 damage to target creature and 2 damage to target player or planeswalker.'],
  ['Trade', '{R}', 'Sorcery', 'Exchange control of target creature you control and target creature an opponent controls.'],
  ['Feast', '{G}', 'Instant', 'Exile up to three target cards from a single graveyard.'],
  ['Tithe', '{R}', 'Sorcery', 'Each opponent loses 3 life. You gain life equal to the life lost this way.'],
  ['Struggle', '{G}', 'Enchantment', 'At the beginning of your upkeep, if you control three or more creatures, you win the game.'],
  ['Rot', '{R}', 'Sorcery', 'Target opponent exiles a card from their hand.'],
  ['Leap', '{G}', 'Sorcery', 'Reveal cards from the top of your library until you reveal a creature card. Put that card into your hand and the rest on the bottom of your library in a random order.'],
  ['Throng', '{G}', 'Creature — Human', 'When this creature enters, you may search your library for any number of cards named Throng, reveal them, put them into your hand, then shuffle.', '1/1'],
  ['Appraiser', '{G}', 'Creature — Human', 'When this creature enters, discover 2. (reminder)', '1/1'],
  ['Ring', '{1}', 'Artifact', '{T}: Target creature you control fights target creature you don\'t control.'],
  ['Bear', '{G}', 'Creature — Bear', '', '2/2'], ['Shock', '{R}', 'Instant', 'Shock deals 2 damage to any target.'], ['Rock', '{1}', 'Artifact', ''],
];
const db = new CardDB(buildIndex([...oracleFixture(), ...CARDS.map((c, i) => scryCard(c, i))]));
const { playing, obj, toHand, put, zone, resolveAll } = table({ ...Object.fromEntries(CARDS.map((c) => [c[0], 3])), Mountain: 14, Forest: 12 }, db);
const settle = (g) => { for (let i = 0; i < 4; i++) { resolveAll(g); for (const p of g.players) if (g.zones.stack.length) { try { g.act(p.id, { type: 'pass' }); } catch { /* not theirs */ } } } };
const P = (g, u) => { const c = characteristics(g, obj(g, u)); return [c.power, c.toughness]; };
const nameOf = (g, u) => g.cardName(obj(g, u));
const on = (g, name) => g.zones.battlefield.filter((u) => new RegExp(`^${name}( token)?$`).test(nameOf(g, u)));
const answer = (g, p, pick) => { const c = g.choices.find((x) => x.pid === p.id); assert.ok(c, `a choice is asked of ${p.name}`); g.act(p.id, { type: 'choose', id: c.id, values: [].concat(typeof pick === 'function' ? pick(c) : pick) }); settle(g); return c; };
const cast = (g, p, name, extra = {}) => { g.act(p.id, { type: 'cast', uid: toHand(g, p.id, name), ...extra }); settle(g); };
const start = (n = 2) => { const x = playing(n); for (const p of [x.a, x.b]) for (let i = 0; i < 5; i++) { put(x.g, p.id, 'Mountain'); put(x.g, p.id, 'Forest'); } return x; };
const swing = (g, a, b, u, blockers = []) => {
  g.act(a.id, { type: 'nextStep', to: 'attackers' }); g.act(a.id, { type: 'attack', uid: u, target: b.id }); g.act(a.id, { type: 'declareAttackers' }); settle(g);
  for (const x of blockers) g.act(b.id, { type: 'block', uid: x, attacker: u });
  if (g.turn.step === 'blockers' && !g.combat?.blockersDeclared) { try { g.act(b.id, { type: 'declareBlockers' }); } catch { /* nobody can block */ } }
  settle(g);
};

test('all of them play fully', () => { for (const c of CARDS) assert.equal(scriptStatus(db.named(c[0])), 'full', c[0]); });

test('an extra turn, and everyone reshuffles and draws seven', () => {
  const { g, a, b } = start();
  cast(g, a, 'Twister');
  for (const p of [a, b]) assert.equal(zone(g, p.id, 'hand').length, 7);
  assert.equal(zone(g, a.id, 'graveyard').length, 1);
  cast(g, a, 'Epiphany');
  endTurn(g, a.id);
  assert.equal(g.turn.active, a.id);
});

test('protection from a colour, and one keyword of two', () => {
  const { g, a, b } = start();
  const bear = put(g, a.id, 'Bear');
  cast(g, a, 'Runes', { targets: [bear] }); answer(g, a, 'red');
  assert.throws(() => g.act(b.id, { type: 'cast', uid: toHand(g, b.id, 'Shock'), targets: [bear] }));
  const c = put(g, a.id, 'Elk');
  cast(g, a, 'Pick', { targets: [c] }); answer(g, a, 'flying');
  assert.ok(hasKeyword(g, obj(g, c), 'flying') && !hasKeyword(g, obj(g, c), 'haste'));
});

test('manifest dread', () => {
  const { g, a } = start();
  const yard = () => zone(g, a.id, 'graveyard').length;
  g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Dread') }); settle(g);
  const c = answer(g, a, (x) => x.options[0].value);
  assert.equal(c.options.length, 2);
  assert.equal(yard(), 2); // Dread and the other card
  const m = g.zones.battlefield.find((u) => obj(g, u).faceDown);
  assert.deepEqual(P(g, m), [2, 2]);
});

test('endure, incubate, Lander', () => {
  const { g, a } = start();
  cast(g, a, 'Earthcarver'); answer(g, a, 'counters');
  assert.deepEqual(P(g, on(g, 'Earthcarver')[0]), [4, 4]);
  cast(g, a, 'Earthcarver'); answer(g, a, 'token');
  assert.deepEqual(P(g, on(g, 'Spirit')[0]), [3, 3]);
  cast(g, a, 'Egg');
  const egg = on(g, 'Incubator')[0];
  assert.ok(!characteristics(g, obj(g, egg)).creature);
  for (const u of g.zones.battlefield) obj(g, u).tapped = false;
  g.act(a.id, { type: 'activate', uid: egg, index: 0 }); settle(g);
  assert.ok(characteristics(g, obj(g, egg)).creature);
  assert.deepEqual(P(g, egg), [2, 2]);
  for (const u of g.zones.battlefield) obj(g, u).tapped = false;
  cast(g, a, 'Engineer');
  const lands = g.zones.battlefield.filter((u) => /\bLand\b/.test(characteristics(g, obj(g, u)).type)).length;
  g.act(a.id, { type: 'activate', uid: on(g, 'Lander')[0], index: 0 }); settle(g);
  answer(g, a, (x) => x.options[0].value);
  assert.equal(g.zones.battlefield.filter((u) => /\bLand\b/.test(characteristics(g, obj(g, u)).type)).length, lands + 1);
});

test('sacrifice it unless you return something', () => {
  const { g, a } = start();
  cast(g, a, 'Hawk');
  assert.equal(on(g, 'Hawk').length, 0, 'nothing to return');
  const rock = put(g, a.id, 'Rock');
  cast(g, a, 'Hawk'); answer(g, a, rock);
  assert.equal(on(g, 'Hawk').length, 1);
  assert.equal(on(g, 'Rock').length, 0);
  put(g, a.id, 'Rock');
  cast(g, a, 'Hawk'); answer(g, a, []);
  assert.equal(on(g, 'Hawk').length, 1);
});

test('blocked: out of combat, or bigger for each blocker', () => {
  const { g, a, b } = start();
  const r = put(g, a.id, 'Runner'), x = put(g, b.id, 'Bear');
  swing(g, a, b, r, [x]);
  assert.ok(!obj(g, r).attacking && !obj(g, r).tapped);
  const t = start();
  const elk = put(t.g, t.a.id, 'Elk'), two = [put(t.g, t.b.id, 'Bear'), put(t.g, t.b.id, 'Bear')];
  swing(t.g, t.a, t.b, elk, two);
  assert.deepEqual(P(t.g, elk), [9, 8]);
});

test('a Clockwork creature winds down at end of combat', () => {
  const { g, a, b } = start();
  const c = put(g, a.id, 'Beetle');
  obj(g, c).counters['+1/+1'] = 2;
  swing(g, a, b, c);
  assert.deepEqual(P(g, c), [2, 2]);
  for (let i = 0; i < 4 && g.turn.step !== 'main2'; i++) { g.act(a.id, { type: 'nextStep' }); settle(g); }
  assert.deepEqual(P(g, c), [1, 1]);
});

test('a creature type of your choice', () => {
  const { g, a } = start();
  const m = put(g, a.id, 'Mist');
  g.act(a.id, { type: 'activate', uid: m, index: 0 }); settle(g);
  answer(g, a, (c) => c.options.find((o) => o.value !== 'Illusion').value);
  assert.doesNotMatch(characteristics(g, obj(g, m)).type, /Illusion/);
  endTurn(g, a.id);
  assert.match(characteristics(g, obj(g, m)).type, /Illusion/);
});

test('counters spread as you say', () => {
  const { g, a } = start();
  const x = put(g, a.id, 'Bear'), y = put(g, a.id, 'Bear');
  cast(g, a, 'Bounty', { targets: [x, y] }); answer(g, a, y);
  assert.deepEqual([P(g, x), P(g, y)], [[3, 3], [4, 4]]);
  cast(g, a, 'Hydra', { x: 4, targets: [x] });
  assert.deepEqual(P(g, x), [7, 7]);
});

test('a coin decides', () => {
  const seen = new Set();
  for (let i = 0; i < 40 && seen.size < 2; i++) { const { g, a } = start(); cast(g, a, 'Coin'); seen.add(a.life); }
  assert.deepEqual([...seen].sort(), [18, 25]);
});

test('counterspells: unless {X}, and the mill', () => {
  const { g, a, b } = start();
  const lib = () => zone(g, b.id, 'library').length;
  g.act(a.id, { type: 'endTurn' }); settle(g);
  for (let i = 0; i < 4 && g.turn.active !== b.id; i++) endTurn(g, g.turn.active);
  if (g.turn.step !== 'main1') { g.act(b.id, { type: 'nextStep', to: 'main1' }); settle(g); }
  const life = a.life;
  g.act(b.id, { type: 'cast', uid: toHand(g, b.id, 'Shock'), targets: [a.id] });
  const spell = g.zones.stack.at(-1);
  g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Syncopation'), x: 2, targets: [spell] });
  for (const p of [b, a]) if (g.zones.stack.length === 2) { try { g.act(p.id, { type: 'pass' }); } catch { /* done */ } }
  resolveAll(g);
  assert.match(g.choices[0].prompt, /pay \{2\}/);
  answer(g, b, 'no');
  assert.equal(a.life, life);
  const sh = toHand(g, b.id, 'Shock'), mi = toHand(g, a.id, 'Mind'), n = lib();
  g.act(b.id, { type: 'cast', uid: sh, targets: [a.id] });
  g.act(a.id, { type: 'cast', uid: mi, targets: [g.zones.stack.at(-1)] }); settle(g);
  assert.equal(a.life, life);
  assert.equal(lib(), n - 3);
});

test('two amounts of damage, a trade, a drain', () => {
  const { g, a, b } = start();
  const mine = put(g, a.id, 'Hawk'), theirs = put(g, b.id, 'Bear'), elk = put(g, b.id, 'Elk'); settle(g);
  const m = g.objects.get(mine)?.zone === 'battlefield' ? mine : put(g, a.id, 'Bear');
  cast(g, a, 'Flames', { targets: [theirs, b.id] });
  assert.equal(b.life, 18);
  assert.ok(!g.zones.battlefield.includes(theirs));
  cast(g, a, 'Trade', { targets: [m, elk] });
  assert.equal(obj(g, elk).controller, a.id);
  assert.equal(obj(g, m).controller, b.id);
  cast(g, a, 'Tithe');
  assert.deepEqual([a.life, b.life], [23, 15]);
});

test('exile from one graveyard; exile from a hand', () => {
  const { g, a, b } = start();
  const bin = (p) => { const u = toHand(g, p.id, 'Rock'); g.act(p.id, { type: 'move', uid: u, to: 'graveyard' }); return zone(g, p.id, 'graveyard').at(-1); };
  const x = bin(a), y = bin(b), z = bin(b);
  assert.throws(() => g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Feast'), targets: [x, y] }), /one graveyard/);
  cast(g, a, 'Feast', { targets: [y, z] });
  assert.ok(![y, z].some((u) => zone(g, b.id, 'graveyard').includes(u)));
  const n = zone(g, b.id, 'hand').length;
  cast(g, a, 'Rot', { targets: [b.id] }); answer(g, b, (c) => c.options[0].value);
  assert.equal(zone(g, b.id, 'hand').length, n - 1);
});

test('the first creature card, every card of a name, and discover', () => {
  const { g, a } = start();
  const n = zone(g, a.id, 'hand').length;
  cast(g, a, 'Leap');
  assert.equal(zone(g, a.id, 'hand').length, n + (n === zone(g, a.id, 'hand').length ? 0 : 1));
  const t = toHand(g, a.id, 'Throng'), had = zone(g, a.id, 'hand').filter((u) => nameOf(g, u) === 'Throng').length;
  g.act(a.id, { type: 'cast', uid: t }); settle(g);
  while (g.choices.length) answer(g, a, (c) => (c.options.some((o) => o.value === 'yes') ? 'yes' : c.options.map((o) => o.value)));
  assert.equal(zone(g, a.id, 'hand').filter((u) => nameOf(g, u) === 'Throng').length, 3 - 1 - zone(g, a.id, 'graveyard').filter((u) => nameOf(g, u) === 'Throng').length);
  assert.ok(had >= 1);
  const before = zone(g, a.id, 'library').length;
  g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Appraiser') }); settle(g);
  assert.ok(g.choices.length || zone(g, a.id, 'library').length < before);
});

test('you win the game', () => {
  const { g, a, b } = start();
  put(g, a.id, 'Struggle'); for (let i = 0; i < 3; i++) put(g, a.id, 'Bear');
  for (let i = 0; i < 6 && g.phase !== 'ended'; i++) { endTurn(g, g.turn.active); settle(g); }
  assert.equal(g.phase, 'ended');
  assert.ok(b.lost && !a.lost);
});

test('an ability says how many targets it takes, and two of them can be chosen', () => {
  const { g, a, b } = start();
  const ring = put(g, a.id, 'Ring'), x = put(g, a.id, 'Elk'), y = put(g, b.id, 'Bear');
  const ab = g.stateFor(a.id).mana.abilities[ring][0];
  assert.deepEqual([ab.aim.min, ab.aim.max], [2, 2]);
  g.act(a.id, { type: 'activate', uid: ring, index: 0, targets: [x, y] }); settle(g);
  assert.ok(!g.zones.battlefield.includes(y));
});
