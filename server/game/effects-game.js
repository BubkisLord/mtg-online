// Effects: the stack (countering, ward), choices and votes, mana, dice, emblems, the monarch, the initiative and the Ring, extra turns.
// Part of the EFFECTS table (game/effects.js, which merges this file in); split out of effects.js on 25 Dec 2026.
import { sacOk } from './effects-widen6.js';
import { during, noteCountered } from './tally.js';
import { removeObject, moveObject, zoneList, setController } from './zones.js';
import { solve, parseCost, poolFor, sourcesFor, manaSources, applyPayment, payLife } from './mana.js';
import { characteristics, isCreature, ringBearerOf, allStatics } from './layers.js';
import { checkIf, record, untapOne } from './triggers.js';
import { matches, withAmounts } from './targets-filter.js';
import { rand } from './util.js';
import { staticsOf } from './statics.js';
import { venture as ventureStep, takeInitiative } from './dungeons.js';
import { spellUncounterable } from './abilities.js';
import { payWaterbend } from './effects-bend.js';
import { blightWard } from './effects-loaded.js';
import { tokenSwap } from './effects-precon2.js';
import { EFFECTS, who, scriptFor, pl, objOf, sourceName, isPlayerId, monarchChanged, markPaid } from './effects.js';

const RING_TEXT = [
  'Your Ring-bearer is legendary and can\'t be blocked by creatures with greater power.',
  'Whenever your Ring-bearer attacks, draw a card, then discard a card.',
  "Whenever your Ring-bearer becomes blocked by a creature, that creature's controller sacrifices it at end of combat.",
  'Whenever your Ring-bearer deals combat damage to a player, each opponent loses 3 life.',
];
const restrict = (p, c, only) => { const r = (p.manaOnly ||= []).find((x) => x.c === c && x.only.join() === only.join()); if (r) r.n += 1; else p.manaOnly.push({ c, n: 1, only }); };
// Players from `pid` on in turn order, still in the game ("starting with you, each player …").
function seatsFrom(game, pid) {
  const seats = game.players.filter((p) => !p.lost);
  const i = Math.max(0, seats.findIndex((p) => p.id === pid));
  return [...seats.slice(i), ...seats.slice(0, i)].map((p) => p.id);
}
function voteOptions(game, ctx, spec) {
  if (Array.isArray(spec.for)) return spec.for;
  if (spec.for === 'player') return game.players.filter((p) => !p.lost).map((p) => p.id);
  return game.zones.battlefield.filter((u) => matches(game, spec.for, game.objects.get(u), { controller: ctx.controller, source: ctx.source }));
}
const tallyOf = (votes) => { const m = new Map(); for (const [, x] of votes) m.set(x, (m.get(x) || 0) + 1); return m; };
// A vote's outcome as a list of steps (an effect, and what it runs with).
function voteSteps(game, ctx, spec, votes) {
  const steps = [];
  const tally = tallyOf(votes);
  const run = (list, extra = {}) => { for (const eff of list || []) steps.push({ eff, extra }); };
  if (spec.most) {
    const best = Math.max(0, ...tally.values());
    const top = [...tally].filter(([, n]) => n === best).map(([x]) => x);
    run(spec.most[top.length === 1 && best > 0 ? top[0] : spec.tie]);
  }
  if (spec.each) for (const [opt, list] of Object.entries(spec.each)) for (const [pid, x] of votes) if (x === opt) run(list, { voter: pid });
  if (spec.perVoted) for (const [x, n] of tally) run(spec.perVoted, { targets: [x], targetControllers: [game.playerById(x) ? x : game.objects.get(x)?.controller ?? null], votes: n });
  if (spec.unvoted) for (const p of game.players) if (!p.lost && !tally.has(p.id)) run(spec.unvoted, { controller: p.id, targets: [p.id], targetControllers: [p.id] });
  return steps;
}
// Effects run from inside another effect (a vote's outcome, "each player …"), pausing for choices as
// the spell itself does: where it has got to is kept on the resolving stack object under `key`.
function runSteps(game, ctx, key, build) {
  const r = game.objects.get(ctx.stackUid)?.resolving || {};
  const st = r[key] ||= { steps: build(), i: 0, done: [] };
  let answer = ctx.answer;
  for (; st.i < st.steps.length; st.i++) {
    const { eff, extra } = st.steps[st.i];
    if (eff.onlyIf && !checkIf(game, eff.onlyIf, { ...ctx, ...extra })) continue;
    if (eff.ifMarked && !r.marks?.[eff.ifMarked]) continue; // "If you do" inside a step list (a Curse's "that attacking player may …")
    if (eff.ifNotMarked && r.marks?.[eff.ifNotMarked]) continue; // "sacrifice it unless you pay": only when it wasn't paid
    const kind = Object.keys(eff).find((k) => !['to', 'mark', 'ifMarked', 'ifNotMarked', 'onlyIf'].includes(k));
    if (!EFFECTS[kind]) throw new Error(`Unknown effect ${kind} in ${ctx.name}`);
    const ectx = { ...ctx, ...extra, answer };
    const e = withAmounts(game, eff, ectx);
    const said = tokenSwap(game, ectx, kind, e) ?? during(game, ectx, kind, () => EFFECTS[kind](game, ectx, e[kind], e)); // tokenSwap: Esix
    answer = null;
    if (said && typeof said === 'object') return said;
    if (said) st.done.push(said);
  }
  delete r[key];
  return st.done.join(', ') || null;
}

export function gameEffects() { return {
  // Counter target spell: it leaves the stack for its owner's graveyard (a copy ceases to exist; a
  // flashback spell is exiled). A spell that can't be countered stays. An ability just goes.
  counter(game, ctx, _v, eff) {
    const out = [];
    // `to: 'eventSpell'`: the spell a cast trigger is about (Jace, Unraveler of Secrets' emblem)
    for (const uid of eff?.to === 'eventSpell' ? [ctx.event?.uid].filter(Boolean) : _v === 'target1' || _v === 'target2' ? who(game, ctx, _v) : ctx.targets) { // target1/2: a two-target part (Sokka's Haiku)
      const t = game.objects.get(uid);
      if (!t || t.zone !== 'stack') continue;
      const name = t.faceDown ? 'a face-down spell' : game.cardName(t);
      if (t.ability ? allStatics(game).some((s) => s.uncounterableAbilities) : (scriptFor(game, t)?.uncounterable || spellUncounterable(game, t))) { out.push(`${name} can't be countered`); continue; } // spellUncounterable: Rhythm of the Wild (abilities.js)
      if (!t.ability && game.turn?.creaturesUncounterable?.[t.controller] && characteristics(game, t).creature) { out.push(`${name} can't be countered this turn`); continue; } // Domri, Anarch of Bolas
      if (t.ability) { removeObject(game, t); out.push(`countered ${name}'s ability`); continue; }
      noteCountered(game, ctx, t, scriptFor(game, t));
      record(game, { type: 'spellCountered', pid: ctx.controller, uid: t.uid });
      const { obj } = moveObject(game, t, t.flashback || eff?.exile ? 'exile' : 'graveyard', { by: null, quiet: true });
      game.emit('countered', { uid: t.uid, newUid: obj?.uid ?? null, card: t.faceDown ? undefined : t.card, by: ctx.controller,
        text: `${game.playerName(t.controller)}'s ${name} was countered by ${ctx.name}${obj ? ` and went to ${t.flashback || eff?.exile ? 'exile' : `${game.playerName(t.owner)}'s graveyard`}` : ' (a copy: it ceases to exist)'}.` }, { by: null, manual: false });
      out.push(`countered ${name}`);
    }
    return out.join(', ') || null;
  },
  // "Transform ~" (a double-faced card's activated ability): it turns to its other face, staying the same object
  // "Roll a d20": everyone sees the roll (the table animates it); the next effects read it as
  // { forEach: 'lastRoll' } ("a number of Treasure tokens equal to the result").
  rollDie(game, ctx, sides) {
    const n = Math.max(2, Number(sides) || 20);
    let result = 1 + Math.floor(rand() * n);
    // Barbarian Class: "If you would roll one or more dice, instead roll that many dice plus one and ignore the lowest roll."
    if (staticsOf(game, ctx.controller).some((s) => s.rollExtraDie)) result = Math.max(result, 1 + Math.floor(rand() * n));
    game.lastRoll = { pid: ctx.controller, result };
    const who = game.playerName(ctx.controller);
    game.emit('roll', { pid: ctx.controller, sides: n, results: [result], add: 0, text: `${who} rolled a d${n} for ${ctx.name}: ${result}.` }, { by: null, manual: false });
    record(game, { type: 'dieRolled', pid: ctx.controller, sides: n, natural: result, first: true }); // "Whenever you roll a die's highest natural result", "Whenever you roll one or more dice" (effects-lanec.js)
    return `rolled ${result}`;
  },
  // "You get an emblem with …": a static ability for the rest of the game, kept on the player
  // (or a triggered one: { triggers }); "Target opponent gets an emblem with …" (to: 'target')
  emblem(game, ctx, v, eff) {
    const so = game.objects.get(ctx.source);
    const from = ctx.name || (so ? game.cardName(so) : 'an ability');
    for (const pid of eff?.to ? who(game, ctx, eff.to) : [ctx.controller]) {
      const p = pl(game, pid);
      if (!p) continue;
      // `untilYourTurn`: not an emblem but an effect that lasts until your next turn (shown with the emblems)
      (p.emblems ||= []).push({ from, text: v.text, ...(so?.card && { src: so.card }), ...(v.untilYourTurn && { untilYourTurn: true, untilPid: ctx.controller }), ...(v.untilEot && { untilEot: true }), ...(v.tag && { tag: v.tag }), ...(v.static && { static: v.static }), ...(v.triggers && { triggers: v.triggers, card: so?.card ?? ctx.card ?? null }) });
      game.emit('emblem', { pid: p.id, text: v.untilYourTurn ? `${from}: ${v.text}` : `${p.name} gets an emblem from ${from}: "${v.text}"` }, { by: null, manual: false });
    }
  },
  // a defeated Siege's trigger: exile it from the graveyard, then its controller may cast its back face free
  // Plaguecrafter: "Each player who can't discards a card." (those who sacrificed nothing just before)
  // Venture into the dungeon (dungeons.js): a dungeon or a next room to choose, then the room's ability triggers.
  venture(game, ctx) { return ventureStep(game, ctx.controller, ctx.answer, ctx.name); },
  // "You take the initiative": you have it, and you venture into Undercity (a room asked: the resume
  // carries the answer, and the initiative isn't taken twice)
  initiative(game, ctx) {
    if (ctx.answer == null && !takeInitiative(game, ctx.controller)) return null;
    const r = ventureStep(game, ctx.controller, ctx.answer, ctx.name, { undercity: true });
    return r?.wait ? r : `${game.playerName(ctx.controller)} took the initiative${r ? ` (${r.replace(`${game.playerName(ctx.controller)} `, '')})` : ''}`;
  },
  // "Until your next turn, target creature can't attack" / "gets -4/-0": kept on the creature, cleared as
  // your next turn begins (turns.js) and read by combat.js and layers.js.
  untilYourTurn(game, ctx, spec, eff) {
    const list = who(game, ctx, eff.to).map((t) => objOf(game, t)).filter((o) => o?.zone === 'battlefield');
    const from = sourceName(game, ctx);
    for (const o of list) (o.untilTurn ||= []).push({ pid: ctx.controller, ...spec, ...(from && { from, fromUid: ctx.source }) });
    const what = spec.cantAttack ? "can't attack" : spec.tripleToOpponents ? 'deals triple combat damage to opponents' : spec.pump ? `gets ${spec.pump[0] >= 0 ? '+' : ''}${spec.pump[0]}/${spec.pump[1] >= 0 ? '+' : ''}${spec.pump[1]}` : 'is affected';
    return list.length ? `${list.map((o) => game.cardName(o)).join(', ')} ${what} until ${game.playerName(ctx.controller)}'s next turn` : null;
  },
  // A prepare card becomes prepared: its controller may cast a copy of its spell half (sandbox.js cast).
  prepare(game, ctx, _v, eff) {
    const out = [];
    for (const t of who(game, ctx, eff.to || 'self')) {
      const o = objOf(game, t);
      if (!o || o.zone !== 'battlefield' || game.card(o.card)?.layout !== 'prepare') continue;
      o.prepared = true;
      out.push(`${game.cardName(o)} becomes prepared`);
    }
    return out.join(', ') || null;
  },
  // "You become the monarch": you draw at the beginning of your end step; combat damage to you passes it on.
  monarch(game, ctx, _v, eff = {}) {
    const p = pl(game, eff.to ? who(game, ctx, eff.to).find((t) => isPlayerId(game, t)) : ctx.controller);
    if (!p) return null;
    if (game.monarch === p.id) return `${p.name} stays the monarch`;
    game.monarch = p.id;
    monarchChanged(game);
    return `${p.name} becomes the monarch`;
  },
  // Sacrifice the permanent this ability belongs to.
  // Vanishing and Fading (keywords.js): a counter off each upkeep; out of them, it's sacrificed
  counterTimer(game, ctx, how) {
    const o = game.objects.get(ctx.source);
    if (!o || o.zone !== 'battlefield') return null;
    const kind = how === 'fading' ? 'fade' : 'time';
    const n = o.counters?.[kind] || 0;
    if (n > 0) { o.counters[kind] = n - 1; if (!o.counters[kind]) delete o.counters[kind]; }
    if ((how === 'fading' && n === 0) || (how === 'vanishing' && n === 1)) { moveObject(game, o, 'graveyard', { by: null, quiet: true, sacrifice: true }); return `${game.cardName(o)} was sacrificed (${how})`; }
    return n > 0 ? `${game.cardName(o)}: a ${kind} counter came off (${n - 1} left)` : null;
  },
  // Ward: counter the spell or ability that targeted this, unless its controller pays the ward cost
  // (paid automatically when they can; the log says so).
  ward(game, ctx, v) {
    const src = game.objects.get(ctx.source);
    // "Ward {2}", "Ward—Pay 3 life.", "Ward—{2}, Pay 2 life."
    // a granted ward carries its cost in the keyword ("ward {2}", Sheltered by Ghosts; Thorin grants
    // "ward {1}" to a creature with its own Ward {3}: each trigger pays its own)
    const granted = typeof v === 'string' ? v : src && [...characteristics(game, src).keywords].find((k) => /^ward \{/.test(k));
    // "Ward—Waterbend {4}": artifacts and creatures can help
    const wb = !granted && /^Ward—Waterbend (\{\d+\})/m.exec(src ? characteristics(game, src).text : '');
    if (wb && ctx.event?.spell && game.objects.get(ctx.event.spell)?.zone === 'stack') {
      const who = game.playerById(game.objects.get(ctx.event.spell).controller);
      if (who && payWaterbend(game, who, wb[1])) return `${who.name} waterbent ${wb[1]} for ward`;
    }
    { const w = !granted && blightWard(game, ctx, src); if (w) return w; } // "Ward—Blight 2." (effects-loaded.js)
    const m = /Ward(?:—|\s+)((?:\{[^}]+\})*)(?:,? ?Pay (\d+) life)?/i.exec(granted || (src ? characteristics(game, src).text : ''));
    const spell = ctx.event?.spell && game.objects.get(ctx.event.spell);
    if (!spell || spell.zone !== 'stack') return null;
    const p = game.playerById(spell.controller);
    // "Ward—Discard a card." (Westgate Regent), "Ward—Sacrifice a creature." …: that player chooses what to give up, or lets it be countered
    const other = p && !granted && /^Ward—(?:(Discard) (a|two|three) cards?|Sacrifice (a|an|two|three) (legendary artifact or legendary creature|nonland permanent|creature|permanent|artifact|land|enchantment|Food)s?)\.?(?: \(|$)/m.exec(characteristics(game, src || {}).text || '');
    if (other) {
      const n = { a: 1, an: 1, two: 2, three: 3 }[other[2] || other[3]];
      const pool = other[1] ? [...zoneList(game, 'hand', p.id)] : game.zones.battlefield.filter((u) => { const o = game.objects.get(u); return o.controller === p.id && sacOk(game, other[4].replace(/legendary (\w+)/g, '$1.Legendary').replace('nonland permanent', 'permanent.nonland').replace('Food', 'permanent.Food'), o, { controller: p.id }); });
      const what = other[1] ? `discard ${n === 1 ? 'a card' : `${n} cards`}` : `sacrifice ${n === 1 ? `${other[3]} ${other[4]}` : `${n} ${other[4]}s`}`;
      if (pool.length >= n) {
        const r = game.objects.get(ctx.stackUid)?.resolving || {};
        if (!r.wardAsked) {
          if (!ctx.answer) return { wait: { pid: p.id, kind: 'resolve', private: false, prompt: `${ctx.name}'s ward: ${what}, or ${game.cardName(spell)} is countered`, options: [{ value: 'pay', label: what[0].toUpperCase() + what.slice(1), primary: true }, { value: 'no', label: 'Let it be countered' }], min: 1, max: 1 } };
          if ([].concat(ctx.answer)[0] === 'pay') { r.wardAsked = true; ctx = { ...ctx, answer: null }; }
        }
        if (r.wardAsked) {
          if (!ctx.answer) return { wait: { pid: p.id, kind: 'resolve', private: !!other[1], prompt: `${ctx.name}'s ward: ${what}`, options: pool.map((u) => ({ value: u, label: game.cardName(game.objects.get(u)), card: game.objects.get(u).card })), min: n, max: n } };
          const picked = [].concat(ctx.answer).filter((u) => pool.includes(u)).slice(0, n), names = picked.map((u) => game.cardName(game.objects.get(u)));
          for (const u of picked) moveObject(game, game.objects.get(u), 'graveyard', { by: p.id, quiet: true, ...(!other[1] && { sacrifice: true }) });
          if (other[1] && picked.length) record(game, { type: 'discards', pid: p.id, n: picked.length });
          return `${p.name} ${other[1] ? 'discarded' : 'sacrificed'} ${names.join(', ')} for ward`;
        }
      }
    }
    if (m && p && (m[1] || m[2])) {
      const life = Number(m[2] || 0);
      const pay = m[1] ? solve(parseCost(m[1]), { pool: poolFor(game, p), sources: sourcesFor(game, manaSources(game, p.id), null), life: p.life, x: 0 }) : {};
      if (pay && p.life >= life) {
        if (m[1]) applyPayment(game, p, pay);
        if (life) p.life -= life;
        return `${p.name} paid ${[m[1], life && `${life} life`].filter(Boolean).join(' and ')} for ward`;
      }
    }
    return EFFECTS.counter(game, { ...ctx, targets: [spell.uid] });
  },
  // "Counter target spell unless its controller pays {2}" (Mana Leak style), and ward: when they can
  // pay, the spell's controller is asked whether to (the log says what they chose). { counterUnless: '{2}' }
  counterUnless(game, ctx, cost, eff) {
    const out = [];
    if (eff?.to === 'target2') ctx = { ...ctx, targets: who(game, ctx, 'target2') }; // the spell of a two-target part (Repulsive Mutation)
    for (const uid of ctx.targets) {
      const spell = game.objects.get(uid);
      if (!spell || spell.zone !== 'stack') continue;
      const p = game.playerById(spell.controller);
      if (typeof cost === 'number') cost = `{${Math.max(0, cost)}}`; // {X}, "{1} for each …" (withAmounts)
      const pay = p && solve(parseCost(cost), { pool: poolFor(game, p), sources: sourcesFor(game, manaSources(game, p.id), null), life: p.life, x: 0 });
      // one spell: its controller chooses whether to pay (they may keep their mana); several: paid when they can
      if (pay && ctx.targets.length === 1 && !ctx.answer) {
        const nm = game.cardName(spell);
        return { wait: { pid: p.id, kind: 'resolve', private: false, prompt: `${ctx.name}: pay ${cost} so ${nm} isn't countered?`, options: [{ value: 'pay', label: `Pay ${cost}`, primary: true }, { value: 'no', label: `Don't pay (${nm} is countered)` }], min: 1, max: 1 } };
      }
      if (pay && (ctx.targets.length > 1 || [].concat(ctx.answer)[0] === 'pay')) { applyPayment(game, p, pay); out.push(`${p.name} paid ${cost} so ${game.cardName(spell)} isn't countered`); continue; }
      if (pay) out.push(`${p.name} chose not to pay ${cost}`);
      out.push(EFFECTS.counter(game, { ...ctx, targets: [uid] }, true, { exile: eff?.exile })); // "exile it instead" (Reject)
    }
    return out.filter(Boolean).join(', ') || null;
  },
  // "You may pay {2}. If you do, …" ({ mayPay: '{2}', mark }) and "you may pay {X}, where X is less than or
  // equal to the amount of life you gained. If you do, draw X cards." ({ mayPay: { xUpTo: <amount> }, mark }:
  // the X paid is 'paidX'). Asked only when the controller can pay.
  mayPay(game, ctx, v, eff) {
    const p = pl(game, ctx.controller);
    if (!p) return null;
    // energy: "you may pay {E}{E}. If you do, …" (player energy counters)
    if (typeof v === 'string' && /^(?:\{E\})+$/.test(v)) {
      const n = v.length / 3;
      if ((p.counters?.energy || 0) < n) return `${p.name} has too little energy to pay ${v}`;
      if (!ctx.answer) return { wait: { pid: p.id, kind: 'resolve', private: false, prompt: `${ctx.name}: pay ${v}? (you have ${p.counters.energy})`, options: [{ value: 'pay', label: `Pay ${v}`, primary: true }, { value: 'no', label: "Don't pay" }], min: 1, max: 1 } };
      if ([].concat(ctx.answer)[0] !== 'pay') return `${p.name} didn't pay ${v}`;
      p.counters.energy -= n;
      markPaid(game, ctx, eff);
      return `${p.name} paid ${v}`;
    }
    const r = game.objects.get(ctx.stackUid)?.resolving;
    const sources = sourcesFor(game, manaSources(game, p.id), null);
    const can = (cost) => solve(parseCost(cost), { pool: poolFor(game, p), sources, life: p.life, x: 0 });
    if (typeof v === 'object' && v) { // {X}: the most it can pay, up to the cap
      // `color`: "pay any amount of {R}" (Leyline Tyrant): X of that colour, up to what can be paid
      const cost = (x) => (v.color ? `{${v.color}}`.repeat(x) : `{${x}}`);
      const cap = Math.max(0, v.color ? Math.min(30, Number(v.xUpTo) || 30) : Number(v.xUpTo) || 0);
      const xs = []; for (let x = cap; x >= 1; x--) if (can(cost(x))) xs.push(x);
      if (!xs.length) return `${p.name} can't pay`;
      if (!ctx.answer) return { wait: { pid: p.id, kind: 'resolve', private: false, prompt: v.color ? `${ctx.name}: pay any amount of {${v.color}}?` : `${ctx.name}: pay {X} (up to ${cap})?`, options: [...xs.map((x, i) => ({ value: String(x), label: `Pay ${cost(x)}`, primary: i === 0 })), { value: 'no', label: "Don't pay" }], min: 1, max: 1 } };
      const x = Number([].concat(ctx.answer)[0]) || 0;
      const pay = x && xs.includes(x) && can(cost(x));
      if (!pay) return `${p.name} didn't pay`;
      applyPayment(game, p, pay);
      if (r) r.paidX = x;
      markPaid(game, ctx, eff);
      return `${p.name} paid ${cost(x)}`;
    }
    const pay = p.life >= (eff.life || 0) && can(v), v0 = v; // life: "pay {1} and 3 life" (Ripples of Undeath)
    if (eff.life) v = `${v} and ${eff.life} life`;
    if (!pay) return `${p.name} can't pay ${v}`;
    if (!ctx.answer) return { wait: { pid: p.id, kind: 'resolve', private: false, prompt: `${ctx.name}: pay ${v}?`, options: [{ value: 'pay', label: `Pay ${v}`, primary: true }, { value: 'no', label: "Don't pay" }], min: 1, max: 1 } };
    if ([].concat(ctx.answer)[0] !== 'pay') return `${p.name} didn't pay ${v}`;
    applyPayment(game, p, pay);
    if (eff.life) payLife(game, p, eff.life);
    markPaid(game, ctx, eff);
    return `${p.name} paid ${v}`;
  },
  // "Put that many ribbon counters on this creature. Then if there are three or more ribbon counters on
  // this creature, remove those counters and untap it." ({ counterThreshold: { kind, n, untap } }, Prize Pig)
  counterThreshold(game, ctx, spec) {
    const o = game.objects.get(ctx.source);
    if (!o || o.zone !== 'battlefield' || (o.counters?.[spec.kind] || 0) < spec.n) return null;
    delete o.counters[spec.kind];
    if (spec.untap) untapOne(game, o);
    return `${game.cardName(o)}: ${spec.kind} counters removed${spec.untap ? ', untapped' : ''}`;
  },
  // "The Ring tempts you": choose a creature you control as your Ring-bearer (it may be the same one); the
  // Ring gains its next ability (RING_TEXT; the abilities: layers.js, combat.js, triggers.js RING_TRIGGERS).
  ringTempts(game, ctx) {
    const p = pl(game, ctx.controller);
    if (!p) return null;
    const mine = game.zones.battlefield.filter((u) => { const o = game.objects.get(u); return o.controller === p.id && isCreature(game, o); });
    if (!ctx.answer && mine.length > 1) {
      const cur = ringBearerOf(game, p.id);
      return { wait: { pid: p.id, kind: 'resolve', prompt: `${ctx.name}: the Ring tempts you. Choose your Ring-bearer`, options: mine.map((u) => ({ value: u, label: `${game.cardName(game.objects.get(u))}${u === cur ? ' (your Ring-bearer now)' : ''}`, card: game.objects.get(u).card })), min: 1, max: 1 } };
    }
    const pick = ctx.answer ? [].concat(ctx.answer)[0] : mine[0];
    const bearer = mine.includes(pick) ? pick : null;
    p.ring = { level: Math.min(4, (p.ring?.level || 0) + 1), times: (p.ring?.times || 0) + 1, bearer };
    const text = RING_TEXT.slice(0, p.ring.level).join(' ');
    p.emblems = [...(p.emblems || []).filter((e) => !e.ring), { from: 'The Ring', text, ring: true }];
    (game.trig ||= []).push({ type: 'ringTempts', pid: p.id, bearer, uid: bearer });
    return `the Ring tempts ${p.name}${bearer ? `: ${game.cardName(game.objects.get(bearer))} is their Ring-bearer` : ' (no creature to bear it)'}${p.ring.times > 1 ? ` (${p.ring.times} times this game)` : ''}`;
  },
  // A delayed trigger: { delayed: { step: 'upkeep' | 'end', nextTurn, do }, to } — the players `to`
  // names do `do` at the beginning of that step (the next turn's, with nextTurn). triggers.js collects it.
  delayed(game, ctx, spec, eff) {
    const pids = who(game, ctx, eff.to || 'you').filter((x) => typeof x === 'string' && game.playerById(x));
    for (const pid of pids) (game.delayed ||= []).push({ step: spec.step, afterTurn: spec.nextTurn ? game.turn?.number ?? 0 : -1, controller: pid, card: game.objects.get(ctx.stackUid)?.card ?? null, do: structuredClone(spec.do), text: `${ctx.name || 'A delayed ability'}: at the beginning of the ${spec.nextTurn ? "next turn's upkeep" : 'next end step'}` });
    return pids.length ? `${pids.map((x) => game.playerName(x)).join(' and ')} will ${spec.do.map((d) => (d.draw ? `draw ${d.draw}` : 'act')).join(', ')} at the beginning of the ${spec.nextTurn ? "next turn's upkeep" : 'next end step'}` : null;
  },
  // A triggered ability that adds mana ("At the beginning of your first main phase, add {G}{G}")
  addMana(game, ctx, cost, eff) {
    const p = pl(game, ctx.controller);
    if (!p) return null;
    const times = eff?.times ?? 1; // "for each tapped land your opponents control": counted as it resolves
    for (let i = 0; i < times; i++) for (const [, c] of String(cost).matchAll(/\{([WUBRGC])\}/g)) { p.manaPool[c] = (p.manaPool[c] || 0) + 1; if (eff?.only) restrict(p, c, eff.only); }
    return times === 1 ? `${p.name} added ${cost}` : `${p.name} added ${cost} ×${times}`;
  },
  // "Add two mana in any combination of colors" (Sarkhan, Fireblood): { addManaCombo: { n: 2, note, only } },
  // one choice among the combinations. `only` (here and on addMana): the spells it can be spent on (mana.js poolFor).
  addManaCombo(game, ctx, spec) {
    const p = pl(game, ctx.controller);
    if (!p) return null;
    const n = spec?.n ?? 2;
    const combos = [];
    const go = (from, acc) => { if (acc.length === n) { combos.push(acc); return; } for (let i = from; i < 5; i++) if (!spec?.among || spec.among.includes('WUBRG'[i])) go(i, acc + 'WUBRG'[i]); }; // among: 'WBG', only those colours
    go(0, '');
    if (spec?.same) for (const c of combos.splice(0)) if (new Set(c).size === 1) combos.push(c); // "three mana of any one color" (Lion's Eye Diamond)
    const label = (c) => [...c].map((x) => `{${x}}`).join('');
    if (!ctx.answer) return { wait: { pid: p.id, kind: 'resolve', prompt: `${ctx.name}: add which mana?`, options: combos.map((c) => ({ value: c, label: `Add ${label(c)}` })), min: 1, max: 1, mana: { n, note: spec?.note || null } } };
    const pick = String([].concat(ctx.answer)[0]);
    if (!combos.includes(pick)) return null;
    for (const c of pick) { p.manaPool[c] = (p.manaPool[c] || 0) + 1; if (spec?.only) restrict(p, c, spec.only); }
    return `${p.name} added ${label(pick)}${spec?.note ? ` (${spec.note})` : ''}`;
  },
  // Voting (Will of the council, Council's dilemma, Secret council). Starting with the controller, each
  // player votes in turn order; a secret vote is revealed only once everyone has voted.
  //   for: ['time', 'knowledge'] (labels: { time: 'Time' }) · 'player' · a permanent filter read from the
  //        spell's controller ('creature.notYou')
  //   most: { <choice>: [effects] }, tie: <choice>     "If time gets more votes, …; if … or the vote is tied, …"
  //   each: { <choice>: [effects] }                     "For each Redhorn Pass vote, …" (`voter`: who cast it)
  //   perVoted: [effects]                               for each player or permanent with votes: it is the
  //                                                     target, `votes` how many ("that many stun counters")
  //   unvoted: [effects]                                for each player with no votes, as its controller
  // Then "Whenever players finish voting" (Erestor, Model of Unity) sees who voted for what.
  vote(game, ctx, spec) {
    const st = game.objects.get(ctx.stackUid);
    const r = st?.resolving;
    if (!r) return null;
    const v = r.vote ||= { order: seatsFrom(game, ctx.controller), i: 0, votes: [], ran: false };
    const label = (val) => (game.playerById(val) ? game.playerName(val) : game.objects.get(val) ? game.cardName(game.objects.get(val)) : spec.labels?.[val] ?? val);
    let answer = ctx.answer;
    if (!v.ran) {
      if (answer && v.i < v.order.length) {
        const pid = v.order[v.i], val = answer[0];
        v.votes.push([pid, val]);
        if (!spec.secret) game.emit('vote', { pid, text: `${game.playerName(pid)} voted for ${label(val)} (${ctx.name}).` }, { by: null, manual: false });
        v.i++;
      }
      for (; v.i < v.order.length; v.i++) {
        const pid = v.order[v.i];
        const options = voteOptions(game, ctx, spec).map((val) => ({ value: val, label: label(val), ...(game.objects.get(val)?.card && { card: game.objects.get(val).card }) }));
        if (!options.length) continue;
        const so = v.votes.length && !spec.secret ? ` (so far: ${v.votes.map(([p2, x]) => `${game.playerName(p2)} ${label(x)}`).join(', ')})` : '';
        return { wait: { pid, kind: 'resolve', private: !!spec.secret, prompt: `${ctx.name}: ${spec.secret ? 'secretly ' : ''}vote${so}`, options, min: 1, max: 1 } };
      }
      v.ran = true;
      answer = null;
      const tally = tallyOf(v.votes);
      game.emit('vote', { text: `${ctx.name}: the votes${spec.secret ? ' are revealed' : ''}: ${v.votes.map(([pid, x]) => `${game.playerName(pid)} ${label(x)}`).join(', ') || 'none'}${tally.size ? ` (${[...tally].map(([x, n]) => `${label(x)} ${n}`).join(', ')})` : ''}.` }, { by: null, manual: false });
      (game.trig ||= []).push({ type: 'voted', pid: ctx.controller, votes: v.votes.map(([pid, x]) => [pid, x]) });
    }
    const said = runSteps(game, { ...ctx, answer }, 'voteOut', () => voteSteps(game, ctx, spec, v.votes));
    if (said && typeof said === 'object') return said;
    delete r.vote;
    return said || `${ctx.name}: voted`;
  },
  // Runs effects for each player in a set, as that player ("you and each opponent who voted with you
  // may scry 2"): { forEachPlayer: { to: <who>, do: [effects] } }.
  forEachPlayer(game, ctx, spec) {
    const said = runSteps(game, ctx, `each:${spec.to}`, () => who(game, ctx, spec.to).filter((t) => isPlayerId(game, t)).flatMap((pid) => spec.do.map((eff) => ({ eff, extra: { controller: pid } }))));
    return said;
  },
  // "For each fellowship vote, the voter chooses a creature they control. You gain control of each
  // creature chosen this way, and they gain 'This creature can't attack its owner.'" (Elrond): { voterGives: true }
  voterGives(game, ctx) {
    const pid = ctx.voter;
    const mine = game.zones.battlefield.filter((u) => { const o = game.objects.get(u); return o.controller === pid && isCreature(game, o); });
    if (ctx.answer) {
      const o = game.objects.get(ctx.answer.find((u) => mine.includes(u)));
      if (!o) return null;
      if (pid !== ctx.controller) setController(game, o, ctx.controller);
      o.cantAttackOwner = true;
      return `${game.playerName(ctx.controller)} gained control of ${game.cardName(o)}`;
    }
    if (!mine.length || !pid) return null;
    return { wait: { pid, kind: 'resolve', prompt: `${ctx.name}: choose a creature you control for ${game.playerName(ctx.controller)} to gain control of`, options: mine.map((u) => ({ value: u, label: game.cardName(game.objects.get(u)), card: game.objects.get(u).card })), min: 1, max: 1 } };
  },
  // "You may …": { may: { prompt, do: [effects] } }, asked of the controller as it happens.
  may(game, ctx, spec) {
    const st = game.objects.get(ctx.stackUid)?.resolving || {};
    const key = `may:${spec.prompt}:${ctx.controller}`;
    if (!st[key]) {
      if (!ctx.answer) return { wait: { pid: ctx.controller, kind: 'resolve', prompt: `${ctx.name}: ${spec.prompt}`, always: `${ctx.name}: ${spec.prompt}`, options: [{ value: 'yes', label: 'Yes', primary: true }, { value: 'no', label: 'No' }], min: 1, max: 1 } };
      if (ctx.answer[0] !== 'yes') return `${game.playerName(ctx.controller)} declined`;
      st[key] = true;
      ctx = { ...ctx, answer: null };
    }
    const said = runSteps(game, ctx, `${key}:do`, () => spec.do.map((eff) => ({ eff, extra: {} })));
    if (said && typeof said === 'object') return said;
    delete st[key];
    return said;
  },
  // A choice between outcomes, made as it resolves: { oneOf: { prompt, options: [{ label, do: [effects] }] } }
  // ("Target creature gets +X/+X or -X/-X until end of turn": Liliana of the Dark Realms).
  oneOf(game, ctx, spec) {
    const st = game.objects.get(ctx.stackUid)?.resolving || {};
    const key = `oneOf:${spec.prompt}`;
    if (st[key] == null) {
      if (!ctx.answer) return { wait: { pid: ctx.controller, kind: 'resolve', prompt: `${ctx.name}: ${spec.prompt}`, options: spec.options.map((o, i) => ({ value: String(i), label: o.label, ...(i === 0 && { primary: true }) })), min: 1, max: 1 } };
      st[key] = Math.max(0, Math.min(spec.options.length - 1, Number(ctx.answer[0]) || 0));
      ctx = { ...ctx, answer: null };
    }
    const opt = spec.options[st[key]];
    const said = runSteps(game, ctx, `${key}:do`, () => opt.do.map((eff) => ({ eff, extra: {} })));
    if (said && typeof said === 'object') return said;
    delete st[key];
    return [`chose ${opt.label}`, said].filter(Boolean).join(': ');
  },
  // Domri, Anarch of Bolas: "Creature spells you cast this turn can't be countered."
  creaturesUncounterable(game, ctx) {
    if (game.turn) game.turn.creaturesUncounterable = { ...(game.turn.creaturesUncounterable || {}), [ctx.controller]: true };
    return `${game.playerName(ctx.controller)}'s creature spells can't be countered this turn`;
  },
  // Take an extra turn after this one.
  extraTurn(game, ctx, _v, eff) {
    const pid = eff?.to === 'target' ? ctx.targets?.[0] : ctx.controller; // "Target player takes an extra turn after this one." (Time Warp)
    if (!game.playerById(pid)) return null;
    (game.extraTurns ||= []).unshift(pid);
    return `${game.playerName(pid)} will take an extra turn`;
  },
}; }
