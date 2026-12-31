// Effects for the wordings in cards/drafter-more.js. Tests: test/more-wordings.test.js.
import { untapOne, record } from './triggers.js';
import { EFFECTS, who, objOf } from './effects.js';
import { moveObject, zoneList, creatureTypesOf, cleanType } from './zones.js';
import { rand, blocksOf, stopBlocking } from './util.js';
import { matches } from './targets-filter.js';
import { characteristics, isCreature } from './layers.js';
import { putCounters } from './counters.js';

const answers = (ctx) => [].concat(ctx.answer ?? []);
const optionOf = (game, u) => ({ value: u, label: game.cardName(game.objects.get(u)), card: game.objects.get(u).card });
const COLORS = ['white', 'blue', 'black', 'red', 'green'];
const scratch = (game, ctx) => game.objects.get(ctx.stackUid)?.resolving;
const live = (game, u) => { const o = game.objects.get(u); return o?.zone === 'battlefield' ? o : null; };
const one = (game, ctx, eff) => who(game, ctx, eff?.to || 'self').map((x) => objOf(game, x)).find((o) => o?.zone === 'battlefield') || null;

const temp = (o) => (o.temp ||= {});
export const MORE_EFFECTS = {
  // Detain: until your next turn it can't attack or block, and its activated abilities can't be activated
  detain(game, ctx) {
    const list = (ctx.targets || []).map((u) => game.objects.get(u)).filter((o) => o?.zone === 'battlefield');
    for (const o of list) { (o.untilTurn ||= []).push({ pid: ctx.controller, cantAttack: true, from: ctx.name }, { pid: ctx.controller, keyword: 'noActivate', from: ctx.name }); o.cantBlockUntil = { pid: ctx.controller, after: game.turn?.number ?? 0 }; }
    return list.length ? `${list.map((o) => game.cardName(o)).join(', ')} ${list.length === 1 ? 'is' : 'are'} detained until ${game.playerName(ctx.controller)}'s next turn` : null;
  },
  // "Target creature and all other creatures with the same name as that creature get -3/-3 until end of turn"
  pumpSameName(game, ctx, pt) {
    const t = game.objects.get(ctx.targets?.[0]);
    if (t?.zone !== 'battlefield') return null;
    const all = game.zones.battlefield.map((u) => game.objects.get(u)).filter((o) => o.uid === t.uid || (!o.faceDown && !t.faceDown && characteristics(game, o).creature && game.cardName(o).replace(/ token$/, '') === game.cardName(t).replace(/ token$/, '')));
    return EFFECTS.pump(game, { ...ctx, targets: all.map((o) => o.uid) }, pt, { to: 'target' });
  },
  // "return it to the battlefield under its owner's control. It's an enchantment."
  returnAsEnchantment(game, ctx) {
    const o = game.objects.get(ctx.event?.uid);
    if (o?.zone !== 'graveyard') return null;
    const { obj } = moveObject(game, o, 'battlefield', { by: null, quiet: true, controller: o.owner, as: 'enchantment' });
    if (obj) obj.nowEnchantment = true;
    return `${game.cardName(o)} returned to the battlefield as an enchantment`;
  },
  // "Target creature can't block ~ this turn"
  cantBlockMe(game, ctx, _v, eff) {
    const me = live(game, ctx.source), t = one(game, ctx, { to: eff.to || 'target' });
    if (!me || !t) return null;
    (temp(me).notBlockedBy ||= []).push(t.uid);
    return `${game.cardName(t)} can't block ${game.cardName(me)} this turn`;
  },
  // "All creatures able to block target creature this turn do so", "Target creature must be blocked this turn if able": { combatRule: 'lure' | 'mustBeBlocked', to }
  combatRule(game, ctx, rule, eff) {
    const o = one(game, ctx, eff);
    if (!o) return null;
    (temp(o).rules ||= []).push(rule);
    return rule === 'lure' ? `every creature able to block ${game.cardName(o)} this turn does` : `${game.cardName(o)} must be blocked this turn if able`;
  },
  // "Target creature loses flying until end of turn"
  loseKeyword(game, ctx, word, eff) {
    const os = who(game, ctx, eff.to || 'target').map((x) => objOf(game, x)).filter((o) => o?.zone === 'battlefield');
    for (const o of os) (temp(o).loses ||= []).push(word);
    return os.length ? `${os.map((o) => game.cardName(o)).join(', ')} lost ${word} until end of turn` : null;
  },
  // "You may tap or untap target creature"
  tapOrUntap(game, ctx, _v, eff) {
    const o = one(game, ctx, { to: eff.to || 'target' });
    if (!o) return null;
    const a = answers(ctx)[0];
    if (!a) return { wait: { pid: ctx.controller, kind: 'resolve', prompt: `${ctx.name}: tap or untap ${game.cardName(o)}?`, options: [{ value: 'tap', label: 'Tap it', primary: !o.tapped }, { value: 'untap', label: 'Untap it', primary: !!o.tapped }, { value: 'no', label: 'Neither' }], min: 1, max: 1 } };
    return a === 'no' ? null : EFFECTS.tap(game, ctx, a === 'tap', { to: eff.to || 'target' });
  },
  // "At the beginning of your next upkeep, pay {3}{U}{U}. If you don't, you lose the game." (the Pacts) { nextUpkeepPay: '{3}{U}{U}' }
  nextUpkeepPay(game, ctx, mana) {
    (game.delayed ||= []).push({ step: 'upkeep', afterTurn: game.turn?.number ?? 0, turnOf: ctx.controller, controller: ctx.controller, card: game.objects.get(ctx.stackUid)?.card ?? null, do: [{ mayPay: mana, mark: 'paid' }, { loseGame: true, to: 'you', ifNotMarked: 'paid' }], text: `${ctx.name}: pay ${mana} or lose the game` });
    return `${game.playerName(ctx.controller)} must pay ${mana} at their next upkeep or lose the game`;
  },
  // "… gains protection from the color of your choice until end of turn" { protectColor: true, to }
  protectColor(game, ctx, _v, eff) {
    const c = answers(ctx)[0];
    if (!c) return { wait: { pid: ctx.controller, kind: 'resolve', prompt: `${ctx.name}: protection from which color?`, options: COLORS.map((x) => ({ value: x, label: x[0].toUpperCase() + x.slice(1) })), min: 1, max: 1 } };
    return COLORS.includes(c) ? EFFECTS.grantKeyword(game, ctx, `protection from ${c}`, eff) : null;
  },
  // "… gains your choice of flying or haste until end of turn" { grantOneOf: [words], to }
  grantOneOf(game, ctx, words, eff) {
    const w = answers(ctx)[0];
    if (!w) return { wait: { pid: ctx.controller, kind: 'resolve', prompt: `${ctx.name}: which one?`, options: words.map((x) => ({ value: x, label: x[0].toUpperCase() + x.slice(1) })), min: 1, max: 1 } };
    return words.includes(w) ? EFFECTS.grantKeyword(game, ctx, w, eff) : null;
  },
  // Manifest dread: look at the top two cards, manifest one (face down, a 2/2), the other into your graveyard
  manifestDread(game, ctx) {
    const pid = ctx.controller, top = zoneList(game, 'library', pid).slice(0, 2);
    if (!top.length) return `${game.playerName(pid)} has no cards to manifest`;
    const u = top.length === 1 ? top[0] : answers(ctx)[0];
    if (!u) return { wait: { pid, kind: 'resolve', private: true, prompt: `${ctx.name}: manifest one face down, the other goes to your graveyard`, options: top.map((x) => optionOf(game, x)), min: 1, max: 1 } };
    if (!top.includes(u)) return null;
    moveObject(game, game.objects.get(u), 'battlefield', { by: null, faceDown: true, controller: pid, quiet: true });
    for (const x of top) if (x !== u) moveObject(game, game.objects.get(x), 'graveyard', { by: null, quiet: true });
    return `${game.playerName(pid)} manifested dread`;
  },
  // "~ endures N": put N +1/+1 counters on it, or create an N/N white Spirit creature token
  endure(game, ctx, n, eff) {
    const o = one(game, ctx, eff), token = () => EFFECTS.createToken(game, ctx, { name: 'Spirit', pt: [n, n], colors: ['W'], types: 'Token Creature — Spirit', keywords: [] }, {});
    if (!o) return token();
    const a = answers(ctx)[0];
    if (!a) return { wait: { pid: ctx.controller, kind: 'resolve', prompt: `${ctx.name} endures ${n}`, options: [{ value: 'counters', label: `${n} +1/+1 counter${n === 1 ? '' : 's'}`, primary: true }, { value: 'token', label: `A ${n}/${n} Spirit` }], min: 1, max: 1 } };
    if (a === 'token') return token();
    putCounters(game, o, '+1/+1', n, ctx.controller);
    return `${game.cardName(o)} got ${n} +1/+1 counter${n === 1 ? '' : 's'}`;
  },
  // Incubate N: an Incubator token with N +1/+1 counters and "{2}: Transform this token"
  incubate(game, ctx, n) {
    const had = new Set(game.zones.battlefield), said = EFFECTS.createToken(game, ctx, { kind: 'Incubator' }, {});
    for (const u of game.zones.battlefield) if (!had.has(u) && game.objects.get(u).token?.name === 'Incubator') putCounters(game, game.objects.get(u), '+1/+1', n, ctx.controller);
    return said && `${said} with ${n} +1/+1 counter${n === 1 ? '' : 's'}`;
  },
  hatch(game, ctx) {
    const o = live(game, ctx.source);
    if (o?.token?.name !== 'Incubator') return null;
    o.token = { name: 'Phyrexian Token', types: 'Token Artifact Creature — Phyrexian', pt: [0, 0], colors: [], keywords: [], text: '' };
    return `the Incubator became a Phyrexian creature`;
  },
  // "… unless you return a land you control to its owner's hand" { bounceOwn: { filter, n, not?, what }, mark }
  bounceOwn(game, ctx, spec, eff) {
    const fits = game.zones.battlefield.filter((u) => { const o = game.objects.get(u); return o.controller === ctx.controller && matches(game, spec.filter, o, { controller: ctx.controller, source: ctx.source }) && !(spec.not && new RegExp(`\\b${spec.not}\\b`).test(characteristics(game, o).type)); });
    if (fits.length < spec.n) return null;
    if (ctx.answer === undefined || ctx.answer === null) return { wait: { pid: ctx.controller, kind: 'resolve', prompt: `${ctx.name}: return ${spec.n === 1 ? `a ${spec.what}` : spec.n} to its owner's hand, or skip to sacrifice it`, options: fits.map((u) => optionOf(game, u)), min: 0, max: spec.n } };
    const go = answers(ctx).filter((u) => fits.includes(u));
    if (go.length !== spec.n) return null;
    const names = go.map((u) => game.cardName(game.objects.get(u)));
    for (const u of go) moveObject(game, game.objects.get(u), 'hand', { by: ctx.controller, quiet: true });
    const r = scratch(game, ctx);
    if (r) (r.marks ||= {})[eff.mark] = true;
    return `returned ${names.join(' and ')}`;
  },
  // "untap it and remove it from combat" (Gustcloak Harrier) { leaveCombat: { untap } }
  leaveCombat(game, ctx, { untap }, eff) {
    const o = one(game, ctx, eff);
    if (!o) return null;
    if (untap) untapOne(game, o);
    for (const x of game.objects.values()) if (blocksOf(x).includes(o.uid)) stopBlocking(x, o.uid);
    o.attacking = null; o.attackPerm = null; o.blocking = null; o.blocked = false; o.blockOrder = 0;
    return `${game.cardName(o)} left combat`;
  },
  // "remove a +1/+1 counter from it at end of combat" (Clockwork Beetle)
  windDown(game, ctx) {
    if (!live(game, ctx.source)) return null;
    (game.delayed ||= []).push({ step: 'endCombat', afterTurn: -1, controller: ctx.controller, card: game.objects.get(ctx.source).card, do: [{ loseCounterOn: ctx.source }] });
    return null;
  },
  loseCounterOn(game, ctx, u) {
    const o = live(game, u);
    if (!(o?.counters?.['+1/+1'] > 0)) return null;
    o.counters['+1/+1'] -= 1;
    if (!o.counters['+1/+1']) delete o.counters['+1/+1'];
    return `${game.cardName(o)} lost a +1/+1 counter`;
  },
  // "it gets +1/+1 until end of turn for each creature blocking it"
  perBlocker(game, ctx, [p, t], eff) {
    const o = one(game, ctx, eff), n = o ? game.zones.battlefield.filter((u) => blocksOf(game.objects.get(u)).includes(o.uid)).length : 0;
    return n ? EFFECTS.pump(game, ctx, [p * n, t * n], { to: eff.to || 'self' }) : null;
  },
  // "becomes the creature type of your choice until end of turn" (Mistform Dreamer)
  typeOfChoice(game, ctx, _v, eff) {
    if (ctx.answer == null) return { wait: { pid: ctx.controller, kind: 'resolve', prompt: `${ctx.name}: which creature type?`, options: creatureTypesOf(game, ctx.controller).slice(0, 12).map((x) => ({ value: x, label: x })), min: 1, max: 1 } };
    const w = cleanType(answers(ctx)[0]);
    const os = w ? who(game, ctx, eff.to).map((x) => objOf(game, x)).filter((o) => o?.zone === 'battlefield' && isCreature(game, o)) : [];
    for (const o of os) o.temp.creatureType = w;
    return os.length ? `${os.map((o) => game.cardName(o)).join(', ')} became a ${w} until end of turn` : null;
  },
  // "Distribute three +1/+1 counters among …": one on each target, then you say where each of the rest goes
  spreadCounters(game, ctx, n) {
    const ts = (ctx.targets || []).map((t) => objOf(game, t)).filter((o) => o?.zone === 'battlefield'), r = scratch(game, ctx);
    if (!ts.length) return null;
    const share = Object.fromEntries(ts.map((o) => [o.uid, 1])), spare = n - ts.length;
    if (ts.length === 1) share[ts[0].uid] = n;
    else if (spare > 0) {
      const given = r ? (r.spread ||= []) : [];
      const a = answers(ctx)[0];
      if (a && share[a]) given.push(a);
      if (given.length < spare) return { wait: { pid: ctx.controller, kind: 'resolve', prompt: `${ctx.name}: where does ${spare - given.length === 1 ? 'the last counter' : 'the next counter'} go? (each target has one already)`, options: ts.map((o) => optionOf(game, o.uid)), min: 1, max: 1 } };
      for (const u of given) share[u]++;
    }
    for (const o of ts) putCounters(game, o, '+1/+1', share[o.uid], ctx.controller);
    return ts.map((o) => `${game.cardName(o)} got ${share[o.uid]} +1/+1 counter${share[o.uid] === 1 ? '' : 's'}`).join(', ');
  },
  // "Flip a coin": a win marks what follows "If you win the flip" { flipCoin: mark }
  flipCoin(game, ctx, mark) {
    const won = rand() < 0.5, r = scratch(game, ctx);
    if (won && r) (r.marks ||= {})[mark] = true;
    game.emit('coin', { pid: ctx.controller, text: `${game.playerName(ctx.controller)} flipped a coin for ${ctx.name}: ${won ? 'won' : 'lost'}.` }, { by: null, manual: false });
    record(game, { type: 'coinFlipped', pid: ctx.controller, won });
    return null;
  },
};
