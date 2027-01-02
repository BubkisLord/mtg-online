// Effects: drawing, discarding, milling, searching and looking at libraries and hands, and casting from them.
// Part of the EFFECTS table (game/effects.js, which merges this file in); split out of effects.js on 25 Dec 2026.
import { handOnly } from './effects-widen3.js';
import { evenBarred } from './effects-widen8.js';
import { zoneList, moveObject, drawCards, searchOptions, searchWords, searchPut, shuffleLibrary, millCards, searcherOf, foundMove } from './zones.js';
import { castFaces } from './mana.js';
import { characteristics } from './layers.js';
import { targetCount, legalTargets, targetName } from './targets.js';
import { record, checkIf, ask } from './triggers.js';
import { handCardWords, handCardFits, manaValueOf, withAmounts, everyTypeFor, countOf } from './targets-filter.js';
import { shuffle, rand } from './util.js';
import { putCounters } from './counters.js';
import { pl, who, isPlayerId, dealDamage, EFFECTS, scriptFor, targetedParts, orHand, shielded, eachPlayerPicks, markPaid, searchBlocked } from './effects.js';

// Scry / surveil: a look at the top N that the resolving spell waits on.
function look(game, ctx, n, reason, opts = {}) {
  const p = pl(game, ctx.controller);
  if (!p) return null;
  const past = reason === 'scry' ? 'scried' : reason === 'arrange' ? 'put the top cards back' : 'surveilled';
  if (ctx.answer) { if (reason === 'scry') record(game, { type: 'scry', pid: p.id, n }); return `${p.name} ${past} ${n}`; } // "Whenever you scry" (Celeborn)
  const uids = zoneList(game, 'library', p.id).slice(0, n);
  if (!uids.length) return null;
  p.peek = { uids, from: 'library', of: p.id, reason, resume: ctx.stackUid, ...(opts.mayShuffle && { mayShuffle: true }) };
  game.emit('peek', { pid: p.id, of: p.id, from: 'library', n: uids.length, text: `${p.name} ${reason === 'scry' ? 'scries' : reason === 'arrange' ? 'looks at the top' : 'surveils'} ${uids.length}.` }, { by: null, manual: false });
  return { waitPeek: true };
}
// one kind of a dig's `kinds` (a list of type-line words, '!Word' for "non-")
const COLOR_WORDS = { White: 'W', Blue: 'U', Black: 'B', Red: 'R', Green: 'G' };
function dig1Fits(game, u, ws) {
  const card = game.card(game.objects.get(u).card), line = card?.type || '';
  return ws.every((w) => (COLOR_WORDS[w] ? (card?.colors || []).includes(COLOR_WORDS[w]) : w === 'Permanent' ? !/\b(Instant|Sorcery)\b/.test(line) : w.startsWith('!') ? !new RegExp(`\\b${w.slice(1)}\\b`, 'i').test(line) : new RegExp(`\\b${w}\\b`, 'i').test(line)));
}

export function libraryEffects() { return {
  // "Target opponent reveals their hand. You choose a nonland card from it. That player discards that
  // card." { handPick: { cards, min?, max?, look?, then? }, to }: each player's hand is shown (revealed
  // to the table, or with `look` only to the controller), the controller picks from the cards that fit
  // (the rest of the hand shows greyed), and those are discarded (`then: 'exile'`: exiled).
  handPick(game, ctx, spec, eff) {
    const pids = who(game, ctx, eff.to || 'target').filter((t) => isPlayerId(game, t));
    const r = game.objects.get(ctx.stackUid)?.resolving;
    const key = r ? `${r.part}:${r.eff}` : '-';
    const st = r ? ((r.each ||= {})[key] ||= { i: 0, said: [] }) : { i: 0, said: [] };
    const words = handCardWords(spec.cards);
    const fits = (pid) => zoneList(game, 'hand', pid).filter((u) => handCardFits(game, game.objects.get(u), spec.cards));
    const exile = spec.then === 'exile' || spec.then === 'exileUntil';
    const src = game.objects.get(ctx.source);
    const until = spec.then === 'exileUntil';
    const apply = (pid, picked) => {
      // "until this creature leaves the battlefield": if it already has, nothing is exiled
      if (until && src?.zone !== 'battlefield') return `${game.cardName(src) || ctx.name} has left the battlefield: nothing is exiled`;
      const names = picked.map((u) => game.cardName(game.objects.get(u)) || 'a card');
      for (const u of picked) {
        const { obj } = moveObject(game, game.objects.get(u), exile ? 'exile' : 'graveyard', { by: exile ? null : pid, quiet: true });
        if (until && obj) Object.assign(obj, { exiledUntil: src.uid, exiledReturn: 'hand' });
      }
      if (picked.length && r && eff.mark) (r.marks ||= {})[eff.mark] = true; // "if you do"
      if (picked.length && !exile) (game.trig ||= []).push({ type: 'discards', pid, n: picked.length });
      return picked.length ? `${game.playerName(pid)} ${exile ? 'had' : 'discarded'} ${names.join(', ')}${exile ? ` exiled${until ? ` until ${game.cardName(src)} leaves the battlefield` : ''}` : ''}` : `${game.playerName(ctx.controller)} chose nothing from ${game.playerName(pid)}'s hand`;
    };
    if (ctx.answer && st.i < pids.length) {
      const ok = fits(pids[st.i]);
      st.said.push(apply(pids[st.i], [].concat(ctx.answer).filter((u) => ok.includes(u)).slice(0, spec.max ?? 1)));
      st.i++;
    }
    const me = pl(game, ctx.controller);
    for (; st.i < pids.length; st.i++) {
      const pid = pids[st.i];
      const t = pl(game, pid);
      if (!t) continue;
      const hand = zoneList(game, 'hand', pid);
      // Revealed: everyone else gets the look at it (the table's own look-at-a-hand panel); looked
      // at: only the controller, whose pick shows the whole hand anyway.
      const lookers = spec.look ? [] : game.players.filter((x) => x.id !== pid && x.id !== ctx.controller && !x.lost);
      for (const x of lookers) if (hand.length) x.peek = { uids: [...hand], from: 'hand', of: pid, reason: ctx.name };
      const names = hand.map((u) => game.cardName(game.objects.get(u)));
      if (spec.look) game.emit('peek', { pid: ctx.controller, of: pid, from: 'hand', text: `${game.playerName(ctx.controller)} looks at ${t.name}'s hand (${ctx.name}).` }, { by: null, manual: false });
      else game.emit('revealHand', { pid, cards: hand.map((u) => game.objects.get(u).card), text: hand.length ? `${t.name} revealed their hand (${ctx.name}): ${names.join(', ')}.` : `${t.name} revealed an empty hand (${ctx.name}).` }, { by: null, manual: false });
      const ok = fits(pid);
      const max = Math.min(spec.max ?? 1, ok.length);
      if (!max || !me) { st.said.push(`${t.name} had no ${words} to choose`); continue; }
      const min = Math.min(spec.min ?? 1, max);
      return { wait: { pid: ctx.controller, kind: 'resolve',
        prompt: `${ctx.name}: choose ${max === 1 ? `a ${words}` : `${min < max ? `up to ${max}` : max} ${words}s`} from ${t.name}'s hand${exile ? ' to exile' : ' for them to discard'}`,
        options: hand.map((u) => { const o = game.objects.get(u); return { value: u, label: game.cardName(o), card: o.card, ...(!ok.includes(u) && { disabled: true }) }; }), min, max } };
    }
    if (r?.each) delete r.each[key];
    return st.said.filter(Boolean).join(', ') || null;
  },
  // "Look at the top card of your library. If it's a land card or a creature card with mana value less
  // than or equal to the number of loyalty counters on ~, you may put that card onto the battlefield."
  // (Nissa, Steward of Elements): { topMayPut: { land: true, creatureMvLeLoyalty: true } }
  topMayPut(game, ctx, spec) {
    const p = pl(game, ctx.controller);
    const top = p && zoneList(game, 'library', p.id)[0];
    if (!top) return 'the library is empty';
    const o = game.objects.get(top);
    const type = game.card(o.card)?.type || '';
    const loyalty = game.objects.get(ctx.source)?.counters?.loyalty ?? 0;
    const ok = (spec.land && /\bLand\b/.test(type)) || (spec.creatureMvLeLoyalty && /\bCreature\b/.test(type) && manaValueOf(game, o) <= loyalty);
    if (!ok) return `${p.name} looked at the top card of their library and left it there`;
    if (!ctx.answer) return { wait: { pid: p.id, kind: 'resolve', private: true, prompt: `${ctx.name}: put ${game.cardName(o)} onto the battlefield?`, options: [{ value: 'yes', label: `Put ${game.cardName(o)} onto the battlefield` }, { value: 'no', label: 'Leave it on top' }], min: 1, max: 1, cards: [o.card] } };
    if (String([].concat(ctx.answer)[0]) !== 'yes') return `${p.name} left the top card of their library there`;
    const name = game.cardName(o);
    moveObject(game, o, 'battlefield', { by: p.id, quiet: true });
    return `${p.name} put ${name} onto the battlefield`;
  },
  // Sarkhan the Mad's 0: "Reveal the top card of your library and put it into your hand. ~ deals damage to
  // himself equal to that card's mana value." { topToHandSelfDamage: true }
  topToHandSelfDamage(game, ctx) {
    const p = pl(game, ctx.controller);
    const top = p && zoneList(game, 'library', p.id)[0];
    if (!top) return 'the library is empty';
    const card = game.objects.get(top);
    const mv = manaValueOf(game, card);
    const name = game.cardName(card);
    moveObject(game, card, 'hand', { by: p.id, quiet: true });
    const src = game.objects.get(ctx.source);
    const hit = src?.zone === 'battlefield' && mv > 0 ? dealDamage(game, src, src.uid, mv, ctx) : null;
    return `${p.name} revealed ${name} (mana value ${mv}) and put it into their hand${hit ? `; ${hit}` : ''}`;
  },
  // Destroy: to the graveyard, unless indestructible.
  // "If that creature would die this turn, exile it instead" (zones.js moveObject reads the mark)
  // Hideaway's second half: "You may play the exiled card without paying its mana cost if …": the card
  // turns face up for its owner and may be played free this turn (the condition is checked as it resolves).
  playHidden(game, ctx, v) {
    const src = game.objects.get(ctx.source);
    const o = src?.hideaway && game.objects.get(src.hideaway);
    if (!o || o.zone !== 'exile') return `${ctx.name}: no exiled card`;
    if (v?.if && !checkIf(game, v.if, ctx)) return `${ctx.name}: the condition isn't met`;
    o.playableBy = { pid: ctx.controller, turn: game.turn?.number, free: true };
    return `${game.playerName(ctx.controller)} may play ${game.cardName(o)} free this turn`;
  },
  // Mad Wizard's Lair: "Draw three cards and reveal them. You may cast one of them without paying its mana cost."
  drawCastOneFree(game, ctx, n) {
    const p = pl(game, ctx.controller);
    if (!p) return null;
    const before = new Set(zoneList(game, 'hand', p.id));
    drawCards(game, p.id, n, { by: null });
    const got = zoneList(game, 'hand', p.id).filter((u) => !before.has(u)); // a card in a new zone is a new object
    if (got.length) game.emit('reveal', { pid: p.id, text: `${p.name} revealed ${got.map((u) => game.cardName(game.objects.get(u))).join(', ')}.` }, { by: null, manual: false });
    const free = got.length ? EFFECTS.castFromHandFree(game, ctx, { only: got }) : null;
    return `${p.name} drew ${n === 1 ? 'a card' : `${n} cards`}${free ? ` and ${free.replace(`${p.name} `, '')}` : ''}`;
  },
  // Rishkar's Expertise: "You may cast a spell with mana value 5 or less from your hand without paying
  // its mana cost." Asked as the spell finishes (a choice of card, and target when it has one); cast free.
  castFromHandFree(game, ctx, spec) {
    const p = pl(game, ctx.controller);
    if (!p) return null;
    const options = [], faces = {};
    // `fromTarget`: the targeted card in a graveyard instead (Goblin Dark-Dwellers), exiled after if `exileAfter`
    // `only`: just these cards in hand (Mad Wizard's Lair: one of the three just drawn)
    // `zones` + `legendary`: "a legendary spell from your hand, from your graveyard, or from among cards you own in exile" (Kaya the Inexorable's emblem)
    // `opponents`: from among face-up cards your opponents own in exile (Ashiok, Nightmare Muse −7)
    // `colors`/`kinds`: "red instant and/or sorcery cards" (Chandra Ablaze −7); `count`: how many in all (asked again after each)
    const ownerOk = (x) => (spec.anyOwner ? true : spec.opponents ? x.owner !== p.id : x.owner === p.id); // anyOwner: Rod of Absorption
    const pool = spec.fromTarget ? (ctx.targets || []).filter((u) => game.objects.get(u)?.zone === 'graveyard')
      : spec.zones ? spec.zones.flatMap((z) => (z === 'exile' ? (game.zones.exile || []).filter((u) => { const x = game.objects.get(u); return x && ownerOk(x) && (!x.faceDown || spec.hidden) && x.card; }) : zoneList(game, z, p.id)))
        : zoneList(game, 'hand', p.id).filter((u) => !spec.only || spec.only.includes(u));
    if (spec.only && spec.zones) pool.splice(0, pool.length, ...pool.filter((u) => spec.only.includes(u))); // discover: just the card it found
    for (const uid of pool) {
      const o = game.objects.get(uid);
      if (handOnly(game, p.id, o.zone)) continue; // Drannith Magistrate
      if (spec.colors && !(game.card(o.card)?.colors || []).some((c) => spec.colors.includes(c))) continue;
      const f = castFaces(game.card(o.card)).find((x) => !/\bLand\b/.test(x.type || '') && (!spec.kinds || spec.kinds.some((k) => new RegExp(`\\b${k}\\b`).test(x.type || ''))) && (!spec.legendary || /\bLegendary\b/.test(x.type || '')) && (spec.mvLe == null || manaValueOf(game, { ...o, face: x.face }) <= spec.mvLe));
      if (!f || evenBarred(game, p.id, f, 0)) continue; // Void Winnower: a free spell's X is 0
      faces[uid] = f.face;
      const script = scriptFor(game, o, f.face);
      const parts = targetedParts(script);
      if (!parts.length && script?.aura) parts.push({ target: script.aura, do: [] }); // an Aura spell targets what it will enchant
      const where = spec.zones && o.zone !== 'hand' ? ` from ${o.zone === 'graveyard' ? 'your graveyard' : 'exile'}` : '';
      // modes, or several kinds of target: castable free this turn instead, chosen as it's cast
      if (script?.modes || parts.length > 1 || parts[0]?.target2) { options.push({ value: `${uid}|later`, label: `Cast ${f.name}${where} free (its choices come as you cast it)`, card: o.card }); continue; }
      if (!parts.length) { options.push({ value: uid, label: `Cast ${f.name}${where} free`, card: o.card }); continue; }
      const [min, max] = targetCount(parts[0]);
      if (min !== 1 || max !== 1) { options.push({ value: `${uid}|later`, label: `Cast ${f.name}${where} free (its targets come as you cast it)`, card: o.card }); continue; }
      for (const t of legalTargets(game, { ...o, zone: 'stack', face: f.face, controller: p.id }, parts[0], p.id)) options.push({ value: `${uid}|${t}`, label: `Cast ${f.name}${where} at ${targetName(game, t)}`, card: o.card });
    }
    if (!options.length && spec.orHand) return orHand(game, p, spec.orHand); // discover: "If you don't cast it, put that card into your hand"
    if (!options.length) return `${p.name} has nothing to cast free`;
    ask(game, { pid: p.id, kind: 'castFree', private: !!spec.hidden, prompt: spec.prompt ? `${ctx.name}: ${spec.prompt}` : spec.fromTarget ? `${ctx.name}: cast it from your graveyard without paying its mana cost?` : spec.only ? `${ctx.name}: cast one of them without paying its mana cost?` : `${ctx.name}: cast a spell with mana value ${spec.mvLe} or less from your hand free?`, options, min: 0, max: 1, resume: { faces, ...(spec.fromTarget && { fromGraveyard: true, exileAfter: !!spec.exileAfter, anyOwner: true }), ...(spec.zones && { zones: spec.zones, ...(spec.exileAfter && { exileAfter: true }) }), ...(spec.orHand && { orHand: spec.orHand }), ...(spec.opponents && { opponents: true }), ...(spec.anyOwner && { anyOwner: true }), ...(spec.count > 1 && { again: { name: ctx.name, spec: { ...spec, count: spec.count - 1 } } }) } });
    return `${p.name} may cast a spell free`;
  },
  castTransformed(game, ctx) {
    const o = game.objects.get(ctx.event?.uid);
    if (!o || o.zone !== 'graveyard') return `${ctx.name}: the card has left the graveyard`;
    const front = game.cardName(o);
    const { obj } = moveObject(game, o, 'exile', { by: null, quiet: true });
    const back = game.card(obj?.card)?.faces?.[1];
    if (!obj || !back) return `${front} is exiled`;
    obj.castTransformedBy = ctx.controller;
    ask(game, { pid: ctx.controller, kind: 'castTransformed', private: false, prompt: `Cast ${back.name}, ${front}'s back face, without paying its mana cost?`, options: [{ value: 'cast', label: `Cast ${back.name} free`, card: obj.card }, { value: 'no', label: 'Don\u2019t cast it (it stays in exile)' }], min: 1, max: 1, resume: { uid: obj.uid } });
    return `${front} is exiled; ${game.playerName(ctx.controller)} may cast ${back.name} free`;
  },
  discard(game, ctx, n, eff) {
    const pids = who(game, ctx, eff.to || 'you').filter((t) => isPlayerId(game, t) && !shielded(game, ctx, t));
    if (n === 'hand') { // "Discard your hand": all of it, no choice
      const out = [];
      for (const pid of pids) {
        const hand = [...zoneList(game, 'hand', pid)];
        for (const u of hand) moveObject(game, game.objects.get(u), 'graveyard', { by: pid, quiet: true });
        if (hand.length) (game.trig ||= []).push({ type: 'discards', pid, n: hand.length });
        out.push(`${game.playerName(pid)} discarded their hand (${hand.length})`);
      }
      return out.join(', ') || null;
    }
    // "Then discard two cards unless you discard an artifact card" (Thirst for Knowledge): first asked
    // for one card of that type (they may skip it), else the usual discard of n
    if (eff.unless && pids.length === 1) {
      const pid = pids[0];
      const r = game.objects.get(ctx.stackUid)?.resolving;
      const st = r ? ((r.each ||= {})[`${r.part}:${r.eff}:unless`] ||= {}) : {};
      const fits = zoneList(game, 'hand', pid).filter((u) => characteristics(game, game.objects.get(u)).type.includes(eff.unless));
      if (!st.done) {
        if (st.asked && ctx.answer) {
          const u = [].concat(ctx.answer).find((x) => fits.includes(x));
          st.done = true;
          ctx = { ...ctx, answer: undefined };
          if (u) {
            const name = game.cardName(game.objects.get(u));
            moveObject(game, game.objects.get(u), 'graveyard', { by: pid, quiet: true });
            (game.trig ||= []).push({ type: 'discards', pid, n: 1 });
            if (r?.each) delete r.each[`${r.part}:${r.eff}:unless`];
            return `${game.playerName(pid)} discarded ${name}`;
          }
        } else if (fits.length && pl(game, pid)) {
          st.asked = true;
          return { wait: { pid, kind: 'resolve', prompt: `${ctx.name}: discard ${/^[AEIOU]/.test(eff.unless) ? 'an' : 'a'} ${eff.unless.toLowerCase()} card, or skip to discard ${n === 1 ? 'a card' : `${n} cards`}`, options: fits.map((u) => ({ value: u, label: game.cardName(game.objects.get(u)), card: game.objects.get(u).card })), min: 0, max: 1 } };
        } else st.done = true;
      }
    }
    return eachPlayerPicks(game, ctx, pids, n, {
      options: (pid) => zoneList(game, 'hand', pid),
      optional: !!eff.mark && !eff.must,
      prompt: (k) => `${ctx.name}: discard ${k === 1 ? 'a card' : `${k} cards`}`,
      apply: (pid, picked, all) => {
        const names = picked.map((u) => game.cardName(game.objects.get(u)) || 'a card');
        const st0 = game.objects.get(ctx.stackUid)?.resolving;
        const nonland = picked.some((u) => !/\bLand\b/.test(characteristics(game, game.objects.get(u)).type));
        for (const u of picked) moveObject(game, game.objects.get(u), 'graveyard', { by: pid, quiet: true });
        if (picked.length) (game.trig ||= []).push({ type: 'discards', pid, n: picked.length });
        if (nonland && st0) (st0.marks ||= {}).nonland = true; // "When you discard a nonland card this way"
        if (picked.length) markPaid(game, ctx, eff);
        // connive: a nonland card discarded puts a +1/+1 counter on the creature that connived
        const src = eff.connive && game.objects.get(ctx.source);
        if (src) (game.trig ||= []).push({ type: 'connived', uid: src.uid, controller: pid }); // "Whenever a creature you control connives"
        if (src?.zone === 'battlefield' && nonland) { putCounters(game, src, '+1/+1', 1, ctx.controller); return `${game.playerName(pid)} discarded ${names.join(', ')} and ${game.cardName(src)} got a +1/+1 counter`; }
        return all && picked.length > 1 ? `${game.playerName(pid)} discarded their hand (${picked.length})` : `${game.playerName(pid)} discarded ${names.join(', ') || 'nothing'}`;
      },
    });
  },
  // Draw: you by default; `to: 'target'` (Deep Analysis: "Target player draws two cards"),
  // 'eventPlayer', 'eachPlayer' or 'eachOpponent'.
  draw(game, ctx, n, eff) {
    const pids = eff.to && eff.to !== 'you' ? who(game, ctx, eff.to).filter((t) => isPlayerId(game, t)) : [ctx.controller];
    const out = [];
    for (const pid of pids) {
      const p = pl(game, pid);
      if (!p) continue;
      drawCards(game, p.id, n, { by: null, source: ctx });
      out.push(`${p.name} drew ${n === 1 ? 'a card' : `${n} cards`}`);
    }
    return out.join(', ') || null;
  },
  // You may play N additional lands this turn (Explore).
  extraLand(game, ctx, n) {
    const p = pl(game, ctx.controller);
    if (!p) return null;
    p.extraLandsThisTurn = (p.extraLandsThisTurn || 0) + n;
    return `${p.name} may play ${n === 1 ? 'an additional land' : `${n} additional lands`} this turn`;
  },
  // Scry N: the controller looks at the top N and puts any of them on the bottom. Resolution waits
  // for them (the table's own top-or-bottom look, finished with peekDone).
  scry(game, ctx, n) { return look(game, ctx, n, 'scry'); },
  // "Look at the top three cards of your library, then put them back in any order. You may shuffle."
  // (Ponder, Index): { arrange: 3, mayShuffle: true }
  arrange(game, ctx, n, eff) { return look(game, ctx, n, 'arrange', { mayShuffle: !!eff.mayShuffle }); },
  // Surveil N: the same look, but cards go to the graveyard instead of the bottom.
  surveil(game, ctx, n) { return look(game, ctx, n, 'surveil'); },
  // Search your library for a card with these type words and put it somewhere, then shuffle.
  // { search: { type: 'Basic Land', to: 'battlefield', tapped: true } }
  //   type: words its type line must all have · anyOf: ['Plains', 'Island'] (any one of them)
  //   n: up to N cards · to: a zone, or one zone per card found (Cultivate: ['battlefield', 'hand'])
  //   who: 'targetController' (Path to Exile) · untapIfLands: N (Fabled Passage)
  search(game, ctx, spec) {
    const pid = spec.who === 'targetController' ? (ctx.targetControllers?.[0] ?? null) : ctx.controller;
    const p = pl(game, pid);
    if (!p) return null;
    if (searchBlocked(game, p.id)) return `${p.name} can't search their library (an opponent's Ashiok)`;
    const n = spec.n ?? 1;
    if (!ctx.answer) {
      record(game, { type: 'searchedLibrary', pid: p.id }); // "Whenever an opponent searches their library"
      const options = searchOptions(game, p.id, spec);
      const where = Array.isArray(spec.to) && spec.to.length === 3 ? ` (the first two onto the battlefield${spec.tapped ? ' tapped' : ''}, the third into your hand)` : Array.isArray(spec.to) ? ` (the first onto the battlefield${spec.tapped ? ' tapped' : ''}, the next into your hand)` : '';
      const by = searcherOf(game, p.id);
      return { wait: { pid: by, kind: 'resolve', private: true, prompt: by === p.id ? `Search your library for ${searchWords(spec)}${where}` : `You control ${p.name}'s search for ${searchWords(spec)}: what they find is exiled, and you may play it`, options, min: 0, max: Math.min(n, options.length) } };
    }
    return searchPut(game, p.id, spec, ctx.answer);
  },
  // "Look at the top four cards of your library. You may reveal an artifact or Pirate card from among
  // them and put it into your hand. Put the rest on the bottom of your library in a random order."
  // { dig: { n, kinds: [['Artifact'], ['Pirate']], to: 'hand' | 'battlefield', tapped?, rest: 'bottom' | 'graveyard' } }
  // kinds: alternatives, each a list of type-line words it must all have ('Permanent': not an instant
  // or sorcery; [] any card).
  dig(game, ctx, spec) {
    const p = pl(game, ctx.controller);
    if (!p) return null;
    const lib = zoneList(game, 'library', p.id);
    const top = lib.slice(0, withAmounts(game, spec.n, ctx));
    if (!top.length) return null;
    const what = (spec.kinds || []).map((ws) => ws.join(' ').replace(/!/g, 'non').toLowerCase()).join(' or ') || 'any';
    const fits = (u) => {
      const card = game.card(game.objects.get(u).card), line = card?.type || '';
      // '!Creature': must not have that word ("a noncreature, nonland card")
      if (spec.powerLe != null && !(Number(game.card(game.objects.get(u).card)?.pt?.[0]) <= spec.powerLe)) return false; // "with power 3 or less"
      if (spec.mvLe != null && manaValueOf(game, game.objects.get(u)) > spec.mvLe) return false; // "with mana value 3 or less" (Elspeth Resplendent)
      // 'chosenType': "a creature card of the chosen type" (Icon of Ancestry, For the Ancestors), a changeling too
      const chosen = game.objects.get(ctx.stackUid)?.chosenType || game.objects.get(ctx.source)?.chosenType;
      const typeOk = (w) => !!chosen && /\bCreature\b/.test(line) && (new RegExp(`\\b${chosen}\\b`).test(line) || (card?.keywords || []).some((k) => /^changeling$/i.test(k)) || everyTypeFor(game, game.objects.get(u)));
      return !spec.kinds?.length || spec.kinds.some((ws) => ws.every((w) => w === 'chosenType' ? typeOk(w) : (COLOR_WORDS[w] ? (card?.colors || []).includes(COLOR_WORDS[w]) : w === 'Permanent' ? !/\b(Instant|Sorcery)\b/.test(line) : w.startsWith('!') ? !new RegExp(`\\b${w.slice(1)}\\b`, 'i').test(line) : new RegExp(`\\b${w}\\b`, 'i').test(line))));
    };
    const hide = spec.to === 'hideaway'; // Hideaway: one of them exiled face down, kept for the source
    const where = spec.to === 'battlefield' ? `onto the battlefield${spec.tapped ? ' tapped' : ''}` : 'into your hand';
    // all that fit go (Mulch: "put all land cards revealed this way into your hand"); `must`: one of
    // them is taken (Sea Gate Oracle); `max`: up to that many (You Meet in a Tavern: any number)
    const most = spec.all ? 99 : spec.max || 1;
    if (!ctx.answer && !spec.all) {
      const options = top.filter(fits).map((u) => ({ value: u, label: game.cardName(game.objects.get(u)), card: game.objects.get(u).card }));
      if (options.length) {
        const seen = top.map((u) => game.cardName(game.objects.get(u))).join(', ');
        const words = spec.oneEach ? `You may put ${spec.kinds.map((ws) => `a ${ws.join(' ').toLowerCase()} card`).join(' and/or ')} from among them ${where}` : spec.min ? `Put ${spec.min} of them ${where}` : spec.must ? `Put one of them ${where}` : most > 1 ? `You may put ${most >= 99 ? 'any number of' : `up to ${most}`} ${what === 'any' ? '' : `${what} `}cards from among them ${where}` : `You may put a ${what} card from among them ${where}`;
        return { wait: { pid: p.id, kind: 'resolve', private: true, ...(spec.must && { must: true }), prompt: hide ? `${ctx.name}: the top ${top.length} cards are ${seen}. Exile one face down (you may play it later); the rest go to the bottom.` : `${ctx.name}: the top ${top.length} cards are ${seen}. ${words}.`, options, min: spec.min ? Math.min(spec.min, options.length) : hide || spec.must ? 1 : 0, max: Math.min(most, options.length) } };
      }
    }
    const picks = spec.all ? top.filter(fits) : [...new Set((ctx.answer || []).filter((u) => top.includes(u) && fits(u)))].slice(0, most);
    // `oneEach`: "a creature card and/or a land card" (Kiora, Master of the Depths): at most one card for each kind
    if (spec.oneEach && picks.length > 1) {
      const left = [...spec.kinds], kept = [];
      for (const u of picks) { const i = left.findIndex((ws) => dig1Fits(game, u, ws)); if (i >= 0) { left.splice(i, 1); kept.push(u); } }
      picks.splice(0, picks.length, ...kept);
    }
    if (!picks.length && (hide || spec.must) && top.some(fits)) picks.push(top.find(fits));
    // `min`: "Put three of them into your hand" (Dovin, Grand Arbiter): short answers are filled from the top
    if (spec.min) for (const u of top) if (picks.length < Math.min(spec.min, most) && !picks.includes(u) && fits(u)) picks.push(u);
    if (picks.length > 1) {
      const names = [];
      for (const u of picks) {
        const o = game.objects.get(u);
        const { obj } = moveObject(game, o, spec.to === 'battlefield' ? 'battlefield' : 'hand', { by: null, quiet: true, controller: p.id });
        if (obj && spec.to === 'battlefield' && spec.tapped) obj.tapped = true;
        names.push(game.cardName(o));
      }
      const rest = top.filter((u) => !picks.includes(u) && game.objects.get(u)?.zone === 'library');
      if (spec.rest === 'graveyard' || spec.rest === 'exile') for (const u of rest) moveObject(game, game.objects.get(u), spec.rest, { by: null, quiet: true }); // 'exile': "Exile the top seven …" (Xenagos)
      else { for (const u of rest) lib.splice(lib.indexOf(u), 1); lib.push(...(spec.order === 'any' ? rest : shuffle([...rest]))); }
      return `${p.name} looked at the top ${top.length}: ${names.join(', ')} ${spec.to === 'battlefield' ? 'onto the battlefield' : 'into their hand'}, the rest ${spec.rest === 'graveyard' ? 'into their graveyard' : 'on the bottom'}`;
    }
    const pick = picks[0];
    let got = '';
    if (pick && hide) {
      const { obj } = moveObject(game, game.objects.get(pick), 'exile', { by: null, quiet: true, faceDown: true });
      const src = game.objects.get(ctx.source);
      if (obj) { obj.hiddenBy = ctx.source; if (src) { src.hideaway = obj.uid; (src.hidden ||= []).push(obj.uid); } }
      got = 'one card exiled face down';
    } else if (pick) {
      const o = game.objects.get(pick);
      const { obj } = moveObject(game, o, spec.to === 'battlefield' ? 'battlefield' : 'hand', { by: null, quiet: true, controller: p.id });
      if (obj && spec.to === 'battlefield' && spec.tapped) obj.tapped = true;
      // Throne of the Dead Three: "with three +1/+1 counters on it. It gains hexproof until your next turn."
      if (obj && spec.to === 'battlefield' && spec.counters) putCounters(game, obj, spec.counterKind || '+1/+1', spec.counters, p.id); // counterKind: "with a shield counter on it"
      if (obj && spec.to === 'battlefield' && spec.hexproofUntilTurn) (obj.untilTurn ||= []).push({ pid: p.id, keyword: 'hexproof' });
      got = `${game.cardName(o)} ${spec.to === 'battlefield' ? `onto the battlefield${spec.counters ? ` with ${spec.counters} +1/+1 counters` : ''}${spec.hexproofUntilTurn ? ' (hexproof until their next turn)' : ''}` : 'into their hand'}`;
    }
    const rest = top.filter((u) => u !== pick && game.objects.get(u)?.zone === 'library');
    if (spec.shuffle) { shuffleLibrary(game, p.id); return `${p.name} revealed the top ${top.length}: ${got || 'took nothing'}, then shuffled`; }
    if (spec.rest === 'graveyard' || spec.rest === 'exile') for (const u of rest) moveObject(game, game.objects.get(u), spec.rest, { by: null, quiet: true });
    else {
      for (const u of rest) lib.splice(lib.indexOf(u), 1);
      lib.push(...(spec.order === 'any' ? rest : shuffle([...rest])));
    }
    return `${p.name} looked at the top ${top.length}: ${got || 'took nothing'}, the rest ${spec.rest === 'graveyard' ? 'into their graveyard' : 'on the bottom'}`;
  },
  // Expressive Iteration: "Look at the top three cards of your library. Put one of them into your hand, put
  // one of them on the bottom of your library, and exile one of them. You may play the exiled card this turn."
  // Two choices: the card for the hand, then (of the other two) the one to exile.
  lookHandBottomExile(game, ctx) {
    const p = pl(game, ctx.controller);
    if (!p) return null;
    const st = game.objects.get(ctx.stackUid)?.resolving || {};
    const lib = zoneList(game, 'library', p.id);
    const opts = (us) => us.map((u) => ({ value: u, label: game.cardName(game.objects.get(u)), card: game.objects.get(u).card }));
    if (!st.ei) {
      const top = lib.slice(0, 3);
      if (!top.length) return `${p.name}'s library is empty`;
      st.ei = { top, said: [] };
      return { wait: { pid: p.id, kind: 'resolve', private: true, must: true, prompt: `${ctx.name}: put one of these into your hand.`, options: opts(top), min: 1, max: 1 } };
    }
    const left = st.ei.top.filter((u) => game.objects.get(u)?.zone === 'library');
    if (!st.ei.handDone) {
      st.ei.handDone = true;
      const pick = left.includes(ctx.answer?.[0]) ? ctx.answer[0] : left[0];
      if (pick) { moveObject(game, game.objects.get(pick), 'hand', { by: null, quiet: true }); st.ei.said.push('one card into their hand'); }
      const rest = left.filter((u) => u !== pick);
      if (rest.length >= 2) return { wait: { pid: p.id, kind: 'resolve', private: true, must: true, prompt: `${ctx.name}: exile one (you may play it this turn); the other goes to the bottom.`, options: opts(rest), min: 1, max: 1 } };
      ctx = { ...ctx, answer: null };
    }
    const now = st.ei.top.filter((u) => game.objects.get(u)?.zone === 'library');
    const ex = now.length >= 2 ? (now.includes(ctx.answer?.[0]) ? ctx.answer[0] : now[0]) : null;
    if (ex) {
      const { obj } = moveObject(game, game.objects.get(ex), 'exile', { by: null, quiet: true });
      if (obj) { obj.playableBy = { pid: p.id, turn: game.turn?.number }; st.ei.said.push(`exiled ${game.cardName(obj)} (playable this turn)`); }
    }
    for (const u of now.filter((x) => x !== ex)) { lib.splice(lib.indexOf(u), 1); lib.push(u); st.ei.said.push('one on the bottom'); }
    const said = st.ei.said;
    delete st.ei;
    return `${p.name} looked at the top three: ${said.join(', ')}`;
  },
  // "Discard all the cards in your hand, then draw that many cards."
  wheelHand(game, ctx) {
    const pid = ctx.controller;
    const hand = [...zoneList(game, 'hand', pid)];
    for (const u of hand) moveObject(game, game.objects.get(u), 'graveyard', { by: pid, quiet: true });
    if (!hand.length) return null;
    (game.trig ||= []).push({ type: 'discards', pid, n: hand.length });
    drawCards(game, pid, hand.length);
    return `${game.playerName(pid)} discarded their hand and drew ${hand.length}`;
  },
  // "Mill N cards" (you, or `to`: target player / each opponent)
  mill(game, ctx, n, eff) {
    const out = [];
    for (const pid of who(game, ctx, eff.to || 'you')) {
      const p = pl(game, pid);
      if (!p) continue;
      const count = Math.min(n, zoneList(game, 'library', p.id).length);
      millCards(game, p.id, n);
      out.push(`${p.name} milled ${count}`);
    }
    return out.join(', ') || null;
  },
  // The defending player reveals the top card of their library; a land goes to their hand (Goblin Guide).
  revealTopLandToHand(game, ctx) {
    const p = pl(game, ctx.event?.player);
    if (!p) return null;
    const top = zoneList(game, 'library', p.id)[0];
    if (!top) return `${p.name} has no library to reveal`;
    const o = game.objects.get(top);
    const name = game.cardName(o);
    const land = /\bLand\b/.test(game.card(o.card)?.type || '');
    game.emit('reveal', { pid: p.id, card: o.card, text: `${p.name} revealed ${name} from the top of their library.` }, { by: null, manual: false });
    if (land) moveObject(game, o, 'hand', { by: null, quiet: true });
    return `${p.name} revealed ${name}${land ? ' and put it into their hand' : ''}`;
  },
  // "sacrifice it unless you discard a card (at random)" (Masticore, Balduvian Horde): { mayDiscard: { random? }, mark }
  mayDiscard(game, ctx, v, eff) {
    const p = pl(game, ctx.controller);
    const hand = p ? zoneList(game, 'hand', p.id) : [];
    if (!p || !hand.length) return `${p?.name || 'They'} had no card to discard`;
    const random = !!(v && v.random);
    if (!ctx.answer) return { wait: { pid: p.id, kind: 'resolve', private: !random, prompt: `${ctx.name}: discard a card${random ? ' at random' : ''}? If you don't, it's sacrificed.`, options: random ? [{ value: 'yes', label: 'Discard a card at random', primary: true }, { value: 'no', label: "Don't (sacrifice it)" }] : [...hand.map((u) => ({ value: u, label: game.cardName(game.objects.get(u)), card: game.objects.get(u).card })), { value: 'no', label: "Don't (sacrifice it)" }], min: 1, max: 1 } };
    const ans = [].concat(ctx.answer)[0];
    const u = random ? (ans === 'yes' ? hand[Math.floor(rand() * hand.length)] : null) : hand.includes(ans) ? ans : null;
    if (!u) return `${p.name} didn't discard`;
    const name = game.cardName(game.objects.get(u));
    moveObject(game, game.objects.get(u), 'graveyard', { by: p.id, quiet: true });
    (game.trig ||= []).push({ type: 'discards', pid: p.id, n: 1 });
    markPaid(game, ctx, eff);
    return `${p.name} discarded ${name}`;
  },
  // Dark Confidant: "reveal the top card of your library and put that card into your hand. You lose life equal to its mana value."
  revealTopLoseMv(game, ctx) {
    const p = pl(game, ctx.controller);
    const top = p && zoneList(game, 'library', p.id)[0];
    if (!top) return null;
    const o = game.objects.get(top);
    const name = game.cardName(o), mv = manaValueOf(game, o);
    game.emit('reveal', { pid: p.id, cards: [o.card], text: `${p.name} revealed ${name} (${ctx.name}).` }, { by: null, manual: false });
    moveObject(game, o, 'hand', { by: p.id, quiet: true });
    if (mv > 0) { p.life -= mv; p.lostLifeThisTurn = true; }
    return `${p.name} put ${name} into their hand and lost ${mv} life`;
  },
  // "Look at target opponent's hand." (Telepathic Spies): the controller gets the table's look-at-a-hand panel
  lookAtHand(game, ctx, _v, eff) {
    const me = pl(game, ctx.controller);
    const out = [];
    for (const pid of who(game, ctx, eff.to || 'target').filter((t) => isPlayerId(game, t))) {
      const hand = zoneList(game, 'hand', pid);
      if (me && hand.length) me.peek = { uids: [...hand], from: 'hand', of: pid, reason: ctx.name };
      game.emit('peek', { pid: ctx.controller, of: pid, from: 'hand', text: `${game.playerName(ctx.controller)} looks at ${game.playerName(pid)}'s hand (${ctx.name}).` }, { by: null, manual: false });
      out.push(`${game.playerName(ctx.controller)} looked at ${game.playerName(pid)}'s hand`);
    }
    return out.join(', ') || null;
  },
  // "Each player searches their library for a basic land card, puts it onto the battlefield, then shuffles."
  searchEach(game, ctx, spec) {
    const pids = game.players.filter((p) => !p.lost).map((p) => p.id);
    return eachPlayerPicks(game, ctx, pids, 1, {
      optional: true,
      options: (pid) => searchOptions(game, pid, { type: spec.type || 'Basic Land' }).map((x) => x.value),
      prompt: () => `${ctx.name}: search your library for ${/^[AEIOU]/i.test(spec.type || 'Basic Land') ? 'an' : 'a'} ${(spec.type || 'basic land').toLowerCase()} card`,
      apply: (pid, picked) => {
        const names = picked.map((u) => game.cardName(game.objects.get(u)));
        for (const u of picked) { const { obj } = moveObject(game, game.objects.get(u), 'battlefield', { by: pid, quiet: true }); if (obj && spec.tapped) obj.tapped = true; }
        shuffleLibrary(game, pid);
        return picked.length ? `${game.playerName(pid)} put ${names.join(', ')} onto the battlefield` : `${game.playerName(pid)} found nothing`;
      },
    });
  },
  // "Look at the top card of your library. If it's a creature card of the chosen type, you may reveal
  // it and put it into your hand." (Herald's Horn): { topToHandIf: filter-words } — the card's type
  // line has every word (chosenType: the source's chosen type); taken when it does.
  topToHandIf(game, ctx, words) {
    const p = pl(game, ctx.controller);
    const top = p && game.objects.get(zoneList(game, 'library', p.id)[0]);
    if (!top) return null;
    const card = game.card(top.card);
    const type = String(card?.faces?.[0]?.type ?? card?.type ?? '');
    const changeling = (card?.keywords || []).some((k) => /^changeling$/i.test(k)) && /\bCreature\b/.test(type);
    const chosen = game.objects.get(ctx.source)?.chosenType;
    const ok = [].concat(words).every((w) => (w === 'chosenType' ? !!chosen && (new RegExp(`\\b${chosen}\\b`).test(type) || changeling) : new RegExp(`\\b${w}\\b`).test(type)));
    if (!ok) return `${p.name} looked at the top card of their library and left it there`;
    game.emit('reveal', { pid: p.id, card: top.card, text: `${p.name} revealed ${card?.name || 'a card'} and put it into their hand.` }, { by: null, manual: false });
    moveObject(game, top, 'hand', { by: null, quiet: true });
    return `${p.name} put ${card?.name || 'a card'} into their hand`;
  },
  // Exile the top N cards of your library; you may play them this turn (Junk token, impulse draw),
  // or until the end of your next turn: { impulse: n, untilNext: true }.
  impulse(game, ctx, n, eff) {
    const p = pl(game, ctx.controller);
    if (!p) return null;
    // "until your next end step": this turn on your own turn, else through your next turn
    if (eff?.untilEndStep) eff = { ...eff, untilNext: game.turn?.active !== p.id };
    const names = [];
    // `each`: the top of each player's library (Lidless Gaze); `anyMana`: mana of any type can be spent on them
    const tops = eff?.each ? game.players.filter((x) => !x.lost).flatMap((x) => zoneList(game, 'library', x.id).slice(0, n)) : zoneList(game, 'library', p.id).slice(0, n);
    for (const u of tops) {
      const { obj } = moveObject(game, game.objects.get(u), 'exile', { by: null, quiet: true });
      if (obj) { obj.playableBy = { pid: p.id, turn: game.turn?.number, ...(eff?.free && { free: true }), ...(eff?.untilNext && { untilNext: true }), ...(eff?.whileExiled && { whileExiled: true }), ...(eff?.anyMana && { anyMana: true }), ...(eff?.onPlayDamageEach && { onPlay: { damageEach: eff.onPlayDamageEach, name: ctx.name } }) }; names.push(game.cardName(obj)); }
    }
    return names.length ? `${p.name} exiled ${names.join(', ')} and may play ${names.length === 1 ? 'it' : 'them'} ${eff?.whileExiled ? 'for as long as they stay exiled' : eff?.untilNext ? 'until the end of their next turn' : 'this turn'}` : null;
  },
  // "You may put a <kind> card from your hand onto the battlefield" (Elvish Piper, Growth Spiral):
  // { putFromHand: { cards: <handCardFits spec>, tapped? } }, chosen by the controller (optional).
  putFromHand(game, ctx, spec) {
    const p = pl(game, ctx.controller);
    if (!p) return null;
    // "with mana value less than or equal to that damage" (Broodcaller Scourge): { mvLe: 'eventN' }
    if (spec.cards?.mvLe === 'eventN') spec = { ...spec, cards: { ...spec.cards, mvLe: Number(ctx.event?.n) || 0 } };
    if (spec.cards?.mvLe === 'eventPower') spec = { ...spec, cards: { ...spec.cards, mvLe: countOf(game, 'eventPower', ctx) } }; // Minn, Wily Illusionist
    const fits = zoneList(game, 'hand', p.id).filter((u) => handCardFits(game, game.objects.get(u), spec.cards));
    if (ctx.answer) {
      // `any`: "Put any number of land cards from your hand onto the battlefield tapped" (Wrenn and Seven)
      const picks = ctx.answer.filter((x) => fits.includes(x)).slice(0, spec.any === true ? 99 : spec.any || 1);
      if (!picks.length) return `${p.name} put nothing onto the battlefield`;
      const names = [];
      for (const u of picks) {
        names.push(game.cardName(game.objects.get(u)));
        const { obj } = moveObject(game, game.objects.get(u), 'battlefield', { by: p.id, quiet: true, controller: p.id });
        if (obj && spec.tapped) obj.tapped = true;
      }
      return `${p.name} put ${names.join(', ')} onto the battlefield${spec.tapped ? ' tapped' : ''}`;
    }
    if (!fits.length) return null;
    return { wait: { pid: p.id, kind: 'resolve', private: true, prompt: `${ctx.name}: put ${spec.any > 1 ? `up to ${spec.any}` : /^[aeiou]/i.test(handCardWords(spec.cards)) ? 'an' : 'a'} ${handCardWords(spec.cards)}${spec.any > 1 ? 's' : ''} from your hand onto the battlefield? (or choose none)`, options: fits.map((u) => ({ value: u, label: game.cardName(game.objects.get(u)), card: game.objects.get(u).card })), min: 0, max: spec.any === true ? fits.length : Math.min(fits.length, spec.any || 1) } };
  },
  // "Exile the top card of your library. You may cast that card. If you don't, ~ deals 2 damage to each
  // opponent." (Chandra, Torch of Defiance): { exileTopMayCast: { elseDamage: 2 } }. The card may be cast
  // from exile this turn (cast it once this resolves); a land, or saying no, deals the damage instead.
  exileTopMayCast(game, ctx, spec) {
    const p = pl(game, ctx.controller);
    if (!p) return null;
    const st = game.objects.get(ctx.stackUid)?.resolving || {};
    let uid = st.exiledTop;
    if (!uid) {
      const top = zoneList(game, 'library', p.id)[0];
      if (!top) return `${p.name}'s library is empty`;
      const { obj } = moveObject(game, game.objects.get(top), 'exile', { by: null, quiet: true });
      if (!obj) return null;
      uid = st.exiledTop = obj.uid;
    }
    const o = game.objects.get(uid);
    const name = o ? game.cardName(o) : 'the card';
    const land = !o || /\bLand\b/.test(game.card(o.card)?.type || '');
    if (!land && !ctx.answer) return { wait: { pid: p.id, kind: 'resolve', prompt: `${ctx.name}: you exiled ${name}. Cast it this turn? If you don't, ${spec.elseDamage} damage to each opponent.`, options: [{ value: 'cast', label: `I'll cast ${name}`, primary: true, card: o.card }, { value: 'no', label: `Don't cast it (${spec.elseDamage} damage to each opponent)` }], min: 1, max: 1 } };
    delete st.exiledTop;
    if (!land && ctx.answer[0] === 'cast') {
      o.playableBy = { pid: p.id, turn: game.turn?.number, castOnly: true };
      return `${p.name} exiled ${name} and may cast it this turn`;
    }
    const src = game.objects.get(ctx.source);
    const hit = game.players.filter((x) => !x.lost && x.id !== p.id).map((x) => dealDamage(game, src?.zone === 'battlefield' ? src : null, x.id, spec.elseDamage, ctx)).filter(Boolean);
    return `${p.name} exiled ${name}${land ? ' (a land: it can\u2019t be cast)' : ' and didn\u2019t cast it'}; ${hit.join(', ')}`;
  },
  // "Reveal the top four cards of your library. Put all land cards revealed this way into your hand and the
  // rest into your graveyard." { revealSplit: { n, kinds: ['Land'], hit: 'hand', miss: 'graveyard' | 'bottom' } }
  revealSplit(game, ctx, spec) {
    const p = pl(game, ctx.controller);
    if (!p) return null;
    const top = zoneList(game, 'library', p.id).slice(0, spec.n).map((u) => game.objects.get(u));
    // kinds: any of these type words ('Permanent': not an instant or sorcery); non: none of these ("nonland permanent cards")
    const has = (o, w) => (w === 'Permanent' ? !/\b(Instant|Sorcery)\b/.test(game.card(o.card)?.type || '') : new RegExp(`\\b${w}\\b`).test(game.card(o.card)?.type || ''));
    const fit = (o) => spec.kinds.some((w) => has(o, w)) && !(spec.non || []).some((w) => has(o, w));
    const hit = top.filter(fit), miss = top.filter((o) => !fit(o));
    for (const o of hit) moveObject(game, o, spec.hit || 'hand', { by: null, quiet: true });
    if (spec.miss === 'bottom') { const lib = zoneList(game, 'library', p.id); for (const o of miss) { lib.splice(lib.indexOf(o.uid), 1); lib.push(o.uid); } }
    else for (const o of miss) moveObject(game, o, spec.miss || 'graveyard', { by: null, quiet: true });
    game.emit('reveal', { pid: p.id, text: `${p.name} revealed ${top.map((o) => game.cardName(o)).join(', ') || 'nothing'}.` }, { by: null, manual: false });
    return `${hit.length} into ${spec.hit === 'hand' || !spec.hit ? 'their hand' : spec.hit}, ${miss.length} ${spec.miss === 'bottom' ? 'on the bottom' : 'into their graveyard'}`;
  },
  // Professor Onyx −8: "Each opponent may discard a card. If they don't, they lose 3 life. Repeat this
  // process six more times." { discardOrLose: { times: 7, life: 3 } }: each round, each opponent in turn.
  discardOrLose(game, ctx, spec) {
    const r = game.objects.get(ctx.stackUid)?.resolving || {};
    const st = (r.onyx ||= { round: 0, i: 0, said: [] });
    // `all`: each player, you too, in turn order from you (Veils of Fear)
    const opps = spec.all ? [...game.players.slice(game.players.findIndex((x) => x.id === ctx.controller)), ...game.players.slice(0, game.players.findIndex((x) => x.id === ctx.controller))].filter((x) => !x.lost).map((x) => x.id)
      : game.players.filter((x) => !x.lost && x.id !== ctx.controller).map((x) => x.id);
    if (ctx.answer && st.round < spec.times) {
      const pid = opps[st.i];
      const card = ctx.answer.find((u) => zoneList(game, 'hand', pid).includes(u));
      if (card) { moveObject(game, game.objects.get(card), 'graveyard', { by: pid, quiet: true }); record(game, { type: 'discard', pid, card: game.objects.get(card)?.card }); }
      else { pl(game, pid).life -= spec.life; pl(game, pid).lostLifeThisTurn = true; st.said.push(`${game.playerName(pid)} lost ${spec.life}`); }
      st.i++;
    }
    for (; st.round < spec.times; st.round++, st.i = 0) {
      for (; st.i < opps.length; st.i++) {
        const pid = opps[st.i];
        const hand = zoneList(game, 'hand', pid);
        if (!hand.length) { pl(game, pid).life -= spec.life; pl(game, pid).lostLifeThisTurn = true; st.said.push(`${game.playerName(pid)} lost ${spec.life}`); continue; }
        return { wait: { pid, kind: 'resolve', private: true, prompt: `${ctx.name} (${st.round + 1} of ${spec.times}): discard a card, or choose none and lose ${spec.life} life`, options: hand.map((u) => ({ value: u, label: game.cardName(game.objects.get(u)), card: game.objects.get(u).card })), min: 0, max: 1 } };
      }
    }
    delete r.onyx;
    return st.said.length ? st.said.join(', ') : spec.all ? 'each player discarded' : 'each opponent discarded';
  },
  // "Discard up to two cards, then draw that many cards." (Daretti, Jaya Ballard) { discardThenDraw: 2 }
  discardThenDraw(game, ctx, n) {
    const p = pl(game, ctx.controller);
    if (!p) return null;
    const hand = zoneList(game, 'hand', p.id);
    if (!ctx.answer) {
      if (!hand.length) return `${p.name} has no cards to discard`;
      return { wait: { pid: p.id, kind: 'resolve', private: true, prompt: `${ctx.name}: discard ${n > 20 ? 'any number of' : `up to ${n}`} cards, then draw that many`, options: hand.map((u) => ({ value: u, label: game.cardName(game.objects.get(u)), card: game.objects.get(u).card })), min: 0, max: Math.min(n, hand.length) } };
    }
    const picks = ctx.answer.filter((u) => hand.includes(u)).slice(0, n);
    for (const u of picks) { const c = game.objects.get(u).card; moveObject(game, game.objects.get(u), 'graveyard', { by: p.id, quiet: true }); record(game, { type: 'discard', pid: p.id, card: c }); }
    if (picks.length) record(game, { type: 'discards', pid: p.id, n: picks.length });
    drawCards(game, p.id, picks.length, { quiet: true });
    return `${p.name} discarded ${picks.length} and drew ${picks.length}`;
  },
  // Jace, Architect of Thought −2: "Reveal the top three cards of your library. An opponent separates those
  // cards into two piles. Put one pile into your hand and the other on the bottom of your library in any order."
  piles(game, ctx, n, eff) {
    const p = pl(game, ctx.controller);
    if (!p) return null;
    const r = game.objects.get(ctx.stackUid)?.resolving || {};
    const st = (r.piles ||= { top: zoneList(game, 'library', p.id).slice(0, n), split: null });
    const label = (u) => game.cardName(game.objects.get(u));
    const opp = game.players.find((x) => !x.lost && x.id !== p.id);
    if (!st.split) {
      if (!ctx.answer && opp && st.top.length) {
        game.emit('reveal', { pid: p.id, text: `${p.name} revealed ${st.top.map(label).join(', ')}.` }, { by: null, manual: false });
        return { wait: { pid: opp.id, kind: 'resolve', prompt: `${ctx.name}: separate ${p.name}'s cards into two piles — choose the cards for pile 1 (the rest are pile 2)`, options: st.top.map((u) => ({ value: u, label: label(u), card: game.objects.get(u).card })), min: 0, max: st.top.length } };
      }
      const one = (ctx.answer || []).filter((u) => st.top.includes(u));
      st.split = [one, st.top.filter((u) => !one.includes(u))];
      ctx = { ...ctx, answer: null };
    }
    if (!ctx.answer) {
      const name = (pile) => (pile.length ? pile.map(label).join(', ') : 'nothing');
      return { wait: { pid: p.id, kind: 'resolve', prompt: `${ctx.name}: put which pile into your hand? (the other goes ${eff?.rest === 'graveyard' ? 'into your graveyard' : 'on the bottom'})`, options: [{ value: '0', label: `Pile 1: ${name(st.split[0])}`, primary: true }, { value: '1', label: `Pile 2: ${name(st.split[1])}` }], min: 1, max: 1 } };
    }
    const k = ctx.answer[0] === '1' ? 1 : 0;
    const [take, rest] = [st.split[k], st.split[1 - k]];
    for (const u of take) moveObject(game, game.objects.get(u), 'hand', { by: null, quiet: true });
    delete r.piles;
    if (eff?.rest === 'graveyard') { for (const u of rest) moveObject(game, game.objects.get(u), 'graveyard', { by: null, quiet: true }); return `${p.name} put ${take.length} into their hand and ${rest.length} into their graveyard`; }
    const lib = zoneList(game, 'library', p.id);
    for (const u of rest) { lib.splice(lib.indexOf(u), 1); lib.push(u); }
    return `${p.name} put ${take.length} into their hand and ${rest.length} on the bottom`;
  },
  // "reveal cards from the top of your library until you reveal a creature card that shares a creature type
  // with it. Put that card into your hand and the rest on the bottom of your library in a random order." (Heirloom Blade)
  revealUntilShares(game, ctx) {
    const p = pl(game, ctx.controller);
    const snap = ctx.event?.snap;
    if (!p || !snap) return null;
    const subs = (line) => (String(line).split(/\s+[—-]\s+/)[1] || '').split(/\s+/).filter(Boolean);
    const want = subs(characteristics(game, snap).type);
    if (!want.length) return null;
    const lib = zoneList(game, 'library', p.id);
    const seen = [];
    let hit = null;
    for (const u of [...lib]) {
      const o = game.objects.get(u);
      const line = game.card(o.card)?.type || '';
      if (/\bCreature\b/.test(line) && (subs(line).some((t) => want.includes(t)) || /changeling/i.test((game.card(o.card)?.keywords || []).join(' ')))) { hit = o; break; }
      seen.push(u);
    }
    const names = [...seen.map((u) => game.cardName(game.objects.get(u))), ...(hit ? [game.cardName(hit)] : [])];
    if (names.length) game.emit('reveal', { pid: p.id, text: `${p.name} revealed ${names.join(', ')}.` }, { by: null, manual: false });
    if (hit) moveObject(game, hit, 'hand', { by: null, quiet: true });
    for (const u of shuffle(seen)) { lib.splice(lib.indexOf(u), 1); lib.push(u); }
    return hit ? `${p.name} put ${game.cardName(hit)} into their hand` : `${p.name} revealed no creature card sharing a type`;
  },
  // Jace, Architect of Thought −8: "For each player, search that player's library for a nonland card and
  // exile it, then that player shuffles. You may cast those cards without paying their mana costs."
  // The cards stay castable free this turn ({ searchEachExileFree: true }).
  searchEachExileFree(game, ctx) {
    const r = game.objects.get(ctx.stackUid)?.resolving || {};
    const st = (r.jace8 ||= { i: 0, said: [] });
    const pids = game.players.filter((x) => !x.lost).map((x) => x.id);
    const opts = (pid) => zoneList(game, 'library', pid).filter((u) => !/\bLand\b/.test(game.card(game.objects.get(u).card)?.type || ''));
    if (ctx.answer && st.i < pids.length) {
      const pid = pids[st.i];
      const u = ctx.answer.find((x) => opts(pid).includes(x));
      if (u) { const o = game.objects.get(u), { obj } = pid === ctx.controller ? foundMove(game, pid, o, 'exile', { by: null, quiet: true }) : moveObject(game, o, 'exile', { by: null, quiet: true }); if (obj) { obj.playableBy = { pid: ctx.controller, turn: game.turn?.number, free: true, castOnly: true }; st.said.push(game.cardName(obj)); } }
      shuffleLibrary(game, pid);
      st.i++;
    }
    for (; st.i < pids.length; st.i++) {
      const pid = pids[st.i];
      const o = opts(pid);
      if (!o.length) { shuffleLibrary(game, pid); continue; }
      return { wait: { pid: searcherOf(game, ctx.controller), kind: 'resolve', private: true, prompt: `${ctx.name}: search ${game.playerName(pid)}'s library for a nonland card to exile`, options: o.map((u) => ({ value: u, label: game.cardName(game.objects.get(u)), card: game.objects.get(u).card })), min: 0, max: 1 } };
    }
    delete r.jace8;
    return st.said.length ? `exiled ${st.said.join(', ')}; ${game.playerName(ctx.controller)} may cast them free this turn` : 'nothing exiled';
  },
}; }
