// What the cards of cards/scripts-widen13.js need beyond the usual effects (1 Jan 2027).
import { at, field, mine, typeOf, opt, names, foes, tilEnd, zone, YES, flow, later } from './loaded-kit.js';
import { moveObject, zoneList, drawCards, millCards, shuffleLibrary, searchOptions, searcherOf, becomeCopy, setController } from './zones.js';
import { allStatics, characteristics, isCreature } from './layers.js';
import { matches, manaValueOf } from './targets-filter.js';
import { record } from './triggers.js';
import { playerCountersAfter } from './counters.js';
import { EFFECTS, searchBlocked } from './effects.js';

const isA = (line, w) => new RegExp(`\\b${w}\\b`).test(line);
const typeline = (game, o) => characteristics(game, o).type;
const exile = (game, o) => moveObject(game, o, 'exile', { by: null, quiet: true }).obj;
const discard = (game, pid, u) => { moveObject(game, game.objects.get(u), 'graveyard', { by: pid, quiet: true }); record(game, { type: 'discards', pid, n: 1 }); };
const enter = (game, u, pid) => { const { obj } = moveObject(game, game.objects.get(u), 'battlefield', { by: null, quiet: true, controller: pid }); return obj?.zone === 'battlefield' ? obj : null; };
const gearOn = (game, o) => field(game).filter((x) => x.attachedTo === o.uid && isA(typeline(game, x), 'Equipment'));
const now = (game) => game.turn?.number;
const gains = (o, ...words) => { o.temp = { ...o.temp, keywords: [...(o.temp?.keywords || []), ...words] }; };

export function widen13If(game, c, ctx) {
  if (c.equippedAttack) return field(game).some((o) => o.controller === ctx.controller && !o.attackPerm && o.attacking === ctx.event?.player && gearOn(game, o).length > 0); // Akiri, Fearless Voyager
  if (c.paidByThis) return (ctx.event?.paidBy || []).includes(ctx.source); // Barracks of the Thousand
  if (c.hostsTurn) return at(game, at(game, ctx.source)?.attachedTo)?.controller === game.turn?.active; // Dance of the Dead
  return undefined;
}
export function widen13Word(game, q, o, ctx) {
  if (q === 'targetsYou') return [...(o.targets || []), ...(o.modeTargets || []).flat()].includes(ctx.controller); // Dawn Charm
  return null;
}
export function widen13Count(game, name, ctx) {
  if (name === 'foodChain') return 1 + (game.objects.get(ctx.stackUid)?.sacrificed || []).reduce((n, x) => n + (x.mv || 0), 0);
  throw new Error(`Unknown count widen13:${name}`);
}

// ---- rules ----
// "hexproof from monocolored" (Dragonfire Blade), "hexproof from activated and triggered abilities" (Volatile Stormdrake);
// `ability`: whether it's an ability that would target it
export function hexproofOf(game, t, src, ability) {
  const { keywords } = characteristics(game, t);
  return (ability && keywords.has('hexproof from abilities')) || (!!src && keywords.has('hexproof from monocolored') && (characteristics(game, src).colors || []).length === 1);
}
// "Creature cards in graveyards and libraries can't enter the battlefield. Players can't cast spells from graveyards or libraries."
const caged = (game) => allStatics(game).some((s) => s.cage);
export const cagedIn = (game, o, to) => to === 'battlefield' && (o.zone === 'graveyard' || o.zone === 'library') && !o.token && !o.ability && isA(typeOf(game, { card: o.card, face: 0 }), 'Creature') && caged(game);
export const cageNoCast = (game, z) => (z === 'graveyard' || z === 'library') && caged(game);
// "If a source you control would deal damage to an opponent, prevent that damage and each opponent mills that many cards."
export const damageMills = (game, by, pid) => !!by && by !== pid && allStatics(game).some((s) => s.damageMills && s.controller === by);
// "If you would get one or more counters, you get that many plus one" (Winding Constrictor)
export const moreOnYou = (game, pid) => allStatics(game).reduce((n, s) => n + (s.youGetMoreCounters && s.controller === pid ? s.youGetMoreCounters : 0), 0);
// how much less equipping costs "for each color of the creature it targets"; before there's a target, the best it could be
export const colorsLess = (game, o, t) => Math.max(0, ...(t ? [at(game, t)].filter(Boolean) : mine(game, o.controller)).map((x) => (characteristics(game, x).colors || []).length));

export function widen13Effects() { return {
  thrash(game, ctx, n) {
    const pid = ctx.controller;
    return flow(game, ctx, 'thrash', (ask, once) => {
      const [d] = ask('discard', pid, `discard a card to exile the top ${n} cards of your library and play one of them this turn? (or choose none)`, zoneList(game, 'hand', pid).map((u) => opt(game, u)), 0, 1, true);
      if (!d) return `${game.playerName(pid)} discarded nothing`;
      const got = once('exile', () => { discard(game, pid, d); return zoneList(game, 'library', pid).slice(0, n).map((u) => exile(game, game.objects.get(u))?.uid).filter(Boolean); });
      const [u] = ask('pick', pid, 'choose the card you may play this turn', got.map((v) => opt(game, v)));
      if (!u) return null;
      game.objects.get(u).playableBy = { pid, turn: now(game) };
      return `exiled ${names(game, got.map((v) => game.objects.get(v)))}; ${game.playerName(pid)} may play ${game.cardName(game.objects.get(u))} this turn`;
    });
  },
  bubblingMuck(game) { if (game.turn) game.turn.muck = (game.turn.muck || 0) + 1; return 'Swamps tapped for mana add an additional {B} this turn'; },
  shinobiExile(game, ctx, n) {
    const them = ctx.event?.player;
    const got = zoneList(game, 'library', them).slice(0, n).map((u) => exile(game, game.objects.get(u))).filter(Boolean);
    for (const o of got) o.playableBy = { pid: ctx.controller, turn: now(game), free: true };
    return got.length ? `${game.playerName(them)} exiled ${names(game, got)}; ${game.playerName(ctx.controller)} may play them free this turn` : null;
  },
  nashiExile(game, ctx) {
    const got = game.players.filter((p) => !p.lost).map((p) => zoneList(game, 'library', p.id)[0]).filter(Boolean).map((u) => exile(game, game.objects.get(u))).filter(Boolean);
    for (const o of got) o.playableBy = { pid: ctx.controller, turn: now(game), lifeForMv: true, group: `nashi${ctx.stackUid}` };
    return got.length ? `exiled ${names(game, got)}; ${game.playerName(ctx.controller)} may play one of them this turn, paying life for its mana value` : null;
  },
  sunforge(game, ctx, most) {
    const pid = ctx.controller;
    if (searchBlocked(game, pid)) return `${game.playerName(pid)} can't search their library`;
    const r = flow(game, ctx, 'sunforge', (ask, once) => {
      once('search', () => { record(game, { type: 'searchedLibrary', pid }); return true; });
      const fits = (u) => { const o = game.objects.get(u), c = game.card(o.card); return isA(c?.type || '', 'Instant') && (c.colors || []).some((k) => 'RW'.includes(k)) && manaValueOf(game, o) <= most; };
      const [u] = ask('find', searcherOf(game, pid), `find a red or white instant card with mana value ${most} or less to cast free (or choose none)`, searchOptions(game, pid, { type: 'Instant' }).filter((x) => fits(x.value)), 0, 1, true);
      const o = u && exile(game, game.objects.get(u));
      shuffleLibrary(game, pid);
      return { uid: o?.uid };
    });
    if (r.wait) return r;
    if (!r.uid) return `${game.playerName(pid)} found nothing`;
    return `found ${game.cardName(game.objects.get(r.uid))}; ${EFFECTS.castFromHandFree(game, ctx, { zones: ['exile'], only: [r.uid], prompt: 'cast it without paying its mana cost?', orHand: { uid: r.uid, shuffleIn: true } })}`;
  },
  eladamri(game, ctx) {
    const pid = ctx.controller, top = zoneList(game, 'library', pid)[0];
    return flow(game, ctx, 'eladamri', (ask) => {
      const [u] = ask('card', pid, 'reveal a card from your hand or the top card of your library: a creature card goes onto the battlefield', [...(top ? [{ ...opt(game, top), label: `${game.cardName(game.objects.get(top))} (top of your library)` }] : []), ...zoneList(game, 'hand', pid).map((v) => opt(game, v))], 1, 1, true);
      const o = game.objects.get(u), name = o && game.cardName(o);
      if (!o) return null;
      game.emit('reveal', { pid, card: o.card, text: `${game.playerName(pid)} revealed ${name} (${ctx.name}).` }, { by: null, manual: false });
      return isA(typeOf(game, o), 'Creature') && enter(game, u, pid) ? `put ${name} onto the battlefield` : `${name} stays where it was`;
    });
  },
  wardenEndure(game, ctx) {
    const n = Object.values(at(game, ctx.source)?.counters || {}).reduce((a, b) => a + b, 0);
    return n ? EFFECTS.endure(game, ctx, n, { to: 'eventObject' }) : `${ctx.name} has no counters on it`;
  },
  stormdrake(game, ctx, energy) {
    const pid = ctx.controller, p = game.playerById(pid);
    return flow(game, ctx, 'stormdrake', (ask, once) => {
      const o = at(game, ctx.targets?.[0]);
      const swapped = once('swap', () => {
        const me = at(game, ctx.source);
        if (!me || !o || me.controller === o.controller) return false;
        const a = me.controller, b = o.controller;
        setController(game, me, b); setController(game, o, a);
        p.counters = { ...p.counters, energy: (p.counters?.energy || 0) + playerCountersAfter(game, pid, energy, pid) };
        return true;
      });
      if (!swapped) return 'no exchange';
      const name = game.cardName(o), mv = manaValueOf(game, o), have = p.counters.energy;
      const pay = have >= mv && ask('pay', pid, `pay ${mv} energy to keep ${name}? (you have ${have})`, [{ value: 'yes', label: `Pay ${mv} energy`, primary: true }, { value: 'no', label: `Sacrifice ${name}` }])[0] === 'yes';
      if (pay) p.counters.energy -= mv; else moveObject(game, o, 'graveyard', { by: pid, quiet: true, sacrifice: true });
      return `exchanged control of ${ctx.name} and ${name}, then ${pay ? `paid ${mv} energy` : `sacrificed ${name}`}`;
    });
  },
  akiri(game, ctx) {
    const pid = ctx.controller;
    return flow(game, ctx, 'akiri', (ask) => {
      const on = mine(game, pid).flatMap((o) => gearOn(game, o).map((e) => ({ value: e.uid, label: `${game.cardName(e)} (on ${game.cardName(o)})`, card: e.card })));
      const [u] = ask('gear', pid, 'unattach an Equipment to tap its creature and give it indestructible? (or choose none)', on, 0, 1), gear = at(game, u), o = gear && at(game, gear.attachedTo);
      if (!o) return 'nothing unattached';
      gear.attachedTo = null;
      o.tapped = true;
      gains(o, 'indestructible');
      return `${game.cardName(gear)} came off ${game.cardName(o)}, which is tapped and indestructible until end of turn`;
    });
  },
  // The True Scriptures III, then back to Sheoldred
  trueScriptures(game, ctx) {
    const back = game.players.flatMap((p) => zone(game, 'graveyard', p.id)).filter((o) => isA(typeOf(game, o), 'Creature')).map((o) => enter(game, o.uid, ctx.controller)).filter(Boolean);
    const me = at(game, ctx.source), gone = me && !me.token && exile(game, me);
    if (gone?.zone === 'exile') moveObject(game, gone, 'battlefield', { by: null, quiet: true, controller: gone.owner });
    return `${back.length ? `${names(game, back)} came back under ${game.playerName(ctx.controller)}'s control` : 'no creature cards came back'}${gone ? `; ${ctx.name} returned front face up` : ''}`;
  },
  deepestGrowth(game, ctx) {
    const pid = ctx.controller;
    return flow(game, ctx, 'growth', (ask, once) => {
      const top = once('reveal', () => { const t = zoneList(game, 'library', pid).slice(0, ctx.event?.n || 0); if (t.length) game.emit('reveal', { pid, text: `${game.playerName(pid)} revealed ${names(game, t.map((u) => game.objects.get(u)))} (${ctx.name}).` }, { by: null, manual: false }); return t; });
      const of = (w) => top.filter((u) => isA(typeOf(game, game.objects.get(u)), w)).map((u) => opt(game, u));
      const [c] = ask('creature', pid, 'put a creature card from among them onto the battlefield? (or choose none)', of('Creature'), 0, 1);
      const [l] = ask('land', pid, 'put a land card from among them onto the battlefield? (or choose none)', of('Land').filter((x) => x.value !== c), 0, 1);
      const got = [c, l].filter(Boolean).map((u) => enter(game, u, pid)).filter(Boolean), lib = zoneList(game, 'library', pid), rest = top.filter((u) => lib.includes(u));
      game.shuffle(rest);
      for (const u of rest) lib.splice(lib.indexOf(u), 1);
      lib.push(...rest);
      return `${got.length ? `put ${names(game, got)} onto the battlefield` : 'put nothing onto the battlefield'}, the rest on the bottom`;
    });
  },
  handAtEnd(game, ctx) {
    const me = at(game, ctx.source);
    if (!me) return null;
    later(game, ctx, 'end', [{ bounceUid: me.uid }], 'return it to its owner’s hand');
    return `${game.cardName(me)} returns to its owner's hand at the beginning of the next end step`;
  },
  bounceUid(game, ctx, u) { const o = at(game, u), name = o && game.cardName(o); if (o) moveObject(game, o, 'hand', { by: null, quiet: true }); return o ? `${name} returned to its owner's hand` : null; },
  looterCopy(game, ctx) {
    const me = at(game, ctx.source), card = game.objects.get(ctx.targets?.[0]), def = game.objects.get(ctx.stackUid)?.ability?.def;
    if (!me || card?.zone !== 'graveyard') return null;
    return becomeCopy(game, me, card, { keywords: ['flying'], ...(def && { activated: [def] }) }, ctx.controller);
  },
  tapToTransform(game, ctx, n) {
    const pid = ctx.controller;
    return flow(game, ctx, 'smithy', (ask) => {
      const can = field(game).filter((o) => !o.tapped && matches(game, 'artifact|creature.you', o, { controller: pid, source: ctx.source }));
      if (!at(game, ctx.source) || can.length < n || ask('do', pid, `tap ${n} untapped artifacts and/or creatures you control to transform it?`, YES)[0] !== 'yes') return 'not transformed';
      const picked = ask('tap', pid, `choose ${n} to tap`, can.map((o) => opt(game, o.uid)), n, n).map((u) => at(game, u)).filter(Boolean);
      for (const o of picked) o.tapped = true;
      return `tapped ${names(game, picked)}, ${EFFECTS.transformSelf(game, ctx)}`;
    });
  },
  raiseTapped(game, ctx) { const said = EFFECTS.raise(game, ctx), o = field(game).find((x) => x.raisedBy === ctx.source); if (o) o.tapped = true; return said; },
  hostPaysUntap(game, ctx, cost) {
    const o = at(game, at(game, ctx.source)?.attachedTo);
    if (!o) return null;
    const r = EFFECTS.mayPay(game, { ...ctx, controller: o.controller }, cost, {});
    if (r?.wait || !/ paid /.test(r || '')) return r;
    o.tapped = false;
    return `${r} and untapped ${game.cardName(o)}`;
  },
  targetScryDraw(game, ctx, x) {
    const pid = ctx.targets?.[0];
    if (!game.playerById(pid)) return null;
    const r = x > 0 ? EFFECTS.scry(game, { ...ctx, controller: pid }, x) : null;
    if (r?.waitPeek) return r; // looking at the cards; once that's done, the draw
    drawCards(game, pid, 1, { by: null, source: ctx });
    return `${game.playerName(pid)} ${x > 0 ? `scried ${x} and ` : ''}drew a card`;
  },
  everybodyLives(game, ctx) {
    if (!game.turn) return null;
    for (const o of field(game)) if (isCreature(game, o)) gains(o, 'hexproof', 'indestructible');
    for (const p of game.players) if (!p.lost) { (game.turn.playerShield ||= {})[p.id] ||= 'hexproof'; tilEnd(game, { ...ctx, controller: p.id }, { cantLoseGame: true }); }
    game.turn.noLifeLoss = true;
    return 'creatures have hexproof and indestructible, players have hexproof, and nobody can lose life, lose or win this turn';
  },
  spoil(game, ctx, pt) {
    const pid = ctx.targets?.[0], hit = mine(game, pid);
    for (const o of hit) o.temp = { ...o.temp, loseAll: true, pt: [...pt] };
    return `${game.playerName(pid)}'s creatures (${hit.length}) have no abilities and are ${pt.join('/')} until end of turn`;
  },
}; }

// The damage that became milled cards: { player: n }
export const millInstead = (game, mills) => { for (const [pid, n] of Object.entries(mills || {})) millCards(game, pid, n); };
export const skinned = (game, by, n) => { const them = foes(game, by); for (const p of them) millCards(game, p.id, n); return `${n} damage is prevented and ${them.map((p) => p.name).join(', ')} milled ${n}`; };
