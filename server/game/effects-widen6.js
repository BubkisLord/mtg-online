// What the cards of cards/scripts-widen6.js need beyond the usual effects (30 Dec 2026).
import { putCounters } from './counters.js';
import { moveObject, zoneList, drawCards, setController } from './zones.js';
import { allStatics, characteristics, isCreature, oncePerView, scriptOf, hasKeyword } from './layers.js';
import { matches, manaValueOf } from './targets-filter.js';
import { staticsOf } from './statics.js';
import { record } from './triggers.js';
import { payOrNot } from './effects-bend.js';
import { shuffle } from './util.js';
import { EFFECTS, dealDamage } from './effects.js';

const at = (game, u) => { const o = game.objects.get(u); return o?.zone === 'battlefield' ? o : null; };
const opt = (game, u) => ({ value: u, label: game.cardName(game.objects.get(u)), card: game.objects.get(u).card });
const wait = (pid, prompt, options, min, max, priv = false) => ({ wait: { pid, kind: 'resolve', private: priv, prompt, options, min, max } });
const answer = (ctx) => [].concat(ctx.answer ?? []);
const field = (game) => game.zones.battlefield.map((u) => game.objects.get(u));
const typeOf = (game, u) => String(game.card(game.objects.get(u)?.card)?.type || '');
const inTurnOrder = (game, pid) => { const ps = game.players, i = ps.findIndex((p) => p.id === pid); return ps.map((_, k) => ps[(i + k) % ps.length]).filter((p) => !p.lost); };
const st = (game, ctx, key) => { const r = game.objects.get(ctx.stackUid)?.resolving || (ctx.resolving ||= {}); return (r[key] ||= {}); };
const loseLife = (game, pid, n) => { const p = game.playerById(pid); if (!p || p.lost || !(n > 0)) return 0; p.life -= n; p.lostLifeThisTurn = true; return n; };

export function widen6If(game, c, ctx) {
  if (c.opponentControls) return game.players.some((p) => p.id !== ctx.controller && !p.lost && field(game).filter((o) => o.controller === p.id && matches(game, c.opponentControls.filter, o, { controller: ctx.controller, source: ctx.source })).length >= c.opponentControls.n); // Defense of the Heart
  if (c.spentOverPower) { const sp = game.objects.get(ctx.event?.uid), me = at(game, ctx.source); return !!sp && !!me && (sp.manaSpent || 0) > (characteristics(game, me).power || 0); } // Liberator
  return undefined;
}
export function widen6Count(game, name, ctx) {
  // life your opponents have lost this turn (triggers.js counts p.lifeLostThisTurn up to p.lastLife)
  if (name === 'oppsLost') return game.players.filter((p) => p.id !== ctx.controller).reduce((n, p) => n + (p.lifeLostThisTurn || 0) + Math.max(0, (p.lastLife ?? p.life) - p.life), 0);
  if (name === 'power') { const o = at(game, ctx.targets?.[0]); return o ? Math.max(0, characteristics(game, o).power || 0) : 0; }
  throw new Error(`Unknown count widen6:${name}`);
}
export function widen6Word(game, q, o, ctx) {
  // "a creature or planeswalker with the greatest mana value among creatures and planeswalkers they control" (Flare of Malice)
  if (q === 'greatestMvOwn') { const mine = field(game).filter((x) => x.controller === o.controller && /\b(Creature|Planeswalker)\b/.test(characteristics(game, x).type)); return mine.includes(o) && mine.every((x) => manaValueOf(game, x) <= manaValueOf(game, o)); }
  // "that targets you or a creature you control" (Siren Stormtamer)
  if (q === 'targetsYouOrCreature') return [...(o.targets || []), ...(o.modeTargets || []).flat()].filter(Boolean).some((u) => u === ctx.controller || (at(game, u)?.controller === ctx.controller && isCreature(game, at(game, u))));
  return null;
}

// ---- rules ----
// "can't be sacrificed" (Alexios): whether `o` fits a filter for what may be sacrificed
export const sacOk = (game, filter, o, c) => !!o && !scriptOf(game, o)?.cantBeSacrificed && !(o.noSacBy && o.noSacBy === o.controller) && matches(game, filter, o, c);
// "You may spend mana as though it were mana of any color." (Chromatic Orrery): `shown` is what the price still says
export function anyColorPips(game, pid, cost, also = false) {
  if (!cost.pips.some((p) => p.kind === 'mana' && !p.colors.includes('C')) || (!also && !oncePerView(game, `manaAnyColor:${pid}`, () => staticsOf(game, pid).some((s) => s.manaAnyColor) || allStatics(game).some((s) => s.manaAnyColor === 'everyone')))) return cost;
  return { ...cost, pips: cost.pips.map((p) => (p.kind === 'mana' && !p.colors.includes('C') ? { ...p, colors: ['W', 'U', 'B', 'R', 'G', 'C'], shown: p.shown || p.colors } : p)) };
}
// "You may pay {W} and tap four untapped creatures you control with flying rather than pay this spell's mana cost." (Sephara)
// { tapAlt: { cost, filter, n, label } }: the weakest ones first, those that can't attack anyway before them
export function tapAlt(game, pid, spec, o) {
  if (!spec || (spec.alt === 'flashback') !== (o.zone === 'graveyard')) return null;
  const worth = (x) => (x.summoningSick ? 0 : 100) + (characteristics(game, x).power || 0);
  const can = field(game).filter((x) => !x.tapped && matches(game, spec.filter, x, { controller: pid, source: o.uid })).sort((a, b) => worth(a) - worth(b)).map((x) => x.uid);
  return { alt: spec.alt || `tapping ${spec.label}`, cost: spec.cost, from: spec.alt === 'flashback' ? 'graveyard' : 'hand', // "Flashback—Tap an untapped white creature you control." (Prismatic Strands)
     ok: can.length >= spec.n, why: `you have ${spec.label} to tap`, tapAlt: { n: spec.n, label: spec.label, can } };
}
export const equipAnyTime = (game, pid) => staticsOf(game, pid).some((s) => s.equipAnyTime); // Forge Anew
// Vigor: damage to its controller's other creatures becomes +1/+1 counters
export const vigorOver = (game, o) => isCreature(game, o) && staticsOf(game, o.controller).some((s) => (s.othersDamageAsCounters && s.source !== o.uid) || (s.hostDamageAsCounters && game.objects.get(s.source)?.attachedTo === o.uid));
// Silent Arbiter: one attacker, one blocker each combat
export function arbiterHolds(game, o, key) {
  if (!allStatics(game).some((s) => s.oneOfEach)) return null;
  const other = field(game).find((x) => x !== o && x[key]);
  return other ? `only one creature can ${key === 'attacking' ? 'attack' : 'block'} each combat (${game.cardName(other)} does)` : null;
}
const creatureTypes = (game, o) => String(characteristics(game, o).type).split(' — ')[1]?.split(/\s+/).filter(Boolean) || [];
export function shareCreatureType(game, uids) {
  const os = uids.map((u) => at(game, u)).filter(Boolean), any = (o) => o.temp?.everyType || hasKeyword(game, o, 'changeling');
  if (os.length < 2) return true;
  const plain = os.filter((o) => !any(o));
  return plain.length < 2 || creatureTypes(game, plain[0]).some((t) => plain.every((o) => creatureTypes(game, o).includes(t)));
}

export function widen6Effects() { return {
  // "Target creature you control connives X"; "Each creature that convoked this spell connives" (one after another)
  conniveEach(game, ctx, n, eff) {
    const s = st(game, ctx, 'connive');
    s.left ||= (eff.convokers ? game.objects.get(ctx.stackUid)?.convokedBy || [] : ctx.targets || []).filter((u) => at(game, u));
    s.said ||= [];
    while (s.left.length && n > 0) {
      const u = s.left[0], pid = at(game, u)?.controller ?? ctx.controller, name = game.cardName(game.objects.get(u));
      if (!s.drew) { drawCards(game, pid, n, { by: null, source: ctx }); s.drew = true; }
      const hand = zoneList(game, 'hand', pid), k = Math.min(n, hand.length);
      if (k && !ctx.answer) return wait(pid, `${ctx.name}: ${name} connives: discard ${k === 1 ? 'a card' : `${k} cards`}`, hand.map((h) => opt(game, h)), k, k, true);
      const gone = answer(ctx).filter((h) => hand.includes(h)).slice(0, k), up = gone.filter((h) => !/\bLand\b/.test(typeOf(game, h))).length;
      for (const h of gone) moveObject(game, game.objects.get(h), 'graveyard', { by: pid, quiet: true });
      if (gone.length) record(game, { type: 'discards', pid, n: gone.length });
      if (up && at(game, u)) putCounters(game, at(game, u), '+1/+1', up, ctx.controller);
      record(game, { type: 'connived', uid: u, controller: pid });
      s.said.push(`${name} connived${up ? ` and got ${up === 1 ? 'a +1/+1 counter' : `${up} +1/+1 counters`}` : ''}`);
      s.left.shift(); s.drew = false; ctx = { ...ctx, answer: null };
    }
    return s.said.join(', ') || null;
  },
  // Twilight Prophet: the top card revealed and put into your hand; each opponent loses its mana value and you gain that much
  prophecy(game, ctx) {
    const top = game.objects.get(zoneList(game, 'library', ctx.controller)[0]);
    if (!top) return null;
    const name = game.cardName(top), n = manaValueOf(game, top);
    moveObject(game, top, 'hand', { by: null, quiet: true });
    game.emit('reveal', { pid: ctx.controller, text: `${game.playerName(ctx.controller)} revealed ${name}.` }, { by: null });
    if (!n) return `${name} went to their hand`;
    return [`${name} went to their hand`, EFFECTS.loseLife(game, ctx, n, { to: 'eachOpponent' }), EFFECTS.gainLife(game, ctx, n, { to: 'you' })].filter(Boolean).join(', ');
  },
  homeward(game, ctx) {
    const back = field(game).filter((o) => isCreature(game, o) && o.controller !== o.owner && !game.playerById(o.owner)?.lost);
    for (const o of back) setController(game, o, o.owner);
    return back.length ? `each player has back what they own: ${back.map((o) => game.cardName(o)).join(', ')}` : 'every creature is already with its owner';
  },
  loseLifeOrDiscard(game, ctx, n) {
    const pid = ctx.event?.pid ?? ctx.event?.controller, hand = zoneList(game, 'hand', pid);
    if (!pid || game.playerById(pid)?.lost) return null;
    if (hand.length && !ctx.answer) return wait(pid, `${ctx.name}: discard a card, or lose ${n} life?`, [...hand.map((u) => opt(game, u)), { value: 'life', label: `Lose ${n} life` }], 1, 1, true);
    const u = answer(ctx).find((x) => hand.includes(x));
    if (!u) { loseLife(game, pid, n); return `${game.playerName(pid)} lost ${n} life`; }
    const name = game.cardName(game.objects.get(u));
    moveObject(game, game.objects.get(u), 'graveyard', { by: pid, quiet: true });
    record(game, { type: 'discards', pid, n: 1 });
    return `${game.playerName(pid)} discarded ${name}`;
  },
  // Kambal: a tapped copy of each token that entered (what is still there)
  copyEntered(game, ctx) {
    const uids = (ctx.event?.uids || [ctx.event?.uid]).filter((u) => at(game, u)?.token);
    return EFFECTS.copyToken(game, { ...ctx, targets: uids }, 1, { to: 'target', tapped: true });
  },
  // Kediss: "it deals that much damage to each other opponent"
  kedissHits(game, ctx) {
    const src = at(game, ctx.event?.subject ?? ctx.event?.uid);
    return game.players.filter((p) => !p.lost && p.id !== ctx.controller && p.id !== ctx.event?.player).map((p) => dealDamage(game, src, p.id, ctx.event?.n || 0, ctx)).filter(Boolean).join(', ') || null;
  },
  // Balefire Dragon: "that much damage to each creature that player controls"
  damageTheirCreatures(game, ctx) {
    const src = at(game, ctx.source) || game.objects.get(ctx.source);
    return field(game).filter((o) => o.controller === ctx.event?.player && isCreature(game, o)).map((o) => dealDamage(game, src, o.uid, ctx.event?.n || 0, ctx)).filter(Boolean).join(', ') || null;
  },
  // "Each player secretly chooses a number 0 or greater"
  misfortune(game, ctx) {
    const s = st(game, ctx, 'wheel'), order = inTurnOrder(game, ctx.controller).map((p) => p.id);
    s.said ||= {};
    if (ctx.answer && s.asked) { s.said[s.asked] = Number(answer(ctx)[0]) || 0; s.asked = null; }
    const next = order.find((pid) => s.said[pid] == null);
    if (next) { s.asked = next; return wait(next, `${ctx.name}: choose a number in secret. The highest is dealt that much damage; whoever isn't lowest discards their hand and draws seven.`, Array.from({ length: 31 }, (_, i) => ({ value: String(i), label: String(i) })), 1, 1, true); }
    const ns = order.map((pid) => s.said[pid]), high = Math.max(...ns), low = Math.min(...ns);
    const out = [order.map((pid) => `${game.playerName(pid)} chose ${s.said[pid]}`).join(', ')];
    if (high > 0) for (const pid of order) if (s.said[pid] === high) out.push(dealDamage(game, null, pid, high, ctx));
    for (const pid of order) if (s.said[pid] !== low) {
      const hand = [...zoneList(game, 'hand', pid)];
      for (const u of hand) moveObject(game, game.objects.get(u), 'graveyard', { by: null, quiet: true });
      if (hand.length) record(game, { type: 'discards', pid, n: hand.length });
      drawCards(game, pid, 7, { by: null, source: ctx });
      out.push(`${game.playerName(pid)} discarded their hand and drew seven`);
    }
    return out.filter(Boolean).join('; ');
  },
  // Coveted Jewel: the attacking player draws three and takes it, untapped
  jewelTaken(game, ctx) {
    const pid = ctx.event?.controller, o = at(game, ctx.source);
    if (!pid || game.playerById(pid)?.lost) return null;
    drawCards(game, pid, 3, { by: null, source: ctx });
    if (o) { setController(game, o, pid); o.tapped = false; }
    return `${game.playerName(pid)} drew three cards${o ? ` and gained control of ${game.cardName(o)}` : ''}`;
  },
  returnDiedCounter(game, ctx) {
    const o = game.objects.get(ctx.event?.uid);
    if (o?.zone !== 'graveyard') return null;
    const { obj } = moveObject(game, o, 'battlefield', { by: null, quiet: true, controller: o.owner });
    if (!obj) return null;
    obj.tapped = true;
    putCounters(game, obj, '+1/+1', 1, ctx.controller);
    return `${game.cardName(obj)} returned to the battlefield tapped with a +1/+1 counter`;
  },
  // Peer into the Abyss: half the library drawn, half the life lost, each rounded up
  halfAbyss(game, ctx) {
    const p = game.playerById(ctx.targets?.[0]);
    if (!p || p.lost) return null;
    const n = Math.ceil(zoneList(game, 'library', p.id).length / 2);
    drawCards(game, p.id, n, { by: null, source: ctx });
    const life = loseLife(game, p.id, Math.ceil(Math.max(0, p.life) / 2));
    return `${p.name} drew ${n} cards and lost ${life} life`;
  },
  flashbackAll(game, ctx) {
    const own = zoneList(game, 'graveyard', ctx.controller).filter((u) => /\b(Instant|Sorcery)\b/.test(typeOf(game, u)));
    for (const u of own) game.objects.get(u).flashbackGiven = game.turn?.number ?? 0;
    return `${own.length} instant and sorcery card${own.length === 1 ? '' : 's'} gained flashback until end of turn`;
  },
  // Alexios: the player whose upkeep it is takes it, untapped, a counter bigger and hasty
  alexios(game, ctx) {
    const pid = ctx.event?.player ?? game.turn?.active, o = at(game, ctx.source);
    if (!o || !pid || game.playerById(pid)?.lost) return null;
    setController(game, o, pid);
    o.tapped = false;
    putCounters(game, o, '+1/+1', 1, pid);
    EFFECTS.grantKeyword(game, ctx, 'haste', { to: 'self' });
    return `${game.playerName(pid)} has ${game.cardName(o)}: untapped, with another +1/+1 counter and haste`;
  },
  // Endurance: the target player's graveyard under their library in a random order
  yardUnderLibrary(game, ctx) {
    const p = game.playerById(ctx.targets?.[0]);
    if (!p) return null;
    const own = shuffle([...zoneList(game, 'graveyard', p.id)]);
    for (const u of own) { const { obj } = moveObject(game, game.objects.get(u), 'library', { by: null, quiet: true }); if (obj?.zone === 'library') { const lib = zoneList(game, 'library', p.id); lib.splice(lib.indexOf(obj.uid), 1); lib.push(obj.uid); } }
    return `${p.name} put ${own.length} card${own.length === 1 ? '' : 's'} from their graveyard under their library`;
  },
  copyUnlessPaid(game, ctx, n) {
    const s = st(game, ctx, 'archaic'), me = game.playerById(ctx.controller), spell = game.objects.get(ctx.event?.uid);
    if (!s.refused) {
      const paid = payOrNot(game, ctx, n, `${me.name} may copy the spell`);
      if (paid) return paid;
      s.refused = true; ctx = { ...ctx, answer: null };
    }
    if (spell?.zone !== 'stack') return 'the spell is gone';
    if (!ctx.answer) return wait(ctx.controller, `${ctx.name}: copy ${game.cardName(spell)}? (you may choose new targets for the copy)`, [{ value: 'yes', label: 'Copy it', primary: true }, { value: 'no', label: "Don't copy it" }], 1, 1);
    return answer(ctx)[0] === 'yes' ? EFFECTS.copyEventSpellN(game, ctx, 1) : 'not copied';
  },
  // Explore the Vastlands: each player in turn, a land and an instant or sorcery card from their top five
  exploreVastlands(game, ctx) {
    const s = st(game, ctx, 'vast'), order = inTurnOrder(game, ctx.controller).map((p) => p.id);
    s.done ||= []; s.said ||= [];
    for (const pid of order) {
      if (s.done.includes(pid)) continue;
      const top = zoneList(game, 'library', pid).slice(0, 5), land = (u) => /\bLand\b/.test(typeOf(game, u)), spell = (u) => /\b(Instant|Sorcery)\b/.test(typeOf(game, u)), can = top.filter((u) => land(u) || spell(u));
      if (can.length && !ctx.answer) return wait(pid, `${ctx.name}: from ${top.map((u) => game.cardName(game.objects.get(u))).join(', ')}, take a land and/or an instant or sorcery card`, can.map((u) => opt(game, u)), 0, 2, true);
      const ask = answer(ctx).filter((u) => can.includes(u)), l = ask.find(land), i = ask.find((u) => u !== l && spell(u)), got = [l, i].filter(Boolean), names = got.map((u) => game.cardName(game.objects.get(u)));
      for (const u of got) moveObject(game, game.objects.get(u), 'hand', { by: null, quiet: true });
      const lib = zoneList(game, 'library', pid), rest = shuffle(top.filter((u) => !got.includes(u)));
      for (const u of rest) { lib.splice(lib.indexOf(u), 1); lib.push(u); }
      EFFECTS.gainLife(game, { ...ctx, controller: pid }, 3, { to: 'you' });
      s.said.push(`${game.playerName(pid)} took ${names.join(' and ') || 'nothing'} and gained 3 life`);
      s.done.push(pid); ctx = { ...ctx, answer: null };
    }
    return s.said.join('; ');
  },
  // Scroll Rack: cards from the hand set aside, as many drawn off the top, then the first ones on top in an order of your choice
  scrollRack(game, ctx) {
    const s = st(game, ctx, 'rack'), pid = ctx.controller;
    if (!s.away) {
      const hand = zoneList(game, 'hand', pid);
      if (!hand.length) return 'no cards in hand';
      if (!ctx.answer) return wait(pid, `${ctx.name}: exile any number of cards from your hand face down`, hand.map((u) => opt(game, u)), 0, hand.length, true);
      const gone = answer(ctx).filter((u) => hand.includes(u)), top = zoneList(game, 'library', pid).slice(0, gone.length);
      s.away = gone.map((u) => moveObject(game, game.objects.get(u), 'exile', { by: null, quiet: true, faceDown: true }).obj.uid);
      for (const u of s.away) Object.assign(game.objects.get(u), { revealedTo: [pid] });
      for (const u of top) moveObject(game, game.objects.get(u), 'hand', { by: null, quiet: true });
      s.n = s.away.length; s.order = [];
      ctx = { ...ctx, answer: null };
    }
    // the next one to go on top of the library: asked from the bottom one up, until one is left
    if (ctx.answer) { const u = answer(ctx)[0]; if (s.away.includes(u)) { s.order.push(u); s.away = s.away.filter((x) => x !== u); } }
    if (s.away.length > 1) return wait(pid, `${ctx.name}: which card is ${s.order.length ? 'next' : 'on top of your library'}?`, s.away.map((u) => opt(game, u)), 1, 1, true);
    for (const u of [...s.order, ...s.away].reverse()) moveObject(game, game.objects.get(u), 'library', { by: null, quiet: true, index: 0 });
    return `${game.playerName(pid)} exchanged ${s.n} card${s.n === 1 ? '' : 's'} with the top of their library`;
  },
  exileLibraryTop(game, ctx, n) {
    const d = ctx.event?.defender, pid = game.playerById(d) ? d : game.objects.get(d)?.controller;
    if (!pid) return null;
    const top = zoneList(game, 'library', pid).slice(0, n);
    for (const u of top) moveObject(game, game.objects.get(u), 'exile', { by: null, quiet: true });
    return `${game.playerName(pid)} exiled the top ${top.length} cards of their library`;
  },
  // Ad Nauseam: one card at a time, asking after each
  adNauseam(game, ctx) {
    const s = st(game, ctx, 'nauseam'), pid = ctx.controller, p = game.playerById(pid);
    s.n ||= 0; s.lost ||= 0;
    if (!ctx.answer || answer(ctx)[0] === 'more') {
      const top = game.objects.get(zoneList(game, 'library', pid)[0]);
      if (top) {
        const name = game.cardName(top), mv = manaValueOf(game, top);
        moveObject(game, top, 'hand', { by: null, quiet: true });
        s.n += 1; s.lost += loseLife(game, pid, mv);
        game.emit('reveal', { pid, text: `${p.name} revealed ${name} with ${ctx.name} and lost ${mv} life (${p.life}).` }, { by: null });
        if (zoneList(game, 'library', pid).length) return wait(pid, `${ctx.name}: ${name} cost you ${mv} life (you have ${p.life}). Again?`, [{ value: 'stop', label: 'Stop' }, { value: 'more', label: 'Reveal another' }], 1, 1);
      }
    }
    return `${p.name} took ${s.n} card${s.n === 1 ? '' : 's'} and lost ${s.lost} life`;
  },
  // "destroy it" (Mikaeus): the Human that dealt the damage
  destroyDealer(game, ctx) { const o = at(game, ctx.event?.uid); return o ? EFFECTS.destroy(game, { ...ctx, targets: [o.uid] }, true, { to: 'target' }) : null; },
}; }
