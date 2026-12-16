// Effects for the cards that finish the library Commander decks and raise the precons (scripts-decks.js).
import { EFFECTS } from './effects.js';
import { moveObject, zoneList } from './zones.js';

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
};
