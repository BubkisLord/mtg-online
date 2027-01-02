// What the cards of cards/scripts-widen8.js need beyond the usual effects (31 Dec 2026).
import { putCounters } from './counters.js';
import { moveObject, zoneList, drawCards, millCards, creatureTypesOf } from './zones.js';
import { allStatics, characteristics, isCreature, oncePerView, scriptPart } from './layers.js';
import { matches, manaValueOf } from './targets-filter.js';
import { staticsOf } from './statics.js';
import { record } from './triggers.js';
import { shuffle, blocksOf } from './util.js';
import { sacOk } from './effects-widen6.js';
import { phaseOut } from './phasing.js';
import { auraHome } from './effects-precon.js';
import { EFFECTS, dealDamage } from './effects.js';
import { late } from './loaded-rules.js';

const at = (game, u) => { const o = game.objects.get(u); return o?.zone === 'battlefield' ? o : null; };
const opt = (game, u) => ({ value: u, label: game.cardName(game.objects.get(u)), card: game.objects.get(u).card });
const wait = (pid, prompt, options, min, max, priv = false) => ({ wait: { pid, kind: 'resolve', private: priv, prompt, options, min, max } });
const answer = (ctx) => [].concat(ctx.answer ?? []);
const field = (game) => game.zones.battlefield.map((u) => game.objects.get(u));
const cardOf = (game, o) => game.card(o?.card);
const typeOf = (game, o) => String(cardOf(game, o)?.type || cardOf(game, o)?.faces?.[0]?.type || '');
const names = (game, objs) => objs.map((o) => game.cardName(o)).join(', ');
const inTurnOrder = (game, pid) => { const ps = game.players, i = ps.findIndex((p) => p.id === pid); return ps.map((_, k) => ps[(i + k) % ps.length]).filter((p) => !p.lost); };
const foes = (game, pid) => game.players.filter((p) => !p.lost && p.id !== pid);
const st = (game, ctx, key) => { const r = game.objects.get(ctx.stackUid)?.resolving || (ctx.resolving ||= {}); return (r[key] ||= {}); };
const yard = (game, pid, word) => zoneList(game, 'graveyard', pid).filter((u) => new RegExp(`\\b${word}\\b`).test(typeOf(game, game.objects.get(u))));
const toBottom = (game, pid, uids) => { const lib = zoneList(game, 'library', pid); for (const u of shuffle([...uids])) { lib.splice(lib.indexOf(u), 1); lib.push(u); } };
const discarded = (game, pid, u) => { const { obj } = moveObject(game, game.objects.get(u), 'graveyard', { by: pid, quiet: true }); record(game, { type: 'discards', pid, n: 1 }); return obj; };
const ofType = (game, o, t) => { const c = cardOf(game, o); return new RegExp(`\\b${t}\\b`).test((typeOf(game, o) || o?.token?.types || '')) || [...(c?.keywords || []), ...(c?.faces?.[0]?.keywords || []), ...(o?.token?.keywords || [])].some((k) => /^changeling$/i.test(k)); };

export function widen8If(game, c, ctx) {
  if (c.notYourTurn) return game.turn?.active !== ctx.controller;
  if (c.solved) return !!at(game, ctx.source)?.solved;
  if (c.unsolvedWith) return !at(game, ctx.source)?.solved && field(game).filter((o) => o.controller === ctx.controller && matches(game, c.unsolvedWith.filter, o, { controller: ctx.controller })).length >= c.unsolvedWith.n;
  if (c.leftAlive) return ctx.event?.to == null || ctx.event.to !== 'graveyard'; // read as it triggers
  if (c.discardedNonland) return game.objects.get(ctx.stackUid)?.discardedLand === false;
  if (c.descended) return !!game.turn?.descended?.[ctx.controller];
  if (c.redBurned != null) return (game.turn?.redBurn?.[ctx.controller] || 0) >= c.redBurned;
  return undefined;
}
export function widen8Count(game, name, ctx) {
  if (name === 'allCounters') { const o = at(game, ctx.source); return Object.values((o ? o.counters : game.objects.get(ctx.stackUid)?.countersWere) || {}).reduce((n, k) => n + k, 0); } // Twitching Doll, sacrificed to pay
  if (name === 'exileMv') return Math.max(0, ...(game.zones.exile || []).map((u) => game.objects.get(u)).filter(Boolean).map((o) => manaValueOf(game, o))); // Ulamog, the Defiler
  if (name === 'foesDrewTwo') return foes(game, ctx.controller).filter((p) => (game.turn?.drawn?.[p.id] || 0) >= 2).length;
  if (name === 'foesTwoLands') return foes(game, ctx.controller).filter((p) => (game.turn?.typesEntered?.[p.id] || []).filter((t) => /\bLand\b/.test(t)).length >= 2).length;
  throw new Error(`Unknown count widen8:${name}`);
}
export function widen8Word(game, q, o, ctx) {
  if (q === 'notHistoric') return !matches(game, 'permanent.historic', o, ctx);
  if (q === 'notLegendary') return !matches(game, 'permanent.Legendary', o, ctx);
  if (q === 'enteredThisTurn') return o.enteredTurn === game.turn?.number;
  if (q === 'mvLeSource') { const s = at(game, ctx.source); return !!s && manaValueOf(game, o) <= Math.max(0, characteristics(game, s).power || 0); } // Alesha
  // Sting: "as long as it's blocking or blocked by a Goblin or Orc" (by their printed types: this is asked while keywords are worked out)
  if (q === 'fightsOrcs') return [...blocksOf(o).map((u) => at(game, u)), ...(o.attacking ? field(game).filter((x) => blocksOf(x).includes(o.uid)) : [])].some((x) => x && ofType(game, x, '(?:Goblin|Orc)'));
  if (q === 'canWeld') return o.zone === 'battlefield' ? yard(game, o.controller, 'Artifact').length > 0 : field(game).some((x) => x.controller === o.owner && /\bArtifact\b/.test(characteristics(game, x).type)); // Goblin Welder
  return null;
}

// ---- rules ----
// Goblin Welder: the card is in the graveyard of the player who controls the artifact
export const weldOk = (game, a, c) => { const x = game.objects.get(a), y = game.objects.get(c); return !!x && !!y && x.controller === y.owner; };
// "Your opponents can't cast spells with even mana values. (Zero is even.)" (Void Winnower). `x`: what X is, or null while it isn't chosen
// yet (then only a spell no X makes odd is stopped). -> why not, or null
export function evenBarred(game, pid, face, x = null) {
  { const no = late.tooDear?.(game, pid, face, x); if (no) return no; } // Lavinia, Azorius Renegade
  const low = Math.max(-1, ...allStatics(game).filter((s) => s.noLowSpells != null && s.controller !== pid).map((s) => s.noLowSpells)), even = allStatics(game).some((s) => s.noEvenSpells && s.controller !== pid);
  if (!even && low < 0) return null;
  let n = 0, xs = 0;
  for (const [, s] of String(face?.cost || '').matchAll(/\{([^}]+)\}/g)) { if (/^[XYZ]$/.test(s)) xs++; else n += /^\d+$/.test(s) ? Number(s) : s.startsWith('2/') ? 2 : 1; }
  if (low >= 0 && !(x == null && xs) && n + xs * (x || 0) <= low) return `only with mana value ${low + 1} or greater`; // Brisela, Voice of Nightmares
  if (!even) return null;
  if (x == null && xs % 2) return null;
  return (n + xs * (x || 0)) % 2 ? null : 'only with an odd mana value (Void Winnower)';
}
// "You may cast a legendary sorcery only if you control a legendary creature or planeswalker."
export const legendNeeded = (game, pid, type) => (/\bLegendary\b.*\b(Instant|Sorcery)\b/.test(type || '') && !field(game).some((o) => { const t = o.controller === pid ? characteristics(game, o).type : ''; return /\bLegendary\b/.test(t) && /\b(Creature|Planeswalker)\b/.test(t); }) ? 'only while you control a legendary creature or planeswalker' : null);
// Caduceus: "Prevent all damage that would be dealt to this creature" from what is attached to it
export const hostSafe = (game, o) => !!o && allStatics(game).some((s) => s.preventToHost && game.objects.get(s.source)?.attachedTo === o.uid);
// "If a source you control would deal noncombat damage to an opponent or a permanent an opponent controls, it deals that much plus 2."
// (Artist's Talent), then Ojer Axonil: a red source's damage to an opponent is his power when it would be less
export const noncombatPlus = (game, pid) => staticsOf(game, pid).reduce((n, s) => n + (s.noncombatPlus || 0), 0);
export function redAtLeast(game, pid, n) {
  return staticsOf(game, pid).filter((s) => s.redAtLeastPower).reduce((k, s) => Math.max(k, characteristics(game, game.objects.get(s.source)).power || 0), n);
}
export const noteRed = (game, src, pid, n) => {
  if (!game.turn || !src || pid == null || !(n > 0)) return;
  const colors = src.zone === 'battlefield' || src.zone === 'stack' ? characteristics(game, src).colors : cardOf(game, src)?.colors;
  if ((colors || []).includes('R')) (game.turn.redBurn ||= {})[pid] = (game.turn.redBurn[pid] || 0) + n;
};
// "Spells of the chosen type you cast cost {W}{U}{B}{R}{G} less to cast. This effect reduces only the amount of colored mana you pay." (Morophon)
export function wubrgLess(game, pid, o, face, cost) {
  const types = oncePerView(game, `wubrgLess:${pid}`, () => staticsOf(game, pid).filter((s) => s.wubrgLess).map((s) => game.objects.get(s.source)?.chosenType).filter(Boolean));
  if (!types.length || !cost.pips.length) return cost;
  const card = cardOf(game, o), line = card?.faces?.[face]?.type || card?.type || '', every = (card?.keywords || []).some((k) => /^changeling$/i.test(k));
  const pips = [...cost.pips];
  for (const t of types) {
    if (!every && !new RegExp(`—.*\\b${t}\\b`).test(line)) continue;
    // a pip of one colour before a hybrid one that this colour could also pay
    for (const c of ['W', 'U', 'B', 'R', 'G']) { const fits = (p) => p.colors?.includes(c); const i = Math.max(pips.findIndex((p) => fits(p) && p.colors.length === 1), -1), j = i >= 0 ? i : pips.findIndex(fits); if (j >= 0) pips.splice(j, 1); }
  }
  return { ...cost, pips };
}
// "{T}: Add one mana of any color. Put a nest counter on this creature." (Twitching Doll): as it's tapped for mana; `back`: the tap taken back
export function tapCounter(game, o, back = false) {
  const kind = o?.zone === 'battlefield' && scriptPart(game, o, 'tapCounter');
  if (!kind) return;
  if (!back) putCounters(game, o, kind, 1, o.controller, { quiet: true });
  else if (o.counters[kind] > 0) { o.counters[kind] -= 1; if (!o.counters[kind]) delete o.counters[kind]; }
}
// March of Swirling Mist: "you may exile any number of blue cards from your hand. This spell costs {2} less for each"
export const handHelp = (game, pid, o) => { const h = scriptPart(game, o, 'exileHandLess'); return h ? { each: h.each, label: h.label, cards: zoneList(game, 'hand', pid).filter((u) => u !== o.uid && (cardOf(game, game.objects.get(u))?.colors || []).includes(h.color)) } : null; };

// More events a trigger can watch
export function widen8Triggers(game, ev, { each }) {
  if (ev.type === 'move' && ev.to === 'graveyard' && ev.newUid && !ev.token && game.turn && !/\b(Instant|Sorcery)\b/.test(game.card(ev.card)?.type || 'Instant')) (game.turn.descended ||= {})[ev.owner ?? ev.controller] = true; // "You descended if a permanent card was put into your graveyard from anywhere."
  if (ev.type === 'move' && ev.sacrificed) each('anySacrificesOther', (x) => x.uid !== ev.oldUid); // Mazirek
  if (ev.type === 'leftYard') each('cardLeavesYourGraveyard', (x) => x.controller === ev.owner); // Teval's Judgment
  if (ev.type === 'cast') { const sp = game.objects.get(ev.uid); if (sp && !/\b(Instant|Sorcery)\b/.test(characteristics(game, sp).type || '')) each('manaCastsPermanent', (x) => x.controller === ev.pid && (ev.paidBy || []).includes(x.uid)); } // Tecutlan
}

export function widen8Effects() { return {
  solve(game, ctx) { const o = at(game, ctx.source); if (!o || o.solved) return null; o.solved = true; return `${game.cardName(o)} is solved`; },
  // Cultivator Colossus: a land from hand onto the battlefield tapped, a card drawn, and again for as long as they like
  cultivate(game, ctx) {
    const pid = ctx.controller, s = st(game, ctx, 'cultivate'), lands = () => zoneList(game, 'hand', pid).filter((u) => /\bLand\b/.test(typeOf(game, game.objects.get(u))));
    s.n ||= 0;
    if (ctx.answer) {
      const u = answer(ctx).find((x) => lands().includes(x));
      if (!u) return `${game.playerName(pid)} put ${s.n} land${s.n === 1 ? '' : 's'} onto the battlefield`;
      const { obj } = moveObject(game, game.objects.get(u), 'battlefield', { by: null, quiet: true, controller: pid });
      if (obj) { obj.tapped = true; s.n++; drawCards(game, pid, 1, { by: null, source: ctx }); }
    }
    const now = lands();
    return now.length ? wait(pid, `${ctx.name}: put a land card from your hand onto the battlefield tapped, then draw a card?`, now.map((u) => opt(game, u)), 0, 1, true) : `${game.playerName(pid)} put ${s.n} land${s.n === 1 ? '' : 's'} onto the battlefield`;
  },
  planarGenesis(game, ctx, n) {
    const pid = ctx.controller, s = st(game, ctx, 'genesis'), top = zoneList(game, 'library', pid).slice(0, n);
    if (!top.length) return null;
    const lands = top.filter((u) => /\bLand\b/.test(typeOf(game, game.objects.get(u)))), seen = `the top ${top.length} cards are ${names(game, top.map((u) => game.objects.get(u)))}`;
    const pick = answer(ctx).find((u) => top.includes(u));
    const rest = (u) => { toBottom(game, pid, top.filter((x) => x !== u)); };
    if (!s.asked && lands.length) { s.asked = true; return wait(pid, `${ctx.name}: ${seen}. Put a land onto the battlefield tapped? (None: a card into your hand instead.)`, lands.map((u) => opt(game, u)), 0, 1, true); }
    if (!s.hand && s.asked && pick && lands.includes(pick)) {
      const { obj } = moveObject(game, game.objects.get(pick), 'battlefield', { by: null, quiet: true, controller: pid });
      if (obj) obj.tapped = true;
      rest(pick);
      return `${game.playerName(pid)} put ${game.cardName(obj)} onto the battlefield tapped`;
    }
    if (!s.hand) { s.hand = true; if (top.length > 1) return wait(pid, `${ctx.name}: ${seen}. Put which into your hand?`, top.map((u) => opt(game, u)), 1, 1, true); }
    const u = pick || top[0];
    moveObject(game, game.objects.get(u), 'hand', { by: null, quiet: true });
    rest(u);
    return `${game.playerName(pid)} put a card into their hand`;
  },
  merenReturn(game, ctx) {
    const o = game.objects.get(ctx.targets?.[0]);
    if (o?.zone !== 'graveyard') return null;
    if (manaValueOf(game, o) <= (game.playerById(ctx.controller)?.counters?.experience || 0)) return EFFECTS.reanimate(game, ctx, true, { to: 'target' });
    return EFFECTS.toHand(game, ctx, true, { to: 'target' });
  },
  stitch(game, ctx, n) { return zoneList(game, 'graveyard', ctx.controller).length >= n ? EFFECTS.reanimate(game, ctx, true, { to: 'target' }) : EFFECTS.toHand(game, ctx, true, { to: 'target' }); },
  // Archfiend of Depravity: the player whose end step it is keeps up to n creatures
  keepCreatures(game, ctx, n) {
    const pid = ctx.event?.player, mine = field(game).filter((o) => o.controller === pid && isCreature(game, o) && sacOk(game, 'creature', o, { controller: pid, source: ctx.source })).map((o) => o.uid);
    if (!pid || !mine.length) return null;
    if (mine.length > n && !ctx.answer) return wait(pid, `${ctx.name}: choose up to ${n} creatures to keep. The rest are sacrificed.`, mine.map((u) => opt(game, u)), 0, n);
    const keep = mine.length > n ? answer(ctx).filter((u) => mine.includes(u)).slice(0, n) : mine, gone = mine.filter((u) => !keep.includes(u)).map((u) => game.objects.get(u)), said = names(game, gone);
    for (const o of gone) moveObject(game, o, 'graveyard', { by: pid, quiet: true, sacrifice: true });
    return gone.length ? `${game.playerName(pid)} sacrificed ${said}` : null;
  },
  exileHalfLibrary(game, ctx) {
    const pid = ctx.targets?.[0], lib = game.playerById(pid) ? zoneList(game, 'library', pid) : [], top = lib.slice(0, Math.ceil(lib.length / 2));
    for (const u of top) moveObject(game, game.objects.get(u), 'exile', { by: null, quiet: true });
    return top.length ? `${game.playerName(pid)} exiled the top ${top.length} cards of their library` : null;
  },
  // Exiled now, back under its owner's control at the beginning of the next end step: with a +1/+1 counter (Parting Gust, 'it'), or with one
  // for the source if it came back to your side (Phelia, 'self')
  sendAway(game, ctx, who) {
    const o = at(game, ctx.targets?.[0]);
    if (!o) return null;
    const name = game.cardName(o), { obj } = moveObject(game, o, 'exile', { by: null, quiet: true });
    if (obj?.zone === 'exile' && !obj.token) (game.delayed ||= []).push({ step: 'end', afterTurn: -1, controller: ctx.controller, card: null, do: [{ comeBack: { uid: obj.uid, who, source: ctx.source } }], text: `${ctx.name}: return ${name} to the battlefield` });
    return `${name} was exiled until the next end step`;
  },
  comeBack(game, ctx, { uid, who, source }) {
    const o = game.objects.get(uid);
    if (o?.zone !== 'exile') return null;
    const { obj } = moveObject(game, o, 'battlefield', { by: null, quiet: true, controller: o.owner });
    if (obj?.zone !== 'battlefield') return null;
    const grows = who === 'it' ? obj : obj.controller === ctx.controller ? at(game, source) : null;
    if (grows) putCounters(game, grows, '+1/+1', 1, ctx.controller);
    return `${game.cardName(obj)} returned to the battlefield${grows ? ` and ${grows === obj ? 'it' : game.cardName(grows)} got a +1/+1 counter` : ''}`;
  },
  pingAndGain(game, ctx, n) {
    const src = game.objects.get(ctx.source), before = new Map(foes(game, ctx.controller).map((p) => [p.id, p.life])), out = [];
    for (const pid of before.keys()) { const r = dealDamage(game, src?.zone === 'battlefield' ? src : null, pid, n, ctx); if (r) out.push(r); }
    const dealt = [...before].reduce((k, [pid, was]) => k + Math.max(0, was - game.playerById(pid).life), 0);
    if (dealt) out.push(EFFECTS.gainLife(game, ctx, dealt, {}));
    return out.filter(Boolean).join('; ') || null;
  },
  // Malcolm: a chorus counter, draw, discard; the discarded card free from n counters on
  chorus(game, ctx, n) {
    const pid = ctx.controller, s = st(game, ctx, 'chorus'), me = at(game, ctx.source);
    if (!s.drew) { s.drew = true; if (me) putCounters(game, me, 'chorus', 1, pid); drawCards(game, pid, 1, { by: null, source: ctx }); }
    const hand = zoneList(game, 'hand', pid);
    if (!hand.length) return `${game.playerName(pid)} drew a card`;
    if (hand.length > 1 && !ctx.answer) return wait(pid, `${ctx.name}: discard a card`, hand.map((u) => opt(game, u)), 1, 1, true);
    const u = answer(ctx).find((x) => hand.includes(x)) || hand[0], name = game.cardName(game.objects.get(u)), obj = discarded(game, pid, u);
    const free = (me?.counters.chorus || 0) >= n && obj?.zone === 'graveyard' && !/\bLand\b/.test(typeOf(game, obj)) ? EFFECTS.castFromHandFree(game, ctx, { zones: ['graveyard'], only: [obj.uid], prompt: `cast ${name} without paying its mana cost?` }) : null;
    return `${game.playerName(pid)} drew a card and discarded ${name}${free ? `; ${free}` : ''}`;
  },
  backStunned(game, ctx, n) {
    const o = game.objects.get(ctx.event?.uid);
    if (o?.zone !== 'graveyard') return null;
    const { obj } = moveObject(game, o, 'battlefield', { by: null, quiet: true, controller: o.owner });
    if (obj?.zone !== 'battlefield') return null;
    obj.tapped = true;
    putCounters(game, obj, 'stun', n, ctx.controller);
    return `${game.cardName(obj)} returned to the battlefield tapped with ${n} stun counters`;
  },
  weld(game, ctx) {
    const a = at(game, ctx.targets?.[0]), c = game.objects.get(ctx.targets?.[1]);
    if (!a || c?.zone !== 'graveyard' || !weldOk(game, a.uid, c.uid)) return 'nothing is swapped (a target is gone)';
    const pid = a.controller;
    if (!sacOk(game, 'artifact', a, { controller: pid, source: ctx.source })) return `${game.cardName(a)} can't be sacrificed`;
    const was = game.cardName(a);
    moveObject(game, a, 'graveyard', { by: pid, quiet: true, sacrifice: true });
    const { obj } = moveObject(game, c, 'battlefield', { by: null, quiet: true, controller: pid });
    return `${game.playerName(pid)} swapped ${was} for ${game.cardName(obj)}`;
  },
  grindToLand(game, ctx) {
    return foes(game, ctx.controller).map((p) => {
      const lib = zoneList(game, 'library', p.id), i = lib.findIndex((u) => /\bLand\b/.test(typeOf(game, game.objects.get(u)))), top = lib.slice(0, i < 0 ? lib.length : i + 1);
      if (!top.length) return null;
      const said = names(game, top.map((u) => game.objects.get(u)));
      game.emit('reveal', { pid: p.id, text: `${p.name} revealed ${said}.` }, { by: null, manual: false });
      for (const u of top) if (game.objects.get(u)) moveObject(game, game.objects.get(u), 'graveyard', { by: null, quiet: true });
      return `${p.name} put ${top.length} card${top.length === 1 ? '' : 's'} into their graveyard`;
    }).filter(Boolean).join('; ') || null;
  },
  // Final Fortune: turns.js passTurn starts that turn and sets the end step's loss
  finalTurn(game, ctx) { (game.extraTurns ||= []).unshift({ pid: ctx.controller, last: ctx.name }); return `${game.playerName(ctx.controller)} will take an extra turn, and lose the game at its end step`; },
  hushTarget(game, ctx) { const p = game.playerById(ctx.targets?.[0]); if (!p) return null; p.silencedTurn = game.turn?.number; return `${p.name} can't cast spells this turn`; },
  noAttacksTurn(game) { if (game.turn) game.turn.noAttacks = game.turn.number; return "creatures can't attack this turn"; },
  bidding(game, ctx) {
    const s = st(game, ctx, 'bidding'), order = inTurnOrder(game, ctx.controller);
    s.i ??= 0; s.types ||= [];
    // what is worth naming first: the types in that player's graveyard, then the rest of their cards'
    const offer = (pid) => { const n = new Map(); for (const u of yard(game, pid, 'Creature')) for (const t of typeOf(game, game.objects.get(u)).split('—')[1]?.trim().split(/\s+/) || []) n.set(t, (n.get(t) || 0) + 1); return [...new Set([...[...n].sort((a, b) => b[1] - a[1]).map(([t]) => t), ...creatureTypesOf(game, pid)])].slice(0, 24); };
    if (ctx.answer && s.i < order.length) { const t = answer(ctx)[0]; if (offer(order[s.i].id).includes(t)) { s.types.push(t); game.emit('note', { text: `${order[s.i].name} chose ${t}.` }, { by: order[s.i].id }); } s.i++; }
    for (; s.i < order.length; s.i++) { const ts = offer(order[s.i].id); if (ts.length) return wait(order[s.i].id, `${ctx.name}: choose a creature type`, ts.map((t) => ({ value: t, label: t })), 1, 1); }
    const back = [];
    for (const p of order) for (const u of yard(game, p.id, 'Creature')) if (s.types.some((t) => ofType(game, game.objects.get(u), t))) back.push([u, p.id]);
    const got = back.map(([u, pid]) => moveObject(game, game.objects.get(u), 'battlefield', { by: null, quiet: true, controller: pid }).obj).filter((o) => o?.zone === 'battlefield');
    return got.length ? `returned ${names(game, got)}` : 'nothing returned';
  },
  eerieReturn(game, ctx) {
    const pid = ctx.controller, seen = new Set(), can = zoneList(game, 'graveyard', pid).filter((u) => { const o = game.objects.get(u), n = game.cardName(o); if (/\b(Instant|Sorcery)\b/.test(typeOf(game, o)) || seen.has(n)) return false; seen.add(n); return true; });
    if (!can.length) return null;
    if (!ctx.answer) return wait(pid, `${ctx.name}: return which permanent cards (one of each name) to the battlefield?`, can.map((u) => opt(game, u)), 0, can.length);
    const back = answer(ctx).filter((u) => can.includes(u)).map((u) => moveObject(game, game.objects.get(u), 'battlefield', { by: null, quiet: true, controller: pid }).obj).filter((o) => o?.zone === 'battlefield');
    for (const o of back) auraHome(game, o, ctx.name); // an Aura: its controller chooses what it enchants
    return back.length ? `returned ${names(game, back)}` : 'nothing returned';
  },
  dismissal(game, ctx) {
    const t = ctx.targets?.[0], all = game.playerById(t) ? field(game).filter((o) => o.controller === t && isCreature(game, o)) : [at(game, t)].filter(Boolean), gone = all.filter((o) => o.zone === 'battlefield' && phaseOut(game, o).length);
    return gone.length ? `${names(game, gone)} phased out` : null;
  },
  // Smuggler's Surprise: mill, then up to n of them of these types into hand
  smuggle(game, ctx, { mill, n, types }) {
    const pid = ctx.controller, s = st(game, ctx, 'smuggle'), fits = (u) => { const o = game.objects.get(u); return o?.zone === 'graveyard' && types.some((t) => new RegExp(`\\b${t}\\b`).test(typeOf(game, o))); };
    if (!s.milled) {
      const got = millCards(game, pid, mill), said = `${game.playerName(pid)} milled ${got.length ? names(game, got) : 'nothing'}`;
      s.milled = got.map((o) => o.uid);
      const can = s.milled.filter(fits);
      if (!can.length) return said;
      game.emit('reveal', { pid, text: `${said}.` }, { by: null, manual: false });
      return wait(pid, `${ctx.name}: put up to ${n} of the milled cards into your hand`, can.map((u) => opt(game, u)), 0, Math.min(n, can.length));
    }
    const took = answer(ctx).filter((u) => s.milled.includes(u) && fits(u)).slice(0, n).map((u) => game.objects.get(u)), said = names(game, took);
    for (const o of took) moveObject(game, o, 'hand', { by: null, quiet: true });
    return took.length ? `${game.playerName(pid)} put ${said} into their hand` : null;
  },
  millHalf(game, ctx) {
    return foes(game, ctx.controller).map((p) => { const n = Math.ceil(zoneList(game, 'library', p.id).length / 2); return n ? `${p.name} milled ${millCards(game, p.id, n).length}` : null; }).filter(Boolean).join(', ') || null;
  },
  lanternToll(game, ctx, n) {
    const pid = ctx.targets?.[0], p = game.playerById(pid);
    if (!p || p.lost) return null;
    const hand = zoneList(game, 'hand', pid), mine = field(game).filter((o) => o.controller === pid && sacOk(game, 'permanent.nonLand', o, { controller: pid, source: ctx.source })).map((o) => o.uid);
    if ((hand.length || mine.length) && !ctx.answer) return wait(pid, `${ctx.name}: sacrifice a nonland permanent or discard a card, or lose ${n} life`, [...mine.map((u) => ({ ...opt(game, u), label: `Sacrifice ${game.cardName(game.objects.get(u))}` })), ...hand.map((u) => ({ ...opt(game, u), label: `Discard ${game.cardName(game.objects.get(u))}` })), { value: 'life', label: `Lose ${n} life` }], 1, 1, true);
    const u = answer(ctx)[0], name = u && game.objects.get(u) ? game.cardName(game.objects.get(u)) : null;
    if (mine.includes(u)) { moveObject(game, game.objects.get(u), 'graveyard', { by: pid, quiet: true, sacrifice: true }); return `${p.name} sacrificed ${name}`; }
    if (hand.includes(u)) { discarded(game, pid, u); return `${p.name} discarded ${name}`; }
    return EFFECTS.loseLife(game, { ...ctx, targets: [pid] }, n, { to: 'target' });
  },
  bore(game, ctx, n) {
    const o = at(game, ctx.source);
    if (!o) return null;
    putCounters(game, o, 'bore', 1, ctx.controller);
    if ((o.counters.bore || 0) < n) return `${game.cardName(o)} has ${o.counters.bore || 0} bore counter${o.counters.bore === 1 ? '' : 's'}`;
    delete o.counters.bore;
    return EFFECTS.transformSelf(game, ctx);
  },
}; }
