// Library tools aimed at any player: target player draws / mills / shuffles, looking at the top of
// another player's library, and scry / surveil wording. The card data comes from the Scryfall fixture.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Game, GameError } from '../server/game/engine.js';
import { fixtureDb, deckOf } from './helpers.js';

const db = fixtureDb();
const RED = { Mountain: 30, 'Lightning Bolt': 10, 'Llanowar Elves': 10, 'Serra Angel': 10 };
const BLUE = { Island: 40, Counterspell: 10, 'Delver of Secrets': 10 };

function playing(decks = [RED, BLUE], mode = '1v1') {
  const g = new Game('TEST', { db });
  g.setOption('mode', mode);
  const byPid = {};
  decks.forEach((counts, i) => {
    const p = g.addPlayer(`P${i}`, { account: `p${i}` });
    const d = deckOf(db, `deck-${i}`, counts);
    g.chooseDeck(p.id, d); g.setReady(p.id, true);
    byPid[p.id] = d;
  });
  g.start(byPid);
  for (const p of g.players) if (!p.kept) g.act(p.id, { type: 'keep' });
  return { g, players: g.players };
}
const zone = (g, pid, z) => g.zones.byPlayer[pid][z];
const lastEvent = (g) => g.events.at(-1);
const throwsGame = (fn, re) => assert.throws(fn, (e) => e instanceof GameError && (!re || re.test(e.message)));
const snapshot = (g) => JSON.stringify([g.zones, [...g.objects.keys()], g.players.map((p) => p.peek)]);

test('target player draws: only the drawer learns the cards; the log names both', () => {
  const { g, players: [a, b] } = playing();
  const hand = zone(g, b.id, 'hand').length;
  g.act(a.id, { type: 'draw', n: 2, pid: b.id });
  assert.equal(zone(g, b.id, 'hand').length, hand + 2);
  const ev = lastEvent(g);
  assert.equal(ev.pid, b.id);
  assert.equal(ev.by, a.id);
  assert.equal(ev.text, `${b.name} drew 2 cards (${a.name}'s doing).`);
  assert.equal(g.eventsFor(a.id, ev.seq - 1)[0].uids, undefined, 'the one who made them draw sees no cards');
  const theirs = g.eventsFor(b.id, ev.seq - 1)[0];
  assert.equal(theirs.uids.length, 2);
  assert.match(theirs.text, /\(P\d's doing\)\.$/);
  // drawing yourself reads as before
  g.act(a.id, { type: 'draw', pid: a.id });
  assert.equal(lastEvent(g).text, `${a.name} drew a card.`);
});

test('target player mills; bad targets change nothing', () => {
  const { g, players: [a, b] } = playing();
  g.act(a.id, { type: 'mill', n: 2, pid: b.id });
  assert.equal(zone(g, b.id, 'graveyard').length, 2);
  assert.equal(zone(g, a.id, 'graveyard').length, 0);
  const ev = lastEvent(g);
  assert.equal(ev.pid, b.id);
  assert.match(ev.text, new RegExp(`^${a.name} made ${b.name} mill \\S`));
  const before = snapshot(g);
  throwsGame(() => g.act(a.id, { type: 'mill', n: 2, pid: 'nobody' }), /No such player/);
  throwsGame(() => g.act(a.id, { type: 'draw', n: 2, pid: 'nobody' }), /No such player/);
  throwsGame(() => g.act(a.id, { type: 'shuffle', pid: { x: 1 } }), /No such player/);
  throwsGame(() => g.act(a.id, { type: 'mill', n: 0, pid: b.id }), /number/);
  assert.equal(snapshot(g), before);
});

test("look at the top of another player's library: only the peeker sees it; reorder, bottom and graveyard work in their library", () => {
  const { g, players: [a, b] } = playing();
  const [x, y, z] = zone(g, b.id, 'library').slice(0, 3);
  g.act(a.id, { type: 'peek', zone: 'library', of: b.id, n: 3, reason: 'look' });
  assert.equal(lastEvent(g).text, `${a.name} looks at the top 3 cards of ${b.name}'s library.`);
  assert.deepEqual(a.peek, { uids: [x, y, z], from: 'library', of: b.id, reason: 'look' });
  const sa = g.stateFor(a.id);
  assert.deepEqual(sa.peek.uids, [x, y, z]);
  for (const u of [x, y, z]) assert.ok(sa.objects[u]?.card, 'the peeker sees them');
  assert.deepEqual(sa.zones.byPlayer[b.id].libraryTop, [x, y, z]);
  for (const json of [JSON.stringify(g.stateFor(b.id)), JSON.stringify(g.stateFor(null, { spectator: true }))]) {
    for (const u of [x, y, z]) assert.ok(!json.includes(u), 'nobody else sees the peeked uids, the owner included');
  }
  // the cards are theirs, not mine: my library is no place for them
  throwsGame(() => g.act(a.id, { type: 'peekDone', top: [zone(g, a.id, 'library')[0]] }), /looked at/);
  assert.ok(a.peek, 'a refused peekDone keeps the look open');
  const yCard = g.objects.get(y).card;
  g.act(a.id, { type: 'peekDone', top: [z], bottom: [x], graveyard: [y] });
  const lib = zone(g, b.id, 'library');
  assert.equal(lib[0], z);
  assert.equal(lib.at(-1), x);
  assert.equal(g.objects.get(zone(g, b.id, 'graveyard')[0]).card, yCard, "the graveyard is the card owner's");
  assert.equal(zone(g, a.id, 'graveyard').length, 0);
  assert.match(lastEvent(g).text, new RegExp(`done looking at ${b.name}'s library: 1 on top, 1 on the bottom`));
  assert.equal(a.peek, null);
});

test("a shuffle of the library someone is looking at ends that look; a hand look stays", () => {
  const { g, players: [a, b, c] } = playing([RED, BLUE, RED], 'ffa');
  g.act(a.id, { type: 'peek', zone: 'library', of: b.id, n: 2 });
  g.act(c.id, { type: 'peek', of: b.id }); // c looks at b's hand
  g.act(b.id, { type: 'peek', n: 1, reason: 'scry' });
  const old = [...a.peek.uids];
  g.act(c.id, { type: 'shuffle', pid: b.id });
  assert.equal(lastEvent(g).text, `${c.name} shuffled ${b.name}'s library.`);
  assert.equal(a.peek, null);
  assert.equal(b.peek, null);
  assert.equal(c.peek?.from, 'hand');
  assert.ok(old.every((u) => !g.objects.has(u)), 'the shuffled cards have fresh uids');
  throwsGame(() => g.act(a.id, { type: 'peekDone', top: old }), /not looking/);
  // shuffling my own library leaves a look at someone else's alone
  g.act(a.id, { type: 'peek', zone: 'library', of: b.id, n: 2 });
  g.act(a.id, { type: 'shuffle' });
  assert.equal(a.peek?.of, b.id);
});

test('scry, surveil and search read naturally in the log; peek validates its zone', () => {
  const { g, players: [a, b] } = playing();
  g.act(a.id, { type: 'peek', n: 2, reason: 'scry' });
  assert.equal(lastEvent(g).text, `${a.name} scries 2.`);
  g.act(a.id, { type: 'peekDone', top: [], bottom: [] });
  g.act(a.id, { type: 'peek', n: 1, reason: 'surveil' });
  assert.equal(lastEvent(g).text, `${a.name} surveils 1.`);
  const [top] = a.peek.uids;
  g.act(a.id, { type: 'peekDone', graveyard: [top] });
  assert.equal(zone(g, a.id, 'graveyard').length, 1);
  g.act(a.id, { type: 'peek', n: 3, reason: 'look' });
  assert.equal(lastEvent(g).text, `${a.name} looks at the top 3 cards of their library.`);
  g.act(a.id, { type: 'peek', n: 999, reason: 'search' });
  assert.equal(lastEvent(g).text, `${a.name} searches their library.`);
  throwsGame(() => g.act(a.id, { type: 'peek', zone: 'graveyard', of: b.id }), /library or a hand/);
  throwsGame(() => g.act(a.id, { type: 'peek', zone: 'library', of: 'nobody' }), /No such player/);
  // `of` without a zone is still "their hand"
  g.act(a.id, { type: 'peek', of: b.id });
  assert.equal(a.peek.from, 'hand');
});

test("a player who leaves takes any look at their library with them", () => {
  const { g, players: [a, b, c] } = playing([RED, BLUE, RED], 'ffa');
  g.act(a.id, { type: 'peek', zone: 'library', of: b.id, n: 2 });
  g.act(b.id, { type: 'concede' });
  assert.equal(a.peek, null);
  throwsGame(() => g.act(a.id, { type: 'mill', pid: b.id }), /No such player/);
  assert.ok(c);
});
