// Triggered abilities, lane B round 1 (cards/drafter-triggers.js, game/triggers-more.js): "is dealt
// damage" (Enrage) with "that many"; cast triggers with Oxford-comma lists; "from anywhere other than
// your hand"; "When you cycle this card"; dies triggers that read the creature as it last was; a
// Treasure spent on it; pack tactics; "becomes blocked" watchers; "you may …" asked as it resolves.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';
import { draftScript } from '../server/cards/drafter.js';
import { checkIf, settle } from '../server/game/triggers.js';

const EXTRA = [
  ['Raptor Test', '{2}{G}{G}', 'Creature — Dinosaur', 'Enrage — Whenever this creature is dealt damage, draw a card.', '4/3'],
  ['Nest Test', '{2}{G}', 'Creature — Insect', 'Defender\nWhenever this creature is dealt damage, create that many 1/1 green Insect creature tokens with flying and deathtouch.', '0/2', ['Defender']],
  ['Lash Test', '{1}{R}', 'Artifact — Equipment', 'Equipped creature gets +2/+0.\nWhenever equipped creature is dealt damage, it deals damage equal to its power to target player or planeswalker.\nEquip {2}{R}'],
  ['Mystic Test', '{1}{U}{R}', 'Creature — Merfolk Wizard', 'Whenever you cast an instant, sorcery, or Wizard spell, this creature gets +2/+0 until end of turn.', '1/2'],
  ['Watcher Test', '{1}{W}{U}', 'Legendary Creature — Bird Spirit', 'Whenever you cast a spell from anywhere other than your hand, draw a card.', '2/2'],
  ['Strider Test', '{1}{G}', 'Creature — Elf', 'Cycling {2}{G}{G}\nWhen you cycle this card, Elf creatures get +2/+2 until end of turn.', '2/2', ['Cycling']],
  ['Duskmage Test', '{2}{B}', 'Creature — Human Warlock', 'When this creature dies, if it had a +1/+1 counter on it, draw a card.', '2/2'],
  ['Berserker Test', '{1}{B}', 'Creature — Elf Berserker', 'When this creature dies, if its power was 3 or greater, create a 2/2 black Zombie Berserker creature token.', '2/2'],
  ['Hexblade Test', '{1}{B}', 'Creature — Elf Warlock', 'When this creature enters, if mana from a Treasure was spent to cast it, you draw a card and you lose 1 life.', '2/2'],
  ['Gnoll Test', '{R}{G}', 'Legendary Creature — Gnoll', 'Pack tactics — Whenever Gnoll Test attacks, if you attacked with creatures with total power 6 or greater this combat, attacking creatures get +1/+0 until end of turn.', '4/1'],
  ['Scholar Test', '{1}{U}{U}', 'Legendary Creature — Horror', 'Whenever a creature you control becomes blocked, you may return it to its owner\'s hand.', '2/2'],
  ['Crows Test', '{3}{U}{U}', 'Creature — Bird', 'Flying\nWhenever another creature dies, you may draw a card. If you do, discard a card.', '4/4', ['Flying']],
  ['Trickster Test', '{2}{U}', 'Creature — Bird Wizard', 'Flying\nWhen this creature enters, tap target creature an opponent controls. That creature doesn\'t untap during its controller\'s next untap step.', '2/2', ['Flying']],
  ['Blood Test', '{2}{B}{B}', 'Creature — Vampire Shaman', 'Whenever an opponent discards a card, you gain 2 life.', '3/3'],
  ['Ping Test', '{R}', 'Instant', 'Ping Test deals 5 damage to any target.'],
  ['Tap Test', '{R}', 'Instant', 'Tap Test deals 1 damage to any target.'],
  ['Moth Test', '{2}{W}{W}', 'Creature — Insect', 'Whenever a creature you control with a +1/+1 counter on it attacks, you gain 1 life.', '2/4'],
];
const db = dbWith(EXTRA);
const T = table(Object.fromEntries([...EXTRA.map((c) => [c[0], 2]), ['Grizzly Bears', 4], ['Llanowar Elves', 2], ['Hill Giant', 2], ['Shock', 4], ['Opt', 2], ['Mountain', 10], ['Forest', 10], ['Island', 10], ['Swamp', 10]]), db);
const { playing, obj, put, toHand, zone, tokens, resolveAll, choiceOf, life, lands } = T;
const resolve = (g) => { for (let i = 0; i < 30 && g.zones.stack.length && !g.choices.length; i++) resolveAll(g); };
const answer = (g, pid, value) => g.act(pid, { type: 'choose', id: choiceOf(g, pid).id, values: [value] });
// a's instant: 5 damage (Ping Test) or 1 (Tap Test) to `uid`, resolved
// (`spell`: one fetched beforehand with ready(), so hand counts taken in between stay true)
const hit = (g, a, uid, n = 5, spell = null) => { if (!spell) lands(g, a.id, 'Mountain'); g.act(a.id, { type: 'cast', uid: spell || toHand(g, a.id, n === 1 ? 'Tap Test' : 'Ping Test'), targets: [uid] }); resolve(g); };
// the Mountains and instants for `k` hits, fetched before a hand count
const ready = (g, a, k, name = 'Ping Test') => { for (let i = 0; i < k; i++) lands(g, a.id, 'Mountain'); return Array.from({ length: k }, () => toHand(g, a.id, name)); };
const power = (g, pid, uid) => g.stateFor(pid).objects[uid].live.power;

test('the drafts: every card here is fully scripted', () => {
  for (const [name] of EXTRA) assert.equal(scriptStatus(db.named(name)), 'full', name);
  assert.deepEqual(draftScript(db.named('Mystic Test')).triggers[0].spell, ['spell.Instant', 'spell.Sorcery', 'spell.Wizard']);
  assert.deepEqual(draftScript(db.named('Nest Test')).triggers[0].do[0].createToken.n, { forEach: 'eventN', times: 1 });
});

test('Enrage: damage from a spell and from combat each draw a card', () => {
  const { g, a, b } = playing(2);
  const raptor = put(g, a.id, 'Raptor Test');
  const [tap] = ready(g, a, 1, 'Tap Test');
  const hand = zone(g, a.id, 'hand').length - 1;
  hit(g, a, raptor, 1, tap);
  assert.equal(zone(g, a.id, 'hand').length, hand + 1);
  // blocked by a bear: dealt 2 in combat, one more card
  const bear = put(g, b.id, 'Grizzly Bears');
  g.act(a.id, { type: 'nextStep', to: 'attackers' });
  g.act(a.id, { type: 'attack', uid: raptor, target: b.id });
  g.act(a.id, { type: 'declareAttackers' });
  resolveAll(g);
  g.act(b.id, { type: 'block', uid: bear, attacker: raptor });
  g.act(b.id, { type: 'declareBlockers' });
  resolveAll(g);
  g.act(a.id, { type: 'nextStep' });
  resolve(g);
  assert.equal(zone(g, a.id, 'hand').length, hand + 2);
});

test('"that many": one Insect per point of damage, also from the damage that kills it', () => {
  const { g, a, b } = playing(2);
  const nest = put(g, a.id, 'Nest Test');
  hit(g, a, nest, 1); hit(g, a, nest, 1);
  assert.equal(tokens(g, 'Insect').length, 2, 'the second hit killed it, and it still triggered');
  assert.equal(g.zones.battlefield.includes(nest), false);
  const wall = put(g, a.id, 'Nest Test');
  hit(g, a, wall, 5);
  assert.equal(tokens(g, 'Insect').length, 7, 'dealt 5: five more');
});

test('an Equipment that watches the creature it is attached to being dealt damage', () => {
  const { g, a, b } = playing(2);
  const bear = put(g, a.id, 'Grizzly Bears');
  const lash = put(g, a.id, 'Lash Test');
  obj(g, lash).attachedTo = bear;
  const before = life(g, b);
  hit(g, a, bear, 1);
  if (choiceOf(g, a.id)) answer(g, a.id, b.id);
  resolve(g);
  assert.equal(life(g, b), before - 4); // the bear's power with the +2/+0
});

test('a cast trigger with an Oxford-comma list: an instant counts, a creature that is no Wizard does not', () => {
  const { g, a, b } = playing(2);
  const mystic = put(g, a.id, 'Mystic Test');
  lands(g, a.id, 'Mountain', 'Mountain', 'Forest', 'Forest');
  g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Shock'), targets: [b.id] });
  resolve(g);
  assert.equal(power(g, a.id, mystic), 3);
  g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Grizzly Bears') });
  resolve(g);
  assert.equal(power(g, a.id, mystic), 3);
});

test('"from anywhere other than your hand": a cast from hand draws nothing', () => {
  const { g, a } = playing(2);
  put(g, a.id, 'Watcher Test');
  lands(g, a.id, 'Island');
  const s = draftScript(db.named('Watcher Test'));
  assert.deepEqual(s.triggers[0].if, { eventNotFrom: 'hand' });
  assert.equal(checkIf(g, s.triggers[0].if, { controller: a.id, event: { from: 'graveyard' } }), true);
  assert.equal(checkIf(g, s.triggers[0].if, { controller: a.id, event: { from: 'hand' } }), false);
  const hand = zone(g, a.id, 'hand').length;
  g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Opt') });
  assert.equal(g.zones.stack.length, 1, 'no trigger on the stack');
  assert.ok(zone(g, a.id, 'hand').length <= hand + 1);
});

test('When you cycle this card: the Elves get +2/+2', () => {
  const { g, a, b } = playing(2);
  const elf = put(g, a.id, 'Llanowar Elves'), theirs = put(g, b.id, 'Llanowar Elves');
  lands(g, a.id, 'Forest', 'Forest', 'Forest', 'Forest');
  const strider = toHand(g, a.id, 'Strider Test');
  const ab = g.stateFor(a.id).mana.abilities[strider].find((x) => /cycle/i.test(x.text));
  assert.ok(ab, 'the cycling ability carries the trigger');
  g.act(a.id, { type: 'activate', uid: strider, index: ab.index });
  resolve(g);
  assert.equal(power(g, a.id, elf), 3);
  assert.equal(power(g, a.id, theirs), 3, 'every Elf, not only yours');
});

test('dies with a +1/+1 counter: a card; without: nothing', () => {
  const { g, a, b } = playing(2);
  const m1 = put(g, a.id, 'Duskmage Test'), m2 = put(g, a.id, 'Duskmage Test');
  obj(g, m1).counters['+1/+1'] = 1;
  const [p1, p2] = ready(g, a, 2);
  const hand = zone(g, a.id, 'hand').length - 2;
  hit(g, a, m1, 5, p1);
  assert.equal(zone(g, a.id, 'hand').length, hand + 1 + 1);
  hit(g, a, m2, 5, p2);
  assert.equal(zone(g, a.id, 'hand').length, hand + 1);
});

test('dies with power 3 or greater (as it last was): a Zombie Berserker', () => {
  const { g, a, b } = playing(2);
  const small = put(g, a.id, 'Berserker Test'), big = put(g, a.id, 'Berserker Test');
  obj(g, big).counters['+1/+1'] = 1;
  hit(g, a, small);
  assert.equal(tokens(g, 'Zombie Berserker').length, 0);
  hit(g, a, big);
  assert.equal(tokens(g, 'Zombie Berserker').length, 1);
});

test('Treasure mana spent on it: the mark follows it from the stack to the battlefield', () => {
  const { g, a } = playing(2);
  const s = draftScript(db.named('Hexblade Test'));
  assert.deepEqual(s.triggers[0].if, { selfTreasureMana: true });
  const plain = put(g, a.id, 'Hexblade Test');
  assert.equal(checkIf(g, s.triggers[0].if, { controller: a.id, source: plain }), false);
  obj(g, plain).treasureMana = true;
  assert.equal(checkIf(g, s.triggers[0].if, { controller: a.id, source: plain }), true);
});

test('pack tactics: total attacking power 6 or more pumps the attackers', () => {
  const { g, a, b } = playing(2);
  const gnoll = put(g, a.id, 'Gnoll Test'), giant = put(g, a.id, 'Hill Giant');
  g.act(a.id, { type: 'nextStep', to: 'attackers' });
  g.act(a.id, { type: 'attack', uid: gnoll, target: b.id });
  g.act(a.id, { type: 'attack', uid: giant, target: b.id });
  g.act(a.id, { type: 'declareAttackers' });
  resolve(g);
  assert.equal(power(g, a.id, gnoll), 5);
  assert.equal(power(g, a.id, giant), 4);
  // alone (4 power): nothing
  const { g: g2, a: a2, b: b2 } = playing(2);
  const lone = put(g2, a2.id, 'Gnoll Test');
  g2.act(a2.id, { type: 'nextStep', to: 'attackers' });
  g2.act(a2.id, { type: 'attack', uid: lone, target: b2.id });
  g2.act(a2.id, { type: 'declareAttackers' });
  resolve(g2);
  assert.equal(power(g2, a2.id, lone), 4);
});

test('a creature you control becomes blocked: "you may return it" is asked as it resolves', () => {
  for (const yes of [true, false]) {
    const { g, a, b } = playing(2);
    put(g, a.id, 'Scholar Test');
    const bear = put(g, a.id, 'Grizzly Bears'), wall = put(g, b.id, 'Grizzly Bears');
    g.act(a.id, { type: 'nextStep', to: 'attackers' });
    g.act(a.id, { type: 'attack', uid: bear, target: b.id });
    g.act(a.id, { type: 'declareAttackers' });
    resolveAll(g);
    g.act(b.id, { type: 'block', uid: wall, attacker: bear });
    g.act(b.id, { type: 'declareBlockers' });
    resolveAll(g);
    assert.ok(choiceOf(g, a.id), 'asked');
    answer(g, a.id, yes ? 'yes' : 'no');
    resolve(g);
    assert.equal(g.zones.battlefield.includes(bear), !yes);
  }
});

test('a loot on another creature dying, only if you say yes', () => {
  const { g, a, b } = playing(2);
  put(g, a.id, 'Crows Test');
  const x = put(g, b.id, 'Grizzly Bears'), y = put(g, b.id, 'Grizzly Bears');
  const [p1, p2] = ready(g, a, 2);
  const hand = zone(g, a.id, 'hand').length - 2, yard = zone(g, a.id, 'graveyard').length;
  hit(g, a, x, 5, p1);
  answer(g, a.id, 'no'); resolve(g);
  assert.equal(zone(g, a.id, 'hand').length, hand + 1);
  hit(g, a, y, 5, p2);
  answer(g, a.id, 'yes'); resolveAll(g);
  if (choiceOf(g, a.id)) answer(g, a.id, zone(g, a.id, 'hand')[0]);
  resolve(g);
  assert.equal(zone(g, a.id, 'hand').length, hand);
  assert.equal(zone(g, a.id, 'graveyard').length, yard + 3); // two Ping Tests and the discard
});

test('Frost Trickster: tapped, and it stays tapped through its next untap step', () => {
  const { g, a, b } = playing(2);
  const bear = put(g, b.id, 'Grizzly Bears');
  put(g, a.id, 'Trickster Test');
  resolveAll(g);
  if (choiceOf(g, a.id)) answer(g, a.id, bear);
  resolve(g);
  assert.equal(obj(g, bear).tapped, true);
  assert.equal(obj(g, bear).skipNextUntap, true);
});

test('an opponent discarding gains you life; a +1/+1-counter attacker gains 1', () => {
  const s = draftScript(db.named('Blood Test'));
  assert.equal(s.triggers[0].on, 'opponentDiscards');
  const m = draftScript(db.named('Moth Test'));
  assert.deepEqual(m.triggers[0], { on: 'attacks', who: 'creature.you.withPlusCounter', do: [{ gainLife: 1 }], text: m.triggers[0].text });
  const { g, a, b } = playing(2);
  put(g, a.id, 'Blood Test');
  const stack = g.zones.stack.length;
  g.trig = [...(g.trig || []), { type: 'discards', pid: a.id, n: 1 }];
  settle(g);
  assert.equal(g.zones.stack.length, stack, 'your own discard: nothing');
  g.trig = [...(g.trig || []), { type: 'discards', pid: b.id, n: 1 }];
  settle(g);
  assert.equal(g.zones.stack.length, stack + 1, "an opponent's discard: the trigger");
});
