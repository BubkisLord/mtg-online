// Bestow, speed, cumulative upkeep, enlist, transmute, dredge, squad, replicate, casualty, conspire, backup, split second and learn
// (cards/keywords.js, cards/drafter-keywords.js, game/effects-keywords.js), played on a table.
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
  ['Satyr', '{G}', 'Enchantment Creature — Satyr', 'Flash\nBestow {1}{G} (reminder)\nEnchanted creature gets +4/+2.', '4/2', ['Flash', 'Bestow']],
  ['Racer', '{R}', 'Creature — Human Pilot', 'Start your engines! (reminder)\nMax speed — This creature gets +2/+0 and has haste.', '1/1', ['Start your engines!']],
  ['Hellkite', '{R}', 'Creature — Dragon', 'Flying\nCumulative upkeep {R}', '5/5', ['Flying', 'Cumulative upkeep']],
  ['Leech', '{R}', 'Creature — Horror', 'Cumulative upkeep—Pay 1 life.', '3/3', ['Cumulative upkeep']],
  ['Knight', '{R}', 'Creature — Human Knight', 'Enlist (reminder)', '2/2', ['Enlist']],
  ['Muddle', '{1}{R}', 'Instant', 'Muddle deals 1 damage to any target.\nTransmute {1}{R} (reminder)', null, ['Transmute']],
  ['Moss', '{G}', 'Creature — Plant', 'Dredge 3 (reminder)', '3/3', ['Dredge', 'Mill']],
  ['Brigade', '{G}', 'Creature — Elf', 'Squad {G} (reminder)\nOther Elves you control get +1/+1.', '1/1', ['Squad']],
  ['Spree', '{R}', 'Sorcery', 'Replicate {R} (reminder)\nDestroy target artifact.', null, ['Replicate']],
  ['Chat', '{R}', 'Sorcery', 'Casualty 2 (reminder)\nChat deals 2 damage to any target.', null, ['Casualty']],
  ['Trail', '{R}', 'Sorcery', 'Trail deals 3 damage to any target.\nConspire (reminder)', null, ['Conspire']],
  ['Trainer', '{R}', 'Creature — Human', 'Backup 1 (reminder)\nFirst strike\nWhenever this creature attacks, you gain 2 life.', '1/1', ['Backup', 'First strike']],
  ['Grip', '{R}', 'Instant', 'Split second (reminder)\nGrip deals 2 damage to any target.', null, ['Split second']],
  ['Quiz', '{R}', 'Sorcery', 'Learn. (reminder)', null, ['Learn']],
  ['Bolt', '{R}', 'Instant', 'Bolt deals 3 damage to any target.'], ['Bear', '{G}', 'Creature — Bear', '', '2/2'], ['Rock', '{1}', 'Artifact', ''], ['Pinger', '{R}', 'Creature — Human', '{T}: Pinger deals 1 damage to any target.', '1/1'],
];
const db = new CardDB(buildIndex([...oracleFixture(), ...CARDS.map((c, i) => scryCard(c, i))]));
const { playing, obj, toHand, put, zone, resolveAll } = table({ ...Object.fromEntries(CARDS.map((c) => [c[0], 3])), Mountain: 14, Forest: 12 }, db);
const settle = (g) => { for (let i = 0; i < 4; i++) { resolveAll(g); for (const p of g.players) if (g.zones.stack.length) { try { g.act(p.id, { type: 'pass' }); } catch { /* not theirs */ } } } };
const P = (g, u) => { const c = characteristics(g, obj(g, u)); return [c.power, c.toughness]; };
const nameOf = (g, u) => g.card(obj(g, u).card)?.name;
const on = (g, name) => g.zones.battlefield.filter((u) => nameOf(g, u) === name);
const cast = (g, p, name, extra = {}) => { g.act(p.id, { type: 'cast', uid: extra.uid || toHand(g, p.id, name), ...extra }); settle(g); };
const answer = (g, p, pick) => { const c = g.choices.find((x) => x.pid === p.id); assert.ok(c, `a choice is asked of ${p.name}`); g.act(p.id, { type: 'choose', id: c.id, values: [].concat(typeof pick === 'function' ? pick(c) : pick) }); settle(g); return c; };
const start = (n = 2, reds = 5, greens = 4) => { const x = playing(n); for (let i = 0; i < reds; i++) put(x.g, x.a.id, 'Mountain'); for (let i = 0; i < greens; i++) put(x.g, x.a.id, 'Forest'); return x; };
const swing = (g, a, b, uids) => { g.act(a.id, { type: 'nextStep', to: 'attackers' }); for (const u of uids) g.act(a.id, { type: 'attack', uid: u, target: b.id }); g.act(a.id, { type: 'declareAttackers' }); settle(g); };
const bin = (g, p, name) => { g.act(p.id, { type: 'move', uid: toHand(g, p.id, name), to: 'graveyard' }); return zone(g, p.id, 'graveyard').at(-1); };
const nextTurnOf = (g, p) => { const n = g.turn.number; for (let i = 0; i < 6 && !(g.turn.active === p.id && g.turn.number > n) && !g.choices.length; i++) { endTurn(g, g.turn.active); settle(g); } };

test('all of them play fully', () => { for (const c of CARDS) assert.equal(scriptStatus(db.named(c[0])), 'full', c[0]); });

test('bestow: an Aura, then a creature once its host is gone', () => {
  const { g, a } = start();
  const bear = put(g, a.id, 'Bear');
  cast(g, a, 'Satyr', { alt: 'bestow', targets: [bear] });
  const s = on(g, 'Satyr')[0];
  assert.deepEqual(P(g, bear), [6, 4]);
  assert.equal(obj(g, s).attachedTo, bear);
  assert.ok(!characteristics(g, obj(g, s)).creature);
  assert.match(characteristics(g, obj(g, s)).type, /^Enchantment — Aura$/);
  assert.throws(() => { g.act(a.id, { type: 'nextStep', to: 'attackers' }); g.act(a.id, { type: 'attack', uid: s, target: g.players[1].id }); });
  g.act(a.id, { type: 'move', uid: bear, to: 'graveyard' }); settle(g);
  assert.ok(g.zones.battlefield.includes(s));
  assert.deepEqual(P(g, s), [4, 2]);
  assert.ok(!obj(g, s).attachedTo);
});

test('bestow: with its target gone it resolves as a creature; cast normally it is one', () => {
  const { g, a } = start();
  const bear = put(g, a.id, 'Bear');
  g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Satyr'), alt: 'bestow', targets: [bear] });
  g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Bolt'), targets: [bear] }); settle(g);
  assert.equal(on(g, 'Bear').length, 0);
  assert.deepEqual(P(g, on(g, 'Satyr')[0]), [4, 2]);
  cast(g, a, 'Satyr');
  assert.ok(on(g, 'Satyr').every((u) => characteristics(g, obj(g, u)).creature));
});

test('speed: starts at 1, once a turn when an opponent loses life on yours, and 4 is max', () => {
  const { g, a, b } = start();
  const r = put(g, a.id, 'Racer'); settle(g);
  assert.equal(a.speed, 1);
  assert.equal(g.stateFor(b.id).players.find((p) => p.id === a.id).speed, 1);
  cast(g, a, 'Bolt', { targets: [b.id] }); cast(g, a, 'Bolt', { targets: [b.id] });
  assert.equal(a.speed, 2);
  assert.deepEqual(P(g, r), [1, 1]);
  a.speed = 3; nextTurnOf(g, a);
  assert.equal(a.speed, 3);
  b.life -= 1; settle(g); g.act(a.id, { type: 'life', pid: b.id, delta: -1 }); settle(g);
  assert.equal(a.speed, 4);
  assert.deepEqual(P(g, r), [3, 1]);
  assert.ok(hasKeyword(g, obj(g, r), 'haste'));
});

test('cumulative upkeep: the cost grows, and unpaid it is sacrificed', () => {
  const { g, a } = start();
  const h = put(g, a.id, 'Hellkite');
  nextTurnOf(g, a);
  answer(g, a, 'pay');
  assert.equal(obj(g, h).counters.age, 1);
  nextTurnOf(g, a);
  assert.match(g.choices[0].prompt, /\{R\}\{R\}/);
  answer(g, a, 'no');
  assert.equal(on(g, 'Hellkite').length, 0);
  put(g, a.id, 'Leech');
  nextTurnOf(g, a);
  const life = a.life;
  answer(g, a, 'pay');
  assert.equal(a.life, life - 1);
});

test('enlist taps a creature at home for its power', () => {
  const { g, a, b } = start();
  const k = put(g, a.id, 'Knight'), bear = put(g, a.id, 'Bear');
  swing(g, a, b, [k]);
  answer(g, a, bear);
  assert.ok(obj(g, bear).tapped);
  assert.deepEqual(P(g, k), [4, 2]);
});

test('transmute finds a card with the same mana value', () => {
  const { g, a } = start();
  const m = toHand(g, a.id, 'Muddle');
  g.act(a.id, { type: 'activate', uid: m, index: 0 }); settle(g);
  const c = g.choices.find((x) => x.pid === a.id);
  assert.ok(c.options.filter((o) => g.objects.has(o.value)).every((o) => nameOf(g, o.value) === 'Muddle' || db.named(nameOf(g, o.value)).mv === 2));
  assert.ok(zone(g, a.id, 'graveyard').some((u) => nameOf(g, u) === 'Muddle'));
});

test('dredge replaces the next draw, once', () => {
  const { g, a } = start();
  const m = bin(g, a, 'Moss'), lib = zone(g, a.id, 'library').length, hand = zone(g, a.id, 'hand').length;
  g.act(a.id, { type: 'activate', uid: m, index: 0 }); settle(g);
  assert.throws(() => g.act(a.id, { type: 'activate', uid: m, index: 0 }));
  g.act(a.id, { type: 'draw', n: 2 }); settle(g);
  assert.equal(zone(g, a.id, 'library').length, lib - 4);
  assert.equal(zone(g, a.id, 'hand').length, hand + 2);
  assert.ok(zone(g, a.id, 'hand').some((u) => nameOf(g, u) === 'Moss'));
});

test('squad: a copy for each time it was paid', () => {
  const { g, a } = start();
  cast(g, a, 'Brigade', { kicked: 2 });
  const all = g.zones.battlefield.filter((u) => /Elf/.test(characteristics(g, obj(g, u)).type));
  assert.equal(all.length, 3);
  assert.deepEqual(all.map((u) => P(g, u)), [[3, 3], [3, 3], [3, 3]]);
});

test('replicate copies the spell, each with its own target', () => {
  const { g, a, b } = start();
  const rocks = [put(g, b.id, 'Rock'), put(g, b.id, 'Rock'), put(g, b.id, 'Rock')];
  g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Spree'), targets: [rocks[0]], kicked: 2 });
  answer(g, a, rocks[1]); answer(g, a, rocks[2]);
  assert.equal(on(g, 'Rock').length, 0);
});

test('casualty and conspire copy for a price', () => {
  const { g, a, b } = start();
  const small = put(g, a.id, 'Pinger'), bear = put(g, a.id, 'Bear');
  cast(g, a, 'Chat', { targets: [b.id] });
  const c = answer(g, a, bear);
  assert.ok(!c.options.some((o) => o.value === small), 'power 1 is too little');
  answer(g, a, b.id);
  assert.equal(b.life, 16);
  assert.equal(on(g, 'Bear').length, 0);
  const two = [small, put(g, a.id, 'Knight')];
  cast(g, a, 'Trail', { targets: [b.id] });
  answer(g, a, 'yes'); answer(g, a, two); answer(g, a, b.id);
  assert.equal(b.life, 10);
  assert.ok(two.every((u) => obj(g, u).tapped));
});

test('backup lends its abilities for the turn', () => {
  const { g, a, b } = start();
  const bear = put(g, a.id, 'Bear');
  cast(g, a, 'Trainer');
  answer(g, a, bear);
  assert.deepEqual(P(g, bear), [3, 3]);
  assert.ok(hasKeyword(g, obj(g, bear), 'first strike'));
  const life = a.life;
  swing(g, a, b, [bear]);
  assert.equal(a.life, life + 2);
  nextTurnOf(g, a);
  assert.ok(!hasKeyword(g, obj(g, bear), 'first strike'));
  assert.deepEqual(P(g, bear), [3, 3]);
});

test('split second: no answers while it waits', () => {
  const { g, a, b } = start();
  const ping = put(g, b.id, 'Pinger'); put(g, b.id, 'Mountain');
  const bolt = toHand(g, b.id, 'Bolt');
  g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Grip'), targets: [b.id] });
  assert.throws(() => g.act(b.id, { type: 'cast', uid: bolt, targets: [a.id] }), /split second/);
  assert.throws(() => g.act(b.id, { type: 'activate', uid: ping, index: 0, targets: [a.id] }), /split second/);
  settle(g);
  assert.equal(b.life, 18);
  g.act(b.id, { type: 'cast', uid: bolt, targets: [a.id] }); settle(g);
  assert.equal(a.life, 17);
});

test('learn: discard to draw', () => {
  const { g, a } = start();
  cast(g, a, 'Quiz');
  const n = zone(g, a.id, 'hand').length;
  answer(g, a, 'discard');
  answer(g, a, (c) => c.options[0].value);
  assert.equal(zone(g, a.id, 'hand').length, n);
  a.lessons = [db.named('Bolt').id];
  cast(g, a, 'Quiz');
  answer(g, a, (c) => c.options.find((o) => o.value.startsWith('L:')).value);
  assert.ok(zone(g, a.id, 'hand').some((u) => nameOf(g, u) === 'Bolt'));
  assert.equal(a.lessons.length, 0);
});
