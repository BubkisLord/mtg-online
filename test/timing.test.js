// Sorcery-speed timing: creatures, sorceries and other non-instants only in your own main phase with
// an empty stack; instants and flash any time; `anyway` as the logged escape; the client's castable
// list says which cards can be cast now.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Game, GameError } from '../server/game/engine.js';
import { timingProblem } from '../server/game/mana.js';
import { fixtureDb, deckOf, endTurn } from './helpers.js';

const db = fixtureDb();
const ref = (name) => db.named(name).id;
const DECK = { Mountain: 15, Forest: 15, Island: 10, 'Lightning Bolt': 10, 'Llanowar Elves': 10 };

function playing() {
  const g = new Game('TEST', { db });
  const byPid = {};
  for (let i = 0; i < 2; i++) {
    const p = g.addPlayer(`P${i}`, { account: `p${i}` });
    const d = deckOf(db, `deck-${i}`, DECK);
    g.chooseDeck(p.id, d); g.setReady(p.id, true);
    byPid[p.id] = d;
  }
  g.start(byPid);
  for (const p of g.players) if (!p.kept) g.act(p.id, { type: 'keep' });
  return { g, a: g.players[0], b: g.players[1] };
}
const zone = (g, pid, z) => g.zones.byPlayer[pid][z];
const obj = (g, uid) => g.objects.get(uid);
const throwsGame = (fn, re) => assert.throws(fn, (e) => e instanceof GameError && (!re || re.test(e.message)));
function toHand(g, pid, name) {
  const has = zone(g, pid, 'hand').find((u) => obj(g, u).card === ref(name));
  if (has) return has;
  const lib = zone(g, pid, 'library');
  g.act(pid, { type: 'peek', n: lib.length });
  g.act(pid, { type: 'peekDone', hand: [lib.find((u) => obj(g, u).card === ref(name))] });
  return zone(g, pid, 'hand').at(-1);
}
const land = (g, pid, nm) => { const lib = zone(g, pid, 'library'); g.act(pid, { type: 'peek', n: lib.length }); g.act(pid, { type: 'peekDone', hand: [lib.find((u) => obj(g, u).card === ref(nm))] }); g.act(pid, { type: 'move', uid: zone(g, pid, 'hand').at(-1), to: 'battlefield', free: true }); };
const castable = (g, pid, uid) => g.stateFor(pid).mana.castable[uid][0];
const toStep = (g, step) => { if (g.turn.step !== step) g.act(g.turn.active, { type: 'nextStep', to: step }); assert.equal(g.turn.step, step); };

test('a creature is cast in your main phase, not in another step or on an opponent\'s turn', () => {
  const { g, a, b } = playing();
  toStep(g, 'main1');
  land(g, a.id, 'Forest');
  land(g, b.id, 'Forest');
  const elvesB = toHand(g, b.id, 'Llanowar Elves');
  assert.deepEqual([castable(g, b.id, elvesB).ok, castable(g, b.id, elvesB).now], [true, false]);
  assert.equal(castable(g, b.id, elvesB).late, 'only on your own turn');
  throwsGame(() => g.act(b.id, { type: 'cast', uid: elvesB }), /Llanowar Elves can be cast only on your own turn/);
  toStep(g, 'beginCombat');
  const elvesA = toHand(g, a.id, 'Llanowar Elves');
  throwsGame(() => g.act(a.id, { type: 'cast', uid: elvesA }), /only in one of your main phases/);
  assert.equal(castable(g, a.id, elvesA).now, false);
  toStep(g, 'main2');
  assert.equal(castable(g, a.id, elvesA).now, true);
  g.act(a.id, { type: 'cast', uid: elvesA });
  assert.equal(g.zones.stack.length, 1);
});

test('nothing at sorcery speed while the stack holds a spell; instants are fine', () => {
  const { g, a, b } = playing();
  toStep(g, 'main1');
  land(g, a.id, 'Forest'); land(g, a.id, 'Mountain');
  land(g, b.id, 'Mountain');
  g.act(a.id, { type: 'cast', targets: [g.players.find((x) => x.id !== a.id).id], uid: toHand(g, a.id, 'Lightning Bolt') });
  const elves = toHand(g, a.id, 'Llanowar Elves');
  throwsGame(() => g.act(a.id, { type: 'cast', uid: elves }), /only while the stack is empty/);
  // the opponent answers with an instant on the active player's turn
  g.act(b.id, { type: 'cast', targets: [g.players.find((x) => x.id !== b.id).id], uid: toHand(g, b.id, 'Lightning Bolt') });
  assert.equal(g.zones.stack.length, 2);
  // an instant in the opponent's upkeep, with nothing on the stack
  g.tick(g.priority.endsAt); g.tick(g.priority.endsAt);
  endTurn(g, a.id);
  assert.equal(g.turn.active, b.id);
  land(g, a.id, 'Mountain');
  g.act(a.id, { type: 'cast', targets: [g.players.find((x) => x.id !== a.id).id], uid: toHand(g, a.id, 'Lightning Bolt') });
  assert.equal(g.zones.stack.length, 1);
});

test('"anyway" casts outside the timing, and the log says so', () => {
  const { g, a, b } = playing();
  toStep(g, 'main1');
  land(g, b.id, 'Forest');
  g.act(b.id, { type: 'cast', uid: toHand(g, b.id, 'Llanowar Elves'), anyway: true });
  assert.equal(g.zones.stack.length, 1);
  assert.match(g.events.filter((e) => e.type === 'cast').at(-1).text, /Cast outside its timing \(normally only on your own turn\)/);
});

test('flash and instants ignore timing; cards the engine does not know are left alone', () => {
  const { g, b } = playing();
  const card = (type, keywords = []) => ({ name: 'X', type, keywords });
  const f = (type) => ({ face: 0, name: 'X', cost: '', type });
  assert.equal(timingProblem(g, b.id, card('Creature — Elf', ['Flash']), f('Creature — Elf')), null);
  assert.equal(timingProblem(g, b.id, card('Instant'), f('Instant')), null);
  assert.equal(timingProblem(g, b.id, card('Sorcery'), f('Sorcery')), 'only on your own turn');
  assert.equal(timingProblem(g, b.id, null, null), null);
  // an adventure's instant half is instant speed even though the card is a creature
  assert.equal(timingProblem(g, b.id, card('Creature — Giant // Instant — Adventure'), f('Instant — Adventure')), null);
});
