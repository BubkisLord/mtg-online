// More of what the newest precons' cards need (cards/scripts-loaded2.js): counters, Elementals, spacecraft, Angels, Dragons, Dinosaurs and Zombies.
import { moveObject, zoneList, drawCards, millCards } from './zones.js';
import { characteristics, isCreature } from './layers.js';
import { matches, manaValueOf } from './targets-filter.js';
import { record, checkIf } from './triggers.js';
import { putCounters } from './counters.js';
import { rand } from './util.js';
import { cardToken } from './effects-lanec.js';
import { EFFECTS } from './effects.js';
import { goneCard } from './effects-loaded.js';
import { at, field, typeOf, opt, names, inTurnOrder, foes, mark, those, power, zone, later, flow, entered, YES } from './loaded-kit.js';

const said = (parts) => parts.filter(Boolean).join('; ') || null;
const isA = (game, o, t) => t.split(' ').every((w) => new RegExp(`\\b${w}\\b`).test(typeOf(game, o)));
const toBottom = (game, objs) => { for (const o of [...objs].sort(() => rand() - 0.5)) moveObject(game, o, 'library', { by: null, quiet: true, index: -1 }); };
// Put this card back onto the battlefield, with counters
const enters = (game, o, pid, { tapped, counters, haste, attacking } = {}) => {
  const { obj } = o ? moveObject(game, o, 'battlefield', { by: null, quiet: true, controller: pid }) : {};
  if (!obj || obj.zone !== 'battlefield') return null;
  if (tapped) obj.tapped = true;
  if (attacking) { obj.tapped = true; obj.attacking = attacking; }
  for (const [k, n] of Object.entries(counters || {})) putCounters(game, obj, k, n, pid);
  if (haste) obj.temp = { ...obj.temp, keywords: [...(obj.temp?.keywords || []), 'haste'] };
  return obj;
};
export { enters, isA, toBottom, said };

export function loaded2Effects() { return {
  // ---- Blight Curse ----
  // "You lose 2 life and draw two cards, then clash with an opponent. If you win, repeat this process." (Hoarder's Greed)
  hoarder(game, ctx) {
    return flow(game, ctx, 'hoarder', (ask, once) => {
      const pid = ctx.controller, out = [];
      for (let i = 0; i < 30; i++) {
        out.push(once(`draw${i}`, () => said([EFFECTS.loseLife(game, ctx, 2, { to: 'you' }), EFFECTS.draw(game, ctx, 2, {})])));
        const [foe] = ask(`foe${i}`, pid, 'clash with which opponent?', foes(game, pid).map((p) => ({ value: p.id, label: p.name })));
        if (!foe) break;
        const won = once(`clash${i}`, () => {
          const tops = [pid, foe].map((q) => game.objects.get(zoneList(game, 'library', q)[0]));
          game.emit('reveal', { pid, text: `${ctx.name}: ${[pid, foe].map((q, k) => `${game.playerName(q)} reveals ${tops[k] ? `${game.cardName(tops[k])} (${manaValueOf(game, tops[k])})` : 'nothing'}`).join(', ')}.` }, { by: null, manual: false });
          return { won: !!tops[0] && manaValueOf(game, tops[0]) > (tops[1] ? manaValueOf(game, tops[1]) : -1), tops: tops.map((o) => o?.uid || null) };
        });
        for (const [k, q] of [pid, foe].entries()) {
          const o = won.tops[k] && game.objects.get(won.tops[k]);
          if (o?.zone === 'library' && ask(`keep${i}${k}`, q, `put ${game.cardName(o)} on the bottom of your library?`, [{ value: 'top', label: 'Leave it on top', primary: true }, { value: 'bottom', label: 'Put it on the bottom' }])[0] === 'bottom') once(`put${i}${k}`, () => { moveObject(game, o, 'library', { by: null, quiet: true, index: -1 }); return true; });
        }
        if (won.won) once(`told${i}`, () => { record(game, { type: 'clashWon', pid }); return true; }); // Marvo
        out.push(won.won ? 'won the clash' : "didn't win the clash");
        if (!won.won || game.playerById(pid).lost) break;
      }
      return said(out);
    });
  },
  // "one counter on target creature, two on another, three on a third" (Incremental Blight)
  incrementalBlight(game, ctx) { return said((ctx.targets || []).map((u, i) => { const o = at(game, u); return o && `${putCounters(game, o, '-1/-1', i + 1, ctx.controller)} -1/-1 on ${game.cardName(o)}`; })); },

  // ---- Dance of the Elements ----
  // Ashling: a copy of the sacrificed Elemental with haste; at your next end step sacrifice it unless you pay
  ashlingCopy(game, ctx) {
    const o = ctx.event?.card && cardToken(game, ctx.controller, ctx.event.card);
    if (!o) return null;
    o.temp = { ...o.temp, keywords: ['haste'] };
    later(game, ctx, 'end', [{ payOrSacrifice: { uid: o.uid, cost: '{W}{U}{B}{R}{G}' } }], `sacrifice ${game.cardName(o)} unless you pay {W}{U}{B}{R}{G}`, { turnOf: ctx.controller });
    return `${game.playerName(ctx.controller)} created a copy of ${game.cardName(o)} with haste`;
  },
  payOrSacrifice(game, ctx, { uid, cost }) {
    const o = at(game, uid);
    if (!o) return null;
    const p = EFFECTS.mayPay(game, { ...ctx, name: `Keep ${game.cardName(o)}` }, cost, {});
    if (p?.wait || / paid /.test(p || '')) return p;
    return EFFECTS.sacrificeUid(game, ctx, uid, {});
  },
  // Haunting Voyage: a creature type, then up to two creature cards of it (all of them, foretold)
  hauntingVoyage(game, ctx) {
    return flow(game, ctx, 'voyage', (ask) => {
      const pid = ctx.controller, cards = zone(game, 'graveyard', pid).filter((o) => isA(game, o, 'Creature')), n = new Map();
      for (const o of cards) for (const t of (typeOf(game, o).split(/\s+—\s+/)[1] || '').split(' ')) if (t) n.set(t, (n.get(t) || 0) + 1);
      const [t] = ask('type', pid, 'choose a creature type', [...n].sort((a, b) => b[1] - a[1]).map(([v, k]) => ({ value: v, label: `${v} (${k})` })));
      if (!t) return 'no creature cards to return';
      const can = cards.filter((o) => matches(game, `card.creature.${t}`, o, {})), all = checkIf(game, { foretold: true }, ctx);
      const got = all ? can.map((o) => o.uid) : ask('which', pid, `return up to two ${t} creature cards`, can.map((o) => opt(game, o.uid)), 0, 2);
      const back = got.map((u) => enters(game, game.objects.get(u), pid)).filter(Boolean);
      return back.length ? `returned ${names(game, back)}` : null;
    });
  },
  // Reveal the top cards, one of the kind onto the battlefield (or hand), the rest elsewhere: { n, type, to, tapped, rest: 'graveyard'|'bottom', may, most }
  revealTopPut(game, ctx, v, eff) {
    return flow(game, ctx, 'topPut', (ask, once) => {
      const pid = ctx.controller, top = once('top', () => zoneList(game, 'library', pid).slice(0, v.n)).map((u) => game.objects.get(u)).filter(Boolean);
      if (!top.length) return null;
      once('say', () => { if (!v.look) game.emit('reveal', { pid, text: `${game.playerName(pid)} revealed ${names(game, top)} (${ctx.name}).` }, { by: null, manual: false }); return true; });
      const can = top.filter((o) => (!v.type || v.type.split('|').some((t) => isA(game, o, t))) && (v.mvLe == null || manaValueOf(game, o) <= v.mvLe));
      const got = ask('pick', pid, `put ${v.most > 1 ? `up to ${v.most} cards` : 'a card'} ${v.to === 'hand' ? 'into your hand' : 'onto the battlefield'}${v.may || v.most > 1 ? ' (or choose none)' : ''}`, can.map((o) => opt(game, o.uid)), v.may || v.most > 1 ? 0 : 1, v.most || 1, !!v.look);
      const out = got.map((u) => { const o = game.objects.get(u), n = game.cardName(o); if (v.to === 'hand') moveObject(game, o, 'hand', { by: null, quiet: true }); else enters(game, o, pid, { tapped: v.tapped, counters: v.counters }); return n; });
      if (got.length) mark(game, ctx, eff);
      const rest = top.filter((o) => !got.includes(o.uid) && o.zone === 'library');
      if (v.rest === 'graveyard') for (const o of rest) moveObject(game, o, 'graveyard', { by: null, quiet: true }); else toBottom(game, rest);
      return out.length ? `${game.playerName(pid)} put ${out.join(', ')} ${v.to === 'hand' ? 'into their hand' : 'onto the battlefield'}` : null;
    });
  },
  // "When this creature dies, you may exile it. If you do, …": exiles it, marked
  exileDied(game, ctx, _v, eff) {
    const o = goneCard(game, ctx, ['graveyard']);
    if (!o) return null;
    moveObject(game, o, 'exile', { by: null, quiet: true });
    mark(game, ctx, eff);
    return `${game.cardName(o)} was exiled`;
  },
  // "Each player who controls a creature with power 4 or greater draws a card."
  drawEachWith(game, ctx, filter) { return said(inTurnOrder(game, ctx.controller).filter((p) => field(game).some((o) => o.controller === p.id && matches(game, filter, o, { controller: p.id }))).map((p) => { drawCards(game, p.id, 1, { by: null, source: ctx }); return `${p.name} drew a card`; })); },
  // Slithermuse: "choose an opponent. If that player has more cards in hand than you, draw cards equal to the difference."
  slithermuse(game, ctx) {
    return flow(game, ctx, 'muse', (ask) => {
      const size = (pid) => zoneList(game, 'hand', pid).length, pid = ctx.controller;
      const [foe] = ask('foe', pid, 'choose an opponent: you draw as many cards as they have more in hand', foes(game, pid).map((p) => ({ value: p.id, label: `${p.name} (${size(p.id)} cards in hand)` })));
      const n = foe ? size(foe) - size(pid) : 0;
      return n > 0 ? EFFECTS.draw(game, ctx, n, {}) : 'no more cards in hand than you';
    });
  },
  // Cream of the Crop: "look at the top X cards …, put one of those cards on top and the rest on the bottom in any order"
  creamCrop(game, ctx) {
    return flow(game, ctx, 'cream', (ask) => {
      const pid = ctx.controller, c = at(game, ctx.event?.subject ?? ctx.event?.uid), n = c ? power(game, c) : 0, top = zoneList(game, 'library', pid).slice(0, n);
      if (n < 2 || top.length < 2) return null;
      const [u] = ask('keep', pid, `look at the top ${top.length} cards: one stays on top, the rest go to the bottom (choose none to leave them)`, top.map((x) => opt(game, x)), 0, 1, true);
      if (!u) return null;
      for (const x of top) if (x !== u) moveObject(game, game.objects.get(x), 'library', { by: null, quiet: true, index: -1 });
      return `${game.playerName(pid)} kept a card on top and put ${top.length - 1} on the bottom`;
    });
  },
  // "You may play target Elemental card from your graveyard without paying its mana cost." (Horde of Notions)
  playYardFree(game, ctx) {
    const o = game.objects.get(ctx.targets?.[0]);
    if (o?.zone !== 'graveyard') return null;
    if (/\bLand\b/.test(typeOf(game, o))) { const b = enters(game, o, ctx.controller); return b && `${game.cardName(b)} entered the battlefield`; }
    return EFFECTS.castFromHandFree(game, ctx, { fromTarget: true });
  },
  // "put an Elemental creature card from your hand onto the battlefield. That creature gains haste until end of turn. Sacrifice it at the beginning of the next end step." { type, sac?, attacking?, bounce? }
  sneakType(game, ctx, v) {
    return flow(game, ctx, 'sneak', (ask) => {
      const pid = ctx.controller, can = zone(game, 'hand', pid).filter((o) => matches(game, `card.creature${v.type ? `.${v.type}` : ''}`, { ...o, zone: 'graveyard' }, { controller: pid }));
      const [u] = ask('card', pid, `put ${v.label} from your hand onto the battlefield? (or choose none)`, can.map((o) => opt(game, o.uid)), 0, 1, true);
      const o = u && enters(game, game.objects.get(u), pid, { haste: !v.attacking, tapped: v.tapped, attacking: v.attacking && (at(game, ctx.source)?.attacking || ctx.event?.player || foes(game, pid)[0]?.id) });
      if (!o) return null;
      if (v.sac) later(game, ctx, 'end', [{ sacrificeUid: o.uid }], `sacrifice ${game.cardName(o)}`);
      return `${game.cardName(o)} entered${v.attacking ? ' tapped and attacking' : ''}`;
    });
  },
  // Risen Reef: "look at the top card. If it's a land card, you may put it onto the battlefield tapped. If you don't, put it into your hand."
  risenReef(game, ctx) {
    return flow(game, ctx, 'reef', (ask) => {
      const pid = ctx.controller, o = game.objects.get(zoneList(game, 'library', pid)[0]);
      if (!o) return null;
      if (/\bLand\b/.test(typeOf(game, o)) && ask('land', pid, `put ${game.cardName(o)} onto the battlefield tapped?`, [{ value: 'yes', label: 'Onto the battlefield tapped', primary: true }, { value: 'no', label: 'Into your hand' }], 1, 1, true)[0] === 'yes') { const b = enters(game, o, pid, { tapped: true }); return b && `${game.cardName(b)} entered tapped`; }
      moveObject(game, o, 'hand', { by: null, quiet: true });
      return `${game.playerName(pid)} put the top card into their hand`;
    });
  },

  // ---- Pirates, spacecraft ----
  // This card back from the graveyard, with counters: { counters, haste }
  selfBack(game, ctx, v) { const o = game.objects.get(ctx.source), b = o?.zone === 'graveyard' ? enters(game, o, o.owner, v) : null; return b && `${game.cardName(b)} returned to the battlefield`; },
  // Captain Howler: "Whenever that creature deals combat damage to a player this turn, you draw a card."
  drawWhenHits(game, ctx) { const o = at(game, ctx.targets?.[0]); if (!o) return null; o.temp.triggers = [...(o.temp.triggers || []), { on: 'combatDamagePlayer', text: `Whenever this creature deals combat damage to a player this turn, ${game.playerName(ctx.controller)} draws a card.`, do: [{ draw: 1, to: `pids:${ctx.controller}` }] }]; return null; },
  sacTargetsAtEnd(game, ctx) { const objs = (ctx.targets || []).map((u) => at(game, u)).filter(Boolean); if (objs.length) later(game, ctx, 'end', objs.map((o) => ({ sacrificeUid: o.uid })), `sacrifice ${names(game, objs)}`); return null; },
  // Moxite Refinery: X counters off an artifact or creature of yours, X counters of `kind` onto the target
  moxite(game, ctx, kind) {
    return flow(game, ctx, 'moxite', (ask) => {
      const pid = ctx.controller, t = at(game, ctx.targets?.[0]), can = those(game, 'permanent.you.withCounter', ctx).filter((o) => /\b(Artifact|Creature)\b/.test(characteristics(game, o).type));
      const [u] = ask('from', pid, 'remove counters from which artifact or creature?', can.map((o) => opt(game, o.uid)));
      const o = at(game, u);
      if (!o || !t) return null;
      const all = Object.entries(o.counters).flatMap(([k, n]) => Array.from({ length: Math.min(n, 20) }, (_, i) => ({ value: `${k}|${i}`, label: `${k}${n > 1 ? ` (${i + 1})` : ''}` })));
      const got = ask('which', pid, `remove which counters from ${game.cardName(o)}?`, all, 1, 99);
      for (const v of got) { const k = v.split('|')[0]; o.counters[k] -= 1; if (!o.counters[k]) delete o.counters[k]; }
      return `moved ${got.length}: ${putCounters(game, t, kind, got.length, pid)} ${kind} on ${game.cardName(t)}`;
    });
  },
  nextSunburst(game, ctx) { game.playerById(ctx.controller).nextSunburst = game.turn?.number; return `the next artifact spell ${game.playerName(ctx.controller)} casts this turn gains sunburst`; },
  // Eumidian Wastewaker: "you and defending player each discard a card or sacrifice a permanent. You draw a card for each land card put into a graveyard this way."
  wastewaker(game, ctx) {
    return flow(game, ctx, 'waste', (ask) => {
      const d = ctx.event?.defender ?? ctx.event?.player, out = [], picks = [];
      for (const pid of [ctx.controller, game.playerById(d) ? d : game.objects.get(d)?.controller].filter((x, i, l) => x && l.indexOf(x) === i)) {
        const can = [...zone(game, 'hand', pid).map((o) => ({ ...opt(game, o.uid), label: `Discard ${game.cardName(o)}` })), ...field(game).filter((o) => o.controller === pid).map((o) => ({ ...opt(game, o.uid), label: `Sacrifice ${game.cardName(o)}` }))];
        const [u] = ask(pid, pid, 'discard a card or sacrifice a permanent', can, 1, 1, true);
        if (u) picks.push([pid, u]);
      }
      let lands = 0;
      for (const [pid, u] of picks) {
        const o = game.objects.get(u), hand = o.zone === 'hand', land = /\bLand\b/.test(typeOf(game, o)) && !o.token, name = game.cardName(o);
        const { obj } = moveObject(game, o, 'graveyard', { by: pid, quiet: true, ...(!hand && { sacrifice: true }) });
        if (hand) record(game, { type: 'discards', pid, n: 1 });
        if (land && obj?.zone === 'graveyard') lands++;
        out.push(`${game.playerName(pid)} ${hand ? 'discarded' : 'sacrificed'} ${name}`);
      }
      return said([...out, lands && EFFECTS.draw(game, ctx, lands, {})]);
    });
  },
  // "exile the top card of your library", playable under the conditions `when` while this is on the battlefield (Evendo Brushrazer)
  exileUnder(game, ctx, v) {
    const pid = ctx.controller, top = zoneList(game, 'library', pid).slice(0, v.n || 1), got = [];
    for (const u of top) { const { obj } = moveObject(game, game.objects.get(u), 'exile', { by: null, quiet: true }); if (obj) { obj.exiledWith = ctx.source; obj.playableBy = { pid, turn: game.turn?.number, whileExiled: true, whileSource: ctx.source, ...(v.when && { when: v.when }) }; got.push(obj); } }
    return got.length ? `${game.playerName(pid)} exiled ${names(game, got)}` : null;
  },
  // "Each player chooses six lands they control, then sacrifices the rest." (Planetary Annihilation)
  keepLands(game, ctx, n) {
    return flow(game, ctx, 'keepLands', (ask) => {
      const gone = [];
      for (const p of inTurnOrder(game, ctx.controller)) {
        const lands = field(game).filter((o) => o.controller === p.id && /\bLand\b/.test(characteristics(game, o).type));
        if (lands.length <= n) continue;
        const keep = ask(p.id, p.id, `choose ${n} lands to keep: you sacrifice the rest`, lands.map((o) => opt(game, o.uid)), n, n);
        gone.push(...lands.filter((o) => !keep.includes(o.uid)));
      }
      for (const o of gone) moveObject(game, o, 'graveyard', { by: o.controller, quiet: true, sacrifice: true });
      return gone.length ? `${gone.length} land${gone.length > 1 ? 's were' : ' was'} sacrificed` : null;
    });
  },
  destroyMvUpTo(game, ctx, n) { const all = those(game, 'permanent.nonland', ctx).filter((o) => manaValueOf(game, o) <= n).map((o) => o.uid); return all.length ? EFFECTS.destroy(game, { ...ctx, targets: all }, true, { to: 'target' }) : 'nothing to destroy'; },
  // Soul of Windgrace: "you may put a land card from a graveyard onto the battlefield tapped under your control"
  landFromAnyYard(game, ctx) {
    return flow(game, ctx, 'anyLand', (ask) => {
      const pid = ctx.controller, can = inTurnOrder(game, pid).flatMap((p) => zone(game, 'graveyard', p.id)).filter((o) => /\bLand\b/.test(typeOf(game, o)));
      const [u] = ask('land', pid, 'put a land card from a graveyard onto the battlefield tapped under your control? (or choose none)', can.map((o) => ({ ...opt(game, o.uid), label: `${game.cardName(o)} (${game.playerName(o.owner)}'s graveyard)` })), 0, 1);
      const b = u && enters(game, game.objects.get(u), pid, { tapped: true });
      return b ? `${game.cardName(b)} entered tapped` : null;
    });
  },

  // A condition read now, for the effects after it (ifMarked / ifNotMarked): { markWhen: condition, mark }
  markWhen(game, ctx, cond, eff) { if (checkIf(game, cond, ctx)) mark(game, ctx, eff); return null; },
  counterOnYours(game, ctx, kind) {
    return flow(game, ctx, 'counterOn', (ask) => {
      const [u] = ask('who', ctx.controller, `put a ${kind} counter on which creature you control?`, those(game, 'creature.you', ctx).map((o) => opt(game, o.uid)));
      return u ? EFFECTS.addCounter(game, { ...ctx, answer: null, targets: [u] }, { n: 1, kind }, { to: 'target' }) : null;
    });
  },

  // ---- the foundations decks ----
  // Emeria Shepherd: to your hand, or the battlefield when the land that entered is a Plains
  emeria(game, ctx) {
    return flow(game, ctx, 'emeria', (ask) => {
      const o = game.objects.get(ctx.targets?.[0]), land = game.objects.get(ctx.event?.uid ?? ctx.event?.subject);
      if (o?.zone !== 'graveyard') return null;
      const plains = land && /\bPlains\b/.test(characteristics(game, land).type);
      if (plains && ask('to', ctx.controller, `return ${game.cardName(o)} to the battlefield?`, [{ value: 'yes', label: 'To the battlefield', primary: true }, { value: 'no', label: 'To your hand' }])[0] === 'yes') return `${game.cardName(enters(game, o, ctx.controller) || o)} returned to the battlefield`;
      return EFFECTS.toHand(game, ctx, true, { to: 'target' });
    });
  },
  // Dragonhawk: the top X cards playable until your next end step, then 2 damage to each opponent for each still exiled
  dragonhawk(game, ctx, n) {
    const pid = ctx.controller, got = zoneList(game, 'library', pid).slice(0, n).map((u) => moveObject(game, game.objects.get(u), 'exile', { by: null, quiet: true }).obj).filter(Boolean);
    if (!got.length) return null;
    const mine = game.turn?.active === pid && !['end', 'cleanup'].includes(game.turn.step);
    for (const o of got) o.playableBy = { pid, turn: game.turn?.number, ...(!mine && { untilNext: true }) };
    later(game, ctx, 'end', [{ dragonhawkBurn: got.map((o) => o.uid) }], '2 damage to each opponent for each of those cards still exiled', { turnOf: pid });
    return `${game.playerName(pid)} exiled ${names(game, got)}`;
  },
  dragonhawkBurn(game, ctx, uids) { const n = uids.filter((u) => game.objects.get(u)?.zone === 'exile').length; for (const u of uids) delete game.objects.get(u)?.playableBy; return n ? EFFECTS.damage(game, ctx, 2 * n, { to: 'eachOpponent' }) : null; },
  // "you may behold a Dragon": choose one you control or reveal one from your hand
  behold(game, ctx, type, eff) {
    return flow(game, ctx, 'behold', (ask) => {
      const pid = ctx.controller, can = [...those(game, `permanent.you.${type}`, ctx), ...zone(game, 'hand', pid).filter((o) => matches(game, `card.${type}`, { ...o, zone: 'graveyard' }, {}))];
      const [u] = ask('which', pid, `behold a ${type}? (choose one you control or reveal one from your hand)`, can.map((o) => ({ ...opt(game, o.uid), label: `${game.cardName(o)} (${o.zone})` })), 0, 1, true);
      if (!u) return null;
      mark(game, ctx, eff);
      return `${game.playerName(pid)} beheld ${game.cardName(game.objects.get(u))}`;
    });
  },
  // Reveal cards until one of the kind: it goes onto the battlefield (or to hand), the rest on the bottom at random: { type, to, tapped }
  revealUntilPut(game, ctx, v, eff) {
    const pid = ctx.controller, seen = [];
    let hit = null;
    for (const u of [...zoneList(game, 'library', pid)]) { const o = game.objects.get(u); if (v.type.split('|').some((t) => isA(game, o, t)) && (v.mvLe == null || manaValueOf(game, o) <= v.mvLe)) { hit = o; break; } seen.push(o); }
    if (!hit && !seen.length) return null;
    const r = game.objects.get(ctx.stackUid)?.resolving, name = hit && game.cardName(hit), mv = hit ? manaValueOf(game, hit) : 0;
    game.emit('reveal', { pid, text: `${game.playerName(pid)} revealed ${seen.length + (hit ? 1 : 0)} card${seen.length + (hit ? 1 : 0) === 1 ? '' : 's'}${hit ? `, down to ${name}` : ''} (${ctx.name}).` }, { by: null, manual: false });
    if (hit) { if (v.to === 'hand') moveObject(game, hit, 'hand', { by: null, quiet: true }); else enters(game, hit, pid, { tapped: v.tapped }); mark(game, ctx, eff); if (r) r.paidX = mv; }
    toBottom(game, seen);
    return hit ? `${name} went ${v.to === 'hand' ? 'to hand' : 'onto the battlefield'}` : null;
  },
}; }
