// The sandbox tools: every manual action a player can take at the table (docs/table-spec.md).
// Trust is high (three friends), so anyone may handle anything in view; the server only enforces
// what keeps hidden information hidden and the turn order honest. Every action is logged.
import { startGift } from './effects-widen4.js';
import { handOnly } from './effects-widen3.js';
import { scriptByName } from '../cards/registry.js';
import { notePlay } from './tally.js';
import { resolveTop } from './stack.js';
import { GameError } from './errors.js';
import { ZONES, isHiddenZone, zoneList, newObject, moveObject, drawCards, shuffleLibrary, canSee, cleanType, searchOptions, searchWords, setController, graveyardOptions, graveyardPut, exileCountered, becomeCopy, searcherOf } from './zones.js';
import { afterBlocks, nextStep, endTurn, playerLeaves, isAway, AWAY_MS, untapPermanents, discardToHandSize } from './turns.js';
import { maybeBeginPlay } from './mulligan.js';
import { COMBAT } from './combat.js';
import { late as loaded } from './loaded-rules.js';
import { genericOf, yardCastNow, spliceCards, payLife, kickerFor, playableFromExile, creatureCardsIn, spendCounter, castFaces, isLandType, landFaceOf, isPermanentType, paymentFor, applyPayment, costText, manaSources, timingProblem, sorceryProblem, landProblem, landPlayFrom, altCostsFor, painOf, kickerOf, kickedCost, helpAvailable, helpFrom, reboundNow, freeFromExile, castFromTopBy, castsOf, countCommanderCast, pitchCards, manaAbilitiesOf, spendOk, spellOf } from './mana.js';
import { record, ask, noteCrime, checkIf } from './triggers.js';
import { noteBend } from './effects-bend.js';
import { revealable } from './effects-precon.js';
import { matches, handCardFits, handCardWords, manaValueOf } from './targets-filter.js';
import { targetName } from './targets.js';
import { scriptFor, fusedScript, chooseTargets, chooseModeTargets, targetedParts, withModes, runEffect, EFFECTS, MUTATES_ONTO } from './effects.js';
import { normCounterKind } from '../../public/counters.js';
import { handActions } from '../cards/hand-actions.js';
import { scriptInfo } from '../cards/status.js';
import { characteristics, isCreature, typeLineOf, allStatics } from './layers.js';
import { lifeTax } from './effects-widen.js';
const ATTENDANT = /If that mana is spent to cast a non-Human creature spell, that creature enters with an additional \+1\/\+1 counter on it\./; // Animal Attendant
import { rand } from './util.js';
import { startCascade, cascadeCount } from './cascade.js';
import { startDemonstrate, hasDemonstrate, copyFor, retarget } from './demonstrate.js';
import { notePlayedFromExile, askReveal } from './effects-precon2.js';
import { lifeGained, staticsOf, landsFromSource } from './statics.js';
import { sacOk } from './effects-widen6.js';
import { evenBarred, tapCounter } from './effects-widen8.js';
import { yardOpen } from './effects-widen11.js';
import { payCastCost } from './effects-loaded.js';
import { spendCounters } from './effects-batch-b.js';
import { venture, takeInitiativeNow } from './dungeons.js';

const COLORS = ['W', 'U', 'B', 'R', 'G', 'C'];
// The game moves on only once the stack has resolved (its windows take a few seconds at most).
const stackEmpty = (game) => {
  if (game.zones.stack.length) throw new GameError('Wait for the stack to resolve first');
  const pr = game.priority;
  if (pr?.step) throw new GameError(`Waiting for ${pr.players.filter((id) => !pr.passed.includes(id)).map((id) => game.playerName(id)).join(' and ')} to pass`);
};
const EMOTES = { nice: 'Nice!', thinking: 'Thinking…', oops: 'Oops.', gg: 'Good game.' };
// Strings from the client: control characters and angle brackets out, length capped. Only strings
// and numbers count as text (an object would otherwise become "[object Object]").
const clean = (v, max) => (typeof v === 'string' || typeof v === 'number' ? String(v) : '').replace(/[\u0000-\u001f<>]/g, ' ').trim().slice(0, max);
// A whole number in range: a number, or a string of digits. true, null, [4] and '' are not numbers.
const int = (v, what, min = -999, max = 999) => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && /^\s*[-+]?\d{1,9}\s*$/.test(v) ? Number(v) : NaN;
  if (!Number.isInteger(n) || n < min || n > max) throw new GameError(`Bad ${what}`);
  return n;
};
// Ceilings that keep a runaway client (or a stuck key) from growing a game without bound.
// Cascade a permanent gives: "Enchantment spells you cast from your hand have cascade" (Wildsear) and "The
// first spell you cast each turn that mana from a Treasure was spent to cast has cascade" (Rain of Riches).
function grantedCascade(game, p, spell, from, face, x = 0) {
  let n = 0;
  const type = castFaces(game.card(spell.card))[face || 0]?.type || game.card(spell.card)?.type || '';
  for (const st of staticsOf(game, p.id)) {
    if (st.cascadeSpells && (!st.fromHand || from === 'hand') && new RegExp(`\\b(?:${st.cascadeSpells})\\b`).test(type)) n++;
    if (st.cascadeColorless && (!st.fromHand || from === 'hand') && !(game.card(spell.card)?.colors || []).length && manaValueOf(game, spell) >= (st.minMv || 0)) n += st.cascadeColorless; // Zhulodok, Void Gorger
    if (st.cascadeFirstExile && from === 'exile' && !game.turn?.exileCast?.[p.id]) n++; // Wild-Magic Sorcerer
    if (st.cascadeMv && manaValueOf(game, spell) + (x || 0) * (String(castFaces(game.card(spell.card))[face || 0]?.cost || '').match(/\{X\}/g) || []).length >= st.cascadeMv) n++; // Imoti, Celebrant of Bounty
    if (st.cascadeTreasureFirst && spell.treasureMana && !(game.turn?.treasureCascade || {})[p.id]) n++;
  }
  if (from === 'exile' && game.turn) (game.turn.exileCast ||= {})[p.id] = true;
  if (spell.treasureMana && game.turn) (game.turn.treasureCascade ||= {})[p.id] = true;
  return n;
}

export const LIMITS = { objects: 2000, counterKinds: 30, counter: 9999, life: 999999, poison: 999, mana: 999, cmdDamage: 999, peekLists: 1000 };
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const signed = (n) => (n > 0 ? `+${n}` : String(n));

// The mana from creatures in the pool that a payment took: what my creatures were tapped for this step, as far as its colors were spent
function creaturePool(game, p, used) {
  const stamp = `${game.turn?.number}:${game.turn?.step}`, left = { ...used };
  let n = 0;
  for (const u of game.zones.battlefield) {
    const o = game.objects.get(u);
    if (o.controller !== p.id || o.madeMana?.at !== stamp || !characteristics(game, o).creature) continue;
    for (const c of o.madeMana.colors) if (left[c] > 0) { left[c]--; n++; }
  }
  return n;
}

// Does a creature spell with this type line share a creature type with one of the player's commanders?
function sharesCommanderType(game, pid, typeLine) {
  if (!/\bCreature\b/.test(typeLine || '')) return false;
  const subs = (t) => (String(t || '').split('—')[1] || '').trim().split(/\s+/).filter(Boolean);
  const mine = subs(typeLine);
  if (!mine.length) return false;
  for (const o of game.objects.values()) {
    if (o.owner !== pid || !o.isCommander) continue;
    const card = game.card(o.card);
    if (subs(card?.type).some((t) => mine.includes(t))) return true;
  }
  return false;
}

function objectOf(game, uid) {
  const o = typeof uid === 'string' ? game.objects.get(uid) : null;
  if (!o) throw new GameError('That card is no longer there');
  return o;
}
// Hidden zones (hand, library) are the owner's alone; everything in view is anyone's to handle.
// Cards with another side to turn to: not split cards, Adventures and the like, which show both at once
const turnsOver = (card) => card?.faces?.length > 1 && ['transform', 'modal_dfc', 'flip', 'double_faced_token'].includes(card.layout);
function touchable(game, p, uid) {
  const o = objectOf(game, uid);
  if (isHiddenZone(o.zone) && o.owner !== p.id) throw new GameError("That card is in someone else's hidden zone");
  if (!canSee(game, o, p.id) && o.zone !== 'battlefield' && o.zone !== 'exile' && o.zone !== 'stack') throw new GameError('You cannot see that card');
  return o;
}
// How many modes a modal spell takes: [least, most]. "Choose one. If you control a commander as you
// cast this spell, you may choose both instead." takes two only with a commander on your side.
export function modeCount(game, script, pid, kicked = false) {
  let most = script.choose || 1;
  // "Choose one. If this spell was kicked, choose any number instead." (Inscription of Abundance)
  if (script.kickedChooseAny && kicked) return [1, script.modes.length];
  if (script.kickedChooseAll && kicked) return [script.modes.length, script.modes.length]; // "If this spell's additional cost was paid, choose both instead." (Pyrrhic Strike)
  if (script.commanderBoth && game.zones.battlefield.some((u) => { const x = game.objects.get(u); return x.isCommander && x.controller === pid; })) most = 2;
  if (script.moreModes && checkIf(game, script.moreModes.if, { controller: pid })) most = script.moreModes.choose; // "If you control a Wizard as you cast this spell, you may choose two instead." (Flame of Anor)
  return [script.chooseMin ?? (script.commanderBoth ? 1 : most), most];
}
function onBattlefield(game, p, uid) {
  const o = touchable(game, p, uid);
  if (o.zone !== 'battlefield') throw new GameError('That card is not on the battlefield');
  return o;
}
function livingPlayer(game, pid) {
  const t = game.playerById(pid);
  if (!t || t.lost) throw new GameError('No such player in the game');
  return t;
}
const nameFor = (game, o, pid) => (canSee(game, o, pid) ? game.cardName(o) : 'a face-down card');
const nameOf = (game, o) => nameFor(game, o, null); // the public name

// Log an action on cards that not everyone can identify (face down): the public line says "a
// face-down card", and each player who knows more gets their own line. `privFields` (e.g. a face)
// go only to those who can see objs[0], unless it is public anyway.
function emitAbout(game, p, type, fields, objs, line, privFields = null) {
  const pub = line(...objs.map((o) => nameOf(game, o)));
  const isPublic = canSee(game, objs[0], null);
  const priv = [];
  for (const x of game.players) {
    const text = line(...objs.map((o) => nameFor(game, o, x.id)));
    const extra = privFields && !isPublic && canSee(game, objs[0], x.id);
    if (text !== pub || extra) priv.push({ to: [x.id], fields: { text, ...(extra ? privFields : {}) } });
  }
  return game.emit(type, { ...fields, ...(isPublic ? privFields : {}), text: pub }, { by: p.id, priv });
}

export const SANDBOX = {
  move(game, p, a) {
    const o = touchable(game, p, a.uid);
    const to = a.to;
    if (!ZONES.includes(to)) throw new GameError('No such zone');
    if (to === 'command' && !o.isCommander) throw new GameError('Only a commander goes to the command zone');
    if (to === o.zone && !['library', 'battlefield'].includes(to)) throw new GameError(`It is already in the ${to}`);
    const controller = a.controller ?? a.owner ?? null;
    if (controller != null) livingPlayer(game, controller);
    if (to === 'battlefield' && o.zone === 'battlefield') { // within the battlefield: same object
      if (!controller || controller === o.controller) throw new GameError('It is already on the battlefield');
      return SANDBOX.control(game, p, { uid: o.uid, to: controller });
    }
    const index = a.index == null ? null : int(a.index, 'library position', -1, 1000);
    // Spells are cast and paid for (SANDBOX.cast). A plain move onto the stack, or a nonland card from
    // hand or the command zone onto the battlefield, is only for effects that skip the cost: it says
    // so (`free`) and the log tells the table.
    const card = game.card(o.card);
    // a spell/land card is played as its land when asked: { play: true } or { face }
    const playedFace = card && !o.token && !a.faceDown && to === 'battlefield' && (a.play || a.face != null || isLandType(card.type)) ? landFaceOf(card, a.face ?? null) : null;
    // "return it to the battlefield transformed", by hand
    const transformed = a.transformed === true && to === 'battlefield';
    if (transformed && (o.token || a.faceDown || card?.layout !== 'transform' || !card.faces?.[1])) throw new GameError('Only a card that transforms enters transformed');
    const castLike = (to === 'stack' && o.zone !== 'stack')
      || (to === 'battlefield' && (o.zone === 'hand' || o.zone === 'command') && !o.token && !(card && (isLandType(card.type) || playedFace != null)));
    if (castLike && !a.free) throw new GameError(`Cast ${nameFor(game, o, p.id)} to pay for it, or put it there without paying its mana cost`);
    // A land from your hand onto the battlefield is your land for the turn, unless an effect puts it
    // there (`free`: Growth Spiral and the like). From another zone it is a play only when asked
    // (`play`), and only where a static allows it (Crucible of Worlds: the graveyard). `anyway`: the
    // escape for an unscripted card that allows it (an extra land drop, an impulse-draw exile).
    const isLandCard = playedFace != null;
    const landPlay = to === 'battlefield' && isLandCard && !a.free && (o.zone === 'hand' || (!!a.play && o.zone !== 'battlefield'));
    if (a.play && !landPlay) throw new GameError('Only a land card is played onto the battlefield');
    const fromOk = !landPlay || o.zone === 'hand' || !!landPlayFrom(game, p.id, o);
    const tide = landPlay && o.zone === 'graveyard' && landsFromSource(game, p.id, 'graveyard', o); // Muldrotha: one land each turn
    if (!fromOk && !a.anyway) {
      throw new GameError(o.zone === 'library' ? 'Lands are played from the top of your library only when a card lets you (Oracle of Mul Daya)'
        : o.zone === 'graveyard' ? 'Lands are played from your graveyard only when a card lets you (Crucible of Worlds)'
          : `Lands are played from ${o.zone === 'exile' ? 'exile' : 'there'} only when a card lets you`);
    }
    const late = landPlay ? landProblem(game, p.id) : null;
    if (late && !a.anyway) throw new GameError(`Lands are played ${late}`);
    // Only casting (command zone -> stack) counts for commander tax; putting it straight onto the battlefield is not a cast.
    const fromCommand = o.zone === 'command' && o.isCommander && to === 'stack';
    const enter = to === 'battlefield' ? { payLife: a.payLife === true, color: typeof a.color === 'string' ? a.color.slice(0, 1) : null, type: typeof a.chooseType === 'string' ? a.chooseType : null, copy: typeof a.copy === 'string' ? a.copy.slice(0, 40) : null, protector: typeof a.protector === 'string' ? a.protector.slice(0, 40) : null, chapter: Number.isInteger(a.chapter) ? a.chapter : null, cardType: typeof a.chooseCardType === 'string' ? a.chooseCardType : null, ...(playedFace && { face: playedFace }), ...(transformed && { face: 1 }) } : null;
    const { obj } = moveObject(game, o, to, { index, faceDown: !!a.faceDown, controller: controller ?? (landPlay && o.owner !== p.id ? p.id : null), by: p.id, enter });
    if (obj && o.owner === p.id && game.cmdMoved && !(o.zone === 'battlefield' && a.ask)) game.cmdMoved = game.cmdMoved.filter((u) => u !== obj.uid); // your own commander, by hand: the table asked before sending it
    if (fromCommand) {
      countCommanderCast(game, obj, p.id);
    }
    if (landPlay && obj) {
      if (o.zone !== 'hand' && game.turn) (game.turn.elsewhere ||= {})[p.id] = true; // Spider-Man 2099
      notePlay(game, p.id, obj, { land: true });
      if (tide?.once) p.yardOnce = { turn: game.turn?.number, from: [...(p.yardOnce?.turn === game.turn?.number ? p.yardOnce.from : []), tide.either ? tide.source : `${tide.source}:Land`] };
      if (tide?.yardGift) obj.gainedTriggers = [...(obj.gainedTriggers || []), ...structuredClone(tide.yardGift)]; // Serra Paragon
      if (o.zone === 'exile') notePlayedFromExile(game, p.id, obj, o);
      if (o.playableBy?.landTapped) obj.tapped = true; // Lightstall Inquisitor
      game.playerById(obj.controller).landsPlayed += 1;
      obj.wasPlayed = true; // "without being played" (Deep Gnome Terramancer)
      record(game, { type: 'landPlayed', pid: p.id, uid: obj.uid }); // "whenever you play a card with two or more card types" (Rendmaw)
      if (o.zone !== 'hand') game.emit('landPlay', { uid: obj.uid, from: o.zone, text: `${p.name} played ${game.cardName(obj)} from ${o.zone === 'library' ? 'the top of their library' : o.zone === 'graveyard' ? 'their graveyard' : o.zone}.` }, { by: p.id });
      if (late || !fromOk) game.emit('extraLand', { uid: obj.uid, text: `${p.name} played ${game.cardName(obj)} outside the usual land rule${late ? ` (lands are played ${late})` : ''}.` }, { by: p.id });
    }
    if (isLandCard && to === 'battlefield' && o.zone === 'hand' && obj && a.free) emitAbout(game, p, 'free', { uid: obj.uid }, [obj], (n) => `${p.name} put ${n} onto the battlefield without playing it (not their land for the turn).`);
    if (castLike && obj) emitAbout(game, p, 'free', { uid: obj.uid }, [obj], (n) => `${p.name} put ${n} ${to === 'stack' ? 'on the stack' : 'onto the battlefield'} without paying its mana cost.`);
  },

  // Cast a spell: pay its cost (plus commander tax) from the pool and by tapping sources, then put it
  // on the stack (or straight onto the battlefield for a permanent, the sandbox's shortcut).
  // { uid, face?, x?, pay?: [source uids] (manual payment: only these), to?: 'stack' | 'battlefield',
  //   targets?: [uid] (scripted spells), anyway?: true (ignore sorcery-speed timing; the log says so) }
  cast(game, p, a) {
    const o = touchable(game, p, a.uid);
    // A prepared creature (prepare cards): cast a copy of its spell half; doing so unprepares it
    // "copy it three times. You may cast the copies" (Chandra, Pyromaster): the exiled card stays; each cast is a copy
    const exileCopies = o.zone === 'exile' && o.playableBy?.copies > 0 && o.playableBy.pid === p.id && o.playableBy.turn === game.turn?.number;
    const copyOf = o.zone === 'battlefield' || exileCopies ? o : null;
    if (copyOf && !exileCopies && !(o.prepared && o.controller === p.id && !o.token && a.face === 1 && game.card(o.card)?.layout === 'prepare')) throw new GameError('Only a prepared creature’s spell can be cast from the battlefield');
    if (!copyOf && !['hand', 'command', 'graveyard', 'exile', 'library'].includes(o.zone)) throw new GameError('Cast cards from a hand, the command zone, a graveyard, exile or a library');
    if (o.token) throw new GameError('Tokens are not cast');
    // Thundermane Dragon: "If you cast a creature spell this way, it gains haste until end of turn."
    const topHaste = o.zone === 'library' && !copyOf && !!castFromTopBy(game, p.id, o)?.castFromTop?.haste;
    if (o.zone === 'exile' && o.adventureBy && (a.face ?? 0) !== 0) throw new GameError('A card on an adventure is cast as its creature');
    const card = game.card(o.card);
    const faces = castFaces(card);
    // a defeated Siege, cast transformed (its back face) free from exile as its trigger resolves
    const transformed = a.transformed === true;
    if (transformed && !(o.zone === 'exile' && o.castTransformedBy === p.id && card?.faces?.length > 1)) throw new GameError('Only a defeated Siege is cast transformed, as its trigger resolves');
    // cast from its back face for an alternative cost: disturb (from a graveyard), "More Than Meets the Eye"
    const backAlt = !transformed && card?.layout === 'transform' && (a.alt === 'more than meets the eye' || (o.zone === 'graveyard' && (a.alt == null || a.alt === 'disturb') && /^Disturb \{/m.test(card.faces?.[0]?.text || '') && !(o.playableBy?.pid === p.id)));
    const face = transformed || backAlt ? 1 : a.face == null ? 0 : int(a.face, 'face', 0, Math.max(0, faces.length - 1));
    const f = transformed || backAlt ? { face: 1, name: card.faces[1].name, cost: '', type: card.faces[1].type || '' } : faces[face];
    if (f && isLandType(f.type)) throw new GameError('Lands are played, not cast');
    const to = a.to ?? 'stack';
    if (to !== 'stack' && to !== 'battlefield') throw new GameError('A spell goes on the stack');
    if (to === 'battlefield' && f && !isPermanentType(f.type)) throw new GameError('Only a permanent spell can go onto the battlefield');
    const x = a.x == null ? 0 : int(a.x, 'X', 0, 99);
    const name = f?.name || game.cardName(o);
    if (to === 'stack' && (card?.keywords || []).some((w) => /^aftermath$/i.test(w)) && card.faces?.length > 1 && (face === 1) !== (o.zone === 'graveyard')) throw new GameError(face === 1 ? `${name} is cast only from your graveyard (aftermath)` : `${name} is cast from your hand`);
    // Timing: sorcery-speed spells wait for your main phase and an empty stack. `anyway` is the escape
    // for cards that change the rules (flash from another card, "cast as though it had flash").
    // Rebound: cast from exile in its controller's upkeep, without paying its mana cost
    const yardOk = yardCastNow(game, o, p.id);
    if (yardOk && o.playableBy.face != null && face !== o.playableBy.face) throw new GameError(`${name} can be cast from there only as ${faces[o.playableBy.face]?.name}`); // Hildibrand Manderville
    const freeYard = yardOk && !o.playableBy.paid; // Jace, Telepath Unbound: castable, but paid for
    // Jaya Ballard's emblem: "You may cast instant and sorcery spells from your graveyard. If a spell cast this way would be put into your graveyard, exile it instead."
    const jaya = o.zone === 'graveyard' && o.owner === p.id && (p.emblems || []).some((e) => (e.static || []).some((st) => st.castInstantSorceryFromYard)) && /\b(Instant|Sorcery)\b/.test(castFaces(game.card(o.card))[a.face ?? 0]?.type || '');
    const openYard = !yardOk && yardOpen(game, o, p.id); // The Great Work, Forgotten Cellar: at its own cost
    const bottomAfterFree = o.zone === 'exile' && !!o.playableBy?.bottomAfter; // Quintorius, Loremaster
    const exileAfterFree = (yardOk && !!o.playableBy.exileAfter) || (openYard?.exileAfter && a.alt == null) || jaya || (o.zone === 'exile' && !!o.playableBy?.exileAfter && playableFromExile(game, o, p.id)); // … or from exile: Dire Fleet Daredevil
    const rebound = transformed || (o.zone === 'exile' && (reboundNow(game, o, p.id) || freeFromExile(game, o, p.id))) // rebound, Hideaway, a Siege's back face: free
      || ((o.zone === 'hand' || o.zone === 'command') && o.playableBy?.fromHand && o.playableBy.pid === p.id && o.playableBy.turn === game.turn?.number) // Rishkar's Expertise
      || freeYard; // Goblin Dark-Dwellers: free from a graveyard
    const madnessCast = o.zone === 'exile' && o.madness != null && o.madness === game.turn?.number && o.owner === p.id && !rebound; // cast for its madness cost, at any time
    const late = rebound && o.playableBy?.plotted ? sorceryProblem(game, p.id) : (rebound && !(o.zone === 'exile' && o.playableBy?.timed)) || madnessCast || (a.alt === 'miracle' && o.miracle === game.turn?.number) || (a.alt === 'sneak' && o.zone === 'hand' && altCostsFor(game, p.id, card, o).some((x) => x.alt === 'sneak' && x.ok)) || o.playableBy?.flash && playableFromExile(game, o, p.id) || (scriptByName(card?.name, card)?.flashIfTargetsCommander && (Array.isArray(a.targets) ? a.targets : []).some((t) => game.objects.get(t)?.isCommander && game.objects.get(t)?.zone === 'battlefield')) ? null : timingProblem(game, p.id, card, f); // Timely Ward
    // "You may cast this spell as though it had flash if you pay {2} more to cast it." (Rout): { flashCost: '{2}' }
    const flashExtra = late && !a.anyway && to === 'stack' ? scriptFor(game, o, face)?.flashCost || null : null;
    if (late && !a.anyway && !flashExtra) throw new GameError(`${name} can be cast ${late}`);
    { const even = f && !a.anyway && evenBarred(game, p.id, f, Number(a.x) || 0); if (even) throw new GameError(`${name} can be cast ${even}`); }
    // An alternative cost (flashback from a graveyard, evoke, spectacle): named, or flashback by
    // itself for a card cast from a graveyard that has it.
    { const no = handOnly(game, p.id, o.zone); if (no && !a.anyway) throw new GameError(`${name} can be cast ${no}`); }
    const alts = altCostsFor(game, p.id, card, o);
    let alt = null, webSlung = null, sneaked = null;
    const foretoldCast = o.zone === 'exile' && o.foretold != null && o.owner === p.id && !rebound; // cast for its foretell cost
    if (a.alt != null || foretoldCast || madnessCast || (o.zone === 'graveyard' && !freeYard && !openYard && alts.some((x) => x.from === 'graveyard'))) {
      alt = alts.find((x) => x.alt === (a.alt ?? (foretoldCast ? 'foretell' : madnessCast ? 'madness' : null) ?? alts.find((y) => y.from === 'graveyard')?.alt ?? 'flashback'));
      if (!alt) throw new GameError(`${name} has no ${a.alt} cost`);
      if ((alt.from === 'exile') !== (o.zone === 'exile' && (alt.alt === 'foretell' || alt.alt === 'madness'))) throw new GameError(alt.from === 'exile' ? `${name} is cast for its ${alt.alt} cost from exile` : `${name} is cast from your hand`);
      if (alt.noX && x) throw new GameError(`${name}: X is 0 when its mana cost isn't paid`);
      if (alt.alt === 'foretell' && !alt.ok) throw new GameError(`${name} can't be cast the turn you foretold it`);
      if (alt.from !== 'exile' && (alt.from === 'graveyard') !== (o.zone === 'graveyard')) throw new GameError(alt.from === 'graveyard' ? `${name} is cast with ${alt.alt} from your graveyard` : `${name} is cast for its ${alt.alt} cost from your hand`);
      if (alt.alt === 'flashback' && scriptFor(game, o, face)?.flashbackExileX && zoneList(game, 'graveyard', p.id).filter((u) => u !== o.uid).length < x) throw new GameError(`${name}: exile X cards from your graveyard as you cast it (you have too few for X=${x})`);
      if (!alt.ok) throw new GameError(alt.alt === 'escape' ? `Escape ${name}: exile ${alt.exileOthers} other cards from your graveyard (you have too few)` : `${name}'s ${alt.alt} cost can be paid only if ${alt.why || 'an opponent lost life this turn'}`);
    }
    // Escape: the other graveyard cards exiled as it's cast (a.escapeExile, else the ones at the bottom of the pile)
    let escapeExile = null;
    if (alt?.alt === 'escape' || alt?.exileOthers) {
      const others = zoneList(game, 'graveyard', p.id).filter((u) => u !== o.uid && (!alt.exileTypes || new RegExp(`\\b(?:${alt.exileTypes})\\b`).test(game.card(game.objects.get(u)?.card)?.type || '')));
      const named = [...new Set([].concat(a.escapeExile ?? []))].filter((u) => others.includes(u));
      escapeExile = named.length === alt.exileOthers ? named : others.slice(0, alt.exileOthers);
      if (escapeExile.length !== alt.exileOthers) throw new GameError(`Escape ${name}: exile ${alt.exileOthers} other cards from your graveyard`);
    }
    // Morph: a face-down 2/2 creature spell with no abilities, so no script, targets or modes
    const faceDownCast = !!alt?.faceDown;
    // A scripted spell with a target picks it now: the one named, or the only choice (a counter: the top spell).
    let script = to === 'stack' && !faceDownCast ? scriptFor(game, foretoldCast || (o.zone === 'exile' && o.faceDown) ? { ...o, faceDown: false } : o, face) : null;
    if (alt?.alt === 'bestow') script = { ...script, aura: 'creature' }; // an Aura spell with enchant creature
    if (alt?.alt === 'mutate') script = { ...script, aura: MUTATES_ONTO };
    if (alt?.alt === 'fuse') { script = fusedScript(card); if (!script) throw new GameError(`${name}: one of its halves is played by hand, so cast them one at a time`); }
    if (script?.overload && alt?.alt === 'overload') script = { ...script, spell: script.overload }; // "each", no targets
    if (script?.kickedSpell && a.kicked) script = { ...script, spell: script.kickedSpell }; // Wear Down with its gift promised: two targets
    // A modal spell: the modes chosen ({ modes: [i…] }), as many as it says, at most one that targets.
    let modes = null;
    if (script?.modes) {
      const [least, want] = modeCount(game, script, p.id, !!a.kicked);
      const raw = Array.isArray(a.modes) ? a.modes : a.mode != null ? [a.mode] : null;
      if (!raw) throw new GameError(`Choose ${want === 1 ? 'a mode' : `${least === want ? want : `${least} to ${want}`} modes`} for ${name}`);
      modes = raw.map((m) => int(m, 'mode', 0, script.modes.length - 1));
      if (!script.repeatModes) modes = [...new Set(modes)]; // "You may choose the same mode more than once." (Mystic Confluence)
      modes.sort((m, n) => m - n); // carried out in printed order
      if (script.pawprints && modes.reduce((n, m) => n + script.modes[m].paw, 0) > script.pawprints) throw new GameError(`${name}: choose up to ${script.pawprints} {P} worth of modes`);
      if (modes.length < least || modes.length > want) throw new GameError(`${name}: choose ${want === 1 ? 'one mode' : least === want ? `${want} different modes` : `${least} to ${want} different modes`}`);
      script = withModes(script, modes);
    }
    // Several targeted modes: a list of targets for each ({ targets: [[…], […]] }); the spell's targets are all of them.
    const modeTargets = (modes || alt?.alt === 'fuse') && targetedParts(script).length > 1 ? chooseModeTargets(game, { ...o, face, x }, script, a.targets ?? null, p.id) : null;
    const targets = modeTargets ? [...new Set(modeTargets.flat().filter((t) => t != null))] : script ? chooseTargets(game, { ...o, face, x, kickedNow: !!a.kicked }, script, Array.isArray(a.targets) && a.targets.length === 1 && Array.isArray(a.targets[0]) ? a.targets[0] : a.targets ?? null, p.id) : null;
    // An additional cost: sacrifice a creature (Village Rites).
    let discardedMore = [];
    let sacrificed = null, discarded = null, lifeInstead = 0, sacrificedMany = [];
    // "As an additional cost to cast this spell, discard a card or pay 3 life." (Bitter Triumph): a card, else the life
    if (script?.additional?.discardOrLife && a.discard == null) {
      lifeInstead = script.additional.discardOrLife;
      if (p.life < lifeInstead) throw new GameError(`Discard a card or pay ${lifeInstead} life for ${name}`);
    }
    // "As an additional cost to cast this spell, sacrifice X creatures." (Eliminate the Competition): X is how many
    if (script?.additional?.sacrificeX) {
      sacrificedMany = [...new Set(Array.isArray(a.sacrificeMany) ? a.sacrificeMany : [])];
      if (!sacrificedMany.every((u) => { const s = game.objects.get(u); return s && sacOk(game, script.additional.sacrificeX, s, { controller: p.id, source: o.uid }); })) throw new GameError(`Choose creatures you control to sacrifice for ${name}`);
      if (sacrificedMany.length !== x) throw new GameError(`${name}: X is the number of creatures you sacrifice`);
    }
    // "Flashback—Sacrifice three creatures.": the ones named (a.sacrificeMany), else the tokens and cheapest first
    if (alt?.sacrificeAlt) {
      const { n, label, can } = alt.sacrificeAlt, named = [...new Set([].concat(a.sacrificeMany ?? []))];
      if (named.length && (named.length !== n || named.some((u) => !can.includes(u)))) throw new GameError(`${name}: choose ${n} ${label} you control to sacrifice`);
      sacrificedMany = named.length ? named : [...can].sort((u, v) => { const s = game.objects.get(u), t = game.objects.get(v); return !!t.token - !!s.token || manaValueOf(game, s) - manaValueOf(game, t); }).slice(0, n);
    }
    let tapped = [];
    if (alt?.tapAlt) {
      const { n, label, can } = alt.tapAlt, named = [...new Set([].concat(a.tapMany ?? []))];
      if (named.length && (named.length !== n || named.some((u) => !can.includes(u)))) throw new GameError(`${name}: choose ${n} ${label} to tap`);
      tapped = named.length ? named : can.slice(0, n);
    }
    // An additional cost: discard a card (another card in your hand).
    if (script?.additional?.discard || ((script?.additional?.discardOrLife || script?.additional?.discardOrMana) && a.discard != null)) {
      // `discard: 2`: "discard two cards" (Cathartic Reunion)
      const many = Number(script.additional.discard) > 1 ? script.additional.discard : 1, ds = [...new Set([].concat(a.discard ?? []))].map((u) => game.objects.get(u));
      if (ds.length !== many || ds.some((d) => !d || d.zone !== 'hand' || d.owner !== p.id || d.uid === o.uid)) throw new GameError(`Choose ${many > 1 ? `${many} cards` : 'a card'} in your hand to discard for ${name}`);
      [discarded, ...discardedMore] = ds;
    }
    if (script?.additional?.discardRandom) {
      const hand = (game.zones.byPlayer[p.id].hand || []).filter((u) => u !== o.uid);
      if (!hand.length) throw new GameError(`${name} needs another card in your hand to discard`);
      discarded = game.objects.get(hand[Math.floor(rand() * hand.length)]);
    }
    // "exile a creature card from your graveyard" (Headless Skaab): the one named ({ exileCard }), else the cheapest
    let yardExiled = null;
    if (script?.additional?.exileCreatureCard) {
      const yard = creatureCardsIn(game, p.id, o.uid);
      yardExiled = a.exileCard != null ? yard.find((u) => u === a.exileCard) : yard.sort((u, v) => manaValueOf(game, game.objects.get(u)) - manaValueOf(game, game.objects.get(v)))[0];
      if (!yardExiled) throw new GameError(`${name} needs a creature card in your graveyard to exile`);
    }
    // "reveal a colorless creature card from your hand" (Titan's Presence): { additional: { reveal: { … } } }, the card named (a.reveal)
    let revealed = null;
    if (script?.additional?.reveal && (a.reveal != null || !script.additional.reveal.orMana)) { // orMana: or pay that much more (below)
      const d = a.reveal != null ? game.objects.get(a.reveal) : null;
      if (!d || !revealable(game, p.id, script.additional.reveal, o.uid).includes(d.uid)) throw new GameError(`Choose ${script.additional.reveal.label} in your hand to reveal for ${name}`);
      revealed = { name: game.cardName(d), mv: manaValueOf(game, d), power: Math.max(0, parseInt(game.card(d.card)?.pt?.[0], 10) || 0) };
    }
    // Retrace: a land card discarded as it's cast from the graveyard
    if (alt?.discardLand) {
      const d = a.discard != null ? game.objects.get(a.discard) : null;
      if (!d || d.zone !== 'hand' || d.owner !== p.id || !/\bLand\b/.test(game.card(d.card)?.type || '')) throw new GameError(`Retrace ${name}: choose a land card in your hand to discard`);
      discarded = d;
    }
    if (alt?.discardAny) { // Jump-start: any card
      const d = a.discard != null ? game.objects.get(a.discard) : null;
      if (!d || d.zone !== 'hand' || d.owner !== p.id) throw new GameError(`Jump-start ${name}: choose a card in your hand to discard`);
      discarded = d;
    }
    // "As an additional cost to cast this spell, pay X life." (Toxic Deluge)
    if (script?.additional?.xLife && x > p.life) throw new GameError(`You can't pay ${x} life for ${name}`);
    // "As an additional cost to cast this spell, exile X cards from your graveyard." (Skeletal Scrying): the oldest first
    if (script?.xPlayers && x > game.players.filter((q) => !q.lost).length) throw new GameError(`${name}: X can't be greater than the number of players in the game`); // Open the Way
    const yardX = script?.additional?.xYard && x ? (game.zones.byPlayer[p.id].graveyard || []).slice(0, x) : [];
    if (script?.additional?.xYard && x > (game.zones.byPlayer[p.id].graveyard || []).length) throw new GameError(`${name}: there aren't ${x} cards in your graveyard to exile`);
    if (script?.additional?.sacrificeMay && a.sacrifice != null) { // "you may sacrifice an artifact" (Voltage Surge): only when one was named
      const s = game.objects.get(a.sacrifice);
      if (!s || !sacOk(game, script.additional.sacrificeMay, s, { controller: p.id, source: o.uid })) throw new GameError(`Choose a permanent you control to sacrifice for ${name}, or none`);
      sacrificed = s;
    }
    if (script?.additional?.sacrificeOrDiscard) { // "sacrifice an artifact or discard a card" (Demand Answers): whichever was named
      const s = game.objects.get(a.sacrifice ?? a.discard), inHand = s?.zone === 'hand' && s.owner === p.id && s.uid !== o.uid;
      if (!inHand && (!s || !sacOk(game, script.additional.sacrificeOrDiscard, s, { controller: p.id, source: o.uid }))) throw new GameError(`Choose an artifact to sacrifice or a card in your hand to discard for ${name}`);
      if (inHand) discarded = s; else sacrificed = s;
    }
    if (script?.additional?.sacrificeOrMana && a.sacrifice != null) { // "sacrifice a creature or pay {3}{B}": the mana when nothing was named
      const s = game.objects.get(a.sacrifice);
      if (!s || !sacOk(game, script.additional.sacrificeOrMana.filter, s, { controller: p.id, source: o.uid })) throw new GameError(`Choose a permanent you control to sacrifice for ${name}, or pay ${script.additional.sacrificeOrMana.mana}`);
      sacrificed = s;
    }
    if (script?.additional?.sacrifice) {
      const s = a.sacrifice != null ? game.objects.get(a.sacrifice) : null;
      if (!s || !sacOk(game, script.additional.sacrifice, s, { controller: p.id, source: o.uid })) throw new GameError(`Choose a permanent you control to sacrifice for ${name}`);
      sacrificed = s;
    }
    // Escalate: its cost once for each mode beyond the first ({ escalate: [uid…] }: the creatures to tap or cards to discard)
    const esc = script?.escalate && modes?.length > 1 ? { ...script.escalate, times: modes.length - 1 } : null;
    let escalated = [];
    if (esc?.tap || esc?.discard) {
      escalated = [...new Set(Array.isArray(a.escalate) ? a.escalate : [])];
      const ok = (u) => { const e = game.objects.get(u); return !!e && e.uid !== o.uid && (esc.tap ? e.zone === 'battlefield' && e.controller === p.id && !e.tapped && isCreature(game, e) : e.zone === 'hand' && e.owner === p.id); };
      if (escalated.length !== esc.times || !escalated.every(ok)) throw new GameError(`Escalate ${name}: ${esc.tap ? `tap ${esc.times} untapped creature${esc.times > 1 ? 's' : ''} you control` : `discard ${esc.times} other card${esc.times > 1 ? 's' : ''}`}`);
      if (esc.tap && Array.isArray(a.convoke) && a.convoke.some((u) => escalated.includes(u))) throw new GameError(`Escalate ${name}: a creature tapped to convoke can't also pay escalate`);
    }
    if (esc?.life && esc.life * esc.times > p.life) throw new GameError(`You can't pay ${esc.life * esc.times} life to escalate ${name}`);
    // Kicker paid as it's cast ({ kicked: true } or a count for multikicker)
    const kicker = card ? kickerFor(game, p.id, card, face) : null;
    const kicked = !kicker || !a.kicked ? 0 : a.kicked === true ? 1 : int(a.kicked, 'kicked', 0, kicker.multi ? 20 : 1);
    // "Kicker—Tap an untapped Vampire you control" (Blood Tribute): the one named (a.kickTap), else the first
    const kickTapped = kicked && kicker?.tapType ? (() => { const ok = (x) => x && x.zone === 'battlefield' && x.controller === p.id && !x.tapped && new RegExp(`\\b${kicker.tapType}\\b`).test(characteristics(game, x).type); const named = a.kickTap != null ? game.objects.get(a.kickTap) : null; const t = named ? (ok(named) ? named : null) : game.zones.battlefield.map((u) => game.objects.get(u)).find(ok); if (!t) throw new GameError(`${name}: tap an untapped ${kicker.tapType} you control to kick it`); return t; })() : null;
    const optionalPaid = kicked && (kicker.evidence || kicker.blight) ? loaded.optionalPick(game, p, kicker, a, o.uid, name) : null; // evidence to exile, a creature to blight
    // Splice onto Arcane: other cards revealed from hand as it's cast, each for its splice cost; their effects are added (effects.js)
    const spliceable = Array.isArray(a.splice) && a.splice.length && to === 'stack' ? spliceCards(game, p.id, o, face) : [];
    const spliced = [...new Set(Array.isArray(a.splice) ? a.splice : [])].map((u) => { const s = spliceable.find((x) => x.uid === u); if (!s) throw new GameError(`That can't be spliced onto ${name}`); return { ...s, card: game.objects.get(u).card }; });
    // Convoke (creatures tapped to help pay) and delve (graveyard cards exiled to help pay)
    const av = helpAvailable(game, p.id, o, { kicked: !!kicked });
    let convoke = [...new Set(Array.isArray(a.convoke) ? a.convoke : [])];
    // waterbend with nothing named: the fewest artifacts and creatures that make it payable, if mana alone doesn't
    if (av.waterbend && av.creatures.length && !convoke.length && a.pay == null && card) {
      const base = kicked ? kickedCost(f?.cost, kicker, kicked) : null, order = [];
      while (!paymentFor(game, p, o, { face, x, cost: base, help: order.length ? { ...helpFrom(game, order, [], card), tapped: order } : null, targets: targets || [] }).payment && order.length < av.creatures.length) order.push(av.creatures.filter((u) => !order.includes(u)).sort((u, v) => (!!game.objects.get(v).summoningSick - !!game.objects.get(u).summoningSick) || ((characteristics(game, game.objects.get(u)).power || 0) - (characteristics(game, game.objects.get(v)).power || 0)))[0]);
      convoke = order;
    }
    const waterMost = av.waterbend ? (av.waterbend.cost === '{X}' ? x : Number(av.waterbend.cost.slice(1, -1))) : null;
    if (waterMost != null && convoke.length > waterMost) throw new GameError(`Waterbend ${av.waterbend.cost}: tap at most ${waterMost} to help pay`);
    const delve = [...new Set(Array.isArray(a.delve) ? a.delve : [])];
    if (convoke.some((u) => !av.creatures.includes(u))) throw new GameError(av.waterbend ? `Waterbend ${name} with untapped artifacts and creatures you control` : av.improvise ? `Improvise ${name} with untapped artifacts you control${av.convoke ? ' (or convoke with creatures)' : ''}` : `Convoke ${name} with untapped creatures you control`);
    if (delve.some((u) => !av.graveyard.includes(u))) throw new GameError(av.handHelp ? `${name}: exile ${av.handHelp.label} from your hand` : `Delve ${name} with other cards from your graveyard`);
    let help = convoke.length || delve.length ? { ...helpFrom(game, convoke, delve, card, av.convokeGiven), tapped: convoke } : null;
    // "As an additional cost to cast this spell, you may exile any number of creature cards from your graveyard. This spell costs {2} less to
    // cast for each card exiled this way." (Gorex): { additional: { exileCreaturesLess: 2 } }, the cards named in a.exileCards
    // Into the Pit: "You may cast spells from the top of your library by sacrificing a nonland permanent in addition to paying their other
    // costs." (castFromTop.sacrificeNonland): the one named (a.sacrifice), else the cheapest token or permanent
    const pitSac = o.zone === 'library' && castFromTopBy(game, p.id, o)?.castFromTop?.sacrificeNonland ? (() => {
      const ok = (x) => x && x.zone === 'battlefield' && x.controller === p.id && !/\bLand\b/.test(characteristics(game, x).type);
      const named = a.sacrifice != null ? game.objects.get(a.sacrifice) : null;
      const t = named ? (ok(named) ? named : null) : game.zones.battlefield.map((u) => game.objects.get(u)).filter(ok).sort((x, y) => (y.token ? 1 : 0) - (x.token ? 1 : 0) || manaValueOf(game, x) - manaValueOf(game, y))[0];
      if (!t) throw new GameError(`${name}: sacrifice a nonland permanent to cast it from the top of your library`);
      return t;
    })() : null;
    // Plumb the Forbidden: "As an additional cost to cast this spell, you may sacrifice one or more creatures. When you do, copy this spell
    // for each creature sacrificed this way." ({ additional: { sacrificeCopies: filter } }, the creatures named in a.sacrifices)
    const plumbSac = script?.additional?.sacrificeCopies ? [...new Set([].concat(a.sacrifices ?? []))].map((u) => game.objects.get(u)) : [];
    if (plumbSac.some((x) => !x || x.zone !== 'battlefield' || x.controller !== p.id || !sacOk(game, script.additional.sacrificeCopies, x, { controller: p.id, source: o.uid }))) throw new GameError(`${name}: sacrifice creatures you control`);
    const gorexCards = script?.additional?.exileCreaturesLess ? [...new Set([].concat(a.exileCards ?? []))] : [], gorexExiled = [];
    if (gorexCards.some((u) => { const x = game.objects.get(u); return !x || x.zone !== 'graveyard' || x.owner !== p.id || x.uid === o.uid || !/\bCreature\b/.test(game.card(x.card)?.type || ''); })) throw new GameError(`${name}: exile creature cards from your own graveyard`);
    if (gorexCards.length) help = { ...(help || {}), delve: (help?.delve || 0) + gorexCards.length * script.additional.exileCreaturesLess, tapped: [...(help?.tapped || [])] };
    // Harmonize: a creature you control tapped to take its power off the generic part ({ harmonize: uid }; else
    // the smallest one that makes the spell payable, when it isn't payable without)
    let harmonizer = null;
    if (alt?.alt === 'harmonize' && card) {
      const mine = game.zones.battlefield.map((u) => game.objects.get(u)).filter((x) => x.controller === p.id && !x.tapped && isCreature(game, x) && !convoke.includes(x.uid) && (characteristics(game, x).power || 0) > 0);
      const withHelp = (x) => (x ? { ...(help || {}), delve: (help?.delve || 0) + (characteristics(game, x).power || 0), tapped: [...(help?.tapped || [])] } : help);
      const payable = (x) => !!paymentFor(game, p, o, { face, x: a.x == null ? 0 : Number(a.x) || 0, pay: a.pay ?? null, cost: alt.cost, help: withHelp(x), targets: [] }).payment;
      if (a.harmonize != null) {
        harmonizer = mine.find((x) => x.uid === a.harmonize);
        if (!harmonizer) throw new GameError(`Harmonize ${name}: tap an untapped creature you control`);
      } else if (!payable(null)) harmonizer = mine.sort((u, v) => (characteristics(game, u).power || 0) - (characteristics(game, v).power || 0)).find((x) => payable(x)) || null;
      if (harmonizer) help = withHelp(harmonizer);
    }
    const notSorceryTime = to === 'stack' && !!script?.flashThenSacrifice && !!sorceryProblem(game, p.id);
    let paid = 'its cost is unknown, so nothing was paid';
    // the permanents whose mana paid for it: tapped now, or tapped this step for mana now spent from the pool
    let delvedSpells = 0, snowSpent = 0, spentFrom = [], colorsSpent = 0, colorsPaid = null, manaSpent = 0, treasureSpent = false, treasureCount = 0, opalSpent = false, artifactMana = 0, creatureMana = 0, attendantSpent = 0, phyLife = 0;
    let reminders = [];
    if (card) {
      // "If you cast a spell this way, pay life equal to its mana value rather than pay its mana cost." (Bolas's Citadel)
      const citadel = (o.zone === 'library' && !rebound && !!castFromTopBy(game, p.id, o)?.castFromTop?.lifeForMv) || (o.zone === 'exile' && !alt && !!o.playableBy?.lifeForMv && playableFromExile(game, o, p.id)), citadelLife = citadel ? manaValueOf(game, o) : 0;
      if (citadelLife > p.life) throw new GameError(`${name} costs ${citadelLife} life this way (you have ${p.life})`);
      if (citadel && x) throw new GameError(`${name}: X is 0 when its mana cost isn't paid`);
      let costStr = rebound || citadel ? '{0}' : o.zone === 'exile' && o.playableBy?.cost && !alt && playableFromExile(game, o, p.id) ? o.playableBy.cost : kicked ? kickedCost(alt?.cost ?? f?.cost, kicker, kicked) : alt?.cost ?? null;
      for (const s of spliced) costStr = `${costStr ?? f?.cost ?? ''}${s.cost}`;
      if (esc?.mana) costStr = `${costStr ?? f?.cost ?? ''}${esc.mana.repeat(esc.times)}`;
      if (flashExtra) costStr = `${costStr ?? f?.cost ?? ''}${flashExtra}`;
      if (script?.additional?.discardOrMana && a.discard == null) costStr = `${costStr ?? f?.cost ?? ''}${script.additional.discardOrMana}`; // "discard a card or pay {5}" (Lightning Axe): the mana, when no card was named
      if (script?.additional?.reveal?.orMana && a.reveal == null) costStr = `${costStr ?? f?.cost ?? ''}${script.additional.reveal.orMana}`; // "reveal an Elf card from your hand or pay {3}"
      if (script?.additional?.sacrificeOrMana && a.sacrifice == null) costStr = `${costStr ?? f?.cost ?? ''}${script.additional.sacrificeOrMana.mana}`;
      if (script?.strive && targets?.length > 1) costStr = `${costStr ?? f?.cost ?? ''}${script.strive.repeat(targets.length - 1)}`; // "costs {2}{R} more to cast for each target beyond the first" (Twinflame)
      // spree and tiered: the cost of each mode chosen, on top
      if (modes && script.modes.some((m) => m.cost)) costStr = `${costStr ?? f?.cost ?? ''}${modes.map((i) => script.modes[i].cost || '').join('')}`;
      // "As an additional cost to cast this spell, pay 5 life or pay {2}." (Redirect Lightning): what a.payLife says, else the mana if it can be paid
      if (script?.additional?.lifeOrMana) {
        const { life, mana } = script.additional.lifeOrMana, more = `${costStr ?? f?.cost ?? ''}${mana}`;
        if (a.payLife === true || (a.payLife == null && !paymentFor(game, p, o, { face, x, pay: a.pay ?? null, cost: more, help, targets: targets || [] }).payment)) {
          if (p.life < life) throw new GameError(`${name}: pay ${mana} more or ${life} life (you have ${p.life})`);
          lifeInstead = life;
        } else costStr = more;
      }
      const { cost, payment, tax } = paymentFor(game, p, o, { face, x, pay: a.pay ?? null, cost: costStr, help, targets: targets || [] });
      const price = costText(cost, x, tax);
      if (!payment) throw new GameError(`Not enough mana to cast ${name} (${price}${a.pay != null ? ' from the sources you picked' : ''})`);
      // "Spells your opponents cast that target this creature cost an additional 3 life to cast." (Terror of the Peaks)
      const lifeMore = lifeTax(game, allStatics(game), p.id, targets || []);
      if (lifeMore > p.life) throw new GameError(`${name} costs ${lifeMore} more life to cast (you have ${p.life})`);
      applyPayment(game, p, payment, o, face);
      if (lifeMore) payLife(game, p, lifeMore);
      if (citadelLife) payLife(game, p, citadelLife);
      phyLife = payment.life || 0; // life paid for Phyrexian mana (compleated: zones.js)
      // "Flashback—{1}{U}, Pay 3 life" (checked with the alternative cost above)
      if (alt?.life) p.life -= alt.life;
      // web-slinging: return a tapped creature you control (a.webSling, or the cheapest) to its owner's hand
      if (alt?.alt === 'web-slinging') {
        const tapped = game.zones.battlefield.map((u) => game.objects.get(u)).filter((x) => x.controller === p.id && x.tapped && /\bCreature\b/.test(characteristics(game, x).type));
        const back = (a.webSling && tapped.find((x) => x.uid === a.webSling)) || tapped.sort((x, y) => manaValueOf(game, x) - manaValueOf(game, y))[0];
        if (!back) throw new GameError(`Web-slinging needs a tapped creature you control to return`);
        webSlung = { mv: back.token ? 0 : manaValueOf(game, back), name: game.cardName(back) };
        moveObject(game, back, 'hand', { by: p.id });
      }
      // sneak: return an unblocked attacker (a.sneak, or the cheapest) to its owner's hand
      if (alt?.alt === 'sneak') {
        const l = loaded.sneakers(game, p.id), back = (a.sneak && l.find((y) => y.uid === a.sneak)) || l.sort((y, z) => !!z.token - !!y.token || manaValueOf(game, y) - manaValueOf(game, z))[0];
        if (!back) throw new GameError('Sneak needs an unblocked attacker you control to return');
        sneaked = { defender: back.attacking, perm: back.attackPerm ?? null };
        moveObject(game, back, 'hand', { by: p.id });
      }
      if (script?.additional?.xLife && x) p.life -= x;
      if (lifeInstead) p.life -= lifeInstead;
      if (p.nextImprovise) delete p.nextImprovise; // Archway of Innovation: used by this spell
      if (esc?.life) p.life -= esc.life * esc.times;
      if (yardExiled) moveObject(game, game.objects.get(yardExiled), 'exile', { by: p.id });
      if (kickTapped) kickTapped.tapped = true;
      if (pitSac) moveObject(game, pitSac, 'graveyard', { by: p.id, quiet: true, sacrifice: true });
      for (const x of plumbSac) moveObject(game, x, 'graveyard', { by: p.id, quiet: true, sacrifice: true });
      for (const u of yardX) moveObject(game, game.objects.get(u), 'exile', { by: p.id, quiet: true });
      if (alt?.countersOff) spendCounters(game, p.id, o, alt.countersOff); // Quilled Greatwurm
      for (const u of escapeExile || []) moveObject(game, game.objects.get(u), 'exile', { by: p.id, quiet: true });
      if (esc?.tap) for (const u of escalated) game.objects.get(u).tapped = true;
      for (const u of convoke) game.objects.get(u).tapped = true;
      // Sephara: the creatures named (a.tapMany), else the weakest ones
      if (alt?.tapAlt) for (const u of tapped) game.objects.get(u).tapped = true;
      if (av.waterbend && (!av.waterbend.may || kicked)) noteBend(game, p.id, 'water');
      if (harmonizer) harmonizer.tapped = true;
      if (script?.entersWith && Object.values(script.entersWith).includes('delvedSpells')) delvedSpells = delve.filter((u) => /\b(Instant|Sorcery)\b/.test(game.card(game.objects.get(u)?.card)?.type || '')).length; // Murktide Regent
      if (optionalPaid) loaded.optionalPay(game, p, kicker, optionalPaid, name);
      for (const u of delve) moveObject(game, game.objects.get(u), 'exile', { by: p.id, quiet: true });
      for (const u of gorexCards) { const { obj: ex } = moveObject(game, game.objects.get(u), 'exile', { by: p.id, quiet: true }); if (ex) gorexExiled.push(ex); }
      spentFrom = payment.tap.map((t) => t.uid);
      // Converge: how many colors of mana paid for it
      colorsSpent = new Set([...payment.tap.flatMap((t) => t.made || []), ...Object.keys(payment.fromPool)].filter((c) => 'WUBRG'.includes(c))).size;
      // "if {W}{W} was spent to cast it" (Catharsis, Ribbons of Night): how much of each color paid for it
      colorsPaid = {};
      for (const c of payment.tap.flatMap((t) => t.made || [])) if ('WUBRGC'.includes(c)) colorsPaid[c] = (colorsPaid[c] || 0) + 1;
      for (const [c, n] of Object.entries(payment.fromPool)) if ('WUBRGC'.includes(c)) colorsPaid[c] = (colorsPaid[c] || 0) + n;
      // "X is the amount of mana spent to cast it" (Prossh): every pip, X and tax, less what life paid (Phyrexian)
      // "if mana from a Treasure was spent to cast it": a Treasure sacrificed to pay, or Treasure mana made this step in the pool
      opalSpent = payment.tap.some((t) => t.commanderCounters); // Opal Palace's mana spent on it
      attendantSpent = payment.tap.filter((t) => ATTENDANT.test(game.card(game.objects.get(t.uid)?.card)?.text || '')).length; // Animal Attendant's mana
      snowSpent = payment.tap.filter((t) => /\bSnow\b/.test(characteristics(game, game.objects.get(t.uid) || {}).type || '')).reduce((n, t) => n + (t.made?.length || 1), 0); // "If {S} was spent to cast this spell" (Berg Strider)
      treasureSpent = payment.tap.some((t) => t.sacrifice) || (Object.keys(payment.fromPool).length > 0 && p.treasureManaAt === `${game.turn?.number}:${game.turn?.step}`);
      artifactMana = payment.tap.filter((t) => t.sacrifice || /\bArtifact\b/.test(characteristics(game, game.objects.get(t.uid) || {}).type || '')).reduce((n, t) => n + (t.made?.length || 1), 0); // Coin of Mastery
      creatureMana = payment.tap.filter((t) => characteristics(game, game.objects.get(t.uid) || {}).creature).reduce((n, t) => n + (t.made?.length || 1), 0) + creaturePool(game, p, payment.fromPool); // "if three or more mana from creatures was spent" (Inga and Esika)
      treasureCount = payment.tap.filter((t) => t.sacrifice).reduce((n, t) => n + (t.made?.length || 1), 0) || (treasureSpent ? 1 : 0); // how much (Kalain, Reclusive Painter)
      manaSpent = Math.max(0, genericOf(cost, x, tax || 0) + (cost.pips?.length || 0) - Math.round((payment.life || 0) / 2)); // less: what cost reductions took off
      if (Object.keys(payment.fromPool).length) {
        const stamp = `${game.turn?.number}:${game.turn?.step}`;
        for (const u of game.zones.battlefield) { const x = game.objects.get(u); if (x.controller === p.id && x.madeMana?.at === stamp && x.madeMana.colors.some((c) => payment.fromPool[c])) spentFrom.push(u); }
      }
      const how = [
        payment.tap.length && `tapped ${payment.tap.map((t) => t.name).join(', ')}`,
        Object.keys(payment.fromPool).length && `${Object.entries(payment.fromPool).map(([c, n]) => `{${c}}`.repeat(n)).join('')} from the pool`,
        payment.life && `${payment.life} life`,
      ].filter(Boolean);
      paid = `paid ${price}${alt?.life ? ` and ${alt.life} life` : ''}${alt ? ` (${alt.alt})` : ''}${kicked ? ` (kicked${kicked > 1 ? ` ${kicked} times` : ''})` : ''}${esc ? ` (escalated ${esc.times === 1 ? 'once' : `${esc.times} times`}${esc.tap ? `, tapping ${escalated.map((u) => game.cardName(game.objects.get(u))).join(', ')}` : ''})` : ''}${convoke.length ? ` (${av.improvise && !av.convoke ? 'improvising with' : 'convoking'} ${convoke.map((u) => game.cardName(game.objects.get(u))).join(', ')})` : ''}${delve.length ? ` (${av.handHelp ? 'exiling' : 'delving'} ${delve.length} card${delve.length > 1 ? 's' : ''})` : ''}${how.length ? ` (${how.join('; ')})` : ''}`;
      reminders = payment.tap.filter((t) => t.extra).map((t) => `${t.name}: ${t.extra}`);
    }
    const fromCommand = o.zone === 'command' && o.isCommander;
    const aimed = targets?.length ? ` targeting ${targets.map((t) => targetName(game, t)).join(', ')}` : '';
    const chose = modes ? ` choosing “${modes.map((i) => script.modes[i].text || `mode ${i + 1}`).join('” and “')}”` : '';
    if (faceDownCast) game.emit('cast', { faceDown: true, text: `${p.name} cast a face-down creature spell: ${paid}.` }, { by: p.id });
    else game.emit('cast', { card: o.card, face, x, targets, modes, text: `${p.name} cast ${name}${x ? ` with X = ${x}` : ''}${chose}${aimed}: ${paid}.${late ? ` Cast outside its timing (${late.replace(/^only /, 'normally only ')}).` : ''}${reminders.length ? ` Remember: ${reminders.join(' ')}` : ''}` }, { by: p.id });
    if (alt?.energy) p.counters.energy -= alt.energy; // Nissa, Worldsoul Speaker
    payCastCost(game, p, script, name); // "As an additional cost …": tap a Vampire, blight 1 (effects-loaded.js)
    if (alt?.monolith) p.monolith = { turn: game.turn?.number, n: (p.monolith?.turn === game.turn?.number ? p.monolith.n : 0) + 1 };
    if (alt?.once) p.freeOnceTurn = game.turn?.number; // Chandra, Pride of Avishkar's emblem: used for this turn
    if (alt?.yardOnce) p.yardOnce = { turn: game.turn?.number, from: [...(p.yardOnce?.turn === game.turn?.number ? p.yardOnce.from : []), alt.yardOnce] }; // Gisa and Geralf
    if (esc?.discard) for (const u of escalated) {
      const d = game.objects.get(u);
      moveObject(game, d, 'graveyard', { by: p.id, quiet: true });
      record(game, { type: 'discards', pid: p.id, n: 1 });
      game.emit('discard', { uid: d.uid, text: `${p.name} discarded ${game.cardName(d)} to escalate ${name}.` }, { by: p.id });
    }
    if (alt?.exileFromHand) { // Allosaurus Rider: the cards named (a.exileHand), else the cheapest ones of that colour
      const can = pitchCards(game, p.id, alt.exileFromHand, o.uid);
      const named = [].concat(a.exileHand ?? []).filter((u) => can.includes(u));
      const pick = [...new Set([...named, ...can.sort((x, y) => manaValueOf(game, game.objects.get(x)) - manaValueOf(game, game.objects.get(y)))])].slice(0, alt.exileFromHand.n);
      for (const u of pick) { const d = game.objects.get(u); moveObject(game, d, 'exile', { by: p.id, quiet: true }); game.emit('exile', { uid: d.uid, text: `${p.name} exiled ${game.cardName(d)} from their hand to cast ${name}.` }, { by: p.id }); }
    }
    if (discarded) {
      const all = [discarded, ...discardedMore];
      for (const d of all) moveObject(game, d, 'graveyard', { by: p.id, quiet: true });
      record(game, { type: 'discards', pid: p.id, n: all.length });
      game.emit('discard', { uid: discarded.uid, text: `${p.name} discarded ${all.map((d) => game.cardName(d)).join(' and ')} to cast ${name}.` }, { by: p.id });
    }
    const sacWas = sacrificed && (({ power, toughness, type }) => ({ power: power || 0, toughness: toughness || 0, mv: sacrificed.token && !sacrificed.card ? 0 : manaValueOf(game, sacrificed), legendary: /\bLegendary\b/.test(type) }))(characteristics(game, sacrificed));
    if (sacrificed) {
      moveObject(game, sacrificed, 'graveyard', { by: p.id, quiet: true, sacrifice: true });
      game.emit('sacrifice', { uid: sacrificed.uid, text: `${p.name} sacrificed ${game.cardName(sacrificed)} to cast ${name}.` }, { by: p.id });
    }
    for (const u of sacrificedMany) {
      const s = game.objects.get(u);
      moveObject(game, s, 'graveyard', { by: p.id, quiet: true, sacrifice: true });
      game.emit('sacrifice', { uid: u, text: `${p.name} sacrificed ${game.cardName(s)} to cast ${name}.` }, { by: p.id });
    }
    if (lifeInstead) game.emit('life', { pid: p.id, delta: -lifeInstead, life: p.life, text: `${p.name} paid ${lifeInstead} life to cast ${name}.` }, { by: p.id });
    const from = o.zone;
    // What it chooses as it enters ("choose a creature type"): kept on the spell until it resolves.
    const copy = typeof a.copy === 'string' ? a.copy.slice(0, 40) : null; // Clone: what it enters as a copy of ('none': itself)
    const protector = typeof a.protector === 'string' ? a.protector.slice(0, 40) : null; // a battle: the opponent who protects it
    const chapter = Number.isInteger(a.chapter) ? a.chapter : null; // Read ahead: the chapter it enters on
    const picks = { type: typeof a.chooseType === 'string' && cleanType(a.chooseType) ? cleanType(a.chooseType) : null, copy, protector, chapter, cardType: typeof a.chooseCardType === 'string' ? a.chooseCardType : null, color: typeof a.color === 'string' ? a.color.slice(0, 1) : null };
    const enter = Object.values(picks).some(Boolean) ? Object.fromEntries(Object.entries(picks).filter(([, v]) => v)) : null;
    let obj;
    if (copyOf) { // the copy goes on the stack; the creature stays
      obj = newObject(game, { card: o.card, owner: p.id, controller: p.id, zone: 'stack', token: { spellCopy: true, name, text: card?.faces?.[face]?.text || '' } });
      game.zones.stack.push(obj.uid);
      if (exileCopies) { if (!--copyOf.playableBy.copies) delete copyOf.playableBy; } else copyOf.prepared = false;
    } else ({ obj } = moveObject(game, o, to, { by: p.id, controller: p.id, cast: true, enter: to === 'battlefield' ? enter : null, faceDown: faceDownCast }));
    for (const ex of gorexExiled) if (obj) ex.exiledWith = obj.uid;
    if (obj && plumbSac.length) for (let i = 0; i < plumbSac.length; i++) { const cp = copyFor(game, obj, p, name); if (cp) retarget(game, cp, name); } // Plumb the Forbidden // "a card exiled with Gorex": tied to the spell, then the permanent (zones.js)
    if (obj && enter && to === 'stack') obj.enter = enter;
    if (obj && face && (transformed || backAlt || ['modal_dfc', 'adventure', 'prepare', 'split'].includes(card?.layout))) obj.face = face;
    if (obj && targets) obj.targets = targets;
    if (obj && modes) obj.modes = modes;
    if (obj && modeTargets) obj.modeTargets = modeTargets;
    if (obj && x) obj.x = x;
    if (obj && sacrificed && script?.additional?.sacrificeMay) { obj.additionalPaid = true; if (script.additional.buyback) obj.buyback = true; } // buyback: "Buyback—Sacrifice a land." (Constant Mists); // "If this spell's additional cost was paid"
    if (obj && colorsSpent) obj.colorsSpent = colorsSpent;
    if (obj && colorsPaid && Object.keys(colorsPaid).length) obj.colorsPaid = colorsPaid;
    if (obj && o.riotFromMana) { obj.riot = true; delete o.riotFromMana; } // riot from the mana spent (Domri, Chaos Bringer)
    if (obj && o.hasteFromMana) { obj.hasteOnEntry = game.turn?.number; delete o.hasteFromMana; } // Arena of Glory
    if (obj && notSorceryTime) obj.sacAtCleanup = true; // Necromancy
    if (obj && manaSpent) obj.manaSpent = manaSpent;
    if (obj && snowSpent) obj.snowSpent = snowSpent;
    if (obj && delvedSpells) obj.delvedSpells = delvedSpells;
    if (obj && alt?.alt === 'its other cost') obj.altPaid = true; // "If the {1}{B} cost was paid" (Baleful Mastery)
    if (obj && discarded) obj.discardedLand = /\bLand\b/.test(game.card(discarded.card)?.type || ''); // Grab the Prize
    if (obj && artifactMana) obj.artifactMana = artifactMana;
    if (obj && creatureMana) obj.creatureMana = creatureMana;
    if (obj && treasureSpent) { obj.treasureMana = true; obj.treasureCount = treasureCount; }
    if (obj && to === 'stack') obj.castFrom = from; // "if this spell was cast from exile"
    if (obj && alt?.alt === 'foretell') obj.foretold = true; // "if this spell was foretold"
    if (obj && alt?.alt === 'escape') obj.escaped = true; // "escapes with …" (zones.js)
    if (obj && kicked && kicker?.buyback) obj.buyback = true; // paid its buyback cost: back to hand as it resolves (mana.js afterSpell)
    else if (obj && kicked) obj.kicked = kicked;
    if (obj && phyLife && /^Compleated\b/m.test(card?.text || '')) obj.compleatedLife = /For each \{[A-Z]\/P\} paid with life/i.test(card?.text || '') ? phyLife : 2; // Nissa, Ascended Animist: two fewer for each one paid with life; compleated: "If life was paid, this planeswalker enters with two fewer loyalty counters."
    if (obj && spliced.length) { obj.spliced = spliced.map(({ name: n, card: c }) => ({ name: n, card: c })); game.emit('reveal', { pid: p.id, text: `${p.name} spliced ${spliced.map((s) => s.name).join(' and ')} onto ${name}.` }, { by: p.id }); }
    if (obj && yardOk && o.playableBy.first && to === 'stack') (game.turn.castOnlyOne ||= {})[p.id] = game.cardName(game.objects.get(o.playableBy.first)) || 'Conduit of Worlds'; // "you can't cast additional spells this turn"
    if (obj && sacWas && to === 'stack') obj.sacrificed = [sacWas];
    if (obj && (alt?.alt === 'flashback' || alt?.alt === 'aftermath' || alt?.alt === 'harmonize' || alt?.alt === 'jump-start')) obj.flashback = true; // exiled as it leaves the stack
    // "Flashback—{3}{U}{R}, Exile X cards from your graveyard." (Summons of Saruman)
    if (obj && alt?.alt === 'flashback' && script?.flashbackExileX) for (const u of zoneList(game, 'graveyard', p.id).slice(0, x)) moveObject(game, game.objects.get(u), 'exile', { by: p.id, quiet: true });
    if (obj && alt?.alt === 'blitz') obj.blitzed = true; // zones.js
    if (obj && alt?.entersTapped) obj.onEnter = { ...obj.onEnter, tapped: true }; // Edgar, Master Machinist
    if (obj && alt?.alt === 'warp') obj.warped = true;
    if (obj && alt?.alt === 'impending') obj.impending = alt.impending; // zones.js
    if (obj && alt?.alt === 'dash') obj.dashed = true; // haste, and back to hand at the next end step (zones.js)
    if (obj && alt?.yardGift) obj.onEnter = { ...obj.onEnter, triggers: structuredClone(alt.yardGift) }; // Serra Paragon
    if (obj && bottomAfterFree) obj.toBottomAfter = true;
    if (obj && (exileAfterFree || alt?.yardOnceExile)) obj.exileAfter = true; // "If that spell would be put into your graveyard, exile it instead"
    // Rebound: cast from a hand, it's exiled as it resolves (effects.js / stack.js)
    if (obj && to === 'stack' && o.suspendCast) obj.suspendCast = true; // a creature cast with suspend has haste (zones.js)
    if (obj && to === 'stack' && from === 'hand' && (card?.keywords || []).some((k) => /^rebound$/i.test(k))) obj.rebound = true;
    // "When you next cast an instant or sorcery spell from your hand this turn, it gains rebound." (p.reboundNext: that turn)
    if (obj && to === 'stack' && from === 'hand' && p.reboundNext === game.turn?.number && /\b(Instant|Sorcery)\b/.test(f?.type || '')) { obj.rebound = true; delete p.reboundNext; }
    if (obj && revealed) { obj.revealed = revealed; game.emit('reveal', { pid: p.id, text: `${p.name} revealed ${revealed.name} to cast ${name}.` }, { by: p.id }); }
    if (obj && webSlung) obj.webSlung = webSlung;
    if (obj && sneaked) obj.sneaked = sneaked;
    if (obj && to === 'stack' && topHaste) obj.hasteOnEntry = game.turn?.number;
    if (obj && alt?.alt === 'evoke') obj.evoked = true;
    if (obj && convoke.length) obj.convokedBy = [...convoke]; // "Each creature that convoked this spell" (Lethal Scheme)
    if (obj && alt?.alt === 'bestow') obj.bestowed = true;
    if (obj && alt?.alt === 'mutate') obj.mutating = true;
    if (obj && alt?.alt === 'overload') obj.overloaded = true;
    if (obj && alt?.alt === 'fuse') obj.fused = true;
    // Storm: a copy for each spell cast before it this turn, on top, with the same targets and modes
    // (copies aren't cast; each ceases to exist as it leaves the stack).
    // Ral, Crackling Wit's emblem: "Instant and sorcery spells you cast have storm." (static instantSorceryStorm)
    if (obj && to === 'stack' && !faceDownCast && ((card?.keywords || []).some((k) => /^storm$/i.test(k)) || (/\b(Instant|Sorcery)\b/.test(f?.type || '') && staticsOf(game, p.id).concat((p.emblems || []).flatMap((e) => e.static || [])).some((s) => s.instantSorceryStorm)))) {
      const before = Object.values(game.turn?.spellsCast || {}).reduce((n, k) => n + k, 0);
      for (let i = 0; i < before; i++) {
        const cp = newObject(game, { card: obj.card, owner: obj.owner, controller: obj.controller, zone: 'stack', token: { spellCopy: true, name, text: card?.text || '' } });
        Object.assign(cp, { face: obj.face, targets: obj.targets ? [...obj.targets] : undefined, modes: obj.modes, modeTargets: obj.modeTargets?.map((ts) => ts && [...ts]), x: obj.x, kicked: obj.kicked, ...(obj.spliced && { spliced: obj.spliced }) });
        game.zones.stack.push(cp.uid);
        record(game, { type: 'copySpell', pid: p.id, uid: cp.uid, of: obj.uid }); // magecraft
      }
      if (before) game.emit('storm', { uid: obj.uid, text: `Storm: ${before} ${before === 1 ? 'copy' : 'copies'} of ${name}${targets?.length ? ', with the same targets' : ''}.` }, { by: null, manual: false });
    }
    // Gravestorm: a copy for each permanent put into a graveyard from the battlefield this turn
    if (obj && to === 'stack' && !faceDownCast && (card?.keywords || []).some((k) => /^gravestorm$/i.test(k))) {
      const k = Math.min(game.turn?.permanentsDied || 0, 40);
      for (let i = 0; i < k; i++) copyFor(game, obj, p, name);
      if (k) game.emit('storm', { uid: obj.uid, text: `Gravestorm: ${k} ${k === 1 ? 'copy' : 'copies'} of ${name}.` }, { by: null, manual: false });
    }
    // Replicate: a copy for each time it was paid, each with new targets if you like
    if (obj && to === 'stack' && kicked && kicker?.word === 'Replicate') {
      for (let i = 0; i < kicked; i++) retarget(game, copyFor(game, obj, p, name), name);
      game.emit('storm', { uid: obj.uid, text: `Replicate: ${kicked} ${kicked === 1 ? 'copy' : 'copies'} of ${name}.` }, { by: null, manual: false });
    }
    // Demonstrate: the caster may copy it, and an opponent they choose copies it too (demonstrate.js)
    if (obj && to === 'stack' && !obj.token && !faceDownCast && (hasDemonstrate(card) || staticsOf(game, p.id).some((s) => s.grantDemonstrate && new RegExp(`\\b${s.grantDemonstrate}\\b`).test(f?.type || '')))) startDemonstrate(game, p, obj);
    if (obj && to === 'stack' && kicked && kicker?.word === 'Gift') startGift(game, p, obj);
    if (obj) notePlay(game, p.id, obj, { face: f, script: scriptFor(game, obj) });
    if (obj && to === 'stack' && from === 'exile') notePlayedFromExile(game, p.id, obj, o);
    if (obj && to === 'stack' && !faceDownCast && scriptFor(game, obj)?.dragonReveal) askReveal(game, p, obj);
    if (obj && to === 'stack') {
      { const lich = game.objects.get(game.turn?.lich?.[o.uid]); if (lich?.zone === 'battlefield') lich.temp = { ...lich.temp, borrowCards: [...(lich.temp?.borrowCards || []), o.card] }; } // Havengul Lich: that card's activated abilities until end of turn
      if (spentFrom?.some((u) => { const s = game.objects.get(u), only = s && manaAbilitiesOf(game, s).find((m) => m.only?.safe)?.only; return only && spendOk(only, spellOf(game, obj, face), s.chosenType); })) obj.cantCounter = true; // Cavern of Souls
      if (from !== 'hand' && game.turn) (game.turn.elsewhere ||= {})[p.id] = true;
      if (game.turn) ((game.turn.castLog ||= {})[p.id] ||= []).push({ uid: obj.uid, type: f?.type || '', hasX: /\{X\}/.test(f?.cost || ''), mv: manaValueOf(game, obj) + (x || 0) * (String(f?.cost || '').match(/\{X\}/g) || []).length }); // "your first … spell each turn" (Lady Loki); mv: Call Forth the Tempest
      record(game, { type: 'cast', uid: obj.uid, pid: p.id, from, noncreature: obj.bestowed || !/\bCreature\b/.test(f?.type || ''), paidBy: spentFrom, commanderType: sharesCommanderType(game, p.id, f?.type) });
      if (targets?.length || obj.modeTargets?.flat().some(Boolean)) record(game, { type: 'targetsChosen', pid: p.id, spell: obj.uid }); // Psychic Battle
      for (const t of targets || []) if (game.playerById(t)) record(game, { type: 'playerTargeted', pid: t, by: p.id, spell: obj.uid });
      for (const t of targets || []) if (['battlefield', 'stack'].includes(game.objects.get(t)?.zone)) record(game, { type: 'targeted', uid: t, by: p.id, spell: obj.uid });
      noteCrime(game, p.id, [...(targets || []), ...(obj.modeTargets || []).flat().filter(Boolean)]); // committing a crime
      // Expend N: "as you spend your Nth total mana to cast spells during a turn" (Bloomburrow)
      if (manaSpent && game.turn) {
        const was = (game.turn.manaSpent ||= {})[p.id] || 0;
        game.turn.manaSpent[p.id] = was + manaSpent;
        for (const n of [4, 6, 8]) if (was < n && was + manaSpent >= n) record(game, { type: 'expend', pid: p.id, n });
      }
      if (!obj.token && !faceDownCast) startCascade(game, p, obj, cascadeCount(card) + grantedCascade(game, p, obj, from, face, x)); // Cascade (cascade.js): a choice that holds the stack
    }
    if (fromCommand) {
      countCommanderCast(game, obj, p.id);
    }
    // Opal Palace: "it enters with a number of additional +1/+1 counters on it equal to the number of times it's been cast from the command zone this game"
    if (opalSpent && obj?.isCommander && castsOf(game, obj)) obj.opalCounters = castsOf(game, obj);
    // Animal Attendant: "If that mana is spent to cast a non-Human creature spell, that creature enters with an additional +1/+1 counter on it."
    if (attendantSpent && obj && characteristics(game, obj).creature && !/\bHuman\b/.test(characteristics(game, obj).type || '')) obj.opalCounters = (obj.opalCounters || 0) + attendantSpent;
  },

  // Tapping your own land (or another mana source, with `mana`) adds its mana to your pool; `mana`
  // names the colour when it can make more than one, and `mana: false` taps it for nothing.
  // Untapping it again in the same step takes back mana it made that is still in the pool.
  tap(game, p, a) {
    const WUBRG_ORDER = ['W', 'U', 'B', 'R', 'G'];
    const o = onBattlefield(game, p, a.uid);
    const was = o.tapped;
    const src = !was && o.controller === p.id && a.mana !== false ? manaSources(game, p.id).find((s) => s.uid === o.uid) : null;
    const stamp = `${game.turn?.number}:${game.turn?.step}`;
    o.tapped = a.tapped == null ? !o.tapped : !!a.tapped;
    let made = '';
    const filtering = src?.filter && o.tapped && (!src.units.length || (typeof a.mana === 'string' && a.mana.length === 2));
    if (filtering) {
      // Signets and filter lands: pay the activation from the pool, then add both mana.
      const f = src.filter;
      const want = typeof a.mana === 'string' ? a.mana.toUpperCase().split('') : [];
      const colors = f.units.map((u, i) => {
        if (u.length === 1) return u[0];
        if (i > 1) return u.includes(want[i - 2]) ? want[i - 2] : u[0]; // what Kinnan adds
        if (!want[i] || !u.includes(want[i])) { o.tapped = was; throw new GameError(`Choose what ${src.name} adds (${u.join(' or ')} for each)`); }
        return want[i];
      });
      const payable = f.cost || ['C', ...WUBRG_ORDER];
      const paid = payable.find((c) => p.manaPool[c] > 0);
      if (!paid) { o.tapped = was; throw new GameError(`${src.name} needs {${f.cost ? f.cost.join('/') : 1}} in your mana pool first`); }
      p.manaPool[paid] -= 1;
      for (const c of colors) p.manaPool[c] = Math.min(LIMITS.mana, p.manaPool[c] + 1);
      o.madeMana = { at: stamp, colors, paid };
      if (f.only) for (const c of new Set(colors)) (p.manaOnly ||= []).push({ c, n: colors.filter((x) => x === c).length, only: f.only.alts[0] }); // Great Hall of the Citadel
      made = ` paying {${paid}} for ${colors.map((c) => `{${c}}`).join('')}`;
    } else if (src && src.units.length && o.tapped && (isLandType(typeLineOf(game, o)) || a.mana)) {
      const want = typeof a.mana === 'string' ? a.mana.toUpperCase() : null;
      const colors = src.units.map((u) => {
        if (u.length === 1) return u[0];
        if (!want) { o.tapped = was; throw new GameError('Choose which colour of mana to add'); }
        if (!u.includes(want)) { o.tapped = was; throw new GameError(`${src.name} can't make {${want}}`); }
        return want;
      });
      for (const c of colors) p.manaPool[c] = Math.min(LIMITS.mana, p.manaPool[c] + 1);
      if (src.only?.mono) (p.manaOnly ||= []).push({ c: src.only.mono, n: colors.length, only: [`%mono${src.only.mono}`] }); // Throne of Eldraine
      const hurt = painOf(src.pain, colors);
      if (hurt) p.life -= hurt;
      const gain = src.gain ? lifeGained(game, p.id, src.gain) : 0; // Pristine Talisman
      if (gain) p.life += gain;
      const counter = src.counterCost && colors.some((c) => src.counterCost.colors.includes(c)) ? src.counterCost.kind : null;
      if (counter) spendCounter(p, o, counter); // Vivid lands
      o.madeMana = { at: stamp, colors, hurt, counter, gain };
      tapCounter(game, o); // Twitching Doll
      record(game, { type: 'manaTap', uid: o.uid, pid: p.id, artifact: /\bArtifact\b/.test(characteristics(game, o).type) });
      made = ` for ${colors.map((c) => `{${c}}`).join('')}${hurt ? ` (it dealt ${hurt} damage to ${p.name}: ${p.life})` : counter ? ` (removing a ${counter} counter)` : src.extra ? ` (${src.extra})` : ''}`;
    } else if (was && !o.tapped && o.madeMana) {
      if (o.madeMana.at === stamp) { tapCounter(game, o, true); for (const c of o.madeMana.colors) p.manaPool[c] = Math.max(0, p.manaPool[c] - 1); if (o.madeMana.hurt) p.life += o.madeMana.hurt; if (o.madeMana.gain) p.life -= o.madeMana.gain; if (o.madeMana.paid) p.manaPool[o.madeMana.paid] += 1; if (o.madeMana.counter) spendCounter(p, o, o.madeMana.counter, -1); }
      o.madeMana = null;
    }
    emitAbout(game, p, 'tap', { uid: o.uid, tapped: o.tapped }, [o], (n) => `${p.name} ${o.tapped ? 'tapped' : 'untapped'} ${n}${made}.`);
    if (src?.sacrifice && made) p.treasureManaAt = stamp; // "mana from a Treasure" (sandbox cast)
    if (src?.sacrifice && made && o.zone === 'battlefield') moveObject(game, o, 'graveyard', { by: p.id, sacrifice: true }); // Treasure: sacrificed for its mana
  },

  untapAll(game, p) {
    if (game.turn.active !== p.id) throw new GameError('Only the active player can untap all');
    const n = untapPermanents(game, p.id);
    game.emit('untapAll', { pid: p.id, n, text: `${p.name} untapped ${plural(n, 'permanent')}.` }, { by: p.id });
  },

  // Turning a card face up or down hides or shows it, so only its owner or controller may.
  flip(game, p, a) {
    const o = touchable(game, p, a.uid);
    if (!['battlefield', 'exile', 'stack'].includes(o.zone)) throw new GameError('Only cards in view can be turned face down');
    if (p.id !== o.owner && p.id !== o.controller) throw new GameError('Only its owner or controller can turn that over');
    o.faceDown = !o.faceDown;
    const fields = { uid: o.uid, faceDown: o.faceDown, text: `${p.name} turned ${o.faceDown ? `${game.cardName(o)} face down` : `a card face up: ${game.cardName(o)}`}.` };
    if (o.faceDown) { // the others saw it go face down, so naming it leaks nothing
      game.emit('flip', fields, { by: p.id });
    } else game.emit('flip', { ...fields, card: o.card }, { by: p.id });
  },

  transform(game, p, a) {
    const o = touchable(game, p, a.uid);
    // In a hand or library the face doesn't matter, and an event about it would name a hidden card's uid.
    if (isHiddenZone(o.zone)) throw new GameError('Transform cards that are in view');
    const card = game.card(o.card);
    if (!turnsOver(card)) throw new GameError('That card has only one face');
    if (o.faceDown) throw new GameError('Turn it face up first');
    o.face = o.face ? 0 : 1;
    // turned by hand into a planeswalker: with its printed loyalty, unless it has some already (Garruk Relentless)
    const now = card.faces[o.face];
    if (o.zone === 'battlefield' && /\bPlaneswalker\b/.test(now.type || '') && !o.counters.loyalty && Number(now.loyalty) > 0) { o.counters.loyalty = Number(now.loyalty); o.loyaltySet = true; }
    emitAbout(game, p, 'transform', { uid: o.uid }, [o], (n) => `${p.name} transformed ${n}.`, { face: o.face });
  },

  attach(game, p, a) {
    const o = onBattlefield(game, p, a.uid);
    if (a.to == null) {
      o.attachedTo = null;
      return emitAbout(game, p, 'attach', { uid: o.uid, to: null }, [o], (n) => `${p.name} unattached ${n}.`);
    }
    const host = onBattlefield(game, p, a.to);
    if (host.uid === o.uid) throw new GameError('A card cannot be attached to itself');
    // No loops (A on B on A): the table would chase them forever.
    for (let x = host, hops = 0; x; x = x.attachedTo && game.objects.get(x.attachedTo), hops++) {
      if (x.uid === o.uid || hops > 100) throw new GameError('That would attach the card to itself');
    }
    o.attachedTo = host.uid;
    emitAbout(game, p, 'attach', { uid: o.uid, to: host.uid }, [o, host], (n, m) => `${p.name} attached ${n} to ${m}.`);
  },

  control(game, p, a) {
    const o = touchable(game, p, a.uid);
    if (o.zone !== 'battlefield' && o.zone !== 'stack') throw new GameError('Only permanents and spells have a controller');
    const t = livingPlayer(game, a.to);
    if (o.controller === t.id) throw new GameError(`${t.name} already controls it`);
    setController(game, o, t.id);
    emitAbout(game, p, 'control', { uid: o.uid, to: t.id }, [o], (n) => `${p.name} gave control of ${n} to ${t.name}.`);
  },

  counter(game, p, a) {
    const kind = normCounterKind(clean(a.kind, 32));
    if (!kind || kind === '__proto__') throw new GameError('Name the kind of counter');
    const delta = int(a.delta, 'counter change', -99, 99);
    if (a.pid != null) {
      const t = livingPlayer(game, a.pid);
      if (kind === 'poison') t.poison = clamp(t.poison + delta, 0, LIMITS.poison);
      else bump(t.counters, kind, delta);
      const now = kind === 'poison' ? t.poison : t.counters[kind] || 0;
      return game.emit('counter', { pid: t.id, kind, delta, text: `${p.name}: ${t.name} ${signed(delta)} ${kind} (${now}).${kind === 'poison' && t.poison >= 10 ? ` ${t.name} has 10 or more poison counters.` : ''}` }, { by: p.id });
    }
    const o = touchable(game, p, a.uid);
    if (isHiddenZone(o.zone)) throw new GameError('Counters go on cards in view');
    bump(o.counters, kind, delta);
    emitAbout(game, p, 'counter', { uid: o.uid, kind, delta }, [o], (n) => `${p.name}: ${n} ${signed(delta)} ${kind} (${o.counters[kind] || 0}).`);
  },

  life(game, p, a) {
    const t = livingPlayer(game, a.pid);
    const delta = int(a.delta, 'life change', -999, 999);
    t.life = clamp(t.life + delta, -LIMITS.life, LIMITS.life);
    game.emit('life', { pid: t.id, delta, life: t.life, text: `${p.name}: ${t.name} ${signed(delta)} life (${t.life}).${t.life <= 0 ? ` ${t.name} is at ${t.life}.` : ''}` }, { by: p.id });
  },

  // Commander damage is keyed by the commander's stable id, since its uid changes with every zone move.
  cmdDamage(game, p, a) {
    const t = livingPlayer(game, a.pid);
    const from = game.objects.get(a.from);
    const cid = from?.isCommander ? from.commanderId : [...game.objects.values()].find((o) => o.commanderId === a.from)?.commanderId;
    if (!cid) throw new GameError('That is not a commander');
    const delta = int(a.delta, 'damage', -99, 99);
    const was = t.commanderDamage[cid] || 0;
    t.commanderDamage[cid] = clamp(was + delta, 0, LIMITS.cmdDamage);
    if (!t.commanderDamage[cid]) delete t.commanderDamage[cid];
    const n = t.commanderDamage[cid] || 0;
    // Commander damage is damage: the player loses that much life too (an undo gives back what was taken).
    const lifeDelta = -(n - was);
    t.life = clamp(t.life + lifeDelta, -LIMITS.life, LIMITS.life);
    const lethal = game.mode.commanderDamage && n >= game.mode.commanderDamage ? ` That is ${game.mode.commanderDamage} or more: by the rules ${t.name} loses.` : '';
    game.emit('cmdDamage', { pid: t.id, from: cid, delta, total: n, lifeDelta, life: t.life, text: `${p.name}: ${t.name} ${n >= was ? 'took' : 'had back'} ${Math.abs(n - was)} commander damage from ${game.cardNameByRef(game.commanderRef(cid))} (${n} total, life ${t.life}).${lethal}` }, { by: p.id });
  },

  token(game, p, a) {
    const count = int(a.count ?? 1, 'token count', 1, 20);
    if (game.objects.size + count > LIMITS.objects) throw new GameError('There are too many objects in this game already');
    const ref = typeof a.card === 'string' ? game.card(a.card) : null;
    const pt = Array.isArray(a.pt) ? a.pt.slice(0, 2).map((x) => clean(x, 4)) : ref?.pt || null;
    const token = {
      name: clean(a.name, 40) || ref?.name || 'Token',
      pt: pt && pt.length === 2 ? pt : null,
      colors: COLORS.filter((c) => (Array.isArray(a.colors) ? a.colors : ref?.colors || []).includes(c)),
      types: clean(a.types, 60) || ref?.type || 'Token Creature',
      text: clean(a.text, 300) || ref?.text || '',
    };
    const made = [];
    for (let i = 0; i < count; i++) {
      const o = newObject(game, { card: ref ? ref.id : null, owner: p.id, zone: 'battlefield', token: { ...token } });
      game.zones.battlefield.push(o.uid); o.enteredTurn = game.turn?.number ?? 0;
      made.push(o.uid);
      // made by hand, it is still created: "whenever you create a token" sees it
      (game.trig ||= []).push({ type: 'move', from: null, to: 'battlefield', oldUid: null, newUid: o.uid, card: o.card, face: 0, controller: p.id, owner: p.id, token: true, creature: /\bCreature\b/.test(token.types), land: /\bLand\b/.test(token.types), keywords: [], counters: {} });
    }
    game.emit('token', { uid: made[0], uids: made, card: ref?.id || null, text: `${p.name} created ${count === 1 ? 'a' : count} ${token.name}${token.pt ? ` ${token.pt.join('/')}` : ''} token${count === 1 ? '' : 's'}.` }, { by: p.id });
  },

  // Amass by hand (from an Army token's preview): { kind: 'Orc', n }. N +1/+1 counters on your Army,
  // making a 0/0 black one first if you have none.
  amass(game, p, a) {
    const kind = clean(a.kind, 20);
    if (!/^[A-Z][A-Za-z'-]*$/.test(kind)) throw new GameError('Name a creature type to amass');
    const n = int(a.n, 'amass amount', 1, 99);
    if (game.objects.size + 1 > LIMITS.objects) throw new GameError('There are too many objects in this game already');
    const said = runEffect(game, { amass: { type: kind, n } }, { controller: p.id, source: null, name: 'Amass' });
    game.emit('byHand', { uid: null, kind: 'amass', text: `${p.name}, by hand: ${said || `amass ${kind}s ${n}`}.` }, { by: p.id });
  },

  // Carry out by hand one thing an unscripted card says (cards/hand-actions.js): { uid, i, kind, n?,
  // pid?, targets? }. `i` picks the action in the card's list, `kind` must match it (the list is
  // read again here, so a client can only ask for what the card's text says). An amount the text
  // can't give ("amass Goblins X, where X is that creature's power") comes in `n`.
  byHand(game, p, a) {
    const o = objectOf(game, a.uid);
    const card = game.card(o.card);
    const act = card && Number.isInteger(a.i) ? handActions(card, scriptInfo(card))[a.i] : null;
    // "Return ~ from your graveyard to the battlefield" is used from the graveyard, the rest in play
    const fromYard = act?.kind === 'fromGraveyard' && act.self;
    if (fromYard ? o.zone !== 'graveyard' : !['battlefield', 'stack', 'command'].includes(o.zone)) throw new GameError(fromYard ? 'That card is not in your graveyard' : 'Use that card from the battlefield or the stack');
    if ((fromYard ? o.owner : o.controller ?? o.owner) !== p.id) throw new GameError('That is not your card');
    if (o.faceDown) throw new GameError('Turn it face up first');
    if (!act || act.kind !== a.kind) throw new GameError('That card does not say to do that');
    const n = 'n' in act ? act.n ?? int(a.n, 'amount', 0, 99) : null;
    // whom a draw, mill, discard or sacrifice is for: you, each opponent, everyone, or a chosen player
    const whoOf = (w) => (w === 'you' ? [p.id] : w === 'opponents' ? game.players.filter((x) => !x.lost && x.id !== p.id).map((x) => x.id)
      : w === 'all' ? game.players.filter((x) => !x.lost).map((x) => x.id) : [livingPlayer(game, a.pid).id]);
    const ctx = { controller: p.id, source: o.uid, name: card.name };
    const players = (list) => list.map((id) => livingPlayer(game, id).id);
    const picked = () => {
      if (!Array.isArray(a.targets) || a.targets.length !== 1) throw new GameError('Choose one target');
      return a.targets[0];
    };
    const onField = (uid, what) => {
      const t = game.objects.get(uid);
      if (!t || t.zone !== 'battlefield') throw new GameError(`Choose ${what} on the battlefield`);
      return t;
    };
    let said;
    switch (act.kind) {
      case 'amass': {
        const pid = act.who === 'choose' && a.pid != null ? livingPlayer(game, a.pid).id : p.id;
        said = n ? runEffect(game, { amass: { type: act.type, n } }, { ...ctx, controller: pid }) : null;
        break;
      }
      case 'token': {
        if (!n) break;
        if (game.objects.size + n > LIMITS.objects) throw new GameError('There are too many objects in this game already');
        said = runEffect(game, { createToken: { ...act.spec, n } }, ctx);
        break;
      }
      case 'counters': {
        let to = act.on;
        let targets = [];
        if (act.on === 'self') { onField(o.uid, 'it'); }
        else if (act.on === 'pick') { targets = [onField(picked(), 'a permanent').uid]; to = 'target'; }
        said = n ? runEffect(game, { addCounter: { n, kind: act.counter }, to }, { ...ctx, targets }) : null;
        break;
      }
      case 'life': {
        const who = act.who === 'you' ? [p.id] : act.who === 'opponents' ? game.players.filter((x) => !x.lost && x.id !== p.id).map((x) => x.id)
          : act.who === 'all' ? game.players.filter((x) => !x.lost).map((x) => x.id) : players([picked()]);
        if (!n) break;
        said = act.gain ? who.map((pid) => runEffect(game, { gainLife: n }, { ...ctx, controller: pid })).filter(Boolean).join(', ')
          : runEffect(game, { loseLife: n, to: 'target' }, { ...ctx, targets: who });
        break;
      }
      case 'damage': {
        let to = act.to;
        let targets = [];
        if (act.to.startsWith('pick')) {
          const t = picked();
          if (game.playerById(t)) { if (act.to === 'pickCreature') throw new GameError('Choose a creature'); targets = players([t]); }
          else {
            if (act.to === 'pickPlayer') throw new GameError('Choose a player');
            const c = characteristics(game, onField(t, 'a creature or planeswalker'));
            if (!c.creature && !/\bPlaneswalker\b/.test(c.type)) throw new GameError('Choose a creature or planeswalker');
            targets = [t];
          }
          to = 'target';
        } else if (act.to === 'opponents') to = 'eachOpponent';
        else if (act.to === 'all') to = 'eachPlayer';
        said = n ? runEffect(game, { damage: n, to }, { ...ctx, targets }) : null;
        break;
      }
      case 'monarch': said = runEffect(game, { monarch: true }, ctx); break;
      case 'ring': { // the Ring tempts you: a.targets[0] is the Ring-bearer (none if you control no creature)
        const t = Array.isArray(a.targets) ? a.targets[0] : undefined;
        const bearer = t != null ? game.objects.get(t) : null;
        if (t != null && (!bearer || bearer.zone !== 'battlefield' || bearer.controller !== p.id || !isCreature(game, bearer))) throw new GameError('Choose a creature you control as your Ring-bearer');
        if (t == null && game.zones.battlefield.some((u) => { const x = game.objects.get(u); return x.controller === p.id && isCreature(game, x); })) throw new GameError('Choose a creature you control as your Ring-bearer');
        said = runEffect(game, { ringTempts: true }, { ...ctx, answer: t });
        break;
      }
      // A land or artifact that becomes a creature (until end of turn, or for good), and earthbend
      case 'animate': {
        let to = act.on;
        let targets = [];
        if (act.on === 'self') onField(o.uid, 'it');
        else if (act.on === 'pick') {
          const t = onField(picked(), act.what);
          if (!matches(game, act.filter, t, { controller: p.id, source: o.uid })) throw new GameError(`Choose ${act.what}`);
          targets = [t.uid];
          to = 'target';
        }
        const spec = { pt: act.pt.map((v) => (v === 'X' ? n ?? 0 : v)), ...(act.types && { types: act.types }), ...(act.colors && { colors: act.colors }), ...(act.keywords && { keywords: act.keywords }), ...(act.artifact && { artifact: true }), ...(act.lasting && { lasting: true }) };
        said = runEffect(game, { animate: spec, to }, { ...ctx, targets });
        break;
      }
      case 'earthbend': {
        const t = onField(picked(), 'a land you control');
        if (!matches(game, 'land.you', t, { controller: p.id, source: o.uid })) throw new GameError('Choose a land you control');
        said = runEffect(game, { earthbend: n ?? 0, to: 'target' }, { ...ctx, targets: [t.uid] });
        break;
      }
      // "Roll a d20" / "roll two d8": the dice are rolled and the card's results row is named
      case 'roll': {
        SOCIAL.roll(game, p, { sides: act.sides, n: act.dice, uid: o.uid, die: true, add: act.add ? int(a.add ?? 0, 'amount to add', -99, 99) : 0 });
        return; // the roll's own log line names the card and the result row
      }
      // Thoughtseize by hand: the hand is shown (to the table, or to you alone for a look), then you
      // pick what fits with the table's usual choice prompt; the rest of the hand shows greyed
      // A library search by hand: your library's cards that fit, in the table's choice prompt
      case 'search': {
        const options = searchOptions(game, p.id, act.spec);
        const n = act.spec.n || 1;
        if (!options.length) { shuffleLibrary(game, p.id); said = `${p.name} searched their library for ${searchWords(act.spec)} and found none`; break; }
        ask(game, { pid: searcherOf(game, p.id), kind: 'byHand', prompt: `${card.name}: search ${searcherOf(game, p.id) === p.id ? 'your' : `${p.name}'s`} library for ${searchWords(act.spec)}`, options, min: 0, max: Math.min(n, options.length), resume: { act: 'search', owner: p.id, spec: act.spec, source: card.name } });
        said = `${p.name} searches their library`;
        break;
      }
      case 'handPick': {
        const out = [];
        for (const pid of whoOf(act.who)) {
          const t = livingPlayer(game, pid);
          const hand = zoneList(game, 'hand', pid);
          if (!act.look) for (const x of game.players) if (x.id !== pid && x.id !== p.id && !x.lost && hand.length) x.peek = { uids: [...hand], from: 'hand', of: pid, reason: card.name };
          const names = hand.map((u) => game.cardName(game.objects.get(u)));
          game.emit(act.look ? 'peek' : 'revealHand', { pid: act.look ? p.id : pid, of: pid, from: 'hand', ...(!act.look && { cards: hand.map((u) => game.objects.get(u).card) }),
            text: act.look ? `${p.name} looks at ${t.name}'s hand (${card.name}).` : hand.length ? `${t.name} revealed their hand (${card.name}): ${names.join(', ')}.` : `${t.name} revealed an empty hand (${card.name}).` }, { by: p.id, manual: true });
          const ok = hand.filter((u) => handCardFits(game, game.objects.get(u), act.cards));
          const max = Math.min(act.max, ok.length);
          const words = handCardWords(act.cards);
          if (!max) { out.push(`${t.name} has no ${words}`); continue; }
          const min = Math.min(act.min, max);
          ask(game, { pid: p.id, kind: 'byHand', prompt: `${card.name}: choose ${max === 1 ? `a ${words}` : `${min < max ? `up to ${max}` : max} ${words}s`} from ${t.name}'s hand to ${act.then}`,
            options: hand.map((u) => { const c = game.objects.get(u); return { value: u, label: game.cardName(c), card: c.card, ...(!ok.includes(u) && { disabled: true }) }; }),
            min, max, resume: { act: 'handPick', of: pid, cards: act.cards, then: act.then, source: card.name } });
          out.push(`${p.name} chooses from ${t.name}'s hand`);
        }
        said = out.join(', ');
        break;
      }
      // Removal, tapping, pumps and goad act on the card itself, every permanent a filter matches
      // ("creatures you control"), or one clicked permanent the card's words allow.
      case 'destroy': case 'exile': case 'bounce': case 'tap': case 'untap': case 'pump': case 'goad': case 'regenerate': case 'double': {
        let to = act.on;
        let targets = [];
        if (act.on === 'self') onField(o.uid, 'it');
        else if (act.on === 'pick') {
          const t = onField(picked(), act.what);
          if (!matches(game, act.filter, t, { controller: p.id, source: o.uid })) throw new GameError(`Choose ${act.what}`);
          targets = [t.uid];
          to = 'target';
        }
        const c = { ...ctx, targets };
        if (act.kind === 'destroy') said = runEffect(game, { destroy: true, to }, c);
        else if (act.kind === 'exile') said = runEffect(game, { exile: true, to }, c);
        else if (act.kind === 'bounce') said = runEffect(game, { toHand: true, to }, c);
        else if (act.kind === 'tap' || act.kind === 'untap') said = runEffect(game, { tap: act.kind === 'tap', to }, c);
        else if (act.kind === 'pump') {
          const v = (x) => (x === 'X' ? n : x === '-X' ? -n : x);
          said = [act.pt && runEffect(game, { pump: act.pt.map(v), to }, c), ...act.keywords.map((k) => runEffect(game, { grantKeyword: k, to }, c))].filter(Boolean).join(', ');
        } else if (act.kind === 'regenerate') said = runEffect(game, { regenerate: true, to }, c);
        else if (act.kind === 'double') said = act.what2 === 'counters' ? runEffect(game, { doubleCounters: true, ...(act.counter && { kind: act.counter }), to }, c) : runEffect(game, { doublePT: { ...(act.toughness && { toughness: true }) }, to }, c);
        else said = runEffect(game, { goad: true, to }, c);
        break;
      }
      // Token copies of ~, what it's attached to, or a clicked permanent; tapped and attacking (the
      // player the source or the copied creature attacks), not legendary, with haste
      case 'copy': {
        let src;
        if (act.on === 'self') src = onField(o.uid, '~');
        else if (act.on === 'attached') { src = o.attachedTo && game.objects.get(o.attachedTo); if (!src || src.zone !== 'battlefield') throw new GameError(`${card.name} isn't attached to anything`); }
        else {
          src = onField(picked(), act.what);
          if (!matches(game, act.filter, src, { controller: p.id, source: o.uid })) throw new GameError(`Choose ${act.what}`);
        }
        const count = act.n ?? n ?? 0;
        if (!count) break;
        const before = new Set(game.zones.battlefield);
        said = runEffect(game, { copyToken: count, to: 'target', ...(act.notLegendary && { notLegendary: true }) }, { ...ctx, targets: [src.uid] });
        const made = game.zones.battlefield.filter((u) => !before.has(u)).map((u) => game.objects.get(u));
        const foe = (x) => x?.attacking && (game.playerById(x.attacking) || game.objects.get(x.attacking)) ? x.attacking : null;
        const at = foe(o) || foe(src) || (game.combat ? game.players.find((x) => x.id !== p.id && !x.lost)?.id : null);
        for (const t of made) {
          if (act.attacking) { t.tapped = true; if (at) t.attacking = at; }
          if (act.attacking && at && game.combat?.declared && game.playerById(at) && !game.combat.defenders.includes(at)) game.combat.defenders.push(at);
          if (act.haste) t.temp.keywords = [...(t.temp.keywords || []), 'haste'];
        }
        if (said && (act.attacking || act.haste)) said += ` (${[act.attacking && (at ? `tapped and attacking ${game.playerById(at) ? game.playerName(at) : game.cardName(game.objects.get(at))}` : 'tapped'), act.haste && 'haste'].filter(Boolean).join(', ')})`;
        break;
      }
      // Gain control: one clicked permanent, everything a filter matches, or all of one player's
      // ("all creatures target opponent controls"); until end of turn, while you control ~, or for good
      case 'control': {
        let to = act.on;
        let targets = [];
        if (act.until === 'source' && !(o.zone === 'battlefield' && o.controller === p.id)) throw new GameError(`${card.name} must be on the battlefield under your control`);
        if (act.on === 'pick') {
          const t = onField(picked(), act.what);
          if (!matches(game, act.filter, t, { controller: p.id, source: o.uid })) throw new GameError(`Choose ${act.what}`);
          if (t.controller === p.id) throw new GameError('You already control it');
          targets = [t.uid];
          to = 'target';
        } else if (act.on === 'player') {
          const t = livingPlayer(game, a.pid);
          if (t.id === p.id) throw new GameError('Choose another player');
          targets = game.zones.battlefield.filter((u) => { const x = game.objects.get(u); return x.controller === t.id && matches(game, act.filter, x, { controller: p.id, source: o.uid }); });
          to = 'target';
        }
        const c = { ...ctx, targets };
        if (to !== 'target') targets.push(...game.zones.battlefield.filter((u) => { const x = game.objects.get(u); return x.controller !== p.id && matches(game, to.slice(4), x, { controller: p.id, source: o.uid }); }));
        const v = act.until === 'eot' ? 'eot' : act.until === 'source' ? 'source' : true;
        said = runEffect(game, { gainControl: v, to: 'target' }, c);
        if (act.untap) runEffect(game, { tap: false, to: 'target' }, c);
        if (act.haste) runEffect(game, { grantKeyword: 'haste', to: 'target' }, c);
        if (said && (act.untap || act.haste)) said += ` (${[act.untap && 'untapped', act.haste && 'haste'].filter(Boolean).join(', ')})`;
        if (!said) said = 'nothing to gain control of';
        break;
      }
      // Draw or mill X (the amount asked), scry or surveil X (the usual look at the top cards)
      case 'draw': case 'mill': {
        if (!n) break;
        const pids = whoOf(act.who);
        for (const pid of pids) SANDBOX[act.kind](game, p, { n, pid });
        said = `${pids.map((pid) => game.playerName(pid)).join(', ')} ${act.kind === 'draw' ? 'drew' : 'milled'} ${n}`;
        break;
      }
      case 'scry': case 'surveil': {
        if (!n) break;
        SANDBOX.peek(game, p, { n, reason: act.kind });
        said = `${act.kind} ${n}`;
        break;
      }
      // Discard: your own picks (`cards`), a random one, or a note asking the other player to choose
      case 'discard': {
        const out = [];
        for (const pid of whoOf(act.who)) {
          const hand = zoneList(game, 'hand', pid);
          const k = act.n === 'hand' ? hand.length : Math.min(n ?? 0, hand.length);
          let picks;
          if (act.n === 'hand') picks = [...hand];
          else if (act.random) { const left = [...hand]; picks = []; while (picks.length < k) picks.push(left.splice(Math.floor(rand() * left.length), 1)[0]); }
          else if (pid === p.id) {
            picks = Array.isArray(a.cards) ? [...new Set(a.cards.map(String))] : [];
            if (picks.length !== k || picks.some((u) => !hand.includes(u))) throw new GameError(`Choose ${k === 1 ? 'a card' : `${k} cards`} from your hand`);
          } else {
            // another player chooses from their own hand: a prompt only they see the cards of
            if (k) ask(game, { pid, kind: 'byHand', prompt: `${card.name}: discard ${k === 1 ? 'a card' : `${k} cards`}`, options: hand.map((u) => ({ value: u, label: game.cardName(game.objects.get(u)), card: game.objects.get(u).card })), min: k, max: k, resume: { act: 'discard', source: card.name } });
            out.push(k ? `${game.playerName(pid)} chooses ${k === 1 ? 'a card' : `${k} cards`} to discard` : `${game.playerName(pid)} has no cards to discard`);
            continue;
          }
          const names = picks.map((u) => game.cardName(game.objects.get(u)));
          for (const u of picks) moveObject(game, game.objects.get(u), 'graveyard', { by: pid, quiet: true });
          if (picks.length) (game.trig ||= []).push({ type: 'discards', pid, n: picks.length });
          out.push(`${game.playerName(pid)} discarded ${names.join(', ') || 'nothing'}`);
        }
        said = out.join(', ');
        break;
      }
      case 'sacrifice': {
        if (act.on === 'self') { said = runEffect(game, { sacrifice: true }, { ...ctx, source: onField(o.uid, 'it').uid }); break; }
        if (act.on === 'ask') {
          // each of them picks from what they control (all of it goes when they have no more than asked)
          const out = [];
          for (const pid of whoOf(act.who)) {
            const opts = game.zones.battlefield.filter((u) => { const t = game.objects.get(u); return t.controller === pid && matches(game, act.filter, t, { controller: pid, source: o.uid }); });
            const k = Math.min(act.n, opts.length);
            if (!k) { out.push(`${game.playerName(pid)} has nothing to sacrifice`); continue; }
            if (opts.length <= k) {
              const names = opts.map((u) => game.cardName(game.objects.get(u)));
              for (const u of opts) moveObject(game, game.objects.get(u), 'graveyard', { by: pid, quiet: true });
              out.push(`${game.playerName(pid)} sacrificed ${names.join(', ')}`);
              continue;
            }
            ask(game, { pid, kind: 'byHand', prompt: `${card.name}: sacrifice ${k === 1 ? act.what : `${k} of them (${act.what})`}`, options: opts.map((u) => ({ value: u, label: game.cardName(game.objects.get(u)), card: game.objects.get(u).card })), min: k, max: k, resume: { act: 'sacrifice', source: card.name } });
            out.push(`${game.playerName(pid)} chooses what to sacrifice`);
          }
          said = out.join(', ');
          break;
        }
        const list = Array.isArray(a.targets) ? [...new Set(a.targets.map(String))] : [];
        if (list.length !== act.n) throw new GameError(`Choose ${act.n === 1 ? act.what : `${act.n} of them`}`);
        const objs = list.map((u) => onField(u, act.what));
        if (objs.some((t) => t.controller !== p.id || !matches(game, act.filter, t, { controller: p.id, source: o.uid }))) throw new GameError(`Choose ${act.what} you control`);
        for (const t of objs) moveObject(game, t, 'graveyard', { by: p.id, quiet: true });
        said = `sacrificed ${objs.map((t) => game.cardName(t)).join(', ')}`;
        break;
      }
      // Digging: the top cards in the table's choice prompt (private), then the usual dig
      // Venture into the dungeon: the dungeon or next room is asked (dungeons.js), then the room triggers
      case 'venture': {
        const r = venture(game, p.id, null, card.name);
        if (r?.wait) { ask(game, { ...r.wait, kind: 'byHand', resume: { act: 'venture', source: card.name } }); said = `${p.name} chooses where to venture`; } else said = r;
        break;
      }
      case 'initiative': takeInitiativeNow(game, p.id, card.name); said = `${p.name} takes the initiative`; break;
      // "… becomes a copy of …" (Mirage Mirror, Cytoshape, Sakashima's Will, Mimeoplasm): what changes (~,
      // what ~ is attached to, a clicked permanent, or every match) becomes a copy of a clicked permanent or
      // of a card in a graveyard or exile, until end of turn, until your next turn, or for good
      case 'becomeCopy': {
        const ts = Array.isArray(a.targets) ? a.targets : [];
        if (ts.length !== (act.on === 'pick' ? 2 : 1)) throw new GameError(act.on === 'pick' ? 'Choose what becomes a copy, then what it copies' : 'Choose what to copy');
        const src = game.objects.get(ts[ts.length - 1]);
        if (act.from === 'card') {
          if (!src || !['graveyard', 'exile'].includes(src.zone) || src.faceDown || !src.card) throw new GameError('Choose a card in a graveyard or exile');
        } else if (!src || src.zone !== 'battlefield' || !matches(game, act.filter, src, { controller: p.id, source: o.uid })) throw new GameError(`Choose ${act.what} on the battlefield`);
        let subjects;
        if (act.on === 'self') subjects = [onField(o.uid, '~')];
        else if (act.on === 'attached') { const t = o.attachedTo && game.objects.get(o.attachedTo); if (!t || t.zone !== 'battlefield') throw new GameError(`${card.name} isn't attached to anything`); subjects = [t]; }
        else if (act.on === 'pick') {
          const t = onField(ts[0], act.subjectWhat);
          if (!matches(game, act.subjectFilter, t, { controller: p.id, source: o.uid })) throw new GameError(`Choose ${act.subjectWhat}`);
          subjects = [t];
        } else {
          const filter = String(act.on).replace(/^all:/, '');
          subjects = game.zones.battlefield.map((u) => game.objects.get(u)).filter((x) => x.uid !== src.uid && matches(game, filter, x, { controller: p.id, source: o.uid }));
        }
        subjects = subjects.filter((x) => x.uid !== src.uid);
        if (!subjects.length) throw new GameError('Nothing becomes a copy');
        const spec = { until: act.until || null, ...(act.pt && { pt: act.pt }), ...(act.keywords && { keywords: act.keywords }), ...(act.notLegendary && { notLegendary: true }) };
        said = subjects.map((x) => becomeCopy(game, x, src, spec, p.id)).join(', ');
        break;
      }
      // Monstrosity N (once): +1/+1 counters on ~, and it becomes monstrous
      case 'monstrosity': {
        onField(o.uid, 'it');
        said = runEffect(game, { monstrosity: n }, ctx);
        break;
      }
      // A fight (each deals damage equal to its power to the other) or a bite (one way): ~, what it's
      // attached to, or a creature you click, and then the creature you click to fight
      case 'fight': {
        const picks = Array.isArray(a.targets) ? a.targets : [];
        const firstUid = act.first === 'self' ? o.uid : act.first === 'attached' ? o.attachedTo : picks[0];
        const secondUid = act.first === 'pick' ? picks[1] : picks[0];
        const one = onField(firstUid, act.firstWhat || 'a creature');
        const two = onField(secondUid, act.what);
        if (one.uid === two.uid) throw new GameError('Choose two different creatures');
        if (act.firstFilter && !matches(game, act.firstFilter, one, { controller: p.id, source: o.uid })) throw new GameError(`Choose ${act.firstWhat}`);
        if (!matches(game, act.filter, two, { controller: p.id, source: o.uid })) throw new GameError(`Choose ${act.what}`);
        said = runEffect(game, { [act.bite ? 'bite' : 'fight']: 'targets' }, { ...ctx, targets: [one.uid, two.uid] });
        break;
      }
      // Counter a spell (or ability) you click on the stack; "unless its controller pays {3}" asks them
      case 'counterSpell': {
        const t = game.objects.get(picked());
        if (!t || t.zone !== 'stack' || t.uid === o.uid) throw new GameError('Click a spell on the stack');
        if (t.ability && !act.abilities) throw new GameError('Click a spell, not an ability');
        if (!t.ability) {
          const c = game.card(t.card);
          const line = String(c?.faces?.[t.face || 0]?.type || c?.type || '').toLowerCase();
          const has = (w) => new RegExp(`\\b${w}\\b`).test(line);
          const k = act.kinds || {};
          if ((k.any?.length && !k.any.some(has)) || k.all?.some((w) => !has(w)) || k.non?.some(has)) throw new GameError(`${card.name} counters ${act.label.replace(/^Counter (an? )?/, '').replace(/ (unless|\().*$|…$/, '')}s only`);
        }
        const c = { ...ctx, targets: [t.uid] };
        if (act.unless) {
          const r = EFFECTS.counterUnless(game, c, act.unless);
          if (r?.wait) {
            const w = r.wait;
            ask(game, { pid: w.pid, kind: 'byHand', private: false, prompt: w.prompt, options: w.options, min: 1, max: 1, resume: { act: 'counterUnless', uid: t.uid, cost: act.unless, exile: !!act.exile, caster: p.id, from: o.uid, source: card.name } });
            said = `${game.playerName(w.pid)} is asked to pay ${act.unless}`;
            break;
          }
          said = r;
        } else said = EFFECTS.counter(game, c);
        if (act.exile) exileCountered(game, t);
        break;
      }
      // "You may put a land card from your hand onto the battlefield (tapped)": you pick it (not your land for the turn)
      case 'landFromHand': {
        const lands = zoneList(game, 'hand', p.id).filter((u) => isLandType(game.card(game.objects.get(u).card)?.type || ''));
        if (!lands.length) { said = 'they have no land card in hand'; break; }
        ask(game, { pid: p.id, kind: 'byHand', private: true, prompt: `${card.name}: put ${act.max > 1 ? 'up to two land cards' : 'a land card'} from your hand onto the battlefield${act.tapped ? ' tapped' : ''}?`, options: lands.map((u) => ({ value: u, label: game.cardName(game.objects.get(u)), card: game.objects.get(u).card })), min: 0, max: Math.min(act.max || 1, lands.length), resume: { act: 'landFromHand', tapped: !!act.tapped, source: card.name } });
        said = `${p.name} chooses a land card from their hand`;
        break;
      }
      case 'dig': {
        const count = act.n ?? n ?? 0;
        if (!count) break;
        const spec = { ...act.spec, n: count };
        const top = zoneList(game, 'library', p.id).slice(0, count);
        if (!top.length) { said = 'their library is empty'; break; }
        const r = runEffect(game, { dig: spec }, { ...ctx, ...(spec.all && { answer: [] }) });
        if (spec.all) { said = r; break; }
        const fits = (u) => { const line = game.card(game.objects.get(u).card)?.type || ''; return !spec.kinds?.length || spec.kinds.some((ws) => ws.every((w) => (w === 'Permanent' ? !/\b(Instant|Sorcery)\b/.test(line) : w[0] === '!' ? !new RegExp(`\\b${w.slice(1)}\\b`, 'i').test(line) : new RegExp(`\\b${w}\\b`, 'i').test(line)))); };
        const options = top.map((u) => { const c = game.objects.get(u); return { value: u, label: game.cardName(c), card: c.card, ...(!fits(u) && { disabled: true }) }; });
        const ok = options.filter((x) => !x.disabled).length;
        const most = Math.min(spec.max || 1, ok);
        ask(game, { pid: p.id, kind: 'byHand', private: true, prompt: `${card.name}: ${act.label.replace(/^Look at the top \S+ cards: /, `the top ${top.length} cards. Put `).replace(/…$/, '')}`, options, min: spec.must && ok ? 1 : 0, max: most, resume: { act: 'dig', spec, source: card.name } });
        said = `${p.name} looks at the top ${top.length} cards of their library`;
        break;
      }
      case 'graveyard': {
        const options = graveyardOptions(game, p.id, act.cards, act.whose);
        if (!options.length) { said = `found no ${act.label.replace(/^(Return|Put) (all |any number of |up to \w+ |an? )?/, '').replace(/ from .*/, '')} in ${act.whose === 'you' ? 'their graveyard' : 'any graveyard'}`; break; }
        if (act.all) { said = graveyardPut(game, p.id, { ...act, n: 999 }, options.map((x) => x.value)); break; }
        ask(game, { pid: p.id, kind: 'byHand', prompt: `${card.name}: ${act.label.replace(/…$/, '').replace(/^\w/, (x) => x.toLowerCase())}`, options, min: 0, max: Math.min(act.n || 1, options.length), resume: { act: 'graveyard', spec: { cards: act.cards, whose: act.whose, n: act.n, to: act.to, tapped: act.tapped }, source: card.name } });
        said = `${p.name} chooses from ${act.whose === 'you' ? 'their graveyard' : 'the graveyards'}`;
        break;
      }
      case 'fromGraveyard': {
        let t = o;
        if (!act.self) {
          t = game.objects.get(picked());
          if (!t || t.zone !== 'graveyard' || !matches(game, act.filter, t, { controller: p.id, source: o.uid })) throw new GameError(`Choose ${act.what} in ${/yourGraveyard/.test(act.filter) ? 'your' : 'a'} graveyard`);
        }
        const name = game.cardName(t);
        const { obj } = moveObject(game, t, act.to, { by: p.id, quiet: true, ...(act.to === 'battlefield' && { controller: p.id }) });
        if (obj && act.tapped) obj.tapped = true;
        said = `returned ${name} to ${act.to === 'hand' ? `${game.playerName(t.owner)}'s hand` : `the battlefield${act.tapped ? ' tapped' : ''}`}`;
        break;
      }
      // "N damage divided as you choose": `split` is [{ t, n }], one at least each, adding up to N
      case 'divided': {
        const split = Array.isArray(a.split) ? a.split : [];
        if (!split.length || split.length > 20) throw new GameError('Choose the targets');
        const parts = split.map((x) => ({ t: String(x?.t), n: int(x?.n, 'damage', 1, 99) }));
        if (new Set(parts.map((x) => x.t)).size !== parts.length) throw new GameError('Choose each target once');
        if (parts.reduce((k, x) => k + x.n, 0) !== n) throw new GameError(`Divide exactly ${n} damage`);
        for (const x of parts) {
          if (game.playerById(x.t)) { if (act.creatures) throw new GameError('Choose creatures or planeswalkers'); livingPlayer(game, x.t); continue; }
          const c = characteristics(game, onField(x.t, 'a creature or planeswalker'));
          if (!c.creature && !/\bPlaneswalker\b/.test(c.type)) throw new GameError('Choose creatures or planeswalkers');
        }
        said = parts.map((x) => runEffect(game, { damage: x.n, to: 'target' }, { ...ctx, targets: [x.t] })).filter(Boolean).join(', ');
        break;
      }
      case 'proliferate': {
        if (!Array.isArray(a.targets) || a.targets.length > 200) throw new GameError('Choose what to proliferate');
        said = runEffect(game, { proliferate: 1 }, { ...ctx, answer: a.targets.map(String) });
        break;
      }
      default: throw new GameError('That card does not say to do that');
    }
    game.emit('byHand', { uid: o.uid, kind: act.kind, text: `${p.name}, by hand for ${card.name}: ${said || `${act.label.replace(/…$/, '')} (nothing happened)`}.` }, { by: p.id });
  },

  // Draw, mill and shuffle act on your own library, or on another living player's (`pid`): "target
  // player draws / mills". Drawn identities still go only to the drawer.
  draw(game, p, a) {
    const t = a.pid == null ? p : livingPlayer(game, a.pid);
    const n = int(a.n ?? 1, 'number of cards', 1, 99);
    drawCards(game, t.id, n, { by: p.id });
  },

  mill(game, p, a) {
    const t = a.pid == null ? p : livingPlayer(game, a.pid);
    const n = int(a.n ?? 1, 'number of cards', 1, 100);
    const lib = zoneList(game, 'library', t.id);
    const milled = [];
    for (let i = 0; i < n && lib.length; i++) milled.push(moveObject(game, game.objects.get(lib[0]), 'graveyard', { by: p.id, quiet: true }).obj);
    const what = milled.map((o) => game.cardName(o)).join(', ') || 'nothing';
    const text = t.id === p.id ? `${p.name} milled ${what}.` : `${p.name} made ${t.name} mill ${what}.`;
    game.emit('mill', { pid: t.id, n: milled.length, uids: milled.map((o) => o.uid), cards: milled.map((o) => o.card), text }, { by: p.id });
  },

  shuffle(game, p, a = {}) {
    const t = a.pid == null ? p : livingPlayer(game, a.pid);
    shuffleLibrary(game, t.id);
    // every card in it has a fresh uid now: any open look at this library is over
    for (const x of game.players) if (x.peek?.from === 'library' && (x.peek.of ?? x.id) === t.id) x.peek = null;
    game.emit('shuffle', { pid: t.id, text: t.id === p.id ? `${p.name} shuffled their library.` : `${p.name} shuffled ${t.name}'s library.` }, { by: p.id });
  },

  // A private look: the top N of a library (yours, or another player's with zone 'library' and `of`)
  // or another player's hand (`of` without a zone). `reason` names it in the log: scry, surveil, look, search.
  peek(game, p, a) {
    const reason = clean(a.reason, 30) || null;
    if (a.zone != null && a.zone !== 'library' && a.zone !== 'hand') throw new GameError('You can look at a library or a hand');
    if (a.zone === 'hand' && (a.of == null || a.of === p.id)) throw new GameError('Your own hand is already in front of you');
    if (a.of != null && a.of !== p.id && a.zone !== 'library') {
      const t = livingPlayer(game, a.of);
      p.peek = { uids: [...zoneList(game, 'hand', t.id)], from: 'hand', of: t.id, reason };
      return game.emit('peek', { pid: p.id, of: t.id, from: 'hand', text: `${p.name} looks at ${t.name}'s hand${reason ? ` (${reason})` : ''}.` }, { by: p.id });
    }
    const t = a.of == null ? p : livingPlayer(game, a.of);
    // 'Search library' asks for more than any library holds (999): it means the whole library.
    const n = int(a.n ?? 1, 'number of cards', 1, 999);
    const lib = zoneList(game, 'library', t.id);
    p.peek = { uids: lib.slice(0, n), from: 'library', of: t.id, reason };
    const k = p.peek.uids.length;
    const whose = t.id === p.id ? 'their' : `${t.name}'s`;
    const verb = { scry: 'scries', surveil: 'surveils' }[reason];
    const text = verb && t.id === p.id ? `${p.name} ${verb} ${k}.`
      : reason === 'search' ? `${p.name} searches ${whose} library.`
        : `${p.name} looks at the top ${plural(k, 'card')} of ${whose} library${reason && reason !== 'look' ? ` (${reason})` : ''}.`;
    game.emit('peek', { pid: p.id, of: t.id, from: 'library', n: k, text }, { by: p.id });
  },

  // Finish a look: the listed cards go on top (first listed = top), on the bottom, or elsewhere.
  // Closing a look at a hand (or a look that already ended, e.g. after a shuffle) sends empty lists:
  // that is fine and changes nothing.
  peekDone(game, p, a) {
    const peek = p.peek;
    const lists = { top: a.top, bottom: a.bottom, graveyard: a.graveyard, hand: a.hand, exile: a.exile };
    const listed = Object.values(lists).some((l) => Array.isArray(l) && l.length);
    if (!peek) {
      if (listed) throw new GameError('You are not looking at anything');
      return;
    }
    const used = (ks) => ks.some((k) => Array.isArray(lists[k]) && lists[k].length);
    if (peek.resume && peek.reason === 'surveil' && used(['bottom', 'hand', 'exile'])) throw new GameError('Surveil puts cards on top of your library or into your graveyard');
    if (peek.resume && peek.reason === 'arrange' && used(['bottom', 'graveyard', 'hand', 'exile'])) throw new GameError('Those cards go back on top, in any order');
    if (peek.resume && peek.reason !== 'surveil' && used(['graveyard', 'hand', 'exile'])) throw new GameError('Scry puts cards on the top or the bottom of your library');
    if (peek.from !== 'library') {
      p.peek = null;
      return game.emit('peekDone', { pid: p.id, text: `${p.name} is done looking.` }, { by: p.id });
    }
    p.peek = null;
    const lib = zoneList(game, 'library', peek.of ?? p.id); // the library looked at (graveyard / hand / exile: its owner's)
    const seen = new Set();
    for (const [k, l] of Object.entries(lists)) {
      if (l == null) { lists[k] = []; continue; }
      if (!Array.isArray(l) || l.length > LIMITS.peekLists) { p.peek = peek; throw new GameError('Bad card list'); }
      for (const uid of l) {
        if (!peek.uids.includes(uid) || !lib.includes(uid) || seen.has(uid)) { p.peek = peek; throw new GameError('Those are not the cards you looked at'); }
        seen.add(uid);
      }
    }
    for (const uid of seen) lib.splice(lib.indexOf(uid), 1);
    lib.unshift(...lists.top);
    lib.push(...lists.bottom);
    const moved = [];
    for (const zone of ['graveyard', 'hand', 'exile']) {
      for (const uid of lists[zone]) {
        lib.unshift(uid); // back on top for a moment so moveObject finds it in the library
        moved.push(moveObject(game, game.objects.get(uid), zone, { by: p.id }));
      }
    }
    const parts = [lists.top.length && `${lists.top.length} on top`, lists.bottom.length && `${lists.bottom.length} on the bottom`, lists.graveyard.length && `${lists.graveyard.length} into the graveyard`].filter(Boolean);
    const whose = (peek.of ?? p.id) === p.id ? '' : ` at ${game.playerName(peek.of)}'s library`;
    game.emit('peekDone', { pid: p.id, of: peek.of ?? p.id, top: lists.top.length, bottom: lists.bottom.length, text: `${p.name} is done looking${whose}${parts.length ? `: ${parts.join(', ')}` : ''}.` }, { by: p.id });
    // "You may shuffle" (Ponder): before the spell goes on to draw
    if (peek.mayShuffle && a.shuffle === true) shuffleLibrary(game, peek.of ?? p.id);
    // A scry from a resolving spell (Opt, Dissolve): the spell carries on now.
    const waiting = peek.resume && game.objects.get(peek.resume);
    if (waiting?.zone === 'stack' && waiting.resolving) { waiting.resolving.answer = ['done']; resolveTop(game, waiting.uid); }
  },

  // Everyone sees it for a few seconds (the client shows it from the event; later states drop it).
  reveal(game, p, a) {
    const o = objectOf(game, a.uid);
    if (o.owner !== p.id) throw new GameError('You can reveal only your own cards');
    if (!canSee(game, o, p.id)) throw new GameError('You cannot see that card');
    o.revealUntil = Date.now() + 3000;
    game.emit('reveal', { uid: o.uid, card: o.card, zone: o.zone, text: `${p.name} revealed ${game.cardName(o)}.` }, { by: p.id });
  },

  mana(game, p, a) {
    const color = String(a.color || '').toUpperCase();
    if (!COLORS.includes(color)) throw new GameError('No such mana colour');
    const delta = int(a.delta, 'mana change', -99, 99);
    p.manaPool[color] = clamp(p.manaPool[color] + delta, 0, LIMITS.mana);
    game.emit('mana', { pid: p.id, color, delta, text: `${p.name} ${delta >= 0 ? 'added' : 'spent'} {${color}}${Math.abs(delta) > 1 ? ` x${Math.abs(delta)}` : ''}.` }, { by: p.id });
  },

  pt(game, p, a) {
    const o = onBattlefield(game, p, a.uid);
    const pt = a.pt == null ? null : (Array.isArray(a.pt) && a.pt.length === 2 ? a.pt.map((x) => int(x, 'power or toughness', -99, 999)) : null);
    if (a.pt != null && !pt) throw new GameError('Power and toughness are two numbers');
    if (a.keywords != null && !Array.isArray(a.keywords)) throw new GameError('Keywords are a list');
    const keywords = Array.isArray(a.keywords) ? [...new Set(a.keywords.slice(0, 50).map((k) => clean(k, 30)).filter(Boolean))].slice(0, 10) : o.temp.keywords;
    o.temp = { ...o.temp, pt, keywords };
    const what = [pt && pt.join('/'), keywords.length && keywords.join(', ')].filter(Boolean).join(', ') || 'no changes';
    emitAbout(game, p, 'pt', { uid: o.uid, pt, keywords }, [o], (n) => `${p.name}: ${n} is ${what} until end of turn.`);
  },

  // Keywords a permanent has until end of turn, set by hand (a card's "gains flying as long as…"):
  // { uid, keywords: [...] } replaces the list; the rest of its until-end-of-turn changes stay.
  keywords(game, p, a) {
    const o = onBattlefield(game, p, a.uid);
    if (!Array.isArray(a.keywords)) throw new GameError('Keywords are a list');
    const keywords = [...new Set(a.keywords.slice(0, 50).map((k) => clean(k, 30).toLowerCase()).filter(Boolean))].slice(0, 15);
    const was = o.temp.keywords || [];
    o.temp = { ...o.temp, keywords };
    const gained = keywords.filter((k) => !was.includes(k)), lost = was.filter((k) => !keywords.includes(k));
    const what = [gained.length && `gains ${gained.join(', ')}`, lost.length && `loses ${lost.join(', ')}`].filter(Boolean).join(' and ') || 'is unchanged';
    emitAbout(game, p, 'keywords', { uid: o.uid, keywords }, [o], (n) => `${p.name}: ${n} ${what} until end of turn.`);
  },

  // Prepared (prepare cards), set by hand when the card's condition isn't scripted: { uid, on }
  prepare(game, p, a) {
    const o = onBattlefield(game, p, a.uid);
    if (o.controller !== p.id || game.card(o.card)?.layout !== 'prepare') throw new GameError('Only a prepare card you control can be prepared');
    o.prepared = !!a.on;
    emitAbout(game, p, 'prepare', { uid: o.uid, on: o.prepared }, [o], (n) => `${p.name}: ${n} ${o.prepared ? 'becomes prepared' : 'is no longer prepared'}.`);
  },

  // Combat (combat.js): attack, declareAttackers, block, declareBlockers, combatDamage.
  ...COMBAT,
  // the last blocks in: combat moves on by itself when the attacker has nothing left to do first
  declareBlockers(game, p, a) { COMBAT.declareBlockers(game, p, a); afterBlocks(game); },

  note(game, p, a) {
    const o = onBattlefield(game, p, a.uid);
    o.note = clean(a.text, 100);
    emitAbout(game, p, 'note', { uid: o.uid, note: o.note }, [o], (n) => (o.note ? `${p.name} noted on ${n}: “${o.note}”.` : `${p.name} cleared the note on ${n}.`));
  },

  nextStep(game, p, a) { stackEmpty(game); nextStep(game, p, typeof a?.to === 'string' ? a.to : null); },
  endTurn(game, p) { stackEmpty(game); endTurn(game, p); },
  discardToHand(game, p, a) { stackEmpty(game); discardToHandSize(game, p, a.uids); },

  // A player who has been gone a while (closed the tab, lost the connection) can be taken out of the
  // game by the others, so a free-for-all isn't stuck waiting for them. They can't come back to it.
  eliminate(game, p, a) {
    const t = livingPlayer(game, a.pid);
    if (t.id === p.id) throw new GameError('To leave the game yourself, concede');
    if (!isAway(t)) throw new GameError(`${t.name} is still here (a player can be removed after ${AWAY_MS / 1000} seconds away)`);
    t.lossReason = 'left';
    game.emit('eliminated', { pid: t.id, reason: 'left', text: `${p.name} removed ${t.name} from the game: they left.` }, { by: p.id });
    playerLeaves(game, t, 'left');
  },

  concede(game, p) {
    p.conceded = true;
    p.lossReason = 'concede';
    game.emit('concede', { pid: p.id, text: `${p.name} conceded.` }, { by: p.id });
    playerLeaves(game, p, 'concede');
    maybeBeginPlay(game);
  },
};

// Allowed in any phase.
export const SOCIAL = {
  chat(game, p, a) {
    const text = clean(a.text, 200);
    if (!text) throw new GameError('Say something');
    game.chat.push({ pid: p.id, text, at: Date.now() });
    if (game.chat.length > 100) game.chat.shift();
    game.emit('chat', { pid: p.id, message: text, text: `${p.name}: ${text}` }, { by: p.id });
  },
  // Roll a die (or two, keeping both) or flip a coin, for a card the engine doesn't run. `card`: the
  // card's text is read for a results table ("1—9 | …") and the row the total lands on is logged.
  roll(game, p, a) {
    const sides = int(a.sides, 'die', 2, 100);
    const n = int(a.n ?? 1, 'number of dice', 1, 4);
    const add = int(a.add ?? 0, 'amount to add', -99, 99);
    const results = Array.from({ length: n }, () => 1 + Math.floor(rand() * sides));
    const src = a.uid != null ? game.objects.get(a.uid) : null;
    const name = src && !src.faceDown && canSee(game, src, p.id) ? game.cardName(src) : null;
    const total = Math.max(...results) + add; // two dice: the higher one (the card says which to keep)
    const row = name ? resultRow(game.card(src.card)?.text, total) : null;
    const what = sides === 2 && !a.die ? 'flipped a coin' : `rolled ${n === 1 ? 'a' : NUM_WORDS[n] || n} d${sides}`;
    const shown = sides === 2 && !a.die ? (results[0] === 1 ? 'heads' : 'tails') : results.join(' and ');
    game.emit('roll', { pid: p.id, sides, results, add, text: `${p.name} ${what}${name ? ` for ${name}` : ''}: ${shown}${add ? ` ${add > 0 ? '+' : '−'} ${Math.abs(add)} = ${total}` : ''}${row ? ` (${row})` : ''}.` }, { by: p.id });
    return results;
  },
  emote(game, p, a) {
    if (typeof a.kind !== 'string' || !Object.hasOwn(EMOTES, a.kind)) throw new GameError('No such emote');
    game.emit('emote', { pid: p.id, kind: a.kind, text: `${p.name}: ${EMOTES[a.kind]}` }, { by: p.id });
  },
};

// Counters never go below zero; a kind at zero disappears.
// Kinds are capped per object (or player) and so is each count.
function bump(map, kind, delta) {
  if (!Object.hasOwn(map, kind) && delta > 0 && Object.keys(map).length >= LIMITS.counterKinds) throw new GameError('Too many kinds of counters on that');
  const n = clamp((Object.hasOwn(map, kind) ? map[kind] : 0) + delta, 0, LIMITS.counter);
  if (n) map[kind] = n; else delete map[kind];
}

const NUM_WORDS = ['', 'a', 'two', 'three', 'four'];
// "1—9 | Draw two cards." lines on a card: the one a total falls in ("20 | …", "15+ | …", "1—14 | …").
export function resultRow(text, total) {
  for (const line of String(text || '').split('\n')) {
    const m = /^(\d+)(?:\s*[—–-]\s*(\d+)|(\+))?\s*\|\s*(.+)$/.exec(line.trim());
    if (!m) continue;
    const lo = Number(m[1]), hi = m[3] ? Infinity : m[2] ? Number(m[2]) : lo;
    if (total >= lo && total <= hi) return `${m[1]}${m[2] ? `—${m[2]}` : m[3] ? '+' : ''}: ${m[4]}`;
  }
  return null;
}
