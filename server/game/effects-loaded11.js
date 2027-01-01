// One-off rules of the newest precons, eleventh part (cards/scripts-loaded11.js: the Star Trek decks), by name: see FX, IFS, NUM, OK
// and WORDS in loaded-kit.js and how they're told in effects-loaded3.js.
import { zoneList, millCards, moveObject, setController, shuffleLibrary } from './zones.js';
import { characteristics, isCreature } from './layers.js';
import { manaValueOf } from './targets-filter.js';
import { putCounters } from './counters.js';
import { entered, FX, IFS, NUM, OK, WORDS, at, field, cardOf, names, foes, later, mine, zone } from './loaded-kit.js';
import { run, yes, pick, tgt, src, isLand, exile, toHand, discard, reveal, enters, toBottom, isA, sac, said } from './effects-loaded3.js';
import { until, top, now } from './effects-loaded4.js';
import { castIt, isSpellCard } from './effects-loaded6.js';
import { putAs } from './effects-loaded7.js';

const creatureCard = (g, o) => isA(g, o, 'Creature'), landNames = (g, pid) => new Set(field(g).filter((o) => o.controller === pid && isLand(g, o)).map((o) => characteristics(g, o).name)).size;
// "assimilate": under your control with a +1/+1 counter, a Borg artifact creature that has lost its other creature types (layers.js, o.borg)
function assimilate(g, c, o) {
  if (!o) return null;
  const n = g.cardName(o), b = o.zone === 'battlefield' ? (setController(g, o, c.controller), putCounters(g, o, '+1/+1', 1, c.controller), o) : putAs(g, o, c.controller, { counters: { '+1/+1': 1 } });
  if (!b) return null;
  b.borg = true;
  return `assimilated ${n}`;
}
// What they can attack besides players: planeswalkers and battles (as redirectAttack)
const attackable = (g, pid) => field(g).filter((o) => /\b(Planeswalker|Battle)\b/.test(characteristics(g, o).type) && o.controller !== pid);

Object.assign(IFS, {
  beforeBlocks: (g) => g.turn?.step === 'attackers' || (g.turn?.step === 'blockers' && !g.combat?.blocksDone?.length), // Tuvok: attackers are declared and nobody has blocked (the step moves on by itself once they are)
  enteredBigger: (g, c) => { const o = at(g, c.event?.subject ?? c.event?.newUid), me = src(g, c); return !!o && !!me && (characteristics(g, o).power || 0) > (characteristics(g, me).power || 0); }, // Ensign Harry Kim
});
Object.assign(NUM, {
  landNames: (g, c) => landNames(g, c.controller), // "the number of differently named lands you control"
  commanderMv: (g, c) => Math.max(0, ...field(g).filter((o) => o.isCommander && o.controller === c.controller).map((o) => manaValueOf(g, o))), // Command Chair
  eventPlayerLands: (g, c) => field(g).filter((o) => o.controller === c.event?.player && isLand(g, o)).length, // Planet Killer
});
Object.assign(WORDS, {
  Active: (g, o) => (o?.id ?? o) === g.turn?.active,
});
Object.assign(OK, {
  mutatedMe: (g, x, ev) => ev.uid === x.uid, // "Whenever this creature mutates" (Gemrazer: it or anything merged with it)
  pringFallen: (g, x, ev) => ev.from === 'battlefield' && ev.to === 'graveyard' && (ev.snap?.temp?.pring || []).includes(x.controller), // T'Pring, Never Parted
});

Object.assign(FX, {
  // ---- Federation Fleet ----
  chargeSpacecraft(g, c, ask) { const [o] = pick(g, ask, 'ship', c.controller, 'put two charge counters on which Spacecraft? (or choose none)', field(g).filter((x) => /\bSpacecraft\b/.test(characteristics(g, x).type)), 0, 1); if (o) putCounters(g, o, 'charge', 2, c.controller); return o ? `two charge counters on ${g.cardName(o)}` : null; },
  guinan(g, c) { const l = mine(g, c.controller).filter((o) => o.enteredTurn === now(g)), n = l.reduce((k, o) => k + Number(putCounters(g, o, '+1/+1', 1, c.controller) || 0), 0); return said([l.length && `a +1/+1 counter on ${names(g, l)}`, n >= 2 && run(g, c, 'draw', 1)]); },
  kes(g, c) { const o = src(g, c); if (!o) return null; putCounters(g, o, 'time', 1, c.controller); const n = o.counters.time || 0; return said([n && run(g, c, 'draw', n), n >= 9 && `sacrificed ${sac(g, o)}`]); },
  sevenOfNine(g, c, ask, once) {
    once('draw', () => run(g, c, 'draw', 1) || true);
    const [o] = pick(g, ask, 'discard', c.controller, 'discard a card', zone(g, 'hand', c.controller), 1, 1, true), land = once('gone', () => { const was = o && isA(g, o, 'Land'); if (o) discard(g, c.controller, [o]); return !o || was; });
    if (land) return 'drew, then discarded a land card';
    const [t] = pick(g, ask, 'charge', c.controller, 'put two charge counters on which artifact? (or choose none)', field(g).filter((x) => /\bArtifact\b/.test(characteristics(g, x).type)), 0, 1);
    if (t) putCounters(g, t, 'charge', 2, c.controller);
    return said(['drew, then discarded a card', t && `two charge counters on ${g.cardName(t)}`]);
  },
  // "Exile … Return that card to the battlefield under its owner's control at the beginning of the next end step."
  flicker(g, c) {
    const l = (c.targets || []).map((u) => at(g, u)).filter(Boolean), s = names(g, l), gone = l.map((o) => exile(g, o)?.uid).filter((u) => u && g.objects.get(u)?.zone === 'exile');
    if (gone.length) later(g, c, 'end', [{ fx: 'backOwner', arg: gone }], `return ${gone.map((u) => g.cardName(g.objects.get(u))).join(', ')} to the battlefield`);
    return s ? `exiled ${s} until the next end step` : null;
  },
  backOwner(g, c, ask, once, uids) { const l = uids.map((u) => g.objects.get(u)).filter((o) => o && ['exile', 'graveyard'].includes(o.zone)).map((o) => enters(g, o, o.owner)).filter(Boolean); return l.length ? `${names(g, l)} returned to the battlefield` : null; },
  reselect(g, c, ask) { // Tuvok, Chief Tactical Officer
    const out = [];
    for (const u of c.targets || []) {
      const a = at(g, u);
      if (!a?.attacking || (g.combat?.blocksDone || []).length) continue;
      const opts = [...g.players.filter((p) => !p.lost && p.id !== a.controller).map((p) => ({ value: p.id, label: p.name })), ...attackable(g, a.controller).map((o) => ({ value: o.uid, label: g.cardName(o) }))], [v] = ask(`to${u}`, c.controller, `what does ${g.cardName(a)} attack? (choose none to leave it)`, opts, 0, 1), o = v && at(g, v);
      if (!v) continue;
      a.attacking = o ? o.protector ?? o.controller : v; a.attackPerm = o ? v : null;
      out.push(`${g.cardName(a)} now attacks ${o ? g.cardName(o) : g.playerName(v)}`);
    }
    return said(out);
  },
  belanna(g, c, ask) { // B'Elanna Torres, Scrapper
    const o = top(g, c.controller), show = o && yes(ask, 'show', c.controller, 'reveal the top card of your library? (an artifact card: draw a card)');
    if (show) reveal(g, c, c.controller, [o]);
    if (show && isA(g, o, 'Artifact')) return run(g, c, 'draw', 1);
    return run(g, c, 'addCounter', 2, { to: 'self' });
  },
  troi(g, c) { // Cmdr. Troi, Outgoing Empath
    const pid = c.targets?.[0], tag = `troi:${g.events.length}`, me = g.playerById(c.controller);
    if (!g.playerById(pid) || g.turn?.active !== pid) return null;
    (me.emblems ||= []).push({ untilYourTurn: true, tag, from: c.name, text: 'If that player casts a spell without paying its mana cost this way, you copy it. You may choose new targets for the copy.', triggers: [{ on: 'ev:cast', ok: 'troiCast', turn: now(g), text: 'You copy that spell. You may choose new targets for the copy.', do: [{ dropEmblem: tag }, { copyCastSpell: true }] }] });
    return run(g, { ...c, controller: pid }, 'castFromHandFree', { prompt: `cast a spell from your hand without paying its mana cost? (${g.playerName(c.controller)} copies it; if you don’t, they draw a card)`, orHand: { then: { fx: 'troiDraws', arg: { pid: c.controller, tag }, name: c.name } } });
  },
  troiDraws(g, c, ask, once, { pid, tag }) { const me = g.playerById(pid); me.emblems = (me.emblems || []).filter((e) => e.tag !== tag); return run(g, { ...c, controller: pid }, 'draw', 1); },
  unify(g, c) { // Unification I
    const o = tgt(g, c); if (!o) return null;
    const pid = o.owner, n = g.cardName(o), s = run(g, { ...c, controller: pid }, 'draw', 2);
    moveObject(g, o, 'library', { by: null, quiet: true }); shuffleLibrary(g, pid);
    return said([s, `${n} was shuffled into ${g.playerName(pid)}'s library`]);
  },
  launch(g, c, ask) { const [o] = pick(g, ask, 'ship', c.controller, 'put a Spacecraft card from your hand or graveyard onto the battlefield? (or choose none)', [...zone(g, 'hand', c.controller), ...zone(g, 'graveyard', c.controller)].filter((x) => isA(g, x, 'Spacecraft')), 0, 1, true), b = o && enters(g, o, c.controller); return b ? `put ${g.cardName(b)} onto the battlefield` : null; },
  handAnew(g, c, ask) { const l = zone(g, 'hand', c.controller); if (!l.length || !yes(ask, 'go', c.controller, `discard your hand (${l.length}) and draw that many cards?`)) return null; discard(g, c.controller, l); return said([`discarded ${l.length}`, run(g, c, 'draw', l.length)]); }, // U.S.S. Enterprise-C
  maneuver(g, c, ask, once, token) { const me = src(g, c), { said: s, made } = entered(g, () => run(g, c, 'createToken', token)); for (const o of made) { o.tapped = true; if (g.combat && me?.attacking) { o.attacking = me.attacking; o.attackPerm = me.attackPerm ?? null; } o.exileAtEndCombat = now(g) ?? 0; } return s; }, // U.S.S. Stargazer
  fevered(g, c) { const pid = g.turn?.active; return said([run(g, { ...c, controller: pid }, 'draw', 1, { to: 'you' }), pid !== c.controller && zoneList(g, 'hand', pid).length >= 4 && run(g, c, 'damage', 2, { to: 'target' }, [pid])]); }, // Fevered Visions
  chronoEscape(g, c) { // Chronomantic Escape
    (g.playerById(c.controller).emblems ||= []).push({ untilYourTurn: true, from: c.name, text: 'Until your next turn, creatures can’t attack you.', static: [{ cantAttackYou: 'creature' }] });
    const sp = g.objects.get(c.stackUid); if (sp && !sp.token) sp.timeAfter = 3;
    return `until ${g.playerName(c.controller)}'s next turn, creatures can't attack them`;
  },

  // ---- Landing Party ----
  spock(g, c, ask) { // Commander Spock
    const o = top(g, c.controller); if (!o) return null;
    reveal(g, c, c.controller, [o]);
    if (isA(g, o, 'Land') && yes(ask, 'land', c.controller, `put ${g.cardName(o)} onto the battlefield tapped?`)) { const b = enters(g, o, c.controller, { tapped: true }); return b && `put ${g.cardName(b)} onto the battlefield tapped`; }
    if (!isA(g, o, 'Land') && manaValueOf(g, o) <= landNames(g, c.controller)) { const x = exile(g, o); return castIt(g, c, x, { orHand: { uid: x.uid, draw: true } }, `cast ${g.cardName(x)} without paying its mana cost? (if you don’t, you draw it)`); }
    return run(g, c, 'draw', 1);
  },
  kirk(g, c, ask) { // Captain Kirk, Boldly Going
    const fits = (o) => (isA(g, o, 'Land') && isA(g, o, 'Basic')) || cardOf(g, o)?.name === 'Starship Enterprise', lib = zone(g, 'library', c.controller).filter(fits), yard = zone(g, 'graveyard', c.controller).filter(fits);
    const [o] = pick(g, ask, 'card', c.controller, 'put a basic land card or Starship Enterprise from your library or graveyard into your hand (or choose none)', [...yard, ...lib], 0, 1, true), fromYard = o?.zone === 'graveyard';
    if (o) { reveal(g, c, c.controller, [o]); toHand(g, o); }
    if (!fromYard) shuffleLibrary(g, c.controller);
    return o ? `put ${g.cardName(o)} into their hand` : 'found nothing';
  },
  uhura(g, c, ask, once) { // Lieutenant Nyota Uhura
    const pid = c.targets?.[0], ids = once('go', () => zoneList(g, 'library', pid).slice(0, landNames(g, c.controller)).map((u) => exile(g, g.objects.get(u))?.uid).filter(Boolean)), l = ids.map((u) => g.objects.get(u));
    const [o] = pick(g, ask, 'spell', c.controller, 'cast an instant or sorcery spell from among them without paying its mana cost? (or choose none)', l.filter((x) => isSpellCard(g, x)), 0, 1);
    toBottom(g, l.filter((x) => x !== o));
    return o ? castIt(g, c, o, { orHand: { uid: o.uid, bottom: true } }) : `exiled ${l.length}, cast nothing`;
  },
  rand(g, c) { // Janice Rand, Essential Aide
    const o = at(g, c.event?.subject ?? c.event?.newUid ?? c.event?.uid); if (o) putCounters(g, o, '+1/+1', 1, c.controller);
    const { hits, rest } = until(g, c.controller, (x) => isA(g, x, 'Land')); reveal(g, c, c.controller, [...rest, ...hits]);
    const b = hits[0] && enters(g, hits[0], c.controller, { tapped: true }); toBottom(g, rest);
    return said([o && `a +1/+1 counter on ${g.cardName(o)}`, b && `put ${g.cardName(b)} onto the battlefield tapped`]);
  },
  scotty(g, c, ask) { // Chief Montgomery Scott
    const n = landNames(g, c.controller), [o] = pick(g, ask, 'card', c.controller, 'put a creature or Spacecraft card from your hand onto the battlefield? (or choose none)', zone(g, 'hand', c.controller).filter((x) => creatureCard(g, x) || isA(g, x, 'Spacecraft')), 0, 1, true);
    const b = o && enters(g, o, c.controller, { counters: { ...(creatureCard(g, o) && n && { '+1/+1': n }), ...(isA(g, o, 'Spacecraft') && n && { charge: n }) } });
    return b ? `put ${g.cardName(b)} onto the battlefield with ${n} counters` : null;
  },
  landsDown(g, c, ask, once, most) { const l = most > 0 ? pick(g, ask, 'lands', c.controller, `put up to ${most} land card${most === 1 ? '' : 's'} from your hand onto the battlefield tapped`, zone(g, 'hand', c.controller).filter((o) => isA(g, o, 'Land')), 0, most, true) : [], s = names(g, l); for (const o of l) enters(g, o, c.controller, { tapped: true }); return s ? `put ${s} onto the battlefield tapped` : null; },
  chekov(g, c, ask) { // Pavel Chekov, First Posting: "If you would draw a card, you may instead …", told ahead of the draw (zones.js drawCards)
    const [v] = ask('kind', c.controller, 'your draws become', [{ value: 'draw', label: 'Ordinary draws' }, { value: 'land', label: 'Reveal until a land card' }, { value: 'nonland', label: 'Reveal until a nonland card' }]), p = g.playerById(c.controller);
    if (v === 'draw') delete p.seekKind; else p.seekKind = v;
    return v === 'draw' ? `${p.name} draws as usual` : `${p.name}'s draws reveal until a ${v} card`;
  },
  kalIfFee(g, c, ask) { // T'Pring, Never Parted
    const [a, b] = [0, 1].map((i) => at(g, c.targets?.[i]));
    if (!a || !b || !yes(ask, 'fight', c.controller, `${g.cardName(a)} and ${g.cardName(b)} fight?`)) return null;
    for (const o of [a, b]) o.temp = { ...o.temp, pring: [...(o.temp?.pring || []), c.controller] };
    (g.playerById(c.controller).emblems ||= []).push({ untilYourTurn: true, from: c.name, text: 'Whenever a creature that fought this way dies this turn, you draw a card.', triggers: [{ on: 'ev:move', ok: 'pringFallen', turn: now(g), text: 'Whenever a creature that fought this way dies this turn, you draw a card.', do: [{ draw: 1 }] }] });
    return run(g, c, 'fight', 'targets', {}, [a.uid, b.uid]);
  },
  guardian(g, c) { // The Guardian of Forever
    const was = (g.objects.get(c.stackUid)?.sacrificed || []).at(-1), o = was?.card && g.players.flatMap((p) => zone(g, 'graveyard', p.id)).filter((x) => x.card === was.card).at(-1);
    if (!o) return 'that card is no longer in a graveyard';
    later(g, c, 'end', [{ fx: 'backOwner', arg: [o.uid] }], `return ${g.cardName(o)} to the battlefield`);
    return `${g.cardName(o)} comes back at the next end step`;
  },
  botanyBay(g, c, ask) { // S.S. Botany Bay
    const l = foes(g, c.controller).flatMap((p) => pick(g, ask, `p${p.id}`, p.id, 'exile a card from your graveyard', zone(g, 'graveyard', p.id))).concat(pick(g, ask, 'me', c.controller, 'exile a card from your graveyard? (or choose none)', zone(g, 'graveyard', c.controller), 0, 1)), s = names(g, l);
    for (const o of l) exile(g, o, { with: c.source });
    return s ? `exiled ${s}` : null;
  },
  awaken(g, c) { const l = (g.zones.exile || []).map((u) => g.objects.get(u)).filter((o) => o?.exiledWith === c.source && o.owner === c.controller && creatureCard(g, o)).map((o) => enters(g, o, c.controller)).filter(Boolean); return l.length ? `${names(g, l)} returned to the battlefield` : null; },
  copySelf(g, c) { const uid = [c.event?.subject, c.event?.uid, c.source].find((u) => g.objects.get(u)?.zone === 'stack' && !g.objects.get(u).ability); return uid ? run(g, { ...c, event: { ...c.event, uid } }, 'copyCastSpell') : null; }, // Starfleet Communicator
  communicator(g, c, ask, once) { const n = mine(g, c.controller).filter((o) => o.uid !== c.source && field(g).some((a) => a.attachedTo === o.uid && /\bCommunicator\b/.test(characteristics(g, a).type))).length; if (!n) return null; const s = once('draw', () => run(g, c, 'draw', n)); return said([s, FX.landsDown(g, c, ask, once, n)]); },
  defiant(g, c) { const l = [src(g, c)?.uid, ...(c.targets || [])].filter((u) => at(g, u)); return l.length ? run(g, c, 'phaseOut', true, { to: 'target' }, [...new Set(l)]) : null; },
  farragut(g, c, ask) { // U.S.S. Farragut
    const [o] = pick(g, ask, 'card', c.controller, 'put a creature card from your hand onto the battlefield? (or choose none)', zone(g, 'hand', c.controller).filter((x) => creatureCard(g, x)), 0, 1, true), b = o && enters(g, o, c.controller);
    if (!b) return null;
    b.keywordsKept = [...(b.keywordsKept || []), 'haste'];
    later(g, c, 'end', [{ fx: 'beamUp', arg: b.uid }], `put ${g.cardName(b)} on the bottom of your library, then draw a card`);
    return `put ${g.cardName(b)} onto the battlefield with haste`;
  },
  beamUp(g, c, ask, once, uid) { const o = at(g, uid); if (!o) return null; const n = g.cardName(o); toBottom(g, [o]); return said([`${n} went to the bottom of its owner's library`, run(g, c, 'draw', 1)]); },

  // ---- We Are the Borg ----
  assimilateIt(g, c) { const o = tgt(g, c), s = assimilate(g, c, o), me = src(g, c); if (me && o) me.assimilated = o.uid; return s; }, // The Best of Both Worlds
  unassimilate(g, c) { const o = at(g, (src(g, c) || c.event?.snap || g.objects.get(c.source))?.assimilated); if (!o) return null; const n = g.cardName(o), x = exile(g, o), b = x && enters(g, x, x.owner); return `exiled ${n}${b ? `, then returned it under ${g.playerName(b.controller)}'s control` : ''}`; },
  borgQueen(g, c) {
    const { hits, rest } = until(g, c.targets?.[0], (x) => creatureCard(g, x)), away = rest.map((o) => exile(g, o)).filter(Boolean), s = hits[0] && assimilate(g, c, exile(g, hits[0]));
    toBottom(g, away);
    return s || 'no creature card was exiled';
  },
  collective(g, c, ask, once, token) { // Join the Collective
    const was = field(g).filter((o) => isCreature(g, o)).map((o) => [o.uid, /\bArtifact\b/.test(characteristics(g, o).type)]), s = run(g, c, 'destroyAll', 'creature'), n = was.filter(([u, art]) => !art && !at(g, u)).length;
    return said([s, n && run(g, c, 'createToken', { ...token, n })]);
  },
  perfection(g, c, ask, once) { // Gift of Perfection
    const shown = once('go', () => foes(g, c.controller).map((p) => { const { hits, rest } = until(g, p.id, (x) => creatureCard(g, x)); reveal(g, c, p.id, [...rest, ...hits]); return { hit: hits[0]?.uid ?? null, all: [...rest, ...hits].map((o) => o.uid) }; }));
    const [o] = pick(g, ask, 'who', c.controller, 'assimilate which creature card?', shown.map((x) => x.hit && g.objects.get(x.hit)).filter(Boolean));
    const s = o && assimilate(g, c, o);
    toBottom(g, shown.flatMap((x) => x.all).map((u) => g.objects.get(u)).filter((x) => x?.zone === 'library'));
    return s || 'no creature card was revealed';
  },
  transwarp(g, c, ask, once) { // Transwarp Hub
    const ids = once('mill', () => { const was = new Set(zoneList(g, 'graveyard', c.controller)); millCards(g, c.controller, 5); return zoneList(g, 'graveyard', c.controller).filter((u) => !was.has(u)); });
    const l = pick(g, ask, 'cards', c.controller, 'put up to two artifact cards from among them into your hand', ids.map((u) => g.objects.get(u)).filter((o) => o?.zone === 'graveyard' && isA(g, o, 'Artifact')), 0, 2), s = names(g, l);
    for (const o of l) toHand(g, o);
    return said([`milled ${ids.length}`, s && `put ${s} into their hand`]);
  },
  vox(g, c) { // Võx, Child of the Collective
    const n = foes(g, c.controller).length, id = `vox:${g.events.length}`;
    for (const [what, line, spell] of [['artifact creature', 'Artifact Creature', 'spell.Artifact.Creature'], ['Spacecraft', 'Spacecraft', 'spell.Spacecraft']]) {
      const tag = `${id}:${line}`, text = `The next ${what} spell you cast this turn has undaunted.`;
      run(g, c, 'emblem', { text, untilEot: true, tag, static: [{ costLess: n, spells: line }], triggers: [{ on: 'youCastSpell', spell, text: 'That was the spell with undaunted.', do: [{ dropEmblem: tag }] }] });
    }
    return `the next artifact creature spell and the next Spacecraft spell this turn cost {${n}} less`;
  },
  wounded(g, c) { const seen = []; return said((c.targets || []).map((u) => g.objects.get(u)).filter((o) => o?.zone === 'graveyard' && !seen.includes(o.owner) && seen.push(o.owner)).map((o) => assimilate(g, c, o))); }, // Assimilate the Wounded
  assessor(g, c, ask) { const [o] = pick(g, ask, 'card', c.controller, 'assimilate a creature card exiled with it', (g.zones.exile || []).map((u) => g.objects.get(u)).filter((x) => x?.exiledWith === c.source && creatureCard(g, x))); return o ? assimilate(g, c, o) : null; },
  shrinkBlocker(g, c) { const u = [c.event?.uid, c.event?.blocker].find((v) => v !== c.source && at(g, v)); return u ? run(g, c, 'pump', [-1, -1], { to: 'target' }, [u]) : null; },
  deliver(g, c, ask, once, token) { const o = tgt(g, c); if (!o) return null; const n = manaValueOf(g, o), name = g.cardName(o); exile(g, o); return said([`exiled ${name}`, n > 0 && run(g, c, 'createToken', { ...token, n })]); }, // Deliver from Chaos
  partition(g, c, ask) { // Reconnaissance Partition
    if (ask('mode', c.controller, 'choose one', [{ value: 'land', label: 'Search for a basic land card, put it onto the battlefield tapped' }, { value: 'draw', label: 'Draw a card' }])[0] === 'draw') return run(g, c, 'draw', 1);
    const [o] = pick(g, ask, 'land', c.controller, 'put a basic land card onto the battlefield tapped (or choose none)', zone(g, 'library', c.controller).filter((x) => isA(g, x, 'Basic') && isA(g, x, 'Land')), 0, 1, true), b = o && enters(g, o, c.controller, { tapped: true });
    shuffleLibrary(g, c.controller);
    return b ? `put ${g.cardName(b)} onto the battlefield tapped` : 'found nothing';
  },
  conquest(g, c, ask, once, token) { return run(g, c, 'createToken', { ...token, n: (src(g, c)?.counters?.quest || 0) >= 6 ? 2 : 1 }); },
  hiveMind(g, c, ask) { const p = g.playerById(c.controller); return p.life >= 1 && yes(ask, 'pay', c.controller, 'pay 1 life to draw a card?') ? said([run(g, c, 'loseLife', 1, { to: 'you' }), run(g, c, 'draw', 1)]) : null; },
});
OK.troiCast = (g, x, ev) => { const sp = g.objects.get(ev.uid); return ev.pid === g.turn?.active && ev.pid !== x.controller && sp?.zone === 'stack' && ev.from === 'hand'; }; // Cmdr. Troi
export { assimilate };
