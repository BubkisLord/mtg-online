// Middle-earth, round D (2): the rest of the Elven Council deck that runs itself now: putting a card from
// your hand onto the battlefield, a graveyard shuffled back, the greatest power, a spell exiled as it resolves.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';
import { characteristics } from '../server/game/layers.js';

const EXTRA = [
  ["Swan Song","{U}","Instant","Counter target enchantment, instant, or sorcery spell. Its controller creates a 2/2 blue Bird creature token with flying.",null,[]],
  ["Growth Spiral","{G}{U}","Instant","Draw a card. You may put a land card from your hand onto the battlefield.",null,[]],
  ["Elvish Piper","{3}{G}","Creature — Elf Shaman","{G}, {T}: You may put a creature card from your hand onto the battlefield.","1/1",[]],
  ["Learn from the Past","{3}{U}","Instant","Target player shuffles their graveyard into their library.\nDraw a card.",null,[]],
  ["Overwhelming Stampede","{3}{G}{G}","Sorcery","Until end of turn, creatures you control gain trample and get +X/+X, where X is the greatest power among creatures you control.",null,[]],
  ["Devastation Tide","{3}{U}{U}","Sorcery","Return all nonland permanents to their owners' hands.\nMiracle {1}{U} (You may cast this card for its miracle cost when you draw it if it's the first card you drew this turn.)",null,["Miracle"]],
  ["Mirkwood Elk","{5}{G}","Creature — Elk","Trample\nWhenever this creature enters or attacks, return target Elf card from your graveyard to your hand. You gain life equal to that card's power.","6/6",["Trample"]],
  ["Elven Farsight","{G}","Sorcery","Scry 3, then you may reveal the top card of your library. If a creature card is revealed this way, draw a card.",null,["Scry"]],
  ["Arbor Elf","{G}","Creature — Elf Druid","{T}: Untap target Forest.","1/1",[]],
  ["Seeds of Renewal","{6}{G}","Sorcery","Undaunted (This spell costs {1} less to cast for each opponent.)\nReturn up to two target cards from your graveyard to your hand. Exile Seeds of Renewal.",null,["Undaunted"]],
  ["Whispersilk Cloak","{3}","Artifact — Equipment","Equipped creature can't be blocked and has shroud. (It can't be the target of spells or abilities.)\nEquip {2}",null,["Equip"]],
  ["Lightning Bolt","{R}","Instant","Lightning Bolt deals 3 damage to any target.",null,[]],
  ['Elf Test', '{G}', 'Creature — Elf', '', '3/1'],
];
const db = dbWith(EXTRA);
const T = table(Object.fromEntries([...EXTRA.map((c) => [c[0], 2]), ['Grizzly Bears', 6], ['Forest', 16], ['Island', 14], ['Mountain', 4]]), db);
const { playing, obj, put, lands, cast, resolveAll, zone, choiceOf, tokens } = T;
const ch = (g, u) => characteristics(g, obj(g, u));
const hand = (g, p) => zone(g, p.id, 'hand').length;
const named = (g, uids, n) => uids.filter((u) => g.cardName(obj(g, u)) === n);

test('these cards are scripted', () => {
  for (const n of ['Swan Song', 'Growth Spiral', 'Elvish Piper', 'Learn from the Past', 'Overwhelming Stampede', 'Mirkwood Elk', 'Elven Farsight', 'Arbor Elf', 'Whispersilk Cloak']) assert.equal(scriptStatus(db.named(n)), 'full', n);
  assert.equal(scriptStatus(db.named('Devastation Tide')), 'full');
  assert.equal(scriptStatus(db.named('Seeds of Renewal')), 'full', 'undaunted: costLess perOpponent');
});

test('Swan Song counters a sorcery and gives its caster a 2/2 flying Bird', () => {
  const { g, a, b } = playing();
  const bears = put(g, a.id, 'Grizzly Bears');
  lands(g, b.id, 'Mountain');
  lands(g, a.id, 'Island');
  const bolt = cast(g, b.id, 'Lightning Bolt', { targets: [bears] });
  cast(g, a.id, 'Swan Song', { targets: [bolt] });
  resolveAll(g);
  assert.ok(g.zones.battlefield.includes(bears));
  assert.equal(tokens(g, 'Bird').filter((o) => o.controller === b.id).length, 1);
});

test('Growth Spiral: draw, then a land from hand onto the battlefield', () => {
  const { g, a } = playing();
  lands(g, a.id, 'Forest', 'Island');
  T.toHand(g, a.id, 'Forest');
  cast(g, a.id, 'Growth Spiral');
  resolveAll(g);
  const c = choiceOf(g, a.id);
  const before = g.zones.battlefield.length;
  g.act(a.id, { type: 'choose', id: c.id, values: [c.options.find((o) => o.label === 'Forest').value] });
  resolveAll(g);
  assert.equal(g.zones.battlefield.length, before + 1);
});

test('Elvish Piper puts a creature card from hand onto the battlefield', () => {
  const { g, a } = playing();
  const piper = put(g, a.id, 'Elvish Piper');
  lands(g, a.id, 'Forest');
  T.toHand(g, a.id, 'Mirkwood Elk');
  g.act(a.id, { type: 'activate', uid: piper, index: 0 });
  resolveAll(g);
  const c = choiceOf(g, a.id);
  g.act(a.id, { type: 'choose', id: c.id, values: [c.options.find((o) => o.label === 'Mirkwood Elk').value] });
  resolveAll(g);
  assert.equal(named(g, g.zones.battlefield, 'Mirkwood Elk').length, 1);
});

test('Learn from the Past shuffles a graveyard into its library and draws', () => {
  const { g, a, b } = playing();
  const x = put(g, b.id, 'Grizzly Bears');
  g.act(b.id, { type: 'move', uid: x, to: 'graveyard' });
  const lib = zone(g, b.id, 'library').length;
  lands(g, a.id, 'Island', 'Island', 'Island', 'Island');
  const lftp = T.toHand(g, a.id, 'Learn from the Past'); // (the opening hand may already hold it)
  const h = hand(g, a);
  cast(g, a.id, 'Learn from the Past', { uid: lftp, targets: [b.id] });
  resolveAll(g);
  assert.equal(zone(g, b.id, 'graveyard').length, 0);
  assert.equal(zone(g, b.id, 'library').length, lib + 1);
  assert.equal(hand(g, a), h); // cast from hand, then a draw
});

test('Overwhelming Stampede: trample and +X/+X, X the greatest power', () => {
  const { g, a } = playing();
  const elf = put(g, a.id, 'Elf Test');
  const bears = put(g, a.id, 'Grizzly Bears');
  lands(g, a.id, 'Forest', 'Forest', 'Forest', 'Forest', 'Forest');
  cast(g, a.id, 'Overwhelming Stampede');
  resolveAll(g);
  assert.equal(ch(g, bears).power, 5);
  assert.equal(ch(g, elf).power, 6);
  assert.ok(ch(g, bears).keywords.has('trample'));
});

test('Devastation Tide returns nonland permanents', () => {
  const { g, a, b } = playing();
  const bears = put(g, b.id, 'Grizzly Bears');
  lands(g, a.id, 'Island', 'Island', 'Island', 'Island', 'Island');
  cast(g, a.id, 'Devastation Tide');
  resolveAll(g);
  assert.ok(!g.zones.battlefield.includes(bears));
  assert.equal(zone(g, a.id, 'battlefield')?.length ?? g.zones.battlefield.filter((u) => obj(g, u).controller === a.id).length, 5);
});

test('Mirkwood Elk returns an Elf card and gains life equal to its power', () => {
  const { g, a } = playing();
  const elf = put(g, a.id, 'Elf Test');
  g.act(a.id, { type: 'move', uid: elf, to: 'graveyard' });
  const gy = zone(g, a.id, 'graveyard').at(-1);
  const l = g.playerById(a.id).life;
  const had = named(g, zone(g, a.id, 'hand'), 'Elf Test').length;
  put(g, a.id, 'Mirkwood Elk');
  resolveAll(g);
  if (choiceOf(g, a.id)) { g.act(a.id, { type: 'choose', id: choiceOf(g, a.id).id, values: [gy] }); resolveAll(g); }
  assert.equal(named(g, zone(g, a.id, 'hand'), 'Elf Test').length, had + 1);
  assert.equal(g.playerById(a.id).life, l + 3);
});

test('Arbor Elf untaps a Forest', () => {
  const { g, a } = playing();
  const elf = put(g, a.id, 'Arbor Elf');
  const [f] = lands(g, a.id, 'Forest');
  obj(g, f).tapped = true;
  g.act(a.id, { type: 'activate', uid: elf, index: 0, targets: [f] });
  resolveAll(g);
  assert.ok(!obj(g, f).tapped);
});

test('Seeds of Renewal returns up to two cards and is exiled', () => {
  const { g, a } = playing();
  const x = put(g, a.id, 'Grizzly Bears');
  g.act(a.id, { type: 'move', uid: x, to: 'graveyard' });
  const gy = zone(g, a.id, 'graveyard').at(-1);
  lands(g, a.id, 'Forest', 'Forest', 'Forest', 'Forest', 'Forest', 'Forest', 'Forest');
  const had = named(g, zone(g, a.id, 'hand'), 'Grizzly Bears').length;
  cast(g, a.id, 'Seeds of Renewal', { targets: [gy] });
  resolveAll(g);
  assert.equal(named(g, zone(g, a.id, 'hand'), 'Grizzly Bears').length, had + 1);
  assert.equal(named(g, g.zones.exile, 'Seeds of Renewal').length, 1);
});

test('Whispersilk Cloak: equipped creature is unblockable and has shroud', () => {
  const { g, a } = playing();
  const bears = put(g, a.id, 'Grizzly Bears');
  const cloak = put(g, a.id, 'Whispersilk Cloak');
  obj(g, cloak).attachedTo = bears;
  assert.ok(ch(g, bears).keywords.has('unblockable'));
  assert.ok(ch(g, bears).keywords.has('shroud'));
});
