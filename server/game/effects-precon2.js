// What the cards of the Planar Portal, Deep Clue Sea and Draconic Domination precons need (23 Dec 2026): cards played from
// exile (a shared pile, someone else's cards, only while a permanent stays), "investigate" as an event, sacrificing X of
// something, gravestorm, eminence, and the one-off effects of their legends.
// The hand-written scripts are in cards/scripts-precon2.js.
import { EFFECTS, who, objOf, searchBlocked } from './effects.js';
import { moveObject, zoneList, shuffleLibrary, drawCards, becomeCopy, searcherOf, foundMove } from './zones.js';
import { payLife } from './mana.js';
import { characteristics, scriptOf } from './layers.js';
import { staticsOf } from './statics.js';
import { record, ask, untapOne } from './triggers.js';
import { matches, manaValueOf } from './targets-filter.js';
import { putCounters } from './counters.js';
import { tokenSpec } from '../cards/tokens.js';
import { shuffle, rand } from './util.js';

const picks = (ctx) => [...new Set([].concat(ctx.answer ?? []))];
const opt = (game, u, more = '') => ({ value: u, label: `${game.cardName(game.objects.get(u))}${more}`, card: game.objects.get(u).card });
const list = (names) => names.join(', ').replace(/, ([^,]+)$/, ' and $1');
const field = (game) => game.zones.battlefield.map((u) => game.objects.get(u));
const printed = (game, o) => game.card(o.card)?.type || o.token?.types || '';
const isIt = (game, o, w) => new RegExp(`\\b(?:${w})\\b`).test(characteristics(game, o).type || '');
const state = (game, ctx) => game.objects.get(ctx.stackUid)?.resolving || (ctx.resolving ||= {});
const wait = (pid, prompt, options, min, max, more = {}) => ({ wait: { pid, kind: 'resolve', private: false, prompt, options, min, max, ...more } });
const said = (parts) => parts.filter(Boolean).join('; ') || null;
const living = (game) => game.players.filter((p) => !p.lost);
const turnNo = (game) => game.turn?.number ?? 0;
// living players in turn order, starting with `pid`
const seats = (game, pid) => { const l = living(game), i = Math.max(0, l.findIndex((p) => p.id === pid)); return [...l.slice(i), ...l.slice(0, i)]; };
const exileCard = (game, u, more = {}) => moveObject(game, game.objects.get(u), 'exile', { by: null, quiet: true, ...more }).obj;
const bottom = (game, uids) => { for (const u of shuffle([...uids])) { const o = game.objects.get(u); if (o && !(o.zone === 'library')) moveObject(game, o, 'library', { index: -1, by: null, quiet: true }); else if (o) { const lib = zoneList(game, 'library', o.owner); lib.splice(lib.indexOf(u), 1); lib.push(u); } } };
const COLORS = [['W', 'White'], ['U', 'Blue'], ['B', 'Black'], ['R', 'Red'], ['G', 'Green']];
const colorOptions = COLORS.map(([value, label]) => ({ value, label }));

// Counts countOf hands here as 'ability:<name>'
export function precon2Count(game, name, ctx) {
  if (name === 'goadedYours') return field(game).filter((o) => o.controller === ctx.controller && isIt(game, o, 'Creature') && matches(game, 'creature.goaded', o, {})).length;
  // "equipped creature gets +2/+0" on each Clue you control (Armed with Proof): the Clues of the static's controller on this creature
  if (name === 'yourCluesOnIt') return ctx.subject ? field(game).filter((x) => x.attachedTo === ctx.subject && x.controller === ctx.controller && /\bClue\b/.test(printed(game, x))).length : 0;
  return undefined;
}
// Conditions ({ ability: { … } })
export function precon2If(game, c, ctx) {
  const me = ctx.controller;
  if (c.yourCommander) return field(game).some((o) => o.isCommander && o.controller === me && o.owner === me); // Lieutenant
  if (c.xAtLeast != null) return (game.objects.get(ctx.stackUid)?.x || 0) >= c.xAtLeast;
  if (c.xUnder != null) return (game.objects.get(ctx.stackUid)?.x || 0) < c.xUnder;
  if (c.eventFrom) return ctx.event?.from === c.eventFrom;
  if (c.selfAttacked) return !!game.objects.get(ctx.source)?.temp?.attacked;
  if (c.otherCreatures) return field(game).filter((o) => o.uid !== ctx.source && isIt(game, o, 'Creature')).length >= c.otherCreatures;
  if (c.attackedYouLastTurn) return (game.turn?.attackedLast?.[ctx.event?.player] || []).includes(me); // O-Kagachi
  if (c.dragonShown) return !!game.objects.get(ctx.source)?.dragonShown;
  return undefined;
}
// Filter words; null when it isn't one of these
export function precon2Word(game, q, o, ctx) {
  // "that player controls": the player the event names, or who aimed the spell or ability at it
  if (q === 'eventPlayers') return o.controller === (ctx.event?.player ?? ctx.event?.by);
  return null;
}
const REBUKE = { on: 'rebuke', text: 'When this permanent deals damage to the player who cast Hellish Rebuke, sacrifice this permanent. You lose 2 life.', do: [{ sacrifice: true }, { loseLife: 2, to: 'you' }] };
const inYourYard = (ev) => ev.type === 'move' && ev.to === 'graveyard' && !ev.token && !!ev.newUid;
// More events a trigger can watch
export function precon2Triggers(game, ev, { each, out, add, field: board, triggersOf }) {
  if (ev.type === 'playedFromExile') {
    each('playedFromExile', (x) => x.controller === ev.pid); // Prosper
    each('sharedPlayed', (x) => x.uid === ev.shared); // Share the Spoils
  }
  if (ev.type === 'playerLost') each('opponentLoses', (x) => x.controller !== ev.pid);
  // "Whenever a creature card is put into an opponent's graveyard from anywhere": the event's uid is the card there
  if (inYourYard(ev) && /\bCreature\b/.test(game.card(ev.card)?.type || '')) {
    const owner = ev.owner ?? ev.controller;
    for (const x of board) if (x.controller !== owner) for (const t of triggersOf(game, x)) if (t.on === 'creatureCardToOppYard') add(x.uid, x.card, x.controller, t, { ...ev, uid: ev.newUid });
  }
  // "Whenever you attack a player" (once for each), "Whenever an opponent attacks another one of your opponents"
  if (ev.type === 'attackers' && ev.uids?.length) {
    const hit = new Set(ev.uids.map((u) => game.objects.get(u)).filter((o) => o && !o.attackPerm && o.attacking).map((o) => o.attacking));
    for (const x of board) for (const t of triggersOf(game, x)) for (const pid of hit) {
      if (t.on === 'youAttackPlayer' && x.controller === ev.controller) add(x.uid, x.card, x.controller, t, { ...ev, player: pid });
      if (t.on === 'opponentAttacksOpponent' && x.controller !== ev.controller && x.controller !== pid) add(x.uid, x.card, x.controller, t, { ...ev, player: ev.controller, extra: { victim: pid } });
    }
  }
  if (ev.type === 'cardDrawn') each('youDrawNth', (x, t) => x.controller === ev.pid && ev.nth === t.nth);
  // "Whenever you investigate for the first time each turn": the turn's first Clue made
  if (ev.type === 'move' && ev.from == null && ev.to === 'battlefield' && ev.token && game.turn && game.objects.get(ev.newUid)?.token?.name === 'Clue' && !(game.turn.investigated ||= {})[ev.controller]) {
    game.turn.investigated[ev.controller] = true;
    each('firstInvestigate', (x) => x.controller === ev.controller);
  }
  if ((ev.type === 'creatureHits' || ev.type === 'permanentHits') && ev.player) {
    const o = game.objects.get(ev.uid);
    for (const pid of o?.zone === 'battlefield' ? o.temp?.rebuke || [] : []) if (pid === ev.player) out.push({ source: o.uid, card: o.card, controller: o.controller, def: REBUKE, event: ev });
  }
}

// ---------- cards in exile ----------
// Share the Spoils: "During each player's turn, that player may play a land or cast a spell from among cards exiled with this": one each turn
export function sharedOpen(game, pb, pid) {
  const src = game.objects.get(pb.shared);
  return src?.zone === 'battlefield' && game.turn?.active === pid && src.sharedTurn !== game.turn.number;
}
// A card was played from exile (sandbox.js, a land or a spell). was: how it lay there.
export function notePlayedFromExile(game, pid, o, was) {
  const src = was.playableBy?.shared && game.objects.get(was.playableBy.shared);
  if (src) src.sharedTurn = game.turn?.number;
  record(game, { type: 'playedFromExile', pid, player: pid, uid: o.uid, shared: src ? src.uid : null });
}
// Eminence: cost reductions that work from the command zone too ("As long as The Ur-Dragon is in the command zone or on the
// battlefield, other Dragon spells you cast cost {1} less to cast"): a script's `eminence`, read as statics by mana.js reduced
export function eminenceOf(game, pid, spell) {
  const out = [];
  for (const u of [...zoneList(game, 'command', pid), ...game.zones.battlefield]) {
    const x = game.objects.get(u);
    if (!x || u === spell.uid || (x.zone === 'battlefield' ? x.controller !== pid : x.owner !== pid)) continue;
    for (const s of scriptOf(game, x)?.eminence || []) out.push({ ...s, source: u, controller: pid });
  }
  return out;
}
// What "Sacrifice X Treasures" may take: tapped ones first
export const xFodderOf = (game, pid, o, def) => field(game).filter((x) => matches(game, def.sacrificeXCost, x, { controller: pid, source: o.uid })).sort((a, b) => (a.uid === o.uid) - (b.uid === o.uid) || (b.token ? 1 : 0) - (a.token ? 1 : 0) || (b.tapped ? 1 : 0) - (a.tapped ? 1 : 0)).map((x) => x.uid); // tokens first, the source itself last (Chatterfang)

// Orator of Ojutai: "you may reveal a Dragon card from your hand" as it's cast. Asked only when it matters: a Dragon already
// controlled does the same, and the spell remembers either (dragonShown).
export function askReveal(game, p, spell) {
  if (field(game).some((o) => o.controller === p.id && isIt(game, o, 'Dragon'))) { spell.dragonShown = true; return; }
  const can = zoneList(game, 'hand', p.id).filter((u) => /\bDragon\b/.test(printed(game, game.objects.get(u))));
  if (can.length) ask(game, { pid: p.id, kind: 'mayReveal', source: spell.uid, private: true, prompt: `${game.cardName(spell)}: reveal a Dragon card from your hand?`, options: can.map((u) => opt(game, u)), min: 0, max: 1, resume: { uid: spell.uid } });
}
export function mayRevealed(game, p, c, values) {
  const spell = game.objects.get(c.resume.uid), o = game.objects.get(values[0]);
  if (!spell || o?.zone !== 'hand' || o.owner !== p.id) return;
  spell.dragonShown = true;
  game.emit('reveal', { pid: p.id, text: `${p.name} revealed ${game.cardName(o)} to cast ${game.cardName(spell)}.` }, { by: p.id });
}

// Esix, Fractal Bloom: "The first time you would create one or more tokens during each of your turns, you may instead choose a
// creature other than Esix and create that many tokens that are copies of that creature." Asked by the effect runners just before a
// token effect of a resolving spell or ability; null lets that effect go on as written.
export function tokenSwap(game, ctx, kind, eff) {
  if (kind !== 'createToken' && kind !== 'copyToken') return null;
  const me = ctx.controller, r = game.objects.get(ctx.stackUid)?.resolving;
  if (!r || game.turn?.active !== me || r.tokensAsked === 'done' || game.turn.tokensMade?.[me] || (kind === 'createToken' && eff.to && eff.to !== 'you')) return null;
  const by = staticsOf(game, me).find((s) => s.firstTokensCopy);
  if (!by) return null;
  const n = kind === 'copyToken' ? Number(eff.copyToken) || 1 : tokenSpec(eff.createToken).n ?? 1;
  const can = field(game).filter((o) => o.uid !== by.source && isIt(game, o, 'Creature')).map((o) => o.uid);
  if (!(n > 0) || !can.length) return null;
  if (r.tokensAsked !== 'asked') {
    r.tokensAsked = 'asked';
    return wait(me, `${game.cardName(game.objects.get(by.source))}: create ${n === 1 ? 'a copy' : `${n} copies`} of a creature instead? (or none, for the usual token${n === 1 ? '' : 's'})`, can.map((u) => opt(game, u)), 0, 1);
  }
  r.tokensAsked = 'done';
  const u = picks(ctx).find((x) => can.includes(x));
  return u ? EFFECTS.copyToken(game, { ...ctx, targets: [u], answer: null }, n, { to: 'target' }) : null;
}

// a function (not a constant) so effects.js can read it while the modules load each other
export function precon2Effects() { return {
  // ---- cards exiled to be played ----
  // Exile the targets; someone may cast them: { castableExile: { owner?, untilNext?, whileExiled?, anyMana?, exileAfter? } }
  castableExile(game, ctx, spec, eff) {
    const { owner, ...how } = spec, names = [];
    for (const t of who(game, ctx, eff.to || 'target')) {
      const o = objOf(game, t);
      if (!o || !['battlefield', 'graveyard'].includes(o.zone)) continue;
      const name = game.cardName(o), obj = exileCard(game, o.uid);
      if (obj && !obj.token) obj.playableBy = { pid: owner ? obj.owner : ctx.controller, turn: turnNo(game), castOnly: true, ...how };
      names.push(`${name}${obj && !obj.token ? ` (${game.playerName(owner ? obj.owner : ctx.controller)} may cast it${how.whileExiled ? ' while it stays exiled' : how.untilNext ? ' until the end of their next turn' : ' this turn'})` : ''}`);
    }
    return names.length ? `exiled ${list(names)}` : null;
  },
  // "Exile the top N cards of your library. … you may play those cards", free when the spell was cast from a graveyard (Ignite the Future)
  ignite(game, ctx, n) {
    const me = ctx.controller, free = game.objects.get(ctx.stackUid)?.castFrom === 'graveyard';
    const names = zoneList(game, 'library', me).slice(0, n).map((u) => { const o = exileCard(game, u); if (o) o.playableBy = { pid: me, turn: turnNo(game), untilNext: true, ...(free && { free: true, timed: true }) }; return o && game.cardName(o); }).filter(Boolean);
    return names.length ? `exiled ${list(names)}; ${game.playerName(me)} may play them until the end of their next turn${free ? ' without paying for them' : ''}` : null;
  },
  // "Exile the top N cards of (target opponent's / your) library. Choose one of them. Until the end of your next turn, you may play that card"
  exileTopsChooseOne(game, ctx, { n, theirs, anyMana }) {
    const st = state(game, ctx), me = ctx.controller, pid = theirs ? ctx.targets.find((t) => game.playerById(t)) : me;
    if (!pid) return null;
    if (!st.topsOut) {
      st.topsOut = zoneList(game, 'library', pid).slice(0, n).map((u) => exileCard(game, u)?.uid).filter(Boolean);
      if (st.topsOut.length) game.emit('reveal', { pid, text: `${game.playerName(pid)} exiled ${list(st.topsOut.map((u) => game.cardName(game.objects.get(u))))}.` }, { by: null, manual: false });
      if (st.topsOut.length > 1) return wait(me, `${ctx.name}: which one may you play until the end of your next turn?`, st.topsOut.map((u) => opt(game, u)), 1, 1);
    }
    const o = game.objects.get(picks(ctx).find((u) => st.topsOut.includes(u)) || st.topsOut[0]);
    delete st.topsOut;
    if (o?.zone !== 'exile') return null;
    o.playableBy = { pid: me, turn: turnNo(game), untilNext: true, ...(anyMana && { anyMana: true }) };
    return `${game.playerName(me)} may play ${game.cardName(o)} until the end of their next turn`;
  },
  // Fiend of the Shadows: "that player exiles a card from their hand. You may play that card for as long as it remains exiled."
  fiendTakes(game, ctx) {
    const pid = ctx.event?.player, hand = zoneList(game, 'hand', pid || '') || [];
    if (!pid || !hand.length) return null;
    if (hand.length > 1 && !ctx.answer) return wait(pid, `${ctx.name}: exile a card from your hand (${game.playerName(ctx.controller)} may play it)`, hand.map((u) => opt(game, u)), 1, 1, { private: true });
    const obj = exileCard(game, picks(ctx).find((u) => hand.includes(u)) || hand[0]);
    if (!obj) return null;
    obj.playableBy = { pid: ctx.controller, turn: turnNo(game), whileExiled: true };
    return `${game.playerName(pid)} exiled ${game.cardName(obj)}; ${game.playerName(ctx.controller)} may play it while it stays exiled`;
  },
  // Gonti: "look at the top four cards of target opponent's library, exile one of them face down, then put the rest on the bottom …"
  gontiLook(game, ctx, n) {
    const pid = ctx.targets.find((t) => game.playerById(t)), me = ctx.controller, top = zoneList(game, 'library', pid || '')?.slice(0, n) || [];
    if (!top.length) return null;
    if (!ctx.answer) return wait(me, `${ctx.name}: exile which card face down? You may cast it while it stays exiled`, top.map((u) => opt(game, u)), 1, 1, { private: true });
    const u = picks(ctx).find((x) => top.includes(x)) || top[0], obj = exileCard(game, u, { faceDown: true });
    if (obj) Object.assign(obj, { hiddenFromOwner: true, revealedTo: [me], playableBy: { pid: me, turn: turnNo(game), whileExiled: true, castOnly: true, anyMana: true } });
    bottom(game, top.filter((x) => x !== u));
    return `${game.playerName(me)} exiled one of the top ${top.length} cards of ${game.playerName(pid)}'s library face down and may cast it`;
  },
  // Intet: "exile the top card of your library face down … You may play that card without paying its mana cost for as long as Intet remains on the battlefield."
  intetDream(game, ctx) {
    const me = ctx.controller, u = zoneList(game, 'library', me)[0], obj = u && exileCard(game, u, { faceDown: true });
    if (!obj) return null;
    Object.assign(obj, { revealedTo: [me], exiledWith: ctx.source, playableBy: { pid: me, turn: turnNo(game), whileExiled: true, whileSource: ctx.source, free: true, timed: true } });
    return `${game.playerName(me)} exiled the top card of their library face down and may play it free while ${ctx.name} stays on the battlefield`;
  },
  // Izzet Chemister: "Cast any number of cards exiled with this creature without paying their mana costs." (free for the rest of the turn)
  freeExiledWith(game, ctx) {
    const os = (game.zones.exile || []).map((u) => game.objects.get(u)).filter((o) => o.exiledWith === ctx.source);
    for (const o of os) o.playableBy = { pid: ctx.controller, turn: turnNo(game), free: true, castOnly: true };
    return os.length ? `${game.playerName(ctx.controller)} may cast ${list(os.map((o) => game.cardName(o)))} free this turn` : 'nothing was exiled with it';
  },
  // Chaos Wand: exiled until an instant or sorcery; castable free this turn, and on the bottom at its end if it wasn't
  chaosWand(game, ctx) {
    const pid = ctx.targets.find((t) => game.playerById(t));
    if (!pid) return null;
    const missed = [];
    let hit = null;
    while (!hit && zoneList(game, 'library', pid).length) {
      const o = exileCard(game, zoneList(game, 'library', pid)[0]);
      if (!o) break;
      if (/\b(Instant|Sorcery)\b/.test(printed(game, o))) hit = o; else missed.push(o.uid);
    }
    bottom(game, missed);
    if (!hit) return `${game.playerName(pid)} had no instant or sorcery card in their library`;
    hit.playableBy = { pid: ctx.controller, turn: turnNo(game), free: true, castOnly: true };
    (game.delayed ||= []).push({ step: 'end', afterTurn: -1, controller: ctx.controller, card: null, do: [{ bottomUid: hit.uid }], text: `${ctx.name}: ${game.cardName(hit)} goes to the bottom of its owner's library if it wasn't cast` });
    return `${game.playerName(pid)} exiled ${missed.length + 1} card${missed.length ? 's' : ''}; ${game.playerName(ctx.controller)} may cast ${game.cardName(hit)} free this turn`;
  },
  bottomUid(game, ctx, u) {
    const o = game.objects.get(u);
    if (o?.zone !== 'exile') return null;
    const name = game.cardName(o);
    bottom(game, [u]);
    return `${name} went to the bottom of its owner's library`;
  },
  // Dead Man's Chest: "exile cards equal to its power from the top of its owner's library. You may cast spells from among those cards …"
  chestLoot(game, ctx) {
    const snap = ctx.event?.snap, n = snap ? Math.max(0, characteristics(game, snap).power || 0) : 0, owner = ctx.event?.owner ?? snap?.owner;
    const got = n && owner ? zoneList(game, 'library', owner).slice(0, n).map((u) => exileCard(game, u)).filter(Boolean) : [];
    for (const o of got) o.playableBy = { pid: ctx.controller, turn: turnNo(game), whileExiled: true, castOnly: true, anyMana: true };
    return got.length ? `exiled ${list(got.map((o) => game.cardName(o)))}; ${game.playerName(ctx.controller)} may cast them while they stay exiled` : 'nothing to exile';
  },
  // Theater of Horrors: the top card, playable on your turns in which an opponent lost life, while the Theater is there
  theaterExile(game, ctx) {
    const u = zoneList(game, 'library', ctx.controller)[0], obj = u && exileCard(game, u);
    if (!obj) return null;
    Object.assign(obj, { exiledWith: ctx.source, playableBy: { pid: ctx.controller, turn: turnNo(game), whileExiled: true, whileSource: ctx.source, when: [{ yourTurn: true }, 'opponentLostLife'] } });
    return `${game.playerName(ctx.controller)} exiled ${game.cardName(obj)}`;
  },
  // Share the Spoils: the top card of each player's library ('all'), or of the player who just played one, into the shared pile
  shareTops(game, ctx, which) {
    const src = game.objects.get(ctx.source);
    if (src?.zone !== 'battlefield') return null;
    const names = (which === 'all' ? living(game).map((p) => p.id) : [ctx.event?.player]).map((pid) => zoneList(game, 'library', pid || '')?.[0]).filter(Boolean).map((u) => { const o = exileCard(game, u); if (o) Object.assign(o, { exiledWith: src.uid, playableBy: { shared: src.uid, pid: null, turn: turnNo(game), anyMana: true } }); return o && game.cardName(o); }).filter(Boolean);
    return names.length ? `exiled ${list(names)} to share` : null;
  },
  // Bag of Devouring: "Return up to X cards from among cards exiled with this artifact to their owners' hands, where X is the result."
  bagReturns(game, ctx) {
    const x = game.lastRoll?.result ?? 0, can = (game.zones.exile || []).filter((u) => game.objects.get(u).exiledWith === ctx.source);
    if (!can.length) return 'the bag was empty';
    if (!ctx.answer) return wait(ctx.controller, `${ctx.name}: return up to ${x} of these to their owners' hands`, can.map((u) => opt(game, u)), 0, Math.min(x, can.length));
    const got = picks(ctx).filter((u) => can.includes(u)).slice(0, x), names = got.map((u) => game.cardName(game.objects.get(u)));
    for (const u of got) moveObject(game, game.objects.get(u), 'hand', { by: null, quiet: true });
    return names.length ? `returned ${list(names)}` : 'returned nothing';
  },
  // ---- Planar Portal's other one-offs ----
  addOneColor(game, ctx, n) {
    if (!ctx.answer) return wait(ctx.controller, `${ctx.name}: add ${n} mana of which color?`, colorOptions, 1, 1);
    const c = COLORS.some(([k]) => k === picks(ctx)[0]) ? picks(ctx)[0] : 'R';
    return EFFECTS.addMana(game, ctx, `{${c}}`, { times: n });
  },
  // "Each player sacrifices a nontoken creature of their choice. Roll a d20 and add the toughness of the creature you sacrificed this way."
  danseMacabre(game, ctx) {
    const st = state(game, ctx).danse ||= { picked: {} }, me = ctx.controller, theirs = (pid) => field(game).filter((o) => o.controller === pid && !o.token && isIt(game, o, 'Creature')).map((o) => o.uid);
    if (!st.back) {
      if (ctx.answer && st.asked) { st.picked[st.asked] = picks(ctx).find((u) => theirs(st.asked).includes(u)) || theirs(st.asked)[0]; st.asked = null; }
      for (const p of seats(game, me)) {
        if (st.picked[p.id] !== undefined) continue;
        const can = theirs(p.id);
        if (can.length < 2) { st.picked[p.id] = can[0] ?? null; continue; }
        st.asked = p.id;
        return wait(p.id, `${ctx.name}: sacrifice a nontoken creature`, can.map((u) => opt(game, u)), 1, 1);
      }
      const mine = game.objects.get(st.picked[me]), tough = mine ? Math.max(0, characteristics(game, mine).toughness || 0) : 0, gone = [];
      st.back = [];
      for (const [pid, u] of Object.entries(st.picked)) if (u && game.objects.get(u)) { gone.push(game.cardName(game.objects.get(u))); const { obj } = moveObject(game, game.objects.get(u), 'graveyard', { by: pid, quiet: true, sacrifice: true }); if (obj?.zone === 'graveyard') st.back.push(obj.uid); }
      EFFECTS.rollDie(game, ctx, 20);
      const total = (game.lastRoll?.result ?? 0) + tough;
      st.n = total >= 15 ? 2 : 1;
      st.words = `${gone.length ? `sacrificed ${list(gone)}` : 'nobody had a creature to sacrifice'}; ${total} in all`;
      const can = st.back.filter((u) => /\bCreature\b/.test(printed(game, game.objects.get(u))));
      if (!can.length) return st.words;
      return wait(me, `${ctx.name}: ${total}. Return ${st.n === 2 ? 'up to two of these creature cards' : 'one of these creature cards'} under your control`, can.map((u) => opt(game, u)), st.n === 2 ? 0 : 1, Math.min(st.n, can.length));
    }
    const names = picks(ctx).filter((u) => st.back.includes(u)).slice(0, st.n).map((u) => { const o = game.objects.get(u); if (o?.zone !== 'graveyard') return null; const { obj } = moveObject(game, o, 'battlefield', { by: null, quiet: true, controller: me }); return obj && game.cardName(obj); }).filter(Boolean);
    return said([st.words, names.length && `${game.playerName(me)} returned ${list(names)}`]);
  },
  // Hellish Rebuke: "Until end of turn, permanents your opponents control gain …" (marked: precon2Triggers)
  hellishRebuke(game, ctx) {
    const os = field(game).filter((o) => o.controller !== ctx.controller);
    for (const o of os) (o.temp ||= {}).rebuke = [...(o.temp.rebuke || []), ctx.controller];
    return `opponents' permanents are sacrificed this turn if they deal damage to ${game.playerName(ctx.controller)}`;
  },
  // Lorcan: "you may pay life equal to its mana value. If you do, put it onto the battlefield under your control. It's a Warlock …"
  lorcanCollects(game, ctx) {
    const o = game.objects.get(ctx.event?.uid), p = game.playerById(ctx.controller);
    if (!p || o?.zone !== 'graveyard') return null;
    const mv = manaValueOf(game, o), name = game.cardName(o);
    if (p.life < mv) return `${p.name} can't pay ${mv} life`;
    if (!ctx.answer) return wait(p.id, `${ctx.name}: pay ${mv} life to put ${name} onto the battlefield under your control?`, [{ value: 'pay', label: `Pay ${mv} life`, primary: true, card: o.card }, { value: 'no', label: "Don't pay" }], 1, 1);
    if (picks(ctx)[0] !== 'pay') return `${p.name} left ${name} where it was`;
    payLife(game, p, mv);
    const { obj } = moveObject(game, o, 'battlefield', { by: null, quiet: true, controller: p.id });
    if (obj) obj.addTypes = [...(obj.addTypes || []), 'Warlock'];
    return `${p.name} paid ${mv} life for ${name}`;
  },
  // Reckless Endeavor: "Roll two d12 and choose one result. … damage equal to that result to each creature. Then create … Treasure tokens equal to the other result."
  recklessEndeavor(game, ctx) {
    const st = state(game, ctx);
    if (!st.dice) {
      st.dice = [0, 0].map(() => 1 + Math.floor(rand() * 12));
      game.emit('roll', { pid: ctx.controller, sides: 12, results: st.dice, add: 0, text: `${game.playerName(ctx.controller)} rolled two d12 for ${ctx.name}: ${st.dice.join(' and ')}.` }, { by: null, manual: false });
      if (st.dice[0] !== st.dice[1]) return wait(ctx.controller, `${ctx.name}: which result is the damage? The other makes Treasures`, st.dice.map((d, i) => ({ value: String(i), label: `${d} damage to each creature, ${st.dice[1 - i]} Treasures` })), 1, 1);
    }
    const i = picks(ctx)[0] === '1' ? 1 : 0, [dmg, gold] = [st.dice[i], st.dice[1 - i]];
    delete st.dice;
    return said([EFFECTS.damageAll(game, ctx, dmg, {}), EFFECTS.createToken(game, ctx, { kind: 'Treasure', n: gold }, {})]);
  },
  // Warlock Class: "each opponent loses life equal to the life they lost this turn"
  loseLifeLost(game, ctx, _v, eff) {
    return said(who(game, ctx, eff.to || 'eachOpponent').map((t) => { const p = game.playerById(t), n = (p?.lifeLostThisTurn || 0) + Math.max(0, (p?.lastLife ?? p?.life ?? 0) - (p?.life ?? 0)); if (!p || !n) return null; p.life -= n; return `${p.name} lost ${n} life (${p.life})`; }));
  },
  // ---- Deep Clue Sea ----
  ungoadYours(game, ctx) {
    const os = field(game).filter((o) => o.controller === ctx.controller && (o.goadedBy?.length || o.goadLinks?.length));
    for (const o of os) { delete o.goadedBy; delete o.goadLinks; }
    return os.length ? `${list(os.map((o) => game.cardName(o)))} ${os.length === 1 ? 'is' : 'are'} no longer goaded` : null;
  },
  // "Cloak the top card of your library": face down as a 2/2 with ward {2}
  cloak(game, ctx) {
    const top = zoneList(game, 'library', ctx.controller)[0];
    if (!top) return null;
    const { obj } = moveObject(game, game.objects.get(top), 'battlefield', { by: null, faceDown: true, controller: ctx.controller, quiet: true });
    if (obj) obj.cloaked = true;
    return `${game.playerName(ctx.controller)} cloaked the top card of their library`;
  },
  noCastYet(game, ctx) {
    const p = game.playerById(ctx.controller);
    if (!p) return null;
    p.noCastYet = true; // until their next turn begins (turns.js beginTurn)
    return `${p.name} can't cast spells until their next turn`;
  },
  // Mechanized Production: "if you control eight or more artifacts with the same name as one another, you win the game"
  winWithSameArtifacts(game, ctx, n) {
    const by = new Map();
    for (const o of field(game)) if (o.controller === ctx.controller && isIt(game, o, 'Artifact') && !o.faceDown) { const k = characteristics(game, o).name; by.set(k, (by.get(k) || 0) + 1); }
    return Math.max(0, ...by.values()) >= n ? EFFECTS.winGame(game, ctx, true, {}) : null;
  },
  // Disorder in the Court: "Return the exiled cards to the battlefield tapped under their owners' control at the beginning of the next end step."
  exileTillEndTapped(game, ctx) {
    const names = [];
    for (const u of ctx.targets) {
      const o = u && game.objects.get(u);
      if (o?.zone !== 'battlefield') continue;
      const name = game.cardName(o), obj = exileCard(game, u);
      names.push(name);
      if (obj && !obj.token) (game.delayed ||= []).push({ step: 'end', afterTurn: -1, controller: ctx.controller, card: null, do: [{ returnTappedUid: obj.uid }], text: `${ctx.name}: return ${name} to the battlefield tapped` });
    }
    return names.length ? `exiled ${list(names)} until the next end step` : null;
  },
  returnTappedUid(game, ctx, u) {
    const o = game.objects.get(u);
    if (o?.zone !== 'exile') return null;
    const { obj } = moveObject(game, o, 'battlefield', { by: null, quiet: true, controller: o.owner });
    if (obj) obj.tapped = true;
    return obj ? `${game.cardName(obj)} returned to the battlefield tapped` : null;
  },
  // Koma: "Its activated abilities can't be activated this turn."
  stopActivating(game, ctx, _v, eff) {
    return said(who(game, ctx, eff.to).map((t) => { const o = objOf(game, t); if (o?.zone !== 'battlefield') return null; (o.temp ||= {}).keywords = [...(o.temp.keywords || []), 'noActivate']; return `${game.cardName(o)}'s activated abilities can't be activated this turn`; }));
  },
  // Lonis: "Target opponent reveals the top X cards … You may put a nonland permanent card with mana value X or less from among them
  // onto the battlefield under your control. That player puts the rest on the bottom of their library in a random order."
  lonisInvestigates(game, ctx) {
    const st = state(game, ctx), x = game.objects.get(ctx.stackUid)?.x || 0, pid = ctx.targets.find((t) => game.playerById(t));
    if (!pid || !x) return 'X is 0: nothing is revealed';
    const top = zoneList(game, 'library', pid).slice(0, x), can = top.filter((u) => { const o = game.objects.get(u); return !/\b(Land|Instant|Sorcery)\b/.test(printed(game, o)) && manaValueOf(game, o) <= x; });
    if (!st.lonis) {
      st.lonis = true;
      if (top.length) game.emit('reveal', { pid, text: `${game.playerName(pid)} revealed ${list(top.map((u) => game.cardName(game.objects.get(u))))}.` }, { by: null, manual: false });
      if (can.length) return wait(ctx.controller, `${ctx.name}: put one of these onto the battlefield under your control?`, can.map((u) => opt(game, u)), 0, 1);
    }
    const u = picks(ctx).find((y) => can.includes(y));
    bottom(game, top.filter((y) => y !== u));
    if (!u) return `${game.playerName(pid)} put ${top.length === 1 ? 'it' : 'them'} on the bottom`;
    const { obj } = moveObject(game, game.objects.get(u), 'battlefield', { by: null, quiet: true, controller: ctx.controller });
    return obj ? `${game.playerName(ctx.controller)} took ${game.cardName(obj)}` : null;
  },
  // ---- Draconic Domination ----
  // Ramos: "put a +1/+1 counter on Ramos for each of that spell's colors"
  countersForSpellColors(game, ctx) {
    const sp = game.objects.get(ctx.event?.uid), self = game.objects.get(ctx.source), n = (sp ? characteristics(game, sp).colors || [] : []).length;
    return n && self?.zone === 'battlefield' ? `${putCounters(game, self, '+1/+1', n, ctx.controller)} +1/+1 counter${n === 1 ? '' : 's'} on ${game.cardName(self)}` : null;
  },
  spellGainsRebound(game, ctx) {
    const s = game.objects.get(ctx.event?.uid);
    if (s?.zone !== 'stack') return null;
    s.rebound = true;
    return `${game.cardName(s)} gains rebound`;
  },
  // Wasitora: "that player sacrifices a creature of their choice. If the player can't, you create a 3/3 … Cat Dragon …"
  sacrificeOrToken(game, ctx, token) {
    const pid = ctx.event?.player, can = field(game).filter((o) => o.controller === pid && isIt(game, o, 'Creature')).map((o) => o.uid);
    if (!can.length) return EFFECTS.createToken(game, ctx, token, {});
    if (can.length > 1 && !ctx.answer) return wait(pid, `${ctx.name}: sacrifice a creature`, can.map((u) => opt(game, u)), 1, 1);
    const u = picks(ctx).find((x) => can.includes(x)) || can[0], name = game.cardName(game.objects.get(u));
    moveObject(game, game.objects.get(u), 'graveyard', { by: pid, quiet: true, sacrifice: true });
    return `${game.playerName(pid)} sacrificed ${name}`;
  },
  // Crosis: "choose a color, then that player reveals their hand and discards all cards of that color"
  discardColor(game, ctx) {
    const pid = ctx.event?.player;
    if (!game.playerById(pid)) return null;
    if (!ctx.answer) return wait(ctx.controller, `${ctx.name}: which color does ${game.playerName(pid)} discard?`, colorOptions, 1, 1);
    const c = picks(ctx)[0], hand = [...zoneList(game, 'hand', pid)], gone = hand.filter((u) => (game.card(game.objects.get(u).card)?.colors || []).includes(c)), names = gone.map((u) => game.cardName(game.objects.get(u)));
    game.emit('reveal', { pid, text: `${game.playerName(pid)} revealed their hand: ${list(hand.map((u) => game.cardName(game.objects.get(u)))) || 'nothing'}.` }, { by: null, manual: false });
    for (const u of gone) moveObject(game, game.objects.get(u), 'graveyard', { by: pid, quiet: true });
    if (gone.length) record(game, { type: 'discards', pid, n: gone.length });
    return `${game.playerName(pid)} discarded ${names.length ? list(names) : 'nothing'}`;
  },
  // Scion of the Ur-Dragon: "Search your library for a Dragon permanent card and put it into your graveyard. If you do, [this] becomes a copy of that card until end of turn."
  scionSearch(game, ctx) {
    const me = ctx.controller;
    if (searchBlocked(game, me)) return `${game.playerName(me)} can't search their library`;
    const can = zoneList(game, 'library', me).filter((u) => /\bDragon\b/.test(printed(game, game.objects.get(u))) && !/\b(Instant|Sorcery)\b/.test(printed(game, game.objects.get(u))));
    if (!ctx.answer) { record(game, { type: 'searchedLibrary', pid: me }); return wait(searcherOf(game, me), `${ctx.name}: put a Dragon permanent card into your graveyard`, can.map((u) => opt(game, u)), 0, Math.min(1, can.length), { private: true }); }
    const u = picks(ctx).find((x) => can.includes(x)), obj = u && foundMove(game, me, game.objects.get(u), 'graveyard', { by: me, quiet: true }).obj, self = game.objects.get(ctx.source);
    shuffleLibrary(game, me);
    if (!obj) return `${game.playerName(me)} found nothing`;
    return said([`${game.playerName(me)} put ${game.cardName(obj)} into their graveyard`, self?.zone === 'battlefield' && becomeCopy(game, self, obj, { until: 'eot' }, me)]);
  },
  // "creatures defending player controls get -1/-1 until end of turn"
  pumpDefenders(game, ctx, pt) {
    const pid = who(game, ctx, 'defendingPlayer')[0] ?? ctx.event?.player, uids = field(game).filter((o) => o.controller === pid && isIt(game, o, 'Creature')).map((o) => o.uid);
    return pid && uids.length ? EFFECTS.pump(game, { ...ctx, targets: uids }, pt, { to: 'target' }) : null;
  },
  // Spellbound Dragon: "draw a card, then discard a card. This creature gets +X/+0 …, where X is the discarded card's mana value."
  lootAndGrow(game, ctx) {
    const st = state(game, ctx), me = ctx.controller, self = game.objects.get(ctx.source);
    if (!st.looted) { st.looted = true; drawCards(game, me, 1, { by: null, source: ctx }); ctx = { ...ctx, answer: undefined }; }
    const hand = zoneList(game, 'hand', me);
    if (!hand.length) return null;
    if (hand.length > 1 && !ctx.answer) return wait(me, `${ctx.name}: discard a card (+X/+0, its mana value)`, hand.map((u) => opt(game, u, ` (${manaValueOf(game, game.objects.get(u))})`)), 1, 1, { private: true });
    const o = game.objects.get(picks(ctx).find((u) => hand.includes(u)) || hand[0]), mv = manaValueOf(game, o), name = game.cardName(o);
    moveObject(game, o, 'graveyard', { by: me, quiet: true });
    record(game, { type: 'discards', pid: me, n: 1 });
    return said([`${game.playerName(me)} discarded ${name}`, mv > 0 && self?.zone === 'battlefield' && EFFECTS.pump(game, { ...ctx, targets: [self.uid] }, [mv, 0], { to: 'target' })]);
  },
  // Fortunate Few: each player in turn spares a nonland permanent they don't control; all the others are destroyed
  fortunateFew(game, ctx) {
    const st = state(game, ctx).few ||= { i: 0, spared: [] }, order = seats(game, ctx.controller), all = () => field(game).filter((o) => !isIt(game, o, 'Land'));
    const can = (pid) => all().filter((o) => o.controller !== pid && !st.spared.includes(o.uid)).map((o) => o.uid);
    if (ctx.answer && order[st.i]) { const u = picks(ctx).find((x) => can(order[st.i].id).includes(x)); if (u) st.spared.push(u); st.i++; }
    for (; st.i < order.length; st.i++) {
      const c = can(order[st.i].id);
      if (c.length === 1) { st.spared.push(c[0]); continue; }
      if (c.length) return wait(order[st.i].id, `${ctx.name}: choose a nonland permanent you don't control to spare`, c.map((u) => opt(game, u, ` (${game.playerName(game.objects.get(u).controller)})`)), 1, 1);
    }
    const spared = st.spared.map((u) => game.cardName(game.objects.get(u))), gone = all().filter((o) => !st.spared.includes(o.uid)).map((o) => o.uid);
    return said([spared.length && `spared ${list(spared)}`, gone.length && EFFECTS.destroy(game, { ...ctx, targets: gone }, true, { to: 'target' })]);
  },
  // "Exile target nonland permanent. Each player other than its controller creates a token that's a copy of it." (the copies are
  // read from it just before it goes)
  fractureIdentity(game, ctx) {
    const o = objOf(game, ctx.targets[0]);
    if (o?.zone !== 'battlefield') return null;
    const name = game.cardName(o), owner = o.controller, made = seats(game, ctx.controller).filter((p) => p.id !== owner).map((p) => EFFECTS.copyToken(game, { ...ctx, controller: p.id }, 1, { to: 'target' }));
    exileCard(game, o.uid);
    return said([`exiled ${name}`, ...made]);
  },
  // Curse of Bounty: "Each opponent attacking that player untaps all nonland permanents they control."
  untapNonlandsOf(game, ctx, whose) {
    const pid = who(game, ctx, whose)[0];
    const os = pid ? field(game).filter((o) => o.controller === pid && o.tapped && !isIt(game, o, 'Land')) : [];
    for (const o of os) untapOne(game, o);
    return os.length ? `${game.playerName(pid)} untapped ${os.length === 1 ? game.cardName(os[0]) : `${os.length} permanents`}` : null;
  },
  // Crucible of the Spirit Dragon: "Remove X storage counters from this land: Add X mana in any combination of colors. Spend this mana only …"
  storedCombo(game, ctx, { kind, only, note }) {
    const st = state(game, ctx), o = game.objects.get(ctx.source), n = Math.min(10, o?.counters?.[kind] || 0);
    if (!st.stored) {
      if (o?.zone !== 'battlefield' || !n) return 'nothing stored';
      if (!ctx.answer) return wait(ctx.controller, `${ctx.name}: remove how many ${kind} counters?`, Array.from({ length: n }, (_, i) => ({ value: String(n - i), label: `${n - i}` })), 1, 1);
      const k = Math.min(n, Number(picks(ctx)[0]) || 0);
      if (!k) return null;
      o.counters[kind] -= k;
      if (!o.counters[kind]) delete o.counters[kind];
      st.stored = k;
      ctx = { ...ctx, answer: undefined };
    }
    const out = EFFECTS.addManaCombo(game, ctx, { n: st.stored, only, note });
    if (!out?.wait) delete st.stored;
    return out;
  },
}; }
