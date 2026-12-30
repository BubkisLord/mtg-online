// One land a turn: playing a land from your hand is your land for the turn (own turn, main phase,
// empty stack, once); an effect that puts a land onto the battlefield isn't a play; `anyway` is the
// logged escape. Then the scripted land rules: extra land drops (Exploration, Azusa, Explore) and
// playing lands from the graveyard (Crucible of Worlds) or the top of the library (Oracle of Mul Daya).
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Game, GameError } from '../server/game/engine.js';
import { fixtureDb, deckOf, endTurn } from './helpers.js';

const db = fixtureDb();
const ref = (name) => db.named(name).id;
const DECK = { Mountain: 16, Forest: 16, 'Lightning Bolt': 8, 'Llanowar Elves': 8, Exploration: 2, 'Azusa, Lost but Seeking': 2, 'Crucible of Worlds': 2, 'Oracle of Mul Daya': 2, Explore: 4 };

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
  for (const p of g.players) g.act(p.id, { type: 'stops', skip: false }); // play waits after a land, with nothing else to do
  return { g, a: g.players[0], b: g.players[1] };
}
const zone = (g, pid, z) => g.zones.byPlayer[pid][z];
const obj = (g, uid) => g.objects.get(uid);
const throwsGame = (fn, re) => assert.throws(fn, (e) => e instanceof GameError && (!re || re.test(e.message)));
function fetch(g, pid, name) {
  const has = zone(g, pid, 'hand').find((u) => obj(g, u).card === ref(name));
  if (has) return has;
  const lib = zone(g, pid, 'library');
  g.act(pid, { type: 'peek', n: lib.length });
  g.act(pid, { type: 'peekDone', hand: [lib.find((u) => obj(g, u).card === ref(name))] });
  return zone(g, pid, 'hand').at(-1);
}
const play = (g, pid, uid, extra = {}) => g.act(pid, { type: 'move', uid, to: 'battlefield', ...extra });

test('one land a turn from your hand; the next turn gives another', () => {
  const { g, a, b } = playing();
  play(g, a.id, fetch(g, a.id, 'Mountain'));
  assert.equal(a.landsPlayed, 1);
  const second = fetch(g, a.id, 'Forest');
  assert.deepEqual(g.stateFor(a.id).mana.castable[second][0], { face: 0, name: 'Forest', land: true, ok: true, now: false, late: 'once a turn, and you have played one' });
  throwsGame(() => play(g, a.id, second), /Lands are played once a turn, and you have played one/);
  assert.equal(obj(g, second).zone, 'hand');
  endTurn(g, a.id);
  endTurn(g, b.id);
  assert.equal(a.landsPlayed, 0);
  assert.equal(g.stateFor(a.id).mana.castable[second][0].now, true);
  play(g, a.id, second);
  assert.equal(obj(g, second), undefined); // it moved (a new object on the battlefield)
});

test('not on an opponent\'s turn, not in combat, not with a spell on the stack', () => {
  const { g, a, b } = playing();
  throwsGame(() => play(g, b.id, fetch(g, b.id, 'Forest')), /only on your own turn/);
  play(g, a.id, fetch(g, a.id, 'Mountain'), { anyway: true }); // (an extra drop, to have mana)
  g.act(a.id, { type: 'cast', targets: [g.players.find((x) => x.id !== a.id).id], uid: fetch(g, a.id, 'Lightning Bolt') });
  throwsGame(() => play(g, a.id, fetch(g, a.id, 'Forest')), /only while the stack is empty/);
  g.tick(g.priority.endsAt);
  g.act(a.id, { type: 'nextStep', to: 'beginCombat' });
  throwsGame(() => play(g, a.id, fetch(g, a.id, 'Forest')), /only in one of your main phases/);
});

test('"anyway" is an extra land drop: it counts, and the log says so', () => {
  const { g, a } = playing();
  play(g, a.id, fetch(g, a.id, 'Mountain'));
  play(g, a.id, fetch(g, a.id, 'Forest'), { anyway: true });
  assert.equal(a.landsPlayed, 2);
  assert.match(g.events.at(-1).text, /played Forest outside the usual land rule \(lands are played once a turn/);
});

test('a land put onto the battlefield by an effect is not a play: any time, and it does not count', () => {
  const { g, a, b } = playing();
  play(g, b.id, fetch(g, b.id, 'Forest'), { free: true });
  assert.equal(b.landsPlayed, 0);
  assert.match(g.events.at(-1).text, /put Forest onto the battlefield without playing it/);
  play(g, a.id, fetch(g, a.id, 'Mountain'));
  play(g, a.id, fetch(g, a.id, 'Forest'), { free: true });
  assert.equal(a.landsPlayed, 1);
  // from the graveyard (a return effect) is not a land play either
  const gy = fetch(g, a.id, 'Forest');
  g.act(a.id, { type: 'move', uid: gy, to: 'graveyard' });
  play(g, a.id, zone(g, a.id, 'graveyard').at(-1));
  assert.equal(a.landsPlayed, 1);
});

const permanent = (g, pid, name) => { g.act(pid, { type: 'move', uid: fetch(g, pid, name), to: 'battlefield', free: true }); return g.zones.battlefield.at(-1); };

test('Exploration and Azusa add land drops while they are on the battlefield', () => {
  const { g, a } = playing();
  const ex = permanent(g, a.id, 'Exploration');
  assert.equal(g.stateFor(a.id).players.find((p) => p.id === a.id).landsAllowed, 2);
  play(g, a.id, fetch(g, a.id, 'Mountain'));
  play(g, a.id, fetch(g, a.id, 'Forest'));
  throwsGame(() => play(g, a.id, fetch(g, a.id, 'Forest')), /Lands are played 2 times a turn, and you have played 2/);
  permanent(g, a.id, 'Azusa, Lost but Seeking');
  play(g, a.id, zone(g, a.id, 'hand').find((u) => obj(g, u).card === ref('Forest'))); // now 4 allowed
  assert.equal(a.landsPlayed, 3);
  g.act(a.id, { type: 'move', uid: ex, to: 'graveyard' });
  throwsGame(() => play(g, a.id, fetch(g, a.id, 'Mountain')), /3 times a turn, and you have played 3/);
});

test('Explore: one more land this turn, and a card; the extra drop ends with the turn', () => {
  const { g, a, b } = playing();
  play(g, a.id, fetch(g, a.id, 'Forest'));
  permanent(g, a.id, 'Forest');
  g.act(a.id, { type: 'cast', uid: fetch(g, a.id, 'Explore') });
  const hand = zone(g, a.id, 'hand').length;
  g.tick(g.priority.endsAt);
  assert.equal(zone(g, a.id, 'hand').length, hand + 1);
  assert.equal(a.extraLandsThisTurn, 1);
  assert.match(g.events.filter((e) => e.type === 'resolve').at(-1).text, /Explore resolved \(.* may play an additional land this turn, .* drew a card\)/);
  play(g, a.id, fetch(g, a.id, 'Mountain'));
  assert.equal(a.landsPlayed, 2);
  endTurn(g, a.id); endTurn(g, b.id);
  assert.equal(a.extraLandsThisTurn, 0);
  play(g, a.id, fetch(g, a.id, 'Mountain'));
  throwsGame(() => play(g, a.id, fetch(g, a.id, 'Forest')), /once a turn/);
});

test('Crucible of Worlds: lands from your graveyard, using your land drop', () => {
  const { g, a } = playing();
  const toGy = (name) => { g.act(a.id, { type: 'move', uid: fetch(g, a.id, name), to: 'graveyard' }); return zone(g, a.id, 'graveyard').at(-1); };
  const m = toGy('Mountain');
  throwsGame(() => play(g, a.id, m, { play: true }), /from your graveyard only when a card lets you \(Crucible of Worlds\)/);
  assert.deepEqual(g.stateFor(a.id).mana.landsElsewhere, {});
  permanent(g, a.id, 'Crucible of Worlds');
  assert.deepEqual(g.stateFor(a.id).mana.landsElsewhere[m], { now: true, late: null, from: 'graveyard', via: 'Crucible of Worlds' });
  play(g, a.id, m, { play: true });
  assert.equal(a.landsPlayed, 1);
  assert.match(g.events.find((e) => e.type === 'landPlay').text, /played Mountain from their graveyard/);
  const f = toGy('Forest');
  assert.equal(g.stateFor(a.id).mana.landsElsewhere[f].now, false);
  throwsGame(() => play(g, a.id, f, { play: true }), /once a turn/);
  // a nonland can't be "played" this way, and moving a land out of the graveyard without `play` is an effect
  const bolt = toGy('Lightning Bolt');
  throwsGame(() => play(g, a.id, bolt, { play: true }), /Only a land card/);
  play(g, a.id, f);
  assert.equal(a.landsPlayed, 1);
});

test('Oracle of Mul Daya: the top card is revealed to everyone, and a land there can be played', () => {
  const { g, a, b } = playing();
  const oracle = permanent(g, a.id, 'Oracle of Mul Daya');
  // put a Forest on top (look at the library, then put the Forest back on top)
  const lib = zone(g, a.id, 'library');
  g.act(a.id, { type: 'peek', n: lib.length });
  const forest = lib.find((u) => obj(g, u).card === ref('Forest'));
  const mountain = lib.find((u) => obj(g, u).card === ref('Mountain'));
  g.act(a.id, { type: 'peekDone', top: [forest, mountain] });
  const top = zone(g, a.id, 'library')[0];
  assert.equal(obj(g, top).card, ref('Forest'));
  const seen = g.stateFor(b.id);
  assert.deepEqual(seen.zones.byPlayer[a.id].libraryTop, [top]);
  assert.equal(seen.objects[top].card, ref('Forest'));
  assert.equal(g.stateFor(a.id).players.find((p) => p.id === a.id).landsAllowed, 2);
  assert.equal(g.stateFor(a.id).mana.landsElsewhere[top].from, 'libraryTop');
  play(g, a.id, top, { play: true });
  assert.equal(a.landsPlayed, 1);
  // the Mountain is on top now, revealed; a land below the top is not playable
  const next = zone(g, a.id, 'library')[0];
  assert.equal(obj(g, next).card, ref('Mountain'));
  assert.deepEqual(g.stateFor(b.id).zones.byPlayer[a.id].libraryTop, [next]);
  g.act(a.id, { type: 'peek', n: 2 });
  throwsGame(() => play(g, a.id, zone(g, a.id, 'library')[1], { play: true, anyway: false }), /top of your library only|Only a land/);
  g.act(a.id, { type: 'peekDone' });
  g.act(a.id, { type: 'move', uid: oracle, to: 'graveyard' });
  assert.deepEqual(g.stateFor(b.id).zones.byPlayer[a.id].libraryTop, []);
});

test('"anyway" plays a land from exile for an unscripted effect; it counts and is logged', () => {
  const { g, a } = playing();
  g.act(a.id, { type: 'move', uid: fetch(g, a.id, 'Mountain'), to: 'exile' });
  const m = g.zones.exile.at(-1);
  throwsGame(() => play(g, a.id, m, { play: true }), /from exile only when a card lets you/);
  play(g, a.id, m, { play: true, anyway: true });
  assert.equal(a.landsPlayed, 1);
  assert.match(g.events.at(-1).text, /played Mountain outside the usual land rule/);
});
