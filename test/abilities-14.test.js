// Activated abilities and static effects, fourteenth round: "Put a +1/+1 counter on each of those creatures" after
// returning them (Smile at Death), "for each creature attacking you" and "Prevent all combat damage … by non-Spider
// creatures" (Arachnogenesis), a pump that brings the creature back if it dies this turn (Demonic Gifts), a wrath
// that returns one of the dead as a black Zombie (Necromantic Selection), and "Exile ~." closing a spell.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';
import { characteristics } from '../server/game/layers.js';
import { countOf } from '../server/game/targets-filter.js';

const EXTRA = [
  ['Smile Test', '{2}{W}', 'Sorcery', 'Return up to two target creature cards with power 2 or less from your graveyard to the battlefield. Put a +1/+1 counter on each of those creatures.'],
  ['Spider Test', '{2}{G}', 'Instant', 'Create X 1/2 green Spider creature tokens with reach, where X is the number of creatures attacking you. Prevent all combat damage that would be dealt this turn by non-Spider creatures.'],
  ['Gifts Test', '{1}{B}', 'Instant', 'Until end of turn, target creature gets +2/+0 and gains "When this creature dies, return it to the battlefield under its owner\'s control."'],
  ['Selection Test', '{4}{B}{B}', 'Sorcery', "Destroy all creatures, then return a creature card put into a graveyard this way to the battlefield under your control. It's a black Zombie in addition to its other colors and types. Exile Selection Test."],
  ['Study Test', '{1}{U}', 'Sorcery', 'Draw two cards. Exile Study Test.'],
];
const db = dbWith(EXTRA);
const T = table(Object.fromEntries([...EXTRA.map((c) => [c[0], 2]), ['Grizzly Bears', 6], ['Forest', 10], ['Island', 10], ['Plains', 10], ['Swamp', 10]]), db);
const { playing, obj, lands, put, toHand, zone, cast, choiceOf, tokens } = T;
function resolve(g) { for (let i = 0; i < 20 && g.zones.stack.length; i++) for (const p of g.players) if (g.zones.stack.length) { try { g.act(p.id, { type: 'pass' }); } catch { /* not theirs */ } } }
const named = (g, pid, name) => g.zones.battlefield.filter((u) => obj(g, u).controller === pid && g.cardName(obj(g, u)) === name);
const toGrave = (g, pid, name) => { const u = toHand(g, pid, name); g.act(pid, { type: 'move', uid: u, to: 'graveyard' }); return zone(g, pid, 'graveyard').at(-1); };

test('every card here plays fully', () => {
  for (const [name] of EXTRA) assert.equal(scriptStatus(db.named(name)), 'full', name);
});

test('Smile at Death: the creatures come back with a +1/+1 counter each', () => {
  const { g, a } = playing(2);
  const one = toGrave(g, a.id, 'Grizzly Bears'), two = toGrave(g, a.id, 'Grizzly Bears');
  lands(g, a.id, 'Plains', 'Plains', 'Plains');
  cast(g, a.id, 'Smile Test', { targets: [one, two] });
  resolve(g);
  const back = named(g, a.id, 'Grizzly Bears');
  assert.equal(back.length, 2);
  for (const u of back) assert.equal(characteristics(g, obj(g, u)).power, 3);
});

test('Arachnogenesis: a Spider per attacker, and only Spiders deal combat damage', () => {
  const { g, a, b } = playing(2);
  const x = put(g, b.id, 'Grizzly Bears'), y = put(g, b.id, 'Grizzly Bears');
  obj(g, x).attacking = a.id; obj(g, y).attacking = a.id;
  assert.equal(countOf(g, 'creature.attackingYou', { controller: a.id }), 2);
  assert.equal(countOf(g, 'creature.attackingYou', { controller: b.id }), 0);
  lands(g, a.id, 'Forest', 'Forest', 'Forest');
  g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Spider Test') });
  resolve(g);
  assert.equal(tokens(g, 'Spider').length, 2);
  assert.equal(g.turn.preventCombatExcept, 'Spider');
});

test('Demonic Gifts brings the creature back if it dies this turn', () => {
  const { g, a, b } = playing(2);
  const bears = put(g, a.id, 'Grizzly Bears');
  lands(g, a.id, 'Swamp', 'Swamp');
  cast(g, a.id, 'Gifts Test', { targets: [bears] });
  resolve(g);
  assert.equal(characteristics(g, obj(g, bears)).power, 4);
  g.act(a.id, { type: 'move', uid: bears, to: 'graveyard' }); // dies (put into the graveyard from the battlefield)
  resolve(g);
  for (let i = 0; i < 5 && !named(g, a.id, 'Grizzly Bears').length; i++) { try { g.act(a.id, { type: 'pass' }); } catch { /* */ } try { g.act(b.id, { type: 'pass' }); } catch { /* */ } }
  assert.ok(!g.zones.battlefield.includes(bears));
  assert.equal(named(g, a.id, 'Grizzly Bears').length, 1, 'back again');
});

test('Necromantic Selection returns one of the dead as a black Zombie and exiles itself; "Exile ~." on a spell', () => {
  const { g, a, b } = playing(2);
  put(g, a.id, 'Grizzly Bears');
  put(g, b.id, 'Grizzly Bears');
  lands(g, a.id, 'Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp');
  const su = toHand(g, a.id, 'Selection Test');
  cast(g, a.id, 'Selection Test', { uid: su });
  resolve(g);
  const ch = choiceOf(g, a.id);
  assert.ok(ch && ch.options.length === 2);
  const theirs = ch.options.find((o) => o.label.includes(b.name))?.value ?? ch.options[0].value;
  g.act(a.id, { type: 'choose', id: ch.id, values: [theirs] });
  resolve(g);
  const back = named(g, a.id, 'Grizzly Bears');
  assert.equal(back.length, 1);
  const c = characteristics(g, obj(g, back[0]));
  assert.match(c.type, /Zombie/);
  assert.ok(c.colors.includes('B'));
  assert.ok(g.zones.exile.some((u) => g.cardName(obj(g, u)) === 'Selection Test'));
  lands(g, a.id, 'Island', 'Island');
  cast(g, a.id, 'Study Test');
  resolve(g);
  assert.ok(g.zones.exile.some((u) => g.cardName(obj(g, u)) === 'Study Test'));
  assert.ok(!zone(g, a.id, 'graveyard').some((u) => g.cardName(obj(g, u)) === 'Study Test'));
});
