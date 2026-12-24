// Activated abilities and static effects, fifty-fourth round: the Phantom Premonition and Death Toll precons. Flickerwisp ("exile
// another target permanent … at the beginning of the next end step"), Evangel of Heliod ("your devotion to white"), Brago and
// Soulherder (blink, "a creature is exiled from the battlefield"), Stoic Farmer, Titania ("play Forests from your graveyard"),
// Skola Grovedancer ("a land card is put into your graveyard from anywhere"), Vile Mutilator ("sacrifices a nontoken enchantment
// …, then sacrifices a nontoken creature"), Noxious Gearhulk and Deadbridge Chant.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith, endTurn } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';
import { landPlayFrom } from '../server/game/mana.js';

const EXTRA = [
  ['Flickerwisp', '{1}{W}{W}', 'Creature — Elemental', "Flying\nWhen this creature enters, exile another target permanent. Return that card to the battlefield under its owner's control at the beginning of the next end step.", '3/1', ['Flying']],
  ['Evangel of Heliod', '{4}{W}{W}', 'Creature — Human Cleric', 'When this creature enters, create a number of 1/1 white Soldier creature tokens equal to your devotion to white.', '1/3'],
  ['Brago, King Eternal', '{2}{W}{U}', 'Legendary Creature — Spirit Noble', "Flying\nWhenever Brago deals combat damage to a player, exile any number of target nonland permanents you control, then return those cards to the battlefield under their owner's control.", '2/4', ['Flying']],
  ['Soulherder', '{1}{W}{U}', 'Creature — Spirit', "Whenever a creature is exiled from the battlefield, put a +1/+1 counter on this creature.\nAt the beginning of your end step, you may exile another target creature you control, then return that card to the battlefield under its owner's control.", '1/1'],
  ['Stoic Farmer', '{2}{W}', 'Creature — Dwarf Peasant', 'When this creature enters, search your library for a basic Plains card and reveal it. If an opponent controls more lands than you, put it onto the battlefield tapped. Otherwise, put it into your hand. Then shuffle.', '3/2'],
  ["Titania, Nature's Force", '{4}{G}{G}', 'Legendary Creature — Elemental', 'You may play Forests from your graveyard.\nWhenever a Forest you control enters, create a 5/3 green Elemental creature token.\nWhenever an Elemental you control dies, you may mill three cards.', '6/6'],
  ['Skola Grovedancer', '{1}{G}', 'Enchantment Creature — Satyr Druid', 'Whenever a land card is put into your graveyard from anywhere, you gain 1 life.\n{2}{G}: Mill a card.', '2/2'],
  ['Vile Mutilator', '{5}{B}{B}', 'Creature — Demon', 'As an additional cost to cast this spell, sacrifice a creature or enchantment.\nFlying, trample\nWhen this creature enters, each opponent sacrifices a nontoken enchantment of their choice, then sacrifices a nontoken creature of their choice.', '6/5', ['Flying', 'Trample']],
  ['Noxious Gearhulk', '{4}{B}{B}', 'Artifact Creature — Construct', 'Menace\nWhen this creature enters, you may destroy another target creature. If a creature is destroyed this way, you gain life equal to its toughness.', '5/4', ['Menace']],
  ['Deadbridge Chant', '{4}{B}{G}', 'Enchantment', "When this enchantment enters, mill ten cards.\nAt the beginning of your upkeep, choose a card at random in your graveyard. If it's a creature card, put it onto the battlefield. Otherwise, put it into your hand."],
  ['Bear Test', '{1}{G}', 'Creature — Bear', '', '2/2'],
  ['Giant Test', '{4}{G}', 'Creature — Giant', '', '5/5'],
  ['Aura Test', '{W}', 'Enchantment', ''],
  ['Knight Test', '{W}{W}', 'Creature — Knight', '', '2/2'],
];
const db = dbWith(EXTRA);
const T = table(Object.fromEntries([...EXTRA.map((c) => [c[0], 3]), ['Plains', 12], ['Island', 6], ['Swamp', 10], ['Forest', 12]]), db);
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
const toStep = (g, p, step, pick) => { for (let i = 0; i < 14 && g.turn.step !== step; i++) { try { g.act(p.id, { type: 'nextStep' }); } catch { /* */ } settle(g, pick); } settle(g, pick); };

test('statuses', () => {
  for (const n of EXTRA.slice(0, 10).map((c) => c[0])) assert.equal(scriptStatus(db.named(n)), 'full', n);
});

test('Flickerwisp: another permanent leaves until the next end step', () => {
  const { g, a, b } = playing(2);
  const giant = put(g, b.id, 'Giant Test');
  lands(g, a.id, 'Plains', 'Plains', 'Plains');
  cast(g, a.id, 'Flickerwisp'); settle(g, (o) => o.value === giant);
  assert.equal(named(g, 'Giant Test').length, 0);
  toStep(g, a, 'end');
  assert.equal(named(g, 'Giant Test').length, 1);
  assert.equal(obj(g, named(g, 'Giant Test')[0]).controller, b.id);
});

test('Evangel of Heliod: a Soldier for each point of devotion to white', () => {
  const { g, a } = playing(2);
  put(g, a.id, 'Knight Test');
  lands(g, a.id, ...Array(6).fill('Plains'));
  cast(g, a.id, 'Evangel of Heliod'); settle(g);
  assert.equal(g.zones.battlefield.filter((u) => obj(g, u).token && /Soldier/.test(g.cardName(obj(g, u)))).length, 4); // {W}{W} + {W}{W}
});

test('Soulherder: blinks a creature at your end step and grows from it', () => {
  const { g, a } = playing(2);
  const s = put(g, a.id, 'Soulherder');
  const bear = put(g, a.id, 'Bear Test');
  toStep(g, a, 'end', (o) => o.value === bear || o.value === true || o.value === 'yes');
  assert.equal(obj(g, s).counters['+1/+1'], 1);
  assert.equal(named(g, 'Bear Test').length, 1);
});

test('Stoic Farmer: a Plains to hand, or onto the battlefield when behind on lands', () => {
  const { g, a, b } = playing(2);
  lands(g, a.id, 'Plains', 'Plains', 'Plains');
  lands(g, b.id, 'Forest', 'Forest', 'Forest', 'Forest');
  const before = named(g, 'Plains').length;
  cast(g, a.id, 'Stoic Farmer'); settle(g);
  assert.equal(named(g, 'Plains').length, before + 1);
  const g2 = playing(2);
  lands(g2.g, g2.a.id, 'Plains', 'Plains', 'Plains');
  const hand = zone(g2.g, g2.a.id, 'hand').filter((u) => g2.g.cardName(obj(g2.g, u)) === 'Plains').length;
  cast(g2.g, g2.a.id, 'Stoic Farmer'); settle(g2.g);
  assert.equal(zone(g2.g, g2.a.id, 'hand').filter((u) => g2.g.cardName(obj(g2.g, u)) === 'Plains').length, hand + 1);
});

test('Titania: a Forest, not a Plains, from the graveyard', () => {
  const { g, a } = playing(2);
  put(g, a.id, "Titania, Nature's Force");
  const f = toYard(g, a.id, 'Forest'), p = toYard(g, a.id, 'Plains');
  assert.equal(landPlayFrom(g, a.id, obj(g, f)), 'graveyard');
  assert.equal(landPlayFrom(g, a.id, obj(g, p)), null);
});

test('Skola Grovedancer: life when a land card hits your graveyard', () => {
  const { g, a } = playing(2);
  const s = put(g, a.id, 'Skola Grovedancer');
  lands(g, a.id, 'Forest', 'Forest', 'Forest');
  const lib = zone(g, a.id, 'library');
  const f = toHand(g, a.id, 'Plains'); const h = zone(g, a.id, 'hand'); h.splice(h.indexOf(f), 1); lib.unshift(f); obj(g, f).zone = 'library';
  g.act(a.id, { type: 'activate', uid: s, index: 0 }); settle(g);
  assert.equal(a.life, 21);
});

test('Vile Mutilator: each opponent sacrifices a nontoken enchantment, then a nontoken creature', () => {
  const { g, a, b } = playing(2);
  put(g, a.id, 'Bear Test');
  put(g, b.id, 'Aura Test'); put(g, b.id, 'Giant Test');
  lands(g, a.id, ...Array(7).fill('Swamp'));
  cast(g, a.id, 'Vile Mutilator', { sacrifice: named(g, 'Bear Test')[0] }); settle(g);
  assert.equal(named(g, 'Aura Test').length, 0);
  assert.equal(named(g, 'Giant Test').length, 0);
});

test('Noxious Gearhulk: destroy, and gain its toughness', () => {
  const { g, a, b } = playing(2);
  const giant = put(g, b.id, 'Giant Test');
  lands(g, a.id, ...Array(6).fill('Swamp'));
  cast(g, a.id, 'Noxious Gearhulk'); settle(g, (o) => o.value === giant || o.value === true || o.value === 'yes');
  assert.equal(named(g, 'Giant Test').length, 0);
  assert.equal(a.life, 25);
});

test('Deadbridge Chant: mills ten, then a random card back each upkeep', () => {
  const { g, a, b } = playing(2);
  lands(g, a.id, 'Swamp', 'Swamp', 'Swamp', 'Swamp', 'Forest', 'Forest');
  cast(g, a.id, 'Deadbridge Chant'); settle(g);
  const yard = zone(g, a.id, 'graveyard').length;
  assert.ok(yard >= 10);
  endTurn(g, a.id); settle(g);
  endTurn(g, b.id); settle(g);
  assert.equal(g.turn.active, a.id);
  assert.equal(zone(g, a.id, 'graveyard').length, yard - 1);
});
