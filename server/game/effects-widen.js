// What the cards of cards/scripts-widen.js need beyond the usual effects (30 Dec 2026).
import { putCounters } from './counters.js';
import { moveObject, newObject, zoneList, shuffleLibrary, searchOptions, setController, drawCards, becomeCopy } from './zones.js';
import { characteristics } from './layers.js';
import { manaValueOf } from './targets-filter.js';
import { payLife } from './mana.js';
import { scriptByName } from '../cards/registry.js';
import { shuffle } from './util.js';
import { EFFECTS } from './effects.js';

const TYPES = ['Artifact', 'Battle', 'Creature', 'Enchantment', 'Instant', 'Kindred', 'Land', 'Planeswalker', 'Sorcery'];
const COLORS = [['W', 'White'], ['U', 'Blue'], ['B', 'Black'], ['R', 'Red'], ['G', 'Green']];
const at = (game, u) => { const o = game.objects.get(u); return o?.zone === 'battlefield' ? o : null; };
const state = (game, ctx) => game.objects.get(ctx.stackUid)?.resolving || {};
const opt = (game, u) => ({ value: u, label: game.cardName(game.objects.get(u)), card: game.objects.get(u).card });
const wait = (pid, prompt, options, min, max, priv = true) => ({ wait: { pid, kind: 'resolve', private: priv, prompt, options, min, max } });
const answer = (ctx) => [].concat(ctx.answer ?? []);
const typesOf = (game, uids) => new Set(uids.flatMap((u) => { const t = game.card(game.objects.get(u)?.card)?.type || ''; return TYPES.filter((k) => new RegExp(`\\b${k}\\b`).test(t)); }));

// Words of the filters: targets-filter.js asks here (null: not one of these)
export function widenWord(game, q, o, ctx) {
  if (q === 'decayed') return characteristics(game, o).keywords.has('decayed');
  if (q === 'notEvent') return o.uid !== (ctx.event?.subject ?? ctx.event?.uid); // "other than that creature" (Pawpatch Recruit)
  if (q === 'castFromLibrary') return o.castFrom === 'library'; // Galea
  if (q === 'discoveredThisTurn') return o.discoveredTurn === game.turn?.number; // Pantlaza
  return null;
}
// Is this player's flag set for this turn? (p[flag] holds the turn's number, so it needs no clearing)
export const thisTurn = (game, pid, flag) => game.turn?.number != null && game.playerById(pid)?.[flag] === game.turn.number;
// "Spells your opponents cast that target this creature cost an additional 3 life to cast." (Terror of the Peaks)
export const lifeTax = (game, statics, pid, targets) => statics.filter((s) => s.lifeTaxTargetingSelf && s.controller !== pid && targets.includes(s.source)).reduce((n, s) => n + s.lifeTaxTargetingSelf, 0);

export function widenEffects() { return {
  // Lazotep Quarry: "Exile target creature card … Create a token that's a copy of it, except it's a 4/4 black Zombie."
  exileCopyAs(game, ctx, spec) {
    const t = game.objects.get(ctx.targets?.[0]), card = t && game.card(t.card), p = game.playerById(ctx.controller);
    if (t?.zone !== 'graveyard' || !card || !p) return null;
    const f = card.faces?.[0] || card, name = f.name || card.name;
    moveObject(game, t, 'exile', { by: ctx.controller, quiet: true });
    const type = String(f.type || card.type).replace(/\s*—.*$/, '');
    const o = newObject(game, { card: card.id, owner: p.id, controller: p.id, zone: 'battlefield', token: { name, pt: spec.pt, colors: [...spec.colors], types: `Token ${type} — ${spec.subtype}`, ownTypes: true, text: f.text ?? card.text ?? '', keywords: [...(f.keywords || card.keywords || [])], script: structuredClone(scriptByName(card.name, card) || null) } });
    game.zones.battlefield.push(o.uid);
    o.summoningSick = true; o.enteredTurn = game.turn?.number ?? 0;
    (game.trig ||= []).push({ type: 'move', from: null, to: 'battlefield', oldUid: null, newUid: o.uid, card: card.id, face: 0, controller: p.id, owner: p.id, token: true, creature: true, land: /\bLand\b/.test(type) });
    return `${p.name} exiled ${name} and created a ${spec.pt.join('/')} ${spec.subtype} copy of it`;
  },
  // Pantlaza: "you may discover X, where X is that creature's toughness. Do this only once each turn."
  discoverByToughness(game, ctx) {
    const st = state(game, ctx), me = game.objects.get(ctx.source);
    if (st.discoverX == null) {
      if (me?.discoveredTurn === game.turn?.number) return 'it has already discovered this turn';
      const it = at(game, ctx.event?.subject ?? ctx.event?.uid), snap = ctx.event?.snap || game.objects.get(ctx.event?.uid);
      const x = Math.max(0, it ? characteristics(game, it).toughness || 0 : snap ? characteristics(game, snap).toughness || 0 : 0);
      if (!ctx.answer) return wait(ctx.controller, `${ctx.name}: discover ${x}? (once each turn)`, [{ value: 'yes', label: `Discover ${x}`, primary: true }, { value: 'no', label: 'No' }], 1, 1, false);
      if (answer(ctx)[0] !== 'yes') return `${game.playerName(ctx.controller)} didn't discover`;
      st.discoverX = x;
      if (me) me.discoveredTurn = game.turn?.number;
      ctx = { ...ctx, answer: null };
    }
    return EFFECTS.discover(game, ctx, st.discoverX);
  },
  // Winter: "you may exile any number of cards from your graveyard with four or more card types among them. If you do, put a permanent
  // card from among them onto the battlefield with a finality counter on it."
  exileFourTypes(game, ctx) {
    const st = state(game, ctx), pid = ctx.controller;
    if (!st.fourTypes) {
      const yard = zoneList(game, 'graveyard', pid);
      if (typesOf(game, yard).size < 4) return 'fewer than four card types in the graveyard';
      const picks = answer(ctx).filter((u) => yard.includes(u));
      if (!ctx.answer || (picks.length && typesOf(game, picks).size < 4)) return wait(pid, `${ctx.name}: exile cards with four or more card types among them${ctx.answer ? ' (those had fewer)' : ''}, or none`, yard.map((u) => opt(game, u)), 0, yard.length, false);
      if (!picks.length) return `${game.playerName(pid)} exiled nothing`;
      st.fourTypes = picks.map((u) => moveObject(game, game.objects.get(u), 'exile', { by: pid, quiet: true }).obj?.uid).filter(Boolean);
      ctx = { ...ctx, answer: null };
    }
    const can = st.fourTypes.filter((u) => game.objects.get(u)?.zone === 'exile' && !/\b(Instant|Sorcery)\b/.test(game.card(game.objects.get(u).card)?.type || ''));
    if (!can.length) return 'exiled them, with no permanent card among them';
    if (!ctx.answer && can.length > 1) return wait(pid, `${ctx.name}: put which of them onto the battlefield?`, can.map((u) => opt(game, u)), 1, 1, false);
    const u = answer(ctx).find((v) => can.includes(v)) || can[0], n = st.fourTypes.length;
    delete st.fourTypes;
    const { obj } = moveObject(game, game.objects.get(u), 'battlefield', { by: null, quiet: true, controller: pid });
    if (obj?.zone === 'battlefield') obj.counters = { ...(obj.counters || {}), finality: 1 };
    return `exiled ${n} cards and put ${game.cardName(obj)} onto the battlefield with a finality counter`;
  },
  // Lost in the Maze: "Put a stun counter on each of those creatures you don't control."
  stunTheirs(game, ctx) {
    const on = (ctx.targets || []).map((u) => at(game, u)).filter((o) => o && o.controller !== ctx.controller);
    for (const o of on) putCounters(game, o, 'stun', 1, ctx.controller);
    return on.length ? `a stun counter on ${on.map((o) => game.cardName(o)).join(', ')}` : null;
  },
  // Lightstall Inquisitor: each opponent picks a card of their own to exile; they may play it, for {1} more, a land tapped
  inquisitorExile(game, ctx) {
    const st = state(game, ctx);
    const todo = (st.inquisit ||= game.players.filter((p) => !p.lost && p.id !== ctx.controller).map((p) => p.id));
    while (todo.length) {
      const pid = todo[0], hand = zoneList(game, 'hand', pid);
      if (!hand.length || game.playerById(pid)?.lost) { todo.shift(); continue; }
      const u = answer(ctx).find((v) => hand.includes(v));
      if (!u) return wait(pid, `${ctx.name}: exile a card from your hand (you may still play it, for {1} more)`, hand.map((v) => opt(game, v)), 1, 1);
      todo.shift(); ctx = { ...ctx, answer: null };
      const { obj } = moveObject(game, game.objects.get(u), 'exile', { by: pid, quiet: true });
      if (obj) { obj.playableBy = { pid, turn: game.turn?.number, whileExiled: true, more: 1, landTapped: true }; (st.inquisited ||= []).push(`${game.playerName(pid)} exiled ${game.cardName(obj)}`); }
    }
    return (st.inquisited || []).join(', ') || null;
  },
  // Galea: the Equipment cast from the top of the library attaches to the target
  attachEvent(game, ctx) {
    const eq = at(game, ctx.event?.subject ?? ctx.event?.uid), host = at(game, ctx.targets?.[0]);
    if (!eq || !host) return null;
    eq.attachedTo = host.uid;
    return `${game.cardName(eq)} was attached to ${game.cardName(host)}`;
  },
  // Gift of Immortality: the creature card comes back now, the Aura attached to it at the next end step
  giftReturn(game, ctx) {
    const dead = game.objects.get(ctx.event?.uid);
    if (dead?.zone !== 'graveyard') return null;
    const { obj } = moveObject(game, dead, 'battlefield', { by: null, quiet: true, controller: dead.owner });
    if (!obj) return null;
    const card = game.objects.get(ctx.stackUid)?.card;
    const gift = game.players.flatMap((p) => zoneList(game, 'graveyard', p.id)).map((u) => game.objects.get(u)).find((x) => x.uid === ctx.source || x.fellFrom === ctx.source);
    if (gift) (game.delayed ||= []).push({ step: 'end', afterTurn: -1, controller: ctx.controller, card, do: [{ giftAttach: { gift: gift.uid, host: obj.uid } }], text: `${ctx.name}: return it attached to ${game.cardName(obj)}` });
    return `${game.cardName(obj)} returned to the battlefield`;
  },
  giftAttach(game, ctx, { gift, host }) {
    const g = game.objects.get(gift), h = at(game, host);
    if (g?.zone !== 'graveyard' || !h) return null;
    const { obj } = moveObject(game, g, 'battlefield', { by: null, quiet: true, controller: g.owner });
    if (obj) obj.attachedTo = h.uid;
    return `${game.cardName(obj || g)} returned attached to ${game.cardName(h)}`;
  },
  // "Target creature you control connives": its controller draws, then discards; a nonland card puts a +1/+1 counter on it
  conniveTarget(game, ctx) {
    const st = state(game, ctx), o = at(game, ctx.targets?.[0]);
    if (!o && !st.connived) return null;
    if (!st.connived) { st.connived = true; drawCards(game, ctx.controller, 1, { by: null, source: ctx }); }
    return EFFECTS.discard(game, { ...ctx, source: ctx.targets[0] }, 1, { to: 'you', connive: 'self' });
  },

  silence(game, ctx, _v, eff) {
    const out = game.players.filter((p) => !p.lost && (eff.to === 'eachOpponent' ? p.id !== ctx.controller : p.id === ctx.controller));
    for (const p of out) p.silencedTurn = game.turn?.number;
    return `${out.map((p) => p.name).join(' and ')} can't cast spells this turn`;
  },
  flashThisTurn(game, ctx) { game.playerById(ctx.controller).flashTurn = game.turn?.number; return `${game.playerName(ctx.controller)} may cast spells this turn as though they had flash`; },
  nextUncounterable(game, ctx) { game.playerById(ctx.controller).nextSpellSafe = game.turn?.number; return `the next spell ${game.playerName(ctx.controller)} casts this turn can't be countered`; },
  // "Shuffle Green Sun's Zenith into its owner's library."
  shuffleSelfIn(game, ctx) { const o = game.objects.get(ctx.stackUid); if (o && !o.ability) o.shuffleAfter = true; return null; },
  // Finale of Devastation: a creature card with mana value X or less, from the library (then shuffled) or the graveyard
  finaleSearch(game, ctx) {
    const pid = ctx.controller, x = game.objects.get(ctx.stackUid)?.x || 0;
    const lib = searchOptions(game, pid, { type: 'Creature', mvLe: x }), yard = searchOptions(game, pid, { type: 'Creature', mvLe: x }, 'graveyard');
    if (!ctx.answer) return wait(pid, `${ctx.name}: put which creature card onto the battlefield?`, [...yard.map((v) => ({ ...v, label: `${v.label} (graveyard)` })), ...lib], 0, 1);
    const u = answer(ctx)[0], fromYard = yard.some((v) => v.value === u);
    if (u && !fromYard && !lib.some((v) => v.value === u)) return null;
    const obj = u && moveObject(game, game.objects.get(u), 'battlefield', { by: null, quiet: true, controller: pid }).obj;
    shuffleLibrary(game, pid);
    return obj ? `${game.cardName(obj)} from ${fromYard ? 'the graveyard' : 'the library'} onto the battlefield` : `${game.playerName(pid)} found nothing`;
  },
  // Thassa's Oracle: x is the devotion to blue, counted as this resolves
  oracleLook(game, ctx, x) {
    const pid = ctx.controller, lib = zoneList(game, 'library', pid), top = lib.slice(0, x);
    const wins = x >= lib.length;
    if (!wins && top.length && !ctx.answer) return wait(pid, `${ctx.name}: the top ${top.length === 1 ? 'card' : `${top.length} cards`} of your library. Put up to one on top; the rest go on the bottom in a random order.`, top.map((u) => opt(game, u)), 0, 1);
    if (wins) return game.winFor(pid) ? `${game.playerName(pid)}'s devotion to blue is ${x} with ${lib.length} cards in their library: they win the game` : `${game.playerName(pid)} would win, but an opponent can't lose the game`;
    const keep = answer(ctx).find((u) => top.includes(u)), rest = shuffle(top.filter((u) => u !== keep));
    lib.splice(0, top.length, ...(keep ? [keep] : []));
    lib.push(...rest);
    return `${game.playerName(pid)} looked at ${top.length} card${top.length === 1 ? '' : 's'}${keep ? ' and kept one on top' : ''}`;
  },
  // Maze of Ith: the other half, "dealt to … that creature" (combat.js damageShielded)
  preventCombatTo(game, ctx) { for (const u of ctx.targets || []) { const o = at(game, u); if (o) (o.temp ||= {}).noCombatDamageTo = true; } return null; },
  // Thespian's Stage: a copy of the target that keeps the ability (its script's `keep`)
  stageCopy(game, ctx) {
    const me = at(game, ctx.source), src = at(game, ctx.targets?.[0]);
    if (!me || !src || me.uid === src.uid) return null;
    return becomeCopy(game, me, src, { activated: [structuredClone(scriptByName("Thespian's Stage").activated[0])] }, ctx.controller);
  },
  // Wishclaw Talisman: "An opponent gains control of this artifact." (not targeted; you choose who)
  opponentTakes(game, ctx) {
    const me = at(game, ctx.source), opps = game.players.filter((p) => !p.lost && p.id !== ctx.controller);
    if (!me || !opps.length) return null;
    if (opps.length > 1 && !ctx.answer) return wait(ctx.controller, `${ctx.name}: which opponent gains control of it?`, opps.map((p) => ({ value: p.id, label: p.name })), 1, 1, false);
    const p = opps.find((q) => answer(ctx).includes(q.id)) || opps[0];
    setController(game, me, p.id);
    return `${p.name} gained control of ${game.cardName(me)}`;
  },
  // Three Tree City: N mana of one color you choose
  addManaOneColor(game, ctx, n) {
    const p = game.playerById(ctx.controller);
    if (!(n > 0) || !p) return 'no mana';
    if (!ctx.answer) return wait(p.id, `${ctx.name}: add ${n} mana of which color?`, COLORS.map(([value, label]) => ({ value, label })), 1, 1, false);
    const c = answer(ctx)[0];
    if (!COLORS.some(([k]) => k === c)) return null;
    p.manaPool[c] = (p.manaPool[c] || 0) + n;
    return `${p.name} added ${`{${c}}`.repeat(n)}`;
  },
  // The Ozolith: the counters a creature had as it left, and all of them onto the target
  countersToSelf(game, ctx) {
    const me = at(game, ctx.source), had = Object.entries(ctx.event?.snap?.counters || {}).filter(([, n]) => n > 0);
    if (!me || !had.length) return null;
    for (const [k, n] of had) putCounters(game, me, k, n, ctx.controller);
    return `${had.map(([k, n]) => `${n} ${k}`).join(', ')} counters onto ${game.cardName(me)}`;
  },
  countersOnto(game, ctx) {
    const me = at(game, ctx.source), t = at(game, ctx.targets?.[0]);
    const had = Object.entries(me?.counters || {}).filter(([, n]) => n > 0);
    if (!t || !had.length || t.uid === me.uid) return null;
    me.counters = {};
    for (const [k, n] of had) putCounters(game, t, k, n, ctx.controller);
    return `${had.map(([k, n]) => `${n} ${k}`).join(', ')} counters moved onto ${game.cardName(t)}`;
  },
  // Chrome Mox: the exiled card's colors are what it taps for (mana.js manaAbilitiesOf)
  imprintFromHand(game, ctx) {
    const me = at(game, ctx.source), pid = ctx.controller;
    if (!me) return null;
    const can = zoneList(game, 'hand', pid).filter((u) => !/\b(Artifact|Land)\b/.test(game.card(game.objects.get(u)?.card)?.type || ''));
    if (!can.length) return 'no nonartifact, nonland card to imprint';
    if (!ctx.answer) return wait(pid, `${ctx.name}: exile a nonartifact, nonland card from your hand? It taps for that card's colors.`, can.map((u) => opt(game, u)), 0, 1);
    const u = answer(ctx).find((v) => can.includes(v));
    if (!u) return 'nothing imprinted';
    const { obj } = moveObject(game, game.objects.get(u), 'exile', { by: pid, quiet: true });
    if (!obj) return null;
    obj.exiledWith = me.uid;
    me.imprintColors = [...(game.card(obj.card)?.colors || [])];
    return `imprinted ${game.cardName(obj)}`;
  },
  // Necropotence: the card is hidden from everyone until your next end step, then goes to your hand
  necroExile(game, ctx) {
    const pid = ctx.controller, u = zoneList(game, 'library', pid)[0];
    if (!u) return 'the library is empty';
    const { obj } = moveObject(game, game.objects.get(u), 'exile', { by: null, quiet: true, faceDown: true });
    if (!obj) return null;
    obj.hiddenFromOwner = true; // face down: nobody may look
    const late = game.turn?.active === pid && ['end', 'cleanup'].includes(game.turn?.step);
    (game.delayed ||= []).push({ step: 'end', afterTurn: late ? game.turn.number : -1, turnOf: pid, controller: pid, card: game.objects.get(ctx.stackUid)?.card ?? null, do: [{ necroHand: obj.uid }], text: `${ctx.name}: put the exiled card into your hand` });
    return 'exiled the top card face down';
  },
  necroHand(game, ctx, u) {
    const o = game.objects.get(u);
    if (o?.zone !== 'exile') return null;
    moveObject(game, o, 'hand', { by: null, quiet: true });
    return `${game.playerName(o.owner)} put the exiled card into their hand`;
  },
  // Sylvan Library: draw two more, then for two of the cards drawn this turn: 4 life each, or back on top
  sylvanDraw(game, ctx) {
    const st = state(game, ctx), pid = ctx.controller, p = game.playerById(pid);
    if (!st.sylvan) {
      if (!ctx.answer) return wait(pid, `${ctx.name}: draw two additional cards?`, [{ value: 'yes', label: 'Draw two', primary: true }, { value: 'no', label: 'No' }], 1, 1, false);
      if (answer(ctx)[0] !== 'yes') return `${p.name} drew no additional cards`;
      drawCards(game, pid, 2, { by: null, source: ctx });
      st.sylvan = { drawn: zoneList(game, 'hand', pid).filter((u) => game.objects.get(u).drawnTurn === game.turn?.number) };
      ctx = { ...ctx, answer: null };
    }
    const s = st.sylvan;
    if (!s.two) {
      const n = Math.min(2, s.drawn.length);
      const picks = s.drawn.length <= 2 ? s.drawn : answer(ctx).filter((u) => s.drawn.includes(u));
      if (picks.length < n) return wait(pid, `${ctx.name}: choose two cards drawn this turn (you pay 4 life for each, or put it back on top)`, s.drawn.map((u) => opt(game, u)), 2, 2);
      s.two = picks.slice(0, 2);
      ctx = { ...ctx, answer: null };
    }
    const canKeep = Math.floor(Math.max(0, p.life) / 4), least = Math.max(0, s.two.length - canKeep);
    if (!ctx.answer) return wait(pid, `${ctx.name}: put which on top of your library? You pay 4 life for each you keep.`, s.two.map((u) => opt(game, u)), least, s.two.length);
    const back = answer(ctx).filter((u) => s.two.includes(u)), kept = s.two.length - back.length;
    delete st.sylvan;
    for (const u of [...back].reverse()) moveObject(game, game.objects.get(u), 'library', { index: 0, by: null, quiet: true });
    if (kept) payLife(game, p, 4 * kept);
    return `${p.name} put ${back.length} card${back.length === 1 ? '' : 's'} back on top${kept ? ` and paid ${4 * kept} life` : ''}`;
  },
}; }
