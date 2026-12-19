// Triggered abilities added by card automation lane B (Dec 2026), the engine side of
// cards/drafter-triggers.js: more events a trigger can watch, and more intervening "if" conditions.
// collectNow (triggers.js) calls moreTriggers with its helpers; checkObjectIf calls checkMore.
import { characteristics } from './layers.js';

// ev: the event being looked at. h: triggers.js's helpers for this event:
//   each(on, fn)          every permanent's (and emblem's) trigger `on` whose fn(holder, t) holds
//   watchers(on, x)       triggers with `who` that watch the object x
//   add(src, card, controller, t, event)
//   own(t, x)             a trigger of x about x itself (no `who`, or `orSelf`)
//   triggersOf(game, o)
export function moreTriggers(game, ev, h) {
  // "Whenever ~ is dealt damage" (Enrage), "Whenever a Dinosaur you control is dealt damage", "Whenever
  // equipped creature is dealt damage": one event per creature per damage event, n = how much
  if (ev.type === 'dealtDamage') {
    // a creature the damage killed has already left (state-based actions come first): as it last was
    const live = game.objects.get(ev.uid);
    const o = live?.zone === 'battlefield' ? live : game.leftNow?.get(ev.uid)?.snap;
    if (o) {
      for (const t of h.triggersOf(game, o)) if (t.on === 'dealtDamage' && h.own(t, o)) h.add(o.uid, o.card, o.controller, t, { ...ev, subject: o.uid });
      h.watchers('dealtDamage', o);
    }
  }
  if (ev.type === 'discards') h.each('opponentDiscards', (x) => x.controller !== ev.pid && ev.n > 0);
  if (ev.type === 'step') h.each('yourPostcombatMain', (x) => ev.step === 'main2' && x.controller === ev.active);
}

// An object condition this lane added, or undefined when it isn't one.
export function checkMore(game, c, ctx) {
  // "if it had a +1/+1 counter on it" (a dies trigger: the creature as it last was)
  if (c.eventHadCounter) return ((ctx.event?.snap?.counters || ctx.event?.counters || {})[c.eventHadCounter] || 0) > 0;
  // "if its power was 3 or greater" (as it last was)
  if (c.eventPowerAtLeast != null) { const s = ctx.event?.snap; return !!s && (characteristics(game, s).power ?? 0) >= c.eventPowerAtLeast; }
  // "if mana from a Treasure was spent to cast it" (its own enters trigger: zones.js carries the mark from the stack)
  if (c.selfTreasureMana) return !!game.objects.get(ctx.source)?.treasureMana;
  // "Whenever you cast a spell from anywhere other than your hand"
  if (c.eventNotFrom) return ctx.event?.from != null && ctx.event.from !== c.eventNotFrom;
  // Pack tactics: "if you attacked with creatures with total power 6 or greater this combat"
  if (c.attackPowerAtLeast != null) {
    const total = game.zones.battlefield.map((u) => game.objects.get(u)).filter((o) => o && o.controller === ctx.controller && (o.attacking != null || o.attackPerm != null)).reduce((n, o) => n + Math.max(0, characteristics(game, o).power || 0), 0);
    return total >= c.attackPowerAtLeast;
  }
  return undefined;
}
