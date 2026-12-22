// The effects behind keywords with no home of their own: cumulative upkeep, enlist, backup, conspire, learn.
// Rules text and where each is read: cards/keywords.js. Tests: test/keywords-3.test.js.
import { EFFECTS, who, objOf } from './effects.js';
import { moveObject, zoneList, drawCards, newObject } from './zones.js';
import { characteristics, isCreature } from './layers.js';
import { copyFor, retarget } from './demonstrate.js';
import { putCounters } from './counters.js';
import { record } from './triggers.js';

const picked = (ctx) => [].concat(ctx.answer ?? []);
const optionOf = (game, u) => ({ value: u, label: game.cardName(game.objects.get(u)), card: game.objects.get(u).card });

// "Cumulative upkeep {1}{U}", "Cumulative upkeep—Pay 1 life." -> { mana } | { life } | null
export function cumulativeCost(text) {
  const m = /^Cumulative upkeep(?: ((?:\{[^}]+\})+)|—Pay (\d+) life\.?)(?: \(|$)/m.exec(text || '');
  return m ? (m[1] ? { mana: m[1] } : { life: Number(m[2]) }) : null;
}

export const KEYWORD_EFFECTS = {
  // An age counter, then its upkeep cost for each age counter on it, or it's sacrificed.
  cumulative(game, ctx, _v, eff) {
    const o = game.objects.get(ctx.source), r = game.objects.get(ctx.stackUid)?.resolving, p = game.playerById(ctx.controller);
    if (!o || o.zone !== 'battlefield' || !p) return null;
    const cost = cumulativeCost(characteristics(game, o).text);
    if (!cost) return null;
    if (r && !r.aged) { r.aged = true; putCounters(game, o, 'age', 1, ctx.controller); }
    const n = o.counters.age || 0;
    let paid = !n, said = null;
    if (n && cost.mana) {
      const out = EFFECTS.mayPay(game, ctx, cost.mana.repeat(n), eff);
      if (out && typeof out === 'object') return out;
      paid = / paid /.test(out || ''); said = paid ? out : null;
    } else if (n) {
      const life = cost.life * n;
      if (p.life >= life) {
        if (!ctx.answer) return { wait: { pid: p.id, kind: 'resolve', private: false, prompt: `${ctx.name}: pay ${life} life, or sacrifice it?`, options: [{ value: 'pay', label: `Pay ${life} life`, primary: true }, { value: 'no', label: 'Sacrifice it' }], min: 1, max: 1 } };
        if (picked(ctx)[0] === 'pay') { p.life -= life; paid = true; said = `${p.name} paid ${life} life`; }
      }
    }
    if (paid) return `${said || 'nothing to pay'} (cumulative upkeep, ${n} age counter${n === 1 ? '' : 's'})`;
    const name = game.cardName(o);
    moveObject(game, o, 'graveyard', { by: null, quiet: true, sacrifice: true });
    return `${name} was sacrificed (cumulative upkeep not paid)`;
  },
  // Tap a creature that isn't attacking (nor new this turn): its power is added until end of turn.
  enlist(game, ctx) {
    const o = game.objects.get(ctx.source);
    if (!o || o.zone !== 'battlefield') return null;
    const fits = game.zones.battlefield.filter((u) => { const x = game.objects.get(u); if (x.controller !== ctx.controller || x.uid === o.uid || x.tapped || x.attacking || !isCreature(game, x)) return false; return !x.summoningSick || characteristics(game, x).keywords.has('haste'); });
    if (!fits.length) return null;
    if (!ctx.answer) return { wait: { pid: ctx.controller, kind: 'resolve', private: false, prompt: `Enlist (${ctx.name}): tap a creature to add its power? (or choose none)`, options: fits.map((u) => ({ ...optionOf(game, u), label: `${game.cardName(game.objects.get(u))} (+${characteristics(game, game.objects.get(u)).power || 0})` })), min: 0, max: 1 } };
    const x = game.objects.get(picked(ctx).find((u) => fits.includes(u)));
    if (!x) return 'enlisted nobody';
    const n = Math.max(0, characteristics(game, x).power || 0);
    x.tapped = true; o.enlisted = game.turn?.number;
    EFFECTS.pump(game, ctx, [n, 0], { to: 'self' });
    return `enlisted ${game.cardName(x)}: +${n}/+0 until end of turn`;
  },
  // N +1/+1 counters on the target; another creature also gains what's printed below the backup line, until end of turn.
  backup(game, ctx, { n, keywords = [], triggers = [], activated = [] }) {
    const t = objOf(game, who(game, ctx, 'target')[0]);
    if (!t || t.zone !== 'battlefield') return null;
    putCounters(game, t, '+1/+1', n, ctx.controller);
    const name = game.cardName(t), what = `put ${n === 1 ? 'a +1/+1 counter' : `${n} +1/+1 counters`} on ${name}`;
    if (t.uid === ctx.source) return what;
    t.temp.keywords = [...(t.temp.keywords || []), ...keywords];
    if (triggers.length) t.temp.triggers = [...(t.temp.triggers || []), ...structuredClone(triggers)];
    if (activated.length) t.temp.activated = [...(t.temp.activated || []), ...structuredClone(activated)];
    return `${what}, which gains ${ctx.name}'s abilities until end of turn`;
  },
  // Conspire: tap two untapped creatures that share a color with the spell to copy it
  conspire(game, ctx) {
    const spell = game.objects.get(ctx.event?.subject), p = game.playerById(ctx.controller);
    if (!spell || spell.zone !== 'stack' || !p) return null;
    const colors = game.card(spell.card)?.colors || [];
    const fits = game.zones.battlefield.filter((u) => { const x = game.objects.get(u); return x.controller === p.id && !x.tapped && isCreature(game, x) && characteristics(game, x).colors.some((c) => colors.includes(c)); });
    if (fits.length < 2) return null;
    const name = game.cardName(spell);
    const st = game.objects.get(ctx.stackUid)?.resolving || {};
    if (!st.conspiring) {
      if (!ctx.answer) return { wait: { pid: p.id, kind: 'resolve', private: false, prompt: `Conspire (${name}): tap two creatures to copy it?`, options: [{ value: 'yes', label: 'Tap two creatures' }, { value: 'no', label: "Don't copy it" }], min: 1, max: 1 } };
      if (picked(ctx)[0] !== 'yes') return `${p.name} didn't conspire`;
      st.conspiring = true; ctx = { ...ctx, answer: null };
    }
    if (!ctx.answer) return { wait: { pid: p.id, kind: 'resolve', private: false, prompt: `Conspire (${name}): tap which two creatures?`, options: fits.map((u) => optionOf(game, u)), min: 2, max: 2 } };
    const two = picked(ctx).filter((u) => fits.includes(u)).slice(0, 2);
    if (two.length < 2) return null;
    for (const u of two) game.objects.get(u).tapped = true;
    retarget(game, copyFor(game, spell, p, name), name);
    return `${p.name} tapped ${two.map((u) => game.cardName(game.objects.get(u))).join(' and ')} to copy ${name}`;
  },
  // Learn: a Lesson from your sideboard into your hand, or discard a card to draw a card, or neither
  learn(game, ctx) {
    const p = game.playerById(ctx.controller);
    if (!p) return null;
    const st = game.objects.get(ctx.stackUid)?.resolving || {}, hand = [...zoneList(game, 'hand', p.id)];
    const lessons = [...new Set(p.lessons || [])];
    if (!st.rummage) {
      if (!hand.length && !lessons.length) return `${p.name} had nothing to learn with`;
      if (!ctx.answer) return { wait: { pid: p.id, kind: 'resolve', private: true, prompt: `${ctx.name}: learn`, options: [...lessons.map((c) => ({ value: `L:${c}`, label: `Take ${game.card(c)?.name}`, card: c })), ...(hand.length ? [{ value: 'discard', label: 'Discard a card, then draw a card' }] : []), { value: 'no', label: 'Neither' }], min: 1, max: 1 } };
      const v = picked(ctx)[0];
      const c = String(v).startsWith('L:') ? v.slice(2) : null;
      if (c && lessons.includes(c)) {
        p.lessons.splice(p.lessons.indexOf(c), 1);
        const o = newObject(game, { card: c, owner: p.id, zone: 'hand' });
        zoneList(game, 'hand', p.id).push(o.uid);
        return `${p.name} learned: ${game.card(c)?.name} from their sideboard`;
      }
      if (v !== 'discard' || !hand.length) return `${p.name} learned nothing`;
      st.rummage = true; ctx = { ...ctx, answer: null };
    }
    if (!ctx.answer) return { wait: { pid: p.id, kind: 'resolve', private: true, prompt: `${ctx.name}: discard a card, then draw a card`, options: hand.map((u) => optionOf(game, u)), min: 1, max: 1 } };
    const u = picked(ctx).find((x) => hand.includes(x));
    if (!u) return null;
    const name = game.cardName(game.objects.get(u));
    moveObject(game, game.objects.get(u), 'graveyard', { by: p.id, quiet: true });
    record(game, { type: 'discards', pid: p.id, n: 1 });
    drawCards(game, p.id, 1, { by: null, source: ctx });
    return `${p.name} discarded ${name} and drew a card`;
  },
};
