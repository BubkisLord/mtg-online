// Planeswalker effects added by Duet, batches 16 to 21.
// Merged into EFFECTS at the bottom of effects.js, like effects-pw-duet.js (split out of it on 25 Dec 2026).
import { EFFECTS, who, dealDamage } from './effects.js';
import { moveObject, zoneList, setController, becomeCopy, drawCards, shuffleLibrary, searcherOf, foundMove } from './zones.js';
import { characteristics } from './layers.js';
import { scriptByName } from '../cards/registry.js';
import { putCounters } from './counters.js';
import { manaValueOf, countOf } from './targets-filter.js';
import { copyFor, retarget } from './demonstrate.js';
import { shuffle } from './util.js';
import { record, untapOne } from './triggers.js';
import { playerOf } from './effects-pw-duet.js';

export function pwDuetEffects3() { return {
  // ---- Duet batch 16
  // Liliana, Dreadhorde General −9: "Each opponent chooses a permanent they control of each permanent type and
  // sacrifices the rest." { keepOnePerType: true } (each opponent chooses, type by type)
  keepOnePerType(game, ctx) {
    const r = game.objects.get(ctx.stackUid)?.resolving || (ctx.resolving ||= {});
    const TYPES = ['Artifact', 'Creature', 'Enchantment', 'Land', 'Planeswalker', 'Battle'];
    const st = (r.keepType ||= { i: 0, k: 0, kept: [] });
    const order = game.players.filter((p) => !p.lost && p.id !== ctx.controller).map((p) => p.id);
    const perms = (pid) => game.zones.battlefield.filter((u) => game.objects.get(u)?.controller === pid);
    const ofType = (pid, ty) => perms(pid).filter((u) => new RegExp(`\\b${ty}\\b`).test(characteristics(game, game.objects.get(u)).type));
    if (ctx.answer != null && st.i < order.length) {
      const list = ofType(order[st.i], TYPES[st.k]);
      const pick = [].concat(ctx.answer).find((u) => list.includes(u));
      st.kept.push(pick || list[0]);
      st.k++;
    }
    while (st.i < order.length) {
      if (st.k >= TYPES.length) { st.i++; st.k = 0; continue; }
      const pid = order[st.i], ty = TYPES[st.k];
      const list = ofType(pid, ty);
      if (list.length > 1) return { wait: { pid, kind: 'resolve', prompt: `${ctx.name}: choose the ${ty.toLowerCase()} you keep (the rest of your permanents are sacrificed)`, options: list.map((u) => ({ value: u, label: game.cardName(game.objects.get(u)), card: game.objects.get(u).card, primary: st.kept.includes(u) })), min: 1, max: 1, must: true } };
      if (list.length) st.kept.push(list[0]);
      st.k++;
    }
    const out = [];
    for (const pid of order) {
      const gone = perms(pid).filter((u) => !st.kept.includes(u));
      for (const u of gone) moveObject(game, game.objects.get(u), 'graveyard', { by: pid, quiet: true, sacrifice: true });
      out.push(`${game.playerName(pid)} sacrificed ${gone.length} permanent${gone.length === 1 ? '' : 's'}`);
    }
    delete r.keepType;
    return out.join(', ') || null;
  },
  // Lukka, Bound to Ruin −4: "Lukka deals X damage divided as you choose among any number of target creatures and/or
  // planeswalkers, where X is the greatest power among creatures you controlled as you activated this ability."
  // { greatestPowerSplit: true } (X read once, as it starts resolving)
  greatestPowerSplit(game, ctx) {
    const so = game.objects.get(ctx.stackUid);
    let n = so?.splitX;
    if (n == null) {
      n = Math.max(0, ...game.zones.battlefield.map((u) => game.objects.get(u)).filter((o) => o.controller === ctx.controller && characteristics(game, o).creature).map((o) => characteristics(game, o).power || 0));
      if (so) so.splitX = n;
    }
    if (!(n > 0)) return 'no damage: you control no creature with power above 0';
    return EFFECTS.damageSplit(game, ctx, n);
  },
  // Nahiri, Heir of the Ancients +1: "… You may attach an Equipment you control to it." { attachToCreated: true }
  attachToCreated(game, ctx) {
    const st = game.objects.get(ctx.stackUid);
    const t = st && game.objects.get(st.created);
    if (!t || t.zone !== 'battlefield') return null;
    const eqs = game.zones.battlefield.filter((u) => { const o = game.objects.get(u); return o.controller === ctx.controller && /\bEquipment\b/.test(characteristics(game, o).type); });
    if (!eqs.length) return null;
    if (!ctx.answer) return { wait: { pid: ctx.controller, kind: 'resolve', prompt: `${ctx.name}: attach an Equipment to ${game.cardName(t)}?`, options: [...eqs.map((u, i) => ({ value: u, label: game.cardName(game.objects.get(u)), card: game.objects.get(u).card, primary: i === 0 })), { value: 'none', label: "Don't" }], min: 1, max: 1 } };
    const u = [].concat(ctx.answer).find((x) => eqs.includes(x));
    if (!u) return null;
    const eq = game.objects.get(u);
    eq.attachedTo = t.uid;
    return `${game.cardName(eq)} is now attached to ${game.cardName(t)}`;
  },
  // Nahiri, the Unforgiving 0: "Exile target creature or Equipment card with mana value less than Nahiri's loyalty
  // from your graveyard. Create a token that's a copy of it. That token gains haste. Exile it at the beginning of
  // the next end step." { nahiriCopy: true }
  nahiriCopy(game, ctx) {
    const me = game.objects.get(ctx.source);
    const loyalty = me?.zone === 'battlefield' ? me.counters?.loyalty || 0 : 0;
    const fits = zoneList(game, 'graveyard', ctx.controller).filter((u) => { const o = game.objects.get(u); return /\b(Creature|Equipment)\b/.test(game.card(o.card)?.type || '') && manaValueOf(game, o) < loyalty; });
    if (!fits.length) return `no creature or Equipment card in your graveyard has mana value less than ${loyalty}`;
    let u = fits[0];
    if (fits.length > 1) {
      if (!ctx.answer) return { wait: { pid: ctx.controller, kind: 'resolve', prompt: `${ctx.name}: exile which card and make a token copy of it?`, options: fits.map((f) => ({ value: f, label: game.cardName(game.objects.get(f)), card: game.objects.get(f).card })), min: 1, max: 1, must: true } };
      u = [].concat(ctx.answer).find((f) => fits.includes(f)) || fits[0];
    }
    const made = EFFECTS.copyToken(game, { ...ctx, targets: [u] }, 1, { to: 'target', fromGraveyard: true, haste: true, exileAtEnd: true });
    const card = game.objects.get(u);
    const name = game.cardName(card);
    moveObject(game, card, 'exile', { by: null, quiet: true });
    return `exiled ${name}; ${made}`;
  },
  // Oko, Thief of Crowns +1: "Target artifact or creature loses all abilities and becomes a green Elk creature with base
  // power and toughness 3/3." (for good) { elk: true }
  elk(game, ctx, _v, eff) {
    const out = [];
    for (const t of who(game, ctx, eff.to || 'target')) {
      const o = game.objects.get(t);
      if (!o || o.zone !== 'battlefield') continue;
      const legendary = /\bLegendary\b/.test(characteristics(game, o).type);
      o.animated = { main: legendary ? 'Legendary Creature' : 'Creature', types: ['Elk'], colors: ['G'], pt: [3, 3] };
      o.loseAll = true;
      out.push(`${game.cardName(o)} lost all abilities and became a 3/3 green Elk creature`);
    }
    return out.join(', ') || null;
  },
  // Oko, Thief of Crowns −5: "Exchange control of target artifact or creature you control and target creature an
  // opponent controls with power 3 or less." { exchangeControl: true } (nothing happens if either is gone)
  exchangeControl(game, ctx) {
    const [a, b] = (ctx.targets || []).map((t) => game.objects.get(t));
    if (!a || !b || a.zone !== 'battlefield' || b.zone !== 'battlefield') return 'one of them is gone: no exchange';
    const ca = a.controller, cb = b.controller;
    if (ca === cb) return null;
    setController(game, a, cb);
    setController(game, b, ca);
    return `${game.playerName(ca)} and ${game.playerName(cb)} exchanged control of ${game.cardName(a)} and ${game.cardName(b)}`;
  },
  // Kaya, Spirits' Justice: "… you may choose a creature card from among them. Until end of turn, target token you
  // control becomes a copy of it, except it has flying." { kayaCopy: true } (the cards exiled together, settle round)
  kayaCopy(game, ctx) {
    const tok = game.objects.get(ctx.targets?.[0]);
    if (!tok || tok.zone !== 'battlefield' || !tok.token) return null;
    const round = ctx.event?.round;
    const fits = (game.zones.exile || []).filter((u) => { const o = game.objects.get(u); return o && !o.token && o.exileRound === round && o.exiledFrom === ctx.controller && /\bCreature\b/.test(game.card(o.card)?.type || ''); });
    if (!fits.length) return 'no creature card to copy';
    if (!ctx.answer) return { wait: { pid: ctx.controller, kind: 'resolve', prompt: `${ctx.name}: ${game.cardName(tok)} becomes a copy of which card until end of turn (with flying)?`, options: [...fits.map((f, i) => ({ value: f, label: game.cardName(game.objects.get(f)), card: game.objects.get(f).card, primary: i === 0 })), { value: 'none', label: "Don't" }], min: 1, max: 1 } };
    const u = [].concat(ctx.answer).find((f) => fits.includes(f));
    if (!u) return null;
    tok.temp ||= {};
    return becomeCopy(game, tok, game.objects.get(u), { until: 'eot', keywords: ['flying'] }, ctx.controller);
  },
  // Kaya, Spirits' Justice +2: "… then exile a card from a graveyard." { exileFromAGraveyard: true }
  exileFromAGraveyard(game, ctx) {
    const all = game.players.filter((p) => !p.lost).flatMap((p) => zoneList(game, 'graveyard', p.id));
    if (!all.length) return 'no card in any graveyard';
    if (!ctx.answer) return { wait: { pid: ctx.controller, kind: 'resolve', prompt: `${ctx.name}: exile a card from a graveyard`, options: all.map((u) => ({ value: u, label: `${game.cardName(game.objects.get(u))} (${game.playerName(game.objects.get(u).owner)}'s graveyard)`, card: game.objects.get(u).card })), min: 1, max: 1, must: true } };
    const u = [].concat(ctx.answer).find((x) => all.includes(x)) || all[0];
    const o = game.objects.get(u);
    const name = game.cardName(o);
    moveObject(game, o, 'exile', { by: null, quiet: true });
    return `exiled ${name}`;
  },
  // Kaya, Spirits' Justice −2: "Exile target creature you control. For each other player, exile up to one target creature
  // that player controls." { kayaExile: true } (one per controller, and only with a creature of yours among them)
  kayaExile(game, ctx) {
    const ts = (ctx.targets || []).map((t) => game.objects.get(t)).filter((o) => o && o.zone === 'battlefield');
    if (!ts.some((o) => o.controller === ctx.controller)) return 'no creature you control among the targets: nothing is exiled';
    const seen = new Set(), names = [];
    for (const o of ts) {
      if (seen.has(o.controller)) continue;
      seen.add(o.controller);
      names.push(game.cardName(o));
      moveObject(game, o, 'exile', { by: null, quiet: true });
    }
    return `exiled ${names.join(', ')}`;
  },
  // Kaya, Intangible Slayer 0: "Draw two cards. Then each opponent may scry 1." { opponentsScry: 1 }
  opponentsScry(game, ctx) {
    const r = game.objects.get(ctx.stackUid)?.resolving || (ctx.resolving ||= {});
    const st = (r.oppScry ||= { i: 0, out: [] });
    const order = game.players.filter((p) => !p.lost && p.id !== ctx.controller).map((p) => p.id);
    if (ctx.answer != null && st.i < order.length) {
      const pid = order[st.i], top = zoneList(game, 'library', pid)[0];
      if (top && [].concat(ctx.answer)[0] === 'bottom') { const lib = game.zones.byPlayer[pid].library; lib.splice(lib.indexOf(top), 1); lib.push(top); st.out.push(`${game.playerName(pid)} put the top card of their library on the bottom`); }
      st.i++;
    }
    while (st.i < order.length) {
      const pid = order[st.i], top = zoneList(game, 'library', pid)[0];
      if (top) return { wait: { pid, kind: 'resolve', private: true, prompt: `${ctx.name}: scry 1. Keep ${game.cardName(game.objects.get(top))} on top, or put it on the bottom?`, options: [{ value: 'top', label: 'Keep it on top', card: game.objects.get(top).card, primary: true }, { value: 'bottom', label: 'Put it on the bottom' }], min: 1, max: 1 } };
      st.i++;
    }
    const out = st.out.join(', ');
    delete r.oppScry;
    return out || 'each opponent kept their top card';
  },
  // Kaya, Intangible Slayer −3: "Exile target creature or enchantment. If it wasn't an Aura, create a token that's a copy
  // of it, except it's a 1/1 white Spirit creature with flying in addition to its other types." { kayaSpirit: true }
  kayaSpirit(game, ctx) {
    const o = game.objects.get(ctx.targets?.[0]);
    if (!o || o.zone !== 'battlefield') return null;
    const c = characteristics(game, o);
    const name = game.cardName(o);
    const card = o.card ? game.card(o.card) : null;
    const script = o.token ? o.token.script : card ? scriptByName(c.name, card) : null;
    moveObject(game, o, 'exile', { by: null, quiet: true });
    if (/\bAura\b/.test(c.type)) return `exiled ${name} (an Aura: no token)`;
    let [main, sub = ''] = String(c.type).replace(/^Token\s+/, '').split(/\s*—\s*/);
    if (!/\bCreature\b/.test(main)) main = `${main} Creature`;
    if (!/\bSpirit\b/.test(sub)) sub = `${sub} Spirit`.trim();
    const keywords = [...new Set([...c.keywords, 'flying'])];
    const made = EFFECTS.createToken(game, ctx, { name: c.name, pt: [1, 1], colors: ['W'], types: `Token ${main} — ${sub}`, keywords, text: c.text || '', ...(script && { script }) }, {});
    return `exiled ${name}; ${made}`;
  },

  // ---- Duet batch 17
  // Ashiok, Wicked Manipulator +1: "Look at the top two cards of your library. Exile one of them and put the other into your
  // hand." { ashiokLook: true }
  ashiokLook(game, ctx) {
    const p = playerOf(game, ctx.controller);
    if (!p) return null;
    const top = zoneList(game, 'library', p.id).slice(0, 2);
    if (!top.length) return null;
    let ex = top[0];
    if (top.length > 1) {
      if (!ctx.answer) return { wait: { pid: p.id, kind: 'resolve', private: true, must: true, prompt: `${ctx.name}: exile which card? The other goes into your hand.`, options: top.map((u) => ({ value: u, label: game.cardName(game.objects.get(u)), card: game.objects.get(u).card })), min: 1, max: 1 } };
      ex = top.includes([].concat(ctx.answer)[0]) ? [].concat(ctx.answer)[0] : top[0];
    }
    const keep = top.find((u) => u !== ex);
    moveObject(game, game.objects.get(ex), 'exile', { by: p.id, quiet: true });
    if (keep) moveObject(game, game.objects.get(keep), 'hand', { by: p.id, quiet: true });
    return `${p.name} exiled one card and put ${keep ? 'the other' : 'nothing'} into their hand`;
  },
  // Ashiok, Wicked Manipulator −7: "Target player exiles the top X cards of their library, where X is the total mana value of
  // cards you own in exile." { exileTopByExiledMv: true }
  exileTopByExiledMv(game, ctx, _v, eff) {
    const x = (game.zones.exile || []).map((u) => game.objects.get(u)).filter((o) => o && o.owner === ctx.controller && o.card).reduce((n, o) => n + manaValueOf(game, o), 0);
    const out = [];
    for (const t of who(game, ctx, eff.to || 'target')) {
      const q = playerOf(game, t);
      if (!q) continue;
      const cards = zoneList(game, 'library', q.id).slice(0, x);
      for (const u of cards) moveObject(game, game.objects.get(u), 'exile', { by: q.id, quiet: true });
      out.push(`${q.name} exiled the top ${cards.length} card${cards.length === 1 ? '' : 's'} of their library (X = ${x})`);
    }
    return out.join('; ') || null;
  },
  // Kaito, Dancing Shadow: "Whenever one or more creatures you control deal combat damage to a player, you may return one of
  // them to its owner's hand. If you do, you may activate loyalty abilities of Kaito twice this turn rather than only once."
  // { kaitoReturn: true }
  kaitoReturn(game, ctx) {
    const fits = (ctx.event?.uids || []).filter((u) => { const o = game.objects.get(u); return o?.zone === 'battlefield' && o.controller === ctx.controller && characteristics(game, o).creature; });
    if (!fits.length) return null;
    if (!ctx.answer) return { wait: { pid: ctx.controller, kind: 'resolve', prompt: `${ctx.name}: return one of them to its owner's hand? (Kaito's loyalty abilities can then be activated twice this turn)`, options: [...fits.map((u) => ({ value: u, label: `Return ${game.cardName(game.objects.get(u))}`, card: game.objects.get(u).card })), { value: 'none', label: 'Return none' }], min: 1, max: 1 } };
    const u = [].concat(ctx.answer)[0];
    if (!fits.includes(u)) return `${game.playerName(ctx.controller)} returned nothing`;
    const o = game.objects.get(u);
    const name = game.cardName(o);
    moveObject(game, o, 'hand', { by: ctx.controller, quiet: true });
    const me = game.objects.get(ctx.source);
    if (me?.zone === 'battlefield') me.loyaltyTwice = game.turn?.number;
    return `${name} returned to its owner's hand; Kaito's loyalty abilities can be activated twice this turn`;
  },
  // Nissa of Shadowed Boughs −5: "You may put a creature card with mana value less than or equal to the number of lands you
  // control onto the battlefield from your hand or graveyard with two +1/+1 counters on it." { nissaPut: true }
  nissaPut(game, ctx) {
    const p = playerOf(game, ctx.controller);
    if (!p) return null;
    const lands = countOf(game, 'land.you', { controller: p.id, source: ctx.source });
    const fits = [...zoneList(game, 'hand', p.id), ...zoneList(game, 'graveyard', p.id)].filter((u) => { const o = game.objects.get(u); return /\bCreature\b/.test(game.card(o.card)?.type || '') && manaValueOf(game, o) <= lands; });
    if (!fits.length) return `${p.name} has no creature card with mana value ${lands} or less in hand or graveyard`;
    if (!ctx.answer) return { wait: { pid: p.id, kind: 'resolve', prompt: `${ctx.name}: put a creature card (mana value ${lands} or less) onto the battlefield with two +1/+1 counters?`, options: [...fits.map((u) => { const o = game.objects.get(u); return { value: u, label: `${game.cardName(o)} (from your ${o.zone})`, card: o.card }; }), { value: 'none', label: 'None' }], min: 1, max: 1 } };
    const u = [].concat(ctx.answer)[0];
    if (!fits.includes(u)) return `${p.name} put nothing onto the battlefield`;
    const { obj } = moveObject(game, game.objects.get(u), 'battlefield', { by: p.id, quiet: true, controller: p.id });
    if (obj) putCounters(game, obj, '+1/+1', 2, p.id);
    return `${p.name} put ${game.cardName(obj || game.objects.get(u))} onto the battlefield with two +1/+1 counters`;
  },
  // Nissa, Ascended Animist +1: "Create an X/X green Phyrexian Horror creature token, where X is Nissa's loyalty."
  // { horrorByLoyalty: true }
  horrorByLoyalty(game, ctx) {
    const x = Math.max(0, game.objects.get(ctx.source)?.counters?.loyalty || 0);
    return EFFECTS.createToken(game, ctx, { name: 'Phyrexian Horror', pt: [x, x], colors: ['G'], types: 'Token Creature — Phyrexian Horror', keywords: [], text: '' }, {});
  },
  // Nissa, Ascended Animist −7: "Until end of turn, creatures you control get +1/+1 for each Forest you control and gain
  // trample." { pumpPerForest: true }
  pumpPerForest(game, ctx) {
    const n = countOf(game, 'land.you.Forest', { controller: ctx.controller, source: ctx.source });
    const a = EFFECTS.pump(game, ctx, [n, n], { to: 'all:creature.you' });
    EFFECTS.grantKeyword(game, ctx, 'trample', { to: 'all:creature.you' });
    return a ? `creatures got +${n}/+${n} and trample until end of turn` : null;
  },
  // Casualty X (Ob Nixilis, the Adversary): "As you cast this spell, you may sacrifice a creature with power X or greater.
  // When you do, copy this spell. The copy isn't legendary and has starting loyalty X." Asked as a cast trigger; X is the
  // sacrificed creature's power. { casualtyCopy: { loyalty: true } }
  casualtyCopy(game, ctx, spec) {
    const p = playerOf(game, ctx.controller);
    const spell = game.objects.get(ctx.event?.subject);
    if (!p || !spell || spell.zone !== 'stack') return null;
    const fits = game.zones.battlefield.filter((u) => { const o = game.objects.get(u); return o.controller === p.id && characteristics(game, o).creature && (characteristics(game, o).power || 0) >= (spec?.min || 0); });
    if (!fits.length) return null;
    const name = game.cardName(spell);
    if (!ctx.answer) return { wait: { pid: p.id, kind: 'resolve', prompt: `Casualty (${name}): sacrifice a creature to copy it?${spec?.loyalty ? ' The copy isn\u2019t legendary and has starting loyalty equal to its power.' : ''}`, options: [...fits.map((u) => { const o = game.objects.get(u); return { value: u, label: `Sacrifice ${game.cardName(o)} (power ${characteristics(game, o).power || 0})`, card: o.card }; }), { value: 'none', label: 'No casualty' }], min: 1, max: 1 } };
    const u = [].concat(ctx.answer)[0];
    if (!fits.includes(u)) return `${p.name} didn't pay casualty`;
    const o = game.objects.get(u);
    const x = Math.max(0, characteristics(game, o).power || 0);
    const fodder = game.cardName(o);
    moveObject(game, o, 'graveyard', { by: p.id, quiet: true, sacrifice: true });
    const cp = copyFor(game, spell, p, name);
    if (spec?.loyalty) Object.assign(cp.token, { notLegendary: true, loyalty: x });
    if (!spec?.loyalty) retarget(game, cp, name);
    return `${p.name} sacrificed ${fodder} (casualty ${x}); a copy of ${name} goes on the stack${spec?.loyalty ? ` with starting loyalty ${x}` : ''}`;
  },
  // "If you control a Demon or Devil, you gain 2 life." { gainIfControl: { n: 2, filters: ['permanent.you.Demon', 'permanent.you.Devil'] } }
  gainIfControl(game, ctx, spec) {
    const ok = spec.filters.some((f) => countOf(game, f, { controller: ctx.controller, source: ctx.source }) > 0);
    return ok ? EFFECTS.gainLife(game, ctx, spec.n, {}) : null;
  },
  // Discover N: "Exile cards from the top of your library until you exile a nonland card with mana value N or less. Cast it
  // without paying its mana cost or put it into your hand. Put the rest on the bottom in a random order." { discover: 4 }
  discover(game, ctx, n) {
    const p = playerOf(game, ctx.controller);
    if (!p) return null;
    const lib = zoneList(game, 'library', p.id);
    const missed = [];
    let hit = null;
    while (lib.length) {
      const { obj } = moveObject(game, game.objects.get(lib[0]), 'exile', { by: null, quiet: true });
      if (!obj) break;
      const card = game.card(obj.card);
      if (!/\bLand\b/.test(card?.faces?.[0]?.type ?? card?.type ?? '') && manaValueOf(game, obj) <= n) { hit = obj; break; }
      missed.push(obj.uid);
    }
    for (const u of shuffle([...missed])) { const o = game.objects.get(u); if (o?.zone === 'exile') moveObject(game, o, 'library', { index: -1, by: null, quiet: true }); }
    if (!hit) return `${p.name} discovered nothing (no nonland card with mana value ${n} or less)`;
    const name = game.cardName(hit);
    const said = EFFECTS.castFromHandFree(game, ctx, { zones: ['exile'], only: [hit.uid], orHand: hit.uid, prompt: `cast ${name} without paying its mana cost? If you don't, it goes into your hand.` });
    return `${p.name} discovered ${name}${said ? `; ${said}` : ''}`;
  },
  // Quintorius Kand −6: "Exile any number of target cards from your graveyard. Add {R} for each card exiled this way. You
  // may play those cards this turn." { exileYardForMana: true }
  exileYardForMana(game, ctx) {
    const p = playerOf(game, ctx.controller);
    if (!p) return null;
    const yard = zoneList(game, 'graveyard', p.id);
    if (!yard.length) return null;
    if (!ctx.answer) return { wait: { pid: p.id, kind: 'resolve', prompt: `${ctx.name}: exile which cards from your graveyard? Each adds {R}, and you may play them this turn.`, options: yard.map((u) => ({ value: u, label: game.cardName(game.objects.get(u)), card: game.objects.get(u).card })), min: 0, max: yard.length } };
    const picks = [].concat(ctx.answer).filter((u) => yard.includes(u));
    const names = [];
    for (const u of picks) {
      const { obj } = moveObject(game, game.objects.get(u), 'exile', { by: p.id, quiet: true });
      if (!obj) continue;
      obj.playableBy = { pid: p.id, turn: game.turn?.number };
      names.push(game.cardName(obj));
    }
    if (!names.length) return `${p.name} exiled nothing`;
    p.manaPool.R = (p.manaPool.R || 0) + names.length;
    return `${p.name} exiled ${names.join(', ')}, added ${'{R}'.repeat(names.length)} and may play them this turn`;
  },

  // ---- Duet batch 18
  // Rowan, Scholar of Sparks +1: "Rowan deals 1 damage to each opponent. If you've drawn three or more cards this turn,
  // she deals 3 damage to each opponent instead." { rowanPing: true }
  rowanPing(game, ctx) {
    const n = (game.turn?.drawn?.[ctx.controller] || 0) >= 3 ? 3 : 1;
    return EFFECTS.damage(game, ctx, n, { to: 'eachOpponent' });
  },
  // Will, Scholar of Frost −7: "Exile up to five target permanents. For each permanent exiled this way, its controller
  // creates a 4/4 blue and red Elemental creature token." { exileForElementals: tokenSpec }
  exileForElementals(game, ctx, spec) {
    const out = [];
    for (const t of ctx.targets || []) {
      const o = game.objects.get(t);
      if (!o || o.zone !== 'battlefield') continue;
      const pid = o.controller, name = game.cardName(o);
      const { obj } = moveObject(game, o, 'exile', { by: ctx.controller });
      if (!obj) continue;
      EFFECTS.createToken(game, { ...ctx, controller: pid }, spec, {});
      out.push(`${name} exiled; ${game.playerName(pid)} created a 4/4 Elemental`);
    }
    return out.join('; ') || null;
  },
  // Saheeli, Filigree Master +1 (after the scry): "You may tap an untapped artifact you control. If you do, draw a
  // card." { tapArtifactDraw: true }
  tapArtifactDraw(game, ctx) {
    const p = playerOf(game, ctx.controller);
    if (!p) return null;
    const mine = game.zones.battlefield.filter((u) => { const o = game.objects.get(u); return o.controller === p.id && !o.tapped && /\bArtifact\b/.test(characteristics(game, o).type); });
    if (!mine.length) return null;
    if (!ctx.answer) return { wait: { pid: p.id, kind: 'resolve', prompt: `${ctx.name}: tap an untapped artifact you control to draw a card?`, options: mine.map((u) => ({ value: u, label: game.cardName(game.objects.get(u)), card: game.objects.get(u).card })), min: 0, max: 1 } };
    const u = [].concat(ctx.answer).find((v) => mine.includes(v));
    const o = u && game.objects.get(u);
    if (!o || o.tapped) return `${p.name} tapped nothing`;
    o.tapped = true;
    drawCards(game, p.id, 1);
    return `${p.name} tapped ${game.cardName(o)} and drew a card`;
  },
  // Teferi, Temporal Pilgrim −12: "Target opponent chooses a permanent they control and returns it to its owner's hand.
  // Then they shuffle each nonland permanent they control into its owner's library." { teferiReset: true }
  teferiReset(game, ctx) {
    const opp = playerOf(game, (ctx.targets || [])[0]);
    if (!opp) return null;
    const theirs = () => game.zones.battlefield.filter((u) => game.objects.get(u).controller === opp.id);
    let said = '';
    if (theirs().length && !ctx.answer) return { wait: { pid: opp.id, kind: 'resolve', prompt: `${ctx.name}: choose a permanent you control to return to its owner's hand`, options: theirs().map((u) => ({ value: u, label: game.cardName(game.objects.get(u)), card: game.objects.get(u).card })), min: 1, max: 1, must: true } };
    const pick = [].concat(ctx.answer || []).find((u) => theirs().includes(u));
    if (pick) { const o = game.objects.get(pick); said = `${opp.name} returned ${game.cardName(o)} to hand`; moveObject(game, o, 'hand', { by: ctx.controller }); }
    const owners = new Set();
    let n = 0;
    for (const u of theirs()) {
      const o = game.objects.get(u);
      if (/\bLand\b/.test(characteristics(game, o).type)) continue;
      owners.add(o.owner);
      if (moveObject(game, o, 'library', { by: ctx.controller }).obj) n++;
    }
    for (const pid of owners) shuffleLibrary(game, pid);
    return `${said ? `${said}; ` : ''}${opp.name} shuffled ${n} nonland permanent${n === 1 ? '' : 's'} into their library`;
  },
  // Tezzeret, Master of the Bridge −8: "Exile the top ten cards of your library. Put all artifact cards from among them
  // onto the battlefield." { exileTopArtifactsIn: 10 }
  exileTopArtifactsIn(game, ctx, n) {
    const p = playerOf(game, ctx.controller);
    if (!p) return null;
    const top = zoneList(game, 'library', p.id).slice(0, n);
    if (!top.length) return null;
    const exiled = top.map((u) => moveObject(game, game.objects.get(u), 'exile', { by: p.id, quiet: true }).obj).filter(Boolean);
    const arts = exiled.filter((o) => /\bArtifact\b/.test(String(game.card(o.card)?.faces?.[0]?.type ?? game.card(o.card)?.type ?? '')));
    const names = [];
    for (const o of arts) { const r = moveObject(game, o, 'battlefield', { by: p.id, controller: p.id }); if (r.obj) names.push(game.cardName(r.obj)); }
    return `${p.name} exiled the top ${exiled.length}${names.length ? ` and put ${names.join(', ')} onto the battlefield` : '; no artifacts among them'}`;
  },
  // "Whenever this token deals damage to a planeswalker, destroy that planeswalker." (Vraska's Assassin) { destroyHitWalker: true }
  destroyHitWalker(game, ctx) {
    const o = game.objects.get(ctx.event?.perm);
    if (!o || o.zone !== 'battlefield') return null;
    return EFFECTS.destroy(game, { ...ctx, targets: [o.uid] }, true, { to: 'target' });
  },

  // ---- Duet batch 19
  // "Then shuffle." { shuffleYours: true }
  shuffleYours(game, ctx) {
    const p = playerOf(game, ctx.controller);
    if (!p) return null;
    shuffleLibrary(game, p.id);
    return `${p.name} shuffled`;
  },
  // Ajani, Valiant Protector +1: "Reveal cards from the top of your library until you reveal a creature card. Put that card
  // into your hand and the rest on the bottom of your library in a random order." { revealUntilToHand: ['Creature'] }
  revealUntilToHand(game, ctx, kinds) {
    const p = playerOf(game, ctx.controller);
    if (!p) return null;
    const lib = zoneList(game, 'library', p.id);
    const seen = [];
    let hit = null;
    for (const u of [...lib]) {
      const o = game.objects.get(u);
      const line = String(game.card(o.card)?.faces?.[0]?.type ?? game.card(o.card)?.type ?? '');
      if (kinds.some((k) => new RegExp(`\\b${k}\\b`).test(line))) { hit = o; break; }
      seen.push(u);
    }
    const name = hit && game.cardName(hit);
    if (hit) moveObject(game, hit, 'hand', { by: p.id, quiet: true });
    const rest = shuffle([...seen]);
    for (const u of rest) lib.splice(lib.indexOf(u), 1);
    lib.push(...rest);
    return hit ? `${p.name} revealed ${seen.length + 1} cards and put ${name} into their hand` : `${p.name} revealed their library and found no ${kinds.join(' or ').toLowerCase()} card`;
  },
  // Ajani Unrelenting −3: "Ajani deals 4 damage to each creature except for tokens you control." { damageAllButYourTokens: 4 }
  damageAllButYourTokens(game, ctx, n) {
    const src = game.objects.get(ctx.source);
    const hit = game.zones.battlefield.map((u) => game.objects.get(u)).filter((o) => characteristics(game, o).creature && !(o.token && o.controller === ctx.controller));
    for (const o of hit) dealDamage(game, src?.zone === 'battlefield' ? src : null, o.uid, n, ctx);
    return hit.length ? `${n} damage to each of ${hit.length} creature${hit.length === 1 ? '' : 's'}` : 'no creature to damage';
  },
  // "Angrath deals 1 damage to target opponent or planeswalker and each creature that player or that planeswalker's
  // controller controls" (Angrath, Minotaur Pirate +2); "Chandra deals 10 damage to target player and each creature and
  // planeswalker they control" (Chandra, Bold Pyromancer −7). { damageTargetAndTheirs: { n, kinds: 'creature' | 'creature|planeswalker' } }
  damageTargetAndTheirs(game, ctx, spec) {
    const t = (ctx.targets || [])[0];
    if (t == null) return null;
    const src = game.objects.get(ctx.source);
    const from = src?.zone === 'battlefield' ? src : null;
    const pid = game.playerById(t) ? t : game.objects.get(t)?.controller;
    const kinds = String(spec.kinds || 'creature').split('|');
    const theirs = game.zones.battlefield.map((u) => game.objects.get(u)).filter((o) => o.controller === pid && o.uid !== t && kinds.some((k) => (k === 'creature' ? characteristics(game, o).creature : /\bPlaneswalker\b/.test(characteristics(game, o).type))));
    const out = [dealDamage(game, from, t, spec.n, ctx)];
    for (const o of theirs) out.push(dealDamage(game, from, o.uid, spec.n, ctx));
    return out.filter(Boolean).join(', ') || null;
  },
  // Angrath, Minotaur Pirate −11: "Destroy all creatures target opponent controls. Angrath deals damage to that player
  // equal to their total power." { angrathEnd: true }
  angrathEnd(game, ctx) {
    const opp = playerOf(game, (ctx.targets || [])[0]);
    if (!opp) return null;
    const theirs = game.zones.battlefield.map((u) => game.objects.get(u)).filter((o) => o.controller === opp.id && characteristics(game, o).creature);
    const power = theirs.reduce((n, o) => n + Math.max(0, characteristics(game, o).power || 0), 0);
    const said = EFFECTS.destroy(game, { ...ctx, targets: theirs.map((o) => o.uid) }, true, { to: 'target' });
    const src = game.objects.get(ctx.source);
    const hit = power > 0 ? dealDamage(game, src?.zone === 'battlefield' ? src : null, opp.id, power, ctx) : null;
    return [said, hit].filter(Boolean).join('; ') || `${opp.name} had no creatures`;
  },
  // Ashiok, Sculptor of Fears −11: "Gain control of all creatures target opponent controls." { stealCreaturesOf: true }
  stealCreaturesOf(game, ctx) {
    const opp = playerOf(game, (ctx.targets || [])[0]);
    if (!opp) return null;
    const theirs = game.zones.battlefield.map((u) => game.objects.get(u)).filter((o) => o.controller === opp.id && characteristics(game, o).creature);
    if (!theirs.length) return `${opp.name} controls no creatures`;
    return EFFECTS.gainControl(game, { ...ctx, targets: theirs.map((o) => o.uid) }, true, { to: 'target' });
  },

  // ---- Duet batch 20
  // Chandra, Chill of Compliance +1: "Surveil 1. If you put a noncreature, nonland card into your graveyard this
  // way, put that card into your hand." { surveilKeepSpell: true }
  surveilKeepSpell(game, ctx) {
    const p = playerOf(game, ctx.controller);
    if (!p) return null;
    const r = game.objects.get(ctx.stackUid)?.resolving;
    if (!ctx.answer) {
      const top = zoneList(game, 'library', p.id)[0];
      if (r && top) r.chill = { uid: top, card: game.objects.get(top).card };
      return EFFECTS.surveil(game, ctx, 1);
    }
    const said = EFFECTS.surveil(game, ctx, 1);
    const seen = r?.chill;
    if (!seen || zoneList(game, 'library', p.id).includes(seen.uid)) return said; // kept on top
    // the graveyard's top is its last card: the one surveiled there just now
    const yard = zoneList(game, 'graveyard', p.id);
    const o = yard.length ? game.objects.get(yard[yard.length - 1]) : null;
    if (!o || o.card !== seen.card) return said;
    if (!o) return said;
    const type = String(game.card(o.card)?.faces?.[0]?.type ?? game.card(o.card)?.type ?? '');
    if (/\b(Creature|Land)\b/.test(type)) return said;
    const name = game.cardName(o);
    moveObject(game, o, 'hand', { by: p.id, quiet: true });
    return `${said}; ${name} went to their hand`;
  },
  // Chandra, Legacy of Fire 0: "Remove a loyalty counter from each of any number of permanents you control. Exile
  // that many cards from the top of your library. You may play them this turn." { loyaltyForImpulse: true }
  loyaltyForImpulse(game, ctx) {
    const p = playerOf(game, ctx.controller);
    if (!p) return null;
    const have = game.zones.battlefield.map((u) => game.objects.get(u)).filter((o) => o.controller === p.id && (o.counters?.loyalty || 0) > 0);
    if (!ctx.answer) {
      if (!have.length) return null;
      return { wait: { pid: p.id, kind: 'resolve', prompt: `${ctx.name}: remove a loyalty counter from which permanents? (that many cards are exiled for you to play this turn)`, options: have.map((o) => ({ value: o.uid, label: `${game.cardName(o)} (${o.counters.loyalty})`, card: o.card })), min: 0, max: have.length } };
    }
    const picks = have.filter((o) => [].concat(ctx.answer).includes(o.uid));
    for (const o of picks) { o.counters.loyalty -= 1; if (!o.counters.loyalty) o.counters.loyalty = 0; }
    if (!picks.length) return `${p.name} removed no loyalty counters`;
    const ex = EFFECTS.impulse(game, ctx, picks.length, {});
    return [`${p.name} removed a loyalty counter from ${picks.map((o) => game.cardName(o)).join(', ')}`, ex].filter(Boolean).join('; ');
  },
  // Chandra, Spark Hunter +2: "You may sacrifice an artifact or discard a card. If you do, draw a card." { sacOrDiscardDraw: true }
  sacOrDiscardDraw(game, ctx) {
    const p = playerOf(game, ctx.controller);
    if (!p) return null;
    const arts = game.zones.battlefield.map((u) => game.objects.get(u)).filter((o) => o.controller === p.id && /\bArtifact\b/.test(characteristics(game, o).type));
    const hand = zoneList(game, 'hand', p.id);
    if (!ctx.answer) {
      if (!arts.length && !hand.length) return `${p.name} had nothing to sacrifice or discard`;
      const options = [...arts.map((o) => ({ value: o.uid, label: `Sacrifice ${game.cardName(o)}`, card: o.card })), ...hand.map((u) => ({ value: u, label: `Discard ${game.cardName(game.objects.get(u))}`, card: game.objects.get(u).card }))];
      return { wait: { pid: p.id, kind: 'resolve', private: true, prompt: `${ctx.name}: you may sacrifice an artifact or discard a card to draw a card`, options, min: 0, max: 1 } };
    }
    const u = [].concat(ctx.answer)[0];
    const o = u != null ? game.objects.get(u) : null;
    let did = null;
    if (o?.zone === 'battlefield' && arts.includes(o)) did = EFFECTS.sacrificeUid(game, ctx, o.uid);
    else if (o?.zone === 'hand' && hand.includes(u)) {
      const name = game.cardName(o);
      moveObject(game, o, 'graveyard', { by: p.id, quiet: true });
      record(game, { type: 'discard', pid: p.id, card: o.card });
      record(game, { type: 'discards', pid: p.id, n: 1 });
      did = `${p.name} discarded ${name}`;
    }
    if (!did) return `${p.name} didn't sacrifice or discard`;
    drawCards(game, p.id, 1, { by: p.id });
    return `${did} and drew a card`;
  },
  // Dihada, Binder of Wills −3: "Reveal the top four cards of your library. Put any number of legendary cards from
  // among them into your hand and the rest into your graveyard. Create a Treasure token for each card put into your
  // graveyard this way." { dihadaDig: 4 }
  dihadaDig(game, ctx, n) {
    const p = playerOf(game, ctx.controller);
    if (!p) return null;
    const r = game.objects.get(ctx.stackUid)?.resolving;
    const st = r ? (r.dihada ||= { uids: zoneList(game, 'library', p.id).slice(0, n) }) : { uids: zoneList(game, 'library', p.id).slice(0, n) };
    const seen = st.uids.map((u) => game.objects.get(u)).filter((o) => o?.zone === 'library');
    const legendary = seen.filter((o) => /\bLegendary\b/.test(String(game.card(o.card)?.faces?.[0]?.type ?? game.card(o.card)?.type ?? '')));
    if (!ctx.answer && legendary.length) {
      return { wait: { pid: p.id, kind: 'resolve', prompt: `${ctx.name}: put any number of the revealed legendary cards into your hand (the rest go to your graveyard)`, options: legendary.map((o) => ({ value: o.uid, label: game.cardName(o), card: o.card })), min: 0, max: legendary.length } };
    }
    const keep = legendary.filter((o) => [].concat(ctx.answer || []).includes(o.uid));
    const rest = seen.filter((o) => !keep.includes(o));
    for (const o of keep) moveObject(game, o, 'hand', { by: p.id, quiet: true });
    for (const o of rest) moveObject(game, o, 'graveyard', { by: p.id, quiet: true });
    if (rest.length) EFFECTS.createToken(game, ctx, { kind: 'Treasure', n: rest.length }, {});
    const names = (xs) => xs.map((o) => game.cardName(o)).join(', ');
    return `${p.name} revealed ${names(seen) || 'nothing'}${keep.length ? `; kept ${names(keep)}` : ''}${rest.length ? `; ${rest.length} to the graveyard and ${rest.length} Treasure` : ''}`;
  },
  // Dihada, Binder of Wills −11: "Gain control of all nonland permanents until end of turn. Untap them. They gain
  // haste until end of turn." { takeAllNonland: true }
  takeAllNonland(game, ctx) {
    const all = game.zones.battlefield.map((u) => game.objects.get(u)).filter((o) => !/\bLand\b/.test(characteristics(game, o).type));
    const theirs = all.filter((o) => o.controller !== ctx.controller);
    if (theirs.length) EFFECTS.gainControl(game, { ...ctx, targets: theirs.map((o) => o.uid) }, 'eot', { to: 'target' });
    for (const o of all) {
      if (o.zone !== 'battlefield' || o.controller !== ctx.controller) continue;
      untapOne(game, o);
      o.temp = { ...o.temp, keywords: [...new Set([...(o.temp?.keywords || []), 'haste'])] };
    }
    return `took ${theirs.length} nonland permanent${theirs.length === 1 ? '' : 's'} until end of turn, untapped everything and gave it haste`;
  },
  // Dovin, Architect of Law −9: "Tap all permanents target opponent controls. That player skips their next untap
  // step." { tapAllSkipUntap: true } (turns.js reads skipUntapSteps)
  tapAllSkipUntap(game, ctx) {
    const opp = playerOf(game, (ctx.targets || [])[0]);
    if (!opp) return null;
    const theirs = game.zones.battlefield.map((u) => game.objects.get(u)).filter((o) => o.controller === opp.id);
    for (const o of theirs) o.tapped = true;
    opp.skipUntapSteps = (opp.skipUntapSteps || 0) + 1;
    return `tapped ${theirs.length} permanent${theirs.length === 1 ? '' : 's'} of ${opp.name}; they skip their next untap step`;
  },

  // ---- Duet batch 21
  // Elspeth, Undaunted Hero −2: "Search your library and/or graveyard for a card named Sunlit Hoplite and put it onto
  // the battlefield. If you search your library this way, shuffle." { fetchNamed: 'Sunlit Hoplite' }
  fetchNamed(game, ctx, name) {
    const p = playerOf(game, ctx.controller);
    if (!p) return null;
    const isIt = (u) => game.cardName(game.objects.get(u)) === name;
    const yard = zoneList(game, 'graveyard', p.id).filter(isIt);
    const lib = zoneList(game, 'library', p.id).filter(isIt);
    const opts = [...(yard.length ? [{ value: yard[yard.length - 1], label: `${name} from your graveyard`, card: game.objects.get(yard[yard.length - 1]).card }] : []), ...(lib.length ? [{ value: lib[0], label: `${name} from your library`, card: game.objects.get(lib[0]).card }] : [])];
    if (!opts.length) { shuffleLibrary(game, p.id); return `${p.name} found no ${name} and shuffled`; }
    if (!ctx.answer && opts.length > 1) return { wait: { pid: searcherOf(game, p.id), kind: 'resolve', prompt: `${ctx.name}: put ${name} onto the battlefield from where?`, options: opts, min: 1, max: 1 } };
    const u = opts.length > 1 ? ([].concat(ctx.answer).find((v) => opts.some((o) => o.value === v)) ?? opts[0].value) : opts[0].value;
    const fromLib = lib.includes(u);
    const { taken } = foundMove(game, p.id, game.objects.get(u), 'battlefield', { by: p.id, quiet: true });
    if (taken) { shuffleLibrary(game, p.id); return `${p.name} found ${name}, and it was exiled`; }
    shuffleLibrary(game, p.id); // the library was searched either way unless only the graveyard was
    return `${p.name} put ${name} onto the battlefield from their ${fromLib ? 'library' : 'graveyard'}`;
  },
  // Garruk, Veiled Butcher −2: "… If you sacrificed a creature this way, create a 4/4 green Beast creature token with
  // trample." (after a sacrificeEach) { ifYouSacrificed: tokenSpec }
  ifYouSacrificed(game, ctx, spec) {
    const so = game.objects.get(ctx.stackUid);
    if (!(so?.sacrificedBy || []).includes(ctx.controller)) return `${game.playerName(ctx.controller)} sacrificed nothing`;
    return EFFECTS.createToken(game, ctx, spec, {});
  },
  // Garruk, Veiled Butcher −3: "Each opponent discards two cards. For each opponent who didn't discard two nonland cards
  // this way, you draw a card." { discardTwoOrDraw: true }
  discardTwoOrDraw(game, ctx) {
    const r = game.objects.get(ctx.stackUid)?.resolving;
    const opps = (game.players || []).filter((x) => !x.lost && x.id !== ctx.controller);
    const st = r ? (r.garruk ||= { yard: Object.fromEntries(opps.map((x) => [x.id, zoneList(game, 'graveyard', x.id).length])) }) : { yard: Object.fromEntries(opps.map((x) => [x.id, zoneList(game, 'graveyard', x.id).length])) };
    const said = EFFECTS.discard(game, ctx, 2, { to: 'eachOpponent' });
    if (said?.wait) return said;
    let n = 0;
    for (const x of opps) {
      const fresh = zoneList(game, 'graveyard', x.id).slice(st.yard[x.id] ?? 0).map((u) => game.objects.get(u));
      if (fresh.filter((o) => !/\bLand\b/.test(String(game.card(o.card)?.type || ''))).length < 2) n++;
    }
    if (n) drawCards(game, ctx.controller, n, { by: ctx.controller });
    return [said, n ? `${game.playerName(ctx.controller)} drew ${n}` : null].filter(Boolean).join('; ');
  },
}; }
