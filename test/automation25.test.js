// Card automation, twenty-eighth round: "{T}, Mill a card: Add {C}" (Millikin), "Whenever an opponent
// casts their second spell each turn" (Monologue Tax), "If you would gain life, you gain twice that much
// life instead" (Boon Reflection), "~ or another creature or artifact you control dies", "target
// attacking equipped creature", Command Beacon, "Activate only if you created a token this turn" (Idol
// of Oblivion) and "basic land cards that share a land type" (Myriad Landscape).
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { moveObject } from '../server/game/zones.js';
import { scriptStatus } from '../server/cards/status.js';

const EXTRA = [
  ['Millikin Test', '{2}', 'Artifact Creature — Construct', '{T}, Mill a card: Add {C}. (Activate only as an instant. To mill a card, put the top card of your library into your graveyard.)', '0/1'],
  ['Tax Test', '{2}{W}', 'Enchantment', 'Whenever an opponent casts their second spell each turn, you create a Treasure token.'],
  ['Reflection Test', '{4}{W}', 'Enchantment', 'If you would gain life, you gain twice that much life instead.'],
  ['Salvager Test', '{2}{B}', 'Creature — Human Artificer', 'Whenever this creature or another creature or artifact you control dies, target opponent loses 1 life and you gain 1 life.', '2/3'],
  ['Shopkeep Test', '{1}{R}', 'Creature — Human Citizen', 'Whenever you attack, target attacking equipped creature gains menace until end of turn.', '2/2'],
  ['Sword Test', '{1}', 'Artifact — Equipment', 'Equipped creature gets +1/+1.\nEquip {1}'],
  ['Beacon Test', '', 'Land', '{T}: Add {C}.\n{T}, Sacrifice this land: Put your commander into your hand from the command zone.'],
  ['Idol Test', '{2}', 'Artifact', '{T}: Draw a card. Activate only if you created a token this turn.'],
  ['Maker Test', '{1}{W}', 'Sorcery', 'Create a 1/1 white Soldier creature token.'],
  ['Landscape Test', '', 'Land', 'This land enters tapped.\n{T}: Add {C}.\n{2}, {T}, Sacrifice this land: Search your library for up to two basic land cards that share a land type, put them onto the battlefield tapped, then shuffle.'],
  ['Bolt Test', '{R}', 'Instant', 'Bolt Test deals 3 damage to any target.'],
  ['Heal Test', '{W}', 'Instant', 'You gain 3 life.'],
];
const db = dbWith(EXTRA);
const T = table(Object.fromEntries([...EXTRA.map((c) => [c[0], 2]), ['Grizzly Bears', 4], ['Plains', 10], ['Swamp', 10], ['Mountain', 10], ['Forest', 6]]), db);
const { playing, obj, lands, put, toHand, zone } = T;
function resolve(g) { for (let i = 0; i < 20 && g.zones.stack.length; i++) for (const p of g.players) if (g.zones.stack.length) { try { g.act(p.id, { type: 'pass' }); } catch { /* not theirs */ } } }
const ready = (g, pid, name) => { const u = put(g, pid, name); obj(g, u).summoningSick = false; return u; };

test('the drafts: every card here is fully scripted', () => {
  for (const [name] of EXTRA) assert.equal(scriptStatus(db.named(name)), 'full', name);
});

test('Millikin pays {1} and mills a card', () => {
  const { g, a } = playing(2);
  ready(g, a.id, 'Millikin Test');
  const yard = zone(g, a.id, 'graveyard').length;
  const h = toHand(g, a.id, 'Sword Test');
  const lib0 = zone(g, a.id, 'library').length;
  g.act(a.id, { type: 'cast', uid: h });
  assert.equal(zone(g, a.id, 'library').length, lib0 - 1);
  assert.equal(zone(g, a.id, 'graveyard').length, yard + 1);
});

test('Monologue Tax: only an opponent\'s second spell each turn makes a Treasure', () => {
  const { g, a, b } = playing(2);
  put(g, a.id, 'Tax Test');
  lands(g, b.id, 'Mountain', 'Mountain', 'Plains');
  const treasures = () => T.tokens(g, 'Treasure').filter((o) => o.controller === a.id).length;
  for (let i = 0; i < 2; i++) { g.act(b.id, { type: 'cast', uid: toHand(g, b.id, 'Bolt Test'), targets: [a.id] }); resolve(g); }
  assert.equal(treasures(), 1, 'the second spell');
  g.act(b.id, { type: 'cast', uid: toHand(g, b.id, 'Heal Test') });
  resolve(g);
  assert.equal(treasures(), 1, 'not the third');
});

test('Boon Reflection doubles life gained; two of them quadruple it', () => {
  const { g, a } = playing(2);
  put(g, a.id, 'Reflection Test');
  lands(g, a.id, 'Plains', 'Plains');
  const life = a.life;
  g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Heal Test') });
  resolve(g);
  assert.equal(a.life, life + 6);
  put(g, a.id, 'Reflection Test');
  g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Heal Test') });
  resolve(g);
  assert.equal(a.life, life + 6 + 12);
});

test('Salvagers: an artifact of yours dying drains; an opponent\'s does not', () => {
  const { g, a, b } = playing(2);
  put(g, a.id, 'Salvager Test');
  const sword = put(g, a.id, 'Sword Test');
  const theirs = put(g, b.id, 'Sword Test');
  g.act(a.id, { type: 'move', uid: sword, to: 'graveyard' });
  resolve(g);
  assert.equal(b.life, 19);
  assert.equal(a.life, 21);
  g.act(b.id, { type: 'move', uid: theirs, to: 'graveyard' });
  resolve(g);
  assert.equal(b.life, 19);
});

test('Shopkeep can only target an attacking creature with Equipment on it', () => {
  const { g, a, b } = playing(2);
  put(g, a.id, 'Shopkeep Test');
  const x = ready(g, a.id, 'Grizzly Bears'), y = ready(g, a.id, 'Grizzly Bears');
  const sword = put(g, a.id, 'Sword Test');
  obj(g, sword).attachedTo = y;
  g.act(a.id, { type: 'nextStep', to: 'attackers' });
  g.act(a.id, { type: 'attack', uid: x, target: b.id });
  g.act(a.id, { type: 'attack', uid: y, target: b.id });
  g.act(a.id, { type: 'declareAttackers' });
  const c = g.choices.find((q) => q.pid === a.id);
  if (c) { assert.deepEqual(c.options.map((o) => o.value), [y]); g.act(a.id, { type: 'choose', id: c.id, values: [y] }); }
  resolve(g);
  assert.ok(obj(g, y).temp.keywords.includes('menace'));
  assert.ok(!obj(g, x).temp.keywords.includes('menace'));
});

test('Command Beacon puts your commander into your hand', () => {
  const { g, a } = playing(2);
  const bears = toHand(g, a.id, 'Grizzly Bears');
  const { obj: cmd } = moveObject(g, obj(g, bears), 'command', { by: null, quiet: true });
  cmd.isCommander = true;
  const beacon = put(g, a.id, 'Beacon Test');
  g.act(a.id, { type: 'activate', uid: beacon, index: 0 });
  resolve(g);
  const inHand = zone(g, a.id, 'hand').map((u) => obj(g, u)).find((o) => o.isCommander);
  assert.ok(inHand, 'the commander is in hand');
  assert.equal(zone(g, a.id, 'command').length, 0);
});

test('Idol of Oblivion draws only after you made a token this turn', () => {
  const { g, a } = playing(2);
  const idol = put(g, a.id, 'Idol Test');
  T.throwsGame(() => g.act(a.id, { type: 'activate', uid: idol, index: 0 }), /condition/);
  lands(g, a.id, 'Plains', 'Plains');
  g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Maker Test') });
  resolve(g);
  const h = zone(g, a.id, 'hand').length;
  g.act(a.id, { type: 'activate', uid: idol, index: 0 });
  resolve(g);
  assert.equal(zone(g, a.id, 'hand').length, h + 1);
});

test('Myriad Landscape: two basics that share a type; a mismatched second pick is dropped', () => {
  const { g, a } = playing(2);
  const ls = put(g, a.id, 'Landscape Test');
  obj(g, ls).tapped = false;
  lands(g, a.id, 'Swamp', 'Swamp');
  g.act(a.id, { type: 'activate', uid: ls, index: 0 });
  resolve(g);
  const c = g.choices.find((q) => q.pid === a.id);
  const of = (n) => c.options.filter((o) => g.cardName(obj(g, o.value)) === n).map((o) => o.value);
  g.act(a.id, { type: 'choose', id: c.id, values: [of('Forest')[0], of('Plains')[0]] });
  resolve(g);
  const mine = (n) => g.zones.battlefield.map((u) => obj(g, u)).filter((o) => o.controller === a.id && g.cardName(o) === n);
  assert.equal(mine('Forest').length, 1);
  assert.equal(mine('Plains').length, 0);
});
