// What the most-played Commander cards need beyond the usual effects (cards/scripts-staples.js, 28 Dec 2026).
import { EFFECTS, scriptFor, targetedParts } from './effects.js';
import { devotionTo } from './layers.js';
import { manaValueOf } from './targets-filter.js';
import { legalTargets, targetCount, targetName } from './targets.js';
import { payOrNot } from './effects-bend.js';
import { ask, record } from './triggers.js';

const WORD = { W: 'white', U: 'blue', B: 'black', R: 'red', G: 'green' };
const picks = (ctx) => [].concat(ctx.answer ?? []);

export function stapleEffects() { return {
  // "that player may pay {2}. If the player doesn't, you create a Treasure token." (Smothering Tithe) { treasureUnlessPaid: 2 }
  treasureUnlessPaid(game, ctx, n) {
    const me = game.playerById(ctx.controller);
    const paid = me && payOrNot(game, ctx, n, `${me.name} creates a Treasure`);
    if (!me || paid?.wait) return paid;
    return paid || EFFECTS.createToken(game, ctx, { kind: 'Treasure', n: 1 }, {});
  },
  // Nykthos, Shrine to Nyx: "Choose a color. Add an amount of mana of that color equal to your devotion to that color."
  addManaDevotion(game, ctx) {
    const have = Object.keys(WORD).map((c) => [c, devotionTo(game, ctx.controller, [c])]).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
    if (!have.length) return 'no devotion to any color, so no mana';
    if (have.length > 1 && !ctx.answer) return { wait: { pid: ctx.controller, kind: 'resolve', private: false, prompt: `${ctx.name}: choose a color`, options: have.map(([c, n]) => ({ value: c, label: `${WORD[c][0].toUpperCase()}${WORD[c].slice(1)} (${n})` })), min: 1, max: 1 } };
    const [color, n] = have.find(([c]) => c === picks(ctx)[0]) || have[0];
    return EFFECTS.addManaEach(game, ctx, { color, n });
  },
  // Mana Drain: "Counter target spell. At the beginning of your next main phase, add an amount of {C} equal to that spell's mana value."
  manaDrain(game, ctx) {
    const spell = game.objects.get(ctx.targets?.[0]);
    if (!spell || spell.zone !== 'stack') return null;
    const n = manaValueOf(game, spell);
    const said = EFFECTS.counter(game, ctx, 'target', {});
    if (n) (game.delayed ||= []).push({ step: 'main', afterTurn: -1, turnOf: ctx.controller, controller: ctx.controller, card: game.objects.get(ctx.stackUid)?.card ?? null, do: [{ addManaEach: { color: 'C', n } }], text: `${ctx.name}: add ${'{C}'.repeat(n)}` });
    return said;
  },
  // "You may choose new targets for target spell or ability." (Deflecting Swat, Redirect). One with several modes that target keeps its targets.
  newTargets(game, ctx) {
    const it = game.objects.get(ctx.targets?.[0]);
    if (!it || it.zone !== 'stack') return null;
    const name = it.ability ? `${it.ability.name || game.cardName(it)}'s ability` : game.cardName(it);
    const parts = targetedParts(scriptFor(game, it));
    if (parts.length !== 1 || parts[0].target2 || !it.targets?.length) return `${name} keeps its targets`;
    // still aimed by its own controller: "target creature you control" means theirs
    const legal = legalTargets(game, { ...it, ...(it.ability && { sourceUid: it.ability.source, event: it.ability.event }) }, parts[0], it.controller);
    const [, most] = targetCount(parts[0], it.x ?? null), n = Math.min(it.targets.length, most, legal.length); // as many targets as it had
    if (!n) return `${name} has no other target`;
    if (!ctx.answer) return { wait: { pid: ctx.controller, kind: 'resolve', private: false, prompt: `${ctx.name}: choose ${n > 1 ? `${n} new targets` : 'a new target'} for ${name} (none: leave it as it is)`, options: legal.map((v) => ({ value: v, label: `${targetName(game, v)}${it.targets.includes(v) ? ' (now)' : ''}`, card: game.objects.get(v)?.card })), min: 0, max: n } };
    const chosen = [...new Set(picks(ctx))].filter((v) => legal.includes(v));
    if (chosen.length !== n) return `${name} keeps its targets`;
    const was = it.targets;
    it.targets = chosen;
    for (const t of chosen) if (!was.includes(t) && game.objects.get(t)?.zone === 'battlefield') record(game, { type: 'targeted', uid: t, by: it.controller, spell: it.uid }); // ward
    return `${name} now targets ${chosen.map((t) => targetName(game, t)).join(', ')}`;
  },
  // The One Ring: "you gain protection from everything until your next turn" (turns.js ends it, targets.js and effects.js read it)
  protectedFromEverything(game, ctx) {
    const p = game.playerById(ctx.controller);
    if (!p) return null;
    p.timeOut ||= {};
    return `${p.name} has protection from everything until their next turn`;
  },
  // "Create two … tokens. They gain haste until end of turn." (Sokenzan) after a createToken: { madeGain: 'haste' }
  madeGain(game, ctx, keyword) {
    const made = game.objects.get(ctx.stackUid)?.createdAll || [];
    return made.length ? EFFECTS.grantKeyword(game, { ...ctx, targets: made }, keyword, { grantKeyword: keyword, to: 'target' }) : null;
  },
}; }
