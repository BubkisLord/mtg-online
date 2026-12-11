// The effect interpreter (DESIGN.md "Card scripting"): targets chosen on cast and checked again on
// resolve, then each effect run in order. Scripts are data (server/cards/scripts.js); a card without
// one stays manual and the stack resolves it with a "carry out its effect by hand" note.
import { GameError } from './errors.js';
import { moveObject, zoneList, drawCards } from './zones.js';
import { castFaces, maxX, costText, parseCost, taxFor, timingProblem } from './mana.js';
import { SCRIPTS } from '../cards/scripts.js';

// The script for an object as it would be cast (face: which half), or null when it is manual.
export function scriptFor(game, o, face = o?.face || 0) {
  if (!o || o.faceDown || o.token) return null;
  const card = game.card(o.card);
  if (!card) return null;
  const name = castFaces(card)[face]?.name || card.name;
  return SCRIPTS[name] || null;
}

// A spell's type line as it is cast (a face-down spell is a 2/2 creature).
function spellType(game, o) {
  if (o.faceDown) return 'Creature';
  const card = game.card(o.card);
  return castFaces(card)[o.face || 0]?.type ?? o.token?.types?.join(' ') ?? '';
}
const isSpell = (game, src, uid) => uid !== src.uid && game.zones.stack.includes(uid);

// What a target kind accepts. src: the spell doing the targeting (it never targets itself).
const TARGETS = {
  spell: isSpell,
  'spell.creature': (game, src, uid) => isSpell(game, src, uid) && /\bCreature\b/.test(spellType(game, game.objects.get(uid))),
  'spell.noncreature': (game, src, uid) => isSpell(game, src, uid) && !/\bCreature\b/.test(spellType(game, game.objects.get(uid))),
};
const TARGET_WORD = { spell: 'spell', 'spell.creature': 'creature spell', 'spell.noncreature': 'noncreature spell' };

// The one targeted part of a spell's script (v1 scripts have at most one target).
const targetedPart = (script) => script?.spell?.find((part) => part.target) || null;

// Legal targets for this kind, top of the stack first (the pre-selected choice).
export function legalTargets(game, src, kind) {
  const ok = TARGETS[kind];
  if (!ok) return [];
  const pool = kind.startsWith('spell') ? [...game.zones.stack].reverse() : [];
  return pool.filter((uid) => ok(game, src, uid));
}

// On cast: the targets the caster named (checked), or the first legal one. Throws when there is none.
export function chooseTargets(game, o, script, wanted) {
  const part = targetedPart(script);
  if (!part) return null;
  const legal = legalTargets(game, o, part.target);
  const name = castFaces(game.card(o.card))[o.face || 0]?.name || game.cardName(o);
  if (wanted != null) {
    if (!Array.isArray(wanted) || wanted.length !== 1 || typeof wanted[0] !== 'string') throw new GameError('Bad target');
    if (!legal.includes(wanted[0])) throw new GameError(`${name} can't target that`);
    return [wanted[0]];
  }
  if (!legal.length) throw new GameError(`${name} needs a ${TARGET_WORD[part.target] || part.target} to target`);
  return [legal[0]];
}

// One effect. ctx: { src, targets, spellName }. Returns a phrase for the log.
const EFFECTS = {
  // Counter target spell: it leaves the stack for its owner's graveyard (a copy ceases to exist).
  counter(game, ctx) {
    const t = game.objects.get(ctx.targets[0]);
    const name = t.faceDown ? 'a face-down spell' : game.cardName(t);
    const { obj } = moveObject(game, t, 'graveyard', { by: null, quiet: true });
    game.emit('countered', { uid: t.uid, newUid: obj?.uid ?? null, card: t.faceDown ? undefined : t.card, by: ctx.src.controller,
      text: `${game.playerName(t.controller)}'s ${name} was countered by ${ctx.spellName}${obj ? ` and went to ${game.playerName(t.owner)}'s graveyard` : ' (a copy: it ceases to exist)'}.` }, { by: null, manual: false });
    return `countered ${name}`;
  },
  // You gain N life.
  gainLife(game, ctx, n) {
    const p = game.playerById(ctx.src.controller);
    if (!p || p.lost) return null;
    p.life += n;
    game.emit('life', { pid: p.id, delta: n, life: p.life, text: `${p.name} gains ${n} life (${p.life}).` }, { by: null, manual: false });
    return `${p.name} gained ${n} life`;
  },
  // Draw N cards.
  draw(game, ctx, n) {
    const p = game.playerById(ctx.src.controller);
    if (!p || p.lost) return null;
    drawCards(game, p.id, n, { by: null });
    return `${p.name} drew ${n === 1 ? 'a card' : `${n} cards`}`;
  },
  // You may play N additional lands this turn (Explore).
  extraLand(game, ctx, n) {
    const p = game.playerById(ctx.src.controller);
    if (!p || p.lost) return null;
    p.extraLandsThisTurn = (p.extraLandsThisTurn || 0) + n;
    return `${p.name} may play ${n === 1 ? 'an additional land' : `${n} additional lands`} this turn`;
  },
  // Scry N: the controller looks at the top N of their library and chooses top or bottom (the same
  // look the table uses by hand, finished with peekDone). Play goes on while they choose.
  scry(game, ctx, n) {
    const p = game.playerById(ctx.src.controller);
    if (!p || p.lost) return null;
    const uids = zoneList(game, 'library', p.id).slice(0, n);
    if (!uids.length) return null;
    p.peek = { uids, from: 'library', of: p.id, reason: 'scry' };
    game.emit('peek', { pid: p.id, of: p.id, from: 'library', n: uids.length, text: `${p.name} scries ${uids.length}.` }, { by: null, manual: false });
    return `${p.name} scries ${uids.length}`;
  },
};

// Resolve a scripted instant or sorcery on top of the stack: check its targets again, run its
// effects, then it goes to its owner's graveyard. Returns false when the script can't run (cast for
// free with no targets): the stack then leaves it to the table.
export function resolveScripted(game, o, script, spellName) {
  const parts = script.spell || [];
  const part = targetedPart(script);
  if (part && !o.targets?.length) return false;
  const stillLegal = part ? o.targets.filter((uid) => TARGETS[part.target]?.(game, o, uid)) : [];
  const fizzled = !!part && !stillLegal.length;
  const done = [];
  if (!fizzled) {
    for (const p of parts) {
      for (const eff of p.do || []) {
        const [kind] = Object.keys(eff);
        if (!EFFECTS[kind]) throw new Error(`Unknown effect ${kind} in the script for ${spellName}`);
        const said = EFFECTS[kind](game, { src: o, targets: p.target ? stillLegal : [], spellName }, eff[kind]);
        if (said) done.push(said);
      }
    }
  }
  game.priority = null;
  const { obj } = moveObject(game, o, 'graveyard', { by: null, quiet: true });
  const where = obj ? `into ${game.playerName(o.owner)}'s graveyard` : '(a copy: it ceases to exist)';
  const text = fizzled ? `${spellName} has no legal target left, so it does nothing and goes ${where}.`
    : `${spellName} resolved${done.length ? ` (${done.join(', ')})` : ''} and went ${where}.`;
  game.emit('resolve', { uid: o.uid, newUid: obj?.uid ?? null, to: 'graveyard', scripted: true, fizzled, text }, { by: null, manual: false });
  return true;
}

// For the response window, sent only to this player: the scripted spells in hand or the command zone
// they can cast right now with a legal target, one per card name (two Counterspells are one choice).
// [{ uid, face, name, cost, counter, targets: [uid…] }]
export function responsesFor(game, pid) {
  const p = game.playerById(pid);
  const z = game.zones.byPlayer[pid];
  if (!p || !z || p.lost || game.phase !== 'playing' || !game.zones.stack.length) return [];
  const out = [];
  const seen = new Set();
  for (const uid of [...z.hand, ...z.command]) {
    const o = game.objects.get(uid);
    castFaces(game.card(o.card)).forEach((f) => {
      const key = `${f.name}|${taxFor(game, o)}`;
      if (seen.has(key)) return;
      const script = scriptFor(game, o, f.face);
      const part = targetedPart(script);
      if (!part) return;
      const targets = legalTargets(game, o, part.target);
      if (!targets.length || timingProblem(game, pid, game.card(o.card), f) || maxX(game, p, o, f.face) < 0) return;
      seen.add(key);
      out.push({ uid, face: f.face, name: f.name, cost: costText(parseCost(f.cost), 0, taxFor(game, o)), counter: part.do.some((e) => 'counter' in e), targets });
    });
  }
  return out;
}
