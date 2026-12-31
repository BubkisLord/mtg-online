// What the cards of cards/scripts-widen7.js need beyond the usual effects (31 Dec 2026).
import { putCounters } from './counters.js';
import { moveObject, zoneList, drawCards, shuffleLibrary, searchOptions } from './zones.js';
import { allStatics, characteristics, isCreature, oncePerView, scriptOf, scriptPart, keywordsOf } from './layers.js';
import { matches, manaValueOf } from './targets-filter.js';
import { staticsOf } from './statics.js';
import { record, checkIf } from './triggers.js';
import { shuffle } from './util.js';
import { EFFECTS } from './effects.js';

const COLORS = [['W', 'white'], ['U', 'blue'], ['B', 'black'], ['R', 'red'], ['G', 'green']];
const at = (game, u) => { const o = game.objects.get(u); return o?.zone === 'battlefield' ? o : null; };
const opt = (game, u) => ({ value: u, label: game.cardName(game.objects.get(u)), card: game.objects.get(u).card });
const wait = (pid, prompt, options, min, max, priv = false) => ({ wait: { pid, kind: 'resolve', private: priv, prompt, options, min, max } });
const answer = (ctx) => [].concat(ctx.answer ?? []);
const field = (game) => game.zones.battlefield.map((u) => game.objects.get(u));
const typeOf = (game, u) => String(game.card(game.objects.get(u)?.card)?.type || game.card(game.objects.get(u)?.card)?.faces?.[0]?.type || '');
const inTurnOrder = (game, pid) => { const ps = game.players, i = ps.findIndex((p) => p.id === pid); return ps.map((_, k) => ps[(i + k) % ps.length]).filter((p) => !p.lost); };
const st = (game, ctx, key) => { const r = game.objects.get(ctx.stackUid)?.resolving || (ctx.resolving ||= {}); return (r[key] ||= {}); };
const count = (game, pid, word) => field(game).filter((o) => o.controller === pid && matches(game, word, o, { controller: pid })).length;
const toBottom = (game, pid, uids) => { const lib = zoneList(game, 'library', pid); for (const u of shuffle([...uids])) { lib.splice(lib.indexOf(u), 1); lib.push(u); } };

export function widen7If(game, c, ctx) {
  if (c.eventPlayerMore) { const pid = ctx.event?.player ?? game.turn?.active; return pid !== ctx.controller && count(game, pid, c.eventPlayerMore) > count(game, ctx.controller, c.eventPlayerMore); } // Keeper of the Accord
  if (c.carpetUnused) return at(game, ctx.source)?.carpetTurn !== game.turn?.number;
  if (c.handExactly != null) return zoneList(game, 'hand', ctx.controller).length === c.handExactly;
  if (c.eventHadCounters) return Object.values(ctx.event?.snap?.counters || {}).some((n) => n > 0);
  // soulbond: the bearer is unpaired, and so is what entered (or something else you control, when the bearer did)
  if (c.unpaired) {
    const me = at(game, ctx.source), it = at(game, ctx.event?.subject ?? ctx.event?.newUid ?? ctx.event?.uid);
    return !!me && !partnerOf(game, me) && (!it || it === me ? pairable(game, me).length > 0 : pairable(game, me).includes(it.uid));
  }
  return undefined;
}
export function widen7Count(game, name, ctx) {
  const sp = game.objects.get(ctx.stackUid);
  if (name === 'smash') return (sp?.x || 0) * ((sp?.x || 0) >= 6 ? 2 : 1); // Shatterskull Smashing
  if (name === 'blast') return sp?.castFrom === 'exile' ? 5 : 2; // Delayed Blast Fireball
  if (name === 'spellsBefore') return Math.max(0, (game.objects.get(ctx.event?.uid)?.instSorcNth || 1) - 1); // Thousand-Year Storm
  throw new Error(`Unknown count widen7:${name}`);
}
export function widen7Word(game, q, o, ctx) {
  if (q === 'noPlus') return !(o.counters?.['+1/+1'] > 0); // "without a +1/+1 counter on it"
  if (q === 'soulPair') { const s = at(game, ctx.source), mate = s && partnerOf(game, s); return !!mate && (o.uid === s.uid || o.uid === mate.uid); }
  return null;
}

// ---- rules ----
// "that ability triggers an additional time": { again7: 'dying' | 'attacking' | 'colorless' | 'equipped' }. `was`: the source as it is,
// or as it last was
export function again7(game, t, was) {
  if (!field(game).some((o) => scriptPart(game, o, 'again7')) || !t.event || ['delayed', 'reflex'].includes(t.def.on)) return 0;
  const onStack = game.objects.get(t.source), src = was || (onStack?.zone === 'stack' && !onStack.ability ? onStack : null);
  if (!src || src.controller !== t.controller) return 0;
  const ev = t.event;
  return field(game).filter((o) => {
    const how = o.controller === t.controller && scriptPart(game, o, 'again7');
    if (how === 'dying') return !!was && ev.type === 'move' && ev.from === 'battlefield' && ev.to === 'graveyard' && !!ev.creature; // Teysa Karlov
    if (how === 'attacking') return !!was && ['attackers', 'attack'].includes(ev.type); // Isshin: whoever's creature attacks
    if (how === 'colorless') return src.uid !== o.uid && !(characteristics(game, src).colors || []).length; // Echoes of Eternity
    if (how === 'equipped') { // Cloud, or an Equipment attached to it
      const gear = field(game).filter((e) => e.attachedTo === o.uid && /\bEquipment\b/.test(characteristics(game, e).type));
      return !!was && gear.length > 0 && (src.uid === o.uid || gear.some((e) => e.uid === src.uid));
    }
    return false;
  }).length;
}
// Soulbond: a pair lasts while both are creatures one player controls
export function partnerOf(game, o) {
  const p = o?.pairedWith && at(game, o.pairedWith);
  return p && p.pairedWith === o.uid && p.controller === o.controller && isCreature(game, p) && isCreature(game, o) ? p : null;
}
const pairable = (game, me) => field(game).filter((o) => o.uid !== me.uid && o.controller === me.controller && isCreature(game, o) && !partnerOf(game, o)).map((o) => o.uid);
// "No more than two creatures can attack you each combat." (Crawlspace). -> the players `o` can't attack for it
export function fullOf(game, o) {
  const caps = allStatics(game).filter((s) => s.attackersMax && s.controller !== o.controller);
  return [...new Set(caps.filter((s) => field(game).filter((x) => x !== o && x.attacking === s.controller && !x.attackPerm).length >= s.attackersMax).map((s) => s.controller))];
}
export function crawlHolds(game, o, defender) {
  const full = fullOf(game, o);
  if (!full.length) return null;
  if (defender != null ? full.includes(defender) : !game.players.some((p) => !p.lost && p.id !== o.controller && !full.includes(p.id))) return `no more creatures can attack ${defender != null ? game.playerName(defender) : 'anyone'} this combat`;
  return null;
}
// Iroas: "Prevent all damage that would be dealt to attacking creatures you control."
export const attackersSafe = (game, o) => !!o?.attacking && staticsOf(game, o.controller).some((s) => s.preventToAttacking);
// Obscuring Haze: "Prevent all damage that would be dealt this turn by creatures your opponents control."
export const hazed = (game, src) => !!src && (game.turn?.haze || []).some((pid) => pid !== src.controller) && src.zone === 'battlefield' && isCreature(game, src);
// Exploration Broodship: once in each of your turns, a permanent spell from your graveyard for its cost and a land
export function broodYard(game, pid, o, card) {
  if (o?.zone !== 'graveyard' || o.owner !== pid || game.turn?.active !== pid || !card.cost && !card.faces?.[0]?.cost) return null;
  const type = card.faces?.[0]?.type || card.type || '';
  if (/\b(Land|Instant|Sorcery)\b/.test(type)) return null;
  const used = game.playerById(pid)?.yardOnce, s = staticsOf(game, pid).find((x) => x.castYardForLand && !(used?.turn === game.turn?.number && used.from.includes(x.source)));
  if (!s) return null;
  // the lands already tapped first, then the basic ones
  const worth = (x) => (x.tapped ? 0 : 2) + (/\bBasic\b/.test(characteristics(game, x).type) ? 0 : 1);
  const can = field(game).filter((x) => x.controller === pid && /\bLand\b/.test(characteristics(game, x).type)).sort((a, b) => worth(a) - worth(b)).map((x) => x.uid);
  return { alt: 'graveyard', cost: card.cost || card.faces[0].cost, from: 'graveyard', ok: can.length > 0, why: 'you have a land to sacrifice', yardOnce: s.source, sacrificeAlt: { n: 1, label: 'land', can } };
}
// "When ~ has no ice counters on it, …": a state trigger waits until the last one has left the stack
export function stateTriggers(game) {
  const out = [];
  for (const o of field(game)) {
    const def = scriptPart(game, o, 'stateTrigger');
    if (!def || o.faceDown || !checkIf(game, def.if, { controller: o.controller, source: o.uid })) continue;
    const waiting = game.zones.stack.some((u) => { const a = game.objects.get(u)?.ability; return a?.source === o.uid && a.def?.on === 'state'; }) || (game.pendingTriggers || []).some((t) => t.source === o.uid && t.def.on === 'state');
    if (!waiting) out.push({ source: o.uid, card: o.card, controller: o.controller, def: { ...def, on: 'state' }, event: { type: 'state', uid: o.uid } });
  }
  return out;
}
// "You may spend mana as though it were mana of any color to activate abilities of creatures you control." (Agatha's Soul Cauldron)
export const anyColorHere = (game, o) => o.zone === 'battlefield' && isCreature(game, o) && oncePerView(game, `anyManaForAbilities:${o.controller}`, () => staticsOf(game, o.controller).some((s) => s.anyManaForAbilities));

export function widen7Effects() { return {
  protectRune(game, ctx, _v, eff) {
    const c = answer(ctx)[0], all = [...COLORS.map(([, w]) => w), 'colorless'];
    if (!c) return wait(ctx.controller, `${ctx.name}: protection from which color, or from colorless?`, all.map((x) => ({ value: x, label: x[0].toUpperCase() + x.slice(1) })), 1, 1);
    return all.includes(c) ? EFFECTS.grantKeyword(game, ctx, `protection from ${c}`, eff) : null;
  },
  // Kinnan: a non-Human creature card from the top five onto the battlefield, the rest under the library
  kinnanDig(game, ctx, n) {
    const pid = ctx.controller, top = zoneList(game, 'library', pid).slice(0, n), fits = top.filter((u) => /\bCreature\b/.test(typeOf(game, u)) && !/\bHuman\b/.test(typeOf(game, u)));
    if (!top.length) return null;
    if (!ctx.answer) return wait(pid, `${ctx.name}: you looked at ${top.map((u) => game.cardName(game.objects.get(u))).join(', ')}. Put a non-Human creature card onto the battlefield?`, fits.map((u) => opt(game, u)), 0, Math.min(1, fits.length), true);
    const u = answer(ctx).find((x) => fits.includes(x));
    const obj = u && moveObject(game, game.objects.get(u), 'battlefield', { by: null, quiet: true, controller: pid }).obj;
    toBottom(game, pid, top.filter((x) => x !== u));
    return obj ? `${game.playerName(pid)} put ${game.cardName(obj)} onto the battlefield` : `${game.playerName(pid)} put nothing onto the battlefield`;
  },
  // "Populate": a copy of a creature token you control
  populate(game, ctx) {
    const mine = field(game).filter((o) => o.controller === ctx.controller && o.token && isCreature(game, o)).map((o) => o.uid);
    if (!mine.length) return 'no creature token to populate';
    if (mine.length > 1 && !ctx.answer) return wait(ctx.controller, `${ctx.name}: populate: copy which creature token?`, mine.map((u) => opt(game, u)), 1, 1);
    const u = mine.length > 1 ? answer(ctx).find((x) => mine.includes(x)) : mine[0];
    return u ? EFFECTS.copyToken(game, { ...ctx, targets: [u] }, 1, { to: 'target' }) : null;
  },
  airbendOthers(game, ctx) {
    const uids = field(game).filter((o) => isCreature(game, o) && !ctx.targets?.includes(o.uid)).map((o) => o.uid);
    return uids.length ? EFFECTS.airbend(game, { ...ctx, targets: uids }, true, { to: 'target' }) : null;
  },
  soulCauldron(game, ctx) {
    const o = game.objects.get(ctx.targets?.[0]);
    if (o?.zone !== 'graveyard') return null;
    const creature = /\bCreature\b/.test(typeOf(game, o.uid)), name = game.cardName(o);
    const { obj } = moveObject(game, o, 'exile', { by: null, quiet: true });
    if (obj) obj.exiledWith = ctx.source;
    if (obj && creature) EFFECTS.reflex(game, ctx, { target: 'creature.you', text: 'Put a +1/+1 counter on target creature you control.', do: [{ addCounter: 1 }] });
    return `exiled ${name}`;
  },
  carpetMana(game, ctx) {
    const o = at(game, ctx.source), p = game.playerById(ctx.controller), them = ctx.targets?.[0], n = count(game, them, 'permanent.Island');
    if (!n || !p || (o && o.carpetTurn === game.turn?.number)) return null;
    if (!ctx.answer) return wait(p.id, `${ctx.name}: add ${n} mana of which color? (${game.playerName(them)} controls ${n} Island${n === 1 ? '' : 's'})`, [...COLORS.map(([c, w]) => ({ value: c, label: w[0].toUpperCase() + w.slice(1) })), { value: 'no', label: 'None now' }], 1, 1);
    const c = answer(ctx)[0];
    if (!COLORS.some(([x]) => x === c)) return 'no mana added';
    if (o) o.carpetTurn = game.turn?.number;
    return EFFECTS.addMana(game, ctx, `{${c}}`.repeat(n), {});
  },
  // Bonehoard Dracosaur
  dracosaur(game, ctx, n) {
    const top = zoneList(game, 'library', ctx.controller).slice(0, n), land = top.some((u) => /\bLand\b/.test(typeOf(game, u))), other = top.some((u) => !/\bLand\b/.test(typeOf(game, u)));
    return [EFFECTS.impulse(game, ctx, n, {}),
      land && EFFECTS.createToken(game, ctx, { name: 'Dinosaur', pt: [3, 1], colors: ['R'], types: 'Token Creature — Dinosaur', keywords: [], text: '' }, {}),
      other && EFFECTS.createToken(game, ctx, { kind: 'Treasure', n: 1 }, {})].filter(Boolean).join(', ') || null;
  },
  yearStorm(game, ctx, n) { return n > 0 ? EFFECTS.copyEventSpellN(game, ctx, n) : null; },
  copyEventAbility(game, ctx) { return EFFECTS.copyTargetAbility(game, { ...ctx, targets: [ctx.event?.stackUid] }); },
  // Gifts Ungiven: up to four differently named cards; the opponent sends two of them to the graveyard
  giftsUngiven(game, ctx) {
    const s = st(game, ctx, 'gifts'), pid = ctx.controller, foe = ctx.targets?.[0];
    if (!s.found) {
      const opts = searchOptions(game, pid, { type: '', n: 4, diffNames: true });
      if (!ctx.answer) return wait(pid, `${ctx.name}: find up to four cards with different names`, opts, 0, Math.min(4, opts.length), true);
      s.found = answer(ctx).filter((u) => opts.some((o) => o.value === u)).slice(0, 4);
      ctx = { ...ctx, answer: null };
      game.emit('reveal', { pid, text: `${game.playerName(pid)} revealed ${s.found.map((u) => game.cardName(game.objects.get(u))).join(', ') || 'nothing'}.` }, { by: null });
    }
    if (s.found.length > 2 && !ctx.answer) return wait(foe, `${ctx.name}: choose two cards for ${game.playerName(pid)}'s graveyard. The rest go to their hand.`, s.found.map((u) => opt(game, u)), 2, 2);
    const yard = s.found.length > 2 ? answer(ctx).filter((u) => s.found.includes(u)).slice(0, 2) : s.found, hand = s.found.filter((u) => !yard.includes(u));
    const names = (us) => us.map((u) => game.cardName(game.objects.get(u))).join(' and ') || 'nothing', said = `${names(yard)} went to the graveyard, ${names(hand)} to ${game.playerName(pid)}'s hand`;
    for (const u of yard) moveObject(game, game.objects.get(u), 'graveyard', { by: null, quiet: true });
    for (const u of hand) moveObject(game, game.objects.get(u), 'hand', { by: null, quiet: true });
    shuffleLibrary(game, pid);
    return said;
  },
  darkDeal(game, ctx) {
    const order = inTurnOrder(game, ctx.controller).map((p) => p.id), had = {};
    for (const pid of order) {
      const hand = [...zoneList(game, 'hand', pid)];
      had[pid] = hand.length;
      for (const u of hand) moveObject(game, game.objects.get(u), 'graveyard', { by: pid, quiet: true });
      if (hand.length) record(game, { type: 'discards', pid, n: hand.length });
    }
    for (const pid of order) if (had[pid] > 1) drawCards(game, pid, had[pid] - 1, { by: null, source: ctx });
    return order.map((pid) => `${game.playerName(pid)} discarded ${had[pid]} and drew ${Math.max(0, had[pid] - 1)}`).join(', ');
  },
  soulbond(game, ctx) {
    const me = at(game, ctx.source), it = at(game, ctx.event?.subject ?? ctx.event?.newUid ?? ctx.event?.uid);
    if (!me || me.controller !== ctx.controller || partnerOf(game, me)) return null;
    const can = pairable(game, me).filter((u) => !it || it === me || u === it.uid);
    if (!can.length) return null;
    if (!ctx.answer) return wait(ctx.controller, `${ctx.name}: pair it with another creature for as long as you control both?`, can.map((u) => opt(game, u)), 0, 1);
    const mate = at(game, answer(ctx).find((u) => can.includes(u)));
    if (!mate) return 'not paired';
    me.pairedWith = mate.uid; mate.pairedWith = me.uid;
    return `${game.cardName(me)} is paired with ${game.cardName(mate)}`;
  },
  blinkSource(game, ctx) { return EFFECTS.blink(game, { ...ctx, targets: [ctx.source] }); },
  // Resourceful Defense: any number of counters from the first target onto the second
  moveCounters(game, ctx) {
    const [a, b] = (ctx.targets || []).map((u) => at(game, u));
    if (!a || !b || a === b) return null;
    const all = Object.entries(a.counters || {}).flatMap(([k, n]) => Array.from({ length: Math.min(Math.max(0, n), 40) }, (_, i) => ({ value: `${k}#${i}`, label: k })));
    if (!all.length) return `${game.cardName(a)} has no counters`;
    if (!ctx.answer) return wait(ctx.controller, `${ctx.name}: move which counters from ${game.cardName(a)} onto ${game.cardName(b)}?`, all, 0, all.length);
    const by = {};
    for (const v of new Set(answer(ctx))) if (all.some((x) => x.value === v)) { const k = v.slice(0, v.lastIndexOf('#')); by[k] = (by[k] || 0) + 1; }
    for (const [k, n] of Object.entries(by)) { a.counters[k] -= n; if (!(a.counters[k] > 0)) delete a.counters[k]; putCounters(game, b, k, n, ctx.controller); }
    return Object.keys(by).length ? `moved ${Object.entries(by).map(([k, n]) => `${n} ${k}`).join(', ')} from ${game.cardName(a)} onto ${game.cardName(b)}` : 'no counters moved';
  },
  maritLage(game, ctx) {
    const o = at(game, ctx.source);
    if (!o || o.controller !== ctx.controller) return null;
    const said = EFFECTS.sacrificeUid(game, ctx, o.uid);
    return [said, EFFECTS.createToken(game, ctx, { name: 'Marit Lage', pt: [20, 20], colors: ['B'], types: 'Token Legendary Creature — Avatar', keywords: ['flying', 'indestructible'], text: 'Flying, indestructible' }, {})].filter(Boolean).join(', ');
  },
  haze(game, ctx) { if (game.turn) (game.turn.haze ||= []).push(ctx.controller); return `damage from creatures ${game.playerName(ctx.controller)}'s opponents control is prevented this turn`; },
  // Invasion of Ikoria: a non-Human creature card with mana value X or less, from the library or the graveyard
  ikoriaSearch(game, ctx, x) {
    const pid = ctx.controller, fits = (zone) => searchOptions(game, pid, { type: 'Creature', mvLe: x }, zone).filter((v) => !/\bHuman\b/.test(typeOf(game, v.value)));
    const lib = fits('library'), yard = fits('graveyard');
    if (!ctx.answer) return wait(pid, `${ctx.name}: put which non-Human creature card onto the battlefield?`, [...yard.map((v) => ({ ...v, label: `${v.label} (graveyard)` })), ...lib], 0, 1, true);
    const u = answer(ctx)[0], ok = [...yard, ...lib].some((v) => v.value === u), obj = ok && moveObject(game, game.objects.get(u), 'battlefield', { by: null, quiet: true, controller: pid }).obj;
    if (!yard.some((v) => v.value === u)) shuffleLibrary(game, pid);
    return obj ? `${game.cardName(obj)} entered the battlefield` : `${game.playerName(pid)} found nothing`;
  },
  elixirShuffle(game, ctx) {
    const o = at(game, ctx.source), pid = ctx.controller;
    if (o) moveObject(game, o, 'library', { by: null, quiet: true });
    const yard = [...zoneList(game, 'graveyard', pid)];
    for (const u of yard) moveObject(game, game.objects.get(u), 'library', { by: null, quiet: true });
    for (const p of new Set([pid, o?.owner].filter(Boolean))) shuffleLibrary(game, p);
    return `${game.playerName(pid)} shuffled their graveyard (${yard.length})${o ? ` and ${game.cardName(o)}` : ''} into their library`;
  },
  // Odric: "The same is true for …": each listed keyword one of your creatures has, for all of them
  shareListed(game, ctx, words) {
    const mine = field(game).filter((o) => o.controller === ctx.controller && isCreature(game, o)), have = words.filter((k) => mine.some((o) => keywordsOf(game, o).has(k)));
    if (!have.length) return null;
    for (const o of mine) o.temp.keywords = [...new Set([...(o.temp.keywords || []), ...have])];
    return `${game.playerName(ctx.controller)}'s creatures gain ${have.join(', ')} until end of turn`;
  },
  // Sneak Attack
  sneakIn(game, ctx) {
    const pid = ctx.controller, can = zoneList(game, 'hand', pid).filter((u) => /\bCreature\b/.test(typeOf(game, u)));
    if (!can.length) return 'no creature card in hand';
    if (!ctx.answer) return wait(pid, `${ctx.name}: put a creature card from your hand onto the battlefield?`, can.map((u) => opt(game, u)), 0, 1, true);
    const u = answer(ctx).find((x) => can.includes(x)), obj = u && moveObject(game, game.objects.get(u), 'battlefield', { by: null, quiet: true, controller: pid }).obj;
    if (!obj) return `${game.playerName(pid)} put nothing onto the battlefield`;
    obj.keywordsKept = [...new Set([...(obj.keywordsKept || []), 'haste'])];
    (game.delayed ||= []).push({ step: 'end', afterTurn: -1, controller: pid, card: null, do: [{ sacrificeUid: obj.uid }], text: `${ctx.name}: sacrifice ${game.cardName(obj)}` });
    return `${game.cardName(obj)} entered with haste`;
  },
}; }
