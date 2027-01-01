// Effects: counters, power and toughness, tokens, keywords, tapping, Auras and Equipment, and permanents that change what they are.
// Part of the EFFECTS table (game/effects.js, which merges this file in); split out of effects.js on 25 Dec 2026.
import { extraMutagens, extraSquirrels, extraThopters } from './replacements.js';
const moreMutagens = (game, ctx, pid) => { const n = extraMutagens(game, pid); if (n) EFFECTS.createToken(game, { ...ctx, controller: pid }, { kind: 'Mutagen', n }, { noExtraFood: true }); };
const moreThopters = (game, ctx, pid) => { const n = extraThopters(game, pid); if (n) EFFECTS.createToken(game, { ...ctx, controller: pid }, { name: 'Thopter', pt: [1, 1], colors: [], types: 'Token Artifact Creature — Thopter', keywords: ['flying'], text: 'Flying', n }, { noExtraFood: true }); };
import { noteHurt } from './tally.js';
import { becomeCopy, zoneList, moveObject, newObject, cleanType, creatureTypesOf } from './zones.js';
import { scriptByName } from '../cards/registry.js';
import { isCreature, characteristics, copyOf } from './layers.js';
import { targetName } from './targets.js';
import { record, untapOne } from './triggers.js';
import { matches, withAmounts } from './targets-filter.js';
import { tokenSpec } from '../cards/tokens.js';
import { normCounterKind } from '../../public/counters.js';
import { putCounters, playerCountersAfter } from './counters.js';
import { staticsOf } from './statics.js';
import { tokensMade, oneOfEach } from './abilities.js';
import { noteBend } from './effects-bend.js';
import { sourceName, who, objOf, isPlayerId, pl, EFFECTS, eachPlayerPicks } from './effects.js';

function noteSource(game, o, ctx, entry) {
  const from = sourceName(game, ctx);
  if (from) (o.temp.from ||= []).push({ ...entry, from, ...(ctx?.source && { uid: ctx.source }) });
}

export function permanentEffects() { return {
  // "Until your next turn, prevent all damage target permanent would deal" (Gideon of the Trials): { pacify: true }
  pacify(game, ctx, _v, eff) {
    const out = [];
    for (const t of who(game, ctx, eff.to || 'target')) {
      const o = objOf(game, t);
      if (!o || o.zone !== 'battlefield') continue;
      o.pacified = { pid: ctx.controller, after: game.turn?.number ?? 0 };
      out.push(`${game.cardName(o)} deals no damage until ${game.playerName(ctx.controller)}'s next turn`);
    }
    return out.join('; ') || null;
  },
  // "It doesn't untap during its controller's next untap step" (Tamiyo): { skipNextUntap: true }
  skipNextUntap(game, ctx, _v, eff) {
    const out = [];
    for (const t of who(game, ctx, eff.to || 'target')) { const o = objOf(game, t); if (o?.zone === 'battlefield') { o.skipNextUntap = true; out.push(`${game.cardName(o)} won't untap next time`); } }
    return out.join('; ') || null;
  },
  // "Double the number of each kind of counter on each …" (Ultimate Spider-Man): { doubleCounters: '<filter>' }
  // With `to` (and `doubleCounters: true`): on those permanents ("double the number of +1/+1 counters on
  // target creature", Primordial Hydra on itself). `kind` keeps it to one kind of counter.
  doubleCounters(game, ctx, filter, eff = {}) {
    let n = 0;
    const aimed = eff.to || (filter === true && 'target');
    const only = aimed ? new Set(who(game, ctx, aimed).map((t) => objOf(game, t)?.uid).filter(Boolean)) : null;
    for (const u of game.zones.battlefield) {
      const o = game.objects.get(u);
      if (!o.counters || (only ? !only.has(u) : !matches(game, filter, o, { controller: ctx.controller, source: ctx.source }))) continue;
      for (const k of Object.keys(o.counters)) if (o.counters[k] > 0 && (!eff.kind || eff.kind === k)) { o.counters[k] *= 2; n++; }
    }
    return n ? `doubled the counters on ${n === 1 ? 'one permanent' : 'its permanents'}` : 'no counters to double';
  },
  // "Double target creature's power and toughness until end of turn" (rule 701.10e: it gets +X/+X, X its
  // power and toughness; a negative power gets −X): { doublePT: { toughness: bool, times: n } }, `to`.
  doublePT(game, ctx, spec, eff) {
    const sp = spec && typeof spec === 'object' ? spec : {};
    const list = who(game, ctx, eff.to).map((t) => objOf(game, t)).filter((o) => o?.zone === 'battlefield' && isCreature(game, o));
    for (const o of list) for (let i = 0; i < (sp.times || 1); i++) {
      const c = characteristics(game, o);
      (o.temp.pump ||= []).push([c.power || 0, sp.toughness ? c.toughness || 0 : 0]);
    }
    const what = sp.toughness ? 'power and toughness' : 'power';
    return list.length ? `${list.map((o) => game.cardName(o)).join(', ')} ${list.length === 1 ? 'has its' : 'have their'} ${what} doubled${sp.times > 1 ? ` ${sp.times} times` : ''} until end of turn` : null;
  },
  transformSelf(game, ctx) {
    const o = game.objects.get(ctx.source);
    if (!o || o.zone !== 'battlefield' || (game.card(o.card)?.faces?.length || 0) < 2) return null;
    o.face = o.face ? 0 : 1;
    game.emit('transform', { uid: o.uid, face: o.face, text: `${ctx.name} transformed into ${game.cardName(o)}.` }, { by: null, manual: false });
    return `transformed into ${game.cardName(o)}`;
  },
  // "This artifact becomes a copy of target artifact, creature, enchantment, or land until end of turn"
  // (Mirage Mirror): { becomeCopy: { until: 'eot' | 'yourTurn' | null, keywords, notLegendary, pt }, to
  // (what changes, 'self' by default), of (what it copies, 'target' by default; 'target2' for a second target) }.
  becomeCopy(game, ctx, spec, eff) {
    const src = objOf(game, who(game, ctx, eff.of || 'target').find((t) => !isPlayerId(game, t)));
    if (!src || !['battlefield', 'graveyard', 'exile'].includes(src.zone)) return null;
    const out = who(game, ctx, eff.to || 'self').map((t) => objOf(game, t)).filter((o) => o?.zone === 'battlefield' && o.uid !== src.uid)
      .map((o) => becomeCopy(game, o, src, spec && typeof spec === 'object' ? spec : {}, ctx.controller));
    return out.join(', ') || null;
  },
  // Tap or untap the target: { tap: true } / { tap: false }.
  // Monstrosity N (rule 701.37): if ~ isn't monstrous, put N +1/+1 counters on it and it becomes
  // monstrous ("When ~ becomes monstrous" triggers). 'X': the X paid for the ability.
  monstrosity(game, ctx, v) {
    const o = game.objects.get(ctx.source);
    if (!o || o.zone !== 'battlefield') return null;
    if (o.monstrous) return `${game.cardName(o)} is already monstrous`;
    const n = v === 'X' ? (game.objects.get(ctx.stackUid)?.x ?? ctx.x ?? 0) : v === 'lastRoll' ? game.lastRoll?.result ?? 0 : Number(v) || 0; // 'lastRoll': Clay Golem
    const put = putCounters(game, o, '+1/+1', n, ctx.controller);
    o.monstrous = true;
    record(game, { type: 'monstrous', uid: o.uid, controller: o.controller, n }); // n: the X of "Monstrosity X" (Hydra Broodmaster)
    return `${game.cardName(o)} became monstrous${put ? ` with ${put} +1/+1 counter${put === 1 ? '' : 's'}` : ''}`;
  },
  tap(game, ctx, v, eff) {
    const out = [];
    for (const t of who(game, ctx, eff.to)) {
      const o = objOf(game, t);
      if (!o || o.zone !== 'battlefield') continue;
      if (v === false && o.tapped) record(game, { type: 'untapped', uid: o.uid, controller: o.controller }); // Key to the City
      o.tapped = v !== false;
      out.push(`${v === false ? 'untapped' : 'tapped'} ${game.cardName(o)}`);
    }
    return out.join(', ') || null;
  },
  // Counters: { addCounter: n } or { addCounter: { n, kind, morbid: n } } (morbid: that many instead
  // if a creature died this turn).
  addCounter(game, ctx, v, eff) {
    const spec = typeof v === 'object' ? v : { n: v };
    const kind = normCounterKind(spec.kind || '+1/+1');
    const n0 = spec.morbid != null && game.turn?.creatureDied ? spec.morbid : spec.n;
    const n = n0 && typeof n0 === 'object' ? withAmounts(game, n0, ctx) : n0; // { forEach }: "where X is the mana value of that spell" (Ride the Avalanche)
    const out = [];
    for (const t of who(game, ctx, eff.to)) {
      const o = objOf(game, t);
      if (!o || o.zone !== 'battlefield') continue;
      const put = putCounters(game, o, kind, n, ctx.controller);
      if (put && kind === '-1/-1') noteHurt(game, o);
      out.push(`${put} ${kind} counter${put === 1 ? '' : 's'} on ${game.cardName(o)}`);
    }
    return out.join(', ') || null;
  },
  // +X/+Y until end of turn.
  pump(game, ctx, [dp, dt], eff) {
    const out = [];
    for (const t of who(game, ctx, eff.to)) {
      const o = objOf(game, t);
      if (!o || o.zone !== 'battlefield') continue;
      (o.temp.pump ||= []).push([dp, dt]);
      if (dt < 0) noteHurt(game, o);
      noteSource(game, o, ctx, { pump: [dp, dt] });
      out.push(`${game.cardName(o)} gets ${dp >= 0 ? '+' : ''}${dp}/${dt >= 0 ? '+' : ''}${dt} until end of turn`);
    }
    return out.join(', ') || null;
  },
  // "put its counters on target creature you control": each kind the dead creature had (ctx.event.snap)
  countersFromEvent(game, ctx) {
    const had = ctx.event?.snap?.counters || {};
    const t = game.objects.get(ctx.targets?.[0]);
    if (!t || t.zone !== 'battlefield') return;
    const put = Object.entries(had).filter(([, n]) => n > 0).map(([k, n]) => `${putCounters(game, t, k, n, ctx.controller)} ${k}`);
    if (put.length) return `${game.cardName(t)} got ${put.join(', ')} counters`;
  },
  // Manifest: the top card of a library onto the battlefield face down, a 2/2 creature
  // ('targetController': the controller of what was targeted, Reality Shift). It's turned face up by hand.
  manifest(game, ctx, v) {
    const pid = v === 'targetController' ? ctx.targetControllers?.[0] : ctx.controller;
    if (!pid) return;
    const top = zoneList(game, 'library', pid)[0];
    if (!top) return;
    moveObject(game, game.objects.get(top), 'battlefield', { by: null, faceDown: true, controller: pid, quiet: true });
    game.emit('move', { text: `${game.playerName(pid)} manifested the top card of their library.` }, { by: null, manual: false });
  },
  // Create a token: { createToken: { name, pt, types, colors, text }, to: 'targetController' | 'you' }.
  // { createToken: { kind: 'Treasure', n, tapped } } for a predefined token (cards/tokens.js); a token
  // may carry its own `script` (an Equipment token's static, a creature token's trigger).
  createToken(game, ctx, raw, eff) {
    let spec = tokenSpec(raw);
    const pid = eff.to === 'targetController' ? ctx.targetControllers?.[0] : eff.to === 'target' ? ctx.targets?.find((t) => isPlayerId(game, t)) : ctx.controller;
    const p = pl(game, pid);
    if (!p) return null;
    // "Until end of turn, if one or more tokens would be created under your control, twice that many …" (Kaya, Geist Hunter)
    // and "If one or more tokens would be created under your control, twice that many …" as a static (Elspeth, Storm Slayer)
    const n = tokensMade(game, p.id, spec, (spec.n ?? 1) * (game.turn?.tokenDouble?.[p.id] ? 2 ** game.turn.tokenDouble[p.id] : 1) * 2 ** staticsOf(game, p.id).filter((s) => s.doubleTokens).length); // tokensMade: Primal Vigor, Xorn (abilities.js)
    if (!(n > 0)) return `${p.name} created no ${spec.name} tokens`; // "create X tokens" with X = 0
    // Divine Visitation: "If one or more creature tokens would be created under your control, that many 4/4 white Angel creature tokens with flying and vigilance are created instead."
    if (/\bCreature\b/.test(spec.types || 'Token Creature') && staticsOf(game, p.id).some((s) => s.tokensAreAngels)) {
      const keep = Object.fromEntries(['n', 'tapped', 'attacking', 'attackingPlayer', 'sacrificeAtEnd', 'sacrificeAtEndCombat', 'exileAtEnd', 'tempKeywords'].filter((k) => k in spec).map((k) => [k, spec[k]]));
      spec = { name: 'Angel', pt: [4, 4], colors: ['W'], types: 'Token Creature — Angel', keywords: ['flying', 'vigilance'], text: 'Flying, vigilance', ...keep };
    }
    for (let i = 0; i < n; i++) {
      const o = newObject(game, { card: null, owner: p.id, controller: p.id, zone: 'battlefield', token: { name: spec.name, pt: spec.pt || null, colors: spec.colors || [], types: spec.types || 'Token Creature', text: spec.text || '', keywords: spec.keywords || [], ...(spec.script && { script: spec.script }) } });
      game.zones.battlefield.push(o.uid);
      o.summoningSick = true; o.enteredTurn = game.turn?.number ?? 0;
      if (spec.tapped) o.tapped = true;
      // "tapped and attacking": the player the attack is going to (the trigger's, else the first defender)
      if (spec.attacking && game.combat) { o.tapped = !spec.notTapped; // notTapped: "that are attacking", not "tapped and attacking" (Parhelion II)
        o.attacking = spec.attackingPlayer ?? (ctx.event?.player && game.playerById(ctx.event.player) ? ctx.event.player : game.combat.defenders?.[0] ?? null); }
      if (spec.tempKeywords) o.temp.keywords = [...new Set([...(o.temp.keywords || []), ...spec.tempKeywords])]; // "That token gains haste until end of turn"
      if (spec.sacrificeAtEnd) (game.delayed ||= []).push({ step: 'end', afterTurn: -1, controller: p.id, card: null, do: [{ sacrificeUid: o.uid }], text: `${ctx.name}: sacrifice the ${spec.name} token` }); // mobilize: "Sacrifice it at the beginning of the next end step"
      if (spec.sacrificeAtEndCombat) o.sacrificeAtEndCombat = game.turn?.number ?? 0;
      if (spec.exileAtEnd) (game.delayed ||= []).push({ step: 'end', afterTurn: -1, controller: p.id, card: null, do: [{ exileUid: o.uid }], text: `${ctx.name}: exile the ${spec.name} token` }); // "Exile them at the beginning of the next end step"
      (game.trig ||= []).push({ type: 'move', from: null, to: 'battlefield', oldUid: null, newUid: o.uid, card: null, face: 0, controller: p.id, owner: p.id, token: true, creature: /\bCreature\b/.test(o.token.types), land: /\bLand\b/.test(o.token.types), keywords: spec.keywords || [], counters: {} });
      if (ctx.stackUid) { const st = game.objects.get(ctx.stackUid); if (st) { st.created = o.uid; (st.createdAll ||= []).push(o.uid); } } // "…, then attach this Equipment to it"; "destroy all other creatures"
    }
    // "If one or more tokens would be created under your control, those tokens plus an additional Food token are created instead." (Peregrin Took)
    for (const k of oneOfEach(game, p.id, spec)) EFFECTS.createToken(game, { ...ctx, controller: p.id }, { kind: k, n: spec.n ?? 1, oneOfEach: true }, { noExtraFood: true }); // Academy Manufactor (abilities.js)
    if (!eff?.noExtraFood && /\bArtifact\b/.test(spec.types || '')) moreThopters(game, ctx, p.id); // Stridehangar Automaton
    if (!eff?.noExtraFood) moreMutagens(game, ctx, p.id);
    const extra = eff?.noExtraFood ? 0 : staticsOf(game, p.id).filter((s) => s.extraFood).length;
    const food = extra ? EFFECTS.createToken(game, { ...ctx, controller: p.id }, { kind: 'Food', n: extra }, { noExtraFood: true }) : null;
    const sq = eff?.noExtraFood ? 0 : extraSquirrels(game, p.id); // Chatterfang
    if (sq) EFFECTS.createToken(game, { ...ctx, controller: p.id }, { name: 'Squirrel', pt: [1, 1], colors: ['G'], types: 'Token Creature — Squirrel', keywords: [], text: '', n: n * sq }, { noExtraFood: true });
    return `${p.name} created ${n === 1 ? 'a' : n}${spec.tapped ? ' tapped' : ''} ${spec.pt ? `${spec.pt.join('/')} ` : ''}${spec.name} token${n === 1 ? '' : 's'}${food ? ` (and ${extra === 1 ? 'a' : extra} Food)` : ''}`;
  },
  // Amass Zombies N: put N +1/+1 counters on an Army you control; with none, first create a 0/0 black
  // Zombie Army token. { amass: { type: 'Zombie', n } }
  amass(game, ctx, v) {
    // "Its controller amasses Goblins X" (Azog): { amass: { …, who: 'targetController' } }
    const p = pl(game, v.who === 'targetController' ? objOf(game, ctx.targets?.[0])?.controller ?? ctx.controller : ctx.controller);
    if (!p) return null;
    const n = withAmounts(game, v.n, ctx);
    let army = game.zones.battlefield.map((u) => game.objects.get(u)).find((o) => o.controller === p.id && /\bArmy\b/.test(characteristics(game, o).type) && isCreature(game, o));
    let made = '';
    if (!army) {
      army = newObject(game, { card: null, owner: p.id, controller: p.id, zone: 'battlefield', token: { name: `${v.type} Army`, pt: ['0', '0'], colors: ['B'], types: `Token Creature — ${v.type} Army`, text: '', keywords: [] } });
      game.zones.battlefield.push(army.uid);
      army.summoningSick = true; army.enteredTurn = game.turn?.number ?? 0;
      made = ` (a new ${v.type} Army token)`;
    }
    else if (!new RegExp(`\\b${v.type}\\b`).test(characteristics(game, army).type)) army.addTypes = [...(army.addTypes || []), v.type]; // "It's also a Zombie"
    putCounters(game, army, '+1/+1', n, p.id);
    if (made) (game.trig ||= []).push({ type: 'move', from: null, to: 'battlefield', oldUid: null, newUid: army.uid, card: null, face: 0, controller: p.id, owner: p.id, token: true, creature: true, land: false, keywords: [], counters: { ...army.counters } });
    if (ctx.stackUid) { const s = game.objects.get(ctx.stackUid); if (s) s.amassed = army.uid; }
    return `${p.name} amassed ${v.type}s ${n}${made}`;
  },
  // Until end of turn, the target has a keyword: { grantKeyword: 'unblockable' } (Rogue's Passage).
  grantKeyword(game, ctx, k, eff) {
    const out = [];
    for (const t of who(game, ctx, eff.to)) {
      const o = objOf(game, t);
      if (!o || o.zone !== 'battlefield') continue;
      o.temp.keywords = [...new Set([...(o.temp.keywords || []), k])];
      noteSource(game, o, ctx, { keyword: k });
      out.push(k === 'unblockable' ? `${game.cardName(o)} can't be blocked this turn` : `${game.cardName(o)} gains ${k} until end of turn`);
    }
    return out.join(', ') || null;
  },
  // "Untap all creatures you control" ({ untapAll: 'creature.you' }); with `to`, those (target, it).
  untapAll(game, ctx, filter, eff) {
    const list = eff.to ? who(game, ctx, eff.to).map((t) => objOf(game, t)) : game.zones.battlefield.map((u) => game.objects.get(u)).filter((o) => matches(game, filter, o, { controller: ctx.controller, source: ctx.source }));
    let n = 0;
    for (const o of list) if (o?.tapped) { untapOne(game, o); n++; }
    return n ? `untapped ${n === 1 ? game.cardName(list.find((o) => !o.tapped)) : `${n} permanents`}` : null;
  },
  // Attach the source (an Equipment) to the target.
  unattachSelf(game, ctx) { const o = game.objects.get(ctx.source); if (o?.zone !== 'battlefield' || !o.attachedTo) return null; o.attachedTo = null; return `${game.cardName(o)} is no longer attached`; }, // reconfigure
  attach(game, ctx) {
    const eq = game.objects.get(ctx.source);
    const t = objOf(game, ctx.targets[0]);
    if (!eq || eq.zone !== 'battlefield' || !t || t.zone !== 'battlefield') return null;
    eq.attachedTo = t.uid;
    return `${game.cardName(eq)} is now attached to ${game.cardName(t)}`;
  },
  // "Attach target Aura or Equipment you control to target creature you control." (Codsworth)
  attachTargets(game, ctx) {
    const [eq, t] = [ctx.targets[0], ctx.targets[1]].map((x) => objOf(game, x));
    if (!eq || eq.zone !== 'battlefield' || !t || t.zone !== 'battlefield' || !isCreature(game, t) || eq.uid === t.uid) return null;
    eq.attachedTo = t.uid;
    return `${game.cardName(eq)} is now attached to ${game.cardName(t)}`;
  },
  // "Create a 1/1 Ninja token, then attach this Equipment to it", living weapon, "amass Goblins 1,
  // then attach this Equipment to the amassed Army": { attachSelf: 'created' | 'amassed' }
  attachSelf(game, ctx, which) {
    const eq = game.objects.get(ctx.source);
    const st = ctx.stackUid && game.objects.get(ctx.stackUid);
    const t = st && game.objects.get(st[which]);
    if (!eq || eq.zone !== 'battlefield' || !t || t.zone !== 'battlefield' || !isCreature(game, t)) return null;
    eq.attachedTo = t.uid;
    return `${game.cardName(eq)} is now attached to ${game.cardName(t)}`;
  },
  // "Target creature has base power and toughness 5/5 until end of turn" (layer 7b, cleared at cleanup)
  basePt(game, ctx, pt, eff) {
    const out = [];
    for (const t of who(game, ctx, eff.to)) {
      const o = objOf(game, t);
      if (!o || o.zone !== 'battlefield') continue;
      if (eff.forever) { o.baseNow = [...pt]; out.push(`${game.cardName(o)} has base power and toughness ${pt[0]}/${pt[1]}`); continue; } // The Bears of Littjara
      o.temp = { ...o.temp, pt: [...pt] };
      out.push(`${game.cardName(o)} has base power and toughness ${pt[0]}/${pt[1]} until end of turn`);
    }
    return out.join(', ') || null;
  },
  // Devour: "As this enters, you may sacrifice any number of Foods. It enters with three times that many
  // +1/+1 counters on it." ({ devour: { filter, n, label } }: as it enters, by its trigger)
  devour(game, ctx, spec) {
    const src = game.objects.get(ctx.source);
    return eachPlayerPicks(game, ctx, [ctx.controller], 99, {
      optional: true,
      options: (pid) => game.zones.battlefield.filter((u) => { const o = game.objects.get(u); return u !== ctx.source && o.controller === pid && matches(game, spec.filter, o, { controller: pid, source: ctx.source }); }),
      prompt: () => `${ctx.name}: devour — sacrifice any number of ${spec.label || 'creatures'}`,
      apply: (pid, picked) => {
        for (const u of picked) moveObject(game, game.objects.get(u), 'graveyard', { by: pid, quiet: true, sacrifice: true });
        if (picked.length && src?.zone === 'battlefield') putCounters(game, src, '+1/+1', picked.length * (spec.n || 1), pid);
        return `${game.playerName(pid)} devoured ${picked.length}`;
      },
    });
  },
  // "Untap up to five lands." (Peregrine Drake): the controller's tapped lands, up to N of them
  untapLands(game, ctx, n) {
    const lands = game.zones.battlefield.map((u) => game.objects.get(u)).filter((o) => o.tapped && o.controller === ctx.controller && /\bLand\b/.test(characteristics(game, o).type)).slice(0, Number(n) || 0);
    for (const o of lands) untapOne(game, o);
    return lands.length ? `untapped ${lands.length} land${lands.length === 1 ? '' : 's'}` : null;
  },
  // "Bolster N": N +1/+1 counters on the creature you control with the least toughness (you choose among ties)
  bolster(game, ctx, n) {
    n = Number(n) || 0;
    const mine = game.zones.battlefield.map((u) => game.objects.get(u)).filter((o) => o.controller === ctx.controller && characteristics(game, o).creature);
    if (!n || !mine.length) return null;
    const least = Math.min(...mine.map((o) => characteristics(game, o).toughness || 0));
    const tied = mine.filter((o) => (characteristics(game, o).toughness || 0) === least);
    let pick = tied[0];
    if (tied.length > 1) {
      const ans = [].concat(ctx.answer ?? [])[0];
      if (!ans) return { wait: { pid: ctx.controller, kind: 'resolve', private: false, prompt: `${ctx.name}: bolster ${n} — which creature with the least toughness?`, options: tied.map((o) => ({ value: o.uid, label: game.cardName(o), card: o.card })), min: 1, max: 1 } };
      pick = tied.find((o) => o.uid === ans) || tied[0];
    }
    putCounters(game, pick, '+1/+1', n, ctx.controller);
    return `${game.cardName(pick)} got ${n} +1/+1 counter${n === 1 ? '' : 's'} (bolster ${n})`;
  },
  // Explore (a Map token): reveal the top card; a land goes to hand, otherwise a +1/+1 counter on the
  // creature and its controller may put the revealed card into their graveyard.
  explore(game, ctx, _v, eff) {
    const o = objOf(game, who(game, ctx, eff.to ?? (ctx.part.target ? 'target' : 'self'))[0]);
    if (!o || o.zone !== 'battlefield') return null;
    const p = pl(game, o.controller);
    if (!p) return null;
    const top = game.objects.get(zoneList(game, 'library', p.id)[0]);
    const name = game.cardName(o);
    if (ctx.answer) {
      putCounters(game, o, '+1/+1', 1, o.controller);
      const toYard = ctx.answer[0] === 'graveyard' && top;
      if (toYard) moveObject(game, top, 'graveyard', { by: null, quiet: true });
      return `${name} explored: a +1/+1 counter${toYard ? `, and ${game.cardName(top)} went to the graveyard` : ', the card stays on top'}`;
    }
    if (!top) { putCounters(game, o, '+1/+1', 1, o.controller); return `${name} explored (empty library): a +1/+1 counter`; }
    const card = game.card(top.card);
    game.emit('reveal', { pid: p.id, card: top.card, text: `${p.name} revealed ${card?.name || 'a card'} (explore).` }, { by: null, manual: false });
    if (/\bLand\b/.test(card?.type || '')) { moveObject(game, top, 'hand', { by: null, quiet: true }); return `${name} explored: ${card.name} went to ${p.name}'s hand`; }
    return { wait: { pid: p.id, kind: 'resolve', prompt: `${name} explores: ${card?.name || 'the revealed card'} — keep it on top, or put it into your graveyard?`, options: [{ value: 'top', label: 'Keep it on top' }, { value: 'graveyard', label: 'Into the graveyard', card: top.card }], min: 1, max: 1 } };
  },
  // "~ becomes an artifact creature until end of turn" (crew): { becomeCreature: 'self' }
  becomeCreature(game, ctx, to) {
    const os = who(game, ctx, to === true ? 'self' : to).map((x) => objOf(game, x)).filter((o) => o && o.zone === 'battlefield');
    for (const o of os) o.temp = { ...o.temp, creature: true };
    if (to === 'self' || to === true) for (const o of os) record(game, { type: 'crewed', uid: o.uid, controller: o.controller }); // "Whenever this Vehicle becomes crewed" (Mobilizer Mech)
    return os.length ? `${os.map((o) => game.cardName(o)).join(', ')} became an artifact creature until end of turn` : null;
  },
  // "Until end of turn, this land becomes a 3/3 red and green Elemental creature with hexproof. It's
  // still a land." { animate: { pt: [3, 3], types: ['Elemental'], colors: ['R', 'G'], keywords: ['hexproof'], artifact? }, to? }
  animate(game, ctx, spec, eff) {
    const out = [];
    for (const t of who(game, ctx, eff.to)) {
      const o = objOf(game, t);
      if (!o || o.zone !== 'battlefield') continue;
      const { lasting, ...anim } = spec;
      const pt = spec.pt.map((v) => (v === 'lastRoll' ? game.lastRoll?.result ?? 0 : v)); // "an X/X …, where X is the result" (Ebony Fly)
      if (lasting) o.animated = { ...anim, pt };
      else o.temp = { ...o.temp, animate: { ...anim, pt } };
      out.push(`${game.cardName(o)} became a ${pt.join('/')} creature${lasting ? '' : ' until end of turn'}`);
    }
    return out.join('; ') || null;
  },
  // Earthbend N: "Target land you control becomes a 0/0 creature with haste that's still a land. Put N
  // +1/+1 counters on it. When it dies or is exiled, return it to the battlefield tapped." { earthbend: n }
  earthbend(game, ctx, n, eff) {
    const out = [];
    for (const t of who(game, ctx, eff.to)) {
      const o = objOf(game, t);
      if (!o || o.zone !== 'battlefield' || !(n >= 0)) continue;
      o.animated = { pt: [0, 0], keywords: ['haste'] };
      o.earthbent = true;
      putCounters(game, o, '+1/+1', n, ctx.controller);
      out.push(`${game.cardName(o)} was earthbent: a creature with haste and ${n} +1/+1 counter${n === 1 ? '' : 's'}`);
    }
    if (out.length) noteBend(game, ctx.controller, 'earth');
    return out.join('; ') || null;
  },
  // "Choose a creature type." (Kindred Dominance, Distant Melody): the controller picks; the spell (or
  // ability) keeps it for its later effects ("of the chosen type", "that aren't of the chosen type").
  chooseType(game, ctx) {
    const o = game.objects.get(ctx.stackUid);
    if (!o) return null;
    if (ctx.answer) {
      o.chosenType = cleanType([].concat(ctx.answer)[0]) || creatureTypesOf(game, ctx.controller)[0] || 'Human';
      return `${game.playerName(ctx.controller)} chose ${o.chosenType}`;
    }
    const types = creatureTypesOf(game, ctx.controller).slice(0, 12);
    if (types.length <= 1) { o.chosenType = types[0] || 'Human'; return `${game.playerName(ctx.controller)} chose ${o.chosenType}`; }
    return { wait: { pid: ctx.controller, kind: 'resolve', prompt: `${ctx.name}: choose a creature type`, options: types.map((t) => ({ value: t, label: t })), min: 1, max: 1 } };
  },
  // Proliferate: choose any number of permanents and players with counters; each gets another
  // counter of each kind already there. { proliferate: n } (n times; default once)
  proliferate(game, ctx, n) {
    n = (Number(n) || 1) * 2 ** staticsOf(game, ctx.controller).filter((s) => s.proliferateTwice).length; // Tekuthal
    const objs = game.zones.battlefield.filter((u) => Object.values(game.objects.get(u).counters || {}).some((k) => k > 0));
    const pls = game.players.filter((p) => !p.lost && (p.poison > 0 || Object.values(p.counters || {}).some((k) => k > 0))).map((p) => p.id);
    const opts = [...objs, ...pls];
    if (!opts.length) return 'nothing to proliferate';
    if (!ctx.answer) {
      return { wait: { pid: ctx.controller, kind: 'resolve', prompt: `${ctx.name}: proliferate${Number(n) > 1 ? ` (${n} times)` : ''}: choose permanents and players to get another counter of each kind`, options: opts.map((u) => ({ value: u, label: targetName(game, u), card: game.objects.get(u)?.card })), min: 0, max: opts.length } };
    }
    const times = Math.max(1, Number(n) || 1);
    const chosen = [].concat(ctx.answer).filter((u) => opts.includes(u));
    for (let i = 0; i < times; i++) {
      for (const u of chosen) {
        const p = game.playerById(u);
        if (p) { const k1 = playerCountersAfter(game, ctx.controller, 1, p.id); if (p.poison > 0) p.poison += k1; for (const k of Object.keys(p.counters || {})) if (p.counters[k] > 0) p.counters[k] += k1; continue; }
        const o = game.objects.get(u);
        if (o?.zone === 'battlefield') for (const k of Object.keys(o.counters)) if (o.counters[k] > 0) putCounters(game, o, k, 1, ctx.controller);
      }
    }
    return chosen.length ? `proliferated ${chosen.map((u) => targetName(game, u)).join(', ')}${times > 1 ? ` ${times} times` : ''}` : 'proliferated nothing';
  },
  copyToken(game, ctx, asked, eff) {
    let n = asked;
    const out = [];
    // forPid: who creates them ("its controller creates two tokens", Saw in Half)
    const p = pl(game, eff.forPid ?? ctx.controller);
    if (!p) return null;
    for (const t of who(game, ctx, eff.to)) {
      const src = objOf(game, t);
      // fromGraveyard: "artifact card in a graveyard" (Daretti); fromExile: "a copy of the exiled card" (Phantom Steed)
      if (!src || !(src.zone === 'battlefield' || (eff.fromGraveyard && src.zone === 'graveyard') || (eff.fromExile && src.zone === 'exile')) || isPlayerId(game, t)) continue;
      const c = characteristics(game, src);
      const card = src.card ? game.card(src.card) : null;
      const script = src.token ? src.token.script : card ? scriptByName(c.name, card) : null;
      const token = src.token && !src.card ? { ...src.token } : { name: c.name, pt: card?.pt ? null : src.token?.pt || null, colors: [...(c.colors || [])], types: `Token ${c.type}`, text: c.text || '', keywords: [...(card?.keywords || src.token?.keywords || [])], copy: true, ...(script && { script }) };
      if (eff.notLegendary) { token.types = String(token.types).replace(/\bLegendary\s+/, ''); token.notLegendary = true; } // "except it isn't legendary"
      if (eff.pt) token.pt = [...eff.pt]; // offspring: "a 1/1 token copy of it"
      n = tokensMade(game, p.id, token, (asked || 1) * (game.turn?.tokenDouble?.[p.id] ? 2 ** game.turn.tokenDouble[p.id] : 1) * 2 ** staticsOf(game, p.id).filter((s) => s.doubleTokens).length); // twice that many (Adrix and Nev)
      for (let i = 0; i < (n || 1); i++) {
        const o = newObject(game, { card: src.card || null, owner: p.id, controller: p.id, zone: 'battlefield', token: structuredClone(token) });
        game.zones.battlefield.push(o.uid);
        if (copyOf(src)) o.copied = { ...structuredClone(copyOf(src)), ...(eff.notLegendary && { notLegendary: true }), ...(eff.pt && { pt: [...eff.pt] }) }; // a copy of a Clone is a copy of what the Clone copies
        o.summoningSick = true; o.enteredTurn = game.turn?.number ?? 0;
        if (eff.tapped) o.tapped = true; // "create a tapped token that's a copy of it" (Kambal)
        if (eff.addArtifact) o.addTypes = ['Artifact']; // "except it's an artifact in addition to its other types" (Saheeli Rai)
        if (eff.addSub) o.addTypes = [...(o.addTypes || []), eff.addSub]; // "an Illusion in addition to its other types" (Phantom Steed)
        if (eff.haste) o.keywordsKept = ['haste']; // "That token gains haste"
        if (eff.diesDraw) o.blitzed = true; // "When this token dies, draw a card" (Jaxis), as blitz gives it
        if (eff.keeps) o.keywordsKept = [...(o.keywordsKept || []), ...eff.keeps]; // "except the token has flying" (Irenicus's Vile Duplication)
        // "The token enters tapped and attacking that player" (Echoing Assault, Phantom Steed): what the copied creature attacks, else the event's player
        if (eff.tappedAttacking && game.combat) { o.tapped = true; o.attacking = src.attacking || (ctx.event?.player && game.playerById(ctx.event.player) ? ctx.event.player : game.combat.defenders?.[0] ?? null); }
        (game.trig ||= []).push({ type: 'move', from: null, to: 'battlefield', oldUid: null, newUid: o.uid, card: o.card, face: 0, controller: p.id, owner: p.id, token: true, creature: c.creature, land: /\bLand\b/.test(c.type), keywords: [...c.keywords], counters: {} });
        if (eff.exileAtEnd) (game.delayed ||= []).push({ step: 'end', afterTurn: -1, controller: p.id, card: null, do: [{ exileUid: o.uid }], text: `${ctx.name}: exile the ${c.name} token` });
        if (eff.sacAtEnd) (game.delayed ||= []).push({ step: 'end', afterTurn: -1, controller: p.id, card: null, do: [{ sacrificeUid: o.uid }], text: `${ctx.name}: sacrifice the ${c.name} token` }); // Chandra, Flameshaper +1
        if (eff.sacEndCombat) (game.delayed ||= []).push({ step: 'endCombat', afterTurn: -1, controller: p.id, card: null, do: [{ sacrificeUid: o.uid }], text: `${ctx.name}: sacrifice the ${c.name} token` }); // Phantom Steed
        if (eff.mark) ((game.objects.get(ctx.source) || {}).madeTokens ||= []).push(o.uid); // "tokens created with it" (Arcane Artisan) // "Exile it at the beginning of the next end step"
      }
      if (/\bArtifact\b/.test(c.type)) moreThopters(game, ctx, p.id);
      moreMutagens(game, ctx, p.id);
      out.push(`${p.name} created ${n > 1 ? `${n} tokens that are copies` : 'a token that is a copy'} of ${c.name}`);
    }
    return out.join(', ') || null;
  },
  // Station: charge counters on this equal to the tapped creature's power (triggers.js records it).
  station(game, ctx) {
    const st = ctx.stackUid && game.objects.get(ctx.stackUid);
    const o = game.objects.get(ctx.source);
    if (!o || o.zone !== 'battlefield') return null;
    const n = st?.stationPower > 0 ? putCounters(game, o, 'charge', st.stationPower, ctx.controller) : 0; // Loading Zone doubles them
    return `${game.cardName(o)} got ${n} charge counter${n === 1 ? '' : 's'} (${o.counters.charge || 0} in all)`;
  },
  // "Target artifact becomes an artifact creature. If it isn't a Vehicle, it has base power and toughness
  // 4/4." (Tezzeret, Betrayer of Flesh): for good. { becomeArtifactCreature: [4, 4] }
  becomeArtifactCreature(game, ctx, pt, eff) {
    const out = [];
    for (const o of who(game, ctx, eff.to)) {
      const x = objOf(game, o);
      if (!x || x.zone !== 'battlefield') continue;
      const vehicle = /\bVehicle\b/.test(characteristics(game, x).type);
      x.animated = { artifact: true, ...(!vehicle && { pt: [...pt] }) };
      out.push(`${game.cardName(x)} is an artifact creature${vehicle ? '' : ` with base power and toughness ${pt.join('/')}`}`);
    }
    return out.join(', ') || null;
  },
  // Ugin, the Ineffable +1: "Exile the top card of your library face down and look at it. Create a 2/2
  // colorless Spirit creature token. When that token leaves the battlefield, put the exiled card into your hand."
  uginSpirit(game, ctx) {
    const p = pl(game, ctx.controller);
    if (!p) return null;
    const top = zoneList(game, 'library', p.id)[0];
    let ex = null;
    if (top) ({ obj: ex } = moveObject(game, game.objects.get(top), 'exile', { by: null, quiet: true, faceDown: true }));
    if (ex) ex.revealedTo = [p.id];
    EFFECTS.createToken(game, ctx, { name: 'Spirit', pt: [2, 2], colors: [], types: 'Token Creature — Spirit', keywords: [], text: 'When this token leaves the battlefield, put the exiled card into your hand.',
      ...(ex && { script: { triggers: [{ on: 'leaves', text: 'Put the exiled card into your hand.', do: [{ exiledToHand: ex.uid }] }] } }) }, {});
    return `${p.name} exiled the top card of their library face down and created a 2/2 Spirit`;
  },
  // "Until end of turn, target creature becomes an artifact in addition to its other types": { addTypeEot: 'Artifact' }
  addTypeEot(game, ctx, type, eff) {
    const os = who(game, ctx, eff.to).map((x) => objOf(game, x)).filter((o) => o && o.zone === 'battlefield');
    for (const o of os) o.temp = { ...o.temp, types: [...(o.temp?.types || []), type] };
    return os.length ? `${os.map((o) => game.cardName(o)).join(', ')} became ${/^[AEIOU]/.test(type) ? 'an' : 'a'} ${type.toLowerCase()} until end of turn` : null;
  },
  // "attach target Equipment you control to Frodo": the target attaches to the source
  attachToSelf(game, ctx) {
    const eq = objOf(game, ctx.targets?.[0]), me = game.objects.get(ctx.source);
    if (!eq || eq.zone !== 'battlefield' || !me || me.zone !== 'battlefield' || !isCreature(game, me)) return null;
    eq.attachedTo = me.uid;
    return `${game.cardName(eq)} is now attached to ${game.cardName(me)}`;
  },
  // "If it's a Dwarf, you may attach an Equipment you control to it" (Vow to Erebor): { mayAttach: 'Dwarf' }
  mayAttach(game, ctx, type) {
    const t = objOf(game, ctx.targets?.[0]);
    if (!t || t.zone !== 'battlefield' || !new RegExp(`\\b${type}\\b`).test(characteristics(game, t).type)) return null;
    const eqs = game.zones.battlefield.map((u) => game.objects.get(u)).filter((o) => o.controller === ctx.controller && /\bEquipment\b/.test(characteristics(game, o).type) && o.attachedTo !== t.uid);
    if (!eqs.length) return null;
    if (!ctx.answer) return { wait: { pid: ctx.controller, kind: 'resolve', prompt: `${ctx.name}: attach an Equipment to ${game.cardName(t)}? (or choose none)`, options: eqs.map((o) => ({ value: o.uid, label: game.cardName(o), card: o.card })), min: 0, max: 1 } };
    const eq = eqs.find((o) => o.uid === ctx.answer[0]);
    if (!eq) return null;
    eq.attachedTo = t.uid;
    return `${game.cardName(eq)} is now attached to ${game.cardName(t)}`;
  },
  // Kaya, Geist Hunter: tokens you create this turn are doubled (twice, if done twice). { doubleTokensThisTurn: true }
  doubleTokensThisTurn(game, ctx) {
    if (!game.turn) return null;
    game.turn.tokenDouble = { ...(game.turn.tokenDouble || {}), [ctx.controller]: (game.turn.tokenDouble?.[ctx.controller] || 0) + 1 };
    return `tokens ${game.playerName(ctx.controller)} creates this turn are doubled`;
  },
}; }
