// One-off rules of the newest precons, seventh part (cards/scripts-loaded7.js: Lorehold Spirit and Prismari Artistry), by name:
// see FX, IFS, NUM, OK and WORDS in loaded-kit.js and how they're told in effects-loaded3.js.
import { zoneList, millCards, shuffleLibrary, moveObject, becomeCopy } from './zones.js';
import { isCreature } from './layers.js';
import { manaValueOf } from './targets-filter.js';
import { putCounters } from './counters.js';
import { rand } from './util.js';
import { goneCard } from './effects-loaded.js';
import { FX, IFS, NUM, WORDS, at, field, typeOf, names, inTurnOrder, foes, those, mine, power, zone, entered } from './loaded-kit.js';
import { run, yes, pick, src, kw, exile, toHand, toYard, reveal, nameIs, enters, isA, toBottom, said } from './effects-loaded3.js';
import { top, until, nonlandCard, plays, now } from './effects-loaded4.js';
import { castIt, isSpellCard } from './effects-loaded6.js';

const artOrCreature = (g, o) => isA(g, o, 'Artifact') || isA(g, o, 'Creature');
const permanentCard = (g, o) => !isSpellCard(g, o);
// "copy the exiled card. You may cast the copy without paying its mana cost": a copy of it may be cast from exile this turn, as many as were made
const castCopyOf = (o, pid, turn) => { const was = o.playableBy?.copies && o.playableBy.turn === turn && o.playableBy.pid === pid ? o.playableBy.copies : 0; o.playableBy = { pid, turn, free: true, copies: was + 1 }; return o; };
export { castCopyOf };
const putAs = (g, o, pid, { types = [], keywords = [], pt = null, counters }) => { // "… It's a 1/1 Spirit creature with flying in addition to its other types."
  const b = enters(g, o, pid, { counters });
  if (!b) return null;
  b.addTypes = [...(b.addTypes || []), ...types]; b.keywordsKept = [...(b.keywordsKept || []), ...keywords];
  if (pt) b.baseNow = pt;
  return b;
};
export { putAs };

Object.assign(IFS, {
  yardHas: (g, c, [kinds, n]) => zone(g, 'graveyard', c.controller).filter((o) => kinds.some((k) => isA(g, o, k))).length >= n, // Lorehold Archivist
  handAtMost: (g, c, n) => g.players.some((p) => !p.lost && zoneList(g, 'hand', p.id).length <= n), // Naktamun Lorespinner: "if a player has one or fewer cards in hand"
  castInstSorc: (g, c) => (g.turn?.castLog?.[c.controller] || []).some((x) => /Instant|Sorcery/.test(x.type)),
});
Object.assign(NUM, {
  greatestSpellMv: (g, c) => Math.max(0, ...(g.turn?.castLog?.[c.controller] || []).filter((x) => /Instant|Sorcery/.test(x.type)).map((x) => x.mv)), // Rootha
  pianist: (g, c) => { const sp = g.objects.get(c.event?.uid); return sp && manaValueOf(g, sp) + (sp.x || 0) * (String(g.card(sp.card)?.cost || '').match(/\{X\}/g) || []).length >= 5 ? 3 : 1; }, // Prismari Pianist
  spellsPlusOne: (g, c) => 1 + (g.turn?.castLog?.[c.controller] || []).filter((x) => /Instant|Sorcery/.test(x.type)).length, // Rionya
});
Object.assign(WORDS, {
  MvLeDamage: (g, o, c) => manaValueOf(g, o) <= (c.event?.n ?? 0), // Venerable Warsinger
  NotAura: (g, o) => !/\bAura\b/.test(typeOf(g, o)),
});
Object.assign(FX, {
  // ---- Lorehold Spirit ----
  excava(g, c) { const o = g.objects.get(c.targets?.[0]); const b = o?.zone === 'graveyard' && putAs(g, o, c.controller, { types: ['Creature', 'Spirit'], keywords: ['flying'], pt: [1, 1], counters: { finality: 1 } }); return b ? `${g.cardName(b)} came back as a 1/1 Spirit with flying and a finality counter` : null; },
  relicCopy(g, c) { const o = g.objects.get(c.targets?.[0]), x = o?.zone === 'graveyard' && exile(g, o); return x ? run(g, c, 'copyToken', 1, { to: 'target', fromExile: true }, [x.uid]) : null; }, // Restore Relic
  augusta(g, c, ask, once) {
    const got = inTurnOrder(g, c.controller).map((p) => pick(g, ask, p.id, p.id, 'exile which card from your graveyard?', zone(g, 'graveyard', p.id))[0]).filter(Boolean);
    const k = once('exiled', () => { const m = got.filter((o) => nonlandCard(g, o)).length; for (const o of got) exile(g, o); return m; });
    if (!k) return 'no nonland cards were exiled';
    const [o] = pick(g, ask, 'who', c.controller, `put ${k} +1/+1 counter${k > 1 ? 's' : ''} on which attacking creature?`, field(g).filter((x) => x.attacking && isCreature(g, x)));
    return o ? `${putCounters(g, o, '+1/+1', k, c.controller)} +1/+1 on ${g.cardName(o)}` : null;
  },
  ceaseless(g, c, ask, once, token) { const l = mine(g, c.controller).filter((o) => !o.token).map((o) => o.uid), s = run(g, c, 'destroyAll', { filter: 'creature' }), n = l.filter((u) => !at(g, u)).length; return said([s, n && run(g, c, 'createToken', { ...token, n })]); },
  reconstruct(g, c) { // Advanced Reconstruction
    millCards(g, c.controller, 1, { by: null });
    const y = zone(g, 'graveyard', c.controller), o = y[Math.floor(rand() * y.length)], x = o && exile(g, o);
    return x ? (plays(x, { pid: c.controller, turn: now(g) }), `milled a card, then exiled ${g.cardName(x)}, playable this turn`) : 'milled a card';
  },
  tempest(g, c, ask) { // Fateful Tempest
    const votes = inTurnOrder(g, c.controller).map((p) => ask(p.id, p.id, 'vote for past or present', [{ value: 'past', label: 'Past' }, { value: 'present', label: 'Present' }])[0]), past = votes.filter((v) => v === 'past').length, present = votes.length - past;
    const was = new Set(zoneList(g, 'graveyard', c.controller));
    if (past) millCards(g, c.controller, past, { by: null });
    const mv = zone(g, 'graveyard', c.controller).filter((o) => !was.has(o.uid)).reduce((n, o) => n + manaValueOf(g, o), 0);
    return said([`${past} for past, ${present} for present`, mv && run(g, c, 'damage', mv, { to: 'eachOpponent' }), present && run(g, c, 'impulse', present, { untilNext: true })]);
  },
  resilience(g, c, ask) { // Spirit of Resilience
    const me = src(g, c);
    if (!me) return null;
    const cards = g.turn?.leftCards?.[c.controller] || [], seen = me.leftSeen?.turn === now(g) ? me.leftSeen.n : 0;
    const fits = [...new Set(cards.slice(seen))].filter((id) => /\b(Artifact|Creature)\b/.test(g.card(id)?.type || ''));
    const [id] = fits.length ? ask('copy', c.controller, 'become a copy of which card until end of turn? (or choose none)', fits.map((i) => ({ value: i, label: g.card(i).name, card: i })), 0, 1) : [];
    me.leftSeen = { turn: now(g), n: cards.length };
    putCounters(g, me, '+1/+1', 1, c.controller);
    return said(['a +1/+1 counter', id != null && becomeCopy(g, me, { card: id, face: 0, zone: 'exile', counters: {}, temp: {} }, { until: 'eot' }, c.controller)]);
  },
  reckoning(g, c) { const l = field(g).filter((o) => isCreature(g, o)).map((o) => [o.uid, power(g, o)]); for (const [u, n] of l) if (n) run(g, { ...c, source: u }, 'damage', n, { to: 'target' }, [u]); return 'each creature dealt damage to itself equal to its power'; },
  ao(g, c, ask) { // Ao, the Dawn Sky
    const pid = c.controller, seven = zoneList(g, 'library', pid).slice(0, 7).map((u) => g.objects.get(u));
    let left = 4; const got = [];
    for (;;) { const [o] = pick(g, ask, `p${got.length}`, pid, `put which nonland permanent onto the battlefield? (total mana value left: ${left}; or choose none)`, seven.filter((x) => !got.includes(x) && nonlandCard(g, x) && permanentCard(g, x) && manaValueOf(g, x) <= left), 0, 1, true); if (!o) break; got.push(o); left -= manaValueOf(g, o); }
    const s = names(g, got);
    for (const o of got) enters(g, o, pid);
    toBottom(g, seven.filter((o) => !got.includes(o)));
    return s ? `put ${s} onto the battlefield` : 'put nothing onto the battlefield';
  },
  theorist(g, c, ask) { // Conspiracy Theorist: "you may exile one of them from your graveyard. If you do, you may cast it this turn."
    const l = zone(g, 'graveyard', c.controller).filter((o) => o.discardedTurn === now(g) && nonlandCard(g, o) && !o.theorized), [o] = pick(g, ask, 'card', c.controller, 'exile a nonland card you discarded? You may cast it this turn (or choose none)', l, 0, 1);
    for (const x of l) x.theorized = true;
    const x = o && exile(g, o);
    return x ? (plays(x, { pid: c.controller, turn: now(g), castOnly: true }), `exiled ${g.cardName(x)}, castable this turn`) : null;
  },
  hofri(g, c) { // Hofri Ghostforge
    const o = goneCard(g, c, ['graveyard']), x = o && exile(g, o);
    if (!x) return null;
    const { made } = entered(g, () => run(g, c, 'copyToken', 1, { to: 'target', fromExile: true, addSub: 'Spirit' }, [x.uid]));
    for (const t of made) t.gainedTriggers = [...(t.gainedTriggers || []), { on: 'leaves', text: 'When this token leaves the battlefield, return the exiled card to its owner’s graveyard.', do: [{ fx: 'hofriBack', arg: x.uid }] }];
    return `exiled ${g.cardName(x)}; created a Spirit copy of it`;
  },
  hofriBack(g, c, ask, once, u) { const o = g.objects.get(u); if (o?.zone !== 'exile') return null; const n = g.cardName(o); toYard(g, o); return `${n} went back to the graveyard`; },
  loremaster(g, c, ask, once, token) { const o = g.objects.get(c.targets?.[0]), x = o?.zone === 'graveyard' && exile(g, o, { with: c.source }); return x ? said([`exiled ${g.cardName(x)}`, run(g, c, 'createToken', token)]) : null; },
  loremasterCast(g, c, ask) { const [o] = pick(g, ask, 'card', c.controller, 'choose a card exiled with Quintorius', zone(g, 'exile').filter((x) => x.exiledWith === c.source)); return o ? (plays(o, { pid: c.controller, turn: now(g), free: true, castOnly: true, bottomAfter: true }), `${g.cardName(o)} may be cast this turn without paying its mana cost`) : 'no card is exiled with it'; },
  shuffleIn(g, c) { const l = (c.targets || []).map((u) => g.objects.get(u)).filter((o) => o?.zone === 'graveyard'); for (const o of l) moveObject(g, o, 'library', { by: null, quiet: true }); shuffleLibrary(g, c.controller); return `shuffled ${l.length} card${l.length === 1 ? '' : 's'} into the library`; }, // Perpetual Timepiece

  // ---- Prismari Artistry ----
  performance(g, c, ask, once) { // Abstract Performance
    const pid = c.controller, piles = once('go', () => { const four = (faceDown) => zoneList(g, 'library', pid).slice(0, 4).map((u) => exile(g, g.objects.get(u), { faceDown })?.uid).filter(Boolean); return { down: four(true), up: four(false) }; });
    const objs = (k) => piles[k].map((u) => g.objects.get(u)).filter((o) => o?.zone === 'exile');
    const [foe] = ask('foe', pid, 'which opponent chooses a pile?', foes(g, pid).map((p) => ({ value: p.id, label: p.name })));
    const [v] = ask('pile', foe, `choose the pile that goes to ${g.playerName(pid)}'s graveyard`, [{ value: 'down', label: 'The face-down pile' }, { value: 'up', label: `The face-up pile: ${names(g, objs('up')) || 'empty'}` }]), other = v === 'down' ? 'up' : 'down';
    const kept = objs(other), [o] = pick(g, ask, 'cast', pid, 'cast which spell without paying its mana cost? (or choose none; the rest go to your hand)', kept.filter((x) => nonlandCard(g, x)), 0, 1, true);
    for (const x of objs(v)) toYard(g, x);
    for (const x of kept) { x.faceDown = false; if (x !== o) toHand(g, x); }
    return said([`the face-${v} pile went to the graveyard`, o && castIt(g, c, o, { orHand: o.uid })]);
  },
  noBlockNamed(g, c, ask, once, n) { for (const o of field(g)) if (isCreature(g, o) && nameIs(g, o, n)) kw(o, 'unblockable'); return `creatures named ${n} can't be blocked this turn`; }, // Leitmotif Composer
  flocking(g, c, ask, once, token) { // Furygale Flocking
    for (const p of foes(g, c.controller)) { const { made } = entered(g, () => run(g, c, 'createToken', { ...token, n: 2 })); for (const o of made) { kw(o, 'haste'); o.mustAttack = { player: p.id, turn: now(g) }; } }
    return 'created two Elementals for each opponent, which attack them this turn if able';
  },
  bull(g, c) { const o = g.objects.get(c.targets?.[0]), x = o?.zone === 'graveyard' && exile(g, o); return x ? (castCopyOf(x, c.controller, now(g)), `exiled ${g.cardName(x)}; a copy of it may be cast this turn without paying its mana cost`) : null; }, // Renegade Bull
  iterate(g, c, ask) { // Determined Iteration: populate, with haste, gone at the next end step
    const [o] = pick(g, ask, 'which', c.controller, 'populate: copy which creature token?', mine(g, c.controller).filter((x) => x.token)), r = o && run(g, c, 'copyToken', 1, { to: 'target', haste: true, sacAtEnd: true }, [o.uid]);
    return r || 'no creature token to copy';
  },
  nextCopies(g, c) { // Thunderclap Drake
    const p = g.playerById(c.controller), id = `${c.source}:${g.events.length}`;
    (p.emblems ||= []).push({ untilYourTurn: true, from: c.name, text: 'When you next cast an instant or sorcery spell this turn, copy it for each time you’ve cast your commander from the command zone this game.', triggers: [{ on: 'youCastSpell', spell: ['spell.Instant', 'spell.Sorcery'], text: 'Copy that spell for each time you’ve cast your commander from the command zone this game. You may choose new targets for the copies.', do: [{ fx: 'nextCopiesNow', arg: { id, turn: now(g) } }] }] });
    return 'the next instant or sorcery spell this turn will be copied';
  },
  nextCopiesNow(g, c, ask, once, { id, turn }) {
    const p = g.playerById(c.controller), is = (e) => e.triggers?.some((t) => t.do?.[0]?.arg?.id === id), had = p.emblems?.some(is);
    p.emblems = (p.emblems || []).filter((e) => !is(e));
    const n = p.commanderCasts || 0;
    return had && turn === now(g) && n ? run(g, c, 'copyEventSpellN', n) : null;
  },
  creative(g, c) { // Creative Technique
    shuffleLibrary(g, c.controller);
    const { hits, rest } = until(g, c.controller, (o) => nonlandCard(g, o), 1);
    reveal(g, c, c.controller, [...rest, ...hits]);
    const x = hits[0] && exile(g, hits[0]);
    toBottom(g, rest);
    return x ? said([`exiled ${g.cardName(x)}`, castIt(g, c, x)]) : null;
  },
  calamity(g, c, ask, once) { // Dance with Calamity
    const pid = c.controller;
    once('shuffle', () => shuffleLibrary(g, pid) || true);
    const ids = [], sum = () => ids.reduce((n, u) => n + manaValueOf(g, g.objects.get(u)), 0);
    for (let i = 0; top(g, pid) && i < 60; i++) { if (!yes(ask, `more${i}`, pid, `exile ${i ? 'another card' : 'the top card of your library'}? (so far ${ids.length ? `${names(g, ids.map((u) => g.objects.get(u)))}, total mana value ${sum()}` : 'nothing'}; over 13 and none can be cast)`, 'Exile a card', 'Stop')) break; const u = once(`x${i}`, () => exile(g, top(g, pid))?.uid); if (u) ids.push(u); }
    if (sum() > 13) return `exiled ${ids.length} cards with total mana value ${sum()}: too much`;
    for (const u of ids) plays(g.objects.get(u), { pid, turn: now(g), free: true, castOnly: true });
    return `exiled ${ids.length} card${ids.length === 1 ? '' : 's'} with total mana value ${sum()}: the spells may be cast this turn without paying`;
  },
  plargg(g, c, ask, once) { // Plargg and Nassari
    const pid = c.controller, ids = once('go', () => inTurnOrder(g, pid).map((p) => { const { hits, rest } = until(g, p.id, (o) => nonlandCard(g, o), 1); for (const o of rest) exile(g, o); return hits[0] && exile(g, hits[0])?.uid; }).filter(Boolean)), cards = ids.map((u) => g.objects.get(u));
    const [foe] = ask('foe', pid, 'which opponent chooses a card?', foes(g, pid).map((p) => ({ value: p.id, label: p.name }))), [o] = pick(g, ask, 'not', foe, `choose the card ${g.playerName(pid)} may not cast`, cards);
    const left = cards.filter((x) => x !== o), got = pick(g, ask, 'cast', pid, 'cast up to two of these without paying their mana costs', left, 0, 2);
    for (const x of got) plays(x, { pid, turn: now(g), free: true, castOnly: true });
    return got.length ? `${names(g, got)} may be cast this turn without paying` : null;
  },
  refrain(g, c) { // Rousing Refrain
    const n = zoneList(g, 'hand', c.targets?.[0]).length;
    const sp = g.objects.get(c.stackUid);
    if (sp && !sp.token) sp.timeAfter = 3;
    return said([n && run(g, c, 'addMana', '{R}'.repeat(n)), n && run(g, c, 'keepManaEot')]);
  },
  victory(g, c) { // Surge to Victory
    const o = g.objects.get(c.targets?.[0]), x = o?.zone === 'graveyard' && exile(g, o);
    if (!x) return null;
    const n = manaValueOf(g, x);
    return said([`exiled ${g.cardName(x)}`, n && run(g, c, 'pump', [n, 0], { to: 'all:creature.you' }), run(g, c, 'emblemThisTurn', { text: `Whenever a creature you control deals combat damage to a player this turn, copy ${g.cardName(x)}. You may cast the copy without paying its mana cost.`, triggers: [{ on: 'combatDamagePlayer', who: 'creature.you', text: 'Copy the exiled card. You may cast the copy without paying its mana cost.', do: [{ fx: 'victoryCopy', arg: x.uid }] }] })]);
  },
  victoryCopy(g, c, ask, once, u) { const o = g.objects.get(u); return o?.zone === 'exile' ? (castCopyOf(o, c.controller, now(g)), `a copy of ${g.cardName(o)} may be cast this turn without paying its mana cost`) : null; },
  tapTwo(g, c, ask) { const l = pick(g, ask, 'tap', c.controller, 'tap two permanents', field(g), 2, 2); for (const o of l) run(g, c, 'tap', true, { to: 'target' }, [o.uid]); return `tapped ${names(g, l)}`; }, // Magma Opus
  brudiclad(g, c, ask, once, token) { // Brudiclad
    const s = once('myr', () => run(g, c, 'createToken', token));
    const l = field(g).filter((o) => o.controller === c.controller && o.token), [o] = pick(g, ask, 'which', c.controller, 'each other token you control becomes a copy of which token? (or choose none)', l, 0, 1);
    for (const x of o ? l : []) if (x !== o) becomeCopy(g, x, o, {}, c.controller);
    return said([s, o && `each other token became a copy of ${g.cardName(o)}`]);
  },
});
export { artOrCreature, permanentCard };
