// One-off rules of the newest precons, tenth part (cards/scripts-loaded10.js: Turtle Power! and the Ninja Turtles starter decks), by
// name: see FX, IFS, NUM, OK and WORDS in loaded-kit.js and how they're told in effects-loaded3.js. Sneak: mana.js and sandbox.js.
import { zoneList, millCards, shuffleLibrary } from './zones.js';
import { characteristics, isCreature } from './layers.js';
import { manaValueOf, matches } from './targets-filter.js';
import { putCounters } from './counters.js';
import { entered, late, FX, IFS, NUM, OK, WORDS, at, field, typeOf, names, inTurnOrder, foes, mine, power, zone } from './loaded-kit.js';
import { run, yes, pick, tgt, src, exile, toHand, enters, toBottom, isA, total, sac, said } from './effects-loaded3.js';
import { plays, now } from './effects-loaded4.js';
import { permanentCard } from './effects-loaded7.js';

Object.assign(IFS, {
  halfLife: (g) => g.players.some((p) => !p.lost && p.life <= (g.mode?.life ?? 20) / 2), // Game Over
  topPower: (g, c) => { const l = field(g).filter((o) => isCreature(g, o)).map((o) => [characteristics(g, o).power || 0, o.controller]), m = Math.max(...l.map(([n]) => n)); return l.some(([n, pid]) => n === m && pid === c.controller); }, // High Score
});
Object.assign(NUM, {
  targetPlus: (g, c) => tgt(g, c)?.counters?.['+1/+1'] || 0, // Study the Classics
});
Object.assign(WORDS, {
  FellNow: (g, o) => !!g.turn?.fieldToYard?.[o.uid], // "that were put there from the battlefield this turn"
  MvCountersYours: (g, o, c) => manaValueOf(g, o) <= field(g).filter((x) => x.controller === c.controller).reduce((n, x) => n + total(x), 0), // Dimension X Pizzasaur
});
Object.assign(OK, {
  counteredHit: (g, x, ev) => { const o = at(g, ev.uid); return ev.controller === x.controller && !!o && total(o) > 0; }, // Ray Fillet, Wave Warrior
  dealtCombat: (g, x, ev) => ev.uid === x.uid && ev.n > 0, // Quintessential Katana
});
// Sneak {cost}: "cast this spell for its sneak cost if you also return an unblocked attacker you control to hand during the declare
// blockers step. It enters tapped and attacking."
late.sneakers = (g, pid) => (g.turn?.step === 'blockers' && g.turn.active === pid ? field(g).filter((o) => matches(g, 'creature.you.unblocked', o, { controller: pid })) : []);

// "choose one or both. Each mode must target a different player": what each player is asked for and gets
const DUO = {
  draws: (g, c) => run(g, c, 'draw', 2),
  takes: (g, c, ask) => fromYard(g, c, ask, (o) => ['Artifact', 'Instant', 'Sorcery'].some((k) => isA(g, o, k))),
  finds: (g, c, ask) => fromYard(g, c, ask, (o) => isA(g, o, 'Creature') || isA(g, o, 'Land')),
  mutant: (g, c, ask, token) => run(g, c, 'createToken', token),
  bolsters: (g, c) => { const l = mine(g, c.controller).filter((o) => o.uid !== c.source); for (const o of l) putCounters(g, o, '+1/+1', 1, c.me); return l.length ? `a +1/+1 counter on each of ${l.length} creature${l.length === 1 ? '' : 's'}` : null; },
  grows: (g, c, ask) => { const [o] = pick(g, ask, 'grows', c.controller, 'put two +1/+1 counters on a creature you control', mine(g, c.controller)); if (o) putCounters(g, o, '+1/+1', 2, c.controller); return o && `two +1/+1 counters on ${g.cardName(o)}`; },
  freeTop: (g, c) => {
    const x = exile(g, g.objects.get(zoneList(g, 'library', c.controller)[0])), order = inTurnOrder(g, g.turn?.active), i = order.findIndex((p) => p.id === c.controller);
    const wait = i || (g.turn?.step === 'end' ? order.length : 0); // turns until their next end step
    if (x) plays(x, { pid: c.controller, turn: now(g), free: true, timed: true, ...(wait && { untilNext: true, last: now(g) + wait }) });
    return x && `${g.playerName(c.controller)} exiled ${g.cardName(x)} and may play it free until their next end step`;
  },
  treasures: (g, c) => run(g, c, 'createToken', { kind: 'Treasure', n: 2 }),
};
function fromYard(g, c, ask, fits) { const [o] = pick(g, ask, 'yard', c.controller, 'return which card from your graveyard to your hand?', zone(g, 'graveyard', c.controller).filter(fits)), n = o && g.cardName(o); if (o) toHand(g, o); return n && `${n} returned to ${g.playerName(c.controller)}'s hand`; }

Object.assign(FX, {
  duo(g, c, ask, once, modes) {
    const who = modes.map(() => null), ps = inTurnOrder(g, c.controller), all = ps.map((p) => ({ value: p.id, label: p.name }));
    const wanted = ask('modes', c.controller, 'choose one or both (each for a different player)', modes.map((m, i) => ({ value: String(i), label: m[0] })), 1, Math.min(2, ps.length)).map(Number);
    for (const i of wanted) who[i] = ask(`who${i}`, c.controller, `“${modes[i][0]}” Which player?`, all.filter((o) => !who.includes(o.value)))[0];
    return said(wanted.sort().map((i) => once(`did${i}`, () => DUO[modes[i][1]](g, { ...c, me: c.controller, controller: who[i] }, ask, modes[i][2]) || null)));
  },
  halfShell(g, c) { // Heroes in a Half Shell
    const l = (c.event?.extra?.uids || []).map((u) => at(g, u)).filter(Boolean);
    for (const o of l) putCounters(g, o, '+1/+1', 1, c.controller);
    return said([l.length && `a +1/+1 counter on ${names(g, l)}`, run(g, c, 'draw', 1)]);
  },
  newHero(g, c, ask) { // Here Comes a New Hero!
    const x = g.objects.get(c.stackUid)?.x || 0, [o] = pick(g, ask, 'who', c.controller, `create a copy of which creature with mana value ${x} or less? (or choose none)`, field(g).filter((y) => isCreature(g, y) && manaValueOf(g, y) <= x), 0, 1);
    return o ? run(g, c, 'copyToken', 1, { to: 'target' }, [o.uid]) : null;
  },
  bebop(g, c, ask) { const n = total(src(g, c) || c.event?.snap); return n && yes(ask, 'draw', c.controller, `draw ${n} card${n === 1 ? '' : 's'} and lose ${n} life?`) ? said([run(g, c, 'draw', n), run(g, c, 'loseLife', n, { to: 'you' })]) : null; },
  chopper(g, c, ask) { // Foot Chopper
    const o = at(g, src(g, c)?.attachedTo) || at(g, c.event?.uid);
    if (!o || o.controller !== c.controller || !yes(ask, 'sac', c.controller, `sacrifice ${g.cardName(o)} to draw ${power(g, o)} card${power(g, o) === 1 ? '' : 's'}?`)) return null;
    const n = power(g, o);
    return said([`sacrificed ${sac(g, o)}`, n && run(g, c, 'draw', n)]);
  },
  shredder(g, c) { // Shredder, Shadow Master
    const me = src(g, c);
    if (!me || !g.combat || !g.playerById(me.attacking)) return null;
    const hit = foes(g, c.controller).filter((p) => p.id !== me.attacking);
    for (const p of hit) for (const o of entered(g, () => run(g, c, 'copyToken', 1, { to: 'target', notLegendary: true, sacEndCombat: true }, [me.uid])).made) { o.tapped = true; o.attacking = p.id; }
    return hit.length ? `a copy attacks ${hit.map((p) => p.name).join(', ')}` : null;
  },
  shellshock(g, c) { // Shellshock
    const x = g.objects.get(c.stackUid)?.x || 0, l = (c.targets || []).filter((u) => at(g, u));
    if (!x || !l.length) return null;
    const before = l.map((u) => at(g, u).damage || 0), s = run(g, c, 'damage', x, { to: 'target' }, l), n = l.filter((u, i) => !at(g, u) || (at(g, u).damage || 0) > before[i]).length;
    return said([s, n && run(g, c, 'createToken', { kind: 'Mutagen', n })]);
  },
  footToss(g, c) { const o = tgt(g, c), t = c.targets?.[1]; if (!o || t === o.uid) return null; return said([t && run(g, { ...c, source: o.uid }, 'damage', power(g, o), { to: 'target' }, [t]), at(g, o.uid) && `sacrificed ${sac(g, o)}`]); }, // Special Move
  moleModule(g, c, ask, once) { // Mole Module
    const ids = once('mill', () => { const was = new Set(zoneList(g, 'graveyard', c.controller)); millCards(g, c.controller, 4); return zoneList(g, 'graveyard', c.controller).filter((u) => !was.has(u)); });
    const [o] = pick(g, ask, 'card', c.controller, 'put a permanent card from among them onto the battlefield? (or choose none)', ids.map((u) => g.objects.get(u)).filter((x) => x?.zone === 'graveyard' && permanentCard(g, x)), 0, 1), b = o && enters(g, o, c.controller);
    return said([`milled ${ids.length}`, b && `put ${g.cardName(b)} onto the battlefield`]);
  },
  pizza(g, c, ask) { const [o] = pick(g, ask, 'who', c.controller, 'put three +1/+1 counters on which creature? (or choose none)', field(g).filter((x) => isCreature(g, x)), 0, 1); if (o) putCounters(g, o, '+1/+1', 3, c.controller); return o ? `three +1/+1 counters on ${g.cardName(o)}` : null; },
  lesson(g, c, ask) { const ps = ask('who', c.controller, 'up to two target players each draw a card', inTurnOrder(g, c.controller).map((p) => ({ value: p.id, label: p.name })), 0, 2); return said(ps.map((pid) => run(g, { ...c, controller: pid }, 'draw', 1, { to: 'you' }))); }, // Donatello's Science Lesson
  ronin(g, c, ask, once, token) { const by = g.objects.get(c.stackUid)?.sneaked, { said: s, made } = entered(g, () => run(g, c, 'createToken', { ...token, n: 3 })); if (by && g.combat) for (const o of made) { o.tapped = true; o.attacking = by.defender; o.attackPerm = by.perm; o.blocked = false; } return s; }, // The Last Ronin's Technique
  turtleTracks(g, c, ask, once) {
    const out = [];
    for (const pid of c.targets || []) {
      const [o] = pick(g, ask, `p${pid}`, pid, 'search your library for a basic land card and put it onto the battlefield? (or choose none)', zone(g, 'library', pid).filter((x) => /\bBasic\b.*\bLand\b/.test(typeOf(g, x))), 0, 1, true);
      out.push(once(`did${pid}`, () => { const b = o && enters(g, o, pid), n = b && g.cardName(b); shuffleLibrary(g, pid); return n ? `${g.playerName(pid)} put ${n} onto the battlefield` : null; }));
    }
    return said(out);
  },
  hostFights(g, c) { const host = at(g, src(g, c)?.attachedTo), t = tgt(g, c); return host && t ? run(g, c, 'fight', 'targets', {}, [host.uid, t.uid]) : null; }, // Novel Nunchaku
  doublePower(g, c) { const o = src(g, c), n = o ? characteristics(g, o).power || 0 : 0; return n ? run(g, c, 'pump', [n, 0], { to: 'self' }) : null; }, // Casey Jones
  attitude(g, c, ask) { // Raphael, Most Attitude
    const [o] = pick(g, ask, 'card', c.controller, 'play which card exiled with Raphael this turn?', (g.zones.exile || []).map((u) => g.objects.get(u)).filter((x) => x?.exiledWith === c.source), 0, 1);
    return o ? (plays(o, { pid: c.controller, turn: now(g) }), `${g.playerName(c.controller)} may play ${g.cardName(o)} this turn`) : null;
  },
  manhole(g, c, ask) { const [o] = pick(g, ask, 'card', c.controller, 'put a card from your hand on the bottom of your library to draw a card? (or choose none)', zone(g, 'hand', c.controller), 0, 1, true); if (!o) return null; toBottom(g, [o]); return said(['put a card on the bottom', run(g, c, 'draw', 1)]); },
});
