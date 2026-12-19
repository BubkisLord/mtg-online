// Activated abilities and static effects, first round (drafter-abilities.js, game/abilities.js): lords of
// everyone's creatures, conditional statics ("as long as ~ is equipped", "30 or more life"), costs of either
// kind or exiling the source, fetch-sacrifice lands, "Elves on the battlefield" counts, untapping in other
// players' untap steps, opponents' creatures entering tapped, no casting on the lord's turn, and combat
// damage prevented from one attacker.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith, endTurn } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';
import { characteristics } from '../server/game/layers.js';
import { autoDamage } from '../server/game/combat.js';
import { runEffect } from '../server/game/effects.js';

const EXTRA = [
  ['Timberwatch Test', '{4}{G}', 'Creature — Elf', '{T}: Target creature gets +X/+X until end of turn, where X is the number of Elves on the battlefield.', '2/2'],
  ['Wellwisher Test', '{1}{G}', 'Creature — Elf', '{T}: You gain 1 life for each Elf on the battlefield.', '1/1'],
  ['Elf Lord Test', '{G}{G}', 'Creature — Elf', 'Other Elf creatures get +1/+1.', '2/2'],
  ['Flood Plain Test', '', 'Land', 'This land enters tapped.\n{T}, Sacrifice this land: Search your library for a Plains or Island card, put it onto the battlefield, then shuffle.'],
  ['Sanitarium Test', '', 'Land', '{T}: Add {C}.\n{2}, {T}: Each player draws a card, then discards a card.'],
  ['Blademaster Test', '{3}{W}', 'Creature — Human Soldier', 'Equipped Warriors you control have double strike.', '2/2'],
  ['Warrior Test', '{1}{R}', 'Creature — Human Warrior', '', '2/2'],
  ['Charger Test', '{R}', 'Creature — Human Warrior', 'As long as this creature is equipped, it has haste.', '1/1'],
  ['Sword Test', '{1}', 'Artifact — Equipment', 'Equipped creature gets +1/+1.\nEquip {1}'],
  ['Vitality Test', '{2}{W}', 'Creature — Angel', 'Flying\nThis creature gets +2/+2 as long as you have 25 or more life.', '2/2', ['Flying']],
  ['Valkyrie Test', '{2}{W}{W}', 'Creature — Angel Cleric', 'As long as you have at least 7 life more than your starting life total, creatures you control get +2/+2.', '4/5'],
  ['Seedborn Test', '{3}{G}', 'Creature — Spirit', "Untap all permanents you control during each other player's untap step.", '2/4'],
  ['Sunwing Test', '{2}{W}', 'Creature — Dinosaur', 'Flying\nCreatures your opponents control enter tapped.', '2/3', ['Flying']],
  ['Linvala Test', '{2}{W}{W}', 'Creature — Angel', "Activated abilities of creatures your opponents control can't be activated.", '3/4'],
  ['Dromoka Test', '{4}{G}{W}', 'Legendary Creature — Elder Dragon', "Your opponents can't cast spells during your turn.", '5/7'],
  ['Cohort Test', '{R}', 'Creature — Goblin Warrior', "This creature can't attack unless you've cast a creature spell this turn.", '2/2'],
  ['Kor Haven Test', '', 'Legendary Land', '{T}: Add {C}.\n{1}{W}, {T}: Prevent all combat damage that would be dealt by target attacking creature this turn.'],
  ['Merchant Test', '{2}{B}', 'Creature — Human Pirate', '{1}{B}, Sacrifice another creature or a Treasure: Draw a card.', '1/1'],
  ['Executioner Test', '{2}{W}{W}', 'Creature — Spirit', '{3}{W}, Exile this creature: Exile target creature.', '1/1'],
  ['Augur Test', '{2}{R}', 'Creature — Lizard Shaman', 'Sacrifice this creature: It deals 3 damage to target player or planeswalker. Activate only during your upkeep.', '2/1'],
  ['Estate Test', '', 'Land', '{T}: Add {C}.\n{5}, {T}: Create a Blood token. This ability costs {1} less to activate for each Vampire you control.'],
  ['Vampire Test', '{1}{B}', 'Creature — Vampire', '', '2/1'],
  ['Harvester Test', '{B}{R}', 'Creature — Vampire Rogue', '{T}, Sacrifice this creature: Target creature gets -X/-X until end of turn, where X is twice the number of Blood tokens you control. Activate only as a sorcery.', '3/2'],
  ['Oran-Rief Test', '', 'Land', '{T}: Add {G}.\n{T}: Put a +1/+1 counter on each green creature that entered this turn.'],
  ['Gnarlid Test', '{2}{G}', 'Creature — Beast', 'This creature gets +1/+1 for each Aura on the battlefield.', '2/2'],
  ['Pacifism Test', '{1}{W}', 'Enchantment — Aura', "Enchant creature\nEnchanted creature can't attack or block."],
  ['Danitha Test', '{2}{W}', 'Legendary Creature — Human Knight', 'Aura and Equipment spells you cast cost {1} less to cast.', '2/2'],
  ['Sculptor Test', '{1}{G}', 'Creature — Elf Shaman', '{T}: Untap target snow land.', '1/1'],
  ['Snow Forest Test', '', 'Basic Snow Land — Forest', '({T}: Add {G}.)'],
];
const db = dbWith(EXTRA);
const T = table(Object.fromEntries([...EXTRA.map((c) => [c[0], 2]), ['Llanowar Elves', 4], ['Grizzly Bears', 4], ['Plains', 8], ['Island', 8], ['Forest', 8], ['Swamp', 8], ['Mountain', 8]]), db);
const { playing, obj, lands, put, toHand, zone, throwsGame, abilities, life, tokens, choiceOf } = T;
function resolve(g) { for (let i = 0; i < 20 && g.zones.stack.length; i++) for (const p of g.players) if (g.zones.stack.length) { try { g.act(p.id, { type: 'pass' }); } catch { /* not theirs */ } } }
const pt = (g, u) => { const c = characteristics(g, obj(g, u)); return [c.power, c.toughness]; };
const ab = (g, pid, uid, re) => abilities(g, pid, uid).find((x) => re.test(x.text));
const activate = (g, pid, uid, re, extra = {}) => g.act(pid, { type: 'activate', uid, index: ab(g, pid, uid, re).index, ...extra });

test('every card here drafts fully', () => {
  for (const [name] of EXTRA) assert.equal(scriptStatus(db.named(name)), 'full', name);
});

test('Elves on the battlefield: everyone\'s count (Timberwatch Elf, Wellwisher); other Elf creatures, everyone\'s, get +1/+1', () => {
  const { g, a, b } = playing(2);
  const tw = put(g, a.id, 'Timberwatch Test');
  const well = put(g, a.id, 'Wellwisher Test');
  put(g, b.id, 'Llanowar Elves');
  const bears = put(g, a.id, 'Grizzly Bears');
  activate(g, a.id, tw, /Target creature/, { targets: [bears] });
  resolve(g);
  assert.deepEqual(pt(g, bears), [5, 5], 'three Elves, one of them an opponent\'s');
  const before = life(g, a);
  activate(g, a.id, well, /gain/);
  resolve(g);
  assert.equal(life(g, a), before + 3);
  const lord = put(g, a.id, 'Elf Lord Test');
  const elf = g.zones.battlefield.find((u) => obj(g, u).controller === b.id && obj(g, u).card === T.ref('Llanowar Elves'));
  assert.deepEqual(pt(g, elf), [2, 2], 'the opponent\'s Elf too');
  assert.deepEqual(pt(g, lord), [2, 2], 'not itself');
});

test('fetch-sacrifice land: a Plains or an Island; each player draws then discards', () => {
  const { g, a, b } = playing(2);
  const fp = put(g, a.id, 'Flood Plain Test');
  assert.equal(obj(g, fp).tapped, true, 'it enters tapped');
  obj(g, fp).tapped = false;
  activate(g, a.id, fp, /Search/);
  resolve(g);
  const ch = choiceOf(g, a.id);
  assert.ok(ch.options.length && ch.options.every((o) => /^(Plains|Island)$/.test(o.label)), 'only Plains and Islands');
  T.choose(g, a.id, [ch.options[0].value]);
  assert.ok(!g.zones.battlefield.includes(fp));
  assert.equal(g.zones.battlefield.filter((u) => /^(Plains|Island)$/.test(g.cardName(obj(g, u)))).length >= 1, true);
  const san = put(g, a.id, 'Sanitarium Test');
  lands(g, a.id, 'Mountain', 'Mountain');
  const hands = [zone(g, a.id, 'hand').length, zone(g, b.id, 'hand').length];
  activate(g, a.id, san, /Each player/);
  resolve(g);
  for (let i = 0; i < 4 && g.choices.length; i++) { const c = g.choices[0]; g.act(c.pid, { type: 'choose', id: c.id, values: [c.options[0].value] }); }
  assert.deepEqual([zone(g, a.id, 'hand').length, zone(g, b.id, 'hand').length], hands, 'a card drawn and a card discarded each');
  assert.equal(zone(g, b.id, 'graveyard').length, 1);
});

test('equipment statics: equipped Warriors get double strike; haste only while equipped', () => {
  const { g, a } = playing(2);
  put(g, a.id, 'Blademaster Test');
  const w = put(g, a.id, 'Warrior Test');
  const ch = put(g, a.id, 'Charger Test');
  const sw = put(g, a.id, 'Sword Test');
  const kws = (u) => [...characteristics(g, obj(g, u)).keywords];
  assert.ok(!kws(w).includes('double strike'));
  assert.ok(!kws(ch).includes('haste'));
  obj(g, sw).attachedTo = w;
  assert.ok(kws(w).includes('double strike'), 'an equipped Warrior');
  obj(g, sw).attachedTo = ch;
  assert.ok(!kws(w).includes('double strike'));
  assert.ok(kws(ch).includes('haste') && kws(ch).includes('double strike'), 'the Charger is a Warrior too');
});

test('life statics: +2/+2 at 25 life; creatures +2/+2 at 7 more than the starting life', () => {
  const { g, a } = playing(2);
  const v = put(g, a.id, 'Vitality Test');
  const val = put(g, a.id, 'Valkyrie Test');
  assert.deepEqual(pt(g, v), [2, 2]);
  g.playerById(a.id).life = 26;
  assert.deepEqual(pt(g, v), [4, 4]);
  assert.deepEqual(pt(g, val), [4, 5], '26 is 6 more than 20');
  g.playerById(a.id).life = 27;
  assert.deepEqual(pt(g, v), [6, 6]);
  assert.deepEqual(pt(g, val), [6, 7]);
});

test('Seedborn Muse: untaps in the other player\'s untap step; Kinjalli\'s Sunwing: their creatures enter tapped', () => {
  const { g, a, b } = playing(2);
  put(g, a.id, 'Seedborn Test');
  const land = put(g, a.id, 'Forest');
  obj(g, land).tapped = true;
  put(g, a.id, 'Sunwing Test');
  const theirs = put(g, b.id, 'Grizzly Bears');
  assert.equal(obj(g, theirs).tapped, true, 'an opponent\'s creature enters tapped');
  const mine = put(g, a.id, 'Grizzly Bears');
  assert.equal(obj(g, mine).tapped, false);
  endTurn(g, a.id);
  assert.equal(g.turn.active, b.id);
  assert.equal(obj(g, land).tapped, false, 'untapped in the opponent\'s untap step');
});

test('Linvala: the opponents\' creatures can\'t activate; Dromoka: no casting during its controller\'s turn', () => {
  const { g, a, b } = playing(2);
  const tw = put(g, b.id, 'Timberwatch Test');
  put(g, a.id, 'Linvala Test');
  assert.equal(ab(g, b.id, tw, /Target creature/)?.ok, false);
  put(g, a.id, 'Dromoka Test');
  lands(g, b.id, 'Forest', 'Forest');
  const giant = toHand(g, b.id, 'Llanowar Elves');
  g.playerById(b.id); // b casts during a's turn: refused
  throwsGame(() => g.act(b.id, { type: 'cast', uid: giant }));
});

test('Goblin Cohort: attacks only after a creature spell this turn', () => {
  const { g, a, b } = playing(2);
  const co = put(g, a.id, 'Cohort Test');
  put(g, a.id, 'Grizzly Bears');
  g.act(a.id, { type: 'nextStep', to: 'attackers' });
  throwsGame(() => g.act(a.id, { type: 'attack', uid: co, target: b.id }));
  assert.equal(g.turn.creatureCast?.[a.id], undefined);
  const { g: g2, a: a2 } = playing(2);
  lands(g2, a2.id, 'Forest');
  g2.act(a2.id, { type: 'cast', uid: toHand(g2, a2.id, 'Llanowar Elves') });
  assert.equal(g2.turn.creatureCast?.[a2.id], true, 'casting a creature spell records it');
  g.turn.creatureCast = { [a.id]: true };
  g.act(a.id, { type: 'attack', uid: co, target: b.id });
  assert.equal(obj(g, co).attacking, b.id);
});

test('Kor Haven: no combat damage from that attacker', () => {
  const { g, a, b } = playing(2);
  const bears = put(g, a.id, 'Grizzly Bears');
  const haven = put(g, b.id, 'Kor Haven Test');
  lands(g, b.id, 'Plains', 'Plains');
  g.act(a.id, { type: 'nextStep', to: 'attackers' });
  g.act(a.id, { type: 'attack', uid: bears, target: b.id });
  g.act(a.id, { type: 'declareAttackers' });
  activate(g, b.id, haven, /Prevent/, { targets: [bears] });
  resolve(g);
  assert.equal(autoDamage(g).players[b.id] || 0, 0);
});

test('costs: another creature or a Treasure; exile the source; only during your upkeep; {1} less per Vampire', () => {
  const { g, a, b } = playing(2);
  const m = put(g, a.id, 'Merchant Test');
  lands(g, a.id, 'Swamp', 'Swamp', 'Swamp', 'Swamp', 'Plains', 'Plains', 'Plains', 'Plains');
  g.act(a.id, { type: 'token', name: 'Treasure' });
  const treasure = g.zones.battlefield.at(-1);
  const bears = put(g, a.id, 'Grizzly Bears');
  const hand = zone(g, a.id, 'hand').length;
  throwsGame(() => activate(g, a.id, m, /Draw/, { sacrifice: m }), /sacrifice/);
  activate(g, a.id, m, /Draw/, { sacrifice: bears });
  resolve(g);
  assert.equal(zone(g, a.id, 'hand').length, hand + 1);
  assert.ok(!g.zones.battlefield.includes(bears));
  const ex = put(g, a.id, 'Executioner Test');
  const theirs = put(g, b.id, 'Grizzly Bears');
  activate(g, a.id, ex, /Exile target/, { targets: [theirs] });
  assert.ok(!g.zones.battlefield.includes(ex), 'exiled as the cost');
  resolve(g);
  assert.ok(!g.zones.battlefield.includes(theirs));
  const aug = put(g, a.id, 'Augur Test');
  assert.equal(ab(g, a.id, aug, /damage/).ok, false, 'not in the main phase');
  void treasure;
  // Voldaren Estate: {5} less one per Vampire
  const { g: g2, a: a2 } = playing(2);
  const est = put(g2, a2.id, 'Estate Test');
  put(g2, a2.id, 'Vampire Test'); put(g2, a2.id, 'Vampire Test');
  lands(g2, a2.id, 'Swamp', 'Swamp', 'Swamp');
  activate(g2, a2.id, est, /Blood/);
  resolve(g2);
  assert.equal(tokens(g2, 'Blood').length, 1, 'three lands paid {3}');
});

test('Augur: in your upkeep it can be activated', () => {
  const { g, a, b } = playing(2);
  const aug = put(g, a.id, 'Augur Test');
  endTurn(g, a.id);
  endTurn(g, b.id);
  assert.equal(g.turn.active, a.id);
  assert.equal(ab(g, a.id, aug, /damage/).ok, false, 'its main phase, not its upkeep');
  g.turn.step = 'upkeep'; // (the upkeep passes by itself here: nothing stops in it)
  const before = life(g, b);
  activate(g, a.id, aug, /damage/, { targets: [b.id] });
  resolve(g);
  assert.equal(life(g, b), before - 3);
});

test('Bloodtithe Harvester: -X/-X, X twice the Blood tokens; Oran-Rief: counters on green creatures that entered this turn', () => {
  const { g, a, b } = playing(2);
  const h = put(g, a.id, 'Harvester Test');
  runEffect(g, { createToken: { kind: 'Blood' } }, { controller: a.id, source: h });
  const big = put(g, b.id, 'Grizzly Bears');
  activate(g, a.id, h, /-X\/-X/, { targets: [big] });
  resolve(g);
  assert.ok(!g.zones.battlefield.includes(big), '-2/-2 kills the 2/2');
  const or = put(g, a.id, 'Oran-Rief Test');
  const elf = put(g, a.id, 'Llanowar Elves');
  const bears = put(g, a.id, 'Grizzly Bears');
  const old = g.zones.battlefield.find((u) => obj(g, u).card === T.ref('Llanowar Elves') && u !== elf);
  activate(g, a.id, or, /counter/);
  resolve(g);
  assert.equal(obj(g, elf).counters['+1/+1'], 1);
  assert.equal(obj(g, bears).counters['+1/+1'], 1, 'green, entered this turn');
  void old;
});

test('Aura Gnarlid: +1/+1 per Aura on the battlefield; Danitha: Auras cost {1} less; snow land untapped', () => {
  const { g, a, b } = playing(2);
  const gn = put(g, a.id, 'Gnarlid Test');
  const bears = put(g, b.id, 'Grizzly Bears');
  const pac = put(g, b.id, 'Pacifism Test');
  obj(g, pac).attachedTo = bears;
  assert.deepEqual(pt(g, gn), [3, 3]);
  put(g, a.id, 'Danitha Test');
  lands(g, a.id, 'Plains');
  g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Pacifism Test'), targets: [bears] });
  resolve(g);
  assert.deepEqual(pt(g, gn), [4, 4], 'cast for {W}');
  const sc = put(g, a.id, 'Sculptor Test');
  const snow = put(g, a.id, 'Snow Forest Test');
  const forest = put(g, a.id, 'Forest');
  obj(g, snow).tapped = true; obj(g, forest).tapped = true;
  throwsGame(() => activate(g, a.id, sc, /Untap/, { targets: [forest] }));
  activate(g, a.id, sc, /Untap/, { targets: [snow] });
  resolve(g);
  assert.equal(obj(g, snow).tapped, false);
});
