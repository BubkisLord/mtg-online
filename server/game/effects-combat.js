// Effects: damage, life, prevention, fights and combat.
// Part of the EFFECTS table (game/effects.js, which merges this file in); split out of effects.js on 25 Dec 2026.
import { playerCountersAfter } from './counters.js';
import { isCreature, characteristics } from './layers.js';
import { matches, manaValueOf, countOf } from './targets-filter.js';
import { lifeGained } from './statics.js';
import { who, dealDamage, objOf, isPlayerId, pl, EFFECTS } from './effects.js';

function addShield(game, key, n) {
  if (game.preventShields?.turn !== game.turn?.number) game.preventShields = { turn: game.turn?.number, map: {} };
  game.preventShields.map[key] = (game.preventShields.map[key] || 0) + n;
}

export function combatEffects() { return {
  damage(game, ctx, n, eff) {
    const src = game.objects.get(ctx.source);
    return who(game, ctx, eff.to).map((t) => dealDamage(game, src?.zone === 'battlefield' ? src : null, t, n, ctx)).filter(Boolean).join(', ') || null;
  },
  // "Each Dragon you control deals damage equal to its power to target player" (Sarkhan the Mad), "each
  // Dragon you control deals 1 damage to that creature" (Sarkhan the Masterless): every permanent the
  // filter matches is a source of its own. { eachDeals: { filter, n? (else its power) }, to }
  eachDeals(game, ctx, spec, eff) {
    const srcs = game.zones.battlefield.map((u) => game.objects.get(u)).filter((o) => isCreature(game, o) && matches(game, spec.filter, o, { controller: ctx.controller, source: ctx.source }));
    if (!srcs.length) return 'nothing to deal the damage';
    const out = [];
    for (const t of who(game, ctx, eff.to)) for (const o of srcs) {
      const n = spec.n ?? Math.max(0, characteristics(game, o).power || 0);
      if (n > 0) out.push(dealDamage(game, o, t, n, ctx));
    }
    return out.filter(Boolean).join(', ') || null;
  },
  // "Prevent all damage that would be dealt to him this turn" (Gideon): { shieldSelf: true } (to: 'self')
  shieldSelf(game, ctx, _v, eff) {
    const o = objOf(game, who(game, ctx, eff.to || 'self')[0]);
    if (!o || o.zone !== 'battlefield') return null;
    o.temp = { ...o.temp, shield: true };
    return `all damage that would be dealt to ${game.cardName(o)} this turn will be prevented`;
  },
  // "During target opponent's next turn, creatures that player controls attack ~ if able" (Gideon Jura): { lure: true }
  lure(game, ctx, _v, eff) {
    const out = [];
    for (const t of who(game, ctx, eff.to || 'target')) {
      // a creature: "Up to one target creature an opponent controls attacks Gideon during its controller's next turn if able"
      const c = !isPlayerId(game, t) ? objOf(game, t) : null;
      if (c) { if (c.zone !== 'battlefield') continue; const q = pl(game, c.controller); if (!q) continue; q.lure = { uid: ctx.source, after: game.turn?.number ?? 0, only: [c.uid] }; out.push(`${game.cardName(c)} must attack ${ctx.name} during its controller's next turn`); continue; }
      const p = pl(game, t);
      if (!p) continue;
      p.lure = { uid: ctx.source, after: game.turn?.number ?? 0 };
      out.push(`${p.name}'s creatures must attack ${ctx.name} during their next turn`);
    }
    return out.join('; ') || null;
  },
  // "deals 3 damage divided as you choose among one, two, or three targets" (Inferno Titan): split evenly,
  // the rest to the targets chosen first (3 among two: 2 to the first, 1 to the second)
  damageDivided(game, ctx, n) {
    const src = game.objects.get(ctx.source);
    const ts = (ctx.targets || []).filter((t) => t != null);
    const base = Math.floor(n / Math.max(1, ts.length)), extra = n - base * ts.length;
    return ts.map((t, i) => dealDamage(game, src?.zone === 'battlefield' ? src : null, t, base + (i < extra ? 1 : 0), ctx)).filter(Boolean).join(', ') || null;
  },
  // Steel Hellkite: "Destroy each nonland permanent with mana value X whose controller was dealt combat
  // damage by this creature this turn"
  destroyHitBy(game, ctx, n) {
    const src = game.objects.get(ctx.source);
    const hit = src && src.hitTurn === game.turn?.number ? src.hitPlayers || [] : [];
    const list = game.zones.battlefield.map((u) => game.objects.get(u)).filter((o) => hit.includes(o.controller) && !/\bLand\b/.test(characteristics(game, o).type) && manaValueOf(game, o) === n).map((o) => o.uid);
    if (!hit.length) return `${ctx.name}: it dealt no combat damage to a player this turn`;
    return EFFECTS.destroy(game, { ...ctx, targets: list }, null, { to: 'target' }) || `nothing with mana value ${n} to destroy`;
  },
  // Damage to each creature (or each matching permanent): { damageAll: 13 } or { damageAll: 'creatureCount' }
  // (Chain Reaction), with an optional `filter` (default 'creature').
  damageAll(game, ctx, n, eff) {
    const src = game.objects.get(ctx.source);
    // `whose: 'targetController'`: only the creatures of the targeted player, or of the targeted planeswalker's controller (Chandra Nalaar)
    const owner = eff.whose === 'targetController' ? (ctx.targetControllers?.[0] ?? ctx.targets?.[0]) : null;
    const all = game.zones.battlefield.map((u) => game.objects.get(u)).filter((o) => (!owner || o.controller === owner) && matches(game, eff.filter || 'creature', o, { controller: ctx.controller, source: ctx.source }));
    const amount = n === 'creatureCount' ? game.zones.battlefield.filter((u) => characteristics(game, game.objects.get(u)).creature).length : n;
    for (const o of all) dealDamage(game, src?.zone === 'battlefield' ? src : null, o.uid, amount, ctx);
    return `${amount} damage to ${all.length === 1 ? 'one creature' : `each of ${all.length} creatures`}`;
  },
  // "Regenerate target creature" / "Regenerate ~": a regeneration shield until end of turn (regenStops)
  regenerate(game, ctx, _v, eff) {
    const out = [];
    for (const t of who(game, ctx, eff.to)) {
      const o = objOf(game, t);
      if (!o || o.zone !== 'battlefield') continue;
      o.temp ||= {};
      o.temp.regen = (o.temp.regen || 0) + 1;
      out.push(`${game.cardName(o)} will regenerate the next time it would be destroyed this turn`);
    }
    return out.join(', ') || null;
  },
  // You gain N life; { amount: 'targetPower', who: 'targetController' } (Swords to Plowshares).
  gainLife(game, ctx, v, eff = {}) {
    const spec = typeof v === 'object' ? { ...v } : { amount: v };
    // Consuming Vapors: the toughness (or power) of what the edict before it sacrificed
    if (spec.amount === 'sacrificedToughness' || spec.amount === 'sacrificedPower') {
      const k = spec.amount === 'sacrificedPower' ? 'power' : 'toughness';
      spec.amount = Math.max(0, (game.objects.get(ctx.stackUid)?.sacrificed || []).reduce((n, x) => n + x[k], 0));
    }
    const out = [];
    const gain = (pid, n) => {
      const p = pl(game, pid);
      if (!p || n <= 0) return;
      n = lifeGained(game, pid, n);
      p.life += n;
      out.push(`${p.name} gained ${n} life`);
      game.emit('life', { pid: p.id, delta: n, life: p.life, text: `${p.name} gains ${n} life (${p.life}).` }, { by: null, manual: false });
    };
    if (spec.who === 'targetController') {
      for (const t of ctx.targets) {
        const o = objOf(game, t);
        if (o && !isPlayerId(game, t)) gain(o.controller, spec.amount === 'targetPower' ? Math.max(0, characteristics(game, o).power || 0) : spec.amount);
      }
    } else if (eff.to && eff.to !== 'you') {
      for (const t of who(game, ctx, eff.to)) if (isPlayerId(game, t)) gain(t, spec.amount);
    } else gain(ctx.controller, spec.amount);
    return out.join(', ') || null;
  },
  // You lose N life (Night's Whisper).
  loseLife(game, ctx, n, eff) {
    const out = [];
    for (const t of who(game, ctx, eff.to)) {
      const p = pl(game, t);
      if (!p) continue;
      p.life -= n;
      out.push(`${p.name} lost ${n} life (${p.life})`);
    }
    return out.join(', ') || null;
  },
  // Goad (701.15): until your next turn, it attacks each combat if able, and attacks a player other
  // than you if able (combat.js goadProblem; turns.js ends it).
  goad(game, ctx, _v, eff) {
    const out = [];
    for (const t of who(game, ctx, eff.to)) {
      const o = objOf(game, t);
      if (!o || o.zone !== 'battlefield' || !characteristics(game, o).creature) continue;
      o.goadedBy = [...new Set([...(o.goadedBy || []), ctx.controller])];
      out.push(`goaded ${game.cardName(o)}`);
    }
    return out.join(', ') || null;
  },
  // "After this phase, there is an additional combat phase."
  // { extraCombat: 1 } or { extraCombat: { n, main: true } } ("… followed by an additional main
  // phase"): queued after the phase this resolves in (turns.js plays them).
  extraCombat(game, ctx, v) {
    if (!game.turn) return null;
    const { n = 1, main = false, only = null } = typeof v === 'object' ? v : { n: v || 1 };
    const after = ['beginCombat', 'attackers', 'blockers', 'damage', 'endCombat'].includes(game.turn.step) ? 'combat' : 'main';
    for (let i = 0; i < n; i++) (game.turn.extraPhases ||= []).push({ after, main, ...(only && { only }) });
    return `${game.playerName(game.turn.active)} gets an additional combat phase${main ? ' and main phase' : ''}`;
  },
  // "You get {E}{E} (two energy counters)": counters on the player ({ getEnergy: n })
  getEnergy(game, ctx, n) {
    const p = pl(game, ctx.controller);
    n = Math.max(0, Number(n) || 0);
    if (!p || !n) return null;
    n = playerCountersAfter(game, ctx.controller, n, ctx.controller);
    p.counters ||= {};
    p.counters.energy = (p.counters.energy || 0) + n;
    return `${p.name} got ${'{E}'.repeat(Math.min(n, 10))}${n > 10 ? ` (${n})` : ''} (${p.counters.energy} energy)`;
  },
  // "Prevent the next 2 damage that would be dealt to any target this turn": { preventNext: 2, to: 'target' | 'self' | 'you' }
  preventNext(game, ctx, v, eff) {
    const n = typeof v === 'object' ? countOf(game, v.forEach, ctx) * (v.times ?? 1) : v;
    const out = [];
    for (const t of who(game, ctx, eff.to)) {
      const key = isPlayerId(game, t) ? t : objOf(game, t)?.uid;
      if (!key || n <= 0) continue;
      addShield(game, key, n);
      out.push(`the next ${n} damage to ${isPlayerId(game, t) ? pl(game, t)?.name : game.cardName(objOf(game, t))} this turn will be prevented`);
    }
    return out.join('; ') || null;
  },
  // Fight: two creatures each deal damage equal to their power to the other. { fight: 'targets' } (the
  // part's two targets), 'self' or 'eventObject' (that creature fights the target). Nothing happens
  // unless both are still creatures on the battlefield.
  fight(game, ctx, from) {
    const [a, b] = from === 'targets' ? [ctx.targets[0], ctx.targets[1]].map((t) => objOf(game, t)) : [who(game, ctx, from)[0], objOf(game, who(game, ctx, 'target')[0])].map((x) => (typeof x === 'string' ? objOf(game, x) : x));
    const live = (x) => x && x.zone === 'battlefield' && characteristics(game, x).creature;
    if (!live(a) || !live(b) || a.uid === b.uid) return null;
    const pa = Math.max(0, characteristics(game, a).power || 0), pb = Math.max(0, characteristics(game, b).power || 0);
    dealDamage(game, a, b.uid, pa, { controller: a.controller });
    dealDamage(game, b, a.uid, pb, { controller: b.controller });
    return `${game.cardName(a)} fought ${game.cardName(b)}`;
  },
  // "deals damage equal to its power": { bite: 'targets' } (the first target to the second), or
  // 'self' / 'eventObject' / 'target1' (that creature to `to`, the target by default).
  bite(game, ctx, from, eff) {
    let src = from === 'targets' ? objOf(game, ctx.targets[0]) : (() => { const x = who(game, ctx, from)[0]; return typeof x === 'string' ? objOf(game, x) : x; })();
    // it left the battlefield ("When Juri dies, it deals damage equal to its power"): as it last was
    if (!src && from !== 'targets' && ctx.event?.snap && [ctx.source, ctx.event.subject].includes(ctx.event.snap.uid)) src = ctx.event.snap;
    if (!src || src.zone !== 'battlefield') return null;
    const n = Math.max(0, characteristics(game, src).power || 0);
    const victims = from === 'targets' ? [ctx.targets[1]].filter((t) => t != null) : who(game, ctx, eff.to);
    // "Create a 1/1 Elf Warrior for each 1 of excess damage" (Windswift Slice): { excessToken: spec }
    if (eff.excessToken) {
      const v = objOf(game, victims[0]);
      const left = v?.zone === 'battlefield' && isCreature(game, v) ? Math.max(0, (characteristics(game, v).toughness || 0) - (v.damage || 0)) : 0;
      const said = dealDamage(game, src, v?.uid ?? victims[0], n, { controller: src.controller });
      const excess = v && said ? Math.max(0, n - left) : 0;
      const made = excess ? EFFECTS.createToken(game, ctx, { ...eff.excessToken, n: excess }, {}) : null;
      return [said, made].filter(Boolean).join('; ') || null;
    }
    return victims.map((t) => dealDamage(game, src, typeof t === "string" ? t : t.uid, n, { controller: src.controller })).filter(Boolean).join(', ') || null;
  },
  // "Until your next turn, those creatures can't block": { cantBlockUntilYourTurn: true, to }
  cantBlockUntilYourTurn(game, ctx, _v, eff) {
    const list = who(game, ctx, eff.to).map((t) => objOf(game, t)).filter((o) => o?.zone === 'battlefield');
    for (const o of list) o.cantBlockUntil = { pid: ctx.controller, after: game.turn?.number ?? 0 };
    return list.length ? `${list.length} creature${list.length === 1 ? '' : 's'} can't block until ${game.playerName(ctx.controller)}'s next turn` : null;
  },
  // "Whenever one or more creatures you control deal combat damage to one or more players this turn, you
  // become the monarch" (Forth Eorlingas!): combat.js reads game.turn.monarchOnDamage
  monarchOnDamageThisTurn(game, ctx) {
    if (!game.turn) return null;
    (game.turn.monarchOnDamage ||= {})[ctx.controller] = true;
    return `this turn, ${game.playerName(ctx.controller)} becomes the monarch when their creatures deal combat damage to a player`;
  },
  // the Ring's third ability: the creature that blocked the Ring-bearer is sacrificed at end of combat
  sacrificeAtEndCombat(game, ctx, v) {
    const o = game.objects.get(v === 'self' ? ctx.source : ctx.event?.blocker); // 'self': "When ~ attacks or blocks, sacrifice it at end of combat" (Mardu Blazebringer)
    if (!o || o.zone !== 'battlefield') return null;
    o.sacrificeAtEndCombat = game.turn?.number ?? 0;
    return `${game.cardName(o)} will be sacrificed at end of combat`;
  },
  // "You gain hexproof until end of turn" (The Needs of the Many): targets.js targetable
  playerShield(game, ctx, v) {
    if (!game.turn) return null;
    (game.turn.playerShield ||= {})[ctx.controller] = game.turn.playerShield?.[ctx.controller] === 'shroud' ? 'shroud' : v;
    return `${game.playerName(ctx.controller)} has ${v} until end of turn`;
  },
  // "destroy that creature at end of combat" (Cockatrice): combat.js endCombat
  destroyAtEndCombat(game, ctx, v, eff) {
    const list = who(game, ctx, eff.to).map((t) => objOf(game, t)).filter((o) => o?.zone === 'battlefield');
    for (const o of list) o.destroyAtEndCombat = { turn: game.turn?.number ?? 0, by: ctx.source, controller: ctx.controller };
    return list.length ? `${list.map((o) => game.cardName(o)).join(', ')} will be destroyed at end of combat` : null;
  },
  // A token that's a copy of the target (or of the source): { copyToken: n } or { copyToken: n, to: 'self' }.
  // Melee: +1/+1 for each opponent you attacked with a creature this combat (a planeswalker's or battle's
  // attack doesn't count the player)
  melee(game, ctx) {
    const src = game.objects.get(ctx.source);
    if (!src || src.zone !== 'battlefield') return null;
    const opps = new Set(game.zones.battlefield.map((u) => game.objects.get(u)).filter((o) => o.controller === ctx.controller && o.attacking && !o.attackPerm && o.attacking !== ctx.controller).map((o) => o.attacking));
    if (!opps.size) return null;
    return EFFECTS.pump(game, ctx, [opps.size, opps.size], { to: 'self' });
  },
  // Myriad: for each opponent other than the defending player, a token copy tapped and attacking them,
  // exiled at end of combat (combat.js endCombat)
  myriad(game, ctx) {
    const src = game.objects.get(ctx.source);
    if (!src || src.zone !== 'battlefield' || !game.combat) return null;
    const out = [];
    for (const opp of game.players.filter((x) => x.id !== ctx.controller && !x.lost && x.id !== src.attacking)) {
      if (!EFFECTS.copyToken(game, ctx, 1, { to: 'self' })) break;
      const t = game.objects.get(game.zones.battlefield.at(-1));
      t.tapped = true; t.attacking = opp.id; t.exileAtEndCombat = game.turn?.number ?? 0;
      out.push(opp.name);
    }
    return out.length ? `${game.cardName(src)}: a token copy attacks ${out.join(', ')}` : null;
  },
  // Prevent all combat damage that would be dealt this turn (Fog).
  preventCombatDamage(game) {
    if (game.turn) game.turn.preventCombat = true;
    return 'all combat damage this turn will be prevented';
  },
  // "That player loses the game" (Vraska, Golgari Queen's emblem): { loseGame: true, to }
  loseGame(game, ctx, _v, eff) {
    const out = [];
    for (const pid of who(game, ctx, eff.to || 'target')) {
      const p = pl(game, pid);
      if (!p || p.lost) continue;
      out.push(`${p.name} loses the game`);
      game.eliminate(p.id, 'effect');
    }
    return out.join(', ') || null;
  },
  // "Prevent all combat damage that would be dealt this turn by non-Elf creatures": { preventCombatExcept: 'Elf' }
  preventCombatExcept(game, _ctx, type) {
    if (game.turn) game.turn.preventCombatExcept = type;
    return `combat damage by non-${type} creatures will be prevented this turn`;
  },
}; }
