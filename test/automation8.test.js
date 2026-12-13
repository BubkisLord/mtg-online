// Card automation, eighth round: impulse draw that lasts until the end of your next turn.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith, endTurn } from './helpers.js';
import { draftScript } from '../server/cards/drafter.js';
import { scriptStatus } from '../server/cards/status.js';
import { playableFromExile } from '../server/game/mana.js';

const EXTRA = [
  ['Spark Test', '{1}{R}', 'Sorcery', 'Exile the top two cards of your library. Until the end of your next turn, you may play those cards.'],
  ['Glimpse Test', '{R}', 'Instant', 'Exile the top card of your library. You may play it until the end of your next turn.'],
  ['Junk Test', '{R}', 'Sorcery', 'Exile the top card of your library. You may play that card this turn.'],
];
const db = dbWith(EXTRA);
const T = table(Object.fromEntries([...EXTRA.map((c) => [c[0], 3]), ['Grizzly Bears', 6], ['Lightning Bolt', 6], ['Mountain', 20], ['Forest', 10]]), db);
const { playing, obj, lands, cast, resolveAll } = T;

test('the drafts', () => {
  for (const n of EXTRA.map((c) => c[0])) assert.equal(scriptStatus(db.named(n)), 'full', n);
  assert.deepEqual(draftScript(db.named('Spark Test')).spell[0].do, [{ impulse: 2, untilNext: true }]);
  assert.deepEqual(draftScript(db.named('Glimpse Test')).spell[0].do, [{ impulse: 1, untilNext: true }]);
  assert.deepEqual(draftScript(db.named('Junk Test')).spell[0].do, [{ impulse: 1 }]);
});

test('until the end of your next turn: playable through the caster\'s next turn, not after', () => {
  const { g, a, b } = playing();
  lands(g, a.id, 'Mountain', 'Mountain');
  cast(g, a.id, 'Spark Test');
  resolveAll(g);
  const exiled = g.zones.exile.filter((u) => obj(g, u).playableBy?.pid === a.id);
  assert.equal(exiled.length, 2);
  const ok = () => exiled.map((u) => playableFromExile(g, obj(g, u), a.id));
  assert.deepEqual(ok(), [true, true], 'this turn');
  assert.ok(!playableFromExile(g, obj(g, exiled[0]), b.id), 'only for the caster');
  endTurn(g, a.id);
  assert.equal(g.turn.active, b.id);
  assert.deepEqual(ok(), [true, true], "during the opponent's turn (instants, flash)");
  endTurn(g, b.id);
  assert.equal(g.turn.active, a.id);
  assert.deepEqual(ok(), [true, true], 'my next turn');
  const st = g.stateFor(a.id).mana;
  for (const u of exiled) assert.ok(st.castable[u] || st.landsElsewhere[u], 'offered to play');
  endTurn(g, a.id);
  assert.deepEqual(ok(), [false, false], 'gone after my next turn');
});

test('a land exiled by impulse draw can be played from exile', () => {
  const { g, a } = playing();
  lands(g, a.id, 'Mountain');
  // put a land on top, then impulse it
  const lib = g.zones.byPlayer[a.id].library;
  const land = lib.find((u) => /Land/.test(g.card(obj(g, u).card).type));
  lib.splice(lib.indexOf(land), 1); lib.unshift(land);
  cast(g, a.id, 'Junk Test');
  resolveAll(g);
  const [ex] = g.zones.exile.filter((u) => obj(g, u).playableBy?.pid === a.id);
  assert.ok(g.stateFor(a.id).mana.landsElsewhere[ex], 'listed as a land to play');
  g.act(a.id, { type: 'move', uid: ex, to: 'battlefield', play: true });
  assert.ok(g.zones.battlefield.some((u) => obj(g, u).card === obj(g, ex)?.card || g.cardName(obj(g, u)) === g.card(db.named('Mountain').id).name));
  assert.equal(g.playerById(a.id).landsPlayed, 1);
});
