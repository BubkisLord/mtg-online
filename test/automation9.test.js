// Card automation, ninth round: Station (Spacecraft) and Job select, the most common gaps across our decks.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith, endTurn } from './helpers.js';
import { draftScript } from '../server/cards/drafter.js';
import { scriptStatus } from '../server/cards/status.js';
import { characteristics, hasKeyword } from '../server/game/layers.js';

const EXTRA = [
  ['Ship Test', '{3}{G}', 'Artifact — Spacecraft', "Station (Tap another creature you control: Put charge counters equal to its power on this Spacecraft. Station only as a sorcery. It's an artifact creature at 8+.)\n3+ | You may play an additional land on each of your turns.\n8+ | Flying", '4/4', ['Station']],
  ['Staff Test', '{2}', 'Artifact — Equipment', 'Job select (When this Equipment enters, create a 1/1 colorless Hero creature token, then attach this to it.)\nEquipped creature gets +1/+1.\nMagic Staff — Equip {3}', null, ['Job select', 'Equip']],
];
const db = dbWith(EXTRA);
const T = table(Object.fromEntries([...EXTRA.map((c) => [c[0], 3]), ['Grizzly Bears', 6], ['Hill Giant', 4], ['Forest', 20], ['Mountain', 10]]), db);
const { playing, obj, put, lands, cast, resolveAll, throwsGame } = T;
const ch = (g, u) => characteristics(g, obj(g, u));

test('the drafts', () => {
  assert.equal(scriptStatus(db.named('Ship Test')), 'full');
  assert.equal(scriptStatus(db.named('Staff Test')), 'full');
  const s = draftScript(db.named('Ship Test'));
  assert.deepEqual(s.station, { creatureAt: 8 });
  assert.ok(s.static.some((x) => x.extraLands === 1 && x.if?.selfCounters?.n === 3));
  assert.ok(s.static.some((x) => x.grant?.includes('flying') && x.filter === 'permanent.self' && x.if?.selfCounters?.n === 8));
});

test('station: tap another creature, charge counters equal to its power, a creature with flying at 8+', () => {
  const { g, a } = playing();
  const ship = put(g, a.id, 'Ship Test');
  const ab = () => g.stateFor(a.id).mana.abilities[ship]?.find((x) => x.crew);
  assert.equal(ch(g, ship).creature, false);
  assert.equal(ab().ok, false, 'no other creature to tap');
  const giant = put(g, a.id, 'Hill Giant');
  const bears = put(g, a.id, 'Grizzly Bears');
  assert.equal(ab().ok, true);
  assert.equal(ab().crew.one, true);
  throwsGame(() => g.act(a.id, { type: 'activate', uid: ship, index: ab().index, crew: [giant, bears] }));
  g.act(a.id, { type: 'activate', uid: ship, index: ab().index, crew: [giant] });
  resolveAll(g);
  assert.equal(obj(g, giant).tapped, true);
  assert.equal(obj(g, ship).counters.charge, 3);
  assert.equal(ch(g, ship).creature, false, 'not yet at 8');
  assert.equal(hasKeyword(g, obj(g, ship), 'flying'), false);
  g.act(a.id, { type: 'activate', uid: ship, index: ab().index, crew: [bears] });
  resolveAll(g);
  assert.equal(obj(g, ship).counters.charge, 5);
  obj(g, ship).counters.charge = 8;
  assert.equal(ch(g, ship).creature, true, 'an artifact creature at 8+');
  assert.match(ch(g, ship).type, /Artifact Creature/);
  assert.equal(hasKeyword(g, obj(g, ship), 'flying'), true);
});

test('station is sorcery speed', () => {
  const { g, a, b } = playing();
  const ship = put(g, a.id, 'Ship Test');
  put(g, a.id, 'Grizzly Bears');
  endTurn(g, a.id);
  assert.equal(g.turn.active, b.id);
  const ab = g.stateFor(a.id).mana.abilities[ship]?.find((x) => x.crew);
  assert.ok(!ab || ab.ok === false, 'not on an opponent\'s turn');
});

test('3+: you may play an additional land on each of your turns', () => {
  const { g, a } = playing();
  const ship = put(g, a.id, 'Ship Test');
  const allowed = () => g.stateFor(a.id).players.find((p) => p.id === a.id).landsAllowed;
  assert.equal(allowed(), 1);
  obj(g, ship).counters.charge = 3;
  assert.equal(allowed(), 2);
});

test('job select: a 1/1 Hero arrives wearing the Equipment, and the named equip line works', () => {
  const { g, a } = playing();
  lands(g, a.id, 'Forest', 'Forest');
  cast(g, a.id, 'Staff Test');
  resolveAll(g);
  resolveAll(g);
  const staff = g.zones.battlefield.find((u) => ch(g, u).name === 'Staff Test');
  const hero = obj(g, staff).attachedTo;
  assert.ok(hero, 'attached');
  assert.equal(ch(g, hero).name, 'Hero');
  assert.deepEqual([ch(g, hero).power, ch(g, hero).toughness], [2, 2]);
  const abs = g.stateFor(a.id).mana.abilities[staff] || [];
  assert.ok(abs.some((x) => /Equip/.test(x.text)), 'equip {3} is there');
});
