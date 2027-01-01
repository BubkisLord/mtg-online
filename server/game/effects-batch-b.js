// What the cards of cards/scripts-batch-b.js need beyond the usual effects (1 Jan 2027), by name: FX, IFS, OK and WORDS in loaded-kit.js,
// told as in effects-loaded3.js. First the rules other modules ask about, then the one-off effects.
import { zoneList, moveObject, shuffleLibrary, drawCards } from './zones.js';
import { allStatics, characteristics, hasStatic, isCreature, oncePerView, scriptOf, typeLineOf } from './layers.js';
import { manaValueOf, matches, typeWord } from './targets-filter.js';
import { putCounters } from './counters.js';
import { payLife } from './mana.js';
import { phaseOut } from './phasing.js';
import { rand, blocksOf } from './util.js';
import { countersAmong, spendAmong } from './effects-widen5.js';
import { entered, FX, IFS, OK, WORDS, at, field, names, inTurnOrder, zone } from './loaded-kit.js';
import { run, yes, pick, tgt, src, isLand, isGear, exile, toYard, reveal, attachTo, enters, isA, toBottom, said } from './effects-loaded3.js';
import { castIt, isSpellCard } from './effects-loaded6.js';

const now = (g) => g.turn?.number;
const TYPES = ['Artifact', 'Battle', 'Creature', 'Enchantment', 'Instant', 'Kindred', 'Planeswalker', 'Sorcery'];

// ---------------- rules ----------------
// "You may activate the loyalty abilities of planeswalkers you control twice each turn rather than only once." (Oath of Teferi) and The
// Chain Veil's extra one for each planeswalker, later ones too: how many a planeswalker of this player has this turn
export const loyaltyLimit = (g, pid, o) => 1 + (o.loyaltyTwice === now(g) ? 1 : 0) + (allStatics(g).some((s) => s.loyaltyMore && s.controller === pid) ? 1 : 0)
  + (g.turn?.chainVeil?.turn === now(g) ? g.turn.chainVeil.n[pid] || 0 : 0);
// "If a source would deal damage to a permanent or player, it deals double that damage" (Dictate of the Twin Gods): anyone's source
export const allDamage = (g, n) => allStatics(g).reduce((k, s) => (s.allDamageTwice ? k * 2 : k), n);
// Starfield of Nyx: "As long as you control five or more enchantments, each other non-Aura enchantment you control is a creature in addition
// to its other types and has base power and base toughness each equal to its mana value." By the printed types: it is asked while
// types are being worked out.
const isPrinted = (g, o, w) => !o.faceDown && new RegExp(`\\b${w}\\b`).test(typeLineOf(g, o));
const fields = (g) => oncePerView(g, 'nyxFields', () => g.zones.battlefield.map((u) => g.objects.get(u)).filter((o) => o && !o.faceDown && hasStatic(g, o, 'nyxField'))
  .filter((o) => g.zones.battlefield.filter((u) => { const x = g.objects.get(u); return x.controller === o.controller && isPrinted(g, x, 'Enchantment'); }).length >= scriptOf(g, o)?.static?.find((s) => s.nyxField)?.nyxField));
export function nyxAnimated(g, o) {
  const by = fields(g);
  if (!by.length || !by.some((x) => x.controller === o.controller && x.uid !== o.uid) || !isPrinted(g, o, 'Enchantment') || isPrinted(g, o, 'Aura')) return null;
  const mv = manaValueOf(g, o);
  return { pt: [mv, mv] };
}
// Quilled Greatwurm: "You may cast this card from your graveyard by removing six counters from among creatures you control in addition to
// paying its other costs." Which ones: as Tekuthal's, harmful ones first, then from whatever has the most
const COUNTERS = (n) => ({ countersAmong: { filter: 'creature.you', n } });
export const countersToSpend = (g, pid, o, n) => countersAmong(g, pid, o, COUNTERS(n)).length >= n;
export const spendCounters = (g, pid, o, n) => spendAmong(g, pid, o, COUNTERS(n));
// Protection "from spells and from permanents that were cast this turn" (Emrakul, the World Anew)
export const shutOut = (g, w, by, spell) => (w === 'spells' ? !by.ability && (by.zone === 'stack' || (spell && by.zone !== 'battlefield')) : w === 'permanents that were cast this turn' && by.zone === 'battlefield' && !!by.castFrom && by.enteredTurn === now(g));

// Can each of these cards have been cast as a different card type? (Aminatou's Augury: an artifact creature counts as either)
function fitTypes(cards, used = new Set()) {
  if (!cards.length) return true;
  const [c, ...rest] = cards;
  return c.some((t) => !used.has(t) && fitTypes(rest, new Set([...used, t])));
}
// What the turn remembers, as things happen
export function batchBNotes(g, ev) {
  if (!g.turn) return;
  if (ev.type === 'loyaltyActivated') { if (g.turn.loyaltyBy?.turn !== now(g)) g.turn.loyaltyBy = { turn: now(g), pids: [] }; g.turn.loyaltyBy.pids.push(ev.controller); }
  // a card the Augury exiled was cast: the others that no longer have a card type of their own to be cast for stay in exile
  if (ev.type === 'cast') for (const a of g.auguries || []) if (a.turn === now(g)) {
    for (const [u, types] of Object.entries(a.cards)) if (g.objects.get(u)?.zone !== 'exile') { a.cast.push(types); delete a.cards[u]; }
    for (const [u, types] of Object.entries(a.cards)) if (!fitTypes([...a.cast, types])) { delete g.objects.get(u).playableBy; delete a.cards[u]; }
  }
}

Object.assign(IFS, {
  diedNow: (g, c, n) => (g.turn?.creaturesDied || 0) >= n,
  noLoyaltyNow: (g, c) => !(g.turn?.loyaltyBy?.turn === now(g) && g.turn.loyaltyBy.pids.includes(c.controller)), // The Chain Veil
});
Object.assign(WORDS, {
  BlockedByMe: (g, o, c) => { const me = at(g, c.source); return me ? blocksOf(me).includes(o.uid) : !!o.attacking; }, // Tinder Wall: once it's sacrificed, the creature has to be attacking still
  KickMv: (g, o, c) => manaValueOf(g, o) <= (g.objects.get(c.source)?.kicked || 0), // Thieving Skydiver's X
});
Object.assign(OK, {
  yoursHitOnYourTurn: (g, x, ev) => { const o = at(g, ev.uid); return ev.n > 0 && g.turn?.active === x.controller && o?.controller === x.controller && isCreature(g, o); },
  foeFirstLoss: (g, x, ev) => ev.pid !== x.controller && ev.pid === g.turn?.active && g.turn.lifeLost?.[ev.pid] === ev.n, // lifeLost: this loss counted already
  yoursFromYard: (g, x, ev) => { const o = ev.to === 'battlefield' && at(g, ev.newUid); return !!o && o.uid !== x.uid && o.controller === x.controller && isCreature(g, o) && (ev.from === 'graveyard' || o.castFrom === 'graveyard'); },
  firstOnTheirTurn: (g, x, ev) => ev.pid === x.controller && g.turn?.active !== x.controller && g.turn?.spellsCast?.[ev.pid] === 1,
  firstInstantSorcery: (g, x, ev) => ev.pid === x.controller && g.objects.get(ev.uid)?.instSorcNth === 1,
  yourSpellName: (g, x, ev) => ev.pid === x.controller && { card: g.objects.get(ev.uid)?.card }, // kept: the spell may have left the stack
});

// ---------------- one-off effects ----------------
Object.assign(FX, {
  limDul(g, c, ask, once, n) {
    const pid = c.controller, p = g.playerById(pid), lib = () => zoneList(g, 'library', pid);
    let times = 0;
    for (;; times++) {
      const five = lib().slice(0, n), last = names(g, five.map((u) => g.objects.get(u)));
      if (!five.length) return null;
      if (!once(`can${times}`, () => p.life >= 1 && lib().length > n)) break;
      if (ask(`look${times}`, pid, `the top ${five.length} cards are ${last}. Pay 1 life to put them on the bottom and look at the next ones?`, [{ value: 'keep', label: 'Keep these', primary: true }, { value: 'pay', label: 'Pay 1 life' }], 1, 1, true)[0] !== 'pay') break;
      once(`pay${times}`, () => { payLife(g, p, 1); lib().push(...lib().splice(0, n)); return true; });
    }
    const top = lib().slice(0, n);
    shuffleLibrary(g, pid);
    const l = lib();
    for (const u of top) l.splice(l.indexOf(u), 1);
    l.unshift(...top);
    return `${p.name} paid ${times} life, shuffled and put the last ${top.length} cards on top`;
  },
  giftTurn(g, c) {
    const sp = g.objects.get(c.stackUid), pid = sp?.kicked && sp.giftTo;
    if (!pid || g.playerById(pid)?.lost) return null;
    (g.extraTurns ||= []).unshift(pid);
    return `${g.playerName(pid)} will take an extra turn after this one (the gift)`;
  },
  perch(g, c) {
    const p = g.playerById(c.controller), out = field(g).filter((o) => o.controller === p.id);
    for (const o of out) if (o.zone === 'battlefield') phaseOut(g, o);
    p.timeOut = { life: p.life }; // as Teferi's Protection
    return `${p.name}'s permanents phased out; until their next turn their life total can't change and they have protection from everything`;
  },
  windsOfChange(g, c) {
    const ps = inTurnOrder(g, g.turn?.active ?? c.controller), n = new Map(ps.map((p) => [p.id, zoneList(g, 'hand', p.id).length]));
    for (const p of ps) { for (const o of zone(g, 'hand', p.id)) moveObject(g, o, 'library', { by: null, quiet: true }); shuffleLibrary(g, p.id); }
    for (const p of ps) if (n.get(p.id)) drawCards(g, p.id, n.get(p.id), { by: null, source: c });
    return ps.map((p) => `${p.name} drew ${n.get(p.id)}`).join(', ');
  },
  augury(g, c, ask, once, n) {
    const pid = c.controller;
    const got = once('exile', () => zoneList(g, 'library', pid).slice(0, n).map((u) => exile(g, g.objects.get(u))).filter((o) => o?.zone === 'exile').map((o) => o.uid)).map((u) => g.objects.get(u)).filter((o) => o?.zone === 'exile');
    const [land] = pick(g, ask, 'land', pid, 'put a land card from among them onto the battlefield? (or choose none)', got.filter((o) => isLand(g, o)), 0, 1), l = land && g.cardName(land);
    const cards = {};
    for (const o of got) if (!isLand(g, o)) { cards[o.uid] = TYPES.filter((t) => isA(g, o, t === 'Kindred' ? '(?:Kindred|Tribal)' : t)); o.playableBy = { pid, turn: now(g), free: true, timed: true, castOnly: true }; }
    g.auguries = [...(g.auguries || []).filter((a) => a.turn === now(g)), { turn: now(g), pid, cards, cast: [] }];
    const all = names(g, got);
    if (land) enters(g, land, pid);
    return said([`exiled ${all}`, l && `put ${l} onto the battlefield`, `${g.playerName(pid)} may cast one spell of each card type from among them free this turn`]);
  },
  restoreAll(g, c, ask, once, types) {
    const all = zone(g, 'graveyard', c.controller).filter((o) => types.some((t) => isA(g, o, t))).sort((a, b) => isA(g, a, 'Aura') - isA(g, b, 'Aura')); // Auras last: something to enchant is there
    return all.length ? run(g, c, 'reanimate', true, { to: 'target' }, all.map((o) => o.uid)) : 'nothing to return';
  },
  countersForDamage(g, c) { const o = at(g, c.event?.uid), n = o && putCounters(g, o, '+1/+1', c.event.n, c.controller); return n ? `${g.cardName(o)} got ${n} +1/+1 counter${n === 1 ? '' : 's'}` : null; },
  copyOneOfThem(g, c, ask) {
    const them = [...new Set(c.event?.uids || [c.event?.uid])].map((u) => at(g, u)).filter(Boolean);
    const [o] = pick(g, ask, 'which', c.controller, 'create a copy of which of them?', them);
    return o ? run(g, c, 'copyToken', 1, { to: 'target' }, [o.uid]) : null;
  },
  gishath(g, c, ask, once) {
    const pid = c.controller, n = c.event?.n || 0;
    const top = zoneList(g, 'library', pid).slice(0, n).map((u) => g.objects.get(u));
    once('reveal', () => { reveal(g, c, pid, top); return true; });
    const in_ = pick(g, ask, 'dinos', pid, 'put any number of Dinosaur creature cards from among them onto the battlefield', top.filter((o) => isA(g, o, 'Creature') && typeWord(g, o, 'Dinosaur')), 0, 99);
    const s = names(g, in_);
    toBottom(g, top.filter((o) => !in_.includes(o)));
    for (const o of in_) enters(g, o, pid);
    return s ? `put ${s} onto the battlefield` : 'put nothing onto the battlefield';
  },
  manifestHands(g, c, ask, _, n) {
    const out = [], them = (c.targets || []).filter((t) => g.playerById(t) && !g.playerById(t).lost);
    const chosen = them.map((pid) => pick(g, ask, `hand${pid}`, pid, `choose ${n} cards from your hand to manifest (face-down 2/2 creatures)`, zone(g, 'hand', pid), n, n, true)); // all chosen before any is put down
    for (const [i, pid] of them.entries()) {
      const cards = chosen[i].filter((o) => o.zone === 'hand');
      const k = cards.map((o) => moveObject(g, o, 'battlefield', { by: null, faceDown: true, controller: pid, quiet: true }).obj).filter((o) => o?.zone === 'battlefield').length;
      if (k) { out.push(`${g.playerName(pid)} manifested ${k} card${k === 1 ? '' : 's'}`); drawCards(g, c.controller, k, { by: null, source: c }); }
    }
    return out.length ? `${out.join(', ')}; ${g.playerName(c.controller)} drew that many` : 'nobody manifested anything';
  },
  agitate(g, c, ask) {
    const got = inTurnOrder(g, g.turn?.active ?? c.controller).flatMap((p) => pick(g, ask, p.id, p.id, 'put two +1/+1 counters on a creature you control? It is goaded. (or choose none)', field(g).filter((o) => o.controller === p.id && isCreature(g, o)), 0, 1));
    const on = got.filter((o) => at(g, o.uid) && putCounters(g, o, '+1/+1', 2, o.controller) > 0);
    return on.length ? run(g, c, 'goad', true, { to: 'target' }, on.map((o) => o.uid)) : 'nobody put counters on a creature';
  },
  wearIt(g, c) { const o = tgt(g, c), me = src(g, c); return o && me && o.controller === c.controller && isGear(g, o) ? attachTo(g, o, me) : null; }, // Thieving Skydiver
  projectImage(g, c) {
    const { said: s, made } = entered(g, () => run(g, c, 'copyToken', 2, { to: 'target' }));
    for (const o of made) o.animated = { pt: [3, 3], types: ['Dragon'], keywords: ['flying'] };
    for (const ev of g.trig || []) if (ev.type === 'move' && made.some((o) => o.uid === ev.newUid)) ev.creature = true;
    return s;
  },
  bombard(g, c, ask, once) {
    const pid = c.controller, can = zone(g, 'graveyard', pid).filter((o) => isSpellCard(g, o));
    const x = can[Math.floor(rand() * can.length)], n = x && g.cardName(x);
    if (x) exile(g, x, { with: c.source });
    const all = zone(g, 'exile').filter((o) => o?.exiledWith === c.source);
    for (const o of all) o.playableBy = { pid, turn: now(g), free: true, copies: 1 };
    return said([n && `exiled ${n}`, all.length && `${g.playerName(pid)} may cast copies of ${names(g, all)} from exile this turn without paying`]) || 'no instant or sorcery card to exile';
  },
  casterDraws(g, c, ask, once, n) { const pid = c.event?.player; if (!g.playerById(pid) || g.playerById(pid).lost) return null; drawCards(g, pid, n, { by: null, source: c }); return `${g.playerName(pid)} drew ${n} cards`; },
  ripple(g, c, ask, once, n) {
    const pid = c.controller, name = g.card(c.event?.extra?.card)?.name;
    if (!zoneList(g, 'library', pid).length || !yes(ask, 'reveal', pid, `reveal the top ${n} cards of your library to cast any named ${name} free?`, 'Reveal', 'Don’t')) return null;
    const top = zoneList(g, 'library', pid).slice(0, n).map((u) => g.objects.get(u)), hit = top.filter((o) => g.card(o.card)?.name === name), s = names(g, top);
    reveal(g, c, pid, top);
    toBottom(g, top.filter((o) => !hit.includes(o)));
    for (const o of hit) { const x = exile(g, o); if (x?.zone === 'exile') castIt(g, c, x, { orHand: { uid: x.uid, bottom: true } }); }
    return `revealed ${s}`;
  },
  oneMoreCounter(g, c, ask) {
    const o = tgt(g, c), kinds = Object.keys(o?.counters || {}).filter((k) => o.counters[k] > 0);
    const [k] = o ? ask('kind', c.controller, `put another counter of which kind on ${g.cardName(o)}?`, kinds.map((x) => ({ value: x, label: `${x} counter` }))) : [];
    return k && putCounters(g, o, k, 1, c.controller) ? `${g.cardName(o)} got another ${k} counter` : null;
  },
  chainVeil(g, c) {
    if (!g.turn) return null;
    if (g.turn.chainVeil?.turn !== now(g)) g.turn.chainVeil = { turn: now(g), n: {} };
    g.turn.chainVeil.n[c.controller] = (g.turn.chainVeil.n[c.controller] || 0) + 1;
    return `${g.playerName(c.controller)} may activate a loyalty ability of each planeswalker they control once more this turn`;
  },
  vatImprint(g, c, ask) {
    const me = src(g, c), o = g.objects.get(c.event?.uid);
    if (!me || o?.zone !== 'graveyard') return null;
    const n = g.cardName(o);
    if (!yes(ask, 'do', c.controller, `exile ${n} with it?`, `Exile ${n}`, 'Leave it')) return null;
    const was = zone(g, 'exile').filter((x) => x?.exiledWith === me.uid);
    if (exile(g, o, { with: me.uid })?.zone !== 'exile') return null;
    const back = names(g, was);
    for (const x of was) toYard(g, x);
    return `imprinted ${n}${back ? `; ${back} went back to the graveyard` : ''}`;
  },
  vatCopy(g, c, ask) {
    const can = zone(g, 'exile').filter((x) => x?.exiledWith === c.source && !isSpellCard(g, x));
    const [o] = pick(g, ask, 'which', c.controller, 'create a copy of which card?', can);
    return o ? run(g, c, 'copyToken', 1, { to: 'target', fromExile: true, haste: true, exileAtEnd: true }, [o.uid]) : 'no card is exiled with it';
  },
  yardToBottom(g, c) { // in the order they were chosen
    const os = (c.targets || []).map((u) => g.objects.get(u)).filter((o) => o?.zone === 'graveyard'), s = names(g, os);
    for (const o of os) moveObject(g, o, 'library', { by: null, quiet: true, index: -1 });
    return s ? `put ${s} on the bottom of the library` : null;
  },
});
