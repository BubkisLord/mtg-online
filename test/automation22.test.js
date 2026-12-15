// Card automation, twenty-fifth round: "choose one or both —" on a trigger (Storvald); "Whenever you
// cast a spell with mana value 5 or greater" (Radagast); "Attach target Aura or Equipment you control to
// target creature you control" and mana spent only on Aura and/or Equipment spells (Codsworth); "Each
// creature you control gets +2/+0 for each Equipment attached to it" (Bruenor); "You gain life equal to
// that creature's toughness" after an edict (Consuming Vapors); "When this Equipment enters, attach it to
// target Dwarf you control" (Dwarven Mattock).
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';
import { characteristics } from '../server/game/layers.js';
import { castableFor } from '../server/game/mana.js';

const EXTRA = [
  ['Jarl Test', '{G}', 'Legendary Creature — Giant', 'Whenever Jarl Test enters or attacks, choose one or both —\n• Target creature has base power and toughness 7/7 until end of turn.\n• Target creature has base power and toughness 1/1 until end of turn.', '5/5'],
  ['Wizard Test', '{G}', 'Creature — Wizard', 'Whenever you cast a spell with mana value 5 or greater, choose one —\n• Create a 3/3 green Beast creature token.\n• Create a 2/2 blue Bird creature token with flying.', '2/2'],
  ['Big Spell Test', '{4}{G}', 'Sorcery', 'You gain 1 life.'],
  ['Helper Test', '{G}', 'Legendary Artifact Creature — Robot', "{T}: Add {W}{W}. Spend this mana only to cast Aura and/or Equipment spells.\n{T}: Attach target Aura or Equipment you control to target creature you control. Activate only as a sorcery.", '2/2'],
  ['Lord Test', '{G}', 'Legendary Creature — Dwarf', 'Each creature you control gets +2/+0 for each Equipment attached to it.', '3/4'],
  ['Blade Test', '{1}', 'Artifact — Equipment', 'Equipped creature gets +1/+0.\nEquip {3}', null, ['Equip']],
  ['Pricey Blade Test', '{2}', 'Artifact — Equipment', 'Equipped creature gets +1/+1.\nEquip {3}', null, ['Equip']],
  ['Pricey Spell Test', '{2}', 'Sorcery', 'You gain 1 life.'],
  ['Mattock Test', '{2}', 'Artifact — Equipment', 'When this Equipment enters, attach it to target Dwarf you control.\nEquipped creature gets +2/+2 and has ward {1}.\nEquip {3}', null, ['Equip']],
  ['Dwarf Test', '{G}', 'Creature — Dwarf', '', '2/2'],
  ['Vapors Test', '{2}{B}', 'Sorcery', 'Target player sacrifices a creature of their choice. You gain life equal to that creature\'s toughness.\nRebound (If you cast this spell from your hand, exile it as it resolves. At the beginning of your next upkeep, you may cast this card from exile without paying its mana cost.)', null, ['Rebound']],
  ['Wall Test', '{G}', 'Creature — Wall', '', '0/5'],
];
const db = dbWith(EXTRA);
const T = table(Object.fromEntries([...EXTRA.map((c) => [c[0], 2]), ['Grizzly Bears', 6], ['Forest', 14], ['Swamp', 10]]), db);
const { playing, obj, put, lands, cast, resolveAll, zone, choiceOf, choose } = T;
const ch = (g, u) => characteristics(g, obj(g, u));
const abilities = (g, pid, uid) => g.stateFor(pid).mana.abilities[uid] || [];

test('the drafts: every card here is fully scripted', () => {
  for (const [name] of EXTRA) assert.equal(scriptStatus(db.named(name)), 'full', name);
});

test('"choose one or both —" on a trigger: both modes, each with its own target', () => {
  const { g, a, b } = playing();
  const mine = put(g, a.id, 'Grizzly Bears');
  const theirs = put(g, b.id, 'Grizzly Bears');
  put(g, a.id, 'Jarl Test');
  const c = choiceOf(g, a.id);
  assert.equal(c.kind, 'triggerMode');
  assert.equal(c.max, 2);
  choose(g, a.id, ['0', '1']);
  for (let i = 0; i < 2; i++) {
    const t = choiceOf(g, a.id);
    choose(g, a.id, [/7\/7/.test(t.prompt) ? mine : theirs]);
  }
  resolveAll(g);
  assert.deepEqual([ch(g, mine).power, ch(g, mine).toughness], [7, 7]);
  assert.deepEqual([ch(g, theirs).power, ch(g, theirs).toughness], [1, 1]);
});

test('"choose one or both —": one mode is enough', () => {
  const { g, a, b } = playing();
  const theirs = put(g, b.id, 'Grizzly Bears');
  put(g, a.id, 'Jarl Test');
  choose(g, a.id, ['1']);
  const t = choiceOf(g, a.id);
  if (t) choose(g, a.id, [theirs]);
  resolveAll(g);
  assert.deepEqual([ch(g, theirs).power, ch(g, theirs).toughness], [1, 1]);
});

test('"Whenever you cast a spell with mana value 5 or greater": not for a cheaper one', () => {
  const { g, a } = playing();
  put(g, a.id, 'Wizard Test');
  lands(g, a.id, 'Forest', 'Forest', 'Forest', 'Forest', 'Forest');
  cast(g, a.id, 'Pricey Spell Test');
  assert.ok(!choiceOf(g, a.id), 'mana value 2: no trigger');
  resolveAll(g);
  g.zones.battlefield.filter((u) => obj(g, u).controller === a.id && /Forest/.test(ch(g, u).name)).forEach((u) => { obj(g, u).tapped = false; });
  cast(g, a.id, 'Big Spell Test');
  const c = choiceOf(g, a.id);
  assert.equal(c?.kind, 'triggerMode');
  T.pick(g, a.id, 'Create a 2/2 blue Bird creature token with flying');
  resolveAll(g);
  assert.equal(T.tokens(g, 'Bird').length, 1);
});

test('Codsworth: its mana pays only for Aura and Equipment spells; it attaches Equipment as a sorcery', () => {
  const { g, a } = playing();
  const helper = put(g, a.id, 'Helper Test');
  const pricey = T.toHand(g, a.id, 'Pricey Spell Test');
  const blade0 = T.toHand(g, a.id, 'Pricey Blade Test');
  const can = castableFor(g, a.id);
  assert.equal(can[pricey][0].ok, false, 'not for a sorcery');
  assert.equal(can[blade0][0].ok, true, 'for an Equipment');
  const blade = put(g, a.id, 'Blade Test');
  const bears = put(g, a.id, 'Grizzly Bears');
  const ab = abilities(g, a.id, helper).find((x) => /^\{T\}: Attach/.test(x.text));
  assert.ok(ab?.ok);
  g.act(a.id, { type: 'activate', uid: helper, index: ab.index, targets: [blade, bears] });
  resolveAll(g);
  assert.equal(obj(g, blade).attachedTo, bears);
  assert.equal(ch(g, bears).power, 3);
});

test('Bruenor: +2/+0 for each Equipment attached to that creature', () => {
  const { g, a } = playing();
  put(g, a.id, 'Lord Test');
  const bears = put(g, a.id, 'Grizzly Bears');
  const other = put(g, a.id, 'Dwarf Test');
  const b1 = put(g, a.id, 'Blade Test');
  const b2 = put(g, a.id, 'Pricey Blade Test');
  assert.equal(ch(g, bears).power, 2);
  obj(g, b1).attachedTo = bears;
  obj(g, b2).attachedTo = bears;
  assert.equal(ch(g, bears).power, 2 + 1 + 1 + 4, 'two Equipment: +1, +1, and +2 each');
  assert.equal(ch(g, bears).toughness, 3);
  assert.equal(ch(g, other).power, 2, 'nothing attached to it');
});

test('Consuming Vapors: they sacrifice a creature of their choice; you gain its toughness in life', () => {
  const { g, a, b } = playing();
  put(g, b.id, 'Wall Test');
  put(g, b.id, 'Grizzly Bears');
  lands(g, a.id, 'Swamp', 'Swamp', 'Swamp');
  const life = g.playerById(a.id).life;
  cast(g, a.id, 'Vapors Test', { targets: [b.id] });
  resolveAll(g);
  const c = choiceOf(g, b.id);
  const wall = c.options.find((o) => /Wall/.test(o.label)).value;
  choose(g, b.id, [wall]);
  resolveAll(g);
  assert.equal(g.playerById(a.id).life, life + 5);
});

test('Dwarven Mattock: as it enters, it attaches to a Dwarf you control', () => {
  const { g, a } = playing();
  const dwarf = put(g, a.id, 'Dwarf Test');
  put(g, a.id, 'Grizzly Bears');
  const m = put(g, a.id, 'Mattock Test');
  const c = choiceOf(g, a.id);
  if (c) choose(g, a.id, [dwarf]);
  resolveAll(g);
  assert.equal(obj(g, m).attachedTo, dwarf);
  assert.deepEqual([ch(g, dwarf).power, ch(g, dwarf).toughness], [4, 4]);
  assert.ok(ch(g, dwarf).keywords.has('ward {1}'));
});
