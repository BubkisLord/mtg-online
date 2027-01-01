// One-off rules of batch A of the most-played Commander cards (cards/scripts-batch-a.js), by name: see FX, IFS, OK and WORDS in
// loaded-kit.js and how they're told in effects-loaded3.js.
import { characteristics } from './layers.js';
import { matches, manaValueOf } from './targets-filter.js';
import { FX, IFS, OK, WORDS, at, field, typeOf, foes, later, mine, zone } from './loaded-kit.js';
import { run, pick, src, isLand, kw, exile, toHand, toYard, sac, reveal, enters, toBottom, isA, said } from './effects-loaded3.js';
import { top, until, nonlandCard, plays, now } from './effects-loaded4.js';
import { goneCard } from './effects-loaded.js';
import { castIt } from './effects-loaded6.js';

const energy = (g, pid) => g.playerById(pid)?.counters?.energy || 0;
const isCreatureCard = (g, o) => isA(g, o, 'Creature');
const hostOf = (c) => c.event?.extra?.host ?? c.event?.snap?.attachedTo;
const aimed = (g, c) => (c.targets || []).map((u) => at(g, u)).filter(Boolean);

Object.assign(IFS, {
  foeWasHit: (g, c) => !!c.event?.player && c.event.player !== c.controller, // Gonti, Night Minister
  hostStays: (g, c) => !!at(g, hostOf(c)), // Grafted Exoskeleton leaves the battlefield
  hadRevival: (g, c) => (c.event?.counters?.revival || 0) > 0, // Nine-Lives Familiar
  aimsAtYours: (g, c) => { const sp = g.objects.get(c.event?.uid); return [sp?.targets, ...(sp?.modeTargets || [])].flat().some((u) => { const o = at(g, u); return !!o && o.controller === c.controller && characteristics(g, o).creature; }); }, // Season of Growth
});
Object.assign(OK, {
  selfFell: (g, x, ev) => ev.uid === x.uid && !!at(g, ev.host) && { host: ev.host },
  paidForSpell: (g, x, ev) => ev.pid === x.controller && (ev.paidBy || []).includes(x.uid) && /\b(Instant|Sorcery)\b/.test(characteristics(g, g.objects.get(ev.uid) || {}).type || ''), // Primal Wellspring
  landForMana: (g, x, ev) => { const o = at(g, ev.uid); return !!o && isLand(g, o); }, // Manabarbs
  foeLandUnplayed: (g, x, ev) => ev.to === 'battlefield' && ev.from !== 'battlefield' && !!ev.land && ev.controller !== x.controller && !g.objects.get(ev.newUid)?.wasPlayed, // Deep Gnome Terramancer
});
Object.assign(WORDS, {
  NotCastersOwn: (g, o) => !o.token && o.owner !== o.controller, // "a spell they don't own"
  FoeOwned: (g, o, c) => o.owner !== c.controller && !o.token,
  MvInEnergy: (g, o, c) => manaValueOf(g, o) <= energy(g, c.controller) || g.zones.stack.some((u) => { const s = g.objects.get(u); return s?.ability?.def?.energyMv && s.targets?.includes(o.uid); }), // Chthonian Nightmare: what could be paid for, or has been
});

Object.assign(FX, {
  // ---- Equipment ----
  vaultLoot(g, c, ask, once) {
    const pid = c.controller, seen = once('top', () => zone(g, 'library', pid).slice(0, c.event?.n || 0).map((o) => o.uid)), cards = seen.map((u) => g.objects.get(u));
    if (!cards.length) return null;
    const [o] = pick(g, ask, 'card', pid, `the top ${cards.length === 1 ? 'card is' : `${cards.length} cards are`} ${cards.map((x) => g.cardName(x)).join(', ')}. Exile a nonland card to cast it free? (or choose none)`, cards.filter((x) => nonlandCard(g, x)), 0, 1, true);
    toBottom(g, cards.filter((x) => x !== o));
    const x = o && exile(g, o, { with: c.source });
    return x ? castIt(g, c, x) : 'put the cards on the bottom';
  },
  sacHost(g, c) { const o = at(g, hostOf(c)); return o && o.controller === c.controller ? `sacrificed ${sac(g, o)}` : null; }, // only what you control can be sacrificed

  // ---- the turn ----
  beginAgain(g) { if (g.turn) (g.turn.extraPhases ||= []).push({ after: 'main2', beginning: true }); return 'an additional beginning phase follows this phase'; }, // turns.js
  secondEnd(g) { if (g.turn?.endSteps !== 1) return null; g.turn.extraEnds = (g.turn.extraEnds || 0) + 1; return 'an additional end step follows this step'; },
  barbs(g, c) { return run(g, c, 'damage', c.event?.n || 1, { to: `pids:${c.event?.player}` }); },

  // ---- exiling and returning ----
  // "Exile …, then return it to the battlefield under its owner's control", all of them together; `counters`: with these on it
  flickerNow(g, c, ask, once, counters) {
    const gone = aimed(g, c).map((o) => exile(g, o)).filter((x) => x?.zone === 'exile'), back = gone.map((x) => enters(g, x, x.owner, counters ? { counters } : {})).filter(Boolean);
    return back.length ? `${back.map((o) => g.cardName(o)).join(' and ')} ${back.length === 1 ? 'was' : 'were'} exiled and returned` : null;
  },
  livesAgain(g, c) {
    const o = goneCard(g, c, ['graveyard']);
    if (o?.zone !== 'graveyard') return null;
    later(g, c, 'end', [{ fx: 'livesBack', arg: { uid: o.uid, n: c.event.counters.revival - 1 } }], `return ${g.cardName(o)} to the battlefield`);
    return `${g.cardName(o)} returns at the beginning of the next end step`;
  },
  livesBack(g, c, ask, once, { uid, n }) { const o = g.objects.get(uid); if (o?.zone !== 'graveyard') return null; enters(g, o, c.controller, n > 0 ? { counters: { revival: n } } : {}); return `${g.cardName(o)} returned with ${n} revival counter${n === 1 ? '' : 's'}`; },
  allRise(g, c) { const l = zone(g, 'graveyard', c.controller).filter((o) => isCreatureCard(g, o)); for (const o of l) enters(g, o, c.controller); return l.length ? `returned ${l.length} creature card${l.length === 1 ? '' : 's'} to the battlefield` : null; },
  raiseAimed(g, c) { const o = g.objects.get(c.targets?.[0]); return o?.zone === 'graveyard' && enters(g, o, c.controller) ? `${g.cardName(o)} returned to the battlefield` : null; },
  starfall(g, c, ask, once) {
    const was = once('before', () => zone(g, 'graveyard', c.controller).map((o) => o.uid)), words = once('wipe', () => run(g, c, 'destroyAll', { filter: 'creature' }) || 'no creature was destroyed');
    if (!g.objects.get(c.stackUid)?.kicked) return words;
    const [o] = pick(g, ask, 'back', c.controller, 'return a creature card put into your graveyard this way to the battlefield', zone(g, 'graveyard', c.controller).filter((x) => !was.includes(x.uid) && isCreatureCard(g, x)));
    return said([words, o && enters(g, o, c.controller) && `returned ${g.cardName(o)}`]);
  },
  balemurk(g, c, ask) {
    const [o] = pick(g, ask, 'card', c.controller, 'return a non-Avatar creature card or a planeswalker card from your graveyard to your hand? (or choose none)', zone(g, 'graveyard', c.controller).filter((x) => /\bPlaneswalker\b/.test(typeOf(g, x)) || (isCreatureCard(g, x) && !isA(g, x, 'Avatar'))), 0, 1);
    return o ? (toHand(g, o), `returned ${g.cardName(o)} to hand`) : null;
  },
  delayIt(g, c, ask, once, n) {
    const sp = g.objects.get(c.targets?.[0]);
    if (sp?.zone !== 'stack') return null;
    const was = new Set(g.zones.exile || []), words = run(g, c, 'counter', true, { exile: true }, [sp.uid]);
    const x = (g.zones.exile || []).map((u) => g.objects.get(u)).find((o) => !was.has(o.uid) && o.card === sp.card && o.owner === sp.owner);
    if (!x) return words; // it couldn't be countered, or was a copy
    x.suspended = true;
    x.counters = { ...(x.counters || {}), time: n };
    return `${words}; it is suspended with ${n} time counters`;
  },

  // ---- other players' cards ----
  casterTreasure(g, c) { return run(g, { ...c, controller: c.event.player }, 'createToken', { kind: 'Treasure' }); },
  // The top card of the library of the player who was hit, exiled face down for its thief: whoever controls the creature (`hitter`) or you
  topFaceDown(g, c, ask, once, { hitter, anyMana, castOnly } = {}) {
    const pid = hitter ? c.event?.controller : c.controller, from = c.event?.player, o = from && top(g, from), x = o && exile(g, o, { faceDown: true, with: c.source });
    if (x?.zone !== 'exile') return null;
    Object.assign(x, { faceDown: true, hiddenFromOwner: from !== pid, revealedTo: [pid] });
    plays(x, { pid, turn: now(g), whileExiled: true, ...(anyMana && { anyMana }), ...(castOnly && { castOnly }) });
    return `${g.playerName(pid)} exiled the top card of ${g.playerName(from)}'s library face down and may ${castOnly ? 'cast' : 'play'} it`;
  },
  brainsteal(g, c) {
    const got = foes(g, c.controller).map((p) => top(g, p.id)).filter(Boolean).map((o) => exile(g, o, { with: c.source })).filter((x) => x?.zone === 'exile');
    for (const x of got) plays(x, { pid: c.controller, turn: now(g), whileExiled: true, anyMana: true });
    return got.length ? `exiled ${got.map((x) => g.cardName(x)).join(', ')}; ${g.playerName(c.controller)} may play them` : null;
  },
  ownerPays(g, c) { // gone again already: the card tells whose it is
    const o = g.objects.get(c.event?.uid) || [...g.objects.values()].find((x) => x.card === c.event?.card && x.owner !== c.controller && !x.token), n = o ? manaValueOf(g, o) : 0;
    return n ? run(g, c, 'loseLife', n, { to: `pids:${o.owner}` }) : null;
  },

  // ---- the rest ----
  dollStrike(g, c) { const me = src(g, c) || c.event?.snap, pid = me?.chosenPlayer; return g.playerById(pid) && !g.playerById(pid).lost ? run(g, c, 'damage', c.event?.n || 0, { to: `pids:${pid}` }) : null; },
  hermit(g, c) {
    const { hits: [hit], rest } = until(g, c.controller, (o) => /\bBasic\b.*\bLand\b/.test(typeOf(g, o)));
    reveal(g, c, c.controller, [...rest, hit].filter(Boolean));
    if (hit) toHand(g, hit);
    for (const o of rest) toYard(g, o);
    return said([hit && `${g.cardName(hit)} went to hand`, rest.length && `${rest.length} card${rest.length === 1 ? '' : 's'} went to the graveyard`]);
  },
  blocksIt(g, c) {
    const [o] = aimed(g, c), atk = at(g, c.event?.subject ?? c.event?.uid);
    if (!o || !atk) return null;
    const combat = g.turn?.combats, had = o.temp?.blockThese;
    o.temp = { ...o.temp, blockThese: { combat, uids: [...(had?.combat === combat ? had.uids : []), atk.uid] } }; // combat.js
    return `${g.cardName(o)} blocks ${g.cardName(atk)} this combat if able`;
  },
  allPlain(g) { for (const o of field(g)) if (characteristics(g, o).creature) o.temp = { ...o.temp, loseAll: true }; return 'all creatures lose all abilities until end of turn'; },
  lastStanding(g, c, ask) { const [o] = pick(g, ask, 'who', c.controller, 'which creature gains indestructible until end of turn?', mine(g, c.controller)); if (o?.temp?.loseAll) o.temp = { ...o.temp, keywordsAfter: ['indestructible'] }; else if (o) kw(o, 'indestructible'); return o ? `${g.cardName(o)} gains indestructible until end of turn` : null; },
  forged(g, c) { const [o] = aimed(g, c); return o && matches(g, 'creature.artifact', o, {}) ? run(g, c, 'pump', [2, 2], { to: 'target' }) : null; },
  weave(g, c, ask) { const [o] = pick(g, ask, 'copy', c.controller, 'create a token that’s a copy of which artifact or creature you control?', field(g).filter((x) => matches(g, 'artifact|creature.you', x, { controller: c.controller }))); return o ? run(g, c, 'copyToken', 1, { to: 'target' }, [o.uid]) : null; },
  serpentPact(g, c, ask) {
    const pid = c.targets?.[0], them = mine(g, pid), kinds = [...new Set(them.flatMap((o) => (characteristics(g, o).type.split(/\s+—\s+/)[1] || '').split(/\s+/)).filter(Boolean))], many = (t) => them.filter((o) => matches(g, `creature.${t}`, o, {})).length;
    if (!kinds.length) return `${g.playerName(pid)} controls no creature with a creature type`;
    const [t] = ask('type', c.controller, 'choose a creature type', kinds.sort((a, b) => many(b) - many(a)).map((k) => ({ value: k, label: `${k} (${many(k)})` }))), n = many(t);
    return said([run(g, { ...c, controller: pid }, 'draw', n), run(g, c, 'loseLife', n, { to: `pids:${pid}` })]);
  },
});
