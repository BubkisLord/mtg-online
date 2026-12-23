// Activated abilities and static effects, fifty-first round: the Power Hungry precon's one-off cards. Terra Ravager ("the number
// of lands defending player controls"), Endrek Sahr (X tokens where X is that spell's mana value; "When you control seven or more
// Thrulls, sacrifice ~"), Fell Shepherd (creature cards that died this turn back to hand), Fecundity, Brooding Saurian, Deepfire
// Elemental, Sudden Demise and Mass Mutiny.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith, endTurn } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';
import { characteristics, hasKeyword } from '../server/game/layers.js';

const EXTRA = [
  ['Terra Ravager', '{2}{R}{R}', 'Creature — Elemental Beast', 'Whenever this creature attacks, it gets +X/+0 until end of turn, where X is the number of lands defending player controls.', '0/4'],
  ['Endrek Sahr, Master Breeder', '{4}{B}', 'Legendary Creature — Human Wizard', "Whenever you cast a creature spell, create X 1/1 black Thrull creature tokens, where X is that spell's mana value.\nWhen you control seven or more Thrulls, sacrifice Endrek Sahr.", '2/2'],
  ['Fell Shepherd', '{5}{B}{B}', 'Creature — Avatar', 'Whenever this creature deals combat damage to a player, you may return to your hand all creature cards that were put into your graveyard from the battlefield this turn.\n{B}, Sacrifice another creature: Target creature gets -2/-2 until end of turn.', '8/6'],
  ['Fecundity', '{2}{G}', 'Enchantment', "Whenever a creature dies, that creature's controller may draw a card."],
  ['Brooding Saurian', '{2}{G}{G}', 'Creature — Lizard', 'At the beginning of each end step, each player gains control of all nontoken permanents they own.', '4/4'],
  ['Deepfire Elemental', '{4}{B}{R}', 'Creature — Elemental', '{X}{X}{1}: Destroy target artifact or creature with mana value X.', '4/4'],
  ['Sudden Demise', '{X}{R}', 'Sorcery', 'Choose a color. Sudden Demise deals X damage to each creature of the chosen color.'],
  ['Mass Mutiny', '{3}{R}{R}', 'Sorcery', 'For each opponent, gain control of up to one target creature that player controls until end of turn. Untap those creatures. They gain haste until end of turn.'],
  ['Kill Test', '{B}', 'Instant', 'Destroy target creature.'],
  ['Bear Test', '{1}{G}', 'Creature — Bear', '', '2/2'],
  ['Elf Test', '{G}', 'Creature — Elf', '', '1/1'],
  ['Giant Test', '{4}{R}', 'Creature — Giant', '', '5/5'],
];
const db = dbWith(EXTRA);
const T = table(Object.fromEntries([...EXTRA.map((c) => [c[0], 3]), ['Swamp', 12], ['Forest', 8], ['Mountain', 8]]), db);
const { playing, obj, lands, put, cast, zone } = T;
const named = (g, n) => g.zones.battlefield.filter((u) => g.cardName(obj(g, u)).startsWith(n));
function settle(g, pick = null) {
  for (let i = 0; i < 80; i++) {
    const c = g.choices[0];
    if (c) { const o = (pick && c.options.find((x) => pick(x, c))) || null; g.act(c.pid, { type: 'choose', id: c.id, values: o ? [o.value] : c.options.slice(0, Math.max(1, c.min || 0)).map((x) => x.value) }); continue; }
    const pk = g.players.find((p) => g.stateFor(p.id).peek);
    if (pk) { try { g.act(pk.id, { type: 'peekDone', top: (g.stateFor(pk.id).peek.cards || []).map((x) => x.uid ?? x) }); } catch { g.act(pk.id, { type: 'peekDone' }); } continue; }
    if (g.priority) { g.tick(g.priority.endsAt); continue; }
    return;
  }
}
const toStep = (g, p, step) => { for (let i = 0; i < 14 && g.turn.step !== step; i++) { try { g.act(p.id, { type: 'nextStep' }); } catch { /* */ } settle(g); } };

test('statuses', () => {
  for (const n of EXTRA.slice(0, 8).map((c) => c[0])) assert.equal(scriptStatus(db.named(n)), 'full', n);
});

test('Terra Ravager: +X/+0 for the lands of the player it attacks', () => {
  const { g, a, b } = playing(2);
  const t = put(g, a.id, 'Terra Ravager');
  obj(g, t).summoningSick = false;
  lands(g, b.id, 'Forest', 'Forest', 'Forest');
  toStep(g, a, 'attackers');
  g.act(a.id, { type: 'attack', uid: t, target: b.id }); g.act(a.id, { type: 'declareAttackers' }); settle(g);
  assert.equal(characteristics(g, obj(g, t)).power, 3);
});

test('Endrek Sahr: Thrulls for the mana value; seven Thrulls and Endrek goes', () => {
  const { g, a } = playing(2);
  const e = put(g, a.id, 'Endrek Sahr, Master Breeder');
  lands(g, a.id, ...Array(5).fill('Mountain'));
  cast(g, a.id, 'Giant Test'); settle(g);
  assert.equal(named(g, 'Thrull').length, 5);
  assert.equal(obj(g, e)?.zone, 'battlefield');
  lands(g, a.id, 'Forest', 'Forest');
  cast(g, a.id, 'Bear Test'); settle(g);
  assert.equal(named(g, 'Thrull').length, 7);
  assert.notEqual(obj(g, e)?.zone, 'battlefield', 'sacrificed at seven Thrulls');
});

test('Fell Shepherd: the creature cards that died this turn come back to hand', () => {
  const { g, a, b } = playing(2);
  const f = put(g, a.id, 'Fell Shepherd');
  obj(g, f).summoningSick = false;
  const bear = put(g, a.id, 'Bear Test');
  lands(g, a.id, 'Swamp');
  cast(g, a.id, 'Kill Test', { targets: [bear] }); settle(g);
  const hand = zone(g, a.id, 'hand').length;
  toStep(g, a, 'attackers');
  g.act(a.id, { type: 'attack', uid: f, target: b.id }); g.act(a.id, { type: 'declareAttackers' }); settle(g);
  try { g.act(b.id, { type: 'declareBlockers' }); } catch { /* */ } settle(g);
  for (let i = 0; i < 6 && !['end', 'main2'].includes(g.turn.step); i++) { try { g.act(a.id, { type: 'nextStep' }); } catch { /* */ } settle(g); }
  assert.equal(b.life, 12);
  assert.equal(zone(g, a.id, 'hand').length, hand + 1);
});

test("Fecundity: the dead creature's controller may draw", () => {
  const { g, a, b } = playing(2);
  put(g, a.id, 'Fecundity');
  const bear = put(g, b.id, 'Bear Test');
  const h = zone(g, b.id, 'hand').length;
  lands(g, a.id, 'Swamp');
  cast(g, a.id, 'Kill Test', { targets: [bear] }); settle(g, (o) => o.value === 'yes');
  assert.equal(zone(g, b.id, 'hand').length, h + 1);
});

test('Brooding Saurian: owners take back their permanents at each end step', () => {
  const { g, a, b } = playing(2);
  put(g, a.id, 'Brooding Saurian');
  const giant = put(g, b.id, 'Giant Test');
  lands(g, a.id, ...Array(5).fill('Mountain'));
  cast(g, a.id, 'Mass Mutiny', { targets: [giant] }); settle(g);
  assert.equal(obj(g, giant).controller, a.id);
  assert.ok(!obj(g, giant).tapped && hasKeyword(g, obj(g, giant), 'haste'));
  toStep(g, a, 'end'); settle(g);
  assert.equal(obj(g, giant).controller, b.id);
});

test('Deepfire Elemental: destroys only at mana value X', () => {
  const { g, a, b } = playing(2);
  const d = put(g, a.id, 'Deepfire Elemental');
  const bear = put(g, b.id, 'Bear Test');
  lands(g, a.id, ...Array(5).fill('Swamp'));
  g.act(a.id, { type: 'activate', uid: d, index: 0, x: 1, targets: [bear] }); settle(g);
  assert.equal(obj(g, bear)?.zone, 'battlefield', 'mana value 2, not 1');
  lands(g, a.id, ...Array(5).fill('Swamp'));
  g.act(a.id, { type: 'activate', uid: d, index: 0, x: 2, targets: [bear] }); settle(g);
  assert.equal(named(g, 'Bear Test').length, 0);
});

test('Sudden Demise: X damage to each creature of the chosen color', () => {
  const { g, a, b } = playing(2);
  const bear = put(g, b.id, 'Bear Test'), elf = put(g, a.id, 'Elf Test'), giant = put(g, b.id, 'Giant Test');
  lands(g, a.id, ...Array(3).fill('Mountain'));
  cast(g, a.id, 'Sudden Demise', { x: 2 }); settle(g, (o) => o.value === 'G');
  assert.equal(named(g, 'Bear Test').length + named(g, 'Elf Test').length, 0);
  assert.equal(obj(g, giant).damage || 0, 0);
  void bear; void elf;
});
