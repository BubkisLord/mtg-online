// What the cards of cards/scripts-widen12.js need beyond the usual effects (1 Jan 2027).
import { at, field, typeOf, opt, names, foes, inTurnOrder, mark, zone, YES, flow, entered } from './loaded-kit.js';
import { moveObject, zoneList, drawCards, millCards, shuffleLibrary, searchOptions, searcherOf, creatureTypesOf, becomeCopy } from './zones.js';
import { allStatics, characteristics, isCreature } from './layers.js';
import { typeWord } from './targets-filter.js';
import { record } from './triggers.js';
import { auraHome } from './effects-precon.js';
import { rand } from './util.js';
import { EFFECTS, dealDamage, searchBlocked } from './effects.js';

const PERMANENT = ['Artifact', 'Battle', 'Creature', 'Enchantment', 'Land', 'Planeswalker'];
const isA = (line, w) => new RegExp(`\\b${w}\\b`).test(line);
const playersIn = (game, ctx) => (ctx.targets || []).filter((t) => game.playerById(t) && !game.playerById(t).lost);
const draws = (game, ctx, pid, n) => drawCards(game, pid, n, { by: null, source: ctx });
const discards = (game, pid, uids) => { for (const u of uids) moveObject(game, game.objects.get(u), 'graveyard', { by: pid, quiet: true }); if (uids.length) record(game, { type: 'discards', pid, n: uids.length }); };
const enter = (game, ctx, uid, pid) => { const { obj } = moveObject(game, game.objects.get(uid), 'battlefield', { by: null, quiet: true, controller: pid }); if (obj?.zone === 'battlefield') auraHome(game, obj, ctx.name); return obj?.zone === 'battlefield' ? obj : null; };

export function widen12If(game, c, ctx) {
  if (c.foeWithoutBasics) return foes(game, ctx.controller).some((p) => !field(game).some((o) => o.controller === p.id && /\bBasic\b.*\bLand\b/.test(characteristics(game, o).type))); // Hagra Mauling
  return undefined;
}
export function widen12Word(game, q, o, ctx) {
  if (q === 'notOwned') return o.owner !== ctx.controller; // "permanents you don't own" (Agent of Treachery)
  if (q === 'fromEnchantment') { const s = game.objects.get(o.ability?.source); return !!o.ability && isA(s?.zone === 'battlefield' ? characteristics(game, s).type : typeOf(game, s || o), 'Enchantment'); } // Weaver of Harmony
  return null;
}
export function widen12Count(game, name, ctx) {
  if (name === 'defenderArtifacts') { const d = ctx.event?.defender, pid = game.playerById(d) ? d : game.objects.get(d)?.controller; return field(game).filter((o) => o.controller === pid && isA(characteristics(game, o).type, 'Artifact')).length; } // Generous Plunderer
  throw new Error(`Unknown count widen12:${name}`);
}
export function widen12Triggers(game, ev, { each }) {
  if (ev.type === 'crime') each('youCommitCrime', (x) => x.controller === ev.pid); // Magda, the Hoardmaster
  if (ev.type === 'landPlayed') each('playerPlaysLand', () => true); // Horn of Greed
  if (ev.type === 'playerDamaged') each('yourNoncombatHits', (x) => x.controller === ev.by && ev.player !== ev.by); // Niv-Mizzet, Visionary
}

// ---- rules ----
// "If an opponent would mill one or more cards, they mill twice that many cards instead." (Bruvac)
export const millTimes = (game, pid) => 2 ** allStatics(game).filter((s) => s.opponentsMillTwice && s.controller !== pid).length;
// "Up to one target creature can't block for as long as you control this Saga." (There and Back Again)
export const blockHeld = (game, o) => (o.blockHeldBy || []).some((h) => at(game, h.src)?.controller === h.pid);
// "until your next turn, if a source would deal damage to that player or a permanent that player controls, it deals double" (Lightning)
export const staggered = (game, n, hit) => n * 2 ** (game.players || []).filter((p) => !p.lost).flatMap((p) => p.emblems || []).filter((e) => e.stagger === hit).length;
// "Combat damage can't be prevented." (Frenzied Baloth)
export const combatUnpreventable = (game) => allStatics(game).some((s) => s.combatUnpreventable);
// "You may cast Dragon spells without paying their mana costs." (Dracogenesis): from wherever they can be cast
export const castsFree = (game, statics, o) => !!o && ['hand', 'command', 'library'].includes(o.zone) && statics.some((s) => s.castFree && typeWord(game, o, s.castFree));
// "Spells you cast that share a card type with the exiled card" (Semblance Anvil); `type`: the type line of the spell
export const sharesImprint = (game, source, type) => (game.objects.get(source)?.imprintTypes || []).some((t) => isA(type, t));
// "with power X or less" of a card in a graveyard (Ruthless Technomancer)
export const printedPower = (game, o) => Number(game.card(o?.card)?.pt?.[0]) || 0;

export function widen12Effects() { return {
  temptBunnies(game, ctx, rabbit) {
    const me = ctx.controller;
    return flow(game, ctx, 'bunnies', (ask, once) => {
      const gets = (pid, n) => { draws(game, ctx, pid, n); EFFECTS.createToken(game, { ...ctx, controller: pid }, { ...rabbit, n }, {}); return true; };
      once('mine', () => gets(me, 1));
      const took = foes(game, me).filter((p) => { const yes = ask(p.id, p.id, `draw a card and create a 1/1 Rabbit? If you do, ${game.playerName(me)} does it again.`, YES)[0] === 'yes'; if (yes) once(`took ${p.id}`, () => gets(p.id, 1)); return yes; });
      if (took.length) gets(me, took.length);
      return `${game.playerName(me)} drew ${took.length + 1} and created ${took.length + 1} Rabbit${took.length ? 's' : ''}${took.length ? `; tempted: ${took.map((p) => p.name).join(', ')}` : ''}`;
    });
  },
  mayWheel(game, ctx, n) {
    return flow(game, ctx, 'wheel', (ask) => {
      const order = inTurnOrder(game, ctx.controller);
      const yes = order.filter((p) => ask(p.id, p.id, `discard your hand (${zoneList(game, 'hand', p.id).length}) and draw ${n} cards?`, YES)[0] === 'yes');
      for (const p of yes) discards(game, p.id, [...zoneList(game, 'hand', p.id)]);
      for (const p of yes) draws(game, ctx, p.id, n);
      return yes.length ? `${yes.map((p) => p.name).join(', ')} discarded their hand and drew ${n}` : 'nobody discarded their hand';
    });
  },
  // Recruit: "Draw a card, then discard a card. If you discarded a nonland card, create a 1/1 white Human Soldier creature token."
  recruit(game, ctx, soldier) {
    const pid = ctx.controller;
    return flow(game, ctx, 'recruit', (ask, once) => {
      once('draw', () => { draws(game, ctx, pid, 1); return true; });
      const [u] = ask('discard', pid, 'discard a card (a nonland card gets you a 1/1 Human Soldier)', zoneList(game, 'hand', pid).map((v) => opt(game, v)), 1, 1, true);
      if (!u) return null;
      const o = game.objects.get(u), name = game.cardName(o), land = isA(typeOf(game, o), 'Land');
      discards(game, pid, [u]);
      if (!land) EFFECTS.createToken(game, ctx, soldier, {});
      return `${game.playerName(pid)} drew a card and discarded ${name}${land ? '' : ': a 1/1 Human Soldier'}`;
    });
  },
  intuition(game, ctx, n) {
    const pid = ctx.controller, foe = ctx.targets?.[0];
    if (searchBlocked(game, pid)) return `${game.playerName(pid)} can't search their library`;
    return flow(game, ctx, 'intuition', (ask, once) => {
      once('search', () => { record(game, { type: 'searchedLibrary', pid }); return true; });
      const found = ask('find', searcherOf(game, pid), `find ${n} cards: ${game.playerName(foe)} chooses which one you keep`, searchOptions(game, pid, { type: '', n }), n, n, true);
      once('show', () => { game.emit('reveal', { pid, text: `${game.playerName(pid)} revealed ${names(game, found.map((u) => game.objects.get(u))) || 'nothing'} (${ctx.name}).` }, { by: null, manual: false }); return true; });
      const [keep] = ask('pick', foe, `choose the card ${game.playerName(pid)} puts into their hand. The rest go to their graveyard.`, found.map((u) => opt(game, u)));
      const yard = found.filter((u) => u !== keep), said = keep && `${game.cardName(game.objects.get(keep))} went to ${game.playerName(pid)}'s hand${yard.length ? `, ${names(game, yard.map((u) => game.objects.get(u)))} to the graveyard` : ''}`;
      if (keep) moveObject(game, game.objects.get(keep), 'hand', { by: null, quiet: true });
      for (const u of yard) moveObject(game, game.objects.get(u), 'graveyard', { by: null, quiet: true });
      shuffleLibrary(game, pid);
      return said || null;
    });
  },
  kwain(game, ctx) {
    return flow(game, ctx, 'kwain', (ask) => {
      const yes = inTurnOrder(game, ctx.controller).filter((p) => ask(p.id, p.id, 'draw a card and gain 1 life?', YES)[0] === 'yes');
      const drew = yes.filter((p) => draws(game, ctx, p.id, 1).length);
      for (const p of drew) EFFECTS.gainLife(game, { ...ctx, controller: p.id }, 1, { to: 'you' });
      return drew.length ? `${drew.map((p) => p.name).join(', ')} drew a card and gained 1 life` : 'nobody drew';
    });
  },
  // "You may exile a nonland card from your hand": its card types make spells cheaper
  imprintTypes(game, ctx) {
    const me = at(game, ctx.source), pid = ctx.controller;
    if (!me) return null;
    return flow(game, ctx, 'imprint', (ask) => {
      const [u] = ask('card', pid, 'exile a nonland card from your hand? Spells that share a card type with it cost {2} less. (or choose none)', zone(game, 'hand', pid).filter((o) => !isA(typeOf(game, o), 'Land')).map((o) => opt(game, o.uid)), 0, 1, true);
      const { obj } = u ? moveObject(game, game.objects.get(u), 'exile', { by: pid, quiet: true }) : {};
      if (!obj) return 'nothing imprinted';
      obj.exiledWith = me.uid;
      me.imprintTypes = [...PERMANENT, 'Instant', 'Kindred', 'Sorcery'].filter((t) => isA(typeOf(game, obj), t));
      return `imprinted ${game.cardName(obj)}`;
    });
  },
  shuffleTargetsIn(game, ctx) {
    const os = (ctx.targets || []).map((u) => game.objects.get(u)).filter((o) => o?.zone === 'graveyard'), said = names(game, os);
    for (const o of os) moveObject(game, o, 'library', { by: null, quiet: true });
    shuffleLibrary(game, ctx.controller);
    return `${game.playerName(ctx.controller)} shuffled ${said || 'nothing'} into their library`;
  },
  millHalfDown(game, ctx) {
    return playersIn(game, ctx).map((pid) => `${game.playerName(pid)} milled ${millCards(game, pid, Math.floor(zoneList(game, 'library', pid).length / 2)).length}`).join(', ') || null;
  },
  // "If you sacrificed a creature this way, you may return another permanent card from your graveyard to the battlefield."
  witchKingReturn(game, ctx) {
    const so = game.objects.get(ctx.stackUid), pid = ctx.controller;
    if (!(so?.sacrificedBy || []).includes(pid)) return `${game.playerName(pid)} sacrificed nothing`;
    return flow(game, ctx, 'witchKing', (ask) => {
      const can = zone(game, 'graveyard', pid).filter((o) => !(so.sacrificedCards || []).includes(o.uid) && PERMANENT.some((t) => isA(typeOf(game, o), t)));
      const [u] = ask('card', pid, 'return a permanent card from your graveyard to the battlefield? (or choose none)', can.map((o) => opt(game, o.uid)), 0, 1);
      const o = u && enter(game, ctx, u, pid);
      return o ? `returned ${game.cardName(o)}` : null;
    });
  },
  kinReturn(game, ctx) {
    const pid = ctx.controller, yard = () => zone(game, 'graveyard', pid).filter((o) => isA(typeOf(game, o), 'Creature'));
    return flow(game, ctx, 'kin', (ask) => {
      const n = new Map(); // the types there, the most first, then those of the rest of their cards
      for (const o of yard()) for (const t of typeOf(game, o).split(' // ')[0].split('—')[1]?.trim().split(/\s+/) || []) n.set(t, (n.get(t) || 0) + 1);
      const types = [...new Set([...[...n].sort((a, b) => b[1] - a[1]).map(([t]) => t), ...creatureTypesOf(game, pid)])].slice(0, 24);
      const [t] = ask('type', pid, 'choose a creature type', types.map((v) => ({ value: v, label: v })));
      if (!t) return null;
      const back = yard().filter((o) => typeWord(game, o, t)).map((o) => enter(game, ctx, o.uid, pid)).filter(Boolean);
      return `chose ${t}: ${back.length ? `returned ${names(game, back)}` : 'nothing returned'}`;
    });
  },
  exileYardCreature(game, ctx, _v, eff) {
    return flow(game, ctx, 'yardCreature', (ask) => {
      const [u] = ask('card', ctx.controller, 'exile a creature card from your graveyard? (or choose none)', zone(game, 'graveyard', ctx.controller).filter((o) => isA(typeOf(game, o), 'Creature')).map((o) => opt(game, o.uid)), 0, 1);
      if (!u) return null;
      const name = game.cardName(game.objects.get(u));
      moveObject(game, game.objects.get(u), 'exile', { by: null, quiet: true });
      mark(game, ctx, eff);
      return `exiled ${name} from their graveyard`;
    });
  },
  wildSurge(game, ctx) {
    const o = at(game, ctx.targets?.[0]);
    if (!o) return null;
    const pid = o.controller, kinds = PERMANENT.filter((t) => isA(characteristics(game, o).type, t)), said = EFFECTS.destroy(game, ctx, true, {}), seen = [];
    let hit = null;
    for (const u of zoneList(game, 'library', pid)) { const x = game.objects.get(u); seen.push(x); if (kinds.some((t) => isA(typeOf(game, x), t))) { hit = x; break; } }
    if (!seen.length) return said;
    const name = hit && game.cardName(hit);
    game.emit('reveal', { pid, text: `${game.playerName(pid)} revealed ${names(game, seen)} (${ctx.name}).` }, { by: null, manual: false });
    if (hit) enter(game, ctx, hit.uid, pid);
    for (const x of seen.filter((y) => y !== hit).sort(() => rand() - 0.5)) moveObject(game, x, 'library', { by: null, quiet: true, index: -1 });
    return [said, hit ? `${game.playerName(pid)} put ${name} onto the battlefield` : null].filter(Boolean).join('; ');
  },
  cantBlockWhileHere(game, ctx) {
    const o = at(game, ctx.targets?.[0]), src = at(game, ctx.source);
    if (!o || src?.controller !== ctx.controller) return null;
    (o.blockHeldBy ||= []).push({ src: src.uid, pid: ctx.controller });
    return `${game.cardName(o)} can't block while ${game.playerName(ctx.controller)} controls ${game.cardName(src)}`;
  },
  // "it deals that much damage to each other opponent" (the creature an Aura is on): ctx.event names who was hit
  hitOthersToo(game, ctx, n) {
    const by = at(game, ctx.event?.uid);
    return foes(game, ctx.controller).filter((p) => p.id !== ctx.event?.player).map((p) => dealDamage(game, by, p.id, n, ctx)).filter(Boolean).join(', ') || 'no other opponent';
  },
  basePowerIs(game, ctx, n) {
    const o = at(game, ctx.source);
    if (!o) return null;
    o.temp = { ...o.temp, pt: [n, o.temp?.pt?.[1] ?? (Number(game.card(o.card)?.pt?.[1]) || 0)] };
    return `${game.cardName(o)}'s base power is ${n} until end of turn`;
  },
  brudiclad(game, ctx, myr) {
    const pid = ctx.controller, mine = () => field(game).filter((o) => o.token && o.controller === pid);
    return flow(game, ctx, 'brudiclad', (ask, once) => {
      once('made', () => entered(game, () => EFFECTS.createToken(game, ctx, myr, {})).made.length);
      const [u] = mine().length > 1 ? ask('as', pid, 'have each other token you control become a copy of which token? (or choose none)', mine().map((o) => opt(game, o.uid)), 0, 1) : [];
      const as = u && at(game, u);
      if (!as) return 'created a 2/1 Phyrexian Myr';
      const name = game.cardName(as), others = mine().filter((o) => o !== as);
      for (const o of others) becomeCopy(game, o, as, {}, pid);
      return `created a 2/1 Phyrexian Myr; ${others.length} token${others.length === 1 ? '' : 's'} became ${name}`;
    });
  },
  selfGains(game, ctx, list) {
    const o = at(game, ctx.source);
    if (!o) return null;
    o.gainedTriggers = [...(o.gainedTriggers || []), ...structuredClone(list)];
    return `${game.cardName(o)} gains “${list[0].text}”`;
  },
  stagger(game, ctx) {
    const pid = ctx.event?.player, me = game.playerById(ctx.controller);
    if (!me || !game.playerById(pid)) return null;
    (me.emblems ||= []).push({ name: 'Stagger', from: ctx.name, stagger: pid, untilYourTurn: true, text: `Until your next turn, damage dealt to ${game.playerName(pid)} and to permanents they control is doubled.` });
    return `damage to ${game.playerName(pid)} and their permanents is doubled until ${me.name}'s next turn`;
  },
}; }
