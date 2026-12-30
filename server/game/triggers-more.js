// Triggered abilities added by card automation lane B (Dec 2026), the engine side of
// cards/drafter-triggers.js: more events a trigger can watch, and more intervening "if" conditions.
// collectNow (triggers.js) calls moreTriggers with its helpers; checkObjectIf calls checkMore.
import { characteristics } from './layers.js';

// An Aura with "Enchant player" (a Curse) enters enchanting a player: it stays on its controller's side of
// the table, marked with the player it enchants (o.enchantedPlayer) and a note the table shows on the card.
export function enchantPlayer(game, o, pid) {
  o.enchantedPlayer = pid;
  o.note = `Enchanting ${game.playerName(pid)}`;
}
// the Curses on the battlefield that enchant `pid`
const cursesOn = (game, pid) => game.zones.battlefield.map((u) => game.objects.get(u)).filter((o) => o && o.enchantedPlayer === pid);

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
      const now = game.turn?.number ?? 0;
      o.hurtTimes = { turn: now, n: (o.hurtTimes?.turn === now ? o.hurtTimes.n : 0) + 1 }; // firstEachTurn: "for the first time each turn" (Hercules)
      for (const t of h.triggersOf(game, o)) if (t.on === 'dealtDamage' && h.own(t, o) && (!t.firstEachTurn || o.hurtTimes.n === 1)) h.add(o.uid, o.card, o.controller, t, { ...ev, subject: o.uid });
      h.watchers('dealtDamage', o);
    }
  }
  if (ev.type === 'becameTapped') { const o = game.objects.get(ev.uid); if (o?.zone === 'battlefield') for (const t of h.triggersOf(game, o)) if (t.on === 'becomesTapped' && h.own(t, o)) h.add(o.uid, o.card, o.controller, t, { ...ev, subject: o.uid }); if (o?.zone === 'battlefield') h.watchers('becomesTapped', o); }
  if (ev.type === 'move' && ev.sacrificed) h.each('anyoneSacrifices', () => true); // Mayhem Devil
  if (ev.type === 'discards') h.each('opponentDiscards', (x) => x.controller !== ev.pid && ev.n > 0);
  // Curses. "Whenever enchanted player is attacked, you draw a card. Each opponent attacking that player does
  // the same.": the event's player is the attacking player when they're one of your opponents (else none).
  // "Whenever a player attacks enchanted player with one or more creatures, that attacking player may …":
  // the attacking player, whoever it is. Attacking a planeswalker they control is not attacking them.
  if (ev.type === 'attackers' && ev.uids?.length) {
    const attacked = new Set(ev.uids.map((u) => game.objects.get(u)).filter((o) => o && !o.attackPerm && o.attacking).map((o) => o.attacking));
    for (const pid of attacked) for (const c of cursesOn(game, pid)) for (const t of h.triggersOf(game, c)) {
      if (t.on === 'enchantedPlayerAttacked') h.add(c.uid, c.card, c.controller, t, { ...ev, enchanted: pid, player: ev.controller !== c.controller ? ev.controller : null });
      if (t.on === 'playerAttacksEnchanted') h.add(c.uid, c.card, c.controller, t, { ...ev, enchanted: pid, player: ev.controller });
    }
  }
  // "Whenever a creature attacks enchanted player, put a +1/+1 counter on it." (one event per attacker)
  if (ev.type === 'attack') {
    const a = game.objects.get(ev.uid);
    if (a && !a.attackPerm && a.attacking) for (const c of cursesOn(game, a.attacking)) for (const t of h.triggersOf(game, c)) if (t.on === 'creatureAttacksEnchanted') h.add(c.uid, c.card, c.controller, t, { ...ev, subject: a.uid });
  }
  // "Whenever a land enchanted player controls enters, you create …"
  if (ev.type === 'move' && ev.to === 'battlefield' && ev.land) for (const c of cursesOn(game, ev.controller)) for (const t of h.triggersOf(game, c)) if (t.on === 'enchantedLandEnters') h.add(c.uid, c.card, c.controller, t, { ...ev, subject: ev.newUid });
  if (ev.type === 'step') h.each('yourPostcombatMain', (x) => ev.step === 'main2' && x.controller === ev.active);
}

// "Whenever ~ becomes tapped": called from triggers.js track(); a permanent seen untapped and now tapped
// becomes tapped (entering tapped doesn't count: its first look only notes how it is).
export function trackTapped(game, record) {
  for (const u of game.zones.battlefield) {
    const o = game.objects.get(u);
    if (!o) continue;
    if (o.seenTapped === false && o.tapped) { const now = game.turn?.number ?? 0; o.tappedTimes = { turn: now, n: (o.tappedTimes?.turn === now ? o.tappedTimes.n : 0) + 1 }; record(game, { type: 'becameTapped', uid: u, controller: o.controller, n: o.tappedTimes.n }); }
    o.seenTapped = !!o.tapped;
  }
}

// An object condition this lane added, or undefined when it isn't one.
export function checkMore(game, c, ctx) {
  if (c.eventCount != null) return ctx.event?.n === c.eventCount; // "if it's the first time that creature has become tapped this turn"
  // "if a player attacked you during their last turn" (Avenge), "if a creature is attacking you" (Heroic Return)
  if (c.attackedLastTurn) return Object.values(game.turn?.attackedLast || {}).some((pids) => pids.includes(ctx.controller));
  if (c.underAttack) return game.zones.battlefield.some((u) => { const o = game.objects.get(u); return o.attacking === ctx.controller && !o.attackPerm; });
  if (c.opponentCast) return game.players.some((p) => p.id !== ctx.controller && (game.turn?.spellsCast?.[p.id] || 0) > 0); // "As long as an opponent has cast a spell this turn"
  if (c.notEventPlayersTurn) return !!ctx.event && (ctx.event.pid ?? ctx.event.player) !== game.turn?.active; // "if it isn't that player's turn"
  if (c.commanderAttacks) return (ctx.event?.uids || []).some((u) => { const o = game.objects.get(u); return !!o?.isCommander && o.controller === ctx.controller; }); // "Whenever you attack with your commander"
  if (c.combatIs != null) return (game.turn?.combats || 0) === c.combatIs; // "this combat"
  // "if it had a +1/+1 counter on it" (a dies trigger: the creature as it last was)
  if (c.eventHadCounter) return ((ctx.event?.snap?.counters || ctx.event?.counters || {})[c.eventHadCounter] || 0) > 0;
  // "if its power was 3 or greater" (as it last was)
  if (c.eventPowerAtLeast != null) { const s = ctx.event?.snap; return !!s && (characteristics(game, s).power ?? 0) >= c.eventPowerAtLeast; }
  // "if mana from a Treasure was spent to cast it" (its own enters trigger: zones.js carries the mark from the stack)
  if (c.selfTreasureMana) return !!game.objects.get(ctx.source)?.treasureMana;
  // "Whenever you cast a spell from anywhere other than your hand"
  if (c.eventNotFrom) return ctx.event?.from != null && ctx.event.from !== c.eventNotFrom;
  // "becomes the target of a spell an opponent controls" (not an ability): the event names the spell
  if (c.eventBySpell) { const sp = game.objects.get(ctx.event?.spell); return !!sp && !sp.ability; }
  // Kozilek: "if you have fewer than seven cards in hand"
  if (c.handFewerThan != null) return (game.zones.byPlayer[ctx.controller]?.hand?.length ?? 0) < c.handFewerThan;
  // Pack tactics: "if you attacked with creatures with total power 6 or greater this combat"
  if (c.attackPowerAtLeast != null) {
    const total = game.zones.battlefield.map((u) => game.objects.get(u)).filter((o) => o && o.controller === ctx.controller && (o.attacking != null || o.attackPerm != null)).reduce((n, o) => n + Math.max(0, characteristics(game, o).power || 0), 0);
    return total >= c.attackPowerAtLeast;
  }
  return undefined;
}
