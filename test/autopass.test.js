// Auto-pass and phase stops: Next step runs on through steps where nobody stops; your own stops and
// main phases hold the game for you; another player's stop opens a response window only when they
// could act; full control stops everywhere; the stops are per player and saved with the game.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Game, GameError } from '../server/game/engine.js';
import { AWAY_MS } from '../server/game/turns.js';
import { fixtureDb, deckOf, endTurn, discardDown } from './helpers.js';

const db = fixtureDb();
const ref = (name) => db.named(name).id;
const DECK = { Mountain: 15, Forest: 15, Island: 10, 'Lightning Bolt': 10, 'Llanowar Elves': 10 };

function playing(n = 2) {
  const g = new Game('TEST', { db });
  if (n > 2) g.setOption('mode', 'ffa');
  const byPid = {};
  for (let i = 0; i < n; i++) {
    const p = g.addPlayer(`P${i}`, { account: `p${i}` });
    const d = deckOf(db, `deck-${i}`, DECK);
    g.chooseDeck(p.id, d); g.setReady(p.id, true);
    byPid[p.id] = d;
  }
  g.start(byPid);
  for (const p of g.players) if (!p.kept) g.act(p.id, { type: 'keep' });
  return { g, a: g.players[0], b: g.players[1], c: g.players[2] };
}
const zone = (g, pid, z) => g.zones.byPlayer[pid][z];
const obj = (g, uid) => g.objects.get(uid);
const throwsGame = (fn, re) => assert.throws(fn, (e) => e instanceof GameError && (!re || re.test(e.message)));
// Clear a hand of instants, so "could they act?" is up to the test.
const noInstants = (g, pid) => { for (const u of [...zone(g, pid, 'hand')]) if (obj(g, u).card === ref('Lightning Bolt')) g.act(pid, { type: 'move', uid: u, to: 'library', index: -1 }); };
function fetch(g, pid, name) {
  const lib = zone(g, pid, 'library');
  g.act(pid, { type: 'peek', n: lib.length });
  g.act(pid, { type: 'peekDone', hand: [lib.find((u) => obj(g, u).card === ref(name))] });
  return zone(g, pid, 'hand').at(-1);
}
const land = (g, pid, name) => { g.act(pid, { type: 'move', uid: fetch(g, pid, name), to: 'battlefield', free: true }); return g.zones.battlefield.at(-1); };
const steps = (g, from) => g.events.filter((e) => e.seq > from && e.type === 'step').map((e) => e.step);

test('Next step from main 1 with nothing able to attack passes combat and stops in main 2', () => {
  const { g, a, b } = playing();
  noInstants(g, b.id);
  fetch(g, a.id, 'Mountain'); // something to play: a main 2 without is skipped
  const seq = g.eventSeq;
  g.act(a.id, { type: 'nextStep' });
  assert.equal(g.turn.step, 'main2');
  assert.deepEqual(steps(g, seq), ['beginCombat', 'attackers', 'endCombat', 'main2']);
  assert.ok(g.events.some((e) => e.seq > seq && /attacks with nothing/.test(e.text)));
});

test('"To combat" with nothing able to attack carries on to main 2', () => {
  const { g, a, b } = playing();
  noInstants(g, b.id);
  fetch(g, a.id, 'Mountain'); // something to play: a main 2 without is skipped
  g.act(a.id, { type: 'nextStep', to: 'attackers' });
  assert.equal(g.turn.step, 'main2');
});

test('a creature that can attack: the game waits in declare attackers', () => {
  const { g, a } = playing();
  land(g, a.id, 'Forest');
  g.act(a.id, { type: 'cast', uid: fetch(g, a.id, 'Llanowar Elves') });
  g.tick(g.priority.endsAt);
  const elf = g.zones.battlefield.at(-1);
  obj(g, elf).summoningSick = false;
  g.act(a.id, { type: 'nextStep' });
  assert.equal(g.turn.step, 'attackers');
});

test('End turn runs to the next player\'s main 1 (they drew); your own upkeep stop holds it there', () => {
  const { g, a, b } = playing();
  noInstants(g, a.id);
  endTurn(g, a.id);
  assert.deepEqual([g.turn.active, g.turn.step], [b.id, 'main1']);
  assert.equal(zone(g, b.id, 'hand').length, 8);
  g.act(a.id, { type: 'stops', mine: ['upkeep'] });
  endTurn(g, b.id);
  assert.deepEqual([g.turn.active, g.turn.step], [a.id, 'upkeep']);
  const hand = zone(g, a.id, 'hand').length;
  g.act(a.id, { type: 'nextStep' }); // the draw, and on to main 1
  assert.deepEqual([g.turn.step, zone(g, a.id, 'hand').length], ['main1', hand + 1]);
});

test("an opponent's end-step stop opens a window only when they could cast something", () => {
  const { g, a, b } = playing();
  noInstants(g, b.id);
  g.act(a.id, { type: 'nextStep', to: 'main2' });
  g.act(a.id, { type: 'nextStep' }); // b has a stop at the end step (the default) but nothing to cast
  discardDown(g);
  assert.deepEqual([g.turn.active, g.turn.step], [b.id, 'main1']);
  assert.equal(g.priority, null);
  // now b holds a Bolt and an untapped Mountain
  land(g, b.id, 'Mountain');
  fetch(g, b.id, 'Lightning Bolt');
  noInstants(g, a.id);
  endTurn(g, b.id);
  g.act(a.id, { type: 'nextStep', to: 'main2' });
  g.act(a.id, { type: 'nextStep' });
  assert.equal(g.turn.step, 'end');
  assert.deepEqual({ step: g.priority.step, uid: g.priority.uid, players: g.priority.players }, { step: 'end', uid: null, players: [b.id] });
  assert.equal(g.stateFor(b.id).priority.mine, true);
  throwsGame(() => g.act(a.id, { type: 'nextStep' }), new RegExp(`Waiting for ${b.name} to pass`));
  throwsGame(() => g.act(a.id, { type: 'endTurn' }), /Waiting for/);
  throwsGame(() => g.act(a.id, { type: 'pass' }), /not in this window/);
  g.act(b.id, { type: 'pass' });
  discardDown(g);
  assert.deepEqual([g.turn.active, g.turn.step], [b.id, 'main1']);
  assert.equal(g.priority, null);
});

test('a step window runs out on its own, and a spell cast in it holds play there until it resolves', () => {
  const { g, a, b } = playing();
  land(g, b.id, 'Mountain'); land(g, b.id, 'Mountain');
  fetch(g, b.id, 'Lightning Bolt'); fetch(g, b.id, 'Lightning Bolt');
  noInstants(g, a.id);
  g.act(a.id, { type: 'nextStep', to: 'main2' });
  g.act(a.id, { type: 'nextStep' });
  assert.equal(g.priority.step, 'end');
  assert.equal(g.tick(g.priority.endsAt), true); // timed out: on to b's turn
  discardDown(g);
  assert.deepEqual([g.turn.active, g.turn.step], [b.id, 'main1']);
  endTurn(g, b.id);
  g.act(a.id, { type: 'nextStep', to: 'main2' });
  g.act(a.id, { type: 'nextStep' });
  assert.equal(g.priority.step, 'end');
  g.act(b.id, { type: 'cast', targets: [g.players.find((x) => x.id !== b.id).id], uid: zone(g, b.id, 'hand').find((u) => obj(g, u).card === ref('Lightning Bolt')) });
  assert.equal(g.priority.uid, g.zones.stack[0]); // the spell's own window replaces the step's
  g.act(a.id, { type: 'pass' });
  assert.equal(b.life, 20); assert.equal(a.life, 17);
  // resolved: b could still cast the other Bolt, so their stop asks again; then play carries on by itself
  for (let i = 0; i < 3 && g.priority; i++) { assert.deepEqual([g.turn.step, g.priority.step, g.priority.players], ['end', 'end', [b.id]]); g.act(b.id, { type: 'pass' }); }
  discardDown(g);
  assert.equal(g.turn.active, b.id);
});

test('full control stops at every step, on your turn and on theirs', () => {
  const { g, a, b } = playing();
  g.act(a.id, { type: 'stops', full: true });
  g.act(a.id, { type: 'nextStep' });
  assert.equal(g.turn.step, 'beginCombat');
  endTurn(g, a.id);
  assert.equal(g.turn.active, b.id);
  assert.deepEqual({ step: g.priority.step, players: g.priority.players }, { step: 'upkeep', players: [a.id] });
  g.act(a.id, { type: 'pass' });
  assert.equal(g.priority.step, 'draw');
});

test('an away player holds nothing up; stops are checked, private and saved', () => {
  const { g, a, b, c } = playing(3);
  for (const p of [b, c]) { land(g, p.id, 'Mountain'); fetch(g, p.id, 'Lightning Bolt'); }
  Object.assign(c, { connected: false, disconnectedAt: Date.now() - AWAY_MS - 1 });
  noInstants(g, a.id);
  g.act(a.id, { type: 'nextStep', to: 'main2' });
  g.act(a.id, { type: 'nextStep' });
  assert.deepEqual(g.priority.players, [b.id]);
  throwsGame(() => g.act(a.id, { type: 'stops', mine: ['untap'] }), /Bad list/);
  throwsGame(() => g.act(a.id, { type: 'stops', theirs: 'end' }), /Bad list/);
  g.act(b.id, { type: 'stops', mine: ['upkeep', 'end'], theirs: [] });
  assert.deepEqual(g.stateFor(b.id).stops, { mine: ['upkeep', 'end'], theirs: [], full: false, skip: true, passing: false });
  assert.equal(JSON.stringify(g.stateFor(a.id)).includes('"upkeep","end"'), false);
  const g2 = Game.fromJSON(JSON.parse(JSON.stringify(g)), { db });
  assert.deepEqual(g2.playerById(b.id).stops, { mine: ['upkeep', 'end'], theirs: [], full: false, skip: true });
  assert.equal(g2.priority.step, 'end');
});

test('cleanup: more than seven cards stops the turn for a discard down to seven', () => {
  const { g, a, b } = playing();
  noInstants(g, a.id); noInstants(g, b.id);
  while (zone(g, a.id, 'hand').length < 9) fetch(g, a.id, 'Forest');
  g.act(a.id, { type: 'nextStep', to: 'main2' });
  g.act(a.id, { type: 'nextStep' }); // auto-pass runs on, but stops at cleanup
  assert.deepEqual([g.turn.active, g.turn.step], [a.id, 'cleanup']);
  assert.equal(g.stateFor(a.id).discard, 2);
  assert.equal(g.stateFor(b.id).discard, 2, 'everyone sees that the turn waits for a discard');
  throwsGame(() => g.act(a.id, { type: 'nextStep' }), /Discard 2 cards first \(down to 7\)/);
  g.act(a.id, { type: 'endTurn' }); // End turn doesn't skip it either
  assert.deepEqual([g.turn.active, g.turn.step], [a.id, 'cleanup']);
  const hand = zone(g, a.id, 'hand');
  throwsGame(() => g.act(b.id, { type: 'discardToHand', uids: hand.slice(0, 2) }), /active player/);
  throwsGame(() => g.act(a.id, { type: 'discardToHand', uids: hand.slice(0, 1) }), /Choose 2 cards/);
  throwsGame(() => g.act(a.id, { type: 'discardToHand', uids: [hand[0], hand[0]] }), /Choose 2 cards/);
  const gone = hand.slice(0, 2);
  g.act(a.id, { type: 'discardToHand', uids: gone });
  assert.equal(zone(g, a.id, 'hand').length, 7);
  assert.equal(zone(g, a.id, 'graveyard').length, 2);
  assert.match(g.events.find((e) => e.type === 'discard').text, /discarded .* down to 7 cards/);
  assert.deepEqual([g.turn.active, g.turn.step], [b.id, 'main1']);
  assert.equal(g.stateFor(a.id).discard, 0);
  throwsGame(() => g.act(b.id, { type: 'discardToHand', uids: [] }), /nothing to discard/);
  // End turn with seven or fewer just passes the turn
  while (zone(g, b.id, 'hand').length > 7) g.act(b.id, { type: 'move', uid: zone(g, b.id, 'hand')[0], to: 'library', index: -1 });
  g.act(b.id, { type: 'endTurn' });
  assert.equal(g.turn.active, a.id);
});


// ---------- stepping through what has no choice in it (game night, 14 Dec 2026) ----------
// Put a player's whole hand back in the library: nothing to play.
const emptyHand = (g, pid) => { for (const u of [...zone(g, pid, 'hand')]) g.act(pid, { type: 'move', uid: u, to: 'library', index: -1 }); };
// A creature of a's that can attack now.
function attacker(g, a) {
  const uid = land(g, a.id, 'Llanowar Elves');
  obj(g, uid).summoningSick = false;
  return uid;
}

test('a main phase with nothing to play goes by: an empty turn runs on to the next player', () => {
  const { g, a, b } = playing();
  emptyHand(g, a.id); noInstants(g, b.id);
  const seq = g.eventSeq;
  g.act(a.id, { type: 'nextStep' });
  discardDown(g);
  assert.equal(g.turn.active, b.id, 'main 2 with nothing to play went by too');
  assert.ok(steps(g, seq).includes('main2'));
  // the skip setting off: main 2 waits for them again
  emptyHand(g, b.id); noInstants(g, a.id);
  g.act(b.id, { type: 'stops', skip: false });
  g.act(b.id, { type: 'nextStep' });
  assert.deepEqual([g.turn.active, g.turn.step], [b.id, 'main2']);
});

test('a main phase still waits with a land to play, and when the main phase is one of your stops', () => {
  const { g, a, b } = playing();
  noInstants(g, b.id);
  emptyHand(g, a.id);
  fetch(g, a.id, 'Forest');
  g.act(a.id, { type: 'nextStep' });
  assert.equal(g.turn.step, 'main2', 'the Forest can still be played');
  g.act(a.id, { type: 'stops', mine: ['main2'] });
  g.act(a.id, { type: 'move', uid: zone(g, a.id, 'hand')[0], to: 'battlefield' });
  endTurn(g, a.id); emptyHand(g, b.id); endTurn(g, b.id);
  emptyHand(g, a.id);
  if (g.turn.step === 'main1') g.act(a.id, { type: 'nextStep' }); // gone by already when the card drawn can't be cast
  assert.deepEqual([g.turn.active, g.turn.step], [a.id, 'main2'], 'main 2 ticked as a stop: it waits');
});

test('no creature that can block and nothing to cast: no blockers prompt, damage is dealt, a short window, then on', () => {
  const { g, a, b } = playing();
  noInstants(g, a.id); noInstants(g, b.id);
  const elf = attacker(g, a);
  const life = b.life;
  g.act(a.id, { type: 'nextStep', to: 'attackers' });
  g.act(a.id, { type: 'attack', uid: elf, target: b.id });
  g.act(a.id, { type: 'nextStep' });
  assert.equal(g.turn.step, 'damage');
  assert.equal(b.life, life - 1);
  assert.ok(g.events.some((e) => e.type === 'declareBlockers' && e.auto && e.pid === b.id));
  assert.deepEqual({ step: g.priority.step, players: g.priority.players }, { step: 'damage', players: [a.id, b.id] });
  // anyone may still adjust while the window is open
  g.act(b.id, { type: 'combatDamage', assign: { players: { [b.id]: 0 } } });
  assert.equal(b.life, life);
  g.act(a.id, { type: 'pass' }); g.act(b.id, { type: 'pass' });
  assert.notEqual(g.turn.step, 'damage');
});

test('a defender who could block, or cast an instant, still gets the blockers prompt', () => {
  const { g, a, b } = playing();
  noInstants(g, a.id); noInstants(g, b.id);
  const elf = attacker(g, a);
  land(g, b.id, 'Llanowar Elves'); // untapped: it can block
  g.act(a.id, { type: 'nextStep', to: 'attackers' });
  g.act(a.id, { type: 'attack', uid: elf, target: b.id });
  g.act(a.id, { type: 'nextStep' });
  assert.equal(g.turn.step, 'blockers');
  assert.deepEqual(g.combat.blocksDone, []);
  g.act(b.id, { type: 'declareBlockers' });
  assert.equal(g.turn.step, 'damage', 'the last blocks in: damage is dealt without a click');

  const t = playing();
  noInstants(t.g, t.a.id);
  const elf2 = attacker(t.g, t.a);
  land(t.g, t.b.id, 'Mountain'); fetch(t.g, t.b.id, 'Lightning Bolt'); // no creature, but a Bolt
  t.g.act(t.a.id, { type: 'nextStep', to: 'attackers' });
  t.g.act(t.a.id, { type: 'attack', uid: elf2, target: t.b.id });
  t.g.act(t.a.id, { type: 'nextStep' });
  assert.equal(t.g.turn.step, 'blockers');
  assert.equal(t.g.combat.blocksDone.length, 0);
});

test('an attacker holding an instant gets the Deal damage button after blocks', () => {
  const { g, a, b } = playing();
  noInstants(g, b.id); noInstants(g, a.id);
  const elf = attacker(g, a);
  land(g, a.id, 'Mountain'); fetch(g, a.id, 'Lightning Bolt');
  g.act(a.id, { type: 'nextStep', to: 'attackers' });
  g.act(a.id, { type: 'attack', uid: elf, target: b.id });
  g.act(a.id, { type: 'nextStep' });
  assert.equal(g.turn.step, 'blockers');
  assert.deepEqual(g.combat.blocksDone, [b.id], 'b had nothing: no prompt');
  assert.equal(g.combat.damage, null);
  g.act(a.id, { type: 'nextStep' });
  assert.equal(g.turn.step, 'damage');
});

test('"Pass until…": no windows for you until your turn comes round; a spell on the stack ends it', () => {
  const { g, a, b } = playing();
  g.act(b.id, { type: 'stops', full: true }); // b would stop everywhere...
  g.act(b.id, { type: 'stops', passing: true }); // ...but passes until their turn
  assert.equal(g.stateFor(b.id).stops.passing, true);
  assert.equal(JSON.stringify(g.stateFor(a.id)).includes('passing":true'), false, 'private');
  g.act(a.id, { type: 'nextStep', to: 'main2' });
  assert.equal(g.priority, null);
  endTurn(g, a.id);
  assert.equal(g.turn.active, b.id);
  assert.equal(g.stateFor(b.id).stops.passing, false, 'their turn: it is over');
  // on a's turn again: b passes, until a casts something b could answer
  g.act(b.id, { type: 'stops', full: false });
  land(g, b.id, 'Mountain'); fetch(g, b.id, 'Lightning Bolt');
  endTurn(g, b.id);
  assert.equal(g.turn.active, a.id);
  g.act(b.id, { type: 'stops', passing: true });
  land(g, a.id, 'Mountain');
  g.act(a.id, { type: 'cast', uid: fetch(g, a.id, 'Lightning Bolt'), targets: [b.id] });
  assert.deepEqual(g.priority.players, [b.id]);
  assert.equal(g.stateFor(b.id).stops.passing, false);
});

test('"Pass until…" leaves out the damage window but not the blockers prompt', () => {
  const { g, a, b } = playing();
  const elf = land(g, a.id, 'Llanowar Elves');
  obj(g, elf).summoningSick = false;
  const theirs = land(g, b.id, 'Llanowar Elves');
  noInstants(g, a.id); noInstants(g, b.id);
  g.act(b.id, { type: 'stops', passing: true });
  g.act(a.id, { type: 'nextStep', to: 'attackers' });
  g.act(a.id, { type: 'attack', uid: elf, target: b.id });
  g.act(a.id, { type: 'declareAttackers' });
  assert.deepEqual(g.combat.blocksDone, [], 'b could block, so b is asked');
  g.act(b.id, { type: 'declareBlockers' });
  assert.equal(g.turn.step, 'damage');
  assert.deepEqual(g.priority?.players, [a.id], 'the damage window leaves b out');
  assert.ok(theirs);
});
