// The M2 gate (DESIGN.md Roadmap): "Vanilla creatures and Counterspell run alone". Two 60-card decks
// of vanilla creatures, basic lands and Counterspell play whole games between two rules-only players
// (test/driver.js), who act only on what their own view shows and send only what the table UI sends.
// Every intent must be accepted, nothing may be left to the table, and every game must end.
import './seed.js';
import { SEED } from './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Game } from '../server/game/engine.js';
import { mulberry } from '../server/game/util.js';
import { fixtureDb, deckOf, GATE_DECKS } from './helpers.js';
import { playGame } from './driver.js';
import { SCRIPTS } from '../server/cards/scripts.js';

const db = fixtureDb();
const GAMES = Number(process.env.GATE_GAMES || 30);

function newGame() {
  const g = new Game('GATE', { db });
  const byPid = {};
  Object.entries(GATE_DECKS).forEach(([name, counts], i) => {
    const p = g.addPlayer(`P${i}`, { account: `p${i}` });
    const d = deckOf(db, name, counts);
    g.chooseDeck(p.id, d); g.setReady(p.id, true);
    byPid[p.id] = d;
  });
  g.start(byPid);
  return g;
}

test('the gate decks are legal 60-card decks of cards that run alone', () => {
  assert.equal(Object.keys(GATE_DECKS).length, 2);
  for (const [name, counts] of Object.entries(GATE_DECKS)) {
    assert.equal(Object.values(counts).reduce((a, b) => a + b, 0), 60, name);
    for (const [card, n] of Object.entries(counts)) {
      const c = db.named(card);
      assert.ok(c, `${name}: ${card} is in the card data`);
      if (!/^Basic Land/.test(c.type)) assert.ok(n <= 4, `${name}: ${card}`);
      // vanilla (or keyword-only, like Flying) creatures, basic lands, or a scripted card
      assert.ok(/Basic Land|Creature/.test(c.type) && !/[.:]/.test((c.text || '').replace(/\([^)]*\)/g, '')) || SCRIPTS[card]?.status === 'full', `${name}: ${card} runs alone`);
    }
  }
});

test(`gate: ${GAMES} whole games of vanilla creatures and Counterspell run alone`, () => {
  let state = SEED ^ 0x5eed;
  const rng = () => { const [v, s] = mulberry(state); state = s; return v; };
  const totals = { games: 0, turns: 0, discards: 0, countered: 0, counterWars: 0, dies: 0, combatWins: 0, deckouts: 0, ticks: 0 };
  for (let i = 0; i < GAMES; i++) {
    const g = newGame();
    const { ticks } = playGame(g, { rng });
    assert.equal(g.phase, 'ended');
    assert.ok(g.winner, `game ${i}: no winner`);
    const texts = g.events.map((e) => e.text || '');
    // nothing left to the table, no sandbox shortcuts
    assert.deepEqual(texts.filter((t) => /by hand|without paying|without playing|outside (its timing|the usual)/.test(t)), [], `game ${i}`);
    assert.equal(g.events.some((e) => ['free', 'extraLand'].includes(e.type)), false);
    totals.games++;
    totals.turns += g.turn.number;
    totals.ticks += ticks;
    totals.countered += g.events.filter((e) => e.type === 'countered').length;
    totals.counterWars += g.events.filter((e) => e.type === 'countered' && /Counterspell was countered/.test(e.text)).length;
    totals.discards += g.events.filter((e) => e.type === 'discard').length;
    totals.dies += g.events.filter((e) => e.type === 'dies').length;
    const loser = g.players.find((p) => p.lost);
    if (loser.life <= 0) totals.combatWins++; else totals.deckouts++;
  }
  console.log(`# gate: ${JSON.stringify(totals)}`);
  // The games must actually exercise the rules being gated.
  assert.ok(totals.countered > 0, 'some spell was countered');
  assert.ok(totals.dies > 0, 'some creature died in combat');
  assert.ok(totals.combatWins > 0, 'some game was won by combat damage');
  assert.ok(totals.ticks > 0, 'some window ran out on the clock');
});
