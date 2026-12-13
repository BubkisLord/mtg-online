// Card automation, tenth round: planeswalker loyalty abilities and emblems.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith, endTurn } from './helpers.js';
import { draftScript } from '../server/cards/drafter.js';
import { scriptStatus } from '../server/cards/status.js';
import { characteristics, hasKeyword } from '../server/game/layers.js';

const EXTRA = [
  ['Champion Test', '{G}{G}', 'Legendary Planeswalker — Elspeth', '+1: Create three 1/1 white Soldier creature tokens.\n−3: Destroy all creatures with power 4 or greater.\n−7: You get an emblem with "Creatures you control get +2/+2 and have flying."', '4'],
  ['Half Test', '{G}', 'Legendary Planeswalker — Test', '+1: You gain 1 life.\n−2: Return all creature cards from your graveyard to your hand and they gain a random ability.', '2'],
  ['Big Test', '{G}', 'Creature — Beast', '', '4/4'],
];
const db = dbWith(EXTRA);
const T = table(Object.fromEntries([...EXTRA.map((c) => [c[0], 2]), ['Grizzly Bears', 6], ['Forest', 20]]), db);
const { playing, obj, put, throwsGame } = T;
const ch = (g, u) => characteristics(g, obj(g, u));
const field = (g, name) => g.zones.battlefield.filter((u) => ch(g, u).name === name);
const abilities = (g, pid, uid) => g.stateFor(pid).mana.abilities[uid] || [];
const use = (g, pid, uid, loyalty) => g.act(pid, { type: 'activate', uid, index: abilities(g, pid, uid).find((x) => x.loyalty === loyalty).index });
function resolve(g) { for (let i = 0; i < 20 && g.zones.stack.length; i++) for (const p of g.players) if (g.zones.stack.length) { try { g.act(p.id, { type: 'pass' }); } catch { /* not theirs */ } } }

test('planeswalker drafts: each loyalty line is a sorcery-speed ability with its loyalty cost', () => {
  const s = draftScript(db.named('Champion Test'));
  assert.equal(scriptStatus(db.named('Champion Test')), 'full');
  assert.deepEqual(s.activated.map((x) => [x.loyalty, x.speed, x.cost]), [[1, 'sorcery', ''], [-3, 'sorcery', ''], [-7, 'sorcery', '']]);
  assert.deepEqual(s.activated[2].do, [{ emblem: { static: [{ anthem: [2, 2], filter: 'creature.you' }, { grant: ['flying'], filter: 'creature.you' }], text: 'Creatures you control get +2/+2 and have flying.' } }]);
  const h = draftScript(db.named('Half Test'));
  assert.equal(h.status, 'partial');
  assert.equal(h.activated.length, 1);
  assert.equal(h.manual.length, 1);
});

test('planeswalker: enters with its loyalty; +1 adds loyalty, one ability a turn, minus costs need the loyalty', () => {
  const { g, a, b } = playing();
  const pw = put(g, a.id, 'Champion Test');
  assert.equal(obj(g, pw).counters.loyalty, 4);
  use(g, a.id, pw, 1);
  assert.equal(obj(g, pw).counters.loyalty, 5, 'the cost is paid as it is activated');
  resolve(g);
  assert.equal(field(g, 'Soldier').length, 3);
  assert.ok(abilities(g, a.id, pw).every((x) => !x.ok && /one loyalty ability/.test(x.why)));
  throwsGame(() => use(g, a.id, pw, -3));
  endTurn(g, a.id);
  assert.ok(abilities(g, a.id, pw).every((x) => !x.ok), 'not on an opponent’s turn');
  endTurn(g, b.id);
  const big = put(g, b.id, 'Big Test');
  const bears = put(g, a.id, 'Grizzly Bears');
  use(g, a.id, pw, -3);
  resolve(g);
  assert.equal(obj(g, pw).counters.loyalty, 2);
  assert.ok(!g.zones.battlefield.includes(big), 'the 4/4 is destroyed');
  assert.ok(g.zones.battlefield.includes(bears));
  endTurn(g, a.id); endTurn(g, b.id);
  assert.equal(abilities(g, a.id, pw).find((x) => x.loyalty === -3).ok, false, 'two loyalty is not enough for −3');
  throwsGame(() => use(g, a.id, pw, -3));
});

test('planeswalker: an ability that takes the last loyalty puts it in the graveyard; the emblem stays', () => {
  const { g, a, b } = playing();
  const pw = put(g, a.id, 'Champion Test');
  obj(g, pw).counters.loyalty = 7;
  const bears = put(g, a.id, 'Grizzly Bears');
  const theirs = put(g, b.id, 'Grizzly Bears');
  use(g, a.id, pw, -7);
  resolve(g);
  assert.ok(!g.zones.battlefield.includes(pw), 'no loyalty left');
  assert.deepEqual([ch(g, bears).power, ch(g, bears).toughness], [4, 4]);
  assert.equal(hasKeyword(g, obj(g, bears), 'flying'), true);
  assert.equal(ch(g, theirs).power, 2, "only the emblem owner's creatures");
  const later = put(g, a.id, 'Grizzly Bears');
  assert.equal(ch(g, later).power, 4);
  assert.deepEqual(g.stateFor(b.id).players.find((p) => p.id === a.id).emblems, [{ from: 'Champion Test', text: 'Creatures you control get +2/+2 and have flying.' }]);
});

test('a partly scripted planeswalker still has its scripted abilities', () => {
  const { g, a } = playing();
  const pw = put(g, a.id, 'Half Test');
  assert.equal(obj(g, pw).counters.loyalty, 2);
  use(g, a.id, pw, 1);
  resolve(g);
  assert.equal(obj(g, pw).counters.loyalty, 3);
});
