// What the cards of cards/scripts-batch-f.js (the most-played cards of the 60-card formats) need beyond the usual effects, by name: see
// FX, IFS, NUM and OK in loaded-rules.js and how they're told in effects-loaded3.js. The rules other files ask about (`late`) come first.
import { moveObject, zoneList, drawCards, shuffleLibrary } from './zones.js';
import { allStatics, characteristics, isCreature } from './layers.js';
import { matches, manaValueOf } from './targets-filter.js';
import { record } from './triggers.js';
import { putCounters } from './counters.js';
import { manaAbilitiesOf } from './mana.js';
import { GameError } from './errors.js';
import { dealDamage } from './effects.js';
import { goneCard } from './effects-loaded.js';
import { late, FX, IFS, NUM, OK, at, field, cardOf, mine, typeOf, names, foes, inTurnOrder, mark, tilEnd, worth, zone } from './loaded-kit.js';
import { run, yes, pick, tgt, src, exile, toHand, toYard, sac, discard, reveal, isLand, turnLog, enters, isA, toBottom, said } from './effects-loaded3.js';
import { now, nonlandCard, plays } from './effects-loaded4.js';

const pname = (g, pid) => g.playerName(pid);
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const stackObj = (g, c) => g.objects.get(c.stackUid);
const spellMv = (g, o) => manaValueOf(g, o) + (o.x || 0) * (String(g.card(o.card)?.faces?.[o.face || 0]?.cost ?? g.card(o.card)?.cost ?? '').match(/\{X\}/g) || []).length;
const colorsOf = (g, o) => (o.zone === 'battlefield' || o.zone === 'stack' ? characteristics(g, o).colors : cardOf(g, o)?.faces?.[o.face || 0]?.colors || cardOf(g, o)?.colors) || [];
const COLOR_NAMES = { W: 'White', U: 'Blue', B: 'Black', R: 'Red', G: 'Green' };
const isSpellCard = (g, o) => /\b(Instant|Sorcery)\b/.test(typeOf(g, o));
const yardMv = (g, uids) => uids.reduce((n, u) => n + manaValueOf(g, g.objects.get(u)), 0);

// ---- a chosen card name (Pithing Needle, Disruptor Flute, Cabal Therapy) ----
// The names a card answers to: what it is on the battlefield, every half or face of it anywhere else
const namesOf = (g, o) => { if (o.faceDown) return []; const k = cardOf(g, o); return o.zone === 'battlefield' ? [characteristics(g, o).name] : [k?.name, ...(k?.faces || []).map((f) => f.name)].filter(Boolean); };
const named = (g, o, name) => !!name && namesOf(g, o).some((n) => n === name || name.split(' // ').includes(n));
// Any card there is can be named: the ones everyone can see and your own are offered first, and the rest are found by their first letters.
function nameCard(g, ask, id, pid, prompt, fits = () => true) {
  const pub = [...field(g), ...g.players.flatMap((p) => [...zone(g, 'graveyard', p.id), ...zone(g, 'command', p.id)]), ...zone(g, 'exile'), ...g.zones.stack.map((u) => g.objects.get(u))];
  const theirs = (o) => (o.controller ?? o.owner) !== pid, own = [...g.objects.values()].filter((o) => o.owner === pid && !o.token);
  const seen = [...new Set([...pub.filter(theirs), ...pub, ...own].filter((o) => o?.card && !o.faceDown).map((o) => cardOf(g, o)).filter((k) => k && fits(k)).map((k) => k.name))];
  const [first] = ask(id, pid, prompt, [...seen.map((n) => ({ value: n, label: n })), { value: '…', label: 'Another card…' }], 1, 1, true);
  if (first !== '…') return first;
  const plain = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase(), all = [...new Set([...(g.db?.byName?.values() || [])].flat().filter((k) => k && fits(k)).map((k) => k.name))].map((n) => [n, plain(n)]).sort((a, b) => (a[1] < b[1] ? -1 : 1));
  for (let at = ''; ;) {
    const left = all.filter(([, n]) => n.startsWith(at));
    if (left.length <= 40) return ask(`${id}:${at}`, pid, `${prompt}${at ? ` (${at}…)` : ''}`, left.map(([n]) => ({ value: n, label: n })), 1, 1, true)[0];
    const whole = left.filter(([, n]) => n === at).map(([n]) => ({ value: n, label: n })), next = [...new Set(left.filter(([, n]) => n !== at).map(([, n]) => n.slice(0, at.length + 1)))];
    const [v] = ask(`${id}:${at}`, pid, `${prompt}: it starts with`, [...whole, ...next.map((n) => ({ value: `…${n}`, label: `${n}…` }))], 1, 1, true);
    if (!v?.startsWith('…')) return v;
    at = v.slice(1);
  }
}
const chosenBy = (g, key) => allStatics(g).filter((s) => s[key]).map((s) => ({ s, name: g.objects.get(s.source)?.chosenName })).filter((x) => x.name);
const isManaAbility = (def) => !!def.mana || (def.loyalty == null && !def.target && (def.do || []).length > 0 && (def.do || []).every((e) => Object.keys(e).some((k) => /^addMana/.test(k))));

// ---- rules other files ask about ----
Object.assign(late, {
  // "Activated abilities of sources with the chosen name can't be activated unless they're mana abilities." (Foretelling, suspending,
  // plotting and dredging a card aren't activated abilities.)
  namedOff(g, o, def) {
    if (def.foretell || def.suspend || def.plot || def.dredge || isManaAbility(def)) return null;
    const hit = chosenBy(g, 'namedOff').find((x) => named(g, o, x.name));
    return hit ? `its activated abilities are stopped (${g.cardName(g.objects.get(hit.s.source))})` : null;
  },
  // "Spells with the chosen name cost {3} more" (Disruptor Flute), "{1} more for each other spell that player has cast this turn" (Damping Sphere)
  costMore(g, pid, o, face) {
    let n = 0;
    for (const s of allStatics(g)) {
      if (s.taxPerCast) n += s.taxPerCast * (g.turn?.spellsCast?.[pid] || 0);
      if (s.taxNamed) { const name = g.objects.get(s.source)?.chosenName, k = cardOf(g, o); if (name && (name === k?.name || name === (k?.faces?.[face]?.name || k?.name))) n += s.taxNamed; }
    }
    return n;
  },
  atLeast: (g) => Math.max(0, ...allStatics(g).map((s) => s.spellsAtLeast || 0)), // Trinisphere
  // "Each opponent can't cast noncreature spells with mana value greater than the number of lands that player controls." (Lavinia)
  tooDear(g, pid, face, x) {
    if (/\bCreature\b/.test(face?.type || '') || !allStatics(g).some((s) => s.noncreatureAtMostLands && s.controller !== pid)) return null;
    let n = 0;
    for (const [, s] of String(face?.cost || '').matchAll(/\{([^}]+)\}/g)) n += /^\d+$/.test(s) ? Number(s) : s === 'X' ? x || 0 : s.startsWith('2/') ? 2 : 1;
    const lands = field(g).filter((o) => o.controller === pid && isLand(g, o)).length;
    return n > lands ? `only with mana value ${lands} or less, the number of lands you control (Lavinia)` : null;
  },
  // "Creatures entering don't cause abilities to trigger." (Torpor Orb; artifacts too: Doorkeeper Thrull)
  noEntryTriggers(g, t) {
    if (t.event?.type !== 'move' || t.event.to !== 'battlefield') return false;
    const o = at(g, t.event.newUid), type = o ? characteristics(g, o).type : t.event.creature ? 'Creature' : g.card(t.event.card)?.type || '';
    return allStatics(g).some((s) => s.entersNoTriggers && new RegExp(`\\b(?:${s.entersNoTriggers})\\b`).test(type));
  },
  bridged: (g, o) => allStatics(g).some((s) => s.handHoldsBack && (characteristics(g, o).power || 0) > zoneList(g, 'hand', s.controller).length), // Ensnaring Bridge
  colorMuted: (g, o) => !!o && !!g.turn?.colorMuted?.length && colorsOf(g, o).some((c) => g.turn.colorMuted.includes(c)), // Prismatic Strands
  // Containment Priest: what would enter as a creature (face down, it is one)
  priestStops: (g, o, faceDown, enter) => allStatics(g).some((s) => s.onlyCastCreatures) && (faceDown || /\bCreature\b/.test(cardOf(g, o)?.faces?.length > 1 && cardOf(g, o).layout !== 'split' ? cardOf(g, o).faces[enter?.face ?? 0]?.type || '' : cardOf(g, o)?.type || '')),
  // "If a card would be put into an opponent's graveyard from anywhere, exile it instead." (Leyline of the Void); "If a black or red
  // permanent, spell, or card not on the battlefield would be put into a graveyard, exile it instead." (Sanctifier en-Vec)
  yardExile: (g, o) => allStatics(g).some((s) => (s.oppCardsExiled && !o.token && s.controller !== o.owner) || (s.colorsExiled && colorsOf(g, o).some((c) => s.colorsExiled.includes(c)))),
  // "The first non-Lemur creature spell with flying you cast during each of your turns" (Momo)
  momoFirst: (g, pid, o, face) => g.turn?.active === pid && !g.turn?.flyersCast?.[pid] && flyer(g, o, face),
  // An optional additional cost ({ optional: { evidence: 6 } | { blight: 2 } }): what could pay it now (null: it can't be paid)
  optionalWith(g, pid, k, uid) {
    const l = k.evidence ? zoneList(g, 'graveyard', pid).filter((u) => u !== uid && manaValueOf(g, g.objects.get(u)) > 0) : mine(g, pid).map((o) => o.uid);
    return (k.evidence ? yardMv(g, l) >= k.evidence : l.length) ? l : null;
  },
  // what does pay it: the ones named (a.optional), else the fewest cards, or the creature that loses least
  optionalPick(g, p, k, a, uid, name) {
    const can = late.optionalWith(g, p.id, k, uid), told = [...new Set([].concat(a.optional ?? []))];
    if (!can) throw new GameError(k.evidence ? `${name}: your graveyard has too little to collect evidence ${k.evidence}` : `${name}: you have no creature to blight`);
    if (told.length) {
      const yard = zoneList(g, 'graveyard', p.id);
      if (k.evidence ? told.some((u) => u === uid || !yard.includes(u)) || yardMv(g, told) < k.evidence : told.length !== 1 || !can.includes(told[0])) throw new GameError(k.evidence ? `${name}: exile cards with total mana value ${k.evidence} or more from your graveyard` : `${name}: choose one creature you control to blight`);
      return told;
    }
    if (k.blight) return [[...can].map((u) => g.objects.get(u)).sort((x, y) => ((characteristics(g, y).toughness || 0) > k.blight) - ((characteristics(g, x).toughness || 0) > k.blight) || worth(g, x) - worth(g, y))[0].uid];
    const out = [];
    for (const u of [...can].sort((x, y) => yardMv(g, [y]) - yardMv(g, [x]))) { if (yardMv(g, out) >= k.evidence) break; out.push(u); }
    return out;
  },
  optionalPay(g, p, k, uids, name) {
    const l = uids.map((u) => g.objects.get(u)), who = names(g, l);
    if (k.evidence) for (const o of l) moveObject(g, o, 'exile', { by: p.id, quiet: true }); else putCounters(g, l[0], '-1/-1', k.blight, p.id);
    g.emit('note', { text: `${p.name} ${k.evidence ? `collected evidence ${k.evidence}, exiling ${who}` : `put ${k.blight} -1/-1 counters on ${who}`}, to cast ${name}.` }, { by: p.id });
  },
  // what the turn and the game remember for these cards
  notesF(g, ev) {
    if (ev.type === 'cast') {
      const p = g.playerById(ev.pid), sp = g.objects.get(ev.uid);
      if (p) p.castEver = true; // Once Upon a Time
      if (sp && !ev.noncreature && flyer(g, sp, sp.face || 0)) turnLog(g, 'flyersCast')[ev.pid] = true;
    }
    if (ev.type === 'move' && ev.sacrificed) turnLog(g, 'sacs')[ev.controller] = (turnLog(g, 'sacs')[ev.controller] || 0) + 1; // Obsessive Pursuit
  },
});
const flyer = (g, o, face = 0) => { const k = cardOf(g, o), f = k?.faces?.length > 1 ? k.faces[face] : k; return /^(?:[a-z ]+, )*flying\b/im.test(f?.text || '') && !/\bLemur\b/.test(f?.type || ''); };

Object.assign(IFS, {
  handless: (g, c, want) => (zoneList(g, 'hand', c.controller).length === 0) === want,
  mvIsCharges: (g, c) => { const o = g.objects.get(c.event?.uid), me = src(g, c); return !!o && !!me && spellMv(g, o) === (me.counters?.charge || 0); }, // Chalice of the Void
  mvWithinColors: (g, c) => { const o = at(g, stackObj(g, c)?.targets?.[0]); return !!o && manaValueOf(g, o) <= (stackObj(g, c)?.colorsSpent || 0); }, // Prismatic Ending
  fromYard: (g, c) => stackObj(g, c)?.castFrom === 'graveyard', // Plunder the Trollshaws
  bargained: (g, c, want) => !!stackObj(g, c)?.additionalPaid === want,
});
const exiledWith = (g, uid) => zone(g, 'exile').filter((o) => o?.exiledWith === uid);
Object.assign(NUM, {
  yardSevens: (g, c) => 2 * Math.floor(zoneList(g, 'graveyard', c.controller).length / 7), // Dark Matter Manipulator
  foeColorless: (g, c) => field(g).filter((o) => o.controller !== c.controller && isLand(g, o) && manaAbilitiesOf(g, o).some((a) => (a.choices || []).flat(2).includes('C'))).length, // Obsidian Charmaw
  exiledWithMe: (g, c) => exiledWith(g, c.source).length, // Unlicensed Hearse
  foesHurt: (g, c) => foes(g, c.controller).filter((p) => p.lostLifeThisTurn).length, // Kaito, Bane of Nightmares
});
Object.assign(OK, {
  permanentToYard: (g, x, ev) => ev.to === 'graveyard' && !ev.token && ev.owner === x.controller && !/\b(Instant|Sorcery)\b/.test(g.card(ev.card)?.type || '') && x.uid !== ev.oldUid && (at(g, x.uid)?.counters?.['-1/-1'] || 0) > 0, // Moonshadow
  spellLeftYard: (g, x, ev) => ev.owner === x.controller && /\b(Instant|Sorcery)\b/.test(g.card(ev.card)?.type || ''), // Murktide Regent
  leftWithCounters: (g, x, ev) => { const n = ev.counters?.['+1/+1'] || 0; return ev.from === 'battlefield' && ev.to !== 'battlefield' && ev.creature && ev.controller === x.controller && n > 0 && { n }; }, // The Ooze
  yoursAimedAt: (g, x, ev) => { const o = g.objects.get(ev.uid); return ev.by !== x.controller && o?.controller === x.controller && (o.zone === 'stack' ? !o.ability && /\bCreature\b/.test(typeOf(g, o)) : o.zone === 'battlefield' && isCreature(g, o)); }, // Surrak
});

// "Search its owner's graveyard, hand, and library for any number of cards with that name and exile them. Then that player shuffles."
function purge(g, c, ask, once, name, pid) {
  const all = ['graveyard', 'hand', 'library'].flatMap((z) => zone(g, z, pid).filter((o) => cardOf(g, o)?.name === name).map((o) => ({ value: o.uid, label: `${name} (${z})`, card: o.card })));
  const got = all.length ? ask('purge', c.controller, `exile which cards named ${name}? (any number)`, all, 0, all.length, true) : [];
  return once('purged', () => {
    const l = got.map((u) => g.objects.get(u)).filter(Boolean), hand = l.filter((o) => o.zone === 'hand').length;
    for (const o of l) exile(g, o);
    record(g, { type: 'searchedLibrary', pid: c.controller });
    shuffleLibrary(g, pid);
    return { n: l.length, hand };
  });
}
// The top `n`: `take` of them into your hand, the rest on the bottom (at random, or in an order you choose)
function lookTake(g, c, ask, n, take, { order = false, fits = null, may = false, show = false } = {}) {
  const pid = c.controller, l = zone(g, 'library', pid).slice(0, n), can = fits ? l.filter(fits) : l;
  if (!l.length) return `${pname(g, pid)}'s library is empty`;
  const got = can.length ? ask('take', pid, `put ${take === 1 ? 'one' : take} of the top ${l.length} into your hand${may ? '? (or choose none)' : ''}`, l.map((o) => ({ value: o.uid, label: g.cardName(o), card: o.card, ...(!can.includes(o) && { disabled: true }) })), may ? 0 : Math.min(take, can.length), take, true).filter((u) => can.some((o) => o.uid === u)) : [];
  const left = l.filter((o) => !got.includes(o.uid)), down = order && left.length > 1 ? ask('order', pid, 'the rest go to the bottom: which goes lowest?', left.map((o) => ({ value: o.uid, label: g.cardName(o), card: o.card })), 1, 1, true) : [];
  const gone = got.map((u) => g.objects.get(u));
  if (show) reveal(g, c, pid, gone);
  for (const o of gone) toHand(g, o);
  if (order) for (const o of left.sort((a, b) => down.includes(a.uid) - down.includes(b.uid))) moveObject(g, o, 'library', { by: null, quiet: true, index: -1 }); else toBottom(g, left);
  return `${pname(g, pid)} put ${show && gone.length ? names(g, gone) || 'a card' : plural(gone.length, 'card')} into their hand and the rest on the bottom`;
}

const TYPES = ['Artifact', 'Battle', 'Creature', 'Enchantment', 'Instant', 'Land', 'Planeswalker', 'Sorcery'];
Object.assign(FX, {
  // "As this enters, choose a card name."
  chooseName(g, c, ask) {
    const name = nameCard(g, ask, 'name', c.controller, 'choose a card name'), me = src(g, c);
    if (me) me.chosenName = name;
    return `${pname(g, c.controller)} named ${name}`;
  },
  // destroys everything that fits with that mana value or less (by: X, the energy paid), or exactly it (the charge counters)
  blast(g, c, ask, once, { filter, by }) {
    const so = stackObj(g, c), n = by === 'X' ? so?.x || 0 : by === 'paid' ? so?.resolving?.paidX || 0 : (at(g, c.source)?.counters || so?.countersWere)?.charge || 0;
    return run(g, c, 'destroyAll', { filter: `${filter}.${by === 'charges' ? 'mvEq' : 'mvLe'}${n}` });
  },
  strategicBetrayal(g, c, ask) {
    const pid = c.targets[0], [o] = pick(g, ask, 'who', pid, 'exile a creature you control', mine(g, pid)), n = o && g.cardName(o);
    if (o) exile(g, o);
    return said([n && `${pname(g, pid)} exiled ${n}`, run(g, c, 'exileGraveyard', true, { to: 'target' })]);
  },
  exileHere(g, c) { const l = (c.targets || []).map((u) => g.objects.get(u)).filter((o) => o?.zone === 'graveyard'), n = names(g, l); for (const o of l) exile(g, o, { with: c.source }); return l.length ? `exiled ${n}` : null; },
  ghosts(g, c) {
    const l = exiledWith(g, c.source).filter((o) => isA(g, o, 'Creature')).map((o) => enters(g, o, c.controller, { counters: { flying: 1 } })).filter(Boolean);
    for (const o of l) { o.baseNow = [1, 1]; o.addTypes = [...(o.addTypes || []), 'Spirit']; }
    return l.length ? `${names(g, l)} entered as 1/1 flying Spirits` : 'no creature cards were exiled with it';
  },
  ownYardExile(g, c, ask) { const pid = c.targets[0], [o] = pick(g, ask, 'card', pid, 'exile a card from your graveyard', zone(g, 'graveyard', pid)), n = o && g.cardName(o); if (o) exile(g, o); return n ? `${pname(g, pid)} exiled ${n}` : 'that graveyard is empty'; },
  atraxa(g, c, ask, once) {
    const pid = c.controller, ids = once('top', () => { const l = zone(g, 'library', pid).slice(0, 10); reveal(g, c, pid, l); return l.map((o) => o.uid); }), got = [];
    for (const t of TYPES) {
      const can = ids.map((u) => g.objects.get(u)).filter((o) => !got.includes(o.uid) && isA(g, o, t));
      if (can.length) got.push(...pick(g, ask, t, pid, `put ${/^[AEI]/.test(t) ? 'an' : 'a'} ${t.toLowerCase()} card into your hand? (or none)`, can, 0, 1).map((o) => o.uid));
    }
    const l = got.map((u) => g.objects.get(u)), n = names(g, l);
    toBottom(g, ids.filter((u) => !got.includes(u)).map((u) => g.objects.get(u)));
    for (const o of l) toHand(g, o);
    return `${pname(g, pid)} put ${n || 'nothing'} into their hand and the rest on the bottom`;
  },
  surgical(g, c, ask, once) {
    const o = g.objects.get(c.targets[0]), is = once('is', () => (o?.zone === 'graveyard' ? { name: cardOf(g, o)?.name, pid: o.owner } : null));
    if (!is) return null;
    return `exiled ${plural(purge(g, c, ask, once, is.name, is.pid).n, 'card')} named ${is.name}; ${pname(g, is.pid)} shuffled`;
  },
  thorCard(g, c) { const o = g.objects.get(c.targets[0]), x = o?.zone === 'graveyard' && exile(g, o); return x ? plays(x, { pid: c.controller, turn: now(g), untilNext: true }) && `exiled ${g.cardName(x)}; it can be played until the end of ${pname(g, c.controller)}'s next turn` : null; },
  // "This land becomes a 3/3 creature …. It's still a land.": for good
  liveLand(g, c, ask, once, { everyType, ...spec }) { const o = src(g, c); if (!o) return null; o.animated = spec; if (everyType) o.everyTypeKept = true; return `${g.cardName(o)} became a ${spec.pt.join('/')} creature`; },
  campfire(g, c) {
    const pid = c.controller, l = [...zone(g, 'command', pid), ...zone(g, 'graveyard', pid)].filter((o) => o?.isCommander && o.owner === pid), n = names(g, l);
    for (const o of l) toHand(g, o);
    for (const o of zone(g, 'graveyard', pid)) moveObject(g, o, 'library', { by: null, quiet: true });
    shuffleLibrary(g, pid);
    return said([n && `${n} went to ${pname(g, pid)}'s hand`, `${pname(g, pid)} shuffled their graveyard into their library`]);
  },
  selfBackTapped(g, c) { const o = g.objects.get(c.source), x = o?.zone === 'graveyard' && enters(g, o, o.owner, { tapped: true }); return x ? `${g.cardName(x)} came back tapped` : null; },
  relearn(g, c, ask) {
    const pid = c.controller, yard = zone(g, 'graveyard', pid), me = src(g, c);
    if (yard.length < 8 || !yes(ask, 'may', pid, 'exile eight cards from your graveyard? If you do, it becomes prepared', 'Exile eight')) return null;
    for (const o of pick(g, ask, 'cards', pid, 'exile which eight cards?', yard, 8, 8)) exile(g, o);
    return said(['exiled eight cards', me && run(g, c, 'prepare', true, { to: 'self' })]);
  },
  shedMinus(g, c) { const o = src(g, c); if (!(o?.counters?.['-1/-1'] > 0)) return null; o.counters['-1/-1'] -= 1; if (!o.counters['-1/-1']) delete o.counters['-1/-1']; return `a -1/-1 counter came off ${g.cardName(o)}`; },
  lynx(g, c) { const me = src(g, c) || g.objects.get(c.event?.newUid); return said(inTurnOrder(g, g.turn.active).map((p) => { const n = field(g).filter((o) => o.controller === p.id && matches(g, 'land.nonBasic', o, {})).length; return n ? dealDamage(g, me, p.id, n, c) : null; })) || 'nobody controls a nonbasic land'; },
  // Captain Kirk: one of the three, or any number of them with no cards in hand (chosen as the ability resolves)
  kirkModes(g, c, ask, once) {
    const pid = c.controller, free = once('free', () => zoneList(g, 'hand', pid).length === 0);
    const got = ask('modes', pid, free ? 'choose one or more' : 'choose one', [{ value: 'loot', label: 'Discard a card, then draw a card' }, { value: 'officer', label: 'Create a 1/1 red Officer' }, { value: 'pump', label: 'Your creatures get +1/+0' }], 1, free ? 3 : 1), out = [];
    if (got.includes('loot')) {
      const [o] = pick(g, ask, 'card', pid, 'discard a card', zone(g, 'hand', pid), 1, 1, true);
      out.push(once('loot', () => { const [d] = o ? discard(g, pid, [o]) : []; drawCards(g, pid, 1, { by: null, source: c }); return `${d ? `discarded ${d.name} and ` : ''}drew a card`; }));
    }
    if (got.includes('officer')) out.push(run(g, c, 'createToken', { name: 'Officer', pt: [1, 1], colors: ['R'], types: 'Token Creature — Officer', keywords: [], text: '' }));
    if (got.includes('pump')) out.push(run(g, c, 'pump', [1, 0], { to: 'all:creature.you' }));
    return said(out);
  },
  flowState(g, c, ask, once) { const pid = c.controller, two = once('two', () => ['Instant', 'Sorcery'].every((t) => zone(g, 'graveyard', pid).some((o) => isA(g, o, t)))); return lookTake(g, c, ask, 3, two ? 2 : 1, { order: true }); },
  starCharts(g, c, ask) { return lookTake(g, c, ask, field(g).filter((o) => o.controller === c.controller && isLand(g, o)).length, stackObj(g, c)?.kicked ? 2 : 1); },
  onceUpon(g, c, ask) { return lookTake(g, c, ask, 5, 1, { fits: (o) => isA(g, o, 'Creature') || isLand(g, o), may: true, show: true }); },
  hydraGives(g, c, ask) {
    const me = src(g, c), l = mine(g, c.controller).filter((o) => o !== me);
    if (!(me?.counters?.['+1/+1'] > 0) || !yes(ask, 'may', c.controller, 'remove a +1/+1 counter from it, to put one on each other creature you control?', 'Remove it')) return null;
    me.counters['+1/+1'] -= 1; if (!me.counters['+1/+1']) delete me.counters['+1/+1'];
    for (const o of l) putCounters(g, o, '+1/+1', 1, c.controller);
    return `a +1/+1 counter on each of ${plural(l.length, 'other creature')}`;
  },
  annex(g, c) { return field(g).some((o) => o.controller === c.controller && matches(g, 'permanent.Demon', o, { controller: c.controller })) ? said([run(g, c, 'loseLife', 2, { to: 'eachOpponent' }), run(g, c, 'gainLife', 2, { to: 'you' })]) : run(g, c, 'loseLife', 2, { to: 'you' }); },
  sanctify(g, c) { const l = g.players.flatMap((p) => zone(g, 'graveyard', p.id)).filter((o) => colorsOf(g, o).some((x) => 'BR'.includes(x))); for (const o of l) exile(g, o); return l.length ? `exiled ${plural(l.length, 'black or red card')}` : 'no black or red cards in graveyards'; },
  muteWhileHere(g, c) { const o = tgt(g, c), me = src(g, c); if (!o || !me) return null; o.mutedBy = me.uid; return `${g.cardName(o)} loses all abilities while ${g.cardName(me)} stays`; },
  pixie(g, c) { const o = tgt(g, c), n = o && g.cardName(o), me = src(g, c); if (!o) return null; toHand(g, o); return said([`${n} went back to its owner's hand`, me && `${putCounters(g, me, '+1/+1', 1, c.controller)} +1/+1 counter on ${g.cardName(me)}`]); },
  // "When this is put into a graveyard from the battlefield, its owner shuffles it into their library."
  backIntoLibrary(g, c) { const o = goneCard(g, c, ['graveyard']); if (!o) return null; const n = g.cardName(o); moveObject(g, o, 'library', { by: null, quiet: true }); shuffleLibrary(g, o.owner); return `${pname(g, o.owner)} shuffled ${n} into their library`; },
  dropCounter(g, c, ask, once, arg, eff) {
    const me = src(g, c), kinds = Object.keys(me?.counters || {}).filter((k) => me.counters[k] > 0);
    const [k] = kinds.length ? ask('kind', c.controller, `remove a counter from ${g.cardName(me)}? (or choose none)`, kinds.map((x) => ({ value: x, label: `${x} counter` })), 0, 1) : [];
    if (!k) return null;
    me.counters[k] -= 1; if (!me.counters[k]) delete me.counters[k];
    mark(g, c, eff);
    return `a ${k} counter came off ${g.cardName(me)}`;
  },
  steamcore(g, c, ask, once) {
    const pid = c.controller;
    once('draw', () => drawCards(g, pid, 2, { by: null, source: c }) && true);
    const hand = zone(g, 'hand', pid), good = hand.filter((o) => isSpellCard(g, o) || (isA(g, o, 'Creature') && (cardOf(g, o)?.keywords || []).some((k) => /^flying$/i.test(k))));
    const [one] = good.length && hand.length > 1 ? pick(g, ask, 'one', pid, 'discard one instant, sorcery or flying creature card? (or choose none and discard two cards)', good, 0, 1, true) : [];
    const l = one ? [one] : pick(g, ask, 'two', pid, 'discard two cards', hand, 2, 2, true);
    return `drew two cards, then discarded ${discard(g, pid, l).map((d) => d.name).join(' and ') || 'nothing'}`;
  },
  backToHand(g, c) { const o = g.objects.get(c.targets?.[0]); if (!o || !['stack', 'battlefield'].includes(o.zone)) return null; const n = g.cardName(o); toHand(g, o); return `${n} went back to its owner's hand`; },
  yardToTop(g, c) { const o = g.objects.get(c.targets?.[0]); if (o?.zone !== 'graveyard') return null; const n = g.cardName(o); moveObject(g, o, 'library', { by: null, quiet: true, index: 0 }); return `${n} went on top of the library`; },
  trespass(g, c) {
    const l = (c.targets || []).map((u) => g.objects.get(u)).filter((o) => o?.zone === 'graveyard'), n = l.filter((o) => isA(g, o, 'Creature')).length, what = names(g, l);
    for (const o of l) exile(g, o);
    return said([what && `exiled ${what}`, n > 0 && run(g, c, 'loseLife', n, { to: 'eachOpponent' }), n > 0 && run(g, c, 'gainLife', n, { to: 'you' })]);
  },
  pyromancer(g, c, ask) {
    const pid = c.controller, gone = discard(g, pid, pick(g, ask, 'two', pid, 'discard two cards', zone(g, 'hand', pid), 2, 2, true)), n = gone.filter((d) => !/\bLand\b/.test(d.type)).length;
    drawCards(g, pid, 2, { by: null, source: c });
    return said([gone.length && `discarded ${gone.map((d) => d.name).join(' and ')}`, 'drew two cards', n > 0 && run(g, c, 'createToken', { n, name: 'Elemental', pt: [1, 1], colors: ['R'], types: 'Token Creature — Elemental', keywords: [], text: '' })]);
  },
  // each player in turn order, in secret; then the cards enter together
  showAndTell(g, c, ask) {
    const got = inTurnOrder(g, c.controller).map((p) => [p, pick(g, ask, `${p.id}card`, p.id, 'put an artifact, creature, enchantment, or land card from your hand onto the battlefield? (or none)', zone(g, 'hand', p.id).filter((o) => /\b(Artifact|Creature|Enchantment|Land)\b/.test(typeOf(g, o))), 0, 1, true)[0]]);
    return said(got.map(([p, o]) => { const x = o && enters(g, o, p.id); return x ? `${p.name} put ${g.cardName(x)} onto the battlefield` : `${p.name} put nothing`; }));
  },
  therapy(g, c, ask, once) {
    const name = nameCard(g, ask, 'name', c.controller, 'choose a nonland card name', (k) => !/^[^/]*\bLand\b/.test(k.type || '')), pid = c.targets[0], hand = zone(g, 'hand', pid);
    once('show', () => { reveal(g, c, pid, hand); return true; });
    const l = hand.filter((o) => named(g, o, name));
    discard(g, pid, l);
    return `${pname(g, c.controller)} named ${name}: ${pname(g, pid)} discarded ${plural(l.length, 'card')}`;
  },
  noPrevention(g, c) { tilEnd(g, c, { damageUnpreventable: true }); return 'damage can’t be prevented this turn'; },
  familiar(g, c, ask, once) {
    const got = foes(g, c.controller).map((p) => [p, pick(g, ask, `${p.id}card`, p.id, 'discard a card', zone(g, 'hand', p.id), 1, 1, true)[0]]), short = got.filter(([, o]) => !o).length;
    const out = once('discard', () => got.map(([p, o]) => (o ? `${p.name} discarded ${discard(g, p.id, [o])[0].name}` : `${p.name} couldn't`)));
    if (short) drawCards(g, c.controller, short, { by: null, source: c });
    return said([...out, short > 0 && `${pname(g, c.controller)} drew ${plural(short, 'card')}`]);
  },
  coverUp(g, c, ask, once) {
    const out = [once('wrath', () => run(g, c, 'destroyAll', { filter: 'creature' }))];
    if (!stackObj(g, c)?.kicked) return out[0];
    const [o] = pick(g, ask, 'card', c.controller, 'exile a card from an opponent’s graveyard', foes(g, c.controller).flatMap((p) => zone(g, 'graveyard', p.id)));
    const is = once('is', () => { if (!o) return null; const r = { name: cardOf(g, o)?.name, pid: o.owner }; exile(g, o); return r; });
    if (!is) return said(out);
    const r = purge(g, c, ask, once, is.name, is.pid);
    if (r.hand) drawCards(g, is.pid, r.hand, { by: null, source: c });
    return said([...out, `exiled ${plural(r.n + 1, 'card')} named ${is.name}`, r.hand > 0 && `${pname(g, is.pid)} drew ${plural(r.hand, 'card')}`]);
  },
  strands(g, c, ask) { const [k] = ask('color', c.controller, 'prevent all damage from sources of which color this turn?', Object.entries(COLOR_NAMES).map(([value, label]) => ({ value, label }))); (g.turn.colorMuted ||= []).push(k); return `all damage from ${COLOR_NAMES[k].toLowerCase()} sources is prevented this turn`; },
  pursuit(g, c) {
    const o = tgt(g, c), n = g.turn?.sacs?.[c.controller] || 0;
    if (!o || !n) return null;
    if (n >= 3) run(g, c, 'grantKeyword', 'lifelink', { to: 'target' });
    return `${putCounters(g, o, '+1/+1', n, c.controller)} +1/+1 counters on ${g.cardName(o)}${n >= 3 ? ', and it has lifelink this turn' : ''}`;
  },
  robbery(g, c) {
    const pid = c.targets[0], l = zone(g, 'library', pid).slice(0, stackObj(g, c)?.x || 0);
    for (const o of l) { const x = exile(g, o, { faceDown: true }); if (x) Object.assign(x, { hiddenFromOwner: true, revealedTo: [c.controller], playableBy: { pid: c.controller, turn: now(g), whileExiled: true, anyMana: true } }); }
    return `${pname(g, pid)} exiled ${plural(l.length, 'card')} face down; ${pname(g, c.controller)} may look at and play them`;
  },
  blackSun(g, c) {
    const l = field(g).filter((o) => isCreature(g, o) && manaValueOf(g, o) <= (stackObj(g, c)?.x || 0));
    for (const o of l) o.temp = { ...o.temp, loseAll: true };
    return l.length ? run(g, c, 'destroy', true, { to: 'target' }, l.map((o) => o.uid)) : 'no creature is small enough';
  },
  windingWay(g, c, ask, once, kind) {
    const pid = c.controller, l = zone(g, 'library', pid).slice(0, 4), fit = l.filter((o) => isA(g, o, kind)), n = names(g, fit);
    reveal(g, c, pid, l);
    for (const o of l) if (fit.includes(o)) toHand(g, o); else toYard(g, o);
    return `${pname(g, pid)} put ${n || 'nothing'} into their hand and ${plural(l.length - fit.length, 'card')} into their graveyard`;
  },
  highwayRobbery(g, c, ask) {
    const pid = c.controller, hand = zone(g, 'hand', pid), lands = field(g).filter((o) => o.controller === pid && isLand(g, o));
    const [how] = ask('how', pid, 'discard a card or sacrifice a land, to draw two cards?', [hand.length && { value: 'discard', label: 'Discard a card' }, lands.length && { value: 'land', label: 'Sacrifice a land' }, { value: 'no', label: 'Neither' }].filter(Boolean));
    if (how === 'no') return 'nothing was given up';
    const [o] = pick(g, ask, 'what', pid, how === 'land' ? 'sacrifice which land?' : 'discard which card?', how === 'land' ? lands : hand, 1, 1, how !== 'land');
    const gone = how === 'land' ? `sacrificed ${sac(g, o)}` : `discarded ${discard(g, pid, [o])[0].name}`;
    drawCards(g, pid, 2, { by: null, source: c });
    return `${pname(g, pid)} ${gone} and drew two cards`;
  },
});
