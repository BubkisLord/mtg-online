// Activated abilities and static effects, twentieth round: "target creature with mana value less than or equal to the
// number of Vampires you control" (Dominating Vampire), "if an opponent lost life this turn" as a trigger condition, and
// "As long as …, each other Vampire you control enters with an additional +1/+1 counter on it" (Vampire Socialite).
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';
import { matches } from '../server/game/targets-filter.js';
import { autoDamage } from '../server/game/combat.js';

const EXTRA = [
  ['Dominator Test', '{1}{R}{R}', 'Creature — Vampire', 'When this creature enters, gain control of target creature with mana value less than or equal to the number of Vampires you control until end of turn. Untap that creature. It gains haste until end of turn.', '3/3'],
  ['Socialite Test', '{B}{R}', 'Creature — Vampire', 'Menace\nWhen this creature enters, if an opponent lost life this turn, put a +1/+1 counter on each other Vampire you control.\nAs long as an opponent lost life this turn, each other Vampire you control enters with an additional +1/+1 counter on it.', '2/2', ['Menace']],
  ['Fang Test', '{1}{B}', 'Creature — Vampire', '', '2/1'],
  ['Big Test', '{5}{G}', 'Creature — Beast', '', '6/6'],
  ['Thorn Test', '{5}{G}{G}', 'Creature — Elemental', "You may have this creature assign its combat damage as though it weren't blocked.", '7/7'],
  ['Might Test', '{1}{G}{G}', 'Enchantment — Aura', "Flash\nEnchant creature\nEnchanted creature gets +3/+3.\nEnchanted creature's controller may have it assign its combat damage as though it weren't blocked.", null, ['Flash']],
  ['Strike Test', '{1}{W}', 'Instant', "Target creature gets +2/+2 until end of turn. If it's a Warrior, you may attach an Equipment you control to it."],
  ['Emergent Sequence', '{1}{G}', 'Sorcery', 'Search your library for a basic land card, put it onto the battlefield tapped, then shuffle. That land becomes a 0/0 green and blue Fractal creature that\'s still a land. Put a +1/+1 counter on it for each land you had enter the battlefield under your control this turn.'],
  ['Warrior Test', '{1}{W}', 'Creature — Human Warrior', '', '2/2'],
  ['Sword Test', '{1}', 'Artifact — Equipment', 'Equipped creature gets +1/+1.\nEquip {1}'],
];
const db = dbWith(EXTRA);
const T = table(Object.fromEntries([...EXTRA.map((c) => [c[0], 4]), ['Grizzly Bears', 6], ['Swamp', 10], ['Mountain', 10], ['Plains', 10], ['Forest', 10]]), db);
const { playing, obj, put, lands, cast, choiceOf } = T;
function resolve(g) { for (let i = 0; i < 20 && g.zones.stack.length; i++) for (const p of g.players) if (g.zones.stack.length) { try { g.act(p.id, { type: 'pass' }); } catch { /* not theirs */ } } }
const counters = (g, u) => obj(g, u).counters?.['+1/+1'] || 0;

test('every card here plays fully', () => {
  for (const name of ['Dominator Test', 'Socialite Test', 'Thorn Test', 'Might Test', 'Strike Test']) assert.equal(scriptStatus(db.named(name)), 'full', name);
});

test('Dominating Vampire only reaches creatures up to the number of Vampires you control', () => {
  const { g, a, b } = playing(2);
  const bears = put(g, b.id, 'Grizzly Bears');
  const big = put(g, b.id, 'Big Test');
  const dom = put(g, a.id, 'Dominator Test');
  const ctx = { source: dom, controller: a.id };
  assert.ok(!matches(g, 'creature.mvLeYourVampire', obj(g, bears), ctx), 'mana value 2, one Vampire: no');
  put(g, a.id, 'Fang Test');
  assert.ok(matches(g, 'creature.mvLeYourVampire', obj(g, bears), ctx), 'two Vampires reach mana value 2');
  assert.ok(!matches(g, 'creature.mvLeYourVampire', obj(g, big), ctx), 'not mana value 6');
});

test('Vampire Socialite counts only after an opponent lost life', () => {
  const { g, a, b } = playing(2);
  const fang = put(g, a.id, 'Fang Test');
  put(g, a.id, 'Socialite Test');
  const later = put(g, a.id, 'Fang Test');
  assert.equal(counters(g, fang), 0);
  assert.equal(counters(g, later), 0, 'nobody lost life yet');
  b.life -= 2; b.lostLifeThisTurn = true;
  const third = put(g, a.id, 'Fang Test');
  assert.equal(counters(g, third), 1, 'enters with an extra counter');
  const bears = put(g, a.id, 'Grizzly Bears');
  assert.equal(counters(g, bears), 0, 'only Vampires');
});

test("Thorn Elemental and Indomitable Might hit the player though blocked", () => {
  const { g, a, b } = playing(2);
  const thorn = put(g, a.id, 'Thorn Test');
  const wall = put(g, b.id, 'Grizzly Bears');
  g.act(a.id, { type: 'nextStep', to: 'attackers' });
  g.act(a.id, { type: 'attack', uid: thorn, target: b.id });
  g.act(a.id, { type: 'declareAttackers' });
  g.act(b.id, { type: 'block', uid: wall, attacker: thorn });
  g.act(b.id, { type: 'declareBlockers' });
  const d = autoDamage(g);
  assert.equal(d.players[b.id], 7);
  assert.ok(!d.creatures?.[wall], 'the blocker takes nothing');
  const { g: g2, a: a2, b: b2 } = playing(2);
  const bear = put(g2, a2.id, 'Grizzly Bears');
  const other = put(g2, b2.id, 'Grizzly Bears');
  const aura = put(g2, a2.id, 'Might Test');
  obj(g2, aura).attachedTo = bear;
  g2.act(a2.id, { type: 'nextStep', to: 'attackers' });
  g2.act(a2.id, { type: 'attack', uid: bear, target: b2.id });
  g2.act(a2.id, { type: 'declareAttackers' });
  g2.act(b2.id, { type: 'block', uid: other, attacker: bear });
  g2.act(b2.id, { type: 'declareBlockers' });
  assert.equal(autoDamage(g2).players[b2.id], 5);
});

test('Resolute Strike attaches an Equipment only to a Warrior', () => {
  const { g, a } = playing(2);
  const sword = put(g, a.id, 'Sword Test');
  const war = put(g, a.id, 'Warrior Test');
  const bears = put(g, a.id, 'Grizzly Bears');
  lands(g, a.id, 'Plains', 'Plains', 'Plains', 'Plains');
  cast(g, a.id, 'Strike Test', { targets: [bears] });
  resolve(g);
  assert.ok(!obj(g, sword).attachedTo, 'not a Warrior');
  cast(g, a.id, 'Strike Test', { targets: [war] });
  for (let i = 0; i < 10 && g.zones.stack.length; i++) {
    const c = choiceOf(g, a.id);
    if (c) g.act(a.id, { type: 'choose', id: c.id, values: [sword] }); else for (const p of g.players) { try { g.act(p.id, { type: 'pass' }); } catch { /* */ } }
  }
  assert.equal(obj(g, sword).attachedTo, war);
});

test('Emergent Sequence: the found land becomes a Fractal with a counter per land that entered', () => {
  const { g, a } = playing(2);
  lands(g, a.id, 'Forest', 'Forest');
  for (const u of g.zones.battlefield) obj(g, u).enteredTurn = -1; // earlier turns
  // the two Forests that pay for it entered on an earlier turn too
  const today = put(g, a.id, 'Forest');
  obj(g, today).enteredTurn = g.turn.number;
  const n = g.zones.battlefield.length;
  cast(g, a.id, 'Emergent Sequence');
  for (let i = 0; i < 10 && g.zones.stack.length; i++) {
    const c = choiceOf(g, a.id);
    if (c) g.act(a.id, { type: 'choose', id: c.id, values: [c.options[0].value] }); else for (const p of g.players) { try { g.act(p.id, { type: 'pass' }); } catch { /* */ } }
  }
  assert.ok(g.zones.battlefield.length > n);
  const found = g.zones.battlefield.at(-1);
  assert.equal(obj(g, found).animated?.types?.[0], 'Fractal');
  assert.equal(obj(g, found).counters?.['+1/+1'], 2, 'itself and the Forest from earlier this turn');
});
