// Effects for the cards that finish the library Commander decks and raise the precons (scripts-decks.js).
import { EFFECTS, dealDamage } from './effects.js';
import { moveObject, zoneList } from './zones.js';
import { matches } from './targets-filter.js';
import { characteristics } from './layers.js';

// what `pid`'s creatures may attack besides players (combat.js has the same; imported here it would loop)
const attackablePermanents = (game, pid) => game.zones.battlefield.map((u) => game.objects.get(u)).map((o) => {
  const t = characteristics(game, o).type;
  const d = /\bPlaneswalker\b/.test(t) ? o.controller : /\bBattle\b/.test(t) ? o.protector : null;
  return d && d !== pid && !game.playerById(d)?.lost ? { uid: o.uid, defender: d } : null;
}).filter(Boolean);
const isLand = (game, o) => /\bLand\b/.test(game.card(o?.card)?.type || '');

export const DECK_EFFECTS = {
  // Echo (keywords.js): "sacrifice it unless you pay its echo cost", once, in the first upkeep it's due
  echo(game, ctx, _v, eff) {
    const o = game.objects.get(ctx.source);
    if (!o || o.zone !== 'battlefield' || !o.echoDue) return null;
    const cost = /^Echo ((?:\{[^}]+\})+)/m.exec(game.card(o.card)?.text || '')?.[1];
    if (!cost) { delete o.echoDue; return null; }
    const r = EFFECTS.mayPay(game, ctx, cost, eff);
    if (r && typeof r === 'object' && r.wait) return r;
    delete o.echoDue;
    if (typeof r === 'string' && / paid /.test(r)) return `${r} (echo)`;
    moveObject(game, o, 'graveyard', { by: null, quiet: true, sacrifice: true });
    game.emit('sacrifice', { uid: o.uid, text: `${game.playerName(o.controller)} didn't pay the echo cost, so ${game.cardName(o)} was sacrificed.` }, { by: null, manual: false });
    return `${game.cardName(o)} was sacrificed (echo not paid)`;
  },
  // "When ~ dies, return it to the battlefield transformed under its owner's control." (Edgar, Charmed Groom)
  returnDiedTransformed(game, ctx) {
    const o = game.objects.get(ctx.event?.uid);
    if (!o || o.zone !== 'graveyard' || (game.card(o.card)?.faces?.length || 0) < 2) return null;
    const { obj } = moveObject(game, o, 'battlefield', { by: null, quiet: true, controller: o.owner, enter: { face: 1 } });
    if (!obj) return null;
    game.emit('transform', { uid: obj.uid, face: 1, text: `${ctx.name}: it returned to the battlefield transformed into ${game.cardName(obj)}.` }, { by: null, manual: false });
    return `returned transformed as ${game.cardName(obj)}`;
  },
  // Shadowspear: "Permanents your opponents control lose hexproof and indestructible until end of turn." (layers.js)
  stripHexInd(game, ctx) {
    if (!game.turn) return null;
    game.turn.stripHexInd = [...new Set([...(game.turn.stripHexInd || []), ctx.controller])];
    return `permanents ${game.playerName(ctx.controller)}'s opponents control lose hexproof and indestructible until end of turn`;
  },
  // "Whenever ~ deals combat damage to a player, they get that many poison counters." (Etali, Primal Sickness)
  poisonEvent(game, ctx) {
    const p = game.playerById(ctx.event?.player);
    const n = ctx.event?.n || 0;
    if (!p || !n) return null;
    p.poison = (p.poison || 0) + n;
    return `${p.name} got ${n} poison counter${n === 1 ? '' : 's'} (${p.poison})`;
  },
  // Etali, Primal Conqueror: "each player exiles cards from the top of their library until they exile a
  // nonland card. You may cast any number of spells from among the nonland cards exiled this way without
  // paying their mana costs." (castable free this turn, like Jace's −8)
  eachExileUntilNonland(game, ctx) {
    const said = [];
    for (const p of game.players.filter((x) => !x.lost)) {
      for (;;) {
        const top = zoneList(game, 'library', p.id)[0];
        if (!top) break;
        const { obj } = moveObject(game, game.objects.get(top), 'exile', { by: null, quiet: true });
        if (!obj) break;
        if (isLand(game, obj)) continue;
        obj.playableBy = { pid: ctx.controller, turn: game.turn?.number, free: true, castOnly: true };
        said.push(game.cardName(obj));
        break;
      }
    }
    return said.length ? `exiled ${said.join(', ')}; ${game.playerName(ctx.controller)} may cast them free this turn` : 'nothing exiled';
  },
  // "Each player sacrifices all permanents they control that are one or more colors." (All Is Dust): { sacrificeAll: { filter } }
  sacrificeAll(game, ctx, { filter }) {
    const all = game.zones.battlefield.map((u) => game.objects.get(u)).filter((o) => matches(game, filter, o, { controller: ctx.controller, source: ctx.source }));
    for (const o of all) moveObject(game, o, 'graveyard', { by: o.controller, quiet: true, sacrifice: true });
    return all.length ? `sacrificed ${all.map((o) => game.cardName(o)).join(', ')}` : 'nothing to sacrifice';
  },
  // Misleading Signpost: "When ~ enters during the declare attackers step, you may reselect which player
  // or permanent target attacking creature is attacking."
  redirectAttack(game, ctx, _v, eff) {
    const a = game.objects.get(ctx.targets?.[0]);
    // the declare attackers step: before any blockers are declared
    if (!a || a.zone !== 'battlefield' || !a.attacking || !(game.turn?.step === 'attackers' || (game.turn?.step === 'blockers' && !game.combat?.blocksDone?.length))) return null;
    const players = game.players.filter((p) => !p.lost && p.id !== a.controller).map((p) => ({ value: p.id, label: p.name }));
    const perms = attackablePermanents(game, a.controller).map(({ uid }) => ({ value: uid, label: game.cardName(game.objects.get(uid)) }));
    const opts = [...players, ...perms];
    if (ctx.answer) {
      const v = ctx.answer[0];
      if (!opts.some((x) => x.value === v)) return `${game.cardName(a)} keeps attacking where it was`;
      const perm = game.objects.get(v);
      if (perm) { a.attacking = attackablePermanents(game, a.controller).find((x) => x.uid === v).defender; a.attackPerm = v; } else { a.attacking = v; a.attackPerm = null; }
      return `${game.cardName(a)} now attacks ${perm ? game.cardName(perm) : game.playerName(v)}`;
    }
    if (opts.length < 2) return null;
    return { wait: { pid: ctx.controller, kind: 'resolve', prompt: `${ctx.name}: what should ${game.cardName(a)} attack? (or choose none to leave it)`, options: opts, min: 0, max: 1 } };
  },
  // Myr Battlesphere: "you may tap X untapped Myr you control. If you do, this creature gets +X/+0 until
  // end of turn and deals X damage to the player or planeswalker it's attacking."
  battlesphere(game, ctx) {
    const me = game.objects.get(ctx.source);
    if (!me || me.zone !== 'battlefield') return null;
    const myr = game.zones.battlefield.filter((u) => { const o = game.objects.get(u); return o.uid !== me.uid && !o.tapped && o.controller === ctx.controller && /\bMyr\b/.test(characteristics(game, o).type); });
    if (ctx.answer) {
      const picked = ctx.answer.filter((u) => myr.includes(u));
      if (!picked.length) return 'tapped no Myr';
      for (const u of picked) game.objects.get(u).tapped = true;
      const x = picked.length;
      EFFECTS.pump(game, ctx, [x, 0], { to: 'self' });
      const target = me.attackPerm || me.attacking;
      const hit = target ? dealDamage(game, me, target, x, { controller: ctx.controller }) : null;
      return `tapped ${x} Myr: +${x}/+0${hit ? ` and ${x} damage to ${game.objects.get(target) ? game.cardName(game.objects.get(target)) : game.playerName(target)}` : ''}`;
    }
    if (!myr.length) return null;
    return { wait: { pid: ctx.controller, kind: 'resolve', prompt: `${ctx.name}: tap any number of untapped Myr you control (or none)`, options: myr.map((u) => ({ value: u, label: game.cardName(game.objects.get(u)) })), min: 0, max: myr.length } };
  },
  // Duplicant: "you may exile target nontoken creature" and take on the last exiled creature card's
  // power, toughness and creature types (layers.js reads o.imprint)
  imprintExile(game, ctx) {
    const t = game.objects.get(ctx.targets?.[0]);
    const me = game.objects.get(ctx.source);
    if (!t || t.zone !== 'battlefield') return null;
    const { obj } = moveObject(game, t, 'exile', { by: null, quiet: true });
    if (!obj) return null;
    const card = game.card(obj.card);
    const f = card?.faces?.[0] || card;
    if (me?.zone === 'battlefield' && /\bCreature\b/.test(f?.type || '')) {
      const pt = (f.pt || card.pt || [0, 0]).map((v) => Number(v) || 0);
      const subtypes = String(f.type).split(/\s*—\s*/)[1]?.split(/\s+/).filter(Boolean) || [];
      me.imprint = { pt, subtypes, card: obj.card };
    }
    return `exiled ${game.cardName(obj)} (imprinted on ${ctx.name})`;
  },
};
