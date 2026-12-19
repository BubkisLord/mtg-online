// Effects added by card automation lane B (triggered abilities, Dec 2026). Merged into EFFECTS by effects.js.

export const TRIGGER_EFFECTS = {
  // "You may …" on a trigger with no target, asked as it resolves: { mayDo: '<what>', mark: 'may' };
  // the effects after it carry ifMarked: 'may' (cards/drafter-triggers.js morePart). The answer 'yes'
  // marks the resolving ability, the same way a paid "If you do" cost does.
  mayDo(game, ctx, v, eff) {
    const pid = ctx.controller;
    if (!ctx.answer) return { wait: { pid, kind: 'resolve', private: false, prompt: `${ctx.name}: ${v}?`, options: [{ value: 'yes', label: 'Yes', primary: true }, { value: 'no', label: 'No' }], min: 1, max: 1 } };
    if ([].concat(ctx.answer)[0] !== 'yes') return `${game.playerName(pid)} chose not to`;
    const r = eff?.mark && game.objects.get(ctx.stackUid)?.resolving;
    if (r) (r.marks ||= {})[eff.mark] = true;
    return null;
  },
};
