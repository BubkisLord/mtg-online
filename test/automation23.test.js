// Card automation, twenty-sixth round: "You lose life equal to that permanent's mana value" (Feed the
// Swarm); "Draw cards equal to the greatest power among creatures you control" and "You may cast a spell
// with mana value 5 or less from your hand without paying its mana cost" (Rishkar's Expertise);
// "non-Human creatures" (Return of the Wildspeaker); "Permanents you control gain hexproof and
// indestructible until end of turn" (Heroic Intervention); "Each player who can't discards a card"
// (Plaguecrafter); "Sacrifice a creature: Draw cards equal to the sacrificed creature's power" (Greater
// Good); Magecraft, on a cast and on a copy (Archmage Emeritus).
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';
import { characteristics } from '../server/game/layers.js';

const EXTRA = [
  ['Swarm Test', '{1}{B}', 'Sorcery', "Destroy target creature or enchantment an opponent controls. You lose life equal to that permanent's mana value."],
  ['Expertise Test', '{2}{G}{G}', 'Sorcery', 'Draw cards equal to the greatest power among creatures you control.\nYou may cast a spell with mana value 5 or less from your hand without paying its mana cost.'],
  ['Wildspeaker Test', '{4}{G}', 'Instant', 'Choose one —\n• Draw cards equal to the greatest power among non-Human creatures you control.\n• Non-Human creatures you control get +3/+3 until end of turn.'],
  ['Intervention Test', '{1}{G}', 'Instant', 'Permanents you control gain hexproof and indestructible until end of turn.'],
  ['Crafter Test', '{2}{B}', 'Creature — Human Shaman', 'When this creature enters, each player sacrifices a creature or planeswalker of their choice. Each player who can\'t discards a card.', '3/2'],
  ['Good Test', '{2}{G}', 'Enchantment', 'Sacrifice a creature: Draw cards equal to the sacrificed creature\'s power, then discard three cards.'],
  ['Emeritus Test', '{2}{U}', 'Creature — Human Wizard', 'Magecraft — Whenever you cast or copy an instant or sorcery spell, draw a card.', '2/2'],
  ['Dig Test', '{R}', 'Sorcery', 'Demonstrate (When you cast this spell, you may copy it. If you do, choose an opponent to also copy it. Players may choose new targets for their copies.)\nDestroy target nonland permanent. Its controller creates two Treasure tokens.', null, ['Demonstrate']],
  ['Bolt Test', '{R}', 'Instant', 'Bolt Test deals 3 damage to any target.'],
  ['Six Test', '{5}{G}', 'Creature — Beast', '', '6/6'],
  ['Human Test', '{G}', 'Creature — Human', '', '7/7'],
  ['Beast Test', '{G}', 'Creature — Beast', '', '4/4'],
  ['Mv Test', '{3}{G}', 'Enchantment', ''],
];
const db = dbWith(EXTRA);
const T = table(Object.fromEntries([...EXTRA.map((c) => [c[0], 2]), ['Grizzly Bears', 6], ['Forest', 12], ['Swamp', 10], ['Mountain', 8]]), db);
const { playing, obj, put, lands, cast, resolveAll, zone, choiceOf, choose } = T;
const ch = (g, u) => characteristics(g, obj(g, u));
const lib = (g, pid) => zone(g, pid, 'library').length;

test('the drafts: every card here is fully scripted', () => {
  for (const [name] of EXTRA) assert.equal(scriptStatus(db.named(name)), 'full', name);
});

test("Feed the Swarm: destroy an opponent's enchantment, lose life equal to its mana value", () => {
  const { g, a, b } = playing();
  const ench = put(g, b.id, 'Mv Test');
  lands(g, a.id, 'Swamp', 'Swamp');
  const life = g.playerById(a.id).life;
  cast(g, a.id, 'Swarm Test', { targets: [ench] });
  resolveAll(g);
  assert.ok(!g.zones.battlefield.includes(ench));
  assert.equal(g.playerById(a.id).life, life - 4);
});

test("Rishkar's Expertise: draw for the greatest power, then cast a cheap spell from hand free", () => {
  const { g, a, b } = playing();
  put(g, a.id, 'Beast Test');
  put(g, a.id, 'Grizzly Bears');
  const bolt = T.toHand(g, a.id, 'Bolt Test');
  T.toHand(g, a.id, 'Six Test');
  lands(g, a.id, 'Forest', 'Forest', 'Forest', 'Forest');
  const spell = T.toHand(g, a.id, 'Expertise Test');
  const l = lib(g, a.id);
  cast(g, a.id, 'Expertise Test', { uid: spell });
  resolveAll(g);
  assert.equal(lib(g, a.id), l - 4, 'four cards: the Beast is the biggest');
  const c = choiceOf(g, a.id);
  assert.equal(c.kind, 'castFree');
  assert.ok(!c.options.some((o) => /Six Test/.test(o.label)), 'mana value 6: not offered');
  choose(g, a.id, [`${bolt}|${b.id}`]);
  resolveAll(g);
  assert.equal(g.playerById(b.id).life, 17, 'Bolt cast free at them');
  assert.ok(g.zones.battlefield.filter((u) => obj(g, u).controller === a.id && /Forest/.test(ch(g, u).name)).every((u) => obj(g, u).tapped), 'no mana left, and none needed');
});

test('Return of the Wildspeaker: non-Human creatures only', () => {
  const { g, a } = playing();
  const human = put(g, a.id, 'Human Test');
  const beast = put(g, a.id, 'Beast Test');
  lands(g, a.id, 'Forest', 'Forest', 'Forest', 'Forest', 'Forest');
  const spell = T.toHand(g, a.id, 'Wildspeaker Test');
  const l = lib(g, a.id);
  cast(g, a.id, 'Wildspeaker Test', { uid: spell, modes: [0] });
  resolveAll(g);
  assert.equal(lib(g, a.id), l - 4, 'the Beast (4), not the Human (7)');
  for (const u of g.zones.battlefield) if (obj(g, u).controller === a.id && /Forest/.test(ch(g, u).name)) obj(g, u).tapped = false;
  cast(g, a.id, 'Wildspeaker Test', { modes: [1] });
  resolveAll(g);
  assert.equal(ch(g, beast).power, 7);
  assert.equal(ch(g, human).power, 7, 'unchanged');
});

test('Heroic Intervention: permanents you control gain hexproof and indestructible', () => {
  const { g, a, b } = playing();
  const bears = put(g, a.id, 'Grizzly Bears');
  const ench = put(g, a.id, 'Mv Test');
  const theirs = put(g, b.id, 'Grizzly Bears');
  lands(g, a.id, 'Forest', 'Forest');
  cast(g, a.id, 'Intervention Test');
  resolveAll(g);
  for (const u of [bears, ench]) { assert.ok(ch(g, u).keywords.has('hexproof')); assert.ok(ch(g, u).keywords.has('indestructible')); }
  assert.ok(!ch(g, theirs).keywords.has('hexproof'));
});

test("Plaguecrafter: each player sacrifices; a player who can't discards instead", () => {
  const { g, a, b } = playing();
  put(g, a.id, 'Grizzly Bears');
  const hand = zone(g, b.id, 'hand').length;
  put(g, a.id, 'Crafter Test');
  resolveAll(g);
  for (let i = 0; i < 4 && g.choices.length; i++) {
    const c = g.choices[0];
    g.act(c.pid, { type: 'choose', id: c.id, values: c.options.slice(0, c.min || 1).map((o) => o.value) });
    resolveAll(g);
  }
  assert.equal(g.zones.battlefield.filter((u) => obj(g, u).controller === a.id && characteristics(g, obj(g, u)).creature).length, 1, 'I sacrificed one of my two');
  assert.equal(zone(g, b.id, 'hand').length, hand - 1, 'they had no creature: they discarded');
});

test("Greater Good: draw the sacrificed creature's power, then discard three", () => {
  const { g, a } = playing();
  const good = put(g, a.id, 'Good Test');
  const beast = put(g, a.id, 'Beast Test');
  const hand = zone(g, a.id, 'hand').length;
  const ab = T.abilities(g, a.id, good)[0];
  g.act(a.id, { type: 'activate', uid: good, index: ab.index, sacrifice: beast });
  resolveAll(g);
  const c = choiceOf(g, a.id);
  if (c) choose(g, a.id, c.options.slice(0, 3).map((o) => o.value));
  resolveAll(g);
  assert.equal(zone(g, a.id, 'hand').length, hand + 4 - 3);
});

test('Magecraft: a card for casting an instant, and for copying one (Demonstrate)', () => {
  const { g, a, b } = playing();
  put(g, a.id, 'Emeritus Test');
  const theirs = put(g, b.id, 'Grizzly Bears');
  const theirs2 = put(g, b.id, 'Beast Test');
  lands(g, a.id, 'Mountain', 'Mountain');
  const bolt = T.toHand(g, a.id, 'Bolt Test');
  const dig = T.toHand(g, a.id, 'Dig Test');
  const l = lib(g, a.id);
  cast(g, a.id, 'Bolt Test', { uid: bolt, targets: [b.id] });
  resolveAll(g);
  assert.equal(lib(g, a.id), l - 1, 'cast: one card');
  cast(g, a.id, 'Dig Test', { uid: dig, targets: [theirs] });
  choose(g, a.id, [b.id]);
  choose(g, a.id, [theirs2]);
  const bc = choiceOf(g, b.id);
  if (bc) choose(g, b.id, [bc.options[0].value]);
  resolveAll(g);
  assert.equal(lib(g, a.id), l - 3, 'cast and my copy: two more; their copy: none for me');
});
