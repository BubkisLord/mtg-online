// One-off rules of the newest precons, sixth part (cards/scripts-loaded6.js: the last Secret Lair decks), by name:
// see FX, IFS, NUM, OK and WORDS in loaded-kit.js and how they're told in effects-loaded3.js.
import { zoneList, moveObject, shuffleLibrary, becomeCopy } from './zones.js';
import { characteristics, isCreature } from './layers.js';
import { manaValueOf } from './targets-filter.js';
import { legalTargets, targetName } from './targets.js';
import { targetedParts, scriptFor, orHand } from './effects.js';
import { record } from './triggers.js';
import { putCounters } from './counters.js';
import { phaseOut } from './phasing.js';
import { rand } from './util.js';
import { goneCard } from './effects-loaded.js';
import { FX, IFS, NUM, OK, WORDS, at, field, typeOf, opt, names, inTurnOrder, foes, those, mine, power, zone, later } from './loaded-kit.js';
import { run, yes, pick, tgt, src, isLand, exile, toHand, toYard, reveal, nameIs, isA, toBottom, said } from './effects-loaded3.js';
import { top, until, nonlandCard, plays, now } from './effects-loaded4.js';

// Two players clash: each reveals the top card of their library and may put it on the bottom; `pid` wins with the greater mana value
export function clash(g, c, ask, once, id, pid, foe) {
  const won = once(`clash${id}`, () => {
    const tops = [pid, foe].map((q) => top(g, q));
    g.emit('reveal', { pid, text: `${c.name}: ${[pid, foe].map((q, k) => `${g.playerName(q)} reveals ${tops[k] ? `${g.cardName(tops[k])} (${manaValueOf(g, tops[k])})` : 'nothing'}`).join(', ')}.` }, { by: null, manual: false });
    return { won: !!tops[0] && manaValueOf(g, tops[0]) > (tops[1] ? manaValueOf(g, tops[1]) : -1), tops: tops.map((o) => o?.uid || null) };
  });
  for (const [k, q] of [pid, foe].entries()) {
    const o = won.tops[k] && g.objects.get(won.tops[k]);
    if (o?.zone === 'library' && ask(`keep${id}${k}`, q, `put ${g.cardName(o)} on the bottom of your library?`, [{ value: 'top', label: 'Leave it on top', primary: true }, { value: 'bottom', label: 'Put it on the bottom' }])[0] === 'bottom') once(`put${id}${k}`, () => { toBottom(g, [o]); return true; });
  }
  if (won.won) once(`told${id}`, () => { record(g, { type: 'clashWon', pid }); return true; });
  return won.won;
}
const isSpellCard = (g, o) => /\b(Instant|Sorcery)\b/.test(typeOf(g, o));
// "You may cast that card without paying its mana cost", from exile, and what becomes of it if you don't
const castIt = (g, c, x, more = {}, prompt = null) => run(g, c, 'castFromHandFree', { zones: ['exile'], only: [x.uid], anyOwner: true, prompt: prompt || `cast ${g.cardName(x)} without paying its mana cost?`, ...more });
// "choose a number": 0 to most
const number = (ask, id, pid, prompt, most) => Number(ask(id, pid, prompt, Array.from({ length: most + 1 }, (_, i) => ({ value: String(i), label: String(i) })))[0] || 0);

Object.assign(IFS, {
  sourceToken: (g, c, want) => !!(src(g, c) || c.event?.snap)?.token === want,
});
Object.assign(NUM, {
  library: (g, c) => zoneList(g, 'library', c.controller).length,
  slimeLess: (g, c) => -(g.objects.get(c.subject)?.counters?.slime || 0), // Toxrill
  paidIn: (g, c) => (src(g, c) || c.event?.snap)?.paidIn || 0, // Phyrexian Processor
});
Object.assign(OK, {
  youWonClash: (g, x, ev) => ev.pid === x.controller, // Marvo
  foeEntering: (g, x, ev) => { const o = at(g, ev.source); return ev.controller !== x.controller && (!o || isCreature(g, o)); }, // Aboleth Spawn
  always: () => true,
});
Object.assign(WORDS, {
  Sung: (g, o) => !!o.sung, // Song of Freyalise
  Triplet: (g, o) => nameIs(g, o, 'Gruff Triplets'),
});

Object.assign(FX, {
  notCast(g, c, ask, once, spec) { return g.objects.get(typeof spec === 'object' ? spec.uid : spec)?.zone === 'exile' ? orHand(g, g.playerById(c.controller), spec) : null; }, // a free spell with choices that was never cast
  // ---- Hatsune Miku ----
  cornucopia(g, c, ask) { const n = NUM.eventColors(g, c); return n && yes(ask, 'gain', c.controller, `gain ${n} life? (only once each turn)`, `Gain ${n} life`) ? said([FX.spend(g, c, null, null, 'cornucopia'), run(g, c, 'gainLife', n)]) : null; },
  bramble(g, c) { const o = at(g, c.event?.newUid ?? c.event?.uid); return o && run(g, c, 'copyToken', 1, { to: 'target', forPid: o.controller }, [o.uid]); }, // Bramble Sovereign
  technique(g, c) { const o = g.objects.get(c.targets?.[0]); if (o?.zone !== 'graveyard') return null; const n = manaValueOf(g, o), x = g.cardName(o); toHand(g, o); return said([`${x} went to hand`, run(g, c, 'gainLife', n)]); }, // Healing Technique
  payIn(g, c, ask) { // Phyrexian Processor: "As this artifact enters, pay any amount of life."
    const p = g.playerById(c.controller), me = src(g, c);
    if (!me || !p) return null;
    const n = number(ask, 'life', p.id, 'pay how much life?', Math.min(60, Math.max(0, p.life)));
    if (n) run(g, c, 'loseLife', n, { to: 'you' });
    me.paidIn = n;
    return `${p.name} paid ${n} life`;
  },
  sing(g, c) { // Song of Freyalise I, II
    const l = mine(g, c.controller), p = g.playerById(c.controller);
    for (const o of field(g)) if (o.controller === c.controller) delete o.sung;
    for (const o of l) o.sung = true;
    (p.emblems ||= []).push({ untilYourTurn: true, from: c.name, text: 'Until your next turn, those creatures have “{T}: Add one mana of any color.”', static: [{ grantMana: 'any', filter: 'creature.you.fxSung' }] });
    return 'creatures you control can tap for one mana of any color until your next turn';
  },

  // ---- odds and ends ----
  yennett(g, c, ask) {
    const o = top(g, c.controller);
    if (!o) return null;
    reveal(g, c, c.controller, [o]);
    if (manaValueOf(g, o) % 2 !== 1 || !nonlandCard(g, o) || !yes(ask, 'cast', c.controller, `cast ${g.cardName(o)} without paying its mana cost? If you don't, draw a card`, 'Cast it', 'Draw a card')) return run(g, c, 'draw', 1);
    const x = exile(g, o);
    return castIt(g, c, x, { orHand: { uid: x.uid, draw: true } });
  },
  copyEnteringTrigger(g, c) { const u = c.event?.uid; return g.objects.get(u)?.zone === 'stack' ? run(g, c, 'copyTrigger', true, {}, [u]) : null; }, // Aboleth Spawn
  reverseTurns(g) { g.reversed = !g.reversed; return 'the turn order is reversed'; }, // Aeon Engine
  uncharge(g, c) { const me = src(g, c); if (me) me.counters.charge = 0; return null; }, // Coalition Relic
  dazzle(g, c) { // Dazzling Sphinx
    const pid = c.event?.player, { hits, rest } = until(g, pid, (o) => isSpellCard(g, o), 1);
    toBottom(g, rest);
    const x = hits[0] && exile(g, hits[0]);
    return x ? said([`exiled ${g.cardName(x)}`, castIt(g, c, x, { orHand: { uid: x.uid, bottom: true } })]) : 'no instant or sorcery card turned up';
  },
  thirdFromTop(g, c) { const o = goneCard(g, c, ['graveyard']); if (!o) return null; moveObject(g, o, 'library', { index: 2, by: null, quiet: true }); return `${c.name} went into its owner's library third from the top`; }, // Enigma Sphinx
  words(g, c) { // Exchange of Words
    const [a, b] = (c.targets || []).map((u) => at(g, u));
    if (!a || !b || !src(g, c)) return null;
    const box = (o) => (o.words && at(g, o.words.by) ? { card: o.words.card, token: o.words.token, face: o.words.face } : { card: o.copied?.card || o.card, token: o.copied ? o.copied.token || null : o.token || null, face: (o.copied || o).face || 0 });
    const [x, y] = [box(a), box(b)];
    a.words = { by: c.source, ...y }; b.words = { by: c.source, ...x };
    return `${g.cardName(a)} and ${g.cardName(b)} exchanged their text boxes`;
  },
  fatespinner(g, c, ask) { // "that player chooses draw step, main phase, or combat phase"
    const p = g.playerById(g.turn.active), [v] = ask('skip', p.id, 'skip which this turn?', [{ value: 'draw', label: 'Draw step' }, { value: 'main', label: 'Main phases' }, { value: 'combat', label: 'Combat phases' }]);
    g.turn.skipPart = v;
    return `${p.name} skips their ${{ draw: 'draw step', main: 'main phases', combat: 'combat phases' }[v]} this turn`;
  },
  inniaz(g, c, ask) { // "each player gains control of a nonland permanent of your choice controlled by the player to their right"
    const ps = inTurnOrder(g, c.controller), out = [], moves = ps.map((p, i) => { const right = ps[(i + ps.length - 1) % ps.length]; return [p, right.id === p.id ? null : pick(g, ask, p.id, c.controller, `which of ${right.name}'s nonland permanents does ${p.name} gain control of?`, field(g).filter((o) => o.controller === right.id && !isLand(g, o)))[0]]; });
    for (const [p, o] of moves) if (o) { run(g, { ...c, controller: p.id }, 'gainControl', true, { to: 'target' }, [o.uid]); out.push(`${p.name} gained control of ${g.cardName(o)}`); }
    return said(out);
  },
  infiltrate(g, c) { // Jeskai Infiltrator: itself and the top card exiled, shuffled and manifested
    const me = src(g, c);
    if (!me) return null;
    const pile = [exile(g, me, { faceDown: true }), top(g, c.controller) && exile(g, top(g, c.controller), { faceDown: true })].filter((x) => x?.card);
    if (pile.length === 2 && rand() < 0.5) pile.reverse();
    for (const x of pile) moveObject(g, x, 'battlefield', { by: null, faceDown: true, controller: c.controller, quiet: true });
    return `${g.playerName(c.controller)} manifested ${pile.length} cards`;
  },
  vacuum(g, c) { const pid = c.targets?.[0], l = field(g).filter((o) => o.isCommander && o.controller === pid), n = names(g, l); for (const o of l) moveObject(g, o, 'command', { by: null, quiet: true }); return n ? `${n} went back to the command zone` : null; }, // Leadership Vacuum
  clashDefender(g, c, ask, once) { const a = src(g, c) || c.event?.snap, foe = c.event?.player || c.event?.defender || a?.attacking; return g.playerById(foe) ? (clash(g, c, ask, once, 'm', c.controller, foe) ? 'won the clash' : 'didn’t win the clash') : null; },
  predicament(g, c, ask) { // Master of Predicaments
    const foe = c.event?.player, [o] = pick(g, ask, 'card', c.controller, 'choose a card in your hand', zone(g, 'hand', c.controller), 1, 1, true);
    if (!o || !g.playerById(foe)) return null;
    const big = ask('guess', foe, `${g.playerName(c.controller)} chose a card in their hand. Is its mana value greater than 4?`, [{ value: 'yes', label: 'Greater than 4' }, { value: 'no', label: '4 or less' }])[0] === 'yes';
    const right = big === manaValueOf(g, o) > 4;
    if (right) return `${g.playerName(foe)} guessed right`;
    return said([`${g.playerName(foe)} guessed wrong`, run(g, c, 'castFromHandFree', { only: [o.uid] })]);
  },
  oubliette(g, c) { const o = tgt(g, c); if (!o || !src(g, c)) return null; const n = g.cardName(o); phaseOut(g, o); o.phaseHold = { until: c.source }; return `${n} phased out until ${c.name} leaves the battlefield`; },
  mischief(g, c) { // Planeswalker's Mischief
    const pid = c.targets?.[0], h = zone(g, 'hand', pid), o = h[Math.floor(rand() * h.length)];
    if (!o) return null;
    reveal(g, c, pid, [o]);
    if (!isSpellCard(g, o)) return 'it is not an instant or sorcery card';
    const x = exile(g, o);
    plays(x, { pid: c.controller, turn: now(g), whileExiled: true, free: true });
    later(g, c, 'end', [{ fx: 'mischiefEnd', arg: x.uid }], 'the exiled card goes back to its owner’s hand if you haven’t cast it');
    return `exiled ${g.cardName(x)}, castable without paying its mana cost`;
  },
  mischiefEnd(g, c, ask, once, u) { const o = g.objects.get(u); if (o?.zone !== 'exile') return null; const n = g.cardName(o); delete o.playableBy; toHand(g, o); return `${n} went back to its owner's hand`; },
  transfusion(g, c, ask, once, token) { // Profane Transfusion
    const [a, b] = (c.targets || []).map((t) => g.playerById(t)).filter(Boolean);
    if (!a || !b) return null;
    const la = a.life, lb = b.life, x = Math.abs(la - lb);
    if (a.life !== lb) { run(g, { ...c, controller: a.id }, lb > la ? 'gainLife' : 'loseLife', Math.abs(lb - la), { to: 'you' }); run(g, { ...c, controller: b.id }, la > lb ? 'gainLife' : 'loseLife', Math.abs(la - lb), { to: 'you' }); }
    return said([`${a.name} and ${b.name} exchanged life totals`, run(g, c, 'createToken', { ...token, pt: [x, x] })]);
  },
  psychicBattle(g, c, ask) {
    const sp = g.objects.get(c.event?.spell);
    if (sp?.zone !== 'stack' || !sp.targets?.length) return null;
    const tops = inTurnOrder(g, c.controller).map((p) => [p, top(g, p.id)]).filter(([, o]) => o), most = Math.max(-1, ...tops.map(([, o]) => manaValueOf(g, o))), best = tops.filter(([, o]) => manaValueOf(g, o) === most);
    const told = tops.map(([p, o]) => `${p.name}: ${g.cardName(o)} (${manaValueOf(g, o)})`).join(', ');
    if (best.length !== 1) return `revealed ${told}; a tie, so nothing changes`;
    const parts = targetedParts(scriptFor(g, sp)), [[who]] = best, name = sp.ability ? `${sp.ability.name || g.cardName(sp)}'s ability` : g.cardName(sp);
    if (parts.length !== 1 || parts[0].target2) return `revealed ${told}; ${name} keeps its targets`;
    const legal = legalTargets(g, { ...sp, ...(sp.ability && { sourceUid: sp.ability.source, event: sp.ability.event }) }, parts[0], sp.controller), n = sp.targets.length;
    const got = ask('new', who.id, `choose ${n > 1 ? `${n} new targets` : 'a new target'} for ${name} (none: leave it as it is)`, legal.map((v) => ({ value: v, label: targetName(g, v), card: g.objects.get(v)?.card })), 0, n);
    if (got.length !== n) return `revealed ${told}; ${name} keeps its targets`;
    const was = sp.targets;
    sp.targets = got;
    for (const t of got) if (!was.includes(t) && at(g, t)) record(g, { type: 'targeted', uid: t, by: sp.controller, spell: sp.uid });
    return `revealed ${told}; ${name} now targets ${got.map((t) => targetName(g, t)).join(', ')}`;
  },
  shuffleYours(g, c) { shuffleLibrary(g, c.controller); return `${g.playerName(c.controller)} shuffled their library`; },
  // Space Beleren: a creature with no sector has its controller choose one
  sectors(g, c, ask) {
    const sorted = [];
    for (const p of inTurnOrder(g, c.controller)) {
      const l = mine(g, p.id).filter((o) => !o.sector), a = pick(g, ask, `a${p.id}`, p.id, 'which of your creatures go in the alpha sector?', l, 0, 99);
      const b = pick(g, ask, `b${p.id}`, p.id, 'which go in the beta sector? (the rest go in the gamma sector)', l.filter((o) => !a.includes(o)), 0, 99);
      sorted.push(...l.map((o) => [o, a.includes(o) ? 'alpha' : b.includes(o) ? 'beta' : 'gamma']));
    }
    for (const [o, s] of sorted) o.sector = s;
    return null;
  },
  sectorLock(g) { g.turn.sectorLock = g.turn.number; return 'creatures in each sector can be blocked this turn only by creatures in the same sector'; },
  sector(g, c, ask, once, what) {
    const all = field(g).filter((o) => isCreature(g, o)), [s] = ask('s', c.controller, 'choose a sector', ['alpha', 'beta', 'gamma'].map((v) => ({ value: v, label: `${v[0].toUpperCase()}${v.slice(1)}: ${names(g, all.filter((o) => o.sector === v)) || 'empty'}` }))), l = all.filter((o) => o.sector === s).map((o) => o.uid);
    return l.length ? run(g, c, what, what === 'destroy' ? true : 1, { to: 'target' }, l) : null;
  },
  thief(g, c, ask) { // Thief of Sanity
    const foe = c.event?.player, three = zoneList(g, 'library', foe).slice(0, 3).map((u) => g.objects.get(u)), [o] = pick(g, ask, 'card', c.controller, 'exile which card face down? (the rest go to their graveyard)', three, 1, 1, true);
    if (!o) return null;
    const x = exile(g, o, { faceDown: true });
    Object.assign(x, { faceDown: true, revealedTo: [c.controller] });
    plays(x, { pid: c.controller, turn: now(g), whileExiled: true, anyMana: true, castOnly: true });
    for (const y of three) if (y !== o) toYard(g, y);
    return `exiled a card of ${g.playerName(foe)}'s face down`;
  },
  timeStop(g) { g.endingTurn = true; return 'the turn ends'; }, // once this has resolved (turns.js finishCombatEnd)
  drifter(g, c) { // Vesuvan Drifter
    const o = top(g, c.controller), me = src(g, c);
    if (!o) return null;
    reveal(g, c, c.controller, [o]);
    return me && isA(g, o, 'Creature') ? becomeCopy(g, me, o, { until: 'eot', keywords: ['flying'] }, c.controller) : null;
  },
});
export { castIt, number, isSpellCard };
