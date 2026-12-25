// One-off deck card effects (lane C) that came with the rules systems: casting from other zones and flash,
// Auras and Equipment, replacement effects, creature types, cards exiled with a permanent.
// Merged into EFFECTS at the bottom of effects.js, like effects-lanec.js (split out of it on 25 Dec 2026).
// The hand-written scripts are in cards/scripts-lanec.js.
import { zoneList, moveObject, setController } from './zones.js';
import { shuffle } from './util.js';
import { characteristics, hasKeyword } from './layers.js';
import { putCounters } from './counters.js';
import { matches, manaValueOf, sharesCreatureType, everyTypeFor as everyTypeLike } from './targets-filter.js';
import { EFFECTS } from './effects.js';
import { auraHome } from './effects-precon.js';
import { exiledWithSource } from './borrowed.js';
import { stOf, wait, opt, picks, turnNo, toBottom, ZOMBIE } from './effects-lanec.js';

export function laneCEffects4() { return {
  // ---- casting from other zones, and flash (system 6) ----
  // Havengul Lich: "You may cast target creature card in a graveyard this turn. When you cast it this turn, this creature gains all
  // activated abilities of that card until end of turn." (triggers.js reads game.turn.lich on cast) { lichCast: true }
  lichCast(game, ctx) {
    const o = game.objects.get(ctx.targets?.[0]);
    if (o?.zone !== 'graveyard' || !game.turn) return null;
    o.playableBy = { pid: ctx.controller, turn: game.turn.number, fromGraveyard: true, paid: true };
    ((game.turn.lich ||= {})[o.uid] = ctx.source);
    return `${game.playerName(ctx.controller)} may cast ${game.cardName(o)} this turn`;
  },
  // Extract Brain: "Target opponent chooses X cards from their hand. Look at those cards. You may cast a spell from among them without
  // paying its mana cost." { extractBrain: true }
  extractBrain(game, ctx) {
    const me = ctx.controller, opp = ctx.targets?.[0], st = stOf(game, ctx);
    const x = game.objects.get(ctx.stackUid)?.x ?? 0;
    const hand = opp ? zoneList(game, 'hand', opp) : [];
    if (!hand.length || x <= 0) return 'no cards were chosen';
    if (!st.shown) {
      if (hand.length > x && !ctx.answer) return wait(opp, `${ctx.name}: choose ${x} card${x === 1 ? '' : 's'} from your hand for ${game.playerName(me)} to look at`, hand.map((u) => opt(game, u)), x, x);
      st.shown = hand.length > x ? picks(ctx).filter((u) => hand.includes(u)).slice(0, x) : [...hand];
      ctx.answer = null;
      for (const u of st.shown) { const o = game.objects.get(u); o.revealedTo = [...new Set([...(o.revealedTo || []), me])]; }
      const spells = st.shown.filter((u) => !/\bLand\b/.test(String(game.card(game.objects.get(u).card)?.type || '')));
      if (!spells.length) return `${game.playerName(me)} looked at ${st.shown.length} cards: no spell among them`;
      return wait(me, `${ctx.name}: cast one of these without paying its mana cost? (${st.shown.map((u) => game.cardName(game.objects.get(u))).join(', ')})`, [...spells.map((u) => opt(game, u)), { value: 'none', label: 'Cast none' }], 1, 1);
    }
    const u = picks(ctx).find((v) => st.shown.includes(v) && game.objects.get(v)?.zone === 'hand');
    if (!u) return 'cast nothing';
    const { obj } = moveObject(game, game.objects.get(u), 'exile', { by: null, quiet: true });
    if (!obj) return null;
    return EFFECTS.castFromHandFree(game, ctx, { zones: ['exile'], only: [obj.uid], anyOwner: true, orHand: obj.uid, prompt: `cast ${game.cardName(obj)} without paying its mana cost?` });
  },
  // Magus of the Mind: "Shuffle your library, then exile the top X cards, where X is one plus the number of spells cast this turn.
  // Until end of turn, you may play lands and cast spells from among cards exiled this way without paying their mana costs." { magusMind: true }
  magusMind(game, ctx) {
    const me = ctx.controller;
    const x = 1 + Object.values(game.turn?.spellsCast || {}).reduce((n, k) => n + k, 0);
    const lib = zoneList(game, 'library', me);
    lib.splice(0, lib.length, ...shuffle([...lib]));
    const names = [];
    for (const u of lib.slice(0, x)) {
      const { obj } = moveObject(game, game.objects.get(u), 'exile', { by: null, quiet: true });
      if (obj) { obj.playableBy = { pid: me, turn: turnNo(game), free: true }; names.push(game.cardName(obj)); }
    }
    return names.length ? `exiled ${names.join(', ')}: playable free this turn` : 'exiled nothing';
  },
  // ---- Auras and Equipment (system 5) ----
  // Sword of the Squeak: "you may attach this Equipment to that creature" (the creature that entered) { attachToEvent: true }
  attachToEvent(game, ctx) {
    const src = game.objects.get(ctx.source), host = game.objects.get(ctx.event?.newUid ?? ctx.event?.uid);
    if (src?.zone !== 'battlefield' || host?.zone !== 'battlefield' || host.controller !== src.controller) return null;
    src.attachedTo = host.uid;
    return `${game.cardName(src)} is attached to ${game.cardName(host)}`;
  },
  // Armed and Armored: "Vehicles you control become artifact creatures until end of turn. Choose a Dwarf you control. Attach any
  // number of Equipment you control to it." { armedAndArmored: 'Dwarf' }
  armedAndArmored(game, ctx, type) {
    const me = ctx.controller, st = stOf(game, ctx);
    const mine = () => game.zones.battlefield.map((u) => game.objects.get(u)).filter((o) => o.controller === me);
    if (!st.animated) {
      st.animated = true;
      for (const v of mine().filter((o) => /\bVehicle\b/.test(characteristics(game, o).type))) v.temp = { ...v.temp, creature: true };
    }
    const dwarves = mine().filter((o) => characteristics(game, o).creature && matches(game, `creature.${type}`, o, { controller: me }));
    const eqs = mine().filter((o) => /\bEquipment\b/.test(characteristics(game, o).type));
    if (!dwarves.length) return `no ${type} to equip`;
    if (!st.dwarf) {
      if (dwarves.length > 1 && !ctx.answer) return wait(me, `${ctx.name}: choose a ${type} you control`, dwarves.map((o) => opt(game, o.uid)), 1, 1);
      st.dwarf = dwarves.length > 1 ? picks(ctx).find((u) => dwarves.some((o) => o.uid === u)) || dwarves[0].uid : dwarves[0].uid;
      ctx.answer = null;
      if (eqs.length) return wait(me, `${ctx.name}: attach which Equipment to ${game.cardName(game.objects.get(st.dwarf))}?`, eqs.map((o) => opt(game, o.uid)), 0, eqs.length);
    }
    const chosen = picks(ctx).filter((u) => eqs.some((o) => o.uid === u));
    for (const u of chosen) game.objects.get(u).attachedTo = st.dwarf;
    return chosen.length ? `attached ${chosen.map((u) => game.cardName(game.objects.get(u))).join(', ')} to ${game.cardName(game.objects.get(st.dwarf))}` : 'attached nothing';
  },
  // Dance of the Manse: the targets with mana value X or less return; with X of 6 or more they are 4/4 creatures too. { danceManse: true }
  danceManse(game, ctx) {
    const x = game.objects.get(ctx.stackUid)?.x ?? 0, out = [];
    for (const u of ctx.targets || []) {
      const o = game.objects.get(u);
      if (o?.zone !== 'graveyard' || manaValueOf(game, o) > x) continue;
      const { obj } = moveObject(game, o, 'battlefield', { by: ctx.controller, controller: ctx.controller });
      if (obj && x >= 6) obj.animated = { pt: [4, 4], types: [], colors: [], keywords: [] };
      if (obj) out.push(game.cardName(obj));
    }
    return out.length ? `returned ${out.join(', ')}${x >= 6 ? ' as 4/4 creatures' : ''}` : 'returned nothing';
  },
  // Knickknack Ouphe: "reveal the top X cards of your library. You may put any number of Aura cards with mana value X or less from
  // among them onto the battlefield. Then put all cards revealed this way that weren't put onto the battlefield on the bottom of your
  // library in a random order." { ouphe: true }
  ouphe(game, ctx) {
    const me = ctx.controller, src = game.objects.get(ctx.source);
    const x = src?.x ?? src?.counters?.['+1/+1'] ?? 0;
    const st = stOf(game, ctx);
    if (!st.top) {
      st.top = zoneList(game, 'library', me).slice(0, x);
      if (!st.top.length) return 'revealed nothing';
      game.emit('reveal', { pid: me, text: `${game.playerName(me)} revealed ${st.top.map((u) => game.cardName(game.objects.get(u))).join(', ')}.` }, { by: null, manual: false });
    }
    const can = st.top.filter((u) => { const o = game.objects.get(u); return o?.zone === 'library' && /\bAura\b/.test(String(game.card(o.card)?.type || '')) && manaValueOf(game, o) <= x; });
    if (can.length && !ctx.answer) return wait(me, `${ctx.name}: put which Aura cards onto the battlefield?`, can.map((u) => opt(game, u)), 0, can.length);
    const out = [];
    for (const u of picks(ctx).filter((v) => can.includes(v))) {
      const { obj } = moveObject(game, game.objects.get(u), 'battlefield', { by: me, controller: me });
      if (obj) { auraHome(game, obj, ctx.name); out.push(game.cardName(obj)); }
    }
    toBottom(game, me, st.top.filter((u) => game.objects.get(u)?.zone === 'library'));
    return out.length ? `put ${out.join(', ')} onto the battlefield` : 'put no Aura onto the battlefield';
  },
  // ---- replacement effects (system 4, replacements.js) ----
  // Cosmic Intervention: "If a permanent you control would be put into a graveyard from the battlefield this turn, exile it instead.
  // Return it to the battlefield under its owner's control at the beginning of the next end step." { cosmicIntervention: true }
  cosmicIntervention(game, ctx) {
    if (!game.turn) return null;
    (game.turn.cosmic ||= {})[ctx.controller] = game.turn.number;
    (game.delayed ||= []).push({ step: 'end', afterTurn: -1, controller: ctx.controller, card: null, do: [{ cosmicReturn: ctx.controller }], text: `${ctx.name}: return the exiled permanents` });
    return 'permanents you control are exiled instead of going to the graveyard this turn';
  },
  cosmicReturn(game, ctx, pid) {
    const out = [];
    for (const o of [...game.objects.values()].filter((x) => x.zone === 'exile' && x.cosmicReturn === pid)) {
      delete o.cosmicReturn;
      out.push(game.cardName(o));
      moveObject(game, o, 'battlefield', { by: null, controller: o.owner });
    }
    return out.length ? `returned ${out.join(', ')}` : 'nothing to return';
  },
  // Shield Broker: "put a shield counter on target noncommander creature you don't control. You gain control of that creature for as
  // long as it has a shield counter on it." { shieldSteal: true }
  shieldSteal(game, ctx) {
    const o = game.objects.get(ctx.targets?.[0]);
    if (o?.zone !== 'battlefield') return null;
    putCounters(game, o, 'shield', 1, ctx.controller);
    setController(game, o, ctx.controller, { until: 'shield' });
    return `${game.playerName(ctx.controller)} gained control of ${game.cardName(o)}`;
  },
  // Undead Alchemist: "exile that card and create a 2/2 black Zombie creature token." { exileMilledZombie: true }
  exileMilledZombie(game, ctx) {
    const said = EFFECTS.exileEventCard(game, ctx);
    if (!said) return null;
    return `${said}; ${EFFECTS.createToken(game, ctx, ZOMBIE(), {})}`;
  },
  // Rod of Absorption: "Whenever a player casts an instant or sorcery spell, exile it instead of putting it into a graveyard as it
  // resolves." (stack.js reads the mark) { rodMark: true }
  rodMark(game, ctx) {
    const sp = game.objects.get(ctx.event?.uid);
    if (sp?.zone !== 'stack') return null;
    sp.rodExile = ctx.source;
    return `${game.cardName(sp)} will be exiled as it resolves`;
  },
  // Rod of Absorption: cast spells from among cards exiled with it with total mana value X or less, free. { rodCast: true }
  rodCast(game, ctx) {
    const x = game.objects.get(ctx.stackUid)?.x ?? 0;
    const cards = exiledWithSource(game, ctx.source).map((o) => o.uid);
    if (!cards.length) return 'no card is exiled with it';
    return EFFECTS.castFromHandFree(game, ctx, { zones: ['exile'], only: cards, mvLe: x, budget: x, count: 99, anyOwner: true, prompt: `cast a spell exiled with it (mana value ${x} or less in all) without paying its mana cost?` });
  },
  // ---- creature types (system 3) ----
  // Progenitor's Icon: "{T}: The next spell of the chosen type you cast this turn can be cast as though it had flash." { flashNextType: true }
  flashNextType(game, ctx, v) {
    const t = v === 'any' ? '*' : game.objects.get(ctx.source)?.chosenType; // 'any': "The next spell you cast this turn" (Ride the Avalanche)
    if (!t || !game.turn) return 'no type was chosen';
    ((game.turn.flashNext ||= {})[ctx.controller] ||= []).push(t);
    return `the next ${t === '*' ? '' : `${t} `}spell this turn can be cast as though it had flash`;
  },
  // Descendants' Path: "reveal the top card of your library. If it's a creature card that shares a creature type with a creature you
  // control, you may cast it without paying its mana cost. If you don't cast it, put it on the bottom of your library." { pathReveal: true }
  pathReveal(game, ctx) {
    const me = ctx.controller, p = game.playerById(me);
    const top = game.objects.get(zoneList(game, 'library', me)[0]);
    if (!top) return null;
    const name = game.cardName(top);
    game.emit('reveal', { pid: me, card: top.card, text: `${p.name} revealed ${name}.` }, { by: null, manual: false });
    const mine = game.zones.battlefield.map((u) => game.objects.get(u)).filter((o) => o.controller === me && characteristics(game, o).creature);
    const fits = /\bCreature\b/.test(String(game.card(top.card)?.type || '')) && mine.some((o) => sharesCreatureType(game, o, top));
    if (!fits) { toBottom(game, me, [top.uid]); return `${name} went to the bottom of the library`; }
    const { obj } = moveObject(game, top, 'exile', { by: null, quiet: true });
    if (!obj) return null;
    return EFFECTS.castFromHandFree(game, ctx, { zones: ['exile'], only: [obj.uid], orHand: { uid: obj.uid, bottom: true }, prompt: `cast ${name} without paying its mana cost? (If you don't, it goes to the bottom of your library.)` });
  },
  // Descendants' Fury: "you may sacrifice one of them. If you do, reveal cards from the top of your library until you reveal a creature
  // card that shares a creature type with the sacrificed creature. Put that card onto the battlefield and the rest on the bottom of your
  // library in a random order." { furyDig: true }
  furyDig(game, ctx) {
    const me = ctx.controller;
    const can = [...new Set([].concat(ctx.event?.uids || ctx.event?.uid || []))].filter((u) => { const o = game.objects.get(u); return o?.zone === 'battlefield' && o.controller === me; });
    if (!can.length) return null;
    if (!ctx.answer) return wait(me, `${ctx.name}: sacrifice one of them?`, can.map((u) => opt(game, u)), 0, 1);
    const u = picks(ctx).find((x) => can.includes(x));
    if (!u) return 'sacrificed nothing';
    const o = game.objects.get(u), name = game.cardName(o);
    const line = characteristics(game, o).type;
    const changeling = hasKeyword(game, o, 'changeling') || everyTypeLike(game, o);
    moveObject(game, o, 'graveyard', { by: me, sacrifice: true });
    const subs = (l) => (String(l).split(/\s+[—-]\s+/)[1] || '').split(/\s+/).filter(Boolean);
    const want = subs(line);
    const lib = zoneList(game, 'library', me), seen = [];
    let hit = null;
    for (const v of [...lib]) {
      const x = game.objects.get(v), l = String(game.card(x.card)?.type || '');
      const xc = /\bCreature\b/.test(l) && ((game.card(x.card)?.keywords || []).some((k) => /^changeling$/i.test(k)) || everyTypeLike(game, x));
      if (/\bCreature\b/.test(l) && (changeling ? subs(l).length || xc : xc ? want.length : subs(l).some((t) => want.includes(t)))) { hit = x; break; }
      seen.push(v);
    }
    const names = [...seen.map((v) => game.cardName(game.objects.get(v))), ...(hit ? [game.cardName(hit)] : [])];
    if (names.length) game.emit('reveal', { pid: me, text: `${game.playerName(me)} revealed ${names.join(', ')}.` }, { by: null, manual: false });
    if (hit) moveObject(game, hit, 'battlefield', { by: me, quiet: true, controller: me });
    toBottom(game, me, seen);
    return `sacrificed ${name}${hit ? `; ${game.cardName(hit)} entered` : '; no creature card shared a type'}`;
  },
  // ---- cards exiled with a permanent (borrowed.js) ----
  // Koh, the Face Stealer: "Pay 1 life: Choose a creature card exiled with Koh." { borrowChoose: 'card.creature' }
  borrowChoose(game, ctx, filter) {
    const src = game.objects.get(ctx.source);
    if (src?.zone !== 'battlefield') return null;
    const can = exiledWithSource(game, src.uid).filter((x) => matches(game, filter, x, { controller: ctx.controller, source: src.uid })).map((x) => x.uid);
    if (!can.length) return 'no card is exiled with it';
    if (!ctx.answer) return wait(ctx.controller, `${ctx.name}: choose a card exiled with it`, can.map((u) => opt(game, u)), 1, 1);
    const u = picks(ctx).find((x) => can.includes(x));
    if (!u) return null;
    src.borrowChosen = u;
    return `chose ${game.cardName(game.objects.get(u))}`;
  },
  // Mairsil, the Pretender: "you may exile an artifact or creature card from your hand or graveyard and put a cage counter on it."
  // { cageCard: ['Artifact', 'Creature'] }
  cageCard(game, ctx, types) {
    const me = ctx.controller;
    const re = new RegExp(`\\b(${types.join('|')})\\b`);
    const can = [...zoneList(game, 'hand', me), ...zoneList(game, 'graveyard', me)].filter((u) => re.test(String(game.card(game.objects.get(u).card)?.type || '')));
    if (!can.length) return 'no artifact or creature card to exile';
    if (!ctx.answer) return wait(me, `${ctx.name}: exile an artifact or creature card from your hand or graveyard with a cage counter?`, can.map((u) => opt(game, u)), 0, 1);
    const u = picks(ctx).find((x) => can.includes(x));
    if (!u) return 'exiled nothing';
    const name = game.cardName(game.objects.get(u));
    const { obj } = moveObject(game, game.objects.get(u), 'exile', { by: me, quiet: true });
    if (!obj) return null;
    obj.exiledWith = ctx.source;
    putCounters(game, obj, 'cage', 1, me);
    return `exiled ${name} with a cage counter`;
  },
  // Prowling Geistcatcher: "Whenever you sacrifice another creature, exile it. If that creature was a token, put a +1/+1 counter on
  // this creature." { geistcatch: true }
  geistcatch(game, ctx) {
    if (ctx.event?.token) { const me = game.objects.get(ctx.source); if (me?.zone === 'battlefield') putCounters(game, me, '+1/+1', 1, ctx.controller); return 'it was a token: a +1/+1 counter'; }
    return EFFECTS.exileEventCard(game, ctx);
  },
  // "return each card exiled with it to the battlefield under your control" { returnExiledWith: 'you' | 'owner' }
  returnExiledWith(game, ctx, under) {
    const out = [];
    const src = game.objects.get(ctx.source);
    const ids = [...new Set([ctx.source, src?.fellFrom, ctx.event?.oldUid, ctx.event?.uid].filter(Boolean))]; // a leaves-the-battlefield trigger: its old uid
    for (const x of ids.flatMap((u) => exiledWithSource(game, u))) {
      const name = game.cardName(x);
      if (under !== 'hand' && !/\b(Artifact|Creature|Enchantment|Land|Planeswalker|Battle)\b/.test(String(game.card(x.card)?.type || ''))) continue;
      if (under === 'hand') moveObject(game, x, 'hand', { by: ctx.controller }); // "return the exiled cards to their owners' hands" (Angel of Serenity)
      else moveObject(game, x, 'battlefield', { by: ctx.controller, controller: under === 'you' ? ctx.controller : x.owner });
      out.push(name);
    }
    return out.length ? `returned ${out.join(', ')}` : 'no card is exiled with it';
  },
  // Bronzebeak Foragers: "{X}{W}: Put target card with mana value X exiled with this creature into its owner's graveyard. You gain X life."
  // { purgeExiledX: true }
  purgeExiledX(game, ctx) {
    const x = game.objects.get(ctx.stackUid)?.x ?? ctx.x ?? 0;
    const can = exiledWithSource(game, ctx.source).filter((o) => manaValueOf(game, o) === x).map((o) => o.uid);
    if (!can.length) return `no card with mana value ${x} is exiled with it`;
    if (!ctx.answer) return wait(ctx.controller, `${ctx.name}: put which card into its owner's graveyard?`, can.map((u) => opt(game, u)), 1, 1);
    const u = picks(ctx).find((v) => can.includes(v));
    if (!u) return null;
    const name = game.cardName(game.objects.get(u));
    moveObject(game, game.objects.get(u), 'graveyard', { by: ctx.controller, quiet: true });
    const gain = x > 0 ? EFFECTS.gainLife(game, ctx, x, {}) : null;
    return [`put ${name} into its owner's graveyard`, gain].filter(Boolean).join('; ');
  },
  // Colfenor's Urn: "if three or more cards have been exiled with this artifact, sacrifice it. If you do, return those cards to the
  // battlefield under their owner's control." { urnBreak: 3 }
  urnBreak(game, ctx, n) {
    const src = game.objects.get(ctx.source);
    const cards = exiledWithSource(game, ctx.source);
    if (src?.zone !== 'battlefield' || cards.length < n) return null;
    moveObject(game, src, 'graveyard', { by: ctx.controller, sacrifice: true });
    return `sacrificed it; ${EFFECTS.returnExiledWith(game, ctx, 'owner')}`;
  },
  // Kheru Mind-Eater: "that player exiles a card from their hand face down. You may look at cards exiled with this creature, and you
  // may play lands and cast spells from among those cards." { mindEat: true }
  mindEat(game, ctx) {
    const pid = ctx.event?.player;
    const hand = pid ? zoneList(game, 'hand', pid) : [];
    if (!hand.length) return 'their hand is empty';
    if (!ctx.answer) return wait(pid, `${ctx.name}: exile a card from your hand face down`, hand.map((u) => opt(game, u)), 1, 1);
    const u = picks(ctx).find((v) => hand.includes(v)) || hand[0];
    const { obj } = moveObject(game, game.objects.get(u), 'exile', { by: pid, quiet: true, faceDown: true });
    if (!obj) return null;
    obj.exiledWith = ctx.source;
    obj.revealedTo = [ctx.controller];
    obj.playableBy = { pid: ctx.controller, turn: turnNo(game), whileExiled: true, whileSource: ctx.source };
    return `${game.playerName(pid)} exiled a card face down`;
  },
  // Magus of the Abyss: "At the beginning of each player's upkeep, destroy target nonartifact creature that player controls of
  // their choice. It can't be regenerated." The player whose upkeep it is picks. { magusAbyss: true }
  magusAbyss(game, ctx) {
    const pid = game.turn?.active;
    const opts = game.zones.battlefield.filter((u) => { const o = game.objects.get(u); const c = characteristics(game, o); return o.controller === pid && c.creature && !/\bArtifact\b/.test(c.type); });
    if (!pid || !opts.length) return `${game.playerName(pid)} controls no nonartifact creature`;
    if (opts.length > 1 && !ctx.answer) return wait(pid, `${ctx.name}: choose a nonartifact creature of yours to destroy`, opts.map((u) => ({ value: u, label: game.cardName(game.objects.get(u)), card: game.objects.get(u).card })), 1, 1);
    const u = opts.includes(picks(ctx)[0]) ? picks(ctx)[0] : opts[0];
    return EFFECTS.destroy(game, { ...ctx, targets: [u] }, true, { to: 'target' });
  },
  // Marchesa, the Black Rose: "Whenever a creature you control with a +1/+1 counter on it dies, return that card to the battlefield
  // under your control at the beginning of the next end step." { returnDiedAtEnd: true }
  returnDiedAtEnd(game, ctx) {
    const d = [ctx.event?.newUid, ctx.event?.uid].map((u) => game.objects.get(u)).find((x) => x?.zone === 'graveyard');
    if (!d) return null;
    (game.delayed ||= []).push({ step: 'end', afterTurn: -1, controller: ctx.controller, card: null, do: [{ returnFrom: { uid: d.uid, from: 'graveyard', to: 'battlefield', controller: ctx.controller } }], text: `${ctx.name}: return ${game.cardName(d)} to the battlefield` });
    return `${game.cardName(d)} returns at the beginning of the next end step`;
  },
  kindredCharge(game, ctx) {
    const me = ctx.controller;
    const mine = game.zones.battlefield.filter((u) => { const o = game.objects.get(u); return o.controller === me && characteristics(game, o).creature; });
    const types = [...new Set(mine.flatMap((u) => String(characteristics(game, game.objects.get(u)).type).split(/\s+—\s+/)[1]?.split(/\s+/) || []))].filter(Boolean);
    if (!types.length) return `${game.playerName(me)} controls no creature with a creature type`;
    if (types.length > 1 && !ctx.answer) return wait(me, `${ctx.name}: choose a creature type`, types.map((t) => ({ value: t, label: `${t} (${mine.filter((u) => new RegExp(`\\b${t}\\b`).test(characteristics(game, game.objects.get(u)).type)).length})` })), 1, 1, { private: false });
    const t = types.includes(picks(ctx)[0]) ? picks(ctx)[0] : types[0];
    const made = [];
    for (const u of mine.filter((x) => new RegExp(`\\b${t}\\b`).test(characteristics(game, game.objects.get(x)).type))) {
      if (!EFFECTS.copyToken(game, { ...ctx, targets: [u] }, 1, { to: 'target' })) continue;
      const c = game.objects.get(game.zones.battlefield.at(-1));
      c.keywordsKept = [...new Set([...(c.keywordsKept || []), 'haste'])];
      (game.delayed ||= []).push({ step: 'end', afterTurn: -1, controller: me, card: null, do: [{ exileUid: c.uid }], text: `${ctx.name}: exile the token copy` });
      made.push(game.cardName(c));
    }
    return `${game.playerName(me)} chose ${t} and made ${made.length} hasty token cop${made.length === 1 ? 'y' : 'ies'}`;
  },
  // Florian, Voldaren Scion: "look at the top X cards of your library, where X is the total amount of life your opponents
  // lost this turn. Exile one of those cards and put the rest on the bottom of your library in a random order. You may
  // play the exiled card this turn."
  florianLook(game, ctx) {
    const me = ctx.controller;
    const x = game.players.filter((p) => p.id !== me).reduce((n, p) => n + (p.lifeLostThisTurn || 0) + Math.max(0, (p.lastLife ?? p.life) - p.life), 0); // (what triggers.js hasn't counted yet too)
    const top = zoneList(game, 'library', me).slice(0, x);
    if (!top.length) return `${game.playerName(me)}'s opponents lost no life this turn`;
    if (top.length > 1 && !ctx.answer) return wait(me, `${ctx.name}: exile which card? You may play it this turn`, top.map((u) => opt(game, u)), 1, 1);
    const u = picks(ctx).find((v) => top.includes(v)) || top[0];
    const o = moveObject(game, game.objects.get(u), 'exile', { by: null, quiet: true }).obj;
    if (o) o.playableBy = { pid: me, turn: turnNo(game) };
    toBottom(game, me, top.filter((v) => v !== u));
    return `${game.playerName(me)} looked at the top ${top.length} cards, exiled ${o ? game.cardName(o) : 'one'} to play this turn and put the rest on the bottom`;
  },
}; }
