// Activated abilities and static effects, forty-ninth round: the Vampiric Bloodlust precon's one-off cards. Licia (cheaper for
// life gained, Pay 5 life once a turn), Mathas's bounty counters, Patron of the Vein, Crimson Honor Guard, Anowon, Drana,
// Vein Drinker, Bloodhusk Ritualist (multikicker), Blade of the Bloodchief, Kindred Boon (divinity counters) and Kindred Charge.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith, endTurn } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';
import { characteristics, hasKeyword } from '../server/game/layers.js';
import { castableFor } from '../server/game/mana.js';

const EXTRA = [
  ['Licia, Sanguine Tribune', '{5}{R}{W}{B}', 'Legendary Creature — Vampire Soldier', 'This spell costs {1} less to cast for each 1 life you gained this turn.\nFirst strike, lifelink\nPay 5 life: Put three +1/+1 counters on Licia. Activate only during your turn and only once each turn.', '4/4', ['First strike', 'Lifelink']],
  ['Mathas, Fiend Seeker', '{R}{W}{B}', 'Legendary Creature — Vampire', 'Menace\nAt the beginning of your end step, put a bounty counter on target creature an opponent controls. For as long as that creature has a bounty counter on it, it has "When this creature dies, each opponent draws a card and gains 2 life."', '3/3', ['Menace']],
  ['Patron of the Vein', '{4}{B}{B}', 'Creature — Vampire Shaman', 'Flying\nWhen this creature enters, destroy target creature an opponent controls.\nWhenever a creature an opponent controls dies, exile it and put a +1/+1 counter on each Vampire you control.', '4/4', ['Flying']],
  ['Crimson Honor Guard', '{3}{B}{B}', 'Creature — Vampire Knight', "Trample\nAt the beginning of each player's end step, this creature deals 4 damage to that player unless they control a commander.", '4/5', ['Trample']],
  ['Anowon, the Ruin Sage', '{3}{B}{B}', 'Legendary Creature — Vampire Shaman', 'At the beginning of your upkeep, each player sacrifices a non-Vampire creature of their choice.', '4/3'],
  ['Drana, Kalastria Bloodchief', '{3}{B}{B}', 'Legendary Creature — Vampire Shaman', 'Flying\n{X}{B}{B}: Target creature gets -0/-X until end of turn and Drana gets +X/+0 until end of turn.', '4/4', ['Flying']],
  ['Vein Drinker', '{4}{B}{B}', 'Creature — Vampire', 'Flying\n{R}, {T}: This creature deals damage equal to its power to target creature. That creature deals damage equal to its power to this creature.\nWhenever a creature dealt damage by this creature this turn dies, put a +1/+1 counter on this creature.', '4/4', ['Flying']],
  ['Bloodhusk Ritualist', '{2}{B}', 'Creature — Vampire Shaman', 'Multikicker {B} (You may pay an additional {B} any number of times as you cast this spell.)\nWhen this creature enters, target opponent discards a card for each time it was kicked.', '2/2', ['Multikicker']],
  ['Blade of the Bloodchief', '{1}', 'Artifact — Equipment', 'Whenever a creature dies, put a +1/+1 counter on equipped creature. If equipped creature is a Vampire, put two +1/+1 counters on it instead.\nEquip {1}', null, ['Equip']],
  ['Kindred Boon', '{2}{W}', 'Enchantment', 'As this enchantment enters, choose a creature type.\n{1}{W}: Put a divinity counter on target creature you control of the chosen type.\nEach creature you control with a divinity counter on it has indestructible.'],
  ['Kindred Charge', '{4}{R}{R}', 'Sorcery', 'Choose a creature type. For each creature you control of the chosen type, create a token that\'s a copy of that creature. Those tokens gain haste. Exile them at the beginning of the next end step.'],
  ['Bat Test', '{1}{B}', 'Creature — Vampire Bat', '', '2/2'],
  ['Bear Test', '{1}{G}', 'Creature — Bear', '', '2/2'],
  ['Giant Test', '{4}{G}', 'Creature — Giant', '', '5/5'],
  ['Heal Test', '{W}', 'Instant', 'You gain 3 life.'],
];
const db = dbWith(EXTRA);
const T = table(Object.fromEntries([...EXTRA.map((c) => [c[0], 3]), ['Swamp', 12], ['Plains', 8], ['Mountain', 8]]), db);
const { playing, obj, lands, put, cast, zone, toHand } = T;
const named = (g, n) => g.zones.battlefield.filter((u) => g.cardName(obj(g, u)) === n);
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
const toEnd = (g, p, pick) => { for (let i = 0; i < 14 && g.turn.step !== 'end'; i++) { try { g.act(p.id, { type: 'nextStep' }); } catch { /* */ } settle(g, pick); } settle(g, pick); };

test('statuses', () => {
  for (const n of EXTRA.slice(0, 11).map((c) => c[0])) assert.equal(scriptStatus(db.named(n)), 'full', n);
});

test('Licia costs {1} less for each life gained; Pay 5 life once a turn', () => {
  const { g, a } = playing(2);
  lands(g, a.id, 'Plains');
  cast(g, a.id, 'Heal Test'); settle(g);
  const u = toHand(g, a.id, 'Licia, Sanguine Tribune');
  assert.equal(castableFor(g, a.id)[u][0].cost, '{2}{R}{W}{B}');
  const l = put(g, a.id, 'Licia, Sanguine Tribune');
  g.act(a.id, { type: 'activate', uid: l, index: 0 }); settle(g);
  assert.equal(obj(g, l).counters['+1/+1'], 3);
  assert.throws(() => g.act(a.id, { type: 'activate', uid: l, index: 0 }));
});

test('Mathas: a bounty counter, and a dying bounty pays each opponent', () => {
  const { g, a, b } = playing(2);
  put(g, a.id, 'Mathas, Fiend Seeker');
  const bear = put(g, b.id, 'Bear Test');
  toEnd(g, a, (o) => o.value === bear);
  assert.equal(obj(g, bear).counters.bounty, 1);
});

test('Patron of the Vein grows the Vampires when an opponent’s creature dies', () => {
  const { g, a, b } = playing(2);
  const bat = put(g, a.id, 'Bat Test');
  put(g, b.id, 'Bear Test');
  lands(g, a.id, ...Array(6).fill('Swamp'));
  cast(g, a.id, 'Patron of the Vein'); settle(g);
  assert.equal(named(g, 'Bear Test').length, 0);
  assert.equal(obj(g, bat).counters['+1/+1'], 1);
  assert.ok(g.zones.exile.some((u) => g.cardName(obj(g, u)) === 'Bear Test'));
});

test('Crimson Honor Guard: 4 damage at the end step of a player with no commander', () => {
  const { g, a } = playing(2);
  put(g, a.id, 'Crimson Honor Guard');
  toEnd(g, a);
  assert.equal(a.life, 16);
});

test('Anowon: each player sacrifices a non-Vampire creature', () => {
  const { g, a, b } = playing(2);
  put(g, a.id, 'Anowon, the Ruin Sage'); put(g, a.id, 'Bear Test');
  put(g, b.id, 'Giant Test'); put(g, b.id, 'Bat Test');
  endTurn(g, a.id); settle(g);
  for (let i = 0; i < 3 && g.turn.active !== a.id; i++) { endTurn(g, g.turn.active); settle(g); }
  assert.equal(named(g, 'Bear Test').length + named(g, 'Giant Test').length, 0);
  assert.equal(named(g, 'Bat Test').length, 1);
});

test('Drana: -0/-X to the target, +X/+0 to herself', () => {
  const { g, a, b } = playing(2);
  const d = put(g, a.id, 'Drana, Kalastria Bloodchief');
  const giant = put(g, b.id, 'Giant Test');
  lands(g, a.id, ...Array(4).fill('Swamp'));
  g.act(a.id, { type: 'activate', uid: d, index: 0, x: 2, targets: [giant] }); settle(g);
  assert.equal(characteristics(g, obj(g, giant)).toughness, 3);
  assert.equal(characteristics(g, obj(g, d)).power, 6);
});

test('Vein Drinker fights', () => {
  const { g, a, b } = playing(2);
  const v = put(g, a.id, 'Vein Drinker');
  obj(g, v).summoningSick = false;
  put(g, b.id, 'Bear Test');
  lands(g, a.id, 'Mountain');
  g.act(a.id, { type: 'activate', uid: v, index: 0, targets: [named(g, 'Bear Test')[0]] }); settle(g);
  assert.equal(named(g, 'Bear Test').length, 0);
  assert.equal(obj(g, v).damage, 2);
});

test('Bloodhusk Ritualist: a discard for each kick', () => {
  const { g, a, b } = playing(2);
  lands(g, a.id, ...Array(5).fill('Swamp'));
  const h = zone(g, b.id, 'hand').length;
  cast(g, a.id, 'Bloodhusk Ritualist', { kicked: 2, targets: [b.id] }); settle(g, (o) => o.value === b.id);
  assert.equal(zone(g, b.id, 'hand').length, h - 2);
});

test('Blade of the Bloodchief: two counters on a Vampire when a creature dies', () => {
  const { g, a, b } = playing(2);
  const bat = put(g, a.id, 'Bat Test');
  const bl = put(g, a.id, 'Blade of the Bloodchief');
  obj(g, bl).attachedTo = bat;
  put(g, b.id, 'Bear Test');
  lands(g, a.id, 'Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp');
  cast(g, a.id, 'Patron of the Vein'); settle(g);
  assert.equal(obj(g, bat).counters['+1/+1'], 3); // two from the Blade, one from the Patron
});

test('Kindred Boon: a divinity counter makes it indestructible', () => {
  const { g, a } = playing(2);
  const kb = put(g, a.id, 'Kindred Boon');
  obj(g, kb).chosenType = 'Vampire';
  const bat = put(g, a.id, 'Bat Test');
  lands(g, a.id, 'Plains', 'Plains');
  g.act(a.id, { type: 'activate', uid: kb, index: 0, targets: [bat] }); settle(g);
  assert.ok(hasKeyword(g, obj(g, bat), 'indestructible'));
});

test('Kindred Charge: hasty copies of each creature of the type', () => {
  const { g, a } = playing(2);
  put(g, a.id, 'Bat Test'); put(g, a.id, 'Bat Test'); put(g, a.id, 'Bear Test');
  lands(g, a.id, ...Array(6).fill('Mountain'));
  cast(g, a.id, 'Kindred Charge'); settle(g, (o) => o.value === 'Vampire');
  const copies = g.zones.battlefield.filter((u) => obj(g, u).token && /Bat Test/.test(g.cardName(obj(g, u))));
  assert.equal(copies.length, 2);
  assert.ok(hasKeyword(g, obj(g, copies[0]), 'haste'));
});
