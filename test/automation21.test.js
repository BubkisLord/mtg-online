// Card automation, twenty-fourth round: ward granted by a static ("Other creatures you control have
// ward {3}", Thorin's "artifacts and creatures you control have ward {1}" with an enduring story,
// "Beasts and Birds", "Commanders you control"); the first equip each turn for {0} (Bruenor, Kíli);
// "Whenever another Dwarf or Equipment you control enters"; Demonstrate; emblems with a triggered
// ability given to a target opponent (Ob Nixilis Reignited) and "Whenever a player draws a card";
// "−X" loyalty abilities; Read ahead; bots casting a rebound spell in their upkeep, convoking and delving.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith, endTurn } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';
import { characteristics } from '../server/game/layers.js';
import { decide } from '../server/game/bot.js';
import { moveObject } from '../server/game/zones.js';

const EXTRA = [
  ['Jarl Test', '{G}', 'Legendary Creature — Giant', 'Ward {3}\nOther creatures you control have ward {3}.', '5/5', ['Ward']],
  ['Oak Test', '{G}', 'Legendary Creature — Dwarf Noble', 'Trample\nStoried (If you control three or more artifacts, legendaries, and/or Sagas, you have an enduring story for the rest of the game.)\nAs long as you have an enduring story, artifacts and creatures you control have ward {1}.', '3/3', ['Trample', 'Storied']],
  ['Wilds Test', '{G}', 'Creature — Wizard', 'Beasts and Birds you control have ward {1}.', '2/2'],
  ['Helper Test', '{G}', 'Artifact Creature — Robot', 'Commanders you control have ward {2}.', '2/2'],
  ['Kili Test', '{G}', 'Legendary Creature — Dwarf Warrior', 'Storied (If you control three or more artifacts, legendaries, and/or Sagas, you have an enduring story for the rest of the game.)\nAs long as you have an enduring story, you may pay {0} rather than pay the equip cost of the first equip ability you activate each turn.\nWhenever another Dwarf or Equipment you control enters, draw a card. This ability triggers only once each turn.', '2/2', ['Storied']],
  ['Hammer Test', '{G}', 'Legendary Creature — Dwarf', 'You may pay {0} rather than pay the equip cost of the first equip ability you activate each turn.', '3/4'],
  ['Blade Test', '{1}', 'Artifact — Equipment', 'Equipped creature gets +1/+0.\nEquip {3}', null, ['Equip']],
  ['Dig Test', '{R}', 'Sorcery', 'Demonstrate (When you cast this spell, you may copy it. If you do, choose an opponent to also copy it. Players may choose new targets for their copies.)\nDestroy target nonland permanent. Its controller creates two Treasure tokens.', null, ['Demonstrate']],
  ['Nix Test', '{G}', 'Legendary Planeswalker — Nixilis', '+1: You draw a card and you lose 1 life.\n−3: Destroy target creature.\n−8: Target opponent gets an emblem with "Whenever a player draws a card, you lose 2 life."', '8'],
  ['Xwalk Test', '{G}', 'Legendary Planeswalker — Test', '+1: You gain 1 life.\n−X: Xwalk Test deals X damage to target creature.', '5'],
  ['Ahead Test', '{G}', 'Enchantment — Saga', '(As this Saga enters and after your draw step, add a lore counter.)\nRead ahead (Choose a chapter and start with that many lore counters. Add one after your draw step. Skipped chapters don\'t trigger. Sacrifice after III.)\nI — Draw a card.\nII — You gain 3 life.\nIII — Create a 1/1 red Goblin creature token.'],
  ['Convoke Test', '{4}{G}', 'Creature — Treefolk', 'Convoke (Your creatures can help cast this spell. Each creature you tap while casting this spell pays for {1} or one mana of that creature\'s color.)', '6/6', ['Convoke']],
  ['Delve Test', '{4}{R}', 'Instant', 'Delve (Each card you exile from your graveyard while casting this spell pays for {1}.)\nDelve Test deals 4 damage to target creature.', null, ['Delve']],
  ['Rebolt Test', '{2}{R}', 'Sorcery', 'Rebolt Test deals 2 damage to any target.\nRebound (If you cast this spell from your hand, exile it as it resolves. At the beginning of your next upkeep, you may cast this card from exile without paying its mana cost.)', null, ['Rebound']],
  ['Bolt Test', '{R}', 'Instant', 'Bolt Test deals 3 damage to any target.'],
  ['Beast Test', '{G}', 'Creature — Beast', '', '4/4'],
];
const db = dbWith(EXTRA);
const T = table(Object.fromEntries([...EXTRA.map((c) => [c[0], 2]), ['Grizzly Bears', 6], ['Forest', 14], ['Mountain', 14]]), db);
const { playing, obj, put, lands, cast, resolveAll, throwsGame, zone, choiceOf, choose } = T;
const ch = (g, u) => characteristics(g, obj(g, u));
const kws = (g, u) => [...ch(g, u).keywords];
const abilities = (g, pid, uid) => g.stateFor(pid).mana.abilities[uid] || [];
const nameIn = (g, uids, name) => uids.filter((u) => ch(g, u).name === name);

test('the drafts: every card here is fully scripted', () => {
  for (const [name] of EXTRA) assert.equal(scriptStatus(db.named(name)), 'full', name);
});

test('"Other creatures you control have ward {3}": an opponent\'s spell that can\'t pay is countered; the source keeps its own ward', () => {
  const { g, a, b } = playing();
  const jarl = put(g, a.id, 'Jarl Test');
  const bears = put(g, a.id, 'Grizzly Bears');
  assert.ok(kws(g, bears).includes('ward {3}'));
  assert.ok(!kws(g, jarl).includes('ward {3}'), 'other creatures only');
  endTurn(g, a.id);
  lands(g, b.id, 'Mountain');
  cast(g, b.id, 'Bolt Test', { targets: [bears] });
  resolveAll(g);
  assert.ok(g.zones.battlefield.includes(bears), 'countered by ward: the Bears live');
});

test('Thorin: artifacts and creatures you control have ward {1} once you have an enduring story', () => {
  const { g, a } = playing();
  put(g, a.id, 'Oak Test');
  const bears = put(g, a.id, 'Grizzly Bears');
  const blade = put(g, a.id, 'Blade Test');
  assert.ok(!kws(g, bears).includes('ward {1}'), 'no story yet (one legendary, one artifact)');
  put(g, a.id, 'Jarl Test'); // a third: two legendaries and an artifact
  assert.ok(kws(g, bears).includes('ward {1}'));
  assert.ok(kws(g, blade).includes('ward {1}'), 'an artifact too');
});

test('"Beasts and Birds you control have ward {1}"; "Commanders you control have ward {2}"', () => {
  const { g, a } = playing();
  put(g, a.id, 'Wilds Test');
  put(g, a.id, 'Helper Test');
  const beast = put(g, a.id, 'Beast Test');
  const bears = put(g, a.id, 'Grizzly Bears');
  assert.ok(kws(g, beast).includes('ward {1}'));
  assert.ok(!kws(g, bears).includes('ward {1}'));
  obj(g, bears).isCommander = true;
  assert.ok(kws(g, bears).includes('ward {2}'));
});

test('the first equip each turn costs {0}; the second pays in full; next turn it is free again', () => {
  const { g, a, b } = playing();
  put(g, a.id, 'Hammer Test');
  const bears = put(g, a.id, 'Grizzly Bears');
  const blade = put(g, a.id, 'Blade Test');
  const eq = () => abilities(g, a.id, blade).findIndex((x) => /^Equip/.test(x.text));
  assert.equal(abilities(g, a.id, blade)[eq()].ok, true, 'free with no lands');
  g.act(a.id, { type: 'activate', uid: blade, index: eq(), targets: [bears] });
  resolveAll(g);
  assert.equal(obj(g, blade).attachedTo, bears);
  const hammer = nameIn(g, g.zones.battlefield, 'Hammer Test')[0];
  throwsGame(() => g.act(a.id, { type: 'activate', uid: blade, index: eq(), targets: [hammer] }), /Not enough mana/);
  endTurn(g, a.id); endTurn(g, b.id);
  for (let i = 0; i < 5 && g.turn.step !== 'main1'; i++) g.act(a.id, { type: 'nextStep' });
  g.act(a.id, { type: 'activate', uid: blade, index: eq(), targets: [hammer] });
  resolveAll(g);
  assert.equal(obj(g, blade).attachedTo, hammer, 'free again on a new turn');
});

test('Kíli: a free equip only with an enduring story; a Dwarf or Equipment entering draws, once a turn', () => {
  const { g, a } = playing();
  put(g, a.id, 'Kili Test');
  const lib = () => zone(g, a.id, 'library').length;
  const blade = put(g, a.id, 'Blade Test');
  let l = lib();
  resolveAll(g);
  assert.equal(lib(), l - 1, 'drew a card for the Equipment');
  const bears = put(g, a.id, 'Grizzly Bears');
  const eq = abilities(g, a.id, blade).findIndex((x) => /^Equip/.test(x.text));
  assert.equal(abilities(g, a.id, blade)[eq].ok, false, 'no story: the equip costs {3}');
  put(g, a.id, 'Hammer Test'); // a Dwarf, a second legendary: a story now, but the draw was this turn already
  l = lib();
  resolveAll(g);
  assert.equal(lib(), l, 'no second draw this turn');
  assert.equal(abilities(g, a.id, blade)[eq].ok, true, 'enduring story: free');
  g.act(a.id, { type: 'activate', uid: blade, index: eq, targets: [bears] });
});

test('Demonstrate: the caster and an opponent each copy it and pick new targets', () => {
  const { g, a, b } = playing();
  const theirs1 = put(g, b.id, 'Grizzly Bears');
  const theirs2 = put(g, b.id, 'Beast Test');
  const mine = put(g, a.id, 'Grizzly Bears');
  lands(g, a.id, 'Mountain');
  cast(g, a.id, 'Dig Test', { targets: [theirs1] });
  const c = choiceOf(g, a.id);
  assert.equal(c.kind, 'demonstrate');
  choose(g, a.id, [b.id]);
  assert.equal(g.zones.stack.length, 3, 'the spell and two copies');
  choose(g, a.id, [theirs2]); // my copy
  choose(g, b.id, [mine]); // their copy
  resolveAll(g);
  for (const u of [theirs1, theirs2, mine]) assert.ok(!g.zones.battlefield.includes(u), 'all three destroyed');
  const treasures = (pid) => g.zones.battlefield.map((u) => obj(g, u)).filter((o) => o.token?.name === 'Treasure' && o.controller === pid).length;
  assert.equal(treasures(b.id), 4);
  assert.equal(treasures(a.id), 2);
});

test('Demonstrate: no copy when the caster declines', () => {
  const { g, a, b } = playing();
  const theirs = put(g, b.id, 'Grizzly Bears');
  lands(g, a.id, 'Mountain');
  cast(g, a.id, 'Dig Test', { targets: [theirs] });
  choose(g, a.id, ['no']);
  assert.equal(g.zones.stack.length, 1);
  resolveAll(g);
  assert.ok(!g.zones.battlefield.includes(theirs));
});

test('an emblem with a triggered ability for a target opponent: whenever a player draws, they lose 2 life', () => {
  const { g, a, b } = playing();
  const nix = put(g, a.id, 'Nix Test');
  const minus8 = abilities(g, a.id, nix).find((x) => x.loyalty === -8);
  g.act(a.id, { type: 'activate', uid: nix, index: minus8.index, targets: [b.id] });
  resolveAll(g);
  assert.equal(g.playerById(b.id).emblems.length, 1);
  assert.equal(g.playerById(a.id).emblems.length, 0);
  const life = g.playerById(b.id).life;
  g.act(a.id, { type: 'draw' });
  resolveAll(g);
  assert.equal(g.playerById(b.id).life, life - 2, 'my draw costs them 2');
  g.act(b.id, { type: 'draw' });
  resolveAll(g);
  assert.equal(g.playerById(b.id).life, life - 4, 'and their own draw');
});

test('"−X": choose X, that many loyalty counters come off, X in the effect', () => {
  const { g, a, b } = playing();
  const w = put(g, a.id, 'Xwalk Test');
  const bears = put(g, b.id, 'Grizzly Bears');
  const ab = abilities(g, a.id, w).find((x) => x.loyalty === '−X');
  assert.equal(ab.hasX, true);
  assert.equal(ab.maxX, 5);
  g.act(a.id, { type: 'activate', uid: w, index: ab.index, targets: [bears], x: 2 });
  assert.equal(obj(g, w).counters.loyalty, 3);
  resolveAll(g);
  assert.ok(!g.zones.battlefield.includes(bears), '2 damage kills the Bears');
});

test('Read ahead: enters on the chosen chapter; the chapters before it never trigger', () => {
  const { g, a } = playing();
  lands(g, a.id, 'Forest');
  const life = g.playerById(a.id).life;
  const saga0 = T.toHand(g, a.id, 'Ahead Test');
  const lib = zone(g, a.id, 'library').length;
  cast(g, a.id, 'Ahead Test', { uid: saga0, chapter: 2 });
  resolveAll(g);
  const saga = nameIn(g, g.zones.battlefield, 'Ahead Test')[0];
  assert.equal(obj(g, saga).counters.lore, 2);
  assert.equal(g.playerById(a.id).life, life + 3, 'chapter II');
  assert.equal(zone(g, a.id, 'library').length, lib, 'chapter I (draw a card) skipped');
});

test('Read ahead to the last chapter: it triggers, then the Saga is sacrificed', () => {
  const { g, a } = playing();
  lands(g, a.id, 'Forest');
  cast(g, a.id, 'Ahead Test', { chapter: 3 });
  resolveAll(g);
  assert.equal(T.tokens(g, 'Goblin').length, 1);
  assert.equal(nameIn(g, g.zones.battlefield, 'Ahead Test').length, 0, 'sacrificed after its last chapter');
});

test('the bot convokes with the fewest creatures when its lands fall short', () => {
  const { g, a } = playing();
  lands(g, a.id, 'Forest', 'Forest', 'Forest');
  const helpers = [put(g, a.id, 'Grizzly Bears'), put(g, a.id, 'Grizzly Bears'), put(g, a.id, 'Grizzly Bears')];
  for (const u of [...zone(g, a.id, 'hand')]) g.act(a.id, { type: 'move', uid: u, to: 'library' });
  const tree = T.toHand(g, a.id, 'Convoke Test');
  const act = decide(g, a.id, () => 0.5);
  assert.equal(act.type, 'cast');
  assert.equal(act.uid, tree);
  assert.equal(act.convoke.length, 2, 'three lands and two Bears pay {4}{G}');
  assert.ok(act.convoke.every((u) => helpers.includes(u)));
  g.act(a.id, act);
  resolveAll(g);
  assert.equal(nameIn(g, g.zones.battlefield, 'Convoke Test').length, 1);
});

test('the bot delves to cast removal', () => {
  const { g, a, b } = playing();
  lands(g, a.id, 'Mountain');
  const target = put(g, b.id, 'Beast Test');
  for (const u of [...zone(g, a.id, 'hand')]) g.act(a.id, { type: 'move', uid: u, to: 'library' });
  // five cards that aren't the other Delve Test (the seeded shuffle may put it on top)
  for (let i = 0; i < 5; i++) moveObject(g, obj(g, zone(g, a.id, 'library').find((u) => ch(g, u).name !== 'Delve Test')), 'graveyard', { by: null, quiet: true });
  T.toHand(g, a.id, 'Delve Test');
  const act = decide(g, a.id, () => 0.5);
  assert.equal(act.type, 'cast');
  assert.deepEqual(act.targets, [target]);
  assert.equal(act.delve.length, 4);
  g.act(a.id, act);
  resolveAll(g);
  assert.ok(!g.zones.battlefield.includes(target));
  assert.equal(zone(g, a.id, 'graveyard').filter((u) => ch(g, u).name !== 'Delve Test').length, 1, 'one card left in the graveyard');
});

test('the bot casts its rebound spell from exile in its upkeep', () => {
  const { g, a, b } = playing();
  lands(g, a.id, 'Mountain', 'Mountain', 'Mountain');
  cast(g, a.id, 'Rebolt Test', { targets: [b.id] });
  resolveAll(g);
  const life = g.playerById(b.id).life;
  const ex = g.zones.exile.find((u) => ch(g, u).name === 'Rebolt Test');
  assert.ok(ex);
  endTurn(g, a.id); endTurn(g, b.id);
  assert.equal(g.turn.step, 'upkeep');
  const act = decide(g, a.id, () => 0.5);
  assert.equal(act.type, 'cast');
  assert.equal(act.uid, ex);
  g.act(a.id, act);
  resolveAll(g);
  assert.equal(g.playerById(b.id).life, life - 2);
});
