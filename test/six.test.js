// The last six of the 1,000 most-played Commander cards (cards/scripts-six.js), against their real texts.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { widenTable } from './widen-table.js';
import { scriptStatus } from '../server/cards/status.js';
import { decide } from '../server/game/bot.js';
import { castableFor, manaAbilitiesOf, landPlayFrom, playableFromExile } from '../server/game/mana.js';

const REAL = [
  ["Opposition Agent","{2}{B}","Creature — Human Rogue","Flash\nYou control your opponents while they're searching their libraries.\nWhile an opponent is searching their library, they exile each card they find. You may play those cards for as long as they remain exiled, and you may spend mana as though it were mana of any color to cast them.","3/2",["Flash"]],
  ["Ashaya, Soul of the Wild","{3}{G}{G}","Legendary Creature — Elemental","Ashaya's power and toughness are each equal to the number of lands you control.\nNontoken creatures you control are Forest lands in addition to their other types. (They're still affected by summoning sickness.)","*/*",[]],
  ["Throne of Eldraine","{5}","Legendary Artifact","As Throne of Eldraine enters, choose a color.\n{T}: Add four mana of the chosen color. Spend this mana only to cast monocolored spells of that color.\n{3}, {T}: Draw two cards. Spend only mana of the chosen color to activate this ability.","",[]],
  ["Desperate Ritual","{1}{R}","Instant — Arcane","Add {R}{R}{R}.\nSplice onto Arcane {1}{R} (As you cast an Arcane spell, you may reveal this card from your hand and pay its splice cost. If you do, add this card's effects to that spell.)","",["Splice"]],
  ["Conduit of Worlds","{2}{G}{G}","Artifact","You may play lands from your graveyard.\n{T}: Choose target nonland permanent card in your graveyard. If you haven't cast a spell this turn, you may cast that card. If you do, you can't cast additional spells this turn. Activate only as a sorcery.","",[]],
  ["Innkeeper's Talent","{1}{G}","Enchantment — Class","(Gain the next level as a sorcery to add its ability.)\nAt the beginning of combat on your turn, put a +1/+1 counter on target creature you control.\n{G}: Level 2\nPermanents you control with counters on them have ward {1}.\n{3}{G}: Level 3\nIf you would put one or more counters on a permanent or player, put twice that many of each of those kinds of counters on that permanent or player instead.","",[]],
];
const { db, start, use, life, field, nextTurn, step, stops, pool } = widenTable(REAL, [
  ['Tutor', '{B}', 'Sorcery', 'Search your library for a card, put that card into your hand, then shuffle.'],
  ['Fetch', '{G}', 'Sorcery', 'Search your library for a basic land card, put it onto the battlefield tapped, then shuffle.'],
  ['Arc', '{R}', 'Instant — Arcane', 'Arc deals 1 damage to any target.'], ['Gold Spell', '{R}{G}', 'Sorcery', 'Draw a card.'],
  ['Breath', '{X}{R}', 'Instant', "This spell costs {2} less to cast if it targets a blue permanent.\nBreath deals X damage to target creature."],
  ['Mirror', '{2}', 'Artifact', ''], ['Sage', '{3}', 'Legendary Planeswalker — Sage', '+1: Draw a card.', '3'],
]);
const face = (x, p, u) => castableFor(x.g, p.id)[u]?.[0];
const act = (x, p, a) => { x.g.act(p.id, a); x.s(); };
const hand = (x, p) => x.mine(p, 'hand').length;
const inExile = (x, n) => x.g.zones.exile.find((u) => x.g.cardName(x.o(u)) === n);

test('all six run by themselves', () => { for (const [n] of REAL) assert.equal(scriptStatus(db.named(n)), 'full', n); });

test('Opposition Agent: their search is yours, and so is the card', () => {
  const x = start(['Opposition Agent', 'Tutor', 'Giant']);
  x.on(x.b, 'Opposition Agent');
  const giants = () => x.mine(x.a, 'hand').filter((v) => x.g.cardName(x.o(v)) === 'Giant').length, had = giants(); // some may be in the opening hand
  x.play(x.a, 'Tutor');
  const c = x.g.choices[0];
  assert.equal(c.pid, x.b.id);
  assert.ok(c.private);
  assert.ok(!JSON.stringify(x.g.stateFor(x.a.id).choices || []).includes('Giant'), 'the searcher isn\'t shown the question');
  x.say('Giant');
  const u = inExile(x, 'Giant');
  assert.equal(x.o(u).owner, x.a.id);
  assert.ok(playableFromExile(x.g, x.o(u), x.b.id) && !playableFromExile(x.g, x.o(u), x.a.id));
  assert.equal(giants(), had, 'the one found didn\'t reach their hand');
  nextTurn(x); step(x, 'main1');
  act(x, x.b, { type: 'cast', uid: u });
  assert.equal(field(x, x.b, 'Giant').length, 1);
});
test('Opposition Agent: a land they fetch is yours to play; your own searches are your own', () => {
  const x = start(['Opposition Agent', 'Fetch', 'Forest Test', 'Tutor']);
  x.on(x.b, 'Opposition Agent');
  x.play(x.a, 'Fetch'); x.say('Forest Test');
  assert.equal(field(x, x.a, 'Forest Test').length, 0);
  const u = inExile(x, 'Forest Test');
  nextTurn(x); step(x, 'main1');
  assert.equal(landPlayFrom(x.g, x.b.id, x.o(u)), 'exile');
  x.play(x.b, 'Tutor');
  assert.equal(x.g.choices[0].pid, x.b.id);
  x.say('Bear');
  assert.ok(x.mine(x.b, 'hand').some((v) => x.g.cardName(x.o(v)) === 'Bear'));
});
test('Ashaya: your nontoken creatures are Forests, counted for its size', () => {
  const x = start(['Ashaya, Soul of the Wild', 'Rock']);
  const bear = x.on(x.a, 'Bear'), theirs = x.on(x.b, 'Bear');
  const a = x.on(x.a, 'Ashaya, Soul of the Wild');
  assert.deepEqual([x.ch(a).power, x.ch(a).toughness], [10, 10], 'eight lands, the Bear and itself');
  assert.match(x.ch(bear).type, /Creature Land — Bear Forest/);
  assert.doesNotMatch(x.ch(theirs).type, /Land/);
  assert.deepEqual(manaAbilitiesOf(x.g, x.o(bear)).flatMap((m) => m.choices), [['G']]);
  x.o(bear).summoningSick = true;
  assert.ok(!x.g.stateFor(x.a.id).mana.sources?.some?.((s) => s.uid === bear), 'still summoning sick');
  x.o(bear).summoningSick = false;
  act(x, x.a, { type: 'tap', uid: bear, mana: 'G' });
  assert.deepEqual(pool(x, x.a), { G: 1 });
  x.o(a).controller = x.b.id;
  assert.doesNotMatch(x.ch(bear).type, /Land/);
  assert.match(x.ch(theirs).type, /Forest/);
});
test('Throne of Eldraine: four of the color, for spells of just that color', () => {
  const x = start(['Throne of Eldraine', 'Giant', 'Gold Spell', 'Mirror'], { lands: 0 });
  act(x, x.a, { type: 'move', uid: x.toHand(x.g, x.a.id, 'Throne of Eldraine'), to: 'battlefield', free: true, color: 'R' });
  const [t] = field(x, x.a, 'Throne of Eldraine');
  const red = x.toHand(x.g, x.a.id, 'Bear'), gold = x.toHand(x.g, x.a.id, 'Gold Spell'), rock = x.toHand(x.g, x.a.id, 'Mirror'), giant = x.toHand(x.g, x.a.id, 'Giant');
  assert.deepEqual([red, gold, rock, giant].map((u) => face(x, x.a, u).ok), [true, false, false, false]);
  x.put(x.g, x.a.id, 'Rainbow');
  assert.ok(face(x, x.a, giant).ok);
  // tapped by hand, the mana keeps its rule
  act(x, x.a, { type: 'tap', uid: t, mana: 'R' });
  assert.deepEqual(pool(x, x.a), { R: 4 });
  assert.deepEqual([face(x, x.a, rock).ok, face(x, x.a, giant).ok], [false, true]);
});
test('Throne of Eldraine: its cards cost mana of the chosen color', () => {
  const x = start(['Throne of Eldraine', 'Rock'], { lands: 2 });
  act(x, x.a, { type: 'move', uid: x.toHand(x.g, x.a.id, 'Throne of Eldraine'), to: 'battlefield', free: true, color: 'R' });
  const [t] = field(x, x.a, 'Throne of Eldraine');
  x.on(x.a, 'Rock');
  stops(x, () => use(x, x.a, t, /Draw two/), /Not enough mana/);
  x.put(x.g, x.a.id, 'Rainbow');
  const h = hand(x, x.a);
  use(x, x.a, t, /Draw two/);
  assert.equal(hand(x, x.a), h + 2);
});
test('Desperate Ritual: three red, and spliced onto an Arcane spell from hand', () => {
  const x = start(['Desperate Ritual', 'Arc'], { lands: 5 });
  x.play(x.a, 'Desperate Ritual');
  assert.deepEqual(pool(x, x.a), { R: 3 });
  const arc = x.toHand(x.g, x.a.id, 'Arc'), rit = x.toHand(x.g, x.a.id, 'Desperate Ritual'), bolt = x.toHand(x.g, x.a.id, 'Bolt');
  assert.deepEqual(face(x, x.a, arc).splice.find((s) => s.uid === rit), { uid: rit, name: 'Desperate Ritual', cost: '{1}{R}' });
  assert.equal(face(x, x.a, bolt).splice, undefined);
  stops(x, () => x.g.act(x.a.id, { type: 'cast', uid: arc, targets: [x.b.id], splice: [bolt] }), /can't be spliced/);
  const was = life(x, x.b);
  act(x, x.a, { type: 'cast', uid: arc, targets: [x.b.id], splice: [rit] });
  assert.equal(life(x, x.b), was - 1);
  assert.deepEqual(pool(x, x.a), { R: 3 }, 'three spent, three made');
  assert.equal(x.o(rit).zone, 'hand', 'it stays in hand');
});
test('Conduit of Worlds: lands from the graveyard, or one card if it is your only spell', () => {
  const x = start(['Conduit of Worlds', 'Rock']);
  const c = x.on(x.a, 'Conduit of Worlds'), dead = x.dead(x.a, 'Bear'), land = x.dead(x.a, 'Rainbow');
  assert.equal(landPlayFrom(x.g, x.a.id, x.o(land)), 'graveyard');
  assert.equal(face(x, x.a, dead), undefined);
  stops(x, () => use(x, x.a, c, /Choose target/, { targets: [land] }), /./);
  use(x, x.a, c, /Choose target/, { targets: [dead] });
  assert.ok(face(x, x.a, dead).ok && face(x, x.a, dead).now);
  act(x, x.a, { type: 'cast', uid: dead });
  assert.equal(field(x, x.a, 'Bear').length, 1);
  const rock = x.toHand(x.g, x.a.id, 'Rock');
  assert.equal(face(x, x.a, rock).now, false);
  stops(x, () => x.g.act(x.a.id, { type: 'cast', uid: rock }), /Conduit of Worlds/);
  nextTurn(x); nextTurn(x); step(x, 'main1');
  assert.ok(face(x, x.a, rock).now);
  const again = x.dead(x.a, 'Bear');
  use(x, x.a, c, /Choose target/, { targets: [again] });
  act(x, x.a, { type: 'cast', uid: rock });
  assert.equal(face(x, x.a, again), undefined, 'another spell came first');
});
test('Innkeeper\'s Talent: a counter each combat, then ward, then twice the counters', () => {
  const x = start(["Innkeeper's Talent", 'Bulk', 'Sage', 'Bolt'], { lands: 12 });
  const t = x.on(x.a, "Innkeeper's Talent"), bear = x.on(x.a, 'Bear'), other = x.on(x.a, 'Bear'), theirs = x.on(x.b, 'Bear');
  use(x, x.a, t, /Level 2/);
  assert.ok(!x.ch(bear).keywords.has('ward {1}'));
  x.play(x.a, 'Bulk', { targets: [bear] });
  assert.equal(x.plus(bear), 2);
  assert.ok(x.ch(bear).keywords.has('ward {1}') && !x.ch(other).keywords.has('ward {1}'));
  use(x, x.a, t, /Level 3/);
  x.play(x.a, 'Bulk', { targets: [theirs] });
  assert.equal(x.plus(theirs), 4, 'whoever controls it');
  x.on(x.a, 'Sage');
  assert.equal(x.o(field(x, x.a, 'Sage')[0]).counters.loyalty, 6);
  for (const u of x.mine(x.b, 'hand').slice()) x.g.act(x.b.id, { type: 'move', uid: u, to: 'library' });
  step(x, 'attackers');
  if (x.g.choices.length) x.say(bear);
  step(x, 'attackers');
  assert.equal(x.plus(bear), 4);
  // theirs aren't doubled
  nextTurn(x); step(x, 'main1');
  x.play(x.b, 'Bulk', { targets: [theirs] });
  assert.equal(x.plus(theirs), 6);
});
test('a bot pays X without a discount its target doesn\'t give', () => {
  const x = start(['Breath'], { lands: 4 });
  const foe = x.on(x.b, 'Bear');
  for (const u of x.mine(x.a, 'hand').slice()) x.g.act(x.a.id, { type: 'move', uid: u, to: 'library' });
  const u = x.toHand(x.g, x.a.id, 'Breath');
  const a = decide(x.g, x.a.id, () => 0);
  assert.equal(a.uid, u);
  assert.deepEqual([a.targets, a.x], [[foe], 3]);
  x.g.act(x.a.id, a);
});
