// What the cards of cards/scripts-loaded*.js need beyond the usual effects: the newest precons and the last library cards (31 Dec 2026).
import { moveObject, zoneList, drawCards, millCards } from './zones.js';
import { allStatics, characteristics, isCreature, hasKeyword, scriptPart } from './layers.js';
import { matches, manaValueOf } from './targets-filter.js';
import { staticsOf } from './statics.js';
import { record, activatedOf } from './triggers.js';
import { kickerOf } from './mana.js';
import { putCounters } from './counters.js';
import { rand, blocksOf } from './util.js';
import { cardToken } from './effects-lanec.js';
import { EFFECTS } from './effects.js';
import { late, FX, IFS, NUM, OK, WORDS, at, field, typeOf, opt, names, inTurnOrder, foes, mark, those, mine, power, worth, zone, later, flow, entered, YES } from './loaded-kit.js';

// ---------------- rules ----------------
// "Each creature card in your hand has cycling {1}{U}." (Rhet-Tomb Mystic), "Each Sliver creature card in your graveyard has encore {X},
// where X is its mana value." (Sliver Gravemother): a static { zoneKeyword: { zone, type, text } }, {mv} in the text the card's mana value
export function zoneAbilities(game, o, face, maker) {
  if (!game.zones?.battlefield) return [];
  return staticsOf(game, o.owner).filter((s) => s.zoneKeyword?.zone === o.zone && s.zoneKeyword.type.split(' ').every((w) => new RegExp(`\\b${w}\\b`).test(face.type)) && (!s.zoneKeyword.turn || game.turn?.active === o.owner)).flatMap((s) => {
    const mv = manaValueOf(game, o), text = s.zoneKeyword.text.replace('mv}', `${mv}}`).replace('{cost}', face.card?.faces?.[o.face || 0]?.cost || face.card?.cost || ''), make = maker(text.split(/[ —{]/)[0].toLowerCase());
    return make ? [].concat(make(text, { ...face, text, mv }) || []) : [];
  });
}
// "Only your opponents may activate this ability" (Oft-Nabbed Goat): does another player's permanent have one of those?
const FOREIGN = /Only your opponents may activate|Any player may activate/;
export const foreignAbilities = (game, o) => (FOREIGN.test(game.card(o.card)?.text || '') || allStatics(game).some((s) => s.grantActivated?.anyone)) && activatedOf(game, o).some((ab) => ab.def.foesOnly || ab.def.anyone);
// "Creature spells you cast gain offspring {2} as you cast them." (Zinnia, Valley's Voice)
export function givenOffspring(game, pid, type) {
  const g = /\bCreature\b/.test(type) && staticsOf(game, pid).find((s) => s.grantOffspring);
  return g ? { cost: g.grantOffspring, multi: false, word: 'Offspring' } : null;
}
// "Elemental permanent spells you cast from your hand gain evoke {4} as you cast them." (Ashling, the Limitless)
export function givenEvoke(game, pid, card, o) {
  const type = card.faces?.[o?.face || 0]?.type || card.type || '';
  if (o?.zone !== 'hand' || /\b(Instant|Sorcery|Land)\b/.test(type)) return null;
  const s = staticsOf(game, pid).find((x) => x.grantEvoke && matches(game, `card.${x.grantEvoke.type}`, { ...o, zone: 'graveyard' }, { controller: pid }));
  return s ? { alt: 'evoke', cost: s.grantEvoke.cost, from: 'hand', ok: true } : null;
}
// What a spell was given as it was cast ("it gains haste until end of turn", "enters with two additional +1/+1 counters"), as it enters
export function enterWith(game, o, x) {
  if (o.zone !== 'battlefield') return;
  for (const [kind, n] of Object.entries(x.counters || {})) putCounters(game, o, kind, n, o.controller);
  if (x.haste) o.temp = { ...o.temp, keywords: [...(o.temp?.keywords || []), 'haste'] };
  if (x.tapped) o.tapped = true;
  if (x.triggers) o.gainedTriggers = [...(o.gainedTriggers || []), ...x.triggers]; // Serra Paragon
  if (x.sacAtEnd) (game.delayed ||= []).push({ step: 'end', afterTurn: -1, controller: o.controller, card: null, do: [{ sacrificeUid: o.uid }], text: `Sacrifice ${game.cardName(o)}` });
}
export const giveSpell = (sp, x) => { const had = sp.onEnter || {}; sp.onEnter = { ...had, ...x, counters: { ...(had.counters || {}), ...Object.fromEntries(Object.entries(x.counters || {}).map(([k, n]) => [k, n + (had.counters?.[k] || 0)])) } }; };
// "You may pay eight {E} rather than pay the mana cost for permanent spells you cast." (Nissa, Worldsoul Speaker)
export function energyInstead(game, pid, card, o) {
  if (o && !['hand', 'command'].includes(o.zone)) return null;
  const type = card.faces?.[o?.face || 0]?.type || card.type || '';
  if (/\b(Instant|Sorcery|Land)\b/.test(type)) return null;
  const s = staticsOf(game, pid).find((x) => x.energyInstead);
  return s ? { alt: 'energy', cost: '{0}', ok: (game.playerById(pid)?.counters?.energy || 0) >= s.energyInstead, why: `you have ${s.energyInstead} energy to pay`, energy: s.energyInstead } : null;
}
// Additional costs paid for the caster with what they'd miss least: { castCost: { tap: filter, n, label } } "tap an untapped Vampire you
// control", { castCost: { blight: n } } "blight 1" (a creature that can carry the counters first), { castCost: { bounce: filter } }
const payers = (game, pid, c) => field(game).filter((o) => o.controller === pid && matches(game, c.tap || c.bounce || 'creature', o, { controller: pid }) && (!c.tap || !o.tapped)).sort((a, b) => (c.blight ? (characteristics(game, b).toughness > c.blight) - (characteristics(game, a).toughness > c.blight) : 0) || worth(game, a) - worth(game, b));
export function castCostProblem(game, pid, script) {
  const c = script?.castCost;
  return !c || c.may || payers(game, pid, c).length >= (c.n || 1) ? null : `once you have ${c.label || 'a creature'} to pay with`;
}
export function payCastCost(game, p, script, name) {
  const c = script?.castCost;
  if (!c) return;
  for (const o of payers(game, p.id, c).slice(0, c.n || 1)) {
    const who = game.cardName(o);
    if (c.tap) { o.tapped = true; record(game, { type: 'tapped', uid: o.uid }); }
    if (c.blight) putCounters(game, o, '-1/-1', c.blight, p.id);
    if (c.bounce) moveObject(game, o, 'hand', { by: p.id, quiet: true });
    game.emit('note', { text: `${p.name} ${c.tap ? `tapped ${who}` : c.blight ? `put ${c.blight} -1/-1 counter${c.blight > 1 ? 's' : ''} on ${who}` : `returned ${who} to hand`} to cast ${name}.` }, { by: p.id });
  }
}
// "Ward—Blight 2." (Auntie Ool): the spell's controller puts two -1/-1 counters on a creature they control, or it's countered
export function blightWard(game, ctx, src) {
  const n = Number(/^Ward—Blight (\d+)/m.exec(src ? characteristics(game, src).text : '')?.[1]), spell = ctx.event?.spell && game.objects.get(ctx.event.spell);
  if (!n || spell?.zone !== 'stack') return null;
  return flow(game, ctx, 'blightWard', (ask) => {
    const pid = spell.controller, can = mine(game, pid);
    const [u] = ask('who', pid, `ward: put ${n} -1/-1 counters on a creature you control, or ${game.cardName(spell)} is countered`, [...can.map((o) => opt(game, o.uid)), { value: 'no', label: 'Let it be countered' }]);
    if (u === 'no') return EFFECTS.counter(game, { ...ctx, targets: [spell.uid] });
    putCounters(game, at(game, u), '-1/-1', n, pid);
    return `${game.playerName(pid)} blighted ${game.cardName(at(game, u))} for ward`;
  });
}
// Damage beyond what was lethal (Aegar, the Freezing Flame), looked at before the damage is marked; and what kinds of source hurt it
export function noteExcess(game, o, n, sources = [], { deathtouch = false, ctx = null, combat = false } = {}) {
  if (!game.turn || !(n > 0)) return;
  const c = characteristics(game, o), kinds = ((game.turn.hurtKinds ||= {})[o.uid] ||= []);
  for (const u of sources) { const s = game.objects.get(u); if (s) kinds.push([s.controller, s.zone === 'stack' ? 'spell' : characteristics(game, s).type]); }
  const sp = !sources.length && game.objects.get(ctx?.stackUid);
  if (sp && !sp.ability) kinds.push([sp.controller, 'spell']);
  const left = !c.creature ? o.counters?.loyalty ?? o.counters?.defense ?? 0 : deathtouch || sources.some((u) => hasKeyword(game, game.objects.get(u) || o, 'deathtouch') && u !== o.uid) ? Math.min(1, c.toughness - (o.damage || 0)) : c.toughness - (o.damage || 0);
  if (n > left && left >= 0) record(game, { type: 'excessDamage', uid: o.uid, controller: o.controller, n: n - left, extra: { kinds: [...kinds], creature: c.creature, combat } });
}
// "You choose which creatures block this turn and how those creatures block." (Berserker's Frenzy): what was chosen, in place of the player's own blocks
export function followPlan(game, p) {
  const plan = game.turn.blockPlan;
  for (const o of mine(game, p.id)) {
    o.blocking = null; delete o.blocksToo;
    const a = at(game, plan[o.uid]);
    if (a?.attacking === p.id && !late.cantBlock(game, o, a)) o.blocking = a.uid;
  }
}

// ---------------- conditions, counts, filter words, events ----------------
export function loadedIf(game, c, ctx) {
  if (c.fx) return !!IFS[c.fx](game, ctx, c.arg);
  if (c.playerHitBy) return (game.turn?.hitTypes || []).some((t) => new RegExp(`\\b${c.playerHitBy}\\b`).test(t)); // "if a player was dealt combat damage by a Zombie this turn"
  if (c.yardCreatures) return zone(game, 'graveyard', ctx.controller).filter((o) => /\bCreature\b/.test(typeOf(game, o))).length >= c.yardCreatures;
  if (c.hurtByKinds) return (ctx.event?.extra?.kinds || []).some(([pid, t]) => pid === ctx.controller && c.hurtByKinds.some((k) => t.includes(k)));
  if (c.putOnCreature) return !!game.turn?.putOnCreature?.[ctx.controller]; // "if you put a counter on a creature this turn"
  if (c.attackersInclude) return c.attackersInclude.every((t) => field(game).some((o) => o.attacking && o.controller === ctx.controller && matches(game, `permanent.${t}`, o, {}))); // "if a Pirate and a Vehicle attacked this combat"
  if (c.countersAmong) return those(game, 'permanent.you', ctx).filter((o) => /\b(Artifact|Creature)\b/.test(characteristics(game, o).type)).reduce((n, o) => n + Object.values(o.counters || {}).reduce((a, b) => a + b, 0), 0) >= c.countersAmong; // Lux Artillery
  if (c.selfAnyCounters) { const o = at(game, ctx.source); return !!o && Object.values(o.counters || {}).reduce((a, b) => a + b, 0) >= c.selfAnyCounters; } // Gavel of the Righteous
  if (c.yardLands) return zone(game, 'graveyard', ctx.controller).filter((o) => /\bLand\b/.test(typeOf(game, o))).length >= c.yardLands;
  if (c.sacrificedNontoken) return !!game.turn?.sacrificedNontoken?.[ctx.controller]; // Evendo Brushrazer
  if (c.commanderHere) return field(game).some((o) => o.isCommander && o.controller === ctx.controller && o.owner === ctx.controller); // Lieutenant
  if (c.targetCardIs) { const o = game.objects.get(ctx.targets?.[0]) || {}, card = game.card(o.card); return new RegExp(`\\b(?:${c.targetCardIs})\\b`).test(card?.type || '') || (card?.keywords || []).includes('Changeling'); } // "If it's a Zombie card"
  if (c.foeNonbasics) return foes(game, ctx.controller).some((p) => field(game).filter((o) => o.controller === p.id && /\bLand\b/.test(characteristics(game, o).type) && !/\bBasic\b/.test(characteristics(game, o).type)).length >= c.foeNonbasics); // Razorlash Transmogrant
  if (c.eventCardIs) return new RegExp(`\\b(?:${c.eventCardIs})\\b`).test(game.card(ctx.event?.card)?.type || ''); // "Whenever you discard a creature card"
  return undefined;
}
export const loadedLess = (game, o, targets) => late.less(game, o, targets);
export function loadedCount(game, spec, ctx) {
  const [name, arg] = String(spec).split(/:(.*)/s);
  const n = COUNTS[name] || NUM[name];
  if (!n) throw new Error(`Unknown count loaded:${name}`);
  return n(game, ctx, arg) || 0;
}
const COUNTS = {
  yoursDied: (game, ctx) => game.turn?.yoursDied?.[ctx.controller] || 0, // creatures that died under your control this turn
  zombies: (game, ctx) => Math.max(those(game, 'permanent.you.Zombie', ctx).length, zone(game, 'graveyard', ctx.controller).filter((o) => /\bZombie\b/.test(typeOf(game, o))).length), // Prophet of the Scarab
  theirCounters: (game, ctx) => field(game).filter((o) => o.controller === ctx.targets?.[0] && isCreature(game, o)).reduce((n, o) => n + Object.values(o.counters || {}).reduce((a, b) => a + b, 0), 0), // Ferrafor
  allYardLands: (game) => game.players.flatMap((p) => zone(game, 'graveyard', p.id)).filter((o) => /\bLand\b/.test(typeOf(game, o))).length, // Centaur Vinecrasher
  foesMoreCards: (game, ctx) => foes(game, ctx.controller).filter((p) => zoneList(game, 'hand', p.id).length > zoneList(game, 'hand', ctx.controller).length).length, // Wojek Investigator
  commanderMv: (game, ctx) => Math.max(0, ...[...game.objects.values()].filter((o) => o.isCommander && o.owner === ctx.controller && !o.token).map((o) => manaValueOf(game, o))), // Tangleweave Armor
  zombiesEverywhere: (game, ctx) => those(game, 'permanent.Zombie', ctx).length + game.players.flatMap((p) => zone(game, 'graveyard', p.id)).filter((o) => /\bZombie\b/.test(typeOf(game, o))).length, // Soulless One
  transmogrant: (game, ctx) => (loadedIf(game, { foeNonbasics: 4 }, ctx) ? 4 : 0),
};
export function loadedWord(game, q, o, ctx) {
  if (q === 'crewedIt') { const v = game.objects.get(ctx.source)?.crewedBy; return v?.turn === game.turn?.number && v.uids.includes(o.uid); } // Subterranean Schooner
  if (/^fx[A-Z]/.test(q)) return WORDS[q.slice(2)](game, o, ctx);
  return null;
}

export function loadedTriggers(game, ev, { each, watchers, add, field: on, triggersOf, out }) {
  const turn = game.turn;
  late.notes(game, ev);
  late.notesF?.(game, ev); // effects-batch-f.js
  // A trigger on any recorded event: { on: 'ev:lifeLoss', ok: name in OK }
  { const from = out.length, more = new Map();
    each(`ev:${ev.type}`, (x, t) => { const r = !t.ok || OK[t.ok](game, x, ev, t); if (r && typeof r === 'object') more.set(`${x.uid}|${t.text}`, r); return !!r; });
    for (const t of out.slice(from)) { const r = more.get(`${t.source}|${t.def.text}`); if (r) t.event = { ...ev, extra: { ...ev.extra, ...r } }; } }
  if (ev.type === 'move' && ev.from === 'battlefield' && ev.to === 'graveyard' && ev.creature && turn) (turn.yoursDied ||= {})[ev.controller] = (turn.yoursDied[ev.controller] || 0) + 1;
  if (ev.type === 'countersPut' && turn && game.objects.get(ev.uid) && isCreature(game, game.objects.get(ev.uid))) (turn.putOnCreature ||= {})[ev.by] = true;
  if (ev.type === 'move' && ev.sacrificed && !ev.token && turn) (turn.sacrificedNontoken ||= {})[ev.controller] = true;
  if (ev.type === 'move' && ev.to === 'graveyard' && !ev.token && /\bLand\b/.test(game.card(ev.card)?.type || '')) each('landCardToAnyYard', (x) => x.uid !== ev.newUid); // Centaur Vinecrasher
  if (ev.type === 'cast') {
    const sp = game.objects.get(ev.uid), p = game.playerById(ev.pid), type = sp && !sp.ability ? characteristics(game, sp).type || typeOf(game, sp) : '';
    if (sp && /\bArtifact\b/.test(type) && p?.nextSunburst === turn?.number) { sp.sunburst = true; delete p.nextSunburst; } // Solar Array
    if (sp && /\bArtifact\b/.test(type) && /\bCreature\b/.test(type) && staticsOf(game, ev.pid).some((s) => s.giveSunburst)) sp.sunburst = true; // Lux Artillery
    for (const u of sp ? ev.paidBy || [] : []) { const h = scriptPart(game, game.objects.get(u) || {}, 'manaGivesHaste'); if (h && h.split(' ').every((w) => new RegExp(`\\b${w}\\b`).test(type))) giveSpell(sp, { haste: true }); } // Carnelian Orb of Dragonkind
  }
  if (ev.type === 'move' && ev.to === 'battlefield' && !ev.token) { const o = at(game, ev.newUid); if (o?.evoked && !(scriptPart(game, o, 'triggers') || []).some((t) => t.if === 'evoked')) add(o.uid, o.card, o.controller, { on: 'etb', if: 'evoked', text: 'Evoked: sacrifice this creature.', do: [{ sacrifice: 'self' }] }, ev); }
  if (ev.type === 'combatDamageHits' && turn) for (const h of ev.hits) if (h.snap) (turn.hitTypes ||= []).push(characteristics(game, h.snap).type);
  // "When God-Eternal Oketra dies or is put into exile from the battlefield"
  if (ev.type === 'move' && ev.from === 'battlefield' && ['graveyard', 'exile'].includes(ev.to) && ev.snap && !ev.token) for (const t of triggersOf(game, ev.snap)) if (t.on === 'diesOrExiled') add(ev.newUid, ev.card, ev.controller, t, ev);
  if (ev.type === 'move' && ev.from === 'battlefield' && ev.to === 'graveyard') { // Aetherworks Marvel: itself too
    each('yourPermanentToGraveyard', (x) => x.controller === ev.controller);
    if (ev.snap) for (const t of triggersOf(game, ev.snap)) if (t.on === 'yourPermanentToGraveyard') add(ev.newUid, ev.card, ev.controller, t, ev);
  }
  if (ev.type === 'abilityActivated' && !game.objects.get(ev.stackUid)?.def?.from) each('opponentActivatesAny', (x) => x.controller !== ev.controller);
  if (ev.type === 'attackers' && turn?.blockChooser) add(null, turn.blockChooser.card, turn.blockChooser.pid, { on: 'attackers', text: 'You choose which creatures block this turn and how those creatures block.', do: [{ planBlocks: true }] }, ev); // Berserker's Frenzy
  if (ev.type === 'excessDamage') each('excessDamage', (x, t) => (!t.foes || ev.controller !== x.controller) && (!t.creature || ev.extra.creature) && (!t.noncombat || !ev.extra.combat));
  // offspring given by Zinnia: a 1/1 token copy as it enters
  if (ev.type === 'move' && ev.to === 'battlefield' && !ev.token) { const o = at(game, ev.newUid); if (o?.kicked && o.castFrom && !kickerOf(game.card(o.card), o.face || 0) && givenOffspring(game, o.controller, characteristics(game, o).type)) add(o.uid, o.card, o.controller, { on: 'etb', text: 'Offspring — When this creature enters, if its offspring cost was paid, create a 1/1 token copy of it.', do: [{ copyToken: 1, to: 'self', pt: [1, 1] }] }, ev); }
  if (ev.type === 'attack') { const d = ev.defenderPerm ? game.objects.get(ev.defenderPerm)?.controller : ev.defender; each('creatureAttacksYours', (x) => x.controller === d && x.controller !== ev.controller); } // "Whenever a creature attacks you or a planeswalker you control"
  // "Whenever a creature you control attacking causes a triggered ability of that creature to trigger" (Firebender Ascension): once for each
  if (ev.type === 'attack') for (const t of [...out]) if (t.source === ev.uid && t.def.on === 'attacks') for (const x of on) if (x.controller === t.controller) for (const w of triggersOf(game, x)) if (w.on === 'attackTriggers') add(x.uid, x.card, x.controller, w, { ...ev, extra: { source: t.source, card: t.card, name: t.name, def: structuredClone(t.def), event: ev } });
}

// ---------------- effects ----------------
const said = (parts) => parts.filter(Boolean).join('; ') || null;
export const energyOf = (game, pid) => game.playerById(pid)?.counters?.energy || 0;
// The card a dies / leaves trigger is about, where it went
export const goneCard = (game, ctx, zones = ['graveyard', 'exile']) => { const o = game.objects.get(ctx.event?.newUid) || game.objects.get(ctx.event?.uid); return o && zones.includes(o.zone) && !o.token ? o : null; };
export const asZombie = (game, pid, id, more = {}) => { const o = cardToken(game, pid, id, { pt: [4, 4], colors: ['B'], sub: ['Zombie'] }); if (o && more.tapped) o.tapped = true; if (o && more.haste) o.temp = { ...o.temp, keywords: [...(o.temp?.keywords || []), 'haste'] }; return o; };

export function loadedEffects() { return {
  fx(game, ctx, name, eff) { return flow(game, ctx, `fx:${name}`, (ask, once) => FX[name](game, ctx, ask, once, eff?.arg, eff) ?? null); },
  // "you may copy that ability. You may choose new targets for the copy." (Firebender Ascension): the ability triggers once more
  copyAttackTrigger(game, ctx) {
    const c = ctx.event?.extra;
    if (!c) return null;
    (game.pendingTriggers ||= []).push({ source: c.source, card: c.card, controller: ctx.controller, name: c.name || ctx.name, def: { ...c.def, on: 'reflex' }, event: c.event });
    return 'copied that ability';
  },
  // Berserker's Frenzy: two d20, the lower ignored
  berserkersFrenzy(game, ctx) {
    return flow(game, ctx, 'frenzy', (ask, once) => {
      const pid = ctx.controller, n = once('roll', () => {
        const dice = [1 + Math.floor(rand() * 20), 1 + Math.floor(rand() * 20)], best = Math.max(...dice);
        game.lastRoll = { pid, result: best };
        game.emit('roll', { pid, sides: 20, results: dice, add: 0, text: `${game.playerName(pid)} rolled two d20 for ${ctx.name}: ${dice.join(' and ')} (${best}).` }, { by: null, manual: false });
        record(game, { type: 'dieRolled', pid, sides: 20, natural: best, first: true });
        return best;
      });
      const all = field(game).filter((o) => isCreature(game, o));
      if (n < 15) {
        const got = ask('who', pid, `${n}: choose any number of creatures. They block this turn if able`, all.map((o) => opt(game, o.uid)), 0, 99);
        for (const u of got) { const o = at(game, u); o.temp = { ...o.temp, rules: [...(o.temp?.rules || []), 'mustBlock'] }; }
        return got.length ? `${names(game, got.map((u) => at(game, u)))} must block this turn if able` : null;
      }
      if (all.some((o) => o.attacking)) return EFFECTS.planBlocks(game, { ...ctx, answer: null }) || `${n}`;
      game.turn.blockChooser = { pid, name: ctx.name, card: game.objects.get(ctx.stackUid)?.card ?? null };
      return `${n}: ${game.playerName(pid)} chooses how creatures block this turn, once attackers are declared`;
    });
  },
  // "You choose which creatures block this turn and how those creatures block.": asked as attackers are declared
  planBlocks(game, ctx) {
    return flow(game, ctx, 'plan', (ask) => {
      const all = field(game).filter((o) => isCreature(game, o)), atk = all.filter((o) => o.attacking), plan = {};
      for (const b of all.filter((o) => !o.attacking && atk.some((a) => a.attacking === o.controller))) {
        const can = atk.filter((a) => a.attacking === b.controller && !late.cantBlock(game, b, a));
        if (can.length) { const [u] = ask(b.uid, ctx.controller, `what does ${game.cardName(b)} (${game.playerName(b.controller)}) block?`, [{ value: 'none', label: 'Nothing' }, ...can.map((a) => opt(game, a.uid))]); if (u !== 'none') plan[b.uid] = u; }
      }
      game.turn.blockPlan = plan;
      return `${game.playerName(ctx.controller)} chose how creatures block`;
    });
  },
  // Hazel of the Rootbloom: X untapped tokens tapped, X mana in any combination of colors
  hazelMana(game, ctx) {
    return flow(game, ctx, 'hazel', (ask) => {
      const can = those(game, 'permanent.you.token.untapped', ctx);
      const got = ask('tap', ctx.controller, 'tap any number of untapped tokens you control: that much mana', can.map((o) => opt(game, o.uid)), 0, 99);
      if (!got.length) return null;
      const LAB = { W: 'White', U: 'Blue', B: 'Black', R: 'Red', G: 'Green' }, colors = got.map((_, i) => ask(`c${i}`, ctx.controller, `mana ${i + 1} of ${got.length}: which color?`, 'GBWUR'.split('').map((c) => ({ value: c, label: LAB[c] })))[0]);
      for (const u of got) { at(game, u).tapped = true; record(game, { type: 'tapped', uid: u }); }
      return EFFECTS.addMana(game, ctx, colors.map((c) => `{${c}}`).join(''), {});
    });
  },
  // "create a token that's a copy of target token you control. If that token is a Squirrel, instead create two" (Hazel)
  hazelCopies(game, ctx) { const o = at(game, ctx.targets?.[0]); return o && EFFECTS.copyToken(game, ctx, matches(game, 'permanent.Squirrel', o, {}) ? 2 : 1, { to: 'target' }); },
  // New Blood: "Change the text of that creature by replacing all instances of one creature type with Vampire."
  newBlood(game, ctx) {
    return flow(game, ctx, 'newBlood', (ask) => {
      const o = at(game, ctx.targets?.[0]);
      if (!o) return null;
      const subs = (characteristics(game, o).type.split(/\s+[—-]\s+/)[1] || '').split(/\s+/).filter((t) => t && t !== 'Vampire');
      const [from] = ask('type', ctx.controller, `replace which creature type of ${game.cardName(o)} with Vampire?`, subs.map((t) => ({ value: t, label: t })));
      if (from) o.typeSwap = [from, 'Vampire']; else o.addTypes = [...(o.addTypes || []), 'Vampire'];
      return `${game.cardName(o)} is a Vampire${from ? ` in place of ${/^[AEIOU]/.test(from) ? 'an' : 'a'} ${from}` : ''}`;
    });
  },
  // "create a tapped token that's a copy of that card, except it's a 4/4 black Zombie" (Hashaton): the discarded card
  zombieOfCard(game, ctx, more) {
    const id = ctx.event?.card, o = id && asZombie(game, ctx.controller, id, more);
    return o ? `${game.playerName(ctx.controller)} created a 4/4 black Zombie copy of ${game.card(id).name}` : null;
  },
  blocksIfAble(game, ctx) { const o = at(game, ctx.targets?.[0]); if (!o) return null; o.temp = { ...o.temp, rules: [...(o.temp?.rules || []), 'mustBlock'] }; return `${game.cardName(o)} blocks this turn if able`; },
  // God-Pharaoh's Gift: "exile a creature card from your graveyard. If you do, create a token that's a copy of that card, except it's a 4/4 black Zombie. It gains haste until end of turn."
  pharaohsGift(game, ctx) {
    return flow(game, ctx, 'gift', (ask) => {
      const can = zone(game, 'graveyard', ctx.controller).filter((o) => /\bCreature\b/.test(typeOf(game, o)));
      const [u] = ask('who', ctx.controller, 'exile a creature card from your graveyard for a 4/4 black Zombie copy of it with haste? (or choose none)', can.map((o) => opt(game, o.uid)), 0, 1);
      const o = u && game.objects.get(u);
      if (!o) return null;
      const id = o.card;
      moveObject(game, o, 'exile', { by: null, quiet: true });
      asZombie(game, ctx.controller, id, { haste: true });
      return `${game.playerName(ctx.controller)} exiled ${game.card(id).name} and created a 4/4 black Zombie copy of it with haste`;
    });
  },
  // "you may put it into its owner's library third from the top" (the God-Eternals), wherever it went
  thirdFromTop(game, ctx) {
    const o = goneCard(game, ctx);
    if (!o) return null;
    const name = game.cardName(o);
    moveObject(game, o, 'library', { by: null, quiet: true, index: 2 });
    return `${name} was put into ${game.playerName(o.owner)}'s library third from the top`;
  },
  // An embalmed Clone: the token enters as a copy of a creature you choose, white and a Zombie too, with no mana cost
  embalmClone(game, ctx, spec) {
    return flow(game, ctx, 'embalm', (ask) => {
      const [u] = ask('copy', ctx.controller, 'the token enters as a copy of which creature? (or choose none)', those(game, spec.clone.filter, ctx).map((o) => opt(game, o.uid)), 0, 1);
      if (!u) return 'the token copied nothing';
      const { said: s, made } = entered(game, () => EFFECTS.copyToken(game, { ...ctx, targets: [u] }, 1, { to: 'target', addSub: spec.addType }));
      for (const o of made) if (o.token) { o.token.colors = [...spec.colors]; o.token.noCost = true; }
      return s;
    });
  },
  // "Search your graveyard, hand, and/or library for a card named … and put it onto the battlefield." (Gate to the Afterlife)
  fetchAnywhere(game, ctx, name) {
    return flow(game, ctx, 'fetch', (ask) => {
      const pid = ctx.controller, can = ['graveyard', 'hand', 'library'].flatMap((z) => zone(game, z, pid)).filter((o) => game.card(o.card)?.name === name);
      const [u] = ask('card', pid, `search your graveyard, hand and library for ${name}`, can.map((o) => ({ ...opt(game, o.uid), label: `${name} (${o.zone})` })), 0, 1, true);
      const o = u && game.objects.get(u);
      const { obj } = o ? moveObject(game, o, 'battlefield', { by: null, quiet: true, controller: pid }) : {};
      EFFECTS.shuffleMine?.(game, { ...ctx, answer: null }, true, {});
      return obj ? `${name} entered the battlefield` : `found no ${name}`;
    });
  },
  // "create a token that's a copy of target permanent you control, except it's a 5/5 artifact creature in addition to its other types and has haste. Sacrifice it at …" (Saheeli, Radiant Creator)
  artifactCreatureCopy(game, ctx, pt) {
    const { said: s, made } = entered(game, () => EFFECTS.copyToken(game, ctx, 1, { to: 'target', haste: true, sacAtEnd: true, pt }));
    for (const o of made) if (o.token) { o.addTypes = [...(o.addTypes || []), 'Artifact', 'Creature'].filter((t) => !new RegExp(`\\b${t}\\b`).test(characteristics(game, o).type)); if (!o.addTypes.length) delete o.addTypes; }
    return s;
  },
  // "you may pay one or more {E}. If you do, …": the amount is `paidX`
  payAnyEnergy(game, ctx, v, eff) {
    return flow(game, ctx, 'energy', (ask) => {
      const pid = ctx.controller, most = Math.min(energyOf(game, pid), v?.most ?? 99), r = game.objects.get(ctx.stackUid)?.resolving;
      if (!most) return `${game.playerName(pid)} has no energy to pay`;
      const n = Number(ask('n', pid, `pay any amount of energy? (you have ${energyOf(game, pid)})`, [...Array.from({ length: most }, (_, i) => ({ value: String(most - i), label: `Pay ${most - i} energy`, ...(!i && { primary: true }) })), { value: '0', label: "Don't pay" }])[0]);
      if (!n) return `${game.playerName(pid)} paid no energy`;
      game.playerById(pid).counters.energy -= n;
      if (r) r.paidX = n;
      mark(game, ctx, eff);
      return `${game.playerName(pid)} paid ${n} energy`;
    });
  },
  // "Double the number of each kind of counter you have." (Aetheric Amplifier)
  doubleYourCounters(game, ctx) {
    const p = game.playerById(ctx.controller), out = [];
    for (const [k, n] of Object.entries(p.counters || {})) if (n > 0) { p.counters[k] = n * 2; out.push(`${n * 2} ${k}`); }
    if (p.poison > 0) { p.poison *= 2; out.push(`${p.poison} poison`); }
    return out.length ? `${p.name} now has ${out.join(', ')}` : `${p.name} has no counters`;
  },
  // Confiscation Coup: "you may pay an amount of {E} equal to that permanent's mana value. If you do, gain control of it."
  confiscate(game, ctx) {
    return flow(game, ctx, 'coup', (ask) => {
      const o = at(game, ctx.targets?.[0]), pid = ctx.controller;
      if (!o) return null;
      const n = manaValueOf(game, o);
      if (energyOf(game, pid) < n) return `${game.playerName(pid)} has too little energy to pay ${n}`;
      if (ask('pay', pid, `pay ${n} energy to gain control of ${game.cardName(o)}? (you have ${energyOf(game, pid)})`, [{ value: 'yes', label: `Pay ${n} energy`, primary: true }, YES[1]])[0] !== 'yes') return `${game.playerName(pid)} paid no energy`;
      if (n) game.playerById(pid).counters.energy -= n;
      return EFFECTS.gainControl(game, ctx, true, { to: 'target' });
    });
  },
  // Look at (or exile, mill…) the top cards and cast one free, the rest on the bottom at random (Aetherworks Marvel): { n, kinds? }
  digCastFree(game, ctx, spec) {
    const pid = ctx.controller, top = zoneList(game, 'library', pid).slice(0, spec.n);
    if (!top.length) return null;
    const { made } = { made: top.map((u) => moveObject(game, game.objects.get(u), 'exile', { by: null, quiet: true }).obj).filter(Boolean) };
    if (!spec.reveal) for (const o of made) o.restBottom = true;
    EFFECTS.castFromHandFree(game, ctx, { zones: ['exile'], only: made.map((o) => o.uid), count: spec.count || 1, ...(spec.kinds && { kinds: spec.kinds }), ...(spec.mvLe != null && { mvLe: spec.mvLe }), prompt: `cast ${spec.count > 1 ? 'spells' : 'a spell'} from among them without paying ${spec.count > 1 ? 'their mana costs' : 'its mana cost'}?` });
    later(game, ctx, 'none', [], '');
    game.delayed.pop();
    (game.pendingTriggers ||= []).push({ source: ctx.source, card: game.objects.get(ctx.source)?.card ?? null, controller: pid, name: ctx.name, def: { on: 'reflex', text: 'Put the rest on the bottom of your library in a random order.', do: [{ bottomRest: made.map((o) => o.uid) }] }, event: null });
    return `${game.playerName(pid)} looked at the top ${made.length} cards`;
  },
  bottomRest(game, ctx, uids) {
    const left = uids.map((u) => game.objects.get(u)).filter((o) => o?.zone === 'exile').sort(() => rand() - 0.5);
    for (const o of left) moveObject(game, o, 'library', { by: null, quiet: true, index: -1 });
    return left.length ? `put ${left.length} card${left.length > 1 ? 's' : ''} on the bottom of the library` : null;
  },
  // Polluted Cistern: "each opponent loses 1 life for each card type among those cards"
  cisternDrain(game, ctx) {
    const kinds = new Set((ctx.event?.uids || [ctx.event?.newUid ?? ctx.event?.uid]).flatMap((u) => String(game.card(game.objects.get(u)?.card)?.type || '').match(/\b(Artifact|Battle|Creature|Enchantment|Instant|Kindred|Land|Planeswalker|Sorcery)\b/g) || []));
    return kinds.size ? EFFECTS.loseLife(game, ctx, kinds.size, { to: 'eachOpponent' }) : null;
  },
  // Auntie Ool: -1/-1 counters on a creature of yours draw a card; on another player's, that player loses 1 life
  auntieOol(game, ctx) { return ctx.event?.controller === ctx.controller ? EFFECTS.draw(game, ctx, 1, {}) : EFFECTS.loseLife(game, ctx, 1, { to: `pids:${ctx.event?.controller}` }); },
  // "blight 1": put that many -1/-1 counters on a creature you control. { blight: n } or { blight: { n, may } }, marked when it was done
  blight(game, ctx, v, eff) {
    const n = v?.n ?? v, pid = ctx.controller;
    return flow(game, ctx, `blight${eff?.to || ''}`, (ask) => {
      const out = [];
      for (const p of eff?.to === 'eachOpponent' ? foes(game, pid) : eff?.to === 'eachPlayer' ? inTurnOrder(game, pid) : eff?.to === 'target' ? ctx.targets.map((t) => game.playerById(t)).filter(Boolean) : [game.playerById(pid)]) {
        const [u] = ask(p.id, p.id, `blight ${n}: put ${n === 1 ? 'a -1/-1 counter' : `${n} -1/-1 counters`} on a creature you control${v?.may ? '? (or choose none)' : ''}`, mine(game, p.id).map((o) => opt(game, o.uid)), v?.may ? 0 : 1, 1);
        if (u) { putCounters(game, at(game, u), '-1/-1', n, p.id); mark(game, ctx, eff); out.push(`${p.name} blighted ${game.cardName(at(game, u))}`); }
      }
      return said(out);
    });
  },
  // Eventide's Shadow: "Remove any number of counters from among permanents on the battlefield. You draw cards and lose life equal to the number of counters removed this way."
  eventide(game, ctx) {
    return flow(game, ctx, 'eventide', (ask) => {
      const opts = field(game).flatMap((o) => Object.entries(o.counters || {}).flatMap(([k, n]) => Array.from({ length: Math.min(n, 20) }, (_, i) => ({ value: `${o.uid}|${k}|${i}`, label: `${k} from ${game.cardName(o)}${n > 1 ? ` (${i + 1})` : ''}`, card: o.card }))));
      const got = ask('which', ctx.controller, 'remove any number of counters: you draw that many cards and lose that much life', opts, 0, 99);
      for (const v of got) { const [u, k] = v.split('|'), o = at(game, u); o.counters[k] -= 1; if (!o.counters[k]) delete o.counters[k]; if (k === 'loyalty') o.loyaltySet = true; }
      return got.length ? said([`removed ${got.length} counter${got.length > 1 ? 's' : ''}`, EFFECTS.draw(game, ctx, got.length, {}), EFFECTS.loseLife(game, ctx, got.length, { to: 'you' })]) : null;
    });
  },
  // "put a land card from your hand or graveyard onto the battlefield tapped" (Dread Tiller): { zones, type, tapped }
  putFrom(game, ctx, spec, eff) {
    return flow(game, ctx, 'putFrom', (ask) => {
      const pid = ctx.controller, can = spec.zones.flatMap((z) => zone(game, z, pid)).filter((o) => new RegExp(`\\b(?:${spec.type})\\b`).test(typeOf(game, o)) && (spec.mvLe == null || manaValueOf(game, o) <= spec.mvLe));
      const got = ask('card', pid, `put ${spec.n > 1 ? `up to ${spec.n} cards` : 'a card'} onto the battlefield? (${spec.label})`, can.map((o) => ({ ...opt(game, o.uid), label: `${game.cardName(o)} (${o.zone})` })), 0, spec.n || 1, spec.zones.includes('hand'));
      const objs = got.map((u) => moveObject(game, game.objects.get(u), 'battlefield', { by: null, quiet: true, controller: pid }).obj).filter(Boolean);
      for (const o of objs) if (spec.tapped) o.tapped = true;
      if (objs.length) mark(game, ctx, eff);
      return objs.length ? `${names(game, objs)} entered the battlefield` : null;
    });
  },
  // Oft-Nabbed Goat: whoever activated it takes it, with a -1/-1 counter
  nabGoat(game, ctx) { return said([EFFECTS.draw(game, ctx, 1, {}), EFFECTS.gainControl(game, ctx, true, { to: 'self' }), EFFECTS.addCounter(game, ctx, { n: 1, kind: '-1/-1' }, { to: 'self' })]); },
  goatDies(game, ctx) {
    const n = ctx.event?.counters?.['-1/-1'] || 0, owner = ctx.event?.snap?.owner;
    if (!n) return null;
    drawCards(game, owner, n);
    return said([`${game.playerName(owner)} drew ${n}`, EFFECTS.loseLife(game, ctx, n, { to: `pids:${game.players.filter((p) => !p.lost && p.id !== owner).map((p) => p.id).join(',')}` })]);
  },
  // Puca's Covenant: another permanent card with mana value at most the counters that were on it
  covenantReturn(game, ctx) {
    return flow(game, ctx, 'covenant', (ask) => {
      const n = Object.values(ctx.event?.counters || {}).reduce((a, b) => a + b, 0), pid = ctx.controller;
      const can = zone(game, 'graveyard', pid).filter((o) => o.uid !== ctx.event?.uid && !/\b(Instant|Sorcery)\b/.test(typeOf(game, o)) && manaValueOf(game, o) <= n);
      const [u] = ask('card', pid, `return a permanent card with mana value ${n} or less to your hand? (or choose none)`, can.map((o) => opt(game, o.uid)), 0, 1);
      if (!u) return null;
      const name = game.cardName(game.objects.get(u));
      moveObject(game, game.objects.get(u), 'hand', { by: null, quiet: true });
      return `${name} returned to hand`;
    });
  },
  // The creature that died, onto the battlefield under your control
  stealDied(game, ctx, more) {
    const o = goneCard(game, ctx, ['graveyard']);
    const { obj } = o ? moveObject(game, o, 'battlefield', { by: null, quiet: true, controller: ctx.controller }) : {};
    if (!obj) return null;
    if (more?.counter) putCounters(game, obj, more.counter, 1, ctx.controller);
    return `${game.cardName(obj)} entered under ${game.playerName(ctx.controller)}'s control`;
  },
}; }
