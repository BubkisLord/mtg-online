// Planeswalker effects added by Duet, batches 22 to 29.
// Merged into EFFECTS at the bottom of effects.js, like effects-pw-duet.js (split out of it on 25 Dec 2026).
import { who, EFFECTS, dealDamage } from './effects.js';
import { moveObject, drawCards, zoneList, setController, shuffleLibrary, searcherOf, foundMove } from './zones.js';
import { characteristics } from './layers.js';
import { putCounters } from './counters.js';
import { matches, manaValueOf } from './targets-filter.js';
import { castFaces } from './mana.js';
import { rand } from './util.js';
import { record, untapOne } from './triggers.js';
import { phaseOut } from './phasing.js';
import { playerOf } from './effects-pw-duet.js';

export function pwDuetEffects4() { return {

  // ---- Duet batch 22
  // Jared Carthalion −3: "For each of them, put a number of +1/+1 counters on it equal to the number of colors it is."
  countersByColors(game, ctx, _v, eff) {
    const out = [];
    for (const t of who(game, ctx, eff.to || 'target')) {
      const o = game.objects.get(t);
      if (!o || o.zone !== 'battlefield') continue;
      const n = new Set(characteristics(game, o).colors || []).size;
      if (n) putCounters(game, o, '+1/+1', n, ctx.controller);
      out.push(`${game.cardName(o)} got ${n} +1/+1 counter${n === 1 ? '' : 's'}`);
    }
    return out.join(', ') || null;
  },
  // Jared Carthalion −6: "Return target multicolored card from your graveyard to your hand. If that card was all
  // colors, draw a card and create two Treasure tokens." { jaredReturn: true }
  jaredReturn(game, ctx) {
    const o = game.objects.get(ctx.targets?.[0]);
    if (!o || o.zone !== 'graveyard') return 'the card is gone';
    const all = new Set(characteristics(game, o).colors || []).size >= 5;
    moveObject(game, o, 'hand', { by: null, quiet: true });
    if (!all) return `${game.cardName(o)} returned to hand`;
    drawCards(game, ctx.controller, 1, { by: ctx.controller });
    EFFECTS.createToken(game, ctx, { kind: 'Treasure', n: 2 }, {});
    return `${game.cardName(o)} returned to hand; it was all colors: drew a card and made two Treasures`;
  },
  // Liliana, the Necromancer −7 (second half): "Put up to two creature cards from graveyards onto the battlefield
  // under your control." { reanimateAnyTwo: 2 }
  reanimateAnyTwo(game, ctx, n) {
    const cards = (game.players || []).flatMap((x) => zoneList(game, 'graveyard', x.id)).filter((u) => /\bCreature\b/.test(String(game.card(game.objects.get(u).card)?.type || '')));
    if (!ctx.answer) {
      if (!cards.length) return 'no creature cards in graveyards';
      return { wait: { pid: ctx.controller, kind: 'resolve', prompt: `${ctx.name}: put up to ${n} creature cards from graveyards onto the battlefield under your control`, options: cards.map((u) => ({ value: u, label: game.cardName(game.objects.get(u)), card: game.objects.get(u).card })), min: 0, max: Math.min(n, cards.length) } };
    }
    const picks = [...new Set(ctx.answer.filter((u) => cards.includes(u)))].slice(0, n);
    const names = picks.map((u) => game.cardName(game.objects.get(u)));
    for (const u of picks) moveObject(game, game.objects.get(u), 'battlefield', { by: null, quiet: true, controller: ctx.controller });
    return picks.length ? `${game.playerName(ctx.controller)} put ${names.join(', ')} onto the battlefield` : 'nothing returned';
  },
  // Nicol Bolas, the Deceiver +3: "Each opponent loses 3 life unless that player sacrifices a nonland permanent of
  // their choice or discards a card." Each opponent in turn picks a nonland permanent, a card in hand, or 'lose'.
  bolasDeceiver(game, ctx, life) {
    const r = game.objects.get(ctx.stackUid)?.resolving || {};
    const st = (r.bolas ||= { i: 0, said: [] });
    const opps = (game.players || []).filter((x) => !x.lost && x.id !== ctx.controller).map((x) => x.id);
    const lose = (pid) => { const p = playerOf(game, pid); p.life -= life; p.lostLifeThisTurn = true; st.said.push(`${p.name} lost ${life} life`); };
    const perms = (pid) => game.zones.battlefield.filter((u) => { const o = game.objects.get(u); return o.controller === pid && !/\bLand\b/.test(String(characteristics(game, o).type || '')); });
    if (ctx.answer && st.i < opps.length) {
      const pid = opps[st.i];
      const a = ctx.answer[0];
      if (perms(pid).includes(a)) { const o = game.objects.get(a); st.said.push(`${game.playerName(pid)} sacrificed ${game.cardName(o)}`); moveObject(game, o, 'graveyard', { by: pid, quiet: true, sacrifice: true }); }
      else if (zoneList(game, 'hand', pid).includes(a)) { const o = game.objects.get(a); st.said.push(`${game.playerName(pid)} discarded ${game.cardName(o)}`); const c = o.card; moveObject(game, o, 'graveyard', { by: pid, quiet: true }); record(game, { type: 'discard', pid, card: c }); }
      else lose(pid);
      st.i++;
    }
    for (; st.i < opps.length; st.i++) {
      const pid = opps[st.i];
      const ps = perms(pid), hand = zoneList(game, 'hand', pid);
      if (!ps.length && !hand.length) { lose(pid); continue; }
      const opt = (u, verb) => ({ value: u, label: `${verb} ${game.cardName(game.objects.get(u))}`, card: game.objects.get(u).card });
      return { wait: { pid, kind: 'resolve', private: true, prompt: `${ctx.name}: sacrifice a nonland permanent, discard a card, or lose ${life} life`, options: [...ps.map((u) => opt(u, 'Sacrifice')), ...hand.map((u) => opt(u, 'Discard')), { value: 'lose', label: `Lose ${life} life` }], min: 1, max: 1 } };
    }
    delete r.bolas;
    return st.said.join(', ') || null;
  },
  // Nissa, Genesis Mage +2: "Untap up to two target creatures and up to two target lands." One target list of up to
  // four creatures and lands: at most two of each are untapped. { untapTwoAndTwo: true }
  untapTwoAndTwo(game, ctx) {
    let c = 0, l = 0;
    const out = [];
    for (const t of ctx.targets || []) {
      const o = game.objects.get(t);
      if (!o || o.zone !== 'battlefield') continue;
      const ch = characteristics(game, o);
      if (ch.creature && c < 2) c++;
      else if (/\bLand\b/.test(String(ch.type || '')) && l < 2) l++;
      else continue;
      untapOne(game, o);
      out.push(game.cardName(o));
    }
    return out.length ? `untapped ${out.join(', ')}` : null;
  },
  // Nissa, Nature's Artisan −4: "Reveal the top two cards of your library. Put all land cards from among them onto the
  // battlefield and the rest into your hand." { revealTwoLands: 2 }
  revealTwoLands(game, ctx, n) {
    const p = playerOf(game, ctx.controller);
    if (!p) return null;
    const top = zoneList(game, 'library', p.id).slice(0, n);
    if (!top.length) return `${p.name}'s library is empty`;
    const names = top.map((u) => game.cardName(game.objects.get(u)));
    for (const u of top) {
      const o = game.objects.get(u);
      const land = /\bLand\b/.test(String(game.card(o.card)?.type || ''));
      moveObject(game, o, land ? 'battlefield' : 'hand', { by: null, quiet: true, controller: p.id });
    }
    return `${p.name} revealed ${names.join(', ')}`;
  },

  // ---- Duet batch 23
  // Saheeli, the Gifted +1: "The next spell you cast this turn has affinity for artifacts." An end-of-turn emblem
  // with costLess 'perArtifact'; its youCast trigger drops it, so only the next spell is cheaper. { saheeliAffinity: true }
  saheeliAffinity(game, ctx) {
    const p = playerOf(game, ctx.controller);
    if (!p) return null;
    const tag = `affinity:${ctx.stackUid ?? ''}:${game.turn?.number ?? 0}`;
    EFFECTS.emblem(game, ctx, { text: 'The next spell you cast this turn has affinity for artifacts.', untilEot: true, tag,
      static: [{ costLess: 'perArtifact', anySpell: true }],
      triggers: [{ on: 'youCast', text: 'That spell was the one with affinity for artifacts.', do: [{ dropEmblem: tag }] }] }, {});
    return `${p.name}'s next spell this turn has affinity for artifacts`;
  },
  dropEmblem(game, ctx, tag) {
    const p = playerOf(game, ctx.controller);
    if (!p?.emblems?.some((e) => e.tag === tag)) return null;
    p.emblems = p.emblems.filter((e) => e.tag !== tag);
    return null;
  },

  // ---- Duet batch 24
  // Teferi, Timeless Voyager −8: "Each creature target opponent controls phases out. Until the end of your next turn,
  // they can't phase in." (o.phaseHold, read by phasing.js phaseIn and turns.js) { phaseOutHeld: true }
  phaseOutHeld(game, ctx) {
    const pid = (ctx.targets || []).find((t) => game.playerById(t));
    if (!pid) return null;
    const out = [];
    for (const o of game.zones.battlefield.map((u) => game.objects.get(u)).filter((x) => x.controller === pid && characteristics(game, x).creature)) {
      if (o.zone !== 'battlefield') continue; // gone with what it was attached to
      for (const x of phaseOut(game, o)) { x.phaseHold = { pid: ctx.controller }; if (x.uid === o.uid) out.push(game.cardName(o)); }
    }
    return out.length ? `${out.join(', ')} phased out until the end of ${game.playerName(ctx.controller)}'s next turn` : 'no creatures to phase out';
  },
  // Tezzeret, Master of Metal −8: "Gain control of all artifacts and creatures target opponent controls." { gainAllFrom: true }
  gainAllFrom(game, ctx) {
    const pid = (ctx.targets || []).find((t) => game.playerById(t));
    if (!pid) return null;
    const out = [];
    for (const o of game.zones.battlefield.map((u) => game.objects.get(u)).filter((x) => x.controller === pid && (characteristics(game, x).creature || /\bArtifact\b/.test(characteristics(game, x).type)))) {
      if (setController(game, o, ctx.controller)) out.push(game.cardName(o));
    }
    return out.length ? `${game.playerName(ctx.controller)} gained control of ${out.join(', ')}` : null;
  },
  // "For each opponent, return up to one target … that player controls to its owner's hand." (The Theorist, Vronos):
  // up to one per controller is returned. { bouncePerOpponent: true }
  bouncePerOpponent(game, ctx) {
    const seen = new Set(), out = [];
    for (const t of ctx.targets || []) {
      const o = game.objects.get(t);
      if (!o || o.zone !== 'battlefield' || o.controller === ctx.controller || seen.has(o.controller)) continue;
      seen.add(o.controller);
      const name = game.cardName(o);
      moveObject(game, o, 'hand', { by: null, quiet: true });
      out.push(name);
    }
    return out.length ? `returned ${out.join(', ')} to ${out.length === 1 ? "its owner's hand" : "their owners' hands"}` : null;
  },
  // Tezzeret, Cruel Captain 0: "Untap target artifact or creature. If it's an artifact creature, put a +1/+1 counter on
  // it." { untapArtifactCounter: true }
  untapArtifactCounter(game, ctx) {
    const o = game.objects.get(ctx.targets?.[0]);
    if (!o || o.zone !== 'battlefield') return null;
    untapOne(game, o);
    const c = characteristics(game, o);
    const both = c.creature && /\bArtifact\b/.test(c.type);
    if (both) putCounters(game, o, '+1/+1', 1, ctx.controller);
    return `untapped ${game.cardName(o)}${both ? ' and put a +1/+1 counter on it' : ''}`;
  },
  // Tezzeret, Cruel Captain's emblem: "put three +1/+1 counters on target artifact you control. If it's not a creature,
  // it becomes a 0/0 Robot artifact creature." { robotCounters: 3 }
  robotCounters(game, ctx, n) {
    const o = game.objects.get(ctx.targets?.[0]);
    if (!o || o.zone !== 'battlefield') return null;
    putCounters(game, o, '+1/+1', n, ctx.controller);
    const made = !characteristics(game, o).creature;
    if (made) o.animated = { artifact: true, pt: [0, 0], types: ['Robot'] };
    return `${game.cardName(o)} got ${n} +1/+1 counters${made ? ' and became a 0/0 Robot artifact creature' : ''}`;
  },
  // Vronos, Masked Inquisitor +1: "Up to two other target planeswalkers you control phase out at the beginning of the
  // next end step." { phaseOutAtEnd: true }
  phaseOutAtEnd(game, ctx) {
    const ts = (ctx.targets || []).filter((t) => game.objects.get(t)?.zone === 'battlefield');
    if (!ts.length) return null;
    (game.delayed ||= []).push({ step: 'end', afterTurn: -1, controller: ctx.controller, card: null, do: [{ phaseOutUids: ts }], text: `${ctx.name}: ${ts.map((t) => game.cardName(game.objects.get(t))).join(' and ')} phase out` });
    return `${ts.map((t) => game.cardName(game.objects.get(t))).join(' and ')} will phase out at the beginning of the next end step`;
  },
  phaseOutUids(game, ctx, uids) {
    const out = [];
    for (const u of uids) { const o = game.objects.get(u); if (o?.zone === 'battlefield' && phaseOut(game, o).length) out.push(game.cardName(o)); }
    return out.length ? `${out.join(', ')} phased out` : null;
  },
  // Vronos, Masked Inquisitor −7: "Target artifact you control becomes a 9/9 Construct artifact creature and gains
  // vigilance, indestructible, and 'This creature can't be blocked.'" (for good) { becomeConstruct: [9, 9] }
  becomeConstruct(game, ctx, pt) {
    const o = game.objects.get(ctx.targets?.[0]);
    if (!o || o.zone !== 'battlefield') return null;
    o.animated = { artifact: true, pt: [...pt], types: ['Construct'], keywords: ['vigilance', 'indestructible', 'unblockable'] };
    return `${game.cardName(o)} is a ${pt.join('/')} Construct artifact creature with vigilance, indestructible and can't be blocked`;
  },
  // "Partner with Rowan Kenrith" (Will Kenrith): "When this enters, target player may search their library for a card
  // named Rowan Kenrith, reveal it, put it into their hand, then shuffle." { partnerFetch: 'Rowan Kenrith' }
  partnerFetch(game, ctx, name) {
    const pid = (ctx.targets || []).find((t) => game.playerById(t)) ?? ctx.controller;
    const p = playerOf(game, pid);
    if (!p) return null;
    const lib = zoneList(game, 'library', p.id).filter((u) => game.cardName(game.objects.get(u)) === name);
    if (!ctx.answer) return { wait: { pid: searcherOf(game, p.id), kind: 'resolve', prompt: `${ctx.name}: search your library for ${name}?`, options: [...(lib.length ? [{ value: lib[0], label: `Put ${name} into your hand`, card: game.objects.get(lib[0]).card }] : []), { value: 'no', label: lib.length ? "Don't" : `No ${name} in your library: shuffle` }], min: 1, max: 1 } };
    const u = [].concat(ctx.answer).find((v) => lib.includes(v));
    const taken = u && foundMove(game, p.id, game.objects.get(u), 'hand', { by: p.id, quiet: true }).taken;
    shuffleLibrary(game, p.id);
    return taken ? `${p.name} found ${name}, and it was exiled` : u ? `${p.name} revealed ${name} and put it into their hand` : `${p.name} didn't take ${name}`;
  },


  // ---- Duet batch 25
  // Garruk the Slayer −10: "Destroy target creature. Put loyalty counters on Garruk the Slayer equal to that creature's
  // toughness." (its toughness as it last existed) { destroyGainLoyalty: true }
  destroyGainLoyalty(game, ctx) {
    const o = game.objects.get(ctx.targets?.[0]);
    if (!o || o.zone !== 'battlefield') return null;
    const n = Math.max(0, characteristics(game, o).toughness || 0);
    const out = EFFECTS.destroy(game, ctx, true, { to: 'target' });
    const self = game.objects.get(ctx.source);
    if (self?.zone === 'battlefield' && n) putCounters(game, self, 'loyalty', n, ctx.controller);
    return [out, n && self?.zone === 'battlefield' ? `${game.cardName(self)} got ${n} loyalty counters` : null].filter(Boolean).join(', ') || null;
  },
  // Ugin, Eye of the Storms −11: "Search your library for any number of colorless nonland cards, exile them, then shuffle.
  // Until end of turn, you may cast those cards without paying their mana costs." { exileColorlessFree: true }
  exileColorlessFree(game, ctx) {
    const p = playerOf(game, ctx.controller);
    if (!p) return null;
    const lib = zoneList(game, 'library', p.id).filter((u) => { const c = game.card(game.objects.get(u).card); return c && !/\bLand\b/.test(c.type || '') && !(c.colors || []).length; });
    if (ctx.answer == null && lib.length) return { wait: { pid: searcherOf(game, p.id), kind: 'resolve', private: true, prompt: `${ctx.name}: exile any number of colorless nonland cards to cast free this turn`, options: lib.map((u) => ({ value: u, label: game.cardName(game.objects.get(u)), card: game.objects.get(u).card })), min: 0, max: lib.length } };
    const picked = [].concat(ctx.answer ?? []).filter((u) => lib.includes(u));
    const names = [];
    for (const u of picked) {
      const o = game.objects.get(u);
      const { obj } = foundMove(game, p.id, o, 'exile', { by: null, quiet: true });
      if (obj) { names.push(game.cardName(o)); obj.playableBy = { pid: p.id, turn: game.turn?.number, free: true, castOnly: true }; }
    }
    shuffleLibrary(game, p.id);
    return names.length ? `${p.name} exiled ${names.join(', ')} and may cast them free this turn` : `${p.name} exiled nothing`;
  },
  // Tezzeret, Cruel Machinist −7: "Put any number of cards from your hand onto the battlefield face down. They're 5/5
  // artifact creatures." (o.faceDownAs, read by layers.js) { handFaceDown: [5, 5] }
  handFaceDown(game, ctx, pt) {
    const p = playerOf(game, ctx.controller);
    if (!p) return null;
    const hand = zoneList(game, 'hand', p.id).slice();
    if (ctx.answer == null && hand.length) return { wait: { pid: p.id, kind: 'resolve', private: true, prompt: `${ctx.name}: put any number of cards from your hand onto the battlefield face down as ${pt.join('/')} artifact creatures`, options: hand.map((u) => ({ value: u, label: game.cardName(game.objects.get(u)), card: game.objects.get(u).card })), min: 0, max: hand.length } };
    const picked = [].concat(ctx.answer ?? []).filter((u) => hand.includes(u));
    for (const u of picked) {
      const { obj } = moveObject(game, game.objects.get(u), 'battlefield', { by: null, quiet: true, faceDown: true, controller: p.id });
      if (obj) obj.faceDownAs = { type: 'Artifact Creature', pt: [...pt] };
    }
    return `${p.name} put ${picked.length} card${picked.length === 1 ? '' : 's'} onto the battlefield face down as ${pt.join('/')} artifact creatures`;
  },
  // Minsc & Boo −2: "Sacrifice a creature. When you do, Minsc & Boo deals X damage to any target, where X is that
  // creature's power. If the sacrificed creature was a Hamster, draw X cards." (the target is chosen with the ability)
  // { flingHamster: true }
  flingHamster(game, ctx) {
    const p = playerOf(game, ctx.controller);
    if (!p) return null;
    const mine = game.zones.battlefield.filter((u) => { const o = game.objects.get(u); return o.controller === p.id && characteristics(game, o).creature; });
    if (!mine.length) return `${p.name} has no creature to sacrifice`;
    if (ctx.answer == null) return { wait: { pid: p.id, kind: 'resolve', prompt: `${ctx.name}: sacrifice a creature`, options: mine.map((u) => ({ value: u, label: game.cardName(game.objects.get(u)), card: game.objects.get(u).card })), min: 1, max: 1 } };
    const u = [].concat(ctx.answer).find((v) => mine.includes(v)) ?? mine[0];
    const o = game.objects.get(u);
    const c = characteristics(game, o);
    const x = Math.max(0, c.power || 0), hamster = /\bHamster\b/.test(c.type || ''), name = game.cardName(o);
    moveObject(game, o, 'graveyard', { by: p.id, quiet: true, sacrifice: true });
    const src = game.objects.get(ctx.source);
    const t = ctx.targets?.[0];
    const out = [`${p.name} sacrificed ${name}`];
    if (t != null && x > 0) out.push(dealDamage(game, src?.zone === 'battlefield' ? src : null, t, x, ctx));
    if (hamster && x > 0) { drawCards(game, p.id, x, { by: null }); out.push(`${p.name} drew ${x}`); }
    return out.filter(Boolean).join(', ');
  },
  // Dakkon, Shadow Slayer −6: "You may put an artifact card from your hand or graveyard onto the battlefield."
  // { artifactFromHandOrYard: true }
  artifactFromHandOrYard(game, ctx, v) {
    const p = playerOf(game, ctx.controller);
    if (!p) return null;
    const word = typeof v === 'string' ? v : 'Artifact'; // 'Equipment': Nahiri, the Lithomancer −2
    const art = (u) => new RegExp(`\\b${word}\\b`).test(game.card(game.objects.get(u)?.card)?.type || '');
    const list = [...zoneList(game, 'hand', p.id), ...zoneList(game, 'graveyard', p.id)].filter(art);
    if (!list.length) return `${p.name} has no ${word.toLowerCase()} card in hand or graveyard`;
    if (ctx.answer == null) return { wait: { pid: p.id, kind: 'resolve', prompt: `${ctx.name}: put ${/^[AEIOU]/.test(word) ? 'an' : 'a'} ${word.toLowerCase()} card from your hand or graveyard onto the battlefield?`, options: [...list.map((u) => ({ value: u, label: `${game.cardName(game.objects.get(u))} (${game.objects.get(u).zone})`, card: game.objects.get(u).card })), { value: 'none', label: "Don't" }], min: 1, max: 1 } };
    const u = [].concat(ctx.answer).find((v) => list.includes(v));
    if (!u) return `${p.name} put nothing onto the battlefield`;
    const name = game.cardName(game.objects.get(u));
    moveObject(game, game.objects.get(u), 'battlefield', { by: p.id, quiet: true, controller: p.id });
    return `${p.name} put ${name} onto the battlefield`;
  },

  // ---- Duet batch 26
  // Arzakon −7: "Each player shuffles their hand and graveyard into their library, then draws seven cards."
  // { everyoneReshufflesDraws: 7 }
  everyoneReshufflesDraws(game, ctx, n) {
    const ps = game.players.filter((x) => !x.lost);
    for (const p of ps) {
      for (const z of ['hand', 'graveyard']) for (const u of [...zoneList(game, z, p.id)]) moveObject(game, game.objects.get(u), 'library', { by: null, quiet: true });
      shuffleLibrary(game, p.id);
    }
    for (const p of ps) drawCards(game, p.id, n, { by: null });
    return `each player shuffled their hand and graveyard into their library and drew ${n}`;
  },
  // Greensleeves −3: "Mill three cards. Put all permanent cards from among them into your hand." { millPermanentsToHand: 3 }
  millPermanentsToHand(game, ctx, n) {
    const p = playerOf(game, ctx.controller);
    if (!p) return null;
    const top = zoneList(game, 'library', p.id).slice(0, n);
    const milled = top.map((u) => moveObject(game, game.objects.get(u), 'graveyard', { by: null, quiet: true }).obj).filter(Boolean);
    const perm = milled.filter((o) => castFaces(game.card(o.card)).some((f) => /\b(?:Artifact|Creature|Enchantment|Land|Planeswalker|Battle)\b/.test(f.type || '')) || /\bLand\b/.test(game.card(o.card)?.type || ''));
    const names = perm.map((o) => game.cardName(o));
    for (const o of perm) moveObject(game, o, 'hand', { by: null, quiet: true });
    return `${p.name} milled ${milled.length}${names.length ? ` and put ${names.join(', ')} into their hand` : ''}`;
  },
  // Lord of the Pit's upkeep: "sacrifice another creature. If you can't, this deals 7 damage to you." (after a
  // sacrificeEach) { damageIfNoSacrifice: 7 }
  damageIfNoSacrifice(game, ctx, n) {
    if ((game.objects.get(ctx.stackUid)?.sacrificedBy || []).includes(ctx.controller)) return null;
    const src = game.objects.get(ctx.source);
    return dealDamage(game, src?.zone === 'battlefield' ? src : null, ctx.controller, n, ctx);
  },
  // Sifa Grent −6: "Each opponent exiles the top two cards of their library. Until end of turn, you may play those
  // cards without paying their mana costs." { exileTopOpponentsFree: 2 }
  exileTopOpponentsFree(game, ctx, n) {
    const names = [];
    for (const q of game.players.filter((x) => !x.lost && x.id !== ctx.controller)) {
      for (const u of zoneList(game, 'library', q.id).slice(0, n)) {
        const o = game.objects.get(u);
        names.push(game.cardName(o));
        const { obj } = moveObject(game, o, 'exile', { by: null, quiet: true });
        if (obj) obj.playableBy = { pid: ctx.controller, turn: game.turn?.number, free: true };
      }
    }
    return names.length ? `exiled ${names.join(', ')}; ${game.playerName(ctx.controller)} may play them free this turn` : null;
  },

  // ---- Duet batch 27
  // A Note token leaving: "put two loyalty counters on a Huatli planeswalker you control" (one of yours, chosen)
  // { loyaltyOnOne: { filter, n } }
  loyaltyOnOne(game, ctx, spec) {
    const list = game.zones.battlefield.filter((u) => { const o = game.objects.get(u); return o.controller === ctx.controller && matches(game, spec.filter, o, { controller: ctx.controller }); });
    if (!list.length) return null;
    if (list.length > 1 && ctx.answer == null) return { wait: { pid: ctx.controller, kind: 'resolve', prompt: `${ctx.name}: which one gets ${spec.n} loyalty counters?`, options: list.map((u) => ({ value: u, label: game.cardName(game.objects.get(u)), card: game.objects.get(u).card })), min: 1, max: 1 } };
    const u = list.length === 1 ? list[0] : [].concat(ctx.answer).find((v) => list.includes(v)) ?? list[0];
    const o = game.objects.get(u);
    putCounters(game, o, 'loyalty', spec.n, ctx.controller);
    return `${game.cardName(o)} got ${spec.n} loyalty counters`;
  },
  // Inzerva, Master of Insights −2: "Look at the top two cards of each other player's library, then put any number of
  // them on the bottom of that library and the rest on top in any order." (the ones left keep their order)
  // { topTwoEachOtherPlayer: 2 }
  topTwoEachOtherPlayer(game, ctx, n) {
    const r = game.objects.get(ctx.stackUid)?.resolving || {};
    const st = (r.inzerva ||= { i: 0, said: [] });
    const others = game.players.filter((x) => !x.lost && x.id !== ctx.controller).map((x) => x.id);
    if (ctx.answer != null && st.i < others.length) {
      const pid = others[st.i], lib = zoneList(game, 'library', pid);
      const down = [].concat(ctx.answer).filter((u) => lib.slice(0, n).includes(u));
      for (const u of down) { lib.splice(lib.indexOf(u), 1); lib.push(u); }
      st.said.push(`${down.length} of ${game.playerName(pid)}'s to the bottom`);
      st.i++;
    }
    for (; st.i < others.length; st.i++) {
      const pid = others[st.i], top = zoneList(game, 'library', pid).slice(0, n);
      if (!top.length) continue;
      return { wait: { pid: ctx.controller, kind: 'resolve', private: true, prompt: `${ctx.name}: the top of ${game.playerName(pid)}'s library. Choose any to put on the bottom.`, options: top.map((u) => ({ value: u, label: game.cardName(game.objects.get(u)), card: game.objects.get(u).card })), min: 0, max: top.length } };
    }
    delete r.inzerva;
    return st.said.length ? `${game.playerName(ctx.controller)} put ${st.said.join(', ')}` : null;
  },
  // Inzerva's emblem: "Whenever an opponent draws a card, this emblem deals 1 damage to them." { pingDrawer: 1 }
  pingDrawer(game, ctx, n) {
    const pid = ctx.event?.player ?? ctx.event?.pid;
    if (!pid || !game.playerById(pid)) return null;
    return dealDamage(game, null, pid, n, ctx);
  },
  // Elminster: "Whenever you scry, the next instant or sorcery spell you cast this turn costs {X} less to cast, where X is
  // the number of cards looked at while scrying this way." { scryDiscount: true }
  scryDiscount(game, ctx) {
    const n = ctx.event?.n || 0;
    if (!n) return null;
    const tag = `scry:${ctx.stackUid ?? ''}:${game.turn?.number ?? 0}`;
    EFFECTS.emblem(game, ctx, { text: `The next instant or sorcery spell you cast this turn costs {${n}} less to cast.`, untilEot: true, tag,
      static: [{ costLess: n, spells: 'Instant|Sorcery' }],
      triggers: [{ on: 'youCastSpell', spell: 'spell.instantOrSorcery', text: 'That spell was the cheaper one.', do: [{ dropEmblem: tag }] }] }, {});
    return `${game.playerName(ctx.controller)}'s next instant or sorcery this turn costs {${n}} less`;
  },
  // Elminster −3: "Exile the top card of your library. Create a number of 1/1 blue Faerie Dragon creature tokens with
  // flying equal to that card's mana value." { exileTopFaerieDragons: true }
  exileTopFaerieDragons(game, ctx) {
    const top = zoneList(game, 'library', ctx.controller)[0];
    if (!top) return null;
    const o = game.objects.get(top);
    const name = game.cardName(o), mv = manaValueOf(game, o) || 0;
    moveObject(game, o, 'exile', { by: null, quiet: true });
    const made = mv ? EFFECTS.createToken(game, ctx, { name: 'Faerie Dragon', pt: [1, 1], colors: ['U'], types: 'Token Creature — Faerie Dragon', keywords: ['flying'], text: 'Flying', n: mv }, {}) : null;
    return `exiled ${name} (mana value ${mv})${made ? `; ${made}` : ''}`;
  },
  // Mr. Monopoly −2, Heist!: "Exile the top two cards of target opponent's library. Until end of turn, you may play
  // those cards, and mana of any type can be spent to cast them." { heist: 2 }
  heist(game, ctx, n) {
    const pid = (ctx.targets || []).find((t) => game.playerById(t));
    if (!pid) return null;
    const names = [];
    for (const u of zoneList(game, 'library', pid).slice(0, n)) {
      const o = game.objects.get(u);
      names.push(game.cardName(o));
      const { obj } = moveObject(game, o, 'exile', { by: null, quiet: true });
      if (obj) obj.playableBy = { pid: ctx.controller, turn: game.turn?.number, anyMana: true };
    }
    return names.length ? `exiled ${names.join(', ')}; ${game.playerName(ctx.controller)} may play them this turn` : null;
  },
  // Tasha, Unholy Archmage +1: "Until your next turn, whenever a creature attacks you or Tasha, put a -1/-1 counter on
  // that creature." (an until-your-next-turn emblem whose trigger knows Tasha) { tashaWatch: true }
  tashaWatch(game, ctx) {
    const text = 'Until your next turn, whenever a creature attacks you or Tasha, put a -1/-1 counter on that creature.';
    EFFECTS.emblem(game, ctx, { text, untilYourTurn: true, triggers: [{ on: 'creatureAttacksYouOrPw', pw: ctx.source, text: 'Put a -1/-1 counter on that creature.', do: [{ addCounter: { n: 1, kind: '-1/-1' }, to: 'eventObject' }] }] }, {});
    return `until ${game.playerName(ctx.controller)}'s next turn, creatures attacking them or Tasha get a -1/-1 counter`;
  },
  // Tasha −2: "Target opponent puts a creature card of their choice from their graveyard onto the battlefield under
  // your control. That creature gains ward {2}." { theirCreatureToMe: true }
  theirCreatureToMe(game, ctx) {
    const pid = (ctx.targets || []).find((t) => game.playerById(t));
    if (!pid) return null;
    const list = zoneList(game, 'graveyard', pid).filter((u) => /\bCreature\b/.test(game.card(game.objects.get(u).card)?.type || ''));
    if (!list.length) return `${game.playerName(pid)} has no creature card in their graveyard`;
    if (ctx.answer == null) return { wait: { pid, kind: 'resolve', prompt: `${ctx.name}: choose a creature card from your graveyard to put onto the battlefield under ${game.playerName(ctx.controller)}'s control`, options: list.map((u) => ({ value: u, label: game.cardName(game.objects.get(u)), card: game.objects.get(u).card })), min: 1, max: 1 } };
    const u = [].concat(ctx.answer).find((v) => list.includes(v)) ?? list[0];
    const name = game.cardName(game.objects.get(u));
    const { obj } = moveObject(game, game.objects.get(u), 'battlefield', { by: null, quiet: true, controller: ctx.controller });
    if (obj) obj.keywordsKept = [...(obj.keywordsKept || []), 'ward {2}'];
    return `${name} entered under ${game.playerName(ctx.controller)}'s control with ward {2}`;
  },
  // Tasha −6: "Target opponent reveals cards from the top of their library until they reveal three creature cards. Put
  // those cards onto the battlefield under your control. That player puts the rest into their graveyard."
  // { revealThreeCreatures: 3 }
  revealThreeCreatures(game, ctx, n) {
    const pid = (ctx.targets || []).find((t) => game.playerById(t));
    if (!pid) return null;
    const lib = zoneList(game, 'library', pid);
    const got = [], rest = [];
    for (const u of [...lib]) {
      if (got.length >= n) break;
      (/\bCreature\b/.test(game.card(game.objects.get(u).card)?.type || '') ? got : rest).push(u);
    }
    const names = got.map((u) => game.cardName(game.objects.get(u)));
    game.emit('reveal', { pid, text: `${game.playerName(pid)} revealed ${[...got, ...rest].map((u) => game.cardName(game.objects.get(u))).join(', ') || 'nothing'}.` }, { by: null, manual: false });
    for (const u of got) moveObject(game, game.objects.get(u), 'battlefield', { by: null, quiet: true, controller: ctx.controller });
    for (const u of rest) moveObject(game, game.objects.get(u), 'graveyard', { by: null, quiet: true });
    return `${game.playerName(ctx.controller)} put ${names.join(', ') || 'nothing'} onto the battlefield; ${rest.length} went to the graveyard`;
  },

  // ---- Duet batch 28
  // Ajani, Nacatl Avenger −4: "Each opponent chooses an artifact, a creature, an enchantment, and a planeswalker from
  // among the nonland permanents they control, then sacrifices the rest." { keepOneOfEachType: true }
  keepOneOfEachType(game, ctx) {
    const TYPES = ['Artifact', 'Creature', 'Enchantment', 'Planeswalker'];
    const r = game.objects.get(ctx.stackUid)?.resolving || (ctx.resolving ||= {});
    const st = (r.keepTypes ||= { i: 0, k: 0, kept: [], said: [] });
    const opps = game.players.filter((x) => !x.lost && x.id !== ctx.controller).map((x) => x.id);
    const nonland = (pid) => game.zones.battlefield.filter((u) => { const o = game.objects.get(u); return o.controller === pid && !/\bLand\b/.test(characteristics(game, o).type || ''); });
    const finish = (pid) => {
      for (const u of nonland(pid).filter((v) => !st.kept.includes(v))) { const o = game.objects.get(u); st.said.push(`${game.playerName(pid)} sacrificed ${game.cardName(o)}`); moveObject(game, o, 'graveyard', { by: pid, quiet: true, sacrifice: true }); }
      st.i++; st.k = 0;
    };
    if (ctx.answer != null && st.i < opps.length) { const v = [].concat(ctx.answer)[0]; if (nonland(opps[st.i]).includes(v)) st.kept.push(v); st.k++; }
    while (st.i < opps.length) {
      const pid = opps[st.i];
      if (st.k >= TYPES.length) { finish(pid); continue; }
      const t = TYPES[st.k];
      const list = nonland(pid).filter((u) => !st.kept.includes(u) && new RegExp(`\\b${t}\\b`).test(characteristics(game, game.objects.get(u)).type || ''));
      if (!list.length) { st.k++; continue; }
      return { wait: { pid, kind: 'resolve', prompt: `${ctx.name}: choose ${/^[AEIOU]/.test(t) ? 'an' : 'a'} ${t.toLowerCase()} to keep (the nonland permanents you don't keep are sacrificed)`, options: list.map((u) => ({ value: u, label: game.cardName(game.objects.get(u)), card: game.objects.get(u).card })), min: 1, max: 1 } };
    }
    delete r.keepTypes;
    return st.said.join(', ') || 'nothing was sacrificed';
  },
  // Tamiyo, Seasoned Scholar −3: "Return target instant or sorcery card from your graveyard to your hand. If it's a green
  // card, add one mana of any color." { toHandGreenMana: true }
  toHandGreenMana(game, ctx) {
    const o = game.objects.get(ctx.targets?.[0]);
    if (!o || o.zone !== 'graveyard') return null;
    const name = game.cardName(o), green = (game.card(o.card)?.colors || []).includes('G');
    moveObject(game, o, 'hand', { by: null, quiet: true });
    if (green) return EFFECTS.addManaCombo(game, ctx, { n: 1 }, {}) ?? `returned ${name}`;
    return `returned ${name} to hand`;
  },
  // Tamiyo −7: "Draw cards equal to half the number of cards in your library, rounded up." { drawHalfLibrary: true }
  drawHalfLibrary(game, ctx) {
    const n = Math.ceil(zoneList(game, 'library', ctx.controller).length / 2);
    if (n) drawCards(game, ctx.controller, n, { by: null });
    return `${game.playerName(ctx.controller)} drew ${n}`;
  },
  // Ral, Monsoon Mage: "flip a coin. If you lose the flip, Ral deals 1 damage to you. If you win the flip, you may exile
  // Ral. If you do, return him to the battlefield transformed under his owner's control." { ralFlip: true }
  ralFlip(game, ctx) {
    const r = game.objects.get(ctx.stackUid)?.resolving || (ctx.resolving ||= {});
    if (r.flip == null) {
      r.flip = rand() < 0.5 ? 'win' : 'lose';
      game.emit('coin', { pid: ctx.controller, text: `${game.playerName(ctx.controller)} flipped a coin for ${ctx.name}: ${r.flip === 'win' ? 'won' : 'lost'}.` }, { by: null, manual: false });
      if (r.flip === 'lose') { const src = game.objects.get(ctx.source); return dealDamage(game, src?.zone === 'battlefield' ? src : null, ctx.controller, 1, ctx); }
      if (game.objects.get(ctx.source)?.zone !== 'battlefield') return 'won the flip';
      return { wait: { pid: ctx.controller, kind: 'resolve', prompt: `${ctx.name}: you won the flip. Exile Ral and return him transformed?`, options: [{ value: 'yes', label: 'Transform' }, { value: 'no', label: "Don't" }], min: 1, max: 1 } };
    }
    if (r.flip === 'lose') return null;
    return [].concat(ctx.answer)[0] === 'yes' ? EFFECTS.exileReturnTransformed(game, ctx, true, {}) : 'won the flip; Ral stays';
  },
  // Ral, Leyline Prodigy −8: "Exile the top eight cards of your library. You may cast instant and sorcery spells from
  // among them this turn without paying their mana costs." { exileTopCastSpellsFree: 8 }
  exileTopCastSpellsFree(game, ctx, n) {
    const names = [];
    for (const u of zoneList(game, 'library', ctx.controller).slice(0, n)) {
      const o = game.objects.get(u);
      const spell = /\b(?:Instant|Sorcery)\b/.test(game.card(o.card)?.type || '');
      names.push(game.cardName(o));
      const { obj } = moveObject(game, o, 'exile', { by: null, quiet: true });
      if (obj && spell) obj.playableBy = { pid: ctx.controller, turn: game.turn?.number, free: true, castOnly: true };
    }
    return names.length ? `exiled ${names.join(', ')}` : null;
  },
  // Chandra, Flameshaper +2: "Exile the top three cards of your library. Choose one. You may play that card this turn."
  // { exileThreePlayOne: 3 }
  exileThreePlayOne(game, ctx, n) {
    const r = game.objects.get(ctx.stackUid)?.resolving || (ctx.resolving ||= {});
    if (!r.chandra) {
      r.chandra = [];
      for (const u of zoneList(game, 'library', ctx.controller).slice(0, n)) { const { obj } = moveObject(game, game.objects.get(u), 'exile', { by: null, quiet: true }); if (obj) r.chandra.push(obj.uid); }
      if (r.chandra.length > 1) return { wait: { pid: ctx.controller, kind: 'resolve', prompt: `${ctx.name}: choose one to play this turn`, options: r.chandra.map((u) => ({ value: u, label: game.cardName(game.objects.get(u)), card: game.objects.get(u).card })), min: 1, max: 1 } };
    }
    const u = r.chandra.length === 1 ? r.chandra[0] : [].concat(ctx.answer ?? []).find((v) => r.chandra.includes(v));
    const o = u && game.objects.get(u);
    if (o?.zone === 'exile') o.playableBy = { pid: ctx.controller, turn: game.turn?.number };
    return o ? `${game.playerName(ctx.controller)} may play ${game.cardName(o)} this turn` : null;
  },

  // ---- Duet batch 29
  // "Each opponent loses N life. You gain life equal to the life lost this way." (Ob Nixilis of the Black Oath +2)
  // { drainEachOpponent: 1 }
  drainEachOpponent(game, ctx, n) {
    const opps = game.players.filter((x) => !x.lost && x.id !== ctx.controller);
    for (const q of opps) { q.life -= n; q.lostLifeThisTurn = true; }
    const total = opps.length * n;
    const gained = total ? EFFECTS.gainLife(game, ctx, total, {}) : null;
    return [`each opponent lost ${n} life`, gained].filter(Boolean).join(', ');
  },
  // Ral Zarek, Guest Lecturer −7: "Flip five coins. Target opponent skips their next X turns, where X is the number of
  // coins that came up heads." (p.skipTurns, read by turns.js passTurn) { flipSkipTurns: 5 }
  flipSkipTurns(game, ctx, n) {
    const pid = (ctx.targets || []).find((t) => game.playerById(t));
    if (!pid) return null;
    const flips = Array.from({ length: n }, () => (rand() < 0.5 ? 'heads' : 'tails'));
    const heads = flips.filter((f) => f === 'heads').length;
    game.emit('coin', { pid: ctx.controller, text: `${game.playerName(ctx.controller)} flipped ${n} coins for ${ctx.name}: ${flips.join(', ')}.` }, { by: null, manual: false });
    const p = game.playerById(pid);
    if (heads) p.skipTurns = (p.skipTurns || 0) + heads;
    return `${game.playerName(pid)} skips their next ${heads} turn${heads === 1 ? '' : 's'}`;
  },
  // Vraska, Scheming Gorgon −10: "Until end of turn, creatures you control gain deathtouch and 'Whenever this creature
  // deals damage to an opponent, that player loses the game.'" (o.temp.hitLoses, read by triggers.js) { vraskaDoom: true }
  vraskaDoom(game, ctx) {
    const list = game.zones.battlefield.map((u) => game.objects.get(u)).filter((o) => o.controller === ctx.controller && characteristics(game, o).creature);
    for (const o of list) { o.temp.keywords = [...new Set([...(o.temp.keywords || []), 'deathtouch'])]; o.temp.hitLoses = true; }
    return list.length ? `${list.map((o) => game.cardName(o)).join(', ')} gained deathtouch and “whenever this creature deals damage to an opponent, that player loses the game”` : null;
  },
}; }
