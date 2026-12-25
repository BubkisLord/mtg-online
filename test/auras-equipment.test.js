// Rules system 5: Auras and Equipment. An Aura that needs another Aura on its creature (Daybreak Coronet), lure for "this creature or
// enchanted creature" (Noble Quarry), a bonus for this creature and the enchanted one (Eidolon of Countless Battles), "Whenever an
// Aura you control becomes attached to a creature you control" (Siona), an Equipment that jumps onto small creatures (Sword of the
// Squeak), Auras from the top of the library (Knickknack Ouphe), Equipment onto a Dwarf (Armed and Armored), and Dance of the Manse.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';
import { characteristics, hasKeyword } from '../server/game/layers.js';
import { combatRules } from '../server/game/combat.js';

const EXTRA = [
  ['Daybreak Coronet', '{W}{W}', 'Enchantment — Aura', 'Enchant creature with another Aura attached to it\nEnchanted creature gets +3/+3 and has first strike, vigilance, and lifelink.'],
  ['Noble Quarry', '{2}{G}', 'Enchantment Creature — Unicorn', 'Bestow {5}{G}\nAll creatures able to block this creature or enchanted creature do so.\nEnchanted creature gets +1/+1.', '1/1', ['Bestow']],
  ['Eidolon of Countless Battles', '{1}{W}{W}', 'Enchantment Creature — Spirit', 'Bestow {2}{W}{W}\nThis creature and enchanted creature each get +1/+1 for each creature you control and +1/+1 for each Aura you control.', '0/0', ['Bestow']],
  ['Siona, Captain of the Pyleas', '{1}{G}{W}', 'Legendary Creature — Human Soldier', 'When Siona enters, look at the top seven cards of your library. You may reveal an Aura card from among them and put it into your hand. Put the rest on the bottom of your library in a random order.\nWhenever an Aura you control becomes attached to a creature you control, create a 1/1 white Human Soldier creature token.', '2/3'],
  ['Sword of the Squeak', '{3}', 'Artifact — Equipment', 'Equipped creature gets +1/+1 for each creature you control with base power or toughness 1.\nWhenever a Hamster, Mouse, Rat, or Squirrel you control enters, you may attach this Equipment to that creature.\nEquip {2}', null, ['Equip']],
  ['Knickknack Ouphe', '{X}{G}', 'Creature — Ouphe', 'This creature enters with X +1/+1 counters on it.\nWhen this creature enters, reveal the top X cards of your library. You may put any number of Aura cards with mana value X or less from among them onto the battlefield. Then put all cards revealed this way that weren\'t put onto the battlefield on the bottom of your library in a random order.', '0/0'],
  ['Armed and Armored', '{1}{W}', 'Instant', 'Vehicles you control become artifact creatures until end of turn. Choose a Dwarf you control. Attach any number of Equipment you control to it.'],
  ['Dance of the Manse', '{X}{W}{U}', 'Sorcery', 'Return up to X target artifact and/or non-Aura enchantment cards each with mana value X or less from your graveyard to the battlefield. If X is 6 or more, those permanents are 4/4 creatures in addition to their other types.'],
  ['Pump Aura', '{W}', 'Enchantment — Aura', 'Enchant creature\nEnchanted creature gets +1/+1.'],
  ['Bear Test', '{1}{G}', 'Creature — Bear', '', '2/2'],
  ['Mouse Test', '{W}', 'Creature — Mouse', '', '1/1'],
  ['Dwarf Test', '{R}', 'Creature — Dwarf', '', '2/1'],
  ['Cart Test', '{2}', 'Artifact — Vehicle', 'Crew 1', '3/3', ['Crew']],
  ['Blade Test', '{1}', 'Artifact — Equipment', 'Equipped creature gets +1/+0.\nEquip {1}', null, ['Equip']],
  ['Relic Test', '{2}', 'Artifact', ''],
];
const db = dbWith(EXTRA);
const T = table(Object.fromEntries([...EXTRA.map((c) => [c[0], 3]), ['Pump Aura', 8], ['Forest', 10], ['Plains', 12], ['Island', 8], ['Mountain', 6]]), db);
const { playing, obj, lands, put, cast, zone, toHand } = T;
function settle(g, pick = null) {
  for (let i = 0; i < 80; i++) {
    const c = g.choices[0];
    if (c) { const o = (pick && c.options.filter((x) => pick(x, c))) || []; g.act(c.pid, { type: 'choose', id: c.id, values: o.length ? o.slice(0, c.max || 1).map((x) => x.value) : c.options.slice(0, Math.max(1, c.min || 0)).map((x) => x.value) }); continue; }
    if (g.priority) { g.tick(g.priority.endsAt); continue; }
    return;
  }
}
const toStep = (g, p, step, pick) => { for (let i = 0; i < 14 && g.turn.step !== step; i++) { try { g.act(p.id, { type: 'nextStep' }); } catch { /* */ } settle(g, pick); } settle(g, pick); };
const named = (g, n) => g.zones.battlefield.filter((u) => g.cardName(obj(g, u)).startsWith(n));
const auraOn = (g, pid, name, host) => { const u = put(g, pid, name); obj(g, u).attachedTo = host; return u; };
const toYard = (g, pid, name) => { const u = toHand(g, pid, name); const h = zone(g, pid, 'hand'); h.splice(h.indexOf(u), 1); zone(g, pid, 'graveyard').push(u); obj(g, u).zone = 'graveyard'; return u; };

test('statuses', () => {
  for (const [n] of EXTRA.slice(0, 8)) assert.equal(scriptStatus(db.named(n)), 'full', n);
});

test('Daybreak Coronet: only on a creature with another Aura', () => {
  const { g, a } = playing(2);
  const bear = put(g, a.id, 'Bear Test'), plain = put(g, a.id, 'Bear Test');
  auraOn(g, a.id, 'Pump Aura', bear);
  lands(g, a.id, 'Plains', 'Plains');
  const dc = toHand(g, a.id, 'Daybreak Coronet');
  assert.throws(() => g.act(a.id, { type: 'cast', uid: dc, targets: [plain] }));
  g.act(a.id, { type: 'cast', uid: dc, targets: [bear] }); settle(g);
  assert.equal(characteristics(g, obj(g, bear)).power, 6);
  assert.ok(hasKeyword(g, obj(g, bear), 'lifelink'));
});

test('Noble Quarry: creatures able to block the enchanted creature must', () => {
  const { g, a, b } = playing(2);
  const bear = put(g, a.id, 'Bear Test'); obj(g, bear).summoningSick = false;
  auraOn(g, a.id, 'Noble Quarry', bear);
  toStep(g, a, 'attackers');
  g.act(a.id, { type: 'attack', uid: bear, target: b.id }); g.act(a.id, { type: 'declareAttackers' }); settle(g);
  assert.deepEqual(combatRules(g, b.id)?.lure, [bear]);
});

test('Eidolon of Countless Battles: +1/+1 for each creature and each Aura, on itself and as an Aura', () => {
  const { g, a } = playing(2);
  const e = put(g, a.id, 'Eidolon of Countless Battles');
  const bear = put(g, a.id, 'Bear Test');
  auraOn(g, a.id, 'Pump Aura', bear);
  assert.equal(characteristics(g, obj(g, e)).power, 3, 'two creatures and one Aura');
});

test('Siona: a Human Soldier when an Aura you control becomes attached to your creature', () => {
  const { g, a } = playing(2);
  put(g, a.id, 'Siona, Captain of the Pyleas'); settle(g);
  const bear = put(g, a.id, 'Bear Test');
  lands(g, a.id, 'Plains');
  cast(g, a.id, 'Pump Aura', { targets: [bear] }); settle(g);
  assert.equal(named(g, 'Human Soldier').length, 1);
});

test('Sword of the Squeak: jumps onto an entering Mouse and counts base 1s', () => {
  const { g, a } = playing(2);
  const sw = put(g, a.id, 'Sword of the Squeak');
  lands(g, a.id, 'Plains');
  cast(g, a.id, 'Mouse Test'); settle(g, (o) => o.value === 'yes' || o.value === true);
  const m = named(g, 'Mouse Test')[0];
  assert.equal(obj(g, sw).attachedTo, m);
  assert.equal(characteristics(g, obj(g, m)).power, 2);
});

test('Knickknack Ouphe: Auras from the top X onto the battlefield', () => {
  const { g, a } = playing(2);
  put(g, a.id, 'Bear Test');
  const tops = [toHand(g, a.id, 'Pump Aura'), toHand(g, a.id, 'Relic Test')];
  for (const u of tops) { const h = zone(g, a.id, 'hand'); h.splice(h.indexOf(u), 1); zone(g, a.id, 'library').unshift(u); obj(g, u).zone = 'library'; }
  lands(g, a.id, 'Forest', 'Forest', 'Forest');
  cast(g, a.id, 'Knickknack Ouphe', { x: 2 }); settle(g, (o) => /Pump Aura/.test(o.label || ''));
  assert.ok(g.zones.battlefield.some((u) => g.cardName(obj(g, u)) === 'Pump Aura' && obj(g, u).attachedTo));
});

test('Armed and Armored: Vehicles become creatures; Equipment onto a Dwarf', () => {
  const { g, a } = playing(2);
  const cart = put(g, a.id, 'Cart Test'), dw = put(g, a.id, 'Dwarf Test'), bl = put(g, a.id, 'Blade Test');
  lands(g, a.id, 'Plains', 'Plains');
  cast(g, a.id, 'Armed and Armored'); settle(g, (o) => o.value === bl);
  assert.ok(characteristics(g, obj(g, cart)).creature);
  assert.equal(obj(g, bl).attachedTo, dw);
});

test('Dance of the Manse: up to X with mana value X or less; 4/4 creatures at 6', () => {
  const { g, a } = playing(2);
  const r = toYard(g, a.id, 'Relic Test');
  lands(g, a.id, ...Array(6).fill('Plains'), 'Island', 'Plains');
  g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Dance of the Manse'), x: 6, targets: [r] }); settle(g);
  const back = named(g, 'Relic Test')[0];
  assert.ok(back);
  assert.ok(characteristics(g, obj(g, back)).creature);
  assert.equal(characteristics(g, obj(g, back)).power, 4);
});
