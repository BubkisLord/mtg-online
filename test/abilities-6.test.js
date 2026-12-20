// Activated abilities and static effects, sixth round (drafter-abilities.js, game/abilities.js): spell lines
// and abilities met in the decks — six targets (Hex), Phthisis, excess damage to the controller (Pigment Storm),
// monocolored (Vanishing Verse), damage to each untapped creature, Time Wipe, Restore, Spoils of Victory, Syphon
// Mind, Maelstrom Pulse, "creatures that aren't of the chosen type" (Crippling Fear), card types in your
// graveyard (Deluge of Doom), sacrifices of the greatest (Crackling Doom, Soul Shatter), tapping five Goblins
// (Skirk Fire Marshal), "It becomes a Vampire" (Captivating Vampire), colorless creatures (Tomb of the Spirit
// Dragon), lands with the same name (Endless Atlas).
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';
import { scriptByName } from '../server/cards/registry.js';
import { characteristics } from '../server/game/layers.js';

const EXTRA = [
  ['Hex Test', '{4}{B}{B}', 'Sorcery', 'Destroy six target creatures.'],
  ['Phthisis Test', '{3}{B}{B}{B}{B}', 'Sorcery', 'Destroy target creature. Its controller loses life equal to its power plus its toughness.'],
  ['Storm Test', '{2}{R}', 'Sorcery', "This spell deals 5 damage to target creature. Excess damage is dealt to that creature's controller instead."],
  ['Verse Test', '{W}{B}', 'Instant', 'Exile target monocolored permanent.'],
  ['Cinders Test', '{2}{R}', 'Sorcery', 'This spell deals 2 damage to each untapped creature.'],
  ['Wipe Test', '{2}{W}{W}', 'Sorcery', "Return a creature you control to its owner's hand, then destroy all creatures."],
  ['Restore Test', '{1}{G}', 'Sorcery', 'Put target land card from a graveyard onto the battlefield under your control.'],
  ['Spoils Test', '{2}{G}', 'Sorcery', 'Search your library for a Plains, Island, Swamp, Mountain, or Forest card and put that card onto the battlefield. Then shuffle.'],
  ['Syphon Test', '{3}{B}', 'Sorcery', 'Each other player discards a card. You draw a card for each card discarded this way.'],
  ['Pulse Test', '{1}{B}{G}', 'Sorcery', 'Destroy target nonland permanent and all other permanents with the same name as that permanent.'],
  ['Fear Test', '{2}{B}{B}', 'Sorcery', "Choose a creature type. Creatures that aren't of the chosen type get -3/-3 until end of turn."],
  ['Deluge Test', '{2}{B}{B}', 'Sorcery', 'All creatures get -X/-X until end of turn, where X is the number of card types among cards in your graveyard.'],
  ['Doom Test', '{R}{W}{B}', 'Instant', 'This spell deals 2 damage to each opponent. Each opponent sacrifices a creature with the greatest power among creatures that player controls.'],
  ['Marshal Test', '{3}{R}{R}', 'Creature — Goblin', 'Tap five untapped Goblins you control: This creature deals 10 damage to each creature and each player.', '2/2'],
  ['Goblin Test', '{R}', 'Creature — Goblin', '', '1/1'],
  ['Vampire Test', '{3}{B}{B}', 'Creature — Vampire', 'Tap five untapped Vampires you control: Gain control of target creature. It becomes a Vampire in addition to its other types.', '2/2'],
  ['Tomb Test', '', 'Land', '{T}: Add {C}.\n{2}, {T}: You gain 1 life for each colorless creature you control.'],
  ['Golem Test', '{3}', 'Artifact Creature — Golem', '', '3/3'],
  ['Atlas Test', '{2}', 'Artifact', '{2}, {T}: Draw a card. Activate only if you control three or more lands with the same name.'],
  ['Big Test', '{4}{G}', 'Creature — Beast', '', '5/5'],
  ['Elf Test', '{G}', 'Creature — Elf', '', '1/1'],
];
const db = dbWith(EXTRA);
const T = table(Object.fromEntries([...EXTRA.map((c) => [c[0], 2]), ['Goblin Test', 6], ['Vampire Test', 6], ['Grizzly Bears', 4], ['Forest', 12], ['Island', 8], ['Plains', 8], ['Swamp', 12], ['Mountain', 8]]), db);
const { playing, obj, lands, put, toHand, zone, abilities, life, cast, choiceOf } = T;
function resolve(g) { for (let i = 0; i < 20 && g.zones.stack.length; i++) for (const p of g.players) if (g.zones.stack.length) { try { g.act(p.id, { type: 'pass' }); } catch { /* not theirs */ } } }
const ab = (g, pid, uid, re) => abilities(g, pid, uid)?.find((x) => re.test(x.text));
const activate = (g, pid, uid, re, extra = {}) => g.act(pid, { type: 'activate', uid, index: ab(g, pid, uid, re).index, ...extra });
const answer = (g, pid, pick = (o) => o[0].value) => { const c = choiceOf(g, pid); if (c) g.act(pid, { type: 'choose', id: c.id, values: [].concat(pick(c.options)) }); return c; };
const on = (g, u) => g.zones.battlefield.includes(u);

test('every card here plays fully', () => {
  for (const [name, , type, text] of EXTRA) if (text) assert.equal(scriptStatus(db.named(name)), 'full', `${name} (${type})`);
  const hex = scriptByName('Hex Test', db.named('Hex Test')).spell[0];
  assert.equal(hex.count, 6);
});

test('Phthisis drains its controller; Pigment Storm\'s excess hits the controller; Vanishing Verse takes one colour only', () => {
  const { g, a, b } = playing(2);
  const big = put(g, b.id, 'Big Test');
  lands(g, a.id, 'Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp');
  let before = life(g, b);
  cast(g, a.id, 'Phthisis Test', { targets: [big] });
  resolve(g);
  assert.ok(!on(g, big));
  assert.equal(life(g, b), before - 10);
  const bears = put(g, b.id, 'Grizzly Bears');
  lands(g, a.id, 'Mountain', 'Mountain', 'Mountain');
  before = life(g, b);
  cast(g, a.id, 'Storm Test', { targets: [bears] });
  resolve(g);
  assert.ok(!on(g, bears));
  assert.equal(life(g, b), before - 3);
  const golem = put(g, b.id, 'Golem Test');
  lands(g, a.id, 'Plains', 'Swamp');
  assert.throws(() => cast(g, a.id, 'Verse Test', { targets: [golem] }), 'colorless is not monocolored');
});

test('two damage to each untapped creature; Time Wipe saves one; Restore takes any graveyard\'s land', () => {
  const { g, a, b } = playing(2);
  const tapped = put(g, b.id, 'Grizzly Bears');
  obj(g, tapped).tapped = true;
  const untapped = put(g, b.id, 'Grizzly Bears');
  lands(g, a.id, 'Mountain', 'Mountain', 'Mountain');
  cast(g, a.id, 'Cinders Test');
  resolve(g);
  assert.ok(on(g, tapped) && !on(g, untapped));
  const mine = put(g, a.id, 'Big Test');
  lands(g, a.id, 'Plains', 'Plains', 'Plains', 'Plains');
  cast(g, a.id, 'Wipe Test');
  resolve(g);
  answer(g, a.id, (o) => o.find((x) => x.value === mine).value);
  resolve(g);
  assert.ok(!on(g, tapped));
  assert.ok(zone(g, a.id, 'hand').some((u) => g.cardName(obj(g, u)) === 'Big Test'));
  const land = toHand(g, b.id, 'Swamp');
  g.act(b.id, { type: 'move', uid: land, to: 'graveyard' });
  const card = zone(g, b.id, 'graveyard').find((u) => g.cardName(obj(g, u)) === 'Swamp');
  lands(g, a.id, 'Forest', 'Forest');
  cast(g, a.id, 'Restore Test', { targets: [card] });
  resolve(g);
  assert.ok(g.zones.battlefield.some((u) => g.cardName(obj(g, u)) === 'Swamp' && obj(g, u).controller === a.id && obj(g, u).owner === b.id));
});

test('Spoils of Victory finds a basic-type land; Syphon Mind draws for each discard; Maelstrom Pulse takes every copy', () => {
  const { g, a, b } = playing(2);
  lands(g, a.id, 'Forest', 'Forest', 'Forest');
  const field = g.zones.battlefield.length;
  cast(g, a.id, 'Spoils Test');
  resolve(g);
  answer(g, a.id);
  assert.equal(g.zones.battlefield.length, field + 1);
  lands(g, a.id, 'Swamp', 'Swamp', 'Swamp', 'Swamp');
  const h = zone(g, a.id, 'hand').length, hb = zone(g, b.id, 'hand').length;
  cast(g, a.id, 'Syphon Test');
  resolve(g);
  answer(g, b.id);
  assert.equal(zone(g, b.id, 'hand').length, hb - 1);
  assert.equal(zone(g, a.id, 'hand').length, h + 1);
  const b1 = put(g, b.id, 'Grizzly Bears'), b2 = put(g, b.id, 'Grizzly Bears'), mine = put(g, a.id, 'Grizzly Bears'), other = put(g, b.id, 'Golem Test');
  lands(g, a.id, 'Swamp', 'Forest', 'Forest');
  cast(g, a.id, 'Pulse Test', { targets: [b1] });
  resolve(g);
  assert.ok(!on(g, b1) && !on(g, b2) && !on(g, mine), 'every Grizzly Bears');
  assert.ok(on(g, other));
});

test('Crippling Fear spares the chosen type; Deluge of Doom counts card types in your graveyard', () => {
  const { g, a, b } = playing(2);
  const elf = put(g, a.id, 'Elf Test');
  const bears = put(g, b.id, 'Grizzly Bears');
  lands(g, a.id, 'Swamp', 'Swamp', 'Swamp', 'Swamp');
  cast(g, a.id, 'Fear Test');
  resolve(g);
  answer(g, a.id, (o) => (o.find((x) => x.value === 'Elf' || x.label === 'Elf') || o[0]).value);
  resolve(g);
  assert.ok(on(g, elf));
  assert.ok(!on(g, bears));
  for (const n of ['Grizzly Bears', 'Hex Test']) { const u = toHand(g, a.id, n); g.act(a.id, { type: 'move', uid: u, to: 'graveyard' }); } // a creature and a sorcery
  const big = put(g, b.id, 'Big Test');
  lands(g, a.id, 'Swamp', 'Swamp', 'Swamp', 'Swamp');
  cast(g, a.id, 'Deluge Test');
  resolve(g);
  const c = characteristics(g, obj(g, big));
  assert.deepEqual([c.power, c.toughness], [3, 3], 'creature and sorcery: -2/-2 (the Fear on the stack makes no difference)');
});

test('Crackling Doom takes the greatest power', () => {
  const { g, a, b } = playing(2);
  const small = put(g, b.id, 'Grizzly Bears');
  const big = put(g, b.id, 'Big Test');
  lands(g, a.id, 'Mountain', 'Plains', 'Swamp');
  const before = life(g, b);
  cast(g, a.id, 'Doom Test');
  resolve(g);
  const c = answer(g, b.id);
  if (c) assert.deepEqual(c.options.map((o) => o.value), [big]);
  assert.ok(on(g, small) && !on(g, big));
  assert.equal(life(g, b), before - 2);
});

test('five Goblins tapped: 10 to everything; five Vampires: a stolen Vampire; Tomb counts colorless; Atlas needs three of a name', () => {
  const { g, a, b } = playing(2);
  const m = put(g, a.id, 'Marshal Test');
  for (let i = 0; i < 2; i++) put(g, a.id, 'Goblin Test');
  assert.equal(ab(g, a.id, m, /10 damage/).ok, false, 'three Goblins');
  for (let i = 0; i < 2; i++) put(g, a.id, 'Goblin Test');
  const big = put(g, b.id, 'Big Test');
  const la = life(g, a), lb = life(g, b);
  activate(g, a.id, m, /10 damage/);
  resolve(g);
  assert.ok(!on(g, big) && !on(g, m));
  assert.equal(life(g, a), la - 10);
  assert.equal(life(g, b), lb - 10);
  const { g: g2, a: a2, b: b2 } = playing(2);
  const v = put(g2, a2.id, 'Vampire Test');
  for (let i = 0; i < 4; i++) put(g2, a2.id, 'Vampire Test');
  const bear = put(g2, b2.id, 'Grizzly Bears');
  activate(g2, a2.id, v, /Gain control/, { targets: [bear] });
  resolve(g2);
  assert.equal(obj(g2, bear).controller, a2.id);
  assert.match(characteristics(g2, obj(g2, bear)).type, /Vampire/);
  const tomb = put(g2, a2.id, 'Tomb Test');
  put(g2, a2.id, 'Golem Test'); put(g2, a2.id, 'Golem Test');
  lands(g2, a2.id, 'Swamp', 'Swamp');
  const l0 = life(g2, a2);
  activate(g2, a2.id, tomb, /gain 1 life/);
  resolve(g2);
  assert.equal(life(g2, a2), l0 + 2);
  const atlas = put(g2, a2.id, 'Atlas Test');
  assert.equal(ab(g2, a2.id, atlas, /Draw/).ok, false, 'two Swamps');
  lands(g2, a2.id, 'Swamp', 'Swamp', 'Swamp');
  assert.ok(ab(g2, a2.id, atlas, /Draw/).ok, JSON.stringify(ab(g2, a2.id, atlas, /Draw/)));
});
