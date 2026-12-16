// A trigger that fires while another ability is partway through resolving (Model of Unity's scry makes
// Celeborn the Wise trigger) waits until that resolution ends, instead of going on top and stranding it.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';

const EXTRA = [
  ["Plea for Power","{3}{U}","Sorcery","Will of the council — Starting with you, each player votes for time or knowledge. If time gets more votes, take an extra turn after this one. If knowledge gets more votes or the vote is tied, draw three cards.",null,["Will of the council"]],
  ["Model of Unity","{3}","Artifact","Whenever players finish voting, you and each opponent who voted for a choice you voted for may scry 2.\n{T}: Add one mana of any color.",null,["Scry"]],
  ['Celeborn the Wise', '{3}{G}', 'Legendary Creature — Elf Noble', 'Whenever you attack with one or more Elves, scry 1.\nWhenever you scry, Celeborn gets +1/+1 until end of turn for each card looked at while scrying this way.', '3/3'],
];
const db = dbWith(EXTRA);
const T = table({ 'Model of Unity': 2, 'Plea for Power': 2, 'Celeborn the Wise': 2, Island: 30, 'Grizzly Bears': 6 }, db);
const { playing, put, lands, cast, resolveAll, choiceOf, obj } = T;
const vote = (g, pid, label) => { const c = choiceOf(g, pid); g.act(pid, { type: 'choose', id: c.id, values: [c.options.find((o) => o.label === label).value] }); };

test('Model of Unity + Celeborn: both scries finish and the stack empties', () => {
  const { g, a, b } = playing(2);
  put(g, a.id, 'Model of Unity');
  const cel = put(g, a.id, 'Celeborn the Wise');
  lands(g, a.id, 'Island', 'Island', 'Island', 'Island');
  cast(g, a.id, 'Plea for Power'); resolveAll(g);
  vote(g, a.id, 'Time'); vote(g, b.id, 'Time'); resolveAll(g);
  assert.ok(g.playerById(a.id).peek, 'you scry first');
  g.act(a.id, { type: 'peekDone' });
  assert.ok(g.playerById(b.id).peek, 'then the opponent who agreed');
  assert.ok(obj(g, g.zones.stack.at(-1)).resolving, "Celeborn's trigger waits under the resolving ability");
  g.act(b.id, { type: 'peekDone' }); resolveAll(g);
  assert.equal(g.zones.stack.length, 0, 'nothing is stranded');
  assert.equal(obj(g, cel).temp?.pump?.length, 1, "Celeborn's trigger resolved after Model of Unity's");
});
