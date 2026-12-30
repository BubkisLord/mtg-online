// Putting counters on a permanent, the one place it happens: replacement effects that change how many
// ("Hardened Scales": that many plus one; "twice that many") apply here, and a `countersPut` event is
// recorded for "Whenever you put one or more +1/+1 counters on …" triggers.
import { allStatics } from './layers.js';
import { matches } from './targets-filter.js';

// A static `{ counterMore: { kind, plus?: n, double?: true }, filter }` (its controller's permanents
// that match `filter`). The affected permanent's controller picks the order; the best for them is
// every "plus" first, then every "twice".
export function countersAfterReplacements(game, o, kind, n, by = o.controller) {
  if (!(n > 0)) return n;
  const mods = allStatics(game).filter((st) => st.counterMore && (!st.counterMore.kind || st.counterMore.kind === kind)
    && (st.counterMore.byYou ? st.controller === by : st.controller === o.controller) && matches(game, st.filter, o, { source: st.source, controller: st.controller }));
  for (const st of mods) n += st.counterMore.plus || 0;
  for (const st of mods) if (st.counterMore.double) n *= 2;
  return n;
}

// Counters player `by` puts on a player (poison, energy, experience): "If you would put one or more counters on a permanent or player, put
// twice that many" (Innkeeper's Talent). -> how many
export const playerCountersAfter = (game, by, n) => allStatics(game).reduce((k, st) => (st.counterMore?.byYou && st.counterMore.double && st.controller === by ? k * 2 : k), n);

// Put n counters of `kind` on o, put there by player `by`. Returns how many were put.
export function putCounters(game, o, kind, n, by, { replace = true, quiet = false } = {}) {
  if (!o || !(n > 0)) return 0;
  if (replace) n = countersAfterReplacements(game, o, kind, n, by ?? o.controller);
  o.counters[kind] = (o.counters[kind] || 0) + n;
  if (!quiet) (game.trig ||= []).push({ type: 'countersPut', uid: o.uid, controller: o.controller, kind, n, total: o.counters[kind], by: by ?? o.controller });
  return n;
}
