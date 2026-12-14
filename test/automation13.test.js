// Card automation, thirteenth round: cascade.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';
import { characteristics } from '../server/game/layers.js';

const CASCADE = 'Cascade (When you cast this spell, exile cards from the top of your library until you exile a nonland card that costs less. You may cast it without paying its mana cost. Put the exiled cards on the bottom of your library in a random order.)';
const EXTRA = [
  ['Braid Test', '{2}{R}{G}', 'Creature — Elf Berserker', `${CASCADE}\nHaste`, '3/2', ['Cascade', 'Haste']],
  ['Study Hall', '', 'Land', "{T}: Add {C}.\n{1}, {T}: Add one mana of any color. When you spend this mana to cast your commander, scry X, where X is the number of times it's been cast from the command zone this game."],
  ['Coup Test', '{X}{W}{W}', 'Sorcery', 'Create X 1/1 white Soldier creature tokens. If X is 5 or more, destroy all other creatures.'],
  ['Twin Test', '{4}{R}{G}', 'Sorcery', `Cascade, cascade (When you cast this spell, exile cards from the top of your library until you exile a nonland card that costs less. You may cast it without paying its mana cost. Put the exiled cards on the bottom of your library in a random order.)\nYou gain 2 life.`, null, ['Cascade']],
];
const db = dbWith(EXTRA);
const T = table({ 'Braid Test': 2, 'Twin Test': 1, 'Grizzly Bears': 4, Shock: 4, 'Llanowar Elves': 2, 'Study Hall': 1, 'Coup Test': 2, Plains: 10, Mountain: 14, Forest: 14 }, db);
const { playing, obj, lands, zone, toHand, put } = T;
const ch = (g, u) => characteristics(g, obj(g, u));
function resolve(g) { for (let i = 0; i < 20 && g.zones.stack.length; i++) for (const p of g.players) if (g.zones.stack.length) { try { g.act(p.id, { type: 'pass' }); } catch { /* not theirs */ } } }
// Put cards (by name, in this order) on top of a library.
function stack(g, pid, ...names) {
  const lib = zone(g, pid, 'library');
  for (const n of [...names].reverse()) {
    const i = lib.findIndex((u) => g.cardName(obj(g, u)) === n);
    if (i >= 0) { lib.unshift(...lib.splice(i, 1)); continue; }
    const hand = zone(g, pid, 'hand'); // drawn in the opening hand: put it back on top
    const h = hand.findIndex((u) => g.cardName(obj(g, u)) === n);
    assert.ok(h >= 0, `${n} in the library or the hand`);
    const [u] = hand.splice(h, 1);
    obj(g, u).zone = 'library';
    lib.unshift(u);
  }
}
const choice = (g, pid) => g.stateFor(pid).choice;
const named = (g, n) => g.zones.battlefield.filter((u) => ch(g, u).name === n);

test('statuses: cascade runs by itself', () => {
  assert.equal(scriptStatus(db.named('Braid Test')), 'full');
  assert.equal(scriptStatus(db.named('Twin Test')), 'full');
});

test('cascade: lands are passed over, the cheaper spell is cast free above it, the rest go to the bottom', () => {
  const { g, a } = playing();
  lands(g, a.id, 'Mountain', 'Mountain', 'Forest', 'Forest');
  const braid = toHand(g, a.id, 'Braid Test');
  stack(g, a.id, 'Forest', 'Mountain', 'Grizzly Bears');
  const libBefore = zone(g, a.id, 'library').length;
  g.act(a.id, { type: 'cast', uid: braid });
  const c = choice(g, a.id);
  assert.ok(c?.mine, 'the caster chooses');
  assert.deepEqual(c.options.map((o) => o.value), ['cast', 'no']);
  assert.equal(g.zones.stack.length, 1, 'the stack waits');
  g.act(a.id, { type: 'choose', id: c.id, values: ['cast'] });
  assert.equal(g.zones.stack.length, 2);
  assert.equal(g.cardName(obj(g, g.zones.stack.at(-1))), 'Grizzly Bears', 'the free spell is on top');
  const lib = zone(g, a.id, 'library');
  assert.equal(lib.length, libBefore - 1);
  assert.deepEqual(new Set(lib.slice(-2).map((u) => g.cardName(obj(g, u)))), new Set(['Forest', 'Mountain']), 'the lands went to the bottom');
  resolve(g);
  assert.equal(named(g, 'Grizzly Bears').length, 1);
  assert.equal(named(g, 'Braid Test').length, 1);
  assert.equal(g.zones.exile.length, 0);
});

test('cascade: a targeted hit is cast at the target picked; declining puts it on the bottom', () => {
  const { g, a, b } = playing();
  lands(g, a.id, 'Mountain', 'Mountain', 'Forest', 'Forest', 'Mountain', 'Forest', 'Mountain', 'Forest');
  const braid = toHand(g, a.id, 'Braid Test');
  stack(g, a.id, 'Shock');
  const life = g.playerById(b.id).life;
  g.act(a.id, { type: 'cast', uid: braid });
  let c = choice(g, a.id);
  assert.equal(c.options[0].value, `at:${b.id}`, 'an opponent first');
  g.act(a.id, { type: 'choose', id: c.id, values: [`at:${b.id}`] });
  resolve(g);
  assert.equal(g.playerById(b.id).life, life - 2);
  // the second Braid: decline the hit
  const braid2 = toHand(g, a.id, 'Braid Test');
  stack(g, a.id, 'Grizzly Bears');
  g.act(a.id, { type: 'cast', uid: braid2 });
  c = choice(g, a.id);
  g.act(a.id, { type: 'choose', id: c.id, values: ['no'] });
  const lib = zone(g, a.id, 'library');
  assert.equal(g.cardName(obj(g, lib.at(-1))), 'Grizzly Bears');
  resolve(g);
  assert.equal(named(g, 'Grizzly Bears').length, 0);
});

test('cascade, cascade: two hits, one after the other', () => {
  const { g, a } = playing();
  lands(g, a.id, 'Mountain', 'Mountain', 'Mountain', 'Forest', 'Forest', 'Forest');
  const twin = toHand(g, a.id, 'Twin Test');
  stack(g, a.id, 'Grizzly Bears', 'Llanowar Elves');
  const life = g.playerById(a.id).life;
  g.act(a.id, { type: 'cast', uid: twin });
  g.act(a.id, { type: 'choose', id: choice(g, a.id).id, values: ['cast'] });
  g.act(a.id, { type: 'choose', id: choice(g, a.id).id, values: ['cast'] });
  assert.deepEqual(g.zones.stack.map((u) => g.cardName(obj(g, u))), ['Twin Test', 'Grizzly Bears', 'Llanowar Elves']);
  resolve(g);
  assert.equal(named(g, 'Grizzly Bears').length, 1);
  assert.equal(named(g, 'Llanowar Elves').length, 1);
  assert.equal(g.playerById(a.id).life, life + 2);
});

test('cascade: nothing cheaper in the library: everything exiled goes back to the bottom', () => {
  const { g, a } = playing();
  lands(g, a.id, 'Mountain', 'Mountain', 'Forest', 'Forest');
  const braid = toHand(g, a.id, 'Braid Test');
  const lib = zone(g, a.id, 'library');
  for (const u of [...lib]) if (!/Mountain|Forest/.test(g.cardName(obj(g, u)))) lib.splice(lib.indexOf(u), 1); // lands only
  const n = lib.length;
  g.act(a.id, { type: 'cast', uid: braid });
  assert.ok(!choice(g, a.id));
  assert.equal(zone(g, a.id, 'library').length, n);
  assert.equal(g.zones.exile.length, 0);
});

test('Study Hall: its mana casting your commander scries X, X the times it was cast from the command zone', () => {
  const { g, a } = playing();
  const cmd = toHand(g, a.id, 'Grizzly Bears');
  const o = obj(g, cmd);
  zone(g, a.id, 'hand').splice(zone(g, a.id, 'hand').indexOf(cmd), 1);
  zone(g, a.id, 'command').push(cmd);
  Object.assign(o, { zone: 'command', isCommander: true });
  g.playerById(a.id).commanderCasts = 1; // cast once before: {2} tax, and this cast makes it twice
  const hall = put(g, a.id, 'Study Hall');
  lands(g, a.id, 'Forest', 'Forest', 'Forest', 'Forest');
  const st = g.stateFor(a.id);
  assert.ok(st.mana.castable[cmd]?.[0]?.ok, 'castable with the tax');
  g.act(a.id, { type: 'tap', uid: hall, mana: 'G' });
  g.act(a.id, { type: 'cast', uid: cmd });
  resolve(g);
  const peek = g.playerById(a.id).peek;
  assert.ok(peek?.reason === 'scry', 'a scry');
  assert.equal(peek.uids.length, 2, 'scry 2');
});

test('Martial Coup-style: X Soldiers, and if X is 5 or more every other creature is destroyed', () => {
  const { g, a, b } = playing();
  lands(g, a.id, ...Array(9).fill('Plains'));
  const bears = put(g, b.id, 'Grizzly Bears');
  const coup = toHand(g, a.id, 'Coup Test');
  g.act(a.id, { type: 'cast', uid: coup, x: 4 });
  resolve(g);
  assert.equal(named(g, 'Soldier').length, 4);
  assert.ok(g.zones.battlefield.includes(bears), 'X = 4: nothing destroyed');
  g.act(a.id, { type: 'untapAll' });
  const coup2 = toHand(g, a.id, 'Coup Test');
  g.act(a.id, { type: 'cast', uid: coup2, x: 5 });
  resolve(g);
  assert.ok(!g.zones.battlefield.includes(bears));
  assert.equal(named(g, 'Soldier').length, 5, 'only the new Soldiers stay');
});
