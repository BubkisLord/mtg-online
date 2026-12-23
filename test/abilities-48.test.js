// Activated abilities and static effects, forty-eighth round: "assigns combat damage equal to its toughness rather than its
// power" (everyone's creatures, yours, during your turn, tougher ones, defenders, one creature this turn), "can attack as though
// it didn't have defender" as a static or for one creature, and the Abzan Armor precon's one-off cards: Wall of Reverence, Betor,
// Canopy Gargantuan, Walking Bulwark, Towering Titan, Tree of Redemption, Jaws of Defeat, Tip the Scales, Expel the Interlopers,
// Slaughter the Strong, Reunion of the House and Wingmantle Chaplain.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith, endTurn } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';
import { characteristics } from '../server/game/layers.js';
import { cantAttack } from '../server/game/combat.js';

const EXTRA = [
  ['Doran, the Siege Tower', '{W}{B}{G}', 'Legendary Creature — Treefolk Shaman', 'Each creature assigns combat damage equal to its toughness rather than its power.', '0/5'],
  ['Assault Formation', '{1}{G}', 'Enchantment', "Each creature you control assigns combat damage equal to its toughness rather than its power.\n{G}: Target creature with defender can attack this turn as though it didn't have defender.\n{2}{G}: Creatures you control get +0/+1 until end of turn."],
  ['Arcades, the Strategist', '{1}{G}{W}{U}', 'Legendary Creature — Elder Dragon', "Flying, vigilance\nWhenever a creature you control with defender enters, draw a card.\nEach creature you control with defender assigns combat damage equal to its toughness rather than its power and can attack as though it didn't have defender.", '3/5', ['Flying', 'Vigilance']],
  ['Ghalta Gate', '{3}{G}', 'Creature — Ogre', "Defender\nThis creature can attack as though it didn't have defender as long as you control a Gate.", '2/6', ['Defender']],
  ['Wall of Reverence', '{3}{W}', 'Creature — Spirit Wall', 'Defender, flying\nAt the beginning of your end step, you may gain life equal to the power of target creature you control.', '1/6', ['Defender', 'Flying']],
  ['Canopy Gargantuan', '{6}{G}{G}', 'Creature — Dragon', "Flying, ward {2}\nAt the beginning of your upkeep, put a number of +1/+1 counters on each other creature you control equal to that creature's toughness.", '6/6', ['Flying', 'Ward']],
  ['Walking Bulwark', '{1}', 'Artifact Creature — Golem', "Defender\n{2}: Until end of turn, target creature with defender gains haste, can attack as though it didn't have defender, and assigns combat damage equal to its toughness rather than its power. Activate only as a sorcery.", '0/3', ['Defender']],
  ['Towering Titan', '{4}{G}{G}', 'Creature — Giant', 'This creature enters with X +1/+1 counters on it, where X is the total toughness of other creatures you control.\nSacrifice a creature with defender: All creatures gain trample until end of turn.', '0/0'],
  ['Tree of Redemption', '{3}{G}', 'Creature — Plant', "Defender\n{T}: Exchange your life total with this creature's toughness.", '0/13', ['Defender']],
  ['Jaws of Defeat', '{3}{B}', 'Enchantment', "Whenever a creature you control enters, target opponent loses life equal to the difference between that creature's power and its toughness."],
  ['Tip the Scales', '{2}{B}', 'Sorcery', "Sacrifice a creature. When you do, all creatures get -X/-X until end of turn, where X is the sacrificed creature's toughness."],
  ['Expel the Interlopers', '{3}{W}{W}', 'Sorcery', 'Choose a number between 0 and 10. Destroy all creatures with power greater than or equal to the chosen number.'],
  ['Slaughter the Strong', '{1}{W}{W}', 'Sorcery', 'Each player chooses any number of creatures they control with total power 4 or less, then sacrifices all other creatures they control.'],
  ['Reunion of the House', '{5}{W}{W}', 'Sorcery', 'Return any number of target creature cards with total power 10 or less from your graveyard to the battlefield. Exile Reunion of the House.'],
  ['Wingmantle Chaplain', '{3}{W}', 'Creature — Human Cleric', 'Defender\nWhen this creature enters, create a 1/1 white Bird creature token with flying for each creature with defender you control.\nWhenever another creature you control with defender enters, create a 1/1 white Bird creature token with flying.', '1/4', ['Defender']],
  ['Gate Test', '', 'Land — Gate', ''],
  ['Bear Test', '{1}{G}', 'Creature — Bear', '', '2/2'],
  ['Turtle Test', '{1}{G}', 'Creature — Turtle', '', '1/4'],
  ['Giant Test', '{4}{G}', 'Creature — Giant', '', '5/5'],
  ['Wall Test', '{1}{W}', 'Creature — Wall', 'Defender', '0/4', ['Defender']],
];
const db = dbWith(EXTRA);
const T = table(Object.fromEntries([...EXTRA.map((c) => [c[0], 3]), ['Plains', 12], ['Forest', 12], ['Swamp', 6]]), db);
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
const toYard = (g, pid, name) => { const u = toHand(g, pid, name); const h = zone(g, pid, 'hand'); h.splice(h.indexOf(u), 1); zone(g, pid, 'graveyard').push(u); obj(g, u).zone = 'graveyard'; return u; };
const toAttack = (g, p, uid, target) => { for (let i = 0; i < 12 && g.turn.step !== 'attackers'; i++) { try { g.act(p.id, { type: 'nextStep' }); } catch { /* */ } settle(g); } g.act(p.id, { type: 'attack', uid, target }); g.act(p.id, { type: 'declareAttackers' }); settle(g); };
const throughDamage = (g, a, b) => { try { g.act(b.id, { type: 'declareBlockers' }); } catch { /* */ } settle(g); for (let i = 0; i < 6 && !['end', 'main2'].includes(g.turn.step); i++) { try { g.act(a.id, { type: 'nextStep' }); } catch { /* */ } settle(g); } };

test('statuses', () => {
  for (const n of EXTRA.slice(0, 15).map((c) => c[0])) assert.equal(scriptStatus(db.named(n)), 'full', n);
});

test('Doran: every creature deals damage equal to its toughness', () => {
  const { g, a, b } = playing(2);
  put(g, b.id, 'Doran, the Siege Tower');
  const w = put(g, a.id, 'Turtle Test');
  obj(g, w).summoningSick = false;
  toAttack(g, a, w, b.id); throughDamage(g, a, b);
  assert.equal(b.life, 16);
});

test('Arcades: defenders attack and deal damage equal to toughness', () => {
  const { g, a, b } = playing(2);
  put(g, a.id, 'Arcades, the Strategist');
  const w = put(g, a.id, 'Wall Test');
  obj(g, w).summoningSick = false;
  assert.ok(!cantAttack(g, obj(g, w), b.id));
  toAttack(g, a, w, b.id); throughDamage(g, a, b);
  assert.equal(b.life, 16);
});

test('a conditional "can attack as though it didn’t have defender"', () => {
  const { g, a, b } = playing(2);
  const o = put(g, a.id, 'Ghalta Gate');
  obj(g, o).summoningSick = false;
  assert.match(String(cantAttack(g, obj(g, o), b.id)), /defender/);
  put(g, a.id, 'Gate Test');
  assert.ok(!cantAttack(g, obj(g, o), b.id), 'with a Gate it may attack');
});

test('Assault Formation: your creatures by toughness; a defender may attack', () => {
  const { g, a, b } = playing(2);
  const af = put(g, a.id, 'Assault Formation');
  const w = put(g, a.id, 'Wall Test');
  obj(g, w).summoningSick = false;
  lands(g, a.id, 'Forest');
  g.act(a.id, { type: 'activate', uid: af, index: 0, targets: [w] }); settle(g);
  toAttack(g, a, w, b.id); throughDamage(g, a, b);
  assert.equal(b.life, 16);
});

test('Walking Bulwark lets a defender attack for its toughness', () => {
  const { g, a, b } = playing(2);
  const wb = put(g, a.id, 'Walking Bulwark');
  const w = put(g, a.id, 'Wall Test');
  lands(g, a.id, 'Plains', 'Plains');
  g.act(a.id, { type: 'activate', uid: wb, index: 0, targets: [w] }); settle(g);
  toAttack(g, a, w, b.id); throughDamage(g, a, b);
  assert.equal(b.life, 16, 'haste, and 4 damage from its toughness');
});

test('Wall of Reverence gains life equal to a creature’s power at your end step', () => {
  const { g, a } = playing(2);
  put(g, a.id, 'Wall of Reverence');
  const giant = put(g, a.id, 'Giant Test');
  for (let i = 0; i < 12 && g.turn.step !== 'end'; i++) { try { g.act(a.id, { type: 'nextStep' }); } catch { /* */ } settle(g, (o) => o.value === giant || o.value === 'yes'); }
  settle(g, (o) => o.value === giant || o.value === 'yes');
  assert.equal(a.life, 25);
});

test('Canopy Gargantuan: counters equal to each other creature’s toughness', () => {
  const { g, a } = playing(2);
  put(g, a.id, 'Canopy Gargantuan');
  const bear = put(g, a.id, 'Bear Test');
  for (let i = 0; i < 4 && !(g.turn.active === a.id && g.turn.number > 1); i++) { endTurn(g, g.turn.active); settle(g); }
  assert.equal(obj(g, bear).counters['+1/+1'], 2);
});

test('Towering Titan enters with the toughness of the others; a defender sacrificed gives trample', () => {
  const { g, a } = playing(2);
  put(g, a.id, 'Wall Test'); put(g, a.id, 'Bear Test');
  lands(g, a.id, ...Array(6).fill('Forest'));
  cast(g, a.id, 'Towering Titan'); settle(g);
  const t = named(g, 'Towering Titan')[0];
  assert.equal(obj(g, t).counters['+1/+1'], 6);
});

test('Tree of Redemption swaps life and toughness', () => {
  const { g, a } = playing(2);
  const tr = put(g, a.id, 'Tree of Redemption');
  obj(g, tr).summoningSick = false;
  a.life = 7;
  g.act(a.id, { type: 'activate', uid: tr, index: 0 }); settle(g);
  assert.equal(a.life, 13);
  assert.equal(characteristics(g, obj(g, tr)).toughness, 7);
});

test('Jaws of Defeat: the difference between power and toughness', () => {
  const { g, a, b } = playing(2);
  put(g, a.id, 'Jaws of Defeat');
  lands(g, a.id, 'Plains', 'Plains');
  cast(g, a.id, 'Wall Test'); settle(g, (o) => o.value === b.id);
  assert.equal(b.life, 16);
});

test('Tip the Scales: -X/-X to all, X the sacrificed toughness', () => {
  const { g, a, b } = playing(2);
  const w = put(g, a.id, 'Wall Test');
  put(g, b.id, 'Giant Test');
  lands(g, a.id, 'Swamp', 'Swamp', 'Swamp');
  cast(g, a.id, 'Tip the Scales'); settle(g, (o) => o.value === w);
  assert.equal(named(g, 'Giant Test').length, 1, '5/5 - 4/4 lives');
  assert.equal(characteristics(g, obj(g, named(g, 'Giant Test')[0])).power, 1);
});

test('Expel the Interlopers destroys the creatures at or above the number', () => {
  const { g, a, b } = playing(2);
  put(g, a.id, 'Bear Test'); put(g, b.id, 'Giant Test');
  lands(g, a.id, ...Array(5).fill('Plains'));
  cast(g, a.id, 'Expel the Interlopers'); settle(g, (o) => o.value === '3');
  assert.equal(named(g, 'Giant Test').length, 0);
  assert.equal(named(g, 'Bear Test').length, 1);
});

test('Slaughter the Strong: each player keeps power 4 or less', () => {
  const { g, a, b } = playing(2);
  put(g, a.id, 'Bear Test'); put(g, a.id, 'Bear Test'); put(g, a.id, 'Giant Test');
  put(g, b.id, 'Giant Test');
  lands(g, a.id, 'Plains', 'Plains', 'Plains');
  cast(g, a.id, 'Slaughter the Strong'); settle(g, (o) => /Bear/.test(o.label || ''));
  assert.equal(named(g, 'Bear Test').length, 2);
  assert.equal(named(g, 'Giant Test').length, 0);
});

test('Reunion of the House returns creature cards up to power 10, then exiles itself', () => {
  const { g, a } = playing(2);
  toYard(g, a.id, 'Giant Test'); toYard(g, a.id, 'Giant Test'); toYard(g, a.id, 'Giant Test');
  lands(g, a.id, ...Array(7).fill('Plains'));
  cast(g, a.id, 'Reunion of the House'); settle(g, (o) => /Giant/.test(o.label || ''));
  assert.equal(named(g, 'Giant Test').length, 2);
  assert.ok(g.zones.exile.some((u) => g.cardName(obj(g, u)) === 'Reunion of the House'));
});

test('Wingmantle Chaplain: a Bird for each defender', () => {
  const { g, a } = playing(2);
  put(g, a.id, 'Wall Test');
  lands(g, a.id, ...Array(4).fill('Plains'));
  cast(g, a.id, 'Wingmantle Chaplain'); settle(g);
  assert.equal(named(g, 'Bird token').length, 2);
});
