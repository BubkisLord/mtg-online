// Activated abilities and static effects, sixteenth round, spells and creatures met in the decks: Fatal Push (mana value
// checked as it resolves, with revolt), Voltage Surge (an optional additional sacrifice for more damage), Closing
// Statement (two targeted sentences, one target each; cheaper during your end step), Victimize, Spirit of the
// Aldergard (snow land search, other snow permanents), Malakir Blood-Priest (creatures in your party) and Thunderous
// Orator (keywords your creatures share).
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';
import { characteristics, hasKeyword } from '../server/game/layers.js';
import { countOf } from '../server/game/targets-filter.js';
import { runEffect } from '../server/game/effects.js';

const EXTRA = [
  ['Push Test', '{B}', 'Instant', 'Destroy target creature if it has mana value 2 or less.\nRevolt — Destroy that creature if it has mana value 4 or less instead if a permanent left the battlefield under your control this turn.'],
  ['Surge Test', '{R}', 'Instant', 'As an additional cost to cast this spell, you may sacrifice an artifact.\nSurge Test deals 2 damage to target creature or planeswalker. If this spell\'s additional cost was paid, Surge Test deals 4 damage instead.'],
  ['Closing Test', '{3}{W}{B}', 'Instant', "This spell costs {2} less to cast during your end step.\nDestroy target creature or planeswalker you don't control. Put a +1/+1 counter on up to one target creature you control."],
  ['Victimize Test', '{2}{B}', 'Sorcery', 'Choose two target creature cards in your graveyard. Sacrifice a creature. If you do, return the chosen cards to the battlefield tapped.'],
  ['Aldergard Test', '{2}{G}', 'Snow Creature — Spirit', 'When this creature enters, search your library for a snow land card, reveal it, put it into your hand, then shuffle.\nThis creature gets +1/+0 for each other snow permanent you control.', '2/2'],
  ['Priest Test', '{3}{B}', 'Creature — Vampire Cleric', 'When this creature enters, each opponent loses X life and you gain X life, where X is the number of creatures in your party.', '2/2'],
  ['Orator Test', '{4}{W}', 'Creature — Human Monk', 'Vigilance\nWhenever this creature attacks, it gains flying until end of turn if you control a creature with flying. The same is true for first strike, double strike, deathtouch, indestructible, lifelink, menace, and trample.', '2/2', ['Vigilance']],
  ['Snow Test', '', 'Snow Land — Forest', '{T}: Add {G}.'],
  ['Rock Test', '{1}', 'Artifact', ''],
  ['Ogre Test', '{2}{R}{R}', 'Creature — Ogre Warrior', '', '4/4'],
  ['Rogue Test', '{1}{B}', 'Creature — Human Rogue', '', '2/1'],
  ['Wizard Test', '{1}{U}', 'Creature — Human Wizard', '', '1/1'],
  ['Bird Test', '{1}{W}', 'Creature — Bird', 'Flying, lifelink', '1/1', ['Flying', 'Lifelink']],
];
const db = dbWith(EXTRA);
const T = table(Object.fromEntries([...EXTRA.map((c) => [c[0], 2]), ['Snow Test', 4], ['Grizzly Bears', 6], ['Forest', 8], ['Plains', 8], ['Swamp', 12], ['Mountain', 8]]), db);
const { playing, obj, lands, put, toHand, zone, cast, choiceOf } = T;
function resolve(g) { for (let i = 0; i < 20 && g.zones.stack.length; i++) for (const p of g.players) if (g.zones.stack.length) { try { g.act(p.id, { type: 'pass' }); } catch { /* not theirs */ } } }
const on = (g, u) => g.zones.battlefield.includes(u);

test('every card here plays fully', () => {
  for (const [name] of EXTRA.slice(0, 7)) assert.equal(scriptStatus(db.named(name)), 'full', name);
});

test('Fatal Push: mana value 2 or less, 4 or less with revolt', () => {
  const { g, a, b } = playing(2);
  const ogre = put(g, b.id, 'Ogre Test');
  lands(g, a.id, 'Swamp');
  cast(g, a.id, 'Push Test', { targets: [ogre] });
  resolve(g);
  assert.ok(on(g, ogre), 'mana value 4: not without revolt');
  const rock = put(g, a.id, 'Rock Test');
  g.act(a.id, { type: 'move', uid: rock, to: 'graveyard' });
  assert.ok(g.turn.leftUnder?.[a.id], 'a permanent left');
  lands(g, a.id, 'Swamp');
  cast(g, a.id, 'Push Test', { targets: [ogre] });
  resolve(g);
  assert.ok(!on(g, ogre));
});

test('Voltage Surge deals 4 only when an artifact was sacrificed', () => {
  const { g, a, b } = playing(2);
  const one = put(g, b.id, 'Ogre Test'), two = put(g, b.id, 'Ogre Test');
  lands(g, a.id, 'Mountain');
  cast(g, a.id, 'Surge Test', { targets: [one] });
  resolve(g);
  assert.equal(obj(g, one).damage, 2);
  const rock = put(g, a.id, 'Rock Test');
  lands(g, a.id, 'Mountain');
  cast(g, a.id, 'Surge Test', { targets: [two], sacrifice: rock });
  resolve(g);
  assert.ok(!on(g, two) && !on(g, rock));
});

test('Closing Statement destroys one and counters another', () => {
  const { g, a, b } = playing(2);
  const theirs = put(g, b.id, 'Ogre Test'), mine = put(g, a.id, 'Grizzly Bears');
  lands(g, a.id, 'Plains', 'Swamp', 'Swamp', 'Swamp', 'Swamp');
  cast(g, a.id, 'Closing Test', { targets: [theirs, mine] });
  resolve(g);
  assert.ok(!on(g, theirs));
  assert.equal(characteristics(g, obj(g, mine)).power, 3);
});

test('Victimize: a sacrifice brings back two creature cards tapped', () => {
  const { g, a } = playing(2);
  for (const n of ['Ogre Test', 'Grizzly Bears']) { const u = toHand(g, a.id, n); g.act(a.id, { type: 'move', uid: u, to: 'graveyard' }); }
  const gy = zone(g, a.id, 'graveyard').filter((u) => /Ogre|Grizzly/.test(g.cardName(obj(g, u))));
  const fodder = put(g, a.id, 'Rogue Test');
  lands(g, a.id, 'Swamp', 'Swamp', 'Swamp');
  cast(g, a.id, 'Victimize Test', { targets: gy.slice(0, 2) });
  resolve(g);
  const ch = choiceOf(g, a.id);
  if (ch) { g.act(a.id, { type: 'choose', id: ch.id, values: [fodder] }); resolve(g); }
  assert.ok(!on(g, fodder));
  const back = g.zones.battlefield.map((u) => obj(g, u)).filter((o) => o.controller === a.id && /Ogre|Grizzly/.test(g.cardName(o)));
  assert.equal(back.length, 2);
  assert.ok(back.every((o) => o.tapped));
});

test('Spirit of the Aldergard counts other snow permanents; a party counts each role once', () => {
  const { g, a } = playing(2);
  const sp = put(g, a.id, 'Aldergard Test');
  assert.equal(characteristics(g, obj(g, sp)).power, 2);
  lands(g, a.id, 'Snow Test', 'Snow Test');
  assert.equal(characteristics(g, obj(g, sp)).power, 4);
  put(g, a.id, 'Priest Test');
  put(g, a.id, 'Ogre Test'); put(g, a.id, 'Ogre Test');
  assert.equal(countOf(g, 'party', { controller: a.id }), 2, 'a Cleric and a Warrior');
  put(g, a.id, 'Rogue Test'); put(g, a.id, 'Wizard Test');
  assert.equal(countOf(g, 'party', { controller: a.id }), 4);
});

test('Thunderous Orator takes the keywords your creatures have', () => {
  const { g, a } = playing(2);
  const or = put(g, a.id, 'Orator Test');
  put(g, a.id, 'Bird Test');
  runEffect(g, { keywordsIfYouHave: ['flying', 'lifelink', 'trample'] }, { controller: a.id, source: or, targets: [] });
  assert.ok(hasKeyword(g, obj(g, or), 'flying') && hasKeyword(g, obj(g, or), 'lifelink'));
  assert.ok(!hasKeyword(g, obj(g, or), 'trample'));
});
