// One-off effects of cards in the decks that the drafter doesn't read (lane C, round 42 on: Florian, …).
// The hand-written scripts are in cards/scripts-lanec.js.
import { moveObject, zoneList } from './zones.js';
import { shuffle } from './util.js';
import { characteristics } from './layers.js';
import { putCounters } from './counters.js';
import { copyFor, retarget } from './demonstrate.js';
import { countOf } from './targets-filter.js';
import { EFFECTS } from './effects.js';

const picks = (ctx) => [...new Set([].concat(ctx.answer ?? []))];
const opt = (game, u) => ({ value: u, label: game.cardName(game.objects.get(u)), card: game.objects.get(u).card });
const wait = (pid, prompt, options, min, max, more = {}) => ({ wait: { pid, kind: 'resolve', private: true, prompt, options, min, max, ...more } });
const turnNo = (game) => game.turn?.number ?? 0;
const toBottom = (game, pid, uids) => {
  const lib = zoneList(game, 'library', pid);
  for (const u of shuffle([...uids])) { const i = lib.indexOf(u); if (i >= 0) { lib.splice(i, 1); lib.push(u); } }
};

export function laneCEffects() { return {
  // Multiple Choice: "you may choose a player. They return a creature they control to its owner's hand." { chooseBounce: true }
  chooseBounce(game, ctx) {
    const st = (game.objects.get(ctx.stackUid)?.resolving) || (ctx.resolving ||= {}), me = ctx.controller;
    const live = game.players.filter((p) => !p.lost);
    if (!st.bouncer) {
      if (!ctx.answer) return wait(me, `${ctx.name}: choose a player to return a creature they control to its owner's hand?`, [...live.map((p) => ({ value: p.id, label: p.name })), { value: 'none', label: 'No one' }], 1, 1, { private: false });
      const pick = [].concat(ctx.answer)[0];
      if (!live.some((p) => p.id === pick)) return `${game.playerName(me)} chose no one`;
      st.bouncer = pick;
      ctx.answer = null;
    }
    const pid = st.bouncer, mine = game.zones.battlefield.filter((u) => { const o = game.objects.get(u); return o.controller === pid && characteristics(game, o).creature; });
    if (!mine.length) { delete st.bouncer; return `${game.playerName(pid)} controls no creature`; }
    if (mine.length > 1 && !ctx.answer) return wait(pid, `${ctx.name}: return a creature you control to its owner's hand`, mine.map((u) => opt(game, u)), 1, 1, { private: false });
    const u = picks(ctx).find((v) => mine.includes(v)) || mine[0];
    delete st.bouncer;
    const name = game.cardName(game.objects.get(u));
    moveObject(game, game.objects.get(u), 'hand', { by: pid, quiet: true });
    return `${game.playerName(pid)} returned ${name} to its owner's hand`;
  },
  // "The next instant or sorcery spell you cast this turn costs {X} less to cast, where X is …" (Kaza, Roil Chaser:
  // the Wizards you control; Maelstrom Muse: this creature's power) as the ability resolves. An end-of-turn emblem
  // that its first instant or sorcery drops. { nextSpellLess: { count?, power? } }
  nextSpellLess(game, ctx, spec) {
    const p = game.playerById(ctx.controller), src = game.objects.get(ctx.source);
    if (!p) return null;
    const x = spec.power ? Math.max(0, src?.zone === 'battlefield' ? characteristics(game, src).power || 0 : 0) : countOf(game, spec.count, { controller: p.id, source: ctx.source });
    if (x <= 0) return `X is 0`;
    const tag = `nextIS:${ctx.stackUid ?? ''}:${turnNo(game)}`;
    EFFECTS.emblem(game, ctx, { text: `The next instant or sorcery spell you cast this turn costs {${x}} less to cast.`, untilEot: true, tag,
      static: [{ costLess: x, spells: 'Instant|Sorcery' }],
      triggers: [{ on: 'youCastSpell', spell: ['spell.Instant', 'spell.Sorcery'], text: 'That was the cheaper spell.', do: [{ dropEmblem: tag }] }] }, {});
    return `${p.name}'s next instant or sorcery spell this turn costs {${x}} less`;
  },
  // "When you cast this spell, copy it if you control a planeswalker, Cleric, Druid, Shaman, Warlock, or Wizard."
  // (Mentor's Guidance): { copySelfIf: [filter, …] } on a castSelf trigger
  copySelfIf(game, ctx, filters) {
    const spell = game.objects.get(ctx.event?.subject), p = game.playerById(ctx.controller);
    if (!p || !spell || spell.zone !== 'stack') return null;
    if (![].concat(filters).some((f) => countOf(game, f, { controller: p.id, source: ctx.source }) > 0)) return `${p.name} controls none of those`;
    const name = game.cardName(spell);
    const cp = copyFor(game, spell, p, name);
    retarget(game, cp, name);
    return `a copy of ${name} goes on the stack`;
  },
  // Ascendant Spirit's steps: { ascend: { need?, types?, pt?, counters?: { kind: n }, flag? } } on itself. "If this creature is a
  // Warrior, …": nothing happens otherwise. Types and base P/T replace the old ones for good; flag: a gained ability's mark.
  ascend(game, ctx, spec) {
    const o = game.objects.get(ctx.source);
    if (!o || o.zone !== 'battlefield') return null;
    const c = characteristics(game, o);
    if (spec.need && !new RegExp(`\\b${spec.need}\\b`).test(c.type || '')) return `${game.cardName(o)} isn't a${/^[AEIOU]/.test(spec.need) ? 'n' : ''} ${spec.need}`;
    for (const [k, n] of Object.entries(spec.counters || {})) putCounters(game, o, k, n, ctx.controller);
    if (spec.types) o.animated = { ...(o.animated || {}), main: String(c.type || 'Creature').split(/\s*—\s*/)[0], types: [...spec.types], ...(spec.pt && { pt: [...spec.pt] }) };
    if (spec.flag) o[spec.flag] = true;
    return `${game.cardName(o)} ${spec.types ? `became a ${spec.types.join(' ')}${spec.pt ? ` with base power and toughness ${spec.pt.join('/')}` : ''}` : 'grew'}`;
  },
  // Dancing Sword: "you may have this Equipment become a 2/1 Construct artifact creature with flying and ward {1}. If you
  // do, it isn't an Equipment." For good: { becomesConstruct: { pt, keywords } }
  becomesConstruct(game, ctx, spec) {
    const o = game.objects.get(ctx.source);
    if (!o || o.zone !== 'battlefield') return null;
    delete o.attachedTo;
    o.animated = { main: 'Artifact Creature', types: ['Construct'], pt: [...spec.pt], keywords: [...(spec.keywords || [])] };
    return `${game.cardName(o)} became a ${spec.pt.join('/')} Construct artifact creature`;
  },
  // Florian, Voldaren Scion: "look at the top X cards of your library, where X is the total amount of life your opponents
  // lost this turn. Exile one of those cards and put the rest on the bottom of your library in a random order. You may
  // play the exiled card this turn."
  florianLook(game, ctx) {
    const me = ctx.controller;
    const x = game.players.filter((p) => p.id !== me).reduce((n, p) => n + (p.lifeLostThisTurn || 0) + Math.max(0, (p.lastLife ?? p.life) - p.life), 0); // (what triggers.js hasn't counted yet too)
    const top = zoneList(game, 'library', me).slice(0, x);
    if (!top.length) return `${game.playerName(me)}'s opponents lost no life this turn`;
    if (top.length > 1 && !ctx.answer) return wait(me, `${ctx.name}: exile which card? You may play it this turn`, top.map((u) => opt(game, u)), 1, 1);
    const u = picks(ctx).find((v) => top.includes(v)) || top[0];
    const o = moveObject(game, game.objects.get(u), 'exile', { by: null, quiet: true }).obj;
    if (o) o.playableBy = { pid: me, turn: turnNo(game) };
    toBottom(game, me, top.filter((v) => v !== u));
    return `${game.playerName(me)} looked at the top ${top.length} cards, exiled ${o ? game.cardName(o) : 'one'} to play this turn and put the rest on the bottom`;
  },
}; }
