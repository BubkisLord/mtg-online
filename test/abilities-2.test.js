// Activated abilities and static effects, second round (drafter-abilities.js, game/abilities.js, mana.js):
// mana counted from everyone's Elves, creatures you control or a creature's power, and more mana with a big
// creature; exhaust; Scavenging Ooze; "creatures your opponents control attack this turn if able"; a
// discard as the whole cost; "a card named ~"; equip {0} with metalcraft; a CDA counting cards in exile and
// graveyard; anthems counted per counter or per card drawn; Platinum Angel; token replacements.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';
import { characteristics } from '../server/game/layers.js';
import { manaAbilitiesOf } from '../server/game/mana.js';
import { runEffect } from '../server/game/effects.js';
import { cantLose } from '../server/game/statics.js';

const EXTRA = [
  ['Priest Test', '{1}{G}', 'Creature — Elf Druid', '{T}: Add {G} for each Elf on the battlefield.', '1/1'],
  ['Circle Test', '{1}{G}', 'Creature — Human Druid', '{T}: Add {G} for each creature you control.', '1/1'],
  ['Marwyn Test', '{2}{G}', 'Legendary Creature — Elf Druid', "{T}: Add an amount of {G} equal to Marwyn Test's power.", '3/3'],
  ['Channeler Test', '{3}{G}', 'Creature — Elf Druid', '{T}: Add X mana of any one color, where X is the number of Elves on the battlefield.', '2/2'],
  ['Audience Test', '{1}{G}', 'Creature — Human Citizen', '{T}: Add {G}. If you control a creature with power 4 or greater, add {G}{G} instead.', '1/1'],
  ['Rhino Test', '{4}{R}', 'Creature — Rhino Soldier', 'Exhaust — {2}: Put two +1/+1 counters on this creature. It gains trample until end of turn.', '4/4'],
  ['Ooze Test', '{1}{G}', 'Creature — Ooze', '{G}: Exile target card from a graveyard. If it was a creature card, put a +1/+1 counter on this creature and you gain 1 life.', '2/2'],
  ['Bident Test', '{1}{U}{U}', 'Legendary Enchantment Artifact', '{1}{U}, {T}: Creatures your opponents control attack this turn if able.'],
  ['Sphinx Test', '{3}{U}{U}', 'Creature — Sphinx', 'Flying\nDiscard a card: This creature gains hexproof until end of turn. Tap it.', '5/5', ['Flying']],
  ['Clancaller Test', '{G}', 'Creature — Elf Druid', '{1}{G}, {T}: Search your library for a card named Clancaller Test, put it onto the battlefield, then shuffle.', '1/1'],
  ['Paladin Test', '{2}{W}', 'Creature — Human Knight', 'Metalcraft — Equipment you control have equip {0} as long as you control three or more artifacts.', '2/2'],
  ['Sword Test', '{1}', 'Artifact — Equipment', 'Equipped creature gets +1/+1.\nEquip {2}', null, ['Equip']],
  ['Relic Test', '{1}', 'Artifact', ''],
  ['Drake Test', '{U}{R}', 'Creature — Drake', "Flying\nDrake Test's power is equal to the total number of instant and sorcery cards you own in exile and in your graveyard.", '0/4', ['Flying']],
  ['Warcaller Test', '{G}', 'Creature — Elf Warrior', 'Other Elf creatures you control get +1/+1 for each +1/+1 counter on this creature.', '1/1'],
  ['Knowledge Test', '{3}{U}', 'Enchantment', "Creatures you control get +X/+X, where X is the number of cards you've drawn this turn."],
  ['Platinum Test', '{7}', 'Artifact Creature — Angel', "Flying\nYou can't lose the game and your opponents can't win the game.", '4/4', ['Flying']],
  ['Vigor Test', '{1}{G}', 'Enchantment', 'If one or more tokens would be created, twice that many of those tokens are created instead.'],
  ['Xorn Test', '{2}{R}', 'Creature — Elemental', 'If you would create one or more Treasure tokens, instead create those tokens plus an additional Treasure token.', '3/2'],
  ['Manufactor Test', '{3}', 'Artifact Creature — Construct', 'If you would create a Clue, Food, or Treasure token, instead create one of each.', '0/4'],
  ['Shock Test', '{R}', 'Instant', 'Shock Test deals 2 damage to any target.'],
  ['Baron Test', '{1}{B}{B}', 'Creature — Zombie Skeleton', 'Skeletons you control and other Zombies you control get +1/+1 and have deathtouch.', '2/2'],
  ['Zombie Test', '{1}{B}', 'Creature — Zombie', '', '2/2'],
];
const db = dbWith(EXTRA);
const T = table(Object.fromEntries([...EXTRA.map((c) => [c[0], c[0] === 'Clancaller Test' ? 6 : 2]), ['Llanowar Elves', 4], ['Grizzly Bears', 4], ['Forest', 10], ['Island', 10], ['Mountain', 10]]), db);
const { playing, obj, lands, put, toHand, zone, throwsGame, abilities, life, tokens } = T;
function resolve(g) { for (let i = 0; i < 20 && g.zones.stack.length; i++) for (const p of g.players) if (g.zones.stack.length) { try { g.act(p.id, { type: 'pass' }); } catch { /* not theirs */ } } }
const pt = (g, u) => { const c = characteristics(g, obj(g, u)); return [c.power, c.toughness]; };
const ab = (g, pid, uid, re) => abilities(g, pid, uid).find((x) => re.test(x.text));
const activate = (g, pid, uid, re, extra = {}) => g.act(pid, { type: 'activate', uid, index: ab(g, pid, uid, re).index, ...extra });
const manaOf = (g, u) => manaAbilitiesOf(g, obj(g, u))[0]?.choices || [];

test('every card here plays fully', () => {
  for (const [name] of EXTRA) assert.equal(scriptStatus(db.named(name)), 'full', name);
});

test('mana: per Elf (everyone\'s), per creature you control, equal to its power, any one color, more with a big creature', () => {
  const { g, a, b } = playing(2);
  const pr = put(g, a.id, 'Priest Test');
  put(g, b.id, 'Llanowar Elves');
  assert.deepEqual(manaOf(g, pr), [['G', 'G']], 'itself and the opponent\'s Elf');
  const ci = put(g, a.id, 'Circle Test');
  assert.deepEqual(manaOf(g, ci), [['G', 'G']], 'the Priest and the Circle: the opponent\'s Elf isn\'t counted');
  const mw = put(g, a.id, 'Marwyn Test');
  obj(g, mw).counters['+1/+1'] = 2;
  assert.deepEqual(manaOf(g, mw), [['G', 'G', 'G', 'G', 'G']]);
  const ch = put(g, a.id, 'Channeler Test');
  assert.equal(manaOf(g, ch).length, 5, 'one choice per color');
  assert.deepEqual(manaOf(g, ch)[0], ['W', 'W', 'W', 'W'], 'four Elves: Priest, the Llanowar, Marwyn and the Channeler');
  const au = put(g, a.id, 'Audience Test');
  assert.deepEqual(manaOf(g, au), [['G', 'G']], 'Marwyn is 5/5');
  const { g: g2, a: a2 } = playing(2);
  const au2 = put(g2, a2.id, 'Audience Test');
  assert.deepEqual(manaOf(g2, au2), [['G']]);
});

test('exhaust: once per game; Scavenging Ooze grows only on creature cards', () => {
  const { g, a, b } = playing(2);
  const rh = put(g, a.id, 'Rhino Test');
  lands(g, a.id, 'Mountain', 'Mountain', 'Mountain', 'Mountain', 'Forest', 'Forest');
  activate(g, a.id, rh, /Exhaust/);
  resolve(g);
  assert.equal(obj(g, rh).counters['+1/+1'], 2);
  assert.equal(ab(g, a.id, rh, /Exhaust/).ok, false, 'only once');
  throwsGame(() => activate(g, a.id, rh, /Exhaust/), /exhaust/);
  const oz = put(g, a.id, 'Ooze Test');
  const bear = toHand(g, b.id, 'Grizzly Bears'); g.act(b.id, { type: 'move', uid: bear, to: 'graveyard' });
  const isl = toHand(g, b.id, 'Island'); g.act(b.id, { type: 'move', uid: isl, to: 'graveyard' });
  const [bearG, islG] = zone(g, b.id, 'graveyard');
  const before = life(g, a);
  activate(g, a.id, oz, /Exile target card/, { targets: [islG] });
  resolve(g);
  assert.equal(obj(g, oz).counters['+1/+1'] || 0, 0);
  activate(g, a.id, oz, /Exile target card/, { targets: [bearG] });
  resolve(g);
  assert.equal(obj(g, oz).counters['+1/+1'], 1);
  assert.equal(life(g, a), before + 1);
  assert.equal(zone(g, b.id, 'graveyard').length, 0);
});

test('Bident: the opponents\' creatures must attack; a discard as the whole cost; a card named ~', () => {
  const { g, a, b } = playing(2);
  const bi = put(g, a.id, 'Bident Test');
  const theirs = put(g, b.id, 'Grizzly Bears');
  lands(g, a.id, 'Island', 'Island', 'Forest', 'Forest');
  activate(g, a.id, bi, /attack this turn/);
  resolve(g);
  assert.ok(characteristics(g, obj(g, theirs)).keywords.has('attacksEachCombat'));
  const sp = put(g, a.id, 'Sphinx Test');
  const card = toHand(g, a.id, 'Island');
  activate(g, a.id, sp, /Discard/, { discard: card });
  resolve(g);
  assert.ok(zone(g, a.id, 'graveyard').includes(card) || zone(g, a.id, 'graveyard').some((u) => g.cardName(obj(g, u)) === 'Island'));
  assert.ok(obj(g, sp).tapped, 'tapped');
  assert.ok(characteristics(g, obj(g, sp)).keywords.has('hexproof'));
  const cl = put(g, a.id, 'Clancaller Test');
  activate(g, a.id, cl, /Search/);
  resolve(g);
  const inLibrary = zone(g, a.id, 'library').filter((u) => g.cardName(obj(g, u)) === 'Clancaller Test').length;
  const c = g.choices.find((x) => x.pid === a.id);
  assert.ok(inLibrary >= 1, 'the deck holds four');
  assert.ok(c.options.length >= 1 && c.options.every((o) => o.label === 'Clancaller Test'));
});

test('Puresteel Paladin: equip {0} with three artifacts', () => {
  const { g, a } = playing(2);
  put(g, a.id, 'Paladin Test');
  const sw = put(g, a.id, 'Sword Test');
  const bears = put(g, a.id, 'Grizzly Bears');
  put(g, a.id, 'Relic Test');
  assert.equal(ab(g, a.id, sw, /Equip/).ok, false, 'two artifacts, no mana');
  put(g, a.id, 'Relic Test');
  activate(g, a.id, sw, /Equip/, { targets: [bears] });
  resolve(g);
  assert.equal(obj(g, sw).attachedTo, bears);
});

test('Crackling Drake counts instants and sorceries in exile and the graveyard; Joraga Warcaller; Knowledge Is Power', () => {
  const { g, a } = playing(2);
  const dr = put(g, a.id, 'Drake Test');
  const s1 = toHand(g, a.id, 'Shock Test'); g.act(a.id, { type: 'move', uid: s1, to: 'graveyard' });
  const s2 = toHand(g, a.id, 'Shock Test'); g.act(a.id, { type: 'move', uid: s2, to: 'exile' });
  assert.deepEqual(pt(g, dr), [2, 4]);
  const wc = put(g, a.id, 'Warcaller Test');
  const elf = put(g, a.id, 'Llanowar Elves');
  obj(g, wc).counters['+1/+1'] = 2;
  assert.deepEqual(pt(g, elf), [3, 3]);
  put(g, a.id, 'Knowledge Test');
  const bears = put(g, a.id, 'Grizzly Bears');
  assert.deepEqual(pt(g, bears), [2, 2]);
  runEffect(g, { draw: 2 }, { controller: a.id });
  assert.deepEqual(pt(g, bears), [4, 4]);
});

test('Platinum Angel: no loss at 0 life', () => {
  const { g, a } = playing(2);
  put(g, a.id, 'Platinum Test');
  assert.equal(cantLose(g, g.playerById(a.id)), true);
});

test('token replacements: Primal Vigor doubles everyone\'s; Xorn adds a Treasure; Academy Manufactor makes one of each', () => {
  const { g, a, b } = playing(2);
  put(g, a.id, 'Vigor Test');
  runEffect(g, { createToken: { kind: 'Food' } }, { controller: b.id });
  assert.equal(tokens(g, 'Food').length, 2, 'the opponent\'s too');
  const { g: g2, a: a2 } = playing(2);
  put(g2, a2.id, 'Xorn Test');
  runEffect(g2, { createToken: { kind: 'Treasure' } }, { controller: a2.id });
  assert.equal(tokens(g2, 'Treasure').length, 2);
  const { g: g3, a: a3 } = playing(2);
  put(g3, a3.id, 'Manufactor Test');
  runEffect(g3, { createToken: { kind: 'Clue' } }, { controller: a3.id });
  assert.deepEqual(['Clue', 'Food', 'Treasure'].map((k) => tokens(g3, k).length), [1, 1, 1]);
});

test('Death Baron: Skeletons and other Zombies, each once', () => {
  const { g, a } = playing(2);
  const baron = put(g, a.id, 'Baron Test');
  const z = put(g, a.id, 'Zombie Test');
  assert.deepEqual(pt(g, z), [3, 3]);
  assert.ok(characteristics(g, obj(g, z)).keywords.has('deathtouch'));
  assert.deepEqual(pt(g, baron), [3, 3], 'a Skeleton: once, though it is a Zombie too');
});
