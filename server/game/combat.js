// Combat (pulled forward from M2): declaring attackers and blockers with the rules checked, then
// combat damage, always worked out by the engine and adjustable by hand until the damage step ends. Creatures with lethal damage die when it does.
//
// game.combat (null outside combat):
//   { declared, defenders: [pid], blocksDone: [pid], blockSeq,
//     damage: null | { mode: 'auto', players: { pid: n }, creatures: { uid: n }, permanents: { uid: n },
//                      lifelink: { pid: n }, cmd: { pid: { cid: n } }, deathtouch: [uid], final } }
// On objects: attacking (the defending player), attackPerm (the planeswalker or battle it attacks, if
// any: then `attacking` is that permanent's controller or protector), blocking (the attacker's uid),
// blockOrder (when it blocked: the attacker deals damage to its blockers in that order), blocked
// (stays true once blocked). `permanents` is damage to planeswalkers and battles, taken off their
// loyalty or defence counters.
import { inklings } from './effects-widen4.js';
import { palmFor, palmed } from './effects-widen5.js';
import { vigorOver, arbiterHolds } from './effects-widen6.js';
import { crawlHolds, attackersSafe, hazed } from './effects-widen7.js';
import { hostSafe } from './effects-widen8.js';
import { outOfReach } from './effects-widen9.js';
import { blocksOf, stopBlocking } from './util.js';
import { attackPips } from './effects-widen11.js';
import { blockHeld, combatUnpreventable } from './effects-widen12.js';
import { combatSure, duelistHolds } from './effects-batch-d.js';
import { damageMills, millInstead } from './effects-widen13.js';
import { followPlan, noteExcess } from './effects-loaded.js';
import { late } from './loaded-kit.js';
import { unpreventable, redirectTo, pariahOf, flyersBarred } from './effects-played.js';
import { putCounters, playerCountersAfter } from './counters.js';
import { altisaurCap, zombieMills } from './replacements.js';
import { noteDamage, forgetHurt, noteAttack } from './tally.js';
import { blockRestriction } from './abilities.js';
import { EFFECTS, monarchChanged, regenStops, playerShielded, lifeFloored, shieldLeft, useShield } from './effects.js';
import { GameError } from './errors.js';
import { staticsOf, lifeGained, cantLose, redPlus } from './statics.js';
import { parseCost, solve, manaSources, sourcesFor, applyPayment, poolFor } from './mana.js';
import { moveObject, zoneList, releaseControl } from './zones.js';
import { record } from './triggers.js';
import { takeInitiativeNow } from './dungeons.js';
import { goToStep, playerLeaves, isAway } from './turns.js';
import { matches, countOf } from './targets-filter.js';

const MAX_DAMAGE = 999;
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

// ---------- what a creature is: asked of the layers (layers.js) ----------
import { protectedFrom, playerProtectedFrom } from './protection.js';
import { isCreature, keywordsOf, hasKeyword, ptOf, characteristics, ringBearerOf, scriptOf, pacified, faceOf, lockHolds, allStatics } from './layers.js';
const isArtifact = (game, o) => /\bArtifact\b/.test(characteristics(game, o).type);
const colorsOf = (game, o) => characteristics(game, o).colors || [];
export { isCreature, keywordsOf, hasKeyword, ptOf };

// Planeswalkers and battles can be attacked (rule 506.1): a planeswalker by anyone but its controller,
// a battle by anyone but its protector. The defending player is that controller or protector.
export const isPlaneswalker = (game, o) => /\bPlaneswalker\b/.test(characteristics(game, o).type || '');
export const isBattle = (game, o) => /\bBattle\b/.test(characteristics(game, o).type || '');
export function defenderOf(game, o) {
  if (!o || o.zone !== 'battlefield') return null;
  const pid = isPlaneswalker(game, o) ? o.controller : isBattle(game, o) ? o.protector : null;
  const p = pid && game.playerById(pid);
  return p && !p.lost ? p.id : null;
}
// Jace, Multiverse Architect: "If they don't [pay], creatures they control can't attack Jaces you control this turn."
const jaceGuarded = (game, o) => !!game.turn?.jacesOff?.includes(o.controller) && /\bJace\b/.test(characteristics(game, o).type);
// What `pid`'s creatures may attack besides players: [{ uid, defender }].
export function attackablePermanents(game, pid) {
  const out = [];
  for (const uid of game.zones.battlefield) {
    const o = game.objects.get(uid);
    const d = defenderOf(game, o);
    if (d && d !== pid && !outOfReach(game, o) && !jaceGuarded(game, o)) out.push({ uid, defender: d });
  }
  return out;
}
const permLabel = (game, o) => isBattle(game, o)
  ? `${game.cardName(o)} (a battle ${game.playerName(o.protector)} protects)`
  : `${game.cardName(o)} (${game.playerName(o.controller)}'s planeswalker)`;

// "This creature can attack players who attacked you during their last turn as though it didn't have defender." (Weathered
// Sentinels): { defenderVs: 'attackedYou' }; with no defender named yet, it can attack if any opponent would do
export function defenderAttackable(game, o) {
  if (scriptOf(game, o)?.defenderVs !== 'attackedYou') return null;
  return game.players.filter((p) => !p.lost && p.id !== o.controller && (game.turn?.attackedLast?.[p.id] || []).includes(o.controller)).map((p) => p.id);
}
function defenderMayAttack(game, o, defender) {
  const ok = defenderAttackable(game, o);
  return !!ok && (defender != null ? ok.includes(defender) : ok.length > 0);
}
// The players a creature with a vow counter can't attack (o.vows, set by Promise of Loyalty): for as long as the counter stays.
export const vowedTo = (o) => (o.counters?.vow > 0 ? o.vows || [] : []);
// The players it can't attack at all: a vow, or "creatures with flying can't attack you" (Sandwurm Convergence)
export const keptFrom = (game, o) => [...vowedTo(o), ...flyersBarred(game, o), ...(scriptOf(game, o)?.cantAttackOwner && o.owner !== o.controller ? [o.owner] : [])]; // Alexios
// Why a creature can't attack right now (null: it can). Unknown cards fall back on `force`.
export function cantAttack(game, o, defender) {
  if (o.zone !== 'battlefield') return 'it is not on the battlefield';
  if (game.turn?.noAttacks === game.turn?.number && game.turn) return "creatures can't attack this turn"; // Orim's Chant
  if (!isCreature(game, o)) return 'it is not a creature';
  if (o.tapped) return 'it is tapped';
  if (hasKeyword(game, o, 'defender') && !hasKeyword(game, o, 'ignoredefender') && !defenderMayAttack(game, o, defender)) return 'it has defender'; // "as though it didn't have defender" (drafter-triggers.js)
  if (hasKeyword(game, o, 'cantAttack')) return "it can't attack";
  if (lockHolds(game, o)) return "it can't attack or block"; // Opportunistic Dragon
  // "Gadrak can't attack unless you control four or more artifacts": { cantAttackUnless: { filter, n } }
  const cu = scriptOf(game, o)?.cantAttackUnless;
  if (cu && game.zones.battlefield.filter((u) => { const x = game.objects.get(u); return x.controller === o.controller && matches(game, cu.filter, x, { controller: o.controller, source: o.uid }); }).length < cu.n) return `it can't attack unless you control ${cu.n} or more ${cu.what || 'of them'}`;
  // "This creature can't attack unless defending player controls an Island." (Dandân): { attackUnlessDefender: { filter, label } };
  // with no defender named yet, it can attack if any opponent would do
  const ud = scriptOf(game, o)?.attackUnlessDefender;
  if (ud) {
    const opps = defender ? [defender] : game.players.filter((p) => !p.lost && p.id !== o.controller).map((p) => p.id);
    if (!opps.some((pid) => game.zones.battlefield.some((u) => { const x = game.objects.get(u); return x.controller === pid && matches(game, ud.filter, x, { controller: pid, source: o.uid }); }))) return `it can't attack unless the defending player controls ${ud.label}`;
  }
  // Chaos Dragon: "this creature can't attack those players or planeswalkers they control this combat" (o.cantAttackPlayers)
  const cp = o.cantAttackPlayers?.turn === game.turn?.number ? o.cantAttackPlayers.pids : null;
  if (cp?.length && (defender != null ? cp.includes(defender) : !game.players.some((p) => !p.lost && p.id !== o.controller && !cp.includes(p.id)))) return "it can't attack that player this combat";
  const skies = flyersBarred(game, o); // Sandwurm Convergence
  if (skies.length && (defender != null ? skies.includes(defender) : !game.players.some((p) => !p.lost && p.id !== o.controller && !skies.includes(p.id)))) return `${hasKeyword(game, o, 'flying') && allStatics(game).some((s) => s.flyersCantAttackYou) ? 'it has flying, so ' : ''}it can't attack ${defender != null ? game.playerName(defender) : 'anyone'}`;
  // Alexios: "can't attack its owner"
  if (scriptOf(game, o)?.cantAttackOwner && o.owner !== o.controller && (defender != null ? defender === o.owner : !game.players.some((p) => !p.lost && p.id !== o.controller && p.id !== o.owner))) return "it can't attack its owner";
  const vows = vowedTo(o); // Promise of Loyalty
  if (vows.length && (defender != null ? vows.includes(defender) : !game.players.some((p) => !p.lost && p.id !== o.controller && !vows.includes(p.id)))) return `it can't attack ${defender != null ? game.playerName(defender) : 'anyone'} while it has a vow counter`;
  const ca = o.untilTurn?.find((e) => e.cantAttack); // Twisted Caverns
  if (ca) return `it can't attack until ${game.playerName(ca.pid)}'s next turn`;
  if (game.turn?.attackOnly && !matches(game, `creature.${game.turn.attackOnly}`, o, {})) return 'only land creatures can attack this combat'; // Bumi, Unleashed
  if (o.summoningSick && !hasKeyword(game, o, 'haste')) return 'it has summoning sickness';
  { const why = arbiterHolds(game, o, 'attacking') || crawlHolds(game, o, defender); if (why) return why; }
  return null;
}
late.cantBlock = (...a) => cantBlock(...a);
export function cantBlock(game, o, attacker) {
  if (o.zone !== 'battlefield') return 'it is not on the battlefield';
  if (!isCreature(game, o)) return 'it is not a creature';
  if (o.tapped) return 'it is tapped';
  if (attacker && game.turn?.sectorLock === game.turn?.number && o.sector !== attacker.sector) return 'it is in another sector'; // Space Beleren
  if (hasKeyword(game, o, 'cantBlock')) return "it can't block";
  { const why = arbiterHolds(game, o, 'blocking') || duelistHolds(game, o); if (why) return why; }
  if (hasKeyword(game, o, 'decayed')) return "it can't block (decayed)";
  if (o.counters?.['+1/+1'] > 0 && hasKeyword(game, o, 'unleash')) return "it's unleashed: it can't block while it has a +1/+1 counter";
  if (attacker) for (const k of characteristics(game, o).keywords || []) if (String(k).startsWith('blockOnly:') && !matches(game, `creature.${k.slice(10)}`, attacker, {})) return `it can block only ${k.slice(10)}s`; // Realm of Koh's Spirits
  if (attacker && hasKeyword(game, o, 'blockOnlyFlyers') && !hasKeyword(game, attacker, 'flying')) return 'it can block only creatures with flying'; // Ascending Aven
  if (lockHolds(game, o)) return "it can't attack or block";
  // "This creature can't block creatures with power 2 or greater." (Brassclaw Orcs): { cantBlockFilter }
  const cbf = scriptOf(game, o)?.cantBlockFilter;
  if (attacker && cbf && matches(game, cbf.filter, attacker, { controller: o.controller, source: o.uid })) return `it can't block ${cbf.label}`;
  if (blockHeld(game, o)) return "it can't block while There and Back Again is there";
  const cb = o.cantBlockUntil; // "Until your next turn, those creatures can't block"
  if (cb) return "it can't block until its taunter's next turn";
  // "This creature can't block unless you control a Goblin or Orc." (Olog-hai Crusher)
  const ub = /can't block unless you control an? ([A-Z][a-z]+)(?: or (?:an? )?([A-Z][a-z]+))?/.exec(characteristics(game, o).text || '');
  if (ub && !game.zones.battlefield.some((u) => { const x = game.objects.get(u); return x.controller === o.controller && x.uid !== o.uid && [ub[1], ub[2]].filter(Boolean).some((t) => new RegExp(`\\b${t}\\b`).test(characteristics(game, x).type)); })) return `it can't block unless you control ${[ub[1], ub[2]].filter(Boolean).join(' or ')}`;
  // "Creatures with power less than this creature's power can't block creatures you control." (Champion of Lambholt)
  if (attacker) for (const ab of staticsOf(game, attacker.controller)) {
    // "~ can't be blocked by creatures with greater power." (Ant-Man, Elusive Avenger)
    if (ab.greaterCantBlockSelf && ab.source === attacker.uid && (ptOf(game, o).power ?? 0) > (ptOf(game, attacker).power ?? 0)) return `its power is greater than ${game.cardName(attacker)}'s`;
    if (!ab.smallerCantBlock) continue;
    const src = game.objects.get(ab.source);
    if (src && (ptOf(game, o).power ?? 0) < (ptOf(game, src).power ?? 0)) return `its power is less than ${game.cardName(src)}'s`;
  }
  if (attacker?.temp?.notBlockedBy?.includes(o.uid)) return `it can't block ${game.cardName(attacker)} this turn`;
  if (attacker?.temp?.unblockableBy?.includes(o.controller)) return `${game.cardName(attacker)} can't be blocked by your creatures this turn`;
  // "Wraiths you control have protection from Ring-bearers" (Lord of the Nazgûl)
  if (attacker && ringBearerOf(game, o.controller) === o.uid && staticsOf(game, attacker.controller).some((s) => s.protectFromRingBearers && /\bWraith\b/.test(characteristics(game, attacker).type))) return `${game.cardName(attacker)} has protection from Ring-bearers`;
  if (attacker && hasKeyword(game, attacker, 'unblockableByWalls') && /\bWall\b/.test(characteristics(game, o).type)) return `${game.cardName(attacker)} can't be blocked by Walls`; // Graaz
  if (attacker && hasKeyword(game, attacker, 'unblockable')) return `${game.cardName(attacker)} can't be blocked this turn`;
  if (attacker && hasKeyword(game, attacker, 'flying') && !hasKeyword(game, o, 'flying') && !hasKeyword(game, o, 'reach')) return `${game.cardName(attacker)} has flying`;
  if (attacker && hasKeyword(game, attacker, 'fear') && !isArtifact(game, o) && !colorsOf(game, o).includes('B')) return `${game.cardName(attacker)} has fear (only artifact or black creatures block it)`;
  if (attacker && hasKeyword(game, attacker, 'intimidate') && !isArtifact(game, o) && !colorsOf(game, o).some((c) => colorsOf(game, attacker).includes(c))) return `${game.cardName(attacker)} has intimidate (only artifact creatures or ones that share a colour block it)`;
  // Skulk: only creatures with power no greater than its power block it
  if (attacker && hasKeyword(game, attacker, 'skulk') && (characteristics(game, o).power ?? 0) > (characteristics(game, attacker).power ?? 0)) return `${game.cardName(attacker)} has skulk (creatures with greater power can't block it)`;
  if (attacker) { const why = evasion(game, o, attacker); if (why) return `${game.cardName(attacker)} ${why}`; }
  return null;
}

// More evasion: protection (from a colour, creatures, artifacts, everything), skulk, shadow,
// horsemanship, landwalk, and "can't be blocked by creatures with power N or less/greater".
function evasion(game, o, atk) {
  const text = characteristics(game, atk).text || '';
  const prot = protectedFrom(game, atk, o); // protection: not blocked by what it names (protection.js)
  if (prot) return `has protection from ${prot}`;
  const bp = ptOf(game, o).power ?? 0;
  if (hasKeyword(game, atk, 'skulk') && bp > (ptOf(game, atk).power ?? 0)) return 'has skulk (no creature with greater power blocks it)';
  if (ringBearerOf(game, atk.controller) === atk.uid && bp > (ptOf(game, atk).power ?? 0)) return "is a Ring-bearer (no creature with greater power blocks it)";
  if (hasKeyword(game, atk, 'shadow') && !hasKeyword(game, o, 'shadow')) return 'has shadow (only creatures with shadow block it)';
  if (!hasKeyword(game, atk, 'shadow') && hasKeyword(game, o, 'shadow')) return 'has no shadow (a creature with shadow blocks only those)';
  if (hasKeyword(game, atk, 'horsemanship') && !hasKeyword(game, o, 'horsemanship')) return 'has horsemanship';
  if (hasKeyword(game, atk, 'nonbasic landwalk') && game.zones.battlefield.some((u) => { const x = game.objects.get(u), t = x?.controller === o.controller ? characteristics(game, x).type : ''; return /\bLand\b/.test(t) && !/\bBasic\b/.test(t); })) return 'has nonbasic landwalk (you control a nonbasic land)'; // Trailblazer's Boots
  for (const k of keywordsOf(game, atk)) {
    const m = /^(plains|island|swamp|mountain|forest|desert)walk$/.exec(k);
    if (!m) continue;
    const t = m[1][0].toUpperCase() + m[1].slice(1);
    if (game.zones.battlefield.some((u) => { const x = game.objects.get(u); return x?.controller === o.controller && new RegExp(`\\b${t}\\b`).test(characteristics(game, x).type); })) return `has ${k} (you control a ${t})`;
  }
  // "Creatures with power less than this creature's power can't block it." (Feasting Hobbit)
  if (/Creatures with power less than [^.]*?'s power can't block it/.test(text) && bp < (ptOf(game, atk).power ?? 0)) return "can't be blocked by creatures with less power";
  let m = /can't be blocked by creatures with power (\d+) or (less|greater)/.exec(text);
  if (m && (m[2] === 'less' ? bp <= +m[1] : bp >= +m[1])) return `can't be blocked by creatures with power ${m[1]} or ${m[2]}`;
  m = /can't be blocked except by creatures with (flying|reach|defender)(?: and\/or (flying|reach|defender))?/.exec(text);
  if (m && ![m[1], m[2]].filter(Boolean).some((k) => hasKeyword(game, o, k))) return `can be blocked only by creatures with ${[m[1], m[2]].filter(Boolean).join(' or ')}`;
  return blockRestriction(game, o, atk); // statics: "can't be blocked except by legendary creatures" (abilities.js)
}

// How many creatures it takes to block this one at all: two for menace, or what its text says.
const blockersNeeded = (game, at) => (/can't be blocked except by three or more creatures/.test(characteristics(game, at).text || '') ? 3 : hasKeyword(game, at, 'menace') ? 2 : 1);

// Which attackers each of my untapped creatures may block now ({ blockerUid: [attackerUid] }): the
// same rules as declaring a block (flying, fear, intimidate, "can't be blocked"…), for the bot.
export function legalBlocks(game, pid) {
  const c = game.combat;
  if (!c?.declared || !c.defenders?.includes(pid)) return null;
  const attackers = game.zones.battlefield.map((u) => game.objects.get(u)).filter((o) => o?.attacking === pid);
  const out = {}, able = new Map();
  for (const u of game.zones.battlefield) {
    const o = game.objects.get(u);
    if (o?.controller !== pid || cantBlock(game, o, null)) continue;
    const ok = attackers.filter((a) => !cantBlock(game, o, a)).map((a) => a.uid);
    for (const a of ok) able.set(a, (able.get(a) || 0) + 1);
    if (ok.length) out[u] = ok;
  }
  // menace with a single creature that could block it: it can't be blocked at all
  for (const a of attackers) if (able.has(a.uid) && able.get(a.uid) < blockersNeeded(game, a)) for (const u of Object.keys(out)) { out[u] = out[u].filter((x) => x !== a.uid); if (!out[u].length) delete out[u]; }
  return out;
}

// Why each of my creatures can't block, for the table to say so: { blockerUid: { why?, by: { attackerUid: reason } } }. `why`: it can
// block nothing that attacks me; `by`: the attackers it can't block. A creature that can block them all isn't listed. Null: not blocking now.
export function blockReasons(game, pid) {
  const legal = game.combat?.blocksDone?.includes(pid) ? null : legalBlocks(game, pid);
  if (!legal) return null;
  const attackers = game.zones.battlefield.map((u) => game.objects.get(u)).filter((o) => o?.attacking === pid);
  const out = {};
  for (const u of game.zones.battlefield) {
    const o = game.objects.get(u);
    if (o?.controller !== pid || !isCreature(game, o)) continue;
    const whole = cantBlock(game, o, null), by = {};
    for (const a of attackers) if (!legal[u]?.includes(a.uid)) by[a.uid] = whole || cantBlock(game, o, a) || `${game.cardName(a)} can only be blocked by ${blockersNeeded(game, a) === 3 ? 'three' : 'two'} or more creatures, and you don't have enough that can block it`;
    if (Object.keys(by).length) out[u] = { ...(!legal[u] && { why: whole || [...new Set(Object.values(by))].join('; ') }), by };
  }
  return out;
}

// Blocking and attacking requirements from the creatures' own text: "All creatures able to block ~ do so." (lure),
// "This creature must be blocked if able." (must), "This creature can't attack or block alone." (alone). The
// client and the bot read them; declareBlockers and declareAttackers enforce them.
const ruleOf = (game, o, k) => !!scriptOf(game, o)?.[k] || !!o.temp?.rules?.includes(k) || (k === 'lure' && game.zones.battlefield.some((u) => { const x = game.objects.get(u); return x?.attachedTo === o.uid && !!scriptOf(game, x)?.lureEnchanted; })); // Noble Quarry: "or enchanted creature"
export function combatRules(game, pid) {
  const c = game.combat;
  if (!c) return null;
  const out = { alone: [], lure: [], must: [] };
  for (const u of game.zones.battlefield) {
    const o = game.objects.get(u);
    if (!o || !isCreature(game, o)) continue;
    if (o.controller === pid && (ruleOf(game, o, 'cantAttackAlone') || ruleOf(game, o, 'cantBlockAlone'))) out.alone.push(u);
    if (o.attacking === pid && ruleOf(game, o, 'lure')) out.lure.push(u);
    if (o.attacking === pid && ruleOf(game, o, 'mustBeBlocked')) out.must.push(u);
  }
  // "up to one target creature blocks it this combat if able" (Fighter Class): { blocker: [attackers] }
  const forcedOn = Object.fromEntries(game.zones.battlefield.map((u) => game.objects.get(u)).filter((o) => o.controller === pid).map((o) => [o.uid, blockThese(game, o)]).filter(([, l]) => l.length));
  if (Object.keys(forcedOn).length) out.forcedOn = forcedOn;
  const forced = game.zones.battlefield.filter((u) => { const o = game.objects.get(u); return o.controller === pid && isCreature(game, o) && ruleOf(game, o, 'mustBlock'); });
  if (forced.length) out.forced = forced;
  return out.alone.length || out.lure.length || out.must.length || forced.length || out.forcedOn ? out : null;
}
// The attackers this creature was told to block this combat, still attacking its controller
const blockThese = (game, o) => (o.temp?.blockThese?.combat === game.turn?.combats && isCreature(game, o) ? o.temp.blockThese.uids.filter((u) => game.objects.get(u)?.attacking === o.controller) : []);
// "Each creature you control can block an additional creature each combat." (Brave the Sands): { extraBlocks: 1, filter }
export const canBlockMore = (game, o) => !o.blocking || blocksOf(o).length < 1 + staticsOf(game, o.controller).filter((s) => s.extraBlocks && matches(game, s.filter, o, { controller: o.controller, source: s.source })).reduce((n, s) => n + s.extraBlocks, 0);
function blockProblem(game, p, mine) {
  const attackers = game.zones.battlefield.map((u) => game.objects.get(u)).filter((o) => o?.attacking === p.id);
  const lures = attackers.filter((a) => ruleOf(game, a, 'lure'));
  const mineAll = game.zones.battlefield.map((u) => game.objects.get(u)).filter((o) => o.controller === p.id && isCreature(game, o));
  for (const b of mineAll) {
    if (lures.some((l) => blocksOf(b).includes(l.uid))) continue;
    const l = lures.find((x) => !cantBlock(game, b, x));
    if (l) return `${game.cardName(b)} must block ${game.cardName(l)}: all creatures able to block it do so`;
  }
  for (const a of attackers.filter((x) => ruleOf(game, x, 'mustBeBlocked') && !mine.some((b) => blocksOf(b).includes(x.uid)))) {
    const free = mineAll.find((b) => canBlockMore(game, b) && !cantBlock(game, b, a));
    if (free) return `${game.cardName(a)} must be blocked if able (${game.cardName(free)} can block it)`;
  }
  for (const b of mineAll) {
    const must = blockThese(game, b);
    if (must.some((u) => blocksOf(b).includes(u))) continue;
    const a = must.map((u) => game.objects.get(u)).find((x) => !hasKeyword(game, x, 'menace') && !cantBlock(game, b, x));
    if (a) return `${game.cardName(b)} must block ${game.cardName(a)} this combat if able`;
  }
  // "Target creature blocks this turn if able." (Peema Aether-Seer); an attacker that takes two blockers is no reason to
  for (const b of mineAll.filter((x) => !x.blocking && ruleOf(game, x, 'mustBlock'))) {
    const a = attackers.find((x) => !hasKeyword(game, x, 'menace') && !cantBlock(game, b, x));
    if (a) return `${game.cardName(b)} must block this turn if able (it can block ${game.cardName(a)})`;
  }
  if (mine.length === 1 && ruleOf(game, mine[0], 'cantBlockAlone')) return `${game.cardName(mine[0])} can't block alone`;
  return null;
}

// ---------- lifecycle (called from turns.js) ----------
export function beginCombat(game) {
  game.combat = { declared: false, defenders: [], blocksDone: [], blockSeq: 0, damage: null };
  if (game.turn) game.turn.combats = (game.turn.combats || 0) + 1; // "if it's the first combat phase this turn"
}

// Leaving the damage step: creatures with lethal damage die (rule 704.5g/h), and the damage is final.
export function leaveDamageStep(game) {
  const d = game.combat?.damage;
  if (!d || d.final) { if (d) d.final = true; return; }
  d.final = true;
  const dead = [];
  // Vraska the Unseen: "whenever a creature deals combat damage to Vraska, destroy that creature"
  for (const [pw, n] of Object.entries(d.permanents || {})) {
    const v = game.objects.get(pw);
    if (!n || !v?.untilTurn?.some((e) => e.retaliate)) continue;
    for (const u of game.zones.battlefield) { const a = game.objects.get(u); if (a.attackPerm === pw && !a.blocked && isCreature(game, a) && !hasKeyword(game, a, 'indestructible')) dead.push(a); }
  }
  for (const uid of Object.keys(d.creatures)) {
    const o = game.objects.get(uid);
    if (!o || o.zone !== 'battlefield' || !isCreature(game, o) || dead.includes(o)) continue;
    const { toughness } = ptOf(game, o);
    const lethal = (toughness != null && (toughness <= 0 || o.damage >= toughness)) || (d.deathtouch.includes(uid) && o.damage > 0);
    if (!lethal) continue;
    const destroyed = !(toughness != null && toughness <= 0); // 0 toughness isn't destruction: no indestructible or regeneration
    if (destroyed && hasKeyword(game, o, 'indestructible')) continue;
    if (destroyed && regenStops(game, o)) { game.emit('regenerate', { uid, text: `${game.cardName(o)} regenerated (tapped, damage removed, out of combat).` }, { by: null, manual: false }); continue; }
    dead.push(o);
  }
  if (!dead.length) return;
  const names = dead.map((o) => game.cardName(o));
  for (const o of dead) moveObject(game, o, 'graveyard', { by: null, quiet: true });
  game.emit('dies', { uids: dead.map((o) => o.uid), text: `${names.join(', ')} ${dead.length === 1 ? 'dies' : 'die'} from combat damage.` }, { by: null, manual: false });
}

export function endCombat(game) {
  if (game.turn?.planThisCombat) { delete game.turn.planThisCombat; delete game.turn.blockPlan; } // "how creatures block this combat" (Odric, Master Tactician)
  // the Ring's third ability: blockers of a Ring-bearer are sacrificed at end of combat
  for (const uid of [...game.zones.battlefield]) {
    const o = game.objects.get(uid);
    if (o?.sacrificeAtEndCombat && o.sacrificeAtEndCombat === game.turn?.number) {
      game.emit('ringSacrifice', { uid, text: `${game.playerName(o.controller)} sacrifices ${game.cardName(o)} (it blocked a Ring-bearer).` }, { by: null, manual: false });
      moveObject(game, o, 'graveyard', { by: o.controller, quiet: true, sacrifice: true });
    }
    // "destroy that creature at end of combat" (Cockatrice)
    if (o?.destroyAtEndCombat && o.destroyAtEndCombat.turn === game.turn?.number) {
      const { by, controller } = o.destroyAtEndCombat;
      delete o.destroyAtEndCombat;
      const said = EFFECTS.destroy(game, { source: by, controller, targets: [uid], name: '' }, true, { to: 'target' });
      if (said) game.emit('dies', { uids: [uid], text: `End of combat: ${said}.` }, { by: null, manual: false });
      continue;
    }
    // Myriad's token copies are exiled at end of combat
    if (o?.exileAtEndCombat != null && o.exileAtEndCombat === game.turn?.number) {
      game.emit('myriadExile', { uid, text: `${game.cardName(o)} (a myriad copy) is exiled at end of combat.` }, { by: null, manual: false });
      moveObject(game, o, 'exile', { by: null, quiet: true });
    }
  }
  for (const uid of game.zones.battlefield) {
    const o = game.objects.get(uid);
    o.attacking = null; o.blocking = null; o.blocked = false; o.blockOrder = 0;
  }
  game.combat = null;
}

// ---------- damage ----------
// The engine's numbers: first strike and double strike in their own pass when anyone has them; a
// blocked attacker deals lethal to each blocker in order, the rest to the last (or the player, with
// trample); deathtouch makes 1 lethal; lifelink gains its controller that much; a commander's damage
// to a player counts as commander damage.
// "During your turn, prevent all damage that would be dealt to Frodo": { static: [{ preventDamageToSelf: 'yourTurn' }] }
export function damageShielded(game, o) {
  if (o.temp?.noCombatDamageTo) return true; // Maze of Ith
  if (hostSafe(game, o)) return true; // Caduceus, Staff of Hermes
  if (o.temp?.shield) return true; // "Prevent all damage that would be dealt to him this turn" (Gideon)
  if (o.pacified?.both && pacified(game, o)) return true; // "prevent all damage that would be dealt to and dealt by" (Dovin, Hand of Control)
  return (scriptOf(game, o)?.static || []).some((s) => s.preventDamageToSelf === 'yourTurn' && game.turn?.active === o.controller);
}
export function autoDamage(game) {
  // Fog: "Prevent all combat damage that would be dealt this turn"
  const free = unpreventable(game) || combatUnpreventable(game), free0 = free; // "Damage can't be prevented." (Spider-Punk)
  // "Combat damage that would be dealt by creatures you control can't be prevented." (Questing Beast): told for each source
  const sure = combatSure(game), fog = !!game.turn?.preventCombat && !free;
  if (fog && !game.zones.battlefield.some((u) => { const o = game.objects.get(u); return (o.attacking || o.blocking) && sure(o); })) return { players: {}, creatures: {}, permanents: {}, lifelink: {}, cmd: {}, deathtouch: [] };
  const atk = [], blockersOf = new Map();
  for (const uid of game.zones.battlefield) {
    const o = game.objects.get(uid);
    if (o.attacking) { atk.push(o); blockersOf.set(o.uid, []); }
  }
  for (const uid of game.zones.battlefield) {
    const o = game.objects.get(uid);
    for (const u of blocksOf(o)) blockersOf.get(u)?.push(o);
  }
  for (const list of blockersOf.values()) list.sort((a, b) => (a.blockOrder || 0) - (b.blockOrder || 0));
  const all = [...atk, ...[...blockersOf.values()].flat()];
  const kw = new Map(all.map((o) => [o.uid, keywordsOf(game, o)]));
  const out = { players: {}, creatures: {}, permanents: {}, lifelink: {}, cmd: {}, deathtouch: [] };
  const taken = new Map(); // damage marked this combat, for lethal maths in the second pass
  const touched = new Set();
  // "Prevent all combat damage that would be dealt this turn by non-Elf creatures" (Galadhrim Ambush)
  const only = game.turn?.preventCombatExcept;
  const muted = (src) => !free && !sure(src) && (fog || !!scriptOf(game, src)?.noCombatDamage || pacified(game, src) || hazed(game, src) || !!src.temp?.noCombatDamage || (!!only && !new RegExp(`\\b${only}\\b`).test(characteristics(game, src).type)));
  const dealt = (src, n) => {
    if (n > 0 && kw.get(src.uid).has('lifelink')) out.lifelink[src.controller] = (out.lifelink[src.controller] || 0) + n;
    if (n > 0) { const d = (out.dealers ||= []).find((x) => x.uid === src.uid); if (d) d.n += n; else out.dealers.push({ uid: src.uid, controller: src.controller, n }); } // "whenever it deals combat damage" (Tamiyo, Field Researcher)
  };
  // "Prevent all combat damage that would be dealt to attacking artifact creatures you control" (Losheel)
  const sheltered = (o) => !free && o.attacking && (attackersSafe(game, o) || staticsOf(game, o.controller).some((s) => s.preventCombatToAttacking && matches(game, s.preventCombatToAttacking, o, { controller: o.controller, source: s.source })));
  // "If a creature you control would deal damage to a permanent or player, it deals double that damage instead." (Gratuitous Violence)
  const twice = (src, n, to) => { n = redPlus(game, src, src.controller, n, to, true); return n > 0 && characteristics(game, src).creature ? n * 2 ** staticsOf(game, src.controller).filter((s) => s.doubleCreatureDamage || (s.doubleDamageFrom && matches(game, s.doubleDamageFrom, src, { controller: src.controller, source: s.source }))).length : n; }; // doubleDamageFrom: Calamity Bearer's Giants
  // "Prevent the next 3 damage that would be dealt to …" (effects.js shields): read here, used up when the damage is dealt
  const left = new Map();
  const shield = (key, n, src) => {
    if (n <= 0 || free || sure(src)) return n;
    const l = left.has(key) ? left.get(key) : shieldLeft(game, key), used = Math.min(l, n);
    if (!used) return n;
    left.set(key, l - used);
    (out.prevented ||= {})[key] = (out.prevented[key] || 0) + used;
    return n - used;
  };
  const toCreature = (src, o, n) => {
    const free = free0 || sure(src);
    o = redirectTo(game, o.controller) || o; // Heroic Sacrifice
    n = twice(src, n, o);
    if (n <= 0 || muted(src) || (!free && sheltered(o)) || (!free && (damageShielded(game, o) || protectedFrom(game, o, src)))) return;
    n = shield(o.uid, n, src);
    if (n <= 0) return;
    if (!free && (o.temp?.damageAsCounters || scriptOf(game, o)?.damageAsCounters || vigorOver(game, o))) { (out.asCounters ||= {})[o.uid] = (out.asCounters[o.uid] || 0) + n; return; } // Anti-Venom
    if (!free && scriptOf(game, o)?.preventCombatToSelf) { (out.prevented ||= {}); return; } // "Prevent all combat damage that would be dealt to ~" (Guard Gomazoa)
    if (!free && scriptOf(game, o)?.phantom) { ((out.phantom ||= {})[o.uid] = (out.phantom[o.uid] || 0) + 1); return; } // Phantom Centaur: prevented, a counter comes off per source
    out.creatures[o.uid] = (out.creatures[o.uid] || 0) + n;
    ((out.dmgBy ||= {})[o.uid] ||= {})[src.controller] = ((out.dmgBy[o.uid] || {})[src.controller] || 0) + n; // Grothama
    ((out.srcBy ||= {})[o.uid] ||= []).push(src.uid); // "a creature dealt damage by ~ this turn" (Sengir Vampire)
    taken.set(o.uid, (taken.get(o.uid) || 0) + n);
    if (kw.get(src.uid).has('deathtouch')) touched.add(o.uid);
    if (kw.get(src.uid).has('wither') || kw.get(src.uid).has('infect')) (out.wither ||= {})[o.uid] = (out.wither[o.uid] || 0) + n; // as -1/-1 counters
    dealt(src, n);
  };
  const toPlayer = (src, pid, n) => {
    const free = free0 || sure(src);
    { const r = redirectTo(game, pid) || pariahOf(game, pid); if (r) return toCreature(src, r, n); }
    n = twice(src, n, pid);
    // "Until your next turn, if that creature would deal combat damage to one of your opponents, it deals triple that damage to that player instead." (Jeska, Thrice Reborn)
    if (n > 0) n *= 3 ** (src.untilTurn || []).filter((e) => e.tripleToOpponents && e.pid !== pid).length;
    if (n > 0 && !free && !muted(src) && game.turn?.inkshield?.[pid]) { (out.inkshield ||= {})[pid] = (out.inkshield[pid] || 0) + n; return; } // Inkshield: prevented, and a token for each
    if (n > 0 && !free && !muted(src) && palmFor(game, pid, src.uid) && !(out.palmed || []).some((x) => x.pid === pid && x.uid === src.uid)) { (out.palmed ||= []).push({ pid, uid: src.uid, n }); return; } // Deflecting Palm
    if (n <= 0 || muted(src) || (!free && (playerShielded(game, pid, n) || playerProtectedFrom(game, pid, src)))) return;
    if (!free && src.controller !== pid) n -= staticsOf(game, pid).filter((s) => s.preventOneFromFoes).length; // Heart-Shaped Herb
    n = shield(pid, n, src);
    if (n <= 0) return;
    if (zombieMills(game, src)) { (out.mill ||= {})[pid] = (out.mill[pid] || 0) + n; return; } // Undead Alchemist: mills instead of damage
    if (!free && damageMills(game, src.controller, pid)) { for (const p of game.players) if (!p.lost && p.id !== src.controller) (out.mill ||= {})[p.id] = (out.mill[p.id] || 0) + n; return; } // The Mindskinner
    if (kw.get(src.uid).has('infect')) (out.infect ||= {})[pid] = (out.infect[pid] || 0) + n; // infect: poison counters, not life (applied once, below)
    else out.players[pid] = (out.players[pid] || 0) + n;
    (out.bySource ||= []).push({ uid: src.uid, controller: src.controller, player: pid, n });
    (out.hits ||= []).push({ uid: src.uid, controller: src.controller, player: pid, n, deathtouch: kw.get(src.uid).has('deathtouch') });
    if (src.isCommander && src.commanderId) { out.cmd[pid] ||= {}; out.cmd[pid][src.commanderId] = (out.cmd[pid][src.commanderId] || 0) + n; }
    dealt(src, n);
  };
  const toPermanent = (src, o, n) => {
    const free = free0 || sure(src);
    n = twice(src, n, o);
    if (n <= 0 || muted(src) || (!free && (damageShielded(game, o) || protectedFrom(game, o, src)))) return;
    n = shield(o.uid, n, src);
    if (!free) n = altisaurCap(game, o, n); // Temple Altisaur
    if (n <= 0) return;
    out.permanents[o.uid] = (out.permanents[o.uid] || 0) + n;
    if (/\bPlaneswalker\b/.test(characteristics(game, o).type)) (out.hits ||= []).push({ uid: src.uid, controller: src.controller, perm: o.uid, n, deathtouch: kw.get(src.uid).has('deathtouch') });
    dealt(src, n);
  };
  // what an unblocked (or trampling) attacker hits: the player, or the planeswalker or battle it
  // attacks; one that has left the battlefield takes nothing (rule 506.4)
  const hit = (src, n) => {
    if (src.attackPerm) {
      const t = game.objects.get(src.attackPerm);
      if (t && defenderOf(game, t)) toPermanent(src, t, n);
      return;
    }
    const target = game.playerById(src.attacking);
    if (target && !target.lost) toPlayer(src, target.id, n);
  };
  const dead = (o) => {
    const { toughness } = ptOf(game, o);
    const d = o.damage + (taken.get(o.uid) || 0);
    return (toughness != null && d >= toughness) || (touched.has(o.uid) && d > 0);
  };
  const lethalFor = (src, o) => {
    if (kw.get(src.uid).has('deathtouch')) return 1;
    const { toughness } = ptOf(game, o);
    return Math.max(toughness == null ? 1 : toughness - o.damage - (taken.get(o.uid) || 0), 0);
  };
  const firstPass = all.some((o) => kw.get(o.uid).has('first strike') || kw.get(o.uid).has('double strike'));
  const passes = firstPass ? ['first', 'regular'] : ['regular'];
  const strikes = (o, pass) => {
    const k = kw.get(o.uid);
    if (pass === 'first') return k.has('first strike') || k.has('double strike');
    return !firstPass || !k.has('first strike') || k.has('double strike');
  };
  // "Each creature you control assigns combat damage equal to its toughness rather than its power." (Huatli, the Sun's Heart)
  // "assigns combat damage equal to its toughness rather than its power": a static (Doran, Belligerent Brontodon, Baldin during your
  // turn, Bedrock Tortoise's tougher creatures, Arcades' defenders) or this turn only (o.temp.assignToughness: Plagon)
  const byToughness = (o) => !!o.temp?.assignToughness || allStatics(game).some((s) => s.assignToughness && (s.assignToughness.everyone || s.controller === o.controller)
    && (!s.assignToughness.yourTurn || game.turn?.active === s.controller) && (!s.assignToughness.filter || matches(game, s.assignToughness.filter, o, { controller: s.controller, source: s.source })));
  const dmgPower = (o) => { const pt = ptOf(game, o); return (byToughness(o) ? pt.toughness : pt.power) || 0; };
  // "You may have this creature assign its combat damage as though it weren't blocked." (Thorn Elemental, Indomitable
  // Might): a static's `assignUnblocked`; taken by default, since that is why the card is played
  const unblockedDamage = (o) => game.players.some((p) => staticsOf(game, p.id).some((s) => s.assignUnblocked && matches(game, s.filter, o, { source: s.source, controller: p.id })));
  for (const pass of passes) {
    const gone = new Set(all.filter(dead).map((o) => o.uid)); // died in the first pass: deal nothing now
    for (const a of atk) {
      if (gone.has(a.uid) || !strikes(a, pass)) continue;
      const power = dmgPower(a);
      if (power <= 0) continue;
      const blockers = blockersOf.get(a.uid).filter((b) => !gone.has(b.uid) && b.zone === 'battlefield');
      if (!a.blocked || unblockedDamage(a)) { hit(a, power); continue; }
      if (!blockers.length) { if (kw.get(a.uid).has('trample')) hit(a, power); continue; }
      let left = power;
      blockers.forEach((b, i) => {
        const last = i === blockers.length - 1;
        const n = last && !kw.get(a.uid).has('trample') ? left : Math.min(left, lethalFor(a, b));
        toCreature(a, b, n);
        left -= n;
      });
      if (left > 0) hit(a, left);
    }
    for (const b of new Set([...blockersOf.values()].flat())) {
      if (gone.has(b.uid) || !strikes(b, pass)) continue;
      const it = blocksOf(b).filter((u) => blockersOf.has(u) && !gone.has(u)).map((u) => game.objects.get(u));
      let left = dmgPower(b); // blocking several (Brave the Sands): lethal to each in turn, the rest to the last
      it.forEach((a, i) => { const n = i === it.length - 1 ? left : Math.min(left, lethalFor(b, a)); toCreature(b, a, n); left -= n; });
    }
  }
  out.deathtouch = [...touched];
  return out;
}

const totalLine = (game, d) => {
  const parts = [
    ...Object.entries(d.players).filter(([, n]) => n).map(([pid, n]) => `${game.playerName(pid)} takes ${n}`),
    ...Object.entries(d.creatures).filter(([, n]) => n).map(([uid, n]) => `${game.objects.get(uid) ? game.cardName(game.objects.get(uid)) : 'a creature'} takes ${n}`),
    ...Object.entries(d.permanents || {}).filter(([, n]) => n).map(([uid, n]) => `${game.objects.get(uid) ? game.cardName(game.objects.get(uid)) : 'a planeswalker'} takes ${n}`),
  ];
  return parts.length ? parts.join(', ') : 'no damage is dealt';
};

// Read a hand-made assignment: { players: { pid: n }, creatures: { uid: n }, permanents: { uid: n } },
// whole numbers 0..999. Without `permanents`, damage to planeswalkers and battles stays as it was.
function readAssign(game, a) {
  if (!a || typeof a !== 'object' || Array.isArray(a)) throw new GameError('Bad damage assignment');
  const out = { players: {}, creatures: {}, ...(a.permanents != null && { permanents: {} }) };
  for (const [k, list] of [['players', a.players || {}], ['creatures', a.creatures || {}], ['permanents', a.permanents || {}]]) {
    if (typeof list !== 'object' || Array.isArray(list)) throw new GameError('Bad damage assignment');
    const keys = Object.keys(list);
    if (keys.length > 200) throw new GameError('Bad damage assignment');
    for (const id of keys) {
      const n = list[id];
      if (!Number.isInteger(n) || n < 0 || n > MAX_DAMAGE) throw new GameError('Damage is a whole number from 0 to 999');
      if (k === 'players') { const p = game.playerById(id); if (!p || p.lost) throw new GameError('No such player in the game'); }
      else if (k === 'creatures') { const o = game.objects.get(id); if (!o || o.zone !== 'battlefield' || !isCreature(game, o)) throw new GameError('Damage goes to creatures on the battlefield'); }
      else { const o = game.objects.get(id); if (!o || o.zone !== 'battlefield' || !(isPlaneswalker(game, o) || isBattle(game, o))) throw new GameError('That damage goes to a planeswalker or battle on the battlefield'); }
      out[k][id] = n;
    }
  }
  return out;
}

// Toxic N: a script's { toxic: n }, else the number after a "Toxic" keyword in its text (one or the other, never both)
function toxicOf(game, x) {
  const n = scriptOf(game, x)?.toxic, more = x.temp?.toxic || 0; // "gains toxic 1" (Skrelv): instances add up
  if (n) return n + more;
  if (!hasKeyword(game, x, 'toxic')) return more;
  return more + Number(/^Toxic (\d+)/m.exec(faceOf(game, x).text || '')?.[1] || 1);
}
// Deal (or re-deal) combat damage: everything moves by the difference from what was dealt before.
function applyDamage(game, p, next, { mode, first }) {
  const c = game.combat;
  const prev = c.damage || { players: {}, creatures: {}, permanents: {}, lifelink: {}, cmd: {}, deathtouch: [] };
  const nextPerm = next.permanents ?? prev.permanents ?? {};
  // planeswalkers and battles: damage takes loyalty or defence counters off (and a re-deal puts them back)
  for (const uid of new Set([...Object.keys(prev.permanents || {}), ...Object.keys(nextPerm)])) {
    const o = game.objects.get(uid);
    if (!o || o.zone !== 'battlefield') continue;
    const delta = (nextPerm[uid] || 0) - ((prev.permanents || {})[uid] || 0);
    if (!delta) continue;
    if (delta > 0) forgetHurt(game, uid);
    const kind = isBattle(game, o) && !isPlaneswalker(game, o) ? 'defense' : 'loyalty';
    o.counters[kind] = Math.max(0, (o.counters[kind] || 0) - delta);
    o[`${kind}Set`] = true;
  }
  if (first && next.prevented) for (const [key, n] of Object.entries(next.prevented)) useShield(game, key, n); // prevention shields used up
  if (!c.damage) { c.shielded = {}; c.lifeAt = Object.fromEntries((game.players || []).map((x) => [x.id, x.life])); } // a new damage step
  if (first && next.asCounters) for (const [u, k] of Object.entries(next.asCounters)) { const o = game.objects.get(u); if (o?.zone === 'battlefield') putCounters(game, o, '+1/+1', k, o.controller); } // Anti-Venom
  if (first && next.phantom) for (const [u, k] of Object.entries(next.phantom)) { const o = game.objects.get(u); if (o?.counters?.['+1/+1'] > 0) { o.counters['+1/+1'] = Math.max(0, o.counters['+1/+1'] - k); if (!o.counters['+1/+1']) delete o.counters['+1/+1']; } }
  if (game.turn && first && next.srcBy) for (const [u, srcs] of Object.entries(next.srcBy)) { const l = ((game.turn.damagedBy ||= {})[u] ||= []); for (const x of srcs) if (!l.includes(x)) l.push(x); }
  if (game.turn && next.dmgBy) { const list = (game.turn.combatDmgBy ||= []); if (first || !list.length) list.push(next.dmgBy); else list[list.length - 1] = next.dmgBy; } // Grothama (a re-deal replaces the last)
  for (const pid of new Set([...Object.keys(prev.players), ...Object.keys(next.players)])) {
    const t = game.playerById(pid);
    if (!t || t.lost) continue;
    const floor = (n) => lifeFloored(game, pid, n, c.lifeAt?.[pid] ?? t.life); // Serra the Benevolent's emblem
    t.life -= floor(next.players[pid] || 0) - floor(prev.players[pid] || 0);
    t.damageThisTurn = Math.max(0, (t.damageThisTurn || 0) + (next.players[pid] || 0) - (prev.players[pid] || 0)); // Spinerock Knoll
  }
  for (const uid of new Set([...Object.keys(prev.creatures), ...Object.keys(next.creatures)])) {
    const o = game.objects.get(uid);
    if (!o || o.zone !== 'battlefield') continue;
    const delta = (next.creatures[uid] || 0) - (prev.creatures[uid] || 0);
    // a shield counter takes the damage instead (once per combat damage step; a re-deal keeps it off)
    c.shielded ||= {};
    if (!c.shielded[uid] && !unpreventable(game) && !combatUnpreventable(game) && !(next.srcBy?.[uid] || []).some((u) => combatSure(game)(game.objects.get(u))) && delta > 0 && !prev.creatures[uid] && o.counters?.shield > 0) {
      o.counters.shield -= 1; if (!o.counters.shield) { delete o.counters.shield; if (o.stolen?.until === 'shield') releaseControl(game, (x) => x === o); } // Shield Broker
      c.shielded[uid] = true;
    }
    if (c.shielded[uid]) continue;
    if (delta > 0) forgetHurt(game, uid);
    // wither: that part is -1/-1 counters, moved by its own difference on a re-deal
    const w = (d, wd) => Math.min(wd?.[uid] || 0, d.creatures[uid] || 0);
    const dw = w(next, first ? next.wither : prev.wither) - w(prev, prev.wither);
    if (dw) { o.counters['-1/-1'] = Math.max(0, (o.counters['-1/-1'] || 0) + dw); if (!o.counters['-1/-1']) delete o.counters['-1/-1']; }
    if (first && mode === 'auto' && delta > 0) noteExcess(game, o, delta, next.srcBy?.[uid], { combat: true });
    o.damage = Math.max(0, o.damage + delta - dw);
    if (first && mode === 'auto' && delta > 0) (c.hurt ||= []).push([uid, delta]); // Enrage (triggers-more.js), recorded below
  }
  let extra = '';
  if (first && mode === 'auto') {
    for (const [uid, n] of c.hurt || []) { record(game, { type: 'dealtDamage', uid, n, combat: true }); for (const [pid, k] of Object.entries(next.dmgBy?.[uid] || {})) record(game, { type: 'hurtBy', uid, pid, n: k }); } // hurtBy: by whose sources (Phyrexian Obliterator)
    delete c.hurt;
    for (const [pid, n] of Object.entries(next.lifelink)) { const t = game.playerById(pid); if (t && !t.lost) t.life += lifeGained(game, pid, n); }
    inklings(game, next.inkshield);
    for (const x of next.palmed || []) palmed(game, x.pid, x.uid, x.n);
    // toxic N: combat damage to a player also gives them N poison counters ({ toxic: n } in the creature's script)
    for (const d of next.bySource || []) { const x = game.objects.get(d.uid), tox = x ? toxicOf(game, x) : 0, t = game.playerById(d.player); if (tox > 0 && t && !t.lost) t.poison = (t.poison || 0) + playerCountersAfter(game, x.controller, tox, d.player); }
    // infect: the damage to players was poison counters
    for (const [pid, n] of Object.entries(next.infect || {})) { const t = game.playerById(pid); if (t && !t.lost) t.poison = (t.poison || 0) + playerCountersAfter(game, game.turn.active, n, pid); }
    millInstead(game, next.mill); // Undead Alchemist, The Mindskinner
    for (const [pid, by] of Object.entries(next.cmd)) {
      const t = game.playerById(pid);
      if (t) for (const [cid, n] of Object.entries(by)) t.commanderDamage[cid] = (t.commanderDamage[cid] || 0) + n;
    }
    // "Whenever ~ deals combat damage to a player"; and the monarch passes to whoever hit them
    for (const d of next.dealers || []) { const x = game.objects.get(d.uid); if (x && d.n > 0) x.everDealt = true; } // "hasn't dealt damage yet"
    for (const d of next.dealers || []) record(game, { type: 'combatDamageDealt', uid: d.uid, controller: d.controller, n: d.n });
    // a creature dealt damage to a player or planeswalker (Vraska, Swarm's Eminence; her Assassin)
    for (const h of next.hits || []) record(game, { type: 'creatureHits', ...h, combat: true });
    // "Whenever one or more creatures you control deal combat damage to a player" (Jace, Cunning Castaway): once per controller
    for (const pid of new Set((next.bySource || []).map((d) => d.controller))) record(game, { type: 'combatDamagePlayers', controller: pid, uids: [...new Set((next.bySource || []).filter((d) => d.controller === pid).map((d) => d.uid))] });
    // freerunning: "if you dealt combat damage to a player this turn with an Assassin or commander"
    for (const d of next.bySource || []) { const x = game.objects.get(d.uid); if (x && game.turn && (x.isCommander || /\bAssassin\b/.test(characteristics(game, x).type))) (game.turn.assassinHit ||= {})[d.controller] = true; }
    // "Whenever ~ deals combat damage to a creature"
    for (const [uid, from] of Object.entries(next.srcBy || {})) for (const src of new Set(from)) record(game, { type: 'combatDamageCreature', uid, source: src });
    if (next.bySource?.length) record(game, { type: 'combatDamageHits', monarch: game.monarch, hits: next.bySource.map((d) => ({ uid: d.uid, controller: d.controller, player: d.player, n: d.n, snap: game.objects.get(d.uid) })) });
    for (const d of next.bySource || []) {
      noteDamage(game, d.controller, d.player, game.objects.get(d.uid), d.n);
      record(game, { type: 'combatDamagePlayer', uid: d.uid, controller: d.controller, player: d.player, n: d.n });
      // who this creature hit this turn (Steel Hellkite: "whose controller was dealt combat damage by this creature this turn")
      const hitter = game.objects.get(d.uid);
      if (hitter) { if (hitter.hitTurn !== game.turn?.number) { hitter.hitTurn = game.turn?.number; hitter.hitPlayers = []; } if (!hitter.hitPlayers.includes(d.player)) hitter.hitPlayers.push(d.player); }
      // who each named creature has hit this game ("each opponent dealt combat damage this game by a creature named …")
      const nm = game.cardName(game.objects.get(d.uid));
      if (nm) { const hit = ((game.hitByName ||= {})[nm] ||= []); if (!hit.includes(d.player)) hit.push(d.player); }
      if (game.turn?.monarchOnDamage?.[d.controller] && game.monarch !== d.controller && d.controller !== d.player) { // Forth Eorlingas!
        game.monarch = d.controller; monarchChanged(game);
        game.emit('monarch', { pid: d.controller, text: `${game.playerName(d.controller)} becomes the monarch (Forth Eorlingas!).` }, { by: null, manual: false });
      } else if (game.monarch === d.player && d.controller !== d.player) {
        game.monarch = d.controller; monarchChanged(game);
        game.emit('monarch', { pid: d.controller, text: `${game.playerName(d.controller)} becomes the monarch.` }, { by: null, manual: false });
      }
      // the initiative: combat damage to the player who has it, and the attacking player takes it
      if (game.initiative === d.player && d.controller !== d.player) takeInitiativeNow(game, d.controller);
    }
    const ll = Object.entries(next.lifelink).map(([pid, n]) => `${game.playerName(pid)} gains ${n} (lifelink)`);
    if (ll.length) extra = ` ${ll.join(', ')}.`;
  }
  c.damage = {
    mode: first ? mode : prev.mode,
    players: { ...next.players }, creatures: { ...next.creatures }, permanents: { ...nextPerm }, ...((first ? next.wither : prev.wither) && { wither: { ...(first ? next.wither : prev.wither) } }),
    lifelink: first ? (mode === 'auto' ? next.lifelink : {}) : prev.lifelink,
    cmd: first ? (mode === 'auto' ? next.cmd : {}) : prev.cmd,
    deathtouch: (first ? next.deathtouch || [] : prev.deathtouch).filter((u) => next.creatures[u] > 0),
    final: false,
  };
  const how = first && mode === 'auto' && game.turn?.preventCombat ? 'Combat damage (all of it prevented this turn)' : first ? (mode === 'auto' ? 'Combat damage (worked out automatically)' : `Combat damage (assigned by ${p.name})`) : `${p.name} adjusted combat damage`;
  const life = Object.keys(next.players).map((pid) => `${game.playerName(pid)} at ${game.playerById(pid).life}`).join(', ');
  game.emit('combatDamage', { damage: c.damage, adjusted: !first, text: `${how}: ${totalLine(game, c.damage)}.${extra}${life ? ` Life: ${life}.` : ''}` }, { by: p.id });
  // A player brought to 0 life (or lethal commander damage) loses now, and the damage is final.
  const lethal = game.mode?.commanderDamage;
  for (const t of game.players) {
    if (t.lost) continue;
    if (cantLose(game, t)) continue;
    const reason = t.life <= 0 ? 'life' : lethal && Object.values(t.commanderDamage).some((n) => n >= lethal) ? 'commanderDamage' : null;
    if (!reason) continue;
    c.damage.final = true;
    game.emit('eliminated', { pid: t.id, reason, text: `${t.name} ${reason === 'life' ? 'is at 0 or less life' : `has taken ${lethal} or more commander damage`} and loses the game.` }, { by: null, manual: false });
    t.lossReason = reason;
    playerLeaves(game, t, reason);
    if (game.phase !== 'playing') return;
  }
}

// ---------- actions ----------
const opponentsOf = (game, pid) => game.players.filter((x) => x.id !== pid && !x.lost);
function requireActive(game, p) {
  if (game.turn.active === p.id) return;
  const a = game.playerById(game.turn.active);
  if (a && isAway(a)) return;
  throw new GameError('Only the attacking player can do that');
}
function battlefieldObj(game, uid) {
  const o = typeof uid === 'string' ? game.objects.get(uid) : null;
  if (!o) throw new GameError('That card is no longer there');
  if (o.zone !== 'battlefield') throw new GameError('That card is not on the battlefield');
  return o;
}
const waitingOn = (game) => (game.combat?.defenders || []).filter((pid) => !game.combat.blocksDone.includes(pid) && !game.playerById(pid)?.lost && !isAway(game.playerById(pid)));

// Declare attackers: done in the declare attackers step, then confirmed with declareAttackers. `force`
// skips the checks (a card the engine doesn't understand); the log says so.
// What the attackers chosen so far cost their player (Propaganda, Ghostly Prison): { tax, taxed: ['{2} to attack Bo'], pay: how it
// would be paid, or null if it can't be }
export function attackTax(game, p) {
  const all = game.zones.battlefield.map((u) => game.objects.get(u)).filter((o) => o.controller === p.id && o.attacking), atk = all.filter((o) => !o.attackPerm);
  let tax = 0, pips = '';
  const taxed = [];
  for (const pid of new Set(atk.map((o) => o.attacking))) {
    if (!game.playerById(pid)) continue;
    const each = staticsOf(game, pid).reduce((n, st) => n + (typeof st.attackTax === 'object' ? countOf(game, st.attackTax.forEach, { controller: pid, source: st.source }) : st.attackTax || 0), 0); // forEach: Sphere of Safety
    // "Each creature with one or more counters on it can't attack you … unless its controller pays {X}, where X is the number of counters on that creature." (Nils)
    const mine = atk.filter((o) => o.attacking === pid), k = mine.length, per = staticsOf(game, pid).filter((st) => st.attackTaxCounters).length * mine.reduce((n, o) => n + Object.values(o.counters || {}).reduce((a, b) => a + b, 0), 0);
    if (!each && !per) continue;
    tax += each * k + per;
    taxed.push(`{${each * k + per}} to attack ${game.playerName(pid)}`);
  }
  for (const pid of new Set(all.map((o) => o.attacking))) { const own = game.playerById(pid) ? attackPips(game, pid, all) : ''; if (own) { pips += own; taxed.push(`${own} to attack ${game.playerName(pid)}`); } } // Norn's Annex
  const pay = tax || pips ? solve(parseCost(`${tax ? `{${tax}}` : ''}${pips}`), { pool: poolFor(game, p), sources: sourcesFor(game, manaSources(game, p.id), null), life: p.life, x: 0 }) : null;
  return { tax, pips, taxed, pay };
}
function attack(game, p, a) {
  const o = battlefieldObj(game, a.uid);
  const force = !!a.force;
  // attacking a planeswalker or battle (`at`): the defending player is its controller or protector
  let perm = null;
  if (a.at != null) {
    perm = battlefieldObj(game, a.at);
    const d = defenderOf(game, perm);
    if (!d) throw new GameError(`${game.cardName(perm)} can't be attacked: it isn't a planeswalker or a battle with a protector`);
    if (d === o.controller) throw new GameError(isBattle(game, perm) && !isPlaneswalker(game, perm) ? `You protect ${game.cardName(perm)}, so your creatures can't attack it` : `A creature can't attack its controller's planeswalker`);
    if (!force && jaceGuarded(game, perm)) throw new GameError(`You didn't pay to attack ${game.cardName(perm)} this turn`);
    if (!force && outOfReach(game, perm)) throw new GameError(`${game.cardName(perm)} can't be attacked while it's attached to a creature`);
    if (a.target != null && a.target !== d) throw new GameError(`${game.cardName(perm)} belongs to ${game.playerName(d)}'s side`);
    a = { ...a, target: d };
  }
  if (a.target != null) {
    const t = game.playerById(a.target);
    if (!t || t.lost) throw new GameError('No such player in the game');
    if (t.id === o.controller) throw new GameError('A creature cannot attack its controller');
  }
  const c = game.combat;
  if (!force) {
    if (o.controller !== p.id) throw new GameError('You can only attack with your own creatures');
    if (game.turn.active !== p.id) throw new GameError('You can only attack on your own turn');
    if (game.turn.step !== 'attackers' || !c) throw new GameError('Attackers are chosen in the declare attackers step');
    if (c.declared) throw new GameError('Attackers have already been declared');
    if (a.target != null) { const why = cantAttack(game, o, a.target); if (why) throw new GameError(`${game.cardName(o)} can't attack: ${why}`); }
    if ((o.cantAttackOwner || scriptOf(game, o)?.cantAttackOwner) && a.target === o.owner) throw new GameError(`${game.cardName(o)} can't attack its owner`); // Elrond of the White Council
    // Champions of Minas Tirith: "If they don't [pay], they can't attack you this combat."
    if (a.target != null && game.turn?.cantAttackThisCombat?.includes(a.target)) throw new GameError(`You didn't pay for Champions of Minas Tirith, so you can't attack ${game.playerName(a.target)} this combat`);
  }
  let target = a.target ?? null;
  if (target === undefined) target = null;
  o.attacking = target;
  o.attackPerm = target && perm ? perm.uid : null;
  if (!target) { o.blocked = false; for (const b of game.objects.values()) if (blocksOf(b).includes(o.uid)) stopBlocking(b, o.uid); }
  const note = force ? ' (by hand, ignoring the rules)' : '';
  game.emit('attack', { uid: o.uid, target, ...(o.attackPerm && { at: o.attackPerm }), text: target ? `${game.cardName(o)} attacks ${perm ? permLabel(game, perm) : game.playerName(target)}${note}.` : `${game.cardName(o)} is no longer attacking${note}.` }, { by: p.id });
}

// Goad (rule 701.15): a goaded creature attacks each combat if able, and attacks a player other than
// one who goaded it if able, until that player's next turn (turns.js clears it). A required attack
// that would cost something (Propaganda) isn't required. Null when the attackers chosen are fine.
// Who goads it: a goad effect until their next turn, or an Aura that says "Enchanted creature … is goaded".
// p.lure = { uid, after }: that player's creatures attack the permanent (a planeswalker) during their next turn
export function activeLure(game, pid) {
  const lu = game.playerById(pid)?.lure;
  if (!lu) return null;
  const o = game.objects.get(lu.uid);
  const n = game.turn?.number ?? 0;
  if (!o || o.zone !== 'battlefield' || (lu.on != null && lu.on !== n)) { if (lu.on != null && lu.on !== n) delete game.playerById(pid).lure; return null; }
  if (game.turn?.active !== pid || n <= lu.after) return null;
  lu.on = n;
  return lu;
}
// goadLinks: "goaded for as long as you control Kang" ({ src, pid })
export const goadersOf = (game, o) => [...new Set([...(o.goadedBy || []), ...(o.goadedForever || []), ...(characteristics(game, o).goaders || []), ...(o.goadLinks || []).filter((l) => { const s = game.objects.get(l.src); return s?.zone === 'battlefield' && s.controller === l.pid; }).map((l) => l.pid)])];
// What each blocker costs its controller now (Archangel of Tithes attacking), and how to pay for n of them (null: they can't)
const blockToll = (game) => staticsOf(game, game.turn.active).reduce((n, s) => n + (s.blockTax || 0), 0);
const payBlocks = (game, p, n) => solve(parseCost(`{${n}}`), { pool: poolFor(game, p), sources: sourcesFor(game, manaSources(game, p.id), null), life: p.life, x: 0 });
// { each, most }: the most blockers they can pay for; null when blocking is free
export function blockCostFor(game, p) {
  const each = blockToll(game), n = each && game.zones.battlefield.filter((u) => { const o = game.objects.get(u); return o.controller === p.id && isCreature(game, o); }).length;
  if (!each) return null;
  let most = 0;
  while (most < n && payBlocks(game, p, each * (most + 1))) most += 1;
  return { each, most };
}
export function goadProblem(game, pid) {
  const opps = opponentsOf(game, pid).map((x) => x.id);
  // An attack that costs something, or that the player gave up the right to make (Champions of Minas Tirith), isn't required.
  const barred = (t) => !!game.turn?.cantAttackThisCombat?.includes(t);
  const taxed = (t) => barred(t) || staticsOf(game, t).some((st) => st.attackTax || st.attackTaxPips || st.attackTaxCounters);
  // "During target opponent's next turn, creatures that player controls attack Gideon Jura if able"
  const lure = activeLure(game, pid);
  if (lure && !barred(game.objects.get(lure.uid).controller)) for (const uid of game.zones.battlefield) {
    const o = game.objects.get(uid);
    if (lure.only && !lure.only.includes(uid)) continue;
    if (o.controller !== pid || !isCreature(game, o) || o.attackPerm === lure.uid || (!o.attacking && cantAttack(game, o))) continue;
    return `${game.cardName(o)} must attack ${game.cardName(game.objects.get(lure.uid))} this turn`;
  }
  for (const uid of game.zones.battlefield) {
    const o = game.objects.get(uid);
    const goaders = o.controller === pid ? goadersOf(game, o) : [];
    // "~ attacks each combat if able" (Juggernaut): at anyone, unless attacking would cost something
    // Territorial Hellkite: "This creature attacks that player this combat if able" (o.mustAttack, effects-decks.js)
    const ma = o.controller === pid && (o.mustAttack?.turn === game.turn?.number || late.hunts(game, o)) && !goaders.length ? (late.hunts(game, o) || o.mustAttack.player) : null;
    if (ma && !keptFrom(game, o).includes(ma) && o.attacking !== ma && !game.playerById(ma)?.lost && !taxed(ma) && (o.attacking || !cantAttack(game, o))) return `${game.cardName(o)} attacks ${game.playerName(ma)} this combat if able`;
    if (!goaders.length && o.controller === pid && !o.attacking && hasKeyword(game, o, 'attacksEachCombat') && !cantAttack(game, o) && opps.some((t) => !taxed(t) && !keptFrom(game, o).includes(t))) return `${game.cardName(o)} attacks each combat if able`;
    if (!goaders.length || !isCreature(game, o)) continue;
    const open = opps.filter((t) => !keptFrom(game, o).includes(t)); // a vow keeps it off some of them, goaded or not
    const others = open.filter((t) => !goaders.includes(t));
    const allowed = (others.length ? others : open).filter((t) => !taxed(t));
    const names = (list) => list.map((t) => game.playerName(t)).join(' or ');
    // attacking a planeswalker or battle isn't attacking a player (rule 701.15b)
    if (!o.attacking || o.attackPerm) {
      if (!allowed.length || (!o.attacking && cantAttack(game, o))) continue;
      return `${game.cardName(o)} is goaded: it must attack ${names(allowed)} this combat`;
    }
    if (others.length && !others.includes(o.attacking) && allowed.some((t) => others.includes(t))) return `${game.cardName(o)} is goaded by ${names(goaders)}: it must attack ${names(allowed.filter((t) => others.includes(t)))} instead`;
  }
  return null;
}
export const goadedTargets = (game, o) => {
  const opps = opponentsOf(game, o.controller).map((x) => x.id).filter((t) => !keptFrom(game, o).includes(t));
  const goaders = goadersOf(game, o);
  const others = opps.filter((t) => !goaders.includes(t));
  return others.length ? others : opps;
};

function declareAttackers(game, p) {
  requireActive(game, p);
  const c = game.combat;
  if (game.turn.step !== 'attackers' || !c) throw new GameError('Attackers are declared in the declare attackers step');
  if (c.declared) throw new GameError('Attackers have already been declared');
  const atk = game.zones.battlefield.map((u) => game.objects.get(u)).filter((o) => o.attacking);
  // an away player's turn goes by without their goaded creatures (nobody is there to declare them)
  const goad = p.id === game.turn.active && !isAway(p) && goadProblem(game, p.id);
  if (goad) throw new GameError(goad);
  // "This creature can't attack alone." (Bonded Construct)
  if (atk.length === 1 && ruleOf(game, atk[0], 'cantAttackAlone') && !atk[0].forcedAttack) throw new GameError(`${game.cardName(atk[0])} can't attack alone`);
  // "No more than one creature can attack The Eternal Wanderer each combat": { static: [{ oneAttacker: true }] }
  for (const pw of new Set(atk.map((o) => o.attackPerm).filter(Boolean))) {
    const t = game.objects.get(pw);
    if (t && (scriptOf(game, t)?.static || []).some((s) => s.oneAttacker) && atk.filter((o) => o.attackPerm === pw).length > 1) throw new GameError(`No more than one creature can attack ${game.cardName(t)} each combat`);
  }
  // Propaganda, Ghostly Prison: {N} for each creature attacking that player, paid now or no attack
  const { tax, pips, taxed, pay } = attackTax(game, p);
  let paidTax = '';
  if (tax || pips) {
    if (!pay) throw new GameError(`Attacking costs ${taxed.join(' and ')}: not enough mana. Take some attackers back.`);
    applyPayment(game, p, pay);
    paidTax = ` ${p.name} paid ${taxed.join(' and ')}.`;
  }
  c.declared = true;
  // what each of its creatures attacked in this combat (Territorial Hellkite: "that this creature didn't attack during your last combat")
  for (const u of game.zones.battlefield) { const o = game.objects.get(u); if (o.controller === p.id && isCreature(game, o)) o.lastCombat = o.attacking && !o.attackPerm ? o.attacking : null; }
  if (!atk.length) {
    game.emit('declareAttackers', { uids: [], text: `${p.name} attacks with nothing: no blockers or combat damage this turn.` }, { by: p.id });
    goToStep(game, 'endCombat'); // rule 508.8
    return;
  }
  for (const o of atk) if (!hasKeyword(game, o, 'vigilance')) o.tapped = true;
  for (const o of atk) { o.temp.attacked = true; o.temp.attacks = (o.temp.attacks || 0) + 1; delete o.temp.becameBlocked; } // "creatures that attacked this turn", "for the first time each turn"
  for (const o of atk) record(game, { type: 'attack', uid: o.uid, defender: o.attacking, ...(o.attackPerm && { defenderPerm: o.attackPerm }), controller: o.controller });
  // "if they were attacked this turn by an Assassin you controlled" (Ramses)
  if (game.turn) for (const o of atk) if (!o.attackPerm && /\bAssassin\b/.test(characteristics(game, o).type)) ((game.turn.assassinAt ||= {})[o.attacking] ||= []).push(o.controller);
  if (game.turn) game.turn.attackedWith = (game.turn.attackedWith || 0) + atk.length;
  // "the number of opponents you attacked this turn" (Battlefront): the players themselves, not their planeswalkers
  if (game.turn) (game.turn.attackedPlayers ||= {})[p.id] = [...new Set([...(game.turn.attackedPlayers[p.id] || []), ...atk.filter((o) => !o.attackPerm).map((o) => o.attacking)])];
  if (game.turn && atk.some((o) => o.isCommander)) (game.turn.commanderAttacked ||= {})[p.id] = true; // "during any turn you attacked with a commander" (Neriv) // "if you attacked with three or more creatures this turn"
  record(game, { type: 'attackers', controller: p.id, uids: atk.map((o) => o.uid) }); // "whenever you attack"
  c.defenders = [...new Set(atk.map((o) => o.attacking))];
  const at = (o) => { const t = o.attackPerm && game.objects.get(o.attackPerm); return t ? game.cardName(t) : game.playerName(o.attacking); };
  const by = [...new Set(atk.map((o) => o.attackPerm || o.attacking))].map((key) => { const list = atk.filter((o) => (o.attackPerm || o.attacking) === key); return `${list.map((o) => game.cardName(o)).join(', ')} at ${at(list[0])}`; });
  noteAttack(game, p.id, atk.length);
  game.emit('declareAttackers', { uids: atk.map((o) => o.uid), text: `${p.name} attacks with ${plural(atk.length, 'creature')}: ${by.join('; ')}.${paidTax}` }, { by: p.id });
  goToStep(game, 'blockers');
}

// A defending player assigns one of their creatures to block an attacker (attacker null: stop blocking).
function block(game, p, a) {
  const c = game.combat;
  const o = battlefieldObj(game, a.uid);
  const force = !!a.force;
  if (o.controller !== p.id) throw new GameError('You can only block with your own creatures');
  if (game.zones.stack.length) throw new GameError('Wait for the stack to resolve before blocking');
  if (game.turn.step !== 'blockers' || !c?.declared) throw new GameError('Blockers are chosen in the declare blockers step');
  if (!c.defenders.includes(p.id)) throw new GameError('Nothing is attacking you');
  if (c.blocksDone.includes(p.id)) throw new GameError('You have already declared your blockers');
  if (a.attacker == null) {
    o.blocking = null;
    return game.emit('block', { uid: o.uid, attacker: null, text: `${game.cardName(o)} is no longer blocking.` }, { by: p.id });
  }
  const at = battlefieldObj(game, a.attacker);
  if (at.attacking !== p.id) throw new GameError(`${game.cardName(at)} is not attacking you`);
  if (!force) { const why = cantBlock(game, o, at); if (why) throw new GameError(`${game.cardName(o)} can't block ${game.cardName(at)}: ${why}`); }
  if (o.blocking && !blocksOf(o).includes(at.uid) && canBlockMore(game, o)) o.blockingToo = [...(o.blockingToo || []), at.uid];
  else if (!blocksOf(o).includes(at.uid)) { o.blocking = at.uid; o.blockingToo = []; }
  o.blockOrder = ++c.blockSeq;
  game.emit('block', { uid: o.uid, attacker: at.uid, text: `${game.cardName(o)} blocks ${game.cardName(at)}${force ? ' (by hand, ignoring the rules)' : ''}.` }, { by: p.id });
}

function declareBlockers(game, p, a) {
  const c = game.combat;
  if (game.turn.step !== 'blockers' || !c?.declared) throw new GameError('Blockers are declared in the declare blockers step');
  if (!c.defenders.includes(p.id)) throw new GameError('Nothing is attacking you');
  if (c.blocksDone.includes(p.id)) throw new GameError('You have already declared your blockers');
  if (game.turn.blockPlan && !a.force) followPlan(game, p); // "You choose which creatures block this turn and how" (effects-loaded.js)
  const mine = game.zones.battlefield.map((u) => game.objects.get(u)).filter((o) => o.controller === p.id && o.blocking);
  if (!a.force && !game.turn.blockPlan) {
    for (const at of game.zones.battlefield.map((u) => game.objects.get(u)).filter((o) => o.attacking === p.id)) {
      const n = mine.filter((b) => blocksOf(b).includes(at.uid)).length;
      if (n === 1 && hasKeyword(game, at, 'menace')) throw new GameError(`${game.cardName(at)} has menace: block it with two or more creatures, or not at all`);
      // "This creature can't be blocked by more than one creature." (Charging Rhino): a static's maxBlockedBy
      const most = staticsOf(game, at.controller).filter((s) => s.maxBlockedBy && matches(game, s.filter, at, { controller: at.controller, source: s.source })).reduce((x, s) => Math.min(x, s.maxBlockedBy), Infinity);
      if (n > most) throw new GameError(`${game.cardName(at)} can't be blocked by more than ${most === 1 ? 'one creature' : `${most} creatures`}`);
      if (n > 0 && n < 3 && /can't be blocked except by three or more creatures/.test(characteristics(game, at).text || '')) throw new GameError(`${game.cardName(at)} can be blocked only by three or more creatures`);
    }
  }
  if (!a.force && !game.turn.blockPlan) { const why = blockProblem(game, p, mine); if (why) throw new GameError(why); }
  // "As long as this creature is attacking, creatures can't block unless their controller pays {1} for each of those creatures." (Archangel of Tithes)
  const toll = a.force ? 0 : mine.length * blockToll(game);
  if (toll) {
    const pay = payBlocks(game, p, toll);
    if (!pay) throw new GameError(`Blocking costs {${toll}} here ({${toll / mine.length}} for each blocker)`);
    applyPayment(game, p, pay);
  }
  c.blocksDone.push(p.id);
  const pairs = mine.flatMap((b) => blocksOf(b).map((u, i) => [b, game.objects.get(u), i])).filter(([, at]) => at);
  for (const [, at] of pairs) at.blocked = true;
  // "a creature that blocked or was blocked by a legendary creature this turn" (You Cannot Pass!)
  const legend = (o) => /\bLegendary\b/.test(characteristics(game, o).type);
  for (const [b, at] of pairs) { const t = (game.turn.blockedWithLegend ||= {}); if (legend(at)) t[b.uid] = true; if (legend(b)) t[at.uid] = true; }
  for (const [b, at, i] of pairs) record(game, { type: 'block', uid: b.uid, controller: b.controller, attacker: at.uid, ...(i && { more: true }) }); // "whenever ~ blocks" (once, however many: `more`)
  unblockedNow(game, p.id);
  const text = mine.length
    ? `${p.name} blocks: ${pairs.map(([b, at]) => `${game.cardName(b)} blocks ${game.cardName(at)}`).join(', ')}.`
    : `${p.name} doesn't block.`;
  game.emit('declareBlockers', { pid: p.id, uids: mine.map((b) => b.uid), text }, { by: p.id });
}

// "Whenever ~ attacks and isn't blocked" (Crypt Cobra): each attacker at this defender that nobody blocked
function unblockedNow(game, pid) {
  for (const u of game.zones.battlefield) {
    const o = game.objects.get(u);
    if (o?.attacking === pid && !o.blocked) record(game, { type: 'attackUnblocked', uid: o.uid, controller: o.controller, defender: pid, player: pid });
  }
}
// A defender with no creature that can block and nothing to cast is done blocking without a prompt.
export function noBlockers(game, p) {
  const c = game.combat;
  if (!c?.declared || !c.defenders.includes(p.id) || c.blocksDone.includes(p.id)) return;
  c.blocksDone.push(p.id);
  unblockedNow(game, p.id);
  game.emit('declareBlockers', { pid: p.id, uids: [], auto: true, text: `${p.name} has nothing that can block.` }, { by: null, manual: false });
}

// Combat damage. From declare blockers (the attacking player, once every defender has blocked) it is
// always worked out by the engine. In the damage step, before it ends and while nobody has lost to
// it, any player may send `assign` (the numbers each player and creature should have taken) to adjust.
// An `assign` sent with the first deal is checked first, then applied on top as an adjustment.
function combatDamage(game, p, a) {
  const c = game.combat;
  if (!c?.declared) throw new GameError('There is no combat damage to deal');
  if (game.turn.step === 'blockers') {
    requireActive(game, p);
    const waiting = waitingOn(game);
    if (waiting.length) throw new GameError(`Waiting for ${waiting.map((pid) => game.playerName(pid)).join(' and ')} to declare blockers`);
    const adjust = a.assign == null ? null : readAssign(game, a.assign);
    goToStep(game, 'damage');
    applyDamage(game, p, autoDamage(game), { mode: 'auto', first: true });
    if (adjust && game.phase === 'playing' && !c.damage.final) applyDamage(game, p, adjust, { mode: 'auto', first: false });
    return;
  }
  if (game.turn.step !== 'damage') throw new GameError('Combat damage is dealt in the combat damage step');
  if (c.damage?.final) throw new GameError('That combat damage is final');
  if (c.damage && a.assign == null) throw new GameError('Give the damage to adjust');
  const adjust = a.assign == null ? null : readAssign(game, a.assign);
  if (!c.damage) { // the damage step with nothing dealt yet: work it out first
    applyDamage(game, p, autoDamage(game), { mode: 'auto', first: true });
    if (!adjust || game.phase !== 'playing' || c.damage.final) return;
  }
  applyDamage(game, p, adjust, { mode: 'auto', first: false });
}

// Moving on from a combat step with the Next step button does what the step is waiting for.
export function combatNextStep(game, p) {
  const c = game.combat;
  if (!c) return false;
  if (game.turn.step === 'attackers' && !c.declared) { declareAttackers(game, p); return true; }
  if (game.turn.step === 'blockers' && c.declared) {
    const waiting = waitingOn(game);
    if (waiting.length) throw new GameError(`Waiting for ${waiting.map((pid) => game.playerName(pid)).join(' and ')} to declare blockers`);
    combatDamage(game, p, {});
    return true;
  }
  return false;
}

export const COMBAT = { attack, declareAttackers, block, declareBlockers, combatDamage };
export const combatWaitingOn = waitingOn;
