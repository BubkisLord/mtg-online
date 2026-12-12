// The whole-game test driver: plays the bot (server/game/bot.js) for every seat until the game ends.
// Every intent must be accepted; a window nobody acts in runs out on the server's clock (tick).
import { decide as botDecide } from '../server/game/bot.js';

// In a window the bot passes; here it lets the timer run out now and then instead (both ways must work).
export function decide(game, pid, rng = Math.random) {
  const a = botDecide(game, pid, rng);
  return a?.type === 'pass' && rng() >= 0.7 ? null : a;
}

// Returns counts for the caller's checks.
export function playGame(game, { rng = Math.random, maxActions = 20000, onAction = null } = {}) {
  let actions = 0, ticks = 0;
  while (game.phase !== 'ended') {
    if (actions + ticks > maxActions) throw new Error(`No end after ${maxActions} steps (turn ${game.turn?.number})`);
    let acted = false;
    for (const p of game.players) {
      const a = decide(game, p.id, rng);
      if (!a) continue;
      try { game.act(p.id, a); } catch (e) {
        throw new Error(`Refused ${JSON.stringify(a)} from ${p.name} on turn ${game.turn?.number}, step ${game.turn?.step}: ${e.message}`);
      }
      onAction?.(p, a);
      actions++; acted = true;
      break;
    }
    if (acted) continue;
    if (!game.priority) throw new Error(`Stalled: nobody can act on turn ${game.turn?.number}, step ${game.turn?.step}`);
    game.tick(game.priority.endsAt);
    ticks++;
  }
  return { actions, ticks };
}
