// Effects for the last Middle-earth precon cards (scripts-me2.js).
import { EFFECTS, who } from './effects.js';
import { moveObject } from './zones.js';

export const ME2_EFFECTS = {
  // The Black Gate: "Choose a player with the most life or tied for most life. Target creature can't be
  // blocked by creatures that player controls this turn." (combat.js cantBlock reads temp.unblockableBy)
  unblockableByMostLife(game, ctx) {
    const o = game.objects.get(ctx.targets?.[0]);
    if (!o || o.zone !== 'battlefield') return null;
    const live = game.players.filter((p) => !p.lost);
    const top = Math.max(...live.map((p) => p.life));
    const tied = live.filter((p) => p.life === top);
    const p = tied.find((x) => x.id !== ctx.controller) || tied[0]; // an opponent when one is tied for the most
    o.temp = { ...o.temp, unblockableBy: [...(o.temp?.unblockableBy || []), p.id] };
    return `${game.cardName(o)} can't be blocked by ${p.name}'s creatures this turn`;
  },
};
Object.assign(ME2_EFFECTS, {
  // dash: the permanent goes back to its owner's hand (a delayed trigger at the next end step)
  bounceUid(game, ctx, uid) {
    const o = game.objects.get(uid);
    if (!o || o.zone !== 'battlefield') return 'it has left the battlefield';
    moveObject(game, o, 'hand', { by: null, quiet: true });
    return `${game.cardName(o)} returned to its owner's hand`;
  },
  // "Return all creature cards with power N or less from your graveyard to your hand." (Dawn)
  yardCreaturesToHand(game, ctx, maxPower) {
    const yard = (game.zones.byPlayer[ctx.controller]?.graveyard || []).filter((u) => {
      const c = game.card(game.objects.get(u).card);
      const f = c?.faces?.[0] || c;
      return /\bCreature\b/.test(f?.type || c?.type || '') && Number((f?.pt || c?.pt || [])[0] ?? 99) <= maxPower;
    });
    for (const u of [...yard]) moveObject(game, game.objects.get(u), 'hand', { by: null, quiet: true });
    return `${yard.length} creature card${yard.length === 1 ? '' : 's'} returned to ${game.playerName(ctx.controller)}'s hand`;
  },
  // Selfless Squire: "Prevent all damage that would be dealt to you this turn." (effects.js playerShielded)
  preventAllToYou(game, ctx) {
    if (!game.turn) return null;
    (game.turn.preventAllTo ||= {})[ctx.controller] = game.turn.number;
    return `all damage to ${game.playerName(ctx.controller)} is prevented this turn`;
  },
  // Flamerush Rider: "create a token that's a copy of another target attacking creature and that's tapped
  // and attacking. Exile the token at end of combat."
  copyAttacking(game, ctx) {
    const src = game.objects.get(ctx.targets?.[0]);
    if (!src || src.zone !== 'battlefield' || !src.attacking) return null;
    const said = EFFECTS.copyToken(game, ctx, 1, { to: 'target' });
    const t = game.objects.get(game.zones.battlefield.at(-1));
    if (!t?.token) return said;
    t.tapped = true; t.attacking = src.attacking; t.attackPerm = src.attackPerm ?? null; t.exileAtEndCombat = game.turn?.number ?? 0;
    return `${said}, tapped and attacking (exiled at end of combat)`;
  },
  // The Balrog of Moria: "you may exile it. When you do, for each opponent, exile up to one target creature
  // that player controls." The targets were picked with the trigger, at most one per opponent.
  balrogExile(game, ctx) {
    const me = game.objects.get(ctx.event?.uid);
    if (!me || me.zone !== 'graveyard') return 'The Balrog of Moria has left the graveyard';
    moveObject(game, me, 'exile', { by: null, quiet: true });
    const seen = new Set(), out = [];
    for (const u of ctx.targets || []) {
      const o = game.objects.get(u);
      if (!o || o.zone !== 'battlefield' || o.controller === ctx.controller || seen.has(o.controller)) continue;
      seen.add(o.controller);
      moveObject(game, o, 'exile', { by: null, quiet: true });
      out.push(game.cardName(o));
    }
    return `The Balrog of Moria was exiled${out.length ? `, and so were ${out.join(', ')}` : ''}`;
  },
});
