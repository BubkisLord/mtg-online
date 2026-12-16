// Planeswalker effects added by Duet (see HANDOFF-planeswalkers.md). Merged into EFFECTS at the bottom of
// effects.js, the same way effects-pw.js is.
import { EFFECTS, who } from './effects.js';
import { moveObject } from './zones.js';

const playerOf = (game, t) => { const p = typeof t === 'string' ? game.playerById(t) : null; return p && !p.lost ? p : null; };

export const PW_DUET_EFFECTS = {
  // Sorin, Lord of Innistrad −6: "Destroy up to three target creatures and/or other planeswalkers. Return each
  // card put into a graveyard this way to the battlefield under your control." { destroyAndTake: true }
  destroyAndTake(game, ctx, _v, eff) {
    const targets = new Set(who(game, ctx, eff.to).map((t) => (typeof t === 'string' ? t : t?.uid)));
    const from = (game.trig ||= []).length;
    const said = EFFECTS.destroy(game, ctx, true, eff);
    const back = [];
    for (const ev of game.trig.slice(from)) {
      if (ev.type !== 'move' || ev.from !== 'battlefield' || ev.to !== 'graveyard' || !targets.has(ev.oldUid)) continue;
      const card = game.objects.get(ev.newUid);
      if (!card || card.zone !== 'graveyard') continue;
      moveObject(game, card, 'battlefield', { by: null, quiet: true, controller: ctx.controller });
      back.push(game.cardName(card));
    }
    return [said, back.length ? `${back.join(', ')} returned under ${game.playerName(ctx.controller)}'s control` : null].filter(Boolean).join('; ') || null;
  },

  // Liliana of the Veil −6: "Separate all permanents target player controls into two piles. That player
  // sacrifices all permanents in the pile of their choice." { sacrificePile: true, to: 'target' }
  sacrificePile(game, ctx, _v, eff) {
    const p = who(game, ctx, eff.to || 'target').map((t) => playerOf(game, t)).find(Boolean);
    if (!p) return null;
    const r = game.objects.get(ctx.stackUid)?.resolving || {};
    const st = (r.sacPile ||= { all: game.zones.battlefield.filter((u) => game.objects.get(u).controller === p.id), split: null });
    const label = (u) => game.cardName(game.objects.get(u));
    if (!st.split) {
      if (!ctx.answer && st.all.length) return { wait: { pid: ctx.controller, kind: 'resolve', prompt: `${ctx.name}: separate ${p.name}'s permanents into two piles — choose pile 1 (the rest are pile 2)`, options: st.all.map((u) => ({ value: u, label: label(u), card: game.objects.get(u).card })), min: 0, max: st.all.length } };
      const one = [].concat(ctx.answer || []).filter((u) => st.all.includes(u));
      st.split = [one, st.all.filter((u) => !one.includes(u))];
      ctx = { ...ctx, answer: null };
    }
    if (!ctx.answer && st.all.length) {
      const name = (pile) => (pile.length ? pile.map(label).join(', ') : 'nothing');
      return { wait: { pid: p.id, kind: 'resolve', prompt: `${ctx.name}: sacrifice which pile?`, options: [{ value: '0', label: `Pile 1: ${name(st.split[0])}` }, { value: '1', label: `Pile 2: ${name(st.split[1])}` }], min: 1, max: 1 } };
    }
    const k = [].concat(ctx.answer || [])[0] === '1' ? 1 : 0;
    const gone = (st.split[k] || []).map((u) => game.objects.get(u)).filter((o) => o?.zone === 'battlefield' && o.controller === p.id);
    for (const o of gone) moveObject(game, o, 'graveyard', { by: p.id, quiet: true, sacrifice: true });
    delete r.sacPile;
    return `${p.name} sacrificed pile ${k + 1}${gone.length ? `: ${gone.map((o) => game.cardName(o)).join(', ')}` : ' (nothing)'}`;
  },
};
