// Effects: destroying, exiling, sacrificing, bouncing and taking control of permanents.
// Part of the EFFECTS table (game/effects.js, which merges this file in); split out of effects.js on 25 Dec 2026.
import { moveObject, setController, shuffleLibrary, zoneList, drawCards } from './zones.js';
import { hasKeyword, characteristics } from './layers.js';
import { record } from './triggers.js';
import { sacOk } from './effects-widen6.js';
import { matches, manaValueOf } from './targets-filter.js';
import { who, objOf, pl, EFFECTS, shieldStops, regenStops, gainLifeFor, isPlayerId, eachPlayerPicks, shielded, markPaid } from './effects.js';

const noRegenFrom = (game, ctx) => /can['’]t be regenerated/i.test(game.card(game.objects.get(ctx.stackUid)?.card ?? game.objects.get(ctx.source)?.card)?.text || '');

export function removalEffects() { return {
  // "Target creature's controller sacrifices it" (Sarkhan the Mad): { sacrificeIt: true, to: 'target' }
  sacrificeIt(game, ctx, _v, eff) {
    const out = [];
    for (const t of who(game, ctx, eff.to || 'target')) {
      const o = objOf(game, t);
      if (!o || o.zone !== 'battlefield') continue;
      moveObject(game, o, 'graveyard', { by: o.controller, quiet: true, sacrifice: true });
      out.push(`${game.playerName(o.controller)} sacrificed ${game.cardName(o)}`);
    }
    return out.join('; ') || null;
  },
  // Sandfall Cell: "Each player loses N life unless they sacrifice …": the ones who didn't, after a sacrificeEach.
  loseIfNoSacrifice(game, ctx, n) {
    const by = game.objects.get(ctx.stackUid)?.sacrificedBy || [];
    const pids = game.players.filter((x) => !x.lost && !by.includes(x.id)).map((x) => x.id);
    for (const pid of pids) { const q = pl(game, pid); q.life -= n; q.lostLifeThisTurn = true; }
    return pids.length ? `${pids.map((pid) => game.playerName(pid)).join(', ')} lost ${n} life` : null;
  },
  discardIfNoSacrifice(game, ctx, n, eff) {
    const by = game.objects.get(ctx.stackUid)?.sacrificedBy || [];
    const pids = game.players.filter((x) => !x.lost && !by.includes(x.id)).map((x) => x.id);
    if (!pids.length) return null;
    return EFFECTS.discard(game, ctx, n, { ...eff, discard: n, to: `pids:${pids.join(',')}` });
  },
  exileIfDies(game, ctx, _v, eff) {
    for (const t of who(game, ctx, eff.to)) { const o = objOf(game, t); if (o?.zone === 'battlefield') { o.temp ||= {}; o.temp.exileIfDies = true; } }
    return null;
  },
  destroy(game, ctx, v, eff) {
    const out = [];
    const xMax = v?.firstX ? (game.objects.get(ctx.stackUid)?.x || 0) : Infinity, gone = [], byWhom = [];
    for (const t of who(game, ctx, eff.to).slice(0, xMax)) {
      const o = objOf(game, t);
      if (!o || o.zone !== 'battlefield') continue;
      if (hasKeyword(game, o, 'indestructible')) { out.push(`${game.cardName(o)} is indestructible`); continue; }
      if (shieldStops(game, o)) { out.push(`a shield counter came off ${game.cardName(o)} instead`); continue; }
      if (regenStops(game, o, noRegenFrom(game, ctx))) { out.push(`${game.cardName(o)} regenerated`); continue; }
      gone.push(o.uid); byWhom.push(o.controller);
      if (game.turn && o.controller !== ctx.controller && !characteristics(game, o).creature) (game.turn.oppDestroyedNoncreature ||= {})[o.controller] = true; // Cobra Trap
      moveObject(game, o, 'graveyard', { by: null, quiet: true });
      out.push(`destroyed ${game.cardName(o)}`);
    }
    game.lastDestroyed = gone; game.lastDestroyedBy = byWhom; // "for each creature destroyed this way"
    return out.join(', ') || null;
  },
  // "Gain control of target creature": { gainControl: true } for good, 'eot' until end of turn, 'source'
  // for as long as you control the source (nothing happens if you no longer do).
  gainControl(game, ctx, v, eff) {
    const src = game.objects.get(ctx.source);
    if (v === 'source' && !(src?.zone === 'battlefield' && src.controller === ctx.controller)) return null;
    const out = [];
    for (const t of who(game, ctx, eff.to)) {
      const o = objOf(game, t);
      if (!o || o.zone !== 'battlefield') continue;
      if (!setController(game, o, ctx.controller, { until: v === 'eot' ? 'eot' : v === 'nextTurn' ? { pid: ctx.controller, after: game.turn?.number ?? 0 } : null, link: v === 'source' ? src.uid : null })) continue;
      out.push(`gained control of ${game.cardName(o)}${v === 'nextTurn' ? ' until the end of their next turn' : v === 'eot' ? ' until end of turn' : v === 'source' ? ` while they control ${game.cardName(src)}` : ''}`);
    }
    return out.join(', ') || null;
  },
  // Chaos Warp: the owner shuffles the target into their library, then reveals the top card; a
  // permanent card goes onto the battlefield.
  chaosWarp(game, ctx) {
    const out = [];
    for (const t of ctx.targets) {
      const o = objOf(game, t);
      if (!o || o.zone !== 'battlefield') continue;
      const owner = o.owner;
      const name = game.cardName(o);
      moveObject(game, o, 'library', { by: null, quiet: true });
      shuffleLibrary(game, owner);
      const top = game.objects.get(zoneList(game, 'library', owner)[0]);
      const card = top && game.card(top.card);
      let said = `${name} was shuffled into ${game.playerName(owner)}'s library`;
      if (card) {
        said += `; they revealed ${card.name}`;
        if (/\b(Artifact|Creature|Enchantment|Land|Planeswalker|Battle)\b/.test(card.type || '')) { moveObject(game, top, 'battlefield', { by: null, quiet: true, controller: owner }); said += ' and put it onto the battlefield'; }
      }
      out.push(said);
    }
    return out.join(', ') || null;
  },
  // Destroy every permanent of a type ("Destroy all creatures").
  // { destroyAll: 'Creature' } (a type word) or { destroyAll: { filter } } ("creatures with mana value 3 or less")
  destroyAll(game, ctx, type) {
    // a spell's "all other creatures": other than the tokens it just made (Martial Coup)
    const made = typeof type === 'object' && /\bother\b/.test(type.filter) ? game.objects.get(ctx.stackUid)?.createdAll || [] : [];
    const all = game.zones.battlefield.map((u) => game.objects.get(u)).filter((o) => !made.includes(o.uid) && (typeof type === 'object' ? matches(game, type.filter, o, { controller: ctx.controller, source: ctx.source }) : new RegExp(`\\b${type}\\b`, 'i').test(characteristics(game, o).type)));
    // "with power greater than target creature's power" (Fell the Mighty): { filter, powerAbove: 'target' }
    const above = typeof type === 'object' && type.powerAbove === 'target' ? (() => { const t = game.objects.get(ctx.targets?.[0]); return t?.zone === 'battlefield' ? (characteristics(game, t).power || 0) : null; })() : undefined;
    if (above === null) return 'its target is gone: nothing is destroyed';
    const noRegen = noRegenFrom(game, ctx), regen = [];
    const gone = all.filter((o) => (above === undefined || (characteristics(game, o).power || 0) > above) && !hasKeyword(game, o, 'indestructible') && !shieldStops(game, o) && !(regenStops(game, o, noRegen) && regen.push(o)));
    game.lastDestroyedBy = gone.map((o) => o.controller); // "its controller creates …" (abilities.js tokenEachDestroyed)
    for (const o of gone) moveObject(game, o, 'graveyard', { by: null, quiet: true });
    game.lastDestroyedNontoken = gone.filter((o) => !o.token).length; // Blood Money
    game.lastDestroyed = gone.map((o) => o.uid); // "for each permanent destroyed this way" (targets-filter.js countOf)
    // "You gain 1 life for each creature destroyed this way" (Fumigate): { filter, gainEach: 1 }
    const gain = typeof type === 'object' && type.gainEach ? gainLifeFor(game, ctx.controller, gone.length * type.gainEach) : '';
    // "Draw a card for each creature destroyed this way" (Decree of Pain): { filter, drawEach: 1 }
    if (typeof type === 'object' && type.drawEach && gone.length) drawCards(game, ctx.controller, gone.length * type.drawEach);
    return (gone.length ? `destroyed ${gone.map((o) => game.cardName(o)).join(', ')}` : 'nothing to destroy') + (regen.length ? `, ${regen.map((o) => game.cardName(o)).join(', ')} regenerated` : '') + gain;
  },
  // "Exile all artifacts": { exileAll: { filter } }
  exileAll(game, ctx, { filter }) {
    const all = game.zones.battlefield.map((u) => game.objects.get(u)).filter((o) => matches(game, filter, o, { controller: ctx.controller, source: ctx.source }));
    for (const o of all) moveObject(game, o, 'exile', { by: null, quiet: true });
    if (all.length) record(game, { type: 'exiledPermanents', pid: ctx.controller, n: all.length }); // Hero of Bretagard
    return all.length ? `exiled ${all.map((o) => game.cardName(o)).join(', ')}` : 'nothing to exile';
  },
  // "Discard N cards" (you, or `to`: target player / each opponent): each chooses from their hand.
  // Discard N: you, or `to` (target player, each opponent, the player dealt damage). Each player picks
  // their own; a hand no bigger than N is discarded whole.
  // "Put two cards from your hand on top of your library in any order." (Brainstorm): the first picked ends on top
  putBack(game, ctx, n, eff) {
    const pids = who(game, ctx, eff.to || 'you').filter((t) => isPlayerId(game, t));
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
    return eachPlayerPicks(game, ctx, pids, n, {
      options: (pid) => zoneList(game, 'hand', pid),
      prompt: (k) => eff.bottom ? `${ctx.name}: put ${k === 1 ? 'a card' : `${k} cards`} from your hand on the bottom of your library` : `${ctx.name}: put ${k === 1 ? 'a card' : `${k} cards`} from your hand on top of your library (the first you pick ends on top)`,
      apply: (pid, picked) => {
        // `bottom`: "put a card from your hand on the bottom of your library" (Mordenkainen +2)
        if (eff.bottom) for (const u of picked) moveObject(game, game.objects.get(u), 'library', { index: -1, by: pid, quiet: true });
        else for (const u of [...picked].reverse()) moveObject(game, game.objects.get(u), 'library', { index: 0, by: pid, quiet: true });
        return `${game.playerName(pid)} put ${picked.length === 1 ? 'a card' : `${picked.length} cards`} from their hand on ${eff.bottom ? 'the bottom' : 'top'} of their library`;
      },
    });
  },
  // "Each opponent sacrifices a creature" (an edict): { sacrificeEach: { filter, n } } with `to`
  // eachOpponent / eachPlayer / target. Each player picks from what they control.
  sacrificeEach(game, ctx, spec, eff) {
    const pids = who(game, ctx, eff.to || 'eachOpponent').filter((t) => isPlayerId(game, t) && !shielded(game, ctx, t));
    return eachPlayerPicks(game, ctx, pids, spec.n || 1, {
      options: (pid) => game.zones.battlefield.filter((u) => { const o = game.objects.get(u); return o.controller === pid && sacOk(game, spec.filter, o, { controller: pid, source: ctx.source }); }),
      optional: !!eff.mark && !eff.must,
      prompt: (k) => `${ctx.name}: sacrifice ${k === 1 ? `a ${spec.label || 'permanent'}` : `${k} ${spec.label || 'permanent'}s`}`,
      apply: (pid, picked) => {
        const names = picked.map((u) => game.cardName(game.objects.get(u)));
        if (picked.length) { const so0 = ctx.stackUid && game.objects.get(ctx.stackUid); if (so0) (so0.sacrificedBy ||= []).push(pid); }
        // what was sacrificed, as it last was ("You gain life equal to that creature's toughness")
        const so = ctx.stackUid && game.objects.get(ctx.stackUid);
        if (so) so.sacrificed = [...(so.sacrificed || []), ...picked.map((u) => { const c = characteristics(game, game.objects.get(u)); return { power: c.power || 0, toughness: c.toughness || 0, mv: manaValueOf(game, game.objects.get(u)) }; })];
        for (const u of picked) { const { obj } = moveObject(game, game.objects.get(u), 'graveyard', { by: pid, quiet: true, sacrifice: true }); if (so && obj) (so.sacrificedCards ||= []).push(obj.uid); }
        if (picked.length) markPaid(game, ctx, eff);
        return `${game.playerName(pid)} sacrificed ${names.join(', ')}`;
      },
    });
  },
  // Exile; { exile: 'untilSourceLeaves' } (Oblivion Ring) returns it when the source leaves the
  // battlefield, and does nothing if the source already has.
  exile(game, ctx, v, eff) {
    const out = [];
    const until = v === 'untilSourceLeaves' || v === 'untilTarget2Leaves';
    const anchor = v === 'untilTarget2Leaves' ? ctx.targets?.[1] : ctx.source; // "until target enchantment you control leaves the battlefield" (Calix)
    if (until && game.objects.get(anchor)?.zone !== 'battlefield') return `${v === 'untilTarget2Leaves' ? 'the other target' : 'its source'} is gone: nothing is exiled`;
    let fromField = 0;
    for (const t of who(game, ctx, eff.to)) {
      const o = objOf(game, t);
      if (!o || isPlayerId(game, t)) continue;
      if (o.zone === 'battlefield') fromField += 1;
      const { obj } = moveObject(game, o, 'exile', { by: null, quiet: true });
      if (until && obj && !o.token) obj.exiledUntil = anchor;
      if (obj && ctx.source && !o.token) obj.exiledWith = ctx.source; // "cards exiled with it" (borrowed.js)
      if (eff.castable && obj && !o.token) obj.playableBy = { pid: ctx.controller, turn: game.turn?.number, whileExiled: true, anyMana: true }; // Hostage Taker
      out.push(`exiled ${game.cardName(o)}${until ? ` until ${game.cardName(game.objects.get(anchor))} leaves the battlefield` : ''}`);
    }
    if (fromField) record(game, { type: 'exiledPermanents', pid: ctx.controller, n: fromField }); // Hero of Bretagard
    return out.join(', ') || null;
  },
  // Return target card from a graveyard to its owner's hand.
  toHand(game, ctx, _v, eff) {
    const out = [], sp = eff.to === 'self' && game.objects.get(ctx.stackUid);
    if (sp?.zone === 'stack' && !sp.ability) { sp.backToHand = true; return null; } // "return ~ to its owner's hand": as it finishes resolving (Pulse of the Fields)
    for (const t of who(game, ctx, eff.to)) {
      const o = objOf(game, t);
      if (!o || isPlayerId(game, t)) continue;
      moveObject(game, o, 'hand', { by: null, quiet: true });
      out.push(`${game.cardName(o)} returned to ${game.playerName(o.owner)}'s hand`);
    }
    return out.join(', ') || null;
  },
  // Exile target permanent, then return it to the battlefield under your control (Restoration Angel).
  blink(game, ctx) {
    const out = [];
    for (const t of ctx.targets) {
      const o = objOf(game, t);
      if (!o || o.zone !== 'battlefield') continue;
      const { obj } = moveObject(game, o, 'exile', { by: null, quiet: true });
      if (obj) moveObject(game, obj, 'battlefield', { by: null, quiet: true, controller: ctx.controller });
      out.push(`${game.cardName(o)} was exiled and returned`);
    }
    return out.join(', ') || null;
  },
  sacrifice(game, ctx) {
    const o = game.objects.get(ctx.source);
    if (!o || o.zone !== 'battlefield' || o.controller !== ctx.controller) return null;
    moveObject(game, o, 'graveyard', { by: null, quiet: true, sacrifice: true });
    return `${game.cardName(o)} was sacrificed`;
  },
  // "The player to your right gains control of this artifact." (Hithlain Rope) { passControl: 'rightPlayer' }
  passControl(game, ctx, to) {
    const o = game.objects.get(ctx.source);
    const pid = who(game, ctx, to)[0];
    if (!o || o.zone !== 'battlefield' || !pid || pid === o.controller) return null;
    setController(game, o, pid);
    return `${game.playerName(pid)} gained control of ${game.cardName(o)}`;
  },
  // Put a card into its owner's library: { tuck: 'bottom' | 'top', to: 'self' | 'target' } ("put The Balrog on
  // the bottom of its owner's library"; "put target instant or sorcery card from your graveyard on top of your library").
  tuck(game, ctx, where, eff) {
    const out = [];
    for (const t of who(game, ctx, eff.to || 'self')) {
      const o = objOf(game, t);
      if (!o || isPlayerId(game, t) || o.zone === 'library') continue;
      const at = where === 'lastRoll' ? game.lastRoll?.result ?? 0 : { top: 0, second: 1, third: 2, fourth: 3, fifth: 4 }[where] ?? -1; // 'lastRoll': "just beneath the top X cards" (Underdark Rift)
      moveObject(game, o, 'library', { by: null, quiet: true, index: at });
      out.push(`put ${game.cardName(o)} ${at < 0 ? 'on the bottom of' : at === 0 ? 'on top of' : `${where} from the top of`} its owner's library`);
    }
    return out.join(', ') || null;
  },
  // "Destroy all Equipment attached to that creature" (Fires of Mount Doom): { destroyAttached: 'Equipment' }
  destroyAttached(game, ctx, kind, eff) {
    const out = [];
    for (const t of who(game, ctx, eff.to)) {
      for (const o of game.zones.battlefield.map((u) => game.objects.get(u)).filter((x) => x.attachedTo === t && new RegExp(`\\b${kind}\\b`).test(characteristics(game, x).type))) {
        if (hasKeyword(game, o, 'indestructible')) continue;
        moveObject(game, o, 'graveyard', { by: null, quiet: true });
        out.push(`destroyed ${game.cardName(o)}`);
      }
    }
    return out.join(', ') || null;
  },
  // "Return all creatures that aren't of the chosen type to their owners' hands": { bounceAll: filter }
  bounceAll(game, ctx, filter) {
    const all = game.zones.battlefield.map((u) => game.objects.get(u)).filter((o) => matches(game, filter, o, ctx));
    for (const o of all) moveObject(game, o, 'hand', { by: null, quiet: true });
    return all.length ? `returned ${all.map((o) => game.cardName(o)).join(', ')} to their owners' hands` : 'nothing to return';
  },
  // "When ~ dies, return it to its owner's hand" / "… to the battlefield": { returnDied: 'hand' |
  // 'battlefield' | 'battlefieldTapped' }; nothing if the card has left the graveyard.
  // "return this card to its owner's hand" from a trigger about something else (Angelic Destiny):
  // the source card, now in a graveyard.
  returnSource(game, ctx) {
    const card = game.objects.get(ctx.stackUid)?.card;
    const src = game.objects.get(ctx.source);
    const o = src?.zone === 'graveyard' ? src : game.players.flatMap((p) => zoneList(game, 'graveyard', p.id)).map((u) => game.objects.get(u)).filter((x) => x?.card === card).at(-1);
    if (!o || o.zone !== 'graveyard') return null;
    moveObject(game, o, 'hand', { by: null, quiet: true });
    return `${game.cardName(o)} returned to ${game.playerName(o.owner)}'s hand`;
  },
  // The resolving spell is exiled instead of going to the graveyard ("Exile Travel Through Caradhras").
  exileSpell(game, ctx) {
    const st = game.objects.get(ctx.stackUid);
    if (st && !st.ability) st.exileAfter = true;
    return null;
  },
  // Palace Jailer: { exileUntilMonarch: true } exiles the target until an opponent becomes the monarch.
  exileUntilMonarch(game, ctx) {
    const out = [];
    for (const t of who(game, ctx, 'target')) {
      const o = objOf(game, t);
      if (!o || o.zone !== 'battlefield') continue;
      const name = game.cardName(o);
      const { obj } = moveObject(game, o, 'exile', { by: null, quiet: true });
      if (obj) obj.untilMonarchOpp = { pid: ctx.controller };
      out.push(`${name} exiled until an opponent becomes the monarch`);
    }
    return out.join(', ') || null;
  },
  // "Return that card to the battlefield at the beginning of the next end step" (Daretti's emblem): the
  // card the trigger is about, remembered by uid. { returnAtEndStep: true }
  // { returnAtEndStep: 'hand' }: to its owner's hand instead (The Scarab God)
  returnAtEndStep(game, ctx, how) {
    const uid = ctx.event?.newUid ?? ctx.event?.uid;
    const o = uid && game.objects.get(uid);
    if (!o || o.zone !== 'graveyard') return null;
    const hand = how === 'hand';
    (game.delayed ||= []).push({ step: 'end', afterTurn: -1, controller: ctx.controller, card: o.card, do: [{ returnUid: hand ? { uid, to: 'hand' } : uid }], text: `${ctx.name}: return ${game.cardName(o)} to ${hand ? "its owner's hand" : 'the battlefield'}` });
    return `${game.cardName(o)} returns at the beginning of the next end step`;
  },
  returnUid(game, ctx, v) {
    const uid = v?.uid ?? v;
    const o = game.objects.get(uid);
    if (!o || o.zone !== 'graveyard') return 'it has left the graveyard';
    if (v?.to === 'hand') { moveObject(game, o, 'hand', { by: null, quiet: true }); return `${game.cardName(o)} returned to its owner's hand`; }
    moveObject(game, o, 'battlefield', { by: null, quiet: true, controller: o.owner });
    return `${game.cardName(o)} returned to the battlefield`;
  },
}; }
