// One-off rules of the newest precons, third part (cards/scripts-loaded3.js), by name: see FX, IFS, NUM, OK and WORDS in loaded-kit.js.
// An FX is (game, ctx, ask, once, arg, eff): it runs again from the top with each answer (loaded-kit.js flow).
import { moveObject, zoneList, drawCards, millCards } from './zones.js';
import { characteristics, isCreature } from './layers.js';
import { matches, manaValueOf } from './targets-filter.js';
import { staticsOf } from './statics.js';
import { record } from './triggers.js';
import { putCounters } from './counters.js';
import { rand } from './util.js';
import { phaseBack } from './phasing.js';
import { cardToken } from './effects-lanec.js';
import { EFFECTS } from './effects.js';
import { goneCard, giveSpell } from './effects-loaded.js';
import { enters, isA, toBottom, said } from './effects-loaded2.js';
import { late, FX, IFS, NUM, OK, WORDS, at, field, typeOf, opt, names, inTurnOrder, foes, mark, those, mine, power, zone, later } from './loaded-kit.js';

// ---- short words ----
export const run = (g, c, name, v = true, eff = {}, targets = null) => EFFECTS[name](g, { ...c, answer: null, ...(targets && { targets }) }, v, eff);
export const yes = (ask, id, pid, prompt, y = 'Yes', n = 'No') => ask(id, pid, prompt, [{ value: 'yes', label: y, primary: true }, { value: 'no', label: n }])[0] === 'yes';
export const pick = (g, ask, id, pid, prompt, objs, min = 1, max = 1, priv = false) => ask(id, pid, prompt, objs.map((o) => opt(g, o.uid)), min, max, priv).map((u) => g.objects.get(u)).filter(Boolean);
export const tgt = (g, c, i = 0) => at(g, c.targets?.[i]);
export const src = (g, c) => at(g, c.source);
export const kw = (o, ...k) => { o.temp = { ...o.temp, keywords: [...(o.temp?.keywords || []), ...k] }; };
export const rule = (o, ...k) => { o.temp = { ...o.temp, rules: [...(o.temp?.rules || []), ...k] }; };
export const isLand = (g, o) => isA(g, o, 'Land');
export const isGear = (g, o) => /\bEquipment\b/.test(characteristics(g, o).type);
export const exile = (g, o, more = {}) => { const { obj } = moveObject(g, o, 'exile', { by: null, quiet: true, ...(more.faceDown && { faceDown: true }) }); if (obj && more.with) obj.exiledWith = more.with; return obj; };
export const toHand = (g, o) => moveObject(g, o, 'hand', { by: null, quiet: true }).obj;
export const toYard = (g, o, by = null) => moveObject(g, o, 'graveyard', { by, quiet: true }).obj;
export const sac = (g, o) => { const n = g.cardName(o); moveObject(g, o, 'graveyard', { by: o.controller, quiet: true, sacrifice: true }); return n; };
export const discard = (g, pid, objs) => { const list = objs.map((o) => ({ name: g.cardName(o), type: typeOf(g, o), mv: manaValueOf(g, o) })); for (const o of objs) toYard(g, o, pid); if (objs.length) record(g, { type: 'discards', pid, n: objs.length }); return list; };
export const reveal = (g, c, pid, objs) => objs.length && g.emit('reveal', { pid, text: `${g.playerName(pid)} revealed ${names(g, objs)} (${c.name}).` }, { by: null, manual: false });
export const attachTo = (g, eq, o) => { if (!eq || !o || eq.uid === o.uid || !isCreature(g, o)) return null; eq.attachedTo = o.uid; return `${g.cardName(eq)} is now attached to ${g.cardName(o)}`; };
export const turnLog = (g, key) => (g.turn ? (g.turn[key] ||= {}) : {});
export const nameIs = (g, o, n) => characteristics(g, o).name === n;
export const total = (o) => Object.values(o?.counters || {}).reduce((a, b) => a + b, 0);
const sum = (l) => l.reduce((a, b) => a + b, 0);

// ---- what the turn remembers ----
late.notes = function notes(game, ev) {
  if (!game.turn) return;
  if (ev.type === 'lifeLoss') turnLog(game, 'lifeLost')[ev.pid] = (turnLog(game, 'lifeLost')[ev.pid] || 0) + ev.n;
  if (ev.type === 'countersPut') turnLog(game, 'countersOnNow')[ev.uid] = true;
  if (ev.type === 'leftYard') { turnLog(game, 'leftYard')[ev.owner] = true; (turnLog(game, 'leftCards')[ev.owner] ||= []).push(ev.card); }
  if (ev.type === 'move' && ev.to === 'graveyard' && ev.from !== 'battlefield' && ev.newUid) turnLog(game, 'freshYard')[ev.newUid] = true;
  if (ev.type === 'move' && ev.to === 'graveyard' && (ev.from === 'hand' || ev.from === 'library') && !ev.token) { const pid = ev.owner ?? ev.controller; turnLog(game, 'fromHandOrLibrary')[pid] = (turnLog(game, 'fromHandOrLibrary')[pid] || 0) + 1; } // Welcome the Dead
  if (ev.type === 'move' && ev.to === 'battlefield' && ev.from !== 'battlefield') { const o = at(game, ev.newUid); if (o && !o.token && isCreature(game, o)) turnLog(game, 'nontokensIn')[o.controller] = (turnLog(game, 'nontokensIn')[o.controller] || 0) + 1; } // Gyome, Master Chef
  if (ev.type === 'move' && ev.from === 'battlefield' && ev.to === 'graveyard' && ev.newUid) turnLog(game, 'fieldToYard')[ev.newUid] = true;
  if (ev.type === 'combatDamagePlayer') { const o = game.objects.get(ev.uid); (game.turn.hitBy ||= []).push({ player: ev.player, by: ev.controller, uid: ev.uid, type: o ? characteristics(game, o).type : '' }); }
  if (ev.type === 'targeted') { const sp = game.objects.get(ev.spell), o = at(game, ev.uid); if (sp?.ability?.kind === 'activated' && o && isCreature(game, o) && o.controller === ev.by) turnLog(game, 'aimedAtYours')[ev.by] = true; }
  // a modified creature died (Intermediate Chirography)
  if (ev.type === 'move' && ev.from === 'battlefield' && ev.to === 'graveyard' && ev.creature && (Object.values(ev.snap?.counters || {}).some((n) => n > 0) || (ev.wearing || []).some((w) => /\bEquipment\b/.test(w.type) || (/\bAura\b/.test(w.type) && w.by === ev.controller)))) turnLog(game, 'modifiedDied')[ev.controller] = true;
  if (ev.type === 'move' && ev.from === 'battlefield' && game.zones.phased?.length) phaseBack(game, ev.oldUid); // Oubliette
  if (ev.type === 'step' && ev.step === 'upkeep') late.turnBegan?.(game, ev.active);
  if (ev.type === 'cast') {
    const sp = game.objects.get(ev.uid);
    if (sp) ((game.turn.castColors ||= {})[ev.pid] ||= []).push(...(characteristics(game, sp).colors || [])); // First Family
    if (sp) sp.castPower = Math.max(0, ...mine(game, ev.pid).map((o) => power(game, o))); // "the greatest power among creatures you controlled as you cast this spell"
    const give = sp && (game.turn.whenCast || []).find((x) => x.pid === ev.pid && x.cards.includes(sp.card) && ev.from === x.from);
    if (give) { // cards an effect lets you cast now, and what then happens
      give.cards.splice(give.cards.indexOf(sp.card), 1);
      if (give.ownerLoses) { game.playerById(sp.owner).life -= manaValueOf(game, sp); game.emit('note', { text: `${game.playerName(sp.owner)} loses ${manaValueOf(game, sp)} life (${give.name}).` }, { by: null }); }
      if (give.counterOn && at(game, give.counterOn)) putCounters(game, at(game, give.counterOn), '+1/+1', 1, ev.pid); // Helmut Zemo
      if (give.give && /\bCreature\b/.test(typeOf(game, sp))) giveSpell(sp, give.give);
    }
  }
};
// "The first activated ability you activate during your turn that targets a creature you control costs {2} less" (Professor Hojo)
late.less = function less(game, o, targets) {
  if (!targets?.some((u) => { const t = at(game, u); return t?.controller === o.controller && isCreature(game, t); }) || game.turn?.active !== o.controller || game.turn?.aimedAtYours?.[o.controller]) return 0;
  return sum(staticsOf(game, o.controller).map((s) => s.firstAimedLess || 0));
};

// ---- conditions ----
Object.assign(IFS, {
  power: (g, c, n) => { const o = src(g, c) || c.event?.snap; return !!o && power(g, o) >= n; }, // "if Cloud has power 7 or greater"
  lostFour: (g) => Object.values(g.turn?.lifeLost || {}).some((n) => n >= 4), // Y'shtola, Night's Blessed
  countersOnSelfNow: (g, c) => !!g.turn?.countersOnNow?.[c.source], // Wakka: "if a counter was put on Wakka this turn"
  leftYard: (g, c) => !!g.turn?.leftYard?.[c.controller], // Gau: "if a card left your graveyard this turn"
  yardBelow: (g, c, n) => zoneList(g, 'graveyard', c.controller).length < n,
  yardAtLeast: (g, c, n) => zoneList(g, 'graveyard', c.controller).length >= n,
  foeYard: (g, c, n) => foes(g, c.controller).some((p) => zoneList(g, 'graveyard', p.id).length >= n), // Into the Story
  secondSpell: (g, c) => (g.turn?.spellsCast?.[c.controller] || 0) === 1, // Alisaie: "The second spell you cast each turn costs {2} less"
  eventSpent: (g, c, n) => { const o = g.objects.get(c.event?.uid); return (o?.manaSpent ?? o?.paidMana ?? 0) >= n; },
  foeHas: (g, c, f) => foes(g, c.controller).some((p) => field(g).some((o) => o.controller === p.id && matches(g, f, o, { controller: p.id }))),
  gatesOpen: (g, c) => !g.turn?.gates?.[c.source], // G'raha Tia, Scion Reborn: "Do this only once each turn"
  noncreatures: (g, c, n) => Number(g.turn?.noncreatureCast?.[c.controller] || 0) >= n, // Lyse Hext
  aliveSource: (g, c) => !!src(g, c),
});

// ---- counts ----
Object.assign(NUM, {
  counterKinds: (g, c) => Object.values((src(g, c) || c.event?.snap)?.counters || {}).filter((n) => n > 0).length, // Blitzball Stadium
  countersYours: (g, c) => sum(mine(g, c.controller).map(total)), // Maester Seymour
  newNontokens: (g, c) => those(g, 'creature.you.nontoken.enteredThisTurn', c).length, // Tromell
  foesWithPower4: (g, c) => foes(g, c.controller).filter((p) => mine(g, p.id).some((o) => power(g, o) >= 4)).length, // Summon: Yojimbo
  foesMoreCreatures: (g, c) => foes(g, c.controller).filter((p) => mine(g, p.id).length > mine(g, c.controller).length).length, // Heidegger
  castPower: (g, c) => g.objects.get(c.stackUid)?.castPower || 0, // Lifestream's Blessing
  estinien: (g, c) => new Set((g.turn?.hitBy || []).filter((h) => h.uid === c.source || /\bDragon\b/.test(h.type)).map((h) => h.player).filter((p) => p !== c.controller)).size,
  losers: (g) => Object.keys(g.turn?.lifeLost || {}).length, // Reaper's Scythe: players who lost life this turn
  eventCounters: (g, c) => c.event?.extra?.n || 0, // Yuna, Grand Summoner
  diedNow: (g) => g.turn?.creaturesDied ?? Object.values(g.turn?.yoursDied || {}).reduce((a, b) => a + b, 0), // Deadly Embrace
  creaturesAndGear: (g, c) => mine(g, c.controller).length + those(g, 'permanent.you.Equipment', c).length, // Slash of Light
});

// ---- filter words ----
Object.assign(WORDS, {
  Linked: (g, o, c) => (g.objects.get(c.source)?.linked || []).includes(o.uid), // "for as long as you control Thancred Waters"
  NotHost: (g, o, c) => g.objects.get(c.source)?.attachedTo !== o.uid, // "Other commanders you control" said by the equipped creature (Dancer's Chakrams)
  EventMv: (g, o, c) => manaValueOf(g, o) === (g.objects.get(c.event?.uid) ? manaValueOf(g, g.objects.get(c.event.uid)) : -1), // Krile Baldesion
  DefenderYard: (g, o, c) => { const s = g.objects.get(c.source), a = s?.attacking ?? c.event?.defender ?? c.event?.player; return o.zone === 'graveyard' && (a ? o.owner === a : o.owner !== c.controller); }, // Blue Mage's Cane
});

// ---- triggers on any event ----
Object.assign(OK, {
  yoursAimedByAbility: (g, x, ev) => { const o = at(g, ev.uid); return o?.controller === x.controller && isCreature(g, o) && g.objects.get(ev.spell)?.ability?.kind === 'activated'; }, // Professor Hojo
  artifactAbility: (g, x, ev) => { const o = g.objects.get(ev.uid); return ev.controller !== x.controller && !!o && /\bArtifact\b/.test(o.zone === 'battlefield' ? characteristics(g, o).type : typeOf(g, o)); }, // Avalanche of Sector 7
  yuna: (g, x, ev) => ev.from === 'battlefield' && ev.to === 'graveyard' && ev.controller === x.controller && ev.oldUid !== x.uid && total(ev) > 0 && { n: total(ev) },
  celes: (g, x, ev) => { const o = at(g, ev.newUid); return ev.to === 'battlefield' && o && o.uid !== x.uid && o.controller === x.controller && isCreature(g, o) && (ev.from === 'graveyard' || o.castFrom === 'graveyard'); }, // "entered from a graveyard or was cast from a graveyard"
  fromYourYard: (g, x, ev) => { const o = at(g, ev.newUid); return ev.to === 'battlefield' && ev.from === 'graveyard' && ev.owner === x.controller && !!o && isCreature(g, o); }, // Flayer of the Hatebound
  coinWon: (g, x, ev) => ev.pid === x.controller && ev.won, // Setzer
  thingDied: (g, x, ev) => ev.from === 'battlefield' && ev.to === 'graveyard' && ev.oldUid !== x.uid && ev.controller === x.controller && (ev.creature || /\bArtifact\b/.test(g.card(ev.card)?.type || ev.snap?.token?.types || '')), // G'raha Tia
});

// ---- effects ----
Object.assign(FX, {
  // One counter of target 0 onto target 1: "move a counter from … onto …" (Tidus, Rikku)
  moveCounter(g, c, ask) {
    const [a, b] = [tgt(g, c, 0), tgt(g, c, 1)], kinds = Object.keys(a?.counters || {}).filter((k) => a.counters[k] > 0);
    if (!a || !b || a === b || !kinds.length) return null;
    const [k] = ask('kind', c.controller, `move which counter from ${g.cardName(a)} to ${g.cardName(b)}?`, kinds.map((x) => ({ value: x, label: `${x} counter` })));
    a.counters[k] -= 1; if (!a.counters[k]) delete a.counters[k];
    putCounters(g, b, k, 1, c.controller);
    return `moved a ${k} counter from ${g.cardName(a)} to ${g.cardName(b)}`;
  },
  // "The owner of target … puts it on their choice of the top or bottom of their library." (Endless Detour)
  detour(g, c, ask) {
    const o = g.objects.get(c.targets?.[0]);
    if (!o || !['stack', 'battlefield', 'graveyard'].includes(o.zone)) return null;
    const n = g.cardName(o), [w] = ask('where', o.owner, `put ${n} on the top or the bottom of your library?`, [{ value: 'top', label: 'Top', primary: true }, { value: 'bottom', label: 'Bottom' }]);
    moveObject(g, o, 'library', { by: null, quiet: true, index: w === 'top' ? 0 : -1 });
    return `${n} was put on the ${w} of ${g.playerName(o.owner)}'s library`;
  },
  damageIsCounters(g, c) { const o = tgt(g, c); if (!o) return null; o.temp = { ...o.temp, damageAsCounters: true }; return `damage to ${g.cardName(o)} this turn is prevented, and it gets that many +1/+1 counters`; }, // Gatta and Luzzu
  unblockableByFoes(g, c) { const o = at(g, c.event?.uid); if (!o) return null; o.temp = { ...o.temp, unblockableBy: [...(o.temp?.unblockableBy || []), ...foes(g, c.controller).map((p) => p.id)] }; return `${g.cardName(o)} can't be blocked by ${g.playerName(c.controller)}'s opponents this turn`; }, // Rikku
  shelinda(g, c) { const o = at(g, c.event?.uid ?? c.event?.newUid), me = src(g, c), to = o && me && power(g, o) < power(g, me) ? o : me; return to && `${putCounters(g, to, '+1/+1', 1, c.controller)} +1/+1 counter on ${g.cardName(to)}`; },
  // Sin: "remove all counters from any number of artifacts, creatures, and enchantments. … X is twice the number of counters removed this way"
  sin(g, c, ask) {
    const got = pick(g, ask, 'who', c.controller, 'remove all counters from which artifacts, creatures and enchantments? (twice as many +1/+1 counters go on it)', those(g, 'artifact.withCounter or creature.withCounter or enchantment.withCounter', c).filter((o) => o.uid !== c.source), 0, 99);
    const n = sum(got.map(total)), me = src(g, c);
    for (const o of got) o.counters = {};
    return me && n ? `${putCounters(g, me, '+1/+1', 2 * n, c.controller)} +1/+1 counters on ${g.cardName(me)}` : null;
  },
  // Sin dies: "put its counters on target creature you control, then shuffle this card into its owner's library"
  sinDies(g, c) {
    const t = tgt(g, c), had = c.event?.counters || c.event?.snap?.counters || {}, o = goneCard(g, c, ['graveyard']);
    const out = t ? Object.entries(had).filter(([, n]) => n > 0).map(([k, n]) => `${putCounters(g, t, k, n, c.controller)} ${k} on ${g.cardName(t)}`) : [];
    if (o) { const p = o.owner; moveObject(g, o, 'library', { by: null, quiet: true }); run(g, { ...c, controller: p }, 'shuffleMine'); out.push(`${c.name} was shuffled into ${g.playerName(p)}'s library`); }
    return said(out);
  },
  // "Each opponent chooses a creature with the greatest mana value among creatures they control. Return those creatures" (Summon: Valefor)
  valefor(g, c, ask) {
    const out = [];
    for (const p of foes(g, c.controller)) {
      const all = mine(g, p.id), most = Math.max(0, ...all.map((o) => manaValueOf(g, o)));
      out.push(...pick(g, ask, p.id, p.id, 'choose a creature with the greatest mana value you control: it returns to its owner’s hand', all.filter((o) => manaValueOf(g, o) === most)));
    }
    const n = names(g, out);
    for (const o of out) toHand(g, o);
    return n && `${n} returned to hand`;
  },
  // Summoner's Sending: "exile target creature card from a graveyard. If you do, create a 1/1 white Spirit … a +1/+1 counter on it if the exiled card's mana value is 4 or greater"
  sending(g, c, ask, once, token) {
    const o = g.objects.get(c.targets?.[0]);
    if (o?.zone !== 'graveyard') return null;
    const big = manaValueOf(g, o) >= 4, n = g.cardName(o), was = new Set(g.zones.battlefield);
    exile(g, o);
    const s = run(g, c, 'createToken', token);
    if (big) for (const t of field(g)) if (!was.has(t.uid)) putCounters(g, t, '+1/+1', 1, c.controller);
    return said([`${n} was exiled`, s]);
  },
  // "When that creature dies this turn, return that card to its owner's hand." (Together Forever)
  diesToHand(g, c) { const o = tgt(g, c); return o && run(g, c, 'watchDies', { which: 0, text: `When ${g.cardName(o)} dies this turn, return it to its owner’s hand`, do: [{ fx: 'diedToHand' }] }); },
  diedToHand(g, c) { const o = goneCard(g, c, ['graveyard']); return o && `${g.cardName(toHand(g, o) || o)} returned to its owner's hand`; },
  // Yuna's Decision: "Sacrifice a creature. If you do, draw a card, then you may put a creature card and/or a land card from your hand onto the battlefield."
  pilgrimage(g, c, ask, once) {
    const pid = c.controller, [u] = ask('sac', pid, 'sacrifice a creature', mine(g, pid).map((o) => opt(g, o.uid)));
    if (!u) return 'no creature to sacrifice';
    const s = once('go', () => said([`sacrificed ${sac(g, at(g, u))}`, run(g, c, 'draw', 1)]));
    const hand = zone(g, 'hand', pid), got = [];
    got.push(...pick(g, ask, 'creature', pid, 'put a creature card from your hand onto the battlefield? (or choose none)', hand.filter((x) => isA(g, x, 'Creature')), 0, 1, true));
    got.push(...pick(g, ask, 'land', pid, 'put a land card from your hand onto the battlefield? (or choose none)', hand.filter((x) => isLand(g, x)), 0, 1, true));
    const n = names(g, got);
    for (const x of got) if (x.zone === 'hand') enters(g, x, pid);
    return said([s, n && `${n} entered the battlefield`]);
  },
  whistleAim(g, c) { const x = g.objects.get(c.stackUid)?.resolving?.paidX || 0; return x ? run(g, c, 'reflex', { target: 'creature.you', text: `Put ${x} +1/+1 counters on target creature you control.`, do: [{ addCounter: x }] }) : null; }, // Yuna's Whistle
  cardToHand(g, c) { const o = g.objects.get(c.targets?.[0]); return o?.zone === 'graveyard' ? `${g.cardName(toHand(g, o))} returned to hand` : null; },

  attachToMe(g, c) { const me = src(g, c); return me && said((c.targets || []).map((u) => attachTo(g, at(g, u), me))); }, // Cloud, Armory Automaton
  // Cait Sith: "exile the top card of your library. You may play that card this turn. When you exile a card this way, target creature you control gets +X/+0"
  luckySlots(g, c) {
    const o = g.objects.get(zoneList(g, 'library', c.controller)[0]), x = o && exile(g, o);
    if (!x) return null;
    x.playableBy = { pid: c.controller, turn: g.turn?.number };
    const n = manaValueOf(g, x);
    run(g, c, 'reflex', { target: 'creature.you', text: `Target creature you control gets +${n}/+0 until end of turn.`, do: [{ pump: [n, 0] }] });
    return `exiled ${g.cardName(x)}, playable this turn`;
  },
  // Conformer Shuriken: "If that creature has greater power than this creature, put a number of +1/+1 counters on this creature equal to the difference."
  shuriken(g, c) { const t = tgt(g, c), me = src(g, c), n = t && me ? power(g, t) - power(g, me) : 0; return n > 0 ? `${putCounters(g, me, '+1/+1', n, c.controller)} +1/+1 counters on ${g.cardName(me)}` : null; },
  // Furious Rise: "exile the top card of your library. You may play that card until you exile another card with this enchantment."
  furiousRise(g, c) {
    const o = g.objects.get(zoneList(g, 'library', c.controller)[0]);
    if (!o) return null;
    for (const u of g.zones.exile || []) { const x = g.objects.get(u); if (x?.exiledWith === c.source && x.playableBy) delete x.playableBy; }
    const x = exile(g, o, { with: c.source });
    if (x) x.playableBy = { pid: c.controller, turn: g.turn?.number, whileExiled: true };
    return x && `exiled ${g.cardName(x)}: ${g.playerName(c.controller)} may play it until another is exiled this way`;
  },
  // SOLDIER Military Program: one of the two, or both with a commander
  soldiers(g, c, ask, once, token) {
    const both = field(g).some((o) => o.isCommander && o.controller === c.controller), pid = c.controller;
    const got = ask('mode', pid, `choose one${both ? ' or both' : ''}`, [{ value: 'token', label: 'Create a 1/1 white Soldier token' }, { value: 'counters', label: 'A +1/+1 counter on each of up to two Soldiers you control' }], 1, both ? 2 : 1);
    const s = got.includes('token') && once('token', () => run(g, c, 'createToken', token));
    const put = got.includes('counters') ? pick(g, ask, 'who', pid, 'a +1/+1 counter on each of up to two Soldiers you control', those(g, 'creature.you.Soldier', c), 0, 2) : [];
    for (const o of put) putCounters(g, o, '+1/+1', 1, pid);
    return said([s, put.length && `a +1/+1 counter on ${names(g, put)}`]);
  },
  // Summon: Kujata III: "Discard a card, then draw two cards. When you discard a card this way, … damage equal to that card's mana value to each opponent."
  kujata(g, c, ask) {
    const [o] = pick(g, ask, 'card', c.controller, 'discard a card, then draw two', zone(g, 'hand', c.controller), 1, 1, true), [d] = o ? discard(g, c.controller, [o]) : [];
    if (d) run(g, c, 'reflex', { text: `${d.mv} damage to each opponent.`, do: [{ damage: d.mv, to: 'eachOpponent' }] });
    return said([d && `discarded ${d.name}`, run(g, c, 'draw', 2)]);
  },
  // Ultimate Magic: Meteor, cast from exile: "for each opponent, choose an artifact or land that player controls. Destroy the chosen permanents."
  meteor(g, c, ask) {
    const got = foes(g, c.controller).flatMap((p) => pick(g, ask, p.id, c.controller, `destroy which artifact or land of ${p.name}'s?`, field(g).filter((o) => o.controller === p.id && /\b(Artifact|Land)\b/.test(characteristics(g, o).type))));
    return got.length ? run(g, c, 'destroy', true, { to: 'target' }, got.map((o) => o.uid)) : null;
  },
  // "you may attach an Equipment you control to Yuffie"; "you may attach any number of Equipment you control to target creature" (Beatrix)
  gearUp(g, c, ask, once, { n = 1, target } = {}) {
    const to = target ? tgt(g, c) : src(g, c);
    if (!to) return null;
    return said(pick(g, ask, 'gear', c.controller, `attach ${n > 1 ? 'any number of Equipment' : 'an Equipment'} you control to ${g.cardName(to)}? (or choose none)`, those(g, 'permanent.you.Equipment', c).filter((o) => o.attachedTo !== to.uid && o.uid !== to.uid), 0, n).map((o) => attachTo(g, o, to)));
  },
  // Zack Fair: "Put Zack Fair's counters on that creature and attach an Equipment that was attached to Zack Fair to that creature."
  zack(g, c, ask) {
    const t = tgt(g, c), was = g.objects.get(c.stackUid)?.zackLeft;
    if (!t || !was) return null;
    const [eq] = pick(g, ask, 'gear', c.controller, `attach which Equipment to ${g.cardName(t)}?`, was.gear.map((u) => at(g, u)).filter(Boolean));
    return said([...Object.entries(was.counters).filter(([, n]) => n > 0).map(([k, n]) => `${putCounters(g, t, k, n, c.controller)} ${k} on ${g.cardName(t)}`), attachTo(g, eq, t)]);
  },

  // ---- Revival Trance ----
  // Coin of Fate: "An opponent chooses one of the exiled cards. You put that card on the bottom of your library and return the other to the battlefield tapped."
  coinOfFate(g, c, ask) {
    const pid = c.controller, two = (g.objects.get(c.stackUid)?.exiledForCost || []).map((u) => g.objects.get(u)).filter((o) => o?.zone === 'exile');
    const [foe] = foes(g, pid).length > 1 ? ask('foe', pid, 'which opponent chooses?', foes(g, pid).map((p) => ({ value: p.id, label: p.name }))) : foes(g, pid).map((p) => p.id);
    const [low] = pick(g, ask, 'card', foe || pid, `choose the card that goes to the bottom of ${g.playerName(pid)}'s library; the other enters the battlefield`, two);
    if (!low) return null;
    const other = two.find((o) => o !== low), n = g.cardName(low);
    moveObject(g, low, 'library', { by: null, quiet: true, index: -1 });
    const b = other && enters(g, other, pid, { tapped: true });
    return said([`${n} went to the bottom of the library`, b && `${g.cardName(b)} entered tapped`]);
  },
  // Espers to Magicite: each opponent's graveyard exiled; a token copy of a creature card among them that is only an artifact
  magicite(g, c, ask, once) {
    const ids = once('exile', () => foes(g, c.controller).flatMap((p) => zone(g, 'graveyard', p.id)).map((o) => exile(g, o)?.uid).filter(Boolean));
    const [o] = pick(g, ask, 'which', c.controller, 'create an artifact copy of which creature card exiled this way? (or choose none)', ids.map((u) => g.objects.get(u)).filter((x) => x && isA(g, x, 'Creature')), 0, 1);
    if (!o) return `exiled ${ids.length} cards`;
    const t = cardToken(g, c.controller, o.card);
    t.onlyArtifact = true;
    return `exiled ${ids.length} cards; created an artifact copy of ${g.cardName(o)}`;
  },
  // Gogo and the creature it copies: "+2/+0 and gain haste until end of turn and attack this turn if able"
  gogo(g, c) { const both = [src(g, c), tgt(g, c)].filter(Boolean); for (const o of both) { kw(o, 'haste'); rule(o, 'mustAttack'); } return run(g, c, 'pump', [2, 0], { to: 'target' }, both.map((o) => o.uid)); },
  backTapped(g, c) { const o = g.objects.get(c.targets?.[0]), b = o?.zone === 'graveyard' && enters(g, o, c.controller, { tapped: true }); return b ? `${g.cardName(b)} returned tapped` : null; },
  onePerYard(g, c) { const seen = [], back = (c.targets || []).map((u) => g.objects.get(u)).filter((o) => o?.zone === 'graveyard' && !seen.includes(o.owner) && seen.push(o.owner)).map((o) => enters(g, o, c.controller)).filter(Boolean); return back.length ? `${names(g, back)} entered under ${g.playerName(c.controller)}'s control` : null; }, // Sepulchral Primordial
  // Retrieve the Esper: a 3/3 Robot Warrior, with two +1/+1 counters if this was cast from a graveyard
  esper(g, c, ask, once, token) { const was = new Set(g.zones.battlefield), s = run(g, c, 'createToken', token); if (g.objects.get(c.stackUid)?.castFrom === 'graveyard' || g.objects.get(c.stackUid)?.flashback) for (const o of field(g)) if (!was.has(o.uid)) putCounters(g, o, '+1/+1', 2, c.controller); return s; },
  entererHits(g, c) { const o = at(g, c.event?.uid); return o && run(g, { ...c, source: o.uid }, 'damage', power(g, o), { to: 'target' }); }, // Flayer of the Hatebound
  // Interceptor: back from the graveyard tapped and attacking
  interceptor(g, c) { const o = g.objects.get(c.source), d = field(g).find((x) => x.attacking && x.controller === c.controller)?.attacking; const b = o?.zone === 'graveyard' ? enters(g, o, o.owner, d ? { attacking: d } : { tapped: true }) : null; return b && `${g.cardName(b)} returned tapped and attacking`; },
  // Kefka: a card at random from each opponent's graveyard, any number of them cast free; each owner loses life equal to what was cast
  kefka(g, c) {
    const got = foes(g, c.controller).map((p) => { const l = zone(g, 'graveyard', p.id); return l.length ? exile(g, l[Math.floor(rand() * l.length)]) : null; }).filter(Boolean);
    if (!got.length) return 'no cards to exile';
    (g.turn.whenCast ||= []).push({ pid: c.controller, from: 'exile', cards: got.map((o) => o.card), ownerLoses: true, name: c.name });
    return said([`exiled ${names(g, got)}`, run(g, c, 'castFromHandFree', { zones: ['exile'], only: got.map((o) => o.uid), anyOwner: true, count: got.length, prompt: 'cast any number of them without paying their mana costs?' })]);
  },
  legions(g, c) {
    const o = tgt(g, c);
    if (!o) return null;
    const n = characteristics(g, o).name, all = [o, ...field(g).filter((x) => x !== o && x.token && x.controller === o.controller && nameIs(g, x, n))], s = names(g, all);
    for (const x of all) exile(g, x);
    return `exiled ${s}`;
  },
  // Locke: "each player mills a card. If a land card was milled this way, create a Treasure token. Until end of turn, you may cast a spell from among those cards."
  mug(g, c) {
    const got = [];
    for (const p of inTurnOrder(g, c.controller)) { const o = g.objects.get(zoneList(g, 'library', p.id)[0]), x = o && toYard(g, o); if (x) got.push(x); }
    const group = `mug${c.stackUid}`;
    for (const o of got) if (!isLand(g, o) && o.zone === 'graveyard') o.playableBy = { pid: c.controller, turn: g.turn?.number, fromGraveyard: true, paid: true, group };
    return said([got.length && `milled ${names(g, got)}`, got.some((o) => isLand(g, o)) && run(g, c, 'createToken', { kind: 'Treasure' })]);
  },
  // Mog: each player may discard a card and draws one; a creature card makes a Moogle, a noncreature card grows them
  dance(g, c, ask, once, token) {
    const got = inTurnOrder(g, c.controller).flatMap((p) => pick(g, ask, p.id, p.id, 'discard a card to draw a card? (or choose none)', zone(g, 'hand', p.id), 0, 1, true).map((o) => [p.id, o]));
    const types = got.map(([p, o]) => discard(g, p, [o])[0].type);
    for (const [p] of got) drawCards(g, p, 1, { by: null, source: c });
    const s = [got.length && `${got.map(([p]) => g.playerName(p)).join(', ')} discarded and drew a card`];
    if (types.some((t) => /\bCreature\b/.test(t))) s.push(run(g, c, 'createToken', token));
    if (types.some((t) => !/\bCreature\b/.test(t))) for (const o of those(g, 'permanent.you.Moogle', c)) putCounters(g, o, '+1/+1', 1, c.controller);
    return said(s);
  },
  // Rejoin the Fight: each opponent in turn picks another creature card in your graveyard, and they all come back
  rejoin(g, c, ask, once) {
    once('mill', () => { millCards(g, c.controller, 3, { by: null }); return true; });
    const got = [];
    for (const p of foes(g, c.controller)) got.push(...pick(g, ask, p.id, p.id, `choose a creature card in ${g.playerName(c.controller)}'s graveyard: it returns to the battlefield`, zone(g, 'graveyard', c.controller).filter((o) => isA(g, o, 'Creature') && !got.includes(o))));
    const back = got.map((o) => enters(g, o, c.controller)).filter(Boolean);
    return back.length ? `returned ${names(g, back)}` : 'no creature cards to return';
  },
  // Shadow: "you may sacrifice another nonland permanent. If you do, draw two cards and each opponent loses life equal to the mana value of the sacrificed permanent."
  throw(g, c, ask) {
    const [o] = pick(g, ask, 'what', c.controller, 'sacrifice another nonland permanent to draw two cards? (or choose none)', those(g, 'permanent.you.nonland.other', c), 0, 1);
    if (!o) return null;
    const mv = manaValueOf(g, o), n = sac(g, o);
    return said([`sacrificed ${n}`, run(g, c, 'draw', 2), mv && run(g, c, 'loseLife', mv, { to: 'eachOpponent' })]);
  },
  snort(g, c, ask) {
    const got = inTurnOrder(g, c.controller).filter((p) => yes(ask, p.id, p.id, 'discard your hand and draw five cards?')).map((p) => p.id);
    for (const p of got) { discard(g, p, zone(g, 'hand', p)); drawCards(g, p, 5, { by: null, source: c }); }
    const hit = got.filter((p) => p !== c.controller);
    return said([got.length && `${got.map((p) => g.playerName(p)).join(', ')} discarded their hand and drew five cards`, hit.length && run(g, c, 'damage', 5, { to: `pids:${hit.join(',')}` })]);
  },
  // Strago and Relm: cards exiled from the top until an instant, sorcery or creature card, which you may cast free
  sketch(g, c) {
    const got = [];
    let hit = null;
    while (!hit) { const o = g.objects.get(zoneList(g, 'library', c.targets?.[0])[0]); if (!o) break; const x = exile(g, o); if (!x) break; got.push(x); if (/\b(Instant|Sorcery|Creature)\b/.test(typeOf(g, x))) hit = x; }
    if (!hit) return got.length ? `exiled ${got.length} cards` : null;
    (g.turn.whenCast ||= []).push({ pid: c.controller, from: 'exile', cards: [hit.card], give: { haste: true, sacAtEnd: true }, name: c.name });
    return said([`exiled ${got.length} card${got.length > 1 ? 's' : ''}, down to ${g.cardName(hit)}`, run(g, c, 'castFromHandFree', { zones: ['exile'], only: [hit.uid], anyOwner: true, prompt: `cast ${g.cardName(hit)} without paying its mana cost?` })]);
  },
  // Summon: Esper Valigarmanda I: "Exile an instant or sorcery card from each graveyard."
  valigarmanda(g, c, ask) {
    const got = inTurnOrder(g, c.controller).flatMap((p) => pick(g, ask, p.id, c.controller, `exile which instant or sorcery card from ${p.name}'s graveyard?`, zone(g, 'graveyard', p.id).filter((o) => /\b(Instant|Sorcery)\b/.test(typeOf(g, o)))));
    const n = names(g, got);
    for (const o of got) exile(g, o, { with: c.source });
    return n && `exiled ${n}`;
  },
  // II, III, IV: "Add {R} for each lore counter on this Saga. You may cast an instant or sorcery card exiled with this Saga, and mana of any type can be spent"
  magicBurst(g, c) {
    const me = src(g, c), n = me?.counters?.lore || 0, cards = (g.zones.exile || []).map((u) => g.objects.get(u)).filter((o) => o?.exiledWith === c.source), group = `burst${c.stackUid}`;
    for (const o of cards) o.playableBy = { pid: c.controller, turn: g.turn?.number, anyMana: true, group };
    return said([n && run(g, c, 'addMana', '{R}'.repeat(n)), cards.length && `${g.playerName(c.controller)} may cast one of the exiled cards this turn`]);
  },
  // The Warring Triad: "Target player adds one mana of any color."
  triadMana(g, c, ask) { const pid = c.targets?.[0] ?? c.controller, [k] = ask('color', pid, 'add one mana of which color?', [['W', 'White'], ['U', 'Blue'], ['B', 'Black'], ['R', 'Red'], ['G', 'Green']].map(([value, label]) => ({ value, label }))); return run(g, { ...c, controller: pid }, 'addMana', `{${k}}`); },
  // Tragic Arrogance: you choose an artifact, a creature, an enchantment and a planeswalker for each player; the rest is sacrificed
  arrogance(g, c, ask) {
    const keep = [], nonland = (p) => field(g).filter((o) => o.controller === p.id && !/\bLand\b/.test(characteristics(g, o).type)), all = inTurnOrder(g, c.controller);
    for (const p of all) for (const t of ['Artifact', 'Creature', 'Enchantment', 'Planeswalker']) {
      const can = nonland(p).filter((o) => new RegExp(`\\b${t}\\b`).test(characteristics(g, o).type));
      keep.push(...(can.length > 1 ? pick(g, ask, `${p.id}${t}`, c.controller, `${p.name}: which ${t.toLowerCase()} stays? The other nonland permanents are sacrificed`, can) : can));
    }
    const gone = all.flatMap((p) => nonland(p).filter((o) => !keep.includes(o)));
    for (const o of gone) sac(g, o);
    return gone.length ? `${gone.length} permanent${gone.length > 1 ? 's were' : ' was'} sacrificed` : null;
  },

  // ---- Scions & Spellcraft ----
  // Blue Mage's Cane: "exile up to one target instant or sorcery card from defending player's graveyard. If you do, copy it. You may cast the copy by paying {3}"
  blueMage(g, c) { const o = g.objects.get(c.targets?.[0]), x = o?.zone === 'graveyard' ? exile(g, o) : null; if (!x) return null; x.playableBy = { pid: c.controller, turn: g.turn?.number, copies: 1, cost: '{3}' }; return `exiled ${g.cardName(x)}; a copy of it can be cast this turn for {3}`; },
  // Fandaniel: each opponent sacrifices a nontoken creature or loses 2 life for each instant and sorcery card in your graveyard
  fandaniel(g, c, ask) {
    const n = 2 * zone(g, 'graveyard', c.controller).filter((o) => /\b(Instant|Sorcery)\b/.test(typeOf(g, o))).length, gone = [], hurt = [];
    for (const p of foes(g, c.controller)) { const [o] = pick(g, ask, p.id, p.id, `sacrifice a nontoken creature, or lose ${n} life? (choose none to lose the life)`, mine(g, p.id).filter((x) => !x.token), 0, 1); if (o) gone.push(o); else hurt.push(p.id); }
    return said([...gone.map((o) => `${g.playerName(o.controller)} sacrificed ${sac(g, o)}`), hurt.length && n && run(g, c, 'loseLife', n, { to: `pids:${hurt.join(',')}` })]);
  },
  // G'raha Tia, Scion Reborn: "you may pay X life, where X is that spell's mana value. If you do, create a 1/1 colorless Hero creature token and put X +1/+1 counters on it."
  gates(g, c, ask, once, token) {
    const sp = g.objects.get(c.event?.uid), x = sp ? manaValueOf(g, sp) : 0, p = g.playerById(c.controller);
    if (p.life < x || !yes(ask, 'pay', p.id, `pay ${x} life for a 1/1 Hero token with ${x} +1/+1 counters?`, `Pay ${x} life`)) return null;
    const was = new Set(g.zones.battlefield);
    if (x) p.life -= x;
    const s = run(g, c, 'createToken', token);
    for (const o of field(g)) if (!was.has(o.uid)) putCounters(g, o, '+1/+1', x, p.id);
    (g.turn.gates ||= {})[c.source] = true;
    return said([`paid ${x} life`, s]);
  },
  // Hildibrand: "you may cast it from your graveyard as an Adventure until the end of your next turn"
  asAdventure(g, c) { const o = goneCard(g, c, ['graveyard']); if (!o) return null; o.adventureTill = { pid: c.controller, turn: g.turn?.number }; o.playableBy = { pid: c.controller, turn: g.turn?.number, untilNext: true, fromGraveyard: true, paid: true, face: 1 }; return `${g.cardName(o)} may be cast from the graveyard as an Adventure until the end of ${g.playerName(c.controller)}'s next turn`; },
  // Observed Stasis: "remove enchanted creature from combat. Then draw a card for each tapped creature its controller controls."
  stasis(g, c) {
    const h = at(g, src(g, c)?.attachedTo);
    if (!h) return null;
    h.lockedBy = c.source; // "loses all abilities and can't attack or block", as long as this is there
    const n = mine(g, h.controller).filter((o) => o.tapped).length;
    return said([(h.attacking || h.blocking) && run(g, c, 'leaveCombat', true, { to: 'target' }, [h.uid]), n && run(g, c, 'draw', n)]);
  },
  // Papalymo: "Each opponent who lost life this turn sacrifices a creature with the greatest power among creatures they control."
  papalymo(g, c) { const who = foes(g, c.controller).filter((p) => g.turn?.lifeLost?.[p.id]).map((p) => p.id); return who.length ? run(g, c, 'sacrificeEach', { filter: 'creature.greatestPower', label: 'creature with the greatest power' }, { to: `pids:${who.join(',')}` }) : 'no opponent lost life this turn'; },
  copyOneOfYourTokens(g, c, ask) { const [o] = pick(g, ask, 'which', c.controller, 'create a copy of which non-Saga token you control?', those(g, 'permanent.you.token.nonSaga', c)); return o ? run(g, c, 'copyToken', 1, { to: 'target' }, [o.uid]) : null; }, // Good King Mog XII
  link(g, c) { const me = src(g, c); if (!me || !c.targets?.length) return null; me.linked = [...(me.linked || []), ...c.targets]; return null; },
  // Urianger: "Look at the top card of your library. You may exile it face down."
  drawArcanum(g, c, ask) {
    const o = g.objects.get(zoneList(g, 'library', c.controller)[0]);
    if (!o || ask('exile', c.controller, `the top card is ${g.cardName(o)}. Exile it face down?`, [{ ...opt(g, o.uid), value: 'yes', label: 'Exile it face down', primary: true }, { value: 'no', label: 'Leave it' }], 1, 1, true)[0] !== 'yes') return null;
    const x = exile(g, o, { faceDown: true, with: c.source });
    if (x) { x.faceDown = true; x.revealedTo = [c.controller]; }
    return `${g.playerName(c.controller)} exiled a card face down`;
  },
  playArcanum(g, c) {
    const got = (g.zones.exile || []).map((u) => g.objects.get(u)).filter((o) => o?.exiledWith === c.source);
    for (const o of got) { o.faceDown = false; o.playableBy = { pid: c.controller, turn: g.turn?.number, more: -2 }; }
    return got.length ? `${g.playerName(c.controller)} may play ${got.length} card${got.length > 1 ? 's' : ''} exiled with ${c.name} this turn; spells cost {2} less` : 'no cards exiled with it';
  },
  // Lightning, Security Sergeant: "You may play that card for as long as you control Lightning."
  whileYours(g, c) { const o = g.objects.get(zoneList(g, 'library', c.controller)[0]), x = o && exile(g, o); if (!x) return null; x.playableBy = { pid: c.controller, turn: g.turn?.number, whileExiled: true, whileSource: c.source, whileYours: true }; return `exiled ${g.cardName(x)}`; },
});
export { later, isA, enters, toBottom, said };
