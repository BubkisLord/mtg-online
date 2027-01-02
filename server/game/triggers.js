// Triggers, choices and state-based actions (DESIGN.md "Card scripting"): what happens between
// actions without anyone clicking.
//
// Things that can trigger something are recorded as they happen in `game.trig` (zones.js records
// moves onto and off the battlefield; casting, attacking and steps record themselves). `settle()`
// runs after every action, every resolution and every step:
//   1. state-based actions: creatures with lethal damage or 0 toughness die, planeswalkers with no
//      loyalty go, the legend rule, Auras with nothing to enchant;
//   2. the recorded events are matched against triggered abilities (card scripts and keywords), and
//      each trigger goes on the stack as an ability object, active player's first (so theirs
//      resolve last). A trigger that needs a choice (which target, "you may") asks its controller.
// While anyone has a choice to make, the stack waits and the turn doesn't move.
//
// A choice: { id, pid, kind, prompt, options: [{ value, label, card? }], min, max, resume }.
// Its controller answers with the `choose` action.
import { rand } from './util.js';
import { noteLife } from './tally.js';
import { abilityIf, equipFree, riotGranted, graveCostCards, trackSpeed } from './abilities.js';
import { GameError } from './errors.js';
import { moveObject, newObject, removeObject, zoneList, searchPut, graveyardPut, exileCountered } from './zones.js';
import { runEffect, EFFECTS, regenStops, orHand } from './effects.js';
import { characteristics, scriptOf, lostAbilities, faceOf, hasKeyword, allStatics, ringBearerOf, withStaticsMemo, devotionTo } from './layers.js';
import { withSlots } from './target-slots.js';
import { legalTargets, targetCount, xTargets, oneYard, oneEach, targetName, targetWord, pickTargets, slotTargets, canTarget } from './targets.js';
import { matches, countOf, handCardFits, withAmounts, manaValueOf } from './targets-filter.js';
import { triggersAgainFor } from './effects-widen2.js';
import { staticsOf } from './statics.js';
import { noteCast, lossTimes } from './effects-widen3.js';
import { widen4Chosen } from './effects-widen4.js';
import { anyColorPips, sacOk, equipAnyTime } from './effects-widen6.js';
import { again7, stateTriggers, anyColorHere } from './effects-widen7.js';
import { widen8Triggers } from './effects-widen8.js';
import { twinCopies, widen9Triggers } from './effects-widen9.js';
import { widen10Triggers, fitsSlots, slotFill, withinSum } from './effects-widen10.js';
import { widen11Triggers, unlockDoor } from './effects-widen11.js';
import { widen12Triggers, printedPower } from './effects-widen12.js';
import { batchBNotes, loyaltyLimit } from './effects-batch-b.js';
import { batchENotes, lengPicked, lengPut } from './effects-batch-e.js';
import { colorsLess } from './effects-widen13.js';
import { loadedIf, loadedTriggers, zoneAbilities, foreignAbilities, loadedLess } from './effects-loaded.js';
import { nornStops, nornAgain, spendAmong, countersAmong, blackByLife } from './effects-widen5.js';
import { putCounters, playerCountersAfter } from './counters.js';
import { KEYWORDS } from '../cards/keywords.js';
import { moreTriggers, checkMore, trackTapped } from './triggers-more.js';
import { scriptByName } from '../cards/registry.js';
import { demonstrated, copyTargeted } from './demonstrate.js';
import { noteBend } from './effects-bend.js';
import { preconTriggers, chooseAuraHost, sameMvPair } from './effects-precon.js';
import { precon2Triggers, mayRevealed, xFodderOf } from './effects-precon2.js';
import { laneCTriggers } from './effects-lanec.js';
import { borrowedActivated, borrowedTriggers } from './borrowed.js';
import { dungeonsSba, venture as ventureStep } from './dungeons.js';

// A battle with no defence left is defeated (rule 704.5v); a Siege then casts its back face.
const DEFEATED = 'is defeated';
export const isSiege = (game, o) => { const c = game.card(o?.card); return !!c && c.faces?.length > 1 && /\bSiege\b/.test(c.faces[0]?.type || c.type || ''); };
import { parseCost, solve, manaSources, waterbenders, waterHelp, waterPay, pickSources, sourcesFor, applyPayment, poolFor, costText, isLandType, payLife, timingProblem, sorceryProblem, castFaces, splitSecond } from './mana.js';

const MAX_SETTLE = 50;
// A creature cast for its blitz cost has "When this creature dies, draw a card."
const BLITZ = { on: 'dies', text: 'Blitz: draw a card.', do: [{ draw: 1 }] };
// Riot gained from somewhere else (Domri, Chaos Bringer's mana): "enters with your choice of a +1/+1 counter or haste"
const RIOT = { on: 'etb', text: 'Riot (This creature enters with your choice of a +1/+1 counter or haste.)', modes: [
  { text: 'A +1/+1 counter', do: [{ addCounter: 1, to: 'self' }] },
  { text: 'Haste', do: [{ keepKeyword: 'haste', to: 'self' }] },
] };
export const record = (game, ev) => { (game.trig ||= []).push(ev); };
// Untap one permanent, saying so ("Whenever this creature becomes untapped")
export function untapOne(game, o) { if (o?.tapped) { o.tapped = false; record(game, { type: 'untapped', uid: o.uid, controller: o.controller }); } }

// ---------------- the scripts of an object ----------------
// Triggered abilities of a permanent (from its card and its keywords) or of a card by name (a card
// that just died: its last known face).
// The Ring's second, third and fourth abilities (the first is in layers.js and combat.js).
const RING_TRIGGERS = [
  { on: 'attacks', text: 'Whenever your Ring-bearer attacks, draw a card, then discard a card.', do: [{ draw: 1 }, { discard: 1 }] },
  { on: 'blockedBy', text: "Whenever your Ring-bearer becomes blocked by a creature, that creature's controller sacrifices it at end of combat.", do: [{ sacrificeAtEndCombat: 'blocker' }] },
  { on: 'combatDamagePlayer', text: 'Whenever your Ring-bearer deals combat damage to a player, each opponent loses 3 life.', do: [{ loseLife: 3, to: 'eachOpponent' }] },
];
export function triggersOf(game, o) { return triggersOfObj(game, o); }
const GHOSTFORM = { on: 'leaves', text: 'When this creature dies or is put into exile, return it to its owner’s hand and create a 1/1 white Spirit creature token with flying.', do: [{ ghostformReturn: true }] };
// a granted keyword's cost or number comes with it: 'ward {2}', 'firebending 4'
function keywordTriggers(k) {
  const f = /^firebending (\d+)$/.exec(k);
  if (f) return KEYWORDS.firebending.triggers.map((t) => ({ ...t, do: [{ firebend: Number(f[1]) }] }));
  return (KEYWORDS[k] || KEYWORDS[k.replace(/ (?:\{.*|\d+)$/, '')])?.triggers || [];
}
function triggersOfObj(game, o) {
  const out = [];
  const script = scriptOf(game, o);
  for (const t of script?.triggers || []) out.push({ ...t, from: 'card' });
  for (const t of o.gainedTriggers || []) out.push({ ...t, from: 'granted' }); // for as long as it stays (Carnage, Symbiote Spider-Man)
  for (const t of o.copied?.extraTriggers || []) out.push({ ...t, from: 'card' }); // a clone's added ability (Phantasmal Image)
  if (o.zone === 'battlefield') out.push(...borrowedTriggers(game, o)); // Koh, the Face Stealer
  if (o.zone === 'battlefield') for (const t of o.temp?.triggers || []) out.push({ ...t, from: 'granted' }); // until end of turn (backup)
  // granted by a static: Other creatures have "Whenever this creature attacks, you may have it fight Grothama" ('$granter': the static's permanent)
  if (o.zone === 'battlefield') for (const st of allStatics(game)) {
    if (!st.grantTriggers || (st.source === o.uid && !st.selfToo) || !matches(game, st.filter, o, { controller: st.controller, source: st.source })) continue;
    for (const t of st.grantTriggers) out.push(JSON.parse(JSON.stringify({ ...t, from: 'granted' }).replaceAll('"$granter"', JSON.stringify(st.source))));
  }
  // the Ring's abilities, on its bearer (RING in effects.js: tempting raises the level)
  if (o.zone === 'battlefield' && ringBearerOf(game, o.controller) === o.uid) out.push(...RING_TRIGGERS.slice(0, Math.max(0, (game.playerById(o.controller).ring.level || 0) - 1)).map((t) => ({ ...t, from: 'the Ring' })));
  if (o.zone === 'battlefield') for (const k of characteristics(game, o).keywords) for (const t of keywordTriggers(k)) if (!t.printed || t.printed.test(faceOf(game, o).text || '')) out.push(withKeywordN({ ...t, from: k, ...(/^ward \{/.test(k) && { do: t.do.map((e) => (e.ward ? { ward: k } : e)) }) }, faceOf(game, o).text, k)); // 'ward {2}' granted by an Aura
  return out;
}
// A keyword with a number ("Bushido 2", "Afflict 3", "Afterlife 1", "Toxic 2"): "$N" in its effects is that number,
// read from the card's text (1 when it isn't there, as for a granted keyword)
function withKeywordN(t, text, k) {
  if (!t.n) return t;
  const n = Number(/ (\d+)$/.exec(k)?.[1] || new RegExp(`^${k} (\\d+)`, 'mi').exec(text || '')?.[1] || 1); // granted: 'annihilator 2'
  return JSON.parse(JSON.stringify(t).replaceAll('"$N"', String(n)).replaceAll('$N', String(n)));
}
function triggersOfCard(game, cardRef, face = 0) {
  const card = game.card(cardRef);
  if (!card) return [];
  const name = card.faces?.[face]?.name || card.name;
  return (scriptByName(name, card) || scriptByName(card.name, card))?.triggers || [];
}

// ---------------- state-based actions ----------------
// A Saga's chapter ability that hasn't resolved yet: on the stack, waiting to go there, or a
// lore event not yet looked at.
function sagaBusy(game, uid) {
  if (game.zones.stack.some((u) => { const s = game.objects.get(u); return s?.ability?.source === uid && s.ability.def?.on === 'chapter'; })) return true;
  if ((game.pendingTriggers || []).some((t) => t.source === uid)) return true;
  if ((game.trig || []).some((ev) => (ev.type === 'lore' && ev.uid === uid) || (ev.type === 'move' && ev.newUid === uid))) return true;
  return (game.choices || []).some((c) => JSON.stringify(c.resume || {}).includes(uid));
}

// Commanders (rule 903.9): one that died, was exiled, or went to its owner's hand or library may go to the command zone. It
// reached the other zone first, so what triggers on it dying still does.
const returnsWhenDies = (game, o) => o.diedAs != null && triggersOfCard(game, o.card, o.diedAs).some((t) => [t.on].flat().includes('dies') && !t.who && (t.do || []).some((e) => e.returnDiedTransformed || e.returnDied === true || /^battlefield/.test(e.returnDied || '')));
function askCommanders(game) {
  const moved = game.cmdMoved || [];
  if (!moved.length) return;
  game.cmdMoved = [];
  const at = { graveyard: 'in the graveyard', exile: 'in exile', hand: 'in your hand', library: 'in your library' };
  for (const uid of moved) {
    const o = game.objects.get(uid);
    if (!o || !at[o.zone] || !game.playerById(o.owner) || game.playerById(o.owner).lost) continue; // back in play already (a flicker)
    const name = game.cardName(o);
    // it would come back by itself (Ojer Axonil): only from the graveyard, so that comes first and the question says so
    const comesBack = o.zone === 'graveyard' && returnsWhenDies(game, o);
    ask(game, comesBack
      ? { pid: o.owner, kind: 'commander', prompt: `${name} died. Its own ability brings it back, but only if it stays in the graveyard.`, options: [{ value: 'stay', label: 'Leave it there, so it comes back' }, { value: 'command', label: 'Command zone (it doesn’t come back)' }], min: 1, max: 1, resume: { uid, name, comesBack } }
      : { pid: o.owner, kind: 'commander', prompt: `Send ${name} to the command zone?`, options: [{ value: 'command', label: 'Command zone' }, { value: 'stay', label: `Leave it ${at[o.zone]}` }], min: 1, max: 1, resume: { uid, name } });
  }
}

// "As this creature enters, choose a player." (Stuffy Doll): { choosePlayer: true }, asked before anything else happens; o.chosenPlayer
function askPlayerChoice(game) {
  for (const u of game.zones.battlefield) {
    const o = game.objects.get(u);
    if (!o || o.chosenPlayer || o.faceDown || !scriptOf(game, o)?.choosePlayer || game.choices?.some((c) => c.resume?.what === 'player' && c.resume.uid === u)) continue;
    const seats = playersFrom(game, o.controller), all = [...seats.slice(1), seats[0]];
    ask(game, { pid: o.controller, kind: 'widen4', source: u, prompt: `${game.cardName(o)}: choose a player.`, options: all.map((id) => ({ value: id, label: game.playerName(id) })), min: 1, max: 1, resume: { what: 'player', uid: u } });
  }
}

// "Whenever an Aura you control becomes attached to a creature you control" (Siona): an attachment that is new since the last
// look is recorded as an 'attached' event
function noteAttachments(game) {
  const first = !game.attachSeen, seen = game.attachSeen || {}, now = {}; // the first look (a game loaded from disk) only takes note
  for (const u of game.zones.battlefield) {
    const o = game.objects.get(u);
    if (!o?.attachedTo) continue;
    now[u] = o.attachedTo;
    if (!first && seen[u] !== o.attachedTo) record(game, { type: 'attached', uid: u, host: o.attachedTo, controller: o.controller });
  }
  // … and one that ended while the Aura or Equipment stayed: 'unattached' (Grafted Exoskeleton)
  for (const [u, host] of Object.entries(seen)) if (now[u] !== host && game.objects.get(u)?.zone === 'battlefield') record(game, { type: 'unattached', uid: u, host, controller: game.objects.get(u).controller });
  game.attachSeen = now;
}
function sba(game) {
  askCommanders(game);
  askPlayerChoice(game);
  noteAttachments(game);
  let changed = false;
  const dead = [];
  const gone = [];
  // Combat damage can still be adjusted until the damage step ends (combat.js): those creatures die
  // when it does (leaveDamageStep), not before.
  const d = game.combat?.damage;
  const adjustable = game.turn?.step === 'damage' && d && !d.final ? d.creatures : {};
  // every permanent's characteristics, read with the statics worked out once (nothing below changes them)
  const chars = withStaticsMemo(game, () => new Map(game.zones.battlefield.map((u) => [u, characteristics(game, game.objects.get(u))])));
  const lost = lostAbilities(game); // nothing in the loop below moves a permanent or an Aura
  for (const uid of [...game.zones.battlefield]) {
    const o = game.objects.get(uid);
    if (!o || o.zone !== 'battlefield') continue; // an umbra armor Aura destroyed earlier in this pass
    const c = chars.get(uid);
    // Fealty to the Realm left (or moved): its control effect ends
    if (o.fealtyFrom != null && !game.zones.battlefield.some((u) => { const x = game.objects.get(u); return x?.attachedTo === o.uid && (scriptOf(game, x, lost)?.static || []).some((s) => s.monarchControls); })) { o.controller = o.fealtyFrom; delete o.fealtyFrom; }
    if (c.creature && c.toughness != null) {
      if (c.toughness <= 0) { gone.push([o, 'has 0 toughness']); continue; }
      if (!adjustable[uid] && (o.damage >= c.toughness || (o.deathtouched && o.damage > 0)) && !c.keywords.has('indestructible')) {
        if (o.counters?.shield > 0) { o.counters.shield -= 1; if (!o.counters.shield) delete o.counters.shield; } else if (regenStops(game, o)) { game.emit('regenerate', { uid, text: `${game.cardName(o)} regenerated (tapped, damage removed, out of combat).` }, { by: null, manual: false }); changed = true; } else { dead.push(o); continue; }
      }
    }
    if (/\bPlaneswalker\b/.test(c.type) && (o.counters.loyalty || 0) <= 0 && o.loyaltySet) { gone.push([o, 'has no loyalty left']); continue; }
    // "When Garruk has two or fewer loyalty counters on him, transform him." (a state trigger, done at once)
    const tal = !o.face && scriptOf(game, o, lost)?.transformAtLoyalty;
    if (tal != null && o.loyaltySet && (o.counters.loyalty || 0) <= tal && (game.card(o.card)?.faces?.length || 0) > 1) { o.face = 1; game.emit('transform', { uid: o.uid, face: 1, text: `${game.cardName(o)} transformed (${o.counters.loyalty} loyalty).` }, { by: null, manual: false }); changed = true; }
    // a battle with no defence left is defeated; one with no protector goes too (rule 704.5v, 704.5w)
    if (/\bBattle\b/.test(c.type) && !/\bPlaneswalker\b/.test(c.type) && o.defenseSet && (o.counters.defense || 0) <= 0) { gone.push([o, DEFEATED]); continue; }
    if (/\bBattle\b/.test(c.type) && o.defenseSet && o.protector === null) { gone.push([o, 'has no protector left']); continue; }
    // "When you control no Islands, sacrifice this creature." (Dandân, the sea serpents): a script's sacrificeWhenNone
    const swn = scriptOf(game, o, lost)?.sacrificeWhenNone;
    const swnCount = swn ? game.zones.battlefield.filter((u) => { const x = game.objects.get(u); return x.controller === o.controller && matches(game, swn.filter, x, { controller: o.controller, source: o.uid }); }).length : 0;
    if (swn && (swn.atLeast ? swnCount >= swn.atLeast : !swnCount)) { gone.push([o, swn.atLeast ? `is sacrificed: its controller controls ${swnCount} ${swn.label}` : `is sacrificed: its controller controls no ${swn.label}`]); continue; } // atLeast: "When you control seven or more Thrulls" (Endrek Sahr)
    // a Saga with as many lore counters as its last chapter, and no chapter ability of its own
    // waiting or on the stack, is sacrificed (rule 714.4)
    const saga = scriptOf(game, o, lost)?.saga;
    if (saga && (o.counters?.lore || 0) >= saga.last && !sagaBusy(game, o.uid)) { gone.push([o, 'has finished its last chapter']); continue; }
    if (o.bestowed && !game.zones.battlefield.includes(o.attachedTo)) { delete o.bestowed; o.attachedTo = null; changed = true; continue; } // it's a creature again
    if (/\bAura\b/.test(c.type) && o.attachedTo && !game.zones.battlefield.includes(o.attachedTo)) { gone.push([o, 'is attached to nothing']); continue; }
    if (o.attachedTo && !game.zones.battlefield.includes(o.attachedTo)) { o.attachedTo = null; changed = true; }
    // rule 704.5n: Equipment on something that is no longer a creature (a Vehicle at end of turn) comes off
    if (o.attachedTo && !o.faceDown && /\bEquipment\b/.test(c.type) && !characteristics(game, game.objects.get(o.attachedTo)).creature) { o.attachedTo = null; changed = true; }
    if (o.attachedTo && !o.faceDown && /\bClue\b/.test(c.type) && !/\b(Aura|Equipment|Fortification)\b/.test(c.type)) { o.attachedTo = null; changed = true; } // no longer an Equipment (Armed with Proof has left)
  }
  if (dead.length) {
    const names = dead.map((o) => game.cardName(o));
    for (const o of dead) moveObject(game, o, 'graveyard', { by: null, quiet: true });
    game.emit('dies', { uids: dead.map((o) => o.uid), text: `${names.join(', ')} ${dead.length === 1 ? 'dies' : 'die'} (lethal damage).` }, { by: null, manual: false });
    changed = true;
  }
  for (const [o, why] of gone) {
    const { obj } = moveObject(game, o, 'graveyard', { by: null, quiet: true });
    game.emit('sba', { uid: o.uid, text: `${game.cardName(o)} ${why}, so it goes to the graveyard.` }, { by: null, manual: false });
    // a Siege: "When it's defeated, exile it, then you may cast it transformed without paying its mana cost"
    if (obj && why === DEFEATED && isSiege(game, obj)) (game.trig ||= []).push({ type: 'defeated', uid: obj.uid, card: obj.card, controller: o.controller });
    changed = true;
  }
  // The legend rule: two legendary permanents with one name and one controller: they keep one.
  if (!game.choices?.some((c) => c.kind === 'legend')) {
    const seen = new Map();
    // nothing above changed the board: the characteristics read at the top still hold
    const same = !changed && !dead.length && !gone.length;
    withStaticsMemo(game, () => {
      for (const uid of game.zones.battlefield) {
        const o = game.objects.get(uid);
        const c = (same && chars.get(uid)) || characteristics(game, o);
        if (!/\bLegendary\b/.test(c.type) || o.faceDown) continue;
        if (staticsOf(game, o.controller).some((s) => s.noLegendRule && (s.noLegendRule === true || matches(game, s.noLegendRule, o, { controller: o.controller }))) || [...game.zones.battlefield].some((u) => { const x = game.objects.get(u); return x.controller === o.controller && x.copied?.noLegendRule; })) continue; // Sakashima of a Thousand Faces
        const key = `${o.controller}|${c.name}`;
        (seen.get(key) || seen.set(key, []).get(key)).push(uid);
      }
    });
    for (const [key, uids] of seen) {
      if (uids.length < 2) continue;
      const pid = key.split('|')[0];
      ask(game, { pid, kind: 'legend', prompt: `Legend rule: keep which ${game.cardName(game.objects.get(uids[0]))}? The other goes to the graveyard.`, options: uids.map((u) => ({ value: u, label: game.cardName(game.objects.get(u)) })), min: 1, max: 1, resume: { uids } });
      changed = true;
      break;
    }
  }
  if (dungeonsSba(game)) changed = true; // a dungeon's last room done: it's completed
  return changed;
}

// Life lost this turn (spectacle) and creatures died this turn (morbid), read from what changed.
function track(game) {
  if (game.phase !== 'playing') return;
  for (const p of game.players) {
    if (p.timeOut?.life != null) p.life = p.timeOut.life; // Teferi's Protection: "your life total can't change"
    if (game.turn?.noLifeLoss && p.lastLife != null && p.life < p.lastLife) p.life = p.lastLife; // Everybody Lives!
    if (p.lifeLock?.turn === game.turn?.number) p.life = p.lifeLock.life; // Flare of Fortitude: until end of turn
    if (p.lastLife != null && p.life < p.lastLife) p.life -= (p.lastLife - p.life) * (lossTimes(game, p.id) - 1); // Bloodletter of Aclazotz
    noteLife(game, p, p.lastLife != null ? Math.max(0, p.life - p.lastLife) : 0);
    if (p.lastLife != null && p.life < p.lastLife) { p.lostLifeThisTurn = true; p.lifeLostThisTurn = (p.lifeLostThisTurn || 0) + (p.lastLife - p.life); record(game, { type: 'lifeLoss', pid: p.id, n: p.lastLife - p.life }); } // how much: Lolth, Spider Queen's emblem
    // "Whenever you gain life": a rise since the last look (lifelink, gain effects)
    if (p.lastLife != null && p.life > p.lastLife && !p.lost) { p.lifeGainedThisTurn = (p.lifeGainedThisTurn || 0) + (p.life - p.lastLife); record(game, { type: 'lifeGain', pid: p.id, n: p.life - p.lastLife }); }
    p.lastLife = p.life;
  }
  // "Whenever one or more loyalty counters are removed from ~" (Chandra, Fire Artisan): a drop since the last look
  for (const u of game.zones.battlefield) {
    const o = game.objects.get(u), l = o?.counters?.loyalty;
    if (l == null) continue;
    if (o.lastLoyalty != null && l < o.lastLoyalty) record(game, { type: 'loyaltyRemoved', uid: u, n: o.lastLoyalty - l, controller: o.controller, card: o.card, face: o.face });
    o.lastLoyalty = l;
  }
  trackSpeed(game); // "Start your engines!" (abilities.js)
  trackTapped(game, record); // "Whenever ~ becomes tapped" (triggers-more.js)
  // "Whenever an artifact you control becomes tapped" (Tezzeret, Betrayer of Flesh's emblem): a tap since the last look
  const wanted = game.players.some((p) => (p.emblems || []).some((em) => (em.triggers || []).some((t) => t.on === 'artifactYouControlTapped')));
  if (!wanted) { game.tappedArtifacts = null; return; }
  const now = new Set(game.zones.battlefield.filter((u) => { const o = game.objects.get(u); return o.tapped && /\bArtifact\b/.test(characteristics(game, o).type); }));
  for (const u of now) if (game.tappedArtifacts && !game.tappedArtifacts.includes(u)) record(game, { type: 'artifactTapped', uid: u, pid: game.objects.get(u).controller });
  game.tappedArtifacts = [...now];
}

// ---------------- matching events to triggers ----------------
const turnOf = (game) => game.turn?.active;

// Matching an event to triggers only reads the game, so the statics are worked out once for a batch of events
// and each permanent's triggered abilities once (2,000 tokens entering used to take minutes).
function collect(game, ev) { return withStaticsMemo(game, () => collectNow(game, ev, new Map())); }
function collectNow(game, ev, memo) {
  if (ev.attached?.length) ev.attachedAs = ev.attached.map((u) => { const l = game.leftNow?.get(u), o = l?.snap || game.objects.get(u); return o && { uid: u, kind: /\bAura\b/.test(characteristics(game, o).type) ? 'Aura' : /\bEquipment\b/.test(characteristics(game, o).type) ? 'Equipment' : '', by: o.controller }; }).filter(Boolean); // "if it was enchanted", "… that were attached to it"
  const triggersOf = (g, o) => { let t = memo.get(o); if (!t) memo.set(o, (t = triggersOfObj(g, o))); return t; };
  const out = [];
  const add = (src, card, controller, t, event) => out.push({ source: src, card, controller, def: t, event });
  const field = game.zones.battlefield.map((u) => game.objects.get(u));
  // emblems' triggered abilities ("Whenever you cast a spell, this emblem deals 5 damage …"): each acts
  // as a source with no permanent (uid null), controlled by the player who has it
  // (a trigger stamped with a turn, "until end of turn" (emblemThisTurn), acts only during that turn)
  const emblems = [];
  for (const p of game.players || []) for (const em of p.lost ? [] : p.emblems || []) for (const t of em.triggers || []) if (t.turn == null || t.turn === game.turn?.number) emblems.push({ x: { uid: null, controller: p.id, emblem: true }, card: em.card, t: { ...t, emblem: em.from } });
  // cards in graveyards whose triggered abilities work from there ("Landfall — … you may return this card from your
  // graveyard to the battlefield": Bloodghast; Nether Traitor), seen as their owner's, once per event
  let graveCache = null;
  const grave = () => graveCache ??= (game.players || []).flatMap((p) => zoneList(game, 'graveyard', p.id).map((u) => game.objects.get(u)))
    .filter((g) => g && g.uid !== ev.newUid).map((g) => ({ o: { ...g, controller: g.owner }, ts: triggersOfCard(game, g.card, g.face || 0).filter((t) => t.fromGraveyard) })).filter((x) => x.ts.length);
  // Eminence (Edgar Markov, Inalla): a commander's triggers marked `eminence` work from the command zone too
  let commandCache = null;
  const command = () => commandCache ??= (game.players || []).filter((p) => !p.lost).flatMap((p) => zoneList(game, 'command', p.id).map((u) => game.objects.get(u)))
    .filter((c) => c?.isCommander).map((c) => ({ o: { ...c, controller: c.owner }, ts: triggersOfCard(game, c.card, c.face || 0).filter((t) => t.eminence) })).filter((x) => x.ts.length);
  const each = (on, fn) => {
    for (const { o, ts } of command()) for (const t of ts) if (t.on === on && fn(o, t)) add(o.uid, o.card, o.owner, t, ev);
    for (const o of field) for (const t of triggersOf(game, o)) if (t.on === on && !t.fromGraveyard && fn(o, t)) add(o.uid, o.card, o.controller, t, ev);
    for (const { o, ts } of grave()) for (const t of ts) if (t.on === on && on !== 'etb' && on !== 'youCastSpell' && fn(o, t)) add(o.uid, o.card, o.owner, t, ev);
    for (const e of emblems) if (e.t.on === on && fn(e.x, e.t)) add(null, e.card, e.x.controller, e.t, ev);
  };
  // "Whenever another Dragon you control enters", "Whenever equipped creature dies", "Whenever a
  // creature you control deals combat damage to a player": a trigger with `who` (a filter read from
  // the trigger's permanent, or 'equipped' / 'enchanted') watches other objects; with `orSelf` ("~
  // or another Zombie") its own too. `x` is what the event is about (for "dies": how it was).
  const watchers = (on, x, attached = null) => {
    for (const { o, ts } of command()) for (const t of ts) if (t.on === on && t.who && matches(game, t.who, x, { controller: o.owner, source: o.uid })) add(o.uid, o.card, o.owner, t, { ...ev, subject: x.uid, subjectController: x.controller });
    for (const o of field) {
      if (o.uid === x.uid) continue; // its own triggers: below
      for (const t of triggersOf(game, o)) {
        if (t.on !== on || !t.who || t.fromGraveyard) continue;
        const hit = t.who === 'equipped' || t.who === 'enchanted'
          ? (attached ? attached.includes(o.uid) : o.attachedTo === x.uid)
          : matches(game, t.who, x, { controller: o.controller, source: o.uid });
        if (hit) add(o.uid, o.card, o.controller, t, { ...ev, subject: x.uid, subjectController: x.controller });
      }
    }
    if (on !== 'etb') for (const { o, ts } of grave()) for (const t of ts) if (t.on === on && t.who && !['equipped', 'enchanted'].includes(t.who) && matches(game, t.who, x, { controller: o.owner, source: o.uid })) add(o.uid, o.card, o.owner, t, { ...ev, subject: x.uid, subjectController: x.controller });
    for (const e of emblems) if (e.t.on === on && e.t.who && !['equipped', 'enchanted'].includes(e.t.who) && matches(game, e.t.who, x, { controller: e.x.controller, source: null })) add(null, e.card, e.x.controller, e.t, { ...ev, subject: x.uid, subjectController: x.controller });
    // an Aura that went to the graveyard with it, before triggers were looked at (Angelic Destiny):
    // its "When enchanted creature dies" still triggers (look back in time, rule 603.10a)
    for (const u of attached || []) {
      const left = game.leftNow?.get(u);
      if (!left || game.zones.battlefield.includes(u)) continue;
      for (const t of triggersOfCard(game, left.card, left.face)) if (t.on === on && (t.who === 'equipped' || t.who === 'enchanted')) add(left.newUid || u, left.card, left.controller, t, { ...ev, subject: x.uid, subjectController: x.controller });
    }
  };
  // "Whenever your commander enters" on the commander itself: only when it is a commander
  // orSelf 'fits': "one or more creatures you control with flying attack" counts this one when it is such a creature
  const own = (t, x) => !t.who || (t.orSelf === 'fits' ? !!x?.zone && matches(game, t.who, x, { controller: x.controller, source: x.uid }) : t.orSelf && (t.orSelf !== 'commander' || !!x?.isCommander));
  if (ev.type === 'move') {
    if (ev.to === 'battlefield') {
      const o = game.objects.get(ev.newUid);
      // "When this enters": from its own script, even if it has already left again.
      const mine = o ? triggersOf(game, o) : triggersOfCard(game, ev.card, ev.face);
      for (const t of mine) if (t.on === 'etb' && own(t, o)) add(ev.newUid, ev.card, ev.controller, t, { ...ev, subject: ev.newUid });
      // riot gained from mana spent on it (Domri, Chaos Bringer): the choice as it enters
      if (o?.riot || riotGranted(game, o)) add(ev.newUid, ev.card, ev.controller, RIOT, { ...ev, subject: ev.newUid }); // riotGranted: Rhythm of the Wild (abilities.js)
      // a Saga enters with a lore counter: its chapter I (and any it starts past; read ahead: only the chapter chosen)
      if (o) for (const t of mine) if (t.on === 'chapter' && t.chapter <= (o.counters?.lore || 0) && t.chapter >= (o.readAhead || 0)) add(ev.newUid, ev.card, ev.controller, t, { ...ev, subject: ev.newUid });
      if (o) watchers('etb', o);
      // "Whenever a Dragon you control enters, you may pay {R}. If you do, return this card from your graveyard
      // to your hand" (Spit Flame): a trigger with fromGraveyard works from its owner's graveyard
      if (o) for (const pl of game.players || []) for (const u of zoneList(game, 'graveyard', pl.id)) {
        const g = game.objects.get(u);
        if (g) for (const t of triggersOfCard(game, g.card, g.face || 0)) if (t.on === 'etb' && t.fromGraveyard && t.who && matches(game, t.who, o, { controller: g.owner, source: g.uid })) add(g.uid, g.card, g.owner, t, { ...ev, subject: o.uid, subjectController: o.controller });
      }
      each('landYouControlEnters', (x) => ev.land && x.controller === ev.controller);
      // "Whenever you create a token" (one per token; `filter`: "a Food token")
      if (ev.from == null && ev.token && o) each('youCreateToken', (x, t) => x.controller === ev.controller && (!t.filter || matches(game, t.filter, o, { controller: x.controller, source: x.uid })));
      each('creatureEnters', (x, t) => ev.creature && (!t.filter || t.filter !== 'you' || x.controller === ev.controller));
    }
    // "When ~ leaves the battlefield" (its own trigger, read from what it was)
    if (ev.from === 'battlefield' && ev.to !== 'battlefield') {
      for (const t of ev.token ? ev.tokenScript?.triggers || [] : triggersOfCard(game, ev.card, ev.face)) if (t.on === 'leaves' && own(t)) add(ev.oldUid, ev.card, ev.controller, t, { ...ev, subject: ev.oldUid });
      for (const t of ev.snap?.gainedTriggers || []) if (t.on === 'leaves' || (t.on === 'dies' && ev.to === 'graveyard')) add(ev.oldUid, ev.card, ev.controller, t, { ...ev, subject: ev.oldUid }); // given to it for as long as it stays (Serra Paragon, Hofri Ghostforge)
      // "Whenever a creature token (you control) leaves the battlefield" (Twilight Drover, Zurgo Stormrender): read from how it was
      if (ev.snap) watchers('leaves', ev.snap, ev.attached);
      if (ev.snap && ev.to === 'exile') watchers('exiledFromBattlefield', ev.snap); // "Whenever a creature is exiled from the battlefield" (Soulherder)
    }
    // revolt ("if a permanent left the battlefield under your control this turn"); "if a Food entered the battlefield under your control this turn"
    if (ev.from === 'battlefield' && ev.to !== 'battlefield' && game.turn) (game.turn.leftUnder ||= {})[ev.controller] = true;
    // "Whenever a card is put into your graveyard from anywhere" (Tamiyo, the Moon Sage's emblem)
    // "Whenever one or more cards are put into exile from your library and/or your graveyard" (Laelia): a batch trigger
    if (ev.to === 'exile' && (ev.from === 'library' || ev.from === 'graveyard') && !ev.token) each('cardsExiledFromYours', (x) => x.controller === (ev.owner ?? ev.controller));
    // "Whenever a creature card is put into an opponent's graveyard from their library" (Undead Alchemist)
    if (ev.to === 'graveyard' && ev.from === 'library' && !ev.token && ev.newUid) each('cardMilledOpponent', (x, t) => (ev.owner ?? ev.controller) !== x.controller && (!t.filter || matches(game, t.filter, game.objects.get(ev.newUid), { controller: x.controller, source: x.uid })));
    if (ev.to === 'exile' && ev.from !== 'exile' && !ev.token) each('cardsExiledYourTurn', (x) => game.turn?.active === x.controller); // Stonebinder's Familiar
    if (ev.to === 'graveyard' && !ev.token && ev.newUid) each('cardToOppYard', (x) => { ev.player ??= ev.owner ?? ev.controller; return x.controller !== (ev.owner ?? ev.controller); }); // Bloodchief Ascension
    if (ev.to === 'graveyard' && !ev.token && ev.newUid) each('cardToYourGraveyard', (x, t) => x.controller === (ev.owner ?? ev.controller) && (!t.fromZone || ev.from === t.fromZone) && (!t.filter || matches(game, t.filter, game.objects.get(ev.newUid), { controller: x.controller, source: x.uid }))); // filter: "a land card" (Skola Grovedancer); fromZone: "from your library" (Hedge Shredder)
    // Syr Konrad: "a creature card is put into a graveyard from anywhere other than the battlefield, or a creature card leaves your graveyard"
    if (!ev.token && ev.newUid && ev.to === 'graveyard' && ev.from !== 'battlefield' && /\bCreature\b/.test(game.card(ev.card)?.type || '')) each('creatureCardToGraveyard', () => true);
    // "Whenever you discard a card, exile that card from your graveyard." (Necropotence): a card only goes from a hand to a graveyard by being discarded
    if (ev.from === 'hand' && ev.to === 'graveyard' && ev.newUid) each('youDiscardCard', (x) => x.controller === ev.owner);
    // "Whenever an opponent discards a creature card" (Waste Not): once per card; `cardType` 'Creature', 'Land' or 'other'
    if (ev.from === 'hand' && ev.to !== 'battlefield' && !ev.token && ev.newUid && (ev.to === 'graveyard' || game.objects.get(ev.newUid)?.madness != null)) each('opponentDiscardsCard', (x, t) => { const line = game.card(ev.card)?.type || ''; return x.controller !== (ev.owner ?? ev.controller) && (!t.cardType ? true : t.cardType === 'other' ? !/\b(Creature|Land)\b/.test(line) : new RegExp(`\\b${t.cardType}\\b`).test(line)); });
    // "When ~ is put into a graveyard from anywhere, …" (Kozilek, Ulamog): its own trigger, its owner's
    if (ev.to === 'graveyard' && !ev.token && ev.newUid) for (const t of triggersOfCard(game, ev.card, 0)) if (t.on === 'selfToGraveyard') add(ev.newUid, ev.card, ev.owner ?? ev.controller, t, { ...ev, uid: ev.newUid });
    // "Whenever an artifact is put into your graveyard from the battlefield" (Daretti's emblem)
    if (ev.from === 'battlefield' && ev.to === 'graveyard' && !ev.token && /\bArtifact\b/.test(game.card(ev.card)?.type || '')) each('artifactToYourGraveyard', (x) => x.controller === (ev.owner ?? ev.controller));
    if (ev.to === 'battlefield' && game.turn && game.objects.get(ev.newUid)) {
      const line = characteristics(game, game.objects.get(ev.newUid)).type;
      if (/\bHuman\b/.test(line)) (game.turn.humanEntered ||= {})[ev.controller] = [...(game.turn.humanEntered?.[ev.controller] || []), ev.newUid];
      if (/\bElf\b/.test(line)) (game.turn.elfEntered ||= {})[ev.controller] = [...(game.turn.elfEntered?.[ev.controller] || []), ev.newUid];
    }
    if (ev.to === 'battlefield' && game.turn && game.objects.get(ev.newUid)) ((game.turn.typesEntered ||= {})[ev.controller] ||= []).push(characteristics(game, game.objects.get(ev.newUid)).type); // "if you had an Angel or Berserker enter … this turn"
    if (ev.to === 'battlefield' && ev.token && game.turn) (game.turn.tokenMade ||= {})[ev.controller] = true; // "if you created a token this turn"
    if (ev.to === 'battlefield' && ev.token && ev.from == null && game.turn) (game.turn.tokensMade ||= {})[ev.controller] = (game.turn.tokensMade[ev.controller] || 0) + 1; // "the number of tokens you created this turn" (Thalisse)
    if (ev.to === 'battlefield' && game.turn && game.objects.get(ev.newUid) && /\bFood\b/.test(characteristics(game, game.objects.get(ev.newUid)).type)) (game.turn.foodEntered ||= {})[ev.controller] = true;
    // "Whenever you sacrifice a Food / a token / a permanent" (`filter` read from what it was)
    if (ev.sacrificed && ev.snap) each('youSacrifice', (x, t) => x.controller === ev.controller && (!t.filter || matches(game, t.filter, ev.snap, { controller: x.controller, source: x.uid })));
    // "When this Aura is put into a graveyard from the battlefield, …" (Rancor): any permanent, not only creatures
    if (ev.from === 'battlefield' && ev.to === 'graveyard' && !ev.token) for (const t of triggersOfCard(game, ev.card, ev.face)) if (t.on === 'putIntoGraveyard') add(ev.oldUid, ev.card, ev.controller, t, { ...ev, uid: ev.newUid });
    if (ev.from === 'battlefield' && ev.to === 'graveyard' && ev.token && !ev.card) for (const t of ev.tokenScript?.triggers || []) if (t.on === 'putIntoGraveyard') add(ev.oldUid, null, ev.controller, t, { ...ev, uid: ev.newUid }); // a Wicked Role
    // a ghostform counter's ability (Kaya the Inexorable +1): "When this creature dies or is put into exile, return it to its owner's hand and create a 1/1 white Spirit creature token with flying."
    if (ev.from === 'battlefield' && (ev.to === 'exile' || ev.to === 'graveyard') && ev.creature && ev.snap?.ghostform) add(ev.oldUid, ev.card, ev.controller, GHOSTFORM, { ...ev, uid: ev.newUid });
    if (ev.from === 'battlefield' && ev.to === 'graveyard' && ev.creature) {
      for (const t of ev.token ? ev.tokenScript?.triggers || [] : triggersOfCard(game, ev.card, ev.face)) if (t.on === 'dies' && own(t, { ...ev.snap, controller: ev.controller, uid: ev.oldUid, isCommander: ev.isCommander ?? game.objects.get(ev.newUid)?.isCommander })) add(ev.oldUid, ev.card, ev.controller, t, { ...ev, subject: ev.oldUid });
      for (const k of ev.keywords || []) for (const t of KEYWORDS[k]?.dies || []) add(ev.oldUid, ev.card, ev.controller, withKeywordN(t, game.card(ev.card)?.text, k), ev);
      if (ev.snap?.blitzed) add(ev.oldUid, ev.card, ev.controller, BLITZ, ev);
      each('creatureYouControlDies', (x, t) => x.controller === ev.controller && x.uid !== ev.oldUid && !(t.nontoken && ev.token));
      each('creatureDies', () => true); // "Whenever a creature dies" (Liliana, Defiant Necromancer's emblem)
      each('damagedBySelfDies', (x, t) => (!t.opponents || ev.controller !== x.controller) && (game.turn?.damagedBy?.[ev.oldUid] || []).includes(x.uid)); // "Whenever a creature dealt damage by ~ this turn dies"
      if (ev.snap) watchers('dies', ev.snap, ev.attached);
    } else if (ev.from === 'battlefield' && ev.to === 'graveyard' && ev.snap) watchers('dies', ev.snap, ev.attached); // "another creature or artifact you control dies": a noncreature only matches a filter that names its kind
    // "When the permanent you don't control dies this turn, you gain 2 life." (Devouring Tendrils): a spell's one-turn watch (abilities.js watchDies)
    if (ev.from === 'battlefield' && ev.to === 'graveyard') for (const w of game.turn?.dieWatch || []) if (w.uid === ev.oldUid && w.turn === game.turn.number) add(null, w.card, w.controller, { on: 'dies', text: w.text, do: w.do, ...(w.target && { target: w.target, upTo: w.upTo }) }, ev);
  }
  if (ev.type === 'defeated') {
    const nm = game.card(ev.card)?.name || 'The battle';
    add(ev.uid, ev.card, ev.controller, { on: 'defeated', text: `When ${nm} is defeated, exile it, then you may cast it transformed without paying its mana cost.`, do: [{ castTransformed: true }] }, ev);
  }
  if (ev.type === 'attack') {
    const a = game.objects.get(ev.uid);
    if (a) {
      for (const t of triggersOf(game, a)) if (t.on === 'attacks' && own(t, a) && !(t.first && (a.temp?.attacks || 0) > 1)) add(a.uid, a.card, a.controller, t, { ...ev, subject: a.uid });
      watchers('attacks', a);
    }
    each('creatureYouControlAttacks', (x) => x.controller === ev.controller);
    each('creatureAttacks', (x, t) => (t.turn == null || t.turn === game.turn?.number) && (!t.atYourOpponent || (!ev.defenderPerm && ev.defender != null && ev.defender !== x.controller))); // "Whenever a creature attacks this turn" (Basri, Devoted Paladin −1); `atYourOpponent`: "attack one of your opponents" (Garruk, Curse Breaker −4)
    each('opponentCreatureAttacks', (x) => x.controller !== ev.controller); // "Whenever a creature an opponent controls attacks" (Jace, Architect of Thought)
    // "Whenever a creature attacks you or a planeswalker you control" (Revenge of Ravens)
    // "Whenever a creature attacks you or Tasha" (Tasha, Unholy Archmage +1: t.pw is Tasha)
    each('creatureAttacksYouOrPw', (x, t) => x.controller !== ev.controller && ((!ev.defenderPerm && ev.defender === x.controller) || (t.pw && ev.defenderPerm === t.pw)));
    each('creatureAttacksYou', (x) => x.controller !== ev.controller && (ev.defender === x.controller || (ev.defenderPerm && game.objects.get(ev.defenderPerm)?.controller === x.controller)));
  }
  if (ev.type === 'attackUnblocked') { const o = game.objects.get(ev.uid); if (o) { for (const t of triggersOf(game, o)) if (t.on === 'attacksUnblocked' && own(t, o)) add(o.uid, o.card, o.controller, t, { ...ev, subject: o.uid }); for (const x of game.zones.battlefield.map((u) => game.objects.get(u))) if (x?.attachedTo === o.uid) for (const t of triggersOf(game, x)) if (t.on === 'attachedAttacksUnblocked') add(x.uid, x.card, x.controller, t, { ...ev, subject: o.uid }); } }
  if (ev.type === 'block') {
    const b = game.objects.get(ev.uid);
    if (b) {
      for (const t of triggersOf(game, b)) if (t.on === 'blocks' && (!ev.more || t.blocked) && own(t, b) && (!t.blocked || (game.objects.get(ev.attacker) && matches(game, t.blocked, game.objects.get(ev.attacker), { controller: b.controller, source: b.uid })))) add(b.uid, b.card, b.controller, t, { ...ev, subject: b.uid }); // t.blocked: "blocks a creature with flying"
      if (!ev.more) watchers('blocks', b);
      // "Whenever ~ becomes blocked by a creature" (the Ring-bearer): once per blocker
      const atk = game.objects.get(ev.attacker);
      if (atk) for (const t of triggersOf(game, atk)) if (t.on === 'blockedBy' && (!t.blocked || matches(game, t.blocked, b, { controller: atk.controller, source: atk.uid }))) add(atk.uid, atk.card, atk.controller, t, { ...ev, subject: atk.uid, blocker: b.uid });
      // "Whenever ~ becomes blocked": once, at its first blocker (Bushido, Afflict); the defending player is the blocker's controller
      if (atk && !atk.temp?.becameBlocked) {
        (atk.temp ||= {}).becameBlocked = true;
        for (const t of triggersOf(game, atk)) if (t.on === 'becomesBlocked' && own(t, atk)) add(atk.uid, atk.card, atk.controller, t, { ...ev, subject: atk.uid, blocker: b.uid, defender: b.controller });
        watchers('becomesBlocked', atk); // "Whenever a creature you control becomes blocked"
      }
    }
  }
  // "Whenever you attack": once per combat, for the attacking player's permanents.
  // `filter`: "Whenever one or more artifact creatures you control attack" (Alibou)
  // `atLeast`: "Whenever you attack with two or more non-Gideon creatures" (Gideon, the Oathsworn): that many fit the filter
  if (ev.type === 'attackers') each('youAttack', (x, t) => x.controller === ev.controller && ev.uids.length >= 1 && (!t.exactly || ev.uids.length === t.exactly) && (!t.atLeast || ev.uids.filter((u) => { const a = game.objects.get(u); return a && matches(game, t.filter, a, { controller: x.controller, source: x.uid }); }).length >= t.atLeast) && (!t.filter || ev.uids.some((u) => { const a = game.objects.get(u); return a && matches(game, t.filter, a, { controller: x.controller, source: x.uid }); })));
  if (ev.type === 'untapped') { const o = game.objects.get(ev.uid); ev.player ??= o?.controller ?? ev.controller; each('permanentUntapped', () => true); } // Mesmeric Orb
  if (ev.type === 'untapped') { const o = game.objects.get(ev.uid); if (o && o.zone === 'battlefield') for (const t of triggersOf(game, o)) if (t.on === 'becomesUntapped') add(o.uid, o.card, o.controller, t, ev); }
  // "Whenever an ability of equipped creature is activated, if it isn't a mana ability" (Battlemage's Bracers)
  if (ev.type === 'abilityActivated') { const o = game.objects.get(ev.uid); if (o && o.zone === 'battlefield') watchers('abilityActivated', o); each('youActivate', (x) => x.controller === ev.controller); } // youActivate: Rings of Brighthearth
  if (ev.type === 'otherCounters') each('youPutOtherCounters', (x) => x.controller === ev.by); // on a player, or loyalty and lore as they're paid (All Will Be One)
  // Mirkwood Trapper: "Whenever a player attacks you" / "Whenever a player attacks, if they aren't attacking you"
  if (ev.type === 'attackers' && ev.uids.length) {
    const hit = new Set(ev.uids.map((u) => game.objects.get(u)).filter(Boolean).map((o) => (o.attackPerm ? game.objects.get(o.attackPerm)?.controller : o.attacking)));
    each('playerAttacksYou', (x) => x.controller !== ev.controller && hit.has(x.controller));
    each('playerAttacksNotYou', (x) => x.controller !== ev.controller && !hit.has(x.controller));
    // "Whenever an opponent attacks one or more planeswalkers you control" (Mila, Crafty Companion)
    const walkers = new Set(ev.uids.map((u) => game.objects.get(u)?.attackPerm).filter(Boolean).map((u) => game.objects.get(u)).filter((o) => o && /\bPlaneswalker\b/.test(characteristics(game, o).type)).map((o) => o.controller));
    each('opponentAttacksYourPlaneswalkers', (x) => x.controller !== ev.controller && walkers.has(x.controller));
  }
  // Mangara, Trouble in Pairs: two or more of an opponent's creatures attack you (`walkers`: or planeswalkers you control)
  if (ev.type === 'attackers') {
    const at = ev.uids.map((u) => game.objects.get(u)).filter(Boolean);
    each('opponentAttacksYouTwo', (x, t) => x.controller !== ev.controller && at.filter((o) => (o.attackPerm ? t.walkers && /\bPlaneswalker\b/.test(characteristics(game, game.objects.get(o.attackPerm) || o).type) && game.objects.get(o.attackPerm)?.controller === x.controller : o.attacking === x.controller)).length >= 2);
  }
  // "Whenever one or more creatures you control and/or creature cards in your graveyard are put into exile"
  // (Kaya, Spirits' Justice): a batch trigger; the cards are marked with this settle round so it can offer them
  if (ev.type === 'move' && ev.to === 'exile' && ((ev.from === 'battlefield' && ev.creature) || (ev.from === 'graveyard' && /\bCreature\b/.test(game.card(ev.card)?.type || '')))) {
    const pid = ev.from === 'battlefield' ? ev.controller : ev.owner;
    const obj = ev.newUid && game.objects.get(ev.newUid);
    if (obj) Object.assign(obj, { exileRound: game.trigRound, exiledFrom: pid });
    ev.round = game.trigRound;
    each('yourCreaturesExiled', (x) => x.controller === pid);
  }
  // "Whenever ~ deals combat damage to a player" (and its watchers)
  if (ev.type === 'combatDamagePlayer') {
    const s = game.objects.get(ev.uid);
    if (s) {
      for (const t of triggersOf(game, s)) if (t.on === 'combatDamagePlayer' && own(t, s)) add(s.uid, s.card, s.controller, t, { ...ev, subject: s.uid });
      watchers('combatDamagePlayer', s);
    }
  }
  // a lore counter added to a Saga: each chapter it reaches
  if (ev.type === 'lore') each('chapter', (x, t) => x.uid === ev.uid && t.chapter > ev.from && t.chapter <= ev.to);
  if (ev.type === 'lifeGain') each('youGainLife', (x) => x.controller === ev.pid);
  if (ev.type === 'leftYard' && /\bCreature\b/.test(game.card(ev.card)?.type || '')) each('creatureCardLeavesYourGraveyard', (x) => x.controller === ev.owner); // Syr Konrad
  if (ev.type === 'lifeLoss') each('youLoseLife', (x) => x.controller === ev.pid); // Vilis
  if (ev.type === 'lifeLoss') each('opponentLosesLife', (x) => x.controller !== ev.pid); // Exquisite Blood
  // Chandra, Fire Artisan: her own ability, also when the damage that took the counters off put her into the graveyard
  if (ev.type === 'loyaltyRemoved') { const o = game.objects.get(ev.uid); for (const t of o?.zone === 'battlefield' ? triggersOf(game, o) : triggersOfCard(game, ev.card, ev.face)) if (t.on === 'loyaltyRemoved') add(ev.uid, ev.card, ev.controller, t, ev); }
  if (ev.type === 'spellCountered') each('youCounterSpell', (x) => x.controller === ev.pid); // Baral, Chief of Compliance
  if (ev.type === 'expend') each('youExpend', (x, t) => x.controller === ev.pid && t.expend === ev.n); // "Whenever you expend 4" ({ on: 'youExpend', expend: 4 })
  if (ev.type === 'artifactTapped') each('artifactYouControlTapped', (x) => x.controller === ev.pid);
  // "Whenever an opponent taps an artifact for mana" (Treasure Nabber)
  if (ev.type === 'manaTap' && ev.artifact) each('opponentTapsArtifactForMana', (x) => x.controller !== ev.pid);
  if (ev.type === 'manaTap') { const o = game.objects.get(ev.uid); if (o?.zone === 'battlefield') for (const t of triggersOf(game, o)) if (t.on === 'tappedForMana') add(o.uid, o.card, o.controller, t, ev); } // Forbidden Orchard
  if (ev.type === 'landPlayed') each('youPlayAnotherLand', (x) => x.controller === ev.pid && x.uid !== ev.uid); // City of Traitors
  if (ev.type === 'landPlayed') each('opponentPlaysLand', (x) => x.controller !== ev.pid); // Burgeoning
  if (ev.type === 'landPlayed') { const o = game.objects.get(ev.uid); if (o && matches(game, 'permanent.twoTypes', o, {})) each('youPlayTwoTypes', (x) => x.controller === ev.pid); }
  if (ev.type === 'libraryShuffled') each('playerShuffles', () => true);
  // Hero of Bretagard: "Whenever one or more cards are put into exile from your hand or a spell or ability you control exiles one or more
  // permanents from the battlefield, put that many +1/+1 counters on this creature."
  if (ev.type === 'exiledPermanents') each('yourExiles', (x) => x.controller === ev.pid);
  if (ev.type === 'move' && ev.from === 'hand' && ev.to === 'exile') each('yourExiles', (x) => x.controller === ev.owner);
  if (ev.type === 'crewed') { const o = game.objects.get(ev.uid); if (o?.zone === 'battlefield') for (const t of triggersOf(game, o)) if (t.on === 'becomesCrewed') add(o.uid, o.card, o.controller, t, ev); }
  if (ev.type === 'activatedAbility') each('opponentActivates', (x, t) => x.controller !== ev.pid && (!t.of || (!!game.objects.get(ev.uid) && matches(game, t.of, game.objects.get(ev.uid), { controller: x.controller, source: x.uid })))); // `of`: "of a creature or land" (Runic Armasaur)
  // "Whenever the Ring tempts you"
  if (ev.type === 'voted') each('playersVoted', () => true); // "Whenever players finish voting"
  if (ev.type === 'ringTempts') each('ringTempts', (x) => x.controller === ev.pid);
  if (ev.type === 'dungeonCompleted') each('youCompleteDungeon', (x) => x.controller === ev.pid); // Whenever you complete a dungeon
  if (ev.type === 'transformed') each('transformsInto', (x) => x.uid === ev.uid);
  if (ev.type === 'monstrous') each('monstrous', (x) => x.uid === ev.uid); // "When ~ becomes monstrous"
  // "Whenever you put one or more +1/+1 counters on ~ / on a creature you control"
  if (ev.type === 'countersPut') {
    const x = game.objects.get(ev.uid);
    const fits = (o, t) => t.on === 'countersPut' && (!t.kind || t.kind === ev.kind) && (!t.byYou || ev.by === o.controller) && (!t.reaches || (ev.total >= t.reaches && ev.total - ev.n < t.reaches)); // reaches: "When the tenth +1/+1 counter is put on ~"
    for (const o of field) for (const t of triggersOf(game, o)) {
      if (!fits(o, t) || t.fromGraveyard) continue;
      const hit = t.who ? x && (o.uid !== x.uid || t.orSelf) && matches(game, t.who, x, { controller: o.controller, source: o.uid }) : o.uid === ev.uid;
      if (hit) add(o.uid, o.card, o.controller, t, { ...ev, subject: ev.uid, subjectController: x?.controller });
    }
    // "…, if this card is in your graveyard, you may put this card on top of your library." (Moss-Pit Skeleton)
    for (const { o, ts } of grave()) for (const t of ts) if (fits(o, t) && t.who && x && matches(game, t.who, x, { controller: o.owner, source: o.uid })) add(o.uid, o.card, o.owner, t, { ...ev, subject: ev.uid, subjectController: x.controller });
  }
  if (ev.type === 'scry') each('youScry', (x) => x.controller === ev.pid && ev.n > 0);
  // what the turn remembers for the cards around bending (effects-bend.js), and its triggers
  if (game.turn) {
    const note = (k, pid) => { (game.turn[k] ||= {})[pid] = (game.turn[k][pid] || 0) + 1; };
    if (ev.type === 'discards' && ev.n > 0) note('discarded', ev.pid);
    if (ev.type === 'move' && ev.to === 'battlefield' && ev.land) note('landEntered', ev.controller);
    if (ev.type === 'move' && ev.sacrificed) note('sacrificed', ev.controller);
  }
  if (ev.type === 'searchedLibrary') each('opponentSearches', (x) => x.controller !== ev.pid);
  if (ev.type === 'bend') each('youBend', (x) => x.controller === ev.pid);
  if (ev.type === 'cardDrawn' && !ev.drawStep) each('opponentDrawsExtra', (x) => x.controller !== ev.pid); // Orcish Bowmasters
  if (ev.type === 'cardDrawn' && ev.nth === 2) each('opponentDrawsSecond', (x) => x.controller !== ev.pid);
  if (ev.type === 'discards') each('youDiscard', (x) => x.controller === ev.pid && ev.n > 0); // "one or more cards": once per discard
  if (ev.type === 'discards') for (let i = 0; i < Math.min(ev.n || 0, 20); i++) each('youDiscardEach', (x) => x.controller === ev.pid); // "Whenever you (cycle or) discard a card": once per card
  // Magecraft: "Whenever you cast or copy an instant or sorcery spell" (a copy: Demonstrate, storm)
  if (ev.type === 'copySpell') {
    const spell = game.objects.get(ev.uid);
    each('youCopySpell', (x, t) => x.controller === ev.pid && !!spell && [].concat(t.spell).some((f) => matches(game, f, spell, { source: x.uid, controller: x.controller })));
  }
  if (ev.type === 'attached') {
    const au = game.objects.get(ev.uid), host = game.objects.get(ev.host);
    if (au && host && /\bAura\b/.test(characteristics(game, au).type) && characteristics(game, host).creature) each('auraAttachedYours', (x) => x.controller === au.controller && host.controller === x.controller);
  }
  if (ev.type === 'cast') {
    // Progenitor's Icon: "The next spell of the chosen type you cast this turn can be cast as though it had flash."
    // Mistrise Village: "The next spell you cast this turn can't be countered."
    { const pl = game.playerById(ev.pid), sp = game.objects.get(ev.uid); if (pl?.nextSpellSafe != null && sp && !sp.ability) { if (pl.nextSpellSafe === game.turn?.number) sp.cantCounter = true; delete pl.nextSpellSafe; } }
    { const list = game.turn?.flashNext?.[ev.pid], sp = game.objects.get(ev.uid); if (list?.length && sp && !sp.ability) { const i = list.findIndex((t) => t === '*' || matches(game, `spell.${t}`, sp, { controller: ev.pid })); if (i >= 0) list.splice(i, 1); } }
    if (game.turn) { game.turn.spellsCast = { ...(game.turn.spellsCast || {}), [ev.pid]: ((game.turn.spellsCast || {})[ev.pid] || 0) + 1 }; if (ev.noncreature) game.turn.noncreatureCast = { ...(game.turn.noncreatureCast || {}), [ev.pid]: (Number(game.turn.noncreatureCast?.[ev.pid]) || 0) + 1 }; else game.turn.creatureCast = { ...(game.turn.creatureCast || {}), [ev.pid]: true }; const sp = game.objects.get(ev.uid); if (sp && /\b(?:Instant|Sorcery)\b/.test(characteristics(game, sp).type || '')) game.turn.instantSorceryCast = { ...(game.turn.instantSorceryCast || {}), [ev.pid]: ((game.turn.instantSorceryCast || {})[ev.pid] || 0) + 1 }; } // instantSorceryCast: Ral, Leyline Prodigy
    { const sp = game.objects.get(ev.uid), tl = sp && !sp.ability ? game.card(sp.card)?.type || '' : ''; if (game.turn && /\b(Instant|Sorcery)\b/.test(tl)) sp.instSorcNth = (game.turn.instSorcCast ||= {})[ev.pid] = (game.turn.instSorcCast[ev.pid] || 0) + 1; } // Arclight Phoenix
    noteCast(game, ev.pid, game.objects.get(ev.uid));
    each('youCastNoncreature', (x) => x.controller === ev.pid && ev.noncreature);
    each('youCast', (x) => x.controller === ev.pid);
    { const sp = game.objects.get(ev.uid); if (sp && !sp.ability) each('youPlayTwoTypes', (x) => x.controller === ev.pid && matches(game, 'spell.twoTypes', sp, {})); } // Rendmaw: "whenever you play a card with two or more card types"
    // "When you cast this spell" (Sauron, Lord of the Rings)
    const self = game.objects.get(ev.uid);
    if (self) for (const t of triggersOf(game, self)) if (t.on === 'castSelf') add(self.uid, self.card, ev.pid, t, { ...ev, subject: self.uid });
    // "Whenever you cast a creature spell (of the chosen type)", "… an instant or sorcery spell"
    const spell = game.objects.get(ev.uid);
    each('youCastSpell', (x, t) => x.controller === ev.pid && !!spell && [].concat(t.spell).some((f) => matches(game, f, spell, { source: x.uid, controller: x.controller })));
    // "Whenever you cast a multicolored spell, you may return this card from your graveyard to your hand." (the Eidolons)
    if (spell) for (const u of zoneList(game, 'graveyard', ev.pid)) {
      const g = game.objects.get(u);
      if (g && g.uid !== spell.uid) for (const t of triggersOfCard(game, g.card, g.face || 0)) if (t.on === 'youCastSpell' && t.fromGraveyard && [].concat(t.spell).some((f) => matches(game, f, spell, { source: g.uid, controller: ev.pid }))) add(g.uid, g.card, ev.pid, t, ev);
    }
    // Path of Ancestry: its mana cast a creature that shares a type with your commander
    each('manaCastsCommander', (x) => x.controller === ev.pid && ev.from === 'command' && (ev.paidBy || []).includes(x.uid)); // Study Hall
    each('manaCastsCommanderType', (x) => x.controller === ev.pid && ev.commanderType && (ev.paidBy || []).includes(x.uid));
    each('youCastOnOpponentsTurn', (x) => x.controller === ev.pid && turnOf(game) !== ev.pid);
    each('anyoneCastsFromGraveyard', () => ev.from === 'graveyard');
    each('youCastFromExile', (x) => x.controller === ev.pid && ev.from === 'exile'); // Quintorius Kand
    each('opponentCasts', (x) => x.controller !== ev.pid);
    if (ev.noncreature) each('opponentCastsNoncreature', (x) => x.controller !== ev.pid); // Mystic Remora
    if (ev.noncreature && game.turn?.noncreatureCast?.[ev.pid] === 1) each('opponentFirstNoncreature', (x) => x.controller !== ev.pid); // Esper Sentinel
    // "Whenever an opponent casts an instant or sorcery spell" (Arasta), "Whenever a player casts a creature spell"
    each('opponentCastSpell', (x, t) => x.controller !== ev.pid && !!spell && [].concat(t.spell).some((f) => matches(game, f, spell, { source: x.uid, controller: ev.pid })));
    each('anyoneCastSpell', (x, t) => !!spell && [].concat(t.spell).some((f) => matches(game, f, spell, { source: x.uid, controller: ev.pid })));
  }
  if (ev.type === 'step') {
    each('yourUpkeep', (x) => ev.step === 'upkeep' && x.controller === ev.active);
    each('eachUpkeep', () => ev.step === 'upkeep');
    each('opponentUpkeep', (x) => ev.step === 'upkeep' && x.controller !== ev.active);
    each('yourDrawStep', (x) => ev.step === 'draw' && x.controller === ev.active);
    each('opponentDrawStep', (x) => ev.step === 'draw' && x.controller !== ev.active); // The Theorist, Jace Beleren
    each('eachDrawStep', (x) => ev.step === 'draw'); // "At the beginning of each player's draw step" (Howling Mine's kin): "that player" is the active one
    each('yourCombat', (x) => ev.step === 'beginCombat' && x.controller === ev.active);
    each('eachCombat', () => ev.step === 'beginCombat');
    each('opponentCombat', (x) => ev.step === 'beginCombat' && x.controller !== ev.active);
    each('yourEndStep', (x) => ev.step === 'end' && x.controller === ev.active);
    each('yourEndCombat', (x) => ev.step === 'endCombat' && x.controller === ev.active); // "At end of combat" on your turn (Kytheon)
    each('eachEndStep', () => ev.step === 'end');
    each('yourPrecombatMain', (x) => ev.step === 'main1' && x.controller === ev.active);
    each('yourMain', (x) => (ev.step === 'main1' || ev.step === 'main2') && x.controller === ev.active); // "At the beginning of each of your main phases" (Frontier Siege)
    // delayed triggers (effects.js delayed): "at the beginning of the next turn's upkeep"
    if (game.delayed?.length) {
      const due = game.delayed.filter((d) => (d.step === ev.step || (d.step === 'main' && /^main/.test(ev.step))) && (game.turn?.number ?? 0) > d.afterTurn && (!d.turnOf || d.turnOf === game.turn?.active)); // turnOf: "at the beginning of that player's next end step"
      game.delayed = game.delayed.filter((d) => !due.includes(d));
      for (const d of due) add(null, d.card, d.controller, { on: 'delayed', do: d.do, text: d.text }, ev);
    }
  }
  // "Whenever a player draws a card" (also on an emblem: Ob Nixilis Reignited's)
  if (ev.type === 'cardDrawn') {
    const fits = (on, controller) => on === 'anyoneDraws' || (on === 'youDraw' && controller === ev.pid) || (on === 'opponentDraws' && controller !== ev.pid);
    for (const on of ['anyoneDraws', 'youDraw', 'opponentDraws']) each(on, (x) => fits(on, x.controller));
    each('youDrawThird', (x) => x.controller === ev.pid && ev.nth === 3); // "When you draw your third card in a turn" (Tamiyo, Inquisitive Student)
    if (ev.nth === 2) each('youDrawSecond', (x) => x.controller === ev.pid); // "Whenever you draw your second card each turn"
  }
  // "Until your next turn, whenever either of those creatures deals combat damage, you draw a card" (Tamiyo,
  // Field Researcher): an emblem trigger that names the creatures' uids
  // "Whenever a creature you control with deathtouch deals damage to a player or planeswalker" (Vraska, Swarm's
  // Eminence); "Whenever this token deals damage to a planeswalker" (her Assassin). The event's uid is the creature.
  if (ev.type === 'loyaltyActivated') { const pw = game.leftNow?.get(ev.uid)?.snap || game.objects.get(ev.uid); each('youActivateLoyalty', (x, t) => x.controller === ev.controller && (!t.of || (!!pw && matches(game, t.of, pw, { controller: x.controller, source: x.uid })))); } // of: "an ability of a Sarkhan planeswalker"
  if (ev.type === 'attackUnblocked') each('unblockedAtYou', (x) => x.controller === ev.defender && !game.objects.get(ev.uid)?.attackPerm); // Coveted Jewel
  if (ev.type === 'creatureHits' && ev.player) each('creatureDamagesYou', (x, t) => { const s = game.leftNow?.get(ev.uid)?.snap || game.objects.get(ev.uid); return x.controller === ev.player && !!s && (!t.combat || !!ev.combat) && (!t.filter || matches(game, t.filter, s, { controller: x.controller, source: x.uid })); }); // Mikaeus, the Unhallowed
  if (ev.type === 'creatureHits') {
    each('yourDeathtouchHits', (x) => x.controller === ev.controller && ev.deathtouch);
    // Vraska, Scheming Gorgon −10: "Whenever this creature deals damage to an opponent, that player loses the game." (o.temp.hitLoses)
    const hitter = game.objects.get(ev.uid);
    if (ev.player && ev.player !== ev.controller && hitter?.temp?.hitLoses) add(hitter.uid, hitter.card, ev.controller, { on: 'hitLoses', text: 'Whenever this creature deals damage to an opponent, that player loses the game.', do: [{ loseGame: true, to: 'eventPlayer' }] }, ev);
    each('selfHitsWalker', (x) => x.uid === ev.uid && !!ev.perm);
    each('selfCombatHits', (x) => x.uid === ev.uid && !!ev.combat);
    each('selfHitsPlayer', (x, t) => x.uid === ev.uid && !!ev.player && (!t.opponent || ev.player !== x.controller)); // "Whenever ~ deals damage to a player (an opponent)" (Abyssal Specter)
    each('attachedHitsPlayer', (x, t) => x.attachedTo === ev.uid && !!ev.player && (!t.opponent || ev.player !== x.controller) && (!t.combat || !!ev.combat)); // "Whenever enchanted creature deals damage to an opponent" (Curiosity) // "Whenever ~ deals combat damage to a player or planeswalker" (Dreadhorde Butcher)
  }
  if (ev.type === 'turnedFaceUp') { const o = game.objects.get(ev.uid); each('yoursTurnedFaceUp', (x) => x.controller === (o?.controller ?? ev.pid)); } // Roshan
  if (ev.type === 'turnedFaceUp') each('turnedFaceUp', (x) => x.uid === ev.uid);
  if (ev.type === 'combatDamageCreature') each('combatDamageCreature', (x) => x.uid === ev.source);
  if (ev.type === 'combatDamageDealt') each('watchedDealsCombatDamage', (x, t) => (t.uids || []).includes(ev.uid));
  // "Whenever that creature deals damage this turn" (Niko Aris +1): combat or not (effects.js records noncombat damage while one is watched)
  if (ev.type === 'creatureHits' && ev.combat) each('watchedHits', (x, t) => (t.uids || []).includes(ev.uid)); // Hunter's Insight: a player or planeswalker
  if (ev.type === 'combatDamageDealt' || ev.type === 'damageDealt') each('watchedDealsDamage', (x, t) => (t.uids || []).includes(ev.uid));
  // "Whenever this creature deals damage, you gain that much life." (Exalted Angel), "Whenever enchanted creature deals
  // damage, …" (Spirit Link): the amount is ev.n
  if ((ev.type === 'combatDamageDealt' || ev.type === 'damageDealt') && ev.n > 0) {
    each('dealsDamage', (x) => x.uid === ev.uid);
    each('attachedDealsDamage', (x) => x.attachedTo === ev.uid);
  }
  // "Whenever one or more creatures you control deal combat damage to a player this turn" (Jace, Cunning Castaway)
  // "Whenever your opponents are dealt combat damage, if any of that damage was dealt by a Warrior" (Mindblade Render): once per damage step
  // `each`: once for each of your opponents who was hit (Puppet Master)
  if (ev.type === 'combatDamageHits') for (const pid of new Set(ev.hits.map((h) => h.player))) each('eachOpponentHitBy', (x, t) => pid !== x.controller && ev.hits.some((h) => h.player === pid && h.snap && matches(game, t.filter, h.snap, { controller: x.controller, source: x.uid })));
  if (ev.type === 'combatDamageHits') each('opponentsHitBy', (x, t) => ev.hits.some((h) => h.player !== x.controller && (!t.filter || (h.snap && matches(game, t.filter, h.snap, { controller: x.controller, source: x.uid })))));
  // "Whenever one or more Dragons you control deal combat damage to a player/an opponent": once for each
  // player hit, the event naming that player and the damage those creatures dealt them (ev.n)
  // (an emblem's too: Lolth, Spider Queen)
  if (ev.type === 'combatDamageHits') for (const [x, ts, card] of [...field.map((o) => [o, triggersOf(game, o), o.card]), ...emblems.map((e) => [e.x, [e.t], e.card])]) for (const t of ts) if (t.on === 'yoursHitPlayer') {
    const byPlayer = new Map();
    for (const h of ev.hits) if (h.controller === x.controller && (!t.opponent || h.player !== x.controller) && (!t.filter || (h.snap && matches(game, t.filter, h.snap, { controller: x.controller, source: x.uid })))) byPlayer.set(h.player, (byPlayer.get(h.player) || 0) + (h.n || 0));
    if (t.countPlayers) { if (byPlayer.size) add(x.uid, card, x.controller, t, { ...ev, n: byPlayer.size }); continue; } // "equal to the number of opponents dealt damage this way" (Hordewing Skaab)
    for (const [pid, n] of byPlayer) add(x.uid, card, x.controller, t, { ...ev, player: pid, n, extra: { uids: [...new Set(ev.hits.filter((h) => h.player === pid && h.controller === x.controller && (!t.filter || (h.snap && matches(game, t.filter, h.snap, { controller: x.controller, source: x.uid })))).map((h) => h.uid))] } }); // extra: "each of those creatures"
  }
  if (ev.type === 'combatDamagePlayers') each('creaturesYouControlHitPlayer', (x, t) => x.controller === ev.controller && (t.turn == null || t.turn === game.turn?.number));
  if (ev.type === 'targeted') {
    // "When this token becomes the target of a spell, sacrifice it." (Jace, Cunning Castaway's Illusion)
    const tg = game.objects.get(ev.uid), sp = ev.spell && game.objects.get(ev.spell);
    // "Whenever a Sliver creature you control becomes the target of a spell or ability an opponent controls" (Diffusion Sliver)
    if (tg && tg.zone === 'battlefield' && sp && sp.controller !== tg.controller && characteristics(game, tg).creature && /\bSliver\b/.test(characteristics(game, tg).type)) each('yourSliverTargetedByOpponent', (x) => x.controller === tg.controller);
    if (tg && tg.zone === 'battlefield' && sp && !sp.ability) for (const t of triggersOf(game, tg)) if (t.on === 'becomesTargetOfSpell') add(tg.uid, tg.card, tg.controller, t, ev);
    if (tg && tg.zone === 'battlefield' && sp) for (const t of triggersOf(game, tg)) if (t.on === 'becomesTarget') add(tg.uid, tg.card, tg.controller, t, ev); // "… of a spell or ability
    // Heroic: "Whenever you cast a spell that targets ~" (once per spell, however many of its targets are this)
    if (tg && tg.zone === 'battlefield' && sp && !sp.ability && sp.controller === tg.controller && !(sp.heroicDone ||= []).includes(tg.uid)) { sp.heroicDone.push(tg.uid); for (const t of triggersOf(game, tg)) if (t.on === 'youCastTargetingSelf') add(tg.uid, tg.card, tg.controller, t, ev); }
    // Ward: whenever this becomes the target of a spell or ability an opponent controls.
    const o = game.objects.get(ev.uid);
    if (o && o.zone === 'battlefield' && ev.by !== o.controller) {
      for (const t of triggersOf(game, o)) if (t.on === 'becomesTargetOfOpponent' && !(t.do?.[0]?.ward && allStatics(game).some((s) => s.exposeFoes && s.controller !== o.controller) && /\bCreature\b/.test(characteristics(game, o).type))) add(o.uid, o.card, o.controller, t, ev);
      watchers('becomesTargetOfOpponent', o); // "Whenever a Dragon you control becomes the target of a spell or ability an opponent controls" (Thunderbreak Regent)
    }
  }
  preconTriggers(game, ev, { each, out }); // effects-precon.js
  precon2Triggers(game, ev, { each, out, add, field, triggersOf }); // effects-precon2.js
  widen8Triggers(game, ev, { each });
  widen9Triggers(game, ev, { each, add, field, triggersOf });
  widen10Triggers(game, ev, { each, add, field, triggersOf });
  widen11Triggers(game, ev, { each });
  widen12Triggers(game, ev, { each });
  batchBNotes(game, ev);
  batchENotes(game, ev);
  
  moreTriggers(game, ev, { each, watchers, add, own, triggersOf }); // lane B's events (triggers-more.js)
  laneCTriggers(game, ev, { each }); // one-off deck cards (effects-lanec.js)
  loadedTriggers(game, ev, { each, watchers, add, field, triggersOf, out }); // effects-loaded.js
  // Conditions on the trigger itself (Mulldrifter's evoke sacrifice, "if you control an artifact").
  return out.filter((t) => checkIf(game, t.def.if, { source: t.source, controller: t.controller, event: t.event }));
}

// Conditions ("intervening if" clauses and riders).
// Ascend: "If you control ten or more permanents, you get the city's blessing for the rest of the game."
// Read where it matters (a static's or trigger's `if: { cityBlessing: true }`), and kept once had.
export function cityBlessing(game, pid) {
  const p = game.playerById?.(pid) ?? game.players?.find((x) => x.id === pid);
  if (!p) return false;
  if (p.cityBlessing) return true;
  const mine = game.zones.battlefield.map((u) => game.objects.get(u)).filter((x) => x.controller === pid);
  if (mine.length >= 10 && mine.some((x) => (game.card(x.card)?.keywords || []).some((k) => /^ascend$/i.test(k)))) p.cityBlessing = true;
  return !!p.cityBlessing;
}
export function checkIf(game, cond, ctx) {
  if (!cond) return true;
  if (Array.isArray(cond)) return cond.every((c) => checkIf(game, c, ctx));
  if (typeof cond === 'object') return checkObjectIf(game, cond, ctx);
  if (cond === 'evoked') return !!game.objects.get(ctx.source)?.evoked;
  // Padeem: "if you control the artifact with the greatest mana value or tied for the greatest mana value"
  if (cond === 'greatestMvArtifact') {
    const arts = game.zones.battlefield.map((u) => game.objects.get(u)).filter((o) => /\bArtifact\b/.test(characteristics(game, o).type));
    const top = Math.max(-1, ...arts.map((o) => manaValueOf(game, o)));
    return arts.some((o) => o.controller === ctx.controller && manaValueOf(game, o) === top);
  }
  if (cond === 'echoDue') return !!game.objects.get(ctx.source)?.echoDue; // echo: it came under your control since your last upkeep
  if (cond === 'escaped') return !!game.objects.get(ctx.source)?.escaped;
  if (cond === 'morbid') return !!game.turn?.creatureDied;
  if (cond === 'exiledThisTurn') return !!game.turn?.exiled; // Ashiok, Wicked Manipulator's Nightmares
  if (cond === 'crime' || cond === 'noCrime') return !!game.turn?.crimes?.[ctx.controller] === (cond === 'crime'); // "if you've committed a crime this turn" (Oko, the Ringleader)
  if (cond === 'selfUntapped') return game.objects.get(ctx.source)?.tapped === false; // "When this land enters untapped
  if (cond === 'hadPlusCounters') return ctx.event?.counters?.['+1/+1'] > 0;
  if (cond === 'noPlusCounters') return !(ctx.event?.counters?.['+1/+1'] > 0);
  if (cond === 'noMinusCounters') return !(ctx.event?.counters?.['-1/-1'] > 0);
  // Coven: three or more creatures you control with different powers
  if (cond === 'coven') return new Set(game.zones.battlefield.map((u) => game.objects.get(u)).filter((o) => o.controller === ctx.controller && characteristics(game, o).creature).map((o) => characteristics(game, o).power)).size >= 3;
  // Storied: "If you control three or more artifacts, legendaries, and/or Sagas, you have an enduring story for the rest of the game."
  if (cond === 'storied') {
    const p = game.playerById(ctx.controller);
    if (!p) return false;
    if (p.enduringStory) return true;
    const n = game.zones.battlefield.map((u) => game.objects.get(u)).filter((o) => o.controller === p.id && /\b(Artifact|Legendary|Saga)\b/.test(characteristics(game, o).type)).length;
    if (n >= 3) p.enduringStory = true;
    return n >= 3;
  }
  if (cond === 'opponentLostLife') return game.players.some((p) => p.id !== ctx.controller && p.lostLifeThisTurn);
  throw new Error(`Unknown condition ${cond}`);
}

// Object conditions, read on the controller's side:
//   { control: filter, n }   you control N or more of them (n defaults to 1) ("if you control an artifact")
//   { controlNone: filter }  you control none ("if you control no Snakes")
//   { gainedLife: n }        you gained N or more life this turn
//   { castNoncreature: true } you've cast a noncreature spell this turn
//   { yourTurn: true }, { mainPhase: true }, { monarch: true } (you're the monarch)
//   { completedDungeon: true | name }, { notCompletedDungeon: name }
//   { kicked: true }         the permanent (or spell) was kicked
//   { opponentsHaveMoreLife }… not yet
function checkObjectIf(game, c, ctx) {
  { const b = loadedIf(game, c, ctx); if (b !== undefined) return b; } // effects-loaded.js
  const me = ctx.controller;
  const count = (f) => game.zones.battlefield.map((u) => game.objects.get(u)).filter((o) => matches(game, f, o, { controller: me, source: ctx.source })).length;
  if (c.ability) return abilityIf(game, c.ability, ctx); // lane C conditions (abilities.js)
  if (c.control) return count(c.control) >= (c.n ?? 1);
  // Field of the Dead: "if you control seven or more lands with different names"
  if (c.differentNames) return new Set(game.zones.battlefield.map((u) => game.objects.get(u)).filter((o) => matches(game, c.differentNames.filter, o, { controller: me, source: ctx.source })).map((o) => game.cardName(o))).size >= c.differentNames.n;
  // "as long as your devotion to red is five or more"
  if (c.devotion) return devotionTo(game, me, c.devotion.colors) >= c.devotion.n;
  if (c.controlNone) return count(c.controlNone) === 0;
  if (c.noMonarch) return !game.monarch;
  if (c.activeIsMonarch) return !!game.monarch && game.turn?.active === game.monarch;
  // Sunset Revelry: "If an opponent has more life / controls more creatures / has more cards in hand than you"
  if (c.opponentMore) {
    const of = (pid) => c.opponentMore === 'life' ? game.playerById(pid).life : c.opponentMore === 'hand' ? (game.zones.byPlayer[pid]?.hand.length || 0) : game.zones.battlefield.filter((u) => { const o = game.objects.get(u); return o.controller === pid && (c.opponentMore === 'land' ? /\bLand\b/.test(characteristics(game, o).type) : characteristics(game, o).creature); }).length;
    return game.players.some((p) => !p.lost && p.id !== me && of(p.id) > of(me));
  }
  // "if another Elf entered the battlefield under your control this turn" (Galadriel, Elven-Queen)
  if (c.otherElfEntered) return (game.turn?.elfEntered?.[me] || []).some((u) => u !== ctx.source);
  if (c.humanEntered) return (game.turn?.humanEntered?.[me] || []).some((u) => u !== ctx.source); // "if another Human entered the battlefield under your control this turn"
  // Evolve: the creature that entered has greater power or greater toughness than this one
  if (c.evolve) {
    const e = game.objects.get(ctx.event?.newUid ?? ctx.event?.uid), me2 = game.objects.get(ctx.source);
    if (!e || e.zone !== 'battlefield' || !me2 || me2.zone !== 'battlefield') return false;
    const a = characteristics(game, e), b = characteristics(game, me2);
    return !!a.creature && ((a.power || 0) > (b.power || 0) || (a.toughness || 0) > (b.toughness || 0));
  }
  if (c.defenderMostLife) { const d = game.playerById(ctx.event?.player ?? ctx.event?.defender); return !!d && game.players.every((p) => p.lost || p.life <= d.life); }
  // "if ~ is your Ring-bearer and the Ring has tempted you two or more times this game" (Frodo)
  // "If that creature was a Goblin or Orc" (Uglúk): what the event is about, as it last was
  if (c.eventIs || c.eventIsNot) { const x = ctx.event?.snap; const is = !!x && matches(game, c.eventIs || c.eventIsNot, x, { controller: me }); return c.eventIs ? is : !is; }
  if (c.discardedCreature) return !!game.objects.get(ctx.stackUid)?.discardedCreature;
  if (c.ringBearerSelf || c.ringTimes != null) return (!c.ringBearerSelf || ringBearerOf(game, me) === ctx.source) && (game.playerById(me)?.ring?.times || 0) >= (c.ringTimes || 0);
  if (c.eventNthSpell) return (game.turn?.spellsCast?.[ctx.event?.pid ?? ctx.event?.controller] || 0) === c.eventNthSpell; // "their second spell each turn"
  if (c.eventFirstSpell) return (game.turn?.spellsCast?.[ctx.event?.pid ?? ctx.event?.controller] || 0) === 1; // "their first spell each turn"
  if (c.revolt) return !!game.turn?.leftUnder?.[me];
  if (c.tokenMade) return !!game.turn?.tokenMade?.[me];
  if (c.lostLife) return !!game.playerById(me)?.lostLifeThisTurn;
  if (c.foodEntered) return !!game.turn?.foodEntered?.[me];
  if (c.gainedLife != null) return (game.playerById(me)?.lifeGainedThisTurn || 0) >= c.gainedLife;
  if (c.castNoncreature) return !!game.turn?.noncreatureCast?.[me];
  if (c.yourTurn) return game.turn?.active === me;
  if (c.eventPlayerOpponent) return !!ctx.event?.player && ctx.event.player !== me; // Gix: "deals combat damage to one of your opponents"
  // "Whenever you attack with this creature and/or your commander" (Ainok Strike Leader)
  if (c.attackWithSelfOrCommander) return (ctx.event?.uids || []).some((u) => u === ctx.source || (game.objects.get(u)?.isCommander && game.objects.get(u)?.controller === me));
  if (c.webSlung) return !!game.objects.get(ctx.source)?.webSlung; // "if they were cast using web-slinging"
  if (c.attacksWithGreater) { const o = game.objects.get(ctx.source), n = o ? characteristics(game, o).power || 0 : 0; return !!o && game.zones.battlefield.some((u) => { const x = game.objects.get(u); return u !== o.uid && x.attacking && x.controller === o.controller && (characteristics(game, x).power || 0) > n; }); } // training
  if (c.attackedAlone) return game.zones.battlefield.filter((u) => { const o = game.objects.get(u); return o.attacking && o.controller === me; }).length === 1; // "attacks alone"
  if (c.totalPower != null) return game.zones.battlefield.map((u) => game.objects.get(u)).filter((o) => o.controller === me && characteristics(game, o).creature).reduce((n, o) => n + Math.max(0, characteristics(game, o).power || 0), 0) >= c.totalPower;
  if (c.opponentDealt != null) return game.players.some((p) => p.id !== me && (p.damageThisTurn || 0) >= c.opponentDealt);
  if (c.attackedWith != null) return game.turn?.active === me && (game.turn?.attackedWith || 0) >= c.attackedWith;
  if (c.mainPhase) return game.turn?.active === me && ['main1', 'main2'].includes(game.turn?.step);
  if (c.monarch) return game.monarch === me;
  if (c.haveInitiative) return game.initiative === me; // "if you have the initiative"
  if (c.completedDungeon) return (game.playerById(me)?.dungeonsDone || []).some((d) => c.completedDungeon === true || d === c.completedDungeon); // "if you've completed a dungeon"
  if (c.notCompletedDungeon) return !(game.playerById(me)?.dungeonsDone || []).includes(c.notCompletedDungeon); // Acererak
  if (c.lifeAtLeast != null) return (game.playerById(me)?.life ?? 0) >= c.lifeAtLeast; // Bilbo: "Activate only if you have 111 or more life"
  if (c.firstCombat) return (game.turn?.combats || 0) <= 1;
  if (c.xAtLeast != null) return countOf(game, 'X', { stackUid: ctx.stackUid, source: ctx.source }) >= c.xAtLeast;
  // "If that spell's power is 4 or greater" (Eshki): the cast spell the trigger is about
  if (c.eventSpellPower != null) { const sp = game.objects.get(ctx.event?.uid); const pw = sp ? characteristics(game, sp).power : ctx.event?.spellPower; return (pw ?? 0) >= c.eventSpellPower; }
  // "if that player controls more lands than you" (Archaeomancer's Map): the entering land's controller
  if (c.eventControllerMore) { const them = ctx.event?.subjectController ?? ctx.event?.controller; const n = (pid) => game.zones.battlefield.filter((u) => { const x = game.objects.get(u); return x.controller === pid && matches(game, c.eventControllerMore, x, { controller: pid }); }).length; return them != null && them !== me && n(them) > n(me); }
  if (c.siege) return game.objects.get(ctx.source)?.siege === c.siege; // Frontier Siege's chosen mode
  if (c.level != null) return (game.objects.get(ctx.source)?.level || 1) >= c.level; // a Class's level
  if (c.levelIs != null) return (game.objects.get(ctx.source)?.level || 1) === c.levelIs;
  if (c.eventFrom) return ctx.event?.from === c.eventFrom; // "Whenever you cast a spell from your hand"
  if (c.eventTreasureMana) return !!game.objects.get(ctx.event?.uid)?.treasureMana; // "if mana from a Treasure was spent to cast it"
  if (c.cityBlessing) return cityBlessing(game, me);
  if (c.hiddenCards) return (game.objects.get(ctx.source)?.hidden || []).some((u) => game.objects.get(u)?.zone === 'exile'); // "if there are cards exiled with it"
  if (c.greatestPowerYou) { const pw = (x) => characteristics(game, x).power || 0; const all = game.zones.battlefield.map((u) => game.objects.get(u)).filter((x) => characteristics(game, x).creature); const best = Math.max(0, ...all.map(pw)); return all.some((x) => x.controller === me && pw(x) === best); }
  if (c.kicked) return (game.objects.get(ctx.source)?.kicked || 0) > 0; // "if it was kicked"
  if (c.notKicked) return !((game.objects.get(ctx.source)?.kicked || 0) > 0); // "If this spell was kicked, instead …": the unkicked part
  if (c.foretold !== undefined) return (game.objects.get(ctx.source)?.foretold === true) === !!c.foretold; // "If this spell was foretold"
  if (c.blockerWithout) { const b = game.objects.get(ctx.event?.blocker); return !!b && !hasKeyword(game, b, c.blockerWithout); } // Flanking: "a creature without flanking blocks it"
  if (c.graveyardSize != null) return (game.zones.byPlayer[me]?.graveyard || []).length >= c.graveyardSize; // Threshold
  if (c.graveyardCount) return countOf(game, c.graveyardCount.count, { controller: me, source: ctx.source }) >= c.graveyardCount.n; // Spell mastery
  if (c.delirium != null) { // Delirium: card types among the cards in your graveyard
    const types = new Set();
    for (const u of game.zones.byPlayer[me]?.graveyard || []) for (const t of (game.card(game.objects.get(u)?.card)?.type || '').split(' — ')[0].split(' ')) if (/^(Artifact|Battle|Creature|Enchantment|Instant|Kindred|Tribal|Land|Planeswalker|Sorcery)$/.test(t)) types.add(t === 'Tribal' ? 'Kindred' : t);
    return types.size >= c.delirium;
  }
  if (c.handAtMost != null) return (game.zones.byPlayer[me]?.hand || []).length <= c.handAtMost; // Hellbent
  if (c.handAtLeast != null) return (game.zones.byPlayer[me]?.hand || []).length >= c.handAtLeast;
  if (c.castFrom) return game.objects.get(ctx.source)?.castFrom === c.castFrom; // "If this spell was cast from exile"
  if (c.graveyardAtLeast != null) return zoneList(game, 'graveyard', me).length >= c.graveyardAtLeast; // "If there are five or more cards in your graveyard" (Jace, Vryn's Prodigy)
  if (c.selfDealt != null) { const s = game.objects.get(ctx.source); return !!s && s.dealt?.turn === game.turn?.number && s.dealt.n >= c.selfDealt; } // "If Chandra has dealt 3 or more damage this turn"
  if (c.selfAttacked) return !!game.objects.get(ctx.source)?.temp?.attacked; // "if Kytheon … attacked this combat"
  if (c.targetIs) { const so = game.objects.get(ctx.stackUid); const t = game.objects.get((ctx.targets || so?.resolving?.targets || so?.targets)?.[0]); return !!t && matches(game, c.targetIs, t, { controller: ctx.controller, source: ctx.source }); } // "If it's a Vampire" (Sorin, Imperious Bloodlord)
  if (c.targetCounters) { const so = game.objects.get(ctx.stackUid); const t = game.objects.get((ctx.targets || so?.resolving?.targets || so?.targets)?.[0]); return !!t && (t.counters?.[c.targetCounters.kind] || 0) >= c.targetCounters.n; } // "if that creature has three or more +1/+1 counters"
  if (c.selfCounters?.atMost != null) return (game.objects.get(ctx.source)?.counters?.[c.selfCounters.kind] || 0) <= c.selfCounters.atMost; // "if it has no ice counters on it"
  if (c.selfCounters) return (game.objects.get(ctx.source)?.counters?.[c.selfCounters.kind] || 0) >= c.selfCounters.n; // station "N+"
  const more = checkMore(game, c, ctx); // lane B's conditions (triggers-more.js)
  if (more !== undefined) return more;
  throw new Error(`Unknown condition ${JSON.stringify(c)}`);
}

// ---------------- putting triggers on the stack ----------------
// The text a trigger shows on the stack.
function triggerText(game, t) {
  const name = game.card(t.card)?.name || 'A permanent';
  return t.def.text || `${name}: ${t.def.on === 'etb' ? 'enters' : t.def.on === 'dies' ? 'dies' : 'triggered ability'}`;
}

export function putAbility(game, { source, card, controller, def, event = null, targets = null, kind = 'trigger', name = null }) {
  const o = newObject(game, { card, owner: controller, controller, zone: 'stack' });
  const nm = name || game.card(card)?.name || 'An ability';
  o.ability = { source, kind, def, event: event && slimEvent(event), name: nm, text: def.text || null };
  if (targets) o.targets = targets;
  game.zones.stack.push(o.uid);
  const aim = targets?.length ? ` targeting ${targets.map((t) => targetName(game, t)).join(', ')}` : '';
  game.emit('trigger', { uid: o.uid, card, pid: controller, kind, text: `${nm}'s ${kind === 'trigger' ? 'triggered' : 'activated'} ability goes on the stack${aim}${def.text ? `: ${def.text.replace(/\.$/, '')}` : ''}.` }, { by: null, manual: false });
  if (targets?.length) record(game, { type: 'targetsChosen', pid: controller, spell: o.uid }); // Psychic Battle
  if (kind === 'trigger' && event?.type === 'move' && event.to === 'battlefield' && event.newUid === source) record(game, { type: 'enteringTriggered', uid: o.uid, source, controller }); // Aboleth Spawn
  for (const t of targets || []) if (game.playerById(t)) record(game, { type: 'playerTargeted', pid: t, by: controller, spell: o.uid });
  for (const t of targets || []) if (game.objects.get(t)) record(game, { type: 'targeted', uid: t, by: controller, spell: o.uid });
  noteCrime(game, controller, targets);
  return o;
}
const slimEvent = (ev) => { if (!ev) return null; const { type, player, uid, oldUid, newUid, pid, controller, defender, defenderPerm, spell, subject, n } = ev; return { type, player: player ?? defender ?? pid ?? (type === 'step' ? ev.active ?? null : null), // a step: whose it is ("at the beginning of each player's upkeep, that player …", Havoc Festival)
    uid: uid ?? newUid ?? oldUid ?? null, controller: controller ?? pid ?? null, spell: spell ?? null, subject: subject ?? null, n: n ?? null, ...(defenderPerm && { defenderPerm }), ...(ev.extra && { extra: ev.extra }), ...(ev.type === 'block' && ev.attacker && { attacker: ev.attacker }), ...(ev.snap && { snap: ev.snap }), ...(ev.attachedAs?.length && { attachedAs: ev.attachedAs }), ...(ev.counters && Object.keys(ev.counters).length && { counters: { ...ev.counters } }), ...(ev.blocker && { blocker: ev.blocker }), ...(defender && { defender }), ...(ev.votes && { votes: ev.votes }), ...(ev.paidBy?.length && { paidBy: [...ev.paidBy] }), ...(ev.uids && { uids: ev.uids }), ...(ev.by && { by: ev.by }), ...(ev.type === 'countersPut' && { kind: ev.kind }), ...(ev.stackUid && { stackUid: ev.stackUid }), ...(ev.card && { card: ev.card, face: ev.face || 0 }), ...(ev.from && { from: ev.from }), ...(ev.round != null && { round: ev.round }), ...(ev.perm && { perm: ev.perm }) }; };

// One trigger: straight onto the stack, or a choice first. Returns false when it waits on a choice.
function place(game, t) {
  if (t.def.upTo && typeof t.def.upTo === 'object') t = { ...t, def: { ...t.def, upTo: withAmounts(game, t.def.upTo, { controller: t.controller, source: t.source, event: t.event }) } }; // "up to X target creatures, where X is …"
  const def = t.def;
  const name = t.name || game.card(t.card)?.name || 'A permanent'; // a room ability: its dungeon's name
  // "choose one —": the mode first (only those with something to target), then it's that mode's trigger
  if (def.modes) {
    const src = { uid: null, sourceUid: t.source, controller: t.controller, event: t.event };
    const used = def.modesOnce ? game.objects.get(t.source)?.modesChosen || [] : def.modesOncePerTurn ? /* modesOnce: "choose one that hasn't been chosen" (Henrika Domnathi) */ game.turn?.modesUsed?.[t.source] || [] : []; // "choose one that hasn't been chosen this turn"
    const ok = def.modes.map((m, i) => ({ m, i })).filter(({ m, i }) => !used.includes(i) && (!m.target || m.upTo || canTarget(game, src, m, t.controller)));
    if (def.randomMode) return place(game, withMode(t, Math.floor(rand() * def.modes.length))); // "Choose one at random —" (Umaro, Raging Yeti)
    // "choose up to X" (Bumi): { chooseUpTo: count }
    const upTo = def.chooseUpTo ? withAmounts(game, def.chooseUpTo, { controller: t.controller, source: t.source }) : null;
    if (!ok.length || upTo === 0) {
      game.emit('trigger', { card: t.card, pid: t.controller, text: `${name}'s ability has no mode that can be chosen, so it does nothing.` }, { by: null, manual: false });
      return true;
    }
    const most = Math.min(upTo ?? def.choose ?? 1, ok.length); // "choose one or both —" (Storvald)
    if (ok.length === 1 && upTo == null) return place(game, withMode(t, ok[0].i));
    ask(game, {
      pid: t.controller, kind: 'triggerMode', prompt: `${name}: choose ${upTo != null ? `up to ${most}` : most > 2 ? 'one or more' : most > 1 ? 'one or both' : 'one'}`,
      options: ok.map(({ m, i }) => ({ value: String(i), label: m.text || `Mode ${i + 1}` })),
      min: upTo != null ? 0 : 1, max: most, resume: { trigger: { ...t, event: slimEvent(t.event) } },
    });
    return false;
  }
  if (def.modesOnce && t.modeOf != null && game.objects.get(t.source)) (game.objects.get(t.source).modesChosen ||= []).push(t.modeOf);
  if (def.modesOncePerTurn && t.modeOf != null && game.turn) ((game.turn.modesUsed ||= {})[t.source] ||= []).push(t.modeOf);
  if (!def.target) { putAbility(game, { ...t, name }); return true; }
  const src = { uid: null, sourceUid: t.source, controller: t.controller, event: t.event };
  const legal = legalTargets(game, src, def, t.controller);
  const [min0, max] = targetCount(def, def.upTo === 'kicked' ? game.objects.get(t.source)?.kicked || 0 : game.objects.get(t.source)?.x ?? 0); // "up to X, where X is the number of times it was kicked"
  const min = Math.min(min0, legal.length); // "tap X target creatures" with fewer there: all of them
  if (max === 0) { game.emit('trigger', { card: t.card, pid: t.controller, text: `${name}'s ability has X = 0 targets, so it does nothing.` }, { by: null, manual: false }); return true; }
  const optional = def.may || min === 0;
  // "up to one target …" with none there: it still does what needs no target (Heroic Sacrifice draws its card)
  if (!legal.length && def.upTo && !def.may && min0 === 0 && def.do?.some((e) => e.to && e.to !== 'target')) { putAbility(game, { ...t, name, targets: [] }); return true; }
  if (!legal.length) {
    game.emit('trigger', { card: t.card, pid: t.controller, text: `${name}'s ability has no ${targetWord(def.target)} to target, so it does nothing.` }, { by: null, manual: false });
    return true;
  }
  if (!optional && legal.length === min && !def.target2) { putAbility(game, { ...t, name, targets: legal.slice(0, min) }); return true; }
  ask(game, {
    pid: t.controller, kind: 'trigger', source: t.source, // the table draws its aiming arrow from it
    prompt: `${name}: ${def.text || 'choose'}${optional ? ' (or choose none)' : ''}`,
    options: legal.map((v) => ({ value: v, label: targetName(game, v), card: game.objects.get(v)?.card })),
    min: optional ? 0 : min, max: Math.max(1, max), ...withSlots(game, src, def, t.controller, { optional }), ...(def.sameOwner && { sameOwner: true }), ...(def.onePerController && { onePerController: true }), ...(def.onePerZone && { onePerZone: true }), ...(def.sumMvLe != null && { sumMv: { max: def.sumMvLe, of: Object.fromEntries(legal.map((u) => [u, manaValueOf(game, game.objects.get(u))])) } }),
    resume: { trigger: { ...t, event: slimEvent(t.event) } },
  });
  return false;
}

// A modal trigger with its mode chosen: that mode's part in place of the modes.
function withMode(t, i) {
  const { modes, ...rest } = t.def;
  const m = modes[i];
  return { ...t, modeOf: i, def: { ...rest, ...m, text: `${rest.text ? `${rest.text}: ` : ''}${m.text || ''}` } };
}

// ---------------- choices ----------------
export function ask(game, c) {
  game.choiceSeq = (game.choiceSeq || 0) + 1;
  const choice = { id: `c${game.choiceSeq}`, ...c };
  (game.choices ||= []).push(choice);
  game.emit('choice', { pid: c.pid, text: `${game.playerName(c.pid)} is choosing: ${c.prompt}` }, { by: null, manual: false });
  return choice;
}
export const choiceFor = (game, pid) => (game.choices || []).find((c) => c.pid === pid) || null;
export const waitingOnChoice = (game) => (game.choices || [])[0] || null;

// Settings › Auto-order triggers, off (`p.askOrder`): a player with two or more different triggers waiting next puts them in
// order before any goes on the stack. True while the engine waits for their answer.
const triggerLabel = (game, t) => `${t.name || game.card(t.card)?.name || 'A permanent'}: ${t.def.text || 'its ability'}`;
function askOrder(game) {
  const list = game.pendingTriggers, first = list[0], p = game.playerById(first.controller);
  if (first.ordered || !p?.askOrder || p.bot || p.lost) return false;
  const end = list.findIndex((t) => t.controller !== p.id || t.ordered);
  const run = list.slice(0, end < 0 ? list.length : end);
  for (const t of run) t.ordered = true;
  const labels = run.map((t) => triggerLabel(game, t));
  if (new Set(labels).size < 2) return false; // the same ability over and over: no order to choose
  ask(game, { pid: p.id, kind: 'triggerOrder', order: true, prompt: 'Which of your triggers happens first?', options: run.map((t, i) => ({ value: String(i), label: labels[i], card: t.card })), min: run.length, max: run.length, resume: {} });
  return true;
}

// The `choose` action: { id, values: [...] } (a subset of the option values, min..max of them).
export function choose(game, p, a, { resolveTop, cascade, cast }) {
  const c = (game.choices || []).find((x) => x.id === a.id);
  if (!c) throw new GameError('That choice is no longer open');
  if (c.pid !== p.id) throw new GameError('That choice is not yours');
  const values = Array.isArray(a.values) ? a.values : [];
  if (new Set(values).size !== values.length || values.some((v) => !c.options.some((o) => o.value === v && !o.disabled))) throw new GameError('Choose from the options given');
  if (values.length < c.min || values.length > c.max) throw new GameError(c.min === c.max ? `Choose ${c.min}` : `Choose ${c.min} to ${c.max}`);
  if (c.sameOwner && !oneYard(game, c, values)) throw new GameError('Choose cards from one graveyard');
  game.choices = game.choices.filter((x) => x !== c);
  if (c.kind === 'trigger') {
    const t = c.resume.trigger;
    const name = t.name || game.card(t.card)?.name || 'A permanent';
    // Targets may have changed while they chose: keep the legal ones.
    const src = { uid: null, sourceUid: t.source, controller: t.controller, event: t.event };
    const legal = legalTargets(game, src, t.def, t.controller);
    let keep = values.filter((v) => legal.includes(v));
    if (t.def.target2) keep = slotTargets(game, src, t.def, keep, t.controller) || [];
    if (t.def.sumMvLe != null && !withinSum(game, t.def.sumMvLe, keep)) throw new GameError(`${name}: choose cards with total mana value ${t.def.sumMvLe} or less`);
    if (!oneEach(game, t.def, keep)) throw new GameError(`${name}: choose at most one ${t.def.onePerZone ? 'of each kind' : 'for each player'}`); // "controlled by different players" (Protector of the Wastes)
    // "up to one target" with none chosen: it still resolves, doing what doesn't need a target (Aragorn)
    if (!keep.length && !values.length && t.def.upTo && !t.def.may && targetCount(t.def)[0] === 0 && t.def.do?.some((e) => e.to && e.to !== 'target')) putAbility(game, { ...t, name, targets: [] });
    else if (!keep.length && (t.def.may || targetCount(t.def)[0] === 0 || !values.length)) {
      game.emit('trigger', { card: t.card, pid: t.controller, text: `${p.name} chose no target for ${name}'s ability.` }, { by: p.id });
    } else putAbility(game, { ...t, name, targets: keep });
  } else if (c.kind === 'triggerOrder') {
    // first to happen goes on the stack last
    const run = game.pendingTriggers.splice(0, values.length);
    game.pendingTriggers.unshift(...values.map((v) => run[Number(v)]).reverse());
  } else if (c.kind === 'triggerMode') {
    // each mode chosen goes on as its own ability, the first printed on top (it resolves first)
    for (const v of values.map(Number).sort((x, y) => y - x)) place(game, withMode(c.resume.trigger, v));
  } else if (c.kind === 'commander') {
    const o = game.objects.get(c.resume.uid);
    if (values[0] === 'command' && o && o.zone !== 'command') moveObject(game, o, 'command', { by: null });
    else game.emit('commanderStays', { pid: p.id, text: `${p.name} left ${c.resume.name} where it is${c.resume.comesBack ? ', to come back' : ''}.` }, { by: p.id });
  } else if (c.kind === 'legend') {
    for (const uid of c.resume.uids) {
      const o = game.objects.get(uid);
      if (o && o.zone === 'battlefield' && uid !== values[0]) moveObject(game, o, 'graveyard', { by: null });
    }
  } else if (c.kind === 'byHand') {
    // a player's own pick for a by-hand discard or sacrifice (sandbox.js byHand): what is still there goes
    const { act, source } = c.resume;
    if (act === 'dig') {
      const said = runEffect(game, { dig: c.resume.spec }, { controller: p.id, name: source, answer: values });
      game.emit('byHand', { text: `${said || `${p.name} took nothing`} (${source}).` }, { by: p.id });
      return;
    }
    if (act === 'counterUnless') { // the spell's controller chose whether to pay (sandbox.js byHand counterSpell)
      const { uid, cost, exile, caster } = c.resume;
      const spell = game.objects.get(uid);
      const said = spell?.zone === 'stack' ? EFFECTS.counterUnless(game, { controller: caster, source: c.resume.from, name: source, targets: [uid], answer: values }, cost) : null;
      if (exile && spell) exileCountered(game, spell);
      game.emit('byHand', { text: `${said || 'the spell is gone'} (${source}).` }, { by: p.id });
      return;
    }
    if (act === 'venture') { // the dungeon, or the next room (sandbox.js byHand venture)
      const undercity = !!c.resume.undercity; // the initiative: Undercity
      const r = ventureStep(game, p.id, values, source, { undercity });
      if (r?.wait) { ask(game, { ...r.wait, kind: 'byHand', resume: { act: 'venture', source, undercity } }); return; }
      game.emit('byHand', { text: `${r || `${p.name} didn't venture`} (${source}).` }, { by: p.id });
      return;
    }
    if (act === 'landFromHand') {
      const names = [];
      for (const u of values) {
        const o = game.objects.get(u);
        if (!o || o.zone !== 'hand' || o.owner !== p.id || !isLandType(game.card(o.card)?.type || '')) continue;
        const { obj } = moveObject(game, o, 'battlefield', { by: null, quiet: true, controller: p.id });
        if (obj && c.resume.tapped) obj.tapped = true;
        names.push(game.cardName(o));
      }
      game.emit('byHand', { text: `${names.length ? `${p.name} put ${names.join(' and ')} onto the battlefield${c.resume.tapped ? ' tapped' : ''}` : `${p.name} put no land onto the battlefield`} (${source}).` }, { by: p.id });
      return;
    }
    if (act === 'graveyard') {
      game.emit('byHand', { text: `${graveyardPut(game, p.id, c.resume.spec, values)} (${source}).` }, { by: p.id });
      return;
    }
    if (act === 'search') {
      game.emit('byHand', { text: `${searchPut(game, c.resume.owner ?? p.id, c.resume.spec, values)} (${source}).` }, { by: p.id });
      return;
    }
    if (act === 'handPick') {
      // your pick from another player's hand: what is still there and fits is discarded or exiled
      const { of, cards, then } = c.resume;
      const picks = values.map((u) => game.objects.get(u)).filter((o) => o?.zone === 'hand' && o.owner === of && handCardFits(game, o, cards));
      const names = picks.map((o) => game.cardName(o));
      game.lengMoved = [];
      for (const o of picks) moveObject(game, o, then === 'exile' ? 'exile' : 'graveyard', { by: then === 'exile' ? p.id : of, quiet: true });
      if (then !== 'exile' && picks.length) (game.trig ||= []).push({ type: 'discards', pid: of, n: picks.length });
      game.emit('byHand', { text: names.length ? `${p.name} chose ${names.join(', ')} from ${game.playerName(of)}'s hand: ${then === 'exile' ? 'exiled' : 'discarded'} (${source}).` : `${p.name} chose nothing from ${game.playerName(of)}'s hand (${source}).` }, { by: p.id });
      { const q = lengPicked(game); if (q) ask(game, q); }
      return;
    }
    const ok = (o) => (act === 'discard' ? o?.zone === 'hand' && o.owner === p.id : o?.zone === 'battlefield' && o.controller === p.id);
    const picks = values.map((u) => game.objects.get(u)).filter(ok);
    const names = picks.map((o) => game.cardName(o));
    for (const o of picks) moveObject(game, o, 'graveyard', { by: p.id, quiet: true, sacrifice: act !== 'discard' });
    if (act === 'discard' && picks.length) (game.trig ||= []).push({ type: 'discards', pid: p.id, n: picks.length });
    game.emit('byHand', { text: `${p.name} ${act === 'discard' ? 'discarded' : 'sacrificed'} ${names.join(', ') || 'nothing'} for ${source}.` }, { by: p.id });
  } else if (c.kind === 'leng') lengPut(game, c.resume.uids, values); // Library of Leng
  else if (c.kind === 'castTransformed') {
    const o = game.objects.get(c.resume.uid);
    if (!o || o.zone !== 'exile') return;
    if (values[0] === 'cast') {
      try { cast?.(p, { uid: o.uid, transformed: true }); } catch (e) { game.emit('cast', { text: `${game.cardName(o)} couldn't be cast transformed (${e.message}); it stays in exile.` }, { by: null, manual: false }); }
    } else game.emit('cast', { text: `${p.name} didn't cast ${game.card(o.card)?.faces?.[1]?.name || game.cardName(o)}; ${game.cardName(o)} stays in exile.` }, { by: p.id });
    if (o.zone === 'exile') delete o.castTransformedBy;
  } else if (c.kind === 'castFree') {
    // "You may cast a spell with mana value N or less from your hand without paying its mana cost"
    const v = values[0];
    if (!v) { const h = c.resume.orHand && orHand(game, p, c.resume.orHand); game.emit('cast', { text: h || `${p.name} cast nothing free.` }, { by: p.id }); return; }
    const [uid, target] = v.split('|');
    const o = game.objects.get(uid);
    const yard = !!c.resume.fromGraveyard;
    // `zones`: the card may be in any of them (Kaya the Inexorable's emblem: hand, graveyard or exile)
    // `opponents`: a card an opponent owns in exile (Ashiok, Nightmare Muse −7)
    if (!o || (c.resume.anyOwner ? false : c.resume.opponents ? o.owner === p.id : o.owner !== p.id) || // anyOwner: the targeted card (Memory Plunder: an opponent's graveyard)
        !(c.resume.zones ? c.resume.zones.includes(o.zone) : o.zone === (yard ? 'graveyard' : 'hand'))) return;
    const prev = o.playableBy, turn = game.turn?.number;
    o.playableBy = o.zone === 'graveyard' ? { pid: p.id, turn, free: true, fromGraveyard: true, exileAfter: !!c.resume.exileAfter } : o.zone === 'exile' ? { pid: p.id, turn, free: true, ...(c.resume.exileAfter && { exileAfter: true }) } : { pid: p.id, turn, free: true, fromHand: true };
    if (target === 'later') { // modes or several targets: free this turn, and where it goes if it isn't cast by the end step
      if (c.resume.orHand) (game.delayed ||= []).push({ step: 'end', afterTurn: -1, controller: p.id, card: null, do: [{ fx: 'notCast', arg: c.resume.orHand }], text: `${game.cardName(o)}: what happens if it wasn't cast` });
      game.emit('cast', { text: `${p.name} may cast ${game.cardName(o)} this turn without paying its mana cost.` }, { by: p.id });
      if (c.resume.again?.spec.only?.length > 1) castAgain(game, p, c, o); // "any number of" them: the others are still asked about
      return;
    }
    let ok = true;
    try { cast?.(p, { uid, face: c.resume.faces?.[uid] ?? 0, ...(target && { targets: [target] }) }); } catch (e) { ok = false; if (prev) o.playableBy = prev; else delete o.playableBy; game.emit('cast', { text: `${game.cardName(o)} couldn't be cast (${e.message}).` }, { by: null, manual: false }); }
    if (!ok && c.resume.orHand) orHand(game, p, c.resume.orHand);
    // "up to three spells" / "any number of …" (Ashiok, Nightmare Muse; Chandra Ablaze): asked again after each
    if (ok && c.resume.again) castAgain(game, p, c, o);
  } else if (c.kind === 'abilityTargets') { // Abstruse Archaic's copy
    const cp = game.objects.get(c.resume.uid);
    if (cp?.zone === 'stack') cp.targets = values;
  } else if (c.kind === 'mayReveal') { // Orator of Ojutai, as it's cast
    mayRevealed(game, p, c, values);
  } else if (c.kind === 'auraHost') {
    chooseAuraHost(game, p, c, values);
  } else if (c.kind === 'widen4') { // a gift's opponent, Mox Diamond's land, Gemstone Caverns
    widen4Chosen(game, p, c, values, resolveTop);
  } else if (c.kind === 'demonstrate') {
    demonstrated(game, p, c, values);
  } else if (c.kind === 'copyTargets') {
    copyTargeted(game, p, c, values);
  } else if (c.kind === 'cascade') {
    cascade?.(p, c, values);
  } else if (c.kind === 'resolve') {
    const o = game.objects.get(c.resume.uid);
    if (a.always === true && c.always && values[0] === 'yes' && !(p.alwaysYes || []).includes(c.always)) { p.alwaysYes = [...(p.alwaysYes || []), c.always]; game.emit('info', {}, { by: p.id, priv: [{ to: [p.id], fields: { text: `You will say yes every time: ${c.always.replace(/\?$/, '')}.` } }] }); }
    if (o && o.zone === 'stack') { o.resolving.answer = values; resolveTop(game, o.uid); }
  }
}

function castAgain(game, p, c, o) {
  const sp = { ...c.resume.again.spec };
  if (sp.only) sp.only = sp.only.filter((u) => u !== o.uid);
  if (sp.budget != null) { sp.budget -= manaValueOf(game, o); sp.mvLe = sp.budget; sp.count = 99; } // Rod of Absorption: a total mana value
  if (sp.budget == null || (sp.budget >= 0 && sp.only.length)) EFFECTS.castFromHandFree(game, { controller: p.id, name: c.resume.again.name }, sp);
}

// ---------------- settle ----------------
// Run state-based actions and put waiting triggers on the stack, until nothing more happens.
export function settle(game) {
  if (game.phase !== 'playing') { game.trig = []; return; }
  for (let i = 0; i < MAX_SETTLE; i++) {
    twinCopies(game); // Twinning Staff
    track(game);
    const changed = sba(game);
    if (game.choices?.length) return;
    const evs = game.trig || [];
    game.trig = [];
    game.trigRound = (game.trigRound || 0) + 1; // which events happened together (Kaya, Spirits' Justice)
    // "Whenever one or more …": a batch trigger fires once for everything that happened together
    const seen = new Map();
    game.leftNow = new Map(evs.filter((ev) => ev.type === 'move' && ev.from === 'battlefield').map((ev) => [ev.oldUid, ev]));
    let collected;
    try { collected = withStaticsMemo(game, () => { const memo = new Map(); return evs.flatMap((ev) => collectNow(game, ev, memo)); }); } finally { delete game.leftNow; }
    const found = collected.filter((t) => {
      if (nornStops(game, t)) return false; // Elesh Norn, Mother of Machines
      // "Whenever one or more …": one trigger for all of them; "that many" (eventN) is how many there were
      const key = t.def.batch ? `${t.source}|${t.def.on}|${t.def.who}|${t.def.text}` : null, first = key && seen.get(key);
      if (first && t.def.batchSum && t.event && first.event) { first.event.n = (first.event.n ?? 1) + (t.event.n ?? 1); return false; } // "that many", from events that each count some (Hero of Bretagard)
      if (first) { if (t.event && t.event.n == null && first.event) { first.event.n++; const u = t.event.uid ?? t.event.newUid; if (u) (first.event.uids ||= [first.event.uid ?? first.event.newUid]).push(u); } return false; } // `uids`: "one of them" (Descendants' Fury)
      // "This ability triggers only once each turn."
      if (t.def.oncePerTurn) {
        const o = game.objects.get(t.source), n = game.turn?.number;
        // an emblem's (no permanent): kept per player ("When you next cast a creature spell this turn", Vivien, Monsters' Advocate)
        const once = o ? (o.onceTurns ||= {}) : t.def.emblem != null ? ((game.onceEmblem ||= {})[t.controller] ||= {}) : null;
        if (once) {
          if (once[t.def.text] === n) return false;
          once[t.def.text] = n;
        }
      }
      if (key) { if (t.event && t.event.n == null) t.event = { ...t.event, n: 1 }; seen.set(key, t); }
      return true;
    });
    // APNAP: the active player's triggers go on first (and so resolve last), then each other player
    // in turn order. Within one player, the order they triggered in.
    // "If a creature you control attacking causes a triggered ability of a permanent you control to trigger, that ability triggers an
    // additional time." (Wulfgar of Icewind Dale; Wayta for a creature of yours being dealt damage): { triggersAgain: 'attacking' | 'damaged' }
    found.push(...stateTriggers(game)); // Dark Depths
    for (const t of [...found]) for (let k = extraTriggers(game, t); k > 0; k--) found.push({ ...t });
    const order = playersFrom(game, game.turn?.active);
    found.sort((a, b) => order.indexOf(a.controller) - order.indexOf(b.controller));
    game.pendingTriggers = [...(game.pendingTriggers || []), ...found];
    while (game.pendingTriggers.length) {
      if (askOrder(game)) return;
      const t = game.pendingTriggers.shift();
      if (!place(game, t)) return;
    }
    if (!changed && !evs.length && !(game.trig || []).length) return;
  }
}
function extraTriggers(game, t) {
  const src = t.source && game.objects.get(t.source);
  // a creature that died triggers as it last was ("When this creature dies" with Roaming Throne)
  const was = src?.zone === 'battlefield' ? src : t.event?.snap && [t.event.snap.uid, t.event.newUid].includes(t.source) ? t.event.snap : null;
  return triggersAgain(game, t) + nornAgain(game, t) + again7(game, t, was) + (was && was.controller === t.controller && t.def.on !== 'delayed' ? triggersAgainFor(game, was, t) : 0);
}
function triggersAgain(game, t) {
  const src = t.source && game.objects.get(t.source);
  if (!src || src.zone !== 'battlefield' || src.controller !== t.controller || !t.event) return 0;
  const why = (t.event.type === 'attackers' && t.event.controller === t.controller) || (t.event.type === 'attack' && game.objects.get(t.event.uid)?.controller === t.controller) ? 'attacking'
    : t.event.type === 'dealtDamage' && (game.objects.get(t.event.uid) || game.leftNow?.get(t.event.uid)?.snap)?.controller === t.controller ? 'damaged'
    : t.event.type === 'move' && t.event.to === 'battlefield' && (t.event.creature || (game.objects.get(t.event.newUid) && /\bArtifact\b/.test(characteristics(game, game.objects.get(t.event.newUid)).type))) ? 'entered' : null; // Panharmonicon
  const any = t.event.type === 'move' && t.event.to === 'battlefield'; // Yarok, the Desecrated: any permanent entering
  if (!why && !any) return 0;
  return game.zones.battlefield.filter((u) => { const o = game.objects.get(u), k = scriptOf(game, o)?.triggersAgain; return o.controller === t.controller && !!k && (k === why || (any && k === 'permanentEntered')) && (!o.siege || o.siege === 'Mardu'); }).length; // Windcrag Siege
}
const playersFrom = (game, pid) => {
  const i = Math.max(0, game.players.findIndex((p) => p.id === pid));
  return [...game.players.slice(i), ...game.players.slice(0, i)].map((p) => p.id);
};

// ---------------- activated abilities ----------------
// An object's activated abilities other than mana abilities: from its script and its keywords
// (equip). [{ index, def, text }]
// "Up to X target creatures you control …, where X is the number of Bobbleheads you control": X as it's activated
export function activatedOf(game, o) {
  return activatedOf0(game, o).map((ab) => (ab.def.upTo && typeof ab.def.upTo === 'object' ? { ...ab, def: { ...ab.def, upTo: withAmounts(game, ab.def.upTo, { controller: o.controller, source: o.uid }) } } : ab));
}
function activatedOf0(game, o) {
  if (o.zone === 'command' && o.isCommander) { // commander ninjutsu
    const f = faceOf(game, o), def = f.keywords.some((k) => /^commander ninjutsu$/i.test(k)) && KEYWORDS['commander ninjutsu'].fromHand(f.text);
    return def ? [{ index: 0, def, text: def.text }] : [];
  }
  if ((o.zone === 'hand' || o.zone === 'graveyard') && !o.faceDown) {
    const f = faceOf(game, o);
    const out = [];
    const from = o.zone === 'hand' ? 'fromHand' : 'fromGraveyard'; // cycling; encore
    const cycled = from === 'fromHand' ? scriptOf(game, o)?.cycled : null; // "When you cycle this card, …"
    for (const k of f.keywords.map((w) => w.toLowerCase())) { const make = KEYWORDS[k]?.[from]; const def = make && make(f.text, { ...f, mv: manaValueOf(game, o) }); if (def) out.push(cycled && /cycling$/.test(k) ? { ...def, ...(cycled.target && { target: cycled.target, upTo: cycled.upTo }), text: `${def.text} ${cycled.text}`, do: [...def.do, ...cycled.do] } : def); }
    out.push(...zoneAbilities(game, o, f, (k) => KEYWORDS[k]?.[from])); // "Each creature card in your hand has cycling {1}{U}"
    // A script's own abilities that work from the graveyard (Reassembling Skeleton) or hand.
    for (const def of scriptOf(game, o)?.activated || []) if (def.from === o.zone) out.push(def);
    return out.map((def, index) => ({ index, def, text: def.text || costLabel(def.cost) }));
  }
  // Morph: a face-down permanent of yours turns face up for its morph cost, any time (a special action)
  if (o.zone === 'battlefield' && o.faceDown && !o.token) {
    const m = /^(?:Morph|Megamorph|Disguise) ((?:\{[^}]+\})+)/m.exec(game.card(o.card)?.text || '');
    return m ? [{ index: 0, def: { cost: m[1], turnFaceUp: true, text: `Turn it face up (${m[1]})` }, text: `Turn it face up (${m[1]})` }] : [];
  }
  if (o.zone !== 'battlefield' || o.faceDown) return [];
  const out = [];
  const script = scriptOf(game, o);
  for (const def of script?.activated || []) if (!def.from) out.push(def);
  for (const def of o.copied?.extraActivated || []) out.push(def); // "except it has this ability" (Thespian's Stage)
  for (const def of o.gainedActivated || []) out.push(def); // Urza's Saga, chapter II
  for (const def of o.temp?.activated || []) out.push(def); // backup
  // granted by a static (Koth's emblem: "Mountains you control have '{T}: This land deals 1 damage to any target.'")
  for (const st of allStatics(game)) if (st.grantActivated && matches(game, st.filter, o, { controller: st.controller, source: st.source })) out.push(st.grantActivated);
  out.push(...borrowedActivated(game, o)); // Dark Impostor, Mairsil, Koh, Hazel's Brewmaster (borrowed.js)
  // Nicol Bolas, the Dragon-God: "has all loyalty abilities of all other planeswalkers on the battlefield"
  if (script?.borrowLoyalty) for (const u of game.zones.battlefield) {
    const x = game.objects.get(u);
    if (u === o.uid || !/\bPlaneswalker\b/.test(characteristics(game, x).type)) continue;
    for (const def of scriptOf(game, x)?.activated || []) if (def.loyalty != null && !def.manual) out.push({ ...def, text: `${def.text} (${game.cardName(x)}'s)` });
  }
  const text = faceOf(game, o).text;
  for (const k of characteristics(game, o).keywords) {
    const kb = KEYWORDS[k] ? k : k.replace(/ (\d+)$/, ''), kn = kb !== k ? /(\d+)$/.exec(k)[1] : null; // a granted 'crew 5' (Swift Reconfiguration)
    const make = KEYWORDS[kb]?.activated;
    if (make) for (const def of [].concat(make(kn && !new RegExp(`^${kb} ${kn}\\b`, 'mi').test(text || '') ? `${kb[0].toUpperCase()}${kb.slice(1)} ${kn}` : text) || [])) out.push(def);
  }
  // A planeswalker's printed loyalty abilities that aren't scripted can still be activated: the
  // loyalty cost is paid (once a turn, as a sorcery) and the player carries out the effect by hand.
  if (/\bPlaneswalker\b/.test(characteristics(game, o).type || '')) {
    const have = new Set(out.filter((d) => d.loyalty != null).map((d) => (d.loyaltyX ? 'X' : String(d.loyalty))));
    for (const line of String(text || '').split('\n')) {
      const m = /^([+−-]?)(\d+|X):\s*(.+)$/.exec(line.trim());
      if (!m) continue;
      const x = m[2] === 'X';
      const n = x ? 0 : (m[1] === '+' ? 1 : m[1] ? -1 : 1) * Number(m[2]);
      const key = x ? 'X' : String(n);
      if (have.has(key)) continue;
      have.add(key);
      out.push({ loyalty: n, ...(x && { loyaltyX: true }), manual: true, text: `${m[1].replace('-', '−')}${m[2]}: ${m[3]}`, do: [] });
    }
  }
  return out.map((def, index) => ({ index, def, text: def.text || costLabel(def.cost) }));
}
const costLabel = (cost) => String(cost || '');

// Split a cost string: mana symbols, {T}, "sacrifice" (this permanent).
export function parseAbilityCost(cost) {
  const s = String(cost || '');
  const tap = /\{T\}/.test(s), untap = /\{Q\}/.test(s); // {Q}: the untap symbol (Umbral Mantle)
  const sacrifice = /\bsacrifice\b/i.test(s);
  const discard = /\bdiscard\b/i.test(s);
  const exile = /\bexile\b/i.test(s); // exile it from your graveyard (encore)
  const back = /\breturn\b/i.test(s); // "Return Shigeki to its owner's hand"
  const mana = s.replace(/\{[TQ]\}/g, '').replace(/,?\s*return( this)?/ig, '').replace(/,?\s*sacrifice( this)?( \w+)?/ig, '').replace(/,?\s*discard( this)?( \w+)?/ig, '').replace(/,?\s*exile( this)?( \w+)?/ig, '').replace(/^,\s*|,\s*$/g, '').trim();
  return { tap, untap, sacrifice, discard, exile, back, mana: mana || '' };
}

// Why this ability can't be activated now (null: it can). Doesn't check targets.
export function activationProblem(game, p, o, def) {
  // Foretell: during your turn (Cosmos Charger: any player's turn)
  if (def.foretell && game.turn?.active !== p.id && !allStatics(game).some((s) => s.foretellAnyTurn && s.controller === p.id)) return 'foretell only during your turn';
  // Suspend: any time you could cast the card
  if (def.suspend && o.zone === 'hand') { const card = game.card(o.card); const late = card && timingProblem(game, p.id, card, castFaces(card)[0]); if (late) return `suspend only ${late}`; }
  if (splitSecond(game)) return 'not while a split second spell is on the stack';
  if (def.dredge) { if (p.dredge === o.uid) return 'your next draw will already return it'; if (zoneList(game, 'library', p.id).length < def.dredge) return 'too few cards in your library'; }
  if (def.plot) { const late = sorceryProblem(game, p.id); if (late) return `plot ${late}`; }
  if (def.from === 'hand') return (o.zone === 'hand' || (def.orCommand && o.zone === 'command' && o.isCommander)) && o.owner === p.id ? (def.speed === 'sorcery' && sorceryProblem(game, p.id) ? 'only as a sorcery (your main phase, empty stack)' : null) : 'only from your hand';
  if (def.from === 'graveyard' && !(o.zone === 'graveyard' && o.owner === p.id)) return 'only from your graveyard';
  if (def.from !== 'graveyard' && (def.foesOnly ? o.controller === p.id : !def.anyone && o.controller !== p.id)) return def.foesOnly ? 'only your opponents may activate it' : 'it is not yours';
  if (o.zone === 'battlefield' && hasKeyword(game, o, 'noActivate')) return "its activated abilities can't be activated";
  const c = parseAbilityCost(def.cost);
  if (c.tap && o.tapped) return 'it is tapped';
  if (c.untap && !o.tapped) return 'it is untapped ({Q} untaps it)';
  if ((c.tap || c.untap) && characteristics(game, o).creature && o.summoningSick && !hasKeyword(game, o, 'haste') && !allStatics(game).some((s) => s.activateAsThoughHaste && s.controller === o.controller)) return 'it has summoning sickness'; // Thousand-Year Elixir
  const flashLoyalty = def.loyalty != null && ((scriptOf(game, o)?.loyaltyFlashIfEntered && o.enteredTurn === game.turn?.number) // The Wandering Emperor
    || allStatics(game).some((s) => s.loyaltyAnyTurn && s.controller === p.id)); // Teferi, Temporal Archmage's emblem: any turn, at instant speed
  if (def.speed === 'sorcery' && !flashLoyalty && !(def.equip && equipAnyTime(game, p.id)) || (def.loyalty != null && def.speed !== 'instant' && !flashLoyalty)) {
    if (game.turn?.active !== p.id || !['main1', 'main2'].includes(game.turn?.step) || game.zones.stack.length) return 'only as a sorcery (your main phase, empty stack)';
  }
  if (def.speed === 'yourTurn' && game.turn?.active !== p.id) return 'only during your turn';
  if (def.speed === 'beforeAttackers' && (game.turn?.active !== p.id || !['untap', 'upkeep', 'draw', 'main1', 'beginCombat'].includes(game.turn?.step) || game.combat?.declared)) return 'only during your turn, before attackers are declared';
  if (def.activeIf && !checkIf(game, def.activeIf, { controller: p.id, source: o.uid })) return def.activeIfText || 'its condition isn\u2019t met';
  const boasts = /^Boast\b/.test(def.text || '') && staticsOf(game, p.id).some((s) => s.boastTwice); // Birgi
  if (def.oncePerTurn && o.activatedTurn === game.turn?.number && !(boasts && (o.boasted?.turn !== game.turn.number || o.boasted.n < 2))) return 'only once each turn';
  if (def.timesPerTurn && o.uses?.[def.text]?.turn === game.turn?.number && o.uses[def.text].n >= def.timesPerTurn) return def.timesPerTurn === 1 ? 'only once each turn' : `no more than ${def.timesPerTurn === 2 ? 'twice' : `${def.timesPerTurn} times`} each turn`;
  if (def.exhaust && (o.exhausted || []).includes(def.text)) return 'exhaust: only once'; // "Activate each exhaust ability only once"
  if (def.powerUp && o.poweredUp) return 'power-up: only once';
  // a planeswalker's loyalty ability: one each turn per planeswalker, and a minus cost it can pay
  if (def.loyalty != null && allStatics(game).some((s) => s.loyaltyOff)) return "players can't activate planeswalkers' loyalty abilities"; // The Immortal Sun
  if (def.loyalty != null) {
    const most = loyaltyLimit(game, p.id, o); // Kaito, Dancing Shadow and Oath of Teferi: twice; The Chain Veil: one more
    if (o.loyaltyTurn === game.turn?.number && (o.loyaltyUses || 1) >= most) return most === 1 ? 'only one loyalty ability each turn' : `only ${most} loyalty abilities each turn`;
    if (def.loyalty < 0 && (o.counters?.loyalty || 0) < -def.loyalty) return 'not enough loyalty';
  }
  if (def.lifeCost != null && p.life < lifeCostOf(game, p, def)) return `you need ${lifeCostOf(game, p, def)} life to pay`;
  if (def.energyCost && (p.counters?.energy || 0) < def.energyCost) return `you need ${'{E}'.repeat(Math.min(def.energyCost, 10))} (${def.energyCost} energy) to pay`;
  if (def.removeCounters && def.removeCounters.n !== 'all' && (def.removeCounters.kind === 'any' ? Object.values(o.counters || {}).reduce((n, k) => n + k, 0) : o.counters?.[def.removeCounters.kind] || 0) < def.removeCounters.n) return `it needs ${def.removeCounters.n === 1 ? `a ${def.removeCounters.kind} counter` : `${def.removeCounters.n} ${def.removeCounters.kind} counters`}`;
  if (def.countersAmong && countersAmong(game, p.id, o, def).length < def.countersAmong.n) return `you need ${def.countersAmong.n} counters among ${def.countersAmong.label}`; // Tekuthal
  if (def.exileGraveCost && def.exileGraveCost.n !== 'X' && graveCostCards(game, p.id, def, o).length < def.exileGraveCost.n) return `you need ${def.exileGraveCost.n === 1 ? 'a' : def.exileGraveCost.n} ${def.exileGraveCost.label} in your graveyard to exile`; // abilities.js
  if (def.unattachCost && !o.attachedTo) return "it isn't attached to anything"; // Sunforger
  if (def.if && !checkIf(game, def.if, { source: o.uid, controller: p.id })) return 'its condition is not met'; // a Spacecraft's "N+" ability
  return null;
}

// Life paid for an ability: a number, or the colors in your commanders' color identity (War Room)
export function lifeCostOf(game, p, def) {
  if (def.lifeCost !== 'commanderColors') return Number(def.lifeCost) || 0;
  const colors = new Set();
  for (const o of game.objects.values()) if (o.isCommander && o.owner === p.id && !o.token) for (const c of game.card(o.card)?.identity || []) colors.add(c);
  return colors.size;
}

// Mana for an ability, with discounts (Fervent Champion's equip discount).
function abilityManaCost(game, o, def, targets) {
  const cost = anyColorPips(game, o.controller ?? o.owner, blackByLife(game, o.controller ?? o.owner, printedManaCost(game, o, def, targets)), !!def.anyMana || anyColorHere(game, o)), c = def.chosenColorOnly && o.chosenColor;
  if (c && cost.generic) { cost.pips.push(...parseCost(`{${c}}`.repeat(cost.generic)).pips); cost.generic = 0; } // "Spend only mana of the chosen color to activate this ability." (Throne of Eldraine)
  return cost;
}
function printedManaCost(game, o, def, targets) {
  const cost = parseCost(parseAbilityCost(def.cost).mana);
  // Bruenor, Kíli: the first equip ability its controller activates each turn may cost {0}
  if (def.equip && (freeEquip(game, o.controller) || equipFree(game, o.controller))) return parseCost(''); // equipFree: Puresteel Paladin (abilities.js)
  if (def.plot) cost.generic = Math.max(0, cost.generic - allStatics(game).filter((s) => s.plotLess && s.controller === o.owner).reduce((n, s) => n + s.plotLess, 0)); // Doc Aurlock, Grizzled Genius
  if (def.unlock != null) cost.generic = Math.max(0, cost.generic - allStatics(game).filter((s) => s.unlockLess && s.controller === o.controller).reduce((n, s) => n + s.unlockLess, 0)); // Inquisitive Glimmer
  // Cosmos Charger: "Foretelling cards from your hand costs {1} less"
  if (def.foretell) cost.generic = Math.max(0, cost.generic - allStatics(game).filter((s) => s.foretellLess && s.controller === o.owner).reduce((n, s) => n + s.foretellLess, 0));
  // "The first card you foretell each turn costs {0} to foretell." (Ranar)
  if (def.foretell && game.playerById(o.owner)?.foretoldTurn !== game.turn?.number && allStatics(game).some((s) => s.firstForetellFree && s.controller === o.owner)) return parseCost('');
  // "Activated abilities of Foods you control cost {1} less to activate." (Sam, Loyal Attendant): { abilityLess: { filter, n } }
  if (o.zone === 'battlefield') for (const s of allStatics(game)) if (s.abilityLess && s.controller === o.controller && matches(game, s.abilityLess.filter, o, { controller: s.controller, source: s.source })) {
    // `min`: "This effect can't reduce the mana in that cost to less than one mana." (Training Grounds), {X} included
    const { n, min = 0 } = s.abilityLess;
    if (min && cost.x) cost.less = (cost.less || 0) + n, cost.leastTotal = min;
    else cost.generic = Math.max(Math.min(cost.generic, Math.max(0, min - cost.pips.length)), cost.generic - n);
  }
  // Tezzeret, Betrayer of Flesh: "The first activated ability of an artifact you activate each turn costs {2} less"
  if (/\bArtifact\b/.test(characteristics(game, o).type) && game.playerById(o.controller)?.artifactAbilityTurn !== game.turn?.number) {
    const less = allStatics(game).filter((s) => s.artifactAbilityLess && s.controller === o.controller).reduce((n, s) => n + s.artifactAbilityLess, 0);
    if (less) cost.generic = Math.max(0, cost.generic - less);
  }
  // Power-up: "Reduce the cost by his mana cost if he entered this turn": each of his pips pays a matching
  // one, the rest of his cost pays generic
  if (def.powerUp && o.enteredTurn === game.turn?.number) {
    const own = parseCost(String(game.card(o.card)?.faces?.[o.face || 0]?.cost ?? game.card(o.card)?.cost ?? ''));
    let spare = own.generic;
    for (const pip of own.pips) {
      const i = cost.pips.findIndex((q) => q.colors.length === 1 && pip.colors.includes(q.colors[0]));
      if (i >= 0) cost.pips.splice(i, 1); else spare++;
    }
    cost.generic = Math.max(0, cost.generic - spare);
  }
  // "This ability costs {2} less to activate if it targets two creatures you control." (Wayta): { lessIfOwnTargets: 2 }
  if (def.lessIfOwnTargets && targets?.length >= 2 && targets.every((u) => game.objects.get(u)?.controller === o.controller)) cost.generic = Math.max(0, cost.generic - def.lessIfOwnTargets);
  // "This ability costs {1} less to activate for each legendary creature you control": { less: count }
  if (def.less != null) cost.generic = Math.max(0, cost.generic - withAmounts(game, def.less, { controller: o.controller, source: o.uid }));
  // "Equip {4}. This ability costs {3} less to activate if you're the monarch." (Crown of Gondor): { equipLess: count }
  if (def.equip && scriptOf(game, o)?.equipLess != null) cost.generic = Math.max(0, cost.generic - withAmounts(game, scriptOf(game, o).equipLess, { controller: o.controller, source: o.uid }));
  // "Equip {10}. This ability costs {X} less to activate, where X is the power of the creature it targets." (Belt of Giant Strength)
  if (def.equip && targets?.[0] && scriptOf(game, o)?.equipLessTargetPower) { const t = game.objects.get(targets[0]); if (t?.zone === 'battlefield') cost.generic = Math.max(0, cost.generic - Math.max(0, characteristics(game, t).power || 0)); }
  if (def.equip && scriptOf(game, o)?.equipLessTargetColors) cost.generic = Math.max(0, cost.generic - colorsLess(game, o, targets?.[0])); // Dragonfire Blade
  if (def.equip && targets?.[0]) {
    const t = game.objects.get(targets[0]);
    const less = (scriptOf(game, t)?.static || []).reduce((n, s) => n + (s.equipCostLess || 0), 0);
    cost.generic = Math.max(0, cost.generic - less);
  }
  // Strong Back: "Equip abilities you activate that target enchanted creature cost {3} less to activate."
  if (def.equip) for (const s of allStatics(game)) if (s.equipLessOnHost && s.controller === o.controller) { const host = game.objects.get(s.source)?.attachedTo; if (host && (!targets?.[0] || targets[0] === host)) cost.generic = Math.max(0, cost.generic - s.equipLessOnHost); }
  // "Equip abilities you activate cost {1} less to activate" (Nahiri, Storm of Stone, during your turn): { equipYouLess: n }
  if (def.equip) cost.generic = Math.max(0, cost.generic - allStatics(game).filter((s) => s.equipYouLess && s.controller === o.controller).reduce((n, s) => n + s.equipYouLess, 0));
  if (o.zone === 'battlefield' && targets?.length) cost.generic = Math.max(0, cost.generic - loadedLess(game, o, targets)); // Professor Hojo
  // Tithe Taker: "During your turn, … abilities your opponents activate cost {1} more to activate unless they're mana abilities."
  for (const s of allStatics(game)) if (s.taxOpponentAbilities && s.controller !== o.controller && (!s.yourTurn || game.turn?.active === s.controller)) cost.generic += s.taxOpponentAbilities;
  return cost;
}

// Is this player's next equip free ("the first equip ability you activate each turn")?
export function freeEquip(game, pid) {
  if (game.playerById(pid)?.equipTurn === game.turn?.number) return false;
  return allStatics(game).some((s) => s.freeEquip && s.controller === pid);
}

// What a "Tap N untapped … you control" cost may tap: tokens and noncreatures first, so the creatures stay free.
function tapCandidates(game, pid, o, def, c = parseAbilityCost(def.cost)) {
  return game.zones.battlefield.map((u) => game.objects.get(u))
    .filter((x) => !!x.tapped === !!def.tapCost.untap && !(c.tap && x.uid === o.uid) && matches(game, def.tapCost.filter, x, { controller: pid, source: o.uid }))
    .sort((x, y) => (characteristics(game, x).creature ? 1 : 0) - (characteristics(game, y).creature ? 1 : 0) || (y.token ? 1 : 0) - (x.token ? 1 : 0));
}

// Crew: an untapped creature you control other than the Vehicle; their total power.
const crewable = (game, x, pid, vehicle) => !!x && x.zone === 'battlefield' && x.controller === pid && !x.tapped && x.uid !== vehicle.uid && characteristics(game, x).creature;
// "This token crews Vehicles as though its power were 2 greater" (the Pilot token): a static crewBonus
const crewBonusOf = (game, x) => (scriptOf(game, x)?.static || []).reduce((n, s) => n + (s.crewBonus || 0), 0);
const crewPower = (game, xs) => xs.reduce((n, x) => n + Math.max(0, (characteristics(game, x).power || 0) + crewBonusOf(game, x)), 0);

// The `activate` action: { uid, index, targets? }. Costs are paid (mana auto-paid, tap, sacrifice),
// then the ability goes on the stack.
// "Discard a creature card" as a cost (Fauna Shaman): { discardCost: true, discardType: 'Creature' }
const discardFits = (game, def, d) => !def.discardType || new RegExp(`\\b${def.discardType}\\b`).test(game.card(d.card)?.faces?.[0]?.type || game.card(d.card)?.type || '');
export function activate(game, p, a) {
  const o = game.objects.get(a.uid);
  if (!o || !['battlefield', 'hand', 'graveyard', 'command'].includes(o.zone)) throw new GameError('Activate abilities of permanents on the battlefield');
  const ab = activatedOf(game, o)[a.index | 0];
  if (!ab) throw new GameError('No such ability');
  const why = activationProblem(game, p, o, ab.def);
  if (why) throw new GameError(`Can't activate that: ${why}`);
  const name = game.cardName(o);
  const src = { uid: null, sourceUid: o.uid, controller: p.id };
  const targets = ab.def.target ? pickTargets(game, src, ab.def, a.targets ?? null, { name }) : null;
  const c = parseAbilityCost(ab.def.cost);
  // "Discard a card with mana value X: Counter target spell with mana value X." (Kozilek)
  if (ab.def.discardMvTarget) { const d = a.discard != null && game.objects.get(a.discard), t = game.objects.get(targets?.[0]); if (!d || !t || d.zone !== 'hand' || manaValueOf(game, d) !== manaValueOf(game, t)) throw new GameError(`${name}: discard a card with the same mana value as that spell (${t ? manaValueOf(game, t) : '?'})`); }
  // "Sacrifice a Goblin": the permanent named, one the filter allows
  let fodder = null;
  if (ab.def.sacrificeCost && ab.def.sacrificeN > 1) { // "Sacrifice two Foods": that many different ones
    const picked = [...new Set([].concat(a.sacrifice ?? []))].map((u) => game.objects.get(u));
    const fits = (f) => !!f && f.zone === 'battlefield' && sacOk(game, ab.def.sacrificeCost, f, { controller: p.id, source: o.uid });
    if (picked.length !== ab.def.sacrificeN || !picked.every(fits) || (ab.def.sacrificeSlots && !fitsSlots(game, ab.def.sacrificeSlots, picked))) throw new GameError(`Choose ${ab.def.sacrificeN} to sacrifice for ${name}'s ability`);
    fodder = picked;
  } else if (ab.def.sacrificeCost) {
    fodder = a.sacrifice != null ? game.objects.get([].concat(a.sacrifice)[0]) : null;
    if (!fodder || !(ab.def.bounceCost || ab.def.counterFrom || ab.def.exileCost ? matches : sacOk)(game, ab.def.sacrificeCost, fodder, { controller: p.id, source: o.uid })) throw new GameError(`Choose what to sacrifice for ${name}'s ability`);
  }
  // "Discard a card" (a Blood token): the card named, from your hand; "Discard two cards" (Solphim): discardN of them
  let discard = null, discardMore = [];
  if (ab.def.discardCost) {
    const n = ab.def.discardN || 1, ds = [...new Set([].concat(a.discard ?? []))].map((u) => game.objects.get(u));
    if (ds.length !== n || ds.some((d) => !d || d.zone !== 'hand' || d.owner !== p.id || d.uid === o.uid || !discardFits(game, ab.def, d))) throw new GameError(`Choose ${n > 1 ? `${n} cards` : `a ${ab.def.discardType ? `${ab.def.discardType.toLowerCase()} ` : ''}card`} to discard for ${name}'s ability`);
    [discard, ...discardMore] = ds;
  }
  // "Tap two untapped artifacts you control": the ones named (a.tapFor), else the first that fit, tokens first
  let tapFor = null;
  if (ab.def.tapCost) {
    const { filter, n, untap = false } = ab.def.tapCost; // untap: "Untap a tapped creature you control" (Halo Fountain)
    const fits = (x) => !!x && x.zone === 'battlefield' && !!x.tapped === untap && !(c.tap && x.uid === o.uid) && matches(game, filter, x, { controller: p.id, source: o.uid });
    const named = [...new Set([].concat(a.tapFor ?? a.tapWith ?? []))].map((u) => game.objects.get(u));
    tapFor = named.length ? named : tapCandidates(game, p.id, o, ab.def, c).slice(0, n);
    if (tapFor.length !== n || !tapFor.every(fits)) throw new GameError(`${name}: ${untap ? 'untap' : 'tap'} ${n} ${untap ? 'tapped' : 'untapped'} ${filter.split('.')[0]}${n > 1 ? 's' : ''} you control`);
  }
  // Crew N: the untapped creatures named, other than this, with total power N or more
  let crew = null;
  if (ab.def.station) { // Station: exactly one other untapped creature
    crew = [...new Set(Array.isArray(a.crew) ? a.crew : [])].map((u) => game.objects.get(u));
    if (crew.length !== 1 || !crewable(game, crew[0], p.id, o)) throw new GameError('Station: choose another untapped creature you control to tap');
  }
  if (ab.def.crew) {
    crew = [...new Set(Array.isArray(a.crew) ? a.crew : [])].map((u) => game.objects.get(u));
    if (crew.some((x) => !crewable(game, x, p.id, o))) throw new GameError('Crew with untapped creatures you control');
    if (crewPower(game, crew) < ab.def.crew) throw new GameError(`Crew ${ab.def.crew}: tap creatures with total power ${ab.def.crew} or more`);
  }
  // "Sacrifice X Treasures" (Grim Hireling), "Sacrifice X Clues" (Lonis): X (a.x) of them, tapped ones first; they can't also pay the mana
  const xFodder = ab.def.sacrificeXCost ? xFodderOf(game, p.id, o, ab.def).slice(0, Math.max(0, Math.floor(Number(a.x) || 0))) : [];
  if (ab.def.sacrificeXCost && xFodder.length < (ab.def.minX || 0)) throw new GameError(`${name}: X can't be less than ${ab.def.minX}`);
  if (ab.def.xPower && targets?.some((u) => printedPower(game, game.objects.get(u)) > xFodder.length)) throw new GameError(`${name}: the target's power can't be more than X`); // Ruthless Technomancer
  // "Exile X cards from your graveyard" (Taigam, Sidisi's Hand): X is a.x, at most the cards there
  const yardX = ab.def.exileGraveCost?.n === 'X' ? Math.max(0, Math.floor(Number(a.x) || 0)) : 0;
  if (yardX && yardX > graveCostCards(game, p.id, ab.def, o).length) throw new GameError(`There aren't ${yardX} cards in your graveyard to exile`);
  const cost = abilityManaCost(game, o, ab.def, targets);
  const sources = sourcesFor(game, pickSources(game, p.id, a.pay ?? null), ab.def.foretell ? { foretell: true } : { ability: o }).filter((s) => !(c.tap && s.uid === o.uid) && !xFodder.includes(s.uid));
  // {X}: the value chosen (a.x)
  // xIsTargetMv: "target creature card with mana value X" (Lazotep Quarry): the target sets X
  // xIsTargets: "Return X target cards" (Shigeki): X is how many were named
  const x = cost.x && ab.def.xIsTargets ? targets.length : cost.x && ab.def.xIsTargetMv ? manaValueOf(game, game.objects.get(targets[0])) : cost.x ? Math.max(ab.def.minX || 0, Math.min(99, Math.floor(Number(a.x) || 0))) : 0;
  // "−X": X loyalty counters, at most as many as it has
  const lx = ab.def.loyaltyX ? Math.max(0, Math.min(o.counters?.loyalty || 0, Math.floor(Number(a.x) || 0))) : 0;
  // Waterbend {3}: your untapped artifacts and creatures help, each paying {1}: the ones named (a.convoke), else as few as it takes
  let water = null;
  if (ab.def.waterbend) {
    const can = waterbenders(game, p.id, c.tap ? o.uid : null), named = [...new Set([].concat(a.convoke ?? []))];
    if (named.some((u) => !can.includes(u))) throw new GameError('Waterbend with untapped artifacts and creatures you control');
    const opts = { pool: poolFor(game, p, null, 0, o), sources, life: p.life, x };
    water = named.length ? { tapped: named, payment: waterPay(cost, opts, named) } : waterHelp(game, cost, opts, can);
    if (named.length > (cost.generic || 0) + (cost.x || 0) * x) throw new GameError('That is more than it takes to waterbend this');
  }
  // a land about to become a creature isn't tapped for its own ability when something else can pay (Mutavault)
  const others = a.pay == null && (ab.def.do || []).some((e) => e.animate && e.to === 'self') ? sources.filter((s) => s.uid !== o.uid) : sources;
  const payWith = (from) => solve(cost, { pool: poolFor(game, p, null, 0, o), sources: from, life: p.life, x });
  const payment = water ? water.payment : ab.def.waterbend ? null : payWith(others) || (others !== sources ? payWith(sources) : null);
  if (!payment) throw new GameError(`Not enough mana to activate that (${costText(cost)}${a.pay != null ? ' from the sources you picked' : ''})`);
  applyPayment(game, p, payment);
  if (water) { for (const u of water.tapped) game.objects.get(u).tapped = true; noteBend(game, p.id, 'water'); }
  if (ab.def.unlock != null) { unlockDoor(game, p, o, ab.def.unlock); return; } // a Room's locked door: a special action
  if (ab.def.dredge) { // dredge: chosen ahead of the draw it replaces (zones.js drawCards)
    p.dredge = o.uid;
    game.emit('note', { text: `${p.name} will dredge ${game.cardName(o)} instead of their next draw.` }, { by: p.id });
    return;
  }
  if (ab.def.plot) { // plot: a special action; exiled face up, castable free from a later turn on
    const { obj } = moveObject(game, o, 'exile', { by: p.id, quiet: true });
    if (obj) obj.playableBy = { pid: p.id, turn: game.turn?.number, after: true, free: true, plotted: true, castOnly: true };
    game.emit('plot', { uid: obj?.uid, text: `${p.name} plotted ${game.cardName(obj || o)}: they may cast it free on a later turn.` }, { by: p.id });
    return;
  }
  if (ab.def.foretell) { // foretell: a special action; the card is exiled face down until a later turn
    const { obj } = moveObject(game, o, 'exile', { by: p.id, quiet: true, faceDown: true });
    if (obj) obj.foretold = game.turn?.number ?? 0;
    p.foretoldTurn = game.turn?.number;
    game.emit('foretell', { uid: obj?.uid, text: `${p.name} foretold a card (exiled face down).` }, { by: p.id });
    record(game, { type: 'foretold', uid: obj?.uid, pid: p.id });
    return;
  }
  if (ab.def.suspend) { // suspend: a special action; exiled face up with its time counters
    const { obj } = moveObject(game, o, 'exile', { by: p.id, quiet: true });
    if (obj) { obj.suspended = true; obj.counters = { ...(obj.counters || {}), time: ab.def.suspend }; }
    game.emit('suspend', { uid: obj?.uid, text: `${p.name} suspended ${game.cardName(obj || o)} with ${ab.def.suspend} time counter${ab.def.suspend === 1 ? '' : 's'}.` }, { by: p.id });
    return;
  }
  if (ab.def.turnFaceUp) { // morph: a special action, so nothing goes on the stack
    o.faceDown = false;
    if (/^Megamorph\b/m.test(game.card(o.card)?.text || '')) putCounters(game, o, '+1/+1', 1, p.id);
    game.emit('flip', { uid: o.uid, faceDown: false, card: o.card, text: `${p.name} turned a face-down creature face up for its morph cost: ${game.cardName(o)}.` }, { by: p.id });
    record(game, { type: 'turnedFaceUp', uid: o.uid, pid: p.id });
    return;
  }
  if (c.tap) o.tapped = true;
  if (c.untap) untapOne(game, o);
  if (ab.def.unattachCost) o.attachedTo = null;
  if (ab.def.countersAmong) spendAmong(game, p.id, o, ab.def);
  if (ab.def.lifeCost != null) payLife(game, p, lifeCostOf(game, p, ab.def));
  if (ab.def.energyCost) p.counters.energy -= ab.def.energyCost; // "Pay {E}{E}"
  const energyX = ab.def.energyMv ? manaValueOf(game, game.objects.get(targets[0])) : 0; // "Pay X {E}: … target creature card with mana value X" (Chthonian Nightmare); its target word keeps to what can be paid
  if (energyX) p.counters.energy -= energyX;
  if (ab.def.counterCost) putCounters(game, o, ab.def.counterCost, 1, p.id); // "Put a -1/-1 counter on this creature:" (Devoted Druid; state-based actions follow)
  if (ab.def.discardHandCost) { const hand = [...zoneList(game, 'hand', p.id)]; for (const u of hand) moveObject(game, game.objects.get(u), 'graveyard', { by: p.id, quiet: true }); if (hand.length) (game.trig ||= []).push({ type: 'discards', pid: p.id, n: hand.length }); } // "Discard your hand" as a cost (Slate of Ancestry)
  const exiledForCost = [];
  if (ab.def.exileGraveCost) for (const x of graveCostCards(game, p.id, ab.def, o).slice(0, ab.def.exileGraveCost.n === 'X' ? yardX : ab.def.exileGraveCost.n)) exiledForCost.push(moveObject(game, x, 'exile', { by: p.id, quiet: true }).obj?.uid); // "Exile a creature card from your graveyard" as a cost (abilities.js)
  let countersRemoved = null; // "Remove all eyeball counters from this artifact" (Jar of Eyeballs): X is how many came off
  if (ab.def.removeCounters?.kind === 'any') { // "Remove two counters": of any kind, the +1/+1 counters last (Ghost-Spider)
    for (let n = ab.def.removeCounters.n; n > 0; n--) { const k = Object.keys(o.counters).filter((x) => o.counters[x] > 0).sort((x, y) => (x === '+1/+1') - (y === '+1/+1'))[0]; if (!k) break; o.counters[k] -= 1; if (!o.counters[k]) delete o.counters[k]; }
  } else if (ab.def.removeCounters) { const { kind } = ab.def.removeCounters, n = ab.def.removeCounters.n === 'all' ? (o.counters?.[kind] || 0) : ab.def.removeCounters.n; countersRemoved = n; o.counters[kind] = (o.counters[kind] || 0) - n; if (o.counters[kind] <= 0) delete o.counters[kind]; }
  for (const x of crew || []) x.tapped = true;
  if (ab.def.crew) o.crewedBy = { turn: game.turn?.number, uids: [...(o.crewedBy?.turn === game.turn?.number ? o.crewedBy.uids : []), ...crew.map((x) => x.uid)] }; // "target creature that crewed it this turn"
  for (const x of tapFor || []) if (ab.def.tapCost.untap) untapOne(game, x); else x.tapped = true;
  o.activatedTurn = game.turn?.number;
  if (/^Boast\b/.test(ab.def.text || '')) o.boasted = { turn: game.turn?.number, n: o.boasted?.turn === game.turn?.number ? o.boasted.n + 1 : 1 };
  if (ab.def.timesPerTurn) { const k = ab.def.text, t = game.turn?.number; const u = (o.uses ||= {}); u[k] = u[k]?.turn === t ? { turn: t, n: u[k].n + 1 } : { turn: t, n: 1 }; } // "Activate no more than twice each turn"
  if (ab.def.exhaust) o.exhausted = [...(o.exhausted || []), ab.def.text];
  // "Whenever an opponent activates an ability of an artifact, creature, or land …, if it isn't a mana ability" (Harsh Mentor)
  if (o.zone === 'battlefield' && /\b(Artifact|Creature|Land)\b/.test(characteristics(game, o).type) && !(ab.def.do || []).some((e) => e.addMana || e.addManaCombo)) record(game, { type: 'activatedAbility', pid: p.id, player: p.id, uid: o.uid });
  if (ab.def.powerUp) o.poweredUp = true; // "Activate each power-up ability only once"
  if (/\bArtifact\b/.test(characteristics(game, o).type)) p.artifactAbilityTurn = game.turn?.number;
  if (ab.def.equip) p.equipTurn = game.turn?.number; // only the first equip each turn can be free
  if (ab.def.loyalty != null) { // the loyalty cost: put on or remove loyalty counters
    o.counters.loyalty = Math.max(0, (o.counters.loyalty || 0) + (ab.def.loyalty > 0 ? playerCountersAfter(game, p.id, ab.def.loyalty, p.id, true) : ab.def.loyalty) - lx);
    o.loyaltySet = true;
    o.loyaltyUses = o.loyaltyTurn === game.turn?.number ? (o.loyaltyUses || 0) + 1 : 1;
    o.loyaltyTurn = game.turn?.number;
  }
  const card = o.card, countersWere = c.sacrifice && Object.keys(o.counters || {}).length ? { ...o.counters } : null;
  const powerWas = c.sacrifice && o.zone === 'battlefield' ? characteristics(game, o).power ?? 0 : null; // "where X is this creature's power" (Wall of Limbs)
  const gearWas = c.sacrifice ? game.zones.battlefield.filter((u) => game.objects.get(u).attachedTo === o.uid) : [];
  if (c.sacrifice) moveObject(game, o, 'graveyard', { by: p.id, quiet: true, sacrifice: true });
  if (c.back) moveObject(game, o, 'hand', { by: p.id, quiet: true });
  const fodderName = fodder && [].concat(fodder).map((f) => game.cardName(f)).join(', ');
  const fodderWas = fodder && !Array.isArray(fodder) && (({ power, toughness }) => ({ power: power || 0, toughness: toughness || 0, mv: fodder.token ? 0 : manaValueOf(game, fodder), legendary: /\bLegendary\b/.test(characteristics(game, fodder).type) }))(characteristics(game, fodder));
  // "Return an artifact you control to its owner's hand" as a cost (Master Transmuter): { sacrificeCost: filter, bounceCost: true }
  // "Remove a quest counter from a permanent you control" (Duchess): { sacrificeCost: 'permanent.you.has-quest', counterFrom: 'quest' }
  if (ab.def.counterFrom) for (const f of [].concat(fodder || [])) { const k = ab.def.counterFrom === 'any' ? Object.keys(f.counters || {}).sort((a, b) => /^(-1|stun)/.test(b) - /^(-1|stun)/.test(a))[0] : ab.def.counterFrom; f.counters[k] -= 1; if (!(f.counters[k] > 0)) delete f.counters[k]; } // 'any': a harmful one first (O'aka)
  else for (const f of [].concat(fodder || [])) moveObject(game, f, ab.def.exileCost ? 'exile' : ab.def.bounceCost ? 'hand' : 'graveyard', { by: p.id, quiet: true, ...(!ab.def.bounceCost && !ab.def.exileCost && { sacrifice: true }) }); // exileCost: "Exile a creature you control" (The Soul Stone)
  for (const u of xFodder) moveObject(game, game.objects.get(u), 'graveyard', { by: p.id, quiet: true, sacrifice: true });
  const discardName = discard && [discard, ...discardMore].map((d) => game.cardName(d)).join(', ');
  for (const d of discard ? [discard, ...discardMore] : []) { moveObject(game, d, 'graveyard', { by: p.id, quiet: true }); record(game, { type: 'discard', pid: p.id, card: d.card }); }
  if (discard) record(game, { type: 'discards', pid: p.id, n: 1 + discardMore.length });
  if (c.discard) { moveObject(game, o, 'graveyard', { by: p.id, quiet: true }); record(game, { type: 'discard', pid: p.id, card }); record(game, { type: 'discards', pid: p.id, n: 1 }); }
  if (c.exile && (o.zone === 'graveyard' || o.zone === 'hand' || o.zone === 'battlefield')) moveObject(game, o, 'exile', { by: p.id, quiet: true }); // "Exile ~" as a cost (Hanged Executioner) or from the graveyard (encore)
  game.emit('activate', { uid: o.uid, pid: p.id, text: `${p.name} ${c.discard ? `discarded ${name}` : c.exile ? `exiled ${name} from their ${ab.def.from === 'hand' ? 'hand' : 'graveyard'}` : `activated ${name}'s ability`}${c.sacrifice ? ' (sacrificing it)' : ''}${fodder ? ` (${ab.def.counterFrom ? `a ${ab.def.counterFrom} counter from` : ab.def.bounceCost ? 'returning' : ab.def.exileCost ? 'exiling' : 'sacrificing'} ${fodderName}${ab.def.bounceCost ? ' to hand' : ''})` : ''}${discard ? ` (discarding ${discardName})` : ''}${crew ? ` (tapping ${crew.map((x) => game.cardName(x)).join(', ')})` : ''}${tapFor ? ` (tapping ${tapFor.map((x) => game.cardName(x)).join(', ')})` : ''}${ab.def.text ? `: ${ab.def.text}` : ''}${ab.def.manual ? ' (not automated: carry it out by hand when it resolves)' : ''}.` }, { by: p.id });
  const st = putAbility(game, { source: o.uid, card, controller: p.id, def: ab.def, kind: 'activated', targets, name });
  if (cost.x) st.x = x;
  if (ab.def.energyMv) st.x = energyX;
  if (ab.def.sacrificeXCost) st.x = xFodder.length;
  if (ab.def.exileGraveCost?.n === 'X') st.x = yardX;
  if (countersRemoved != null) st.countersRemoved = countersRemoved;
  if (powerWas != null) st.powerWas = Math.max(0, powerWas);
  if (gearWas.length || countersWere) st.zackLeft = { counters: countersWere || {}, gear: gearWas }; // Zack Fair
  if (exiledForCost.length) st.exiledForCost = exiledForCost; // Coin of Fate
  if (countersWere) st.countersWere = countersWere; // "the number of charge counters on this land", sacrificed to pay
  if (ab.def.loyaltyX) st.x = lx;
  if (!ab.def.mana && !(ab.def.do || []).some((e) => e.addMana || e.addManaCombo)) record(game, { type: 'abilityActivated', uid: o.uid, stackUid: st.uid, controller: p.id });
  if (ab.def.loyalty != null) record(game, { type: 'loyaltyActivated', uid: o.uid, controller: p.id }); // "Whenever you activate a loyalty ability" (Ajani Unrelenting)
  if (fodderWas) st.sacrificed = [{ ...fodderWas, card: fodder.card, ...(fodder.token && { token: structuredClone(fodder.token) }) }]; // "the sacrificed creature's power" (Greater Good); Cleaver Skaab copies it
  if (discard) st.discardedMv = Number(game.card(discard.card)?.mv) || 0; // "equal to the discarded card's mana value" (Mercurial Chemister)
  if (discard) st.discardedCreature = /\bCreature\b/.test(game.card(discard.card)?.type || ''); // "If the discarded card was a creature card" (Moria Scavenger)
  if (ab.def.station) st.stationPower = Math.max(0, characteristics(game, crew[0]).power || 0);
}

// For the view: my permanents' activated abilities and whether each can be activated now.
export function abilitiesFor(game, pid) {
  const p = game.playerById(pid);
  if (!p || p.lost || game.phase !== 'playing') return {};
  const out = {};
  for (const uid of [...game.zones.battlefield, ...(game.zones.byPlayer[pid]?.hand || []), ...(game.zones.byPlayer[pid]?.graveyard || []), ...(game.zones.byPlayer[pid]?.command || [])]) {
    const o = game.objects.get(uid);
    if (o.zone === 'battlefield' && o.controller !== pid && !foreignAbilities(game, o)) continue;
    const list = activatedOf(game, o).filter((ab) => o.zone !== 'battlefield' || o.controller === pid || ab.def.foesOnly || ab.def.anyone);
    if (!list.length) continue;
    out[uid] = list.map((ab) => {
      const why = activationProblem(game, p, o, ab.def);
      const src = { uid: null, sourceUid: o.uid, controller: pid };
      const targets = ab.def.target ? legalTargets(game, src, ab.def, pid) : null;
      const cost = abilityManaCost(game, o, ab.def, null);
      const paySources = sourcesFor(game, manaSources(game, pid), ab.def.foretell ? { foretell: true } : { ability: o }).filter((s) => s.uid !== o.uid || !parseAbilityCost(ab.def.cost).tap);
      const xFodder = ab.def.sacrificeXCost ? xFodderOf(game, pid, o, ab.def) : null; // "Sacrifice X Treasures"
      const without = (x) => (xFodder ? paySources.filter((s) => !xFodder.slice(0, x).includes(s.uid)) : paySources);
      const benders = ab.def.waterbend ? waterbenders(game, pid, parseAbilityCost(ab.def.cost).tap ? o.uid : null) : null;
      const payAt = (x) => { const opts = { pool: poolFor(game, p, null, 0, o), sources: without(x), life: p.life, x }; return benders ? waterHelp(game, cost, opts, benders)?.payment : solve(cost, opts); };
      const pay = xFodder && xFodder.length < (ab.def.minX || 0) ? null : payAt(ab.def.sacrificeXCost ? 0 : ab.def.minX || 0);
      let maxX = ab.def.minX || 0; // {X}: the most it can pay
      if (cost.x && pay) while (maxX < 20 && payAt(maxX + 1)) maxX++;
      if (xFodder && pay) while (maxX < xFodder.length && payAt(maxX + 1)) maxX++;
      const sacrifice = ab.def.sacrificeCost ? game.zones.battlefield.filter((u) => (ab.def.bounceCost || ab.def.counterFrom || ab.def.exileCost ? matches : sacOk)(game, ab.def.sacrificeCost, game.objects.get(u), { controller: pid, source: o.uid })) : null;
      const hand = ab.def.discardCost ? (game.zones.byPlayer[pid]?.hand || []).filter((u) => u !== o.uid && discardFits(game, ab.def, game.objects.get(u))) : null;
      const tapWith = ab.def.tapCost ? game.zones.battlefield.filter((u) => !(parseAbilityCost(ab.def.cost).tap && u === o.uid) && matches(game, ab.def.tapCost.filter, game.objects.get(u), { controller: pid, source: o.uid })) : null;
      const crew = ab.def.crew || ab.def.station ? game.zones.battlefield.map((u) => game.objects.get(u)).filter((x) => crewable(game, x, pid, o)) : null;
      const slots = ab.def.sacrificeSlots && sacrifice ? slotFill(game, ab.def.sacrificeSlots, sacrifice) : null; // "a Swamp and a Forest" (Jarad)
      const why2 = why || (ab.def.sacrificeSlots && !slots ? 'nothing to sacrifice' : null) || (sacrifice && sacrifice.length < (ab.def.sacrificeN || 1) ? (ab.def.counterFrom ? `no ${ab.def.counterFrom} counter to remove` : ab.def.bounceCost ? 'nothing to return' : ab.def.exileCost ? 'no creature to exile' : 'nothing to sacrifice') : null) || (hand && hand.length < (ab.def.discardN || 1) ? (ab.def.discardN > 1 ? 'too few cards to discard' : 'no card to discard') : null) || (ab.def.discardMvTarget && !sameMvPair(game, pid) ? 'no spell with the mana value of a card in your hand' : null) || (crew && crewPower(game, crew) < (ab.def.crew || 0) ? `not enough power to crew ${ab.def.crew}` : null) || (ab.def.station && !crew.length ? 'no other untapped creature to tap' : null) || (ab.def.tapCost && tapCandidates(game, pid, o, ab.def).length < ab.def.tapCost.n ? `not enough ${ab.def.tapCost.untap ? 'tapped' : 'untapped'} ${ab.def.tapCost.filter.split('.')[0]}s to tap` : null);
      if (ab.def.loyaltyX) maxX = o.counters?.loyalty || 0;
      const yardXCost = ab.def.exileGraveCost?.n === 'X';
      if (yardXCost) maxX = graveCostCards(game, pid, ab.def, o).length;
      return { index: ab.index, text: ab.text, cost: ab.def.cost, ...(((cost.x && !ab.def.xIsTargetMv && !ab.def.xIsTargets) || ab.def.loyaltyX || xFodder || yardXCost) && { hasX: true, maxX }), ...(benders?.length && { waterbend: benders }), ...(ab.def.loyalty != null && { loyalty: ab.def.loyaltyX ? '−X' : ab.def.loyalty }), ...(ab.def.manual && { manual: true }), ok: !why2 && !!pay && (!targets || canTarget(game, src, ab.def, pid)), why: why2, targets, upTo: ab.def.upTo ?? null, ...(targets && { aim: { ...withSlots(game, src, ab.def, pid), min: targetCount(ab.def)[0], max: Math.min(ab.def.xIsTargets ? maxX : 99, targetCount(ab.def)[1]), ...(xTargets(ab.def) && { x: ab.def.count === 'X' ? 'exactly' : 'upTo' }), ...(ab.def.sameOwner && { sameOwner: true }) } }), ...(ab.def.lifeCost != null && { life: lifeCostOf(game, p, ab.def) }), ...(ab.def.removeCounters && { removeCounters: ab.def.removeCounters }), ...(ab.def.from && { from: ab.def.from }), ...(ab.def.speed && { speed: ab.def.speed }), ...(slots && { slots }), ...(sacrifice && { sacrifice, ...(ab.def.sacrificeN > 1 && { sacrificeN: ab.def.sacrificeN }), ...(ab.def.bounceCost && { bounce: true }), ...(ab.def.exileCost && { exile: true }), ...(ab.def.counterFrom && { counterFrom: ab.def.counterFrom }) }), ...(ab.def.discardMvTarget && { sameMv: true }), ...(hand && { discard: hand, ...(ab.def.discardN > 1 && { discardN: ab.def.discardN }) }), ...(tapWith && { tapWith: { n: ab.def.tapCost.n, options: tapWith, ...(ab.def.tapCost.untap && { untap: true }) } }),
        ...(crew && { crew: { n: ab.def.crew || 0, ...(ab.def.station && { one: true }), creatures: crew.map((x) => ({ uid: x.uid, power: Math.max(0, (characteristics(game, x).power || 0) + crewBonusOf(game, x)) })) } }) };
    });
  }
  return out;
}

export { removeObject, zoneList };

// Committing a crime: targeting an opponent, anything an opponent controls, or a card in an opponent's
// graveyard (a spell, an activated or a triggered ability). Read by "if you've committed a crime this turn".
export function noteCrime(game, pid, targets) {
  if (!game.turn || !targets?.length) return;
  const crime = targets.some((t) => {
    const q = game.playerById(t);
    if (q) return q.id !== pid;
    const o = game.objects.get(t);
    if (!o) return false;
    return o.zone === 'graveyard' ? o.owner !== pid : ['battlefield', 'stack'].includes(o.zone) && o.controller !== pid;
  });
  if (crime) { game.turn.crimes = { ...(game.turn.crimes || {}), [pid]: true }; record(game, { type: 'crime', pid }); } // "whenever an opponent commits a crime"
}
