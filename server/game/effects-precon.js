// What the cards of the Scrappy Survivors, Eldrazi Unbound and Klingon Fury precons need (23 Dec 2026): rad counters, the opponents
// you attacked this turn, Auras put onto the battlefield without being cast, Parley, and the one-off effects of their legends.
// The reader for their words is cards/drafter-precon.js, the hand-written ones are in cards/scripts-precon.js.
import { EFFECTS, who, objOf } from './effects.js';
import { moveObject, zoneList, shuffleLibrary, drawCards } from './zones.js';
import { parseCost, manaSources, sourcesFor, poolFor, applyPayment, solve, taxFor } from './mana.js';
import { characteristics, scriptOf } from './layers.js';
import { record, ask, putAbility, untapOne } from './triggers.js';
import { matches, manaValueOf } from './targets-filter.js';
import { legalTargets, targetCount, targetName } from './targets.js';
import { protectedFrom } from './protection.js';
import { putCounters } from './counters.js';
import { shuffle, rand } from './util.js';
import { precon2Count, precon2If, precon2Word } from './effects-precon2.js';

const picks = (ctx) => [...new Set([].concat(ctx.answer ?? []))];
const opt = (game, u, more = '') => ({ value: u, label: `${game.cardName(game.objects.get(u))}${more}`, card: game.objects.get(u).card });
const list = (names) => names.join(', ').replace(/, ([^,]+)$/, ' and $1');
const field = (game) => game.zones.battlefield.map((u) => game.objects.get(u));
const printed = (game, o) => game.card(o.card)?.type || o.token?.types || '';
const typeOf = (game, o) => characteristics(game, o).type || '';
const state = (game, ctx) => game.objects.get(ctx.stackUid)?.resolving || (ctx.resolving ||= {});
const wait = (pid, prompt, options, min, max, more = {}) => ({ wait: { pid, kind: 'resolve', private: false, prompt, options, min, max, ...more } });
const said = (parts) => parts.filter(Boolean).join('; ') || null;
const living = (game) => game.players.filter((p) => !p.lost);
const isIt = (game, o, w) => new RegExp(`\\b(?:${w})\\b`).test(typeOf(game, o));
const attachments = (game, uid) => field(game).filter((x) => x.attachedTo === uid && isIt(game, x, 'Aura|Equipment'));
const colorlessCard = (game, o) => !(game.card(o.card)?.colors || o.token?.colors || []).length;
const lastPower = (game, ctx, u) => { const o = game.objects.get(u); return Math.max(0, (o?.zone === 'battlefield' ? characteristics(game, o).power : ctx.event?.snap ? characteristics(game, ctx.event.snap).power : 0) || 0); };

// Counts countOf hands here as 'ability:<name>'; undefined when it isn't one of these
export function preconCount(game, name, ctx) {
  const me = ctx.controller;
  if (name === 'opponentsAttacked') return (game.turn?.attackedPlayers?.[me] || []).length;
  if (name === 'targetHand') return game.zones.byPlayer[(ctx.targets || []).find((t) => game.playerById(t))]?.hand.length || 0; // "for each card in target opponent's hand" (Jeska's Will)
  if (name === 'questCounters') return field(game).filter((o) => o.controller === me).reduce((n, o) => n + (o.counters?.quest || 0), 0);
  if (name === 'mostCreatures') return Math.max(0, ...living(game).map((p) => field(game).filter((o) => o.controller === p.id && isIt(game, o, 'Creature')).length));
  if (name === 'noncreatureArtifactMv') return field(game).filter((o) => o.controller === me && isIt(game, o, 'Artifact') && !isIt(game, o, 'Creature')).reduce((n, o) => n + manaValueOf(game, o), 0);
  if (name === 'kickedNonbasics') return game.objects.get(ctx.source)?.kicked ? field(game).filter((o) => o.controller !== me && isIt(game, o, 'Land') && !isIt(game, o, 'Basic')).length : 0;
  if (name === 'selfCounterTotal') { const o = game.objects.get(ctx.source); return Object.values((o?.zone === 'battlefield' ? o : ctx.event?.snap)?.counters || {}).reduce((a, b) => a + b, 0); }
  if (name === 'eventMv') { const o = game.objects.get(ctx.event?.uid); return o ? manaValueOf(game, o) : ctx.targetMvs?.[0] ?? 0; } // no event: the spell this one countered (Mystic Genesis)
  // "for each Aura and Equipment attached to this creature other than Animal Friend"
  if (name === 'otherAttachments') return Math.max(0, attachments(game, ctx.event?.uid ?? ctx.source).length - 1);
  // "the greatest toughness among other creatures you control" (its source may have been sacrificed to pay for it)
  if (name === 'greatestOtherToughness') return Math.max(0, ...field(game).filter((o) => o.controller === me && o.uid !== ctx.source && isIt(game, o, 'Creature')).map((o) => characteristics(game, o).toughness || 0));
  return precon2Count(game, name, ctx);
}
// Conditions ({ ability: { … } }); undefined when it isn't one of these
export function preconIf(game, c, ctx) {
  // "if it was enchanted (or equipped)": what was attached to the creature that died
  if (c.wasAttached) return (ctx.event?.attachedAs || []).some((a) => c.wasAttached.split('|').includes(a.kind));
  if (c.yourMain) return game.turn?.active === ctx.controller && ['main1', 'main2'].includes(game.turn.step);
  if (c.attackPower) return (ctx.event?.uids || []).map((u) => game.objects.get(u)).filter(Boolean).reduce((n, o) => n + (characteristics(game, o).power || 0), 0) >= c.attackPower;
  if (c.hostEquipment) { const host = game.objects.get(ctx.source)?.attachedTo; return !!host && field(game).filter((x) => x.attachedTo === host && isIt(game, x, 'Equipment')).length >= c.hostEquipment; }
  if (c.handUnder) return zoneList(game, 'hand', ctx.controller).length < c.handUnder; // "if you have fewer than seven cards in hand"
  if (c.colorlessSpent) return (game.objects.get(ctx.stackUid)?.colorsPaid?.C || 0) >= c.colorlessSpent; // Adamant, with {C}
  return precon2If(game, c, ctx);
}
// Filter words; null when it isn't one of these
export function preconWord(game, q, o, ctx) {
  if (q === 'modified') return Object.values(o.counters || {}).some((n) => n > 0) || field(game).some((x) => x.attachedTo === o.uid && (isIt(game, x, 'Equipment') || (isIt(game, x, 'Aura') && x.controller === o.controller)));
  if (q === 'targetsYours' || q === 'targetsYoursPow7') {
    return [...(o.targets || []), ...(o.modeTargets || []).flat()].filter(Boolean).some((u) => { const t = game.objects.get(u); return t?.zone === 'battlefield' && t.controller === ctx.controller && (q === 'targetsYours' || (isIt(game, t, 'Creature') && characteristics(game, t).power >= 7)); });
  }
  if (q === 'fromColorless') { const s = game.objects.get(o.ability?.source); return s && s.zone === 'battlefield' ? !(characteristics(game, s).colors || []).length : !!o.card && colorlessCard(game, o); }
  const has = /^has-(\w+)$/.exec(q);
  if (has) return (o.counters?.[has[1]] || 0) > 0;
  return precon2Word(game, q, o, ctx);
}
// More events a trigger can watch
export function preconTriggers(game, ev, { each, out }) {
  if (ev.type === 'move' && ev.sacrificed && !ev.token) each('opponentSacrificesNontoken', (x) => x.controller !== ev.controller);
  if (ev.type === 'discards' && ev.n > 0 && game.turn && !(game.turn.nonlandDiscarded ||= {})[ev.pid]) {
    const now = game.turn.number;
    if ([...zoneList(game, 'graveyard', ev.pid), ...(game.zones.exile || [])].map((u) => game.objects.get(u)).some((o) => o.owner === ev.pid && (o.discardedTurn === now || o.madness === now) && !/\bLand\b/.test(printed(game, o)))) {
      game.turn.nonlandDiscarded[ev.pid] = true;
      each('youDiscardNonlandFirst', (x) => x.controller === ev.pid);
    }
  }
  if (ev.type === 'attackers' && (ev.uids || []).some((u) => { const o = game.objects.get(u); return o && matches(game, 'creature.goaded', o, {}); })) each('goadedAttack', () => true);
  if (ev.type === 'combatDamageHits') each('creaturesHitYou', (x) => ev.hits.some((h) => h.player === x.controller)); // "one or more creatures": once (Witch-king of Angmar)
  if (ev.type === 'combatDamagePlayer') each('creatureHitsYou', (x) => x.controller === ev.player);
  if (ev.type === 'step') {
    // Rad counters: "At the beginning of your precombat main phase, mill that many cards. For each nonland card milled this way,
    // you lose 1 life and a rad counter."
    if (ev.step === 'main1' && game.playerById(ev.active)?.counters?.rad > 0) out.push({ source: null, card: null, controller: ev.active, name: 'Rad counters', event: ev, def: { on: 'yourPrecombatMain', text: 'Mill a card for each rad counter you have. For each nonland card milled, lose 1 life and a rad counter.', do: [{ radiation: true }] } });
    // Single Combat lasts until the end of its controller's next turn
    const no = game.noCreatureSpells;
    if (no && ev.step === 'upkeep') { if (no.on == null && ev.active === no.pid && game.turn.number > no.after) no.on = game.turn.number; else if (no.on != null && game.turn.number > no.on) delete game.noCreatureSpells; }
  }
}
export const creatureSpellsBarred = (game) => { const no = game.noCreatureSpells; return !!no && !(no.on != null && (game.turn?.number ?? 0) > no.on); };
// "reveal a colorless creature card from your hand" (an additional cost): the cards that would do
// spec.type: "reveal an Elf card from your hand or pay {3}" (Wren's Run Vanquisher): a card of that type, creature or not
export const revealable = (game, pid, spec, not) => zoneList(game, 'hand', pid).filter((u) => { const o = game.objects.get(u); return u !== not && (spec.type ? new RegExp(`\\b${spec.type}\\b`).test(printed(game, o)) : /\bCreature\b/.test(printed(game, o))) && (!spec.colorless || colorlessCard(game, o)); });
// Kozilek: whether a card in hand matches a spell's mana value
export const sameMvPair = (game, pid) => { const mv = new Set(zoneList(game, 'hand', pid).map((u) => manaValueOf(game, game.objects.get(u)))); return game.zones.stack.map((u) => game.objects.get(u)).some((o) => !o.ability && mv.has(manaValueOf(game, o))); };
// World at War: "At the beginning of that combat, untap all creatures that attacked this turn."
export function untapAttackers(game) { for (const o of field(game)) if (o.temp?.attacked && isIt(game, o, 'Creature')) untapOne(game, o); }

// ---------- Auras that arrive without being cast ----------
// Their controller chooses what each enchants as it arrives (no target, so hexproof doesn't matter); with nothing
// it could enchant it stays where it was (rule 303.4g), which here means the graveyard.
export const auraHosts = (game, aura) => {
  const text = characteristics(game, aura).text || game.card(aura.card)?.text || '';
  const word = scriptOf(game, aura)?.aura || (/^Enchant (creature|land|artifact|enchantment|permanent|planeswalker)/m.exec(text)?.[1] ?? 'creature');
  if (typeof word !== 'string' || /player|opponent/.test(word)) return [];
  return field(game).filter((o) => o.uid !== aura.uid && matches(game, word, o, { controller: aura.controller, source: aura.uid }) && !protectedFrom(game, o, aura)).map((o) => o.uid);
};
export function auraHome(game, aura, name = null) {
  if (!aura || aura.zone !== 'battlefield' || aura.faceDown || aura.attachedTo || aura.enchantedPlayer || !isIt(game, aura, 'Aura') || isIt(game, aura, 'Creature')) return;
  const hosts = auraHosts(game, aura);
  if (!hosts.length) { moveObject(game, aura, 'graveyard', { by: null, quiet: true }); return; }
  const mine = hosts.find((u) => game.objects.get(u).controller === aura.controller) || hosts[0];
  aura.attachedTo = mine;
  if (hosts.length > 1) ask(game, { pid: aura.controller, kind: 'auraHost', source: aura.uid, prompt: `${name ? `${name}: ` : ''}what does ${game.cardName(aura)} enchant?`, options: hosts.map((u) => opt(game, u)), min: 1, max: 1, resume: { uid: aura.uid } });
}
export function chooseAuraHost(game, p, c, values) {
  const a = game.objects.get(c.resume.uid), h = game.objects.get(values[0]);
  if (a?.zone !== 'battlefield' || h?.zone !== 'battlefield') return;
  a.attachedTo = h.uid;
  game.emit('attach', { uid: a.uid, to: h.uid, text: `${game.cardName(a)} enchants ${game.cardName(h)}.` }, { by: p.id });
}

const payFor = (game, p, cost, x = 0) => solve(parseCost(cost), { pool: poolFor(game, p), sources: sourcesFor(game, manaSources(game, p.id), null), life: p.life, x });
const LANDWALKS = ['plainswalk', 'islandwalk', 'swampwalk', 'mountainwalk', 'forestwalk', 'desertwalk'];

// a function (not a constant) so effects.js can read it while the modules load each other
export function preconEffects() { return {
  // ---- rad counters ----
  radCounters(game, ctx, n, eff) {
    return said(who(game, ctx, eff.to || 'you').map((t) => { const p = game.playerById(t); if (!p || !(n > 0)) return null; (p.counters ||= {}).rad = (p.counters.rad || 0) + n; return `${p.name} got ${n === 1 ? 'a rad counter' : `${n} rad counters`} (${p.counters.rad})`; }));
  },
  radiation(game, ctx) {
    const p = game.playerById(ctx.controller), n = p?.counters?.rad || 0;
    if (!p || !n) return null;
    const top = zoneList(game, 'library', p.id).slice(0, n), nonland = top.filter((u) => !/\bLand\b/.test(printed(game, game.objects.get(u)))).length;
    for (const u of top) moveObject(game, game.objects.get(u), 'graveyard', { by: null, quiet: true });
    if (nonland) { p.life -= nonland; p.counters.rad = Math.max(0, n - nonland); if (!p.counters.rad) delete p.counters.rad; }
    return `${p.name} milled ${top.length}${nonland ? `, lost ${nonland} life (${p.life}) and ${nonland === 1 ? 'a rad counter' : `${nonland} rad counters`}` : ''}`;
  },
  // ---- the Wasteland ----
  // Preston Garvey: the Settlement token, on the land chosen (none without one)
  settle(game, ctx, spec) {
    const land = objOf(game, ctx.targets[0]);
    if (!land || land.zone !== 'battlefield') return null;
    const before = new Set(game.zones.battlefield), words = EFFECTS.createToken(game, ctx, spec, {});
    for (const u of game.zones.battlefield) if (!before.has(u) && game.objects.get(u).token?.name === spec.name) game.objects.get(u).attachedTo = land.uid;
    return `${words} on ${game.cardName(land)}`;
  },
  // Pre-War Formalwear: "return target creature card … to the battlefield and attach this Equipment to it"
  reanimateWearing(game, ctx) {
    const o = objOf(game, ctx.targets[0]), eq = game.objects.get(ctx.source);
    if (!o || o.zone !== 'graveyard') return null;
    const name = game.cardName(o), { obj } = moveObject(game, o, 'battlefield', { by: null, quiet: true, controller: ctx.controller });
    if (obj && eq?.zone === 'battlefield') eq.attachedTo = obj.uid;
    return `${name} returned to the battlefield${obj && eq?.zone === 'battlefield' ? ` wearing ${game.cardName(eq)}` : ''}`;
  },
  // Vault 101: "You may put an Aura or Equipment card from your hand or graveyard onto the battlefield. If an Equipment …, you may attach it"
  gearFromHandOrYard(game, ctx) {
    const st = state(game, ctx).gear ||= {}, me = ctx.controller;
    if (!st.uid) {
      const can = [...zoneList(game, 'hand', me), ...zoneList(game, 'graveyard', me)].filter((u) => { const o = game.objects.get(u); return /\bEquipment\b/.test(printed(game, o)) || (/\bAura\b/.test(printed(game, o)) && auraHosts(game, { ...o, controller: me }).length); });
      if (!can.length) return 'no Aura or Equipment card to put onto the battlefield';
      if (!ctx.answer) return wait(me, `${ctx.name}: put an Aura or Equipment card onto the battlefield?`, can.map((u) => opt(game, u, ` (${game.objects.get(u).zone})`)), 0, 1, { private: true });
      const u = picks(ctx).find((x) => can.includes(x));
      if (!u) return null;
      const { obj } = moveObject(game, game.objects.get(u), 'battlefield', { by: me, quiet: true, controller: me });
      if (!obj) return null;
      if (!/\bEquipment\b/.test(printed(game, obj))) { auraHome(game, obj, ctx.name); return `${game.playerName(me)} put ${game.cardName(obj)} onto the battlefield`; }
      st.uid = obj.uid;
      ctx = { ...ctx, answer: undefined };
    }
    const eq = game.objects.get(st.uid), mine = field(game).filter((o) => o.controller === me && isIt(game, o, 'Creature') && o.uid !== eq?.uid).map((o) => o.uid);
    if (eq?.zone === 'battlefield' && mine.length && !ctx.answer) return wait(me, `${ctx.name}: attach ${game.cardName(eq)} to a creature?`, mine.map((u) => opt(game, u)), 0, 1);
    const to = picks(ctx).find((u) => mine.includes(u));
    if (to && eq) eq.attachedTo = to;
    return `${game.playerName(me)} put ${game.cardName(eq)} onto the battlefield${to ? `, attached to ${game.cardName(game.objects.get(to))}` : ''}`;
  },
  // Vault 21: "Reveal up to five nonland cards from your hand. For each … same mana value as another card revealed this way, create a Treasure"
  revealPairs(game, ctx, { n, token }) {
    const me = ctx.controller, can = zoneList(game, 'hand', me).filter((u) => !/\bLand\b/.test(printed(game, game.objects.get(u))));
    if (can.length < 2) return 'nothing to match';
    if (!ctx.answer) return wait(me, `${ctx.name}: reveal up to ${n} nonland cards (a ${token} for each that shares its mana value with another)`, can.map((u) => opt(game, u, ` (${manaValueOf(game, game.objects.get(u))})`)), 0, Math.min(n, can.length), { private: true });
    const got = picks(ctx).filter((u) => can.includes(u)).slice(0, n), mvs = got.map((u) => manaValueOf(game, game.objects.get(u)));
    const k = mvs.filter((v) => mvs.filter((w) => w === v).length > 1).length;
    return said([got.length && `${game.playerName(me)} revealed ${list(got.map((u) => game.cardName(game.objects.get(u))))}`, k && EFFECTS.createToken(game, ctx, { kind: token, n: k }, {})]);
  },
  // Animal Friend: counters on the token just made
  countersOnCreated(game, ctx, n) {
    const o = game.objects.get(game.objects.get(ctx.stackUid)?.created);
    if (!o || o.zone !== 'battlefield' || !(n > 0)) return null;
    return `${putCounters(game, o, '+1/+1', n, ctx.controller)} +1/+1 counters on ${game.cardName(o)}`;
  },
  // Cait: "you and defending player each draw a card, then discard a card. Put two +1/+1 counters on Cait if you discarded the card
  // with the greatest mana value among those cards or tied for greatest."
  brawlDiscard(game, ctx) {
    const st = state(game, ctx).brawl ||= {}, me = ctx.controller, d = who(game, ctx, 'defendingPlayer')[0], pids = [me, d].filter((x, i, a) => x && a.indexOf(x) === i);
    if (!st.mv) { st.mv = {}; st.out = []; for (const pid of pids) drawCards(game, pid, 1, { by: null, source: ctx }); }
    if (ctx.answer && st.asked) {
      const o = game.objects.get(picks(ctx)[0]);
      if (o?.zone === 'hand' && o.owner === st.asked) st.mv[st.asked] = o.uid;
    }
    for (const pid of pids) {
      if (st.mv[pid] != null) continue;
      const hand = zoneList(game, 'hand', pid);
      if (hand.length < 2) { st.mv[pid] = hand[0] ?? false; continue; }
      st.asked = pid;
      return wait(pid, `${ctx.name}: discard a card`, hand.map((u) => opt(game, u)), 1, 1, { private: true });
    }
    const mv = {};
    for (const pid of pids) {
      const o = st.mv[pid] && game.objects.get(st.mv[pid]);
      if (!o || o.zone !== 'hand') continue;
      mv[pid] = manaValueOf(game, o);
      st.out.push(`${game.playerName(pid)} discarded ${game.cardName(o)} (${mv[pid]})`);
      moveObject(game, o, 'graveyard', { by: pid, quiet: true });
      record(game, { type: 'discards', pid, n: 1 });
    }
    const self = game.objects.get(ctx.source);
    if (mv[me] != null && Object.values(mv).every((v) => v <= mv[me]) && self?.zone === 'battlefield') st.out.push(`${putCounters(game, self, '+1/+1', 2, me)} +1/+1 counters on ${game.cardName(self)}`);
    return said(st.out);
  },
  // Cass: the Aura cards that were attached to what died, then the Equipment, go to the target
  passGearOn(game, ctx) {
    const st = state(game, ctx).cass ||= {}, me = ctx.controller, t = objOf(game, ctx.targets[0]), was = ctx.event?.attachedAs || [];
    if (!t || t.zone !== 'battlefield') return null;
    const auras = zoneList(game, 'graveyard', me).filter((u) => { const o = game.objects.get(u); return was.some((a) => a.kind === 'Aura' && a.uid === o.fellFrom) && auraHosts(game, { ...o, controller: me }).includes(t.uid); });
    const gear = field(game).filter((o) => isIt(game, o, 'Equipment') && was.some((a) => a.uid === o.uid) && o.attachedTo !== t.uid).map((o) => o.uid);
    if (!st.auras) {
      if (auras.length && !ctx.answer) return wait(me, `${ctx.name}: return which Auras attached to ${game.cardName(t)}?`, auras.map((u) => opt(game, u)), 0, auras.length);
      st.auras = picks(ctx).filter((u) => auras.includes(u));
      st.out = [];
      for (const u of st.auras) { const { obj } = moveObject(game, game.objects.get(u), 'battlefield', { by: null, quiet: true, controller: me }); if (obj) { obj.attachedTo = t.uid; st.out.push(game.cardName(obj)); } }
      ctx = { ...ctx, answer: undefined };
    }
    if (gear.length && !ctx.answer) return wait(me, `${ctx.name}: attach which Equipment to ${game.cardName(t)}?`, gear.map((u) => opt(game, u)), 0, gear.length);
    for (const u of picks(ctx).filter((x) => gear.includes(x))) { game.objects.get(u).attachedTo = t.uid; st.out.push(game.cardName(game.objects.get(u))); }
    return st.out.length ? `${list(st.out)} went to ${game.cardName(t)}` : null;
  },
  // Inventory Management: "For each Aura and Equipment you control, you may attach it to a creature you control."
  reattachAll(game, ctx) {
    const me = ctx.controller, st = state(game, ctx).inv ||= { i: 0, uids: field(game).filter((o) => o.controller === me && isIt(game, o, 'Aura|Equipment')).map((o) => o.uid), out: [] };
    const hosts = (x) => field(game).filter((o) => o.controller === me && o.uid !== x.uid && isIt(game, o, 'Creature') && (!isIt(game, x, 'Aura') || auraHosts(game, x).includes(o.uid))).map((o) => o.uid);
    if (ctx.answer) {
      const x = game.objects.get(st.uids[st.i]), to = picks(ctx)[0];
      if (x?.zone === 'battlefield' && hosts(x).includes(to) && x.attachedTo !== to) { x.attachedTo = to; st.out.push(`${game.cardName(x)} to ${game.cardName(game.objects.get(to))}`); }
      st.i++;
    }
    for (; st.i < st.uids.length; st.i++) {
      const x = game.objects.get(st.uids[st.i]);
      if (x?.zone !== 'battlefield') continue;
      const hs = hosts(x).filter((u) => u !== x.attachedTo);
      if (hs.length) return wait(me, `${ctx.name}: move ${game.cardName(x)} to which creature? (or leave it)`, hs.map((u) => opt(game, u)), 0, 1);
    }
    return st.out.length ? `attached ${list(st.out)}` : 'left everything where it was';
  },
  // Three Dog: "you may pay {2} and sacrifice an Aura attached to Three Dog. When you …, for each other attacking creature you
  // control, create a token that's a copy of that Aura attached to that creature."
  broadcastAura(game, ctx, cost) {
    const p = game.playerById(ctx.controller), self = game.objects.get(ctx.source);
    const auras = field(game).filter((x) => x.attachedTo === self?.uid && x.controller === p?.id && isIt(game, x, 'Aura')).map((x) => x.uid);
    if (!p || self?.zone !== 'battlefield' || !auras.length || !payFor(game, p, cost)) return null;
    if (!ctx.answer) return wait(p.id, `${ctx.name}: pay ${cost} and sacrifice an Aura to copy it onto each other attacker?`, auras.map((u) => opt(game, u)), 0, 1);
    const aura = game.objects.get(picks(ctx).find((u) => auras.includes(u))), pay = payFor(game, p, cost);
    if (!aura || !pay) return `${p.name} didn't pay`;
    applyPayment(game, p, pay);
    const to = field(game).filter((o) => o.controller === p.id && o.attacking && o.uid !== self.uid && isIt(game, o, 'Creature') && !protectedFrom(game, o, aura)), name = game.cardName(aura);
    for (const o of to) {
      const before = new Set(game.zones.battlefield);
      EFFECTS.copyToken(game, { ...ctx, targets: [aura.uid] }, 1, { to: 'target' });
      for (const u of game.zones.battlefield) if (!before.has(u)) game.objects.get(u).attachedTo = o.uid;
    }
    moveObject(game, aura, 'graveyard', { by: p.id, quiet: true, sacrifice: true });
    return `${p.name} sacrificed ${name}${to.length ? ` and copied it onto ${list(to.map((o) => game.cardName(o)))}` : ''}`;
  },
  // Single Combat: "Each player chooses a creature or planeswalker they control, then sacrifices the rest."
  // vow: "puts a vow counter on" the one they keep, which "can't attack you … for as long as it has a vow counter on it" (Promise of Loyalty; combat.js vowedTo)
  keepOnlyOne(game, ctx, filter, eff = {}) {
    const st = state(game, ctx).keep ||= { kept: {} }, mine = (pid) => field(game).filter((o) => o.controller === pid && matches(game, filter, o, {})).map((o) => o.uid);
    if (ctx.answer && st.asked) { st.kept[st.asked] = picks(ctx).find((u) => mine(st.asked).includes(u)) || mine(st.asked)[0]; st.asked = null; }
    for (const p of living(game)) {
      if (st.kept[p.id] !== undefined) continue;
      const m = mine(p.id);
      if (m.length < 2) { st.kept[p.id] = m[0] ?? null; continue; }
      st.asked = p.id;
      return wait(p.id, `${ctx.name}: choose the one you keep`, m.map((u) => opt(game, u)), 1, 1);
    }
    const gone = [], vowed = [];
    if (eff.vow) for (const p of living(game)) {
      const o = game.objects.get(st.kept[p.id]);
      if (o?.zone !== 'battlefield') continue;
      if (putCounters(game, o, 'vow', 1, p.id) === 0) continue;
      o.vows = [...new Set([...(o.vows || []), ctx.controller])];
      vowed.push(game.cardName(o));
    }
    for (const p of living(game)) for (const u of mine(p.id)) if (u !== st.kept[p.id]) { gone.push(game.cardName(game.objects.get(u))); moveObject(game, game.objects.get(u), 'graveyard', { by: p.id, quiet: true, sacrifice: true }); }
    return [vowed.length && `vow counters on ${list(vowed)}`, gone.length ? `sacrificed ${list(gone)}` : 'nobody had anything to sacrifice'].filter(Boolean).join('; ');
  },
  noCreatureSpells(game, ctx) {
    game.noCreatureSpells = { pid: ctx.controller, after: game.turn?.number ?? 0 };
    return `players can't cast creature or planeswalker spells until the end of ${game.playerName(ctx.controller)}'s next turn`;
  },
  // "can't be blocked this turn except by creatures with haste" (abilities.js blockRestriction)
  hasteBlockersOnly(game, ctx, _v, eff) {
    return said(who(game, ctx, eff.to).map((t) => { const o = objOf(game, t); if (o?.zone !== 'battlefield') return null; o.temp.hasteBlockersOnly = true; return `${game.cardName(o)} can be blocked only by creatures with haste this turn`; }));
  },
  // Perception Bobblehead: "Look at the top X cards … You may cast a spell with mana value 3 or less from among them without paying …
  // Put the rest on the bottom of your library in a random order."
  lookAndCast(game, ctx, { n, mvLe }) {
    const me = ctx.controller, top = zoneList(game, 'library', me).slice(0, n);
    if (!top.length) return null;
    const can = top.filter((u) => { const o = game.objects.get(u); return !/\bLand\b/.test(printed(game, o)) && manaValueOf(game, o) <= mvLe; });
    if (!ctx.answer) return wait(me, `${ctx.name}: you see ${list(top.map((u) => game.cardName(game.objects.get(u))))}. Cast one free?`, can.map((u) => opt(game, u)), 0, can.length ? 1 : 0, { private: true });
    const u = picks(ctx).find((x) => can.includes(x)), lib = zoneList(game, 'library', me), rest = shuffle(top.filter((x) => x !== u));
    for (const x of rest) lib.splice(lib.indexOf(x), 1);
    lib.push(...rest);
    if (!u) return `${game.playerName(me)} put ${top.length === 1 ? 'it' : 'them'} on the bottom`;
    const { obj } = moveObject(game, game.objects.get(u), 'exile', { by: null, quiet: true });
    return obj ? EFFECTS.castFromHandFree(game, ctx, { mvLe, zones: ['exile'], only: [obj.uid] }) : null;
  },
  // ---- the Eldrazi ----
  manifestMany(game, ctx, n) { for (let i = 0; i < n; i++) EFFECTS.manifest(game, ctx, true); return n > 0 ? `manifested ${n === 1 ? 'a card' : `${n} cards`}` : null; },
  // "exile target creature if its power is less than or equal to the revealed card's power" (Titan's Presence)
  exileIfRevealedPower(game, ctx) {
    const o = objOf(game, ctx.targets[0]), r = game.objects.get(ctx.stackUid)?.revealed;
    if (!o || o.zone !== 'battlefield' || !r) return null;
    return (characteristics(game, o).power || 0) <= r.power ? EFFECTS.exile(game, ctx, true, { to: 'target' }) : `${game.cardName(o)} is too big for ${r.name} (${r.power})`;
  },
  // "Exile each creature and planeswalker with mana value less than the revealed card's mana value." (Calamity of the Titans)
  exileBelowRevealed(game, ctx) {
    const r = game.objects.get(ctx.stackUid)?.revealed;
    if (!r) return null;
    const all = field(game).filter((o) => isIt(game, o, 'Creature|Planeswalker') && manaValueOf(game, o) < r.mv), names = all.map((o) => game.cardName(o));
    for (const o of all) moveObject(game, o, 'exile', { by: null, quiet: true });
    return names.length ? `exiled ${list(names)}` : 'nothing was small enough to exile';
  },
  // "For each opponent, exile up to one target permanent that player controls": the first chosen of each
  exileOneEach(game, ctx) {
    const seen = new Set(), out = [];
    for (const u of ctx.targets) { const o = u && game.objects.get(u); if (o?.zone !== 'battlefield' || seen.has(o.controller)) continue; seen.add(o.controller); out.push(EFFECTS.exile(game, { ...ctx, targets: [u] }, true, { to: 'target' })); }
    return said(out);
  },
  returnOddCard(game, ctx) {
    const me = ctx.controller, can = zoneList(game, 'graveyard', me).filter((u) => { const o = game.objects.get(u); return u !== ctx.source && !/\b(Instant|Sorcery)\b/.test(printed(game, o)) && manaValueOf(game, o) % 2 === 1; });
    if (!can.length) return 'no permanent card with an odd mana value to return';
    if (can.length > 1 && !ctx.answer) return wait(me, `${ctx.name}: return which permanent card with an odd mana value?`, can.map((u) => opt(game, u)), 1, 1);
    const { obj } = moveObject(game, game.objects.get(picks(ctx).find((u) => can.includes(u)) || can[0]), 'battlefield', { by: null, quiet: true, controller: me });
    if (obj) auraHome(game, obj, ctx.name);
    return obj ? `returned ${game.cardName(obj)} to the battlefield` : null;
  },
  // Ugin's Mastery: "you may turn a face-down creature you control face up"
  turnOneUp(game, ctx) {
    const me = ctx.controller, can = field(game).filter((o) => o.controller === me && o.faceDown && o.card).map((o) => o.uid);
    if (!can.length) return null;
    if (!ctx.answer) return wait(me, `${ctx.name}: turn which face-down creature face up?`, can.map((u) => opt(game, u)), 0, 1, { private: true });
    const o = game.objects.get(picks(ctx).find((u) => can.includes(u)));
    if (!o) return null;
    if (/\b(Instant|Sorcery)\b/.test(printed(game, o))) return `${game.cardName(o)} was revealed and stays face down`; // rule 701.40g
    o.faceDown = false;
    record(game, { type: 'turnedFaceUp', uid: o.uid, pid: me });
    game.emit('flip', { uid: o.uid, faceDown: false, card: o.card, text: `${game.playerName(me)} turned ${game.cardName(o)} face up.` }, { by: me });
    return `${game.cardName(o)} was turned face up`;
  },
  // Oblivion Sower: "then you may put any number of land cards that player owns from exile onto the battlefield under your control"
  sowLands(game, ctx, n) {
    const p = game.playerById(ctx.targets[0]), st = state(game, ctx), me = ctx.controller;
    if (!p) return null;
    if (!st.sown) {
      const got = zoneList(game, 'library', p.id).slice(0, n).map((u) => moveObject(game, game.objects.get(u), 'exile', { by: null, quiet: true }).obj).filter(Boolean);
      st.sown = true;
      if (got.length) game.emit('reveal', { pid: p.id, text: `${p.name} exiled ${list(got.map((o) => game.cardName(o)))}.` }, { by: null, manual: false });
    }
    const can = (game.zones.exile || []).filter((u) => { const o = game.objects.get(u); return o.owner === p.id && !o.faceDown && o.card && /\bLand\b/.test(printed(game, o)); });
    if (!can.length) return `${p.name} owns no exiled land`;
    if (!ctx.answer) return wait(me, `${ctx.name}: put which of ${p.name}'s exiled lands onto the battlefield under your control?`, can.map((u) => opt(game, u)), 0, can.length);
    const names = picks(ctx).filter((u) => can.includes(u)).map((u) => { const { obj } = moveObject(game, game.objects.get(u), 'battlefield', { by: null, quiet: true, controller: me }); return obj && game.cardName(obj); }).filter(Boolean);
    return names.length ? `${game.playerName(me)} took ${list(names)}` : `${game.playerName(me)} took no lands`;
  },
  // Myriad Construct: "sacrifice it and create a number of 1/1 colorless Construct artifact creature tokens equal to its power"
  breakIntoTokens(game, ctx, spec) {
    const o = game.objects.get(ctx.source), n = lastPower(game, ctx, ctx.source);
    if (o?.zone !== 'battlefield') return null;
    moveObject(game, o, 'graveyard', { by: ctx.controller, quiet: true, sacrifice: true });
    return `sacrificed ${ctx.name}; ${EFFECTS.createToken(game, ctx, { ...spec, n }, {})}`;
  },
  // Blast Zone: "destroy each nonland permanent with mana value equal to the number of charge counters on this land" (as it last was)
  destroyMvEqual(game, ctx, n) {
    const uids = field(game).filter((o) => !isIt(game, o, 'Land') && manaValueOf(game, o) === n).map((o) => o.uid);
    return uids.length ? EFFECTS.destroy(game, { ...ctx, targets: uids }, true, { to: 'target' }) : `nothing has mana value ${n}`;
  },
  // "defending player exiles two permanents they control"
  exilePicks(game, ctx, n, eff) {
    const pid = who(game, ctx, eff.to)[0], all = field(game).filter((o) => o.controller === pid).map((o) => o.uid), k = Math.min(n, all.length);
    if (!pid || !k) return null;
    if (all.length > k && !ctx.answer) return wait(pid, `${ctx.name}: exile ${k === 1 ? 'a permanent' : `${k} permanents`} you control`, all.map((u) => opt(game, u)), k, k);
    const got = [...picks(ctx).filter((u) => all.includes(u)), ...all.filter((u) => !picks(ctx).includes(u))].slice(0, k), names = got.map((u) => game.cardName(game.objects.get(u)));
    for (const u of got) moveObject(game, game.objects.get(u), 'exile', { by: pid, quiet: true });
    return `${game.playerName(pid)} exiled ${list(names)}`;
  },
  // Geode Golem: "you may cast your commander from the command zone without paying its mana cost" (its tax is an additional cost)
  castCommanderFree(game, ctx) {
    const p = game.playerById(ctx.controller);
    if (!p) return null;
    const tax = (u) => taxFor(game, game.objects.get(u)), can = zoneList(game, 'command', p.id).filter((u) => game.objects.get(u).isCommander && (!tax(u) || payFor(game, p, `{${tax(u)}}`)));
    if (!can.length) return null;
    if (!ctx.answer) return wait(p.id, `${ctx.name}: cast your commander without paying its mana cost?`, can.map((u) => opt(game, u, tax(u) ? ` (pay {${tax(u)}} for the commander tax)` : '')), 0, 1);
    const u = picks(ctx).find((x) => can.includes(x));
    if (!u) return null;
    if (tax(u)) applyPayment(game, p, payFor(game, p, `{${tax(u)}}`));
    return EFFECTS.castFromHandFree(game, ctx, { mvLe: 99, zones: ['command'], only: [u] });
  },
  // Forge of Heroes: "Put a +1/+1 counter on it if it's a creature and a loyalty counter on it if it's a planeswalker."
  forgeCounter(game, ctx) {
    const o = objOf(game, ctx.targets[0]);
    if (o?.zone !== 'battlefield') return null;
    return said([isIt(game, o, 'Creature') && putCounters(game, o, '+1/+1', 1, ctx.controller) && `a +1/+1 counter on ${game.cardName(o)}`, isIt(game, o, 'Planeswalker') && putCounters(game, o, 'loyalty', 1, ctx.controller) && `a loyalty counter on ${game.cardName(o)}`]);
  },
  // Mage-Ring Network: "Remove any number of storage counters from this land: Add {C} for each storage counter removed this way."
  storedMana(game, ctx, { kind, mana }) {
    const o = game.objects.get(ctx.source), p = game.playerById(ctx.controller), n = o?.counters?.[kind] || 0;
    if (!p || o?.zone !== 'battlefield' || !n) return 'nothing stored';
    if (!ctx.answer) return wait(p.id, `${ctx.name}: remove how many ${kind} counters?`, Array.from({ length: n }, (_, i) => ({ value: String(n - i), label: `${n - i}: add ${mana.repeat(n - i)}` })), 1, 1);
    const k = Math.min(n, Number(picks(ctx)[0]) || 0);
    if (!k) return null;
    o.counters[kind] -= k;
    if (!o.counters[kind]) delete o.counters[kind];
    return EFFECTS.addMana(game, ctx, mana, { times: k });
  },
  exileTopCard(game, ctx) {
    const u = zoneList(game, 'library', ctx.controller)[0];
    if (!u) return null;
    const { obj } = moveObject(game, game.objects.get(u), 'exile', { by: null, quiet: true });
    return obj ? `${game.playerName(ctx.controller)} exiled ${game.cardName(obj)}` : null;
  },
  // Abstruse Archaic: "Copy target activated or triggered ability you control … You may choose new targets for the copy."
  copyTargetAbility(game, ctx) {
    const st = game.objects.get(ctx.targets[0]);
    if (!st?.ability || st.zone !== 'stack') return 'that ability has left the stack';
    const cp = putAbility(game, { source: st.ability.source, card: st.card, controller: ctx.controller, def: st.ability.def, event: st.ability.event, targets: st.targets ? [...st.targets] : null, kind: st.ability.kind, name: st.ability.name });
    for (const k of ['x', 'sacrificed']) if (st[k] != null) cp[k] = st[k];
    const def = st.ability.def;
    if (def.target && !def.target2) {
      const legal = legalTargets(game, { ...cp, sourceUid: st.ability.source, event: st.ability.event }, def, ctx.controller), [min, max] = targetCount(def, cp.x ?? null);
      if (legal.length > 1 && max > 0) ask(game, { pid: ctx.controller, kind: 'abilityTargets', source: st.ability.source, prompt: `${st.ability.name} (copy): choose ${max > 1 ? 'its targets' : 'its target'}`, options: legal.map((v) => ({ value: v, label: targetName(game, v), card: game.objects.get(v)?.card })), min: Math.min(min, legal.length), max: Math.max(1, Math.min(max, legal.length)), resume: { uid: cp.uid } });
    }
    return `copied ${st.ability.name}'s ability`;
  },
  stripHexShroud(game, ctx) { if (game.turn) (game.turn.stripHexShroud ||= []).push(ctx.controller); return "opponents' creatures lose hexproof and shroud until end of turn"; },
  // ---- the Klingons ----
  // Parley: "each player reveals the top card of their library, then draws a card." 'counters': a +1/+1 counter on the source for each
  // nonland; 'damage': the greatest mana value among them, to a random opponent
  parley(game, ctx, how) {
    const got = living(game).map((p) => [p, game.objects.get(zoneList(game, 'library', p.id)[0])]).filter(([, o]) => o);
    const out = got.map(([p, o]) => `${p.name} revealed ${game.cardName(o)}`), nonland = got.filter(([, o]) => !/\bLand\b/.test(printed(game, o))).length, mv = Math.max(0, ...got.map(([, o]) => manaValueOf(game, o)));
    for (const p of living(game)) drawCards(game, p.id, 1, { by: null, source: ctx });
    const self = game.objects.get(ctx.source);
    if (how === 'counters' && nonland && self?.zone === 'battlefield') out.push(`${putCounters(game, self, '+1/+1', nonland, ctx.controller)} +1/+1 counters on ${game.cardName(self)}`);
    if (how === 'investigate' && nonland) out.push(EFFECTS.createToken(game, ctx, { kind: 'Clue', n: nonland }, {})); // Innocuous Researcher
    if (how === 'mana' && nonland) out.push(EFFECTS.addMana(game, ctx, '{G}', { times: nonland }), EFFECTS.gainLife(game, ctx, nonland, { to: 'you' })); // Selvala
    if (how === 'damage' && mv) { const opps = living(game).filter((p) => p.id !== ctx.controller), t = opps[Math.floor(rand() * opps.length)]; if (t) out.push(EFFECTS.damage(game, { ...ctx, targets: [t.id] }, mv, { to: 'target' })); }
    return said(out);
  },
  // "If it's a combat phase, you may end the combat phase." (Merciful Mandate): spells and abilities still waiting are exiled
  mayEndCombat(game, ctx) {
    if (!game.combat || !['beginCombat', 'attackers', 'blockers', 'damage', 'endCombat'].includes(game.turn?.step)) return null;
    if (!ctx.answer) return wait(ctx.controller, `${ctx.name}: end the combat phase?`, [{ value: 'yes', label: 'End combat', primary: true }, { value: 'no', label: "Don't" }], 1, 1);
    if (picks(ctx)[0] !== 'yes') return null;
    game.endingCombat = true; // once this has resolved (turns.js finishCombatEnd, from stack.js)
    return 'the combat phase ends';
  },
  // "You may sacrifice a Klingon or Warrior. If you do, return all other Klingon and Warrior creature cards from your graveyard to the battlefield."
  promise(game, ctx) {
    const me = ctx.controller, mine = field(game).filter((o) => o.controller === me && isIt(game, o, 'Klingon|Warrior')).map((o) => o.uid);
    if (!mine.length) return 'no Klingon or Warrior to sacrifice';
    if (!ctx.answer) return wait(me, `${ctx.name}: sacrifice a Klingon or Warrior?`, mine.map((u) => opt(game, u)), 0, 1);
    const o = game.objects.get(picks(ctx).find((u) => mine.includes(u)));
    if (!o) return `${game.playerName(me)} sacrificed nothing`;
    const name = game.cardName(o), { obj } = moveObject(game, o, 'graveyard', { by: me, quiet: true, sacrifice: true });
    const back = zoneList(game, 'graveyard', me).filter((u) => u !== obj?.uid && /\bCreature\b/.test(printed(game, game.objects.get(u))) && (/\b(Klingon|Warrior)\b/.test(printed(game, game.objects.get(u))) || (game.card(game.objects.get(u).card)?.keywords || []).some((k) => /^changeling$/i.test(k))));
    const names = back.map((u) => game.cardName(game.objects.get(u)));
    for (const u of back) moveObject(game, game.objects.get(u), 'battlefield', { by: null, quiet: true, controller: me });
    return `sacrificed ${name}${names.length ? `; ${list(names)} returned` : ''}`;
  },
  grantTriggerEot(game, ctx, t, eff) {
    return said(who(game, ctx, eff.to).map((u) => { const o = objOf(game, u); if (o?.zone !== 'battlefield') return null; o.temp.triggers = [...(o.temp.triggers || []), structuredClone(t)]; return `${game.cardName(o)} gains “${t.text}”`; }));
  },
  // Kang: "Kang and that creature are goaded for as long as you control Kang."
  goadTogether(game, ctx) {
    const src = game.objects.get(ctx.source);
    if (src?.zone !== 'battlefield' || src.controller !== ctx.controller) return null;
    return said([src.uid, ctx.targets[0]].map((u) => { const o = game.objects.get(u); if (o?.zone !== 'battlefield') return null; (o.goadLinks ||= []).push({ src: src.uid, pid: ctx.controller }); return `${game.cardName(o)} is goaded while ${game.playerName(ctx.controller)} controls ${ctx.name}`; }));
  },
  eachPlayerCreates(game, ctx, spec) { return said(living(game).map((p) => EFFECTS.createToken(game, { ...ctx, controller: p.id }, spec, {}))); },
  // "for each opponent you attacked this turn, create a tapped and attacking … token": one at each of them
  tokensAtAttacked(game, ctx, spec) { return said((game.turn?.attackedPlayers?.[ctx.controller] || []).filter((pid) => !game.playerById(pid)?.lost).map((pid) => EFFECTS.createToken(game, ctx, { ...spec, n: 1, tapped: true, attacking: true, attackingPlayer: pid }, {}))); },
  addAnyKept(game, ctx, v) {
    const n = v === true ? 1 : v; // "add that much mana of any one color" (Photon)
    if (!(n > 0)) return null;
    const p = game.playerById(ctx.controller);
    if (!p) return null;
    if (!ctx.answer) return wait(p.id, `${ctx.name}: add ${n === 1 ? 'one' : n} mana of which color?`, [['W', 'White'], ['U', 'Blue'], ['B', 'Black'], ['R', 'Red'], ['G', 'Green']].map(([value, label]) => ({ value, label })), 1, 1);
    const c = 'WUBRG'.includes(picks(ctx)[0]) ? picks(ctx)[0] : 'R', now = game.turn?.number;
    p.manaPool[c] = (p.manaPool[c] || 0) + n;
    if (p.turnMana?.turn !== now) p.turnMana = { turn: now, mana: {} };
    p.turnMana.mana[c] = (p.turnMana.mana[c] || 0) + n;
    return `${p.name} added ${`{${c}}`.repeat(n)} (kept until end of turn)`;
  },
  // Concerted Effort: what one of your creatures has, they all gain until end of turn
  shareKeywords(game, ctx) {
    const mine = field(game).filter((o) => o.controller === ctx.controller && isIt(game, o, 'Creature')), have = new Set();
    for (const o of mine) for (const k of characteristics(game, o).keywords) if (['flying', 'fear', 'first strike', 'double strike', 'trample', 'vigilance', ...LANDWALKS].includes(k) || /^protection from /.test(k) || /walk$/.test(k)) have.add(k);
    if (!have.size) return null;
    for (const o of mine) o.temp.keywords = [...new Set([...(o.temp.keywords || []), ...have])];
    return `${game.playerName(ctx.controller)}'s creatures gain ${list([...have])} until end of turn`;
  },
  // World at War: "After the second main phase this turn, there's an additional combat phase followed by an additional main phase."
  combatAfterMain2(game) {
    if (!game.turn) return null;
    (game.turn.extraPhases ||= []).push({ after: 'main2', main: true, untap: true });
    return `${game.playerName(game.turn.active)} gets an additional combat phase and main phase after the second main phase`;
  },
  // "Exile target player's graveyard. Each opponent loses life equal to the number of creature cards exiled this way."
  exileYardDrain(game, ctx) {
    const pid = ctx.targets[0], p = game.playerById(pid);
    if (!p) return null;
    const n = zoneList(game, 'graveyard', pid).filter((u) => /\bCreature\b/.test(printed(game, game.objects.get(u)))).length;
    return said([EFFECTS.exileGraveyard(game, ctx, true, { to: 'target' }), n && EFFECTS.loseLife(game, ctx, n, { to: 'eachOpponent' })]);
  },
}; }
