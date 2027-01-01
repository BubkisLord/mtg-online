// One-off rules of the newest precons, eighth part (cards/scripts-loaded8.js: Quandrix Unlimited and Silverquill Influence), by name:
// see FX, IFS, NUM, OK and WORDS in loaded-kit.js and how they're told in effects-loaded3.js.
import { zoneList } from './zones.js';
import { characteristics, isCreature } from './layers.js';
import { matches, manaValueOf } from './targets-filter.js';
import { putCounters } from './counters.js';
import { goneCard } from './effects-loaded.js';
import { FX, IFS, NUM, OK, WORDS, at, field, cardOf, typeOf, names, inTurnOrder, those, mine, power, zone, tilEnd, entered } from './loaded-kit.js';
import { run, pick, tgt, src, isLand, isGear, exile, toHand, reveal, attachTo, enters, isA, toBottom, total, said } from './effects-loaded3.js';
import { top, now } from './effects-loaded4.js';
import { castIt } from './effects-loaded6.js';

const costOf = (g, o) => String((cardOf(g, o)?.faces?.length > 1 ? cardOf(g, o).faces[o.face || 0]?.cost : null) ?? cardOf(g, o)?.cost ?? '');
const xOf = (g, c) => { const o = src(g, c) || c.event?.snap; return Number(o?.x || 0); }; // the X a permanent was cast with
const spellOfEvent = (g, c) => g.objects.get(c.event?.uid);
// a token made, with counters on it
export function tokenWith(g, c, token, n, kind = '+1/+1') { const { said: s, made } = entered(g, () => run(g, c, 'createToken', token)); for (const o of made) if (n) putCounters(g, o, kind, n, c.controller); return { s, made }; }
// "When you next cast a spell with {X} in its mana cost this turn, …": a one-time trigger kept with the player
export function onceThisTurn(g, c, trigger, does, text) {
  const p = g.playerById(c.controller), id = `${c.source}:${g.events.length}:${(p.emblems || []).length}`;
  (p.emblems ||= []).push({ untilYourTurn: true, from: c.name, text, triggers: [{ ...trigger, text, do: [{ fx: 'onceNow', arg: { id, turn: now(g), does } }] }] });
}
const yourAura = (g, o, pid) => field(g).some((a) => a.attachedTo === o.uid && a.controller === pid && /\bAura\b/.test(characteristics(g, a).type));

Object.assign(IFS, {
  firstX: (g, c) => { const l = (g.turn?.castLog?.[c.controller] || []).filter((x) => x.hasX); return l.length >= 1 && l[0].uid === c.event?.uid; }, // "your first spell with {X} in its mana cost each turn"
  castX: (g, c, n) => xOf(g, c) >= n, // Kinetic Ooze
  targetPower: (g, c, n) => { const o = at(g, (c.targets || g.objects.get(c.stackUid)?.targets)?.[0]); return !!o && power(g, o) >= n; },
  primeLands: (g, c) => { const n = those(g, 'land.you', c).length; if (!g.turn?.landEntered?.[c.controller] || n < 2) return false; for (let i = 2; i * i <= n; i++) if (n % i === 0) return false; return true; }, // Zimone, All-Questioning
  firstLoss: (g, c) => (g.turn?.lifeLost?.[c.controller] || 0) <= (c.event?.n || 0), // "whenever you lose life for the first time each turn"
  modifiedDied: (g, c) => !!g.turn?.modifiedDied?.[c.controller],
  aimedAtModified: (g, c) => (spellOfEvent(g, c)?.targets || []).some((u) => { const o = at(g, u); return o && o.controller === c.controller && matches(g, 'permanent.modified', o, { controller: c.controller, source: c.source }); }), // Pearl-Ear
});
Object.assign(NUM, {
  spellX: (g, c) => spellOfEvent(g, c)?.x || 0,
  castXHalfUp: (g, c) => Math.ceil(xOf(g, c) / 2), // The Goose Mother
  targetCasts: (g, c) => g.playerById(c.targets?.[0])?.commanderCasts || 0, // Commander's Insight
  paletteMana: (g, c) => src(g, c)?.counters?.charge || 0,
  countersOnHost: (g, c) => total(at(g, src(g, c)?.attachedTo)),
});
Object.assign(WORDS, {
  CostX: (g, o) => /\{X\}/.test(costOf(g, o)), // "with {X} in its mana cost"
  MvCastX: (g, o, c) => manaValueOf(g, o) <= xOf(g, c), // Kinetic Ooze
  BaseZero: (g, o) => Number(o.baseNow?.[0] ?? o.temp?.pt?.[0] ?? o.token?.pt?.[0] ?? cardOf(g, o)?.pt?.[0]) === 0, // "with base power 0"
  Channel: (g, o) => o.channelHost === now(g),
  YourAura: (g, o, c) => yourAura(g, o, c.controller), // "enchanted by an Aura you control"
});
Object.assign(OK, {
  xAbility: (g, x, ev) => ev.controller === x.controller && /\{X\}/.test(g.objects.get(ev.stackUid)?.ability?.def?.cost || ''), // Unbound Flourishing
});

Object.assign(FX, {
  onceNow(g, c, ask, once, { id, turn, does }) {
    const p = g.playerById(c.controller), is = (e) => e.triggers?.some((t) => t.do?.[0]?.arg?.id === id), had = p.emblems?.some(is);
    const go = once('go', () => { p.emblems = (p.emblems || []).filter((e) => !is(e)); return had && turn === now(g); });
    return go ? said(does.map((d) => FX[d.fx](g, c, ask, once, d.arg))) : null;
  },
  // ---- Quandrix Unlimited ----
  fractal(g, c, ask, once, { token, n }) { const { s } = tokenWith(g, c, token, typeof n === 'number' ? n : n === 'eventN' ? c.event?.n || 0 : n === 'castX' ? xOf(g, c) : n === 'lands' ? those(g, 'land.you', c).length : src(g, c)?.counters?.[n] || 0); return s; },
  harness(g, c, ask, once, token) { const me = src(g, c), { s, made } = tokenWith(g, c, token, xOf(g, c)); return said([s, me && made[0] && attachTo(g, me, made[0])]); }, // Fractal Harness
  mentality(g, c, ask, once, how) { // Nexus Mentality
    const [a, b] = (c.targets || []).map((u) => at(g, u));
    if (!a) return null;
    const all = { ...a.counters }, n = total(a);
    if (how === 'move') { if (!b || a === b) return null; a.counters = {}; for (const [k, m] of Object.entries(all)) if (m) putCounters(g, b, k, m, c.controller); return `moved ${n} counter${n === 1 ? '' : 's'} from ${g.cardName(a)} to ${g.cardName(b)}`; }
    a.counters = {};
    return said([`removed ${n} counter${n === 1 ? '' : 's'} from ${g.cardName(a)}`, n && run(g, c, 'draw', n)]);
  },
  ooze(g, c, ask) { // Kinetic Ooze
    const x = xOf(g, c), s = tgt(g, c) ? run(g, c, 'destroy', true) : null;
    const l = x >= 10 ? pick(g, ask, 'who', c.controller, 'double the +1/+1 counters on which other creatures?', field(g).filter((o) => isCreature(g, o) && o.uid !== c.source && o.counters?.['+1/+1'] > 0), 0, 99) : [];
    for (const o of l) putCounters(g, o, '+1/+1', o.counters['+1/+1'], c.controller);
    return said([s, x >= 5 && run(g, c, 'draw', 1), l.length && `doubled the counters on ${names(g, l)}`]);
  },
  channel(g, c) { // "any time you could activate a mana ability, you may pay 1 life. If you do, add {C}."
    const host = field(g).filter((o) => o.controller === c.controller).sort((a, b) => isLand(g, b) - isLand(g, a))[0];
    if (!host) return 'no permanent to hang it on';
    host.channelHost = now(g);
    tilEnd(g, c, { grantActivated: { cost: '', lifeCost: 1, mana: true, text: 'Channel — Pay 1 life: Add {C}.', do: [{ addMana: '{C}' }] }, filter: 'permanent.you.fxChannel' });
    return `until end of turn, 1 life pays for {C} (an ability on ${g.cardName(host)})`;
  },
  infiniscope(g, c) { onceThisTurn(g, c, { on: 'youCastSpell', spell: 'spell.fxCostX' }, [{ fx: 'infiniscopeNow' }], 'When you next cast a spell with {X} in its mana cost this turn, you draw a card and gain half X life, rounded down.'); return null; }, // Brass Infiniscope
  infiniscopeNow(g, c) { const n = Math.floor(NUM.spellX(g, c) / 2); return said([run(g, c, 'draw', 1), n && run(g, c, 'gainLife', n)]); },
  doubleX(g, c) { const sp = spellOfEvent(g, c); if (sp?.zone !== 'stack' || !sp.x) return null; sp.x *= 2; return `X is now ${sp.x}`; }, // Unbound Flourishing
  copyXAbility(g, c) { const u = c.event?.extra?.stackUid ?? [...g.zones.stack].reverse().find((v) => { const a = g.objects.get(v)?.ability; return a?.kind === 'activated' && a.source === c.event?.uid; }); return u && g.objects.get(u)?.zone === 'stack' ? run(g, c, 'copyTargetAbility', true, {}, [u]) : null; },
  melody(g, c) { const o = tgt(g, c), x = g.objects.get(c.stackUid)?.x || 0; if (!o) return null; return manaValueOf(g, o) === x ? run(g, c, 'gainControl', true, { to: 'target' }) : `${g.cardName(o)} doesn't have mana value ${x}`; }, // Entrancing Melody
  paletteAdd(g, c) { const n = NUM.paletteMana(g, c); return n ? run(g, c, 'addMana', '{C}'.repeat(n), { only: ['%x'] }) : 'no charge counters'; }, // Elementalist's Palette
  attachToEntered(g, c) { const me = src(g, c), o = at(g, c.event?.newUid ?? c.event?.uid); if (!me || !o) return null; me.attachedTo = o.uid; return `attached to ${g.cardName(o)}`; }, // Shielded by Faith
  hypothesis(g, c, ask, once) { // Zimone's Hypothesis
    const [o] = pick(g, ask, 'who', c.controller, 'put a +1/+1 counter on a creature? (or choose none)', field(g).filter((x) => isCreature(g, x)), 0, 1);
    once('put', () => { if (o) putCounters(g, o, '+1/+1', 1, c.controller); return true; });
    const odd = ask('odd', c.controller, 'return each creature with odd or even power?', [{ value: 'odd', label: 'Odd' }, { value: 'even', label: 'Even' }])[0] === 'odd', l = field(g).filter((x) => isCreature(g, x) && (Math.abs(characteristics(g, x).power || 0) % 2 === 1) === odd), s = names(g, l);
    for (const x of l) toHand(g, x);
    return s ? `returned ${s}` : 'nothing returned';
  },
  awakening(g, c) { // Animist's Awakening
    const x = g.objects.get(c.stackUid)?.x || 0, l = zoneList(g, 'library', c.controller).slice(0, x).map((u) => g.objects.get(u)), lands = l.filter((o) => isLand(g, o)), mastery = zone(g, 'graveyard', c.controller).filter((o) => /\b(Instant|Sorcery)\b/.test(typeOf(g, o))).length >= 2;
    reveal(g, c, c.controller, l);
    const s = names(g, lands);
    for (const o of lands) { const b = enters(g, o, c.controller, { tapped: true }); if (b && mastery) b.tapped = false; }
    toBottom(g, l.filter((o) => !lands.includes(o)));
    return s ? `put ${s} onto the battlefield${mastery ? ', untapped (spell mastery)' : ' tapped'}` : 'revealed no lands';
  },
  silkguard(g, c) { // Silkguard
    for (const u of c.targets || []) if (at(g, u)) putCounters(g, at(g, u), '+1/+1', 1, c.controller);
    const l = field(g).filter((o) => o.controller === c.controller && (isGear(g, o) || /\bAura\b/.test(characteristics(g, o).type) || (isCreature(g, o) && matches(g, 'permanent.modified', o, { controller: c.controller, source: c.source }))));
    return said([c.targets?.length && `a +1/+1 counter on ${c.targets.length} creature${c.targets.length > 1 ? 's' : ''}`, l.length && run(g, c, 'grantKeyword', 'hexproof', { to: 'target' }, l.map((o) => o.uid))]);
  },
  oversimplify(g, c, ask, once, token) {
    const all = field(g).filter((o) => isCreature(g, o)), sum = new Map(g.players.map((p) => [p.id, 0]));
    const was = all.map((o) => [o.controller, power(g, o), o]);
    for (const [pid, n, o] of was) { exile(g, o); if (!at(g, o.uid)) sum.set(pid, sum.get(pid) + n); }
    for (const p of inTurnOrder(g, c.controller)) tokenWith(g, { ...c, controller: p.id }, token, sum.get(p.id));
    return `exiled ${all.length} creature${all.length === 1 ? '' : 's'}; each player created a Fractal`;
  },
  tanazir(g, c) { const me = src(g, c); if (!me) return null; const ch = characteristics(g, me), l = mine(g, c.controller).filter((o) => o !== me); return l.length ? run(g, c, 'basePt', [ch.power, ch.toughness], { to: 'target' }, l.map((o) => o.uid)) : null; },

  // ---- Silverquill Influence ----
  takeDied(g, c) { const o = goneCard(g, c, ['graveyard']), b = o && enters(g, o, c.controller); return b ? `${g.cardName(b)} came back under ${g.playerName(c.controller)}'s control` : null; }, // Changing Loyalty
  contractToken(g, c, ask, once, token) { const o = tgt(g, c); if (!o) return null; const { made } = entered(g, () => run(g, c, 'createToken', token)); for (const t of made) t.attachedTo = o.uid; return `created a Contract attached to ${g.cardName(o)}`; }, // Scriv, the Obligator
  contract(g, c) { const host = at(g, src(g, c)?.attachedTo); if (!host) return null; return host.attacking && host.attacking !== c.controller && g.playerById(host.attacking) ? run(g, c, 'pump', [2, 0], { to: 'target' }, [host.uid]) : run(g, { ...c, controller: host.controller }, 'loseLife', 2, { to: 'you' }); },
  filibuster(g, c, ask, once, token) { // Forum Filibuster
    const uids = once('made', () => entered(g, () => run(g, c, 'createToken', token)).made.map((o) => o.uid)), t = at(g, uids[0]);
    const [o] = t ? pick(g, ask, 'card', c.controller, 'return an Aura or Equipment card from your graveyard attached to that token? (or choose none)', zone(g, 'graveyard', c.controller).filter((x) => /\b(Aura|Equipment)\b/.test(typeOf(g, x))), 0, 1) : [], b = o && enters(g, o, c.controller);
    if (b) b.attachedTo = t.uid;
    return said(['created an Inkling', b && `${g.cardName(b)} came back attached to it`]);
  },
  amity(g, c, ask, once) { // Herald of Amity
    const ids = once('go', () => zoneList(g, 'library', c.controller).slice(0, 8).map((u) => exile(g, g.objects.get(u))?.uid).filter(Boolean)), l = ids.map((u) => g.objects.get(u));
    const [o] = pick(g, ask, 'aura', c.controller, 'cast an Aura from among them without paying its mana cost? (or choose none)', l.filter((x) => /\bAura\b/.test(typeOf(g, x))), 0, 1);
    toBottom(g, l.filter((x) => x !== o));
    return o ? castIt(g, c, o, { orHand: { uid: o.uid, bottom: true } }) : 'cast nothing';
  },
  skyhunter(g, c, ask) { // Armored Skyhunter
    const l = zoneList(g, 'library', c.controller).slice(0, 6).map((u) => g.objects.get(u)), [o] = pick(g, ask, 'card', c.controller, 'put an Aura or Equipment card onto the battlefield? (or choose none)', l.filter((x) => /\b(Aura|Equipment)\b/.test(typeOf(g, x))), 0, 1, true);
    const gear = o && /\bEquipment\b/.test(typeOf(g, o)), can = o ? (gear ? mine(g, c.controller) : field(g).filter((x) => isCreature(g, x))) : [], [host] = pick(g, ask, 'host', c.controller, gear ? 'attach it to which creature you control? (or choose none)' : 'attach it to which creature?', can, gear ? 0 : 1, 1);
    const b = o && enters(g, o, c.controller);
    if (b && host) b.attachedTo = host.uid;
    toBottom(g, l.filter((x) => x !== o));
    return b ? `put ${g.cardName(b)} onto the battlefield${host ? ` attached to ${g.cardName(host)}` : ''}` : 'put nothing onto the battlefield';
  },
  calligrapher(g, c, ask, once, token) { // Combat Calligrapher
    const victim = c.event?.extra?.victim ?? c.event?.player, who = c.event?.extra?.victim ? c.event.player : c.controller;
    const { made } = entered(g, () => run(g, { ...c, controller: who }, 'createToken', token));
    for (const o of made) { o.tapped = true; if (g.combat && g.playerById(victim)) o.attacking = victim; }
    return `${g.playerName(who)} created an attacking Inkling`;
  },
  duelist(g, c) { // Keen Duelist
    const a = c.controller, b = c.targets?.[0], [x, y] = [top(g, a), top(g, b)], mx = x ? manaValueOf(g, x) : 0, my = y ? manaValueOf(g, y) : 0;
    reveal(g, c, a, [x].filter(Boolean)); reveal(g, c, b, [y].filter(Boolean));
    if (my) run(g, c, 'loseLife', my, { to: 'you' });
    if (mx) run(g, { ...c, controller: b }, 'loseLife', mx, { to: 'you' });
    for (const o of [x, y]) if (o) toHand(g, o);
    return `${g.playerName(a)} lost ${my} life, ${g.playerName(b)} lost ${mx}, and each put their card into their hand`;
  },
  impetus(g, c) { const l = field(g).filter((o) => o.attacking && o.uid !== (c.event?.uid) && o.attacking !== c.controller).map((o) => o.uid); return l.length ? run(g, c, 'pump', [1, 1], { to: 'target' }, l) : null; }, // Martial Impetus
  eidolon(g, c) { const n = c.event?.extra?.auras || 0; return n ? run(g, c, 'draw', n) : null; }, // Hateful Eidolon
});
Object.assign(OK, {
  enchantedDied: (g, x, ev) => { const auras = ev.creature && ev.from === 'battlefield' && ev.to === 'graveyard' ? (ev.wearing || []).filter((w) => /\bAura\b/.test(w.type)) : []; return auras.length > 0 && { auras: auras.filter((w) => w.by === x.controller).length }; }, // Hateful Eidolon
});
export { costOf, xOf, yourAura };
