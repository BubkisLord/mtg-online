// Activated abilities and static effects, fifty-second round: the Swell the Host precon's one-off cards. Caller of the Claw (a Bear
// for each nontoken creature that died this turn), Skullwinder, Ohran Viper (destroyed at end of combat), Arbor Colossus ("creature
// with flying an opponent controls"), Prime Speaker Zegana (enters with X counters, X a count), Biomantic Mastery, Snakeform ("loses
// all abilities and becomes a green Snake") and Scytheclaw (loses half their life, rounded up).
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith, endTurn } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';
import { characteristics, hasKeyword } from '../server/game/layers.js';

const EXTRA = [
  ['Caller of the Claw', '{2}{G}', 'Creature — Elf', 'Flash\nWhen this creature enters, create a 2/2 green Bear creature token for each nontoken creature put into your graveyard from the battlefield this turn.', '2/2', ['Flash']],
  ['Skullwinder', '{2}{G}', 'Creature — Snake', 'Deathtouch\nWhen this creature enters, return target card from your graveyard to your hand, then choose an opponent. That player returns a card from their graveyard to their hand.', '1/3', ['Deathtouch']],
  ['Ohran Viper', '{1}{G}{G}', 'Snow Creature — Snake', 'Whenever this creature deals combat damage to a creature, destroy that creature at end of combat.\nWhenever this creature deals combat damage to a player, you may draw a card.', '1/3'],
  ['Arbor Colossus', '{2}{G}{G}{G}', 'Creature — Giant', "Reach\n{3}{G}{G}{G}: Monstrosity 3. (If this creature isn't monstrous, put three +1/+1 counters on it and it becomes monstrous.)\nWhen this creature becomes monstrous, destroy target creature with flying an opponent controls.", '6/6', ['Reach', 'Monstrosity']],
  ['Prime Speaker Zegana', '{2}{G}{G}{U}{U}', 'Legendary Creature — Merfolk Wizard', 'Prime Speaker Zegana enters with X +1/+1 counters on it, where X is the greatest power among other creatures you control.\nWhen Prime Speaker Zegana enters, draw cards equal to its power.', '1/1'],
  ['Biomantic Mastery', '{4}{G/U}{G/U}{G/U}', 'Sorcery', 'Draw a card for each creature target player controls, then draw a card for each creature another target player controls.'],
  ['Snakeform', '{2}{G/U}', 'Instant', 'Until end of turn, target creature loses all abilities and becomes a green Snake with base power and toughness 1/1.\nDraw a card.'],
  ['Scytheclaw', '{5}', 'Artifact — Equipment', 'Living weapon (When this Equipment enters, create a 0/0 black Phyrexian Germ creature token, then attach this to it.)\nEquipped creature gets +1/+1.\nWhenever equipped creature deals combat damage to a player, that player loses half their life, rounded up.\nEquip {3}', null, ['Equip', 'Living weapon']],
  ['Havoc Festival', '{4}{B}{R}', 'Enchantment', "Players can't gain life.\nAt the beginning of each player's upkeep, that player loses half their life, rounded up."],
  ['Kill Test', '{B}', 'Instant', 'Destroy target creature.'],
  ['Bear Test', '{1}{G}', 'Creature — Bear', '', '2/2'],
  ['Bird Test', '{1}{U}', 'Creature — Bird', 'Flying', '1/1', ['Flying']],
  ['Giant Test', '{4}{G}', 'Creature — Giant', '', '5/5', ['Trample']],
];
const db = dbWith(EXTRA);
const T = table(Object.fromEntries([...EXTRA.map((c) => [c[0], 3]), ['Swamp', 8], ['Forest', 14], ['Island', 8]]), db);
const { playing, obj, lands, put, cast, zone, toHand } = T;
const named = (g, n) => g.zones.battlefield.filter((u) => g.cardName(obj(g, u)).startsWith(n));
const toYard = (g, pid, name) => { const u = toHand(g, pid, name); const h = zone(g, pid, 'hand'); h.splice(h.indexOf(u), 1); zone(g, pid, 'graveyard').push(u); obj(g, u).zone = 'graveyard'; return u; };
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
const toAttack = (g, p, uid, target) => { for (let i = 0; i < 12 && g.turn.step !== 'attackers'; i++) { try { g.act(p.id, { type: 'nextStep' }); } catch { /* */ } settle(g); } g.act(p.id, { type: 'attack', uid, target }); g.act(p.id, { type: 'declareAttackers' }); settle(g); };
const toMain2 = (g, a, pick) => { for (let i = 0; i < 8 && !['end', 'main2'].includes(g.turn.step); i++) { try { g.act(a.id, { type: 'nextStep' }); } catch { /* */ } settle(g, pick); } };

test('statuses', () => {
  for (const n of EXTRA.slice(0, 8).map((c) => c[0])) assert.equal(scriptStatus(db.named(n)), 'full', n);
});

test('Caller of the Claw: a Bear for each nontoken creature of yours that died this turn', () => {
  const { g, a } = playing(2);
  const b1 = put(g, a.id, 'Bear Test'), b2 = put(g, a.id, 'Bird Test');
  lands(g, a.id, 'Swamp', 'Swamp');
  cast(g, a.id, 'Kill Test', { targets: [b1] }); settle(g);
  cast(g, a.id, 'Kill Test', { targets: [b2] }); settle(g);
  lands(g, a.id, 'Forest', 'Forest', 'Forest');
  cast(g, a.id, 'Caller of the Claw'); settle(g);
  assert.equal(g.zones.battlefield.filter((u) => obj(g, u).token && /Bear/.test(g.cardName(obj(g, u)))).length, 2);
});

test('Skullwinder: a card back for you, then one for the opponent', () => {
  const { g, a, b } = playing(2);
  const mine = toYard(g, a.id, 'Giant Test');
  toYard(g, b.id, 'Bear Test');
  lands(g, a.id, 'Forest', 'Forest', 'Forest');
  const held = () => zone(g, a.id, 'hand').filter((u) => g.cardName(obj(g, u)) !== 'Skullwinder').length; // one may be in the opening hand
  const hb = zone(g, b.id, 'hand').length, ha = held();
  cast(g, a.id, 'Skullwinder'); settle(g, (o) => o.value === mine);
  assert.equal(held(), ha + 1);
  assert.ok(zone(g, a.id, 'hand').some((u) => g.cardName(obj(g, u)) === 'Giant Test'));
  assert.equal(zone(g, b.id, 'hand').length, hb + 1);
});

test('Ohran Viper: a creature it damages is destroyed at end of combat', () => {
  const { g, a, b } = playing(2);
  const v = put(g, a.id, 'Ohran Viper');
  obj(g, v).summoningSick = false;
  const giant = put(g, b.id, 'Giant Test');
  toAttack(g, a, v, b.id);
  g.act(b.id, { type: 'block', uid: giant, attacker: v }); g.act(b.id, { type: 'declareBlockers' }); settle(g);
  toMain2(g, a);
  assert.equal(named(g, 'Giant Test').length, 0);
});

test('Arbor Colossus: monstrous, it destroys a flier an opponent controls', () => {
  const { g, a, b } = playing(2);
  const c = put(g, a.id, 'Arbor Colossus');
  const bird = put(g, b.id, 'Bird Test');
  lands(g, a.id, ...Array(6).fill('Forest'));
  g.act(a.id, { type: 'activate', uid: c, index: 0 }); settle(g, (o) => o.value === bird);
  assert.equal(obj(g, c).counters['+1/+1'], 3);
  assert.equal(named(g, 'Bird Test').length, 0);
});

test('Prime Speaker Zegana: counters for the greatest power, then that many cards', () => {
  const { g, a } = playing(2);
  put(g, a.id, 'Giant Test');
  const h = zone(g, a.id, 'hand').length;
  lands(g, a.id, 'Forest', 'Forest', 'Forest', 'Forest', 'Island', 'Island');
  cast(g, a.id, 'Prime Speaker Zegana'); settle(g);
  const z = named(g, 'Prime Speaker Zegana')[0];
  assert.equal(obj(g, z).counters['+1/+1'], 5);
  assert.equal(zone(g, a.id, 'hand').length, h + 6);
});

test('Biomantic Mastery: a card for each creature the two targeted players control', () => {
  const { g, a, b } = playing(2);
  put(g, a.id, 'Bear Test'); put(g, b.id, 'Bear Test'); put(g, b.id, 'Giant Test');
  const h = zone(g, a.id, 'hand').length;
  lands(g, a.id, ...Array(7).fill('Forest'));
  cast(g, a.id, 'Biomantic Mastery', { targets: [a.id, b.id] }); settle(g);
  assert.equal(zone(g, a.id, 'hand').length, h + 3);
});

test('Snakeform: a 1/1 Snake with no abilities, and a card', () => {
  const { g, a, b } = playing(2);
  const giant = put(g, b.id, 'Giant Test');
  const h = zone(g, a.id, 'hand').length;
  lands(g, a.id, 'Forest', 'Forest', 'Island');
  cast(g, a.id, 'Snakeform', { targets: [giant] }); settle(g);
  const c = characteristics(g, obj(g, giant));
  assert.equal(c.power, 1); assert.match(c.type, /Snake/);
  assert.ok(!hasKeyword(g, obj(g, giant), 'trample'));
  assert.equal(zone(g, a.id, 'hand').length, h + 1);
  endTurn(g, a.id); settle(g);
  assert.equal(characteristics(g, obj(g, giant)).power, 5);
});

test('Scytheclaw: the Germ takes half their life, rounded up', () => {
  const { g, a, b } = playing(2);
  lands(g, a.id, ...Array(5).fill('Swamp'));
  cast(g, a.id, 'Scytheclaw'); settle(g);
  const germ = g.zones.battlefield.find((u) => obj(g, u).token && /Germ/.test(g.cardName(obj(g, u))));
  obj(g, germ).summoningSick = false;
  b.life = 15;
  toAttack(g, a, germ, b.id);
  try { g.act(b.id, { type: 'declareBlockers' }); } catch { /* */ } settle(g);
  toMain2(g, a);
  assert.equal(b.life, 15 - 1 - 7);
});

test("Havoc Festival: each player's upkeep, that player loses half their life", () => {
  const { g, a, b } = playing(2);
  put(g, a.id, 'Havoc Festival');
  b.life = 15;
  endTurn(g, a.id); settle(g);
  assert.equal(g.turn.active, b.id);
  assert.equal(b.life, 7);
  assert.equal(a.life, 20);
});
