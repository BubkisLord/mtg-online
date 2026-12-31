// Bending (Avatar: The Last Airbender) and the effects the cards around it need (23 Dec 2026): the reader for their words is
// cards/drafter-bend.js, the hand-written ones are in cards/scripts-avatar.js.
import { EFFECTS, who, objOf, dealDamage } from './effects.js';
import { moveObject, zoneList, shuffleLibrary, drawCards, searchOptions, millCards, searcherOf, searchAgent, foundMove } from './zones.js';
import { parseCost, manaSources, sourcesFor, poolFor, applyPayment, solve, waterbenders, waterHelp } from './mana.js';
import { characteristics, isCreature } from './layers.js';
import { checkIf, record } from './triggers.js';
import { matches, manaValueOf, handCardFits } from './targets-filter.js';
import { putCounters, playerCountersAfter } from './counters.js';

const picks = (ctx) => [...new Set([].concat(ctx.answer ?? []))];
const opt = (game, u) => ({ value: u, label: game.cardName(game.objects.get(u)), card: game.objects.get(u).card });
const list = (names) => names.join(', ').replace(/, ([^,]+)$/, ' and $1');
const field = (game) => game.zones.battlefield.map((u) => game.objects.get(u));
const printed = (game, o) => game.card(o.card)?.type || '';
const state = (game, ctx) => game.objects.get(ctx.stackUid)?.resolving || {};
const mark = (game, ctx, name) => { if (name) (state(game, ctx).marks ||= {})[name] = true; };
const wait = (pid, prompt, options, min, max, more = {}) => ({ wait: { pid, kind: 'resolve', private: false, prompt, options, min, max, ...more } });
const YES = (label, no = "Don't") => [{ value: 'yes', label, primary: true }, { value: 'no', label: no }];
const said = (parts) => parts.filter(Boolean).join('; ') || null;

// "Whenever you waterbend, earthbend, firebend, or airbend" and "if you've done all four this turn" (Avatar Aang)
export function noteBend(game, pid, kind) {
  if (game.turn) ((game.turn.bends ||= {})[pid] ||= {})[kind] = true;
  record(game, { type: 'bend', pid, kind });
}
// Pay a waterbend cost outside casting and activating (ward, "unless you waterbend {2}") -> whether it was paid
const waterbendCheck = (game, p, cost) => waterHelp(game, parseCost(cost), { pool: poolFor(game, p), sources: sourcesFor(game, manaSources(game, p.id), null), life: p.life, x: 0 }, waterbenders(game, p.id));
export function payWaterbend(game, p, cost) {
  const w = waterbendCheck(game, p, cost);
  if (!w) return false;
  applyPayment(game, p, w.payment);
  for (const u of w.tapped) game.objects.get(u).tapped = true;
  noteBend(game, p.id, 'water');
  return true;
}
// Counts ('ability:<name>', abilities.js abilityCount); undefined when it isn't one of these
export function bendCount(game, name, ctx) {
  const me = ctx.controller, src = game.objects.get(ctx.source);
  if (name === 'experience') return game.playerById(me)?.counters?.experience || 0;
  if (name === 'manaSpentSelf') return src?.manaSpent || 0;
  if (name === 'halfX') return Math.floor((src?.x || 0) / 2);
  if (name === 'landCounters') return field(game).filter((o) => o.controller === me && matches(game, 'land.you', o, { controller: me })).reduce((n, o) => n + (o.counters?.['+1/+1'] || 0), 0);
  if (name === 'discardersThisTurn') return new Set([...Object.keys(game.turn?.discarded || {}), ...(game.trig || []).filter((e) => e.type === 'discards' && e.n > 0).map((e) => e.pid)]).size; // with those not looked at yet (this ability's own)
  if (name === 'subjectToughness' || name === 'subjectPower') {
    const o = game.objects.get(ctx.event?.subject ?? ctx.event?.uid), c = o?.zone === 'battlefield' ? characteristics(game, o) : ctx.event?.snap ? characteristics(game, ctx.event.snap) : null;
    return Math.max(0, c?.[name === 'subjectPower' ? 'power' : 'toughness'] || 0);
  }
  const twice = /^foods(\d)$/.exec(name);
  if (twice) return Number(twice[1]) * field(game).filter((o) => o.controller === me && /\bFood\b/.test(characteristics(game, o).type)).length;
  return undefined;
}
// Conditions ({ ability: { … } }, abilities.js abilityIf); undefined when it isn't one of these
export function bendIf(game, c, ctx) {
  const me = ctx.controller;
  if (c.unspentMana != null) return Object.values(game.playerById(me)?.manaPool || {}).reduce((a, b) => a + b, 0) >= c.unspentMana;
  if (c.landEntered) return (game.turn?.landEntered?.[me] || 0) > 0;
  if (c.anyOf) return c.anyOf.some((x) => checkIf(game, x, ctx));
  if (c.allOf) return c.allOf.every((x) => checkIf(game, x, ctx));
  if (c.named) return field(game).filter((o) => o.controller === me && game.cardName(o) === (c.named === '~' ? game.cardName(game.objects.get(ctx.source)) : c.named)).length >= c.n;
  if (c.sacrificedThisTurn) return !!game.turn?.sacrificed?.[me];
  if (c.eventHadCounters) return Object.values(ctx.event?.snap?.counters || {}).some((n) => n > 0);
  if (c.eventSpellType) { const o = game.objects.get(ctx.event?.uid); return !!o && new RegExp(`\\b(?:${c.eventSpellType})\\b`).test(printed(game, o)); }
  if (c.selfCreatureDied) { const s = ctx.event?.snap; return !!s && /\bCreature\b/.test(characteristics(game, s).type) && !/\bLand\b/.test(characteristics(game, s).type); }
  if (c.inCombatNow) return ['beginCombat', 'attackers', 'blockers', 'damage', 'endCombat'].includes(game.turn?.step);
  if (c.bentAll) return ['water', 'earth', 'fire', 'air'].every((k) => game.turn?.bends?.[me]?.[k]);
  return undefined;
}

const MOON = { name: 'Moon', pt: null, colors: [], types: 'Legendary Land', keywords: [], text: '{T}: Add {C}.' };

// "… unless that player pays {N}": asks the player the event is about, if they can pay. A question to wait on, what they paid, or null.
export function payOrNot(game, ctx, n, orElse) {
  const q = game.playerById(ctx.event?.player ?? ctx.event?.pid ?? ctx.event?.controller);
  if (!q || q.lost) return null;
  if (n <= 0) return `${q.name} paid {0}`;
  const pay = solve(parseCost(`{${n}}`), { pool: poolFor(game, q), sources: sourcesFor(game, manaSources(game, q.id), null), life: q.life, x: 0 });
  if (!pay) return null;
  if (!ctx.answer) return wait(q.id, `${ctx.name}: pay {${n}}, or ${orElse}?`, [{ value: 'pay', label: `Pay {${n}}` }, { value: 'no', label: "Don't pay" }], 1, 1);
  if (picks(ctx)[0] !== 'pay') return null;
  applyPayment(game, q, pay);
  return `${q.name} paid {${n}}`;
}

export const BEND_EFFECTS = {
  // "Airbend target creature": exile it; while it's exiled its owner may cast it for {2}. A spell on the stack too.
  airbend(game, ctx, _v, eff) {
    const out = [];
    for (const t of who(game, ctx, eff.to)) {
      const o = objOf(game, t);
      if (!o || !['battlefield', 'stack'].includes(o.zone) || o.ability) continue;
      const name = game.cardName(o), owner = o.owner, spell = o.zone === 'stack';
      const { obj } = moveObject(game, o, 'exile', { by: null, quiet: true });
      if (obj) obj.playableBy = { pid: owner, turn: game.turn?.number, whileExiled: true, castOnly: true, cost: '{2}' };
      out.push(`${name} was airbent${obj ? `: ${game.playerName(owner)} may cast it for {2}` : ''}`);
      if (spell) game.emit('countered', { uid: o.uid, newUid: obj?.uid ?? null, by: ctx.controller, text: `${name} was airbent off the stack.` }, { by: null, manual: false });
    }
    if (out.length) noteBend(game, ctx.controller, 'air');
    return out.join('; ') || null;
  },
  // A second "earthbend 3", or one a kept land doesn't matter for: the land is chosen as it happens (it's always one of yours)
  earthbendPick(game, ctx, n) {
    const lands = field(game).filter((o) => o.controller === ctx.controller && /\bLand\b/.test(characteristics(game, o).type)).map((o) => o.uid);
    if (!lands.length) return 'no land to earthbend';
    if (lands.length > 1 && !ctx.answer) return wait(ctx.controller, `${ctx.name}: earthbend ${n} which land?`, lands.map((u) => opt(game, u)), 1, 1);
    const u = picks(ctx).find((x) => lands.includes(x)) || lands[0];
    return EFFECTS.earthbend(game, { ...ctx, targets: [u] }, n, { to: 'target' });
  },
  // "That land becomes an Island in addition to its other types": for as long as it's there (layers.js)
  gainLandType(game, ctx, type, eff) {
    return said(who(game, ctx, eff.to).map((t) => { const o = objOf(game, t); if (o?.zone !== 'battlefield') return null; (o.moreTypes ||= []).push(type); return `${game.cardName(o)} is ${/^[AEIOU]/.test(type) ? 'an' : 'a'} ${type} too`; }));
  },
  // "you get an experience counter": { playerCounters: { kind, n } }
  playerCounters(game, ctx, { kind, n = 1 }) {
    const p = game.playerById(ctx.controller);
    if (!p || !(n > 0)) return null;
    n = playerCountersAfter(game, ctx.controller, n, ctx.controller);
    (p.counters ||= {})[kind] = (p.counters[kind] || 0) + n;
    return `${p.name} got ${n === 1 ? `an ${kind} counter` : `${n} ${kind} counters`} (${p.counters[kind]})`;
  },
  // "When you do, …": what follows is its own trigger, its target chosen then. { reflex: { target?, do, text } }, usually with ifMarked
  reflex(game, ctx, def) {
    (game.pendingTriggers ||= []).push({ source: ctx.source, card: game.objects.get(ctx.source)?.card ?? ctx.event?.card ?? null, controller: ctx.controller, name: ctx.name, def: { on: 'reflex', ...def }, event: ctx.event || null });
    return null;
  },
  // "Then discard a card unless you waterbend {2}."
  discardUnlessWaterbend(game, ctx, cost) {
    const p = game.playerById(ctx.controller), st = state(game, ctx);
    if (!p) return null;
    if (!st.wbAsked && waterbendCheck(game, p, cost)) {
      if (!ctx.answer) return wait(p.id, `${ctx.name}: waterbend ${cost}, or discard a card?`, [{ value: 'yes', label: `Waterbend ${cost}`, primary: true }, { value: 'no', label: 'Discard a card' }], 1, 1);
      if (picks(ctx)[0] === 'yes' && payWaterbend(game, p, cost)) return `${p.name} waterbent ${cost}`;
      ctx = { ...ctx, answer: undefined };
    }
    st.wbAsked = true;
    return EFFECTS.discard(game, ctx, 1, { to: 'you' });
  },
  // "mill three cards. You may put a land card from among them into your hand." marks `mark` when one was taken
  millMayTake(game, ctx, { n, types }, eff) {
    const st = state(game, ctx), p = game.playerById(ctx.controller);
    if (!p) return null;
    const fits = (u) => { const o = game.objects.get(u); return o?.zone === 'graveyard' && (!types || types.some((t) => (t === 'Permanent' ? !/\b(Instant|Sorcery)\b/.test(printed(game, o)) : new RegExp(`\\b${t}\\b`).test(printed(game, o))))); };
    if (!ctx.answer || !st.milled) {
      const got = millCards(game, p.id, n);
      const words = `${p.name} milled ${got.length ? list(got.map((o) => game.cardName(o))) : 'nothing'}`, can = got.map((o) => o.uid).filter(fits);
      if (!can.length) return words;
      st.milled = can;
      game.emit('reveal', { pid: p.id, text: `${words}.` }, { by: null, manual: false });
      return wait(p.id, `${ctx.name}: put one of the milled cards into your hand?`, can.map((u) => opt(game, u)), 0, 1);
    }
    const u = picks(ctx).find((x) => st.milled.includes(x) && fits(x));
    delete st.milled;
    if (!u) return `${p.name} took none of them`;
    const name = game.cardName(game.objects.get(u));
    moveObject(game, game.objects.get(u), 'hand', { by: null, quiet: true });
    mark(game, ctx, eff.mark);
    return `${p.name} put ${name} into their hand`;
  },
  // "destroy target permanent unless its controller has ~ deal damage to them equal to his power" (Combustion Man)
  destroyUnlessHurt(game, ctx) {
    const t = objOf(game, ctx.targets[0]), src = game.objects.get(ctx.source), n = src?.zone === 'battlefield' ? characteristics(game, src).power || 0 : ctx.event?.snap?.power || 0;
    if (!t || t.zone !== 'battlefield') return null;
    if (n > 0 && !ctx.answer) return wait(t.controller, `${ctx.name}: take ${n} damage, or ${game.cardName(t)} is destroyed?`, [{ value: 'hurt', label: `Take ${n} damage` }, { value: 'lose', label: `Let ${game.cardName(t)} be destroyed` }], 1, 1);
    return picks(ctx)[0] === 'hurt' ? dealDamage(game, src?.zone === 'battlefield' ? src : null, t.controller, n, ctx) : EFFECTS.destroy(game, ctx, true, { to: 'target' });
  },
  // "you may destroy up to three target noncreature permanents. For each permanent put into a graveyard this way, its
  // controller creates a 3/3 green Elephant creature token." { destroyForTokens: tokenSpec }
  destroyForTokens(game, ctx, spec) {
    const out = [];
    for (const u of ctx.targets) {
      const o = objOf(game, u);
      if (!o || o.zone !== 'battlefield') continue;
      const pid = o.controller, words = EFFECTS.destroy(game, { ...ctx, targets: [u] }, true, { to: 'target' });
      out.push(words);
      if (words && !game.objects.has(u)) out.push(EFFECTS.createToken(game, { ...ctx, controller: pid }, spec, {}));
    }
    return said(out);
  },
  // "it deals 1 damage to each creature with flying your opponents control. Tap those creatures."
  damageThenTapEach(game, ctx, { n, filter }) {
    const src = game.objects.get(ctx.source), all = field(game).filter((o) => matches(game, filter, o, { controller: ctx.controller, source: ctx.source }));
    const out = all.map((o) => dealDamage(game, src?.zone === 'battlefield' ? src : null, o.uid, n, ctx));
    for (const o of all) o.tapped = true;
    return all.length ? `${said(out)}; ${all.length === 1 ? 'it was' : 'they were'} tapped` : null;
  },
  // "it doesn't untap during its controller's untap step for as long as you control ~" (turns.js)
  lockTapped(game, ctx, _v, eff) {
    return said(who(game, ctx, eff.to).map((t) => { const o = objOf(game, t); if (o?.zone !== 'battlefield') return null; o.tapLock = { by: ctx.source, pid: ctx.controller }; return `${game.cardName(o)} won't untap while ${game.playerName(ctx.controller)} controls ${ctx.name}`; }));
  },
  // "attach up to one target Equipment you control to ~"
  attachTargetToSelf(game, ctx) {
    const e = objOf(game, ctx.targets[0]), o = game.objects.get(ctx.source);
    if (!e || e.zone !== 'battlefield' || !o || o.zone !== 'battlefield' || !isCreature(game, o)) return null;
    e.attachedTo = o.uid;
    return `${game.cardName(e)} is attached to ${game.cardName(o)}`;
  },
  // "if this is the second time this ability has resolved this turn": counts it, and marks `mark` the nth time
  countResolves(game, ctx, n, eff) {
    const t = game.turn && (game.turn.resolves ||= {});
    if (!t) return null;
    const k = `${ctx.source}:${eff.mark}`;
    t[k] = (t[k] || 0) + 1;
    if (t[k] === n) mark(game, ctx, eff.mark);
    return null;
  },
  // "return to your hand all cards in your graveyard that were put there from the battlefield this turn" (Twilight Shepherd)
  returnFallen(game, ctx) {
    const got = zoneList(game, 'graveyard', ctx.controller).map((u) => game.objects.get(u)).filter((o) => o.fellTurn != null && o.fellTurn === game.turn?.number), names = got.map((o) => game.cardName(o));
    for (const o of got) moveObject(game, o, 'hand', { by: null, quiet: true });
    return names.length ? `${list(names)} returned to ${game.playerName(ctx.controller)}'s hand` : 'nothing fell this turn';
  },
  // "Put target nonland permanent into its owner's library just beneath the top X cards of that library." (Unexpectedly Absent)
  tuckBeneath(game, ctx, x) {
    const o = objOf(game, ctx.targets[0]);
    if (!o || o.zone !== 'battlefield') return null;
    const name = game.cardName(o), owner = o.owner, { obj } = moveObject(game, o, 'library', { by: null, quiet: true });
    if (obj) { const lib = zoneList(game, 'library', owner); lib.splice(lib.indexOf(obj.uid), 1); lib.splice(Math.min(x, lib.length), 0, obj.uid); }
    return `${name} went into its owner's library ${x ? `beneath the top ${x === 1 ? 'card' : `${x} cards`}` : 'on top'}`;
  },
  // Ilharg: "you may put a creature card from your hand onto the battlefield tapped and attacking. Return that creature to
  // your hand at the beginning of the next end step."
  chargeFromHand(game, ctx) {
    const src = game.objects.get(ctx.source), me = ctx.controller;
    const fits = zoneList(game, 'hand', me).filter((u) => handCardFits(game, game.objects.get(u), { types: ['Creature'] }));
    if (!fits.length) return null;
    if (!ctx.answer) return wait(me, `${ctx.name}: put a creature card onto the battlefield tapped and attacking?`, fits.map((u) => opt(game, u)), 0, 1, { private: true });
    const u = picks(ctx).find((x) => fits.includes(x));
    if (!u) return null;
    const { obj } = moveObject(game, game.objects.get(u), 'battlefield', { by: me, quiet: true, controller: me });
    if (!obj) return null;
    obj.tapped = true;
    const d = src?.attacking || ctx.event?.defender || ctx.event?.player;
    if (d) { obj.attacking = d; if (src?.attackPerm) obj.attackPerm = src.attackPerm; }
    (game.delayed ||= []).push({ step: 'end', afterTurn: -1, controller: me, card: obj.card, do: [{ bounceUid: obj.uid }], text: `${ctx.name}: return ${game.cardName(obj)} to its owner's hand` });
    return `${game.cardName(obj)} joined the attack; it returns to hand at the next end step`;
  },
  // "put its counters on ~": the counters of the creature that died (Buzzard-Wasp Colony)
  inheritCounters(game, ctx) {
    const o = game.objects.get(ctx.source), had = Object.entries(ctx.event?.snap?.counters || ctx.event?.counters || {}).filter(([, n]) => n > 0);
    if (!o || o.zone !== 'battlefield' || !had.length) return null;
    for (const [k, n] of had) putCounters(game, o, k, n, ctx.controller);
    return `${game.cardName(o)} got ${had.map(([k, n]) => `${n} ${k}`).join(', ')} counter${had.length === 1 && had[0][1] === 1 ? '' : 's'}`;
  },
  // "you may put it into its owner's library third from the top": where it went (its graveyard or exile) { selfToLibrary: 3 }
  selfToLibrary(game, ctx, n) {
    const o = game.objects.get(ctx.event?.newUid ?? ctx.event?.uid);
    if (!o || !['graveyard', 'exile'].includes(o.zone)) return null;
    const name = game.cardName(o), owner = o.owner, { obj } = moveObject(game, o, 'library', { by: null, quiet: true });
    if (obj) { const lib = zoneList(game, 'library', owner); lib.splice(lib.indexOf(obj.uid), 1); lib.splice(Math.min(n - 1, lib.length), 0, obj.uid); }
    return `${name} went into its owner's library`;
  },
  // Elemental Teachings: "Search your library for up to four land cards with different names and reveal them. An opponent chooses
  // two of those cards. Put the chosen cards into your graveyard and the rest onto the battlefield tapped, then shuffle."
  splitLands(game, ctx) {
    const me = ctx.controller, st = state(game, ctx).split ||= {}, opps = game.players.filter((p) => !p.lost && p.id !== me);
    if (!st.found) {
      const options = searchOptions(game, me, { type: 'Land', n: 4 });
      if (!ctx.answer) return wait(searcherOf(game, me), `${ctx.name}: search for up to four land cards with different names`, options, 0, Math.min(4, options.length), { private: true });
      const names = new Set();
      st.found = picks(ctx).filter((u) => options.some((o) => o.value === u)).filter((u) => { const n = game.cardName(game.objects.get(u)); return !names.has(n) && names.add(n); });
      record(game, { type: 'searchedLibrary', pid: me });
      ctx = { ...ctx, answer: undefined };
      if (searchAgent(game, me)) { const n = st.found.length; for (const u of st.found) foundMove(game, me, game.objects.get(u)); shuffleLibrary(game, me); return `${n} found and exiled`; }
      if (st.found.length) game.emit('reveal', { pid: me, text: `${game.playerName(me)} revealed ${list(st.found.map((u) => game.cardName(game.objects.get(u))))}.` }, { by: null, manual: false });
    }
    let bin = st.found;
    if (st.found.length > 2 && opps.length) {
      if (!ctx.answer) return wait(opps[0].id, `${ctx.name}: choose two to go to ${game.playerName(me)}'s graveyard (the rest enter tapped)`, st.found.map((u) => opt(game, u)), 2, 2);
      bin = picks(ctx).filter((u) => st.found.includes(u)).slice(0, 2);
    }
    const rest = st.found.filter((u) => !bin.includes(u)), nm = (us) => list(us.map((u) => game.cardName(game.objects.get(u)))), words = [bin.length && `${nm(bin)} to the graveyard`, rest.length && `${nm(rest)} onto the battlefield tapped`];
    for (const u of bin) moveObject(game, game.objects.get(u), 'graveyard', { by: null, quiet: true });
    for (const u of rest) { const { obj } = moveObject(game, game.objects.get(u), 'battlefield', { by: null, quiet: true, controller: me }); if (obj) obj.tapped = true; }
    shuffleLibrary(game, me);
    return said(words) || 'found nothing';
  },
  // Fire Lord Ozai: "add an amount of {R} equal to the sacrificed creature's power. Until end of combat, you don't lose this mana"
  combatManaSacrificed(game, ctx) {
    const p = game.playerById(ctx.controller), n = Math.max(0, (game.objects.get(ctx.stackUid)?.sacrificed || []).at(-1)?.power || 0);
    if (!p || !n) return null;
    p.manaPool.R = (p.manaPool.R || 0) + n;
    (p.combatMana ||= {}).R = (p.combatMana.R || 0) + n;
    return `${p.name} added ${'{R}'.repeat(n)} (until end of combat)`;
  },
  // "Exile the top card of each opponent's library. Until end of turn, you may play one of those cards without paying its mana cost."
  exileTopsPlayOne(game, ctx) {
    const st = state(game, ctx), me = ctx.controller;
    if (!st.tops) {
      st.tops = game.players.filter((p) => !p.lost && p.id !== me).map((p) => zoneList(game, 'library', p.id)[0]).filter(Boolean).map((u) => moveObject(game, game.objects.get(u), 'exile', { by: null, quiet: true }).obj?.uid).filter(Boolean);
      if (!st.tops.length) return null;
      game.emit('reveal', { pid: me, text: `${ctx.name} exiled ${list(st.tops.map((u) => game.cardName(game.objects.get(u))))}.` }, { by: null, manual: false });
      if (st.tops.length > 1) return wait(me, `${ctx.name}: which one may you play this turn without paying for it?`, st.tops.map((u) => opt(game, u)), 1, 1);
    }
    const u = picks(ctx).find((x) => st.tops.includes(x)) || st.tops[0], o = game.objects.get(u);
    delete st.tops;
    if (o) o.playableBy = { pid: me, turn: game.turn?.number, free: true };
    return o ? `${game.playerName(me)} may play ${game.cardName(o)} free this turn` : null;
  },
  // Zuko, Conflicted: "Exile Zuko, then return him to the battlefield under an opponent's control."
  returnUnderOpponent(game, ctx) {
    const o = game.objects.get(ctx.source), opps = game.players.filter((p) => !p.lost && p.id !== ctx.controller);
    if (!o || o.zone !== 'battlefield' || !opps.length) return null;
    if (opps.length > 1 && !ctx.answer) return wait(ctx.controller, `${ctx.name}: return under whose control?`, opps.map((p) => ({ value: p.id, label: p.name })), 1, 1);
    const p = opps.find((x) => picks(ctx).includes(x.id)) || opps[0], name = game.cardName(o), { obj } = moveObject(game, o, 'exile', { by: null, quiet: true });
    if (obj) moveObject(game, obj, 'battlefield', { by: null, quiet: true, controller: p.id });
    return `${name} returned under ${p.name}'s control`;
  },
  // Fire Lord Sozin: "you may pay {X}. When you do, put any number of target creature cards with total mana value X or less from
  // that player's graveyard onto the battlefield under your control." (after a mayPay; r.paidX)
  raiseWithin(game, ctx) {
    const x = state(game, ctx).paidX || 0, pid = ctx.event?.player;
    const fits = pid ? zoneList(game, 'graveyard', pid).filter((u) => /\bCreature\b/.test(printed(game, game.objects.get(u))) && manaValueOf(game, game.objects.get(u)) <= x) : [];
    if (!fits.length) return 'no creature card to take';
    if (!ctx.answer) return wait(ctx.controller, `${ctx.name}: put which creature cards with total mana value ${x} or less onto the battlefield?`, fits.map((u) => ({ ...opt(game, u), label: `${game.cardName(game.objects.get(u))} (${manaValueOf(game, game.objects.get(u))})` })), 0, fits.length);
    let left = x; const names = [];
    for (const u of picks(ctx).filter((y) => fits.includes(y))) { const o = game.objects.get(u), mv = manaValueOf(game, o); if (mv > left) continue; left -= mv; names.push(game.cardName(o)); moveObject(game, o, 'battlefield', { by: null, quiet: true, controller: ctx.controller }); }
    return names.length ? `${list(names)} came back under ${game.playerName(ctx.controller)}'s control` : 'took nothing';
  },
  // The Rise of Sozin: "Choose a card name. Search target opponent's graveyard, hand, and library for up to four cards with that name
  // and exile them. Then that player shuffles.": the names to choose from are those cards' own
  exileNamed(game, ctx, most) {
    const pid = ctx.targets[0], p = game.playerById(pid);
    if (!p) return null;
    const all = ['graveyard', 'hand', 'library'].flatMap((z) => zoneList(game, z, pid)), names = [...new Set(all.map((u) => game.card(game.objects.get(u).card)?.name).filter((n) => n && !/^(Plains|Island|Swamp|Mountain|Forest)$/.test(n)))].sort();
    if (!names.length) return `${p.name} has no such cards`;
    if (!ctx.answer) return wait(ctx.controller, `${ctx.name}: choose a card name`, names.map((n) => ({ value: n, label: n })), 1, 1, { private: true });
    const name = picks(ctx)[0], got = all.filter((u) => game.card(game.objects.get(u).card)?.name === name).slice(0, most);
    for (const u of got) moveObject(game, game.objects.get(u), 'exile', { by: null, quiet: true });
    shuffleLibrary(game, pid);
    record(game, { type: 'searchedLibrary', pid: ctx.controller });
    return `${game.playerName(ctx.controller)} chose ${name}: ${got.length} exiled`;
  },
  // Princess Yue: "return this card to the battlefield tapped under your control. She's a land named Moon. She gains "{T}: Add {C}.""
  returnAsMoon(game, ctx) {
    const o = game.objects.get(ctx.event?.newUid ?? ctx.event?.uid);
    if (!o || o.zone !== 'graveyard') return null;
    const { obj } = moveObject(game, o, 'battlefield', { by: null, quiet: true, controller: ctx.controller });
    if (!obj) return null;
    obj.tapped = true;
    obj.copied = { card: null, token: structuredClone(MOON), face: 0 };
    return `${ctx.name} returned as a land named Moon`;
  },
  // Teferi's Protection (life: triggers.js; damage: statics.js playerShielded; turns.js drops it as your turn begins)
  timeOut(game, ctx) {
    const p = game.playerById(ctx.controller);
    if (!p) return null;
    p.timeOut = { life: p.life };
    const mine = field(game).filter((o) => o.controller === p.id && !o.attachedTo).map((o) => o.uid);
    EFFECTS.phaseOutUids(game, ctx, mine);
    return `${p.name}'s life total can't change and nothing can touch them until their next turn; their permanents phased out`;
  },
  // "you have no maximum hand size for the rest of the game"
  handForever(game, ctx) {
    const p = game.playerById(ctx.controller);
    if (!p) return null;
    (p.emblems ||= []).push({ static: [{ noMaxHandSize: true }], text: 'You have no maximum hand size.', name: ctx.name });
    return `${p.name} has no maximum hand size for the rest of the game`;
  },
  // "draw a card unless that player pays {X}, where X is this creature's power" (Esper Sentinel) { drawUnlessPaid: n }
  drawUnlessPaid(game, ctx, n) {
    const me = game.playerById(ctx.controller);
    const paid = me && payOrNot(game, ctx, n, `${me.name} draws a card`);
    if (!me || paid) return paid || null;
    drawCards(game, me.id, 1, { by: null, source: ctx });
    return `${me.name} drew a card`;
  },
  // Boiling Rock Rioter: "you may cast an Ally spell from among cards you own exiled with this creature": this turn, even in combat
  castExiledWith(game, ctx, { type }) {
    const fits = (game.zones.exile || []).filter((u) => { const o = game.objects.get(u); return o.exiledWith === ctx.source && o.owner === ctx.controller && new RegExp(`\\b${type}\\b`).test(printed(game, o)); });
    if (!fits.length) return null;
    if (!ctx.answer) return wait(ctx.controller, `${ctx.name}: cast which ${type} this turn? (you still pay for it)`, fits.map((u) => opt(game, u)), 0, 1);
    const o = game.objects.get(picks(ctx).find((u) => fits.includes(u)));
    if (!o) return null;
    o.playableBy = { pid: ctx.controller, turn: game.turn?.number, castOnly: true, flash: true };
    return `${game.playerName(ctx.controller)} may cast ${game.cardName(o)} this turn`;
  },
};
