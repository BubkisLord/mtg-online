// What the Avengers Assemble cards need beyond the usual effects (cards/scripts-avengers.js, 30 Dec 2026).
import { putCounters } from './counters.js';
import { moveObject } from './zones.js';

export function avengerEffects() { return {
  // "you may put the same number and kind of counters on Captain Marvel" { copyEventCounters: true }: +1/+1 counters just
  // happen, like any "you may" with nothing to choose; another kind (-1/-1, stun) is asked about
  copyEventCounters(game, ctx) {
    const me = game.objects.get(ctx.source), { kind, n } = ctx.event || {};
    if (me?.zone !== 'battlefield' || !kind || !(n > 0)) return null;
    if (kind !== '+1/+1' && !ctx.answer) return { wait: { pid: ctx.controller, kind: 'resolve', private: false, prompt: `${ctx.name}: put ${n} ${kind} counter${n === 1 ? '' : 's'} on ${game.cardName(me)} too?`, options: [{ value: 'yes', label: 'Yes' }, { value: 'no', label: 'No', primary: true }], min: 1, max: 1 } };
    if (kind !== '+1/+1' && [].concat(ctx.answer)[0] !== 'yes') return `no ${kind} counters on ${game.cardName(me)}`;
    const put = putCounters(game, me, kind, n, ctx.controller);
    return `${put} ${kind} counter${put === 1 ? '' : 's'} on ${game.cardName(me)}`;
  },
  // Love on the Battlefield: "those creatures gain first strike until end of turn, then draw a card. Whenever either of those
  // creatures deals combat damage to a player this combat, put a +1/+1 counter on it." This part: the counter
  growOnHitThisCombat(game, ctx) {
    const on = (ctx.event?.uids || []).map((u) => game.objects.get(u)).filter((o) => o?.zone === 'battlefield');
    const t = { on: 'combatDamagePlayer', if: { combatIs: game.turn?.combats || 0 }, text: `Whenever this creature deals combat damage to a player this combat, put a +1/+1 counter on it (${ctx.name}).`, do: [{ addCounter: 1, to: 'self' }] };
    for (const o of on) (o.temp ||= {}).triggers = [...(o.temp.triggers || []), structuredClone(t)];
    return null;
  },
  // "those creatures": the ones the attack was declared with { attackersGain: 'first strike' }
  attackersGain(game, ctx, keyword) {
    const on = (ctx.event?.uids || []).map((u) => game.objects.get(u)).filter((o) => o?.zone === 'battlefield');
    for (const o of on) (o.temp ||= {}).keywords = [...(o.temp.keywords || []), keyword];
    return on.length ? `${on.map((o) => game.cardName(o)).join(' and ')} gained ${keyword} until end of turn` : null;
  },
  // Jocasta: "you may return it to the battlefield tapped and attacking", attacking whom your commander attacks
  selfJoinsAttack(game, ctx) {
    const card = game.objects.get(ctx.source);
    if (card?.zone !== 'graveyard') return null;
    const { obj } = moveObject(game, card, 'battlefield', { by: null, quiet: true, controller: ctx.controller });
    if (!obj) return null;
    obj.tapped = true;
    const boss = (ctx.event?.uids || []).map((u) => game.objects.get(u)).find((o) => o?.isCommander && o.attacking);
    if (game.combat) obj.attacking = boss?.attacking ?? game.combat.defenders?.[0] ?? null;
    if (game.combat && boss?.attackPerm) obj.attackPerm = boss.attackPerm;
    return `${game.cardName(obj)} returned to the battlefield${obj.attacking ? ' tapped and attacking' : ' tapped'}`;
  },
}; }
