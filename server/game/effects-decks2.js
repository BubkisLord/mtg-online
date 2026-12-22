// Effects for the wordings in cards/drafter-decks.js and the hand-written cards that finish the ready-made decks
// (cards/scripts-decks2.js).
import { EFFECTS, who, objOf } from './effects.js';
import { moveObject, zoneList, searchOptions } from './zones.js';
import { rand } from './util.js';
import { characteristics } from './layers.js';
import { checkIf } from './triggers.js';

const list = (names) => names.join(', ').replace(/, ([^,]+)$/, ' and $1');

export const DECK2_EFFECTS = {
  // "If …, it deals 3 damage instead": { markIf: condition } reads it once; the effects after it say ifMarked / ifNotMarked: 'instead'
  markIf(game, ctx, cond) {
    const r = game.objects.get(ctx.stackUid)?.resolving;
    if (r) (r.marks ||= {}).instead = checkIf(game, cond, ctx);
    return null;
  },
  // "Return an instant or sorcery card at random from your graveyard to your hand." { returnRandom: { n, type, anyOf } } (a search's words)
  returnRandom(game, ctx, spec) {
    const got = [];
    for (let i = 0; i < (spec.n ?? 1); i++) {
      const fits = searchOptions(game, ctx.controller, { ...spec, n: 99 }, 'graveyard').map((o) => o.value);
      if (!fits.length) break;
      const o = game.objects.get(fits[Math.floor(rand() * fits.length)]);
      got.push(game.cardName(o));
      moveObject(game, o, 'hand', { by: null, quiet: true });
    }
    const p = game.playerName(ctx.controller);
    return got.length ? `${p} returned ${list(got)} at random from their graveyard to their hand` : `${p} has no such card in their graveyard`;
  },
  // "Remove up to three counters from target creature." { removeCountersFrom: { n, kind?, upTo? } }: which, when there's a choice
  removeCountersFrom(game, ctx, { n = 1, kind = null, upTo = false }, eff) {
    const t = who(game, ctx, eff.to || 'target')[0], p = game.playerById(t); // "… or opponent" (Price of Betrayal): a player's counters
    const o = p || objOf(game, t);
    if (!o || (!p && o.zone !== 'battlefield')) return null;
    const name = p ? p.name : game.cardName(o);
    const have = Object.entries(o.counters || {}).filter(([k, c]) => c > 0 && (!kind || k === kind)).flatMap(([k, c]) => Array.from({ length: c }, (_, i) => `${k}#${i}`));
    if (!have.length) return `${name} has no ${kind ? `${kind} ` : ''}counters`;
    let picks = have.slice(0, n);
    if (upTo || (have.length > n && new Set(have.map((k) => k.split('#')[0])).size > 1)) {
      if (!ctx.answer) return { wait: { pid: ctx.controller, kind: 'resolve', private: false, prompt: `${ctx.name}: remove which counters from ${name}?${upTo ? ` (up to ${n})` : ''}`, options: have.map((v) => ({ value: v, label: `${v.split('#')[0]} counter` })), min: upTo ? 0 : Math.min(n, have.length), max: Math.min(n, have.length) } };
      picks = [...new Set([].concat(ctx.answer))].filter((v) => have.includes(v)).slice(0, n);
    }
    for (const v of picks) { const k = v.split('#')[0]; o.counters[k] -= 1; if (!o.counters[k]) delete o.counters[k]; }
    return picks.length ? `removed ${picks.length === 1 ? `a ${picks[0].split('#')[0]} counter` : `${picks.length} counters`} from ${name}` : 'removed no counters';
  },
};
