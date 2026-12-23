// One-off effects of cards in the decks that the drafter doesn't read (lane C, round 42 on: Florian, …).
// The hand-written scripts are in cards/scripts-lanec.js.
import { moveObject, zoneList } from './zones.js';
import { shuffle } from './util.js';
import { characteristics } from './layers.js';
import { putCounters } from './counters.js';
import { copyFor, retarget } from './demonstrate.js';
import { countOf, matches, manaValueOf } from './targets-filter.js';
import { record } from './triggers.js';
import { staticsOf } from './statics.js';
import { rand } from './util.js';
import { EFFECTS } from './effects.js';

const picks = (ctx) => [...new Set([].concat(ctx.answer ?? []))];
const opt = (game, u) => ({ value: u, label: game.cardName(game.objects.get(u)), card: game.objects.get(u).card });
const wait = (pid, prompt, options, min, max, more = {}) => ({ wait: { pid, kind: 'resolve', private: true, prompt, options, min, max, ...more } });
const turnNo = (game) => game.turn?.number ?? 0;
const toBottom = (game, pid, uids) => {
  const lib = zoneList(game, 'library', pid);
  for (const u of shuffle([...uids])) { const i = lib.indexOf(u); if (i >= 0) { lib.splice(i, 1); lib.push(u); } }
};

// "Whenever you roll a die's highest natural result" (Netherese Puzzle-Ward): rollDie records 'dieRolled' (effects.js)
export function laneCTriggers(game, ev, { each }) {
  if (ev.type === 'dieRolled' && ev.natural === ev.sides) each('youRollMax', (x) => x.controller === ev.pid);
  if (ev.type === 'dieRolled' && ev.first) each('youRollDice', (x) => x.controller === ev.pid); // Barbarian Class
  // Immovable Rod: once it untaps, "for as long as this artifact remains tapped" is over
  if (ev.type === 'untapped') for (const u of game.zones.battlefield) { const x = game.objects.get(u); if (x.lockTapped && x.lockedBy === ev.uid) { delete x.lockedBy; delete x.lockTapped; } }
  // "Whenever you attack with a creature an opponent owns" (Nihiloor)
  if (ev.type === 'attack') { const a = game.objects.get(ev.uid); if (a && a.owner !== a.controller) each('youAttackWithStolen', (x) => x.controller === a.controller && a.owner !== x.controller); }
  // "Whenever equipped creature deals combat damage" (Holy Avenger, Sword of Hours): combat.js records how much (n)
  if (ev.type === 'combatDamageDealt') each('attachedDealsCombatDamage', (x) => x.attachedTo === ev.uid);
  // "Whenever a source you control deals 5 or more damage to a player" (Dragonborn Champion): noncombat (effects.js) and combat
  if (ev.type === 'playerDamaged') each('yourSourceBigHit', (x, t) => x.controller === ev.by && ev.n >= (t.n || 5));
  if (ev.type === 'combatDamageHits') for (const h of ev.hits || []) each('yourSourceBigHit', (x, t) => x.controller === h.controller && h.n >= (t.n || 5));
  // "Whenever enchanted player casts a noncreature spell" (Maddening Hex)
  if (ev.type === 'cast' && ev.noncreature) each('enchantedPlayerCastsNoncreature', (x) => x.enchantedPlayer === ev.pid);
}
// one die (first: the first of what is rolled together, for "Whenever you roll one or more dice"); Barbarian Class rolls one
// more and ignores the lowest (rollExtraDie)
const roll = (game, ctx, sides, first = true) => {
  let r = 1 + Math.floor(rand() * sides);
  if (first && staticsOf(game, ctx.controller).some((s) => s.rollExtraDie)) r = Math.max(r, 1 + Math.floor(rand() * sides));
  record(game, { type: 'dieRolled', pid: ctx.controller, sides, natural: r, first }); return r;
};

// Neverwinter Hydra: "As this creature enters, roll X d6. It enters with a number of +1/+1 counters on it equal to the total
// of those results." (zones.js entersWith { diceX: 6 })
export function rollXDice(game, o, x, sides) {
  if (!x) return 0;
  const ctx = { controller: o.controller, name: game.cardName(o) };
  const dice = Array.from({ length: x }, (_, i) => roll(game, ctx, sides, i === 0)), total = dice.reduce((a, b) => a + b, 0);
  game.lastRoll = { pid: o.controller, result: total };
  game.emit('roll', { pid: o.controller, sides, results: dice, add: 0, text: `${game.playerName(o.controller)} rolled ${x} d${sides} for ${ctx.name}: ${dice.join(', ')} (${total}).` }, { by: null, manual: false });
  return total;
}

export function laneCEffects() { return {
  // Demanding Dragon: "it deals 5 damage to target opponent unless that player sacrifices a creature of their choice."
  // { damageUnlessSac: { n, filter, label } }
  damageUnlessSac(game, ctx, spec) {
    const pid = (ctx.targets || []).find((t) => game.playerById(t)), p = pid && game.playerById(pid);
    if (!p || p.lost) return null;
    const mine = game.zones.battlefield.filter((u) => { const o = game.objects.get(u); return o.controller === pid && matches(game, spec.filter, o, { controller: pid, source: ctx.source }); });
    const hurt = () => { const src = game.objects.get(ctx.source); return EFFECTS.damage(game, { ...ctx, targets: [pid], source: src?.zone === 'battlefield' ? src.uid : ctx.source }, spec.n, { to: 'target' }); };
    if (!mine.length) return hurt();
    if (!ctx.answer) return wait(pid, `${ctx.name}: sacrifice a ${spec.label}, or take ${spec.n} damage`, [...mine.map((u) => ({ ...opt(game, u), label: `Sacrifice ${game.cardName(game.objects.get(u))}` })), { value: 'damage', label: `Take ${spec.n} damage` }], 1, 1, { private: false });
    const u = picks(ctx).find((v) => mine.includes(v));
    if (!u) return hurt();
    const name = game.cardName(game.objects.get(u));
    moveObject(game, game.objects.get(u), 'graveyard', { by: pid, quiet: true, sacrifice: true });
    return `${p.name} sacrificed ${name}`;
  },
  // Bag of Tricks: "Reveal cards from the top of your library until you reveal a creature card with mana value equal to the
  // result. Put that card onto the battlefield and the rest on the bottom of your library in a random order." { revealUntilMv: true }
  revealUntilMv(game, ctx) {
    const me = ctx.controller, want = game.lastRoll?.result ?? -1, lib = zoneList(game, 'library', me), seen = [];
    let hit = null;
    for (const u of [...lib]) { const o = game.objects.get(u); seen.push(u); if (/\bCreature\b/.test(game.card(o.card)?.type || '') && manaValueOf(game, o) === want) { hit = u; break; } }
    if (seen.length) game.emit('reveal', { pid: me, text: `${game.playerName(me)} revealed ${seen.length} card${seen.length === 1 ? '' : 's'}${hit ? `, ending with ${game.cardName(game.objects.get(hit))}` : ''}.` }, { by: null, manual: false });
    let said = `no creature card with mana value ${want}`;
    if (hit) { const o = moveObject(game, game.objects.get(hit), 'battlefield', { by: me, quiet: true, controller: me }).obj; said = `${game.cardName(o)} entered`; }
    toBottom(game, me, seen.filter((u) => u !== hit));
    return said;
  },
  // Druid of Purification: "starting with you, each player may choose an artifact or enchantment you don't control. Destroy
  // each permanent chosen this way." { druidPicks: true }
  druidPicks(game, ctx) {
    const me = ctx.controller, st = (game.objects.get(ctx.stackUid)?.resolving) || (ctx.resolving ||= {});
    const order = (() => { const l = game.players.filter((p) => !p.lost), i = Math.max(0, l.findIndex((p) => p.id === me)); return [...l.slice(i), ...l.slice(0, i)].map((p) => p.id); })();
    const can = () => game.zones.battlefield.filter((u) => { const o = game.objects.get(u); return o.controller !== me && /\b(Artifact|Enchantment)\b/.test(characteristics(game, o).type || ''); });
    st.druid ||= { i: 0, chosen: [] };
    if (ctx.answer != null && st.druid.i < order.length) { const u = picks(ctx).find((v) => can().includes(v)); if (u) st.druid.chosen.push(u); st.druid.i++; ctx.answer = null; }
    for (; st.druid.i < order.length; st.druid.i++) {
      const pid = order[st.druid.i];
      if (!can().length) continue;
      return wait(pid, `${ctx.name}: choose an artifact or enchantment ${game.playerName(me)} doesn't control to destroy, or none`, [...can().map((u) => opt(game, u)), { value: 'none', label: 'None' }], 1, 1, { private: false });
    }
    const chosen = [...new Set(st.druid.chosen)];
    delete st.druid;
    const out = chosen.map((u) => EFFECTS.destroy(game, { ...ctx, targets: [u] }, true, { to: 'target' })).filter(Boolean);
    return out.join(', ') || 'nothing was chosen';
  },
  // Kindred Summons: "Choose a creature type. Reveal cards from the top of your library until you reveal X creature cards of
  // the chosen type, where X is the number of creatures you control of that type. Put those cards onto the battlefield, then
  // shuffle the rest of the revealed cards into your library." { kindredSummons: true }
  kindredSummons(game, ctx) {
    const me = ctx.controller;
    const mineTypes = new Map();
    for (const u of game.zones.battlefield) { const o = game.objects.get(u), c = characteristics(game, o); if (o.controller !== me || !c.creature) continue; for (const t of (c.type.split(/\s+—\s+/)[1] || '').split(/\s+/).filter(Boolean)) mineTypes.set(t, (mineTypes.get(t) || 0) + 1); }
    if (!mineTypes.size) return 'no creatures to count';
    const types = [...mineTypes.keys()].sort((a, b) => mineTypes.get(b) - mineTypes.get(a));
    if (types.length > 1 && !ctx.answer) return wait(me, `${ctx.name}: choose a creature type`, types.map((t) => ({ value: t, label: `${t} (${mineTypes.get(t)})` })), 1, 1, { private: false });
    const type = types.includes([].concat(ctx.answer ?? [])[0]) ? [].concat(ctx.answer)[0] : types[0], x = mineTypes.get(type);
    const lib = zoneList(game, 'library', me), seen = [], hits = [];
    for (const u of [...lib]) { if (hits.length >= x) break; const o = game.objects.get(u); seen.push(u); const t = game.card(o.card)?.type || ''; if (/\bCreature\b/.test(t) && (new RegExp(`\\b${type}\\b`).test(t) || (game.card(o.card)?.keywords || []).some((k) => /^changeling$/i.test(k)))) hits.push(u); }
    const names = hits.map((u) => game.cardName(game.objects.get(u)));
    for (const u of hits) moveObject(game, game.objects.get(u), 'battlefield', { by: me, quiet: true, controller: me });
    const rest = seen.filter((u) => !hits.includes(u));
    for (const u of rest) { const i = lib.indexOf(u); if (i >= 0) lib.splice(i, 1); }
    lib.push(...rest); const sh = shuffle([...lib]); lib.splice(0, lib.length, ...sh);
    return `${game.playerName(me)} chose ${type}: ${names.length ? names.join(', ') : 'nothing'} entered`;
  },
  // Maddening Hex: "roll a d6. This Aura deals damage to that player equal to the result. Then attach this Aura to another
  // one of your opponents chosen at random." { hexJump: true } (after rollDie)
  hexJump(game, ctx) {
    const hex = game.objects.get(ctx.source), pid = hex?.enchantedPlayer;
    if (!hex || hex.zone !== 'battlefield' || !pid) return null;
    const said = EFFECTS.damage(game, { ...ctx, targets: [pid] }, game.lastRoll?.result || 0, { to: 'target' });
    const others = game.players.filter((p) => !p.lost && p.id !== ctx.controller && p.id !== pid);
    if (others.length) { const q = others[Math.floor(rand() * others.length)]; hex.enchantedPlayer = q.id; return `${said || ''}; ${game.cardName(hex)} moved to ${q.name}`; }
    return said;
  },
  // Gryff's Boon: "Return this card from your graveyard to the battlefield attached to target creature." { returnAttachedTo: true }
  returnAttachedTo(game, ctx) {
    const me = game.objects.get(ctx.source), t = game.objects.get(ctx.targets?.[0]);
    if (!me || me.zone !== 'graveyard' || !t || t.zone !== 'battlefield') return null;
    const o = moveObject(game, me, 'battlefield', { by: ctx.controller, quiet: true, controller: ctx.controller }).obj;
    if (o) o.attachedTo = t.uid;
    return `${game.cardName(o || me)} returned attached to ${game.cardName(t)}`;
  },
  // Holy Avenger: "you may put an Aura card from your hand onto the battlefield attached to it." { auraFromHandOnto: true }
  auraFromHandOnto(game, ctx) {
    const me = ctx.controller, host = game.objects.get(ctx.event?.uid);
    if (!host || host.zone !== 'battlefield') return null;
    const auras = zoneList(game, 'hand', me).filter((u) => /\bAura\b/.test(game.card(game.objects.get(u)?.card)?.type || ''));
    if (!auras.length) return 'no Aura card in hand';
    if (!ctx.answer) return wait(me, `${ctx.name}: put which Aura onto ${game.cardName(host)}?`, [...auras.map((u) => opt(game, u)), { value: 'none', label: 'None' }], 1, 1);
    const u = picks(ctx).find((v) => auras.includes(v));
    if (!u) return null;
    const o = moveObject(game, game.objects.get(u), 'battlefield', { by: me, quiet: true, controller: me }).obj;
    if (o) o.attachedTo = host.uid;
    return `${game.cardName(o)} entered attached to ${game.cardName(host)}`;
  },
  // Sword of Hours: "roll a d12. If the result is greater than the damage dealt or the result is 12, double the number of
  // +1/+1 counters on that creature." (after rollDie) { hoursDouble: true }
  hoursDouble(game, ctx) {
    const host = game.objects.get(ctx.event?.uid), r = game.lastRoll?.result || 0;
    if (!host || host.zone !== 'battlefield' || !(r > (ctx.event?.n || 0) || r === 12)) return `${r} isn't enough`;
    const n = host.counters?.['+1/+1'] || 0;
    if (n > 0) putCounters(game, host, '+1/+1', n, ctx.controller);
    return `${game.cardName(host)} has ${n * 2} +1/+1 counters`;
  },
  // Catti-brie: "Remove all +1/+1 counters from Catti-brie: It deals X damage to target attacking or blocking creature an
  // opponent controls, where X is the number of counters removed this way." (removed as it resolves) { cattiShot: true }
  cattiShot(game, ctx) {
    const me = game.objects.get(ctx.source), t = game.objects.get(ctx.targets?.[0]);
    const n = me?.zone === 'battlefield' ? me.counters?.['+1/+1'] || 0 : 0;
    if (me && n) delete me.counters['+1/+1'];
    if (!n || !t || t.zone !== 'battlefield') return `${n} counters removed`;
    return EFFECTS.damage(game, { ...ctx, targets: [t.uid] }, n, { to: 'target' });
  },
  // "Roll two d6 and choose one result. … that result … the other result" (the Endeavors): game.lastRoll { result, other }
  rollTwoChoose(game, ctx, sides) {
    const st = (game.objects.get(ctx.stackUid)?.resolving) || (ctx.resolving ||= {}), me = ctx.controller;
    if (!st.dice) {
      st.dice = [roll(game, ctx, sides), roll(game, ctx, sides, false)];
      game.emit('roll', { pid: me, sides, results: [...st.dice], add: 0, text: `${game.playerName(me)} rolled two d${sides} for ${ctx.name}: ${st.dice.join(' and ')}.` }, { by: null, manual: false });
      if (st.dice[0] !== st.dice[1]) return wait(me, `${ctx.name}: which result is "that result"? (the other is the other result)`, st.dice.map((d, i) => ({ value: String(i), label: `${d} (the other is ${st.dice[1 - i]})` })), 1, 1, { private: false });
    }
    const i = Number([].concat(ctx.answer ?? '0')[0]) === 1 ? 1 : 0;
    game.lastRoll = { pid: me, result: st.dice[i], other: st.dice[1 - i] };
    delete st.dice;
    return `${game.playerName(me)} chose ${game.lastRoll.result}; the other result is ${game.lastRoll.other}`;
  },
  // "Roll a d20 and add the number of cards in your hand" (Diviner's Portent) / "… the total mana value of those cards"
  // (Song of Inspiration: targetsMv): { rollAdd: { sides, add?: n, targetsMv? } }; game.lastRoll { result: the total, added }
  rollAdd(game, ctx, spec) {
    const me = ctx.controller;
    const add = spec.targetsMv ? (ctx.targets || []).map((u) => game.objects.get(u)).filter((o) => o?.zone === 'graveyard').reduce((n, o) => n + manaValueOf(game, o), 0) : Number(spec.add) || 0;
    const r = roll(game, ctx, spec.sides);
    game.lastRoll = { pid: me, result: r + add, added: add, natural: r };
    game.emit('roll', { pid: me, sides: spec.sides, results: [r], add, text: `${game.playerName(me)} rolled a d${spec.sides} for ${ctx.name}: ${r}${add ? ` + ${add} = ${r + add}` : ''}.` }, { by: null, manual: false });
    return `rolled ${r}${add ? ` + ${add} = ${r + add}` : ''}`;
  },
  // Valiant Endeavor: "Destroy each creature with power greater than or equal to that result." { destroyPowerAtLeast: n }
  destroyPowerAtLeast(game, ctx, n) {
    const gone = [];
    for (const u of [...game.zones.battlefield]) { const o = game.objects.get(u); const c = o && characteristics(game, o); if (c?.creature && (c.power || 0) >= n) { const r = EFFECTS.destroy(game, { ...ctx, targets: [u] }, true, { to: 'target' }); if (r) gone.push(r); } }
    return gone.join(', ') || `no creature has power ${n} or greater`;
  },
  // Grave Endeavor: "Return a creature card from your graveyard to the battlefield with a number of +1/+1 counters on it
  // equal to that result." { reanimateWithCounters: n }
  reanimateWithCounters(game, ctx, n) {
    const me = ctx.controller, yard = zoneList(game, 'graveyard', me).filter((u) => /\bCreature\b/.test(game.card(game.objects.get(u)?.card)?.type || '') && u !== ctx.stackUid);
    if (!yard.length) return 'no creature card in the graveyard';
    if (yard.length > 1 && !ctx.answer) return wait(me, `${ctx.name}: return which creature card (with ${n} +1/+1 counters)?`, yard.map((u) => opt(game, u)), 1, 1, { private: false });
    const u = picks(ctx).find((v) => yard.includes(v)) || yard[0];
    const o = moveObject(game, game.objects.get(u), 'battlefield', { by: me, quiet: true, controller: me }).obj;
    if (o && n > 0) putCounters(game, o, '+1/+1', n, me);
    return `${o ? game.cardName(o) : 'it'} returned with ${n} +1/+1 counters`;
  },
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
  // Vanish into Memory: "Exile target creature. You draw cards equal to that creature's power. At the beginning of your next
  // upkeep, return that card to the battlefield under its owner's control. If you do, discard cards equal to that creature's
  // toughness." { vanishIntoMemory: true }; the return is { vanishReturn: { uid, toughness } } (a delayed trigger)
  vanishIntoMemory(game, ctx) {
    const o = game.objects.get(ctx.targets?.[0]);
    if (!o || o.zone !== 'battlefield') return null;
    const c = characteristics(game, o), power = Math.max(0, c.power || 0), toughness = Math.max(0, c.toughness || 0), name = game.cardName(o);
    const { obj } = moveObject(game, o, 'exile', { by: null, quiet: true });
    const drew = power ? EFFECTS.draw(game, ctx, power, {}) : null;
    if (obj) (game.delayed ||= []).push({ step: 'upkeep', afterTurn: turnNo(game), turnOf: ctx.controller, controller: ctx.controller, card: obj.card,
      do: [{ vanishReturn: { uid: obj.uid, toughness } }], text: `${ctx.name}: return ${name} to the battlefield` });
    return [`${name} was exiled`, drew].filter(Boolean).join('; ');
  },
  vanishReturn(game, ctx, spec) {
    const st = (game.objects.get(ctx.stackUid)?.resolving) || (ctx.resolving ||= {});
    if (!st.vanished) {
      const o = game.objects.get(spec.uid);
      if (!o || o.zone !== 'exile') return 'that card has left exile';
      moveObject(game, o, 'battlefield', { by: null, quiet: true, controller: o.owner });
      st.vanished = `${game.cardName(o)} returned to the battlefield`;
    }
    if (!spec.toughness) return st.vanished;
    const r = EFFECTS.discard(game, ctx, spec.toughness, { to: 'you' });
    return r?.wait || r?.waitPeek ? r : [st.vanished, r].filter(Boolean).join('; ');
  },
  // Revivify: "Roll a d20 and add the number of creature cards in your graveyard that were put there from the battlefield
  // this turn. 1—14 | Return all [those cards] to your hand. 15+ | Return those cards to the battlefield." { revivify: true }
  revivify(game, ctx) {
    const me = ctx.controller, t = turnNo(game);
    const those = zoneList(game, 'graveyard', me).filter((u) => { const o = game.objects.get(u); return o.fellTurn === t && /\bCreature\b/.test(String(game.card(o.card)?.type || '')); });
    const r = roll(game, ctx, 20), total = r + those.length;
    game.lastRoll = { pid: me, result: total };
    game.emit('roll', { pid: me, sides: 20, results: [r], add: those.length, text: `${game.playerName(me)} rolled ${r} + ${those.length} = ${total} for ${ctx.name}.` }, { by: null, manual: false });
    const to = total >= 15 ? 'battlefield' : 'hand';
    for (const u of those) moveObject(game, game.objects.get(u), to, { by: null, quiet: true, ...(to === 'battlefield' && { controller: me }) });
    return `${total}: ${those.length ? `${those.length} creature card${those.length === 1 ? '' : 's'} returned to ${to === 'hand' ? 'hand' : 'the battlefield'}` : 'no creature cards to return'}`;
  },
  // Cataclysmic Gearhulk: "each player chooses an artifact, a creature, an enchantment, and a planeswalker from among the nonland
  // permanents they control, then sacrifices the rest." { keepOneOfEach: ['Artifact', 'Creature', 'Enchantment', 'Planeswalker'] }
  keepOneOfEach(game, ctx, types) {
    const st = (game.objects.get(ctx.stackUid)?.resolving) || (ctx.resolving ||= {});
    const players = game.players.filter((p) => !p.lost).map((p) => p.id);
    const nonland = (pid) => game.zones.battlefield.filter((u) => { const o = game.objects.get(u); return o.controller === pid && !/\bLand\b/.test(characteristics(game, o).type); });
    st.keep ||= {}; st.step ??= 0;
    if (st.asked) { const [pid] = st.asked; const u = picks(ctx).find((v) => nonland(pid).includes(v)); if (u) (st.keep[pid] ||= []).push(u); delete st.asked; st.step++; }
    for (; st.step < players.length * types.length; st.step++) {
      const pid = players[Math.floor(st.step / types.length)], type = types[st.step % types.length];
      const can = nonland(pid).filter((u) => new RegExp(`\\b${type}\\b`).test(characteristics(game, game.objects.get(u)).type));
      if (!can.length) continue;
      if (can.length === 1) { (st.keep[pid] ||= []).push(can[0]); continue; }
      st.asked = [pid];
      return wait(pid, `${ctx.name}: keep which ${type.toLowerCase()}? The nonland permanents you don't choose are sacrificed`, can.map((u) => opt(game, u)), 1, 1, { private: false });
    }
    const out = [];
    for (const pid of players) {
      const gone = nonland(pid).filter((u) => !(st.keep[pid] || []).includes(u));
      for (const u of gone) moveObject(game, game.objects.get(u), 'graveyard', { by: pid, quiet: true, sacrifice: true });
      if (gone.length) out.push(`${game.playerName(pid)} sacrificed ${gone.length}`);
    }
    delete st.keep; delete st.step;
    return out.join('; ') || 'nothing was sacrificed';
  },
  // Nihiloor: "you gain 2 life and that player loses 2 life" (the attacking creature's owner). { drainOwner: 2 }
  drainOwner(game, ctx, n) {
    const a = game.objects.get(ctx.event?.uid), owner = a && game.playerById(a.owner);
    if (!owner) return null;
    const me = game.playerById(ctx.controller);
    EFFECTS.gainLife(game, ctx, n, { to: 'you' });
    EFFECTS.loseLife(game, ctx, n, { to: `pids:${owner.id}` });
    return `${me.name} gained ${n} life and ${owner.name} lost ${n} life`;
  },
  // Nihiloor: "for each opponent, tap up to one untapped creature you control. When you do, gain control of target creature that
  // player controls with power less than or equal to the tapped creature's power for as long as you control Nihiloor." { nihiloor: true }
  nihiloor(game, ctx) {
    const me = ctx.controller, src = game.objects.get(ctx.source);
    const st = (game.objects.get(ctx.stackUid)?.resolving) || (ctx.resolving ||= {});
    const opps = game.players.filter((p) => !p.lost && p.id !== me).map((p) => p.id);
    const kw = (o) => [...(characteristics(game, o).keywords || [])];
    const mine = () => game.zones.battlefield.filter((u) => { const o = game.objects.get(u); return o.controller === me && !o.tapped && characteristics(game, o).creature; });
    const theirs = (pid, pw) => game.zones.battlefield.filter((u) => { const o = game.objects.get(u), c = characteristics(game, o); return o.controller === pid && c.creature && (c.power || 0) <= pw && !kw(o).some((k) => /^(hexproof|shroud)$/i.test(k)); });
    st.i ??= 0; st.said ||= [];
    if (st.ask) {
      const a = picks(ctx)[0];
      if (st.ask === 'tap') {
        const o = mine().includes(a) && game.objects.get(a);
        if (o) { o.tapped = true; st.tapped = o.uid; st.power = characteristics(game, o).power || 0; st.said.push(`tapped ${game.cardName(o)}`); } else st.i++;
      } else {
        const o = theirs(opps[st.i], st.power).includes(a) && game.objects.get(a);
        if (o && src?.zone === 'battlefield') st.said.push(EFFECTS.gainControl(game, { ...ctx, targets: [o.uid] }, 'source', { to: 'target' }));
        delete st.tapped; st.i++;
      }
      delete st.ask;
    }
    for (; st.i < opps.length; ) {
      const pid = opps[st.i];
      if (st.tapped == null) {
        const can = mine().filter((u) => theirs(pid, characteristics(game, game.objects.get(u)).power || 0).length);
        if (!can.length) { st.i++; continue; }
        st.ask = 'tap';
        return wait(me, `${ctx.name}: tap an untapped creature you control to take a creature ${game.playerName(pid)} controls with power up to its power? (or choose none)`, can.map((u) => opt(game, u)), 0, 1);
      }
      const can = theirs(pid, st.power);
      if (!can.length) { delete st.tapped; st.i++; continue; }
      st.ask = 'take';
      return wait(me, `${ctx.name}: gain control of which creature ${game.playerName(pid)} controls?`, can.map((u) => opt(game, u)), 1, 1);
    }
    const out = st.said.filter(Boolean).join('; ');
    delete st.i; delete st.said;
    return out || 'nothing was taken';
  },
  // Immovable Rod: "For as long as this artifact remains tapped, another target permanent loses all abilities and can't attack
  // or block." (layers.js lockHolds) { lockWhileTapped: true }
  lockWhileTapped(game, ctx) {
    const src = game.objects.get(ctx.source), o = game.objects.get(ctx.targets?.[0]);
    if (!src || src.zone !== 'battlefield' || !src.tapped || !o || o.zone !== 'battlefield') return null;
    o.lockedBy = src.uid; o.lockTapped = true;
    return `${game.cardName(o)} loses all abilities and can't attack or block for as long as ${game.cardName(src)} remains tapped`;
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
