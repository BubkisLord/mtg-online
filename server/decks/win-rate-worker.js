// Plays win-rate games (win-rate.js) in a worker thread: whole games between two bots (game/bot.js), one
// message per game. It has a thread to itself because it takes over the clock and the random source, which
// the server's own games share.
//   in:  { game }  (1, 2, 3…)
//   out: { alive: true } now and then, and { game, first, winner, draw, turns, reason, refused, problem, log? }
//   first, winner: 0 or 1 (which deck); problem: { kind: 'crash' | 'stalled', message, stack? } when it didn't finish
import { parentPort, workerData } from 'node:worker_threads';
import { Game, GameError } from '../game/engine.js';
import { decide } from '../game/bot.js';
import { outReason } from '../game/feats.js';
import { midResolution } from '../game/stack.js';
import { makeRng, seedRandom, tapRandom } from '../game/util.js';
import { lossReasons } from '../game/view.js';
import { CardDB } from '../scryfall/cards.js';

const { cards, decks, mode, level, seed, sandbox, keepLog } = workerData;
const db = new CardDB({ cards });
const MAX_STEPS = 20000;

// The game's clock: it moves only when a bot acts (about as long as the server lets it take) or a window runs out.
let now = 0;
Date.now = () => now;
// Card ids come from the OS's secure source even in a seeded game (engine.js newUid): whole numbers, where every other draw is a fraction.
let ids = null;
tapRandom((fn) => { const v = fn(); return Number.isInteger(v) ? Math.floor(ids() * 2 ** 24) : v; });

function play(n) {
  const base = (seed * 7919 + n) >>> 0;
  const rng = makeRng(base ^ 0x5bd1e995);
  ids = makeRng(base ^ 0x2f6b1d3c);
  now = Date.UTC(2026, 0, 1);
  seedRandom(base);
  const g = new Game('WINS', { db });
  g.setOption('mode', mode);
  g.setOption('sandbox', sandbox);
  const seats = decks.map((deck, i) => {
    const p = g.addPlayer(deck.name, { bot: true });
    if (g.hostId === p.id) g.hostId = `deck${i}`;
    p.id = `deck${i}`; // the bot's dice are rolled from it
    p.name = deck.name; // whole, for the log
    p.botLevel = level;
    g.chooseDeck(p.id, deck); g.setReady(p.id, true);
    return p.id;
  });
  const first = (n - 1) % 2; // odd games: the first deck starts
  const out = { game: n, first, winner: null, draw: false, turns: 0, reason: null, refused: [], problem: null };
  const log = [];
  let seq = 0;
  const listen = () => { if (keepLog) for (const e of g.events) if (e.seq > seq && e.text) log.push(e.text); seq = g.eventSeq; };
  try {
    g.start({ [seats[0]]: decks[0], [seats[1]]: decks[1] }, { first: seats[first] });
    for (let steps = 1; g.phase !== 'ended' && !out.draw; steps++) {
      if (steps > MAX_STEPS) { out.problem = { kind: 'stalled', message: `no end after ${MAX_STEPS} steps` }; break; }
      if (steps % 500 === 0) parentPort.postMessage({ alive: true });
      if (!step(g, rng, out)) { out.problem = { kind: 'stalled', message: `nobody can act (turn ${g.turn?.number ?? 0}, ${g.turn?.step || g.phase})` }; break; }
      listen();
    }
  } catch (e) {
    out.problem = { kind: 'crash', message: `${e.message} (turn ${g.turn?.number ?? 0}, ${g.turn?.step || g.phase})`, stack: e.stack };
  }
  listen();
  out.turns = g.turn?.number || 0;
  if (g.phase === 'ended') {
    if (g.winner) out.winner = seats.indexOf(g.winner); else out.draw = true;
    const loser = g.players.find((p) => p.id !== g.winner);
    out.reason = outReason(loser);
  }
  if (keepLog) out.log = log;
  return out;
}

// One action, or the window running out. Returns whether anything happened.
function step(g, rng, out) {
  // With the sandbox on the table only suggests a loss: take it at once, together if it happened together, as the rules do.
  if (g.options.sandbox && g.phase === 'playing' && !midResolution(g)) {
    const dead = g.players.filter((p) => lossReasons(g, p).length);
    if (dead.length === g.players.length) { out.draw = true; out.reason = lossReasons(g, dead[0])[0]; return true; }
    if (dead.length) { g.act(dead[0].id, { type: 'concede' }); return true; }
  }
  for (const p of g.players) {
    const a = decide(g, p.id, rng);
    if (!a) continue;
    now += g.priority || g.choices?.length ? 60 : 600;
    try { g.act(p.id, a); return true; } catch (e) {
      if (!(e instanceof GameError)) throw e;
      out.refused.push(`turn ${g.turn?.number ?? 0}, ${g.turn?.step || g.phase}: ${p.name} tried ${a.type} and was refused: ${e.message}`);
      // The plain ways on, as the server's bots do (index.js botStep).
      for (const type of ['pass', 'nextStep']) {
        if (type === a.type) continue;
        try { g.act(p.id, { type }); return true; } catch (e2) { if (!(e2 instanceof GameError)) throw e2; }
      }
      return false;
    }
  }
  if (!g.priority) return false;
  now = Math.max(now, g.priority.endsAt);
  return g.tick(now);
}

parentPort.on('message', ({ game }) => parentPort.postMessage(play(game)));
