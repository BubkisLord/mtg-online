// Effects: graveyards, and cards coming back from them, from exile or from the command zone.
// Part of the EFFECTS table (game/effects.js, which merges this file in); split out of effects.js on 25 Dec 2026.
import { moveObject, zoneList, graveyardOptions, graveyardPut, newObject, shuffleLibrary } from './zones.js';
import { scriptByName } from '../cards/registry.js';
import { isCreature, characteristics } from './layers.js';
import { matches, manaValueOf } from './targets-filter.js';
import { putCounters } from './counters.js';
import { auraHome } from './effects-precon.js';
import { who, pl, gainLifeFor, objOf, dealDamage, isPlayerId, EFFECTS } from './effects.js';

export function graveyardEffects() { return {
  // "you may return it to your hand": the card a cardToYourGraveyard trigger is about { eventCardToHand: true }
  eventCardToHand(game, ctx) {
    const o = game.objects.get(ctx.event?.newUid ?? ctx.event?.uid);
    if (!o || o.zone !== 'graveyard') return null;
    const name = game.cardName(o);
    moveObject(game, o, 'hand', { by: ctx.controller, quiet: true });
    return `${name} returned to ${game.playerName(o.owner)}'s hand`;
  },
  // Exile a player's graveyard (Bojuka Bog).
  // { exileGraveyard: true } or { exileGraveyard: { filter: 'creature', gainEach: 3 } } (Crypt Incursion)
  exileGraveyard(game, ctx, v, eff) {
    const out = [];
    let n = 0, counted = 0;
    for (const t of who(game, ctx, eff.to)) {
      const p = pl(game, t);
      if (!p) continue;
      const yard = zoneList(game, 'graveyard', p.id).filter((u) => !v?.filter || matches(game, v.filter, game.objects.get(u), { controller: ctx.controller }));
      counted += v?.countFilter ? yard.filter((u) => /\bCreature\b/.test(game.card(game.objects.get(u).card)?.type || '')).length : yard.length;
      for (const u of yard) { const { obj } = moveObject(game, game.objects.get(u), 'exile', { by: null, quiet: true }); if (v?.linked && obj) obj.exiledWith = ctx.source; } // linked: "exiled with it" (Assimilation Assessor)
      n += yard.length;
      out.push(`exiled ${v?.filter ? `${yard.length} card${yard.length === 1 ? '' : 's'} from ${p.name}'s graveyard` : `${p.name}'s graveyard (${yard.length} card${yard.length === 1 ? '' : 's'})`}`);
    }
    if (v?.gainEach) out.push(gainLifeFor(game, ctx.controller, n * v.gainEach).replace(/^, /, ''));
    if (v?.countersEach) { const s = game.objects.get(ctx.source); if (s?.zone === 'battlefield' && counted) out.push(`${putCounters(game, s, '+1/+1', counted * v.countersEach, ctx.controller)} +1/+1 counters on ${game.cardName(s)}`); }
    return out.filter(Boolean).join(', ') || null;
  },
  // "Return a creature card from your graveyard to the battlefield" (chosen as it resolves, not targeted):
  // { fromGraveyard: { cards: { any: ['Creature'] }, to: 'battlefield' | 'hand', whose: 'you' | 'any', n } }
  fromGraveyard(game, ctx, spec) {
    const p = pl(game, ctx.controller);
    if (!p) return null;
    const options = graveyardOptions(game, p.id, spec.cards || {}, spec.whose || 'you');
    if (!options.length) return 'no card to return';
    if (!ctx.answer) return { wait: { pid: p.id, kind: 'resolve', prompt: `${ctx.name}: choose ${spec.n > 1 ? `up to ${spec.n} cards` : 'a card'} from ${spec.whose === 'any' ? 'a graveyard' : 'your graveyard'} to put ${spec.to === 'hand' ? 'into your hand' : 'onto the battlefield'}`, options, min: 1, max: Math.min(spec.n || 1, options.length) } };
    return graveyardPut(game, p.id, { cards: spec.cards || {}, whose: spec.whose || 'you', to: spec.to || 'battlefield', n: spec.n || 1, tapped: spec.tapped }, [].concat(ctx.answer));
  },
  // Living Death: each player exiles the creature cards from their graveyard, sacrifices their creatures,
  // then puts the exiled cards onto the battlefield.
  livingDeath(game) {
    const back = [];
    for (const p of game.players.filter((x) => !x.lost)) for (const u of zoneList(game, 'graveyard', p.id).filter((u) => /\bCreature\b/.test(game.card(game.objects.get(u).card)?.type || ''))) {
      const { obj } = moveObject(game, game.objects.get(u), 'exile', { by: null, quiet: true });
      if (obj) back.push([obj, p.id]);
    }
    const dead = game.zones.battlefield.map((u) => game.objects.get(u)).filter((o) => isCreature(game, o));
    for (const o of dead) moveObject(game, o, 'graveyard', { by: o.controller, quiet: true, sacrifice: true });
    for (const [o, pid] of back) moveObject(game, o, 'battlefield', { by: null, quiet: true, controller: pid });
    return `${dead.length} creature${dead.length === 1 ? '' : 's'} sacrificed, ${back.length} returned from exile`;
  },
  // Encore: for each opponent, a token copy of the exiled card that attacks that player this turn if
  // able, with haste; each is sacrificed at the beginning of the next end step. { encore: true }
  encore(game, ctx) {
    const p = pl(game, ctx.controller);
    const st = ctx.stackUid && game.objects.get(ctx.stackUid);
    const card = st && game.card(st.card);
    if (!p || !card) return null;
    const script = scriptByName(card.name, card);
    const sac = { on: 'eachEndStep', do: [{ sacrifice: 'self' }], text: 'Encore: sacrifice it at the beginning of the end step.' };
    const out = [];
    for (const opp of game.players.filter((x) => x.id !== p.id && !x.lost)) {
      const o = newObject(game, { card: card.id, owner: p.id, controller: p.id, zone: 'battlefield', token: { name: card.name, pt: null, colors: [...(card.colors || [])], types: `Token ${card.type}`, text: card.text || '', keywords: [...(card.keywords || [])], copy: true, script: { ...(script || {}), triggers: [...(script?.triggers || []), sac] } } });
      game.zones.battlefield.push(o.uid);
      o.summoningSick = true; o.enteredTurn = game.turn?.number ?? 0;
      o.temp.keywords = ['haste'];
      o.attacks = opp.id; // it attacks that player this turn if able (the table enforces it by hand)
      (game.trig ||= []).push({ type: 'move', from: null, to: 'battlefield', oldUid: null, newUid: o.uid, card: card.id, face: 0, controller: p.id, owner: p.id, token: true, creature: /\bCreature\b/.test(card.type), land: false, keywords: [...(card.keywords || [])], counters: {} });
      out.push(opp.name);
    }
    return out.length ? `${p.name} encored ${card.name}: a token copy with haste attacks ${out.join(', ')} this turn` : null;
  },
  // Embalm / eternalize: a token copy of the exiled card, with its colours and P/T changed and Zombie
  // added to its types, and no mana cost. { graveyardCopy: { colors, pt?, addType } }
  graveyardCopy(game, ctx, spec) {
    const p = pl(game, ctx.controller);
    const st = ctx.stackUid && game.objects.get(ctx.stackUid);
    const card = st && game.card(st.card);
    if (!p || !card) return null;
    const script = scriptByName(card.name, card);
    if (script?.clone) return EFFECTS.embalmClone(game, ctx, { ...spec, clone: script.clone }); // Vizier of Many Faces
    const o = newObject(game, { card: card.id, owner: p.id, controller: p.id, zone: 'battlefield', token: { name: card.name, pt: spec.pt || null, colors: [...spec.colors], types: `Token ${card.type}`, text: card.text || '', keywords: [...(card.keywords || [])], copy: true, noCost: true, ...(script && { script }) } });
    if (spec.addType && !new RegExp(`\\b${spec.addType}\\b`).test(card.type)) o.addTypes = [spec.addType];
    game.zones.battlefield.push(o.uid);
    o.summoningSick = true; o.enteredTurn = game.turn?.number ?? 0;
    (game.trig ||= []).push({ type: 'move', from: null, to: 'battlefield', oldUid: null, newUid: o.uid, card: card.id, face: 0, controller: p.id, owner: p.id, token: true, creature: /\bCreature\b/.test(card.type), land: false, keywords: [...(card.keywords || [])], counters: {} });
    return `${p.name} created a token copy of ${card.name} (a Zombie)`;
  },
  // Command Beacon: your commander from the command zone into your hand (with partners, the one you choose)
  commanderToHand(game, ctx) {
    const p = pl(game, ctx.controller);
    if (!p) return null;
    const here = zoneList(game, 'command', p.id).map((u) => game.objects.get(u)).filter((o) => o?.isCommander);
    if (!here.length) return 'your commander is not in the command zone';
    if (here.length > 1 && !ctx.answer) return { wait: { pid: p.id, kind: 'resolve', prompt: `${ctx.name}: choose a commander to put into your hand`, options: here.map((o) => ({ value: o.uid, label: game.cardName(o) })), min: 1, max: 1 } };
    const o = here.length > 1 ? game.objects.get([].concat(ctx.answer)[0]) : here[0];
    if (!o || o.zone !== 'command') return null;
    moveObject(game, o, 'hand', { by: null, quiet: true });
    return `${p.name} put ${game.cardName(o)} into their hand from the command zone`;
  },
  // "{1}{B}: Return this card from your graveyard to the battlefield (tapped)": { selfFromGraveyard: 'tapped' | true }
  // Ninjutsu: the unblocked attacker goes back to its owner's hand, and the Ninja (in hand) enters tapped and
  // attacking the same player, planeswalker or battle
  ninjutsu(game, ctx) {
    const ninja = game.objects.get(ctx.source);
    const t = objOf(game, ctx.targets?.[0]);
    if (!ninja || (ninja.zone !== 'hand' && !(ninja.zone === 'command' && ninja.isCommander)) || !t || t.zone !== 'battlefield' || !t.attacking || t.blocked) return null;
    const defender = t.attacking, perm = t.attackPerm ?? null;
    const was = game.cardName(t);
    moveObject(game, t, 'hand', { by: null, quiet: true });
    const { obj } = moveObject(game, ninja, 'battlefield', { by: null, quiet: true, controller: ninja.owner });
    if (!obj) return null;
    obj.tapped = true; obj.attacking = defender; obj.attackPerm = perm; obj.blocked = false;
    return `${was} returned to hand; ${game.cardName(obj)} enters tapped and attacking`;
  },
  // Unearth: "Return this card from your graveyard to the battlefield. It gains haste. Exile it at the beginning
  // of the next end step or if it would leave the battlefield." (zones.js moveObject sends it to exile)
  unearth(game, ctx) {
    const o = game.objects.get(ctx.source);
    if (!o || o.zone !== 'graveyard') return null;
    const { obj } = moveObject(game, o, 'battlefield', { by: null, quiet: true, controller: o.owner });
    if (!obj) return null;
    obj.unearthed = true;
    obj.keywordsKept = [...new Set([...(obj.keywordsKept || []), 'haste'])];
    (game.delayed ||= []).push({ step: 'end', afterTurn: -1, controller: ctx.controller, card: null, do: [{ exileUid: obj.uid }], text: `Unearth: exile ${game.cardName(obj)}` });
    return `${game.cardName(obj)} was unearthed: it has haste, and it's exiled at the next end step`;
  },
  selfFromGraveyard(game, ctx, v) {
    const o = game.objects.get(ctx.source);
    if (!o || o.zone !== 'graveyard') return null;
    if (v === 'hand') { moveObject(game, o, 'hand', { by: null, quiet: true }); return `${game.cardName(o)} returned to ${game.playerName(o.owner)}'s hand`; }
    if (['top', 'second', 'third', 'fourth'].includes(v)) { const i = ['top', 'second', 'third', 'fourth'].indexOf(v); moveObject(game, o, 'library', { by: null, quiet: true, index: i }); return `${game.cardName(o)} went ${i ? `${v} from the top of` : 'on top of'} ${game.playerName(o.owner)}'s library`; } // Moss-Pit Skeleton, Bookwurm
    const { obj } = moveObject(game, o, 'battlefield', { by: null, quiet: true, controller: o.owner });
    if (obj && v === 'tapped') obj.tapped = true;
    return `${game.cardName(o)} returned to the battlefield`;
  },
  returnDied(game, ctx, where) {
    const o = game.objects.get(ctx.event?.uid);
    if (!o || o.zone !== 'graveyard') return null;
    if (where === 'exile') { moveObject(game, o, 'exile', { by: null, quiet: true }); return `${game.cardName(o)} was exiled`; } // "When ~ dies, exile it" (Moldgraf Monstrosity)
    const to = where === 'hand' ? 'hand' : 'battlefield';
    const { obj } = moveObject(game, o, to, { by: null, quiet: true, ...(to === 'battlefield' && { controller: o.owner }) });
    if (obj && where === 'battlefieldTapped') obj.tapped = true;
    return `${game.cardName(o)} returned to ${to === 'hand' ? `${game.playerName(o.owner)}'s hand` : 'the battlefield'}`;
  },
  // "Return target creature card from your graveyard to the battlefield" (under your control):
  // { reanimate: true } or { reanimate: 'tapped' }.
  reanimate(game, ctx, v, eff) {
    const out = [];
    for (const t of who(game, ctx, eff.to)) {
      const o = objOf(game, t);
      if (!o || o.zone !== 'graveyard') continue;
      const { obj } = moveObject(game, o, 'battlefield', { by: null, quiet: true, controller: ctx.controller });
      if (obj && (v === 'tapped' || v?.tapped)) obj.tapped = true;
      if (obj && v?.counter) putCounters(game, obj, '+1/+1', v.counter, ctx.controller);
      // "If a Hero enters this way, it enters with two additional +1/+1 counters on it." (Heroic Return)
      if (obj && v?.minus) putCounters(game, obj, '-1/-1', v.minus, ctx.controller); // Persist
      if (obj && v?.counterIf && matches(game, v.counterIf.filter, obj, { controller: ctx.controller })) putCounters(game, obj, '+1/+1', v.counterIf.n, ctx.controller);
      if (obj && v?.finality) putCounters(game, obj, 'finality', 1, ctx.controller); // "with a finality counter on it" (From the Rubble) // "Put a +1/+1 counter on each of those creatures" (Smile at Death)
      if (obj && v?.haste) obj.temp = { ...obj.temp, keywords: [...(obj.temp?.keywords || []), 'haste'] }; // "It gains haste" (Liliana, Waker of the Dead's emblem)
      // "That creature is a black Zombie in addition to its other colors and types" (Liliana, Death's Majesty)
      if (obj) auraHome(game, obj, ctx.name); // an Aura: its controller chooses what it enchants (effects-precon.js)
      if (obj && v?.addTypes) obj.addTypes = [...(obj.addTypes || []), ...v.addTypes];
      if (obj && v?.addColors) obj.addColors = [...(obj.addColors || []), ...v.addColors];
      out.push(`returned ${game.cardName(o)} to the battlefield`);
      // "That creature deals damage equal to its power to each other creature" (Too Greedily, Too Deep)
      if (obj && v?.damageOthers) {
        const n = Math.max(0, characteristics(game, obj).power || 0);
        const others = game.zones.battlefield.map((u) => game.objects.get(u)).filter((x) => x.uid !== obj.uid && isCreature(game, x));
        for (const x of others) dealDamage(game, obj, x.uid, n, ctx);
        if (n && others.length) out.push(`it dealt ${n} damage to each other creature`);
      }
      if (obj && v?.loseMv) { const p = pl(game, ctx.controller); const mv = manaValueOf(game, obj); if (p && mv) { p.life -= mv; out.push(`${p.name} lost ${mv} life (${p.life})`); } } // Reanimate
    }
    return out.join(', ') || null;
  },
  // Undying / persist: the card that died returns to the battlefield with a counter.
  returnFromGraveyard(game, ctx, kind) {
    const uid = ctx.event?.uid;
    const o = uid && game.objects.get(uid);
    if (!o || o.zone !== 'graveyard') return null;
    const { obj } = moveObject(game, o, 'battlefield', { by: null, quiet: true, controller: o.owner });
    if (obj) obj.counters[kind] = 1;
    return `${game.cardName(o)} returned with a ${kind} counter`;
  },
  // "Target player shuffles their graveyard into their library" (Learn from the Past): { shuffleGraveyardIn: true }
  shuffleGraveyardIn(game, ctx, _v, eff) {
    const out = [];
    for (const pid of who(game, ctx, eff.to || 'target').filter((t) => isPlayerId(game, t))) {
      const yard = [...zoneList(game, 'graveyard', pid)];
      for (const u of yard) moveObject(game, game.objects.get(u), 'library', { by: null, quiet: true });
      shuffleLibrary(game, pid);
      out.push(`${game.playerName(pid)} shuffled ${yard.length} card${yard.length === 1 ? '' : 's'} from their graveyard into their library`);
    }
    return out.join(', ') || null;
  },
  // "Put all creature cards from all graveyards onto the battlefield under your control" (Liliana Vess):
  // { reanimateAll: { filter: 'Creature', whose: 'all' | 'you', non?, mvLe? } }
  reanimateAll(game, ctx, spec) {
    const words = String(spec.filter || 'Creature').split(/\s+/);
    const pids = spec.whose === 'you' ? [ctx.controller] : game.players.filter((p) => !p.lost).map((p) => p.id);
    // 'Permanent': not an instant or sorcery; non: none of these words; mvLe: "with mana value 3 or less" (Archangel Elspeth)
    const has = (o, w) => (w === 'Permanent' ? !/\b(Instant|Sorcery)\b/.test(game.card(o.card)?.type || '') : new RegExp(`\\b${w}\\b`).test(game.card(o.card)?.type || ''));
    const all = pids.flatMap((pid) => zoneList(game, 'graveyard', pid)).map((u) => game.objects.get(u)).filter((o) => o && words.every((w) => has(o, w)) && !(spec.non || []).some((w) => has(o, w)) && (spec.mvLe == null || manaValueOf(game, o) <= spec.mvLe));
    for (const o of all) moveObject(game, o, 'battlefield', { by: null, quiet: true, controller: ctx.controller });
    return all.length ? `${all.length} card${all.length === 1 ? '' : 's'} put onto the battlefield under ${game.playerName(ctx.controller)}'s control` : 'nothing to return';
  },
  // "Exile all cards from all graveyards, then create a 1/1 white Spirit creature token with flying for each
  // card exiled this way." (Kaya, Geist Hunter): { exileAllGraveyards: { spirits: true } }
  exileAllGraveyards(game, ctx, spec) {
    let n = 0;
    for (const p of game.players) for (const u of [...zoneList(game, 'graveyard', p.id)]) { moveObject(game, game.objects.get(u), 'exile', { by: null, quiet: true }); n++; }
    const said = [`exiled ${n} card${n === 1 ? '' : 's'} from graveyards`];
    if (spec?.spirits && n) said.push(EFFECTS.createToken(game, ctx, { name: 'Spirit', pt: [1, 1], colors: ['W'], types: 'Token Creature — Spirit', keywords: ['flying'], text: 'Flying', n }, {}));
    return said.filter(Boolean).join(', ');
  },
  // Grist, the Hunger Tide +1: "Create a 1/1 black and green Insect creature token, then mill a card. If an
  // Insect card was milled this way, put a loyalty counter on Grist and repeat this process."
  gristLoop(game, ctx) {
    const p = pl(game, ctx.controller);
    if (!p) return null;
    let tokens = 0, extra = 0;
    for (let i = 0; i < 200; i++) {
      EFFECTS.createToken(game, ctx, { name: 'Insect', pt: [1, 1], colors: ['B', 'G'], types: 'Token Creature — Insect', keywords: [], text: '' }, {});
      tokens++;
      const top = zoneList(game, 'library', p.id)[0];
      if (!top) break;
      const o = game.objects.get(top);
      const insect = /\bInsect\b/.test(game.card(o.card)?.type || '') || /\bInsect\b/.test(game.card(o.card)?.text || '') && /\bGrist\b/.test(game.card(o.card)?.name || '');
      moveObject(game, o, 'graveyard', { by: null, quiet: true });
      if (!insect) break;
      const src = game.objects.get(ctx.source);
      if (src?.zone === 'battlefield') { src.counters.loyalty = (src.counters.loyalty || 0) + 1; extra++; }
    }
    return `${tokens} Insect token${tokens === 1 ? '' : 's'}${extra ? `, ${extra} loyalty counter${extra === 1 ? '' : 's'} added` : ''}`;
  },
  exiledToHand(game, ctx, uid) {
    const o = game.objects.get(uid);
    if (!o || o.zone !== 'exile') return 'the exiled card is gone';
    const { obj } = moveObject(game, o, 'hand', { by: null, quiet: true });
    return obj ? `${game.playerName(obj.owner)} put the exiled card into their hand` : null;
  },
  // "Return all permanent cards from your graveyard to your hand" (Wrenn and Seven)
  graveyardToHandAll(game, ctx, spec) {
    const yard = zoneList(game, 'graveyard', ctx.controller).filter((u) => { const line = game.card(game.objects.get(u).card)?.type || ''; return spec === 'permanent' ? !/\b(Instant|Sorcery)\b/.test(line) : true; });
    for (const u of [...yard]) moveObject(game, game.objects.get(u), 'hand', { by: null, quiet: true });
    return `${yard.length} card${yard.length === 1 ? '' : 's'} returned to ${game.playerName(ctx.controller)}'s hand`;
  },
}; }
