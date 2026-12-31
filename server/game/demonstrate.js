// Demonstrate (702.144): when you cast a spell with demonstrate, you may copy it. If you do, choose an
// opponent to also copy it. Players may choose new targets for their copies.
//
// Run as the spell is cast (sandbox.js cast), like cascade: the caster answers a choice (which holds
// the stack) of no copy, or the opponent who copies it too. The caster's copy goes on the stack, then
// the opponent's (it resolves first). A copy of a spell with one target asks its controller for that
// target; other copies keep the spell's targets and modes.
import { newObject } from './zones.js';
import { castFaces } from './mana.js';
import { legalTargets, targetCount, targetName } from './targets.js';
import { scriptFor, targetedParts } from './effects.js';
import { ask, record } from './triggers.js';

export const hasDemonstrate = (card) => (card?.keywords || []).some((k) => /^demonstrate$/i.test(k));

const nameOf = (game, o) => castFaces(game.card(o.card))[o.face || 0]?.name || game.cardName(o);

export function startDemonstrate(game, p, spell) {
  const opps = game.players.filter((x) => x.id !== p.id && !x.lost);
  if (!opps.length) return;
  const name = nameOf(game, spell);
  ask(game, {
    pid: p.id, kind: 'demonstrate', source: spell.uid,
    prompt: `Demonstrate ${name}: copy it? An opponent you choose copies it too.`,
    options: [{ value: 'no', label: "Don't copy it" }, ...opps.map((x) => ({ value: x.id, label: `Copy it; ${x.name} copies it too` }))],
    min: 1, max: 1,
    resume: { uid: spell.uid },
  });
}

// The `choose` answer: 'no', or the opponent who also copies it.
export function demonstrated(game, p, c, values) {
  const spell = game.objects.get(c.resume.uid);
  const name = spell ? nameOf(game, spell) : 'the spell';
  const opp = values[0] !== 'no' ? game.playerById(values[0]) : null;
  if (!spell || spell.zone !== 'stack' || !opp || opp.lost) {
    game.emit('demonstrate', { text: `${p.name} didn't copy ${name}.` }, { by: p.id });
    return;
  }
  const copies = [p, opp].map((who) => copyFor(game, spell, who, name));
  game.emit('demonstrate', { uid: spell.uid, text: `Demonstrate: ${p.name} and ${opp.name} each copy ${name}.` }, { by: p.id });
  for (const cp of copies) retarget(game, cp, name);
}

export function copyFor(game, spell, who, name) {
  const card = game.card(spell.card);
  const cp = newObject(game, { card: spell.card, owner: who.id, controller: who.id, zone: 'stack', token: { spellCopy: true, name, text: card?.faces?.[spell.face || 0]?.text ?? card?.text ?? '' } });
  Object.assign(cp, { face: spell.face, targets: spell.targets ? [...spell.targets] : undefined, modes: spell.modes, modeTargets: spell.modeTargets?.map((ts) => ts && [...ts]), x: spell.x, kicked: spell.kicked, ...(spell.spliced && { spliced: spell.spliced }), ...(spell.giftTo && { giftTo: spell.giftTo }) });
  game.zones.stack.push(cp.uid);
  record(game, { type: 'copySpell', pid: who.id, uid: cp.uid, of: spell.uid }); // magecraft
  return cp;
}

// One targeted part, no modes: its controller picks the copy's target(s) (the same ones are allowed).
export function retarget(game, cp, name) {
  const parts = targetedParts(scriptFor(game, cp));
  if (parts.length !== 1 || cp.modes || parts[0].target2) { markTargeted(game, cp); return; }
  const part = parts[0];
  const legal = legalTargets(game, { ...cp, controller: cp.controller }, part, cp.controller);
  const [min, max] = targetCount(part, cp.x ?? null);
  if (!legal.length) { cp.targets = []; return; }
  ask(game, {
    pid: cp.controller, kind: 'copyTargets', source: cp.uid,
    prompt: `${name} (copy): choose ${max > 1 ? 'its targets' : 'its target'}`,
    options: legal.map((v) => ({ value: v, label: targetName(game, v), card: game.objects.get(v)?.card })),
    min: Math.min(min, legal.length), max: Math.max(1, Math.min(max, legal.length)),
    resume: { uid: cp.uid, part },
  });
}

// The `choose` answer for a copy's targets: the ones still legal.
export function copyTargeted(game, p, c, values) {
  const cp = game.objects.get(c.resume.uid);
  if (!cp || cp.zone !== 'stack') return;
  const legal = legalTargets(game, { ...cp, controller: cp.controller }, c.resume.part, cp.controller);
  cp.targets = values.filter((v) => legal.includes(v));
  markTargeted(game, cp);
  game.emit('demonstrate', { text: `${p.name}'s copy of ${cp.token?.name || game.cardName(cp)} targets ${cp.targets.map((t) => targetName(game, t)).join(', ') || 'nothing'}.` }, { by: p.id });
}

// A copy that targets a permanent makes it "become the target" (ward).
function markTargeted(game, cp) {
  for (const t of cp.targets || []) if (game.objects.get(t)?.zone === 'battlefield') record(game, { type: 'targeted', uid: t, by: cp.controller, spell: cp.uid });
}

// "Copy that spell. You may choose new targets for the copy." (Gandalf, Westward Voyager)
export function copySpellFor(game, spell, who) {
  const name = nameOf(game, spell);
  const cp = copyFor(game, spell, who, name);
  retarget(game, cp, name);
  return cp;
}
