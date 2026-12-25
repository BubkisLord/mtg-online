// One-off effects of cards in the decks that the drafter doesn't read (lane C), continued.
// Merged into EFFECTS at the bottom of effects.js, like effects-lanec.js (split out of it on 25 Dec 2026).
// The hand-written scripts are in cards/scripts-lanec.js.
import { moveObject, zoneList, setController } from './zones.js';
import { rand } from './util.js';
import { characteristics } from './layers.js';
import { putCounters } from './counters.js';
import { matches, countOf, manaValueOf } from './targets-filter.js';
import { EFFECTS, who } from './effects.js';
import { scriptByName } from '../cards/registry.js';
import { stOf, wait, picks, opt, toBottom, alive, isCreatureCard, turnNo } from './effects-lanec.js';

// May this Aura card (in a hand or graveyard) enchant `host`? By its "Enchant …" (script.aura)
function canEnchant(game, aura, host) {
  const card = game.card(aura?.card);
  const want = card && scriptByName(card.name, card)?.aura;
  if (!want || want === 'player' || !host || host.zone !== 'battlefield') return false;
  if (want === 'creature') return !!characteristics(game, host).creature;
  return matches(game, want, host, { controller: aura.owner, source: aura.uid });
}
const isAuraCard = (game, o) => /\bAura\b/.test(String(game.card(o?.card)?.type || ''));
function putAuraOn(game, pid, u, host) {
  const o = game.objects.get(u);
  if (!o || !canEnchant(game, o, host)) return null;
  const { obj } = moveObject(game, o, 'battlefield', { by: pid, quiet: true, controller: pid });
  if (obj) obj.attachedTo = host.uid;
  return obj;
}

export function laneCEffects2() { return {
  // Young Hero Role: "Whenever this creature attacks, if its toughness is 3 or less, put a +1/+1 counter on it."
  youngHero(game, ctx) {
    const o = game.objects.get(ctx.source);
    if (!o || o.zone !== 'battlefield' || (characteristics(game, o).toughness ?? 0) > 3) return null;
    putCounters(game, o, '+1/+1', 1, ctx.controller);
    return `${game.cardName(o)} got a +1/+1 counter`;
  },
  // Ox Drover: "target opponent creates a 2/4 white Ox creature token and you draw a card." { oxDrover: true }
  oxDrover(game, ctx) {
    const made = EFFECTS.createToken(game, ctx, { name: 'Ox', pt: [2, 4], colors: ['W'], types: 'Token Creature — Ox', keywords: [], text: '' }, { to: 'target' });
    return [made, EFFECTS.draw(game, ctx, 1, {})].filter(Boolean).join('; ');
  },
  // Ajani's Chosen: "create a 2/2 white Cat creature token. If that enchantment is an Aura, you may attach it to the token."
  ajaniCat(game, ctx) {
    const st = stOf(game, ctx);
    if (!st.cat) {
      EFFECTS.createToken(game, ctx, { name: 'Cat', pt: [2, 2], colors: ['W'], types: 'Token Creature — Cat', keywords: [], text: '' }, {});
      st.cat = game.zones.battlefield.at(-1);
      const e = game.objects.get(ctx.event?.newUid ?? ctx.event?.uid);
      if (e?.zone === 'battlefield' && /\bAura\b/.test(characteristics(game, e).type) && e.controller === ctx.controller) { st.aura = e.uid; return wait(ctx.controller, `${ctx.name}: attach ${game.cardName(e)} to the Cat?`, [{ value: 'yes', label: 'Attach it' }, { value: 'no', label: 'Leave it' }], 1, 1); }
    }
    const a = game.objects.get(st.aura), cat = game.objects.get(st.cat);
    delete st.cat; delete st.aura;
    if (a && cat && picks(ctx)[0] === 'yes' && a.zone === 'battlefield' && cat.zone === 'battlefield') { a.attachedTo = cat.uid; return `created a Cat and attached ${game.cardName(a)} to it`; }
    return 'created a 2/2 Cat';
  },
  // Retether: "Return each Aura card from your graveyard to the battlefield. Only creatures can be enchanted this way." Each goes on
  // a creature its controller picks. { retether: true }
  retether(game, ctx) {
    const me = ctx.controller, st = stOf(game, ctx);
    st.left ??= zoneList(game, 'graveyard', me).filter((u) => isAuraCard(game, game.objects.get(u)));
    st.n ??= 0;
    if (st.asked) { const host = game.objects.get(picks(ctx)[0]); if (putAuraOn(game, me, st.asked, host)) st.n++; delete st.asked; }
    while (st.left.length) {
      const u = st.left.shift(), a = game.objects.get(u);
      const hosts = game.zones.battlefield.filter((h) => canEnchant(game, a, game.objects.get(h)) && characteristics(game, game.objects.get(h)).creature);
      if (!hosts.length) continue;
      if (hosts.length === 1) { if (putAuraOn(game, me, u, game.objects.get(hosts[0]))) st.n++; continue; }
      st.asked = u;
      return wait(me, `${ctx.name}: put ${game.cardName(a)} onto which creature?`, hosts.map((h) => opt(game, h)), 1, 1);
    }
    const n = st.n; delete st.left; delete st.n;
    return `${game.playerName(me)} returned ${n} Aura${n === 1 ? '' : 's'}`;
  },
  // Unfinished Business: "Return target creature card from your graveyard to the battlefield, then return up to two target Aura
  // and/or Equipment cards from your graveyard to the battlefield attached to that creature." { unfinishedBusiness: true }
  unfinishedBusiness(game, ctx) {
    const me = ctx.controller, st = stOf(game, ctx);
    if (!st.host) {
      const c = game.objects.get(ctx.targets?.[0]);
      if (!c || c.zone !== 'graveyard') return null;
      st.host = moveObject(game, c, 'battlefield', { by: me, quiet: true, controller: me }).obj?.uid;
      const host = game.objects.get(st.host);
      const can = zoneList(game, 'graveyard', me).filter((u) => { const x = game.objects.get(u); return (isAuraCard(game, x) && canEnchant(game, x, host)) || /\bEquipment\b/.test(game.card(x.card)?.type || ''); });
      if (host && can.length) return wait(me, `${ctx.name}: return up to two Aura and/or Equipment cards attached to ${game.cardName(host)}`, can.map((u) => opt(game, u)), 0, Math.min(2, can.length));
    }
    const host = game.objects.get(st.host); delete st.host;
    if (!host) return null;
    const out = [`${game.cardName(host)} returned to the battlefield`];
    for (const u of picks(ctx).slice(0, 2)) {
      const x = game.objects.get(u);
      if (!x || x.zone !== 'graveyard' || x.owner !== me) continue;
      if (isAuraCard(game, x)) { const a = putAuraOn(game, me, u, host); if (a) out.push(`${game.cardName(a)} attached`); }
      else if (/\bEquipment\b/.test(game.card(x.card)?.type || '')) { const { obj } = moveObject(game, x, 'battlefield', { by: me, quiet: true, controller: me }); if (obj) { obj.attachedTo = host.uid; out.push(`${game.cardName(obj)} attached`); } }
    }
    return out.join('; ');
  },
  // Songbirds' Blessing: "reveal cards from the top of your library until you reveal an Aura card. You may put that card onto the
  // battlefield. If you don't, put it into your hand. Put the rest on the bottom of your library in a random order."
  songbirds(game, ctx) {
    const me = ctx.controller, st = stOf(game, ctx);
    if (!st.found) {
      const lib = zoneList(game, 'library', me), shown = [];
      let hit = null;
      for (const u of lib) { shown.push(u); if (isAuraCard(game, game.objects.get(u))) { hit = u; break; } }
      toBottom(game, me, shown.filter((u) => u !== hit));
      if (!hit) return `${game.playerName(me)} revealed no Aura card`;
      st.found = hit;
      const hosts = game.zones.battlefield.filter((h) => canEnchant(game, game.objects.get(hit), game.objects.get(h)));
      return wait(me, `${ctx.name}: put ${game.cardName(game.objects.get(hit))} onto the battlefield (on which permanent), or into your hand?`, [...hosts.map((h) => opt(game, h)), { value: 'hand', label: 'Into my hand' }], 1, 1);
    }
    const u = st.found; delete st.found;
    const host = game.objects.get(picks(ctx)[0]);
    const a = host && putAuraOn(game, me, u, host);
    if (a) return `${game.cardName(a)} entered attached to ${game.cardName(host)}`;
    const o = game.objects.get(u);
    if (o?.zone === 'library') moveObject(game, o, 'hand', { by: me, quiet: true });
    return `${game.playerName(me)} put ${o ? game.cardName(o) : 'the Aura'} into their hand`;
  },
  // Liberated Livestock: "create a 1/1 white Cat creature token with lifelink, a 1/1 white Bird creature token with flying, and a 2/4
  // white Ox creature token. For each of those tokens, you may put an Aura card from your hand and/or graveyard onto the battlefield
  // attached to it." { livestock: true }
  livestock(game, ctx) {
    const me = ctx.controller, st = stOf(game, ctx);
    if (!st.toks) {
      st.toks = [];
      for (const [name, pt, kw] of [['Cat', [1, 1], 'lifelink'], ['Bird', [1, 1], 'flying'], ['Ox', [2, 4], null]]) {
        EFFECTS.createToken(game, ctx, { name, pt, colors: ['W'], types: `Token Creature — ${name}`, keywords: kw ? [kw] : [], text: kw ? kw[0].toUpperCase() + kw.slice(1) : '' }, {});
        st.toks.push(game.zones.battlefield.at(-1));
      }
      st.i = 0;
    } else if (st.asked) { const u = picks(ctx)[0]; if (u && u !== 'none') putAuraOn(game, me, u, game.objects.get(st.toks[st.i])); st.i++; delete st.asked; }
    for (; st.i < st.toks.length; st.i++) {
      const host = game.objects.get(st.toks[st.i]);
      const auras = [...zoneList(game, 'hand', me), ...zoneList(game, 'graveyard', me)].filter((u) => isAuraCard(game, game.objects.get(u)) && canEnchant(game, game.objects.get(u), host));
      if (!auras.length) continue;
      st.asked = true;
      return wait(me, `${ctx.name}: put an Aura from your hand or graveyard onto the ${game.cardName(host)}?`, [...auras.map((u) => opt(game, u)), { value: 'none', label: 'None' }], 1, 1);
    }
    delete st.toks; delete st.i;
    return `${game.playerName(me)} created a Cat, a Bird and an Ox`;
  },
  // Wall of Reverence: "you may gain life equal to the power of target creature you control." { gainTargetPower: true }
  gainTargetPower(game, ctx) {
    const o = game.objects.get(ctx.targets?.[0]);
    if (!o || o.zone !== 'battlefield') return null;
    const n = Math.max(0, characteristics(game, o).power || 0);
    return n ? EFFECTS.gainLife(game, ctx, n, { to: 'you' }) : null;
  },
  // Canopy Gargantuan: "put a number of +1/+1 counters on each other creature you control equal to that creature's toughness."
  countersByToughness(game, ctx) {
    const out = [];
    for (const u of game.zones.battlefield) {
      const o = game.objects.get(u), c = characteristics(game, o);
      if (u === ctx.source || o.controller !== ctx.controller || !c.creature || !(c.toughness > 0)) continue;
      putCounters(game, o, '+1/+1', c.toughness, ctx.controller); out.push(`${game.cardName(o)} +${c.toughness}`);
    }
    return out.length ? `+1/+1 counters: ${out.join(', ')}` : null;
  },
  // Walking Bulwark: "Until end of turn, target creature with defender gains haste, can attack as though it didn't have defender,
  // and assigns combat damage equal to its toughness rather than its power." { bulwark: true }
  bulwark(game, ctx) {
    const o = game.objects.get(ctx.targets?.[0]);
    if (!o || o.zone !== 'battlefield') return null;
    o.temp.keywords = [...new Set([...(o.temp.keywords || []), 'haste', 'ignoreDefender'])];
    o.temp.assignToughness = true;
    return `${game.cardName(o)} gains haste, can attack and deals damage equal to its toughness this turn`;
  },
  // Tree of Redemption: "Exchange your life total with this creature's toughness." { treeSwap: true }
  treeSwap(game, ctx) {
    const o = game.objects.get(ctx.source), p = game.playerById(ctx.controller);
    if (!o || o.zone !== 'battlefield' || !p) return null;
    const t = characteristics(game, o).toughness || 0, life = p.life;
    o.toughSet = life; // its toughness becomes your old life total (layers.js)
    p.life = t;
    return `${p.name}'s life is now ${t}; ${game.cardName(o)}'s toughness is now ${life}`;
  },
  // Jaws of Defeat: "target opponent loses life equal to the difference between that creature's power and its toughness."
  jawsOfDefeat(game, ctx) {
    const o = game.objects.get(ctx.event?.newUid ?? ctx.event?.uid);
    const c = o?.zone === 'battlefield' ? characteristics(game, o) : null;
    const n = c ? Math.abs((c.power || 0) - (c.toughness || 0)) : 0;
    return n ? EFFECTS.loseLife(game, ctx, n, { to: 'target' }) : 'no difference';
  },
  // Tip the Scales: "Sacrifice a creature. When you do, all creatures get -X/-X until end of turn, where X is the sacrificed
  // creature's toughness." { tipScales: true }
  tipScales(game, ctx) {
    const me = ctx.controller;
    const mine = game.zones.battlefield.filter((u) => { const o = game.objects.get(u); return o.controller === me && characteristics(game, o).creature; });
    if (!mine.length) return `${game.playerName(me)} has no creature to sacrifice`;
    if (mine.length > 1 && !ctx.answer) return wait(me, `${ctx.name}: sacrifice which creature? (all creatures get -X/-X, X its toughness)`, mine.map((u) => opt(game, u)), 1, 1);
    const o = game.objects.get(picks(ctx).find((u) => mine.includes(u)) || mine[0]);
    const x = Math.max(0, characteristics(game, o).toughness || 0), name = game.cardName(o);
    moveObject(game, o, 'graveyard', { by: me, quiet: true, sacrifice: true });
    if (x) EFFECTS.pump(game, ctx, [-x, -x], { to: 'all:creature' });
    return `${game.playerName(me)} sacrificed ${name}; all creatures get -${x}/-${x} until end of turn`;
  },
  // Expel the Interlopers: "Choose a number between 0 and 10. Destroy all creatures with power greater than or equal to the chosen
  // number." { expel: true }
  expel(game, ctx) {
    const me = ctx.controller;
    if (!ctx.answer) return wait(me, `${ctx.name}: choose a number from 0 to 10 (creatures with at least that much power are destroyed)`, Array.from({ length: 11 }, (_, i) => ({ value: String(i), label: String(i) })), 1, 1, { private: false });
    const n = Math.max(0, Math.min(10, Number(picks(ctx)[0]) || 0));
    const doomed = game.zones.battlefield.filter((u) => { const c = characteristics(game, game.objects.get(u)); return c.creature && (c.power || 0) >= n; });
    const r = doomed.length ? EFFECTS.destroy(game, { ...ctx, targets: doomed }, true, { to: 'target' }) : null;
    return `${game.playerName(me)} chose ${n}${r ? `; ${r}` : ''}`;
  },
  // Slaughter the Strong: "Each player chooses any number of creatures they control with total power 4 or less, then sacrifices
  // all other creatures they control." Each keeps the strongest set it can (its own pick, one at a time). { slaughter: 4 }
  slaughter(game, ctx, cap) {
    const st = stOf(game, ctx);
    st.ps ??= alive(game); st.keep ||= {}; st.i ??= 0;
    const creatures = (pid) => game.zones.battlefield.filter((u) => { const o = game.objects.get(u); return o.controller === pid && characteristics(game, o).creature; });
    const pw = (u) => Math.max(0, characteristics(game, game.objects.get(u)).power || 0);
    if (st.asked) { const pid = st.asked; for (const u of picks(ctx)) if (u !== 'done' && creatures(pid).includes(u)) (st.keep[pid] ||= []).push(u); if (picks(ctx).includes('done') || !picks(ctx).length) st.i++; delete st.asked; }
    while (st.i < st.ps.length) {
      const pid = st.ps[st.i], kept = st.keep[pid] || [], used = kept.reduce((n, u) => n + pw(u), 0);
      const can = creatures(pid).filter((u) => !kept.includes(u) && used + pw(u) <= cap);
      if (!can.length) { st.i++; continue; }
      st.asked = pid;
      return wait(pid, `${ctx.name}: keep which creature? (total power ${cap} or less; ${cap - used} left) — the others are sacrificed`, [...can.map((u) => opt(game, u)), { value: 'done', label: 'Keep no more' }], 1, 1, { private: false });
    }
    const out = [];
    for (const pid of st.ps) { const gone = creatures(pid).filter((u) => !(st.keep[pid] || []).includes(u)); for (const u of gone) moveObject(game, game.objects.get(u), 'graveyard', { by: pid, quiet: true, sacrifice: true }); if (gone.length) out.push(`${game.playerName(pid)} sacrificed ${gone.length}`); }
    delete st.ps; delete st.keep; delete st.i;
    return out.join('; ') || 'nobody sacrificed anything';
  },
  // Reunion of the House: "Return any number of target creature cards with total power 10 or less from your graveyard to the
  // battlefield." Chosen as it resolves, one at a time. { reunion: 10 }
  reunion(game, ctx, cap) {
    const me = ctx.controller, st = stOf(game, ctx);
    st.got ||= [];
    const pw = (u) => parseInt(game.card(game.objects.get(u).card)?.pt?.[0], 10) || 0;
    if (ctx.answer) { const u = picks(ctx)[0]; if (u && u !== 'done') st.got.push(u); else st.reuEnd = true; }
    const used = st.got.reduce((n, u) => n + pw(u), 0);
    const can = st.reuEnd ? [] : zoneList(game, 'graveyard', me).filter((u) => !st.got.includes(u) && isCreatureCard(game, game.objects.get(u)) && used + pw(u) <= cap);
    if (can.length) return wait(me, `${ctx.name}: return which creature card? (total power ${cap} or less; ${cap - used} left)`, [...can.map((u) => opt(game, u)), { value: 'done', label: 'No more' }], 1, 1);
    const names = st.got.map((u) => { const o = game.objects.get(u); if (o?.zone !== 'graveyard') return null; moveObject(game, o, 'battlefield', { by: me, quiet: true, controller: me }); return game.cardName(o); }).filter(Boolean);
    delete st.got; delete st.reuEnd;
    return names.length ? `${game.playerName(me)} returned ${names.join(', ')}` : 'nothing returned';
  },
  // Betor, Ancestor's Voice: counters on the first target equal to the life you gained this turn; the second target (a creature card
  // in your graveyard) returns if its mana value is at most the life you lost this turn. { betorEnd: true }
  betorEnd(game, ctx) {
    const p = game.playerById(ctx.controller), out = [];
    const [a, b] = ctx.targets || [];
    const c = game.objects.get(a), gained = countOf(game, 'lifeGainedThisTurn', ctx), lost = (p?.lifeLostThisTurn || 0) + Math.max(0, (p?.lastLife ?? p?.life ?? 0) - (p?.life ?? 0));
    if (c?.zone === 'battlefield' && gained > 0) { putCounters(game, c, '+1/+1', gained, ctx.controller); out.push(`${game.cardName(c)} got ${gained} +1/+1 counters`); }
    const y = game.objects.get(b);
    if (y?.zone === 'graveyard' && manaValueOf(game, y) <= lost) { moveObject(game, y, 'battlefield', { by: ctx.controller, quiet: true, controller: ctx.controller }); out.push(`${game.cardName(y)} returned to the battlefield`); }
    return out.join('; ') || null;
  },
  // Patron of the Vein: "exile it and put a +1/+1 counter on each Vampire you control." { patronVein: true }
  patronVein(game, ctx) {
    const d = [ctx.event?.newUid, ctx.event?.uid].map((u) => game.objects.get(u)).find((x) => x?.zone === 'graveyard');
    if (d) moveObject(game, d, 'exile', { by: null, quiet: true });
    let n = 0;
    for (const u of game.zones.battlefield) { const o = game.objects.get(u); if (o.controller === ctx.controller && /\bVampire\b/.test(characteristics(game, o).type)) { putCounters(game, o, '+1/+1', 1, ctx.controller); n++; } }
    return `${d ? 'exiled it; ' : ''}${n} Vampire${n === 1 ? '' : 's'} got a +1/+1 counter`;
  },
  // Crimson Honor Guard: "At the beginning of each player's end step, this creature deals 4 damage to that player unless they
  // control a commander." { honorGuard: 4 }
  honorGuard(game, ctx, n) {
    const pid = game.turn?.active, src = game.objects.get(ctx.source);
    if (!pid || !src || src.zone !== 'battlefield') return null;
    if (game.zones.battlefield.some((u) => { const o = game.objects.get(u); return o.controller === pid && o.isCommander; })) return `${game.playerName(pid)} controls a commander`;
    return EFFECTS.damage(game, { ...ctx, targets: [pid] }, n, { to: 'target' });
  },
  // Drana, Kalastria Bloodchief: "Target creature gets -0/-X until end of turn and Drana gets +X/+0 until end of turn." { drana: true }
  drana(game, ctx) {
    const x = game.objects.get(ctx.stackUid)?.x ?? ctx.x ?? 0;
    const out = [EFFECTS.pump(game, ctx, [0, -x], { to: 'target' }), EFFECTS.pump(game, ctx, [x, 0], { to: 'self' })];
    return out.filter(Boolean).join('; ') || null;
  },
  // Kindred Charge: "Choose a creature type. For each creature you control of the chosen type, create a token that's a copy of that
  // creature. Those tokens gain haste. Exile them at the beginning of the next end step." { kindredCharge: true }
  // Fell Shepherd: "return to your hand all creature cards that were put into your graveyard from the battlefield this turn" { fallenToHand: 'hand' }
  fallenToHand(game, ctx, to) {
    const t = turnNo(game);
    const those = zoneList(game, 'graveyard', ctx.controller).filter((u) => { const o = game.objects.get(u); return o.fellTurn === t && isCreatureCard(game, o); });
    for (const u of those) moveObject(game, game.objects.get(u), to === 'battlefield' ? 'battlefield' : 'hand', { by: null, quiet: true, ...(to === 'battlefield' && { controller: ctx.controller }) });
    return those.length ? `${those.length} creature card${those.length === 1 ? '' : 's'} returned to ${to === 'battlefield' ? 'the battlefield' : 'hand'}` : 'no creature cards died this turn';
  },
  // Fecundity: "Whenever a creature dies, that creature's controller may draw a card." { eventControllerMayDraw: 1 }
  eventControllerMayDraw(game, ctx, n) {
    const pid = ctx.event?.controller ?? ctx.event?.snap?.controller ?? game.objects.get(ctx.event?.subject)?.controller; // Synapse Sliver: the Sliver's controller
    if (!pid || !game.playerById(pid) || game.playerById(pid).lost) return null;
    if (!ctx.answer) return wait(pid, `${ctx.name}: draw a card?`, [{ value: 'yes', label: 'Draw a card' }, { value: 'no', label: "Don't draw" }], 1, 1);
    if (picks(ctx)[0] !== 'yes') return `${game.playerName(pid)} didn't draw`;
    return EFFECTS.draw(game, { ...ctx, controller: pid }, n || 1, { to: 'you' });
  },
  // Brooding Saurian: "At the beginning of each end step, each player gains control of all nontoken permanents they own." { ownersTakeBack: true }
  ownersTakeBack(game) {
    const out = [];
    for (const u of [...game.zones.battlefield]) {
      const o = game.objects.get(u);
      if (!o || o.token || o.controller === o.owner || !game.playerById(o.owner) || game.playerById(o.owner).lost) continue;
      setController(game, o, o.owner);
      out.push(`${game.playerName(o.owner)} took back ${game.cardName(o)}`);
    }
    return out.join(', ') || null;
  },
  // Deepfire Elemental: "{X}{X}{1}: Destroy target artifact or creature with mana value X." (checked as it resolves) { destroyMvX: true }
  destroyMvX(game, ctx) {
    const x = game.objects.get(ctx.stackUid)?.x ?? ctx.x ?? 0;
    const o = game.objects.get(ctx.targets?.[0]);
    if (!o || o.zone !== 'battlefield') return null;
    if (manaValueOf(game, o) !== x) return `${game.cardName(o)} doesn't have mana value ${x}`;
    return EFFECTS.destroy(game, ctx, true, { to: 'target' });
  },
  // Sudden Demise: "Choose a color. Sudden Demise deals X damage to each creature of the chosen color." { colorSweep: true }
  colorSweep(game, ctx) {
    const x = game.objects.get(ctx.stackUid)?.x ?? ctx.x ?? 0;
    const C = { W: 'white', U: 'blue', B: 'black', R: 'red', G: 'green' };
    if (!ctx.answer) return wait(ctx.controller, `${ctx.name}: choose a color`, Object.entries(C).map(([k, v]) => ({ value: k, label: `${v[0].toUpperCase()}${v.slice(1)} (${game.zones.battlefield.filter((u) => { const o = game.objects.get(u); const c = characteristics(game, o); return c.creature && (c.colors || []).includes(k); }).length} creatures)` })), 1, 1);
    const k = C[picks(ctx)[0]] ? picks(ctx)[0] : 'W';
    const hit = game.zones.battlefield.filter((u) => { const o = game.objects.get(u); const c = characteristics(game, o); return c.creature && (c.colors || []).includes(k); });
    if (!hit.length || !x) return `no ${C[k]} creature was dealt damage`;
    return EFFECTS.damage(game, { ...ctx, targets: hit }, x, { to: 'target' });
  },
  // "loses all abilities and becomes a green Snake with base power and toughness 1/1" until end of turn (Snakeform, Polymorphist's
  // Jest): { loseAllBecome: { types, colors, pt }, to: 'target' | 'creaturesOfTarget' }
  loseAllBecome(game, ctx, spec, eff) {
    const ids = eff.to === 'creaturesOfTarget'
      ? game.zones.battlefield.filter((u) => { const o = game.objects.get(u); return (ctx.targets || []).includes(o.controller) && characteristics(game, o).creature; })
      : who(game, ctx, eff.to || 'target').map((x) => (typeof x === 'string' ? x : x?.uid));
    const out = [];
    for (const u of ids) {
      const o = game.objects.get(u);
      if (!o || o.zone !== 'battlefield') continue;
      const c = characteristics(game, o);
      o.temp ||= {};
      o.temp.loseAll = true;
      o.temp.animate = { main: c.type.split(' — ')[0].replace(/\bArtifact Creature\b/, 'Artifact Creature'), types: spec.types, colors: spec.colors, pt: spec.pt };
      out.push(game.cardName(o));
    }
    return out.length ? `${out.join(', ')} became ${spec.pt.join('/')} ${spec.types.join(' ')}${out.length > 1 ? 's' : ''} with no abilities until end of turn` : null;
  },
  // Scytheclaw: "that player loses half their life, rounded up" { loseHalfLife: 'up' | 'down', to }
  loseHalfLife(game, ctx, round, eff) {
    const out = [];
    for (const pid of who(game, ctx, eff.to || 'eventPlayer')) {
      const p = game.playerById(pid);
      if (!p || p.lost || p.life <= 0) continue;
      const n = round === 'down' ? Math.floor(p.life / 2) : Math.ceil(p.life / 2);
      const r = EFFECTS.loseLife(game, { ...ctx, targets: [pid] }, n, { to: 'target' });
      if (r) out.push(r);
    }
    return out.join('; ') || null;
  },
  // Skullwinder: "return target card from your graveyard to your hand, then choose an opponent. That player returns a card from
  // their graveyard to their hand." { skullwinder: true } (st.swStage: 1 opponent to choose, 2 their card)
  skullwinder(game, ctx) {
    const me = ctx.controller, st = stOf(game, ctx);
    let ans = ctx.answer ? picks(ctx)[0] : null;
    if (!st.swStage) {
      const t = game.objects.get(ctx.targets?.[0]);
      if (t?.zone === 'graveyard' && t.owner === me) moveObject(game, t, 'hand', { by: me, quiet: true });
      st.swStage = 1; ans = null;
    }
    if (st.swStage === 1) {
      const opps = game.players.filter((p) => p.id !== me && !p.lost).map((p) => p.id);
      if (!opps.length) { delete st.swStage; return null; }
      if (opps.length > 1 && !ans) return wait(me, `${ctx.name}: choose an opponent to return a card from their graveyard`, opps.map((pid) => ({ value: pid, label: `${game.playerName(pid)} (${zoneList(game, 'graveyard', pid).length} cards in graveyard)` })), 1, 1);
      st.swOpp = opps.includes(ans) ? ans : opps[0]; st.swStage = 2; ans = null;
    }
    const opp = st.swOpp, yard = zoneList(game, 'graveyard', opp);
    if (!yard.length) { delete st.swStage; delete st.swOpp; return `${game.playerName(opp)} has no card in their graveyard`; }
    if (!ans) return wait(opp, `${ctx.name}: return a card from your graveyard to your hand`, yard.map((u) => opt(game, u)), 1, 1);
    const u = yard.includes(ans) ? ans : yard[0], name = game.cardName(game.objects.get(u));
    moveObject(game, game.objects.get(u), 'hand', { by: opp, quiet: true });
    delete st.swStage; delete st.swOpp;
    return `${game.playerName(opp)} returned ${name} to their hand`;
  },
  // Biomantic Mastery: "Draw a card for each creature target player controls, then draw a card for each creature another target
  // player controls." { drawForTheirCreatures: true }
  drawForTheirCreatures(game, ctx) {
    const pids = [...new Set((ctx.targets || []).slice(0, 2))];
    const n = pids.reduce((k, pid) => k + game.zones.battlefield.filter((u) => { const o = game.objects.get(u); return o.controller === pid && characteristics(game, o).creature; }).length, 0);
    return n ? EFFECTS.draw(game, ctx, n, { to: 'you' }) : 'no creatures: no cards drawn';
  },
  // Skyfisher Spider: "exile this card from your graveyard" (the card that died) { exileEventCard: true }
  exileEventCard(game, ctx) {
    const o = [ctx.event?.newUid, ctx.event?.uid].map((u) => game.objects.get(u)).find((x) => x?.zone === 'graveyard');
    if (!o) return null;
    const name = game.cardName(o);
    const { obj } = moveObject(game, o, 'exile', { by: null, quiet: true });
    if (obj && ctx.source) obj.exiledWith = ctx.source; // Koh, Colfenor's Urn: "cards exiled with it"
    return `${name} was exiled from the graveyard`;
  },
  // Swarmyard Massacre: "each creature that isn't an Insect, Rat, Spider, or Squirrel gets -1/-1 until end of turn for each creature
  // you control that's an Insect, Rat, Spider, or Squirrel." { vermin: ['Insect', 'Rat', 'Spider', 'Squirrel'] }
  vermin(game, ctx, types) {
    const re = new RegExp(`\\b(${types.join('|')})\\b`);
    const isV = (o) => re.test(characteristics(game, o).type);
    const n = game.zones.battlefield.filter((u) => { const o = game.objects.get(u); return o.controller === ctx.controller && characteristics(game, o).creature && isV(o); }).length;
    const hit = game.zones.battlefield.filter((u) => { const o = game.objects.get(u); return characteristics(game, o).creature && !isV(o); });
    if (!n || !hit.length) return null;
    return EFFECTS.pump(game, { ...ctx, targets: hit }, [-n, -n], { to: 'target' });
  },
  // Cache Grab: "Mill four cards. You may put a permanent card from among the cards milled this way into your hand. If you control a
  // Squirrel or returned a Squirrel card to your hand this way, create a Food token." { cacheGrab: 4 }
  cacheGrab(game, ctx, n) {
    const me = ctx.controller, st = stOf(game, ctx);
    if (!st.cgMilled) {
      const before = new Set(zoneList(game, 'graveyard', me));
      EFFECTS.mill(game, ctx, n, { to: 'you' });
      st.cgMilled = zoneList(game, 'graveyard', me).filter((u) => !before.has(u));
    }
    const perm = st.cgMilled.filter((u) => { const o = game.objects.get(u); return o?.zone === 'graveyard' && /\b(Artifact|Creature|Enchantment|Land|Planeswalker|Battle)\b/.test(String(game.card(o.card)?.type || '')); });
    if (perm.length && !ctx.answer) return wait(me, `${ctx.name}: put a permanent card from among the milled cards into your hand?`, [...perm.map((u) => opt(game, u)), { value: 'none', label: 'None' }], 1, 1);
    const pick = perm.includes(picks(ctx)[0]) ? picks(ctx)[0] : null;
    let squirrelBack = false, took = null;
    if (pick) { const o = game.objects.get(pick); took = game.cardName(o); squirrelBack = /\bSquirrel\b/.test(String(game.card(o.card)?.type || '')); moveObject(game, o, 'hand', { by: me, quiet: true }); }
    delete st.cgMilled;
    const squirrel = squirrelBack || game.zones.battlefield.some((u) => { const o = game.objects.get(u); return o.controller === me && /\bSquirrel\b/.test(characteristics(game, o).type); });
    const food = squirrel ? EFFECTS.createToken(game, ctx, { kind: 'Food' }, {}) : null;
    return [took && `${took} went to hand`, food].filter(Boolean).join('; ') || null;
  },
  // Noxious Gearhulk: "you may destroy another target creature. If a creature is destroyed this way, you gain life equal to its
  // toughness." { destroyGainToughness: true }
  destroyGainToughness(game, ctx) {
    const o = game.objects.get(ctx.targets?.[0]);
    if (!o || o.zone !== 'battlefield') return null;
    const t = Math.max(0, characteristics(game, o).toughness || 0), name = game.cardName(o);
    const r = EFFECTS.destroy(game, { ...ctx, targets: [o.uid] }, true, { to: 'target' });
    if (game.objects.get(o.uid)?.zone === 'battlefield') return r; // not destroyed (indestructible, regenerated)
    const g = t ? EFFECTS.gainLife(game, ctx, t, { to: 'you' }) : null;
    return [r || `${name} was destroyed`, g].filter(Boolean).join('; ');
  },
  // Deadbridge Chant: "choose a card at random in your graveyard. If it's a creature card, put it onto the battlefield. Otherwise,
  // put it into your hand." { randomFromYard: true }
  randomFromYard(game, ctx) {
    const me = ctx.controller, yard = zoneList(game, 'graveyard', me);
    if (!yard.length) return `${game.playerName(me)}'s graveyard is empty`;
    const o = game.objects.get(yard[Math.floor(rand() * yard.length)]), name = game.cardName(o), creature = isCreatureCard(game, o);
    moveObject(game, o, creature ? 'battlefield' : 'hand', { by: me, quiet: true, ...(creature && { controller: me }) });
    return `${name} (chosen at random) ${creature ? 'returned to the battlefield' : "went to its owner's hand"}`;
  },
  // Brood Sliver: "its controller may create a 1/1 colorless Sliver creature token" { eventControllerMayToken: spec }
  eventControllerMayToken(game, ctx, spec) {
    const pid = ctx.event?.controller ?? game.objects.get(ctx.event?.subject)?.controller;
    if (!pid || !game.playerById(pid) || game.playerById(pid).lost) return null;
    if (!ctx.answer) return wait(pid, `${ctx.name}: create a ${spec.name} token?`, [{ value: 'yes', label: `Create a ${spec.pt.join('/')} ${spec.name}` }, { value: 'no', label: 'No token' }], 1, 1);
    if (picks(ctx)[0] !== 'yes') return `${game.playerName(pid)} made no token`;
    return EFFECTS.createToken(game, { ...ctx, controller: pid }, spec, {});
  },
  // Luminous Broodmoth: "return it to the battlefield under its owner's control with a flying counter on it" { returnDiedWithCounter: 'flying' }
  returnDiedWithCounter(game, ctx, kind) {
    const o = [ctx.event?.newUid, ctx.event?.uid].map((u) => game.objects.get(u)).find((x) => x?.zone === 'graveyard');
    if (!o) return null;
    const name = game.cardName(o);
    const { obj } = moveObject(game, o, 'battlefield', { by: null, quiet: true, controller: o.owner });
    if (obj) putCounters(game, obj, kind, 1, obj.controller);
    return `${name} returned to the battlefield with a ${kind} counter`;
  },
  // Harsh Mercy: "Each player chooses a creature type. Destroy all creatures that aren't of a type chosen this way. They can't be
  // regenerated." { harshMercy: true } (st.hmTypes: the types chosen so far, in turn order)
  harshMercy(game, ctx) {
    const st = stOf(game, ctx);
    st.hmTypes ||= [];
    const order = game.players.filter((p) => !p.lost).map((p) => p.id);
    const creatures = () => game.zones.battlefield.filter((u) => characteristics(game, game.objects.get(u)).creature);
    const typesOf = (u) => String(characteristics(game, game.objects.get(u)).type).split(/\s+—\s+/)[1]?.split(/\s+/).filter(Boolean) || [];
    if (ctx.answer) st.hmTypes.push(picks(ctx)[0]);
    while (st.hmTypes.length < order.length) {
      const pid = order[st.hmTypes.length];
      const mine = [...new Set(creatures().filter((u) => game.objects.get(u).controller === pid).flatMap(typesOf))];
      const all = [...new Set(creatures().flatMap(typesOf))];
      const opts = [...mine, ...all.filter((t) => !mine.includes(t))];
      if (!opts.length) { st.hmTypes.push(null); continue; }
      return wait(pid, `${ctx.name}: choose a creature type to keep`, opts.map((t) => ({ value: t, label: `${t} (${creatures().filter((u) => typesOf(u).includes(t)).length})` })), 1, 1);
    }
    const keep = st.hmTypes.filter(Boolean);
    delete st.hmTypes;
    const doomed = creatures().filter((u) => !typesOf(u).some((t) => keep.includes(t)));
    const chosen = keep.length ? `chosen: ${[...new Set(keep)].join(', ')}` : 'no types chosen';
    return doomed.length ? `${chosen}; ${EFFECTS.destroy(game, { ...ctx, targets: doomed }, true, { to: 'target' }) || ''}` : chosen;
  },
  // Storm of Souls: "Return all creature cards from your graveyard to the battlefield. Each of them is a 1/1 Spirit with flying in
  // addition to its other types." { stormOfSouls: true }
  stormOfSouls(game, ctx) {
    const me = ctx.controller;
    const cards = zoneList(game, 'graveyard', me).filter((u) => isCreatureCard(game, game.objects.get(u)));
    const names = [];
    for (const u of cards) {
      const { obj } = moveObject(game, game.objects.get(u), 'battlefield', { by: me, quiet: true, controller: me });
      if (!obj) continue;
      obj.animated = { types: ['Spirit'], pt: [1, 1], keywords: ['flying'] };
      names.push(game.cardName(obj));
    }
    return names.length ? `${names.join(', ')} returned as 1/1 Spirits with flying` : 'no creature cards to return';
  },
  // Stolen by the Fae: "Return target creature with mana value X to its owner's hand. You create X 1/1 blue Faerie creature tokens
  // with flying." { stolenByFae: true }
  stolenByFae(game, ctx) {
    const x = game.objects.get(ctx.stackUid)?.x ?? ctx.x ?? 0;
    const o = game.objects.get(ctx.targets?.[0]);
    if (!o || o.zone !== 'battlefield') return null;
    if (manaValueOf(game, o) !== x) return `${game.cardName(o)} doesn't have mana value ${x}`;
    const name = game.cardName(o);
    moveObject(game, o, 'hand', { by: null, quiet: true });
    const t = x ? EFFECTS.createToken(game, ctx, { n: x, name: 'Faerie', pt: [1, 1], colors: ['U'], types: 'Token Creature — Faerie', keywords: ['flying'], text: 'Flying' }, {}) : null;
    return [`${name} returned to its owner's hand`, t].filter(Boolean).join('; ');
  },
  // Deathgorge Scavenger: "exile target card from a graveyard. If a creature card is exiled this way, you gain 2 life. If a noncreature
  // card is exiled this way, this creature gets +1/+1 until end of turn." { deathgorge: true }
  deathgorge(game, ctx) {
    const o = game.objects.get(ctx.targets?.[0]);
    if (!o || o.zone !== 'graveyard') return null;
    const name = game.cardName(o), creature = isCreatureCard(game, o);
    moveObject(game, o, 'exile', { by: ctx.controller, quiet: true });
    const more = creature ? EFFECTS.gainLife(game, ctx, 2, { to: 'you' }) : EFFECTS.pump(game, ctx, [1, 1], { to: 'self' });
    return [`exiled ${name}`, more].filter(Boolean).join('; ');
  },
  // Marauding Raptor: "this creature deals 2 damage to it. If a Dinosaur is dealt damage this way, this creature gets +2/+0 until end of
  // turn." { raptorBite: 2 }
  raptorBite(game, ctx, n) {
    const o = game.objects.get(ctx.event?.newUid ?? ctx.event?.subject ?? ctx.event?.uid);
    if (!o || o.zone !== 'battlefield') return null;
    const dino = /\bDinosaur\b/.test(characteristics(game, o).type);
    const r = EFFECTS.damage(game, { ...ctx, targets: [o.uid] }, n, { to: 'target' });
    const p = dino ? EFFECTS.pump(game, ctx, [2, 0], { to: 'self' }) : null;
    return [r, p].filter(Boolean).join('; ') || null;
  },
  // Foster: "reveal cards from the top of your library until you reveal a creature card. Put that card into your hand and the rest
  // into your graveyard." { revealCreatureRestToYard: true }
  revealCreatureRestToYard(game, ctx) {
    const me = ctx.controller, lib = zoneList(game, 'library', me);
    const seen = [];
    let hit = null;
    for (const u of [...lib]) { const o = game.objects.get(u); if (isCreatureCard(game, o)) { hit = o; break; } seen.push(o); }
    const name = hit && game.cardName(hit);
    if (hit) moveObject(game, hit, 'hand', { by: me, quiet: true });
    for (const o of seen) moveObject(game, o, 'graveyard', { by: me, quiet: true });
    return `${hit ? `${name} went to hand` : 'no creature card revealed'}; ${seen.length} other card${seen.length === 1 ? '' : 's'} to the graveyard`;
  },
  // Demonic Covenant: "create a 5/5 black Demon creature token with flying, then mill two cards. If two cards that share all their
  // card types were milled this way, sacrifice this enchantment." { covenantEnd: true }
  covenantEnd(game, ctx) {
    const me = ctx.controller, src = game.objects.get(ctx.source);
    const made = EFFECTS.createToken(game, ctx, { name: 'Demon', pt: [5, 5], colors: ['B'], types: 'Token Creature — Demon', keywords: ['flying'], text: 'Flying' }, {});
    const before = new Set(zoneList(game, 'graveyard', me));
    EFFECTS.mill(game, ctx, 2, { to: 'you' });
    const milled = zoneList(game, 'graveyard', me).filter((u) => !before.has(u)).map((u) => game.objects.get(u));
    const kinds = (o) => (String(game.card(o.card)?.type || '').split(/\s+—\s+/)[0].match(/\b(Artifact|Battle|Creature|Enchantment|Instant|Kindred|Land|Planeswalker|Sorcery)\b/g) || []).sort().join(' ');
    const same = milled.length === 2 && kinds(milled[0]) === kinds(milled[1]);
    let sac = null;
    if (same && src?.zone === 'battlefield') { moveObject(game, src, 'graveyard', { by: me, quiet: true, sacrifice: true }); sac = `the milled cards share their card types: ${game.cardName(src)} is sacrificed`; }
    return [made, `milled ${milled.map((o) => game.cardName(o)).join(' and ') || 'nothing'}`, sac].filter(Boolean).join('; ');
  },
}; }
