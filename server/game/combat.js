// Combat (pulled forward from M2): declaring attackers and blockers with the rules checked, then
// combat damage, either worked out by the engine or assigned by hand, and adjustable until the damage
// step ends. Creatures with lethal damage die when it does.
//
// game.combat (null outside combat):
//   { declared, defenders: [pid], blocksDone: [pid], blockSeq,
//     damage: null | { mode: 'auto' | 'manual', players: { pid: n }, creatures: { uid: n },
//                      lifelink: { pid: n }, cmd: { pid: { cid: n } }, deathtouch: [uid], final } }
// On objects: attacking (the player attacked), blocking (the attacker's uid), blockOrder (when it
// blocked: the attacker deals damage to its blockers in that order), blocked (stays true once blocked).
import { GameError } from './errors.js';
import { moveObject } from './zones.js';
import { goToStep, playerLeaves, isAway } from './turns.js';

const MAX_DAMAGE = 999;
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

// ---------- what a creature is ----------
function faceOf(game, o) {
  const card = game.card(o.card);
  const f = card?.faces?.[o.face || 0];
  return { card, type: (f?.type && card.layout !== 'split' ? f.type : card?.type) || o.token?.types || '', pt: o.token?.pt || f?.pt || card?.pt || null, keywords: card?.keywords || [], text: o.token?.text || '' };
}
export const isCreature = (game, o) => /\bCreature\b/.test(faceOf(game, o).type);

// Keywords from the card, until-end-of-turn changes (the P/T dialog) and a token's text.
export function keywordsOf(game, o) {
  const f = faceOf(game, o);
  const set = new Set([...f.keywords, ...(o.temp?.keywords || [])].map((k) => String(k).toLowerCase()));
  for (const k of ['flying', 'reach', 'haste', 'vigilance', 'trample', 'deathtouch', 'lifelink', 'first strike', 'double strike', 'menace', 'defender']) {
    if (new RegExp(`(^|[\\s,.])${k}([\\s,.]|$)`, 'i').test(f.text)) set.add(k);
  }
  return set;
}
export const hasKeyword = (game, o, k) => keywordsOf(game, o).has(k);

const num = (v) => (/^-?\d+$/.test(String(v)) ? Number(v) : null);
// Power and toughness now: printed (or a token's), replaced by an until-end-of-turn P/T, plus counters.
// A star or other non-number counts as unknown (null): the damage panel lets the table fix it.
export function ptOf(game, o) {
  const base = faceOf(game, o).pt;
  let [p, t] = o.temp?.pt ? o.temp.pt : (base ? base.map(num) : [null, null]);
  const plus = (o.counters?.['+1/+1'] || 0) - (o.counters?.['-1/-1'] || 0);
  if (p != null) p += plus;
  if (t != null) t += plus;
  return { power: p, toughness: t };
}

// Why a creature can't attack right now (null: it can). Unknown cards fall back on `force`.
export function cantAttack(game, o) {
  if (o.zone !== 'battlefield') return 'it is not on the battlefield';
  if (!isCreature(game, o)) return 'it is not a creature';
  if (o.tapped) return 'it is tapped';
  if (hasKeyword(game, o, 'defender')) return 'it has defender';
  if (o.summoningSick && !hasKeyword(game, o, 'haste')) return 'it has summoning sickness';
  return null;
}
function cantBlock(game, o, attacker) {
  if (o.zone !== 'battlefield') return 'it is not on the battlefield';
  if (!isCreature(game, o)) return 'it is not a creature';
  if (o.tapped) return 'it is tapped';
  if (attacker && hasKeyword(game, attacker, 'flying') && !hasKeyword(game, o, 'flying') && !hasKeyword(game, o, 'reach')) return `${game.cardName(attacker)} has flying`;
  return null;
}

// ---------- lifecycle (called from turns.js) ----------
export function beginCombat(game) {
  game.combat = { declared: false, defenders: [], blocksDone: [], blockSeq: 0, damage: null };
}

// Leaving the damage step: creatures with lethal damage die (rule 704.5g/h), and the damage is final.
export function leaveDamageStep(game) {
  const d = game.combat?.damage;
  if (!d || d.final) { if (d) d.final = true; return; }
  d.final = true;
  const dead = [];
  for (const uid of Object.keys(d.creatures)) {
    const o = game.objects.get(uid);
    if (!o || o.zone !== 'battlefield' || !isCreature(game, o)) continue;
    const { toughness } = ptOf(game, o);
    const lethal = (toughness != null && (toughness <= 0 || o.damage >= toughness)) || (d.deathtouch.includes(uid) && o.damage > 0);
    if (lethal) dead.push(o);
  }
  if (!dead.length) return;
  const names = dead.map((o) => game.cardName(o));
  for (const o of dead) moveObject(game, o, 'graveyard', { by: null, quiet: true });
  game.emit('dies', { uids: dead.map((o) => o.uid), text: `${names.join(', ')} ${dead.length === 1 ? 'dies' : 'die'} from combat damage.` }, { by: null, manual: false });
}

export function endCombat(game) {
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
export function autoDamage(game) {
  const atk = [], blockersOf = new Map();
  for (const uid of game.zones.battlefield) {
    const o = game.objects.get(uid);
    if (o.attacking) { atk.push(o); blockersOf.set(o.uid, []); }
  }
  for (const uid of game.zones.battlefield) {
    const o = game.objects.get(uid);
    if (o.blocking && blockersOf.has(o.blocking)) blockersOf.get(o.blocking).push(o);
  }
  for (const list of blockersOf.values()) list.sort((a, b) => (a.blockOrder || 0) - (b.blockOrder || 0));
  const all = [...atk, ...[...blockersOf.values()].flat()];
  const kw = new Map(all.map((o) => [o.uid, keywordsOf(game, o)]));
  const out = { players: {}, creatures: {}, lifelink: {}, cmd: {}, deathtouch: [] };
  const taken = new Map(); // damage marked this combat, for lethal maths in the second pass
  const touched = new Set();
  const dealt = (src, n) => { if (n > 0 && kw.get(src.uid).has('lifelink')) out.lifelink[src.controller] = (out.lifelink[src.controller] || 0) + n; };
  const toCreature = (src, o, n) => {
    if (n <= 0) return;
    out.creatures[o.uid] = (out.creatures[o.uid] || 0) + n;
    taken.set(o.uid, (taken.get(o.uid) || 0) + n);
    if (kw.get(src.uid).has('deathtouch')) touched.add(o.uid);
    dealt(src, n);
  };
  const toPlayer = (src, pid, n) => {
    if (n <= 0) return;
    out.players[pid] = (out.players[pid] || 0) + n;
    if (src.isCommander && src.commanderId) { out.cmd[pid] ||= {}; out.cmd[pid][src.commanderId] = (out.cmd[pid][src.commanderId] || 0) + n; }
    dealt(src, n);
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
  for (const pass of passes) {
    const gone = new Set(all.filter(dead).map((o) => o.uid)); // died in the first pass: deal nothing now
    for (const a of atk) {
      if (gone.has(a.uid) || !strikes(a, pass)) continue;
      const power = ptOf(game, a).power || 0;
      if (power <= 0) continue;
      const target = game.playerById(a.attacking);
      const blockers = blockersOf.get(a.uid).filter((b) => !gone.has(b.uid) && b.zone === 'battlefield');
      if (!a.blocked) { if (target && !target.lost) toPlayer(a, target.id, power); continue; }
      if (!blockers.length) { if (kw.get(a.uid).has('trample') && target && !target.lost) toPlayer(a, target.id, power); continue; }
      let left = power;
      blockers.forEach((b, i) => {
        const last = i === blockers.length - 1;
        const n = last && !kw.get(a.uid).has('trample') ? left : Math.min(left, lethalFor(a, b));
        toCreature(a, b, n);
        left -= n;
      });
      if (left > 0 && target && !target.lost) toPlayer(a, target.id, left);
    }
    for (const list of blockersOf.values()) for (const b of list) {
      if (gone.has(b.uid) || !strikes(b, pass)) continue;
      const a = game.objects.get(b.blocking);
      const power = ptOf(game, b).power || 0;
      if (a && !gone.has(a.uid)) toCreature(b, a, power);
    }
  }
  out.deathtouch = [...touched];
  return out;
}

const totalLine = (game, d) => {
  const parts = [
    ...Object.entries(d.players).filter(([, n]) => n).map(([pid, n]) => `${game.playerName(pid)} takes ${n}`),
    ...Object.entries(d.creatures).filter(([, n]) => n).map(([uid, n]) => `${game.objects.get(uid) ? game.cardName(game.objects.get(uid)) : 'a creature'} takes ${n}`),
  ];
  return parts.length ? parts.join(', ') : 'no damage is dealt';
};

// Read a hand-made assignment: { players: { pid: n }, creatures: { uid: n } }, whole numbers 0..999.
function readAssign(game, a) {
  if (!a || typeof a !== 'object' || Array.isArray(a)) throw new GameError('Bad damage assignment');
  const out = { players: {}, creatures: {} };
  for (const [k, list] of [['players', a.players || {}], ['creatures', a.creatures || {}]]) {
    if (typeof list !== 'object' || Array.isArray(list)) throw new GameError('Bad damage assignment');
    const keys = Object.keys(list);
    if (keys.length > 200) throw new GameError('Bad damage assignment');
    for (const id of keys) {
      const n = list[id];
      if (!Number.isInteger(n) || n < 0 || n > MAX_DAMAGE) throw new GameError('Damage is a whole number from 0 to 999');
      if (k === 'players') { const p = game.playerById(id); if (!p || p.lost) throw new GameError('No such player in the game'); }
      else { const o = game.objects.get(id); if (!o || o.zone !== 'battlefield' || !isCreature(game, o)) throw new GameError('Damage goes to creatures on the battlefield'); }
      out[k][id] = n;
    }
  }
  return out;
}

// Deal (or re-deal) combat damage: everything moves by the difference from what was dealt before.
function applyDamage(game, p, next, { mode, first }) {
  const c = game.combat;
  const prev = c.damage || { players: {}, creatures: {}, lifelink: {}, cmd: {}, deathtouch: [] };
  for (const pid of new Set([...Object.keys(prev.players), ...Object.keys(next.players)])) {
    const t = game.playerById(pid);
    if (!t || t.lost) continue;
    t.life -= (next.players[pid] || 0) - (prev.players[pid] || 0);
  }
  for (const uid of new Set([...Object.keys(prev.creatures), ...Object.keys(next.creatures)])) {
    const o = game.objects.get(uid);
    if (!o || o.zone !== 'battlefield') continue;
    o.damage = Math.max(0, o.damage + (next.creatures[uid] || 0) - (prev.creatures[uid] || 0));
  }
  let extra = '';
  if (first && mode === 'auto') {
    for (const [pid, n] of Object.entries(next.lifelink)) { const t = game.playerById(pid); if (t && !t.lost) t.life += n; }
    for (const [pid, by] of Object.entries(next.cmd)) {
      const t = game.playerById(pid);
      if (t) for (const [cid, n] of Object.entries(by)) t.commanderDamage[cid] = (t.commanderDamage[cid] || 0) + n;
    }
    const ll = Object.entries(next.lifelink).map(([pid, n]) => `${game.playerName(pid)} gains ${n} (lifelink)`);
    if (ll.length) extra = ` ${ll.join(', ')}.`;
  }
  c.damage = {
    mode: first ? mode : prev.mode,
    players: { ...next.players }, creatures: { ...next.creatures },
    lifelink: first ? (mode === 'auto' ? next.lifelink : {}) : prev.lifelink,
    cmd: first ? (mode === 'auto' ? next.cmd : {}) : prev.cmd,
    deathtouch: (first ? next.deathtouch || [] : prev.deathtouch).filter((u) => next.creatures[u] > 0),
    final: false,
  };
  const how = first ? (mode === 'auto' ? 'Combat damage (worked out automatically)' : `Combat damage (assigned by ${p.name})`) : `${p.name} adjusted combat damage`;
  const life = Object.keys(next.players).map((pid) => `${game.playerName(pid)} at ${game.playerById(pid).life}`).join(', ');
  game.emit('combatDamage', { damage: c.damage, text: `${how}: ${totalLine(game, c.damage)}.${extra}${life ? ` Life: ${life}.` : ''}` }, { by: p.id });
  // A player brought to 0 life (or lethal commander damage) loses now, and the damage is final.
  const lethal = game.mode?.commanderDamage;
  for (const t of game.players) {
    if (t.lost) continue;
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
function attack(game, p, a) {
  const o = battlefieldObj(game, a.uid);
  const force = !!a.force;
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
    if (a.target != null) { const why = cantAttack(game, o); if (why) throw new GameError(`${game.cardName(o)} can't attack: ${why}`); }
  }
  let target = a.target ?? null;
  if (target === undefined) target = null;
  o.attacking = target;
  if (!target) { o.blocked = false; for (const b of game.objects.values()) if (b.blocking === o.uid) b.blocking = null; }
  const note = force ? ' (by hand, ignoring the rules)' : '';
  game.emit('attack', { uid: o.uid, target, text: target ? `${game.cardName(o)} attacks ${game.playerName(target)}${note}.` : `${game.cardName(o)} is no longer attacking${note}.` }, { by: p.id });
}

function declareAttackers(game, p) {
  requireActive(game, p);
  const c = game.combat;
  if (game.turn.step !== 'attackers' || !c) throw new GameError('Attackers are declared in the declare attackers step');
  if (c.declared) throw new GameError('Attackers have already been declared');
  const atk = game.zones.battlefield.map((u) => game.objects.get(u)).filter((o) => o.attacking);
  c.declared = true;
  if (!atk.length) {
    game.emit('declareAttackers', { uids: [], text: `${p.name} attacks with nothing: no blockers or combat damage this turn.` }, { by: p.id });
    goToStep(game, 'endCombat'); // rule 508.8
    return;
  }
  for (const o of atk) if (!hasKeyword(game, o, 'vigilance')) o.tapped = true;
  c.defenders = [...new Set(atk.map((o) => o.attacking))];
  const by = c.defenders.map((pid) => `${atk.filter((o) => o.attacking === pid).map((o) => game.cardName(o)).join(', ')} at ${game.playerName(pid)}`);
  game.emit('declareAttackers', { uids: atk.map((o) => o.uid), text: `${p.name} attacks with ${plural(atk.length, 'creature')}: ${by.join('; ')}.` }, { by: p.id });
  goToStep(game, 'blockers');
}

// A defending player assigns one of their creatures to block an attacker (attacker null: stop blocking).
function block(game, p, a) {
  const c = game.combat;
  const o = battlefieldObj(game, a.uid);
  const force = !!a.force;
  if (o.controller !== p.id) throw new GameError('You can only block with your own creatures');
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
  o.blocking = at.uid;
  o.blockOrder = ++c.blockSeq;
  game.emit('block', { uid: o.uid, attacker: at.uid, text: `${game.cardName(o)} blocks ${game.cardName(at)}${force ? ' (by hand, ignoring the rules)' : ''}.` }, { by: p.id });
}

function declareBlockers(game, p, a) {
  const c = game.combat;
  if (game.turn.step !== 'blockers' || !c?.declared) throw new GameError('Blockers are declared in the declare blockers step');
  if (!c.defenders.includes(p.id)) throw new GameError('Nothing is attacking you');
  if (c.blocksDone.includes(p.id)) throw new GameError('You have already declared your blockers');
  const mine = game.zones.battlefield.map((u) => game.objects.get(u)).filter((o) => o.controller === p.id && o.blocking);
  if (!a.force) {
    for (const at of game.zones.battlefield.map((u) => game.objects.get(u)).filter((o) => o.attacking === p.id)) {
      const n = mine.filter((b) => b.blocking === at.uid).length;
      if (n === 1 && hasKeyword(game, at, 'menace')) throw new GameError(`${game.cardName(at)} has menace: block it with two or more creatures, or not at all`);
    }
  }
  c.blocksDone.push(p.id);
  for (const b of mine) { const at = game.objects.get(b.blocking); if (at) at.blocked = true; }
  const text = mine.length
    ? `${p.name} blocks: ${mine.map((b) => `${game.cardName(b)} blocks ${game.cardName(game.objects.get(b.blocking))}`).join(', ')}.`
    : `${p.name} doesn't block.`;
  game.emit('declareBlockers', { pid: p.id, uids: mine.map((b) => b.uid), text }, { by: p.id });
}

// Combat damage. From declare blockers (the attacking player, once every defender has blocked): no
// `assign` = worked out by the engine; with `assign` = the numbers given. In the damage step, before
// it ends and while nobody has lost to it, any player may re-send `assign` to adjust.
function combatDamage(game, p, a) {
  const c = game.combat;
  if (!c?.declared) throw new GameError('There is no combat damage to deal');
  if (game.turn.step === 'blockers') {
    requireActive(game, p);
    const waiting = waitingOn(game);
    if (waiting.length) throw new GameError(`Waiting for ${waiting.map((pid) => game.playerName(pid)).join(' and ')} to declare blockers`);
    goToStep(game, 'damage');
    const next = a.assign == null ? autoDamage(game) : readAssign(game, a.assign);
    return applyDamage(game, p, next, { mode: a.assign == null ? 'auto' : 'manual', first: true });
  }
  if (game.turn.step !== 'damage') throw new GameError('Combat damage is dealt in the combat damage step');
  if (c.damage?.final) throw new GameError('That combat damage is final');
  if (a.assign == null) throw new GameError('Give the damage to adjust');
  applyDamage(game, p, readAssign(game, a.assign), { mode: 'manual', first: !c.damage });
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
