// What the cards of cards/scripts-widen4.js need beyond the usual effects (30 Dec 2026).
import { putCounters } from './counters.js';
import { newObject, moveObject, zoneList, shuffleLibrary, drawCards, searcherOf, searchAgent, foundMove } from './zones.js';
import { characteristics, isCreature } from './layers.js';
import { matches, manaValueOf } from './targets-filter.js';
import { castFaces } from './mana.js';
import { copyFor, retarget } from './demonstrate.js';
import { ask, record } from './triggers.js';
import { legalTargets, targetName } from './targets.js';
import { shuffle, rand } from './util.js';
import { EFFECTS, scriptFor, targetedParts, searchBlocked } from './effects.js';

const at = (game, u) => { const o = game.objects.get(u); return o?.zone === 'battlefield' ? o : null; };
const opt = (game, u) => ({ value: u, label: game.cardName(game.objects.get(u)), card: game.objects.get(u).card });
const wait = (pid, prompt, options, min, max, priv = false) => ({ wait: { pid, kind: 'resolve', private: priv, prompt, options, min, max } });
const answer = (ctx) => [].concat(ctx.answer ?? []);
const field = (game) => game.zones.battlefield.map((u) => game.objects.get(u));
const typeOf = (game, o) => String(game.card(o?.card)?.type || '');
const isLandCard = (game, u) => /\bLand\b/.test(typeOf(game, game.objects.get(u)));
const others = (game, pid) => { const ps = game.players, i = ps.findIndex((p) => p.id === pid); return ps.map((_, k) => ps[(i + k) % ps.length]).slice(1).filter((p) => !p.lost); }; // in turn order
// what this effect remembers between its questions
const st = (game, ctx, key) => { const r = game.objects.get(ctx.stackUid)?.resolving || (ctx.resolving ||= {}); return (r[key] ||= {}); };

export function widen4If(game, c, ctx) {
  if (c.eventMovedTo) return c.eventMovedTo.includes(ctx.event?.to ?? game.objects.get(ctx.event?.uid)?.zone); // (as it resolves: where the card is) Kaya's Ghostform
  if (c.eventPlayerNotActive) return !!game.turn && (ctx.event?.pid ?? ctx.event?.player) !== game.turn.active; // Tataru Taru
  if (c.attachedToYours) { const h = at(game, game.objects.get(ctx.source)?.attachedTo); return !!h && h.controller === ctx.controller && isCreature(game, h); } // Springheart Nantuko
  return undefined;
}
export function widen4Count(game, name, ctx) {
  const mine = (f) => field(game).filter((o) => matches(game, f, o, { controller: ctx.controller, source: ctx.source }));
  if (name === 'greatestToughness') return Math.max(0, ...mine('creature.you').map((o) => characteristics(game, o).toughness || 0)); // Last March of the Ents
  if (name === 'historicMv') return mine('permanent.you.historic').reduce((n, o) => n + manaValueOf(game, o), 0); // Excalibur
  throw new Error(`Unknown count widen4:${name}`);
}

// ---- choices made outside a resolving effect (triggers.js choose, kind 'widen4') ----
// Gift: "You may promise an opponent a gift as you cast this spell." Which one, when there are several
export function startGift(game, p, spell) {
  const opps = others(game, p.id);
  if (!opps.length) return;
  spell.giftTo = opps[0].id;
  if (opps.length > 1) ask(game, { pid: p.id, kind: 'widen4', gift: true, source: spell.uid, prompt: `${game.cardName(spell)}: which opponent gets the gift?`, options: opps.map((x) => ({ value: x.id, label: x.name })), min: 1, max: 1, resume: { what: 'gift', uid: spell.uid } });
}
// Mox Diamond: true when its controller is being asked for a land
export function askLand(game, o, name) {
  const lands = zoneList(game, 'hand', o.controller).filter((u) => isLandCard(game, u));
  if (!lands.length) return false;
  ask(game, { pid: o.controller, kind: 'widen4', cheap: true, source: o.uid, prompt: `${name}: discard a land card? (Choose none and it goes to the graveyard.)`, options: lands.map((u) => opt(game, u)), min: 0, max: 1, resume: { what: 'land', uid: o.uid } });
  return true;
}
// Gemstone Caverns in the opening hand of a player who isn't going first
export function askCaverns(game, p, o) {
  const hand = zoneList(game, 'hand', p.id).filter((u) => u !== o.uid);
  if (!hand.length) return;
  ask(game, { pid: p.id, kind: 'widen4', cheap: true, source: o.uid, prompt: 'Gemstone Caverns: begin the game with it on the battlefield with a luck counter? Choose a card from your hand to exile (none: keep it in hand).', options: hand.map((u) => opt(game, u)), min: 0, max: 1, resume: { what: 'caverns', uid: o.uid } });
}
export function widen4Chosen(game, p, c, values, resolveTop) {
  const { what, uid } = c.resume, o = game.objects.get(uid), u = values[0], x = u != null ? game.objects.get(u) : null;
  if (what === 'gift') {
    if (o?.zone === 'stack' && game.playerById(u)) o.giftTo = u;
    if (o) game.emit('note', { text: `${p.name} promised ${game.playerName(o.giftTo)} a gift.` }, { by: p.id });
  } else if (what === 'player') { // Stuffy Doll
    if (o) { o.chosenPlayer = u; game.emit('note', { uid, text: `${p.name} chose ${game.playerName(u)} for ${game.cardName(o)}.` }, { by: p.id }); }
  } else if (what === 'mutate') {
    if (o?.zone !== 'stack') return;
    o.mutateSide = u === 'under' ? 'under' : 'over';
    resolveTop(game, uid);
  } else if (what === 'land') {
    if (o?.zone !== 'stack') return;
    o.landPaid = x?.zone === 'hand' && x.owner === p.id && isLandCard(game, u);
    if (o.landPaid) {
      moveObject(game, x, 'graveyard', { by: p.id, quiet: true });
      record(game, { type: 'discard', pid: p.id, card: x.card }); record(game, { type: 'discards', pid: p.id, n: 1 });
      game.emit('discard', { uid: x.uid, text: `${p.name} discarded ${game.cardName(x)} for ${game.cardName(o)}.` }, { by: p.id });
    }
    resolveTop(game, uid);
  } else if (what === 'caverns') {
    if (o?.zone !== 'hand' || x?.zone !== 'hand' || x.owner !== p.id) return;
    const { obj } = moveObject(game, o, 'battlefield', { by: p.id, quiet: true, controller: p.id });
    if (obj) putCounters(game, obj, 'luck', 1, p.id);
    moveObject(game, x, 'exile', { by: p.id, quiet: true });
    game.emit('note', { text: `${p.name} begins the game with Gemstone Caverns on the battlefield and exiled ${game.cardName(x)}.` }, { by: null, manual: false });
  }
}
// Combat damage Inkshield prevented (combat.js)
export function inklings(game, by) {
  for (const [pid, n] of Object.entries(by || {})) if (n > 0) {
    const said = EFFECTS.createToken(game, { controller: pid, targets: [], part: {}, name: 'Inkshield' }, { n, name: 'Inkling', pt: [2, 1], colors: ['W', 'B'], types: 'Token Creature — Inkling', keywords: ['flying'], text: 'Flying' }, {});
    game.emit('note', { text: `Inkshield prevented ${n} combat damage to ${game.playerName(pid)}${said ? `: ${said}` : ''}.` }, { by: null, manual: false });
  }
}
// Copies to cast this turn without paying: the card stays in exile (sandbox.js exileCopies)
const mayCastCopy = (game, o, pid) => { o.playableBy = { pid, turn: game.turn?.number, free: true, copies: 1 }; };
const toBattlefield = (game, o, controller) => moveObject(game, o, 'battlefield', { by: null, quiet: true, controller }).obj;

export function widen4Effects() { return {
  giveGift(game, ctx, kind) {
    const on = game.objects.get(ctx.stackUid), spell = on?.ability ? game.objects.get(ctx.source) : on, pid = spell?.giftTo; // a permanent's gift: as it enters (Scrapshooter)
    if (!spell?.kicked || !pid || game.playerById(pid)?.lost) return null;
    if (kind === 'card') { drawCards(game, pid, 1, { by: null, source: ctx }); return `${game.playerName(pid)} drew a card (the gift)`; }
    return EFFECTS.createToken(game, { ...ctx, controller: pid }, { name: 'Fish', pt: [1, 1], colors: ['U'], types: 'Token Creature — Fish', keywords: [], text: '', tapped: true }, {});
  },
  playerHexproof(game, ctx) {
    if (!game.turn) return null;
    (game.turn.veils ||= []).push({ any: true, colors: [], on: [ctx.controller] });
    return `${game.playerName(ctx.controller)} has hexproof this turn`;
  },
  copySpellOrAbility(game, ctx) { return EFFECTS[game.objects.get(ctx.targets?.[0])?.ability ? 'copyTargetAbility' : 'copyTargetSpell'](game, ctx, true, {}); },
  lifeLock(game, ctx) {
    const p = game.playerById(ctx.controller);
    p.lifeLock = { turn: game.turn?.number, life: p.life };
    return `${p.name}'s life total can't change this turn`;
  },
  inkshield(game, ctx) { if (game.turn) (game.turn.inkshield ||= {})[ctx.controller] = true; return `combat damage to ${game.playerName(ctx.controller)} is prevented this turn`; },
  beseech(game, ctx, mvLe) {
    const s = st(game, ctx, 'beseech'), pid = ctx.controller, me = game.objects.get(ctx.stackUid);
    if (searchBlocked(game, pid)) return `${game.playerName(pid)} can't search`;
    const lib = [...zoneList(game, 'library', pid)];
    if (!ctx.answer && lib.length && !s.asked) { s.asked = true; return wait(pid, `${ctx.name}: search for a card`, lib.map((u) => opt(game, u)), 0, 1, true); }
    const pick = answer(ctx).find((u) => lib.includes(u));
    const got = pick ? moveObject(game, game.objects.get(pick), 'hand', { by: null, quiet: true }).obj : null;
    shuffleLibrary(game, pid);
    if (!got) return `${game.playerName(pid)} found nothing`;
    // put into the hand at once and offered from there: the same as casting it from exile, with what isn't cast kept
    if (me?.additionalPaid && manaValueOf(game, got) <= mvLe && !isLandCard(game, got.uid)) EFFECTS.castFromHandFree(game, ctx, { only: [got.uid], mvLe, prompt: `cast ${game.cardName(got)} without paying its mana cost? If you don't, it stays in your hand.` });
    return `${game.playerName(pid)} searched their library for a card`;
  },
  ripples(game, ctx) {
    const s = st(game, ctx, 'ripples'), sum = (o) => Object.values(o.counters || {}).reduce((a, b) => a + b, 0);
    if (!s.grew) {
      const was = new Map(field(game).map((o) => [o.uid, sum(o)]));
      const said = EFFECTS.proliferate(game, ctx, 1);
      if (said?.wait) return said;
      s.said = said;
      s.grew = answer(ctx).filter((u) => at(game, u)?.controller === ctx.controller && sum(at(game, u)) > was.get(u));
      if (!s.grew.length) return said;
      return wait(ctx.controller, `${ctx.name}: phase out which of them?`, s.grew.map((u) => opt(game, u)), 0, s.grew.length);
    }
    return [s.said, EFFECTS.phaseOutUids(game, ctx, answer(ctx).filter((u) => s.grew.includes(u)))].filter(Boolean).join('; ');
  },
  mastery(game, ctx, which) {
    const pid = ctx.controller, yard = zoneList(game, 'graveyard', pid).filter((u) => /\b(Instant|Sorcery)\b/.test(typeOf(game, game.objects.get(u))));
    const names = [];
    for (const u of which === 'each' ? yard : (ctx.targets || []).filter((t) => yard.includes(t))) {
      const { obj } = moveObject(game, game.objects.get(u), 'exile', { by: null, quiet: true });
      if (obj?.zone === 'exile') { mayCastCopy(game, obj, pid); names.push(game.cardName(obj)); }
    }
    return names.length ? `exiled ${names.join(', ')}; ${game.playerName(pid)} may cast ${names.length > 1 ? 'copies of them' : 'a copy of it'} from exile this turn without paying` : null;
  },
  scepterImprint(game, ctx, mv) {
    const me = at(game, ctx.source), pid = ctx.controller;
    const can = zoneList(game, 'hand', pid).filter((u) => /\bInstant\b/.test(typeOf(game, game.objects.get(u))) && manaValueOf(game, game.objects.get(u)) <= mv);
    if (!me || !can.length) return 'nothing to imprint';
    if (!ctx.answer) return wait(pid, `${ctx.name}: exile an instant card with mana value ${mv} or less from your hand?`, can.map((u) => opt(game, u)), 0, 1, true);
    const u = answer(ctx).find((x) => can.includes(x));
    const obj = u && moveObject(game, game.objects.get(u), 'exile', { by: pid, quiet: true }).obj;
    if (!obj) return 'nothing imprinted';
    obj.exiledWith = me.uid;
    return `imprinted ${game.cardName(obj)}`;
  },
  scepterCopy(game, ctx) {
    const o = (game.zones.exile || []).map((u) => game.objects.get(u)).find((x) => x?.exiledWith === ctx.source);
    if (!o) return 'no card is exiled with it';
    mayCastCopy(game, o, ctx.controller);
    return `${game.playerName(ctx.controller)} may cast a copy of ${game.cardName(o)} from exile this turn without paying`;
  },
  breach(game, ctx, n) {
    const s = st(game, ctx, 'breach');
    if (!s.left) {
      for (const p of game.players) if (!p.lost) for (const u of zoneList(game, 'library', p.id).slice(0, n)) moveObject(game, game.objects.get(u), 'graveyard', { by: null, quiet: true });
      s.left = [game.playerById(ctx.controller), ...others(game, ctx.controller)].map((p) => p.id); s.got = [];
      ctx = { ...ctx, answer: null };
    }
    const cards = (pid) => zoneList(game, 'graveyard', pid).filter((u) => /\b(Creature|Planeswalker)\b/.test(typeOf(game, game.objects.get(u))));
    if (ctx.answer && s.left.length) { const u = answer(ctx).find((x) => cards(s.left[0]).includes(x)); if (u) s.got.push(u); s.left.shift(); }
    while (s.left.length && !cards(s.left[0]).length) s.left.shift();
    if (s.left.length) return wait(ctx.controller, `${ctx.name}: choose a creature or planeswalker card in ${game.playerName(s.left[0])}'s graveyard`, cards(s.left[0]).map((u) => opt(game, u)), 1, 1);
    const names = s.got.map((u) => game.objects.get(u)).filter((o) => o?.zone === 'graveyard').map((o) => toBattlefield(game, o, ctx.controller)).filter(Boolean).map((o) => game.cardName(o));
    for (const o of field(game)) if (o.controller === ctx.controller && isCreature(game, o)) o.addTypes = [...new Set([...(o.addTypes || []), 'Phyrexian'])];
    return `each player milled ${n} cards; ${names.length ? `${names.join(', ')} entered under ${game.playerName(ctx.controller)}'s control` : 'nothing to choose'}`;
  },
  taintedPact(game, ctx) {
    const s = st(game, ctx, 'pact'), pid = ctx.controller, who = game.playerName(pid);
    s.names ||= [];
    if (s.cur && answer(ctx)[0] === 'take') {
      const o = game.objects.get(s.cur);
      if (o?.zone === 'exile') moveObject(game, o, 'hand', { by: null, quiet: true });
      return `${who} exiled ${s.names.length - 1} card${s.names.length === 2 ? '' : 's'} and put ${s.names.at(-1)} into their hand`;
    }
    const top = zoneList(game, 'library', pid)[0];
    if (!top) return `${who} exiled their whole library`;
    const { obj } = moveObject(game, game.objects.get(top), 'exile', { by: null, quiet: true });
    if (!obj) return null;
    const name = game.cardName(obj), twice = s.names.includes(name);
    s.names.push(name); s.cur = obj.uid;
    if (twice) return `${who} exiled a second ${name}: ${s.names.length} cards exiled and none kept`;
    return wait(pid, `${ctx.name}: put ${name} into your hand? (${s.names.length} exiled so far)`, [{ value: 'take', label: `Take ${name}`, card: obj.card, primary: true }, { value: 'on', label: 'Exile the next card' }], 1, 1);
  },
  consult(game, ctx, n) {
    const pid = ctx.controller, who = game.playerName(pid);
    if (!ctx.answer) { // the names of the cards they own: any other would only exile the library
      const names = [...new Set([...game.objects.values()].filter((o) => o.owner === pid && o.card && !o.token).map((o) => game.card(o.card)?.name).filter(Boolean))].sort();
      if (names.length) return wait(pid, `${ctx.name}: choose a card name`, names.map((x) => ({ value: x, label: x })), 1, 1);
    }
    const name = answer(ctx)[0], gone = [];
    let got = null;
    for (let i = 0; ; i++) {
      const o = game.objects.get(zoneList(game, 'library', pid)[0]);
      if (!o) break;
      if (i >= n && game.card(o.card)?.name === name) { got = moveObject(game, o, 'hand', { by: null, quiet: true }).obj; break; }
      gone.push(game.cardName(o)); moveObject(game, o, 'exile', { by: null, quiet: true });
    }
    return `${who} named ${name}, exiled ${gone.length} card${gone.length === 1 ? '' : 's'} and ${got ? `put ${name} into their hand` : 'never found it'}`;
  },
  temptDiscovery(game, ctx) {
    const s = st(game, ctx, 'tempt'), me = ctx.controller;
    if (!s.left) { s.left = [{ pid: me, own: true }, ...others(game, me).map((p) => ({ pid: p.id }))]; s.out = []; s.searched = []; ctx = { ...ctx, answer: null }; }
    const lands = (pid) => (searchBlocked(game, pid) ? [] : zoneList(game, 'library', pid).filter((u) => isLandCard(game, u)));
    if (ctx.answer && s.left.length) {
      const { pid, own } = s.left.shift(), u = answer(ctx).find((x) => lands(pid).includes(x));
      if (u) {
        const o = searchAgent(game, pid) ? foundMove(game, pid, game.objects.get(u)).obj : toBattlefield(game, game.objects.get(u), pid);
        if (o) s.out.push(`${game.playerName(pid)} put ${game.cardName(o)} onto the battlefield`);
        if (!own) s.left.push({ pid: me, own: true }); // "search your library for a land card" once more for each of them
      }
      if (u || own) s.searched.push(pid);
    }
    while (s.left.length && !lands(s.left[0].pid).length) s.left.shift();
    if (s.left.length) {
      const { pid, own } = s.left[0];
      return wait(searcherOf(game, pid), own ? `${ctx.name}: search for a land card` : `${ctx.name}: search for a land card? If you do, ${game.playerName(me)} searches for another.`, lands(pid).map((u) => opt(game, u)), 0, 1, true);
    }
    for (const pid of new Set(s.searched)) shuffleLibrary(game, pid);
    return s.out.join('; ') || 'no land was found';
  },
  trickery(game, ctx) {
    const t = game.objects.get(ctx.targets?.[0]);
    if (t?.zone !== 'stack') return null;
    const pid = t.controller, name = game.cardName(t), said = [EFFECTS.counter(game, ctx, true, {})];
    const n = 1 + Math.floor(rand() * 3), gone = [];
    for (const u of zoneList(game, 'library', pid).slice(0, n)) moveObject(game, game.objects.get(u), 'graveyard', { by: null, quiet: true });
    let hit = null;
    while (!hit) {
      const top = zoneList(game, 'library', pid)[0];
      if (!top) break;
      const { obj } = moveObject(game, game.objects.get(top), 'exile', { by: null, quiet: true });
      if (!obj) break;
      if (!isLandCard(game, obj.uid) && game.cardName(obj) !== name) hit = obj; else gone.push(obj.uid);
    }
    for (const u of shuffle(gone)) { const o = game.objects.get(u); if (o?.zone === 'exile') moveObject(game, o, 'library', { index: -1, by: null, quiet: true }); }
    said.push(`${game.playerName(pid)} milled ${n}`);
    if (hit) {
      said.push(`exiled ${game.cardName(hit)}`);
      EFFECTS.castFromHandFree(game, { ...ctx, controller: pid }, { zones: ['exile'], only: [hit.uid], orHand: { uid: hit.uid, bottom: true }, prompt: `cast ${game.cardName(hit)} without paying its mana cost? If you don't, it goes to the bottom of your library.` });
    }
    return said.filter(Boolean).join('; ');
  },
  chainOn(game, ctx) {
    const pid = ctx.targetControllers?.[0], spell = game.objects.get(ctx.stackUid);
    if (!pid || !spell || game.playerById(pid)?.lost) return null;
    const lands = field(game).filter((o) => o.controller === pid && /\bLand\b/.test(characteristics(game, o).type)).map((o) => o.uid);
    if (!lands.length) return null;
    if (!ctx.answer) return wait(pid, `${ctx.name}: sacrifice a land to copy it?`, [{ value: 'no', label: "Don't copy it" }, ...lands.map((u) => opt(game, u))], 1, 1);
    const o = at(game, answer(ctx).find((u) => lands.includes(u)));
    if (!o) return `${game.playerName(pid)} didn't copy it`;
    moveObject(game, o, 'graveyard', { by: pid, quiet: true, sacrifice: true });
    retarget(game, copyFor(game, spell, game.playerById(pid), ctx.name), ctx.name);
    return `${game.playerName(pid)} sacrificed ${game.cardName(o)} and copied ${ctx.name}`;
  },
  targetMe(game, ctx) {
    const it = game.objects.get(ctx.targets?.[0]), me = at(game, ctx.source);
    if (it?.zone !== 'stack' || !me) return null;
    const name = game.cardName(it), part = targetedParts(scriptFor(game, it))[0];
    if (!part || part.target2 || it.targets?.length !== 1 || !legalTargets(game, it, part, it.controller).includes(me.uid)) return `${name} can't target ${game.cardName(me)}, so it keeps its target`;
    it.targets = [me.uid];
    record(game, { type: 'targeted', uid: me.uid, by: it.controller, spell: it.uid });
    return `${name} now targets ${game.cardName(me)}`;
  },
  targetMayDraw(game, ctx, n) {
    const pid = (ctx.targets || []).find((t) => game.playerById(t));
    if (!pid) return null;
    if (!ctx.answer) return wait(pid, `${ctx.name}: draw a card?`, [{ value: 'yes', label: 'Draw a card', primary: true }, { value: 'no', label: "Don't draw" }], 1, 1);
    if (answer(ctx)[0] !== 'yes') return `${game.playerName(pid)} didn't draw`;
    drawCards(game, pid, n, { by: null, source: ctx });
    return `${game.playerName(pid)} drew a card`;
  },
  // Animate Dead (the card its spell targeted) and Necromancy (its trigger's target; it becomes an Aura)
  raise(game, ctx) {
    const me = at(game, ctx.source);
    if (!me) return null;
    const card = game.objects.get(me.raising ?? ctx.targets?.[0]), name = game.cardName(me);
    delete me.raising;
    const obj = card?.zone === 'graveyard' ? toBattlefield(game, card, ctx.controller) : null;
    if (!obj) { moveObject(game, me, 'graveyard', { by: null, quiet: true }); return `${name} has no creature card to return`; }
    if (!/\bAura\b/.test(characteristics(game, me).type)) me.addTypes = [...(me.addTypes || []), 'Aura'];
    me.attachedTo = obj.uid;
    obj.raisedBy = me.uid;
    return `${game.cardName(obj)} returned to the battlefield under ${game.playerName(ctx.controller)}'s control with ${name} attached`;
  },
  sacRaised(game, ctx) {
    const o = field(game).find((x) => x.raisedBy === ctx.source);
    if (!o) return null;
    moveObject(game, o, 'graveyard', { by: o.controller, quiet: true, sacrifice: true });
    return `${game.playerName(o.controller)} sacrificed ${game.cardName(o)}`;
  },
  kayaReturn(game, ctx) {
    const o = game.objects.get(ctx.event?.uid);
    if (!o || !['graveyard', 'exile'].includes(o.zone)) return null;
    const obj = toBattlefield(game, o, ctx.controller);
    return obj ? `${game.cardName(obj)} returned to the battlefield under ${game.playerName(ctx.controller)}'s control` : null;
  },
  blinkOwner(game, ctx) {
    const o = at(game, ctx.targets?.[0]);
    if (!o) return null;
    const name = game.cardName(o), { obj } = moveObject(game, o, 'exile', { by: null, quiet: true });
    if (obj?.zone !== 'exile') return `${name} was exiled`;
    toBattlefield(game, obj, obj.owner);
    return `${name} was exiled and returned`;
  },
  harness(game, ctx) { const o = at(game, ctx.source); if (o) o.harnessed = true; return o ? `${game.cardName(o)} is harnessed` : null; },
  hearthAndHome(game, ctx) {
    const s = st(game, ctx, 'hearth'), pid = ctx.controller;
    if (!s.began) {
      s.began = true;
      const o = at(game, ctx.targets?.[0]);
      if (o) { s.name = game.cardName(o); s.ex = moveObject(game, o, 'exile', { by: null, quiet: true }).obj?.uid; }
      ctx = { ...ctx, answer: null };
    }
    const basics = searchBlocked(game, pid) ? [] : zoneList(game, 'library', pid).filter((u) => /\bBasic\b.*\bLand\b/.test(typeOf(game, game.objects.get(u))));
    if (basics.length && !ctx.answer) return wait(searcherOf(game, pid), `${ctx.name}: search for a basic land card`, basics.map((u) => opt(game, u)), 0, 1, true);
    const u = answer(ctx).find((x) => basics.includes(x));
    const back = [game.objects.get(s.ex), game.objects.get(u)].filter((o) => o && ['exile', 'library'].includes(o.zone)).map((o) => (o.zone === 'library' && searchAgent(game, pid) ? foundMove(game, pid, o).obj : toBattlefield(game, o, pid))).filter(Boolean);
    shuffleLibrary(game, pid);
    return back.length ? `${back.map((o) => game.cardName(o)).join(' and ')} entered the battlefield` : s.name ? `${s.name} was exiled` : null;
  },
  // Arena of Glory: "If any of that mana is spent on a creature spell, it gains haste until end of turn." (mana.js spendRiot)
  addManaHaste(game, ctx, colors) {
    const p = game.playerById(ctx.controller);
    for (const c of colors) {
      p.manaPool[c] = (p.manaPool[c] || 0) + 1;
      const r = (p.manaRiot ||= []).find((x) => x.c === c && x.haste);
      if (r) r.n += 1; else p.manaRiot.push({ c, n: 1, haste: true });
    }
    return `${p.name} added ${colors.map((c) => `{${c}}`).join('')} (a creature spell it pays for gains haste)`;
  },
  nextImprovise(game, ctx) {
    const p = game.playerById(ctx.controller);
    p.nextImprovise = game.turn?.number;
    return `${p.name}'s next spell this turn has improvise`;
  },
}; }
