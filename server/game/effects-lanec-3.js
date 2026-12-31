// One-off deck card effects (lane C): copies with changes, and batch 7.
// Merged into EFFECTS at the bottom of effects.js, like effects-lanec.js (split out of it on 25 Dec 2026).
// The hand-written scripts are in cards/scripts-lanec.js.
import { newObject, zoneList, becomeCopy, moveObject } from './zones.js';
import { shuffle, rand } from './util.js';
import { characteristics, hasKeyword } from './layers.js';
import { putCounters } from './counters.js';
import { retarget } from './demonstrate.js';
import { matches, manaValueOf, countOf } from './targets-filter.js';
import { record } from './triggers.js';
import { EFFECTS, dealDamage } from './effects.js';
import { scriptByName } from '../cards/registry.js';
import { exiledWithSource } from './borrowed.js';
import { stOf, isCreatureCard, wait, opt, picks, toBottom } from './effects-lanec.js';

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

export function laneCEffects3() { return {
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
    return becomeCopy(game, self, src, { ...(spec.name && { name: spec.name }), ...(spec.keywords && { keywords: spec.keywords }), triggers: own }, ctx.controller);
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
}; }
