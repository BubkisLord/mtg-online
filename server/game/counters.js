// Putting counters on a permanent, the one place it happens: replacement effects that change how many
// ("Hardened Scales": that many plus one; "twice that many") apply here, and a `countersPut` event is
// recorded for "Whenever you put one or more +1/+1 counters on …" triggers.
import { allStatics } from './layers.js';
import { matches } from './targets-filter.js';
import { moreOnYou } from './effects-widen13.js';

// A static `{ counterMore: { kind, plus?: n, double?: true }, filter }` (its controller's permanents
// that match `filter`). The affected permanent's controller picks the order; the best for them is
// every "plus" first, then every "twice".
export function countersAfterReplacements(game, o, kind, n, by = o.controller) {
  if (!(n > 0)) return n;
  if (kind === '-1/-1' && allStatics(game).some((st) => st.noMinusCounters && st.controller === o.controller && matches(game, 'creature', o, { controller: o.controller }))) return 0; // Darksteel Angel
  const mods = allStatics(game).filter((st) => st.counterMore && (!st.counterMore.kind || st.counterMore.kind === kind)
    && (st.counterMore.byYou ? st.controller === by : st.controller === o.controller) && matches(game, st.filter, o, { source: st.source, controller: st.controller }));
  for (const st of mods) n += st.counterMore.plus || 0;
  for (const st of mods) if (st.counterMore.double) n *= 2;
  return monstrous(game, by, n);
}

// Counters player `by` puts on a player (poison, energy, experience): "If you would put one or more counters on a permanent or player, put
// twice that many" (Innkeeper's Talent). -> how many
// `on`: the player they go on ("or on yourself … that many plus one", Lae'zel). Each call is counters being put, so "whenever you put one or
// more counters on a … player" hears of it here (All Will Be One); loyalty paid for and lore come this way too
// `own`: they go on a permanent (loyalty paid for)
export function playerCountersAfter(game, by, n, on = null, own = false) {
  if (!(n > 0)) return n;
  const mine = allStatics(game).filter((st) => st.counterMore?.byYou && st.controller === by);
  for (const st of mine) if (st.counterMore.onYou && on === by) n += st.counterMore.plus || 0;
  if (on && !own) n += moreOnYou(game, on); // Winding Constrictor
  for (const st of mine) if (st.counterMore.double) n *= 2;
  n = monstrous(game, by, n);
  if (n > 0) (game.trig ||= []).push({ type: 'otherCounters', by, pid: on, n });
  return n;
}
// Vorinclex, Monstrous Raider: twice the counters you put, half (rounded down) the ones an opponent puts
const monstrous = (game, by, n) => allStatics(game).filter((st) => st.countersYoursTheirs).sort((a, b) => (b.controller === by) - (a.controller === by)).reduce((k, st) => (st.controller === by ? k * 2 : Math.floor(k / 2)), n);

// Put n counters of `kind` on o, put there by player `by`. Returns how many were put.
export function putCounters(game, o, kind, n, by, { replace = true, quiet = false } = {}) {
  if (!o || !(n > 0)) return 0;
  if (replace) n = countersAfterReplacements(game, o, kind, n, by ?? o.controller);
  if (!(n > 0)) return 0;
  o.counters[kind] = (o.counters[kind] || 0) + n;
  if (!quiet) (game.trig ||= []).push({ type: 'countersPut', uid: o.uid, controller: o.controller, kind, n, total: o.counters[kind], by: by ?? o.controller });
  return n;
}
