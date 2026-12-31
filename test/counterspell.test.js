// Counters run alone (the M2 gate): auto-targeting, auto-paying, countering on resolve, counter wars,
// fizzling, and the Counter button's list of responses sent only to the player who holds it. Then
// each scripted counter: Essence Scatter, Negate, Absorb and Dissolve.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Game, GameError } from '../server/game/engine.js';
import { fixtureDb, deckOf, discardDown } from './helpers.js';

const db = fixtureDb();
const ref = (name) => db.named(name).id;
const DECK = { Mountain: 8, Forest: 8, Island: 12, Plains: 4, 'Lightning Bolt': 8, 'Llanowar Elves': 8, Counterspell: 4, 'Essence Scatter': 2, Negate: 2, Absorb: 2, Dissolve: 2 };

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
const names = (g, uids) => uids.map((u) => g.cardNameByRef(obj(g, u).card));
const throwsGame = (fn, re) => assert.throws(fn, (e) => e instanceof GameError && (!re || re.test(e.message)));
function toHand(g, pid, name, { fresh = false } = {}) {
  const has = !fresh && zone(g, pid, 'hand').find((u) => obj(g, u).card === ref(name));
  if (has) return has;
  const lib = zone(g, pid, 'library');
  g.act(pid, { type: 'peek', n: lib.length });
  g.act(pid, { type: 'peekDone', hand: [lib.find((u) => obj(g, u).card === ref(name))] });
  return zone(g, pid, 'hand').at(-1);
}
const lands = (g, pid, ...ns) => ns.map((nm) => { g.act(pid, { type: 'move', uid: toHand(g, pid, nm, { fresh: true }), to: 'battlefield', free: true }); return g.zones.battlefield.at(-1); });
// Lightning Bolt aims at the other player unless told otherwise (it needs a target now).
const cast = (g, pid, name, extra = {}) => { g.act(pid, { type: 'cast', uid: toHand(g, pid, name), ...(name === 'Lightning Bolt' && { targets: [g.players.find((x) => x.id !== pid).id] }), ...extra }); return g.zones.stack.at(-1); };
const responses = (g, pid) => g.stateFor(pid).mana.responses;

test('Counterspell counters a creature spell with no by-hand step', () => {
  const { g, a, b } = playing();
  lands(g, a.id, 'Forest');
  const [i1, i2] = lands(g, b.id, 'Island', 'Island');
  const elves = cast(g, a.id, 'Llanowar Elves');
  const cs = cast(g, b.id, 'Counterspell'); // no target named: the top spell is picked
  assert.deepEqual(obj(g, cs).targets, [elves]);
  assert.equal(obj(g, i1).tapped && obj(g, i2).tapped, true); // paid by itself
  assert.match(g.events.find((e) => e.type === 'cast' && e.targets).text, /cast Counterspell targeting Llanowar Elves: paid \{U\}\{U\}/);
  g.tick(g.priority.endsAt);
  assert.equal(g.zones.stack.length, 0);
  assert.equal(g.priority, null);
  assert.deepEqual(names(g, zone(g, a.id, 'graveyard')), ['Llanowar Elves']);
  assert.deepEqual(names(g, zone(g, b.id, 'graveyard')), ['Counterspell']);
  assert.equal(g.zones.battlefield.some((u) => obj(g, u).card === ref('Llanowar Elves')), false);
  assert.ok(g.events.some((e) => e.type === 'countered' && /Llanowar Elves was countered by Counterspell/.test(e.text)));
  assert.equal(g.events.some((e) => /by hand/.test(e.text || '')), false);
});

test('Counterspell needs a spell to target and enough blue mana', () => {
  const { g, b } = playing();
  lands(g, b.id, 'Island', 'Island');
  throwsGame(() => cast(g, b.id, 'Counterspell'), /needs a spell to target/);
  assert.equal(zone(g, b.id, 'hand').some((u) => obj(g, u).card === ref('Counterspell')), true);
  assert.deepEqual(responses(g, b.id), []);
});

test('the Counter button list goes only to the player who can respond', () => {
  const { g, a, b, c } = playing(3);
  lands(g, a.id, 'Mountain');
  lands(g, b.id, 'Island', 'Island');
  lands(g, c.id, 'Island'); // one Island: can't pay {U}{U}
  toHand(g, c.id, 'Counterspell');
  toHand(g, b.id, 'Counterspell');
  if (names(g, zone(g, b.id, 'hand')).filter((n) => n === 'Counterspell').length < 2) toHand(g, b.id, 'Counterspell', { fresh: true }); // a second copy: still one choice
  const bolt = cast(g, a.id, 'Lightning Bolt');
  const rb = responses(g, b.id).filter((r) => r.name === 'Counterspell');
  assert.equal(rb.length, 1);
  assert.deepEqual({ name: rb[0].name, cost: rb[0].cost, counter: rb[0].counter, targets: rb[0].targets }, { name: 'Counterspell', cost: '{U}{U}', counter: true, targets: [bolt] });
  assert.equal(responses(g, c.id).some((r) => r.name === 'Counterspell'), false);
  assert.equal(g.stateFor(a.id).mana.responses.length, 0);
  // nobody else's view says who holds a counter
  assert.equal(JSON.stringify(g.stateFor(c.id)).includes(rb[0].uid), false);
  assert.equal(g.stateFor(null, { spectator: true }).mana, null);
});

test('a counter war: the second Counterspell counters the first, and the bolt resolves', () => {
  const { g, a, b } = playing();
  lands(g, a.id, 'Mountain', 'Island', 'Island');
  lands(g, b.id, 'Island', 'Island');
  toHand(g, a.id, 'Counterspell');
  const bolt = cast(g, a.id, 'Lightning Bolt');
  const cs1 = cast(g, b.id, 'Counterspell');
  assert.deepEqual(g.priority.players, [a.id]); // the bolt's caster may answer the counter
  const cs2 = cast(g, a.id, 'Counterspell');
  assert.deepEqual(obj(g, cs2).targets, [cs1]);
  g.act(b.id, { type: 'pass' }); // cs2 resolves: cs1 is countered
  assert.equal(g.zones.stack.length, 1);
  assert.equal(g.priority.uid, bolt);
  g.act(b.id, { type: 'pass' });
  assert.equal(g.zones.stack.length, 0);
  assert.deepEqual(names(g, zone(g, a.id, 'graveyard')).sort(), ['Counterspell', 'Lightning Bolt']);
  assert.deepEqual(names(g, zone(g, b.id, 'graveyard')), ['Counterspell']);
});

test('a named target lower in the stack; Counterspell does nothing once its target is gone', () => {
  const { g, a, b } = playing();
  lands(g, a.id, 'Forest', 'Mountain');
  lands(g, b.id, 'Island', 'Island');
  const elves = cast(g, a.id, 'Llanowar Elves');
  const bolt = cast(g, a.id, 'Lightning Bolt');
  toHand(g, b.id, 'Counterspell');
  assert.deepEqual(responses(g, b.id).find((r) => r.name === 'Counterspell').targets, [bolt, elves]); // top first
  throwsGame(() => cast(g, b.id, 'Counterspell', { targets: ['nope'] }), /can't target/);
  throwsGame(() => cast(g, b.id, 'Counterspell', { targets: [elves, bolt] }), /takes 1 target/);
  const cs = cast(g, b.id, 'Counterspell', { targets: [elves] });
  assert.deepEqual(obj(g, cs).targets, [elves]);
  // the elves leave the stack another way (the table moves them by hand), so the counter fizzles
  g.act(a.id, { type: 'move', uid: elves, to: 'hand' });
  g.tick(g.priority.endsAt);
  assert.equal(g.priority.uid, bolt);
  assert.match(g.events.at(-1).text, /Counterspell has no legal target left, so it does nothing/);
  assert.equal(g.events.some((e) => e.type === 'countered'), false);
});

test('a Counterspell put on the stack for free (no targets) is left to the table', () => {
  const { g, a, b } = playing();
  lands(g, a.id, 'Forest');
  cast(g, a.id, 'Llanowar Elves');
  g.act(b.id, { type: 'move', uid: toHand(g, b.id, 'Counterspell'), to: 'stack', free: true });
  g.tick(g.priority.endsAt);
  assert.match(g.events.filter((e) => e.type === 'resolve')[0].text, /Counterspell resolved into .* graveyard\. Carry out its effect by hand/);
});

test('targets survive a save and reload', () => {
  const { g, a, b } = playing();
  lands(g, a.id, 'Forest');
  lands(g, b.id, 'Island', 'Island');
  const elves = cast(g, a.id, 'Llanowar Elves');
  cast(g, b.id, 'Counterspell');
  const g2 = Game.fromJSON(JSON.parse(JSON.stringify(g)), { db });
  g2.tick(g2.priority.endsAt);
  assert.equal(g2.zones.stack.length, 0);
  assert.equal(g2.zones.byPlayer[a.id].graveyard.length, 1);
  assert.equal(g2.objects.has(elves), false);
});

test('Essence Scatter only counters creature spells, and finds one below the top', () => {
  const { g, a, b } = playing();
  lands(g, a.id, 'Forest', 'Mountain');
  lands(g, b.id, 'Island', 'Island');
  toHand(g, b.id, 'Essence Scatter');
  const bolt0 = cast(g, a.id, 'Lightning Bolt');
  throwsGame(() => cast(g, b.id, 'Essence Scatter'), /needs a creature spell to target/);
  assert.equal(responses(g, b.id).some((r) => r.name === 'Essence Scatter'), false);
  g.tick(g.priority.endsAt); // the bolt resolves
  assert.equal(g.zones.stack.includes(bolt0), false);
  lands(g, a.id, 'Mountain');
  const elves = cast(g, a.id, 'Llanowar Elves');
  const bolt = cast(g, a.id, 'Lightning Bolt');
  assert.deepEqual(responses(g, b.id).find((r) => r.name === 'Essence Scatter').targets, [elves]);
  throwsGame(() => cast(g, b.id, 'Essence Scatter', { targets: [bolt] }), /can't target/);
  const es = cast(g, b.id, 'Essence Scatter'); // skips the bolt on top
  assert.deepEqual(obj(g, es).targets, [elves]);
  g.tick(g.priority.endsAt);
  assert.deepEqual(names(g, zone(g, a.id, 'graveyard')).sort(), ['Lightning Bolt', 'Llanowar Elves']);
  assert.equal(g.priority.uid, bolt);
});

test('Negate only counters noncreature spells', () => {
  const { g, a, b } = playing();
  lands(g, a.id, 'Forest', 'Mountain');
  lands(g, b.id, 'Island', 'Island');
  toHand(g, b.id, 'Negate');
  const bolt = cast(g, a.id, 'Lightning Bolt');
  const elves = cast(g, a.id, 'Llanowar Elves', { anyway: true }); // a creature on top (outside its timing)
  assert.deepEqual(responses(g, b.id).find((r) => r.name === 'Negate').targets, [bolt]);
  const ng = cast(g, b.id, 'Negate');
  assert.deepEqual(obj(g, ng).targets, [bolt]);
  g.tick(g.priority.endsAt);
  assert.deepEqual(names(g, zone(g, a.id, 'graveyard')), ['Lightning Bolt']);
  assert.equal(g.priority.uid, elves);
  assert.equal(obj(g, elves).zone, 'stack');
});

test('Absorb counters the spell and its caster gains 3 life', () => {
  const { g, a, b } = playing();
  lands(g, a.id, 'Mountain');
  lands(g, b.id, 'Plains', 'Island', 'Island');
  cast(g, a.id, 'Lightning Bolt');
  const life = b.life;
  cast(g, b.id, 'Absorb');
  g.tick(g.priority.endsAt);
  assert.equal(b.life, life + 3);
  assert.deepEqual(names(g, zone(g, a.id, 'graveyard')), ['Lightning Bolt']);
  assert.match(g.events.at(-1).text, /Absorb resolved \(countered Lightning Bolt, P\d gained 3 life\)/);
});

test('Absorb whose target is gone does nothing at all: no life', () => {
  const { g, a, b } = playing();
  lands(g, a.id, 'Forest');
  lands(g, b.id, 'Plains', 'Island', 'Island');
  const elves = cast(g, a.id, 'Llanowar Elves');
  cast(g, b.id, 'Absorb');
  g.act(a.id, { type: 'move', uid: elves, to: 'hand' });
  const life = b.life;
  g.tick(g.priority.endsAt);
  assert.equal(b.life, life);
});

test('Dissolve counters the spell, then its caster scries 1 and chooses', () => {
  const { g, a, b } = playing();
  lands(g, a.id, 'Mountain');
  lands(g, b.id, 'Island', 'Island', 'Island');
  cast(g, a.id, 'Lightning Bolt');
  const dissolve = cast(g, b.id, 'Dissolve');
  g.tick(g.priority.endsAt);
  assert.deepEqual(names(g, zone(g, a.id, 'graveyard')), ['Lightning Bolt']);
  const top = zone(g, b.id, 'library')[0];
  assert.deepEqual(g.stateFor(b.id).peek, { uids: [top], from: 'library', of: b.id, reason: 'scry', resume: dissolve });
  // Dissolve waits on the stack while they choose; nothing else moves on.
  assert.deepEqual(g.zones.stack, [dissolve]);
  assert.equal(g.priority, null);
  throwsGame(() => g.act(b.id, { type: 'peekDone', graveyard: [top] }), /top or the bottom/);
  assert.equal(g.stateFor(a.id).peek, null);
  assert.ok(g.events.some((e) => e.type === 'peek' && /scries 1\./.test(e.text)));
  g.act(b.id, { type: 'peekDone', bottom: [top] });
  assert.equal(zone(g, b.id, 'library').at(-1), top);
  assert.equal(g.playerById(b.id).peek, null);
  assert.deepEqual(g.zones.stack, []);
  assert.deepEqual(names(g, zone(g, b.id, 'graveyard')), ['Dissolve']);
});

test('holding only a counter, with no spell to counter, opens no window at a step', () => {
  const { g, a, b } = playing();
  for (const u of [...zone(g, b.id, 'hand')]) if (obj(g, u).card === ref('Lightning Bolt')) g.act(b.id, { type: 'move', uid: u, to: 'library', index: -1 });
  lands(g, b.id, 'Island', 'Island');
  toHand(g, b.id, 'Counterspell');
  toHand(g, b.id, 'Island'); // a land to play: with nothing to do, auto-skip would pass b's own turn too
  assert.equal(responses(g, b.id).length, 0, 'nothing on the stack to counter');
  g.act(a.id, { type: 'nextStep', to: 'main2' });
  g.act(a.id, { type: 'nextStep' }); // b's end-step stop: Counterspell is castable but has no target
  discardDown(g);
  assert.equal(g.priority, null);
  assert.deepEqual([g.turn.active, g.turn.step], [b.id, 'main1']);
});
