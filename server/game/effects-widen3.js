// What the cards of cards/scripts-widen3.js need beyond the usual effects (30 Dec 2026).
import { cageNoCast } from './effects-widen13.js';
import { putCounters } from './counters.js';
import { moveObject, zoneList, shuffleLibrary, drawCards } from './zones.js';
import { characteristics, isCreature, allStatics } from './layers.js';
import { matches } from './targets-filter.js';
import { EFFECTS } from './effects.js';

const at = (game, u) => { const o = game.objects.get(u); return o?.zone === 'battlefield' ? o : null; };
const opt = (game, u) => ({ value: u, label: game.cardName(game.objects.get(u)), card: game.objects.get(u).card });
const wait = (pid, prompt, options, min, max, priv = false) => ({ wait: { pid, kind: 'resolve', private: priv, prompt, options, min, max } });
const answer = (ctx) => [].concat(ctx.answer ?? []);
const yours = (game, ctx, filter) => game.zones.battlefield.filter((u) => matches(game, filter, game.objects.get(u), { controller: ctx.controller, source: ctx.source }));
const SUN = 'Approach of the Second Sun';

// Conditions ({ ability: { … } }); undefined: not one of these
export function widen3If(game, c, ctx) {
  const others = game.players.filter((p) => p.id !== ctx.controller);
  if (c.opponentLostLife) return others.some((p) => !p.lost && (p.lifeLostThisTurn || 0) >= c.opponentLostLife); // Bloodchief Ascension
  if (c.opponentCastColor) return others.some((p) => [...c.opponentCastColor].some((k) => game.turn?.colorsCast?.[p.id]?.includes(k))); // Veil of Summer
  if (c.eventNoManaSpent) { const sp = game.objects.get(ctx.event?.uid); return sp?.zone === 'stack' && !sp.manaSpent; } // Boromir
  return undefined;
}
// A spell was cast: its colors this turn (Veil of Summer), and each Approach of the Second Sun of the game
export function noteCast(game, pid, sp) {
  if (!sp || sp.ability) return;
  if (game.turn) { const c = ((game.turn.colorsCast ||= {})[pid] ||= []); for (const k of characteristics(game, sp).colors || []) if (!c.includes(k)) c.push(k); }
  if (!sp.faceDown && game.card(sp.card)?.name === SUN) { const p = game.playerById(pid); p.sunsCast = (p.sunsCast || 0) + 1; }
}
// "You and permanents you control gain hexproof from blue and from black until end of turn." (Veil of Summer): does it stop this source?
export function veiled(game, t, ctrl, src) {
  const id = typeof t === 'string' ? t : t.uid, pid = typeof t === 'string' ? t : t.controller;
  if (ctrl == null || pid === ctrl || !src || !game.turn?.veils?.length) return false;
  if (game.turn.veils.some((v) => v.any && v.on.includes(id))) return true; // "You … gain hexproof until end of turn" (Dawn's Truce)
  const colors = ['stack', 'battlefield'].includes(src.zone) && !src.ability ? characteristics(game, src).colors : src.ability?.colors || game.card(src.card)?.colors;
  return game.turn.veils.some((v) => v.on.includes(id) && (colors || []).some((c) => v.colors.includes(c)));
}
// Why a card outside the hand can't be cast (Drannith Magistrate), or null
export const handOnly = (game, pid, zone) => (cageNoCast(game, zone) ? 'only from outside graveyards and libraries while Grafdigger’s Cage is there' : zone !== 'hand' && allStatics(game).some((s) => s.opponentsCastFromHandOnly && s.controller !== pid) ? "only from your hand while an opponent's Drannith Magistrate is there" : null);
// "If a source you control would deal damage …, it deals double/triple that damage instead": { timesDamage: { n, foes } }
export const damageTimes = (statics, n, foe, combat = false) => statics.reduce((k, s) => (s.timesDamage && (!s.timesDamage.foes || foe) && !(combat && s.timesDamage.noncombat) ? k * s.timesDamage.n : k), n);
// "If an opponent would lose life during your turn, they lose twice that much life instead." (Bloodletter of Aclazotz)
export const lossTimes = (game, pid) => (game.turn && game.turn.active !== pid ? 2 ** allStatics(game).filter((s) => s.opponentsLoseTwice && s.controller === game.turn.active).length : 1);

export function widen3Effects() { return {
  // the Capenna family lands: nothing is searched for unless the land was sacrificed
  sacThenReflex(game, ctx, def) {
    const o = at(game, ctx.source);
    if (!o || o.controller !== ctx.controller) return null;
    EFFECTS.reflex(game, ctx, def);
    moveObject(game, o, 'graveyard', { by: null, quiet: true, sacrifice: true });
    return `sacrificed ${game.cardName(o)}`;
  },
  freyalise(game, ctx) {
    const can = yours(game, ctx, 'creature.you').filter((u) => u !== ctx.source), me = game.playerById(ctx.controller);
    if (!can.length) return null;
    if (!ctx.answer) return wait(ctx.controller, `${ctx.name}: sacrifice another creature to gain life and draw cards equal to its power?`, can.map((u) => opt(game, u)), 0, 1);
    const o = at(game, answer(ctx).find((u) => can.includes(u)));
    if (!o) return `${me.name} sacrificed nothing`;
    const x = Math.max(0, characteristics(game, o).power || 0), name = game.cardName(o);
    moveObject(game, o, 'graveyard', { by: ctx.controller, quiet: true, sacrifice: true });
    if (x) { EFFECTS.gainLife(game, ctx, x, { to: 'you' }); drawCards(game, ctx.controller, x, { by: null, source: ctx }); }
    return `${me.name} sacrificed ${name}, gained ${x} life and drew ${x}`;
  },
  bottomThenDraw(game, ctx, { plus = 0 }) {
    const pid = ctx.controller, hand = [...zoneList(game, 'hand', pid)];
    if (hand.length && !ctx.answer) return wait(pid, `${ctx.name}: put which cards on the bottom of your library? You draw that many plus ${plus}.`, hand.map((u) => opt(game, u)), 0, hand.length, true);
    const picks = [...new Set(answer(ctx))].filter((u) => hand.includes(u));
    for (const u of picks) moveObject(game, game.objects.get(u), 'library', { by: null, quiet: true, index: -1 });
    drawCards(game, pid, picks.length + plus, { by: null, source: ctx });
    return `${game.playerName(pid)} put ${picks.length} card${picks.length === 1 ? '' : 's'} on the bottom and drew ${picks.length + plus}`;
  },
  veil(game, ctx, colors) {
    const pid = ctx.controller;
    if (!game.turn) return null;
    (game.turn.veils ||= []).push({ colors, on: [pid, ...yours(game, ctx, 'permanent.you')] });
    (game.turn.safeSpells ||= []).push(pid);
    return `${game.playerName(pid)}'s spells can't be countered this turn`;
  },
  highTide(game) {
    if (game.turn) game.turn.highTide = (game.turn.highTide || 0) + 1;
    return 'Islands tapped for mana add an additional {U} this turn';
  },
  essenceFlux(game, ctx) {
    const o = at(game, ctx.targets?.[0]);
    if (!o) return null;
    const name = game.cardName(o), { obj } = moveObject(game, o, 'exile', { by: null, quiet: true });
    if (!obj || obj.zone !== 'exile' || o.token) return `${name} was exiled`;
    const { obj: back } = moveObject(game, obj, 'battlefield', { by: null, quiet: true, controller: obj.owner });
    if (back?.zone === 'battlefield' && /\bSpirit\b/.test(characteristics(game, back).type)) putCounters(game, back, '+1/+1', 1, ctx.controller);
    return `${name} was exiled and returned`;
  },
  secondSun(game, ctx) {
    const me = game.objects.get(ctx.stackUid), p = game.playerById(ctx.controller);
    if (me?.castFrom === 'hand' && !me.token && (p.sunsCast || 0) >= 2) { game.winFor(p.id); return `${p.name} wins the game`; }
    if (me?.zone === 'stack' && !me.token) me.seventhAfter = true; // effects.js puts it there once it has resolved
    EFFECTS.gainLife(game, ctx, 7, { to: 'you' });
    return `${p.name} gained 7 life`;
  },
  avernus(game, ctx, n) {
    if (!(n > 0)) return null;
    EFFECTS.eachPlayerCreates(game, ctx, { kind: 'Treasure', n });
    EFFECTS.damage(game, ctx, n, { to: 'eachPlayer' });
    return `each player created ${n} Treasures and was dealt ${n} damage`;
  },
  hushNoncreature(game, ctx) {
    for (const p of game.players) if (p.id !== ctx.controller) p.noNoncreatureTurn = game.turn?.number;
    return `${game.playerName(ctx.controller)}'s opponents can't cast noncreature spells this turn`;
  },
  landOrMe(game, ctx) {
    const pid = ctx.controller, me = at(game, ctx.source), can = yours(game, ctx, 'land.you');
    if (can.length && !ctx.answer) return wait(pid, `${ctx.name}: sacrifice a land? (Choose none to sacrifice ${ctx.name}.)`, can.map((u) => opt(game, u)), 0, 1);
    const o = at(game, answer(ctx).find((u) => can.includes(u))) || (me?.controller === pid ? me : null);
    if (!o) return null;
    moveObject(game, o, 'graveyard', { by: pid, quiet: true, sacrifice: true });
    return `${game.playerName(pid)} sacrificed ${game.cardName(o)}`;
  },
  // Moraug: the untap comes at the beginning of that combat (turns.js)
  moraugCombat(game, ctx) {
    if (!game.turn || !['main1', 'main2'].includes(game.turn.step)) return null;
    (game.turn.extraPhases ||= []).push({ after: 'main', untapFor: ctx.controller });
    return `${game.playerName(game.turn.active)} gets an additional combat phase`;
  },
  attachEntered(game, ctx) {
    const eq = at(game, ctx.event?.subject ?? ctx.event?.uid ?? ctx.event?.newUid), t = at(game, ctx.targets?.[0]);
    if (!eq || !t || !isCreature(game, t) || eq === t) return null;
    eq.attachedTo = t.uid;
    return `${game.cardName(eq)} is now attached to ${game.cardName(t)}`;
  },
  shuffleMine(game, ctx) { shuffleLibrary(game, ctx.controller); return `${game.playerName(ctx.controller)} shuffled`; },
  spelunk(game, ctx) {
    const cave = answer(ctx).some((u) => { const o = game.objects.get(u); return o?.zone === 'hand' && o.owner === ctx.controller && /\bCave\b/.test(game.card(o.card)?.type || ''); });
    const said = EFFECTS.putFromHand(game, ctx, { cards: { types: ['land'] } });
    if (cave) EFFECTS.gainLife(game, ctx, 4, { to: 'you' });
    return said;
  },
}; }
