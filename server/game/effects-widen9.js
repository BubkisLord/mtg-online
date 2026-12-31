// What the cards of cards/scripts-widen9.js need beyond the usual effects (31 Dec 2026).
import { putCounters } from './counters.js';
import { moveObject, zoneList, shuffleLibrary, searchDepth, searcherOf, foundMove } from './zones.js';
import { characteristics, faceOf, isCreature, oncePerView, typeLineOf } from './layers.js';
import { matches, manaValueOf } from './targets-filter.js';
import { staticsOf } from './statics.js';
import { record } from './triggers.js';
import { enchantPlayer } from './triggers-more.js';
import { shuffle } from './util.js';
import { copyFor, retarget } from './demonstrate.js';
import { protectedFrom } from './protection.js';
import { auraHosts } from './effects-precon.js';
import { scriptByName } from '../cards/registry.js';
import { EFFECTS, scriptFor, searchBlocked } from './effects.js';

const at = (game, u) => { const o = game.objects.get(u); return o?.zone === 'battlefield' ? o : null; };
const opt = (game, u) => ({ value: u, label: game.cardName(game.objects.get(u)), card: game.objects.get(u).card });
const wait = (pid, prompt, options, min, max, priv = false) => ({ wait: { pid, kind: 'resolve', private: priv, prompt, options, min, max } });
const answer = (ctx) => [].concat(ctx.answer ?? []);
const field = (game) => game.zones.battlefield.map((u) => game.objects.get(u));
const cardOf = (game, o) => game.card(o?.card);
const typeOf = (game, o) => String(cardOf(game, o)?.type || cardOf(game, o)?.faces?.[0]?.type || '');
const names = (game, objs) => objs.map((o) => game.cardName(o)).join(', ');
const st = (game, ctx, key) => { const r = game.objects.get(ctx.stackUid)?.resolving || (ctx.resolving ||= {}); return (r[key] ||= {}); };

export function widen9If(game, c, ctx) {
  if (c.notFromHand) return game.objects.get(ctx.event?.subject ?? ctx.event?.uid)?.castFrom !== 'hand'; // "if you didn't cast it from your hand" (Chainer)
  if (c.hadToughness0) { const s = ctx.event?.snap; return !!s && (characteristics(game, s).toughness ?? 1) < 1; } // Massacre Girl
  if (c.toadWins) return Object.values(at(game, ctx.source)?.counters || {}).reduce((n, k) => n + k, 0) >= c.toadWins || zoneList(game, 'hand', ctx.controller).length >= c.toadWins; // Twenty-Toed Toad
  return undefined;
}
export function widen9Count(game, name, ctx) {
  // "for each other creature you control with the same name as that creature" (Mirror Box), read without the statics: it is asked while they are worked out
  if (name === 'sameName') {
    const me = game.objects.get(ctx.subject), n = me && !me.faceDown && faceOf(game, me).name;
    return n ? field(game).filter((x) => x !== me && x.controller === me.controller && !x.faceDown && faceOf(game, x).name === n && (/\bCreature\b/.test(typeLineOf(game, x)) || x.temp?.creature || x.temp?.animate || x.animated)).length : 0;
  }
  if (name === 'targetsCreatures') return field(game).filter((o) => (ctx.targets || []).includes(o.controller) && isCreature(game, o)).length; // "the number of creatures those opponents control" (Call the Coppercoats)
  if (name === 'nontokenDestroyed') return game.lastDestroyedNontoken || 0; // Blood Money
  if (name === 'otherSpellsMv') return (game.turn?.castLog?.[ctx.controller] || []).filter((x) => x.uid !== ctx.stackUid).reduce((n, x) => n + (x.mv || 0), 0); // Call Forth the Tempest
  throw new Error(`Unknown count widen9:${name}`);
}

// ---- rules ----
// "Each nonland permanent you control is all colors." (Leyline of the Guildpact), as the filters read colours. By name, not through the
// statics, whose own filters ask this.
export const allColors = (game, o) => o.zone === 'battlefield' && !!game.zones && oncePerView(game, 'allColors', () => field(game).filter((x) => x && !x.faceDown && scriptByName(cardOf(game, x)?.name, cardOf(game, x))?.allColors).map((x) => x.controller)).includes(o.controller) && !/\bLand\b/.test(typeLineOf(game, o));
// "As an additional cost to cast green permanent spells, you may pay 2 life. Those spells cost {G} less to cast if you paid life this way."
// (Defiler of Vigor): one {G} for each Defiler can be paid with 2 life, like a Phyrexian symbol (the mana first)
export function greenByLife(game, pid, o, face, cost) {
  if (!cost.pips.some((p) => p.kind === 'mana' && p.colors.includes('G'))) return cost;
  let k = staticsOf(game, pid).filter((s) => s.greenByLife).length;
  if (!k) return cost;
  const card = cardOf(game, o), f = card?.faces?.[face];
  if (/\b(Instant|Sorcery|Land)\b/.test(f?.type || card?.type || '') || !(f?.colors || card?.colors || []).includes('G')) return cost;
  return { ...cost, pips: cost.pips.map((p) => (k > 0 && p.kind === 'mana' && p.colors.includes('G') && k-- ? { ...p, kind: 'phyrexian' } : p)) };
}
// Extraplanar Lens: the name of the card exiled with it, while it stays exiled
export const lensName = (game, uid) => { const o = game.objects.get(game.objects.get(uid)?.lens); return o?.zone === 'exile' ? game.cardName(o) : null; };
// The Aetherspark: "As long as The Aetherspark is attached to a creature, The Aetherspark can't be attacked"
export const outOfReach = (game, o) => !!o.attachedTo && !!at(game, o.attachedTo) && !!scriptByName(cardOf(game, o)?.name, cardOf(game, o))?.safeAttached;
// "an artifact card with a mana ability" (Moonsilver Key): an activated ability of its own that adds mana, without a target
export const makesMana = (card) => String(card?.text || card?.faces?.[0]?.text || '').replace(/\([^)]*\)/g, '').split('\n').some((l) => /^[^"“:]+:[^"“]*\bAdds? /i.test(l) && !/\btarget\b/i.test(l) && !/^[+−-]?\d*: /.test(l));
// "If a permanent entering the battlefield causes a triggered ability of a permanent you control to trigger" (Starfield Vocalist: true), "a
// land or Bird you control entering" (Traveling Chocobo: a filter). Not a Saga's chapters, nor what is chosen as something enters.
export function anyEntered(game, which, o, t) {
  if (t.event?.type !== 'move' || t.event.to !== 'battlefield' || t.def.on === 'chapter' || /^As /.test(t.def.text || '') || /^Riot /.test(t.def.text || '')) return false;
  const x = which === true ? null : game.objects.get(t.event.newUid);
  return which === true || (!!x && matches(game, which, x, { controller: o.controller, source: o.uid }));
}
// "If you would copy a spell one or more times, instead copy it that many times plus an additional time. You may choose new targets for the
// additional copy." (Twinning Staff): the copies just made of one spell get one more for each Staff
export function twinCopies(game) {
  const made = (game.trig || []).filter((ev) => ev.type === 'copySpell' && ev.of && !ev.twinned);
  if (!made.length) return;
  const seen = new Set();
  for (const ev of made) {
    ev.twinned = true;
    const key = `${ev.pid}|${ev.of}`, p = game.playerById(ev.pid);
    if (seen.has(key) || !p) continue;
    seen.add(key);
    const spell = [ev.of, ev.uid].map((u) => game.objects.get(u)).find((o) => o?.zone === 'stack');
    for (const s of spell ? staticsOf(game, ev.pid).filter((x) => x.copiesPlus) : []) {
      const name = game.cardName(spell), had = (game.trig || []).length, cp = copyFor(game, spell, p, spell.token?.name || name);
      for (const x of game.trig.slice(had)) x.twinned = true;
      retarget(game, cp, cp.token.name);
      game.emit('note', { text: `${game.cardName(game.objects.get(s.source))}: ${p.name} copies ${name} one more time.` }, { by: null, manual: false });
    }
  }
}

// More events a trigger can watch
export function widen9Triggers(game, ev, { each, add, field: all, triggersOf }) {
  if (ev.type === 'becameLevel') each('becomesLevel', (x, t) => x.uid === ev.uid && t.level === ev.n); // Druid Class
  // "Whenever another player attacks with two or more creatures, … if none of those creatures attacked you." (Firemane Commando)
  if (ev.type === 'attackers' && ev.uids.length >= 2) each('otherAttacksWithTwo', (x) => x.controller !== ev.controller && !ev.uids.some((u) => { const o = game.objects.get(u); return o && !o.attackPerm && o.attacking === x.controller; }));
  // "Whenever one or more nontoken creatures you control die, … the total power of those creatures" (The Skullspore Nexus): ev.n is this one's power, summed up (batchSum)
  if (ev.type === 'move' && ev.from === 'battlefield' && ev.to === 'graveyard' && ev.creature && !ev.token && ev.snap) {
    const n = Math.max(0, characteristics(game, ev.snap).power || 0);
    for (const o of all) for (const t of triggersOf(game, o)) if (t.on === 'nontokensOfYoursDie' && o.controller === ev.controller) add(o.uid, o.card, o.controller, t, { ...ev, n });
  }
}

export function widen9Effects() { return {
  // Lively Dirge: up to n creature cards with total mana value `total` or less, one after another
  dirge(game, ctx, { n, total }) {
    const pid = ctx.controller, s = st(game, ctx, 'dirge');
    s.picked ||= [];
    const spent = () => s.picked.reduce((k, u) => k + manaValueOf(game, game.objects.get(u)), 0);
    const can = () => zoneList(game, 'graveyard', pid).filter((u) => { const o = game.objects.get(u); return !s.picked.includes(u) && /\bCreature\b/.test(typeOf(game, o)) && spent() + manaValueOf(game, o) <= total; });
    if (ctx.answer) { const u = answer(ctx).find((x) => can().includes(x)); if (u) s.picked.push(u); else s.done = true; }
    const more = !s.done && s.picked.length < n ? can() : [];
    if (more.length) return wait(pid, `${ctx.name}: return ${s.picked.length ? 'another creature card' : 'a creature card'} with mana value ${total - spent()} or less to the battlefield?`, more.map((u) => opt(game, u)), 0, 1);
    const back = s.picked.map((u) => moveObject(game, game.objects.get(u), 'battlefield', { by: null, quiet: true, controller: pid }).obj).filter((o) => o?.zone === 'battlefield');
    return back.length ? `returned ${names(game, back)}` : 'nothing returned';
  },
  // Chainer: a creature spell from your graveyard this turn, once
  yardCreature(game, ctx) {
    if (!game.turn) return null;
    (game.turn.grantedStatics ||= []).push({ castFromYardOnce: { types: ['Creature'] }, anyTurn: true, source: `${ctx.source}:${ctx.stackUid}`, controller: ctx.controller });
    return `${game.playerName(ctx.controller)} may cast a creature spell from their graveyard this turn`;
  },
  hasteTillYourTurn(game, ctx) {
    const o = at(game, ctx.event?.subject ?? ctx.event?.uid);
    if (!o) return null;
    (o.untilTurn ||= []).push({ pid: ctx.controller, keyword: 'haste', from: ctx.name, fromUid: ctx.source });
    return `${game.cardName(o)} has haste until ${game.playerName(ctx.controller)}'s next turn`;
  },
  lensImprint(game, ctx) {
    const me = at(game, ctx.source), o = at(game, ctx.targets?.[0]);
    if (!o) return null;
    const name = game.cardName(o), { obj } = moveObject(game, o, 'exile', { by: null, quiet: true });
    if (me && obj?.zone === 'exile') { me.lens = obj.uid; obj.exiledWith = me.uid; }
    return `exiled ${name}`;
  },
  // A card from your library (Hoarding Broodlord) or a target player's (Praetor's Grasp), exiled face down: you may play it while it stays exiled
  searchToPlay(game, ctx, whose) {
    const me = ctx.controller, pid = whose === 'target' ? ctx.targets?.[0] : me, p = game.playerById(pid);
    if (!p || p.lost) return null;
    if (searchBlocked(game, me)) return `${game.playerName(me)} can't search libraries`;
    const lib = zoneList(game, 'library', pid).slice(0, searchDepth(game, me)), by = pid === me ? searcherOf(game, me) : me;
    if (!ctx.answer) {
      record(game, { type: 'searchedLibrary', pid: me });
      if (lib.length) return wait(by, `${ctx.name}: search ${pid === me ? 'your library' : `${p.name}'s library`} for a card to exile face down. ${by === me ? 'You' : game.playerName(me)} may play it while it stays exiled`, lib.map((u) => opt(game, u)).sort((a, b) => a.label.localeCompare(b.label)), 1, 1, true);
    }
    const u = answer(ctx).find((x) => lib.includes(x));
    const { obj } = u ? (pid === me ? foundMove(game, me, game.objects.get(u), 'exile', { by: null, quiet: true, faceDown: true }) : moveObject(game, game.objects.get(u), 'exile', { by: null, quiet: true, faceDown: true })) : {};
    if (obj?.zone === 'exile') Object.assign(obj, { revealedTo: [me], ...(pid !== me && { hiddenFromOwner: true }), exiledWith: ctx.source, playableBy: { pid: me, turn: game.turn?.number, whileExiled: true } });
    shuffleLibrary(game, pid);
    return obj ? `${game.playerName(me)} exiled a card from ${pid === me ? 'their' : `${p.name}'s`} library face down and may play it` : null;
  },
  // "put a +1/+1 counter on a creature you control": chosen as it resolves, not a target
  growOne(game, ctx, n) {
    const mine = field(game).filter((o) => o.controller === ctx.controller && isCreature(game, o)).map((o) => o.uid);
    if (!mine.length) return null;
    if (mine.length > 1 && !ctx.answer) return wait(ctx.controller, `${ctx.name}: put a +1/+1 counter on which creature?`, mine.map((u) => opt(game, u)), 1, 1);
    const o = game.objects.get(answer(ctx).find((u) => mine.includes(u)) || mine[0]);
    const put = putCounters(game, o, '+1/+1', n, ctx.controller);
    return `${put} +1/+1 counter${put === 1 ? '' : 's'} on ${game.cardName(o)}`;
  },
  takeSpell(game, ctx) {
    const o = game.objects.get(ctx.targets?.[0]);
    if (o?.zone !== 'stack' || o.ability || o.controller === ctx.controller) return null;
    o.controller = ctx.controller;
    return `${game.playerName(ctx.controller)} gained control of ${game.cardName(o)}`;
  },
  // Ardenn: any number of your Auras and Equipment onto the target permanent or player, those that can go there
  attachAny(game, ctx) {
    const pid = ctx.controller, t = ctx.targets?.[0], player = !!game.playerById(t), host = player ? null : at(game, t);
    if (!player && !host) return null;
    const fits = (o) => {
      const c = characteristics(game, o);
      if (o.uid === t || c.creature || (player ? o.enchantedPlayer === t : o.attachedTo === t)) return false;
      if (/\bEquipment\b/.test(c.type)) return !!host && isCreature(game, host) && !protectedFrom(game, host, o);
      if (!/\bAura\b/.test(c.type)) return false;
      const word = scriptFor(game, o)?.aura;
      return player ? typeof word === 'string' && /player|opponent/.test(word) && matches(game, word, t, { controller: pid, source: o.uid }) : auraHosts(game, o).includes(t);
    };
    const can = field(game).filter((o) => o.controller === pid && fits(o)).map((o) => o.uid), where = player ? game.playerName(t) : game.cardName(host);
    if (!can.length) return null;
    if (!ctx.answer) return wait(pid, `${ctx.name}: attach which of these to ${where}?`, can.map((u) => opt(game, u)), 0, can.length);
    const on = answer(ctx).filter((u) => can.includes(u)).map((u) => game.objects.get(u));
    for (const o of on) if (player) { o.attachedTo = null; enchantPlayer(game, o, t); } else { delete o.enchantedPlayer; o.attachedTo = t; }
    return on.length ? `attached ${names(game, on)} to ${where}` : 'attached nothing';
  },
  // Druid Class, level 3: a land for good a creature with haste, as big as your lands are many (layers.js landsPt)
  landArmy(game, ctx) {
    const o = at(game, ctx.targets?.[0]);
    if (!o) return null;
    o.animated = { landsPt: true, pt: [0, 0], keywords: ['haste'] };
    return `${game.cardName(o)} is a creature with haste, and power and toughness equal to its controller's lands`;
  },
  attackerDraws(game, ctx, n) { const pid = ctx.event?.controller; return game.playerById(pid) ? EFFECTS.draw(game, { ...ctx, targets: [pid] }, n, { to: 'target' }) : null; },
  // Open the Way: cards revealed until X lands are, those onto the battlefield tapped, the rest on the bottom at random
  openTheWay(game, ctx, x) {
    const pid = ctx.controller, lib = zoneList(game, 'library', pid), seen = [], lands = [];
    for (const u of [...lib]) { if (lands.length >= x) break; seen.push(u); if (/\bLand\b/.test(typeOf(game, game.objects.get(u)))) lands.push(u); }
    if (!x || !seen.length) return null;
    game.emit('reveal', { pid, text: `${game.playerName(pid)} revealed ${names(game, seen.map((u) => game.objects.get(u)))}.` }, { by: null, manual: false });
    const put = lands.map((u) => moveObject(game, game.objects.get(u), 'battlefield', { by: null, quiet: true, controller: pid }).obj).filter((o) => o?.zone === 'battlefield');
    for (const o of put) o.tapped = true;
    for (const u of shuffle(seen.filter((v) => !lands.includes(v)))) { lib.splice(lib.indexOf(u), 1); lib.push(u); }
    return put.length ? `put ${names(game, put)} onto the battlefield tapped` : 'no lands';
  },
}; }
