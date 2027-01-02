// What one receiver is sent: stateFor(pid) and the event filter. This is the only place game state
// leaves the server, so it is where hidden information is stripped: other players' hands, every
// library's order and contents, face-down identities, seat tokens, and other players' peeks.
import { clockView } from './clock.js';
import { matchView } from './match.js';
import { undoView } from './undo.js';
import { canSee, handOpenTo, isHiddenZone, zoneList, creatureTypesOf, cloneOptions } from './zones.js';
import { modeCount } from './sandbox.js';
import { isAway, stopsOf, toDiscard } from './turns.js';
import { creatureCardsIn, castFaces, castableFor, manaSources, landsElsewhereFor, paymentFor } from './mana.js';
import { landsAllowed, cantLose } from './statics.js';
import { canBlockMore, combatWaitingOn, legalBlocks, blockReasons, cantAttack, combatRules, attackTax, blockCostFor, goadersOf, defenderAttackable, keptFrom } from './combat.js';
import { responsesFor, castTargetsFor, scriptFor, modesFor, fusedScript, targetedParts } from './effects.js';
import { abilitiesFor } from './triggers.js';
import { characteristics, allStatics, scriptOf, isCreature, withStaticsMemo, withCharacteristicsMemo, ringBearerOf, copyOf, explainEffects } from './layers.js';
import { legalTargets, targetCount } from './targets.js';
import { withSlots } from './target-slots.js';
import { sacOk } from './effects-widen6.js';
import { fullOf } from './effects-widen7.js';
import { alsoSees, driverOf, seatOf } from './effects-widen10.js';
import { matches } from './targets-filter.js';
import { revealable } from './effects-precon.js';
import { DUNGEONS, dungeonCard } from './dungeons.js';
import { scriptStatus, scriptInfo } from '../cards/status.js';
import { KEYWORD_LINE, MANA_LINE, stripReminder } from '../cards/drafter.js';

// The card data a client needs to draw a frame (legality and set lists stay on the server).
// How a printing is framed (server/scryfall/prints.js cachedPrintStyle), set by the server at start.
let printStyle = null;
export const setPrintStyle = (fn) => { printStyle = fn; };

export function compactCard(c) {
  if (!c) return null;
  const { legal, restricted, printed, ...rest } = c;
  return { ...rest, ...(printed && { text: printed }), status: scriptStatus(c), scripting: scriptInfo(c) }; // how much the engine runs: the frame's F / P / M badge
}

// Merge the private halves of an event addressed to this receiver; drop the bookkeeping.
export function eventFor(ev, pid) {
  const { _priv, ...out } = ev;
  if (_priv && pid) for (const part of _priv) if (part.to.includes(pid)) Object.assign(out, part.fields);
  return out;
}

// The events after sinceSeq (at most the last `limit`), as this receiver may see them.
export function eventsFor(game, pid, sinceSeq = 0, limit = Infinity) {
  const evs = game.events;
  let i = evs.length;
  while (i > 0 && evs[i - 1].seq > sinceSeq && evs.length - i < limit) i--;
  const other = alsoSees(game, pid); // the player whose turn they control: what that player sees from its start on
  return evs.slice(i).map((e) => (other && e.seq > game.driver.seq ? eventFor({ ...eventFor(e, other), _priv: e._priv }, pid) : eventFor(e, pid))).filter((e) => e.text || e.type !== 'info'); // a line meant for someone else alone ("always yes")
}

// State-based losses the table may want to act on (the sandbox only suggests them), most urgent first.
export const LOSS_TEXT = { life: 'is at 0 or less life', poison: 'has 10 or more poison counters', commanderDamage: 'has taken 21 or more combat damage from one commander', emptyLibrary: 'tried to draw from an empty library' };
export function lossReasons(game, p) {
  if (p.lost || game.phase !== 'playing') return [];
  const out = [];
  if (p.life <= 0) out.push('life');
  if (p.poison >= 10) out.push('poison');
  const lethal = game.mode?.commanderDamage;
  if (lethal && Object.values(p.commanderDamage || {}).some((n) => n >= lethal)) out.push('commanderDamage');
  if (p.drewFromEmpty) out.push('emptyLibrary');
  return out.length && cantLose(game, p) ? [] : out;
}

function tokenStatus(t) {
  if (t.script) return 'full';
  return String(t.text || '').split('\n').map((l) => l.trim()).filter(Boolean).every((l) => KEYWORD_LINE(l) || MANA_LINE(l) || !stripReminder(l)) ? 'full' : 'manual';
}
function clientObj(game, o, pid, seen = canSee(game, o, pid)) {
  const { revealUntil, resolving, ...rest } = o;
  const out = { ...rest, revealed: revealUntil > Date.now() };
  if (!seen) Object.assign(out, { card: null, token: o.token && null, face: 0, isCommander: false, commanderId: null });
  // a token's badge: full when it has a script or only keywords and mana abilities (a vanilla 1/1 Soldier)
  else if (o.token && !o.token.spellCopy) out.token = { ...o.token, status: tokenStatus(o.token) };
  // What it is right now, after counters, pumps, anthems and granted keywords (layers.js).
  if (o.zone === 'battlefield' && seen) {
    const c = characteristics(game, o);
    out.live = { power: c.power, toughness: c.toughness, keywords: [...c.keywords], type: c.type, creature: !!c.creature }; // type: a planeswalker that became a Dragon
    if (c.creature && o.controller === pid && game.combat && cantAttack(game, o)) out.live.attackBlocked = true; // a rule the bot can't read from keywords (Gadrak's "can't attack unless")
    // "can't attack unless defending player controls an Island": the players it may attack, when that isn't everyone
    // "This creature can't attack its owner." (Elrond of the White Council's vote): everyone else
    else if (c.creature && o.controller === pid && game.combat && o.cantAttackOwner && o.owner !== pid) out.live.attackOnly = game.players.filter((p) => !p.lost && p.id !== pid && p.id !== o.owner).map((p) => p.id);
    else if (c.creature && o.controller === pid && game.combat && (o.cantAttackPlayers?.turn === game.turn?.number || keptFrom(game, o).length || fullOf(game, o).length)) out.live.attackOnly = game.players.filter((p) => !p.lost && p.id !== pid && !cantAttack(game, o, p.id)).map((p) => p.id); // Chaos Dragon, Promise of Loyalty
    else if (c.creature && o.controller === pid && game.combat && defenderAttackable(game, o) && c.keywords?.includes?.('defender')) out.live.attackOnly = defenderAttackable(game, o); // Weathered Sentinels
    else if (c.creature && o.controller === pid && game.combat && scriptOf(game, o)?.attackUnlessDefender) out.live.attackOnly = game.players.filter((p) => !p.lost && p.id !== pid && !cantAttack(game, o, p.id)).map((p) => p.id);
    if (o.blocking && o.controller === pid && game.turn?.step === 'blockers' && canBlockMore(game, o)) out.live.blockMore = true; // Brave the Sands
    const fx = explainEffects(game, o); // what is changing it, and why (shown on the card and in its preview)
    if (fx.length) out.effects = fx;
    if (c.goaders || o.goadLinks || o.goadedForever) { const by = goadersOf(game, o); if (by.length) out.goadedBy = by; } // goaded by an Aura, or by Kang, too
    // a Clone shows the card it copies (the frame), and remembers what it really is
    const cp = copyOf(o);
    if (cp?.card) Object.assign(out, { card: cp.card, face: cp.face || 0, cloneOf: o.card, live: { ...out.live, name: c.name, type: c.type } });
    else if (cp?.token) Object.assign(out, { card: null, token: cp.token, live: { ...out.live, name: c.name, type: c.type } }); // a copy of a token
  }
  if (resolving) out.resolving = true;
  const art = seen && out.card && game.playerById(o.owner)?.art?.[out.card];
  if (art) { // the owner's chosen printing, and its frame when that isn't the normal one (borderless, full art…)
    out.art = art;
    const style = printStyle?.(out.card, art);
    if (style && style !== 'normal') out.artStyle = style;
  }
  return out;
}

// My castable cards, with what each face would target and any additional cost to choose.
function castInfo(game, me) {
  const out = castableFor(game, me);
  const warded = allStatics(game).some((s) => (s.taxTargeting || s.taxTargetingSelf) && s.controller !== me);
  for (const [uid, faces] of Object.entries(out)) {
    const o = game.objects.get(uid);
    for (const f of faces) {
      if (f.land) continue;
      const t = castTargetsFor(game, o, f.face, me);
      if (t) f.targets = t;
      if (f.alts?.some((x) => x.alt === 'bestow')) f.bestow = castTargetsFor(game, { ...o, bestowed: true }, f.face, me); // what it could enchant
      if (f.kicker && scriptFor(game, o, f.face)?.kickedSpell) f.kickedTargets = castTargetsFor(game, { ...o, kicked: 1 }, f.face, me); // Wear Down with its gift promised
      if (f.alts?.some((x) => x.alt === 'cleave')) f.cleave = castTargetsFor(game, { ...o, cleaved: true }, f.face, me); // Wash Away: any spell
      if (f.alts?.some((x) => x.alt === 'mutate')) f.mutate = castTargetsFor(game, { ...o, mutating: true }, f.face, me); // what it could go onto
      const modes = modesFor(game, o, f.face, me);
      if (modes) { const [least, most] = modeCount(game, scriptFor(game, o, f.face), me); f.modes = modes; f.choose = most; f.chooseMin = least; const sc = scriptFor(game, o, f.face); if (sc?.repeatModes) f.repeatModes = true; if (sc?.pawprints) f.pawprints = sc.pawprints; if (sc?.kickedChooseAny) f.kickedChooseAny = sc.modes.length; if (sc?.entwine) f.entwine = true; }
      const p0 = game.playerById(me), base = f.free ? '' : castFaces(game.card(o.card))[f.face]?.cost || '';
      if (modes?.some((m) => m.cost)) { // spree and tiered: only the modes that can be paid for
        for (const m of modes) if (m.ok && !paymentFor(game, p0, o, { face: f.face, cost: `${base}${m.cost || ''}` }).payment) { m.ok = false; m.why = `not enough mana (+${m.cost})`; }
        if (!modes.some((m) => m.ok)) f.ok = false;
      }
      const lom = scriptFor(game, o, f.face)?.additional?.lifeOrMana;
      if (lom) { // "pay 5 life or pay {2}"
        f.lifeOrMana = { ...lom, manaOk: !!paymentFor(game, p0, o, { face: f.face, cost: `${base}${lom.mana}` }).payment, lifeOk: p0.life >= lom.life };
        if (!f.lifeOrMana.manaOk && !f.lifeOrMana.lifeOk) f.ok = false;
      }
      // the targets that make it cost more than I can pay ("spells that target this creature cost {2} more"), and those that don't earn
      // the discount I need ("costs {2} less to cast if it targets a green permanent", Out of the Way): the bot leaves them alone
      const lessFor = scriptFor(game, o, f.face)?.costLessTarget && !(t?.max > 1); // of two targets, either may earn it
      if ((warded || lessFor) && f.ok) {
        const p = game.playerById(me), aimed = [t, ...(modes || []).map((m) => m.targets)].flatMap((x) => x?.legal || []);
        const dear = [...new Set(aimed)].filter((u) => ['battlefield', lessFor && 'stack'].includes(game.objects.get(u)?.zone) && !paymentFor(game, p, o, { face: f.face, targets: [u] }).payment);
        if (dear.length) f.dear = dear;
      }
      // Escalate: its cost, and what could pay it (creatures to tap, cards to discard)
      const esc = modes && scriptFor(game, o, f.face)?.escalate;
      if (esc) f.escalate = { ...esc, ...(esc.tap && { creatures: game.zones.battlefield.filter((u) => { const c = game.objects.get(u); return c.controller === me && !c.tapped && isCreature(game, c); }) }), ...(esc.discard && { hand: zoneList(game, 'hand', me).filter((u) => u !== uid) }) };
      const add = scriptFor(game, o, f.face)?.additional;
      if (add?.discard || add?.discardOrLife || add?.discardOrMana) f.discard = zoneList(game, 'hand', me).filter((u) => u !== uid);
      if (Number(add?.discard) > 1) { f.discardN = add.discard; if (f.discard.length < f.discardN) f.ok = false; } // "discard two cards" (Cathartic Reunion)
      // fuse: what each half would target, the left one's first
      if (f.face === 0 && f.alts?.some((a) => a.alt === 'fuse')) { const both = fusedScript(game.card(o.card)); if (!both) f.alts = f.alts.filter((a) => a.alt !== 'fuse'); else f.fuse = targetedParts(both).map((part) => { const [min, max] = targetCount(part); return { legal: legalTargets(game, { ...o, controller: me }, part, me), min, max, ...withSlots(game, { ...o, controller: me }, part, me) }; }); }
      if (add?.discardOrMana) f.orMana = add.discardOrMana; // "discard a card or pay {5}"
      if (add?.discardOrLife) f.orLife = add.discardOrLife; // "discard a card or pay 3 life"
      // Retrace (from the graveyard): a land card to discard
      if (o.zone === 'graveyard' && f.alts?.some((a) => a.discardAny)) f.discard = [...zoneList(game, 'hand', me)]; // jump-start
      if (o.zone === 'graveyard' && f.alts?.some((a) => a.discardLand)) f.discard = zoneList(game, 'hand', me).filter((u) => /\bLand\b/.test(game.card(game.objects.get(u)?.card)?.type || ''));
      if (add?.sacrificeOrDiscard) { // "sacrifice an artifact or discard a card" (Demand Answers)
        f.sacOrDiscard = [...game.zones.battlefield.filter((u) => sacOk(game, add.sacrificeOrDiscard, game.objects.get(u), { controller: me, source: uid })), ...zoneList(game, 'hand', me).filter((u) => u !== uid)];
        if (!f.sacOrDiscard.length) f.ok = false;
      }
      if (add?.sacrificeX) f.sacrificeX = game.zones.battlefield.filter((u) => sacOk(game, add.sacrificeX, game.objects.get(u), { controller: me, source: uid })); // "sacrifice X creatures"
      if (add?.sacrificeMay) f.sacrificeMay = game.zones.battlefield.filter((u) => sacOk(game, add.sacrificeMay, game.objects.get(u), { controller: me, source: uid })); // "you may sacrifice": optional
      if (add?.sacrificeOrMana) { f.sacrificeMay = game.zones.battlefield.filter((u) => sacOk(game, add.sacrificeOrMana.filter, game.objects.get(u), { controller: me, source: uid })); f.orMana = add.sacrificeOrMana.mana;
        f.orManaOk = !!f.ok && !!paymentFor(game, game.playerById(me), o, { face: f.face, cost: `${f.free ? '' : castFaces(game.card(o.card))[f.face]?.cost || ''}${f.orMana}` }).payment; // whether the mana way can be paid
        if (!f.sacrificeMay.length && !f.orManaOk && !f.alts?.some((x) => x.ok)) f.ok = false;
      }
      if (add?.reveal) {
        f.reveal = revealable(game, me, add.reveal, uid);
        if (add.reveal.orMana) { // "reveal an Elf card from your hand or pay {3}"
          f.orMana = add.reveal.orMana;
          f.orManaOk = !!f.ok && !!paymentFor(game, game.playerById(me), o, { face: f.face, cost: `${f.free ? '' : castFaces(game.card(o.card))[f.face]?.cost || ''}${f.orMana}` }).payment;
          if (!f.reveal.length && !f.orManaOk) f.ok = false;
        } else if (!f.reveal.length) f.ok = false;
      }
      if (add?.exileCreatureCard) { f.exileCard = creatureCardsIn(game, me, uid); if (!f.exileCard.length) f.ok = false; }
      if (add?.discardRandom && !zoneList(game, 'hand', me).some((u) => u !== uid)) f.ok = false;
      if (add?.sacrifice) f.sacrifice = game.zones.battlefield.filter((u) => sacOk(game, add.sacrifice, game.objects.get(u), { controller: me, source: uid }));
      // "You may have this creature enter as a copy of …": what it could copy right now
      const clone = scriptFor(game, o, f.face)?.clone;
      if (clone) f.clone = cloneOptions(game, me, o)(clone);
    }
  }
  return out;
}

// The open choice: all of it for the one choosing, only who and what for everyone else.
function choiceView(game, me) {
  const list = game.choices || [];
  const mine = list.find((c) => c.pid === me);
  if (mine) { const { resume, ...rest } = mine; return { ...rest, mine: true }; }
  const c = list[0];
  return c ? { id: c.id, pid: c.pid, kind: c.kind, prompt: c.prompt, mine: false } : null;
}

function playerView(game, p) {
  const z = game.zones.byPlayer[p.id];
  const exile = game.zones.exile.reduce((n, uid) => n + (game.objects.get(uid)?.owner === p.id ? 1 : 0), 0);
  // emblems: card is the source's card (its art on the emblem); lasts marks an effect shown with the emblems
  return {
    id: p.id, name: p.name, bot: p.bot, ...(p.bot && { botLevel: p.botLevel || 'medium', botStyle: p.botStyle || 'balanced' }), account: p.account, connected: p.connected,
    deck: p.deck, deckName: p.deckName, ready: p.ready, ...(p.unapproved && { unapproved: true }), ...(p.allowUnapproved && { allowUnapproved: true }), sleeve: p.sleeve || null, ...(p.playmat && { playmat: p.playmat }),
    life: p.life, poison: p.poison, commanderDamage: p.commanderDamage, counters: p.counters, ...(p.speed && { speed: p.speed }),
    manaPool: p.manaPool, manaOnly: p.manaOnly || [], landsPlayed: p.landsPlayed, emblems: (p.emblems || []).map((e) => ({ from: e.from, text: e.text, ...(e.src && { card: e.src }), ...(e.untilYourTurn ? { lasts: 'untilYourTurn' } : e.untilEot ? { lasts: 'eot' } : null), ...(e.ring && { ring: true }) })), lure: p.lure || null, ring: p.ring ? { level: p.ring.level, times: p.ring.times, bearer: ringBearerOf(game, p.id) } : null,
    dungeon: p.dungeon ? { name: p.dungeon.name, card: dungeonCard(game, p.dungeon.name), room: p.dungeon.room, rooms: DUNGEONS[p.dungeon.name]?.map((r) => ({ name: r.name, text: r.text, leads: r.leads })) || [] } : null, dungeonsDone: p.dungeonsDone || [], landsAllowed: game.phase === 'playing' ? landsAllowed(game, p.id) : 1, commanderCasts: p.commanderCasts, commanderTax: p.commanderTax || null,
    mulligans: p.mulligans, kept: p.kept, toBottom: p.toBottom, lost: !!p.lost, conceded: !!p.conceded,
    lossReason: p.lossReason || null, lossHint: lossReasons(game, p)[0] || null, away: isAway(p) /* gone long enough that the others may 'eliminate' them */,
    counts: z ? { library: z.library.length, hand: z.hand.length, graveyard: z.graveyard.length, exile, command: z.command.length } : null,
  };
}

// The response window on the top of the stack. `endsIn` is relative (clocks differ between machines).
function priorityView(game, me) {
  const pr = game.priority;
  if (!pr) return null;
  return {
    uid: pr.uid, step: pr.step || null, players: [...pr.players], passed: [...pr.passed], holding: [...pr.holding],
    endsIn: Math.max(0, pr.endsAt - Date.now()), length: (game.options.responseWindow || 4) * 1000,
    mine: !!me && pr.players.includes(me) && !pr.passed.includes(me),
  };
}

function attackCostOf(game, me) {
  if (game.turn?.active !== me || game.turn.step !== 'attackers' || !game.combat || game.combat.declared) return {};
  const { tax, pips, pay } = attackTax(game, game.playerById(me));
  return tax || pips ? { attackCost: { n: tax, ...(pips && { pips }), ok: !!pay } } : {}; // pips: "{W/P}" (Norn's Annex)
}
export function stateFor(game, pid, opts = {}) { return withStaticsMemo(game, () => withCharacteristicsMemo(game, () => readState(game, pid, opts))); }
function readState(game, pid, { spectator = false } = {}) {
  const me = spectator ? null : seatOf(game, pid), self = game.playerById(spectator ? null : pid); // the seat they sit in: another's, in a turn they control
  const also = spectator ? null : me === pid ? alsoSees(game, pid) : pid, sees = (o) => canSee(game, o, me) || (!!also && canSee(game, o, also));
  const objects = {};
  const cards = {};
  const addCard = (ref) => { if (ref && !cards[ref]) cards[ref] = game.compactCardByRef(ref); };
  for (const o of game.objects.values()) {
    // Cards in view are always sent (face-down ones without identity); hidden-zone cards only if you may see them.
    if (isHiddenZone(o.zone) && !sees(o)) continue;
    const c = clientObj(game, o, me, sees(o));
    objects[o.uid] = c;
    addCard(c.card); addCard(c.cloneOf);
  }
  for (const p of game.players) if (p.dungeon) addCard(dungeonCard(game, p.dungeon.name)); // shown on their battlefield
  const visible = (uids) => uids.filter((u) => objects[u]);
  const byPlayer = {};
  for (const p of game.players) {
    const z = game.zones.byPlayer[p.id];
    if (!z) continue;
    byPlayer[p.id] = {
      hand: p.id === me || p.id === also || handOpenTo(game, p.id, me) ? [...z.hand] : null,
      graveyard: [...z.graveyard], command: [...z.command],
      libraryTop: visible(z.library),
    };
  }
  const log = eventsFor(game, spectator ? null : pid, 0, 100);
  for (const e of log) { addCard(e.card); for (const r of e.cards || []) addCard(r); }
  // what my open choice offers (a library search): its cards, so the choice can show them
  for (const o of (game.choices || []).find((c) => c.pid === me)?.options || []) addCard(o.card);
  const mine = game.playerById(me);
  let peek = null;
  if (mine?.peek) peek = { ...mine.peek, uids: mine.peek.uids.filter((u) => objects[u]) };
  // A loss to offer: yours first (the table asks you "Concede?"), else the first other player's.
  let suggestLoss = null;
  for (const p of game.options.sandbox === false ? [] : [mine, ...game.players].filter(Boolean)) { // sandbox off: it is automatic
    const [reason] = lossReasons(game, p);
    if (reason) { suggestLoss = { pid: p.id, reason, text: `${p.name} ${LOSS_TEXT[reason]}.` }; break; }
  }
  return {
    code: game.code, phase: game.phase, options: game.options, seats: game.seatCount?.() ?? null, mode: game.mode, host: game.hostId, practice: !!game.practice, ...(game.matched && { matched: true }), ...(game.playtest && { playtest: true }), lesson: game.lesson || null, tutorial: !!game.tutorial,
    you: me, spectator, match: matchView(game, me), undo: undoView(game, me),
    ...(driverOf(game) && { driver: { pid: game.driver.pid, by: game.driver.by, mine: !!self && game.driver.by === self.id } }), // whose turn someone else controls
    turn: game.turn, day: game.day || null, combat: combatView(game), priority: priorityView(game, me), clock: clockView(game), firstPlayer: game.firstPlayer, winner: game.winner, results: game.results,
    players: game.players.map((p) => playerView(game, p)), monarch: game.monarch || null, initiative: game.initiative || null,
    objects,
    zones: { battlefield: [...game.zones.battlefield], stack: [...game.zones.stack], exile: [...game.zones.exile], byPlayer },
    cards,
    log,
    chat: game.chat.slice(-50),
    peek,
    suggestLoss,
    stops: self ? { ...stopsOf(self), passing: !!self.passUntil, ...(self.askOrder && { order: true }), ...(self.askMay && { may: true }) } : null, // my phase stops (turns.js), and whether I'm passing until my turn
    discard: toDiscard(game), // cards the active player must discard at cleanup (hand size 7)
    choosing: game.phase === 'mulligan' ? game.choosing || null : null, // whoever won the coin flip, while they choose to play or draw
    alwaysYes: mine?.alwaysYes || [], // mine only
    choice: game.phase === 'playing' ? choiceView(game, me) : null, // someone choosing a target, a card…
    // Mine only: what I can cast now, and what each of my untapped mana sources makes.
    mana: mine && game.phase === 'playing' ? {
      castable: castInfo(game, me),
      abilities: abilitiesFor(game, me), // my permanents' activated abilities (not mana ones)
      sources: Object.fromEntries(manaSources(game, me).map((s) => [s.uid, { units: s.units, creature: s.creature }])),
      // What I could respond with right now (the Counter button); never sent to anyone else.
      responses: responsesFor(game, me),
      // Lands in my graveyard or on top of my library that a static lets me play.
      landsElsewhere: landsElsewhereFor(game, me),
      // The creature types my cards have most, for "choose a creature type"
      creatureTypes: creatureTypesOf(game, me).slice(0, 12),
      // Defending: which attackers each of my creatures may block (flying, fear, intimidate…)
      blocks: legalBlocks(game, me),
      blockWhy: blockReasons(game, me), // and why the others can't (combat.js)
      ...(game.combat?.declared && game.turn?.step === 'blockers' && game.combat.defenders?.includes(me) && ((c) => c && { blockCost: c })(blockCostFor(game, game.playerById(me)))), // Archangel of Tithes: what each blocker costs, and how many can be paid for
      ...attackCostOf(game, me), // Propaganda: what the chosen attackers cost, and whether it can be paid
      combatRules: combatRules(game, me), // lure, must be blocked, can't attack or block alone (combat.js)
    } : null,
  };
}

// The combat as everyone sees it (nothing in it is hidden), plus who is still choosing blockers.
function combatView(game) {
  const c = game.combat;
  if (!c) return null;
  const waiting = c.declared ? combatWaitingOn(game) : [];
  return { ...c, waiting };
}
