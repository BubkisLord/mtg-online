// Cards that kept near-complete decks off 100%: Massacre Wurm (a mass -2/-2 on opponents' creatures),
// Castle Locthwain (lose life equal to cards in hand), Walking Ballista (a counter removed as the whole
// cost), Champion of Lambholt (smaller creatures can't block), Kalonian Hydra (double +1/+1 counters) and
// Overgrowth (a mana aura adding two mana).
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';

const ROWS = [
  ['Massacre Wurm', '{3}{B}{B}{B}', 'Creature — Phyrexian Wurm', 'When this creature enters, creatures your opponents control get -2/-2 until end of turn.\nWhenever a creature an opponent controls dies, that player loses 2 life.', '6/5'],
  ['Castle Locthwain', '', 'Land', 'This land enters tapped unless you control a Swamp.\n{T}: Add {B}.\n{1}{B}{B}, {T}: Draw a card, then you lose life equal to the number of cards in your hand.'],
  ['Walking Ballista', '{X}{X}', 'Artifact Creature — Construct', 'This creature enters with X +1/+1 counters on it.\n{4}: Put a +1/+1 counter on this creature.\nRemove a +1/+1 counter from this creature: It deals 1 damage to any target.', '0/0'],
  ['Champion of Lambholt', '{1}{G}{G}', 'Creature — Human Warrior', "Creatures with power less than this creature's power can't block creatures you control.\nWhenever another creature you control enters, put a +1/+1 counter on this creature.", '1/1'],
  ['Kalonian Hydra', '{3}{G}{G}', 'Creature — Hydra', 'Trample\nThis creature enters with four +1/+1 counters on it.\nWhenever this creature attacks, double the number of +1/+1 counters on each creature you control.', '0/0', ['Trample']],
  ['Overgrowth', '{2}{G}', 'Enchantment — Aura', 'Enchant land\nWhenever enchanted land is tapped for mana, its controller adds an additional {G}{G}.', null, ['Enchant']],
  ['Four Test', '{2}{G}', 'Artifact', '{T}: Add {C}.'],
];
const db = dbWith(ROWS);
const T = table(Object.fromEntries([...ROWS.map((c) => [c[0], 2]), ['Grizzly Bears', 6], ['Swamp', 15], ['Forest', 15]]), db);
const { playing, obj, put, lands, toHand, resolveAll, zone, throwsGame, abilities } = T;

test('the cards read as fully scripted', () => {
  for (const [n] of ROWS.slice(0, 6)) assert.equal(scriptStatus(db.named(n)), 'full', n);
});

test("Massacre Wurm: opponents' creatures get -2/-2, and each dying costs its controller 2 life", () => {
  const { g, a, b } = playing(2);
  const mine = put(g, a.id, 'Grizzly Bears');
  put(g, b.id, 'Grizzly Bears');
  const life = g.playerById(b.id).life;
  put(g, a.id, 'Massacre Wurm'); resolveAll(g);
  assert.equal(obj(g, mine).zone, 'battlefield');
  assert.equal(g.zones.battlefield.filter((u) => obj(g, u).controller === b.id && g.card(obj(g, u).card)?.name === 'Grizzly Bears').length, 0);
  assert.equal(g.playerById(b.id).life, life - 2);
});

test('Castle Locthwain: draw, then lose life equal to the cards in hand', () => {
  const { g, a } = playing(2);
  const castle = put(g, a.id, 'Castle Locthwain'); obj(g, castle).tapped = false;
  lands(g, a.id, 'Swamp', 'Swamp', 'Swamp');
  const hand = zone(g, a.id, 'hand').length, life = g.playerById(a.id).life;
  g.act(a.id, { type: 'activate', uid: castle, index: abilities(g, a.id, castle).find((x) => /Draw/.test(x.text)).index });
  resolveAll(g);
  assert.equal(zone(g, a.id, 'hand').length, hand + 1);
  assert.equal(g.playerById(a.id).life, life - (hand + 1));
});

test('Walking Ballista: remove a counter to ping; no counter, no ping', () => {
  const { g, a, b } = playing(2);
  lands(g, a.id, 'Swamp', 'Swamp');
  g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Walking Ballista'), x: 1 }); resolveAll(g);
  const wb = g.zones.battlefield.find((u) => g.card(obj(g, u).card)?.name === 'Walking Ballista');
  assert.equal(obj(g, wb).counters['+1/+1'], 1);
  const life = g.playerById(b.id).life;
  const ab = abilities(g, a.id, wb).find((x) => /damage/.test(x.text));
  g.act(a.id, { type: 'activate', uid: wb, index: ab.index, targets: [b.id] }); resolveAll(g);
  assert.equal(g.playerById(b.id).life, life - 1);
  assert.notEqual(obj(g, wb)?.zone, 'battlefield', 'a 0/0 with no counters left dies');
});

test("Champion of Lambholt: smaller creatures can't block yours", () => {
  const { g, a, b } = playing(2);
  const champ = put(g, a.id, 'Champion of Lambholt'); obj(g, champ).sick = false;
  obj(g, champ).counters = { '+1/+1': 2 }; // 3/3
  const bear = put(g, b.id, 'Grizzly Bears');
  g.act(a.id, { type: 'nextStep', to: 'attackers' }); resolveAll(g);
  g.act(a.id, { type: 'attack', uid: champ, target: b.id });
  g.act(a.id, { type: 'declareAttackers' }); resolveAll(g);
  for (let i = 0; i < 4 && g.turn.step !== 'blockers'; i++) { try { g.act(a.id, { type: 'nextStep' }); } catch { /* */ } resolveAll(g); }
  throwsGame(() => g.act(b.id, { type: 'block', uid: bear, attacker: champ }), /power is less/);
});

test('Kalonian Hydra: attacking doubles +1/+1 counters only', () => {
  const { g, a, b } = playing(2);
  const hy = put(g, a.id, 'Kalonian Hydra'); obj(g, hy).sick = false;
  const bear = put(g, a.id, 'Grizzly Bears'); obj(g, bear).counters = { '+1/+1': 1, charge: 3 };
  assert.equal(obj(g, hy).counters['+1/+1'], 4);
  g.act(a.id, { type: 'nextStep', to: 'attackers' }); resolveAll(g);
  g.act(a.id, { type: 'attack', uid: hy, target: b.id });
  g.act(a.id, { type: 'declareAttackers' }); resolveAll(g);
  for (const p of g.players) { try { g.act(p.id, { type: 'pass' }); } catch { /* */ } }
  resolveAll(g);
  assert.equal(obj(g, hy).counters['+1/+1'], 8);
  assert.deepEqual(obj(g, bear).counters, { '+1/+1': 2, charge: 3 });
});

test('Overgrowth: the enchanted Forest makes {G}{G}{G}', () => {
  const { g, a } = playing(2);
  const [forest] = lands(g, a.id, 'Forest');
  const og = put(g, a.id, 'Overgrowth'); obj(g, og).attachedTo = forest;
  g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Four Test') });
  assert.equal(obj(g, forest).tapped, true);
});
