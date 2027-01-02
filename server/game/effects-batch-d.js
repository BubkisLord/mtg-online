// What the cards of cards/scripts-batch-d.js need beyond the usual effects (2 Jan 2027), by name: FX, IFS, NUM, OK and WORDS in
// loaded-kit.js, told as in effects-loaded3.js. First the rules other modules ask about, then the one-off effects.
import { zoneList, moveObject, shuffleLibrary, drawCards, millCards, searchOptions, searchPut, setController, cloneOptions } from './zones.js';
import { allStatics, characteristics, isCreature, scriptOf } from './layers.js';
import { manaAbilitiesOf } from './mana.js';
import { manaValueOf, matches, typeWord } from './targets-filter.js';
import { putCounters } from './counters.js';
import { record, checkIf } from './triggers.js';
import { searchBlocked } from './effects.js';
import { giveSpell } from './effects-loaded.js';
import { auraHome } from './effects-precon.js';
import { copyFor, retarget } from './demonstrate.js';
import { scriptByName } from '../cards/registry.js';
import { rand } from './util.js';
import { entered, FX, IFS, NUM, OK, WORDS, at, field, names, foes, inTurnOrder, later, mine, those, tilEnd, typeOf, zone } from './loaded-kit.js';
import { run, yes, pick, src, exile, toHand, toYard, sac, discard, reveal, enters, isLand, isA, said } from './effects-loaded3.js';
import { plays, now } from './effects-loaded4.js';

const TYPES = ['Artifact', 'Battle', 'Creature', 'Enchantment', 'Instant', 'Kindred', 'Land', 'Planeswalker', 'Sorcery'];
const pname = (g, pid) => g.playerName(pid);
const many = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
// a spell's mana value on the stack, what X is included; of one that has left it, its card's
const spellMv = (g, c) => {
  const o = g.objects.get(c.event?.uid), card = o && g.card(o.card);
  return o ? manaValueOf(g, o) + (o.zone === 'stack' ? o.x || 0 : 0) * (String(card?.faces?.[o.face || 0]?.cost ?? card?.cost ?? '').match(/\{X\}/g) || []).length : 0;
};

// ---------------- rules ----------------
// "… it deals that much damage plus an amount of damage equal to the number of fire counters on this enchantment" (Fated Firepower)
export const firesPlus = (g, pid) => allStatics(g).reduce((n, s) => n + (s.foesPlusCounters && s.controller === pid ? at(g, s.source)?.counters?.[s.foesPlusCounters] || 0 : 0), 0);
// "Double all damage that sources you control of the chosen type would deal." (Collective Inferno): a permanent, a spell, or what it was
export const kindTwice = (g, src, pid, n) => allStatics(g).reduce((k, s) => { const t = s.doubleChosenKind && s.controller === pid && g.objects.get(s.source)?.chosenType; return t && typeWord(g, src, t) ? k * 2 : k; }, n);
// "Combat damage that would be dealt by creatures you control can't be prevented." (Questing Beast): asked about a source
export function combatSure(g) {
  const st = allStatics(g).filter((s) => s.combatSure);
  return (o) => !!o && st.some((s) => matches(g, s.combatSure, o, { controller: s.controller, source: s.source }));
}
// "each opponent can't block with more than one creature this combat" (Mirri, Weatherlight Duelist)
export function duelistHolds(g, o) {
  const d = g.turn?.duel;
  if (d?.turn !== now(g) || d.combat !== g.turn.combats || !d.pids.some((pid) => pid !== o.controller)) return null;
  const other = field(g).find((x) => x !== o && x.controller === o.controller && x.blocking);
  return other ? `its controller can block with only one creature this combat (${g.cardName(other)} does)` : null;
}
// Ultima, Origin of Oblivion: a land that "loses all land types and abilities" while it has a blight counter on it
export const blighted = (o) => !!o?.blighted && o.counters?.blight > 0;
// "Each player who has cast a nonartifact spell this turn can't cast additional nonartifact spells." (Ethersworn Canonist)
export const artifactsOnly = (g, pid, type) => (!/\bArtifact\b/.test(type || '') && seen(g, 'nonartifact')[pid] > 0 && allStatics(g).some((s) => s.oneNonartifact) ? 'no more than one nonartifact spell each turn (Ethersworn Canonist)' : null);
// "You can't cast ~ unless an opponent lost life this turn." (Rakdos, Lord of Riots): { castOnlyIf: { if, text } }
export const castOnlyIf = (g, pid, script) => (script?.castOnlyIf && !checkIf(g, script.castOnlyIf.if, { controller: pid, source: null }) ? script.castOnlyIf.text : null);
// "If that mana is spent on an instant or sorcery spell, that spell can't be countered." (Boseiju): { manaTap: [{ safeFor: types }] }
export const paidSafe = (g, sp, face, from) => (from || []).some((u) => {
  const s = at(g, u), types = s && scriptOf(g, s)?.manaTap && manaAbilitiesOf(g, s).find((m) => m.safeFor)?.safeFor, card = g.card(sp.card);
  return !!types && types.some((t) => new RegExp(`\\b${t}\\b`).test(card?.faces?.[face || 0]?.type || card?.type || ''));
});
// "a legendary permanent or an artifact entering or leaving the battlefield" (Gandalf the White)
export function legendOrArtifactMoved(g, ev) {
  if (ev?.type !== 'move' || (ev.to === 'battlefield') === (ev.from === 'battlefield')) return false;
  const o = ev.to === 'battlefield' ? at(g, ev.newUid) || g.leftNow?.get(ev.newUid)?.snap : ev.snap;
  return !!o && /\b(Legendary|Artifact)\b/.test(characteristics(g, o).type);
}

// What the turn remembers: how many of something for each player or permanent, forgotten with the turn. Asking writes nothing.
const seen = (g, key) => (g.turn?.batchD?.turn === now(g) && g.turn.batchD[key]) || {};
function note(g, key, k, n = 1) {
  if (!g.turn) return 0;
  if (g.turn.batchD?.turn !== now(g)) g.turn.batchD = { turn: now(g) };
  const m = (g.turn.batchD[key] ||= {});
  return (m[k] = (m[k] || 0) + n);
}
export function batchDNotes(g, ev) {
  if (ev.type === 'countersPut') note(g, 'counters', ev.uid);
  if (ev.type === 'playerDamaged') note(g, 'burnt', `${ev.by}>${ev.player}`, ev.n);
  if (ev.type !== 'cast') return;
  const sp = g.objects.get(ev.uid);
  if (!sp || sp.ability) return;
  const c = characteristics(g, sp);
  if (!/\bArtifact\b/.test(c.type)) note(g, 'nonartifact', ev.pid);
  if ((c.colors || []).length > 1) note(g, 'multicolored', ev.pid);
}

Object.assign(IFS, {
  someoneLowHand: (g, c, n) => g.players.some((p) => !p.lost && zoneList(g, 'hand', p.id).length <= n), // Temple of the Dead
  meTapped: (g, c) => !!at(g, c.source)?.tapped, // Mirri
  holdsCard: (g, c) => zone(g, 'exile').some((o) => o?.exiledWith === c.source), // Ugin's Labyrinth
  // Thousand-Faced Shadow: "when this creature enters from your hand, if it's attacking" (as it resolves, only the second part)
  attackingFromHand: (g, c) => (!('from' in (c.event || {})) || c.event.from === 'hand') && !!at(g, c.source)?.attacking,
});
Object.assign(NUM, {
  // Chandra's Incinerator: "the total amount of noncombat damage dealt to your opponents this turn", whoever dealt it
  noncombatBurn: (g, c) => Object.entries(seen(g, 'burnt')).reduce((n, [k, v]) => (k.split('>')[1] !== String(c.controller) ? n + v : n), 0),
});
Object.assign(WORDS, {
  OfEventPlayer: (g, o, c) => o.controller === (c.event?.player ?? c.event?.pid), // "target planeswalker that player controls"
});
Object.assign(OK, {
  myFirstCounters: (g, x, ev) => ev.uid === x.uid && seen(g, 'counters')[x.uid] === 1, // Danny Pink
  firstMulticolored: (g, x, ev) => { const sp = g.objects.get(ev.uid); return !!sp && (characteristics(g, sp).colors || []).length > 1 && seen(g, 'multicolored')[ev.pid] === 1; }, // Zenith Chronicler
  hostHitPlayerOrBattle: (g, x, ev) => !!ev.combat && x.attachedTo === ev.uid && (!!ev.player || /\bBattle\b/.test(characteristics(g, g.objects.get(ev.perm) || {}).type || '')), // Beamtown Beatstick
  // Cunning Rhetoric: once for each attack, however many creatures
  foeAtYouOrYours: (g, x, ev) => ev.controller !== x.controller && ev.uids.some((u) => {
    const o = at(g, u), w = o?.attackPerm && at(g, o.attackPerm);
    return !!o && (o.attackPerm ? w?.controller === x.controller && /\bPlaneswalker\b/.test(characteristics(g, w).type) : o.attacking === x.controller);
  }),
});

// ---------------- one-off effects ----------------
// Each of these players discards a card of their choice, all at once: [{ pid, name, type }]
function eachDiscards(g, ask, pids) {
  const chosen = pids.map((pid) => [pid, pick(g, ask, `discard${pid}`, pid, 'discard a card', zone(g, 'hand', pid), 1, 1, true)]);
  return chosen.flatMap(([pid, cards]) => discard(g, pid, cards).map((d) => ({ pid, ...d })));
}
const discarded = (g, gone) => gone.map((d) => `${pname(g, d.pid)} discarded ${d.name}`);
const draws = (g, c, n) => { if (n > 0) drawCards(g, c.controller, n, { by: null, source: c }); return n > 0 && `${pname(g, c.controller)} drew ${many(n, 'card')}`; };
// "then goad each creature that had a counter put on it this way": the targets, or with a filter everything that fits (overload)
const aimedOr = (g, c, filter) => (filter ? those(g, filter, c) : (c.targets || []).map((u) => at(g, u)).filter(Boolean));

Object.assign(FX, {
  // ---- cards on the move ----
  shuffleMeIn(g, c) { // Kogla and Yidaro: the card discarded for this
    const was = g.objects.get(c.stackUid)?.card, o = (g.zones.byPlayer[c.controller]?.graveyard || []).map((u) => g.objects.get(u)).findLast((x) => x.card === was);
    if (!o) return null;
    const pid = o.owner, n = g.cardName(o);
    moveObject(g, o, 'library', { by: null, quiet: true });
    shuffleLibrary(g, pid);
    return `${n} was shuffled into ${pname(g, pid)}'s library`;
  },
  parting(g, c, ask, once) {
    const pid = c.controller;
    if (searchBlocked(g, pid)) return `${pname(g, pid)} can't search their library`;
    once('search', () => { record(g, { type: 'searchedLibrary', pid }); return true; });
    const all = searchOptions(g, pid, { type: '', n: 2 });
    const [a] = ask('hand', pid, 'find the card that goes into your hand', all, 1, 1, true), [b] = ask('yard', pid, 'find the card that goes into your graveyard', all.filter((x) => x.value !== a), 1, 1, true);
    if (a) toHand(g, g.objects.get(a));
    const o = b && toYard(g, g.objects.get(b));
    shuffleLibrary(g, pid);
    return said([a && 'put a card into their hand', o && `put ${g.cardName(o)} into the graveyard`]);
  },
  // "Return all … cards from your graveyard to the battlefield": { legendary, types, mvLeX }; Auras last, when something is there to enchant
  allBack(g, c, ask, once, { legendary, types, mvLeX }) {
    const x = g.objects.get(c.stackUid)?.x || 0;
    const all = zone(g, 'graveyard', c.controller).filter((o) => !/\b(Instant|Sorcery)\b/.test(typeOf(g, o)) && (!legendary || isA(g, o, 'Legendary')) && (!types || types.some((t) => isA(g, o, t))) && (!mvLeX || manaValueOf(g, o) <= x))
      .sort((a, b) => isA(g, a, 'Aura') - isA(g, b, 'Aura'));
    return all.length ? run(g, c, 'reanimate', true, { to: 'target' }, all.map((o) => o.uid)) : 'nothing to return';
  },
  genesisHydra(g, c, ask, once) {
    const pid = c.controller, x = g.objects.get(c.event?.uid)?.x || 0, top = zoneList(g, 'library', pid).slice(0, x).map((u) => g.objects.get(u));
    if (!top.length) return 'X is 0';
    once('reveal', () => { reveal(g, c, pid, top); return true; });
    const [o] = pick(g, ask, 'which', pid, `put a nonland permanent card with mana value ${x} or less onto the battlefield? (or choose none)`, top.filter((y) => !/\b(Instant|Sorcery|Land)\b/.test(typeOf(g, y)) && manaValueOf(g, y) <= x), 0, 1);
    const b = o && enters(g, o, pid);
    shuffleLibrary(g, pid);
    return b ? `put ${g.cardName(b)} onto the battlefield` : 'put nothing onto the battlefield';
  },
  timeTwist(g, c) {
    const o = at(g, c.targets?.[0]), n = o && g.cardName(o), x = o && exile(g, o);
    if (!o) return null;
    if (x?.zone === 'exile' && !o.token) later(g, c, 'end', [{ fx: 'twistBack', arg: x.uid }], `return ${n} to the battlefield`);
    return `exiled ${n}`;
  },
  twistBack(g, c, ask, once, uid) { const o = g.objects.get(uid); if (o?.zone !== 'exile') return null; const b = enters(g, o, o.owner, isA(g, o, 'Creature') ? { counters: { '+1/+1': 1 } } : {}); return b && `${g.cardName(b)} returned to the battlefield`; },
  invokeAgain(g, c, ask) { // Estrid's Invocation: what it comes back as is chosen again
    const me = src(g, c);
    if (!me) return null;
    const own = g.card(me.card), spec = scriptByName(own?.name, own)?.clone, can = spec ? cloneOptions(g, me.owner, me)(spec).filter((u) => u !== me.uid) : [];
    const [u] = can.length ? ask('copy', me.owner, 'it returns as a copy of which enchantment you control? (or choose none)', can.map((v) => ({ value: v, label: g.cardName(g.objects.get(v)), card: g.objects.get(v).card })), 0, 1) : [];
    const x = exile(g, me);
    if (x?.zone !== 'exile' || me.token) return 'it was exiled';
    const { obj } = moveObject(g, x, 'battlefield', { by: null, quiet: true, controller: x.owner, enter: { copy: u || 'none' } });
    if (obj?.zone === 'battlefield') auraHome(g, obj, c.name);
    return 'it was exiled and returned';
  },
  insight(g, c, ask, once, n) {
    const them = c.targets[0], got = zoneList(g, 'library', them).slice(0, n).map((u) => exile(g, g.objects.get(u))).filter((o) => o?.zone === 'exile');
    for (const o of got) plays(o, { pid: c.controller, turn: now(g), untilNext: true, anyMana: true });
    return got.length ? `exiled ${names(g, got)}; ${pname(g, c.controller)} may play them until the end of their next turn` : null;
  },
  rhetoric(g, c) {
    const o = g.objects.get(zoneList(g, 'library', c.event?.controller)[0]), x = o && exile(g, o, { with: c.source });
    if (x?.zone !== 'exile') return null;
    plays(x, { pid: c.controller, turn: now(g), whileExiled: true, anyMana: true });
    return `exiled ${g.cardName(x)}; ${pname(g, c.controller)} may play it`;
  },
  labyrinth(g, c, ask) {
    const [o] = pick(g, ask, 'card', c.controller, 'exile a colorless card with mana value 7 or greater from your hand? (or choose none)', zone(g, 'hand', c.controller).filter((x) => !(characteristics(g, x).colors || []).length && manaValueOf(g, x) >= 7), 0, 1, true);
    return o && src(g, c) ? `exiled ${g.cardName(exile(g, o, { with: c.source }))}` : 'exiled nothing';
  },
  outOfLabyrinth(g, c) { const all = zone(g, 'exile').filter((o) => o?.exiledWith === c.source); return all.length ? `returned ${names(g, all.map((o) => toHand(g, o)))} to hand` : 'no card is exiled with it'; },
  millTheirHands(g, c) { return foes(g, c.controller).map((p) => `${p.name} milled ${millCards(g, p.id, zoneList(g, 'hand', p.id).length).length}`).join(', '); },
  faultSearch(g, c, ask, once) {
    const pid = c.targetControllers?.[0], spec = { type: 'Basic Land', to: 'battlefield' };
    if (!g.playerById(pid) || g.playerById(pid).lost || searchBlocked(g, pid) || !yes(ask, 'may', pid, 'search your library for a basic land card?', 'Search')) return null;
    once('search', () => { record(g, { type: 'searchedLibrary', pid }); return true; });
    return searchPut(g, pid, spec, ask('find', pid, 'find a basic land card', searchOptions(g, pid, spec), 0, 1, true));
  },

  // ---- hands and draws ----
  betrayalDiscard(g, c, ask) {
    const them = foes(g, c.controller).map((p) => p.id), gone = eachDiscards(g, ask, them);
    return said([...discarded(g, gone), draws(g, c, them.length - gone.length)]);
  },
  courtMage(g, c, ask) {
    const gone = eachDiscards(g, ask, inTurnOrder(g, g.turn?.active ?? c.controller).map((p) => p.id));
    return said([...discarded(g, gone), draws(g, c, TYPES.filter((t) => gone.some((d) => new RegExp(`\\b${t}\\b`).test(d.type.replace(/\bTribal\b/, 'Kindred')))).length)]) || 'nobody discarded a card';
  },
  othersDraw(g, c) { const them = inTurnOrder(g, g.turn?.active ?? c.controller).filter((p) => p.id !== (c.event?.pid ?? c.event?.player)); for (const p of them) drawCards(g, p.id, 1, { by: null, source: c }); return them.length ? `${them.map((p) => p.name).join(' and ')} drew a card` : null; },
  bauble(g, c, ask, once) {
    const hand = zoneList(g, 'hand', c.targets[0]), u = once('which', () => hand[Math.floor(rand() * hand.length)] ?? null), o = u && g.objects.get(u);
    if (!o) return `${pname(g, c.targets[0])}'s hand is empty`;
    ask('seen', c.controller, `${pname(g, c.targets[0])} has ${g.cardName(o)}`, [{ value: 'ok', label: 'OK', card: o.card, primary: true }, { value: 'done', label: 'Done' }], 1, 1, true);
    return `${pname(g, c.controller)} looked at a card in ${pname(g, c.targets[0])}'s hand`;
  },
  recklessDiscard(g, c) {
    const hand = zone(g, 'hand', c.controller), o = hand[Math.floor(rand() * hand.length)];
    if (!o) return null;
    const [d] = discard(g, c.controller, [o]);
    return said([`discarded ${d.name} at random`, /\bArtifact\b/.test(d.type) && run(g, c, 'damage', 2, { to: 'eachOpponent' })]);
  },
  elixir(g, c) { return g.playerById(c.controller)?.life > (g.mode?.life ?? 20) ? run(g, c, 'draw', 1, { to: 'you' }) : run(g, c, 'gainLife', 2); },

  // ---- damage and mana ----
  spellMvDamage(g, c) { const n = spellMv(g, c); return n ? run(g, c, 'damage', n, { to: 'target' }) : 'that spell’s mana value is 0'; },
  noGains(g, c) { tilEnd(g, c, { opponentsCantGainLife: true }); return `${pname(g, c.controller)}'s opponents can't gain life this turn`; },
  sculpt(g, c) {
    const sp = g.objects.get(c.targets?.[0]);
    if (sp?.zone !== 'stack') return null;
    const n = those(g, 'permanent.you.Wizard', c).length ? sp.manaSpent || 0 : 0, words = run(g, c, 'counter', 'target');
    if (n) later(g, c, 'main', [{ addManaEach: { color: 'C', n } }], `add ${'{C}'.repeat(n)}`, { turnOf: c.controller });
    return words;
  },
  blightLand(g, c) { const o = at(g, c.targets?.[0]); if (!o || !(putCounters(g, o, 'blight', 1, c.controller) > 0)) return null; o.blighted = true; return `${g.cardName(o)} lost its land types and abilities; it taps for {C}`; },

  // ---- creatures ----
  unicornCounters(g, c) { const o = at(g, c.event?.subject ?? c.event?.uid), n = o && putCounters(g, o, '+1/+1', typeWord(g, o, 'Unicorn') ? 2 : 1, c.controller); return n ? `${g.cardName(o)} got ${many(n, '+1/+1 counter')}` : null; },
  balloon(g, c) {
    const { said: s, made } = entered(g, () => run(g, c, 'copyToken', 1, { to: 'target', sacAtEnd: true, pt: [1, 1], addSub: 'Balloon', keeps: ['flying', 'haste'] }));
    for (const o of made) o.addColors = ['R'];
    return s;
  },
  belladonna(g, c) {
    const k = note(g, 'belladonna', c.source);
    return k === 1 ? run(g, c, 'gainLife', 1) : k === 2 ? run(g, c, 'draw', 1, { to: 'you' }) : k === 3 ? run(g, c, 'addCounter', 1, { to: 'all:creature.you' }) : null;
  },
  duel(g, c) { const d = g.turn.duel, same = d?.turn === now(g) && d.combat === g.turn.combats; g.turn.duel = { turn: now(g), combat: g.turn.combats, pids: [...(same ? d.pids : []), c.controller] }; return 'each opponent can block with only one creature this combat'; },
  bronze(g, c) { const n = g.lastRoll?.result || 0; return n ? run(g, c, 'reflex', { target: 'creature', upTo: 2, text: `Put ${many(n, '+1/+1 counter')} on each of up to two target creatures.`, do: [{ addCounter: n }] }) : null; },
  drakeSwap(g, c) {
    const me = src(g, c), o = at(g, c.targets?.[0]);
    if (me && o && me.controller === c.controller && o.controller !== me.controller && isCreature(g, o)) {
      const them = o.controller;
      if (setController(g, o, c.controller)) { setController(g, me, them); return `exchanged control of ${c.name} and ${g.cardName(o)}`; }
    }
    return me?.controller === c.controller ? `no exchange: sacrificed ${sac(g, me)}` : 'no exchange';
  },
  exileEcho(g, c) {
    const sp = g.objects.get(c.event?.uid), p = g.playerById(c.controller);
    if (!p || sp?.zone !== 'stack') return null;
    const name = g.cardName(sp), cp = copyFor(g, sp, p, name);
    if (!cp) return null;
    if (!/\b(Instant|Sorcery)\b/.test(typeOf(g, cp))) giveSpell(cp, { haste: true, sacAtEnd: true });
    retarget(g, cp, name);
    return `${p.name} copied ${name}`;
  },
  caesar(g, c, ask) {
    const [o] = pick(g, ask, 'sac', c.controller, 'sacrifice another creature? (or choose none)', mine(g, c.controller).filter((x) => x.uid !== c.source), 0, 1);
    if (!o) return 'sacrificed nothing';
    const n = sac(g, o);
    run(g, c, 'reflex', { choose: 2, chooseMin: 2, modes: [
      { text: 'Create two 1/1 red and white Soldier creature tokens with haste that are tapped and attacking', do: [{ createToken: { n: 2, name: 'Soldier', pt: [1, 1], colors: ['R', 'W'], types: 'Token Creature — Soldier', keywords: ['haste'], text: 'Haste', attacking: true } }] },
      { text: 'You draw a card and you lose 1 life', do: [{ draw: 1, to: 'you' }, { loseLife: 1, to: 'you' }] },
      { target: 'opponent', text: 'Caesar deals damage equal to the number of creature tokens you control to target opponent', do: [{ damage: { forEach: 'creature.you.token' } }] },
    ] });
    return `sacrificed ${n}`;
  },

  // ---- instants and sorceries ----
  fangs(g, c, ask, once, filter) {
    const on = aimedOr(g, c, filter).filter((o) => putCounters(g, o, '+1/+1', 1, c.controller) > 0);
    for (const o of on) putCounters(g, o, '+1/+1', o.counters['+1/+1'] || 0, c.controller);
    return on.length ? on.map((o) => `${g.cardName(o)} has ${many(o.counters['+1/+1'] || 0, '+1/+1 counter')}`).join(', ') : null;
  },
  showdown(g, c, ask, once, filter) {
    const on = aimedOr(g, c, filter).filter((o) => putCounters(g, o, 'double strike', 1, c.controller) > 0);
    return on.length ? said([`put a double strike counter on ${names(g, on)}`, run(g, c, 'goad', true, { to: 'target' }, on.map((o) => o.uid))]) : null;
  },
  mutation(g, c, ask, once, token) { const o = at(g, c.targets?.[0]), n = o ? manaValueOf(g, o) : 0; return o ? said([run(g, c, 'destroy', true, { to: 'target' }), n && run(g, c, 'createToken', { ...token, n })]) : null; },
});
