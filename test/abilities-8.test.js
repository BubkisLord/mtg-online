// Activated abilities and static effects, eighth round: Classes drafted from their text (drafter-abilities.js
// draftClass). "{1}{G}: Level 2" lines split the card into levels; each level's lines run only from that level on;
// each Level ability is a sorcery usable one level below; "When this Class becomes level N, …" runs with it.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';
import { scriptByName } from '../server/cards/registry.js';
import { seesTop } from '../server/game/statics.js';
import { manaAbilitiesOf } from '../server/game/mana.js';
import { characteristics, hasKeyword } from '../server/game/layers.js';

const EXTRA = [
  ['Ranger Test', '{1}{G}', 'Enchantment — Class', '(Gain the next level as a sorcery to add its ability.)\nWhen this Class enters, create a 2/2 green Wolf creature token.\n{1}{G}: Level 2\nWhenever you attack, put a +1/+1 counter on target attacking creature.\n{3}{G}: Level 3\nYou may look at the top card of your library any time.\nYou may cast creature spells from the top of your library.'],
  ['Cleric Test', '{W}', 'Enchantment — Class', "(Gain the next level as a sorcery to add its ability.)\nIf you would gain life, you gain that much life plus 1 instead.\n{3}{W}: Level 2\nWhenever you gain life, put a +1/+1 counter on target creature you control.\n{4}{W}: Level 3\nWhen this Class becomes level 3, return target creature card from your graveyard to the battlefield. You gain life equal to that creature's toughness."],
  ['Mine Test', '', 'Land — Urza’s Mine', "{T}: Add {C}. If you control an Urza's Power-Plant and an Urza's Tower, add {C}{C} instead."],
  ["Urza's Power Plant", '', 'Land — Urza’s Power-Plant', '{T}: Add {C}.'],
  ["Urza's Tower", '', 'Land — Urza’s Tower', '{T}: Add {C}.'],
  ['Seer Test', '{1}{G}{W}', 'Creature — Human Druid', 'Sacrifice this creature: Return target Dinosaur card from your graveyard to your hand.', '2/3'],
  ['Dino Test', '{3}{G}', 'Creature — Dinosaur', '', '4/4'],
  ['Ceratops Test', '{2}{G}{G}', 'Creature — Dinosaur', '{G}: This creature gains your choice of reach, trample, or haste until end of turn.', '5/4'],
  ['Nivix Test', '{U}{R}', 'Creature — Human Wizard', '{1}{U}{R}: Copy target instant or sorcery spell you control. You may choose new targets for the copy.', '2/2'],
  ['Shock Test', '{R}', 'Instant', 'Shock Test deals 2 damage to any target.'],
  ['Sanctum Test', '', 'Land', '{T}: Add {C}.\n{2}, {T}: Target legendary creature becomes a God in addition to its other types. Put a +1/+1 counter on it.'],
  ['Legend Test', '{G}', 'Legendary Creature — Elf', '', '1/1'],
  ['Slate Test', '{4}', 'Artifact', '{4}, {T}, Discard your hand: Draw a card for each creature you control.'],
  ['Jolrael Test', '{1}{G}', 'Legendary Creature — Cat Druid', '{4}{G}{G}: Until end of turn, creatures you control have base power and toughness X/X, where X is the number of cards in your hand.', '1/3'],
];
const db = dbWith(EXTRA);
const T = table(Object.fromEntries([...EXTRA.map((c) => [c[0], 2]), ['Grizzly Bears', 6], ['Forest', 24], ['Plains', 14], ['Island', 8], ['Mountain', 8]]), db);
const { playing, obj, lands, put, toHand, zone, abilities, life, tokens } = T;
function resolve(g) { for (let i = 0; i < 20 && g.zones.stack.length; i++) for (const p of g.players) if (g.zones.stack.length) { try { g.act(p.id, { type: 'pass' }); } catch { /* not theirs */ } } }
const ab = (g, pid, uid, re) => abilities(g, pid, uid)?.find((x) => re.test(x.text));
const activate = (g, pid, uid, re, extra = {}) => g.act(pid, { type: 'activate', uid, index: ab(g, pid, uid, re).index, ...extra });

test('Classes draft fully, level by level', () => {
  for (const [name] of EXTRA) assert.equal(scriptStatus(db.named(name)), 'full', name);
  const s = scriptByName('Ranger Test', db.named('Ranger Test'));
  assert.deepEqual(s.activated.map((a) => [a.text, a.activeIf.levelIs, a.speed]), [['{1}{G}: Level 2', 1, 'sorcery'], ['{3}{G}: Level 3', 2, 'sorcery']]);
  assert.deepEqual(s.triggers.map((t) => t.if?.level ?? 1), [1, 2]);
  assert.deepEqual(s.static.map((x) => x.if.level), [3, 3]);
});

test('Ranger Class: a Wolf, then levels in order; level 3 lets you see the top card', () => {
  const { g, a } = playing(2);
  const r = toHand(g, a.id, 'Ranger Test');
  lands(g, a.id, 'Forest', 'Forest');
  g.act(a.id, { type: 'cast', uid: r });
  resolve(g);
  const cls = g.zones.battlefield.find((u) => g.cardName(obj(g, u)) === 'Ranger Test');
  assert.equal(tokens(g, 'Wolf').length, 1);
  lands(g, a.id, 'Forest', 'Forest', 'Forest', 'Forest', 'Forest', 'Forest');
  assert.equal(ab(g, a.id, cls, /Level 3/).ok, false, 'level 2 first');
  assert.ok(!seesTop(g, a.id));
  activate(g, a.id, cls, /Level 2/);
  resolve(g);
  assert.equal(obj(g, cls).level, 2);
  assert.equal(ab(g, a.id, cls, /Level 2/).ok, false, 'already level 2');
  activate(g, a.id, cls, /Level 3/);
  resolve(g);
  assert.equal(obj(g, cls).level, 3);
  assert.ok(seesTop(g, a.id));
});

test('Cleric Class: +1 life from level 1; level 3 brings a creature back and gains its toughness', () => {
  const { g, a } = playing(2);
  const cls = put(g, a.id, 'Cleric Test');
  const dead = toHand(g, a.id, 'Grizzly Bears');
  g.act(a.id, { type: 'move', uid: dead, to: 'graveyard' });
  const card = zone(g, a.id, 'graveyard').find((u) => g.cardName(obj(g, u)) === 'Grizzly Bears');
  lands(g, a.id, 'Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains');
  activate(g, a.id, cls, /Level 2/);
  resolve(g);
  const before = life(g, a);
  activate(g, a.id, cls, /Level 3/, { targets: [card] });
  resolve(g);
  for (const p of g.players) { const c = g.choices.find((x) => x.pid === p.id); if (c) g.act(p.id, { type: 'choose', id: c.id, values: [c.options[0].value] }); }
  resolve(g);
  assert.equal(obj(g, cls).level, 3);
  const bears = g.zones.battlefield.find((u) => g.cardName(obj(g, u)) === 'Grizzly Bears');
  assert.ok(bears, 'back on the battlefield');
  assert.equal(life(g, a), before + 2 + 1, 'its toughness, plus one from level 1');
});

test('Urza\'s Mine makes two with the other two; Atzocan Seer returns a Dinosaur; Ceratops picks a keyword', () => {
  const { g, a } = playing(2);
  const mine = put(g, a.id, 'Mine Test');
  assert.deepEqual(manaAbilitiesOf(g, obj(g, mine))[0].choices, [['C']]);
  put(g, a.id, "Urza's Power Plant"); put(g, a.id, "Urza's Tower");
  assert.deepEqual(manaAbilitiesOf(g, obj(g, mine))[0].choices, [['C', 'C']]);
  const d = toHand(g, a.id, 'Dino Test');
  g.act(a.id, { type: 'move', uid: d, to: 'graveyard' });
  const card = zone(g, a.id, 'graveyard').find((u) => g.cardName(obj(g, u)) === 'Dino Test');
  const seer = put(g, a.id, 'Seer Test');
  activate(g, a.id, seer, /Return target/, { targets: [card], sacrifice: seer });
  resolve(g);
  assert.ok(zone(g, a.id, 'hand').some((u) => g.cardName(obj(g, u)) === 'Dino Test'));
  const cer = put(g, a.id, 'Ceratops Test');
  lands(g, a.id, 'Forest');
  activate(g, a.id, cer, /your choice/);
  resolve(g);
  const c = g.choices.find((x) => x.pid === a.id);
  g.act(a.id, { type: 'choose', id: c.id, values: [c.options.find((o) => o.label === 'Trample').value] });
  resolve(g);
  assert.ok(hasKeyword(g, obj(g, cer), 'trample'));
});

test('Nivix Guildmage copies your spell; Tyrite Sanctum makes a God; Slate discards the hand; Jolrael sets X/X', () => {
  const { g, a, b } = playing(2);
  const nv = put(g, a.id, 'Nivix Test');
  lands(g, a.id, 'Mountain', 'Mountain', 'Island', 'Island');
  const shock = toHand(g, a.id, 'Shock Test');
  g.act(a.id, { type: 'cast', uid: shock, targets: [b.id] });
  const before = life(g, b);
  activate(g, a.id, nv, /Copy target/, { targets: [g.zones.stack.at(-1)] });
  resolve(g);
  for (let i = 0; i < 5; i++) { const c = g.choices.find((x) => x.pid === a.id); if (!c) break; g.act(a.id, { type: 'choose', id: c.id, values: [c.options[0].value] }); resolve(g); }
  resolve(g);
  assert.equal(life(g, b), before - 4, 'the copy and the spell');
  const st = put(g, a.id, 'Sanctum Test');
  const legend = put(g, a.id, 'Legend Test');
  lands(g, a.id, 'Plains', 'Plains');
  activate(g, a.id, st, /God/, { targets: [legend] });
  resolve(g);
  assert.match(characteristics(g, obj(g, legend)).type, /\bGod\b/);
  assert.equal(obj(g, legend).counters?.['+1/+1'], 1);
  const slate = put(g, a.id, 'Slate Test');
  const jo = put(g, a.id, 'Jolrael Test'); // before the Slate discards the hand it might be in
  lands(g, a.id, 'Forest', 'Forest', 'Forest', 'Forest');
  const creatures = g.zones.battlefield.filter((u) => obj(g, u).controller === a.id && characteristics(g, obj(g, u)).creature).length;
  activate(g, a.id, slate, /Draw a card/);
  resolve(g);
  assert.equal(zone(g, a.id, 'hand').length, creatures);
  lands(g, a.id, 'Forest', 'Forest', 'Forest', 'Forest', 'Forest', 'Forest');
  const n = zone(g, a.id, 'hand').length;
  activate(g, a.id, jo, /base power/);
  resolve(g);
  const c = characteristics(g, obj(g, jo));
  assert.deepEqual([c.power, c.toughness], [n, n]);
});

