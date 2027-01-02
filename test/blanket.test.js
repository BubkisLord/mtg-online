// Abilities about everything of a kind (drafter-blanket.js), land types (Urborg, Blood Moon), the other creature in a
// block (Wall of Frost, Cockatrice) and paying to attack (Ghostly Prison): played on a table.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { oracleFixture, scryCard } from './helpers.js';
import { buildIndex } from '../server/scryfall/index.js';
import { CardDB } from '../server/scryfall/cards.js';
import { characteristics, hasKeyword } from '../server/game/layers.js';
import { manaSources } from '../server/game/mana.js';
import { countOf } from '../server/game/targets-filter.js';
import { scriptStatus } from '../server/cards/status.js';
import { decide } from '../server/game/bot.js';

const CARDS = [
  ['Crossroads', '{R}', 'Enchantment', 'All creatures have haste.'],
  ['Crusade', '{R}', 'Enchantment', 'Green creatures get +1/+1.\nCreatures without flying can\'t attack.'],
  ['Stony Silence', '{R}', 'Artifact', 'Activated abilities of artifacts can\'t be activated.'],
  ['Gizmo', '{1}', 'Artifact', '{T}: You gain 1 life.'], ['Rock', '{1}', 'Artifact', '{T}: Add {C}.'],
  ['Tomb', '', 'Legendary Land', 'Each land is a Swamp in addition to its other land types.'],
  ['Moon', '{R}', 'Enchantment', 'Nonbasic lands are Mountains.'], ['Seas', '{R}', 'Enchantment — Aura', 'Enchant land\nEnchanted land is an Island.'],
  ['Vault', '', 'Land', '{T}: Add {G}.\n{T}: You gain 1 life.'],
  ['Frost', '{R}', 'Creature — Wall', 'Whenever this creature blocks a creature, that creature doesn\'t untap during its controller\'s next untap step.', '0/7'],
  ['Cocky', '{R}', 'Creature — Cockatrice', 'Whenever this creature blocks or becomes blocked by a non-Wall creature, destroy that creature at end of combat.', '2/9'],
  ['Archie', '{R}', 'Creature — Archetype', 'Creatures you control have flying.\nCreatures your opponents control lose flying and can\'t have or gain flying.', '2/2'],
  ['Tribe', '{R}', 'Sorcery', 'Domain — Tribe deals X damage to any target, where X is the number of basic land types among lands you control.'],
  ['Giant', '{R}', 'Creature — Giant', 'Domain — This creature gets +1/+1 for each basic land type among lands you control.', '1/1'],
  ['Maw', '{R}', 'Sorcery', 'Destroy target land. Maw deals 13 damage to target creature.'],
  ['Shade', '{R}', 'Creature — Shade', 'Shadow', '1/1', ['Shadow']],
  ['Bard', '{R}', 'Creature — Elf', 'All creatures able to block this creature do so.', '4/2'],
  ['Mask', '{R}', 'Enchantment', 'You have shroud.'], ['Elite', '{R}', 'Creature — Soldier', 'Battalion — Whenever this creature and at least two other creatures attack, this creature gets +2/+2 until end of turn.', '1/1'],
  ['Marshal', '{R}', 'Creature — Soldier', 'Celebration — This creature gets +1/+1 and creatures you control have vigilance as long as two or more nonland permanents entered the battlefield under your control this turn.', '1/1'],
  ['Convert', '{R}', 'Enchantment', 'All Mountains are Plains.'],
  ['Crane', '{R}', 'Instant', 'Untap all creatures you control. They gain flying and double strike until end of turn.'],
  ['Prison', '{R}', 'Enchantment', 'Creatures can\'t attack you unless their controller pays {2} for each creature they control that\'s attacking you.'],
  ['Bear', '{G}', 'Creature — Bear', '', '2/2'], ['Bird', '{R}', 'Creature — Bird', 'Flying', '1/4', ['Flying']], ['Shock', '{R}', 'Instant', 'Shock deals 2 damage to any target.'],
];
const db = new CardDB(buildIndex([...oracleFixture(), ...CARDS.map((c, i) => scryCard(c, i))]));
const { playing, obj, toHand, put, zone, resolveAll } = table({ ...Object.fromEntries(CARDS.map((c) => [c[0], 3])), Mountain: 14, Forest: 6 }, db);
const settle = (g) => { for (let i = 0; i < 4; i++) { resolveAll(g); for (const p of g.players) if (g.zones.stack.length) { try { g.act(p.id, { type: 'pass' }); } catch { /* not theirs */ } } } };
const P = (g, u) => { const c = characteristics(g, obj(g, u)); return [c.power, c.toughness]; };
const start = (lands = 5, n = 2) => { const x = playing(n); for (const p of [x.a, x.b]) for (let i = 0; i < lands; i++) put(x.g, p.id, 'Mountain'); return x; };
const attackers = (g, a) => g.act(a.id, { type: 'nextStep', to: 'attackers' });
const fight = (g, a, b, u, blocker) => {
  attackers(g, a); g.act(a.id, { type: 'attack', uid: u, target: b.id }); g.act(a.id, { type: 'declareAttackers' }); settle(g);
  g.act(b.id, { type: 'block', uid: blocker, attacker: u }); g.act(b.id, { type: 'declareBlockers' }); settle(g);
};
const colorsFrom = (g, pid, u) => manaSources(g, pid).filter((s) => s.uid === u).flatMap((s) => s.units.flat()).sort().join('');

test('every one of these reads as automatic', () => {
  for (const c of CARDS) if (c[3]) assert.equal(scriptStatus(db.named(c[0])), 'full', c[0]);
});

test('blanket statics reach everyone: haste, a colour\'s bonus, who can attack', () => {
  const { g, a, b } = start();
  const bear = put(g, a.id, 'Bear'), bird = put(g, a.id, 'Bird'), theirs = put(g, b.id, 'Bear');
  put(g, b.id, 'Crossroads');
  assert.ok([bear, bird, theirs].every((u) => hasKeyword(g, obj(g, u), 'haste')));
  put(g, b.id, 'Crusade');
  assert.deepEqual([bear, bird, theirs].map((u) => P(g, u)), [[3, 3], [1, 4], [3, 3]]);
  attackers(g, a);
  assert.throws(() => g.act(a.id, { type: 'attack', uid: bear, target: b.id }), /can't attack/);
  g.act(a.id, { type: 'attack', uid: bird, target: b.id });
});

test('Stony Silence stops artifacts, their mana too', () => {
  const { g, a, b } = start();
  const gizmo = put(g, a.id, 'Gizmo'), rock = put(g, a.id, 'Rock');
  assert.equal(colorsFrom(g, a.id, rock), 'C');
  put(g, b.id, 'Stony Silence');
  assert.equal(colorsFrom(g, a.id, rock), '');
  assert.throws(() => g.act(a.id, { type: 'activate', uid: gizmo, index: 0 }), /activated/);
});

test('Urborg: every land is a Swamp too, taps for black and counts as one', () => {
  const { g, a, b } = start(1);
  const vault = put(g, a.id, 'Vault'), forest = put(g, a.id, 'Forest');
  put(g, b.id, 'Tomb');
  assert.equal(colorsFrom(g, a.id, vault), 'BG');
  assert.equal(colorsFrom(g, a.id, forest), 'BG');
  assert.equal(countOf(g, 'land.you.Swamp', { controller: a.id }), 3);
  g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Tribe'), targets: [b.id] }); settle(g); // Mountain, Forest, Swamp
  assert.equal(b.life, 17);
  assert.deepEqual(P(g, put(g, a.id, 'Giant')), [4, 4], 'a creature sized by them');
});

test('Blood Moon: nonbasic lands are Mountains and nothing else; an Aura does it to one land', () => {
  const { g, a, b } = start(1);
  const vault = put(g, a.id, 'Vault'), forest = put(g, a.id, 'Forest');
  const moon = put(g, b.id, 'Moon');
  assert.equal(colorsFrom(g, a.id, vault), 'R');
  assert.equal(characteristics(g, obj(g, vault)).type, 'Land — Mountain');
  assert.throws(() => g.act(a.id, { type: 'activate', uid: vault, index: 0 }));
  assert.equal(colorsFrom(g, a.id, forest), 'G', 'basics are left alone');
  g.act(b.id, { type: 'move', uid: moon, to: 'graveyard' });
  assert.equal(colorsFrom(g, a.id, vault), 'G', 'and it ends with the Moon');
  g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Seas'), targets: [forest] }); settle(g);
  assert.equal(colorsFrom(g, a.id, forest), 'U');
});

test('"All Mountains are Plains", and the Mountains make white', () => {
  const { g, a } = start(1);
  put(g, a.id, 'Convert');
  assert.deepEqual(manaSources(g, a.id).map((x) => x.units.flat().join('')), ['W']);
});

test('"Untap all creatures you control. They gain …": all of them', () => {
  const { g, a } = start();
  const bears = [put(g, a.id, 'Bear'), put(g, a.id, 'Bear')];
  g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Crane') }); settle(g);
  assert.ok(bears.every((u) => hasKeyword(g, obj(g, u), 'flying') && hasKeyword(g, obj(g, u), 'double strike')));
});

test('Wall of Frost freezes what it blocks, not itself; a Cockatrice destroys it at end of combat', () => {
  const { g, a, b } = start();
  const bear = put(g, a.id, 'Bear'), wall = put(g, b.id, 'Frost');
  fight(g, a, b, bear, wall);
  assert.ok(obj(g, bear).skipNextUntap, 'the Bear stays tapped');
  assert.ok(!obj(g, wall).skipNextUntap);

  const h = start();
  const cocky = put(h.g, h.a.id, 'Cocky'), bird = put(h.g, h.b.id, 'Bird'), w2 = put(h.g, h.b.id, 'Frost');
  fight(h.g, h.a, h.b, cocky, bird);
  assert.equal(obj(h.g, bird)?.zone, 'battlefield', 'not yet');
  for (let i = 0; i < 4 && h.g.turn.step !== 'main2'; i++) { h.g.act(h.a.id, { type: 'nextStep' }); settle(h.g); }
  assert.ok(!h.g.zones.battlefield.includes(bird));
  assert.ok(h.g.zones.battlefield.includes(w2) && h.g.zones.battlefield.includes(cocky));

  const e = start(); // ending the turn from combat ends the combat first
  const c2 = put(e.g, e.a.id, 'Cocky'), bird2 = put(e.g, e.b.id, 'Bird');
  fight(e.g, e.a, e.b, c2, bird2);
  e.g.act(e.a.id, { type: 'nextStep' });
  if (e.g.turn.step === 'damage') e.g.act(e.a.id, { type: 'endTurn' });
  assert.ok(!e.g.zones.battlefield.includes(bird2));
});

test('an Archetype takes flying from theirs, whatever gives it', () => {
  const { g, a, b } = start();
  const mine = put(g, a.id, 'Bear'), bird = put(g, b.id, 'Bird');
  put(g, a.id, 'Archie');
  assert.ok(hasKeyword(g, obj(g, mine), 'flying'));
  assert.ok(!hasKeyword(g, obj(g, bird), 'flying'));
});

test('a player with shroud can\'t be targeted, even by themselves', () => {
  const { g, a, b } = start();
  put(g, b.id, 'Mask');
  const shock = toHand(g, a.id, 'Shock');
  assert.throws(() => g.act(a.id, { type: 'cast', uid: shock, targets: [b.id] }));
  g.act(a.id, { type: 'cast', uid: shock, targets: [a.id] }); settle(g);
  assert.equal(a.life, 18);
});

test('Battalion counts three attackers; Celebration two nonland permanents this turn', () => {
  const { g, a, b } = start();
  const elite = put(g, a.id, 'Elite'), bears = [put(g, a.id, 'Bear'), put(g, a.id, 'Bear')], m = put(g, a.id, 'Marshal');
  attackers(g, a);
  for (const u of [elite, ...bears]) g.act(a.id, { type: 'attack', uid: u, target: b.id });
  g.act(a.id, { type: 'declareAttackers' }); settle(g);
  assert.deepEqual(P(g, elite), [3, 3]);
  g.turn.typesEntered = { [a.id]: ['Creature — Bear', 'Land'] };
  assert.deepEqual(P(g, m), [1, 1]);
  g.turn.typesEntered[a.id].push('Artifact');
  assert.deepEqual(P(g, m), [2, 2]);
  assert.ok(hasKeyword(g, obj(g, bears[0]), 'vigilance'));
});

test('Ghostly Prison: the attack\'s cost is shown before it is paid, and a bot takes back what it can\'t afford', () => {
  const { g, a, b } = start(3);
  put(g, b.id, 'Prison');
  const birds = [put(g, a.id, 'Bear'), put(g, a.id, 'Bear')];
  attackers(g, a);
  assert.equal(g.stateFor(a.id).mana.attackCost, undefined);
  g.act(a.id, { type: 'attack', uid: birds[0], target: b.id });
  assert.deepEqual(g.stateFor(a.id).mana.attackCost, { n: 2, ok: true, to: [b.id] });
  g.act(a.id, { type: 'attack', uid: birds[1], target: b.id });
  assert.deepEqual(g.stateFor(a.id).mana.attackCost, { n: 4, ok: false, to: [b.id] });
  const back = decide(g, a.id);
  assert.deepEqual([back.type, back.target], ['attack', null]);
  g.act(a.id, back);
  g.act(a.id, decide(g, a.id));
  assert.equal(g.zones.battlefield.filter((u) => obj(g, u).attacking === b.id).length, 1);
});

test('a bot aims a two-part spell at one thing of each kind, and never blocks a lure with a shadow creature', () => {
  const { g, a, b } = start(3);
  const bird = put(g, b.id, 'Bird');
  put(g, a.id, 'Bear');
  const maw = toHand(g, a.id, 'Maw');
  for (const u of [...zone(g, a.id, 'hand')]) if (u !== maw) g.act(a.id, { type: 'move', uid: u, to: 'graveyard' }); // nothing else to think about
  const cast = decide(g, a.id);
  assert.equal(cast.type, 'cast');
  assert.equal(cast.targets.length, 2);
  assert.ok(cast.targets.includes(bird) && obj(g, cast.targets.find((u) => u !== bird)).controller === b.id, 'both of them theirs');
  g.act(a.id, cast); settle(g);
  assert.ok(!cast.targets.some((u) => g.zones.battlefield.includes(u)));

  const h = start(1);
  const bard = put(h.g, h.a.id, 'Bard');
  put(h.g, h.b.id, 'Shade');
  attackers(h.g, h.a); h.g.act(h.a.id, { type: 'attack', uid: bard, target: h.b.id }); h.g.act(h.a.id, { type: 'declareAttackers' }); settle(h.g);
  if (h.g.turn.step === 'blockers') { const d = decide(h.g, h.b.id); assert.notEqual(d?.type, 'block'); }
});
