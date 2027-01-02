// What the cards of cards/scripts-widen5.js need beyond the usual effects (30 Dec 2026).
import { putCounters } from './counters.js';
import { moveObject, drawCards } from './zones.js';
import { allStatics, characteristics, isCreature, oncePerView, scriptOf } from './layers.js';
import { matches, manaValueOf } from './targets-filter.js';
import { staticsOf } from './statics.js';
import { unpreventable } from './effects-played.js';
import { staggered } from './effects-widen12.js';
import { EFFECTS, dealDamage } from './effects.js';
import { late } from './loaded-rules.js';

const at = (game, u) => { const o = game.objects.get(u); return o?.zone === 'battlefield' ? o : null; };
const opt = (game, u) => ({ value: u, label: game.cardName(game.objects.get(u)), card: game.objects.get(u).card });
const wait = (pid, prompt, options, min, max) => ({ wait: { pid, kind: 'resolve', prompt, options, min, max } });
const answer = (ctx) => [].concat(ctx.answer ?? []);
const field = (game) => game.zones.battlefield.map((u) => game.objects.get(u));
const COLOR = { W: 'white', U: 'blue', B: 'black', R: 'red', G: 'green' };

export function widen5If(game, c, ctx) {
  const me = game.objects.get(ctx.source);
  if (c.selfAttached) return !!at(game, me?.attachedTo); // reconfigure
  if (c.attachedToCreature) return !!at(game, me?.attachedTo); // The Reality Chip, Conqueror's Flail: Equipment comes off anything that isn't a creature (triggers.js), and asking whether it is one would read every effect again
  if (c.yourCombat) return game.turn?.active === ctx.controller && ['beginCombat', 'attackers', 'blockers', 'firstStrike', 'damage', 'endCombat'].includes(game.turn.step); // Great Train Heist
  if (c.eventPlayerIs) return ctx.event?.player === c.eventPlayerIs;
  return undefined;
}
export function widen5Count(game, name, ctx) {
  if (name === 'othersMv') return field(game).filter((o) => o.controller === ctx.controller && o.uid !== ctx.source).reduce((n, o) => n + manaValueOf(game, o), 0); // Summon: Bahamut
  throw new Error(`Unknown count widen5:${name}`);
}

// ---- damage ----
// Gisela, Blade of Goldnight: damage to `hit` (a player) or what they control is doubled for each one an opponent of theirs has, and
// half of it, rounded up, is prevented for each one of their own
export function goldnight(game, n, hit) {
  if (!(n > 0) || hit == null) return n;
  n = staggered(game, n, hit); // Lightning, Army of One
  for (const s of allStatics(game)) if (s.goldnight && s.controller !== hit) n *= 2;
  if (!unpreventable(game)) for (const s of allStatics(game)) if (s.goldnight && s.controller === hit) n = Math.floor(n / 2);
  return n;
}
// Deflecting Palm: the shield waiting for damage to `pid` from the source `uid`; and what happens when it comes
export const palmFor = (game, pid, uid) => (uid && (game.turn?.palms || []).find((x) => x.pid === pid && x.uid === uid)) || null;
export function palmed(game, pid, uid, n) {
  const palm = n > 0 && palmFor(game, pid, uid);
  if (!palm) return false;
  game.turn.palms = game.turn.palms.filter((x) => x !== palm);
  const src = game.objects.get(uid), to = src?.controller ?? palm.controller;
  const said = to && !game.playerById(to)?.lost ? dealDamage(game, null, to, n, { controller: pid, source: null, targets: [], part: {}, name: 'Deflecting Palm' }) : null;
  game.emit('note', { text: `Deflecting Palm prevented ${n} damage to ${game.playerName(pid)}${said ? `: ${said}` : ''}.` }, { by: null, manual: false });
  return true;
}

// ---- costs and mana ----
// K'rrik: "For each {B} in a cost, you may pay 2 life rather than pay that mana." (the mana first, as for a Phyrexian symbol)
export function blackByLife(game, pid, cost) {
  if (!cost.pips.some((p) => p.kind === 'mana' && p.colors.includes('B')) || !staticsOf(game, pid).some((s) => s.blackByLife)) return cost;
  return { ...cost, pips: cost.pips.map((p) => (p.kind === 'mana' && p.colors.includes('B') ? { ...p, kind: 'phyrexian' } : p)) };
}
// Muldrotha: a permanent type of the card not yet used this turn, as `source:Type` (sandbox.js marks it in p.yardOnce)
export function tideSlot(game, pid, type) {
  const used = game.playerById(pid)?.yardOnce, gone = used?.turn === game.turn?.number ? used.from : [];
  const kinds = ['Artifact', 'Battle', 'Creature', 'Enchantment', 'Planeswalker'].filter((k) => new RegExp(`\\b${k}\\b`).test(type || ''));
  if (!kinds.length) return null;
  for (const s of staticsOf(game, pid)) if (s.castTypesFromYard) { const k = kinds.find((x) => !gone.includes(`${s.source}:${x}`)); if (k) return `${s.source}:${k}`; }
  return null;
}
export const manaTimes = (game, pid) => oncePerView(game, `manaTimes:${pid}`, () => 3 ** staticsOf(game, pid).filter((s) => s.tripleMana).length); // Nyxbloom Ancient
// Marvin: the creatures you control with another name, whose abilities it has (none of them another such mimic)
export function mimicked(game, o) {
  if (o.zone !== 'battlefield' || !scriptOf(game, o)?.borrowActivated?.allies) return [];
  const { name } = characteristics(game, o);
  return field(game).filter((x) => x.controller === o.controller && x !== o && !x.faceDown && isCreature(game, x) && characteristics(game, x).name !== name && !scriptOf(game, x)?.borrowActivated?.allies);
}
// Tekuthal: "Remove three counters from among other artifacts, creatures, and planeswalkers you control". Every counter that could go,
// the ones that hurt first, then those of whatever has the most
export function countersAmong(game, pid, o, def) {
  const HURTS = ['-1/-1', 'stun', 'finality'], out = [];
  for (const x of field(game)) if (matches(game, def.countersAmong.filter, x, { controller: pid, source: o.uid })) {
    const all = Object.values(x.counters || {}).reduce((a, b) => a + b, 0);
    for (const [kind, n] of Object.entries(x.counters || {})) for (let i = 0; i < n && (!def.countersAmong.kind || def.countersAmong.kind === kind); i++) out.push({ x, kind, rank: (HURTS.includes(kind) ? 1000 : kind === 'loyalty' ? -100 : 0) + all - i });
  }
  return out.sort((a, b) => b.rank - a.rank);
}
export function spendAmong(game, pid, o, def) {
  for (const { x, kind } of countersAmong(game, pid, o, def).slice(0, def.countersAmong.n)) { x.counters[kind] -= 1; if (!x.counters[kind]) delete x.counters[kind]; }
}

// ---- targeting and triggers ----
// "hexproof from [a color]" until end of turn (Skrelv): not the target of an opponent's spell or ability from a source of that color
export function hexproofFrom(game, t, src) {
  const cs = t.temp?.hexproofFrom;
  return !!cs?.length && !!src && (characteristics(game, src).colors || []).some((c) => cs.includes(c));
}
// Elesh Norn, Mother of Machines. What isn't a trigger is left alone: "As ~ enters, choose …", riot, a Saga's chapters.
const byEntering = (t) => t.event?.type === 'move' && t.event.to === 'battlefield' && t.def.on !== 'chapter' && !/^(?:As |Riot\b)/.test(t.def.text || '');
const permanent = (game, t) => at(game, t.source) || (t.source && t.source === t.event?.newUid ? game.objects.get(t.source) : null);
export function nornStops(game, t) {
  if (late.noEntryTriggers?.(game, t) && byEntering(t)) return true; // Torpor Orb, Doorkeeper Thrull
  return byEntering(t) && !!permanent(game, t) && allStatics(game).some((s) => s.entersCauseNothing && s.controller !== t.controller);
}
export function nornAgain(game, t) {
  return byEntering(t) && permanent(game, t) ? staticsOf(game, t.controller).filter((s) => s.entersCauseNothing).length : 0;
}

export function widen5Effects() { return {
  // "create a token that's a copy of" needs the new permanent: the creature that died, back with a Wicked Role on it (Not Dead After All)
  returnWithRole(game, ctx, kind) {
    const o = game.objects.get(ctx.event?.uid);
    if (o?.zone !== 'graveyard') return null;
    const { obj } = moveObject(game, o, 'battlefield', { by: null, quiet: true, controller: o.owner });
    if (!obj) return null;
    obj.tapped = true;
    return [`${game.cardName(obj)} returned to the battlefield tapped`, EFFECTS.role(game, { ...ctx, targets: [obj.uid] }, kind, { to: 'target' })].filter(Boolean).join('; ');
  },
  crystalReturn(game, ctx) {
    const can = (game.zones.exile || []).filter((u) => { const o = game.objects.get(u); return o?.exiledWith === ctx.source && /\bCreature\b/.test(game.card(o.card)?.type || ''); });
    if (!can.length) return 'no creature card is exiled with it';
    if (!ctx.answer) return wait(ctx.controller, `${ctx.name}: put which creature card onto the battlefield?`, can.map((u) => opt(game, u)), 1, 1);
    const u = answer(ctx).find((x) => can.includes(x));
    const obj = u && moveObject(game, game.objects.get(u), 'battlefield', { by: null, quiet: true, controller: ctx.controller }).obj;
    if (!obj) return null;
    obj.tapped = true;
    putCounters(game, obj, '+1/+1', 2, ctx.controller);
    return `${game.cardName(obj)} entered the battlefield tapped with two +1/+1 counters`;
  },
  // Charismatic Conqueror: the player whose permanent entered taps it, or you get a Vampire
  tapOrVampire(game, ctx) {
    const o = at(game, ctx.event?.subject), pid = ctx.event?.controller;
    if (o && !o.tapped && pid && !game.playerById(pid)?.lost && !ctx.answer) return wait(pid, `${ctx.name}: tap ${game.cardName(o)}? If you don't, ${game.playerName(ctx.controller)} creates a 1/1 Vampire with lifelink.`, [{ value: 'tap', label: `Tap ${game.cardName(o)}`, primary: true }, { value: 'no', label: "Don't tap it" }], 1, 1);
    if (o && !o.tapped && answer(ctx)[0] === 'tap') { o.tapped = true; return `${game.playerName(pid)} tapped ${game.cardName(o)}`; }
    return EFFECTS.createToken(game, ctx, { name: 'Vampire', pt: [1, 1], colors: ['W'], types: 'Token Creature — Vampire', keywords: ['lifelink'], text: 'Lifelink' }, {});
  },
  everyTypeEot(game, ctx) {
    for (const o of field(game)) if (o.controller === ctx.controller && isCreature(game, o)) (o.temp ||= {}).everyType = true;
    return `${game.playerName(ctx.controller)}'s creatures are every creature type this turn`;
  },
  insight(game, ctx) {
    const o = at(game, ctx.targets?.[0]);
    if (!o) return null;
    const name = game.cardName(o);
    return EFFECTS.emblemThisTurn(game, ctx, { text: `Whenever ${name} deals combat damage to a player or planeswalker, draw that many cards.`, triggers: [{ on: 'watchedHits', uids: [o.uid], text: `${name} dealt combat damage: draw that many cards.`, do: [{ draw: { forEach: 'eventN', times: 1 } }] }] });
  },
  trainHeist(game, ctx) {
    const pid = ctx.targets?.find((t) => game.playerById(t));
    if (!pid) return null;
    return EFFECTS.emblemThisTurn(game, ctx, { text: `Whenever a creature you control deals combat damage to ${game.playerName(pid)}, create a tapped Treasure token.`, triggers: [{ on: 'combatDamagePlayer', who: 'creature.you', if: { ability: { eventPlayerIs: pid } }, text: 'Create a tapped Treasure token.', do: [{ createToken: { kind: 'Treasure', tapped: true } }] }] });
  },
  // Skrelv: a color, then toxic 1, hexproof from it and unblockable by it for the target
  skrelv(game, ctx) {
    const o = at(game, ctx.targets?.[0]);
    if (!o) return null;
    if (!ctx.answer) return wait(ctx.controller, `${ctx.name}: choose a color for ${game.cardName(o)}`, Object.entries(COLOR).map(([value, label]) => ({ value, label: label[0].toUpperCase() + label.slice(1) })), 1, 1);
    const c = answer(ctx)[0];
    if (!COLOR[c]) return null;
    const t = (o.temp ||= {});
    t.toxic = (t.toxic || 0) + 1; t.hexproofFrom = [...(t.hexproofFrom || []), c]; t.noBlockersColor = [...(t.noBlockersColor || []), c];
    return `${game.cardName(o)} gained toxic 1 and hexproof from ${COLOR[c]}, and ${COLOR[c]} creatures can't block it this turn`;
  },
  // [4, 3, 3]: that much damage to the first, second, third target as they were chosen (Drakuseth)
  damageInOrder(game, ctx, amounts) {
    const chosen = game.objects.get(ctx.stackUid)?.targets || ctx.targets, src = at(game, ctx.source);
    return chosen.map((t, i) => (ctx.targets.includes(t) ? dealDamage(game, src, t, amounts[i] || 0, ctx) : null)).filter(Boolean).join(', ') || null;
  },
  deflectingPalm(game, ctx) {
    const mine = (o) => o.controller === ctx.controller;
    const can = [...game.zones.stack.filter((u) => u !== ctx.stackUid && !game.objects.get(u).ability), ...field(game).sort((a, b) => mine(a) - mine(b) || !!b.attacking - !!a.attacking).map((o) => o.uid)];
    if (!can.length) return 'there is no source to choose';
    if (!ctx.answer) return wait(ctx.controller, `${ctx.name}: choose the source whose next damage to you is prevented`, can.map((u) => ({ ...opt(game, u), label: `${game.cardName(game.objects.get(u))}${mine(game.objects.get(u)) ? '' : ` (${game.playerName(game.objects.get(u).controller)}'s)`}` })), 1, 1);
    const o = game.objects.get(answer(ctx).find((u) => can.includes(u)));
    if (!o || !game.turn) return null;
    (game.turn.palms ||= []).push({ pid: ctx.controller, uid: o.uid, controller: o.controller });
    return `the next damage ${game.cardName(o)} would deal to ${game.playerName(ctx.controller)} this turn is prevented`;
  },
  // Nezahal: exiled until the next end step, then back tapped
  exileSelfTillEnd(game, ctx) { const o = at(game, ctx.source); return o ? EFFECTS.exileTillEndTapped(game, { ...ctx, targets: [o.uid] }) : null; },
  // "If this is the fourth time this ability has resolved this turn, transform Sephiroth."
  transformOnNth(game, ctx, n) {
    const o = at(game, ctx.source);
    if (!o) return null;
    o.resolvedNth = { turn: game.turn?.number, n: o.resolvedNth?.turn === game.turn?.number ? o.resolvedNth.n + 1 : 1 };
    return o.resolvedNth.n === n ? EFFECTS.transformSelf(game, ctx) : null;
  },
  // "you may sacrifice any number of other creatures. If you do, draw that many cards."
  sacrificeAnyDraw(game, ctx, filter) {
    const can = field(game).filter((o) => o.controller === ctx.controller && matches(game, filter, o, { controller: ctx.controller, source: ctx.source })).map((o) => o.uid);
    if (!can.length) return 'nothing to sacrifice';
    if (!ctx.answer) return wait(ctx.controller, `${ctx.name}: sacrifice any number of other creatures to draw that many cards`, can.map((u) => opt(game, u)), 0, can.length);
    const gone = answer(ctx).filter((u) => can.includes(u)), names = gone.map((u) => game.cardName(game.objects.get(u)));
    for (const u of gone) moveObject(game, game.objects.get(u), 'graveyard', { by: ctx.controller, quiet: true, sacrifice: true });
    if (!gone.length) return 'nothing was sacrificed';
    drawCards(game, ctx.controller, gone.length, { by: null, source: ctx });
    return `${game.playerName(ctx.controller)} sacrificed ${names.join(', ')} and drew ${gone.length}`;
  },
}; }
