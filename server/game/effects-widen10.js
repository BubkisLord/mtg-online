// What the cards of cards/scripts-widen10.js need beyond the usual effects (31 Dec 2026).
import { putCounters } from './counters.js';
import { moveObject, zoneList, drawCards, searchOptions, shuffleLibrary } from './zones.js';
import { allStatics, characteristics, hasKeyword, isCreature, oncePerView, scriptOf } from './layers.js';
import { countOf, matches, manaValueOf } from './targets-filter.js';
import { staticsOf } from './statics.js';
import { record } from './triggers.js';
import { GameError } from './errors.js';
import { EFFECTS, searchBlocked } from './effects.js';

const at = (game, u) => { const o = game.objects.get(u); return o?.zone === 'battlefield' ? o : null; };
const opt = (game, u) => ({ value: u, label: game.cardName(game.objects.get(u)), card: game.objects.get(u).card });
const wait = (pid, prompt, options, min, max, priv = false) => ({ wait: { pid, kind: 'resolve', private: priv, prompt, options, min, max } });
const answer = (ctx) => [].concat(ctx.answer ?? []);
const field = (game) => game.zones.battlefield.map((u) => game.objects.get(u));
const typeOf = (game, o) => String(game.card(o?.card)?.type || game.card(o?.card)?.faces?.[0]?.type || '');
const names = (game, objs) => objs.map((o) => game.cardName(o)).join(', ');
const inTurnOrder = (game, pid) => { const ps = game.players, i = ps.findIndex((p) => p.id === pid); return ps.map((_, k) => ps[(i + k) % ps.length]).filter((p) => !p.lost); };
const st = (game, ctx, key) => { const r = game.objects.get(ctx.stackUid)?.resolving || (ctx.resolving ||= {}); return (r[key] ||= {}); };
const creaturesOf = (game, pid) => field(game).filter((o) => o.controller === pid && isCreature(game, o));
const landsOf = (game, pid) => field(game).filter((o) => o.controller === pid && /\bLand\b/.test(characteristics(game, o).type)).length;
const defenders = (game) => (game.combat?.defenders || []).filter((d) => !game.playerById(d)?.lost);

export function widen10If(game, c, ctx) {
  const pid = ctx.event?.pid ?? ctx.event?.player;
  if (c.notDoneThisTurn) return game.objects.get(ctx.source)?.doneTurn !== game.turn?.number;
  if (c.wedded) return pid != null && game.turn?.active === pid && field(game).some((o) => { const f = o.controller === pid && characteristics(game, o); return f && f.name === 'Wedding Ring' && /\bArtifact\b/.test(f.type); });
  // Battle Angels of Tyr: the player hit has more of these than each other player
  if (c.hitHasMost) {
    const it = ctx.event?.player, of = (p) => (c.hitHasMost === 'hand' ? zoneList(game, 'hand', p.id).length : c.hitHasMost === 'lands' ? landsOf(game, p.id) : p.life), p = game.playerById(it);
    return !!p && game.players.every((x) => x.lost || x.id === it || of(x) < of(p));
  }
  if (c.hitAhead) { const it = game.playerById(ctx.event?.defender); return !!it && game.players.some((x) => !x.lost && x.id !== it.id && x.id !== ctx.controller && x.life < it.life); } // Breena
  if (c.stillImpending) return (at(game, ctx.source)?.counters.time || 0) > 0 && !!at(game, ctx.source)?.impending;
  return undefined;
}
export function widen10Word(game, q, o) {
  if (q === 'hasToxic') return !!scriptOf(game, o)?.toxic || !!o.temp?.toxic || (game.card(o.card)?.keywords || []).some((k) => /^toxic\b/i.test(k)); // Skrelv's Hive (no look at its characteristics: this is read while they are worked out)
  return null;
}

// ---- rules ----
// "If you tap a permanent for mana, it produces twice as much of that mana instead." (Mana Reflection)
export const manaTwice = (game, pid) => oncePerView(game, `manaTwice:${pid}`, () => 2 ** staticsOf(game, pid).filter((s) => s.doubleMana).length);
// Impending N—{cost}: it isn't a creature while it was cast for that cost and still has a time counter (layers.js)
export const isImpending = (o) => !!o.impending && o.zone === 'battlefield' && (o.counters?.time || 0) > 0;
// "Sacrifice a Swamp and a Forest" (Jarad): each of the two things named by a different one of these permanents
export function fitsSlots(game, slots, objs) {
  const fits = (i, left) => i >= slots.length || left.some((o, k) => matches(game, slots[i], o, { controller: o.controller }) && fits(i + 1, left.filter((_, j) => j !== k)));
  return objs.length === slots.length && fits(0, objs);
}
// two (or more) of these that fill the slots, for what may be sacrificed: null when none do
export function slotFill(game, slots, uids) {
  const go = (i, left) => { if (i >= slots.length) return []; for (const u of left) if (matches(game, slots[i], game.objects.get(u), { controller: game.objects.get(u).controller })) { const r = go(i + 1, left.filter((x) => x !== u)); if (r) return [u, ...r]; } return null; };
  return go(0, uids);
}
// Ancient Brass Dragon's targets: "with total mana value X or less"
export const withinSum = (game, max, uids) => uids.reduce((n, u) => n + manaValueOf(game, game.objects.get(u)), 0) <= max;

// More events a trigger can watch
export function widen10Triggers(game, ev, { each, add, field: board, triggersOf }) {
  if (ev.type === 'lifeGain') each('opponentGainsLife', (x) => x.controller !== ev.pid); // Wedding Ring
  if (ev.type === 'manaTap') { const o = at(game, ev.uid); if (o && /\bLand\b/.test(characteristics(game, o).type)) each('opponentTapsLand', (x) => x.controller !== ev.pid); } // Vorinclex, Voice of Hunger
  if (ev.type === 'attackers' && ev.uids?.length) {
    each('anyoneAttacksWith', (x, t) => ev.uids.length >= t.n); // Aurelia, the Law Above
    // Breena: once for each of your opponents this player attacks
    const hit = new Set(ev.uids.map((u) => game.objects.get(u)).filter((o) => o && !o.attackPerm && o.attacking).map((o) => o.attacking));
    for (const x of board) for (const t of triggersOf(game, x)) if (t.on === 'opponentAttackedAhead') for (const pid of hit) if (pid !== x.controller) add(x.uid, x.card, x.controller, t, { ...ev, player: ev.controller, defender: pid });
  }
  if (ev.type === 'crime') each('opponentCrime', (x) => x.controller !== ev.pid); // Patrolling Peacemaker
  // Talion: a spell's mana value (its X counted), power or toughness
  if (ev.type === 'cast') {
    const sp = game.objects.get(ev.uid);
    if (sp && !sp.ability) {
      const card = game.card(sp.card), xs = String(card?.faces?.[sp.face || 0]?.cost ?? card?.cost ?? '').split('{X}').length - 1, c = characteristics(game, sp);
      const is = new Set([sp.faceDown ? 0 : manaValueOf(game, sp) + xs * (sp.x || 0), ...(c.creature || c.power != null ? [c.power, c.toughness] : [])]);
      each('opponentCastsNumber', (x) => x.controller !== ev.pid && x.chosenNumber != null && is.has(x.chosenNumber));
    }
  }
}

// ---- one player's turn, played by another (Emrakul, the Promised End) ----
// p.drivenNext: who controls that player's next turn. As it begins (turns.js beginTurn) it becomes game.driver = { pid, by, turn, seq }: during
// it, `by` acts in that player's seat (engine.js act) and sees what they see (view.js), and they can only talk, concede or answer an undo.
export function startDriven(game, pid) {
  delete game.driver;
  const p = game.playerById(pid), by = p?.drivenNext && game.playerById(p.drivenNext);
  if (!p?.drivenNext) return;
  delete p.drivenNext;
  for (let i = 0; i < (p.drivenExtra || 0); i++) (game.extraTurns ||= []).unshift({ pid }); // "After that turn, that player takes an extra turn."
  delete p.drivenExtra;
  if (!by || by.lost) return;
  game.driver = { pid, by: by.id, turn: game.turn.number, seq: game.eventSeq };
  game.emit('note', { text: `${by.name} controls ${p.name} during this turn.` }, { by: null, manual: false });
}
// (someone who has been away a while, as turns.js isAway has it, controls nobody: that player plays their own turn after all)
const isAway = (p) => !!p && !p.bot && !p.connected && Date.now() - (p.disconnectedAt || 0) >= 60000;
export function driverOf(game) {
  const d = game.driver, by = d && game.playerById(d.by);
  return d && game.phase === 'playing' && d.turn === game.turn?.number && !by?.lost && !game.playerById(d.pid)?.lost && !isAway(by) ? d : null;
}
// Is something of this player's own waited for: a choice, a look at cards, a window to respond in, blocks to declare?
const owes = (game, pid) => (game.choices?.length ? game.choices[0].pid === pid : !!game.playerById(pid)?.peek
  || (!!game.priority?.players?.includes(pid) && !game.priority.passed.includes(pid))
  || (game.turn?.step === 'blockers' && !!game.combat?.defenders?.includes(pid) && !game.combat.blocksDone.includes(pid)));
// Whose seat this player sits in now: the player they control, unless something of their own comes first
export const seatOf = (game, pid) => { const d = driverOf(game); return d?.by === pid && !owes(game, pid) ? d.pid : pid; };
// The other of the two players this one sees for, if any
export const alsoSees = (game, pid) => { const d = driverOf(game); return d?.by === pid ? d.pid : null; };
const OWN = new Set(['concede', 'eliminate', 'stops', 'requestUndo', 'answerUndo']);
// Who acts when this player sends this action: themselves, or the player they control. Refuses a player someone else controls.
export function actsAs(game, pid, type, social) {
  const d = driverOf(game);
  if (!d || social || OWN.has(type)) return pid;
  if (d.pid === pid) throw new GameError(`${game.playerName(d.by)} controls you during this turn`);
  return seatOf(game, pid);
}

// ---- effects ----
// tokens "tapped and attacking": which player, asked when there is more than one
function pickDefender(game, ctx, s) {
  const ds = defenders(game);
  if (s.at || ds.length < 2) { s.at ||= ds[0]; return null; }
  if (ctx.answer && s.askedAt) { s.at = ds.includes(answer(ctx)[0]) ? answer(ctx)[0] : ds[0]; ctx.answer = undefined; return null; }
  s.askedAt = true;
  return wait(ctx.controller, `${ctx.name}: which player does the token attack?`, ds.map((d) => ({ value: d, label: game.playerName(d) })), 1, 1);
}
export function widen10Effects() { return {
  awayTillEnd(game, ctx) {
    const o = at(game, ctx.targets?.[0]);
    if (!o) return null;
    const name = game.cardName(o), { obj } = moveObject(game, o, 'exile', { by: null, quiet: true });
    if (obj?.zone === 'exile' && !obj.token) (game.delayed ||= []).push({ step: 'end', afterTurn: -1, controller: ctx.controller, card: null, do: [{ backToYou: obj.uid }], text: `${ctx.name}: return ${name} to the battlefield` });
    return `${name} was exiled until the next end step`;
  },
  backToYou(game, ctx, uid) {
    const o = game.objects.get(uid), obj = o?.zone === 'exile' ? moveObject(game, o, 'battlefield', { by: null, quiet: true, controller: ctx.controller }).obj : null;
    return obj?.zone === 'battlefield' ? `${game.cardName(obj)} returned to the battlefield` : null;
  },
  copyOnceATurn(game, ctx) {
    const o = game.objects.get(ctx.source), turn = game.turn?.number;
    if (o?.doneTurn === turn || !at(game, ctx.event?.subject ?? ctx.event?.uid)) return null;
    if (o) o.doneTurn = turn;
    return EFFECTS.copyToken(game, ctx, 1, { to: 'eventObject' });
  },
  putWithinLands(game, ctx, types) { return EFFECTS.putFromHand(game, ctx, { cards: { types, mvLe: landsOf(game, ctx.controller) }, tapped: true }); },
  // Colossal Grave-Reaver: one of the creature cards that were just milled
  raiseOneOf(game, ctx) {
    const can = [...new Set(ctx.event?.uids || [ctx.event?.uid])].filter((u) => { const o = game.objects.get(u); return o?.zone === 'graveyard' && o.owner === ctx.controller; });
    if (!can.length) return null;
    if (can.length > 1 && !ctx.answer) return wait(ctx.controller, `${ctx.name}: put which of these onto the battlefield?`, can.map((u) => opt(game, u)), 1, 1);
    const u = answer(ctx).find((x) => can.includes(x)) || can[0], { obj } = moveObject(game, game.objects.get(u), 'battlefield', { by: null, quiet: true, controller: ctx.controller });
    return obj ? `${game.cardName(obj)} came onto the battlefield` : null;
  },
  // Delina: a copy, tapped and attacking, exiled at end of combat; from 15 on, roll again if you like
  wildCopies(game, ctx, { sides, again }) {
    const s = st(game, ctx, 'wild'), ask = pickDefender(game, ctx, s);
    if (ask) return ask;
    s.said ||= [];
    if (s.more) { if (answer(ctx)[0] !== 'yes') return s.said.join('; '); s.more = false; }
    s.said.push(EFFECTS.rollDie(game, ctx, sides));
    const before = new Set(game.zones.battlefield), said = EFFECTS.copyToken(game, ctx, 1, { to: 'target', notLegendary: true });
    for (const o of field(game)) if (!before.has(o.uid) && o.token && o.controller === ctx.controller) { o.tapped = true; if (s.at) o.attacking = s.at; o.exileAtEndCombat = game.turn?.number ?? 0; }
    if (said) s.said.push(`${said}, tapped and attacking`);
    if (!said || (game.lastRoll?.result || 0) < again) return s.said.join('; ');
    s.more = true;
    return wait(ctx.controller, `${ctx.name}: you rolled ${game.lastRoll.result}. Roll again for another token?`, [{ value: 'yes', label: 'Roll again', primary: true }, { value: 'no', label: 'Stop here' }], 1, 1);
  },
  attackingDinosaur(game, ctx, spec) {
    const s = st(game, ctx, 'dino'), ask = pickDefender(game, ctx, s);
    if (ask) return ask;
    const n = countOf(game, 'greatestPower:creature.attacking.other', { controller: ctx.controller, source: ctx.source });
    return EFFECTS.createToken(game, ctx, { ...spec, pt: [n, n], tapped: true, attacking: true, attackingPlayer: s.at }, {});
  },
  exileToPlay(game, ctx) {
    const o = game.objects.get(ctx.event?.uid);
    if (o?.zone !== 'graveyard') return null;
    const { obj } = moveObject(game, o, 'exile', { by: null, quiet: true });
    if (obj) obj.playableBy = { pid: ctx.controller, turn: game.turn?.number };
    return obj ? `${game.playerName(ctx.controller)} exiled ${game.cardName(obj)} and may play it this turn` : null;
  },
  landsStayTapped(game, ctx) {
    const held = [...new Set(ctx.event?.uids || [ctx.event?.uid])].map((u) => at(game, u)).filter(Boolean);
    for (const o of held) o.skipNextUntap = true;
    return held.length ? `${names(game, held)} won’t untap next time` : null;
  },
  // Ancient Brass Dragon: "When you do", with the result known: the targets are picked then, their total mana value checked (triggers.js choose)
  brassHoard(game, ctx) {
    const n = game.lastRoll?.result || 0;
    return EFFECTS.reflex(game, ctx, { target: `card.creature.mvLe${n}`, upTo: 99, sumMvLe: n, text: `Put any number of target creature cards with total mana value ${n} or less from graveyards onto the battlefield under your control.`, do: [{ reanimate: true }] });
  },
  chooseANumber(game, ctx, [lo, hi]) {
    const o = at(game, ctx.source);
    if (!o) return null;
    if (!ctx.answer) return wait(ctx.controller, `${ctx.name}: choose a number between ${lo} and ${hi}`, Array.from({ length: hi - lo + 1 }, (_, i) => ({ value: String(lo + i), label: String(lo + i) })), 1, 1);
    o.chosenNumber = Math.max(lo, Math.min(hi, Number(answer(ctx)[0]) || lo));
    return `${game.playerName(ctx.controller)} chose ${o.chosenNumber}`;
  },
  massacre(game, ctx) {
    return EFFECTS.emblemThisTurn(game, ctx, { text: 'Whenever a creature dies, each creature other than Massacre Girl gets -1/-1 until end of turn.', triggers: [{ on: 'creatureDies', text: 'Each creature other than Massacre Girl gets -1/-1 until end of turn.', do: [{ shrinkOthers: ctx.source }] }] });
  },
  shrinkOthers(game, ctx, uid) { const all = field(game).filter((o) => o.uid !== uid && isCreature(game, o)).map((o) => o.uid); return all.length ? EFFECTS.pump(game, { ...ctx, targets: all }, [-1, -1], { to: 'target' }) : null; },
  swapTheirLife(game, ctx) {
    const o = at(game, ctx.source), p = game.playerById(ctx.targets?.[0]);
    if (!o || !p || p.lost) return null;
    const t = characteristics(game, o).toughness || 0, life = p.life;
    o.toughSet = life;
    p.life = t;
    return `${p.name}'s life is now ${t}; ${game.cardName(o)}'s toughness is now ${life}`;
  },
  demagogue(game, ctx, n) {
    const s = st(game, ctx, 'breena'), mine = creaturesOf(game, ctx.controller).map((o) => o.uid);
    if (!s.drew) { s.drew = true; drawCards(game, ctx.event?.player, 1, { by: null, source: ctx }); }
    const drew = `${game.playerName(ctx.event?.player)} drew a card`;
    if (!mine.length) return drew;
    if (mine.length > 1 && !ctx.answer) return wait(ctx.controller, `${ctx.name}: put two +1/+1 counters on which creature?`, mine.map((u) => opt(game, u)), 1, 1);
    const o = at(game, answer(ctx).find((u) => mine.includes(u)) || mine[0]);
    putCounters(game, o, '+1/+1', n, ctx.controller);
    return `${drew}; ${game.cardName(o)} got ${n} +1/+1 counters`;
  },
  biggerSpell(game, ctx, n) { const sp = game.objects.get(ctx.event?.uid); if (sp?.zone !== 'stack') return null; sp.opalCounters = (sp.opalCounters || 0) + n; return `${game.cardName(sp)} will enter with an additional +1/+1 counter`; },
  giveCopy(game, ctx) { return EFFECTS.copyToken(game, ctx, 1, { to: 'self', forPid: ctx.targets?.[0] }); },
  motherLode(game, ctx, n) {
    const hit = zoneList(game, 'library', ctx.controller).find((u) => { const o = game.objects.get(u); return !/\bLand\b/.test(game.card(o.card)?.faces?.[0]?.type ?? typeOf(game, o)) && manaValueOf(game, o) <= n; }), mv = hit ? manaValueOf(game, game.objects.get(hit)) : n;
    const said = EFFECTS.discover(game, ctx, n), made = mv < n ? EFFECTS.createToken(game, ctx, { kind: 'Treasure', n: n - mv, tapped: true }, {}) : null;
    return [said, made].filter(Boolean).join('; ');
  },
  // Scheming Symmetry: each target player in turn, any card to the top of the shuffled library
  eachSearchesTop(game, ctx) {
    const s = st(game, ctx, 'symmetry'), pids = (ctx.targets || []).filter((t) => game.playerById(t) && !game.playerById(t).lost);
    s.i ??= 0; s.said ||= [];
    if (ctx.answer && s.i < pids.length) {
      const pid = pids[s.i++], u = answer(ctx).find((x) => searchOptions(game, pid, { n: 1 }).some((o) => o.value === x)), lib = zoneList(game, 'library', pid);
      if (u) lib.splice(lib.indexOf(u), 1);
      shuffleLibrary(game, pid);
      if (u) lib.unshift(u);
      s.said.push(`${game.playerName(pid)} ${u ? 'put a card on top of their library' : 'found nothing'}`);
    }
    for (; s.i < pids.length; s.i++) {
      const pid = pids[s.i];
      if (searchBlocked(game, pid)) { s.said.push(`${game.playerName(pid)} can't search`); continue; }
      record(game, { type: 'searchedLibrary', pid });
      return wait(pid, `${ctx.name}: search your library for a card to put on top`, searchOptions(game, pid, { n: 1 }), 0, 1, true);
    }
    return s.said.join('; ') || null;
  },
  fameOrFortune(game, ctx) {
    const s = st(game, ctx, 'fame'), pid = ctx.controller, order = inTurnOrder(game, pid).filter((p) => p.id !== pid);
    s.i ??= 0; s.fame ||= []; s.took ||= []; s.fortune ||= 0; s.k ??= 0;
    if (ctx.answer && s.i < order.length) {
      const p = order[s.i++];
      if (answer(ctx)[0] === 'fame') s.fame.push(p.id); else s.fortune++;
      game.emit('note', { text: `${p.name} chose ${answer(ctx)[0] === 'fame' ? 'fame' : 'fortune'}.` }, { by: p.id });
      ctx.answer = undefined;
    }
    if (s.i < order.length) return wait(order[s.i].id, `${ctx.name}: fame (${game.playerName(pid)} takes a creature of yours for the turn) or fortune (they draw a card and make a Treasure)?`, [{ value: 'fame', label: 'Fame' }, { value: 'fortune', label: 'Fortune' }], 1, 1);
    if (ctx.answer) { const u = answer(ctx)[0]; if (at(game, u)?.controller === s.fame[s.k]) s.took.push(u); s.k++; }
    for (; s.k < s.fame.length; s.k++) {
      const can = creaturesOf(game, s.fame[s.k]).map((o) => o.uid);
      if (can.length === 1) s.took.push(can[0]);
      if (can.length > 1) return wait(pid, `${ctx.name}: gain control of which of ${game.playerName(s.fame[s.k])}'s creatures?`, can.map((u) => opt(game, u)), 1, 1);
    }
    const it = { ...ctx, targets: s.took }, out = [];
    if (s.took.length) out.push(EFFECTS.gainControl(game, it, 'eot', { to: 'target' }), EFFECTS.tap(game, it, false, { to: 'target' }), EFFECTS.grantKeyword(game, it, 'haste', { to: 'target' }));
    if (s.fortune) { drawCards(game, pid, s.fortune, { by: null, source: ctx }); out.push(`${game.playerName(pid)} drew ${s.fortune}`, EFFECTS.createToken(game, ctx, { kind: 'Treasure', n: s.fortune }, {})); }
    return out.filter(Boolean).join('; ') || null;
  },
  gatherOne(game, ctx) {
    const mine = creaturesOf(game, ctx.controller).map((o) => o.uid);
    if (!mine.length) return null;
    if (mine.length > 1 && !ctx.answer) return wait(ctx.controller, `${ctx.name}: put a +1/+1 counter on which creature? (It gains vigilance and trample.)`, mine.map((u) => opt(game, u)), 1, 1);
    const it = { ...ctx, targets: [answer(ctx).find((u) => mine.includes(u)) || mine[0]] };
    return [EFFECTS.addCounter(game, it, 1, { to: 'target' }), ...['vigilance', 'trample'].map((k) => EFFECTS.grantKeyword(game, it, k, { to: 'target' }))].filter(Boolean).join('; ');
  },
  gatherWipe(game, ctx) {
    if (!ctx.answer) return wait(ctx.controller, `${ctx.name}: destroy all artifacts or all enchantments?`, ['Artifact', 'Enchantment'].map((t) => ({ value: t, label: `${t}s` })), 1, 1);
    return EFFECTS.destroyAll(game, ctx, { filter: answer(ctx)[0] === 'Enchantment' ? 'enchantment' : 'artifact' });
  },
  agniKai(game, ctx) {
    const a = at(game, ctx.targets?.[0]), b = at(game, ctx.targets?.[1]), n = a ? Math.max(0, characteristics(game, a).power || 0) : 0;
    const left = b ? (a && hasKeyword(game, a, 'deathtouch') ? 1 : Math.max(0, (characteristics(game, b).toughness || 0) - (b.damage || 0))) : 0, was = b?.damage || 0;
    const said = a && b ? EFFECTS.fight(game, ctx, 'targets') : null, dealt = b?.zone === 'battlefield' ? (b.damage || 0) - was : said ? n : 0, over = said ? Math.max(0, dealt - left) : 0;
    if (game.turn) (game.turn.grantedStatics ||= []).push({ keepMana: 'R', controller: ctx.controller, source: null });
    return [said, over ? EFFECTS.addMana(game, ctx, '{R}'.repeat(over), {}) : null].filter(Boolean).join('; ') || null;
  },
  impendTick(game, ctx) {
    const o = at(game, ctx.source);
    if (!(o?.counters.time > 0)) return null;
    o.counters.time -= 1;
    if (!o.counters.time) { delete o.counters.time; return `${game.cardName(o)} is a creature now`; }
    return `${game.cardName(o)} has ${o.counters.time} time counter${o.counters.time === 1 ? '' : 's'} left`;
  },
  controlNextTurn(game, ctx, how) { // 'thenExtra': "After that turn, that player takes an extra turn" (Emrakul; not Sorin Markov)
    const p = game.playerById(ctx.targets?.[0]);
    if (!p || p.lost) return null;
    p.drivenNext = ctx.controller;
    if (how === 'thenExtra') p.drivenExtra = (p.drivenExtra || 0) + 1;
    return `${game.playerName(ctx.controller)} will control ${p.name} during their next turn`;
  },
}; }
