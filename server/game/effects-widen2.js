// What the cards of cards/scripts-widen2.js need beyond the usual effects (30 Dec 2026).
import { legendOrArtifactMoved } from './effects-batch-d.js';
import { putCounters } from './counters.js';
import { moveObject, newObject, zoneList, shuffleLibrary, searchOptions, drawCards } from './zones.js';
import { characteristics, faceOf, isCreature, scriptOf } from './layers.js';
import { matches, manaValueOf } from './targets-filter.js';
import { copySpellFor, retarget } from './demonstrate.js';
import { anyEntered } from './effects-widen9.js';
import { EFFECTS } from './effects.js';

const at = (game, u) => { const o = game.objects.get(u); return o?.zone === 'battlefield' ? o : null; };
const state = (game, ctx) => game.objects.get(ctx.stackUid)?.resolving || {};
const opt = (game, u, more = '') => ({ value: u, label: `${game.cardName(game.objects.get(u))}${more}`, card: game.objects.get(u).card });
const wait = (pid, prompt, options, min, max, priv = false) => ({ wait: { pid, kind: 'resolve', private: priv, prompt, options, min, max } });
const answer = (ctx) => [].concat(ctx.answer ?? []);
const opponents = (game, ctx) => { // in turn order from the controller
  const i = game.players.findIndex((p) => p.id === ctx.controller);
  return [...game.players.slice(i + 1), ...game.players.slice(0, i)].filter((p) => !p.lost).map((p) => p.id);
};
const CARD_TYPES = ['Artifact', 'Battle', 'Creature', 'Enchantment', 'Land', 'Planeswalker'];
const typesOn = (game, o) => { const t = characteristics(game, o).type; return CARD_TYPES.filter((k) => new RegExp(`\\b${k}\\b`).test(t)); };
const theirs = (game, pid) => game.zones.battlefield.filter((u) => game.objects.get(u).controller === pid);
const CONSTRUCT = { cost: '{2}, {T}', text: '{2}, {T}: Create a 0/0 colorless Construct artifact creature token with “This token gets +1/+1 for each artifact you control.”', do: [{ createToken: { name: 'Construct', pt: [0, 0], colors: [], types: 'Token Artifact Creature — Construct', text: 'This token gets +1/+1 for each artifact you control.', script: { static: [{ anthem: [{ forEach: 'artifact.you', times: 1 }, { forEach: 'artifact.you', times: 1 }], filter: 'creature.self' }] } } }] };

// Words of the filters (null: not one of these)
export function widen2Word(game, q, o) {
  if (q === 'aboveBase') { // "with power greater than its base power" (Kutzil)
    const base = Number((o.temp?.pt || faceOf(game, o).pt || [])[0]);
    return Number.isFinite(base) && (characteristics(game, o).power || 0) > base;
  }
  if (q === 'triggered') return !!o.ability?.def?.on; // a triggered ability on the stack (Strionic Resonator)
  return null;
}
// How many more times a triggered ability triggers: { triggersAgainFor: { chosen | types | landEntered } } (Roaming Throne, Harmonic
// Prodigy, Ancient Greenwarden). `src` is the ability's source, as it last was if it has left.
export function triggersAgainFor(game, src, t) {
  const line = () => characteristics(game, src).type, is = (k) => !!k && (new RegExp(`\\b${k}\\b`).test(line()) || characteristics(game, src).keywords.has('changeling'));
  return game.zones.battlefield.filter((u) => {
    const o = game.objects.get(u), w = o.controller === t.controller && !o.faceDown && scriptOf(game, o)?.triggersAgainFor;
    if (!w) return false;
    if (w.drawing) return t.event?.type === 'cardDrawn' && !/DrawStep/.test(t.def?.on || ''); // Krang, the All-Powerful: any permanent of yours, itself too
    if (w.attached) return o.attachedTo === src.uid || (t.event?.oldUid === src.uid && !!t.event.attached?.includes(u)); // Wizard's Staff (the creature it was on, as it left)
    if (w.entered) return anyEntered(game, w.entered, o, t); // Starfield Vocalist, Traveling Chocobo
    if (w.legendOrArtifactMoves) return legendOrArtifactMoved(game, t.event); // Gandalf the White: any permanent of yours, itself too
    if (w.landEntered) return t.event?.type === 'move' && t.event.to === 'battlefield' && !!t.event.land; // any permanent of yours, itself too
    if (w.instantSorcery) { const sp = ['cast', 'copySpell'].includes(t.event?.type) && t.event.pid === t.controller && game.objects.get(t.event.uid); return !!sp && !sp.ability && /\b(Instant|Sorcery)\b/.test(characteristics(game, sp).type); } // Veyran
    if (w.legendaryCreature) return isCreature(game, src) && /\bLegendary\b/.test(line()); // Annie Joins Up
    if (w.powerLe != null) return isCreature(game, src) && (characteristics(game, src).power || 0) <= w.powerLe; // Delney
    if (u === src.uid) return false;
    return w.chosen ? isCreature(game, src) && is(o.chosenType) : (w.types || []).some(is);
  }).length;
}
// Dauthi Voidwalker: a card going to the graveyard of an opponent of its controller goes to exile, with a void counter
export const toVoid = (game, statics, old) => !old.token && !old.ability && statics.some((s) => s.oppCardsToVoid && s.controller !== old.owner);

export function widen2Effects() { return {
  exileStackSpells(game, ctx) {
    const out = [];
    for (const u of ctx.targets || []) {
      const o = game.objects.get(u);
      if (o?.zone !== 'stack' || o.ability) continue;
      out.push(game.cardName(o));
      moveObject(game, o, 'exile', { by: null, quiet: true });
    }
    return out.length ? `exiled ${out.join(', ')}` : null;
  },
  // Strionic Resonator: the copy is a new ability on the stack, its targets chosen again
  copyTrigger(game, ctx) {
    const it = game.objects.get(ctx.targets?.[0]);
    if (it?.zone !== 'stack' || !it.ability) return 'its target is gone';
    const cp = newObject(game, { card: it.card, owner: ctx.controller, controller: ctx.controller, zone: 'stack' });
    const { uid, controller, owner, resolving, ...rest } = structuredClone(it);
    Object.assign(cp, rest);
    game.zones.stack.push(cp.uid);
    const name = it.ability.name || game.cardName(it);
    if (cp.targets?.length) retarget(game, cp, name);
    return `copied ${name}'s ability`;
  },
  riteOfFlame(game, ctx) {
    const p = game.playerById(ctx.controller), name = 'Rite of Flame';
    const n = 2 + game.players.reduce((k, q) => k + zoneList(game, 'graveyard', q.id).filter((u) => game.card(game.objects.get(u)?.card)?.name === name).length, 0);
    p.manaPool.R = (p.manaPool.R || 0) + n;
    return `${p.name} added ${'{R}'.repeat(n)}`;
  },
  // Sevinne's Reclamation: "If this spell was cast from a graveyard, you may copy this spell and may choose a new target for the copy."
  copyIfFromYard(game, ctx) {
    const me = game.objects.get(ctx.stackUid);
    if (!me || me.token?.spellCopy || me.castFrom !== 'graveyard') return null;
    if (!ctx.answer) return wait(ctx.controller, `${ctx.name}: copy it?`, [{ value: 'yes', label: 'Copy it', primary: true }, { value: 'no', label: 'No' }], 1, 1);
    if (answer(ctx)[0] !== 'yes') return null;
    copySpellFor(game, me, game.playerById(ctx.controller));
    return `copied ${ctx.name}`;
  },
  // Torment of Hailfire: X times, each opponent gives up a nonland permanent or a card, or loses 3 life
  hailfire(game, ctx, x) {
    const st = state(game, ctx), h = (st.hail ||= { left: Math.min(99, x), todo: null, out: {} });
    while (h.left > 0) {
      h.todo ||= opponents(game, ctx);
      while (h.todo.length) {
        const pid = h.todo[0], p = game.playerById(pid);
        if (p.lost) { h.todo.shift(); continue; }
        const mine = theirs(game, pid).filter((u) => matches(game, 'permanent.nonLand', game.objects.get(u), { controller: pid })), hand = zoneList(game, 'hand', pid);
        const v = mine.length || hand.length ? answer(ctx)[0] : 'life';
        if (v !== 'life' && !mine.includes(v) && !hand.includes(v)) return wait(pid, `${ctx.name}: lose 3 life, or sacrifice a nonland permanent or discard a card (${h.left} more time${h.left === 1 ? '' : 's'})`, [{ value: 'life', label: 'Lose 3 life', primary: true }, ...mine.map((u) => opt(game, u, ' (sacrifice)')), ...hand.map((u) => opt(game, u, ' (discard)'))], 1, 1, true);
        ctx = { ...ctx, answer: null };
        h.todo.shift();
        const said = (h.out[pid] ||= { life: 0, gave: [] });
        if (v === 'life') { EFFECTS.loseLife(game, { ...ctx, targets: [pid] }, 3, { to: 'target' }); said.life += 3; continue; }
        said.gave.push(game.cardName(game.objects.get(v)));
        const fromHand = hand.includes(v);
        moveObject(game, game.objects.get(v), 'graveyard', { by: pid, quiet: true, ...(!fromHand && { sacrifice: true }) });
        if (fromHand) (game.trig ||= []).push({ type: 'discards', pid, n: 1 });
      }
      h.todo = null; h.left -= 1;
    }
    return Object.entries(h.out).map(([pid, s]) => `${game.playerName(pid)} ${[s.life && `lost ${s.life} life`, s.gave.length && `gave up ${s.gave.join(', ')}`].filter(Boolean).join(' and ')}`).join('; ') || null;
  },
  // Archdruid's Charm: a creature card to the hand, a land card onto the battlefield tapped
  charmSearch(game, ctx) {
    const pid = ctx.controller, can = searchOptions(game, pid, { either: [{ type: 'Creature' }, { type: 'Land' }] });
    if (!ctx.answer) return wait(pid, `${ctx.name}: search your library for a creature card (to your hand) or a land card (onto the battlefield tapped)`, can, 0, 1, true);
    const u = answer(ctx).find((v) => can.some((c) => c.value === v)), o = u && game.objects.get(u), land = o && /\bLand\b/.test(game.card(o.card)?.type || '');
    let said = `${game.playerName(pid)} found nothing`;
    if (o) {
      const { obj } = moveObject(game, o, land ? 'battlefield' : 'hand', { by: null, quiet: true, controller: pid });
      if (land && obj) obj.tapped = true;
      said = `${game.playerName(pid)} put ${game.cardName(obj || o)} ${land ? 'onto the battlefield tapped' : 'into their hand'}`;
    }
    shuffleLibrary(game, pid);
    return said;
  },
  // Braids: you give one up, then each opponent gives up one that shares a type, or loses 2 life while you draw
  braidsBargain(game, ctx) {
    const st = state(game, ctx), me = ctx.controller;
    if (!st.braids) {
      const mine = theirs(game, me).filter((u) => typesOn(game, game.objects.get(u)).some((t) => t !== 'Battle'));
      if (!mine.length) return null;
      if (!ctx.answer) return wait(me, `${ctx.name}: sacrifice an artifact, creature, enchantment, land, or planeswalker?`, mine.map((u) => opt(game, u)), 0, 1);
      const o = at(game, answer(ctx).find((u) => mine.includes(u)));
      if (!o) return `${game.playerName(me)} sacrificed nothing`;
      st.braids = { types: typesOn(game, o), todo: opponents(game, ctx), out: [`${game.playerName(me)} sacrificed ${game.cardName(o)}`] };
      moveObject(game, o, 'graveyard', { by: me, quiet: true, sacrifice: true });
      ctx = { ...ctx, answer: null };
    }
    const b = st.braids;
    while (b.todo.length) {
      const pid = b.todo[0], can = theirs(game, pid).filter((u) => typesOn(game, game.objects.get(u)).some((t) => b.types.includes(t)));
      if (can.length && !ctx.answer) return wait(pid, `${ctx.name}: sacrifice a permanent that is ${b.types.join(' or ').toLowerCase()}? If you don't, you lose 2 life and ${game.playerName(me)} draws a card.`, can.map((u) => opt(game, u)), 0, 1);
      const o = at(game, answer(ctx).find((u) => can.includes(u)));
      ctx = { ...ctx, answer: null };
      b.todo.shift();
      if (o) { b.out.push(`${game.playerName(pid)} sacrificed ${game.cardName(o)}`); moveObject(game, o, 'graveyard', { by: pid, quiet: true, sacrifice: true }); continue; }
      EFFECTS.loseLife(game, { ...ctx, targets: [pid] }, 2, { to: 'target' });
      drawCards(game, me, 1, { by: null, source: ctx });
      b.out.push(`${game.playerName(pid)} lost 2 life and ${game.playerName(me)} drew a card`);
    }
    return b.out.join('; ');
  },
  // Selvala: "its controller may draw a card if its power is greater than each other creature's power"
  drawIfStrongest(game, ctx) {
    const it = at(game, ctx.event?.subject ?? ctx.event?.uid);
    if (!it) return null;
    const p = characteristics(game, it).power || 0;
    if (game.zones.battlefield.some((u) => u !== it.uid && isCreature(game, game.objects.get(u)) && (characteristics(game, game.objects.get(u)).power || 0) >= p)) return `${game.cardName(it)} isn't the strongest creature`;
    if (!ctx.answer) return wait(it.controller, `${ctx.name}: draw a card? (${game.cardName(it)} has the greatest power)`, [{ value: 'yes', label: 'Draw a card', primary: true }, { value: 'no', label: 'No' }], 1, 1);
    if (answer(ctx)[0] !== 'yes') return null;
    drawCards(game, it.controller, 1, { by: null, source: ctx });
    return `${game.playerName(it.controller)} drew a card`;
  },
  // Ripples of Undeath: which cards were milled is kept while it resolves
  rippleMill(game, ctx, n) {
    const pid = ctx.controller, got = zoneList(game, 'library', pid).slice(0, n).map((u) => moveObject(game, game.objects.get(u), 'graveyard', { by: null, quiet: true }).obj).filter(Boolean);
    state(game, ctx).rippled = got.map((o) => o.uid);
    return got.length ? `${game.playerName(pid)} milled ${got.map((o) => game.cardName(o)).join(', ')}` : null;
  },
  rippleTake(game, ctx) {
    const pid = ctx.controller, can = (state(game, ctx).rippled || []).filter((u) => ['graveyard', 'exile'].includes(game.objects.get(u)?.zone));
    if (!can.length) return null;
    if (!ctx.answer && can.length > 1) return wait(pid, `${ctx.name}: put which of the milled cards into your hand?`, can.map((u) => opt(game, u)), 1, 1);
    const o = game.objects.get(answer(ctx).find((u) => can.includes(u)) || can[0]), name = game.cardName(o);
    moveObject(game, o, 'hand', { by: null, quiet: true });
    return `${game.playerName(pid)} put ${name} into their hand`;
  },
  yardLandsBack(game, ctx) {
    const back = zoneList(game, 'graveyard', ctx.controller).filter((u) => /\bLand\b/.test(game.card(game.objects.get(u)?.card)?.type || '')).map((u) => moveObject(game, game.objects.get(u), 'battlefield', { by: null, quiet: true, controller: ctx.controller }).obj).filter(Boolean);
    for (const o of back) o.tapped = true;
    return `${back.length} land${back.length === 1 ? '' : 's'} returned to the battlefield tapped`;
  },
  // Tribute to the World Tree: checked as it resolves
  worldTree(game, ctx) {
    const it = at(game, ctx.event?.subject ?? ctx.event?.uid);
    if ((it ? characteristics(game, it).power || 0 : ctx.event?.enteredPower || 0) >= 3) { drawCards(game, ctx.controller, 1, { by: null, source: ctx }); return `${game.playerName(ctx.controller)} drew a card`; }
    if (!it) return null;
    putCounters(game, it, '+1/+1', 2, ctx.controller);
    return `two +1/+1 counters on ${game.cardName(it)}`;
  },
  midnight(game, ctx, n) {
    const pid = ctx.controller, me = at(game, ctx.source);
    for (const z of ['hand', 'graveyard']) for (const u of [...zoneList(game, z, pid)]) moveObject(game, game.objects.get(u), 'library', { by: null, quiet: true });
    shuffleLibrary(game, pid);
    drawCards(game, pid, n, { by: null, source: ctx });
    if (me) moveObject(game, me, 'exile', { by: null, quiet: true });
    return `${game.playerName(pid)} shuffled their hand and graveyard into their library and drew ${n} cards`;
  },
  playVoidCard(game, ctx) {
    const pid = ctx.controller, can = game.zones.exile.filter((u) => { const o = game.objects.get(u); return o.owner !== pid && o.counters?.void > 0; });
    if (!can.length) return 'no exiled card with a void counter';
    if (!ctx.answer) return wait(pid, `${ctx.name}: play which of these this turn without paying its mana cost?`, can.map((u) => opt(game, u)), 1, 1);
    const o = game.objects.get(answer(ctx).find((u) => can.includes(u)));
    if (!o) return null;
    o.playableBy = { pid, turn: game.turn?.number, free: true };
    return `${game.playerName(pid)} may play ${game.cardName(o)} this turn without paying its mana cost`;
  },
  putSelfFromHand(game, ctx) {
    const o = game.objects.get(ctx.source);
    if (o?.zone !== 'hand') return null;
    const { obj } = moveObject(game, o, 'battlefield', { by: null, quiet: true });
    return `put ${game.cardName(obj || o)} onto the battlefield`;
  },
  // Nesting Grounds: one counter, of a kind you choose
  moveOneCounter(game, ctx) {
    const from = at(game, ctx.targets?.[0]), to = at(game, ctx.targets?.[1]), kinds = Object.entries(from?.counters || {}).filter(([, n]) => n > 0).map(([k]) => k);
    if (!to || from === to || !kinds.length) return 'no counter to move';
    if (kinds.length > 1 && !ctx.answer) return wait(ctx.controller, `${ctx.name}: move which counter?`, kinds.map((k) => ({ value: k, label: `${k} counter` })), 1, 1);
    const kind = kinds.find((k) => answer(ctx).includes(k)) || kinds[0];
    from.counters[kind] -= 1;
    if (!from.counters[kind]) delete from.counters[kind];
    putCounters(game, to, kind, 1, ctx.controller);
    return `moved a ${kind} counter from ${game.cardName(from)} onto ${game.cardName(to)}`;
  },
  // Urza's Saga: its chapters give it abilities for as long as it stays (mana.js reads sagaMana, triggers.js gainedActivated)
  sagaGains(game, ctx, what) {
    const me = at(game, ctx.source);
    if (!me) return null;
    if (what === 'mana') me.sagaMana = true; else me.gainedActivated = [...(me.gainedActivated || []), structuredClone(CONSTRUCT)];
    return `${game.cardName(me)} gained an ability`;
  },
}; }
