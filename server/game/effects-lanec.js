// One-off effects of cards in the decks that the drafter doesn't read (lane C, round 42 on: Florian, …).
// The hand-written scripts are in cards/scripts-lanec.js.
import { moveObject, zoneList, newObject, setController, becomeCopy } from './zones.js';
import { shuffle } from './util.js';
import { characteristics, hasKeyword } from './layers.js';
import { putCounters } from './counters.js';
import { copyFor, retarget } from './demonstrate.js';
import { countOf, matches, manaValueOf, sharesCreatureType, everyTypeFor as everyTypeLike } from './targets-filter.js';
import { record } from './triggers.js';
import { staticsOf } from './statics.js';
import { rand } from './util.js';
import { EFFECTS, who, dealDamage } from './effects.js';
import { scriptByName } from '../cards/registry.js';
import { auraHome } from './effects-precon.js';
import { exiledWithSource } from './borrowed.js';

const picks = (ctx) => [...new Set([].concat(ctx.answer ?? []))];
const opt = (game, u) => ({ value: u, label: game.cardName(game.objects.get(u)), card: game.objects.get(u).card });
const wait = (pid, prompt, options, min, max, more = {}) => ({ wait: { pid, kind: 'resolve', private: true, prompt, options, min, max, ...more } });
const turnNo = (game) => game.turn?.number ?? 0;
// "Copy it. You may cast the copy." / "Cast the copies if able without paying their mana costs." (Demilich, Spelltwine): a copy of the card
// put on the stack as a spell its controller cast, its targets chosen for it
function castCopyOf(game, pid, x) {
  const card = game.card(x.card), name = card?.faces?.[0]?.name || card?.name || game.cardName(x);
  const cp = newObject(game, { card: x.card, owner: pid, controller: pid, zone: 'stack', token: { spellCopy: true, name, text: card?.faces?.[0]?.text ?? card?.text ?? '' } });
  cp.face = 0;
  game.zones.stack.push(cp.uid);
  record(game, { type: 'cast', uid: cp.uid, pid, from: 'exile', noncreature: !/\bCreature\b/.test(card?.type || '') });
  retarget(game, cp, name);
  return name;
}
const toBottom = (game, pid, uids) => {
  const lib = zoneList(game, 'library', pid);
  for (const u of shuffle([...uids])) { const i = lib.indexOf(u); if (i >= 0) { lib.splice(i, 1); lib.push(u); } }
};

// "Whenever you roll a die's highest natural result" (Netherese Puzzle-Ward): rollDie records 'dieRolled' (effects.js)
const ZOMBIE = (n = 1, more = {}) => ({ ...(n !== 1 && { n }), name: 'Zombie', pt: [2, 2], colors: ['B'], types: 'Token Creature — Zombie', keywords: [], text: '', ...more });
const stOf = (game, ctx) => (game.objects.get(ctx.stackUid)?.resolving) || (ctx.resolving ||= {});
const isCreatureCard = (game, o) => /\bCreature\b/.test(String(game.card(o?.card)?.type || ''));
// Each listed player mills n: the cards now in graveyards
const millAll = (game, pids, n) => pids.flatMap((pid) => zoneList(game, 'library', pid).slice(0, n).map((u) => moveObject(game, game.objects.get(u), 'graveyard', { by: null, quiet: true }).obj).filter(Boolean).map((o) => o.uid));
const alive = (game) => game.players.filter((p) => !p.lost).map((p) => p.id);
// A token that's a copy of a card (by id), with exceptions: { pt, colors, sub (its creature types instead), addSub, keywords }
function cardToken(game, pid, id, ex = {}) {
  const card = game.card(id);
  if (!card) return null;
  const [front, back = ''] = String(card.type || '').split(/\s+—\s+/);
  const sub = ex.sub ? ex.sub.join(' ') : [back, ...(ex.addSub || [])].filter(Boolean).join(' ');
  const pt = ex.pt || (card.pt ? card.pt.map(Number) : null);
  const o = newObject(game, { card: id, owner: pid, controller: pid, zone: 'battlefield', token: { name: card.name, pt, colors: ex.colors || [...(card.colors || [])], types: `Token ${front}${sub ? ` — ${sub}` : ''}`, text: card.text || '', keywords: [...(card.keywords || []).map((k) => k.toLowerCase()), ...(ex.keywords || [])] } });
  if (ex.sub) o.animated = { main: front, types: [...ex.sub], ...(ex.colors && { colors: [...ex.colors] }), ...(ex.pt && { pt: [...ex.pt] }) }; // "except it's a 4/4 black Zombie": its creature types replaced
  game.zones.battlefield.push(o.uid);
  o.summoningSick = true; o.enteredTurn = game.turn?.number ?? 0;
  (game.trig ||= []).push({ type: 'move', from: null, to: 'battlefield', oldUid: null, newUid: o.uid, card: id, face: 0, controller: pid, owner: pid, token: true, creature: /\bCreature\b/.test(front), land: /\bLand\b/.test(front), keywords: [], counters: {} });
  return o;
}

// May this Aura card (in a hand or graveyard) enchant `host`? By its "Enchant …" (script.aura)
function canEnchant(game, aura, host) {
  const card = game.card(aura?.card);
  const want = card && scriptByName(card.name, card)?.aura;
  if (!want || want === 'player' || !host || host.zone !== 'battlefield') return false;
  if (want === 'creature') return !!characteristics(game, host).creature;
  return matches(game, want, host, { controller: aura.owner, source: aura.uid });
}
const isAuraCard = (game, o) => /\bAura\b/.test(String(game.card(o?.card)?.type || ''));
function putAuraOn(game, pid, u, host) {
  const o = game.objects.get(u);
  if (!o || !canEnchant(game, o, host)) return null;
  const { obj } = moveObject(game, o, 'battlefield', { by: pid, quiet: true, controller: pid });
  if (obj) obj.attachedTo = host.uid;
  return obj;
}

export function laneCTriggers(game, ev, { each }) {
  if (ev.type === 'dieRolled' && ev.natural === ev.sides) each('youRollMax', (x) => x.controller === ev.pid);
  if (ev.type === 'dieRolled' && ev.first) each('youRollDice', (x) => x.controller === ev.pid); // Barbarian Class
  // "At the beginning of enchanted player's upkeep" (Curse of Unbinding)
  if (ev.type === 'step' && ev.step === 'upkeep') each('enchantedPlayerUpkeep', (x) => x.enchantedPlayer === ev.active);
  // Immovable Rod: once it untaps, "for as long as this artifact remains tapped" is over
  if (ev.type === 'untapped') for (const u of game.zones.battlefield) { const x = game.objects.get(u); if (x.lockTapped && x.lockedBy === ev.uid) { delete x.lockedBy; delete x.lockTapped; } }
  // Decayed: "When it attacks, sacrifice it at end of combat."
  if (ev.type === 'attack') { const a = game.objects.get(ev.uid); if (a && hasKeyword(game, a, 'decayed')) (game.delayed ||= []).push({ step: 'endCombat', afterTurn: -1, controller: a.controller, card: a.card, do: [{ sacrificeUid: a.uid }], text: `Decayed: sacrifice ${game.cardName(a)}` }); }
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
  // Stitcher Geralf: "Each player mills three cards. Exile up to two creature cards put into graveyards this way. Create an X/X
  // blue Zombie creature token, where X is the total power of the cards exiled this way." { stitcher: 3 }
  stitcher(game, ctx, n) {
    const st = stOf(game, ctx);
    if (!st.milled) { st.milled = millAll(game, alive(game), n).filter((u) => isCreatureCard(game, game.objects.get(u))); if (st.milled.length && !ctx.answer) return wait(ctx.controller, `${ctx.name}: exile up to two creature cards milled this way (an X/X Zombie, X their total power)`, st.milled.map((u) => opt(game, u)), 0, Math.min(2, st.milled.length)); }
    const chosen = picks(ctx).filter((u) => st.milled.includes(u) && game.objects.get(u)?.zone === 'graveyard').slice(0, 2);
    delete st.milled;
    const x = chosen.reduce((t, u) => t + (parseInt(game.card(game.objects.get(u).card)?.pt?.[0], 10) || 0), 0);
    const names = chosen.map((u) => { const o = game.objects.get(u), nm = game.cardName(o); moveObject(game, o, 'exile', { by: null, quiet: true }); return nm; });
    const made = x > 0 ? EFFECTS.createToken(game, ctx, { name: 'Zombie', pt: [x, x], colors: ['U'], types: 'Token Creature — Zombie', keywords: [], text: '' }, {}) : null;
    return [`each player milled ${n}`, names.length ? `exiled ${names.join(' and ')}` : null, made].filter(Boolean).join('; ');
  },
  // Dread Summons: "Each player mills X cards. For each creature card put into a graveyard this way, you create a tapped 2/2 black
  // Zombie creature token." { dreadSummons: 'X' }
  dreadSummons(game, ctx) {
    const x = game.objects.get(ctx.stackUid)?.x ?? ctx.x ?? 0;
    const n = millAll(game, alive(game), x).filter((u) => isCreatureCard(game, game.objects.get(u))).length;
    const made = n ? EFFECTS.createToken(game, ctx, ZOMBIE(n, { tapped: true }), {}) : null;
    return [`each player milled ${x}`, made || 'no creature cards'].join('; ');
  },
  // Endless Ranks of the Dead: "create X 2/2 black Zombie creature tokens, where X is half the number of Zombies you control,
  // rounded down." { halfZombies: true }
  halfZombies(game, ctx) {
    const n = Math.floor(countOf(game, 'permanent.you.Zombie', ctx) / 2);
    return n ? EFFECTS.createToken(game, ctx, ZOMBIE(n), {}) : `${game.playerName(ctx.controller)} controls fewer than two Zombies`;
  },
  // Aetherspouts: "For each attacking creature, its owner puts it on their choice of the top or bottom of their library."
  aetherspouts(game, ctx) {
    const st = stOf(game, ctx);
    st.left ??= game.zones.battlefield.filter((u) => game.objects.get(u).attacking != null);
    st.said ||= [];
    if (st.asked) {
      const o = game.objects.get(st.asked), top = picks(ctx)[0] !== 'bottom';
      if (o?.zone === 'battlefield') { moveObject(game, o, 'library', { by: null, quiet: true, index: top ? 0 : -1 }); st.said.push(`${game.cardName(o)} to the ${top ? 'top' : 'bottom'}`); }
      delete st.asked;
    }
    const next = st.left.shift();
    if (next) {
      const o = game.objects.get(next);
      if (o?.zone === 'battlefield') { st.asked = next; return wait(o.owner, `${ctx.name}: put ${game.cardName(o)} on the top or the bottom of your library?`, [{ value: 'top', label: 'Top' }, { value: 'bottom', label: 'Bottom' }], 1, 1, { private: false }); }
      return EFFECTS.aetherspouts(game, { ...ctx, answer: null });
    }
    const out = st.said.join(', ');
    delete st.left; delete st.said;
    return out || 'no attacking creatures';
  },
  // Rooftop Storm is a static (mana.js payZeroFor); Curse of Unbinding: "that player reveals cards from the top of their library
  // until they reveal a creature card. Put that card onto the battlefield under your control. That player puts the rest of the
  // revealed cards into their graveyard." { unbinding: true }
  unbinding(game, ctx) {
    const pid = game.objects.get(ctx.source)?.enchantedPlayer;
    if (!pid || !game.playerById(pid)) return null;
    const lib = zoneList(game, 'library', pid), shown = [];
    let hit = null;
    for (const u of [...lib]) { const o = game.objects.get(u); shown.push(o); if (isCreatureCard(game, o)) { hit = o; break; } }
    if (hit) moveObject(game, hit, 'battlefield', { by: null, quiet: true, controller: ctx.controller });
    for (const o of shown) if (o !== hit && o.zone === 'library') moveObject(game, o, 'graveyard', { by: null, quiet: true });
    return `${game.playerName(pid)} revealed ${shown.length} card${shown.length === 1 ? '' : 's'}${hit ? `; ${game.playerName(ctx.controller)} put ${game.cardName(hit)} onto the battlefield` : ''}`;
  },
  // Dark Salvation: "Target player creates X 2/2 black Zombie creature tokens, then up to one target creature gets -1/-1 until end
  // of turn for each Zombie that player controls." { darkSalvation: true } (targets: player, creature)
  darkSalvation(game, ctx) {
    const x = game.objects.get(ctx.stackUid)?.x ?? ctx.x ?? 0;
    const [pid, cu] = ctx.targets || [];
    const p = game.playerById(pid);
    const made = p && x ? EFFECTS.createToken(game, { ...ctx, targets: [pid] }, ZOMBIE(x), { to: 'target' }) : null;
    const n = p ? countOf(game, 'permanent.you.Zombie', { controller: pid }) : 0;
    const c = game.objects.get(cu);
    const shrank = c?.zone === 'battlefield' && n ? EFFECTS.pump(game, { ...ctx, targets: [cu] }, [-n, -n], { to: 'target' }) : null;
    return [made, shrank].filter(Boolean).join('; ') || null;
  },
  // Ghouls' Night Out: "For each player, choose a creature card in that player's graveyard. Put those cards onto the battlefield
  // under your control. They're black Zombies in addition to their other colors and types and they gain decayed." { ghoulsNight: true }
  ghoulsNight(game, ctx) {
    const st = stOf(game, ctx), me = ctx.controller;
    st.ps ??= alive(game); st.got ||= [];
    if (st.asked) { const u = picks(ctx)[0]; if (zoneList(game, 'graveyard', st.asked).includes(u)) st.got.push(u); delete st.asked; }
    while (st.ps.length) {
      const pid = st.ps.shift();
      const can = zoneList(game, 'graveyard', pid).filter((u) => isCreatureCard(game, game.objects.get(u)));
      if (!can.length) continue;
      if (can.length === 1) { st.got.push(can[0]); continue; }
      st.asked = pid;
      return wait(me, `${ctx.name}: choose a creature card in ${game.playerName(pid)}'s graveyard`, can.map((u) => opt(game, u)), 1, 1);
    }
    const names = [];
    for (const u of st.got) {
      const o = game.objects.get(u);
      if (o?.zone !== 'graveyard') continue;
      const { obj } = moveObject(game, o, 'battlefield', { by: null, quiet: true, controller: me });
      if (obj) { obj.addColors = [...new Set([...(obj.addColors || []), 'B'])]; obj.addTypes = [...new Set([...(obj.addTypes || []), 'Zombie'])]; obj.keywordsKept = [...(obj.keywordsKept || []), 'decayed']; names.push(game.cardName(obj)); }
    }
    delete st.ps; delete st.got;
    return names.length ? `${game.playerName(me)} put ${names.join(', ')} onto the battlefield as decayed black Zombies` : 'no creature cards in graveyards';
  },
  // Tomb Tyrant: "Return a Zombie creature card at random from your graveyard to the battlefield." { randomZombieBack: true }
  randomZombieBack(game, ctx) {
    const can = zoneList(game, 'graveyard', ctx.controller).filter((u) => { const t = String(game.card(game.objects.get(u).card)?.type || ''); return /\bCreature\b/.test(t) && /\bZombie\b/.test(t); });
    if (!can.length) return null;
    const o = game.objects.get(can[Math.floor(rand() * can.length)]);
    moveObject(game, o, 'battlefield', { by: null, quiet: true, controller: ctx.controller });
    return `${game.cardName(o)} returned to the battlefield`;
  },
  // Hour of Eternity: "Exile X target creature cards from your graveyard. For each card exiled this way, create a token that's a copy
  // of that card, except it's a 4/4 black Zombie." { hourOfEternity: true }
  hourOfEternity(game, ctx) {
    const out = [];
    for (const u of ctx.targets || []) {
      const o = game.objects.get(u);
      if (o?.zone !== 'graveyard') continue;
      const id = o.card;
      moveObject(game, o, 'exile', { by: null, quiet: true });
      if (cardToken(game, ctx.controller, id, { pt: [4, 4], colors: ['B'], sub: ['Zombie'] })) out.push(game.card(id).name);
    }
    return out.length ? `${game.playerName(ctx.controller)} made 4/4 black Zombie copies of ${out.join(', ')}` : null;
  },
  // Cleaver Skaab: "Create two tokens that are copies of the sacrificed creature." { copiesOfSacrificed: 2 } (triggers.js keeps
  // what was sacrificed as the cost on the ability: st.sacrificed[0].card)
  copiesOfSacrificed(game, ctx, n) {
    const was = (game.objects.get(ctx.stackUid)?.sacrificed || []).at(-1);
    if (!was?.card && was?.token) { for (let i = 0; i < n; i++) EFFECTS.createToken(game, ctx, structuredClone(was.token), {}); return `${game.playerName(ctx.controller)} created ${n} copies of ${was.token.name}`; }
    if (!was?.card) return null;
    for (let i = 0; i < n; i++) cardToken(game, ctx.controller, was.card);
    return `${game.playerName(ctx.controller)} created ${n} copies of ${game.card(was.card)?.name || 'it'}`;
  },
  // Ravenous Rotbelly: "you may sacrifice up to three Zombies. When you sacrifice one or more Zombies this way, each opponent
  // sacrifices that many creatures of their choice." { rotbelly: 3 }
  rotbelly(game, ctx, most) {
    const me = ctx.controller, st = stOf(game, ctx);
    const mine = game.zones.battlefield.filter((u) => { const o = game.objects.get(u); return o.controller === me && /\bZombie\b/.test(characteristics(game, o).type); });
    if (st.n == null) {
      if (!ctx.answer) return mine.length ? wait(me, `${ctx.name}: sacrifice up to ${most} Zombies? (each opponent sacrifices that many creatures)`, mine.map((u) => opt(game, u)), 0, Math.min(most, mine.length)) : null;
      const chosen = picks(ctx).filter((u) => mine.includes(u)).slice(0, most);
      for (const u of chosen) moveObject(game, game.objects.get(u), 'graveyard', { by: me, quiet: true, sacrifice: true });
      st.n = chosen.length;
      if (!st.n) { delete st.n; return `${game.playerName(me)} sacrificed no Zombies`; }
      ctx = { ...ctx, answer: null };
    }
    const n = st.n;
    const r = EFFECTS.sacrificeEach(game, ctx, { filter: 'creature', n, label: 'creature' }, { to: 'eachOpponent' });
    if (r?.wait) return r;
    delete st.n;
    return [`${game.playerName(me)} sacrificed ${n} Zombie${n === 1 ? '' : 's'}`, r].filter(Boolean).join('; ');
  },
  // Roles (rule 111.10i, 303.7): "Create a Monster Role token attached to target creature." The creature keeps only the newest
  // Role this player controls on it. { role: 'Monster', to }
  role(game, ctx, kind, eff) {
    const out = [];
    for (const t of who(game, ctx, eff.to)) {
      const c = typeof t === 'string' ? game.objects.get(t) : t;
      if (!c || c.zone !== 'battlefield' || !characteristics(game, c).creature) continue;
      EFFECTS.createToken(game, ctx, { kind: `${kind} Role` }, {});
      const r = game.objects.get(game.zones.battlefield.at(-1));
      if (!r || r.token?.name !== `${kind} Role`) continue;
      r.attachedTo = c.uid;
      for (const u of [...game.zones.battlefield]) { const x = game.objects.get(u); if (x !== r && x.attachedTo === c.uid && x.controller === r.controller && /\bRole\b/.test(x.token?.types || '')) moveObject(game, x, 'graveyard', { by: null, quiet: true }); }
      out.push(`${game.cardName(c)} got a ${kind} Role`);
    }
    return out.join(', ') || null;
  },
  // Young Hero Role: "Whenever this creature attacks, if its toughness is 3 or less, put a +1/+1 counter on it."
  youngHero(game, ctx) {
    const o = game.objects.get(ctx.source);
    if (!o || o.zone !== 'battlefield' || (characteristics(game, o).toughness ?? 0) > 3) return null;
    putCounters(game, o, '+1/+1', 1, ctx.controller);
    return `${game.cardName(o)} got a +1/+1 counter`;
  },
  // Ox Drover: "target opponent creates a 2/4 white Ox creature token and you draw a card." { oxDrover: true }
  oxDrover(game, ctx) {
    const made = EFFECTS.createToken(game, ctx, { name: 'Ox', pt: [2, 4], colors: ['W'], types: 'Token Creature — Ox', keywords: [], text: '' }, { to: 'target' });
    return [made, EFFECTS.draw(game, ctx, 1, {})].filter(Boolean).join('; ');
  },
  // Ajani's Chosen: "create a 2/2 white Cat creature token. If that enchantment is an Aura, you may attach it to the token."
  ajaniCat(game, ctx) {
    const st = stOf(game, ctx);
    if (!st.cat) {
      EFFECTS.createToken(game, ctx, { name: 'Cat', pt: [2, 2], colors: ['W'], types: 'Token Creature — Cat', keywords: [], text: '' }, {});
      st.cat = game.zones.battlefield.at(-1);
      const e = game.objects.get(ctx.event?.newUid ?? ctx.event?.uid);
      if (e?.zone === 'battlefield' && /\bAura\b/.test(characteristics(game, e).type) && e.controller === ctx.controller) { st.aura = e.uid; return wait(ctx.controller, `${ctx.name}: attach ${game.cardName(e)} to the Cat?`, [{ value: 'yes', label: 'Attach it' }, { value: 'no', label: 'Leave it' }], 1, 1); }
    }
    const a = game.objects.get(st.aura), cat = game.objects.get(st.cat);
    delete st.cat; delete st.aura;
    if (a && cat && picks(ctx)[0] === 'yes' && a.zone === 'battlefield' && cat.zone === 'battlefield') { a.attachedTo = cat.uid; return `created a Cat and attached ${game.cardName(a)} to it`; }
    return 'created a 2/2 Cat';
  },
  // Retether: "Return each Aura card from your graveyard to the battlefield. Only creatures can be enchanted this way." Each goes on
  // a creature its controller picks. { retether: true }
  retether(game, ctx) {
    const me = ctx.controller, st = stOf(game, ctx);
    st.left ??= zoneList(game, 'graveyard', me).filter((u) => isAuraCard(game, game.objects.get(u)));
    st.n ??= 0;
    if (st.asked) { const host = game.objects.get(picks(ctx)[0]); if (putAuraOn(game, me, st.asked, host)) st.n++; delete st.asked; }
    while (st.left.length) {
      const u = st.left.shift(), a = game.objects.get(u);
      const hosts = game.zones.battlefield.filter((h) => canEnchant(game, a, game.objects.get(h)) && characteristics(game, game.objects.get(h)).creature);
      if (!hosts.length) continue;
      if (hosts.length === 1) { if (putAuraOn(game, me, u, game.objects.get(hosts[0]))) st.n++; continue; }
      st.asked = u;
      return wait(me, `${ctx.name}: put ${game.cardName(a)} onto which creature?`, hosts.map((h) => opt(game, h)), 1, 1);
    }
    const n = st.n; delete st.left; delete st.n;
    return `${game.playerName(me)} returned ${n} Aura${n === 1 ? '' : 's'}`;
  },
  // Unfinished Business: "Return target creature card from your graveyard to the battlefield, then return up to two target Aura
  // and/or Equipment cards from your graveyard to the battlefield attached to that creature." { unfinishedBusiness: true }
  unfinishedBusiness(game, ctx) {
    const me = ctx.controller, st = stOf(game, ctx);
    if (!st.host) {
      const c = game.objects.get(ctx.targets?.[0]);
      if (!c || c.zone !== 'graveyard') return null;
      st.host = moveObject(game, c, 'battlefield', { by: me, quiet: true, controller: me }).obj?.uid;
      const host = game.objects.get(st.host);
      const can = zoneList(game, 'graveyard', me).filter((u) => { const x = game.objects.get(u); return (isAuraCard(game, x) && canEnchant(game, x, host)) || /\bEquipment\b/.test(game.card(x.card)?.type || ''); });
      if (host && can.length) return wait(me, `${ctx.name}: return up to two Aura and/or Equipment cards attached to ${game.cardName(host)}`, can.map((u) => opt(game, u)), 0, Math.min(2, can.length));
    }
    const host = game.objects.get(st.host); delete st.host;
    if (!host) return null;
    const out = [`${game.cardName(host)} returned to the battlefield`];
    for (const u of picks(ctx).slice(0, 2)) {
      const x = game.objects.get(u);
      if (!x || x.zone !== 'graveyard' || x.owner !== me) continue;
      if (isAuraCard(game, x)) { const a = putAuraOn(game, me, u, host); if (a) out.push(`${game.cardName(a)} attached`); }
      else if (/\bEquipment\b/.test(game.card(x.card)?.type || '')) { const { obj } = moveObject(game, x, 'battlefield', { by: me, quiet: true, controller: me }); if (obj) { obj.attachedTo = host.uid; out.push(`${game.cardName(obj)} attached`); } }
    }
    return out.join('; ');
  },
  // Songbirds' Blessing: "reveal cards from the top of your library until you reveal an Aura card. You may put that card onto the
  // battlefield. If you don't, put it into your hand. Put the rest on the bottom of your library in a random order."
  songbirds(game, ctx) {
    const me = ctx.controller, st = stOf(game, ctx);
    if (!st.found) {
      const lib = zoneList(game, 'library', me), shown = [];
      let hit = null;
      for (const u of lib) { shown.push(u); if (isAuraCard(game, game.objects.get(u))) { hit = u; break; } }
      toBottom(game, me, shown.filter((u) => u !== hit));
      if (!hit) return `${game.playerName(me)} revealed no Aura card`;
      st.found = hit;
      const hosts = game.zones.battlefield.filter((h) => canEnchant(game, game.objects.get(hit), game.objects.get(h)));
      return wait(me, `${ctx.name}: put ${game.cardName(game.objects.get(hit))} onto the battlefield (on which permanent), or into your hand?`, [...hosts.map((h) => opt(game, h)), { value: 'hand', label: 'Into my hand' }], 1, 1);
    }
    const u = st.found; delete st.found;
    const host = game.objects.get(picks(ctx)[0]);
    const a = host && putAuraOn(game, me, u, host);
    if (a) return `${game.cardName(a)} entered attached to ${game.cardName(host)}`;
    const o = game.objects.get(u);
    if (o?.zone === 'library') moveObject(game, o, 'hand', { by: me, quiet: true });
    return `${game.playerName(me)} put ${o ? game.cardName(o) : 'the Aura'} into their hand`;
  },
  // Liberated Livestock: "create a 1/1 white Cat creature token with lifelink, a 1/1 white Bird creature token with flying, and a 2/4
  // white Ox creature token. For each of those tokens, you may put an Aura card from your hand and/or graveyard onto the battlefield
  // attached to it." { livestock: true }
  livestock(game, ctx) {
    const me = ctx.controller, st = stOf(game, ctx);
    if (!st.toks) {
      st.toks = [];
      for (const [name, pt, kw] of [['Cat', [1, 1], 'lifelink'], ['Bird', [1, 1], 'flying'], ['Ox', [2, 4], null]]) {
        EFFECTS.createToken(game, ctx, { name, pt, colors: ['W'], types: `Token Creature — ${name}`, keywords: kw ? [kw] : [], text: kw ? kw[0].toUpperCase() + kw.slice(1) : '' }, {});
        st.toks.push(game.zones.battlefield.at(-1));
      }
      st.i = 0;
    } else if (st.asked) { const u = picks(ctx)[0]; if (u && u !== 'none') putAuraOn(game, me, u, game.objects.get(st.toks[st.i])); st.i++; delete st.asked; }
    for (; st.i < st.toks.length; st.i++) {
      const host = game.objects.get(st.toks[st.i]);
      const auras = [...zoneList(game, 'hand', me), ...zoneList(game, 'graveyard', me)].filter((u) => isAuraCard(game, game.objects.get(u)) && canEnchant(game, game.objects.get(u), host));
      if (!auras.length) continue;
      st.asked = true;
      return wait(me, `${ctx.name}: put an Aura from your hand or graveyard onto the ${game.cardName(host)}?`, [...auras.map((u) => opt(game, u)), { value: 'none', label: 'None' }], 1, 1);
    }
    delete st.toks; delete st.i;
    return `${game.playerName(me)} created a Cat, a Bird and an Ox`;
  },
  // Wall of Reverence: "you may gain life equal to the power of target creature you control." { gainTargetPower: true }
  gainTargetPower(game, ctx) {
    const o = game.objects.get(ctx.targets?.[0]);
    if (!o || o.zone !== 'battlefield') return null;
    const n = Math.max(0, characteristics(game, o).power || 0);
    return n ? EFFECTS.gainLife(game, ctx, n, { to: 'you' }) : null;
  },
  // Canopy Gargantuan: "put a number of +1/+1 counters on each other creature you control equal to that creature's toughness."
  countersByToughness(game, ctx) {
    const out = [];
    for (const u of game.zones.battlefield) {
      const o = game.objects.get(u), c = characteristics(game, o);
      if (u === ctx.source || o.controller !== ctx.controller || !c.creature || !(c.toughness > 0)) continue;
      putCounters(game, o, '+1/+1', c.toughness, ctx.controller); out.push(`${game.cardName(o)} +${c.toughness}`);
    }
    return out.length ? `+1/+1 counters: ${out.join(', ')}` : null;
  },
  // Walking Bulwark: "Until end of turn, target creature with defender gains haste, can attack as though it didn't have defender,
  // and assigns combat damage equal to its toughness rather than its power." { bulwark: true }
  bulwark(game, ctx) {
    const o = game.objects.get(ctx.targets?.[0]);
    if (!o || o.zone !== 'battlefield') return null;
    o.temp.keywords = [...new Set([...(o.temp.keywords || []), 'haste', 'ignoreDefender'])];
    o.temp.assignToughness = true;
    return `${game.cardName(o)} gains haste, can attack and deals damage equal to its toughness this turn`;
  },
  // Tree of Redemption: "Exchange your life total with this creature's toughness." { treeSwap: true }
  treeSwap(game, ctx) {
    const o = game.objects.get(ctx.source), p = game.playerById(ctx.controller);
    if (!o || o.zone !== 'battlefield' || !p) return null;
    const t = characteristics(game, o).toughness || 0, life = p.life;
    o.toughSet = life; // its toughness becomes your old life total (layers.js)
    p.life = t;
    return `${p.name}'s life is now ${t}; ${game.cardName(o)}'s toughness is now ${life}`;
  },
  // Jaws of Defeat: "target opponent loses life equal to the difference between that creature's power and its toughness."
  jawsOfDefeat(game, ctx) {
    const o = game.objects.get(ctx.event?.newUid ?? ctx.event?.uid);
    const c = o?.zone === 'battlefield' ? characteristics(game, o) : null;
    const n = c ? Math.abs((c.power || 0) - (c.toughness || 0)) : 0;
    return n ? EFFECTS.loseLife(game, ctx, n, { to: 'target' }) : 'no difference';
  },
  // Tip the Scales: "Sacrifice a creature. When you do, all creatures get -X/-X until end of turn, where X is the sacrificed
  // creature's toughness." { tipScales: true }
  tipScales(game, ctx) {
    const me = ctx.controller;
    const mine = game.zones.battlefield.filter((u) => { const o = game.objects.get(u); return o.controller === me && characteristics(game, o).creature; });
    if (!mine.length) return `${game.playerName(me)} has no creature to sacrifice`;
    if (mine.length > 1 && !ctx.answer) return wait(me, `${ctx.name}: sacrifice which creature? (all creatures get -X/-X, X its toughness)`, mine.map((u) => opt(game, u)), 1, 1);
    const o = game.objects.get(picks(ctx).find((u) => mine.includes(u)) || mine[0]);
    const x = Math.max(0, characteristics(game, o).toughness || 0), name = game.cardName(o);
    moveObject(game, o, 'graveyard', { by: me, quiet: true, sacrifice: true });
    if (x) EFFECTS.pump(game, ctx, [-x, -x], { to: 'all:creature' });
    return `${game.playerName(me)} sacrificed ${name}; all creatures get -${x}/-${x} until end of turn`;
  },
  // Expel the Interlopers: "Choose a number between 0 and 10. Destroy all creatures with power greater than or equal to the chosen
  // number." { expel: true }
  expel(game, ctx) {
    const me = ctx.controller;
    if (!ctx.answer) return wait(me, `${ctx.name}: choose a number from 0 to 10 (creatures with at least that much power are destroyed)`, Array.from({ length: 11 }, (_, i) => ({ value: String(i), label: String(i) })), 1, 1, { private: false });
    const n = Math.max(0, Math.min(10, Number(picks(ctx)[0]) || 0));
    const doomed = game.zones.battlefield.filter((u) => { const c = characteristics(game, game.objects.get(u)); return c.creature && (c.power || 0) >= n; });
    const r = doomed.length ? EFFECTS.destroy(game, { ...ctx, targets: doomed }, true, { to: 'target' }) : null;
    return `${game.playerName(me)} chose ${n}${r ? `; ${r}` : ''}`;
  },
  // Slaughter the Strong: "Each player chooses any number of creatures they control with total power 4 or less, then sacrifices
  // all other creatures they control." Each keeps the strongest set it can (its own pick, one at a time). { slaughter: 4 }
  slaughter(game, ctx, cap) {
    const st = stOf(game, ctx);
    st.ps ??= alive(game); st.keep ||= {}; st.i ??= 0;
    const creatures = (pid) => game.zones.battlefield.filter((u) => { const o = game.objects.get(u); return o.controller === pid && characteristics(game, o).creature; });
    const pw = (u) => Math.max(0, characteristics(game, game.objects.get(u)).power || 0);
    if (st.asked) { const pid = st.asked; for (const u of picks(ctx)) if (u !== 'done' && creatures(pid).includes(u)) (st.keep[pid] ||= []).push(u); if (picks(ctx).includes('done') || !picks(ctx).length) st.i++; delete st.asked; }
    while (st.i < st.ps.length) {
      const pid = st.ps[st.i], kept = st.keep[pid] || [], used = kept.reduce((n, u) => n + pw(u), 0);
      const can = creatures(pid).filter((u) => !kept.includes(u) && used + pw(u) <= cap);
      if (!can.length) { st.i++; continue; }
      st.asked = pid;
      return wait(pid, `${ctx.name}: keep which creature? (total power ${cap} or less; ${cap - used} left) — the others are sacrificed`, [...can.map((u) => opt(game, u)), { value: 'done', label: 'Keep no more' }], 1, 1, { private: false });
    }
    const out = [];
    for (const pid of st.ps) { const gone = creatures(pid).filter((u) => !(st.keep[pid] || []).includes(u)); for (const u of gone) moveObject(game, game.objects.get(u), 'graveyard', { by: pid, quiet: true, sacrifice: true }); if (gone.length) out.push(`${game.playerName(pid)} sacrificed ${gone.length}`); }
    delete st.ps; delete st.keep; delete st.i;
    return out.join('; ') || 'nobody sacrificed anything';
  },
  // Reunion of the House: "Return any number of target creature cards with total power 10 or less from your graveyard to the
  // battlefield." Chosen as it resolves, one at a time. { reunion: 10 }
  reunion(game, ctx, cap) {
    const me = ctx.controller, st = stOf(game, ctx);
    st.got ||= [];
    const pw = (u) => parseInt(game.card(game.objects.get(u).card)?.pt?.[0], 10) || 0;
    if (ctx.answer) { const u = picks(ctx)[0]; if (u && u !== 'done') st.got.push(u); else st.reuEnd = true; }
    const used = st.got.reduce((n, u) => n + pw(u), 0);
    const can = st.reuEnd ? [] : zoneList(game, 'graveyard', me).filter((u) => !st.got.includes(u) && isCreatureCard(game, game.objects.get(u)) && used + pw(u) <= cap);
    if (can.length) return wait(me, `${ctx.name}: return which creature card? (total power ${cap} or less; ${cap - used} left)`, [...can.map((u) => opt(game, u)), { value: 'done', label: 'No more' }], 1, 1);
    const names = st.got.map((u) => { const o = game.objects.get(u); if (o?.zone !== 'graveyard') return null; moveObject(game, o, 'battlefield', { by: me, quiet: true, controller: me }); return game.cardName(o); }).filter(Boolean);
    delete st.got; delete st.reuEnd;
    return names.length ? `${game.playerName(me)} returned ${names.join(', ')}` : 'nothing returned';
  },
  // Betor, Ancestor's Voice: counters on the first target equal to the life you gained this turn; the second target (a creature card
  // in your graveyard) returns if its mana value is at most the life you lost this turn. { betorEnd: true }
  betorEnd(game, ctx) {
    const p = game.playerById(ctx.controller), out = [];
    const [a, b] = ctx.targets || [];
    const c = game.objects.get(a), gained = countOf(game, 'lifeGainedThisTurn', ctx), lost = (p?.lifeLostThisTurn || 0) + Math.max(0, (p?.lastLife ?? p?.life ?? 0) - (p?.life ?? 0));
    if (c?.zone === 'battlefield' && gained > 0) { putCounters(game, c, '+1/+1', gained, ctx.controller); out.push(`${game.cardName(c)} got ${gained} +1/+1 counters`); }
    const y = game.objects.get(b);
    if (y?.zone === 'graveyard' && manaValueOf(game, y) <= lost) { moveObject(game, y, 'battlefield', { by: ctx.controller, quiet: true, controller: ctx.controller }); out.push(`${game.cardName(y)} returned to the battlefield`); }
    return out.join('; ') || null;
  },
  // Patron of the Vein: "exile it and put a +1/+1 counter on each Vampire you control." { patronVein: true }
  patronVein(game, ctx) {
    const d = [ctx.event?.newUid, ctx.event?.uid].map((u) => game.objects.get(u)).find((x) => x?.zone === 'graveyard');
    if (d) moveObject(game, d, 'exile', { by: null, quiet: true });
    let n = 0;
    for (const u of game.zones.battlefield) { const o = game.objects.get(u); if (o.controller === ctx.controller && /\bVampire\b/.test(characteristics(game, o).type)) { putCounters(game, o, '+1/+1', 1, ctx.controller); n++; } }
    return `${d ? 'exiled it; ' : ''}${n} Vampire${n === 1 ? '' : 's'} got a +1/+1 counter`;
  },
  // Crimson Honor Guard: "At the beginning of each player's end step, this creature deals 4 damage to that player unless they
  // control a commander." { honorGuard: 4 }
  honorGuard(game, ctx, n) {
    const pid = game.turn?.active, src = game.objects.get(ctx.source);
    if (!pid || !src || src.zone !== 'battlefield') return null;
    if (game.zones.battlefield.some((u) => { const o = game.objects.get(u); return o.controller === pid && o.isCommander; })) return `${game.playerName(pid)} controls a commander`;
    return EFFECTS.damage(game, { ...ctx, targets: [pid] }, n, { to: 'target' });
  },
  // Drana, Kalastria Bloodchief: "Target creature gets -0/-X until end of turn and Drana gets +X/+0 until end of turn." { drana: true }
  drana(game, ctx) {
    const x = game.objects.get(ctx.stackUid)?.x ?? ctx.x ?? 0;
    const out = [EFFECTS.pump(game, ctx, [0, -x], { to: 'target' }), EFFECTS.pump(game, ctx, [x, 0], { to: 'self' })];
    return out.filter(Boolean).join('; ') || null;
  },
  // Kindred Charge: "Choose a creature type. For each creature you control of the chosen type, create a token that's a copy of that
  // creature. Those tokens gain haste. Exile them at the beginning of the next end step." { kindredCharge: true }
  // Fell Shepherd: "return to your hand all creature cards that were put into your graveyard from the battlefield this turn" { fallenToHand: 'hand' }
  fallenToHand(game, ctx, to) {
    const t = turnNo(game);
    const those = zoneList(game, 'graveyard', ctx.controller).filter((u) => { const o = game.objects.get(u); return o.fellTurn === t && isCreatureCard(game, o); });
    for (const u of those) moveObject(game, game.objects.get(u), to === 'battlefield' ? 'battlefield' : 'hand', { by: null, quiet: true, ...(to === 'battlefield' && { controller: ctx.controller }) });
    return those.length ? `${those.length} creature card${those.length === 1 ? '' : 's'} returned to ${to === 'battlefield' ? 'the battlefield' : 'hand'}` : 'no creature cards died this turn';
  },
  // Fecundity: "Whenever a creature dies, that creature's controller may draw a card." { eventControllerMayDraw: 1 }
  eventControllerMayDraw(game, ctx, n) {
    const pid = ctx.event?.controller ?? ctx.event?.snap?.controller ?? game.objects.get(ctx.event?.subject)?.controller; // Synapse Sliver: the Sliver's controller
    if (!pid || !game.playerById(pid) || game.playerById(pid).lost) return null;
    if (!ctx.answer) return wait(pid, `${ctx.name}: draw a card?`, [{ value: 'yes', label: 'Draw a card' }, { value: 'no', label: "Don't draw" }], 1, 1);
    if (picks(ctx)[0] !== 'yes') return `${game.playerName(pid)} didn't draw`;
    return EFFECTS.draw(game, { ...ctx, controller: pid }, n || 1, { to: 'you' });
  },
  // Brooding Saurian: "At the beginning of each end step, each player gains control of all nontoken permanents they own." { ownersTakeBack: true }
  ownersTakeBack(game) {
    const out = [];
    for (const u of [...game.zones.battlefield]) {
      const o = game.objects.get(u);
      if (!o || o.token || o.controller === o.owner || !game.playerById(o.owner) || game.playerById(o.owner).lost) continue;
      setController(game, o, o.owner);
      out.push(`${game.playerName(o.owner)} took back ${game.cardName(o)}`);
    }
    return out.join(', ') || null;
  },
  // Deepfire Elemental: "{X}{X}{1}: Destroy target artifact or creature with mana value X." (checked as it resolves) { destroyMvX: true }
  destroyMvX(game, ctx) {
    const x = game.objects.get(ctx.stackUid)?.x ?? ctx.x ?? 0;
    const o = game.objects.get(ctx.targets?.[0]);
    if (!o || o.zone !== 'battlefield') return null;
    if (manaValueOf(game, o) !== x) return `${game.cardName(o)} doesn't have mana value ${x}`;
    return EFFECTS.destroy(game, ctx, true, { to: 'target' });
  },
  // Sudden Demise: "Choose a color. Sudden Demise deals X damage to each creature of the chosen color." { colorSweep: true }
  colorSweep(game, ctx) {
    const x = game.objects.get(ctx.stackUid)?.x ?? ctx.x ?? 0;
    const C = { W: 'white', U: 'blue', B: 'black', R: 'red', G: 'green' };
    if (!ctx.answer) return wait(ctx.controller, `${ctx.name}: choose a color`, Object.entries(C).map(([k, v]) => ({ value: k, label: `${v[0].toUpperCase()}${v.slice(1)} (${game.zones.battlefield.filter((u) => { const o = game.objects.get(u); const c = characteristics(game, o); return c.creature && (c.colors || []).includes(k); }).length} creatures)` })), 1, 1);
    const k = C[picks(ctx)[0]] ? picks(ctx)[0] : 'W';
    const hit = game.zones.battlefield.filter((u) => { const o = game.objects.get(u); const c = characteristics(game, o); return c.creature && (c.colors || []).includes(k); });
    if (!hit.length || !x) return `no ${C[k]} creature was dealt damage`;
    return EFFECTS.damage(game, { ...ctx, targets: hit }, x, { to: 'target' });
  },
  // "loses all abilities and becomes a green Snake with base power and toughness 1/1" until end of turn (Snakeform, Polymorphist's
  // Jest): { loseAllBecome: { types, colors, pt }, to: 'target' | 'creaturesOfTarget' }
  loseAllBecome(game, ctx, spec, eff) {
    const ids = eff.to === 'creaturesOfTarget'
      ? game.zones.battlefield.filter((u) => { const o = game.objects.get(u); return (ctx.targets || []).includes(o.controller) && characteristics(game, o).creature; })
      : who(game, ctx, eff.to || 'target').map((x) => (typeof x === 'string' ? x : x?.uid));
    const out = [];
    for (const u of ids) {
      const o = game.objects.get(u);
      if (!o || o.zone !== 'battlefield') continue;
      const c = characteristics(game, o);
      o.temp ||= {};
      o.temp.loseAll = true;
      o.temp.animate = { main: c.type.split(' — ')[0].replace(/\bArtifact Creature\b/, 'Artifact Creature'), types: spec.types, colors: spec.colors, pt: spec.pt };
      out.push(game.cardName(o));
    }
    return out.length ? `${out.join(', ')} became ${spec.pt.join('/')} ${spec.types.join(' ')}${out.length > 1 ? 's' : ''} with no abilities until end of turn` : null;
  },
  // Scytheclaw: "that player loses half their life, rounded up" { loseHalfLife: 'up' | 'down', to }
  loseHalfLife(game, ctx, round, eff) {
    const out = [];
    for (const pid of who(game, ctx, eff.to || 'eventPlayer')) {
      const p = game.playerById(pid);
      if (!p || p.lost || p.life <= 0) continue;
      const n = round === 'down' ? Math.floor(p.life / 2) : Math.ceil(p.life / 2);
      const r = EFFECTS.loseLife(game, { ...ctx, targets: [pid] }, n, { to: 'target' });
      if (r) out.push(r);
    }
    return out.join('; ') || null;
  },
  // Skullwinder: "return target card from your graveyard to your hand, then choose an opponent. That player returns a card from
  // their graveyard to their hand." { skullwinder: true } (st.swStage: 1 opponent to choose, 2 their card)
  skullwinder(game, ctx) {
    const me = ctx.controller, st = stOf(game, ctx);
    let ans = ctx.answer ? picks(ctx)[0] : null;
    if (!st.swStage) {
      const t = game.objects.get(ctx.targets?.[0]);
      if (t?.zone === 'graveyard' && t.owner === me) moveObject(game, t, 'hand', { by: me, quiet: true });
      st.swStage = 1; ans = null;
    }
    if (st.swStage === 1) {
      const opps = game.players.filter((p) => p.id !== me && !p.lost).map((p) => p.id);
      if (!opps.length) { delete st.swStage; return null; }
      if (opps.length > 1 && !ans) return wait(me, `${ctx.name}: choose an opponent to return a card from their graveyard`, opps.map((pid) => ({ value: pid, label: `${game.playerName(pid)} (${zoneList(game, 'graveyard', pid).length} cards in graveyard)` })), 1, 1);
      st.swOpp = opps.includes(ans) ? ans : opps[0]; st.swStage = 2; ans = null;
    }
    const opp = st.swOpp, yard = zoneList(game, 'graveyard', opp);
    if (!yard.length) { delete st.swStage; delete st.swOpp; return `${game.playerName(opp)} has no card in their graveyard`; }
    if (!ans) return wait(opp, `${ctx.name}: return a card from your graveyard to your hand`, yard.map((u) => opt(game, u)), 1, 1);
    const u = yard.includes(ans) ? ans : yard[0], name = game.cardName(game.objects.get(u));
    moveObject(game, game.objects.get(u), 'hand', { by: opp, quiet: true });
    delete st.swStage; delete st.swOpp;
    return `${game.playerName(opp)} returned ${name} to their hand`;
  },
  // Biomantic Mastery: "Draw a card for each creature target player controls, then draw a card for each creature another target
  // player controls." { drawForTheirCreatures: true }
  drawForTheirCreatures(game, ctx) {
    const pids = [...new Set((ctx.targets || []).slice(0, 2))];
    const n = pids.reduce((k, pid) => k + game.zones.battlefield.filter((u) => { const o = game.objects.get(u); return o.controller === pid && characteristics(game, o).creature; }).length, 0);
    return n ? EFFECTS.draw(game, ctx, n, { to: 'you' }) : 'no creatures: no cards drawn';
  },
  // Skyfisher Spider: "exile this card from your graveyard" (the card that died) { exileEventCard: true }
  exileEventCard(game, ctx) {
    const o = [ctx.event?.newUid, ctx.event?.uid].map((u) => game.objects.get(u)).find((x) => x?.zone === 'graveyard');
    if (!o) return null;
    const name = game.cardName(o);
    const { obj } = moveObject(game, o, 'exile', { by: null, quiet: true });
    if (obj && ctx.source) obj.exiledWith = ctx.source; // Koh, Colfenor's Urn: "cards exiled with it"
    return `${name} was exiled from the graveyard`;
  },
  // Swarmyard Massacre: "each creature that isn't an Insect, Rat, Spider, or Squirrel gets -1/-1 until end of turn for each creature
  // you control that's an Insect, Rat, Spider, or Squirrel." { vermin: ['Insect', 'Rat', 'Spider', 'Squirrel'] }
  vermin(game, ctx, types) {
    const re = new RegExp(`\\b(${types.join('|')})\\b`);
    const isV = (o) => re.test(characteristics(game, o).type);
    const n = game.zones.battlefield.filter((u) => { const o = game.objects.get(u); return o.controller === ctx.controller && characteristics(game, o).creature && isV(o); }).length;
    const hit = game.zones.battlefield.filter((u) => { const o = game.objects.get(u); return characteristics(game, o).creature && !isV(o); });
    if (!n || !hit.length) return null;
    return EFFECTS.pump(game, { ...ctx, targets: hit }, [-n, -n], { to: 'target' });
  },
  // Cache Grab: "Mill four cards. You may put a permanent card from among the cards milled this way into your hand. If you control a
  // Squirrel or returned a Squirrel card to your hand this way, create a Food token." { cacheGrab: 4 }
  cacheGrab(game, ctx, n) {
    const me = ctx.controller, st = stOf(game, ctx);
    if (!st.cgMilled) {
      const before = new Set(zoneList(game, 'graveyard', me));
      EFFECTS.mill(game, ctx, n, { to: 'you' });
      st.cgMilled = zoneList(game, 'graveyard', me).filter((u) => !before.has(u));
    }
    const perm = st.cgMilled.filter((u) => { const o = game.objects.get(u); return o?.zone === 'graveyard' && /\b(Artifact|Creature|Enchantment|Land|Planeswalker|Battle)\b/.test(String(game.card(o.card)?.type || '')); });
    if (perm.length && !ctx.answer) return wait(me, `${ctx.name}: put a permanent card from among the milled cards into your hand?`, [...perm.map((u) => opt(game, u)), { value: 'none', label: 'None' }], 1, 1);
    const pick = perm.includes(picks(ctx)[0]) ? picks(ctx)[0] : null;
    let squirrelBack = false, took = null;
    if (pick) { const o = game.objects.get(pick); took = game.cardName(o); squirrelBack = /\bSquirrel\b/.test(String(game.card(o.card)?.type || '')); moveObject(game, o, 'hand', { by: me, quiet: true }); }
    delete st.cgMilled;
    const squirrel = squirrelBack || game.zones.battlefield.some((u) => { const o = game.objects.get(u); return o.controller === me && /\bSquirrel\b/.test(characteristics(game, o).type); });
    const food = squirrel ? EFFECTS.createToken(game, ctx, { kind: 'Food' }, {}) : null;
    return [took && `${took} went to hand`, food].filter(Boolean).join('; ') || null;
  },
  // Noxious Gearhulk: "you may destroy another target creature. If a creature is destroyed this way, you gain life equal to its
  // toughness." { destroyGainToughness: true }
  destroyGainToughness(game, ctx) {
    const o = game.objects.get(ctx.targets?.[0]);
    if (!o || o.zone !== 'battlefield') return null;
    const t = Math.max(0, characteristics(game, o).toughness || 0), name = game.cardName(o);
    const r = EFFECTS.destroy(game, { ...ctx, targets: [o.uid] }, true, { to: 'target' });
    if (game.objects.get(o.uid)?.zone === 'battlefield') return r; // not destroyed (indestructible, regenerated)
    const g = t ? EFFECTS.gainLife(game, ctx, t, { to: 'you' }) : null;
    return [r || `${name} was destroyed`, g].filter(Boolean).join('; ');
  },
  // Deadbridge Chant: "choose a card at random in your graveyard. If it's a creature card, put it onto the battlefield. Otherwise,
  // put it into your hand." { randomFromYard: true }
  randomFromYard(game, ctx) {
    const me = ctx.controller, yard = zoneList(game, 'graveyard', me);
    if (!yard.length) return `${game.playerName(me)}'s graveyard is empty`;
    const o = game.objects.get(yard[Math.floor(rand() * yard.length)]), name = game.cardName(o), creature = isCreatureCard(game, o);
    moveObject(game, o, creature ? 'battlefield' : 'hand', { by: me, quiet: true, ...(creature && { controller: me }) });
    return `${name} (chosen at random) ${creature ? 'returned to the battlefield' : "went to its owner's hand"}`;
  },
  // Brood Sliver: "its controller may create a 1/1 colorless Sliver creature token" { eventControllerMayToken: spec }
  eventControllerMayToken(game, ctx, spec) {
    const pid = ctx.event?.controller ?? game.objects.get(ctx.event?.subject)?.controller;
    if (!pid || !game.playerById(pid) || game.playerById(pid).lost) return null;
    if (!ctx.answer) return wait(pid, `${ctx.name}: create a ${spec.name} token?`, [{ value: 'yes', label: `Create a ${spec.pt.join('/')} ${spec.name}` }, { value: 'no', label: 'No token' }], 1, 1);
    if (picks(ctx)[0] !== 'yes') return `${game.playerName(pid)} made no token`;
    return EFFECTS.createToken(game, { ...ctx, controller: pid }, spec, {});
  },
  // Luminous Broodmoth: "return it to the battlefield under its owner's control with a flying counter on it" { returnDiedWithCounter: 'flying' }
  returnDiedWithCounter(game, ctx, kind) {
    const o = [ctx.event?.newUid, ctx.event?.uid].map((u) => game.objects.get(u)).find((x) => x?.zone === 'graveyard');
    if (!o) return null;
    const name = game.cardName(o);
    const { obj } = moveObject(game, o, 'battlefield', { by: null, quiet: true, controller: o.owner });
    if (obj) putCounters(game, obj, kind, 1, obj.controller);
    return `${name} returned to the battlefield with a ${kind} counter`;
  },
  // Harsh Mercy: "Each player chooses a creature type. Destroy all creatures that aren't of a type chosen this way. They can't be
  // regenerated." { harshMercy: true } (st.hmTypes: the types chosen so far, in turn order)
  harshMercy(game, ctx) {
    const st = stOf(game, ctx);
    st.hmTypes ||= [];
    const order = game.players.filter((p) => !p.lost).map((p) => p.id);
    const creatures = () => game.zones.battlefield.filter((u) => characteristics(game, game.objects.get(u)).creature);
    const typesOf = (u) => String(characteristics(game, game.objects.get(u)).type).split(/\s+—\s+/)[1]?.split(/\s+/).filter(Boolean) || [];
    if (ctx.answer) st.hmTypes.push(picks(ctx)[0]);
    while (st.hmTypes.length < order.length) {
      const pid = order[st.hmTypes.length];
      const mine = [...new Set(creatures().filter((u) => game.objects.get(u).controller === pid).flatMap(typesOf))];
      const all = [...new Set(creatures().flatMap(typesOf))];
      const opts = [...mine, ...all.filter((t) => !mine.includes(t))];
      if (!opts.length) { st.hmTypes.push(null); continue; }
      return wait(pid, `${ctx.name}: choose a creature type to keep`, opts.map((t) => ({ value: t, label: `${t} (${creatures().filter((u) => typesOf(u).includes(t)).length})` })), 1, 1);
    }
    const keep = st.hmTypes.filter(Boolean);
    delete st.hmTypes;
    const doomed = creatures().filter((u) => !typesOf(u).some((t) => keep.includes(t)));
    const chosen = keep.length ? `chosen: ${[...new Set(keep)].join(', ')}` : 'no types chosen';
    return doomed.length ? `${chosen}; ${EFFECTS.destroy(game, { ...ctx, targets: doomed }, true, { to: 'target' }) || ''}` : chosen;
  },
  // Storm of Souls: "Return all creature cards from your graveyard to the battlefield. Each of them is a 1/1 Spirit with flying in
  // addition to its other types." { stormOfSouls: true }
  stormOfSouls(game, ctx) {
    const me = ctx.controller;
    const cards = zoneList(game, 'graveyard', me).filter((u) => isCreatureCard(game, game.objects.get(u)));
    const names = [];
    for (const u of cards) {
      const { obj } = moveObject(game, game.objects.get(u), 'battlefield', { by: me, quiet: true, controller: me });
      if (!obj) continue;
      obj.animated = { types: ['Spirit'], pt: [1, 1], keywords: ['flying'] };
      names.push(game.cardName(obj));
    }
    return names.length ? `${names.join(', ')} returned as 1/1 Spirits with flying` : 'no creature cards to return';
  },
  // Stolen by the Fae: "Return target creature with mana value X to its owner's hand. You create X 1/1 blue Faerie creature tokens
  // with flying." { stolenByFae: true }
  stolenByFae(game, ctx) {
    const x = game.objects.get(ctx.stackUid)?.x ?? ctx.x ?? 0;
    const o = game.objects.get(ctx.targets?.[0]);
    if (!o || o.zone !== 'battlefield') return null;
    if (manaValueOf(game, o) !== x) return `${game.cardName(o)} doesn't have mana value ${x}`;
    const name = game.cardName(o);
    moveObject(game, o, 'hand', { by: null, quiet: true });
    const t = x ? EFFECTS.createToken(game, ctx, { n: x, name: 'Faerie', pt: [1, 1], colors: ['U'], types: 'Token Creature — Faerie', keywords: ['flying'], text: 'Flying' }, {}) : null;
    return [`${name} returned to its owner's hand`, t].filter(Boolean).join('; ');
  },
  // Deathgorge Scavenger: "exile target card from a graveyard. If a creature card is exiled this way, you gain 2 life. If a noncreature
  // card is exiled this way, this creature gets +1/+1 until end of turn." { deathgorge: true }
  deathgorge(game, ctx) {
    const o = game.objects.get(ctx.targets?.[0]);
    if (!o || o.zone !== 'graveyard') return null;
    const name = game.cardName(o), creature = isCreatureCard(game, o);
    moveObject(game, o, 'exile', { by: ctx.controller, quiet: true });
    const more = creature ? EFFECTS.gainLife(game, ctx, 2, { to: 'you' }) : EFFECTS.pump(game, ctx, [1, 1], { to: 'self' });
    return [`exiled ${name}`, more].filter(Boolean).join('; ');
  },
  // Marauding Raptor: "this creature deals 2 damage to it. If a Dinosaur is dealt damage this way, this creature gets +2/+0 until end of
  // turn." { raptorBite: 2 }
  raptorBite(game, ctx, n) {
    const o = game.objects.get(ctx.event?.newUid ?? ctx.event?.subject ?? ctx.event?.uid);
    if (!o || o.zone !== 'battlefield') return null;
    const dino = /\bDinosaur\b/.test(characteristics(game, o).type);
    const r = EFFECTS.damage(game, { ...ctx, targets: [o.uid] }, n, { to: 'target' });
    const p = dino ? EFFECTS.pump(game, ctx, [2, 0], { to: 'self' }) : null;
    return [r, p].filter(Boolean).join('; ') || null;
  },
  // Foster: "reveal cards from the top of your library until you reveal a creature card. Put that card into your hand and the rest
  // into your graveyard." { revealCreatureRestToYard: true }
  revealCreatureRestToYard(game, ctx) {
    const me = ctx.controller, lib = zoneList(game, 'library', me);
    const seen = [];
    let hit = null;
    for (const u of [...lib]) { const o = game.objects.get(u); if (isCreatureCard(game, o)) { hit = o; break; } seen.push(o); }
    const name = hit && game.cardName(hit);
    if (hit) moveObject(game, hit, 'hand', { by: me, quiet: true });
    for (const o of seen) moveObject(game, o, 'graveyard', { by: me, quiet: true });
    return `${hit ? `${name} went to hand` : 'no creature card revealed'}; ${seen.length} other card${seen.length === 1 ? '' : 's'} to the graveyard`;
  },
  // Demonic Covenant: "create a 5/5 black Demon creature token with flying, then mill two cards. If two cards that share all their
  // card types were milled this way, sacrifice this enchantment." { covenantEnd: true }
  covenantEnd(game, ctx) {
    const me = ctx.controller, src = game.objects.get(ctx.source);
    const made = EFFECTS.createToken(game, ctx, { name: 'Demon', pt: [5, 5], colors: ['B'], types: 'Token Creature — Demon', keywords: ['flying'], text: 'Flying' }, {});
    const before = new Set(zoneList(game, 'graveyard', me));
    EFFECTS.mill(game, ctx, 2, { to: 'you' });
    const milled = zoneList(game, 'graveyard', me).filter((u) => !before.has(u)).map((u) => game.objects.get(u));
    const kinds = (o) => (String(game.card(o.card)?.type || '').split(/\s+—\s+/)[0].match(/\b(Artifact|Battle|Creature|Enchantment|Instant|Kindred|Land|Planeswalker|Sorcery)\b/g) || []).sort().join(' ');
    const same = milled.length === 2 && kinds(milled[0]) === kinds(milled[1]);
    let sac = null;
    if (same && src?.zone === 'battlefield') { moveObject(game, src, 'graveyard', { by: me, quiet: true, sacrifice: true }); sac = `the milled cards share their card types: ${game.cardName(src)} is sacrificed`; }
    return [made, `milled ${milled.map((o) => game.cardName(o)).join(' and ') || 'nothing'}`, sac].filter(Boolean).join('; ');
  },
  // ---- copies with changes ----
  // Saw in Half: "Destroy target creature. If that creature dies this way, its controller creates two tokens that are copies of that
  // creature, except their power is half that creature's power and their toughness is half that creature's toughness. Round up each
  // time." { sawInHalf: true }
  sawInHalf(game, ctx) {
    const o = game.objects.get(ctx.targets?.[0]);
    if (!o || o.zone !== 'battlefield') return null;
    const c = characteristics(game, o), who0 = o.controller, uid = o.uid;
    const pt = [Math.ceil(Math.max(0, c.power || 0) / 2), Math.ceil(Math.max(0, c.toughness || 0) / 2)];
    const r = EFFECTS.destroy(game, { ...ctx, targets: [uid] }, true, { to: 'target' });
    const dead = zoneList(game, 'graveyard', o.owner).map((u) => game.objects.get(u)).find((x) => x.fellFrom === uid);
    if (!dead || o.token) return r;
    const made = EFFECTS.copyToken(game, { ...ctx, targets: [dead.uid] }, 2, { to: 'target', fromGraveyard: true, pt, forPid: who0 });
    return [r, made].filter(Boolean).join('; ');
  },
  // Phantom Steed: "create a tapped and attacking token that's a copy of the exiled card, except it's an Illusion in addition to its
  // other types. Sacrifice that token at end of combat." { steedCopy: true } (the card it exiled until it leaves)
  steedCopy(game, ctx) {
    const ex = (game.zones.exile || []).map((u) => game.objects.get(u)).filter((x) => x?.exiledUntil === ctx.source);
    if (!ex.length) return 'no card exiled with it';
    return EFFECTS.copyToken(game, { ...ctx, targets: ex.map((x) => x.uid) }, 1, { to: 'target', fromExile: true, addSub: 'Illusion', tappedAttacking: true, sacEndCombat: true });
  },
  // Sunfrill Imitator: "you may have it become a copy of another target Dinosaur you control, except its name is Sunfrill Imitator and
  // it has this ability." { becomeCopyKeep: { name } } (the trigger itself comes along: its script's own)
  becomeCopyKeep(game, ctx, spec) {
    const self = game.objects.get(ctx.source), src = game.objects.get(ctx.targets?.[0]);
    if (!self || self.zone !== 'battlefield' || !src || !['battlefield', 'graveyard', 'exile'].includes(src.zone)) return null;
    const own = (scriptByName(game.card(self.card)?.name, game.card(self.card))?.triggers || []).filter((t) => t.keep); // the ability marked keep: "it has this ability"
    return becomeCopy(game, self, src, { ...(spec.name && { name: spec.name }), triggers: own }, ctx.controller);
  },
  // Shadow Kin: "each player mills three cards. You may exile a creature card from among the cards milled this way. If you do, this
  // creature becomes a copy of that card, except it has this ability." { shadowKin: 3 }
  shadowKin(game, ctx, n) {
    const me = ctx.controller, st = stOf(game, ctx);
    if (!st.skMilled) {
      st.skMilled = [];
      for (const p of game.players.filter((x) => !x.lost)) {
        const before = new Set(zoneList(game, 'graveyard', p.id));
        EFFECTS.mill(game, { ...ctx, controller: p.id }, n, { to: 'you' });
        st.skMilled.push(...zoneList(game, 'graveyard', p.id).filter((u) => !before.has(u)));
      }
    }
    const opts = st.skMilled.filter((u) => { const o = game.objects.get(u); return o?.zone === 'graveyard' && isCreatureCard(game, o); });
    if (opts.length && !ctx.answer) return wait(me, `${ctx.name}: exile a creature card it becomes a copy of?`, [...opts.map((u) => opt(game, u)), { value: 'none', label: "Don't exile one" }], 1, 1);
    delete st.skMilled;
    const pick = opts.includes(picks(ctx)[0]) ? picks(ctx)[0] : null;
    if (!pick) return 'it stays as it is';
    const { obj } = moveObject(game, game.objects.get(pick), 'exile', { by: me, quiet: true });
    const self = game.objects.get(ctx.source);
    if (!obj || !self || self.zone !== 'battlefield') return `exiled ${game.cardName(obj || {})}`;
    const own = (scriptByName(game.card(self.card)?.name, game.card(self.card))?.triggers || []).filter((t) => t.keep);
    return becomeCopy(game, self, obj, { triggers: own }, me);
  },
  // Arcane Artisan: "Target player draws a card, then exiles a card from their hand. If a creature card is exiled this way, that player
  // creates a token that's a copy of that card." { artisan: true } (the tokens are marked as made with it)
  artisan(game, ctx) {
    const pid = (ctx.targets || [])[0];
    if (!pid || !game.playerById(pid)) return null;
    const st = stOf(game, ctx);
    if (!st.arDrew) { EFFECTS.draw(game, { ...ctx, controller: pid }, 1, { to: 'you' }); st.arDrew = true; }
    const hand = zoneList(game, 'hand', pid);
    if (!hand.length) { delete st.arDrew; return `${game.playerName(pid)} has no card to exile`; }
    if (!ctx.answer) return wait(pid, `${ctx.name}: exile a card from your hand`, hand.map((u) => opt(game, u)), 1, 1);
    delete st.arDrew;
    const u = hand.includes(picks(ctx)[0]) ? picks(ctx)[0] : hand[0], name = game.cardName(game.objects.get(u));
    const creature = isCreatureCard(game, game.objects.get(u));
    const { obj } = moveObject(game, game.objects.get(u), 'exile', { by: pid, quiet: true });
    if (!creature || !obj) return `${game.playerName(pid)} exiled ${name}`;
    const made = EFFECTS.copyToken(game, { ...ctx, targets: [obj.uid] }, 1, { to: 'target', fromExile: true, forPid: pid, mark: true });
    return [`${game.playerName(pid)} exiled ${name}`, made].filter(Boolean).join('; ');
  },
  // Arcane Artisan: "When this creature leaves the battlefield, exile all tokens created with it at the beginning of the next end step."
  // { exileMadeTokensAtEnd: true } (read from what it was)
  exileMadeTokensAtEnd(game, ctx) {
    const was = ctx.event?.snap || game.objects.get(ctx.source);
    const toks = (was?.madeTokens || []).filter((u) => game.objects.get(u)?.zone === 'battlefield');
    for (const u of toks) (game.delayed ||= []).push({ step: 'end', afterTurn: -1, controller: ctx.controller, card: null, do: [{ exileUid: u }], text: `${ctx.name}: exile the tokens created with it` });
    return toks.length ? `${toks.length} token${toks.length === 1 ? '' : 's'} will be exiled at the beginning of the next end step` : null;
  },
  // Mirror Match: "For each creature attacking you or a planeswalker you control, create a token that's a copy of that creature and
  // that's blocking that creature. Exile those tokens at end of combat." { mirrorMatch: true }
  mirrorMatch(game, ctx) {
    const me = ctx.controller;
    const attackers = game.zones.battlefield.map((u) => game.objects.get(u)).filter((o) => o.attacking && (o.attacking === me || (o.attackPerm && game.objects.get(o.attackPerm)?.controller === me) || game.objects.get(o.attacking)?.controller === me));
    const out = [];
    for (const at of attackers) {
      const before = new Set(game.zones.battlefield);
      EFFECTS.copyToken(game, { ...ctx, targets: [at.uid] }, 1, { to: 'target' });
      for (const u of game.zones.battlefield.filter((x) => !before.has(x))) {
        const t = game.objects.get(u);
        t.blocking = at.uid; at.blocked = true;
        (game.delayed ||= []).push({ step: 'endCombat', afterTurn: -1, controller: me, card: null, do: [{ exileUid: u }], text: `${ctx.name}: exile the token` });
      }
      out.push(characteristics(game, at).name);
    }
    return out.length ? `copies block ${out.join(', ')}` : 'no creature is attacking you';
  },
  // ---- batch 7 ----
  // Graft: move a +1/+1 counter from this permanent onto the creature that entered { graftMove: true }
  graftMove(game, ctx) {
    const src = game.objects.get(ctx.source), to = game.objects.get(ctx.event?.newUid ?? ctx.event?.uid);
    if (src?.zone !== 'battlefield' || to?.zone !== 'battlefield' || !(src.counters?.['+1/+1'] > 0)) return null;
    src.counters['+1/+1'] -= 1; if (!src.counters['+1/+1']) delete src.counters['+1/+1'];
    putCounters(game, to, '+1/+1', 1, ctx.controller);
    return `moved a +1/+1 counter onto ${game.cardName(to)}`;
  },
  // Regal Sliver's granted ability: "Slivers you control get +1/+1 until end of turn if you're the monarch. Otherwise, you become the
  // monarch." { regalSliver: true }
  regalSliver(game, ctx) {
    if (game.monarch === ctx.controller) {
      const slivers = game.zones.battlefield.filter((u) => { const o = game.objects.get(u); return o.controller === ctx.controller && matches(game, 'creature.you.Sliver', o, { controller: ctx.controller }); });
      return EFFECTS.pump(game, { ...ctx, targets: slivers }, [1, 1], { to: 'target' }) || 'Slivers get +1/+1';
    }
    return EFFECTS.monarch(game, ctx, true, {});
  },
  // Culling Ritual: "Destroy each nonland permanent with mana value 2 or less. Add {B} or {G} for each permanent destroyed this way."
  // { cullingRitual: true }
  cullingRitual(game, ctx) {
    const st = stOf(game, ctx);
    if (st.n == null) {
      const hit = game.zones.battlefield.filter((u) => { const o = game.objects.get(u); return !/\bLand\b/.test(characteristics(game, o).type) && manaValueOf(game, o) <= 2; });
      EFFECTS.destroy(game, { ...ctx, targets: hit }, true, { to: 'target' });
      st.n = hit.filter((u) => game.objects.get(u)?.zone !== 'battlefield').length;
      if (!st.n) return 'nothing was destroyed';
    }
    return EFFECTS.addManaCombo(game, ctx, { n: st.n, among: 'BG' });
  },
  // Comet Storm: "Choose any target, then choose another target for each time this spell was kicked. Comet Storm deals X damage to each
  // of them." (targets: one plus the kicks; the damage is X) { cometStorm: true }
  cometStorm(game, ctx) {
    const st = game.objects.get(ctx.stackUid), x = st?.x ?? 0, n = 1 + (st?.kicked || 0);
    const ts = (ctx.targets || []).slice(0, n);
    return EFFECTS.damage(game, { ...ctx, targets: ts }, x, { to: 'target' });
  },
  // Ezuri's Predation: "For each creature your opponents control, create a 4/4 green Phyrexian Beast creature token. Each of those
  // tokens fights a different one of those creatures." { ezuriPredation: true }
  ezuriPredation(game, ctx) {
    const me = ctx.controller;
    const theirs = game.zones.battlefield.filter((u) => { const o = game.objects.get(u); return o.controller !== me && characteristics(game, o).creature; });
    const out = [];
    for (const u of theirs) {
      const before = new Set(game.zones.battlefield);
      EFFECTS.createToken(game, ctx, { name: 'Phyrexian Beast', pt: [4, 4], colors: ['G'], types: 'Token Creature — Phyrexian Beast', keywords: [], text: '' }, {});
      const made = game.zones.battlefield.find((x) => !before.has(x) && game.cardName(game.objects.get(x)).startsWith('Phyrexian Beast'));
      if (made && game.objects.get(u)?.zone === 'battlefield') out.push(EFFECTS.fight(game, { ...ctx, targets: [made, u] }, 'targets') || '');
    }
    return `${theirs.length} Phyrexian Beasts${out.length ? `; ${out.filter(Boolean).join(', ')}` : ''}`;
  },
  // Cauldron Dance: "Return target creature card from your graveyard to the battlefield. That creature gains haste. Return it to your
  // hand at the beginning of the next end step. You may put a creature card from your hand onto the battlefield. That creature gains
  // haste. Its controller sacrifices it at the beginning of the next end step." { cauldronDance: true }
  cauldronDance(game, ctx) {
    const me = ctx.controller, st = stOf(game, ctx), out = [];
    const haste = (o) => { o.temp = { ...o.temp, keywords: [...(o.temp?.keywords || []), 'haste'] }; };
    if (!st.back) {
      st.back = true;
      const t = game.objects.get(ctx.targets?.[0]);
      if (t?.zone === 'graveyard') {
        const { obj } = moveObject(game, t, 'battlefield', { by: me, controller: me });
        if (obj) { haste(obj); (game.delayed ||= []).push({ step: 'end', afterTurn: -1, controller: me, card: null, do: [{ toHandUid: obj.uid }], text: `${ctx.name}: return it to your hand` }); out.push(`${game.cardName(obj)} returned`); }
      }
      const hand = zoneList(game, 'hand', me).filter((u) => /\bCreature\b/.test(String(game.card(game.objects.get(u).card)?.type || '')));
      if (hand.length) return wait(me, `${ctx.name}: put a creature card from your hand onto the battlefield? (It is sacrificed at the next end step.)`, hand.map((u) => opt(game, u)), 0, 1);
    }
    const u = picks(ctx).find((v) => game.objects.get(v)?.zone === 'hand');
    if (u) {
      const { obj } = moveObject(game, game.objects.get(u), 'battlefield', { by: me, controller: me });
      if (obj) { haste(obj); (game.delayed ||= []).push({ step: 'end', afterTurn: -1, controller: me, card: null, do: [{ sacrificeUid: obj.uid }], text: `${ctx.name}: sacrifice it` }); out.push(`${game.cardName(obj)} entered`); }
    }
    return out.join('; ') || 'nothing happened';
  },
  // Day of the Dragons: "exile all creatures you control. Then create that many 5/5 red Dragon creature tokens with flying." The
  // exiled cards stay tied to it, for its leaves-the-battlefield trigger (returnExiledWith 'you').
  dragonsDay(game, ctx) {
    const mine = game.zones.battlefield.map((u) => game.objects.get(u)).filter((o) => o.controller === ctx.controller && characteristics(game, o).creature);
    for (const o of mine) { const { obj } = moveObject(game, o, 'exile', { by: ctx.controller, quiet: true }); if (obj) obj.exiledWith = ctx.source; }
    const made = mine.length ? EFFECTS.createToken(game, ctx, { n: mine.length, name: 'Dragon', pt: [5, 5], colors: ['R'], types: 'Token Creature — Dragon', keywords: ['flying'], text: 'Flying' }, {}) : null;
    return [mine.length ? `exiled ${mine.length} creature${mine.length === 1 ? '' : 's'}` : 'no creature to exile', made].filter(Boolean).join('; ');
  },
  // Synthetic Destiny: "Exile all creatures you control. At the beginning of the next end step, reveal cards from the top of your
  // library until you reveal that many creature cards, put all creature cards revealed this way onto the battlefield, then shuffle"
  syntheticDestiny(game, ctx) {
    const mine = game.zones.battlefield.map((u) => game.objects.get(u)).filter((o) => o.controller === ctx.controller && characteristics(game, o).creature);
    for (const o of mine) moveObject(game, o, 'exile', { by: ctx.controller, quiet: true });
    if (mine.length) (game.delayed ||= []).push({ step: 'end', afterTurn: -1, controller: ctx.controller, card: null, do: [{ syntheticReveal: mine.length }], text: `${ctx.name || 'Synthetic Destiny'}: reveal until ${mine.length} creature card${mine.length === 1 ? '' : 's'}` });
    return mine.length ? `exiled ${mine.map((o) => game.cardName(o)).join(', ')}` : 'no creature to exile';
  },
  syntheticReveal(game, ctx, n) {
    const me = ctx.controller, lib = zoneList(game, 'library', me), shown = [], hits = [];
    const aside = []; // the top of the library is its first card
    while (lib.length && hits.length < n) {
      const o = game.objects.get(lib[0]);
      shown.push(o);
      if (/\bCreature\b/.test(String(game.card(o.card)?.type || ''))) { hits.push(game.cardName(o)); moveObject(game, o, 'battlefield', { by: me, controller: me }); } else aside.push(lib.shift());
    }
    lib.push(...aside); // the rest go back, then the library is shuffled
    shuffle(lib);
    return `revealed ${shown.length} card${shown.length === 1 ? '' : 's'}; ${hits.length ? `put ${hits.join(', ')} onto the battlefield` : 'no creature card'}`;
  },
  // Forgotten Ancient: "you may move any number of +1/+1 counters from this creature onto other creatures", one at a time
  ancientMove(game, ctx) {
    const src = game.objects.get(ctx.source), st = stOf(game, ctx);
    st.moved ||= 0;
    const u = picks(ctx).find((v) => v !== 'done');
    if (u && src?.zone === 'battlefield' && src.counters?.['+1/+1'] > 0 && game.objects.get(u)?.zone === 'battlefield') {
      src.counters['+1/+1'] -= 1; if (!src.counters['+1/+1']) delete src.counters['+1/+1'];
      putCounters(game, game.objects.get(u), '+1/+1', 1, ctx.controller); st.moved += 1;
    }
    const done = picks(ctx).includes('done') || (ctx.answer != null && !u);
    const others = game.zones.battlefield.filter((x) => x !== ctx.source && characteristics(game, game.objects.get(x)).creature);
    if (!done && src?.zone === 'battlefield' && src.counters?.['+1/+1'] > 0 && others.length && st.moved < 60) {
      return wait(ctx.controller, `${game.cardName(src)}: move a +1/+1 counter onto which creature? (${src.counters['+1/+1']} left)`, [{ value: 'done', label: 'Stop moving counters' }, ...others.map((x) => opt(game, x))], 1, 1);
    }
    return st.moved ? `moved ${st.moved} +1/+1 counter${st.moved === 1 ? '' : 's'}` : 'moved no counters';
  },
  // Skyclave Apparition, leaving: "the exiled card's owner creates an X/X blue Illusion creature token, where X is the mana value of
  // the exiled card"
  skyclaveIllusions(game, ctx) {
    const src = game.objects.get(ctx.source), out = [];
    const ids = [...new Set([ctx.source, src?.fellFrom, ctx.event?.oldUid, ctx.event?.uid].filter(Boolean))];
    for (const x of ids.flatMap((u) => exiledWithSource(game, u))) {
      const mv = manaValueOf(game, x);
      out.push(EFFECTS.createToken(game, { ...ctx, controller: x.owner }, { name: 'Illusion', pt: [mv, mv], colors: ['U'], types: 'Token Creature — Illusion', keywords: [], text: '' }, {}));
    }
    return out.filter(Boolean).join('; ') || 'no card is exiled with it';
  },
  // Plague Boiler: "Put a plague counter on this artifact or remove a plague counter from it." Then, as its other ability says, with
  // three or more: "sacrifice it. If you do, destroy all nonland permanents." { plague: 'choose' | 1 }
  plague(game, ctx, v) {
    const src = game.objects.get(ctx.source);
    if (src?.zone !== 'battlefield') return null;
    let d = v === 'choose' ? null : v;
    if (v === 'choose') {
      if (!(src.counters?.plague > 0)) d = 1;
      else if (ctx.answer == null) return wait(ctx.controller, `${game.cardName(src)}: put a plague counter on it, or remove one?`, [{ value: 'add', label: `Put one on (${src.counters.plague + 1})` }, { value: 'remove', label: `Remove one (${src.counters.plague - 1})` }], 1, 1);
      else d = picks(ctx).includes('remove') ? -1 : 1;
    }
    if (d > 0) putCounters(game, src, 'plague', d, ctx.controller);
    else { src.counters.plague -= 1; if (!src.counters.plague) delete src.counters.plague; }
    const said = `${game.cardName(src)} has ${src.counters?.plague || 0} plague counter${src.counters?.plague === 1 ? '' : 's'}`;
    if ((src.counters?.plague || 0) < 3) return said;
    EFFECTS.sacrificeUid(game, ctx, src.uid);
    if (game.zones.battlefield.includes(src.uid)) return said;
    return [said, 'sacrificed it', EFFECTS.destroyAll(game, ctx, { filter: 'permanent.nonLand' })].filter(Boolean).join('; ');
  },
  // Empty the Laboratory: "Sacrifice X Zombies, then reveal cards from the top of your library until you reveal a number of Zombie
  // creature cards equal to the number of Zombies sacrificed this way. Put those cards onto the battlefield and the rest on the bottom"
  emptyLab(game, ctx) {
    const me = ctx.controller, x = game.objects.get(ctx.stackUid)?.x || 0;
    const zs = game.zones.battlefield.map((u) => game.objects.get(u)).filter((o) => o.controller === me && /\bZombie\b/.test(characteristics(game, o).type) && characteristics(game, o).creature)
      .sort((a, b) => (b.token ? 1 : 0) - (a.token ? 1 : 0) || manaValueOf(game, a) - manaValueOf(game, b)).slice(0, x);
    for (const o of zs) EFFECTS.sacrificeUid(game, ctx, o.uid);
    const n = zs.length, lib = zoneList(game, 'library', me), aside = [], hits = [];
    while (n && lib.length && hits.length < n) {
      const o = game.objects.get(lib[0]), c = game.card(o.card);
      if (/\bCreature\b/.test(c?.type || '') && /\bZombie\b/.test(c?.type || '')) { hits.push(game.cardName(o)); moveObject(game, o, 'battlefield', { by: me, controller: me }); } else aside.push(lib.shift());
    }
    lib.push(...shuffle(aside));
    return `sacrificed ${n} Zombie${n === 1 ? '' : 's'}${hits.length ? `; put ${hits.join(', ')} onto the battlefield` : ''}`;
  },
  // Replicating Ring: "put a night counter on this artifact. Then if it has eight or more night counters on it, remove all of them and
  // create eight colorless snow artifact tokens named Replicated Ring with "{T}: Add one mana of any color.""
  ringNight(game, ctx) {
    const src = game.objects.get(ctx.source);
    if (src?.zone !== 'battlefield') return null;
    putCounters(game, src, 'night', 1, ctx.controller);
    if ((src.counters?.night || 0) < 8) return `${game.cardName(src)} has ${src.counters.night} night counter${src.counters.night === 1 ? '' : 's'}`;
    delete src.counters.night;
    return EFFECTS.createToken(game, ctx, { n: 8, name: 'Replicated Ring', colors: [], types: 'Token Snow Artifact', keywords: [], text: '{T}: Add one mana of any color.' }, {});
  },
  // Old Stickfingers: "When you cast this spell, reveal cards from the top of your library until you reveal X creature cards. Put all
  // creature cards revealed this way into your graveyard, then put the rest on the bottom of your library in a random order."
  stickfingers(game, ctx) {
    const me = ctx.controller, x = game.objects.get(ctx.event?.subject)?.x || 0, lib = zoneList(game, 'library', me), aside = [], hits = [];
    while (x && lib.length && hits.length < x) {
      const o = game.objects.get(lib[0]);
      if (/\bCreature\b/.test(game.card(o.card)?.type || '')) { hits.push(game.cardName(o)); moveObject(game, o, 'graveyard', { by: me, quiet: true }); } else aside.push(lib.shift());
    }
    lib.push(...shuffle(aside));
    return hits.length ? `put ${hits.join(', ')} into the graveyard` : 'no creature card revealed';
  },
  // Wrathful Raptors: "Whenever a Dinosaur you control is dealt damage, it deals that much damage to any target that isn't a Dinosaur."
  raptorStrike(game, ctx) {
    const o = game.objects.get(ctx.event?.subject), n = ctx.event?.n || 0;
    return (ctx.targets || []).map((t) => dealDamage(game, o?.zone === 'battlefield' ? o : null, t, n, { ...ctx, source: o?.uid ?? ctx.source })).filter(Boolean).join(', ') || null;
  },
  // Loamcrafter Faun: "you may discard one or more land cards. When you do, return up to that many target nonland permanent cards from
  // your graveyard to your hand."
  loamFaun(game, ctx) {
    const me = ctx.controller, st = stOf(game, ctx);
    if (!st.step) {
      st.step = 1;
      const lands = zoneList(game, 'hand', me).filter((u) => /\bLand\b/.test(game.card(game.objects.get(u).card)?.type || ''));
      if (!lands.length) return 'no land card to discard';
      return wait(me, `${ctx.name || 'Loamcrafter Faun'}: discard any number of land cards (then return that many nonland permanent cards from your graveyard)`, lands.map((u) => opt(game, u)), 0, lands.length);
    }
    if (st.step === 1) {
      st.step = 2;
      const ds = picks(ctx).filter((u) => game.objects.get(u)?.zone === 'hand');
      for (const u of ds) moveObject(game, game.objects.get(u), 'graveyard', { by: me });
      if (ds.length) (game.trig ||= []).push({ type: 'discards', pid: me, n: ds.length });
      st.n = ds.length;
      const yard = zoneList(game, 'graveyard', me).filter((u) => { const t = game.card(game.objects.get(u).card)?.type || ''; return /\b(Artifact|Creature|Enchantment|Planeswalker|Battle)\b/.test(t) && !/\bLand\b/.test(t); });
      if (!st.n || !yard.length) return st.n ? `discarded ${st.n}; no nonland permanent card to return` : 'discarded nothing';
      return wait(me, `Return up to ${st.n} nonland permanent card${st.n === 1 ? '' : 's'} from your graveyard to your hand`, yard.map((u) => opt(game, u)), 0, Math.min(st.n, yard.length));
    }
    const back = picks(ctx).filter((u) => game.objects.get(u)?.zone === 'graveyard').slice(0, st.n);
    const names = back.map((u) => game.cardName(game.objects.get(u)));
    for (const u of back) moveObject(game, game.objects.get(u), 'hand', { by: me });
    return `discarded ${st.n}; returned ${names.join(', ') || 'nothing'}`;
  },
  // Cemetery Tampering: "you may mill three cards. Then if there are twenty or more cards in your graveyard, you may play the exiled
  // card without paying its mana cost." (the may is only for the mill; the play is offered either way)
  cemeteryTamper(game, ctx) {
    const st = stOf(game, ctx);
    if (!st.asked) { st.asked = true; return wait(ctx.controller, `${ctx.name || 'Cemetery Tampering'}: mill three cards?`, [{ value: 'yes', label: 'Mill three' }, { value: 'no', label: "Don't mill" }], 1, 1); }
    const milled = picks(ctx).includes('yes') ? EFFECTS.mill(game, ctx, 3, {}) : null;
    return [milled, EFFECTS.playHidden(game, ctx, { if: { graveyardSize: 20 } })].filter(Boolean).join('; ');
  },
  // Reincarnation's granted trigger: "return a creature card from its owner's graveyard to the battlefield under the control of that
  // creature's owner" (the card chosen by whoever controls the trigger)
  reincarnate(game, ctx) {
    const owner = ctx.event?.snap?.owner ?? ctx.event?.owner ?? game.objects.get(ctx.source)?.owner;
    const yard = owner ? zoneList(game, 'graveyard', owner).filter((u) => /\bCreature\b/.test(game.card(game.objects.get(u).card)?.type || '')) : [];
    if (!yard.length) return 'no creature card to return';
    const u = picks(ctx).find((v) => yard.includes(v));
    if (!u) return wait(ctx.controller, `Reincarnation: return which creature card from ${game.playerName(owner)}'s graveyard?`, yard.map((x) => opt(game, x)), 1, 1);
    const name = game.cardName(game.objects.get(u));
    moveObject(game, game.objects.get(u), 'battlefield', { by: ctx.controller, controller: owner });
    return `${name} returned under ${game.playerName(owner)}'s control`;
  },
  // Insatiable Frugivore: "create a Food token, then you may exile three cards from your graveyard. If you do, repeat this process."
  frugivore(game, ctx) {
    const st = stOf(game, ctx), me = ctx.controller;
    st.foods ||= 0;
    if (ctx.answer != null && st.asked) {
      st.asked = false;
      if (!picks(ctx).includes('yes')) return `created ${st.foods} Food${st.foods === 1 ? '' : 's'}`;
      for (const u of zoneList(game, 'graveyard', me).slice(0, 3)) moveObject(game, game.objects.get(u), 'exile', { by: me, quiet: true });
    }
    for (let i = 0; i < 40; i++) {
      EFFECTS.createToken(game, ctx, { kind: 'Food' }, {}); st.foods += 1;
      if (zoneList(game, 'graveyard', me).length < 3) break;
      st.asked = true;
      return wait(me, `${ctx.name || 'Insatiable Frugivore'}: exile three cards from your graveyard to create another Food? (${zoneList(game, 'graveyard', me).length} there)`, [{ value: 'yes', label: 'Exile three' }, { value: 'no', label: 'Stop' }], 1, 1);
    }
    return `created ${st.foods} Food${st.foods === 1 ? '' : 's'}`;
  },
  // Arthur, Marigold Knight: "look at the top six cards of your library. You may put a creature card from among them onto the
  // battlefield tapped and attacking. Put the rest on the bottom of your library in a random order. Return that creature to its
  // owner's hand at end of combat."
  arthurDig(game, ctx) {
    const me = ctx.controller, st = stOf(game, ctx), lib = zoneList(game, 'library', me);
    if (!st.top) {
      st.top = lib.slice(0, 6);
      const cs = st.top.filter((u) => /\bCreature\b/.test(game.card(game.objects.get(u).card)?.type || ''));
      if (cs.length) return wait(me, `${ctx.name || 'Arthur'}: put a creature card onto the battlefield tapped and attacking?`, cs.map((u) => opt(game, u)), 0, 1, { reveal: st.top });
    }
    const u = picks(ctx).find((v) => st.top.includes(v) && game.objects.get(v)?.zone === 'library'), out = [];
    if (u) {
      const { obj } = moveObject(game, game.objects.get(u), 'battlefield', { by: me, controller: me });
      if (obj) {
        obj.tapped = true;
        if (game.combat) obj.attacking = game.objects.get(ctx.source)?.attacking ?? game.combat.defenders?.[0] ?? null;
        (game.delayed ||= []).push({ step: 'endCombat', afterTurn: -1, controller: me, card: null, do: [{ toHandUid: obj.uid }], text: `${ctx.name || 'Arthur'}: return it to its owner's hand` });
        out.push(`${game.cardName(obj)} entered tapped and attacking`);
      }
    }
    toBottom(game, me, st.top.filter((x) => game.objects.get(x)?.zone === 'library'));
    return out.join('; ') || 'put the cards on the bottom';
  },
  // Katsumasa, the Animator: "target noncreature artifact you control becomes an artifact creature and gains flying. If it's not a
  // Vehicle, it has base power and toughness 1/1 until end of turn."
  katsumasa(game, ctx) {
    const o = game.objects.get(ctx.targets?.[0]);
    if (o?.zone !== 'battlefield') return null;
    if (/\bVehicle\b/.test(characteristics(game, o).type)) { o.temp = { ...o.temp, creature: true, keywords: [...(o.temp?.keywords || []), 'flying'] }; return `${game.cardName(o)} became an artifact creature with flying until end of turn`; }
    o.temp = { ...o.temp, animate: { pt: [1, 1], keywords: ['flying'] } };
    return `${game.cardName(o)} became a 1/1 artifact creature with flying until end of turn`;
  },
  // Portal Mage: "When this creature enters during the declare attackers step, you may reselect which player or permanent target
  // attacking creature is attacking."
  portalMage(game, ctx) {
    const o = game.objects.get(ctx.targets?.[0]);
    if (!o || o.zone !== 'battlefield' || o.attacking == null || !game.combat) return null;
    const opps = game.players.filter((p) => !p.lost && p.id !== o.controller);
    const perms = game.zones.battlefield.map((u) => game.objects.get(u)).filter((x) => opps.some((p) => p.id === x.controller) && /\bPlaneswalker\b/.test(characteristics(game, x).type));
    const u = picks(ctx)[0];
    if (u == null) return wait(ctx.controller, `${ctx.name || 'Portal Mage'}: what should ${game.cardName(o)} attack now?`, [{ value: 'keep', label: 'Leave it as it is' }, ...opps.map((p) => ({ value: p.id, label: p.name })), ...perms.map((x) => opt(game, x.uid))], 1, 1);
    if (u === 'keep') return 'the attack stays as it was';
    const perm = game.objects.get(u);
    o.attacking = perm ? perm.controller : u; o.attackPerm = perm ? perm.uid : null;
    return `${game.cardName(o)} now attacks ${perm ? game.cardName(perm) : game.playerName(u)}`;
  },
  // Rendmaw, Creaking Nest: "each player creates a tapped 2/2 black Bird creature token with flying. The tokens are goaded for the rest
  // of the game."
  rendmawBirds(game, ctx) {
    const out = [];
    for (const p of game.players.filter((x) => !x.lost)) {
      const before = new Set(game.zones.battlefield);
      out.push(EFFECTS.createToken(game, { ...ctx, controller: p.id }, { name: 'Bird', pt: [2, 2], colors: ['B'], types: 'Token Creature — Bird', keywords: ['flying'], text: 'Flying', tapped: true }, {}));
      for (const u of game.zones.battlefield.filter((x) => !before.has(x))) { const o = game.objects.get(u); o.tapped = true; o.goadedForever = [...new Set([...(o.goadedForever || []), ctx.controller])]; }
    }
    return out.filter(Boolean).join('; ');
  },
  // Ursine Monstrosity: "mill a card and choose an opponent at random. This creature attacks that player this combat if able. Until end
  // of turn, this creature gains indestructible and gets +1/+1 for each card type among cards in your graveyard."
  ursineCombat(game, ctx) {
    const o = game.objects.get(ctx.source);
    const milled = EFFECTS.mill(game, ctx, 1, {});
    const opps = game.players.filter((p) => !p.lost && p.id !== ctx.controller);
    const pick = opps.length ? opps[Math.floor(rand() * opps.length)] : null;
    if (o?.zone !== 'battlefield') return milled;
    if (pick) o.mustAttack = { player: pick.id, turn: game.turn?.number };
    const n = countOf(game, 'graveyardTypes', ctx);
    o.temp = { ...o.temp, keywords: [...(o.temp?.keywords || []), 'indestructible'] };
    const pumped = EFFECTS.pump(game, ctx, [n, n], { to: 'self' });
    return [milled, pick && `${game.cardName(o)} attacks ${pick.name} this combat if able`, pumped].filter(Boolean).join('; ');
  },
  // Convert to Slime: "Destroy up to one target artifact, up to one target creature, and up to one target enchantment. Delirium — Then if
  // there are four or more card types among cards in your graveyard, create an X/X green Ooze creature token, where X is the total mana
  // value of permanents destroyed this way."
  convertSlime(game, ctx) {
    const mv = new Map((ctx.targets || []).map((u) => [u, game.objects.get(u) ? manaValueOf(game, game.objects.get(u)) : 0]));
    const said = EFFECTS.destroy(game, ctx, true, { to: 'target' });
    const x = (game.lastDestroyed || []).reduce((n, u) => n + (mv.get(u) || 0), 0);
    const ooze = countOf(game, 'graveyardTypes', ctx) >= 4 ? EFFECTS.createToken(game, ctx, { name: 'Ooze', pt: [x, x], colors: ['G'], types: 'Token Creature — Ooze', keywords: [], text: '' }, {}) : null;
    return [said, ooze].filter(Boolean).join('; ') || 'nothing destroyed';
  },
  // Widespread Panic: "that player puts a card from their hand on top of their library"
  panicTop(game, ctx) {
    const pid = ctx.event?.pid ?? ctx.event?.player, hand = pid ? zoneList(game, 'hand', pid) : [];
    if (!hand.length) return null;
    const u = picks(ctx).find((v) => hand.includes(v));
    if (!u) return wait(pid, `${ctx.name || 'Widespread Panic'}: put a card from your hand on top of your library`, hand.map((x) => opt(game, x)), 1, 1);
    const { obj } = moveObject(game, game.objects.get(u), 'library', { by: pid, quiet: true });
    const lib = zoneList(game, 'library', pid);
    if (obj) { lib.splice(lib.indexOf(obj.uid), 1); lib.unshift(obj.uid); }
    return `${game.playerName(pid)} put a card from their hand on top of their library`;
  },
  // Vindictive Lich: "choose one or more. Each mode must target a different player." (opponents, picked one mode at a time)
  lichModes(game, ctx) {
    const st = stOf(game, ctx), me = ctx.controller;
    const MODES = ['sacrifices a creature', 'discards two cards', 'loses 5 life'];
    const opps = game.players.filter((p) => !p.lost && p.id !== me);
    if (!opps.length) return 'no opponent';
    if (!st.modes) {
      if (ctx.answer == null || st.asked !== 'modes') { st.asked = 'modes'; return wait(me, `${ctx.name || 'Vindictive Lich'}: choose one or more (each for a different opponent)`, MODES.map((m, i) => ({ value: String(i), label: `Target opponent ${m}` })), 1, Math.min(3, opps.length)); }
      st.modes = picks(ctx).map(Number).filter((i) => i >= 0 && i < 3).slice(0, opps.length); st.done = []; st.used = []; st.asked = null;
    }
    while (st.done.length < st.modes.length) {
      const i = st.modes[st.done.length], left = opps.filter((p) => !st.used.includes(p.id));
      let pid = left.length === 1 ? left[0].id : null;
      if (!pid && st.asked === `p${i}`) pid = picks(ctx).find((v) => left.some((p) => p.id === v));
      if (!pid) { st.asked = `p${i}`; return wait(me, `${ctx.name || 'Vindictive Lich'}: which opponent ${MODES[i]}?`, left.map((p) => ({ value: p.id, label: p.name })), 1, 1); }
      st.used.push(pid); st.done.push({ i, pid }); st.asked = null;
    }
    st.out ||= []; st.idx ||= 0;
    while (st.idx < st.done.length) {
      const { i, pid } = st.done[st.idx], c = { ...ctx, targets: [pid], answer: st.waiting === st.idx ? ctx.answer : undefined, resolving: (st.sub ||= {})[st.idx] ||= {} };
      const r = i === 0 ? EFFECTS.sacrificeEach(game, c, { filter: 'creature', n: 1, label: 'creature' }, { to: 'target' }) : i === 1 ? EFFECTS.discard(game, c, 2, { to: 'target' }) : EFFECTS.loseLife(game, c, 5, { to: 'target' });
      if (r?.wait) { st.waiting = st.idx; return r; }
      st.out.push(r); st.idx += 1; st.waiting = null;
    }
    return st.out.filter((x) => x && typeof x === 'string').join('; ') || null;
  },
  // Shadrix Silverquill: "you may choose two. Each mode must target a different player."
  shadrixModes(game, ctx) {
    const st = stOf(game, ctx), me = ctx.controller;
    const MODES = ['creates a 2/1 Inkling with flying', 'draws a card and loses 1 life', 'puts a +1/+1 counter on each creature they control'];
    const ps = game.players.filter((p) => !p.lost);
    if (!st.pair) {
      if (st.asked !== 'pair') { st.asked = 'pair'; const pairs = [[0, 1], [0, 2], [1, 2]]; return wait(me, `${ctx.name || 'Shadrix Silverquill'}: choose two modes, each for a different player, or none`, [{ value: 'none', label: 'Choose none' }, ...pairs.map(([x, y]) => ({ value: `${x}${y}`, label: `Target player ${MODES[x]} / another ${MODES[y]}` }))], 1, 1); }
      const v = picks(ctx)[0];
      if (!v || v === 'none' || ps.length < 2) return 'no modes chosen';
      st.pair = [Number(v[0]), Number(v[1])]; st.who = []; st.asked = null;
    }
    while (st.who.length < 2) {
      const i = st.pair[st.who.length], left = ps.filter((p) => !st.who.includes(p.id));
      let pid = st.asked === `p${st.who.length}` ? picks(ctx).find((v) => left.some((p) => p.id === v)) : null;
      if (!pid) { st.asked = `p${st.who.length}`; return wait(me, `${ctx.name || 'Shadrix Silverquill'}: which player ${MODES[i]}?`, left.map((p) => ({ value: p.id, label: p.name })), 1, 1); }
      st.who.push(pid); st.asked = null;
    }
    const out = st.pair.map((i, k) => {
      const pid = st.who[k], c = { ...ctx, targets: [pid] };
      if (i === 0) return EFFECTS.createToken(game, { ...ctx, controller: pid }, { name: 'Inkling', pt: [2, 1], colors: ['W', 'B'], types: 'Token Creature — Inkling', keywords: ['flying'], text: 'Flying' }, {});
      if (i === 1) return [EFFECTS.draw(game, c, 1, { to: 'target' }), EFFECTS.loseLife(game, c, 1, { to: 'target' })].filter(Boolean).join(', ');
      const cs = game.zones.battlefield.map((u) => game.objects.get(u)).filter((o) => o.controller === pid && characteristics(game, o).creature);
      for (const o of cs) putCounters(game, o, '+1/+1', 1, me);
      return `${cs.length} of ${game.playerName(pid)}'s creatures got a +1/+1 counter`;
    });
    return out.filter(Boolean).join('; ');
  },
  // Capricious Efreet: "choose target nonland permanent you control and up to two target nonland permanents you don't control. Destroy one
  // of them at random."
  efreet(game, ctx) {
    const st = stOf(game, ctx), me = ctx.controller;
    const mine = game.zones.battlefield.filter((u) => { const o = game.objects.get(u); return o.controller === me && !/\bLand\b/.test(characteristics(game, o).type); });
    const theirs = game.zones.battlefield.filter((u) => { const o = game.objects.get(u); return o.controller !== me && !/\bLand\b/.test(characteristics(game, o).type) && !hasKeyword(game, o, 'hexproof') && !hasKeyword(game, o, 'shroud'); });
    if (!st.mine) {
      if (st.asked !== 'mine') { st.asked = 'mine'; if (!mine.length) return 'no nonland permanent of yours'; return wait(me, `${ctx.name || 'Capricious Efreet'}: choose a nonland permanent you control`, mine.map((u) => opt(game, u)), 1, 1); }
      st.mine = picks(ctx).find((u) => mine.includes(u)) || mine[0];
      if (theirs.length) { st.asked = 'theirs'; return wait(me, `${ctx.name || 'Capricious Efreet'}: choose up to two nonland permanents you don't control`, theirs.map((u) => opt(game, u)), 0, Math.min(2, theirs.length)); }
    }
    const pool = [st.mine, ...(st.asked === 'theirs' ? picks(ctx).filter((u) => theirs.includes(u)).slice(0, 2) : [])].filter((u) => game.objects.get(u)?.zone === 'battlefield');
    if (!pool.length) return 'nothing left to destroy';
    const hit = pool[Math.floor(rand() * pool.length)];
    return `chose ${game.cardName(game.objects.get(hit))} at random; ${EFFECTS.destroy(game, { ...ctx, targets: [hit] }, true, { to: 'target' }) || 'it survived'}`;
  },
  // Rose Room Treasurer: "create a Treasure token if this is the first or second time this ability has resolved this turn. Otherwise, you may
  // pay {X}. When you do, this creature deals X damage to any target."
  roseRoom(game, ctx) {
    const st = stOf(game, ctx), o = game.objects.get(ctx.source);
    if (!st.counted) {
      st.counted = true;
      const k = o ? (o.roseCount?.turn === game.turn?.number ? o.roseCount.n : 0) + 1 : 3;
      if (o) o.roseCount = { turn: game.turn?.number, n: k };
      if (k <= 2) return EFFECTS.createToken(game, ctx, { kind: 'Treasure' }, {});
      st.paying = true;
    }
    if (st.paying) {
      const r = EFFECTS.mayPay(game, { ...ctx, answer: st.payAsked ? ctx.answer : undefined }, { xUpTo: 20 }, {});
      if (r?.wait) { st.payAsked = true; return r; }
      st.paying = false;
      st.x = game.objects.get(ctx.stackUid)?.resolving?.paidX || 0;
      if (!st.x) return typeof r === 'string' ? r : "didn't pay";
      const ts = [...game.players.filter((p) => !p.lost).map((p) => ({ value: p.id, label: p.name })), ...game.zones.battlefield.filter((u) => { const x = game.objects.get(u), c = characteristics(game, x); return (c.creature || /\b(Planeswalker|Battle)\b/.test(c.type)) && !(x.controller !== ctx.controller && (hasKeyword(game, x, 'hexproof') || hasKeyword(game, x, 'shroud'))); }).map((u) => opt(game, u))];
      st.aim = true;
      return wait(ctx.controller, `${ctx.name || 'Rose Room Treasurer'}: deal ${st.x} damage to which target?`, ts, 1, 1);
    }
    const t = picks(ctx)[0];
    if (!t) return null;
    return dealDamage(game, o?.zone === 'battlefield' ? o : null, t, st.x, ctx) || null;
  },
  // Chaos Dragon: "each player rolls a d20. If one or more opponents had the highest result, this creature can't attack those players or
  // planeswalkers they control this combat."
  chaosRolls(game, ctx) {
    const ps = game.players.filter((p) => !p.lost), rolls = ps.map((p) => ({ p, r: 1 + Math.floor(rand() * 20) }));
    const top = Math.max(...rolls.map((x) => x.r)), o = game.objects.get(ctx.source);
    const blocked = rolls.filter((x) => x.r === top && x.p.id !== ctx.controller).map((x) => x.p.id);
    if (o?.zone === 'battlefield') o.cantAttackPlayers = { turn: game.turn?.number, pids: blocked };
    return `rolled ${rolls.map((x) => `${x.p.name} ${x.r}`).join(', ')}${blocked.length ? `; it can't attack ${blocked.map((id) => game.playerName(id)).join(', ')} this combat` : ''}`;
  },
  // Bloodlord of Vaasgoth: "Whenever you cast a Vampire creature spell, it gains bloodthirst 3." (read by zones.js as it enters)
  bloodthirstSpell(game, ctx, n) {
    const sp = game.objects.get(ctx.event?.uid);
    if (sp?.zone !== 'stack') return null;
    sp.bloodthirst = Math.max(sp.bloodthirst || 0, Number(n) || 3);
    return `${game.cardName(sp)} gained bloodthirst ${n}`;
  },
  // Blood Tribute: "Target opponent loses half their life, rounded up. If this spell was kicked, you gain life equal to the life lost"
  bloodTribute(game, ctx) {
    const p = game.playerById(ctx.targets?.find((t) => game.playerById(t)));
    if (!p) return null;
    const before = p.life, lost = Math.ceil(Math.max(0, p.life) / 2);
    EFFECTS.loseLife(game, { ...ctx, targets: [p.id] }, lost, { to: 'target' });
    const gone = Math.max(0, before - p.life);
    const kicked = game.objects.get(ctx.stackUid)?.kicked;
    return `${p.name} lost ${gone} life${kicked && gone ? `; ${EFFECTS.gainLife(game, ctx, gone, {}) || ''}` : ''}`;
  },
  // Shifting Shadow's granted upkeep trigger: "destroy this creature. Reveal cards from the top of your library until you reveal a creature
  // card. Put that card onto the battlefield and attach Shifting Shadow to it, then put all other cards revealed this way on the bottom of
  // your library in a random order." { shadowShift: '$granter' }
  shadowShift(game, ctx, aura) {
    const me = ctx.controller, out = [EFFECTS.destroy(game, { ...ctx, targets: [ctx.source] }, true, { to: 'target' })];
    const lib = zoneList(game, 'library', me), aside = [];
    let got = null;
    while (lib.length && !got) {
      const o = game.objects.get(lib[0]);
      if (/\bCreature\b/.test(game.card(o.card)?.type || '')) { got = moveObject(game, o, 'battlefield', { by: me, controller: me }).obj; } else aside.push(lib.shift());
    }
    lib.push(...shuffle(aside));
    const a = game.objects.get(aura);
    if (got && a?.zone === 'battlefield') { a.attachedTo = got.uid; out.push(`${game.cardName(got)} entered with ${game.cardName(a)}`); } else if (got) out.push(`${game.cardName(got)} entered`);
    return out.filter(Boolean).join('; ');
  },
  // Ethereal Valkyrie: "draw a card, then exile a card from your hand face down. It becomes foretold. Its foretell cost is its mana cost
  // reduced by {2}."
  valkyrie(game, ctx) {
    const st = stOf(game, ctx), me = ctx.controller;
    if (!st.drew) { st.drew = true; st.said = EFFECTS.draw(game, ctx, 1, {}); }
    const hand = zoneList(game, 'hand', me);
    if (!hand.length) return st.said;
    const u = picks(ctx).find((v) => hand.includes(v));
    if (!u) return wait(me, `${ctx.name || 'Ethereal Valkyrie'}: exile a card from your hand face down (it becomes foretold, for its mana cost less {2})`, hand.map((x) => opt(game, x)), 1, 1);
    const card = game.card(game.objects.get(u).card);
    const cost = String(card?.cost || card?.faces?.[0]?.cost || '');
    const m = /\{(\d+)\}/.exec(cost);
    const left = m ? Math.max(0, Number(m[1]) - 2) : 0, less = m ? cost.replace(m[0], left ? `{${left}}` : '') : cost;
    const { obj } = moveObject(game, game.objects.get(u), 'exile', { by: me, quiet: true, faceDown: true });
    if (obj) { obj.foretold = game.turn?.number ?? 0; obj.foretoldCost = less || '{0}'; record(game, { type: 'foretold', uid: obj.uid, pid: me }); }
    return [st.said, 'foretold a card'].filter(Boolean).join('; ');
  },
  // Diffusion Sliver: "counter that spell or ability unless its controller pays {2}"
  diffusionTax(game, ctx) {
    const sp = ctx.event?.spell;
    if (!sp || game.objects.get(sp)?.zone !== 'stack') return null;
    return EFFECTS.counterUnless(game, { ...ctx, targets: [sp] }, '{2}', {});
  },
  // Spelltwine: "Exile target instant or sorcery card from your graveyard and target instant or sorcery card from an opponent's graveyard.
  // Copy those cards. Cast the copies if able without paying their mana costs. Exile Spelltwine."
  spelltwine(game, ctx) {
    const me = ctx.controller, out = [], ex = [];
    for (const u of ctx.targets || []) { const o = game.objects.get(u); if (o?.zone !== 'graveyard') continue; const { obj } = moveObject(game, o, 'exile', { by: me, quiet: true }); if (obj) ex.push(obj); }
    for (const x of ex) out.push(`cast a copy of ${castCopyOf(game, me, x)}`);
    const self = game.objects.get(ctx.stackUid);
    if (self) self.exileAfter = true;
    return out.join('; ') || 'nothing to copy';
  },
  // Demilich: "exile up to one target instant or sorcery card from your graveyard. Copy it. You may cast the copy."
  demilichCopy(game, ctx) {
    const st = stOf(game, ctx), me = ctx.controller;
    if (!st.ex) {
      const o = game.objects.get(ctx.targets?.[0]);
      if (o?.zone !== 'graveyard') return 'no card to exile';
      st.ex = moveObject(game, o, 'exile', { by: me, quiet: true }).obj?.uid;
      if (!st.ex) return null;
      return wait(me, `${ctx.name || 'Demilich'}: cast the copy of ${game.cardName(game.objects.get(st.ex))}?`, [{ value: 'yes', label: 'Cast the copy' }, { value: 'no', label: "Don't cast it" }], 1, 1);
    }
    if (!picks(ctx).includes('yes')) return 'exiled it; the copy was not cast';
    return `cast a copy of ${castCopyOf(game, me, game.objects.get(st.ex))}`;
  },
  // Gorex, the Tombshell: "choose a card at random exiled with Gorex and put that card into its owner's hand"
  gorexReturn(game, ctx) {
    const src = game.objects.get(ctx.source);
    const ids = [...new Set([ctx.source, src?.fellFrom, ctx.event?.oldUid, ctx.event?.uid].filter(Boolean))];
    const pool = ids.flatMap((u) => exiledWithSource(game, u));
    if (!pool.length) return 'no card is exiled with it';
    const x = pool[Math.floor(rand() * pool.length)], name = game.cardName(x);
    moveObject(game, x, 'hand', { by: ctx.controller });
    return `${name} went to its owner's hand`;
  },
  // Klauth, Unrivaled Ancient: "add X mana in any combination of colors, where X is the total power of attacking creatures. Spend this mana
  // only to cast spells. Until end of turn, you don't lose this mana as steps and phases end." (chosen a colour at a time)
  klauthMana(game, ctx) {
    const st = stOf(game, ctx), p = game.playerById(ctx.controller);
    if (!p) return null;
    if (st.left == null) { st.left = game.zones.battlefield.map((u) => game.objects.get(u)).filter((o) => o.attacking != null && characteristics(game, o).creature).reduce((n, o) => n + Math.max(0, characteristics(game, o).power || 0), 0); st.got = ''; }
    const v = st.asked ? picks(ctx)[0] : null;
    st.asked = false;
    if (v) { const [c, all] = String(v).split(':'); const k = all ? st.left : 1; for (let i = 0; i < k; i++) EFFECTS.addMana(game, ctx, `{${c}}`, { only: [] }); st.left -= k; st.got += c.repeat(k); }
    if (st.left > 0) {
      st.asked = true;
      const opts = 'WUBRG'.split('').flatMap((c) => [{ value: c, label: `One {${c}}` }, { value: `${c}:all`, label: `All ${st.left} left as {${c}}` }]);
      return wait(ctx.controller, `${ctx.name || 'Klauth'}: add ${st.left} more mana (any combination of colours, only for spells)`, opts, 1, 1);
    }
    if (st.got) { const held = p.turnMana?.turn === game.turn?.number ? p.turnMana.mana : {}; p.turnMana = { turn: game.turn?.number, mana: { ...held } }; for (const c of st.got) p.turnMana.mana[c] = (p.turnMana.mana[c] || 0) + 1; }
    return st.got ? `added ${[...st.got].map((c) => `{${c}}`).join('')} (only for spells, until end of turn)` : 'no mana: no attacking power';
  },
  toHandUid(game, ctx, uid) {
    const o = game.objects.get(uid);
    if (o?.zone !== 'battlefield') return null;
    moveObject(game, o, 'hand', { by: null });
    return `${game.cardName(o)} returned to its owner's hand`;
  },
  // ---- casting from other zones, and flash (system 6) ----
  // Havengul Lich: "You may cast target creature card in a graveyard this turn. When you cast it this turn, this creature gains all
  // activated abilities of that card until end of turn." (triggers.js reads game.turn.lich on cast) { lichCast: true }
  lichCast(game, ctx) {
    const o = game.objects.get(ctx.targets?.[0]);
    if (o?.zone !== 'graveyard' || !game.turn) return null;
    o.playableBy = { pid: ctx.controller, turn: game.turn.number, fromGraveyard: true, paid: true };
    ((game.turn.lich ||= {})[o.uid] = ctx.source);
    return `${game.playerName(ctx.controller)} may cast ${game.cardName(o)} this turn`;
  },
  // Extract Brain: "Target opponent chooses X cards from their hand. Look at those cards. You may cast a spell from among them without
  // paying its mana cost." { extractBrain: true }
  extractBrain(game, ctx) {
    const me = ctx.controller, opp = ctx.targets?.[0], st = stOf(game, ctx);
    const x = game.objects.get(ctx.stackUid)?.x ?? 0;
    const hand = opp ? zoneList(game, 'hand', opp) : [];
    if (!hand.length || x <= 0) return 'no cards were chosen';
    if (!st.shown) {
      if (hand.length > x && !ctx.answer) return wait(opp, `${ctx.name}: choose ${x} card${x === 1 ? '' : 's'} from your hand for ${game.playerName(me)} to look at`, hand.map((u) => opt(game, u)), x, x);
      st.shown = hand.length > x ? picks(ctx).filter((u) => hand.includes(u)).slice(0, x) : [...hand];
      ctx.answer = null;
      for (const u of st.shown) { const o = game.objects.get(u); o.revealedTo = [...new Set([...(o.revealedTo || []), me])]; }
      const spells = st.shown.filter((u) => !/\bLand\b/.test(String(game.card(game.objects.get(u).card)?.type || '')));
      if (!spells.length) return `${game.playerName(me)} looked at ${st.shown.length} cards: no spell among them`;
      return wait(me, `${ctx.name}: cast one of these without paying its mana cost? (${st.shown.map((u) => game.cardName(game.objects.get(u))).join(', ')})`, [...spells.map((u) => opt(game, u)), { value: 'none', label: 'Cast none' }], 1, 1);
    }
    const u = picks(ctx).find((v) => st.shown.includes(v) && game.objects.get(v)?.zone === 'hand');
    if (!u) return 'cast nothing';
    const { obj } = moveObject(game, game.objects.get(u), 'exile', { by: null, quiet: true });
    if (!obj) return null;
    return EFFECTS.castFromHandFree(game, ctx, { zones: ['exile'], only: [obj.uid], anyOwner: true, orHand: obj.uid, prompt: `cast ${game.cardName(obj)} without paying its mana cost?` });
  },
  // Magus of the Mind: "Shuffle your library, then exile the top X cards, where X is one plus the number of spells cast this turn.
  // Until end of turn, you may play lands and cast spells from among cards exiled this way without paying their mana costs." { magusMind: true }
  magusMind(game, ctx) {
    const me = ctx.controller;
    const x = 1 + Object.values(game.turn?.spellsCast || {}).reduce((n, k) => n + k, 0);
    const lib = zoneList(game, 'library', me);
    lib.splice(0, lib.length, ...shuffle([...lib]));
    const names = [];
    for (const u of lib.slice(0, x)) {
      const { obj } = moveObject(game, game.objects.get(u), 'exile', { by: null, quiet: true });
      if (obj) { obj.playableBy = { pid: me, turn: turnNo(game), free: true }; names.push(game.cardName(obj)); }
    }
    return names.length ? `exiled ${names.join(', ')}: playable free this turn` : 'exiled nothing';
  },
  // ---- Auras and Equipment (system 5) ----
  // Sword of the Squeak: "you may attach this Equipment to that creature" (the creature that entered) { attachToEvent: true }
  attachToEvent(game, ctx) {
    const src = game.objects.get(ctx.source), host = game.objects.get(ctx.event?.newUid ?? ctx.event?.uid);
    if (src?.zone !== 'battlefield' || host?.zone !== 'battlefield' || host.controller !== src.controller) return null;
    src.attachedTo = host.uid;
    return `${game.cardName(src)} is attached to ${game.cardName(host)}`;
  },
  // Armed and Armored: "Vehicles you control become artifact creatures until end of turn. Choose a Dwarf you control. Attach any
  // number of Equipment you control to it." { armedAndArmored: 'Dwarf' }
  armedAndArmored(game, ctx, type) {
    const me = ctx.controller, st = stOf(game, ctx);
    const mine = () => game.zones.battlefield.map((u) => game.objects.get(u)).filter((o) => o.controller === me);
    if (!st.animated) {
      st.animated = true;
      for (const v of mine().filter((o) => /\bVehicle\b/.test(characteristics(game, o).type))) v.temp = { ...v.temp, creature: true };
    }
    const dwarves = mine().filter((o) => characteristics(game, o).creature && matches(game, `creature.${type}`, o, { controller: me }));
    const eqs = mine().filter((o) => /\bEquipment\b/.test(characteristics(game, o).type));
    if (!dwarves.length) return `no ${type} to equip`;
    if (!st.dwarf) {
      if (dwarves.length > 1 && !ctx.answer) return wait(me, `${ctx.name}: choose a ${type} you control`, dwarves.map((o) => opt(game, o.uid)), 1, 1);
      st.dwarf = dwarves.length > 1 ? picks(ctx).find((u) => dwarves.some((o) => o.uid === u)) || dwarves[0].uid : dwarves[0].uid;
      ctx.answer = null;
      if (eqs.length) return wait(me, `${ctx.name}: attach which Equipment to ${game.cardName(game.objects.get(st.dwarf))}?`, eqs.map((o) => opt(game, o.uid)), 0, eqs.length);
    }
    const chosen = picks(ctx).filter((u) => eqs.some((o) => o.uid === u));
    for (const u of chosen) game.objects.get(u).attachedTo = st.dwarf;
    return chosen.length ? `attached ${chosen.map((u) => game.cardName(game.objects.get(u))).join(', ')} to ${game.cardName(game.objects.get(st.dwarf))}` : 'attached nothing';
  },
  // Dance of the Manse: the targets with mana value X or less return; with X of 6 or more they are 4/4 creatures too. { danceManse: true }
  danceManse(game, ctx) {
    const x = game.objects.get(ctx.stackUid)?.x ?? 0, out = [];
    for (const u of ctx.targets || []) {
      const o = game.objects.get(u);
      if (o?.zone !== 'graveyard' || manaValueOf(game, o) > x) continue;
      const { obj } = moveObject(game, o, 'battlefield', { by: ctx.controller, controller: ctx.controller });
      if (obj && x >= 6) obj.animated = { pt: [4, 4], types: [], colors: [], keywords: [] };
      if (obj) out.push(game.cardName(obj));
    }
    return out.length ? `returned ${out.join(', ')}${x >= 6 ? ' as 4/4 creatures' : ''}` : 'returned nothing';
  },
  // Knickknack Ouphe: "reveal the top X cards of your library. You may put any number of Aura cards with mana value X or less from
  // among them onto the battlefield. Then put all cards revealed this way that weren't put onto the battlefield on the bottom of your
  // library in a random order." { ouphe: true }
  ouphe(game, ctx) {
    const me = ctx.controller, src = game.objects.get(ctx.source);
    const x = src?.x ?? src?.counters?.['+1/+1'] ?? 0;
    const st = stOf(game, ctx);
    if (!st.top) {
      st.top = zoneList(game, 'library', me).slice(0, x);
      if (!st.top.length) return 'revealed nothing';
      game.emit('reveal', { pid: me, text: `${game.playerName(me)} revealed ${st.top.map((u) => game.cardName(game.objects.get(u))).join(', ')}.` }, { by: null, manual: false });
    }
    const can = st.top.filter((u) => { const o = game.objects.get(u); return o?.zone === 'library' && /\bAura\b/.test(String(game.card(o.card)?.type || '')) && manaValueOf(game, o) <= x; });
    if (can.length && !ctx.answer) return wait(me, `${ctx.name}: put which Aura cards onto the battlefield?`, can.map((u) => opt(game, u)), 0, can.length);
    const out = [];
    for (const u of picks(ctx).filter((v) => can.includes(v))) {
      const { obj } = moveObject(game, game.objects.get(u), 'battlefield', { by: me, controller: me });
      if (obj) { auraHome(game, obj, ctx.name); out.push(game.cardName(obj)); }
    }
    toBottom(game, me, st.top.filter((u) => game.objects.get(u)?.zone === 'library'));
    return out.length ? `put ${out.join(', ')} onto the battlefield` : 'put no Aura onto the battlefield';
  },
  // ---- replacement effects (system 4, replacements.js) ----
  // Cosmic Intervention: "If a permanent you control would be put into a graveyard from the battlefield this turn, exile it instead.
  // Return it to the battlefield under its owner's control at the beginning of the next end step." { cosmicIntervention: true }
  cosmicIntervention(game, ctx) {
    if (!game.turn) return null;
    (game.turn.cosmic ||= {})[ctx.controller] = game.turn.number;
    (game.delayed ||= []).push({ step: 'end', afterTurn: -1, controller: ctx.controller, card: null, do: [{ cosmicReturn: ctx.controller }], text: `${ctx.name}: return the exiled permanents` });
    return 'permanents you control are exiled instead of going to the graveyard this turn';
  },
  cosmicReturn(game, ctx, pid) {
    const out = [];
    for (const o of [...game.objects.values()].filter((x) => x.zone === 'exile' && x.cosmicReturn === pid)) {
      delete o.cosmicReturn;
      out.push(game.cardName(o));
      moveObject(game, o, 'battlefield', { by: null, controller: o.owner });
    }
    return out.length ? `returned ${out.join(', ')}` : 'nothing to return';
  },
  // Shield Broker: "put a shield counter on target noncommander creature you don't control. You gain control of that creature for as
  // long as it has a shield counter on it." { shieldSteal: true }
  shieldSteal(game, ctx) {
    const o = game.objects.get(ctx.targets?.[0]);
    if (o?.zone !== 'battlefield') return null;
    putCounters(game, o, 'shield', 1, ctx.controller);
    setController(game, o, ctx.controller, { until: 'shield' });
    return `${game.playerName(ctx.controller)} gained control of ${game.cardName(o)}`;
  },
  // Undead Alchemist: "exile that card and create a 2/2 black Zombie creature token." { exileMilledZombie: true }
  exileMilledZombie(game, ctx) {
    const said = EFFECTS.exileEventCard(game, ctx);
    if (!said) return null;
    return `${said}; ${EFFECTS.createToken(game, ctx, ZOMBIE(), {})}`;
  },
  // Rod of Absorption: "Whenever a player casts an instant or sorcery spell, exile it instead of putting it into a graveyard as it
  // resolves." (stack.js reads the mark) { rodMark: true }
  rodMark(game, ctx) {
    const sp = game.objects.get(ctx.event?.uid);
    if (sp?.zone !== 'stack') return null;
    sp.rodExile = ctx.source;
    return `${game.cardName(sp)} will be exiled as it resolves`;
  },
  // Rod of Absorption: cast spells from among cards exiled with it with total mana value X or less, free. { rodCast: true }
  rodCast(game, ctx) {
    const x = game.objects.get(ctx.stackUid)?.x ?? 0;
    const cards = exiledWithSource(game, ctx.source).map((o) => o.uid);
    if (!cards.length) return 'no card is exiled with it';
    return EFFECTS.castFromHandFree(game, ctx, { zones: ['exile'], only: cards, mvLe: x, budget: x, count: 99, anyOwner: true, prompt: `cast a spell exiled with it (mana value ${x} or less in all) without paying its mana cost?` });
  },
  // ---- creature types (system 3) ----
  // Progenitor's Icon: "{T}: The next spell of the chosen type you cast this turn can be cast as though it had flash." { flashNextType: true }
  flashNextType(game, ctx, v) {
    const t = v === 'any' ? '*' : game.objects.get(ctx.source)?.chosenType; // 'any': "The next spell you cast this turn" (Ride the Avalanche)
    if (!t || !game.turn) return 'no type was chosen';
    ((game.turn.flashNext ||= {})[ctx.controller] ||= []).push(t);
    return `the next ${t === '*' ? '' : `${t} `}spell this turn can be cast as though it had flash`;
  },
  // Descendants' Path: "reveal the top card of your library. If it's a creature card that shares a creature type with a creature you
  // control, you may cast it without paying its mana cost. If you don't cast it, put it on the bottom of your library." { pathReveal: true }
  pathReveal(game, ctx) {
    const me = ctx.controller, p = game.playerById(me);
    const top = game.objects.get(zoneList(game, 'library', me)[0]);
    if (!top) return null;
    const name = game.cardName(top);
    game.emit('reveal', { pid: me, card: top.card, text: `${p.name} revealed ${name}.` }, { by: null, manual: false });
    const mine = game.zones.battlefield.map((u) => game.objects.get(u)).filter((o) => o.controller === me && characteristics(game, o).creature);
    const fits = /\bCreature\b/.test(String(game.card(top.card)?.type || '')) && mine.some((o) => sharesCreatureType(game, o, top));
    if (!fits) { toBottom(game, me, [top.uid]); return `${name} went to the bottom of the library`; }
    const { obj } = moveObject(game, top, 'exile', { by: null, quiet: true });
    if (!obj) return null;
    return EFFECTS.castFromHandFree(game, ctx, { zones: ['exile'], only: [obj.uid], orHand: { uid: obj.uid, bottom: true }, prompt: `cast ${name} without paying its mana cost? (If you don't, it goes to the bottom of your library.)` });
  },
  // Descendants' Fury: "you may sacrifice one of them. If you do, reveal cards from the top of your library until you reveal a creature
  // card that shares a creature type with the sacrificed creature. Put that card onto the battlefield and the rest on the bottom of your
  // library in a random order." { furyDig: true }
  furyDig(game, ctx) {
    const me = ctx.controller;
    const can = [...new Set([].concat(ctx.event?.uids || ctx.event?.uid || []))].filter((u) => { const o = game.objects.get(u); return o?.zone === 'battlefield' && o.controller === me; });
    if (!can.length) return null;
    if (!ctx.answer) return wait(me, `${ctx.name}: sacrifice one of them?`, can.map((u) => opt(game, u)), 0, 1);
    const u = picks(ctx).find((x) => can.includes(x));
    if (!u) return 'sacrificed nothing';
    const o = game.objects.get(u), name = game.cardName(o);
    const line = characteristics(game, o).type;
    const changeling = hasKeyword(game, o, 'changeling') || everyTypeLike(game, o);
    moveObject(game, o, 'graveyard', { by: me, sacrifice: true });
    const subs = (l) => (String(l).split(/\s+[—-]\s+/)[1] || '').split(/\s+/).filter(Boolean);
    const want = subs(line);
    const lib = zoneList(game, 'library', me), seen = [];
    let hit = null;
    for (const v of [...lib]) {
      const x = game.objects.get(v), l = String(game.card(x.card)?.type || '');
      const xc = /\bCreature\b/.test(l) && ((game.card(x.card)?.keywords || []).some((k) => /^changeling$/i.test(k)) || everyTypeLike(game, x));
      if (/\bCreature\b/.test(l) && (changeling ? subs(l).length || xc : xc ? want.length : subs(l).some((t) => want.includes(t)))) { hit = x; break; }
      seen.push(v);
    }
    const names = [...seen.map((v) => game.cardName(game.objects.get(v))), ...(hit ? [game.cardName(hit)] : [])];
    if (names.length) game.emit('reveal', { pid: me, text: `${game.playerName(me)} revealed ${names.join(', ')}.` }, { by: null, manual: false });
    if (hit) moveObject(game, hit, 'battlefield', { by: me, quiet: true, controller: me });
    toBottom(game, me, seen);
    return `sacrificed ${name}${hit ? `; ${game.cardName(hit)} entered` : '; no creature card shared a type'}`;
  },
  // ---- cards exiled with a permanent (borrowed.js) ----
  // Koh, the Face Stealer: "Pay 1 life: Choose a creature card exiled with Koh." { borrowChoose: 'card.creature' }
  borrowChoose(game, ctx, filter) {
    const src = game.objects.get(ctx.source);
    if (src?.zone !== 'battlefield') return null;
    const can = exiledWithSource(game, src.uid).filter((x) => matches(game, filter, x, { controller: ctx.controller, source: src.uid })).map((x) => x.uid);
    if (!can.length) return 'no card is exiled with it';
    if (!ctx.answer) return wait(ctx.controller, `${ctx.name}: choose a card exiled with it`, can.map((u) => opt(game, u)), 1, 1);
    const u = picks(ctx).find((x) => can.includes(x));
    if (!u) return null;
    src.borrowChosen = u;
    return `chose ${game.cardName(game.objects.get(u))}`;
  },
  // Mairsil, the Pretender: "you may exile an artifact or creature card from your hand or graveyard and put a cage counter on it."
  // { cageCard: ['Artifact', 'Creature'] }
  cageCard(game, ctx, types) {
    const me = ctx.controller;
    const re = new RegExp(`\\b(${types.join('|')})\\b`);
    const can = [...zoneList(game, 'hand', me), ...zoneList(game, 'graveyard', me)].filter((u) => re.test(String(game.card(game.objects.get(u).card)?.type || '')));
    if (!can.length) return 'no artifact or creature card to exile';
    if (!ctx.answer) return wait(me, `${ctx.name}: exile an artifact or creature card from your hand or graveyard with a cage counter?`, can.map((u) => opt(game, u)), 0, 1);
    const u = picks(ctx).find((x) => can.includes(x));
    if (!u) return 'exiled nothing';
    const name = game.cardName(game.objects.get(u));
    const { obj } = moveObject(game, game.objects.get(u), 'exile', { by: me, quiet: true });
    if (!obj) return null;
    obj.exiledWith = ctx.source;
    putCounters(game, obj, 'cage', 1, me);
    return `exiled ${name} with a cage counter`;
  },
  // Prowling Geistcatcher: "Whenever you sacrifice another creature, exile it. If that creature was a token, put a +1/+1 counter on
  // this creature." { geistcatch: true }
  geistcatch(game, ctx) {
    if (ctx.event?.token) { const me = game.objects.get(ctx.source); if (me?.zone === 'battlefield') putCounters(game, me, '+1/+1', 1, ctx.controller); return 'it was a token: a +1/+1 counter'; }
    return EFFECTS.exileEventCard(game, ctx);
  },
  // "return each card exiled with it to the battlefield under your control" { returnExiledWith: 'you' | 'owner' }
  returnExiledWith(game, ctx, under) {
    const out = [];
    const src = game.objects.get(ctx.source);
    const ids = [...new Set([ctx.source, src?.fellFrom, ctx.event?.oldUid, ctx.event?.uid].filter(Boolean))]; // a leaves-the-battlefield trigger: its old uid
    for (const x of ids.flatMap((u) => exiledWithSource(game, u))) {
      const name = game.cardName(x);
      if (under !== 'hand' && !/\b(Artifact|Creature|Enchantment|Land|Planeswalker|Battle)\b/.test(String(game.card(x.card)?.type || ''))) continue;
      if (under === 'hand') moveObject(game, x, 'hand', { by: ctx.controller }); // "return the exiled cards to their owners' hands" (Angel of Serenity)
      else moveObject(game, x, 'battlefield', { by: ctx.controller, controller: under === 'you' ? ctx.controller : x.owner });
      out.push(name);
    }
    return out.length ? `returned ${out.join(', ')}` : 'no card is exiled with it';
  },
  // Bronzebeak Foragers: "{X}{W}: Put target card with mana value X exiled with this creature into its owner's graveyard. You gain X life."
  // { purgeExiledX: true }
  purgeExiledX(game, ctx) {
    const x = game.objects.get(ctx.stackUid)?.x ?? ctx.x ?? 0;
    const can = exiledWithSource(game, ctx.source).filter((o) => manaValueOf(game, o) === x).map((o) => o.uid);
    if (!can.length) return `no card with mana value ${x} is exiled with it`;
    if (!ctx.answer) return wait(ctx.controller, `${ctx.name}: put which card into its owner's graveyard?`, can.map((u) => opt(game, u)), 1, 1);
    const u = picks(ctx).find((v) => can.includes(v));
    if (!u) return null;
    const name = game.cardName(game.objects.get(u));
    moveObject(game, game.objects.get(u), 'graveyard', { by: ctx.controller, quiet: true });
    const gain = x > 0 ? EFFECTS.gainLife(game, ctx, x, {}) : null;
    return [`put ${name} into its owner's graveyard`, gain].filter(Boolean).join('; ');
  },
  // Colfenor's Urn: "if three or more cards have been exiled with this artifact, sacrifice it. If you do, return those cards to the
  // battlefield under their owner's control." { urnBreak: 3 }
  urnBreak(game, ctx, n) {
    const src = game.objects.get(ctx.source);
    const cards = exiledWithSource(game, ctx.source);
    if (src?.zone !== 'battlefield' || cards.length < n) return null;
    moveObject(game, src, 'graveyard', { by: ctx.controller, sacrifice: true });
    return `sacrificed it; ${EFFECTS.returnExiledWith(game, ctx, 'owner')}`;
  },
  // Kheru Mind-Eater: "that player exiles a card from their hand face down. You may look at cards exiled with this creature, and you
  // may play lands and cast spells from among those cards." { mindEat: true }
  mindEat(game, ctx) {
    const pid = ctx.event?.player;
    const hand = pid ? zoneList(game, 'hand', pid) : [];
    if (!hand.length) return 'their hand is empty';
    if (!ctx.answer) return wait(pid, `${ctx.name}: exile a card from your hand face down`, hand.map((u) => opt(game, u)), 1, 1);
    const u = picks(ctx).find((v) => hand.includes(v)) || hand[0];
    const { obj } = moveObject(game, game.objects.get(u), 'exile', { by: pid, quiet: true, faceDown: true });
    if (!obj) return null;
    obj.exiledWith = ctx.source;
    obj.revealedTo = [ctx.controller];
    obj.playableBy = { pid: ctx.controller, turn: turnNo(game), whileExiled: true, whileSource: ctx.source };
    return `${game.playerName(pid)} exiled a card face down`;
  },
  // Magus of the Abyss: "At the beginning of each player's upkeep, destroy target nonartifact creature that player controls of
  // their choice. It can't be regenerated." The player whose upkeep it is picks. { magusAbyss: true }
  magusAbyss(game, ctx) {
    const pid = game.turn?.active;
    const opts = game.zones.battlefield.filter((u) => { const o = game.objects.get(u); const c = characteristics(game, o); return o.controller === pid && c.creature && !/\bArtifact\b/.test(c.type); });
    if (!pid || !opts.length) return `${game.playerName(pid)} controls no nonartifact creature`;
    if (opts.length > 1 && !ctx.answer) return wait(pid, `${ctx.name}: choose a nonartifact creature of yours to destroy`, opts.map((u) => ({ value: u, label: game.cardName(game.objects.get(u)), card: game.objects.get(u).card })), 1, 1);
    const u = opts.includes(picks(ctx)[0]) ? picks(ctx)[0] : opts[0];
    return EFFECTS.destroy(game, { ...ctx, targets: [u] }, true, { to: 'target' });
  },
  // Marchesa, the Black Rose: "Whenever a creature you control with a +1/+1 counter on it dies, return that card to the battlefield
  // under your control at the beginning of the next end step." { returnDiedAtEnd: true }
  returnDiedAtEnd(game, ctx) {
    const d = [ctx.event?.newUid, ctx.event?.uid].map((u) => game.objects.get(u)).find((x) => x?.zone === 'graveyard');
    if (!d) return null;
    (game.delayed ||= []).push({ step: 'end', afterTurn: -1, controller: ctx.controller, card: null, do: [{ returnFrom: { uid: d.uid, from: 'graveyard', to: 'battlefield', controller: ctx.controller } }], text: `${ctx.name}: return ${game.cardName(d)} to the battlefield` });
    return `${game.cardName(d)} returns at the beginning of the next end step`;
  },
  kindredCharge(game, ctx) {
    const me = ctx.controller;
    const mine = game.zones.battlefield.filter((u) => { const o = game.objects.get(u); return o.controller === me && characteristics(game, o).creature; });
    const types = [...new Set(mine.flatMap((u) => String(characteristics(game, game.objects.get(u)).type).split(/\s+—\s+/)[1]?.split(/\s+/) || []))].filter(Boolean);
    if (!types.length) return `${game.playerName(me)} controls no creature with a creature type`;
    if (types.length > 1 && !ctx.answer) return wait(me, `${ctx.name}: choose a creature type`, types.map((t) => ({ value: t, label: `${t} (${mine.filter((u) => new RegExp(`\\b${t}\\b`).test(characteristics(game, game.objects.get(u)).type)).length})` })), 1, 1, { private: false });
    const t = types.includes(picks(ctx)[0]) ? picks(ctx)[0] : types[0];
    const made = [];
    for (const u of mine.filter((x) => new RegExp(`\\b${t}\\b`).test(characteristics(game, game.objects.get(x)).type))) {
      if (!EFFECTS.copyToken(game, { ...ctx, targets: [u] }, 1, { to: 'target' })) continue;
      const c = game.objects.get(game.zones.battlefield.at(-1));
      c.keywordsKept = [...new Set([...(c.keywordsKept || []), 'haste'])];
      (game.delayed ||= []).push({ step: 'end', afterTurn: -1, controller: me, card: null, do: [{ exileUid: c.uid }], text: `${ctx.name}: exile the token copy` });
      made.push(game.cardName(c));
    }
    return `${game.playerName(me)} chose ${t} and made ${made.length} hasty token cop${made.length === 1 ? 'y' : 'ies'}`;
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
