// Effects for planeswalkers (and the double-faced creatures that become them), merged into EFFECTS
// (effects.js). Each is { name(game, ctx, value, eff) }: a string for the log, null for nothing, or
// { wait } to ask a player and be called again with ctx.answer.
import { untapOne } from './triggers.js';
import { moveObject, zoneList, drawCards, shuffleLibrary } from './zones.js';
import { characteristics, scriptOf } from './layers.js';
import { noteBend } from './effects-bend.js';
import { matches, manaValueOf, countOf } from './targets-filter.js';
import { who, objOf, pl, EFFECTS } from './effects.js';

const typeLine = (game, o) => (o.token ? o.token.types : game.card(o.card)?.faces?.[o.face || 0]?.type ?? game.card(o.card)?.type) || '';
const opts = (game, uids) => uids.map((u) => ({ value: u, label: game.cardName(game.objects.get(u)), card: game.objects.get(u).card }));
const state = (game, ctx, key) => { const r = game.objects.get(ctx.stackUid)?.resolving; return r ? (r[key] ||= {}) : {}; };
const clear = (game, ctx, key) => { const r = game.objects.get(ctx.stackUid)?.resolving; if (r) delete r[key]; };
const mark = (game, ctx, eff) => { const r = eff?.mark && game.objects.get(ctx.stackUid)?.resolving; if (r) (r.marks ||= {})[eff.mark] = true; };
const later = (game, ctx, text, doList) => (game.delayed ||= []).push({ step: 'end', afterTurn: -1, controller: ctx.controller, card: null, do: doList, text });

// Each player in `pids`, in turn, picks from options(pid) (min..max); apply(pid, picks) runs on each answer.
function askEach(game, ctx, key, pids, { options, prompt, min = 1, max = 1, apply }) {
  const st = state(game, ctx, key);
  st.i ??= 0; st.said ??= [];
  if (ctx.answer && st.i < pids.length) { const s = apply(pids[st.i], ctx.answer); if (s) st.said.push(s); st.i++; }
  for (; st.i < pids.length; st.i++) {
    const o = options(pids[st.i]);
    if (!o.length) continue;
    if (o.length <= min) { const s = apply(pids[st.i], o.map((x) => x.value)); if (s) st.said.push(s); continue; }
    return { wait: { pid: pids[st.i], kind: 'resolve', private: true, prompt: prompt(pids[st.i]), options: o, min: Math.min(min, o.length), max: Math.min(max, o.length) } };
  }
  const said = st.said;
  clear(game, ctx, key);
  return said.join('; ') || null;
}

export const PW_EFFECTS = {
  // Delver of Secrets: "look at the top card of your library. You may reveal that card. If an instant or sorcery
  // card is revealed this way, transform this creature." (revealed whenever it would transform it)
  revealTopTransform(game, ctx, kinds) {
    const top = zoneList(game, 'library', ctx.controller)[0];
    const o = top && game.objects.get(top);
    if (!o) return null;
    if (!kinds.some((k) => new RegExp(`\\b${k}\\b`).test(typeLine(game, o)))) return `${game.playerName(ctx.controller)} looked at the top card of their library`;
    game.emit('reveal', { pid: ctx.controller, text: `${game.playerName(ctx.controller)} revealed ${game.cardName(o)}.` }, { by: null, manual: false });
    return EFFECTS.transformSelf(game, ctx);
  },
  // Liliana, Defiant Necromancer −X: "Return target nonlegendary creature card with mana value X from your graveyard to the battlefield."
  reanimateMvX(game, ctx, spec) {
    const st = game.objects.get(ctx.stackUid);
    const x = st?.x ?? 0;
    const o = objOf(game, (ctx.targets || [])[0]);
    if (!o || o.zone !== 'graveyard') return null;
    if (manaValueOf(game, o) !== x) return `${game.cardName(o)} doesn't have mana value ${x}`;
    const { obj } = moveObject(game, o, 'battlefield', { by: null, quiet: true, controller: ctx.controller });
    if (obj && spec?.addTypes) obj.addTypes = [...(obj.addTypes || []), ...spec.addTypes]; // "That creature is a Vampire in addition to its other types" (Sorin, Vengeful Bloodlord)
    return `returned ${game.cardName(o)} to the battlefield`;
  },
  // Liliana, Defiant Necromancer's emblem: "Whenever a creature dies, return it to the battlefield under your
  // control at the beginning of the next end step."
  returnDiedLaterYours(game, ctx) {
    const uid = ctx.event?.newUid ?? ctx.event?.uid;
    const o = uid && game.objects.get(uid);
    if (!o || o.zone !== 'graveyard') return null;
    later(game, ctx, `${ctx.name}: return ${game.cardName(o)} to the battlefield`, [{ returnFrom: { uid, from: 'graveyard', to: 'battlefield', controller: ctx.controller } }]);
    return `${game.cardName(o)} returns under ${game.playerName(ctx.controller)}'s control at the next end step`;
  },
  // "exile ~, then return it to the battlefield transformed under its owner's control" (Liliana, Heretical
  // Healer; Jace, Vryn's Prodigy): a new object on its back face, with that face's loyalty. `mark` for "If you do".
  exileReturnTransformed(game, ctx, v, eff) {
    const o = game.objects.get(ctx.source);
    if (!o || o.zone !== 'battlefield' || o.token || (game.card(o.card)?.faces?.length || 0) < 2) return null;
    const { obj } = moveObject(game, o, 'exile', { by: null, quiet: true });
    if (!obj) return null;
    const { obj: back } = moveObject(game, obj, 'battlefield', { by: null, quiet: true, controller: v === 'you' ? ctx.controller : obj.owner, enter: { face: 1 } });
    if (!back) return null;
    mark(game, ctx, eff);
    game.emit('transform', { uid: back.uid, face: 1, text: `${ctx.name} was exiled and returned transformed as ${game.cardName(back)}.` }, { by: null, manual: false });
    return `returned transformed as ${game.cardName(back)}`;
  },
  // Chandra, Pyromaster −7: "Exile the top ten cards of your library. Choose an instant or sorcery card
  // exiled this way and copy it three times. You may cast the copies without paying their mana costs."
  exileTopCopies(game, ctx, spec) {
    const p = pl(game, ctx.controller);
    if (!p) return null;
    const st = state(game, ctx, 'copies');
    if (!st.exiled) {
      st.exiled = [];
      for (const u of zoneList(game, 'library', p.id).slice(0, spec.n)) { const { obj } = moveObject(game, game.objects.get(u), 'exile', { by: null, quiet: true }); if (obj) st.exiled.push(obj.uid); }
    }
    const fit = st.exiled.filter((u) => /\b(Instant|Sorcery)\b/.test(typeLine(game, game.objects.get(u) || {})) && game.objects.get(u)?.zone === 'exile');
    if (!ctx.answer && fit.length > 1) return { wait: { pid: p.id, kind: 'resolve', prompt: `${ctx.name}: choose an instant or sorcery to copy ${spec.copies} times`, options: opts(game, fit), min: 1, max: 1 } };
    const pick = ctx.answer?.find((u) => fit.includes(u)) || fit[0];
    clear(game, ctx, 'copies');
    if (!pick) return `${p.name} exiled ${st.exiled.length} cards, none of them an instant or sorcery`;
    game.objects.get(pick).playableBy = { pid: p.id, turn: game.turn?.number, free: true, copies: spec.copies };
    return `${p.name} exiled ${st.exiled.length} cards and may cast ${spec.copies} copies of ${game.cardName(game.objects.get(pick))} free this turn`;
  },
  // "You may cast target instant or sorcery card from your graveyard this turn. If that spell would be put
  // into your graveyard, exile it instead." (Jace, Telepath Unbound): paid for, unlike Goblin Dark-Dwellers.
  castFromYard(game, ctx, spec, eff) {
    const out = [];
    const list = eff.to && String(eff.to).startsWith('yard:') // every card in your graveyard that fits ("Zombie spells")
      ? zoneList(game, 'graveyard', ctx.controller).filter((u) => new RegExp(`\\b${eff.to.slice(5)}\\b`).test(typeLine(game, game.objects.get(u))))
      : who(game, ctx, eff.to || 'target');
    for (const t of list) {
      const o = objOf(game, t);
      if (!o || o.zone !== 'graveyard') continue;
      if (spec?.first && game.turn?.spellsCast?.[ctx.controller] > 0) return `${game.playerName(ctx.controller)} has already cast a spell this turn`; // Conduit of Worlds
      o.playableBy = { pid: ctx.controller, turn: game.turn?.number, fromGraveyard: true, paid: true, ...(spec?.first && { first: ctx.source }), ...(spec?.exileAfter && { exileAfter: true }) };
      out.push(game.cardName(o));
    }
    return out.length ? `${game.playerName(ctx.controller)} may cast ${out.join(', ')} from their graveyard this turn` : null;
  },
  // "Target opponent's life total becomes 10." (Sorin Markov)
  lifeBecomes(game, ctx, n, eff) {
    return who(game, ctx, eff.to || 'target').map((t) => pl(game, t)).filter(Boolean).map((p) => {
      const was = p.life;
      p.life = n;
      if (n < was) { p.lostLifeThisTurn = true; }
      return `${p.name}'s life total became ${n}`;
    }).join(', ') || null;
  },
  // "Distribute three +1/+1 counters among one, two, or three target creatures you control": evenly, the
  // rest to the targets chosen first.
  // "remove those counters" (Treasure Map): every counter of one kind on the source
  clearCounters(game, ctx, kind) { const o = game.objects.get(ctx.source); if (!o?.counters?.[kind]) return null; delete o.counters[kind]; return `removed the ${kind} counters`; },
  // "gets +X/+X until end of turn, where X is its power" (Winged Temple of Orazca)
  pumpByPower(game, ctx, _v, eff) {
    const out = [];
    for (const t of who(game, ctx, eff.to)) { const o = objOf(game, t); if (!o || o.zone !== 'battlefield') continue; const x = Math.max(0, characteristics(game, o).power || 0); EFFECTS.pump(game, { ...ctx, targets: [t] }, [x, x], { to: 'target' }); out.push(`${game.cardName(o)} got +${x}/+${x}`); }
    return out.join(', ') || null;
  },
  distributeCounters(game, ctx, n) {
    const ts = (ctx.targets || []).filter((t) => t != null).map((t) => objOf(game, t)).filter((o) => o?.zone === 'battlefield');
    if (!ts.length) return null;
    const base = Math.floor(n / ts.length), extra = n - base * ts.length;
    return ts.map((o, i) => EFFECTS.addCounter(game, { ...ctx, targets: [o.uid] }, base + (i < extra ? 1 : 0), { to: 'target' })).filter(Boolean).join(', ');
  },
  // "Each opponent exiles two cards from their hand." { exileFromHand: n, to }
  exileFromHand(game, ctx, n, eff) {
    const pids = who(game, ctx, eff.to || 'eachOpponent').filter((t) => pl(game, t));
    return askEach(game, ctx, 'exh', pids, {
      options: (pid) => opts(game, zoneList(game, 'hand', pid)), min: n, max: n,
      prompt: () => `${ctx.name}: exile ${n === 1 ? 'a card' : `${n} cards`} from your hand`,
      apply: (pid, picks) => { const hand = zoneList(game, 'hand', pid); const go = picks.filter((u) => hand.includes(u)).slice(0, n); for (const u of go) moveObject(game, game.objects.get(u), 'exile', { by: pid, quiet: true }); return go.length ? `${game.playerName(pid)} exiled ${go.length} card${go.length === 1 ? '' : 's'} from their hand` : null; },
    });
  },
  // Nicol Bolas, the Dragon-God +1: "Each opponent exiles a card from their hand or a permanent they control."
  exileHandOrPermanent(game, ctx) {
    const pids = game.players.filter((p) => !p.lost && p.id !== ctx.controller).map((p) => p.id);
    return askEach(game, ctx, 'exhp', pids, {
      options: (pid) => opts(game, [...zoneList(game, 'hand', pid), ...game.zones.battlefield.filter((u) => game.objects.get(u).controller === pid)]),
      prompt: () => `${ctx.name}: exile a card from your hand or a permanent you control`,
      apply: (pid, picks) => { const u = picks[0]; const o = game.objects.get(u); if (!o || !['hand', 'battlefield'].includes(o.zone)) return null; const where = o.zone; const name = game.cardName(o); moveObject(game, o, 'exile', { by: pid, quiet: true }); return `${game.playerName(pid)} exiled ${where === 'hand' ? 'a card from their hand' : name}`; },
    });
  },
  // Nicol Bolas, the Dragon-God −8: "Each opponent who doesn't control a legendary creature or planeswalker loses the game."
  loseUnlessControls(game, ctx, filter) {
    const out = [];
    for (const p of game.players.filter((x) => !x.lost && x.id !== ctx.controller)) {
      const has = game.zones.battlefield.some((u) => { const o = game.objects.get(u); return o.controller === p.id && matches(game, filter, o, { controller: p.id, source: ctx.source }); });
      if (!has) out.push(EFFECTS.loseGame(game, ctx, true, { to: `pids:${p.id}` }));
    }
    return out.filter(Boolean).join(', ') || 'every opponent controls one';
  },
  // Nicol Bolas, God-Pharaoh +2: "Target opponent exiles cards from the top of their library until they exile
  // a nonland card. Until end of turn, you may cast that card without paying its mana cost."
  exileUntilNonland(game, ctx, _v, eff) {
    const out = [];
    for (const t of who(game, ctx, eff.to || 'target')) {
      const p = pl(game, t);
      if (!p) continue;
      let n = 0, hit = null;
      for (const u of [...zoneList(game, 'library', p.id)]) {
        const { obj } = moveObject(game, game.objects.get(u), 'exile', { by: null, quiet: true });
        n++;
        if (obj && !/\bLand\b/.test(typeLine(game, obj))) { hit = obj; break; }
      }
      if (hit) hit.playableBy = { pid: ctx.controller, turn: game.turn?.number, free: true, castOnly: true };
      out.push(`${p.name} exiled ${n} card${n === 1 ? '' : 's'}${hit ? `; ${game.playerName(ctx.controller)} may cast ${game.cardName(hit)} free this turn` : ''}`);
    }
    return out.join(', ') || null;
  },
  // Karn, Scion of Urza +1: "Reveal the top two cards of your library. An opponent chooses one of them. Put that
  // card into your hand and exile the other with a silver counter on it."
  karnReveal(game, ctx) {
    const p = pl(game, ctx.controller);
    if (!p) return null;
    const top = zoneList(game, 'library', p.id).slice(0, 2);
    if (!top.length) return null;
    const opp = game.players.find((x) => !x.lost && x.id !== p.id);
    if (top.length === 2 && opp && !ctx.answer) return { wait: { pid: opp.id, kind: 'resolve', prompt: `${ctx.name}: choose the card ${p.name} puts into their hand (the other is exiled with a silver counter)`, options: opts(game, top), min: 1, max: 1 } };
    const pick = ctx.answer?.find((u) => top.includes(u)) || top[0];
    const names = [game.cardName(game.objects.get(pick))];
    moveObject(game, game.objects.get(pick), 'hand', { by: null, quiet: true });
    const other = top.find((u) => u !== pick);
    if (other) { const { obj } = moveObject(game, game.objects.get(other), 'exile', { by: null, quiet: true }); if (obj) { obj.counters.silver = 1; names.push(game.cardName(obj)); } }
    game.emit('reveal', { pid: p.id, text: `${p.name} revealed ${names.join(' and ')}.` }, { by: null, manual: false });
    return `${names[0]} into ${p.name}'s hand${names[1] ? `, ${names[1]} exiled with a silver counter` : ''}`;
  },
  // Karn, Scion of Urza −1: "Put a card you own with a silver counter on it from exile into your hand."
  silverToHand(game, ctx) {
    const list = (game.zones.exile || []).filter((u) => { const o = game.objects.get(u); return o?.owner === ctx.controller && o.counters?.silver > 0; });
    if (!list.length) return 'no card with a silver counter in exile';
    if (list.length > 1 && !ctx.answer) return { wait: { pid: ctx.controller, kind: 'resolve', prompt: `${ctx.name}: put a card with a silver counter into your hand`, options: opts(game, list), min: 1, max: 1 } };
    const u = ctx.answer?.find((x) => list.includes(x)) || list[0];
    const name = game.cardName(game.objects.get(u));
    moveObject(game, game.objects.get(u), 'hand', { by: null, quiet: true });
    return `${name} returned to ${game.playerName(ctx.controller)}'s hand`;
  },
  // "Mill three cards. If at least one Zombie card is milled this way, …": { millCheck: { n, type }, mark }
  millCheck(game, ctx, spec, eff) {
    const p = pl(game, ctx.controller);
    if (!p) return null;
    const top = zoneList(game, 'library', p.id).slice(0, spec.n);
    let hit = false;
    for (const u of top) { const o = game.objects.get(u); if (new RegExp(`\\b${spec.type}\\b`).test(typeLine(game, o))) hit = true; moveObject(game, o, 'graveyard', { by: null, quiet: true }); }
    if (hit) mark(game, ctx, eff);
    return `${p.name} milled ${top.length}${hit ? ` (a ${spec.type} among them)` : ''}`;
  },
  // "Exile target permanent you own. Return it to the battlefield under your control at the beginning of the
  // next end step." (Venser, the Sojourner)
  exileReturnAtEnd(game, ctx, _v, eff) {
    const out = [];
    for (const t of who(game, ctx, eff.to || 'target')) {
      const o = objOf(game, t);
      if (!o || o.zone !== 'battlefield') continue;
      const name = game.cardName(o);
      const { obj } = moveObject(game, o, 'exile', { by: null, quiet: true });
      if (obj) later(game, ctx, `${ctx.name}: return ${name} to the battlefield`, [{ returnFrom: { uid: obj.uid, from: 'exile', to: 'battlefield', controller: ctx.controller } }]);
      out.push(`exiled ${name}${obj ? ' until the next end step' : ''}`);
    }
    return out.join(', ') || null;
  },
  // A card remembered by uid moves on (a delayed trigger): { returnFrom: { uid, from, to, controller } }
  returnFrom(game, ctx, v) {
    const o = game.objects.get(v.uid);
    if (!o || o.zone !== v.from) return `it has left the ${v.from}`;
    const name = game.cardName(o);
    moveObject(game, o, v.to, { by: null, quiet: true, ...(v.to === 'battlefield' && { controller: v.controller ?? o.owner }) });
    return `${name} ${v.to === 'hand' ? "returned to its owner's hand" : 'returned to the battlefield'}`;
  },
  // "Return it to your hand at the beginning of the next end step" for what an effect just found (Nahiri)
  returnFoundLater(game, ctx, to) {
    const list = (game.lastFound || []).filter((u) => game.objects.get(u)?.zone === 'battlefield');
    for (const u of list) later(game, ctx, `${ctx.name}: return ${game.cardName(game.objects.get(u))} to its owner's hand`, [{ returnFrom: { uid: u, from: 'battlefield', to } }]);
    return list.length ? `${list.map((u) => game.cardName(game.objects.get(u))).join(', ')} returns at the next end step` : null;
  },
  // Teferi, Hero of Dominaria: "At the beginning of the next end step, untap up to two lands." { untapLater: 2 }
  untapLater(game, ctx, n) {
    later(game, ctx, `${ctx.name}: untap up to ${n} lands`, [{ untapUpTo: { n, filter: 'land.you' } }]);
    return `${game.playerName(ctx.controller)} untaps up to ${n} lands at the next end step`;
  },
  untapUpTo(game, ctx, spec) {
    const list = game.zones.battlefield.filter((u) => { const o = game.objects.get(u); return o.tapped && matches(game, spec.filter, o, { controller: ctx.controller, source: ctx.source }); });
    if (!list.length) return null;
    const pick = list.length <= spec.n ? list : ctx.answer ? ctx.answer.filter((u) => list.includes(u)).slice(0, spec.n) : null;
    if (!pick) return { wait: { pid: ctx.controller, kind: 'resolve', prompt: `${ctx.name || 'Untap'}: untap up to ${spec.n}`, options: opts(game, list), min: 0, max: spec.n } };
    for (const u of pick) untapOne(game, game.objects.get(u));
    return pick.length ? `untapped ${pick.map((u) => game.cardName(game.objects.get(u))).join(', ')}` : null;
  },
  // "Add {R} for each Mountain you control." { addManaEach: { color: 'R', n } } (n: a count)
  addManaEach(game, ctx, spec) {
    const n = Math.max(0, spec.n | 0);
    if (!n) return null;
    return EFFECTS.addMana(game, ctx, `{${spec.color}}`.repeat(n), {});
  },
  // Ugin, the Spirit Dragon −X: "Exile each permanent with mana value X or less that's one or more colors."
  exileColoredUpTo(game, ctx, n) {
    const list = game.zones.battlefield.map((u) => game.objects.get(u)).filter((o) => manaValueOf(game, o) <= n && (characteristics(game, o).colors || []).length);
    for (const o of list) moveObject(game, o, 'exile', { by: null, quiet: true });
    return `exiled ${list.length} coloured permanent${list.length === 1 ? '' : 's'} with mana value ${n} or less`;
  },
  // Vraska the Unseen +1: "Until your next turn, whenever a creature deals combat damage to Vraska, destroy that creature."
  retaliate(game, ctx) {
    const o = game.objects.get(ctx.source);
    if (!o || o.zone !== 'battlefield') return null;
    (o.untilTurn ||= []).push({ pid: ctx.controller, retaliate: true });
    return `creatures that deal combat damage to ${game.cardName(o)} are destroyed until ${game.playerName(ctx.controller)}'s next turn`;
  },
  // A token remembered by uid is exiled (a delayed trigger: "Exile them at the beginning of the next end step")
  // A delayed "sacrifice it" (Angrath, the Flame-Chained −3), by uid; nothing if it has left
  sacrificeUid(game, ctx, uid) {
    const o = game.objects.get(uid);
    if (!o || o.zone !== 'battlefield') return null;
    const name = game.cardName(o);
    moveObject(game, o, 'graveyard', { by: o.controller, quiet: true, sacrifice: true });
    return `${name} was sacrificed`;
  },
  // Angrath −3: "Gain control of target creature until end of turn. Untap it. It gains haste until end of
  // turn. Sacrifice it at the beginning of the next end step if it has mana value 3 or less."
  borrowAndMaybeSac(game, ctx, maxMv) {
    const o = objOf(game, ctx.targets?.[0]);
    if (!o || o.zone !== 'battlefield') return null;
    EFFECTS.gainControl(game, ctx, 'eot', { to: 'target' });
    untapOne(game, o);
    EFFECTS.grantKeyword(game, ctx, 'haste', { to: 'target' });
    const small = manaValueOf(game, o) <= maxMv;
    if (small) (game.delayed ||= []).push({ step: 'end', afterTurn: -1, controller: ctx.controller, card: null, do: [{ sacrificeUid: o.uid }], text: `${ctx.name}: sacrifice ${game.cardName(o)}` });
    return `${game.playerName(ctx.controller)} took ${game.cardName(o)} until end of turn${small ? '; it will be sacrificed at the end step' : ''}`;
  },
  // Ral Zarek −7: "Flip five coins. Take an extra turn after this one for each coin that comes up heads."
  coinExtraTurns(game, ctx, n) {
    let heads = 0;
    for (let i = 0; i < n; i++) if (game.random() < 0.5) heads++;
    for (let i = 0; i < heads; i++) (game.extraTurns ||= []).unshift(ctx.controller);
    return `${game.playerName(ctx.controller)} flipped ${n} coins: ${heads} heads, ${heads} extra turn${heads === 1 ? '' : 's'}`;
  },
  // Jace, the Mind Sculptor +2: "Look at the top card of target player's library. You may put that card
  // on the bottom of that player's library."
  lookTopMayBottom(game, ctx) {
    const pid = (ctx.targets || []).find((t) => game.playerById(t));
    const top = pid && zoneList(game, 'library', pid)[0];
    if (!top) return null;
    const name = game.cardName(game.objects.get(top));
    if (!ctx.answer) return { wait: { pid: ctx.controller, kind: 'resolve', private: true, prompt: `${ctx.name}: the top card of ${game.playerName(pid)}'s library is ${name}.`, options: [{ value: 'keep', label: 'Leave it on top' }, { value: 'bottom', label: 'Put it on the bottom' }], min: 1, max: 1 } };
    if ([].concat(ctx.answer)[0] !== 'bottom') return `${game.playerName(ctx.controller)} left the top card of ${game.playerName(pid)}'s library`;
    const lib = game.zones.byPlayer[pid].library; lib.splice(lib.indexOf(top), 1); lib.push(top);
    return `${game.playerName(ctx.controller)} put the top card of ${game.playerName(pid)}'s library on the bottom`;
  },
  // Jace, the Mind Sculptor −12: "Exile all cards from target player's library, then that player shuffles
  // their hand into their library."
  exileLibraryShuffleHand(game, ctx) {
    const pid = (ctx.targets || []).find((t) => game.playerById(t));
    if (!pid) return null;
    for (const u of [...zoneList(game, 'library', pid)]) moveObject(game, game.objects.get(u), 'exile', { by: null, quiet: true });
    for (const u of [...zoneList(game, 'hand', pid)]) moveObject(game, game.objects.get(u), 'library', { by: null, quiet: true });
    shuffleLibrary(game, pid);
    return `${game.playerName(pid)}'s library was exiled and their hand shuffled in`;
  },
  // Sorin, Grim Nemesis +1: "Reveal the top card of your library and put that card into your hand. Each
  // opponent loses life equal to its mana value."
  revealTopDrain(game, ctx) {
    const top = zoneList(game, 'library', ctx.controller)[0];
    if (!top) return null;
    const o = game.objects.get(top);
    const mv = manaValueOf(game, o), name = game.cardNameByRef(o.card);
    moveObject(game, o, 'hand', { by: null, quiet: true });
    if (mv > 0) EFFECTS.loseLife(game, ctx, mv, { to: 'eachOpponent' });
    return `${game.playerName(ctx.controller)} revealed ${name} (mana value ${mv}) and put it into their hand`;
  },
  // Sorin, Grim Nemesis −9: tokens equal to the highest life total among all players
  tokensHighestLife(game, ctx, spec) {
    const n = Math.max(0, ...game.players.filter((p) => !p.lost).map((p) => p.life));
    return n ? EFFECTS.createToken(game, ctx, { ...spec, n }, {}) : null;
  },
  // Jace, the Living Guildpact −8: "Each player shuffles their hand and graveyard into their library. You
  // draw seven cards."
  everyoneReshuffles(game, ctx, n) {
    for (const p of game.players.filter((x) => !x.lost)) {
      for (const z of ['hand', 'graveyard']) for (const u of [...zoneList(game, z, p.id)]) moveObject(game, game.objects.get(u), 'library', { by: null, quiet: true });
      shuffleLibrary(game, p.id);
    }
    drawCards(game, ctx.controller, n);
    return `every player shuffled their hand and graveyard into their library; ${game.playerName(ctx.controller)} drew ${n}`;
  },
  // Look at the top two, put one into your graveyard (the other stays on top): Jace, the Living Guildpact +1
  topTwoOneToYard(game, ctx) {
    const top = zoneList(game, 'library', ctx.controller).slice(0, 2);
    if (!top.length) return null;
    if (top.length > 1 && !ctx.answer) return { wait: { pid: ctx.controller, kind: 'resolve', private: true, prompt: `${ctx.name}: put one into your graveyard.`, options: top.map((u) => ({ value: u, label: game.cardName(game.objects.get(u)), card: game.objects.get(u).card })), min: 1, max: 1 } };
    const pick = top.length === 1 ? top[0] : [].concat(ctx.answer)[0];
    if (!top.includes(pick)) return null;
    const name = game.cardName(game.objects.get(pick));
    moveObject(game, game.objects.get(pick), 'graveyard', { by: null, quiet: true });
    return `${game.playerName(ctx.controller)} put ${name} into their graveyard`;
  },
  // Chandra, Heart of Fire −9: red instants and sorceries from graveyard and library to exile, castable
  // this turn (all of them: "any number"), then add {R}{R}{R}{R}{R}{R}
  chandraNine(game, ctx) {
    const pid = ctx.controller, names = [];
    for (const z of ['graveyard', 'library']) for (const u of [...zoneList(game, z, pid)]) {
      const o = game.objects.get(u), c = game.card(o.card);
      if (!c || !(c.colors || []).includes('R') || !/\b(Instant|Sorcery)\b/.test(c.type || c.faces?.[0]?.type || '')) continue;
      const { obj } = moveObject(game, o, 'exile', { by: null, quiet: true });
      if (obj) { obj.playableBy = { pid, turn: game.turn?.number }; names.push(game.cardName(obj)); }
    }
    shuffleLibrary(game, pid);
    EFFECTS.addMana(game, ctx, '{R}{R}{R}{R}{R}{R}', {});
    return `exiled ${names.length} red instant and sorcery card${names.length === 1 ? '' : 's'} to cast this turn, and added {R}{R}{R}{R}{R}{R}`;
  },
  // Angrath −8: "Each opponent loses life equal to the number of cards in their graveyard."
  loseLifePerGraveyard(game, ctx) {
    const out = [];
    for (const p of game.players.filter((x) => !x.lost && x.id !== ctx.controller)) { const n = zoneList(game, 'graveyard', p.id).length; if (n) { p.life -= n; p.lostLifeThisTurn = true; out.push(`${p.name} lost ${n}`); } }
    return out.join(', ') || null;
  },
  // Ajani, Strength of the Pride 0: "If you have at least 15 life more than your starting life total, exile
  // Ajani and each artifact and creature your opponents control."
  ajaniPride(game, ctx) {
    const me = game.playerById(ctx.controller);
    if (!me || me.life < (game.mode?.life || 20) + 15) return 'not enough life';
    const src = game.objects.get(ctx.source);
    const hit = game.zones.battlefield.map((u) => game.objects.get(u)).filter((o) => o.controller !== me.id && /\b(Artifact|Creature)\b/.test(characteristics(game, o).type || ''));
    if (src?.zone === 'battlefield') moveObject(game, src, 'exile', { by: null, quiet: true });
    for (const o of hit) moveObject(game, o, 'exile', { by: null, quiet: true });
    return `exiled Ajani and ${hit.length} artifact${hit.length === 1 ? '' : 's'} and creatures`;
  },
  // Firebending N (keywords.js): N red mana that stays until end of combat (turns.js emptyPools keeps it)
  firebend(game, ctx, v) {
    const o = game.objects.get(ctx.source), p = pl(game, ctx.controller);
    if (!o || !p) return null;
    const card = o.card && game.card(o.card);
    const text = (o.face && card?.faces?.[o.face]?.text) || card?.text || o.token?.text || '';
    // granted with its number ("gains firebending 4"), "Firebending X, where X is …" (script firebendX), else from its text
    const fx = typeof v === 'number' ? null : scriptOf(game, o)?.firebendX;
    const n = typeof v === 'number' ? v : fx ? Math.max(0, countOf(game, fx, ctx)) : Number(/firebending (\d+)/i.exec(text)?.[1] || 1);
    noteBend(game, p.id, 'fire');
    if (!n) return null;
    p.manaPool.R = (p.manaPool.R || 0) + n;
    (p.combatMana ||= {}).R = (p.combatMana.R || 0) + n;
    return `${p.name} added ${'{R}'.repeat(n)} (until end of combat)`;
  },
  exileUid(game, ctx, uid) {
    const o = game.objects.get(uid);
    if (!o || o.zone !== 'battlefield') return null;
    const name = game.cardName(o);
    moveObject(game, o, 'exile', { by: null, quiet: true });
    return `${name} was exiled`;
  },
  // "Discard all the cards in your hand, then draw that many cards plus one." (Chandra, Flamecaller)
  wheelPlus(game, ctx, plus) {
    const pid = ctx.controller;
    const hand = [...zoneList(game, 'hand', pid)];
    for (const u of hand) moveObject(game, game.objects.get(u), 'graveyard', { by: pid, quiet: true });
    if (hand.length) (game.trig ||= []).push({ type: 'discards', pid, n: hand.length });
    drawCards(game, pid, hand.length + plus);
    return `${game.playerName(pid)} discarded ${hand.length} and drew ${hand.length + plus}`;
  },
};
