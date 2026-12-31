// One-off rules of the newest precons, fifth part (cards/scripts-loaded5.js: the starter decks and the first Secret Lair decks), by name:
// see FX, IFS, NUM, OK and WORDS in loaded-kit.js and how they're told in effects-loaded3.js.
import { zoneList, drawCards, shuffleLibrary } from './zones.js';
import { characteristics, isCreature } from './layers.js';
import { matches, manaValueOf, typeWord } from './targets-filter.js';
import { legalTargets, targetName } from './targets.js';
import { targetedParts, scriptFor } from './effects.js';
import { copyFor } from './demonstrate.js';
import { record } from './triggers.js';
import { putCounters } from './counters.js';
import { payGeneric } from './effects-me2.js';
import { auraHome } from './effects-precon.js';
import { goneCard } from './effects-loaded.js';
import { FX, IFS, NUM, OK, at, field, typeOf, names, inTurnOrder, foes, those, mine, power, zone, entered, later } from './loaded-kit.js';
import { run, yes, pick, tgt, src, kw, rule, isLand, exile, toHand, toYard, sac, reveal, enters, isA, toBottom, said } from './effects-loaded3.js';
import { top, until, nonlandCard, plays, now } from './effects-loaded4.js';

const CLASSES = ['Cleric', 'Rogue', 'Warrior', 'Wizard'];
const eventSpell = (g, c) => g.objects.get(c.event?.uid);
const cardIs = (g, o, w) => typeWord(g, { ...o, zone: o.zone }, w);
const spare = (o, more) => { o.temp = { ...o.temp, ...more }; return o; };
// distinct names among your permanents that fit
const differentNames = (g, c, f) => new Set(those(g, f, c).map((o) => characteristics(g, o).name)).size;
// The spell copied for `who` onto one target
export function copyOnto(g, sp, pid, t) {
  const cp = copyFor(g, sp, g.playerById(pid), g.cardName(sp));
  cp.targets = [t];
  if (at(g, t)) record(g, { type: 'targeted', uid: t, by: pid, spell: cp.uid });
  return cp;
}
// The creatures a spell with this one target could have had instead
export const couldTarget = (g, sp, pid) => { const parts = targetedParts(scriptFor(g, sp)); return parts.length === 1 && !parts[0].target2 ? legalTargets(g, { ...sp, controller: pid }, parts[0], pid) : []; };
export const onlyTarget = (sp) => { const t = [...new Set(sp?.targets || [])]; return t.length === 1 ? t[0] : null; };
// "exile [any number of cards with that name from] its controller's graveyard, hand, and library": how many came from the hand
function wipeName(g, pid, name) {
  const got = ['graveyard', 'hand', 'library'].flatMap((z) => zone(g, z, pid).filter((o) => g.cardName(o) === name).map((o) => [z, o]));
  for (const [, o] of got) exile(g, o);
  shuffleLibrary(g, pid);
  return { all: got.length, hand: got.filter(([z]) => z === 'hand').length };
}

Object.assign(IFS, {
  named: (g, c, [name, n]) => those(g, 'creature.you', c).filter((o) => characteristics(g, o).name === name).length >= n, // Biovisionary
  differentNames: (g, c, [f, n]) => differentNames(g, c, f) >= n, // Liliana's Contract, Maze's End
  happily: (g, c) => { // Happily Ever After
    const mineNow = field(g).filter((o) => o.controller === c.controller), p = g.playerById(c.controller);
    const colors = new Set(mineNow.flatMap((o) => characteristics(g, o).colors || [])), lines = [...mineNow.map((o) => characteristics(g, o).type), ...zone(g, 'graveyard', p.id).map((o) => typeOf(g, o))].join(' ');
    return colors.size >= 5 && ['Artifact', 'Battle', 'Creature', 'Enchantment', 'Instant', 'Kindred', 'Land', 'Planeswalker', 'Sorcery'].filter((t) => new RegExp(`\\b${t}\\b`).test(lines)).length >= 6 && p.life >= (g.mode?.life ?? 40);
  },
  aimedAtMeAlone: (g, c) => onlyTarget(eventSpell(g, c)) === c.source, // Zada, Mirrorwing Dragon
  aimedAtOneYours: (g, c) => { const o = at(g, onlyTarget(eventSpell(g, c))); return !!o && o.controller === c.controller && isCreature(g, o); }, // Frontline Heroism
});
Object.assign(NUM, {
  otherGates: (g, c) => those(g, 'land.you.Gate.other', c).length, // Baldur's Gate
  sacrificedMvPlus2: (g, c) => 2 + (g.objects.get(c.stackUid)?.sacrificed || []).reduce((n, x) => n + (x.mv ?? 0), 0), // Broadside Bombardiers
});
Object.assign(OK, {
  aimedAtYou: (g, x, ev) => ev.pid === x.controller && ev.by !== x.controller, // Unsettled Mariner: "whenever you … become the target"
});

Object.assign(FX, {
  // ---- the starter decks ----
  // Test of Talents, Invasive Surgery: the spell countered, every card with its name exiled, and a card drawn for each from the hand
  counterName(g, c, ask, once, arg) {
    const sp = g.objects.get(c.targets?.[0]);
    if (sp?.zone !== 'stack') return null;
    const pid = sp.controller, name = g.cardName(sp), s = run(g, c, 'counter', true, {}), ok = !arg?.delirium || new Set(zone(g, 'graveyard', c.controller).flatMap((o) => (typeOf(g, o).match(/\b(Artifact|Battle|Creature|Enchantment|Instant|Kindred|Land|Planeswalker|Sorcery)\b/g) || []))).size >= 4;
    if (!ok) return s;
    const n = wipeName(g, pid, name);
    if (arg?.draw && n.hand) drawCards(g, pid, n.hand, { by: null, source: c });
    return said([s, `exiled ${n.all} card${n.all === 1 ? '' : 's'} named ${name}`]);
  },
  // Cry of the Carnarium: creature cards that died this turn are exiled, and so is any creature that would die later in it
  carnarium(g) {
    const got = g.players.flatMap((p) => zone(g, 'graveyard', p.id)).filter((o) => g.turn?.fieldToYard?.[o.uid] && isA(g, o, 'Creature'));
    for (const o of got) exile(g, o);
    if (g.turn) g.turn.allDieExiled = g.turn.number;
    return got.length ? `exiled ${names(g, got)}` : null;
  },
  cling(g, c) { const o = g.objects.get(c.targets?.[0]); if (o?.zone !== 'graveyard') return null; const cr = isA(g, o, 'Creature'), n = g.cardName(o); exile(g, o); return said([`exiled ${n}`, cr ? run(g, c, 'gainLife', 3) : run(g, c, 'draw', 1)]); }, // Cling to Dust

  // ---- 20 Ways to Win ----
  oneColorMana(g, c, ask, once, num) { // "Add X mana of any one color"
    const n = NUM[num](g, c);
    if (!n) return 'no mana to add';
    const [k] = ask('color', c.controller, `add ${n} mana of which color?`, [['W', 'White'], ['U', 'Blue'], ['B', 'Black'], ['R', 'Red'], ['G', 'Green']].map(([value, label]) => ({ value, label })));
    return run(g, c, 'addMana', `{${k}}`.repeat(n));
  },
  // "return this card to the battlefield at the beginning of the next end step" (Ghoulish Impetus): an Aura is asked what it enchants
  backAtEnd(g, c) { const o = goneCard(g, { ...c, event: null }, ['graveyard']) || zone(g, 'graveyard', c.controller).reverse().find((x) => g.cardName(x) === c.name); if (!o) return null; later(g, c, 'end', [{ fx: 'returnUid', arg: o.uid }], 'returns to the battlefield'); return `${g.cardName(o)} returns at the beginning of the next end step`; },
  returnUid(g, c, ask, once, u) { const o = g.objects.get(u), b = o?.zone === 'graveyard' && enters(g, o, o.owner); if (b && /\bAura\b/.test(typeOf(g, b))) auraHome(g, b, c.name); return b ? `${g.cardName(b)} returned to the battlefield` : null; },
  // Kynaios and Tiro: each player may put a land from their hand onto the battlefield, then each opponent who didn't draws
  kynaios(g, c, ask) {
    const got = inTurnOrder(g, c.controller).map((p) => [p, pick(g, ask, p.id, p.id, `put a land card from your hand onto the battlefield? (${p.id === c.controller ? 'or choose none' : 'or choose none and draw a card'})`, zone(g, 'hand', p.id).filter((o) => isLand(g, o)), 0, 1, true)[0]]);
    const n = got.filter(([, o]) => o).map(([p, o]) => `${p.name} put ${g.cardName(o)} onto the battlefield`);
    for (const [p, o] of got) if (o) enters(g, o, p.id);
    for (const [p, o] of got) if (!o && p.id !== c.controller) drawCards(g, p.id, 1, { by: null, source: c });
    return said(n) || 'nobody put a land onto the battlefield';
  },
  mayael(g, c) {
    const most = () => Math.max(0, ...mine(g, c.controller).map((o) => power(g, o))), out = [];
    if (most() >= 5) { for (const o of mine(g, c.controller)) putCounters(g, o, '+1/+1', 1, c.controller); out.push('a +1/+1 counter on each creature'); }
    if (most() >= 10) out.push(run(g, c, 'gainLife', 10));
    if (most() >= 20) out.push(run(g, c, 'winGame'));
    return said(out);
  },

  // ---- Everyone's Invited! ----
  everyType(g, c) { const o = tgt(g, c); return o && spare(o, { everyType: true, noTypes: false }) && `${g.cardName(o)} is every creature type this turn`; },
  noTypes(g, c) { const o = tgt(g, c); return o && spare(o, { noTypes: true, everyType: false }) && `${g.cardName(o)} has no creature types this turn`; },
  // Brenard: the creature exiled, and a 1/1 Food Golem artifact copy of it made
  brenard(g, c) {
    const o = goneCard(g, c, ['graveyard']), x = o && exile(g, o);
    if (!x) return null;
    const { made } = entered(g, () => run(g, c, 'copyToken', 1, { to: 'target', fromExile: true, pt: [1, 1] }, [x.uid]));
    for (const t of made) { t.addTypes = [...(t.addTypes || []), 'Artifact', 'Food', 'Golem']; t.gainedActivated = [...(t.gainedActivated || []), { cost: '{2}, {T}, sacrifice', text: '{2}, {T}, Sacrifice this token: You gain 3 life.', do: [{ gainLife: 3 }] }]; }
    return `exiled ${g.cardName(x)}; created a 1/1 Food Golem copy of it`;
  },
  // Bruse Tarl: the top card exiled; a land makes an Ox, anything else may be cast until the end of your next turn
  bruse(g, c, ask, once, token) { const o = top(g, c.controller), x = o && exile(g, o); if (!x) return null; if (isLand(g, x)) return said([`exiled ${g.cardName(x)}`, run(g, c, 'createToken', token)]); plays(x, { pid: c.controller, turn: now(g), untilNext: true }); return `exiled ${g.cardName(x)}, castable until the end of ${g.playerName(c.controller)}'s next turn`; },
  // "Look at the top N cards. You may reveal [one of each of these kinds | up to M cards of these kinds] … into your hand", the rest on the bottom
  recruit(g, c, ask, once, { n, kinds = CLASSES, max = null }) {
    const pid = c.controller, cards = zoneList(g, 'library', pid).slice(0, n).map((u) => g.objects.get(u)), got = [];
    if (max) got.push(...pick(g, ask, 'which', pid, `reveal up to ${max} ${kinds.join(', ')} cards and put them into your hand`, cards.filter((o) => kinds.some((k) => cardIs(g, o, k))), 0, max, true));
    else for (const k of kinds) got.push(...pick(g, ask, k, pid, `reveal a ${k} card and put it into your hand? (or choose none)`, cards.filter((o) => !got.includes(o) && cardIs(g, o, k)), 0, 1, true));
    const rest = cards.filter((o) => !got.includes(o)), s = names(g, got);
    reveal(g, c, pid, got);
    for (const o of got) toHand(g, o);
    toBottom(g, rest);
    return s ? `${s} went to hand` : 'nothing was taken';
  },
  mayExileFromYard(g, c, ask) { const [o] = pick(g, ask, 'card', c.controller, 'exile a creature card from your graveyard? (or choose none)', zone(g, 'graveyard', c.controller).filter((x) => isA(g, x, 'Creature')), 0, 1), n = o && g.cardName(o); if (!o) return null; exile(g, o); return said([`exiled ${n}`, run(g, c, 'exile', true, { to: 'target' })]); }, // Masked Vandal
  // Realmbreaker: "Put a land card from their graveyard onto the battlefield tapped under your control. It gains 'If this land would leave the battlefield, exile it…'"
  realmbreaker(g, c, ask) {
    const [o] = pick(g, ask, 'land', c.controller, 'put which land card from their graveyard onto the battlefield tapped under your control?', zone(g, 'graveyard', c.targets?.[0] ?? c.controller).filter((x) => isLand(g, x))), b = o && enters(g, o, c.controller, { tapped: true });
    if (b) b.unearthed = true; // it goes to exile wherever it would go
    return b ? `${g.cardName(b)} entered tapped under ${g.playerName(c.controller)}'s control` : null;
  },
  velisVel(g, c) { const l = mine(g, c.targets?.[0]); for (const o of l) spare(o, { everyType: true, noTypes: false }); return l.length ? run(g, c, 'pump', [0, 1], { to: 'target' }, l.map((o) => o.uid)) : null; }, // Shields of Velis Vel
  // Stick Together: each player keeps up to one each of Cleric, Rogue, Warrior and Wizard
  party(g, c, ask) {
    const keep = [];
    for (const p of inTurnOrder(g, c.controller)) for (const k of CLASSES) keep.push(...pick(g, ask, `${p.id}${k}`, p.id, `choose the ${k} in your party (every creature not in it is sacrificed)`, mine(g, p.id).filter((o) => !keep.includes(o) && typeWord(g, o, k)), 0, 1));
    const gone = field(g).filter((o) => isCreature(g, o) && !keep.includes(o));
    for (const o of gone) sac(g, o);
    return gone.length ? `${gone.length} creature${gone.length > 1 ? 's were' : ' was'} sacrificed` : null;
  },
  bears(g, c) { const t = tgt(g, c), l = t ? mine(g, c.controller).filter((o) => power(g, o) >= 4 && o !== t).map((o) => [o.uid, power(g, o)]) : []; return said(l.map(([u, n]) => run(g, { ...c, source: u }, 'damage', n, { to: 'target' }, [t.uid]))); }, // The Bears of Littjara III
  // Unsettled Mariner: "counter that spell or ability unless its controller pays {1}"
  taxOne(g, c, ask) {
    const sp = g.objects.get(c.event?.spell);
    if (sp?.zone !== 'stack') return null;
    const p = g.playerById(sp.controller);
    if (p && yes(ask, 'pay', p.id, `pay {1}, or ${sp.ability ? 'the ability' : g.cardName(sp)} is countered`, 'Pay {1}', 'Don’t pay') && payGeneric(g, p, 1)) return `${p.name} paid {1}`;
    return run(g, c, 'counter', true, {}, [sp.uid]);
  },

  // ---- Goblin Storm ----
  // "copy that spell for each other creature you control that the spell could target. Each copy targets a different one of those creatures." (whose: the caster's)
  copyAround(g, c) {
    const sp = eventSpell(g, c), pid = sp?.controller;
    if (sp?.zone !== 'stack') return null;
    const l = couldTarget(g, sp, pid).filter((u) => u !== c.source && at(g, u)?.controller === pid && isCreature(g, at(g, u)));
    for (const u of l) copyOnto(g, sp, pid, u);
    return l.length ? `copied ${g.cardName(sp)} for ${l.map((u) => targetName(g, u)).join(', ')}` : null;
  },
  // Frontline Heroism: a Soldier with haste, and a copy of the spell on it
  heroism(g, c, ask, once, token) {
    const sp = eventSpell(g, c), { said: s, made } = entered(g, () => run(g, c, 'createToken', token));
    const t = made.find((o) => sp?.zone === 'stack' && couldTarget(g, sp, c.controller).includes(o.uid));
    if (t) copyOnto(g, sp, c.controller, t.uid);
    return said([s, t && `copied ${g.cardName(sp)} for it`]);
  },
  attackingToken(g, c, ask, once, token) { const { said: s, made } = entered(g, () => run(g, c, 'createToken', token)); for (const o of made) rule(o, 'mustAttack'); return s; }, // Howlsquad Heavy: "That token attacks this combat if able."
  hastyTokens(g, c, ask, once, token) { const { said: s, made } = entered(g, () => run(g, c, 'createToken', token)); for (const o of made) kw(o, 'haste'); return s; }, // Siege-Gang Lieutenant
  gutter(g, c, ask) { // Redcap Gutter-Dweller
    const [o] = pick(g, ask, 'who', c.controller, 'sacrifice another creature? (or choose none)', mine(g, c.controller).filter((x) => x.uid !== c.source), 0, 1);
    if (!o) return null;
    const me = src(g, c);
    return said([`sacrificed ${sac(g, o)}`, me && putCounters(g, me, '+1/+1', 1, c.controller) && `a +1/+1 counter on ${g.cardName(me)}`, run(g, c, 'impulse', 1)]);
  },
  hordemaster(g, c) { const o = top(g, c.controller), x = o && exile(g, o); if (!x) return null; const ok = isA(g, x, 'Creature') && cardIs(g, x, 'Goblin'); if (ok) plays(x, { pid: c.controller, turn: now(g), untilNext: true }); return `exiled ${g.cardName(x)}${ok ? ', castable until the end of their next turn' : ''}`; }, // Rundvelt Hordemaster
  wisps(g, c) { const o = tgt(g, c); return o && spare(o, { setColors: ['R'] }) && `${g.cardName(o)} is red this turn`; }, // Crimson Wisps
  // Glimpse the Impossible: three cards to play this turn; whatever is left becomes Eldrazi Spawn at the next end step
  glimpse(g, c, ask, once, token) {
    const got = [1, 2, 3].map(() => top(g, c.controller) && exile(g, top(g, c.controller))).filter(Boolean);
    for (const x of got) plays(x, { pid: c.controller, turn: now(g) });
    later(g, c, 'end', [{ fx: 'glimpseEnd', arg: { uids: got.map((x) => x.uid), token } }], 'the exiled cards that remain go to the graveyard, with an Eldrazi Spawn for each');
    return `exiled ${names(g, got)}, playable this turn`;
  },
  glimpseEnd(g, c, ask, once, { uids, token }) { const l = uids.map((u) => g.objects.get(u)).filter((o) => o?.zone === 'exile'); for (const o of l) toYard(g, o); return l.length ? said([`${l.length} card${l.length > 1 ? 's' : ''} went to the graveyard`, run(g, c, 'createToken', { ...token, n: l.length })]) : null; },
  // Goblin Negotiation: X damage, and a Goblin for each point past what was lethal
  negotiate(g, c, ask, once, token) {
    const o = tgt(g, c), x = g.objects.get(c.stackUid)?.x || 0;
    if (!o || !x) return null;
    const left = Math.max(0, characteristics(g, o).toughness - (o.damage || 0)), s = run(g, c, 'damage', x), extra = /prevented/.test(s || '') ? 0 : Math.max(0, x - left);
    return said([s, extra && run(g, c, 'createToken', { ...token, n: extra })]);
  },
});
export { CLASSES, differentNames, wipeName, plays, until, nonlandCard, foes };
