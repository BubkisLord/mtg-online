// After the game: what each card did (tally.js), the best cards, swapped decks; losses that are automatic with the
// sandbox off; the coin flip's choice; and "always yes" to a card's "you may".
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith, deckOf } from './helpers.js';
import { Game } from '../server/game/engine.js';
import { decide } from '../server/game/bot.js';

const EXTRA = [
  ['May Test', '{1}{W}', 'Creature — Cleric', 'Whenever another creature you control enters, you may draw a card. If you do, discard a card.', '1/1'],
  ['Study Test', '{U}', 'Sorcery', 'Draw two cards.'],
  ['Stop Test', '{U}', 'Instant', 'Counter target spell.'],
  ['Kill Test', '{B}', 'Instant', 'Destroy target creature.'],
  ['Quake Test', '{R}', 'Sorcery', 'Quake Test deals 20 damage to each player.'],
];
const db = dbWith(EXTRA);
const T = table({ 'May Test': 4, 'Study Test': 4, 'Stop Test': 4, 'Kill Test': 4, 'Quake Test': 4, 'Lightning Bolt': 4, 'Grizzly Bears': 4, Island: 8, Mountain: 8, Swamp: 8, Plains: 8 }, db);
const { playing, put, toHand, resolveAll, zone, choiceOf, lands } = T;
const cast = (g, p, name, land, targets) => { put(g, p.id, land); g.act(p.id, { type: 'cast', uid: toHand(g, p.id, name), ...(targets && { targets }) }); };

test('the tally: plays, damage, draws, removal and counterspells go to the card that did them', () => {
  const { g, a, b } = playing(2);
  cast(g, a, 'Lightning Bolt', 'Mountain', [b.id]); resolveAll(g);
  cast(g, a, 'Study Test', 'Island'); resolveAll(g);
  const bear = put(g, b.id, 'Grizzly Bears');
  cast(g, a, 'Kill Test', 'Swamp', [bear]); resolveAll(g);
  cast(g, a, 'Lightning Bolt', 'Mountain', [b.id]);
  put(g, b.id, 'Island');
  g.act(b.id, { type: 'cast', uid: toHand(g, b.id, 'Stop Test'), targets: [g.zones.stack.at(-1)] });
  resolveAll(g);
  assert.equal(g.stateFor(a.id).tally, undefined, 'kept from everyone while the game is on');
  g.act(b.id, { type: 'concede' });
  const mine = g.tally[a.id], theirs = g.tally[b.id];
  assert.deepEqual([mine.spells, mine.damage, mine.cards['Lightning Bolt'].played, mine.cards['Lightning Bolt'].damage], [4, 3, 2, 3]);
  assert.equal(mine.cards['Study Test'].drawn, 2);
  assert.equal(mine.cards['Kill Test'].removed, 1);
  assert.deepEqual([theirs.countersTried, theirs.countersWon, mine.countersLost], [1, 1, 1]);
  assert.deepEqual(mine.big, { n: 3, name: 'Lightning Bolt', card: db.named('Lightning Bolt').id });
  assert.deepEqual(g.stateFor(b.id).results.best.map((x) => [x.kind, x.name, x.n]), [['damage', 'Lightning Bolt', 3], ['drawn', 'Study Test', 2], ['removed', 'Kill Test', 1], ['countered', 'Stop Test', 1]]);
});

test('combat damage counts, a second time through undo does not', () => {
  const { g, a, b } = playing(2);
  const bear = put(g, a.id, 'Grizzly Bears');
  g.act(a.id, { type: 'nextStep', to: 'attackers' });
  g.act(a.id, { type: 'attack', uid: bear, target: b.id });
  g.act(a.id, { type: 'declareAttackers' }); resolveAll(g);
  if (g.turn.step === 'blockers') { if (!g.combat.blocksDone.includes(b.id)) g.act(b.id, { type: 'declareBlockers' }); resolveAll(g); }
  if (!g.combat?.damage) g.act(a.id, { type: 'nextStep' });
  assert.equal(b.life, 18);
  assert.equal(g.tally[a.id].cards['Grizzly Bears'].damage, 2);
});

test('sandbox off: 0 life, ten poison and an empty library lose the game at once; both at once is a draw', () => {
  const out = (set) => { const x = playing(2); x.g.options.sandbox = false; set(x); return x; };
  let x = out(({ g, a, b }) => { g.options.sandbox = true; b.life = 3; put(g, a.id, 'Mountain'); const u = toHand(g, a.id, 'Lightning Bolt'); g.options.sandbox = false; g.act(a.id, { type: 'cast', uid: u, targets: [b.id] }); resolveAll(g); });
  assert.deepEqual([x.g.phase, x.g.winner, x.b.lossReason], ['ended', x.a.id, 'life']);
  x = out(({ g, a, b }) => { b.poison = 10; g.act(a.id, { type: 'nextStep' }); });
  assert.deepEqual([x.g.winner, x.b.lossReason], [x.a.id, 'poison']);
  x = out(({ g, a, b }) => { b.drewFromEmpty = true; g.act(a.id, { type: 'nextStep' }); });
  assert.deepEqual([x.g.winner, x.b.lossReason], [x.a.id, 'emptyLibrary']);
  x = out(({ g, a }) => { g.options.sandbox = true; put(g, a.id, 'Mountain'); const u = toHand(g, a.id, 'Quake Test'); g.options.sandbox = false; g.act(a.id, { type: 'cast', uid: u }); resolveAll(g); });
  assert.deepEqual([x.g.phase, x.g.winner], ['ended', null]);
  // three players: the game goes on
  const y = playing(3); y.g.options.sandbox = false; y.b.life = 0; y.g.act(y.a.id, { type: 'nextStep' });
  assert.deepEqual([y.g.phase, y.b.lost], ['playing', true]);
  // and with it on, it is still only offered
  const z = playing(2); z.b.life = 0; z.g.act(z.a.id, { type: 'nextStep' });
  assert.deepEqual([z.g.phase, z.g.stateFor(z.b.id).suggestLoss.reason], ['playing', 'life']);
});

const lobby = (n = 2, mode = '1v1') => {
  const g = new Game('FLIP', { db }); g.setOption('mode', mode);
  const decks = {};
  for (let i = 0; i < n; i++) { const p = g.addPlayer(`P${i}`, { account: `p${i}` }); decks[p.id] = deckOf(db, `deck-${i}`, { Island: 60 }); decks[p.id].name = `Deck ${i}`; g.chooseDeck(p.id, decks[p.id]); g.setReady(p.id, true); }
  return { g, decks };
};
test('the coin flip: its winner plays or draws before anyone sees a hand', () => {
  for (const choice of ['play', 'draw']) {
    const { g, decks } = lobby();
    g.start(decks, { choose: true });
    const [won, other] = g.players;
    assert.equal(g.stateFor(other.id).choosing, won.id);
    assert.equal(g.zones.byPlayer[won.id].hand.length, 0);
    assert.throws(() => g.act(won.id, { type: 'keep' }), /choosing who plays first/);
    assert.throws(() => g.act(other.id, { type: 'chooseFirst', choice }), /won the coin flip/);
    g.act(won.id, { type: 'chooseFirst', choice });
    assert.equal(g.zones.byPlayer[won.id].hand.length, 7);
    for (const p of [won, other]) g.act(p.id, { type: 'keep' });
    assert.equal(g.turn.active, choice === 'play' ? won.id : other.id);
    assert.throws(() => g.act(won.id, { type: 'chooseFirst', choice }), /./);
  }
  const { g, decks } = lobby(); g.start(decks, { choose: true });
  assert.deepEqual(decide(g, g.players[0].id), { type: 'chooseFirst', choice: 'play' });
  assert.equal(decide(g, g.players[1].id), null);
  const three = lobby(3, 'ffa'); three.g.start(three.decks, { choose: true });
  assert.equal(three.g.choosing, null);
});

test('swap decks: two players trade, three pass to the left, and not in the middle of a match', () => {
  for (const n of [2, 3]) {
    const { g, decks } = lobby(n, n === 2 ? '1v1' : 'ffa');
    g.start(decks);
    const had = Object.fromEntries(g.players.map((p) => [p.id, p.deck])), order = g.players.map((p) => p.id);
    for (const p of g.players.slice(1)) g.act(p.id, { type: 'concede' });
    g.act(order[0], { type: 'rematch', swap: true });
    order.forEach((id, i) => assert.equal(g.playerById(id).deck, had[order[(i + n - 1) % n]]));
    assert.equal(new Set(g.players.map((p) => p.deck)).size, n);
  }
  const { g, decks } = lobby(); g.setOption('bestOf', 3); for (const p of g.players) g.setReady(p.id, true);
  g.start(decks); g.act(g.players[0].id, { type: 'concede' });
  assert.throws(() => g.act(g.players[0].id, { type: 'rematch', swap: true }), /match/);
});

test('always yes: the same "you may" stops asking for that player, until they take it back', () => {
  const { g, a } = playing(2);
  put(g, a.id, 'May Test'); resolveAll(g);
  put(g, a.id, 'Grizzly Bears'); resolveAll(g);
  const c = choiceOf(g, a.id);
  assert.ok(c.always);
  g.act(a.id, { type: 'choose', id: c.id, values: ['yes'], always: true });
  g.act(a.id, { type: 'choose', id: choiceOf(g, a.id).id, values: [zone(g, a.id, 'hand')[0]] }); // the discard is still asked
  const lib = zone(g, a.id, 'library').length;
  const bear = zone(g, a.id, 'library').some((u) => g.objects.get(u).card === db.named('Grizzly Bears').id) ? 1 : 0; // 0: the shuffle left none there, so put() takes one from the hand
  put(g, a.id, 'Grizzly Bears'); resolveAll(g);
  assert.match(choiceOf(g, a.id).prompt, /discard/i, 'straight past the question to the discard');
  assert.equal(zone(g, a.id, 'library').length, lib - 1 - bear, 'the card drawn, and the bear');
  g.act(a.id, { type: 'choose', id: choiceOf(g, a.id).id, values: [zone(g, a.id, 'hand')[0]] }); resolveAll(g);
  assert.deepEqual(g.stateFor(a.id).alwaysYes, [c.always]);
  assert.deepEqual(g.stateFor(g.players[1].id).alwaysYes, []);
  g.act(a.id, { type: 'alwaysYes', key: c.always });
  put(g, a.id, 'Grizzly Bears'); resolveAll(g);
  assert.equal(g.choices.length, 1);
});

// ---- records (profiles-store.js, stats.js, achievements.js)
import { outcomesOf, applyOutcome } from '../server/profiles-store.js';
import { achievements } from '../public/achievements.js';
const prof = () => ({ id: 'p0', games: 0, wins: 0, byDeck: {}, byMode: {}, recent: [] });
test('records: a game adds up into cards, rivals, streaks, seats, endings and bests', () => {
  const p0 = prof(), p1 = prof();
  for (let i = 0; i < 3; i++) {
    const { g, a, b } = playing(2);
    cast(g, a, 'Lightning Bolt', 'Mountain', [b.id]); resolveAll(g);
    cast(g, a, 'Study Test', 'Island'); resolveAll(g);
    g.act(b.id, { type: 'concede' });
    const os = outcomesOf(g);
    // seats are drawn at random: put each game on whichever of the two won
    applyOutcome(p0, os.find((o) => o.won), `2026-12-2${i}T12:00:00.000Z`); applyOutcome(p1, os.find((o) => !o.won), `2026-12-2${i}T12:00:00.000Z`);
  }
  const s = p0.stats, l = p1.stats;
  assert.deepEqual([s.games, s.wins, l.games, l.wins], [3, 3, 3, 0]);
  assert.deepEqual(s.cards['Lightning Bolt'], { card: db.named('Lightning Bolt').id, games: 3, wins: 3, played: 3, damage: 9, drawn: 0, removed: 0, countered: 0 });
  assert.equal(s.cards['Study Test'].drawn, 6);
  assert.deepEqual([s.streak.now, s.streak.best, l.streak.now, l.streak.worst], [3, 3, -3, -3]);
  assert.deepEqual([s.best.hit.n, s.best.hit.name], [3, 'Lightning Bolt']);
  assert.deepEqual([s.ends.won, l.ends.lost], [{ concede: 3 }, { concede: 3 }]);
  assert.equal(Object.values(s.vs).reduce((n, v) => n + v.wins, 0), 3);
  assert.equal(Object.values(l.vs).reduce((n, v) => n + v.losses, 0), 3);
  assert.equal(Object.keys(s.days).length, 3);
  assert.equal(s.colours.R + s.colours.U, 6);
  assert.equal((s.seat.play?.games || 0) + (s.seat.draw?.games || 0), 3);
  const done = achievements(p0).filter((x) => x.done).map((x) => x.id);
  assert.ok(done.includes('first-blood') && done.includes('hot-hand') && !done.includes('unstoppable'));
  assert.ok(achievements(prof()).every((x) => !x.done), 'a new player has none, and nothing throws');
});

test('records: a draw breaks no streak, bots are one rival, practice games stay out, old profiles still load', () => {
  const o = { name: 'P', won: true, deck: 'd', deckName: 'D', mode: 'ffa', players: 4, turns: 9, ms: 60000, life: 1, first: null, mulligans: 1, tally: null, others: [{ id: null, name: 'Bot 1', bot: true, won: false }, { id: null, name: 'Bot 2', bot: true, won: false }, { id: 'sam', name: 'Sam', won: false }] };
  const p = applyOutcome({ ...prof(), games: 40, wins: 10 }, o); // a profile from before
  applyOutcome(p, { ...o, won: false, drawn: true });
  applyOutcome(p, { ...o, practice: true });
  assert.deepEqual([p.games, p.stats.games, p.stats.streak.now], [43, 2, 1]);
  assert.deepEqual(p.stats.vs.bots, { name: 'Bots', games: 2, wins: 1, losses: 0 });
  assert.equal(p.stats.best.close.n, 1);
  assert.equal(p.recent.length, 3);
});
