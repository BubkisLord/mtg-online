// What the cards of cards/scripts-batch-c.js need beyond the usual effects, by name: see FX, IFS, NUM and OK in loaded-rules.js
// and how they're told in effects-loaded3.js.
import { moveObject, zoneList, drawCards, shuffleLibrary, searchOptions, searchPut, removeObject, setController } from './zones.js';
import { allStatics, characteristics, isCreature } from './layers.js';
import { manaValueOf } from './targets-filter.js';
import { record, triggersOf } from './triggers.js';
import { EFFECTS, dealDamage, searchBlocked } from './effects.js';
import { doorsOf } from './effects-widen11.js';
import { FX, IFS, NUM, OK, at, field, mine, typeOf, opt, names, foes, tilEnd, those, power, zone, later } from './loaded-kit.js';
import { run, yes, pick, src, exile, toYard, sac, discard, reveal, isLand, isA, said } from './effects-loaded3.js';
import { top, until, plays, now } from './effects-loaded4.js';

const pname = (g, pid) => g.playerName(pid);
const enteredObj = (g, c) => at(g, c.event?.subject) || at(g, c.event?.newUid) || at(g, c.event?.uid);
// a spell's mana value on the stack, what X is included
const spellMv = (g, o) => manaValueOf(g, o) + (o.x || 0) * (String(g.card(o.card)?.faces?.[o.face || 0]?.cost ?? g.card(o.card)?.cost ?? '').match(/\{X\}/g) || []).length;
const freely = (g, c, uids, more, prompt) => run(g, c, 'castFromHandFree', { zones: ['exile'], only: uids, anyOwner: true, prompt, ...more });
const sister = (g, c, name) => mine(g, c.controller).find((o) => o.owner === c.controller && characteristics(g, o).name === name);

Object.assign(NUM, {
  artifactMv: (g, c) => Math.max(0, ...those(g, 'artifact.you', c).map((o) => manaValueOf(g, o))), // Karn, Legacy Reforged
  enteredPower: (g, c) => { const o = enteredObj(g, c); return o ? power(g, o) : 0; }, // Railway Brawler
});
Object.assign(IFS, {
  bothSisters: (g, c) => { const o = src(g, c); return !!o && o.owner === c.controller && o.controller === c.controller && !!sister(g, c, 'Bruna, the Fading Light'); },
  stash: (g, c) => g.turn?.active === c.controller && allStatics(g).some((s) => s.stashPlay && s.controller === c.controller), // Tinybones, Bauble Burglar
  activeHandless: (g) => zoneList(g, 'hand', g.turn?.active).length === 0,
  yardArtifacts: (g, c, n) => zone(g, 'graveyard', c.controller).filter((o) => /\bArtifact\b/.test(typeOf(g, o))).length >= n,
  // Dollmaker's Shop: its door is open, and a creature that attacks that player isn't a Toy (one that has died since still counts)
  notToys: (g, c) => doorsOf(at(g, c.source)).includes(0) && (c.event?.uids || []).some((u) => { const o = at(g, u); return !o || (!o.attackPerm && o.attacking === c.event.player && isCreature(g, o) && !isA(g, o, 'Toy')); }),
});
Object.assign(OK, {
  withThree: (g, x, ev) => ev.controller === x.controller && ev.uids.length >= 4 && ev.uids.includes(x.uid), // Odric
  creaturesPaid: (g, x, ev) => { const sp = g.objects.get(ev.uid); return ev.pid === x.controller && !!sp && !ev.noncreature && (sp.creatureMana || 0) >= 3; }, // Inga and Esika
  paidLess: (g, x, ev) => { const sp = g.objects.get(ev.uid); if (ev.pid !== x.controller || !sp) return false; const gap = spellMv(g, sp) - (sp.manaSpent || 0); return gap > 0 && { gap }; }, // Ancient Cellarspawn
});

Object.assign(FX, {
  // "add {C} for each artifact you control. This mana can't be spent to cast nonartifact spells": abilities of anything are fine
  karnMana(g, c) {
    const p = g.playerById(c.controller), n = those(g, 'artifact.you', c).length;
    if (!n) return null;
    run(g, c, 'addMana', '{C}'.repeat(n), { only: ['Artifact', '@any'] });
    const held = p.turnMana?.turn === now(g) ? p.turnMana.mana : {};
    p.turnMana = { turn: now(g), mana: { ...held, C: (held.C || 0) + n } };
    return `${p.name} added {C} ×${n} (not for nonartifact spells; it lasts until end of turn)`;
  },
  // Two cards become one creature: Gisela's card shows the melded one, and Bruna's goes with it wherever it goes (mutate.js parts)
  meldSisters(g, c) {
    const a = src(g, c), b = sister(g, c, 'Bruna, the Fading Light');
    if (!a || !b) return null;
    const into = g.db?.named?.('Brisela, Voice of Nightmares'), whole = into && !a.token && !b.token && g.cardNameByRef(a.card) === 'Gisela, the Broken Blade' && g.cardNameByRef(b.card) === 'Bruna, the Fading Light';
    const x = exile(g, a), y = exile(g, b);
    if (!whole || x?.zone !== 'exile' || y?.zone !== 'exile') return 'exiled them; only the two cards themselves can meld';
    const part = { card: y.card, owner: y.owner, isCommander: y.isCommander, commanderId: y.commanderId };
    removeObject(g, y);
    const { obj } = moveObject(g, x, 'battlefield', { by: null, quiet: true, controller: c.controller });
    if (obj?.zone !== 'battlefield') return null;
    obj.copied = { card: into.id, token: null, face: 0, front: [], sub: [] };
    obj.mutate = { top: null, below: [], parts: [part] };
    return 'Gisela and Bruna melded into Brisela, Voice of Nightmares';
  },
  planCombat(g, c) { const r = EFFECTS.planBlocks(g, c); if (!r?.wait) g.turn.planThisCombat = true; return r; },
  stashIt(g, c) {
    const o = g.objects.get(c.event?.uid), x = o?.zone === 'graveyard' && exile(g, o);
    if (!x) return null;
    x.counters = { ...x.counters, stash: 1 };
    plays(x, { pid: c.controller, turn: now(g), whileExiled: true, anyMana: true, when: { fx: 'stash' } });
    return `exiled ${g.cardName(x)} with a stash counter on it`;
  },
  loseGap(g, c) { return run(g, c, 'loseLife', c.event?.extra?.gap || 0, { to: 'target' }); },
  tradeText(g, c, ask, once) {
    const me = src(g, c), l = me ? field(g).filter((o) => o !== me && isCreature(g, o) && !o.faceDown) : [];
    const [o] = pick(g, ask, 'who', c.controller, 'exchange its text box with which creature’s? (or none)', l, 0, 1);
    if (!o) return `${c.name} keeps its own text box`;
    const box = (x) => (x.words ? { card: x.words.card, token: x.words.token, face: x.words.face } : { card: x.copied?.card || x.card, token: x.copied ? x.copied.token || null : x.token || null, face: (x.copied || x).face || 0 });
    once('swap', () => {
      const [a, b] = [box(me), box(o)];
      me.words = { lasts: true, ...b }; o.words = { lasts: true, ...a };
      // it has that text as it enters, so "when this creature enters" is its own now
      for (const t of triggersOf(g, me)) if (t.on === 'etb' && !t.who) (g.pendingTriggers ||= []).push({ source: me.uid, card: me.card, controller: me.controller, name: g.cardName(me), def: t, event: { type: 'move', to: 'battlefield', from: 'stack', uid: me.uid, newUid: me.uid, subject: me.uid, controller: me.controller, creature: true } });
      return true;
    });
    return `${g.cardName(me)} and ${g.cardName(o)} exchanged their text boxes`;
  },
  pickpocket(g, c) {
    const o = g.objects.get(c.targets?.[0]);
    if (o?.zone !== 'graveyard') return null;
    plays(o, { pid: c.controller, turn: now(g), fromGraveyard: true, paid: true, castOnly: true, flash: true, anyMana: true });
    return `${pname(g, c.controller)} may cast ${g.cardName(o)} this turn with mana of any type`;
  },
  topLandOrDraw(g, c) {
    const o = top(g, c.controller);
    if (!o) return null;
    reveal(g, c, c.controller, [o]);
    const n = g.cardName(o);
    if (!isLand(g, o)) { drawCards(g, c.controller, 1, { by: null, source: c }); return `${pname(g, c.controller)} drew ${n}`; }
    const { obj } = moveObject(g, o, 'battlefield', { by: null, quiet: true, controller: c.controller });
    if (obj?.zone === 'battlefield') obj.tapped = true;
    return `${n} entered tapped`;
  },
  tigersShadow(g, c) {
    const o = top(g, c.controller);
    if (!o) return null;
    const n = manaValueOf(g, o);
    reveal(g, c, c.controller, [o]);
    moveObject(g, o, 'hand', { by: null, quiet: true });
    return n ? run(g, c, 'loseLife', n, { to: 'eachOpponent' }) : 'nobody loses life';
  },
  mogis(g, c, ask, once, n) {
    const pid = g.turn.active, [o] = pick(g, ask, 'sac', pid, `sacrifice a creature, or be dealt ${n} damage (choose none)`, mine(g, pid), 0, 1);
    if (o) return `${pname(g, pid)} sacrificed ${sac(g, o)}`;
    return dealDamage(g, src(g, c), pid, n, c);
  },
  hulk(g, c, ask, once, most) {
    const pid = c.controller;
    if (searchBlocked(g, pid)) return `${pname(g, pid)} can't search their library`;
    once('search', () => { record(g, { type: 'searchedLibrary', pid }); return true; });
    const got = [];
    for (let left = most; ;) {
      const can = searchOptions(g, pid, { type: 'Creature', mvLe: left, n: 99 }).filter((x) => !got.includes(x.value));
      const [u] = ask(`pick${got.length}`, pid, `${got.length ? `found ${names(g, got.map((v) => g.objects.get(v)))}; ` : ''}find ${got.length ? 'another' : 'a'} creature card with mana value ${left} or less (or choose none to stop)`, can, 0, 1, true);
      if (!u) break;
      got.push(u);
      left -= manaValueOf(g, g.objects.get(u));
    }
    return searchPut(g, pid, { type: 'Creature', n: 99, to: 'battlefield' }, got);
  },
  wonder(g, c, ask, once) {
    const n = g.lastRoll?.result || 1, x = n >= 20 ? 3 : n >= 10 ? 2 : 1;
    const uids = foes(g, c.controller).flatMap((p) => {
      const { hits, rest } = until(g, p.id, (o) => /\b(Instant|Sorcery)\b/.test(typeOf(g, o)));
      const out = [...rest, ...hits].map((o) => exile(g, o));
      for (const o of out.slice(0, rest.length)) moveObject(g, o, 'library', { by: null, quiet: true });
      shuffleLibrary(g, p.id);
      return out.slice(rest.length).map((o) => o.uid);
    });
    if (!uids.length) return 'nobody exiled an instant or sorcery card';
    return said([`exiled ${names(g, uids.map((u) => g.objects.get(u)))}`, freely(g, c, uids, { kinds: ['Instant', 'Sorcery'], count: x }, `cast ${x === 1 ? 'one of them' : `up to ${x} of them`} without paying ${x === 1 ? 'its mana cost' : 'their mana costs'}?`)]);
  },
  hostHits(g, c) { const h = at(g, at(g, c.source)?.attachedTo); return h ? dealDamage(g, h, c.targets[0], power(g, h), c) : null; },
  // "each opponent loses 3 life unless they discard a card", 6 and two cards while you're the monarch: chosen in turn order, then all at once
  ambition(g, c, ask, once) {
    const n = once('n', () => (g.monarch === c.controller ? 2 : 1)), them = foes(g, c.controller);
    const gave = them.map((p) => {
      const hand = zone(g, 'hand', p.id);
      if (hand.length < n || !yes(ask, `${p.id}may`, p.id, `discard ${n === 1 ? 'a card' : 'two cards'}, or lose ${3 * n} life?`, n === 1 ? 'Discard a card' : 'Discard two cards', `Lose ${3 * n} life`)) return null;
      return pick(g, ask, `${p.id}cards`, p.id, `discard ${n === 1 ? 'a card' : 'two cards'}`, hand, n, n, true);
    });
    return said(them.map((p, i) => (gave[i] ? `${p.name} discarded ${discard(g, p.id, gave[i]).map((d) => d.name).join(' and ')}` : run(g, { ...c, targets: [p.id] }, 'loseLife', 3 * n, { to: 'target' }))));
  },
  powerbalance(g, c, ask) {
    const sp = g.objects.get(c.event?.uid), o = top(g, c.controller);
    if (!o || !yes(ask, 'may', c.controller, 'reveal the top card of your library?', 'Reveal it')) return null;
    reveal(g, c, c.controller, [o]);
    if (sp?.zone !== 'stack' || isLand(g, o) || manaValueOf(g, o) !== spellMv(g, sp)) return `${g.cardName(o)} stays on top`;
    const x = exile(g, o); // held there while it's asked about; it goes back on top if it isn't cast
    return x && freely(g, c, [x.uid], { orHand: { uid: x.uid, top: true } }, `cast ${g.cardName(x)} without paying its mana cost? (If you don’t, it stays on top of your library.)`);
  },
  tapTheirLands(g, c) {
    const l = field(g).filter((o) => o.controller === c.event?.player && !o.tapped && isLand(g, o));
    for (const o of l) { o.tapped = true; record(g, { type: 'tapped', uid: o.uid }); }
    return l.length ? `tapped ${pname(g, c.event.player)}'s lands` : null;
  },
  expropriate(g, c, ask) {
    const [o] = pick(g, ask, 'take', c.controller, `gain control of which permanent ${pname(g, c.voter)} owns?`, field(g).filter((x) => x.owner === c.voter));
    return o && setController(g, o, c.controller) ? `gained control of ${g.cardName(o)}` : null;
  },
  wealth(g, c) {
    const them = c.targets[0], x = g.objects.get(c.stackUid)?.x || 0;
    const got = zoneList(g, 'library', them).slice(0, x).map((u) => exile(g, g.objects.get(u))).filter(Boolean);
    return got.length ? said([`${pname(g, them)} exiled ${names(g, got)}`, freely(g, c, got.map((o) => o.uid), { mvLe: x, count: 99 }, 'cast one of them without paying its mana cost? (You’re asked again for the next.)')]) : null;
  },
  blinkTapped(g, c) {
    const o = at(g, c.targets[0]), n = o && g.cardName(o), x = o && exile(g, o);
    if (!o) return null;
    const { obj } = x?.zone === 'exile' ? moveObject(g, x, 'battlefield', { by: null, quiet: true, controller: x.owner }) : {};
    if (obj?.zone === 'battlefield') obj.tapped = true;
    return `exiled ${n}${obj ? ' and returned it tapped' : ''}`;
  },
  wreckage(g, c, ask, once) {
    const pid = c.targets[0];
    const n = once('exile', () => { const l = field(g).filter((o) => o.controller === pid && o.attacking && isCreature(g, o)); for (const o of l) exile(g, o); return l.length; });
    if (!n) return `${pname(g, pid)} controls no attacking creatures`;
    const spec = { type: 'Basic Land', n, to: 'battlefield', tapped: true }, done = `exiled ${n} attacking creature${n === 1 ? '' : 's'}`;
    if (searchBlocked(g, pid) || !yes(ask, 'may', pid, `search your library for up to ${n} basic land card${n === 1 ? '' : 's'}?`, 'Search')) return done;
    once('search', () => { record(g, { type: 'searchedLibrary', pid }); return true; });
    return said([done, searchPut(g, pid, spec, ask('find', pid, `find up to ${n} basic land card${n === 1 ? '' : 's'}`, searchOptions(g, pid, spec), 0, n, true))]);
  },
  betrayal(g, c) {
    const got = foes(g, c.controller).flatMap((p) => zone(g, 'graveyard', p.id)).map((o) => exile(g, o)).filter(Boolean);
    if (!got.length) return 'their graveyards are empty';
    for (const o of got) plays(o, { pid: c.controller, turn: now(g), castOnly: true, anyMana: true });
    later(g, c, 'end', [{ fx: 'betrayalBack', arg: got.map((o) => o.uid) }], 'the cards still exiled go back to their owners’ graveyards');
    return `exiled ${got.length} card${got.length === 1 ? '' : 's'}; ${pname(g, c.controller)} may cast them this turn`;
  },
  betrayalBack(g, c, ask, once, uids) { const l = uids.map((u) => g.objects.get(u)).filter((o) => o?.zone === 'exile'); for (const o of l) toYard(g, o); return l.length ? `${l.length} card${l.length === 1 ? '' : 's'} went back to their owners’ graveyards` : null; },
  yardLands(g, c) { tilEnd(g, c, { playLandsFrom: 'graveyard' }); return `${pname(g, c.controller)} may play lands from their graveyard this turn`; },
});
