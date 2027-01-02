// What the cards of cards/scripts-batch-e.js need beyond the usual effects (2 Jan 2027), by name: FX, IFS, NUM, OK and WORDS in
// loaded-kit.js, told as in effects-loaded3.js. First the rules other modules ask about, then the one-off effects.
import { moveObject, zoneList, drawCards, millCards } from './zones.js';
import { allStatics, characteristics, isCreature } from './layers.js';
import { manaValueOf, matches, countOf, typeWord } from './targets-filter.js';
import { staticsOf } from './statics.js';
import { putCounters } from './counters.js';
import { manaAbilitiesOf } from './mana.js';
import { activatedOf } from './triggers.js';
import { dealDamage } from './effects.js';
import { cardToken } from './effects-lanec.js';
import { FX, IFS, NUM, OK, WORDS, at, field, mark, mine, names, opt, foes, power, those, typeOf, zone, later } from './loaded-kit.js';
import { run, yes, pick, tgt, src, isLand, exile, toHand, toYard, sac, reveal, enters, isA, toBottom, said } from './effects-loaded3.js';
import { top, until, nonlandCard, plays, now } from './effects-loaded4.js';
import { castIt } from './effects-loaded6.js';

// ---------------- rules ----------------
// Comeuppance: "Prevent all damage that would be dealt to you and planeswalkers you control this turn by sources you don't control."
// Whose shield stops damage by something `by` controls to `t` (a player id or a permanent), or null
export function comeuppanceFor(g, t, by) {
  const up = g.turn?.comeuppance;
  if (!up?.length || t == null) return null;
  const pid = typeof t === 'string' ? t : /\bPlaneswalker\b/.test(characteristics(g, t).type) ? t.controller : null;
  return pid && up.includes(pid) && by !== pid ? pid : null;
}
// "If damage from a creature source is prevented this way, Comeuppance deals that much damage to that creature", else to the source's controller
let back = false; // two of them facing each other: what one sends back isn't sent back again
export function comeuppance(g, pid, source, by, n) {
  if (back) return;
  back = true;
  try {
    const c = { controller: pid, source: null, targets: [], part: {}, name: 'Comeuppance' }, o = source && at(g, source.uid);
    const to = o && isCreature(g, o) ? o.uid : source && !o && /\bCreature\b/.test(typeOf(g, source)) ? null : g.playerById(by) && !g.playerById(by).lost ? by : null;
    const words = to && dealDamage(g, null, to, n, c);
    g.emit('note', { text: `Comeuppance prevented ${n} damage to ${g.playerName(pid)}${words ? `: ${words}` : ''}.` }, { by: null, manual: false });
  } finally { back = false; }
}

// Library of Leng: "If an effect causes you to discard a card, discard it, but you may put it on top of your library instead of into your
// graveyard." Cards discarded as a spell or ability resolves are offered right after the effect that discarded them; an effect that
// discards a whole hand and then draws asks first, so those cards can be drawn again. (A cost, or the cleanup step, isn't an effect.)
export const lengOf = (g, pid) => staticsOf(g, pid).some((s) => s.discardOnTop);
const WHOLE_HAND = new Set(['discardHandsDraw', 'windfall', 'wheelHand', 'darkDeal']);
const lengAsk = (g, pid, uids, prompt) => ({ pid, kind: 'resolve', private: true, prompt: `Library of Leng: ${prompt}`, options: uids.map((u) => opt(g, u)), min: 0, max: uids.length });
// Before an effect: what to ask first, or null. `r`: the resolving spell or ability's own notes
export function lengBefore(g, r, kind) {
  if (!r.leng && r.answer == null) { g.lengMoved = []; g.lengTop = []; }
  if (!WHOLE_HAND.has(kind) || r.leng?.ready) return null;
  const me = r.leng ||= { ask: g.players.filter((p) => !p.lost && lengOf(g, p.id) && zoneList(g, 'hand', p.id).length).map((p) => p.id), top: [] };
  if (me.asked) { me.top.push(...[].concat(r.answer || []).filter((u) => zoneList(g, 'hand', me.asked).includes(u))); me.asked = null; r.answer = null; }
  const pid = me.ask.shift();
  if (pid) { me.asked = pid; return lengAsk(g, pid, zoneList(g, 'hand', pid), 'put which of the cards you discard on top of your library? (the first on top; the rest go to your graveyard)'); }
  g.lengTop = me.top; me.ready = true;
  return null;
}
// After it: the cards just discarded that could go on top instead, asked one player at a time
export function lengAfter(g, r) {
  if (r.leng?.after) {
    const { uids } = r.leng.after, got = [].concat(r.answer || []).filter((u) => uids.includes(u) && g.objects.get(u)?.zone === 'graveyard');
    for (const u of got.reverse()) moveObject(g, g.objects.get(u), 'library', { by: null, quiet: true, index: 0 });
    r.answer = null; r.leng.after = null;
    if (got.length) g.emit('note', { text: `Library of Leng: ${got.length} discarded card${got.length === 1 ? '' : 's'} went on top of the library instead.` }, { by: null, manual: false });
  }
  const left = (r.leng?.ready ? [] : g.lengMoved || []).map((u) => g.objects.get(u)).filter((o) => o?.zone === 'graveyard'), pid = left[0]?.owner;
  if (!pid) { g.lengMoved = []; g.lengTop = []; delete r.leng; return null; }
  const uids = left.filter((o) => o.owner === pid).map((o) => o.uid);
  g.lengMoved = left.filter((o) => o.owner !== pid).map((o) => o.uid);
  r.leng = { ...r.leng, after: { uids } };
  return lengAsk(g, pid, uids, `put ${uids.length === 1 ? 'the card you discarded' : 'any of the cards you discarded'} on top of your library instead? (or choose none${uids.length > 1 ? '; the first chosen is on top' : ''})`);
}

// A card another player picked from a hand (Thoughtseize): asked by itself, as that pick isn't an effect still resolving
export function lengPicked(g) {
  const uids = (g.lengMoved || []).filter((u) => g.objects.get(u)?.zone === 'graveyard'), pid = uids.length && g.objects.get(uids[0]).owner;
  g.lengMoved = [];
  return pid ? { ...lengAsk(g, pid, uids, 'put what you discarded on top of your library instead? (or choose none)'), kind: 'leng', resume: { uids } } : null;
}
export const lengPut = (g, uids, values) => { const r = { leng: { after: { uids } }, answer: values }; lengAfter(g, r); };

// Warped Space: "Once each turn, you may pay {0} rather than pay the mana cost for a spell you cast from exile."
export function warpedFree(g, pid) {
  const used = g.playerById(pid)?.yardOnce, gone = used?.turn === now(g) ? used.from : [];
  const s = staticsOf(g, pid).find((x) => x.freeFromExileOnce && !gone.includes(x.source));
  return s ? { alt: 'free', cost: '{0}', from: 'hand', ok: true, yardOnce: s.source, noX: true, warped: true } : null;
}
// What the turn remembers, as things happen: how many cards went to each player's graveyard (Fraying Sanity)
export function batchENotes(g, ev) {
  if (g.turn && ev.type === 'move' && ev.to === 'graveyard' && ev.from !== 'graveyard' && !ev.token && ev.newUid) { const n = (g.turn.toYard ||= {}), pid = ev.owner ?? ev.controller; n[pid] = (n[pid] || 0) + 1; }
}

// a spell's mana value on the stack, what X is included
const spellMv = (g, o) => manaValueOf(g, o) + (o.x || 0) * (String(g.card(o.card)?.faces?.[o.face || 0]?.cost ?? g.card(o.card)?.cost ?? '').match(/\{X\}/g) || []).length;
const lifeGained = (g, c) => countOf(g, 'lifeGainedThisTurn', c);
const KINDS = ['Artifact', 'Battle', 'Creature', 'Enchantment', 'Land', 'Planeswalker'];
const pname = (g, pid) => g.playerName(pid);
const cards = (n) => `${n} card${n === 1 ? '' : 's'}`;

Object.assign(IFS, {
  playedLand: (g, c) => (g.playerById(c.controller)?.landsPlayed || 0) > 0, // River of Tears
  enteredNow: (g, c) => at(g, c.source)?.enteredTurn === (g.turn?.number ?? 0), // Mirrex
  firstUpkeep: (g) => g.turn?.upkeeps === 1, // Paradox Haze
});
Object.assign(NUM, {
  mightiest: (g, c) => Math.max(0, ...mine(g, c.controller).map((o) => power(g, o))), // Repulsive Mutation
});
Object.assign(WORDS, {
  NotFromHand: (g, o) => o.castFrom !== 'hand', // Wash Away: a copy wasn't cast at all
  StackMv7: (g, o) => spellMv(g, o) >= 7, // Sanctum of Ugin
  MvGained: (g, o, c) => manaValueOf(g, o) <= lifeGained(g, c), // Celestine
  TapAbility: (g, o) => o.zone === 'battlefield' && (activatedOf(g, o).some(({ def }) => /\{T\}/.test(def.cost || '')) || manaAbilitiesOf(g, o).some((a) => a.tap !== false)), // Magewright's Stone
  ActivePlayers: (g, o) => o.controller === g.turn?.active, // Persistent Constrictor: "target creature they control"
  NoIslandwalk: (g, o) => ![...(g.card(o.card)?.keywords || []), ...(o.token?.keywords || [])].some((k) => /^(islandwalk|landwalk)$/i.test(k)) || !/\bIslandwalk\b/i.test(g.card(o.card)?.text || o.token?.text || ''), // Stormtide Leviathan
});
Object.assign(OK, {
  foodFell: (g, x, ev) => ev.from === 'battlefield' && ev.to === 'graveyard' && !!ev.snap && matches(g, 'permanent.Food', ev.snap, { controller: x.controller, source: x.uid }), // Ygra
  yoursAimedBySpell: (g, x, ev) => { const o = at(g, ev.uid), sp = g.objects.get(ev.spell); return o?.controller === x.controller && isCreature(g, o) && !!sp && !sp.ability; }, // Venerated Rotpriest
  yourLegendFromHand: (g, x, ev) => { const sp = g.objects.get(ev.uid); return ev.pid === x.controller && ev.from === 'hand' && !!sp && /\bLegendary\b/.test(characteristics(g, sp).type) && { mv: spellMv(g, sp) }; }, // Jodah, the Unifier
  paidForRed: (g, x, ev) => { const sp = g.objects.get(ev.uid); return ev.pid === x.controller && (ev.paidBy || []).includes(x.uid) && !!sp && ['spell.red.Instant', 'spell.red.Sorcery'].some((f) => matches(g, f, sp, {})); }, // Pyromancer's Goggles
  vorpal: (g, x, ev) => x.attachedTo === ev.uid && !!x.temp?.vorpal, // Vorpal Sword
  manyAtYou: (g, x, ev) => { const n = ev.controller === x.controller ? 0 : ev.uids.map((u) => at(g, u)).filter((o) => o && !o.attackPerm && o.attacking === x.controller).length; return n > 0 && { n, pid: ev.controller }; }, // Struggle for Project Purity
});

// ---------------- one-off effects ----------------
Object.assign(FX, {
  curio(g, c, ask) {
    const o = at(g, c.event?.newUid ?? c.event?.uid);
    if (!o) return null;
    const line = characteristics(g, o).type, kinds = KINDS.filter((k) => new RegExp(`\\b${k}\\b`).test(line));
    const can = field(g).filter((x) => x !== o && x.controller === c.controller && kinds.some((k) => new RegExp(`\\b${k}\\b`).test(characteristics(g, x).type)));
    const [x] = pick(g, ask, 'back', c.controller, `return another permanent that shares a permanent type with ${g.cardName(o)} to its owner’s hand? (or choose none)`, can, 0, 1);
    return x ? (toHand(g, x), `returned ${g.cardName(x)} to ${pname(g, x.owner)}'s hand`) : null;
  },
  stagnate(g, c, ask, once, n) {
    const pid = c.event?.controller, got = pid ? zoneList(g, 'library', pid).slice(0, n).map((u) => exile(g, g.objects.get(u), { with: c.source })).filter(Boolean) : [];
    return got.length ? `${pname(g, pid)} exiled ${names(g, got)}` : null;
  },
  rakdosDeal(g, c, ask, once) {
    const pid = c.targets[0], can = field(g).filter((o) => o.controller === pid && !o.token && !isLand(g, o));
    const ids = can.length >= 2 && yes(ask, 'may', pid, `sacrifice two nonland, nontoken permanents? If you don’t, ${pname(g, c.controller)} draws two cards.`, 'Sacrifice two', 'Let them draw') ? pick(g, ask, 'which', pid, 'sacrifice two nonland, nontoken permanents', can, 2, 2) : [];
    return ids.length === 2 ? once('sac', () => `${pname(g, pid)} sacrificed ${ids.map((o) => sac(g, o)).join(' and ')}`) : run(g, c, 'draw', 2, { to: 'you' });
  },
  progress(g, c) {
    const n = new Map(g.players.filter((p) => !p.lost).map((p) => [p.id, 2 * field(g).filter((o) => o.controller === p.id && isLand(g, o) && !/\bBasic\b/.test(characteristics(g, o).type)).length]));
    return said([...n].map(([pid, k]) => k && dealDamage(g, null, pid, k, c))) || 'nobody controls a nonbasic land';
  },
  semester(g, c) {
    const gone = c.targets.map((u) => at(g, u)).filter(Boolean).map((o) => exile(g, o)).filter((x) => x?.zone === 'exile');
    if (!gone.length) return null;
    later(g, c, 'end', [{ fx: 'semesterBack', arg: gone.map((o) => o.uid) }], 'return the exiled cards to the battlefield');
    return `exiled ${names(g, gone)} until the next end step`;
  },
  semesterBack(g, c, ask, once, uids) {
    const out = uids.map((u) => g.objects.get(u)).filter((o) => o?.zone === 'exile').map((o) => enters(g, o, o.owner)).filter(Boolean);
    for (const o of out) { if (isCreature(g, o)) putCounters(g, o, '+1/+1', 1, c.controller); if (/\bPlaneswalker\b/.test(characteristics(g, o).type)) putCounters(g, o, 'loyalty', 1, c.controller); }
    return out.length ? `returned ${names(g, out)}` : null;
  },
  doubleLife(g, c) { const p = g.playerById(c.targets[0]); return p && p.life > 0 ? run(g, { ...c, controller: p.id }, 'gainLife', p.life, { to: 'you' }) : null; },
  lichConquest(g, c, ask, once) {
    const gone = pick(g, ask, 'sac', c.controller, 'sacrifice any number of artifacts, enchantments, and/or tokens (you return that many creature cards)', field(g).filter((o) => o.controller === c.controller && (o.token || /\b(Artifact|Enchantment)\b/.test(characteristics(g, o).type))), 0, 99);
    const k = once('sacrifice', () => gone.map((o) => sac(g, o)).length);
    if (!k) return 'sacrificed nothing';
    const back0 = pick(g, ask, 'back', c.controller, `return ${k === 1 ? 'a creature card' : `${k} creature cards`} from your graveyard to the battlefield`, zone(g, 'graveyard', c.controller).filter((o) => isA(g, o, 'Creature')), k, k), all = names(g, back0);
    for (const o of back0) enters(g, o, c.controller);
    return said([`sacrificed ${k} permanent${k === 1 ? '' : 's'}`, all && `returned ${all}`]);
  },
  comeuppance(g, c) { if (g.turn) (g.turn.comeuppance ||= []).push(c.controller); return `damage to ${pname(g, c.controller)} and their planeswalkers by sources they don't control is prevented this turn, and dealt back`; },
  bindTide(g, c) {
    const ab = g.objects.get(c.targets?.[0]), o = ab?.ability && at(g, ab.ability.source);
    if (!ab) return null;
    const words = run(g, c, 'counter', true), stopped = g.objects.get(ab.uid)?.zone !== 'stack';
    if (!stopped || !o || !at(g, c.source) || !/\b(Artifact|Creature|Planeswalker)\b/.test(characteristics(g, o).type)) return words;
    o.lockedBy = c.source; o.lockFights = true; // layers.js lockHolds; it may still attack and block
    return `${words}; ${g.cardName(o)} loses all abilities while ${c.name} is on the battlefield`;
  },
  jodahUnify(g, c) {
    const pid = c.controller, mv = c.event?.extra?.mv ?? 0;
    const { hits: [hit], rest } = until(g, pid, (o) => /\bLegendary\b/.test(typeOf(g, o)) && nonlandCard(g, o) && manaValueOf(g, o) < mv);
    const all = [...rest, hit].filter(Boolean);
    if (!all.length) return null;
    const n = all.length, x = hit && exile(g, hit);
    const others = rest.map((o) => exile(g, o)).filter((o) => o?.zone === 'exile');
    toBottom(g, others);
    return x?.zone === 'exile' ? said([`exiled ${cards(n)}, the last ${g.cardName(x)}`, castIt(g, c, x, { orHand: { uid: x.uid, bottom: true } })]) : `exiled ${cards(n)} and found no legendary card`;
  },
  arson(g, c) { const me = src(g, c) || c.event?.snap; const pid = c.event?.player ?? c.event?.pid; return me && pid ? dealDamage(g, src(g, c), pid, power(g, me), c) : null; },
  ratadrabik(g, c) {
    const was = c.event?.snap, id = was?.copied?.card || c.event?.card || was?.token?.card;
    if (id) {
      const card = g.card(id), o = cardToken(g, c.controller, id, { pt: [2, 2], colors: [...new Set([...(card.colors || []), 'B'])], addSub: ['Zombie'] });
      if (!o) return null;
      o.token.types = String(o.token.types).replace(/\bLegendary\s+/, ''); o.token.notLegendary = true;
      o.animated = { pt: [2, 2], types: [] }; o.addTypes = ['Zombie']; o.addColors = ['B'];
      return `created a 2/2 Zombie copy of ${card.name}`;
    }
    if (!was?.token) return null;
    const t = was.token;
    return run(g, c, 'createToken', { ...t, types: `${String(t.types).replace(/\bLegendary\s+/, '')} Zombie`, pt: [2, 2], colors: [...new Set([...(t.colors || []), 'B'])] });
  },
  // "Exploit (When this creature enters, you may sacrifice a creature.)": { fx: 'exploit', mark }, then what it does when it has
  exploit(g, c, ask, once, arg, eff) {
    const [o] = pick(g, ask, 'who', c.controller, 'exploit: sacrifice a creature? (or choose none)', mine(g, c.controller), 0, 1);
    if (!o) return `${c.name} exploited nothing`;
    mark(g, c, eff);
    return `exploited ${sac(g, o)}`;
  },
  raiseWith(g, c, ask, once, counters) { const o = g.objects.get(c.targets?.[0]), n = o && g.cardName(o); return o?.zone === 'graveyard' && enters(g, o, c.controller, { counters }) ? `returned ${n} with a ${Object.keys(counters).join(' and ')} counter on it` : null; },
  adaptFresh(g, c) { const o = tgt(g, c); if (!o) return null; o.temp = { ...o.temp, adaptFresh: true }; return `${g.cardName(o)} adapts this turn as though it had no +1/+1 counters`; }, // effects-decks.js adapt
  gisaRaise(g, c) {
    const got = zone(g, 'exile').filter((o) => o?.exiledWith === c.source && !o.faceDown && isA(g, o, 'Creature'));
    const out = got.map((o) => enters(g, o, c.controller)).filter(Boolean);
    for (const o of out) o.keywordsKept = [...new Set([...(o.keywordsKept || []), 'decayed'])];
    return out.length ? `put ${names(g, out)} onto the battlefield with decayed` : null;
  },
  warHand(g, c) { const pid = c.event?.player; return pid ? dealDamage(g, src(g, c), pid, zoneList(g, 'hand', pid).length, c) : null; },
  gather(g, c, ask) {
    const o = top(g, c.controller), kind = src(g, c)?.chosenType, n = o && g.cardName(o);
    if (!o) return null;
    const ok = !!kind && typeWord(g, o, kind), opts = [...(ok ? [{ value: 'hand', label: 'Reveal it and put it into your hand', primary: true }] : []), { value: 'top', label: 'Leave it on top' }, { value: 'yard', label: 'Put it into your graveyard' }];
    const [v] = ask('top', c.controller, `the top card of your library is ${n}`, opts, 1, 1, true);
    if (v === 'hand') { reveal(g, c, c.controller, [o]); toHand(g, o); return `put ${n} into their hand`; }
    return v === 'yard' ? (toYard(g, o), `put ${n} into the graveyard`) : 'left the card on top';
  },
  myrFor(g, c, ask, once, token) { const pid = c.event?.controller; return pid && !g.playerById(pid)?.lost ? run(g, { ...c, controller: pid }, 'createToken', token) : null; },
  millPlay(g, c) {
    const [o] = millCards(g, c.controller, 1) || [];
    if (!o) return null;
    if (o.zone !== 'graveyard') return `milled ${g.cardName(o)}`;
    plays(o, { pid: c.controller, turn: now(g), fromGraveyard: true, paid: true, land: true });
    return `milled ${g.cardName(o)}; ${pname(g, c.controller)} may play it this turn`;
  },
  snickerSnack(g, c) { const o = src(g, c); if (!o) return null; o.temp = { ...o.temp, vorpal: true }; return `a player ${g.cardName(o)}'s bearer deals combat damage to this turn loses the game`; },
  upkeepAgain(g, c) { if (!g.turn) return null; g.turn.extraUpkeeps = (g.turn.extraUpkeeps || 0) + 1; return `${pname(g, g.turn.active)} gets an additional upkeep step after this one`; }, // turns.js
  brotherhood(g, c) {
    const got = foes(g, c.controller).reduce((n, p) => n + (drawCards(g, p.id, 1, { by: null, source: c })?.length ?? 1), 0);
    if (got) drawCards(g, c.controller, got, { by: null, source: c });
    return `each opponent drew a card and ${pname(g, c.controller)} drew ${got}`;
  },
  irradiate(g, c) { const { n, pid } = c.event?.extra || {}; return n ? run(g, c, 'radCounters', 2 * n, { to: `pids:${pid}` }) : null; },
  fray(g, c) { const pid = src(g, c)?.enchantedPlayer, n = g.turn?.toYard?.[pid] || 0; return n ? run(g, c, 'mill', n, { to: `pids:${pid}` }) : null; },
  // "you may sacrifice this. If you do, …": { fx: 'sacThis', arg: what for, mark }
  sacThis(g, c, ask, once, why, eff) {
    const o = src(g, c);
    if (!o || o.controller !== c.controller || !yes(ask, 'may', c.controller, `sacrifice ${g.cardName(o)} to ${why}?`, 'Sacrifice it', 'Keep it')) return null;
    once('sac', () => { mark(g, c, eff); return sac(g, o); });
    return `sacrificed ${c.name}`;
  },
});
