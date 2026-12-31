// One-off rules of the newest precons, fourth part (cards/scripts-loaded4.js: Multiverse Reforged and the Marvel decks), by name:
// see FX, IFS, NUM, OK and WORDS in loaded-kit.js and how they're told in effects-loaded3.js.
import { zoneList, drawCards, millCards, setController, shuffleLibrary } from './zones.js';
import { characteristics, isCreature } from './layers.js';
import { matches, manaValueOf } from './targets-filter.js';
import { record } from './triggers.js';
import { putCounters } from './counters.js';
import { rand } from './util.js';
import { payGeneric } from './effects-me2.js';
import { goneCard } from './effects-loaded.js';
import { late, FX, IFS, NUM, OK, WORDS, at, field, typeOf, names, inTurnOrder, foes, those, mine, power, zone, entered } from './loaded-kit.js';
import { run, yes, pick, tgt, src, kw, rule, isLand, exile, toHand, toYard, sac, discard, reveal, enters, isA, toBottom, said } from './effects-loaded3.js';

// ---- short words ----
export const top = (g, pid) => g.objects.get(zoneList(g, 'library', pid)[0]);
// Cards from the top of a library until `n` of them fit: { hits, rest }, all still in the library
export const until = (g, pid, fits, n = 1) => { const hits = [], rest = []; for (const u of [...zoneList(g, 'library', pid)]) { if (hits.length >= n) break; const o = g.objects.get(u); (fits(o) ? hits : rest).push(o); } return { hits, rest }; };
export const nonlandCard = (g, o) => !/\bLand\b/.test(typeOf(g, o));
export const suspendIt = (g, o, n) => { const x = o.zone === 'exile' ? o : exile(g, o); if (x) { x.suspended = true; x.counters = { ...(x.counters || {}), time: n }; } return x; };
export const plays = (o, more) => { if (o) o.playableBy = more; return o; };
export const now = (g) => g.turn?.number;
// "… connives": its controller draws, then discards; a nonland card puts a +1/+1 counter on it
export function connive(g, c, ask, once, o, id = 'connive') {
  const pid = o.controller, n = g.cardName(o);
  once(`${id}draw`, () => drawCards(g, pid, 1, { by: null, source: c }) && true);
  const [x] = pick(g, ask, `${id}card`, pid, `${n} connives: discard a card`, zone(g, 'hand', pid), 1, 1, true), [d] = x ? discard(g, pid, [x]) : [];
  const up = d && !/\bLand\b/.test(d.type) && at(g, o.uid) ? putCounters(g, o, '+1/+1', 1, pid) : 0;
  record(g, { type: 'connived', uid: o.uid, controller: pid });
  return `${n} connived${d ? `, discarding ${d.name}` : ''}${up ? ' and got a +1/+1 counter' : ''}`;
}
// "That player faces a villainous choice — A, or B": the player picks which happens
export const villainous = (ask, id, pid, a, b) => ask(id, pid, 'a villainous choice', [{ value: 'a', label: a }, { value: 'b', label: b }])[0];
const eventObj = (g, c) => at(g, c.event?.uid) || at(g, c.event?.newUid);

Object.assign(IFS, {
  firstNoncreature: (g, c) => Number(g.turn?.noncreatureCast?.[c.controller] || 0) === 1, // "your first noncreature spell each turn"
  discardedNow: (g, c) => (g.turn?.discarded?.[c.controller] || 0) > 0,
  noDiscardNow: (g, c) => !(g.turn?.discarded?.[c.controller] > 0),
  oncePerTurnLeft: (g, c, key) => !g.turn?.gates?.[`${key}${c.source}`],
  tokenHere: (g, c, name) => field(g).some((o) => o.controller === c.controller && o.token && characteristics(g, o).name === name),
});
Object.assign(NUM, {
  unspentMana: (g, c) => Object.values(g.playerById(c.controller)?.manaPool || {}).reduce((a, b) => a + b, 0), // Omnath, Locus of the Void
  discardedNow: (g, c) => g.turn?.discarded?.[c.controller] || 0, // Living Laser
});
Object.assign(OK, {
  yoursConnived: (g, x, ev) => at(g, ev.uid)?.controller === x.controller,
  landDiscarded: (g, x, ev) => ev.from === 'hand' && ev.to === 'graveyard' && ev.owner === x.controller && !!ev.newUid && isLand(g, g.objects.get(ev.newUid) || {}), // Doctor Doom, King of Latveria
  monarchHit: (g, x, ev) => { const uids = [...new Set(ev.hits.filter((h) => h.player === x.controller).map((h) => h.uid))]; return ev.monarch === x.controller && uids.length > 0 && { uids }; }, // Tamiyo: "while you're the monarch", before the hit takes it
  sixthPlan: (g, x, ev) => ev.uid === x.uid && ev.kind === 'plan' && ev.total >= 6 && ev.total - ev.n < 6, // Glorious Purpose
  kangMarked: (g, x, ev) => !!g.objects.get(ev.uid)?.kangBy?.includes(x.controller), // Kang Dynasty
  yourAttackOnEnchanted: (g, x, ev) => { const h = g.objects.get(x.uid)?.enchantedPlayer; return ev.controller === x.controller && ev.uids.some((u) => { const a = g.objects.get(u); return a?.attacking === h && !a.attackPerm; }); }, // Archnemesis
});

Object.assign(FX, {
  // ---- Multiverse Reforged ----
  // Jace, Multiverse Architect: "they may pay {2}. If they don't, creatures they control can't attack Jaces you control this turn."
  jaceToll(g, c, ask) {
    const p = g.playerById(g.turn?.active);
    if (!p || p.id === c.controller) return null;
    if (yes(ask, 'pay', p.id, `pay {2} so that your creatures can attack ${g.playerName(c.controller)}'s Jaces this turn?`, 'Pay {2}', 'Don’t pay') && payGeneric(g, p, 2)) return `${p.name} paid {2}`;
    (g.turn.jacesOff ||= []).push(c.controller);
    return `${p.name}'s creatures can't attack ${g.playerName(c.controller)}'s Jaces this turn`;
  },
  // Dack Fayden: that many creature cards onto the battlefield, goaded for good, each to a different opponent of your choice
  dack(g, c, ask, once) {
    const pid = c.controller, them = foes(g, pid);
    const ids = once('reveal', () => {
      const { hits } = until(g, pid, (o) => isA(g, o, 'Creature'), them.length);
      reveal(g, c, pid, hits);
      const made = hits.map((o) => enters(g, o, pid)).filter(Boolean);
      for (const o of made) o.goadedForever = [...(o.goadedForever || []), pid];
      shuffleLibrary(g, pid);
      return made.map((o) => o.uid);
    });
    const got = [], out = [];
    for (const u of ids) {
      const o = at(g, u), can = them.filter((p) => !got.includes(p.id));
      if (!o || !can.length) continue;
      const [to] = ask(u, pid, `which opponent gains control of ${g.cardName(o)}?`, can.map((p) => ({ value: p.id, label: p.name })));
      got.push(to);
      out.push([o, to]);
    }
    for (const [o, to] of out) setController(g, o, to);
    return said(out.map(([o, to]) => `${g.playerName(to)} gained control of ${g.cardName(o)}`));
  },
  // Teferi's Reproach: the opponent is untouchable until their next turn, their nonland permanents phased out
  reproach(g, c) {
    const p = g.playerById(c.targets?.[0]);
    if (!p) return null;
    p.timeOut = { life: p.life };
    run(g, { ...c, controller: p.id }, 'phaseOutUids', field(g).filter((o) => o.controller === p.id && !o.attachedTo && !/\bLand\b/.test(characteristics(g, o).type)).map((o) => o.uid));
    return `${p.name}'s life total can't change and nothing can touch them until their next turn; their nonland permanents phased out`;
  },
  // Jhoira: the target opponent's library down to a historic permanent card, which is yours; you lose life equal to its mana value
  jhoira(g, c) {
    const pid = c.targets?.[0], { hits: [o], rest } = until(g, pid, (x) => /\b(Legendary|Artifact|Saga)\b/.test(typeOf(g, x)) && !/\b(Instant|Sorcery)\b/.test(typeOf(g, x)));
    reveal(g, c, pid, [...rest, ...(o ? [o] : [])]);
    const mv = o ? manaValueOf(g, o) : 0, b = o && enters(g, o, c.controller);
    toBottom(g, rest);
    return said([b && `${g.cardName(b)} entered under ${g.playerName(c.controller)}'s control`, mv && run(g, c, 'loseLife', mv, { to: 'you' })]);
  },
  // Niv-Mizzet, Ghost Counsel: "you may pay that much life. If you do, draw that many cards."
  payToDraw(g, c, ask) {
    const n = c.event?.n || 0, p = g.playerById(c.controller);
    if (!n || p.life < n || !yes(ask, 'pay', p.id, `pay ${n} life to draw ${n} card${n > 1 ? 's' : ''}?`, `Pay ${n} life`)) return null;
    p.life -= n;
    return said([`paid ${n} life`, run(g, c, 'draw', n)]);
  },
  // Tamiyo: "tap those creatures and put a stun counter on each of them"
  stunHitters(g, c) {
    const got = (c.event?.extra?.uids || []).map((u) => at(g, u)).filter((o) => o && isCreature(g, o));
    for (const o of got) { if (!o.tapped) run(g, c, 'tap', true, { to: 'target' }, [o.uid]); putCounters(g, o, 'stun', 1, c.controller); }
    return got.length ? `tapped and stunned ${names(g, got)}` : null;
  },
  // The Ur-Sphinx: each player mills that many; then, for each player, one of what they milled may be cast free
  urSphinx(g, c, ask, once) {
    const n = Math.max(1, those(g, 'creature.you.attacking.Sphinx', c).length);
    const lists = once('mill', () => inTurnOrder(g, c.controller).map((p) => { const was = new Set(zoneList(g, 'graveyard', p.id)); millCards(g, p.id, n, { by: null }); return zoneList(g, 'graveyard', p.id).filter((u) => !was.has(u)); }));
    for (const l of lists) if (l.some((u) => nonlandCard(g, g.objects.get(u)))) run(g, c, 'castFromHandFree', { fromTarget: true, prompt: 'cast one of these milled cards without paying its mana cost?' }, {}, l);
    return `each player milled ${n}`;
  },
  // "choose a card type" as Serra's Emissary enters
  cardType(g, c, ask) { const o = src(g, c), [t] = ask('type', c.controller, 'choose a card type', ['Creature', 'Artifact', 'Enchantment', 'Instant', 'Sorcery', 'Planeswalker', 'Land'].map((v) => ({ value: v, label: v }))); if (o) o.chosenCardType = t; return `${t} was chosen`; },
  sunfall(g, c) { const all = field(g).filter((o) => isCreature(g, o)); for (const o of all) exile(g, o); return all.length ? said([`exiled ${all.length} creature${all.length > 1 ? 's' : ''}`, run(g, c, 'incubate', all.length)]) : null; },
  // Mass Polymorph: your creatures exiled, as many creature cards from your library in their place
  polymorph(g, c) {
    const pid = c.controller, all = mine(g, pid);
    for (const o of all) exile(g, o);
    const { hits } = until(g, pid, (o) => isA(g, o, 'Creature'), all.length), n = names(g, hits);
    if (all.length) reveal(g, c, pid, hits);
    for (const o of all.length ? hits : []) enters(g, o, pid);
    shuffleLibrary(g, pid);
    return all.length ? said([`exiled ${all.length}`, n && `${n} entered`]) : null;
  },
  // Occult Epiphany: "Draw X cards, then discard X cards. Create a … Spirit … for each card type among cards discarded this way."
  epiphany(g, c, ask, once, token) {
    const pid = c.controller, x = g.objects.get(c.stackUid)?.x || 0;
    once('draw', () => drawCards(g, pid, x, { by: null, source: c }) && true);
    const got = discard(g, pid, pick(g, ask, 'cards', pid, `discard ${x} card${x === 1 ? '' : 's'}`, zone(g, 'hand', pid), x, x, true));
    const kinds = ['Artifact', 'Battle', 'Creature', 'Enchantment', 'Instant', 'Land', 'Planeswalker', 'Sorcery', 'Kindred'].filter((k) => got.some((d) => new RegExp(`\\b${k}\\b`).test(d.type)));
    return said([got.length && `discarded ${got.map((d) => d.name).join(', ')}`, kinds.length && run(g, c, 'createToken', { ...token, n: kinds.length })]);
  },
  // Currency Converter: the discarded card exiled with it, and later put into its owner's graveyard for a token
  convertIn(g, c) { const o = goneCard(g, c, ['graveyard']), n = o && g.cardName(o); return o && exile(g, o, { with: c.source }) ? `exiled ${n}` : null; },
  convertOut(g, c, ask, once, token) {
    const [o] = pick(g, ask, 'card', c.controller, 'put which exiled card into its owner’s graveyard?', zone(g, 'exile').filter((x) => x.exiledWith === c.source));
    if (!o) return null;
    const land = isLand(g, o), n = g.cardName(o);
    toYard(g, o);
    return said([`${n} went to the graveyard`, run(g, c, 'createToken', land ? { kind: 'Treasure' } : token)]);
  },
  // Proteus Staff: the creature under its owner's library, its controller's next creature card in its place
  proteus(g, c) {
    const t = tgt(g, c);
    if (!t) return null;
    const pid = t.controller, n = g.cardName(t);
    run(g, c, 'tuck', 'bottom', { to: 'target' });
    const { hits: [o], rest } = until(g, pid, (x) => isA(g, x, 'Creature'));
    reveal(g, c, pid, [...rest, ...(o ? [o] : [])]);
    const b = o && enters(g, o, pid);
    toBottom(g, rest);
    return said([`${n} went to the bottom of its owner's library`, b && `${g.cardName(b)} entered under ${g.playerName(pid)}'s control`]);
  },
  // "put a card from your hand on the bottom of your library"
  bottomFromHand(g, c, ask) { const [o] = pick(g, ask, 'card', c.controller, 'put a card from your hand on the bottom of your library', zone(g, 'hand', c.controller), 1, 1, true); if (o) toBottom(g, [o]); return o && 'a card went to the bottom of the library'; },
  // "Empower Jace N": N loyalty counters on a Jace token you control, made first if you have none
  empower(g, c, ask, once, n = 1) {
    const jaces = () => field(g).filter((o) => o.controller === c.controller && o.token && /\bPlaneswalker\b.*\bJace\b/.test(characteristics(g, o).type));
    if (!jaces().length) once('make', () => run(g, c, 'createToken', JACE));
    const [o] = pick(g, ask, 'which', c.controller, 'which Jace token?', jaces());
    if (!o) return null;
    putCounters(g, o, 'loyalty', n, c.controller);
    return `put ${n} loyalty counter${n > 1 ? 's' : ''} on Jace`;
  },

  // ---- Doom Prevails ----
  connive(g, c, ask, once, who = 'event') { const o = who === 'self' ? src(g, c) : who === 'target' ? tgt(g, c) : eventObj(g, c); return o ? connive(g, c, ask, once, o) : null; },
  // Extract Power: each library's top card, face down in exile and free for you as long as it stays
  extract(g, c) {
    const got = inTurnOrder(g, c.controller).map((p) => top(g, p.id)).filter(Boolean).map((o) => exile(g, o, { faceDown: true })).filter(Boolean);
    for (const x of got) { x.faceDown = true; x.revealedTo = [c.controller]; plays(x, { pid: c.controller, turn: now(g), free: true, whileExiled: true }); }
    return `exiled ${got.length} cards face down; ${g.playerName(c.controller)} may play them free`;
  },
  // Glorious Purpose, the sixth plan counter
  purpose(g, c, ask, once) {
    const pid = c.controller, ids = once('go', () => {
      const me = src(g, c);
      if (!me || me.controller !== pid) return [];
      sac(g, me);
      return [1, 2, 3, 4].map(() => top(g, pid) && exile(g, top(g, pid))?.uid).filter(Boolean);
    });
    const cards = ids.map((u) => g.objects.get(u)).filter((o) => o?.zone === 'exile');
    if (!cards.length) return null;
    const got = pick(g, ask, 'cast', pid, 'cast which of these without paying their mana costs? (the rest go to your hand)', cards.filter((o) => nonlandCard(g, o)), 0, 4), rest = cards.filter((o) => !got.includes(o));
    for (const o of rest) toHand(g, o);
    if (got.length) run(g, c, 'castFromHandFree', { zones: ['exile'], only: got.map((o) => o.uid), count: got.length, prompt: 'cast one of them without paying its mana cost?' });
    return said([rest.length && `${rest.length} card${rest.length > 1 ? 's' : ''} went to hand`, got.length && `casting ${names(g, got)}`]);
  },
  // Helmut Zemo: the card may be cast from the graveyard this turn, then goes to exile; casting it puts a counter on Zemo
  zemo(g, c) {
    const o = g.objects.get(c.targets?.[0]);
    if (o?.zone !== 'graveyard') return null;
    plays(o, { pid: c.controller, turn: now(g), fromGraveyard: true, paid: true, exileAfter: true });
    (g.turn.whenCast ||= []).push({ pid: c.controller, from: 'graveyard', cards: [o.card], counterOn: c.source, name: c.name });
    return `${g.playerName(c.controller)} may cast ${g.cardName(o)} from their graveyard this turn`;
  },
  // Kang Dynasty: tap and goad them; until your next turn, each hit on a player draws you a card
  kangTap(g, c) {
    const got = (c.targets || []).map((u) => at(g, u)).filter(Boolean);
    for (const o of got) o.kangBy = [...(o.kangBy || []), c.controller];
    return got.length ? said([run(g, c, 'tap', true, { to: 'target' }), run(g, c, 'goad', true, { to: 'target' })]) : null;
  },
  // Damocles Base: "They sacrifice a nontoken creature of their choice, or they lose 2 life and you draw two cards."
  damocles(g, c, ask) {
    const pid = c.event?.player, all = mine(g, pid).filter((o) => !o.token && o.noSacBy !== pid);
    const w = villainous(ask, 'choice', pid, 'Sacrifice a nontoken creature', `Lose 2 life, and ${g.playerName(c.controller)} draws two cards`);
    if (w === 'b') return said([run(g, c, 'loseLife', 2, { to: 'eventPlayer' }), run(g, c, 'draw', 2)]);
    const [o] = pick(g, ask, 'which', pid, 'sacrifice which creature?', all);
    return o ? `${g.playerName(pid)} sacrificed ${sac(g, o)}` : `${g.playerName(pid)} had nothing to sacrifice`;
  },
  // Klaw: the top card of that player's library, face down, playable by you as long as it stays exiled
  klaw(g, c) { const o = top(g, c.event?.player), x = o && exile(g, o, { faceDown: true }); if (!x) return null; x.faceDown = true; x.revealedTo = [c.controller]; plays(x, { pid: c.controller, turn: now(g), whileExiled: true, anyMana: true }); return `exiled the top card of ${g.playerName(c.event.player)}'s library face down`; },
  // Batroc: damage equal to his power to each of up to as many targets as he was kicked
  batroc(g, c) { const me = src(g, c) || c.event?.snap, n = me?.kicked === true ? 1 : Number(me?.kicked || 0), l = (c.targets || []).slice(0, n); return l.length && me ? run(g, c, 'damage', power(g, me), { to: 'target' }, l) : null; },
  noSac(g, c) { const o = tgt(g, c); if (o) o.noSacBy = o.controller; return null; }, // Stilt-Man: "This permanent can't be sacrificed", as long as they hold it
  subtype(g, c, ask, once, t) { const o = tgt(g, c); if (o) o.temp = { ...o.temp, subtypes: [...(o.temp?.subtypes || []), t] }; return null; }, // "becomes a Villain in addition to its other types" this turn
  nemesis(g, c) { const h = src(g, c)?.enchantedPlayer; return said([g.playerById(h) && run(g, c, 'loseLife', 2, { to: `pids:${h}` }), run(g, c, 'draw', 1), run(g, c, 'gainLife', 2)]); },
  moveCurse(g, c) { const me = src(g, c), p = c.event?.controller; if (!me || !p || me.enchantedPlayer === p) return null; me.enchantedPlayer = p; return `${c.name} is now attached to ${g.playerName(p)}`; }, // Archnemesis
  // Kang Prime: exile down to a nonland card, which is suspended with two time counters
  kangPrime(g, c) {
    let hit = null, n = 0;
    while (!hit) { const o = top(g, c.controller), x = o && exile(g, o); if (!x) break; n++; if (nonlandCard(g, x)) hit = x; }
    if (hit) suspendIt(g, hit, 2);
    return said([n && `exiled ${n} card${n > 1 ? 's' : ''}`, hit && `${g.cardName(hit)} is suspended with two time counters`]);
  },
  suspendTarget(g, c, ask, once, n = 2) { const o = g.objects.get(c.targets?.[0]); if (o?.zone !== 'graveyard') return null; const x = suspendIt(g, o, n); return x && `${g.cardName(x)} is suspended with ${n} time counters`; }, // Doom's Time Platform
  spend(g, c, ask, once, key) { (g.turn.gates ||= {})[`${key}${c.source}`] = true; return null; },
  // Moonstone: the discarded card exiled, playable until the end of your next turn
  discardToPlay(g, c) { const o = goneCard(g, c, ['graveyard']), x = o && exile(g, o); return x && plays(x, { pid: c.controller, turn: now(g), untilNext: true }) ? `exiled ${g.cardName(x)}, playable until the end of ${g.playerName(c.controller)}'s next turn` : null; },
});
const JACE = { name: 'Jace', pt: null, colors: ['U'], types: 'Token Planeswalker — Jace', keywords: [], text: '−1: Surveil 1.\n−3: Draw a card.', script: { status: 'full', activated: [
  { cost: '', loyalty: -1, speed: 'sorcery', text: '−1: Surveil 1.', do: [{ surveil: 1 }] }, { cost: '', loyalty: -3, speed: 'sorcery', text: '−3: Draw a card.', do: [{ draw: 1 }] }] } };
