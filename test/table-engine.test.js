// The sandbox table (M1): starting a game, mulligans, turns, every sandbox action, hidden
// information and saving. The card data comes from the Scryfall fixture.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { Game, GameError, SAVE_SCHEMA } from '../server/game/engine.js';
import { fixtureDb, deckOf, tempDir, endTurn } from './helpers.js';
import { STEPS } from '../server/game/zones.js';

const db = fixtureDb();
const ref = (name) => db.named(name).id;
const RED = { Mountain: 30, 'Lightning Bolt': 10, 'Llanowar Elves': 10, 'Serra Angel': 10 };
const BLUE = { Island: 40, Counterspell: 10, 'Delver of Secrets': 10 };
// Cards that only ever sit in hidden zones in the leak tests, so their refs must never reach anyone else.
const SECRET = { 'Black Lotus': 30, "Lim-Dûl's Vault": 30 };

// A started game in the given mode; `players` are in seat order (seat 0 plays first).
function newGame({ mode = '1v1', decks = [RED, BLUE], commander = null } = {}) {
  const g = new Game('TEST', { db });
  g.setOption('mode', mode);
  const byPid = {};
  decks.forEach((counts, i) => {
    const p = g.addPlayer(`P${i}`, { account: `p${i}` });
    const d = deckOf(db, `deck-${i}`, counts, { commander });
    g.chooseDeck(p.id, d); g.setReady(p.id, true);
    byPid[p.id] = d;
  });
  g.start(byPid);
  return { g, players: g.players };
}
const zone = (g, pid, z) => g.zones.byPlayer[pid][z];
const obj = (g, uid) => g.objects.get(uid);
const keepAll = (g) => { for (const p of g.players) if (!p.kept) g.act(p.id, { type: 'keep' }); };
// (auto-skip off: a hand with nothing left to cast would end the turn in the middle of a test)
function playing(opts) { const r = newGame(opts); keepAll(r.g); for (const p of r.g.players) r.g.act(p.id, { type: 'stops', skip: false }); return r; }
const lastEvent = (g) => g.events.at(-1);
const throwsGame = (fn, re) => assert.throws(fn, (e) => e instanceof GameError && (!re || re.test(e.message)));
// Put a matching card from my hand onto the battlefield: returns its new uid. If the hand has none,
// fetch one from the library first, the sandbox way (look at the library, take it into the hand).
function play(g, pid, pick = () => true, opts = {}) {
  let uid = zone(g, pid, 'hand').find((u) => pick(obj(g, u)));
  if (!uid) {
    const lib = zone(g, pid, 'library');
    g.act(pid, { type: 'peek', n: lib.length });
    g.act(pid, { type: 'peekDone', hand: [lib.find((u) => pick(obj(g, u)))] });
    uid = zone(g, pid, 'hand').at(-1);
  }
  g.act(pid, { type: 'move', uid, to: 'battlefield', free: !opts.play }); // play: a real land play (the land for the turn)
  return g.zones.battlefield.at(-1);
}
const isCard = (name) => (o) => o.card === ref(name);
const isLand = (o) => /Land/.test(db.get(o.card)?.type);
// a plain nonland card: not one with an upkeep trigger (Delver of Secrets), which holds the turn at upkeep
const notLand = (o) => !isLand(o) && db.get(o.card)?.name !== 'Delver of Secrets // Insectile Aberration';
// Seats are random, so a test that cares whose deck is whose asks by name (P0 brought decks[0]…).
const named = (g, name) => g.players.find((p) => p.name === name);

test('start: random seats, a coin flip, shuffled libraries and seven cards each, then mulligans', () => {
  const { g, players } = newGame();
  assert.equal(g.phase, 'mulligan');
  assert.equal(g.firstPlayer, players[0].id);
  assert.ok(g.events.some((e) => /Coin flip: .* plays first/.test(e.text)));
  for (const p of players) {
    assert.equal(zone(g, p.id, 'hand').length, 7);
    assert.equal(zone(g, p.id, 'library').length, 53);
    assert.equal(p.life, 20);
  }
  assert.equal(g.objects.size, 120);
  throwsGame(() => g.act(players[0].id, { type: 'draw', n: 1 }), /mulligans/);
});

test('Commander: 40 life, the commander starts in the command zone', () => {
  const big = { Forest: 99 };
  const { g, players } = newGame({ mode: 'commander', decks: [big, big], commander: "Atraxa, Praetors' Voice" });
  for (const p of players) {
    assert.equal(p.life, 40);
    const [c] = zone(g, p.id, 'command');
    assert.equal(obj(g, c).card, ref("Atraxa, Praetors' Voice"));
    assert.equal(obj(g, c).isCommander, true);
    assert.equal(zone(g, p.id, 'library').length + zone(g, p.id, 'hand').length, 99);
  }
});

test('London mulligan: draw seven again, then bottom one card per mulligan before play begins', () => {
  const { g, players: [a, b] } = newGame();
  g.act(a.id, { type: 'mulligan' });
  g.act(a.id, { type: 'mulligan' });
  assert.equal(zone(g, a.id, 'hand').length, 7);
  assert.equal(a.mulligans, 2);
  g.act(a.id, { type: 'keep' });
  assert.equal(a.toBottom, 2);
  throwsGame(() => g.act(a.id, { type: 'mulligan' }), /already kept/);
  g.act(b.id, { type: 'keep' });
  assert.equal(g.phase, 'mulligan', 'play waits for the bottoming');
  const [x, y] = zone(g, a.id, 'hand');
  const cards = [obj(g, x).card, obj(g, y).card];
  throwsGame(() => g.act(a.id, { type: 'bottom', uids: [x, y, zone(g, a.id, 'hand')[2]] }), /only 2/);
  throwsGame(() => g.act(a.id, { type: 'bottom', uids: [zone(g, b.id, 'hand')[0]] }), /not all in your hand/);
  g.act(a.id, { type: 'bottom', uids: [x] });
  g.act(a.id, { type: 'bottom', uids: [y] });
  assert.equal(zone(g, a.id, 'hand').length, 5);
  const lib = zone(g, a.id, 'library');
  assert.deepEqual(lib.slice(-2).map((u) => obj(g, u).card), cards, 'in the order given, at the bottom');
  assert.ok(!g.objects.has(x), 'a card that moved has a new uid');
  assert.equal(g.phase, 'playing');
  assert.deepEqual(g.turn, { number: 1, active: a.id, step: 'main1' });
});

test("Commander's first mulligan is free", () => {
  const big = { Forest: 99 };
  const { g, players: [a, b] } = newGame({ mode: 'commander', decks: [big, big], commander: "Atraxa, Praetors' Voice" });
  g.act(a.id, { type: 'mulligan' });
  g.act(a.id, { type: 'keep' });
  assert.equal(a.toBottom, 0);
  g.act(b.id, { type: 'mulligan' }); g.act(b.id, { type: 'mulligan' });
  g.act(b.id, { type: 'keep' });
  assert.equal(b.toBottom, 1);
  assert.ok(g.events.some((e) => e.type === 'mulligan' && e.free));
});

test('1v1: the first player skips the turn-1 draw; the second player draws', () => {
  const { g, players: [a, b] } = playing();
  assert.equal(zone(g, a.id, 'hand').length, 7);
  endTurn(g, a.id);
  // upkeep and draw pass by themselves (no stops there): b has drawn and waits in main 1
  assert.deepEqual([g.turn.number, g.turn.active, g.turn.step], [2, b.id, 'main1']);
  assert.equal(zone(g, b.id, 'hand').length, 8);
});

test('free-for-all: the first player draws on turn 1', () => {
  const { g, players: [a] } = playing({ mode: 'ffa', decks: [RED, BLUE, RED] });
  assert.equal(zone(g, a.id, 'hand').length, 8);
});

test('nextStep: untap, draw and cleanup happen by themselves; mana empties; only the active player advances', () => {
  const { g, players: [a, b] } = playing();
  const land = play(g, a.id, isLand, { play: true });
  assert.equal(a.landsPlayed, 1);
  g.act(a.id, { type: 'tap', uid: land });
  g.act(a.id, { type: 'mana', color: 'R', delta: 1 });
  const elf = play(g, a.id, notLand);
  const handBefore = zone(g, a.id, 'hand').length;
  g.act(b.id, { type: 'pt', uid: elf, pt: [5, 5], keywords: ['Flying'] });
  obj(g, elf).damage = 1;
  throwsGame(() => g.act(b.id, { type: 'nextStep' }), /active player/);
  throwsGame(() => g.act(b.id, { type: 'endTurn' }), /active player/);
  g.act(a.id, { type: 'nextStep', to: 'beginCombat' });
  assert.equal(g.turn.step, 'beginCombat');
  assert.equal(a.manaPool.R, 0, 'mana empties between steps');
  g.act(a.id, { type: 'nextStep', to: 'cleanup' });
  assert.equal(g.turn.step, 'cleanup');
  assert.equal(obj(g, elf).damage, 0);
  assert.equal(obj(g, elf).temp.pt, null);
  g.act(a.id, { type: 'nextStep' }); // past cleanup: the next turn, on to its first main phase
  assert.deepEqual([g.turn.active, g.turn.step], [b.id, 'main1']);
  assert.equal(obj(g, land).tapped, true, "the opponent's untap step doesn't untap my things");
  endTurn(g, b.id);
  assert.equal(g.turn.number, 3);
  assert.equal(obj(g, land).tapped, false);
  assert.equal(obj(g, elf).summoningSick, false);
  assert.equal(a.landsPlayed, 0);
  assert.equal(zone(g, a.id, 'hand').length, handBefore + 1, 'the draw step drew on the way to main 1');
});

test('untap step: a tapped permanent with stun counters stays tapped and loses one; Untap all obeys it too', () => {
  const { g, players: [a, b] } = playing();
  const land = play(g, a.id, isLand);
  const elf = play(g, a.id, notLand);
  g.act(a.id, { type: 'tap', uid: land, mana: false });
  g.act(a.id, { type: 'tap', uid: elf });
  g.act(a.id, { type: 'counter', uid: land, kind: 'stun', delta: 2 });
  g.act(a.id, { type: 'counter', uid: elf, kind: 'stun', delta: 1 });
  endTurn(g, a.id);
  if (g.turn.active === b.id) endTurn(g, b.id); // a's untap step: both stay tapped, each loses a stun counter (b's turn may already have passed by itself: nothing it could play)
  assert.equal(obj(g, land).tapped, true);
  assert.deepEqual(obj(g, land).counters, { stun: 1 });
  assert.equal(obj(g, elf).tapped, true);
  assert.deepEqual(obj(g, elf).counters, {});
  assert.equal(obj(g, elf).summoningSick, false, 'still no longer summoning sick');
  assert.ok(g.events.some((e) => e.type === 'stun' && e.uids.length === 2));
  g.act(a.id, { type: 'untapAll' }); // the elf untaps; the land spends its last stun counter
  assert.equal(obj(g, elf).tapped, false);
  assert.equal(obj(g, land).tapped, true);
  assert.deepEqual(obj(g, land).counters, {});
  g.act(a.id, { type: 'counter', uid: elf, kind: 'stun', delta: 1 }); // untapped: the counter waits
  endTurn(g, a.id);
  if (g.turn.active === b.id) endTurn(g, b.id);
  assert.equal(obj(g, land).tapped, false, 'no stun counters left: it untaps');
  assert.deepEqual(obj(g, elf).counters, { stun: 1 }, 'an untapped permanent keeps its stun counter');
  g.act(a.id, { type: 'tap', uid: elf });
  g.act(a.id, { type: 'tap', uid: elf });
  assert.equal(obj(g, elf).tapped, false, 'untapping one card by hand is still a manual override');
});

test('move: a new uid in the new zone; commanders may go to the command zone; tokens vanish off the battlefield', () => {
  const { g, players: [a, b] } = playing();
  const uid = zone(g, a.id, 'hand')[0];
  const card = obj(g, uid).card;
  g.act(a.id, { type: 'move', uid, to: 'graveyard' });
  const inYard = zone(g, a.id, 'graveyard')[0];
  assert.notEqual(inYard, uid);
  assert.equal(obj(g, inYard).zone, 'graveyard');
  const ev = g.events.findLast((e) => e.type === 'zoneChange');
  assert.equal(ev.uid, undefined, 'the old uid was in a hidden hand: not public');
  assert.equal(g.eventsFor(a.id, ev.seq - 1)[0].uid, uid, 'but its owner gets it');
  assert.equal(ev.newUid, inYard);
  g.act(b.id, { type: 'move', uid: inYard, to: 'library', index: 0 });
  assert.equal(obj(g, zone(g, a.id, 'library')[0]).card, card, 'to the top of its owner\'s library');
  throwsGame(() => g.act(a.id, { type: 'move', uid: zone(g, a.id, 'hand')[0], to: 'command' }), /commander/);
  throwsGame(() => g.act(a.id, { type: 'move', uid: zone(g, a.id, 'hand')[0], to: 'nowhere' }), /zone/);

  g.act(a.id, { type: 'token', name: 'Soldier', pt: [1, 1], colors: ['W'], types: 'Token Creature — Soldier', count: 2 });
  const [t1, t2] = g.zones.battlefield.slice(-2);
  assert.equal(obj(g, t1).token.name, 'Soldier');
  assert.deepEqual(obj(g, t1).token.pt, ['1', '1']);
  g.act(a.id, { type: 'move', uid: t1, to: 'graveyard' });
  assert.ok(!g.objects.has(t1));
  assert.equal(zone(g, a.id, 'graveyard').length, 0, 'a token leaving the battlefield ceases to exist');
  assert.equal(g.events.findLast((e) => e.type === 'zoneChange').newUid, null);
  g.act(a.id, { type: 'token', card: ref('Soldier'), count: 1 });
  assert.equal(obj(g, g.zones.battlefield.at(-1)).card, ref('Soldier'));
  assert.ok(obj(g, t2));
});

test('tap, untapAll, flip, transform, attach, control, counters, life, mana, pt, attack, note', () => {
  const { g, players: [a, b] } = playing();
  const land = play(g, a.id, isLand);
  const other = play(g, a.id, notLand);
  g.act(a.id, { type: 'tap', uid: land });
  assert.equal(obj(g, land).tapped, true);
  g.act(a.id, { type: 'tap', uid: land, tapped: true });
  assert.equal(obj(g, land).tapped, true);
  g.act(a.id, { type: 'tap', uid: other });
  throwsGame(() => g.act(b.id, { type: 'untapAll' }), /active player/);
  g.act(a.id, { type: 'untapAll' });
  assert.ok(!obj(g, land).tapped && !obj(g, other).tapped);

  g.act(a.id, { type: 'flip', uid: other });
  assert.equal(obj(g, other).faceDown, true);
  assert.equal(g.stateFor(b.id).objects[other].card, null, 'face-down: no identity for the opponent');
  assert.equal(g.stateFor(a.id).objects[other].card, obj(g, other).card);
  throwsGame(() => g.act(b.id, { type: 'flip', uid: other }), /owner or controller/);
  g.act(a.id, { type: 'flip', uid: other });

  g.act(a.id, { type: 'attach', uid: land, to: other });
  assert.equal(obj(g, land).attachedTo, other);
  g.act(a.id, { type: 'attach', uid: land, to: null });
  assert.equal(obj(g, land).attachedTo, null);
  g.act(a.id, { type: 'attach', uid: land, to: other });
  g.act(a.id, { type: 'move', uid: other, to: 'hand' });
  assert.equal(obj(g, land).attachedTo, null, 'falls off when its host leaves');
  const host = play(g, a.id, () => true);

  g.act(b.id, { type: 'control', uid: host, to: b.id });
  assert.equal(obj(g, host).controller, b.id);
  assert.equal(obj(g, host).summoningSick, true);
  throwsGame(() => g.act(b.id, { type: 'attack', uid: host, target: a.id }), /own turn|declare attackers/);
  g.act(b.id, { type: 'attack', uid: host, target: a.id, force: true }); // by hand, outside the rules
  assert.equal(obj(g, host).attacking, a.id);
  throwsGame(() => g.act(b.id, { type: 'attack', uid: host, target: b.id, force: true }), /controller/);

  g.act(a.id, { type: 'counter', uid: land, kind: '+1/+1', delta: 2 });
  g.act(a.id, { type: 'counter', uid: land, kind: '+1/+1', delta: -1 });
  assert.deepEqual(obj(g, land).counters, { '+1/+1': 1 });
  g.act(a.id, { type: 'counter', uid: land, kind: '+1/+1', delta: -5 });
  assert.deepEqual(obj(g, land).counters, {});
  g.act(a.id, { type: 'counter', pid: b.id, kind: 'poison', delta: 3 });
  g.act(a.id, { type: 'counter', pid: b.id, kind: 'energy', delta: 2 });
  assert.equal(b.poison, 3); assert.deepEqual(b.counters, { energy: 2 });
  g.act(b.id, { type: 'life', pid: a.id, delta: -3 });
  assert.equal(a.life, 17);
  assert.equal(lastEvent(g).life, 17);
  g.act(a.id, { type: 'mana', color: 'g', delta: 2 });
  assert.equal(a.manaPool.G, 2);
  throwsGame(() => g.act(a.id, { type: 'mana', color: 'X', delta: 1 }), /colour/);
  g.act(a.id, { type: 'pt', uid: land, pt: [4, 4], keywords: ['Haste'] });
  assert.deepEqual(obj(g, land).temp, { pt: [4, 4], keywords: ['Haste'] });
  g.act(a.id, { type: 'note', uid: land, text: 'animated <b>' });
  assert.equal(obj(g, land).note, 'animated  b');
  g.act(a.id, { type: 'chat', text: 'hello' });
  g.act(b.id, { type: 'emote', kind: 'gg' });
  throwsGame(() => g.act(b.id, { type: 'emote', kind: 'rude' }));
  assert.equal(g.chat.at(-1).text, 'hello');
  for (const e of g.events) assert.equal(typeof e.text, 'string', `${e.type} has a log line`);
});

test('transform switches a double-faced card between its faces', () => {
  const { g } = playing();
  const b = named(g, 'P1'); // brought the blue deck
  const delver = zone(g, b.id, 'library').find((u) => obj(g, u).card === ref('Delver of Secrets'));
  // fetch a Delver from the library the sandbox way: look at the whole library, take it
  g.act(b.id, { type: 'peek', n: 53 });
  g.act(b.id, { type: 'peekDone', hand: [delver] });
  const inHand = zone(g, b.id, 'hand').find((u) => obj(g, u).card === ref('Delver of Secrets'));
  g.act(b.id, { type: 'move', uid: inHand, to: 'battlefield', free: true });
  const d = g.zones.battlefield.at(-1);
  g.act(b.id, { type: 'transform', uid: d });
  assert.equal(obj(g, d).face, 1);
  const land = play(g, b.id, isCard('Island'));
  throwsGame(() => g.act(b.id, { type: 'transform', uid: land }), /one face/);
});

test('draw, mill and shuffle; a shuffle gives library cards fresh uids', () => {
  const { g, players: [a, b] } = playing();
  g.act(a.id, { type: 'draw', n: 2 });
  assert.equal(zone(g, a.id, 'hand').length, 9);
  const drew = lastEvent(g);
  assert.equal(drew.n, 2);
  assert.equal(drew.uids, undefined, 'the public draw event names no cards');
  const mine = g.eventsFor(a.id, drew.seq - 1)[0];
  assert.equal(mine.uids.length, 2);
  assert.match(mine.text, /drew [A-Z][a-z]+/);
  assert.doesNotMatch(drew.text, /drew [A-Z]/);
  assert.equal(g.eventsFor(b.id, drew.seq - 1)[0].uids, undefined);
  g.act(a.id, { type: 'mill', n: 3 });
  assert.equal(zone(g, a.id, 'graveyard').length, 3);
  assert.equal(lastEvent(g).cards.length, 3);
  const before = [...zone(g, a.id, 'library')];
  g.act(a.id, { type: 'shuffle' });
  const after = zone(g, a.id, 'library');
  assert.equal(after.length, before.length);
  assert.ok(after.every((u) => !before.includes(u)));
  throwsGame(() => g.act(a.id, { type: 'draw', n: 0 }));
});

test('peek and peekDone (scry): only the peeker sees the cards; they go back in the chosen order', () => {
  const { g, players: [a, b] } = playing();
  g.act(a.id, { type: 'peek', n: 3, reason: 'scry 3' });
  const [x, y, z] = zone(g, a.id, 'library').slice(0, 3);
  const sa = g.stateFor(a.id);
  assert.deepEqual(sa.peek.uids, [x, y, z]);
  assert.ok(sa.objects[x] && sa.cards[sa.objects[x].card]);
  assert.deepEqual(sa.zones.byPlayer[a.id].libraryTop, [x, y, z]);
  const sb = JSON.stringify(g.stateFor(b.id));
  for (const u of [x, y, z]) assert.ok(!sb.includes(u), 'the opponent never sees peeked uids');
  assert.equal(g.stateFor(b.id).peek, null);
  throwsGame(() => g.act(a.id, { type: 'peekDone', top: [x, x] }), /looked at/);
  throwsGame(() => g.act(a.id, { type: 'peekDone', top: [zone(g, a.id, 'library')[5]] }), /looked at/);
  const yCard = obj(g, y).card;
  g.act(a.id, { type: 'peekDone', top: [z, x], bottom: [], graveyard: [y] });
  assert.deepEqual(zone(g, a.id, 'library').slice(0, 2), [z, x]);
  assert.equal(obj(g, zone(g, a.id, 'graveyard')[0]).card, yCard);
  assert.equal(a.peek, null);
  throwsGame(() => g.act(a.id, { type: 'peekDone', top: [x] }), /not looking/);
  g.act(a.id, { type: 'peekDone', top: [], bottom: [] }); // closing a look that already ended is a no-op

  g.act(a.id, { type: 'peek', n: 2 });
  const [p, q] = zone(g, a.id, 'library').slice(0, 2);
  g.act(a.id, { type: 'peekDone', bottom: [p, q] });
  assert.deepEqual(zone(g, a.id, 'library').slice(-2), [p, q]);

  // looking at another player's hand
  g.act(a.id, { type: 'peek', of: b.id, reason: 'Thoughtseize' });
  const s = g.stateFor(a.id);
  for (const u of zone(g, b.id, 'hand')) assert.ok(s.objects[u]);
  assert.equal(s.zones.byPlayer[b.id].hand, null);
  assert.equal(g.stateFor(null, { spectator: true }).peek, null);
  g.act(a.id, { type: 'peekDone' });
  assert.ok(!g.stateFor(a.id).objects[zone(g, b.id, 'hand')[0]]);
});

test('reveal: everyone sees the card for a few seconds, and it is logged', () => {
  const { g, players: [a, b] } = playing();
  const uid = zone(g, a.id, 'hand')[0];
  throwsGame(() => g.act(b.id, { type: 'reveal', uid }), /your own/);
  g.act(a.id, { type: 'reveal', uid });
  const ev = lastEvent(g);
  assert.equal(ev.card, obj(g, uid).card);
  assert.match(ev.text, /revealed/);
  assert.equal(g.stateFor(b.id).objects[uid].card, obj(g, uid).card);
  assert.equal(g.stateFor(b.id).objects[uid].revealed, true);
  obj(g, uid).revealUntil = Date.now() - 1; // three seconds later
  assert.equal(g.stateFor(b.id).objects[uid], undefined);
});

test("permissions: other players' hands and libraries are off limits; a player who is out can't act", () => {
  const { g, players: [a, b] } = playing();
  const theirs = zone(g, b.id, 'hand')[0];
  throwsGame(() => g.act(a.id, { type: 'move', uid: theirs, to: 'graveyard' }), /hidden zone/);
  throwsGame(() => g.act(a.id, { type: 'move', uid: zone(g, b.id, 'library')[0], to: 'hand' }), /hidden zone/);
  throwsGame(() => g.act(a.id, { type: 'counter', uid: theirs, kind: 'x', delta: 1 }), /hidden zone/);
  throwsGame(() => g.act(a.id, { type: 'move', uid: 'nope', to: 'hand' }), /no longer there/);
  throwsGame(() => g.act(a.id, { type: 'frobnicate' }), /Unknown action/);
  throwsGame(() => g.act('stranger', { type: 'draw' }), /Not in this game/);
  // public things are anyone's to handle (trusted sandbox): b may destroy a's permanent
  const land = play(g, a.id, isLand);
  g.act(b.id, { type: 'move', uid: land, to: 'graveyard' });
  assert.equal(zone(g, a.id, 'graveyard').length, 1, "into its owner's graveyard");
});

test('concede in 1v1 ends the game; rematch returns to the lobby with the same decks', () => {
  const { g, players: [a, b] } = playing();
  g.act(a.id, { type: 'concede' });
  assert.equal(g.phase, 'ended');
  assert.equal(g.winner, b.id);
  assert.equal(g.results.winner, b.id);
  assert.ok(g.results.players.find((p) => p.id === a.id).conceded);
  assert.equal(lastEvent(g).type, 'gameOver');
  throwsGame(() => g.act(b.id, { type: 'draw' }), /over/);
  g.act(b.id, { type: 'chat', text: 'gg' });
  g.act(b.id, { type: 'rematch' });
  assert.equal(g.phase, 'lobby');
  assert.equal(g.objects.size, 0);
  assert.ok(g.players.every((p) => p.deck && p.ready && !p.lost && p.life === 20));
});

test('free-for-all: a player who concedes leaves with their cards, turns skip them, the last one standing wins', () => {
  const { g, players: [a, b, c, d] } = playing({ mode: 'ffa', decks: [RED, BLUE, RED, BLUE] });
  const bLand = play(g, a.id, isLand); // a's land (a creature could bring an upkeep trigger back with it)…
  g.act(a.id, { type: 'control', uid: bLand, to: b.id }); // …controlled by b
  endTurn(g, a.id);
  const own = play(g, b.id, isLand);
  g.act(c.id, { type: 'concede' }); // not their turn
  assert.equal(g.phase, 'playing');
  g.act(b.id, { type: 'concede' }); // on their own turn: play moves on to the next living player (d)
  assert.equal(g.turn.active, d.id);
  assert.ok(!g.objects.has(own), "the loser's things leave the game");
  assert.equal(obj(g, bLand).controller, a.id, 'control returns to the owner');
  endTurn(g, d.id);
  assert.equal(g.turn.active, a.id);
  endTurn(g, a.id);
  assert.equal(g.turn.active, d.id, 'b and c are skipped');
  throwsGame(() => g.act(b.id, { type: 'draw' }), /out of this game/);
  g.act(d.id, { type: 'concede' });
  assert.equal(g.phase, 'ended');
  assert.equal(g.winner, a.id);
});

test('a player conceding during mulligans: the others still start', () => {
  const { g, players: [a, b, c] } = newGame({ mode: 'ffa', decks: [RED, BLUE, RED] });
  g.act(a.id, { type: 'keep' }); g.act(b.id, { type: 'keep' });
  g.act(c.id, { type: 'concede' });
  assert.equal(g.phase, 'playing');
});

test('commander: casting from the command zone counts for tax; it may return there; commander damage by stable id', () => {
  const big = { Forest: 99 };
  const { g, players: [a, b] } = playing({ mode: 'commander', decks: [big, big], commander: "Atraxa, Praetors' Voice" });
  const cmd = zone(g, a.id, 'command')[0];
  g.act(a.id, { type: 'move', uid: cmd, to: 'stack', free: true });
  assert.equal(a.commanderCasts, 1);
  g.act(a.id, { type: 'move', uid: g.zones.stack.at(-1), to: 'battlefield', free: true });
  assert.equal(a.commanderCasts, 1, 'resolving is not another cast');
  const onField = g.zones.battlefield.at(-1);
  assert.equal(obj(g, onField).isCommander, true);
  g.act(a.id, { type: 'cmdDamage', pid: b.id, from: onField, delta: 7 });
  const cid = obj(g, onField).commanderId;
  assert.deepEqual(b.commanderDamage, { [cid]: 7 });
  g.act(b.id, { type: 'move', uid: onField, to: 'command' });
  const back = zone(g, a.id, 'command')[0];
  assert.ok(back && back !== onField);
  g.act(a.id, { type: 'cmdDamage', pid: b.id, from: back, delta: 14 });
  assert.equal(b.commanderDamage[cid], 21, 'still the same commander after changing zones');
  assert.match(g.events.findLast((e) => e.type === 'cmdDamage').text, /loses/);
  g.act(a.id, { type: 'move', uid: back, to: 'battlefield', free: true });
  assert.equal(a.commanderCasts, 1, 'put onto the battlefield, not cast: no tax');
  throwsGame(() => g.act(a.id, { type: 'cmdDamage', pid: b.id, from: zone(g, a.id, 'hand')[0], delta: 1 }), /not a commander/);
});

// ---------------- hidden information ----------------

function assertNoLeak(view, g, owner, label) {
  const s = JSON.stringify(view);
  for (const u of [...zone(g, owner, 'hand'), ...zone(g, owner, 'library')]) assert.ok(!s.includes(u), `${label}: hidden uid ${u} leaked`);
  for (const name of Object.keys(SECRET)) assert.ok(!s.includes(ref(name)), `${label}: ${name} leaked`);
  for (const p of g.players) assert.ok(!s.includes(p.token), `${label}: a seat token leaked`);
}

test('hidden information: an opponent and a spectator never see a hand, a library or a face-down card', () => {
  const { g } = newGame({ decks: [SECRET, BLUE] });
  const owner = named(g, 'P0').id;
  g.act(owner, { type: 'mulligan' });
  keepAll(g);
  g.act(owner, { type: 'bottom', uids: [zone(g, owner, 'hand')[0]] });
  // a busy turn for the secret-holder: draw, scry, shuffle, face-down play, hand to library
  g.act(owner, { type: 'draw', n: 2 });
  g.act(owner, { type: 'peek', n: 4, reason: 'scry 4' });
  const lib = zone(g, owner, 'library');
  g.act(owner, { type: 'peekDone', top: [lib[1], lib[0]], bottom: [lib[2], lib[3]] });
  g.act(owner, { type: 'move', uid: zone(g, owner, 'hand')[0], to: 'battlefield', faceDown: true, free: true });
  const fd = g.zones.battlefield.at(-1);
  g.act(owner, { type: 'move', uid: zone(g, owner, 'hand')[0], to: 'exile', faceDown: true });
  g.act(owner, { type: 'move', uid: zone(g, owner, 'hand')[0], to: 'library', index: 2 });
  g.act(owner, { type: 'tap', uid: fd });
  g.act(owner, { type: 'peek', n: 2 });
  g.act(owner, { type: 'shuffle' });
  // (auto-skip may already have stepped a turn with nothing to do past combat)
  for (let t = 0; t < 3; t++) { const x = g.turn.active; if (STEPS.indexOf(g.turn.step) < STEPS.indexOf('beginCombat')) g.act(x, { type: 'nextStep', to: 'beginCombat' }); endTurn(g, x); }
  const b = g.players.find((p) => p.id !== owner);
  for (const [label, view, events] of [
    ['opponent state', g.stateFor(b.id), g.eventsFor(b.id, 0)],
    ['spectator state', g.stateFor(null, { spectator: true }), g.eventsFor(null, 0)],
  ]) {
    assertNoLeak(view, g, owner, label);
    assertNoLeak(events, g, owner, `${label} events`);
    assert.equal(view.zones.byPlayer[owner].hand, null);
    assert.deepEqual(view.zones.byPlayer[owner].libraryTop, []);
    assert.equal(view.objects[fd].card, null);
    assert.equal(view.players.find((p) => p.id === owner).counts.hand, zone(g, owner, 'hand').length);
  }
  // …while the owner sees all of their own hand and their face-down cards
  const own = g.stateFor(owner);
  for (const u of zone(g, owner, 'hand')) assert.ok(own.objects[u]?.card);
  assert.ok(own.objects[fd].card);
  assert.ok(own.cards[own.objects[fd].card]);
});

test('a face-down permanent that is turned up, or dies, becomes public', () => {
  const { g } = playing({ decks: [SECRET, BLUE] });
  const a = named(g, 'P0'), b = named(g, 'P1');
  g.act(a.id, { type: 'move', uid: zone(g, a.id, 'hand')[0], to: 'battlefield', faceDown: true, free: true });
  const fd = g.zones.battlefield.at(-1);
  const card = obj(g, fd).card;
  g.act(a.id, { type: 'move', uid: fd, to: 'graveyard' });
  const ev = g.eventsFor(b.id, g.eventSeq - 1)[0];
  assert.equal(ev.card, card);
  assert.equal(g.stateFor(b.id).objects[zone(g, a.id, 'graveyard')[0]].card, card);
});

// ---------------- events and persistence ----------------

test('the event log keeps the last 500 events, and stateFor sends the last 100', () => {
  const { g, players: [a] } = playing();
  for (let i = 0; i < 600; i++) g.act(a.id, { type: 'mana', color: 'R', delta: 1 });
  assert.equal(g.events.length, 500);
  assert.equal(g.events.at(-1).seq, g.eventSeq);
  assert.equal(g.stateFor(a.id).log.length, 100);
  assert.equal(g.eventsFor(a.id, g.eventSeq - 3).length, 3);
});

test('a game survives a JSON round trip: same views, same random sequence, no reused uids', () => {
  const { g, players: [a, b] } = playing({ mode: 'ffa', decks: [RED, BLUE, RED] });
  play(g, a.id, () => true);
  g.act(a.id, { type: 'peek', n: 2 });
  const copy = Game.fromJSON(JSON.parse(JSON.stringify(g)), { db });
  assert.ok(copy.objects instanceof Map);
  for (const p of g.players) {
    const strip = (s) => JSON.stringify({ ...s, players: s.players.map(({ connected, ...x }) => x) });
    assert.equal(strip(copy.stateFor(p.id)), strip(g.stateFor(p.id)));
  }
  assert.ok(copy.players.every((p) => !p.connected));
  assert.equal(copy.playerById(a.id).token, a.token, 'seat tokens are saved, for rejoining');
  g.act(b.id, { type: 'shuffle' }); copy.act(b.id, { type: 'shuffle' });
  assert.deepEqual(copy.zones.byPlayer[b.id].library.map((u) => copy.objects.get(u).card), g.zones.byPlayer[b.id].library.map((u) => g.objects.get(u).card));
  const uids = new Set(copy.objects.keys());
  copy.act(a.id, { type: 'token', name: 'X', count: 5 });
  assert.equal(copy.objects.size, uids.size + 5);
});

test('games-store: atomic save, load of unfinished games, delete', async () => {
  const dir = tempDir('games');
  process.env.MTG_DATA = dir;
  const store = await import('../server/games-store.js');
  const { g, players: [a] } = playing();
  g.code = 'ABCD';
  store.saveGame(g);
  const f = path.join(dir, 'games', 'ABCD.json');
  const raw = JSON.parse(fs.readFileSync(f, 'utf8'));
  assert.equal(raw.schema, SAVE_SCHEMA);
  assert.ok(raw.savedAt && Array.isArray(raw.game.objects));
  assert.deepEqual(fs.readdirSync(path.join(dir, 'games')), ['ABCD.json'], 'no tmp file left behind');
  const loaded = store.loadGame('ABCD', { db });
  assert.equal(loaded.turn.active, a.id);
  assert.equal(store.loadAllGames({ db }).length, 1);
  g.act(a.id, { type: 'concede' });
  store.saveGame(g);
  assert.equal(store.loadGame('ABCD', { db }), null, 'a finished game is not resumed');
  store.deleteGame('ABCD');
  assert.ok(!fs.existsSync(f));
  assert.equal(store.loadGame('../etc/passwd'), null);
  delete process.env.MTG_DATA;
});
