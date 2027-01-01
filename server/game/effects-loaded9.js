// One-off rules of the newest precons, ninth part (cards/scripts-loaded9.js: Witherbloom Pestilence, the lifegain starter deck, Jeskai
// Striker and Sultai Arisen), by name: see FX, IFS, NUM, OK and WORDS in loaded-kit.js and how they're told in effects-loaded3.js.
import { zoneList } from './zones.js';
import { characteristics, isCreature } from './layers.js';
import { countOf, manaValueOf } from './targets-filter.js';
import { entered, late, FX, IFS, NUM, OK, WORDS, at, field, cardOf, typeOf, names, inTurnOrder, foes, zone, tilEnd } from './loaded-kit.js';
import { run, yes, pick, tgt, src, kw, isLand, exile, toHand, discard, sac, enters, toBottom, isA, said } from './effects-loaded3.js';
import { until, nonlandCard } from './effects-loaded4.js';
import { castIt, isSpellCard } from './effects-loaded6.js';
import { putAs, permanentCard } from './effects-loaded7.js';

const spellOf = (g, c) => g.objects.get(c.event?.uid);
const combat = (g) => `${g.turn?.number}:${g.turn?.combats || 0}`;

Object.assign(IFS, {
  powerIs: (g, c, n) => { const o = src(g, c); return !!o && characteristics(g, o).power === n; }, // Amalia Benavides Aguirre
  feastSolved: (g, c) => !src(g, c)?.solved && countOf(g, 'lifeGainedThisTurn', c) >= 5,
  spellAims: (g, c) => (spellOf(g, c)?.targets || []).length > 0,
  firstInstSorc: (g, c) => { const l = (g.turn?.castLog?.[c.controller] || []).filter((x) => /\b(Instant|Sorcery)\b/.test(x.type || '')); return l.length <= 1 || l[0].uid === c.event?.uid; }, // Baral and Kari Zev
});
Object.assign(NUM, {
  yoursDied: (g, c) => g.turn?.yoursDied?.[c.controller] || 0, // Gorma, the Gullet
  nontokensIn: (g, c) => g.turn?.nontokensIn?.[c.controller] || 0, // Gyome, Master Chef
  spellTargets: (g, c) => new Set(spellOf(g, c)?.targets || []).size, // Voracious Bibliophile
  fromHandOrLibrary: (g, c) => (g.turn?.fromHandOrLibrary?.[c.controller] || 0) + (g.trig || []).filter((ev) => ev.type === 'move' && ev.to === 'graveyard' && (ev.from === 'hand' || ev.from === 'library') && !ev.token && (ev.owner ?? ev.controller) === c.controller).length, // Welcome the Dead
  allYards: (g) => g.players.reduce((n, p) => n + zoneList(g, 'graveyard', p.id).length, 0), // Lord of Extinction
});
Object.assign(WORDS, {
  MvEventPower: (g, o, c) => manaValueOf(g, o) <= Math.max(0, c.event?.snap ? characteristics(g, c.event.snap).power ?? 0 : 0), // Fiendish Panda
  EnteredYard: (g, o) => o.enteredFrom === 'graveyard', // River Kelpie
  FromYard: (g, o) => o.enteredFrom === 'graveyard' || o.castFrom === 'graveyard', // Kotis, Sibsig Champion
});
Object.assign(OK, {
  sanguined: (g, x, ev) => g.objects.get(ev.uid)?.temp?.sanguine?.[x.uid] === combat(g), // Stensian Sanguinist
});
// "If you don't, create …" (Baral and Kari Zev), after a spell wasn't cast (effects.js orHand)
late.orMake = (g, p, { token, name }) => { const { made } = entered(g, () => run(g, { controller: p.id, name, targets: [] }, 'createToken', token)); for (const o of made) kw(o, 'haste'); return `${p.name} created ${token.name}`; };

Object.assign(FX, {
  sanguine(g, c) { const o = tgt(g, c); if (o) o.temp = { ...o.temp, sanguine: { ...(o.temp?.sanguine || {}), [c.source]: combat(g) } }; return null; },
  loseCounters(g, c) { for (const p of foes(g, c.controller)) { p.counters = {}; if (p.poison) p.poison = 0; } return 'each opponent lost all counters'; }, // Final Act
  landBack(g, c, ask) { const [o] = pick(g, ask, 'land', c.controller, 'return a land card from your graveyard to your hand', zone(g, 'graveyard', c.controller).filter((x) => isA(g, x, 'Land'))); const n = o && g.cardName(o); return o ? (toHand(g, o), `returned ${n}`) : 'no land card to return'; },
  witherCharm(g, c, ask) { const [o] = pick(g, ask, 'sac', c.controller, 'sacrifice a permanent to draw two cards? (or choose none)', field(g).filter((x) => x.controller === c.controller), 0, 1); return o ? said([`sacrificed ${sac(g, o)}`, run(g, c, 'draw', 2)]) : 'sacrificed nothing'; },
  deadlyBrew(g, c, ask, once) { // Deadly Brew
    const picks = inTurnOrder(g, c.controller).map((p) => [p, pick(g, ask, `sac${p.id}`, p.id, 'sacrifice a creature or planeswalker', field(g).filter((o) => o.controller === p.id && (isCreature(g, o) || isA(g, o, 'Planeswalker'))))[0]]).filter(([, o]) => o);
    const gone = once('go', () => { const mineUid = picks.find(([p]) => p.id === c.controller)?.[1]; const at0 = mineUid && { card: mineUid.card, token: !!mineUid.token, before: new Set(zoneList(g, 'graveyard', c.controller)) }; const s = picks.map(([, o]) => sac(g, o)).join(', '); return { s, mine: !!mineUid, own: at0 ? zoneList(g, 'graveyard', c.controller).filter((u) => !at0.before.has(u)) : [] }; });
    const [o] = gone.mine ? pick(g, ask, 'back', c.controller, 'return another permanent card from your graveyard to your hand? (or choose none)', zone(g, 'graveyard', c.controller).filter((x) => permanentCard(g, x) && !gone.own.includes(x.uid)), 0, 1) : [], n = o && g.cardName(o);
    if (o) toHand(g, o);
    return said([gone.s ? `sacrificed: ${gone.s}` : 'nothing sacrificed', n && `${n} went to hand`]);
  },
  feast(g, c) { tilEnd(g, c, { openYard: { types: 'Creature' } }); return `${g.playerName(c.controller)} may cast creature cards from their graveyard this turn`; }, // Case of the Uneaten Feast

  // ---- Jeskai Striker ----
  shiko(g, c) { const sp = spellOf(g, c), aims = (sp?.targets || []).some((u) => g.playerById(u) || at(g, u)); return sp?.zone === 'stack' && aims ? run(g, c, 'copyCastSpell') : run(g, c, 'draw', 1); },
  transcend(g, c) { // Transcendent Dragon
    const sp = g.objects.get(c.targets?.[0]);
    if (sp?.zone !== 'stack') return null;
    const had = new Set(zoneList(g, 'exile')), s = run(g, c, 'counter', true, { exile: true }), x = zoneList(g, 'exile').map((u) => g.objects.get(u)).find((o) => !had.has(o.uid) && o.card === sp.card);
    return said([s, x && castIt(g, c, x)]);
  },
  flourish(g, c) { // Transforming Flourish
    const o = tgt(g, c), pid = o?.controller, s = o && run(g, c, 'destroy', true);
    if (!o || at(g, o.uid)) return s;
    const { hits, rest } = until(g, pid, (x) => nonlandCard(g, x));
    for (const x of rest) exile(g, x);
    const hit = hits[0] && exile(g, hits[0]);
    return said([s, hit && castIt(g, { ...c, controller: pid }, hit)]);
  },
  freshHands(g, c, ask) { // Will of the Jeskai
    const who = inTurnOrder(g, c.controller).filter((p) => yes(ask, `p${p.id}`, p.id, 'discard your hand and draw five cards?'));
    for (const p of who) discard(g, p.id, zone(g, 'hand', p.id));
    for (const p of who) run(g, { ...c, controller: p.id }, 'draw', 5);
    return who.length ? `${who.map((p) => p.name).join(', ')} drew five cards` : 'nobody did';
  },
  baral(g, c, ask, once, token) { // Baral and Kari Zev
    const sp = spellOf(g, c), types = (sp ? typeOf(g, sp) : '').split('—')[0].match(/\b(Artifact|Battle|Creature|Enchantment|Instant|Kindred|Planeswalker|Sorcery)\b/g) || [];
    return run(g, c, 'castFromHandFree', { mvLe: sp ? manaValueOf(g, sp) - 1 : -1, kinds: types, prompt: 'cast a spell that shares a card type with it from your hand without paying its mana cost? (If you don’t, you create First Mate Ragavan)', orHand: { make: { token, name: c.name } } });
  },
  velomachus(g, c, ask, once) { // Velomachus Lorehold
    const me = src(g, c) || c.event?.snap, n = me ? characteristics(g, me).power || 0 : 0, l = zoneList(g, 'library', c.controller).slice(0, 7).map((u) => g.objects.get(u));
    const [o] = pick(g, ask, 'card', c.controller, 'cast an instant or sorcery from among them without paying its mana cost? (or choose none)', l.filter((x) => isSpellCard(g, x) && manaValueOf(g, x) <= n), 0, 1, true);
    toBottom(g, l.filter((x) => x !== o));
    const x = o && exile(g, o);
    return x ? castIt(g, c, x, { orHand: { uid: x.uid, bottom: true } }) : 'cast nothing';
  },

  // ---- Sultai Arisen ----
  afterlife(g, c) { const seen = [], back = (c.targets || []).map((u) => g.objects.get(u)).filter((o) => o?.zone === 'graveyard' && !seen.includes(o.owner) && seen.push(o.owner)).map((o) => putAs(g, o, c.controller, { types: ['Zombie'] })).filter(Boolean); return back.length ? `${names(g, back)} entered under ${g.playerName(c.controller)}'s control` : null; },
  landsBack(g, c) { const l = zone(g, 'graveyard', c.controller).filter((o) => isA(g, o, 'Land')), s = names(g, l); for (const o of l) enters(g, o, c.controller, { tapped: true }); return s ? `returned ${s} tapped` : 'no land cards to return'; }, // Will of the Sultai
  tasigur(g, c, ask) { // Tasigur, the Golden Fang
    const l = zone(g, 'graveyard', c.controller).filter((o) => nonlandCard(g, o)), them = foes(g, c.controller);
    if (!l.length || !them.length) return 'no nonland card to return';
    const pid = ask('foe', c.controller, 'which opponent chooses?', them.map((p) => ({ value: p.id, label: p.name })))[0], [o] = pick(g, ask, 'card', pid, `choose a nonland card for ${g.playerName(c.controller)} to take back from their graveyard`, l), n = o && g.cardName(o);
    if (o) toHand(g, o);
    return n ? `${g.playerName(pid)} chose ${n}: back to hand` : null;
  },
});
export { spellOf };
