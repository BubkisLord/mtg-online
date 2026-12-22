// Effects for the wordings in cards/drafter-decks.js and the hand-written cards that finish the ready-made decks
// (cards/scripts-decks2.js).
import { EFFECTS, who, objOf, dealDamage } from './effects.js';
import { moveObject, zoneList, searchOptions, shuffleLibrary, drawCards, newObject } from './zones.js';
import { rand } from './util.js';
import { characteristics, isCreature } from './layers.js';
import { checkIf } from './triggers.js';
import { manaValueOf } from './targets-filter.js';
import { putCounters } from './counters.js';

const picks = (ctx) => [].concat(ctx.answer ?? []);
const opt = (game, u) => ({ value: u, label: game.cardName(game.objects.get(u)), card: game.objects.get(u).card });
const later = (game, ctx, text, steps) => (game.delayed ||= []).push({ step: 'end', afterTurn: -1, controller: ctx.controller, card: game.objects.get(ctx.source)?.card ?? ctx.event?.card ?? null, do: steps, text });
const printedType = (game, o) => game.card(o.card)?.type || '';
const list = (names) => names.join(', ').replace(/, ([^,]+)$/, ' and $1');

export const DECK2_EFFECTS = {
  // "If …, it deals 3 damage instead": { markIf: condition } reads it once; the effects after it say ifMarked / ifNotMarked: 'instead'
  markIf(game, ctx, cond) {
    const r = game.objects.get(ctx.stackUid)?.resolving;
    if (r) (r.marks ||= {}).instead = checkIf(game, cond, ctx);
    return null;
  },
  // "Return an instant or sorcery card at random from your graveyard to your hand." { returnRandom: { n, type, anyOf } } (a search's words)
  returnRandom(game, ctx, spec) {
    const got = [];
    for (let i = 0; i < (spec.n ?? 1); i++) {
      const fits = searchOptions(game, ctx.controller, { ...spec, n: 99 }, 'graveyard').map((o) => o.value);
      if (!fits.length) break;
      const o = game.objects.get(fits[Math.floor(rand() * fits.length)]);
      got.push(game.cardName(o));
      moveObject(game, o, 'hand', { by: null, quiet: true });
    }
    const p = game.playerName(ctx.controller);
    return got.length ? `${p} returned ${list(got)} at random from their graveyard to their hand` : `${p} has no such card in their graveyard`;
  },
  // "Remove up to three counters from target creature." { removeCountersFrom: { n, kind?, upTo? } }: which, when there's a choice
  removeCountersFrom(game, ctx, { n = 1, kind = null, upTo = false }, eff) {
    const t = who(game, ctx, eff.to || 'target')[0], p = game.playerById(t); // "… or opponent" (Price of Betrayal): a player's counters
    const o = p || objOf(game, t);
    if (!o || (!p && o.zone !== 'battlefield')) return null;
    const name = p ? p.name : game.cardName(o);
    const have = Object.entries(o.counters || {}).filter(([k, c]) => c > 0 && (!kind || k === kind)).flatMap(([k, c]) => Array.from({ length: c }, (_, i) => `${k}#${i}`));
    if (!have.length) return `${name} has no ${kind ? `${kind} ` : ''}counters`;
    let picks = have.slice(0, n);
    if (upTo || (have.length > n && new Set(have.map((k) => k.split('#')[0])).size > 1)) {
      if (!ctx.answer) return { wait: { pid: ctx.controller, kind: 'resolve', private: false, prompt: `${ctx.name}: remove which counters from ${name}?${upTo ? ` (up to ${n})` : ''}`, options: have.map((v) => ({ value: v, label: `${v.split('#')[0]} counter` })), min: upTo ? 0 : Math.min(n, have.length), max: Math.min(n, have.length) } };
      picks = [...new Set([].concat(ctx.answer))].filter((v) => have.includes(v)).slice(0, n);
    }
    for (const v of picks) { const k = v.split('#')[0]; o.counters[k] -= 1; if (!o.counters[k]) delete o.counters[k]; }
    return picks.length ? `removed ${picks.length === 1 ? `a ${picks[0].split('#')[0]} counter` : `${picks.length} counters`} from ${name}` : 'removed no counters';
  },

  // Snapcaster Mage: the card has flashback for its mana cost this turn (mana.js altCostsFor)
  gainFlashback(game, ctx, _v, eff) {
    const o = objOf(game, who(game, ctx, eff.to || 'target')[0]);
    if (!o || o.zone !== 'graveyard') return null;
    o.flashbackGiven = game.turn?.number ?? 0;
    return `${game.cardName(o)} has flashback until end of turn`;
  },
  // Quandrix Command: "Target player shuffles up to three target cards from their graveyard into their library." (one graveyard: the first card's)
  yardToLibrary(game, ctx) {
    const cards = ctx.targets.map((t) => objOf(game, t)).filter((o) => o?.zone === 'graveyard'), owner = cards[0]?.owner;
    const mine = cards.filter((o) => o.owner === owner), names = mine.map((o) => game.cardName(o));
    if (!mine.length) return null;
    for (const o of mine) moveObject(game, o, 'library', { by: null, quiet: true });
    shuffleLibrary(game, owner);
    return `${game.playerName(owner)} shuffled ${list(names)} into their library`;
  },
  // Bolg: damage equal to the sacrificed creature's power, then amass the excess
  hitThenAmass(game, ctx, { type }) {
    const t = objOf(game, ctx.targets.find((x) => x != null)), src = game.objects.get(ctx.source);
    const n = (game.objects.get(ctx.stackUid)?.sacrificed || []).reduce((k, x) => k + (x.power || 0), 0);
    if (!t || t.zone !== 'battlefield' || !isCreature(game, t) || n <= 0) return null;
    const left = Math.max(0, (characteristics(game, t).toughness || 0) - (t.damage || 0));
    const said = dealDamage(game, src?.zone === 'battlefield' ? src : null, t.uid, n, ctx);
    const excess = said && !/prevented/.test(said) ? Math.max(0, n - left) : 0;
    return [said, excess && EFFECTS.amass(game, ctx, { type, n: excess })].filter(Boolean).join('; ') || null;
  },
  // Dáin Ironfoot: the Axe just made goes on the target
  attachCreated(game, ctx) {
    const axe = game.objects.get(game.objects.get(ctx.stackUid)?.created), t = objOf(game, ctx.targets.find((x) => x != null));
    if (!axe || axe.zone !== 'battlefield' || !t || t.zone !== 'battlefield' || !isCreature(game, t)) return null;
    axe.attachedTo = t.uid;
    return `${game.cardName(axe)} is attached to ${game.cardName(t)}`;
  },
  // Thorin: any number of your Equipment onto the target; `mark` when any moved
  armWithAny(game, ctx, _v, eff) {
    const t = objOf(game, who(game, ctx, eff.to)[0]);
    if (!t || t.zone !== 'battlefield') return null;
    const eqs = game.zones.battlefield.filter((u) => { const o = game.objects.get(u); return o.controller === ctx.controller && o.attachedTo !== t.uid && /\bEquipment\b/.test(characteristics(game, o).type); });
    if (!eqs.length) return null;
    if (!ctx.answer) return { wait: { pid: ctx.controller, kind: 'resolve', private: false, prompt: `${ctx.name}: attach which Equipment to ${game.cardName(t)}?`, options: eqs.map((u) => opt(game, u)), min: 0, max: eqs.length } };
    const got = picks(ctx).filter((u) => eqs.includes(u));
    for (const u of got) game.objects.get(u).attachedTo = t.uid;
    const r = got.length && eff.mark && game.objects.get(ctx.stackUid)?.resolving;
    if (r) (r.marks ||= {})[eff.mark] = true;
    return got.length ? `${list(got.map((u) => game.cardName(game.objects.get(u))))} attached to ${game.cardName(t)}` : 'attached nothing';
  },
  // Arni Brokenbrow: "Arni's base power becomes 1 plus the greatest power among other creatures you control until end of turn"
  basePowerOverOthers(game, ctx, plus) {
    const o = game.objects.get(ctx.source);
    if (!o || o.zone !== 'battlefield') return null;
    const best = Math.max(0, ...game.zones.battlefield.map((u) => game.objects.get(u)).filter((x) => x.uid !== o.uid && x.controller === ctx.controller && isCreature(game, x)).map((x) => characteristics(game, x).power || 0));
    const base = o.temp?.pt?.[1] ?? (Number(game.card(o.card)?.pt?.[1]) || 0);
    o.temp.pt = [best + plus, base];
    return `${game.cardName(o)}'s base power is ${best + plus} until end of turn`;
  },
  // Gelatinous Cube: a creature card of that mana value it exiled goes to its owner's graveyard
  dissolve(game, ctx, x) {
    const fits = [...game.objects.values()].filter((o) => o.zone === 'exile' && o.exiledUntil === ctx.source && /\bCreature\b/.test(printedType(game, o)) && manaValueOf(game, o) === x).map((o) => o.uid);
    if (!fits.length) return `no creature card with mana value ${x} is exiled with it`;
    if (fits.length > 1 && !ctx.answer) return { wait: { pid: ctx.controller, kind: 'resolve', private: false, prompt: `${ctx.name}: put which card into its owner's graveyard?`, options: fits.map((u) => opt(game, u)), min: 1, max: 1 } };
    const o = game.objects.get(picks(ctx).find((u) => fits.includes(u)) || fits[0]);
    delete o.exiledUntil;
    moveObject(game, o, 'graveyard', { by: null, quiet: true });
    return `${game.cardName(o)} went to its owner's graveyard`;
  },
  // Blue Dragon: -3/-0, -2/-0 and -1/-0 on its targets in order, until your next turn
  shrinkInOrder(game, ctx, by) {
    return ctx.targets.map((t, i) => (t == null || !by[i] ? null : EFFECTS.untilYourTurn(game, { ...ctx, targets: [t] }, { pump: [-by[i], 0] }, { to: 'target' }))).filter(Boolean).join(', ') || null;
  },
  // "an opponent draws a card" (Baleful Mastery): you pick which
  anOpponentDraws(game, ctx, n) {
    const opps = game.players.filter((p) => !p.lost && p.id !== ctx.controller);
    if (!opps.length) return null;
    if (opps.length > 1 && !ctx.answer) return { wait: { pid: ctx.controller, kind: 'resolve', private: false, prompt: `${ctx.name}: which opponent draws ${n === 1 ? 'a card' : `${n} cards`}?`, options: opps.map((p) => ({ value: p.id, label: p.name })), min: 1, max: 1 } };
    const p = opps.find((x) => picks(ctx).includes(x.id)) || opps[0];
    drawCards(game, p.id, n, { by: null, source: ctx });
    return `${p.name} drew ${n === 1 ? 'a card' : `${n} cards`}`;
  },
  // "for each opponent, you create a … token unless that player sacrifices a creature of their choice" (Acererak)
  tokenUnlessSacrifice(game, ctx, spec) {
    const r = game.objects.get(ctx.stackUid)?.resolving || {}, st = r.unlessSac ||= { i: 0, said: [], pids: game.players.filter((p) => !p.lost && p.id !== ctx.controller).map((p) => p.id) };
    let answer = ctx.answer;
    for (; st.i < st.pids.length; st.i++) {
      const pid = st.pids[st.i], mine = game.zones.battlefield.filter((u) => { const o = game.objects.get(u); return o.controller === pid && isCreature(game, o); });
      if (mine.length && !answer) return { wait: { pid, kind: 'resolve', private: false, prompt: `${ctx.name}: sacrifice a ${spec.label}, or ${game.playerName(ctx.controller)} creates a ${spec.token.name} (choose none)`, options: mine.map((u) => opt(game, u)), min: 0, max: 1 } };
      const u = [].concat(answer ?? []).find((x) => mine.includes(x));
      answer = null;
      if (u) { st.said.push(`${game.playerName(pid)} sacrificed ${game.cardName(game.objects.get(u))}`); moveObject(game, game.objects.get(u), 'graveyard', { by: pid, quiet: true, sacrifice: true }); } else st.said.push(EFFECTS.createToken(game, ctx, spec.token, {}));
    }
    delete r.unlessSac;
    return st.said.filter(Boolean).join('; ') || null;
  },
  // Ochre Jelly: at the next end step, a token copy of it with half the counters it died with
  splitLater(game, ctx) {
    const ev = ctx.event, n = Math.floor((ev?.counters?.['+1/+1'] || 0) / 2), card = game.card(ev?.card);
    if (!card) return null;
    later(game, ctx, `${card.name}: create a token copy of it`, [{ tokenOfCard: { card: ev.card, counters: n } }]);
    return `a copy with ${n} +1/+1 counter${n === 1 ? '' : 's'} is created at the next end step`;
  },
  tokenOfCard(game, ctx, { card: id, counters = 0 }) {
    const card = game.card(id), p = game.playerById(ctx.controller);
    if (!card || !p || p.lost) return null;
    const o = newObject(game, { card: id, owner: p.id, controller: p.id, zone: 'battlefield', token: { name: card.name, pt: null, colors: [...(card.colors || [])], types: `Token ${card.type}`, text: card.text || '', keywords: [...(card.keywords || [])] } });
    game.zones.battlefield.push(o.uid);
    o.summoningSick = true; o.enteredTurn = game.turn?.number ?? 0;
    if (counters) putCounters(game, o, '+1/+1', counters, p.id);
    (game.trig ||= []).push({ type: 'move', from: null, to: 'battlefield', oldUid: null, newUid: o.uid, card: id, face: 0, controller: p.id, owner: p.id, token: true, creature: /\bCreature\b/.test(card.type), land: /\bLand\b/.test(card.type), keywords: [], counters: {} });
    return `${p.name} created a token that is a copy of ${card.name}`;
  },
  // Drana, the Last Bloodchief: the defending player picks a nonlegendary creature card in your graveyard; it returns with the extras
  defenderPicksReturn(game, ctx, { counters = 0, addType = null }) {
    const fits = zoneList(game, 'graveyard', ctx.controller).filter((u) => { const t = printedType(game, game.objects.get(u)); return /\bCreature\b/.test(t) && !/\bLegendary\b/.test(t); });
    const d = who(game, ctx, 'defendingPlayer')[0];
    if (!fits.length || !d) return `${game.playerName(ctx.controller)} has no nonlegendary creature card in their graveyard`;
    if (fits.length > 1 && !ctx.answer) return { wait: { pid: d, kind: 'resolve', private: false, prompt: `${ctx.name}: choose the creature card ${game.playerName(ctx.controller)} returns to the battlefield`, options: fits.map((u) => opt(game, u)), min: 1, max: 1 } };
    const o = game.objects.get(picks(ctx).find((u) => fits.includes(u)) || fits[0]);
    const { obj } = moveObject(game, o, 'battlefield', { by: null, quiet: true, controller: ctx.controller });
    if (obj && addType) obj.addTypes = [...(obj.addTypes || []), addType];
    if (obj && counters) putCounters(game, obj, '+1/+1', counters, ctx.controller);
    return `${game.cardName(o)} returned to the battlefield`;
  },
  // Asmodeus: "Return all cards exiled with ~ to their owner's hand and you lose that much life."
  takeBackExiled(game, ctx) {
    const cards = [...game.objects.values()].filter((o) => o.zone === 'exile' && o.exiledWith === ctx.source), p = game.playerById(ctx.controller);
    if (!cards.length || !p) return 'no cards are exiled with it';
    for (const o of cards) moveObject(game, o, 'hand', { by: null, quiet: true });
    p.life -= cards.length; p.lostLifeThisTurn = true;
    return `${cards.length} exiled card${cards.length === 1 ? '' : 's'} returned to hand, and ${p.name} lost ${cards.length} life`;
  },
  // Froghemoth: up to N cards out of the damaged player's graveyard; counters for creature cards, life for the rest
  eatGraveyard(game, ctx, n) {
    const pid = who(game, ctx, 'eventPlayer')[0], yard = pid ? [...zoneList(game, 'graveyard', pid)] : [];
    if (!yard.length || !(n > 0)) return null;
    if (!ctx.answer) return { wait: { pid: ctx.controller, kind: 'resolve', private: false, prompt: `${ctx.name}: exile up to ${n} card${n === 1 ? '' : 's'} from ${game.playerName(pid)}'s graveyard`, options: yard.map((u) => opt(game, u)), min: 0, max: Math.min(n, yard.length) } };
    const got = picks(ctx).filter((u) => yard.includes(u)).slice(0, n).map((u) => game.objects.get(u));
    const creatures = got.filter((o) => /\bCreature\b/.test(printedType(game, o))).length, me = game.objects.get(ctx.source);
    const names = got.map((o) => game.cardName(o));
    for (const o of got) moveObject(game, o, 'exile', { by: null, quiet: true });
    if (creatures && me?.zone === 'battlefield') putCounters(game, me, '+1/+1', creatures, ctx.controller);
    const life = got.length > creatures ? EFFECTS.gainLife(game, ctx, got.length - creatures, {}) : null;
    return [names.length ? `exiled ${list(names)}` : 'exiled nothing', life].filter(Boolean).join('; ');
  },
  // Inferno of the Star Mounts: "When its power becomes 20 this way, it deals 20 damage to any target."
  blastAt(game, ctx, n) {
    const o = game.objects.get(ctx.source);
    if (!o || o.zone !== 'battlefield' || characteristics(game, o).power !== n) return null;
    const opts = [...game.players.filter((p) => !p.lost).map((p) => ({ value: p.id, label: p.name })), ...game.zones.battlefield.filter((u) => /\b(Creature|Planeswalker|Battle)\b/.test(characteristics(game, game.objects.get(u)).type)).map((u) => opt(game, u))];
    if (!ctx.answer) return { wait: { pid: ctx.controller, kind: 'resolve', private: false, prompt: `${ctx.name}: ${n} damage to any target`, options: opts, min: 1, max: 1 } };
    const t = opts.find((x) => picks(ctx).includes(x.value));
    return t ? dealDamage(game, o, t.value, n, ctx) : null;
  },
  // Elite Spellbinder: a nonland card from that hand, exiled; its owner may play it for {N} more (mana.js reduced)
  taxFromHand(game, ctx, more) {
    const pid = ctx.targets.find((t) => game.playerById(t));
    if (!pid) return null;
    const hand = [...zoneList(game, 'hand', pid)], me = game.playerName(ctx.controller), them = game.playerName(pid);
    const fits = hand.filter((u) => !/\bLand\b/.test(printedType(game, game.objects.get(u))));
    if (!ctx.answer) {
      EFFECTS.lookAtHand(game, ctx, true, { to: 'target' });
      if (!fits.length) return `${me} looked at ${them}'s hand`;
      return { wait: { pid: ctx.controller, kind: 'resolve', private: true, prompt: `${ctx.name}: exile a nonland card from ${them}'s hand? (or choose none)`, options: fits.map((u) => opt(game, u)), min: 0, max: 1 } };
    }
    const u = picks(ctx).find((x) => fits.includes(x));
    if (!u) return `${me} looked at ${them}'s hand`;
    const name = game.cardName(game.objects.get(u)), { obj } = moveObject(game, game.objects.get(u), 'exile', { by: null, quiet: true });
    if (obj) obj.playableBy = { pid, turn: game.turn?.number, whileExiled: true, more };
    return `${name} was exiled; ${them} may play it for {${more}} more`;
  },
  // Orcus: creature cards with total mana value N or less, back with haste
  returnWithinMv(game, ctx, n) {
    const fits = zoneList(game, 'graveyard', ctx.controller).filter((u) => { const o = game.objects.get(u); return /\bCreature\b/.test(printedType(game, o)) && manaValueOf(game, o) <= n; });
    if (!fits.length || !(n > 0)) return 'nothing could be returned';
    if (!ctx.answer) return { wait: { pid: ctx.controller, kind: 'resolve', private: false, prompt: `${ctx.name}: return up to ${n} creature card${n === 1 ? '' : 's'} with total mana value ${n} or less`, options: fits.map((u) => ({ ...opt(game, u), label: `${game.cardName(game.objects.get(u))} (${manaValueOf(game, game.objects.get(u))})` })), min: 0, max: Math.min(n, fits.length) } };
    let left = n; const names = [];
    for (const u of picks(ctx).filter((x) => fits.includes(x)).slice(0, n)) { // in the order picked, while they fit
      const o = game.objects.get(u), mv = manaValueOf(game, o);
      if (mv > left) continue;
      left -= mv; names.push(game.cardName(o));
      const { obj } = moveObject(game, o, 'battlefield', { by: null, quiet: true, controller: ctx.controller });
      if (obj) obj.temp.keywords = [...(obj.temp.keywords || []), 'haste'];
    }
    return names.length ? `returned ${list(names)} with haste` : 'returned nothing';
  },
  // Dragon's Fire: 3 damage, or the power of your strongest Dragon, on the battlefield or shown from your hand
  dragonFire(game, ctx, base) {
    const isDragon = (o, line) => /\bDragon\b/.test(line) || (game.card(o.card)?.keywords || []).some((k) => /^changeling$/i.test(k));
    let best = { n: base, text: null };
    for (const u of game.zones.battlefield) { const o = game.objects.get(u), c = characteristics(game, o); if (o.controller === ctx.controller && isDragon(o, c.type) && c.power > best.n) best = { n: c.power, text: `${game.cardName(o)}'s power` }; }
    for (const u of zoneList(game, 'hand', ctx.controller)) { const o = game.objects.get(u), n = Number(game.card(o.card)?.pt?.[0]) || 0; if (isDragon(o, printedType(game, o)) && n > best.n) best = { n, text: `${game.playerName(ctx.controller)} revealed ${game.cardName(o)}` }; }
    return [best.text, EFFECTS.damage(game, ctx, best.n, { to: 'target' })].filter(Boolean).join(': ') || null;
  },
  // Ib Halfheart: the blocked Goblin is sacrificed and deals N to each creature blocking it
  blowUpBlocked(game, ctx, n) {
    const o = game.objects.get(ctx.event?.subject);
    if (!o || o.zone !== 'battlefield' || o.controller !== ctx.controller) return null;
    const by = game.zones.battlefield.filter((u) => [].concat(game.objects.get(u).blocking ?? []).includes(o.uid)), name = game.cardName(o);
    const said = by.map((u) => dealDamage(game, o, u, n, { ...ctx, controller: o.controller })).filter(Boolean);
    moveObject(game, o, 'graveyard', { by: ctx.controller, quiet: true, sacrifice: true });
    return [`${name} was sacrificed`, ...said].join('; ');
  },
  // Turntimber Symbiosis: a creature card from the top N onto the battlefield, with counters when it's small
  digCreature(game, ctx, { n, small, counters }) {
    const top = zoneList(game, 'library', ctx.controller).slice(0, n), fits = top.filter((u) => /\bCreature\b/.test(printedType(game, game.objects.get(u))));
    if (!top.length) return null;
    if (!ctx.answer && fits.length) return { wait: { pid: ctx.controller, kind: 'resolve', private: true, prompt: `${ctx.name}: put a creature card onto the battlefield? (from the top ${top.length}: ${top.map((u) => game.cardName(game.objects.get(u))).join(', ')})`, options: fits.map((u) => opt(game, u)), min: 0, max: Math.min(1, fits.length) } };
    const u = picks(ctx).find((x) => fits.includes(x));
    let said = 'took nothing';
    if (u) {
      const o = game.objects.get(u), little = manaValueOf(game, o) <= small;
      const { obj } = moveObject(game, o, 'battlefield', { by: null, quiet: true, controller: ctx.controller });
      if (obj && little) putCounters(game, obj, '+1/+1', counters, ctx.controller);
      said = `${game.cardName(o)} entered the battlefield${little ? ` with ${counters} +1/+1 counters` : ''}`;
    }
    const rest = top.filter((x) => x !== u);
    for (let i = rest.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [rest[i], rest[j]] = [rest[j], rest[i]]; }
    const lib = zoneList(game, 'library', ctx.controller);
    for (const x of rest) { lib.splice(lib.indexOf(x), 1); lib.push(x); }
    return said;
  },
};
