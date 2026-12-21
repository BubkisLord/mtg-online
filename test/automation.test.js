// Card automation, third round: the work begun on the wip-card-automation branch (modal "one or
// more" / "one or both" spells, discard, mass removal by filter, Affinity, Changeling, mill, the
// monarch, triggers that watch other permanents) and additional combat phases, keywords gained on
// triggers, upkeep effects and multi-line spells.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith, endTurn } from './helpers.js';
import { draftScript } from '../server/cards/drafter.js';
import { scriptStatus } from '../server/cards/status.js';
import { characteristics, hasKeyword } from '../server/game/layers.js';

// Real cards (oracle text as Scryfall has it) and a few test ones for wordings many cards share.
export const EXTRA = [
  ['Relentless Assault', '{2}{R}{R}', 'Sorcery', 'Untap all creatures that attacked this turn. After this main phase, there is an additional combat phase followed by an additional main phase.'],
  ['Aurelia, the Warleader', '{2}{R}{R}{W}{W}', 'Legendary Creature — Angel', 'Flying, vigilance, haste\nWhenever Aurelia attacks for the first time each turn, untap all creatures you control. After this phase, there is an additional combat phase.', '3/4', ['Flying', 'Vigilance', 'Haste']],
  ['Merfolk Looter', '{1}{U}', 'Creature — Merfolk Rogue', '{T}: Draw a card, then discard a card.', '1/1'],
  ['Tormenting Voice', '{1}{R}', 'Sorcery', 'As an additional cost to cast this spell, discard a card.\nDraw two cards.'],
  ['Farewell', '{4}{W}{W}', 'Sorcery', 'Choose one or more —\n• Exile all artifacts.\n• Exile all creatures.\n• Exile all enchantments.\n• Exile all graveyards.'],
  ['Frogmite', '{4}', 'Artifact Creature — Frog', 'Affinity for artifacts (This spell costs {1} less to cast for each artifact you control.)', '2/2', ['Affinity']],
  ['Avian Changeling', '{2}{W}', 'Creature — Shapeshifter', 'Changeling (This card is every creature type.)\nFlying', '2/2', ['Changeling', 'Flying']],
  ['Impact Tremors', '{1}{R}', 'Enchantment', 'Whenever a creature you control enters, Impact Tremors deals 1 damage to each opponent.'],
  ['Thought Scour', '{U}', 'Instant', 'Target player mills two cards. (They put the top two cards of their library into their graveyard.)\nDraw a card.'],
  ["Ajani's Pridemate", '{1}{W}', 'Creature — Cat Soldier', "Whenever you gain life, put a +1/+1 counter on Ajani's Pridemate.", '2/2'],
  ['Crown Test', '{2}{W}', 'Creature — Human Noble', 'When this creature enters, you become the monarch.', '2/2'],
  ['Haste Test', '{1}{R}', 'Enchantment', 'Whenever another creature you control enters, it gains haste until end of turn.'],
  ['Trample Test', '{3}{G}', 'Creature — Beast', 'Whenever this creature attacks, it gets +2/+0 and gains trample until end of turn.', '3/3'],
  ['Rally Test', '{2}{R}', 'Creature — Human Warrior', 'At the beginning of combat on your turn, target creature you control gets +1/+0 and gains first strike until end of turn.', '2/2'],
  ['Growth Test', '{1}{G}', 'Creature — Beast', 'At the beginning of your upkeep, put a +1/+1 counter on this creature.', '1/1'],
  ['Raid Test', '{2}{U}', 'Creature — Human Pirate', 'Whenever one or more creatures you control deal combat damage to a player, draw a card.', '2/2'],
  ['Wave Test', '{3}{W}', 'Sorcery', 'Choose one or both —\n• Destroy all creatures with mana value 3 or less.\n• You gain 4 life.'],
];
const db = dbWith(EXTRA);
const NAMES = [...EXTRA.map((c) => c[0]), 'Grizzly Bears', 'Serra Angel', 'Goblin Chieftain', 'Ornithopter', 'Mind Rot', 'Hill Giant', 'Lightning Bolt', 'Pacifism'];
const T = table(Object.fromEntries(NAMES.map((n) => [n, 2]).concat([['Plains', 10], ['Island', 10], ['Swamp', 10], ['Mountain', 10], ['Forest', 10]])), db);
const { playing, zone, obj, toHand, put, lands, cast, resolveAll, choiceOf, choose, life, onField } = T;

// Answer whatever is asked (first options) and let windows run out, until nothing is pending.
function settleAll(g) {
  for (let i = 0; i < 40; i++) {
    if (g.choices.length) { const c = g.choices[0]; g.act(c.pid, { type: 'choose', id: c.id, values: c.options.slice(0, c.min || 1).map((o) => o.value) }); continue; }
    if (g.priority) { g.tick(g.priority.endsAt); continue; }
    return;
  }
}
const attackWith = (g, p, uids, target) => {
  for (const u of uids) g.act(p.id, { type: 'attack', uid: u, target: target.id });
  g.act(p.id, { type: 'declareAttackers' });
  settleAll(g);
};
const noBlocks = (g, d) => { g.act(d.id, { type: 'declareBlockers' }); settleAll(g); };

test('the drafts: extra combats, untaps, discard costs, multi-line spells, batches, first attacks', () => {
  const d = (name) => draftScript(db.named(name));
  assert.deepEqual(d('Relentless Assault').spell[0].do, [{ untapAll: 'creature.attackedThisTurn' }, { extraCombat: { n: 1, main: true } }]);
  const aurelia = d('Aurelia, the Warleader').triggers[0];
  assert.deepEqual([aurelia.on, aurelia.first, aurelia.do], ['attacks', true, [{ untapAll: 'creature.you' }, { extraCombat: 1 }]]);
  assert.deepEqual(d('Merfolk Looter').activated[0].do, [{ draw: 1 }, { discard: 1 }]);
  assert.deepEqual(d('Tormenting Voice'), { status: 'full', drafted: true, additional: { discard: 1 }, spell: [{ do: [{ draw: 2 }] }] });
  assert.deepEqual(d('Thought Scour').spell, [{ target: 'player', do: [{ mill: 2, to: 'target' }, { draw: 1 }] }], 'two lines, one part');
  const farewell = d('Farewell');
  assert.deepEqual([farewell.choose, farewell.chooseMin, farewell.modes.length], [4, 1, 4]);
  assert.deepEqual(farewell.modes[3].do, [{ exileGraveyard: true, to: 'eachPlayer' }]);
  assert.deepEqual(d('Wave Test').modes[0].do, [{ destroyAll: { filter: 'creature.mvLe3' } }]);
  assert.deepEqual([d('Wave Test').choose, d('Wave Test').chooseMin], [2, 1]);
  assert.equal(scriptStatus(db.named('Frogmite')), 'full');
  assert.equal(scriptStatus(db.named('Avian Changeling')), 'full');
  const raid = d('Raid Test').triggers[0];
  assert.deepEqual([raid.on, raid.who, raid.batch], ['combatDamagePlayer', 'creature.you', true]);
  assert.deepEqual(d('Haste Test').triggers[0], { on: 'etb', who: 'creature.you.other', do: [{ grantKeyword: 'haste', to: 'eventObject' }], text: 'It gains haste until end of turn.' });
  assert.deepEqual(d("Ajani's Pridemate").triggers[0].on, 'youGainLife');
  assert.deepEqual(draftScript({ name: 'X', type: 'Instant', layout: 'normal', text: 'Destroy target creature.\nTap target land.' })?.spell?.[0], { do: [{ destroy: true, to: 'target1' }, { tap: true, to: 'target2' }], target: 'creature', target2: 'land' }, 'two targets across the lines: one each (round 16)');
});

test('Relentless Assault: the attackers untap, then another combat and another main phase', () => {
  const { g, a, b } = playing();
  const bears = put(g, a.id, 'Grizzly Bears');
  const giant = put(g, a.id, 'Hill Giant');
  lands(g, a.id, 'Mountain', 'Mountain', 'Mountain', 'Mountain');
  g.act(a.id, { type: 'nextStep', to: 'attackers' });
  attackWith(g, a, [bears], b);
  noBlocks(g, b);
  g.act(a.id, { type: 'combatDamage' });
  g.act(a.id, { type: 'nextStep' });
  assert.equal(g.turn.step, 'main2');
  assert.equal(life(g, b), 18);
  assert.ok(obj(g, bears).tapped);
  cast(g, a.id, 'Relentless Assault');
  resolveAll(g);
  assert.equal(obj(g, bears).tapped, false, 'the creature that attacked untapped');
  assert.equal(obj(g, giant).tapped, false);
  g.act(a.id, { type: 'nextStep' });
  settleAll(g);
  assert.equal(g.turn.step, 'attackers', 'an additional combat after this main phase');
  assert.equal(g.turn.combats, 2);
  attackWith(g, a, [bears, giant], b);
  noBlocks(g, b);
  g.act(a.id, { type: 'combatDamage' });
  assert.equal(life(g, b), 13);
  g.act(a.id, { type: 'nextStep' });
  assert.equal(g.turn.step, 'main2', 'then an additional main phase');
  g.act(a.id, { type: 'nextStep' });
  settleAll(g);
  assert.ok(['end', 'cleanup'].includes(g.turn.step) || g.turn.active === b.id, `the turn goes on to its end (${g.turn.step})`);
});

test('extra combat cast in the first main phase: combat, main, then the usual combat and main 2', () => {
  const { g, a, b } = playing();
  const bears = put(g, a.id, 'Grizzly Bears');
  lands(g, a.id, 'Mountain', 'Mountain', 'Mountain', 'Mountain');
  cast(g, a.id, 'Relentless Assault');
  resolveAll(g);
  const steps = [];
  let combats = 0;
  for (let i = 0; i < 30 && g.turn.active === a.id; i++) {
    steps.push(g.turn.step);
    combats = Math.max(combats, g.turn.combats || 0);
    if (g.turn.step === 'attackers' && g.combat && !g.combat.declared) { attackWith(g, a, [bears], b); continue; }
    if (g.turn.step === 'blockers' && g.combat?.declared && !g.combat.blocksDone.includes(b.id)) { noBlocks(g, b); continue; }
    if (g.turn.step === 'damage' && !g.combat?.damage) { g.act(a.id, { type: 'combatDamage' }); continue; }
    if (g.turn.step === 'end' || g.turn.step === 'cleanup') break;
    g.act(a.id, { type: 'nextStep' });
    settleAll(g);
  }
  assert.equal(combats, 2, `two combats (${steps.join(' ')})`);
  assert.equal(steps[1], 'attackers', 'the additional combat comes first');
  assert.ok(steps.includes('main2'), 'then a main phase');
  assert.equal(life(g, b), 18, 'the Bears attacked once: still tapped for the usual combat');
});

test('Aurelia: the first attack untaps your creatures and adds a combat; the second attack does not', () => {
  const { g, a, b } = playing();
  const aurelia = put(g, a.id, 'Aurelia, the Warleader');
  const bears = put(g, a.id, 'Grizzly Bears');
  g.act(a.id, { type: 'nextStep', to: 'attackers' });
  attackWith(g, a, [aurelia, bears], b);
  assert.equal(obj(g, bears).tapped, false, 'untapped by the trigger');
  noBlocks(g, b);
  g.act(a.id, { type: 'combatDamage' });
  assert.equal(life(g, b), 15);
  g.act(a.id, { type: 'nextStep' });
  settleAll(g);
  assert.equal(g.turn.step, 'attackers', 'the additional combat');
  attackWith(g, a, [aurelia, bears], b);
  assert.equal(obj(g, bears).tapped, true, 'no second untap');
  assert.deepEqual(g.zones.stack, [], 'no trigger on the second attack');
  noBlocks(g, b);
  g.act(a.id, { type: 'combatDamage' });
  assert.equal(life(g, b), 10);
  g.act(a.id, { type: 'nextStep' });
  assert.equal(g.turn.step, 'main2', 'no third combat');
});

test('triggers that give keywords: on attacking, at the beginning of combat, to creatures entering', () => {
  const { g, a, b } = playing();
  const beast = put(g, a.id, 'Trample Test');
  const rally = put(g, a.id, 'Rally Test');
  put(g, a.id, 'Haste Test');
  lands(g, a.id, 'Forest', 'Forest');
  cast(g, a.id, 'Grizzly Bears');
  resolveAll(g);
  settleAll(g);
  const bears = onField(g, 'Grizzly Bears')[0];
  assert.ok(hasKeyword(g, obj(g, bears), 'haste'), 'Haste Test: the Bears gain haste');
  assert.ok(!hasKeyword(g, obj(g, beast), 'haste'));
  g.act(a.id, { type: 'nextStep', to: 'attackers' });
  settleAll(g);
  if (g.turn.step !== 'attackers') g.act(a.id, { type: 'nextStep', to: 'attackers' }); // the trigger stopped play at the beginning of combat
  const fs = [beast, rally, bears].filter((u) => hasKeyword(g, obj(g, u), 'first strike'));
  assert.equal(fs.length, 1, 'Rally Test: one creature gains first strike at the beginning of combat');
  attackWith(g, a, [beast, bears], b);
  const c = characteristics(g, obj(g, beast));
  assert.ok(c.keywords.has('trample'), 'it gains trample when it attacks');
  assert.equal(c.power, fs[0] === beast ? 6 : 5);
  // at the end of the turn they all wear off
  noBlocks(g, b);
  g.act(a.id, { type: 'combatDamage' });
  g.act(a.id, { type: 'endTurn' });
  settleAll(g);
  assert.ok(!hasKeyword(g, obj(g, beast), 'trample'));
  assert.ok(!hasKeyword(g, obj(g, bears), 'haste'));
});

test('upkeep: a counter each of your upkeeps; gaining life grows the Pridemate', () => {
  const { g, a, b } = playing();
  const grow = put(g, a.id, 'Growth Test');
  const cat = put(g, a.id, "Ajani's Pridemate");
  lands(g, a.id, 'Plains', 'Plains');
  const start = g.turn.number;
  for (let i = 0; i < 60 && !(g.turn.active === a.id && g.turn.number > start && g.turn.step === 'main1'); i++) {
    if (g.choices.length || g.priority) { settleAll(g); continue; }
    if (g.turn.active === a.id && g.turn.number > start) g.act(a.id, { type: 'nextStep' });
    else endTurn(g, g.turn.active);
  }
  assert.equal(obj(g, grow).counters['+1/+1'], 1, 'one counter on its controller\'s upkeep, none on the opponent\'s');
  // a life gain puts a counter on the Pridemate
  g.act(a.id, { type: 'life', pid: a.id, delta: 3 });
  settleAll(g);
  assert.equal(obj(g, cat).counters['+1/+1'], 1);
  assert.ok(b);
});

test('one or more creatures deal combat damage: one draw for the batch', () => {
  const { g, a, b } = playing();
  put(g, a.id, 'Raid Test');
  const x = put(g, a.id, 'Grizzly Bears');
  const y = put(g, a.id, 'Hill Giant');
  g.act(a.id, { type: 'nextStep', to: 'attackers' });
  attackWith(g, a, [x, y], b);
  noBlocks(g, b);
  const hand = zone(g, a.id, 'hand').length;
  g.act(a.id, { type: 'combatDamage' });
  settleAll(g);
  assert.equal(zone(g, a.id, 'hand').length, hand + 1, 'one card for both creatures');
});

test('Impact Tremors and the monarch: watchers and a drawn card at the end step', () => {
  const { g, a, b } = playing();
  put(g, a.id, 'Impact Tremors');
  lands(g, a.id, 'Plains', 'Plains', 'Plains');
  cast(g, a.id, 'Crown Test');
  resolveAll(g);
  settleAll(g);
  assert.equal(life(g, b), 19, 'Impact Tremors: 1 damage as the creature enters');
  assert.equal(g.monarch, a.id);
  const hand = zone(g, a.id, 'hand').length;
  g.act(a.id, { type: 'nextStep', to: 'end' });
  settleAll(g);
  assert.equal(zone(g, a.id, 'hand').length, hand + 1, 'the monarch draws at the end step');
  // combat damage to the monarch takes it
  for (let i = 0; i < 20 && g.turn.active !== b.id; i++) { if (g.priority || g.choices.length) settleAll(g); else endTurn(g, g.turn.active); }
  for (let i = 0; i < 20 && g.turn.step !== 'main1'; i++) { if (g.priority || g.choices.length) settleAll(g); else g.act(b.id, { type: 'nextStep' }); }
  const bb = put(g, b.id, 'Grizzly Bears');
  g.act(b.id, { type: 'nextStep', to: 'attackers' });
  attackWith(g, b, [bb], a);
  g.act(a.id, { type: 'declareBlockers' });
  settleAll(g);
  g.act(b.id, { type: 'combatDamage' });
  assert.equal(g.monarch, b.id);
});

test('discard: Merfolk Looter, Mind Rot, and Tormenting Voice\'s discard as a cost', () => {
  const { g, a, b } = playing();
  const looter = put(g, a.id, 'Merfolk Looter');
  const hand0 = zone(g, a.id, 'hand').length;
  g.act(a.id, { type: 'activate', uid: looter, index: 0 });
  resolveAll(g);
  const c = choiceOf(g, a.id);
  assert.ok(c, 'asked which card to discard');
  choose(g, a.id, [c.options[0].value]);
  resolveAll(g);
  assert.equal(zone(g, a.id, 'hand').length, hand0, 'drew one, discarded one');
  // Mind Rot: target player discards two (they choose)
  lands(g, a.id, 'Swamp', 'Swamp', 'Swamp', 'Mountain', 'Mountain');
  const bHand = zone(g, b.id, 'hand').length;
  cast(g, a.id, 'Mind Rot', { targets: [b.id] });
  resolveAll(g);
  const cb = choiceOf(g, b.id);
  if (cb) { choose(g, b.id, cb.options.slice(0, 2).map((o) => o.value)); resolveAll(g); }
  assert.equal(zone(g, b.id, 'hand').length, bHand - 2);
  // Tormenting Voice: refused without a card to discard; with one, it goes and two are drawn
  lands(g, a.id, 'Mountain', 'Mountain');
  const voice = toHand(g, a.id, 'Tormenting Voice');
  T.throwsGame(() => g.act(a.id, { type: 'cast', uid: voice }), /discard/);
  const other = zone(g, a.id, 'hand').find((u) => u !== voice);
  const before = zone(g, a.id, 'hand').length;
  const yard = zone(g, a.id, 'graveyard').length;
  g.act(a.id, { type: 'cast', uid: voice, discard: other });
  assert.equal(zone(g, a.id, 'graveyard').length, yard + 1, 'the discarded card');
  assert.ok(!zone(g, a.id, 'hand').includes(other));
  resolveAll(g);
  assert.equal(zone(g, a.id, 'hand').length, before - 2 + 2);
  assert.ok(g.stateFor(a.id));
});

test('Farewell: any of its modes; Wave Test: one or both; mill and draw', () => {
  const { g, a, b } = playing();
  const bears = put(g, b.id, 'Grizzly Bears');
  const angel = put(g, b.id, 'Serra Angel');
  const pac = put(g, a.id, 'Pacifism');
  const bird = put(g, a.id, 'Ornithopter');
  lands(g, a.id, 'Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Island', 'Island');
  T.throwsGame(() => cast(g, a.id, 'Farewell', { modes: [] }), /choose/i);
  cast(g, a.id, 'Farewell', { modes: [0, 2] });
  resolveAll(g);
  assert.deepEqual(onField(g, 'Pacifism'), []);
  assert.deepEqual(onField(g, 'Ornithopter'), []);
  assert.equal(onField(g, 'Grizzly Bears').length, 1, 'creatures stay: that mode was not chosen');
  // Thought Scour: two milled, one drawn
  lands(g, a.id, 'Island');
  const lib = zone(g, b.id, 'library').length;
  const scour = toHand(g, a.id, 'Thought Scour');
  const hand = zone(g, a.id, 'hand').length;
  cast(g, a.id, 'Thought Scour', { uid: scour, targets: [b.id] });
  resolveAll(g);
  assert.equal(zone(g, b.id, 'library').length, lib - 2);
  assert.equal(zone(g, a.id, 'hand').length, hand, 'cast one, drew one');
  assert.ok(bears && angel);
});

test('Wave Test: creatures with mana value 3 or less die, the rest stay', () => {
  const { g, a, b } = playing();
  put(g, b.id, 'Grizzly Bears');
  put(g, b.id, 'Serra Angel');
  lands(g, a.id, 'Plains', 'Plains', 'Plains', 'Plains');
  const l0 = life(g, a);
  cast(g, a.id, 'Wave Test', { modes: [0, 1] });
  resolveAll(g);
  assert.deepEqual(onField(g, 'Grizzly Bears'), []);
  assert.equal(onField(g, 'Serra Angel').length, 1);
  assert.equal(life(g, a), l0 + 4);
});

test('Affinity and Changeling', () => {
  const { g, a } = playing();
  put(g, a.id, 'Ornithopter');
  put(g, a.id, 'Ornithopter');
  lands(g, a.id, 'Island', 'Island');
  const frog = toHand(g, a.id, 'Frogmite');
  g.act(a.id, { type: 'cast', uid: frog });
  resolveAll(g);
  assert.equal(onField(g, 'Frogmite').length, 1, 'cast for {2} with two artifacts');
  // Changeling: a Goblin for Goblin Chieftain's "other Goblins"
  put(g, a.id, 'Goblin Chieftain');
  const av = put(g, a.id, 'Avian Changeling');
  const c = characteristics(g, obj(g, av));
  assert.equal(c.power, 3);
  assert.ok(c.keywords.has('haste'));
});
