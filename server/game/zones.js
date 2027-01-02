// Objects and zones: where every card is, who may see it, and moving it (with a new uid, rule 400.7).
// Nothing here checks permissions; sandbox.js does that before calling in.
import { makesMana } from './effects-widen9.js';
import { noteDrawn, noteDamage, noteGone, noteBack } from './tally.js';
import { rollXDice } from './effects-lanec.js';
import { opponentsEnterTapped } from './abilities.js';
import { revealsTop, seesTop, lifeGained } from './statics.js';
import { putCounters, countersAfterReplacements } from './counters.js';

import { isCreature, characteristics, scriptOf, allStatics, copyOf, typeLineOf } from './layers.js';
import { matches, manaValueOf, countOf } from './targets-filter.js';
import { toVoid } from './effects-widen2.js';
import { late } from './loaded-kit.js';
import { yardShut } from './effects-widen11.js';
import { millTimes } from './effects-widen12.js';
import { cagedIn } from './effects-widen13.js';
import { lengOf } from './effects-batch-e.js';
import { cascadeEnds } from './cascade.js';


export const STEPS = ['untap', 'upkeep', 'draw', 'main1', 'beginCombat', 'attackers', 'blockers', 'damage', 'endCombat', 'main2', 'end', 'cleanup'];
export const SHARED_ZONES = ['battlefield', 'stack', 'exile'];
export const PLAYER_ZONES = ['library', 'hand', 'graveyard', 'command'];
export const ZONES = [...SHARED_ZONES, ...PLAYER_ZONES];
const HIDDEN_ZONES = new Set(['library', 'hand']);
export const isHiddenZone = (z) => HIDDEN_ZONES.has(z);
// Face-down only means something where the card is in view; elsewhere a card is simply hidden or not.
const FACE_DOWN_ZONES = new Set(['battlefield', 'exile', 'stack']);

export const emptyPlayerZones = () => ({ library: [], hand: [], graveyard: [], command: [] });

export function zoneList(game, zone, pid) {
  if (SHARED_ZONES.includes(zone)) return game.zones[zone];
  if (zone === 'phased') return (game.zones.phased ||= []); // phased out (phasing.js)
  const z = game.zones.byPlayer[pid];
  if (!z || !PLAYER_ZONES.includes(zone)) throw new Error(`no zone ${zone} for ${pid}`);
  return z[zone];
}
export const listOf = (game, obj) => zoneList(game, obj.zone, obj.owner);

export function newObject(game, { card = null, owner, controller = owner, zone, faceDown = false, token = null, isCommander = false, commanderId = null }) {
  const obj = {
    uid: game.newUid(), card, owner, controller, zone,
    tapped: false, faceDown: !!faceDown, face: 0, counters: {},
    attachedTo: null, damage: 0, summoningSick: zone === 'battlefield', isCommander, commanderId,
    token, temp: { pt: null, keywords: [] }, revealedTo: [], revealUntil: 0, attacking: null, attackPerm: null, blocking: null, blocked: false, blockOrder: 0, note: '', madeMana: null, chosenColor: null, chosenType: null, addTypes: null,
  };
  game.objects.set(obj.uid, obj);
  return obj;
}

// Who may know what a card is. `pid` null is a spectator, which is also "everyone".
export function canSee(game, obj, pid) {
  if (obj.revealUntil > Date.now()) return true;
  if (pid && obj.revealedTo.includes(pid)) return true;
  if (pid && game.playerById(pid)?.peek?.uids.includes(obj.uid)) return true;
  if (obj.zone === 'hand') return pid === obj.owner || handOpenTo(game, obj.owner, pid);
  // a library is hidden, except a top card revealed by a static (Oracle of Mul Daya, Courser of Kruphix)
  if (obj.zone === 'library') return game.zones.byPlayer[obj.owner]?.library[0] === obj.uid && (revealsTop(game, obj.owner) || (pid === obj.owner && seesTop(game, pid)));
  if (obj.faceDown) return pid != null && !obj.hiddenFromOwner && (pid === obj.owner || pid === obj.controller); // hiddenFromOwner: Gonti's card, seen by who may cast it (revealedTo)
  return true;
}
// "Your opponents play with their hands revealed" (Inzerva, Master of Insights' emblem): an emblem static of the viewer's
export const handOpenTo = (game, owner, pid) => !!pid && pid !== owner && (game.playerById(pid)?.emblems || []).some((e) => (e.static || []).some((s) => s.opponentsHandsRevealed));
// Players (not spectators) who may see it: used to address the private half of an event.
export const seersOf = (game, obj) => game.players.filter((p) => canSee(game, obj, p.id)).map((p) => p.id);

// Remove an object from wherever it is. Anything attached to it falls off.
export function removeObject(game, obj) {
  const list = listOf(game, obj);
  const i = list.indexOf(obj.uid);
  if (i >= 0) list.splice(i, 1);
  game.objects.delete(obj.uid);
  // an Aura keeps pointing at what's gone, so the state-based check puts it into the graveyard (rule 704.5m)
  for (const o of game.objects.values()) if (o.attachedTo === obj.uid && !(o.zone === 'battlefield' && /\bAura\b/.test(typeLineOf(game, o)))) o.attachedTo = null;
}

function insert(list, uid, zone, index) {
  if (zone === 'library') {
    // 0 = top; -1 (or past the end) = bottom
    if (index == null || index === 0) return list.unshift(uid);
    if (index < 0 || index >= list.length) return list.push(uid);
    return list.splice(index, 0, uid);
  }
  list.push(uid); // graveyard top is last; the stack's top is last
}

// Move a card to another zone. It becomes a new object (new uid) with fresh state, except tokens
// leaving the battlefield, which cease to exist. Returns { obj (new or null), old }.
export function moveObject(game, old, to, { index = null, faceDown = false, controller = null, by = null, quiet = false, enter = null, sacrifice = false } = {}) {
  const from = old.zone;
  // Grafdigger's Cage: it stays where it is
  if (cagedIn(game, old, to)) { game.emit?.('note', { text: `${game.cardName(old)} can't enter the battlefield from a ${from} (Grafdigger's Cage).` }, { by: null, manual: false }); return { obj: old, old }; }
  // "play one of them" (Lobelia, Summons of Saruman): playing one ends the others' permission
  const grp = old.playableBy?.group;
  if (grp && (from === 'exile' || from === 'graveyard') && (to === 'stack' || to === 'battlefield')) for (const x of game.objects.values()) if (x !== old && x.playableBy?.group === grp) delete x.playableBy;
  // "When you play a card this way, Fires of Mount Doom deals 2 damage to each player."
  if (from === 'exile' && old.playableBy?.onPlay && (to === 'stack' || to === 'battlefield')) {
    const { damageEach, name } = old.playableBy.onPlay;
    for (const p of game.players) if (!p.lost) { p.life -= damageEach; noteDamage(game, old.playableBy.pid, p.id, { ability: { name } }, damageEach); }
    game.emit?.('note', { text: `${name} deals ${damageEach} damage to each player.` }, { by: null, manual: false });
  }
  // "If that creature would die this turn, exile it instead" (effects.js exileIfDies, until end of turn)
  if (from === 'battlefield' && to === 'graveyard' && (old.temp?.exileIfDies || (game.turn?.allDieExiled === game.turn?.number && characteristics(game, old).creature) || scriptOf(game, old)?.exileIfDies || old.counters?.finality > 0)) to = 'exile'; // a finality counter: exiled instead // "If this creature would die, exile it instead" (Wildwood Escort)
  // Cosmic Intervention: "If a permanent you control would be put into a graveyard from the battlefield this turn, exile it instead."
  let cosmic = false;
  if (from === 'battlefield' && to === 'graveyard' && game.turn?.cosmic?.[old.controller] === game.turn.number) { to = 'exile'; cosmic = true; }
  // Madness: "If you discard this card, discard it into exile" (castable from there this turn: mana.js, sandbox.js)
  let madness = false;
  if (from === 'stack' && to === 'graveyard' && old.timeAfter && !old.token) to = 'exile'; // "Exile ~ with three time counters on it" (Rousing Refrain)
  if (from === 'stack' && to === 'graveyard' && old.toBottomAfter && !old.token) { to = 'library'; index = -1; } // "Put ~ on the bottom of its owner's library" as it resolves (Ultimate Nullification)
  if (from === 'hand' && to === 'graveyard' && !old.token && /^Madness\b/m.test(game.card(old.card)?.text || '')) { to = 'exile'; madness = true; }
  if (from === 'hand' && to === 'graveyard' && game.lengTop?.includes(old.uid)) { to = 'library'; index = game.lengTop.slice(0, game.lengTop.indexOf(old.uid)).filter((u) => !game.objects.get(u)).length; } // Library of Leng, chosen before a whole hand goes
  // "If ~ would be put into a graveyard from anywhere, reveal ~ and shuffle it into its owner's library instead." (Darksteel Colossus)
  let shuffleBack = false;
  if (to === 'graveyard' && !old.token && game.card(old.card) && scriptOf(game, { ...old, zone: from })?.shuffleIntoLibrary) { to = 'library'; shuffleBack = true; }
  // "If ~ would be put into a graveyard from anywhere, exile it instead." (the back faces of disturb cards)
  if (to === 'graveyard' && !old.token && game.card(old.card) && scriptOf(game, { ...old, zone: from })?.exileFromAnywhere) to = 'exile';
  // "If a Warlock you control would die, exile it instead." (Lorcan): { yoursDieExiled: 'Warlock' }
  if (from === 'battlefield' && to === 'graveyard' && !old.ability && allStatics(game).some((s) => s.yoursDieExiled && s.controller === old.controller && characteristics(game, old).creature && new RegExp(`\\b${s.yoursDieExiled}\\b`).test(characteristics(game, old).type))) to = 'exile';
  // "If a card would be put into an opponent's graveyard from anywhere, instead exile it with a void counter on it." (Dauthi Voidwalker)
  const voided = to === 'graveyard' && toVoid(game, allStatics(game), old);
  if (voided || (to === 'graveyard' && yardShut(game, old))) to = 'exile'; // yardShut: Forgotten Cellar
  // Valgavoth: "If a card you didn't control would be put into an opponent's graveyard from anywhere, exile it instead."
  const devoured = to === 'graveyard' && !old.token && !old.ability ? allStatics(game).find((s) => s.devours && s.controller !== old.owner && s.controller !== (['battlefield', 'stack'].includes(from) ? old.controller : old.owner)) : null;
  if (devoured) to = 'exile';
  // "If a card or token would be put into a graveyard from anywhere, exile it instead." (Rest in Peace): { allToExile: true }
  if (to === 'graveyard' && !old.ability && allStatics(game).some((s) => s.allToExile)) to = 'exile';
  // Unearth: "If it would leave the battlefield, exile it instead of putting it anywhere else."
  if (from === 'battlefield' && to !== 'exile' && old.unearthed) to = 'exile';
  // "If a nontoken creature an opponent owns would die or a creature card not on the battlefield would be put into an opponent's
  // graveyard, exile that card instead." (Anafenza, the Foremost): { oppCreatureCardsExiled: true }
  if (to === 'graveyard' && !old.token && !old.ability && allStatics(game).some((s) => s.oppCreatureCardsExiled && s.controller !== old.owner) && (from === 'battlefield' ? characteristics(game, old).creature : /\bCreature\b/.test(game.card(old.card)?.type || ''))) to = 'exile';
  // "If a creature an opponent controls would die, exile it instead" (Garruk, Veiled Butcher): { oppCreaturesExiled: true }
  let keeper = null; // Gisa, Glorious Resurrector: what it exiled this way stays tied to it
  if (from === 'battlefield' && to === 'graveyard' && !old.ability && allStatics(game).some((s) => s.oppCreaturesExiled && s.controller !== old.controller) && characteristics(game, old).creature) { to = 'exile'; keeper = allStatics(game).find((s) => s.oppCreaturesExiled && s.exiledWithIt && s.controller !== old.controller)?.source; }
  // "If a nontoken creature an opponent controls would die, instead exile it and you gain 2 life." (The Darkness Crystal)
  const crystal = from === 'battlefield' && to === 'graveyard' && !old.token && !old.ability ? allStatics(game).find((s) => s.crystalExile && s.controller !== old.controller && characteristics(game, old).creature) : null;
  if (crystal) to = 'exile';
  // What it was, for triggers ("when this dies") and morbid: read before it leaves.
  if (from === 'battlefield' && to === 'graveyard' && game.turn) game.turn.permanentsDied = (game.turn.permanentsDied || 0) + 1; // gravestorm
  if (from === 'graveyard' && to !== from && !old.ability && !old.token) (game.trig ||= []).push({ type: 'leftYard', card: old.card, owner: old.owner }); // "leaves your graveyard" (Syr Konrad)
  const was = (from === 'battlefield' || to === 'battlefield') && !old.ability ? characteristics(game, old) : null;
  if (old.ability) { removeObject(game, old); return { obj: null, old }; } // an ability leaving the stack just ends
  const visibleBefore = { public: canSee(game, old, null), seers: seersOf(game, old) };
  const wearing = from === 'battlefield' ? game.zones.battlefield.map((u) => game.objects.get(u)).filter((x) => x?.attachedTo === old.uid).map((x) => ({ by: x.controller, type: characteristics(game, x).type })) : []; // what was attached, and whose
  const attachedBefore = from === 'battlefield' ? game.zones.battlefield.filter((u) => game.objects.get(u)?.attachedTo === old.uid) : [];
  removeObject(game, old);
  if (from === 'battlefield' && old.mutate) for (const c of old.mutate.parts) { // a mutated creature leaves: each card of it goes with it
    const o = newObject(game, { card: c.card, owner: c.owner, zone: to, isCommander: c.isCommander, commanderId: c.commanderId, faceDown: FACE_DOWN_ZONES.has(to) && !!faceDown });
    insert(zoneList(game, to, c.owner), o.uid, to, index);
    if (c.isCommander) (game.cmdMoved ||= []).push(o.uid);
  }
  if (from === 'stack' && old.cascadeHits) cascadeEnds(game, old); // a cascade hit nobody cast: to the bottom
  let obj = null;
  if (!(old.token && to !== 'battlefield')) {
    const intoPlay = to === 'battlefield' || to === 'stack';
    obj = newObject(game, {
      card: old.card, owner: old.owner, zone: to,
      controller: intoPlay ? (controller || (from === 'battlefield' || from === 'stack' ? old.controller : old.owner)) : old.owner,
      faceDown: FACE_DOWN_ZONES.has(to) && !!faceDown,
      token: old.token, isCommander: old.isCommander, commanderId: old.commanderId,
    });
    insert(zoneList(game, to, obj.owner), obj.uid, to, index);
    if (keeper && to === 'exile') obj.exiledWith = keeper;
    if (from === 'hand' && to === 'graveyard' && lengOf(game, old.owner)) (game.lengMoved ||= []).push(obj.uid); // Library of Leng: offered as the effect ends
    // a commander put into one of these may go to the command zone instead: its owner is asked once play settles (triggers.js
    // askCommanders). Not for a move between two hidden zones (drawn, or put on the bottom), which nobody else knows was it.
    if (old.isCommander && !old.token && ['graveyard', 'exile', 'hand', 'library'].includes(to) && from !== to && from !== 'command' && !(isHiddenZone(from) && isHiddenZone(to))) { (game.cmdMoved ||= []).push(obj.uid); if (from === 'battlefield' && to === 'graveyard') obj.diedAs = old.face || 0; } // diedAs: which side, for "when it dies, return it"
    if (to === 'battlefield') obj.enteredFrom = from; // "when this land enters from a graveyard" (Oscorp Industries)
    if (to === 'battlefield') obj.enteredTurn = game.turn?.number ?? 0; // "if this land entered this turn" (mana.js)
    if (to === 'battlefield' && from === 'stack' && old.kicked) { obj.kicked = old.kicked; if (old.giftTo) obj.giftTo = old.giftTo; } // "if it was kicked"
    if (to === 'battlefield' && from === 'stack' && old.dragonShown) obj.dragonShown = true; // Orator of Ojutai
    if (to === 'battlefield' && from === 'stack' && old.castFrom) obj.castFrom = old.castFrom; // "if you cast it (from your hand)"
    if (to === 'battlefield' && from === 'stack' && old.bestowed && enterBestowed(old)) obj.bestowed = true;
    if (to === 'battlefield' && from === 'stack' && old.snowSpent) obj.snowSpent = old.snowSpent; // "If {S} was spent to cast it"
    if (to === 'battlefield' && from === 'stack' && old.dashed) { // dash: haste, and back to its owner's hand at the next end step
      obj.temp = { ...obj.temp, keywords: [...(obj.temp?.keywords || []), 'haste'] };
      (game.delayed ||= []).push({ step: 'end', afterTurn: -1, controller: obj.controller, card: obj.card, do: [{ bounceUid: obj.uid }], text: `${game.cardName(obj)} returns to its owner's hand (dash)` });
    }
    if (to === 'battlefield' && from === 'stack' && old.blitzed) { // blitz: haste, "when this dies, draw a card" (triggers.js), sacrificed at the next end step
      obj.blitzed = true;
      obj.keywordsKept = [...new Set([...(obj.keywordsKept || []), 'haste'])];
      (game.delayed ||= []).push({ step: 'end', afterTurn: -1, controller: obj.controller, card: obj.card, do: [{ sacrificeUid: obj.uid }], text: `Sacrifice ${game.cardName(obj)} (blitz)` });
    }
    if (to === 'battlefield' && from === 'stack' && old.warped) (game.delayed ||= []).push({ step: 'end', afterTurn: -1, controller: obj.controller, card: obj.card, do: [{ warpOut: obj.uid }], text: `Exile ${game.cardName(obj)} (warp); its owner may cast it on a later turn` });
    if (to === 'battlefield' && from === 'stack' && old.impending && !old.token) { obj.impending = true; putCounters(game, obj, 'time', old.impending, obj.controller); } // impending: no creature until the last comes off (layers.js)
    if (from === 'stack' && to === 'exile' && old.timeAfter) { obj.suspended = true; obj.counters = { ...(obj.counters || {}), time: old.timeAfter }; }
    if (from === 'hand' && to === 'graveyard') obj.discardedTurn = game.turn?.number; // mayhem
    if (to === 'battlefield' && from === 'stack' && old.x) obj.x = old.x;
    if (to === 'battlefield' && from === 'stack' && old.sacAtCleanup) obj.sacAtCleanup = true; // Necromancy
    if (to === 'battlefield' && from === 'stack' && old.hasteOnEntry != null && old.hasteOnEntry === game.turn?.number) obj.temp = { ...obj.temp, keywords: [...(obj.temp?.keywords || []), 'haste'] }; // "it gains haste until end of turn" said of a spell (Tyvar Kell's emblem)
    if (to === 'battlefield' && from === 'stack' && old.sneaked) { obj.tapped = true; if (game.combat && /\bCreature\b/.test(characteristics(game, obj).type) && (game.playerById(old.sneaked.defender) || old.sneaked.perm)) { obj.attacking = old.sneaked.defender; obj.attackPerm = old.sneaked.perm; obj.blocked = false; } } // sneak
    if (to === 'battlefield' && from === 'stack' && old.webSlung) obj.webSlung = old.webSlung; // "if it was cast using web-slinging" // "When ~ enters, create X tokens"
    if (to === 'battlefield' && from === 'stack' && old.colorsSpent) obj.colorsSpent = old.colorsSpent; // Converge
    if (to === 'battlefield' && from === 'stack' && old.colorsPaid) obj.colorsPaid = old.colorsPaid; // "if {R} was spent to cast it"
    if (to === 'battlefield' && from === 'stack' && old.treasureMana) obj.treasureMana = true; // "if mana from a Treasure was spent to cast it"
    if (to === 'battlefield' && from === 'stack' && old.riot) obj.riot = true; // riot gained from Domri, Chaos Bringer's mana (triggers.js)
    if (to === 'battlefield' && from === 'stack' && old.manaSpent) obj.manaSpent = old.manaSpent; // "the amount of mana spent to cast it"
    if (to === 'battlefield' && from === 'stack' && old.escaped) obj.escaped = true; // "escapes with …", "if it escaped"
    // Echo: due in its controller's next upkeep (keywords.js echo)
    if (to === 'battlefield' && !obj.faceDown && !old.token && /^Echo\b/m.test(game.card(obj.card)?.text || '')) obj.echoDue = true;
    if (to === 'battlefield' && from === 'stack' && old.face) obj.face = old.face; // the face it was cast as (an MDFC's back, a Siege's)
    if (to === 'battlefield' && enter?.face != null) obj.face = enter.face; // "return it to the battlefield transformed"
    // day and night (turns.js dayNight): a daybound permanent makes it day, and enters on its night face at night
    if (to === 'battlefield' && !old.token && /\b(Daybound|Nightbound)\b/.test((game.card(obj.card)?.faces || []).map((f) => f.text || '').join('\n'))) {
      if (!game.day) { game.day = 'day'; game.emit('dayNight', { text: 'It became day.' }, { by: null, manual: false }); }
      if (game.day === 'night') obj.face = 1;
    }
    if (to === 'battlefield') {
      cloneOnEntry(game, obj, enter, from === 'stack' ? old.x || 0 : 0);
      chooseColorOnEntry(game, obj, enter);
      chooseTypeOnEntry(game, obj, enter);
      chooseLandTypeOnEntry(game, obj, enter);
      chooseCardTypeOnEntry(game, obj, enter);
      if (/\bLand\b/.test(characteristics(game, obj).type) && allStatics(game).some((s) => s.landsEnterUntapped && s.controller === obj.controller && (s.landsEnterUntapped === true || matches(game, s.landsEnterUntapped, obj, { controller: s.controller })))) obj.tapped = false; // Spelunking
      else if (entersTapped(game, obj, enter) || opponentsEnterTapped(game, obj)) obj.tapped = true;
    }
    // "enters with N +1/+1 counters on it" (a script's `entersWith: { kind: n }`)
    if (to === 'battlefield') {
      // a planeswalker enters with its printed loyalty
      const card = game.card(obj.card);
      const printed = card?.faces?.[obj.face || 0] ?? card; // the face it enters as (a battle's loyalty and defence are on its face)
      if (/\bPlaneswalker\b/.test(printed?.type || '') && /^\d+$/.test(String(printed.loyalty ?? ''))) { obj.counters.loyalty = countersAfterReplacements(game, obj, 'loyalty', Math.max(0, Number(printed.loyalty) - (from === 'stack' && old.compleatedLife ? (old.compleatedLife === true ? 2 : old.compleatedLife) : 0))); obj.loyaltySet = true; } // compleated: two fewer if life was paid (sandbox.js)
      if (obj.counters.loyalty > 0) (game.trig ||= []).push({ type: 'otherCounters', by: obj.controller, n: obj.counters.loyalty }); // it entered with them (All Will Be One)
      if (obj.token?.loyalty != null && /\bPlaneswalker\b/.test(printed?.type || '')) { obj.counters.loyalty = obj.token.loyalty; obj.loyaltySet = true; } // a copy that enters with loyalty X (casualty, Ob Nixilis)
      // a battle enters with its printed defence, protected by an opponent its controller chooses
      // (rule 310.11a; `enter.protector`, picked as it's cast), else the next one in turn order
      if (/\bBattle\b/.test(printed?.type || '') && /^\d+$/.test(String(printed.defense ?? ''))) {
        obj.counters.defense = Number(printed.defense); obj.defenseSet = true;
        (game.trig ||= []).push({ type: 'otherCounters', by: obj.controller, n: obj.counters.defense });
        const seats = game.players.filter((x) => !x.lost);
        const at = seats.findIndex((x) => x.id === obj.controller);
        const opps = at < 0 ? [] : [...seats.slice(at + 1), ...seats.slice(0, at)];
        const prot = opps.find((x) => x.id === enter?.protector) || opps[0];
        if (prot) {
          obj.protector = prot.id;
          game.emit('protector', { uid: obj.uid, pid: prot.id, text: `${game.playerName(prot.id)} protects ${game.cardName(obj)}.` }, { by: null, manual: false });
        }
      }
      // Vanishing N / Fading N: it enters with N time (fade) counters (keywords.js entersWithN)
      for (const m of (game.card(obj.card)?.text || '').matchAll(/^(Vanishing|Fading) (\d+)/gm)) if (!obj.token) putCounters(game, obj, m[1] === 'Fading' ? 'fade' : 'time', Number(m[2]), obj.controller);
      if (from === 'stack') for (const x of game.objects.values()) if (x.exiledWith === old.uid && x.zone === 'exile') x.exiledWith = obj.uid; // cards exiled with the spell stay with the permanent (Gorex)
      if (from === 'stack' && old.bloodthirst && game.players.some((x) => x.id !== obj.controller && x.damageThisTurn > 0)) putCounters(game, obj, '+1/+1', old.bloodthirst, obj.controller); // "it gains bloodthirst 3" (Bloodlord of Vaasgoth)
      for (const m of (game.card(obj.card)?.text || '').matchAll(/^(Bloodthirst|Modular) (\d+)/gm)) if (!obj.token && (m[1] === 'Modular' || game.players.some((x) => x.id !== obj.controller && x.damageThisTurn > 0))) putCounters(game, obj, '+1/+1', Number(m[2]), obj.controller);
      // Sunburst: for each colour of mana spent on it, a +1/+1 counter on a creature, a charge counter on anything else
      if (!obj.token && obj.colorsSpent && (/^Sunburst\b/m.test(game.card(obj.card)?.text || '') || old.sunburst)) putCounters(game, obj, isCreature(game, obj) ? '+1/+1' : 'charge', obj.colorsSpent, obj.controller);
      if (scriptOf(game, obj)?.entersPrepared) obj.prepared = true; // "This creature enters prepared."
      // Escape: "This creature escapes with two +1/+1 counters on it."
      if (obj.escaped) { const m = /escapes with (an?|one|two|three|four|five|\d+) (\+1\/\+1|[a-z]+) counters? on it/i.exec(game.card(obj.card)?.text || ''); if (m) putCounters(game, obj, m[2], ({ a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5 })[m[1].toLowerCase()] || Number(m[1]) || 1, obj.controller); }
      for (const [kind, v] of Object.entries(scriptOf(game, obj)?.entersWith || {})) {
        // Read ahead: the chapter chosen (1 to its last), and the chapters below it never trigger
        if (v === 'chapter') { const last = scriptOf(game, obj)?.saga?.last || 1; obj.readAhead = Math.max(1, Math.min(last, Number(enter?.chapter) || 1)); putCounters(game, obj, kind, obj.readAhead, obj.controller); continue; }
        const n = v?.ifOppLostLife != null ? (game.players.some((x) => x.id !== obj.controller && !x.lost && x.lostLifeThisTurn) ? v.ifOppLostLife : 0) : v?.ifDied != null ? (game.turn?.creatureDied ? v.ifDied : 0) : v?.ifAttacked != null ? (game.turn?.active === obj.controller && game.turn?.attackedWith ? v.ifAttacked : 0) : v?.ifCast != null ? (from === 'stack' && old.castFrom ? v.ifCast : 0) : v?.ifKicked != null ? (from === 'stack' && old.kicked ? v.ifKicked : 0) : v?.diceX != null ? (from === 'stack' ? rollXDice(game, obj, old.x || 0, v.diceX) : 0) : v && typeof v === 'object' ? countOf(game, v.forEach, { controller: obj.controller, source: obj.uid }) * (v.times || 1) + (v.plus || 0) : v === 'X' || v === 'X2' ? (from === 'stack' ? (old.x || 0) * (v === 'X2' ? 2 : 1) : 0) : v === 'kicked' ? (from === 'stack' ? old.kicked || 0 : 0) : v === 'colorsSpent' ? (from === 'stack' ? old.colorsSpent || 0 : 0) : v;
        if (n) putCounters(game, obj, kind, n, obj.controller);
      }
      if (from === 'stack' && old.suspendCast) obj.keywordsKept = [...new Set([...(obj.keywordsKept || []), 'haste'])]; // suspend
      if (from === 'stack' && old.kicked && scriptOf(game, obj)?.kickedKeywords) obj.keywordsKept = [...new Set([...(obj.keywordsKept || []), ...scriptOf(game, obj).kickedKeywords])]; // "If it was kicked, it enters … with first strike"
      if (from === 'stack' && old.opalCounters) putCounters(game, obj, '+1/+1', old.opalCounters, obj.controller); // Opal Palace's mana
      // "Each other creature you control enters with an additional +1/+1 counter on it" (a static's `entersWith`)
      for (const st of allStatics(game)) {
        // a static's entersWith { forEach, times, less } (less: Giada's "each Angel you already control" leaves out the one entering)
        if (!st.entersWith || st.controller !== obj.controller || !matches(game, st.filter, obj, { source: st.source, controller: st.controller })) continue;
        for (const [kind, n0] of Object.entries(st.entersWith)) { const n = n0 === 'artifactMana' ? (from === 'stack' ? old.artifactMana || 0 : 0) : n0 === 'treasureMana' ? (from === 'stack' ? old.treasureCount || 0 : 0) : n0 && typeof n0 === 'object' ? countOf(game, n0.forEach, { controller: st.controller, source: st.source }) * (n0.times ?? 1) - (n0.less || 0) : n0; if (n > 0) putCounters(game, obj, kind, n, obj.controller); } // Arwen: "equal to Arwen's toughness"
      }
    }
  }
  if (from === 'battlefield' && (to === 'graveyard' || to === 'exile' || shuffleBack)) noteGone(game, old, was, { now: obj?.uid, sacrifice });
  if (from === 'exile' && to === 'battlefield') noteBack(game, old.uid);
  if (to === 'exile' && from !== to && game.turn && !old.ability) game.turn.exiled = true; // "if a card was put into exile this turn" (Ashiok, Wicked Manipulator)
  if (was && from !== to) {
    const now = obj && to === 'battlefield' ? characteristics(game, obj) : was;
    const creature = to === 'battlefield' ? now.creature : was.creature;
    if (from === 'battlefield' && to === 'graveyard' && was.creature && game.turn) { game.turn.creatureDied = true; game.turn.creaturesDied = (game.turn.creaturesDied || 0) + 1; if (!old.token) game.turn.nontokenDied = (game.turn.nontokenDied || 0) + 1; } // Bone Devourer: "the number of creatures that died this turn"
    if (from === 'battlefield' && to === 'graveyard' && obj) obj.fellFrom = old.uid; // Cass, Hand of Vengeance
    if (from === 'battlefield' && to === 'graveyard' && obj) obj.fellTurn = game.turn?.number ?? 0; // Twilight Shepherd
    (game.trig ||= []).push({ type: 'move', from, to, oldUid: old.uid, newUid: obj?.uid ?? null, card: old.card, face: old.face || 0, controller: obj && to === 'battlefield' ? obj.controller : old.controller, owner: old.owner,
      token: !!old.token, tokenScript: old.token?.script || null, creature, ...(sacrifice && from === 'battlefield' && { sacrificed: true }), land: /\bLand\b/.test(now.type), keywords: [...was.keywords], counters: { ...old.counters },
      // what left the battlefield, as it was (a "whenever a Zombie you control dies" filter reads it), and what was attached to it
      ...(from === 'battlefield' && { snap: { ...old, zone: 'battlefield', counters: { ...old.counters } }, attached: attachedBefore, ...(wearing.length && { wearing }) }) });
  }
  // a card put into exile from a library or graveyard (Laelia, the Blade Reforged reads it), or a hand (Hero of Bretagard, Ranar)
  else if (to === 'exile' && (from === 'library' || from === 'graveyard' || from === 'hand') && !old.token && obj) {
    (game.trig ||= []).push({ type: 'move', from, to, oldUid: old.uid, newUid: obj.uid, card: old.card, face: old.face || 0, controller: old.controller, owner: old.owner, token: false, creature: false, land: false, keywords: [], counters: {} });
  }
  // a card put into a graveyard from anywhere else (Tamiyo, the Moon Sage's emblem reads it)
  else if (to === 'graveyard' && from !== to && from !== 'battlefield' && !old.ability && !old.token && obj) {
    (game.trig ||= []).push({ type: 'move', from, to, oldUid: old.uid, newUid: obj.uid, card: old.card, face: old.face || 0, controller: old.controller, owner: old.owner, token: false, creature: false, land: false, keywords: [], counters: {} });
  }

  if (!quiet) emitZoneChange(game, old, obj, from, to, visibleBefore, by);
  // "Gain control of target creature for as long as you control ~": it goes back when ~ leaves.
  if (from === 'battlefield' && to !== 'battlefield') releaseControl(game, (x) => x.stolen?.link === old.uid);
  // "Exile ... until this leaves the battlefield" (Oblivion Ring): those cards come back now.
  if (from === 'battlefield' && to !== 'battlefield') {
    for (const uid of [...game.zones.exile]) {
      const x = game.objects.get(uid);
      if (x?.exiledUntil === old.uid) moveObject(game, x, x.exiledReturn || 'battlefield', { by: null, controller: x.owner }); // a card taken from a hand (Kitesail Freebooter) goes back there
    }
  }
  // An earthbent land: "When it dies or is exiled, return it to the battlefield tapped."
  if (from === 'battlefield' && old.earthbent && obj && (to === 'graveyard' || to === 'exile')) {
    const back = moveObject(game, obj, 'battlefield', { by: null, controller: obj.owner }).obj;
    if (back) back.tapped = true;
  }
  if (shuffleBack && obj) { shuffleLibrary(game, obj.owner); game.emit?.('note', { uid: obj.uid, text: `${game.cardName(obj)} was shuffled into ${game.playerName(obj.owner)}'s library instead.` }, { by: null, manual: false }); }
  // "You may cast this card from your graveyard or from exile." (Squee, the Immortal): { castFromExile: true }, at its own cost and timing
  if (to === 'exile' && obj?.zone === 'exile' && !obj.token && !obj.faceDown && !obj.playableBy && game.card(obj.card) && scriptOf(game, obj)?.castFromExile) obj.playableBy = { pid: obj.owner, turn: game.turn?.number, whileExiled: true, castOnly: true };
  if (voided && obj?.zone === 'exile') obj.counters = { ...(obj.counters || {}), void: 1 };
  if (madness && obj) { // Madness: castable from exile for its madness cost this turn; otherwise it goes to the graveyard (turns.js)
    obj.madness = game.turn?.number ?? 0;
    game.emit?.('note', { uid: obj.uid, text: `${game.cardName(obj)} was discarded into exile: ${game.playerName(obj.owner)} may cast it for its madness cost this turn.` }, { by: null, manual: false });
  }
  if (devoured && obj?.zone === 'exile') Object.assign(obj, { exiledWith: devoured.source, playableBy: { pid: devoured.controller, turn: game.turn?.number, whileExiled: true, whileSource: devoured.source, whileYours: true, when: { yourTurn: true }, lifeForMv: true } });
  if (crystal) { if (obj?.zone === 'exile') obj.exiledWith = crystal.source; const p = game.playerById(crystal.controller); if (p && !p.lost && crystal.crystalExile.token) late.createToken(game, { controller: p.id, name: 'It', part: {} }, structuredClone(crystal.crystalExile.token)); /* Kalitas */ else if (p && !p.lost) p.life += lifeGained(game, p.id, 2); }
  if (cosmic && obj && !old.token) obj.cosmicReturn = old.controller; // returned at the next end step (effects-lanec.js cosmicReturn)
  return { obj, old };
}

// "This enters tapped unless you control a Plains or an Island" (a script's `entersTapped`):
//   true                              always
//   { unlessControl: [types] }        a Mountain / a Plains or an Island / an Equipment / a Dragon
//   { unlessCount: { type, n } }      three or more other Swamps
//   { unlessBasics: 2 }               two or more basic lands
//   { unlessLands: 2 }                two or more other lands (slow lands)
//   { maxLands: 2 }                   untapped only with two or fewer other lands (fast lands, Den of the Bugbear: 1)
//   { unlessOppLands: 8 }             your opponents control eight or more lands (Turbulent lands)
//   { unlessOpponents: 2 }            two or more opponents
//   { unlessLifeAtMost: 13 }          a player has 13 or less life
//   { unlessReveal: [types], orControl?: [types] }  reveal one from your hand (snarls, Gilt-Leaf Palace)
//   { payLife: 2 }                    you may pay 2 life (shock lands): `enter.payLife` says whether you do
// `enter` is what the player chose as it entered ({ payLife, color }); without it, the default.
function entersTapped(game, o, enter) {
  const rule = scriptOf(game, o)?.entersTapped;
  if (!rule) return false;
  if (rule === true) return true;
  const typeOf = (x) => characteristics(game, x).type;
  const has = (x, t) => new RegExp(`\\b${t}s?\\b`).test(typeOf(x));
  const others = game.zones.battlefield.filter((u) => u !== o.uid).map((u) => game.objects.get(u)).filter((x) => x.controller === o.controller);
  const lands = (xs) => xs.filter((x) => /\bLand\b/.test(typeOf(x))).length;
  if (rule.payLife) {
    const p = game.playerById(o.controller);
    if (!enter?.payLife || p.life < 1) return true;
    p.life -= rule.payLife;
    game.emit('life', { pid: p.id, delta: -rule.payLife, life: p.life, text: `${p.name} paid ${rule.payLife} life so ${game.cardName(o)} enters untapped (${p.life}).` }, { by: null, manual: false });
    return false;
  }
  // "unless a player has 13 or less life" (the Innistrad horror lands): { unlessLifeAtMost: 13 }
  if (rule.unlessLifeAtMost != null) return !game.players.some((p) => !p.lost && p.life <= rule.unlessLifeAtMost);
  if (rule.unlessOpponents) return game.players.filter((p) => !p.lost && p.id !== o.controller).length < rule.unlessOpponents;
  if (rule.unlessLands) return lands(others) < rule.unlessLands;
  if (rule.maxLands != null) return lands(others) > rule.maxLands;
  if (rule.unlessOppLands) return lands(game.zones.battlefield.map((u) => game.objects.get(u)).filter((x) => x.controller !== o.controller)) < rule.unlessOppLands;
  if (rule.unlessCount) return others.filter((x) => has(x, rule.unlessCount.type)).length < rule.unlessCount.n;
  if (rule.unlessReveal) {
    if ((rule.orControl || []).some((t) => others.some((x) => has(x, t)))) return false;
    // Revealed by itself when there is one.
    const hand = zoneList(game, 'hand', o.controller).map((u) => game.objects.get(u));
    const shown = hand.find((x) => rule.unlessReveal.some((t) => new RegExp(`\\b${t}\\b`).test(game.card(x.card)?.type || '')));
    if (shown) { game.emit('reveal', { uid: shown.uid, card: shown.card, pid: o.controller, text: `${game.playerName(o.controller)} revealed ${game.cardName(shown)} so ${game.cardName(o)} enters untapped.` }, { by: null, manual: false }); return false; }
    return true;
  }
  if (rule.unlessTurn) return game.turn?.active !== o.controller || (game.playerById(o.controller)?.turnsTaken ?? game.turn.number) > rule.unlessTurn; // "unless it's your first, second, or third turn of the game" (Starting Town)
  if (rule.unlessBasics) return others.filter((x) => /\bBasic\b.*\bLand\b/.test(typeOf(x))).length < rule.unlessBasics;
  return !(rule.unlessControl || []).some((t) => others.some((x) => has(x, t)));
}

// "As this land enters, choose a color (other than green)." (a script's `chooseColor: true | { not }`):
// the player's pick (`enter.color`), else the colour their deck wants most.
const COLOR_WORD = { W: 'white', U: 'blue', B: 'black', R: 'red', G: 'green' };
function chooseColorOnEntry(game, o, enter) {
  const rule = scriptOf(game, o)?.chooseColor;
  if (!rule) return;
  const allowed = ['W', 'U', 'B', 'R', 'G'].filter((c) => c !== rule.not);
  let color = String(enter?.color || '').toUpperCase();
  if (!allowed.includes(color)) {
    const count = Object.fromEntries(allowed.map((c) => [c, 0]));
    for (const z of ['hand', 'library']) for (const u of zoneList(game, z, o.controller)) for (const m of (game.card(game.objects.get(u).card)?.cost || '').matchAll(/\{([WUBRG])\}/g)) if (m[1] in count) count[m[1]] += 1;
    color = allowed.reduce((best, c) => (count[c] > count[best] ? c : best), allowed[0]);
  }
  o.chosenColor = color;
  game.emit('chooseColor', { uid: o.uid, color, text: `${game.playerName(o.controller)} chose ${COLOR_WORD[color]} for ${game.cardName(o)}.` }, { by: null, manual: false });
}

// "You may have this creature enter as a copy of any creature on the battlefield, except …" (a script's
// `clone`: { filter, front, sub, notLegendary, name, keywords, counters: [{ kind, n ('X' too), if }] }).
// The player's pick (`enter.copy`: a uid, or 'none' to enter as itself), else the biggest one it may copy.
export function cloneOptions(game, pid, self = null) {
  return (spec) => (spec.graveyards ? game.players.filter((p) => spec.graveyards !== 'yours' || p.id === pid).flatMap((p) => game.zones.byPlayer[p.id]?.graveyard || []).filter((u) => !spec.fresh || game.turn?.fieldToYard?.[u]).filter((u) => u !== self?.uid && new RegExp(`\\b${spec.yardType || 'Creature'}\\b`).test(game.card(game.objects.get(u).card)?.type || '')) : game.zones.battlefield).filter((u) => spec.graveyards || u !== self?.uid && matches(game, spec.filter, game.objects.get(u), { controller: pid, source: self?.uid }));
}
function cloneOnEntry(game, o, enter, x) {
  const spec = scriptOf(game, o)?.clone;
  if (!spec || enter?.copy === 'none') return;
  const opts = cloneOptions(game, o.controller, o)(spec).filter((u) => !spec.mvLeSpent || manaValueOf(game, game.objects.get(u)) <= (o.manaSpent || 0)); // Mockingbird
  const value = (u) => { const c = characteristics(game, game.objects.get(u)); return (c.power || 0) * 2 + (c.toughness || 0) + manaValueOf(game, game.objects.get(u)); };
  const pick = opts.includes(enter?.copy) ? enter.copy : [...opts].sort((a, b) => value(b) - value(a))[0];
  if (!pick) return;
  const src = game.objects.get(pick);
  const base = copyBase(src);
  const srcName = characteristics(game, src).name;
  if (spec.tapped) o.tapped = true; // Vesuva
  o.copied = { ...base, front: [...(base.front || []), ...(spec.front || [])], sub: [...(base.sub || []), ...(spec.sub || [])], notLegendary: base.notLegendary || !!spec.notLegendary, ...(spec.cda && { cda: spec.cda }), ...(spec.noLegendRule && { noLegendRule: true }), ...(spec.name && { name: spec.name }), ...(spec.pt && { pt: spec.pt }), ...(spec.activated && { extraActivated: structuredClone(spec.activated) }), ...(spec.vehicle && { vehicle: spec.vehicle }) };
  // "When you do, exile that card." (Superior Spider-Man)
  if (spec.exileCopied) (game.pendingTriggers ||= []).push({ source: o.uid, card: o.card, controller: o.controller, name: spec.name, def: { on: 'reflex', text: 'Exile that card.', do: [{ exileYardCard: pick }] }, event: null });
  const isA = (t) => new RegExp(`\\b${t}\\b`).test(characteristics(game, o).type);
  const kw = (spec.keywords || []).filter((k) => !k.if || isA(k.if)).map((k) => k.word);
  if (kw.length) o.copied.keywords = [...(o.copied.keywords || []), ...kw];
  if (spec.triggers?.length) o.copied.extraTriggers = structuredClone(spec.triggers); // "and it has 'When this creature becomes the target …'" (triggers.js)
  if (spec.vanishing) lateVanish(game, o, spec.vanishing); // Flesh Duplicate
  for (const c of spec.counters || []) if (!c.if || isA(c.if)) { const n = c.n === 'X' ? x : c.n; if (n) putCounters(game, o, c.kind, n, o.controller); }
  game.emit('clone', { uid: o.uid, text: `${game.playerName(o.controller)}'s ${game.cardNameByRef(o.card)} entered as a copy of ${srcName}.` }, { by: null, manual: false });
}

// "except it has vanishing 3 if that creature doesn't have vanishing"; one that has it enters with the time counters its own number says
function lateVanish(game, o, n) {
  const own = /^Vanishing(?: (\d+))?/m.exec(characteristics(game, o).text || '');
  if (!own) o.copied.keywords = [...(o.copied.keywords || []), 'vanishing'];
  const k = own ? Number(own[1] || 0) : n;
  if (k) putCounters(game, o, 'time', k, o.controller);
}

// What copying `src` copies: what it is itself a copy of, else its card (or token) and face.
const copyBase = (src) => (copyOf(src) ? structuredClone(copyOf(src)) : { card: src.card, token: src.token ? structuredClone(src.token) : null, face: src.face || 0 });

// "This artifact becomes a copy of target artifact … until end of turn" (Mirage Mirror), "… until your
// next turn" (Shapesharer), or for good (Mirrorform): `o` shows what `src` is (a permanent, or a card in a
// graveyard or exile), with the exceptions: { until: 'eot' | 'yourTurn' | null, keywords, notLegendary,
// pt: [p, t], name, front: [types added] }.
export function becomeCopy(game, o, src, spec = {}, pid = o.controller) {
  const base = copyBase(src);
  const copy = { ...base, front: [...(base.front || []), ...(spec.front || [])], notLegendary: base.notLegendary || !!spec.notLegendary,
    ...(spec.sub?.length && { sub: [...(base.sub || []), ...spec.sub] }), ...(spec.keywords?.length && { keywords: [...(base.keywords || []), ...spec.keywords] }), ...(spec.pt && { pt: spec.pt }), ...(spec.name && { name: spec.name }),
    ...(spec.triggers?.length && { extraTriggers: structuredClone(spec.triggers) }), ...(spec.activated?.length && { extraActivated: structuredClone(spec.activated) }) }; // "except it has this ability" (Sunfrill Imitator, Shadow Kin)
  const srcName = src.zone === 'battlefield' ? characteristics(game, src).name : game.cardName(src);
  if (spec.until === 'eot') o.temp.copied = copy;
  else if (spec.until === 'yourTurn') (o.untilTurn ||= []).push({ pid, copied: copy });
  else o.copied = copy;
  const when = spec.until === 'eot' ? ' until end of turn' : spec.until === 'yourTurn' ? ` until ${game.playerName(pid)}'s next turn` : '';
  return `${game.cardName({ ...o, temp: {}, untilTurn: null, copied: null })} became a copy of ${srcName}${when}`;
}

// "As this enters, choose a creature type." (a script's `chooseType`; `isChosenType`: "This creature is
// the chosen type in addition to its other types"): the player's pick (`enter.type`), else the
// creature type their cards have most.
const NOT_SUBTYPE = /^(Creature|Artifact|Enchantment|Land|Planeswalker|Instant|Sorcery|Battle|Legendary|Basic|Snow|Token|Tribal|Kindred|World)$/;
export function creatureTypesOf(game, pid) {
  const count = new Map();
  for (const z of ['library', 'hand', 'battlefield', 'graveyard', 'command', 'exile']) {
    for (const u of zoneList(game, z, pid)) {
      const card = game.card(game.objects.get(u)?.card);
      const line = String(card?.faces?.[0]?.type ?? card?.type ?? '');
      if (!/\bCreature\b/.test(line) || !line.includes('—')) continue;
      for (const w of line.split('—')[1].trim().split(/\s+/)) if (w && !NOT_SUBTYPE.test(w)) count.set(w, (count.get(w) || 0) + 1);
    }
  }
  return [...count.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([t]) => t);
}
export const cleanType = (t) => { const w = String(t || '').trim(); return /^[A-Za-z][A-Za-z'-]{0,24}$/.test(w) && !NOT_SUBTYPE.test(w[0].toUpperCase() + w.slice(1)) ? w[0].toUpperCase() + w.slice(1) : null; };
// "As this land enters, choose a basic land type. This land is the chosen type." (Multiversal Passage): the pick
// (`enter.type`), else the type of the colour their cards want most
const BASIC_TYPES = { W: 'Plains', U: 'Island', B: 'Swamp', R: 'Mountain', G: 'Forest' };
function chooseLandTypeOnEntry(game, o, enter) {
  if (!scriptOf(game, o)?.chooseLandType) return;
  const wants = Object.fromEntries(Object.keys(BASIC_TYPES).map((c) => [c, 0]));
  for (const z of ['hand', 'library']) for (const u of zoneList(game, z, o.controller)) for (const m of (game.card(game.objects.get(u).card)?.cost || '').matchAll(/\{([WUBRG])\}/g)) wants[m[1]] += 1;
  const type = Object.values(BASIC_TYPES).includes(enter?.type) ? enter.type : BASIC_TYPES[Object.keys(wants).reduce((a, b) => (wants[b] > wants[a] ? b : a))];
  o.chosenType = type; o.addTypes = [type];
  game.emit('chooseType', { uid: o.uid, type, text: `${game.playerName(o.controller)} chose ${type} for ${game.cardName(o)}.` }, { by: null, manual: false });
}
function chooseTypeOnEntry(game, o, enter) {
  const s = scriptOf(game, o);
  if (!s?.chooseType) return;
  const few = Array.isArray(s.chooseType) ? s.chooseType : null, best = creatureTypesOf(game, o.controller), named = cleanType(enter?.type); // "choose Elemental, Elf, Faerie, …" (Eclipsed Realms)
  const type = few ? (few.includes(named) ? named : best.find((t) => few.includes(t)) || few[0]) : named || best[0] || 'Human';
  o.chosenType = type;
  if (s.isChosenType) o.addTypes = [type];
  game.emit('chooseType', { uid: o.uid, type, text: `${game.playerName(o.controller)} chose ${type} for ${game.cardName(o)}.` }, { by: null, manual: false });
}

// "As this artifact enters, choose artifact, creature, enchantment, instant, or sorcery." (Cloud Key): the one named,
// else the one most of its controller's cards have
const KEY_TYPES = ['Artifact', 'Creature', 'Enchantment', 'Instant', 'Sorcery'];
function chooseCardTypeOnEntry(game, o, enter) {
  if (!scriptOf(game, o)?.chooseCardType) return;
  const many = (t) => [...game.objects.values()].filter((x) => x.owner === o.controller && x.uid !== o.uid && new RegExp(`\\b${t}\\b`).test(game.card(x.card)?.type || '')).length;
  o.chosenCardType = KEY_TYPES.includes(enter?.cardType) ? enter.cardType : typeof scriptOf(game, o).chooseCardType === 'string' ? scriptOf(game, o).chooseCardType : [...KEY_TYPES].sort((a, b) => many(b) - many(a))[0];
  game.emit('chooseType', { uid: o.uid, type: o.chosenCardType, text: `${game.playerName(o.controller)} chose ${o.chosenCardType.toLowerCase()} for ${game.cardName(o)}.` }, { by: null, manual: false });
}

// One zoneChange event, with the card's identity and uids only for those who could see it
// on the side they could see it.
function emitZoneChange(game, old, obj, from, to, before, by) {
  const g = game;
  const after = obj ? { public: canSee(g, obj, null), seers: seersOf(g, obj) } : { public: false, seers: [] };
  const whose = g.playerName(old.owner);
  const where = (z) => (z === 'library' ? `${whose}'s library` : z === 'hand' ? `${whose}'s hand` : z === 'graveyard' ? `${whose}'s graveyard` : z === 'command' ? 'the command zone' : z === 'battlefield' ? 'the battlefield' : z === 'stack' ? 'the stack' : 'exile');
  const pos = to === 'library' ? (obj && zoneList(g, 'library', obj.owner)[0] === obj.uid ? 'the top of ' : 'the bottom of ') : '';
  const line = (name) => `${g.playerName(by)} moved ${name} from ${where(from)} to ${pos}${where(to)}${obj ? '' : ' (a token: it ceases to exist)'}${obj?.faceDown ? ' face down' : ''}.`;
  const name = g.cardName(old);
  const cardPublic = before.public || after.public;
  const fields = { from, to, owner: old.owner };
  const priv = [];
  if (cardPublic) Object.assign(fields, { card: old.card, token: old.token ? old.token.name : undefined, text: line(name) });
  else {
    fields.text = line(obj?.faceDown ? 'a face-down card' : 'a card');
    const seers = [...new Set([...before.seers, ...after.seers])];
    if (seers.length) priv.push({ to: seers, fields: { card: old.card, text: line(name) } });
  }
  if (before.public) fields.uid = old.uid; else if (before.seers.length) priv.push({ to: before.seers, fields: { uid: old.uid } });
  if (obj) { if (after.public) fields.newUid = obj.uid; else if (after.seers.length) priv.push({ to: after.seers, fields: { newUid: obj.uid } }); }
  else fields.newUid = null;
  g.emit('zoneChange', fields, { by, priv });
}

// Hidden-zone order is secret, so after a shuffle every card gets a fresh uid (old peeks and reveals
// of library cards point at nothing).
export function shuffleLibrary(game, pid) {
  const lib = zoneList(game, 'library', pid);
  const fresh = lib.map((uid) => {
    const o = game.objects.get(uid);
    game.objects.delete(uid);
    o.uid = game.newUid(); o.revealedTo = []; o.revealUntil = 0;
    game.objects.set(o.uid, o);
    return o.uid;
  });
  game.shuffle(fresh);
  lib.splice(0, lib.length, ...fresh);
  if (game.phase === 'playing') (game.trig ||= []).push({ type: 'libraryShuffled', pid, player: pid }); // "Whenever a spell or ability causes its controller to shuffle" (Widespread Panic)
}

// Draw n: top of library to hand. The drawer is told which cards; everyone else only how many.
// a bestowed spell that still has something to enchant enters as an Aura; else as a creature (rule 702.103e)
const enterBestowed = (spell) => !spell.bestowFizzled;
// Mill: the top n cards of a library into its owner's graveyard; the cards as they ended up. One that shuffles itself back in
// instead (Blightsteel Colossus) goes last, as shuffling gives the library's cards new uids.
export function millCards(game, pid, n) {
  // "If an opponent would mill one or more cards, they mill that many cards plus four instead." (The Water Crystal)
  // (twice that many first: Bruvac)
  if (n > 0) n = n * millTimes(game, pid) + allStatics(game).reduce((k, s) => k + (s.opponentsMillMore && s.controller !== pid ? s.opponentsMillMore : 0), 0);
  const back = (u) => { const o = game.objects.get(u); return game.card(o.card) && scriptOf(game, o)?.shuffleIntoLibrary ? 1 : 0; };
  return zoneList(game, 'library', pid).slice(0, n).sort((a, b) => back(a) - back(b))
    .map((u) => game.objects.get(u) && moveObject(game, game.objects.get(u), 'graveyard', { by: null, quiet: true }).obj).filter(Boolean);
}
export function drawCards(game, pid, n, { by = pid, quiet = false, source = null } = {}) {
  const lib = zoneList(game, 'library', pid);
  const drawn = [];
  // "Each opponent can't draw more than one card each turn" (Narset, Parter of Veils)
  const cap = allStatics(game).filter((s) => s.opponentsDrawMax != null && s.controller !== pid).reduce((m, s) => Math.min(m, s.opponentsDrawMax), Infinity);
  // "If you would draw a card except the first one you draw in each of your draw steps, draw two cards instead." (Teferi's Ageless Insight)
  const twice = 2 ** allStatics(game).filter((s) => s.doubleDraws && s.controller === pid).length - 1;
  let extra = 0;
  for (let i = 0; i < n; i++) {
    if (cap !== Infinity && (game.turn?.drawn?.[pid] || 0) >= cap) break;
    // "If you would draw a card while your library has no cards in it, you win the game instead." (Jace, Wielder of Mysteries)
    if (!lib.length && allStatics(game).some((s) => s.drawEmptyWins && s.controller === pid)) { game.winFor(pid); break; }
    if (!lib.length) { game.playerById(pid).drewFromEmpty = true; break; }
    // Dredge, chosen ahead of this draw (triggers.js activate): mill N, and that card comes back instead
    const back = game.playerById(pid).dredge && game.objects.get(game.playerById(pid).dredge);
    if (game.playerById(pid).dredge) delete game.playerById(pid).dredge;
    const mills = back?.zone === 'graveyard' && back.owner === pid ? Number(/^Dredge (\d+)/m.exec(game.card(back.card)?.text || '')?.[1]) : 0;
    if (mills && lib.length >= mills) {
      for (let k = 0; k < mills; k++) moveObject(game, game.objects.get(lib[0]), 'graveyard', { by, quiet: true });
      const name = game.cardName(back);
      moveObject(game, back, 'hand', { by, quiet: true });
      game.emit?.('note', { text: `${game.playerName(pid)} dredged ${name} (milled ${mills}).` }, { by: null, manual: false });
      continue;
    }
    // "If you would draw a card, you may instead choose land or nonland and reveal cards from the top of your library until you reveal a
    // card of the chosen kind" (Pavel Chekov): as its controller last said (p.seekKind)
    const seek = game.playerById(pid).seekKind;
    if (seek && allStatics(game).some((s) => s.seekKind && s.controller === pid)) {
      const fits = (u) => /\bLand\b/.test(game.card(game.objects.get(u).card)?.type || '') === (seek === 'land'), k = lib.findIndex(fits), shown = lib.slice(0, k < 0 ? lib.length : k + 1), hit = k < 0 ? null : shown.at(-1);
      game.emit?.('reveal', { pid, text: `${game.playerName(pid)} revealed ${shown.map((u) => game.cardName(game.objects.get(u))).join(', ')} instead of drawing.` }, { by: null, manual: false });
      if (hit) moveObject(game, game.objects.get(hit), 'hand', { by, quiet: true });
      const rest = shown.filter((v) => v !== hit); game.shuffle(rest);
      for (const u of rest) moveObject(game, game.objects.get(u), 'library', { by: null, quiet: true, index: -1 });
      continue;
    }
    // Notion Thief: an opponent's draw, except the first in each of their draw steps, is the thief's controller's instead
    const thief = allStatics(game).find((s) => s.stealDraws && s.controller !== pid);
    const firstInDrawStep = game.turn?.step === 'draw' && game.turn.active === pid && !game.turn.drawStepDrew?.[pid];
    if (game.turn?.step === 'draw' && game.turn.active === pid) (game.turn.drawStepDrew ||= {})[pid] = true;
    if (extra > 0) extra--; else if (twice && !firstInDrawStep) { extra = twice; n += twice; }
    if (thief && !firstInDrawStep && !game.playerById(thief.controller)?.lost) { drawCards(game, thief.controller, 1, { by, quiet, source: { source: thief.source } }); continue; }
    // "If a player would draw a card, that player exiles the top card of one of their opponents' libraries face down instead" (Shared Fate):
    // the opponent with the most cards left, without asking in the middle of a draw
    const fate = allStatics(game).find((s) => s.sharedFate);
    if (fate) {
      const foe = game.players.filter((q) => q.id !== pid && !q.lost && zoneList(game, 'library', q.id).length).sort((a, b) => zoneList(game, 'library', b.id).length - zoneList(game, 'library', a.id).length)[0];
      const { obj: x } = foe ? moveObject(game, game.objects.get(zoneList(game, 'library', foe.id)[0]), 'exile', { by, quiet: true, faceDown: true }) : {};
      if (x) { Object.assign(x, { faceDown: true, revealedTo: [pid], exiledWith: fate.source, playableBy: { pid, turn: game.turn?.number, whileExiled: true, whileSource: fate.source } }); game.emit?.('note', { text: `${game.playerName(pid)} exiled the top card of ${game.playerName(foe.id)}'s library face down instead of drawing.` }, { by: null, manual: false }); }
      continue;
    }
    // "If you would draw a card, exile the top card of your library face down instead." (Asmodeus the Archfiend)
    const contract = allStatics(game).find((s) => s.drawsExiled && s.controller === pid);
    if (contract) { const { obj: x } = moveObject(game, game.objects.get(lib[0]), 'exile', { by, quiet: true, faceDown: true }); if (x) x.exiledWith = contract.source; continue; }
    const { obj } = moveObject(game, game.objects.get(lib[0]), 'hand', { by, quiet: true });
    drawn.push(obj);
    if (obj && game.turn) obj.drawnTurn = game.turn.number; // "cards in your hand drawn this turn" (Sylvan Library)
    const nth = game.turn ? ((game.turn.drawn ||= {})[pid] = (game.turn.drawn[pid] || 0) + 1) : 0;
    if (nth === 1 && obj && (/^Miracle /m.test(game.card(obj.card)?.text || '') || allStatics(game).some((s) => s.grantMiracle && s.controller === pid))) obj.miracle = game.turn.number; // miracle: castable for its cost this turn
    (game.trig ||= []).push({ type: 'cardDrawn', pid, nth, ...(firstInDrawStep && { drawStep: true }) }); // "Whenever a player draws a card" (one each); nth: their how-manyth this turn
  }
  noteDrawn(game, pid, drawn.length, source); // a quiet draw too (opening hands aren't counted: tally.js)
  if (!quiet) {
    const who = game.playerName(pid);
    const short = (drawn.length < n ? ` (the library ran out after ${drawn.length})` : '') + (by && by !== pid ? ` (${game.playerName(by)}'s doing)` : '');
    const text = `${who} drew ${drawn.length === 1 ? 'a card' : `${drawn.length} cards`}${short}.`;
    game.emit('draw', { pid, n: drawn.length, text }, {
      by, priv: [{ to: [pid], fields: { uids: drawn.map((o) => o.uid), cards: drawn.map((o) => o.card), text: `${who} drew ${drawn.map((o) => game.cardName(o)).join(', ') || 'nothing'}${short}.` } }],
    });
  }
  return drawn;
}

// A fresh-state reset for permanents at a turn boundary: damage and until-end-of-turn effects wear off.
// A permanent changes controller ("gain control of target creature"). `until`: 'eot' gives it back at
// end of turn; `link`: the uid of the permanent it stays with ("for as long as you control ~"); neither:
// for good. It's summoning sick for its new controller, and leaves combat.
export function setController(game, o, pid, { until = null, link = null } = {}) {
  if (o.controller === pid) return false;
  const from = o.stolen?.from ?? o.controller;
  o.controller = pid;
  o.summoningSick = true;
  o.attacking = null; o.attackPerm = null; o.blocking = null; o.blocked = false;
  if (until || link) o.stolen = { from: from === pid ? o.owner : from, until, link };
  else delete o.stolen;
  if (o.stolen && o.stolen.from === pid) delete o.stolen;
  // a creature it stole with "for as long as you control ~" goes back now that ~ changed hands
  releaseControl(game, (x) => x.stolen?.link === o.uid && x.controller !== pid);
  return true;
}
// Control taken for a while goes back to who had it (or its owner, if they've left the game).
export function releaseControl(game, which) {
  for (const uid of [...game.zones.battlefield]) {
    const x = game.objects.get(uid);
    if (!x?.stolen || !which(x)) continue;
    const back = game.playerById(x.stolen.from);
    delete x.stolen;
    const to = back && !back.lost ? back.id : x.owner;
    if (x.controller === to) continue;
    x.controller = to;
    x.summoningSick = true;
    x.attacking = null; x.attackPerm = null; x.blocking = null; x.blocked = false;
    game.emit('control', { uid: x.uid, to, text: `${game.cardName(x)} goes back to ${game.playerName(to)}.` }, { by: null, manual: false });
  }
}

export function clearEndOfTurn(game) {
  // "until end of turn" kept on the player as an emblem (Sorin, Vampire Lord's −8; Saheeli, the Gifted's +1)
  for (const p of game.players || []) if (p.emblems?.some((e) => e.untilEot)) p.emblems = p.emblems.filter((e) => !e.untilEot);
  releaseControl(game, (x) => x.stolen.until === 'eot' || (x.stolen.until?.pid === game.turn?.active && (game.turn?.number ?? 0) > x.stolen.until.after)); // 'eot', or { pid, after }: "until the end of your next turn"
  for (const uid of game.zones.battlefield) {
    const o = game.objects.get(uid);
    o.damage = 0; o.deathtouched = false; o.temp = { pt: null, keywords: [] }; o.attacking = null; o.attackPerm = null; o.blocking = null; o.blocked = false; o.blockOrder = 0;
  }
}

// A library search ({ search: { type, anyOf?, n, to, tapped?, untapIfLands? } }, by hand too): the cards
// that fit (type: words the type line must all have; anyOf: one of these), one option per copy up to N
// of each card (two Forests for Cultivate).
const NOT_CREATURE_TYPE = /^(?:Creature|Land|Artifact|Enchantment|Planeswalker|Instant|Sorcery|Battle|Legendary|Basic|Snow|Equipment|Aura|Vehicle|Saga|Shrine|Curse|Rune|Class|Room|Case|Arcane|Trap|Lesson|Adventure|Food|Clue|Treasure|Map|Plains|Island|Swamp|Mountain|Forest|Desert|Gate|Cave|Locus|Lair|Town|Sphere|Spacecraft|Planet)$/;
// Dune Chanter: "land cards you own that aren't on the battlefield are Deserts in addition to their other types"
export const landsAreDeserts = (game, pid) => allStatics(game).some((s) => s.landCardsAreDeserts && s.controller === pid);
export const searchDepth = (game, pid) => Math.min(Infinity, ...allStatics(game).filter((s) => s.opponentsSearchTop && s.controller !== pid).map((s) => s.opponentsSearchTop));
export function searchOptions(game, pid, spec, zone = 'library') {
  // "a basic Plains card or a creature card with mana value 1 or less" (Starfield Shepherd): { either: [spec, spec], label }
  if (spec.either) return spec.either.flatMap((s) => searchOptions(game, pid, { n: spec.n, ...s }, zone)).filter((o, i, all) => all.findIndex((x) => x.value === o.value) === i);
  const n = spec.n ?? 1;
  const words = String(spec.type || '').split(/\s+/).filter(Boolean);
  const PT = [['powerLe', 0, -1], ['powerGe', 0, 1], ['toughLe', 1, -1], ['toughGe', 1, 1]].filter(([k]) => spec[k] != null);
  // "If an opponent would search a library, that player searches the top four cards of that library instead." (Aven Mindcensor)
  const top = zone === 'library' ? searchDepth(game, pid) : Infinity;
  const fits = zoneList(game, zone, pid).slice(0, top).filter((u) => {
    const card = game.card(game.objects.get(u).card), line = card?.type || '';
    // a changeling is every creature type, in a library too
    const is = (w) => new RegExp(`\\b${w}\\b`).test(line) || (w === 'Desert' && /\bLand\b/.test(line) && landsAreDeserts(game, pid)) || (!NOT_CREATURE_TYPE.test(w) && (card?.keywords || []).some((k) => /^changeling$/i.test(k)));
    return words.every(is) && (!spec.anyOf || spec.anyOf.some(is)) && (!spec.makesMana || makesMana(card))
      && (!spec.named || game.card(game.objects.get(u).card)?.name === spec.named) // "a card named Nissa's Chosen"
      && (spec.mvLe == null || manaValueOf(game, game.objects.get(u)) <= spec.mvLe) // "with mana value X or less"
      && (spec.mvGe == null || manaValueOf(game, game.objects.get(u)) >= spec.mvGe)
      && (!spec.colorless || !(card?.colors || card?.faces?.[0]?.colors || []).length) // "a colorless creature card" (Conduit of Ruin)
      && (!spec.keyword || [...(card?.keywords || []), ...(card?.faces?.[0]?.keywords || [])].some((k) => k.toLowerCase() === spec.keyword)) // "a card with flash"
      && (!spec.without || !new RegExp(`\\b${spec.without}\\b`).test(line)) // "a nonlegendary card" (Unmarked Grave)
      && (!spec.permanent || !/\b(Instant|Sorcery)\b/.test(line)) // "a permanent card"
      && ((!PT.length && spec.ptGe == null && spec.ptLe == null) || ((pt) => pt && PT.every(([k, i, d]) => d * (pt[i] - spec[k]) >= 0)
        && (spec.ptGe == null || Math.max(...pt) >= spec.ptGe) && (spec.ptLe == null || Math.min(...pt) <= spec.ptLe))(printedPt(game, u))) // "with power or toughness 6 or greater" (Rootless Yew)
      && (!spec.costIn || spec.costIn.includes(card?.cost || card?.faces?.[0]?.cost || '')) // "with mana cost {0} or {1}" (Urza's Saga)
      && (spec.mvEq == null || manaValueOf(game, game.objects.get(u)) === spec.mvEq) // "with mana value equal to …" (Vivien on the Hunt)
      && (!spec.colorsAny || (game.card(game.objects.get(u).card)?.colors || []).some((c) => spec.colorsAny.includes(c))); // "a blue or black creature card" (Kaito Shizuki's emblem)
  });
  const seen = new Map();
  const key = (u) => (spec.diffNames ? game.cardName(game.objects.get(u)) : game.objects.get(u).card); // "with different names": one option per name
  const cap = spec.diffNames ? 1 : n;
  return fits.filter((u) => { const c = key(u); const k = seen.get(c) || 0; if (k >= cap) return false; seen.set(c, k + 1); return true; })
    .map((u) => ({ value: u, label: game.cardName(game.objects.get(u)), card: game.objects.get(u).card }));
}
const printedPt = (game, u) => { const c = game.card(game.objects.get(u).card), pt = c?.faces?.[0]?.pt || c?.pt; return pt ? pt.map((x) => parseInt(x, 10) || 0) : null; };
export const searchWords = (spec) => {
  const n = spec.n ?? 1;
  if (spec.label) return spec.label;
  if (spec.named) return `a card named ${spec.named}`;
  let what = spec.anyOf ? [String(spec.type || '').toLowerCase(), spec.anyOf.join(', ').replace(/, ([^,]+)$/, ' or $1')].filter(Boolean).join(' ') : String(spec.type || 'card').toLowerCase();
  if (spec.colorsAny) what = `${spec.colorsAny.map((c) => ({ W: 'white', U: 'blue', B: 'black', R: 'red', G: 'green' })[c]).join(' or ')} ${what}`;
  if (spec.permanent) what = 'permanent';
  const stat = [['power', 'power'], ['tough', 'toughness'], ['pt', 'power or toughness'], ['mv', 'mana value']].flatMap(([k, w]) => ['Le', 'Ge'].filter((x) => spec[k + x] != null).map((x) => ` with ${w} ${spec[k + x]} or ${x === 'Le' ? 'less' : 'greater'}`)).join('');
  const mv = stat + (spec.mvEq != null ? ` with mana value ${spec.mvEq}` : '') + (spec.diffNames ? ' with different names' : '');
  const card = what === 'card' ? 'card' : `${what} card`;
  return n > 1 ? `up to ${n} ${card}s${mv}` : `${/^[aeiou]/i.test(card) ? 'an' : 'a'} ${card}${mv}`;
};
// The cards found go where the search says (to: 'hand', 'battlefield', 'top' of the library after the
// shuffle, or a list: the first onto the battlefield, the next into the hand); then the library is shuffled.
// "You control your opponents while they're searching their libraries." (Opposition Agent): the newest one an opponent of `pid` controls
export const searchAgent = (game, pid) => allStatics(game).filter((s) => s.controlsSearches && s.controller !== pid).at(-1) || null;
export const searcherOf = (game, pid) => searchAgent(game, pid)?.controller ?? pid; // who makes the choices of pid's search
// A card `pid` found in their own library goes where the search says, or into exile for the Agent's controller to play. { obj, taken }
export function foundMove(game, pid, o, to, opts = {}) {
  const agent = o.zone === 'library' && o.owner === pid ? searchAgent(game, pid) : null;
  if (!agent) return moveObject(game, o, to, opts);
  const { obj } = moveObject(game, o, 'exile', { by: null, quiet: true });
  if (obj) {
    Object.assign(obj, { exiledWith: agent.source, playableBy: { pid: agent.controller, turn: game.turn?.number, whileExiled: true, anyMana: true } });
    game.emit('exile', { uid: obj.uid, text: `${game.playerName(pid)} exiled ${game.cardName(obj)}: ${game.playerName(agent.controller)} may play it (${game.cardName(game.objects.get(agent.source))}).` }, { by: null, manual: false });
  }
  return { obj: null, old: o, taken: obj };
}
export function searchPut(game, pid, spec, answer) {
  const p = game.playerById(pid);
  const n = spec.n ?? 1;
  const fits = new Set(searchOptions(game, pid, { ...spec, n: 99 }).map((o) => o.value));
  let picks = (answer || []).slice(0, n).map((u) => u && game.objects.get(u)).filter((o) => o && o.zone === 'library' && o.owner === pid && fits.has(o.uid));
  if (spec.diffNames) { const names = new Set(); picks = picks.filter((o) => { const k = game.cardName(o); if (names.has(k)) return false; names.add(k); return true; }); }
  // "basic land cards that share a land type" (Myriad Landscape): drop picks that share none with the first
  if (spec.shareType && picks.length > 1) {
    const types = (o) => ['Plains', 'Island', 'Swamp', 'Mountain', 'Forest'].filter((t) => new RegExp(`\\b${t}\\b`).test(game.card(o.card)?.type || ''));
    const first = types(picks[0]);
    picks = [picks[0], ...picks.slice(1).filter((o) => types(o).some((t) => first.includes(t)))];
  }
  // "Search your library for a card" (Demonic Tutor) doesn't reveal it, so the log doesn't name it; one that asks for a kind of card does
  const nameOf = (o, to) => (/^(?:a card|up to \d+ cards)$/.test(searchWords(spec)) && (to === 'hand' || to === 'top') ? 'a card' : game.cardName(o));
  const found = [];
  const top = [];
  game.lastFound = [];
  const agent = searchAgent(game, pid);
  picks.forEach((o, i) => {
    if (agent) { foundMove(game, pid, o); found.push(`${game.cardName(o)} into exile`); return; }
    const to = Array.isArray(spec.to) ? spec.to[Math.min(i, spec.to.length - 1)] : spec.to || 'hand';
    if (to === 'top') { top.push(o); return; }
    const { obj } = moveObject(game, o, to, { by: null, quiet: true, controller: pid });
    if (obj && to === 'battlefield' && spec.tapped) obj.tapped = true;
    if (obj && to === 'battlefield') game.lastFound.push(obj.uid);
    if (obj && to === 'battlefield' && spec.animate) obj.animated = { ...spec.animate, pt: [...spec.animate.pt] }; // Nissa, Worldwaker: "Those lands become 4/4 Elemental creatures"
    if (obj && to === 'battlefield' && spec.untapIfLands) {
      const lands = game.zones.battlefield.filter((u) => { const x = game.objects.get(u); return x.controller === pid && /\bLand\b/.test(characteristics(game, x).type); }).length;
      if (lands >= spec.untapIfLands) obj.tapped = false;
    }
    found.push(`${nameOf(o, to)}${to === 'battlefield' ? ` onto the battlefield${obj?.tapped ? ' tapped' : ''}` : to === 'hand' ? ' into their hand' : to === 'graveyard' ? ' into their graveyard' : ''}`);
  });
  shuffleLibrary(game, pid);
  // "then shuffle and put that card on top"
  for (const o of top) {
    const lib = zoneList(game, 'library', pid);
    lib.splice(lib.indexOf(o.uid), 1);
    lib.unshift(o.uid);
    found.push(`${nameOf(o, 'top')} on top of their library`);
  }
  return found.length ? `${p.name} searched their library: ${found.join(', ')}` : `${p.name} searched their library and found nothing`;
}

// Graveyard cards by hand ("return target permanent card with mana value 3 or less from your graveyard
// to the battlefield", "return all Zombie creature cards …"): { any, all, non, mvLe } read from the
// card's type line (hand-actions.js graveyardCards), from your graveyard or every graveyard.
export function graveyardOptions(game, pid, spec, whose = 'you') {
  const pids = whose === 'you' ? [pid] : game.players.map((x) => x.id);
  const has = (line, w) => new RegExp(`\\b${w}\\b`, 'i').test(line);
  return pids.flatMap((id) => zoneList(game, 'graveyard', id)).filter((u) => {
    const o = game.objects.get(u);
    const c = game.card(o.card);
    const line = String(c?.faces?.[0]?.type || c?.type || '');
    if (spec.any?.length && !spec.any.some((w) => has(line, w))) return false;
    if (spec.all?.some((w) => !has(line, w))) return false;
    if (spec.non?.some((w) => has(line, w))) return false;
    if (spec.mvLe != null && (c?.mv ?? 0) > spec.mvLe) return false;
    return true;
  }).map((u) => ({ value: u, label: game.cardName(game.objects.get(u)), card: game.objects.get(u).card }));
}
export function graveyardPut(game, pid, act, picks) {
  const ok = new Set(graveyardOptions(game, pid, act.cards, act.whose).map((x) => x.value));
  const names = [];
  for (const u of picks.slice(0, act.n || 1)) {
    const o = game.objects.get(u);
    if (!o || !ok.has(u)) continue;
    const name = game.cardName(o);
    if (act.to === 'top') { moveObject(game, o, 'library', { by: pid, quiet: true, index: 0 }); names.push(name); continue; }
    const { obj } = moveObject(game, o, act.to, { by: pid, quiet: true, ...(act.to === 'battlefield' && { controller: pid }) });
    if (obj && act.tapped) obj.tapped = true;
    names.push(name);
  }
  const where = act.to === 'hand' ? 'to their hand' : act.to === 'top' ? 'on top of their library' : `onto the battlefield${act.tapped ? ' tapped' : ''}`;
  return names.length ? `${game.playerName(pid)} put ${names.join(', ')} from a graveyard ${where}` : `${game.playerName(pid)} took nothing from the graveyard`;
}

// "If that spell is countered this way, exile it instead of putting it into its owner's graveyard" (Reject):
// the countered card, now on top of its owner's graveyard, goes to exile
export function exileCountered(game, spell) {
  if (spell.ability || game.objects.get(spell.uid)?.zone === 'stack') return;
  const yard = zoneList(game, 'graveyard', spell.owner);
  const top = yard.length ? game.objects.get(yard[yard.length - 1]) : null;
  if (top && top.card === spell.card) moveObject(game, top, 'exile', { by: null, quiet: true });
}
