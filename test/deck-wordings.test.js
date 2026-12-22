// The wordings of cards/drafter-decks.js, played: searches, random discards and returns, X/X tokens, "deals N instead if",
// counters off a target, stun counters, effects until your next turn, "except for".
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { oracleFixture, scryCard } from './helpers.js';
import { buildIndex } from '../server/scryfall/index.js';
import { CardDB } from '../server/scryfall/cards.js';
import { characteristics } from '../server/game/layers.js';
import { scriptStatus } from '../server/cards/status.js';

const CARDS = [
  ['Kura Test', '{R}', 'Creature — Dragon', 'When this creature enters, create an X/X green Spirit creature token, where X is the number of lands you control.', '1/1'],
  ['Mold Test', '{X}{R}', 'Sorcery', 'Create an X/X green Ooze creature token.'],
  ['Seek Goblin', '{R}', 'Sorcery', 'Search your library for a Goblin card, reveal that card, put it into your hand, then shuffle.'],
  ['Seek Big', '{R}', 'Sorcery', 'Search your library for a creature card with power 5 or greater, reveal it, put it into your hand, then shuffle.'],
  ['Mind Test', '{X}{R}', 'Sorcery', 'Target player discards X cards at random.'],
  ['Random Test', '{R}', 'Sorcery', 'Return a creature card at random from your graveyard to your hand.'],
  ['Burn Test', '{R}', 'Instant', 'Burn Test deals 2 damage to any target. If you control a Goblin, it deals 4 damage instead.'],
  ['Draw Test', '{R}', 'Sorcery', 'Draw a card. If you control a Goblin, draw three cards instead.'],
  ['Betrayal Test', '{R}', 'Sorcery', 'Remove up to five counters from target artifact, creature, planeswalker, or opponent.'],
  ['Freeze Test', '{R}', 'Sorcery', 'Tap all creatures your opponents control, then put a stun counter on each of those creatures.'],
  ['Shrink Test', '{R}', 'Instant', 'Target creature gets -3/-0 until your next turn.'],
  ['Tide Test', '{R}', 'Sorcery', "Return all creatures to their owners' hands except for Goblins and Dragons."],
  ['Gobbo Test', '{R}', 'Creature — Goblin', '', '1/1'],
  ['Shifter Test', '{R}', 'Creature — Shapeshifter', 'Changeling (This card is every creature type.)', '1/1', ['Changeling']],
  ['Huge Test', '{R}', 'Creature — Wurm', '', '6/6'],
];
const db = new CardDB(buildIndex([...oracleFixture(), ...CARDS.map((c, i) => scryCard(c.length > 4 ? c : [...c, null], i))]));
const { playing, obj, lands, toHand, put, zone, resolveAll } = table({ ...Object.fromEntries(CARDS.map((c) => [c[0], 2])), 'Grizzly Bears': 6, Mountain: 24 }, db);
const settle = (g) => { for (let i = 0; i < 4; i++) { resolveAll(g); for (const p of g.players) if (g.zones.stack.length) { try { g.act(p.id, { type: 'pass' }); } catch { /* not theirs */ } } } };
const P = (g, u) => { const c = characteristics(g, obj(g, u)); return [c.power, c.toughness]; };
const cast = (g, p, name, extra = {}) => { g.act(p.id, { type: 'cast', uid: toHand(g, p.id, name), ...extra }); settle(g); };
const tokens = (g) => g.zones.battlefield.filter((u) => obj(g, u).token);
const names = (g, us) => us.map((u) => g.card(obj(g, u).card)?.name);
const answer = (g, p, pick) => { const c = g.choices.find((x) => x.pid === p.id); assert.ok(c, 'a choice is asked'); g.act(p.id, { type: 'choose', id: c.id, values: pick(c) }); settle(g); return c; };
const start = (n = 4) => { const x = playing(2); lands(x.g, x.a.id, ...Array(n).fill('Mountain')); return x; };

test('all of them play fully', () => { for (const c of CARDS) assert.equal(scriptStatus(db.named(c[0])), 'full', c[0]); });

test('an X/X token is one token of that size', () => {
  const { g, a } = start(4);
  cast(g, a, 'Kura Test');
  assert.deepEqual(tokens(g).map((u) => P(g, u)), [[4, 4]]);
  cast(g, a, 'Mold Test', { x: 2 });
  assert.deepEqual(tokens(g).map((u) => P(g, u)), [[4, 4], [2, 2]]);
});

test('searches take only what they name; a changeling is every creature type', () => {
  const { g, a } = start(4);
  // whatever was drawn goes back: both copies of one can be in the opening hand
  for (const u of [...zone(g, a.id, 'hand')]) if (/^(Gobbo|Shifter|Huge) Test$/.test(names(g, [u])[0])) g.act(a.id, { type: 'move', uid: u, to: 'library', index: 0 });
  cast(g, a, 'Seek Goblin');
  const c = g.choices.find((x) => x.pid === a.id);
  const found = new Set(names(g, c.options.map((o) => o.value).filter((v) => g.objects.has(v))));
  assert.deepEqual([...found].sort(), ['Gobbo Test', 'Shifter Test']);
  answer(g, a, (x) => [x.options.find((o) => g.objects.has(o.value)).value]);
  cast(g, a, 'Seek Big');
  const d = g.choices.find((x) => x.pid === a.id);
  assert.deepEqual([...new Set(names(g, d.options.map((o) => o.value).filter((v) => g.objects.has(v))))], ['Huge Test']);
});

test('a random discard: as many as X, and none for X = 0', () => {
  const { g, a, b } = start(6);
  const n = zone(g, b.id, 'hand').length;
  cast(g, a, 'Mind Test', { x: 0, targets: [b.id] });
  assert.equal(zone(g, b.id, 'hand').length, n);
  cast(g, a, 'Mind Test', { x: 2, targets: [b.id] });
  assert.equal(zone(g, b.id, 'hand').length, n - 2);
});

test('a random return picks only the named kind', () => {
  const { g, a } = start(4);
  g.act(a.id, { type: 'move', uid: toHand(g, a.id, 'Huge Test'), to: 'graveyard' });
  g.act(a.id, { type: 'move', uid: toHand(g, a.id, 'Tide Test'), to: 'graveyard' });
  cast(g, a, 'Random Test');
  assert.ok(names(g, zone(g, a.id, 'hand')).includes('Huge Test'));
  assert.ok(names(g, zone(g, a.id, 'graveyard')).includes('Tide Test'));
});

test('"deals 4 damage instead": one amount or the other, never both', () => {
  const { g, a, b } = start(4);
  const life = b.life;
  cast(g, a, 'Burn Test', { targets: [b.id] });
  assert.equal(b.life, life - 2);
  put(g, a.id, 'Gobbo Test');
  cast(g, a, 'Burn Test', { targets: [b.id] });
  assert.equal(b.life, life - 6);
});

test('counters come off a creature, or off a player', () => {
  const { g, a, b } = start(4);
  const u = put(g, b.id, 'Grizzly Bears');
  obj(g, u).counters['+1/+1'] = 3;
  cast(g, a, 'Betrayal Test', { targets: [u] });
  if (g.choices.some((x) => x.pid === a.id)) answer(g, a, (c) => c.options.map((o) => o.value));
  assert.deepEqual(P(g, u), [2, 2]);
  (b.counters ||= {}).energy = 4;
  cast(g, a, 'Betrayal Test', { targets: [b.id] });
  answer(g, a, (c) => c.options.map((o) => o.value));
  assert.equal(b.counters.energy || 0, 0);
});

test('stun counters go on everything it tapped', () => {
  const { g, a, b } = start(4);
  const u = put(g, b.id, 'Grizzly Bears'), mine = put(g, a.id, 'Grizzly Bears');
  cast(g, a, 'Freeze Test');
  assert.equal(obj(g, u).tapped, true); assert.equal(obj(g, u).counters.stun, 1);
  assert.ok(!obj(g, mine).tapped && !obj(g, mine).counters.stun);
});

test('-3/-0 until your next turn; "except for" leaves those alone', () => {
  const { g, a, b } = start(6);
  const u = put(g, b.id, 'Huge Test'), gob = put(g, b.id, 'Gobbo Test');
  cast(g, a, 'Shrink Test', { targets: [u] });
  assert.deepEqual(P(g, u), [3, 6]);
  cast(g, a, 'Tide Test');
  assert.ok(!g.zones.battlefield.includes(u)); assert.ok(g.zones.battlefield.includes(gob));
});

test('"… instead": the condition is read once, and one half happens', () => {
  const { g, a } = start(3);
  const n = () => zone(g, a.id, 'hand').length;
  const uid = toHand(g, a.id, 'Draw Test'), uid2 = toHand(g, a.id, 'Draw Test');
  let was = n(); g.act(a.id, { type: 'cast', uid }); settle(g);
  assert.equal(n(), was - 1 + 1);
  put(g, a.id, 'Gobbo Test');
  was = n(); g.act(a.id, { type: 'cast', uid: uid2 }); settle(g);
  assert.equal(n(), was - 1 + 3);
});
