// Activated abilities and static effects, thirteenth round: drafted filters are checked against real type words
// (subtypes.js), so a misread phrase ("each of those creatures", "the greatest mana value among …") goes back to
// the manual lines instead of becoming a filter that matches nothing. With it: "for each Plains" counts Plains,
// "Enchanted creatures you control" and "equipped attacking creature" read as enchanted/equipped, and "each color
// among permanents you control" counts colors (Faeburrow Elder's pump and its mana).
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';
import { draftScript } from '../server/cards/drafter.js';
import { characteristics } from '../server/game/layers.js';
import { manaAbilitiesOf } from '../server/game/mana.js';

const EXTRA = [
  ['Lotus Test', '{3}{W}', 'Sorcery', 'Create a 1/1 white Ally creature token for each Plains you control.'],
  ['Armont Test', '{2}{W}{B}', 'Creature — Human Knight', 'Enchanted creatures you control get +1/+1.', '3/3'],
  ['Faeburrow Test', '{1}{G}{U}', 'Creature — Treefolk Druid', 'This creature gets +1/+1 for each color among permanents you control.\n{T}: For each color among permanents you control, add one mana of that color.', '2/2'],
  ['Aura Test', '{W}', 'Enchantment — Aura', 'Enchant creature'],
  ['Red Test', '{R}', 'Creature — Goblin', '', '1/1'],
];
const db = dbWith(EXTRA);
const T = table(Object.fromEntries([...EXTRA.map((c) => [c[0], 2]), ['Grizzly Bears', 6], ['Forest', 10], ['Island', 10], ['Plains', 10], ['Swamp', 8]]), db);
const { playing, obj, lands, put, cast, tokens } = T;
function resolve(g) { for (let i = 0; i < 20 && g.zones.stack.length; i++) for (const p of g.players) if (g.zones.stack.length) { try { g.act(p.id, { type: 'pass' }); } catch { /* not theirs */ } } }
const draft = (type, text, pt) => draftScript({ name: 'Testy', cost: '{2}', type, text, pt, layout: 'normal' });

test('every card here plays fully', () => {
  for (const [name] of EXTRA.slice(0, 3)) assert.equal(scriptStatus(db.named(name)), 'full', name);
});

test('a phrase misread as made-up types is left to the player, not drafted as a filter', () => {
  const r = draft('Creature — Kraken', 'When this creature enters, goad all creatures your opponents control, then put a stun counter on each of those creatures.', [5, 5]);
  assert.ok(!r || r.status !== 'full', JSON.stringify(r));
  assert.ok(!JSON.stringify(r || {}).includes('Those'));
  // the same words after "tap all" are read (22 Dec 2026): stun counters on what was tapped
  const t = draft('Creature — Kraken', 'When this creature enters, tap all creatures your opponents control, then put a stun counter on each of those creatures.', [5, 5]);
  assert.deepEqual(t.triggers[0].do, [{ tap: true, to: 'all:creature.notYou' }, { addCounter: { n: 1, kind: 'stun' }, to: 'all:creature.notYou' }]);
  // a custom creature type on the card's own type line still reads
  const own = draft('Creature — Gnomeling', 'Other Gnomelings you control get +1/+1.', [1, 1]);
  assert.equal(own?.static?.[0]?.filter, 'creature.you.other.Gnomeling');
});

test('"for each Plains you control" counts Plains', () => {
  const { g, a } = playing(2);
  lands(g, a.id, 'Plains', 'Plains', 'Plains', 'Plains');
  cast(g, a.id, 'Lotus Test');
  resolve(g);
  assert.equal(tokens(g, 'Ally').length, 4);
});

test('Enchanted creatures you control get +1/+1', () => {
  const { g, a } = playing(2);
  put(g, a.id, 'Armont Test');
  const bears = put(g, a.id, 'Grizzly Bears'), other = put(g, a.id, 'Grizzly Bears');
  const aura = put(g, a.id, 'Aura Test');
  obj(g, aura).attachedTo = bears;
  assert.equal(characteristics(g, obj(g, bears)).power, 3);
  assert.equal(characteristics(g, obj(g, other)).power, 2);
});

test('Faeburrow Elder counts colors among your permanents, for its size and its mana', () => {
  const { g, a } = playing(2);
  const elder = put(g, a.id, 'Faeburrow Test');
  assert.equal(characteristics(g, obj(g, elder)).power, 4, 'green and blue');
  put(g, a.id, 'Red Test');
  assert.equal(characteristics(g, obj(g, elder)).power, 5);
  const ab = manaAbilitiesOf(g, obj(g, elder));
  assert.equal(ab.length, 1);
  assert.deepEqual([...ab[0].choices[0]].sort(), ['G', 'R', 'U']);
});
