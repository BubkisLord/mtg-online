// What the cards of cards/scripts-widen11.js need beyond the usual effects (31 Dec 2026).
import { moveObject, zoneList, drawCards, millCards, searchOptions, searchPut, searcherOf } from './zones.js';
import { allStatics, characteristics, isCreature, scriptPart } from './layers.js';
import { matches, manaValueOf } from './targets-filter.js';
import { staticsOf } from './statics.js';
import { record } from './triggers.js';
import { castFaces, isLandType } from './mana.js';
import { payOrNot } from './effects-bend.js';
import { EFFECTS, searchBlocked } from './effects.js';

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
const mark = (game, ctx, eff) => { const r = eff?.mark && game.objects.get(ctx.stackUid)?.resolving; if (r) (r.marks ||= {})[eff.mark] = true; };
const tilEnd = (game, ctx, s) => { if (game.turn) (game.turn.grantedStatics ||= []).push({ ...s, source: null, name: ctx.name, controller: ctx.controller }); };

const PERMANENT = ['Artifact', 'Battle', 'Creature', 'Enchantment', 'Land', 'Planeswalker'];
const KINDS = [...PERMANENT, 'Instant', 'Kindred', 'Sorcery'];
const kindsIn = (game, uids, kinds) => { const lines = uids.map((u) => typeOf(game, game.objects.get(u)).replace(/\bTribal\b/, 'Kindred')); return kinds.filter((k) => lines.some((l) => new RegExp(`\\b${k}\\b`).test(l))).length; };
const isPermanentCard = (game, o) => new RegExp(`\\b(?:${PERMANENT.join('|')})\\b`).test(typeOf(game, o).split(' // ')[0]);
// "X is the number of permanent cards in your graveyard" (The Core)
export const yardPermanents = (game, pid) => zoneList(game, 'graveyard', pid).filter((u) => isPermanentCard(game, game.objects.get(u))).length;

// The unlocked halves of a Room: the one it was cast as, and those unlocked since. One put onto the battlefield without being cast has none.
export const doorsOf = (o) => o?.doors || (o?.castFrom ? [o.face || 0] : []);
export function unlockDoor(game, p, o, i) {
  o.doors = [...new Set([...doorsOf(o), i])];
  game.emit('unlock', { uid: o.uid, text: `${p.name} unlocked ${cardOf(game, o)?.faces?.[i]?.name || 'a door'}.` }, { by: p.id });
  record(game, { type: 'doorUnlocked', uid: o.uid, door: i, pid: p.id });
}

export function widen11If(game, c, ctx) {
  if (c.doorOpen != null) return doorsOf(at(game, ctx.source)).includes(c.doorOpen);
  if (c.doorShut != null) return !doorsOf(at(game, ctx.source)).includes(c.doorShut);
  if (c.yardPermanentTypes) return kindsIn(game, zoneList(game, 'graveyard', ctx.controller), PERMANENT) >= c.yardPermanentTypes;
  return undefined;
}
export function widen11Count(game, name, ctx) {
  if (name === 'drawn') return game.turn?.drawn?.[ctx.controller] || 0;
  if (name === 'lands') return field(game).filter((o) => o.controller === ctx.controller && matches(game, 'land', o, {})).length + zoneList(game, 'graveyard', ctx.controller).filter((u) => /\bLand\b/.test(typeOf(game, game.objects.get(u)))).length; // Multani
  if (name === 'foesYardTypes') return kindsIn(game, foes(game, ctx.controller).flatMap((p) => zoneList(game, 'graveyard', p.id)), KINDS); // Nighthawk Scavenger
  throw new Error(`Unknown count widen11:${name}`);
}

// ---- rules ----
// "Until end of turn, you may cast instant and sorcery spells from any graveyard" (The Great Work), "you may cast spells from your
// graveyard this turn" (Forgotten Cellar): what lets `pid` cast this graveyard card, at its own cost and timing, or null
export function yardOpen(game, o, pid) {
  if (o?.zone !== 'graveyard' || o.token) return null;
  const by = (game.turn?.grantedStatics || []).find((s) => s.openYard && s.controller === pid && (s.openYard.any || o.owner === pid) && (!s.openYard.types || new RegExp(`\\b(?:${s.openYard.types})\\b`).test(typeOf(game, o))));
  return by && castFaces(cardOf(game, o)).some((f) => !isLandType(f.type)) ? by.openYard : null;
}
// "If a card would be put into your graveyard from anywhere this turn, exile it instead." (Forgotten Cellar)
export const yardShut = (game, o) => !o.token && !o.ability && (game.turn?.grantedStatics || []).some((s) => s.openYard?.exileAll && s.controller === o.owner);
// "Each player can't cast more than one noncreature spell each turn." (Deafening Silence)
export const noncreatureSpent = (game, pid, type) => (!/\bCreature\b/.test(type || '') && Number(game.turn?.noncreatureCast?.[pid]) >= 1 && allStatics(game).some((s) => s.oneNoncreature) ? 'no more than one noncreature spell each turn (Deafening Silence)' : null);
// "Once each turn, you may pay {0} rather than pay the mana cost for a spell you cast with mana value X or less" (As Foretold)
export function byCounters(game, pid, o) {
  const used = game.playerById(pid)?.yardOnce, gone = used?.turn === game.turn?.number ? used.from : [];
  const s = staticsOf(game, pid).find((x) => x.freeByCounters && !gone.includes(x.source) && manaValueOf(game, o) <= (game.objects.get(x.source)?.counters?.[x.freeByCounters] || 0));
  return s ? { alt: 'free', cost: '{0}', from: 'hand', ok: true, yardOnce: s.source, noX: true } : null;
}
// "Spells cost {1} less to cast." (Helm of Awakening); "Spells your opponents cast from graveyards or from exile cost {2} more" (Aven Interrupter)
export const lessForAll = (game) => allStatics(game).reduce((n, s) => n + (s.lessAllSpells || 0), 0);
export const moreElsewhere = (game, pid, o) => (['graveyard', 'exile'].includes(o.zone) ? allStatics(game).reduce((n, s) => n + (s.taxFoesElsewhere && s.controller !== pid ? s.taxFoesElsewhere : 0), 0) : 0);
// "Creatures can't attack you or planeswalkers you control unless their controller pays {W/P} for each of those creatures." (Norn's Annex)
export function attackPips(game, pid, attackers) {
  const each = staticsOf(game, pid).map((s) => s.attackTaxPips || '').join('');
  return each ? each.repeat(attackers.filter((o) => (o.attackPerm ? game.objects.get(o.attackPerm)?.controller === pid && /\bPlaneswalker\b/.test(characteristics(game, game.objects.get(o.attackPerm)).type) : o.attacking === pid)).length) : '';
}
// "Prevent all noncombat damage that would be dealt to other creatures you control." (Crystal Barricade)
export const barricaded = (game, o) => isCreature(game, o) && staticsOf(game, o.controller).some((s) => s.preventNoncombatToOthers && s.source !== o.uid);
// "Until end of turn, damage that would reduce your life total to less than 1 reduces it to 1 instead." (Angel's Grace)
export const graced = (game, pid) => (game.turn?.grantedStatics || []).some((s) => s.lifeFloor && s.controller === pid);

// More events a trigger can watch
export function widen11Triggers(game, ev, { each }) {
  if (ev.type === 'hurtBy') each('sourceHurtsSelf', (x) => x.uid === ev.uid); // Phyrexian Obliterator: ev.pid controls the source, ev.n the damage
  if (ev.type === 'doorUnlocked') each('doorOpens', (x, t) => x.uid === ev.uid && t.door === ev.door);
  if (ev.type === 'move' && ev.to === 'battlefield') each('doorOpens', (x, t) => x.uid === ev.newUid && doorsOf(x).includes(t.door)); // cast as that half
  if (ev.type === 'cardDrawn' && ev.nth === 2 && ev.pid === game.turn?.active) each('secondDrawOwnTurn', () => true);
  if (ev.type === 'cast' && game.turn?.active === ev.pid && game.turn.spellsCast?.[ev.pid] === 2) each('secondSpellOwnTurn', () => true);
  // Port Razer: "can't attack a player it has already attacked this turn"
  if (ev.type === 'attack' && !ev.defenderPerm) { const o = at(game, ev.uid); if (o && scriptPart(game, o, 'attacksEachPlayerOnce')) { const turn = game.turn?.number, c = o.cantAttackPlayers; o.cantAttackPlayers = { turn, pids: [...new Set([...(c?.turn === turn ? c.pids : []), ev.defender])] }; } }
}

export function widen11Effects() { return {
  everyTypeSelf(game, ctx) { const o = at(game, ctx.source); if (o) (o.temp ||= {}).everyType = true; return null; }, // Mutavault
  puzzleBox(game) {
    const pid = game.turn?.active, hand = pid && !game.playerById(pid)?.lost ? [...zoneList(game, 'hand', pid)] : [];
    if (!hand.length) return null;
    for (const u of hand) moveObject(game, game.objects.get(u), 'library', { by: null, quiet: true, index: -1 });
    drawCards(game, pid, hand.length, { by: null });
    return `${game.playerName(pid)} put ${hand.length} card${hand.length === 1 ? '' : 's'} from their hand on the bottom of their library and drew that many`;
  },
  sashEats(game, ctx) {
    const o = game.objects.get(ctx.targets?.[0]);
    if (o?.zone !== 'graveyard') return null;
    const grows = isPermanentCard(game, o), name = game.cardName(o);
    moveObject(game, o, 'exile', { by: null, quiet: true });
    const said = grows ? EFFECTS.addCounter(game, ctx, 1, { to: 'self' }) : null;
    return `exiled ${name}${said ? `; ${said}` : ''}`;
  },
  // "create a 3/3 red Ogre creature token unless that creature's controller pays {3}"
  ogreToll(game, ctx, n) {
    const paid = payOrNot(game, { ...ctx, event: { controller: ctx.event?.controller } }, n, `${game.playerName(ctx.controller)} gets a 3/3 Ogre`);
    return paid || EFFECTS.createToken(game, ctx, { name: 'Ogre', pt: [3, 3], colors: ['R'], types: 'Token Creature — Ogre', keywords: [], text: '' }, {});
  },
  // "exile target spell. It becomes plotted."
  plotSpell(game, ctx) {
    const o = game.objects.get(ctx.targets?.[0]);
    if (o?.zone !== 'stack' || o.ability) return null;
    const name = game.cardName(o), { obj } = moveObject(game, o, 'exile', { by: null, quiet: true });
    if (obj?.zone === 'exile') obj.playableBy = { pid: obj.owner, turn: game.turn?.number, after: true, free: true, plotted: true, castOnly: true };
    game.emit('countered', { uid: o.uid, newUid: obj?.uid ?? null, by: ctx.controller, text: `${name} was exiled from the stack.` }, { by: null, manual: false });
    return `${name} was exiled${obj ? `: it's plotted, and ${game.playerName(obj.owner)} may cast it on a later turn` : ''}`;
  },
  mayBounceOther(game, ctx, _v, eff) {
    const mine = field(game).filter((o) => o.controller === ctx.controller && o.uid !== ctx.source && isCreature(game, o)).map((o) => o.uid);
    if (!mine.length) return null;
    if (!ctx.answer) return wait(ctx.controller, `${ctx.name}: return another creature you control to its owner's hand? (or choose none)`, mine.map((u) => opt(game, u)), 0, 1);
    const o = game.objects.get(answer(ctx).find((u) => mine.includes(u)));
    if (!o) return null;
    const name = game.cardName(o);
    moveObject(game, o, 'hand', { by: ctx.controller, quiet: true });
    mark(game, ctx, eff);
    return `${name} returned to ${game.playerName(o.owner)}'s hand`;
  },
  // "Target player searches their library for a card, then shuffles and puts that card on top."
  targetTutorsTop(game, ctx) { const pid = ctx.targets?.[0]; return game.playerById(pid) ? EFFECTS.search(game, { ...ctx, controller: pid }, { type: '', to: 'top' }) : null; },
  // Winds of Abandon, overloaded: all of them exiled, then each of their controllers searches for that many basic lands
  windsEach(game, ctx) {
    const s = st(game, ctx, 'winds'), spec = (n) => ({ type: 'Basic Land', to: 'battlefield', tapped: true, n });
    let ans = ctx.answer;
    if (!s.left) {
      const gone = field(game).filter((o) => o.controller !== ctx.controller && isCreature(game, o));
      if (!gone.length) return 'no creatures to exile';
      s.left = inTurnOrder(game, ctx.controller).map((p) => [p.id, gone.filter((o) => o.controller === p.id).length]).filter(([, n]) => n);
      s.said = [`exiled ${names(game, gone)}`];
      for (const o of gone) moveObject(game, o, 'exile', { by: null, quiet: true });
      ans = null;
    }
    for (; s.left.length; s.left.shift(), ans = null) {
      const [pid, n] = s.left[0];
      if (searchBlocked(game, pid)) continue;
      if (ans) { s.said.push(searchPut(game, pid, spec(n), answer({ answer: ans }))); continue; }
      const found = searchOptions(game, pid, spec(n));
      record(game, { type: 'searchedLibrary', pid });
      return wait(searcherOf(game, pid), `${ctx.name}: ${game.playerName(pid)} searches their library for ${n === 1 ? 'a basic land card' : `up to ${n} basic land cards`}`, found, 0, Math.min(n, found.length), true);
    }
    return s.said.filter(Boolean).join('; ');
  },
  angelsGrace(game, ctx) {
    tilEnd(game, ctx, { cantLoseGame: true });
    tilEnd(game, ctx, { lifeFloor: 1 });
    return `${game.playerName(ctx.controller)} can't lose the game this turn, and their opponents can't win it`;
  },
  shieldEach(game, ctx, filter) {
    const os = field(game).filter((o) => matches(game, filter, o, { controller: ctx.controller, source: ctx.source }));
    for (const o of os) o.temp = { ...o.temp, shield: true };
    return os.length ? `damage to ${names(game, os)} is prevented this turn` : null;
  },
  // Improvisation Capstone: exiled one by one until their mana values add up to n; any of them cast free, now
  exileToMv(game, ctx, n) {
    const pid = ctx.controller, got = [];
    for (let sum = 0; sum < n && zoneList(game, 'library', pid).length;) {
      const o = game.objects.get(zoneList(game, 'library', pid)[0]);
      sum += manaValueOf(game, o);
      const { obj } = moveObject(game, o, 'exile', { by: null, quiet: true });
      if (!obj) break;
      got.push(obj);
    }
    if (!got.length) return null;
    const said = `${game.playerName(pid)} exiled ${names(game, got)}`;
    game.emit('exile', { text: `${said} (${ctx.name}).` }, { by: null, manual: false });
    EFFECTS.castFromHandFree(game, ctx, { zones: ['exile'], only: got.map((o) => o.uid), count: 99, prompt: 'cast a spell from among the exiled cards without paying its mana cost?' });
    return said;
  },
  // Paradigm: the spell is exiled; after the first one of that name resolves, a copy may be cast free in each of your first main phases
  paradigm(game, ctx) {
    const o = game.objects.get(ctx.stackUid), p = game.playerById(ctx.controller), name = cardOf(game, o)?.name;
    if (!o || !p || !name) return null;
    o.exileAfter = true;
    if ((p.emblems || []).some((e) => e.paradigm === name)) return null;
    (p.emblems ||= []).push({ paradigm: name, from: name, name, text: `At the beginning of each of your first main phases, you may cast a copy of ${name} from exile without paying its mana cost.`, triggers: [{ on: 'yourPrecombatMain', text: `You may cast a copy of ${name} from exile without paying its mana cost.`, do: [{ castParadigm: name }] }] });
    return `${p.name} may cast a copy of ${name} at the beginning of each of their first main phases`;
  },
  castParadigm(game, ctx, name) {
    const o = (game.zones.exile || []).map((u) => game.objects.get(u)).find((x) => x?.owner === ctx.controller && !x.faceDown && cardOf(game, x)?.name === name);
    if (!o) return `${name} is not in exile`;
    o.playableBy = { pid: ctx.controller, turn: game.turn?.number, free: true, copies: 1 };
    return `${game.playerName(ctx.controller)} may cast a copy of ${name} this turn without paying its mana cost`;
  },
  openYard(game, ctx, spec) {
    tilEnd(game, ctx, { openYard: spec });
    return `${game.playerName(ctx.controller)} may cast ${spec.types ? 'instant and sorcery ' : ''}spells from ${spec.any ? 'any' : 'their'} graveyard this turn`;
  },
  // "Exile this Saga, then return it to the battlefield (front face up)."
  exileReturnFront(game, ctx) {
    const o = at(game, ctx.source);
    if (!o || o.token) return null;
    const { obj } = moveObject(game, o, 'exile', { by: null, quiet: true });
    const { obj: back } = obj?.zone === 'exile' ? moveObject(game, obj, 'battlefield', { by: null, quiet: true, controller: obj.owner }) : {};
    return back?.zone === 'battlefield' ? `returned as ${game.cardName(back)}` : null;
  },
  studyMill(game, ctx, n) {
    const pid = ctx.controller, s = st(game, ctx, 'study'), fits = (u) => { const o = game.objects.get(u); return o?.zone === 'graveyard' && /\bCreature\b/.test(typeOf(game, o)); };
    if (!s.milled) {
      const got = millCards(game, pid, n), said = `${game.playerName(pid)} milled ${got.length ? names(game, got) : 'nothing'}`;
      s.milled = got.map((o) => o.uid);
      const can = s.milled.filter(fits);
      if (!can.length) return said;
      if (can.length > 1) { game.emit('reveal', { pid, text: `${said}.` }, { by: null, manual: false }); return wait(pid, `${ctx.name}: return a creature card milled this way to your hand`, can.map((u) => opt(game, u)), 1, 1); }
      s.said = said;
    }
    const o = game.objects.get(answer(ctx).find((u) => s.milled.includes(u) && fits(u)) ?? s.milled.find(fits));
    if (!o) return s.said || null;
    const name = game.cardName(o);
    moveObject(game, o, 'hand', { by: null, quiet: true });
    return `${s.said ? `${s.said}; ` : ''}${game.playerName(pid)} returned ${name} to their hand`;
  },
}; }
