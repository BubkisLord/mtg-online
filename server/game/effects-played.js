// What the cards of cards/scripts-played.js need beyond the usual effects (30 Dec 2026).
import { putCounters } from './counters.js';
import { moveObject, zoneList, shuffleLibrary, drawCards, millCards } from './zones.js';
import { characteristics, allStatics, hasKeyword, isCreature, ringBearerOf } from './layers.js';
import { matches, manaValueOf } from './targets-filter.js';
import { shuffle } from './util.js';
import { record } from './triggers.js';
import { cardCopyTokens } from './effects-decks.js';
import { EFFECTS, eachPlayerPicks, markPaid } from './effects.js';

const at = (game, u) => { const o = game.objects.get(u); return o?.zone === 'battlefield' ? o : null; };
const opt = (game, u) => ({ value: u, label: game.cardName(game.objects.get(u)), card: game.objects.get(u).card });
const wait = (pid, prompt, options, min, max, priv = false) => ({ wait: { pid, kind: 'resolve', private: priv, prompt, options, min, max } });
const answer = (ctx) => [].concat(ctx.answer ?? []);
const field = (game) => game.zones.battlefield.map((u) => game.objects.get(u));
const typeOf = (game, o) => { const c = game.card(o?.card); return String((c?.faces?.length > 1 && c.layout !== 'split' ? c.faces[0].type : c?.type) || ''); };
const is = (game, u, t) => new RegExp(`\\b${t}\\b`).test(typeOf(game, game.objects.get(u)));
const colorsOf = (game, u) => { const c = game.card(game.objects.get(u).card); return c?.colors?.length ? c.colors : c?.faces?.[0]?.colors || []; };
const others = (game, pid) => { const ps = game.players, i = ps.findIndex((p) => p.id === pid); return ps.map((_, k) => ps[(i + k) % ps.length]).slice(1).filter((p) => !p.lost); }; // in turn order
const mineOf = (game, ctx, f) => field(game).filter((o) => matches(game, f, o, { controller: ctx.controller, source: ctx.source }));
const names = (game, us) => us.map((u) => game.cardName(game.objects.get(u))).join(', ');
const turnNo = (game) => game.turn?.number;
// what this effect remembers between its questions
const st = (game, ctx, key) => { const r = game.objects.get(ctx.stackUid)?.resolving || (ctx.resolving ||= {}); return (r[key] ||= {}); };
// the last question's answer, read once: the next question of the same effect starts without one
const take = (ctx) => { const a = answer(ctx); ctx.answer = null; return a; };
const exile = (game, u, more = {}) => moveObject(game, game.objects.get(u), 'exile', { by: null, quiet: true, ...more }).obj;
const bottomRandom = (game, pid, us) => { const lib = zoneList(game, 'library', pid), rest = shuffle(us.filter((u) => lib.includes(u))); for (const u of rest) lib.splice(lib.indexOf(u), 1); lib.push(...rest); };

// ---------- rules other files ask about ----------
// "Damage can't be prevented." (Spider-Punk)
export const unpreventable = (game) => allStatics(game).some((s) => s.damageUnpreventable);
// "Until end of turn, all damage that would be dealt to you and creatures you control is dealt to the chosen creature instead (if
// it's still on the battlefield)." (Heroic Sacrifice): the creature that takes this player's damage, or null
export const redirectTo = (game, pid) => (pid && game.turn?.redirect?.[pid] ? at(game, game.turn.redirect[pid]) : null);
// "All damage that would be dealt to you is dealt to enchanted creature instead." (Pariah)
export const pariahOf = (game, pid) => { const s = pid && allStatics(game).find((x) => x.damageToHost && x.controller === pid); return s ? at(game, game.objects.get(s.source)?.attachedTo) : null; };
// "Creatures with flying can't attack you or planeswalkers you control." (Sandwurm Convergence): the players it can't attack
export function flyersBarred(game, o) {
  const by = allStatics(game).filter((s) => s.flyersCantAttackYou && s.controller !== o.controller);
  const out = by.length && hasKeyword(game, o, 'flying') ? by.map((s) => s.controller) : [];
  // { cantAttackYou: filter }: "creatures with power 2 or less can't attack you" (Queen Mother Ramonda)
  for (const s of allStatics(game)) if (s.cantAttackYou && s.controller !== o.controller && matches(game, s.cantAttackYou, o, { controller: s.controller, source: s.source })) out.push(s.controller);
  // a player who took the card can't attack you during their next turn (Willie Lumpkin): p.truces, dated as that turn begins (effects-loaded4.js)
  for (const t of game.playerById(o.controller)?.truces || []) if (t.on === game.turn?.number) out.push(t.to);
  return [...new Set(out)];
}

export function playedIf(game, c, ctx) {
  if (c.bearerChosen) return !!ctx.event?.uid; // Call of the Ring: the Ring tempted you and you had a creature to choose
  if (c.enteredFrom) return game.objects.get(ctx.source)?.enteredFrom === c.enteredFrom; // Oscorp Industries
  if (c.controlsNamed) return field(game).some((o) => o.controller === ctx.controller && isCreature(game, o) && characteristics(game, o).name === c.controlsNamed); // Galactus
  if (c.playedElsewhere) return !!game.turn?.elsewhere?.[ctx.controller]; // Spider-Man 2099
  if (c.landIs) { const o = at(game, ctx.event?.newUid ?? ctx.event?.uid); return !!o && matches(game, `land.${c.landIs}`, o, { controller: ctx.controller }); } // Chani: "If that land is a Desert"
  if (c.firstSuchSpell) { // Lady Loki: "your first instant, sorcery, or Villain spell each turn"
    const first = (game.turn?.castLog?.[ctx.controller] || []).find((x) => new RegExp(`\\b(${c.firstSuchSpell})\\b`).test(x.type));
    return !!first && first.uid === (ctx.event?.uid ?? ctx.event?.spell);
  }
  return undefined;
}
export function playedCount(game, name, ctx) {
  if (name === 'bearerPower') { const o = at(game, ringBearerOf(game, ctx.controller)); return Math.max(0, o ? characteristics(game, o).power || 0 : 0); } // One Ring to Rule Them All
  throw new Error(`Unknown count played:${name}`);
}

// "You may put its card onto the battlefield / cast it" helpers
const canPutOn = (game, u) => !/\b(Instant|Sorcery)\b/.test(typeOf(game, game.objects.get(u)));

export function playedEffects() { return {
  // ----- The Servants of Sauron -----
  // Palantír of Orthanc: "Then target opponent may have you draw a card. If that player doesn't, you mill X cards … and that player loses life equal to the total mana value of those cards."
  palantir(game, ctx) {
    const pid = ctx.targets?.[0], t = game.playerById(pid), me = game.playerById(ctx.controller);
    if (!t || t.lost) return null;
    const x = game.objects.get(ctx.source)?.counters?.influence || 0;
    if (!ctx.answer) return wait(pid, `${ctx.name}: let ${me.name} draw a card? If not, they mill ${x} and you lose life equal to those cards' total mana value.`, [{ value: 'draw', label: `${me.name} draws`, primary: true }, { value: 'mill', label: `They mill ${x}` }], 1, 1);
    if (answer(ctx)[0] !== 'mill') { drawCards(game, me.id, 1, { by: null, source: ctx }); return `${t.name} let ${me.name} draw a card`; }
    const got = millCards(game, me.id, x);
    const n = got.reduce((s, o) => s + manaValueOf(game, o), 0);
    t.life -= n;
    return `${me.name} milled ${got.map((o) => game.cardName(o)).join(', ') || 'nothing'}, and ${t.name} lost ${n} life (${t.life})`;
  },
  // Ringsight: "Search your library for a card that shares a color with a legendary creature you control, reveal it"
  searchSharedColor(game, ctx) {
    const colors = [...new Set(mineOf(game, ctx, 'creature.you.Legendary').flatMap((o) => characteristics(game, o).colors || []))];
    if (!colors.length && !ctx.answer) { shuffleLibrary(game, ctx.controller); return `${game.playerName(ctx.controller)} controls no legendary creature with a color: nothing to find`; }
    return EFFECTS.search(game, ctx, { n: 1, to: 'hand', colorsAny: colors.length ? colors : ['-'], label: 'a card that shares a color with a legendary creature you control' });
  },
  // Sauron, the Necromancer: "exile target creature card from your graveyard. Create a tapped and attacking token that's a copy of that
  // card, except it's a 3/3 black Wraith with menace. At the beginning of the next end step, exile that token unless Sauron is your Ring-bearer."
  necroWraith(game, ctx) {
    const o = game.objects.get(ctx.targets?.[0]);
    if (o?.zone !== 'graveyard') return null;
    const name = game.cardName(o), src = exile(game, o.uid), sauron = at(game, ctx.source);
    if (!src) return null;
    const [t] = cardCopyTokens(game, ctx.controller, src, 1);
    if (!t) return `exiled ${name}`;
    Object.assign(t.token, { pt: [3, 3], colors: ['B'], types: `${String(t.token.types).split(' — ')[0]} — Wraith`, ownTypes: true });
    t.keywordsKept = [...(t.keywordsKept || []), 'menace'];
    if (game.combat) { t.tapped = true; t.attacking = sauron?.attacking ?? game.combat.defenders?.[0] ?? null; }
    (game.delayed ||= []).push({ step: 'end', afterTurn: -1, controller: ctx.controller, card: game.objects.get(ctx.source)?.card ?? null, do: [{ necroFades: { token: t.uid, bearer: ctx.source } }], text: `${ctx.name}: exile the ${name} token unless Sauron is your Ring-bearer` });
    return `exiled ${name} and created a 3/3 Wraith copy of it, tapped and attacking`;
  },
  necroFades(game, ctx, { token, bearer }) {
    const t = at(game, token);
    if (!t) return null;
    if (ringBearerOf(game, ctx.controller) === bearer) return `${game.cardName(t)} stays: Sauron is ${game.playerName(ctx.controller)}'s Ring-bearer`;
    return EFFECTS.exileUid(game, ctx, token);
  },
  // Sauron's Ransom: the opponent splits the top four into a face-up and a face-down pile; one goes to your hand
  ransomPiles(game, ctx) {
    const me = ctx.controller, s = st(game, ctx, 'ransom'), ps = others(game, me);
    if (!s.opp) {
      if (ps.length > 1 && !ctx.answer) return wait(me, `${ctx.name}: choose an opponent to make the piles`, ps.map((p) => ({ value: p.id, label: p.name })), 1, 1);
      const pick = take(ctx)[0];
      s.opp = ps.find((p) => p.id === pick)?.id ?? ps[0]?.id;
      s.top = zoneList(game, 'library', me).slice(0, 4);
      if (!s.opp || !s.top.length) return null;
    }
    const top = s.top.filter((u) => game.objects.get(u)?.zone === 'library');
    if (!s.up) {
      if (!ctx.answer) return wait(s.opp, `${ctx.name}: which of these go in the face-up pile? The rest are face down. ${game.playerName(me)} takes one pile.`, top.map((u) => opt(game, u)), 0, top.length, true);
      s.up = take(ctx).filter((u) => top.includes(u));
      game.emit('note', { text: `${game.playerName(s.opp)} made a face-up pile (${names(game, s.up) || 'no cards'}) and a face-down pile of ${top.length - s.up.length}.` }, { by: s.opp });
    }
    const down = top.filter((u) => !s.up.includes(u));
    if (!ctx.answer) return wait(me, `${ctx.name}: which pile goes to your hand? The other goes to your graveyard.`, [{ value: 'up', label: `Face up: ${names(game, s.up) || 'no cards'}`, primary: true }, { value: 'down', label: `Face down: ${down.length} card${down.length === 1 ? '' : 's'}` }], 1, 1);
    const hand = take(ctx)[0] === 'down' ? down : s.up;
    for (const u of top) moveObject(game, game.objects.get(u), hand.includes(u) ? 'hand' : 'graveyard', { by: null, quiet: true });
    return `${game.playerName(me)} took the face-${hand === down ? 'down' : 'up'} pile (${hand.length} card${hand.length === 1 ? '' : 's'}); the other went to the graveyard`;
  },
  // Witch-king of Angmar: "each opponent sacrifices a creature of their choice that dealt combat damage to you this turn"
  sacrificeHitters(game, ctx) {
    const hit = (o) => isCreature(game, o) && o.hitTurn === turnNo(game) && (o.hitPlayers || []).includes(ctx.controller);
    return eachPlayerPicks(game, ctx, others(game, ctx.controller).map((p) => p.id), 1, {
      options: (pid) => field(game).filter((o) => o.controller === pid && hit(o)).map((o) => o.uid),
      prompt: () => `${ctx.name}: sacrifice a creature that dealt combat damage to ${game.playerName(ctx.controller)} this turn`,
      apply: (pid, picked) => (picked.length ? `${game.playerName(pid)} sacrificed ${picked.map((u) => { const n = game.cardName(game.objects.get(u)); EFFECTS.sacrificeUid(game, ctx, u); return n; }).join(', ')}` : ''),
    });
  },
  // Mount Doom: "Choose up to two creatures, then destroy the rest."
  destroyAllBut(game, ctx, n) {
    const all = field(game).filter((o) => isCreature(game, o)).map((o) => o.uid);
    if (!all.length) return 'no creatures to destroy';
    if (!ctx.answer) return wait(ctx.controller, `${ctx.name}: choose up to ${n === 2 ? 'two' : n} creatures to spare. The rest are destroyed.`, all.map((u) => opt(game, u)), 0, Math.min(n, all.length));
    const keep = answer(ctx).filter((u) => all.includes(u)).slice(0, n);
    const said = EFFECTS.destroy(game, { ...ctx, answer: null }, true, { to: `pids:${all.filter((u) => !keep.includes(u)).join(',')}` });
    return `${keep.length ? `spared ${names(game, keep)}; ` : ''}${said || 'nothing else to destroy'}`;
  },
  // One Ring to Rule Them All III: "Each opponent loses 1 life for each creature card in that player's graveyard."
  loseForYard(game, ctx, type) {
    return others(game, ctx.controller).map((p) => { const n = zoneList(game, 'graveyard', p.id).filter((u) => is(game, u, type)).length; p.life -= n; return `${p.name} lost ${n} life (${p.life})`; }).join(', ') || null;
  },

  // ----- Dune -----
  // Mishra's Bauble: "Look at the top card of target player's library."
  lookAtTop(game, ctx) {
    const pid = ctx.targets?.[0], u = zoneList(game, 'library', pid)?.[0];
    if (!game.playerById(pid)) return null;
    if (!u) return `${game.playerName(pid)}'s library is empty`;
    if (!ctx.answer) return wait(ctx.controller, `${ctx.name}: the top card of ${pid === ctx.controller ? 'your' : `${game.playerName(pid)}'s`} library is ${game.cardName(game.objects.get(u))}`, [{ value: 'ok', label: 'OK', card: game.objects.get(u).card, primary: true }], 1, 1, true);
    return `${game.playerName(ctx.controller)} looked at the top card of ${game.playerName(pid)}'s library`;
  },
  // Scapeshift: "Sacrifice any number of lands. Search your library for up to that many land cards, put them onto the battlefield tapped"
  scapeshift(game, ctx) {
    const s = st(game, ctx, 'shift'), me = ctx.controller;
    if (s.n == null) {
      const lands = mineOf(game, ctx, 'land.you').map((o) => o.uid);
      if (!lands.length) return 'no lands to sacrifice';
      if (!ctx.answer) return wait(me, `${ctx.name}: sacrifice any number of lands. You then search for up to that many land cards.`, lands.map((u) => opt(game, u)), 0, lands.length);
      const gone = take(ctx).filter((u) => lands.includes(u));
      for (const u of gone) EFFECTS.sacrificeUid(game, ctx, u);
      s.n = gone.length;
      game.emit('note', { text: `${game.playerName(me)} sacrificed ${s.n} land${s.n === 1 ? '' : 's'} for ${ctx.name}.` }, { by: me });
    }
    if (!s.n) return `${game.playerName(me)} sacrificed no lands`;
    return EFFECTS.search(game, ctx, { type: 'Land', n: s.n, to: 'battlefield', tapped: true });
  },
  // Shai-Hulud: "destroy all artifacts and enchantments. For each player who controlled a permanent destroyed this way, search your library for a basic land card or a Desert card."
  sandwormFeast(game, ctx) {
    const s = st(game, ctx, 'feast');
    if (s.n == null) {
      s.said = EFFECTS.destroyAll(game, ctx, { filter: 'artifact or enchantment' });
      s.n = new Set(game.lastDestroyedBy || []).size;
      if (s.n) game.emit('note', { text: `${ctx.name} ${s.said}.` }, { by: null, manual: false });
    }
    if (!s.n) return 'no artifacts or enchantments were destroyed';
    return EFFECTS.search(game, ctx, { either: [{ type: 'Basic Land' }, { type: 'Desert' }], n: s.n, to: 'battlefield', tapped: true, label: `${s.n === 1 ? 'a basic land card or a Desert card' : `up to ${s.n} basic land or Desert cards`}` });
  },
  // Valakut Exploration: "exile the top card of your library. You may play that card for as long as it remains exiled."
  exileTopToPlay(game, ctx, more) {
    const u = zoneList(game, 'library', ctx.controller)[0], o = u && exile(game, u);
    if (!o) return `${game.playerName(ctx.controller)}'s library is empty`;
    Object.assign(o, { exiledWith: ctx.source, playableBy: { pid: ctx.controller, turn: turnNo(game), whileExiled: true, ...(more?.whileYours && { whileSource: ctx.source, whileYours: true }) } });
    return `${game.playerName(ctx.controller)} exiled ${game.cardName(o)} and may play it ${more?.whileYours ? `while they control ${ctx.name}` : 'for as long as it stays exiled'}`;
  },
  // "put them into their owner's graveyard, then this enchantment deals that much damage to each opponent"
  valakutErupts(game, ctx) {
    const cards = (game.zones.exile || []).map((u) => game.objects.get(u)).filter((o) => o.exiledWith === ctx.source);
    if (!cards.length) return null;
    for (const o of cards) moveObject(game, o, 'graveyard', { by: null, quiet: true });
    return [`${cards.length} card${cards.length === 1 ? '' : 's'} put into the graveyard`, EFFECTS.damage(game, ctx, cards.length, { to: 'eachOpponent' })].filter(Boolean).join(', ');
  },
  // Arid Archway: "return a land you control to its owner's hand. If another Desert was returned this way, …" (mark)
  returnLand(game, ctx, _v, eff) {
    const lands = mineOf(game, ctx, 'land.you').map((o) => o.uid);
    if (!lands.length) return null;
    if (!ctx.answer && lands.length > 1) return wait(ctx.controller, `${ctx.name}: return a land you control to its owner's hand`, lands.map((u) => opt(game, u)), 1, 1);
    const o = game.objects.get(answer(ctx).find((u) => lands.includes(u)) ?? lands[0]);
    if (o.uid !== ctx.source && matches(game, 'land.Desert', o, { controller: ctx.controller })) markPaid(game, ctx, eff);
    const name = game.cardName(o);
    moveObject(game, o, 'hand', { by: null, quiet: true });
    return `${name} returned to ${game.playerName(o.owner)}'s hand`;
  },
  // Dune Chanter: "Mill two cards. You gain 1 life for each land card milled this way."
  millGainLands(game, ctx, n) {
    const got = millCards(game, ctx.controller, n);
    const lands = got.filter((o) => is(game, o.uid, 'Land')).length;
    return [`${game.playerName(ctx.controller)} milled ${got.map((o) => game.cardName(o)).join(', ') || 'nothing'}`, lands && EFFECTS.gainLife(game, ctx, lands, {})].filter(Boolean).join(', ');
  },
  // Hedge Shredder: "Whenever one or more land cards are put into your graveyard from your library, put them onto the battlefield tapped."
  milledLandsBack(game, ctx) {
    const us = [...new Set([ctx.event?.uid ?? ctx.event?.newUid, ...(ctx.event?.uids || [])])].filter((u) => game.objects.get(u)?.zone === 'graveyard');
    const back = us.map((u) => moveObject(game, game.objects.get(u), 'battlefield', { by: null, quiet: true, controller: ctx.controller }).obj).filter(Boolean);
    for (const o of back) o.tapped = true;
    return back.length ? `put ${back.map((o) => game.cardName(o)).join(', ')} onto the battlefield tapped` : null;
  },

  // ----- the imported deck and Avengers Assemble -----
  // Black Cat: "look at the top nine cards of target opponent's library, exile two of them face down, then put the rest on the bottom …"
  catBurglary(game, ctx) {
    const me = ctx.controller, pid = ctx.targets?.[0], top = game.playerById(pid) ? zoneList(game, 'library', pid).slice(0, 9) : [], n = Math.min(2, top.length);
    if (!n) return null;
    if (!ctx.answer) return wait(me, `${ctx.name}: exile ${n === 1 ? 'one' : 'two'} of these face down. You may play them for as long as they stay exiled.`, top.map((u) => opt(game, u)), n, n, true);
    const pick = [...new Set([...answer(ctx).filter((u) => top.includes(u)), ...top])].slice(0, n);
    for (const u of pick) { const o = exile(game, u, { faceDown: true }); if (o) Object.assign(o, { hiddenFromOwner: true, revealedTo: [me], exiledWith: ctx.source, playableBy: { pid: me, turn: turnNo(game), whileExiled: true, anyMana: true } }); }
    bottomRandom(game, pid, top.filter((u) => !pick.includes(u)));
    return `${game.playerName(me)} exiled ${n} of the top ${top.length} cards of ${game.playerName(pid)}'s library face down and may play them`;
  },
  // Gwenom: "until end of turn, you may look at the top card of your library any time and you may play cards from the top of your
  // library. If you cast a spell this way, pay life equal to its mana value rather than pay its mana cost."
  playFromTopThisTurn(game, ctx) {
    if (!game.turn) return null;
    const list = (game.turn.grantedStatics ||= []);
    if (!list.some((s) => s.controller === ctx.controller && s.gwenom)) for (const s of [{ seeTop: true }, { playLandsFrom: 'libraryTop' }, { castFromTop: { lifeForMv: true } }]) list.push({ ...s, gwenom: true, source: null, name: ctx.name, controller: ctx.controller });
    return `${game.playerName(ctx.controller)} may play cards from the top of their library this turn, paying life for spells`;
  },
  // Heroic Sacrifice: the damage (redirectTo, above); "put its counters on up to one target creature you control"
  takeTheHits(game, ctx) {
    const o = at(game, ctx.targets?.[0]);
    if (!o || !game.turn) return null;
    (game.turn.redirect ||= {})[ctx.controller] = o.uid;
    return `all damage that would be dealt to ${game.playerName(ctx.controller)} and their creatures is dealt to ${game.cardName(o)} instead this turn`;
  },
  passCounters(game, ctx) {
    const o = at(game, ctx.targets?.[0]), cs = Object.entries(ctx.event?.counters || {}).filter(([, n]) => n > 0);
    if (!o || !cs.length) return null;
    for (const [k, n] of cs) putCounters(game, o, k, n, ctx.controller);
    return `${game.cardName(o)} got ${cs.map(([k, n]) => `${n} ${k} counter${n === 1 ? '' : 's'}`).join(', ')}`;
  },
  // Lady Loki: "exile it, then exile cards from the top of your library until you exile a nonland card. Lady Loki deals damage to each
  // opponent equal to the difference between that spell's mana value and that nonland card's mana value. You may cast that card …"
  lokiSwap(game, ctx) {
    const spell = game.objects.get(ctx.event?.uid ?? ctx.event?.spell), me = ctx.controller;
    const mv = spell ? manaValueOf(game, spell) : 0, out = [];
    if (spell?.zone === 'stack' && !spell.ability) { out.push(`exiled ${game.cardName(spell)}`); exile(game, spell.uid); }
    let hit = null;
    while (!hit && zoneList(game, 'library', me).length) { const o = exile(game, zoneList(game, 'library', me)[0]); if (!o) break; if (!is(game, o.uid, 'Land')) hit = o; }
    if (!hit) return [...out, 'found no nonland card'].join(', ');
    const d = Math.abs(mv - manaValueOf(game, hit));
    out.push(`found ${game.cardName(hit)}`);
    if (d) out.push(EFFECTS.damage(game, ctx, d, { to: 'eachOpponent' }));
    EFFECTS.castFromHandFree(game, ctx, { zones: ['exile'], only: [hit.uid], prompt: `cast ${game.cardName(hit)} without paying its mana cost?` });
    return out.filter(Boolean).join(', ');
  },
  // Scarlet Witch: "look at the top two cards of your library, then exile them face down. Then you may cast a Hero or noncreature spell
  // from among cards exiled with Scarlet Witch without paying its mana cost."
  chaosMagic(game, ctx) {
    const me = ctx.controller;
    for (const u of zoneList(game, 'library', me).slice(0, 2)) { const o = exile(game, u, { faceDown: true }); if (o) Object.assign(o, { revealedTo: [me], exiledWith: ctx.source }); }
    const only = (game.zones.exile || []).filter((u) => { const o = game.objects.get(u), t = typeOf(game, o); return o.exiledWith === ctx.source && !/\bLand\b/.test(t) && (!/\bCreature\b/.test(t) || /\bHero\b/.test(t)); });
    if (only.length) EFFECTS.castFromHandFree(game, ctx, { zones: ['exile'], only, hidden: true, prompt: 'cast a Hero or noncreature spell exiled with her without paying its mana cost?' });
    return `${game.playerName(me)} exiled the top two cards of their library face down`;
  },
  exileYardCard(game, ctx, u) {
    const o = game.objects.get(u);
    if (o?.zone !== 'graveyard') return null;
    exile(game, u);
    return `exiled ${game.cardName(o)}`;
  },
  // The Spot: "put him on the bottom of his owner's library. If you do, …" (mark)
  selfToBottom(game, ctx, _v, eff) {
    const o = [ctx.event?.newUid, ctx.event?.uid, ctx.source].map((u) => game.objects.get(u)).find((x) => x?.zone === 'graveyard') || [...game.objects.values()].find((x) => x.zone === 'graveyard' && x.fellFrom === ctx.source);
    if (!o) return null;
    const { obj } = moveObject(game, o, 'library', { by: null, quiet: true, position: 'bottom' });
    const lib = zoneList(game, 'library', o.owner), u = obj?.uid ?? o.uid;
    if (lib.includes(u)) { lib.splice(lib.indexOf(u), 1); lib.push(u); }
    markPaid(game, ctx, eff);
    return `${ctx.name} went to the bottom of ${game.playerName(o.owner)}'s library`;
  },
  // Carnage: "return target creature card … It gains 'This creature attacks each combat if able' and 'When this creature deals combat damage to a player, sacrifice it.'"
  carnageBrood(game, ctx) {
    const o = game.objects.get(ctx.targets?.[0]);
    if (o?.zone !== 'graveyard') return null;
    const { obj } = moveObject(game, o, 'battlefield', { by: null, quiet: true, controller: ctx.controller });
    if (!obj) return null;
    obj.keywordsKept = [...(obj.keywordsKept || []), 'attacksEachCombat'];
    obj.gainedTriggers = [...(obj.gainedTriggers || []), { on: 'combatDamagePlayer', text: 'When this creature deals combat damage to a player, sacrifice it.', do: [{ sacrifice: true, to: 'self' }] }];
    return `returned ${game.cardName(obj)} to the battlefield; it attacks each combat if able`;
  },
  // Doom Reigns Supreme: "target opponent exiles the top five cards of their library. You may cast up to two spells from among the exiled cards without paying their mana costs."
  doomsPlan(game, ctx) {
    const pid = ctx.targets?.[0];
    if (!game.playerById(pid)) return null;
    const got = zoneList(game, 'library', pid).slice(0, 5).map((u) => exile(game, u)).filter(Boolean).map((o) => o.uid);
    if (got.length) EFFECTS.castFromHandFree(game, ctx, { zones: ['exile'], anyOwner: true, only: got, count: 2, prompt: 'cast one of the exiled cards without paying its mana cost? (up to two in all)' });
    return `${game.playerName(pid)} exiled ${names(game, got) || 'nothing'}`;
  },
  // Venom, Lethal Protector: "you may sacrifice another creature. If you do, draw X cards, then you may put a permanent card with mana value X or less from your hand onto the battlefield"
  venomFeeds(game, ctx) {
    const s = st(game, ctx, 'venom'), me = ctx.controller;
    if (s.x == null) {
      const can = mineOf(game, ctx, 'creature.you.other').map((o) => o.uid);
      if (!can.length) return null;
      if (!ctx.answer) return wait(me, `${ctx.name}: sacrifice another creature? You draw cards equal to its mana value. (or choose none)`, can.map((u) => opt(game, u)), 0, 1);
      const u = take(ctx).find((v) => can.includes(v));
      if (!u) return `${game.playerName(me)} sacrificed nothing`;
      s.x = manaValueOf(game, game.objects.get(u));
      game.emit('note', { text: `${game.playerName(me)} sacrificed ${game.cardName(game.objects.get(u))} to ${ctx.name} and draws ${s.x}.` }, { by: me });
      EFFECTS.sacrificeUid(game, ctx, u);
      if (s.x) drawCards(game, me, s.x, { by: null, source: ctx });
    }
    const fits = zoneList(game, 'hand', me).filter((u) => canPutOn(game, u) && manaValueOf(game, game.objects.get(u)) <= s.x);
    if (!fits.length) return `${game.playerName(me)} drew ${s.x}`;
    if (!ctx.answer) return wait(me, `${ctx.name}: put a permanent card with mana value ${s.x} or less from your hand onto the battlefield? (or choose none)`, fits.map((u) => opt(game, u)), 0, 1, true);
    const u = take(ctx).find((v) => fits.includes(v));
    if (!u) return `${game.playerName(me)} drew ${s.x}`;
    const { obj } = moveObject(game, game.objects.get(u), 'battlefield', { by: me, quiet: true, controller: me });
    return `${game.playerName(me)} drew ${s.x} and put ${obj ? game.cardName(obj) : 'a card'} onto the battlefield`;
  },
  // Galactus: "attacks an opponent with the most life among your opponents each combat if able"
  mustAttackRichest(game, ctx) {
    const o = at(game, ctx.source), ps = others(game, ctx.controller), most = Math.max(...ps.map((p) => p.life)), tied = ps.filter((p) => p.life === most);
    if (!o || !tied.length) return null;
    if (tied.length > 1 && !ctx.answer) return wait(ctx.controller, `${ctx.name}: which opponent does it attack? They're tied for the most life.`, tied.map((p) => ({ value: p.id, label: p.name })), 1, 1);
    const t = tied.find((p) => p.id === answer(ctx)[0]) || tied[0];
    o.mustAttack = { player: t.id, turn: turnNo(game) };
    return `${ctx.name} attacks ${t.name} this combat if able`;
  },
  // Ultimate Spider-Man: "becomes colorless until end of turn"
  colorlessEot(game, ctx) { const o = at(game, ctx.source); if (!o) return null; o.temp.colorless = true; return `${ctx.name} is colorless until end of turn`; },
  // Mysterio: "Exile those tokens when Mysterio leaves the battlefield."
  rememberTokens(game, ctx) {
    const o = game.objects.get(ctx.source), made = game.objects.get(ctx.stackUid)?.createdAll || [];
    if (o && made.length) o.madeTokens = [...new Set([...(o.madeTokens || []), ...made])];
    return null;
  },
  exileMadeTokens(game, ctx) {
    const us = [ctx.event?.snap, game.objects.get(ctx.source), game.objects.get(ctx.event?.oldUid), game.objects.get(ctx.event?.uid)].flatMap((o) => o?.madeTokens || []);
    const gone = [...new Set(us)].filter((u) => at(game, u));
    for (const u of gone) EFFECTS.exileUid(game, ctx, u);
    return gone.length ? `exiled ${gone.length} token${gone.length === 1 ? '' : 's'}` : null;
  },
  // Nick Fury: "look at the top seven cards of your library. You may put a Hero, Equipment, or Vehicle card from among them onto the
  // battlefield. If it's a double-faced card, you may transform it. Put the rest on the bottom of your library in a random order."
  furyRecruits(game, ctx) {
    const me = ctx.controller, s = st(game, ctx, 'fury');
    if (!s.uid) {
      const top = zoneList(game, 'library', me).slice(0, 7), can = top.filter((u) => ['Hero', 'Equipment', 'Vehicle'].some((t) => is(game, u, t)));
      if (!top.length) return null;
      if (!ctx.answer) return wait(me, `${ctx.name}: you see ${names(game, top)}. Put a Hero, Equipment, or Vehicle onto the battlefield? (or choose none)`, can.map((u) => opt(game, u)), 0, Math.min(1, can.length), true);
      const u = take(ctx).find((v) => can.includes(v));
      bottomRandom(game, me, top.filter((v) => v !== u));
      if (!u) return `${game.playerName(me)} put the top ${top.length} cards on the bottom`;
      const { obj } = moveObject(game, game.objects.get(u), 'battlefield', { by: null, quiet: true, controller: me });
      if (!obj) return null;
      s.uid = obj.uid;
      const card = game.card(obj.card);
      if (!['modal_dfc', 'transform'].includes(card?.layout) || card.faces?.length < 2) return `${game.playerName(me)} put ${game.cardName(obj)} onto the battlefield`;
    }
    const o = at(game, s.uid);
    if (!o) return null;
    if (!ctx.answer) return wait(me, `${ctx.name}: transform ${game.cardName(o)} into ${game.card(o.card).faces[1].name}?`, [{ value: 'yes', label: 'Transform it', primary: true }, { value: 'no', label: 'Leave it' }], 1, 1);
    const said = `${game.playerName(me)} put ${game.cardName(o)} onto the battlefield`;
    return take(ctx)[0] === 'yes' ? `${said}, ${EFFECTS.transformSelf(game, { ...ctx, source: o.uid, name: game.cardName(o) })}` : said;
  },
  // Sensational Spider-Man: "you may remove up to three stun counters from among all permanents. Draw cards equal to the number … removed this way."
  unstunDraw(game, ctx, n) {
    const opts = field(game).flatMap((o) => Array.from({ length: Math.min(n, o.counters?.stun || 0) }, (_, i) => ({ value: `${o.uid}#${i}`, label: `${game.cardName(o)} (${game.playerName(o.controller)})`, card: o.card })));
    if (!opts.length) return null;
    if (!ctx.answer) return wait(ctx.controller, `${ctx.name}: remove up to ${n === 3 ? 'three' : n} stun counters. Draw a card for each.`, opts, 0, Math.min(n, opts.length));
    const picked = [...new Set(answer(ctx))].filter((v) => opts.some((x) => x.value === v)).slice(0, n);
    for (const v of picked) { const o = game.objects.get(v.split('#')[0]); o.counters.stun -= 1; if (!(o.counters.stun > 0)) delete o.counters.stun; }
    if (picked.length) drawCards(game, ctx.controller, picked.length, { by: null, source: ctx });
    return `${game.playerName(ctx.controller)} removed ${picked.length} stun counter${picked.length === 1 ? '' : 's'}${picked.length ? ` and drew ${picked.length}` : ''}`;
  },
  // Symbiote Spider-Man: "It gains this card's other abilities."
  gainTriggers(game, ctx, list) {
    const o = at(game, ctx.targets?.[0]);
    if (!o) return null;
    o.gainedTriggers = [...(o.gainedTriggers || []), ...structuredClone(list)];
    return `${game.cardName(o)} gains ${ctx.name}'s other abilities`;
  },
}; }
