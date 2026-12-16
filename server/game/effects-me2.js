// Effects for the last Middle-earth precon cards (scripts-me2.js).
import { EFFECTS, who } from './effects.js';

export const ME2_EFFECTS = {
  // The Black Gate: "Choose a player with the most life or tied for most life. Target creature can't be
  // blocked by creatures that player controls this turn." (combat.js cantBlock reads temp.unblockableBy)
  unblockableByMostLife(game, ctx) {
    const o = game.objects.get(ctx.targets?.[0]);
    if (!o || o.zone !== 'battlefield') return null;
    const live = game.players.filter((p) => !p.lost);
    const top = Math.max(...live.map((p) => p.life));
    const tied = live.filter((p) => p.life === top);
    const p = tied.find((x) => x.id !== ctx.controller) || tied[0]; // an opponent when one is tied for the most
    o.temp = { ...o.temp, unblockableBy: [...(o.temp?.unblockableBy || []), p.id] };
    return `${game.cardName(o)} can't be blocked by ${p.name}'s creatures this turn`;
  },
};
