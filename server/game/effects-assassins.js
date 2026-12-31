// What the cards of cards/scripts-assassins.js need beyond the usual effects (31 Dec 2026).
import { putCounters } from './counters.js';
import { moveObject, zoneList, shuffleLibrary, millCards, foundMove, searcherOf } from './zones.js';
import { record } from './triggers.js';
import { typeWord } from './targets-filter.js';
import { shuffle } from './util.js';
import { cardCopyTokens } from './effects-decks.js';
import { EFFECTS, markPaid, searchBlocked } from './effects.js';

const at = (game, u) => { const o = game.objects.get(u); return o?.zone === 'battlefield' ? o : null; };
const opt = (game, u, more = '') => ({ value: u, label: `${game.cardName(game.objects.get(u))}${more}`, card: game.objects.get(u).card });
const wait = (pid, prompt, options, min, max, priv = false) => ({ wait: { pid, kind: 'resolve', private: priv, prompt, options, min, max } });
const answer = (ctx) => [].concat(ctx.answer ?? []);
const names = (game, us) => us.map((u) => game.cardName(game.objects.get(u))).join(', ');
const lineOf = (game, u) => { const c = game.card(game.objects.get(u)?.card); return String((c?.faces?.length > 1 && c.layout !== 'split' ? c.faces[0].type : c?.type) || ''); };
const st = (game, ctx, key) => { const r = game.objects.get(ctx.stackUid)?.resolving || (ctx.resolving ||= {}); return (r[key] ||= {}); };
// exiled with a counter of that kind on it (a token has no card to keep)
function exileWith(game, ctx, o, kind) {
  const { obj } = moveObject(game, o, 'exile', { by: null, quiet: true });
  if (obj && !obj.token) putCounters(game, obj, kind, 1, ctx.controller);
  return obj;
}
const exiledOf = (game, pid, kind) => (game.zones.exile || []).map((u) => game.objects.get(u)).filter((o) => o.owner === pid && o.counters?.[kind] > 0);

// ---------- conditions ----------
export function assassinIf(game, c, ctx) {
  const src = game.objects.get(ctx.source);
  if (c.countersOnSelf) return Object.values(src?.counters || {}).reduce((n, k) => n + k, 0) >= c.countersOnSelf; // "has two or more counters on it" (of any kind)
  if (c.opponentIsMonarch) return !!game.monarch && game.monarch !== ctx.controller;
  if (c.dealtNoDamageYet) return !!src && !src.everDealt;
  if (c.hitLifeAtMost != null) { const p = game.playerById(ctx.event?.player); return !!p && !p.lost && p.life <= c.hitLifeAtMost; }
  if (c.assassinAttackedThem) return !!game.turn?.assassinAt?.[ctx.event?.pid ?? ctx.event?.player]?.includes(ctx.controller);
  return undefined;
}

export function assassinEffects() { return {
  // "exile (up to one) target … card from … graveyard with a memory counter on it" (Altaïr, The Animus)
  exileRemembered(game, ctx) {
    const o = game.objects.get(ctx.targets?.[0]);
    if (o?.zone !== 'graveyard') return null;
    const name = game.cardName(o);
    return exileWith(game, ctx, o, 'memory') ? `exiled ${name} with a memory counter on it` : null;
  },
  // Altaïr: "for each creature card you own in exile with a memory counter on it, create a tapped and attacking token that's a copy of it.
  // Exile those tokens at end of combat."
  relive(game, ctx) {
    const cards = exiledOf(game, ctx.controller, 'memory').filter((o) => /\bCreature\b/.test(lineOf(game, o.uid))), me = at(game, ctx.source), made = [];
    for (const src of cards) for (const t of cardCopyTokens(game, ctx.controller, src, 1)) {
      made.push(game.cardName(t));
      if (!game.combat) continue;
      t.tapped = true;
      t.attacking = me?.attacking ?? ctx.event?.defender ?? game.combat.defenders?.[0] ?? null;
      t.attackPerm = me?.attackPerm ?? null;
      t.exileAtEndCombat = game.turn?.number ?? 0;
    }
    return made.length ? `created tapped and attacking copies of ${made.join(', ')}` : null;
  },
  // Adéwalé: "reveal the top six cards of your library. Put an Assassin, Pirate, or Vehicle card from among them into your hand and the rest on the bottom"
  revealTake(game, ctx, { n, types }) {
    const me = ctx.controller, s = st(game, ctx, 'revealTake');
    if (!s.top) {
      s.top = zoneList(game, 'library', me).slice(0, n);
      if (!s.top.length) return null;
      game.emit('reveal', { pid: me, text: `${game.playerName(me)} revealed ${names(game, s.top)}.` }, { by: null, manual: false });
    }
    const top = s.top.filter((u) => game.objects.get(u)?.zone === 'library'), can = top.filter((u) => types.some((t) => typeWord(game, game.objects.get(u), t)));
    if (!ctx.answer && can.length > 1) return wait(me, `${ctx.name}: which card goes to your hand?`, can.map((u) => opt(game, u)), 1, 1);
    const pick = answer(ctx).find((u) => can.includes(u)) ?? can[0], name = pick && game.cardName(game.objects.get(pick));
    if (pick) moveObject(game, game.objects.get(pick), 'hand', { by: null, quiet: true });
    const lib = zoneList(game, 'library', me), rest = shuffle(top.filter((u) => u !== pick));
    for (const u of rest) lib.splice(lib.indexOf(u), 1);
    lib.push(...rest);
    return `${game.playerName(me)} put ${name || 'none of them'} into their hand and the rest on the bottom`;
  },
  // Edward Kenway: "look at the top card of that player's library, then exile it face down. You may play that card for as long as it remains exiled."
  plunderTop(game, ctx) {
    const pid = ctx.event?.player, me = ctx.controller, u = game.playerById(pid) && zoneList(game, 'library', pid)[0];
    if (!u) return null;
    const { obj } = moveObject(game, game.objects.get(u), 'exile', { by: null, quiet: true, faceDown: true });
    if (!obj) return null;
    Object.assign(obj, { hiddenFromOwner: pid !== me, revealedTo: [me], exiledWith: ctx.source, playableBy: { pid: me, turn: game.turn?.number, whileExiled: true } });
    return `${game.playerName(me)} exiled the top card of ${game.playerName(pid)}'s library face down, and may play it`;
  },
  // Eivor: "you mill that many cards. You may put a Saga card and/or a land card from among them onto the battlefield."
  millSagaLand(game, ctx, n) {
    const me = ctx.controller, s = st(game, ctx, 'saga');
    const there = (u) => game.objects.get(u)?.zone === 'graveyard', saga = (u) => /\bSaga\b/.test(lineOf(game, u)), land = (u) => /\bLand\b/.test(lineOf(game, u));
    if (!s.got) {
      const got = millCards(game, me, n);
      s.got = got.map((o) => o.uid).filter((u) => there(u) && (saga(u) || land(u)));
      const words = `${game.playerName(me)} milled ${got.map((o) => game.cardName(o)).join(', ') || 'nothing'}`;
      if (!s.got.length) return words;
      game.emit('reveal', { pid: me, text: `${words}.` }, { by: null, manual: false });
    }
    const can = s.got.filter(there);
    if (!ctx.answer) return wait(me, `${ctx.name}: put a Saga card and/or a land card onto the battlefield?`, can.map((u) => opt(game, u)), 0, Math.min(2, can.length));
    const picks = [...new Set(answer(ctx))].filter((u) => can.includes(u)).slice(0, 2);
    // one as the Saga and one as the land: two of the same kind don't go together
    const take = picks.length === 2 && !((saga(picks[0]) && land(picks[1])) || (land(picks[0]) && saga(picks[1]))) ? picks.slice(0, 1) : picks;
    const said = names(game, take);
    for (const u of take) moveObject(game, game.objects.get(u), 'battlefield', { by: null, quiet: true, controller: me });
    return said ? `${game.playerName(me)} put ${said} onto the battlefield` : `${game.playerName(me)} put none of them onto the battlefield`;
  },
  // Evie Frye: "then discard a card. When you discard a creature card this way, target creature you control can't be blocked this turn."
  discardForStealth(game, ctx) {
    const s = st(game, ctx, 'evie');
    s.hand ||= zoneList(game, 'hand', ctx.controller).map((u) => ({ u, creature: /\bCreature\b/.test(lineOf(game, u)) }));
    const said = EFFECTS.discard(game, ctx, 1, { to: 'you' });
    if (said?.wait) return said;
    const left = zoneList(game, 'hand', ctx.controller);
    if (s.hand.some((x) => x.creature && !left.includes(x.u))) EFFECTS.reflex(game, ctx, { target: 'creature.you', text: "When you discard a creature card this way, target creature you control can't be blocked this turn.", do: [{ grantKeyword: 'unblockable' }] });
    return said;
  },
  // Jacob Frye: "exile up to one target … card … from your graveyard. If you do, copy it. You may cast the copy." At any time this turn, paying for it.
  exileCastCopy(game, ctx) {
    const o = game.objects.get(ctx.targets?.[0]), me = ctx.controller;
    if (o?.zone !== 'graveyard') return null;
    const name = game.cardName(o), { obj } = moveObject(game, o, 'exile', { by: null, quiet: true });
    if (!obj || obj.token) return null;
    obj.playableBy = { pid: me, turn: game.turn?.number, copies: 1, castOnly: true, flash: true };
    return `exiled ${name}; ${game.playerName(me)} may cast a copy of it this turn`;
  },
  // "search your graveyard, hand, and library for a card named …": { searchZones: { name, zones, to } }, `to: 'target'` for a target player's
  searchZones(game, ctx, { name, zones, to }, eff) {
    const pid = eff?.to === 'target' ? (ctx.targets || []).find((t) => game.playerById(t)) : ctx.controller, p = game.playerById(pid);
    if (!p || p.lost) return null;
    const barred = searchBlocked(game, p.id), looks = zones.filter((z) => z !== 'library' || !barred);
    const can = looks.flatMap((z) => zoneList(game, z, p.id).filter((u) => game.cardName(game.objects.get(u)) === name));
    if (!ctx.answer) {
      if (looks.includes('library')) record(game, { type: 'searchedLibrary', pid: p.id });
      return wait(looks.includes('library') ? searcherOf(game, p.id) : p.id, `${ctx.name}: search for ${name}`, [...can.map((u) => opt(game, u, ` (${game.objects.get(u).zone})`)), { value: 'none', label: can.length ? "Don't take it" : `${name} isn't there` }], 1, 1, true);
    }
    const u = answer(ctx).find((x) => can.includes(x)), from = u && game.objects.get(u).zone;
    const how = { by: null, quiet: true, controller: p.id };
    const taken = from === 'library' ? foundMove(game, p.id, game.objects.get(u), to, how).taken : u ? (moveObject(game, game.objects.get(u), to, how), false) : false;
    if (looks.includes('library')) shuffleLibrary(game, p.id);
    if (!u) return `${p.name} searched and took nothing`;
    return taken ? `${p.name} found ${name}, and it was exiled` : `${p.name} put ${name} from their ${from} ${to === 'hand' ? 'into their hand' : 'onto the battlefield'}`;
  },
  // Etrata: "exile target creature that player controls and put a hit counter on that card. That player loses the game if they own three or
  // more exiled cards with hit counters on them. Etrata's owner shuffles Etrata into their library."
  silence3(game, ctx) {
    const o = at(game, ctx.targets?.[0]), pid = ctx.event?.player, me = at(game, ctx.source), out = [];
    if (o) { const name = game.cardName(o); exileWith(game, ctx, o, 'hit'); out.push(`exiled ${name} with a hit counter on it`); }
    const loses = exiledOf(game, pid, 'hit').length >= 3;
    if (me) { const { owner } = me; moveObject(game, me, 'library', { by: null, quiet: true }); shuffleLibrary(game, owner); out.push(`${ctx.name} was shuffled into ${game.playerName(owner)}'s library`); }
    if (loses) out.push(EFFECTS.loseGame(game, ctx, true, { to: `pids:${pid}` }));
    return out.filter(Boolean).join('; ') || null;
  },
  // Mari: "Whenever a creature an opponent controls dies, exile it with a hit counter on it."
  exileDiedHit(game, ctx) {
    const o = [ctx.event?.uid, ctx.event?.newUid].map((u) => game.objects.get(u)).find((x) => x?.zone === 'graveyard');
    if (!o) return null;
    const name = game.cardName(o);
    return exileWith(game, ctx, o, 'hit') ? `exiled ${name} with a hit counter on it` : null;
  },
  // "you may remove a hit counter from a card that player owns in exile" (mark: it was)
  spendHitCounter(game, ctx, _v, eff) {
    const pid = ctx.event?.player, can = exiledOf(game, pid, 'hit').map((o) => o.uid);
    if (!can.length) return null;
    if (!ctx.answer) return wait(ctx.controller, `${ctx.name}: remove a hit counter to draw a card and create two Treasures?`, can.map((u) => opt(game, u)), 0, 1);
    const o = game.objects.get(answer(ctx).find((u) => can.includes(u)));
    if (!o) return null;
    o.counters.hit -= 1;
    if (!o.counters.hit) delete o.counters.hit;
    markPaid(game, ctx, eff);
    return `${game.playerName(ctx.controller)} removed a hit counter from ${game.cardName(o)}`;
  },
  // Ratonhnhaké꞉ton: "When you do, return target Equipment card from your graveyard to the battlefield, then attach it to that token."
  armCreated(game, ctx) {
    const token = game.objects.get(ctx.stackUid)?.created;
    if (!at(game, token)) return null;
    return EFFECTS.reflex(game, ctx, { target: 'card.yourGraveyard.Equipment', text: 'When you do, return target Equipment card from your graveyard to the battlefield, then attach it to that token.', do: [{ returnOnto: token }] });
  },
  returnOnto(game, ctx, token) {
    const o = game.objects.get(ctx.targets?.[0]);
    if (o?.zone !== 'graveyard') return null;
    const { obj } = moveObject(game, o, 'battlefield', { by: null, quiet: true, controller: ctx.controller }), t = at(game, token);
    if (!obj) return null;
    if (t) obj.attachedTo = t.uid;
    return `returned ${game.cardName(obj)} to the battlefield${t ? `, attached to ${game.cardName(t)}` : ''}`;
  },
}; }
